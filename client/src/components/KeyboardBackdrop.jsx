import { useCallback, useEffect, useMemo, useRef } from 'react';

// Exact 75% ANSI keymap aligned to client/public/keyboard-hero.png (1855 x 848)
const KEY_ROWS = [
  {
    top: 10.6,
    height: 11.4,
    keys: [
      { id: 'Escape', left: 4.1, width: 5.5 },
      { id: 'F1', left: 11.6, width: 5.4 },
      { id: 'F2', left: 17.5, width: 5.4 },
      { id: 'F3', left: 23.4, width: 5.4 },
      { id: 'F4', left: 29.3, width: 5.4 },
      { id: 'F5', left: 36.9, width: 5.4 },
      { id: 'F6', left: 42.8, width: 5.4 },
      { id: 'F7', left: 48.7, width: 5.4 },
      { id: 'F8', left: 54.6, width: 5.4 },
      { id: 'F9', left: 62.0, width: 5.4 },
      { id: 'F10', left: 67.9, width: 5.4 },
      { id: 'F11', left: 73.8, width: 5.4 },
      { id: 'F12', left: 79.7, width: 5.4 },
    ],
  },
  {
    top: 25.4,
    height: 11.4,
    keys: [
      { id: '`', left: 4.1, width: 5.3 },
      { id: '1', left: 9.8, width: 5.3 },
      { id: '2', left: 15.5, width: 5.3 },
      { id: '3', left: 21.2, width: 5.3 },
      { id: '4', left: 26.9, width: 5.3 },
      { id: '5', left: 32.6, width: 5.3 },
      { id: '6', left: 38.3, width: 5.3 },
      { id: '7', left: 44.0, width: 5.3 },
      { id: '8', left: 49.7, width: 5.3 },
      { id: '9', left: 55.4, width: 5.3 },
      { id: '0', left: 61.1, width: 5.3 },
      { id: '-', left: 66.8, width: 5.3 },
      { id: '=', left: 72.5, width: 5.3 },
      { id: 'Backspace', left: 78.2, width: 11.3 },
      { id: 'Delete', left: 90.4, width: 5.6 },
    ],
  },
  {
    top: 38.6,
    height: 11.4,
    keys: [
      { id: 'Tab', left: 4.1, width: 8.1 },
      { id: 'q', left: 12.6, width: 5.3 },
      { id: 'w', left: 18.3, width: 5.3 },
      { id: 'e', left: 24.0, width: 5.3 },
      { id: 'r', left: 29.7, width: 5.3 },
      { id: 't', left: 35.4, width: 5.3 },
      { id: 'y', left: 41.1, width: 5.3 },
      { id: 'u', left: 46.8, width: 5.3 },
      { id: 'i', left: 52.5, width: 5.3 },
      { id: 'o', left: 58.2, width: 5.3 },
      { id: 'p', left: 63.9, width: 5.3 },
      { id: '[', left: 69.6, width: 5.3 },
      { id: ']', left: 75.3, width: 5.3 },
      { id: '\\', left: 81.0, width: 8.5 },
      { id: 'PageUp', left: 90.4, width: 5.6 },
    ],
  },
  {
    top: 51.6,
    height: 11.4,
    keys: [
      { id: 'CapsLock', left: 4.1, width: 9.6 },
      { id: 'a', left: 14.1, width: 5.3 },
      { id: 's', left: 19.8, width: 5.3 },
      { id: 'd', left: 25.5, width: 5.3 },
      { id: 'f', left: 31.2, width: 5.3 },
      { id: 'g', left: 36.9, width: 5.3 },
      { id: 'h', left: 42.6, width: 5.3 },
      { id: 'j', left: 48.3, width: 5.3 },
      { id: 'k', left: 54.0, width: 5.3 },
      { id: 'l', left: 59.7, width: 5.3 },
      { id: ';', left: 65.4, width: 5.3 },
      { id: "'", left: 71.1, width: 5.3 },
      { id: 'Enter', left: 76.8, width: 12.7 },
      { id: 'PageDown', left: 90.4, width: 5.6 },
    ],
  },
  {
    top: 64.6,
    height: 11.4,
    keys: [
      { id: 'Shift', left: 4.1, width: 12.6 },
      { id: 'z', left: 17.1, width: 5.3 },
      { id: 'x', left: 22.8, width: 5.3 },
      { id: 'c', left: 28.5, width: 5.3 },
      { id: 'v', left: 34.2, width: 5.3 },
      { id: 'b', left: 39.9, width: 5.3 },
      { id: 'n', left: 45.6, width: 5.3 },
      { id: 'm', left: 51.3, width: 5.3 },
      { id: ',', left: 57.0, width: 5.3 },
      { id: '.', left: 62.7, width: 5.3 },
      { id: '/', left: 68.4, width: 5.3 },
      { id: 'ShiftRight', left: 74.1, width: 9.2 },
      { id: 'ArrowUp', left: 84.4, width: 5.4 },
    ],
  },
  {
    top: 77.6,
    height: 11.8,
    keys: [
      { id: 'Control', left: 4.1, width: 6.7 },
      { id: 'Meta', left: 11.2, width: 6.5 },
      { id: 'Alt', left: 18.1, width: 6.5 },
      { id: ' ', left: 25.0, width: 37.8 },
      { id: 'Fn', left: 63.3, width: 6.7 },
      { id: 'ControlRight', left: 70.4, width: 6.7 },
      { id: 'ArrowLeft', left: 78.3, width: 5.5 },
      { id: 'ArrowDown', left: 84.4, width: 5.5 },
      { id: 'ArrowRight', left: 90.4, width: 5.6 },
    ],
  },
];

let audioCtx = null;
let noiseBuffer = null;

function getNoiseBuffer(ctx) {
  if (noiseBuffer) return noiseBuffer;
  const length = Math.floor(ctx.sampleRate * 0.04);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

const STABILIZER_KEYS = new Set([' ', 'Enter', 'Backspace', 'Shift', 'ShiftRight', 'Tab', 'CapsLock']);

// Synthesize a layered mechanical switch sound (click transient + woody thock + key-up tick)
function playKeyThock(id = '') {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioCtx) audioCtx = new AudioContextClass();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const ctx = audioCtx;
    const now = ctx.currentTime;
    const isSpace = id === ' ';
    const isStab = STABILIZER_KEYS.has(id);
    const seed = Array.from(id).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const jitter = (Math.random() - 0.5) * 18;
    const nBuf = getNoiseBuffer(ctx);

    // 1. Crisp switch click / bottom-out transient (bandpass-filtered noise)
    const click = ctx.createBufferSource();
    click.buffer = nBuf;
    const clickFilter = ctx.createBiquadFilter();
    clickFilter.type = 'bandpass';
    clickFilter.frequency.setValueAtTime((isSpace ? 1350 : isStab ? 1650 : 2250) + (seed % 5) * 140 + jitter * 6, now);
    clickFilter.Q.setValueAtTime(isSpace ? 1.1 : 1.6, now);
    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(isSpace ? 0.28 : 0.22, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + (isSpace ? 0.022 : 0.015));
    click.connect(clickFilter);
    clickFilter.connect(clickGain);
    clickGain.connect(ctx.destination);
    click.start(now);
    click.stop(now + 0.03);

    // 2. Resonant keycap + plate thock
    const body = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    const startFreq = (isSpace ? 128 : isStab ? 152 : 182) + (seed % 6) * 8 + jitter * 0.4;
    body.type = 'triangle';
    body.frequency.setValueAtTime(startFreq, now);
    body.frequency.exponentialRampToValueAtTime(isSpace ? 52 : 68, now + (isSpace ? 0.065 : 0.048));
    bodyGain.gain.setValueAtTime(isSpace ? 0.26 : 0.19, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + (isSpace ? 0.078 : 0.058));
    body.connect(bodyGain);
    bodyGain.connect(ctx.destination);
    body.start(now);
    body.stop(now + 0.085);

    // 3. Subtle key-up return tick
    const upTime = now + (isSpace ? 0.068 : 0.055);
    const up = ctx.createBufferSource();
    up.buffer = nBuf;
    const upFilter = ctx.createBiquadFilter();
    upFilter.type = 'highpass';
    upFilter.frequency.setValueAtTime(isSpace ? 1700 : 2800, upTime);
    const upGain = ctx.createGain();
    upGain.gain.setValueAtTime(0.065, upTime);
    upGain.gain.exponentialRampToValueAtTime(0.001, upTime + 0.012);
    up.connect(upFilter);
    upFilter.connect(upGain);
    upGain.connect(ctx.destination);
    up.start(upTime);
    up.stop(upTime + 0.02);
  } catch {
    // Audio playback is optional enhancement
  }
}

export default function KeyboardBackdrop({ variant = 'hero', interactive = false }) {
  const motionRef = useRef(null);
  const targetRef = useRef({ x: 0, y: 0, press: 0 });
  const currentRef = useRef({ x: 0, y: 0, press: 0 });
  const pressTimerRef = useRef(0);

  const flatKeys = useMemo(
    () =>
      KEY_ROWS.flatMap((row) =>
        row.keys.map((k) => ({ ...k, top: row.top, height: row.height })),
      ),
    [],
  );

  const triggerKey = useCallback((id) => {
    playKeyThock(id);
    targetRef.current.press = 1;
    if (pressTimerRef.current) window.clearTimeout(pressTimerRef.current);
    pressTimerRef.current = window.setTimeout(() => {
      pressTimerRef.current = 0;
      targetRef.current.press = 0;
    }, 85);
  }, []);

  useEffect(() => {
    return () => {
      if (pressTimerRef.current) window.clearTimeout(pressTimerRef.current);
    };
  }, []);

  // Also play mechanical sound when pressing physical keys on the Home hero
  useEffect(() => {
    if (!interactive) return;
    const onKeyDown = (e) => {
      if (e.repeat) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const keyId = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (flatKeys.some((k) => k.id === keyId)) {
        triggerKey(keyId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [interactive, flatKeys, triggerKey]);

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const onMove = (e) => {
      const nx = (e.clientX / window.innerWidth - 0.5) * 2;
      const ny = (e.clientY / window.innerHeight - 0.5) * 2;
      targetRef.current.x = Math.max(-1, Math.min(1, nx));
      targetRef.current.y = Math.max(-1, Math.min(1, ny));
    };

    const onLeave = () => {
      targetRef.current.x = 0;
      targetRef.current.y = 0;
    };

    let rafId = 0;
    const animate = () => {
      const t = targetRef.current;
      const c = currentRef.current;
      c.x += (t.x - c.x) * 0.08;
      c.y += (t.y - c.y) * 0.08;
      c.press += (t.press - c.press) * 0.28;

      if (motionRef.current) {
        const scale = 1 - c.press * 0.012;
        motionRef.current.style.transform = `perspective(1200px) translate3d(${(c.x * -14).toFixed(2)}px, ${(c.y * -10 + c.press * 3).toFixed(2)}px, 0) rotateX(${(c.y * 3).toFixed(2)}deg) rotateY(${(c.x * -4).toFixed(2)}deg) scale(${scale.toFixed(4)})`;
      }
      rafId = window.requestAnimationFrame(animate);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  const isArena = variant === 'arena';

  return (
    <div className={`hero-media ${interactive ? 'hero-media--interactive' : ''}`} aria-hidden={!interactive}>
      <div ref={motionRef} className={isArena ? 'hero-media__motion hero-media__motion--arena' : 'hero-media__motion'}>
        <div className={isArena ? 'kb-aspect kb-aspect--arena' : 'kb-aspect'}>
          <img
            src="/keyboard-hero.png"
            alt=""
            className={isArena ? 'kb-aspect__img hero-media__img--arena' : 'kb-aspect__img hero-media__img'}
            draggable={false}
          />
          {interactive && (
            <div className="kb-hit-layer" aria-label="Interactive mechanical keyboard">
              {flatKeys.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  tabIndex={-1}
                  aria-label={k.id === ' ' ? 'Space' : k.id}
                  className="kb-key"
                  style={{
                    left: `${k.left}%`,
                    top: `${k.top}%`,
                    width: `${k.width}%`,
                    height: `${k.height}%`,
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    triggerKey(k.id);
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </div>
      <div className={isArena ? 'hero-media__tint hero-media__tint--arena' : 'hero-media__tint'} />
      <div className="hero-media__vignette" />
    </div>
  );
}
