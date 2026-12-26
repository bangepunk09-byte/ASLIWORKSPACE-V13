import { jsPDF } from "jspdf";
import JSZip from "jszip";
import DOMPurify from "dompurify";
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

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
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
  fill: FillStyle,
  w: number,
  h: number
): string | CanvasGradient {
  if (fill.type === "linear") {
    const rad = ((fill.gradientAngle ?? 135) * Math.PI) / 180;
    const cx = w / 2;
    const cy = h / 2;
    const len = Math.hypot(w, h) / 2;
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

function drawPolygonPath(ctx: CanvasRenderingContext2D, w: number, h: number, sides: number) {
  const cx = w / 2;
  const cy = h / 2;
  const rx = w / 2;
  const ry = h / 2;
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

function drawStarPath(ctx: CanvasRenderingContext2D, w: number, h: number, points = 5) {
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

function transformText(text: string, mode?: GraphicNode["textTransform"]): string {
  if (mode === "uppercase") return text.toUpperCase();
  if (mode === "lowercase") return text.toLowerCase();
  if (mode === "capitalize") return text.replace(/\b\w/g, (c) => c.toUpperCase());
  return text;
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
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(artboard.width * scale);
  canvas.height = Math.round(artboard.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);

  if (!options.transparentBg) {
    ctx.fillStyle = applyCanvasFill(ctx, artboard.background, artboard.width, artboard.height);
    ctx.fillRect(0, 0, artboard.width, artboard.height);
  }

  const artNodes = nodes.filter((n) => n.artboardId === artboard.id && !n.hidden);

  for (const node of artNodes) {
    ctx.save();
    ctx.globalAlpha = node.opacity ?? 1;
    ctx.translate(node.x + node.width / 2, node.y + node.height / 2);
    if (node.rotation) ctx.rotate((node.rotation * Math.PI) / 180);
    ctx.scale(node.flipX ? -1 : 1, node.flipY ? -1 : 1);
    ctx.translate(-node.width / 2, -node.height / 2);

    if (node.shadowEnabled) {
      ctx.shadowColor = node.shadowColor || "rgba(15,23,42,0.28)";
      ctx.shadowBlur = node.shadowBlur ?? 18;
      ctx.shadowOffsetX = node.shadowOffsetX ?? 0;
      ctx.shadowOffsetY = node.shadowOffsetY ?? 8;
    }

    if (node.strokeStyle === "dashed") ctx.setLineDash([12, 8]);
    else if (node.strokeStyle === "dotted") ctx.setLineDash([3, 6]);
    else ctx.setLineDash([]);

    const fillStyle = applyCanvasFill(ctx, node.fill, node.width, node.height);

    if (node.type === "rect") {
      const r = Math.min(node.cornerRadius ?? 0, node.width / 2, node.height / 2);
      ctx.beginPath();
      ctx.roundRect(0, 0, node.width, node.height, r);
      ctx.fillStyle = fillStyle;
      ctx.fill();
      if (node.strokeWidth && node.strokeColor) {
        ctx.strokeStyle = node.strokeColor;
        ctx.lineWidth = node.strokeWidth;
        ctx.stroke();
      }
    } else if (node.type === "circle") {
      ctx.beginPath();
      ctx.ellipse(node.width / 2, node.height / 2, node.width / 2, node.height / 2, 0, 0, Math.PI * 2);
      ctx.fillStyle = fillStyle;
      ctx.fill();
      if (node.strokeWidth && node.strokeColor) {
        ctx.strokeStyle = node.strokeColor;
        ctx.lineWidth = node.strokeWidth;
        ctx.stroke();
      }
    } else if (node.type === "polygon") {
      drawPolygonPath(ctx, node.width, node.height, node.polygonSides ?? 6);
      ctx.fillStyle = fillStyle;
      ctx.fill();
      if (node.strokeWidth && node.strokeColor) {
        ctx.strokeStyle = node.strokeColor;
        ctx.lineWidth = node.strokeWidth;
        ctx.stroke();
      }
    } else if (node.type === "star") {
      drawStarPath(ctx, node.width, node.height, 5);
      ctx.fillStyle = fillStyle;
      ctx.fill();
      if (node.strokeWidth && node.strokeColor) {
        ctx.strokeStyle = node.strokeColor;
        ctx.lineWidth = node.strokeWidth;
        ctx.stroke();
      }
    } else if (node.type === "line" || node.type === "arrow") {
      ctx.beginPath();
      ctx.moveTo(0, node.height / 2);
      ctx.lineTo(node.width, node.height / 2);
      ctx.strokeStyle = node.strokeColor || node.fill.color || "#0F172A";
      ctx.lineWidth = Math.max(2, node.strokeWidth || 4);
      ctx.lineCap = "round";
      ctx.stroke();
      if (node.type === "arrow") {
        const head = Math.max(14, (node.strokeWidth || 4) * 3.2);
        ctx.beginPath();
        ctx.moveTo(node.width - head, node.height / 2 - head * 0.55);
        ctx.lineTo(node.width, node.height / 2);
        ctx.lineTo(node.width - head, node.height / 2 + head * 0.55);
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
      ctx.strokeStyle = node.strokeColor || node.fill.color || "#0F172A";
      ctx.lineWidth = Math.max(2, node.strokeWidth || 4);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke();
    } else if (node.type === "image" && (node.retouchedSrc || node.src)) {
      const img = await loadImageSafe(node.retouchedSrc || node.src || "");
      if (img) {
        ctx.globalCompositeOperation = node.blendMode || "source-over";
        ctx.beginPath();
        if (node.clipPoints && node.clipPoints.length >= 3) {
          node.clipPoints.forEach((pt, idx) => {
            const px = pt.x * node.width;
            const py = pt.y * node.height;
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.closePath();
        } else {
          const r = node.cornerRadius ?? 0;
          ctx.roundRect(0, 0, node.width, node.height, r);
        }
        ctx.clip();
        let drawSource: CanvasImageSource = img;
        let srcW = img.naturalWidth || 1;
        let srcH = img.naturalHeight || 1;
        if (hasPhotoAdjustments(node)) {
          const processed = renderAdjustedPhotoCanvas(img, {
            basicEnabled: node.basicEnabled,
            basic: node.basic,
            color: node.color,
            filters: node.filters,
            straighten: node.straighten,
            maxDim: Math.max(node.width, node.height, 1400),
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
        ctx.drawImage(drawSource, ox, oy, dw, dh);
      }
    } else if (node.type === "text") {
      if (node.textBgColor && node.textBgColor !== "transparent") {
        ctx.fillStyle = node.textBgColor;
        ctx.beginPath();
        ctx.roundRect(-8, -6, node.width + 16, node.height + 12, 8);
        ctx.fill();
      }
      const fSize = node.fontSize || 36;
      const fWeight = node.fontWeight || 600;
      const fStyle = node.fontStyle || "normal";
      const fFamily = node.fontFamily || "DM Sans";
      ctx.font = `${fStyle} ${fWeight} ${fSize}px "${fFamily}", "DM Sans", sans-serif`;
      ctx.fillStyle = fillStyle;
      ctx.textBaseline = "top";
      ctx.textAlign = node.textAlign || "left";
      const rawText = transformText(node.text || "", node.textTransform);
      const lines = rawText.split("\n");
      const lineStep = fSize * (node.lineHeight || 1.25);
      const tx = node.textAlign === "center" ? node.width / 2 : node.textAlign === "right" ? node.width : 0;

      lines.forEach((line, i) => {
        const yPos = i * (lineStep + (node.paragraphSpacing || 0));
        if (node.textOutlineWidth && node.textOutlineColor) {
          ctx.strokeStyle = node.textOutlineColor;
          ctx.lineWidth = node.textOutlineWidth;
          ctx.strokeText(line, tx, yPos, node.width);
        }
        ctx.fillText(line, tx, yPos, node.width);
      });
    }

    ctx.restore();
  }

  return canvas;
}

export function serializeArtboardToSvg(artboard: Artboard, nodes: GraphicNode[]): string {
  const artNodes = nodes.filter((n) => n.artboardId === artboard.id && !n.hidden);
  const defs: string[] = [];
  const bgFill =
    artboard.background.type === "linear"
      ? (() => {
          defs.push(
            `<linearGradient id="bg_grad" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${escapeXml(artboard.background.gradientFrom || artboard.background.color)}"/><stop offset="100%" stop-color="${escapeXml(artboard.background.gradientTo || "#FF5364")}"/></linearGradient>`
          );
          return "url(#bg_grad)";
        })()
      : escapeXml(artboard.background.color || "#FFFFFF");

  const body = artNodes
    .map((n, idx) => {
      const transform = `translate(${n.x + n.width / 2}, ${n.y + n.height / 2}) rotate(${n.rotation || 0}) scale(${n.flipX ? -1 : 1}, ${n.flipY ? -1 : 1}) translate(${-n.width / 2}, ${-n.height / 2})`;
      let fillVal = escapeXml(n.fill?.color || "#0F172A");
      if (n.fill?.type === "linear") {
        const gid = `ng_${idx}`;
        defs.push(
          `<linearGradient id="${gid}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${escapeXml(n.fill.gradientFrom || n.fill.color || "#0F172A")}"/><stop offset="100%" stop-color="${escapeXml(n.fill.gradientTo || "#FF5364")}"/></linearGradient>`
        );
        fillVal = `url(#${gid})`;
      } else if (n.fill?.type === "radial") {
        const gid = `ng_${idx}`;
        defs.push(
          `<radialGradient id="${gid}" cx="50%" cy="50%" r="65%"><stop offset="0%" stop-color="${escapeXml(n.fill.gradientFrom || n.fill.color || "#FF5364")}"/><stop offset="100%" stop-color="${escapeXml(n.fill.gradientTo || "#0F172A")}"/></radialGradient>`
        );
        fillVal = `url(#${gid})`;
      }
      const strokeAttr = n.strokeWidth && n.strokeColor ? ` stroke="${escapeXml(n.strokeColor)}" stroke-width="${n.strokeWidth}"` : "";
      const common = `opacity="${n.opacity ?? 1}" transform="${transform}"`;

      if (n.type === "rect") {
        return `<rect ${common} width="${n.width}" height="${n.height}" rx="${n.cornerRadius || 0}" fill="${fillVal}"${strokeAttr} />`;
      }
      if (n.type === "circle") {
        return `<ellipse ${common} cx="${n.width / 2}" cy="${n.height / 2}" rx="${n.width / 2}" ry="${n.height / 2}" fill="${fillVal}"${strokeAttr} />`;
      }
      if (n.type === "polygon") {
        const sides = n.polygonSides || 6;
        const pts = Array.from({ length: sides })
          .map((_, i) => {
            const a = (i * 2 * Math.PI) / sides - Math.PI / 2;
            return `${(n.width / 2 + (n.width / 2) * Math.cos(a)).toFixed(1)},${(n.height / 2 + (n.height / 2) * Math.sin(a)).toFixed(1)}`;
          })
          .join(" ");
        return `<polygon ${common} points="${pts}" fill="${fillVal}"${strokeAttr} />`;
      }
      if (n.type === "star") {
        const outerR = Math.min(n.width, n.height) / 2;
        const innerR = outerR * 0.44;
        const pts = Array.from({ length: 10 })
          .map((_, i) => {
            const r = i % 2 === 0 ? outerR : innerR;
            const a = (i * Math.PI) / 5 - Math.PI / 2;
            return `${(n.width / 2 + r * Math.cos(a)).toFixed(1)},${(n.height / 2 + r * Math.sin(a)).toFixed(1)}`;
          })
          .join(" ");
        return `<polygon ${common} points="${pts}" fill="${fillVal}"${strokeAttr} />`;
      }
      if (n.type === "line" || n.type === "arrow") {
        const sc = escapeXml(n.strokeColor || n.fill?.color || "#0F172A");
        const sw = Math.max(2, n.strokeWidth || 4);
        const head = Math.max(14, sw * 3.2);
        const lineSvg = `<line x1="0" y1="${n.height / 2}" x2="${n.width}" y2="${n.height / 2}" stroke="${sc}" stroke-width="${sw}" stroke-linecap="round" />`;
        const arrowHead =
          n.type === "arrow"
            ? `<polyline points="${n.width - head},${n.height / 2 - head * 0.55} ${n.width},${n.height / 2} ${n.width - head},${n.height / 2 + head * 0.55}" fill="none" stroke="${sc}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`
            : "";
        return `<g ${common}>${lineSvg}${arrowHead}</g>`;
      }
      if (n.type === "path" && n.points && n.points.length >= 2) {
        const d =
          n.points
            .map((pt, i) => `${i === 0 ? "M" : "L"} ${(pt.x * n.width).toFixed(1)} ${(pt.y * n.height).toFixed(1)}`)
            .join(" ") + (n.closedPath ? " Z" : "");
        const sc = escapeXml(n.strokeColor || n.fill?.color || "#0F172A");
        const sw = Math.max(2, n.strokeWidth || 4);
        return `<path ${common} d="${d}" fill="${n.closedPath ? fillVal : "none"}" stroke="${sc}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`;
      }
      if (n.type === "text") {
        const lines = transformText(n.text || "", n.textTransform).split("\n");
        const fSize = n.fontSize || 36;
        const anchor = n.textAlign === "center" ? "middle" : n.textAlign === "right" ? "end" : "start";
        const tx = n.textAlign === "center" ? n.width / 2 : n.textAlign === "right" ? n.width : 0;
        const tspans = lines
          .map((line, i) => `<tspan x="${tx}" dy="${i === 0 ? fSize : fSize * (n.lineHeight || 1.25)}">${escapeXml(line)}</tspan>`)
          .join("");
        return `<text ${common} font-family="${escapeXml(n.fontFamily || "DM Sans")}, sans-serif" font-size="${fSize}" font-weight="${n.fontWeight || 600}" fill="${fillVal}" text-anchor="${anchor}">${tspans}</text>`;
      }
      if (n.type === "image" && (n.retouchedSrc || n.src)) {
        let clipAttr = "";
        if (n.clipPoints && n.clipPoints.length >= 3) {
          const cpid = `cp_${idx}`;
          const pts = n.clipPoints
            .map((p) => `${(p.x * n.width).toFixed(1)},${(p.y * n.height).toFixed(1)}`)
            .join(" ");
          defs.push(`<clipPath id="${cpid}"><polygon points="${pts}" /></clipPath>`);
          clipAttr = ` clip-path="url(#${cpid})"`;
        }
        return `<image ${common}${clipAttr} href="${escapeXml(n.retouchedSrc || n.src || "")}" width="${n.width}" height="${n.height}" preserveAspectRatio="xMidYMid slice" />`;
      }
      return `<rect ${common} width="${n.width}" height="${n.height}" fill="${fillVal}"${strokeAttr} />`;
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
