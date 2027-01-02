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
  Layers2,
  Lightbulb,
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
import { fileUrl } from "../../../lib/api";
import {
  DEFAULT_PHOTO_BASIC,
  DEFAULT_PHOTO_COLOR,
  DEFAULT_PHOTO_FILTERS,
  DEFAULT_PHOTO_HARMONIZE,
  DEFAULT_PHOTO_RELIGHT,
  type AiStatusInfo,
  type BackdropColorProfile,
  type BlendModeId,
  type GraphicNode,
  type HslBandKey,
  type PhotoBasicAdjustments,
  type PhotoColorCorrection,
  type PhotoFilterSettings,
  type PhotoHarmonizeSettings,
  type PhotoRelightSettings,
} from "../studioTypes";
import RelightStagePad from "../components/RelightStagePad";
import { DEFAULT_BG_REMOVAL_OPTIONS, type BgRemovalMode, type BgRemovalOptions } from "./bgRemovalEngine";
import { HARMONIZE_SCENE_PRESETS, RELIGHT_PRESETS } from "./harmonizeRelightEngine";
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
  onRunAiRemoveBg?: (options?: BgRemovalOptions | number) => Promise<void>;
  onRunAiExpand?: (aspectRatio: string, prompt: string) => Promise<void>;
  onRunHarmonize?: (customProfile?: BackdropColorProfile) => Promise<void>;
  aiBusy?: "remove_bg" | "expand" | "harmonize" | null;
}

const IMAGE_FIT_OPTIONS = [
  { value: "cover", label: "Isi Bingkai Penuh (Cover)" },
  { value: "contain", label: "Pas Proporsional (Contain)" },
];

const CHANNEL_OPTIONS = [
  { value: "rgb", label: "RGB Master" },
  { value: "r", label: "Red Channel" },
  { value: "g", label: "Green Channel" },
  { value: "b", label: "Blue Channel" },
];

function SafeSmallThumb({ src, alt }: { src?: string; alt: string }) {
  const [broken, setBroken] = useState(false);
  const resolved = useMemo(() => {
    if (!src) return "";
    if (src.startsWith("data:") || src.startsWith("blob:") || src.startsWith("http")) return src;
    return fileUrl(src);
  }, [src]);

  if (!resolved || broken) {
    return (
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-surface2 text-sub">
        <ImageIcon size={14} />
      </div>
    );
  }
  return (
    <img
      src={resolved}
      alt={alt}
      onError={() => setBroken(true)}
      className="h-8 w-8 shrink-0 rounded-md object-cover"
    />
  );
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
    <div className="space-y-3 rounded-xl border border-border bg-surface2/60 p-3.5 text-xs text-ink">
      <div className="flex items-start gap-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand/15 text-brand">
          <ImageIcon size={15} />
        </div>
        <div>
          <p className="font-semibold text-ink">Pilih atau Tambah Foto</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-sub">
            Klik layer foto di kanvas untuk mengakses Basic Adjustments, Color Curves, Retouching, &amp; AI.
          </p>
        </div>
      </div>

      {availableImages.length > 0 && (
        <div className="space-y-1.5 border-t border-border pt-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-sub">Foto di Frame Aktif</p>
          <div className="space-y-1">
            {availableImages.map((img) => (
              <button
                key={img.id}
                type="button"
                onClick={() => onSelectImageNode(img.id)}
                className="flex w-full items-center gap-2 rounded-lg border border-border bg-surface p-1.5 text-left transition-colors hover:border-brand cursor-pointer"
              >
                <SafeSmallThumb src={img.src} alt={img.name} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-ink">{img.name}</div>
                  <div className="font-mono text-[10px] text-sub tabular-nums">
                    {Math.round(img.width)}×{Math.round(img.height)}
                  </div>
                </div>
                <span className="text-[11px] font-semibold text-brand">Edit</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-1.5 pt-1">
        <button
          type="button"
          onClick={onUploadPhotoToArtboard}
          className="flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-brand text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#F14254] cursor-pointer"
        >
          <Upload size={13} />
          <span>Unggah Foto ke Frame</span>
        </button>
        <button
          type="button"
          onClick={() => onInsertSamplePhoto("editorial")}
          className="flex h-8 w-full items-center justify-center gap-1.5 rounded-full border border-border bg-surface text-[11px] font-medium text-ink transition-colors hover:border-brand hover:text-brand cursor-pointer"
        >
          <Sparkles size={12} className="text-brand" />
          <span>Gunakan Contoh Foto Studio</span>
        </button>
      </div>
    </div>
  );
}

export const AdjustTabInspector = React.memo(function AdjustTabInspector(
  props: PhotoInspectorSharedProps & {
    adjustMode: "basic" | "professional" | "studio" | "retouching";
    onAdjustModeChange: (m: "basic" | "professional" | "studio" | "retouching") => void;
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
    aiStatus,
    onRunAiRemoveBg,
    onRunAiExpand,
    onRunHarmonize,
    aiBusy,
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
      harmonize: { ...DEFAULT_PHOTO_HARMONIZE },
      relight: { ...DEFAULT_PHOTO_RELIGHT },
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
      trackStyle: "linear-gradient(90deg, #3B82F6 0%, #CBD5E1 50%, #F59E0B 100%)",
    },
    {
      key: "tint",
      label: "Tint",
      icon: Droplet,
      min: -100,
      max: 100,
      trackStyle: "linear-gradient(90deg, #22C55E 0%, #CBD5E1 50%, #D946EF 100%)",
    },
    { key: "grain", label: "Noise / Grain", icon: Waves, min: 0, max: 100 },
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
    { key: "blur", label: "Soft Blur", min: 0, max: 25, def: 0 },
  ];

  const activeCurvePoints = color.curves[channelTab];
  const activeLevelCh = color.levels[channelTab];

  return (
    <div className="space-y-3 text-xs text-ink">
      {/* 4-Way Segmented Control: Basic | Color | AI & Light | Retouch */}
      <div className="grid grid-cols-4 gap-1 rounded-full border border-border bg-surface2 p-1">
        {(
          [
            { id: "basic", label: "Basic" },
            { id: "professional", label: "Color" },
            { id: "studio", label: "AI Studio" },
            { id: "retouching", label: "Retouch" },
          ] as const
        ).map((seg) => (
          <button
            key={seg.id}
            type="button"
            onClick={() => onAdjustModeChange(seg.id)}
            className={`h-8 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
              adjustMode === seg.id
                ? "bg-brand text-white shadow-xs"
                : "text-sub hover:bg-surface hover:text-ink"
            }`}
          >
            {seg.label}
          </button>
        ))}
      </div>

      {/* Before / After Compare Bar */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface2/60 px-2.5 py-2">
        <button
          type="button"
          onClick={onToggleCompareSplit}
          className={`inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[11px] font-semibold transition-colors cursor-pointer ${
            compareSplit
              ? "bg-brand text-white"
              : "border border-border bg-surface text-ink hover:border-brand hover:text-brand"
          }`}
        >
          <Columns2 size={13} />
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
              className="h-1.5 w-20 cursor-pointer accent-[#FF5364]"
            />
            <span className="font-mono text-[11px] text-sub tabular-nums">{splitPct}%</span>
          </div>
        ) : (
          <span className="max-w-[115px] truncate text-[11px] text-sub">{imageNode.name}</span>
        )}
      </div>

      {/* Pen Tool Mask Indicator */}
      {imageNode.clipPoints && imageNode.clipPoints.length >= 3 && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-brand/35 bg-brand/10 px-2.5 py-2 text-[11px]">
          <span className="flex items-center gap-1.5 font-semibold text-brand">
            <Crop size={13} />
            Crop Pen ({imageNode.clipPoints.length} titik)
          </span>
          <button
            type="button"
            onClick={() => onUpdateImageNode({ clipPoints: undefined })}
            className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-[10px] font-semibold text-ink hover:border-brand hover:text-brand cursor-pointer"
          >
            Reset
          </button>
        </div>
      )}

      {/* MODE 1: BASIC IMAGE ADJUSTMENTS */}
      {adjustMode === "basic" && (
        <div className="space-y-3">
          <div className="space-y-3.5 rounded-xl border border-border bg-surface2/50 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">Basic Adjustments</span>
              <button
                type="button"
                onClick={() =>
                  onUpdateImageNode({
                    basicEnabled: true,
                    basic: { ...DEFAULT_PHOTO_BASIC },
                  })
                }
                className="flex h-6 w-6 items-center justify-center rounded-md text-sub hover:bg-surface hover:text-brand cursor-pointer"
                title="Reset Basic Adjustments"
              >
                <RotateCcw size={13} />
              </button>
            </div>

            <div className="space-y-3">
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
                        className="group flex items-center gap-1.5 text-left cursor-pointer"
                        title="Klik untuk reset ke 0"
                      >
                        <Icon
                          size={13}
                          className={isModified ? "text-brand" : "text-sub group-hover:text-ink"}
                        />
                        <span
                          className={`text-xs ${
                            isModified ? "font-semibold text-brand" : "text-ink/85 group-hover:text-ink"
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
                        onChange={(e) =>
                          updateBasicKey(ctrl.key, Math.max(ctrl.min, Math.min(ctrl.max, Number(e.target.value) || 0)))
                        }
                        className="h-7 w-14 rounded-lg border border-border bg-surface px-1.5 text-center font-mono text-[11px] font-semibold text-ink outline-none focus:border-brand tabular-nums"
                      />
                    </div>
                    <input
                      type="range"
                      min={ctrl.min}
                      max={ctrl.max}
                      value={val}
                      onChange={(e) => updateBasicKey(ctrl.key, Number(e.target.value))}
                      className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-border accent-[#FF5364]"
                      style={ctrl.trackStyle ? { background: ctrl.trackStyle } : undefined}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Accordion: Detail & Kualitas */}
          <div className="rounded-xl border border-border bg-surface2/50">
            <button
              type="button"
              onClick={() => setDetailOpen((v) => !v)}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-ink hover:text-brand cursor-pointer"
            >
              <span>Detail &amp; Tone Lanjutan</span>
              {detailOpen ? <ChevronUp size={14} className="text-sub" /> : <ChevronDown size={14} className="text-sub" />}
            </button>
            {detailOpen && (
              <div className="space-y-2.5 border-t border-border p-3.5">
                {detailControls.map((ctrl) => {
                  const val = basic[ctrl.key] ?? ctrl.def;
                  return (
                    <div key={ctrl.key} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <button
                          type="button"
                          onClick={() => updateBasicKey(ctrl.key, ctrl.def)}
                          className={`cursor-pointer ${
                            val !== ctrl.def ? "font-semibold text-brand" : "text-sub hover:text-ink"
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
                          className="h-6 w-14 rounded-lg border border-border bg-surface px-1 text-center font-mono text-[11px] text-ink outline-none focus:border-brand tabular-nums"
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
          <div className="rounded-xl border border-border bg-surface2/50">
            <button
              type="button"
              onClick={() => setTransformOpen((v) => !v)}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-ink hover:text-brand cursor-pointer"
            >
              <span>Crop &amp; Horizon</span>
              {transformOpen ? <ChevronUp size={14} className="text-sub" /> : <ChevronDown size={14} className="text-sub" />}
            </button>
            {transformOpen && (
              <div className="space-y-3 border-t border-border p-3.5">
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-sub">
                    <span>Straighten</span>
                    <span className="font-mono text-ink tabular-nums">{imageNode.straighten || 0}°</span>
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
                  <div className="flex justify-between text-[11px] text-sub">
                    <span>Crop Zoom</span>
                    <span className="font-mono text-ink tabular-nums">{(imageNode.cropZoom ?? 1).toFixed(2)}×</span>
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
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onUpdateImageNode({ rotation: ((imageNode.rotation || 0) - 90) % 360 })}
                    className="flex h-8 items-center justify-center rounded-lg border border-border bg-surface text-ink hover:border-brand hover:text-brand cursor-pointer"
                    title="Putar -90°"
                  >
                    <RotateCcw size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateImageNode({ rotation: ((imageNode.rotation || 0) + 90) % 360 })}
                    className="flex h-8 items-center justify-center rounded-lg border border-border bg-surface text-ink hover:border-brand hover:text-brand cursor-pointer"
                    title="Putar +90°"
                  >
                    <RotateCw size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateImageNode({ flipX: !imageNode.flipX })}
                    className={`flex h-8 items-center justify-center rounded-lg border cursor-pointer ${
                      imageNode.flipX
                        ? "border-brand bg-brand/15 text-brand"
                        : "border-border bg-surface text-ink hover:border-brand"
                    }`}
                    title="Flip Horizontal"
                  >
                    <FlipHorizontal2 size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateImageNode({ flipY: !imageNode.flipY })}
                    className={`flex h-8 items-center justify-center rounded-lg border cursor-pointer ${
                      imageNode.flipY
                        ? "border-brand bg-brand/15 text-brand"
                        : "border-border bg-surface text-ink hover:border-brand"
                    }`}
                    title="Flip Vertical"
                  >
                    <FlipVertical2 size={13} />
                  </button>
                </div>
                <AppSelect
                  value={imageNode.imageFit || "cover"}
                  onValueChange={(v) => onUpdateImageNode({ imageFit: v as any })}
                  options={IMAGE_FIT_OPTIONS}
                  className="h-9 w-full text-xs"
                  aria-label="Mode Bingkai Foto"
                />
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={resetAllAdjustments}
            className="flex h-9 w-full items-center justify-center gap-1.5 rounded-full border border-border bg-surface text-xs font-medium text-ink transition-colors hover:border-brand hover:text-brand cursor-pointer"
          >
            <RotateCcw size={12} />
            <span>Reset Semua Penyesuaian</span>
          </button>
        </div>
      )}

      {/* MODE 2: PROFESSIONAL COLOR CORRECTION */}
      {adjustMode === "professional" && (
        <div className="space-y-3">
          {/* Live RGB Histogram (dark optical graph box for crisp contrast in both light & dark modes) */}
          <div className="rounded-xl border border-border bg-[#0F1320] p-2.5">
            <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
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
                return <path key={ch} d={d} fill={clr} fillOpacity={0.45} />;
              })}
            </svg>
          </div>

          {/* 5 Color Sub-Tabs */}
          <div className="grid grid-cols-5 gap-1 rounded-xl border border-border bg-surface2 p-1">
            {(["curves", "levels", "balance", "hsl", "creative"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setColorSubTab(st)}
                className={`rounded-lg py-1.5 text-[10px] font-semibold capitalize transition-colors cursor-pointer ${
                  colorSubTab === st ? "bg-surface text-brand shadow-xs" : "text-sub hover:text-ink"
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {colorSubTab === "curves" && (
            <div className="space-y-3 rounded-xl border border-border bg-surface2/50 p-3">
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <AppSelect
                    value={channelTab}
                    onValueChange={(v) => setChannelTab(v as any)}
                    options={CHANNEL_OPTIONS}
                    className="h-9 w-full text-xs"
                    aria-label="Channel Kurva"
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateColor({
                      ...color,
                      curves: { ...color.curves, [channelTab]: [{ x: 0, y: 0 }, { x: 255, y: 255 }] },
                    })
                  }
                  className="h-9 shrink-0 rounded-full border border-border bg-surface px-3 text-[11px] font-semibold text-ink hover:border-brand hover:text-brand cursor-pointer"
                >
                  Reset
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1">
                {[
                  { label: "Linear", pts: [{ x: 0, y: 0 }, { x: 255, y: 255 }] },
                  { label: "S-Curve", pts: [{ x: 0, y: 0 }, { x: 64, y: 48 }, { x: 192, y: 208 }, { x: 255, y: 255 }] },
                  { label: "Fade", pts: [{ x: 0, y: 24 }, { x: 70, y: 66 }, { x: 188, y: 192 }, { x: 255, y: 236 }] },
                  { label: "Lift", pts: [{ x: 0, y: 12 }, { x: 96, y: 122 }, { x: 255, y: 255 }] },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => updateColor({ ...color, curves: { ...color.curves, [channelTab]: preset.pts } })}
                    className="h-7 rounded-lg border border-border bg-surface text-[10px] font-semibold text-ink hover:border-brand hover:text-brand cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="rounded-lg border border-border bg-[#0D111C] p-2">
                <div className="mb-1.5 flex items-center justify-between text-[10px] text-slate-400">
                  <span>Spline ({activeCurvePoints.length} titik)</span>
                  <span className="font-mono text-slate-200 tabular-nums">
                    {dragCurveIdx !== null && activeCurvePoints[dragCurveIdx]
                      ? `In ${Math.round(activeCurvePoints[dragCurveIdx].x)} · Out ${Math.round(activeCurvePoints[dragCurveIdx].y)}`
                      : "Klik & geser langsung"}
                  </span>
                </div>
                <svg
                  ref={curveSvgRef}
                  viewBox="0 0 256 256"
                  className="h-48 w-full touch-none select-none cursor-crosshair rounded bg-[#090C14]"
                  onPointerDown={(e) => {
                    const svg = curveSvgRef.current;
                    if (!svg) return;
                    const rect = svg.getBoundingClientRect();
                    const nx = Math.max(0, Math.min(255, Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * 255)));
                    const ny = Math.max(0, Math.min(255, Math.round(255 - ((e.clientY - rect.top) / Math.max(1, rect.height)) * 255)));

                    const hitIdx = activeCurvePoints.findIndex((p) => Math.hypot(p.x - nx, p.y - ny) <= 16);
                    if (hitIdx !== -1) {
                      setDragCurveIdx(hitIdx);
                      try {
                        e.currentTarget.setPointerCapture(e.pointerId);
                      } catch {}
                      return;
                    }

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
                    fill="#3F4555"
                    fillOpacity={0.3}
                  />
                  <line x1="0" y1="255" x2="255" y2="0" stroke="#3D4251" strokeDasharray="4 4" />
                  <line x1="64" y1="0" x2="64" y2="255" stroke="#1E2028" />
                  <line x1="128" y1="0" x2="128" y2="255" stroke="#1E2028" />
                  <line x1="192" y1="0" x2="192" y2="255" stroke="#1E2028" />
                  <line x1="0" y1="64" x2="255" y2="64" stroke="#1E2028" />
                  <line x1="0" y1="128" x2="255" y2="128" stroke="#1E2028" />
                  <line x1="0" y1="192" x2="255" y2="192" stroke="#1E2028" />
                  <path
                    fill="none"
                    stroke={channelTab === "r" ? "#FF5364" : channelTab === "g" ? "#22C55E" : channelTab === "b" ? "#3B82F6" : "#FFFFFF"}
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    d={buildCurveSvgPath(activeCurvePoints, 255, 255)}
                  />
                  {activeCurvePoints.map((pt, idx) => {
                    const isActivePt = dragCurveIdx === idx;
                    return (
                      <circle
                        key={idx}
                        cx={pt.x}
                        cy={255 - pt.y}
                        r={isActivePt ? 8 : 6}
                        fill={isActivePt ? "#FFFFFF" : "#FF5364"}
                        stroke={isActivePt ? "#FF5364" : "#FFFFFF"}
                        strokeWidth={2}
                        className="cursor-grab active:cursor-grabbing"
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          if (activeCurvePoints.length <= 2 || idx === 0 || idx === activeCurvePoints.length - 1) return;
                          updateColor({
                            ...color,
                            curves: { ...color.curves, [channelTab]: activeCurvePoints.filter((_, i) => i !== idx) },
                          });
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (activeCurvePoints.length <= 2 || idx === 0 || idx === activeCurvePoints.length - 1) return;
                          updateColor({
                            ...color,
                            curves: { ...color.curves, [channelTab]: activeCurvePoints.filter((_, i) => i !== idx) },
                          });
                        }}
                      />
                    );
                  })}
                </svg>
                <p className="mt-1.5 text-[10px] text-slate-400">
                  Klik &amp; geser titik · Klik kanan / 2× klik titik tengah untuk hapus.
                </p>
              </div>
            </div>
          )}

          {colorSubTab === "levels" && (
            <div className="space-y-2.5 rounded-xl border border-border bg-surface2/50 p-3">
              <AppSelect
                value={channelTab}
                onValueChange={(v) => setChannelTab(v as any)}
                options={CHANNEL_OPTIONS}
                className="h-9 w-full text-xs"
                aria-label="Channel Levels"
              />
              {[
                { k: "inBlack", label: "Input Black", min: 0, max: 240, step: 1 },
                { k: "inMid", label: "Midtone Gamma", min: 0.2, max: 3, step: 0.05 },
                { k: "inWhite", label: "Input White", min: 15, max: 255, step: 1 },
                { k: "outBlack", label: "Output Black", min: 0, max: 255, step: 1 },
                { k: "outWhite", label: "Output White", min: 0, max: 255, step: 1 },
              ].map((f) => (
                <div key={f.k} className="space-y-1">
                  <div className="flex justify-between text-[11px] text-sub">
                    <span>{f.label}</span>
                    <span className="font-mono text-ink tabular-nums">{(activeLevelCh as any)[f.k]}</span>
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
                <div key={zone} className="space-y-1.5 rounded-xl border border-border bg-surface2/50 p-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-sub">{zone}</p>
                  {["Cyan ↔ Red", "Magenta ↔ Green", "Yellow ↔ Blue"].map((lbl, idx) => (
                    <div key={lbl} className="space-y-0.5">
                      <div className="flex justify-between text-[10px] text-sub">
                        <span>{lbl}</span>
                        <span className="font-mono text-ink tabular-nums">{color.colorBalance[zone][idx]}</span>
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
            <div className="space-y-2.5 rounded-xl border border-border bg-surface2/50 p-3">
              <AppSelect
                value={hslBand}
                onValueChange={(v) => setHslBand(v as HslBandKey)}
                options={HSL_BANDS.map((b) => ({ value: b.value, label: b.label }))}
                className="h-9 w-full text-xs"
                aria-label="HSL Color Band"
              />
              {(["h", "s", "l"] as const).map((prop) => (
                <div key={prop} className="space-y-1">
                  <div className="flex justify-between text-[11px] text-sub">
                    <span>{prop === "h" ? "Hue Shift" : prop === "s" ? "Saturation" : "Lightness"}</span>
                    <span className="font-mono text-ink tabular-nums">{color.hsl[hslBand][prop]}</span>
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
            <div className="space-y-2.5 rounded-xl border border-border bg-surface2/50 p-3">
              <label className="flex items-center justify-between rounded-lg border border-border bg-surface px-2.5 py-2 cursor-pointer">
                <span className="font-medium text-ink">Black &amp; White</span>
                <input
                  type="checkbox"
                  checked={color.bwEnabled}
                  onChange={(e) => updateColor({ ...color, bwEnabled: e.target.checked })}
                  className="accent-[#FF5364]"
                />
              </label>
              <label className="flex items-center justify-between rounded-lg border border-border bg-surface px-2.5 py-2 cursor-pointer">
                <span className="font-medium text-ink">Gradient Map</span>
                <input
                  type="checkbox"
                  checked={color.gradientMapEnabled}
                  onChange={(e) => updateColor({ ...color, gradientMapEnabled: e.target.checked })}
                  className="accent-[#FF5364]"
                />
              </label>
              {color.gradientMapEnabled && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 rounded-lg border border-border bg-surface p-1.5 cursor-pointer">
                    <input
                      type="color"
                      value={color.gradientMapLow}
                      onChange={(e) => updateColor({ ...color, gradientMapLow: e.target.value })}
                      className="h-6 w-6 shrink-0 rounded-full border border-border bg-transparent"
                    />
                    <span className="text-[10px] text-sub">Shadow</span>
                  </label>
                  <label className="flex items-center gap-2 rounded-lg border border-border bg-surface p-1.5 cursor-pointer">
                    <input
                      type="color"
                      value={color.gradientMapHigh}
                      onChange={(e) => updateColor({ ...color, gradientMapHigh: e.target.value })}
                      className="h-6 w-6 shrink-0 rounded-full border border-border bg-transparent"
                    />
                    <span className="text-[10px] text-sub">Highlight</span>
                  </label>
                </div>
              )}
              <label className="flex items-center justify-between rounded-lg border border-border bg-surface px-2.5 py-2 cursor-pointer">
                <span className="font-medium text-ink">Invert Colors</span>
                <input
                  type="checkbox"
                  checked={color.invert}
                  onChange={(e) => updateColor({ ...color, invert: e.target.checked })}
                  className="accent-[#FF5364]"
                />
              </label>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-sub">
                  <span>Photo Filter</span>
                  <span className="font-mono text-ink tabular-nums">{color.photoFilterDensity}%</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={color.photoFilterColor}
                    onChange={(e) => updateColor({ ...color, photoFilterColor: e.target.value })}
                    className="h-7 w-7 shrink-0 rounded-full border border-border bg-transparent"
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
                <div className="flex justify-between text-[11px] text-sub">
                  <span>Posterize</span>
                  <span className="font-mono text-ink">{color.posterize === 0 ? "Off" : color.posterize}</span>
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
                <div className="flex justify-between text-[11px] text-sub">
                  <span>Threshold</span>
                  <span className="font-mono text-ink">{color.threshold === 0 ? "Off" : color.threshold}</span>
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

      {/* MODE 3: AI STUDIO (10x CUTOUT, ADOBE-STYLE HARMONIZE, 3D RELIGHT & EXPAND) */}
      {adjustMode === "studio" && (
        <div className="space-y-3">
          <AiPhotoStudioBlock
            imageNode={imageNode}
            onUpdateImageNode={onUpdateImageNode}
            aiStatus={aiStatus}
            onRunAiRemoveBg={onRunAiRemoveBg}
            onRunAiExpand={onRunAiExpand}
            aiBusy={aiBusy}
          />
          <HarmonizeInspectorBlock
            imageNode={imageNode}
            onUpdateImageNode={onUpdateImageNode}
            onRunHarmonize={onRunHarmonize}
            aiBusy={aiBusy}
          />
          <RelightInspectorBlock
            imageNode={imageNode}
            onUpdateImageNode={onUpdateImageNode}
          />
        </div>
      )}

      {/* MODE 4: RETOUCHING BRUSHES + EFFECTS */}
      {adjustMode === "retouching" && (
        <div className="space-y-3">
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
          <EffectsTabInspector selectedNode={imageNode} onUpdateNode={onUpdateImageNode} />
        </div>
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
    { id: "heal", label: "Spot Heal", desc: "Samarkan noda / objek kecil", icon: Wand2 },
    { id: "clone", label: "Clone Stamp", desc: "Alt+Klik untuk ambil sumber", icon: Stamp },
    { id: "brush", label: "Paint Brush", desc: "Kuas retouch langsung di foto", icon: Brush },
    { id: "eraser", label: "Restore", desc: "Kembalikan piksel foto asli", icon: Eraser },
    { id: "blur", label: "Smooth", desc: "Perhalus area kulit & latar", icon: Droplet },
    { id: "dodge", label: "Dodge", desc: "Terangkan area terpilih", icon: Sun },
    { id: "burn", label: "Burn", desc: "Gelapkan area terpilih", icon: Contrast },
    { id: "sponge", label: "Sponge", desc: "Tambah saturasi lokal", icon: Sparkles },
    { id: "liquify", label: "Liquify", desc: "Dorong kontur bentuk halus", icon: Waves },
    { id: "redeye", label: "Red-Eye", desc: "Hilangkan efek mata merah", icon: Eye },
  ];

  return (
    <div className="space-y-3 text-xs text-ink">
      <div className="space-y-2.5 rounded-xl border border-border bg-surface2/50 p-3">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-ink">Kuas Retouching</span>
          {activeRetouchTool && (
            <button
              type="button"
              onClick={() => onActivateRetouchTool(null)}
              className="rounded-full bg-brand/15 px-2.5 py-0.5 text-[10px] font-semibold text-brand hover:bg-brand hover:text-white cursor-pointer"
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
                className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                  active
                    ? "border-brand bg-brand/10 text-brand"
                    : "border-border bg-surface text-ink hover:border-brand/50"
                }`}
                title={rt.desc}
              >
                <Icon size={13} className={`shrink-0 ${active ? "text-brand" : "text-sub"}`} />
                <span className="truncate text-[11px] font-medium">{rt.label}</span>
              </button>
            );
          })}
        </div>

        {activeRetouchTool === "clone" && (
          <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
            {cloneSource
              ? `Sumber Clone di (${cloneSource.x}, ${cloneSource.y}). Sapukan di foto.`
              : "Tahan Alt + Klik di foto untuk memilih sumber clone."}
          </div>
        )}
      </div>

      {/* Brush Sliders */}
      <div className="space-y-2.5 rounded-xl border border-border bg-surface2/50 p-3">
        <span className="block font-semibold text-ink">Pengaturan Kuas</span>
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] text-sub">
            <span>Ukuran Kuas</span>
            <span className="font-mono text-ink tabular-nums">{brushSize}px</span>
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
          <div className="flex justify-between text-[11px] text-sub">
            <span>Opasitas</span>
            <span className="font-mono text-ink tabular-nums">{brushOpacity}%</span>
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
          <div className="flex justify-between text-[11px] text-sub">
            <span>Hardness</span>
            <span className="font-mono text-ink tabular-nums">{brushHardness}%</span>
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
            <span className="text-[11px] text-sub">Warna Kuas</span>
            <input
              type="color"
              value={brushColor}
              onChange={(e) => onBrushColorChange(e.target.value)}
              className="h-7 w-7 shrink-0 cursor-pointer rounded-full border border-border bg-transparent"
            />
          </div>
        )}
      </div>

      {imageNode?.retouchedSrc && (
        <button
          type="button"
          onClick={() => onUpdateImageNode({ retouchedSrc: undefined })}
          className="flex h-8 w-full items-center justify-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/10 text-xs font-semibold text-rose-600 dark:text-rose-300 hover:bg-rose-500/20 cursor-pointer"
        >
          <RotateCcw size={12} />
          <span>Pulihkan Piksel Foto Asli</span>
        </button>
      )}
    </div>
  );
}

function AiPhotoStudioBlock({
  imageNode,
  onUpdateImageNode,
  aiStatus,
  onRunAiRemoveBg,
  onRunAiExpand,
  aiBusy,
}: Pick<PhotoInspectorSharedProps, "imageNode" | "onUpdateImageNode" | "aiStatus" | "onRunAiRemoveBg" | "onRunAiExpand" | "aiBusy">) {
  const [bgMode, setBgMode] = useState<BgRemovalMode>(DEFAULT_BG_REMOVAL_OPTIONS.mode);
  const [bgSensitivity, setBgSensitivity] = useState(DEFAULT_BG_REMOVAL_OPTIONS.sensitivity);
  const [edgeFeather, setEdgeFeather] = useState(DEFAULT_BG_REMOVAL_OPTIONS.edgeFeather);
  const [edgeShift, setEdgeShift] = useState(DEFAULT_BG_REMOVAL_OPTIONS.edgeShift);
  const [despill, setDespill] = useState(DEFAULT_BG_REMOVAL_OPTIONS.despill);
  const [fgProtect, setFgProtect] = useState(DEFAULT_BG_REMOVAL_OPTIONS.fgProtect);
  const [removeHoles, setRemoveHoles] = useState(DEFAULT_BG_REMOVAL_OPTIONS.removeHoles);
  const [bgAdvancedOpen, setBgAdvancedOpen] = useState(false);

  const [expandRatio, setExpandRatio] = useState("4:5");
  const [expandPrompt, setExpandPrompt] = useState("");

  const triggerRemoveBg = () => {
    onRunAiRemoveBg?.({
      mode: bgMode,
      sensitivity: bgSensitivity,
      edgeFeather,
      edgeShift,
      despill,
      fgProtect,
      removeHoles,
    });
  };

  return (
    <div className="space-y-3 rounded-xl border border-border bg-surface2/50 p-3">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <Scissors size={13} className="text-brand" /> Smart Cutout Pro (10x)
        </span>
        <span className="rounded-md bg-brand/10 px-1.5 py-0.5 text-[10px] font-semibold text-brand">
          Local Alpha Matting
        </span>
      </div>

      <div className="space-y-2.5 rounded-xl border border-border bg-surface p-2.5">
        <div className="grid grid-cols-4 gap-1">
          {(
            [
              { id: "auto", label: "Auto" },
              { id: "portrait", label: "Potret" },
              { id: "product", label: "Produk" },
              { id: "chroma", label: "Chroma" },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setBgMode(m.id)}
              className={`h-7 rounded-lg border text-[10px] font-semibold transition-colors cursor-pointer ${
                bgMode === m.id
                  ? "border-brand bg-brand text-white"
                  : "border-border bg-surface2 text-ink hover:border-brand/50"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-sub">Sensitivitas Cutout</span>
            <span className="font-mono text-[10px] font-semibold text-ink tabular-nums">{bgSensitivity}</span>
          </div>
          <input
            type="range"
            min={14}
            max={74}
            value={bgSensitivity}
            onChange={(e) => setBgSensitivity(Number(e.target.value))}
            className="h-1.5 w-full cursor-pointer accent-[#FF5364]"
          />
        </div>

        <button
          type="button"
          onClick={() => setBgAdvancedOpen((v) => !v)}
          className="flex w-full items-center justify-between rounded-lg border border-border/80 bg-surface2/60 px-2.5 py-1.5 text-[11px] font-medium text-sub hover:text-ink cursor-pointer"
        >
          <span>Presisi Tepi, Rambut &amp; Despill</span>
          {bgAdvancedOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>

        {bgAdvancedOpen && (
          <div className="space-y-2 rounded-lg border border-border bg-surface2/40 p-2 text-[11px]">
            <div className="space-y-0.5">
              <div className="flex justify-between text-sub">
                <span>Kehalusan Tepi / Rambut</span>
                <span className="font-mono text-ink tabular-nums">{edgeFeather}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={8}
                step={0.5}
                value={edgeFeather}
                onChange={(e) => setEdgeFeather(Number(e.target.value))}
                className="h-1.5 w-full accent-[#FF5364]"
              />
            </div>

            <div className="space-y-0.5">
              <div className="flex justify-between text-sub">
                <span>Koreksi Tepi (Choke)</span>
                <span className="font-mono text-ink tabular-nums">
                  {edgeShift > 0 ? `+${edgeShift}` : edgeShift}px
                </span>
              </div>
              <input
                type="range"
                min={-5}
                max={5}
                step={1}
                value={edgeShift}
                onChange={(e) => setEdgeShift(Number(e.target.value))}
                className="h-1.5 w-full accent-[#FF5364]"
              />
            </div>

            <div className="space-y-0.5">
              <div className="flex justify-between text-sub">
                <span>Anti-Halo / Color Despill</span>
                <span className="font-mono text-ink tabular-nums">{despill}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={despill}
                onChange={(e) => setDespill(Number(e.target.value))}
                className="h-1.5 w-full accent-[#FF5364]"
              />
            </div>

            <div className="space-y-0.5">
              <div className="flex justify-between text-sub">
                <span>Proteksi Subjek Tengah</span>
                <span className="font-mono text-ink tabular-nums">{fgProtect}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={fgProtect}
                onChange={(e) => setFgProtect(Number(e.target.value))}
                className="h-1.5 w-full accent-[#FF5364]"
              />
            </div>

            <label className="flex items-center justify-between pt-0.5 text-ink cursor-pointer">
              <span>Hapus Lubang Dalam (Lengan/Handle)</span>
              <input
                type="checkbox"
                checked={removeHoles}
                onChange={(e) => setRemoveHoles(e.target.checked)}
                className="accent-[#FF5364]"
              />
            </label>
          </div>
        )}

        <div className="flex gap-1.5">
          <button
            type="button"
            disabled={!imageNode || Boolean(aiBusy)}
            onClick={triggerRemoveBg}
            className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full bg-brand text-[11px] font-semibold text-white hover:bg-[#F14254] disabled:opacity-40 cursor-pointer"
          >
            {aiBusy === "remove_bg" ? <Loader2 size={13} className="animate-spin" /> : <Scissors size={13} />}
            <span>{aiBusy === "remove_bg" ? "Memproses..." : imageNode?.retouchedSrc ? "Proses Ulang BG" : "Hapus Background"}</span>
          </button>
          {imageNode?.retouchedSrc && (
            <button
              type="button"
              onClick={() => onUpdateImageNode({ retouchedSrc: undefined })}
              className="flex h-8 items-center justify-center rounded-full border border-border bg-surface2 px-2.5 text-[11px] font-semibold text-ink hover:border-brand hover:text-brand cursor-pointer"
              title="Kembalikan gambar asli"
            >
              <RotateCcw size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Expand Gambar (Outpaint) */}
      <div className="space-y-2 rounded-xl border border-border bg-surface p-2.5">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-ink">
            <Expand size={12} className="text-brand" /> Expand Gambar (Outpaint)
          </span>
          <span className="text-[10px] text-sub">{aiStatus.configured ? "Cloud AI" : "Local"}</span>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {["4:5", "1:1", "16:9", "9:16", "3:2", "2:3"].map((ratio) => (
            <button
              key={ratio}
              type="button"
              onClick={() => setExpandRatio(ratio)}
              className={`h-7 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                expandRatio === ratio
                  ? "border-brand bg-brand text-white"
                  : "border-border bg-surface2 text-ink hover:border-brand/50"
              }`}
            >
              {ratio}
            </button>
          ))}
        </div>
        <textarea
          value={expandPrompt}
          onChange={(e) => setExpandPrompt(e.target.value)}
          placeholder="Suasana perluasan opsional (mis. studio minimal terang)..."
          rows={2}
          className="w-full resize-none rounded-lg border border-border bg-surface2 p-2 text-[11px] text-ink placeholder:text-sub/70 outline-none focus:border-brand"
        />
        <button
          type="button"
          disabled={!imageNode || Boolean(aiBusy)}
          onClick={() => onRunAiExpand?.(expandRatio, expandPrompt)}
          className="flex h-8 w-full items-center justify-center gap-1.5 rounded-full border border-brand bg-brand/10 text-[11px] font-semibold text-brand hover:bg-brand hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
        >
          {aiBusy === "expand" ? <Loader2 size={13} className="animate-spin" /> : <Expand size={13} />}
          <span>{aiBusy === "expand" ? "Memperluas..." : `Expand ke ${expandRatio}`}</span>
        </button>
      </div>
    </div>
  );
}

function HarmonizeInspectorBlock({
  imageNode,
  onUpdateImageNode,
  onRunHarmonize,
  aiBusy,
}: Pick<PhotoInspectorSharedProps, "imageNode" | "onUpdateImageNode" | "onRunHarmonize" | "aiBusy">) {
  const harmonize: PhotoHarmonizeSettings = {
    ...DEFAULT_PHOTO_HARMONIZE,
    ...(imageNode?.harmonize || {}),
  };

  const patchHarmonize = (patch: Partial<PhotoHarmonizeSettings>) => {
    onUpdateImageNode({
      harmonize: { ...harmonize, ...patch },
    });
  };

  const prof = harmonize.backdropProfile;

  return (
    <div className="space-y-2.5 rounded-xl border border-border bg-surface2/50 p-3">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <Layers2 size={13} className="text-brand" /> Harmonize (Adobe-Style)
        </span>
        <label className="flex items-center gap-1.5 text-[10px] font-semibold text-sub cursor-pointer">
          <input
            type="checkbox"
            checked={harmonize.enabled}
            onChange={(e) => {
              if (e.target.checked && !harmonize.backdropProfile && onRunHarmonize) {
                onRunHarmonize();
              } else {
                patchHarmonize({ enabled: e.target.checked });
              }
            }}
            className="accent-[#FF5364]"
          />
          <span>Aktif</span>
        </label>
      </div>

      <p className="text-[11px] leading-relaxed text-sub">
        Samakan tone warna, bayangan, temperatur, dan pendaran cahaya tepi subjek agar menyatu dengan latar kanvas.
      </p>

      <button
        type="button"
        disabled={!imageNode || Boolean(aiBusy)}
        onClick={() => onRunHarmonize?.()}
        className="flex h-8 w-full items-center justify-center gap-1.5 rounded-full bg-brand text-[11px] font-semibold text-white hover:bg-[#F14254] disabled:opacity-40 cursor-pointer"
      >
        {aiBusy === "harmonize" ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
        <span>{aiBusy === "harmonize" ? "Menganalisis Latar..." : prof ? "Resample & Harmonize Latar" : "Harmonize dengan Background"}</span>
      </button>

      {prof && (
        <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-2.5 py-1.5">
          <span className="truncate text-[10px] font-medium text-ink">
            Target: {prof.label || "Kanvas Aktif"}
          </span>
          <div className="flex items-center gap-1">
            {[prof.shadowRgb, prof.meanRgb, prof.highlightRgb].map((rgb, i) => (
              <span
                key={i}
                className="h-4 w-4 rounded-full border border-border"
                style={{ backgroundColor: `rgb(${rgb[0]},${rgb[1]},${rgb[2]})` }}
                title={i === 0 ? "Shadow Tone" : i === 1 ? "Midtone Ambient" : "Light Wrap Rim"}
              />
            ))}
          </div>
        </div>
      )}

      {/* Scene Atmosphere Quick Overrides */}
      <div className="space-y-1">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-sub">Atau Pilih Suasana Latar</span>
        <div className="grid grid-cols-5 gap-1">
          {HARMONIZE_SCENE_PRESETS.map((sc) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => onRunHarmonize?.(sc.profile)}
              className={`group flex flex-col items-center gap-1 rounded-lg border p-1 text-center transition-colors cursor-pointer ${
                prof?.label === sc.profile.label
                  ? "border-brand bg-brand/10"
                  : "border-border bg-surface hover:border-brand/50"
              }`}
              title={sc.label}
            >
              <span
                className="h-4 w-full rounded-md border border-black/10"
                style={{ background: `linear-gradient(135deg, ${sc.swatchA}, ${sc.swatchB})` }}
              />
              <span className="w-full truncate text-[9px] font-medium text-ink">{sc.label.split(" ")[0]}</span>
            </button>
          ))}
        </div>
      </div>

      {harmonize.enabled && (
        <div className="space-y-2 rounded-xl border border-border bg-surface p-2.5 text-[11px]">
          {[
            { k: "strength", label: "Kekuatan Harmonize" },
            { k: "colorMatch", label: "Match Warna & Suhu" },
            { k: "toneMatch", label: "Match Kontras & Shadow" },
            { k: "lightWrap", label: "Edge Light-Wrap Tepi" },
          ].map((ctrl) => (
            <div key={ctrl.k} className="space-y-0.5">
              <div className="flex justify-between text-sub">
                <span>{ctrl.label}</span>
                <span className="font-mono text-ink tabular-nums">{(harmonize as any)[ctrl.k]}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={(harmonize as any)[ctrl.k]}
                onChange={(e) => patchHarmonize({ [ctrl.k]: Number(e.target.value) })}
                className="h-1.5 w-full accent-[#FF5364]"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function RelightInspectorBlock({
  imageNode,
  onUpdateImageNode,
}: Pick<PhotoInspectorSharedProps, "imageNode" | "onUpdateImageNode">) {
  const relight: PhotoRelightSettings = {
    ...DEFAULT_PHOTO_RELIGHT,
    ...(imageNode?.relight || {}),
  };

  const patchRelight = (patch: Partial<PhotoRelightSettings>) => {
    onUpdateImageNode({
      relight: { ...relight, ...patch },
    });
  };

  return (
    <div className="space-y-2.5 rounded-xl border border-border bg-surface2/50 p-3">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <Lightbulb size={13} className="text-brand" /> 3D Studio Relight
        </span>
        <label className="flex items-center gap-1.5 text-[10px] font-semibold text-sub cursor-pointer">
          <input
            type="checkbox"
            checked={relight.enabled}
            onChange={(e) => patchRelight({ enabled: e.target.checked })}
            className="accent-[#FF5364]"
          />
          <span>Aktif</span>
        </label>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-1">
        {RELIGHT_PRESETS.map((p) => {
          const active = relight.enabled && relight.preset === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => patchRelight({ enabled: true, ...p.settings })}
              className={`rounded-lg border px-2 py-1 text-[10px] font-semibold transition-colors cursor-pointer ${
                active
                  ? "border-brand bg-brand text-white"
                  : "border-border bg-surface text-ink hover:border-brand/50"
              }`}
              title={p.desc}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {/* Interactive Draggable Light Stage */}
      <RelightStagePad
        lightX={relight.lightX}
        lightY={relight.lightY}
        keyColor={relight.keyColor}
        keyIntensity={relight.keyIntensity}
        rimEnabled={relight.rimEnabled}
        rimAngle={relight.rimAngle}
        rimColor={relight.rimColor}
        onChangeLightPos={(x, y) => patchRelight({ enabled: true, preset: "custom", lightX: x, lightY: y })}
      />

      <div className="space-y-2 rounded-xl border border-border bg-surface p-2.5 text-[11px]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sub">Warna Key Light</span>
          <div className="flex items-center gap-1.5">
            {["#FFF2DF", "#FFFFFF", "#FB923C", "#F43F8E", "#60A5FA"].map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => patchRelight({ enabled: true, keyColor: hex })}
                className={`h-5 w-5 rounded-full border cursor-pointer ${
                  relight.keyColor.toUpperCase() === hex ? "border-brand ring-1 ring-brand" : "border-border"
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
            <input
              type="color"
              value={relight.keyColor}
              onChange={(e) => patchRelight({ enabled: true, keyColor: e.target.value })}
              className="h-6 w-6 cursor-pointer rounded-full border border-border bg-transparent"
            />
          </div>
        </div>

        {[
          { k: "keyIntensity", label: "Intensitas Key Light", min: 0, max: 150, suffix: "%" },
          { k: "softness", label: "Sebaran Softbox", min: 15, max: 100, suffix: "%" },
          { k: "ambient", label: "Ambient Shadow Fill", min: -70, max: 70, suffix: "" },
          { k: "relief", label: "Kontur Relief 3D", min: 0, max: 100, suffix: "%" },
        ].map((ctrl) => (
          <div key={ctrl.k} className="space-y-0.5">
            <div className="flex justify-between text-sub">
              <span>{ctrl.label}</span>
              <span className="font-mono text-ink tabular-nums">
                {(relight as any)[ctrl.k]}
                {ctrl.suffix}
              </span>
            </div>
            <input
              type="range"
              min={ctrl.min}
              max={ctrl.max}
              value={(relight as any)[ctrl.k]}
              onChange={(e) => patchRelight({ enabled: true, [ctrl.k]: Number(e.target.value) })}
              className="h-1.5 w-full accent-[#FF5364]"
            />
          </div>
        ))}

        {/* Rim / Backlight Section */}
        <div className="space-y-2 border-t border-border pt-2">
          <label className="flex items-center justify-between font-medium text-ink cursor-pointer">
            <span>Rim / Backlight Tepi</span>
            <input
              type="checkbox"
              checked={relight.rimEnabled}
              onChange={(e) => patchRelight({ enabled: true, rimEnabled: e.target.checked })}
              className="accent-[#FF5364]"
            />
          </label>
          {relight.rimEnabled && (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sub">Warna Rim</span>
                <input
                  type="color"
                  value={relight.rimColor}
                  onChange={(e) => patchRelight({ enabled: true, rimColor: e.target.value })}
                  className="h-6 w-6 cursor-pointer rounded-full border border-border bg-transparent"
                />
              </div>
              <div className="space-y-0.5">
                <div className="flex justify-between text-sub">
                  <span>Sudut Rim Light</span>
                  <span className="font-mono text-ink tabular-nums">{relight.rimAngle}°</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={360}
                  value={relight.rimAngle}
                  onChange={(e) => patchRelight({ enabled: true, rimAngle: Number(e.target.value) })}
                  className="h-1.5 w-full accent-[#FF5364]"
                />
              </div>
              <div className="space-y-0.5">
                <div className="flex justify-between text-sub">
                  <span>Intensitas Rim</span>
                  <span className="font-mono text-ink tabular-nums">{relight.rimIntensity}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={120}
                  value={relight.rimIntensity}
                  onChange={(e) => patchRelight({ enabled: true, rimIntensity: Number(e.target.value) })}
                  className="h-1.5 w-full accent-[#FF5364]"
                />
              </div>
            </>
          )}
        </div>
      </div>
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

  return (
    <div className="space-y-3 text-xs">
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

      <AiPhotoStudioBlock
        imageNode={imageNode}
        onUpdateImageNode={onUpdateImageNode}
        aiStatus={aiStatus}
        onRunAiRemoveBg={onRunAiRemoveBg}
        onRunAiExpand={onRunAiExpand}
        aiBusy={aiBusy}
      />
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
      <div className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-sub">
        Pilih layer di kanvas untuk mengatur Blend Mode dan Filter Foto.
      </div>
    );
  }

  const filters: PhotoFilterSettings = { ...DEFAULT_PHOTO_FILTERS, ...(selectedNode.filters || {}) };

  return (
    <div className="space-y-3 text-xs text-ink">
      <div className="space-y-2.5 rounded-xl border border-border bg-surface2/50 p-3">
        <span className="block font-semibold text-ink">Blend Mode</span>
        <AppSelect
          value={selectedNode.blendMode || "source-over"}
          onValueChange={(v) => onUpdateNode({ blendMode: v as BlendModeId })}
          options={BLEND_MODES.map((m) => ({ value: m.value, label: m.label }))}
          className="h-9 w-full text-xs"
          aria-label="Blend Mode"
        />
      </div>

      {selectedNode.type === "image" && (
        <div className="space-y-2.5 rounded-xl border border-border bg-surface2/50 p-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-ink">Filter &amp; Kernel FX</span>
            <button
              type="button"
              onClick={() => onUpdateNode({ filters: { ...DEFAULT_PHOTO_FILTERS } })}
              className="text-[11px] font-semibold text-brand hover:underline cursor-pointer"
            >
              Reset
            </button>
          </div>
          {[
            { k: "gaussianBlur", label: "Gaussian Blur", max: 40 },
            { k: "unsharpAmount", label: "Unsharp Mask", max: 100 },
            { k: "addNoise", label: "Film Grain", max: 100 },
            { k: "emboss", label: "Emboss Relief", max: 100 },
            { k: "findEdges", label: "Find Edges", max: 100 },
          ].map((flt) => (
            <div key={flt.k} className="space-y-0.5">
              <div className="flex justify-between text-[11px] text-sub">
                <span>{flt.label}</span>
                <span className="font-mono text-ink tabular-nums">{(filters as any)[flt.k]}</span>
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
