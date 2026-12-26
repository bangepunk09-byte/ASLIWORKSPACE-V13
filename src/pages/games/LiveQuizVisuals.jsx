import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Crown,
  Diamond,
  Flame,
  Sparkles,
  Trophy,
  WifiOff,
  Zap,
} from "lucide-react";
import { playQuizSfx, setQuizBgmMood } from "./liveQuizAudio";

export const AVATAR_PRESETS = [
  { id: 0, label: "Ceria", bg: "bg-rose-100 dark:bg-rose-500/25", accent: "#E11D48", skin: "#FBD3B6", hair: "#27272A", hairStyle: "wave", glasses: false, happy: true, accessory: "none" },
  { id: 1, label: "Pintar", bg: "bg-sky-100 dark:bg-sky-500/25", accent: "#0284C7", skin: "#E5B28B", hair: "#0F172A", hairStyle: "side", glasses: true, happy: true, accessory: "none" },
  { id: 2, label: "Santai", bg: "bg-amber-100 dark:bg-amber-500/25", accent: "#D97706", skin: "#F3C6A5", hair: "#78350F", hairStyle: "spiky", glasses: false, happy: true, accessory: "cap" },
  { id: 3, label: "Fokus", bg: "bg-emerald-100 dark:bg-emerald-500/25", accent: "#059669", skin: "#FCE1CB", hair: "#1E293B", hairStyle: "bob", glasses: true, happy: false, accessory: "none" },
  { id: 4, label: "Kreatif", bg: "bg-indigo-100 dark:bg-indigo-500/25", accent: "#4F46E5", skin: "#FAD4B8", hair: "#451A03", hairStyle: "curly", glasses: false, happy: true, accessory: "headband" },
  { id: 5, label: "Enerjik", bg: "bg-fuchsia-100 dark:bg-fuchsia-500/25", accent: "#C026D3", skin: "#F2C09B", hair: "#18181B", hairStyle: "wave", glasses: false, happy: true, accessory: "star" },
  { id: 6, label: "Tangguh", bg: "bg-teal-100 dark:bg-teal-500/25", accent: "#0D9488", skin: "#D9A17B", hair: "#1E1B4B", hairStyle: "side", glasses: false, happy: false, accessory: "cap" },
  { id: 7, label: "Juara", bg: "bg-orange-100 dark:bg-orange-500/25", accent: "#EA580C", skin: "#FDE2CE", hair: "#7C2D12", hairStyle: "spiky", glasses: true, happy: true, accessory: "headband" },
];

function hashString(str = "") {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function QuizPlayerAvatar({
  name = "P",
  avatarId = null,
  avatarUrl = null,
  size = "md",
  pixelSize = null,
  highlight = false,
  className = "",
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);

  const hash = hashString(String(name || "P"));
  const presetIdx =
    typeof avatarId === "number" && Number.isFinite(avatarId)
      ? Math.abs(Math.floor(avatarId)) % AVATAR_PRESETS.length
      : hash % AVATAR_PRESETS.length;
  const preset = AVATAR_PRESETS[presetIdx];

  const dims = pixelSize
    ? ""
    : size === "lg"
    ? "h-16 w-16 sm:h-[76px] sm:w-[76px]"
    : size === "sm"
    ? "h-10 w-10"
    : size === "xs"
    ? "h-8 w-8"
    : "h-14 w-14";

  const showPhoto = Boolean(avatarUrl && !imgFailed);

  return (
    <div
      style={pixelSize ? { width: pixelSize, height: pixelSize } : undefined}
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border-2 ${
        highlight
          ? "border-amber-300 ring-4 ring-amber-300/35"
          : "border-white/95"
      } ${showPhoto ? "bg-slate-900" : preset.bg} shadow-md ${dims} ${className}`}
      aria-hidden="true"
    >
      {showPhoto ? (
        <img
          src={avatarUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full rounded-full object-cover"
        />
      ) : (
        <svg viewBox="0 0 64 64" className="h-full w-full">
          <path d="M12 64 C14 48, 50 48, 52 64 Z" fill={preset.accent} opacity="0.92" />
          <path d="M25 50 L32 56 L39 50" stroke="#FFFFFF" strokeWidth="2.2" fill="none" opacity="0.65" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="27" y="40" width="10" height="10" rx="4" fill={preset.skin} />
          <circle cx="32" cy="29" r="14" fill={preset.skin} />
          {preset.hairStyle === "bob" ? (
            <path d="M16 32 C16 14, 48 14, 48 32 C46 25, 42 20, 32 20 C22 20, 18 25, 16 32 Z" fill={preset.hair} />
          ) : preset.hairStyle === "spiky" ? (
            <path d="M18 28 L21 16 L27 20 L32 13 L37 20 L43 16 L46 28 C42 21, 22 21, 18 28 Z" fill={preset.hair} />
          ) : preset.hairStyle === "curly" ? (
            <g fill={preset.hair}>
              <circle cx="22" cy="20" r="6" />
              <circle cx="32" cy="17" r="6.5" />
              <circle cx="42" cy="20" r="6" />
              <circle cx="19" cy="26" r="4.5" />
              <circle cx="45" cy="26" r="4.5" />
            </g>
          ) : preset.hairStyle === "side" ? (
            <path d="M17 29 C16 14, 30 10, 42 15 C47 18, 47 24, 46 29 C43 22, 23 22, 17 29 Z" fill={preset.hair} />
          ) : (
            <path d="M18 28 C18 14, 46 14, 46 28 C43 21, 36 19, 32 19 C28 19, 21 21, 18 28 Z" fill={preset.hair} />
          )}
          {preset.accessory === "cap" && (
            <g>
              <path d="M18 21 C20 12, 44 12, 46 21 Z" fill={preset.accent} />
              <rect x="16" y="20" width="34" height="3.2" rx="1.6" fill={preset.accent} />
            </g>
          )}
          {preset.accessory === "headband" && (
            <rect x="18" y="20.5" width="28" height="3.2" rx="1.6" fill={preset.accent} />
          )}
          {preset.accessory === "star" && (
            <circle cx="44" cy="19" r="3.2" fill="#FBBF24" />
          )}
          <circle cx="27" cy="29.5" r="1.9" fill="#0F172A" />
          <circle cx="37" cy="29.5" r="1.9" fill="#0F172A" />
          {preset.glasses && (
            <g stroke="#0F172A" strokeWidth="1.6" fill="none" opacity="0.85">
              <circle cx="27" cy="29.5" r="4.2" />
              <circle cx="37" cy="29.5" r="4.2" />
              <line x1="31.2" y1="29.5" x2="32.8" y2="29.5" />
            </g>
          )}
          <circle cx="23.5" cy="33.5" r="2.2" fill="#FB7185" opacity="0.35" />
          <circle cx="40.5" cy="33.5" r="2.2" fill="#FB7185" opacity="0.35" />
          {preset.happy ? (
            <path d="M27.5 34.8 Q32 39.2 36.5 34.8" stroke="#0F172A" strokeWidth="1.8" strokeLinecap="round" fill="none" />
          ) : (
            <path d="M28.5 35.2 Q32 37.6 35.5 35.2" stroke="#0F172A" strokeWidth="1.8" strokeLinecap="round" fill="none" />
          )}
        </svg>
      )}
    </div>
  );
}

const COSMIC_STARS = [
  { left: "11%", top: "20%", size: 18, delay: "0ms" },
  { left: "19%", top: "28%", size: 12, delay: "700ms" },
  { left: "8%", top: "54%", size: 14, delay: "1300ms" },
  { left: "51%", top: "17%", size: 16, delay: "400ms" },
  { left: "55%", top: "26%", size: 11, delay: "1100ms" },
  { left: "87%", top: "21%", size: 18, delay: "250ms" },
  { left: "92%", top: "30%", size: 13, delay: "900ms" },
  { left: "94%", top: "68%", size: 12, delay: "1550ms" },
  { left: "49%", top: "73%", size: 11, delay: "600ms" },
];

function FourPointStar({ size = 14, className = "", style = {} }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={className}
      style={style}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12 1 C12.6 7.5, 16.5 11.4, 23 12 C16.5 12.6, 12.6 16.5, 12 23 C11.4 16.5, 7.5 12.6, 1 12 C7.5 11.4, 11.4 7.5, 12 1 Z" />
    </svg>
  );
}

export function QuizCurvedStageBackdrop({
  showMascot = true,
  showPlanet = true,
  mascotUrl = "",
  planetUrl = "",
}) {
  const [mascotErr, setMascotErr] = useState(false);
  const [planetErr, setPlanetErr] = useState(false);

  useEffect(() => setMascotErr(false), [mascotUrl]);
  useEffect(() => setPlanetErr(false), [planetUrl]);

  const useCustomMascot = Boolean(mascotUrl && !mascotErr);
  const useCustomPlanet = Boolean(planetUrl && !planetErr);

  return (
    <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
      {/* Deep Navy Cosmic Space Gradient matching reference */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at 32% 45%, #1A2F72 0%, #122154 44%, #0B1538 100%)",
        }}
      />
      {/* Subtle cool blue glow around the radar zone */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 28% 42%, rgba(96, 165, 250, 0.14) 0%, rgba(56, 189, 248, 0.05) 36%, transparent 68%)",
        }}
      />

      {/* Twinkling 4-point Sparkle Stars */}
      {COSMIC_STARS.map((s, idx) => (
        <FourPointStar
          key={idx}
          size={s.size}
          className="lq-twinkle absolute text-sky-200/45"
          style={{ left: s.left, top: s.top, animationDelay: s.delay }}
        />
      ))}

      {/* Subtle dot stars */}
      <span className="absolute left-[29%] top-[14%] h-1 w-1 rounded-full bg-sky-100/40" />
      <span className="absolute left-[43%] top-[34%] h-1 w-1 rounded-full bg-sky-100/30" />
      <span className="absolute left-[79%] top-[15%] h-1.5 w-1.5 rounded-full bg-sky-200/30" />
      <span className="absolute left-[14%] top-[44%] h-1 w-1 rounded-full bg-white/35" />
      <span className="absolute left-[91%] top-[56%] h-1 w-1 rounded-full bg-sky-100/35" />

      {/* Ringed Saturn Planet silhouette (customizable via Platform Console) */}
      {showPlanet && (
        useCustomPlanet ? (
          <img
            src={planetUrl}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setPlanetErr(true)}
            className="absolute -right-6 top-[32%] h-32 w-48 object-contain opacity-65 sm:h-44 sm:w-64 lg:right-4"
          />
        ) : (
          <svg
            viewBox="0 0 220 150"
            className="absolute -right-8 top-[34%] h-32 w-48 opacity-40 sm:h-40 sm:w-60 lg:right-2"
            aria-hidden="true"
          >
            <ellipse
              cx="110"
              cy="75"
              rx="94"
              ry="22"
              fill="none"
              stroke="#3B539A"
              strokeWidth="12"
              transform="rotate(-14 110 75)"
              opacity="0.72"
            />
            <circle cx="110" cy="75" r="46" fill="#273D7D" />
            <path
              d="M72 60 A46 46 0 0 1 148 56"
              fill="none"
              stroke="#3C58A8"
              strokeWidth="10"
              opacity="0.35"
            />
            <path
              d="M17 98 A94 22 -14 0 0 203 52"
              fill="none"
              stroke="#4663B3"
              strokeWidth="12"
              opacity="0.92"
            />
          </svg>
        )
      )}

      {/* Layered bottom clouds (right) */}
      <svg
        viewBox="0 0 560 150"
        className="absolute bottom-0 right-0 h-28 w-[58%] opacity-55 sm:h-36 sm:w-[46%]"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M0 150 Q45 100 105 118 Q165 62 248 92 Q325 32 415 80 Q490 48 560 95 L560 150 Z"
          fill="#223572"
        />
        <path
          d="M90 150 Q160 105 240 124 Q330 85 425 115 Q505 88 560 120 L560 150 Z"
          fill="#182859"
        />
      </svg>

      {/* Cratered Moon Curve (bottom-left) */}
      <svg
        viewBox="0 0 420 170"
        className="absolute bottom-0 left-0 h-24 w-[280px] sm:h-32 sm:w-[370px] lg:h-36 lg:w-[420px]"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path d="M-20 170 C30 55, 225 48, 360 170 Z" fill="#2A3E82" />
        <path d="M-20 170 C30 62, 220 58, 338 170 Z" fill="#324994" opacity="0.65" />
        <ellipse cx="95" cy="118" rx="18" ry="10" fill="#203169" opacity="0.7" transform="rotate(-12 95 118)" />
        <ellipse cx="158" cy="138" rx="22" ry="12" fill="#203169" opacity="0.62" transform="rotate(-6 158 138)" />
        <ellipse cx="48" cy="144" rx="12" ry="7" fill="#203169" opacity="0.6" />
        <ellipse cx="212" cy="154" rx="10" ry="6" fill="#203169" opacity="0.55" />
        <path d="M275 170 Q318 122 385 138 Q405 144 420 170 Z" fill="#203169" opacity="0.75" />
      </svg>

      {/* Cute Waving Astronaut Holding a Rocket Laptop (customizable via Platform Console) */}
      {showMascot && (
        <div className="lq-astronaut-bob absolute bottom-8 left-2 w-24 sm:bottom-11 sm:left-4 sm:w-32 lg:bottom-12 lg:left-6 lg:w-36">
          {useCustomMascot ? (
            <img
              src={mascotUrl}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setMascotErr(true)}
              className="h-auto w-full object-contain drop-shadow-[0_14px_26px_rgba(2,6,23,0.45)]"
            />
          ) : (
            <svg viewBox="0 0 180 180" className="h-auto w-full drop-shadow-[0_14px_26px_rgba(2,6,23,0.45)]" aria-hidden="true">
            {/* Backpack */}
            <rect x="44" y="92" width="24" height="44" rx="10" fill="#CBD5E1" stroke="#0F172A" strokeWidth="4" />
            {/* Left leg resting on moon */}
            <path d="M62 138 C52 146, 56 164, 72 162 L92 154 L86 136 Z" fill="#F1F5F9" stroke="#0F172A" strokeWidth="4" strokeLinejoin="round" />
            {/* Right leg */}
            <path d="M98 138 C110 144, 128 142, 132 156 C135 165, 118 168, 108 162 L92 150 Z" fill="#E2E8F0" stroke="#0F172A" strokeWidth="4" strokeLinejoin="round" />
            {/* Torso */}
            <path d="M58 92 C58 78, 116 78, 116 94 L112 142 C100 148, 72 148, 60 140 Z" fill="#F8FAFC" stroke="#0F172A" strokeWidth="4" strokeLinejoin="round" />
            {/* Chest stripe */}
            <rect x="74" y="102" width="26" height="12" rx="4" fill="#6366F1" opacity="0.9" />
            {/* Waving Right Arm */}
            <g>
              <path d="M112 96 C128 92, 134 78, 138 66" stroke="#F8FAFC" strokeWidth="18" strokeLinecap="round" />
              <path d="M112 96 C128 92, 134 78, 138 66" stroke="#0F172A" strokeWidth="4" strokeLinecap="round" fill="none" opacity="0.18" />
              <circle cx="141" cy="61" r="10.5" fill="#F1F5F9" stroke="#0F172A" strokeWidth="3.5" />
            </g>
            {/* Helmet Outer Shell */}
            <circle cx="80" cy="62" r="38" fill="#F8FAFC" stroke="#0F172A" strokeWidth="4" />
            <circle cx="80" cy="62" r="33" fill="none" stroke="#CBD5E1" strokeWidth="3" opacity="0.5" />
            {/* Helmet Inner Visor */}
            <rect x="52" y="38" width="56" height="44" rx="22" fill="#172452" stroke="#0F172A" strokeWidth="3" />
            {/* Happy curved eyes */}
            <path d="M64 56 Q70 49 76 56" stroke="#E0F2FE" strokeWidth="3.6" strokeLinecap="round" fill="none" />
            <path d="M84 56 Q90 49 96 56" stroke="#E0F2FE" strokeWidth="3.6" strokeLinecap="round" fill="none" />
            {/* Cute smile */}
            <path d="M74 67 Q80 73 86 67" stroke="#BAE6FD" strokeWidth="3" strokeLinecap="round" fill="none" />
            {/* Visor shine */}
            <path d="M60 46 Q68 42 74 44" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" opacity="0.5" fill="none" />
            {/* Left arm supporting laptop */}
            <circle cx="62" cy="112" r="10" fill="#E2E8F0" stroke="#0F172A" strokeWidth="3.5" />
            {/* Laptop glowing lid */}
            <g transform="rotate(-12 108 118)">
              <rect x="78" y="96" width="58" height="38" rx="7" fill="#6366F1" stroke="#0F172A" strokeWidth="3.5" />
              <rect x="82" y="100" width="50" height="30" rx="5" fill="#818CF8" />
              {/* Tiny white rocket emblem */}
              <path d="M107 106 C113 110, 114 118, 107 124 C100 118, 101 110, 107 106 Z" fill="#FFFFFF" />
              <circle cx="107" cy="114" r="2.2" fill="#4F46E5" />
              {/* Laptop base */}
              <rect x="70" y="132" width="66" height="8" rx="4" fill="#E2E8F0" stroke="#0F172A" strokeWidth="3" />
            </g>
            </svg>
          )}
        </div>
      )}
    </div>
  );
}

// Distribute participants inside concentric radar rings using polar math.
// Caps visible individual dots at 48 (4 well-spaced rings) so 100+ players stay crisp & 60fps smooth.
const MAX_RADAR_AVATARS = 48;

function computeRadarPositions(count, compact) {
  if (count <= 0) return { positions: [], pixelSize: compact ? 48 : 54, showLabels: true };

  let pixelSize;
  if (count <= 4) pixelSize = compact ? 48 : 56;
  else if (count <= 8) pixelSize = compact ? 40 : 48;
  else if (count <= 14) pixelSize = compact ? 34 : 40;
  else if (count <= 22) pixelSize = compact ? 28 : 34;
  else if (count <= 32) pixelSize = compact ? 24 : 28;
  else pixelSize = compact ? 18 : 22;

  const showLabels = count <= 12;

  // Ring capacities & radii (% from center 50,50 — stays strictly inside 50% outer circle border)
  let rings;
  if (count <= 6) {
    rings = [{ radius: 33, cap: count, offset: -90 }];
  } else if (count <= 14) {
    const inner = Math.min(5, Math.ceil(count * 0.4));
    rings = [
      { radius: 26, cap: inner, offset: -90 },
      { radius: 41, cap: count - inner, offset: -54 },
    ];
  } else if (count <= 30) {
    const r1 = Math.ceil(count * 0.22);
    const r2 = Math.ceil(count * 0.34);
    rings = [
      { radius: 22, cap: r1, offset: -90 },
      { radius: 33, cap: r2, offset: -65 },
      { radius: 44, cap: count - r1 - r2, offset: -80 },
    ];
  } else {
    const r1 = Math.round(count * 0.14);
    const r2 = Math.round(count * 0.22);
    const r3 = Math.round(count * 0.29);
    const r4 = count - r1 - r2 - r3;
    rings = [
      { radius: 20, cap: r1, offset: -90 },
      { radius: 28.5, cap: r2, offset: -72 },
      { radius: 37, cap: r3, offset: -84 },
      { radius: 45, cap: r4, offset: -68 },
    ];
  }

  const positions = [];
  for (const ring of rings) {
    if (ring.cap <= 0) continue;
    const step = 360 / ring.cap;
    for (let i = 0; i < ring.cap; i += 1) {
      const deg = ring.offset + i * step;
      const rad = (deg * Math.PI) / 180;
      const x = 50 + Math.cos(rad) * ring.radius;
      const y = 50 + Math.sin(rad) * ring.radius;
      positions.push({
        x,
        y,
        delay: `${(positions.length * 240) % 2400}ms`,
      });
    }
  }

  return { positions, pixelSize, showLabels };
}

export function RadarWaitingStage({
  participants = [],
  totalCount = 0,
  selfId = null,
  newJoinIds = null,
  centerLabel = "0",
  centerSub = "Peserta",
  footer = null,
  compact = false,
  frameless = false,
}) {
  const ordered = useMemo(() => {
    const list = Array.isArray(participants) ? [...participants] : [];
    if (selfId) {
      const idx = list.findIndex((p) => p.id === selfId);
      if (idx > 0) {
        const [me] = list.splice(idx, 1);
        list.unshift(me);
      }
    }
    return list;
  }, [participants, selfId]);

  const visibleOrdered = useMemo(
    () => ordered.slice(0, MAX_RADAR_AVATARS),
    [ordered]
  );
  const hiddenCount = Math.max(0, Math.max(totalCount || 0, ordered.length) - visibleOrdered.length);
  const disableFloatAnim = visibleOrdered.length > 30;

  const { positions, pixelSize, showLabels } = useMemo(
    () => computeRadarPositions(visibleOrdered.length, compact && !frameless),
    [visibleOrdered.length, compact, frameless]
  );

  // Generously scale up radar circle when fullscreen so the cosmic stage feels balanced & dramatic
  const isExpanded = frameless && !compact;
  const radarSizeCls = isExpanded
    ? "h-[min(52vh,440px)] w-[min(52vh,440px)] sm:h-[min(56vh,500px)] sm:w-[min(56vh,500px)] lg:h-[min(60vh,560px)] lg:w-[min(60vh,560px)] transition-all duration-500 ease-out"
    : compact && !frameless
    ? "h-[280px] w-[280px] sm:h-[330px] sm:w-[330px] transition-all duration-500 ease-out"
    : "h-[296px] w-[296px] sm:h-[350px] sm:w-[350px] lg:h-[380px] lg:w-[380px] transition-all duration-500 ease-out";

  const displayCenterLabel = centerLabel !== undefined && centerLabel !== null
    ? centerLabel
    : String(Math.max(totalCount || 0, ordered.length));

  const wrapperCls = frameless
    ? "relative flex flex-1 w-full flex-col items-center justify-center overflow-hidden text-white px-2 pb-4 pt-2 sm:px-4"
    : "relative flex flex-col items-center justify-center overflow-hidden rounded-[28px] border border-sky-300/20 text-white shadow-2xl p-5 sm:p-6";

  return (
    <div className={wrapperCls}>
      {!frameless && <QuizCurvedStageBackdrop showMascot={!compact} />}

      {/* Pure Concentric Radar Circle matching reference */}
      <div className={`relative z-10 mx-auto shrink-0 ${radarSizeCls}`}>
        {/* 3 Crisp Thin Concentric Icy-Blue Circles */}
        <div
          className="pointer-events-none absolute inset-0 rounded-full border"
          style={{ borderColor: "rgba(147, 197, 253, 0.24)" }}
        />
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 h-[68%] w-[68%] -translate-x-1/2 -translate-y-1/2 rounded-full border"
          style={{ borderColor: "rgba(147, 197, 253, 0.26)" }}
        />
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 h-[38%] w-[38%] -translate-x-1/2 -translate-y-1/2 rounded-full border"
          style={{ borderColor: "rgba(147, 197, 253, 0.28)" }}
        />

        {/* Thin Horizontal & Vertical Crosshair Axes */}
        <div
          className="pointer-events-none absolute left-1/2 top-0 h-full w-px -translate-x-1/2"
          style={{ backgroundColor: "rgba(147, 197, 253, 0.18)" }}
        />
        <div
          className="pointer-events-none absolute left-0 top-1/2 h-px w-full -translate-y-1/2"
          style={{ backgroundColor: "rgba(147, 197, 253, 0.18)" }}
        />

        {/* Rotating Cyan/Ice-Blue Glowing Sweep Wedge + Crisp Leading Line */}
        <div
          className="lq-radar-sweep pointer-events-none absolute left-1/2 top-1/2 h-full w-full rounded-full"
          style={{
            background:
              "conic-gradient(from 0deg, rgba(125,211,252,0.42) 0deg, rgba(56,189,248,0.18) 26deg, rgba(56,189,248,0.03) 76deg, transparent 96deg, transparent 360deg)",
          }}
        >
          {/* Bright leading edge line at 0deg (top-center extending upward from center) */}
          <div
            className="absolute left-1/2 top-0 h-1/2 w-[2px] -translate-x-1/2"
            style={{
              background:
                "linear-gradient(to top, rgba(186,230,253,0.4), rgba(125,211,252,0.98))",
              boxShadow: "0 0 10px rgba(125,211,252,0.8)",
            }}
          />
        </div>

        {/* Center Solid White Orb displaying Live Count & "Peserta" */}
        <div className="absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2">
          <div
            className={`flex flex-col items-center justify-center rounded-full bg-white text-[#0F1B4C] shadow-[0_14px_38px_rgba(2,6,23,0.48)] transition-all duration-500 ease-out ${
              isExpanded
                ? "h-[116px] w-[116px] sm:h-[132px] sm:w-[132px] lg:h-[146px] lg:w-[146px]"
                : compact && !frameless
                ? "h-[88px] w-[88px] sm:h-[98px] sm:w-[98px]"
                : "h-[96px] w-[96px] sm:h-[112px] sm:w-[112px]"
            }`}
          >
            <span
              className={`font-black leading-none tracking-tight tabular-nums ${
                isExpanded ? "text-4xl sm:text-5xl lg:text-[54px]" : "text-3xl sm:text-4xl"
              }`}
            >
              {displayCenterLabel}
            </span>
            {centerSub && (
              <span
                className={`mt-1 font-semibold text-slate-600 ${
                  isExpanded ? "text-xs sm:text-sm lg:text-[15px]" : "text-xs sm:text-[13px]"
                }`}
              >
                {centerSub}
              </span>
            )}
          </div>
        </div>

        {/* Joined Participants Auto-Scaled Strictly INSIDE the Radar Circle (capped cleanly for 100+ players) */}
        {visibleOrdered.map((p, idx) => {
          const slot = positions[idx];
          if (!slot) return null;
          const isMe = selfId && p.id === selfId;
          const isNew = newJoinIds?.has?.(p.id);
          const disconnected = p.connection_status === "DISCONNECTED";
          return (
            <div
              key={p.id}
              style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
              title={p.team_name ? `${p.display_name} (${p.team_name})` : p.display_name}
              className="absolute z-30 -translate-x-1/2 -translate-y-1/2 transition-all duration-300"
            >
              <div className={`flex flex-col items-center gap-0.5 ${isNew ? "lq-pop-in" : ""}`}>
                <div
                  className={disableFloatAnim ? "relative" : "lq-avatar-float relative"}
                  style={disableFloatAnim ? undefined : { animationDelay: slot.delay }}
                >
                  <QuizPlayerAvatar
                    name={p.display_name}
                    avatarId={p.avatar_id}
                    avatarUrl={p.avatar_url}
                    pixelSize={pixelSize}
                    highlight={Boolean(isMe)}
                    className={disconnected ? "opacity-55 grayscale" : "shadow-[0_6px_18px_rgba(2,6,23,0.45)]"}
                  />
                  {pixelSize >= 32 && (
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 flex items-center justify-center rounded-full border-2 border-[#0F1B4C] shadow-xs ${
                        disconnected ? "bg-slate-400" : "bg-emerald-500"
                      } ${pixelSize >= 46 ? "h-4.5 w-4.5" : "h-3.5 w-3.5"}`}
                      title={disconnected ? "Terputus" : "Siap"}
                    >
                      {disconnected ? (
                        <WifiOff size={pixelSize >= 46 ? 9 : 7} className="text-white" />
                      ) : (
                        <Check size={pixelSize >= 46 ? 10 : 8} className="text-white" strokeWidth={3} />
                      )}
                    </span>
                  )}
                </div>
                {showLabels && (
                  <p className="max-w-[78px] truncate rounded-full bg-[#0B1538]/80 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white/95 backdrop-blur-xs sm:text-[11px]">
                    {isMe ? "Kamu" : p.display_name}
                  </p>
                )}
              </div>
            </div>
          );
        })}

        {hiddenCount > 0 && (
          <div className="pointer-events-none absolute -bottom-3 left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-full border border-sky-300/30 bg-[#0B1538]/90 px-3 py-1 text-[11px] font-bold text-sky-100 shadow-lg backdrop-blur-xs tabular-nums">
            +{hiddenCount} peserta lainnya di lobi
          </div>
        )}
      </div>

      {/* Footer Status & Emerald CTA */}
      {footer && (
        <div className="relative z-20 mt-5 w-full max-w-md text-center sm:mt-6">
          {footer}
        </div>
      )}
    </div>
  );
}

// Compact Live Standing strip for Host & Participant during active questions
export function LiveStandingStrip({ entries = [], selfId = null, maxItems = 5 }) {
  const list = Array.isArray(entries) ? entries.slice(0, maxItems) : [];
  if (list.length === 0) return null;

  return (
    <div
      className="rounded-2xl border border-white/12 bg-white/[0.07] px-3.5 py-2.5 text-white backdrop-blur-xs"
      data-testid="live-standing-strip"
    >
      <div className="mb-2 flex items-center justify-between gap-2 text-[11px] font-bold text-sky-200/90">
        <span className="inline-flex items-center gap-1.5">
          <Trophy size={12} className="text-amber-400" />
          Live Standing
        </span>
        <span className="tabular-nums text-white/65">Top {list.length}</span>
      </div>
      <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
        {list.map((p) => {
          const isMe = selfId && p.id === selfId;
          const rankColor =
            p.current_rank === 1
              ? "text-amber-300"
              : p.current_rank === 2
              ? "text-sky-200"
              : p.current_rank === 3
              ? "text-rose-300"
              : "text-white/65";
          return (
            <div
              key={p.id}
              className={`flex shrink-0 items-center gap-2 rounded-full border px-2.5 py-1 transition-all ${
                isMe
                  ? "border-amber-300/70 bg-amber-400/15"
                  : "border-white/10 bg-white/[0.06]"
              }`}
            >
              <span className={`text-[11px] font-black tabular-nums ${rankColor}`}>
                #{p.current_rank}
              </span>
              <QuizPlayerAvatar
                name={p.display_name}
                avatarId={p.avatar_id}
                avatarUrl={p.avatar_url}
                size="xs"
                highlight={p.current_rank === 1}
                className="h-6 w-6 border"
              />
              <span className="max-w-[84px] truncate text-xs font-bold text-white">
                {isMe ? "Kamu" : p.display_name}
              </span>
              <span className="text-[11px] font-extrabold tabular-nums text-sky-200">
                {Number(p.total_score || 0).toLocaleString("id-ID")}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Celebratory / Playful Emoji Feedback Popup (Correct / Wrong — ZERO answer key reveal)
const CORRECT_EMOJIS = ["🎉", "🥳", "🔥", "🚀", "🤩", "💯"];
const WRONG_EMOJIS = ["😅", "😢", "🙈", "😬", "💔"];
const BURST_DOTS = [
  { bx: "-78px", by: "-58px", color: "bg-emerald-300", delay: "0ms" },
  { bx: "82px", by: "-52px", color: "bg-amber-300", delay: "40ms" },
  { bx: "-92px", by: "14px", color: "bg-sky-300", delay: "70ms" },
  { bx: "96px", by: "22px", color: "bg-rose-300", delay: "20ms" },
  { bx: "-46px", by: "-84px", color: "bg-yellow-300", delay: "60ms" },
  { bx: "48px", by: "-86px", color: "bg-cyan-300", delay: "90ms" },
  { bx: "-62px", by: "66px", color: "bg-fuchsia-300", delay: "50ms" },
  { bx: "66px", by: "68px", color: "bg-emerald-400", delay: "30ms" },
];

export function AnswerFeedbackPopup({ feedback, onClose }) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!feedback) return undefined;
    const t = setTimeout(() => {
      if (onCloseRef.current) onCloseRef.current();
    }, 2000);
    return () => clearTimeout(t);
  }, [feedback?.id]);

  if (!feedback) return null;

  const isCorrect = Boolean(feedback.isCorrect);
  const emoji =
    feedback.emoji ||
    (isCorrect
      ? CORRECT_EMOJIS[(feedback.id || 0) % CORRECT_EMOJIS.length]
      : WRONG_EMOJIS[(feedback.id || 0) % WRONG_EMOJIS.length]);

  const points = Number(feedback.pointsEarned || 0);
  const streak = Number(feedback.streak || 0);

  const portalTarget =
    typeof document !== "undefined" ? document.fullscreenElement || document.body : null;
  if (!portalTarget) return null;

  return createPortal(
    <div
      className="pointer-events-none fixed inset-0 z-[160] flex items-center justify-center p-4"
      role="status"
      aria-live="polite"
      data-testid="answer-feedback-popup"
    >
      <div className="pointer-events-none absolute inset-0 bg-[#050B24]/45 backdrop-blur-[2px]" />

      <div
        className={`relative flex w-full max-w-xs flex-col items-center rounded-[32px] border px-7 py-7 text-center shadow-2xl ${
          isCorrect
            ? "lq-emoji-pop border-emerald-300/45 bg-gradient-to-b from-[#0D2E42]/95 via-[#0F244D]/95 to-[#0B1538]/95 text-white shadow-[0_24px_70px_rgba(16,185,129,0.35)]"
            : "lq-emoji-shake border-rose-300/40 bg-gradient-to-b from-[#3A1734]/95 via-[#221A4C]/95 to-[#0B1538]/95 text-white shadow-[0_24px_70px_rgba(244,63,94,0.3)]"
        }`}
      >
        {/* Radial burst particles for correct answer */}
        {isCorrect && (
          <div className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0" aria-hidden="true">
            {BURST_DOTS.map((d, i) => (
              <span
                key={i}
                className={`lq-burst-dot absolute -left-1.5 -top-1.5 h-3 w-3 rounded-full ${d.color}`}
                style={{
                  ["--lq-bx"]: d.bx,
                  ["--lq-by"]: d.by,
                  animationDelay: d.delay,
                }}
              />
            ))}
          </div>
        )}

        {/* Halo Emoji Bubble */}
        <div
          className={`relative mb-3 flex h-24 w-24 items-center justify-center rounded-full border-4 text-5xl shadow-lg ${
            isCorrect
              ? "border-emerald-300/70 bg-emerald-400/20 shadow-[0_0_32px_rgba(52,211,153,0.45)]"
              : "border-rose-300/60 bg-rose-400/20 shadow-[0_0_28px_rgba(251,113,133,0.35)]"
          }`}
        >
          <span role="img" aria-label={isCorrect ? "Benar" : "Salah"}>
            {emoji}
          </span>
        </div>

        <p
          className={`text-2xl font-black tracking-tight ${
            isCorrect ? "text-emerald-300" : "text-rose-300"
          }`}
        >
          {feedback.headline ||
            (isCorrect
              ? streak >= 3
                ? `STREAK ${streak}×! 🔥`
                : streak === 2
                ? "BENAR BERUNTUN!"
                : "BENAR!"
              : "KURANG TEPAT!")}
        </p>

        {isCorrect ? (
          <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-emerald-400/20 px-4 py-1.5 text-lg font-black tabular-nums text-white ring-1 ring-emerald-300/40">
            <Diamond size={16} className="fill-sky-300 text-sky-200" />
            <span>+{points.toLocaleString("id-ID")} poin</span>
            {feedback.doublePointsApplied && (
              <span className="ml-1 inline-flex items-center gap-0.5 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black text-slate-950">
                <Zap size={10} /> 2×
              </span>
            )}
          </div>
        ) : (
          <p className="mt-1.5 text-xs font-semibold text-sky-100/85">
            {feedback.subtext || "Tetap semangat di soal berikutnya!"}
          </p>
        )}
      </div>
    </div>,
    portalTarget
  );
}

export function JoinAnnouncementBanner({ notice }) {
  if (!notice?.name) return null;
  const portalTarget =
    typeof document !== "undefined" ? document.fullscreenElement || document.body : null;
  if (!portalTarget) return null;

  return createPortal(
    <div
      key={notice.id}
      className="pointer-events-none fixed inset-x-0 bottom-7 z-[155] flex justify-center px-4"
      role="status"
      aria-live="polite"
      data-testid="lobby-join-announcement"
    >
      <div className="lq-card-enter inline-flex max-w-full items-center gap-3 rounded-full border border-emerald-300/40 bg-[#0F1F4D]/92 px-4 py-2 pr-5 text-white shadow-[0_14px_40px_rgba(3,7,28,0.65)] backdrop-blur-md">
        <QuizPlayerAvatar
          name={notice.name}
          avatarId={notice.avatarId}
          avatarUrl={notice.avatarUrl}
          size="sm"
          highlight
        />
        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)] animate-pulse" />
        <p className="truncate text-sm font-bold tracking-tight">
          <span className="font-extrabold text-emerald-300">{notice.name}</span>{" "}
          <span className="text-white/95">Telah Bergabung</span>
        </p>
      </div>
    </div>,
    portalTarget
  );
}

function LaurelRankBadge({ rank, muted = false }) {
  return (
    <div className={`relative flex flex-col items-center justify-center ${muted ? "opacity-35" : ""}`}>
      <div className="mb-0.5 flex items-center gap-1 opacity-90">
        <span className="h-1 w-1 rounded-full bg-white" />
        <span className="h-1.5 w-1.5 rounded-full bg-white" />
        <span className="h-1 w-1 rounded-full bg-white" />
      </div>
      <div className="relative flex items-center justify-center">
        <svg
          viewBox="0 0 88 52"
          className="h-11 w-20 text-white/90"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M20 42 C10 34, 8 20, 18 10 M16 36 C12 31, 13 24, 17 20 M24 44 C18 40, 15 34, 18 28"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M68 42 C78 34, 80 20, 70 10 M72 36 C76 31, 75 24, 71 20 M64 44 C70 40, 73 34, 70 28"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
        <span className="absolute text-3xl font-black tracking-tight text-white drop-shadow-xs sm:text-4xl">
          {rank}
        </span>
      </div>
    </div>
  );
}

const CELEBRATION_PALETTES = [
  ["#FDE047", "#FBBF24", "#FFFBEB"], // gold
  ["#FB7185", "#F43F5E", "#FFE4E6"], // rose
  ["#38BDF8", "#7DD3FC", "#E0F2FE"], // sky
  ["#34D399", "#6EE7B7", "#ECFDF5"], // emerald
  ["#C084FC", "#E879F9", "#F5D0FE"], // violet
  ["#FB923C", "#FDBA74", "#FFF7ED"], // amber-orange
];

const CONFETTI_COLORS = [
  "#FDE047",
  "#FBBF24",
  "#FB7185",
  "#38BDF8",
  "#34D399",
  "#C084FC",
  "#FB923C",
  "#FFFFFF",
];

function PodiumCelebrationCanvas({ active = false }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!active) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let dpr = 1;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(canvas);
    else window.addEventListener("resize", resize);

    // Reduced-motion fallback: static crisp festive sparkles
    if (prefersReduced) {
      for (let i = 0; i < 48; i += 1) {
        const x = Math.random() * width;
        const y = Math.random() * height * 0.72;
        ctx.fillStyle = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
        ctx.globalAlpha = 0.7;
        ctx.fillRect(x, y, 6, 4);
      }
      ctx.globalAlpha = 1;
      return () => {
        if (ro) ro.disconnect();
        else window.removeEventListener("resize", resize);
      };
    }

    const rockets = [];
    const sparks = [];
    const confetti = [];
    let rafId = 0;
    let lastTime = performance.now();
    let elapsedMs = 0;
    let nextRocketMs = 60;
    let nextCannonMs = 3400;
    let burstSfxCount = 0;

    const pickFireworkTargetX = () => {
      // Frame the left & right sky dramatically so center header text stays ultra-readable
      const lane = Math.random();
      if (lane < 0.44) return width * (0.09 + Math.random() * 0.25);
      if (lane < 0.88) return width * (0.66 + Math.random() * 0.25);
      return width * (0.36 + Math.random() * 0.28);
    };

    const launchRocket = (customX = null, customTargetY = null) => {
      const targetX = customX !== null ? customX : pickFireworkTargetX();
      const targetY =
        customTargetY !== null ? customTargetY : height * (0.12 + Math.random() * 0.28);
      const startX = targetX + (Math.random() - 0.5) * 90;
      const startY = height * (0.72 + Math.random() * 0.24);
      const travelTime = 0.55 + Math.random() * 0.22;
      const gravity = 340;
      const palette =
        CELEBRATION_PALETTES[Math.floor(Math.random() * CELEBRATION_PALETTES.length)];
      rockets.push({
        x: startX,
        y: startY,
        vx: (targetX - startX) / travelTime,
        vy: (targetY - startY - 0.5 * gravity * travelTime * travelTime) / travelTime,
        gravity,
        targetY,
        life: travelTime,
        age: 0,
        palette,
        trail: [],
      });
    };

    const explodeRocket = (x, y, palette) => {
      const count = 42 + Math.floor(Math.random() * 20);
      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.14;
        const ringFactor = i % 3 === 0 ? 0.55 + Math.random() * 0.25 : 0.92 + Math.random() * 0.35;
        const speed = (115 + Math.random() * 140) * ringFactor;
        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          color: palette[i % palette.length],
          size: i % 3 === 0 ? 2.2 : 2.8 + Math.random() * 1.4,
          alpha: 1,
          life: 0.9 + Math.random() * 0.65,
          age: 0,
          twinkle: Math.random() * Math.PI * 2,
          prevX: x,
          prevY: y,
        });
      }
      // Subtle celebratory flash halo
      sparks.push({
        x,
        y,
        vx: 0,
        vy: 0,
        color: palette[2],
        size: 58,
        alpha: 0.28,
        life: 0.26,
        age: 0,
        isHalo: true,
      });
      // Keep audio exciting on opening bursts without spamming continuously
      if (burstSfxCount < 4) {
        burstSfxCount += 1;
        playQuizSfx("firework");
      }
      if (sparks.length > 360) sparks.splice(0, sparks.length - 360);
    };

    const fireConfettiCannon = (side = "both", countPerSide = 36) => {
      const sides = side === "both" ? ["left", "right"] : [side];
      sides.forEach((s) => {
        const originX = s === "left" ? width * 0.03 : width * 0.97;
        const originY = height * (0.64 + Math.random() * 0.12);
        for (let i = 0; i < countPerSide; i += 1) {
          const baseAngle = s === "left" ? -Math.PI * 0.31 : -Math.PI * 0.69;
          const angle = baseAngle + (Math.random() - 0.5) * 0.68;
          const speed = 280 + Math.random() * 340;
          confetti.push({
            x: originX,
            y: originY,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            w: 7 + Math.random() * 7,
            h: 4 + Math.random() * 4,
            color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
            tilt: Math.random() * Math.PI * 2,
            tiltSpeed: (Math.random() - 0.5) * 11,
            rot: Math.random() * Math.PI * 2,
            rotSpeed: (Math.random() - 0.5) * 8,
            gravity: 250 + Math.random() * 110,
            swayFreq: 2.2 + Math.random() * 2.5,
            swayAmp: 18 + Math.random() * 24,
            age: 0,
            life: 4.5 + Math.random() * 2.2,
          });
        }
      });
      if (confetti.length > 260) confetti.splice(0, confetti.length - 260);
    };

    const spawnAmbientConfetti = (count = 1) => {
      for (let i = 0; i < count; i += 1) {
        confetti.push({
          x: Math.random() * width,
          y: -14,
          vx: (Math.random() - 0.5) * 45,
          vy: 55 + Math.random() * 70,
          w: 7 + Math.random() * 6,
          h: 3.5 + Math.random() * 4,
          color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
          tilt: Math.random() * Math.PI * 2,
          tiltSpeed: (Math.random() - 0.5) * 9,
          rot: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() - 0.5) * 5,
          gravity: 16 + Math.random() * 22,
          swayFreq: 2 + Math.random() * 2.2,
          swayAmp: 22 + Math.random() * 28,
          age: 0,
          life: 6 + Math.random() * 3,
        });
      }
      if (confetti.length > 260) confetti.splice(0, confetti.length - 260);
    };

    // Grand instant opening salvo — fireworks burst immediately at frame 0 (no wait for rockets to climb!)
    const salvoTimers = [];
    explodeRocket(width * 0.19, height * 0.25, CELEBRATION_PALETTES[0]);
    explodeRocket(width * 0.81, height * 0.23, CELEBRATION_PALETTES[1]);
    salvoTimers.push(
      setTimeout(() => {
        if (canvasRef.current) explodeRocket(width * 0.29, height * 0.17, CELEBRATION_PALETTES[2]);
      }, 170),
      setTimeout(() => {
        if (canvasRef.current) explodeRocket(width * 0.72, height * 0.19, CELEBRATION_PALETTES[4]);
      }, 310)
    );
    launchRocket(width * 0.15, height * 0.28);
    launchRocket(width * 0.85, height * 0.26);
    fireConfettiCannon("both", 46);
    spawnAmbientConfetti(32);

    const frame = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsedMs += dt * 1000;

      ctx.clearRect(0, 0, width, height);

      // Periodic festive fireworks & confetti bursts
      if (elapsedMs >= nextRocketMs) {
        launchRocket();
        if (Math.random() < 0.38) {
          launchRocket(pickFireworkTargetX(), height * (0.14 + Math.random() * 0.22));
        }
        nextRocketMs = elapsedMs + 780 + Math.random() * 680;
      }

      if (elapsedMs >= nextCannonMs) {
        fireConfettiCannon(Math.random() < 0.55 ? "both" : Math.random() < 0.5 ? "left" : "right", 24);
        nextCannonMs = elapsedMs + 3400 + Math.random() * 1600;
      }

      if (Math.random() < 0.42 && confetti.length < 180) {
        spawnAmbientConfetti(1);
      }

      // Draw rising rockets
      for (let i = rockets.length - 1; i >= 0; i -= 1) {
        const r = rockets[i];
        r.age += dt;
        r.trail.push({ x: r.x, y: r.y });
        if (r.trail.length > 9) r.trail.shift();
        r.vy += r.gravity * dt;
        r.x += r.vx * dt;
        r.y += r.vy * dt;

        for (let t = 0; t < r.trail.length; t += 1) {
          const pt = r.trail[t];
          const f = (t + 1) / r.trail.length;
          ctx.fillStyle = r.palette[2];
          ctx.globalAlpha = f * 0.55;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, f * 2.5, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.globalAlpha = 1;
        ctx.fillStyle = r.palette[0];
        ctx.beginPath();
        ctx.arc(r.x, r.y, 3.2, 0, Math.PI * 2);
        ctx.fill();

        if (r.age >= r.life || r.vy >= 20) {
          explodeRocket(r.x, r.y, r.palette);
          rockets.splice(i, 1);
        }
      }

      // Draw firework sparks & halos
      for (let i = sparks.length - 1; i >= 0; i -= 1) {
        const s = sparks[i];
        s.age += dt;
        if (s.age >= s.life) {
          sparks.splice(i, 1);
          continue;
        }
        const p = s.age / s.life;

        if (s.isHalo) {
          const grad = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.size * (0.4 + p));
          grad.addColorStop(0, s.color);
          grad.addColorStop(1, "rgba(255,255,255,0)");
          ctx.globalAlpha = (1 - p) * s.alpha;
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size * (0.4 + p), 0, Math.PI * 2);
          ctx.fill();
          continue;
        }

        s.prevX = s.x;
        s.prevY = s.y;
        const drag = Math.pow(0.24, dt);
        s.vx *= drag;
        s.vy = s.vy * drag + 165 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;

        const twinkle = p > 0.55 ? 0.55 + 0.45 * Math.sin(s.twinkle + s.age * 28) : 1;
        const alpha = Math.max(0, (1 - p * p) * twinkle);

        ctx.strokeStyle = s.color;
        ctx.globalAlpha = alpha * 0.72;
        ctx.lineWidth = s.size * 0.85;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(s.prevX, s.prevY);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();

        ctx.fillStyle = s.color;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * 0.68, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw tumbling confetti ribbons
      for (let i = confetti.length - 1; i >= 0; i -= 1) {
        const c = confetti[i];
        c.age += dt;
        if (c.age >= c.life || c.y > height + 30) {
          confetti.splice(i, 1);
          continue;
        }
        const drag = Math.pow(0.45, dt);
        c.vx *= drag;
        c.vy = Math.min(220, c.vy * (c.vy < 0 ? Math.pow(0.32, dt) : 0.992) + c.gravity * dt);
        c.x += (c.vx + Math.sin(c.age * c.swayFreq) * c.swayAmp) * dt;
        c.y += c.vy * dt;
        c.tilt += c.tiltSpeed * dt;
        c.rot += c.rotSpeed * dt;

        const p = c.age / c.life;
        const alpha = p > 0.82 ? Math.max(0, (1 - p) / 0.18) : 0.95;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.scale(1, Math.cos(c.tilt));
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
        ctx.restore();
      }

      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      salvoTimers.forEach((id) => clearTimeout(id));
      cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      else window.removeEventListener("resize", resize);
    };
  }, [active]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 z-0 h-full w-full"
      aria-hidden="true"
    />
  );
}

export function LeaderboardPodiumStage({
  title = "Podium Pemenang",
  subtitle = "",
  entries = [],
  selfId = null,
  celebrate = false,
  showAll = false,
  onToggleShowAll = null,
  footer = null,
  fullscreen = false,
}) {
  const top3 = entries.slice(0, 3);
  const rest = showAll ? entries.slice(3) : entries.slice(3, 10);

  // Suspenseful slow reveal choreography on Final Podium (celebrate === true)
  const [revealStep, setRevealStep] = useState(() => (celebrate && entries.length > 0 ? 0 : 4));

  useEffect(() => {
    if (!celebrate || entries.length === 0) {
      setRevealStep(4);
      return undefined;
    }

    setRevealStep(0);
    const timers = [];

    if (entries.length >= 3) {
      playQuizSfx("drumroll");
      timers.push(
        setTimeout(() => {
          setRevealStep(1);
          playQuizSfx("podium_step");
        }, 850)
      );
      timers.push(
        setTimeout(() => {
          setRevealStep(2);
          playQuizSfx("podium_step");
        }, 1700)
      );
      timers.push(
        setTimeout(() => {
          setRevealStep(4);
          playQuizSfx("fanfare");
          setQuizBgmMood("podium");
        }, 2600)
      );
    } else if (entries.length === 2) {
      playQuizSfx("drumroll_short");
      timers.push(
        setTimeout(() => {
          setRevealStep(2);
          playQuizSfx("podium_step");
        }, 850)
      );
      timers.push(
        setTimeout(() => {
          setRevealStep(4);
          playQuizSfx("fanfare");
          setQuizBgmMood("podium");
        }, 1700)
      );
    } else {
      playQuizSfx("drumroll_short");
      timers.push(
        setTimeout(() => {
          setRevealStep(4);
          playQuizSfx("fanfare");
          setQuizBgmMood("podium");
        }, 1100)
      );
    }

    return () => {
      timers.forEach((id) => clearTimeout(id));
    };
  }, [celebrate, entries.length]);

  const isSlotRevealed = (rank) => {
    if (!celebrate) return true;
    if (rank === 3) return revealStep >= 1;
    if (rank === 2) return revealStep >= 2;
    if (rank === 1) return revealStep >= 3;
    return revealStep >= 4;
  };

  // Visual podium order: #2 (left), #1 (center), #3 (right)
  const podiumSlots = [
    {
      entry: top3[1],
      rank: 2,
      heightCls: fullscreen ? "h-36 sm:h-48 lg:h-56" : "h-28 sm:h-36",
      topCapCls: "from-sky-100 to-sky-300",
      bodyCls: "from-sky-400/95 via-indigo-500/90 to-indigo-900/80",
      glowCls: "shadow-[0_10px_40px_rgba(56,189,248,0.28)]",
      ringCls: "ring-sky-300/45",
    },
    {
      entry: top3[0],
      rank: 1,
      heightCls: fullscreen ? "h-52 sm:h-68 lg:h-80" : "h-40 sm:h-52",
      topCapCls: "from-yellow-200 to-amber-400",
      bodyCls: "from-amber-400 via-orange-500 to-amber-900/85",
      glowCls: "shadow-[0_14px_55px_rgba(251,191,36,0.42)]",
      ringCls: "ring-amber-300/60",
    },
    {
      entry: top3[2],
      rank: 3,
      heightCls: fullscreen ? "h-28 sm:h-36 lg:h-44" : "h-24 sm:h-32",
      topCapCls: "from-rose-200 to-orange-300",
      bodyCls: "from-rose-400 via-orange-500/90 to-rose-950/85",
      glowCls: "shadow-[0_10px_36px_rgba(251,113,133,0.28)]",
      ringCls: "ring-rose-300/45",
    },
  ];

  const showChampionFx = !celebrate || revealStep >= 3;

  return (
    <div
      className={`relative isolate flex flex-col justify-center overflow-hidden text-white transition-all duration-500 ease-out ${
        fullscreen
          ? "min-h-full w-full flex-1 rounded-none border-0 px-5 py-8 sm:px-10 sm:py-10 lg:px-14"
          : "rounded-[32px] border border-sky-300/20 p-5 shadow-2xl sm:p-8"
      }`}
      style={{
        background: fullscreen
          ? "transparent"
          : "radial-gradient(ellipse at 50% 24%, #1C3378 0%, #122154 48%, #0B1538 100%)",
      }}
    >
      {/* Subtle Cosmic Stars & Planet matching Radar Theme */}
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
        {COSMIC_STARS.slice(0, 6).map((s, idx) => (
          <FourPointStar
            key={idx}
            size={s.size - 2}
            className="lq-twinkle absolute text-sky-200/35"
            style={{ left: s.left, top: s.top, animationDelay: s.delay }}
          />
        ))}
        <svg
          viewBox="0 0 220 150"
          className="absolute -right-10 top-[26%] h-28 w-44 opacity-25 sm:h-36 sm:w-52"
        >
          <ellipse
            cx="110"
            cy="75"
            rx="94"
            ry="22"
            fill="none"
            stroke="#60A5FA"
            strokeWidth="12"
            transform="rotate(-14 110 75)"
            opacity="0.65"
          />
          <circle cx="110" cy="75" r="46" fill="#2A428A" />
        </svg>
      </div>

      {/* Festive Fireworks & Confetti Cannons behind Podium & Text (z-0) */}
      <PodiumCelebrationCanvas active={celebrate && showChampionFx && entries.length > 0} />

      {/* Centered Cosmic Header (z-10) */}
      <div className="relative z-10 text-center">
        <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-400/15 px-3.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-200">
          <Trophy size={12} />
          <span>{celebrate ? "Hasil Akhir Kuis" : "Klasemen Sementara"}</span>
        </div>
        <h2
          className={`font-black tracking-tight text-white drop-shadow-xs ${
            fullscreen ? "text-3xl sm:text-4xl lg:text-5xl" : "text-2xl sm:text-3xl lg:text-4xl"
          }`}
        >
          {title}
        </h2>
        {subtitle && (
          <p className={`mt-1.5 font-medium text-sky-200/80 ${fullscreen ? "text-sm sm:text-base" : "text-xs sm:text-sm"}`}>
            {subtitle}
          </p>
        )}

        {/* Suspense drumroll indicator while revealing */}
        {celebrate && revealStep < 3 && entries.length > 0 && (
          <div className="mt-3.5 inline-flex items-center gap-2 rounded-full border border-sky-300/35 bg-sky-400/15 px-4 py-1.5 text-xs font-bold text-sky-100 animate-pulse">
            <Sparkles size={13} className="text-amber-300" />
            <span>
              {revealStep === 0
                ? "Menghitung perolehan akhir..."
                : revealStep === 1
                ? "Siapa di posisi kedua?"
                : "Dan sang Juara Pertama adalah..."}
            </span>
          </div>
        )}
      </div>

      {/* Glossy 3D Podium Stage on Cosmic Navy (z-10) */}
      {top3.length === 0 ? (
        <div className="relative z-10 py-14 text-center text-sm text-sky-100/75">
          Belum ada skor peserta yang tercatat.
        </div>
      ) : (
        <div
          className={`relative z-10 mx-auto grid w-full grid-cols-3 items-end ${
            fullscreen ? "mt-10 max-w-4xl gap-5 sm:gap-8" : "mt-8 max-w-2xl gap-3 sm:gap-5"
          }`}
        >
          {podiumSlots.map(({ entry, rank, heightCls, topCapCls, bodyCls, glowCls, ringCls }) => {
            const revealed = isSlotRevealed(rank);
            return (
              <div key={rank} className="flex flex-col items-center">
                {entry ? (
                  <>
                    <div
                      className={`mb-3 flex flex-col items-center text-center transition-all duration-500 ease-out ${
                        revealed
                          ? "opacity-100 translate-y-0 scale-100"
                          : "opacity-0 translate-y-4 scale-95 pointer-events-none"
                      }`}
                    >
                      {rank === 1 && (
                        <Crown
                          size={fullscreen ? 36 : 26}
                          className="mb-1.5 fill-amber-300 text-amber-300 drop-shadow-[0_0_16px_rgba(251,191,36,0.8)]"
                          aria-hidden="true"
                        />
                      )}
                      <div className={revealed ? "lq-avatar-float" : ""}>
                        <QuizPlayerAvatar
                          name={entry.display_name}
                          avatarId={entry.avatar_id}
                          avatarUrl={entry.avatar_url}
                          pixelSize={
                            fullscreen
                              ? rank === 1
                                ? 108
                                : 84
                              : null
                          }
                          size={rank === 1 ? "lg" : "md"}
                          highlight={rank === 1 || (selfId && entry.id === selfId)}
                          className={`ring-4 ${ringCls} shadow-xl`}
                        />
                      </div>
                      <p
                        className={`mt-2.5 truncate font-extrabold text-white drop-shadow-xs ${
                          fullscreen ? "max-w-[180px] text-sm sm:text-base lg:text-lg" : "max-w-[125px] text-xs sm:text-sm"
                        }`}
                      >
                        {entry.display_name}
                        {selfId && entry.id === selfId ? " (Kamu)" : ""}
                      </p>
                      <p
                        className={`mt-1 inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/10 font-bold tabular-nums text-sky-100 backdrop-blur-xs ${
                          fullscreen ? "px-3.5 py-1 text-sm" : "px-2.5 py-0.5 text-xs"
                        }`}
                      >
                        <Diamond size={fullscreen ? 13 : 11} className="fill-sky-300 text-sky-200" />
                        {Number(entry.total_score || 0).toLocaleString("id-ID")}
                      </p>
                    </div>

                    {/* Glossy 3D Cosmic Pedestal Block */}
                    <div
                      className={`flex w-full flex-col overflow-hidden rounded-t-2xl border border-b-0 border-white/20 origin-bottom transition-all duration-500 ease-out ${glowCls} ${
                        revealed ? "opacity-100 scale-y-100" : "opacity-25 scale-y-[0.18]"
                      }`}
                    >
                      <div
                        className={`h-4 w-full bg-gradient-to-b ${topCapCls}`}
                        style={{ clipPath: "polygon(6% 0%, 94% 0%, 100% 100%, 0% 100%)" }}
                      />
                      <div
                        className={`relative flex w-full items-start justify-center bg-gradient-to-b pt-5 ${bodyCls} ${heightCls}`}
                      >
                        {/* Subtle top inner shine */}
                        <div className="pointer-events-none absolute inset-x-0 top-0 h-8 bg-gradient-to-b from-white/25 to-transparent" />
                        <LaurelRankBadge rank={rank} />
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex w-full flex-col overflow-hidden rounded-t-2xl border border-b-0 border-white/12 bg-white/[0.05] backdrop-blur-xs">
                    <div className={`flex w-full items-start justify-center pt-5 ${heightCls}`}>
                      <LaurelRankBadge rank={rank} muted />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Podium horizon base glow line */}
      {top3.length > 0 && (
        <div
          className={`relative z-10 mx-auto h-px w-full ${fullscreen ? "max-w-4xl" : "max-w-2xl"}`}
          style={{
            background:
              "linear-gradient(90deg, transparent, rgba(125,211,252,0.55), transparent)",
          }}
        />
      )}

      {/* Optional skip button during slow suspense reveal */}
      {celebrate && revealStep < 4 && entries.length > 0 && (
        <div className="relative z-10 mt-4 text-center">
          <button
            type="button"
            onClick={() => {
              setRevealStep(4);
              setQuizBgmMood("podium");
            }}
            className="text-xs font-semibold text-sky-200/80 underline hover:text-white cursor-pointer"
          >
            Lewati animasi podium
          </button>
        </div>
      )}

      {/* Live Sync Caption */}
      {entries.length > 0 && revealStep >= 4 && (
        <p className="relative z-10 mt-3 text-center text-xs font-medium text-sky-200/75">
          Peringkat akhir berdasarkan akurasi &amp; kecepatan respon
        </p>
      )}

      {/* Ranked List (#4 and beyond) on Glassy Navy Rows */}
      {rest.length > 0 && revealStep >= 4 && (
        <div className={`relative z-10 mx-auto mt-5 w-full space-y-2 ${fullscreen ? "max-w-4xl" : "max-w-2xl"}`}>
          {rest.map((p, idx) => {
            const isMe = selfId && p.id === selfId;
            return (
              <div
                key={p.id}
                style={{ animationDelay: `${idx * 45}ms` }}
                className={`lq-card-enter flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 backdrop-blur-xs transition-colors ${
                  isMe
                    ? "border-amber-300/60 bg-amber-400/15"
                    : "border-white/12 bg-white/[0.08] hover:bg-white/[0.12]"
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex w-10 shrink-0 items-center justify-center gap-1 text-xs font-extrabold tabular-nums text-sky-200/85">
                    <Trophy size={13} className="text-sky-300/70" />
                    <span>{p.current_rank}</span>
                  </div>
                  <QuizPlayerAvatar
                    name={p.display_name}
                    avatarId={p.avatar_id}
                    avatarUrl={p.avatar_url}
                    size="sm"
                    highlight={Boolean(isMe)}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-white">
                      {p.display_name}
                      {isMe ? " (Kamu)" : ""}
                    </p>
                    <p className="truncate text-xs text-sky-200/75">
                      {p.team_name ? `${p.team_name} · ` : ""}
                      {p.correct_answers} benar
                      {p.streak >= 2 && (
                        <span className="ml-1.5 inline-flex items-center gap-0.5 font-semibold text-amber-300">
                          <Flame size={11} /> {p.streak}x
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2.5">
                  {p.rank_delta > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-xs font-bold text-emerald-300">
                      <ArrowUp size={13} />
                      {p.rank_delta}
                    </span>
                  )}
                  {p.rank_delta < 0 && (
                    <span className="inline-flex items-center gap-0.5 text-xs font-bold text-rose-300">
                      <ArrowDown size={13} />
                      {Math.abs(p.rank_delta)}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 text-sm font-extrabold tabular-nums text-white">
                    <Diamond size={13} className="fill-sky-300 text-sky-200" />
                    {Number(p.total_score || 0).toLocaleString("id-ID")}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {onToggleShowAll && entries.length > 10 && revealStep >= 4 && (
        <div className="relative z-10 mt-3 text-center">
          <button
            type="button"
            onClick={onToggleShowAll}
            className="text-xs font-bold text-sky-200 hover:text-white underline cursor-pointer"
          >
            {showAll ? "Tampilkan Top 10" : `Lihat Semua Peserta (${entries.length})`}
          </button>
        </div>
      )}

      {footer && revealStep >= 4 && (
        <div className={`lq-card-enter relative z-10 mx-auto mt-6 w-full ${fullscreen ? "max-w-4xl" : ""}`}>
          {footer}
        </div>
      )}
    </div>
  );
}
