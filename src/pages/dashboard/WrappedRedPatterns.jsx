import { useEffect, useId, useState } from "react";

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx, cy, r, startAngle, endAngle) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const sweep = ((endAngle - startAngle) % 360 + 360) % 360;
  const largeArcFlag = sweep > 180 ? "1" : "0";
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

// Staggered orbital arc definitions inspired by concentric segmented-arc rings,
// re-toned in BRAVO crimson/scarlet on dark obsidian slate (text-free).
const ORBITAL_RINGS = [
  { r: 28, width: 5.5, arcs: [[18, 225]] },
  { r: 54, width: 6.0, arcs: [[12, 200]] },
  { r: 80, width: 6.2, arcs: [[-10, 155], [220, 315]] },
  { r: 106, width: 6.4, arcs: [[85, 295]] },
  { r: 132, width: 6.6, arcs: [[-35, 118], [160, 275]] },
  { r: 158, width: 6.8, arcs: [[28, 175], [228, 340]] },
  { r: 184, width: 7.0, arcs: [[-18, 86], [132, 265]] },
  { r: 210, width: 7.1, arcs: [[58, 198], [248, 336]] },
  { r: 236, width: 7.2, arcs: [[-45, 72], [116, 222], [272, 318]] },
  { r: 262, width: 7.3, arcs: [[15, 140], [186, 302]] },
  { r: 288, width: 7.4, arcs: [[-28, 62], [108, 210], [250, 326]] },
  { r: 314, width: 7.4, arcs: [[34, 158], [198, 286], [312, 354]] },
  { r: 340, width: 7.5, arcs: [[-12, 92], [136, 244], [282, 334]] },
  { r: 366, width: 7.5, arcs: [[54, 176], [218, 318]] },
  { r: 392, width: 7.6, arcs: [[-38, 78], [124, 232], [268, 342]] },
  { r: 418, width: 7.6, arcs: [[18, 146], [192, 296]] },
];

/**
 * Default Quarterly Wrapped Banner Pattern — Red Concentric Orbital Segmented Arcs (Text-Free)
 * Dark charcoal obsidian canvas with thin concentric crimson guide rings overlaid
 * by bold rounded-cap luminous red arc segments radiating from center.
 */
export function OrbitalArcsRedPattern({ className = "", animated = true }) {
  const uid = useId().replace(/:/g, "");
  const arcGradId = `orbital_red_grad_${uid}`;
  const arcBrightGradId = `orbital_red_bright_${uid}`;
  const scrimGradId = `orbital_scrim_${uid}`;
  const cx = 400;
  const cy = 200;

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 800 400"
      preserveAspectRatio="xMidYMid slice"
      className={`pointer-events-none select-none wrapped-pattern-enter ${className}`}
    >
      <defs>
        <linearGradient id={arcGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FF5A6E" />
          <stop offset="42%" stopColor="#E11D48" />
          <stop offset="78%" stopColor="#C8143B" />
          <stop offset="100%" stopColor="#FF3B53" />
        </linearGradient>
        <linearGradient id={arcBrightGradId} x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FF6B7D" />
          <stop offset="50%" stopColor="#F4264B" />
          <stop offset="100%" stopColor="#B91C3C" />
        </linearGradient>
        <radialGradient id={scrimGradId} cx="50%" cy="50%" r="64%">
          <stop offset="0%" stopColor="#0D0F14" stopOpacity="0.74" />
          <stop offset="56%" stopColor="#0D0F14" stopOpacity="0.46" />
          <stop offset="100%" stopColor="#0B0D12" stopOpacity="0.24" />
        </radialGradient>
      </defs>

      {/* Deep charcoal obsidian base matching Image 3 contrast */}
      <rect width="800" height="400" fill="#12141B" />

      {/* Thin full concentric crimson base rings */}
      <g>
        {ORBITAL_RINGS.map((ring) => (
          <circle
            key={`base_${ring.r}`}
            cx={cx}
            cy={cy}
            r={ring.r}
            fill="none"
            stroke="#9F1239"
            strokeWidth="1.25"
            strokeOpacity="0.46"
          />
        ))}
      </g>

      {/* Bold rounded-cap segmented red arcs — inner orbital group */}
      <g
        className={animated ? "wrapped-orbital-cw" : ""}
        style={{ transformOrigin: `${cx}px ${cy}px` }}
      >
        {ORBITAL_RINGS.filter((_, i) => i % 2 === 0).map((ring) =>
          ring.arcs.map(([start, end], aIdx) => (
            <path
              key={`cw_${ring.r}_${aIdx}`}
              d={describeArc(cx, cy, ring.r, start, end)}
              fill="none"
              stroke={`url(#${arcGradId})`}
              strokeWidth={ring.width}
              strokeLinecap="round"
              strokeOpacity="0.92"
            />
          ))
        )}
      </g>

      {/* Bold rounded-cap segmented red arcs — outer counter-drifting orbital group */}
      <g
        className={animated ? "wrapped-orbital-ccw" : ""}
        style={{ transformOrigin: `${cx}px ${cy}px` }}
      >
        {ORBITAL_RINGS.filter((_, i) => i % 2 === 1).map((ring) =>
          ring.arcs.map(([start, end], aIdx) => (
            <path
              key={`ccw_${ring.r}_${aIdx}`}
              d={describeArc(cx, cy, ring.r, start, end)}
              fill="none"
              stroke={`url(#${arcBrightGradId})`}
              strokeWidth={ring.width}
              strokeLinecap="round"
              strokeOpacity="0.88"
            />
          ))
        )}
      </g>

      {/* Measured contrast scrim so white & rose text stays sharply legible */}
      <rect width="800" height="400" fill={`url(#${scrimGradId})`} />
    </svg>
  );
}

/**
 * Unified Banner Background renderer:
 * - Uses Platform Control's custom image / animated GIF when configured
 * - Falls back seamlessly to the default Red Orbital Arcs pattern (Image 3 in red)
 */
export function WrappedBannerBackground({ customUrl = "", className = "", animated = true }) {
  const cleanUrl = String(customUrl || "").trim();
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [cleanUrl]);

  if (cleanUrl && !imgFailed) {
    return (
      <div className={`pointer-events-none select-none overflow-hidden ${className}`} aria-hidden="true">
        <img
          src={cleanUrl}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover wrapped-pattern-enter"
        />
        {/* Measured dark crimson-obsidian scrim ensuring WCAG AA contrast over any GIF/photo */}
        <div className="absolute inset-0 bg-gradient-to-br from-[#0A0B10]/80 via-[#0C0D14]/64 to-[#1F0710]/74" />
      </div>
    );
  }

  return <OrbitalArcsRedPattern className={className} animated={animated} />;
}

// Backwards-compatible aliases
export const StadiumRingsRedPattern = OrbitalArcsRedPattern;
export const EclipseArcsRedPattern = OrbitalArcsRedPattern;
