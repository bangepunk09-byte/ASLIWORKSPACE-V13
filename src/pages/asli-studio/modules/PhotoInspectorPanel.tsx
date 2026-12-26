import React, { useMemo, useRef, useState } from "react";
import {
  Brush,
  ChevronDown,
  ChevronUp,
  Columns2,
  Contrast,
  Crop,
  Droplet,
  Eraser,
  Expand,
  Eye,
  FlipHorizontal2,
  FlipVertical2,
  Image as ImageIcon,
  Loader2,
  PaintBucket,
  RotateCcw,
  RotateCw,
  Scissors,
  Sparkles,
  Stamp,
  Sun,
  SunDim,
  Thermometer,
  Upload,
  Wand2,
  Waves,
} from "lucide-react";
import { AppSelect } from "../../../components/ui/select";
import {
  DEFAULT_PHOTO_BASIC,
  DEFAULT_PHOTO_COLOR,
  DEFAULT_PHOTO_FILTERS,
  type AiStatusInfo,
  type BlendModeId,
  type GraphicNode,
  type HslBandKey,
  type PhotoBasicAdjustments,
  type PhotoColorCorrection,
  type PhotoFilterSettings,
} from "../studioTypes";
import { BLEND_MODES, HSL_BANDS, buildCurveSvgPath } from "./photoPixelEngine";

export type RetouchToolId =
  | "brush"
  | "eraser"
  | "clone"
  | "heal"
  | "blur"
  | "dodge"
  | "burn"
  | "sponge"
  | "liquify"
  | "redeye";

export interface PhotoInspectorSharedProps {
  imageNode: GraphicNode | null;
  availableImages: GraphicNode[];
  onSelectImageNode: (nodeId: string) => void;
  onUpdateImageNode: (patch: Partial<GraphicNode>) => void;
  onUploadPhotoToArtboard: () => void;
  onInsertSamplePhoto: (variant?: "editorial" | "product" | "architecture") => void;
  histogram: { r: number[]; g: number[]; b: number[] };
  compareSplit: boolean;
  onToggleCompareSplit: () => void;
  splitPct: number;
  onSplitPctChange: (v: number) => void;
  // Retouching tool state shared with canvas
  activeRetouchTool: RetouchToolId | null;
  onActivateRetouchTool: (t: RetouchToolId | null) => void;
  brushSize: number;
  onBrushSizeChange: (v: number) => void;
  brushOpacity: number;
  onBrushOpacityChange: (v: number) => void;
  brushHardness: number;
  onBrushHardnessChange: (v: number) => void;
  brushColor: string;
  onBrushColorChange: (v: string) => void;
  cloneSource: { x: number; y: number } | null;
  aiStatus: AiStatusInfo;
  onRunAiRemoveBg?: (sensitivity: number) => Promise<void>;
  onRunAiExpand?: (aspectRatio: string, prompt: string) => Promise<void>;
  aiBusy?: "remove_bg" | "expand" | null;
}

function EmptyImagePrompt({
  availableImages,
  onSelectImageNode,
  onUploadPhotoToArtboard,
  onInsertSamplePhoto,
}: Pick<
  PhotoInspectorSharedProps,
  "availableImages" | "onSelectImageNode" | "onUploadPhotoToArtboard" | "onInsertSamplePhoto"
>) {
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900/60">
      <div className="flex items-start gap-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0F172A] text-white dark:bg-[#FF5364]">
          <ImageIcon size={15} />
        </div>
        <div>
          <p className="font-bold text-slate-900 dark:text-white">Pilih atau Tambahkan Foto</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            Klik gambar di artboard untuk mengatur Basic Adjustments, Color Correction, atau Retouching.
          </p>
        </div>
      </div>

      {availableImages.length > 0 && (
        <div className="space-y-1.5 border-t border-slate-200 pt-2.5 dark:border-slate-800">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Foto di Artboard Aktif</p>
          <div className="space-y-1">
            {availableImages.map((img) => (
              <button
                key={img.id}
                type="button"
                onClick={() => onSelectImageNode(img.id)}
                className="flex w-full items-center gap-2 rounded-lg border border-slate-200 bg-white p-1.5 text-left hover:border-[#FF5364] dark:border-slate-700 dark:bg-slate-950 cursor-pointer"
              >
                {img.src && <img src={img.src} alt={img.name} className="h-8 w-8 rounded object-cover" />}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold text-slate-800 dark:text-slate-100">{img.name}</div>
                  <div className="text-[10px] text-slate-400">
                    {Math.round(img.width)}×{Math.round(img.height)}
                  </div>
                </div>
                <span className="text-[10px] font-bold text-[#FF5364]">Edit</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-1.5 pt-1">
        <button
          type="button"
          onClick={onUploadPhotoToArtboard}
          className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-[#0F172A] text-xs font-bold text-white hover:bg-slate-800 dark:bg-[#FF5364] cursor-pointer"
        >
          <Upload size={13} />
          <span>Unggah Foto ke Artboard</span>
        </button>
        <button
          type="button"
          onClick={() => onInsertSamplePhoto("editorial")}
          className="flex h-8 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:border-[#FF5364] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 cursor-pointer"
        >
          <Sparkles size={12} className="text-[#FF5364]" />
          <span>Gunakan Contoh Foto Studio</span>
        </button>
      </div>
    </div>
  );
}

export const AdjustTabInspector = React.memo(function AdjustTabInspector(
  props: PhotoInspectorSharedProps & {
    adjustMode: "basic" | "professional" | "retouching";
    onAdjustModeChange: (m: "basic" | "professional" | "retouching") => void;
  }
) {
  const {
    imageNode,
    availableImages,
    onSelectImageNode,
    onUpdateImageNode,
    onUploadPhotoToArtboard,
    onInsertSamplePhoto,
    histogram,
    compareSplit,
    onToggleCompareSplit,
    splitPct,
    onSplitPctChange,
    adjustMode,
    onAdjustModeChange,
    activeRetouchTool,
    onActivateRetouchTool,
    brushSize,
    onBrushSizeChange,
    brushOpacity,
    onBrushOpacityChange,
    brushHardness,
    onBrushHardnessChange,
    brushColor,
    onBrushColorChange,
    cloneSource,
  } = props;

  const [detailOpen, setDetailOpen] = useState(false);
  const [transformOpen, setTransformOpen] = useState(false);
  const [colorSubTab, setColorSubTab] = useState<"curves" | "levels" | "balance" | "hsl" | "creative">("curves");
  const [channelTab, setChannelTab] = useState<"rgb" | "r" | "g" | "b">("rgb");
  const [hslBand, setHslBand] = useState<HslBandKey>("master");
  const [dragCurveIdx, setDragCurveIdx] = useState<number | null>(null);
  const curveSvgRef = useRef<SVGSVGElement>(null);
  const curveDragRafRef = useRef<number>(0);

  const basic: PhotoBasicAdjustments = useMemo(
    () => ({ ...DEFAULT_PHOTO_BASIC, ...(imageNode?.basic || {}) }),
    [imageNode?.basic]
  );
  const color: PhotoColorCorrection = useMemo(
    () => imageNode?.color || DEFAULT_PHOTO_COLOR,
    [imageNode?.color]
  );
  const histMax = useMemo(() => Math.max(1, ...histogram.r, ...histogram.g, ...histogram.b), [histogram]);

  if (!imageNode) {
    return (
      <EmptyImagePrompt
        availableImages={availableImages}
        onSelectImageNode={onSelectImageNode}
        onUploadPhotoToArtboard={onUploadPhotoToArtboard}
        onInsertSamplePhoto={onInsertSamplePhoto}
      />
    );
  }

  const updateBasicKey = (key: keyof PhotoBasicAdjustments, val: number) => {
    onUpdateImageNode({
      basicEnabled: true,
      basic: { ...basic, [key]: val },
    });
  };

  const updateColor = (nextColor: PhotoColorCorrection) => {
    onUpdateImageNode({
      color: { ...nextColor, enabled: true },
    });
  };

  const resetAllAdjustments = () => {
    onUpdateImageNode({
      basicEnabled: true,
      basic: { ...DEFAULT_PHOTO_BASIC },
      color: JSON.parse(JSON.stringify(DEFAULT_PHOTO_COLOR)),
      filters: { ...DEFAULT_PHOTO_FILTERS },
      straighten: 0,
    });
  };

  const topBasicControls: Array<{
    key: keyof PhotoBasicAdjustments;
    label: string;
    icon: any;
    min: number;
    max: number;
    trackStyle?: string;
  }> = [
    { key: "exposure", label: "Exposure", icon: SunDim, min: -100, max: 100 },
    { key: "brightness", label: "Kecerahan", icon: Sun, min: -100, max: 100 },
    { key: "contrast", label: "Kontras", icon: Contrast, min: -100, max: 100 },
    { key: "saturation", label: "Saturasi", icon: PaintBucket, min: -100, max: 100 },
    { key: "vibrance", label: "Vibrance", icon: Sparkles, min: -100, max: 100 },
    {
      key: "temperature",
      label: "Temperatur",
      icon: Thermometer,
      min: -100,
      max: 100,
      trackStyle: "linear-gradient(90deg, #3B82F6 0%, #E2E8F0 50%, #F59E0B 100%)",
    },
    {
      key: "tint",
      label: "Tint",
      icon: Droplet,
      min: -100,
      max: 100,
      trackStyle: "linear-gradient(90deg, #22C55E 0%, #E2E8F0 50%, #D946EF 100%)",
    },
  ];

  const detailControls: Array<{
    key: keyof PhotoBasicAdjustments;
    label: string;
    min: number;
    max: number;
    step?: number;
    def: number;
  }> = [
    { key: "highlights", label: "Highlights", min: -100, max: 100, def: 0 },
    { key: "shadows", label: "Shadows", min: -100, max: 100, def: 0 },
    { key: "whites", label: "Whites", min: -100, max: 100, def: 0 },
    { key: "blacks", label: "Blacks", min: -100, max: 100, def: 0 },
    { key: "gamma", label: "Gamma", min: 0.2, max: 3, step: 0.05, def: 1 },
    { key: "clarity", label: "Clarity", min: -100, max: 100, def: 0 },
    { key: "texture", label: "Texture", min: -100, max: 100, def: 0 },
    { key: "sharpness", label: "Sharpness", min: 0, max: 100, def: 0 },
    { key: "dehaze", label: "Dehaze", min: -100, max: 100, def: 0 },
    { key: "vignette", label: "Vignette", min: -100, max: 100, def: 0 },
    { key: "grain", label: "Grain", min: 0, max: 100, def: 0 },
    { key: "blur", label: "Soft Blur", min: 0, max: 25, def: 0 },
  ];

  const activeCurvePoints = color.curves[channelTab];
  const activeLevelCh = color.levels[channelTab];

  return (
    <div className="space-y-4 text-[13px]">
      {/* 3-Way Segmented Control matching ASLISPACE pill tabs: Basic | Professional | Retouching */}
      <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1.5 dark:bg-slate-800/80">
        {(
          [
            { id: "basic", label: "Basic" },
            { id: "professional", label: "Professional" },
            { id: "retouching", label: "Retouching" },
          ] as const
        ).map((seg) => (
          <button
            key={seg.id}
            type="button"
            onClick={() => onAdjustModeChange(seg.id)}
            className={`h-9 rounded-lg text-[13px] font-bold transition-all cursor-pointer ${
              adjustMode === seg.id
                ? "bg-[#0F172A] text-white shadow-xs dark:bg-[#FF5364]"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            {seg.label}
          </button>
        ))}
      </div>

      {/* Before / After Compare Bar */}
      <div className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/50">
        <button
          type="button"
          onClick={onToggleCompareSplit}
          className={`inline-flex h-8 items-center gap-2 rounded-lg px-3 text-xs font-semibold cursor-pointer ${
            compareSplit
              ? "bg-[#FF5364] text-white shadow-xs"
              : "text-slate-700 hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-slate-800"
          }`}
        >
          <Columns2 size={14} />
          <span>Before / After</span>
        </button>
        {compareSplit ? (
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={5}
              max={95}
              value={splitPct}
              onChange={(e) => onSplitPctChange(Number(e.target.value))}
              className="h-2 w-24 cursor-pointer accent-[#FF5364]"
            />
            <span className="font-mono text-xs text-slate-500 tabular-nums">{splitPct}%</span>
          </div>
        ) : (
          <span className="max-w-[140px] truncate text-xs font-medium text-slate-400">{imageNode.name}</span>
        )}
      </div>

      {/* Pen Tool Mask Indicator */}
      {imageNode.clipPoints && imageNode.clipPoints.length >= 3 && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#FF5364]/30 bg-[#FF5364]/10 px-3 py-2 text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-[#FF5364]">
            <Crop size={14} />
            Crop Seleksi Pen Aktif ({imageNode.clipPoints.length} titik)
          </span>
          <button
            type="button"
            onClick={() => onUpdateImageNode({ clipPoints: undefined })}
            className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 shadow-2xs hover:text-[#FF5364] dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
          >
            Reset Crop
          </button>
        </div>
      )}

      {/* MODE 1: BASIC IMAGE ADJUSTMENTS */}
      {adjustMode === "basic" && (
        <div className="space-y-3.5">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-bold text-slate-900 dark:text-white">Basic Image Adjustments</span>
              <button
                type="button"
                onClick={() =>
                  onUpdateImageNode({
                    basicEnabled: true,
                    basic: { ...DEFAULT_PHOTO_BASIC },
                  })
                }
                className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-[#FF5364] dark:hover:bg-slate-800 cursor-pointer"
                title="Reset Basic Adjustments"
              >
                <RotateCcw size={14} />
              </button>
            </div>

            <div className="space-y-3.5">
              {topBasicControls.map((ctrl) => {
                const Icon = ctrl.icon;
                const val = basic[ctrl.key] ?? 0;
                const isModified = val !== 0;
                return (
                  <div key={ctrl.key} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => updateBasicKey(ctrl.key, 0)}
                        className="flex items-center gap-2 text-left cursor-pointer group"
                        title="Klik untuk reset ke 0"
                      >
                        <Icon
                          size={15}
                          className={isModified ? "text-[#FF5364]" : "text-slate-500 group-hover:text-slate-800 dark:text-slate-400"}
                        />
                        <span
                          className={`text-[13px] font-medium ${
                            isModified ? "text-[#FF5364] font-semibold" : "text-slate-700 dark:text-slate-200"
                          }`}
                        >
                          {ctrl.label}
                        </span>
                      </button>
                      <input
                        type="number"
                        min={ctrl.min}
                        max={ctrl.max}
                        value={val}
                        onChange={(e) => updateBasicKey(ctrl.key, Math.max(ctrl.min, Math.min(ctrl.max, Number(e.target.value) || 0)))}
                        className="h-8 w-16 rounded-lg border border-slate-200 bg-white px-2 text-center font-mono text-xs font-semibold text-slate-800 outline-none focus:border-[#FF5364] tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <input
                      type="range"
                      min={ctrl.min}
                      max={ctrl.max}
                      value={val}
                      onChange={(e) => updateBasicKey(ctrl.key, Number(e.target.value))}
                      className="h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-[#0F172A] dark:bg-slate-700 dark:accent-[#FF5364]"
                      style={ctrl.trackStyle ? { background: ctrl.trackStyle } : undefined}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Accordion: Detail & Kualitas */}
          <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950/60">
            <button
              type="button"
              onClick={() => setDetailOpen((v) => !v)}
              className="flex w-full items-center justify-between px-3 py-2.5 text-left font-bold text-slate-800 dark:text-white cursor-pointer"
            >
              <span>Detail &amp; Kualitas</span>
              {detailOpen ? <ChevronUp size={15} className="text-slate-400" /> : <ChevronDown size={15} className="text-slate-400" />}
            </button>
            {detailOpen && (
              <div className="border-t border-slate-100 p-3 space-y-2.5 dark:border-slate-800">
                {detailControls.map((ctrl) => {
                  const val = basic[ctrl.key] ?? ctrl.def;
                  return (
                    <div key={ctrl.key} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <button
                          type="button"
                          onClick={() => updateBasicKey(ctrl.key, ctrl.def)}
                          className={`font-medium cursor-pointer ${
                            val !== ctrl.def ? "text-[#FF5364] font-semibold" : "text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          {ctrl.label}
                        </button>
                        <input
                          type="number"
                          step={ctrl.step || 1}
                          min={ctrl.min}
                          max={ctrl.max}
                          value={val}
                          onChange={(e) => updateBasicKey(ctrl.key, Number(e.target.value) || ctrl.def)}
                          className="h-6 w-14 rounded-md border border-slate-200 bg-slate-50 px-1 text-center font-mono text-[11px] tabular-nums dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                      <input
                        type="range"
                        min={ctrl.min}
                        max={ctrl.max}
                        step={ctrl.step || 1}
                        value={val}
                        onChange={(e) => updateBasicKey(ctrl.key, Number(e.target.value))}
                        className="h-1.5 w-full cursor-pointer accent-[#FF5364]"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Accordion: Transformasi */}
          <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950/60">
            <button
              type="button"
              onClick={() => setTransformOpen((v) => !v)}
              className="flex w-full items-center justify-between px-3 py-2.5 text-left font-bold text-slate-800 dark:text-white cursor-pointer"
            >
              <span>Transformasi</span>
              {transformOpen ? <ChevronUp size={15} className="text-slate-400" /> : <ChevronDown size={15} className="text-slate-400" />}
            </button>
            {transformOpen && (
              <div className="border-t border-slate-100 p-3 space-y-2.5 dark:border-slate-800">
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300">
                    <span>Straighten (Pelurus Horizon)</span>
                    <span className="font-mono tabular-nums">{imageNode.straighten || 0}°</span>
                  </div>
                  <input
                    type="range"
                    min={-45}
                    max={45}
                    value={imageNode.straighten || 0}
                    onChange={(e) => onUpdateImageNode({ straighten: Number(e.target.value) })}
                    className="h-1.5 w-full accent-[#FF5364]"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300">
                    <span>Crop Zoom Frame</span>
                    <span className="font-mono tabular-nums">{(imageNode.cropZoom ?? 1).toFixed(2)}×</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={3}
                    step={0.05}
                    value={imageNode.cropZoom ?? 1}
                    onChange={(e) => onUpdateImageNode({ cropZoom: Number(e.target.value) })}
                    className="h-1.5 w-full accent-[#FF5364]"
                  />
                </div>
                <div className="grid grid-cols-4 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onUpdateImageNode({ rotation: ((imageNode.rotation || 0) - 90) % 360 })}
                    className="flex h-8 items-center justify-center rounded-lg border border-slate-200 hover:border-[#FF5364] dark:border-slate-700 cursor-pointer"
                    title="Putar -90°"
                  >
                    <RotateCcw size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateImageNode({ rotation: ((imageNode.rotation || 0) + 90) % 360 })}
                    className="flex h-8 items-center justify-center rounded-lg border border-slate-200 hover:border-[#FF5364] dark:border-slate-700 cursor-pointer"
                    title="Putar +90°"
                  >
                    <RotateCw size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateImageNode({ flipX: !imageNode.flipX })}
                    className={`flex h-8 items-center justify-center rounded-lg border cursor-pointer ${
                      imageNode.flipX ? "border-[#FF5364] bg-[#FF5364]/10 text-[#FF5364]" : "border-slate-200 dark:border-slate-700"
                    }`}
                    title="Flip Horizontal"
                  >
                    <FlipHorizontal2 size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateImageNode({ flipY: !imageNode.flipY })}
                    className={`flex h-8 items-center justify-center rounded-lg border cursor-pointer ${
                      imageNode.flipY ? "border-[#FF5364] bg-[#FF5364]/10 text-[#FF5364]" : "border-slate-200 dark:border-slate-700"
                    }`}
                    title="Flip Vertical"
                  >
                    <FlipVertical2 size={13} />
                  </button>
                </div>
                <AppSelect
                  value={imageNode.imageFit || "cover"}
                  onValueChange={(v) => onUpdateImageNode({ imageFit: v as any })}
                  options={[
                    { value: "cover", label: "Isi Bingkai Penuh (Cover)" },
                    { value: "contain", label: "Pas Proporsional (Contain)" },
                  ]}
                  className="h-8 w-full text-xs"
                />
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={resetAllAdjustments}
            className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 hover:border-[#FF5364] hover:text-[#FF5364] dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 cursor-pointer"
          >
            <RotateCcw size={13} />
            <span>Reset Semua Penyesuaian</span>
          </button>
        </div>
      )}

      {/* MODE 2: PROFESSIONAL COLOR CORRECTION (Histogram, Curves, Levels, Color Balance, 9-Band HSL, Creative) */}
      {adjustMode === "professional" && (
        <div className="space-y-3">
          {/* Live RGB Histogram */}
          <div className="rounded-xl border border-slate-200 bg-[#0F172A] p-2.5 dark:border-slate-800">
            <div className="mb-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <span>Live RGB Histogram</span>
              <span className="font-mono text-[9px] text-slate-500">8-bit</span>
            </div>
            <svg viewBox="0 0 256 64" className="h-14 w-full" preserveAspectRatio="none">
              {(["r", "g", "b"] as const).map((ch) => {
                const arr = histogram[ch];
                const d =
                  `M 0 64 ` +
                  arr.map((v, i) => `L ${i * 4} ${64 - Math.round((v / histMax) * 60)}`).join(" ") +
                  ` L 256 64 Z`;
                const clr = ch === "r" ? "#FF5364" : ch === "g" ? "#22C55E" : "#3B82F6";
                return <path key={ch} d={d} fill={clr} fillOpacity={0.38} />;
              })}
            </svg>
          </div>

          {/* 5 Color Sub-Tabs */}
          <div className="grid grid-cols-5 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            {(["curves", "levels", "balance", "hsl", "creative"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setColorSubTab(st)}
                className={`rounded-lg py-1.5 text-[10px] font-bold capitalize cursor-pointer ${
                  colorSubTab === st
                    ? "bg-white text-slate-900 shadow-xs dark:bg-[#FF5364] dark:text-white"
                    : "text-slate-500 hover:text-slate-800 dark:text-slate-400"
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {colorSubTab === "curves" && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center gap-2">
                <AppSelect
                  value={channelTab}
                  onValueChange={(v) => setChannelTab(v as any)}
                  options={[
                    { value: "rgb", label: "RGB Master" },
                    { value: "r", label: "Red Channel" },
                    { value: "g", label: "Green Channel" },
                    { value: "b", label: "Blue Channel" },
                  ]}
                  className="h-9 flex-1 text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateColor({
                      ...color,
                      curves: { ...color.curves, [channelTab]: [{ x: 0, y: 0 }, { x: 255, y: 255 }] },
                    })
                  }
                  className="h-9 rounded-xl border border-slate-200 px-3 text-xs font-semibold hover:border-[#FF5364] dark:border-slate-700 cursor-pointer"
                >
                  Reset
                </button>
              </div>

              {/* Quick Curve Presets */}
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { label: "Linear", pts: [{ x: 0, y: 0 }, { x: 255, y: 255 }] },
                  { label: "S-Contrast", pts: [{ x: 0, y: 0 }, { x: 64, y: 48 }, { x: 192, y: 208 }, { x: 255, y: 255 }] },
                  { label: "Fade Film", pts: [{ x: 0, y: 24 }, { x: 70, y: 66 }, { x: 188, y: 192 }, { x: 255, y: 236 }] },
                  { label: "Soft Lift", pts: [{ x: 0, y: 12 }, { x: 96, y: 122 }, { x: 255, y: 255 }] },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => updateColor({ ...color, curves: { ...color.curves, [channelTab]: preset.pts } })}
                    className="h-7 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600 hover:border-[#FF5364] hover:text-[#FF5364] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#0B1220] p-2.5">
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-slate-400">
                  <span>Kurva Spline ({activeCurvePoints.length} titik)</span>
                  <span className="font-mono text-[10px] text-slate-300">
                    {dragCurveIdx !== null && activeCurvePoints[dragCurveIdx]
                      ? `In: ${Math.round(activeCurvePoints[dragCurveIdx].x)} · Out: ${Math.round(activeCurvePoints[dragCurveIdx].y)}`
                      : "Klik & geser langsung"}
                  </span>
                </div>
                <svg
                  ref={curveSvgRef}
                  viewBox="0 0 256 256"
                  className="h-52 w-full touch-none select-none cursor-crosshair rounded-lg bg-[#070B14]"
                  onPointerDown={(e) => {
                    const svg = curveSvgRef.current;
                    if (!svg) return;
                    const rect = svg.getBoundingClientRect();
                    const nx = Math.max(0, Math.min(255, Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * 255)));
                    const ny = Math.max(0, Math.min(255, Math.round(255 - ((e.clientY - rect.top) / Math.max(1, rect.height)) * 255)));

                    // Check if clicking near an existing control point
                    const hitIdx = activeCurvePoints.findIndex((p) => Math.hypot(p.x - nx, p.y - ny) <= 16);
                    if (hitIdx !== -1) {
                      setDragCurveIdx(hitIdx);
                      try {
                        e.currentTarget.setPointerCapture(e.pointerId);
                      } catch {}
                      return;
                    }

                    // Otherwise insert a new point and begin dragging it right away
                    const nextPts = [...activeCurvePoints, { x: nx, y: ny }].sort((a, b) => a.x - b.x);
                    const newIdx = nextPts.findIndex((p) => p.x === nx && p.y === ny);
                    updateColor({ ...color, curves: { ...color.curves, [channelTab]: nextPts } });
                    setDragCurveIdx(newIdx !== -1 ? newIdx : null);
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {}
                  }}
                  onPointerMove={(e) => {
                    if (dragCurveIdx === null) return;
                    const svg = curveSvgRef.current;
                    if (!svg) return;
                    const clientX = e.clientX;
                    const clientY = e.clientY;
                    if (curveDragRafRef.current) cancelAnimationFrame(curveDragRafRef.current);
                    curveDragRafRef.current = requestAnimationFrame(() => {
                      curveDragRafRef.current = 0;
                      const rect = svg.getBoundingClientRect();
                      const rawX = Math.max(0, Math.min(255, Math.round(((clientX - rect.left) / Math.max(1, rect.width)) * 255)));
                      const rawY = Math.max(0, Math.min(255, Math.round(255 - ((clientY - rect.top) / Math.max(1, rect.height)) * 255)));
                      const pts = [...activeCurvePoints];
                      if (!pts[dragCurveIdx]) return;
                      const isFirst = dragCurveIdx === 0;
                      const isLast = dragCurveIdx === pts.length - 1;
                      const minX = isFirst ? 0 : Math.min(254, Math.round(pts[dragCurveIdx - 1].x) + 2);
                      const maxX = isLast ? 255 : Math.max(minX, Math.round(pts[dragCurveIdx + 1].x) - 2);
                      pts[dragCurveIdx] = {
                        x: isFirst || isLast ? pts[dragCurveIdx].x : Math.max(minX, Math.min(maxX, rawX)),
                        y: rawY,
                      };
                      updateColor({ ...color, curves: { ...color.curves, [channelTab]: pts } });
                    });
                  }}
                  onPointerUp={(e) => {
                    if (curveDragRafRef.current) {
                      cancelAnimationFrame(curveDragRafRef.current);
                      curveDragRafRef.current = 0;
                    }
                    setDragCurveIdx(null);
                    try {
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      }
                    } catch {}
                  }}
                >
                  {/* Subtle luminance histogram backdrop inside curve grid */}
                  <path
                    d={
                      `M 0 256 ` +
                      histogram.r
                        .map((v, i) => {
                          const avg = (v + histogram.g[i] + histogram.b[i]) / 3;
                          return `L ${i * 4} ${256 - Math.round((avg / histMax) * 180)}`;
                        })
                        .join(" ") +
                      ` L 256 256 Z`
                    }
                    fill="#334155"
                    fillOpacity={0.28}
                  />
                  <line x1="0" y1="255" x2="255" y2="0" stroke="#475569" strokeDasharray="4 4" />
                  <line x1="64" y1="0" x2="64" y2="255" stroke="#1E293B" />
                  <line x1="128" y1="0" x2="128" y2="255" stroke="#1E293B" />
                  <line x1="192" y1="0" x2="192" y2="255" stroke="#1E293B" />
                  <line x1="0" y1="64" x2="255" y2="64" stroke="#1E293B" />
                  <line x1="0" y1="128" x2="255" y2="128" stroke="#1E293B" />
                  <line x1="0" y1="192" x2="255" y2="192" stroke="#1E293B" />
                  <path
                    fill="none"
                    stroke={channelTab === "r" ? "#FF5364" : channelTab === "g" ? "#22C55E" : channelTab === "b" ? "#3B82F6" : "#FFFFFF"}
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    d={buildCurveSvgPath(activeCurvePoints, 255, 255)}
                  />
                  {activeCurvePoints.map((pt, idx) => {
                    const isActivePt = dragCurveIdx === idx;
                    return (
                      <g key={idx}>
                        <circle
                          cx={pt.x}
                          cy={255 - pt.y}
                          r={isActivePt ? 8 : 6.5}
                          fill={isActivePt ? "#FFFFFF" : "#FF5364"}
                          stroke={isActivePt ? "#FF5364" : "#FFFFFF"}
                          strokeWidth={2.2}
                          className="cursor-grab active:cursor-grabbing"
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            if (activeCurvePoints.length <= 2 || idx === 0 || idx === activeCurvePoints.length - 1) return;
                            const filtered = activeCurvePoints.filter((_, i) => i !== idx);
                            updateColor({ ...color, curves: { ...color.curves, [channelTab]: filtered } });
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (activeCurvePoints.length <= 2 || idx === 0 || idx === activeCurvePoints.length - 1) return;
                            const filtered = activeCurvePoints.filter((_, i) => i !== idx);
                            updateColor({ ...color, curves: { ...color.curves, [channelTab]: filtered } });
                          }}
                        />
                      </g>
                    );
                  })}
                </svg>
                <p className="mt-1.5 text-[11px] text-slate-400">
                  Klik &amp; geser titik langsung · Klik kanan / 2x klik titik tengah untuk hapus.
                </p>
              </div>
            </div>
          )}

          {colorSubTab === "levels" && (
            <div className="space-y-2.5 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              <AppSelect
                value={channelTab}
                onValueChange={(v) => setChannelTab(v as any)}
                options={[
                  { value: "rgb", label: "RGB Master" },
                  { value: "r", label: "Red Channel" },
                  { value: "g", label: "Green Channel" },
                  { value: "b", label: "Blue Channel" },
                ]}
                className="h-8 w-full text-xs"
              />
              {[
                { k: "inBlack", label: "Input Black", min: 0, max: 240, step: 1 },
                { k: "inMid", label: "Midtone Gamma", min: 0.2, max: 3, step: 0.05 },
                { k: "inWhite", label: "Input White", min: 15, max: 255, step: 1 },
                { k: "outBlack", label: "Output Black", min: 0, max: 255, step: 1 },
                { k: "outWhite", label: "Output White", min: 0, max: 255, step: 1 },
              ].map((f) => (
                <div key={f.k} className="space-y-0.5">
                  <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300">
                    <span>{f.label}</span>
                    <span className="font-mono tabular-nums">{(activeLevelCh as any)[f.k]}</span>
                  </div>
                  <input
                    type="range"
                    min={f.min}
                    max={f.max}
                    step={f.step}
                    value={(activeLevelCh as any)[f.k]}
                    onChange={(e) =>
                      updateColor({
                        ...color,
                        levels: { ...color.levels, [channelTab]: { ...activeLevelCh, [f.k]: Number(e.target.value) } },
                      })
                    }
                    className="h-1.5 w-full accent-[#FF5364]"
                  />
                </div>
              ))}
            </div>
          )}

          {colorSubTab === "balance" && (
            <div className="space-y-2.5">
              {(["shadows", "midtones", "highlights"] as const).map((zone) => (
                <div key={zone} className="space-y-1.5 rounded-xl border border-slate-200 p-2.5 dark:border-slate-800">
                  <p className="text-[11px] font-bold uppercase text-slate-500">{zone}</p>
                  {["Cyan ↔ Red", "Magenta ↔ Green", "Yellow ↔ Blue"].map((lbl, idx) => (
                    <div key={lbl} className="space-y-0.5">
                      <div className="flex justify-between text-[10px] text-slate-500">
                        <span>{lbl}</span>
                        <span className="font-mono tabular-nums">{color.colorBalance[zone][idx]}</span>
                      </div>
                      <input
                        type="range"
                        min={-100}
                        max={100}
                        value={color.colorBalance[zone][idx]}
                        onChange={(e) => {
                          const arr = [...color.colorBalance[zone]] as [number, number, number];
                          arr[idx] = Number(e.target.value);
                          updateColor({ ...color, colorBalance: { ...color.colorBalance, [zone]: arr } });
                        }}
                        className="h-1.5 w-full accent-[#FF5364]"
                      />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}

          {colorSubTab === "hsl" && (
            <div className="space-y-2.5 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              <AppSelect
                value={hslBand}
                onValueChange={(v) => setHslBand(v as HslBandKey)}
                options={HSL_BANDS.map((b) => ({ value: b.value, label: b.label }))}
                className="h-8 w-full text-xs"
              />
              {(["h", "s", "l"] as const).map((prop) => (
                <div key={prop} className="space-y-0.5">
                  <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300">
                    <span>{prop === "h" ? "Hue Shift" : prop === "s" ? "Saturation" : "Lightness"}</span>
                    <span className="font-mono tabular-nums">{color.hsl[hslBand][prop]}</span>
                  </div>
                  <input
                    type="range"
                    min={prop === "h" ? -180 : -100}
                    max={prop === "h" ? 180 : 100}
                    value={color.hsl[hslBand][prop]}
                    onChange={(e) =>
                      updateColor({
                        ...color,
                        hsl: { ...color.hsl, [hslBand]: { ...color.hsl[hslBand], [prop]: Number(e.target.value) } },
                      })
                    }
                    className="h-1.5 w-full accent-[#FF5364]"
                  />
                </div>
              ))}
            </div>
          )}

          {colorSubTab === "creative" && (
            <div className="space-y-2.5 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              <label className="flex items-center justify-between rounded-lg border border-slate-200 px-2.5 py-2 dark:border-slate-700 cursor-pointer">
                <span className="font-semibold">Black &amp; White Mixer</span>
                <input
                  type="checkbox"
                  checked={color.bwEnabled}
                  onChange={(e) => updateColor({ ...color, bwEnabled: e.target.checked })}
                  className="accent-[#FF5364]"
                />
              </label>
              <label className="flex items-center justify-between rounded-lg border border-slate-200 px-2.5 py-2 dark:border-slate-700 cursor-pointer">
                <span className="font-semibold">Gradient Map</span>
                <input
                  type="checkbox"
                  checked={color.gradientMapEnabled}
                  onChange={(e) => updateColor({ ...color, gradientMapEnabled: e.target.checked })}
                  className="accent-[#FF5364]"
                />
              </label>
              {color.gradientMapEnabled && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 p-1.5 dark:border-slate-700">
                    <input
                      type="color"
                      value={color.gradientMapLow}
                      onChange={(e) => updateColor({ ...color, gradientMapLow: e.target.value })}
                      className="h-5 w-6"
                    />
                    <span className="text-[10px]">Shadow</span>
                  </label>
                  <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 p-1.5 dark:border-slate-700">
                    <input
                      type="color"
                      value={color.gradientMapHigh}
                      onChange={(e) => updateColor({ ...color, gradientMapHigh: e.target.value })}
                      className="h-5 w-6"
                    />
                    <span className="text-[10px]">Highlight</span>
                  </label>
                </div>
              )}
              <label className="flex items-center justify-between rounded-lg border border-slate-200 px-2.5 py-2 dark:border-slate-700 cursor-pointer">
                <span className="font-semibold">Invert Colors</span>
                <input
                  type="checkbox"
                  checked={color.invert}
                  onChange={(e) => updateColor({ ...color, invert: e.target.checked })}
                  className="accent-[#FF5364]"
                />
              </label>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-500">
                  <span>Photo Filter Density</span>
                  <span className="font-mono">{color.photoFilterDensity}%</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={color.photoFilterColor}
                    onChange={(e) => updateColor({ ...color, photoFilterColor: e.target.value })}
                    className="h-6 w-7 rounded border border-slate-200"
                  />
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={color.photoFilterDensity}
                    onChange={(e) => updateColor({ ...color, photoFilterDensity: Number(e.target.value) })}
                    className="flex-1 accent-[#FF5364]"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-500">
                  <span>Posterize Levels</span>
                  <span className="font-mono">{color.posterize === 0 ? "Off" : color.posterize}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={16}
                  value={color.posterize}
                  onChange={(e) => updateColor({ ...color, posterize: Number(e.target.value) })}
                  className="w-full accent-[#FF5364]"
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-500">
                  <span>Threshold</span>
                  <span className="font-mono">{color.threshold === 0 ? "Off" : color.threshold}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={250}
                  value={color.threshold}
                  onChange={(e) => updateColor({ ...color, threshold: Number(e.target.value) })}
                  className="w-full accent-[#FF5364]"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODE 3: RETOUCHING BRUSHES RIGHT INSIDE ADJUST */}
      {adjustMode === "retouching" && (
        <RetouchControlsBlock
          imageNode={imageNode}
          onUpdateImageNode={onUpdateImageNode}
          activeRetouchTool={activeRetouchTool}
          onActivateRetouchTool={onActivateRetouchTool}
          brushSize={brushSize}
          onBrushSizeChange={onBrushSizeChange}
          brushOpacity={brushOpacity}
          onBrushOpacityChange={onBrushOpacityChange}
          brushHardness={brushHardness}
          onBrushHardnessChange={onBrushHardnessChange}
          brushColor={brushColor}
          onBrushColorChange={onBrushColorChange}
          cloneSource={cloneSource}
        />
      )}
    </div>
  );
});

function RetouchControlsBlock({
  imageNode,
  onUpdateImageNode,
  activeRetouchTool,
  onActivateRetouchTool,
  brushSize,
  onBrushSizeChange,
  brushOpacity,
  onBrushOpacityChange,
  brushHardness,
  onBrushHardnessChange,
  brushColor,
  onBrushColorChange,
  cloneSource,
}: Pick<
  PhotoInspectorSharedProps,
  | "imageNode"
  | "onUpdateImageNode"
  | "activeRetouchTool"
  | "onActivateRetouchTool"
  | "brushSize"
  | "onBrushSizeChange"
  | "brushOpacity"
  | "onBrushOpacityChange"
  | "brushHardness"
  | "onBrushHardnessChange"
  | "brushColor"
  | "onBrushColorChange"
  | "cloneSource"
>) {
  const retouchTools: Array<{ id: RetouchToolId; label: string; desc: string; icon: any }> = [
    { id: "heal", label: "Spot Healing", desc: "Samarkan noda / objek kecil", icon: Wand2 },
    { id: "clone", label: "Clone Stamp", desc: "Alt+Klik untuk ambil sumber", icon: Stamp },
    { id: "brush", label: "Paint Brush", desc: "Kuas retouch langsung di foto", icon: Brush },
    { id: "eraser", label: "Eraser Restore", desc: "Kembalikan piksel foto asli", icon: Eraser },
    { id: "blur", label: "Blur / Smooth", desc: "Perhalus area kulit & latar", icon: Droplet },
    { id: "dodge", label: "Dodge", desc: "Terangkan area terpilih", icon: Sun },
    { id: "burn", label: "Burn", desc: "Gelapkan area terpilih", icon: Contrast },
    { id: "sponge", label: "Sponge", desc: "Tambah saturasi lokal", icon: Sparkles },
    { id: "liquify", label: "Liquify Push", desc: "Dorong kontur bentuk halus", icon: Waves },
    { id: "redeye", label: "Red-Eye", desc: "Hilangkan efek mata merah", icon: Eye },
  ];

  return (
    <div className="space-y-3 text-xs">
      <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5 dark:border-slate-800 dark:bg-slate-950/60">
        <div className="flex items-center justify-between">
          <span className="font-bold text-slate-900 dark:text-white">Alat Retouching Langsung</span>
          {activeRetouchTool && (
            <button
              type="button"
              onClick={() => onActivateRetouchTool(null)}
              className="rounded-md bg-[#FF5364]/10 px-2 py-0.5 text-[10px] font-bold text-[#FF5364] cursor-pointer"
            >
              Selesai
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {retouchTools.map((rt) => {
            const Icon = rt.icon;
            const active = activeRetouchTool === rt.id;
            return (
              <button
                key={rt.id}
                type="button"
                onClick={() => onActivateRetouchTool(active ? null : rt.id)}
                className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                  active
                    ? "border-[#FF5364] bg-[#FF5364]/10 text-[#FF5364]"
                    : "border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                }`}
                title={rt.desc}
              >
                <Icon size={14} className="shrink-0" />
                <span className="truncate text-[11px] font-semibold">{rt.label}</span>
              </button>
            );
          })}
        </div>

        {activeRetouchTool === "clone" && (
          <div className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            {cloneSource
              ? `Sumber Clone terkunci di (${cloneSource.x}, ${cloneSource.y}). Silakan sapukan kuas di foto.`
              : "Tahan Alt + Klik di bagian foto untuk menentukan area sumber clone."}
          </div>
        )}
      </div>

      {/* Brush Sliders */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5 dark:border-slate-800 dark:bg-slate-950/60">
        <span className="block font-bold text-slate-900 dark:text-white">Pengaturan Kuas</span>
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] text-slate-500">
            <span>Ukuran Kuas</span>
            <span className="font-mono tabular-nums">{brushSize}px</span>
          </div>
          <input
            type="range"
            min={4}
            max={140}
            value={brushSize}
            onChange={(e) => onBrushSizeChange(Number(e.target.value))}
            className="h-1.5 w-full accent-[#FF5364]"
          />
        </div>
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] text-slate-500">
            <span>Opasitas Sapuan</span>
            <span className="font-mono tabular-nums">{brushOpacity}%</span>
          </div>
          <input
            type="range"
            min={10}
            max={100}
            value={brushOpacity}
            onChange={(e) => onBrushOpacityChange(Number(e.target.value))}
            className="h-1.5 w-full accent-[#FF5364]"
          />
        </div>
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] text-slate-500">
            <span>Kekerasan Tepi</span>
            <span className="font-mono tabular-nums">{brushHardness}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={brushHardness}
            onChange={(e) => onBrushHardnessChange(Number(e.target.value))}
            className="h-1.5 w-full accent-[#FF5364]"
          />
        </div>
        {activeRetouchTool === "brush" && (
          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Warna Kuas</span>
            <input
              type="color"
              value={brushColor}
              onChange={(e) => onBrushColorChange(e.target.value)}
              className="h-7 w-10 cursor-pointer rounded border border-slate-200 dark:border-slate-700"
            />
          </div>
        )}
      </div>

      {imageNode?.retouchedSrc && (
        <button
          type="button"
          onClick={() => onUpdateImageNode({ retouchedSrc: undefined })}
          className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/60 text-xs font-bold text-rose-600 hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/30 cursor-pointer"
        >
          <RotateCcw size={13} />
          <span>Pulihkan Piksel Foto Asli</span>
        </button>
      )}
    </div>
  );
}

export const RetouchTabInspector = React.memo(function RetouchTabInspector(props: PhotoInspectorSharedProps) {
  const {
    imageNode,
    availableImages,
    onSelectImageNode,
    onUpdateImageNode,
    onUploadPhotoToArtboard,
    onInsertSamplePhoto,
    aiStatus,
    onRunAiRemoveBg,
    onRunAiExpand,
    aiBusy,
  } = props;

  const [bgSensitivity, setBgSensitivity] = useState(34);
  const [expandRatio, setExpandRatio] = useState("4:5");
  const [expandPrompt, setExpandPrompt] = useState("");

  return (
    <div className="space-y-4 text-[13px]">
      {!imageNode ? (
        <EmptyImagePrompt
          availableImages={availableImages}
          onSelectImageNode={onSelectImageNode}
          onUploadPhotoToArtboard={onUploadPhotoToArtboard}
          onInsertSamplePhoto={onInsertSamplePhoto}
        />
      ) : (
        <RetouchControlsBlock
          imageNode={imageNode}
          onUpdateImageNode={onUpdateImageNode}
          activeRetouchTool={props.activeRetouchTool}
          onActivateRetouchTool={props.onActivateRetouchTool}
          brushSize={props.brushSize}
          onBrushSizeChange={props.onBrushSizeChange}
          brushOpacity={props.brushOpacity}
          onBrushOpacityChange={props.onBrushOpacityChange}
          brushHardness={props.brushHardness}
          onBrushHardnessChange={props.onBrushHardnessChange}
          brushColor={props.brushColor}
          onBrushColorChange={props.onBrushColorChange}
          cloneSource={props.cloneSource}
        />
      )}

      {/* Working AI Photo Studio Card: Remove Background & Expand Image */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4 dark:border-slate-800 dark:bg-slate-950/60">
        <div className="flex items-center justify-between">
          <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Sparkles size={15} className="text-[#FF5364]" /> AI Photo Studio
          </span>
          <span className="rounded-lg bg-emerald-500/12 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
            {aiStatus.configured ? "Cloud AI" : "Smart Engine Siap"}
          </span>
        </div>

        {/* 1. AI Remove Background */}
        <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
              <Scissors size={14} className="text-[#FF5364]" /> Hapus Background
            </span>
            <span className="font-mono text-[11px] text-slate-500">Sensitivitas {bgSensitivity}</span>
          </div>
          <input
            type="range"
            min={14}
            max={64}
            value={bgSensitivity}
            onChange={(e) => setBgSensitivity(Number(e.target.value))}
            className="h-2 w-full cursor-pointer accent-[#FF5364]"
          />
          <button
            type="button"
            disabled={!imageNode || Boolean(aiBusy)}
            onClick={() => onRunAiRemoveBg?.(bgSensitivity)}
            className="flex h-9 w-full items-center justify-center gap-2 rounded-xl bg-[#0F172A] text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-[#FF5364] cursor-pointer"
          >
            {aiBusy === "remove_bg" ? <Loader2 size={14} className="animate-spin" /> : <Scissors size={14} />}
            <span>{aiBusy === "remove_bg" ? "Menghapus Background..." : "Hapus Background Foto"}</span>
          </button>
        </div>

        {/* 2. AI Expand Image */}
        <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
          <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
            <Expand size={14} className="text-[#FF5364]" /> Expand Gambar (Outpaint)
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {["4:5", "1:1", "16:9", "9:16", "3:2", "2:3"].map((ratio) => (
              <button
                key={ratio}
                type="button"
                onClick={() => setExpandRatio(ratio)}
                className={`h-8 rounded-lg border text-xs font-bold cursor-pointer ${
                  expandRatio === ratio
                    ? "border-[#FF5364] bg-[#FF5364] text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                }`}
              >
                {ratio}
              </button>
            ))}
          </div>
          <textarea
            value={expandPrompt}
            onChange={(e) => setExpandPrompt(e.target.value)}
            placeholder="Suasana perluasan opsional (mis. studio minimal putih, senja hangat, gelap moody)..."
            rows={2}
            className="w-full resize-none rounded-xl border border-slate-200 bg-white p-2.5 text-xs outline-none focus:border-[#FF5364] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <button
            type="button"
            disabled={!imageNode || Boolean(aiBusy)}
            onClick={() => onRunAiExpand?.(expandRatio, expandPrompt)}
            className="flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-[#FF5364] bg-[#FF5364]/10 text-xs font-bold text-[#FF5364] hover:bg-[#FF5364] hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
          >
            {aiBusy === "expand" ? <Loader2 size={14} className="animate-spin" /> : <Expand size={14} />}
            <span>{aiBusy === "expand" ? "Memperluas Gambar..." : `Expand ke Rasio ${expandRatio}`}</span>
          </button>
        </div>
      </div>
    </div>
  );
});

export const EffectsTabInspector = React.memo(function EffectsTabInspector({
  selectedNode,
  onUpdateNode,
}: {
  selectedNode: GraphicNode | null;
  onUpdateNode: (patch: Partial<GraphicNode>) => void;
}) {
  if (!selectedNode) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-400 dark:border-slate-700">
        Pilih objek atau foto di artboard untuk mengatur Blend Mode, Kernel Filters, Stroke, dan Shadow.
      </div>
    );
  }

  const filters: PhotoFilterSettings = { ...DEFAULT_PHOTO_FILTERS, ...(selectedNode.filters || {}) };

  return (
    <div className="space-y-3 text-xs">
      {/* Blend Mode & Opacity */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5 dark:border-slate-800 dark:bg-slate-950/60">
        <span className="block font-bold text-slate-900 dark:text-white">Compositing &amp; Blend Mode</span>
        <AppSelect
          value={selectedNode.blendMode || "source-over"}
          onValueChange={(v) => onUpdateNode({ blendMode: v as BlendModeId })}
          options={BLEND_MODES}
          className="h-8 w-full text-xs"
        />
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] text-slate-500">
            <span>Opasitas Layer</span>
            <span className="font-mono tabular-nums">{Math.round((selectedNode.opacity ?? 1) * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round((selectedNode.opacity ?? 1) * 100)}
            onChange={(e) => onUpdateNode({ opacity: Number(e.target.value) / 100 })}
            className="h-1.5 w-full accent-[#FF5364]"
          />
        </div>
      </div>

      {/* Drop Shadow & Stroke */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5 dark:border-slate-800 dark:bg-slate-950/60">
        <label className="flex items-center justify-between cursor-pointer">
          <span className="font-bold text-slate-900 dark:text-white">Drop Shadow</span>
          <input
            type="checkbox"
            checked={Boolean(selectedNode.shadowEnabled)}
            onChange={(e) => onUpdateNode({ shadowEnabled: e.target.checked })}
            className="accent-[#FF5364]"
          />
        </label>
        {selectedNode.shadowEnabled && (
          <div className="space-y-2 pt-1">
            <div className="space-y-0.5">
              <div className="flex justify-between text-[10px] text-slate-500">
                <span>Blur Shadow</span>
                <span className="font-mono">{selectedNode.shadowBlur ?? 18}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={64}
                value={selectedNode.shadowBlur ?? 18}
                onChange={(e) => onUpdateNode({ shadowBlur: Number(e.target.value) })}
                className="h-1.5 w-full accent-[#FF5364]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 dark:border-slate-700">
                <span className="text-[10px] text-slate-400">X</span>
                <input
                  type="number"
                  value={selectedNode.shadowOffsetX ?? 0}
                  onChange={(e) => onUpdateNode({ shadowOffsetX: Number(e.target.value) || 0 })}
                  className="w-full bg-transparent text-right font-mono text-xs outline-none"
                />
              </label>
              <label className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 dark:border-slate-700">
                <span className="text-[10px] text-slate-400">Y</span>
                <input
                  type="number"
                  value={selectedNode.shadowOffsetY ?? 8}
                  onChange={(e) => onUpdateNode({ shadowOffsetY: Number(e.target.value) || 0 })}
                  className="w-full bg-transparent text-right font-mono text-xs outline-none"
                />
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Kernel & Photographic Filters for Image Nodes */}
      {selectedNode.type === "image" && (
        <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-900 dark:text-white">Filter &amp; Kernel FX</span>
            <button
              type="button"
              onClick={() => onUpdateNode({ filters: { ...DEFAULT_PHOTO_FILTERS } })}
              className="text-[11px] font-semibold text-[#FF5364] hover:underline cursor-pointer"
            >
              Reset
            </button>
          </div>
          {[
            { k: "gaussianBlur", label: "Gaussian Blur", max: 40 },
            { k: "unsharpAmount", label: "Unsharp Mask (Sharpen)", max: 100 },
            { k: "addNoise", label: "Film Grain / Add Noise", max: 100 },
            { k: "emboss", label: "Emboss Relief", max: 100 },
            { k: "findEdges", label: "Find Edges", max: 100 },
          ].map((flt) => (
            <div key={flt.k} className="space-y-0.5">
              <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300">
                <span>{flt.label}</span>
                <span className="font-mono tabular-nums">{(filters as any)[flt.k]}</span>
              </div>
              <input
                type="range"
                min={0}
                max={flt.max}
                value={(filters as any)[flt.k]}
                onChange={(e) =>
                  onUpdateNode({
                    filters: { ...filters, [flt.k]: Number(e.target.value) },
                  })
                }
                className="h-1.5 w-full accent-[#FF5364]"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
});
