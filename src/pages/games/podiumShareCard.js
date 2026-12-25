// Renders a crisp 1200x675 PNG image of the ASLISPACE Live Quiz Winner Podium
// for direct attachment when sharing quiz results to Beranda.

import { AVATAR_PRESETS } from "./LiveQuizVisuals";

function hashName(str = "") {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function loadImgSafe(url) {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = setTimeout(() => resolve(null), 2600);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function truncateText(ctx, text, maxWidth) {
  const str = String(text || "");
  if (ctx.measureText(str).width <= maxWidth) return str;
  let out = str;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function drawCircularAvatar(ctx, cx, cy, radius, entry, loadedImg, isWinner) {
  const presetIdx =
    typeof entry?.avatar_id === "number" && Number.isFinite(entry.avatar_id)
      ? Math.abs(Math.floor(entry.avatar_id)) % AVATAR_PRESETS.length
      : hashName(entry?.display_name || "P") % AVATAR_PRESETS.length;
  const preset = AVATAR_PRESETS[presetIdx];

  // Outer glow ring for #1
  if (isWinner) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 9, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(251, 191, 36, 0.25)";
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();

  if (loadedImg) {
    const aspect = loadedImg.width / Math.max(1, loadedImg.height);
    let drawW = radius * 2;
    let drawH = radius * 2;
    if (aspect > 1) drawW = drawH * aspect;
    else drawH = drawW / aspect;
    ctx.drawImage(loadedImg, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
  } else {
    // Crisp illustrated circular fallback matching QuizPlayerAvatar
    ctx.fillStyle = "#1E293B";
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.fillStyle = `${preset.accent}33`;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

    // Shoulders
    ctx.fillStyle = preset.accent;
    ctx.beginPath();
    ctx.arc(cx, cy + radius * 0.92, radius * 0.72, Math.PI, 0);
    ctx.fill();

    // Head
    ctx.fillStyle = preset.skin;
    ctx.beginPath();
    ctx.arc(cx, cy - radius * 0.08, radius * 0.42, 0, Math.PI * 2);
    ctx.fill();

    // Hair cap
    ctx.fillStyle = preset.hair;
    ctx.beginPath();
    ctx.arc(cx, cy - radius * 0.18, radius * 0.43, Math.PI * 1.05, Math.PI * 1.95);
    ctx.fill();

    // Eyes
    ctx.fillStyle = "#0F172A";
    ctx.beginPath();
    ctx.arc(cx - radius * 0.14, cy - radius * 0.06, radius * 0.055, 0, Math.PI * 2);
    ctx.arc(cx + radius * 0.14, cy - radius * 0.06, radius * 0.055, 0, Math.PI * 2);
    ctx.fill();

    // Smile
    ctx.strokeStyle = "#0F172A";
    ctx.lineWidth = Math.max(2, radius * 0.055);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(cx, cy + radius * 0.04, radius * 0.14, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }
  ctx.restore();

  // Crisp border ring
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.lineWidth = isWinner ? 4.5 : 3.5;
  ctx.strokeStyle = isWinner ? "#FBBF24" : "#FFFFFF";
  ctx.stroke();
  ctx.restore();
}

function drawCrown(ctx, cx, y) {
  ctx.save();
  ctx.translate(cx, y);
  ctx.fillStyle = "#FBBF24";
  ctx.strokeStyle = "#F59E0B";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-18, 8);
  ctx.lineTo(-22, -10);
  ctx.lineTo(-8, -1);
  ctx.lineTo(0, -16);
  ctx.lineTo(8, -1);
  ctx.lineTo(22, -10);
  ctx.lineTo(18, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export async function generatePodiumShareFile({
  quizTitle = "ASLISPACE Live Quiz",
  entries = [],
  summary = null,
}) {
  const W = 1200;
  const H = 675;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const top3 = (entries || []).slice(0, 3);
  const loadedImgs = await Promise.all(top3.map((e) => loadImgSafe(e?.avatar_url)));

  // 1. Deep ASLISPACE Navy Backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, "#0F1B3D");
  bgGrad.addColorStop(0.55, "#172554");
  bgGrad.addColorStop(1, "#0B132B");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. Centered Subtle Sunburst Rays Behind Podium #1
  ctx.save();
  const sunX = W / 2;
  const sunY = 270;
  ctx.translate(sunX, sunY);
  const rayCount = 18;
  for (let i = 0; i < rayCount; i += 1) {
    const a1 = (i * Math.PI * 2) / rayCount;
    const a2 = a1 + Math.PI / (rayCount * 2.1);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 440, a1, a2);
    ctx.closePath();
    const rayGrad = ctx.createRadialGradient(0, 0, 20, 0, 0, 440);
    rayGrad.addColorStop(0, "rgba(251, 191, 36, 0.20)");
    rayGrad.addColorStop(0.6, "rgba(147, 197, 253, 0.06)");
    rayGrad.addColorStop(1, "rgba(15, 27, 61, 0)");
    ctx.fillStyle = rayGrad;
    ctx.fill();
  }
  ctx.restore();

  // Subtle curved lower wave
  ctx.save();
  ctx.fillStyle = "rgba(255, 255, 255, 0.045)";
  ctx.beginPath();
  ctx.moveTo(0, 440);
  ctx.quadraticCurveTo(360, 520, 720, 460);
  ctx.quadraticCurveTo(1040, 410, W, 455);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 3. Top Header Copy
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(191, 219, 254, 0.85)";
  ctx.font = "700 18px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillText("ASLISPACE LIVE QUIZ · PODIUM PEMENANG", W / 2, 54);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "800 36px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillText(truncateText(ctx, quizTitle, 940), W / 2, 102);

  // 4. Podium Pedestals (#2 Left, #1 Center, #3 Right)
  const baseY = 568;
  const slots = [
    {
      entry: top3[1],
      img: loadedImgs[1],
      rank: 2,
      cx: 325,
      w: 220,
      h: 155,
      topColor: "#93C5FD",
      gradStart: "#60A5FA",
      gradEnd: "#1E3A8A",
      avatarR: 40,
    },
    {
      entry: top3[0],
      img: loadedImgs[0],
      rank: 1,
      cx: 600,
      w: 256,
      h: 220,
      topColor: "#FDE68A",
      gradStart: "#F59E0B",
      gradEnd: "#B45309",
      avatarR: 50,
    },
    {
      entry: top3[2],
      img: loadedImgs[2],
      rank: 3,
      cx: 875,
      w: 220,
      h: 122,
      topColor: "#FDA4AF",
      gradStart: "#FB7185",
      gradEnd: "#9F1239",
      avatarR: 38,
    },
  ];

  for (const slot of slots) {
    const left = slot.cx - slot.w / 2;
    const topY = baseY - slot.h;

    if (slot.entry) {
      // Pedestal body
      ctx.save();
      drawRoundedRect(ctx, left, topY, slot.w, slot.h, 20);
      const pGrad = ctx.createLinearGradient(0, topY, 0, baseY);
      pGrad.addColorStop(0, slot.gradStart);
      pGrad.addColorStop(1, slot.gradEnd);
      ctx.fillStyle = pGrad;
      ctx.fill();

      // Top highlight cap
      ctx.fillStyle = slot.topColor;
      ctx.beginPath();
      ctx.moveTo(left + 16, topY);
      ctx.lineTo(left + slot.w - 16, topY);
      ctx.lineTo(left + slot.w, topY + 14);
      ctx.lineTo(left, topY + 14);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Big rank numeral
      ctx.fillStyle = "#FFFFFF";
      ctx.font = `900 ${slot.rank === 1 ? 72 : 56}px 'Plus Jakarta Sans', system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(String(slot.rank), slot.cx, topY + (slot.rank === 1 ? 105 : 82));

      // Avatar + Name + Score above pedestal
      const scoreY = topY - 16;
      const nameY = scoreY - 26;
      const avatarCy = nameY - slot.avatarR - 18;

      if (slot.rank === 1) {
        drawCrown(ctx, slot.cx, avatarCy - slot.avatarR - 20);
      }
      drawCircularAvatar(ctx, slot.cx, avatarCy, slot.avatarR, slot.entry, slot.img, slot.rank === 1);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = `800 ${slot.rank === 1 ? 23 : 19}px 'Plus Jakarta Sans', system-ui, sans-serif`;
      ctx.fillText(truncateText(ctx, slot.entry.display_name, slot.w + 20), slot.cx, nameY);

      ctx.fillStyle = "#BAE6FD";
      ctx.font = "700 17px 'Plus Jakarta Sans', system-ui, sans-serif";
      ctx.fillText(`${Number(slot.entry.total_score || 0).toLocaleString("id-ID")} poin`, slot.cx, scoreY);
    } else {
      // Muted empty pedestal
      ctx.save();
      drawRoundedRect(ctx, left, topY, slot.w, slot.h, 20);
      ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
      ctx.font = "900 48px 'Plus Jakarta Sans', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(String(slot.rank), slot.cx, topY + 74);
    }
  }

  // 5. Bottom Stats Footer Bar
  const totalPlayers = summary?.total_participants ?? entries.length;
  const avgAcc = summary?.average_accuracy ?? 0;
  const fastest = summary?.fastest_responder
    ? `Respon Tercepat: ${summary.fastest_responder.display_name} (${(
        summary.fastest_responder.average_response_time_ms / 1000
      ).toFixed(1)}s)`
    : null;

  ctx.save();
  drawRoundedRect(ctx, 130, 594, W - 260, 52, 16);
  ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  const statsText = [
    `${totalPlayers} Peserta`,
    `Akurasi Rata-rata ${avgAcc}%`,
    fastest,
  ]
    .filter(Boolean)
    .join("   ·   ");

  ctx.fillStyle = "rgba(241, 245, 249, 0.92)";
  ctx.font = "700 17px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(statsText, W / 2, 626);

  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          resolve(null);
          return;
        }
        const safeName = String(quizTitle || "live_quiz")
          .replace(/[^a-z0-9_-]+/gi, "_")
          .slice(0, 40);
        const file = new File([blob], `ASLISPACE_Podium_${safeName}.png`, {
          type: "image/png",
        });
        resolve(file);
      },
      "image/png",
      0.95
    );
  });
}
