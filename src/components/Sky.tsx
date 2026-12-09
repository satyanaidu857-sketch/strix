import { useEffect, useRef } from 'react';

type Theme = 'dark' | 'light';

type Star = {
  x: number;
  y: number;
  r: number;
  base: number;
  amp: number;
  speed: number;
  phase: number;
  depth: number;
  tint: string;
  hero: boolean;
};

type Streak = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  len: number;
};

const TINTS = ['#EDEEFF', '#C9CCF0', '#B4AAFF', '#9BE7F2'];
const LIGHT_TINTS: Record<string, string> = {
  '#EDEEFF': '#545879',
  '#C9CCF0': '#6B6FA8',
  '#B4AAFF': '#6A5BE8',
  '#9BE7F2': '#2C93A8',
};

const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);

/** Small deterministic PRNG so the star field is stable across re-renders. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pre-rendered radial sprite so glow stars cost one drawImage each. */
function glowSprite(color: string) {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  const half = size / 2;
  const grad = g.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, color + 'ff');
  grad.addColorStop(0.1, color + 'aa');
  grad.addColorStop(0.36, color + '22');
  grad.addColorStop(1, color + '00');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return canvas;
}

/**
 * Layered cosmic backdrop: drifting aurora bands, a parallax star field with
 * twinkle + depth, occasional shooting stars, grain and vignette.
 * Rendering is canvas-based so hundreds of stars stay smooth.
 */
export default function Sky({ theme = 'dark' }: { theme?: Theme }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const themeRef = useRef<Theme>(theme);
  themeRef.current = theme;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const sprites = new Map<string, HTMLCanvasElement>();
    const sprite = (color: string) => {
      let cached = sprites.get(color);
      if (!cached) {
        cached = glowSprite(color);
        sprites.set(color, cached);
      }
      return cached;
    };

    let width = window.innerWidth;
    let height = window.innerHeight;
    let stars: Star[] = [];
    let streaks: Streak[] = [];
    let raf = 0;
    let last = 0;
    let start = performance.now();
    let nextStreak = start + 2400;
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

    const build = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.max(90, Math.min(340, Math.round((width * height) / 7600)));
      const rand = mulberry32((Math.round(width) * 73856093) ^ (Math.round(height) * 19349663));
      stars = Array.from({ length: count }, () => {
        const depth = 0.2 + rand() * 0.8;
        const hero = rand() > 0.962;
        return {
          x: rand(),
          y: rand(),
          r: hero ? 1.4 + rand() * 1.1 : 0.35 + rand() * 1.1 * (0.55 + depth * 0.7),
          base: 0.22 + rand() * 0.58,
          amp: 0.08 + rand() * 0.42,
          speed: 0.35 + rand() * 1.5,
          phase: rand() * Math.PI * 2,
          depth,
          tint: TINTS[Math.floor(rand() * TINTS.length)] ?? '#EDEEFF',
          hero,
        };
      }).sort((a, b) => a.depth - b.depth);
      streaks = [];
    };

    const spawnStreak = (now: number) => {
      const angle = (Math.PI / 180) * (16 + Math.random() * 16);
      const speed = 620 + Math.random() * 440;
      streaks.push({
        x: Math.random() > 0.4 ? -80 : width * (0.25 + Math.random() * 0.6),
        y: height * (0.04 + Math.random() * 0.42),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        age: 0,
        life: 0.9 + Math.random() * 0.7,
        len: 90 + Math.random() * 120,
      });
      nextStreak = now + 4600 + Math.random() * 7200;
    };

    const render = (now: number, dt: number, animate: boolean) => {
      const time = (now - start) / 1000;
      const dark = themeRef.current !== 'light';

      pointer.x += (pointer.tx - pointer.x) * 0.045;
      pointer.y += (pointer.ty - pointer.y) * 0.045;

      ctx.clearRect(0, 0, width, height);

      for (const s of stars) {
        const px = s.x * width + pointer.x * 22 * s.depth;
        const py = s.y * height + pointer.y * 16 * s.depth;
        const twinkle = s.base + Math.sin(time * s.speed + s.phase) * s.amp;
        const alpha = clamp01(twinkle);
        if (alpha < 0.03) continue;
        ctx.globalAlpha = dark ? alpha : alpha * 0.5;
        const tint = dark ? s.tint : LIGHT_TINTS[s.tint] ?? '#6B6FA8';
        if (s.hero && dark) {
          const size = s.r * 16;
          ctx.drawImage(sprite(s.tint), px - size / 2, py - size / 2, size, size);
          ctx.fillStyle = tint;
          ctx.beginPath();
          ctx.arc(px, py, s.r * 0.75, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = tint;
          ctx.beginPath();
          ctx.arc(px, py, s.hero ? s.r * 1.1 : s.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      if (!animate) return;

      if (now > nextStreak) spawnStreak(now);

      for (const st of streaks) {
        st.age += dt;
        st.x += st.vx * dt;
        st.y += st.vy * dt;
      }
      streaks = streaks.filter((st) => st.age < st.life);

      for (const st of streaks) {
        const progress = clamp01(st.age / st.life);
        const fade = Math.sin(Math.PI * progress);
        const mag = Math.hypot(st.vx, st.vy) || 1;
        const tailX = st.x - (st.vx / mag) * st.len;
        const tailY = st.y - (st.vy / mag) * st.len;
        const grad = ctx.createLinearGradient(tailX, tailY, st.x, st.y);
        grad.addColorStop(0, 'rgba(180,170,255,0)');
        grad.addColorStop(0.62, `rgba(200,220,255,${0.42 * fade})`);
        grad.addColorStop(1, `rgba(255,255,255,${0.92 * fade})`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(st.x, st.y);
        ctx.stroke();
        ctx.globalAlpha = fade;
        ctx.fillStyle = '#EDEEFF';
        ctx.beginPath();
        ctx.arc(st.x, st.y, 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(64, now - last || 16) / 1000;
      last = now;
      render(now, dt, true);
    };

    const paint = () => {
      render(start + 650, 0, false);
    };

    const onMove = (e: PointerEvent) => {
      pointer.tx = (e.clientX / Math.max(1, width) - 0.5) * 2;
      pointer.ty = (e.clientY / Math.max(1, height) - 0.5) * 2;
    };

    const onResize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      build();
      if (reduced) paint();
    };

    const onVisibility = () => {
      if (reduced) return;
      if (document.hidden) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else if (!raf) {
        last = performance.now();
        raf = requestAnimationFrame(loop);
      }
    };

    build();
    window.addEventListener('resize', onResize);
    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);

    if (reduced) {
      paint();
    } else {
      last = performance.now();
      raf = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return (
    <div className="sky" aria-hidden="true">
      <div className="sky-band band-a" />
      <div className="sky-band band-b" />
      <div className="aurora violet" />
      <div className="aurora teal" />
      <div className="aurora pink" />
      <div className="sky-bloom" />
      <canvas ref={canvasRef} className="sky-canvas" />
      <div className="sky-grain" />
      <div className="sky-vignette" />
    </div>
  );
}
