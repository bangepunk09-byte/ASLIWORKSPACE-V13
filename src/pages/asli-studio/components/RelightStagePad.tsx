import React, { useRef } from "react";
import { Sun } from "lucide-react";

interface RelightStagePadProps {
  lightX: number; // -1..1
  lightY: number; // -1..1
  keyColor: string;
  keyIntensity: number;
  rimEnabled?: boolean;
  rimAngle?: number;
  rimColor?: string;
  onChangeLightPos: (x: number, y: number) => void;
}

export default function RelightStagePad({
  lightX,
  lightY,
  keyColor,
  keyIntensity,
  rimEnabled,
  rimAngle = 215,
  rimColor = "#7DD3FC",
  onChangeLightPos,
}: RelightStagePadProps) {
  const padRef = useRef<HTMLDivElement>(null);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = Math.max(-1, Math.min(1, ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, ((clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1));
    onChangeLightPos(Number(nx.toFixed(2)), Number(ny.toFixed(2)));
  };

  const orbLeftPct = ((lightX + 1) / 2) * 100;
  const orbTopPct = ((lightY + 1) / 2) * 100;
  const rimRad = (rimAngle * Math.PI) / 180;
  const rimLeftPct = 50 + Math.cos(rimRad) * 43;
  const rimTopPct = 50 + Math.sin(rimRad) * 43;

  return (
    <div
      ref={padRef}
      onPointerDown={(e) => {
        e.stopPropagation();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
        updateFromPointer(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (e.buttons !== 1) return;
        e.stopPropagation();
        updateFromPointer(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {}
      }}
      className="relative h-36 w-full touch-none select-none overflow-hidden rounded-xl border border-border bg-[#0D111C] cursor-crosshair"
      title="Klik & geser orb untuk mengarahkan cahaya utama"
    >
      {/* Dynamic Light Cone Glow */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-150"
        style={{
          opacity: Math.min(0.85, 0.25 + (keyIntensity / 150) * 0.6),
          background: `radial-gradient(circle at ${orbLeftPct}% ${orbTopPct}%, ${keyColor}66 0%, ${keyColor}18 38%, transparent 72%)`,
        }}
      />

      {/* Rim Backlight Glow */}
      {rimEnabled && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: `radial-gradient(circle at ${rimLeftPct}% ${rimTopPct}%, ${rimColor}44 0%, transparent 40%)`,
          }}
        />
      )}

      {/* Optical Stage Crosshair & Rings */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div className="h-24 w-24 rounded-full border border-white/10" />
        <div className="absolute h-12 w-12 rounded-full border border-dashed border-white/15" />
        <div className="absolute h-px w-full bg-white/8" />
        <div className="absolute h-full w-px bg-white/8" />
        {/* Center subject reference */}
        <div className="h-4 w-4 rounded-full border border-white/30 bg-white/10" />
      </div>

      {/* Rim Light Indicator Dot */}
      {rimEnabled && (
        <div
          className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/80 shadow-md"
          style={{
            left: `${rimLeftPct}%`,
            top: `${rimTopPct}%`,
            backgroundColor: rimColor,
          }}
        />
      )}

      {/* Interactive Draggable Key Light Orb */}
      <div
        className="pointer-events-none absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white shadow-[0_0_18px_rgba(255,255,255,0.65)]"
        style={{
          left: `${orbLeftPct}%`,
          top: `${orbTopPct}%`,
          backgroundColor: keyColor,
        }}
      >
        <Sun size={13} className="text-slate-900" />
      </div>

      <div className="pointer-events-none absolute bottom-1.5 left-2 right-2 flex items-center justify-between font-mono text-[9px] text-slate-400">
        <span>Geser arah cahaya</span>
        <span>
          X:{lightX.toFixed(1)} Y:{lightY.toFixed(1)}
        </span>
      </div>
    </div>
  );
}
