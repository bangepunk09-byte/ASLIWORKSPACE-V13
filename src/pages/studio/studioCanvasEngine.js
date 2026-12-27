import { fileUrl } from "../../lib/api";

export const CANVAS_W = 900;
export const CANVAS_H = 1200;

export const MONTHS_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

export const BUILT_IN_FONTS = [
  { family: "Plus Jakarta Sans", label: "Plus Jakarta Sans", category: "Sans" },
  { family: "Playfair Display", label: "Playfair Display", category: "Serif" },
  { family: "Montserrat", label: "Montserrat", category: "Sans" },
  { family: "Poppins", label: "Poppins", category: "Sans" },
  { family: "DM Serif Display", label: "DM Serif Display", category: "Serif" },
  { family: "Barlow Condensed", label: "Barlow Condensed", category: "Display" },
  { family: "Bebas Neue", label: "Bebas Neue", category: "Display" },
  { family: "Oswald", label: "Oswald", category: "Display" },
  { family: "Lora", label: "Lora", category: "Serif" },
  { family: "Space Grotesk", label: "Space Grotesk", category: "Sans" },
  { family: "Dancing Script", label: "Dancing Script", category: "Script" },
  { family: "Pacifico", label: "Pacifico", category: "Script" },
];

export const STUDIO_TEMPLATE_CATEGORIES = [
  { value: "birthday", label: "Birthday" },
  { value: "anniversary", label: "Work Anniversary" },
  { value: "welcome", label: "Welcome New Joiner" },
  { value: "announcement", label: "Pengumuman" },
  { value: "appreciation", label: "Apresiasi" },
  { value: "custom", label: "Umum / Kustom" },
];

export const DYNAMIC_TOKENS = [
  { token: "{{nama}}", label: "Nama Lengkap", sample: "Alya Prameswari" },
  { token: "{{nama_depan}}", label: "Nama Depan", sample: "Alya" },
  { token: "{{jabatan}}", label: "Jabatan", sample: "Product Designer" },
  { token: "{{divisi}}", label: "Divisi", sample: "Product & Design" },
  { token: "{{usia}}", label: "Usia (Ultah)", sample: "27" },
  { token: "{{tahun_kerja}}", label: "Lama Kerja", sample: "2 Tahun" },
  { token: "{{bulan}}", label: "Bulan", sample: "Desember" },
  { token: "{{tahun}}", label: "Tahun", sample: String(new Date().getFullYear()) },
  { token: "{{tanggal}}", label: "Tanggal Hari Ini", sample: "25 Desember 2026" },
  { token: "{{perusahaan}}", label: "Nama Perusahaan", sample: "ASLI" },
];

let googleFontsInjected = false;
const loadedCustomFontKeys = new Set();
const imageCache = new Map();

export function ensureStudioGoogleFontsLoaded() {
  if (googleFontsInjected || typeof document === "undefined") return;
  googleFontsInjected = true;
  const href =
    "https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Serif+Display:ital@0;1&family=Dancing+Script:wght@600;700&family=Lora:ital,wght@0,500;0,700;1,500&family=Montserrat:ital,wght@0,400;0,600;0,700;0,800;1,600&family=Oswald:wght@500;600;700&family=Pacifico&family=Playfair+Display:ital,wght@0,600;0,700;0,800;1,600&family=Poppins:ital,wght@0,400;0,600;0,700;0,800;1,500&family=Space+Grotesk:wght@500;700&display=swap";
  if (!document.querySelector('link[data-studio-fonts="1"]')) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.setAttribute("data-studio-fonts", "1");
    document.head.appendChild(link);
  }
}

export async function loadCustomFontsIntoDocument(fonts = []) {
  if (typeof document === "undefined" || typeof FontFace === "undefined") return;
  const tasks = [];
  for (const f of Array.isArray(fonts) ? fonts : []) {
    if (!f?.family || !f?.url) continue;
    const key = `${f.family}::${f.url}`;
    if (loadedCustomFontKeys.has(key)) continue;
    loadedCustomFontKeys.add(key);
    const resolvedUrl = fileUrl(f.url);
    const task = (async () => {
      try {
        const res = await fetch(resolvedUrl, { credentials: "include" });
        if (!res.ok) return;
        const buf = await res.arrayBuffer();
        const face = new FontFace(f.family, buf);
        await face.load();
        document.fonts.add(face);
      } catch {
        loadedCustomFontKeys.delete(key);
      }
    })();
    tasks.push(task);
  }
  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

export function loadImageCached(rawUrl) {
  if (!rawUrl) return Promise.resolve(null);
  const url = rawUrl.startsWith("blob:") || rawUrl.startsWith("data:") ? rawUrl : fileUrl(rawUrl);
  if (imageCache.has(url)) {
    return imageCache.get(url);
  }
  const p = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => {
      imageCache.delete(url);
      resolve(null);
    };
    img.src = url;
  });
  imageCache.set(url, p);
  return p;
}

export function chunkArray(list = [], size = 4) {
  const arr = Array.isArray(list) ? list : [];
  if (arr.length === 0) return [];
  const maxPerSlide = Math.max(1, Math.min(4, Number(size) || 4));
  const out = [];
  for (let i = 0; i < arr.length; i += maxPerSlide) {
    out.push(arr.slice(i, i + maxPerSlide));
  }
  return out;
}

/**
 * Splits a flexible monthly list (e.g. 1..40 employees) into slides of at most 4 people each.
 * - mode === "balanced": distributes evenly across ceil(N/4) slides (e.g. 9 -> [3,3,3], 5 -> [3,2], 10 -> [4,3,3])
 * - mode === "sequential": fills 4 per slide in order (e.g. 9 -> [4,4,1], 5 -> [4,1])
 */
export function distributeSlides(list = [], maxPerSlide = 4, mode = "balanced") {
  const arr = Array.isArray(list) ? list : [];
  if (arr.length === 0) return [];
  const cap = Math.max(1, Math.min(4, Number(maxPerSlide) || 4));
  if (arr.length <= cap || mode === "sequential") {
    return chunkArray(arr, cap);
  }
  const slideCount = Math.ceil(arr.length / cap);
  const baseSize = Math.floor(arr.length / slideCount);
  const remainder = arr.length % slideCount;
  const out = [];
  let cursor = 0;
  for (let i = 0; i < slideCount; i += 1) {
    const count = baseSize + (i < remainder ? 1 : 0);
    out.push(arr.slice(cursor, cursor + count));
    cursor += count;
  }
  return out;
}

export function formatIndonesianDate(isoStr) {
  if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) {
    const d = new Date();
    return `${d.getDate()} ${MONTHS_ID[d.getMonth()]} ${d.getFullYear()}`;
  }
  const [y, m, d] = isoStr.split("-").map(Number);
  return `${d} ${MONTHS_ID[(m || 1) - 1] || ""} ${y}`;
}

export function resolveDynamicText(rawText, ctx = {}) {
  let out = String(rawText ?? "");
  const emp = ctx.employee || {};
  const employees = Array.isArray(ctx.employees) ? ctx.employees : emp.name ? [emp] : [];
  const fullName = String(emp.name || "Nama Karyawan").trim();
  const firstName = String(emp.nickname || fullName.split(" ")[0] || fullName).trim();
  const jobTitle = String(emp.job_title || "Karyawan").trim();
  const division = String(emp.department || emp.division || "Umum").trim();
  const age = emp.turning_age ? String(emp.turning_age) : (emp.name ? "" : "27");
  const tenureYears = emp.years_of_service ? `${emp.years_of_service} Tahun` : "2 Tahun";

  const now = new Date();
  const monthName = ctx.monthName || MONTHS_ID[now.getMonth()];
  const yearStr = String(ctx.year || now.getFullYear());
  const dateLabel = ctx.dateLabel || formatIndonesianDate(ctx.dateIso);
  const companyName = String(ctx.workspaceName || "ASLI").trim();
  const slideIndex = Number(ctx.slideIndex || 0) + 1;
  const totalSlides = Math.max(1, Number(ctx.totalSlides || 1));

  const singleMention = fullName ? `@${fullName}` : "";
  const multiMentions = employees
    .map((e) => (e?.name ? `@${e.name}` : ""))
    .filter(Boolean)
    .join(" ");

  const replacements = {
    "{{nama}}": fullName,
    "{{nama_depan}}": firstName,
    "{{jabatan}}": jobTitle,
    "{{divisi}}": division,
    "{{usia}}": age,
    "{{tahun_kerja}}": tenureYears,
    "{{bulan}}": monthName,
    "{{tahun}}": yearStr,
    "{{tanggal}}": dateLabel,
    "{{perusahaan}}": companyName,
    "{{slide}}": String(slideIndex),
    "{{total_slide}}": String(totalSlides),
    "{{mention}}": singleMention,
    "{{mentions}}": multiMentions || singleMention,
  };

  for (const [k, v] of Object.entries(replacements)) {
    out = out.split(k).join(v);
  }
  return out;
}

export function applyTextTransform(str, transform) {
  const s = String(str ?? "");
  if (transform === "uppercase") return s.toUpperCase();
  if (transform === "lowercase") return s.toLowerCase();
  if (transform === "capitalize") {
    return s.replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  return s;
}

export function getCollageSlotRects(count, collageConfig = {}) {
  const n = Math.max(1, Math.min(4, Number(count) || 1));
  const pad = Number(collageConfig.padding ?? 46);
  const gap = Number(collageConfig.gap ?? 22);
  const topOffset = Number(collageConfig.topOffset ?? 235);
  const bottomOffset = Number(collageConfig.bottomOffset ?? 124);

  const areaX = pad;
  const areaY = topOffset;
  const areaW = CANVAS_W - pad * 2;
  const areaH = Math.max(240, CANVAS_H - topOffset - bottomOffset);

  if (n === 1) {
    // Fit single 3:4 portrait neatly inside collage area
    let w = areaW * 0.76;
    let h = (w * 4) / 3;
    if (h > areaH) {
      h = areaH;
      w = (h * 3) / 4;
    }
    return [{ x: areaX + (areaW - w) / 2, y: areaY + (areaH - h) / 2, w, h }];
  }

  if (n === 2) {
    const colW = (areaW - gap) / 2;
    const h = Math.min(areaH, (colW * 4) / 3 + 70);
    const y = areaY + (areaH - h) / 2;
    return [
      { x: areaX, y, w: colW, h },
      { x: areaX + colW + gap, y, w: colW, h },
    ];
  }

  const colW = (areaW - gap) / 2;
  const rowH = (areaH - gap) / 2;

  if (n === 3) {
    return [
      { x: areaX, y: areaY, w: colW, h: rowH },
      { x: areaX + colW + gap, y: areaY, w: colW, h: rowH },
      { x: areaX + (areaW - colW) / 2, y: areaY + rowH + gap, w: colW, h: rowH },
    ];
  }

  return [
    { x: areaX, y: areaY, w: colW, h: rowH },
    { x: areaX + colW + gap, y: areaY, w: colW, h: rowH },
    { x: areaX, y: areaY + rowH + gap, w: colW, h: rowH },
    { x: areaX + colW + gap, y: areaY + rowH + gap, w: colW, h: rowH },
  ];
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCoverImage(ctx, img, x, y, w, h, focusY = 0.5, adjust = null) {
  const nw = Math.max(1, img.naturalWidth);
  const nh = Math.max(1, img.naturalHeight);
  const zoom = Math.max(1, Math.min(3, Number(adjust?.zoom ?? 1) || 1));
  const panX = Math.max(-1, Math.min(1, Number(adjust?.x ?? 0) || 0));
  const panY = Math.max(-1, Math.min(1, Number(adjust?.y ?? 0) || 0));

  const imgRatio = nw / nh;
  const boxRatio = w / Math.max(1, h);

  let baseW = nw;
  let baseH = nh;
  if (imgRatio > boxRatio) {
    baseW = nh * boxRatio;
  } else {
    baseH = nw / boxRatio;
  }

  const sw = baseW / zoom;
  const sh = baseH / zoom;
  const maxShiftX = Math.max(0, nw - sw);
  const maxShiftY = Math.max(0, nh - sh);

  // Positive panX drags image right (so source window shifts left); positive panY drags image down
  const normX = Math.max(0, Math.min(1, 0.5 - panX * 0.5));
  const normY = Math.max(0, Math.min(1, focusY - panY * 0.5));

  const sx = maxShiftX * normX;
  const sy = maxShiftY * normY;

  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function measureTextWithKerning(ctx, text, letterSpacing) {
  if (!text) return 0;
  if (!letterSpacing) return ctx.measureText(text).width;
  const chars = Array.from(text);
  let total = 0;
  for (let i = 0; i < chars.length; i += 1) {
    total += ctx.measureText(chars[i]).width;
    if (i < chars.length - 1) total += letterSpacing;
  }
  return total;
}

function drawTextLineWithKerning(ctx, text, cx, y, align, letterSpacing, mode = "fill") {
  if (!text) return;
  if (!letterSpacing) {
    ctx.textAlign = align;
    if (mode === "stroke") ctx.strokeText(text, cx, y);
    else ctx.fillText(text, cx, y);
    return;
  }
  const chars = Array.from(text);
  const totalW = measureTextWithKerning(ctx, text, letterSpacing);
  let cursorX = cx;
  if (align === "center") cursorX = cx - totalW / 2;
  else if (align === "right") cursorX = cx - totalW;
  ctx.textAlign = "left";
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    if (mode === "stroke") ctx.strokeText(ch, cursorX, y);
    else ctx.fillText(ch, cursorX, y);
    cursorX += ctx.measureText(ch).width + letterSpacing;
  }
}

function wrapLines(ctx, text, maxWidth, letterSpacing) {
  const paragraphs = String(text || "").split("\n");
  const lines = [];
  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push("");
      continue;
    }
    const words = para.split(/\s+/);
    let current = "";
    for (const w of words) {
      const candidate = current ? `${current} ${w}` : w;
      const candW = measureTextWithKerning(ctx, candidate, letterSpacing);
      if (current && candW > maxWidth) {
        lines.push(current);
        current = w;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
  }
  return lines.length > 0 ? lines : [""];
}

function getInitials(name) {
  const parts = String(name || "?")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function measureTextLayerBounds(ctx, layer, resolvedText) {
  const text = applyTextTransform(resolvedText, layer.textTransform);
  const fontFamily = layer.fontFamily || "Plus Jakarta Sans";
  const fontWeight = layer.fontWeight || 700;
  const fontStyle = layer.fontStyle === "italic" ? "italic" : "normal";
  const letterSpacing = Number(layer.letterSpacing || 0);
  const maxWidth = Math.max(80, Number(layer.width || 760));
  let fontSize = Math.max(10, Number(layer.fontSize || 44));

  const setFont = (sz) => {
    ctx.font = `${fontStyle} ${fontWeight} ${sz}px "${fontFamily}", "Plus Jakarta Sans", sans-serif`;
  };

  setFont(fontSize);

  // Auto-Fit shrinks fontSize cleanly so single-line or multi-word employee names never overflow box width
  if (layer.autoFit) {
    const rawParas = text.split("\n");
    while (fontSize > 14) {
      setFont(fontSize);
      const widest = Math.max(...rawParas.map((p) => measureTextWithKerning(ctx, p, letterSpacing)));
      if (widest <= maxWidth) break;
      fontSize -= 2;
    }
  }

  setFont(fontSize);
  const lines = wrapLines(ctx, text, maxWidth, letterSpacing);
  const lineHeightPx = fontSize * Number(layer.lineHeight || 1.2);
  const totalHeight = Math.max(lineHeightPx, lines.length * lineHeightPx);

  return { fontSize, lines, lineHeightPx, totalHeight, boxWidth: maxWidth };
}

function drawEditorialStripCollage(ctx, template, slideEmployees, loadedImgs, slotOffsets = []) {
  const cc = template.collage_config || {};
  const count = Math.max(1, Math.min(4, slideEmployees.length));
  const stripH = CANVAS_H / count;
  const baseBg = template.backgroundColor || cc.slotLabelBg || "#4A0E1B";
  const labelColor = cc.slotLabelColor || "#F8F3E6";
  const subColor = cc.slotSubColor || "#FF5364";
  const accentColor = cc.accentColor || subColor || "#FF5364";
  const nameFont = cc.nameFontFamily || "Plus Jakarta Sans";
  const subFont = cc.subFontFamily || "Plus Jakarta Sans";
  const nameScale = Math.max(0.65, Math.min(1.5, Number(cc.nameFontScale ?? 1) || 1));
  const subScale = Math.max(0.65, Math.min(1.5, Number(cc.subFontScale ?? 1) || 1));
  const slotBoxes = [];

  slideEmployees.slice(0, 4).forEach((emp, idx) => {
    const y0 = idx * stripH;
    const isPhotoRight = idx % 2 === 0;
    const img = loadedImgs[idx];
    const adj = slotOffsets[idx] || null;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y0, CANVAS_W, stripH);
    ctx.clip();

    // Base strip fill with subtle alternating depth
    ctx.fillStyle = baseBg;
    ctx.fillRect(0, y0, CANVAS_W, stripH);
    if (idx % 2 === 1) {
      ctx.fillStyle = "rgba(0,0,0,0.12)";
      ctx.fillRect(0, y0, CANVAS_W, stripH);
    }

    // Photo region (~58% width for 2-4 strips, 60% for solo strip)
    const photoW = Math.round(CANVAS_W * (count === 1 ? 0.62 : 0.58));
    const photoX = isPhotoRight ? CANVAS_W - photoW : 0;

    slotBoxes.push({
      idx,
      x: 0,
      y: y0,
      w: CANVAS_W,
      h: stripH,
      photoX,
      photoY: y0,
      photoW,
      photoH: stripH,
      empName: emp?.name || `Slot ${idx + 1}`,
    });

    if (img) {
      drawCoverImage(ctx, img, photoX, y0, photoW, stripH, count === 1 ? 0.28 : 0.24, adj);
    } else {
      const phGrad = ctx.createLinearGradient(photoX, y0, photoX + photoW, y0 + stripH);
      phGrad.addColorStop(0, "rgba(255,255,255,0.06)");
      phGrad.addColorStop(1, "rgba(0,0,0,0.22)");
      ctx.fillStyle = phGrad;
      ctx.fillRect(photoX, y0, photoW, stripH);

      const cx = photoX + photoW * (isPhotoRight ? 0.6 : 0.4);
      const cy = y0 + stripH * 0.46;
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.beginPath();
      ctx.arc(cx, cy, Math.min(stripH * 0.26, 82), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      ctx.font = `700 ${Math.round(Math.min(stripH * 0.14, 46))}px "${nameFont}", "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(getInitials(emp?.name), cx, cy);
    }

    // Seamless horizontal blend gradient melting photo edge into strip background
    const fadeW = Math.round(photoW * 0.48);
    if (isPhotoRight) {
      const innerGrad = ctx.createLinearGradient(photoX, 0, photoX + fadeW, 0);
      innerGrad.addColorStop(0, baseBg);
      innerGrad.addColorStop(0.42, hexToRgba(baseBg, 0.8));
      innerGrad.addColorStop(1, hexToRgba(baseBg, 0));
      ctx.fillStyle = innerGrad;
      ctx.fillRect(photoX - 2, y0, fadeW + 4, stripH);

      const rightVignette = ctx.createLinearGradient(CANVAS_W - 70, 0, CANVAS_W, 0);
      rightVignette.addColorStop(0, hexToRgba(baseBg, 0));
      rightVignette.addColorStop(1, hexToRgba(baseBg, 0.35));
      ctx.fillStyle = rightVignette;
      ctx.fillRect(CANVAS_W - 70, y0, 70, stripH);
    } else {
      const innerGrad = ctx.createLinearGradient(photoX + photoW, 0, photoX + photoW - fadeW, 0);
      innerGrad.addColorStop(0, baseBg);
      innerGrad.addColorStop(0.42, hexToRgba(baseBg, 0.8));
      innerGrad.addColorStop(1, hexToRgba(baseBg, 0));
      ctx.fillStyle = innerGrad;
      ctx.fillRect(photoX + photoW - fadeW - 2, y0, fadeW + 4, stripH);

      const leftVignette = ctx.createLinearGradient(0, 0, 70, 0);
      leftVignette.addColorStop(0, hexToRgba(baseBg, 0.35));
      leftVignette.addColorStop(1, hexToRgba(baseBg, 0));
      ctx.fillStyle = leftVignette;
      ctx.fillRect(0, y0, 70, stripH);
    }

    // Outer edge accent tick (coral red + cream)
    const tickH = Math.min(54, Math.round(stripH * 0.22));
    const tickY = count === 1 ? CANVAS_H - 170 : y0 + Math.round((stripH - tickH) / 2);
    const tickX = isPhotoRight ? 0 : CANVAS_W - 9;
    ctx.fillStyle = accentColor;
    ctx.fillRect(tickX, tickY, 9, Math.round(tickH * 0.54));
    ctx.fillStyle = labelColor;
    ctx.fillRect(tickX, tickY + Math.round(tickH * 0.54), 9, Math.round(tickH * 0.46));

    // Employee Name + Division & Tenure label
    // Keeps a clean center corridor (x: 310..590) so names NEVER collide with centered WORK ANNIVERSARY title
    if (cc.showSlotLabel !== false) {
      const centerY = count === 1 ? CANVAS_H - 144 : y0 + stripH / 2;
      const hasBadge = cc.showTenureBadge !== false && Boolean(emp?.years_of_service);
      const badgeR = count === 1 ? 26 : 22;
      const badgeCx = isPhotoRight ? 44 : CANVAS_W - 44;

      if (hasBadge) {
        ctx.save();
        ctx.strokeStyle = hexToRgba(labelColor, 0.78);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(badgeCx, centerY, badgeR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = labelColor;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `800 ${count === 1 ? 18 : 15}px "${subFont}", "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(`${emp.years_of_service}Y`, badgeCx, centerY + 1);
        ctx.restore();
      }

      const textAnchorX = isPhotoRight
        ? hasBadge
          ? 80
          : 34
        : hasBadge
        ? CANVAS_W - 80
        : CANVAS_W - 34;
      const textMaxW = count === 1 ? 300 : hasBadge ? 228 : 268;
      const textAlign = isPhotoRight ? "left" : "right";

      const empName = String(emp?.name || "KARYAWAN").trim().toUpperCase();
      const jobRole = String(emp?.job_title || "").trim();
      const division = String(emp?.department || emp?.division || "").trim();
      const subParts = [];
      if (jobRole) subParts.push(jobRole.toUpperCase());
      if (division && division.toUpperCase() !== jobRole.toUpperCase()) {
        subParts.push(division.toUpperCase());
      }
      if (subParts.length === 0) subParts.push("KARYAWAN");
      const subLine = subParts.join(" · ");

      const baseNameSize = Math.round((count === 1 ? 34 : count === 2 ? 30 : 24) * nameScale);
      let nameSize = baseNameSize;
      ctx.font = `700 ${nameSize}px "${nameFont}", "Plus Jakarta Sans", sans-serif`;
      let nameLines = wrapLines(ctx, empName, textMaxW, 1.1);
      while (
        nameSize > 14 &&
        (nameLines.length > 2 || nameLines.some((ln) => measureTextWithKerning(ctx, ln, 1.1) > textMaxW))
      ) {
        nameSize -= 1;
        ctx.font = `700 ${nameSize}px "${nameFont}", "Plus Jakarta Sans", sans-serif`;
        nameLines = wrapLines(ctx, empName, textMaxW, 1.1);
      }
      if (nameLines.length > 2) {
        nameLines = [nameLines[0], nameLines.slice(1).join(" ")];
      }

      const nameLineH = Math.round(nameSize * 1.16);
      const nameBlockH = nameLines.length * nameLineH;
      const baseSubSize = Math.round((count === 1 ? 18 : count === 2 ? 17 : 14.5) * subScale);
      let subSize = baseSubSize;
      if (subLine) {
        while (subSize > 10) {
          ctx.font = `600 ${subSize}px "${subFont}", "Plus Jakarta Sans", sans-serif`;
          if (measureTextWithKerning(ctx, subLine, 1.4) <= textMaxW) break;
          subSize -= 1;
        }
      }
      const subGap = subLine ? 8 : 0;
      const totalBlockH = nameBlockH + (subLine ? subGap + subSize : 0);
      const blockTop = centerY - totalBlockH / 2;

      ctx.fillStyle = labelColor;
      ctx.textBaseline = "middle";
      ctx.font = `700 ${nameSize}px "${nameFont}", "Plus Jakarta Sans", sans-serif`;
      nameLines.forEach((ln, lineIdx) => {
        const ly = blockTop + nameLineH / 2 + lineIdx * nameLineH;
        drawTextLineWithKerning(ctx, ln, textAnchorX, ly, textAlign, 1.1, "fill");
      });

      if (subLine) {
        ctx.fillStyle = subColor;
        ctx.font = `600 ${subSize}px "${subFont}", "Plus Jakarta Sans", sans-serif`;
        drawTextLineWithKerning(
          ctx,
          subLine,
          textAnchorX,
          blockTop + nameBlockH + subGap + subSize / 2,
          textAlign,
          1.4,
          "fill"
        );
      }
    }

    // Crisp hairline divider between horizontal strips
    if (idx > 0) {
      ctx.fillStyle = "rgba(255,255,255,0.09)";
      ctx.fillRect(0, y0, CANVAS_W, 1.5);
    }

    ctx.restore();
  });

  return slotBoxes;
}

export async function renderTemplateToCanvas(canvas, template, context = {}) {
  if (!canvas || !template) return { layerBoxes: {}, slotBoxes: [] };
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { layerBoxes: {}, slotBoxes: [] };

  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {}
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // 1. Background
  ctx.fillStyle = template.backgroundColor || "#0F172A";
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // 2. Portrait OR Collage Media Layer
  const layoutMode = template.layout_mode === "collage" ? "collage" : "single";
  let slotBoxes = [];

  if (layoutMode === "single") {
    const photoUrl =
      context.dummyPhotoUrl ||
      context.employee?.portrait_photo_url ||
      context.backgroundPhotoUrl ||
      (context.allowTemplateDummy ? template.dummy_photo_url : "") ||
      "";
    const singleAdjust = context.photoAdjust || template.photo_adjust || null;
    slotBoxes = [{ idx: 0, x: 0, y: 0, w: CANVAS_W, h: CANVAS_H, photoX: 0, photoY: 0, photoW: CANVAS_W, photoH: CANVAS_H }];

    if (photoUrl) {
      const img = await loadImageCached(photoUrl);
      if (img) {
        drawCoverImage(ctx, img, 0, 0, CANVAS_W, CANVAS_H, 0.34, singleAdjust);
      }
    } else if (context.showPlaceholder !== false) {
      const grad = ctx.createLinearGradient(0, 0, CANVAS_W, CANVAS_H);
      grad.addColorStop(0, "#1E293B");
      grad.addColorStop(0.5, "#0F172A");
      grad.addColorStop(1, "#1E1B4B");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      ctx.save();
      ctx.fillStyle = "rgba(255,255,255,0.06)";
      ctx.beginPath();
      ctx.arc(CANVAS_W / 2, 420, 115, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(CANVAS_W / 2, 740, 210, 175, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.38)";
      ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText("AREA FOTO POTRET 3:4 KARYAWAN", CANVAS_W / 2, 600);
      ctx.font = '500 17px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = "rgba(255,255,255,0.26)";
      ctx.fillText("Tempel foto dummy di tombol bawah atau tekan Ctrl+V", CANVAS_W / 2, 636);
      ctx.restore();
    }
  } else {
    // Collage 1..4 slots (default: editorial horizontal strips)
    const slideEmployees =
      Array.isArray(context.slideEmployees) && context.slideEmployees.length > 0
        ? context.slideEmployees.slice(0, 4)
        : [{ name: "Alya Prameswari", job_title: "Product Designer", department: "Product & Design", years_of_service: 2 }];
    const cc = template.collage_config || {};
    const dummySlots = Array.isArray(context.dummyCollagePhotos)
      ? context.dummyCollagePhotos
      : context.allowTemplateDummy && Array.isArray(template.dummy_collage_photos)
      ? template.dummy_collage_photos
      : [];

    const resolvedSlotOffsets = slideEmployees.map((emp, idx) => {
      if (context.slotOffsetsByUserId && emp?.user_id && context.slotOffsetsByUserId[emp.user_id]) {
        return context.slotOffsetsByUserId[emp.user_id];
      }
      if (Array.isArray(context.slotOffsets) && context.slotOffsets[idx]) {
        return context.slotOffsets[idx];
      }
      if (Array.isArray(cc.slotOffsets) && cc.slotOffsets[idx]) {
        return cc.slotOffsets[idx];
      }
      return null;
    });

    const loadedImgs = await Promise.all(
      slideEmployees.map((emp, idx) =>
        loadImageCached(dummySlots[idx] || emp?.portrait_photo_url || emp?.picture || "")
      )
    );

    if (cc.style !== "grid_cards") {
      slotBoxes = drawEditorialStripCollage(ctx, template, slideEmployees, loadedImgs, resolvedSlotOffsets);
    } else {
      const rects = getCollageSlotRects(slideEmployees.length, cc);
      const radius = Number(cc.borderRadius ?? 24);
      const nameFont = cc.nameFontFamily || "Plus Jakarta Sans";
      const subFont = cc.subFontFamily || "Plus Jakarta Sans";
      const nameScale = Math.max(0.65, Math.min(1.5, Number(cc.nameFontScale ?? 1) || 1));
      const subScale = Math.max(0.65, Math.min(1.5, Number(cc.subFontScale ?? 1) || 1));

      slideEmployees.forEach((emp, idx) => {
        const rect = rects[idx];
        if (!rect) return;
        const img = loadedImgs[idx];
        const adj = resolvedSlotOffsets[idx] || null;
        slotBoxes.push({
          idx,
          x: rect.x,
          y: rect.y,
          w: rect.w,
          h: rect.h,
          photoX: rect.x,
          photoY: rect.y,
          photoW: rect.w,
          photoH: rect.h,
          empName: emp?.name || `Slot ${idx + 1}`,
        });

        ctx.save();
        drawRoundedRectPath(ctx, rect.x, rect.y, rect.w, rect.h, radius);
        ctx.clip();

        if (img) {
          drawCoverImage(ctx, img, rect.x, rect.y, rect.w, rect.h, 0.28, adj);
        } else {
          const g = ctx.createLinearGradient(rect.x, rect.y, rect.x + rect.w, rect.y + rect.h);
          g.addColorStop(0, "#334155");
          g.addColorStop(1, "#0F172A");
          ctx.fillStyle = g;
          ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

          ctx.fillStyle = "rgba(255,255,255,0.12)";
          ctx.beginPath();
          ctx.arc(rect.x + rect.w / 2, rect.y + rect.h * 0.42, Math.min(rect.w, rect.h) * 0.22, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = "#F8FAFC";
          ctx.font = `800 ${Math.round(Math.min(rect.w, rect.h) * 0.16)}px "${nameFont}", "Plus Jakarta Sans", sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(getInitials(emp?.name), rect.x + rect.w / 2, rect.y + rect.h * 0.43);
        }

        if (cc.showSlotLabel !== false) {
          const labelH = Math.min(126, Math.max(80, rect.h * 0.28));
          const grad = ctx.createLinearGradient(0, rect.y + rect.h - labelH * 1.4, 0, rect.y + rect.h);
          grad.addColorStop(0, "rgba(9,13,22,0)");
          grad.addColorStop(0.5, "rgba(9,13,22,0.72)");
          grad.addColorStop(1, cc.slotLabelBg || "#090D16");
          ctx.fillStyle = grad;
          ctx.fillRect(rect.x, rect.y + rect.h - labelH * 1.4, rect.w, labelH * 1.4);

          const padX = 18;
          const maxLabelW = rect.w - padX * 2;
          const empName = String(emp?.name || "Karyawan").trim();
          let nameSize = Math.round((slideEmployees.length <= 2 ? 28 : 23) * nameScale);
          while (nameSize > 13) {
            ctx.font = `700 ${nameSize}px "${nameFont}", "Plus Jakarta Sans", sans-serif`;
            if (ctx.measureText(empName).width <= maxLabelW) break;
            nameSize -= 1;
          }
          ctx.fillStyle = cc.slotLabelColor || "#FFFFFF";
          ctx.textAlign = "center";
          ctx.textBaseline = "alphabetic";
          ctx.fillText(empName, rect.x + rect.w / 2, rect.y + rect.h - 38);

          const jobRole = String(emp?.job_title || "").trim();
          const division = String(emp?.department || emp?.division || "").trim();
          const subParts = [];
          if (jobRole) subParts.push(jobRole);
          if (division && division.toLowerCase() !== jobRole.toLowerCase()) {
            subParts.push(division);
          }
          const subText = subParts.join(" · ");
          if (subText) {
            let subSize = Math.round((slideEmployees.length <= 2 ? 17 : 15) * subScale);
            while (subSize > 11) {
              ctx.font = `600 ${subSize}px "${subFont}", "Plus Jakarta Sans", sans-serif`;
              if (ctx.measureText(subText).width <= maxLabelW) break;
              subSize -= 1;
            }
            ctx.fillStyle = cc.slotSubColor || "#FF5364";
            ctx.fillText(subText, rect.x + rect.w / 2, rect.y + rect.h - 15);
          }
        }

        ctx.restore();

        ctx.save();
        drawRoundedRectPath(ctx, rect.x, rect.y, rect.w, rect.h, radius);
        ctx.strokeStyle = "rgba(255,255,255,0.16)";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      });
    }

    // Optional clean multi-slide indicator pill at top-right when totalSlides > 1 (e.g. 9 people = 3 slides)
    const totalSlides = Number(context.totalSlides || 1);
    const slideIdxNum = Number(context.slideIndex || 0);
    if (totalSlides > 1 && cc.showSlideBadge !== false) {
      const badgeText = `${slideIdxNum + 1} / ${totalSlides}`;
      ctx.save();
      ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
      const tw = ctx.measureText(badgeText).width;
      const bw = tw + 30;
      const bh = 36;
      const bx = CANVAS_W - bw - 26;
      const by = 24;
      drawRoundedRectPath(ctx, bx, by, bw, bh, 18);
      ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = "#FFFFFF";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(badgeText, bx + bw / 2, by + bh / 2 + 1);
      ctx.restore();
    }
  }

  // 3. Scrim Gradients
  const scrim = template.scrim || {};
  if (scrim.topEnabled) {
    const h = Math.round(CANVAS_H * Math.max(0.05, Math.min(0.85, Number(scrim.topHeight ?? 0.24))));
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, hexToRgba(scrim.topColor || "#090D16", Number(scrim.topOpacity ?? 0.42)));
    g.addColorStop(1, hexToRgba(scrim.topColor || "#090D16", 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CANVAS_W, h);
  }
  if (scrim.bottomEnabled) {
    const h = Math.round(CANVAS_H * Math.max(0.05, Math.min(0.85, Number(scrim.bottomHeight ?? 0.45))));
    const g = ctx.createLinearGradient(0, CANVAS_H - h, 0, CANVAS_H);
    g.addColorStop(0, hexToRgba(scrim.bottomColor || "#090D16", 0));
    g.addColorStop(0.55, hexToRgba(scrim.bottomColor || "#090D16", Number(scrim.bottomOpacity ?? 0.8) * 0.72));
    g.addColorStop(1, hexToRgba(scrim.bottomColor || "#090D16", Number(scrim.bottomOpacity ?? 0.8)));
    ctx.fillStyle = g;
    ctx.fillRect(0, CANVAS_H - h, CANVAS_W, h);
  }

  // 4. Layers (Text & PNG Overlays)
  const layerBoxes = {};
  const layers = Array.isArray(template.layers) ? template.layers : [];
  for (const layer of layers) {
    if (!layer || layer.hidden) continue;

    if (layer.type === "image") {
      const img = await loadImageCached(layer.url);
      const w = Number(layer.width || 240);
      const h = Number(layer.height || 240);
      const cx = Number(layer.x ?? CANVAS_W / 2);
      const cy = Number(layer.y ?? CANVAS_H / 2);

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, Number(layer.opacity ?? 1)));
      ctx.translate(cx, cy);
      if (layer.rotation) ctx.rotate((Number(layer.rotation) * Math.PI) / 180);
      if (layer.flipX) ctx.scale(-1, 1);
      if (img) {
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
      } else {
        ctx.strokeStyle = "rgba(255,255,255,0.4)";
        ctx.setLineDash([8, 6]);
        ctx.strokeRect(-w / 2, -h / 2, w, h);
      }
      ctx.restore();

      layerBoxes[layer.id] = { x: cx - w / 2, y: cy - h / 2, w, h, cx, cy };
      continue;
    }

    // Text layer
    const resolved = resolveDynamicText(layer.content, context);
    const { fontSize, lines, lineHeightPx, totalHeight, boxWidth } = measureTextLayerBounds(ctx, layer, resolved);
    const cx = Number(layer.x ?? CANVAS_W / 2);
    const cy = Number(layer.y ?? CANVAS_H / 2);
    const align = layer.align || "center";
    const letterSpacing = Number(layer.letterSpacing || 0);

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, Number(layer.opacity ?? 1)));
    ctx.translate(cx, cy);
    if (layer.rotation) ctx.rotate((Number(layer.rotation) * Math.PI) / 180);

    const fontFamily = layer.fontFamily || "Plus Jakarta Sans";
    const fontWeight = layer.fontWeight || 700;
    const fontStyle = layer.fontStyle === "italic" ? "italic" : "normal";
    ctx.font = `${fontStyle} ${fontWeight} ${fontSize}px "${fontFamily}", "Plus Jakarta Sans", sans-serif`;
    ctx.textBaseline = "alphabetic";

    if (Number(layer.shadowBlur) > 0) {
      ctx.shadowBlur = Number(layer.shadowBlur);
      ctx.shadowColor = layer.shadowColor || "rgba(0,0,0,0.45)";
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = Math.round(Number(layer.shadowBlur) * 0.18);
    }

    const anchorX = align === "left" ? -boxWidth / 2 : align === "right" ? boxWidth / 2 : 0;
    const nonEmptyLines = lines.filter((l) => String(l || "").trim().length > 0);
    const firstSample = nonEmptyLines[0] || "H";
    const lastSample = nonEmptyLines[nonEmptyLines.length - 1] || firstSample;
    const mFirst = ctx.measureText(firstSample);
    const mLast = firstSample === lastSample ? mFirst : ctx.measureText(lastSample);
    const firstAscent = mFirst.actualBoundingBoxAscent ?? fontSize * 0.72;
    const lastDescent = mLast.actualBoundingBoxDescent ?? 0;
    const spanBetweenBaselines = Math.max(0, lines.length - 1) * lineHeightPx;
    const startY = -(spanBetweenBaselines + lastDescent - firstAscent) / 2;

    lines.forEach((line, i) => {
      const ly = startY + i * lineHeightPx;
      if (Number(layer.strokeWidth) > 0) {
        ctx.lineWidth = Number(layer.strokeWidth) * 2;
        ctx.lineJoin = "round";
        ctx.strokeStyle = layer.strokeColor || "#000000";
        drawTextLineWithKerning(ctx, line, anchorX, ly, align, letterSpacing, "stroke");
      }
      ctx.fillStyle = layer.color || "#FFFFFF";
      drawTextLineWithKerning(ctx, line, anchorX, ly, align, letterSpacing, "fill");
    });

    ctx.restore();
    layerBoxes[layer.id] = {
      x: cx - boxWidth / 2,
      y: cy - totalHeight / 2,
      w: boxWidth,
      h: totalHeight,
      cx,
      cy,
    };
  }

  return { layerBoxes, slotBoxes };
}

export async function renderTemplateToBlob(template, context = {}, mimeType = "image/png", quality = 0.94) {
  const canvas = document.createElement("canvas");
  await renderTemplateToCanvas(canvas, template, { ...context, showPlaceholder: false });
  const blob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b), mimeType, quality));
  if (!blob) throw new Error("Gagal merender gambar kanvas.");
  return blob;
}

function hexToRgba(hex, alpha = 1) {
  const clean = String(hex || "#090D16").replace("#", "").trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) || 0;
    const g = parseInt(clean[1] + clean[1], 16) || 0;
    const b = parseInt(clean[2] + clean[2], 16) || 0;
    return `rgba(${r},${g},${b},${alpha})`;
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16) || 0;
    const g = parseInt(clean.slice(2, 4), 16) || 0;
    const b = parseInt(clean.slice(4, 6), 16) || 0;
    return `rgba(${r},${g},${b},${alpha})`;
  }
  return `rgba(9,13,22,${alpha})`;
}
