function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function ZoroSvg({ state }) {
  const isAttacking = state === 'attack' || state === 'finish_win';
  const isHurt = state === 'hurt';
  const isDead = state === 'dead';
  const isWin = state === 'finish_win';

  if (isDead) {
    // Fallen green-haired swordsman pierced by Shanks' crimson saber Gryphon
    return (
      <svg className="fighter-svg fighter-svg--dead" viewBox="0 0 138 104" fill="none" aria-hidden="true">
        <ellipse cx="68" cy="91" rx="46" ry="6" fill="rgba(0,0,0,0.6)" />
        {/* Fallen dark-green haori coat & legs */}
        <path d="M22 82L54 74L92 84L88 90L24 89Z" fill="#14532d" />
        <path d="M44 68L68 65L74 84L44 84Z" fill="#166534" />
        {/* Red waist sash */}
        <path d="M44 74L70 73L71 78L44 78Z" fill="#dc2626" opacity="0.88" />
        {/* Dropped katana on ground */}
        <line x1="16" y1="88" x2="54" y2="85" stroke="#d9e0dc" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="50" y1="81" x2="51" y2="89" stroke="#F0FF3D" strokeWidth="2" strokeLinecap="round" />
        {/* Head tilted back with green hair */}
        <circle cx="36" cy="68" r="10.5" fill="#e8d0be" />
        <path d="M25 65C26 55 37 52 46 58L48 62L42 63L37 58L29 66Z" fill="#22c55e" />
        {/* X eye */}
        <path d="M38 66L42 70M42 66L38 70" stroke="#0d1410" strokeWidth="1.9" strokeLinecap="round" />
        {/* Shanks' crimson saber piercing through */}
        <line x1="108" y1="30" x2="36" y2="82" stroke="#ff3b47" strokeWidth="4.6" strokeLinecap="round" />
        <line x1="108" y1="30" x2="36" y2="82" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="62" cy="68" r="10" fill="#ff3b47" opacity="0.34" />
        <path d="M62 58L64.5 65.5L72 68L64.5 70.5L62 78L59.5 70.5L52 68L59.5 65.5Z" fill="#ff3b47" />
      </svg>
    );
  }

  return (
    <svg
      className={`fighter-svg fighter-svg--${state} ${isAttacking ? 'fighter-svg--lunge' : ''} ${isHurt ? 'fighter-svg--hurt' : ''}`}
      viewBox="0 0 132 104"
      fill="none"
      aria-hidden="true"
    >
      <ellipse cx="52" cy="94" rx="28" ry="5" fill="rgba(0,0,0,0.52)" />
      {/* Flowing dark-green coat tail */}
      <path
        d={isAttacking ? 'M40 50L14 68L24 78L46 68Z' : 'M41 50L24 72L34 78L48 68Z'}
        fill="#14532d"
      />
      {/* Boots & legs */}
      <line x1="46" y1="68" x2={isAttacking ? '24' : '37'} y2="91" stroke="#18221e" strokeWidth="7" strokeLinecap="round" />
      <path d={isAttacking ? 'M17 91H30' : 'M31 91H43'} stroke="#111815" strokeWidth="5.5" strokeLinecap="round" />
      <line x1="54" y1="68" x2={isAttacking ? '76' : '64'} y2="91" stroke="#1f2c26" strokeWidth="7" strokeLinecap="round" />
      <path d={isAttacking ? 'M69 91H83' : 'M58 91H70'} stroke="#111815" strokeWidth="5.5" strokeLinecap="round" />

      {/* Back katana (left hand - angled upward/back in Santoryu stance) */}
      <g>
        <line
          x1={isAttacking ? '44' : '39'}
          y1={isAttacking ? '49' : '53'}
          x2={isAttacking ? '106' : '8'}
          y2={isAttacking ? '24' : '28'}
          stroke={isAttacking ? '#F0FF3D' : '#cbd5e1'}
          strokeWidth="3"
          strokeLinecap="round"
        />
        <line
          x1={isAttacking ? '44' : '39'}
          y1={isAttacking ? '49' : '53'}
          x2={isAttacking ? '106' : '8'}
          y2={isAttacking ? '24' : '28'}
          stroke="#ffffff"
          strokeWidth="1.1"
          strokeLinecap="round"
        />
      </g>

      {/* Torso - classic green robe + haramaki sash */}
      <path
        d={isAttacking ? 'M43 44L62 45L59 70L40 69Z' : 'M42 44L59 44L58 70L41 70Z'}
        fill="#166534"
      />
      <path d={isAttacking ? 'M41 60L60 61L59 69L40 68Z' : 'M41 60L58 60L58 68L41 68Z'} fill="#4ade80" opacity="0.82" />
      <path d={isAttacking ? 'M41 62L60 63' : 'M41 62L58 62'} stroke="#dc2626" strokeWidth="2.8" />

      {/* Head + spiky marimo green hair + left-eye scar */}
      <g transform={isAttacking ? 'translate(5,-1) rotate(8 52 28)' : isHurt ? 'translate(-6,1) rotate(-11 52 28)' : undefined}>
        <circle cx="52" cy="28" r="13" fill="#f3d8c1" />
        {/* Green spiky hair */}
        <path
          d="M38 25L36 16L43 18L47 11L53 16L59 11L61 18L67 19L63 25L57 21L49 21L42 23Z"
          fill="#22c55e"
        />
        {/* Bandanna accent when attacking */}
        {isAttacking && <path d="M39 22H65" stroke="#111815" strokeWidth="3.2" strokeLinecap="round" />}
        {/* Determined eye + scar */}
        {isHurt ? (
          <path d="M56 26L61 29L56 32" stroke="#0d1410" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          <>
            <path d="M56 28H62" stroke="#0d1410" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M57 24L57 34" stroke="#7f1d1d" strokeWidth="1.3" strokeLinecap="round" opacity="0.8" />
          </>
        )}
        {/* MOUTH SWORD (3rd Katana — Wado Ichimonji!) */}
        <line x1="34" y1="36" x2="108" y2={isAttacking ? '38' : '33'} stroke="#e2e8f0" strokeWidth="3.2" strokeLinecap="round" />
        <line x1="34" y1="36" x2="108" y2={isAttacking ? '38' : '33'} stroke="#ffffff" strokeWidth="1.2" strokeLinecap="round" />
        <line x1="64" y1="31" x2="64" y2="41" stroke="#F0FF3D" strokeWidth="2.4" strokeLinecap="round" />
      </g>

      {/* Main right sword arm + katana */}
      {isWin ? (
        <g>
          <line x1="56" y1="51" x2="80" y2="55" stroke="#f3d8c1" strokeWidth="5.4" strokeLinecap="round" />
          <line x1="78" y1="55" x2="128" y2="62" stroke="#F0FF3D" strokeWidth="4.4" strokeLinecap="round" />
          <line x1="78" y1="55" x2="128" y2="62" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" />
          <line x1="78" y1="49" x2="77" y2="62" stroke="#111815" strokeWidth="3.8" strokeLinecap="round" />
        </g>
      ) : isAttacking ? (
        <g>
          <line x1="56" y1="50" x2="78" y2="45" stroke="#f3d8c1" strokeWidth="5.2" strokeLinecap="round" />
          <line x1="75" y1="45" x2="124" y2="34" stroke="#F0FF3D" strokeWidth="4.2" strokeLinecap="round" />
          <line x1="75" y1="45" x2="124" y2="34" stroke="#ffffff" strokeWidth="1.4" strokeLinecap="round" />
          <line x1="75" y1="39" x2="78" y2="51" stroke="#111815" strokeWidth="3.6" strokeLinecap="round" />
          {/* Triple Santoryu slash arcs! */}
          <path className="duel-slash-arc" d="M88 6C110 20 116 46 104 72" stroke="#F0FF3D" strokeWidth="4.5" strokeLinecap="round" />
          <path className="duel-slash-arc" d="M98 14C118 28 122 52 110 76" stroke="#4ade80" strokeWidth="2.8" strokeLinecap="round" />
          <path className="duel-slash-arc" d="M82 18C100 32 104 54 94 74" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
        </g>
      ) : (
        <g>
          <line x1="53" y1="51" x2="69" y2="54" stroke="#f3d8c1" strokeWidth="5" strokeLinecap="round" />
          <line x1="67" y1="54" x2="98" y2="18" stroke="#F0FF3D" strokeWidth="3.4" strokeLinecap="round" />
          <line x1="67" y1="54" x2="98" y2="18" stroke="#ffffff" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="63" y1="49" x2="72" y2="59" stroke="#111815" strokeWidth="3.2" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}

function ShanksSvg({ state }) {
  const isAttacking = state === 'attack' || state === 'finish_win';
  const isHurt = state === 'hurt';
  const isDead = state === 'dead';
  const isWin = state === 'finish_win';

  if (isDead) {
    // Fallen red-haired captain pierced by Zoro's glowing lime katana
    return (
      <svg className="fighter-svg fighter-svg--dead" viewBox="0 0 138 104" fill="none" aria-hidden="true">
        <ellipse cx="70" cy="91" rx="46" ry="6" fill="rgba(0,0,0,0.6)" />
        {/* Splayed black captain cloak */}
        <path d="M40 72C60 66 94 68 118 83C98 89 64 88 38 83Z" fill="#18181b" />
        {/* White shirt torso */}
        <path d="M62 64L88 66L86 84L60 82Z" fill="#e5e7eb" />
        {/* Fallen Gryphon saber */}
        <line x1="88" y1="86" x2="124" y2="82" stroke="#cbd5e1" strokeWidth="2.4" strokeLinecap="round" />
        {/* Red-haired head tilted back */}
        <circle cx="96" cy="68" r="10.5" fill="#e8d0be" />
        <path d="M84 65C86 54 100 52 108 60L110 69L103 66L98 59L89 67Z" fill="#dc2626" />
        {/* X eye */}
        <path d="M90 66L94 70M94 66L90 70" stroke="#0d1410" strokeWidth="1.9" strokeLinecap="round" />
        {/* Zoro's lime katana piercing diagonally through */}
        <line x1="22" y1="30" x2="100" y2="84" stroke="#F0FF3D" strokeWidth="4.6" strokeLinecap="round" />
        <line x1="22" y1="30" x2="100" y2="84" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="72" cy="68" r="10" fill="#ff3b47" opacity="0.34" />
        <path d="M72 58L74.5 65.5L82 68L74.5 70.5L72 78L69.5 70.5L62 68L69.5 65.5Z" fill="#ff3b47" />
      </svg>
    );
  }

  return (
    <svg
      className={`fighter-svg fighter-svg--${state} ${isAttacking ? 'fighter-svg--lunge' : ''} ${isHurt ? 'fighter-svg--hurt' : ''}`}
      viewBox="0 0 132 104"
      fill="none"
      aria-hidden="true"
    >
      <ellipse cx="78" cy="94" rx="28" ry="5" fill="rgba(0,0,0,0.52)" />
      <g transform="translate(132,0) scale(-1,1)">
        {/* Flowing black captain's cloak */}
        <path
          d={isAttacking ? 'M46 43L10 64L16 86L52 72Z' : 'M45 43L20 68L26 88L54 72Z'}
          fill="#18181b"
          stroke="#2f3237"
          strokeWidth="1.2"
        />
        {/* Legs & boots */}
        <line x1="47" y1="68" x2={isAttacking ? '25' : '38'} y2="91" stroke="#3f3f46" strokeWidth="7" strokeLinecap="round" />
        <path d={isAttacking ? 'M18 91H30' : 'M32 91H43'} stroke="#18181b" strokeWidth="5.5" strokeLinecap="round" />
        <line x1="55" y1="68" x2={isAttacking ? '76' : '64'} y2="91" stroke="#52525b" strokeWidth="7" strokeLinecap="round" />
        <path d={isAttacking ? 'M69 91H83' : 'M58 91H70'} stroke="#18181b" strokeWidth="5.5" strokeLinecap="round" />

        {/* Torso — crisp white unbuttoned shirt + red sash */}
        <path
          d={isAttacking ? 'M43 44L61 45L58 70L40 69Z' : 'M42 44L58 44L57 70L41 70Z'}
          fill="#f4f4f5"
        />
        <path d={isAttacking ? 'M40 63L59 64L58 69L40 68Z' : 'M41 63L57 63L57 68L41 68Z'} fill="#b91c1c" />
        {/* High black cloak collar */}
        <path d="M40 44L58 44L55 39L43 39Z" fill="#27272a" />
        {/* Iconic empty left sleeve tucked neatly */}
        <path d="M43 47L36 60L42 61L47 49Z" fill="#e4e4e7" opacity="0.8" />

        {/* Head + windswept crimson-red hair + 3 eye scars */}
        <g transform={isAttacking ? 'translate(5,-1) rotate(8 52 28)' : isHurt ? 'translate(-6,1) rotate(-11 52 28)' : undefined}>
          <circle cx="52" cy="28" r="13" fill="#f3d8c1" />
          {/* Crimson flowing Shanks hair */}
          <path
            d="M36 31C34 18 42 10 53 11C61 12 67 17 68 25L63 22L57 20L49 23L43 29L39 36Z"
            fill="#dc2626"
          />
          {/* Hair highlight */}
          <path d="M43 16C48 13 55 13 60 17" stroke="#f87171" strokeWidth="1.8" strokeLinecap="round" opacity="0.85" />
          {/* Eye + iconic triple diagonal scar */}
          {isHurt ? (
            <path d="M56 26L61 29L56 32" stroke="#0d1410" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          ) : (
            <>
              <path d="M56 28H62" stroke="#0d1410" strokeWidth="2.6" strokeLinecap="round" />
              <path d="M55 23L56 33M58 23L59 33M61 23L62 33" stroke="#7f1d1d" strokeWidth="1.15" strokeLinecap="round" opacity="0.85" />
            </>
          )}
        </g>

        {/* Single right sword arm + curved saber Gryphon (Conqueror's Haki crimson/white glow!) */}
        {isWin ? (
          <g>
            <line x1="56" y1="51" x2="80" y2="55" stroke="#f3d8c1" strokeWidth="5.4" strokeLinecap="round" />
            <line x1="78" y1="55" x2="128" y2="62" stroke="#ff3b47" strokeWidth="4.6" strokeLinecap="round" />
            <line x1="78" y1="55" x2="128" y2="62" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" />
            {/* Gold curved saber guard */}
            <path d="M76 49C81 51 81 59 76 61" stroke="#fbbf24" strokeWidth="3.2" strokeLinecap="round" fill="none" />
          </g>
        ) : isAttacking ? (
          <g>
            <line x1="56" y1="50" x2="77" y2="44" stroke="#f3d8c1" strokeWidth="5.2" strokeLinecap="round" />
            <path d="M75 44Q104 34 125 32" stroke="#ff3b47" strokeWidth="4.6" strokeLinecap="round" fill="none" />
            <path d="M75 44Q104 34 125 32" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" fill="none" />
            <path d="M73 39C79 41 79 48 74 50" stroke="#fbbf24" strokeWidth="3" strokeLinecap="round" fill="none" />
            {/* Conqueror's Haki crimson arc slash */}
            <path className="duel-slash-arc" d="M88 6C112 20 116 48 102 74" stroke="#ff3b47" strokeWidth="5.2" strokeLinecap="round" />
            <path className="duel-slash-arc" d="M94 14C110 26 112 46 102 66" stroke="#18181b" strokeWidth="2.4" strokeLinecap="round" />
          </g>
        ) : (
          <g>
            <line x1="53" y1="51" x2="69" y2="54" stroke="#f3d8c1" strokeWidth="5" strokeLinecap="round" />
            <path d="M67 54Q82 36 98 18" stroke="#ff3b47" strokeWidth="3.8" strokeLinecap="round" fill="none" />
            <path d="M67 54Q82 36 98 18" stroke="#ffffff" strokeWidth="1.2" strokeLinecap="round" fill="none" />
            <path d="M64 49C70 50 72 56 68 59" stroke="#fbbf24" strokeWidth="2.8" strokeLinecap="round" fill="none" />
          </g>
        )}
      </g>
    </svg>
  );
}

export function computeBattleHealth(selfPct, oppPct, timeProgress) {
  const t = clamp(timeProgress, 0, 1);
  const diff = selfPct - oppPct;
  const pressure = clamp(Math.abs(diff) / 14, 0, 1);
  const baseChip = t * 38;
  const extraDamage = (0.2 + 0.8 * pressure) * t * 54;

  let selfHp = 100 - baseChip;
  let oppHp = 100 - baseChip;

  if (diff > 0) {
    oppHp -= extraDamage;
  } else if (diff < 0) {
    selfHp -= extraDamage;
  } else {
    selfHp -= t * 14;
    oppHp -= t * 14;
  }

  return {
    selfHp: Math.round(clamp(selfHp, 6, 100)),
    oppHp: Math.round(clamp(oppHp, 6, 100)),
  };
}

export default function DuelArena({
  opponentId,
  opponentLabel,
  selfHp,
  oppHp,
  selfWpm = null,
  oppWpm = null,
  selfState,
  oppState,
  clashPulseKey = 0,
  outcome = null,
  strikeColor = '#F0FF3D',
}) {
  const finished = outcome !== null;
  const selfBarHp = outcome === 'defeat' ? 0 : clamp(selfHp, 0, 100);
  const oppBarHp = outcome === 'victory' ? 0 : clamp(oppHp, 0, 100);

  return (
    <div className={`glass-card duel-arena ${finished ? `duel-arena--${outcome}` : ''}`}>
      <div className="duel-hud">
        <div className="duel-hp-block">
          <span className="duel-name duel-name--self">
            You <span className="duel-char-tag">Zoro</span>
            {selfWpm !== null && <span className="duel-wpm duel-wpm--self">{selfWpm} WPM</span>}
          </span>
          <div className="duel-hp-track">
            <div className="duel-hp-ghost" style={{ width: `${selfBarHp}%` }} />
            <div
              className={`duel-hp-fill duel-hp-fill--self ${selfBarHp <= 25 ? 'duel-hp-fill--low' : ''}`}
              style={{ width: `${selfBarHp}%` }}
            />
          </div>
        </div>

        <span className="duel-vs" aria-hidden="true">VS</span>

        <div className="duel-hp-block duel-hp-block--right">
          <span className="duel-name duel-name--opp">
            {oppWpm !== null && <span className="duel-wpm duel-wpm--opp">{oppWpm} WPM</span>}
            <span className="duel-char-tag duel-char-tag--opp">Shanks</span> {opponentLabel ?? `Friend ${opponentId}`}
          </span>
          <div className="duel-hp-track duel-hp-track--right">
            <div className="duel-hp-ghost" style={{ width: `${oppBarHp}%` }} />
            <div
              className={`duel-hp-fill duel-hp-fill--shanks ${oppBarHp <= 25 ? 'duel-hp-fill--low' : ''}`}
              style={{ width: `${oppBarHp}%` }}
            />
          </div>
        </div>
      </div>

      <div className="duel-stage">
        <div className="duel-floor" aria-hidden="true" />

        <div
          className={`duel-fighter-slot duel-fighter-slot--left ${selfState === 'finish_win' ? 'duel-fighter-slot--ko-right' : ''}`}
        >
          <ZoroSvg state={selfState} />
        </div>

        {!finished && clashPulseKey > 0 && (
          <span key={clashPulseKey} className="duel-spark-burst" style={{ '--spark': strikeColor }} aria-hidden="true">
            <svg width="52" height="52" viewBox="0 0 46 46" fill="none">
              <path d="M23 2L26 19L44 23L26 27L23 44L20 27L2 23L20 19Z" fill="var(--spark)" />
              <path d="M23 11L25 21L35 23L25 25L23 35L21 25L11 23L21 21Z" fill="#ffffff" />
            </svg>
          </span>
        )}

        <div
          className={`duel-fighter-slot duel-fighter-slot--right ${oppState === 'finish_win' ? 'duel-fighter-slot--ko-left' : ''}`}
        >
          <ShanksSvg state={oppState} />
        </div>

        {outcome === 'victory' && (
          <div className="duel-outcome duel-outcome--victory">VICTORY</div>
        )}
        {outcome === 'defeat' && (
          <div className="duel-outcome duel-outcome--defeat">YOU&apos;RE DEAD</div>
        )}
        {outcome === 'draw' && (
          <div className="duel-outcome duel-outcome--draw">DRAW</div>
        )}
      </div>
    </div>
  );
}
