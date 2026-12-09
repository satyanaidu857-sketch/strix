export type ConstellationNode = { id: string; label: string };

type Props = {
  nodes: ConstellationNode[];
  activePath: string | null;
  onOpen: (path: string) => void;
};

const SPARKS = [
  { x: 42, y: 58, r: 1.6, delay: 0.2 },
  { x: 338, y: 76, r: 1.3, delay: 1.1 },
  { x: 62, y: 336, r: 1.5, delay: 0.7 },
  { x: 318, y: 322, r: 1.2, delay: 1.6 },
  { x: 214, y: 28, r: 1.1, delay: 0.4 },
  { x: 168, y: 372, r: 1.4, delay: 1.3 },
  { x: 128, y: 54, r: 1, delay: 1.9 },
  { x: 286, y: 196, r: 1, delay: 0.9 },
];

/**
 * Small decorative constellation for the right rail. Shows the active note and
 * a few neighbours; clicking a satellite opens that note.
 */
export default function Constellation({ nodes, activePath, onOpen }: Props) {
  const center = nodes.find((n) => n.id === activePath) || nodes[0];
  const linked = nodes.filter((n) => n.id !== center?.id).slice(0, 3);
  const pos = [
    { x: 102, y: 96 },
    { x: 300, y: 118 },
    { x: 255, y: 318 },
  ];
  return (
    <svg
      className="graph-float constellation"
      viewBox="0 0 380 400"
      width="100%"
      height="100%"
      role="img"
      aria-label="Constellation graph"
    >
      <defs>
        <radialGradient id="strixCore" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFE7BE" />
          <stop offset="55%" stopColor="#FFB547" />
          <stop offset="100%" stopColor="#C77A16" />
        </radialGradient>
        <radialGradient id="strixHalo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFB547" stopOpacity="0.55" />
          <stop offset="45%" stopColor="#FFB547" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#FFB547" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="strixBackdrop" cx="50%" cy="46%" r="62%">
          <stop offset="0%" stopColor="#2B2F66" stopOpacity="0.55" />
          <stop offset="70%" stopColor="#14173F" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#0E1030" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="strixLink" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFB547" stopOpacity="0.85" />
          <stop offset="55%" stopColor="#B4AAFF" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#00E0F0" stopOpacity="0.75" />
        </linearGradient>
        <filter id="strixSoftGlow" x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation="3.2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="strixBigGlow" x="-120%" y="-120%" width="340%" height="340%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>

      <ellipse cx="190" cy="196" rx="180" ry="184" fill="url(#strixBackdrop)" />

      <g className="constellation-sparks">
        {SPARKS.map((s, i) => (
          <circle
            key={i}
            className="constellation-spark"
            cx={s.x}
            cy={s.y}
            r={s.r}
            style={{ animationDelay: `${s.delay}s` }}
          />
        ))}
      </g>

      <g className="constellation-ring ring-a">
        <circle cx="190" cy="200" r="150" fill="none" stroke="#6A6FA8" strokeWidth="0.8" strokeDasharray="3 9" opacity="0.55" />
      </g>
      <g className="constellation-ring ring-b">
        <circle cx="190" cy="200" r="116" fill="none" stroke="#8B7CFF" strokeWidth="0.8" strokeDasharray="30 130" opacity="0.55" />
        <circle cx="306" cy="200" r="2.6" fill="#B4AAFF" />
      </g>
      <g className="constellation-ring ring-c">
        <circle cx="190" cy="200" r="82" fill="none" stroke="#00C2D1" strokeWidth="0.7" strokeDasharray="1 8" opacity="0.5" />
        <circle cx="190" cy="118" r="2.2" fill="#00E0F0" />
      </g>
      <circle className="constellation-orbit-dot" cx="190" cy="200" r="150" fill="none" stroke="none" />

      {linked.map((n, i) => {
        const p = pos[i];
        return (
          <g key={`link-${n.id}`}>
            <line x1="190" y1="182" x2={p.x} y2={p.y} stroke="#3B3F7A" strokeWidth="3.4" opacity="0.35" strokeLinecap="round" />
            <line
              className="constellation-link"
              x1="190"
              y1="182"
              x2={p.x}
              y2={p.y}
              stroke="url(#strixLink)"
              strokeWidth="1.5"
              strokeLinecap="round"
              opacity="0.85"
              style={{ animationDelay: `${-i * 1.1}s` }}
            />
          </g>
        );
      })}

      <g className="constellation-halo-wrap">
        <circle cx="190" cy="182" r="58" fill="url(#strixHalo)" filter="url(#strixBigGlow)" />
      </g>
      <circle className="gold-ripple" cx="190" cy="182" r="18" fill="none" stroke="#FFB547" strokeWidth="1.4" />
      <circle className="gold-ripple ripple-late" cx="190" cy="182" r="18" fill="none" stroke="#FF7FBB" strokeWidth="1.1" />
      <circle className="constellation-core" cx="190" cy="182" r="18" fill="url(#strixCore)" filter="url(#strixSoftGlow)" />
      <circle cx="190" cy="176" r="5" fill="#FFF4DC" opacity="0.95" />
      <path
        className="constellation-sparkle"
        d="M190 152v-12M190 224v12M160 182h-12M220 182h12"
        stroke="#FFE7BE"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.75"
      />

      {linked.map((n, i) => {
        const p = pos[i];
        return (
          <g
            key={`node-${n.id}`}
            className="constellation-node"
            onClick={() => onOpen(n.id)}
            role="button"
            aria-label={`Open ${n.label}`}
          >
            <circle className="node-halo" cx={p.x} cy={p.y} r="22" fill="url(#strixHalo)" />
            <circle cx={p.x} cy={p.y} r="13" fill="#262A63" stroke="#8B7CFF" strokeWidth="1.6" />
            <circle cx={p.x} cy={p.y} r="4" fill="#B4AAFF" />
            <text
              x={p.x}
              y={p.y - 24}
              textAnchor="middle"
              fill="#C9CCF0"
              fontSize="11"
              fontFamily="Instrument Sans, sans-serif"
            >
              {n.label.slice(0, 22)}
            </text>
          </g>
        );
      })}

      <text
        x="190"
        y="224"
        textAnchor="middle"
        fill="#F3F1FF"
        fontSize="12"
        fontWeight="600"
        fontFamily="Instrument Sans, sans-serif"
      >
        {(center?.label || 'No note').slice(0, 24)}
      </text>
      <text x="190" y="242" textAnchor="middle" fill="#8E93C8" fontSize="10" fontFamily="Instrument Sans, sans-serif">
        active note
      </text>
    </svg>
  );
}
