import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildGraph,
  fitTransform,
  groupColor,
  nodeRadius,
  simulate,
  type GraphData,
} from '../lib/graph';
import type { NoteIndex } from '../lib/types';

type Props = {
  index: NoteIndex[];
  activePath: string | null;
  onOpen: (path: string) => void;
};

type ViewTransform = { x: number; y: number; k: number };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Interactive force-directed knowledge graph. Drag the background to pan,
 * scroll to zoom, click a note to open it. The simulation runs on a RAF loop
 * and cools down instead of re-rendering the React tree per frame.
 */
export default function GraphView({ index, activePath, onOpen }: Props) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const dataRef = useRef<GraphData>({ nodes: [], edges: [] });
  const alphaRef = useRef(1);
  const [size, setSize] = useState({ width: 1000, height: 640 });
  const [view, setView] = useState<ViewTransform>({ x: 0, y: 0, k: 1 });
  const [, setFrame] = useState(0);
  const [query, setQuery] = useState('');
  const [hideOrphans, setHideOrphans] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r && r.width > 0 && r.height > 0) setSize({ width: r.width, height: r.height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Rebuild when the note set or links change (structural key only).
  const structureKey = useMemo(
    () => index.map((n) => `${n.path}\u0000${n.links.join(',')}`).join('\u0001'),
    [index],
  );

  useEffect(() => {
    dataRef.current = buildGraph(index);
    alphaRef.current = 1;
    setFrame((f) => f + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structureKey]);

  // Cool down the layout.
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (t - last < 32) return;
      last = t;
      if (alphaRef.current > 0.02) {
        simulate(dataRef.current, { width: size.width, height: size.height, alpha: alphaRef.current });
        alphaRef.current *= 0.975;
        setFrame((f) => f + 1);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [size.width, size.height]);

  const fit = useCallback(() => {
    setView(fitTransform(dataRef.current.nodes, size.width, size.height));
  }, [size.width, size.height]);

  useEffect(() => {
    fit();
  }, [fit, structureKey]);

  // Native wheel listener so we can preventDefault (React wheel is passive).
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      setView((v) => {
        const k = clamp(v.k * Math.exp(-e.deltaY * 0.0014), 0.2, 3.5);
        const f = k / v.k;
        if (f === 1) return v;
        return { k, x: mx - (mx - v.x) * f, y: my - (my - v.y) * f };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const zoomBy = (factor: number) => {
    setView((v) => {
      const k = clamp(v.k * factor, 0.2, 3.5);
      const f = k / v.k;
      const cx = size.width / 2;
      const cy = size.height / 2;
      return { k, x: cx - (cx - v.x) * f, y: cy - (cy - v.y) * f };
    });
  };

  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const onBackgroundDown = (e: React.PointerEvent<SVGRectElement>) => {
    if (e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, ox: view.x, oy: view.y };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onBackgroundMove = (e: React.PointerEvent<SVGRectElement>) => {
    const d = drag.current;
    if (!d) return;
    setView((v) => ({ ...v, x: d.ox + (e.clientX - d.x), y: d.oy + (e.clientY - d.y) }));
  };
  const endDrag = () => {
    drag.current = null;
    setDragging(false);
  };

  const { nodes, edges } = dataRef.current;
  const q = query.trim().toLowerCase();
  const visible = (id: string) => {
    const n = nodes.find((x) => x.id === id);
    if (!n) return false;
    if (hideOrphans && n.degree === 0) return false;
    if (!q) return true;
    return n.label.toLowerCase().includes(q) || n.group.toLowerCase().includes(q);
  };
  const matches = (id: string) => {
    if (!q) return true;
    const n = nodes.find((x) => x.id === id);
    return !!n && (n.label.toLowerCase().includes(q) || n.group.toLowerCase().includes(q));
  };
  const neighbourIds = useMemo(() => {
    if (!hovered) return new Set<string>();
    const set = new Set<string>([hovered]);
    for (const e of edges) {
      if (e.from === hovered) set.add(e.to);
      if (e.to === hovered) set.add(e.from);
    }
    return set;
  }, [hovered, edges]);

  const groups = useMemo(() => {
    const set = new Set<string>();
    for (const n of nodes) set.add(n.group);
    return [...set].slice(0, 8);
  }, [nodes]);

  return (
    <div className="graph-view" ref={wrapRef}>
      <div className="graph-toolbar">
        <span className="pill">
          {nodes.length} notes · {edges.length} links
        </span>
        <input
          className="graph-search"
          type="search"
          placeholder="Filter notes…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <label className="graph-check">
          <input type="checkbox" checked={hideOrphans} onChange={(e) => setHideOrphans(e.target.checked)} /> Hide orphans
        </label>
        <span className="spacer" />
        <button className="btn btn-small btn-ghost" onClick={() => { alphaRef.current = 1; }} title="Re-run the layout">
          Reheat
        </button>
        <button className="btn btn-small btn-ghost" onClick={() => zoomBy(1.25)} aria-label="Zoom in">+</button>
        <button className="btn btn-small btn-ghost" onClick={() => zoomBy(0.8)} aria-label="Zoom out">−</button>
        <button className="btn btn-small btn-ghost" onClick={fit}>Fit</button>
      </div>

      <svg
        className={`graph-canvas ${dragging ? 'dragging' : ''}`}
        width={size.width}
        height={size.height}
        role="application"
        aria-label="Knowledge graph"
      >
        <rect
          x={0}
          y={0}
          width={size.width}
          height={size.height}
          fill="transparent"
          onPointerDown={onBackgroundDown}
          onPointerMove={onBackgroundMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        />
        <g transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
          {edges.map((e, i) => {
            const a = nodes.find((n) => n.id === e.from);
            const b = nodes.find((n) => n.id === e.to);
            if (!a || !b) return null;
            if (!visible(a.id) || !visible(b.id)) return null;
            const dim = hovered ? !(neighbourIds.has(a.id) && neighbourIds.has(b.id)) : false;
            const lit = hovered && !dim;
            return (
              <g key={`${e.from}-${e.to}-${i}`} className="graph-edge">
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={dim ? '#3B3F7A' : lit ? '#A9B2FF' : '#7C86C9'}
                  strokeWidth={lit ? 2 : 1.2}
                  opacity={dim ? 0.25 : 0.7}
                  strokeLinecap="round"
                />
                <line
                  className="graph-edge-flow"
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={dim ? '#3B3F7A' : '#B4AAFF'}
                  strokeWidth={lit ? 2.2 : 1.4}
                  opacity={dim ? 0.18 : 0.9}
                  strokeLinecap="round"
                  pathLength={100}
                  style={{ animationDelay: `${-((i % 9) * 0.42)}s` }}
                />
              </g>
            );
          })}
          {nodes.map((n) => {
            const r = nodeRadius(n.degree);
            const isActive = n.id === activePath;
            const isMatch = matches(n.id);
            const isVisible = visible(n.id);
            const dim = !isVisible || (!!hovered && !neighbourIds.has(n.id));
            const color = groupColor(n.group);
            return (
              <g
                key={n.id}
                className={`graph-node ${isActive ? 'is-active' : ''} ${dim ? 'is-dim' : ''}`}
                transform={`translate(${n.x},${n.y})`}
                opacity={dim ? (isVisible ? 0.35 : 0.08) : 1}
                style={{ cursor: isVisible ? 'pointer' : 'default' }}
                onClick={() => isVisible && onOpen(n.id)}
                onPointerEnter={() => setHovered(n.id)}
                onPointerLeave={() => setHovered((h) => (h === n.id ? null : h))}
                role="button"
                aria-label={`Open ${n.label}`}
              >
                <circle className="graph-halo" r={r + 11} fill="none" stroke={isActive ? '#FFB547' : color} strokeWidth="1" />
                <circle r={r + 6} fill={isActive ? 'rgba(255,181,71,0.16)' : 'transparent'} />
                <circle
                  className="graph-node-body"
                  r={r}
                  fill={isActive ? '#3A2A3A' : '#262A63'}
                  stroke={isActive ? '#FFB547' : color}
                  strokeWidth={isMatch && q ? 3 : 2}
                />
                <circle r={Math.max(2, r * 0.3)} fill={isActive ? '#FFB547' : color} />
                <text
                  y={r + 15}
                  textAnchor="middle"
                  fontSize={11}
                  fill={isActive ? '#FFE2B0' : '#C9CCF0'}
                  fontFamily="Instrument Sans, sans-serif"
                  style={{ pointerEvents: 'none' }}
                >
                  {n.label.slice(0, 24)}
                </text>
              </g>
            );
          })}
        </g>
      </svg>

      <div className="graph-legend">
        {groups.map((g) => (
          <span key={g} className="legend-item">
            <span className="legend-dot" style={{ background: groupColor(g) }} />
            {g}
          </span>
        ))}
      </div>
    </div>
  );
}
