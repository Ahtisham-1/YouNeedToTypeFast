import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PARAGRAPHS_BY_MODE } from '../../../shared/paragraphs.js';
import { normalizeTypedInput, scoreTyping } from '../../../shared/scoring.js';
import KeyboardBackdrop from './KeyboardBackdrop.jsx';

const DIFFICULTIES = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Medium' },
  { id: 'hard', label: 'Hard' },
];

const DURATIONS = [
  { ms: 15_000, label: '15s' },
  { ms: 30_000, label: '30s' },
  { ms: 60_000, label: '1m' },
];

function pickParagraph(mode, prevIndex) {
  const pool = PARAGRAPHS_BY_MODE[mode] || PARAGRAPHS_BY_MODE.medium;
  if (pool.length <= 1) return { index: 0, text: pool[0] };
  let idx = Math.floor(Math.random() * pool.length);
  if (idx === prevIndex) idx = (idx + 1) % pool.length;
  return { index: idx, text: pool[idx] };
}

const BEST_STORAGE_KEY = 'typeduel:solo:best';
const EMPTY_BEST = { easy: null, medium: null, hard: null };

function isValidEntry(entry) {
  return Boolean(entry && typeof entry.wpm === 'number' && typeof entry.recordedAt === 'number');
}

function loadBestByMode() {
  try {
    const raw = window.localStorage.getItem(BEST_STORAGE_KEY);
    if (!raw) return { ...EMPTY_BEST };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...EMPTY_BEST };
    // Migrate previous single-record format seamlessly
    if (isValidEntry(parsed)) {
      const mode = parsed.difficulty in EMPTY_BEST ? parsed.difficulty : 'medium';
      return { ...EMPTY_BEST, [mode]: parsed };
    }
    return {
      easy: isValidEntry(parsed.easy) ? parsed.easy : null,
      medium: isValidEntry(parsed.medium) ? parsed.medium : null,
      hard: isValidEntry(parsed.hard) ? parsed.hard : null,
    };
  } catch {
    return { ...EMPTY_BEST };
  }
}

function saveBestByMode(map) {
  try {
    window.localStorage.setItem(BEST_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private-mode failures
  }
}

function formatDateTime(ts) {
  try {
    return new Date(ts).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return new Date(ts).toLocaleString();
  }
}

function formatDuration(ms) {
  return ms === 60_000 ? '1m' : `${Math.round(ms / 1000)}s`;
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

export default function SoloMode({ onExit }) {
  const [difficulty, setDifficulty] = useState('medium');
  const [durationMs, setDurationMs] = useState(30_000);
  const [round, setRound] = useState(() => ({ ...pickParagraph('medium', -1), id: 0 }));
  const [typedText, setTypedText] = useState('');
  const [startedAt, setStartedAt] = useState(null);
  const [endedAt, setEndedAt] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isFocused, setIsFocused] = useState(false);
  const [bestByMode, setBestByMode] = useState(loadBestByMode);
  const [historyOpen, setHistoryOpen] = useState(false);

  const inputRef = useRef(null);
  const scrollRef = useRef(null);
  const wordElsRef = useRef([]);
  const wordHlRef = useRef(null);
  const caretRef = useRef(null);
  const composingRef = useRef(false);
  const lastLineTopRef = useRef(-1);
  const wordRefCallbacksRef = useRef([]);
  const savedRoundIdRef = useRef(-1);

  const targetWords = useMemo(() => round.text.split(' '), [round.text]);
  const maxLen = round.text.length + 32;

  const isRunning = startedAt !== null && endedAt === null;
  const isFinished = endedAt !== null;
  const elapsedMs =
    startedAt === null
      ? 0
      : Math.max(0, Math.min(durationMs, (endedAt ?? nowMs) - startedAt));
  const remainingSec = Math.max(0, Math.ceil((durationMs - elapsedMs) / 1000));

  const stats = useMemo(
    () => scoreTyping(round.text, typedText, elapsedMs),
    [round.text, typedText, elapsedMs],
  );

  const getWordRef = useCallback((idx) => {
    if (!wordRefCallbacksRef.current[idx]) {
      wordRefCallbacksRef.current[idx] = (el) => {
        wordElsRef.current[idx] = el;
      };
    }
    return wordRefCallbacksRef.current[idx];
  }, []);

  const resetRound = useCallback(
    (nextMode = difficulty, nextDuration = durationMs) => {
      const next = pickParagraph(nextMode, nextMode === difficulty ? round.index : -1);
      setDifficulty(nextMode);
      setDurationMs(nextDuration);
      setRound((prev) => ({ ...next, id: prev.id + 1 }));
      setTypedText('');
      setStartedAt(null);
      setEndedAt(null);
      setNowMs(Date.now());
      lastLineTopRef.current = -1;
      wordElsRef.current = [];
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
      window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    },
    [difficulty, durationMs, round.index],
  );

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!isRunning) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (now - startedAt >= durationMs) {
        setEndedAt(startedAt + durationMs);
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [isRunning, startedAt, durationMs]);

  // Persist highest WPM per difficulty with date and time when a round finishes
  useEffect(() => {
    if (endedAt === null || startedAt === null) return;
    if (savedRoundIdRef.current === round.id) return;
    savedRoundIdRef.current = round.id;

    const finalElapsed = Math.max(0, Math.min(durationMs, endedAt - startedAt));
    const finalStats = scoreTyping(round.text, typedText, finalElapsed);
    if (finalStats.wpm <= 0) return;

    setBestByMode((prev) => {
      const current = prev[difficulty];
      if (current && current.wpm >= finalStats.wpm) return prev;
      const next = {
        ...prev,
        [difficulty]: {
          wpm: finalStats.wpm,
          accuracy: finalStats.accuracy,
          durationMs,
          recordedAt: Date.now(),
        },
      };
      saveBestByMode(next);
      return next;
    });
  }, [endedAt, startedAt, durationMs, round.id, round.text, typedText, difficulty]);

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

    hlEl.style.transform = `translate3d(${hlX}px, ${hlY}px, 0)`;
    hlEl.style.width = `${hlW}px`;
    hlEl.style.height = `${hlH}px`;
    caretEl.style.transform = `translate3d(${caretX}px, ${caretY}px, 0)`;
    caretEl.style.height = `${caretH}px`;

    if (hlY !== lastLineTopRef.current) {
      lastLineTopRef.current = hlY;
      scrollEl.scrollTop = Math.max(0, hlY - scrollEl.clientHeight * 0.22);
    }
  }, [activeWordIdx, targetWords, typedWords]);

  useLayoutEffect(() => {
    if (!isFinished) positionIndicators();
  }, [isFinished, round.id, positionIndicators]);

  useEffect(() => {
    const scrollEl = scrollRef.current;
    if (!scrollEl || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      lastLineTopRef.current = -1;
      positionIndicators();
    });
    ro.observe(scrollEl);
    return () => ro.disconnect();
  }, [isFinished, round.id, positionIndicators]);

  function applyValue(rawNext) {
    if (isFinished) return;
    const prev = typedText;
    if (!composingRef.current && rawNext.length - prev.length > 1) return;
    const normalized = normalizeTypedInput(rawNext, maxLen);
    if (normalized === prev) return;

    const now = Date.now();
    if (startedAt === null && normalized.length > 0) {
      setStartedAt(now);
      setNowMs(now);
    }
    setTypedText(normalized);

    if (normalized === round.text) {
      setEndedAt(now);
      setNowMs(now);
    }
  }

  function handleBeforeInput(e) {
    if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') {
      e.preventDefault();
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter') e.preventDefault();
  }

  useEffect(() => {
    if (!historyOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setHistoryOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [historyOpen]);

  const closeHistory = useCallback(() => {
    setHistoryOpen(false);
    if (!isFinished) {
      window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    }
  }, [isFinished]);

  const modeLabel = DIFFICULTIES.find((d) => d.id === difficulty)?.label || 'Medium';

  return (
    <div className="hero-frame">
      <section className="hero-stage race-stage">
        <KeyboardBackdrop variant="arena" />

        <header className="hero-nav">
          <div className="hero-brand" aria-label="TypeDuel Solo">
            <svg width="20" height="13" viewBox="0 0 22 14" fill="none" aria-hidden="true">
              <path
                d="M11 0C6.5 0 6.5 3.1 2 3.1V13.5C5.6 13.5 6.3 11.4 8.7 10.6V13.5C13.2 13.5 13.2 10.4 17.7 10.4V0C14.1 0 13.4 2.1 11 2.9V0Z"
                fill="#F0FF3D"
              />
            </svg>
            <span>Solo Practice</span>
          </div>

          <div className={`arena-timer ${isRunning && remainingSec <= 5 ? 'arena-timer--urgent' : ''}`}>
            {isFinished ? 'Done' : `${remainingSec}s`}
          </div>

          <div className="hero-nav__actions">
            <button
              type="button"
              className={`hero-btn hero-btn--ghost solo-header-btn ${historyOpen ? 'solo-header-btn--active' : ''}`}
              onClick={() => setHistoryOpen(true)}
            >
              Highest Speed
            </button>
            <button type="button" className="hero-btn hero-btn--ghost solo-header-btn" onClick={onExit}>
              Exit
            </button>
          </div>
        </header>

        <div className="arena-body solo-body">
          <div className="glass-card glass-card--arena solo-controls">
            <div className="solo-pill-group" role="group" aria-label="Difficulty">
              {DIFFICULTIES.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`solo-pill ${difficulty === opt.id ? 'solo-pill--active' : ''}`}
                  onClick={() => resetRound(opt.id, durationMs)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="solo-pill-group" role="group" aria-label="Duration">
              {DURATIONS.map((opt) => (
                <button
                  key={opt.ms}
                  type="button"
                  className={`solo-pill ${durationMs === opt.ms ? 'solo-pill--active' : ''}`}
                  onClick={() => resetRound(difficulty, opt.ms)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="solo-pill solo-pill--action"
              onClick={() => resetRound(difficulty, durationMs)}
            >
              New Text
            </button>
          </div>

          <div className="solo-stats-bar" aria-live="polite">
            <div className="glass-card glass-card--arena solo-stat">
              <span className="solo-stat__label">Speed</span>
              <strong className="solo-stat__value solo-stat__value--lime">{stats.wpm}</strong>
              <span className="solo-stat__unit">WPM</span>
            </div>
            <div className="glass-card glass-card--arena solo-stat">
              <span className="solo-stat__label">Accuracy</span>
              <strong className="solo-stat__value">{stats.accuracy}%</strong>
              <span className="solo-stat__unit">exact</span>
            </div>
            <div className="glass-card glass-card--arena solo-stat">
              <span className="solo-stat__label">Mistakes</span>
              <strong className={`solo-stat__value ${stats.errors > 0 ? 'solo-stat__value--bad' : ''}`}>
                {stats.errors}
              </strong>
              <span className="solo-stat__unit">chars</span>
            </div>
            <div className="glass-card glass-card--arena solo-stat">
              <span className="solo-stat__label">Words</span>
              <strong className="solo-stat__value">{stats.wordsTyped}</strong>
              <span className="solo-stat__unit">done</span>
            </div>
          </div>

          {!isFinished ? (
            <>
              <div
                className={`glass-card glass-card--arena passage-wrap solo-passage ${isFocused ? 'passage-wrap--focused' : ''}`}
                onClick={() => inputRef.current?.focus({ preventScroll: true })}
              >
                <div key={round.id} ref={scrollRef} className="passage-scroll" aria-hidden="true">
                  <span ref={wordHlRef} className="smooth-word-highlight solo-no-anim" />
                  <span
                    ref={caretRef}
                    className={`smooth-caret solo-no-anim ${!isFocused ? 'smooth-caret--hidden' : ''}`}
                  />
                  {targetWords.map((word, wIdx) => (
                    <WordItem
                      key={wIdx}
                      word={word}
                      typed={wIdx < typedWords.length ? typedWords[wIdx] : null}
                      isActive={wIdx === activeWordIdx}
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
                  aria-label="Solo typing area"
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

              {!isFocused && (
                <div className="tap-hint">Tap the text card to start typing</div>
              )}
            </>
          ) : (
            <div className="glass-card glass-card--arena solo-summary">
              <div className="solo-summary__head">
                <h2 className="solo-summary__title">Practice Complete</h2>
                <p className="results-sub">
                  {modeLabel} · {formatDuration(durationMs)} · {stats.correctChars}/{stats.totalTyped} correct characters
                </p>
              </div>
              <div className="results-actions">
                <button
                  type="button"
                  className="hero-btn hero-btn--lime"
                  onClick={() => resetRound(difficulty, durationMs)}
                >
                  Try Again
                </button>
                <button type="button" className="hero-btn hero-btn--ghost" onClick={onExit}>
                  Back to Home
                </button>
              </div>
            </div>
          )}
        </div>

        <footer className="hero-footer">
          <span>
            {isFinished
              ? `${modeLabel} · ${formatDuration(durationMs)}`
              : isRunning
                ? 'Typing...'
                : 'Start typing to begin timer'}
          </span>
          <span className="hero-meta">Solo practice · no animations</span>
        </footer>
      </section>

      {historyOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="solo-history-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeHistory();
          }}
        >
          <div className="modal-card solo-history-dialog">
            <div className="solo-history-dialog__head">
              <h2 id="solo-history-title" className="solo-history-dialog__title">
                Highest Speed
              </h2>
              <button
                type="button"
                className="modal-close"
                aria-label="Close"
                onClick={closeHistory}
              >
                ×
              </button>
            </div>

            <div className="solo-history-list">
              {DIFFICULTIES.map((opt) => {
                const entry = bestByMode[opt.id];
                return (
                  <div
                    key={opt.id}
                    className={`solo-best-item solo-history-row ${difficulty === opt.id ? 'solo-best-item--active' : ''}`}
                  >
                    <span className="solo-best-item__mode">{opt.label}</span>
                    {entry ? (
                      <div className="solo-history-row__right">
                        <strong className="solo-best-item__wpm">{entry.wpm} WPM</strong>
                        <span className="solo-best-item__time">{formatDateTime(entry.recordedAt)}</span>
                      </div>
                    ) : (
                      <div className="solo-history-row__right">
                        <strong className="solo-best-item__empty">-- WPM</strong>
                        <span className="solo-best-item__time">No record yet</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              className="hero-btn hero-btn--ghost solo-header-btn solo-history-dialog__close"
              onClick={closeHistory}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
