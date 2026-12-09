import type { NoteIndex } from './types';

export type GraphNode = {
  id: string;
  label: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  degree: number;
  /** first tag, used for colour grouping */
  group: string;
};

export type GraphEdge = { from: string; to: string };

export type GraphData = { nodes: GraphNode[]; edges: GraphEdge[] };

export type SimOptions = {
  width: number;
  height: number;
  /** 0 = frozen, 1 = fully heated */
  alpha?: number;
  repulsion?: number;
  spring?: number;
  gravity?: number;
  damping?: number;
  minDistance?: number;
  maxDistance?: number;
};

const TAU = Math.PI * 2;

/** Stable hash so the first layout is deterministic for the same vault. */
export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Build the graph from the note index. Links resolve by exact note name
 * (case-insensitive) or by title, matching the rest of STRIX.
 */
export function buildGraph(index: NoteIndex[]): GraphData {
  const byName = new Map<string, string>();
  for (const n of index) {
    byName.set(n.name.toLowerCase(), n.path);
    if (!byName.has(n.title.toLowerCase())) byName.set(n.title.toLowerCase(), n.path);
  }

  const degree = new Map<string, number>();
  const seen = new Set<string>();
  const edges: GraphEdge[] = [];
  for (const n of index) {
    for (const link of n.links) {
      const to = byName.get(link.toLowerCase());
      if (!to || to === n.path) continue;
      const key = n.path < to ? `${n.path}\u0000${to}` : `${to}\u0000${n.path}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ from: n.path, to });
      degree.set(n.path, (degree.get(n.path) || 0) + 1);
      degree.set(to, (degree.get(to) || 0) + 1);
    }
  }

  const nodes: GraphNode[] = index.map((n) => {
    const h = hashString(n.path);
    const angle = (h % 1000) / 1000 * TAU;
    const radius = 140 + (h % 220);
    return {
      id: n.path,
      label: n.name,
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
      vx: 0,
      vy: 0,
      degree: degree.get(n.path) || 0,
      group: n.tags[0] || 'note',
    };
  });

  return { nodes, edges };
}

/**
 * One force-directed step. Mutates the nodes in place and returns them.
 * Forces: pairwise repulsion, spring attraction along links, weak gravity to
 * the centre, plus velocity damping. Deterministic for a fixed input.
 */
export function simulate(data: GraphData, options: SimOptions): GraphData {
  const {
    width,
    height,
    alpha = 1,
    repulsion = 1400,
    spring = 0.015,
    gravity = 0.012,
    damping = 0.84,
    minDistance = 26,
    maxDistance = 240,
  } = options;
  const cx = width / 2;
  const cy = height / 2;
  const nodes = data.nodes;
  const count = nodes.length;
  if (count === 0) return data;

  // Pairwise repulsion. n is small in practice (hundreds of notes).
  for (let i = 0; i < count; i++) {
    const a = nodes[i];
    for (let j = i + 1; j < count; j++) {
      const b = nodes[j];
      let dx = a.x - b.x;
      let dy = a.y - b.y;
      let d2 = dx * dx + dy * dy;
      if (d2 < 0.01) {
        // Nudge exact overlaps apart deterministically.
        dx = ((hashString(a.id + b.id) % 200) - 100) / 100;
        dy = ((hashString(b.id + a.id) % 200) - 100) / 100;
        d2 = dx * dx + dy * dy || 0.01;
      }
      const d = Math.sqrt(d2);
      const force = (repulsion * alpha) / Math.max(d2, 40);
      const fx = (dx / d) * force;
      const fy = (dy / d) * force;
      a.vx += fx;
      a.vy += fy;
      b.vx -= fx;
      b.vy -= fy;
    }
  }

  // Springs along edges.
  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const e of data.edges) {
    const a = byId.get(e.from);
    const b = byId.get(e.to);
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
    const target = minDistance + 60;
    const force = (d - target) * spring * alpha;
    const fx = (dx / d) * force;
    const fy = (dy / d) * force;
    a.vx += fx;
    a.vy += fy;
    b.vx -= fx;
    b.vy -= fy;
  }

  // Gravity + integrate.
  for (const n of nodes) {
    n.vx += (cx - n.x) * gravity * alpha;
    n.vy += (cy - n.y) * gravity * alpha;
    n.vx *= damping;
    n.vy *= damping;
    const speed = Math.hypot(n.vx, n.vy);
    const cap = 34;
    if (speed > cap) {
      n.vx = (n.vx / speed) * cap;
      n.vy = (n.vy / speed) * cap;
    }
    n.x += n.vx;
    n.y += n.vy;
    n.x = Math.max(-2000, Math.min(width + 2000, n.x));
    n.y = Math.max(-2000, Math.min(height + 2000, n.y));
  }
  void maxDistance;
  return data;
}

/** Frame the nodes inside a viewport, returning an SVG transform. */
export function fitTransform(
  nodes: { x: number; y: number }[],
  width: number,
  height: number,
  padding = 70,
) {
  if (nodes.length === 0) return { x: width / 2, y: height / 2, k: 1 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    if (n.x < minX) minX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.x > maxX) maxX = n.x;
    if (n.y > maxY) maxY = n.y;
  }
  const gw = Math.max(1, maxX - minX);
  const gh = Math.max(1, maxY - minY);
  const k = Math.max(0.15, Math.min(1.8, Math.min((width - padding * 2) / gw, (height - padding * 2) / gh)));
  return {
    k,
    x: width / 2 - ((minX + maxX) / 2) * k,
    y: height / 2 - ((minY + maxY) / 2) * k,
  };
}

export function nodeRadius(degree: number): number {
  return Math.min(22, 7 + Math.sqrt(Math.max(0, degree)) * 3.4);
}

/** Distinct, stable colours for tag groups. */
const GROUP_COLORS = ['#8B7CFF', '#00C2D1', '#FFB547', '#FF7FBB', '#58D38C', '#7C86C9', '#B4AAFF', '#00E0F0'];

export function groupColor(group: string): string {
  if (!group || group === 'note') return '#8B7CFF';
  return GROUP_COLORS[hashString(group) % GROUP_COLORS.length];
}
