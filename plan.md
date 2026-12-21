# Multiplayer Typing Race — Build Plan (`plan.md`)

> Single source of truth for building a fast, reliable, real-time 1v1 typing race web app.
> Hardened with: **codebase-design**, **security-audit**, **ponytail (ultra)**, **andrej-karpathy-skill**, and **writing-plans**.
> Follow phases **in order**. Do not advance until the current phase gate passes. Do not add unrequested features.

**Goal:** Ship a zero-auth, zero-database 1v1 live typing race website for desktop and mobile phones tonight.

**Architecture:** One deep, transport-free state-machine module (`server/engine.js`) owns all players, invites, rooms, timers, and invariants; `server/index.js` is a thin Socket.IO adapter forwarding intents and emitting returned outbound commands. One pure scoring module (`shared/scoring.js`) is imported by both server and client so live visuals and authoritative final results can never drift apart.

**Tech Stack:** Vite + React (ESM JS, responsive CSS with `100dvh`), Node.js + Express + Socket.IO, in-memory `Map` stores only, `node:test` for fast unit/engine tests.

---

## Global Constraints

- **Multiplayer only** — no solo mode.
- **No accounts, login, usernames, friend lists, sidebar UI, chat, leaderboards, match history, or database.**
- **ID format**: exact **4-digit numeric string** (`"1000"`–`"9999"`), random with collision check. (`shortcut: 9,000 concurrent slots max, expand to 5 digits if active players ever exceed 5,000.`)
- **Timing**: `COUNTDOWN_MS = 5_000` (5s), `RACE_DURATION_MS = 60_000` (60s), `INVITE_TTL_MS = 30_000` (30s), `RECONNECT_GRACE_MS = 10_000` (10s, **`in_room` only**), `FINAL_FLUSH_GRACE_MS = 250`, `PAIR_INVITE_COOLDOWN_MS = 5_000`, `MAX_PLAYERS = 2_000`.
- **Network**: Never hardcode `http://localhost:3000` on client (`io({ autoConnect: false })`, relative same-origin). Express binds to `0.0.0.0` on `process.env.PORT || 3000`. Vite dev server sets `host: true` and proxies `/socket.io` with `ws: true`. **No wildcard CORS** (`origin: '*'` forbidden; same-origin works in both Vite proxy and Express prod serving).
- **Socket.IO payload cap**: `maxHttpBufferSize: 16_384` (16 KB).
- **Paragraph pool**: 25 curated English paragraphs, **140–180 words each**, strictly ASCII (no smart quotes, em-dashes, newlines, or double spaces).
- **UI safety**: React JSX text rendering only (**never `dangerouslySetInnerHTML`**). Mobile typing input is a transparent overlaid `<input type="text">` (`font-size: 16px`, `opacity: 0`, `position: absolute; inset: 0`), never `display: none` or `top: -9999px`.

---

## Review Focus (Top 5 Real-World Failure Modes Pinned to Tests)

1. **Chrome "Duplicate Tab" copies `sessionStorage`** → If a new socket sends `session:hello` with a `sessionToken` whose player **already has an active `socketId !== null`**, reject reclaim and issue a **brand-new 4-digit ID** (prevents two tabs hijacking one player). *(Pinned in Phase 1 engine tests.)*
2. **Stale socket disconnect after rapid reconnect** → Old socket's `disconnect` fires after new socket reclaimed the player; guard `if (player.socketId !== socketId) return` ensures the reconnected player is never kicked. *(Pinned in Phase 1 engine tests.)*
3. **Final keystrokes lost at 60.0s boundary** → Server keeps a **250ms finalization grace window** after `matchEndsAt` (still computing WPM strictly using `matchEndsAt - matchStartsAt`) and client forces an immediate flush at `remaining <= 0`. *(Pinned in Phase 1 engine tests.)*
4. **Consecutive spaces / typo-cascade / extra chars in word** → Input rejects consecutive leading/double spaces, `scoreTyping` compares word-by-word so one typo never breaks the rest of the passage, and UI renders extra typed letters in red inside the active word. *(Pinned in Phase 1 scoring tests.)*
5. **Invite spam, malformed payloads, and duplicate `session:hello`** → Server enforces strict runtime type checks (`string` / `boolean`), per-socket rate limits (`invite:send`: 5/10s, `race:progress`: 20/s, `time:ping`: 10/10s), 5s pair cooldown after decline/cancel/expire, and idempotent `session:hello` (returns bound player if socket is already registered). *(Pinned in Phase 1 engine tests.)*

---

## Directory Structure (Minimal, Deep Modules)

```text
Typing-Multiplayer/
├── plan.md
├── package.json                  # Root scripts: dev, build, start, test
├── shared/
│   └── scoring.js                # SINGLE source of truth for scoring + input normalization
├── server/
│   ├── package.json              # express, socket.io
│   ├── paragraphs.js             # 25 ASCII paragraphs (140–180 words each)
│   ├── engine.js                 # Deep, pure-ish game state machine (DI clock/timers/rng)
│   ├── index.js                  # Thin Express + Socket.IO adapter + static dist + limits
│   └── engine.test.js            # Fast deterministic node:test suite (fake timers, <100ms)
└── client/
    ├── package.json              # react, react-dom, vite, @vitejs/plugin-react, socket.io-client
    ├── index.html
    ├── vite.config.js            # host: true, /socket.io proxy (ws: true), fs.allow ['..']
    └── src/
        ├── main.jsx
        ├── socket.js             # Singleton io({ autoConnect: false }) + RTT clock sync
        ├── App.jsx               # Thin view switcher + StrictMode-safe socket wiring
        ├── styles.css            # Responsive CSS (100dvh, >=16px inputs, >=44px tap targets)
        └── components/
            ├── HomeScreen.jsx          # Your 4-digit ID + Copy + Play With Friend
            ├── InviteModal.jsx         # Numeric 4-digit input, inline errors, Request sent
            ├── IncomingInviteModal.jsx # Accept / Decline live popup
            ├── RaceRoom.jsx            # 5s countdown, 60s timer, overlay input, live bars
            └── ResultsScreen.jsx       # Both players' stats, Winner/Tie, Retry, Exit
```

> Why fewer files than before? Folding `state.js`, `utils.js`, and `gameHandlers.js` into one deep `server/engine.js` eliminates shallow pass-through files and makes every state transition testable in milliseconds with fake timers. Moving `scoring.js` to `shared/scoring.js` eliminates duplicate-logic drift between server and client.

---

## Core Architecture & Interfaces

### 1. `shared/scoring.js` (Single Seam for Scoring & Input Normalization)

**Produces:**
- `normalizeTypedInput(raw, maxLen): string` — slices to `maxLen`, strips leading spaces, collapses consecutive spaces to a single `' '`, strips control chars/`\r`/`\n`.
- `scoreTyping(paragraph, rawTypedText, elapsedMs): { correctChars, totalTyped, errors, wordsTyped, accuracy, wpm, progressPct, isComplete }`
  - Splits `paragraph` and normalized `typedText` by `' '`.
  - Word-by-word comparison: a typo in word `i` never cascades into word `i + 1`.
  - Extra characters typed beyond `targetWords[i].length` count as errors.
  - Completed word `i` (`i < typedWords.length - 1 || isComplete`) adds `1` to `wordsTyped` only if `typedWords[i] === targetWords[i]`.
  - Trailing space between words counts as `1` char (correct iff preceding word matched exactly).
  - Live WPM floors `elapsedMinutes` at `3 / 60` (3s) to prevent second-1 spikes.
  - `progressPct` is clamped integer `0..100` based on `correctChars / paragraph.length`.
  - `isComplete` is `typedText === paragraph`.
- `determineWinner(idA, statsA, idB, statsB): { winnerId: string | null, isTie: boolean }`
  - Higher `wpm` wins; tie-breaker is higher `accuracy`; still equal → `{ winnerId: null, isTie: true }`.

### 2. `server/engine.js` (Deep State-Machine Module)

**Injected Dependencies (with production defaults):**
`createEngine({ now, setTimer, clearTimer, randomInt, randomToken, paragraphs })`

**Internal State (never leaked raw to callers; O(1) lookups):**
- `players: Map<playerId, { id, sessionToken, socketId, status: 'idle'|'inviting'|'invited'|'in_room', roomId, inviteId, disconnectTimer, rates: Map }>`
- `tokenToPlayerId: Map<sessionToken, playerId>`
- `socketToPlayerId: Map<socketId, playerId>`
- `pendingInvites: Map<inviteId, { id, fromId, toId, expiresAt, timeout }>`
- `pairCooldowns: Map<pairKey, expiresAt>` (canonical sorted `${min}:${max}`)
- `rooms: Map<roomId, { id, playerIds: [a, b], phase: 'countdown'|'racing'|'finalizing'|'results', paragraph, lastParagraphIndex, countdownEndsAt, matchStartsAt, matchEndsAt, timers: Timeout[], progress: Map<playerId, ProgressEntry>, lastBroadcastKey: Map<playerId, string>, retryVotes: Set<string>, lastResult }>`

**Return Contract:** Every handler returns an array of plain transport commands (so `engine.js` never touches Socket.IO directly!):
```js
// Command shapes returned by engine methods:
{ type: 'emit_socket', socketId, event, payload }
{ type: 'emit_player', playerId, event, payload }
{ type: 'emit_room',   roomId,   event, payload, exceptSocketId? }
{ type: 'join_room',   socketId, roomId }
{ type: 'leave_room',  socketId, roomId }
{ type: 'disconnect_socket', socketId }
```

**Public Interface (only 8 methods):**
1. `hello(socketId, payload)` — Idempotent if `socketId` already bound. Validates optional `sessionToken`. Reclaims existing player **only if** `player.socketId === null` (disconnected during `in_room` grace period); if `player.socketId !== null` (e.g., Chrome duplicate tab), issues a **new** 4-digit ID and token. Enforces `MAX_PLAYERS`. Cleans up `tokenToPlayerId` whenever a player is deleted. Never puts another player's token in any payload.
2. `inviteSend(socketId, payload)` — Strict string validation, trims input, rate limit (5/10s), checks self-invite, online status (`"No user found"`), `in_room`, pending invite, sender idle, and 5s pair cooldown. Creates 30s expiry invite and emits `invite:sent` + `invite:incoming`.
3. `inviteCancel(socketId, payload)` — Only `invite.fromId` may cancel. Atomically fetches, deletes, and clears timeout before resetting both players to `idle` and emitting `invite:closed` (`reason: 'cancelled'`).
4. `inviteRespond(socketId, payload)` — Strict boolean `accept`. Only `invite.toId` may respond. Atomically deletes invite and clears timeout. On decline: sets 5s pair cooldown, resets both to `idle`, emits `invite:closed` (`reason: 'declined'`). On accept: verifies both still connected, creates room (joined via `join_room` commands), picks random paragraph, starts 5s countdown, schedules `phaseTimer` (`countdownEndsAt`) and `endTimer` (`matchEndsAt`), emits `match:start`.
5. `raceProgress(socketId, payload)` — Rate limit (20/s). Valid only when `room.phase === 'racing' || room.phase === 'finalizing'`. Strict string check; caps `typedText.length <= room.paragraph.length + 32`. Calls `scoreTyping` using `Math.min(now(), room.matchEndsAt) - room.matchStartsAt`. Records `finishedAt` on exact completion; if **both** players finished, clears timers and finalizes immediately. Emits `race:opponent_progress` to room (`exceptSocketId`) **only** when `progressPct|wpm|wordsTyped|errors|accuracy|finishedAt` changed.
6. `matchRetry(socketId, payload)` — Valid only when `room.phase === 'results'`. Adds vote; if only 1 player voted, emits `match:retry_status`. If both voted: destroys old timers, picks paragraph index guaranteed `!== room.lastParagraphIndex`, resets `progress`, `lastBroadcastKey`, and `retryVotes`, emits fresh `match:start` with new 5s countdown.
7. `matchExit(socketId, payload)` — Destroys room cleanly via single `destroyRoom(roomId)` helper (clears **all** timers, emits `leave_room` for both, deletes room, resets both players to `idle`) and notifies opponent with `match:opponent_left` (`reason: 'exited'`).
8. `disconnect(socketId)` — Removes `socketId` from `socketToPlayerId`. **Stale-socket guard: `if (!player || player.socketId !== socketId) return []`**.
   - `idle`: delete from `players` and `tokenToPlayerId` immediately.
   - `inviting` / `invited`: **immediately** delete pending invite, clear its timeout, set 5s pair cooldown? (no cooldown for offline), emit `invite:closed` (`reason: 'offline'`) to peer, reset peer to `idle`, delete disconnected player from `players` and `tokenToPlayerId`.
   - `in_room`: set `player.socketId = null`, start 10s `disconnectTimer`. If expired before reclaim: `destroyRoom(roomId)` (works identically in `countdown`, `racing`, `finalizing`, and `results` while waiting for retry!), emit `match:opponent_left` (`reason: 'disconnected'`) to peer, delete disconnected player from `players` and `tokenToPlayerId`.

### 3. `server/index.js` (Thin Adapter)
- Creates Express app + HTTP server + Socket.IO server with `{ maxHttpBufferSize: 16_384 }`.
- Applies a tiny `time:ping` rate limit (10/10s) and returns `Date.now()` via ack callback.
- Binds every incoming event directly to `engine.*` and executes returned commands (`emit_socket`, `emit_player`, `emit_room`, `join_room`, `leave_room`, `disconnect_socket`).
- Serves `client/dist` statically in production with SPA fallback for non-`/socket.io` GET requests.
- Listens on `0.0.0.0` port `process.env.PORT || 3000`.
- Adds `try/catch` safety wrapper around socket event dispatch so one bad payload can never crash the process.

### 4. Socket.IO Event Contract (Exact Payloads)

**Client → Server**
- `time:ping` — `(ack) => ack(serverNowMs)`
- `session:hello` — `{ sessionToken?: string }`
- `invite:send` — `{ targetId: string }`
- `invite:cancel` — `{ inviteId: string }`
- `invite:respond` — `{ inviteId: string, accept: boolean }`
- `race:progress` — `{ roomId: string, typedText: string }`
- `match:retry` — `{ roomId: string }`
- `match:exit` — `{ roomId: string }`

**Server → Client**
- `session:ready` — `{ playerId, sessionToken, serverNow, restoredRoomId: string | null }`
- `invite:sent` — `{ inviteId, toId, expiresAt }`
- `invite:error` — `{ message }`
- `invite:incoming` — `{ inviteId, fromId, expiresAt }`
- `invite:closed` — `{ inviteId, reason: 'declined' | 'cancelled' | 'expired' | 'offline' }`
- `match:start` — `{ roomId, opponentId, paragraph, countdownEndsAt, matchStartsAt, matchEndsAt }`
- `match:state` — `{ roomId, phase, opponentId, paragraph, countdownEndsAt, matchStartsAt, matchEndsAt, selfProgress, opponentProgress, result, retryReadyIds }`
- `race:opponent_progress` — `{ playerId, progressPct, wpm, wordsTyped, accuracy, errors, finishedAt }`
- `match:ended` — `{ roomId, winnerId: string | null, isTie: boolean, players: { [playerId]: { wpm, wordsTyped, accuracy, errors, progressPct, finishedAt } } }`
- `match:retry_status` — `{ waitingIds: string[], readyIds: string[] }`
- `match:opponent_left` — `{ reason: 'exited' | 'disconnected' }`

### 5. Client State & UX Details
- **`client/src/socket.js`**: Exports singleton `socket = io({ autoConnect: false })`, `getSessionToken()` / `setSessionToken()` (using `sessionStorage`), and `syncClock(socket)` running 3 `time:ping` ack samples and keeping the offset with the **lowest RTT**: `offset = serverNow - (t0 + t1) / 2`.
- **`client/src/App.jsx`**: Single top-level view state (`home` | `race` | `results`) + modal state (`inviteOpen`, `outgoingInvite`, `incomingInvite`). Attaches/detaches all listeners inside `useEffect` with cleanup (`socket.off`), calls `socket.connect()`, handles reconnect gracefully (re-syncs clock + emits `session:hello`). On `match:start` (initial or rematch), always resets `typedText = ''` and bumps a `roundKey` so `RaceRoom` starts completely fresh.
- **`client/src/components/RaceRoom.jsx`**:
  - Local 0ms rendering using `shared/scoring.js`.
  - Word-by-word JSX rendering: matched chars (high-contrast bright/green), wrong chars (red), extra chars past target word length (red underline/tint), current cursor indicator, upcoming words (muted).
  - Transparent overlaid `<input type="text">` (`opacity: 0; position: absolute; inset: 0; width: 100%; height: 100%; font-size: 16px;`) with `autoCapitalize="off"`, `autoCorrect="off"`, `spellCheck={false}`, `autoComplete="off"`, `inputMode="text"`, `enterKeyHint="done"`.
  - Suppresses `Enter` in `onKeyDown`; blocks `onPaste` and `onBeforeInput` (`insertFromPaste`); rejects sudden jumps (`next.length - prev.length > 1` when not IME composing); calls `normalizeTypedInput` to prevent consecutive spaces.
  - Throttles `race:progress` every `120ms` with a **trailing flush** on pause **and** an immediate flush when local timer hits `0` (caught by server's 250ms finalization grace).
  - Shows subtle `"Tap here to type"` hint during `racing` only if the input loses focus.
- **`client/src/styles.css`**: Clean dark/modern high-contrast theme, `100dvh` full-viewport container, `font-size >= 16px` on all inputs (no iOS zoom), `min-height: 44px` on all buttons, zero horizontal overflow at `390×844`.

---

## Phased Implementation Order (Strict Gates)

### Phase 0 — Repo Scaffold
- **Files**: root `package.json` (`concurrently`, scripts `dev`/`build`/`start`/`test`), `server/package.json` (`express`, `socket.io`), `client/package.json` (`react`, `react-dom`, `vite`, `@vitejs/plugin-react`, `socket.io-client`), `client/vite.config.js` (`fs.allow: ['..']` + `host: true` + `/socket.io` proxy with `ws: true`), `client/index.html`.
- Optional: `git init` so diffs stay trackable.
- **Gate**: `npm install` (root, server, client) exits 0; Vite starts cleanly.

### Phase 1 — Shared Scoring + Deep Server Engine + Tests (TDD)
- **Files**: `shared/scoring.js`, `server/paragraphs.js`, `server/engine.js`, `server/engine.test.js`, `server/index.js`.
- **Tests in `server/engine.test.js`** (using `node:test` + `node:assert/strict` + fake timers — runs in <100ms):
  - Scoring: empty input, exact match, typo in word 1 does NOT break word 2, extra chars count as errors, double spaces collapsed, 3s WPM floor, tie-break by accuracy.
  - Identity: unique 4-digit IDs, idempotent duplicate `session:hello`, Chrome duplicate-tab (same token while `socketId !== null` gets **new** ID), `tokenToPlayerId` cleanup on disconnect.
  - Invites: `"No user found"`, self-invite error, invite send/cancel/decline/30s-expiry/offline-close, 5s pair cooldown, malformed payload safety, rate limit enforcement.
  - Matches: identical paragraphs on accept, countdown → racing → 250ms finalize → results with fake timers, early finish when both complete, change-only progress broadcasts, `Retry` picks a **different** paragraph, `Exit` and `in_room` disconnect (including during `results` retry wait) notify opponent cleanly.
  - Stale-socket guard: reconnect within 10s then fire old socket disconnect → player stays connected and receives `match:state`.
- **Gate**: `npm test` passes 100%; `node server/index.js` boots cleanly on `0.0.0.0:3000`.

### Phase 2 — Client Socket Layer, Home Screen & Invite Modals
- **Files**: `client/src/socket.js`, `client/src/styles.css`, `client/src/App.jsx`, `client/src/main.jsx`, `client/src/components/HomeScreen.jsx`, `client/src/components/InviteModal.jsx`, `client/src/components/IncomingInviteModal.jsx`.
- **Gate**: Open two browser tabs against `npm run dev`; verify distinct 4-digit IDs, Copy ID, `No user found`, self-invite error, `Request sent` ↔ `Accept / Decline` popup, Cancel/Decline reset, and zero React StrictMode duplicate IDs or console errors.

### Phase 3 — Race Room & Results / Rematch
- **Files**: `client/src/components/RaceRoom.jsx`, `client/src/components/ResultsScreen.jsx`, wire into `client/src/App.jsx`.
- **Gate**: Run a full 60-second race across two tabs: RTT-synced 5s countdown, live dual bars & WPM, word-by-word coloring (typo doesn't cascade, extra chars show red), paste blocked, matching results & Winner/Tie, **Retry** launches a different paragraph identical on both screens, **Exit** and mid-race/results tab close notify opponent cleanly.

### Phase 4 — Mobile & Production Verification
- Verify `390×844` viewport (no auto-zoom, `100dvh`, transparent input tap-to-focus, `Enter` suppressed, zero horizontal scroll).
- Run `npm run build && npm start` and verify Express serves `client/dist` on `0.0.0.0:3000` with same-origin WebSockets working across two tabs (and ready for phone on LAN via `http://<local-ip>:3000`).

---

## Final Verification Checklist

- [ ] `npm test` passes every unit & state-machine test in <1 second.
- [ ] `npm run build && npm start` serves the app cleanly on `0.0.0.0:3000` with zero hardcoded `localhost`.
- [ ] Two tabs (and duplicated tab!) get distinct 4-digit IDs with **no login and no solo mode**.
- [ ] Fake/offline ID shows **`No user found`**; self-invite shows error; rapid re-invite hits cooldown cleanly.
- [ ] Valid invite shows **`Request sent`** on sender and instant **Accept / Decline** popup on friend.
- [ ] Declining, cancelling, timing out (30s), or disconnecting during invite closes popup and resets both to `idle`.
- [ ] Accepting opens race room with identical paragraph and RTT-synced **`5 → 4 → 3 → 2 → 1 → Start!`** countdown.
- [ ] 0ms local word-by-word typing, extra-char error highlight, paste/jump blocked, change-only ~120ms opponent updates, 250ms final-flush grace window.
- [ ] Matching results (WPM, words typed, accuracy, errors, Winner/Tie) at 60s or when both finish early.
- [ ] **Retry** starts a rematch with a **different** synced paragraph; **Exit** or disconnect cleanly notifies opponent.
- [ ] 10s `in_room` reconnect restores `match:state` with no stale-socket kick.
- [ ] Clean layout at `390×844` mobile viewport and `1280×720` desktop.
