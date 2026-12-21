# TypeDuel

Real-time 1v1 multiplayer typing race built with **Vite + React**, **Node.js + Express + Socket.IO**, and zero database.

## How it works
- Open the site to get a unique 4-digit ID (no sign-up, no solo mode, nothing saved).
- Click **Play With Friends**, enter your friend's 4-digit ID, and send an instant invite.
- Once accepted, both players get the exact same paragraph, a synced 5-second countdown, and 60 seconds to race.
- Rematch immediately with **Retry** (new synced paragraph) or leave with **Exit**.

## Run locally
```bash
npm install && npm --prefix server install && npm --prefix client install
npm run build
npm start
```

Open `http://localhost:3000` (or `http://<your-lan-ip>:3000` from a phone on the same Wi-Fi).

## Dev & Tests
```bash
npm run dev   # Run Express + Vite dev servers together
npm test      # Deterministic engine & scoring tests
```
