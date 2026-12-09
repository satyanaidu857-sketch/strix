import { useEffect, useState } from 'react';

const KEY = 'strix:intro';

/**
 * Short one-per-session ignition overlay. It never blocks input and removes
 * itself after the animation, so the workspace feels like it powers on.
 */
export default function Intro() {
  const [show, setShow] = useState(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    try {
      return sessionStorage.getItem(KEY) !== '1';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (!show) return;
    try {
      sessionStorage.setItem(KEY, '1');
    } catch {
      /* private mode: still show once for this mount */
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => setShow(false), reduced ? 120 : 1450);
    return () => window.clearTimeout(timer);
  }, [show]);

  if (!show) return null;

  return (
    <div className="intro" aria-hidden="true">
      <div className="intro-core">
        <span className="intro-ring r1" />
        <span className="intro-ring r2" />
        <span className="intro-ring r3" />
        <img className="intro-logo" src="/strix-logo.png" alt="" draggable={false} />
        <span className="intro-word">STRIX</span>
        <span className="intro-sub">Local knowledge workspace</span>
      </div>
    </div>
  );
}
