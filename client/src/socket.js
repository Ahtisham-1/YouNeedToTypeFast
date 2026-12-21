import { io } from 'socket.io-client';

const TOKEN_KEY = 'typeduel_session_token';

export const socket = io({ autoConnect: false });

export function getSessionToken() {
  try {
    return window.sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setSessionToken(token) {
  try {
    if (token) window.sessionStorage.setItem(TOKEN_KEY, token);
  } catch {
    // Ignore storage failures (e.g., restricted private mode)
  }
}

function pingOnce(targetSocket) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const timer = window.setTimeout(() => resolve(null), 2000);
    targetSocket.emit('time:ping', (serverNow) => {
      window.clearTimeout(timer);
      const t1 = Date.now();
      if (typeof serverNow !== 'number') return resolve(null);
      resolve({ rtt: t1 - t0, offset: serverNow - (t0 + t1) / 2 });
    });
  });
}

// Take 3 RTT samples and keep the offset from the fastest round-trip
export async function syncClock(targetSocket = socket) {
  let best = null;
  for (let i = 0; i < 3; i++) {
    const sample = await pingOnce(targetSocket);
    if (sample && (!best || sample.rtt < best.rtt)) best = sample;
  }
  return best ? best.offset : 0;
}
