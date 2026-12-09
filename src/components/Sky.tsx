import { useEffect, useRef } from 'react';
import { onMotionChange } from '../lib/motion';

type Theme = 'dark' | 'light' | 'oled';
type Density = 'off' | 'subtle' | 'normal' | 'dense';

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
  bokeh: boolean;
  dx: number;
  dy: number;
};

type Streak = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  len: number;
  width: number;
};

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  tint: string;
};

type Nebula = {
  key: 'violet' | 'teal' | 'pink' | 'gold';
  x: number;
  y: number;
  scale: number;
  drift: number;
  phase: number;
  alpha: number;
};

const TINTS = ['#EDEEFF', '#C9CCF0', '#B4AAFF', '#9BE7F2'];
const LIGHT_TINTS: Record<string, string> = {
  '#EDEEFF': '#545879',
  '#C9CCF0': '#6B6FA8',
  '#B4AAFF': '#6A5BE8',
  '#9BE7F2': '#2C93A8',
};

const NEBULA_DARK: Record<Nebula['key'], string> = {
  violet: '#5B49E0',
  teal: '#00C2D1',
  pink: '#FF5FA8',
  gold: '#FFB547',
};
const NEBULA_LIGHT: Record<Nebula['key'], string> = {
  violet: '#8B7CFF',
  teal: '#5BC8D6',
  pink: '#FF8FBF',
  gold: '#E8A33A',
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

/** Pre-rendered radial sprite so glow stars/nebula cost one drawImage each. */
function glowSprite(color: string, stops: Array<[number, number]> = [[0, 1], [0.1, 0.66], [0.36, 0.13], [1, 0]]) {
  const size = 192;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  const half = size / 2;
  const grad = g.createRadialGradient(half, half, 0, half, half, half);
  for (const [offset, alpha] of stops) grad.addColorStop(offset, color + Math.round(alpha * 255).toString(16).padStart(2, '0'));
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return canvas;
}

/**
 * Atmosphere engine: nebula clouds, a three-depth parallax star field with
 * twinkle + bokeh, occasional shooting stars, click bursts, a warp burst used
 * by the intro, and a soft pulse that reacts to typing and saving.
 * Everything is canvas + RAF; a reduced-motion preference paints one frame.
 */
export default function Sky({ theme = 'dark', density = 'normal' }: { theme?: Theme; density?: Density }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const themeRef = useRef<Theme>(theme);
  themeRef.current = theme;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const densityFactor = density === 'off' ? 0 : density === 'subtle' ? 0.5 : density === 'dense' ? 1.8 : 1;

    const sprites = new Map<string, HTMLCanvasElement>();
    const sprite = (color: string) => {
      const key = 'star:' + color;
      let hit = sprites.get(key);
      if (!hit) {
        hit = glowSprite(color);
        sprites.set(key, hit);
      }
      return hit;
    };
    const cloud = (color: string) => {
      const key = 'cloud:' + color;
      let hit = sprites.get(key);
      if (!hit) {
        hit = glowSprite(color, [[0, 0.9], [0.28, 0.34], [0.66, 0.08], [1, 0]]);
        sprites.set(key, hit);
      }
      return hit;
    };

    let width = window.innerWidth;
    let height = window.innerHeight;
    let stars: Star[] = [];
    let nebulae: Nebula[] = [];
    let streaks: Streak[] = [];
    let sparks: Spark[] = [];
    let raf = 0;
    let last = 0;
    let start = performance.now();
    let nextStreak = start + 2600;
    let warp = 0;
    let pulse = 0;
    let active = false;
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

    const build = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = densityFactor === 0 ? 0 : Math.max(60, Math.min(520, Math.round(((width * height) / 8200) * densityFactor)));
      const rand = mulberry32((Math.round(width) * 73856093) ^ (Math.round(height) * 19349663));
      stars = Array.from({ length: count }, () => {
        const depth = 0.18 + rand() * 0.82;
        const hero = rand() > 0.965;
        return {
          x: rand(),
          y: rand(),
          r: hero ? 1.3 + rand() * 1.2 : 0.32 + rand() * 1.05 * (0.5 + depth * 0.8),
          base: 0.2 + rand() * 0.58,
          amp: 0.08 + rand() * 0.4,
          speed: 0.3 + rand() * 1.6,
          phase: rand() * Math.PI * 2,
          depth,
          tint: TINTS[Math.floor(rand() * TINTS.length)] ?? '#EDEEFF',
          hero,
          bokeh: depth > 0.86 && !hero && rand() > 0.55,
          dx: (rand() - 0.5) * 0.0035 * (0.3 + depth),
          dy: (rand() - 0.5) * 0.0026 * (0.3 + depth),
        };
      }).sort((a, b) => a.depth - b.depth);

      nebulae = [
        { key: 'violet', x: 0.16, y: 0.14, scale: 0.9, drift: 0.05, phase: 0, alpha: 0.5 },
        { key: 'teal', x: 0.86, y: 0.22, scale: 0.62, drift: 0.07, phase: 2.1, alpha: 0.32 },
        { key: 'pink', x: 0.55, y: 0.98, scale: 0.78, drift: 0.045, phase: 4.2, alpha: 0.3 },
        { key: 'gold', x: 0.72, y: 0.62, scale: 0.38, drift: 0.09, phase: 1.1, alpha: 0.16 },
        { key: 'violet', x: 0.34, y: 0.78, scale: 0.5, drift: 0.06, phase: 5.4, alpha: 0.22 },
      ];
      streaks = [];
      sparks = [];
    };

    const spawnStreak = (now: number, burst = false) => {
      const angle = (Math.PI / 180) * (14 + Math.random() * 20);
      const speed = 560 + Math.random() * (burst ? 780 : 420);
      const fromTop = Math.random() > 0.45;
      streaks.push({
        x: fromTop ? -80 : width * (0.2 + Math.random() * 0.7),
        y: height * (0.03 + Math.random() * (burst ? 0.55 : 0.4)),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        age: 0,
        life: 0.8 + Math.random() * 0.8,
        len: 90 + Math.random() * (burst ? 220 : 130),
        width: burst ? 2.4 : 1.5,
      });
      nextStreak = now + (burst ? 900 : 5200 + Math.random() * 7600);
    };

    const spawnBurst = (x: number, y: number, tint = '#FFE7BE', strength = 1) => {
      const n = Math.round(22 * strength);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = 40 + Math.random() * 240 * strength;
        sparks.push({
          x,
          y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v - 30,
          age: 0,
          life: 0.5 + Math.random() * 0.8,
          size: 0.8 + Math.random() * 1.8,
          tint: Math.random() > 0.5 ? tint : '#B4AAFF',
        });
      }
      if (sparks.length > 420) sparks = sparks.slice(sparks.length - 420);
    };

    const render = (now: number, dt: number, animate: boolean) => {
      const t = (now - start) / 1000;
      const dark = themeRef.current !== 'light';

      pointer.x += (pointer.tx - pointer.x) * 0.05;
      pointer.y += (pointer.ty - pointer.y) * 0.05;
      if (animate) {
        warp = Math.max(0, warp - dt * 1.15);
        pulse = Math.max(0, pulse - dt * 1.35);
      }
      const wf = 1 + warp * warp * 0.75;
      const cx = width * 0.5 + pointer.x * 30;
      const cy = height * 0.42 + pointer.y * 24;

      ctx.clearRect(0, 0, width, height);

      // Nebula clouds.
      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
      for (const n of nebulae) {
        const nx = n.x * width + Math.sin(t * n.drift + n.phase) * width * 0.06 + pointer.x * 14;
        const ny = n.y * height + Math.cos(t * n.drift * 0.8 + n.phase) * height * 0.07 + pointer.y * 11;
        const size = n.scale * Math.max(width, height) * 1.35;
        const nebulaAlpha = densityFactor === 0 ? 0.4 : densityFactor === 0.5 ? 0.72 : 1;
        ctx.globalAlpha = (dark ? n.alpha : n.alpha * 0.42) * nebulaAlpha * (1 + pulse * 0.4 + warp * 0.5);
        ctx.drawImage(cloud(dark ? NEBULA_DARK[n.key] : NEBULA_LIGHT[n.key]), nx - size / 2, ny - size / 2, size, size);
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;

      // Stars.
      for (const s of stars) {
        if (animate) {
          s.x += s.dx * dt;
          s.y += s.dy * dt;
          if (s.x < -0.02) s.x += 1.04;
          if (s.x > 1.02) s.x -= 1.04;
          if (s.y < -0.02) s.y += 1.04;
          if (s.y > 1.02) s.y -= 1.04;
        }
        const bx = s.x * width + pointer.x * 26 * s.depth;
        const by = s.y * height + pointer.y * 18 * s.depth;
        const px = cx + (bx - cx) * wf;
        const py = cy + (by - cy) * wf;
        const twinkle = s.base + Math.sin(t * s.speed + s.phase) * s.amp;
        const alpha = clamp01(twinkle * (1 + pulse * 0.55 + warp * 0.9));
        if (alpha < 0.03 || px < -20 || px > width + 20 || py < -20 || py > height + 20) continue;
        ctx.globalAlpha = dark ? alpha : alpha * 0.5;
        const tint = dark ? s.tint : LIGHT_TINTS[s.tint] ?? '#6B6FA8';
        if (s.hero) {
          const size = s.r * 18;
          ctx.drawImage(sprite(s.tint), px - size / 2, py - size / 2, size, size);
          ctx.fillStyle = tint;
          ctx.beginPath();
          ctx.arc(px, py, s.r * 0.8, 0, Math.PI * 2);
          ctx.fill();
        } else if (s.bokeh) {
          const size = s.r * 11;
          ctx.globalAlpha = (dark ? alpha : alpha * 0.4) * 0.55;
          ctx.drawImage(sprite(s.tint), px - size / 2, py - size / 2, size, size);
          ctx.globalAlpha = dark ? alpha * 0.5 : alpha * 0.3;
          ctx.fillStyle = tint;
          ctx.beginPath();
          ctx.arc(px, py, s.r * 0.55, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = tint;
          ctx.beginPath();
          ctx.arc(px, py, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      if (!animate) return;

      // Warp: radial speed lines + bloom.
      if (warp > 0.02) {
        ctx.globalCompositeOperation = 'lighter';
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(width, height) * 0.7);
        grad.addColorStop(0, `rgba(180,170,255,${0.18 * warp})`);
        grad.addColorStop(0.5, `rgba(0,194,209,${0.06 * warp})`);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
        const rays = 46;
        for (let i = 0; i < rays; i++) {
          const a = (i / rays) * Math.PI * 2 + t * 0.2;
          const inner = 40 + ((i * 37) % 120) + warp * 120;
          const outer = inner + 80 + warp * 260;
          const gradRay = ctx.createLinearGradient(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner, cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
          gradRay.addColorStop(0, 'rgba(180,170,255,0)');
          gradRay.addColorStop(0.6, `rgba(200,220,255,${0.28 * warp})`);
          gradRay.addColorStop(1, 'rgba(180,170,255,0)');
          ctx.strokeStyle = gradRay;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
          ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
          ctx.stroke();
        }
        ctx.globalCompositeOperation = 'source-over';
      }

      if (now > nextStreak) spawnStreak(now);
      for (const st of streaks) {
        st.age += dt;
        st.x += st.vx * dt;
        st.y += st.vy * dt;
      }
      streaks = streaks.filter((st) => st.age < st.life && st.x < width + 240 && st.y < height + 240);

      for (const st of streaks) {
        const progress = clamp01(st.age / st.life);
        const fade = Math.sin(Math.PI * progress);
        const mag = Math.hypot(st.vx, st.vy) || 1;
        const tailX = st.x - (st.vx / mag) * st.len;
        const tailY = st.y - (st.vy / mag) * st.len;
        const grad = ctx.createLinearGradient(tailX, tailY, st.x, st.y);
        grad.addColorStop(0, 'rgba(180,170,255,0)');
        grad.addColorStop(0.62, `rgba(200,220,255,${0.44 * fade})`);
        grad.addColorStop(1, `rgba(255,255,255,${0.94 * fade})`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = st.width;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(st.x, st.y);
        ctx.stroke();
        ctx.globalAlpha = fade;
        ctx.fillStyle = '#EDEEFF';
        ctx.beginPath();
        ctx.arc(st.x, st.y, 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      ctx.globalCompositeOperation = 'lighter';
      for (const s of sparks) {
        s.age += dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vx *= 1 - dt * 0.9;
        s.vy = s.vy * (1 - dt * 0.9) + 70 * dt;
        const alpha = clamp01(1 - s.age / s.life);
        if (alpha <= 0) continue;
        ctx.globalAlpha = alpha * (dark ? 0.9 : 0.55);
        ctx.fillStyle = s.tint;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * (0.4 + alpha * 0.8), 0, Math.PI * 2);
        ctx.fill();
      }
      sparks = sparks.filter((s) => s.age < s.life);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(64, now - last || 16) / 1000;
      last = now;
      render(now, dt, true);
    };

    const paintStatic = () => render(start + 650, 0, false);

    const startLoop = () => {
      if (active) return;
      active = true;
      last = performance.now();
      raf = requestAnimationFrame(loop);
    };
    const stopLoop = () => {
      active = false;
      cancelAnimationFrame(raf);
      raf = 0;
      sparks = [];
      streaks = [];
      warp = 0;
      pulse = 0;
      paintStatic();
    };

    const onMove = (e: PointerEvent) => {
      pointer.tx = (e.clientX / Math.max(1, width) - 0.5) * 2;
      pointer.ty = (e.clientY / Math.max(1, height) - 0.5) * 2;
    };

    const onResize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      build();
      if (!active) paintStatic();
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

    const onBurst = (e: Event) => {
      const d = (e as CustomEvent<{ x?: number; y?: number; tint?: string; strength?: number }>).detail || {};
      spawnBurst(d.x ?? width / 2, d.y ?? height * 0.4, d.tint, d.strength ?? 1);
      pulse = Math.max(pulse, 0.55);
      if (!raf && active) {
        last = performance.now();
        raf = requestAnimationFrame(loop);
      }
    };
    const onWarp = (e: Event) => {
      const d = (e as CustomEvent<{ strength?: number }>).detail || {};
      warp = Math.max(warp, d.strength ?? 1);
      pulse = Math.max(pulse, 0.7);
      for (let i = 0; i < 3; i++) spawnStreak(performance.now(), true);
      if (!raf && active) {
        last = performance.now();
        raf = requestAnimationFrame(loop);
      }
    };
    const onPulse = () => {
      pulse = Math.max(pulse, 0.5);
    };
    const onTyping = () => {
      pulse = Math.max(pulse, 0.28);
    };

    build();
    window.addEventListener('resize', onResize);
    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('strix:burst', onBurst);
    window.addEventListener('strix:warp', onWarp);
    window.addEventListener('strix:pulse', onPulse);
    window.addEventListener('strix:typing', onTyping);

    const stopMotion = onMotionChange((motion) => {
      if (motion === 'reduced') {
        stopLoop();
      } else {
        startLoop();
      }
    });

    if (document.documentElement.dataset.motion === 'reduced') {
      paintStatic();
    } else {
      startLoop();
    }

    return () => {
      cancelAnimationFrame(raf);
      stopMotion();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('strix:burst', onBurst);
      window.removeEventListener('strix:warp', onWarp);
      window.removeEventListener('strix:pulse', onPulse);
      window.removeEventListener('strix:typing', onTyping);
    };
  }, [density]);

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
