export default function ResultsScreen({ result, playerId, opponentId, retryReadyIds, onRetry, onExit }) {
  const selfStats = result.players[playerId] || { wpm: 0, wordsTyped: 0, accuracy: 100, errors: 0 };
  const oppStats = result.players[opponentId] || { wpm: 0, wordsTyped: 0, accuracy: 100, errors: 0 };

  const youWon = !result.isTie && result.winnerId === playerId;
  const oppWon = !result.isTie && result.winnerId === opponentId;
  const selfReady = retryReadyIds.includes(playerId);
  const oppReady = retryReadyIds.includes(opponentId);

  let title = "It's a tie.";
  let titleClass = 'winner-title--tie';
  if (youWon) {
    title = 'You took it.';
    titleClass = 'winner-title--win';
  } else if (oppWon) {
    title = `Friend ${opponentId} won.`;
    titleClass = 'winner-title--lose';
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

          <span className="hero-meta">Final</span>

          <button type="button" className="hero-btn hero-btn--ghost" onClick={onExit}>
            Exit
          </button>
        </header>

        <div className="arena-body arena-body--results">
          <div className="winner-banner">
            <h2 className={`winner-title ${titleClass}`}>{title}</h2>
            <p className="results-sub">1-minute race complete</p>
          </div>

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

          {oppReady && !selfReady && <p className="rematch-note">{opponentId} wants a rematch!</p>}
          {selfReady && !oppReady && <p className="rematch-note">Waiting for {opponentId}...</p>}

          <div className="results-actions">
            <button type="button" className="hero-btn hero-btn--ghost" onClick={onExit}>
              Exit
            </button>
            <button type="button" className="hero-btn hero-btn--lime" onClick={onRetry} disabled={selfReady}>
              {selfReady ? 'Ready' : 'Retry'}
            </button>
          </div>
        </div>

        <footer className="hero-footer">
          <span>Your ID: {playerId}</span>
          <span className="hero-meta">1 min · live 1v1</span>
        </footer>
      </section>
    </div>
  );
}
