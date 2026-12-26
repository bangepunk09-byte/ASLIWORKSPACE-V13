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

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function isIdentityCurve(points?: CurvePoint[]): boolean {
  if (!points || points.length < 2) return true;
  if (points.length === 2) {
    const [a, b] = [...points].sort((p, q) => p.x - q.x);
    return Math.abs(a.x) < 0.5 && Math.abs(a.y) < 0.5 && Math.abs(b.x - 255) < 0.5 && Math.abs(b.y - 255) < 0.5;
  }
  return false;
}

/**
 * Fritsch-Carlson Monotonic Cubic Hermite Spline LUT (0..255).
 * Eliminates the accidental cosine S-curve contrast spike on neutral curves!
 */
export function buildCurveLut(points: CurvePoint[]): Uint8Array {
  const lut = new Uint8Array(256);
  if (isIdentityCurve(points)) {
    for (let x = 0; x < 256; x++) lut[x] = x;
    return lut;
  }

  // Deduplicate/sort strictly ascending X
  const raw = [...points].sort((a, b) => a.x - b.x);
  const pts: CurvePoint[] = [];
  for (const p of raw) {
    const cx = Math.max(0, Math.min(255, p.x));
    const cy = Math.max(0, Math.min(255, p.y));
    if (pts.length > 0 && Math.abs(pts[pts.length - 1].x - cx) < 0.5) {
      pts[pts.length - 1] = { x: cx, y: cy };
    } else {
      pts.push({ x: cx, y: cy });
    }
  }
  if (pts.length < 2) {
    for (let x = 0; x < 256; x++) lut[x] = x;
    return lut;
  }

  const n = pts.length;
  if (n === 2) {
    const [p0, p1] = pts;
    const dx = Math.max(1e-5, p1.x - p0.x);
    for (let x = 0; x < 256; x++) {
      if (x <= p0.x) lut[x] = clamp255(Math.round(p0.y));
      else if (x >= p1.x) lut[x] = clamp255(Math.round(p1.y));
      else {
        const t = (x - p0.x) / dx;
        lut[x] = clamp255(Math.round(p0.y + (p1.y - p0.y) * t));
      }
    }
    return lut;
  }

  const dx = new Array<number>(n - 1);
  const dy = new Array<number>(n - 1);
  const m = new Array<number>(n - 1);
  for (let i = 0; i < n - 1; i++) {
    dx[i] = Math.max(1e-5, pts[i + 1].x - pts[i].x);
    dy[i] = pts[i + 1].y - pts[i].y;
    m[i] = dy[i] / dx[i];
  }

  const tangents = new Array<number>(n);
  tangents[0] = m[0];
  tangents[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (m[i - 1] + m[i]) * 0.5;
    }
  }
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(m[i]) < 1e-6) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / m[i];
      const b = tangents[i + 1] / m[i];
      const h = Math.hypot(a, b);
      if (h > 3) {
        const s = 3 / h;
        tangents[i] = s * a * m[i];
        tangents[i + 1] = s * b * m[i];
      }
    }
  }

  for (let x = 0; x < 256; x++) {
    if (x <= pts[0].x) {
      lut[x] = clamp255(Math.round(pts[0].y));
      continue;
    }
    if (x >= pts[n - 1].x) {
      lut[x] = clamp255(Math.round(pts[n - 1].y));
      continue;
    }
    let seg = 0;
    for (let i = 0; i < n - 1; i++) {
      if (x >= pts[i].x && x <= pts[i + 1].x) {
        seg = i;
        break;
      }
    }
    const h = dx[seg];
    const t = (x - pts[seg].x) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    const y = h00 * pts[seg].y + h10 * h * tangents[seg] + h01 * pts[seg + 1].y + h11 * h * tangents[seg + 1];
    lut[x] = clamp255(Math.round(y));
  }
  return lut;
}

export function buildCurveSvgPath(points: CurvePoint[], svgW = 240, svgH = 240): string {
  const lut = buildCurveLut(points);
  const parts: string[] = [];
  for (let i = 0; i <= 64; i++) {
    const xVal = Math.min(255, Math.round((i / 64) * 255));
    const yVal = lut[xVal];
    const sx = ((xVal / 255) * svgW).toFixed(1);
    const sy = (svgH - (yVal / 255) * svgH).toFixed(1);
    parts.push(`${i === 0 ? "M" : "L"} ${sx} ${sy}`);
  }
  return parts.join(" ");
}

export function applyLevelsVal(v: number, ch: typeof DEFAULT_LEVELS_CHANNEL): number {
  const denom = Math.max(1, ch.inWhite - ch.inBlack);
  let norm = Math.max(0, Math.min(1, (v - ch.inBlack) / denom));
  if (ch.inMid !== 1) {
    norm = Math.pow(norm, 1 / Math.max(0.1, ch.inMid));
  }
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
      if (!isIdentityCurve(c.curves[ch])) return true;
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
  const curvesActive =
    !isIdentityCurve(c.curves.rgb) ||
    !isIdentityCurve(c.curves.r) ||
    !isIdentityCurve(c.curves.g) ||
    !isIdentityCurve(c.curves.b);

  // Calibrated independent photographic transforms
  const expGain = basicOn ? Math.pow(2, b.exposure / 45) : 1; // photographic EV gain
  const brightMidLift = basicOn ? b.brightness * 1.35 : 0; // distinct midtone luminance lift
  const contrastDelta = (b.contrast + b.dehaze * 0.45) * 2.0; // Clarity separated to micro-contrast pass
  const contrastF = basicOn ? (259 * (contrastDelta + 255)) / (255 * Math.max(1, 259 - contrastDelta)) : 1;
  const gammaInv = basicOn ? 1 / Math.max(0.2, b.gamma || 1) : 1;
  const useGamma = basicOn && b.gamma !== 1;
  let gammaLut: Uint8Array | null = null;
  if (useGamma) {
    gammaLut = new Uint8Array(256);
    for (let v = 0; v < 256; v++) {
      gammaLut[v] = clamp255(Math.round(255 * Math.pow(v / 255, gammaInv)));
    }
  }
  const satFactor = basicOn ? 1 + b.saturation / 100 : 1;
  const vibFactor = basicOn ? (b.vibrance / 100) * 1.15 : 0;
  const tempShift = basicOn ? b.temperature * 0.95 : 0;
  const tintShift = basicOn ? b.tint * 0.85 : 0;
  const photoRgb = hexToRgb(c.photoFilterColor || "#F59E0B");
  const pfDens = c.enabled ? (c.photoFilterDensity || 0) / 100 : 0;
  const gmLow = hexToRgb(c.gradientMapLow || "#0F172A");
  const gmHigh = hexToRgb(c.gradientMapHigh || "#FF5364");
  const masterHsl = c.hsl.master;

  const isLvlId = (ch: typeof DEFAULT_LEVELS_CHANNEL) =>
    ch.inBlack === 0 && ch.inMid === 1 && ch.inWhite === 255 && ch.outBlack === 0 && ch.outWhite === 255;
  const levelsActive =
    c.enabled &&
    (!isLvlId(c.levels.rgb) || !isLvlId(c.levels.r) || !isLvlId(c.levels.g) || !isLvlId(c.levels.b));
  let lvlLutR: Uint8Array | null = null;
  let lvlLutG: Uint8Array | null = null;
  let lvlLutB: Uint8Array | null = null;
  if (levelsActive) {
    lvlLutR = new Uint8Array(256);
    lvlLutG = new Uint8Array(256);
    lvlLutB = new Uint8Array(256);
    for (let v = 0; v < 256; v++) {
      const m = applyLevelsVal(v, c.levels.rgb);
      lvlLutR[v] = clamp255(Math.round(applyLevelsVal(m, c.levels.r)));
      lvlLutG[v] = clamp255(Math.round(applyLevelsVal(m, c.levels.g)));
      lvlLutB[v] = clamp255(Math.round(applyLevelsVal(m, c.levels.b)));
    }
  }

  const cb = c.colorBalance;
  const cbActive =
    c.enabled &&
    (cb.shadows[0] !== 0 ||
      cb.shadows[1] !== 0 ||
      cb.shadows[2] !== 0 ||
      cb.midtones[0] !== 0 ||
      cb.midtones[1] !== 0 ||
      cb.midtones[2] !== 0 ||
      cb.highlights[0] !== 0 ||
      cb.highlights[1] !== 0 ||
      cb.highlights[2] !== 0);
  const mixerActive =
    c.enabled && (c.channelMixer[0] !== 100 || c.channelMixer[1] !== 100 || c.channelMixer[2] !== 100);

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
  let curX = 0;
  let curY = 0;

  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] === 0) continue;
    let r = px[i];
    let g = px[i + 1];
    let bl = px[i + 2];

    if (basicOn) {
      // 1. Exposure (proportional EV multiplier with smooth highlight rolloff above 210)
      if (b.exposure !== 0) {
        r *= expGain;
        g *= expGain;
        bl *= expGain;
        if (expGain > 1) {
          if (r > 220) r = 220 + ((r - 220) * 35) / (35 + (r - 220));
          if (g > 220) g = 220 + ((g - 220) * 35) / (35 + (g - 220));
          if (bl > 220) bl = 220 + ((bl - 220) * 35) / (35 + (bl - 220));
        }
      }

      // 2. Brightness (bell-weighted midtone lift preserving black/white anchors smoothly)
      if (b.brightness !== 0) {
        const lumB = clamp255(0.299 * r + 0.587 * g + 0.114 * bl) / 255;
        const bell = 0.4 + 0.6 * (1 - Math.pow(2 * lumB - 1, 2));
        const add = brightMidLift * bell;
        r += add;
        g += add;
        bl += add;
      }

      // 3. White Balance (Temperature & Tint preserving perceptual luminance)
      if (tempShift !== 0) {
        r += tempShift;
        g += tempShift * 0.12;
        bl -= tempShift * 1.05;
      }
      if (tintShift !== 0) {
        g += tintShift;
        r -= tintShift * 0.42;
        bl -= tintShift * 0.42;
      }

      // 4. Parametric Tonal Zones (Shadows, Highlights, Blacks, Whites) using smoothstep masks
      const lum = clamp255(0.299 * r + 0.587 * g + 0.114 * bl) / 255;
      if (b.shadows !== 0) {
        const maskS = smoothstep(0.58, 0.02, lum);
        const wgt = maskS * b.shadows * 1.25;
        r += wgt;
        g += wgt;
        bl += wgt;
      }
      if (b.highlights !== 0) {
        const maskH = smoothstep(0.42, 0.98, lum);
        const wgt = maskH * b.highlights * 1.25;
        r += wgt;
        g += wgt;
        bl += wgt;
      }
      if (b.blacks !== 0) {
        const maskBk = smoothstep(0.32, 0.0, lum);
        const wgt = maskBk * b.blacks * 1.1;
        r += wgt;
        g += wgt;
        bl += wgt;
      }
      if (b.whites !== 0) {
        const maskWh = smoothstep(0.68, 1.0, lum);
        const wgt = maskWh * b.whites * 1.1;
        r += wgt;
        g += wgt;
        bl += wgt;
      }

      // 5. Contrast around 128 pivot
      if (contrastDelta !== 0) {
        r = contrastF * (r - 128) + 128;
        g = contrastF * (g - 128) + 128;
        bl = contrastF * (bl - 128) + 128;
      }

      // 6. Gamma midtone curve (LUT)
      if (gammaLut) {
        r = gammaLut[clamp255(Math.round(r))];
        g = gammaLut[clamp255(Math.round(g))];
        bl = gammaLut[clamp255(Math.round(bl))];
      }

      // 7. Saturation & Skin-safe Vibrance
      if (b.saturation !== 0 || b.vibrance !== 0) {
        const gray = 0.299 * r + 0.587 * g + 0.114 * bl;
        const maxC = Math.max(r, g, bl);
        const minC = Math.min(r, g, bl);
        const curSat = maxC > 0 ? (maxC - minC) / maxC : 0;
        const totalSat = Math.max(0, satFactor + vibFactor * (1 - curSat));
        r = gray + (r - gray) * totalSat;
        g = gray + (g - gray) * totalSat;
        bl = gray + (bl - gray) * totalSat;
      }
    }

    if (c.enabled) {
      if (mixerActive) {
        r = (r * (c.channelMixer[0] ?? 100)) / 100;
        g = (g * (c.channelMixer[1] ?? 100)) / 100;
        bl = (bl * (c.channelMixer[2] ?? 100)) / 100;
      }

      // Levels via precomputed combined 256-entry LUT
      if (lvlLutR && lvlLutG && lvlLutB) {
        r = lvlLutR[clamp255(Math.round(r))];
        g = lvlLutG[clamp255(Math.round(g))];
        bl = lvlLutB[clamp255(Math.round(bl))];
      }

      if (curvesActive) {
        r = lutR[lutRgb[clamp255(Math.round(r))]];
        g = lutG[lutRgb[clamp255(Math.round(g))]];
        bl = lutB[lutRgb[clamp255(Math.round(bl))]];
      }

      if (cbActive) {
        const lumN = (0.299 * r + 0.587 * g + 0.114 * bl) / 255;
        const sW = Math.max(0, 1 - lumN * 2);
        const hW = Math.max(0, (lumN - 0.5) * 2);
        const mW = 1 - Math.abs(lumN - 0.5) * 2;
        r += (cb.shadows[0] * sW + cb.midtones[0] * mW + cb.highlights[0] * hW) * 0.7;
        g += (cb.shadows[1] * sW + cb.midtones[1] * mW + cb.highlights[1] * hW) * 0.7;
        bl += (cb.shadows[2] * sW + cb.midtones[2] * mW + cb.highlights[2] * hW) * 0.7;
      }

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
      if (vigAmt !== 0) {
        const d = Math.hypot(curX - cx, curY - cy) / maxDist;
        const vf = 1 - d * d * vigAmt * 0.9;
        r *= vf;
        g *= vf;
        bl *= vf;
      }
      if (grainAmt > 0) {
        // True 2D spatial film grain hash (no periodic 1D banding), naturally weighted for midtones
        const h1 = Math.sin(curX * 12.9898 + curY * 78.233) * 43758.5453;
        const rnd = h1 - Math.floor(h1) - 0.5;
        const lumN = (0.299 * r + 0.587 * g + 0.114 * bl) / 255;
        const midWeight = 0.65 + 0.35 * (1 - Math.abs(lumN - 0.5) * 2);
        const n = rnd * grainAmt * 1.55 * midWeight;
        r += n;
        g += n;
        bl += n;
      }
      curX++;
      if (curX >= w) {
        curX = 0;
        curY++;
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

  // Distinct local micro-contrast for Sharpness, Clarity, Texture, Emboss, and Find Edges
  const sharpAmt = (basicOn ? b.sharpness + b.clarity * 0.55 + b.texture * 0.45 : 0) + (flt.unsharpAmount || 0);
  if (Math.abs(sharpAmt) > 4 || flt.emboss > 4 || flt.findEdges > 4) {
    const copy = new Uint8ClampedArray(px);
    const isEdge = flt.findEdges > 4;
    const isEmboss = flt.emboss > 4;
    const k = sharpAmt / 75;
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

/**
 * Smart Local Cutout Engine (Background Removal):
 * Uses border color clustering + edge-aware region growing + soft alpha feathering.
 */
export function smartRemoveBackgroundCanvas(
  source: HTMLImageElement,
  sensitivity = 34
): { dataUrl: string; width: number; height: number } {
  const w = Math.min(1800, source.naturalWidth || 1080);
  const h = Math.min(1800, source.naturalHeight || 1080);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, w, h);

  const img = ctx.getImageData(0, 0, w, h);
  const px = img.data;

  // Sample average border colors at 4 corners & perimeter midpoints
  const seeds: Array<[number, number, number]> = [];
  const sampleCoords = [
    [2, 2], [w - 3, 2], [2, h - 3], [w - 3, h - 3],
    [Math.floor(w * 0.5), 2], [Math.floor(w * 0.5), h - 3],
    [2, Math.floor(h * 0.5)], [w - 3, Math.floor(h * 0.5)],
  ];
  for (const [sx, sy] of sampleCoords) {
    const idx = (Math.max(0, Math.min(h - 1, sy)) * w + Math.max(0, Math.min(w - 1, sx))) * 4;
    if (px[idx + 3] > 20) {
      seeds.push([px[idx], px[idx + 1], px[idx + 2]]);
    }
  }

  const visited = new Uint8Array(w * h);
  const bgMask = new Uint8Array(w * h); // 1 = definitely background
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const pushSeed = (x: number, y: number) => {
    const pos = y * w + x;
    if (!visited[pos]) {
      visited[pos] = 1;
      queue[tail++] = pos;
    }
  };

  for (let x = 0; x < w; x += 2) {
    pushSeed(x, 0);
    pushSeed(x, h - 1);
  }
  for (let y = 0; y < h; y += 2) {
    pushSeed(0, y);
    pushSeed(w - 1, y);
  }

  const colorDist = (idx: number, ref: [number, number, number]) => {
    const dr = px[idx] - ref[0];
    const dg = px[idx + 1] - ref[1];
    const db = px[idx + 2] - ref[2];
    return Math.sqrt(dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11);
  };

  const thresh = Math.max(12, Math.min(72, sensitivity));

  while (head < tail) {
    const pos = queue[head++];
    const idx = pos * 4;
    if (px[idx + 3] < 16) {
      bgMask[pos] = 1;
    } else {
      let minDist = 999;
      for (const s of seeds) {
        const d = colorDist(idx, s);
        if (d < minDist) minDist = d;
      }
      if (minDist > thresh) continue;
      bgMask[pos] = 1;
    }

    const x = pos % w;
    const y = (pos - x) / w;
    const neighbors = [
      x > 0 ? pos - 1 : -1,
      x < w - 1 ? pos + 1 : -1,
      y > 0 ? pos - w : -1,
      y < h - 1 ? pos + w : -1,
    ];
    for (const np of neighbors) {
      if (np >= 0 && !visited[np]) {
        const nIdx = np * 4;
        const stepDiff =
          Math.abs(px[idx] - px[nIdx]) +
          Math.abs(px[idx + 1] - px[nIdx + 1]) +
          Math.abs(px[idx + 2] - px[nIdx + 2]);
        if (stepDiff < thresh * 2.2) {
          visited[np] = 1;
          queue[tail++] = np;
        }
      }
    }
  }

  // Soft 1-pixel edge feather around background boundary
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const pos = y * w + x;
      const idx = pos * 4;
      if (bgMask[pos] === 1) {
        px[idx + 3] = 0;
      } else {
        const bgNeighbors =
          bgMask[pos - 1] + bgMask[pos + 1] + bgMask[pos - w] + bgMask[pos + w];
        if (bgNeighbors > 0) {
          px[idx + 3] = Math.round(px[idx + 3] * (1 - bgNeighbors * 0.16));
        }
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  return { dataUrl: canvas.toDataURL("image/png"), width: w, height: h };
}

/**
 * Smart Outpaint / Canvas Expansion Engine:
 * Expands image to target aspect ratio using seamless mirrored edge ambient fill + soft seam blending.
 */
export function smartExpandImageCanvas(
  source: HTMLImageElement,
  aspectRatio = "4:5",
  prompt = ""
): { dataUrl: string; width: number; height: number } {
  const srcW = Math.min(1600, source.naturalWidth || 1080);
  const srcH = Math.min(1600, source.naturalHeight || 1080);
  const [rwRaw, rhRaw] = aspectRatio.split(":").map((n) => Math.max(1, Number(n) || 1));
  const targetRatio = rwRaw / rhRaw;
  const srcRatio = srcW / srcH;

  let outW = srcW;
  let outH = srcH;
  if (targetRatio > srcRatio) {
    outW = Math.round(srcH * targetRatio);
    outH = srcH;
  } else {
    outW = srcW;
    outH = Math.round(srcW / targetRatio);
  }
  // Always ensure slight expansion padding if ratios are equal
  if (Math.abs(outW - srcW) < 40 && Math.abs(outH - srcH) < 40) {
    outW = Math.round(srcW * 1.25);
    outH = Math.round(srcH * 1.25);
  }

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d")!;

  // 1. Paint softly blurred & mirrored ambient backdrop
  ctx.save();
  ctx.filter = "blur(42px) saturate(1.08)";
  ctx.drawImage(source, -outW * 0.08, -outH * 0.08, outW * 1.16, outH * 1.16);
  ctx.restore();

  // Subtle mirrored edge strips for natural directional continuity
  const dx = Math.round((outW - srcW) / 2);
  const dy = Math.round((outH - srcH) / 2);

  if (dx > 0) {
    ctx.save();
    ctx.filter = "blur(24px)";
    ctx.translate(dx, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(source, 0, 0, Math.min(srcW, dx), srcH, 0, dy, dx, srcH);
    ctx.restore();

    ctx.save();
    ctx.filter = "blur(24px)";
    ctx.translate(outW, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(source, Math.max(0, srcW - dx), 0, Math.min(srcW, dx), srcH, 0, dy, dx, srcH);
    ctx.restore();
  }
  if (dy > 0) {
    ctx.save();
    ctx.filter = "blur(24px)";
    ctx.translate(0, dy);
    ctx.scale(1, -1);
    ctx.drawImage(source, 0, 0, srcW, Math.min(srcH, dy), dx, 0, srcW, dy);
    ctx.restore();

    ctx.save();
    ctx.filter = "blur(24px)";
    ctx.translate(0, outH);
    ctx.scale(1, -1);
    ctx.drawImage(source, 0, Math.max(0, srcH - dy), srcW, Math.min(srcH, dy), dx, 0, srcW, dy);
    ctx.restore();
  }

  // Optional prompt atmospheric tint
  const lowerPrompt = prompt.toLowerCase();
  if (/sunset|warm|golden|senja/.test(lowerPrompt)) {
    ctx.fillStyle = "rgba(251, 146, 60, 0.16)";
    ctx.fillRect(0, 0, outW, outH);
  } else if (/studio|dark|gelap|moody|neon/.test(lowerPrompt)) {
    ctx.fillStyle = "rgba(15, 23, 42, 0.28)";
    ctx.fillRect(0, 0, outW, outH);
  } else if (/putih|white|clean|minimal/.test(lowerPrompt)) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
    ctx.fillRect(0, 0, outW, outH);
  }

  // Draw crisp original photo at center with soft radial feather mask
  const temp = document.createElement("canvas");
  temp.width = srcW;
  temp.height = srcH;
  const tctx = temp.getContext("2d")!;
  tctx.drawImage(source, 0, 0, srcW, srcH);
  tctx.globalCompositeOperation = "destination-in";
  const feather = Math.max(8, Math.round(Math.min(srcW, srcH) * 0.035));
  tctx.fillStyle = "#000000";
  tctx.fillRect(feather, feather, srcW - feather * 2, srcH - feather * 2);

  // Draw softened edge frame + crisp center
  ctx.save();
  ctx.globalAlpha = 0.92;
  ctx.drawImage(source, dx, dy, srcW, srcH);
  ctx.restore();
  ctx.drawImage(temp, dx, dy);

  return { dataUrl: canvas.toDataURL("image/png"), width: outW, height: outH };
}
