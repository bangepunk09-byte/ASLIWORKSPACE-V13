import { useCallback, useEffect, useRef, useState } from "react";
import { ZoomIn, ZoomOut, RotateCcw, Upload, Check, Loader2, Move } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "./ui/dialog";
import { uploadFile, errMsg } from "../lib/api";

const OUTPUT_W = 900;
const OUTPUT_H = 1200;
const STAGE_W = 285;
const STAGE_H = 380; // Exact 3:4 vertical aspect ratio

export default function PortraitCropperModal({
  open,
  onOpenChange,
  initialFile = null,
  employeeName = "",
  onCropped,
}) {
  const [srcUrl, setSrcUrl] = useState("");
  const [imgMeta, setImgMeta] = useState(null); // { naturalWidth, naturalHeight }
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);

  const imgRef = useRef(null);
  const fileInputRef = useRef(null);
  const dragRef = useRef(null);
  const objectUrlRef = useRef(null);

  const revokeObjectUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  const loadFile = useCallback(
    (file) => {
      if (!file) return;
      if (!String(file.type || "").startsWith("image/")) {
        toast.error("Pilih berkas gambar (JPG, PNG, atau WebP).");
        return;
      }
      revokeObjectUrl();
      const url = URL.createObjectURL(file);
      objectUrlRef.current = url;
      setSrcUrl(url);
      setImgMeta(null);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
    },
    [revokeObjectUrl]
  );

  useEffect(() => {
    if (open && initialFile) {
      loadFile(initialFile);
    } else if (!open) {
      revokeObjectUrl();
      setSrcUrl("");
      setImgMeta(null);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
    }
  }, [open, initialFile, loadFile, revokeObjectUrl]);

  useEffect(() => () => revokeObjectUrl(), [revokeObjectUrl]);

  // Compute cover base dimensions for the 3:4 stage
  const getBaseDims = useCallback((meta) => {
    if (!meta || !meta.naturalWidth || !meta.naturalHeight) {
      return { baseW: STAGE_W, baseH: STAGE_H };
    }
    const imgRatio = meta.naturalWidth / meta.naturalHeight;
    const stageRatio = STAGE_W / STAGE_H; // 0.75
    if (imgRatio > stageRatio) {
      const baseH = STAGE_H;
      const baseW = STAGE_H * imgRatio;
      return { baseW, baseH };
    }
    const baseW = STAGE_W;
    const baseH = STAGE_W / imgRatio;
    return { baseW, baseH };
  }, []);

  const clampOffset = useCallback(
    (nx, ny, nextZoom, meta) => {
      const { baseW, baseH } = getBaseDims(meta || imgMeta);
      const dispW = baseW * nextZoom;
      const dispH = baseH * nextZoom;
      const maxX = Math.max(0, (dispW - STAGE_W) / 2);
      const maxY = Math.max(0, (dispH - STAGE_H) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, nx)),
        y: Math.max(-maxY, Math.min(maxY, ny)),
      };
    },
    [getBaseDims, imgMeta]
  );

  const handleImageLoad = (e) => {
    const img = e.currentTarget;
    const meta = { naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight };
    setImgMeta(meta);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  const handleZoomChange = (val) => {
    const nextZ = Math.max(1, Math.min(3, Number(val) || 1));
    setZoom(nextZ);
    setOffset((prev) => clampOffset(prev.x, prev.y, nextZ, imgMeta));
  };

  const handlePointerDown = (e) => {
    if (!imgMeta) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDragging(true);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handlePointerMove = (e) => {
    if (!dragging || !dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset(clampOffset(dragRef.current.origX + dx, dragRef.current.origY + dy, zoom, imgMeta));
  };

  const handlePointerUp = (e) => {
    if (!dragging) return;
    setDragging(false);
    dragRef.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  };

  const handleWheel = (e) => {
    if (!imgMeta) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.12 : -0.12;
    handleZoomChange(Number((zoom + delta).toFixed(2)));
  };

  const handleSave = async () => {
    if (!imgRef.current || !imgMeta) {
      toast.error("Pilih foto terlebih dahulu.");
      return;
    }
    setSaving(true);
    try {
      const { baseW, baseH } = getBaseDims(imgMeta);
      const dispW = baseW * zoom;
      const dispH = baseH * zoom;

      // Top-left of displayed image relative to stage top-left
      const imgLeft = (STAGE_W - dispW) / 2 + offset.x;
      const imgTop = (STAGE_H - dispH) / 2 + offset.y;

      // Convert stage [0..STAGE_W, 0..STAGE_H] into source natural image coordinates
      const scaleToNaturalX = imgMeta.naturalWidth / dispW;
      const scaleToNaturalY = imgMeta.naturalHeight / dispH;

      const sx = Math.max(0, -imgLeft * scaleToNaturalX);
      const sy = Math.max(0, -imgTop * scaleToNaturalY);
      const sw = Math.min(imgMeta.naturalWidth - sx, STAGE_W * scaleToNaturalX);
      const sh = Math.min(imgMeta.naturalHeight - sy, STAGE_H * scaleToNaturalY);

      const canvas = document.createElement("canvas");
      canvas.width = OUTPUT_W;
      canvas.height = OUTPUT_H;
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.fillStyle = "#0F172A";
      ctx.fillRect(0, 0, OUTPUT_W, OUTPUT_H);
      ctx.drawImage(imgRef.current, sx, sy, sw, sh, 0, 0, OUTPUT_W, OUTPUT_H);

      const blob = await new Promise((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/jpeg", 0.93)
      );
      if (!blob) throw new Error("Gagal merender hasil potongan foto.");

      const safeSlug = String(employeeName || "karyawan")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "karyawan";
      const file = new File([blob], `portrait-3x4-${safeSlug}-${Date.now()}.jpg`, {
        type: "image/jpeg",
      });

      const uploaded = await uploadFile(file, { skipCompress: true });
      const url = uploaded?.url || (uploaded?.id ? `/api/files/${uploaded.id}` : "");
      if (!url) throw new Error("Server tidak mengembalikan URL foto.");

      await onCropped?.({
        url,
        id: uploaded?.id || "",
        name: uploaded?.name || file.name,
      });
      onOpenChange(false);
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengunggah foto potret 3:4."));
    } finally {
      setSaving(false);
    }
  };

  const { baseW, baseH } = getBaseDims(imgMeta);
  const dispW = baseW * zoom;
  const dispH = baseH * zoom;

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
      <DialogContent className="max-w-md bg-surface p-0 overflow-hidden" data-testid="portrait-cropper-modal">
        <DialogHeader className="border-b border-border px-5 py-4 text-left">
          <DialogTitle className="text-base font-bold text-ink">
            Atur Potongan Foto Potret 3:4
          </DialogTitle>
          <DialogDescription className="text-xs text-sub mt-0.5">
            {employeeName
              ? `Geser dan perbesar foto ${employeeName} agar posisi wajah pas di bingkai vertikal 3:4 (900×1200 px).`
              : "Geser dan perbesar foto agar posisi wajah pas di bingkai vertikal 3:4 (900×1200 px)."}
          </DialogDescription>
        </DialogHeader>

        <div className="px-5 py-4 space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) loadFile(f);
              e.target.value = "";
            }}
          />

          {!srcUrl ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mx-auto flex flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed border-border bg-surface2/50 hover:border-brand/60 hover:bg-surface2 transition-colors cursor-pointer"
              style={{ width: STAGE_W, height: STAGE_H }}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand/10 text-brand">
                <Upload size={22} />
              </div>
              <div className="text-center px-5">
                <p className="text-xs font-bold text-ink">Pilih Foto Karyawan</p>
                <p className="text-[11px] text-sub mt-1">
                  Format JPG, PNG, atau WebP · otomatis dipotong ke rasio vertikal 3:4
                </p>
              </div>
            </button>
          ) : (
            <div className="flex flex-col items-center gap-3">
              {/* Interactive 3:4 Crop Viewport */}
              <div
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onWheel={handleWheel}
                className={`relative overflow-hidden rounded-2xl border-2 border-brand/70 bg-slate-950 select-none touch-none shadow-sm ${
                  dragging ? "cursor-grabbing" : "cursor-grab"
                }`}
                style={{ width: STAGE_W, height: STAGE_H }}
              >
                <img
                  ref={imgRef}
                  src={srcUrl}
                  alt="Preview crop 3:4"
                  onLoad={handleImageLoad}
                  draggable={false}
                  className="pointer-events-none absolute max-w-none select-none"
                  style={{
                    width: dispW,
                    height: dispH,
                    left: (STAGE_W - dispW) / 2 + offset.x,
                    top: (STAGE_H - dispH) / 2 + offset.y,
                  }}
                />
                {/* Rule-of-thirds overlay guides */}
                <div className="pointer-events-none absolute inset-0">
                  <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/25" />
                  <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/25" />
                  <div className="absolute top-1/3 left-0 right-0 h-px bg-white/25" />
                  <div className="absolute top-2/3 left-0 right-0 h-px bg-white/25" />
                </div>
                <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-0.5 text-[10px] font-semibold text-white/90 backdrop-blur-xs">
                  <Move size={10} />
                  <span>Geser posisi wajah</span>
                </div>
              </div>

              {/* Zoom Controls */}
              <div className="w-full max-w-[300px] space-y-2">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleZoomChange(Number((zoom - 0.15).toFixed(2)))}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface2/70 text-sub hover:text-ink cursor-pointer"
                    title="Perkecil"
                  >
                    <ZoomOut size={13} />
                  </button>
                  <input
                    type="range"
                    min="1"
                    max="3"
                    step="0.02"
                    value={zoom}
                    onChange={(e) => handleZoomChange(e.target.value)}
                    className="flex-1 accent-brand cursor-pointer"
                    aria-label="Zoom foto"
                  />
                  <button
                    type="button"
                    onClick={() => handleZoomChange(Number((zoom + 0.15).toFixed(2)))}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface2/70 text-sub hover:text-ink cursor-pointer"
                    title="Perbesar"
                  >
                    <ZoomIn size={13} />
                  </button>
                  <span className="w-10 text-right text-[11px] font-semibold text-sub tabular-nums">
                    {zoom.toFixed(1)}×
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setZoom(1);
                      setOffset({ x: 0, y: 0 });
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-sub hover:text-ink cursor-pointer"
                  >
                    <RotateCcw size={12} />
                    <span>Reset Posisi</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 font-semibold text-brand hover:underline cursor-pointer"
                  >
                    <Upload size={12} />
                    <span>Ganti Foto</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border bg-surface2/40 px-5 py-3">
          <button
            type="button"
            disabled={saving}
            onClick={() => onOpenChange(false)}
            className="h-9 rounded-xl border border-border bg-surface px-4 text-xs font-semibold text-sub hover:text-ink cursor-pointer disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={saving || !imgMeta}
            onClick={handleSave}
            className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-bold cursor-pointer disabled:opacity-50"
            data-testid="portrait-cropper-save-btn"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            <span>{saving ? "Menyimpan..." : "Simpan Foto 3:4"}</span>
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
