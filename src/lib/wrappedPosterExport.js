/**
 * Client-side 16:9 Landscape PNG exporter (1920x1080) for Personal Quarterly Wrapped.
 * Matches WrappedSummaryCard16x9's orbital constellation layout 1:1 in Plus Jakarta Sans.
 */

const FONT_STACK = "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";

function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = setTimeout(() => resolve(null), 4000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

function hasRealDivision(raw) {
  const s = String(raw || "").trim();
  return Boolean(s && s.toLowerCase() !== "umum");
}

function truncateText(text, maxChars) {
  const str = String(text || "").trim();
  if (str.length <= maxChars) return str;
  return `${str.slice(0, Math.max(1, maxChars - 1)).trim()}…`;
}

function splitTwoLines(text, maxPerLine = 13) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return [truncateText(text, maxPerLine)];
  const lines = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length <= maxPerLine || !cur) {
      cur = next;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length <= 2) return lines;
  return [lines[0], truncateText(lines.slice(1).join(" "), maxPerLine)];
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawPieWedge(ctx, cx, cy, r, startDeg, endDeg, fillStyle) {
  const toRad = (d) => (d * Math.PI) / 180;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, r, toRad(startDeg), toRad(endDeg), false);
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
  ctx.restore();
}

function drawCircularPortrait(ctx, img, name, cx, cy, r) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = "#142243";
  ctx.fill();
  ctx.clip();

  if (img && img.width > 0 && img.height > 0) {
    const scale = Math.max((r * 2) / img.width, (r * 2) / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
  } else {
    const initials =
      String(name || "A")
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((s) => s[0]?.toUpperCase() || "")
        .join("") || "A";
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `800 ${Math.round(r * 0.58)}px ${FONT_STACK}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initials, cx, cy + 4);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = "#FF475C";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.restore();
}

export async function downloadQuarterlyWrappedPNG(data) {
  if (!data) return;

  try {
    if (typeof document !== "undefined" && document.fonts?.ready) {
      await Promise.race([
        document.fonts.ready,
        new Promise((r) => setTimeout(r, 800)),
      ]);
    }
  } catch {
    // non-fatal
  }

  // Exact 1.2x scale of the 1600x900 SVG coordinate space -> crisp 1920x1080 16:9 PNG
  const W = 1920;
  const H = 1080;
  const S = 1.2;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.scale(S, S);

  const qMeta = data.quarter_meta || data.quarter || {};
  const personal = data.personal_wrapped || {};
  const pUser = personal.user || {};
  const pUsage = personal.usage || personal.app_usage || {};
  const pTasks = personal.tasks || {};
  const pRhythm = personal.rhythm || {};
  const pComm = personal.communication || {};
  const pPersona = personal.persona || null;
  const pResolution = personal.resolution || null;
  const openRank = data.workspace_open_ranking || {};
  const myAward = personal.my_award || null;

  const workspaceName = String(data.workspace_name || "Aslispace").trim() || "Aslispace";
  const topBrand = Array.isArray(pTasks.top_brands) ? pTasks.top_brands[0] : null;
  const topCat = Array.isArray(pTasks.top_categories) ? pTasks.top_categories[0] : null;
  const hardest1 = Array.isArray(personal.hardest_tasks) ? personal.hardest_tasks[0] : null;
  const topContact =
    (Array.isArray(pComm.top_contacts) ? pComm.top_contacts[0] : null) ||
    (Array.isArray(personal.top_contacts) ? personal.top_contacts[0] : null);

  const resolutionTags = Array.isArray(pResolution?.focus_tags) ? pResolution.focus_tags.filter(Boolean) : [];
  const resolutionNote = String(pResolution?.note || "").trim();
  const resolutionSummary = resolutionNote
    ? resolutionNote
    : resolutionTags.length > 0
      ? resolutionTags.slice(0, 3).join(" · ")
      : "";

  const totalComm =
    Number(pComm.messages_sent || 0) +
    Number(pComm.meetings_attended || 0) +
    Number(pComm.comments_written || 0) +
    Number(pComm.reactions_given || 0);

  const rankNum = String(openRank.my_rank || 1).padStart(2, "0");
  const roleSubtitle = hasRealDivision(pUser.department)
    ? `${pUser.job_title || "Anggota Tim"} – Divisi ${String(pUser.department).trim()}`
    : `${pUser.job_title || "Anggota Tim"} – ${workspaceName}`;
  const focusLabel = truncateText(topBrand?.name || topCat?.name || workspaceName, 14);
  const awardTitleLines = splitTwoLines(myAward?.title || "Pilar Tim", 13);
  const awardMetric = truncateText(
    myAward?.headline_metric || `${pUsage.opens_count || 0}× Buka · ${pUsage.total_hours_label || "0"} Jam`,
    22
  );

  const userImg = await loadImage(pUser.avatar || pUser.avatar_url || null);

  // 1. Deep Dark Background
  const bgGrad = ctx.createRadialGradient(768, 288, 60, 768, 360, 1150);
  bgGrad.addColorStop(0, "#14161D");
  bgGrad.addColorStop(0.65, "#0E1015");
  bgGrad.addColorStop(1, "#090A0E");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 1600, 900);

  // 2. Top Header Bar
  ctx.textAlign = "left";
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `800 18px ${FONT_STACK}`;
  const wsUpper = workspaceName.toUpperCase();
  ctx.fillText(wsUpper, 54, 54);
  const wsW = ctx.measureText(wsUpper).width;

  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.font = `600 18px ${FONT_STACK}`;
  ctx.fillText("  ·  ", 54 + wsW, 54);
  const dotW = ctx.measureText("  ·  ").width;

  ctx.fillStyle = "rgba(255,255,255,0.88)";
  ctx.font = `500 18px ${FONT_STACK}`;
  ctx.fillText("Q-RECAP PERSONAL", 54 + wsW + dotW, 54);

  // Right quarter date
  ctx.textAlign = "right";
  const rangeTxt = String(qMeta.data_range_label || qMeta.range_label || "");
  ctx.fillStyle = "#FF5C72";
  ctx.font = `700 18px ${FONT_STACK}`;
  ctx.fillText(rangeTxt, 1546, 54);
  const rangeW = ctx.measureText(rangeTxt).width;

  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.font = `600 18px ${FONT_STACK}`;
  ctx.fillText("  ·  ", 1546 - rangeW, 54);
  const dot2W = ctx.measureText("  ·  ").width;

  ctx.fillStyle = "#FFFFFF";
  ctx.font = `600 18px ${FONT_STACK}`;
  ctx.fillText(String(qMeta.label || ""), 1546 - rangeW - dot2W, 54);
  ctx.textAlign = "left";

  // 3. Decorative Wireframe Semi-Circle (behind award circle)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(896, 522);
  ctx.lineTo(1052, 522);
  ctx.arc(974, 522, 78, 0, Math.PI, false);
  ctx.closePath();
  ctx.strokeStyle = "rgba(255,255,255,0.48)";
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();

  // 4. Far-Left Cream Accent Circle
  ctx.beginPath();
  ctx.arc(306, 396, 46, 0, Math.PI * 2);
  ctx.fillStyle = "#F2E2D2";
  ctx.fill();

  // 5. Left Pie-Wedge — Tasks Handled
  const lwGrad = ctx.createLinearGradient(358, 236, 526, 404);
  lwGrad.addColorStop(0, "#4A2029");
  lwGrad.addColorStop(0.48, "#B83B52");
  lwGrad.addColorStop(1, "#FF6B7D");
  drawPieWedge(ctx, 442, 320, 98, 0, 240, lwGrad);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = `800 48px ${FONT_STACK}`;
  ctx.fillText(String(pTasks.total_touched || 0), 462, 264);
  ctx.fillStyle = "rgba(255,255,255,0.86)";
  ctx.font = `500 17px ${FONT_STACK}`;
  ctx.fillText("tugas", 462, 290);
  ctx.fillText("ditangani", 462, 311);

  // 6. Center Hero Ring — Intensitas Aslispace Rank & User Name
  ctx.save();
  ctx.beginPath();
  ctx.arc(764, 264, 182, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const arcGrad = ctx.createLinearGradient(610, 100, 920, 420);
  arcGrad.addColorStop(0, "#FF7A89");
  arcGrad.addColorStop(0.45, "#FF475C");
  arcGrad.addColorStop(0.85, "#B82542");
  arcGrad.addColorStop(1, "rgba(74, 21, 34, 0.45)");
  ctx.beginPath();
  ctx.arc(764, 264, 182, (86 * Math.PI) / 180, (338 * Math.PI) / 180, false);
  ctx.strokeStyle = arcGrad;
  ctx.lineWidth = 4.5;
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.restore();

  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.font = `600 16px ${FONT_STACK}`;
  ctx.fillText("INTENSITAS", 764, 162);
  ctx.fillText("ASLISPACE", 764, 184);

  ctx.fillStyle = "#FF475C";
  ctx.font = `800 62px ${FONT_STACK}`;
  ctx.fillText(`#${rankNum}`, 764, 249);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = `800 36px ${FONT_STACK}`;
  ctx.fillText(truncateText(pUser.name || "Anggota", 20), 764, 296);

  ctx.fillStyle = "rgba(255,255,255,0.74)";
  ctx.font = `500 17px ${FONT_STACK}`;
  ctx.fillText(truncateText(roleSubtitle, 32), 764, 326);

  if (pPersona?.title) {
    ctx.fillStyle = "#FDA4AF";
    ctx.font = `700 13.5px ${FONT_STACK}`;
    ctx.fillText(truncateText(String(pPersona.title).toUpperCase(), 24), 764, 356);
  }
  ctx.textAlign = "left";

  // 7. Top-Right Coral Pie-Wedge — On-Time %
  const trGrad = ctx.createLinearGradient(1020, 106, 1170, 282);
  trGrad.addColorStop(0, "#FF5268");
  trGrad.addColorStop(0.55, "#FF6E80");
  trGrad.addColorStop(1, "#FF8897");
  drawPieWedge(ctx, 1094, 194, 88, 0, 215, trGrad);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = `800 42px ${FONT_STACK}`;
  ctx.fillText(`${pTasks.on_time_rate || 0}%`, 1104, 148);
  ctx.fillStyle = "rgba(255,255,255,0.86)";
  ctx.font = `500 17px ${FONT_STACK}`;
  ctx.fillText("On-Time", 1104, 174);

  // 8. Middle-Right Polka-Dot Medallion + Accent Dot
  ctx.save();
  ctx.beginPath();
  ctx.arc(1014, 368, 76, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = "#0E1015";
  ctx.fillRect(936, 290, 156, 156);
  ctx.fillStyle = "#FF4D63";
  for (let row = -2; row <= 2; row += 1) {
    for (let col = -2; col <= 2; col += 1) {
      ctx.beginPath();
      ctx.arc(1014 + col * 32, 368 + row * 32, 15.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(1110, 462, 26, 0, Math.PI * 2);
  ctx.fillStyle = "#FF5C72";
  ctx.fill();

  // 9. Bottom-Left Featured Circular User Portrait + Accent Dot
  drawCircularPortrait(ctx, userImg, pUser.name, 580, 506, 118);

  ctx.beginPath();
  ctx.arc(722, 566, 21, 0, Math.PI * 2);
  ctx.fillStyle = "#FF5C72";
  ctx.fill();

  // 10. Bottom-Center Dark Burgundy Award Circle
  const awGrad = ctx.createRadialGradient(856, 444, 10, 868, 486, 114);
  awGrad.addColorStop(0, "#5C1629");
  awGrad.addColorStop(0.6, "#350D19");
  awGrad.addColorStop(1, "#210811");
  ctx.save();
  ctx.beginPath();
  ctx.arc(868, 486, 104, 0, Math.PI * 2);
  ctx.fillStyle = awGrad;
  ctx.fill();
  ctx.strokeStyle = "rgba(255,92,114,0.32)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#FF475C";
  ctx.font = `800 44px ${FONT_STACK}`;
  ctx.fillText("07", 868, 452);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = `700 20px ${FONT_STACK}`;
  awardTitleLines.forEach((line, i) => {
    ctx.fillText(line, 868, awardTitleLines.length === 1 ? 494 : 486 + i * 24);
  });

  ctx.fillStyle = "rgba(255,228,230,0.82)";
  ctx.font = `500 14.5px ${FONT_STACK}`;
  ctx.fillText(awardMetric, 868, 540);
  ctx.textAlign = "left";
  ctx.restore();

  // 11. Far-Right Horizontal Comparison Bars
  const maxBarRef = Math.max(
    1,
    Number(pUsage.opens_count || 0),
    Number(pTasks.completed || 0),
    totalComm
  );
  const barRows = [
    {
      label: "Buka App",
      value: `${pUsage.opens_count || 0}×`,
      ratio: Number(pUsage.opens_count || 0) > 0 ? Math.max(0.18, Number(pUsage.opens_count || 0) / maxBarRef) : 0.14,
      color: "#FF475C",
    },
    {
      label: "Tugas Tuntas",
      value: String(pTasks.completed || 0),
      ratio: Number(pTasks.completed || 0) > 0 ? Math.max(0.18, Number(pTasks.completed || 0) / maxBarRef) : 0.16,
      color: "#FDA4AF",
    },
    {
      label: "Interaksi",
      value: String(totalComm),
      ratio: totalComm > 0 ? Math.max(0.18, totalComm / maxBarRef) : 0.16,
      color: "#94A3B8",
    },
  ];

  barRows.forEach((row, idx) => {
    const y = 312 + idx * 33;
    const trackW = 264;
    const fillW = Math.round(trackW * Math.min(1, row.ratio));

    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    ctx.font = `600 16px ${FONT_STACK}`;
    ctx.fillText(row.label, 1218, y + 13);
    ctx.textAlign = "left";

    roundRect(ctx, 1236, y, trackW, 16, 2);
    ctx.fillStyle = "rgba(255,255,255,0.09)";
    ctx.fill();

    roundRect(ctx, 1236, y, fillW, 16, 2);
    ctx.fillStyle = row.color;
    ctx.fill();

    ctx.fillStyle = "#FFFFFF";
    ctx.font = `800 16px ${FONT_STACK}`;
    ctx.fillText(row.value, 1516, y + 13);
  });

  // 12. Bottom 5-Column Hairline Pin-Drop Strip
  const pinColumns = [
    {
      kicker: "WAKTUMU",
      val: `${pUsage.total_hours_label || "0"} jam`,
      sub: `${pUsage.active_days_count || 0} hari aktif`,
    },
    {
      kicker: "TUGAS MENANTANG",
      val: hardest1 ? truncateText(hardest1.duration_label, 12) : "—",
      sub: hardest1 ? truncateText(hardest1.title, 18) : "Lancar tuntas",
    },
    {
      kicker: "PRIME TIME",
      val: pRhythm.longest_streak_days ? `${pRhythm.longest_streak_days}h streak` : "—",
      sub: truncateText(pRhythm.peak_weekday_label || pRhythm.prime_hour_label || "Ritme kerja", 16),
    },
    {
      kicker: "REKAN #1",
      val: topContact ? truncateText(String(topContact.user?.name || "").split(" ")[0], 12) : "Tim",
      sub: topContact
        ? `${topContact.dm_messages} DM · ${topContact.shared_tasks} tugas`
        : `${totalComm} interaksi`,
    },
    {
      kicker: "FOKUS UTAMA",
      val: focusLabel,
      sub: `${pTasks.checkpoints_done || 0} checkpoint`,
    },
  ];

  pinColumns.forEach((col, idx) => {
    const x = 228 + idx * 246;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, 656);
    ctx.lineTo(x, 726);
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x, 730, 5, 0, Math.PI * 2);
    ctx.fillStyle = "#FECDD3";
    ctx.fill();

    ctx.fillStyle = "rgba(255,255,255,0.74)";
    ctx.font = `600 13.5px ${FONT_STACK}`;
    ctx.fillText(col.kicker, x + 22, 671);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = `800 24px ${FONT_STACK}`;
    ctx.fillText(col.val, x + 22, 703);

    ctx.fillStyle = "rgba(255,255,255,0.72)";
    ctx.font = `500 15px ${FONT_STACK}`;
    ctx.fillText(col.sub, x + 22, 729);
    ctx.restore();
  });

  // 13. Bottom Crimson Horizon Dome + Closing Message
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 882);
  ctx.quadraticCurveTo(800, 660, 1600, 882);
  ctx.lineTo(1600, 900);
  ctx.lineTo(0, 900);
  ctx.closePath();
  const domeGrad = ctx.createRadialGradient(800, 770, 40, 800, 880, 900);
  domeGrad.addColorStop(0, "rgba(158, 22, 57, 0.95)");
  domeGrad.addColorStop(0.46, "rgba(89, 11, 33, 0.92)");
  domeGrad.addColorStop(1, "rgba(26, 6, 13, 0.98)");
  ctx.fillStyle = domeGrad;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, 882);
  ctx.quadraticCurveTo(800, 660, 1600, 882);
  const rimGrad = ctx.createLinearGradient(0, 882, 1600, 882);
  rimGrad.addColorStop(0, "rgba(76, 5, 25, 0.2)");
  rimGrad.addColorStop(0.25, "rgba(190, 18, 60, 0.75)");
  rimGrad.addColorStop(0.5, "#FF475C");
  rimGrad.addColorStop(0.75, "rgba(190, 18, 60, 0.75)");
  rimGrad.addColorStop(1, "rgba(76, 5, 25, 0.2)");
  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  ctx.textAlign = "center";
  if (resolutionSummary) {
    ctx.fillStyle = "#FECDD3";
    ctx.font = `700 16px ${FONT_STACK}`;
    ctx.fillText(
      `Target ${qMeta.next_quarter_label || "Kuartal Depan"}: ${truncateText(resolutionSummary, 66)}`,
      800,
      822
    );
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `600 20px ${FONT_STACK}`;
    ctx.fillText(
      `Terima kasih sudah berjuang di ${qMeta.label || "kuartal ini"} — teruslah melaju bersama ${workspaceName}!`,
      800,
      854
    );
  } else {
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `600 21px ${FONT_STACK}`;
    ctx.fillText(
      `Terima kasih sudah berjuang di ${qMeta.label || "kuartal ini"} — teruslah melaju bersama ${workspaceName}!`,
      800,
      842
    );
  }
  ctx.restore();

  const safeUser = String(pUser.name || "personal")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const safeQuarter = String(qMeta.key || "q-recap").toLowerCase();
  const filename = `q-recap-${safeUser}-${safeQuarter}-16x9.png`;

  const url = canvas.toDataURL("image/png");
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
