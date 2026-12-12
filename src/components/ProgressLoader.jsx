import { useEffect, useState } from "react";

const RING_RADIUS = 24;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function readInitialProgress(inheritBoot) {
  if (inheritBoot && typeof window !== "undefined") {
    const bootVal = Number(window.__asliBootProgress || 0);
    if (Number.isFinite(bootVal) && bootVal >= 12) {
      return Math.min(92, Math.max(18, Math.round(bootVal)));
    }
    return 36;
  }
  return 16;
}

/**
 * Circular brand-red progress loader with live percentage display.
 * Smoothly inherits progress from `#boot-splash` when `inheritBoot` is true
 * so users never see percentages reset backward during handoff.
 */
export function ProgressLoader({
  label = "aslispace",
  inheritBoot = false,
  compact = false,
  fullScreen = false,
  showReloadAfterMs = 5000,
  className = "",
}) {
  const [percent, setPercent] = useState(() => readInitialProgress(inheritBoot));
  const [showReload, setShowReload] = useState(false);

  useEffect(() => {
    let active = true;
    const startedAt = Date.now();
    const tick = setInterval(() => {
      if (!active) return;
      setPercent((prev) => {
        if (prev >= 96) return prev;
        let step = 1;
        if (prev < 45) step = 6;
        else if (prev < 68) step = 4;
        else if (prev < 82) step = 2.4;
        else if (prev < 91) step = 1.1;
        else step = 0.35;
        const next = Math.min(96, prev + step);
        if (inheritBoot && typeof window !== "undefined") {
          window.__asliBootProgress = next;
        }
        return next;
      });
      if (!compact && showReloadAfterMs > 0 && Date.now() - startedAt >= showReloadAfterMs) {
        setShowReload(true);
      }
    }, 110);

    return () => {
      active = false;
      clearInterval(tick);
    };
  }, [inheritBoot, compact, showReloadAfterMs]);

  const displayPercent = Math.min(99, Math.max(1, Math.round(percent)));
  const dashOffset = RING_CIRCUMFERENCE * (1 - displayPercent / 100);

  if (compact) {
    const smallR = 8.5;
    const smallC = 2 * Math.PI * smallR;
    const smallOffset = smallC * (1 - displayPercent / 100);
    return (
      <div
        className={`flex items-center justify-center gap-2.5 py-12 text-sm text-sub ${className}`}
        data-testid="loading-state"
      >
        <svg className="h-[22px] w-[22px] shrink-0 -rotate-90" viewBox="0 0 22 22" aria-hidden="true">
          <circle
            cx="11"
            cy="11"
            r={smallR}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.25"
            className="text-brand/16"
          />
          <circle
            cx="11"
            cy="11"
            r={smallR}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.25"
            strokeLinecap="round"
            strokeDasharray={smallC}
            strokeDashoffset={smallOffset}
            className="text-brand transition-[stroke-dashoffset] duration-150 ease-out"
          />
        </svg>
        <span className="flex items-center gap-1.5">
          {label ? <span className="text-xs font-semibold text-sub">{label}…</span> : null}
          <span className="text-[10.5px] font-medium tabular-nums text-slate-400">
            {displayPercent}%
          </span>
        </span>
      </div>
    );
  }

  return (
    <div
      className={`flex w-full flex-col items-center justify-center gap-4 p-6 text-sub ${
        fullScreen ? "min-h-screen bg-background" : "min-h-[60vh]"
      } ${className}`}
      aria-busy="true"
      data-testid="loading-state"
    >
      <div className="relative flex h-[60px] w-[60px] items-center justify-center">
        <svg className="h-[60px] w-[60px] -rotate-90" viewBox="0 0 60 60" aria-hidden="true">
          <circle
            cx="30"
            cy="30"
            r={RING_RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            className="text-brand/16"
          />
          <circle
            cx="30"
            cy="30"
            r={RING_RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray="20 131"
            className="origin-center animate-spin text-brand/32"
            style={{ animationDuration: "1.15s" }}
          />
          <circle
            cx="30"
            cy="30"
            r={RING_RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
            className="text-brand transition-[stroke-dashoffset] duration-150 ease-out"
          />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-[9.5px] font-semibold tracking-tight tabular-nums text-slate-400">
          {displayPercent}%
        </span>
      </div>
      {label ? (
        <p className="text-[13px] font-bold tracking-tight text-ink/80">{label}</p>
      ) : null}
      {showReload ? (
        <button
          type="button"
          onClick={() => {
            if (typeof window !== "undefined" && typeof window.__asliHardReload === "function") {
              window.__asliHardReload(false);
            } else {
              window.location.reload();
            }
          }}
          className="mt-1 rounded-full border border-border bg-surface px-3.5 py-1.5 text-[11px] font-semibold text-ink shadow-xs transition hover:border-brand/40 hover:text-brand cursor-pointer"
        >
          Muat ulang halaman
        </button>
      ) : null}
    </div>
  );
}

export default ProgressLoader;
