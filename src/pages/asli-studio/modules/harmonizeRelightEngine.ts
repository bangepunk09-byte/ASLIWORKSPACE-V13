import { fileUrl } from "../../../lib/api";
import {
  DEFAULT_PHOTO_HARMONIZE,
  DEFAULT_PHOTO_RELIGHT,
  hexToRgb,
  type Artboard,
  type BackdropColorProfile,
  type FillStyle,
  type GraphicNode,
  type PhotoHarmonizeSettings,
  type PhotoRelightSettings,
  type RelightPresetId,
} from "../studioTypes";
import { rgbToLabFast } from "./bgRemovalEngine";

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

// Fast Lab -> sRGB conversion for Reinhard color & tone transfer
function labToRgbFast(L: number, a: number, b: number): [number, number, number] {
  const fy = (L + 16) / 116;
  const fx = a / 500 + fy;
  const fz = fy - b / 200;

  const xr = fx > 0.206893 ? fx * fx * fx : (fx - 16 / 116) / 7.787;
  const yr = L > 8 ? fy * fy * fy : L / 903.3;
  const zr = fz > 0.206893 ? fz * fz * fz : (fz - 16 / 116) / 7.787;

  const x = xr * 0.95047;
  const y = yr;
  const z = zr * 1.08883;

  const lr = 3.2404542 * x - 1.5371385 * y - 0.4985314 * z;
  const lg = -0.969266 * x + 1.8760108 * y + 0.041556 * z;
  const lb = 0.0556434 * x - 0.2040259 * y + 1.0572252 * z;

  const toSrgb = (c: number) => {
    const cl = c < 0 ? 0 : c > 1 ? 1 : c;
    const s = cl <= 0.0031308 ? 12.92 * cl : 1.055 * Math.pow(cl, 1 / 2.4) - 0.055;
    return clamp255(s * 255);
  };

  return [toSrgb(lr), toSrgb(lg), toSrgb(lb)];
}

export const HARMONIZE_SCENE_PRESETS: Array<{
  id: string;
  label: string;
  swatchA: string;
  swatchB: string;
  profile: BackdropColorProfile;
}> = [
  {
    id: "golden_sunset",
    label: "Golden Sunset",
    swatchA: "#F97316",
    swatchB: "#7C2D12",
    profile: buildSceneProfile([235, 165, 108], [251, 191, 128], [140, 82, 64], [52, 28, 22], [255, 224, 178], -0.55, -0.65, "Golden Sunset"),
  },
  {
    id: "cyber_neon",
    label: "Neon Studio",
    swatchA: "#EC4899",
    swatchB: "#06B6D4",
    profile: buildSceneProfile([72, 64, 126], [190, 68, 168], [32, 130, 175], [22, 18, 48], [236, 130, 232], 0.65, -0.5, "Neon Studio"),
  },
  {
    id: "editorial_studio",
    label: "Clean Studio",
    swatchA: "#F1F5F9",
    swatchB: "#CBD5E1",
    profile: buildSceneProfile([228, 232, 238], [244, 246, 250], [202, 208, 218], [94, 102, 118], [252, 253, 255], 0.35, -0.7, "Clean Studio"),
  },
  {
    id: "moody_cinematic",
    label: "Moody Teal",
    swatchA: "#0F172A",
    swatchB: "#1E3A5F",
    profile: buildSceneProfile([38, 56, 78], [28, 44, 68], [52, 74, 92], [14, 22, 34], [148, 196, 226], -0.45, -0.55, "Moody Teal"),
  },
  {
    id: "forest_daylight",
    label: "Natural Outdoor",
    swatchA: "#86EFAC",
    swatchB: "#166534",
    profile: buildSceneProfile([136, 168, 124], [192, 222, 235], [84, 112, 72], [38, 52, 34], [244, 250, 224], 0.25, -0.8, "Natural Outdoor"),
  },
];

function buildSceneProfile(
  meanRgb: [number, number, number],
  topRgb: [number, number, number],
  bottomRgb: [number, number, number],
  shadowRgb: [number, number, number],
  highlightRgb: [number, number, number],
  lightDirX: number,
  lightDirY: number,
  label: string
): BackdropColorProfile {
  const meanLab = rgbToLabFast(meanRgb[0], meanRgb[1], meanRgb[2]);
  const sLab = rgbToLabFast(shadowRgb[0], shadowRgb[1], shadowRgb[2]);
  const hLab = rgbToLabFast(highlightRgb[0], highlightRgb[1], highlightRgb[2]);
  return {
    meanRgb,
    topRgb,
    bottomRgb,
    shadowRgb,
    highlightRgb,
    meanLab,
    stdLab: [Math.max(10, (hLab[0] - sLab[0]) * 0.34), 12, 12],
    p05L: sLab[0],
    p95L: hLab[0],
    lightDirX,
    lightDirY,
    label,
  };
}

export const RELIGHT_PRESETS: Array<{
  id: RelightPresetId;
  label: string;
  desc: string;
  settings: Partial<PhotoRelightSettings>;
}> = [
  {
    id: "studio_beauty",
    label: "Studio Beauty",
    desc: "Key hangat lembut + rim biru tipis",
    settings: {
      preset: "studio_beauty",
      lightX: 0.42,
      lightY: -0.58,
      lightZ: 0.78,
      keyIntensity: 82,
      keyColor: "#FFF3E0",
      softness: 62,
      ambient: -8,
      relief: 52,
      rimEnabled: true,
      rimAngle: 215,
      rimIntensity: 36,
      rimColor: "#7DD3FC",
    },
  },
  {
    id: "golden_hour",
    label: "Golden Sunset",
    desc: "Sinar senja jingga hangat dari samping",
    settings: {
      preset: "golden_hour",
      lightX: -0.78,
      lightY: -0.35,
      lightZ: 0.52,
      keyIntensity: 105,
      keyColor: "#FB923C",
      softness: 48,
      ambient: -22,
      relief: 68,
      rimEnabled: true,
      rimAngle: 15,
      rimIntensity: 48,
      rimColor: "#FDE047",
    },
  },
  {
    id: "neon_dual",
    label: "Neon Cyber",
    desc: "Dual magenta & cyan dramatis",
    settings: {
      preset: "neon_dual",
      lightX: 0.72,
      lightY: -0.4,
      lightZ: 0.58,
      keyIntensity: 108,
      keyColor: "#F43F8E",
      softness: 42,
      ambient: -34,
      relief: 74,
      rimEnabled: true,
      rimAngle: 185,
      rimIntensity: 78,
      rimColor: "#22D3EE",
    },
  },
  {
    id: "dramatic_noir",
    label: "Rembrandt Noir",
    desc: "Spotlight tajam kontras bayangan dalam",
    settings: {
      preset: "dramatic_noir",
      lightX: -0.58,
      lightY: -0.68,
      lightZ: 0.48,
      keyIntensity: 118,
      keyColor: "#FFFFFF",
      softness: 28,
      ambient: -54,
      relief: 82,
      rimEnabled: true,
      rimAngle: 45,
      rimIntensity: 42,
      rimColor: "#E2E8F0",
    },
  },
  {
    id: "cool_moonlight",
    label: "Cool Moonlight",
    desc: "Cahaya malam biru sejuk atmosferik",
    settings: {
      preset: "cool_moonlight",
      lightX: 0.35,
      lightY: -0.82,
      lightZ: 0.68,
      keyIntensity: 88,
      keyColor: "#93C5FD",
      softness: 60,
      ambient: -32,
      relief: 60,
      rimEnabled: true,
      rimAngle: 245,
      rimIntensity: 52,
      rimColor: "#C4B5FD",
    },
  },
];

/**
 * Extracts comprehensive perceptual color, tonal range, edge light-wrap swatches,
 * and spatial key light direction from any backdrop canvas (and optional crop rect).
 */
export function analyzeBackdropCanvas(
  canvas: HTMLCanvasElement,
  region?: { x: number; y: number; w: number; h: number },
  label = "Frame Backdrop"
): BackdropColorProfile {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    return HARMONIZE_SCENE_PRESETS[2].profile;
  }

  const rx = Math.max(0, Math.min(canvas.width - 2, Math.round(region?.x ?? 0)));
  const ry = Math.max(0, Math.min(canvas.height - 2, Math.round(region?.y ?? 0)));
  const rw = Math.max(2, Math.min(canvas.width - rx, Math.round(region?.w ?? canvas.width)));
  const rh = Math.max(2, Math.min(canvas.height - ry, Math.round(region?.h ?? canvas.height)));

  const img = ctx.getImageData(rx, ry, rw, rh);
  const px = img.data;
  const step = Math.max(1, Math.floor((rw * rh) / 2600));

  let sumR = 0,
    sumG = 0,
    sumB = 0;
  let topR = 0,
    topG = 0,
    topB = 0,
    topCnt = 0;
  let botR = 0,
    botG = 0,
    botB = 0,
    botCnt = 0;
  let count = 0;

  let sumL = 0,
    sumA = 0,
    sumBb = 0;
  const samples: Array<{ L: number; a: number; b: number; r: number; g: number; bl: number }> = [];

  // Weighted brightness centroids to infer natural light direction in the backdrop
  let brightW = 0,
    brightX = 0,
    brightY = 0;

  for (let y = 0; y < rh; y++) {
    for (let x = 0; x < rw; x += step) {
      const idx = (y * rw + x) * 4;
      const aAlpha = px[idx + 3];
      if (aAlpha < 20) continue;
      const r = px[idx];
      const g = px[idx + 1];
      const bl = px[idx + 2];
      const [L, a, b] = rgbToLabFast(r, g, bl);

      sumR += r;
      sumG += g;
      sumB += bl;
      sumL += L;
      sumA += a;
      sumBb += b;
      count++;
      samples.push({ L, a, b, r, g, bl });

      const ny = y / Math.max(1, rh - 1);
      const nx = x / Math.max(1, rw - 1);
      if (ny < 0.35) {
        topR += r;
        topG += g;
        topB += bl;
        topCnt++;
      } else if (ny > 0.65) {
        botR += r;
        botG += g;
        botB += bl;
        botCnt++;
      }

      const wgt = Math.pow(L / 100, 1.8);
      brightW += wgt;
      brightX += (nx * 2 - 1) * wgt;
      brightY += (ny * 2 - 1) * wgt;
    }
  }

  if (count === 0) {
    return HARMONIZE_SCENE_PRESETS[2].profile;
  }

  const meanR = Math.round(sumR / count);
  const meanG = Math.round(sumG / count);
  const meanB = Math.round(sumB / count);
  const meanL = sumL / count;
  const meanA = sumA / count;
  const meanBb = sumBb / count;

  let varL = 0,
    varA = 0,
    varB = 0;
  for (const s of samples) {
    varL += (s.L - meanL) * (s.L - meanL);
    varA += (s.a - meanA) * (s.a - meanA);
    varB += (s.b - meanBb) * (s.b - meanBb);
  }
  const stdL = Math.max(6, Math.sqrt(varL / count));
  const stdA = Math.max(4, Math.sqrt(varA / count));
  const stdB = Math.max(4, Math.sqrt(varB / count));

  samples.sort((p, q) => p.L - q.L);
  const p05 = samples[Math.floor(samples.length * 0.06)];
  const p95 = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.94))];

  const dirX = brightW > 0.01 ? Math.max(-0.9, Math.min(0.9, (brightX / brightW) * 1.4)) : 0.35;
  const dirY = brightW > 0.01 ? Math.max(-0.9, Math.min(0.9, (brightY / brightW) * 1.4)) : -0.6;

  return {
    meanRgb: [meanR, meanG, meanB],
    topRgb: topCnt > 0 ? [Math.round(topR / topCnt), Math.round(topG / topCnt), Math.round(topB / topCnt)] : [meanR, meanG, meanB],
    bottomRgb: botCnt > 0 ? [Math.round(botR / botCnt), Math.round(botG / botCnt), Math.round(botB / botCnt)] : [meanR, meanG, meanB],
    shadowRgb: [p05.r, p05.g, p05.bl],
    highlightRgb: [p95.r, p95.g, p95.bl],
    meanLab: [meanL, meanA, meanBb],
    stdLab: [stdL, stdA, stdB],
    p05L: p05.L,
    p95L: p95.L,
    lightDirX: Number(dirX.toFixed(2)),
    lightDirY: Number(dirY.toFixed(2)),
    label,
  };
}

function resolveSrc(raw?: string): string {
  if (!raw) return "";
  if (raw.startsWith("data:") || raw.startsWith("blob:") || raw.startsWith("http://") || raw.startsWith("https://")) {
    return raw;
  }
  return fileUrl(raw);
}

function loadImgQuick(src: string): Promise<HTMLImageElement | null> {
  const url = resolveSrc(src);
  return new Promise((res) => {
    if (!url) return res(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = url;
  });
}

function paintFill(ctx: CanvasRenderingContext2D, fill: FillStyle | undefined, w: number, h: number) {
  if (!fill) {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, w, h);
    return;
  }
  if (fill.type === "linear") {
    const rad = (((fill.gradientAngle ?? 135) - 90) * Math.PI) / 180;
    const cx = w / 2;
    const cy = h / 2;
    const len = (Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad))) / 2;
    const g = ctx.createLinearGradient(
      cx - Math.cos(rad) * len,
      cy - Math.sin(rad) * len,
      cx + Math.cos(rad) * len,
      cy + Math.sin(rad) * len
    );
    g.addColorStop(0, fill.gradientFrom || fill.color || "#0F172A");
    g.addColorStop(1, fill.gradientTo || "#FF5364");
    ctx.fillStyle = g;
  } else if (fill.type === "radial") {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.65);
    g.addColorStop(0, fill.gradientFrom || fill.color || "#FF5364");
    g.addColorStop(1, fill.gradientTo || "#0F172A");
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = fill.color || "#FFFFFF";
  }
  ctx.fillRect(0, 0, w, h);
}

/**
 * Renders the Artboard background + all visible nodes *underneath* `targetNode`
 * at a fast 180px thumbnail resolution and extracts the exact BackdropColorProfile behind `targetNode`.
 */
export async function sampleArtboardBackdropForNode(
  artboard: Artboard,
  nodes: GraphicNode[],
  targetNode: GraphicNode
): Promise<BackdropColorProfile> {
  const sampleScale = Math.min(1, 180 / Math.max(1, artboard.width, artboard.height));
  const cw = Math.max(32, Math.round(artboard.width * sampleScale));
  const ch = Math.max(32, Math.round(artboard.height * sampleScale));

  const c = document.createElement("canvas");
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.scale(sampleScale, sampleScale);

  paintFill(ctx, artboard.background, artboard.width, artboard.height);

  const artNodes = nodes.filter((n) => n.artboardId === artboard.id && !n.hidden);
  for (const n of artNodes) {
    if (n.id === targetNode.id) break; // Stop strictly below the target foreground node!
    ctx.save();
    ctx.globalAlpha = n.opacity ?? 1;
    ctx.translate(n.x + n.width / 2, n.y + n.height / 2);
    if (n.rotation) ctx.rotate((n.rotation * Math.PI) / 180);
    ctx.translate(-n.width / 2, -n.height / 2);

    if (n.type === "image" && (n.retouchedSrc || n.src)) {
      const img = await loadImgQuick(n.retouchedSrc || n.src || "");
      if (img) ctx.drawImage(img, 0, 0, n.width, n.height);
    } else if (n.type === "rect" || n.type === "circle") {
      paintFill(ctx, n.fill, n.width, n.height);
    }
    ctx.restore();
  }

  // Sample region around/behind targetNode expanded slightly (+18%) to include rim atmosphere
  const padX = targetNode.width * 0.16;
  const padY = targetNode.height * 0.16;
  const region = {
    x: (targetNode.x - padX) * sampleScale,
    y: (targetNode.y - padY) * sampleScale,
    w: (targetNode.width + padX * 2) * sampleScale,
    h: (targetNode.height + padY * 2) * sampleScale,
  };

  return analyzeBackdropCanvas(c, region, `Background ${artboard.name}`);
}

/**
 * Adobe-style Harmonize Pixel Engine:
 * Matches foreground subject's black/white point, tonal contrast, white-balance color cast,
 * vertical sky/ground ambient bounce, and real silhouette edge light-wrap to the backdrop.
 */
export function applyHarmonizeToImageData(
  imgData: ImageData,
  settings?: PhotoHarmonizeSettings
): void {
  if (!settings || !settings.enabled) return;
  const mixStrength = Math.max(0, Math.min(1, settings.strength / 100));
  if (mixStrength < 0.01) return;

  const profile = settings.backdropProfile || HARMONIZE_SCENE_PRESETS[2].profile;
  const px = imgData.data;
  const w = imgData.width;
  const h = imgData.height;
  const n = w * h;

  // 1. Measure Foreground Lab stats (excluding transparent background)
  const L = new Float32Array(n);
  const A = new Float32Array(n);
  const B = new Float32Array(n);

  let fgSumL = 0,
    fgSumA = 0,
    fgSumB = 0,
    fgCount = 0;
  let fgMinL = 100,
    fgMaxL = 0;

  for (let i = 0; i < n; i++) {
    const idx = i * 4;
    if (px[idx + 3] < 24) continue;
    const [lVal, aVal, bVal] = rgbToLabFast(px[idx], px[idx + 1], px[idx + 2]);
    L[i] = lVal;
    A[i] = aVal;
    B[i] = bVal;
    fgSumL += lVal;
    fgSumA += aVal;
    fgSumB += bVal;
    if (lVal < fgMinL) fgMinL = lVal;
    if (lVal > fgMaxL) fgMaxL = lVal;
    fgCount++;
  }

  if (fgCount < 16) return;

  const fgMeanL = fgSumL / fgCount;
  const fgMeanA = fgSumA / fgCount;
  const fgMeanB = fgSumB / fgCount;

  let varL = 0;
  for (let i = 0; i < n; i++) {
    if (px[i * 4 + 3] < 24) continue;
    const d = L[i] - fgMeanL;
    varL += d * d;
  }
  const fgStdL = Math.max(8, Math.sqrt(varL / fgCount));

  // Optional custom tint override shifted in Lab
  let targetA = profile.meanLab[1];
  let targetB = profile.meanLab[2];
  if (settings.customTint) {
    const ct = hexToRgb(settings.customTint);
    const ctLab = rgbToLabFast(ct.r, ct.g, ct.b);
    targetA = targetA * 0.4 + ctLab[1] * 0.6;
    targetB = targetB * 0.4 + ctLab[2] * 0.6;
  }

  const colorAmt = Math.max(0, Math.min(1, settings.colorMatch / 100)) * mixStrength;
  const toneAmt = Math.max(0, Math.min(1, settings.toneMatch / 100)) * mixStrength;
  const wrapAmt = Math.max(0, Math.min(1, settings.lightWrap / 100)) * mixStrength;

  // 2. Fast inward distance map from transparent boundary (for real Edge Light-Wrap)
  let edgeDist: Float32Array | null = null;
  const wrapRadius = Math.max(4, Math.min(18, Math.round(Math.min(w, h) * 0.022)));
  if (wrapAmt > 0.02) {
    edgeDist = new Float32Array(n);
    const INF = wrapRadius + 10;
    let hasTransparency = false;
    for (let i = 0; i < n; i++) {
      const a = px[i * 4 + 3];
      if (a < 210) {
        edgeDist[i] = 0;
        hasTransparency = true;
      } else {
        edgeDist[i] = INF;
      }
    }
    if (hasTransparency) {
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const p = row + x;
          let d = edgeDist[p];
          if (d === 0) continue;
          if (x > 0) d = Math.min(d, edgeDist[p - 1] + 1);
          if (y > 0) d = Math.min(d, edgeDist[p - w] + 1);
          edgeDist[p] = d;
        }
      }
      for (let y = h - 1; y >= 0; y--) {
        const row = y * w;
        for (let x = w - 1; x >= 0; x--) {
          const p = row + x;
          let d = edgeDist[p];
          if (d === 0) continue;
          if (x < w - 1) d = Math.min(d, edgeDist[p + 1] + 1);
          if (y < h - 1) d = Math.min(d, edgeDist[p + w] + 1);
          edgeDist[p] = d > INF ? INF : d;
        }
      }
    } else {
      // Fallback soft perimeter vignette light-wrap for non-cutout photos
      for (let y = 0; y < h; y++) {
        const dy = Math.min(y, h - 1 - y);
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const dx = Math.min(x, w - 1 - x);
          edgeDist[row + x] = Math.min(dx, dy) * 0.45;
        }
      }
    }
  }

  // Compute safe target shadow floor & contrast scale
  const targetBlackL = Math.max(0, Math.min(34, profile.p05L * 0.65));
  const lScale = Math.max(0.76, Math.min(1.24, 0.72 + (profile.stdLab[0] / fgStdL) * 0.28));
  const targetMeanL = fgMeanL * 0.62 + profile.meanLab[0] * 0.38;

  // 3. Apply Harmonize per pixel
  for (let y = 0; y < h; y++) {
    const ny = y / Math.max(1, h - 1);
    // Vertical backdrop ambient color (top sky vs bottom ground bounce)
    const ambR = profile.topRgb[0] * (1 - ny) + profile.bottomRgb[0] * ny;
    const ambG = profile.topRgb[1] * (1 - ny) + profile.bottomRgb[1] * ny;
    const ambB = profile.topRgb[2] * (1 - ny) + profile.bottomRgb[2] * ny;

    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      const idx = i * 4;
      if (px[idx + 3] < 8) continue;

      const curL = L[i];
      const curA = A[i];
      const curB = B[i];

      // A. Tonal match: shadow floor lift + dynamic contrast alignment
      let nextL = curL;
      if (toneAmt > 0.01) {
        const stretchedL = targetMeanL + (curL - fgMeanL) * lScale;
        const flooredL = Math.max(targetBlackL + stretchedL * (1 - targetBlackL / 115), stretchedL);
        nextL = curL * (1 - toneAmt) + Math.max(0, Math.min(100, flooredL)) * toneAmt;
      }

      // B. Color temperature & tint transfer (Reinhard chromatic shift with skin-tone guard)
      let nextA = curA;
      let nextB = curB;
      if (colorAmt > 0.01) {
        // Gentle shift preserves authentic subject identity while matching scene atmosphere
        const isSkin = curA > 5 && curA < 30 && curB > 7 && curB < 34 && curL > 34 && curL < 86;
        const skinDamp = isSkin ? 0.42 : 0.72;
        const deltaA = Math.max(-26, Math.min(26, (targetA - fgMeanA * 0.55) * 0.65));
        const deltaB = Math.max(-26, Math.min(26, (targetB - fgMeanB * 0.55) * 0.65));
        nextA = curA + deltaA * colorAmt * skinDamp;
        nextB = curB + deltaB * colorAmt * skinDamp;
      }

      let [outR, outG, outB] = labToRgbFast(nextL, nextA, nextB);

      // Blend subtle environmental tint toward highlights/shadows
      if (colorAmt > 0.05) {
        const shadowW = Math.max(0, 1 - nextL / 55);
        const tintMix = colorAmt * 0.14;
        outR = outR * (1 - tintMix) + (ambR * 0.65 + profile.shadowRgb[0] * 0.35 * shadowW + outR * 0.35) * tintMix;
        outG = outG * (1 - tintMix) + (ambG * 0.65 + profile.shadowRgb[1] * 0.35 * shadowW + outG * 0.35) * tintMix;
        outB = outB * (1 - tintMix) + (ambB * 0.65 + profile.shadowRgb[2] * 0.35 * shadowW + outB * 0.35) * tintMix;
      }

      // C. Directional Edge Light-Wrap (melts hair/rim into backdrop glow!)
      if (edgeDist && wrapAmt > 0.02) {
        const dist = edgeDist[i];
        if (dist < wrapRadius) {
          const edgeFactor = Math.pow(1 - dist / wrapRadius, 1.65) * wrapAmt * 0.68;
          // Screen-blend backdrop highlight & local top/bottom color at edge
          const wrapR = profile.highlightRgb[0] * 0.65 + ambR * 0.35;
          const wrapG = profile.highlightRgb[1] * 0.65 + ambG * 0.35;
          const wrapB = profile.highlightRgb[2] * 0.65 + ambB * 0.35;

          const scrR = 255 - ((255 - outR) * (255 - wrapR)) / 255;
          const scrG = 255 - ((255 - outG) * (255 - wrapG)) / 255;
          const scrB = 255 - ((255 - outB) * (255 - wrapB)) / 255;

          outR = outR * (1 - edgeFactor) + scrR * edgeFactor;
          outG = outG * (1 - edgeFactor) + scrG * edgeFactor;
          outB = outB * (1 - edgeFactor) + scrB * edgeFactor;
        }
      }

      px[idx] = clamp255(Math.round(outR));
      px[idx + 1] = clamp255(Math.round(outG));
      px[idx + 2] = clamp255(Math.round(outB));
    }
  }
}

/**
 * Interactive 2.5D Surface Normal + Blinn-Phong + Rim Relight Engine
 */
export function applyRelightToImageData(
  imgData: ImageData,
  settings?: PhotoRelightSettings
): void {
  if (!settings || !settings.enabled) return;

  const cfg = { ...DEFAULT_PHOTO_RELIGHT, ...settings };
  const px = imgData.data;
  const w = imgData.width;
  const h = imgData.height;
  const n = w * h;

  // 1. Luminance field + 3x3 smoothing to keep surface normals silky & noise-free
  const lumRaw = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const idx = i * 4;
    lumRaw[i] = (0.299 * px[idx] + 0.587 * px[idx + 1] + 0.114 * px[idx + 2]) / 255;
  }

  const lum = new Float32Array(lumRaw);
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const p = row + x;
      lum[p] =
        (lumRaw[p - w - 1] +
          lumRaw[p - w] * 2 +
          lumRaw[p - w + 1] +
          lumRaw[p - 1] * 2 +
          lumRaw[p] * 4 +
          lumRaw[p + 1] * 2 +
          lumRaw[p + w - 1] +
          lumRaw[p + w] * 2 +
          lumRaw[p + w + 1]) /
        16;
    }
  }

  // Alpha center-of-mass for cutout-aware 3D dome curvature
  let cxSum = 0,
    cySum = 0,
    alphaSum = 0;
  for (let y = 0; y < h; y += 2) {
    const row = y * w;
    for (let x = 0; x < w; x += 2) {
      const a = px[(row + x) * 4 + 3] / 255;
      if (a > 0.1) {
        cxSum += x * a;
        cySum += y * a;
        alphaSum += a;
      }
    }
  }
  const subjCx = alphaSum > 1 ? cxSum / alphaSum : w * 0.5;
  const subjCy = alphaSum > 1 ? cySum / alphaSum : h * 0.5;
  const invRadX = 1 / Math.max(16, w * 0.48);
  const invRadY = 1 / Math.max(16, h * 0.48);

  const keyRgb = hexToRgb(cfg.keyColor || "#FFF2DF");
  const rimRgb = hexToRgb(cfg.rimColor || "#7DD3FC");
  const keyKr = keyRgb.r / 255;
  const keyKg = keyRgb.g / 255;
  const keyKb = keyRgb.b / 255;
  const rimRr = rimRgb.r / 255;
  const rimRg = rimRgb.g / 255;
  const rimRb = rimRgb.b / 255;

  const keyPower = Math.max(0, cfg.keyIntensity / 100);
  const reliefGain = (cfg.relief / 100) * 3.8;
  const ambientBase = Math.max(0.18, 1 + cfg.ambient / 100);
  const softSpread = Math.max(0.25, (cfg.softness / 100) * 2.1);

  const rimRad = ((cfg.rimAngle || 215) * Math.PI) / 180;
  const rimDirX = Math.cos(rimRad);
  const rimDirY = Math.sin(rimRad);
  const rimPower = cfg.rimEnabled ? Math.max(0, cfg.rimIntensity / 100) : 0;

  for (let y = 0; y < h; y++) {
    const pyNorm = (y - subjCy) * invRadY;
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const p = row + x;
      const idx = p * 4;
      const alphaByte = px[idx + 3];
      if (alphaByte < 8) continue;

      const pxNorm = (x - subjCx) * invRadX;

      // Micro-contour Sobel slope from smoothed luminance
      let gx = 0;
      let gy = 0;
      if (x > 0 && x < w - 1 && y > 0 && y < h - 1) {
        gx =
          -lum[p - w - 1] +
          lum[p - w + 1] -
          2 * lum[p - 1] +
          2 * lum[p + 1] -
          lum[p + w - 1] +
          lum[p + w + 1];
        gy =
          -lum[p - w - 1] -
          2 * lum[p - w] -
          lum[p - w + 1] +
          lum[p + w - 1] +
          2 * lum[p + w] +
          lum[p + w + 1];
      }

      // Blend macro 3D elliptical subject dome with local micro-relief normal
      const domeX = Math.max(-0.85, Math.min(0.85, pxNorm * 0.72));
      const domeY = Math.max(-0.85, Math.min(0.85, pyNorm * 0.72));
      let nx = domeX - gx * reliefGain;
      let ny = domeY - gy * reliefGain;
      let nz = Math.max(0.24, 1.0 - 0.35 * (domeX * domeX + domeY * domeY));
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;

      // Key spotlight vector from 3D light position to surface point
      const lxRaw = cfg.lightX - pxNorm * 0.55;
      const lyRaw = cfg.lightY - pyNorm * 0.55;
      const lzRaw = cfg.lightZ;
      const lDist = Math.hypot(lxRaw, lyRaw, lzRaw) || 1;
      const lx = lxRaw / lDist;
      const ly = lyRaw / lDist;
      const lz = lzRaw / lDist;

      // Angular & radial falloff (softbox vs tight studio spot)
      const radialDist = Math.hypot(cfg.lightX - pxNorm * 0.72, cfg.lightY - pyNorm * 0.72);
      const spotAtten = Math.exp(-(radialDist * radialDist) / (softSpread * softSpread));

      // Lambertian diffuse + Blinn-Phong specular highlight (view vector V = (0,0,1))
      const ndotl = Math.max(0, nx * lx + ny * ly + nz * lz);
      const hx = lx;
      const hy = ly;
      const hz = lz + 1;
      const hLen = Math.hypot(hx, hy, hz) || 1;
      const ndoth = Math.max(0, (nx * hx + ny * hy + nz * hz) / hLen);
      const spec = Math.pow(ndoth, 14) * 0.24 * keyPower * spotAtten;

      const diffBoost = ndotl * keyPower * spotAtten * 1.15;

      // Ambient + Diffuse illumination per channel with highlight compression shoulder
      let multR = ambientBase + diffBoost * keyKr;
      let multG = ambientBase + diffBoost * keyKg;
      let multB = ambientBase + diffBoost * keyKb;

      let rOut = px[idx] * multR + spec * keyRgb.r;
      let gOut = px[idx + 1] * multG + spec * keyRgb.g;
      let bOut = px[idx + 2] * multB + spec * keyRgb.b;

      // Secondary Rim / Backlight (Fresnel edge catch + alpha silhouette boost)
      if (rimPower > 0.01) {
        const edgeRim = Math.pow(Math.max(0, 1 - nz), 1.9);
        const dirAlign = Math.max(0, nx * rimDirX + ny * rimDirY + 0.35);
        // Check quick 2px neighborhood alpha drop for razor-crisp silhouette rim light on cutouts
        let alphaEdge = 0;
        if (x > 2 && x < w - 3 && y > 2 && y < h - 3) {
          const minNbrA = Math.min(
            px[(p - 2) * 4 + 3],
            px[(p + 2) * 4 + 3],
            px[(p - w * 2) * 4 + 3],
            px[(p + w * 2) * 4 + 3]
          );
          if (minNbrA < alphaByte - 30) {
            alphaEdge = (alphaByte - minNbrA) / 255;
          }
        }
        const rimAmt = Math.min(1, (edgeRim * 0.85 + alphaEdge * 0.7) * dirAlign) * rimPower * 0.85;
        if (rimAmt > 0.005) {
          rOut = rOut * (1 - rimAmt * 0.25) + (px[idx] * 0.35 + rimRr * 210) * rimAmt;
          gOut = gOut * (1 - rimAmt * 0.25) + (px[idx + 1] * 0.35 + rimRg * 210) * rimAmt;
          bOut = bOut * (1 - rimAmt * 0.25) + (px[idx + 2] * 0.35 + rimRb * 210) * rimAmt;
        }
      }

      // Soft photographic highlight rolloff above 225 so bright lights never turn chalky
      if (rOut > 225) rOut = 225 + ((rOut - 225) * 30) / (30 + (rOut - 225));
      if (gOut > 225) gOut = 225 + ((gOut - 225) * 30) / (30 + (gOut - 225));
      if (bOut > 225) bOut = 225 + ((bOut - 225) * 30) / (30 + (bOut - 225));

      px[idx] = clamp255(Math.round(rOut));
      px[idx + 1] = clamp255(Math.round(gOut));
      px[idx + 2] = clamp255(Math.round(bOut));
    }
  }
}
