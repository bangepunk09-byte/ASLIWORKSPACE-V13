import React, { useCallback, useEffect, useRef, useState } from "react";

export type HoldToConfirmTone = "danger" | "brand" | "warning" | "neutral";

export interface HoldToConfirmButtonProps {
  onConfirm: () => void | Promise<void>;
  holdDurationMs?: number;
  tone?: HoldToConfirmTone;
  disabled?: boolean;
  busy?: boolean;
  children?: React.ReactNode;
  holdLabel?: string;
  title?: string;
  ariaLabel?: string;
  className?: string;
  variant?: "button" | "icon";
  ringSize?: number;
  "data-testid"?: string;
}

const TONE_PROGRESS_BG: Record<HoldToConfirmTone, string> = {
  danger: "bg-rose-600/90 dark:bg-rose-500/90",
  brand: "bg-black/20 dark:bg-white/22",
  warning: "bg-amber-500/30 dark:bg-amber-400/28",
  neutral: "bg-ink/15 dark:bg-white/20",
};

const TONE_RING_STROKE: Record<HoldToConfirmTone, string> = {
  danger: "text-rose-500",
  brand: "text-brand",
  warning: "text-amber-500",
  neutral: "text-ink",
};

export default function HoldToConfirmButton({
  onConfirm,
  holdDurationMs = 900,
  tone = "danger",
  disabled = false,
  busy = false,
  children,
  holdLabel,
  title,
  ariaLabel,
  className = "",
  variant = "button",
  ringSize = 26,
  "data-testid": testId,
}: HoldToConfirmButtonProps) {
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [tapHint, setTapHint] = useState(false);
  const [confirmedBurst, setConfirmedBurst] = useState(false);

  const rafRef = useRef<number | null>(null);
  const startTsRef = useRef<number>(0);
  const completedRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);
  const tapHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const burstTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onConfirmRef = useRef(onConfirm);
  onConfirmRef.current = onConfirm;

  const isDisabled = disabled || busy;

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopLoop();
      if (tapHintTimerRef.current) clearTimeout(tapHintTimerRef.current);
      if (burstTimerRef.current) clearTimeout(burstTimerRef.current);
    };
  }, [stopLoop]);

  const cancelHold = useCallback(
    (showBriefHint = false) => {
      stopLoop();
      const wasHolding = startTsRef.current > 0;
      const elapsed = wasHolding ? performance.now() - startTsRef.current : 0;
      const alreadyDone = completedRef.current;
      startTsRef.current = 0;
      activePointerIdRef.current = null;
      setHolding(false);
      setProgress(0);

      if (showBriefHint && wasHolding && !alreadyDone && elapsed < holdDurationMs * 0.65) {
        setTapHint(true);
        if (tapHintTimerRef.current) clearTimeout(tapHintTimerRef.current);
        tapHintTimerRef.current = setTimeout(() => setTapHint(false), 1150);
      }
    },
    [holdDurationMs, stopLoop]
  );

  const triggerComplete = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    stopLoop();
    startTsRef.current = 0;
    activePointerIdRef.current = null;
    setHolding(false);
    setProgress(0);
    setTapHint(false);
    setConfirmedBurst(true);
    if (burstTimerRef.current) clearTimeout(burstTimerRef.current);
    burstTimerRef.current = setTimeout(() => setConfirmedBurst(false), 320);

    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(18);
      }
    } catch {
      // Ignore vibration errors
    }

    void Promise.resolve(onConfirmRef.current());
  }, [stopLoop]);

  const startHold = useCallback(() => {
    if (isDisabled || holding) return;
    if (tapHintTimerRef.current) {
      clearTimeout(tapHintTimerRef.current);
      tapHintTimerRef.current = null;
    }
    setTapHint(false);
    completedRef.current = false;
    startTsRef.current = performance.now();
    setHolding(true);
    setProgress(0);

    const step = (now: number) => {
      if (completedRef.current || startTsRef.current === 0) return;
      const elapsed = now - startTsRef.current;
      const ratio = Math.min(1, elapsed / Math.max(250, holdDurationMs));
      setProgress(ratio);
      if (ratio >= 1) {
        triggerComplete();
        return;
      }
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  }, [holdDurationMs, holding, isDisabled, triggerComplete]);

  useEffect(() => {
    if (isDisabled && holding) {
      cancelHold(false);
    }
  }, [isDisabled, holding, cancelHold]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (isDisabled) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.stopPropagation();
    activePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors
    }
    startHold();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // noop
    }
    cancelHold(!completedRef.current);
  };

  const handlePointerCancel = () => {
    cancelHold(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (isDisabled) return;
    if ((e.key === " " || e.key === "Enter") && !e.repeat) {
      e.preventDefault();
      startHold();
    }
  };

  const handleKeyUp = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      cancelHold(!completedRef.current);
    }
  };

  const effectiveTitle = title ? `${title} (tahan untuk konfirmasi)` : "Tahan tombol untuk konfirmasi";

  if (variant === "icon") {
    const r = (ringSize - 3) / 2;
    const circ = 2 * Math.PI * r;
    const offset = circ * (1 - progress);
    return (
      <button
        type="button"
        disabled={isDisabled}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onLostPointerCapture={handlePointerCancel}
        onKeyDown={handleKeyDown}
        onKeyUp={handleKeyUp}
        onClick={(e) => e.stopPropagation()}
        title={effectiveTitle}
        aria-label={ariaLabel || effectiveTitle}
        data-testid={testId}
        className={`relative select-none touch-none transition-transform duration-150 ${
          holding ? "scale-95" : confirmedBurst ? "scale-105" : ""
        } ${tapHint ? "animate-[pulse_0.35s_ease-in-out_2]" : ""} ${className}`}
      >
        {holding && (
          <svg
            width={ringSize}
            height={ringSize}
            viewBox={`0 0 ${ringSize} ${ringSize}`}
            className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-90 ${TONE_RING_STROKE[tone]}`}
            aria-hidden="true"
          >
            <circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={r}
              fill="none"
              stroke="currentColor"
              strokeOpacity={0.2}
              strokeWidth={2.2}
            />
            <circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={r}
              fill="none"
              stroke="currentColor"
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeDasharray={circ}
              strokeDashoffset={offset}
            />
          </svg>
        )}
        <span className="relative z-10 inline-flex items-center justify-center">{children}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      disabled={isDisabled}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onLostPointerCapture={handlePointerCancel}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      onClick={(e) => e.stopPropagation()}
      title={effectiveTitle}
      aria-label={ariaLabel || effectiveTitle}
      data-testid={testId}
      className={`relative overflow-hidden select-none touch-none transition-[transform,color] duration-150 ${
        holding ? "scale-[0.985]" : confirmedBurst ? "scale-[1.015]" : ""
      } ${holding && tone === "danger" ? "!text-white" : ""} ${className}`}
    >
      {/* GPU-composited progress fill */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 origin-left ${TONE_PROGRESS_BG[tone]}`}
        style={{
          transform: `scaleX(${progress})`,
          opacity: holding ? 1 : 0,
          transition: holding ? "opacity 90ms ease-out" : "opacity 160ms ease-out",
          willChange: "transform, opacity",
        }}
      />
      <span className="relative z-10 inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
        {holding && holdLabel ? (
          <span>{holdLabel}</span>
        ) : tapHint ? (
          <span>Tahan sebentar...</span>
        ) : (
          children
        )}
      </span>
    </button>
  );
}
