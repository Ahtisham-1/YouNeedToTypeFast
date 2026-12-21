import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { normalizeTypedInput, scoreTyping } from '../../../shared/scoring.js';

const THROTTLE_MS = 120;

export default function RaceRoom({ match, clockOffset, opponentProgress, onSendProgress, onExit }) {
  const [typedText, setTypedText] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now() + clockOffset);
  const [isFocused, setIsFocused] = useState(false);

  const inputRef = useRef(null);
  const activeWordRef = useRef(null);
  const composingRef = useRef(false);
  const lastEmitAtRef = useRef(0);
  const pendingFlushRef = useRef(null);
  const latestTextRef = useRef('');
  const didFinalFlushRef = useRef(false);
  const lastWordIdxRef = useRef(-1);

  const targetWords = useMemo(() => match.paragraph.split(' '), [match.paragraph]);
  const maxLen = match.paragraph.length + 32;

  const isCountingDown = nowMs < match.countdownEndsAt;
  const countdownNumber = Math.max(1, Math.ceil((match.countdownEndsAt - nowMs) / 1000));
  const remainingSec = Math.max(0, Math.ceil((match.matchEndsAt - nowMs) / 1000));
  const elapsedMs = Math.max(0, Math.min(nowMs, match.matchEndsAt) - match.matchStartsAt);
  const isRacing = !isCountingDown && nowMs < match.matchEndsAt;

  const selfStats = useMemo(
    () => scoreTyping(match.paragraph, typedText, elapsedMs),
    [match.paragraph, typedText, elapsedMs],
  );

  const flushProgress = useCallback(
    (text) => {
      if (pendingFlushRef.current !== null) {
        window.clearTimeout(pendingFlushRef.current);
        pendingFlushRef.current = null;
      }
      lastEmitAtRef.current = Date.now();
      onSendProgress(match.roomId, text);
    },
    [match.roomId, onSendProgress],
  );

  const queueProgress = useCallback(
    (text) => {
      latestTextRef.current = text;
      const since = Date.now() - lastEmitAtRef.current;
      if (since >= THROTTLE_MS) {
        flushProgress(text);
        return;
      }
      if (pendingFlushRef.current === null) {
        pendingFlushRef.current = window.setTimeout(() => {
          pendingFlushRef.current = null;
          flushProgress(latestTextRef.current);
        }, THROTTLE_MS - since);
      }
    },
    [flushProgress],
  );

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now() + clockOffset), 100);
    return () => window.clearInterval(id);
  }, [clockOffset]);

  useEffect(() => {
    return () => {
      if (pendingFlushRef.current !== null) window.clearTimeout(pendingFlushRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isCountingDown && isRacing) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [isCountingDown, isRacing]);

  useEffect(() => {
    if (!isCountingDown && remainingSec === 0 && !didFinalFlushRef.current) {
      didFinalFlushRef.current = true;
      flushProgress(latestTextRef.current);
    }
  }, [isCountingDown, remainingSec, flushProgress]);

  const typedWords = typedText.length === 0 ? [''] : typedText.split(' ');
  const activeWordIdx = Math.min(typedWords.length - 1, targetWords.length - 1);

  useEffect(() => {
    if (activeWordIdx !== lastWordIdxRef.current) {
      lastWordIdxRef.current = activeWordIdx;
      activeWordRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [activeWordIdx]);

  function applyValue(rawNext) {
    if (!isRacing || selfStats.isComplete) return;
    const prev = typedText;
    if (!composingRef.current && rawNext.length - prev.length > 1) return;
    const normalized = normalizeTypedInput(rawNext, maxLen);
    if (normalized === prev) return;
    setTypedText(normalized);
    queueProgress(normalized);
    if (normalized === match.paragraph) flushProgress(normalized);
  }

  function handleBeforeInput(e) {
    if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') {
      e.preventDefault();
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter') e.preventDefault();
  }

  return (
    <div className="hero-frame">
      <section className="hero-stage race-stage">
        <div className="hero-media" aria-hidden="true">
          <img src="/keyboard-hero.jpg" alt="" className="hero-media__img hero-media__img--dim" />
          <div className="hero-media__tint hero-media__tint--arena" />
          <div className="hero-media__vignette" />
        </div>

        <header className="hero-nav">
          <div className="hero-brand" aria-label="TypeDuel">
            <svg width="20" height="13" viewBox="0 0 22 14" fill="none" aria-hidden="true">
              <path
                d="M11 0C6.5 0 6.5 3.1 2 3.1V13.5C5.6 13.5 6.3 11.4 8.7 10.6V13.5C13.2 13.5 13.2 10.4 17.7 10.4V0C14.1 0 13.4 2.1 11 2.9V0Z"
                fill="#F0FF3D"
              />
            </svg>
            <span>TypeDuel</span>
          </div>

          <div className={`arena-timer ${!isCountingDown && remainingSec <= 10 ? 'arena-timer--urgent' : ''}`}>
            {isCountingDown ? '1:00' : `${remainingSec}s`}
          </div>

          <button type="button" className="hero-btn hero-btn--ghost" onClick={onExit}>
            Exit
          </button>
        </header>

        <div className="arena-body">
          <div className="arena-progress-grid">
            <div className="glass-card progress-row">
              <div className="progress-meta">
                <span className="progress-name">You</span>
                <span className="progress-stats">
                  {selfStats.wpm} WPM · {selfStats.wordsTyped} words · {selfStats.accuracy}%
                </span>
              </div>
              <div className="progress-track">
                <div className="progress-fill progress-fill--self" style={{ width: `${selfStats.progressPct}%` }} />
              </div>
            </div>

            <div className="glass-card progress-row">
              <div className="progress-meta">
                <span className="progress-name">Friend {match.opponentId}</span>
                <span className="progress-stats">
                  {opponentProgress.wpm} WPM · {opponentProgress.wordsTyped} words · {opponentProgress.accuracy}%
                </span>
              </div>
              <div className="progress-track">
                <div className="progress-fill progress-fill--opp" style={{ width: `${opponentProgress.progressPct}%` }} />
              </div>
            </div>
          </div>

          <div
            className={`glass-card passage-wrap ${isFocused && isRacing ? 'passage-wrap--focused' : ''}`}
            onClick={() => inputRef.current?.focus({ preventScroll: true })}
          >
            {isCountingDown && (
              <div className="countdown-overlay">
                <div className="countdown-number">{countdownNumber}</div>
                <div className="countdown-sub">Same paragraph on both screens — get ready</div>
              </div>
            )}

            <div className="passage-scroll" aria-hidden="true">
              {targetWords.map((word, wIdx) => {
                const typed = wIdx < typedWords.length ? typedWords[wIdx] : null;
                const isActive = wIdx === activeWordIdx && !isCountingDown;
                const isPast = wIdx < activeWordIdx;
                const isWrongWord = isPast && typed !== word;
                const extras = typed && typed.length > word.length ? typed.slice(word.length) : '';

                return (
                  <span
                    key={wIdx}
                    ref={isActive ? activeWordRef : null}
                    className={`word ${isActive ? 'word--active' : ''} ${isWrongWord ? 'word--wrong' : ''}`}
                  >
                    {word.split('').map((ch, cIdx) => {
                      let cls = 'ch-pending';
                      if (typed !== null && cIdx < typed.length) {
                        cls = typed[cIdx] === ch ? 'ch-ok' : 'ch-bad';
                      }
                      const hasCaret = isActive && typed !== null && cIdx === typed.length;
                      return (
                        <span key={cIdx} className={`${cls}${hasCaret ? ' ch-caret' : ''}`}>
                          {ch}
                        </span>
                      );
                    })}
                    {extras.length > 0 && <span className="ch-extra">{extras}</span>}
                    {isActive && typed !== null && typed.length >= word.length && (
                      <span className="ch-caret">{' '}</span>
                    )}
                  </span>
                );
              })}
            </div>

            <input
              ref={inputRef}
              type="text"
              className="typing-overlay-input"
              value={typedText}
              disabled={!isRacing || selfStats.isComplete}
              aria-label="Typing area"
              inputMode="text"
              enterKeyHint="done"
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => applyValue(e.target.value)}
              onBeforeInput={handleBeforeInput}
              onPaste={(e) => e.preventDefault()}
              onDrop={(e) => e.preventDefault()}
              onKeyDown={handleKeyDown}
              onCompositionStart={() => {
                composingRef.current = true;
              }}
              onCompositionEnd={(e) => {
                composingRef.current = false;
                applyValue(e.currentTarget.value);
              }}
              onFocus={() => setIsFocused(true)}
              onBlur={() => setIsFocused(false)}
            />
          </div>

          {isRacing && !isFocused && !selfStats.isComplete && (
            <div className="tap-hint">Tap the text card to keep typing</div>
          )}
        </div>

        <footer className="hero-footer">
          <span>
            {selfStats.isComplete ? 'Finished — waiting for opponent' : `${selfStats.progressPct}% complete`}
          </span>
          <span className="hero-meta">Errors: {selfStats.errors}</span>
        </footer>
      </section>
    </div>
  );
}
