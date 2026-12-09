import { useEffect, useMemo, useState } from 'react';
import { fx, motionEnabled } from '../lib/motion';

const KEY = 'strix:intro';
const FINAL = 'STRIX';
const GLYPHS = 'ABCDEFGHJKLMNPQRSTUVWXYZ#$%&*+-<>[]{}=/\\';

/**
 * Short ignition overlay. It plays once per session, never blocks input, and is
 * skipped under reduced motion. Replaying dispatches `strix:replay-intro`.
 */
export default function Intro({ auto = true }: { auto?: boolean }) {
  const [show, setShow] = useState(false);
  const [runId, setRunId] = useState(0);
  const [word, setWord] = useState(FINAL);

  useEffect(() => {
    let first = true;
    let allowed = auto;
    try {
      first = sessionStorage.getItem(KEY) !== '1';
      const stored = JSON.parse(localStorage.getItem('strix-settings.json') || '{}');
      if (stored && stored.showIntro === false) allowed = false;
    } catch {
      first = true;
    }
    if (first && allowed && motionEnabled()) {
      try {
        sessionStorage.setItem(KEY, '1');
      } catch {
        /* private mode: still show once for this mount */
      }
      setShow(true);
    }

    const replay = () => {
      if (!motionEnabled()) return;
      setRunId((v) => v + 1);
      setWord(FINAL);
      setShow(true);
    };
    window.addEventListener('strix:replay-intro', replay);
    return () => window.removeEventListener('strix:replay-intro', replay);
  }, []);

  useEffect(() => {
    if (!show) return;
    fx('warp', { strength: 1 });
    let i = 0;
    setWord(FINAL.split('').map(() => GLYPHS[Math.floor(Math.random() * GLYPHS.length)]).join(''));
    const scramble = window.setInterval(() => {
      i += 1;
      const settled = Math.floor(i / 1.7);
      setWord(
        FINAL.split('')
          .map((c, idx) => (idx < settled ? c : GLYPHS[Math.floor(Math.random() * GLYPHS.length)]))
          .join(''),
      );
      if (settled >= FINAL.length) window.clearInterval(scramble);
    }, 52);
    const timer = window.setTimeout(() => setShow(false), 1700);
    return () => {
      window.clearInterval(scramble);
      window.clearTimeout(timer);
    };
  }, [show, runId]);

  const motes = useMemo(
    () =>
      Array.from({ length: 24 }, (_, i) => ({
        angle: (i * 137.5) % 360,
        radius: 96 + ((i * 47) % 210),
        delay: (i % 8) * 0.07,
        size: 1 + ((i * 13) % 9) / 6,
      })),
    [],
  );

  if (!show) return null;

  return (
    <div className="intro" key={runId} aria-hidden="true">
      <div className="intro-motes">
        {motes.map((m, i) => (
          <span
            key={i}
            className="intro-mote"
            style={{
              transform: `rotate(${m.angle}deg) translateX(${m.radius}px)`,
              animationDelay: `${m.delay}s`,
              width: `${m.size}px`,
              height: `${m.size}px`,
            }}
          />
        ))}
      </div>
      <div className="intro-core">
        <span className="intro-rays" />
        <span className="intro-ring r1" />
        <span className="intro-ring r2" />
        <span className="intro-ring r3" />
        <img className="intro-logo" src="/strix-logo.png" alt="" draggable={false} />
        <span className="intro-word">{word}</span>
        <span className="intro-sub">Local knowledge workspace</span>
        <span className="intro-line">
          <span className="intro-line-fill" />
        </span>
      </div>
    </div>
  );
}
