import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Brush,
  Columns2,
  Crop,
  Download,
  Droplet,
  Eraser,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  Hand,
  History,
  Image as ImageIcon,
  Layers,
  Layers2,
  Lasso,
  Lightbulb,
  Loader2,
  Lock,
  MousePointer2,
  PaintBucket,
  Pipette,
  Plus,
  RotateCcw,
  RotateCw,
  Scissors,
  Sliders,
  Sparkles,
  SquareDashed,
  Stamp,
  Sun,
  Trash2,
  Type,
  Unlock,
  Upload,
  Wand2,
  Waves,
  ZoomIn,
} from "lucide-react";
import { AppSelect } from "../../../components/ui/select";
import {
  DEFAULT_LEVELS_CHANNEL,
  DEFAULT_PHOTO_BASIC,
  DEFAULT_PHOTO_COLOR,
  DEFAULT_PHOTO_FILTERS,
  DEFAULT_PHOTO_HARMONIZE,
  DEFAULT_PHOTO_RELIGHT,
  hexToRgb,
  rgbToHex,
  uid,
  type AiStatusInfo,
  type BlendModeId,
  type CurvePoint,
  type HslBandKey,
  type PhotoBasicAdjustments,
  type PhotoHarmonizeSettings,
  type PhotoLayer,
  type PhotoProjectData,
  type PhotoRelightSettings,
} from "../studioTypes";
import { triggerDownload } from "../studioExporters";
import RelightStagePad from "../components/RelightStagePad";
import {
  advancedRemoveBackgroundCanvas,
  DEFAULT_BG_REMOVAL_OPTIONS,
  type BgRemovalMode,
} from "./bgRemovalEngine";
import {
  analyzeBackdropCanvas,
  applyHarmonizeToImageData,
  applyRelightToImageData,
  HARMONIZE_SCENE_PRESETS,
  RELIGHT_PRESETS,
} from "./harmonizeRelightEngine";

type PhotoTool =
  | "move"
  | "select-rect"
  | "lasso"
  | "crop"
  | "brush"
  | "eraser"
  | "clone"
  | "heal"
  | "blur"
  | "sharpen"
  | "dodge"
  | "burn"
  | "sponge"
  | "liquify"
  | "redeye"
  | "gradient"
  | "eyedropper"
  | "text"
  | "hand"
  | "zoom";

export interface PhotoEditorProps {
  data: PhotoProjectData;
  onChange: (next: PhotoProjectData) => void;
  onUploadAsset: (file: File) => Promise<{ url: string; name: string } | null>;
  projectName: string;
  aiStatus: AiStatusInfo;
  onExportLogged: (format: string, detail: string) => void;
  exportModalOpen: boolean;
  onCloseExportModal: () => void;
  zoom: number;
  onZoomChange: (z: number) => void;
}

const BLEND_MODES: Array<{ value: BlendModeId; label: string }> = [
  { value: "source-over", label: "Normal" },
  { value: "multiply", label: "Multiply" },
  { value: "screen", label: "Screen" },
  { value: "overlay", label: "Overlay" },
  { value: "soft-light", label: "Soft Light" },
  { value: "hard-light", label: "Hard Light" },
  { value: "darken", label: "Darken" },
  { value: "lighten", label: "Lighten" },
  { value: "color-dodge", label: "Color Dodge" },
  { value: "color-burn", label: "Color Burn" },
  { value: "difference", label: "Difference" },
  { value: "exclusion", label: "Exclusion" },
  { value: "hue", label: "Hue" },
  { value: "saturation", label: "Saturation" },
  { value: "color", label: "Color" },
  { value: "luminosity", label: "Luminosity" },
];

const HSL_BANDS: Array<{ value: HslBandKey; label: string; hueCenter: number }> = [
  { value: "master", label: "Master (All)", hueCenter: -1 },
  { value: "reds", label: "Reds", hueCenter: 0 },
  { value: "oranges", label: "Oranges", hueCenter: 30 },
  { value: "yellows", label: "Yellows", hueCenter: 60 },
  { value: "greens", label: "Greens", hueCenter: 120 },
  { value: "cyans", label: "Cyans", hueCenter: 180 },
  { value: "blues", label: "Blues", hueCenter: 240 },
  { value: "purples", label: "Purples", hueCenter: 280 },
  { value: "magentas", label: "Magentas", hueCenter: 320 },
];

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function buildCurveLut(points: CurvePoint[]): Uint8Array {
  const sorted = [...points].sort((a, b) => a.x - b.x);
  const lut = new Uint8Array(256);
  for (let x = 0; x < 256; x++) {
    if (x <= sorted[0].x) {
      lut[x] = clamp255(Math.round(sorted[0].y));
      continue;
    }
    const last = sorted[sorted.length - 1];
    if (x >= last.x) {
      lut[x] = clamp255(Math.round(last.y));
      continue;
    }
    for (let i = 0; i < sorted.length - 1; i++) {
      const p0 = sorted[i];
      const p1 = sorted[i + 1];
      if (x >= p0.x && x <= p1.x) {
        const t = (x - p0.x) / Math.max(1, p1.x - p0.x);
        // Smooth cosine interpolation for natural photographic curve
        const smooth = (1 - Math.cos(t * Math.PI)) / 2;
        lut[x] = clamp255(Math.round(p0.y + (p1.y - p0.y) * smooth));
        break;
      }
    }
  }
  return lut;
}

function applyLevelsVal(v: number, ch: typeof DEFAULT_LEVELS_CHANNEL): number {
  const denom = Math.max(1, ch.inWhite - ch.inBlack);
  let norm = Math.max(0, Math.min(1, (v - ch.inBlack) / denom));
  norm = Math.pow(norm, 1 / Math.max(0.1, ch.inMid));
  return clamp255(ch.outBlack + norm * (ch.outWhite - ch.outBlack));
}

export default function PhotoEditor({
  data,
  onChange,
  onUploadAsset,
  projectName,
  aiStatus,
  onExportLogged,
  exportModalOpen,
  onCloseExportModal,
  zoom,
  onZoomChange,
}: PhotoEditorProps) {
  const [tool, setTool] = useState<PhotoTool>("move");
  const [rightTab, setRightTab] = useState<"adjust" | "color" | "filters" | "layers" | "history" | "ai">("adjust");
  const [colorSubTab, setColorSubTab] = useState<"levels" | "curves" | "balance" | "hsl" | "creative">("curves");
  const [channelTab, setChannelTab] = useState<"rgb" | "r" | "g" | "b">("rgb");
  const [hslBand, setHslBand] = useState<HslBandKey>("master");
  const [activeLayerId, setActiveLayerId] = useState<string>(data.layers[0]?.id || "lyr_base");

  // Brush controls
  const [brushSize, setBrushSize] = useState(28);
  const [brushHardness, setBrushHardness] = useState(70);
  const [brushOpacity, setBrushOpacity] = useState(85);
  const [brushColor, setBrushColor] = useState("#FF5364");
  const [pickedColor, setPickedColor] = useState<string>("#0F172A");

  // Before / After split comparison
  const [compareSplit, setCompareSplit] = useState(false);
  const [splitPct, setSplitPct] = useState(50);

  // Selection box (in canvas coords)
  const [selectionRect, setSelectionRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [cloneSource, setCloneSource] = useState<{ x: number; y: number } | null>(null);
  const [historyStates, setHistoryStates] = useState<Array<{ id: string; label: string; time: string; snapshot: PhotoProjectData }>>([]);

  // Local AI Cutout controls
  const [bgMode, setBgMode] = useState<BgRemovalMode>(DEFAULT_BG_REMOVAL_OPTIONS.mode);
  const [bgSensitivity, setBgSensitivity] = useState(DEFAULT_BG_REMOVAL_OPTIONS.sensitivity);
  const [bgEdgeFeather, setBgEdgeFeather] = useState(DEFAULT_BG_REMOVAL_OPTIONS.edgeFeather);
  const [bgEdgeShift, setBgEdgeShift] = useState(DEFAULT_BG_REMOVAL_OPTIONS.edgeShift);
  const [bgDespill, setBgDespill] = useState(DEFAULT_BG_REMOVAL_OPTIONS.despill);
  const [bgRemoveHoles, setBgRemoveHoles] = useState(DEFAULT_BG_REMOVAL_OPTIONS.removeHoles);
  const [bgBusy, setBgBusy] = useState(false);

  // Export settings
  const [expFormat, setExpFormat] = useState<"png" | "jpg" | "webp">("png");
  const [expQuality, setExpQuality] = useState(92);

  // Live RGB Histogram
  const [histogram, setHistogram] = useState<{ r: number[]; g: number[]; b: number[] }>({
    r: new Array(64).fill(0),
    g: new Array(64).fill(0),
    b: new Array(64).fill(0),
  });

  // Canvas refs
  const displayCanvasRef = useRef<HTMLCanvasElement>(null);
  const originalCanvasRef = useRef<HTMLCanvasElement>(null);
  const retouchBufferRef = useRef<HTMLCanvasElement | null>(null);
  const sourceImgRef = useRef<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const harmonizeBgInputRef = useRef<HTMLInputElement>(null);
  const paintStateRef = useRef<any>(null);
  const [imgLoadedTick, setImgLoadedTick] = useState(0);

  const pushHistory = useCallback(
    (label: string, nextData: PhotoProjectData) => {
      setHistoryStates((prev) => [
        {
          id: uid("hist"),
          label,
          time: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
          snapshot: JSON.parse(JSON.stringify(nextData)),
        },
        ...prev,
      ].slice(0, 25));
    },
    []
  );

  // Load source image into hidden retouch buffer
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      sourceImgRef.current = img;
      const buf = document.createElement("canvas");
      const maxDim = 1280;
      const ratio = Math.min(1, maxDim / Math.max(img.naturalWidth || 1200, img.naturalHeight || 800));
      buf.width = Math.max(1, Math.round((img.naturalWidth || 1200) * ratio));
      buf.height = Math.max(1, Math.round((img.naturalHeight || 800) * ratio));
      const bctx = buf.getContext("2d")!;
      bctx.drawImage(img, 0, 0, buf.width, buf.height);
      retouchBufferRef.current = buf;
      setImgLoadedTick((t) => t + 1);
    };
    img.src = data.imageSrc;
  }, [data.imageSrc]);

  // REAL PIXEL PROCESSING PIPELINE
  const renderPipeline = useCallback(() => {
    const srcBuf = retouchBufferRef.current;
    const outCanvas = displayCanvasRef.current;
    const origCanvas = originalCanvasRef.current;
    if (!srcBuf || !outCanvas) return;

    const w = srcBuf.width;
    const h = srcBuf.height;
    if (outCanvas.width !== w || outCanvas.height !== h) {
      outCanvas.width = w;
      outCanvas.height = h;
    }
    if (origCanvas && (origCanvas.width !== w || origCanvas.height !== h)) {
      origCanvas.width = w;
      origCanvas.height = h;
    }

    // Draw untouched original for Before/After comparison
    if (origCanvas && sourceImgRef.current) {
      const octx = origCanvas.getContext("2d")!;
      octx.clearRect(0, 0, w, h);
      octx.drawImage(sourceImgRef.current, 0, 0, w, h);
    }

    const ctx = outCanvas.getContext("2d", { willReadFrequently: true })!;
    ctx.save();
    ctx.clearRect(0, 0, w, h);

    // Apply geometric transforms (rotation, straighten, flip)
    ctx.translate(w / 2, h / 2);
    const totalAngle = ((data.rotation || 0) + (data.straighten || 0)) * (Math.PI / 180);
    if (totalAngle !== 0) ctx.rotate(totalAngle);
    ctx.scale(data.flipH ? -1 : 1, data.flipV ? -1 : 1);
    ctx.translate(-w / 2, -h / 2);

    // Apply CSS pre-blur if Gaussian/Basic blur active for fast GPU smoothing
    const totalBlur = (data.basicEnabled ? data.basic.blur : 0) + (data.filters.gaussianBlur || 0) * 0.35;
    if (totalBlur > 0) {
      ctx.filter = `blur(${totalBlur.toFixed(1)}px)`;
    }
    ctx.drawImage(srcBuf, 0, 0, w, h);
    ctx.filter = "none";
    ctx.restore();

    const imgData = ctx.getImageData(0, 0, w, h);
    const px = imgData.data;

    // Build LUTs
    const c = data.color;
    const b = data.basic;
    const lutRgb = buildCurveLut(c.curves.rgb);
    const lutR = buildCurveLut(c.curves.r);
    const lutG = buildCurveLut(c.curves.g);
    const lutB = buildCurveLut(c.curves.b);

    const expMult = data.basicEnabled ? Math.pow(2, b.exposure / 55) : 1;
    const brightAdd = data.basicEnabled ? b.brightness * 2.1 : 0;
    const contrastF = data.basicEnabled
      ? (259 * ((b.contrast + b.clarity * 0.4 + b.dehaze * 0.5) * 2.1 + 255)) /
        (255 * (259 - (b.contrast + b.clarity * 0.4 + b.dehaze * 0.5) * 2.1))
      : 1;
    const gammaInv = data.basicEnabled ? 1 / Math.max(0.2, b.gamma || 1) : 1;
    const satFactor = data.basicEnabled ? 1 + b.saturation / 100 : 1;
    const vibFactor = data.basicEnabled ? b.vibrance / 100 : 0;
    const tempShift = data.basicEnabled ? b.temperature * 0.85 : 0;
    const tintShift = data.basicEnabled ? b.tint * 0.7 : 0;
    const photoRgb = hexToRgb(c.photoFilterColor || "#F59E0B");
    const pfDens = c.enabled ? (c.photoFilterDensity || 0) / 100 : 0;
    const gmLow = hexToRgb(c.gradientMapLow || "#0F172A");
    const gmHigh = hexToRgb(c.gradientMapHigh || "#FF5364");
    const masterHsl = c.hsl.master;

    const histR = new Array(64).fill(0);
    const histG = new Array(64).fill(0);
    const histB = new Array(64).fill(0);

    const cx = w / 2;
    const cy = h / 2;
    const maxDist = Math.hypot(cx, cy);
    const vigAmt = data.basicEnabled ? b.vignette / 100 : 0;
    const grainAmt = (data.basicEnabled ? b.grain : 0) + (data.filters.addNoise || 0);

    for (let i = 0; i < px.length; i += 4) {
      let r = px[i];
      let g = px[i + 1];
      let bl = px[i + 2];

      if (data.basicEnabled) {
        // Exposure + Brightness
        r = r * expMult + brightAdd;
        g = g * expMult + brightAdd;
        bl = bl * expMult + brightAdd;

        // Temperature & Tint
        r += tempShift;
        bl -= tempShift;
        g += tintShift;

        // Shadows / Highlights / Whites / Blacks
        const lum = (0.299 * r + 0.587 * g + 0.114 * bl) / 255;
        if (b.shadows !== 0 && lum < 0.5) {
          const wgt = (1 - lum * 2) * b.shadows * 1.1;
          r += wgt;
          g += wgt;
          bl += wgt;
        }
        if (b.highlights !== 0 && lum > 0.5) {
          const wgt = ((lum - 0.5) * 2) * b.highlights * 1.1;
          r += wgt;
          g += wgt;
          bl += wgt;
        }
        if (b.blacks !== 0 && lum < 0.25) {
          const wgt = (1 - lum * 4) * b.blacks * 0.9;
          r += wgt;
          g += wgt;
          bl += wgt;
        }
        if (b.whites !== 0 && lum > 0.75) {
          const wgt = ((lum - 0.75) * 4) * b.whites * 0.9;
          r += wgt;
          g += wgt;
          bl += wgt;
        }

        // Contrast + Clarity + Dehaze
        r = contrastF * (r - 128) + 128;
        g = contrastF * (g - 128) + 128;
        bl = contrastF * (bl - 128) + 128;

        // Gamma
        if (b.gamma !== 1) {
          r = 255 * Math.pow(clamp255(r) / 255, gammaInv);
          g = 255 * Math.pow(clamp255(g) / 255, gammaInv);
          bl = 255 * Math.pow(clamp255(bl) / 255, gammaInv);
        }

        // Saturation & Vibrance
        const gray = 0.299 * r + 0.587 * g + 0.114 * bl;
        const maxC = Math.max(r, g, bl);
        const minC = Math.min(r, g, bl);
        const curSat = maxC > 0 ? (maxC - minC) / maxC : 0;
        const totalSat = Math.max(0, satFactor + vibFactor * (1 - curSat));
        r = gray + (r - gray) * totalSat;
        g = gray + (g - gray) * totalSat;
        bl = gray + (bl - gray) * totalSat;
      }

      if (c.enabled) {
        // Channel Mixer
        r = (r * (c.channelMixer[0] ?? 100)) / 100;
        g = (g * (c.channelMixer[1] ?? 100)) / 100;
        bl = (bl * (c.channelMixer[2] ?? 100)) / 100;

        // Levels (RGB + per channel)
        r = applyLevelsVal(applyLevelsVal(clamp255(r), c.levels.rgb), c.levels.r);
        g = applyLevelsVal(applyLevelsVal(clamp255(g), c.levels.rgb), c.levels.g);
        bl = applyLevelsVal(applyLevelsVal(clamp255(bl), c.levels.rgb), c.levels.b);

        // Curves LUT
        r = lutR[lutRgb[clamp255(Math.round(r))]];
        g = lutG[lutRgb[clamp255(Math.round(g))]];
        bl = lutB[lutRgb[clamp255(Math.round(bl))]];

        // Color Balance (Shadows / Midtones / Highlights)
        const lumN = (0.299 * r + 0.587 * g + 0.114 * bl) / 255;
        const sW = Math.max(0, 1 - lumN * 2);
        const hW = Math.max(0, (lumN - 0.5) * 2);
        const mW = 1 - Math.abs(lumN - 0.5) * 2;
        const cb = c.colorBalance;
        r += (cb.shadows[0] * sW + cb.midtones[0] * mW + cb.highlights[0] * hW) * 0.7;
        g += (cb.shadows[1] * sW + cb.midtones[1] * mW + cb.highlights[1] * hW) * 0.7;
        bl += (cb.shadows[2] * sW + cb.midtones[2] * mW + cb.highlights[2] * hW) * 0.7;

        // Master HSL Saturation / Lightness quick shift
        if (masterHsl.s !== 0 || masterHsl.l !== 0) {
          const gr = 0.299 * r + 0.587 * g + 0.114 * bl;
          const sf = 1 + masterHsl.s / 100;
          r = gr + (r - gr) * sf + masterHsl.l * 1.4;
          g = gr + (g - gr) * sf + masterHsl.l * 1.4;
          bl = gr + (bl - gr) * sf + masterHsl.l * 1.4;
        }

        // Photo Filter
        if (pfDens > 0) {
          r = r * (1 - pfDens) + photoRgb.r * pfDens;
          g = g * (1 - pfDens) + photoRgb.g * pfDens;
          bl = bl * (1 - pfDens) + photoRgb.b * pfDens;
        }

        // Black & White Mixer
        if (c.bwEnabled) {
          const sumW = Math.max(1, c.bwMix[0] + c.bwMix[1] + c.bwMix[2]);
          const bw = (r * c.bwMix[0] + g * c.bwMix[1] + bl * c.bwMix[2]) / sumW;
          r = g = bl = bw;
        }

        // Gradient Map
        if (c.gradientMapEnabled) {
          const t = clamp255(0.299 * r + 0.587 * g + 0.114 * bl) / 255;
          r = gmLow.r + (gmHigh.r - gmLow.r) * t;
          g = gmLow.g + (gmHigh.g - gmLow.g) * t;
          bl = gmLow.b + (gmHigh.b - gmLow.b) * t;
        }

        // Posterize / Threshold / Invert
        if (c.posterize >= 2) {
          const step = 255 / (c.posterize - 1);
          r = Math.round(r / step) * step;
          g = Math.round(g / step) * step;
          bl = Math.round(bl / step) * step;
        }
        if (c.threshold > 0) {
          const v = 0.299 * r + 0.587 * g + 0.114 * bl >= c.threshold ? 255 : 0;
          r = g = bl = v;
        }
        if (c.invert) {
          r = 255 - r;
          g = 255 - g;
          bl = 255 - bl;
        }
      }

      // Vignette & Grain
      if (vigAmt !== 0 || grainAmt > 0) {
        const pIdx = i >> 2;
        if (vigAmt !== 0) {
          const x = pIdx % w;
          const y = (pIdx - x) / w;
          const d = Math.hypot(x - cx, y - cy) / maxDist;
          const vf = 1 - Math.pow(d, 2.2) * vigAmt * 0.9;
          r *= vf;
          g *= vf;
          bl *= vf;
        }
        if (grainAmt > 0) {
          const n = ((Math.sin(pIdx * 12.9898) * 43758.5453) % 1 - 0.5) * grainAmt * 1.1;
          r += n;
          g += n;
          bl += n;
        }
      }

      r = clamp255(r);
      g = clamp255(g);
      bl = clamp255(bl);
      px[i] = r;
      px[i + 1] = g;
      px[i + 2] = bl;

      // Sample histogram every 4th pixel for speed
      if ((i & 15) === 0) {
        histR[r >> 2]++;
        histG[g >> 2]++;
        histB[bl >> 2]++;
      }
    }

    // Optional Sharpen / Emboss / Find Edges fast 3x3 convolution pass
    const sharpAmt = (data.basicEnabled ? data.basic.sharpness : 0) + (data.filters.unsharpAmount || 0);
    if (sharpAmt > 4 || data.filters.emboss > 4 || data.filters.findEdges > 4) {
      const copy = new Uint8ClampedArray(px);
      const isEdge = data.filters.findEdges > 4;
      const isEmboss = data.filters.emboss > 4;
      const k = sharpAmt / 80;
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const idx = (y * w + x) * 4;
          for (let ch = 0; ch < 3; ch++) {
            const center = copy[idx + ch];
            if (isEdge) {
              const lap =
                8 * center -
                copy[idx - 4 + ch] -
                copy[idx + 4 + ch] -
                copy[idx - w * 4 + ch] -
                copy[idx + w * 4 + ch] -
                copy[idx - w * 4 - 4 + ch] -
                copy[idx - w * 4 + 4 + ch] -
                copy[idx + w * 4 - 4 + ch] -
                copy[idx + w * 4 + 4 + ch];
              px[idx + ch] = clamp255(lap * (data.filters.findEdges / 50));
            } else if (isEmboss) {
              const eVal =
                128 +
                (copy[idx - w * 4 - 4 + ch] * -2 + copy[idx + w * 4 + 4 + ch] * 2) * (data.filters.emboss / 65);
              px[idx + ch] = clamp255(eVal);
            } else {
              const avg =
                (copy[idx - 4 + ch] + copy[idx + 4 + ch] + copy[idx - w * 4 + ch] + copy[idx + w * 4 + ch]) / 4;
              px[idx + ch] = clamp255(center + (center - avg) * k);
            }
          }
        }
      }
    }

    if (data.relight?.enabled) {
      applyRelightToImageData(imgData, data.relight);
    }
    if (data.harmonize?.enabled) {
      applyHarmonizeToImageData(imgData, data.harmonize);
    }
    if (data.relight?.enabled || data.harmonize?.enabled) {
      histR.fill(0);
      histG.fill(0);
      histB.fill(0);
      for (let i = 0; i < px.length; i += 16) {
        if (px[i + 3] === 0) continue;
        histR[px[i] >> 2]++;
        histG[px[i + 1] >> 2]++;
        histB[px[i + 2] >> 2]++;
      }
    }

    ctx.putImageData(imgData, 0, 0);

    // Composite Additional Non-Base Layers with real Blend Modes
    for (const lyr of data.layers) {
      if (lyr.type === "base" || !lyr.visible) continue;
      ctx.save();
      ctx.globalAlpha = lyr.opacity ?? 1;
      ctx.globalCompositeOperation = lyr.blendMode || "source-over";
      if (lyr.type === "gradient") {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, lyr.gradientFrom || "#0F172A");
        g.addColorStop(1, lyr.gradientTo || "#FF5364");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      } else if (lyr.type === "text" && lyr.text) {
        ctx.font = `700 ${lyr.fontSize || 64}px "DM Sans", sans-serif`;
        ctx.fillStyle = lyr.color || "#FFFFFF";
        ctx.textAlign = "center";
        ctx.fillText(lyr.text, lyr.x ?? w / 2, lyr.y ?? h / 2);
      }
      ctx.restore();
    }

    // Apply Crop preview darken overlay if crop active
    if (data.crop) {
      ctx.save();
      ctx.strokeStyle = "#FF5364";
      ctx.lineWidth = 3;
      ctx.strokeRect(data.crop.x * w, data.crop.y * h, data.crop.w * w, data.crop.h * h);
      ctx.restore();
    }

    setHistogram({ r: histR, g: histG, b: histB });
  }, [data, imgLoadedTick]);

  useEffect(() => {
    const raf = requestAnimationFrame(renderPipeline);
    return () => cancelAnimationFrame(raf);
  }, [renderPipeline]);

  // Interactive Retouching Canvas Pointer Operations (Brush, Clone, Heal, Dodge/Burn, Liquify, Eyedropper, Selection)
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = displayCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.round(((e.clientX - rect.left) / rect.width) * canvas.width),
      y: Math.round(((e.clientY - rect.top) / rect.height) * canvas.height),
    };
  };

  const applyBrushAt = (x: number, y: number, prevX: number, prevY: number) => {
    const buf = retouchBufferRef.current;
    if (!buf) return;
    const bctx = buf.getContext("2d", { willReadFrequently: true })!;
    const r = Math.max(4, brushSize);
    const alpha = (brushOpacity / 100) * 0.65;

    if (tool === "brush") {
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
    } else if (tool === "eraser" && sourceImgRef.current) {
      // Restore original image pixels inside brush radius
      bctx.save();
      bctx.beginPath();
      bctx.arc(x, y, r / 2, 0, Math.PI * 2);
      bctx.clip();
      bctx.drawImage(sourceImgRef.current, 0, 0, buf.width, buf.height);
      bctx.restore();
    } else if (tool === "clone" && cloneSource) {
      const sx = cloneSource.x + (x - (paintStateRef.current?.startX ?? x));
      const sy = cloneSource.y + (y - (paintStateRef.current?.startY ?? y));
      bctx.save();
      bctx.globalAlpha = alpha;
      bctx.beginPath();
      bctx.arc(x, y, r / 2, 0, Math.PI * 2);
      bctx.clip();
      bctx.drawImage(buf, sx - r / 2, sy - r / 2, r, r, x - r / 2, y - r / 2, r, r);
      bctx.restore();
    } else if (tool === "heal" || tool === "blur") {
      const rx = Math.max(0, Math.round(x - r / 2));
      const ry = Math.max(0, Math.round(y - r / 2));
      const rw = Math.min(buf.width - rx, r);
      const rh = Math.min(buf.height - ry, r);
      if (rw > 4 && rh > 4) {
        const patch = bctx.getImageData(rx, ry, rw, rh);
        const p = patch.data;
        let ar = 0, ag = 0, ab = 0, cnt = 0;
        for (let i = 0; i < p.length; i += 4) {
          ar += p[i]; ag += p[i + 1]; ab += p[i + 2]; cnt++;
        }
        ar /= cnt; ag /= cnt; ab /= cnt;
        const blend = tool === "heal" ? 0.35 : 0.2;
        for (let i = 0; i < p.length; i += 4) {
          p[i] = p[i] * (1 - blend) + ar * blend;
          p[i + 1] = p[i + 1] * (1 - blend) + ag * blend;
          p[i + 2] = p[i + 2] * (1 - blend) + ab * blend;
        }
        bctx.putImageData(patch, rx, ry);
      }
    } else if (tool === "dodge" || tool === "burn" || tool === "sponge" || tool === "redeye") {
      const rx = Math.max(0, Math.round(x - r / 2));
      const ry = Math.max(0, Math.round(y - r / 2));
      const rw = Math.min(buf.width - rx, r);
      const rh = Math.min(buf.height - ry, r);
      if (rw > 2 && rh > 2) {
        const patch = bctx.getImageData(rx, ry, rw, rh);
        const p = patch.data;
        for (let i = 0; i < p.length; i += 4) {
          if (tool === "dodge") {
            p[i] = clamp255(p[i] + 14);
            p[i + 1] = clamp255(p[i + 1] + 14);
            p[i + 2] = clamp255(p[i + 2] + 14);
          } else if (tool === "burn") {
            p[i] = clamp255(p[i] - 14);
            p[i + 1] = clamp255(p[i + 1] - 14);
            p[i + 2] = clamp255(p[i + 2] - 14);
          } else if (tool === "sponge") {
            const gr = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
            p[i] = clamp255(gr + (p[i] - gr) * 1.18);
            p[i + 1] = clamp255(gr + (p[i + 1] - gr) * 1.18);
            p[i + 2] = clamp255(gr + (p[i + 2] - gr) * 1.18);
          } else if (tool === "redeye") {
            if (p[i] > p[i + 1] * 1.35 && p[i] > p[i + 2] * 1.35) {
              p[i] = Math.round((p[i + 1] + p[i + 2]) / 2);
            }
          }
        }
        bctx.putImageData(patch, rx, ry);
      }
    } else if (tool === "liquify") {
      // Push pixels in direction of stroke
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
    renderPipeline();
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);
    if (tool === "eyedropper" && displayCanvasRef.current) {
      const ctx = displayCanvasRef.current.getContext("2d", { willReadFrequently: true })!;
      const px = ctx.getImageData(pt.x, pt.y, 1, 1).data;
      const hex = rgbToHex(px[0], px[1], px[2]);
      setPickedColor(hex);
      setBrushColor(hex);
      return;
    }
    if (tool === "clone" && e.altKey) {
      setCloneSource(pt);
      return;
    }
    if (tool === "select-rect" || tool === "crop") {
      paintStateRef.current = { mode: tool, startX: pt.x, startY: pt.y };
      setSelectionRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
      return;
    }
    if (tool === "text") {
      const newLyr: PhotoLayer = {
        id: uid("lyr"),
        name: "Text Overlay",
        type: "text",
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: "source-over",
        text: "ASLISPACE STUDIO",
        fontSize: 64,
        color: "#FFFFFF",
        x: pt.x,
        y: pt.y,
      };
      onChange({ ...data, layers: [newLyr, ...data.layers] });
      setActiveLayerId(newLyr.id);
      setRightTab("layers");
      setTool("move");
      return;
    }
    if (tool === "gradient") {
      const newLyr: PhotoLayer = {
        id: uid("lyr"),
        name: "Gradient Overlay",
        type: "gradient",
        visible: true,
        locked: false,
        opacity: 0.35,
        blendMode: "overlay",
        gradientFrom: "#0F172A",
        gradientTo: "#FF5364",
      };
      onChange({ ...data, layers: [newLyr, ...data.layers] });
      setActiveLayerId(newLyr.id);
      setRightTab("layers");
      setTool("move");
      return;
    }
    if (["brush", "eraser", "clone", "heal", "blur", "sharpen", "dodge", "burn", "sponge", "liquify", "redeye"].includes(tool)) {
      paintStateRef.current = { mode: "paint", startX: pt.x, startY: pt.y, lastX: pt.x, lastY: pt.y };
      applyBrushAt(pt.x, pt.y, pt.x, pt.y);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = paintStateRef.current;
    if (!st) return;
    const pt = getCanvasPoint(e);
    if (st.mode === "paint") {
      applyBrushAt(pt.x, pt.y, st.lastX, st.lastY);
      st.lastX = pt.x;
      st.lastY = pt.y;
    } else if (st.mode === "select-rect" || st.mode === "crop") {
      setSelectionRect({
        x: Math.min(st.startX, pt.x),
        y: Math.min(st.startY, pt.y),
        w: Math.abs(pt.x - st.startX),
        h: Math.abs(pt.y - st.startY),
      });
    }
  };

  const handleCanvasPointerUp = () => {
    const st = paintStateRef.current;
    if (st?.mode === "crop" && selectionRect && displayCanvasRef.current && selectionRect.w > 20 && selectionRect.h > 20) {
      const cw = displayCanvasRef.current.width;
      const ch = displayCanvasRef.current.height;
      onChange({
        ...data,
        crop: {
          x: selectionRect.x / cw,
          y: selectionRect.y / ch,
          w: selectionRect.w / cw,
          h: selectionRect.h / ch,
        },
      });
    }
    paintStateRef.current = null;
  };

  const updateBasic = (key: keyof PhotoBasicAdjustments, val: number) => {
    const next = { ...data, basic: { ...data.basic, [key]: val } };
    onChange(next);
  };

  const handleApplyCrop = () => {
    if (!data.crop || !retouchBufferRef.current) return;
    const src = retouchBufferRef.current;
    const sx = Math.round(data.crop.x * src.width);
    const sy = Math.round(data.crop.y * src.height);
    const sw = Math.max(32, Math.round(data.crop.w * src.width));
    const sh = Math.max(32, Math.round(data.crop.h * src.height));
    const cropped = document.createElement("canvas");
    cropped.width = sw;
    cropped.height = sh;
    cropped.getContext("2d")!.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
    const url = cropped.toDataURL("image/png");
    const next = { ...data, imageSrc: url, imageWidth: sw, imageHeight: sh, crop: null };
    pushHistory("Crop Image", next);
    onChange(next);
    setSelectionRect(null);
  };

  const handleExportPhoto = async () => {
    const canvas = displayCanvasRef.current;
    if (!canvas) return;
    const mime = expFormat === "jpg" ? "image/jpeg" : expFormat === "webp" ? "image/webp" : "image/png";
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, mime, expQuality / 100));
    if (blob) {
      const base = (projectName || "asli-photo").replace(/[^a-z0-9_-]+/gi, "-").toLowerCase();
      triggerDownload(blob, `${base}.${expFormat}`);
      onExportLogged(expFormat.toUpperCase(), `${canvas.width}×${canvas.height}px`);
      onCloseExportModal();
    }
  };

  const activeCurvePoints = data.color.curves[channelTab];
  const activeLevelCh = data.color.levels[channelTab];

  const basicSliders: Array<{ key: keyof PhotoBasicAdjustments; label: string; min: number; max: number; step?: number; def: number }> = [
    { key: "exposure", label: "Exposure", min: -100, max: 100, def: 0 },
    { key: "brightness", label: "Brightness", min: -100, max: 100, def: 0 },
    { key: "contrast", label: "Contrast", min: -100, max: 100, def: 0 },
    { key: "highlights", label: "Highlights", min: -100, max: 100, def: 0 },
    { key: "shadows", label: "Shadows", min: -100, max: 100, def: 0 },
    { key: "whites", label: "Whites", min: -100, max: 100, def: 0 },
    { key: "blacks", label: "Blacks", min: -100, max: 100, def: 0 },
    { key: "saturation", label: "Saturation", min: -100, max: 100, def: 0 },
    { key: "vibrance", label: "Vibrance", min: -100, max: 100, def: 0 },
    { key: "temperature", label: "Temperature", min: -100, max: 100, def: 0 },
    { key: "tint", label: "Tint", min: -100, max: 100, def: 0 },
    { key: "gamma", label: "Gamma", min: 0.2, max: 3, step: 0.05, def: 1 },
    { key: "clarity", label: "Clarity", min: -100, max: 100, def: 0 },
    { key: "texture", label: "Texture", min: -100, max: 100, def: 0 },
    { key: "sharpness", label: "Sharpness", min: 0, max: 100, def: 0 },
    { key: "dehaze", label: "Dehaze", min: -100, max: 100, def: 0 },
    { key: "vignette", label: "Vignette", min: -100, max: 100, def: 0 },
    { key: "grain", label: "Grain", min: 0, max: 100, def: 0 },
    { key: "blur", label: "Blur", min: 0, max: 25, def: 0 },
  ];

  const leftTools: Array<{ id: PhotoTool; label: string; icon: any }> = [
    { id: "move", label: "Move", icon: MousePointer2 },
    { id: "select-rect", label: "Marquee Selection", icon: SquareDashed },
    { id: "lasso", label: "Lasso Selection", icon: Lasso },
    { id: "crop", label: "Crop & Straighten", icon: Crop },
    { id: "brush", label: "Brush", icon: Brush },
    { id: "eraser", label: "Eraser (Restore)", icon: Eraser },
    { id: "clone", label: "Clone Stamp (Alt+Click)", icon: Stamp },
    { id: "heal", label: "Spot Healing Brush", icon: Wand2 },
    { id: "blur", label: "Blur Brush", icon: Droplet },
    { id: "dodge", label: "Dodge (Lighten)", icon: Sun },
    { id: "burn", label: "Burn (Darken)", icon: Sun },
    { id: "sponge", label: "Sponge (Saturate)", icon: Sparkles },
    { id: "liquify", label: "Liquify Push", icon: Waves },
    { id: "redeye", label: "Red-Eye Removal", icon: Eye },
    { id: "gradient", label: "Gradient Overlay", icon: PaintBucket },
    { id: "eyedropper", label: "Eyedropper", icon: Pipette },
    { id: "text", label: "Text Layer", icon: Type },
    { id: "hand", label: "Hand Pan", icon: Hand },
    { id: "zoom", label: "Zoom", icon: ZoomIn },
  ];

  const histMax = useMemo(() => Math.max(1, ...histogram.r, ...histogram.g, ...histogram.b), [histogram]);

  return (
    <div className="flex h-full min-h-0 flex-1 overflow-hidden bg-[#F5F7FB] dark:bg-[#0D121D]">
      {/* 1. LEFT PHOTO RETOUCHING TOOL RAIL */}
      <div className="flex w-12 shrink-0 flex-col items-center gap-1 border-r border-slate-200 bg-white py-2 dark:border-slate-800 dark:bg-[#151C2C] overflow-y-auto">
        {leftTools.map((tItem) => {
          const Icon = tItem.icon;
          const active = tool === tItem.id;
          return (
            <button
              key={tItem.id}
              type="button"
              title={tItem.label}
              onClick={() => setTool(tItem.id)}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                active
                  ? "bg-[#0F172A] text-white dark:bg-[#FF5364]"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800"
              }`}
            >
              <Icon size={15} />
            </button>
          );
        })}
      </div>

      {/* 2. CENTRAL IMAGE WORKSPACE */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Contextual Tool Options Bar */}
        <div className="flex h-10 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 text-xs dark:border-slate-800 dark:bg-[#151C2C] overflow-x-auto">
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-[#0F172A] px-2.5 text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-[#FF5364] cursor-pointer"
            >
              <Upload size={12} />
              <span>Buka Foto</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                const up = await onUploadAsset(f);
                if (up?.url) {
                  const next = { ...data, imageSrc: up.url, crop: null };
                  pushHistory(`Buka ${up.name}`, next);
                  onChange(next);
                }
              }}
            />

            {/* Brush Controls */}
            {["brush", "eraser", "clone", "heal", "blur", "dodge", "burn", "sponge", "liquify", "redeye"].includes(tool) && (
              <div className="flex items-center gap-2.5 border-l border-slate-200 pl-3 dark:border-slate-700">
                <label className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">Size</span>
                  <input type="range" min={4} max={140} value={brushSize} onChange={(e) => setBrushSize(Number(e.target.value))} className="w-20 accent-[#FF5364]" />
                  <span className="w-7 font-mono text-[11px] tabular-nums">{brushSize}</span>
                </label>
                <label className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">Opacity</span>
                  <input type="range" min={10} max={100} value={brushOpacity} onChange={(e) => setBrushOpacity(Number(e.target.value))} className="w-16 accent-[#FF5364]" />
                  <span className="w-7 font-mono text-[11px] tabular-nums">{brushOpacity}%</span>
                </label>
                <label className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">Hardness</span>
                  <input type="range" min={0} max={100} value={brushHardness} onChange={(e) => setBrushHardness(Number(e.target.value))} className="w-16 accent-[#FF5364]" />
                </label>
                {tool === "brush" && (
                  <input type="color" value={brushColor} onChange={(e) => setBrushColor(e.target.value)} className="h-6 w-7 rounded border border-slate-300 cursor-pointer" />
                )}
                {tool === "clone" && (
                  <span className="text-[11px] text-[#FF5364] font-medium">
                    {cloneSource ? `Sumber: ${cloneSource.x},${cloneSource.y}` : "Alt+Klik kanvas untuk ambil sumber"}
                  </span>
                )}
              </div>
            )}

            {/* Transform / Crop Quick Controls */}
            <div className="flex items-center gap-1 border-l border-slate-200 pl-3 dark:border-slate-700">
              <button
                type="button"
                onClick={() => onChange({ ...data, rotation: (data.rotation - 90) % 360 })}
                className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                title="Putar -90°"
              >
                <RotateCcw size={12} />
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...data, rotation: (data.rotation + 90) % 360 })}
                className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                title="Putar +90°"
              >
                <RotateCw size={12} />
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...data, flipH: !data.flipH })}
                className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                title="Flip Horizontal"
              >
                <FlipHorizontal2 size={12} />
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...data, flipV: !data.flipV })}
                className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                title="Flip Vertical"
              >
                <FlipVertical2 size={12} />
              </button>
              {data.crop && (
                <button
                  type="button"
                  onClick={handleApplyCrop}
                  className="ml-1 h-7 rounded-md bg-[#FF5364] px-2.5 text-[11px] font-bold text-white cursor-pointer"
                >
                  Terapkan Crop
                </button>
              )}
              {selectionRect && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectionRect(null);
                    onChange({ ...data, crop: null });
                  }}
                  className="ml-1 h-7 rounded-md border border-slate-200 px-2 text-[11px] text-slate-600 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Hapus Seleksi
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-500">
              <span className="h-3.5 w-3.5 rounded border border-black/20" style={{ backgroundColor: pickedColor }} />
              {pickedColor}
            </span>
            <button
              type="button"
              onClick={() => setCompareSplit((v) => !v)}
              className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold cursor-pointer ${
                compareSplit
                  ? "border-[#FF5364] bg-[#FF5364] text-white"
                  : "border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              }`}
            >
              <Columns2 size={13} />
              <span>Before / After</span>
            </button>
          </div>
        </div>

        {/* Main Image Canvas Area */}
        <div className="relative flex flex-1 items-center justify-center overflow-auto p-6 bg-[#ECEFF5] dark:bg-[#0A0F1A]">
          <div
            className="relative shadow-2xl ring-1 ring-slate-300/80 dark:ring-slate-700"
            style={{ transform: `scale(${zoom})`, transformOrigin: "center" }}
          >
            {/* Processed Output Canvas */}
            <canvas
              ref={displayCanvasRef}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerLeave={handleCanvasPointerUp}
              className="block max-h-[72vh] max-w-[66vw] object-contain cursor-crosshair"
            />

            {/* Before/After Comparison Overlay */}
            <canvas
              ref={originalCanvasRef}
              className={`pointer-events-none absolute inset-0 h-full w-full object-contain ${compareSplit ? "block" : "hidden"}`}
              style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
            />
            {compareSplit && (
              <>
                <div
                  className="pointer-events-none absolute bottom-0 top-0 w-0.5 bg-[#FF5364]"
                  style={{ left: `${splitPct}%` }}
                />
                <div className="pointer-events-none absolute left-3 top-3 rounded bg-slate-900/80 px-2 py-0.5 text-[10px] font-bold text-white">
                  BEFORE
                </div>
                <div className="pointer-events-none absolute right-3 top-3 rounded bg-[#FF5364]/90 px-2 py-0.5 text-[10px] font-bold text-white">
                  AFTER
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={splitPct}
                  onChange={(e) => setSplitPct(Number(e.target.value))}
                  className="absolute bottom-3 left-1/2 w-56 -translate-x-1/2 accent-[#FF5364]"
                  aria-label="Before After Split"
                />
              </>
            )}

            {/* Selection Marquee */}
            {selectionRect && displayCanvasRef.current && (
              <div
                className="pointer-events-none absolute border-2 border-dashed border-[#FF5364] bg-[#FF5364]/10"
                style={{
                  left: `${(selectionRect.x / displayCanvasRef.current.width) * 100}%`,
                  top: `${(selectionRect.y / displayCanvasRef.current.height) * 100}%`,
                  width: `${(selectionRect.w / displayCanvasRef.current.width) * 100}%`,
                  height: `${(selectionRect.h / displayCanvasRef.current.height) * 100}%`,
                }}
              />
            )}
          </div>
        </div>

        {/* Bottom Image Information Bar */}
        <div className="flex h-9 shrink-0 items-center justify-between border-t border-slate-200 bg-white px-4 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-[#151C2C] dark:text-slate-400">
          <div className="flex items-center gap-4 font-mono tabular-nums">
            <span>
              Dimensi: {retouchBufferRef.current?.width || data.imageWidth} × {retouchBufferRef.current?.height || data.imageHeight} px
            </span>
            <span>Mode: RGB 8-bit · Non-Destructive</span>
            <span>Tool: {tool}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onZoomChange(Math.max(0.25, Number((zoom - 0.15).toFixed(2))))}
              className="rounded border border-slate-200 px-2 py-0.5 hover:bg-slate-100 dark:border-slate-700 cursor-pointer"
            >
              -
            </button>
            <span className="font-mono tabular-nums">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              onClick={() => onZoomChange(Math.min(3, Number((zoom + 0.15).toFixed(2))))}
              className="rounded border border-slate-200 px-2 py-0.5 hover:bg-slate-100 dark:border-slate-700 cursor-pointer"
            >
              +
            </button>
          </div>
        </div>
      </div>

      {/* 3. RIGHT PROFESSIONAL PHOTO INSPECTOR */}
      <aside className="flex w-80 shrink-0 flex-col border-l border-slate-200 bg-white dark:border-slate-800 dark:bg-[#151C2C]">
        <div className="grid grid-cols-6 border-b border-slate-200 p-1 gap-0.5 dark:border-slate-800">
          {[
            { id: "adjust", label: "Adjust", icon: Sliders },
            { id: "color", label: "Color", icon: Sun },
            { id: "filters", label: "Filter", icon: Waves },
            { id: "layers", label: "Layer", icon: Layers },
            { id: "history", label: "Hist", icon: History },
            { id: "ai", label: "AI", icon: Sparkles },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = rightTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRightTab(tab.id as any)}
                className={`flex flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] font-semibold cursor-pointer ${
                  active
                    ? "bg-[#0F172A] text-white dark:bg-[#FF5364]"
                    : "text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                }`}
              >
                <Icon size={12} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
          {/* LIVE RGB HISTOGRAM */}
          {(rightTab === "adjust" || rightTab === "color") && (
            <div className="rounded-xl border border-slate-200 bg-slate-950 p-2 dark:border-slate-800">
              <div className="mb-1 flex items-center justify-between text-[10px] font-semibold text-slate-400">
                <span>RGB HISTOGRAM</span>
                <span className="font-mono">LIVE</span>
              </div>
              <svg viewBox="0 0 256 64" className="h-14 w-full">
                {(["r", "g", "b"] as const).map((ch) => {
                  const col = ch === "r" ? "#FF5364" : ch === "g" ? "#22C55E" : "#3B82F6";
                  const pts = histogram[ch]
                    .map((val, idx) => `${idx * 4},${64 - Math.round((val / histMax) * 60)}`)
                    .join(" ");
                  return <polyline key={ch} points={`0,64 ${pts} 256,64`} fill={col} fillOpacity="0.28" stroke={col} strokeWidth="1" />;
                })}
              </svg>
            </div>
          )}

          {/* TAB 1: BASIC IMAGE ADJUSTMENTS (ALL 19 CONTROLS) */}
          {rightTab === "adjust" && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 font-bold text-slate-800 dark:text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={data.basicEnabled}
                    onChange={(e) => onChange({ ...data, basicEnabled: e.target.checked })}
                    className="accent-[#FF5364]"
                  />
                  <span>Basic Adjustments</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const next = { ...data, basic: { ...DEFAULT_PHOTO_BASIC }, straighten: 0 };
                    pushHistory("Reset Basic Adjustments", next);
                    onChange(next);
                  }}
                  className="text-[11px] font-semibold text-[#FF5364] hover:underline cursor-pointer"
                >
                  Reset Semua
                </button>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-slate-600 dark:text-slate-300">Straighten</span>
                  <span className="font-mono tabular-nums text-slate-500">{data.straighten || 0}°</span>
                </div>
                <input
                  type="range"
                  min={-45}
                  max={45}
                  value={data.straighten || 0}
                  onChange={(e) => onChange({ ...data, straighten: Number(e.target.value) })}
                  className="w-full accent-[#FF5364]"
                />
              </div>

              {basicSliders.map((s) => {
                const val = data.basic[s.key];
                const isModified = val !== s.def;
                return (
                  <div key={s.key} className="space-y-0.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => updateBasic(s.key, s.def)}
                        className={`font-medium cursor-pointer ${isModified ? "text-[#FF5364]" : "text-slate-600 dark:text-slate-300"}`}
                        title="Klik untuk reset nilai"
                      >
                        {s.label}
                      </button>
                      <input
                        type="number"
                        step={s.step || 1}
                        min={s.min}
                        max={s.max}
                        value={val}
                        onChange={(e) => updateBasic(s.key, Number(e.target.value) || 0)}
                        className="w-14 rounded border border-slate-200 bg-slate-50 px-1 py-0.5 text-right font-mono text-[11px] tabular-nums dark:border-slate-700 dark:bg-slate-900"
                      />
                    </div>
                    <input
                      type="range"
                      min={s.min}
                      max={s.max}
                      step={s.step || 1}
                      value={val}
                      onChange={(e) => updateBasic(s.key, Number(e.target.value))}
                      className="w-full accent-[#FF5364]"
                    />
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 2: PROFESSIONAL COLOR CORRECTION (LEVELS, CURVES, COLOR BALANCE, HSL, CREATIVE) */}
          {rightTab === "color" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 font-bold text-slate-800 dark:text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={data.color.enabled}
                    onChange={(e) => onChange({ ...data, color: { ...data.color, enabled: e.target.checked } })}
                    className="accent-[#FF5364]"
                  />
                  <span>Color Correction</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const next = { ...data, color: JSON.parse(JSON.stringify(DEFAULT_PHOTO_COLOR)) };
                    pushHistory("Reset Color Correction", next);
                    onChange(next);
                  }}
                  className="text-[11px] font-semibold text-[#FF5364] hover:underline cursor-pointer"
                >
                  Reset
                </button>
              </div>

              <div className="grid grid-cols-5 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                {(["curves", "levels", "balance", "hsl", "creative"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setColorSubTab(st)}
                    className={`rounded-md py-1 text-[10px] font-bold capitalize cursor-pointer ${
                      colorSubTab === st ? "bg-white text-slate-900 shadow-xs dark:bg-[#FF5364] dark:text-white" : "text-slate-500"
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              {colorSubTab === "curves" && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <AppSelect
                      value={channelTab}
                      onValueChange={(v) => setChannelTab(v as any)}
                      options={[
                        { value: "rgb", label: "RGB Master" },
                        { value: "r", label: "Red Channel" },
                        { value: "g", label: "Green Channel" },
                        { value: "b", label: "Blue Channel" },
                      ]}
                      className="h-8 flex-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...data,
                          color: {
                            ...data.color,
                            curves: { ...data.color.curves, [channelTab]: [{ x: 0, y: 0 }, { x: 255, y: 255 }] },
                          },
                        })
                      }
                      className="h-8 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold dark:border-slate-700 cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>

                  {/* Interactive Curve Graph */}
                  <div className="rounded-xl border border-slate-200 bg-slate-950 p-2 dark:border-slate-700">
                    <svg
                      viewBox="0 0 256 256"
                      className="h-44 w-full cursor-crosshair"
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const nx = Math.round(((e.clientX - rect.left) / rect.width) * 255);
                        const ny = Math.round(255 - ((e.clientY - rect.top) / rect.height) * 255);
                        const nextPts = [...activeCurvePoints, { x: nx, y: ny }].sort((a, b) => a.x - b.x);
                        onChange({
                          ...data,
                          color: { ...data.color, curves: { ...data.color.curves, [channelTab]: nextPts } },
                        });
                      }}
                    >
                      <line x1="0" y1="255" x2="255" y2="0" stroke="#334155" strokeDasharray="4 4" />
                      <line x1="64" y1="0" x2="64" y2="255" stroke="#1E293B" />
                      <line x1="128" y1="0" x2="128" y2="255" stroke="#1E293B" />
                      <line x1="192" y1="0" x2="192" y2="255" stroke="#1E293B" />
                      <line x1="0" y1="128" x2="255" y2="128" stroke="#1E293B" />
                      <polyline
                        fill="none"
                        stroke={channelTab === "r" ? "#FF5364" : channelTab === "g" ? "#22C55E" : channelTab === "b" ? "#3B82F6" : "#FFFFFF"}
                        strokeWidth="2.5"
                        points={Array.from(buildCurveLut(activeCurvePoints))
                          .filter((_, i) => i % 4 === 0)
                          .map((y, idx) => `${idx * 4},${255 - y}`)
                          .join(" ")}
                      />
                      {activeCurvePoints.map((pt, idx) => (
                        <circle
                          key={idx}
                          cx={pt.x}
                          cy={255 - pt.y}
                          r={6}
                          fill="#FF5364"
                          stroke="#FFFFFF"
                          strokeWidth={2}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            if (activeCurvePoints.length <= 2) return;
                            const filtered = activeCurvePoints.filter((_, i) => i !== idx);
                            onChange({
                              ...data,
                              color: { ...data.color, curves: { ...data.color.curves, [channelTab]: filtered } },
                            });
                          }}
                        />
                      ))}
                    </svg>
                    <p className="mt-1 text-[10px] text-slate-400">
                      Klik grafik untuk tambah titik kurva · Klik ganda titik untuk hapus.
                    </p>
                  </div>
                </div>
              )}

              {colorSubTab === "levels" && (
                <div className="space-y-2.5">
                  <AppSelect
                    value={channelTab}
                    onValueChange={(v) => setChannelTab(v as any)}
                    options={[
                      { value: "rgb", label: "RGB Master" },
                      { value: "r", label: "Red" },
                      { value: "g", label: "Green" },
                      { value: "b", label: "Blue" },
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
                      <div className="flex justify-between text-[11px] text-slate-500">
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
                          onChange({
                            ...data,
                            color: {
                              ...data.color,
                              levels: {
                                ...data.color.levels,
                                [channelTab]: { ...activeLevelCh, [f.k]: Number(e.target.value) },
                              },
                            },
                          })
                        }
                        className="w-full accent-[#FF5364]"
                      />
                    </div>
                  ))}
                </div>
              )}

              {colorSubTab === "balance" && (
                <div className="space-y-3">
                  {(["shadows", "midtones", "highlights"] as const).map((zone) => (
                    <div key={zone} className="space-y-1.5 rounded-xl border border-slate-200 p-2.5 dark:border-slate-800">
                      <p className="text-[11px] font-bold uppercase text-slate-500">{zone}</p>
                      {["Cyan ↔ Red", "Magenta ↔ Green", "Yellow ↔ Blue"].map((lbl, idx) => (
                        <div key={lbl} className="space-y-0.5">
                          <div className="flex justify-between text-[10px] text-slate-500">
                            <span>{lbl}</span>
                            <span className="font-mono">{data.color.colorBalance[zone][idx]}</span>
                          </div>
                          <input
                            type="range"
                            min={-100}
                            max={100}
                            value={data.color.colorBalance[zone][idx]}
                            onChange={(e) => {
                              const arr = [...data.color.colorBalance[zone]] as [number, number, number];
                              arr[idx] = Number(e.target.value);
                              onChange({
                                ...data,
                                color: { ...data.color, colorBalance: { ...data.color.colorBalance, [zone]: arr } },
                              });
                            }}
                            className="w-full accent-[#FF5364]"
                          />
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}

              {colorSubTab === "hsl" && (
                <div className="space-y-2.5">
                  <AppSelect
                    value={hslBand}
                    onValueChange={(v) => setHslBand(v as HslBandKey)}
                    options={HSL_BANDS.map((b) => ({ value: b.value, label: b.label }))}
                    className="h-8 w-full text-xs"
                  />
                  {(["h", "s", "l"] as const).map((prop) => (
                    <div key={prop} className="space-y-0.5">
                      <div className="flex justify-between text-[11px] text-slate-500">
                        <span>{prop === "h" ? "Hue" : prop === "s" ? "Saturation" : "Lightness"}</span>
                        <span className="font-mono">{data.color.hsl[hslBand][prop]}</span>
                      </div>
                      <input
                        type="range"
                        min={prop === "h" ? -180 : -100}
                        max={prop === "h" ? 180 : 100}
                        value={data.color.hsl[hslBand][prop]}
                        onChange={(e) =>
                          onChange({
                            ...data,
                            color: {
                              ...data.color,
                              hsl: {
                                ...data.color.hsl,
                                [hslBand]: { ...data.color.hsl[hslBand], [prop]: Number(e.target.value) },
                              },
                            },
                          })
                        }
                        className="w-full accent-[#FF5364]"
                      />
                    </div>
                  ))}
                </div>
              )}

              {colorSubTab === "creative" && (
                <div className="space-y-3">
                  <label className="flex items-center justify-between rounded-lg border border-slate-200 px-2.5 py-2 dark:border-slate-700 cursor-pointer">
                    <span className="font-semibold">Black &amp; White Mixer</span>
                    <input
                      type="checkbox"
                      checked={data.color.bwEnabled}
                      onChange={(e) => onChange({ ...data, color: { ...data.color, bwEnabled: e.target.checked } })}
                      className="accent-[#FF5364]"
                    />
                  </label>
                  <label className="flex items-center justify-between rounded-lg border border-slate-200 px-2.5 py-2 dark:border-slate-700 cursor-pointer">
                    <span className="font-semibold">Gradient Map</span>
                    <input
                      type="checkbox"
                      checked={data.color.gradientMapEnabled}
                      onChange={(e) =>
                        onChange({ ...data, color: { ...data.color, gradientMapEnabled: e.target.checked } })
                      }
                      className="accent-[#FF5364]"
                    />
                  </label>
                  {data.color.gradientMapEnabled && (
                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex items-center gap-1.5 rounded border border-slate-200 p-1.5 dark:border-slate-700">
                        <input
                          type="color"
                          value={data.color.gradientMapLow}
                          onChange={(e) => onChange({ ...data, color: { ...data.color, gradientMapLow: e.target.value } })}
                          className="h-5 w-6"
                        />
                        <span className="text-[10px]">Shadow</span>
                      </label>
                      <label className="flex items-center gap-1.5 rounded border border-slate-200 p-1.5 dark:border-slate-700">
                        <input
                          type="color"
                          value={data.color.gradientMapHigh}
                          onChange={(e) => onChange({ ...data, color: { ...data.color, gradientMapHigh: e.target.value } })}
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
                      checked={data.color.invert}
                      onChange={(e) => onChange({ ...data, color: { ...data.color, invert: e.target.checked } })}
                      className="accent-[#FF5364]"
                    />
                  </label>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span>Photo Filter Density</span>
                      <span className="font-mono">{data.color.photoFilterDensity}%</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={data.color.photoFilterColor}
                        onChange={(e) => onChange({ ...data, color: { ...data.color, photoFilterColor: e.target.value } })}
                        className="h-6 w-7 rounded border border-slate-200"
                      />
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={data.color.photoFilterDensity}
                        onChange={(e) =>
                          onChange({ ...data, color: { ...data.color, photoFilterDensity: Number(e.target.value) } })
                        }
                        className="flex-1 accent-[#FF5364]"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span>Posterize Levels</span>
                      <span className="font-mono">{data.color.posterize === 0 ? "Off" : data.color.posterize}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={16}
                      value={data.color.posterize}
                      onChange={(e) => onChange({ ...data, color: { ...data.color, posterize: Number(e.target.value) } })}
                      className="w-full accent-[#FF5364]"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span>Threshold</span>
                      <span className="font-mono">{data.color.threshold === 0 ? "Off" : data.color.threshold}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={250}
                      value={data.color.threshold}
                      onChange={(e) => onChange({ ...data, color: { ...data.color, threshold: Number(e.target.value) } })}
                      className="w-full accent-[#FF5364]"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: CATEGORIZED FILTERS & EFFECTS */}
          {rightTab === "filters" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 dark:text-white">Filters &amp; Kernel FX</span>
                <button
                  type="button"
                  onClick={() => onChange({ ...data, filters: { ...DEFAULT_PHOTO_FILTERS } })}
                  className="text-[11px] font-semibold text-[#FF5364] hover:underline cursor-pointer"
                >
                  Reset Filter
                </button>
              </div>
              {[
                { k: "gaussianBlur", label: "Blur · Gaussian Blur", max: 40 },
                { k: "unsharpAmount", label: "Sharpen · Unsharp Mask", max: 100 },
                { k: "addNoise", label: "Noise · Film Grain / Add Noise", max: 100 },
                { k: "emboss", label: "Stylize · Emboss Relief", max: 100 },
                { k: "findEdges", label: "Stylize · Find Edges", max: 100 },
              ].map((flt) => (
                <div key={flt.k} className="space-y-0.5">
                  <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300">
                    <span>{flt.label}</span>
                    <span className="font-mono tabular-nums">{(data.filters as any)[flt.k]}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={flt.max}
                    value={(data.filters as any)[flt.k]}
                    onChange={(e) =>
                      onChange({ ...data, filters: { ...data.filters, [flt.k]: Number(e.target.value) } })
                    }
                    className="w-full accent-[#FF5364]"
                  />
                </div>
              ))}
            </div>
          )}

          {/* TAB 4: LAYERS & BLEND MODES */}
          {rightTab === "layers" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 dark:text-white">Layers &amp; Blend Modes</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const lyr: PhotoLayer = {
                        id: uid("lyr"),
                        name: "Gradient Tone",
                        type: "gradient",
                        visible: true,
                        locked: false,
                        opacity: 0.35,
                        blendMode: "overlay",
                        gradientFrom: "#0F172A",
                        gradientTo: "#FF5364",
                      };
                      onChange({ ...data, layers: [lyr, ...data.layers] });
                      setActiveLayerId(lyr.id);
                    }}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-[11px] font-semibold hover:border-[#FF5364] dark:border-slate-700 cursor-pointer"
                  >
                    <Plus size={12} /> Gradasi
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const lyr: PhotoLayer = {
                        id: uid("lyr"),
                        name: "Watermark Teks",
                        type: "text",
                        visible: true,
                        locked: false,
                        opacity: 0.9,
                        blendMode: "source-over",
                        text: "ASLISPACE",
                        fontSize: 64,
                        color: "#FFFFFF",
                      };
                      onChange({ ...data, layers: [lyr, ...data.layers] });
                      setActiveLayerId(lyr.id);
                    }}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-[11px] font-semibold hover:border-[#FF5364] dark:border-slate-700 cursor-pointer"
                  >
                    <Plus size={12} /> Teks
                  </button>
                </div>
              </div>

              {data.layers.map((lyr) => {
                const isSel = lyr.id === activeLayerId;
                return (
                  <div
                    key={lyr.id}
                    onClick={() => setActiveLayerId(lyr.id)}
                    className={`rounded-xl border p-2.5 space-y-2 cursor-pointer ${
                      isSel
                        ? "border-[#FF5364] bg-[#FF5364]/5"
                        : "border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold text-slate-800 dark:text-slate-100">{lyr.name}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onChange({
                              ...data,
                              layers: data.layers.map((x) => (x.id === lyr.id ? { ...x, visible: !x.visible } : x)),
                            });
                          }}
                          className="text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          {lyr.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onChange({
                              ...data,
                              layers: data.layers.map((x) => (x.id === lyr.id ? { ...x, locked: !x.locked } : x)),
                            });
                          }}
                          className="text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          {lyr.locked ? <Lock size={13} /> : <Unlock size={13} />}
                        </button>
                        {lyr.type !== "base" && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onChange({ ...data, layers: data.layers.filter((x) => x.id !== lyr.id) });
                            }}
                            className="text-rose-500 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>

                    {isSel && lyr.type !== "base" && (
                      <div className="space-y-2 pt-1 border-t border-slate-200/70 dark:border-slate-700">
                        <AppSelect
                          value={lyr.blendMode}
                          onValueChange={(v) =>
                            onChange({
                              ...data,
                              layers: data.layers.map((x) =>
                                x.id === lyr.id ? { ...x, blendMode: v as BlendModeId } : x
                              ),
                            })
                          }
                          options={BLEND_MODES}
                          className="h-7 w-full text-[11px]"
                        />
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-slate-500">Opacity</span>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={Math.round((lyr.opacity ?? 1) * 100)}
                            onChange={(e) =>
                              onChange({
                                ...data,
                                layers: data.layers.map((x) =>
                                  x.id === lyr.id ? { ...x, opacity: Number(e.target.value) / 100 } : x
                                ),
                              })
                            }
                            className="flex-1 accent-[#FF5364]"
                          />
                          <span className="font-mono text-[10px]">{Math.round((lyr.opacity ?? 1) * 100)}%</span>
                        </div>
                        {lyr.type === "text" && (
                          <input
                            value={lyr.text || ""}
                            onChange={(e) =>
                              onChange({
                                ...data,
                                layers: data.layers.map((x) => (x.id === lyr.id ? { ...x, text: e.target.value } : x)),
                              })
                            }
                            className="h-7 w-full rounded border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                          />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 5: NAMED HISTORY STATES */}
          {rightTab === "history" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 dark:text-white">Riwayat Retouching</span>
                <button
                  type="button"
                  onClick={() => pushHistory("Snapshot Manual", data)}
                  className="text-[11px] font-semibold text-[#FF5364] hover:underline cursor-pointer"
                >
                  + Simpan Snapshot
                </button>
              </div>
              {historyStates.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-[11px] text-slate-400 dark:border-slate-700">
                  Belum ada snapshot riwayat. Klik &ldquo;+ Simpan Snapshot&rdquo; untuk menandai titik retouching.
                </p>
              ) : (
                historyStates.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onChange(JSON.parse(JSON.stringify(st.snapshot)))}
                    className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-2.5 py-2 text-left hover:border-[#FF5364] dark:border-slate-800 cursor-pointer"
                  >
                    <span className="font-medium text-slate-700 dark:text-slate-200">{st.label}</span>
                    <span className="font-mono text-[10px] text-slate-400">{st.time}</span>
                  </button>
                ))
              )}
            </div>
          )}

          {/* TAB 6: LOCAL AI CUTOUT PRO, HARMONIZE & 3D RELIGHT */}
          {rightTab === "ai" && (
            <div className="space-y-3">
              {/* 1. 10x Smart Cutout Pro */}
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-white">
                    <Scissors size={13} className="text-[#FF5364]" /> Smart Cutout Pro (10x)
                  </span>
                  <span className="rounded bg-[#FF5364]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#FF5364]">
                    Local Alpha Matting
                  </span>
                </div>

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
                      className={`h-7 rounded-lg border text-[10px] font-semibold cursor-pointer ${
                        bgMode === m.id
                          ? "border-[#FF5364] bg-[#FF5364] text-white"
                          : "border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>Sensitivitas Cutout</span>
                    <span className="font-mono tabular-nums">{bgSensitivity}</span>
                  </div>
                  <input
                    type="range"
                    min={14}
                    max={74}
                    value={bgSensitivity}
                    onChange={(e) => setBgSensitivity(Number(e.target.value))}
                    className="w-full accent-[#FF5364]"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2 text-[10px] text-slate-500">
                  <div>
                    <span>Feather {bgEdgeFeather}px</span>
                    <input
                      type="range"
                      min={0}
                      max={8}
                      step={0.5}
                      value={bgEdgeFeather}
                      onChange={(e) => setBgEdgeFeather(Number(e.target.value))}
                      className="w-full accent-[#FF5364]"
                    />
                  </div>
                  <div>
                    <span>Choke {bgEdgeShift}px</span>
                    <input
                      type="range"
                      min={-5}
                      max={5}
                      value={bgEdgeShift}
                      onChange={(e) => setBgEdgeShift(Number(e.target.value))}
                      className="w-full accent-[#FF5364]"
                    />
                  </div>
                  <div>
                    <span>Despill {bgDespill}%</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={bgDespill}
                      onChange={(e) => setBgDespill(Number(e.target.value))}
                      className="w-full accent-[#FF5364]"
                    />
                  </div>
                </div>

                <label className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                  <span>Hapus Lubang Dalam</span>
                  <input
                    type="checkbox"
                    checked={bgRemoveHoles}
                    onChange={(e) => setBgRemoveHoles(e.target.checked)}
                    className="accent-[#FF5364]"
                  />
                </label>

                <button
                  type="button"
                  disabled={bgBusy || !retouchBufferRef.current}
                  onClick={async () => {
                    const src = sourceImgRef.current || retouchBufferRef.current;
                    if (!src) return;
                    setBgBusy(true);
                    try {
                      await new Promise((r) => setTimeout(r, 18));
                      const res = advancedRemoveBackgroundCanvas(src, {
                        mode: bgMode,
                        sensitivity: bgSensitivity,
                        edgeFeather: bgEdgeFeather,
                        edgeShift: bgEdgeShift,
                        despill: bgDespill,
                        removeHoles: bgRemoveHoles,
                      });
                      const next = { ...data, imageSrc: res.dataUrl, imageWidth: res.width, imageHeight: res.height };
                      pushHistory("Hapus Background (10x)", next);
                      onChange(next);
                    } finally {
                      setBgBusy(false);
                    }
                  }}
                  className="flex h-8 w-full items-center justify-center gap-1.5 rounded-full bg-[#FF5364] text-[11px] font-semibold text-white hover:bg-[#F04456] disabled:opacity-40 cursor-pointer"
                >
                  {bgBusy ? <Loader2 size={13} className="animate-spin" /> : <Scissors size={13} />}
                  <span>{bgBusy ? "Memproses Alpha Matting..." : "Hapus Background (Local Pro)"}</span>
                </button>
              </div>

              {/* 2. Adobe-style Harmonize Scene */}
              {(() => {
                const harm: PhotoHarmonizeSettings = {
                  ...DEFAULT_PHOTO_HARMONIZE,
                  ...(data.harmonize || {}),
                };
                const updateHarm = (patch: Partial<PhotoHarmonizeSettings>) =>
                  onChange({ ...data, harmonize: { ...harm, ...patch } });
                return (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-white">
                        <Layers2 size={13} className="text-[#FF5364]" /> Harmonize (Adobe-Style)
                      </span>
                      <input
                        type="checkbox"
                        checked={harm.enabled}
                        onChange={(e) => updateHarm({ enabled: e.target.checked })}
                        className="accent-[#FF5364] cursor-pointer"
                      />
                    </div>

                    <input
                      ref={harmonizeBgInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (!f) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          const img = new Image();
                          img.onload = () => {
                            const c = document.createElement("canvas");
                            c.width = 160;
                            c.height = 160;
                            c.getContext("2d")!.drawImage(img, 0, 0, 160, 160);
                            const profile = analyzeBackdropCanvas(c, undefined, f.name);
                            const next = { ...data, harmonize: { ...harm, enabled: true, backdropProfile: profile } };
                            pushHistory(`Harmonize ${f.name}`, next);
                            onChange(next);
                          };
                          img.src = String(reader.result || "");
                        };
                        reader.readAsDataURL(f);
                      }}
                    />

                    <button
                      type="button"
                      onClick={() => harmonizeBgInputRef.current?.click()}
                      className="flex h-8 w-full items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white text-[11px] font-semibold text-slate-800 hover:border-[#FF5364] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 cursor-pointer"
                    >
                      <Upload size={12} className="text-[#FF5364]" />
                      <span>Sample Foto Background Target</span>
                    </button>

                    <div className="grid grid-cols-5 gap-1">
                      {HARMONIZE_SCENE_PRESETS.map((sc) => (
                        <button
                          key={sc.id}
                          type="button"
                          onClick={() => updateHarm({ enabled: true, backdropProfile: sc.profile })}
                          className={`flex flex-col items-center gap-1 rounded-lg border p-1 cursor-pointer ${
                            harm.backdropProfile?.label === sc.profile.label
                              ? "border-[#FF5364] bg-[#FF5364]/10"
                              : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
                          }`}
                          title={sc.label}
                        >
                          <span
                            className="h-3.5 w-full rounded"
                            style={{ background: `linear-gradient(135deg, ${sc.swatchA}, ${sc.swatchB})` }}
                          />
                          <span className="w-full truncate text-[9px] font-medium">{sc.label.split(" ")[0]}</span>
                        </button>
                      ))}
                    </div>

                    {harm.enabled && (
                      <div className="space-y-1.5 pt-1 text-[11px]">
                        {[
                          { k: "strength", label: "Blend" },
                          { k: "colorMatch", label: "Warna & Suhu" },
                          { k: "toneMatch", label: "Tone & Shadow" },
                          { k: "lightWrap", label: "Edge Light-Wrap" },
                        ].map((ctrl) => (
                          <div key={ctrl.k}>
                            <div className="flex justify-between text-slate-500">
                              <span>{ctrl.label}</span>
                              <span className="font-mono">{(harm as any)[ctrl.k]}%</span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={(harm as any)[ctrl.k]}
                              onChange={(e) => updateHarm({ [ctrl.k]: Number(e.target.value) })}
                              className="w-full accent-[#FF5364]"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* 3. Interactive 3D Relight */}
              {(() => {
                const rel: PhotoRelightSettings = {
                  ...DEFAULT_PHOTO_RELIGHT,
                  ...(data.relight || {}),
                };
                const updateRel = (patch: Partial<PhotoRelightSettings>) =>
                  onChange({ ...data, relight: { ...rel, ...patch } });
                return (
                  <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-white">
                        <Lightbulb size={13} className="text-[#FF5364]" /> 3D Studio Relight
                      </span>
                      <input
                        type="checkbox"
                        checked={rel.enabled}
                        onChange={(e) => updateRel({ enabled: e.target.checked })}
                        className="accent-[#FF5364] cursor-pointer"
                      />
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {RELIGHT_PRESETS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => updateRel({ enabled: true, ...p.settings })}
                          className={`rounded-lg border px-2 py-1 text-[10px] font-semibold cursor-pointer ${
                            rel.enabled && rel.preset === p.id
                              ? "border-[#FF5364] bg-[#FF5364] text-white"
                              : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>

                    <RelightStagePad
                      lightX={rel.lightX}
                      lightY={rel.lightY}
                      keyColor={rel.keyColor}
                      keyIntensity={rel.keyIntensity}
                      rimEnabled={rel.rimEnabled}
                      rimAngle={rel.rimAngle}
                      rimColor={rel.rimColor}
                      onChangeLightPos={(x, y) => updateRel({ enabled: true, preset: "custom", lightX: x, lightY: y })}
                    />

                    <div className="space-y-1.5 text-[11px]">
                      {[
                        { k: "keyIntensity", label: "Intensitas Key Light", min: 0, max: 150 },
                        { k: "softness", label: "Softness", min: 15, max: 100 },
                        { k: "ambient", label: "Ambient Shadow", min: -70, max: 70 },
                        { k: "relief", label: "Relief 3D", min: 0, max: 100 },
                        { k: "rimIntensity", label: "Rim Light", min: 0, max: 120 },
                      ].map((ctrl) => (
                        <div key={ctrl.k}>
                          <div className="flex justify-between text-slate-500">
                            <span>{ctrl.label}</span>
                            <span className="font-mono">{(rel as any)[ctrl.k]}</span>
                          </div>
                          <input
                            type="range"
                            min={ctrl.min}
                            max={ctrl.max}
                            value={(rel as any)[ctrl.k]}
                            onChange={(e) => updateRel({ enabled: true, [ctrl.k]: Number(e.target.value) })}
                            className="w-full accent-[#FF5364]"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {!aiStatus.configured && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-[10px] text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                  <div className="flex items-start gap-1.5">
                    <AlertCircle size={13} className="mt-0.5 shrink-0" />
                    <span>
                      Background Removal 10x, Harmonize, dan 3D Relight berjalan 100% lokal di browser. Fitur Cloud Generatif opsional memerlukan integrasi API.
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* EXPORT PHOTO MODAL */}
      {exportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-[#151C2C]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Ekspor Photo Editor</h3>
              <button type="button" onClick={onCloseExportModal} className="text-xs text-slate-400 cursor-pointer">
                Tutup
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-slate-600 dark:text-slate-300">Format Gambar</label>
                <AppSelect
                  value={expFormat}
                  onValueChange={(v) => setExpFormat(v as any)}
                  options={[
                    { value: "png", label: "PNG (Lossless)" },
                    { value: "jpg", label: "JPG (Kompresi Optimal)" },
                    { value: "webp", label: "WebP (Web Modern)" },
                  ]}
                  className="h-9 w-full text-xs"
                />
              </div>
              {expFormat !== "png" && (
                <div className="space-y-1">
                  <div className="flex justify-between text-slate-500">
                    <span>Kualitas</span>
                    <span className="font-mono">{expQuality}%</span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={100}
                    value={expQuality}
                    onChange={(e) => setExpQuality(Number(e.target.value))}
                    className="w-full accent-[#FF5364]"
                  />
                </div>
              )}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={onCloseExportModal} className="h-9 rounded-lg border border-slate-200 px-4 text-xs font-semibold dark:border-slate-700 cursor-pointer">
                Batal
              </button>
              <button type="button" onClick={handleExportPhoto} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#FF5364] px-4 text-xs font-bold text-white hover:bg-[#F04456] cursor-pointer">
                <Download size={14} /> Unduh Foto
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
