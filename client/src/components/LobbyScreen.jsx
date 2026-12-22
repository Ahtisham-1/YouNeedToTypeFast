import KeyboardBackdrop from './KeyboardBackdrop.jsx';

const MODES = [
  { id: 'easy', label: 'Easy', hint: 'lowercase words only' },
  { id: 'medium', label: 'Medium', hint: 'capitals, commas & periods' },
  { id: 'hard', label: 'Hard', hint: 'hard words, punctuation & numbers' },
];

const DURATIONS = [
  { ms: 15_000, label: '15s' },
  { ms: 30_000, label: '30s' },
  { ms: 60_000, label: '1m' },
];

export default function LobbyScreen({ lobby, onUpdate, onStart, onExit }) {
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

          <span className="hero-meta">With Friend {lobby.opponentId}</span>

          <button type="button" className="hero-btn hero-btn--ghost" onClick={onExit}>
            Exit
          </button>
        </header>

        <div className="arena-body arena-body--lobby">
          <div className="glass-card lobby-card">
            <h2 className="lobby-title">Match Setup</h2>
            <p className="lobby-sub">Synced live with Friend {lobby.opponentId}. Pick mode and time, then hit Start.</p>

            <div className="lobby-group">
              <div className="lobby-label">Difficulty</div>
              <div className="lobby-grid lobby-grid--modes" role="group" aria-label="Difficulty">
                {MODES.map((m) => {
                  const active = lobby.difficulty === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      className={`option-pill option-pill--mode ${active ? 'option-pill--active' : ''}`}
                      aria-pressed={active}
                      onClick={() => onUpdate({ difficulty: m.id })}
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
                  const active = lobby.durationMs === d.ms;
                  return (
                    <button
                      key={d.ms}
                      type="button"
                      className={`option-pill ${active ? 'option-pill--active' : ''}`}
                      aria-pressed={active}
                      onClick={() => onUpdate({ durationMs: d.ms })}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <button type="button" className="hero-btn hero-btn--lime lobby-start" onClick={onStart}>
              Start
            </button>
          </div>
        </div>

        <footer className="hero-footer">
          <span>3 · 2 · 1 · Go countdown</span>
          <span className="hero-meta">live 1v1</span>
        </footer>
      </section>
    </div>
  );
}
