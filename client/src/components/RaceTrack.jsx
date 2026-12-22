function clampPct(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

function RaceCarSvg({ color, windshield = '#0c120f' }) {
  return (
    <svg className="race-car-svg" viewBox="0 0 56 24" fill="none" aria-hidden="true">
      {/* Ground shadow */}
      <ellipse cx="28" cy="21" rx="23" ry="2.2" fill="rgba(0,0,0,0.45)" />
      {/* Rear spoiler */}
      <path d="M5 10L9 6H12L10 11H5Z" fill={color} />
      {/* Car body */}
      <path
        d="M6 15V12.5C6 11 7.2 10 8.8 9.8L16 9L22.5 5.4C24 4.6 25.6 4.2 27.3 4.2H35.5C37.8 4.2 40 5.1 41.6 6.7L44.8 9.8L50.8 11C52.6 11.4 54 13 54 14.8V16.2C54 17.2 53.2 18 52.2 18H7.5C6.7 18 6 17.3 6 16.5V15Z"
        fill={color}
      />
      {/* Cabin glass */}
      <path
        d="M19.5 9.2L24 6.4C25.1 5.8 26.2 5.5 27.4 5.5H34.4C36.1 5.5 37.8 6.1 39 7.2L41.4 9.2H19.5Z"
        fill={windshield}
      />
      {/* Window pillar */}
      <rect x="29.5" y="5.6" width="1.6" height="3.6" fill={color} />
      {/* Headlight */}
      <rect x="50.5" y="12.2" width="3.2" height="1.8" rx="0.9" fill="#ffffff" />
      {/* Wheels */}
      <circle cx="15.5" cy="18" r="4.2" fill="#0a0f0c" stroke="#2c3a32" strokeWidth="1.2" />
      <circle cx="15.5" cy="18" r="1.8" fill="#cbd5d0" />
      <circle cx="42.5" cy="18" r="4.2" fill="#0a0f0c" stroke="#2c3a32" strokeWidth="1.2" />
      <circle cx="42.5" cy="18" r="1.8" fill="#cbd5d0" />
    </svg>
  );
}

function Lane({ label, wpm, pct, accentClass, color, isWinner = false }) {
  const safePct = clampPct(pct);
  return (
    <div className={`car-lane ${isWinner ? 'car-lane--winner' : ''}`}>
      <div className="car-lane__info">
        <span className={`car-lane__name ${accentClass}`}>{label}</span>
        {wpm !== null && <span className={`car-lane__wpm ${accentClass}`}>{wpm} WPM</span>}
      </div>
      <div className="car-lane__track" role="progressbar" aria-label={label} aria-valuenow={safePct} aria-valuemin={0} aria-valuemax={100}>
        <div className="car-lane__dashes" aria-hidden="true" />
        <div className={`car-lane__fill ${accentClass}`} style={{ width: `${safePct}%` }} />
        <div className="car-lane__finish" aria-hidden="true" />
        <div className="car-lane__car" style={{ left: `calc((100% - 66px) * ${safePct / 100})` }}>
          <RaceCarSvg color={color} />
        </div>
      </div>
    </div>
  );
}

export default function RaceTrack({
  opponentLabel,
  selfLabel = 'You',
  selfPct = 0,
  oppPct = 0,
  selfWpm = null,
  oppWpm = null,
  outcome = null,
}) {
  return (
    <div className={`glass-card glass-card--arena race-tracker ${outcome ? `race-tracker--${outcome}` : ''}`}>
      <Lane
        label={selfLabel}
        wpm={selfWpm}
        pct={selfPct}
        accentClass="car-accent--self"
        color="#f0ff3d"
        isWinner={outcome === 'victory'}
      />
      <Lane
        label={opponentLabel}
        wpm={oppWpm}
        pct={oppPct}
        accentClass="car-accent--opp"
        color="#5be49b"
        isWinner={outcome === 'defeat'}
      />
    </div>
  );
}
