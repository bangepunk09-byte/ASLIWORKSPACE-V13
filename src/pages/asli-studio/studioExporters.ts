import { jsPDF } from "jspdf";
import JSZip from "jszip";
import DOMPurify from "dompurify";
import { fileUrl } from "../../lib/api";
import type {
  Artboard,
  DocumentProjectData,
  FillStyle,
  GraphicNode,
  PresentationSlide,
} from "./studioTypes";
import { hasPhotoAdjustments, renderAdjustedPhotoCanvas } from "./modules/photoPixelEngine";

export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function escapeXml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function sanitizeSvgBodyFragment(rawBody: string): string {
  const wrapped = `<svg xmlns="http://www.w3.org/2000/svg">${rawBody || ""}</svg>`;
  const clean = DOMPurify.sanitize(wrapped, {
    USE_PROFILES: { svg: true, svgFilters: true },
  });
  const match = clean.match(/^<svg[^>]*>([\s\S]*)<\/svg>$/i);
  return match ? match[1] : "";
}

function buildVectorIconSvgMarkup(
  node: GraphicNode,
  gradId: string,
  widthPx: number,
  heightPx: number
): string {
  const safeBody = sanitizeSvgBodyFragment(node.svgBody || "");
  const viewBox = escapeXml(node.svgViewBox || "0 0 24 24");
  const isGrad = node.fill?.type === "linear" || node.fill?.type === "radial";
  const solidColor = escapeXml(node.fill?.color || "#0F172A");

  let defs = "";
  let paintValue = solidColor;
  if (isGrad) {
    const from = escapeXml(node.fill?.gradientFrom || node.fill?.color || "#FF5364");
    const to = escapeXml(node.fill?.gradientTo || "#1E293B");
    if (node.fill?.type === "linear") {
      const rad = (((node.fill?.gradientAngle ?? 135) - 90) * Math.PI) / 180;
      const x1 = (50 - Math.cos(rad) * 50).toFixed(1);
      const y1 = (50 - Math.sin(rad) * 50).toFixed(1);
      const x2 = (50 + Math.cos(rad) * 50).toFixed(1);
      const y2 = (50 + Math.sin(rad) * 50).toFixed(1);
      defs = `<defs><linearGradient id="${gradId}" x1="${x1}%" y1="${y1}%" x2="${x2}%" y2="${y2}%"><stop offset="0%" stop-color="${from}"/><stop offset="100%" stop-color="${to}"/></linearGradient></defs>`;
    } else {
      defs = `<defs><radialGradient id="${gradId}" cx="50%" cy="50%" r="65%"><stop offset="0%" stop-color="${from}"/><stop offset="100%" stop-color="${to}"/></radialGradient></defs>`;
    }
    paintValue = `url(#${gradId})`;
  }

  const isPattern = /<pattern\b/i.test(safeBody);
  const aspectAttr = isPattern ? ' preserveAspectRatio="xMidYMid slice"' : "";
  const coloredBody = safeBody.replace(/currentColor/gi, paintValue);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.max(1, Math.round(widthPx))}" height="${Math.max(1, Math.round(heightPx))}" viewBox="${viewBox}"${aspectAttr} fill="${paintValue}" color="${solidColor}">${defs}${coloredBody}</svg>`;
}

function resolveStudioSrc(raw?: string): string {
  if (!raw) return "";
  if (raw.startsWith("data:") || raw.startsWith("blob:") || raw.startsWith("http://") || raw.startsWith("https://")) {
    return raw;
  }
  return fileUrl(raw);
}

function loadImageSafe(rawSrc: string): Promise<HTMLImageElement | null> {
  const src = resolveStudioSrc(rawSrc);
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function applyCanvasFill(
  ctx: CanvasRenderingContext2D,
  fill: FillStyle | undefined,
  w: number,
  h: number
): string | CanvasGradient {
  if (!fill) return "#0F172A";
  if (fill.type === "linear") {
    // Match CSS linear-gradient angle convention (0deg = bottom-to-top, 90deg = left-to-right, 135deg = TL-to-BR)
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
    return g;
  }
  if (fill.type === "radial") {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.65);
    g.addColorStop(0, fill.gradientFrom || fill.color || "#FF5364");
    g.addColorStop(1, fill.gradientTo || "#0F172A");
    return g;
  }
  return fill.color || "#0F172A";
}

function drawPolygonPath(ctx: CanvasRenderingContext2D, w: number, h: number, sides: number, scaleRatio = 1) {
  const cx = w / 2;
  const cy = h / 2;
  const rx = (w / 2) * scaleRatio;
  const ry = (h / 2) * scaleRatio;
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = (i * 2 * Math.PI) / sides - Math.PI / 2;
    const px = cx + rx * Math.cos(a);
    const py = cy + ry * Math.sin(a);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawStarMaskPath(ctx: CanvasRenderingContext2D, w: number, h: number, points = 5) {
  const cx = w / 2;
  const cy = h / 2;
  const outerR = Math.min(w, h) / 2;
  const innerR = outerR * 0.44;
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / points - Math.PI / 2;
    const px = cx + r * Math.cos(a);
    const py = cy + r * Math.sin(a);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawStarNodePath(ctx: CanvasRenderingContext2D, w: number, h: number, points = 5) {
  // Matches SVG viewBox="0 0 100 100" preserveAspectRatio="none" with outer=48, inner=21
  const cx = w / 2;
  const cy = h / 2;
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const ratio = i % 2 === 0 ? 0.48 : 0.21;
    const a = (i * Math.PI) / points - Math.PI / 2;
    const px = cx + w * ratio * Math.cos(a);
    const py = cy + h * ratio * Math.sin(a);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function transformText(text: string, mode?: GraphicNode["textTransform"]): string {
  if (mode === "uppercase") return text.toUpperCase();
  if (mode === "lowercase") return text.toLowerCase();
  if (mode === "capitalize") return text.replace(/\b\w/g, (c) => c.toUpperCase());
  return text;
}

function buildMaskClipPath(ctx: CanvasRenderingContext2D, mask: GraphicNode) {
  if (mask.type === "circle") {
    ctx.beginPath();
    ctx.ellipse(mask.width / 2, mask.height / 2, mask.width / 2, mask.height / 2, 0, 0, Math.PI * 2);
  } else if (mask.type === "polygon") {
    drawPolygonPath(ctx, mask.width, mask.height, Math.max(3, mask.polygonSides ?? 6), 1);
  } else if (mask.type === "star") {
    drawStarMaskPath(ctx, mask.width, mask.height, 5);
  } else if (mask.type === "path" && mask.points && mask.points.length >= 3) {
    ctx.beginPath();
    mask.points.forEach((pt, idx) => {
      const px = pt.x * mask.width;
      const py = pt.y * mask.height;
      if (idx === 0) ctx.moveTo(px, py);
      else if (pt.cx !== undefined && pt.cy !== undefined) {
        ctx.quadraticCurveTo(pt.cx * mask.width, pt.cy * mask.height, px, py);
      } else {
        ctx.lineTo(px, py);
      }
    });
    ctx.closePath();
  } else {
    const r = Math.min(mask.cornerRadius ?? 0, mask.width / 2, mask.height / 2);
    ctx.beginPath();
    ctx.roundRect(0, 0, mask.width, mask.height, r);
  }
}

async function ensureArtboardFontsLoaded(artNodes: GraphicNode[]): Promise<void> {
  if (typeof document === "undefined" || !("fonts" in document) || !document.fonts) return;
  const specs = new Set<string>();
  for (const n of artNodes) {
    if (n.type !== "text") continue;
    const fStyle = n.fontStyle || "normal";
    const fWeight = n.fontWeight || 700;
    const fSize = Math.max(12, n.fontSize || 48);
    const fFamily = n.fontFamily || "DM Sans";
    specs.add(`${fStyle} ${fWeight} ${fSize}px "${fFamily}"`);
  }
  const loadTasks = Array.from(specs).map((spec) => document.fonts.load(spec).catch(() => []));
  const timeout = new Promise<void>((res) => setTimeout(res, 2500));
  await Promise.race([
    Promise.allSettled([...loadTasks, document.fonts.ready]).then(() => undefined),
    timeout,
  ]);
}

function measureTextWithSpacing(ctx: CanvasRenderingContext2D, text: string, letterSpacing: number): number {
  if (!text) return 0;
  const chars = Array.from(text);
  if (!letterSpacing || chars.length <= 1) {
    return ctx.measureText(text).width;
  }
  let total = 0;
  for (let i = 0; i < chars.length; i++) {
    total += ctx.measureText(chars[i]).width;
    if (i < chars.length - 1) total += letterSpacing;
  }
  return total;
}

function drawTextWithSpacing(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  align: CanvasTextAlign,
  letterSpacing: number,
  mode: "fill" | "stroke"
) {
  if (!text) return;
  const chars = Array.from(text);
  if (!letterSpacing || chars.length <= 1) {
    ctx.textAlign = align;
    if (mode === "stroke") ctx.strokeText(text, x, y);
    else ctx.fillText(text, x, y);
    return;
  }

  const totalW = measureTextWithSpacing(ctx, text, letterSpacing);
  let cursorX = x;
  if (align === "center") cursorX = x - totalW / 2;
  else if (align === "right" || align === "end") cursorX = x - totalW;

  const prevAlign = ctx.textAlign;
  ctx.textAlign = "left";
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (mode === "stroke") ctx.strokeText(ch, cursorX, y);
    else ctx.fillText(ch, cursorX, y);
    cursorX += ctx.measureText(ch).width + letterSpacing;
  }
  ctx.textAlign = prevAlign;
}

function wrapCanvasTextLines(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  maxWidth: number,
  letterSpacing: number
): { lines: string[]; wrapped: boolean; maxLineWidth: number } {
  const safeMaxW = Math.max(12, maxWidth);
  const paragraphs = rawText.split("\n");
  const lines: string[] = [];
  let wrapped = false;

  const breakLongWord = (word: string) => {
    const chars = Array.from(word);
    let buf = "";
    for (const ch of chars) {
      const next = buf + ch;
      if (buf && measureTextWithSpacing(ctx, next, letterSpacing) > safeMaxW + 0.5) {
        lines.push(buf);
        wrapped = true;
        buf = ch;
      } else {
        buf = next;
      }
    }
    return buf;
  };

  for (const para of paragraphs) {
    if (para === "") {
      lines.push("");
      continue;
    }
    const tokens = para.split(/(\s+)/).filter((t) => t.length > 0);
    let current = "";

    for (const token of tokens) {
      const isSpace = /^\s+$/.test(token);
      if (!current && isSpace) {
        current = token;
        continue;
      }
      const candidate = current + token;
      if (measureTextWithSpacing(ctx, candidate, letterSpacing) <= safeMaxW + 0.5) {
        current = candidate;
      } else if (current) {
        lines.push(current.replace(/\s+$/, ""));
        wrapped = true;
        if (isSpace) {
          current = "";
        } else if (measureTextWithSpacing(ctx, token, letterSpacing) > safeMaxW + 0.5) {
          current = breakLongWord(token);
        } else {
          current = token;
        }
      } else {
        current = breakLongWord(token);
      }
    }
    lines.push(current);
  }

  let maxLineWidth = 0;
  for (const ln of lines) {
    const w = measureTextWithSpacing(ctx, ln, letterSpacing);
    if (w > maxLineWidth) maxLineWidth = w;
  }

  return { lines, wrapped, maxLineWidth };
}

function drawCurvedCanvasText(
  ctx: CanvasRenderingContext2D,
  node: GraphicNode,
  fillStyle: string | CanvasGradient
) {
  const curve = node.textCurve || 0;
  const w = Math.max(120, node.width);
  const h = Math.max(60, node.height);
  const midY = h / 2;
  const ctrlY = midY - curve * 1.3;
  const x0 = 8;
  const y0 = midY;
  const x1 = w / 2;
  const y1 = ctrlY;
  const x2 = w - 8;
  const y2 = midY;

  const evalQuad = (t: number) => {
    const mt = 1 - t;
    const x = mt * mt * x0 + 2 * mt * t * x1 + t * t * x2;
    const y = mt * mt * y0 + 2 * mt * t * y1 + t * t * y2;
    const dx = 2 * mt * (x1 - x0) + 2 * t * (x2 - x1);
    const dy = 2 * mt * (y1 - y0) + 2 * t * (y2 - y1);
    return { x, y, angle: Math.atan2(dy, dx) };
  };

  const samples = 140;
  const arcTable: { t: number; s: number }[] = [{ t: 0, s: 0 }];
  let totalArc = 0;
  let prev = evalQuad(0);
  for (let i = 1; i <= samples; i++) {
    const t = i / samples;
    const pt = evalQuad(t);
    totalArc += Math.hypot(pt.x - prev.x, pt.y - prev.y);
    arcTable.push({ t, s: totalArc });
    prev = pt;
  }

  const tAtDist = (dist: number) => {
    const clamped = Math.max(0, Math.min(totalArc, dist));
    let lo = 0;
    let hi = arcTable.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (arcTable[mid].s < clamped) lo = mid;
      else hi = mid;
    }
    const a = arcTable[lo];
    const b = arcTable[hi];
    const frac = b.s > a.s ? (clamped - a.s) / (b.s - a.s) : 0;
    return a.t + frac * (b.t - a.t);
  };

  const fSize = node.fontSize || 36;
  const fWeight = node.fontWeight || 700;
  const fStyle = node.fontStyle || "normal";
  const fFamily = node.fontFamily || "DM Sans";
  const letterSpacing = node.letterSpacing || 0;
  ctx.font = `${fStyle} ${fWeight} ${fSize}px "${fFamily}", "DM Sans", sans-serif`;
  ctx.fillStyle = fillStyle;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "center";

  const text = transformText(node.text || "Curved Text", node.textTransform);
  const chars = Array.from(text);
  const totalW = measureTextWithSpacing(ctx, text, letterSpacing);
  let dist = (totalArc - totalW) / 2;

  for (const ch of chars) {
    const cw = ctx.measureText(ch).width;
    const t = tAtDist(dist + cw / 2);
    const pt = evalQuad(t);
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate(pt.angle);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    dist += cw + letterSpacing;
  }
}

// ======================================================
// 1. GRAPHIC DESIGN ARTBOARD RENDERER & EXPORTERS
// ======================================================
export async function renderArtboardToCanvas(
  artboard: Artboard,
  nodes: GraphicNode[],
  options: { scale?: number; transparentBg?: boolean } = {}
): Promise<HTMLCanvasElement> {
  const scale = Math.max(0.5, Math.min(3, options.scale ?? 1));
  const artNodes = nodes.filter((n) => n.artboardId === artboard.id && !n.hidden);

  await ensureArtboardFontsLoaded(artNodes);

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(artboard.width * scale);
  canvas.height = Math.round(artboard.height * scale);
  const mainCtx = canvas.getContext("2d")!;
  mainCtx.scale(scale, scale);

  if (!options.transparentBg) {
    mainCtx.fillStyle = applyCanvasFill(mainCtx, artboard.background, artboard.width, artboard.height);
    mainCtx.fillRect(0, 0, artboard.width, artboard.height);
  }

  const usedMaskIds = new Set(artNodes.map((n) => n.clippedToId).filter(Boolean) as string[]);

  for (const node of artNodes) {
    if (node.isMask && usedMaskIds.has(node.id)) continue;

    const iconMaskNode =
      node.clippedToId
        ? nodes.find((n) => n.id === node.clippedToId && n.artboardId === artboard.id && n.type === "icon" && Boolean(n.svgBody))
        : undefined;

    let offCanvas: HTMLCanvasElement | null = null;
    let ctx: CanvasRenderingContext2D = mainCtx;
    if (iconMaskNode) {
      offCanvas = document.createElement("canvas");
      offCanvas.width = canvas.width;
      offCanvas.height = canvas.height;
      ctx = offCanvas.getContext("2d")!;
      ctx.scale(scale, scale);
    }

    ctx.save();

    if (node.clippedToId && !iconMaskNode) {
      const maskNode = nodes.find((n) => n.id === node.clippedToId && n.artboardId === artboard.id);
      if (maskNode) {
        ctx.translate(maskNode.x + maskNode.width / 2, maskNode.y + maskNode.height / 2);
        if (maskNode.rotation) ctx.rotate((maskNode.rotation * Math.PI) / 180);
        ctx.scale(maskNode.flipX ? -1 : 1, maskNode.flipY ? -1 : 1);
        ctx.translate(-maskNode.width / 2, -maskNode.height / 2);
        buildMaskClipPath(ctx, maskNode);
        ctx.clip();
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
      }
    }

    ctx.globalAlpha = iconMaskNode ? (node.opacity ?? 1) : (node.opacity ?? 1);
    ctx.globalCompositeOperation = iconMaskNode ? "source-over" : (node.blendMode || "source-over");
    ctx.translate(node.x + node.width / 2, node.y + node.height / 2);
    if (node.rotation) ctx.rotate((node.rotation * Math.PI) / 180);
    ctx.scale(node.flipX ? -1 : 1, node.flipY ? -1 : 1);
    ctx.translate(-node.width / 2, -node.height / 2);

    const applyShadow = () => {
      if (node.shadowEnabled) {
        ctx.shadowColor = node.shadowColor || "rgba(0,0,0,0.35)";
        ctx.shadowBlur = node.shadowBlur ?? 18;
        ctx.shadowOffsetX = node.shadowOffsetX ?? 0;
        ctx.shadowOffsetY = node.shadowOffsetY ?? 8;
      } else {
        ctx.shadowColor = "transparent";
        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
      }
    };
    const clearShadow = () => {
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
    };

    applyShadow();

    if (node.strokeStyle === "dashed") ctx.setLineDash([12, 8]);
    else if (node.strokeStyle === "dotted") ctx.setLineDash([3, 7]);
    else ctx.setLineDash([]);

    const fillStyle = applyCanvasFill(ctx, node.fill, node.width, node.height);

    const isOutsideStroke = node.strokePosition === "outside";

    if (node.type === "rect") {
      const r = Math.min(node.cornerRadius ?? 0, node.width / 2, node.height / 2);
      ctx.beginPath();
      ctx.roundRect(0, 0, node.width, node.height, r);
      ctx.fillStyle = fillStyle;
      ctx.fill();
      if (node.strokeWidth && node.strokeColor) {
        clearShadow();
        const sw = node.strokeWidth;
        const offset = isOutsideStroke ? -sw / 2 : sw / 2;
        ctx.beginPath();
        ctx.roundRect(
          offset,
          offset,
          Math.max(0, node.width - offset * 2),
          Math.max(0, node.height - offset * 2),
          Math.max(0, r - offset)
        );
        ctx.strokeStyle = node.strokeColor;
        ctx.lineWidth = sw;
        ctx.stroke();
      }
    } else if (node.type === "circle") {
      ctx.beginPath();
      ctx.ellipse(node.width / 2, node.height / 2, node.width / 2, node.height / 2, 0, 0, Math.PI * 2);
      ctx.fillStyle = fillStyle;
      ctx.fill();
      if (node.strokeWidth && node.strokeColor) {
        clearShadow();
        const sw = node.strokeWidth;
        const offset = isOutsideStroke ? -sw / 2 : sw / 2;
        ctx.beginPath();
        ctx.ellipse(
          node.width / 2,
          node.height / 2,
          Math.max(0, node.width / 2 - offset),
          Math.max(0, node.height / 2 - offset),
          0,
          0,
          Math.PI * 2
        );
        ctx.strokeStyle = node.strokeColor;
        ctx.lineWidth = sw;
        ctx.stroke();
      }
    } else if (node.type === "polygon") {
      drawPolygonPath(ctx, node.width, node.height, Math.max(3, node.polygonSides ?? 6), 0.96);
      if (isOutsideStroke && node.strokeWidth && node.strokeColor) {
        clearShadow();
        ctx.strokeStyle = node.strokeColor;
        ctx.lineWidth = node.strokeWidth * 2;
        ctx.lineJoin = "round";
        ctx.stroke();
        applyShadow();
      }
      ctx.fillStyle = fillStyle;
      ctx.fill();
      if (!isOutsideStroke && node.strokeWidth && node.strokeColor) {
        clearShadow();
        ctx.strokeStyle = node.strokeColor;
        ctx.lineWidth = node.strokeWidth;
        ctx.lineJoin = "round";
        ctx.stroke();
      }
    } else if (node.type === "star") {
      drawStarNodePath(ctx, node.width, node.height, 5);
      if (isOutsideStroke && node.strokeWidth && node.strokeColor) {
        clearShadow();
        ctx.strokeStyle = node.strokeColor;
        ctx.lineWidth = node.strokeWidth * 2;
        ctx.lineJoin = "round";
        ctx.stroke();
        applyShadow();
      }
      ctx.fillStyle = fillStyle;
      ctx.fill();
      if (!isOutsideStroke && node.strokeWidth && node.strokeColor) {
        clearShadow();
        ctx.strokeStyle = node.strokeColor;
        ctx.lineWidth = node.strokeWidth;
        ctx.lineJoin = "round";
        ctx.stroke();
      }
    } else if (node.type === "line" || node.type === "arrow") {
      const sc = node.strokeColor || node.fill?.color || "#FF5364";
      const sw = Math.max(2, node.strokeWidth || 5);
      ctx.beginPath();
      ctx.moveTo(4, node.height / 2);
      ctx.lineTo(Math.max(4, node.width - 4), node.height / 2);
      ctx.strokeStyle = sc;
      ctx.lineWidth = sw;
      ctx.lineCap = "round";
      ctx.stroke();
      if (node.type === "arrow") {
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(node.width - 22, node.height / 2 - 12);
        ctx.lineTo(node.width - 4, node.height / 2);
        ctx.lineTo(node.width - 22, node.height / 2 + 12);
        ctx.lineJoin = "round";
        ctx.stroke();
      }
    } else if (node.type === "path" && node.points && node.points.length >= 2) {
      ctx.beginPath();
      node.points.forEach((pt, idx) => {
        const px = pt.x * node.width;
        const py = pt.y * node.height;
        if (idx === 0) ctx.moveTo(px, py);
        else if (pt.cx !== undefined && pt.cy !== undefined) {
          ctx.quadraticCurveTo(pt.cx * node.width, pt.cy * node.height, px, py);
        } else {
          ctx.lineTo(px, py);
        }
      });
      if (node.closedPath) {
        ctx.closePath();
        ctx.fillStyle = fillStyle;
        ctx.fill();
      }
      ctx.strokeStyle = node.strokeColor || node.fill?.color || "#FF5364";
      ctx.lineWidth = Math.max(2, node.strokeWidth || 4);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke();
    } else if (node.type === "icon" && node.svgBody) {
      const renderW = Math.max(128, Math.round(node.width * scale * 2));
      const renderH = Math.max(128, Math.round(node.height * scale * 2));
      const svgMarkup = buildVectorIconSvgMarkup(node, `ic_${node.id}`, renderW, renderH);
      const dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
      const iconImg = await loadImageSafe(dataUri);
      if (iconImg) {
        ctx.drawImage(iconImg, 0, 0, node.width, node.height);
      }
    } else if (node.type === "image" && (node.retouchedSrc || node.src)) {
      const img = await loadImageSafe(node.retouchedSrc || node.src || "");
      if (img) {
        const hasPolyClip = Boolean(node.clipPoints && node.clipPoints.length >= 3);
        const r = hasPolyClip ? 0 : Math.min(node.cornerRadius ?? 0, node.width / 2, node.height / 2);
        const traceImageBounds = () => {
          ctx.beginPath();
          if (hasPolyClip && node.clipPoints) {
            node.clipPoints.forEach((pt, idx) => {
              const px = pt.x * node.width;
              const py = pt.y * node.height;
              if (idx === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            });
            ctx.closePath();
          } else {
            ctx.roundRect(0, 0, node.width, node.height, r);
          }
        };

        // Cast drop shadow before clipping so shadow is not cut off by the clip region
        if (node.shadowEnabled) {
          ctx.save();
          traceImageBounds();
          ctx.fillStyle = "#000000";
          ctx.fill();
          ctx.restore();
        }

        ctx.save();
        clearShadow();
        traceImageBounds();
        ctx.clip();

        let drawSource: CanvasImageSource = img;
        let srcW = img.naturalWidth || 1;
        let srcH = img.naturalHeight || 1;
        if (hasPhotoAdjustments(node)) {
          const targetDim = Math.min(
            4096,
            Math.max(
              Math.round(node.width * scale),
              Math.round(node.height * scale),
              img.naturalWidth || 0,
              img.naturalHeight || 0,
              2400
            )
          );
          const processed = renderAdjustedPhotoCanvas(img, {
            basicEnabled: node.basicEnabled,
            basic: node.basic,
            color: node.color,
            filters: node.filters,
            harmonize: node.harmonize,
            relight: node.relight,
            straighten: node.straighten,
            maxDim: targetDim,
          });
          drawSource = processed.canvas;
          srcW = processed.canvas.width;
          srcH = processed.canvas.height;
        }
        const zoom = node.cropZoom ?? 1;
        const imgAspect = srcW / Math.max(1, srcH);
        const boxAspect = node.width / Math.max(1, node.height);
        let dw = node.width * zoom;
        let dh = node.height * zoom;
        if (node.imageFit !== "contain") {
          if (imgAspect > boxAspect) dw = dh * imgAspect;
          else dh = dw / imgAspect;
        } else {
          if (imgAspect > boxAspect) dh = dw / imgAspect;
          else dw = dh * imgAspect;
        }
        const ox = (node.width - dw) / 2 + (node.cropX ?? 0);
        const oy = (node.height - dh) / 2 + (node.cropY ?? 0);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(drawSource, ox, oy, dw, dh);
        ctx.restore();

        if (node.strokeWidth && node.strokeColor && !hasPolyClip) {
          clearShadow();
          const sw = node.strokeWidth;
          const offset = isOutsideStroke ? -sw / 2 : sw / 2;
          ctx.beginPath();
          ctx.roundRect(
            offset,
            offset,
            Math.max(0, node.width - offset * 2),
            Math.max(0, node.height - offset * 2),
            Math.max(0, r - offset)
          );
          ctx.strokeStyle = node.strokeColor;
          ctx.lineWidth = sw;
          ctx.stroke();
        }
      }
    } else if (node.type === "text") {
      if (node.textCurve && Math.abs(node.textCurve) > 2) {
        drawCurvedCanvasText(ctx, node, fillStyle);
      } else {
        const fSize = node.fontSize || 48;
        const fWeight = node.fontWeight || 700;
        const fStyle = node.fontStyle || "normal";
        const fFamily = node.fontFamily || "DM Sans";
        const lineHeight = node.lineHeight || 1.12;
        const letterSpacing = node.letterSpacing || 0;
        const align: CanvasTextAlign = node.textAlign || "left";
        const hasBg = Boolean(node.textBgColor && node.textBgColor !== "transparent");
        const hasOutline = Boolean(node.textOutlineWidth && node.textOutlineColor);
        const isGradFill = node.fill?.type === "linear" || node.fill?.type === "radial";
        const isHollow =
          !isGradFill &&
          hasOutline &&
          (node.fill?.color === "transparent" || node.fill?.color === "rgba(0,0,0,0)");
        const isOutsideOutline = (node.textOutlinePosition || "outside") === "outside";
        const padX = hasBg ? 12 : 0;
        const padY = hasBg ? 4 : 0;

        ctx.font = `${fStyle} ${fWeight} ${fSize}px "${fFamily}", "DM Sans", sans-serif`;
        const rawText = transformText(node.text || "Teks", node.textTransform);
        const innerMaxW = Math.max(20, node.width - padX * 2);
        const { lines, wrapped, maxLineWidth } = wrapCanvasTextLines(ctx, rawText, innerMaxW, letterSpacing);
        const lineStep = fSize * lineHeight;

        ctx.textBaseline = "alphabetic";
        const nonEmptyLines = lines.filter((l) => l.trim().length > 0);
        const firstSample = nonEmptyLines[0] || "H";
        const lastSample = nonEmptyLines[nonEmptyLines.length - 1] || firstSample;
        const mFirst = ctx.measureText(firstSample);
        const mLast = firstSample === lastSample ? mFirst : ctx.measureText(lastSample);
        const firstAscent = mFirst.actualBoundingBoxAscent ?? fSize * 0.72;
        const lastDescent = mLast.actualBoundingBoxDescent ?? 0;

        const step = lineStep + (node.paragraphSpacing || 0);
        const bgH = Math.ceil(Math.max(1, lines.length) * lineStep + padY * 2);

        if (hasBg && node.textBgColor) {
          // Match CSS <span style={{ display: "inline-block", padding: "4px 10px", borderRadius: 4 }}>
          const bgW = wrapped ? node.width : Math.min(node.width, Math.ceil(maxLineWidth + padX * 2));
          const bgY = Math.max(0, (node.height - bgH) / 2);
          const bgX =
            align === "center" ? (node.width - bgW) / 2 : align === "right" ? node.width - bgW : 0;
          clearShadow();
          ctx.fillStyle = node.textBgColor;
          ctx.beginPath();
          ctx.roundRect(bgX, bgY, bgW, bgH, 6);
          ctx.fill();
          applyShadow();
        }

        ctx.fillStyle = isHollow ? "transparent" : fillStyle;
        const tx =
          align === "center" ? node.width / 2 : align === "right" ? node.width - padX : padX;
        const spanBetweenBaselines = Math.max(0, lines.length - 1) * step;
        const y0 = node.height / 2 - (spanBetweenBaselines + lastDescent - firstAscent) / 2;

        lines.forEach((line, i) => {
          const yBaseline = y0 + i * step;
          const drawStroke = () => {
            if (!hasOutline || !node.textOutlineColor || !node.textOutlineWidth) return;
            ctx.strokeStyle = node.textOutlineColor;
            ctx.lineWidth = isOutsideOutline && !isHollow ? node.textOutlineWidth * 2 : node.textOutlineWidth;
            ctx.lineJoin = "round";
            ctx.miterLimit = 2;
            drawTextWithSpacing(ctx, line, tx, yBaseline, align, letterSpacing, "stroke");
          };
          const drawFill = () => {
            if (isHollow) return;
            drawTextWithSpacing(ctx, line, tx, yBaseline, align, letterSpacing, "fill");
          };

          if (isOutsideOutline) {
            drawStroke();
            drawFill();
          } else {
            drawFill();
            drawStroke();
          }
        });
      }
    }

    ctx.restore();

    if (offCanvas && iconMaskNode) {
      const maskSvg = buildVectorIconSvgMarkup(
        { ...iconMaskNode, fill: { type: "solid", color: "#000000" } },
        `ic_msk_${iconMaskNode.id}`,
        Math.max(128, Math.round(iconMaskNode.width * scale * 2)),
        Math.max(128, Math.round(iconMaskNode.height * scale * 2))
      );
      const maskImg = await loadImageSafe(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(maskSvg)}`);
      if (maskImg) {
        ctx.save();
        ctx.globalCompositeOperation = "destination-in";
        ctx.globalAlpha = 1;
        ctx.translate(iconMaskNode.x + iconMaskNode.width / 2, iconMaskNode.y + iconMaskNode.height / 2);
        if (iconMaskNode.rotation) ctx.rotate((iconMaskNode.rotation * Math.PI) / 180);
        ctx.scale(iconMaskNode.flipX ? -1 : 1, iconMaskNode.flipY ? -1 : 1);
        ctx.translate(-iconMaskNode.width / 2, -iconMaskNode.height / 2);
        ctx.drawImage(maskImg, 0, 0, iconMaskNode.width, iconMaskNode.height);
        ctx.restore();
      }
      mainCtx.save();
      mainCtx.setTransform(1, 0, 0, 1, 0, 0);
      mainCtx.globalCompositeOperation = node.blendMode || "source-over";
      mainCtx.drawImage(offCanvas, 0, 0);
      mainCtx.restore();
    }
  }

  return canvas;
}

function buildSvgMaskElement(mask: GraphicNode, clipId: string): string {
  const cx = mask.x + mask.width / 2;
  const cy = mask.y + mask.height / 2;
  const transform = `translate(${cx} ${cy}) rotate(${mask.rotation || 0}) scale(${mask.flipX ? -1 : 1} ${mask.flipY ? -1 : 1}) translate(${-mask.width / 2} ${-mask.height / 2})`;
  let shape = "";
  if (mask.type === "circle") {
    shape = `<ellipse cx="${mask.width / 2}" cy="${mask.height / 2}" rx="${mask.width / 2}" ry="${mask.height / 2}" transform="${transform}" />`;
  } else if (mask.type === "polygon") {
    const sides = Math.max(3, mask.polygonSides ?? 6);
    const pts = Array.from({ length: sides })
      .map((_, i) => {
        const a = (i * 2 * Math.PI) / sides - Math.PI / 2;
        return `${(mask.width / 2 + (mask.width / 2) * Math.cos(a)).toFixed(1)},${(mask.height / 2 + (mask.height / 2) * Math.sin(a)).toFixed(1)}`;
      })
      .join(" ");
    shape = `<polygon points="${pts}" transform="${transform}" />`;
  } else if (mask.type === "star") {
    const outerR = Math.min(mask.width, mask.height) / 2;
    const innerR = outerR * 0.44;
    const pts = Array.from({ length: 10 })
      .map((_, i) => {
        const r = i % 2 === 0 ? outerR : innerR;
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        return `${(mask.width / 2 + r * Math.cos(a)).toFixed(1)},${(mask.height / 2 + r * Math.sin(a)).toFixed(1)}`;
      })
      .join(" ");
    shape = `<polygon points="${pts}" transform="${transform}" />`;
  } else if (mask.type === "path" && mask.points && mask.points.length >= 3) {
    const d =
      mask.points
        .map((pt, idx) => {
          const px = (pt.x * mask.width).toFixed(1);
          const py = (pt.y * mask.height).toFixed(1);
          if (idx === 0) return `M ${px} ${py}`;
          if (pt.cx !== undefined && pt.cy !== undefined) {
            return `Q ${(pt.cx * mask.width).toFixed(1)} ${(pt.cy * mask.height).toFixed(1)} ${px} ${py}`;
          }
          return `L ${px} ${py}`;
        })
        .join(" ") + " Z";
    shape = `<path d="${d}" transform="${transform}" />`;
  } else {
    const r = Math.min(mask.cornerRadius ?? 0, mask.width / 2, mask.height / 2);
    shape = `<rect x="0" y="0" width="${mask.width}" height="${mask.height}" rx="${r}" ry="${r}" transform="${transform}" />`;
  }
  return `<clipPath id="${clipId}" clipPathUnits="userSpaceOnUse">${shape}</clipPath>`;
}

export function serializeArtboardToSvg(artboard: Artboard, nodes: GraphicNode[]): string {
  const artNodes = nodes.filter((n) => n.artboardId === artboard.id && !n.hidden);
  const defs: string[] = [];

  // Optional scratch canvas for accurate SVG text wrapping
  const measureCtx =
    typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;

  const makeLinearGrad = (id: string, fill: FillStyle) => {
    const rad = (((fill.gradientAngle ?? 135) - 90) * Math.PI) / 180;
    const x1 = (50 - Math.cos(rad) * 50).toFixed(1);
    const y1 = (50 - Math.sin(rad) * 50).toFixed(1);
    const x2 = (50 + Math.cos(rad) * 50).toFixed(1);
    const y2 = (50 + Math.sin(rad) * 50).toFixed(1);
    defs.push(
      `<linearGradient id="${id}" x1="${x1}%" y1="${y1}%" x2="${x2}%" y2="${y2}%"><stop offset="0%" stop-color="${escapeXml(fill.gradientFrom || fill.color || "#0F172A")}"/><stop offset="100%" stop-color="${escapeXml(fill.gradientTo || "#FF5364")}"/></linearGradient>`
    );
    return `url(#${id})`;
  };

  const bgFill =
    artboard.background.type === "linear"
      ? makeLinearGrad("bg_grad", artboard.background)
      : artboard.background.type === "radial"
        ? (() => {
            defs.push(
              `<radialGradient id="bg_grad" cx="50%" cy="50%" r="65%"><stop offset="0%" stop-color="${escapeXml(artboard.background.gradientFrom || artboard.background.color || "#FF5364")}"/><stop offset="100%" stop-color="${escapeXml(artboard.background.gradientTo || "#0F172A")}"/></radialGradient>`
            );
            return "url(#bg_grad)";
          })()
        : escapeXml(artboard.background.color || "#FFFFFF");

  const usedMaskIds = new Set(artNodes.map((n) => n.clippedToId).filter(Boolean) as string[]);
  const iconMaskIds = new Set<string>();
  usedMaskIds.forEach((maskId) => {
    const maskNode = nodes.find((m) => m.id === maskId && m.artboardId === artboard.id);
    if (!maskNode) return;
    if (maskNode.type === "icon" && maskNode.svgBody) {
      iconMaskIds.add(maskId);
      const cx = maskNode.x + maskNode.width / 2;
      const cy = maskNode.y + maskNode.height / 2;
      const transform = `translate(${cx} ${cy}) rotate(${maskNode.rotation || 0}) scale(${maskNode.flipX ? -1 : 1} ${maskNode.flipY ? -1 : 1}) translate(${-maskNode.width / 2} ${-maskNode.height / 2})`;
      const whiteSvg = buildVectorIconSvgMarkup(
        { ...maskNode, fill: { type: "solid", color: "#FFFFFF" } },
        `svg_msk_ic_${escapeXml(maskId)}`,
        maskNode.width,
        maskNode.height
      );
      defs.push(
        `<mask id="svg_alpha_mask_${escapeXml(maskId)}" maskUnits="userSpaceOnUse"><g transform="${transform}">${whiteSvg}</g></mask>`
      );
    } else {
      defs.push(buildSvgMaskElement(maskNode, `svg_mask_${escapeXml(maskId)}`));
    }
  });

  const body = artNodes
    .filter((n) => !(n.isMask && usedMaskIds.has(n.id)))
    .map((n, idx) => {
      const transform = `translate(${n.x + n.width / 2}, ${n.y + n.height / 2}) rotate(${n.rotation || 0}) scale(${n.flipX ? -1 : 1}, ${n.flipY ? -1 : 1}) translate(${-n.width / 2}, ${-n.height / 2})`;
      let fillVal = escapeXml(n.fill?.color || "#0F172A");
      if (n.fill?.type === "linear") {
        fillVal = makeLinearGrad(`ng_${idx}`, n.fill);
      } else if (n.fill?.type === "radial") {
        const gid = `ng_${idx}`;
        defs.push(
          `<radialGradient id="${gid}" cx="50%" cy="50%" r="65%"><stop offset="0%" stop-color="${escapeXml(n.fill.gradientFrom || n.fill.color || "#FF5364")}"/><stop offset="100%" stop-color="${escapeXml(n.fill.gradientTo || "#0F172A")}"/></radialGradient>`
        );
        fillVal = `url(#${gid})`;
      }
      const dashAttr =
        n.strokeStyle === "dashed"
          ? ` stroke-dasharray="12 8"`
          : n.strokeStyle === "dotted"
            ? ` stroke-dasharray="3 7"`
            : "";
      const strokeAttr =
        n.strokeWidth && n.strokeColor
          ? ` stroke="${escapeXml(n.strokeColor)}" stroke-width="${n.strokeWidth}"${dashAttr}`
          : "";
      const common = `opacity="${n.opacity ?? 1}" transform="${transform}"`;

      let elSvg = "";

      if (n.type === "rect") {
        elSvg = `<rect ${common} width="${n.width}" height="${n.height}" rx="${n.cornerRadius || 0}" fill="${fillVal}"${strokeAttr} />`;
      } else if (n.type === "circle") {
        elSvg = `<ellipse ${common} cx="${n.width / 2}" cy="${n.height / 2}" rx="${n.width / 2}" ry="${n.height / 2}" fill="${fillVal}"${strokeAttr} />`;
      } else if (n.type === "polygon") {
        const sides = Math.max(3, n.polygonSides || 6);
        const pts = Array.from({ length: sides })
          .map((_, i) => {
            const a = (i * 2 * Math.PI) / sides - Math.PI / 2;
            return `${(n.width / 2 + n.width * 0.48 * Math.cos(a)).toFixed(1)},${(n.height / 2 + n.height * 0.48 * Math.sin(a)).toFixed(1)}`;
          })
          .join(" ");
        elSvg = `<polygon ${common} points="${pts}" fill="${fillVal}"${strokeAttr} />`;
      } else if (n.type === "star") {
        const pts = Array.from({ length: 10 })
          .map((_, i) => {
            const ratio = i % 2 === 0 ? 0.48 : 0.21;
            const a = (i * Math.PI) / 5 - Math.PI / 2;
            return `${(n.width / 2 + n.width * ratio * Math.cos(a)).toFixed(1)},${(n.height / 2 + n.height * ratio * Math.sin(a)).toFixed(1)}`;
          })
          .join(" ");
        elSvg = `<polygon ${common} points="${pts}" fill="${fillVal}"${strokeAttr} />`;
      } else if (n.type === "line" || n.type === "arrow") {
        const sc = escapeXml(n.strokeColor || n.fill?.color || "#FF5364");
        const sw = Math.max(2, n.strokeWidth || 5);
        const lineSvg = `<line x1="4" y1="${n.height / 2}" x2="${Math.max(4, n.width - 4)}" y2="${n.height / 2}" stroke="${sc}" stroke-width="${sw}" stroke-linecap="round"${dashAttr} />`;
        const arrowHead =
          n.type === "arrow"
            ? `<polyline points="${n.width - 22},${n.height / 2 - 12} ${n.width - 4},${n.height / 2} ${n.width - 22},${n.height / 2 + 12}" fill="none" stroke="${sc}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`
            : "";
        elSvg = `<g ${common}>${lineSvg}${arrowHead}</g>`;
      } else if (n.type === "path" && n.points && n.points.length >= 2) {
        const d =
          n.points
            .map((pt, i) => `${i === 0 ? "M" : "L"} ${(pt.x * n.width).toFixed(1)} ${(pt.y * n.height).toFixed(1)}`)
            .join(" ") + (n.closedPath ? " Z" : "");
        const sc = escapeXml(n.strokeColor || n.fill?.color || "#FF5364");
        const sw = Math.max(2, n.strokeWidth || 4);
        elSvg = `<path ${common} d="${d}" fill="${n.closedPath ? fillVal : "none"}" stroke="${sc}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`;
      } else if (n.type === "text") {
        const fSize = n.fontSize || 48;
        const fWeight = n.fontWeight || 700;
        const fStyle = n.fontStyle || "normal";
        const fFamily = n.fontFamily || "DM Sans";
        const lineHeight = n.lineHeight || 1.12;
        const letterSpacing = n.letterSpacing || 0;
        const rawText = transformText(n.text || "Teks", n.textTransform);

        if (n.textCurve && Math.abs(n.textCurve) > 2) {
          const w = Math.max(120, n.width);
          const h = Math.max(60, n.height);
          const midY = h / 2;
          const ctrlY = midY - n.textCurve * 1.3;
          const pid = `arc_svg_${idx}`;
          defs.push(`<path id="${pid}" d="M 8 ${midY} Q ${w / 2} ${ctrlY} ${w - 8} ${midY}" fill="none" />`);
          elSvg = `<text ${common} font-family="${escapeXml(fFamily)}, sans-serif" font-size="${n.fontSize || 36}" font-weight="${fWeight}" font-style="${fStyle}" letter-spacing="${letterSpacing}px" fill="${fillVal}"><textPath href="#${pid}" startOffset="50%" text-anchor="middle">${escapeXml(rawText)}</textPath></text>`;
        } else {
          const hasBg = Boolean(n.textBgColor && n.textBgColor !== "transparent");
          const hasOutline = Boolean(n.textOutlineWidth && n.textOutlineColor);
          const isGradFill = n.fill?.type === "linear" || n.fill?.type === "radial";
          const isHollow =
            !isGradFill &&
            hasOutline &&
            (n.fill?.color === "transparent" || n.fill?.color === "rgba(0,0,0,0)");
          const isOutsideOutline = (n.textOutlinePosition || "outside") === "outside";
          const padX = hasBg ? 12 : 0;
          const padY = hasBg ? 4 : 0;
          const innerMaxW = Math.max(20, n.width - padX * 2);

          let lines: string[] = rawText.split("\n");
          let wrapped = false;
          let maxLineWidth = n.width;
          if (measureCtx) {
            measureCtx.font = `${fStyle} ${fWeight} ${fSize}px "${fFamily}", "DM Sans", sans-serif`;
            const res = wrapCanvasTextLines(measureCtx, rawText, innerMaxW, letterSpacing);
            lines = res.lines;
            wrapped = res.wrapped;
            maxLineWidth = res.maxLineWidth;
          }

          const lineStep = fSize * lineHeight;
          const anchor = n.textAlign === "center" ? "middle" : n.textAlign === "right" ? "end" : "start";
          const tx = n.textAlign === "center" ? n.width / 2 : n.textAlign === "right" ? n.width - padX : padX;

          let bgRect = "";
          if (hasBg && n.textBgColor) {
            const bgW = wrapped ? n.width : Math.min(n.width, Math.ceil(maxLineWidth + padX * 2));
            const bgH = Math.ceil(Math.max(1, lines.length) * lineStep + padY * 2);
            const bgX =
              n.textAlign === "center" ? (n.width - bgW) / 2 : n.textAlign === "right" ? n.width - bgW : 0;
            bgRect = `<rect x="${bgX}" y="0" width="${bgW}" height="${bgH}" rx="6" fill="${escapeXml(n.textBgColor)}" />`;
          }

          const svgStrokeW =
            hasOutline && n.textOutlineWidth
              ? isOutsideOutline && !isHollow
                ? n.textOutlineWidth * 2
                : n.textOutlineWidth
              : 0;
          const outlineAttrs =
            hasOutline && n.textOutlineColor
              ? ` stroke="${escapeXml(n.textOutlineColor)}" stroke-width="${svgStrokeW}" stroke-linejoin="round" paint-order="${isOutsideOutline ? "stroke fill" : "fill stroke"}"`
              : "";
          const tspans = lines
            .map((line, i) => {
              const yCenter = padY + i * (lineStep + (n.paragraphSpacing || 0)) + lineStep / 2;
              return `<tspan x="${tx}" y="${yCenter.toFixed(1)}">${escapeXml(line)}</tspan>`;
            })
            .join("");

          const textEl = `<text font-family="${escapeXml(fFamily)}, sans-serif" font-size="${fSize}" font-weight="${fWeight}" font-style="${fStyle}" letter-spacing="${letterSpacing}px" fill="${isHollow ? "none" : fillVal}" text-anchor="${anchor}" dominant-baseline="central"${outlineAttrs}>${tspans}</text>`;
          elSvg = `<g ${common}>${bgRect}${textEl}</g>`;
        }
      } else if (n.type === "image" && (n.retouchedSrc || n.src)) {
        let clipAttr = "";
        if (n.clipPoints && n.clipPoints.length >= 3) {
          const cpid = `cp_${idx}`;
          const pts = n.clipPoints
            .map((p) => `${(p.x * n.width).toFixed(1)},${(p.y * n.height).toFixed(1)}`)
            .join(" ");
          defs.push(`<clipPath id="${cpid}"><polygon points="${pts}" /></clipPath>`);
          clipAttr = ` clip-path="url(#${cpid})"`;
        } else if (n.cornerRadius) {
          const cpid = `cp_${idx}`;
          defs.push(
            `<clipPath id="${cpid}"><rect width="${n.width}" height="${n.height}" rx="${n.cornerRadius}" /></clipPath>`
          );
          clipAttr = ` clip-path="url(#${cpid})"`;
        }
        const href = resolveStudioSrc(n.retouchedSrc || n.src || "");
        elSvg = `<image ${common}${clipAttr} href="${escapeXml(href)}" width="${n.width}" height="${n.height}" preserveAspectRatio="${n.imageFit === "contain" ? "xMidYMid meet" : "xMidYMid slice"}" />`;
      } else if (n.type === "icon" && n.svgBody) {
        const safeBody = sanitizeSvgBodyFragment(n.svgBody).replace(/currentColor/gi, fillVal);
        const viewBox = escapeXml(n.svgViewBox || "0 0 24 24");
        elSvg = `<g ${common}><svg x="0" y="0" width="${n.width}" height="${n.height}" viewBox="${viewBox}" fill="${fillVal}">${safeBody}</svg></g>`;
      } else {
        elSvg = `<rect ${common} width="${n.width}" height="${n.height}" fill="${fillVal}"${strokeAttr} />`;
      }

      if (n.clippedToId && usedMaskIds.has(n.clippedToId)) {
        if (iconMaskIds.has(n.clippedToId)) {
          return `<g mask="url(#svg_alpha_mask_${escapeXml(n.clippedToId)})">${elSvg}</g>`;
        }
        return `<g clip-path="url(#svg_mask_${escapeXml(n.clippedToId)})">${elSvg}</g>`;
      }
      return elSvg;
    })
    .join("\n  ");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${artboard.width}" height="${artboard.height}" viewBox="0 0 ${artboard.width} ${artboard.height}">
  <defs>${defs.join("")}</defs>
  <rect width="${artboard.width}" height="${artboard.height}" fill="${bgFill}" />
  ${body}
</svg>`;
}

export async function exportGraphicArtboards(
  artboards: Artboard[],
  nodes: GraphicNode[],
  opts: { format: "png" | "jpg" | "svg" | "pdf"; scale: number; quality: number; transparentBg: boolean; projectName: string }
) {
  const safeBase = (opts.projectName || "asli-design").replace(/[^a-z0-9_-]+/gi, "-").toLowerCase();

  if (opts.format === "pdf") {
    const first = artboards[0];
    if (!first) return;
    const pdf = new jsPDF({
      orientation: first.width >= first.height ? "landscape" : "portrait",
      unit: "px",
      format: [first.width, first.height],
      compress: true,
    });
    for (let i = 0; i < artboards.length; i++) {
      const ab = artboards[i];
      if (i > 0) {
        pdf.addPage([ab.width, ab.height], ab.width >= ab.height ? "landscape" : "portrait");
      }
      const canvas = await renderArtboardToCanvas(ab, nodes, { scale: opts.scale, transparentBg: false });
      const dataUrl = canvas.toDataURL("image/jpeg", Math.max(0.5, Math.min(1, opts.quality)));
      pdf.addImage(dataUrl, "JPEG", 0, 0, ab.width, ab.height);
    }
    pdf.save(`${safeBase}.pdf`);
    return;
  }

  for (let i = 0; i < artboards.length; i++) {
    const ab = artboards[i];
    const suffix = artboards.length > 1 ? `-${ab.name.replace(/[^a-z0-9_-]+/gi, "-").toLowerCase()}` : "";
    if (opts.format === "svg") {
      const svg = serializeArtboardToSvg(ab, nodes);
      triggerDownload(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }), `${safeBase}${suffix}.svg`);
    } else {
      const canvas = await renderArtboardToCanvas(ab, nodes, {
        scale: opts.scale,
        transparentBg: opts.format === "png" && opts.transparentBg,
      });
      const mime = opts.format === "jpg" ? "image/jpeg" : "image/png";
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, mime, opts.quality));
      if (blob) triggerDownload(blob, `${safeBase}${suffix}.${opts.format}`);
    }
  }
}

// ======================================================
// 2. PRESENTATION EXPORTERS (PDF + REAL OPENXML .PPTX)
// ======================================================
export async function exportPresentationToPdf(slides: PresentationSlide[], projectName: string) {
  const safeBase = (projectName || "presentation").replace(/[^a-z0-9_-]+/gi, "-").toLowerCase();
  const pdf = new jsPDF({ orientation: "landscape", unit: "px", format: [1280, 720] });

  for (let sIdx = 0; sIdx < slides.length; sIdx++) {
    const slide = slides[sIdx];
    if (sIdx > 0) pdf.addPage([1280, 720], "landscape");
    const canvas = document.createElement("canvas");
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = slide.background || "#FFFFFF";
    ctx.fillRect(0, 0, 1280, 720);

    for (const el of slide.elements) {
      ctx.save();
      ctx.globalAlpha = el.opacity ?? 1;
      if (el.type === "shape") {
        ctx.fillStyle = el.fill || "#FF5364";
        ctx.beginPath();
        if (el.shapeKind === "circle") {
          ctx.ellipse(el.x + el.width / 2, el.y + el.height / 2, el.width / 2, el.height / 2, 0, 0, Math.PI * 2);
        } else {
          ctx.roundRect(el.x, el.y, el.width, el.height, el.shapeKind === "rounded" ? 12 : 0);
        }
        ctx.fill();
      } else if (el.type === "text") {
        const fSize = el.fontSize || 28;
        ctx.font = `${el.fontWeight || 600} ${fSize}px "${el.fontFamily || "DM Sans"}", sans-serif`;
        ctx.fillStyle = el.color || "#0F172A";
        ctx.textBaseline = "top";
        ctx.textAlign = el.align || "left";
        const tx = el.align === "center" ? el.x + el.width / 2 : el.align === "right" ? el.x + el.width : el.x;
        (el.text || "").split("\n").forEach((line, i) => {
          ctx.fillText(line, tx, el.y + i * fSize * 1.25, el.width);
        });
      } else if (el.type === "table" && el.tableRows) {
        const rows = el.tableRows;
        const rowH = el.height / Math.max(1, rows.length);
        const colW = el.width / Math.max(1, rows[0]?.length || 1);
        rows.forEach((row, r) => {
          row.forEach((cell, c) => {
            ctx.fillStyle = r === 0 ? "#0F172A" : r % 2 === 0 ? "#F8FAFC" : "#FFFFFF";
            ctx.fillRect(el.x + c * colW, el.y + r * rowH, colW, rowH);
            ctx.strokeStyle = "#CBD5E1";
            ctx.strokeRect(el.x + c * colW, el.y + r * rowH, colW, rowH);
            ctx.fillStyle = r === 0 ? "#FFFFFF" : "#0F172A";
            ctx.font = `${r === 0 ? 700 : 500} 16px "DM Sans", sans-serif`;
            ctx.textBaseline = "middle";
            ctx.textAlign = "left";
            ctx.fillText(String(cell), el.x + c * colW + 12, el.y + r * rowH + rowH / 2, colW - 20);
          });
        });
      } else if (el.type === "chart" && el.chartData && el.chartData.length > 0) {
        const maxVal = Math.max(...el.chartData.map((d) => d.value), 1);
        const pad = 40;
        const bw = (el.width - pad * 2) / el.chartData.length;
        el.chartData.forEach((d, idx) => {
          const bh = ((d.value / maxVal) * (el.height - pad * 2));
          ctx.fillStyle = d.color || "#FF5364";
          ctx.beginPath();
          ctx.roundRect(el.x + pad + idx * bw + 12, el.y + el.height - pad - bh, Math.max(18, bw - 24), bh, 6);
          ctx.fill();
          ctx.fillStyle = "#64748B";
          ctx.font = `600 15px "DM Sans", sans-serif`;
          ctx.textAlign = "center";
          ctx.fillText(d.label, el.x + pad + idx * bw + bw / 2, el.y + el.height - pad + 18);
        });
      } else if (el.type === "image" && el.src) {
        const img = await loadImageSafe(el.src);
        if (img) ctx.drawImage(img, el.x, el.y, el.width, el.height);
      }
      ctx.restore();
    }

    pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, 1280, 720);
  }
  pdf.save(`${safeBase}.pdf`);
}

export async function exportPresentationToPptx(slides: PresentationSlide[], projectName: string) {
  const safeBase = (projectName || "presentation").replace(/[^a-z0-9_-]+/gi, "-").toLowerCase();
  const zip = new JSZip();

  const slideRelEntries = slides
    .map(
      (_, i) =>
        `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
    )
    .join("");

  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  ${slideRelEntries}
</Types>`
  );

  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`
  );

  const sldIds = slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join("");
  const presRels = slides
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`
    )
    .join("");

  zip.file(
    "ppt/presentation.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldIdLst>${sldIds}</p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000" type="screen16x9"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`
  );

  zip.file(
    "ppt/_rels/presentation.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${presRels}</Relationships>`
  );

  const pxToEmuX = (px: number) => Math.round((px / 1280) * 12192000);
  const pxToEmuY = (px: number) => Math.round((px / 720) * 6858000);

  slides.forEach((slide, idx) => {
    const bgHex = (slide.background || "#FFFFFF").replace("#", "").toUpperCase();
    const shapesXml = slide.elements
      .map((el, eIdx) => {
        if (el.type === "text") {
          const hex = (el.color || "#0F172A").replace("#", "").toUpperCase();
          const sz = Math.round((el.fontSize || 24) * 75);
          const paras = (el.text || "")
            .split("\n")
            .map(
              (line) =>
                `<a:p><a:r><a:rPr lang="id-ID" sz="${sz}" b="${(el.fontWeight || 400) >= 600 ? 1 : 0}"><a:solidFill><a:srgbClr val="${hex}"/></a:solidFill></a:rPr><a:t>${escapeXml(line)}</a:t></a:r></a:p>`
            )
            .join("");
          return `<p:sp>
            <p:nvSpPr><p:cNvPr id="${eIdx + 2}" name="Text ${eIdx + 1}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
            <p:spPr><a:xfrm><a:off x="${pxToEmuX(el.x)}" y="${pxToEmuY(el.y)}"/><a:ext cx="${pxToEmuX(el.width)}" cy="${pxToEmuY(el.height)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>
            <p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>${paras}</p:txBody>
          </p:sp>`;
        }
        return "";
      })
      .join("");

    zip.file(
      `ppt/slides/slide${idx + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="${bgHex}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      ${shapesXml}
    </p:spTree>
  </p:cSld>
</p:sld>`
    );
  });

  const blob = await zip.generateAsync({ type: "blob" });
  triggerDownload(blob, `${safeBase}.pptx`);
}

// ======================================================
// 3. DOCUMENT EXPORTERS (PDF + REAL .DOCX + SANITIZED HTML)
// ======================================================
export async function exportDocumentToPdf(docData: DocumentProjectData, projectName: string) {
  const safeBase = (projectName || "dokumen").replace(/[^a-z0-9_-]+/gi, "-").toLowerCase();
  const format = docData.pageSize === "A3" ? "a3" : docData.pageSize === "Letter" ? "letter" : "a4";
  const pdf = new jsPDF({ orientation: docData.orientation, unit: "pt", format });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();

  docData.pages.forEach((page, idx) => {
    if (idx > 0) pdf.addPage(format, docData.orientation);
    if (docData.headerText) {
      pdf.setFontSize(9);
      pdf.setTextColor(100, 116, 139);
      pdf.text(docData.headerText, 48, 30);
    }

    const temp = document.createElement("div");
    temp.innerHTML = DOMPurify.sanitize(page.html || "", { ALLOWED_URI_REGEXP: /^(?:https?|mailto):/i });
    let y = 64;
    const maxW = pageW - 96;

    const blocks = Array.from(temp.children);
    blocks.forEach((el) => {
      const tag = el.tagName.toLowerCase();
      const txt = (el.textContent || "").trim();
      if (!txt) return;
      if (tag === "h1") {
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(20);
        pdf.setTextColor(15, 23, 42);
      } else if (tag === "h2") {
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(14);
        pdf.setTextColor(15, 23, 42);
      } else if (tag === "h3") {
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(12);
        pdf.setTextColor(51, 65, 85);
      } else {
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(10.5);
        pdf.setTextColor(30, 41, 59);
      }
      const lines = pdf.splitTextToSize(txt, maxW);
      lines.forEach((ln: string) => {
        if (y > pageH - 60) {
          pdf.addPage(format, docData.orientation);
          y = 64;
        }
        pdf.text(ln, 48, y);
        y += tag === "h1" ? 26 : tag === "h2" ? 20 : 15;
      });
      y += 8;
    });

    if (docData.footerText || docData.showPageNumbers) {
      pdf.setFontSize(9);
      pdf.setTextColor(100, 116, 139);
      if (docData.footerText) pdf.text(docData.footerText, 48, pageH - 26);
      if (docData.showPageNumbers) {
        pdf.text(`Halaman ${idx + 1} / ${docData.pages.length}`, pageW - 110, pageH - 26);
      }
    }
  });

  pdf.save(`${safeBase}.pdf`);
}

export async function exportDocumentToDocx(docData: DocumentProjectData, projectName: string) {
  const safeBase = (projectName || "dokumen").replace(/[^a-z0-9_-]+/gi, "-").toLowerCase();
  const zip = new JSZip();

  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
  );

  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );

  const paragraphs: string[] = [];
  docData.pages.forEach((pg, idx) => {
    const temp = document.createElement("div");
    temp.innerHTML = DOMPurify.sanitize(pg.html || "", { ALLOWED_URI_REGEXP: /^(?:https?|mailto):/i });
    Array.from(temp.children).forEach((el) => {
      const tag = el.tagName.toLowerCase();
      const text = (el.textContent || "").trim();
      if (!text) return;
      const isHeading = tag === "h1" || tag === "h2" || tag === "h3";
      const sz = tag === "h1" ? 36 : tag === "h2" ? 28 : tag === "h3" ? 24 : 22;
      paragraphs.push(
        `<w:p><w:r><w:rPr>${isHeading ? "<w:b/>" : ""}<w:sz w:val="${sz}"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`
      );
    });
    if (idx < docData.pages.length - 1) {
      paragraphs.push(`<w:p><w:r><w:br w:type="page"/></w:r></w:p>`);
    }
  });

  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${paragraphs.join("")}<w:sectPr/></w:body>
</w:document>`
  );

  const blob = await zip.generateAsync({ type: "blob" });
  triggerDownload(blob, `${safeBase}.docx`);
}

export function exportDocumentToHtml(docData: DocumentProjectData, projectName: string) {
  const safeBase = (projectName || "dokumen").replace(/[^a-z0-9_-]+/gi, "-").toLowerCase();
  const cleanPages = docData.pages
    .map(
      (p, i) =>
        `<section class="page"><div class="hdr">${escapeXml(docData.headerText)}</div>${DOMPurify.sanitize(p.html, {
          ALLOWED_URI_REGEXP: /^(?:https?|mailto):/i,
        })}<div class="ftr">${escapeXml(docData.footerText)}${docData.showPageNumbers ? ` · Hal ${i + 1}` : ""}</div></section>`
    )
    .join("");
  const doc = `<!doctype html><html lang="id"><head><meta charset="utf-8"/><title>${escapeXml(projectName)}</title><style>body{font-family:"DM Sans",system-ui,sans-serif;background:#F5F7FB;color:#0F172A;padding:32px;margin:0}.page{background:#FFF;max-width:794px;margin:0 auto 24px;padding:56px;border-radius:10px;border:1px solid #E2E8F0}.hdr,.ftr{font-size:11px;color:#64748B}.hdr{margin-bottom:24px;border-bottom:1px solid #E2E8F0;padding-bottom:8px}.ftr{margin-top:32px;border-top:1px solid #E2E8F0;padding-top:8px}</style></head><body>${cleanPages}</body></html>`;
  triggerDownload(new Blob([doc], { type: "text/html;charset=utf-8" }), `${safeBase}.html`);
}
