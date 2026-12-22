import crypto from 'node:crypto';
import { determineWinner, scoreTyping } from '../shared/scoring.js';
import { PARAGRAPHS_BY_MODE } from './paragraphs.js';

export const COUNTDOWN_MS = 3_000;
export const RACE_DURATION_MS = 60_000;
export const INVITE_TTL_MS = 30_000;
export const RECONNECT_GRACE_MS = 10_000;
export const FINAL_FLUSH_GRACE_MS = 250;
export const PAIR_INVITE_COOLDOWN_MS = 5_000;
export const MAX_PLAYERS = 2_000;

export const DIFFICULTIES = ['easy', 'medium', 'hard'];
export const DURATIONS_MS = [15_000, 30_000, 60_000];
export const DEFAULT_DIFFICULTY = 'medium';
export const DEFAULT_DURATION_MS = 30_000;

const RATE_LIMITS = {
  invite: { max: 5, windowMs: 10_000 },
  progress: { max: 20, windowMs: 1_000 },
  ping: { max: 10, windowMs: 10_000 },
};

function isNonEmptyString(value) {
  return typeof value === 'string' && value.length > 0;
}

function pairKey(idA, idB) {
  return idA < idB ? `${idA}:${idB}` : `${idB}:${idA}`;
}

function checkRateLimit(rates, key, nowMs) {
  const rule = RATE_LIMITS[key];
  const cutoff = nowMs - rule.windowMs;
  const hits = rates.get(key) || [];
  let start = 0;
  while (start < hits.length && hits[start] <= cutoff) start++;
  const recent = start > 0 ? hits.slice(start) : hits;
  if (recent.length >= rule.max) {
    rates.set(key, recent);
    return false;
  }
  recent.push(nowMs);
  rates.set(key, recent);
  return true;
}

export function createEngine({
  now = () => Date.now(),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  randomInt = (max) => crypto.randomInt(0, max),
  randomToken = () => crypto.randomUUID(),
  paragraphsByMode = PARAGRAPHS_BY_MODE,
  onAsyncCommands = () => {},
} = {}) {
  const players = new Map();
  const tokenToPlayerId = new Map();
  const socketToPlayerId = new Map();
  const pendingInvites = new Map();
  const pairCooldowns = new Map();
  const rooms = new Map();
  const pingRates = new Map();

  // shortcut: 4-digit numeric IDs (9,000 slots); expand to 5 digits if active players ever exceed 5,000
  function generatePlayerId() {
    for (let attempt = 0; attempt < 200; attempt++) {
      const id = String(1000 + randomInt(9000));
      if (!players.has(id)) return id;
    }
    throw new Error('No free player IDs available');
  }

  function pickParagraphIndex(pool, excludeIndex) {
    if (pool.length <= 1) return 0;
    let idx = randomInt(pool.length);
    if (idx === excludeIndex) {
      idx = (idx + 1 + randomInt(pool.length - 1)) % pool.length;
    }
    return idx;
  }

  function deletePlayer(player) {
    if (!player) return;
    if (player.disconnectTimer !== null) {
      clearTimer(player.disconnectTimer);
      player.disconnectTimer = null;
    }
    if (player.socketId !== null) {
      socketToPlayerId.delete(player.socketId);
    }
    tokenToPlayerId.delete(player.sessionToken);
    players.delete(player.id);
  }

  function getPlayerBySocket(socketId) {
    const id = socketToPlayerId.get(socketId);
    return id ? players.get(id) ?? null : null;
  }

  function addRoomTimer(room, ms, fn) {
    let handle = null;
    handle = setTimer(() => {
      room.timers.delete(handle);
      fn();
    }, ms);
    room.timers.add(handle);
    return handle;
  }

  function clearRoomTimers(room) {
    for (const handle of room.timers) {
      clearTimer(handle);
    }
    room.timers.clear();
  }

  function destroyRoom(roomId) {
    const room = rooms.get(roomId);
    if (!room) return [];
    clearRoomTimers(room);
    rooms.delete(roomId);

    const cmds = [];
    for (const pid of room.playerIds) {
      const player = players.get(pid);
      if (!player) continue;
      if (player.socketId !== null) {
        cmds.push({ type: 'leave_room', socketId: player.socketId, roomId });
      }
      if (player.roomId === roomId) {
        player.roomId = null;
        player.status = 'idle';
      }
    }
    return cmds;
  }

  function setPairCooldown(idA, idB, nowMs) {
    if (pairCooldowns.size > 1000) {
      for (const [key, exp] of pairCooldowns) {
        if (exp <= nowMs) pairCooldowns.delete(key);
      }
    }
    pairCooldowns.set(pairKey(idA, idB), nowMs + PAIR_INVITE_COOLDOWN_MS);
  }

  function isOnCooldown(idA, idB, nowMs) {
    const key = pairKey(idA, idB);
    const exp = pairCooldowns.get(key);
    if (!exp) return false;
    if (exp <= nowMs) {
      pairCooldowns.delete(key);
      return false;
    }
    return true;
  }

  function closeInvite(inviteId, reason, { applyCooldown = false } = {}) {
    const invite = pendingInvites.get(inviteId);
    if (!invite) return null;
    pendingInvites.delete(inviteId);
    clearTimer(invite.timeout);

    const nowMs = now();
    if (applyCooldown) setPairCooldown(invite.fromId, invite.toId, nowMs);

    const cmds = [];
    const from = players.get(invite.fromId);
    const to = players.get(invite.toId);
    if (from && from.inviteId === inviteId) {
      from.inviteId = null;
      from.status = 'idle';
      if (from.socketId !== null) {
        cmds.push({ type: 'emit_player', playerId: from.id, event: 'invite:closed', payload: { inviteId, reason } });
      }
    }
    if (to && to.inviteId === inviteId) {
      to.inviteId = null;
      to.status = 'idle';
      if (to.socketId !== null) {
        cmds.push({ type: 'emit_player', playerId: to.id, event: 'invite:closed', payload: { inviteId, reason } });
      }
    }
    return { invite, cmds };
  }

  function publicStats(entry) {
    return {
      progressPct: entry.progressPct,
      wpm: entry.wpm,
      wordsTyped: entry.wordsTyped,
      accuracy: entry.accuracy,
      errors: entry.errors,
      finishedAt: entry.finishedAt,
    };
  }

  function emptyProgress() {
    return {
      typedText: '',
      correctChars: 0,
      totalTyped: 0,
      errors: 0,
      wordsTyped: 0,
      accuracy: 100,
      wpm: 0,
      progressPct: 0,
      finishedAt: null,
    };
  }

  function computePlayerEntry(room, playerId, nowMs) {
    const entry = room.progress.get(playerId) || emptyProgress();
    const endClock = entry.finishedAt ?? Math.min(nowMs, room.matchEndsAt);
    const elapsedMs = Math.max(0, endClock - room.matchStartsAt);
    const scored = scoreTyping(room.paragraph, entry.typedText, elapsedMs);
    return { ...scored, typedText: entry.typedText, finishedAt: entry.finishedAt };
  }

  function finalizeRoom(roomId) {
    const room = rooms.get(roomId);
    if (!room || room.phase === 'results') return [];
    clearRoomTimers(room);
    room.phase = 'results';

    const [idA, idB] = room.playerIds;
    const statsA = computePlayerEntry(room, idA, room.matchEndsAt);
    const statsB = computePlayerEntry(room, idB, room.matchEndsAt);
    room.progress.set(idA, statsA);
    room.progress.set(idB, statsB);

    const { winnerId, isTie } = determineWinner(idA, statsA, idB, statsB);
    const result = {
      roomId: room.id,
      difficulty: room.difficulty,
      durationMs: room.durationMs,
      winnerId,
      isTie,
      players: {
        [idA]: publicStats(statsA),
        [idB]: publicStats(statsB),
      },
    };
    room.lastResult = result;
    return [{ type: 'emit_room', roomId: room.id, event: 'match:ended', payload: result }];
  }

  function startRound(room) {
    clearRoomTimers(room);
    const nowMs = now();
    const pool = paragraphsByMode[room.difficulty] || paragraphsByMode[DEFAULT_DIFFICULTY];
    const lastIdx = room.lastParagraphIndexByMode.get(room.difficulty) ?? -1;
    const paragraphIndex = pickParagraphIndex(pool, lastIdx);
    room.lastParagraphIndexByMode.set(room.difficulty, paragraphIndex);

    room.paragraph = pool[paragraphIndex];
    room.phase = 'countdown';
    room.countdownEndsAt = nowMs + COUNTDOWN_MS;
    room.matchStartsAt = room.countdownEndsAt;
    room.matchEndsAt = room.matchStartsAt + room.durationMs;
    room.retryVotes.clear();
    room.rematchProposal = null;
    room.lastBroadcastKey.clear();
    room.lastResult = null;

    for (const pid of room.playerIds) {
      room.progress.set(pid, emptyProgress());
    }

    addRoomTimer(room, COUNTDOWN_MS, () => {
      if (rooms.get(room.id) !== room || room.phase !== 'countdown') return;
      room.phase = 'racing';
    });

    addRoomTimer(room, COUNTDOWN_MS + room.durationMs, () => {
      if (rooms.get(room.id) !== room || room.phase === 'results') return;
      room.phase = 'finalizing';
    });

    addRoomTimer(room, COUNTDOWN_MS + room.durationMs + FINAL_FLUSH_GRACE_MS, () => {
      const cmds = finalizeRoom(room.id);
      if (cmds.length > 0) onAsyncCommands(cmds);
    });

    const [idA, idB] = room.playerIds;
    return [
      {
        type: 'emit_player',
        playerId: idA,
        event: 'match:start',
        payload: {
          roomId: room.id,
          opponentId: idB,
          difficulty: room.difficulty,
          durationMs: room.durationMs,
          paragraph: room.paragraph,
          countdownEndsAt: room.countdownEndsAt,
          matchStartsAt: room.matchStartsAt,
          matchEndsAt: room.matchEndsAt,
        },
      },
      {
        type: 'emit_player',
        playerId: idB,
        event: 'match:start',
        payload: {
          roomId: room.id,
          opponentId: idA,
          difficulty: room.difficulty,
          durationMs: room.durationMs,
          paragraph: room.paragraph,
          countdownEndsAt: room.countdownEndsAt,
          matchStartsAt: room.matchStartsAt,
          matchEndsAt: room.matchEndsAt,
        },
      },
    ];
  }

  function buildMatchStatePayload(room, selfId) {
    const nowMs = now();
    const opponentId = room.playerIds[0] === selfId ? room.playerIds[1] : room.playerIds[0];

    if (room.phase === 'lobby') {
      return {
        roomId: room.id,
        phase: 'lobby',
        opponentId,
        difficulty: room.difficulty,
        durationMs: room.durationMs,
        paragraph: '',
        countdownEndsAt: 0,
        matchStartsAt: 0,
        matchEndsAt: 0,
        selfProgress: publicStats(emptyProgress()),
        opponentProgress: publicStats(emptyProgress()),
        result: null,
        retryReadyIds: [],
      };
    }

    const selfEntry = room.phase === 'results'
      ? room.progress.get(selfId)
      : computePlayerEntry(room, selfId, nowMs);
    const opponentEntry = room.phase === 'results'
      ? room.progress.get(opponentId)
      : computePlayerEntry(room, opponentId, nowMs);

    return {
      roomId: room.id,
      phase: room.phase,
      opponentId,
      difficulty: room.difficulty,
      durationMs: room.durationMs,
      paragraph: room.paragraph,
      countdownEndsAt: room.countdownEndsAt,
      matchStartsAt: room.matchStartsAt,
      matchEndsAt: room.matchEndsAt,
      selfProgress: publicStats(selfEntry),
      opponentProgress: publicStats(opponentEntry),
      result: room.lastResult,
      retryReadyIds: [...room.retryVotes],
      rematchProposal: room.rematchProposal,
    };
  }

  return {
    allowPing(socketId) {
      let rates = pingRates.get(socketId);
      if (!rates) {
        rates = new Map();
        pingRates.set(socketId, rates);
      }
      return checkRateLimit(rates, 'ping', now());
    },

    hello(socketId, payload = {}) {
      const nowMs = now();
      const existingBound = getPlayerBySocket(socketId);
      if (existingBound) {
        return [
          {
            type: 'emit_socket',
            socketId,
            event: 'session:ready',
            payload: {
              playerId: existingBound.id,
              sessionToken: existingBound.sessionToken,
              serverNow: nowMs,
              restoredRoomId: existingBound.roomId,
            },
          },
        ];
      }

      const token = typeof payload?.sessionToken === 'string' ? payload.sessionToken : null;
      if (token && tokenToPlayerId.has(token)) {
        const player = players.get(tokenToPlayerId.get(token));
        // Only reclaim a disconnected player; if socketId !== null (e.g., Chrome Duplicate Tab), issue a fresh ID.
        if (player && player.socketId === null) {
          if (player.disconnectTimer !== null) {
            clearTimer(player.disconnectTimer);
            player.disconnectTimer = null;
          }
          player.socketId = socketId;
          socketToPlayerId.set(socketId, player.id);

          const cmds = [
            {
              type: 'emit_socket',
              socketId,
              event: 'session:ready',
              payload: {
                playerId: player.id,
                sessionToken: player.sessionToken,
                serverNow: nowMs,
                restoredRoomId: player.roomId,
              },
            },
          ];

          if (player.roomId) {
            const room = rooms.get(player.roomId);
            if (room) {
              cmds.push({ type: 'join_room', socketId, roomId: room.id });
              cmds.push({
                type: 'emit_socket',
                socketId,
                event: 'match:state',
                payload: buildMatchStatePayload(room, player.id),
              });
            }
          }
          return cmds;
        }
      }

      if (players.size >= MAX_PLAYERS) {
        return [
          {
            type: 'emit_socket',
            socketId,
            event: 'invite:error',
            payload: { message: 'Server is full, try again soon' },
          },
          { type: 'disconnect_socket', socketId },
        ];
      }

      const id = generatePlayerId();
      const sessionToken = randomToken();
      const player = {
        id,
        sessionToken,
        socketId,
        status: 'idle',
        roomId: null,
        inviteId: null,
        disconnectTimer: null,
        rates: new Map(),
      };
      players.set(id, player);
      tokenToPlayerId.set(sessionToken, id);
      socketToPlayerId.set(socketId, id);

      return [
        {
          type: 'emit_socket',
          socketId,
          event: 'session:ready',
          payload: { playerId: id, sessionToken, serverNow: nowMs, restoredRoomId: null },
        },
      ];
    },

    inviteSend(socketId, payload = {}) {
      const sender = getPlayerBySocket(socketId);
      if (!sender) return [];

      const nowMs = now();
      if (!checkRateLimit(sender.rates, 'invite', nowMs)) {
        return [{ type: 'emit_socket', socketId, event: 'invite:error', payload: { message: 'Too many invites, slow down' } }];
      }

      if (sender.status !== 'idle') {
        return [{ type: 'emit_socket', socketId, event: 'invite:error', payload: { message: 'Finish your current request first' } }];
      }

      const rawTarget = typeof payload?.targetId === 'string' ? payload.targetId.trim() : '';
      if (!/^\d{4}$/.test(rawTarget)) {
        return [{ type: 'emit_socket', socketId, event: 'invite:error', payload: { message: 'Enter a valid 4-digit ID' } }];
      }

      if (rawTarget === sender.id) {
        return [{ type: 'emit_socket', socketId, event: 'invite:error', payload: { message: "You can't invite yourself" } }];
      }

      const target = players.get(rawTarget);
      if (!target || target.socketId === null) {
        return [{ type: 'emit_socket', socketId, event: 'invite:error', payload: { message: 'No user found' } }];
      }

      if (target.status === 'in_room') {
        return [{ type: 'emit_socket', socketId, event: 'invite:error', payload: { message: 'Player is already in a match' } }];
      }

      if (target.status !== 'idle') {
        return [{ type: 'emit_socket', socketId, event: 'invite:error', payload: { message: 'Player already has a pending invite' } }];
      }

      if (isOnCooldown(sender.id, target.id, nowMs)) {
        return [{ type: 'emit_socket', socketId, event: 'invite:error', payload: { message: 'Wait a few seconds before inviting again' } }];
      }

      const inviteId = randomToken();
      const expiresAt = nowMs + INVITE_TTL_MS;
      const timeout = setTimer(() => {
        const closed = closeInvite(inviteId, 'expired', { applyCooldown: true });
        if (closed && closed.cmds.length > 0) onAsyncCommands(closed.cmds);
      }, INVITE_TTL_MS);

      pendingInvites.set(inviteId, { id: inviteId, fromId: sender.id, toId: target.id, expiresAt, timeout });
      sender.status = 'inviting';
      sender.inviteId = inviteId;
      target.status = 'invited';
      target.inviteId = inviteId;

      return [
        { type: 'emit_player', playerId: sender.id, event: 'invite:sent', payload: { inviteId, toId: target.id, expiresAt } },
        { type: 'emit_player', playerId: target.id, event: 'invite:incoming', payload: { inviteId, fromId: sender.id, expiresAt } },
      ];
    },

    inviteCancel(socketId, payload = {}) {
      const sender = getPlayerBySocket(socketId);
      const inviteId = payload?.inviteId;
      if (!sender || !isNonEmptyString(inviteId)) return [];
      const invite = pendingInvites.get(inviteId);
      if (!invite || invite.fromId !== sender.id) return [];

      const closed = closeInvite(inviteId, 'cancelled', { applyCooldown: true });
      return closed ? closed.cmds : [];
    },

    inviteRespond(socketId, payload = {}) {
      const target = getPlayerBySocket(socketId);
      const inviteId = payload?.inviteId;
      const accept = payload?.accept;
      if (!target || !isNonEmptyString(inviteId) || typeof accept !== 'boolean') return [];

      const invite = pendingInvites.get(inviteId);
      if (!invite || invite.toId !== target.id) return [];

      if (!accept) {
        const closed = closeInvite(inviteId, 'declined', { applyCooldown: true });
        return closed ? closed.cmds : [];
      }

      pendingInvites.delete(inviteId);
      clearTimer(invite.timeout);

      const sender = players.get(invite.fromId);
      if (!sender || sender.socketId === null || target.socketId === null) {
        if (sender && sender.inviteId === inviteId) {
          sender.inviteId = null;
          sender.status = 'idle';
        }
        target.inviteId = null;
        target.status = 'idle';
        return [{ type: 'emit_player', playerId: target.id, event: 'invite:closed', payload: { inviteId, reason: 'offline' } }];
      }

      const roomId = randomToken();
      const room = {
        id: roomId,
        playerIds: [sender.id, target.id],
        phase: 'lobby',
        difficulty: DEFAULT_DIFFICULTY,
        durationMs: DEFAULT_DURATION_MS,
        paragraph: '',
        lastParagraphIndexByMode: new Map(),
        countdownEndsAt: 0,
        matchStartsAt: 0,
        matchEndsAt: 0,
        timers: new Set(),
        progress: new Map(),
        lastBroadcastKey: new Map(),
        retryVotes: new Set(),
        rematchProposal: null,
        lastResult: null,
      };
      rooms.set(roomId, room);

      sender.inviteId = null;
      sender.roomId = roomId;
      sender.status = 'in_room';
      target.inviteId = null;
      target.roomId = roomId;
      target.status = 'in_room';

      return [
        { type: 'join_room', socketId: sender.socketId, roomId },
        { type: 'join_room', socketId: target.socketId, roomId },
        {
          type: 'emit_player',
          playerId: sender.id,
          event: 'lobby:open',
          payload: {
            roomId,
            opponentId: target.id,
            difficulty: room.difficulty,
            durationMs: room.durationMs,
          },
        },
        {
          type: 'emit_player',
          playerId: target.id,
          event: 'lobby:open',
          payload: {
            roomId,
            opponentId: sender.id,
            difficulty: room.difficulty,
            durationMs: room.durationMs,
          },
        },
      ];
    },

    lobbyUpdate(socketId, payload = {}) {
      const player = getPlayerBySocket(socketId);
      if (!player || !player.roomId || payload?.roomId !== player.roomId) return [];

      const room = rooms.get(player.roomId);
      if (!room || room.phase !== 'lobby') return [];

      let changed = false;
      if (typeof payload.difficulty === 'string' && DIFFICULTIES.includes(payload.difficulty)) {
        if (room.difficulty !== payload.difficulty) {
          room.difficulty = payload.difficulty;
          changed = true;
        }
      }
      if (typeof payload.durationMs === 'number' && DURATIONS_MS.includes(payload.durationMs)) {
        if (room.durationMs !== payload.durationMs) {
          room.durationMs = payload.durationMs;
          changed = true;
        }
      }

      if (!changed) return [];
      return [
        {
          type: 'emit_room',
          roomId: room.id,
          event: 'lobby:updated',
          payload: {
            roomId: room.id,
            difficulty: room.difficulty,
            durationMs: room.durationMs,
            updatedBy: player.id,
          },
        },
      ];
    },

    lobbyStart(socketId, payload = {}) {
      const player = getPlayerBySocket(socketId);
      if (!player || !player.roomId || payload?.roomId !== player.roomId) return [];

      const room = rooms.get(player.roomId);
      if (!room || room.phase !== 'lobby') return [];

      return startRound(room);
    },

    raceProgress(socketId, payload = {}) {
      const player = getPlayerBySocket(socketId);
      if (!player || !player.roomId) return [];

      const nowMs = now();
      if (!checkRateLimit(player.rates, 'progress', nowMs)) return [];

      const roomId = payload?.roomId;
      const typedText = payload?.typedText;
      if (roomId !== player.roomId || typeof typedText !== 'string') return [];

      const room = rooms.get(roomId);
      if (!room || (room.phase !== 'racing' && room.phase !== 'finalizing')) return [];

      const entry = room.progress.get(player.id);
      if (!entry || entry.finishedAt !== null) return [];

      const capped = typedText.slice(0, room.paragraph.length + 32);
      const effectiveNow = Math.min(nowMs, room.matchEndsAt);
      const elapsedMs = Math.max(0, effectiveNow - room.matchStartsAt);
      const scored = scoreTyping(room.paragraph, capped, elapsedMs);
      const finishedAt = scored.isComplete ? effectiveNow : null;

      room.progress.set(player.id, { ...scored, typedText: capped, finishedAt });

      const cmds = [];
      const key = `${scored.progressPct}|${scored.wpm}|${scored.wordsTyped}|${scored.errors}|${scored.accuracy}|${finishedAt ?? ''}`;
      if (room.lastBroadcastKey.get(player.id) !== key) {
        room.lastBroadcastKey.set(player.id, key);
        cmds.push({
          type: 'emit_room',
          roomId,
          exceptSocketId: socketId,
          event: 'race:opponent_progress',
          payload: {
            playerId: player.id,
            progressPct: scored.progressPct,
            wpm: scored.wpm,
            wordsTyped: scored.wordsTyped,
            accuracy: scored.accuracy,
            errors: scored.errors,
            finishedAt,
          },
        });
      }

      if (finishedAt !== null) {
        const bothFinished = room.playerIds.every((pid) => room.progress.get(pid)?.finishedAt !== null);
        if (bothFinished) {
          cmds.push(...finalizeRoom(roomId));
        }
      }

      return cmds;
    },

    matchRetry(socketId, payload = {}) {
      const player = getPlayerBySocket(socketId);
      if (!player || !player.roomId || payload?.roomId !== player.roomId) return [];

      const room = rooms.get(player.roomId);
      if (!room || room.phase !== 'results' || room.rematchProposal) return [];

      const opponentId = room.playerIds[0] === player.id ? room.playerIds[1] : room.playerIds[0];
      const difficulty = typeof payload.difficulty === 'string' && DIFFICULTIES.includes(payload.difficulty)
        ? payload.difficulty
        : room.difficulty;
      const durationMs = typeof payload.durationMs === 'number' && DURATIONS_MS.includes(payload.durationMs)
        ? payload.durationMs
        : room.durationMs;

      const proposal = { fromId: player.id, toId: opponentId, difficulty, durationMs };
      room.rematchProposal = proposal;

      return [
        {
          type: 'emit_player',
          playerId: player.id,
          event: 'rematch:sent',
          payload: { roomId: room.id, toId: opponentId, difficulty, durationMs },
        },
        {
          type: 'emit_player',
          playerId: opponentId,
          event: 'rematch:incoming',
          payload: { roomId: room.id, fromId: player.id, difficulty, durationMs },
        },
      ];
    },

    rematchCancel(socketId, payload = {}) {
      const player = getPlayerBySocket(socketId);
      if (!player || !player.roomId || payload?.roomId !== player.roomId) return [];

      const room = rooms.get(player.roomId);
      if (!room || !room.rematchProposal || room.rematchProposal.fromId !== player.id) return [];

      room.rematchProposal = null;
      return [
        {
          type: 'emit_room',
          roomId: room.id,
          event: 'rematch:closed',
          payload: { roomId: room.id, reason: 'cancelled' },
        },
      ];
    },

    rematchRespond(socketId, payload = {}) {
      const player = getPlayerBySocket(socketId);
      if (!player || !player.roomId || payload?.roomId !== player.roomId) return [];
      if (typeof payload?.accept !== 'boolean') return [];

      const room = rooms.get(player.roomId);
      if (!room || room.phase !== 'results' || !room.rematchProposal) return [];
      if (room.rematchProposal.toId !== player.id) return [];

      const proposal = room.rematchProposal;
      room.rematchProposal = null;

      if (!payload.accept) {
        return [
          {
            type: 'emit_room',
            roomId: room.id,
            event: 'rematch:closed',
            payload: { roomId: room.id, reason: 'declined' },
          },
        ];
      }

      room.difficulty = proposal.difficulty;
      room.durationMs = proposal.durationMs;
      return startRound(room);
    },

    matchExit(socketId, payload = {}) {
      const player = getPlayerBySocket(socketId);
      if (!player || !player.roomId || payload?.roomId !== player.roomId) return [];

      const room = rooms.get(player.roomId);
      if (!room) return [];

      const opponentId = room.playerIds[0] === player.id ? room.playerIds[1] : room.playerIds[0];
      const cmds = destroyRoom(room.id);
      cmds.push({
        type: 'emit_player',
        playerId: opponentId,
        event: 'match:opponent_left',
        payload: { reason: 'exited' },
      });
      return cmds;
    },

    disconnect(socketId) {
      pingRates.delete(socketId);
      const playerId = socketToPlayerId.get(socketId);
      socketToPlayerId.delete(socketId);
      if (!playerId) return [];

      const player = players.get(playerId);
      if (!player || player.socketId !== socketId) return [];

      if (player.status === 'idle') {
        deletePlayer(player);
        return [];
      }

      if (player.status === 'inviting' || player.status === 'invited') {
        const cmds = [];
        if (player.inviteId) {
          const closed = closeInvite(player.inviteId, 'offline');
          if (closed) cmds.push(...closed.cmds);
        }
        deletePlayer(player);
        return cmds;
      }

      player.socketId = null;
      const roomId = player.roomId;
      player.disconnectTimer = setTimer(() => {
        player.disconnectTimer = null;
        if (player.socketId !== null) return;

        const cmds = [];
        const room = roomId ? rooms.get(roomId) : null;
        if (room) {
          const opponentId = room.playerIds[0] === player.id ? room.playerIds[1] : room.playerIds[0];
          cmds.push(...destroyRoom(room.id));
          cmds.push({
            type: 'emit_player',
            playerId: opponentId,
            event: 'match:opponent_left',
            payload: { reason: 'disconnected' },
          });
        }
        deletePlayer(player);
        if (cmds.length > 0) onAsyncCommands(cmds);
      }, RECONNECT_GRACE_MS);

      return [];
    },

    getSocketIdForPlayer(playerId) {
      return players.get(playerId)?.socketId ?? null;
    },
  };
}
