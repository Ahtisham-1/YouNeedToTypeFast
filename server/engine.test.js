import assert from 'node:assert/strict';
import test from 'node:test';
import { determineWinner, normalizeTypedInput, scoreTyping } from '../shared/scoring.js';
import {
  COUNTDOWN_MS,
  FINAL_FLUSH_GRACE_MS,
  INVITE_TTL_MS,
  RECONNECT_GRACE_MS,
  createEngine,
} from './engine.js';
import { PARAGRAPHS_BY_MODE } from './paragraphs.js';

function createFakeClock() {
  let time = 1_000_000;
  let nextTimerId = 1;
  const timers = new Map();

  return {
    now: () => time,
    setTimer(fn, ms) {
      const id = nextTimerId++;
      timers.set(id, { at: time + ms, fn });
      return id;
    },
    clearTimer(id) {
      timers.delete(id);
    },
    advance(ms) {
      const target = time + ms;
      while (true) {
        let nextId = null;
        let nextAt = Infinity;
        for (const [id, entry] of timers) {
          if (entry.at <= target && entry.at < nextAt) {
            nextAt = entry.at;
            nextId = id;
          }
        }
        if (nextId === null) break;
        const entry = timers.get(nextId);
        timers.delete(nextId);
        time = entry.at;
        entry.fn();
      }
      time = target;
    },
    activeTimerCount: () => timers.size,
  };
}

function setup() {
  const clock = createFakeClock();
  const asyncCmds = [];
  let seq = 0;
  const engine = createEngine({
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    randomInt: (max) => (seq++ * 7) % max,
    randomToken: () => `tok-${++seq}`,
    paragraphsByMode: {
      easy: ['alpha beta gamma delta', 'apple river cloud stone', 'sunny green quiet park'],
      medium: ['Alpha, beta gamma.', 'One, two three.'],
      hard: ['Zqx-9: "alpha!" 42%', 'Kowalski; 98.4ms -> OK!'],
    },
    onAsyncCommands: (cmds) => asyncCmds.push(...cmds),
  });
  return { clock, engine, asyncCmds };
}

function findCmd(cmds, event, predicate = () => true) {
  return cmds.find((c) => c.event === event && predicate(c));
}

function openLobby(engine) {
  const helloA = findCmd(engine.hello('sA'), 'session:ready').payload;
  const helloB = findCmd(engine.hello('sB'), 'session:ready').payload;
  const sent = findCmd(engine.inviteSend('sA', { targetId: helloB.playerId }), 'invite:sent').payload;
  const acceptCmds = engine.inviteRespond('sB', { inviteId: sent.inviteId, accept: true });
  const lobbyA = findCmd(acceptCmds, 'lobby:open', (c) => c.playerId === helloA.playerId).payload;
  const lobbyB = findCmd(acceptCmds, 'lobby:open', (c) => c.playerId === helloB.playerId).payload;
  assert.equal(lobbyA.roomId, lobbyB.roomId);
  return { helloA, helloB, lobbyA, lobbyB };
}

function startMatch(engine, clock, { difficulty = 'easy', durationMs = 15_000 } = {}) {
  const { helloA, helloB, lobbyA } = openLobby(engine);
  engine.lobbyUpdate('sA', { roomId: lobbyA.roomId, difficulty, durationMs });
  const startCmds = engine.lobbyStart('sB', { roomId: lobbyA.roomId });
  const matchA = findCmd(startCmds, 'match:start', (c) => c.playerId === helloA.playerId).payload;
  const matchB = findCmd(startCmds, 'match:start', (c) => c.playerId === helloB.playerId).payload;
  assert.equal(matchA.paragraph, matchB.paragraph);
  assert.equal(matchA.difficulty, difficulty);
  assert.equal(matchA.durationMs, durationMs);
  assert.equal(matchA.countdownEndsAt - (clock.now()), COUNTDOWN_MS);
  clock.advance(COUNTDOWN_MS);
  return { helloA, helloB, matchA, matchB };
}

test('paragraph pools match easy/medium/hard rules strictly', () => {
  assert.ok(PARAGRAPHS_BY_MODE.easy.length >= 8);
  assert.ok(PARAGRAPHS_BY_MODE.medium.length >= 8);
  assert.ok(PARAGRAPHS_BY_MODE.hard.length >= 8);

  for (const [i, p] of PARAGRAPHS_BY_MODE.easy.entries()) {
    assert.match(p, /^[a-z]+( [a-z]+)*$/, `Easy paragraph ${i} must be lowercase words only`);
    assert.ok(p.split(' ').length >= 130, `Easy paragraph ${i} too short`);
  }
  for (const [i, p] of PARAGRAPHS_BY_MODE.medium.entries()) {
    assert.match(p, /^[A-Za-z,. ]+$/, `Medium paragraph ${i} should use only letters, commas, periods, and spaces`);
    assert.ok(p.includes(',') && p.includes('.'), `Medium paragraph ${i} missing commas/periods`);
    assert.ok(!p.includes('  '), `Medium paragraph ${i} has double spaces`);
    assert.ok(p.split(' ').length >= 100, `Medium paragraph ${i} too short`);
  }
  for (const [i, p] of PARAGRAPHS_BY_MODE.hard.entries()) {
    assert.match(p, /^[\x20-\x7e]+$/, `Hard paragraph ${i} must be ASCII`);
    assert.ok(!p.includes('  '), `Hard paragraph ${i} has double spaces`);
    assert.ok(/\d/.test(p) && /[-;:"!?%]/.test(p), `Hard paragraph ${i} should include numbers and hard punctuation`);
  }
});

test('scoreTyping handles empty input, typos without cascading, extra chars, spaces, and 3s floor', () => {
  const passage = 'hello world test';
  assert.deepEqual(scoreTyping(passage, '', 0), {
    correctChars: 0,
    totalTyped: 0,
    errors: 0,
    wordsTyped: 0,
    accuracy: 100,
    wpm: 0,
    progressPct: 0,
    isComplete: false,
  });

  const typo = scoreTyping(passage, 'hxllo world ', 10_000);
  assert.equal(typo.wordsTyped, 1);
  assert.equal(typo.errors, 2);
  assert.equal(typo.correctChars, 10);

  const extra = scoreTyping(passage, 'hellooo world', 10_000);
  assert.equal(extra.errors, 3);
  assert.equal(extra.wordsTyped, 0);

  assert.equal(normalizeTypedInput('  hello   world\n', 50), 'hello world ');

  const spike = scoreTyping(passage, 'hello ', 500);
  assert.equal(spike.wpm, Math.round((6 / 5) / (3 / 60)));

  const done = scoreTyping(passage, passage, 60_000);
  assert.equal(done.isComplete, true);
  assert.equal(done.wordsTyped, 3);
  assert.equal(done.accuracy, 100);
  assert.equal(done.progressPct, 100);

  assert.deepEqual(determineWinner('1', { wpm: 60, accuracy: 90 }, '2', { wpm: 65, accuracy: 80 }), {
    winnerId: '2',
    isTie: false,
  });
  assert.deepEqual(determineWinner('1', { wpm: 60, accuracy: 95 }, '2', { wpm: 60, accuracy: 92 }), {
    winnerId: '1',
    isTie: false,
  });
  assert.deepEqual(determineWinner('1', { wpm: 60, accuracy: 95 }, '2', { wpm: 60, accuracy: 95 }), {
    winnerId: null,
    isTie: true,
  });
});

test('lobby syncs mode and duration and ignores invalid values', () => {
  const { engine } = setup();
  const { lobbyA } = openLobby(engine);

  const bad = engine.lobbyUpdate('sA', { roomId: lobbyA.roomId, difficulty: 'insane', durationMs: 9999 });
  assert.deepEqual(bad, []);

  const upd = engine.lobbyUpdate('sB', { roomId: lobbyA.roomId, difficulty: 'hard', durationMs: 15_000 });
  const msg = findCmd(upd, 'lobby:updated').payload;
  assert.equal(msg.difficulty, 'hard');
  assert.equal(msg.durationMs, 15_000);

  // Starting twice is ignored once countdown started
  const s1 = engine.lobbyStart('sA', { roomId: lobbyA.roomId });
  assert.ok(findCmd(s1, 'match:start'));
  assert.deepEqual(engine.lobbyStart('sB', { roomId: lobbyA.roomId }), []);
});

test('hello is idempotent per socket and prevents Chrome duplicate-tab token hijack', () => {
  const { engine } = setup();
  const first = findCmd(engine.hello('s1'), 'session:ready').payload;
  const repeat = findCmd(engine.hello('s1'), 'session:ready').payload;
  assert.equal(first.playerId, repeat.playerId);

  const dupTab = findCmd(engine.hello('s2', { sessionToken: first.sessionToken }), 'session:ready').payload;
  assert.notEqual(dupTab.playerId, first.playerId);
  assert.notEqual(dupTab.sessionToken, first.sessionToken);
});

test('invite validation, cooldown, decline, expiry, offline close', () => {
  const { engine, clock, asyncCmds } = setup();
  const a = findCmd(engine.hello('sA'), 'session:ready').payload;
  const b = findCmd(engine.hello('sB'), 'session:ready').payload;

  assert.equal(findCmd(engine.inviteSend('sA', null), 'invite:error').payload.message, 'Enter a valid 4-digit ID');
  assert.equal(findCmd(engine.inviteSend('sA', { targetId: a.playerId }), 'invite:error').payload.message, "You can't invite yourself");
  assert.equal(findCmd(engine.inviteSend('sA', { targetId: '9999' }), 'invite:error').payload.message, 'No user found');

  const inv1 = findCmd(engine.inviteSend('sA', { targetId: b.playerId }), 'invite:sent').payload;
  const declined = engine.inviteRespond('sB', { inviteId: inv1.inviteId, accept: false });
  assert.equal(findCmd(declined, 'invite:closed', (c) => c.playerId === a.playerId).payload.reason, 'declined');
  assert.equal(
    findCmd(engine.inviteSend('sA', { targetId: b.playerId }), 'invite:error').payload.message,
    'Wait a few seconds before inviting again',
  );

  clock.advance(10_001);
  const inv2 = findCmd(engine.inviteSend('sA', { targetId: b.playerId }), 'invite:sent').payload;
  assert.ok(inv2.inviteId);
  clock.advance(INVITE_TTL_MS);
  assert.equal(asyncCmds.at(-1).event, 'invite:closed');
  assert.equal(asyncCmds.at(-1).payload.reason, 'expired');

  clock.advance(10_001);
  engine.inviteSend('sA', { targetId: b.playerId });
  const offCmds = engine.disconnect('sB');
  assert.equal(findCmd(offCmds, 'invite:closed', (c) => c.playerId === a.playerId).payload.reason, 'offline');
  assert.equal(clock.activeTimerCount(), 0);
});

test('match lifecycle: 3s countdown, 15s timer, 250ms grace, change-only progress, early finish, retry new paragraph', () => {
  const { engine, clock, asyncCmds } = setup();
  const { helloA, helloB, matchA } = startMatch(engine, clock, { difficulty: 'easy', durationMs: 15_000 });

  const p1 = engine.raceProgress('sA', { roomId: matchA.roomId, typedText: 'alpha ' });
  const p2 = engine.raceProgress('sA', { roomId: matchA.roomId, typedText: 'alpha ' });
  assert.equal(p1.filter((c) => c.event === 'race:opponent_progress').length, 1);
  assert.equal(p2.filter((c) => c.event === 'race:opponent_progress').length, 0);

  clock.advance(15_000);
  const lateFlush = engine.raceProgress('sB', { roomId: matchA.roomId, typedText: matchA.paragraph.slice(0, 10) });
  assert.equal(lateFlush.length, 1);

  clock.advance(FINAL_FLUSH_GRACE_MS);
  const ended = findCmd(asyncCmds, 'match:ended').payload;
  assert.equal(ended.difficulty, 'easy');
  assert.equal(ended.durationMs, 15_000);
  assert.equal(ended.players[helloA.playerId].wordsTyped, 1);
  assert.ok(ended.players[helloB.playerId].progressPct > 0);
  assert.equal(clock.activeTimerCount(), 0);

  // Retry proposal with custom mode & timer -> reject -> re-propose -> accept starts new synced match
  const prop1 = engine.matchRetry('sA', { roomId: matchA.roomId, difficulty: 'hard', durationMs: 30_000 });
  assert.equal(findCmd(prop1, 'rematch:sent', (c) => c.playerId === helloA.playerId).payload.difficulty, 'hard');
  assert.equal(findCmd(prop1, 'rematch:incoming', (c) => c.playerId === helloB.playerId).payload.durationMs, 30_000);

  const rejected = engine.rematchRespond('sB', { roomId: matchA.roomId, accept: false });
  assert.equal(findCmd(rejected, 'rematch:closed').payload.reason, 'declined');

  // Re-propose same mode & duration -> accept gives a DIFFERENT paragraph
  engine.matchRetry('sA', { roomId: matchA.roomId, difficulty: 'easy', durationMs: 15_000 });
  const accepted = engine.rematchRespond('sB', { roomId: matchA.roomId, accept: true });
  const rematchA = findCmd(accepted, 'match:start', (c) => c.playerId === helloA.playerId).payload;
  assert.notEqual(rematchA.paragraph, matchA.paragraph);
  assert.equal(rematchA.difficulty, 'easy');
  assert.equal(rematchA.durationMs, 15_000);

  // Also test cancel flow on rematch proposal after early finish
  clock.advance(COUNTDOWN_MS);
  engine.raceProgress('sA', { roomId: rematchA.roomId, typedText: rematchA.paragraph });
  const bothDone = engine.raceProgress('sB', { roomId: rematchA.roomId, typedText: rematchA.paragraph });
  assert.ok(findCmd(bothDone, 'match:ended'));
  engine.matchRetry('sB', { roomId: rematchA.roomId, difficulty: 'medium', durationMs: 60_000 });
  const cancelled = engine.rematchCancel('sB', { roomId: rematchA.roomId });
  assert.equal(findCmd(cancelled, 'rematch:closed').payload.reason, 'cancelled');
  assert.equal(clock.activeTimerCount(), 0);
});

test('in_room reconnect restores lobby or racing match:state and stale socket disconnect does not kick player', () => {
  const { engine, clock, asyncCmds } = setup();
  const { helloA, helloB, matchA } = startMatch(engine, clock, { difficulty: 'medium', durationMs: 30_000 });

  engine.raceProgress('sA', { roomId: matchA.roomId, typedText: matchA.paragraph.slice(0, 6) });
  engine.disconnect('sA');
  clock.advance(2_000);
  const reclaim = engine.hello('sA2', { sessionToken: helloA.sessionToken });
  assert.equal(findCmd(reclaim, 'session:ready').payload.playerId, helloA.playerId);
  const restored = findCmd(reclaim, 'match:state').payload;
  assert.equal(restored.phase, 'racing');
  assert.equal(restored.difficulty, 'medium');
  assert.equal(restored.durationMs, 30_000);

  assert.deepEqual(engine.disconnect('sA'), []);
  clock.advance(10_000);
  assert.equal(asyncCmds.some((c) => c.event === 'match:opponent_left'), false);

  const exitCmds = engine.matchExit('sA2', { roomId: matchA.roomId });
  assert.equal(findCmd(exitCmds, 'match:opponent_left', (c) => c.playerId === helloB.playerId).payload.reason, 'exited');
  assert.equal(clock.activeTimerCount(), 0);
});

test('disconnect during results retry wait notifies opponent after 10s grace period', () => {
  const { engine, clock, asyncCmds } = setup();
  const { helloA, helloB, matchA } = startMatch(engine, clock, { durationMs: 15_000 });
  clock.advance(15_000 + FINAL_FLUSH_GRACE_MS);

  engine.matchRetry('sA', { roomId: matchA.roomId });
  engine.disconnect('sB');
  clock.advance(RECONNECT_GRACE_MS);

  const left = findCmd(asyncCmds, 'match:opponent_left', (c) => c.playerId === helloA.playerId);
  assert.equal(left.payload.reason, 'disconnected');
  assert.equal(engine.getSocketIdForPlayer(helloB.playerId), null);
  assert.equal(clock.activeTimerCount(), 0);
});

test('rate limits reject invite flooding and ping flooding', () => {
  const { engine } = setup();
  engine.hello('sA');
  for (let i = 0; i < 5; i++) {
    engine.inviteSend('sA', { targetId: '9999' });
  }
  const blocked = engine.inviteSend('sA', { targetId: '9999' });
  assert.equal(findCmd(blocked, 'invite:error').payload.message, 'Too many invites, slow down');

  for (let i = 0; i < 10; i++) assert.equal(engine.allowPing('sP'), true);
  assert.equal(engine.allowPing('sP'), false);
});
