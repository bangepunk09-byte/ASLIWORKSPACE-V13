import { memo, useMemo } from "react";

// Deterministic subtle particles so mounts/re-renders never jump animation timelines
const PARTICLE_SPECS = [
  { left: 3, size: 5, dur: 14.5, delay: -2.1, drift: 14, opacity: 0.48, variant: "a" },
  { left: 7, size: 7, dur: 18.2, delay: -9.4, drift: 18, opacity: 0.36, variant: "b" },
  { left: 12, size: 4, dur: 12.8, delay: -5.2, drift: 10, opacity: 0.55, variant: "a" },
  { left: 17, size: 8, dur: 20.4, delay: -14.0, drift: 22, opacity: 0.4, variant: "b" },
  { left: 22, size: 5, dur: 15.6, delay: -3.7, drift: 15, opacity: 0.52, variant: "a" },
  { left: 27, size: 6, dur: 17.0, delay: -11.3, drift: 12, opacity: 0.42, variant: "b" },
  { left: 32, size: 4, dur: 13.4, delay: -7.8, drift: 16, opacity: 0.58, variant: "a" },
  { left: 37, size: 7, dur: 19.1, delay: -1.5, drift: 20, opacity: 0.38, variant: "b" },
  { left: 42, size: 5, dur: 15.0, delay: -8.6, drift: 11, opacity: 0.5, variant: "a" },
  { left: 47, size: 8, dur: 21.0, delay: -16.2, drift: 18, opacity: 0.34, variant: "b" },
  { left: 52, size: 4, dur: 13.9, delay: -4.4, drift: 14, opacity: 0.55, variant: "a" },
  { left: 57, size: 6, dur: 16.5, delay: -12.1, drift: 17, opacity: 0.44, variant: "b" },
  { left: 62, size: 5, dur: 14.2, delay: -6.5, drift: 13, opacity: 0.5, variant: "a" },
  { left: 68, size: 8, dur: 19.8, delay: -15.4, drift: 21, opacity: 0.36, variant: "b" },
  { left: 73, size: 4, dur: 13.0, delay: -2.9, drift: 12, opacity: 0.56, variant: "a" },
  { left: 78, size: 7, dur: 17.6, delay: -10.7, drift: 16, opacity: 0.42, variant: "b" },
  { left: 83, size: 5, dur: 15.3, delay: -7.0, drift: 14, opacity: 0.48, variant: "a" },
  { left: 88, size: 6, dur: 18.7, delay: -13.5, drift: 19, opacity: 0.4, variant: "b" },
  { left: 93, size: 4, dur: 12.6, delay: -4.8, drift: 10, opacity: 0.54, variant: "a" },
  { left: 97, size: 7, dur: 16.9, delay: -9.0, drift: 15, opacity: 0.42, variant: "b" },
];

function ParticleGlyph({ type, size, color, index }) {
  if (type === "snow") {
    // Alternate between crisp micro ice dots and delicate 6-spoke snowflakes
    if (index % 3 === 0) {
      return (
        <svg width={size + 2} height={size + 2} viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path
            d="M8 1.5V14.5M2.37 4.75L13.63 11.25M13.63 4.75L2.37 11.25"
            stroke={color}
            strokeWidth="1.35"
            strokeLinecap="round"
          />
        </svg>
      );
    }
    return (
      <span
        className="block rounded-full"
        style={{
          width: `${size}px`,
          height: `${size}px`,
          backgroundColor: color,
          boxShadow: `0 0 ${Math.max(3, size)}px ${color}`,
        }}
      />
    );
  }

  if (type === "confetti") {
    const isCircle = index % 3 === 0;
    return (
      <span
        className="block"
        style={{
          width: `${isCircle ? size : size + 1}px`,
          height: `${isCircle ? size : Math.max(3, Math.round(size * 0.55))}px`,
          borderRadius: isCircle ? "9999px" : "2px",
          backgroundColor: color,
        }}
      />
    );
  }

  if (type === "petals") {
    return (
      <span
        className="block"
        style={{
          width: `${size + 1}px`,
          height: `${Math.max(4, Math.round(size * 0.72))}px`,
          borderRadius: "75% 15% 75% 15%",
          backgroundColor: color,
        }}
      />
    );
  }

  if (type === "crescent") {
    if (index % 3 === 0) {
      return (
        <svg width={size + 3} height={size + 3} viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path
            d="M10.8 2.2A5.8 5.8 0 1 0 13.8 11.2A4.6 4.6 0 1 1 10.8 2.2Z"
            fill={color}
          />
        </svg>
      );
    }
    return (
      <svg width={size + 2} height={size + 2} viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M8 1.5L9.5 6.5L14.5 8L9.5 9.5L8 14.5L6.5 9.5L1.5 8L6.5 6.5L8 1.5Z"
          fill={color}
        />
      </svg>
    );
  }

  if (type === "leaves") {
    return (
      <svg width={size + 3} height={size + 3} viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M13.5 2.5C9.2 2.5 4.2 5.2 3.2 10.6C3 11.6 3.1 12.4 3.4 12.9C4 13.1 4.9 13.2 5.8 13C11.2 12 13.5 6.8 13.5 2.5Z"
          fill={color}
        />
        <path
          d="M2.5 13.5L10.5 5.5"
          stroke={color}
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  // lantern / warm firefly mote
  return (
    <span
      className="block rounded-full"
      style={{
        width: `${size}px`,
        height: `${size}px`,
        backgroundColor: color,
        boxShadow: `0 0 ${size + 4}px ${color}`,
      }}
    />
  );
}

const SeasonalAmbientOverlay = memo(function SeasonalAmbientOverlay({ theme, mode = "light", subdued = false }) {
  const palette = useMemo(() => {
    if (!theme) return [];
    const list = mode === "dark" ? theme.paletteDark : theme.paletteLight;
    return Array.isArray(list) && list.length > 0 ? list : ["#9CC5F0"];
  }, [theme, mode]);

  if (!theme) return null;

  const isRising = theme.particleType === "lantern";
  const opacityScale = subdued ? 0.45 : 1;

  return (
    <div
      aria-hidden="true"
      data-testid={`seasonal-ambient-${theme.id}`}
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {PARTICLE_SPECS.map((spec, idx) => {
        const color = palette[idx % palette.length];
        const finalOpacity = Number((spec.opacity * opacityScale).toFixed(2));
        const animClass = isRising
          ? "seasonal-particle-rise"
          : spec.variant === "a"
          ? "seasonal-particle-fall-a"
          : "seasonal-particle-fall-b";

        return (
          <span
            key={idx}
            className={`absolute ${animClass}`}
            style={{
              left: `${spec.left}%`,
              ...(isRising ? { bottom: "-24px" } : { top: "-24px" }),
              opacity: isRising ? undefined : finalOpacity,
              "--fall-dur": `${spec.dur}s`,
              "--fall-delay": `${spec.delay}s`,
              "--drift-x": `${spec.drift}px`,
              "--p-opacity": `${finalOpacity}`,
            }}
          >
            <ParticleGlyph type={theme.particleType} size={spec.size} color={color} index={idx} />
          </span>
        );
      })}
    </div>
  );
});

export default SeasonalAmbientOverlay;
