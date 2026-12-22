import { useEffect, useState } from 'react';
import DuelArena from './DuelArena.jsx';
import KeyboardBackdrop from './KeyboardBackdrop.jsx';

const MODES = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Medium' },
  { id: 'hard', label: 'Hard' },
];

const DURATIONS = [
  { ms: 15_000, label: '15s' },
  { ms: 30_000, label: '30s' },
  { ms: 60_000, label: '1m' },
];

const MODE_LABELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

function formatDuration(ms) {
  return ms === 60_000 ? '1m' : `${Math.round((ms || 60_000) / 1000)}s`;
}

export default function ResultsScreen({
  result,
  playerId,
  opponentId,
  rematchProposal,
  rematchNote,
  onSendRematch,
  onCancelRematch,
  onRespondRematch,
  onExit,
}) {
  const [setupOpen, setSetupOpen] = useState(false);
  const [difficulty, setDifficulty] = useState(result.difficulty || 'medium');
  const [durationMs, setDurationMs] = useState(result.durationMs || 30_000);

  useEffect(() => {
    setDifficulty(result.difficulty || 'medium');
    setDurationMs(result.durationMs || 30_000);
    setSetupOpen(false);
  }, [result]);

  const selfStats = result.players[playerId] || { wpm: 0, wordsTyped: 0, accuracy: 100, errors: 0 };
  const oppStats = result.players[opponentId] || { wpm: 0, wordsTyped: 0, accuracy: 100, errors: 0 };

  const youWon = !result.isTie && result.winnerId === playerId;
  const oppWon = !result.isTie && result.winnerId === opponentId;

  const sentByYou = rematchProposal?.fromId === playerId;
  const receivedFromOpp = rematchProposal?.toId === playerId;

  const outcome = result.isTie ? 'draw' : youWon ? 'victory' : 'defeat';
  const selfFinishHp = outcome === 'defeat' ? 0 : outcome === 'draw' ? 50 : Math.max(40, Math.min(100, selfStats.accuracy));
  const oppFinishHp = outcome === 'victory' ? 0 : outcome === 'draw' ? 50 : Math.max(40, Math.min(100, oppStats.accuracy));
  const selfFighterState = outcome === 'victory' ? 'finish_win' : outcome === 'defeat' ? 'dead' : 'idle';
  const oppFighterState = outcome === 'defeat' ? 'finish_win' : outcome === 'victory' ? 'dead' : 'idle';

  const modeName = MODE_LABELS[result.difficulty] || 'Medium';
  const durationLabel = formatDuration(result.durationMs);

  function handleSend(e) {
    e.preventDefault();
    onSendRematch({ difficulty, durationMs });
    setSetupOpen(false);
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

          <span className="hero-meta">Final</span>

          <button type="button" className="hero-btn hero-btn--ghost" onClick={onExit}>
            Exit
          </button>
        </header>

        <div className="arena-body arena-body--results">
          <DuelArena
            opponentId={opponentId}
            selfHp={selfFinishHp}
            oppHp={oppFinishHp}
            selfState={selfFighterState}
            oppState={oppFighterState}
            outcome={outcome}
          />
          <p className="results-sub" style={{ textAlign: 'center' }}>
            {modeName} · {durationLabel} duel complete
          </p>

          <div className="stats-grid">
            <div className={`glass-card stat-card ${youWon ? 'stat-card--winner' : ''}`}>
              <div className="stat-card-title">You · {playerId}</div>
              <div className="stat-wpm">{selfStats.wpm}</div>
              <div className="stat-unit">WPM</div>
              <div className="stat-line">
                <span>Words</span>
                <strong>{selfStats.wordsTyped}</strong>
              </div>
              <div className="stat-line">
                <span>Accuracy</span>
                <strong>{selfStats.accuracy}%</strong>
              </div>
              <div className="stat-line">
                <span>Errors</span>
                <strong>{selfStats.errors}</strong>
              </div>
            </div>

            <div className={`glass-card stat-card ${oppWon ? 'stat-card--winner' : ''}`}>
              <div className="stat-card-title">Friend · {opponentId}</div>
              <div className="stat-wpm">{oppStats.wpm}</div>
              <div className="stat-unit">WPM</div>
              <div className="stat-line">
                <span>Words</span>
                <strong>{oppStats.wordsTyped}</strong>
              </div>
              <div className="stat-line">
                <span>Accuracy</span>
                <strong>{oppStats.accuracy}%</strong>
              </div>
              <div className="stat-line">
                <span>Errors</span>
                <strong>{oppStats.errors}</strong>
              </div>
            </div>
          </div>

          {rematchNote && !rematchProposal && <p className="rematch-note">{rematchNote}</p>}

          {sentByYou ? (
            <div className="rematch-waiting">
              <p className="rematch-note">
                Waiting for Friend {opponentId} to accept{' '}
                {MODE_LABELS[rematchProposal.difficulty]} · {formatDuration(rematchProposal.durationMs)}...
              </p>
              <button type="button" className="hero-btn hero-btn--ghost" onClick={onCancelRematch}>
                Cancel Request
              </button>
            </div>
          ) : (
            <div className="results-actions">
              <button type="button" className="hero-btn hero-btn--ghost" onClick={onExit}>
                Exit
              </button>
              <button
                type="button"
                className="hero-btn hero-btn--lime"
                disabled={receivedFromOpp}
                onClick={() => {
                  setDifficulty(result.difficulty || 'medium');
                  setDurationMs(result.durationMs || 30_000);
                  setSetupOpen(true);
                }}
              >
                Retry
              </button>
            </div>
          )}
        </div>

        <footer className="hero-footer">
          <span>Your ID: {playerId}</span>
          <span className="hero-meta">
            {modeName} · {durationLabel}
          </span>
        </footer>

        {/* Sender picks difficulty & timer before sending rematch request */}
        {setupOpen && !rematchProposal && (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Rematch Options">
            <form className="modal-card modal-card--wide" onSubmit={handleSend}>
              <h2 className="modal-title">Rematch Options</h2>
              <p className="modal-body">
                Pick the mode and timer to recommend to Friend {opponentId}.
              </p>

              <div className="lobby-group">
                <div className="lobby-label">Difficulty</div>
                <div className="lobby-grid lobby-grid--timers" role="group" aria-label="Difficulty">
                  {MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`option-pill ${difficulty === m.id ? 'option-pill--active' : ''}`}
                      aria-pressed={difficulty === m.id}
                      onClick={() => setDifficulty(m.id)}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="lobby-group">
                <div className="lobby-label">Timer</div>
                <div className="lobby-grid lobby-grid--timers" role="group" aria-label="Timer">
                  {DURATIONS.map((d) => (
                    <button
                      key={d.ms}
                      type="button"
                      className={`option-pill ${durationMs === d.ms ? 'option-pill--active' : ''}`}
                      aria-pressed={durationMs === d.ms}
                      onClick={() => setDurationMs(d.ms)}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="row-gap">
                <button type="button" className="btn btn-secondary" onClick={() => setSetupOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Send Request
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Friend receives pop-up showing recommended mode & timer with Accept / Reject */}
        {receivedFromOpp && (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Rematch Invite">
            <div className="modal-card">
              <h2 className="modal-title">Friend {rematchProposal.fromId} wants a rematch</h2>
              <p className="modal-body">Recommended settings:</p>
              <div className="rematch-badge">
                {MODE_LABELS[rematchProposal.difficulty]} · {formatDuration(rematchProposal.durationMs)}
              </div>
              <div className="row-gap">
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => onRespondRematch(false)}
                >
                  Reject
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onRespondRematch(true)}
                >
                  Accept
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
