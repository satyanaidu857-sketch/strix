export type MotionPref = 'system' | 'full' | 'reduced';
export type ResolvedMotion = 'full' | 'reduced';

const EVENT = 'strix:motion';

/** The OS/browser preference, independent of the in-app override. */
export function systemReduced(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** Resolve a stored preference into the motion level the UI should use. */
export function resolveMotion(pref: MotionPref | undefined): ResolvedMotion {
  if (pref === 'full') return 'full';
  if (pref === 'reduced') return 'reduced';
  return systemReduced() ? 'reduced' : 'full';
}

/**
 * Write the resolved motion level to `<html data-motion>` and notify listeners.
 * All CSS ambient animation is gated on this attribute, so an in-app override
 * can turn motion on even when the OS asks for reduced motion (and vice versa).
 */
export function applyMotion(pref: MotionPref | undefined): ResolvedMotion {
  const resolved = resolveMotion(pref);
  const root = document.documentElement;
  if (root.dataset.motion !== resolved) {
    root.dataset.motion = resolved;
    window.dispatchEvent(new CustomEvent<ResolvedMotion>(EVENT, { detail: resolved }));
  }
  return resolved;
}

/** True when decorative motion is currently allowed. */
export function motionEnabled(): boolean {
  return document.documentElement.dataset.motion !== 'reduced';
}

export function onMotionChange(cb: (motion: ResolvedMotion) => void): () => void {
  const handler = (e: Event) => cb((e as CustomEvent<ResolvedMotion>).detail);
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}

export type FxName = 'burst' | 'warp' | 'pulse' | 'typing' | 'replay-intro';

export type FxDetail = {
  x?: number;
  y?: number;
  tint?: string;
  strength?: number;
};

/** Fire a one-shot visual effect handled by the atmosphere layer. */
export function fx(name: FxName, detail: FxDetail = {}): void {
  window.dispatchEvent(new CustomEvent<FxDetail>(`strix:${name}`, { detail }));
}
