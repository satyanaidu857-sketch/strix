import { useEffect, useRef } from 'react';

/**
 * Pointer FX layer: a soft cursor comet plus per-panel spotlight coordinates.
 * All updates happen inside a RAF loop and write CSS variables directly, so
 * moving the pointer never re-renders React.
 */
export default function PointerFX() {
  const glowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (reduced || !fine) return;

    const glow = glowRef.current;
    const target = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.3 };
    const current = { ...target };
    let raf = 0;
    let visible = false;

    const apply = () => {
      const root = document.documentElement;
      root.style.setProperty('--mx', `${current.x.toFixed(1)}px`);
      root.style.setProperty('--my', `${current.y.toFixed(1)}px`);
      if (glow) {
        glow.style.transform = `translate3d(${current.x.toFixed(1)}px, ${current.y.toFixed(1)}px, 0)`;
        if (!visible) {
          glow.style.opacity = '0.9';
          visible = true;
        }
      }
      for (const el of document.querySelectorAll<HTMLElement>('.panel, .topbar, .statusbar')) {
        const rect = el.getBoundingClientRect();
        el.style.setProperty('--px', `${(current.x - rect.left).toFixed(1)}px`);
        el.style.setProperty('--py', `${(current.y - rect.top).toFixed(1)}px`);
      }
    };

    const loop = () => {
      raf = requestAnimationFrame(loop);
      const dx = target.x - current.x;
      const dy = target.y - current.y;
      if (Math.abs(dx) < 0.15 && Math.abs(dy) < 0.15) return;
      current.x += dx * 0.16;
      current.y += dy * 0.16;
      apply();
    };

    const onMove = (e: PointerEvent) => {
      target.x = e.clientX;
      target.y = e.clientY;
    };
    const onEnter = () => {
      current.x = target.x;
      current.y = target.y;
      apply();
    };
    const onLeave = () => {
      visible = false;
      if (glow) glow.style.opacity = '0';
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerenter', onEnter);
    document.addEventListener('pointerleave', onLeave);
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerenter', onEnter);
      document.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  return <div ref={glowRef} className="cursor-glow" aria-hidden="true" />;
}
