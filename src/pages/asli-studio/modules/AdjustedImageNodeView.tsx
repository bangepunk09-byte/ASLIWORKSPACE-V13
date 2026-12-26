import React, { useEffect, useMemo, useRef, useState } from "react";
import { Image as ImageIcon } from "lucide-react";
import type { GraphicNode } from "../studioTypes";
import { clamp255, hasPhotoAdjustments, renderAdjustedPhotoCanvas } from "./photoPixelEngine";
import type { RetouchToolId } from "./PhotoInspectorPanel";

export interface AdjustedImageNodeViewProps {
  node: GraphicNode;
  isSelected: boolean;
  retouchTool: RetouchToolId | null;
  brushSize: number;
  brushOpacity: number;
  brushColor: string;
  cloneSource: { x: number; y: number } | null;
  onSetCloneSource: (pt: { x: number; y: number }) => void;
  onCommitRetouch: (retouchedDataUrl: string) => void;
  compareSplit: boolean;
  splitPct: number;
  onHistogramUpdate?: (hist: { r: number[]; g: number[]; b: number[] }) => void;
  shadowCss?: string;
  borderCss?: string;
}

export default function AdjustedImageNodeView({
  node,
  isSelected,
  retouchTool,
  brushSize,
  brushOpacity,
  brushColor,
  cloneSource,
  onSetCloneSource,
  onCommitRetouch,
  compareSplit,
  splitPct,
  onHistogramUpdate,
  shadowCss,
  borderCss,
}: AdjustedImageNodeViewProps) {
  const activeSrc = node.retouchedSrc || node.src || "";
  const originalSrc = node.originalSrc || node.src || "";
  const needsCanvas = isSelected && (hasPhotoAdjustments(node) || Boolean(retouchTool) || compareSplit);

  const [processedUrl, setProcessedUrl] = useState<string>("");
  const imgRef = useRef<HTMLImageElement | null>(null);
  const origImgRef = useRef<HTMLImageElement | null>(null);
  const retouchCanvasRef = useRef<HTMLCanvasElement>(null);
  const bufferCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokeStateRef = useRef<{ startX: number; startY: number; lastX: number; lastY: number } | null>(null);
  const [imgVersion, setImgVersion] = useState(0);

  const adjSignature = useMemo(
    () =>
      JSON.stringify({
        s: activeSrc.slice(0, 120),
        l: activeSrc.length,
        be: node.basicEnabled,
        b: node.basic,
        c: node.color,
        f: node.filters,
        st: node.straighten,
      }),
    [activeSrc, node.basicEnabled, node.basic, node.color, node.filters, node.straighten]
  );

  // Load base & original images whenever src changes
  useEffect(() => {
    if (!activeSrc) return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      imgRef.current = img;
      // Init retouch buffer canvas
      const buf = document.createElement("canvas");
      const maxDim = 960;
      const ratio = Math.min(1, maxDim / Math.max(1, img.naturalWidth, img.naturalHeight));
      buf.width = Math.max(1, Math.round((img.naturalWidth || node.width) * ratio));
      buf.height = Math.max(1, Math.round((img.naturalHeight || node.height) * ratio));
      buf.getContext("2d", { willReadFrequently: true })!.drawImage(img, 0, 0, buf.width, buf.height);
      bufferCanvasRef.current = buf;
      setImgVersion((v) => v + 1);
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
  }, [activeSrc, originalSrc, node.width, node.height]);

  // Run pixel processing pipeline whenever adjustments or image update
  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    if (!hasPhotoAdjustments(node) && !isSelected) {
      setProcessedUrl("");
      return;
    }
    const raf = requestAnimationFrame(() => {
      const srcTarget = bufferCanvasRef.current || img;
      const res = renderAdjustedPhotoCanvas(srcTarget, {
        basicEnabled: node.basicEnabled,
        basic: node.basic,
        color: node.color,
        filters: node.filters,
        straighten: node.straighten,
        maxDim: 880,
      });
      if (isSelected && onHistogramUpdate) {
        onHistogramUpdate(res.histogram);
      }
      if (retouchCanvasRef.current && retouchTool && isSelected) {
        const c = retouchCanvasRef.current;
        if (c.width !== res.canvas.width || c.height !== res.canvas.height) {
          c.width = res.canvas.width;
          c.height = res.canvas.height;
        }
        c.getContext("2d")!.drawImage(res.canvas, 0, 0);
      }
      if (hasPhotoAdjustments(node)) {
        setProcessedUrl(res.canvas.toDataURL("image/png"));
      } else {
        setProcessedUrl("");
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [adjSignature, imgVersion, isSelected, retouchTool]);

  const applyBrushAt = (x: number, y: number, prevX: number, prevY: number) => {
    const buf = bufferCanvasRef.current;
    if (!buf || !retouchTool) return;
    const bctx = buf.getContext("2d", { willReadFrequently: true })!;
    const r = Math.max(4, brushSize);
    const alpha = (brushOpacity / 100) * 0.7;

    if (retouchTool === "brush") {
      bctx.save();
      bctx.globalAlpha = alpha;
      bctx.strokeStyle = brushColor;
      bctx.lineWidth = r;
      bctx.lineCap = "round";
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
        const blend = retouchTool === "heal" ? 0.35 : 0.22;
        for (let i = 0; i < p.length; i += 4) {
          p[i] = p[i] * (1 - blend) + ar * blend;
          p[i + 1] = p[i + 1] * (1 - blend) + ag * blend;
          p[i + 2] = p[i + 2] * (1 - blend) + ab * blend;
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
        for (let i = 0; i < p.length; i += 4) {
          if (retouchTool === "dodge") {
            p[i] = clamp255(p[i] + 14);
            p[i + 1] = clamp255(p[i + 1] + 14);
            p[i + 2] = clamp255(p[i + 2] + 14);
          } else if (retouchTool === "burn") {
            p[i] = clamp255(p[i] - 14);
            p[i + 1] = clamp255(p[i + 1] - 14);
            p[i + 2] = clamp255(p[i + 2] - 14);
          } else if (retouchTool === "sponge") {
            const gr = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
            p[i] = clamp255(gr + (p[i] - gr) * 1.18);
            p[i + 1] = clamp255(gr + (p[i + 1] - gr) * 1.18);
            p[i + 2] = clamp255(gr + (p[i + 2] - gr) * 1.18);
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

    // Immediate preview refresh on overlay canvas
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

  const imgStyle: React.CSSProperties = {
    objectFit: node.imageFit || "cover",
    transform: `translate(${node.cropX || 0}px, ${node.cropY || 0}px) scale(${node.cropZoom || 1})`,
  };

  return (
    <div
      className="relative h-full w-full overflow-hidden"
      style={{
        borderRadius: node.cornerRadius || 0,
        border: borderCss,
        boxShadow: shadowCss,
      }}
    >
      {activeSrc ? (
        <>
          <img
            src={processedUrl || activeSrc}
            alt={node.name}
            draggable={false}
            className="h-full w-full pointer-events-none select-none"
            style={imgStyle}
          />

          {/* Interactive Retouching Canvas Overlay when a retouch brush is active on selected image */}
          {isSelected && retouchTool && (
            <canvas
              ref={retouchCanvasRef}
              onPointerDown={(e) => {
                e.stopPropagation();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {}
                const pt = getLocalPt(e);
                if (retouchTool === "clone" && e.altKey) {
                  onSetCloneSource(pt);
                  return;
                }
                strokeStateRef.current = { startX: pt.x, startY: pt.y, lastX: pt.x, lastY: pt.y };
                applyBrushAt(pt.x, pt.y, pt.x, pt.y);
              }}
              onPointerMove={(e) => {
                const st = strokeStateRef.current;
                if (!st) return;
                e.stopPropagation();
                const pt = getLocalPt(e);
                applyBrushAt(pt.x, pt.y, st.lastX, st.lastY);
                st.lastX = pt.x;
                st.lastY = pt.y;
              }}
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
              className="absolute inset-0 h-full w-full cursor-crosshair"
              style={{ objectFit: node.imageFit || "cover" }}
            />
          )}

          {/* Before / After Wipe Comparison Overlay */}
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
                className="pointer-events-none absolute bottom-0 top-0 z-20 w-0.5 bg-[#FF5364]"
                style={{ left: `${splitPct}%` }}
              />
              <span className="pointer-events-none absolute left-2 top-2 z-20 rounded bg-[#0F172A]/85 px-1.5 py-0.5 text-[10px] font-bold text-white">
                BEFORE
              </span>
              <span className="pointer-events-none absolute right-2 top-2 z-20 rounded bg-[#FF5364] px-1.5 py-0.5 text-[10px] font-bold text-white">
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
}
