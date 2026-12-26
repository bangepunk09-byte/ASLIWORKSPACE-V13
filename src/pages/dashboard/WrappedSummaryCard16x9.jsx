import { useId, useState } from "react";
import { createPortal } from "react-dom";
import { Maximize2, X } from "lucide-react";
import { playQrappedSound } from "../../lib/sound";

const JAKARTA_FONT = "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";

function cleanGroupName(raw, workspaceName) {
  const s = String(raw || "").trim();
  if (!s || s.toLowerCase() === "umum") return workspaceName;
  return s;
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

function splitTwoLines(text, maxPerLine = 12) {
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

/**
 * Generates an SVG pie-wedge sector path (clockwise from startDeg to endDeg).
 * 0 deg = 3 o'clock, 90 deg = 6 o'clock, 180 deg = 9 o'clock, 270 deg = 12 o'clock.
 */
function describePieWedge(cx, cy, r, startDeg, endDeg) {
  const toRad = (d) => (d * Math.PI) / 180;
  const x1 = cx + r * Math.cos(toRad(startDeg));
  const y1 = cy + r * Math.sin(toRad(startDeg));
  const x2 = cx + r * Math.cos(toRad(endDeg));
  const y2 = cy + r * Math.sin(toRad(endDeg));
  const sweep = ((endDeg - startDeg) % 360 + 360) % 360;
  const largeArc = sweep > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
}

function describeArc(cx, cy, r, startDeg, endDeg) {
  const toRad = (d) => (d * Math.PI) / 180;
  const x1 = cx + r * Math.cos(toRad(startDeg));
  const y1 = cy + r * Math.sin(toRad(startDeg));
  const x2 = cx + r * Math.cos(toRad(endDeg));
  const y2 = cy + r * Math.sin(toRad(endDeg));
  const sweep = ((endDeg - startDeg) % 360 + 360) % 360;
  const largeArc = sweep > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

/**
 * Interactive 16:9 Landscape Personal Quarterly Wrapped Summary Card
 * Exact orbital constellation layout summarizing all 8 slides in 100% Plus Jakarta Sans.
 */
export function WrappedSummaryCard16x9({ data, onJumpSlide, sfxMuted = false }) {
  const [activeZone, setActiveZone] = useState(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const uid = useId().replace(/:/g, "");

  if (!data) return null;

  const qMeta = data.quarter_meta || data.quarter || {};
  const personal = data.personal_wrapped || {};
  const pUser = personal.user || {};
  const pUsage = personal.usage || personal.app_usage || {};
  const pTasks = personal.tasks || {};
  const pRhythm = personal.rhythm || {};
  const pComm = personal.communication || {};
  const pPersona = personal.persona || null;
  const pKudos = personal.kudos_received || {};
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
  const headerRangeLabel = qMeta.data_range_label || qMeta.range_label || "";

  const totalComm =
    Number(pComm.messages_sent || 0) +
    Number(pComm.meetings_attended || 0) +
    Number(pComm.comments_written || 0) +
    Number(pComm.reactions_given || 0);

  const rankNum = String(openRank.my_rank || 1).padStart(2, "0");
  const avatarSrc = !avatarBroken ? pUser.avatar || pUser.avatar_url || "" : "";
  const initials = String(pUser.name || "A")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() || "")
    .join("") || "A";

  const roleSubtitle = hasRealDivision(pUser.department)
    ? `${pUser.job_title || "Anggota Tim"} – Divisi ${String(pUser.department).trim()}`
    : `${pUser.job_title || "Anggota Tim"} – ${workspaceName}`;

  const focusLabel = truncateText(
    topBrand?.name || topCat?.name || workspaceName,
    14
  );

  const awardTitleLines = splitTwoLines(myAward?.title || "Pilar Tim", 13);
  const awardMetric = truncateText(
    myAward?.headline_metric || `${pUsage.opens_count || 0}× Buka · ${pUsage.total_hours_label || "0"} Jam`,
    22
  );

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
      zone: "usage",
    },
    {
      label: "Tugas Tuntas",
      value: String(pTasks.completed || 0),
      ratio: Number(pTasks.completed || 0) > 0 ? Math.max(0.18, Number(pTasks.completed || 0) / maxBarRef) : 0.16,
      color: "#FDA4AF",
      zone: "tasks",
    },
    {
      label: "Interaksi",
      value: String(totalComm),
      ratio: totalComm > 0 ? Math.max(0.18, totalComm / maxBarRef) : 0.16,
      color: "#94A3B8",
      zone: "contact",
    },
  ];

  const pinColumns = [
    {
      key: "usage",
      kicker: "WAKTUMU",
      val: `${pUsage.total_hours_label || "0"} jam`,
      sub: `${pUsage.active_days_count || 0} hari aktif`,
    },
    {
      key: "hardest",
      kicker: "TUGAS MENANTANG",
      val: hardest1 ? truncateText(hardest1.duration_label, 12) : "—",
      sub: hardest1 ? truncateText(hardest1.title, 18) : "Lancar tuntas",
    },
    {
      key: "rhythm",
      kicker: "PRIME TIME",
      val: pRhythm.longest_streak_days ? `${pRhythm.longest_streak_days}h streak` : "—",
      sub: truncateText(pRhythm.peak_weekday_label || pRhythm.prime_hour_label || "Ritme kerja", 16),
    },
    {
      key: "contact",
      kicker: "REKAN #1",
      val: topContact ? truncateText(String(topContact.user?.name || "").split(" ")[0], 12) : "Tim",
      sub: topContact
        ? `${topContact.dm_messages} DM · ${topContact.shared_tasks} tugas`
        : `${totalComm} interaksi`,
    },
    {
      key: "focus",
      kicker: "FOKUS UTAMA",
      val: focusLabel,
      sub: `${pTasks.checkpoints_done || 0} checkpoint`,
    },
  ];

  const zoneDetails = {
    rank: {
      slideIdx: 7,
      slideLabel: "Slide 8 · Intensitas Aslispace",
      text: `Kamu di peringkat #${openRank.my_rank || 1} dari ${openRank.total_members || 1} anggota (${openRank.tier_label || "Aktif"}) dengan ${pUsage.opens_count || 0}× buka aslispace.`,
    },
    usage: {
      slideIdx: 0,
      slideLabel: "Slide 1 · Mini Kuis & Waktu di Aslispace",
      text: `${pUsage.total_hours_label || "0"} jam aktif dalam ${pUsage.opens_count || 0}× buka aplikasi pada ${pUsage.active_days_count || 0} hari berbeda.`,
    },
    persona: {
      slideIdx: 1,
      slideLabel: "Slide 2 · Persona Kerja & Momen Terbaik",
      text: pPersona?.title
        ? `Persona kerjamu: ${pPersona.title} — ${pPersona.tagline || "Pola kerja khas kuartal ini."}`
        : "Lihat persona kerja unik serta rekor tugas tercepat dan teramai diskusimu.",
    },
    tasks: {
      slideIdx: 2,
      slideLabel: "Slide 3 · Tugas & Fokus",
      text: `${pTasks.completed || 0} tugas tuntas dari ${pTasks.total_touched || 0} ditangani · Ketepatan waktu ${pTasks.on_time_rate || 0}% · Fokus: ${cleanGroupName(topBrand?.name || topCat?.name, workspaceName)}.`,
    },
    focus: {
      slideIdx: 2,
      slideLabel: "Slide 3 · Tugas & Fokus",
      text: `Fokus utama di ${cleanGroupName(topBrand?.name || topCat?.name, workspaceName)} dengan ${pTasks.checkpoints_done || 0} checkpoint diselesaikan.`,
    },
    hardest: {
      slideIdx: 3,
      slideLabel: "Slide 4 · 5 Tugas Menantang",
      text: hardest1
        ? `Tugas paling menantang #1: "${hardest1.title}" (${hardest1.duration_label}, ${hardest1.comments_count} komentar, ${hardest1.checkpoints_count} checkpoint).`
        : "Semua tugas di kuartal ini berhasil dilewati tanpa hambatan panjang.",
    },
    rhythm: {
      slideIdx: 4,
      slideLabel: "Slide 5 · Prime Time & Streak",
      text: `Prime Time ${pRhythm.prime_hour_label || "Belum tercatat"} · Hari paling produktif: ${pRhythm.peak_weekday_label || "—"} · Rekor streak ${pRhythm.longest_streak_days || 0} hari.`,
    },
    contact: {
      slideIdx: 5,
      slideLabel: "Slide 6 · Kolaborasi & Kudos",
      text: topContact
        ? `Paling sering terhubung dengan ${topContact.user?.name} (${topContact.dm_messages} DM · ${topContact.shared_tasks} tugas bareng) · ${pKudos.total_received || 0} kudos diterima.`
        : `Total ${pComm.messages_sent || 0} pesan, ${pComm.meetings_attended || 0} rapat, ${pComm.comments_written || 0} komentar, dan ${pKudos.total_received || 0} kudos diterima.`,
    },
    award: {
      slideIdx: 6,
      slideLabel: "Slide 7 · Highlight Bisnis & Gelar Tim",
      text: `Gelar khususmu: ${myAward?.title || "Pilar Tim"} (${awardMetric}).`,
    },
    resolution: {
      slideIdx: 8,
      slideLabel: "Slide 9 · Target & Resolusi",
      text: resolutionSummary
        ? `Target ${qMeta.next_quarter_label || "kuartal berikutnya"}: ${resolutionSummary}`
        : `Atur target & resolusi pribadimu untuk ${qMeta.next_quarter_label || "kuartal berikutnya"} di Slide 9.`,
    },
  };

  const activeInfo = activeZone ? zoneDetails[activeZone] : null;
  const toggleZone = (z) => {
    playQrappedSound("pop_expand", { muted: sfxMuted });
    setActiveZone((cur) => (cur === z ? null : z));
  };

  // Polka-dot coordinates inside middle-right medallion (cx=1014, cy=368, r=76)
  const polkaDots = [];
  for (let row = -2; row <= 2; row += 1) {
    for (let col = -2; col <= 2; col += 1) {
      polkaDots.push({
        cx: 1014 + col * 32,
        cy: 368 + row * 32,
      });
    }
  }

  const renderArtworkSvg = (suffix) => {
    const idPrefix = `${uid}_${suffix}`;
    return (
      <svg
        viewBox="0 0 1600 900"
        className="block h-full w-full select-none"
        style={{ fontFamily: JAKARTA_FONT }}
        role="img"
        aria-label={`Kartu Ringkasan Q-Recap ${pUser.name || ""} ${qMeta.label || ""}`}
      >
        <defs>
          {/* Deep dark editorial canvas gradient */}
          <radialGradient id={`${idPrefix}_bg`} cx="48%" cy="32%" r="72%">
            <stop offset="0%" stopColor="#14161D" />
            <stop offset="65%" stopColor="#0E1015" />
            <stop offset="100%" stopColor="#090A0E" />
          </radialGradient>

          {/* Center hero glowing coral ring gradient */}
          <linearGradient id={`${idPrefix}_heroArc`} x1="15%" y1="10%" x2="85%" y2="85%">
            <stop offset="0%" stopColor="#FF7A89" />
            <stop offset="45%" stopColor="#FF475C" />
            <stop offset="85%" stopColor="#B82542" />
            <stop offset="100%" stopColor="#4A1522" stopOpacity="0.45" />
          </linearGradient>

          {/* Left pie wedge diagonal crimson-to-coral gradient */}
          <linearGradient id={`${idPrefix}_leftWedge`} x1="15%" y1="15%" x2="88%" y2="88%">
            <stop offset="0%" stopColor="#4A2029" />
            <stop offset="48%" stopColor="#B83B52" />
            <stop offset="100%" stopColor="#FF6B7D" />
          </linearGradient>

          {/* Top-right On-Time pie wedge vibrant coral-pink gradient */}
          <linearGradient id={`${idPrefix}_topRightWedge`} x1="20%" y1="0%" x2="85%" y2="100%">
            <stop offset="0%" stopColor="#FF5268" />
            <stop offset="55%" stopColor="#FF6E80" />
            <stop offset="100%" stopColor="#FF8897" />
          </linearGradient>

          {/* Bottom-center dark burgundy award medallion */}
          <radialGradient id={`${idPrefix}_awardFill`} cx="45%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#5C1629" />
            <stop offset="60%" stopColor="#350D19" />
            <stop offset="100%" stopColor="#210811" />
          </radialGradient>

          {/* Bottom crimson horizon dome */}
          <radialGradient id={`${idPrefix}_domeFill`} cx="50%" cy="6%" r="75%">
            <stop offset="0%" stopColor="#9E1639" stopOpacity="0.95" />
            <stop offset="46%" stopColor="#590B21" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#1A060D" stopOpacity="0.98" />
          </radialGradient>

          <linearGradient id={`${idPrefix}_domeRim`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#4C0519" stopOpacity="0.2" />
            <stop offset="25%" stopColor="#BE123C" stopOpacity="0.75" />
            <stop offset="50%" stopColor="#FF475C" stopOpacity="1" />
            <stop offset="75%" stopColor="#BE123C" stopOpacity="0.75" />
            <stop offset="100%" stopColor="#4C0519" stopOpacity="0.2" />
          </linearGradient>

          {/* Portrait clip & polka-dot medallion clip */}
          <clipPath id={`${idPrefix}_portraitClip`}>
            <circle cx="580" cy="506" r="115" />
          </clipPath>
          <clipPath id={`${idPrefix}_polkaClip`}>
            <circle cx="1014" cy="368" r="76" />
          </clipPath>
        </defs>

        {/* 1. Background */}
        <rect x="0" y="0" width="1600" height="900" fill={`url(#${idPrefix}_bg)`} />

        {/* 2. Top Header Bar */}
        <text x="54" y="54" fill="#FFFFFF" fontSize="18" fontWeight="800" letterSpacing="0.6">
          {workspaceName.toUpperCase()}
          <tspan fill="rgba(255,255,255,0.45)" fontWeight="600">  ·  </tspan>
          <tspan fill="rgba(255,255,255,0.88)" fontWeight="500" letterSpacing="0.8">
            Q-RECAP PERSONAL
          </tspan>
        </text>
        <text x="1546" y="54" textAnchor="end" fill="#FFFFFF" fontSize="18" fontWeight="600">
          {qMeta.label || ""}
          <tspan fill="rgba(255,255,255,0.45)">  ·  </tspan>
          <tspan fill="#FF5C72" fontWeight="700">{headerRangeLabel}</tspan>
        </text>

        {/* 3. Decorative Hollow Wireframe Half-Circle (behind bottom-right of award circle) */}
        <path
          d="M 896 522 L 1052 522 A 78 78 0 0 1 896 522 Z"
          fill="none"
          stroke="rgba(255,255,255,0.48)"
          strokeWidth="1.4"
        />

        {/* 4. Far-Left Cream Accent Circle */}
        <circle cx="306" cy="396" r="46" fill="#F2E2D2" />

        {/* 5. Left Pie-Wedge — Tasks Handled */}
        <g
          role="button"
          tabIndex={0}
          onClick={() => toggleZone("tasks")}
          onKeyDown={(e) => e.key === "Enter" && toggleZone("tasks")}
          className="cursor-pointer transition-opacity hover:opacity-95"
        >
          <path
            d={describePieWedge(442, 320, 98, 0, 240)}
            fill={`url(#${idPrefix}_leftWedge)`}
            stroke={activeZone === "tasks" ? "#FFFFFF" : "none"}
            strokeWidth={activeZone === "tasks" ? "2.5" : "0"}
          />
          <text x="462" y="264" fill="#FFFFFF" fontSize="48" fontWeight="800">
            {pTasks.total_touched || 0}
          </text>
          <text x="462" y="290" fill="rgba(255,255,255,0.86)" fontSize="17" fontWeight="500">
            tugas
          </text>
          <text x="462" y="311" fill="rgba(255,255,255,0.86)" fontSize="17" fontWeight="500">
            ditangani
          </text>
        </g>

        {/* 6. Center Hero Ring — Intensitas Aslispace Rank & User Name */}
        <g
          role="button"
          tabIndex={0}
          onClick={() => toggleZone("rank")}
          onKeyDown={(e) => e.key === "Enter" && toggleZone("rank")}
          className="cursor-pointer"
        >
          <circle
            cx="764"
            cy="264"
            r="182"
            fill={activeZone === "rank" ? "rgba(255,71,92,0.06)" : "transparent"}
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="2.5"
          />
          {/* Glowing coral partial arc wrapping bottom-left, left, top, and fading toward top-right */}
          <path
            d={describeArc(764, 264, 182, 86, 338)}
            fill="none"
            stroke={`url(#${idPrefix}_heroArc)`}
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          <text
            x="764"
            y="162"
            textAnchor="middle"
            fill="rgba(255,255,255,0.85)"
            fontSize="16"
            fontWeight="600"
            letterSpacing="1.3"
          >
            INTENSITAS
          </text>
          <text
            x="764"
            y="184"
            textAnchor="middle"
            fill="rgba(255,255,255,0.85)"
            fontSize="16"
            fontWeight="600"
            letterSpacing="1.3"
          >
            ASLISPACE
          </text>
          <text
            x="764"
            y="249"
            textAnchor="middle"
            fill="#FF475C"
            fontSize="62"
            fontWeight="800"
          >
            #{rankNum}
          </text>
          <text
            x="764"
            y="296"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="36"
            fontWeight="800"
          >
            {truncateText(pUser.name || "Anggota", 20)}
          </text>
          <text
            x="764"
            y="326"
            textAnchor="middle"
            fill="rgba(255,255,255,0.74)"
            fontSize="17"
            fontWeight="500"
          >
            {truncateText(roleSubtitle, 32)}
          </text>
          {pPersona?.title && (
            <text
              x="764"
              y="356"
              textAnchor="middle"
              fill="#FDA4AF"
              fontSize="13.5"
              fontWeight="700"
              letterSpacing="1.1"
              onClick={(e) => {
                e.stopPropagation();
                toggleZone("persona");
              }}
            >
              {truncateText(String(pPersona.title).toUpperCase(), 24)}
            </text>
          )}
        </g>

        {/* 7. Top-Right Coral Pie-Wedge — On-Time % */}
        <g
          role="button"
          tabIndex={0}
          onClick={() => toggleZone("tasks")}
          onKeyDown={(e) => e.key === "Enter" && toggleZone("tasks")}
          className="cursor-pointer transition-opacity hover:opacity-95"
        >
          <path
            d={describePieWedge(1094, 194, 88, 0, 215)}
            fill={`url(#${idPrefix}_topRightWedge)`}
            stroke={activeZone === "tasks" ? "#FFFFFF" : "none"}
            strokeWidth={activeZone === "tasks" ? "2.5" : "0"}
          />
          <text x="1104" y="148" fill="#FFFFFF" fontSize="42" fontWeight="800">
            {pTasks.on_time_rate || 0}%
          </text>
          <text x="1104" y="174" fill="rgba(255,255,255,0.86)" fontSize="17" fontWeight="500">
            On-Time
          </text>
        </g>

        {/* 8. Middle-Right Coral Polka-Dot Medallion + Accent Dot */}
        <g clipPath={`url(#${idPrefix}_polkaClip)`}>
          <rect x="936" y="290" width="156" height="156" fill="#0E1015" />
          {polkaDots.map((dot, idx) => (
            <circle key={idx} cx={dot.cx} cy={dot.cy} r="15.2" fill="#FF4D63" />
          ))}
        </g>
        <circle cx="1110" cy="462" r="26" fill="#FF5C72" />

        {/* 9. Bottom-Left Featured Circular User Portrait + Accent Dot */}
        <g
          role="button"
          tabIndex={0}
          onClick={() => toggleZone("usage")}
          onKeyDown={(e) => e.key === "Enter" && toggleZone("usage")}
          className="cursor-pointer"
        >
          <circle
            cx="580"
            cy="506"
            r="118"
            fill="#142243"
            stroke={activeZone === "usage" ? "#FFFFFF" : "#FF475C"}
            strokeWidth="4.5"
          />
          {avatarSrc ? (
            <image
              href={avatarSrc}
              x="465"
              y="391"
              width="230"
              height="230"
              preserveAspectRatio="xMidYMid slice"
              clipPath={`url(#${idPrefix}_portraitClip)`}
              onError={() => setAvatarBroken(true)}
            />
          ) : (
            <text
              x="580"
              y="528"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="68"
              fontWeight="800"
            >
              {initials}
            </text>
          )}
          <circle cx="580" cy="506" r="118" fill="none" stroke="#FF475C" strokeWidth="4" />
        </g>
        <circle cx="722" cy="566" r="21" fill="#FF5C72" />

        {/* 10. Bottom-Center Dark Burgundy Award Circle */}
        <g
          role="button"
          tabIndex={0}
          onClick={() => toggleZone("award")}
          onKeyDown={(e) => e.key === "Enter" && toggleZone("award")}
          className="cursor-pointer"
        >
          <circle
            cx="868"
            cy="486"
            r="104"
            fill={`url(#${idPrefix}_awardFill)`}
            stroke={activeZone === "award" ? "#FDA4AF" : "rgba(255,92,114,0.32)"}
            strokeWidth={activeZone === "award" ? "2.5" : "1.5"}
          />
          <text x="868" y="452" textAnchor="middle" fill="#FF475C" fontSize="44" fontWeight="800">
            07
          </text>
          {awardTitleLines.map((line, i) => (
            <text
              key={i}
              x="868"
              y={awardTitleLines.length === 1 ? 494 : 486 + i * 24}
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="20"
              fontWeight="700"
            >
              {line}
            </text>
          ))}
          <text
            x="868"
            y="540"
            textAnchor="middle"
            fill="rgba(255,228,230,0.82)"
            fontSize="14.5"
            fontWeight="500"
          >
            {awardMetric}
          </text>
        </g>

        {/* 11. Far-Right Horizontal Comparison Bars */}
        {barRows.map((row, idx) => {
          const y = 312 + idx * 33;
          const trackW = 264;
          const fillW = Math.round(trackW * Math.min(1, row.ratio));
          return (
            <g
              key={row.label}
              role="button"
              tabIndex={0}
              onClick={() => toggleZone(row.zone)}
              onKeyDown={(e) => e.key === "Enter" && toggleZone(row.zone)}
              className="cursor-pointer"
            >
              <text
                x="1218"
                y={y + 13}
                textAnchor="end"
                fill="rgba(255,255,255,0.88)"
                fontSize="16"
                fontWeight="600"
              >
                {row.label}
              </text>
              <rect x="1236" y={y} width={trackW} height="16" rx="2" fill="rgba(255,255,255,0.09)" />
              <rect x="1236" y={y} width={fillW} height="16" rx="2" fill={row.color} />
              <text x="1516" y={y + 13} fill="#FFFFFF" fontSize="16" fontWeight="800">
                {row.value}
              </text>
            </g>
          );
        })}

        {/* 12. Bottom 5-Column Hairline Pin-Drop Strip */}
        {pinColumns.map((col, idx) => {
          const x = 228 + idx * 246;
          const isSelected = activeZone === col.key;
          return (
            <g
              key={col.key}
              role="button"
              tabIndex={0}
              onClick={() => toggleZone(col.key)}
              onKeyDown={(e) => e.key === "Enter" && toggleZone(col.key)}
              className="cursor-pointer"
            >
              {/* Invisible hit target for easy clicking */}
              <rect
                x={x - 10}
                y="648"
                width="232"
                height="94"
                rx="10"
                fill={isSelected ? "rgba(255,71,92,0.12)" : "transparent"}
              />
              <line
                x1={x}
                y1="656"
                x2={x}
                y2="726"
                stroke={isSelected ? "#FF475C" : "rgba(255,255,255,0.28)"}
                strokeWidth="1.4"
              />
              <circle cx={x} cy="730" r="5" fill={isSelected ? "#FF475C" : "#FECDD3"} />
              <text
                x={x + 22}
                y="671"
                fill="rgba(255,255,255,0.74)"
                fontSize="13.5"
                fontWeight="600"
                letterSpacing="0.9"
              >
                {col.kicker}
              </text>
              <text x={x + 22} y="703" fill="#FFFFFF" fontSize="24" fontWeight="800">
                {col.val}
              </text>
              <text
                x={x + 22}
                y="729"
                fill="rgba(255,255,255,0.72)"
                fontSize="15"
                fontWeight="500"
              >
                {col.sub}
              </text>
            </g>
          );
        })}

        {/* 13. Bottom Crimson Horizon Dome + Closing Message & Saved Resolution */}
        <g
          role="button"
          tabIndex={0}
          onClick={() => toggleZone("resolution")}
          onKeyDown={(e) => e.key === "Enter" && toggleZone("resolution")}
          className="cursor-pointer"
        >
          <path
            d="M 0 882 Q 800 660 1600 882 L 1600 900 L 0 900 Z"
            fill={`url(#${idPrefix}_domeFill)`}
          />
          <path
            d="M 0 882 Q 800 660 1600 882"
            fill="none"
            stroke={`url(#${idPrefix}_domeRim)`}
            strokeWidth="2.4"
          />
          {resolutionSummary ? (
            <>
              <text
                x="800"
                y="822"
                textAnchor="middle"
                fill="#FECDD3"
                fontSize="16"
                fontWeight="700"
              >
                Target {qMeta.next_quarter_label || "Kuartal Depan"}: {truncateText(resolutionSummary, 66)}
              </text>
              <text
                x="800"
                y="854"
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="20"
                fontWeight="600"
              >
                Terima kasih sudah berjuang di {qMeta.label || "kuartal ini"} — teruslah melaju bersama{" "}
                {workspaceName}!
              </text>
            </>
          ) : (
            <text
              x="800"
              y="842"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="21"
              fontWeight="600"
            >
              Terima kasih sudah berjuang di {qMeta.label || "kuartal ini"} — teruslah melaju bersama{" "}
              {workspaceName}!
            </text>
          )}
        </g>
      </svg>
    );
  };

  return (
    <div className="space-y-2.5" style={{ fontFamily: JAKARTA_FONT }}>
      {/* Interactive 16:9 Canvas Wrapper */}
      <div className="group relative aspect-video w-full overflow-hidden rounded-[20px] border border-rose-500/25 bg-[#0E1015] shadow-xl">
        {renderArtworkSvg("inline")}

        <button
          type="button"
          onClick={() => {
            playQrappedSound("whoosh_next", { muted: sfxMuted });
            setFullscreen(true);
          }}
          title="Perbesar kartu ringkasan 16:9"
          className="absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-lg border border-white/15 bg-black/55 px-2.5 py-1 text-[10px] font-semibold text-white/85 backdrop-blur-xs opacity-80 hover:opacity-100 hover:bg-black/75 transition-opacity cursor-pointer"
        >
          <Maximize2 className="h-3 w-3" />
          Perbesar 16:9
        </button>
      </div>

      {/* Interactive Drill-Down Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface2/75 px-3.5 py-2 text-xs">
        {activeInfo ? (
          <>
            <div className="min-w-0 flex-1">
              <span className="font-bold text-brand">{activeInfo.slideLabel}: </span>
              <span className="text-ink">{activeInfo.text}</span>
            </div>
            {typeof onJumpSlide === "function" && (
              <button
                type="button"
                onClick={() => onJumpSlide(activeInfo.slideIdx)}
                className="shrink-0 rounded-lg bg-brand/10 px-2.5 py-1 text-[11px] font-bold text-brand hover:bg-brand/20 transition-colors cursor-pointer"
              >
                Buka Slide →
              </button>
            )}
          </>
        ) : (
          <p className="text-[11px] text-sub">
            Klik lingkaran peringkat, gelar, grafik, atau kolom statistik pada kartu untuk melihat detail & lompat ke slidenya.
          </p>
        )}
      </div>

      {/* Fullscreen 16:9 Lightbox */}
      {fullscreen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="wrapped-backdrop-enter fixed inset-0 z-[400] flex items-center justify-center bg-slate-950/88 backdrop-blur-md p-4 sm:p-8"
            style={{ fontFamily: JAKARTA_FONT }}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) {
                playQrappedSound("whoosh_prev", { muted: sfxMuted });
                setFullscreen(false);
              }
            }}
          >
            <div className="relative w-full max-w-[1040px]">
              <button
                type="button"
                onClick={() => {
                  playQrappedSound("whoosh_prev", { muted: sfxMuted });
                  setFullscreen(false);
                }}
                aria-label="Tutup tampilan penuh"
                className="absolute -top-11 right-0 inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                Tutup
              </button>
              <div className="aspect-video w-full overflow-hidden rounded-[22px] border border-rose-500/30 bg-[#0E1015] shadow-2xl">
                {renderArtworkSvg("full")}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
