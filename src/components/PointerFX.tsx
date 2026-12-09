import { useEffect, useRef } from 'react';
import { motionEnabled, onMotionChange } from '../lib/motion';

type Mote = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  tint: string;
};

const TINTS = ['#FFB547', '#B4AAFF', '#00E0F0', '#FF5FA8'];

/**
 * Pointer FX layer: a cursor comet, a spark trail, click shockwaves and
 * per-panel spotlight coordinates. Everything is driven by RAF and direct
 * CSS-variable / canvas writes, so pointer movement never re-renders React.
 */
export default function PointerFX() {
  const glowRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const layerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const glow = glowRef.current;
    const canvas = canvasRef.current;
    const layer = layerRef.current;
    if (!canvas || !layer) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const target = { x: width * 0.5, y: height * 0.32 };
    const current = { x: target.x, y: target.y };
    let lastX = target.x;
    let lastY = target.y;
    let visible = false;
    let active = false;
    let raf = 0;
    let last = 0;
    let tintIndex = 0;
    const motes: Mote[] = [];

    const paintPanels = () => {
      for (const el of document.querySelectorAll<HTMLElement>('.panel, .topbar, .statusbar')) {
        const rect = el.getBoundingClientRect();
        el.style.setProperty('--px', `${(current.x - rect.left).toFixed(1)}px`);
        el.style.setProperty('--py', `${(current.y - rect.top).toFixed(1)}px`);
      }
    };

    const spawn = (x: number, y: number, burst = false) => {
      const tint = burst ? TINTS[tintIndex++ % TINTS.length] ?? '#FFB547' : TINTS[(tintIndex >> 2) % TINTS.length] ?? '#B4AAFF';
      const count = burst ? 12 : 1;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = burst ? 60 + Math.random() * 220 : 6 + Math.random() * 26;
        motes.push({
          x,
          y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v - (burst ? 40 : 6),
          age: 0,
          life: burst ? 0.45 + Math.random() * 0.4 : 0.5 + Math.random() * 0.55,
          size: burst ? 1.2 + Math.random() * 2 : 0.7 + Math.random() * 1.4,
          tint,
        });
      }
      if (motes.length > 240) motes.splice(0, motes.length - 240);
    };

    const draw = (dt: number) => {
      const dark = document.documentElement.getAttribute('data-theme') !== 'light';
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
      for (const m of motes) {
        m.age += dt;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.vx *= 1 - dt * 1.6;
        m.vy = m.vy * (1 - dt * 1.6) + 26 * dt;
        const alpha = Math.max(0, 1 - m.age / m.life);
        if (alpha <= 0) continue;
        ctx.globalAlpha = alpha * (dark ? 0.95 : 0.45);
        ctx.fillStyle = m.tint;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.size * (0.35 + alpha * 0.9), 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = motes.length - 1; i >= 0; i--) if (motes[i].age >= motes[i].life) motes.splice(i, 1);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(64, now - last || 16) / 1000;
      last = now;
      const dx = target.x - current.x;
      const dy = target.y - current.y;
      if (Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1) {
        current.x += dx * 0.16;
        current.y += dy * 0.16;
        if (glow) {
          glow.style.transform = `translate3d(${current.x.toFixed(1)}px, ${current.y.toFixed(1)}px, 0)`;
          if (!visible) {
            glow.style.opacity = '0.9';
            visible = true;
          }
        }
        paintPanels();
      }
      draw(dt);
    };

    const start = () => {
      if (active) return;
      active = true;
      last = performance.now();
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      active = false;
      cancelAnimationFrame(raf);
      raf = 0;
      motes.length = 0;
      ctx.clearRect(0, 0, width, height);
      if (glow) glow.style.opacity = '0';
      visible = false;
    };

    const onMove = (e: PointerEvent) => {
      target.x = e.clientX;
      target.y = e.clientY;
      const dist = Math.hypot(e.clientX - lastX, e.clientY - lastY);
      if (dist > 7) {
        spawn(e.clientX + (Math.random() - 0.5) * 5, e.clientY + (Math.random() - 0.5) * 5);
        lastX = e.clientX;
        lastY = e.clientY;
      }
      if (!glow) return;
      if (!visible) {
        current.x = target.x;
        current.y = target.y;
      }
      glow.style.transform = `translate3d(${target.x.toFixed(1)}px, ${target.y.toFixed(1)}px, 0)`;
      glow.style.opacity = '0.9';
      visible = true;
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const ring = document.createElement('span');
      ring.className = 'click-ring';
      ring.style.left = `${e.clientX}px`;
      ring.style.top = `${e.clientY}px`;
      layer.appendChild(ring);
      window.setTimeout(() => ring.remove(), 700);
      spawn(e.clientX, e.clientY, true);
      window.dispatchEvent(new CustomEvent('strix:click', { detail: { x: e.clientX, y: e.clientY } }));
    };

    const onLeave = () => {
      if (glow) glow.style.opacity = '0';
      visible = false;
    };
    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else if (!raf && active) {
        last = performance.now();
        raf = requestAnimationFrame(loop);
      }
    };

    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    document.addEventListener('visibilitychange', onVisibility);

    const offMotion = onMotionChange(() => {
      if (motionEnabled()) start();
      else stop();
    });

    if (motionEnabled()) start();

    return () => {
      cancelAnimationFrame(raf);
      offMotion();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      document.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return (
    <>
      <div ref={glowRef} className="cursor-glow" aria-hidden="true" />
      <div ref={layerRef} className="pointer-fx" aria-hidden="true">
        <canvas ref={canvasRef} className="pointer-canvas" />
      </div>
    </>
  );
}
