import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { normalizeTypedInput, scoreTyping } from '../../../shared/scoring.js';
import KeyboardBackdrop from './KeyboardBackdrop.jsx';

const THROTTLE_MS = 120;

const WordItem = memo(function WordItem({ word, typed, isActive, isPast, registerRef }) {
  const isWrongWord = isPast && typed !== word;
  const extras = typed && typed.length > word.length ? typed.slice(word.length) : '';

  return (
    <span
      ref={registerRef}
      className={`word ${isWrongWord ? 'word--wrong' : ''}`}
      data-active={isActive ? '1' : undefined}
    >
      {word.split('').map((ch, cIdx) => {
        let cls = 'ch-pending';
        if (typed !== null && cIdx < typed.length) {
          cls = typed[cIdx] === ch ? 'ch-ok' : 'ch-bad';
        }
        return (
          <span key={cIdx} className={cls}>
            {ch}
          </span>
        );
      })}
      {extras.length > 0 && <span className="ch-extra">{extras}</span>}
    </span>
  );
});

export default function RaceRoom({ match, clockOffset, opponentProgress, onSendProgress, onExit }) {
  const [typedText, setTypedText] = useState('');
  const [clockState, setClockState] = useState(() => {
    const now = Date.now() + clockOffset;
    return {
      isCountingDown: now < match.countdownEndsAt,
      countdownNumber: Math.max(1, Math.ceil((match.countdownEndsAt - now) / 1000)),
      remainingSec: Math.max(0, Math.ceil((match.matchEndsAt - now) / 1000)),
      isRacing: now >= match.countdownEndsAt && now < match.matchEndsAt,
      elapsedMs: Math.max(0, Math.min(now, match.matchEndsAt) - match.matchStartsAt),
    };
  });
  const [isFocused, setIsFocused] = useState(false);
  const [isTyping, setIsTyping] = useState(false);

  const inputRef = useRef(null);
  const scrollRef = useRef(null);
  const wordElsRef = useRef([]);
  const wordHlRef = useRef(null);
  const caretRef = useRef(null);
  const composingRef = useRef(false);
  const lastEmitAtRef = useRef(0);
  const pendingFlushRef = useRef(null);
  const latestTextRef = useRef('');
  const didFinalFlushRef = useRef(false);
  const lastLineTopRef = useRef(-1);
  const typingIdleTimerRef = useRef(null);
  const indicatorInitializedRef = useRef(false);
  const wordRefCallbacksRef = useRef([]);

  const targetWords = useMemo(() => match.paragraph.split(' '), [match.paragraph]);
  const maxLen = match.paragraph.length + 32;

  const getWordRef = useCallback((idx) => {
    if (!wordRefCallbacksRef.current[idx]) {
      wordRefCallbacksRef.current[idx] = (el) => {
        wordElsRef.current[idx] = el;
      };
    }
    return wordRefCallbacksRef.current[idx];
  }, []);

  const { isCountingDown, countdownNumber, remainingSec, isRacing, elapsedMs } = clockState;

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

  // Only re-render when the visible countdown/second or phase actually changes (not 10x/sec while typing)
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now() + clockOffset;
      const next = {
        isCountingDown: now < match.countdownEndsAt,
        countdownNumber: Math.max(1, Math.ceil((match.countdownEndsAt - now) / 1000)),
        remainingSec: Math.max(0, Math.ceil((match.matchEndsAt - now) / 1000)),
        isRacing: now >= match.countdownEndsAt && now < match.matchEndsAt,
        elapsedMs: Math.max(0, Math.min(now, match.matchEndsAt) - match.matchStartsAt),
      };
      setClockState((prev) =>
        prev.isCountingDown === next.isCountingDown &&
        prev.countdownNumber === next.countdownNumber &&
        prev.remainingSec === next.remainingSec &&
        prev.isRacing === next.isRacing
          ? prev
          : next,
      );
    }, 80);
    return () => window.clearInterval(id);
  }, [clockOffset, match.countdownEndsAt, match.matchStartsAt, match.matchEndsAt]);

  useEffect(() => {
    return () => {
      if (pendingFlushRef.current !== null) window.clearTimeout(pendingFlushRef.current);
      if (typingIdleTimerRef.current !== null) window.clearTimeout(typingIdleTimerRef.current);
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

  const typedWords = useMemo(
    () => (typedText.length === 0 ? [''] : typedText.split(' ')),
    [typedText],
  );
  const activeWordIdx = Math.min(typedWords.length - 1, targetWords.length - 1);

  const positionIndicators = useCallback(() => {
    const wordEl = wordElsRef.current[activeWordIdx];
    const scrollEl = scrollRef.current;
    const hlEl = wordHlRef.current;
    const caretEl = caretRef.current;
    if (!wordEl || !scrollEl || !hlEl || !caretEl) return;

    const hlX = wordEl.offsetLeft;
    const hlY = wordEl.offsetTop;
    const hlW = wordEl.offsetWidth;
    const hlH = wordEl.offsetHeight;

    // Measure cursor directly from existing letter spans (zero DOM node insertion/removal per keystroke!)
    const activeTypedLen = (typedWords[activeWordIdx] ?? '').length;
    const targetWordLen = targetWords[activeWordIdx].length;
    const caretH = Math.round(hlH * 0.7);
    const caretY = hlY + Math.round((hlH - caretH) / 2);

    let caretX = hlX + 3;
    const charSpans = wordEl.children;
    if (activeTypedLen < targetWordLen && charSpans[activeTypedLen]) {
      caretX = hlX + charSpans[activeTypedLen].offsetLeft;
    } else if (charSpans.length > targetWordLen) {
      // Extra characters span is the last child
      const extraSpan = charSpans[targetWordLen];
      const extraLen = activeTypedLen - targetWordLen;
      const extraText = extraSpan.textContent || '';
      const avgW = extraText.length > 0 ? extraSpan.offsetWidth / extraText.length : 0;
      caretX = hlX + extraSpan.offsetLeft + avgW * Math.min(extraLen, extraText.length);
    } else if (charSpans[targetWordLen - 1]) {
      const lastChar = charSpans[targetWordLen - 1];
      caretX = hlX + lastChar.offsetLeft + lastChar.offsetWidth;
    }

    // Snap first placement with zero transition so elements don't fly in from (0,0)
    if (!indicatorInitializedRef.current) {
      indicatorInitializedRef.current = true;
      hlEl.style.transition = 'none';
      caretEl.style.transition = 'none';
      hlEl.style.transform = `translate3d(${hlX}px, ${hlY}px, 0)`;
      hlEl.style.width = `${hlW}px`;
      hlEl.style.height = `${hlH}px`;
      caretEl.style.transform = `translate3d(${caretX}px, ${caretY}px, 0)`;
      caretEl.style.height = `${caretH}px`;
      // Force single layout commit before enabling smooth GPU transitions
      void hlEl.offsetWidth;
      hlEl.style.transition = '';
      caretEl.style.transition = '';
    } else {
      hlEl.style.transform = `translate3d(${hlX}px, ${hlY}px, 0)`;
      hlEl.style.width = `${hlW}px`;
      hlEl.style.height = `${hlH}px`;
      caretEl.style.transform = `translate3d(${caretX}px, ${caretY}px, 0)`;
      caretEl.style.height = `${caretH}px`;
    }

    // Only smooth-scroll when moving to a DIFFERENT visual line (eliminates per-word micro-jitter)
    if (hlY !== lastLineTopRef.current) {
      lastLineTopRef.current = hlY;
      const targetScrollTop = Math.max(0, hlY - scrollEl.clientHeight * 0.34);
      scrollEl.scrollTo({ top: targetScrollTop, behavior: 'smooth' });
    }
  }, [activeWordIdx, targetWords, typedWords]);

  useLayoutEffect(() => {
    if (!isCountingDown) positionIndicators();
  }, [isCountingDown, positionIndicators]);

  useEffect(() => {
    const scrollEl = scrollRef.current;
    if (!scrollEl || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      lastLineTopRef.current = -1;
      indicatorInitializedRef.current = false;
      positionIndicators();
    });
    ro.observe(scrollEl);
    return () => ro.disconnect();
  }, [positionIndicators]);

  function applyValue(rawNext) {
    if (!isRacing || selfStats.isComplete) return;
    const prev = typedText;
    if (!composingRef.current && rawNext.length - prev.length > 1) return;
    const normalized = normalizeTypedInput(rawNext, maxLen);
    if (normalized === prev) return;
    setTypedText(normalized);
    if (!isTyping) setIsTyping(true);
    if (typingIdleTimerRef.current !== null) window.clearTimeout(typingIdleTimerRef.current);
    typingIdleTimerRef.current = window.setTimeout(() => setIsTyping(false), 500);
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
        <KeyboardBackdrop variant="arena" />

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
            className={`glass-card glass-card--arena passage-wrap ${isFocused && isRacing ? 'passage-wrap--focused' : ''}`}
            onClick={() => inputRef.current?.focus({ preventScroll: true })}
          >
            {isCountingDown && (
              <div className="countdown-overlay">
                <div className="countdown-number">{countdownNumber}</div>
                <div className="countdown-sub">Same paragraph on both screens — get ready</div>
              </div>
            )}

            <div ref={scrollRef} className="passage-scroll" aria-hidden="true">
              {!isCountingDown && (
                <>
                  <span ref={wordHlRef} className="smooth-word-highlight" />
                  <span
                    ref={caretRef}
                    className={`smooth-caret ${!isTyping && isFocused && isRacing ? 'smooth-caret--blink' : ''} ${!isFocused || selfStats.isComplete ? 'smooth-caret--hidden' : ''}`}
                  />
                </>
              )}
              {targetWords.map((word, wIdx) => (
                <WordItem
                  key={wIdx}
                  word={word}
                  typed={wIdx < typedWords.length ? typedWords[wIdx] : null}
                  isActive={wIdx === activeWordIdx && !isCountingDown}
                  isPast={wIdx < activeWordIdx}
                  registerRef={getWordRef(wIdx)}
                />
              ))}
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
