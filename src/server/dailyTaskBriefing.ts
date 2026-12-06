import crypto from "crypto";
import {
  buildSummaryReportPayload,
  computeTaskProgressPercent,
  type AssistantSummaryReportPayload,
  type AssistantSummaryRow,
  type AssistantStatCell,
} from "./assistantReports";

const CIRCLE_BOT_ID = "user_circle_assistant";
const WIB_OFFSET_MS = 7 * 3600000;
const WIB_MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const WIB_DAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

const PRIORITY_WEIGHT: Record<string, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const PRIORITY_LABEL: Record<string, string> = {
  urgent: "Urgent",
  high: "High",
  medium: "Medium",
  low: "Low",
};

const STATUS_LABEL: Record<string, string> = {
  todo: "To Do",
  in_progress: "In Progress",
  doing: "In Progress",
  in_review: "In Review",
  review: "In Review",
  blocked: "Blocked",
  done: "Done",
};

export interface WibDateInfo {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  isoDate: string;
  dayIdx: number;
  label: string;
  shortLabel: string;
}

export function getWibDateInfo(now = new Date()): WibDateInfo {
  const wib = new Date(now.getTime() + WIB_OFFSET_MS);
  const year = wib.getUTCFullYear();
  const month = wib.getUTCMonth() + 1;
  const day = wib.getUTCDate();
  const hour = wib.getUTCHours();
  const minute = wib.getUTCMinutes();
  const dow = wib.getUTCDay();
  const isoDate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const dayIdx = Math.floor((now.getTime() + WIB_OFFSET_MS) / 86400000);
  const shortLabel = `${day} ${WIB_MONTHS[month - 1]} ${year}`;
  const label = `${WIB_DAYS[dow]}, ${shortLabel}`;
  return { year, month, day, hour, minute, isoDate, dayIdx, label, shortLabel };
}

function parseDateToWibDayIdx(raw?: string | null): { dayIdx: number; isDateOnly: boolean; ms: number } | null {
  if (!raw) return null;
  const str = String(raw).trim();
  if (!str) return null;
  const ymd = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymd) {
    const y = parseInt(ymd[1], 10);
    const m = parseInt(ymd[2], 10);
    const d = parseInt(ymd[3], 10);
    const utcMidnight = Date.UTC(y, m - 1, d, 0, 0, 0, 0);
    // Treat date-only YYYY-MM-DD as end of that calendar day in WIB (23:59:59 WIB)
    const wibEndMs = Date.UTC(y, m - 1, d, 23 - 7, 59, 59, 999);
    return {
      dayIdx: Math.floor(utcMidnight / 86400000),
      isDateOnly: true,
      ms: wibEndMs,
    };
  }
  const dt = new Date(str);
  if (isNaN(dt.getTime())) return null;
  return {
    dayIdx: Math.floor((dt.getTime() + WIB_OFFSET_MS) / 86400000),
    isDateOnly: false,
    ms: dt.getTime(),
  };
}

function formatDeadlineWibCompact(raw?: string | null, todayDayIdx?: number): string {
  const parsed = parseDateToWibDayIdx(raw);
  if (!parsed) return "Tanpa tenggat";
  if (parsed.isDateOnly) {
    const m = String(raw).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return String(raw);
    const label = `${parseInt(m[3], 10)} ${WIB_MONTHS[Math.max(0, parseInt(m[2], 10) - 1)]}`;
    if (typeof todayDayIdx === "number" && parsed.dayIdx === todayDayIdx) return "Hari ini";
    return label;
  }
  const wib = new Date(parsed.ms + WIB_OFFSET_MS);
  const d = wib.getUTCDate();
  const mon = WIB_MONTHS[wib.getUTCMonth()];
  const hh = String(wib.getUTCHours()).padStart(2, "0");
  const mm = String(wib.getUTCMinutes()).padStart(2, "0");
  if (typeof todayDayIdx === "number" && parsed.dayIdx === todayDayIdx) {
    return `Hari ini, ${hh}:${mm} WIB`;
  }
  return `${d} ${mon}, ${hh}:${mm} WIB`;
}

function formatLateDurationCompact(msLate: number): string {
  const mins = Math.max(1, Math.round(msLate / 60000));
  if (mins < 60) return `Lewat ${mins} mnt`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Lewat ${hrs} jam`;
  const days = Math.floor(hrs / 24);
  return `Lewat ${days} hr`;
}

function isActiveHumanUser(u: any): boolean {
  if (!u || !u.user_id) return false;
  if (u.is_bot || u.role === "assistant" || u.user_id === CIRCLE_BOT_ID) return false;
  const st = String(u.status || "active").toLowerCase();
  if (["deleted", "inactive", "suspended", "pending", "rejected"].includes(st)) return false;
  return true;
}

function isTaskAssignedToUser(t: any, uid: string): boolean {
  if (!t || !uid) return false;
  if (t.assignee_id === uid) return true;
  if (Array.isArray(t.assignee_ids) && t.assignee_ids.includes(uid)) return true;
  return false;
}

export interface DailyTaskItem {
  id: string;
  number_str: string;
  title: string;
  board_name: string;
  status: string;
  priority: string;
  progress: number;
  deadline: string | null;
  deadline_label: string;
  category: "overdue" | "due_today" | "checkpoint" | "in_progress" | "starting_today";
  badge_label: string;
  badge_tone: "danger" | "warn" | "good" | "default";
  checkpoint_title?: string;
  late_label?: string | null;
}

export interface UserDailyWorkSummary {
  wib: WibDateInfo;
  user: any;
  overdue: DailyTaskItem[];
  dueToday: DailyTaskItem[];
  checkpoints: DailyTaskItem[];
  inProgress: DailyTaskItem[];
  startingToday: DailyTaskItem[];
  allItems: DailyTaskItem[];
  totalCount: number;
  upcomingCount: number;
  hasWorkToday: boolean;
}

function sortDailyItems(items: DailyTaskItem[]): DailyTaskItem[] {
  return [...items].sort((a, b) => {
    const pw = (PRIORITY_WEIGHT[b.priority] || 0) - (PRIORITY_WEIGHT[a.priority] || 0);
    if (pw !== 0) return pw;
    const da = a.deadline ? new Date(a.deadline).getTime() : Number.MAX_SAFE_INTEGER;
    const db = b.deadline ? new Date(b.deadline).getTime() : Number.MAX_SAFE_INTEGER;
    if (Number.isFinite(da) && Number.isFinite(db) && da !== db) return da - db;
    return String(a.title || "").localeCompare(String(b.title || ""));
  });
}

export function collectUserDailyWorkItems(
  db: Record<string, any>,
  user: any,
  now = new Date()
): UserDailyWorkSummary {
  const wib = getWibDateInfo(now);
  const uid = String(user?.user_id || "");
  const boards = Array.isArray(db.boards) ? db.boards : [];
  const boardById = new Map<string, any>(boards.filter(Boolean).map((b: any) => [b.id, b]));
  const rawTasks = Array.isArray(db.tasks) ? db.tasks : [];

  const overdue: DailyTaskItem[] = [];
  const dueToday: DailyTaskItem[] = [];
  const checkpoints: DailyTaskItem[] = [];
  const inProgress: DailyTaskItem[] = [];
  const startingToday: DailyTaskItem[] = [];
  let upcomingCount = 0;

  const nowMs = now.getTime();

  for (const t of rawTasks) {
    if (!t || t.archived || t.trashed || t.sales_trashed) continue;
    const statusLower = String(t.status || "todo").trim().toLowerCase();
    if (statusLower === "done" || statusLower === "completed" || statusLower === "cancelled") continue;

    const assigned = isTaskAssignedToUser(t, uid);
    const board = boardById.get(t.board_id);
    const boardName = String(board?.name || board?.department || t.department || "Tugas");
    const numberStr = String(t.number_str || (t.number ? `TSK-${String(t.number).padStart(3, "0")}` : t.id || "TSK"));
    const priority = String(t.priority || "medium").toLowerCase();
    const progress = computeTaskProgressPercent(t);

    // 1. Check unfinished checkpoints explicitly assigned to this user (or unassigned on their own task) that are due today or overdue
    const rawCps = Array.isArray(t.checkpoints) ? t.checkpoints : [];
    for (const cp of rawCps) {
      if (!cp || cp.done || cp.completed || String(cp.status || "").toLowerCase() === "done") continue;
      const cpAssignedToUser = cp.assignee_id === uid || (!cp.assignee_id && assigned);
      if (!cpAssignedToUser) continue;
      const cpParsed = parseDateToWibDayIdx(cp.deadline);
      if (!cpParsed || cpParsed.dayIdx > wib.dayIdx) continue;
      const cpOverdue = cpParsed.isDateOnly
        ? cpParsed.dayIdx < wib.dayIdx
        : cpParsed.dayIdx < wib.dayIdx || cpParsed.ms <= nowMs;
      checkpoints.push({
        id: String(t.id),
        number_str: numberStr,
        title: String(cp.title || cp.name || t.title || "Checkpoint"),
        checkpoint_title: String(t.title || "Tanpa Judul"),
        board_name: boardName,
        status: statusLower,
        priority,
        progress,
        deadline: cp.deadline || null,
        deadline_label: formatDeadlineWibCompact(cp.deadline, wib.dayIdx),
        category: "checkpoint",
        badge_label: cpOverdue ? "Checkpoint Telat" : "Checkpoint Hari Ini",
        badge_tone: cpOverdue ? "danger" : "warn",
        late_label: cpOverdue ? formatLateDurationCompact(nowMs - cpParsed.ms) : null,
      });
    }

    if (!assigned) continue;

    // 2. Categorize task assigned to user
    const dlParsed = parseDateToWibDayIdx(t.deadline);
    const startParsed = parseDateToWibDayIdx(t.start_date);

    const isOverdue = Boolean(
      dlParsed &&
        (dlParsed.isDateOnly
          ? dlParsed.dayIdx < wib.dayIdx
          : dlParsed.dayIdx < wib.dayIdx || dlParsed.ms <= nowMs)
    );
    const isDueToday = Boolean(!isOverdue && dlParsed && dlParsed.dayIdx === wib.dayIdx);
    const isInProgress = statusLower === "in_progress" || statusLower === "doing";
    const isStartingToday = Boolean(
      !isOverdue && !isDueToday && !isInProgress && startParsed && startParsed.dayIdx === wib.dayIdx
    );

    if (isOverdue && dlParsed) {
      const lateLabel = formatLateDurationCompact(nowMs - dlParsed.ms);
      overdue.push({
        id: String(t.id),
        number_str: numberStr,
        title: String(t.title || "Tanpa Judul"),
        board_name: boardName,
        status: statusLower,
        priority,
        progress,
        deadline: t.deadline || null,
        deadline_label: formatDeadlineWibCompact(t.deadline, wib.dayIdx),
        category: "overdue",
        badge_label: lateLabel,
        badge_tone: "danger",
        late_label: lateLabel,
      });
    } else if (isDueToday) {
      dueToday.push({
        id: String(t.id),
        number_str: numberStr,
        title: String(t.title || "Tanpa Judul"),
        board_name: boardName,
        status: statusLower,
        priority,
        progress,
        deadline: t.deadline || null,
        deadline_label: formatDeadlineWibCompact(t.deadline, wib.dayIdx),
        category: "due_today",
        badge_label: "Hari Ini",
        badge_tone: "warn",
      });
    } else if (isInProgress) {
      inProgress.push({
        id: String(t.id),
        number_str: numberStr,
        title: String(t.title || "Tanpa Judul"),
        board_name: boardName,
        status: statusLower,
        priority,
        progress,
        deadline: t.deadline || null,
        deadline_label: formatDeadlineWibCompact(t.deadline, wib.dayIdx),
        category: "in_progress",
        badge_label: STATUS_LABEL[statusLower] || "In Progress",
        badge_tone: "default",
      });
    } else if (isStartingToday) {
      startingToday.push({
        id: String(t.id),
        number_str: numberStr,
        title: String(t.title || "Tanpa Judul"),
        board_name: boardName,
        status: statusLower,
        priority,
        progress,
        deadline: t.deadline || null,
        deadline_label: formatDeadlineWibCompact(t.deadline, wib.dayIdx),
        category: "starting_today",
        badge_label: "Mulai Hari Ini",
        badge_tone: "default",
      });
    } else {
      upcomingCount += 1;
    }
  }

  const sortedOverdue = sortDailyItems(overdue);
  const sortedDueToday = sortDailyItems(dueToday);
  const sortedCheckpoints = sortDailyItems(checkpoints);
  const sortedInProgress = sortDailyItems(inProgress);
  const sortedStartingToday = sortDailyItems(startingToday);

  const allItems = [
    ...sortedOverdue,
    ...sortedDueToday,
    ...sortedCheckpoints,
    ...sortedInProgress,
    ...sortedStartingToday,
  ];

  return {
    wib,
    user,
    overdue: sortedOverdue,
    dueToday: sortedDueToday,
    checkpoints: sortedCheckpoints,
    inProgress: sortedInProgress,
    startingToday: sortedStartingToday,
    allItems,
    totalCount: allItems.length,
    upcomingCount,
    hasWorkToday: allItems.length > 0,
  };
}

export function buildDailyTaskBriefingPayload(
  work: UserDailyWorkSummary,
  mode: "auto_morning" | "manual" = "manual"
): { text: string; preview: string; report: AssistantSummaryReportPayload } {
  const { wib, user, overdue, dueToday, checkpoints, inProgress, startingToday, allItems, totalCount, upcomingCount } =
    work;
  const fullName = String(user?.name || "Pengguna").trim();
  const firstName = fullName.split(/\s+/)[0] || fullName;

  if (!work.hasWorkToday) {
    const emptyTextLines = [
      `✅ **Tidak ada tugas yang perlu dikerjakan hari ini (${wib.label}).**`,
      ``,
      upcomingCount > 0
        ? `Semua jadwal hari ini aman terkendali. Anda masih memiliki **${upcomingCount} tugas aktif** untuk jadwal hari-hari mendatang.`
        : `Semua tugas Anda saat ini bersih dan terkendali. Selamat beraktivitas!`,
    ];
    const report = buildSummaryReportPayload({
      title: `Tugas Hari Ini · ${wib.shortLabel}`,
      subtitle: `${fullName} · ${wib.label}`,
      subjectUserId: user?.user_id || null,
      subjectUserName: fullName,
      progressPercent: 100,
      progressLabel: "Aman terkendali",
      progressTone: "good",
      stats: [
        { label: "Perlu Dikerjakan", value: "0", sublabel: "Hari ini", tone: "good" },
        { label: "Lewat Tenggat", value: "0", sublabel: "Overdue", tone: "good" },
        { label: "Jatuh Tempo", value: "0", sublabel: "Hari ini", tone: "good" },
        { label: "Jadwal Mendatang", value: String(upcomingCount), sublabel: "Tugas aktif lain", tone: "default" },
      ],
      metrics: [{ label: "Tidak ada tanggungan hari ini", tone: "good" }],
      rows: [],
      emptyNote:
        upcomingCount > 0
          ? `Tidak ada tugas jatuh tempo, lewat tenggat, atau sedang dikerjakan hari ini. Masih ada ${upcomingCount} tugas untuk jadwal mendatang.`
          : "Tidak ada tugas yang perlu dikerjakan hari ini. Semua jadwal aman terkendali!",
      footerNote: 'Ketik "Tugas hari ini" kapan saja untuk mengecek daftar tugas harian Anda.',
      ctaLabel: "Lihat Semua Tugas",
      ctaHref: user?.user_id ? `/tasks?assignee=${user.user_id}` : "/tasks",
    });

    return {
      text: emptyTextLines.join("\n"),
      preview: `Tidak ada tugas yang perlu dikerjakan hari ini (${wib.shortLabel}).`,
      report,
    };
  }

  const activeWorkCount = inProgress.length + startingToday.length;
  const avgProgress =
    allItems.length > 0
      ? Math.round(allItems.reduce((acc, item) => acc + (Number(item.progress) || 0), 0) / allItems.length)
      : 0;
  const progressTone: "danger" | "warn" | "brand" | "good" =
    overdue.length > 0 ? "danger" : dueToday.length > 0 || checkpoints.length > 0 ? "warn" : "brand";

  const stats: AssistantStatCell[] = [
    {
      label: "Lewat Tenggat",
      value: String(overdue.length),
      sublabel: overdue.length > 0 ? "Prioritas utama" : "Aman",
      tone: overdue.length > 0 ? "danger" : "good",
      filterKey: "overdue",
    },
    {
      label: "Jatuh Tempo",
      value: String(dueToday.length),
      sublabel: "Hari ini",
      tone: dueToday.length > 0 ? "warn" : "default",
      filterKey: "due_today",
    },
    {
      label: "Berjalan Hari Ini",
      value: String(activeWorkCount),
      sublabel: inProgress.length > 0 ? `${inProgress.length} in progress` : "Mulai hari ini",
      tone: activeWorkCount > 0 ? "strong" : "default",
      filterKey: "active_today",
    },
    {
      label: "Checkpoint",
      value: String(checkpoints.length),
      sublabel: checkpoints.length > 0 ? "Due / Telat" : "Tidak ada",
      tone: checkpoints.length > 0 ? "warn" : "default",
      filterKey: "checkpoint",
    },
  ];

  const rows: AssistantSummaryRow[] = [
    ...overdue.map((item) => ({
      id: `od_${item.id}`,
      section: "Lewat Tenggat (Prioritas)",
      code: item.number_str,
      title: item.title,
      subtitle: `${item.board_name} · ${PRIORITY_LABEL[item.priority] || item.priority} · DL ${item.deadline_label}`,
      status_label: item.badge_label,
      status_tone: "danger" as const,
      progress: item.progress,
      href: `/tasks?task=${item.id}`,
      filter_key: "overdue",
    })),
    ...dueToday.map((item) => ({
      id: `dt_${item.id}`,
      section: "Jatuh Tempo Hari Ini",
      code: item.number_str,
      title: item.title,
      subtitle: `${item.board_name} · ${PRIORITY_LABEL[item.priority] || item.priority} · ${item.deadline_label}`,
      status_label: item.badge_label,
      status_tone: "warn" as const,
      progress: item.progress,
      href: `/tasks?task=${item.id}`,
      filter_key: "due_today",
    })),
    ...checkpoints.map((item, idx) => ({
      id: `cp_${item.id}_${idx}`,
      section: "Checkpoint Hari Ini",
      code: item.number_str,
      title: item.title,
      subtitle: `${item.checkpoint_title || item.board_name} · ${item.board_name} · ${item.deadline_label}`,
      status_label: item.badge_label,
      status_tone: item.badge_tone,
      progress: item.progress,
      href: `/tasks?task=${item.id}`,
      filter_key: "checkpoint",
    })),
    ...inProgress.map((item) => ({
      id: `ip_${item.id}`,
      section: "Sedang Dikerjakan",
      code: item.number_str,
      title: item.title,
      subtitle: `${item.board_name} · ${PRIORITY_LABEL[item.priority] || item.priority} · ${item.deadline_label}`,
      status_label: item.badge_label,
      status_tone: "default" as const,
      progress: item.progress,
      href: `/tasks?task=${item.id}`,
      filter_key: "active_today",
    })),
    ...startingToday.map((item) => ({
      id: `st_${item.id}`,
      section: "Mulai Hari Ini",
      code: item.number_str,
      title: item.title,
      subtitle: `${item.board_name} · ${PRIORITY_LABEL[item.priority] || item.priority} · ${item.deadline_label}`,
      status_label: item.badge_label,
      status_tone: "default" as const,
      progress: item.progress,
      href: `/tasks?task=${item.id}`,
      filter_key: "active_today",
    })),
  ];

  const headerLine =
    mode === "auto_morning"
      ? `☀️ **Selamat pagi, ${firstName}!** Ada **${totalCount} hal** yang perlu Anda kerjakan hari ini (${wib.label}):`
      : `📋 **Tugas Hari Ini — ${fullName} (${wib.label})**\nTotal **${totalCount} item** perlu perhatian Anda hari ini:`;

  const lines: string[] = [headerLine];

  if (overdue.length > 0) {
    lines.push("", `🔴 **Lewat Tenggat (${overdue.length}):**`);
    overdue.slice(0, 8).forEach((t) => {
      lines.push(`• **${t.number_str}** — ${t.title} _(${t.board_name} · ${t.badge_label})_`);
    });
  }
  if (dueToday.length > 0) {
    lines.push("", `⏰ **Jatuh Tempo Hari Ini (${dueToday.length}):**`);
    dueToday.slice(0, 8).forEach((t) => {
      lines.push(`• **${t.number_str}** — ${t.title} _(${t.board_name} · ${t.deadline_label})_`);
    });
  }
  if (checkpoints.length > 0) {
    lines.push("", `🎯 **Checkpoint Hari Ini (${checkpoints.length}):**`);
    checkpoints.slice(0, 8).forEach((cp) => {
      lines.push(
        `• **${cp.number_str}** — ${cp.title} _(pada "${cp.checkpoint_title || cp.board_name}" · ${cp.deadline_label})_`
      );
    });
  }
  if (inProgress.length > 0) {
    lines.push("", `🔄 **Sedang Dikerjakan (${inProgress.length}):**`);
    inProgress.slice(0, 8).forEach((t) => {
      lines.push(`• **${t.number_str}** — ${t.title} _(${t.board_name} · ${t.progress}%)_`);
    });
  }
  if (startingToday.length > 0) {
    lines.push("", `📌 **Mulai Hari Ini (${startingToday.length}):**`);
    startingToday.slice(0, 8).forEach((t) => {
      lines.push(`• **${t.number_str}** — ${t.title} _(${t.board_name} · DL ${t.deadline_label})_`);
    });
  }

  lines.push(
    "",
    mode === "auto_morning"
      ? `💡 _Ketik **"Tugas hari ini"** kapan saja untuk cek ulang daftar pekerjaan Anda._`
      : `💡 _Klik kartu tugas di atas untuk langsung membuka detail pekerjaan._`
  );

  const summaryBits: string[] = [];
  if (overdue.length > 0) summaryBits.push(`${overdue.length} lewat tenggat`);
  if (dueToday.length > 0) summaryBits.push(`${dueToday.length} jatuh tempo hari ini`);
  if (checkpoints.length > 0) summaryBits.push(`${checkpoints.length} checkpoint`);
  if (activeWorkCount > 0) summaryBits.push(`${activeWorkCount} sedang/mulai berjalan`);

  const preview =
    mode === "auto_morning"
      ? `Selamat pagi ${firstName}! ${totalCount} tugas hari ini (${summaryBits.join(", ")}).`
      : `Tugas Hari Ini: ${totalCount} item (${summaryBits.join(", ")}).`;

  const report = buildSummaryReportPayload({
    title: `Tugas Hari Ini · ${wib.shortLabel}`,
    subtitle:
      mode === "auto_morning"
        ? `Briefing Otomatis 09:00 WIB · ${fullName}`
        : `${fullName} · ${wib.label}`,
    subjectUserId: user?.user_id || null,
    subjectUserName: fullName,
    progressPercent: avgProgress,
    progressLabel: "Rata-rata progres",
    progressTone,
    stats,
    metrics: [
      { label: `${totalCount} item hari ini`, tone: "strong" },
      ...(overdue.length > 0 ? [{ label: `${overdue.length} lewat tenggat`, tone: "danger" as const }] : []),
      ...(dueToday.length > 0 ? [{ label: `${dueToday.length} jatuh tempo`, tone: "warn" as const }] : []),
    ],
    rows,
    executiveSummary:
      overdue.length > 0
        ? `Fokus utama hari ini: selesaikan ${overdue.length} tugas lewat tenggat terlebih dahulu, diikuti ${dueToday.length} tugas jatuh tempo hari ini.`
        : dueToday.length > 0
        ? `Prioritaskan ${dueToday.length} tugas yang jatuh tempo hari ini agar seluruh tenggat terpenuhi tepat waktu.`
        : `Tidak ada tenggat kritis yang terlewat. Lanjutkan ${activeWorkCount + checkpoints.length} item aktif Anda hari ini.`,
    footerNote:
      mode === "auto_morning"
        ? 'Pengingat otomatis pukul 09:00 WIB · Ketik "Tugas hari ini" untuk cek manual kapan saja'
        : 'Klik tugas untuk membuka detail · Pengingat otomatis aktif setiap jam 09:00 WIB',
    ctaLabel: "Buka Tugas Saya",
    ctaHref: user?.user_id ? `/tasks?assignee=${user.user_id}` : "/tasks",
    maxRows: 30,
  });

  return { text: lines.join("\n"), preview, report };
}

/**
 * Detects manual user queries asking for their own tasks today, e.g.:
 * "Tugas hari ini", "tugas saya hari ini", "apa yang perlu dikerjakan hari ini", "/tugas-hari-ini", "/today"
 * Avoids hijacking queries explicitly asking about another division, team, or colleague.
 */
export function isManualDailyTasksQuery(rawQuestion: string, db?: Record<string, any>, senderUserId?: string): boolean {
  const clean = String(rawQuestion || "")
    .trim()
    .toLowerCase()
    .replace(/[?!.,]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return false;

  // Explicit slash commands
  if (/^\/(tugas-hari-ini|tugashariini|today|my-today|daily-tasks)$/.test(clean)) {
    return true;
  }

  // Exact common phrases
  if (
    /^(?:cek |lihat |tampilkan |daftar |list )?(?:tugas|task|kerjaan|pekerjaan)(?: saya| ku| aku| gue| gw)? hari ini$/.test(
      clean
    ) ||
    /^(?:tugasku|kerjaanku|pekerjaanku) hari ini$/.test(clean) ||
    /^(?:apa|ada|apa aja|apa saja)(?: sih)?(?: tugas| kerjaan| pekerjaan)?(?: saya| ku| aku| gue| gw)?(?: yang)?(?: perlu| harus| wajib)? (?:dikerjakan|kerjakan|kerjain|diselesaikan) hari ini$/.test(
      clean
    ) ||
    /^(?:yang )?(?:perlu|harus|wajib) (?:saya |ku |aku |gue |gw )?(?:dikerjakan|kerjakan|kerjain|diselesaikan) hari ini$/.test(
      clean
    ) ||
    /^(?:ada )?(?:tugas|kerjaan|pekerjaan) apa(?: aja| saja)?(?: ya)? hari ini$/.test(clean) ||
    /^(?:my tasks today|tasks today|today'?s? tasks|what do i need to do today)$/.test(clean)
  ) {
    // Guard: don't hijack if user explicitly asks about another division/team or workspace-wide
    if (/\b(divisi|tim|team|semua orang|semua karyawan|workspace|perusahaan|board|seluruh)\b/.test(clean)) {
      return false;
    }
    // Guard: if another colleague's name is mentioned, let team/person analytics answer
    if (db && Array.isArray(db.users) && senderUserId) {
      const otherMentioned = db.users.some((u: any) => {
        if (!isActiveHumanUser(u) || u.user_id === senderUserId) return false;
        const n = String(u.name || "").trim().toLowerCase();
        if (!n || n.length < 3) return false;
        return clean.includes(n);
      });
      if (otherMentioned) return false;
    }
    return true;
  }

  return false;
}

function sendDailyBriefingDmToUser(
  deps: {
    db: Record<string, any>;
    broadcast: (data: any) => void;
    createNotification?: (params: any) => any;
  },
  user: any,
  work: UserDailyWorkSummary,
  now: Date
) {
  const { db, broadcast, createNotification } = deps;
  const uid = String(user?.user_id || "");
  if (!uid) return;
  if (!Array.isArray(db.conversations)) db.conversations = [];
  if (!Array.isArray(db.messages)) db.messages = [];

  let conv = db.conversations.find(
    (c: any) =>
      c &&
      c.type === "dm" &&
      Array.isArray(c.member_ids) &&
      c.member_ids.includes(CIRCLE_BOT_ID) &&
      c.member_ids.includes(uid)
  );
  const nowIso = now.toISOString();
  const payload = buildDailyTaskBriefingPayload(work, "auto_morning");

  if (!conv) {
    conv = {
      id: `conv_circle_${uid}`,
      type: "dm",
      name: db.workspace?.assistant_name || "Asli",
      admin_ids: [],
      members: [CIRCLE_BOT_ID, uid],
      member_ids: [CIRCLE_BOT_ID, uid],
      unread: 0,
      last_message_preview: payload.preview,
      last_message_at: nowIso,
    };
    db.conversations.unshift(conv);
  }

  const msg = {
    id: `msg_daily_brief_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
    conversation_id: conv.id,
    sender_id: CIRCLE_BOT_ID,
    user_id: CIRCLE_BOT_ID,
    text: payload.text,
    type: "assistant_report",
    assistant_report: payload.report,
    meta: {
      kind: "daily_morning_task_briefing",
      date_wib: work.wib.isoDate,
      item_count: work.totalCount,
    },
    created_at: nowIso,
  };

  db.messages.push(msg);
  conv.last_message_preview = payload.preview;
  conv.last_message_at = nowIso;

  broadcast({
    type: "message:new",
    data: {
      ...msg,
      member_ids: [CIRCLE_BOT_ID, uid],
      conversation_type: "dm",
    },
  });
  broadcast({ type: "conversations:changed" });

  if (typeof createNotification === "function") {
    try {
      const botUser = (Array.isArray(db.users) ? db.users : []).find((u: any) => u?.user_id === CIRCLE_BOT_ID);
      createNotification({
        user_id: uid,
        title: `Tugas Hari Ini (${work.totalCount} item)`,
        body: payload.preview,
        type: "daily_task_briefing",
        category: "dm",
        actor_id: CIRCLE_BOT_ID,
        sender: botUser
          ? {
              user_id: botUser.user_id,
              name: botUser.name || db.workspace?.assistant_name || "Asli",
              avatar: botUser.avatar || botUser.picture || null,
            }
          : { user_id: CIRCLE_BOT_ID, name: db.workspace?.assistant_name || "Asli" },
        conversation_id: conv.id,
        link: `/messages/${conv.id}`,
      });
    } catch {}
  }
}

/**
 * Evaluates and sends the automatic 09:00 WIB daily task briefing DM from Asli Assistant.
 * - Runs once per day at 09:00 WIB (with a 09:00–09:15 WIB catch-up window if server restarted).
 * - Only sends a DM to users who actually have tasks/checkpoints to work on that day.
 * - Skips silently (no DM, no notification) when a user has nothing due/active today.
 */
export function evaluateDailyMorningTaskBriefings(
  deps: {
    db: Record<string, any>;
    broadcast: (data: any) => void;
    createNotification?: (params: any) => any;
    saveDbToFile: (immediate?: boolean) => void;
  },
  opts: { now?: Date; force?: boolean; targetUserId?: string } = {}
): {
  date: string;
  sentCount: number;
  skippedEmptyCount: number;
  alreadySentCount: number;
  sentUserIds: string[];
} {
  const now = opts.now || new Date();
  const wib = getWibDateInfo(now);
  const { db, saveDbToFile } = deps;

  if (!db || typeof db !== "object") {
    return { date: wib.isoDate, sentCount: 0, skippedEmptyCount: 0, alreadySentCount: 0, sentUserIds: [] };
  }
  if (!db.workspace || typeof db.workspace !== "object") {
    db.workspace = {};
  }

  // Respect 09:00 WIB schedule window (09:00..09:15 WIB catch-up) unless forced
  if (!opts.force) {
    if (wib.hour !== 9 || wib.minute < 0 || wib.minute > 15) {
      return { date: wib.isoDate, sentCount: 0, skippedEmptyCount: 0, alreadySentCount: 0, sentUserIds: [] };
    }
    if (db.workspace.daily_task_briefing_completed_date === wib.isoDate && !opts.targetUserId) {
      return { date: wib.isoDate, sentCount: 0, skippedEmptyCount: 0, alreadySentCount: 0, sentUserIds: [] };
    }
  }

  if (!db.workspace.daily_task_briefing_log || typeof db.workspace.daily_task_briefing_log !== "object") {
    db.workspace.daily_task_briefing_log = {};
  }
  const logMap: Record<string, Record<string, string>> = db.workspace.daily_task_briefing_log;

  // Prune old log dates (keep latest 7 days)
  const dateKeys = Object.keys(logMap).sort();
  if (dateKeys.length > 7) {
    for (const oldKey of dateKeys.slice(0, dateKeys.length - 7)) {
      delete logMap[oldKey];
    }
  }

  if (!logMap[wib.isoDate] || typeof logMap[wib.isoDate] !== "object") {
    logMap[wib.isoDate] = {};
  }
  const todayLog = logMap[wib.isoDate];

  const users = (Array.isArray(db.users) ? db.users : []).filter((u: any) => {
    if (!isActiveHumanUser(u)) return false;
    if (opts.targetUserId && u.user_id !== opts.targetUserId) return false;
    return true;
  });

  let sentCount = 0;
  let skippedEmptyCount = 0;
  let alreadySentCount = 0;
  const sentUserIds: string[] = [];
  let mutated = false;

  for (const user of users) {
    const uid = String(user.user_id);
    if (!opts.force && todayLog[uid]) {
      alreadySentCount += 1;
      continue;
    }

    const work = collectUserDailyWorkItems(db, user, now);
    if (!work.hasWorkToday) {
      if (todayLog[uid] !== "empty") {
        todayLog[uid] = "empty";
        mutated = true;
      }
      skippedEmptyCount += 1;
      continue;
    }

    sendDailyBriefingDmToUser(deps, user, work, now);
    todayLog[uid] = now.toISOString();
    sentCount += 1;
    sentUserIds.push(uid);
    mutated = true;
  }

  if (!opts.targetUserId && db.workspace.daily_task_briefing_completed_date !== wib.isoDate) {
    db.workspace.daily_task_briefing_completed_date = wib.isoDate;
    mutated = true;
  }

  if (mutated) {
    saveDbToFile(true);
  }

  return {
    date: wib.isoDate,
    sentCount,
    skippedEmptyCount,
    alreadySentCount,
    sentUserIds,
  };
}
