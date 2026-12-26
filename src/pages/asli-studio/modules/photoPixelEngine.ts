import {
  DEFAULT_LEVELS_CHANNEL,
  DEFAULT_PHOTO_BASIC,
  DEFAULT_PHOTO_COLOR,
  DEFAULT_PHOTO_FILTERS,
  hexToRgb,
  type BlendModeId,
  type CurvePoint,
  type GraphicNode,
  type HslBandKey,
  type PhotoBasicAdjustments,
  type PhotoColorCorrection,
  type PhotoFilterSettings,
} from "../studioTypes";

export const BLEND_MODES: Array<{ value: BlendModeId; label: string }> = [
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

export const HSL_BANDS: Array<{ value: HslBandKey; label: string; hueCenter: number }> = [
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

export const AI_TOOL_ITEMS = [
  { id: "bg_remove", name: "Background Removal", desc: "Pemisahan objek otomatis presisi rambut" },
  { id: "obj_remove", name: "Object Removal", desc: "Hapus objek mengganggu dengan content-aware" },
  { id: "gen_fill", name: "Generative Fill", desc: "Tambahkan elemen baru pada area terseleksi" },
  { id: "img_expand", name: "Image Expansion", desc: "Perluas kanvas foto secara natural" },
  { id: "sky_replace", name: "Sky Replacement", desc: "Ganti langit otomatis dengan pencahayaan serasi" },
  { id: "portrait", name: "Portrait Retouching", desc: "Perhalus kulit & pencahayaan potret natural" },
  { id: "upscale", name: "Super Resolution Upscale", desc: "Tingkatkan resolusi 2x–4x tanpa blur" },
  { id: "relight", name: "AI Relighting & Auto-Enhance", desc: "Keseimbangan cahaya & warna berbasis model AI" },
];

export function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

export function buildCurveLut(points: CurvePoint[]): Uint8Array {
  const sorted = [...(points && points.length >= 2 ? points : [{ x: 0, y: 0 }, { x: 255, y: 255 }])].sort(
    (a, b) => a.x - b.x
  );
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
        const smooth = (1 - Math.cos(t * Math.PI)) / 2;
        lut[x] = clamp255(Math.round(p0.y + (p1.y - p0.y) * smooth));
        break;
      }
    }
  }
  return lut;
}

export function applyLevelsVal(v: number, ch: typeof DEFAULT_LEVELS_CHANNEL): number {
  const denom = Math.max(1, ch.inWhite - ch.inBlack);
  let norm = Math.max(0, Math.min(1, (v - ch.inBlack) / denom));
  norm = Math.pow(norm, 1 / Math.max(0.1, ch.inMid));
  return clamp255(ch.outBlack + norm * (ch.outWhite - ch.outBlack));
}

export function hasPhotoAdjustments(node: Partial<GraphicNode>): boolean {
  if ((node.straighten || 0) !== 0) return true;
  if (node.basicEnabled !== false && node.basic) {
    const b = node.basic;
    for (const k of Object.keys(DEFAULT_PHOTO_BASIC) as Array<keyof PhotoBasicAdjustments>) {
      if ((b[k] ?? DEFAULT_PHOTO_BASIC[k]) !== DEFAULT_PHOTO_BASIC[k]) return true;
    }
  }
  if (node.color && node.color.enabled) {
    const c = node.color;
    if (c.bwEnabled || c.gradientMapEnabled || c.invert || c.posterize >= 2 || c.threshold > 0 || c.photoFilterDensity > 0) {
      return true;
    }
    if (c.channelMixer[0] !== 100 || c.channelMixer[1] !== 100 || c.channelMixer[2] !== 100) return true;
    for (const zone of ["shadows", "midtones", "highlights"] as const) {
      if (c.colorBalance[zone].some((v) => v !== 0)) return true;
    }
    for (const ch of ["rgb", "r", "g", "b"] as const) {
      const lv = c.levels[ch];
      if (lv.inBlack !== 0 || lv.inMid !== 1 || lv.inWhite !== 255 || lv.outBlack !== 0 || lv.outWhite !== 255) return true;
      const pts = c.curves[ch];
      if (pts.length !== 2 || pts[0].x !== 0 || pts[0].y !== 0 || pts[1].x !== 255 || pts[1].y !== 255) return true;
    }
    for (const band of Object.keys(c.hsl) as HslBandKey[]) {
      const hb = c.hsl[band];
      if (hb && (hb.h !== 0 || hb.s !== 0 || hb.l !== 0)) return true;
    }
  }
  if (node.filters) {
    const f = node.filters;
    if (f.gaussianBlur > 0 || f.unsharpAmount > 0 || f.addNoise > 0 || f.emboss > 0 || f.findEdges > 0) return true;
  }
  return false;
}

export interface PhotoProcessOptions {
  basicEnabled?: boolean;
  basic?: PhotoBasicAdjustments;
  color?: PhotoColorCorrection;
  filters?: PhotoFilterSettings;
  straighten?: number;
  maxDim?: number;
}

export interface PhotoProcessResult {
  canvas: HTMLCanvasElement;
  histogram: { r: number[]; g: number[]; b: number[] };
}

export function renderAdjustedPhotoCanvas(
  source: CanvasImageSource & { naturalWidth?: number; naturalHeight?: number; width: number; height: number },
  opts: PhotoProcessOptions = {}
): PhotoProcessResult {
  const natW = source.naturalWidth || source.width || 800;
  const natH = source.naturalHeight || source.height || 600;
  const maxDim = opts.maxDim ?? 1080;
  const ratio = Math.min(1, maxDim / Math.max(1, natW, natH));
  const w = Math.max(1, Math.round(natW * ratio));
  const h = Math.max(1, Math.round(natH * ratio));

  const outCanvas = document.createElement("canvas");
  outCanvas.width = w;
  outCanvas.height = h;
  const ctx = outCanvas.getContext("2d", { willReadFrequently: true })!;

  const b = opts.basic || DEFAULT_PHOTO_BASIC;
  const basicOn = opts.basicEnabled !== false;
  const c = opts.color || DEFAULT_PHOTO_COLOR;
  const flt = opts.filters || DEFAULT_PHOTO_FILTERS;

  ctx.save();
  ctx.clearRect(0, 0, w, h);
  const angle = ((opts.straighten || 0) * Math.PI) / 180;
  if (angle !== 0) {
    ctx.translate(w / 2, h / 2);
    ctx.rotate(angle);
    const scaleZoom = 1 + Math.abs(Math.sin(angle)) * 0.42;
    ctx.scale(scaleZoom, scaleZoom);
    ctx.translate(-w / 2, -h / 2);
  }

  const totalBlur = (basicOn ? b.blur : 0) + (flt.gaussianBlur || 0) * 0.35;
  if (totalBlur > 0) {
    ctx.filter = `blur(${totalBlur.toFixed(1)}px)`;
  }
  ctx.drawImage(source, 0, 0, w, h);
  ctx.filter = "none";
  ctx.restore();

  const imgData = ctx.getImageData(0, 0, w, h);
  const px = imgData.data;

  const lutRgb = buildCurveLut(c.curves.rgb);
  const lutR = buildCurveLut(c.curves.r);
  const lutG = buildCurveLut(c.curves.g);
  const lutB = buildCurveLut(c.curves.b);

  const expMult = basicOn ? Math.pow(2, b.exposure / 55) : 1;
  const brightAdd = basicOn ? b.brightness * 2.1 : 0;
  const contrastDelta = (b.contrast + b.clarity * 0.4 + b.dehaze * 0.5) * 2.1;
  const contrastF = basicOn ? (259 * (contrastDelta + 255)) / (255 * Math.max(1, 259 - contrastDelta)) : 1;
  const gammaInv = basicOn ? 1 / Math.max(0.2, b.gamma || 1) : 1;
  const satFactor = basicOn ? 1 + b.saturation / 100 : 1;
  const vibFactor = basicOn ? b.vibrance / 100 : 0;
  const tempShift = basicOn ? b.temperature * 0.85 : 0;
  const tintShift = basicOn ? b.tint * 0.7 : 0;
  const photoRgb = hexToRgb(c.photoFilterColor || "#F59E0B");
  const pfDens = c.enabled ? (c.photoFilterDensity || 0) / 100 : 0;
  const gmLow = hexToRgb(c.gradientMapLow || "#0F172A");
  const gmHigh = hexToRgb(c.gradientMapHigh || "#FF5364");
  const masterHsl = c.hsl.master;

  const activeBands = c.enabled
    ? HSL_BANDS.filter((hb) => hb.value !== "master" && (c.hsl[hb.value].h !== 0 || c.hsl[hb.value].s !== 0 || c.hsl[hb.value].l !== 0))
    : [];

  const histR = new Array(64).fill(0);
  const histG = new Array(64).fill(0);
  const histB = new Array(64).fill(0);

  const cx = w / 2;
  const cy = h / 2;
  const maxDist = Math.max(1, Math.hypot(cx, cy));
  const vigAmt = basicOn ? b.vignette / 100 : 0;
  const grainAmt = (basicOn ? b.grain : 0) + (flt.addNoise || 0);

  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] === 0) continue;
    let r = px[i];
    let g = px[i + 1];
    let bl = px[i + 2];

    if (basicOn) {
      r = r * expMult + brightAdd;
      g = g * expMult + brightAdd;
      bl = bl * expMult + brightAdd;

      r += tempShift;
      bl -= tempShift;
      g += tintShift;

      const lum = (0.299 * r + 0.587 * g + 0.114 * bl) / 255;
      if (b.shadows !== 0 && lum < 0.5) {
        const wgt = (1 - lum * 2) * b.shadows * 1.1;
        r += wgt;
        g += wgt;
        bl += wgt;
      }
      if (b.highlights !== 0 && lum > 0.5) {
        const wgt = (lum - 0.5) * 2 * b.highlights * 1.1;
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
        const wgt = (lum - 0.75) * 4 * b.whites * 0.9;
        r += wgt;
        g += wgt;
        bl += wgt;
      }

      r = contrastF * (r - 128) + 128;
      g = contrastF * (g - 128) + 128;
      bl = contrastF * (bl - 128) + 128;

      if (b.gamma !== 1) {
        r = 255 * Math.pow(clamp255(r) / 255, gammaInv);
        g = 255 * Math.pow(clamp255(g) / 255, gammaInv);
        bl = 255 * Math.pow(clamp255(bl) / 255, gammaInv);
      }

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
      r = (r * (c.channelMixer[0] ?? 100)) / 100;
      g = (g * (c.channelMixer[1] ?? 100)) / 100;
      bl = (bl * (c.channelMixer[2] ?? 100)) / 100;

      r = applyLevelsVal(applyLevelsVal(clamp255(r), c.levels.rgb), c.levels.r);
      g = applyLevelsVal(applyLevelsVal(clamp255(g), c.levels.rgb), c.levels.g);
      bl = applyLevelsVal(applyLevelsVal(clamp255(bl), c.levels.rgb), c.levels.b);

      r = lutR[lutRgb[clamp255(Math.round(r))]];
      g = lutG[lutRgb[clamp255(Math.round(g))]];
      bl = lutB[lutRgb[clamp255(Math.round(bl))]];

      const lumN = (0.299 * r + 0.587 * g + 0.114 * bl) / 255;
      const sW = Math.max(0, 1 - lumN * 2);
      const hW = Math.max(0, (lumN - 0.5) * 2);
      const mW = 1 - Math.abs(lumN - 0.5) * 2;
      const cb = c.colorBalance;
      r += (cb.shadows[0] * sW + cb.midtones[0] * mW + cb.highlights[0] * hW) * 0.7;
      g += (cb.shadows[1] * sW + cb.midtones[1] * mW + cb.highlights[1] * hW) * 0.7;
      bl += (cb.shadows[2] * sW + cb.midtones[2] * mW + cb.highlights[2] * hW) * 0.7;

      if (masterHsl.s !== 0 || masterHsl.l !== 0) {
        const gr = 0.299 * r + 0.587 * g + 0.114 * bl;
        const sf = 1 + masterHsl.s / 100;
        r = gr + (r - gr) * sf + masterHsl.l * 1.4;
        g = gr + (g - gr) * sf + masterHsl.l * 1.4;
        bl = gr + (bl - gr) * sf + masterHsl.l * 1.4;
      }

      if (activeBands.length > 0) {
        const rn = clamp255(r) / 255;
        const gn = clamp255(g) / 255;
        const bn = clamp255(bl) / 255;
        const mx = Math.max(rn, gn, bn);
        const mn = Math.min(rn, gn, bn);
        const d = mx - mn;
        if (d > 0.03) {
          let hue = 0;
          if (mx === rn) hue = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
          else if (mx === gn) hue = ((bn - rn) / d + 2) * 60;
          else hue = ((rn - gn) / d + 4) * 60;
          for (const ab of activeBands) {
            let diff = Math.abs(hue - ab.hueCenter);
            if (diff > 180) diff = 360 - diff;
            if (diff < 45) {
              const weight = 1 - diff / 45;
              const adj = c.hsl[ab.value];
              const gr = 0.299 * r + 0.587 * g + 0.114 * bl;
              const sf = 1 + (adj.s / 100) * weight;
              r = gr + (r - gr) * sf + adj.l * 1.1 * weight;
              g = gr + (g - gr) * sf + adj.l * 1.1 * weight;
              bl = gr + (bl - gr) * sf + adj.l * 1.1 * weight;
            }
          }
        }
      }

      if (pfDens > 0) {
        r = r * (1 - pfDens) + photoRgb.r * pfDens;
        g = g * (1 - pfDens) + photoRgb.g * pfDens;
        bl = bl * (1 - pfDens) + photoRgb.b * pfDens;
      }

      if (c.bwEnabled) {
        const sumW = Math.max(1, c.bwMix[0] + c.bwMix[1] + c.bwMix[2]);
        const bw = (r * c.bwMix[0] + g * c.bwMix[1] + bl * c.bwMix[2]) / sumW;
        r = g = bl = bw;
      }

      if (c.gradientMapEnabled) {
        const t = clamp255(0.299 * r + 0.587 * g + 0.114 * bl) / 255;
        r = gmLow.r + (gmHigh.r - gmLow.r) * t;
        g = gmLow.g + (gmHigh.g - gmLow.g) * t;
        bl = gmLow.b + (gmHigh.b - gmLow.b) * t;
      }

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

    if ((i & 15) === 0) {
      histR[r >> 2]++;
      histG[g >> 2]++;
      histB[bl >> 2]++;
    }
  }

  const sharpAmt = (basicOn ? b.sharpness : 0) + (flt.unsharpAmount || 0);
  if (sharpAmt > 4 || flt.emboss > 4 || flt.findEdges > 4) {
    const copy = new Uint8ClampedArray(px);
    const isEdge = flt.findEdges > 4;
    const isEmboss = flt.emboss > 4;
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
            px[idx + ch] = clamp255(lap * (flt.findEdges / 50));
          } else if (isEmboss) {
            const eVal =
              128 + (copy[idx - w * 4 - 4 + ch] * -2 + copy[idx + w * 4 + 4 + ch] * 2) * (flt.emboss / 65);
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

  ctx.putImageData(imgData, 0, 0);
  return { canvas: outCanvas, histogram: { r: histR, g: histG, b: histB } };
}
