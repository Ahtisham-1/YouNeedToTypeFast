import assert from 'node:assert/strict';
import test from 'node:test';
import { determineWinner, normalizeTypedInput, scoreTyping } from '../shared/scoring.js';
import {
  COUNTDOWN_MS,
  FINAL_FLUSH_GRACE_MS,
  INVITE_TTL_MS,
  RACE_DURATION_MS,
  RECONNECT_GRACE_MS,
  createEngine,
} from './engine.js';
import { PARAGRAPHS } from './paragraphs.js';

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
    paragraphs: [
      'alpha beta gamma delta',
      'one two three four',
      'red green blue yellow',
    ],
    onAsyncCommands: (cmds) => asyncCmds.push(...cmds),
  });
  return { clock, engine, asyncCmds };
}

function findCmd(cmds, event, predicate = () => true) {
  return cmds.find((c) => c.event === event && predicate(c));
}

function startMatch(engine, clock) {
  const helloA = findCmd(engine.hello('sA'), 'session:ready').payload;
  const helloB = findCmd(engine.hello('sB'), 'session:ready').payload;
  const sent = findCmd(engine.inviteSend('sA', { targetId: helloB.playerId }), 'invite:sent').payload;
  const acceptCmds = engine.inviteRespond('sB', { inviteId: sent.inviteId, accept: true });
  const matchA = findCmd(acceptCmds, 'match:start', (c) => c.playerId === helloA.playerId).payload;
  const matchB = findCmd(acceptCmds, 'match:start', (c) => c.playerId === helloB.playerId).payload;
  assert.equal(matchA.paragraph, matchB.paragraph);
  clock.advance(COUNTDOWN_MS);
  return { helloA, helloB, matchA, matchB };
}

test('paragraphs are ASCII-only, single-spaced, and long enough for 1-minute races', () => {
  assert.ok(PARAGRAPHS.length >= 25, `Expected >=25 paragraphs, got ${PARAGRAPHS.length}`);
  for (const [i, p] of PARAGRAPHS.entries()) {
    assert.match(p, /^[\x20-\x7e]+$/, `Paragraph ${i} contains non-ASCII or control chars`);
    assert.equal(p, p.trim(), `Paragraph ${i} has leading/trailing whitespace`);
    assert.ok(!p.includes('  '), `Paragraph ${i} has double spaces`);
    const words = p.split(' ').length;
    assert.ok(words >= 130, `Paragraph ${i} too short (${words} words)`);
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

  // One wrong word does NOT cascade into the next word
  const typo = scoreTyping(passage, 'hxllo world ', 10_000);
  assert.equal(typo.wordsTyped, 1);
  assert.equal(typo.errors, 2); // 'x' + space after mismatched word
  assert.ok(typo.correctChars === 10); // h,l,l,o (4) + world (5) + trailing space (1)

  // Extra characters past target word count as errors
  const extra = scoreTyping(passage, 'hellooo world', 10_000);
  assert.equal(extra.errors, 3); // 'oo' + space after mismatched word
  assert.equal(extra.wordsTyped, 0);

  // Double spaces collapsed safely; single trailing space preserved for word advance
  assert.equal(normalizeTypedInput('  hello   world\n', 50), 'hello world ');

  // 3-second floor prevents wild second-1 WPM spikes
  const spike = scoreTyping(passage, 'hello ', 500);
  assert.equal(spike.wpm, Math.round((6 / 5) / (3 / 60))); // 24 WPM, not 144

  // Complete match
  const done = scoreTyping(passage, passage, 60_000);
  assert.equal(done.isComplete, true);
  assert.equal(done.wordsTyped, 3);
  assert.equal(done.accuracy, 100);
  assert.equal(done.progressPct, 100);

  // Winner tie-breaker by accuracy, then tie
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

test('hello is idempotent per socket and prevents Chrome duplicate-tab token hijack', () => {
  const { engine } = setup();
  const first = findCmd(engine.hello('s1'), 'session:ready').payload;
  const repeat = findCmd(engine.hello('s1'), 'session:ready').payload;
  assert.equal(first.playerId, repeat.playerId);

  // Same sessionToken while first socket is still connected -> fresh player ID!
  const dupTab = findCmd(engine.hello('s2', { sessionToken: first.sessionToken }), 'session:ready').payload;
  assert.notEqual(dupTab.playerId, first.playerId);
  assert.notEqual(dupTab.sessionToken, first.sessionToken);
});

test('invite validation, cooldown, cancel, decline, expiry, offline close, and rate limit', () => {
  const { engine, clock, asyncCmds } = setup();
  const a = findCmd(engine.hello('sA'), 'session:ready').payload;
  const b = findCmd(engine.hello('sB'), 'session:ready').payload;

  // Malformed, self, and unknown IDs
  assert.equal(findCmd(engine.inviteSend('sA', null), 'invite:error').payload.message, 'Enter a valid 4-digit ID');
  assert.equal(findCmd(engine.inviteSend('sA', { targetId: a.playerId }), 'invite:error').payload.message, "You can't invite yourself");
  assert.equal(findCmd(engine.inviteSend('sA', { targetId: '9999' }), 'invite:error').payload.message, 'No user found');

  // Send + decline -> 5s pair cooldown
  const inv1 = findCmd(engine.inviteSend('sA', { targetId: b.playerId }), 'invite:sent').payload;
  const declined = engine.inviteRespond('sB', { inviteId: inv1.inviteId, accept: false });
  assert.equal(findCmd(declined, 'invite:closed', (c) => c.playerId === a.playerId).payload.reason, 'declined');
  assert.equal(
    findCmd(engine.inviteSend('sA', { targetId: b.playerId }), 'invite:error').payload.message,
    'Wait a few seconds before inviting again',
  );

  // Advance past rate-limit window & cooldown -> send + expire at 30s
  clock.advance(10_001);
  const inv2 = findCmd(engine.inviteSend('sA', { targetId: b.playerId }), 'invite:sent').payload;
  assert.ok(inv2.inviteId);
  clock.advance(INVITE_TTL_MS);
  assert.equal(asyncCmds.at(-1).event, 'invite:closed');
  assert.equal(asyncCmds.at(-1).payload.reason, 'expired');

  // Advance past cooldown -> send + target disconnects -> immediate offline close
  clock.advance(10_001);
  engine.inviteSend('sA', { targetId: b.playerId });
  const offCmds = engine.disconnect('sB');
  assert.equal(findCmd(offCmds, 'invite:closed', (c) => c.playerId === a.playerId).payload.reason, 'offline');
  assert.equal(clock.activeTimerCount(), 0);
});

test('match lifecycle: 250ms finalizing grace, change-only progress, early finish, retry new paragraph', () => {
  const { engine, clock, asyncCmds } = setup();
  const { helloA, helloB, matchA } = startMatch(engine, clock);

  // Identical progress sent twice -> only first broadcasts
  const p1 = engine.raceProgress('sA', { roomId: matchA.roomId, typedText: 'alpha ' });
  const p2 = engine.raceProgress('sA', { roomId: matchA.roomId, typedText: 'alpha ' });
  assert.equal(p1.filter((c) => c.event === 'race:opponent_progress').length, 1);
  assert.equal(p2.filter((c) => c.event === 'race:opponent_progress').length, 0);

  // Advance to exactly 60.0s -> finalizing grace window accepts final packet!
  clock.advance(RACE_DURATION_MS);
  const lateFlush = engine.raceProgress('sB', { roomId: matchA.roomId, typedText: matchA.paragraph.slice(0, 10) });
  assert.equal(lateFlush.length, 1);

  // Advance 250ms -> match ends with server-scored stats
  clock.advance(FINAL_FLUSH_GRACE_MS);
  const ended = findCmd(asyncCmds, 'match:ended').payload;
  assert.equal(ended.players[helloA.playerId].wordsTyped, 1);
  assert.ok(ended.players[helloB.playerId].progressPct > 0);
  assert.equal(clock.activeTimerCount(), 0);

  // Retry: single vote waits; second vote starts new round with DIFFERENT paragraph
  const vote1 = engine.matchRetry('sA', { roomId: matchA.roomId });
  assert.equal(findCmd(vote1, 'match:retry_status').payload.readyIds[0], helloA.playerId);
  const vote2 = engine.matchRetry('sB', { roomId: matchA.roomId });
  const rematchA = findCmd(vote2, 'match:start', (c) => c.playerId === helloA.playerId).payload;
  assert.notEqual(rematchA.paragraph, matchA.paragraph);

  // Early finish by both players ends match before 60s
  clock.advance(COUNTDOWN_MS);
  engine.raceProgress('sA', { roomId: rematchA.roomId, typedText: rematchA.paragraph });
  const bothDone = engine.raceProgress('sB', { roomId: rematchA.roomId, typedText: rematchA.paragraph });
  assert.ok(findCmd(bothDone, 'match:ended'));
  assert.equal(clock.activeTimerCount(), 0);
});

test('in_room reconnect restores match:state and stale socket disconnect does not kick player', () => {
  const { engine, clock, asyncCmds } = setup();
  const { helloA, helloB, matchA } = startMatch(engine, clock);

  engine.raceProgress('sA', { roomId: matchA.roomId, typedText: 'alpha ' });

  // A drops, reconnects on sA2 within 10s
  engine.disconnect('sA');
  clock.advance(2_000);
  const reclaim = engine.hello('sA2', { sessionToken: helloA.sessionToken });
  assert.equal(findCmd(reclaim, 'session:ready').payload.playerId, helloA.playerId);
  assert.equal(findCmd(reclaim, 'session:ready').payload.restoredRoomId, matchA.roomId);
  const restored = findCmd(reclaim, 'match:state').payload;
  assert.equal(restored.phase, 'racing');
  assert.equal(restored.selfProgress.wordsTyped, 1);

  // Late disconnect from old socket sA MUST be ignored
  const stale = engine.disconnect('sA');
  assert.deepEqual(stale, []);

  // Advance past original 10s window -> player A must STILL be connected and untouched
  clock.advance(10_000);
  assert.equal(asyncCmds.some((c) => c.event === 'match:opponent_left'), false);

  // Exit notifies opponent cleanly and leaves zero timers
  const exitCmds = engine.matchExit('sA2', { roomId: matchA.roomId });
  assert.equal(findCmd(exitCmds, 'match:opponent_left', (c) => c.playerId === helloB.playerId).payload.reason, 'exited');
  assert.equal(clock.activeTimerCount(), 0);
});

test('disconnect during results retry wait notifies opponent after 10s grace period', () => {
  const { engine, clock, asyncCmds } = setup();
  const { helloA, helloB, matchA } = startMatch(engine, clock);
  clock.advance(RACE_DURATION_MS + FINAL_FLUSH_GRACE_MS);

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
