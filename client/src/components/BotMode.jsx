import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PARAGRAPHS_BY_MODE } from '../../../shared/paragraphs.js';
import { determineWinner, normalizeTypedInput, scoreTyping } from '../../../shared/scoring.js';
import KeyboardBackdrop from './KeyboardBackdrop.jsx';
import RaceTrack from './RaceTrack.jsx';

const COUNTDOWN_MS = 3_000;

const BOT_TIERS = [
  { id: 'very_easy', label: 'Very Easy', hint: '10–15 WPM', minWpm: 10, maxWpm: 15 },
  { id: 'easy', label: 'Easy', hint: '15–25 WPM', minWpm: 15, maxWpm: 25 },
  { id: 'medium', label: 'Medium', hint: '25–45 WPM', minWpm: 25, maxWpm: 45 },
  { id: 'hard', label: 'Hard', hint: '45–85 WPM', minWpm: 45, maxWpm: 85 },
  { id: 'very_hard', label: 'Very Hard', hint: '100–150 WPM', minWpm: 100, maxWpm: 150 },
  { id: 'impossible', label: 'Impossible', hint: '500 WPM', minWpm: 500, maxWpm: 500 },
];

const TEXT_MODES = [
  { id: 'easy', label: 'Easy', hint: 'lowercase words only' },
  { id: 'medium', label: 'Medium', hint: 'capitals, commas & periods' },
  { id: 'hard', label: 'Hard', hint: 'hard words, punctuation & numbers' },
];

const DURATIONS = [
  { ms: 15_000, label: '15s' },
  { ms: 30_000, label: '30s' },
  { ms: 60_000, label: '1m' },
];

function formatDuration(ms) {
  return ms === 60_000 ? '1m' : `${Math.round(ms / 1000)}s`;
}

function pickParagraph(mode, prevIndex) {
  const pool = PARAGRAPHS_BY_MODE[mode] || PARAGRAPHS_BY_MODE.medium;
  if (pool.length <= 1) return { index: 0, text: pool[0] };
  let idx = Math.floor(Math.random() * pool.length);
  if (idx === prevIndex) idx = (idx + 1) % pool.length;
  return { index: idx, text: pool[idx] };
}

// Precompute cumulative character finish timestamps strictly inside [minWpm, maxWpm]
function buildBotSchedule(paragraph, tier) {
  const words = paragraph.split(' ');
  const { minWpm, maxWpm } = tier;
  const baseWpm = minWpm + Math.random() * (maxWpm - minWpm);
  const spread = Math.max(1.5, (maxWpm - minWpm) * 0.35);

  const times = [];
  let cumMs = 0;

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const wordWpm = Math.max(minWpm, Math.min(maxWpm, baseWpm + (Math.random() - 0.5) * spread));
    const charCount = word.length + (i < words.length - 1 ? 1 : 0);
    const msPerChar = (60_000 / (wordWpm * 5));

    for (let c = 0; c < charCount; c++) {
      cumMs += msPerChar;
      times.push(cumMs);
    }
  }

  return times;
}

function countCharsAtTime(times, elapsedMs) {
  if (elapsedMs <= 0) return 0;
  let lo = 0;
  let hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= elapsedMs) lo = mid + 1;
    else hi = mid;
  }
  return lo;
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

export default function BotMode({ onExit }) {
  const [botTierId, setBotTierId] = useState('easy');
  const [difficulty, setDifficulty] = useState('medium');
  const [durationMs, setDurationMs] = useState(30_000);
  const [phase, setPhase] = useState('setup'); // 'setup' | 'racing' | 'results'
  const [round, setRound] = useState(null);
  const [typedText, setTypedText] = useState('');
  const [clockState, setClockState] = useState({
    isCountingDown: true,
    showGo: false,
    countdownNumber: 3,
    remainingSec: 30,
    isRacing: false,
    elapsedMs: 0,
  });
  const [isFocused, setIsFocused] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [result, setResult] = useState(null);

  const inputRef = useRef(null);
  const scrollRef = useRef(null);
  const wordElsRef = useRef([]);
  const wordHlRef = useRef(null);
  const caretRef = useRef(null);
  const composingRef = useRef(false);
  const lastLineTopRef = useRef(-1);
  const typingIdleTimerRef = useRef(null);
  const indicatorInitializedRef = useRef(false);
  const wordRefCallbacksRef = useRef([]);
  const lastParagraphIdxRef = useRef(-1);
  const latestTypedRef = useRef('');
  const finishedRef = useRef(false);

  const botTier = useMemo(
    () => BOT_TIERS.find((t) => t.id === botTierId) || BOT_TIERS[1],
    [botTierId],
  );
  const textLabel = TEXT_MODES.find((m) => m.id === difficulty)?.label || 'Medium';

  const targetWords = useMemo(
    () => (round ? round.paragraph.split(' ') : []),
    [round],
  );

  const getWordRef = useCallback((idx) => {
    if (!wordRefCallbacksRef.current[idx]) {
      wordRefCallbacksRef.current[idx] = (el) => {
        wordElsRef.current[idx] = el;
      };
    }
    return wordRefCallbacksRef.current[idx];
  }, []);

  const startRound = useCallback(() => {
    const picked = pickParagraph(difficulty, lastParagraphIdxRef.current);
    lastParagraphIdxRef.current = picked.index;
    const now = Date.now();
    const countdownEndsAt = now + COUNTDOWN_MS;
    const matchStartsAt = countdownEndsAt;
    const matchEndsAt = matchStartsAt + durationMs;
    const botSchedule = buildBotSchedule(picked.text, botTier);

    latestTypedRef.current = '';
    finishedRef.current = false;
    lastLineTopRef.current = -1;
    indicatorInitializedRef.current = false;
    wordElsRef.current = [];

    setTypedText('');
    setResult(null);
    setRound({
      id: now,
      paragraph: picked.text,
      difficulty,
      durationMs,
      botTier,
      countdownEndsAt,
      matchStartsAt,
      matchEndsAt,
      botSchedule,
    });
    setClockState({
      isCountingDown: true,
      showGo: false,
      countdownNumber: 3,
      remainingSec: Math.round(durationMs / 1000),
      isRacing: false,
      elapsedMs: 0,
    });
    setPhase('racing');
  }, [difficulty, durationMs, botTier]);

  const finishRound = useCallback((activeRound, endNow) => {
    if (finishedRef.current) return;
    finishedRef.current = true;

    const finalElapsed = Math.max(0, Math.min(activeRound.durationMs, endNow - activeRound.matchStartsAt));
    const selfStats = scoreTyping(activeRound.paragraph, latestTypedRef.current, finalElapsed);
    const botChars = countCharsAtTime(activeRound.botSchedule, finalElapsed);
    const botTyped = activeRound.paragraph.slice(0, botChars);
    const botStats = scoreTyping(activeRound.paragraph, botTyped, finalElapsed);
    const { winnerId, isTie } = determineWinner('you', selfStats, 'bot', botStats);

    setResult({
      selfStats,
      botStats,
      winnerId,
      isTie,
      durationMs: activeRound.durationMs,
      difficulty: activeRound.difficulty,
      botTier: activeRound.botTier,
    });
    setPhase('results');
  }, []);

  useEffect(() => {
    if (phase !== 'racing' || !round) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      if (now >= round.matchEndsAt) {
        finishRound(round, round.matchEndsAt);
        return;
      }
      const nextCountingDown = now < round.countdownEndsAt;
      const elapsedMs = nextCountingDown ? 0 : Math.max(0, now - round.matchStartsAt);
      setClockState({
        isCountingDown: nextCountingDown,
        showGo: !nextCountingDown && now < round.matchStartsAt + 550,
        countdownNumber: Math.max(1, Math.ceil((round.countdownEndsAt - now) / 1000)),
        remainingSec: Math.max(0, Math.ceil((round.matchEndsAt - now) / 1000)),
        isRacing: !nextCountingDown && now < round.matchEndsAt,
        elapsedMs,
      });
    }, 80);
    return () => window.clearInterval(id);
  }, [phase, round, finishRound]);

  useEffect(() => {
    return () => {
      if (typingIdleTimerRef.current !== null) window.clearTimeout(typingIdleTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (phase === 'racing' && !clockState.isCountingDown && clockState.isRacing) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [phase, clockState.isCountingDown, clockState.isRacing]);

  const selfStats = useMemo(
    () => (round ? scoreTyping(round.paragraph, typedText, clockState.elapsedMs) : null),
    [round, typedText, clockState.elapsedMs],
  );

  const botStats = useMemo(() => {
    if (!round) return null;
    const chars = countCharsAtTime(round.botSchedule, clockState.elapsedMs);
    return scoreTyping(round.paragraph, round.paragraph.slice(0, chars), clockState.elapsedMs);
  }, [round, clockState.elapsedMs]);

  // End early if bot completes the entire passage
  useEffect(() => {
    if (phase === 'racing' && round && botStats?.isComplete) {
      finishRound(round, Date.now());
    }
  }, [phase, round, botStats, finishRound]);

  const typedWords = useMemo(
    () => (typedText.length === 0 ? [''] : typedText.split(' ')),
    [typedText],
  );
  const activeWordIdx = targetWords.length > 0 ? Math.min(typedWords.length - 1, targetWords.length - 1) : 0;

  const positionIndicators = useCallback(() => {
    if (!round || targetWords.length === 0) return;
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
  }, [round, activeWordIdx, targetWords, typedWords]);

  useLayoutEffect(() => {
    if (phase === 'racing' && !clockState.isCountingDown) positionIndicators();
  }, [phase, clockState.isCountingDown, positionIndicators]);

  useEffect(() => {
    if (phase !== 'racing') return;
    const scrollEl = scrollRef.current;
    if (!scrollEl || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      lastLineTopRef.current = -1;
      indicatorInitializedRef.current = false;
      positionIndicators();
    });
    ro.observe(scrollEl);
    return () => ro.disconnect();
  }, [phase, round, positionIndicators]);

  function applyValue(rawNext) {
    if (!round || !clockState.isRacing) return;
    const prev = typedText;
    if (!composingRef.current && rawNext.length - prev.length > 1) return;
    const normalized = normalizeTypedInput(rawNext, round.paragraph.length + 32);
    if (normalized === prev) return;
    latestTypedRef.current = normalized;
    setTypedText(normalized);
    if (!isTyping) setIsTyping(true);
    if (typingIdleTimerRef.current !== null) window.clearTimeout(typingIdleTimerRef.current);
    typingIdleTimerRef.current = window.setTimeout(() => setIsTyping(false), 500);
    if (normalized === round.paragraph) {
      finishRound(round, Date.now());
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

  if (phase === 'setup') {
    return (
      <div className="hero-frame">
        <section className="hero-stage race-stage">
          <KeyboardBackdrop variant="arena" />

          <header className="hero-nav">
            <div className="hero-brand" aria-label="TypeDuel Bot">
              <svg width="20" height="13" viewBox="0 0 22 14" fill="none" aria-hidden="true">
                <path
                  d="M11 0C6.5 0 6.5 3.1 2 3.1V13.5C5.6 13.5 6.3 11.4 8.7 10.6V13.5C13.2 13.5 13.2 10.4 17.7 10.4V0C14.1 0 13.4 2.1 11 2.9V0Z"
                  fill="#F0FF3D"
                />
              </svg>
              <span>Bot Duel</span>
            </div>

            <span className="hero-meta">Offline 1v1 vs Bot</span>

            <button type="button" className="hero-btn hero-btn--ghost" onClick={onExit}>
              Exit
            </button>
          </header>

          <div className="arena-body arena-body--lobby">
            <div className="glass-card lobby-card">
              <h2 className="lobby-title">Play With Bot</h2>
              <p className="lobby-sub">Pick the bot&apos;s typing speed, text difficulty, and timer.</p>

              <div className="lobby-group">
                <div className="lobby-label">Bot Speed</div>
                <div className="lobby-grid lobby-grid--bot" role="group" aria-label="Bot Speed">
                  {BOT_TIERS.map((tier) => {
                    const active = botTierId === tier.id;
                    return (
                      <button
                        key={tier.id}
                        type="button"
                        className={`option-pill option-pill--mode ${active ? 'option-pill--active' : ''}`}
                        aria-pressed={active}
                        onClick={() => setBotTierId(tier.id)}
                      >
                        <span className="option-pill__name">{tier.label}</span>
                        <span className="option-pill__hint">{tier.hint}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="lobby-group">
                <div className="lobby-label">Text Difficulty</div>
                <div className="lobby-grid lobby-grid--modes" role="group" aria-label="Text Difficulty">
                  {TEXT_MODES.map((m) => {
                    const active = difficulty === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className={`option-pill option-pill--mode ${active ? 'option-pill--active' : ''}`}
                        aria-pressed={active}
                        onClick={() => setDifficulty(m.id)}
                      >
                        <span className="option-pill__name">{m.label}</span>
                        <span className="option-pill__hint">{m.hint}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="lobby-group">
                <div className="lobby-label">Timer</div>
                <div className="lobby-grid lobby-grid--timers" role="group" aria-label="Timer">
                  {DURATIONS.map((d) => {
                    const active = durationMs === d.ms;
                    return (
                      <button
                        key={d.ms}
                        type="button"
                        className={`option-pill ${active ? 'option-pill--active' : ''}`}
                        aria-pressed={active}
                        onClick={() => setDurationMs(d.ms)}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button type="button" className="hero-btn hero-btn--lime lobby-start" onClick={startRound}>
                Start Duel
              </button>
            </div>
          </div>

          <footer className="hero-footer">
            <span>{botTier.label} Bot ({botTier.hint})</span>
            <span className="hero-meta">{textLabel} · {formatDuration(durationMs)}</span>
          </footer>
        </section>
      </div>
    );
  }

  if (phase === 'results' && result) {
    const iWon = !result.isTie && result.winnerId === 'you';
    const outcome = result.isTie ? 'draw' : iWon ? 'victory' : 'defeat';
    const banner = result.isTie ? 'Draw' : iWon ? 'You Win' : 'You Lose';
    const bannerClass = result.isTie ? 'winner-title--tie' : iWon ? 'winner-title--win' : 'winner-title--lose';

    return (
      <div className="hero-frame">
        <section className="hero-stage race-stage">
          <KeyboardBackdrop variant="arena" />

          <header className="hero-nav">
            <div className="hero-brand" aria-label="TypeDuel Bot">
              <svg width="20" height="13" viewBox="0 0 22 14" fill="none" aria-hidden="true">
                <path
                  d="M11 0C6.5 0 6.5 3.1 2 3.1V13.5C5.6 13.5 6.3 11.4 8.7 10.6V13.5C13.2 13.5 13.2 10.4 17.7 10.4V0C14.1 0 13.4 2.1 11 2.9V0Z"
                  fill="#F0FF3D"
                />
              </svg>
              <span>Bot Duel</span>
            </div>

            <span className="hero-meta">{result.botTier.label} Bot ({result.botTier.hint})</span>

            <button type="button" className="hero-btn hero-btn--ghost" onClick={onExit}>
              Exit
            </button>
          </header>

          <div className="arena-body">
            <div className="winner-banner">
              <h2 className={`winner-title ${bannerClass}`}>{banner}</h2>
              <p className="results-sub">
                {TEXT_MODES.find((m) => m.id === result.difficulty)?.label || 'Medium'} · {formatDuration(result.durationMs)} vs {result.botTier.label} Bot
              </p>
            </div>

            <RaceTrack
              opponentLabel={`Bot (${result.botTier.label})`}
              selfPct={result.selfStats.progressPct}
              oppPct={result.botStats.progressPct}
              selfWpm={result.selfStats.wpm}
              oppWpm={result.botStats.wpm}
              outcome={outcome}
            />

            <div className="stats-grid">
              <div className={`glass-card glass-card--arena stat-card ${iWon ? 'stat-card--winner' : ''}`}>
                <div className="stat-card-title">You</div>
                <div className="stat-wpm">{result.selfStats.wpm}</div>
                <div className="stat-unit">WPM</div>
                <div className="stat-line"><span>Words</span><strong>{result.selfStats.wordsTyped}</strong></div>
                <div className="stat-line"><span>Accuracy</span><strong>{result.selfStats.accuracy}%</strong></div>
                <div className="stat-line"><span>Errors</span><strong>{result.selfStats.errors}</strong></div>
              </div>

              <div className={`glass-card glass-card--arena stat-card ${!result.isTie && !iWon ? 'stat-card--winner' : ''}`}>
                <div className="stat-card-title">Bot ({result.botTier.label})</div>
                <div className="stat-wpm">{result.botStats.wpm}</div>
                <div className="stat-unit">WPM</div>
                <div className="stat-line"><span>Words</span><strong>{result.botStats.wordsTyped}</strong></div>
                <div className="stat-line"><span>Accuracy</span><strong>{result.botStats.accuracy}%</strong></div>
                <div className="stat-line"><span>Errors</span><strong>{result.botStats.errors}</strong></div>
              </div>
            </div>

            <div className="results-actions">
              <button type="button" className="hero-btn hero-btn--lime" onClick={() => setPhase('setup')}>
                Play Again
              </button>
              <button type="button" className="hero-btn hero-btn--ghost" onClick={onExit}>
                Back to Home
              </button>
            </div>
          </div>

          <footer className="hero-footer">
            <span>Bot target: {result.botTier.hint}</span>
            <span className="hero-meta">Offline 1v1</span>
          </footer>
        </section>
      </div>
    );
  }

  const modeTag = `${textLabel} · ${formatDuration(round.durationMs)} vs ${round.botTier.label} Bot`;

  return (
    <div className="hero-frame">
      <section className="hero-stage race-stage">
        <KeyboardBackdrop variant="arena" />

        <header className="hero-nav">
          <div className="hero-brand" aria-label="TypeDuel Bot">
            <svg width="20" height="13" viewBox="0 0 22 14" fill="none" aria-hidden="true">
              <path
                d="M11 0C6.5 0 6.5 3.1 2 3.1V13.5C5.6 13.5 6.3 11.4 8.7 10.6V13.5C13.2 13.5 13.2 10.4 17.7 10.4V0C14.1 0 13.4 2.1 11 2.9V0Z"
                fill="#F0FF3D"
              />
            </svg>
            <span>Bot Duel</span>
          </div>

          <div className={`arena-timer ${!clockState.isCountingDown && clockState.remainingSec <= 5 ? 'arena-timer--urgent' : ''}`}>
            {clockState.isCountingDown ? formatDuration(round.durationMs) : `${clockState.remainingSec}s`}
          </div>

          <button type="button" className="hero-btn hero-btn--ghost" onClick={onExit}>
            Exit
          </button>
        </header>

        <div className="arena-body">
          <RaceTrack
            opponentLabel={`Bot (${round.botTier.label})`}
            selfPct={selfStats?.progressPct ?? 0}
            oppPct={botStats?.progressPct ?? 0}
            selfWpm={selfStats?.wpm ?? 0}
            oppWpm={botStats?.wpm ?? 0}
          />

          <div
            className={`glass-card glass-card--arena passage-wrap ${isFocused && clockState.isRacing ? 'passage-wrap--focused' : ''}`}
            onClick={() => inputRef.current?.focus({ preventScroll: true })}
          >
            {clockState.isCountingDown && (
              <div className="countdown-overlay">
                <div className="countdown-number">{clockState.countdownNumber}</div>
                <div className="countdown-sub">{modeTag} — get ready</div>
              </div>
            )}

            {clockState.showGo && (
              <div className="go-flash" aria-hidden="true">
                GO!
              </div>
            )}

            <div key={round.id} ref={scrollRef} className="passage-scroll" aria-hidden="true">
              {!clockState.isCountingDown && (
                <>
                  <span ref={wordHlRef} className="smooth-word-highlight" />
                  <span
                    ref={caretRef}
                    className={`smooth-caret ${!isTyping && isFocused && clockState.isRacing ? 'smooth-caret--blink' : ''} ${!isFocused ? 'smooth-caret--hidden' : ''}`}
                  />
                </>
              )}
              {targetWords.map((word, wIdx) => (
                <WordItem
                  key={wIdx}
                  word={word}
                  typed={wIdx < typedWords.length ? typedWords[wIdx] : null}
                  isActive={wIdx === activeWordIdx && !clockState.isCountingDown}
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
              disabled={!clockState.isRacing}
              aria-label="Bot duel typing area"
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

          {clockState.isRacing && !isFocused && (
            <div className="tap-hint">Tap the text card to keep typing</div>
          )}
        </div>

        <footer className="hero-footer">
          <span>{modeTag}</span>
          <span className="hero-meta">Live WPM · full stats at finish</span>
        </footer>
      </section>
    </div>
  );
}
