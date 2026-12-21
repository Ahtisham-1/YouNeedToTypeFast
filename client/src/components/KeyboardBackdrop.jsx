import { useEffect, useRef } from 'react';

// Shared mouse-reactive floating keyboard backdrop across Hero, Race, and Results
export default function KeyboardBackdrop({ variant = 'hero' }) {
  const motionRef = useRef(null);
  const targetRef = useRef({ x: 0, y: 0 });
  const currentRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const onMove = (e) => {
      const nx = (e.clientX / window.innerWidth - 0.5) * 2;
      const ny = (e.clientY / window.innerHeight - 0.5) * 2;
      targetRef.current.x = Math.max(-1, Math.min(1, nx));
      targetRef.current.y = Math.max(-1, Math.min(1, ny));
    };

    const onLeave = () => {
      targetRef.current.x = 0;
      targetRef.current.y = 0;
    };

    let rafId = 0;
    const animate = () => {
      const t = targetRef.current;
      const c = currentRef.current;
      c.x += (t.x - c.x) * 0.08;
      c.y += (t.y - c.y) * 0.08;

      if (motionRef.current) {
        motionRef.current.style.transform = `perspective(1200px) translate3d(${(c.x * -14).toFixed(2)}px, ${(c.y * -10).toFixed(2)}px, 0) rotateX(${(c.y * 3).toFixed(2)}deg) rotateY(${(c.x * -4).toFixed(2)}deg)`;
      }
      rafId = window.requestAnimationFrame(animate);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  const isArena = variant === 'arena';

  return (
    <div className="hero-media" aria-hidden="true">
      <div ref={motionRef} className={isArena ? 'hero-media__motion hero-media__motion--arena' : 'hero-media__motion'}>
        <img src="/keyboard-hero.png" alt="" className={isArena ? 'hero-media__img hero-media__img--arena' : 'hero-media__img'} />
      </div>
      <div className={isArena ? 'hero-media__tint hero-media__tint--arena' : 'hero-media__tint'} />
      <div className="hero-media__vignette" />
    </div>
  );
}
