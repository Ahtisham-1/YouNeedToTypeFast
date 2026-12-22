import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { normalizeTypedInput, scoreTyping } from '../../../shared/scoring.js';
import DuelArena, { computeBattleHealth } from './DuelArena.jsx';
import KeyboardBackdrop from './KeyboardBackdrop.jsx';

const THROTTLE_MS = 120;

const MODE_LABELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

function formatDuration(ms) {
  if (ms === 60_000) return '1m';
  return `${Math.round(ms / 1000)}s`;
}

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
    const isCountingDown = now < match.countdownEndsAt;
    const showGo = !isCountingDown && now < match.matchStartsAt + 550;
    return {
      isCountingDown,
      showGo,
      countdownNumber: Math.max(1, Math.ceil((match.countdownEndsAt - now) / 1000)),
      remainingSec: Math.max(0, Math.ceil((match.matchEndsAt - now) / 1000)),
      isRacing: now >= match.countdownEndsAt && now < match.matchEndsAt,
      elapsedMs: Math.max(0, Math.min(now, match.matchEndsAt) - match.matchStartsAt),
    };
  });
  const [isFocused, setIsFocused] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [strike, setStrike] = useState({ side: null, key: 0 });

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
  const strikeTimerRef = useRef(null);
  const indicatorInitializedRef = useRef(false);
  const wordRefCallbacksRef = useRef([]);
  const lastSelfWordsRef = useRef(0);
  const lastOppWordsRef = useRef(0);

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

  const { isCountingDown, showGo, countdownNumber, remainingSec, isRacing, elapsedMs } = clockState;

  const selfStats = useMemo(
    () => scoreTyping(match.paragraph, typedText, elapsedMs),
    [match.paragraph, typedText, elapsedMs],
  );

  // Trigger a crisp sword slash lunge whenever either fighter completes a new word
  useEffect(() => {
    if (!isRacing) return;
    if (selfStats.wordsTyped > lastSelfWordsRef.current) {
      lastSelfWordsRef.current = selfStats.wordsTyped;
      setStrike((s) => ({ side: 'self', key: s.key + 1 }));
      if (strikeTimerRef.current !== null) window.clearTimeout(strikeTimerRef.current);
      strikeTimerRef.current = window.setTimeout(() => setStrike((s) => ({ ...s, side: null })), 300);
    }
  }, [selfStats.wordsTyped, isRacing]);

  useEffect(() => {
    if (!isRacing) return;
    if (opponentProgress.wordsTyped > lastOppWordsRef.current) {
      lastOppWordsRef.current = opponentProgress.wordsTyped;
      setStrike((s) => ({ side: 'opp', key: s.key + 1 }));
      if (strikeTimerRef.current !== null) window.clearTimeout(strikeTimerRef.current);
      strikeTimerRef.current = window.setTimeout(() => setStrike((s) => ({ ...s, side: null })), 300);
    }
  }, [opponentProgress.wordsTyped, isRacing]);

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
    const id = window.setInterval(() => {
      const now = Date.now() + clockOffset;
      const nextCountingDown = now < match.countdownEndsAt;
      const next = {
        isCountingDown: nextCountingDown,
        showGo: !nextCountingDown && now < match.matchStartsAt + 550,
        countdownNumber: Math.max(1, Math.ceil((match.countdownEndsAt - now) / 1000)),
        remainingSec: Math.max(0, Math.ceil((match.matchEndsAt - now) / 1000)),
        isRacing: now >= match.countdownEndsAt && now < match.matchEndsAt,
        elapsedMs: Math.max(0, Math.min(now, match.matchEndsAt) - match.matchStartsAt),
      };
      setClockState((prev) =>
        prev.isCountingDown === next.isCountingDown &&
        prev.showGo === next.showGo &&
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
      if (strikeTimerRef.current !== null) window.clearTimeout(strikeTimerRef.current);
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

    const activeTypedLen = (typedWords[activeWordIdx] ?? '').length;
    const targetWordLen = targetWords[activeWordIdx].length;
    const caretH = Math.round(hlH * 0.7);
    const caretY = hlY + Math.round((hlH - caretH) / 2);

    let caretX = hlX + 3;
    const charSpans = wordEl.children;
    if (activeTypedLen < targetWordLen && charSpans[activeTypedLen]) {
      caretX = hlX + charSpans[activeTypedLen].offsetLeft;
    } else if (charSpans.length > targetWordLen) {
      const extraSpan = charSpans[targetWordLen];
      const extraLen = activeTypedLen - targetWordLen;
      const extraText = extraSpan.textContent || '';
      const avgW = extraText.length > 0 ? extraSpan.offsetWidth / extraText.length : 0;
      caretX = hlX + extraSpan.offsetLeft + avgW * Math.min(extraLen, extraText.length);
    } else if (charSpans[targetWordLen - 1]) {
      const lastChar = charSpans[targetWordLen - 1];
      caretX = hlX + lastChar.offsetLeft + lastChar.offsetWidth;
    }

    if (!indicatorInitializedRef.current) {
      indicatorInitializedRef.current = true;
      hlEl.style.transition = 'none';
      caretEl.style.transition = 'none';
      hlEl.style.transform = `translate3d(${hlX}px, ${hlY}px, 0)`;
      hlEl.style.width = `${hlW}px`;
      hlEl.style.height = `${hlH}px`;
      caretEl.style.transform = `translate3d(${caretX}px, ${caretY}px, 0)`;
      caretEl.style.height = `${caretH}px`;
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

    if (hlY !== lastLineTopRef.current) {
      lastLineTopRef.current = hlY;
      const targetScrollTop = Math.max(0, hlY - scrollEl.clientHeight * 0.22);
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

  const durationMs = match.durationMs || 60_000;
  const timeProgress = isCountingDown ? 0 : Math.min(1, elapsedMs / durationMs);
  const { selfHp, oppHp } = computeBattleHealth(
    selfStats.progressPct,
    opponentProgress.progressPct,
    timeProgress,
  );

  let selfState = 'idle';
  let oppState = 'idle';
  if (strike.side === 'self') {
    selfState = 'attack';
    oppState = 'hurt';
  } else if (strike.side === 'opp') {
    selfState = 'hurt';
    oppState = 'attack';
  } else if (isRacing && selfStats.progressPct > opponentProgress.progressPct) {
    selfState = 'stance_win';
    oppState = 'hurt';
  } else if (isRacing && opponentProgress.progressPct > selfStats.progressPct) {
    selfState = 'hurt';
    oppState = 'stance_win';
  }

  const modeTag = `${MODE_LABELS[match.difficulty] || 'Medium'} · ${formatDuration(durationMs)}`;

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

          <div className={`arena-timer ${!isCountingDown && remainingSec <= 5 ? 'arena-timer--urgent' : ''}`}>
            {isCountingDown ? formatDuration(durationMs) : `${remainingSec}s`}
          </div>

          <button type="button" className="hero-btn hero-btn--ghost" onClick={onExit}>
            Exit
          </button>
        </header>

        <div className="arena-body">
          <DuelArena
            opponentId={match.opponentId}
            selfHp={selfHp}
            oppHp={oppHp}
            selfState={selfState}
            oppState={oppState}
            clashPulseKey={strike.key}
            strikeColor={strike.side === 'opp' ? '#ff3b47' : '#F0FF3D'}
          />

          <div
            className={`glass-card glass-card--arena passage-wrap ${isFocused && isRacing ? 'passage-wrap--focused' : ''}`}
            onClick={() => inputRef.current?.focus({ preventScroll: true })}
          >
            {isCountingDown && (
              <div className="countdown-overlay">
                <div className="countdown-number">{countdownNumber}</div>
                <div className="countdown-sub">{modeTag} — get ready</div>
              </div>
            )}

            {showGo && (
              <div className="go-flash" aria-hidden="true">
                GO!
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
          <span>{selfStats.isComplete ? 'Finished — waiting for opponent' : modeTag}</span>
          <span className="hero-meta">Stats revealed at finish</span>
        </footer>
      </section>
    </div>
  );
}
