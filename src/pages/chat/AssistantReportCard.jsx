import { memo, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight, Check, ChevronDown, ChevronUp, Copy, Flag } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../context/AppContext";
import { Avatar } from "../../components/common";

const INITIAL_VISIBLE_COUNT = 4;
const TASK_LINE_RE = /^[•\-*]\s*\**\s*(TSK-\d+|T-\d+)\s*\**\s*[—–\-:]\s*(.+)$/i;
const REPORT_HEADER_EMOJI_RE = /^(?:🚧|📊|🏅|📏|🏆|⚖️|🎯|🧭|⚠️|🕳️|👀|📋|🗓️|📆|☀️|📈|🩺|🏷️|🎬|🔥|🔐|🛡️|🔎|👥|⏰|⏳|📌|🗂️|🧩|📰|💬|📅|🔔|📁|🕒|🗒️|🕰️|📒|👤|🏢|⚡|🚨|💼|⭐|🧾)/u;
const BULLET_OR_NUM_RE = /^(?:[•\-*]|\d+[.)]|[1-9]️⃣|\|)\s+/u;
const EMOJI_KV_LINE_RE = /^(?:👥|⚡|📌|🗂️|📰|📅|💬|🔔|📁|🏢|📊|⏰|⏳|🚧|🎯|🏷️|📋|🏆|🏅)\s*\*\*([^:*]{2,48}):?\*\*\s*(.+)$/u;
const GENERIC_TITLES = new Set(["anggota tim", "employee", "karyawan", "member", "staff", "-", "—"]);

const EXCLUDED_NON_REPORT_RE =
  /^(?:⚠️\s*(?:Format|Tugas|Pengingat|Tidak ditemukan|Ekspresi)|Halo!\s*Saya|Halo\s+[^!\n]+!\s*Ada\s+(?:pendaftar|permohonan)|Task\s+"[^"]+"\s+sudah siap dikerjakan|✅\s*(?:Pengingat|Tugas|Checkpoint|Subtugas|Prioritas|Status|PIC|Deadline|Meeting|Catatan|Postingan|Polling|Pengumuman|Proyek|Project)|✨\s*\*\*Kalimat|✍️\s*\*\*3 Variasi|📧\s*\*\*Draf Email|💬\s*\*\*Draf Pesan|🎨\s*\*\*Creative Brief|☑️\s*\*\*Template Checklist|🌐\s*\*\*Mode Penerjemah)/i;

const STATUS_FALLBACK_LABELS = {
  todo: "To Do",
  backlog: "Backlog",
  in_progress: "In Progress",
  doing: "In Progress",
  in_review: "In Review",
  review: "In Review",
  signing: "Signing",
  done: "Selesai",
  completed: "Selesai",
};

function stripMarkdownAndEmoji(str = "") {
  return String(str)
    .replace(/\*\*/g, "")
    .replace(/__/g, "")
    .replace(/(^|\s)_([^_]+)_(\s|$)/g, "$1$2$3")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/gu, "")
    .replace(/:\s*$/, "")
    .trim();
}

function cleanInlineText(str = "") {
  return String(str)
    .replace(/\*\*/g, "")
    .replace(/__/g, "")
    .replace(/(^|\s)\*([^*]+)\*(\s|$)/g, "$1$2$3")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/gu, "")
    .trim();
}

/**
 * Normalizes redundant "Dept · Role" or "Sales · Sales" strings into concise "Role - Divisi"
 * (matching the profile header refinement across the app).
 */
function dedupeRoleDivision(raw = "") {
  const cleaned = cleanInlineText(raw).replace(/^\(|\)$/g, "").trim();
  if (!cleaned) return "";
  const parts = cleaned
    .split(/\s*[·—–|/]\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return cleaned;

  const [first, second] = parts;
  if (first.toLowerCase() === second.toLowerCase()) return first;
  if (GENERIC_TITLES.has(second.toLowerCase())) return first;
  if (GENERIC_TITLES.has(first.toLowerCase())) return second;
  // Legacy text used "(Department · JobTitle)" -> display as "JobTitle - Department"
  return `${second} - ${first}`;
}

/**
 * Safely collapses exact duplicate pairs like "Sales · Sales" -> "Sales"
 * without altering normal structured subtitles like "aslispace · 29 Nov 2026".
 */
function collapseDuplicateSubtitle(raw = "") {
  const s = String(raw || "").trim();
  if (!s) return "";
  const exactPair = s.match(/^([^·—–|]+?)\s*[·—–|]\s*([^·—–|]+)$/);
  if (exactPair && exactPair[1].trim().toLowerCase() === exactPair[2].trim().toLowerCase()) {
    return exactPair[1].trim();
  }
  return s;
}

function computeLiveProgress(t) {
  if (!t) return 0;
  const isDone = t.status === "done" || Boolean(t.archived);
  const approvedBy = t.approvals?.approved_by || t.approval?.approved_by || [];
  const approvalCount = Array.isArray(approvedBy) ? approvedBy.length : 0;
  if (isDone || approvalCount >= 2) return 100;
  const approvalPct = approvalCount === 1 ? 50 : 0;
  const cps = Array.isArray(t.checkpoints) ? t.checkpoints : [];
  if (cps.length > 0) {
    if (typeof t.progress === "number" && Number.isFinite(t.progress)) {
      return Math.min(100, Math.max(0, Math.round(t.progress)));
    }
    const doneCp = cps.filter((c) => c?.done || c?.completed || c?.status === "done").length;
    return Math.min(100, Math.max(0, Math.round((doneCp / cps.length) * 100)));
  }
  const explicitProgress = typeof t.progress === "number" && Number.isFinite(t.progress) ? t.progress : null;
  if (explicitProgress !== null) {
    return Math.min(100, Math.max(0, Math.round(Math.max(explicitProgress, approvalPct))));
  }
  const st = String(t.status || "").toLowerCase();
  if (st === "signing") return Math.max(90, approvalPct);
  if (st === "in_review" || st === "review") return Math.max(80, approvalPct);
  if (st === "in_progress" || st === "doing") return Math.max(40, approvalPct);
  return approvalPct;
}

function extractLiveCheckpointInfo(t) {
  const rawList = Array.isArray(t?.checkpoints) && t.checkpoints.length > 0
    ? t.checkpoints
    : (Array.isArray(t?.checklist) && t.checklist.length > 0 ? t.checklist : []);
  if (!rawList.length) {
    return { checkpoints_done: 0, checkpoints_total: 0, current_checkpoint: null };
  }
  const isDoneCp = (c) => Boolean(c?.done || c?.completed || c?.status === "done");
  const doneCount = rawList.filter(isDoneCp).length;
  const activeCp = rawList.find((c) => !isDoneCp(c));
  const title = activeCp ? String(activeCp.title || activeCp.name || activeCp.label || "").trim() : "";
  return {
    checkpoints_done: doneCount,
    checkpoints_total: rawList.length,
    current_checkpoint: title || null,
  };
}

function formatCheckpointStatus(item, tr) {
  const total = Number(item.checkpoints_total) || 0;
  const done = Number(item.checkpoints_done) || 0;
  if (total > 0) {
    if (done >= total || item.is_done) {
      return {
        label: `CP ${total}/${total} · ${tr("chat_report_done", "Selesai")}`,
        tooltip: `${tr("chat_report_cp_all_done_1", "Semua")} ${total} ${tr("chat_report_cp_all_done_2", "checkpoint selesai")}`,
        tone: "done",
      };
    }
    const current = item.current_checkpoint ? ` · ${item.current_checkpoint}` : "";
    return {
      label: `CP ${done}/${total}${current}`,
      tooltip: item.current_checkpoint
        ? `${tr("chat_report_cp_word", "Checkpoint")} ${done} ${tr("common_of", "dari")} ${total} ${tr("chat_report_done_lower", "selesai")} — ${tr("chat_report_cp_current", "proses saat ini:")} ${item.current_checkpoint}`
        : `${tr("chat_report_cp_word", "Checkpoint")} ${done} ${tr("common_of", "dari")} ${total} ${tr("chat_report_done_lower", "selesai")}`,
      tone: done > 0 ? "active" : "idle",
    };
  }
  const stKey = String(item.status || "todo").toLowerCase();
  const stLabel = item.is_done ? tr("chat_report_done", "Selesai") : (STATUS_FALLBACK_LABELS[stKey] || item.status || "To Do");
  return {
    label: stLabel,
    tooltip: `${tr("chat_report_status_tooltip", "Status tugas:")} ${stLabel}`,
    tone: item.is_done ? "done" : stKey === "in_review" || stKey === "review" || stKey === "signing" ? "active" : "idle",
  };
}

function formatShortDeadline(item, tr) {
  if (item.is_done) return { text: tr("chat_report_done", "Selesai"), tone: "done" };
  if (item.is_overdue) {
    return {
      text: item.late_duration ? `${tr("chat_report_late", "Terlambat")} ${item.late_duration}` : tr("chat_report_late", "Terlambat"),
      tone: "overdue",
    };
  }
  if (item.is_under_6h) {
    return {
      text: item.deadline_wib && item.deadline_wib !== "-" ? `${tr("chat_report_soon", "Mepet")} · ${item.deadline_wib.replace(/ WIB$/i, "")}` : tr("chat_report_soon_6h", "Mepet (<6 jam)"),
      tone: "soon",
    };
  }
  if (item.is_due_today) {
    return {
      text: item.deadline_wib && item.deadline_wib !== "-" ? `${tr("common_today", "Hari ini")} · ${item.deadline_wib.split(",")[1]?.replace(/ WIB$/i, "").trim() || item.deadline_wib}` : tr("common_today", "Hari ini"),
      tone: "soon",
    };
  }
  if (item.is_due_tomorrow) {
    return {
      text: item.deadline_wib && item.deadline_wib !== "-" ? `${tr("common_tomorrow", "Besok")} · ${item.deadline_wib.split(",")[1]?.replace(/ WIB$/i, "").trim() || item.deadline_wib}` : tr("common_tomorrow", "Besok"),
      tone: "soon",
    };
  }
  const raw = String(item.deadline_wib || "").trim();
  if (!raw || raw === "-" || /^tanpa deadline$/i.test(raw)) {
    return { text: tr("chat_assign_no_deadline", "Tanpa deadline"), tone: "muted" };
  }
  if (/^telat\b/i.test(raw)) {
    return { text: raw.replace(/^telat\b/i, tr("chat_report_late", "Terlambat")), tone: "overdue" };
  }
  return { text: raw.replace(/ WIB$/i, ""), tone: "normal" };
}

function isLegacyTaskBulletReport(text = "") {
  const trimmed = String(text || "").trim();
  if (!trimmed || EXCLUDED_NON_REPORT_RE.test(trimmed)) return false;
  const lines = trimmed.split(/\r?\n/);
  let matchCount = 0;
  for (const line of lines) {
    if (TASK_LINE_RE.test(line.trim())) {
      matchCount += 1;
      if (matchCount >= 2) return true;
    }
  }
  if (matchCount === 1 && /tugas|deadline|telat|overdue|proyek|project|label|review|profil|beban kerja/i.test(trimmed)) {
    return true;
  }
  return false;
}

function isLegacyPersonProfileReport(text = "") {
  const trimmed = String(text || "").trim();
  if (!trimmed || EXCLUDED_NON_REPORT_RE.test(trimmed)) return false;
  if (/^(?:👤\s*)?\*\*Profil\s*&\s*Beban Kerja:/im.test(trimmed)) return true;
  if (/^Berikut\s+(?:adalah\s+)?ringkasan\s+profil\s+dan\s+status\s+beban\s+kerja/i.test(trimmed)) return true;
  return false;
}

function isLegacyProseStatsReport(text = "") {
  const trimmed = String(text || "").trim();
  if (!trimmed || EXCLUDED_NON_REPORT_RE.test(trimmed)) return false;
  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 3) return false;
  // Pattern 1: "Saya sudah memeriksa data langsung workspace..." followed by emoji report header
  if (/^Saya sudah memeriksa data langsung workspace/i.test(lines[0])) {
    return lines.slice(1).some((l) => REPORT_HEADER_EMOJI_RE.test(l));
  }
  // Pattern 2: Gemini prose intro ("Berikut adalah ringkasan / data / laporan / statistik...") + >= 3 key-value bullets
  if (/^Berikut\s+(?:adalah\s+)?(?:ringkasan|data|laporan|statistik|rekap|status|analisis|analisa|daftar)/i.test(lines[0])) {
    const kvBullets = lines.slice(1).filter((l) => /^[•\-*]\s*\*\*[^:*]{2,48}:?\*\*/.test(l));
    if (kvBullets.length >= 3) return true;
  }
  return false;
}

function isLegacyStructuredSummaryReport(text = "") {
  const trimmed = String(text || "").trim();
  if (!trimmed || EXCLUDED_NON_REPORT_RE.test(trimmed)) return false;
  if (isLegacyProseStatsReport(trimmed)) return true;

  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return false;
  const firstLine = lines[0];
  const hasReportHeader = REPORT_HEADER_EMOJI_RE.test(firstLine) && (/\*\*/.test(firstLine) || lines.length >= 3);
  if (!hasReportHeader) return false;
  const bulletLines = lines.slice(1).filter((l) => BULLET_OR_NUM_RE.test(l) || EMOJI_KV_LINE_RE.test(l));
  if (bulletLines.length >= 2) return true;
  // Single-item balanced / zero-state reports (e.g. "⚖️ Beban Tim Sudah Seimbang!", "👀 Antrean Review (0 Tugas)")
  if (/seimbang|tidak ada tugas|belum ada|semua permintaan akses|0 pending|0 tugas|mantap!/i.test(trimmed) && lines.length >= 2) {
    return true;
  }
  return false;
}

/**
 * Fast detector used by MessageItem to decide whether an Asli Assistant
 * message should render in the unified Executive Summary + Compact List card.
 */
export function detectAssistantReport(m) {
  if (!m || m.deleted) return false;
  if (
    m.type === "assistant_report" ||
    m.assistant_report?.kind === "task_report" ||
    m.assistant_report?.kind === "summary_report"
  ) {
    return true;
  }
  if (m.sender_id !== "user_circle_assistant" || !m.text) return false;
  return (
    isLegacyPersonProfileReport(m.text) ||
    isLegacyTaskBulletReport(m.text) ||
    isLegacyStructuredSummaryReport(m.text)
  );
}

/**
 * Parses legacy plain-text person profile & workload reports (both deterministic
 * `👤 Profil & Beban Kerja: Name` with 0+ tasks and Gemini prose-intro profile dumps)
 * into a unified `task_report` with full 4-column stats.
 */
function parseLegacyPersonProfileReport(text = "") {
  const rawLines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let personName = "";
  let subtitle = "";
  let loadStatus = null;
  let loadLabel = null;
  let loadReason = "";
  let activeCount = 0;
  let doneCount = 0;
  let overdueCount = 0;
  let under6hCount = 0;
  let loadPct = null;

  for (const line of rawLines) {
    const headerMatch = line.match(/Profil\s*&\s*Beban Kerja:\s*\**([^(*\n]+?)\**\s*(?:\(([^)]+)\))?$/i);
    if (headerMatch) {
      personName = cleanInlineText(headerMatch[1]);
      if (headerMatch[2]) subtitle = dedupeRoleDivision(headerMatch[2]);
      continue;
    }

    const proseNameMatch = line.match(/status beban kerja\s+\*\*([^*]+)\*\*/i);
    if (proseNameMatch && !personName) {
      personName = cleanInlineText(proseNameMatch[1]);
      continue;
    }

    const namaKv = line.match(/^[•\-*]\s*\*\*Nama:?\*\*\s*(.+)$/i);
    if (namaKv && !personName) {
      personName = cleanInlineText(namaKv[1]);
      continue;
    }

    const divKv = line.match(/^[•\-*]\s*\*\*Divisi\s*\/\s*Jabatan:?\*\*\s*(.+)$/i);
    if (divKv) {
      subtitle = dedupeRoleDivision(divKv[1]);
      continue;
    }

    const loadMatch = line.match(/Status Load:?\**\s*\**([^—–\n*]+?)\**(?:\s*[—–]\s*(.+))?$/i);
    if (loadMatch) {
      const lbl = cleanInlineText(loadMatch[1]);
      loadLabel = lbl;
      if (/pressure/i.test(lbl)) loadStatus = "pressure";
      else if (/stabil/i.test(lbl)) loadStatus = "stabil";
      else if (/optimal/i.test(lbl)) loadStatus = "optimal";
      if (loadMatch[2]) loadReason = cleanInlineText(loadMatch[2]);
      continue;
    }

    // Combined deterministic summary line:
    // • Tugas Aktif: 0 tugas (0% beban workspace) · Selesai: 0 · Telat: 0 · Deadline < 6 jam: 0
    const combinedAktif = line.match(/Tugas Aktif:?\**\s*\**(\d+)/i);
    if (combinedAktif) activeCount = Number(combinedAktif[1]) || 0;
    const pctMatch = line.match(/\((\d{1,3})%\s*beban/i);
    if (pctMatch) loadPct = Number(pctMatch[1]);
    const selesaiMatch = line.match(/(?:Tugas\s+)?Selesai:?\**\s*\**(\d+)/i);
    if (selesaiMatch) doneCount = Number(selesaiMatch[1]) || 0;
    const telatMatch = line.match(/(?:Tugas\s+)?Telat(?:\s*\(Overdue\))?:?\**\s*\**(\d+)/i);
    if (telatMatch) overdueCount = Number(telatMatch[1]) || 0;
    const under6hMatch = line.match(/Deadline\s*<\s*6\s*jam:?\**\s*\**(\d+)/i);
    if (under6hMatch) under6hCount = Number(under6hMatch[1]) || 0;
  }

  const totalCount = doneCount + activeCount;
  const progressPercent = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 100;

  return {
    kind: "task_report",
    title: personName ? `Profil & Beban Kerja: ${personName}` : "Profil & Beban Kerja",
    subtitle: subtitle || undefined,
    subject_user_name: personName || null,
    load_status: loadStatus,
    load_label: loadLabel,
    progress_label: totalCount > 0 ? "Penyelesaian" : "Kapasitas",
    stats: [
      {
        label: "Tugas Aktif",
        value: String(activeCount),
        sublabel: loadPct !== null ? `${loadPct}% beban` : undefined,
        tone: activeCount === 0 ? "good" : activeCount >= 8 ? "danger" : "strong",
      },
      { label: "Selesai", value: String(doneCount), tone: doneCount > 0 ? "good" : "strong" },
      { label: "Terlambat", value: String(overdueCount), tone: overdueCount > 0 ? "danger" : "good" },
      { label: "Deadline < 6j", value: String(under6hCount), tone: under6hCount > 0 ? "warn" : "good" },
    ],
    summary: {
      total: totalCount,
      done: doneCount,
      active: activeCount,
      overdue: overdueCount,
      due_soon: under6hCount,
      progress_percent: progressPercent,
      progress_mode: "completion",
    },
    items: [],
    total_items: 0,
    empty_note: loadReason
      ? `Tidak ada tugas aktif saat ini — ${loadReason.charAt(0).toLowerCase()}${loadReason.slice(1)}.`
      : "Tidak ada tugas aktif saat ini — kapasitas tersedia penuh.",
    cta_label: "Buka Employee",
    cta_href: "/people",
  };
}

/**
 * Parses legacy plain-text task bullet reports into `task_report`.
 */
function parseLegacyTaskReport(text = "") {
  const rawLines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const items = [];
  let title = "";
  let subtitle = "";
  let subjectUserName = null;
  let loadStatus = null;
  let loadLabel = null;
  let loadReason = "";
  let parsedDone = null;
  let parsedTotal = null;
  let parsedActive = null;
  let parsedOverdue = null;
  let parsedUnder6h = null;
  let parsedLoadPct = null;
  let extraMoreCount = 0;

  for (const line of rawLines) {
    const taskMatch = line.match(TASK_LINE_RE);
    if (taskMatch) {
      const code = taskMatch[1].toUpperCase();
      const rest = taskMatch[2];
      const parts = rest.split("|").map((p) => p.trim()).filter(Boolean);
      const taskTitle = stripMarkdownAndEmoji(parts[0] || "Tanpa Judul");
      let assigneeNames = [];
      let boardName = "";
      let deadlineText = "tanpa deadline";

      for (let i = 1; i < parts.length; i += 1) {
        const seg = parts[i];
        if (/^PIC\s*:/i.test(seg)) {
          const val = seg.replace(/^PIC\s*:/i, "").trim();
          if (val && !/^belum di-assign$/i.test(val) && val !== "-") {
            assigneeNames = val.split(",").map((s) => s.trim()).filter(Boolean);
          }
        } else if (/^Board\s*:/i.test(seg)) {
          boardName = seg.replace(/^Board\s*:/i, "").trim();
        } else {
          deadlineText = seg;
        }
      }

      const isOverdue = /^telat\b|terlambat|overdue/i.test(deadlineText);
      const lateMatch = deadlineText.match(/telat\s+([^()]+)/i);
      items.push({
        id: "",
        number_str: code,
        title: taskTitle,
        status: "in_progress",
        priority: "medium",
        progress: null,
        checkpoints_done: 0,
        checkpoints_total: 0,
        current_checkpoint: null,
        board_id: null,
        board_name: boardName || "Workspace",
        assignee_ids: [],
        assignee_names: assigneeNames,
        deadline: null,
        deadline_wib: /^tanpa deadline$/i.test(deadlineText) ? "-" : deadlineText,
        is_done: false,
        is_overdue: isOverdue,
        is_under_6h: false,
        is_due_today: /hari ini/i.test(deadlineText),
        is_due_tomorrow: /besok/i.test(deadlineText),
        late_duration: lateMatch ? lateMatch[1].trim() : null,
      });
      continue;
    }

    const moreMatch = line.match(/dan\s+(\d+)\s+tugas\s+lainnya/i);
    if (moreMatch) {
      extraMoreCount = Number(moreMatch[1]) || 0;
      continue;
    }

    const profileMatch = line.match(/Profil\s*&\s*Beban Kerja:\s*\**([^(*\n]+?)\**\s*(?:\(([^)]+)\))?$/i);
    if (profileMatch) {
      const nameClean = cleanInlineText(profileMatch[1]);
      subjectUserName = nameClean;
      title = `Profil & Beban Kerja: ${nameClean}`;
      if (profileMatch[2]) subtitle = dedupeRoleDivision(profileMatch[2]);
      continue;
    }

    const loadMatch = line.match(/Status Load:?\**\s*\**([^—–\n*]+?)\**(?:\s*[—–]\s*(.+))?$/i);
    if (loadMatch) {
      const lbl = cleanInlineText(loadMatch[1]);
      loadLabel = lbl;
      if (/pressure/i.test(lbl)) loadStatus = "pressure";
      else if (/stabil/i.test(lbl)) loadStatus = "stabil";
      else if (/optimal/i.test(lbl)) loadStatus = "optimal";
      if (loadMatch[2]) loadReason = cleanInlineText(loadMatch[2]);
      continue;
    }

    const aktifMatch = line.match(/Tugas Aktif:\s*\**(\d+)/i);
    if (aktifMatch) parsedActive = Number(aktifMatch[1]);
    const pctMatch = line.match(/\((\d{1,3})%\s*beban/i);
    if (pctMatch) parsedLoadPct = Number(pctMatch[1]);
    const doneMatch = line.match(/Selesai:\s*\**(\d+)\**/i);
    if (doneMatch) parsedDone = Number(doneMatch[1]);
    const overdueMatch = line.match(/Telat:\s*\**(\d+)\**/i);
    if (overdueMatch) parsedOverdue = Number(overdueMatch[1]);
    const under6hMatch = line.match(/Deadline\s*<\s*6\s*jam:\s*\**(\d+)\**/i);
    if (under6hMatch) parsedUnder6h = Number(under6hMatch[1]);
    const totalMatch = line.match(/(\d+)\s+total/i);
    if (totalMatch) parsedTotal = Number(totalMatch[1]);

    if (items.length === 0 && !title && !line.startsWith("•") && !line.startsWith("-")) {
      const cleaned = stripMarkdownAndEmoji(line);
      if (cleaned && cleaned.length <= 96) title = cleaned;
    }
  }

  const activeTotal = parsedActive ?? (items.length + extraMoreCount);
  const doneTotal = parsedDone ?? 0;
  const overdueTotal = parsedOverdue ?? items.filter((it) => it.is_overdue).length;
  const dueSoonTotal = parsedUnder6h ?? items.filter((it) => !it.is_overdue && (it.is_under_6h || it.is_due_today || it.is_due_tomorrow)).length;

  const stats = subjectUserName
    ? [
        {
          label: "Tugas Aktif",
          value: String(activeTotal),
          sublabel: parsedLoadPct !== null ? `${parsedLoadPct}% beban` : undefined,
          tone: activeTotal >= 8 ? "danger" : activeTotal === 0 ? "good" : "strong",
        },
        { label: "Selesai", value: String(doneTotal), tone: doneTotal > 0 ? "good" : "strong" },
        { label: "Terlambat", value: String(overdueTotal), tone: overdueTotal > 0 ? "danger" : "good" },
        { label: "Deadline < 6j", value: String(dueSoonTotal), tone: dueSoonTotal > 0 ? "warn" : "good" },
      ]
    : undefined;

  return {
    kind: "task_report",
    title: title || "Ringkasan Tugas",
    subtitle: subtitle || undefined,
    subject_user_name: subjectUserName,
    load_status: loadStatus,
    load_label: loadLabel,
    stats,
    footer_note: loadReason || undefined,
    summary: {
      total: parsedTotal ?? (doneTotal + activeTotal),
      done: doneTotal,
      active: activeTotal,
      overdue: overdueTotal,
      due_soon: dueSoonTotal,
      progress_percent: 0,
      progress_mode: doneTotal > 0 ? "completion" : "average",
    },
    items,
    total_items: activeTotal,
  };
}

/**
 * Parses legacy plain-text summary reports (including full workspace overviews,
 * Bottleneck Scanner, KPI Scorecard, Team Load, Task Statistics, Morning Brief,
 * Gemini prose-intro stat dumps, and slash commands) into unified `summary_report`
 * cards with a crisp top KPI StatStrip and clean sectioned rows.
 */
function parseLegacySummaryReport(text = "") {
  const allLines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  // Strip leading fallback preamble ("Saya sudah memeriksa data langsung workspace...")
  let startIdx = 0;
  let preambleTopic = "";
  if (allLines.length >= 2 && /^Saya sudah memeriksa data langsung workspace/i.test(allLines[0])) {
    const qMatch = allLines[0].match(/"([^"]{1,60})"/);
    if (qMatch) preambleTopic = `Pertanyaan: "${qMatch[1]}"`;
    startIdx = 1;
  }

  const lines = allLines.slice(startIdx);
  const firstLine = lines[0] || "Laporan Asli Assistant";
  let title = stripMarkdownAndEmoji(firstLine) || "Laporan Asli Assistant";
  let subtitle = preambleTopic || "";
  let footerNote = "";
  let loadStatus = null;
  let loadLabel = null;
  const rows = [];
  const metrics = [];
  const derivedStats = [];
  let explicitPct = null;
  let allZeroRiskCounters = true;
  let riskCounterSeen = 0;
  let currentSection = "";

  // Extract inline parenthetical stats from header like:
  // "Statistik Tugas Workspace: 101 total (26 aktif · 75 selesai · 7 telat)"
  const taskStatHeader = cleanInlineText(firstLine).match(
    /^Statistik Tugas Workspace:\s*(\d+)\s*total\s*\((\d+)\s*aktif\s*·\s*(\d+)\s*selesai\s*·\s*(\d+)\s*telat\)/i
  );
  if (taskStatHeader) {
    const total = Number(taskStatHeader[1]) || 0;
    const aktif = Number(taskStatHeader[2]) || 0;
    const selesai = Number(taskStatHeader[3]) || 0;
    const telat = Number(taskStatHeader[4]) || 0;
    title = "Statistik Tugas Workspace";
    subtitle = `${total} total tugas tercatat`;
    explicitPct = total > 0 ? Math.round((selesai / total) * 100) : 100;
    derivedStats.push(
      { label: "Total Tugas", value: String(total), tone: "strong" },
      { label: "Aktif", value: String(aktif), tone: "strong" },
      { label: "Selesai", value: String(selesai), tone: "good" },
      { label: "Terlambat", value: String(telat), tone: telat > 0 ? "danger" : "good" }
    );
  }

  // Extract division load header like "Load / Beban Kerja Tim HRGA: Optimal"
  const divLoadHeader = cleanInlineText(firstLine).match(/^Load\s*\/\s*Beban Kerja\s+(.+?):\s*(Optimal|Stabil|Under Pressure)/i);
  if (divLoadHeader) {
    title = `Beban Kerja ${divLoadHeader[1].trim()}`;
    loadLabel = divLoadHeader[2].trim();
    loadStatus = /pressure/i.test(loadLabel) ? "pressure" : /stabil/i.test(loadLabel) ? "stabil" : "optimal";
  }

  // Extract timestamp from "Ringkasan Lengkap Workspace (26 Nov 2026, 23:39 WIB)"
  const tsHeaderMatch = title.match(/^(.+?)\s*\((\d+\s+\w+\s+\d{4}[^)]*)\)$/);
  if (tsHeaderMatch && !subtitle) {
    title = tsHeaderMatch[1].trim();
    subtitle = tsHeaderMatch[2].trim();
  }

  // Extract KPI Scorecard count
  const isKpiScorecard = /Scorecard KPI/i.test(title);
  let kpiDoneSum = 0;
  let kpiOverdueSum = 0;
  let kpiOnTimeSum = 0;
  let kpiOnTimeCount = 0;

  for (let i = 1; i < lines.length; i += 1) {
    const raw = lines[i];
    if (raw.startsWith("|") && raw.endsWith("|") && !raw.replace(/\|/g, "").replace(/:/g, "").replace(/-/g, "").trim()) continue;

    // Italic timestamp subtitle line right under title
    if (i === 1 && /^_.*_$/.test(raw)) {
      subtitle = raw.replace(/^_|_$/g, "").trim();
      continue;
    }

    // Trailing status / tip / polite closing line
    if (/^(?:✅|🟢|💡|Jika ingin)/iu.test(raw) && !BULLET_OR_NUM_RE.test(raw)) {
      footerNote = cleanInlineText(raw);
      continue;
    }

    // Emoji Key-Value line (e.g. "👥 **Karyawan:** **15 orang** (15 aktif, 6 sedang online)")
    const emojiKv = raw.match(EMOJI_KV_LINE_RE);
    if (emojiKv) {
      const k = cleanInlineText(emojiKv[1]);
      const v = cleanInlineText(emojiKv[2]);
      // Extract workspace overview KPIs if applicable
      if (/^Karyawan$/i.test(k)) {
        const mCnt = v.match(/(\d+)\s*orang/i);
        if (mCnt && derivedStats.length < 4) derivedStats.push({ label: "Karyawan", value: mCnt[1], tone: "strong" });
      } else if (/^Tugas/i.test(k)) {
        const mTot = v.match(/(\d+)\s*total/i);
        const mAkt = v.match(/(\d+)\s*aktif/i);
        const mSel = v.match(/(\d+)\s*selesai/i);
        const mTel = v.match(/(\d+)\s*telat/i);
        if (mTot && mSel) {
          const tot = Number(mTot[1]);
          const sel = Number(mSel[1]);
          if (tot > 0) explicitPct = Math.round((sel / tot) * 100);
        }
        if (mAkt && derivedStats.length < 4) derivedStats.push({ label: "Tugas Aktif", value: mAkt[1], tone: "strong" });
        if (mSel && derivedStats.length < 4) derivedStats.push({ label: "Selesai", value: mSel[1], tone: "good" });
        if (mTel && derivedStats.length < 4) {
          const tel = Number(mTel[1]);
          derivedStats.push({ label: "Terlambat", value: String(tel), tone: tel > 0 ? "danger" : "good" });
        }
      }
      rows.push({
        id: `ekv_${i}`,
        section: currentSection || undefined,
        title: k,
        subtitle: v,
      });
      continue;
    }

    // Sub-section header inside a multi-section report (e.g. "📋 **Sebaran per Board:**")
    if (REPORT_HEADER_EMOJI_RE.test(raw) && /\*\*/.test(raw) && !BULLET_OR_NUM_RE.test(raw)) {
      const secText = stripMarkdownAndEmoji(raw);
      // If it has a trailing value after colon like "Daftar Tugas Tim HRGA: 0 total", show as row or section
      const secKv = secText.match(/^([^:]{3,48}):\s*(.+)$/);
      if (secKv) {
        currentSection = secKv[1].trim();
        rows.push({
          id: `sec_${i}`,
          section: currentSection,
          title: secKv[1].trim(),
          right_value: secKv[2].trim(),
        });
      } else {
        currentSection = secText;
      }
      continue;
    }

    // Markdown table row (e.g. /export-summary)
    if (raw.startsWith("|") && raw.endsWith("|")) {
      const cells = raw.split("|").map((c) => c.trim()).filter(Boolean);
      if (cells.length >= 2 && !/^Divisi$/i.test(cells[0])) {
        rows.push({
          id: `tbl_${i}`,
          section: currentSection || undefined,
          title: cells[0],
          subtitle: cells.slice(1, -1).join(" · "),
          status_label: cells[cells.length - 1],
          status_tone: /pressure/i.test(cells[cells.length - 1])
            ? "danger"
            : /stabil/i.test(cells[cells.length - 1])
            ? "warn"
            : /optimal/i.test(cells[cells.length - 1])
            ? "good"
            : "default",
        });
      }
      continue;
    }

    // Bullet or numbered item
    if (BULLET_OR_NUM_RE.test(raw)) {
      const numPrefixMatch = raw.match(/^(\d+)[.)]\s+/);
      const codePrefix = numPrefixMatch ? `#${numPrefixMatch[1]}` : undefined;
      const body = raw.replace(BULLET_OR_NUM_RE, "").trim();
      const cleanedBody = cleanInlineText(body);

      // KPI Scorecard row: "Shellvy Natalia (Marketing): 32 selesai (63%) · Ketepatan Waktu 83% (29/35) · 19 aktif · 3 telat"
      if (isKpiScorecard) {
        const kpiMatch = cleanedBody.match(/^([^(]+?)\s*\(([^)]+)\):\s*(.+)$/);
        if (kpiMatch) {
          const personName = kpiMatch[1].trim();
          const dept = kpiMatch[2].trim();
          const details = kpiMatch[3].trim();
          const slaMatch = details.match(/Ketepatan Waktu\s+(\d{1,3})%/i);
          const doneMatch = details.match(/(\d+)\s*selesai/i);
          const telatMatch = details.match(/(\d+)\s*telat/i);
          const slaPct = slaMatch ? Number(slaMatch[1]) : null;
          if (doneMatch) kpiDoneSum += Number(doneMatch[1]);
          if (telatMatch) kpiOverdueSum += Number(telatMatch[1]);
          if (slaPct !== null) {
            kpiOnTimeSum += slaPct;
            kpiOnTimeCount += 1;
          }
          rows.push({
            id: `kpi_${i}`,
            code: codePrefix,
            section: currentSection || undefined,
            title: personName,
            subtitle: `${dept} · ${details.replace(/⚠️\s*/g, "")}`,
            progress: slaPct,
            user_names: [personName],
            status_tone: telatMatch && Number(telatMatch[1]) > 0 ? "danger" : "good",
          });
          continue;
        }
      }

      // Division load stat bullets
      if (divLoadHeader) {
        const teamMemMatch = cleanedBody.match(/^Anggota tim:\s*(\d+)\s*orang/i);
        if (teamMemMatch) {
          derivedStats.push({ label: "Anggota", value: teamMemMatch[1], tone: "strong" });
        }
        const teamTaskMatch = cleanedBody.match(/^Beban tugas tim:\s*(\d+)\s*aktif.*?(\d+)\s*selesai.*?(\d+)\s*telat/i);
        if (teamTaskMatch) {
          const ak = Number(teamTaskMatch[1]);
          const sl = Number(teamTaskMatch[2]);
          const tl = Number(teamTaskMatch[3]);
          derivedStats.push(
            { label: "Tugas Aktif", value: String(ak), tone: ak === 0 ? "good" : "strong" },
            { label: "Selesai", value: String(sl), tone: sl > 0 ? "good" : "strong" },
            { label: "Terlambat", value: String(tl), tone: tl > 0 ? "danger" : "good" }
          );
          const tot = ak + sl;
          explicitPct = tot > 0 ? Math.round((sl / tot) * 100) : 100;
        }
      }

      // Pattern A: "Label: Value" (e.g., "Kendala/Issue Terbuka: 0", "Marketing: 97 total (22 aktif, 5 telat)")
      const kvMatch = cleanedBody.match(/^([^:—–]{2,56}):\s*(.+)$/);
      if (kvMatch) {
        const k = kvMatch[1].trim();
        const v = kvMatch[2].trim();
        const pctMatch = v.match(/(\d{1,3})%/);
        const exactNumMatch = v.match(/^(\d+)$/);

        if (pctMatch && explicitPct === null && /ketepatan|sla|penyelesaian|progress|progres/i.test(k)) {
          explicitPct = Math.min(100, Math.max(0, Number(pctMatch[1])));
        }

        if (exactNumMatch) {
          const numVal = Number(exactNumMatch[1]);
          const isRiskMetric = /kendala|issue|telat|overdue|tanpa pic|review|pending/i.test(k);
          if (isRiskMetric) {
            riskCounterSeen += 1;
            if (numVal > 0) allZeroRiskCounters = false;
          }
          const shortStatLabel = k
            .replace(/^Kendala\/Issue Terbuka$/i, "Kendala")
            .replace(/^Tugas Menunggu Review$/i, "Review")
            .replace(/^Tugas Aktif Tanpa PIC$/i, "Tanpa PIC")
            .replace(/^Tugas Telat \(Overdue\)$/i, "Terlambat")
            .replace(/^Tugas\s+/i, "");
          if (derivedStats.length < 4) {
            derivedStats.push({
              label: shortStatLabel,
              value: String(numVal),
              tone: isRiskMetric ? (numVal === 0 ? "good" : "danger") : "strong",
            });
          }
          rows.push({
            id: `kv_${i}`,
            code: codePrefix,
            section: currentSection || undefined,
            title: k,
            right_value: String(numVal),
            status_label: isRiskMetric ? (numVal === 0 ? "Aman" : "Perlu aksi") : undefined,
            status_tone: isRiskMetric ? (numVal === 0 ? "good" : "danger") : "default",
          });
          metrics.push({
            label: `${numVal} ${k.replace(/^Tugas\s+/i, "").toLowerCase()}`,
            tone: isRiskMetric ? (numVal === 0 ? "good" : "danger") : "default",
          });
          continue;
        }

        // Board/Division breakdown row like "Marketing: 97 total (22 aktif, 5 telat)"
        const boardStatMatch = v.match(/^(\d+)\s*total\s*\((\d+)\s*aktif,\s*(\d+)\s*telat\)/i);
        if (boardStatMatch) {
          const tot = Number(boardStatMatch[1]);
          const akt = Number(boardStatMatch[2]);
          const tel = Number(boardStatMatch[3]);
          rows.push({
            id: `kv_${i}`,
            code: codePrefix,
            section: currentSection || undefined,
            title: k,
            subtitle: `${akt} aktif${tel > 0 ? ` · ${tel} telat` : " · 0 telat"}`,
            right_value: `${tot} total`,
            status_tone: tel > 0 ? "danger" : "good",
          });
          continue;
        }

        rows.push({
          id: `kv_${i}`,
          code: codePrefix,
          section: currentSection || undefined,
          title: k,
          subtitle: v,
          progress: pctMatch ? Math.min(100, Math.max(0, Number(pctMatch[1]))) : null,
        });
        continue;
      }

      // Pattern B: "Title — Details"
      const dashMatch = cleanedBody.match(/^([^—–]{2,70}?)\s+[—–]\s+(.+)$/);
      if (dashMatch) {
        const pctMatch = dashMatch[2].match(/(\d{1,3})%/);
        const loadTone = /under pressure|kritis|telat/i.test(dashMatch[2])
          ? "danger"
          : /stabil|waspada/i.test(dashMatch[2])
          ? "warn"
          : /optimal|sehat|aman/i.test(dashMatch[2])
          ? "good"
          : "default";
        rows.push({
          id: `row_${i}`,
          code: codePrefix,
          section: currentSection || undefined,
          title: dashMatch[1].trim(),
          subtitle: dashMatch[2].trim(),
          progress: pctMatch ? Math.min(100, Math.max(0, Number(pctMatch[1]))) : null,
          status_tone: loadTone,
        });
        continue;
      }

      rows.push({
        id: `row_${i}`,
        code: codePrefix,
        section: currentSection || undefined,
        title: cleanedBody,
      });
    } else if (rows.length === 0 && !subtitle) {
      subtitle = cleanInlineText(raw);
    }
  }

  // Finalize KPI Scorecard aggregate stats
  if (isKpiScorecard && rows.length > 0 && derivedStats.length === 0) {
    const avgSla = kpiOnTimeCount > 0 ? Math.round(kpiOnTimeSum / kpiOnTimeCount) : 100;
    explicitPct = avgSla;
    derivedStats.push(
      { label: "Anggota", value: String(rows.length), tone: "strong" },
      { label: "Total Selesai", value: String(kpiDoneSum), tone: "good" },
      { label: "Rata-rata SLA", value: `${avgSla}%`, tone: avgSla >= 80 ? "good" : "warn" },
      { label: "Terlambat", value: String(kpiOverdueSum), tone: kpiOverdueSum > 0 ? "danger" : "good" }
    );
  }

  let progressPercent = 100;
  let progressLabel = "Status";
  let progressTone = "brand";

  if (explicitPct !== null) {
    progressPercent = explicitPct;
    progressLabel = isKpiScorecard ? "Rata-rata SLA" : "Penyelesaian";
    progressTone = explicitPct >= 80 ? "good" : "brand";
  } else if (riskCounterSeen > 0) {
    progressPercent = allZeroRiskCounters ? 100 : Math.max(30, 100 - rows.filter((r) => r.status_tone === "danger").length * 20);
    progressLabel = "Skor kelancaran";
    progressTone = allZeroRiskCounters ? "good" : "warn";
  } else if (loadStatus) {
    progressPercent = loadStatus === "optimal" ? 100 : loadStatus === "stabil" ? 70 : 35;
    progressLabel = "Kapasitas";
    progressTone = loadStatus === "optimal" ? "good" : loadStatus === "stabil" ? "warn" : "danger";
  } else {
    const withPct = rows.filter((r) => typeof r.progress === "number");
    if (withPct.length > 0) {
      progressPercent = Math.round(withPct.reduce((a, r) => a + r.progress, 0) / withPct.length);
      progressLabel = "Rata-rata";
      progressTone = progressPercent >= 80 ? "good" : "brand";
    } else if (/seimbang|aman|0 pending|tidak ada|mantap/i.test(text)) {
      progressPercent = 100;
      progressLabel = "Terkendali";
      progressTone = "good";
    } else {
      progressPercent = rows.length > 0 ? 100 : 0;
      progressLabel = "Ringkasan";
    }
  }

  const lowerAll = `${title} ${text}`.toLowerCase();
  const ctaHref = /meeting|jadwal|slot|pengingat|reminder/.test(lowerAll)
    ? "/schedule"
    : /employee|anggota|pic|kpi|leaderboard|beban|load/.test(lowerAll)
    ? "/people"
    : /project|project/.test(lowerAll)
    ? "/projects"
    : /beranda|trending|polling/.test(lowerAll)
    ? "/beranda"
    : /drive/.test(lowerAll)
    ? "/drive"
    : "/tasks";
  const ctaLabel =
    ctaHref === "/schedule"
      ? "Buka Jadwal"
      : ctaHref === "/people"
      ? "Buka Employee"
      : ctaHref === "/projects"
      ? "Buka Project"
      : ctaHref === "/beranda"
      ? "Buka Beranda"
      : ctaHref === "/drive"
      ? "Buka Drive"
      : "Buka Tugas";

  return {
    kind: "summary_report",
    title,
    subtitle: subtitle || undefined,
    load_status: loadStatus,
    load_label: loadLabel,
    progress_percent: progressPercent,
    progress_label: progressLabel,
    progress_tone: progressTone,
    stats: derivedStats.length >= 2 ? derivedStats.slice(0, 4) : undefined,
    metrics: derivedStats.length >= 2 ? [] : metrics.slice(0, 4),
    rows,
    empty_note: rows.length === 0 ? (footerNote || "Tidak ada item yang perlu ditindaklanjuti.") : undefined,
    footer_note: rows.length > 0 ? footerNote || undefined : undefined,
    cta_label: ctaLabel,
    cta_href: ctaHref,
  };
}

/**
 * Auto-derives clean KPI stat cells from SummaryReport `metrics` when explicit `stats`
 * were not provided by the server (e.g. slash commands like `/kpi`, `/sla`, `/morning-brief`).
 */
function deriveStatsFromMetrics(metrics = []) {
  if (!Array.isArray(metrics) || metrics.length < 2) return null;
  const cells = [];
  for (const met of metrics.slice(0, 4)) {
    const lbl = String(met?.label || "").trim();
    if (!lbl) continue;
    // Pattern 1: "19 anggota", "32 selesai", "0 telat", "84% on-time"
    const numFirst = lbl.match(/^(\d+(?:[.,]\d+)?%?(?:\/\d+)?)\s+(.+)$/);
    if (numFirst) {
      const rawLabel = numFirst[2].trim();
      const capLabel = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
      cells.push({
        label: capLabel,
        value: numFirst[1],
        tone: met.tone || "strong",
      });
      continue;
    }
    // Pattern 2: "SLA: 84%", "Aktif: 12", or short "Top: Shellvy Natalia"
    const kv = lbl.match(/^([^:]{2,22}):\s*(.{1,28})$/);
    if (kv) {
      cells.push({
        label: kv[1].trim(),
        value: kv[2].trim(),
        tone: met.tone || "strong",
      });
      continue;
    }
    // Pattern 3: "SLA 77%", "On-time 84%"
    const labelFirst = lbl.match(/^([A-Za-zÀ-ÿ\-\s]{2,22})\s+(\d+(?:[.,]\d+)?%?(?:\/\d+)?)$/);
    if (labelFirst) {
      cells.push({
        label: labelFirst[1].trim(),
        value: labelFirst[2].trim(),
        tone: met.tone || "strong",
      });
      continue;
    }
    return null;
  }
  return cells.length >= 2 ? cells : null;
}

function buildCopyTextForTaskReport(report, tr) {
  const s = report.summary;
  const header = `${report.title} — ${s.progress_percent}%`;
  const metaParts = [];
  if (s.done > 0 && s.total > 0) metaParts.push(`${s.done}/${s.total} selesai`);
  if (s.active > 0) metaParts.push(`${s.active} aktif`);
  if (s.overdue > 0) metaParts.push(`${s.overdue} terlambat`);
  if (s.due_soon > 0) metaParts.push(`${s.due_soon} mepet`);
  const rows = report.items.map((it) => {
    const dl = formatShortDeadline(it, tr).text;
    const cp = formatCheckpointStatus(it, tr).label;
    const pics = it.assignee_names?.length ? ` · PIC: ${it.assignee_names.join(", ")}` : "";
    return `• ${it.number_str} — ${it.title} (${it.progress}%) · ${it.board_name}${pics} · ${dl} · ${cp}`;
  });
  return [header, metaParts.join(" · "), "", ...rows].filter((x, idx) => idx === 2 || Boolean(x)).join("\n");
}

function buildCopyTextForSummaryReport(report) {
  const header = `${report.title} — ${report.progress_percent}% (${report.progress_label})`;
  const statStr = Array.isArray(report.stats) && report.stats.length > 0
    ? report.stats.map((st) => `${st.label}: ${st.value}`).join(" · ")
    : (report.metrics || []).map((x) => x.label).join(" · ");
  const summaryLines = [];
  if (report.executive_summary) {
    summaryLines.push(`Ringkasan Eksekutif: ${report.executive_summary}`);
  }
  if (Array.isArray(report.analysis_points) && report.analysis_points.length > 0) {
    for (const pt of report.analysis_points) {
      if (pt?.title && pt?.text) {
        summaryLines.push(`- ${pt.title}: ${pt.text}`);
      }
    }
  }
  const rows = (report.rows || []).map((r) => {
    const prefix = r.code ? `${r.code} · ` : "";
    const right = typeof r.progress === "number"
      ? ` (${r.progress}%)`
      : r.right_value
      ? `: ${r.right_value}`
      : "";
    const sub = r.subtitle ? ` — ${r.subtitle}` : "";
    return `• ${prefix}${r.title}${right}${sub}`;
  });
  return [header, statStr, ...summaryLines, "", ...rows, report.footer_note || ""]
    .filter((x, idx) => x !== undefined && (x !== "" || idx === 2 + summaryLines.length))
    .join("\n");
}

function toneTextClass(tone) {
  if (tone === "danger") return "text-rose-600 dark:text-rose-400 font-semibold";
  if (tone === "warn") return "text-amber-600 dark:text-amber-400 font-semibold";
  if (tone === "good") return "text-emerald-600 dark:text-emerald-400 font-semibold";
  if (tone === "strong") return "text-ink font-semibold";
  return "text-sub";
}

function statValueColorClass(tone) {
  if (tone === "danger") return "text-rose-600 dark:text-rose-400";
  if (tone === "warn") return "text-amber-600 dark:text-amber-400";
  if (tone === "good") return "text-emerald-600 dark:text-emerald-400";
  if (tone === "strong") return "text-ink";
  return "text-ink/85";
}

function loadStatusColorClass(loadStatus) {
  if (loadStatus === "pressure") return "text-rose-600 dark:text-rose-400";
  if (loadStatus === "stabil") return "text-amber-600 dark:text-amber-400";
  if (loadStatus === "optimal") return "text-emerald-600 dark:text-emerald-400";
  return "text-sub";
}

function progressBarColorClass(tone, pct) {
  if (tone === "good" || pct >= 100) return "bg-emerald-500";
  if (tone === "danger") return "bg-rose-500";
  if (tone === "warn") return "bg-amber-500";
  return "bg-brand";
}

function progressNumColorClass(tone, pct) {
  if (tone === "good" || pct >= 100) return "text-emerald-600 dark:text-emerald-400";
  if (tone === "danger") return "text-rose-600 dark:text-rose-400";
  if (tone === "warn") return "text-amber-600 dark:text-amber-400";
  return "text-ink";
}

/**
 * Shared hairline KPI Stat Strip used uniformly across every Asli Assistant
 * statistics & workload card (2 to 4 columns, strict tabular-nums, zero pills).
 */
const StatStrip = memo(function StatStrip({ stats, activeFilterKey, onSelectFilter, tr }) {
  if (!Array.isArray(stats) || stats.length === 0) return null;
  const colsClass =
    stats.length === 1
      ? "grid-cols-1"
      : stats.length === 2
      ? "grid-cols-2"
      : stats.length === 3
      ? "grid-cols-3"
      : "grid-cols-2 sm:grid-cols-4";

  return (
    <div
      className={`grid ${colsClass} border-t border-slate-100 dark:border-slate-800/80 bg-surface2/25 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-slate-800/80`}
      data-testid="assistant-report-stats"
    >
      {stats.map((cell, idx) => {
        const interactive = Boolean(cell.filterKey && onSelectFilter);
        const isActive = interactive && activeFilterKey === cell.filterKey;
        const CellTag = interactive ? "button" : "div";

        return (
          <CellTag
            key={`${cell.label}-${idx}`}
            {...(interactive
              ? {
                  type: "button",
                  onClick: () => onSelectFilter(cell.filterKey),
                }
              : {})}
            className={`min-w-0 px-3.5 py-2.5 text-left transition-colors ${
              interactive ? "cursor-pointer hover:bg-surface2/75" : ""
            } ${isActive ? "bg-surface2/80 ring-1 ring-inset ring-brand/30" : ""}`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="truncate text-[10.5px] font-medium text-sub">
                {cell.label}
              </span>
              {isActive && (
                <span className="text-[9.5px] font-semibold text-brand shrink-0">{tr("common_filter", "Filter")}</span>
              )}
            </div>
            <div className={`mt-0.5 text-[15px] font-bold tracking-tight leading-snug tabular-nums ${statValueColorClass(cell.tone)}`}>
              {cell.value}
            </div>
            {cell.sublabel && (
              <div className="mt-0.5 truncate text-[10px] text-sub tabular-nums">
                {cell.sublabel}
              </div>
            )}
          </CellTag>
        );
      })}
    </div>
  );
});

const SummaryReportCard = memo(function SummaryReportCard({ m, report, userMap, userByNameLower, taskById, taskByCode, fullWidth = false, tr }) {
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [activeFilterKey, setActiveFilterKey] = useState("all");
  const [showSummary, setShowSummary] = useState(true);

  const rows = Array.isArray(report.rows) ? report.rows : [];
  const filteredRows = useMemo(() => {
    if (!activeFilterKey || activeFilterKey === "all") return rows;
    return rows.filter((r) => {
      if (r.filter_key) return r.filter_key === activeFilterKey;
      const sec = String(r.section || "").toLowerCase();
      if (activeFilterKey === "stalled") return sec.includes("tertahan") || sec.includes("macet") || sec.includes("perhatian");
      if (activeFilterKey === "legal") return sec.includes("legal") || sec.includes("nda") || sec.includes("pks");
      if (activeFilterKey === "invoice") return sec.includes("invoice") || sec.includes("tagihan") || sec.includes("siklus");
      if (activeFilterKey === "cycle") return sec.includes("siklus") || sec.includes("aktif") || sec.includes("upsell");
      return true;
    });
  }, [rows, activeFilterKey]);

  const visibleRows = expanded ? filteredRows : filteredRows.slice(0, INITIAL_VISIBLE_COUNT);
  const hiddenCount = Math.max(0, filteredRows.length - visibleRows.length);
  const pct = Math.min(100, Math.max(0, Math.round(Number(report.progress_percent) || 0)));
  const hasExecutiveSummary = Boolean(
    report.executive_summary ||
      (Array.isArray(report.analysis_points) && report.analysis_points.length > 0)
  );

  const subjectUser = useMemo(() => {
    if (report.subject_user_id && userMap[report.subject_user_id]) {
      return userMap[report.subject_user_id];
    }
    if (report.subject_user_name) {
      return userByNameLower.get(String(report.subject_user_name).trim().toLowerCase()) || null;
    }
    return null;
  }, [report.subject_user_id, report.subject_user_name, userMap, userByNameLower]);

  const resolvedStats = useMemo(() => {
    if (Array.isArray(report.stats) && report.stats.length > 0) return report.stats.slice(0, 4);
    return deriveStatsFromMetrics(report.metrics);
  }, [report.stats, report.metrics]);

  const showInlineMetrics =
    (!resolvedStats || resolvedStats.length === 0) &&
    Array.isArray(report.metrics) &&
    report.metrics.length > 0;

  const cleanSubtitle = report.subtitle ? collapseDuplicateSubtitle(report.subtitle) : "";
  const effectiveCtaHref =
    report.cta_href || (subjectUser?.user_id ? `/profile/${subjectUser.user_id}` : undefined);
  const effectiveCtaLabel =
    report.cta_label || (subjectUser?.user_id ? tr("chat_report_open_profile", "Buka Profil") : tr("chat_report_open_tasks", "Buka Tugas"));

  const handleSelectFilter = (key) => {
    if (!key) return;
    setActiveFilterKey((prev) => (prev === key ? "all" : key));
    setExpanded(true);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildCopyTextForSummaryReport(report));
      setCopied(true);
      toast.success(tr("chat_report_copied_ok", "Ringkasan laporan disalin"));
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error(tr("chat_report_copied_err", "Gagal menyalin ringkasan"));
    }
  };

  return (
    <div
      className={`font-sans ${
        fullWidth ? "w-full" : "w-[min(37rem,calc(100vw-4.5rem))] sm:w-[580px]"
      } max-w-full rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-surface text-left text-ink shadow-xs overflow-hidden`}
      data-testid={`assistant-report-card-${m?.id || "preview"}`}
    >
      {/* Executive Summary Header */}
      <div className="px-4 pt-3.5 pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            {subjectUser && (
              <div className="shrink-0 mt-0.5">
                <Avatar user={subjectUser} size={34} showStatus={false} ringDeadline={false} />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <h4 className="text-[14.5px] font-bold tracking-tight text-ink leading-snug">
                {report.title}
              </h4>
              {(cleanSubtitle || report.load_label) && (
                <p className="mt-0.5 text-[11.5px] text-sub">
                  {cleanSubtitle}
                  {cleanSubtitle && report.load_label ? " · " : ""}
                  {report.load_label && (
                    <span className={`font-semibold ${loadStatusColorClass(report.load_status)}`}>
                      Load {report.load_label}
                    </span>
                  )}
                </p>
              )}
            </div>
          </div>

          <div className="shrink-0 text-right">
            <div
              className={`text-[19px] font-extrabold tracking-tight leading-none tabular-nums ${progressNumColorClass(report.progress_tone, pct)}`}
              data-testid="assistant-report-progress"
            >
              {pct}%
            </div>
            <p className="mt-1 text-[10.5px] font-medium text-sub whitespace-nowrap">
              {report.progress_label || tr("chat_report_summary_lbl", "Ringkasan")}
            </p>
          </div>
        </div>

        {/* Clean Overall Progress Track */}
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
          <div
            className={`h-full rounded-full transition-[width] duration-300 ${progressBarColorClass(report.progress_tone, pct)}`}
            style={{ width: `${pct}%` }}
          />
        </div>

        {/* Unboxed Secondary Metadata Strip (only when not already represented in StatStrip) */}
        {showInlineMetrics && (
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-sub tabular-nums">
            {report.metrics.map((met, idx) => (
              <span key={`${met.label}-${idx}`} className="inline-flex items-center gap-2">
                {idx > 0 && <span aria-hidden="true" className="text-sub/70">·</span>}
                <span className={toneTextClass(met.tone)}>{met.label}</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Unified Interactive KPI Stat Strip (Click any KPI cell to filter the items below) */}
      <StatStrip
        stats={resolvedStats}
        activeFilterKey={activeFilterKey}
        onSelectFilter={handleSelectFilter}
        tr={tr}
      />

      {/* Interactive Executive Summary & Analysis Block for Atasan */}
      {hasExecutiveSummary && (
        <div className="border-t border-slate-100 dark:border-slate-800/80 bg-brand/[0.03] px-4 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-brand">
              {tr("chat_report_exec_summary_title", "Ringkasan & Analisis Eksekutif")}
            </span>
            <button
              type="button"
              onClick={() => setShowSummary((v) => !v)}
              className="text-[11px] font-semibold text-sub hover:text-ink transition-colors cursor-pointer"
            >
              {showSummary ? tr("chat_report_hide_analysis", "Sembunyikan") : tr("chat_report_show_analysis", "Lihat Analisis")}
            </button>
          </div>
          {showSummary && (
            <div className="mt-1.5 space-y-2 text-[12px] leading-relaxed text-ink">
              {report.executive_summary && (
                <p className="text-[12px] font-medium text-ink/90">
                  {report.executive_summary}
                </p>
              )}
              {Array.isArray(report.analysis_points) && report.analysis_points.length > 0 && (
                <div className="grid grid-cols-1 gap-1.5 pt-0.5">
                  {report.analysis_points.map((pt, idx) => {
                    const dotCls =
                      pt.tone === "danger"
                        ? "bg-rose-500"
                        : pt.tone === "warn"
                          ? "bg-amber-500"
                          : pt.tone === "good"
                            ? "bg-emerald-500"
                            : "bg-brand";
                    return (
                      <div
                        key={`${pt.title}-${idx}`}
                        className="flex items-start gap-2 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-surface px-3 py-1.5 text-[11.5px]"
                      >
                        <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${dotCls}`} />
                        <div className="min-w-0 flex-1">
                          <span className="font-bold text-ink">{pt.title}: </span>
                          <span className="text-sub">{pt.text}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Active KPI Filter Bar */}
      {activeFilterKey !== "all" && (
        <div className="flex items-center justify-between border-t border-slate-100 dark:border-slate-800/80 bg-surface2/60 px-4 py-1.5 text-[11px]">
          <span className="font-semibold text-sub">
            {tr("chat_report_filter_showing_1", "Menampilkan")} {filteredRows.length} {tr("chat_report_filter_showing_2", "item sesuai filter KPI terpilih")}
          </span>
          <button
            type="button"
            onClick={() => setActiveFilterKey("all")}
            className="font-bold text-brand hover:underline cursor-pointer"
          >
            {tr("chat_report_show_all_btn", "Tampilkan Semua")} ({rows.length})
          </button>
        </div>
      )}

      {/* Compact Sectioned List Rows */}
      <div className="border-t border-slate-100 dark:border-slate-800/80 divide-y divide-slate-100 dark:divide-slate-800/80">
        {visibleRows.length === 0 ? (
          <div className="px-4 py-3.5 text-xs text-sub">
            {activeFilterKey !== "all"
              ? tr("chat_report_empty_filter", "Tidak ada item pada kategori filter KPI ini.")
              : report.empty_note || tr("chat_report_empty_data", "Tidak ada data untuk ditampilkan.")}
          </div>
        ) : (
          visibleRows.map((row, idx) => {
            const prevSection = idx > 0 ? visibleRows[idx - 1]?.section : "";
            const showSectionHeader = Boolean(row.section && row.section !== prevSection);

            const picUsers = [];
            const seen = new Set();
            for (const uid of row.user_ids || []) {
              const u = userMap[uid];
              if (u && !seen.has(uid)) {
                seen.add(uid);
                picUsers.push(u);
              }
            }
            if (picUsers.length === 0 && Array.isArray(row.user_names)) {
              for (const nm of row.user_names) {
                const matched = userByNameLower.get(String(nm).trim().toLowerCase());
                const key = matched?.user_id || nm;
                if (!seen.has(key)) {
                  seen.add(key);
                  picUsers.push(matched || { name: nm });
                }
              }
            }
            const visiblePics = picUsers.slice(0, 3);
            const hasProg = typeof row.progress === "number" && Number.isFinite(row.progress);
            const rowPct = hasProg ? Math.min(100, Math.max(0, Math.round(row.progress))) : null;
            const hrefTaskIdMatch = String(row.href || "").match(/[?&]task=([^&#]+)/);
            const hrefTaskId = hrefTaskIdMatch ? decodeURIComponent(hrefTaskIdMatch[1]) : "";
            const isTaskCode = /^(?:TSK|T)-\d+$/i.test(String(row.code || "").trim());
            const isTaskRow = Boolean(hrefTaskId || row.task_id || isTaskCode);
            const clickable = Boolean(isTaskRow || row.href);
            const RowTag = clickable ? "button" : "div";

            const handleRowClick = () => {
              if (isTaskRow) {
                const resolvedTask =
                  (hrefTaskId && taskById?.get(String(hrefTaskId))) ||
                  (row.task_id && taskById?.get(String(row.task_id))) ||
                  (isTaskCode && taskByCode?.get(String(row.code).trim().toUpperCase())) ||
                  null;
                window.dispatchEvent(
                  new CustomEvent("circle:open-task-detail", {
                    detail: {
                      id: resolvedTask?.id || hrefTaskId || row.task_id || "",
                      code: isTaskCode ? String(row.code).trim().toUpperCase() : "",
                      href: row.href || "",
                      initialTask: resolvedTask || null,
                    },
                  })
                );
                return;
              }
              if (row.href) navigate(row.href);
            };

            return (
              <div key={row.id || `sr-${idx}`}>
                {showSectionHeader && (
                  <div className="bg-surface2/45 px-4 py-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-sub border-b border-slate-100 dark:border-slate-800/80">
                    {row.section}
                  </div>
                )}
                <RowTag
                  {...(clickable
                    ? {
                        type: "button",
                        onClick: handleRowClick,
                      }
                    : {})}
                  className={`group/row flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                    clickable ? "hover:bg-surface2/75 cursor-pointer" : ""
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      {row.code && (
                        <span className="text-[11px] font-bold tracking-tight text-sub tabular-nums shrink-0">
                          {row.code}
                        </span>
                      )}
                      <span
                        className={`truncate text-[13px] font-semibold text-ink ${
                          clickable ? "group-hover/row:text-brand transition-colors" : ""
                        }`}
                      >
                        {row.title}
                      </span>
                    </div>
                    {(row.subtitle || (row.status_label && (hasProg || row.right_value))) && (
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-sub tabular-nums">
                        {row.subtitle && <span className="truncate max-w-[340px]">{row.subtitle}</span>}
                        {row.subtitle && row.status_label && (hasProg || row.right_value) && (
                          <span aria-hidden="true">·</span>
                        )}
                        {row.status_label && (hasProg || row.right_value) && (
                          <span className={toneTextClass(row.status_tone)}>{row.status_label}</span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2.5">
                    {visiblePics.length > 0 && (
                      <div className="hidden sm:flex items-center -space-x-1.5">
                        {visiblePics.map((u, uIdx) => (
                          <div key={u.user_id || `${u.name}-${uIdx}`} className="rounded-full ring-2 ring-surface">
                            <Avatar user={u} size={20} showStatus={false} ringDeadline={false} />
                          </div>
                        ))}
                      </div>
                    )}

                    {hasProg ? (
                      <div className="flex items-center gap-1.5">
                        <div className="h-1.5 w-9 overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                          <div
                            className={`h-full rounded-full ${rowPct >= 100 ? "bg-emerald-500" : "bg-brand"}`}
                            style={{ width: `${rowPct}%` }}
                          />
                        </div>
                        <span
                          className={`w-8 text-right text-[11.5px] font-semibold tabular-nums ${
                            rowPct >= 100 ? "text-emerald-600 dark:text-emerald-400" : "text-sub"
                          }`}
                        >
                          {rowPct}%
                        </span>
                      </div>
                    ) : row.right_value ? (
                      <span className="text-[12.5px] font-bold text-ink tabular-nums whitespace-nowrap">
                        {row.right_value}
                      </span>
                    ) : row.status_label ? (
                      <span className={`text-[11.5px] whitespace-nowrap ${toneTextClass(row.status_tone)}`}>
                        {row.status_label}
                      </span>
                    ) : null}
                  </div>
                </RowTag>
              </div>
            );
          })
        )}
      </div>

      {/* Quiet Footer Note (when present) */}
      {report.footer_note && (
        <div className="border-t border-slate-100 dark:border-slate-800/80 px-4 py-2 text-[11px] text-sub">
          {report.footer_note}
        </div>
      )}

      {/* Minimalist Footer Actions */}
      <div className="flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800/80 bg-surface2/35 px-4 py-2">
        <div className="min-w-0">
          {rows.length > INITIAL_VISIBLE_COUNT ? (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-ink hover:text-brand transition-colors cursor-pointer"
              data-testid="assistant-report-toggle-more"
            >
              {expanded ? (
                <>
                  <ChevronUp size={13} />
                  <span>{tr("chat_report_show_less", "Tampilkan lebih sedikit")}</span>
                </>
              ) : (
                <>
                  <ChevronDown size={13} />
                  <span>{tr("chat_report_see_more_prefix", "Lihat")} {hiddenCount} {tr("common_more", "lainnya")}</span>
                </>
              )}
            </button>
          ) : (
            <span className="text-[11px] text-sub tabular-nums">
              {rows.length} {tr("chat_report_items_shown", "item ditampilkan")}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-medium text-sub hover:bg-surface2 hover:text-ink transition-colors whitespace-nowrap cursor-pointer"
            data-testid="assistant-report-copy"
          >
            {copied ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
            <span>{copied ? tr("chat_report_copied_btn", "Disalin") : tr("chat_report_copy_btn", "Salin")}</span>
          </button>
          {effectiveCtaHref && (
            <button
              type="button"
              onClick={() => navigate(effectiveCtaHref)}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold text-brand hover:bg-soft-red transition-colors whitespace-nowrap cursor-pointer"
              data-testid="assistant-report-cta"
            >
              <span>{effectiveCtaLabel}</span>
              <ArrowUpRight size={13} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
});

const AssistantReportCard = memo(function AssistantReportCard({ m, report: directReport, fullWidth }) {
  const isFullWidth = fullWidth ?? Boolean(directReport && !m);
  const safeM = useMemo(
    () =>
      m ||
      (directReport
        ? { id: "preview", assistant_report: directReport, text: "" }
        : { id: "preview", text: "" }),
    [m, directReport]
  );
  const navigate = useNavigate();
  const { tasks = [], users = [], userMap = {}, t: tr } = useApp();
  const [expanded, setExpanded] = useState(false);
  const [filterMode, setFilterMode] = useState("all"); // "all" | "overdue" | "soon"
  const [copied, setCopied] = useState(false);

  const { taskById, taskByCode, userByNameLower } = useMemo(() => {
    const byId = new Map();
    const byCode = new Map();
    for (const t of tasks || []) {
      if (!t) continue;
      if (t.id) byId.set(String(t.id), t);
      const code = String(t.number_str || (t.number ? `TSK-${String(t.number).padStart(3, "0")}` : "")).toUpperCase();
      if (code) byCode.set(code, t);
    }
    const byName = new Map();
    for (const u of users || []) {
      if (!u?.name) continue;
      byName.set(String(u.name).trim().toLowerCase(), u);
    }
    return { taskById: byId, taskByCode: byCode, userByNameLower: byName };
  }, [tasks, users]);

  const effectiveAssistantReport = safeM.assistant_report || directReport || null;

  const parsedSummaryReport = useMemo(() => {
    if (effectiveAssistantReport?.kind === "summary_report") return effectiveAssistantReport;
    if (effectiveAssistantReport?.kind === "task_report") return null;
    const txt = safeM.text || "";
    if (isLegacyPersonProfileReport(txt) || isLegacyTaskBulletReport(txt)) return null;
    if (isLegacyStructuredSummaryReport(txt)) {
      return parseLegacySummaryReport(txt);
    }
    return null;
  }, [effectiveAssistantReport, safeM.text]);

  const report = useMemo(() => {
    if (parsedSummaryReport) return null;
    const txt = safeM.text || "";
    const base =
      effectiveAssistantReport?.kind === "task_report"
        ? effectiveAssistantReport
        : isLegacyTaskBulletReport(txt)
        ? parseLegacyTaskReport(txt)
        : parseLegacyPersonProfileReport(txt);

    const nowMs = Date.now();
    const hydratedItems = (base.items || []).map((rawItem) => {
      const live =
        (rawItem.id && taskById.get(String(rawItem.id))) ||
        (rawItem.number_str && taskByCode.get(String(rawItem.number_str).toUpperCase())) ||
        null;

      const resolvedId = live?.id || rawItem.id || "";
      const isDone = live ? (live.status === "done" || Boolean(live.archived)) : Boolean(rawItem.is_done);
      const progress = live
        ? computeLiveProgress(live)
        : (typeof rawItem.progress === "number" ? rawItem.progress : (isDone ? 100 : 0));

      const liveCp = live
        ? extractLiveCheckpointInfo(live)
        : {
            checkpoints_done: Number(rawItem.checkpoints_done) || 0,
            checkpoints_total: Number(rawItem.checkpoints_total) || 0,
            current_checkpoint: rawItem.current_checkpoint || null,
          };

      let isOverdue = Boolean(rawItem.is_overdue);
      let isUnder6h = Boolean(rawItem.is_under_6h);
      let isDueToday = Boolean(rawItem.is_due_today);
      let isDueTomorrow = Boolean(rawItem.is_due_tomorrow);

      if (live) {
        if (isDone) {
          isOverdue = false;
          isUnder6h = false;
          isDueToday = false;
          isDueTomorrow = false;
        } else if (live.deadline) {
          const dlMs = new Date(live.deadline).getTime();
          if (!Number.isNaN(dlMs)) {
            const hrs = (dlMs - nowMs) / 3600000;
            isOverdue = hrs <= 0;
            isUnder6h = hrs > 0 && hrs < 6;
            isDueToday = hrs >= 0 && hrs < 24;
            isDueTomorrow = hrs >= 24 && hrs < 48;
          }
        }
      }

      const assigneeIds = Array.isArray(live?.assignee_ids) && live.assignee_ids.length
        ? live.assignee_ids
        : (Array.isArray(rawItem.assignee_ids) && rawItem.assignee_ids.length ? rawItem.assignee_ids : []);

      const picUsers = [];
      const seenPic = new Set();
      for (const uid of assigneeIds) {
        const u = userMap[uid];
        if (u && !seenPic.has(uid)) {
          seenPic.add(uid);
          picUsers.push(u);
        }
      }
      if (picUsers.length === 0 && Array.isArray(rawItem.assignee_names)) {
        for (const nm of rawItem.assignee_names) {
          const matched = userByNameLower.get(String(nm).trim().toLowerCase());
          const key = matched?.user_id || nm;
          if (!seenPic.has(key)) {
            seenPic.add(key);
            picUsers.push(matched || { name: nm });
          }
        }
      }

      return {
        ...rawItem,
        id: resolvedId,
        title: live?.title || rawItem.title,
        status: live?.status || rawItem.status,
        progress,
        checkpoints_done: liveCp.checkpoints_done,
        checkpoints_total: liveCp.checkpoints_total,
        current_checkpoint: liveCp.current_checkpoint,
        is_done: isDone,
        is_overdue: isOverdue,
        is_under_6h: isUnder6h,
        is_due_today: isDueToday,
        is_due_tomorrow: isDueTomorrow,
        pic_users: picUsers,
        assignee_names: picUsers.length > 0 ? picUsers.map((u) => u.name) : (rawItem.assignee_names || []),
      };
    });

    const overdueCount = hydratedItems.length > 0
      ? hydratedItems.filter((it) => it.is_overdue).length
      : (base.summary?.overdue || 0);
    const dueSoonCount = hydratedItems.length > 0
      ? hydratedItems.filter((it) => !it.is_overdue && !it.is_done && (it.is_under_6h || it.is_due_today || it.is_due_tomorrow)).length
      : (base.summary?.due_soon || 0);
    const baseDoneInItems = (base.items || []).filter((it) => it.is_done).length;
    const liveDoneInItems = hydratedItems.filter((it) => it.is_done).length;
    const newlyDoneDelta = Math.max(0, liveDoneInItems - baseDoneInItems);
    const baseDone = typeof base.summary?.done === "number" ? base.summary.done : baseDoneInItems;
    const effectiveDone = baseDone + newlyDoneDelta;
    const activeCount = hydratedItems.length > 0
      ? Math.max(
          hydratedItems.filter((it) => !it.is_done).length,
          (base.total_items || hydratedItems.length) - liveDoneInItems
        )
      : (base.summary?.active || 0);
    const totalCount = Math.max(base.summary?.total || 0, effectiveDone + activeCount);

    let progressPercent = base.summary?.progress_percent ?? 0;
    let progressMode = base.summary?.progress_mode || "average";

    if (effectiveDone > 0 && totalCount > 0) {
      progressPercent = Math.min(100, Math.max(0, Math.round((effectiveDone / totalCount) * 100)));
      progressMode = "completion";
    } else if (hydratedItems.length > 0) {
      const avg = hydratedItems.reduce((acc, it) => acc + (it.progress || 0), 0) / hydratedItems.length;
      progressPercent = Math.min(100, Math.max(0, Math.round(avg)));
      progressMode = "average";
    } else if (activeCount === 0) {
      progressPercent = 100;
      progressMode = "completion";
    }

    return {
      ...base,
      items: hydratedItems,
      summary: {
        total: totalCount,
        done: effectiveDone,
        active: activeCount,
        overdue: overdueCount,
        due_soon: dueSoonCount,
        progress_percent: progressPercent,
        progress_mode: progressMode,
      },
    };
  }, [parsedSummaryReport, effectiveAssistantReport, safeM.text, taskById, taskByCode, userMap, userByNameLower]);

  if (parsedSummaryReport) {
    return (
      <SummaryReportCard
        m={safeM}
        report={parsedSummaryReport}
        userMap={userMap}
        userByNameLower={userByNameLower}
        taskById={taskById}
        taskByCode={taskByCode}
        fullWidth={isFullWidth}
        tr={tr}
      />
    );
  }

  const subjectUser =
    (report.subject_user_id && userMap[report.subject_user_id]) ||
    (report.subject_user_name
      ? userByNameLower.get(String(report.subject_user_name).trim().toLowerCase()) || null
      : null);

  const filteredItems = (() => {
    if (filterMode === "overdue") return report.items.filter((it) => it.is_overdue);
    if (filterMode === "soon") {
      return report.items.filter(
        (it) => !it.is_overdue && !it.is_done && (it.is_under_6h || it.is_due_today || it.is_due_tomorrow)
      );
    }
    return report.items;
  })();

  const visibleItems = expanded ? filteredItems : filteredItems.slice(0, INITIAL_VISIBLE_COUNT);
  const hiddenCount = Math.max(0, filteredItems.length - visibleItems.length);
  const pct = report.summary.progress_percent;
  const isAllDone = pct >= 100 && report.summary.active === 0;

  const progressTone = isAllDone
    ? "good"
    : report.load_status === "pressure"
    ? "danger"
    : report.load_status === "stabil"
    ? "warn"
    : "brand";

  const progressLabel =
    report.progress_label ||
    (report.summary.total === 0 && report.summary.active === 0
      ? tr("chat_report_capacity_lbl", "Kapasitas")
      : report.summary.progress_mode === "completion"
      ? tr("chat_report_completion_lbl", "Penyelesaian")
      : tr("chat_report_avg_progress_lbl", "Rata-rata progres"));

  // Build unified 4-column StatStrip (explicit stats if supplied, else auto-derived from live summary)
  const taskStats = (() => {
    const baseStats =
      Array.isArray(report.stats) && report.stats.length > 0
        ? report.stats.slice(0, 4)
        : [
            {
              label: tr("chat_report_stat_active", "Tugas Aktif"),
              value: String(report.summary.active),
              tone: report.summary.active === 0 ? "good" : "strong",
            },
            {
              label: tr("chat_report_done", "Selesai"),
              value: String(report.summary.done),
              tone: report.summary.done > 0 ? "good" : "strong",
            },
            {
              label: tr("chat_report_late", "Terlambat"),
              value: String(report.summary.overdue),
              tone: report.summary.overdue > 0 ? "danger" : "good",
            },
            {
              label: tr("chat_report_soon", "Mepet"),
              value: String(report.summary.due_soon),
              tone: report.summary.due_soon > 0 ? "warn" : "good",
            },
          ];

    return baseStats.map((cell) => {
      const lbl = String(cell.label || "").toLowerCase();
      if (/terlambat|telat|overdue/.test(lbl) && report.summary.overdue > 0 && report.items.length > 0) {
        return { ...cell, filterKey: "overdue" };
      }
      if (/mepet|<\s*6|besok|dekat/.test(lbl) && report.summary.due_soon > 0 && report.items.length > 0) {
        return { ...cell, filterKey: "soon" };
      }
      return cell;
    });
  })();

  const handleToggleFilter = (key) => {
    setFilterMode((prev) => (prev === key ? "all" : key));
  };

  const cleanSubtitle = report.subtitle ? collapseDuplicateSubtitle(report.subtitle) : "";
  const effectiveCtaHref =
    report.cta_href || (subjectUser?.user_id ? `/profile/${subjectUser.user_id}` : "/tasks");
  const effectiveCtaLabel =
    report.cta_label || (subjectUser?.user_id ? tr("chat_report_open_profile", "Buka Profil") : tr("chat_report_open_tasks", "Buka Tugas"));

  const defaultEmptyNote =
    report.summary.done === 0 && report.summary.active === 0
      ? tr("chat_report_empty_full_cap", "Tidak ada tugas aktif saat ini — kapasitas tersedia penuh.")
      : tr("chat_report_empty_all_done", "Semua tugas sudah selesai — tidak ada tugas aktif yang tertunda.");

  const handleCopy = async () => {
    try {
      const text = buildCopyTextForTaskReport(report, tr);
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success(tr("chat_report_copied_ok", "Ringkasan laporan disalin"));
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error(tr("chat_report_copied_err", "Gagal menyalin ringkasan"));
    }
  };

  const handleOpenTask = (item) => {
    const liveTask =
      (item?.id && taskById.get(String(item.id))) ||
      (item?.number_str && taskByCode.get(String(item.number_str).toUpperCase())) ||
      null;
    const resolvedId = liveTask?.id || item?.id || "";
    const resolvedCode = String(item?.number_str || liveTask?.number_str || "").trim().toUpperCase();
    if (resolvedId || resolvedCode) {
      window.dispatchEvent(
        new CustomEvent("circle:open-task-detail", {
          detail: {
            id: resolvedId,
            code: resolvedCode,
            initialTask: liveTask || (resolvedId ? item : null),
          },
        })
      );
      return;
    }
    navigate("/tasks");
  };

  return (
    <div
      className={`font-sans ${
        isFullWidth ? "w-full" : "w-[min(37rem,calc(100vw-4.5rem))] sm:w-[580px]"
      } max-w-full rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-surface text-left text-ink shadow-xs overflow-hidden`}
      data-testid={`assistant-report-card-${safeM.id}`}
    >
      {/* Executive Summary Header */}
      <div className="px-4 pt-3.5 pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            {subjectUser && (
              <div className="shrink-0 mt-0.5">
                <Avatar user={subjectUser} size={34} showStatus={false} ringDeadline={false} />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <h4 className="text-[14.5px] font-bold tracking-tight text-ink leading-snug truncate">
                {report.title}
              </h4>
              {(cleanSubtitle || report.load_label) && (
                <p className="mt-0.5 text-[11.5px] text-sub truncate">
                  {cleanSubtitle}
                  {cleanSubtitle && report.load_label ? " · " : ""}
                  {report.load_label && (
                    <span className={`font-semibold ${loadStatusColorClass(report.load_status)}`}>
                      Load {report.load_label}
                    </span>
                  )}
                </p>
              )}
            </div>
          </div>

          <div className="shrink-0 text-right">
            <div
              className={`text-[19px] font-extrabold tracking-tight leading-none tabular-nums ${progressNumColorClass(progressTone, pct)}`}
              data-testid="assistant-report-progress"
            >
              {pct}%
            </div>
            <p className="mt-1 text-[10.5px] font-medium text-sub whitespace-nowrap">
              {progressLabel}
            </p>
          </div>
        </div>

        {/* Clean Overall Progress Track */}
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
          <div
            className={`h-full rounded-full transition-[width] duration-300 ${progressBarColorClass(progressTone, pct)}`}
            style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
          />
        </div>
      </div>

      {/* Unified KPI Stat Strip (with click-to-filter on Terlambat / Mepet) */}
      <StatStrip
        stats={taskStats}
        activeFilterKey={filterMode !== "all" ? filterMode : null}
        onSelectFilter={handleToggleFilter}
        tr={tr}
      />

      {/* Active Filter Reset Strip */}
      {filterMode !== "all" && (
        <div className="flex items-center justify-between border-t border-slate-100 dark:border-slate-800/80 bg-surface2/45 px-4 py-1.5 text-[11px] text-sub">
          <span>
            {tr("chat_report_showing_tasks_prefix", "Menampilkan tugas")}{" "}
            <strong className="text-ink">
              {filterMode === "overdue" ? tr("chat_report_late_lower", "terlambat") : tr("chat_report_soon_lower", "deadline mepet")}
            </strong>{" "}
            ({filteredItems.length})
          </span>
          <button
            type="button"
            onClick={() => setFilterMode("all")}
            className="font-semibold text-brand hover:underline underline-offset-2 cursor-pointer"
          >
            {tr("chat_report_show_all_lower", "Tampilkan semua")}
          </button>
        </div>
      )}

      {/* Compact Interactive Task List */}
      <div className="border-t border-slate-100 dark:border-slate-800/80 divide-y divide-slate-100 dark:divide-slate-800/80">
        {visibleItems.length === 0 ? (
          <div className="px-4 py-3.5 text-xs text-sub">
            {filterMode !== "all"
              ? tr("chat_report_empty_task_filter", "Tidak ada tugas pada filter ini.")
              : report.empty_note || defaultEmptyNote}
          </div>
        ) : (
          visibleItems.map((item, idx) => {
            const dl = formatShortDeadline(item, tr);
            const cp = formatCheckpointStatus(item, tr);
            const pics = item.pic_users || [];
            const visiblePics = pics.slice(0, 3);
            const extraPics = Math.max(0, pics.length - visiblePics.length);
            const picTooltip = item.assignee_names?.length
              ? `PIC: ${item.assignee_names.join(", ")}`
              : tr("chat_report_no_pic", "Belum ada PIC");
            const dlColorClass =
              dl.tone === "overdue"
                ? "text-rose-600 dark:text-rose-400 font-semibold"
                : dl.tone === "soon"
                ? "text-amber-600 dark:text-amber-400 font-semibold"
                : dl.tone === "done"
                ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                : "text-sub";
            const cpColorClass =
              cp.tone === "done"
                ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                : cp.tone === "active"
                ? "text-ink/80 font-medium"
                : "text-sub";

            return (
              <button
                key={item.id || `${item.number_str}-${idx}`}
                type="button"
                onClick={() => handleOpenTask(item)}
                className="group/row flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface2/75 focus:outline-none focus-visible:bg-surface2 cursor-pointer"
                data-testid={`assistant-report-item-${item.number_str}`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[11px] font-bold tracking-tight text-sub tabular-nums shrink-0">
                      {item.number_str}
                    </span>
                    <span className="truncate text-[13px] font-semibold text-ink group-hover/row:text-brand transition-colors">
                      {item.title}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-sub tabular-nums">
                    <span className="truncate max-w-[110px]">{item.board_name}</span>
                    <span aria-hidden="true">·</span>
                    <span className={`truncate ${dlColorClass}`}>{dl.text}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`inline-flex items-center gap-1 truncate max-w-[190px] ${cpColorClass}`}
                      title={cp.tooltip}
                      data-testid={`assistant-report-cp-${item.number_str}`}
                    >
                      <Flag size={10} className="shrink-0 opacity-75" />
                      <span className="truncate">{cp.label}</span>
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2.5">
                  {visiblePics.length > 0 && (
                    <div
                      className="hidden sm:flex items-center -space-x-1.5"
                      title={picTooltip}
                    >
                      {visiblePics.map((u, uIdx) => (
                        <div
                          key={u.user_id || `${u.name}-${uIdx}`}
                          className="rounded-full ring-2 ring-surface"
                        >
                          <Avatar user={u} size={20} showStatus={false} ringDeadline={false} />
                        </div>
                      ))}
                      {extraPics > 0 && (
                        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-surface2 px-1 text-[9.5px] font-semibold text-sub ring-2 ring-surface tabular-nums">
                          +{extraPics}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="flex items-center gap-1.5" title={`${tr("chat_appr_progress", "Progres")} ${item.progress}%`}>
                    <div className="h-1.5 w-9 overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full ${
                          item.progress >= 100 ? "bg-emerald-500" : "bg-brand"
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, item.progress || 0))}%` }}
                      />
                    </div>
                    <span
                      className={`w-8 text-right text-[11.5px] font-semibold tabular-nums ${
                        item.progress >= 100
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-sub"
                      }`}
                    >
                      {item.progress}%
                    </span>
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Optional Footer Note */}
      {report.footer_note && (
        <div className="border-t border-slate-100 dark:border-slate-800/80 px-4 py-2 text-[11px] text-sub">
          {report.footer_note}
        </div>
      )}

      {/* Minimalist Footer Actions */}
      <div className="flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800/80 bg-surface2/35 px-4 py-2">
        <div className="min-w-0">
          {filteredItems.length > INITIAL_VISIBLE_COUNT ? (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-ink hover:text-brand transition-colors cursor-pointer"
              data-testid="assistant-report-toggle-more"
            >
              {expanded ? (
                <>
                  <ChevronUp size={13} />
                  <span>{tr("chat_report_show_less", "Tampilkan lebih sedikit")}</span>
                </>
              ) : (
                <>
                  <ChevronDown size={13} />
                  <span>{tr("chat_report_see_more_prefix", "Lihat")} {hiddenCount} {tr("common_more", "lainnya")}</span>
                </>
              )}
            </button>
          ) : (
            <span className="text-[11px] text-sub tabular-nums">
              {filteredItems.length} {tr("chat_report_tasks_shown", "tugas ditampilkan")}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-medium text-sub hover:bg-surface2 hover:text-ink transition-colors whitespace-nowrap cursor-pointer"
            data-testid="assistant-report-copy"
          >
            {copied ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
            <span>{copied ? tr("chat_report_copied_btn", "Disalin") : tr("chat_report_copy_btn", "Salin")}</span>
          </button>
          {effectiveCtaHref && (
            <button
              type="button"
              onClick={() => navigate(effectiveCtaHref)}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold text-brand hover:bg-soft-red transition-colors whitespace-nowrap cursor-pointer"
              data-testid="assistant-report-open-tasks"
            >
              <span>{effectiveCtaLabel}</span>
              <ArrowUpRight size={13} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
});

export default AssistantReportCard;
