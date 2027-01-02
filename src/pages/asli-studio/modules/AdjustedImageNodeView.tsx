import React, { useEffect, useMemo, useRef, useState } from "react";
import { Image as ImageIcon, MoveHorizontal } from "lucide-react";
import { fileUrl } from "../../../lib/api";
import type { GraphicNode } from "../studioTypes";
import { clamp255, hasPhotoAdjustments, renderAdjustedPhotoCanvas } from "./photoPixelEngine";
import type { RetouchToolId } from "./PhotoInspectorPanel";

export interface AdjustedImageNodeViewProps {
  node: GraphicNode;
  isSelected: boolean;
  retouchTool: RetouchToolId | null;
  brushSize: number;
  brushOpacity: number;
  brushHardness: number;
  brushColor: string;
  cloneSource: { x: number; y: number } | null;
  onSetCloneSource: (pt: { x: number; y: number }) => void;
  onCommitRetouch: (retouchedDataUrl: string) => void;
  compareSplit: boolean;
  splitPct: number;
  onSplitPctChange?: (v: number) => void;
  onHistogramUpdate?: (hist: { r: number[]; g: number[]; b: number[] }) => void;
  shadowCss?: string;
  borderCss?: string;
  outlineCss?: string;
  renderScale?: number;
}

function resolveStudioSrc(raw?: string): string {
  if (!raw) return "";
  if (raw.startsWith("data:") || raw.startsWith("blob:") || raw.startsWith("http://") || raw.startsWith("https://")) {
    return raw;
  }
  return fileUrl(raw);
}

const AdjustedImageNodeView = React.memo(function AdjustedImageNodeView({
  node,
  isSelected,
  retouchTool,
  brushSize,
  brushOpacity,
  brushHardness,
  brushColor,
  cloneSource,
  onSetCloneSource,
  onCommitRetouch,
  compareSplit,
  splitPct,
  onSplitPctChange,
  onHistogramUpdate,
  shadowCss,
  borderCss,
  outlineCss,
  renderScale = 1,
}: AdjustedImageNodeViewProps) {
  const activeSrc = resolveStudioSrc(node.retouchedSrc || node.src || "");
  const originalSrc = resolveStudioSrc(node.originalSrc || node.src || "");
  const adjusted = hasPhotoAdjustments(node);

  const containerRef = useRef<HTMLDivElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const retouchCanvasRef = useRef<HTMLCanvasElement>(null);
  const cursorRingRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const origImgRef = useRef<HTMLImageElement | null>(null);
  const bufferCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fastBufferRef = useRef<HTMLCanvasElement | null>(null);
  const strokeStateRef = useRef<{ startX: number; startY: number; lastX: number; lastY: number } | null>(null);
  const onHistogramUpdateRef = useRef(onHistogramUpdate);
  onHistogramUpdateRef.current = onHistogramUpdate;
  const [imgVersion, setImgVersion] = useState(0);
  const [imgBroken, setImgBroken] = useState(false);

  const adjSignature = useMemo(
    () =>
      JSON.stringify({
        s: activeSrc.slice(0, 120),
        l: activeSrc.length,
        be: node.basicEnabled,
        b: node.basic,
        c: node.color,
        f: node.filters,
        hm: node.harmonize,
        rl: node.relight,
        st: node.straighten,
      }),
    [activeSrc, node.basicEnabled, node.basic, node.color, node.filters, node.harmonize, node.relight, node.straighten]
  );

  // Load base & original images whenever src changes
  useEffect(() => {
    setImgBroken(false);
    if (!activeSrc) return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      setImgBroken(false);
      imgRef.current = img;
      const natW = img.naturalWidth || node.width;
      const natH = img.naturalHeight || node.height;

      const buf = document.createElement("canvas");
      const ratio = Math.min(1, 2400 / Math.max(1, natW, natH));
      buf.width = Math.max(1, Math.round(natW * ratio));
      buf.height = Math.max(1, Math.round(natH * ratio));
      const bCtx = buf.getContext("2d", { willReadFrequently: true })!;
      bCtx.imageSmoothingEnabled = true;
      bCtx.imageSmoothingQuality = "high";
      bCtx.drawImage(img, 0, 0, buf.width, buf.height);
      bufferCanvasRef.current = buf;

      // Lightweight proxy buffer (max 420px) for zero-lag interactive slider scrubbing
      const fBuf = document.createElement("canvas");
      const fRatio = Math.min(1, 420 / Math.max(1, natW, natH));
      fBuf.width = Math.max(1, Math.round(natW * fRatio));
      fBuf.height = Math.max(1, Math.round(natH * fRatio));
      const fCtx = fBuf.getContext("2d", { willReadFrequently: true })!;
      fCtx.imageSmoothingEnabled = true;
      fCtx.imageSmoothingQuality = "high";
      fCtx.drawImage(img, 0, 0, fBuf.width, fBuf.height);
      fastBufferRef.current = fBuf;

      setImgVersion((v) => v + 1);
    };
    img.onerror = () => {
      if (!cancelled) setImgBroken(true);
    };
    img.src = activeSrc;

    if (originalSrc && originalSrc !== activeSrc) {
      const oImg = new Image();
      oImg.crossOrigin = "anonymous";
      oImg.onload = () => {
        if (!cancelled) origImgRef.current = oImg;
      };
      oImg.src = originalSrc;
    } else {
      origImgRef.current = img;
    }

    return () => {
      cancelled = true;
    };
  }, [activeSrc, originalSrc]);

  // Dual-pass adaptive rendering: immediate fast proxy pass (420px) + idle settle crisp HD pass (1920px) & histogram
  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    if (!adjusted && !isSelected) return;

    // When retouching an unadjusted photo, sync full-resolution buffer directly without any downscale blur
    if (!adjusted && retouchTool && isSelected && bufferCanvasRef.current && retouchCanvasRef.current) {
      const buf = bufferCanvasRef.current;
      const rc = retouchCanvasRef.current;
      if (rc.width !== buf.width || rc.height !== buf.height) {
        rc.width = buf.width;
        rc.height = buf.height;
      }
      const rCtx = rc.getContext("2d")!;
      rCtx.imageSmoothingEnabled = true;
      rCtx.imageSmoothingQuality = "high";
      rCtx.drawImage(buf, 0, 0);
    }

    let refineTimer: ReturnType<typeof setTimeout> | null = null;

    const drawResultToTargets = (res: ReturnType<typeof renderAdjustedPhotoCanvas>, syncRetouch: boolean) => {
      if (adjusted && previewCanvasRef.current) {
        const pc = previewCanvasRef.current;
        if (pc.width !== res.canvas.width || pc.height !== res.canvas.height) {
          pc.width = res.canvas.width;
          pc.height = res.canvas.height;
        }
        const pCtx = pc.getContext("2d")!;
        pCtx.imageSmoothingEnabled = true;
        pCtx.imageSmoothingQuality = "high";
        pCtx.drawImage(res.canvas, 0, 0);
      }
      if (syncRetouch && adjusted && retouchCanvasRef.current && retouchTool && isSelected) {
        const c = retouchCanvasRef.current;
        if (c.width !== res.canvas.width || c.height !== res.canvas.height) {
          c.width = res.canvas.width;
          c.height = res.canvas.height;
        }
        const cCtx = c.getContext("2d")!;
        cCtx.imageSmoothingEnabled = true;
        cCtx.imageSmoothingQuality = "high";
        cCtx.drawImage(res.canvas, 0, 0);
      }
    };

    const raf = requestAnimationFrame(() => {
      if (adjusted) {
        const fastTarget = fastBufferRef.current || bufferCanvasRef.current || img;
        const fastRes = renderAdjustedPhotoCanvas(fastTarget, {
          basicEnabled: node.basicEnabled,
          basic: node.basic,
          color: node.color,
          filters: node.filters,
          harmonize: node.harmonize,
          relight: node.relight,
          straighten: node.straighten,
          maxDim: 420,
        });
        drawResultToTargets(fastRes, false);
      }

      refineTimer = setTimeout(() => {
        const hiTarget = bufferCanvasRef.current || img;
        const hiRes = renderAdjustedPhotoCanvas(hiTarget, {
          basicEnabled: node.basicEnabled,
          basic: node.basic,
          color: node.color,
          filters: node.filters,
          harmonize: node.harmonize,
          relight: node.relight,
          straighten: node.straighten,
          maxDim: 1920,
        });
        drawResultToTargets(hiRes, true);
        if (isSelected && onHistogramUpdateRef.current) {
          onHistogramUpdateRef.current(hiRes.histogram);
        }
      }, adjusted ? 120 : 80);
    });

    return () => {
      cancelAnimationFrame(raf);
      if (refineTimer) clearTimeout(refineTimer);
    };
  }, [adjSignature, adjusted, imgVersion, isSelected, retouchTool]);

  const applyBrushAt = (x: number, y: number, prevX: number, prevY: number) => {
    const buf = bufferCanvasRef.current;
    if (!buf || !retouchTool) return;
    const bctx = buf.getContext("2d", { willReadFrequently: true })!;
    const resScale = Math.max(1, Math.max(buf.width, buf.height) / 960);
    const r = Math.max(4, Math.round(brushSize * resScale));
    const alpha = (brushOpacity / 100) * 0.72;
    const hardnessRatio = Math.max(0.1, Math.min(1, brushHardness / 100));

    if (retouchTool === "brush") {
      bctx.save();
      bctx.globalAlpha = alpha;
      bctx.strokeStyle = brushColor;
      bctx.lineWidth = r;
      bctx.lineCap = "round";
      if (hardnessRatio < 0.85) {
        bctx.shadowColor = brushColor;
        bctx.shadowBlur = Math.round((1 - hardnessRatio) * r * 0.45);
      }
      bctx.beginPath();
      bctx.moveTo(prevX, prevY);
      bctx.lineTo(x, y);
      bctx.stroke();
      bctx.restore();
    } else if (retouchTool === "eraser" && (origImgRef.current || imgRef.current)) {
      const orig = origImgRef.current || imgRef.current!;
      bctx.save();
      bctx.beginPath();
      bctx.arc(x, y, r / 2, 0, Math.PI * 2);
      bctx.clip();
      bctx.drawImage(orig, 0, 0, buf.width, buf.height);
      bctx.restore();
    } else if (retouchTool === "clone" && cloneSource && strokeStateRef.current) {
      const sx = cloneSource.x + (x - strokeStateRef.current.startX);
      const sy = cloneSource.y + (y - strokeStateRef.current.startY);
      bctx.save();
      bctx.globalAlpha = alpha;
      bctx.beginPath();
      bctx.arc(x, y, r / 2, 0, Math.PI * 2);
      bctx.clip();
      bctx.drawImage(buf, sx - r / 2, sy - r / 2, r, r, x - r / 2, y - r / 2, r, r);
      bctx.restore();
    } else if (retouchTool === "heal" || retouchTool === "blur") {
      const rx = Math.max(0, Math.round(x - r / 2));
      const ry = Math.max(0, Math.round(y - r / 2));
      const rw = Math.min(buf.width - rx, r);
      const rh = Math.min(buf.height - ry, r);
      if (rw > 4 && rh > 4) {
        const patch = bctx.getImageData(rx, ry, rw, rh);
        const p = patch.data;
        let ar = 0,
          ag = 0,
          ab = 0,
          cnt = 0;
        for (let i = 0; i < p.length; i += 4) {
          ar += p[i];
          ag += p[i + 1];
          ab += p[i + 2];
          cnt++;
        }
        ar /= cnt;
        ag /= cnt;
        ab /= cnt;
        const blend = (retouchTool === "heal" ? 0.35 : 0.22) * (brushOpacity / 100);
        for (let i = 0; i < p.length; i += 4) {
          const pxX = (i / 4) % rw;
          const pxY = Math.floor(i / 4 / rw);
          const dist = Math.hypot(pxX - rw / 2, pxY - rh / 2) / Math.max(1, rw / 2);
          if (dist <= 1) {
            const w = dist <= hardnessRatio ? blend : blend * Math.max(0, (1 - dist) / Math.max(0.05, 1 - hardnessRatio));
            p[i] = p[i] * (1 - w) + ar * w;
            p[i + 1] = p[i + 1] * (1 - w) + ag * w;
            p[i + 2] = p[i + 2] * (1 - w) + ab * w;
          }
        }
        bctx.putImageData(patch, rx, ry);
      }
    } else if (["dodge", "burn", "sponge", "redeye"].includes(retouchTool)) {
      const rx = Math.max(0, Math.round(x - r / 2));
      const ry = Math.max(0, Math.round(y - r / 2));
      const rw = Math.min(buf.width - rx, r);
      const rh = Math.min(buf.height - ry, r);
      if (rw > 2 && rh > 2) {
        const patch = bctx.getImageData(rx, ry, rw, rh);
        const p = patch.data;
        const strength = (brushOpacity / 100) * 16;
        for (let i = 0; i < p.length; i += 4) {
          const pxX = (i / 4) % rw;
          const pxY = Math.floor(i / 4 / rw);
          const dist = Math.hypot(pxX - rw / 2, pxY - rh / 2) / Math.max(1, rw / 2);
          if (dist > 1) continue;
          const falloff = dist <= hardnessRatio ? 1 : Math.max(0, (1 - dist) / Math.max(0.05, 1 - hardnessRatio));
          if (retouchTool === "dodge") {
            p[i] = clamp255(p[i] + strength * falloff);
            p[i + 1] = clamp255(p[i + 1] + strength * falloff);
            p[i + 2] = clamp255(p[i + 2] + strength * falloff);
          } else if (retouchTool === "burn") {
            p[i] = clamp255(p[i] - strength * falloff);
            p[i + 1] = clamp255(p[i + 1] - strength * falloff);
            p[i + 2] = clamp255(p[i + 2] - strength * falloff);
          } else if (retouchTool === "sponge") {
            const gr = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
            const amt = 1 + 0.2 * falloff;
            p[i] = clamp255(gr + (p[i] - gr) * amt);
            p[i + 1] = clamp255(gr + (p[i + 1] - gr) * amt);
            p[i + 2] = clamp255(gr + (p[i + 2] - gr) * amt);
          } else if (retouchTool === "redeye") {
            if (p[i] > p[i + 1] * 1.35 && p[i] > p[i + 2] * 1.35) {
              p[i] = Math.round((p[i + 1] + p[i + 2]) / 2);
            }
          }
        }
        bctx.putImageData(patch, rx, ry);
      }
    } else if (retouchTool === "liquify") {
      const dx = x - prevX;
      const dy = y - prevY;
      if (Math.hypot(dx, dy) > 0.5) {
        bctx.save();
        bctx.beginPath();
        bctx.arc(x, y, r / 2, 0, Math.PI * 2);
        bctx.clip();
        bctx.drawImage(buf, prevX - r / 2, prevY - r / 2, r, r, x - r / 2, y - r / 2, r, r);
        bctx.restore();
      }
    }

    if (retouchCanvasRef.current) {
      const rc = retouchCanvasRef.current;
      rc.width = buf.width;
      rc.height = buf.height;
      rc.getContext("2d")!.drawImage(buf, 0, 0);
    }
  };

  const getLocalPt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = retouchCanvasRef.current!;
    const rect = c.getBoundingClientRect();
    return {
      x: Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * c.width),
      y: Math.round(((e.clientY - rect.top) / Math.max(1, rect.height)) * c.height),
    };
  };

  const updateCursorOverlay = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = retouchCanvasRef.current;
    const buf = bufferCanvasRef.current;
    const container = containerRef.current;
    const ring = cursorRingRef.current;
    if (!c || !container || !ring) return;
    const rect = container.getBoundingClientRect();
    const resScale = buf ? Math.max(1, Math.max(buf.width, buf.height) / 960) : 1;
    const scaleX = rect.width / Math.max(1, c.width);
    const sizePx = Math.max(8, brushSize * resScale * scaleX);
    ring.style.display = "block";
    ring.style.width = `${sizePx}px`;
    ring.style.height = `${sizePx}px`;
    ring.style.left = `${e.clientX - rect.left}px`;
    ring.style.top = `${e.clientY - rect.top}px`;
  };

  const hideCursorOverlay = () => {
    if (cursorRingRef.current) {
      cursorRingRef.current.style.display = "none";
    }
  };

  const imgStyle: React.CSSProperties = {
    objectFit: node.imageFit || "cover",
    transform:
      node.cropX || node.cropY || (node.cropZoom && node.cropZoom !== 1)
        ? `translate(${(node.cropX || 0) * renderScale}px, ${(node.cropY || 0) * renderScale}px) scale(${node.cropZoom || 1})`
        : undefined,
  };

  const polygonClip =
    node.clipPoints && node.clipPoints.length >= 3
      ? `polygon(${node.clipPoints.map((p) => `${(p.x * 100).toFixed(2)}% ${(p.y * 100).toFixed(2)}%`).join(", ")})`
      : undefined;

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden"
      style={{
        borderRadius: polygonClip ? 0 : (node.cornerRadius || 0) * renderScale,
        border: borderCss,
        outline: outlineCss,
        outlineOffset: 0,
        boxShadow: shadowCss,
        clipPath: polygonClip,
      }}
    >
      {activeSrc && !imgBroken ? (
        <>
          <img
            src={activeSrc}
            alt={node.name}
            draggable={false}
            onError={() => setImgBroken(true)}
            className={`h-full w-full pointer-events-none select-none ${adjusted ? "opacity-0" : ""}`}
            style={imgStyle}
          />

          {adjusted && (
            <canvas
              ref={previewCanvasRef}
              className="pointer-events-none absolute inset-0 h-full w-full"
              style={imgStyle}
            />
          )}

          {/* Interactive Retouching Canvas Overlay + Live Cursor Brush Ring */}
          {isSelected && retouchTool && (
            <>
              <canvas
                ref={retouchCanvasRef}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {}
                  updateCursorOverlay(e);
                  const pt = getLocalPt(e);
                  if (retouchTool === "clone" && e.altKey) {
                    onSetCloneSource(pt);
                    return;
                  }
                  strokeStateRef.current = { startX: pt.x, startY: pt.y, lastX: pt.x, lastY: pt.y };
                  applyBrushAt(pt.x, pt.y, pt.x, pt.y);
                }}
                onPointerMove={(e) => {
                  updateCursorOverlay(e);
                  const st = strokeStateRef.current;
                  if (!st) return;
                  e.stopPropagation();
                  const pt = getLocalPt(e);
                  applyBrushAt(pt.x, pt.y, st.lastX, st.lastY);
                  st.lastX = pt.x;
                  st.lastY = pt.y;
                }}
                onPointerLeave={hideCursorOverlay}
                onPointerUp={(e) => {
                  try {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                  } catch {}
                  if (!strokeStateRef.current) return;
                  e.stopPropagation();
                  strokeStateRef.current = null;
                  if (bufferCanvasRef.current) {
                    onCommitRetouch(bufferCanvasRef.current.toDataURL("image/png"));
                  }
                }}
                onPointerCancel={(e) => {
                  try {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                  } catch {}
                  if (!strokeStateRef.current) return;
                  strokeStateRef.current = null;
                  if (bufferCanvasRef.current) {
                    onCommitRetouch(bufferCanvasRef.current.toDataURL("image/png"));
                  }
                }}
                className="absolute inset-0 h-full w-full cursor-none"
                style={{ objectFit: node.imageFit || "cover" }}
              />

              {/* Live Brush Ring Follower (DOM-driven for 0 React re-renders on hover/stroke) */}
              <div
                ref={cursorRingRef}
                style={{ display: "none" }}
                className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(15,23,42,0.85)]"
              >
                <div
                  className="absolute inset-0 m-auto rounded-full border border-dashed border-[#FF5364]/80"
                  style={{
                    width: `${Math.max(15, brushHardness)}%`,
                    height: `${Math.max(15, brushHardness)}%`,
                  }}
                />
                <div className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#FF5364]" />
              </div>
            </>
          )}

          {/* Interactive Draggable Before / After Wipe Overlay */}
          {isSelected && compareSplit && (
            <>
              <img
                src={originalSrc}
                alt="Before"
                draggable={false}
                className="pointer-events-none absolute inset-0 h-full w-full select-none"
                style={{ ...imgStyle, clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
              />
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {}
                  const updateSplit = (clientX: number) => {
                    if (!containerRef.current || !onSplitPctChange) return;
                    const rect = containerRef.current.getBoundingClientRect();
                    const pct = Math.round(((clientX - rect.left) / Math.max(1, rect.width)) * 100);
                    onSplitPctChange(Math.max(5, Math.min(95, pct)));
                  };
                  updateSplit(e.clientX);
                }}
                onPointerMove={(e) => {
                  if (e.buttons !== 1) return;
                  e.stopPropagation();
                  if (!containerRef.current || !onSplitPctChange) return;
                  const rect = containerRef.current.getBoundingClientRect();
                  const pct = Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * 100);
                  onSplitPctChange(Math.max(5, Math.min(95, pct)));
                }}
                onPointerUp={(e) => {
                  try {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                  } catch {}
                }}
                className="group absolute bottom-0 top-0 z-30 -ml-3 flex w-6 cursor-ew-resize items-center justify-center"
                style={{ left: `${splitPct}%` }}
                title="Geser garis untuk membandingkan Before & After"
              >
                <div className="h-full w-0.5 bg-[#FF5364] shadow-[0_0_8px_rgba(255,83,100,0.8)]" />
                <div className="absolute flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-[#FF5364] text-white shadow-lg transition-transform group-hover:scale-110">
                  <MoveHorizontal size={14} />
                </div>
              </div>
              <span className="pointer-events-none absolute left-2.5 top-2.5 z-20 rounded-md bg-[#0F172A]/85 px-2 py-0.5 text-[10px] font-bold tracking-wider text-white shadow-xs">
                BEFORE
              </span>
              <span className="pointer-events-none absolute right-2.5 top-2.5 z-20 rounded-md bg-[#FF5364] px-2 py-0.5 text-[10px] font-bold tracking-wider text-white shadow-xs">
                AFTER
              </span>
            </>
          )}
        </>
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-slate-200 text-slate-500">
          <ImageIcon size={36} />
        </div>
      )}
    </div>
  );
});

export default AdjustedImageNodeView;
