import { useEffect, useRef, useState } from 'react';

const SCRAMBLE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/+-_#';
const HEADLINE_LINES = ['You need to be', 'faster than this,', 'amigo.'];

function copyText(text) {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
  }
  return Promise.resolve(fallbackCopy(text));
}

// Fallback for insecure HTTP LAN origins (e.g. http://192.168.x.x:3005 on phones)
function fallbackCopy(text) {
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.focus();
  area.select();
  document.execCommand('copy');
  area.remove();
}

function useScrambleLines(lines, active) {
  const [rendered, setRendered] = useState(lines);

  useEffect(() => {
    if (!active) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setRendered(lines);
      return;
    }

    const start = performance.now();
    const duration = 820;
    let rafId = 0;

    const step = (now) => {
      const t = Math.max(0, Math.min(1, (now - start) / duration));
      const nextLines = lines.map((line, lineIdx) => {
        const lineStart = lineIdx * 0.14;
        const progress = Math.max(0, Math.min(1, (t - lineStart) / (1 - lineStart * 0.6)));
        const lockedCount = Math.floor(progress * line.length);

        let out = '';
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (ch === ' ' || ch === ',' || ch === '.' || i < lockedCount) {
            out += ch;
          } else {
            out += SCRAMBLE_CHARS[(Math.floor(now / 38) + i * 7 + lineIdx * 13) % SCRAMBLE_CHARS.length];
          }
        }
        return out;
      });

      setRendered(nextLines);
      if (t < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        setRendered(lines);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [active, lines]);

  return rendered;
}

export default function HomeScreen({ playerId, connected, onOpenInvite, showLoader = false, onLoaderDone }) {
  const [copied, setCopied] = useState(false);
  const [loadPct, setLoadPct] = useState(showLoader ? 0 : 100);
  const [loaderGone, setLoaderGone] = useState(!showLoader);
  const [scrambleActive, setScrambleActive] = useState(!showLoader);
  const [cursorActive, setCursorActive] = useState(false);

  const stageRef = useRef(null);
  const bgRef = useRef(null);
  const cursorRef = useRef(null);
  const targetRef = useRef({ x: 0, y: 0, cx: -100, cy: -100 });
  const currentRef = useRef({ x: 0, y: 0, cx: -100, cy: -100 });

  const scrambledLines = useScrambleLines(HEADLINE_LINES, scrambleActive);

  // Fast pale-sage preloader reveal ([ 000 / 100 ] -> [ 100 / 100 ])
  useEffect(() => {
    if (!showLoader) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setLoadPct(100);
      setLoaderGone(true);
      setScrambleActive(true);
      onLoaderDone?.();
      return;
    }

    const start = performance.now();
    const duration = 620;
    let rafId = 0;
    let hideTimer = 0;
    let finished = false;

    const finish = () => {
      if (finished) return;
      finished = true;
      setLoadPct(100);
      setScrambleActive(true);
      hideTimer = window.setTimeout(() => {
        setLoaderGone(true);
        onLoaderDone?.();
      }, 120);
    };

    // Guarantee preloader never stalls even if rAF is throttled in a background tab
    const safetyTimer = window.setTimeout(finish, duration + 260);

    const tick = (now) => {
      if (finished) return;
      const p = Math.max(0, Math.min(1, (now - start) / duration));
      const eased = 1 - Math.pow(1 - p, 3);
      setLoadPct(Math.round(eased * 100));
      if (p < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        finish();
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(hideTimer);
      window.clearTimeout(safetyTimer);
    };
  }, [showLoader, onLoaderDone]);

  // Smooth mouse parallax on the mechanical keyboard + trailing cursor pill
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let rafId = 0;

    const animate = () => {
      const t = targetRef.current;
      const c = currentRef.current;
      c.x += (t.x - c.x) * 0.08;
      c.y += (t.y - c.y) * 0.08;
      c.cx += (t.cx - c.cx) * 0.16;
      c.cy += (t.cy - c.cy) * 0.16;

      if (bgRef.current) {
        bgRef.current.style.transform = `perspective(1200px) translate3d(${(c.x * -18).toFixed(2)}px, ${(c.y * -12).toFixed(2)}px, 0) rotateX(${(c.y * 3.5).toFixed(2)}deg) rotateY(${(c.x * -4.5).toFixed(2)}deg) scale(1.09)`;
      }
      if (cursorRef.current) {
        cursorRef.current.style.transform = `translate3d(${c.cx.toFixed(1)}px, ${c.cy.toFixed(1)}px, 0) translate(-50%, -50%)`;
      }
      rafId = window.requestAnimationFrame(animate);
    };

    rafId = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  function handlePointerMove(e) {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    targetRef.current.x = nx * 2;
    targetRef.current.y = ny * 2;
    targetRef.current.cx = e.clientX - rect.left;
    targetRef.current.cy = e.clientY - rect.top;

    const overInteractive = e.target.closest('button, a');
    setCursorActive(!overInteractive);
  }

  function handleStageClick(e) {
    if (e.target.closest('button, a')) return;
    if (connected && playerId) onOpenInvite();
  }

  async function handleCopy() {
    if (!playerId) return;
    await copyText(playerId);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  const paddedPct = String(loadPct).padStart(3, '0');

  return (
    <div className="hero-frame">
      {!loaderGone && (
        <div className={`hero-preloader ${loadPct === 100 ? 'hero-preloader--hide' : ''}`} aria-hidden="true">
          <div className="hero-preloader__count">[ {paddedPct} / 100 ]</div>
        </div>
      )}

      <section
        ref={stageRef}
        className="hero-stage"
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setCursorActive(false)}
        onClick={handleStageClick}
      >
        <div className="hero-media" aria-hidden="true">
          <div ref={bgRef} className="hero-media__motion">
            <img src="/keyboard-hero.jpg" alt="" className="hero-media__img" />
          </div>
          <div className="hero-media__tint" />
          <div className="hero-media__vignette" />
        </div>

        <header className="hero-nav">
          <button
            type="button"
            className={`hero-btn hero-btn--ghost ${copied ? 'hero-btn--flash' : ''}`}
            onClick={handleCopy}
            disabled={!playerId}
            aria-label={playerId ? `Copy ID ${playerId}` : 'Copy ID'}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <rect x="5" y="5" width="8.5" height="8.5" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
              <path d="M3 10.5V3.5C3 2.948 3.448 2.5 4 2.5H11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <span>{copied ? 'Copied' : 'Copy ID'}</span>
            {playerId && <span className="hero-id-chip">{playerId}</span>}
          </button>

          <div className="hero-brand" aria-label="TypeDuel">
            <svg width="22" height="14" viewBox="0 0 22 14" fill="none" aria-hidden="true">
              <path
                d="M11 0C6.5 0 6.5 3.1 2 3.1V13.5C5.6 13.5 6.3 11.4 8.7 10.6V13.5C13.2 13.5 13.2 10.4 17.7 10.4V0C14.1 0 13.4 2.1 11 2.9V0Z"
                fill="#F0FF3D"
              />
            </svg>
            <span>TypeDuel</span>
          </div>

          <button
            type="button"
            className="hero-btn hero-btn--lime"
            onClick={onOpenInvite}
            disabled={!connected || !playerId}
          >
            <span>Play With Friends</span>
          </button>
        </header>

        <div className="hero-center">
          <h1 className="hero-title" aria-label={HEADLINE_LINES.join(' ')}>
            {scrambledLines.map((line, i) => (
              <span key={i} className="hero-title__line">
                {line}
              </span>
            ))}
          </h1>
        </div>

        <footer className="hero-footer">
          <span className={`hero-conn ${connected ? 'hero-conn--ok' : 'hero-conn--warn'}`}>
            <span className="hero-conn__dot" aria-hidden="true" />
            {connected ? 'Connected' : 'Reconnecting'}
          </span>
          <span className="hero-meta">1 min · live 1v1</span>
        </footer>

        <div
          ref={cursorRef}
          className={`hero-cursor ${cursorActive && connected ? 'hero-cursor--visible' : ''}`}
          aria-hidden="true"
        >
          Play Duel
        </div>
      </section>
    </div>
  );
}
