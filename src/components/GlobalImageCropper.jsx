import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Crop,
  Maximize2,
  RotateCw,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";

const RATIO_PRESETS = [
  { id: "auto", label: "Auto Crop", icon: Sparkles, value: null },
  { id: "original", label: "Asli", value: null },
  { id: "custom", label: "Custom", value: null },
  { id: "16:9", label: "16:9", value: 16 / 9 },
  { id: "4:3", label: "4:3", value: 4 / 3 },
  { id: "1:1", label: "1:1", value: 1 },
  { id: "4:5", label: "4:5", value: 4 / 5 },
  { id: "3:4", label: "3:4", value: 3 / 4 },
];

const AUTO_CANDIDATES = [
  { id: "16:9", label: "16:9", value: 16 / 9 },
  { id: "4:3", label: "4:3", value: 4 / 3 },
  { id: "1:1", label: "1:1", value: 1 },
  { id: "4:5", label: "4:5", value: 4 / 5 },
  { id: "3:4", label: "3:4", value: 3 / 4 },
];

const MIN_CROP_NORM = 0.08;
const MAX_OUTPUT_EDGE = 2400;

export function isCroppableImageFile(file) {
  if (!file || !(file instanceof File)) return false;
  const type = String(file.type || "").toLowerCase();
  const name = String(file.name || "").toLowerCase();
  if (
    type === "image/svg+xml" ||
    type === "image/x-icon" ||
    type === "image/vnd.microsoft.icon" ||
    /\.(svg|ico)$/i.test(name)
  ) {
    return false;
  }
  if (type.startsWith("image/")) return true;
  if (/\.(png|jpe?g|webp|avif|bmp|gif)$/i.test(name)) return true;
  return false;
}

function pickSmartAutoRatio(imgW, imgH) {
  if (!imgW || !imgH) return AUTO_CANDIDATES[1];
  const r = imgW / imgH;
  if (r >= 1.52) return AUTO_CANDIDATES[0]; // 16:9
  if (r >= 1.12) return AUTO_CANDIDATES[1]; // 4:3
  if (r >= 0.88) return AUTO_CANDIDATES[2]; // 1:1
  if (r >= 0.72) return AUTO_CANDIDATES[3]; // 4:5
  return AUTO_CANDIDATES[4]; // 3:4
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/**
 * Compute centered maximum-area crop box in normalized [0..1] coordinates
 * for an image of pixel dimensions (imgW, imgH) and target aspect ratio `targetRatio`.
 */
function buildCenteredCrop(imgW, imgH, targetRatio) {
  if (!imgW || !imgH || !targetRatio || targetRatio <= 0) {
    return { x: 0, y: 0, w: 1, h: 1 };
  }
  const imgRatio = imgW / imgH;
  let w = 1;
  let h = 1;
  if (imgRatio > targetRatio) {
    // Image is wider than target ratio -> constrain width
    w = targetRatio / imgRatio;
    h = 1;
  } else {
    // Image is taller than target ratio -> constrain height
    w = 1;
    h = imgRatio / targetRatio;
  }
  w = clamp(w, MIN_CROP_NORM, 1);
  h = clamp(h, MIN_CROP_NORM, 1);
  return {
    x: (1 - w) / 2,
    y: (1 - h) / 2,
    w,
    h,
  };
}

/**
 * Render the rotated + cropped region into a File preserving format & sharpness.
 */
async function renderCroppedFile(file, imgEl, crop, rotationDeg) {
  const rad = ((rotationDeg % 360) * Math.PI) / 180;
  const isRotated90 = Math.abs(rotationDeg % 180) === 90;
  const natW = imgEl.naturalWidth || 1;
  const natH = imgEl.naturalHeight || 1;
  const rotW = isRotated90 ? natH : natW;
  const rotH = isRotated90 ? natW : natH;

  // Step 1: draw rotated full image if rotated, otherwise read directly from imgEl
  let source = imgEl;
  if (rotationDeg % 360 !== 0) {
    const rotCanvas = document.createElement("canvas");
    rotCanvas.width = rotW;
    rotCanvas.height = rotH;
    const rctx = rotCanvas.getContext("2d");
    rctx.translate(rotW / 2, rotH / 2);
    rctx.rotate(rad);
    rctx.drawImage(imgEl, -natW / 2, -natH / 2, natW, natH);
    source = rotCanvas;
  }

  const sx = Math.round(clamp(crop.x, 0, 1) * rotW);
  const sy = Math.round(clamp(crop.y, 0, 1) * rotH);
  const sw = Math.max(1, Math.round(clamp(crop.w, 0.01, 1 - crop.x) * rotW));
  const sh = Math.max(1, Math.round(clamp(crop.h, 0.01, 1 - crop.y) * rotH));

  let outW = sw;
  let outH = sh;
  const maxDim = Math.max(outW, outH);
  if (maxDim > MAX_OUTPUT_EDGE) {
    const scale = MAX_OUTPUT_EDGE / maxDim;
    outW = Math.max(1, Math.round(outW * scale));
    outH = Math.max(1, Math.round(outH * scale));
  }

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, outW, outH);

  const origType = String(file.type || "").toLowerCase();
  let mime = "image/jpeg";
  let ext = "jpg";
  if (origType === "image/png" || origType === "image/gif") {
    mime = "image/png";
    ext = "png";
  } else if (origType === "image/webp") {
    mime = "image/webp";
    ext = "webp";
  }

  const quality = mime === "image/png" ? undefined : 0.92;
  const blob = await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b), mime, quality)
  );
  if (!blob) return file;

  const baseName = String(file.name || "gambar")
    .replace(/\.[^.]+$/, "")
    .slice(0, 80);
  const nextName = `${baseName}.${ext}`;
  return new File([blob], nextName, {
    type: mime,
    lastModified: Date.now(),
  });
}

// Singleton imperative bridge so any component or global interceptor can trigger the cropper
let activeCropHandler = null;

/**
 * Request interactive cropping for an array/FileList of files.
 * Non-image files are preserved in their original order without prompting.
 * Resolves to File[] on completion, or null if the user cancels.
 */
export function requestImageCrop(fileList, options = {}) {
  const files = Array.from(fileList || []).filter(Boolean);
  if (files.length === 0) return Promise.resolve([]);
  const hasCroppable = files.some(isCroppableImageFile);
  if (!hasCroppable) return Promise.resolve(files);
  if (typeof activeCropHandler !== "function") {
    return Promise.resolve(files);
  }
  return activeCropHandler(files, options);
}

function ImageCropDialog({
  file,
  currentIndex,
  totalImages,
  defaultPreset = "original",
  onConfirm,
  onUseOriginal,
  onUseAllOriginal,
  onCancel,
}) {
  const [imgUrl, setImgUrl] = useState("");
  const [naturalSize, setNaturalSize] = useState({ w: 0, h: 0 });
  const [rotation, setRotation] = useState(0);
  const [presetId, setPresetId] = useState(defaultPreset);
  const [autoDetectedLabel, setAutoDetectedLabel] = useState("");
  const [crop, setCrop] = useState({ x: 0, y: 0, w: 1, h: 1 });
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stageBox, setStageBox] = useState({ w: 0, h: 0 });

  const imgRef = useRef(null);
  const stageContainerRef = useRef(null);
  const mediaWrapperRef = useRef(null);
  const dragStateRef = useRef(null);
  const initializedForUrlRef = useRef("");

  const isGif =
    String(file?.type || "").toLowerCase() === "image/gif" ||
    /\.gif$/i.test(String(file?.name || ""));

  useEffect(() => {
    if (!file) return undefined;
    const url = URL.createObjectURL(file);
    setImgUrl(url);
    setNaturalSize({ w: 0, h: 0 });
    setRotation(0);
    setPresetId(defaultPreset);
    setAutoDetectedLabel("");
    setCrop({ x: 0, y: 0, w: 1, h: 1 });
    initializedForUrlRef.current = "";
    return () => {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    };
  }, [file, defaultPreset]);

  // Measure available stage space so the rotated/cropped image fits cleanly without overflow
  useEffect(() => {
    const el = stageContainerRef.current;
    if (!el) return undefined;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      setStageBox({
        w: Math.max(200, rect.width - 32),
        h: Math.max(180, rect.height - 32),
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Effective dimensions after rotation
  const effSize = useMemo(() => {
    const isRot90 = Math.abs(rotation % 180) === 90;
    return {
      w: isRot90 ? naturalSize.h : naturalSize.w,
      h: isRot90 ? naturalSize.w : naturalSize.h,
    };
  }, [naturalSize, rotation]);

  // Displayed wrapper dimensions (exact fit inside stageBox)
  const displaySize = useMemo(() => {
    if (!effSize.w || !effSize.h || !stageBox.w || !stageBox.h) {
      return { w: 0, h: 0 };
    }
    const scale = Math.min(stageBox.w / effSize.w, stageBox.h / effSize.h, 1);
    // If image is small, scale up smoothly to use available stage nicely (up to 2x)
    const upScale =
      effSize.w < stageBox.w * 0.65 && effSize.h < stageBox.h * 0.65
        ? Math.min(stageBox.w / effSize.w, stageBox.h / effSize.h, 2)
        : scale;
    return {
      w: Math.max(80, Math.round(effSize.w * upScale)),
      h: Math.max(80, Math.round(effSize.h * upScale)),
    };
  }, [effSize, stageBox]);

  // Active locked ratio (null if freeform Custom)
  const activeLockedRatio = useMemo(() => {
    if (presetId === "custom") return null;
    if (presetId === "original") {
      return effSize.w && effSize.h ? effSize.w / effSize.h : null;
    }
    if (presetId === "auto") {
      return pickSmartAutoRatio(effSize.w, effSize.h).value;
    }
    const found = RATIO_PRESETS.find((p) => p.id === presetId);
    return found?.value || null;
  }, [presetId, effSize]);

  const applyPreset = useCallback(
    (nextId, dims = effSize) => {
      setPresetId(nextId);
      if (!dims.w || !dims.h) return;
      if (nextId === "original") {
        setAutoDetectedLabel("");
        setCrop({ x: 0, y: 0, w: 1, h: 1 });
        return;
      }
      if (nextId === "custom") {
        setAutoDetectedLabel("");
        // Keep current crop so user can freely adjust any edge/corner from here
        return;
      }
      if (nextId === "auto") {
        const picked = pickSmartAutoRatio(dims.w, dims.h);
        setAutoDetectedLabel(picked.label);
        setCrop(buildCenteredCrop(dims.w, dims.h, picked.value));
        return;
      }
      const preset = RATIO_PRESETS.find((p) => p.id === nextId);
      if (preset?.value) {
        setAutoDetectedLabel("");
        setCrop(buildCenteredCrop(dims.w, dims.h, preset.value));
      }
    },
    [effSize]
  );

  const handleImageLoad = (e) => {
    const el = e.currentTarget;
    const nw = el.naturalWidth || 0;
    const nh = el.naturalHeight || 0;
    setNaturalSize({ w: nw, h: nh });
    if (initializedForUrlRef.current !== imgUrl && nw > 0 && nh > 0) {
      initializedForUrlRef.current = imgUrl;
      const smart = pickSmartAutoRatio(nw, nh);
      setAutoDetectedLabel(smart.label);
      if (defaultPreset === "auto") {
        setPresetId("auto");
        setCrop(buildCenteredCrop(nw, nh, smart.value));
      } else {
        setPresetId("original");
        setCrop({ x: 0, y: 0, w: 1, h: 1 });
      }
    }
  };

  const handleRotate = () => {
    const nextRot = (rotation + 90) % 360;
    setRotation(nextRot);
    const isRot90 = Math.abs(nextRot % 180) === 90;
    const nextDims = {
      w: isRot90 ? naturalSize.h : naturalSize.w,
      h: isRot90 ? naturalSize.w : naturalSize.h,
    };
    if (presetId === "auto") {
      const smart = pickSmartAutoRatio(nextDims.w, nextDims.h);
      setAutoDetectedLabel(smart.label);
      setCrop(buildCenteredCrop(nextDims.w, nextDims.h, smart.value));
    } else if (presetId === "original" || presetId === "custom") {
      setCrop({ x: 0, y: 0, w: 1, h: 1 });
    } else {
      const preset = RATIO_PRESETS.find((p) => p.id === presetId);
      if (preset?.value) {
        setCrop(buildCenteredCrop(nextDims.w, nextDims.h, preset.value));
      }
    }
  };

  const handleReset = () => {
    setRotation(0);
    setPresetId("original");
    setAutoDetectedLabel("");
    setCrop({ x: 0, y: 0, w: 1, h: 1 });
  };

  // Pointer drag / resize logic (works identically on mouse and touch)
  const startInteraction = (mode, e) => {
    e.preventDefault();
    e.stopPropagation();
    const wrapper = mediaWrapperRef.current;
    if (!wrapper || !displaySize.w || !displaySize.h) return;
    const rect = wrapper.getBoundingClientRect();
    dragStateRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      rectW: rect.width,
      rectH: rect.height,
      initialCrop: { ...crop },
      lockedRatio: activeLockedRatio,
      imgRatio: effSize.w && effSize.h ? effSize.w / effSize.h : 1,
    };
    setDragging(true);
  };

  useEffect(() => {
    if (!dragging) return undefined;

    const onPointerMove = (e) => {
      const st = dragStateRef.current;
      if (!st) return;
      const dx = (e.clientX - st.startX) / st.rectW;
      const dy = (e.clientY - st.startY) / st.rectH;
      const c = st.initialCrop;

      if (st.mode === "move") {
        const nx = clamp(c.x + dx, 0, 1 - c.w);
        const ny = clamp(c.y + dy, 0, 1 - c.h);
        setCrop({ ...c, x: nx, y: ny });
        return;
      }

      // Convert locked pixel aspect ratio into normalized coordinate ratio:
      // (w * imgW) / (h * imgH) = lockedRatio => w / h = lockedRatio / imgRatio
      const normRatio = st.lockedRatio ? st.lockedRatio / st.imgRatio : null;

      if (!normRatio) {
        // Freeform Custom resize on any corner or edge
        let left = c.x;
        let top = c.y;
        let right = c.x + c.w;
        let bottom = c.y + c.h;

        if (st.mode.includes("w")) {
          left = clamp(c.x + dx, 0, right - MIN_CROP_NORM);
        }
        if (st.mode.includes("e")) {
          right = clamp(c.x + c.w + dx, left + MIN_CROP_NORM, 1);
        }
        if (st.mode.includes("n")) {
          top = clamp(c.y + dy, 0, bottom - MIN_CROP_NORM);
        }
        if (st.mode.includes("s")) {
          bottom = clamp(c.y + c.h + dy, top + MIN_CROP_NORM, 1);
        }
        setCrop({
          x: left,
          y: top,
          w: right - left,
          h: bottom - top,
        });
        return;
      }

      // Locked aspect ratio resize
      let anchorX = c.x;
      let anchorY = c.y;
      const right0 = c.x + c.w;
      const bottom0 = c.y + c.h;
      const centerX = c.x + c.w / 2;
      const centerY = c.y + c.h / 2;

      const minW = Math.max(MIN_CROP_NORM, MIN_CROP_NORM * normRatio);
      const minH = minW / normRatio;

      if (st.mode === "se") {
        anchorX = c.x;
        anchorY = c.y;
        const maxW = Math.min(1 - anchorX, (1 - anchorY) * normRatio);
        const rawW = Math.abs(dx) >= Math.abs(dy) ? c.w + dx : (c.h + dy) * normRatio;
        const w = clamp(rawW, minW, maxW);
        const h = w / normRatio;
        setCrop({ x: anchorX, y: anchorY, w, h });
      } else if (st.mode === "sw") {
        anchorX = right0;
        anchorY = c.y;
        const maxW = Math.min(anchorX, (1 - anchorY) * normRatio);
        const rawW = Math.abs(dx) >= Math.abs(dy) ? c.w - dx : (c.h + dy) * normRatio;
        const w = clamp(rawW, minW, maxW);
        const h = w / normRatio;
        setCrop({ x: anchorX - w, y: anchorY, w, h });
      } else if (st.mode === "ne") {
        anchorX = c.x;
        anchorY = bottom0;
        const maxW = Math.min(1 - anchorX, anchorY * normRatio);
        const rawW = Math.abs(dx) >= Math.abs(dy) ? c.w + dx : (c.h - dy) * normRatio;
        const w = clamp(rawW, minW, maxW);
        const h = w / normRatio;
        setCrop({ x: anchorX, y: anchorY - h, w, h });
      } else if (st.mode === "nw") {
        anchorX = right0;
        anchorY = bottom0;
        const maxW = Math.min(anchorX, anchorY * normRatio);
        const rawW = Math.abs(dx) >= Math.abs(dy) ? c.w - dx : (c.h - dy) * normRatio;
        const w = clamp(rawW, minW, maxW);
        const h = w / normRatio;
        setCrop({ x: anchorX - w, y: anchorY - h, w, h });
      } else if (st.mode === "e" || st.mode === "w") {
        const rawW = st.mode === "e" ? c.w + dx : c.w - dx;
        const maxHFromCenter = Math.min(centerY, 1 - centerY) * 2;
        const maxWFromEdge = st.mode === "e" ? 1 - c.x : right0;
        const maxW = Math.min(maxWFromEdge, maxHFromCenter * normRatio, normRatio);
        const w = clamp(rawW, minW, Math.max(minW, maxW));
        const h = w / normRatio;
        const nx = st.mode === "e" ? c.x : right0 - w;
        const ny = clamp(centerY - h / 2, 0, 1 - h);
        setCrop({ x: nx, y: ny, w, h });
      } else if (st.mode === "n" || st.mode === "s") {
        const rawH = st.mode === "s" ? c.h + dy : c.h - dy;
        const maxWFromCenter = Math.min(centerX, 1 - centerX) * 2;
        const maxHFromEdge = st.mode === "s" ? 1 - c.y : bottom0;
        const maxH = Math.min(maxHFromEdge, maxWFromCenter / normRatio, 1 / normRatio);
        const h = clamp(rawH, minH, Math.max(minH, maxH));
        const w = h * normRatio;
        const ny = st.mode === "s" ? c.y : bottom0 - h;
        const nx = clamp(centerX - w / 2, 0, 1 - w);
        setCrop({ x: nx, y: ny, w, h });
      }
    };

    const onPointerUp = () => {
      dragStateRef.current = null;
      setDragging(false);
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [dragging]);

  // Capture Escape so we close ONLY the cropper, not any underlying Radix Dialog
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onCancel]);

  const outPixels = useMemo(() => {
    if (!effSize.w || !effSize.h) return { w: 0, h: 0 };
    return {
      w: Math.max(1, Math.round(crop.w * effSize.w)),
      h: Math.max(1, Math.round(crop.h * effSize.h)),
    };
  }, [crop, effSize]);

  const isUntouched =
    rotation % 360 === 0 &&
    crop.x <= 0.002 &&
    crop.y <= 0.002 &&
    crop.w >= 0.996 &&
    crop.h >= 0.996;

  const handleApply = async () => {
    if (busy) return;
    if (isUntouched) {
      onUseOriginal();
      return;
    }
    if (!imgRef.current || !naturalSize.w) {
      onUseOriginal();
      return;
    }
    setBusy(true);
    try {
      const resultFile = await renderCroppedFile(file, imgRef.current, crop, rotation);
      onConfirm(resultFile);
    } catch {
      onUseOriginal();
    } finally {
      setBusy(false);
    }
  };

  // Compute rotation CSS transform for live preview image inside mediaWrapperRef
  const previewImgStyle = useMemo(() => {
    if (!displaySize.w || !displaySize.h) return {};
    const isRot90 = Math.abs(rotation % 180) === 90;
    const rawW = isRot90 ? displaySize.h : displaySize.w;
    const rawH = isRot90 ? displaySize.w : displaySize.h;
    return {
      width: `${rawW}px`,
      height: `${rawH}px`,
      position: "absolute",
      left: "50%",
      top: "50%",
      transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
      maxWidth: "none",
      maxHeight: "none",
    };
  }, [displaySize, rotation]);

  const content = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Atur & Potong Gambar"
      style={{ pointerEvents: "auto" }}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/75 p-3 sm:p-5 backdrop-blur-xs"
      data-testid="global-image-cropper-modal"
    >
      <div className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-surface text-ink shadow-2xl">
        {/* Top Header */}
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-brand">
              <Crop size={17} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-sm font-bold text-ink">
                  Atur & Potong Gambar
                </h2>
                {totalImages > 1 && (
                  <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-brand">
                    {currentIndex + 1} / {totalImages}
                  </span>
                )}
              </div>
              <p className="truncate text-xs text-sub">
                {file?.name || "gambar"}
                {outPixels.w > 0 && (
                  <span className="ml-2 font-mono tabular-nums text-sub">
                    · {outPixels.w} × {outPixels.h} px
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={handleRotate}
              title="Putar 90°"
              className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border bg-surface px-2.5 text-xs font-semibold text-sub transition hover:bg-surface2 hover:text-ink cursor-pointer"
            >
              <RotateCw size={14} />
              <span className="hidden sm:inline">Putar</span>
            </button>
            <button
              type="button"
              onClick={handleReset}
              title="Reset ke awal"
              className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border bg-surface px-2.5 text-xs font-semibold text-sub transition hover:bg-surface2 hover:text-ink cursor-pointer"
            >
              <RotateCcw size={14} />
              <span className="hidden sm:inline">Reset</span>
            </button>
            <button
              type="button"
              onClick={onCancel}
              aria-label="Tutup"
              className="ml-1 inline-flex h-8 w-8 items-center justify-center rounded-lg text-sub transition hover:bg-surface2 hover:text-ink cursor-pointer"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {/* Ratio Selector Toolbar */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-border bg-surface2/45 px-4 py-2.5 sm:px-5">
          {RATIO_PRESETS.map((preset) => {
            const active = presetId === preset.id;
            const Icon = preset.icon;
            const labelText =
              preset.id === "auto" && active && autoDetectedLabel
                ? `Auto (${autoDetectedLabel})`
                : preset.label;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                data-testid={`crop-ratio-${preset.id}`}
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? "border-brand bg-brand text-white shadow-xs"
                    : "border-border bg-surface text-sub hover:border-brand/40 hover:text-ink"
                }`}
              >
                {Icon && <Icon size={13} />}
                {preset.id === "custom" && <Maximize2 size={12} />}
                <span>{labelText}</span>
              </button>
            );
          })}
        </div>

        {/* Interactive Stage */}
        <div
          ref={stageContainerRef}
          className="relative flex h-[48vh] min-h-[260px] max-h-[480px] w-full select-none items-center justify-center overflow-hidden bg-slate-950 p-4"
        >
          {imgUrl && (
            <div
              ref={mediaWrapperRef}
              style={{
                width: displaySize.w || undefined,
                height: displaySize.h || undefined,
              }}
              className="relative overflow-hidden rounded-sm shadow-2xl touch-none"
            >
              {/* Source image */}
              <img
                ref={imgRef}
                src={imgUrl}
                alt={file?.name || "Pratinjau gambar"}
                onLoad={handleImageLoad}
                draggable={false}
                style={displaySize.w ? previewImgStyle : { maxHeight: "42vh", maxWidth: "100%" }}
                className="pointer-events-none select-none"
              />

              {/* Crop Selection Overlay */}
              {displaySize.w > 0 && displaySize.h > 0 && (
                <div
                  onPointerDown={(e) => startInteraction("move", e)}
                  style={{
                    left: `${crop.x * 100}%`,
                    top: `${crop.y * 100}%`,
                    width: `${crop.w * 100}%`,
                    height: `${crop.h * 100}%`,
                    boxShadow: "0 0 0 9999px rgba(2, 6, 23, 0.62)",
                  }}
                  className="absolute cursor-move border-2 border-white touch-none"
                >
                  {/* Rule-of-thirds grid */}
                  <div className="pointer-events-none absolute inset-0">
                    <div className="absolute left-1/3 top-0 h-full w-px bg-white/30" />
                    <div className="absolute left-2/3 top-0 h-full w-px bg-white/30" />
                    <div className="absolute left-0 top-1/3 h-px w-full bg-white/30" />
                    <div className="absolute left-0 top-2/3 h-px w-full bg-white/30" />
                  </div>

                  {/* Corner Handles */}
                  <div
                    onPointerDown={(e) => startInteraction("nw", e)}
                    className="absolute -left-2 -top-2 flex h-6 w-6 cursor-nwse-resize items-start justify-start p-0.5 touch-none"
                  >
                    <span className="h-3.5 w-3.5 rounded-tl-xs border-l-[3px] border-t-[3px] border-white shadow-sm" />
                  </div>
                  <div
                    onPointerDown={(e) => startInteraction("ne", e)}
                    className="absolute -right-2 -top-2 flex h-6 w-6 cursor-nesw-resize items-start justify-end p-0.5 touch-none"
                  >
                    <span className="h-3.5 w-3.5 rounded-tr-xs border-r-[3px] border-t-[3px] border-white shadow-sm" />
                  </div>
                  <div
                    onPointerDown={(e) => startInteraction("sw", e)}
                    className="absolute -bottom-2 -left-2 flex h-6 w-6 cursor-nesw-resize items-end justify-start p-0.5 touch-none"
                  >
                    <span className="h-3.5 w-3.5 rounded-bl-xs border-b-[3px] border-l-[3px] border-white shadow-sm" />
                  </div>
                  <div
                    onPointerDown={(e) => startInteraction("se", e)}
                    className="absolute -bottom-2 -right-2 flex h-6 w-6 cursor-nwse-resize items-end justify-end p-0.5 touch-none"
                  >
                    <span className="h-3.5 w-3.5 rounded-br-xs border-b-[3px] border-r-[3px] border-white shadow-sm" />
                  </div>

                  {/* Edge Handles (especially intuitive in Custom & locked modes) */}
                  <div
                    onPointerDown={(e) => startInteraction("n", e)}
                    className="absolute -top-2 left-1/2 flex h-4 w-10 -translate-x-1/2 cursor-ns-resize items-center justify-center touch-none"
                  >
                    <span className="h-1 w-6 rounded-full bg-white shadow-sm" />
                  </div>
                  <div
                    onPointerDown={(e) => startInteraction("s", e)}
                    className="absolute -bottom-2 left-1/2 flex h-4 w-10 -translate-x-1/2 cursor-ns-resize items-center justify-center touch-none"
                  >
                    <span className="h-1 w-6 rounded-full bg-white shadow-sm" />
                  </div>
                  <div
                    onPointerDown={(e) => startInteraction("w", e)}
                    className="absolute -left-2 top-1/2 flex h-10 w-4 -translate-y-1/2 cursor-ew-resize items-center justify-center touch-none"
                  >
                    <span className="h-6 w-1 rounded-full bg-white shadow-sm" />
                  </div>
                  <div
                    onPointerDown={(e) => startInteraction("e", e)}
                    className="absolute -right-2 top-1/2 flex h-10 w-4 -translate-y-1/2 cursor-ew-resize items-center justify-center touch-none"
                  >
                    <span className="h-6 w-1 rounded-full bg-white shadow-sm" />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface px-4 py-3 sm:px-5">
          <div className="min-w-0 text-xs text-sub">
            {isGif ? (
              <span>GIF terdeteksi — pilih "Gunakan Asli" agar animasi tetap aktif.</span>
            ) : presetId === "custom" ? (
              <span>Tarik sudut atau sisi kotak untuk mengatur ukuran bebas.</span>
            ) : (
              <span>Geser kotak atau tarik sudut untuk menyesuaikan bidang potong.</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={busy}
              className="inline-flex h-9 items-center whitespace-nowrap rounded-lg border border-border bg-surface px-3.5 text-xs font-semibold text-sub transition hover:bg-surface2 hover:text-ink cursor-pointer"
            >
              Batal
            </button>
            {totalImages > 1 && currentIndex < totalImages - 1 && (
              <button
                type="button"
                onClick={onUseAllOriginal}
                disabled={busy}
                className="inline-flex h-9 items-center whitespace-nowrap rounded-lg border border-border bg-surface px-3.5 text-xs font-semibold text-ink transition hover:bg-surface2 cursor-pointer"
              >
                Semua Asli
              </button>
            )}
            <button
              type="button"
              onClick={onUseOriginal}
              disabled={busy}
              className="inline-flex h-9 items-center whitespace-nowrap rounded-lg border border-border bg-surface2/70 px-3.5 text-xs font-semibold text-ink transition hover:bg-surface2 cursor-pointer"
              data-testid="crop-use-original-btn"
            >
              Gunakan Asli
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={busy}
              className="btn-accent inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-4 text-xs font-semibold text-white shadow-xs disabled:opacity-50 cursor-pointer"
              data-testid="crop-apply-btn"
            >
              <Check size={14} />
              <span>
                {busy
                  ? "Memproses..."
                  : currentIndex + 1 < totalImages
                    ? "Terapkan & Lanjut"
                    : "Terapkan"}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(content, document.body);
}

/**
 * Mount once at the root of the application (<App />).
 * Automatically intercepts ALL <input type="file"> image uploads across the entire app
 * and also serves imperative calls from drag-and-drop / clipboard paste via requestImageCrop().
 */
export default function GlobalImageCropper() {
  const [session, setSession] = useState(null);
  const queueRef = useRef([]);

  const startNextSession = useCallback(() => {
    if (queueRef.current.length === 0) {
      setSession(null);
      return;
    }
    const next = queueRef.current.shift();
    setSession(next);
  }, []);

  const enqueueCrop = useCallback((rawFiles, options = {}) => {
    return new Promise((resolve) => {
      const items = rawFiles.map((file) => ({
        file,
        croppable: isCroppableImageFile(file),
        result: file,
      }));
      const croppableIndices = items
        .map((it, idx) => (it.croppable ? idx : -1))
        .filter((idx) => idx >= 0);

      if (croppableIndices.length === 0) {
        resolve(rawFiles);
        return;
      }

      const job = {
        items,
        croppableIndices,
        cursor: 0,
        defaultPreset: options.defaultPreset || "original",
        resolve,
      };

      setSession((curr) => {
        if (!curr) return job;
        queueRef.current.push(job);
        return curr;
      });
    });
  }, []);

  // Register imperative handler
  useEffect(() => {
    activeCropHandler = enqueueCrop;
    return () => {
      if (activeCropHandler === enqueueCrop) activeCropHandler = null;
    };
  }, [enqueueCrop]);

  // Global capture-phase <input type="file"> interceptor
  useEffect(() => {
    const onCaptureChange = (event) => {
      const input = event.target;
      if (!(input instanceof HTMLInputElement) || input.type !== "file") return;
      if (input.dataset.croppedBypass === "1" || input.dataset.enableCrop !== "1") return;

      const rawFiles = Array.from(input.files || []);
      if (rawFiles.length === 0) return;
      if (!rawFiles.some(isCroppableImageFile)) return;

      // Stop React's bubble listener from firing with uncropped files
      event.stopImmediatePropagation();
      event.stopPropagation();

      // Clear native input value so cancelling and re-picking the exact same file works cleanly
      try {
        input.value = "";
      } catch {}

      const defaultPreset = input.dataset.cropPreset || "original";

      enqueueCrop(rawFiles, { defaultPreset }).then((processed) => {
        if (!processed || processed.length === 0) return;
        if (!input.isConnected) return;
        try {
          const tracker = input._valueTracker;
          if (tracker && typeof tracker.setValue === "function") {
            tracker.setValue("");
          }
          const dt = new DataTransfer();
          for (const f of processed) dt.items.add(f);
          input.files = dt.files;
          input.dataset.croppedBypass = "1";
          input.dispatchEvent(new Event("change", { bubbles: true }));
        } catch {
          // Fallback: if browser blocks DataTransfer assignment, do nothing destructive
        } finally {
          delete input.dataset.croppedBypass;
        }
      });
    };

    document.addEventListener("change", onCaptureChange, true);
    return () => document.removeEventListener("change", onCaptureChange, true);
  }, [enqueueCrop]);

  const finishSession = useCallback(
    (resultFiles) => {
      if (session?.resolve) {
        session.resolve(resultFiles);
      }
      startNextSession();
    },
    [session, startNextSession]
  );

  const commitCurrentFile = useCallback(
    (nextFile) => {
      if (!session) return;
      const itemIdx = session.croppableIndices[session.cursor];
      const nextItems = session.items.map((it, i) =>
        i === itemIdx ? { ...it, result: nextFile } : it
      );
      const nextCursor = session.cursor + 1;
      if (nextCursor >= session.croppableIndices.length) {
        finishSession(nextItems.map((it) => it.result));
      } else {
        setSession({
          ...session,
          items: nextItems,
          cursor: nextCursor,
        });
      }
    },
    [session, finishSession]
  );

  const handleUseOriginal = useCallback(() => {
    if (!session) return;
    const itemIdx = session.croppableIndices[session.cursor];
    commitCurrentFile(session.items[itemIdx].file);
  }, [session, commitCurrentFile]);

  const handleUseAllOriginal = useCallback(() => {
    if (!session) return;
    finishSession(session.items.map((it) => it.result));
  }, [session, finishSession]);

  const handleCancel = useCallback(() => {
    finishSession(null);
  }, [finishSession]);

  if (!session) return null;
  const activeItemIdx = session.croppableIndices[session.cursor];
  const activeFile = session.items[activeItemIdx]?.file;
  if (!activeFile) return null;

  return (
    <ImageCropDialog
      key={`${activeFile.name}-${activeFile.size}-${session.cursor}`}
      file={activeFile}
      currentIndex={session.cursor}
      totalImages={session.croppableIndices.length}
      defaultPreset={session.defaultPreset}
      onConfirm={commitCurrentFile}
      onUseOriginal={handleUseOriginal}
      onUseAllOriginal={handleUseAllOriginal}
      onCancel={handleCancel}
    />
  );
}
