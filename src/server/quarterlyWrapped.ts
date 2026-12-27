import type { Express, Request, Response } from "express";
import { isSalesDealTrashed } from "./salesPipeline";

export interface QuarterlyWrappedDeps {
  db: Record<string, any>;
  getReqUser: (req: Request) => any;
  saveDbToFile: (immediate?: boolean) => void;
  getWrappedBannerUrl?: () => string;
}

const QUARTER_RE = /^(\d{4})-Q([1-4])$/;
const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;
const MIN_QUARTER_YEAR = 2026;
const MIN_QUARTER_NUM = 4;
const MAX_AVAILABLE_QUARTERS = 3;

function quarterOrdinal(year: number, q: number): number {
  return year * 4 + q;
}
const MIN_QUARTER_ORDINAL = quarterOrdinal(MIN_QUARTER_YEAR, MIN_QUARTER_NUM);

const MONTH_SHORT_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

function getJakartaParts(date: Date) {
  const shifted = new Date(date.getTime() + JAKARTA_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1, // 1..12
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
  };
}

function getQuarterFromMonth(month: number): number {
  return Math.floor((month - 1) / 3) + 1;
}

function formatQuarterKey(year: number, q: number): string {
  return `${year}-Q${q}`;
}

function getPreviousQuarter(year: number, q: number): { year: number; q: number; key: string } {
  if (q <= 1) return { year: year - 1, q: 4, key: formatQuarterKey(year - 1, 4) };
  return { year, q: q - 1, key: formatQuarterKey(year, q - 1) };
}

function getNextQuarter(year: number, q: number): { year: number; q: number; key: string; label: string } {
  const ny = q >= 4 ? year + 1 : year;
  const nq = q >= 4 ? 1 : q + 1;
  return { year: ny, q: nq, key: formatQuarterKey(ny, nq), label: `Q${nq} ${ny}` };
}

function getQuarterRangeMs(year: number, q: number): { startMs: number; endMs: number; rangeLabel: string; label: string } {
  const startMonth = (q - 1) * 3; // 0-indexed: 0, 3, 6, 9
  const endMonth = startMonth + 2; // 2, 5, 8, 11
  // Midnight WIB = UTC - 7 hours
  const startMs = Date.UTC(year, startMonth, 1, 0, 0, 0, 0) - JAKARTA_OFFSET_MS;
  const endMs = Date.UTC(year, startMonth + 3, 1, 0, 0, 0, 0) - JAKARTA_OFFSET_MS - 1;
  return {
    startMs,
    endMs,
    rangeLabel: `${MONTH_SHORT_ID[startMonth]} – ${MONTH_SHORT_ID[endMonth]} ${year}`,
    label: `Q${q} ${year}`,
  };
}

function parseTimestampMs(raw: any): number | null {
  if (!raw) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  const s = String(raw).trim();
  if (!s) return null;
  // Handle YYYY-MM-DD as noon WIB to avoid timezone drift
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d, 5, 0, 0, 0);
  }
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? ms : null;
}

function getIsoWeekKeyJakarta(ms: number): string {
  const shifted = new Date(ms + JAKARTA_OFFSET_MS);
  const d = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

const WEEKDAY_SHORT_ID = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const WEEKDAY_FULL_ID = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];

function getJakartaYmd(ms: number): string {
  const shifted = new Date(ms + JAKARTA_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getJakartaWeekdayIdx(ms: number): number {
  const shifted = new Date(ms + JAKARTA_OFFSET_MS);
  // getUTCDay(): 0=Sun..6=Sat -> map to 0=Mon..6=Sun
  return (shifted.getUTCDay() + 6) % 7;
}

function formatYmdShortId(ymd: string): string {
  const parts = ymd.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return ymd;
  const [y, m, d] = parts;
  return `${d} ${MONTH_SHORT_ID[Math.max(0, Math.min(11, m - 1))]} ${y}`;
}

function formatDurationId(hoursRaw: number): string {
  const hours = Math.max(0, Number(hoursRaw) || 0);
  if (hours < 1) {
    const mins = Math.max(1, Math.round(hours * 60));
    return `${mins} menit`;
  }
  if (hours < 24) {
    const rounded = Math.round(hours * 10) / 10;
    const str = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(".", ",");
    return `${str} jam`;
  }
  const days = Math.floor(hours / 24);
  const remHours = Math.round(hours - days * 24);
  if (remHours <= 0 || days >= 30) {
    return `${days} hari`;
  }
  return `${days} hari ${remHours} jam`;
}

function formatHoursDecimalId(hoursRaw: number): string {
  const h = Math.max(0, Math.round((Number(hoursRaw) || 0) * 10) / 10);
  return Number.isInteger(h) ? String(h) : h.toFixed(1).replace(".", ",");
}

function computeLongestStreak(ymdSet: Set<string>): { days: number; range_label: string } {
  const sorted = Array.from(ymdSet)
    .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s))
    .sort();
  if (sorted.length === 0) return { days: 0, range_label: "" };

  const toDayNum = (ymd: string) => {
    const [y, m, d] = ymd.split("-").map(Number);
    return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  };

  let bestLen = 1;
  let bestStart = sorted[0];
  let bestEnd = sorted[0];

  let curLen = 1;
  let curStart = sorted[0];
  let prevNum = toDayNum(sorted[0]);

  for (let i = 1; i < sorted.length; i++) {
    const num = toDayNum(sorted[i]);
    if (num === prevNum + 1) {
      curLen += 1;
      if (curLen > bestLen) {
        bestLen = curLen;
        bestStart = curStart;
        bestEnd = sorted[i];
      }
    } else if (num > prevNum + 1) {
      curLen = 1;
      curStart = sorted[i];
    }
    prevNum = num;
  }

  const rangeLabel =
    bestStart === bestEnd
      ? formatYmdShortId(bestStart)
      : `${formatYmdShortId(bestStart)} – ${formatYmdShortId(bestEnd)}`;

  return { days: bestLen, range_label: rangeLabel };
}

function estimateUsageFromTimestamps(timestamps: number[]): {
  opens: number;
  activeSeconds: number;
  hourlySeconds: number[];
  weekdaySeconds: number[];
  activeDays: Set<string>;
} {
  const hourlySeconds = new Array(24).fill(0);
  const weekdaySeconds = new Array(7).fill(0);
  const activeDays = new Set<string>();
  if (!timestamps.length) {
    return { opens: 0, activeSeconds: 0, hourlySeconds, weekdaySeconds, activeDays };
  }

  const sorted = [...timestamps].sort((a, b) => a - b);
  const SESSION_GAP_MS = 30 * 60 * 1000; // 30 minutes separates distinct app visits
  let opens = 0;
  let activeSeconds = 0;

  let sessionStart = sorted[0];
  let sessionLast = sorted[0];
  let sessionEvents = 1;

  const flushSession = (start: number, end: number, events: number) => {
    opens += 1;
    const spanSec = Math.max(0, Math.round((end - start) / 1000));
    // Base 12 min per real interaction session + span/event bonus, capped at 2.5h per session
    const estSec = Math.min(9000, Math.max(720, spanSec + Math.min(events * 180, 1800)));
    activeSeconds += estSec;
    const midMs = Math.round((start + end) / 2);
    const { hour } = getJakartaParts(new Date(midMs));
    hourlySeconds[hour] += estSec;
    weekdaySeconds[getJakartaWeekdayIdx(midMs)] += estSec;
    activeDays.add(getJakartaYmd(start));
    activeDays.add(getJakartaYmd(end));
  };

  for (let i = 1; i < sorted.length; i++) {
    const ts = sorted[i];
    activeDays.add(getJakartaYmd(ts));
    if (ts - sessionLast <= SESSION_GAP_MS) {
      sessionLast = ts;
      sessionEvents += 1;
    } else {
      flushSession(sessionStart, sessionLast, sessionEvents);
      sessionStart = ts;
      sessionLast = ts;
      sessionEvents = 1;
    }
  }
  flushSession(sessionStart, sessionLast, sessionEvents);

  return { opens, activeSeconds, hourlySeconds, weekdaySeconds, activeDays };
}

type UsageSourceKind = "tracked" | "blended" | "estimated";

/**
 * Combines real-time tracked pings with historical event-based estimates across
 * distinct WIB calendar days so turning on real-time tracking mid-quarter NEVER
 * wipes out a user's earlier historical activity in the same quarter, and never
 * double-counts days already covered by real-time pings.
 */
function mergeTrackedAndHistoricalUsage(
  trackedRaw: any,
  timestamps: number[]
): {
  opens: number;
  activeSeconds: number;
  hourlyWeights: number[];
  weekdayWeights: number[];
  activeDays: Set<string>;
  source: UsageSourceKind;
} {
  const hourlyWeights = new Array(24).fill(0);
  const weekdayWeights = new Array(7).fill(0);
  const activeDays = new Set<string>();

  const hasTracked = Boolean(
    trackedRaw && (Number(trackedRaw.opens || 0) > 0 || Number(trackedRaw.active_seconds || 0) > 0)
  );

  if (!hasTracked) {
    const est = estimateUsageFromTimestamps(timestamps);
    for (const d of est.activeDays) activeDays.add(d);
    for (let h = 0; h < 24; h++) hourlyWeights[h] += Math.round(est.hourlySeconds[h] / 60);
    for (let w = 0; w < 7; w++) weekdayWeights[w] += Math.round(est.weekdaySeconds[w] / 60);
    return {
      opens: est.opens,
      activeSeconds: est.activeSeconds,
      hourlyWeights,
      weekdayWeights,
      activeDays,
      source: "estimated",
    };
  }

  const trackedOpens = Math.max(1, Number(trackedRaw.opens || 0));
  const trackedSeconds = Math.max(0, Number(trackedRaw.active_seconds || 0));
  const trackedDaysSet = new Set<string>();

  if (Array.isArray(trackedRaw.active_days)) {
    for (const d of trackedRaw.active_days) {
      if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
        trackedDaysSet.add(d);
        activeDays.add(d);
      }
    }
  }
  if (trackedDaysSet.size === 0 && trackedRaw.last_ping_at) {
    const lastMs = parseTimestampMs(trackedRaw.last_ping_at);
    if (lastMs !== null) {
      const ymd = getJakartaYmd(lastMs);
      trackedDaysSet.add(ymd);
      activeDays.add(ymd);
    }
  }

  // Partition historical events into days NOT covered by tracker vs days covered by tracker
  const untrackedTimestamps: number[] = [];
  const trackedDayTimestamps: number[] = [];
  for (const ts of timestamps) {
    const ymd = getJakartaYmd(ts);
    activeDays.add(ymd);
    if (trackedDaysSet.has(ymd)) {
      trackedDayTimestamps.push(ts);
    } else {
      untrackedTimestamps.push(ts);
    }
  }

  const estUntracked = estimateUsageFromTimestamps(untrackedTimestamps);
  const estOnTrackedDays = estimateUsageFromTimestamps(trackedDayTimestamps);

  // On tracked days, take max(real-time tracked, event estimate) so partial first-day pings don't undercount
  const opensOnTrackedDays = Math.max(trackedOpens, estOnTrackedDays.opens);
  const secsOnTrackedDays = Math.max(trackedSeconds, estOnTrackedDays.activeSeconds);

  const totalOpens = estUntracked.opens + opensOnTrackedDays;
  const totalSeconds = estUntracked.activeSeconds + secsOnTrackedDays;

  if (Array.isArray(trackedRaw.hourly_buckets) && trackedRaw.hourly_buckets.length === 24) {
    for (let h = 0; h < 24; h++) {
      hourlyWeights[h] += Math.round((Number(trackedRaw.hourly_buckets[h]) || 0) / 60);
    }
  }
  if (Array.isArray(trackedRaw.weekday_buckets) && trackedRaw.weekday_buckets.length === 7) {
    for (let w = 0; w < 7; w++) {
      weekdayWeights[w] += Math.round((Number(trackedRaw.weekday_buckets[w]) || 0) / 60);
    }
  }
  for (let h = 0; h < 24; h++) {
    hourlyWeights[h] += Math.round(estUntracked.hourlySeconds[h] / 60);
  }
  for (let w = 0; w < 7; w++) {
    weekdayWeights[w] += Math.round(estUntracked.weekdaySeconds[w] / 60);
  }

  const source: UsageSourceKind =
    estUntracked.opens > 0 || estOnTrackedDays.activeSeconds > trackedSeconds ? "blended" : "tracked";

  return {
    opens: totalOpens,
    activeSeconds: totalSeconds,
    hourlyWeights,
    weekdayWeights,
    activeDays,
    source,
  };
}

function normalizeDivisionName(raw: any, fallbackName = "Aslispace"): string {
  const s = String(raw || "").trim();
  if (!s || s.toLowerCase() === "umum") return fallbackName;
  return s;
}

function detectDivisionFamily(name: string): "sales" | "marketing" | "hr" | "creative" | "tech" | "general" {
  const s = String(name || "").toLowerCase();
  if (/\b(sales|commercial|bizdev|business dev|bd|account|partnership|revenue|penjualan)\b/i.test(s)) {
    return "sales";
  }
  if (/\b(marketing|marcomm|social|content|growth|brand|pr|digital|campaign)\b/i.test(s)) {
    return "marketing";
  }
  if (/\b(hr|hrd|hrga|human resource|people|talent|hc|ga|general affair)\b/i.test(s)) {
    return "hr";
  }
  if (/\b(creative|kreatif|design|desain|video|studio|media|production|produksi|art|ui|ux)\b/i.test(s)) {
    return "creative";
  }
  if (/\b(tech|engineering|dev|developer|product|produk|it|software|qa|data|project|pm|ops|operation)\b/i.test(s)) {
    return "tech";
  }
  return "general";
}

function isActiveHumanUser(u: any): boolean {
  if (!u || !u.user_id) return false;
  if (u.is_bot || u.role === "assistant" || u.user_id === "user_circle_assistant") return false;
  if (
    u.status === "deleted" ||
    u.status === "inactive" ||
    u.status === "rejected" ||
    u.status === "pending"
  ) {
    return false;
  }
  return true;
}

function isTaskCompleted(t: any): boolean {
  const st = String(t?.status || "").toLowerCase();
  return st === "done" || st === "completed" || st === "selesai" || Boolean(t?.completed_at);
}

function getTaskActivityMs(t: any): number | null {
  return (
    parseTimestampMs(t?.completed_at) ??
    parseTimestampMs(t?.updated_at) ??
    parseTimestampMs(t?.created_at)
  );
}

function getTaskAssigneeIds(t: any): string[] {
  const out = new Set<string>();
  if (Array.isArray(t?.assignee_ids)) {
    for (const id of t.assignee_ids) {
      if (id) out.add(String(id));
    }
  }
  if (t?.assignee_id) out.add(String(t.assignee_id));
  return Array.from(out);
}

function getTaskRequestorIds(t: any): string[] {
  const out = new Set<string>();
  if (Array.isArray(t?.requestor_ids)) {
    for (const id of t.requestor_ids) {
      if (id) out.add(String(id));
    }
  }
  if (t?.requestor_id) out.add(String(t.requestor_id));
  else if (t?.created_by) out.add(String(t.created_by));
  return Array.from(out);
}

function slimUser(u: any) {
  const resolvedAvatar = u?.avatar_url || u?.avatar || u?.picture || null;
  return {
    user_id: String(u.user_id),
    name: String(u.name || "Anggota"),
    avatar: resolvedAvatar,
    avatar_url: resolvedAvatar,
    job_title: String(u.job_title || u.role || "Anggota Tim"),
    department: normalizeDivisionName(u.department || u.division),
  };
}

function pctDelta(current: number, previous: number): number | null {
  if (previous <= 0) {
    return current > 0 ? 100 : 0;
  }
  return Math.round(((current - previous) / previous) * 100);
}

function formatRupiahCompact(val: number): string {
  const n = Number(val || 0);
  if (!Number.isFinite(n) || n <= 0) return "Rp 0";
  if (n >= 1_000_000_000) return `Rp ${(n / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000_000) return `Rp ${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}Jt`;
  if (n >= 1_000) return `Rp ${Math.round(n / 1_000)}Rb`;
  return `Rp ${Math.round(n)}`;
}

interface MemberQuarterStats {
  user: any;
  tasksCompleted: number;
  tasksTouched: number;
  onTimeCount: number;
  withDeadlineCount: number;
  onTimeRate: number;
  urgentCompleted: number;
  checkpointsDone: number;
  clutchCount: number; // on-time within 6h of deadline
  earlyLeadHoursTotal: number;
  earlyLeadSamples: number;
  avgEarlyHours: number;
  uniqueItemTypes: Set<string>;
  uniqueBrands: Map<string, number>; // brandName -> count
  uniqueBoards: Set<string>;
  uniqueRequestors: Set<string>;
  activeWeeks: Set<string>;
  commentsWritten: number;
  reactionsGiven: number;
  messagesSent: number;
  earlyBirdCount: number; // 05:00 - 09:00 WIB
  nightOwlCount: number; // 20:00 - 03:00 WIB
  salesDealsWon: number;
  salesFollowups: number;
  appOpens: number;
  activeSeconds: number;
  usageSource: UsageSourceKind;
  activityTimestamps: number[];
  totalPoints: number;
  scoreBreakdown: Array<{ label: string; value: string; points: number }>;
}

function createEmptyMemberStats(u: any): MemberQuarterStats {
  return {
    user: u,
    tasksCompleted: 0,
    tasksTouched: 0,
    onTimeCount: 0,
    withDeadlineCount: 0,
    onTimeRate: 0,
    urgentCompleted: 0,
    checkpointsDone: 0,
    clutchCount: 0,
    earlyLeadHoursTotal: 0,
    earlyLeadSamples: 0,
    avgEarlyHours: 0,
    uniqueItemTypes: new Set<string>(),
    uniqueBrands: new Map<string, number>(),
    uniqueBoards: new Set<string>(),
    uniqueRequestors: new Set<string>(),
    activeWeeks: new Set<string>(),
    commentsWritten: 0,
    reactionsGiven: 0,
    messagesSent: 0,
    earlyBirdCount: 0,
    nightOwlCount: 0,
    salesDealsWon: 0,
    salesFollowups: 0,
    appOpens: 0,
    activeSeconds: 0,
    usageSource: "estimated",
    activityTimestamps: [],
    totalPoints: 0,
    scoreBreakdown: [],
  };
}

function collectQuarterMetricsForDivision(
  db: Record<string, any>,
  divisionMembers: any[],
  startMs: number,
  endMs: number,
  labelMap: Map<string, string>,
  boardMap: Map<string, any>,
  quarterKey?: string
) {
  const memberIds = new Set(divisionMembers.map((u) => String(u.user_id)));
  const statsMap = new Map<string, MemberQuarterStats>();
  for (const u of divisionMembers) {
    statsMap.set(String(u.user_id), createEmptyMemberStats(u));
  }

  const recordTimeBucket = (st: MemberQuarterStats, ms: number) => {
    st.activeWeeks.add(getIsoWeekKeyJakarta(ms));
    st.activityTimestamps.push(ms);
    const { hour } = getJakartaParts(new Date(ms));
    if (hour >= 5 && hour < 9) st.earlyBirdCount += 1;
    if (hour >= 20 || hour < 3) st.nightOwlCount += 1;
  };

  // Track division-wide aggregates & collaboration graph
  const tasks = Array.isArray(db.tasks) ? db.tasks : [];
  const divisionTasksCompleted: any[] = [];
  const divisionTasksTouched: any[] = [];
  const projectCounts = new Map<string, number>();
  const brandCounts = new Map<string, number>();
  const itemTypeCounts = new Map<string, number>();
  const pairSharedTasks = new Map<string, { count: number; titles: string[] }>();

  const addPairTask = (a: string, b: string, title: string) => {
    if (a === b || !memberIds.has(a) || !memberIds.has(b)) return;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    const entry = pairSharedTasks.get(key) || { count: 0, titles: [] };
    entry.count += 1;
    if (title && entry.titles.length < 3 && !entry.titles.includes(title)) {
      entry.titles.push(title);
    }
    pairSharedTasks.set(key, entry);
  };

  for (const t of tasks) {
    if (!t || t.deleted || t.trashed || t.sales_trashed) continue;
    const actMs = getTaskActivityMs(t);
    const createdMs = parseTimestampMs(t.created_at);
    const inQuarter =
      (actMs !== null && actMs >= startMs && actMs <= endMs) ||
      (createdMs !== null && createdMs >= startMs && createdMs <= endMs);

    // Also count comments & checkpoints inside the quarter even if task was created earlier
    const assignees = getTaskAssigneeIds(t);
    const requestors = getTaskRequestorIds(t);
    const cps = Array.isArray(t.checkpoints) ? t.checkpoints : [];
    const comments = Array.isArray(t.comments) ? t.comments : [];

    const board = t.board_id ? boardMap.get(String(t.board_id)) : null;
    const boardLabel = String(board?.name || board?.department || t.department || "").trim();
    const itemType = String(t.item_type || "").trim();
    const taskBrands: string[] = (Array.isArray(t.label_ids) ? t.label_ids : [])
      .map((lid: any) => labelMap.get(String(lid)) || "")
      .filter(Boolean);

    // Track task participants inside this division for collaboration graph
    const taskDivParticipants = new Set<string>();
    for (const uid of assignees) {
      if (memberIds.has(uid)) taskDivParticipants.add(uid);
    }
    for (const uid of requestors) {
      if (memberIds.has(uid)) taskDivParticipants.add(uid);
    }

    // Checkpoints completed within quarter
    for (const cp of cps) {
      if (!cp) continue;
      const cpDone =
        String(cp.status || "").toLowerCase() === "done" ||
        String(cp.status || "").toLowerCase() === "completed" ||
        Boolean(cp.completed_at);
      const cpMs = parseTimestampMs(cp.completed_at) ?? actMs;
      if (cpDone && cpMs !== null && cpMs >= startMs && cpMs <= endMs) {
        const cpUid = cp.assignee_id ? String(cp.assignee_id) : "";
        if (cpUid && statsMap.has(cpUid)) {
          const st = statsMap.get(cpUid)!;
          st.checkpointsDone += 1;
          recordTimeBucket(st, cpMs);
          if (boardLabel) st.uniqueBoards.add(boardLabel);
          if (itemType) st.uniqueItemTypes.add(itemType);
          for (const b of taskBrands) {
            st.uniqueBrands.set(b, (st.uniqueBrands.get(b) || 0) + 1);
          }
          taskDivParticipants.add(cpUid);
        }
      }
    }

    // Comments written within quarter
    for (const c of comments) {
      if (!c || !c.user_id) continue;
      const cMs = parseTimestampMs(c.created_at);
      if (cMs !== null && cMs >= startMs && cMs <= endMs) {
        const cuid = String(c.user_id);
        if (statsMap.has(cuid)) {
          const st = statsMap.get(cuid)!;
          st.commentsWritten += 1;
          recordTimeBucket(st, cMs);
          taskDivParticipants.add(cuid);
        }
      }
    }

    if (!inQuarter) continue;

    // Does this task belong to our division?
    const divAssignees = assignees.filter((uid) => memberIds.has(uid));
    const taskTouchesDivision = divAssignees.length > 0 || taskDivParticipants.size > 0;
    if (!taskTouchesDivision) continue;

    // Pairwise shared tasks
    const partArr = Array.from(taskDivParticipants);
    for (let i = 0; i < partArr.length; i++) {
      for (let j = i + 1; j < partArr.length; j++) {
        addPairTask(partArr[i], partArr[j], String(t.title || ""));
      }
    }

    divisionTasksTouched.push(t);
    const done = isTaskCompleted(t);
    const completedMs = parseTimestampMs(t.completed_at) ?? actMs;
    const completedInQuarter = done && completedMs !== null && completedMs >= startMs && completedMs <= endMs;

    if (completedInQuarter) {
      divisionTasksCompleted.push(t);
      if (boardLabel) projectCounts.set(boardLabel, (projectCounts.get(boardLabel) || 0) + 1);
      if (itemType) itemTypeCounts.set(itemType, (itemTypeCounts.get(itemType) || 0) + 1);
      for (const b of taskBrands) {
        brandCounts.set(b, (brandCounts.get(b) || 0) + 1);
      }
    }

    const deadlineMs = parseTimestampMs(t.deadline);
    const isUrgent = ["urgent", "high"].includes(String(t.priority || "").toLowerCase());

    for (const uid of divAssignees) {
      const st = statsMap.get(uid);
      if (!st) continue;
      st.tasksTouched += 1;
      if (actMs !== null) recordTimeBucket(st, actMs);
      if (boardLabel) st.uniqueBoards.add(boardLabel);
      if (itemType) st.uniqueItemTypes.add(itemType);
      for (const b of taskBrands) {
        st.uniqueBrands.set(b, (st.uniqueBrands.get(b) || 0) + 1);
      }
      for (const rid of requestors) {
        if (rid && rid !== uid) st.uniqueRequestors.add(rid);
      }

      if (completedInQuarter && completedMs !== null) {
        st.tasksCompleted += 1;
        if (isUrgent) st.urgentCompleted += 1;
        if (deadlineMs !== null) {
          st.withDeadlineCount += 1;
          if (completedMs <= deadlineMs) {
            st.onTimeCount += 1;
            const leadHours = Math.max(0, (deadlineMs - completedMs) / 3600000);
            st.earlyLeadHoursTotal += Math.min(leadHours, 24 * 30); // cap extreme outliers at 30d
            st.earlyLeadSamples += 1;
            if (leadHours <= 6) {
              st.clutchCount += 1;
            }
          }
        }
      }
    }
  }

  // Messages & Reactions within quarter (for Collaboration Duo, Hype Builder, Early Bird/Night Owl)
  const conversations = Array.isArray(db.conversations) ? db.conversations : [];
  const convMap = new Map<string, any>();
  for (const c of conversations) {
    if (c?.id) convMap.set(String(c.id), c);
  }

  const pairChatCounts = new Map<string, number>();
  const addPairChat = (a: string, b: string, weight = 1) => {
    if (a === b || !memberIds.has(a) || !memberIds.has(b)) return;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    pairChatCounts.set(key, (pairChatCounts.get(key) || 0) + weight);
  };

  const messages = Array.isArray(db.messages) ? db.messages : [];
  for (const m of messages) {
    if (!m || m.deleted) continue;
    const mMs = parseTimestampMs(m.created_at);
    if (mMs === null || mMs < startMs || mMs > endMs) continue;

    const senderId = String(m.sender_id || "");
    if (senderId && statsMap.has(senderId)) {
      const st = statsMap.get(senderId)!;
      st.messagesSent += 1;
      recordTimeBucket(st, mMs);

      const conv = convMap.get(String(m.conversation_id || ""));
      if (conv && conv.type === "dm" && Array.isArray(conv.member_ids)) {
        const others = conv.member_ids.map(String).filter((id: string) => id !== senderId && memberIds.has(id));
        for (const other of others) {
          addPairChat(senderId, other, 1);
        }
      }
    }

    // Reactions given by division members
    if (m.reactions && typeof m.reactions === "object") {
      for (const reactUsers of Object.values(m.reactions)) {
        if (!Array.isArray(reactUsers)) continue;
        for (const ruid of reactUsers) {
          const idStr = String(ruid || "");
          if (statsMap.has(idStr)) {
            statsMap.get(idStr)!.reactionsGiven += 1;
          }
        }
      }
    }
  }

  // Beranda post reactions
  const posts = Array.isArray(db.posts) ? db.posts : [];
  for (const p of posts) {
    if (!p) continue;
    const pMs = parseTimestampMs(p.created_at);
    if (pMs === null || pMs < startMs || pMs > endMs) continue;
    if (p.reactions && typeof p.reactions === "object") {
      for (const reactUsers of Object.values(p.reactions)) {
        if (!Array.isArray(reactUsers)) continue;
        for (const ruid of reactUsers) {
          const idStr = String(ruid || "");
          if (statsMap.has(idStr)) {
            statsMap.get(idStr)!.reactionsGiven += 1;
          }
        }
      }
    }
  }

  // Sales contributions for members in this division (if any)
  const salesDeals = (Array.isArray(db.sales_deals) ? db.sales_deals : []).filter(
    (d: any) => d && !isSalesDealTrashed(d)
  );
  for (const d of salesDeals) {
    const ownerId = String(d.sales_owner_id || d.created_by || "");
    if (!ownerId || !statsMap.has(ownerId)) continue;
    const dMs = parseTimestampMs(d.closed_at || d.updated_at || d.created_at);
    if (dMs === null || dMs < startMs || dMs > endMs) continue;
    if (String(d.stage || "") === "closed_won") {
      statsMap.get(ownerId)!.salesDealsWon += 1;
      recordTimeBucket(statsMap.get(ownerId)!, dMs);
    }
  }

  const dailyTasks = Array.isArray(db.sales_daily_tasks) ? db.sales_daily_tasks : [];
  for (const dt of dailyTasks) {
    if (!dt) continue;
    const ownerId = String(dt.created_by || "");
    if (!ownerId || !statsMap.has(ownerId)) continue;
    const dtMs = parseTimestampMs(dt.task_date || dt.created_at);
    if (dtMs === null || dtMs < startMs || dtMs > endMs) continue;
    const contactedCount = (Array.isArray(dt.items) ? dt.items : []).filter((i: any) => i?.contacted).length;
    statsMap.get(ownerId)!.salesFollowups += contactedCount;
  }

  // Merge tracked app opens & active hours (or estimate from real activity timestamps)
  const usageQuarterBucket =
    quarterKey && db.wrapped_usage_stats && typeof db.wrapped_usage_stats === "object"
      ? db.wrapped_usage_stats[quarterKey]
      : null;

  // Finalize per-member derived metrics & transparent points
  for (const st of statsMap.values()) {
    const uid = String(st.user.user_id);
    const tracked = usageQuarterBucket && typeof usageQuarterBucket === "object" ? usageQuarterBucket[uid] : null;
    const mergedUsage = mergeTrackedAndHistoricalUsage(tracked, st.activityTimestamps);
    st.appOpens = mergedUsage.opens;
    st.activeSeconds = mergedUsage.activeSeconds;
    st.usageSource = mergedUsage.source;
    for (const ymd of mergedUsage.activeDays) {
      const parsed = parseTimestampMs(ymd);
      if (parsed !== null) st.activeWeeks.add(getIsoWeekKeyJakarta(parsed));
    }

    st.onTimeRate =
      st.withDeadlineCount > 0
        ? Math.round((st.onTimeCount / st.withDeadlineCount) * 100)
        : st.tasksCompleted > 0
        ? 100
        : 0;
    st.avgEarlyHours =
      st.earlyLeadSamples > 0 ? Math.round((st.earlyLeadHoursTotal / st.earlyLeadSamples) * 10) / 10 : 0;

    const ptsTasks = st.tasksCompleted * 10;
    const ptsOnTime = st.onTimeCount * 4;
    const ptsCheckpoints = st.checkpointsDone * 3;
    const ptsSales = st.salesDealsWon * 15 + Math.min(st.salesFollowups, 40) * 1;
    const ptsCollab = Math.min(st.commentsWritten, 30) * 1 + Math.min(st.activeWeeks.size, 13) * 2;
    st.totalPoints = ptsTasks + ptsOnTime + ptsCheckpoints + ptsSales + ptsCollab;

    const breakdown: Array<{ label: string; value: string; points: number }> = [];
    if (st.tasksCompleted > 0) {
      breakdown.push({ label: "Tugas selesai", value: `${st.tasksCompleted} tugas`, points: ptsTasks });
    }
    if (st.onTimeCount > 0) {
      breakdown.push({ label: "Tepat waktu", value: `${st.onTimeCount} (${st.onTimeRate}%)`, points: ptsOnTime });
    }
    if (st.checkpointsDone > 0) {
      breakdown.push({ label: "Checkpoint tuntas", value: `${st.checkpointsDone} tahap`, points: ptsCheckpoints });
    }
    if (st.salesDealsWon > 0 || st.salesFollowups > 0) {
      breakdown.push({
        label: "Aktivitas Sales",
        value: `${st.salesDealsWon} deal won · ${st.salesFollowups} follow-up`,
        points: ptsSales,
      });
    }
    if (st.activeWeeks.size > 0 || st.commentsWritten > 0) {
      breakdown.push({
        label: "Konsistensi & diskusi",
        value: `${st.activeWeeks.size} minggu aktif · ${st.commentsWritten} komentar`,
        points: ptsCollab,
      });
    }
    st.scoreBreakdown = breakdown;
  }

  // Overall division completion & on-time stats
  let divWithDeadline = 0;
  let divOnTime = 0;
  for (const t of divisionTasksCompleted) {
    const dl = parseTimestampMs(t.deadline);
    const comp = parseTimestampMs(t.completed_at) ?? getTaskActivityMs(t);
    if (dl !== null && comp !== null) {
      divWithDeadline += 1;
      if (comp <= dl) divOnTime += 1;
    }
  }
  const divOnTimeRate =
    divWithDeadline > 0
      ? Math.round((divOnTime / divWithDeadline) * 100)
      : divisionTasksCompleted.length > 0
      ? 100
      : 0;

  return {
    statsMap,
    tasksCompletedCount: divisionTasksCompleted.length,
    tasksTouchedCount: divisionTasksTouched.length,
    divOnTimeRate,
    projectCounts,
    brandCounts,
    itemTypeCounts,
    pairSharedTasks,
    pairChatCounts,
  };
}

interface AwardDefinition {
  id: string;
  category: "variety" | "speed" | "rhythm";
  title: string;
  tagline: string;
  score: (st: MemberQuarterStats) => number;
  qualifies: (st: MemberQuarterStats) => boolean;
  buildPresentation: (st: MemberQuarterStats) => {
    headline_metric: string;
    detail_summary: string;
    evidence_items: string[];
  };
  shortMetric: (st: MemberQuarterStats) => string;
}

function buildPrimaryAwardDefinitions(): AwardDefinition[] {
  const topBrandFor = (st: MemberQuarterStats): [string, number] | null => {
    let best: [string, number] | null = null;
    for (const [b, c] of st.uniqueBrands.entries()) {
      if (!best || c > best[1]) best = [b, c];
    }
    return best;
  };

  return [
    {
      id: "always_on_captain",
      category: "rhythm",
      title: "Always-On Captain",
      tagline: "Paling sering membuka aplikasi & paling lama siaga di aslispace",
      qualifies: (st) => st.appOpens >= 1 || st.activeSeconds >= 300,
      score: (st) => st.appOpens * 12 + Math.round(st.activeSeconds / 300),
      buildPresentation: (st) => {
        const hours = st.activeSeconds / 3600;
        const hoursStr = formatHoursDecimalId(hours);
        const avgMin = st.appOpens > 0 ? Math.max(1, Math.round(st.activeSeconds / 60 / st.appOpens)) : 0;
        return {
          headline_metric: `${st.appOpens}× Buka · ${hoursStr} Jam`,
          detail_summary: `Paling rutin membuka aplikasi dan menjaga kehadiran paling aktif di aslispace sepanjang kuartal.`,
          evidence_items: [
            `Membuka aplikasi sebanyak ${st.appOpens} kali sepanjang kuartal`,
            `Total ${hoursStr} jam aktif (${st.usageSource === "tracked" ? "tercatat otomatis" : "estimasi aktivitas historis"})`,
            `Rata-rata durasi ${avgMin} menit per kunjungan`,
          ],
        };
      },
      shortMetric: (st) => `${st.appOpens}× buka · ${formatHoursDecimalId(st.activeSeconds / 3600)} jam`,
    },
    {
      id: "palugada",
      category: "variety",
      title: "Si Paling Palugada",
      tagline: "Paling serba bisa menangani kategori job & brand paling beragam",
      qualifies: (st) => st.uniqueItemTypes.size + st.uniqueBrands.size + st.uniqueBoards.size >= 2,
      score: (st) => st.uniqueItemTypes.size * 3 + st.uniqueBrands.size * 3 + st.uniqueBoards.size * 2,
      buildPresentation: (st) => {
        const types = Array.from(st.uniqueItemTypes);
        const brands = Array.from(st.uniqueBrands.entries())
          .sort((a, b) => b[1] - a[1])
          .map(([name]) => name);
        const boards = Array.from(st.uniqueBoards);
        const parts: string[] = [];
        if (types.length > 0) parts.push(`${types.length} Kategori`);
        if (brands.length > 0) parts.push(`${brands.length} Brand`);
        if (parts.length === 0) parts.push(`${boards.length} Board`);
        const evidence: string[] = [];
        if (types.length > 0) evidence.push(`Kategori job: ${types.slice(0, 5).join(", ")}`);
        if (brands.length > 0) evidence.push(`Brand ditangani: ${brands.slice(0, 5).join(", ")}`);
        if (boards.length > 0) evidence.push(`Board / project: ${boards.slice(0, 4).join(", ")}`);
        return {
          headline_metric: parts.join(" · "),
          detail_summary: `Menangani spektrum pekerjaan paling luas di divisi sepanjang kuartal ini.`,
          evidence_items: evidence,
        };
      },
      shortMetric: (st) => `${st.uniqueItemTypes.size} kategori · ${st.uniqueBrands.size} brand`,
    },
    {
      id: "pemadam",
      category: "speed",
      title: "Pemadam Kebakaran",
      tagline: "Penyelamat utama untuk tugas prioritas Urgent & High",
      qualifies: (st) => st.urgentCompleted >= 1,
      score: (st) => st.urgentCompleted * 10 + st.onTimeCount,
      buildPresentation: (st) => ({
        headline_metric: `${st.urgentCompleted} Tugas Urgent`,
        detail_summary: `Menyelesaikan tugas prioritas tinggi terbanyak saat tim butuh eksekusi cepat.`,
        evidence_items: [
          `${st.urgentCompleted} tugas Urgent/High berhasil tuntas`,
          `Ketepatan waktu keseluruhan ${st.onTimeRate}%`,
        ],
      }),
      shortMetric: (st) => `${st.urgentCompleted} tugas urgent`,
    },
    {
      id: "andalan",
      category: "variety",
      title: "Andalan Semua Tim",
      tagline: "Dipercaya membantu requestor berbeda paling banyak",
      qualifies: (st) => st.uniqueRequestors.size >= 1,
      score: (st) => st.uniqueRequestors.size * 8 + st.tasksCompleted,
      buildPresentation: (st) => ({
        headline_metric: `${st.uniqueRequestors.size} Requestor`,
        detail_summary: `Menjadi sosok yang paling sering diandalkan lintas rekan kerja di kuartal ini.`,
        evidence_items: [
          `Melayani permintaan dari ${st.uniqueRequestors.size} rekan berbeda`,
          `Total ${st.tasksTouched} tugas dikerjakan bersama tim`,
        ],
      }),
      shortMetric: (st) => `${st.uniqueRequestors.size} requestor`,
    },
    {
      id: "penjelajah",
      category: "variety",
      title: "Penjelajah Lintas Divisi",
      tagline: "Aktif menjembatani board & project berbeda paling banyak",
      qualifies: (st) => st.uniqueBoards.size >= 1,
      score: (st) => st.uniqueBoards.size * 10 + st.tasksTouched,
      buildPresentation: (st) => {
        const boards = Array.from(st.uniqueBoards);
        return {
          headline_metric: `${boards.length} Board Aktif`,
          detail_summary: `Paling sering bergerak lintas board untuk menjaga alur project tetap tersambung.`,
          evidence_items: [
            `Terlibat di: ${boards.slice(0, 5).join(", ")}`,
            `${st.tasksTouched} tugas lintas project tersentuh`,
          ],
        };
      },
      shortMetric: (st) => `${st.uniqueBoards.size} board`,
    },
    {
      id: "brand_specialist",
      category: "variety",
      title: "Brand Specialist",
      tagline: "Penjaga konsistensi utama pada satu brand andalan",
      qualifies: (st) => {
        const top = topBrandFor(st);
        return Boolean(top && top[1] >= 1);
      },
      score: (st) => {
        const top = topBrandFor(st);
        return top ? top[1] * 10 : 0;
      },
      buildPresentation: (st) => {
        const top = topBrandFor(st)!;
        const totalBrandTouches = Array.from(st.uniqueBrands.values()).reduce((a, b) => a + b, 0) || 1;
        const share = Math.round((top[1] / totalBrandTouches) * 100);
        return {
          headline_metric: `${top[0]} (${top[1]}×)`,
          detail_summary: `Memegang porsi fokus terbesar untuk brand ${top[0]} sepanjang kuartal.`,
          evidence_items: [
            `Brand utama: ${top[0]} (${top[1]} tugas/deliverable)`,
            `Porsi fokus ${share}% dari total aktivitas brand`,
          ],
        };
      },
      shortMetric: (st) => {
        const top = topBrandFor(st);
        return top ? `${top[0]} (${top[1]}×)` : "—";
      },
    },
    {
      id: "speedrunner",
      category: "speed",
      title: "Sang Speedrunner",
      tagline: "Rata-rata selesai paling awal jauh sebelum tenggat",
      qualifies: (st) => st.earlyLeadSamples >= 1 && st.avgEarlyHours >= 1,
      score: (st) => st.avgEarlyHours * 2 + st.earlyLeadSamples * 5,
      buildPresentation: (st) => {
        const formatted =
          st.avgEarlyHours >= 24
            ? `${(st.avgEarlyHours / 24).toFixed(1).replace(/\.0$/, "")} hari lebih awal`
            : `${Math.round(st.avgEarlyHours)} jam lebih awal`;
        return {
          headline_metric: formatted,
          detail_summary: `Menyelesaikan pekerjaan rata-rata jauh lebih cepat sebelum batas deadline tiba.`,
          evidence_items: [
            `Rata-rata selesai ${formatted} dari deadline`,
            `Diukur dari ${st.earlyLeadSamples} tugas tepat waktu`,
          ],
        };
      },
      shortMetric: (st) =>
        st.avgEarlyHours >= 24
          ? `${(st.avgEarlyHours / 24).toFixed(1)}h lebih awal`
          : `${Math.round(st.avgEarlyHours)} jam lebih awal`,
    },
    {
      id: "marathon",
      category: "speed",
      title: "Marathon Finisher",
      tagline: "Penuntas tahapan checkpoint berantai terbanyak",
      qualifies: (st) => st.checkpointsDone >= 1,
      score: (st) => st.checkpointsDone * 8 + st.tasksCompleted,
      buildPresentation: (st) => ({
        headline_metric: `${st.checkpointsDone} Checkpoint`,
        detail_summary: `Menuntaskan tahapan kerja bertingkat paling konsisten hingga garis akhir.`,
        evidence_items: [
          `${st.checkpointsDone} checkpoint selesai di kuartal ini`,
          `${st.tasksCompleted} kartu tugas tuntas penuh`,
        ],
      }),
      shortMetric: (st) => `${st.checkpointsDone} checkpoint`,
    },
    {
      id: "clutch",
      category: "speed",
      title: "Last-Minute Clutch",
      tagline: "Tetap tepat waktu meski di menit-menit terakhir deadline",
      qualifies: (st) => st.clutchCount >= 1,
      score: (st) => st.clutchCount * 12 + st.onTimeCount,
      buildPresentation: (st) => ({
        headline_metric: `${st.clutchCount}× Clutch`,
        detail_summary: `Tenang di bawah tekanan: menuntaskan tugas tepat sebelum waktu habis (< 6 jam).`,
        evidence_items: [
          `${st.clutchCount} tugas tuntas on-time jelang deadline`,
          `Ketepatan waktu keseluruhan ${st.onTimeRate}%`,
        ],
      }),
      shortMetric: (st) => `${st.clutchCount}× clutch`,
    },
    {
      id: "ontime_champion",
      category: "speed",
      title: "On-Time Champion",
      tagline: "Rekor ketepatan waktu terbaik di divisi",
      qualifies: (st) => st.withDeadlineCount >= 1 && st.onTimeCount >= 1,
      score: (st) => st.onTimeRate * 2 + st.onTimeCount * 6,
      buildPresentation: (st) => ({
        headline_metric: `${st.onTimeRate}% On-Time`,
        detail_summary: `Menjaga ritme pengiriman jadwal paling disiplin sepanjang kuartal.`,
        evidence_items: [
          `${st.onTimeCount} dari ${st.withDeadlineCount} tugas ber-deadline selesai tepat waktu`,
          `Total ${st.tasksCompleted} tugas tuntas`,
        ],
      }),
      shortMetric: (st) => `${st.onTimeRate}% (${st.onTimeCount}/${st.withDeadlineCount})`,
    },
    {
      id: "konsisten",
      category: "rhythm",
      title: "Paling Konsisten",
      tagline: "Hadir dan aktif rutin hampir di setiap minggu kuartal",
      qualifies: (st) => st.activeWeeks.size >= 1,
      score: (st) => st.activeWeeks.size * 10 + st.tasksCompleted,
      buildPresentation: (st) => ({
        headline_metric: `${st.activeWeeks.size}/13 Minggu`,
        detail_summary: `Menjaga ritme kerja paling stabil dari awal hingga akhir kuartal.`,
        evidence_items: [
          `Aktif tercatat di ${st.activeWeeks.size} minggu berbeda`,
          `${st.tasksTouched} tugas & ${st.messagesSent} pesan koordinasi`,
        ],
      }),
      shortMetric: (st) => `${st.activeWeeks.size} minggu aktif`,
    },
    {
      id: "early_bird",
      category: "rhythm",
      title: "Early Bird",
      tagline: "Paling rajin memulai energi pagi hari (05:00–09:00 WIB)",
      qualifies: (st) => st.earlyBirdCount >= 1,
      score: (st) => st.earlyBirdCount * 5,
      buildPresentation: (st) => ({
        headline_metric: `${st.earlyBirdCount} Aktivitas Pagi`,
        detail_summary: `Paling sering menyalakan mesin kerja lebih awal di pagi hari WIB.`,
        evidence_items: [
          `${st.earlyBirdCount} aktivitas tercatat pukul 05:00–09:00 WIB`,
          `Aktif selama ${st.activeWeeks.size} minggu di kuartal ini`,
        ],
      }),
      shortMetric: (st) => `${st.earlyBirdCount}× pagi WIB`,
    },
    {
      id: "night_owl",
      category: "rhythm",
      title: "Night Owl",
      tagline: "Tetap fokus menuntaskan ide di jam malam (20:00–03:00 WIB)",
      qualifies: (st) => st.nightOwlCount >= 1,
      score: (st) => st.nightOwlCount * 5,
      buildPresentation: (st) => ({
        headline_metric: `${st.nightOwlCount} Aktivitas Malam`,
        detail_summary: `Paling aktif menyelesaikan detail dan koordinasi di waktu malam WIB.`,
        evidence_items: [
          `${st.nightOwlCount} aktivitas tercatat pukul 20:00–03:00 WIB`,
          `${st.tasksCompleted} tugas selesai sepanjang kuartal`,
        ],
      }),
      shortMetric: (st) => `${st.nightOwlCount}× malam WIB`,
    },
    {
      id: "diskusi_aktif",
      category: "rhythm",
      title: "Diskusi Aktif",
      tagline: "Paling sering memberi masukan konstruktif di kartu tugas",
      qualifies: (st) => st.commentsWritten >= 1,
      score: (st) => st.commentsWritten * 8,
      buildPresentation: (st) => ({
        headline_metric: `${st.commentsWritten} Komentar`,
        detail_summary: `Menjaga komunikasi detail project tetap jelas lewat catatan dan masukan aktif.`,
        evidence_items: [
          `${st.commentsWritten} komentar ditulis pada kartu tugas`,
          `Mendukung kejelasan alur kerja di ${Math.max(1, st.uniqueBoards.size)} board`,
        ],
      }),
      shortMetric: (st) => `${st.commentsWritten} komentar`,
    },
    {
      id: "hype_builder",
      category: "rhythm",
      title: "Hype Builder",
      tagline: "Penyemangat tim dengan reaksi apresiasi terbanyak di chat",
      qualifies: (st) => st.reactionsGiven >= 1,
      score: (st) => st.reactionsGiven * 6 + Math.min(st.messagesSent, 30),
      buildPresentation: (st) => ({
        headline_metric: `${st.reactionsGiven} Reaksi`,
        detail_summary: `Menjaga suasana tim tetap hangat dan suportif lewat apresiasi di ruang obrolan.`,
        evidence_items: [
          `${st.reactionsGiven} reaksi apresiasi diberikan di chat & beranda`,
          `${st.messagesSent} pesan tim dikirim sepanjang kuartal`,
        ],
      }),
      shortMetric: (st) => `${st.reactionsGiven} reaksi`,
    },
  ];
}

const PILLAR_FALLBACK_TITLES = [
  {
    id: "steady_contributor",
    title: "Steady Contributor",
    tagline: "Penggerak stabil yang menjaga pekerjaan divisi terus melaju",
  },
  {
    id: "team_anchor",
    title: "Team Anchor",
    tagline: "Penopang solid yang membuat ritme divisi tetap seimbang",
  },
  {
    id: "detail_guardian",
    title: "Detail Guardian",
    tagline: "Penjaga kualitas dan ketelitian di balik layar tim",
  },
  {
    id: "momentum_builder",
    title: "Momentum Builder",
    tagline: "Penjaga energi kolaborasi agar target kuartal tetap hidup",
  },
  {
    id: "support_pillar",
    title: "Support Pillar",
    tagline: "Rekan siap bantu yang selalu melengkapi kebutuhan divisi",
  },
  {
    id: "reliable_partner",
    title: "Reliable Partner",
    tagline: "Partner tepercaya dalam menjaga keselarasan kerja bersama",
  },
  {
    id: "silent_finisher",
    title: "Silent Finisher",
    tagline: "Bekerja tenang, fokus, dan konsisten memberi kontribusi nyata",
  },
  {
    id: "fresh_spark",
    title: "Fresh Spark",
    tagline: "Membawa semangat baru dan warna segar di dalam divisi",
  },
];

/**
 * Assigns awards so EVERY active member in the division receives a distinct,
 * meaningful special title backed by real data — preventing one person from
 * hoarding all titles while teammates get none.
 */
function buildInclusiveMemberAwards(statsList: MemberQuarterStats[]) {
  const defs = buildPrimaryAwardDefinitions();
  const assignedUserIds = new Set<string>();
  const usedAwardIds = new Set<string>();
  const results: Array<{
    id: string;
    category: "variety" | "speed" | "rhythm" | "pillar";
    title: string;
    tagline: string;
    winner: ReturnType<typeof slimUser>;
    headline_metric: string;
    detail_summary: string;
    evidence_items: string[];
    runners_up: Array<{ user: ReturnType<typeof slimUser>; metric: string }>;
  }> = [];

  // Pass 1: Fair 1-to-1 primary award assignment (each member gets their strongest unique title first)
  for (const def of defs) {
    const qualifiers = statsList
      .filter((st) => def.qualifies(st))
      .sort((a, b) => def.score(b) - def.score(a));
    if (qualifiers.length === 0) continue;

    // Prefer the top qualifier who does NOT yet have a title, so awards spread across the team!
    const unassignedWinner = qualifiers.find((st) => !assignedUserIds.has(String(st.user.user_id)));
    if (!unassignedWinner) continue;

    assignedUserIds.add(String(unassignedWinner.user.user_id));
    usedAwardIds.add(def.id);
    const pres = def.buildPresentation(unassignedWinner);
    const runners = qualifiers
      .filter((st) => String(st.user.user_id) !== String(unassignedWinner.user.user_id))
      .slice(0, 2)
      .map((st) => ({
        user: slimUser(st.user),
        metric: def.shortMetric(st),
      }));

    results.push({
      id: def.id,
      category: def.category,
      title: def.title,
      tagline: def.tagline,
      winner: slimUser(unassignedWinner.user),
      headline_metric: pres.headline_metric,
      detail_summary: pres.detail_summary,
      evidence_items: pres.evidence_items,
      runners_up: runners,
    });
  }

  // Pass 2: Guarantee EVERY remaining active member in the division receives a real-data Pillar Award!
  const remaining = statsList
    .filter((st) => !assignedUserIds.has(String(st.user.user_id)))
    .sort((a, b) => b.totalPoints - a.totalPoints || String(a.user.name).localeCompare(String(b.user.name)));

  remaining.forEach((st, idx) => {
    const tpl = PILLAR_FALLBACK_TITLES[idx % PILLAR_FALLBACK_TITLES.length];
    const uid = String(st.user.user_id);
    assignedUserIds.add(uid);

    // Pick the most genuine real metric for this teammate
    const evidence: string[] = [];
    let headline = "Bagian Penting Tim";
    if (st.tasksCompleted > 0) {
      headline = `${st.tasksCompleted} Tugas Tuntas`;
      evidence.push(`${st.tasksCompleted} tugas diselesaikan sepanjang kuartal`);
    } else if (st.tasksTouched > 0) {
      headline = `${st.tasksTouched} Tugas Dikerjakan`;
      evidence.push(`Terlibat aktif dalam ${st.tasksTouched} tugas divisi`);
    } else if (st.messagesSent > 0) {
      headline = `${st.messagesSent} Pesan Tim`;
      evidence.push(`${st.messagesSent} pesan koordinasi bersama rekan kerja`);
    } else if (st.salesFollowups > 0) {
      headline = `${st.salesFollowups} Follow-Up`;
      evidence.push(`${st.salesFollowups} tindak lanjut klien dilakukan`);
    } else {
      headline = `Tim ${normalizeDivisionName(st.user.department || st.user.division)}`;
      evidence.push(`Aktif sebagai bagian dari divisi ${normalizeDivisionName(st.user.department || st.user.division)}`);
    }

    if (st.checkpointsDone > 0) evidence.push(`${st.checkpointsDone} checkpoint terselesaikan`);
    if (st.activeWeeks.size > 0) evidence.push(`Hadir aktif di ${st.activeWeeks.size} minggu berbeda`);
    if (st.commentsWritten > 0) evidence.push(`${st.commentsWritten} komentar diskusi pada tugas`);
    if (st.reactionsGiven > 0) evidence.push(`${st.reactionsGiven} reaksi apresiasi di ruang obrolan`);
    if (evidence.length < 2) {
      evidence.push(`Peran: ${String(st.user.job_title || "Anggota Tim")}`);
    }

    results.push({
      id: `${tpl.id}_${idx}`,
      category: "pillar",
      title: tpl.title,
      tagline: tpl.tagline,
      winner: slimUser(st.user),
      headline_metric: headline,
      detail_summary: `Kontribusi nyata ${st.user.name} menjaga soliditas dan ritme kerja divisi tetap utuh.`,
      evidence_items: evidence.slice(0, 4),
      runners_up: [],
    });
  });

  // Pass 3: If the division is small (e.g. <= 4 people) and notable primary awards like Si Paling Palugada / Pemadam Kebakaran weren't claimed yet because the same person qualified, surface up to 2 extra highlight awards so key showcase titles still appear!
  if (statsList.length > 0 && results.length < 4) {
    for (const def of defs) {
      if (results.length >= 6) break;
      if (usedAwardIds.has(def.id)) continue;
      const qualifiers = statsList
        .filter((st) => def.qualifies(st))
        .sort((a, b) => def.score(b) - def.score(a));
      if (qualifiers.length === 0) continue;
      const top = qualifiers[0];
      usedAwardIds.add(def.id);
      const pres = def.buildPresentation(top);
      results.push({
        id: def.id,
        category: def.category,
        title: def.title,
        tagline: def.tagline,
        winner: slimUser(top.user),
        headline_metric: pres.headline_metric,
        detail_summary: pres.detail_summary,
        evidence_items: pres.evidence_items,
        runners_up: qualifiers.slice(1, 3).map((st) => ({
          user: slimUser(st.user),
          metric: def.shortMetric(st),
        })),
      });
    }
  }

  return results;
}

function buildDivisionSpotlight(
  db: Record<string, any>,
  divisionName: string,
  family: ReturnType<typeof detectDivisionFamily>,
  reqUser: any,
  divMetrics: ReturnType<typeof collectQuarterMetricsForDivision>,
  divisionMembers: any[],
  startMs: number,
  endMs: number
) {
  const memberIds = new Set(divisionMembers.map((u) => String(u.user_id)));

  if (family === "sales") {
    const canSeeRevenue =
      String(reqUser?.role || "").toLowerCase() === "super_admin" || reqUser?.can_access_sales === true;
    const deals = (Array.isArray(db.sales_deals) ? db.sales_deals : []).filter((d: any) => {
      if (!d || isSalesDealTrashed(d)) return false;
      const ms = parseTimestampMs(d.closed_at || d.updated_at || d.created_at);
      return ms !== null && ms >= startMs && ms <= endMs;
    });
    const wonDeals = deals.filter((d: any) => String(d.stage || "") === "closed_won");
    const wonValue = wonDeals.reduce((sum: number, d: any) => sum + (Number(d.deal_value || 0) || 0), 0);

    const dailyTasks = (Array.isArray(db.sales_daily_tasks) ? db.sales_daily_tasks : []).filter((dt: any) => {
      const ms = parseTimestampMs(dt?.task_date || dt?.created_at);
      return ms !== null && ms >= startMs && ms <= endMs;
    });
    let totalContacted = 0;
    let totalResponded = 0;
    for (const dt of dailyTasks) {
      for (const it of Array.isArray(dt.items) ? dt.items : []) {
        if (it?.contacted) totalContacted += 1;
        if (it?.responded === "yes") totalResponded += 1;
      }
    }
    const responseRate = totalContacted > 0 ? Math.round((totalResponded / totalContacted) * 100) : 0;

    return {
      family,
      badge: "Spotlight Divisi Sales",
      headline: `Gerak cepat pipeline & follow-up klien ${divisionName}`,
      metrics: [
        { label: "Deal Closed Won", value: String(wonDeals.length), sub: `dari ${deals.length} deal aktif di kuartal ini` },
        canSeeRevenue
          ? { label: "Nilai Deal Won", value: formatRupiahCompact(wonValue), sub: "akumulasi deal berhasil ditutup" }
          : { label: "Klien Di-Follow Up", value: String(totalContacted), sub: "kontak harian tercatat" },
        { label: "Respon Klien", value: `${responseRate}%`, sub: `${totalResponded} merespon dari ${totalContacted} kontak` },
        { label: "Tugas Tuntas", value: String(divMetrics.tasksCompletedCount), sub: `${divMetrics.divOnTimeRate}% tepat waktu` },
      ],
      highlights: wonDeals.slice(0, 4).map((d: any) => ({
        title: String(d.company_name || "Klien"),
        meta: canSeeRevenue && Number(d.deal_value) > 0 ? formatRupiahCompact(Number(d.deal_value)) : "Closed Won",
      })),
    };
  }

  if (family === "marketing") {
    const posts: any[] = Array.isArray(db.marketing_hub?.posts)
      ? db.marketing_hub.posts.filter((p: any) => {
          const ms = parseTimestampMs(p?.date || p?.updated_at);
          return ms !== null && ms >= startMs && ms <= endMs;
        })
      : [];
    const totalViews = posts.reduce((s, p) => s + (Number(p?.views || 0) || 0), 0);
    const totalEng = posts.reduce(
      (s, p) =>
        s +
        (Number(p?.likes || 0) || 0) +
        (Number(p?.comments || 0) || 0) +
        (Number(p?.shares || 0) || 0) +
        (Number(p?.saves || 0) || 0),
      0
    );
    const fmtCounts = new Map<string, number>();
    for (const p of posts) {
      const f = String(p?.format || "Konten");
      fmtCounts.set(f, (fmtCounts.get(f) || 0) + 1);
    }
    const topFmt = Array.from(fmtCounts.entries()).sort((a, b) => b[1] - a[1])[0];

    return {
      family,
      badge: "Spotlight Divisi Marketing",
      headline: `Jangkauan konten & kampanye kreatif ${divisionName}`,
      metrics: [
        { label: "Konten Tayang", value: String(posts.length), sub: topFmt ? `Format favorit: ${topFmt[0]}` : "publikasi sosial" },
        {
          label: "Total Views",
          value: totalViews >= 1000 ? `${(totalViews / 1000).toFixed(1).replace(/\.0$/, "")}K` : String(totalViews),
          sub: "tayangan konten kuartal ini",
        },
        { label: "Total Interaksi", value: totalEng.toLocaleString("id-ID"), sub: "like, komentar, share & save" },
        { label: "Deliverable Tim", value: String(divMetrics.tasksCompletedCount), sub: `${divMetrics.divOnTimeRate}% tepat waktu` },
      ],
      highlights: posts
        .sort((a, b) => (Number(b.views || 0) || 0) - (Number(a.views || 0) || 0))
        .slice(0, 4)
        .map((p: any) => ({
          title: String(p.caption || p.brand || "Konten").slice(0, 56),
          meta: `${p.brand || p.format || "Konten"} · ${Number(p.views || 0).toLocaleString("id-ID")} views`,
        })),
    };
  }

  if (family === "hr") {
    const candidates = (Array.isArray(db.hr_candidates) ? db.hr_candidates : []).filter((c: any) => {
      const ms = parseTimestampMs(c?.updated_at || c?.created_at);
      return ms !== null && ms >= startMs && ms <= endMs;
    });
    const offerings = (Array.isArray(db.hr_offerings) ? db.hr_offerings : []).filter((o: any) => {
      const ms = parseTimestampMs(o?.created_at || o?.updated_at);
      return ms !== null && ms >= startMs && ms <= endMs;
    });
    const leaves = (Array.isArray(db.hr_leave_records) ? db.hr_leave_records : []).filter((l: any) => {
      const ms = parseTimestampMs(l?.created_at || l?.start_date);
      return ms !== null && ms >= startMs && ms <= endMs;
    });
    const totalCheckpoints = Array.from(divMetrics.statsMap.values()).reduce((s, st) => s + st.checkpointsDone, 0);

    return {
      family,
      badge: "Spotlight Divisi HR & People",
      headline: `Menjaga budaya, talenta & operasional tim bersama ${divisionName}`,
      metrics: [
        { label: "Kandidat Diproses", value: String(candidates.length), sub: "rekrutmen berjalan" },
        { label: "Offering Diterbitkan", value: String(offerings.length), sub: "penawaran resmi tercatat" },
        { label: "Catatan Izin / Cuti", value: String(leaves.length), sub: "administrasi karyawan rapi" },
        { label: "Tugas & Checkpoint", value: String(divMetrics.tasksCompletedCount + totalCheckpoints), sub: `${divMetrics.divOnTimeRate}% tepat waktu` },
      ],
      highlights: Array.from(divMetrics.projectCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([name, cnt]) => ({ title: name, meta: `${cnt} tugas selesai` })),
    };
  }

  // Creative / Tech / General
  const totalCheckpoints = Array.from(divMetrics.statsMap.values()).reduce((s, st) => s + st.checkpointsDone, 0);
  const totalUrgent = Array.from(divMetrics.statsMap.values()).reduce((s, st) => s + st.urgentCompleted, 0);
  const topBrands = Array.from(divMetrics.brandCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  const topTypes = Array.from(divMetrics.itemTypeCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);

  return {
    family,
    badge:
      family === "creative"
        ? "Spotlight Divisi Creative"
        : family === "tech"
        ? "Spotlight Divisi Project & Tech"
        : `Spotlight Divisi ${divisionName}`,
    headline:
      family === "creative"
        ? `Ragam karya, brand & eksekusi visual ${divisionName}`
        : `Kecepatan eksekusi, ketelitian checkpoint & project ${divisionName}`,
    metrics: [
      { label: "Deliverable Selesai", value: String(divMetrics.tasksCompletedCount), sub: `${divMetrics.divOnTimeRate}% tepat waktu` },
      { label: "Brand Ditangani", value: String(divMetrics.brandCounts.size), sub: topBrands[0] ? `Terbanyak: ${topBrands[0][0]}` : "lintas brand" },
      { label: "Kategori Job", value: String(divMetrics.itemTypeCounts.size), sub: topTypes[0] ? `Dominan: ${topTypes[0][0]}` : "ragam jenis pekerjaan" },
      { label: "Checkpoint & Urgent", value: `${totalCheckpoints} · ${totalUrgent}`, sub: "tahap tuntas · tugas prioritas" },
    ],
    highlights: (topBrands.length > 0 ? topBrands : Array.from(divMetrics.projectCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4)).map(
      ([name, cnt]) => ({
        title: name,
        meta: `${cnt} deliverable tuntas`,
      })
    ),
  };
}

/**
 * Strictly user-scoped personal Wrapped analytics.
 * Computes metrics exclusively for `reqUser.user_id` across the entire workspace:
 * - Active hours & app opens (tracked or estimated)
 * - Tasks touched/completed + personal QoQ + On-Time rate + fastest task + top brands/categories
 * - Top 5 Hardest Tasks scored by duration + comments + checkpoints
 * - Personal Prime Time (24h WIB), Peak Weekday (7d), and Longest Active Day Streak
 * - Top Most-Contacted Colleagues (DM + shared tasks + shared meetings) + personal communication totals
 */
function buildPersonalWrapped(
  db: Record<string, any>,
  reqUser: any,
  targetKey: string,
  targetRange: { startMs: number; endMs: number; label: string; rangeLabel: string },
  prevRange: { startMs: number; endMs: number; label: string; rangeLabel: string },
  myAward: any,
  labelMap: Map<string, string>,
  boardMap: Map<string, any>,
  allActiveHumans: any[]
) {
  const myId = String(reqUser.user_id);
  const { startMs, endMs } = targetRange;
  const userLookup = new Map<string, any>();
  for (const u of allActiveHumans) {
    if (u?.user_id) userLookup.set(String(u.user_id), u);
  }
  if (!userLookup.has(myId)) userLookup.set(myId, reqUser);

  const personalTimestamps: number[] = [];
  const personalActiveDays = new Set<string>();
  const eventHourlyCounts = new Array(24).fill(0);
  const eventWeekdayCounts = new Array(7).fill(0);

  const recordPersonalEvent = (ms: number | null) => {
    if (ms === null || ms < startMs || ms > endMs) return;
    personalTimestamps.push(ms);
    personalActiveDays.add(getJakartaYmd(ms));
    const { hour } = getJakartaParts(new Date(ms));
    eventHourlyCounts[hour] += 1;
    eventWeekdayCounts[getJakartaWeekdayIdx(ms)] += 1;
  };

  // Contact interaction ledger across ALL colleagues (not limited to same division)
  const contactMap = new Map<
    string,
    { dmMessages: number; sharedTasks: number; sharedMeetings: number }
  >();
  const addContact = (
    otherId: string,
    field: "dmMessages" | "sharedTasks" | "sharedMeetings",
    delta = 1
  ) => {
    if (!otherId || otherId === myId) return;
    if (!userLookup.has(otherId)) return;
    const cur = contactMap.get(otherId) || { dmMessages: 0, sharedTasks: 0, sharedMeetings: 0 };
    cur[field] += delta;
    contactMap.set(otherId, cur);
  };

  // 1. Scan tasks across ENTIRE workspace strictly for `myId`
  const tasks = Array.isArray(db.tasks) ? db.tasks : [];
  let tasksTouched = 0;
  let tasksCompleted = 0;
  let prevCompleted = 0;
  let checkpointsDone = 0;
  let withDeadline = 0;
  let onTimeCount = 0;
  let commentsWritten = 0;

  const brandCounts = new Map<string, number>();
  const categoryCounts = new Map<string, number>();

  let fastestTask: {
    id: string;
    title: string;
    duration_hours: number;
    duration_label: string;
    board_name: string;
  } | null = null;

  let mostDiscussedTask: {
    id: string;
    title: string;
    comments_count: number;
    participants_count: number;
    board_name: string;
    is_completed: boolean;
  } | null = null;

  const receivedEmojiCounts = new Map<string, number>();
  const supporterCounts = new Map<string, number>();
  let totalReactionsReceived = 0;

  const recordReactionReceived = (emoji: string, fromUserId: string) => {
    const cleanEmoji = String(emoji || "").trim() || "❤️";
    const fromId = String(fromUserId || "").trim();
    if (!fromId || fromId === myId) return;
    totalReactionsReceived += 1;
    receivedEmojiCounts.set(cleanEmoji, (receivedEmojiCounts.get(cleanEmoji) || 0) + 1);
    if (userLookup.has(fromId)) {
      supporterCounts.set(fromId, (supporterCounts.get(fromId) || 0) + 1);
    }
  };

  const hardestCandidates: Array<{
    id: string;
    title: string;
    status: string;
    is_completed: boolean;
    board_name: string;
    brand_name: string;
    priority: string;
    duration_hours: number;
    duration_label: string;
    comments_count: number;
    checkpoints_count: number;
    toughness_score: number;
    score_parts: { duration_pts: number; comments_pts: number; checkpoints_pts: number };
  }> = [];

  const nowCapMs = Math.min(Date.now(), endMs);

  for (const t of tasks) {
    if (!t || t.deleted || t.trashed || t.sales_trashed) continue;
    const assignees = getTaskAssigneeIds(t);
    const requestors = getTaskRequestorIds(t);
    const cps = Array.isArray(t.checkpoints) ? t.checkpoints : [];
    const comments = Array.isArray(t.comments) ? t.comments : [];

    const isMyAssigned = assignees.includes(myId);
    const isMyCpAssigned = cps.some((cp: any) => cp && String(cp.assignee_id || "") === myId);
    const isMyRequestor = requestors.includes(myId);

    const actMs = getTaskActivityMs(t);
    const createdMs = parseTimestampMs(t.created_at);
    const completedMs = parseTimestampMs(t.completed_at) ?? actMs;
    const done = isTaskCompleted(t);

    // Previous quarter personal completions (for Personal QoQ)
    if (
      isMyAssigned &&
      done &&
      completedMs !== null &&
      completedMs >= prevRange.startMs &&
      completedMs <= prevRange.endMs
    ) {
      prevCompleted += 1;
    }

    // Personal comments written in target quarter + reactions received on my comments
    for (const c of comments) {
      if (!c || String(c.user_id || "") !== myId) continue;
      const cMs = parseTimestampMs(c.created_at);
      if (cMs !== null && cMs >= startMs && cMs <= endMs) {
        commentsWritten += 1;
        recordPersonalEvent(cMs);
        if (c.reactions && typeof c.reactions === "object") {
          for (const [em, reactUsers] of Object.entries(c.reactions)) {
            if (!Array.isArray(reactUsers)) continue;
            for (const ruid of reactUsers) {
              recordReactionReceived(em, String(ruid));
            }
          }
        }
      }
    }

    // Personal checkpoints completed in target quarter
    let myCpInQuarter = false;
    for (const cp of cps) {
      if (!cp || String(cp.assignee_id || "") !== myId) continue;
      const cpDone =
        String(cp.status || "").toLowerCase() === "done" ||
        String(cp.status || "").toLowerCase() === "completed" ||
        Boolean(cp.completed_at);
      const cpMs = parseTimestampMs(cp.completed_at) ?? actMs;
      if (cpDone && cpMs !== null && cpMs >= startMs && cpMs <= endMs) {
        checkpointsDone += 1;
        myCpInQuarter = true;
        recordPersonalEvent(cpMs);
      }
    }

    const inQuarter =
      (actMs !== null && actMs >= startMs && actMs <= endMs) ||
      (createdMs !== null && createdMs >= startMs && createdMs <= endMs) ||
      myCpInQuarter;

    if (!inQuarter) continue;

    // Shared task colleagues if I'm involved in any capacity
    if (isMyAssigned || isMyCpAssigned || isMyRequestor) {
      const peers = new Set<string>([...assignees, ...requestors]);
      for (const cp of cps) {
        if (cp?.assignee_id) peers.add(String(cp.assignee_id));
      }
      for (const peerId of peers) {
        if (peerId !== myId) addContact(peerId, "sharedTasks", 1);
      }
    }

    if (!isMyAssigned && !myCpInQuarter) continue;

    const board = t.board_id ? boardMap.get(String(t.board_id)) : null;
    const boardName = String(board?.name || board?.department || t.department || "Aslispace").trim();
    const itemType = String(t.item_type || "").trim();
    const taskBrands: string[] = (Array.isArray(t.label_ids) ? t.label_ids : [])
      .map((lid: any) => labelMap.get(String(lid)) || "")
      .filter(Boolean);

    tasksTouched += 1;
    recordPersonalEvent(actMs ?? createdMs);

    if (itemType) {
      categoryCounts.set(itemType, (categoryCounts.get(itemType) || 0) + 1);
    }
    for (const b of taskBrands) {
      brandCounts.set(b, (brandCounts.get(b) || 0) + 1);
    }

    const completedInQuarter =
      done && completedMs !== null && completedMs >= startMs && completedMs <= endMs;

    if (completedInQuarter && completedMs !== null) {
      tasksCompleted += 1;
      const dlMs = parseTimestampMs(t.deadline);
      if (dlMs !== null) {
        withDeadline += 1;
        if (completedMs <= dlMs) {
          onTimeCount += 1;
        }
      }

      // Fastest task calculation (valid duration >= 5 minutes)
      const startRef = parseTimestampMs(t.started_at || t.start_date || t.created_at);
      if (startRef !== null && completedMs > startRef) {
        const durHours = (completedMs - startRef) / 3600000;
        if (durHours >= 0.08 && durHours <= 24 * 60) {
          if (!fastestTask || durHours < fastestTask.duration_hours) {
            fastestTask = {
              id: String(t.id || ""),
              title: String(t.title || "Tugas"),
              duration_hours: Math.round(durHours * 10) / 10,
              duration_label: formatDurationId(durHours),
              board_name: boardName,
            };
          }
        }
      }
    }

    // Hardest Task Scoring: Duration (hours) + Comments * 12 + Checkpoints * 18
    const taskStartMs = parseTimestampMs(t.started_at || t.start_date || t.created_at) ?? actMs ?? startMs;
    const taskEndMs =
      completedInQuarter && completedMs !== null
        ? completedMs
        : Math.max(taskStartMs, actMs ?? nowCapMs);
    const rawDurHours = Math.max(0.5, (taskEndMs - taskStartMs) / 3600000);
    const clampedDurHours = Math.min(rawDurHours, 24 * 180); // cap at 180 days
    const durationPts = Math.round(clampedDurHours);
    const commentsPts = comments.length * 12;
    const checkpointsPts = cps.length * 18;
    const toughnessScore = Math.max(1, durationPts + commentsPts + checkpointsPts);

    if (comments.length > 0) {
      const commentParticipants = new Set<string>(
        comments.map((c: any) => String(c?.user_id || "")).filter(Boolean)
      );
      if (
        !mostDiscussedTask ||
        comments.length > mostDiscussedTask.comments_count ||
        (comments.length === mostDiscussedTask.comments_count &&
          commentParticipants.size > mostDiscussedTask.participants_count)
      ) {
        mostDiscussedTask = {
          id: String(t.id || ""),
          title: String(t.title || "Tanpa Judul"),
          comments_count: comments.length,
          participants_count: Math.max(1, commentParticipants.size),
          board_name: boardName,
          is_completed: done,
        };
      }
    }

    hardestCandidates.push({
      id: String(t.id || ""),
      title: String(t.title || "Tanpa Judul"),
      status: String(t.status || (done ? "done" : "in_progress")),
      is_completed: done,
      board_name: boardName,
      brand_name: taskBrands[0] || "",
      priority: String(t.priority || "normal"),
      duration_hours: Math.round(clampedDurHours * 10) / 10,
      duration_label: formatDurationId(clampedDurHours),
      comments_count: comments.length,
      checkpoints_count: cps.length,
      toughness_score: toughnessScore,
      score_parts: {
        duration_pts: durationPts,
        comments_pts: commentsPts,
        checkpoints_pts: checkpointsPts,
      },
    });
  }

  const hardestTasks = hardestCandidates
    .sort((a, b) => b.toughness_score - a.toughness_score || b.duration_hours - a.duration_hours)
    .slice(0, 5)
    .map((item, idx) => ({
      rank: idx + 1,
      ...item,
    }));

  // 2. Messages & Reactions strictly for `myId` (including DM contact counts)
  const conversations = Array.isArray(db.conversations) ? db.conversations : [];
  const convMap = new Map<string, any>();
  for (const c of conversations) {
    if (c?.id) convMap.set(String(c.id), c);
  }

  let messagesSent = 0;
  let reactionsGiven = 0;
  const messages = Array.isArray(db.messages) ? db.messages : [];
  for (const m of messages) {
    if (!m || m.deleted) continue;
    const mMs = parseTimestampMs(m.created_at);
    if (mMs === null || mMs < startMs || mMs > endMs) continue;

    const senderId = String(m.sender_id || "");
    const conv = convMap.get(String(m.conversation_id || ""));

    if (senderId === myId) {
      messagesSent += 1;
      recordPersonalEvent(mMs);
    }

    if (conv && conv.type === "dm" && Array.isArray(conv.member_ids)) {
      const mIds = conv.member_ids.map(String);
      if (mIds.includes(myId)) {
        const otherId = mIds.find((id: string) => id !== myId);
        if (otherId && (senderId === myId || senderId === otherId)) {
          addContact(otherId, "dmMessages", 1);
        }
      }
    }

    if (m.reactions && typeof m.reactions === "object") {
      for (const [em, reactUsers] of Object.entries(m.reactions)) {
        if (!Array.isArray(reactUsers)) continue;
        if (reactUsers.some((ruid: any) => String(ruid) === myId)) {
          reactionsGiven += 1;
        }
        if (senderId === myId) {
          for (const ruid of reactUsers) {
            recordReactionReceived(em, String(ruid));
          }
        }
      }
    }
  }

  // Beranda post reactions by & received for `myId`
  const posts = Array.isArray(db.posts) ? db.posts : [];
  for (const p of posts) {
    if (!p) continue;
    const pMs = parseTimestampMs(p.created_at);
    if (pMs === null || pMs < startMs || pMs > endMs) continue;
    const isMyPost = String(p.author_id || p.user_id || "") === myId;
    if (isMyPost) {
      recordPersonalEvent(pMs);
    }
    if (p.reactions && typeof p.reactions === "object") {
      for (const [em, reactUsers] of Object.entries(p.reactions)) {
        if (!Array.isArray(reactUsers)) continue;
        if (reactUsers.some((ruid: any) => String(ruid) === myId)) {
          reactionsGiven += 1;
        }
        if (isMyPost) {
          for (const ruid of reactUsers) {
            recordReactionReceived(em, String(ruid));
          }
        }
      }
    }
  }

  // 3. Meetings attended & duration in target quarter
  let meetingsAttended = 0;
  let totalMeetingMinutes = 0;
  const meetings = Array.isArray(db.meetings) ? db.meetings : [];
  for (const mt of meetings) {
    if (!mt || mt.deleted || String(mt.status || "").toLowerCase() === "cancelled") continue;
    const mtMs = parseTimestampMs(mt.start_time || mt.date || mt.created_at);
    if (mtMs === null || mtMs < startMs || mtMs > endMs) continue;
    const attendeeSet = new Set<string>();
    if (mt.created_by) attendeeSet.add(String(mt.created_by));
    if (mt.host_id) attendeeSet.add(String(mt.host_id));
    for (const arr of [mt.attendee_ids, mt.participant_ids, mt.participants, mt.members]) {
      if (Array.isArray(arr)) {
        for (const item of arr) {
          if (typeof item === "string") attendeeSet.add(item);
          else if (item?.user_id) attendeeSet.add(String(item.user_id));
        }
      }
    }
    if (attendeeSet.has(myId)) {
      meetingsAttended += 1;
      const endMtMs = parseTimestampMs(mt.end_time);
      const explicitDur = Number(mt.duration_minutes || mt.duration || 0);
      let durMin = 45;
      if (endMtMs !== null && endMtMs > mtMs) {
        durMin = Math.max(15, Math.min(360, Math.round((endMtMs - mtMs) / 60000)));
      } else if (Number.isFinite(explicitDur) && explicitDur >= 10 && explicitDur <= 360) {
        durMin = Math.round(explicitDur);
      }
      totalMeetingMinutes += durMin;
      recordPersonalEvent(mtMs);
      for (const peerId of attendeeSet) {
        if (peerId !== myId) addContact(peerId, "sharedMeetings", 1);
      }
    }
  }

  // 3b. Sales & Client Business Progress in target quarter
  let dealsTouched = 0;
  let dealsWon = 0;
  let pipelineValue = 0;
  let wonValue = 0;
  const salesDeals = (Array.isArray(db.sales_deals) ? db.sales_deals : []).filter(
    (d: any) => d && !isSalesDealTrashed(d)
  );
  for (const d of salesDeals) {
    const dMs =
      parseTimestampMs(d.updated_at) ??
      parseTimestampMs(d.closed_at) ??
      parseTimestampMs(d.created_at);
    if (dMs === null || dMs < startMs || dMs > endMs) continue;
    const dealMembers = new Set<string>();
    for (const idField of [d.owner_id, d.pic_id, d.assignee_id, d.sales_owner_id, d.created_by]) {
      if (idField) dealMembers.add(String(idField));
    }
    if (Array.isArray(d.assignee_ids)) {
      for (const aid of d.assignee_ids) if (aid) dealMembers.add(String(aid));
    }
    if (!dealMembers.has(myId)) continue;
    dealsTouched += 1;
    recordPersonalEvent(dMs);
    const val = Math.max(
      0,
      Number(d.deal_value ?? d.estimated_value ?? d.value ?? d.amount ?? 0) || 0
    );
    pipelineValue += val;
    const st = String(d.stage || d.status || "").toLowerCase();
    const isWon =
      st === "won" ||
      st === "closed_won" ||
      st === "deal_won" ||
      st === "paid" ||
      st === "selesai" ||
      Boolean(d.is_won);
    if (isWon) {
      dealsWon += 1;
      wonValue += val;
    }
  }

  // 4. App usage (tracked first, gracefully falls back to personal event session estimate)
  const trackedRaw =
    db.wrapped_usage_stats &&
    typeof db.wrapped_usage_stats === "object" &&
    db.wrapped_usage_stats[targetKey] &&
    typeof db.wrapped_usage_stats[targetKey] === "object"
      ? db.wrapped_usage_stats[targetKey][myId]
      : null;

  const mergedPersonalUsage = mergeTrackedAndHistoricalUsage(trackedRaw, personalTimestamps);
  const opensCount = mergedPersonalUsage.opens;
  const activeSeconds = mergedPersonalUsage.activeSeconds;
  const usageSource = mergedPersonalUsage.source;
  const hourlyWeights = mergedPersonalUsage.hourlyWeights;
  const weekdayWeights = mergedPersonalUsage.weekdayWeights;
  for (const d of mergedPersonalUsage.activeDays) personalActiveDays.add(d);

  // Blend personal event counts into rhythm buckets if timer buckets are sparse
  const totalHourlyTracked = hourlyWeights.reduce((a, b) => a + b, 0);
  for (let h = 0; h < 24; h++) {
    hourlyWeights[h] = totalHourlyTracked > 0 ? hourlyWeights[h] + eventHourlyCounts[h] * 2 : eventHourlyCounts[h];
  }
  const totalWeekdayTracked = weekdayWeights.reduce((a, b) => a + b, 0);
  for (let w = 0; w < 7; w++) {
    weekdayWeights[w] =
      totalWeekdayTracked > 0 ? weekdayWeights[w] + eventWeekdayCounts[w] * 2 : eventWeekdayCounts[w];
  }

  let primeHour = 10;
  let primeHourVal = -1;
  for (let h = 0; h < 24; h++) {
    if (hourlyWeights[h] > primeHourVal) {
      primeHourVal = hourlyWeights[h];
      primeHour = h;
    }
  }
  const hasRhythmData = primeHourVal > 0;
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const primeHourLabel = hasRhythmData
    ? `${pad2(primeHour)}:00 – ${pad2((primeHour + 1) % 24)}:00 WIB`
    : "Belum tercatat";

  let peakWeekday = 0;
  let peakWeekdayVal = -1;
  for (let w = 0; w < 7; w++) {
    if (weekdayWeights[w] > peakWeekdayVal) {
      peakWeekdayVal = weekdayWeights[w];
      peakWeekday = w;
    }
  }
  const peakWeekdayLabel = peakWeekdayVal > 0 ? WEEKDAY_FULL_ID[peakWeekday] : "Belum tercatat";

  const streak = computeLongestStreak(personalActiveDays);

  // 5. Top Contacts ranking
  const topContacts = Array.from(contactMap.entries())
    .map(([uid, c]) => {
      const u = userLookup.get(uid);
      if (!u) return null;
      const interactionScore = c.dmMessages * 2 + c.sharedTasks * 8 + c.sharedMeetings * 6;
      if (interactionScore <= 0) return null;
      return {
        user: slimUser(u),
        interaction_score: interactionScore,
        dm_messages: c.dmMessages,
        shared_tasks: c.sharedTasks,
        shared_meetings: c.sharedMeetings,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .sort((a, b) => b.interaction_score - a.interaction_score || b.dm_messages - a.dm_messages)
    .slice(0, 4)
    .map((item, idx) => ({ rank: idx + 1, ...item }));

  // 6. Dominant brands & categories for `myId`
  const totalBrandCount = Array.from(brandCounts.values()).reduce((a, b) => a + b, 0) || 1;
  const topBrands = Array.from(brandCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => ({
      name,
      count,
      share_pct: Math.round((count / totalBrandCount) * 100),
    }));

  const totalCatCount = Array.from(categoryCounts.values()).reduce((a, b) => a + b, 0) || 1;
  const topCategories = Array.from(categoryCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => ({
      name,
      count,
      share_pct: Math.round((count / totalCatCount) * 100),
    }));

  const totalHours = Math.round((activeSeconds / 3600) * 10) / 10;
  const totalMinutes = Math.round(activeSeconds / 60);
  const avgSessionMinutes = opensCount > 0 ? Math.max(1, Math.round(totalMinutes / opensCount)) : 0;
  const onTimeRate =
    withDeadline > 0 ? Math.round((onTimeCount / withDeadline) * 100) : tasksCompleted > 0 ? 100 : 0;

  // 7. Work Persona Archetype derived from actual rhythm & behavior
  const totalSocialScore = messagesSent + commentsWritten + totalReactionsReceived;
  let persona: {
    id: string;
    title: string;
    emoji: string;
    tagline: string;
    traits: string[];
  };
  if (hasRhythmData && primeHour >= 5 && primeHour <= 9) {
    persona = {
      id: "dawn_strategist",
      title: "Dawn Strategist",
      emoji: "🌅",
      tagline: "Memulai hari lebih awal dan menyusun ritme kerja sebelum jam sibuk tim dimulai.",
      traits: [
        `Puncak fokus pukul ${pad2(primeHour)}:00 WIB`,
        `${onTimeRate}% ketepatan tenggat`,
        `${personalActiveDays.size} hari aktif tercatat`,
      ],
    };
  } else if (hasRhythmData && (primeHour >= 20 || primeHour <= 3)) {
    persona = {
      id: "midnight_architect",
      title: "Midnight Architect",
      emoji: "🌙",
      tagline: "Fokus terdalammu justru bersinar di jam hening untuk menuntaskan detail penting.",
      traits: [
        `Jam puncak ${pad2(primeHour)}:00 WIB`,
        `${tasksCompleted} tugas dituntaskan`,
        `${checkpointsDone} checkpoint terselesaikan`,
      ],
    };
  } else if (tasksCompleted >= 3 && onTimeRate >= 85) {
    persona = {
      id: "lightning_closer",
      title: "Lightning Closer",
      emoji: "⚡",
      tagline: "Cepat, presisi, dan selalu menjaga tenggat waktu tetap aman tanpa drama.",
      traits: [
        `${onTimeRate}% tepat waktu`,
        `${tasksCompleted} tugas tuntas`,
        fastestTask ? `Rekor tercepat ${fastestTask.duration_label}` : `${checkpointsDone} checkpoint`,
      ],
    };
  } else if (totalSocialScore >= 15) {
    persona = {
      id: "synergy_weaver",
      title: "Synergy Weaver",
      emoji: "🤝",
      tagline: "Penggerak komunikasi yang membuat koordinasi dan diskusi tim selalu cair.",
      traits: [
        `${messagesSent} pesan terkirim`,
        `${commentsWritten} komentar diskusi`,
        `${totalReactionsReceived} apresiasi diterima`,
      ],
    };
  } else if (opensCount >= 5 || streak.days >= 3) {
    persona = {
      id: "always_on_captain",
      title: "Always-On Captain",
      emoji: "🧭",
      tagline: "Konsisten hadir memantau progres dan menjaga momentum aslispace tetap hidup.",
      traits: [
        `${opensCount}× buka aslispace`,
        `${streak.days} hari streak terpanjang`,
        `${formatHoursDecimalId(totalHours)} jam waktu aktif`,
      ],
    };
  } else {
    persona = {
      id: "steady_anchor",
      title: "Steady Anchor",
      emoji: "🛡️",
      tagline: "Eksekusi tenang, rapi, dan menjadi sandaran stabil bagi tim sepanjang kuartal.",
      traits: [
        `${formatHoursDecimalId(totalHours)} jam di aslispace`,
        `${tasksTouched} tugas diikuti`,
        `${meetingsAttended} rapat dihadiri`,
      ],
    };
  }

  // 8. Kudos & Reactions Received aggregation
  const topEmojisReceived = Array.from(receivedEmojiCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([emoji, count]) => ({ emoji, count }));

  const topSupporters = Array.from(supporterCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([uid, count]) => {
      const u = userLookup.get(uid);
      return u ? { user: slimUser(u), count } : null;
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  // 9. Business Highlights (Meetings + Sales / Client Deliverables)
  const meetingHours = Math.round((totalMeetingMinutes / 60) * 10) / 10;
  const businessHighlights = {
    meetings_count: meetingsAttended,
    meeting_minutes: totalMeetingMinutes,
    meeting_hours: meetingHours,
    meeting_hours_label: formatHoursDecimalId(meetingHours),
    avg_meeting_minutes: meetingsAttended > 0 ? Math.round(totalMeetingMinutes / meetingsAttended) : 0,
    has_sales_deals: dealsTouched > 0,
    deals_touched: dealsTouched,
    deals_won: dealsWon,
    pipeline_value: pipelineValue,
    won_value: wonValue,
    active_brands_count: brandCounts.size,
    deliverables_completed: tasksCompleted,
    top_brands_preview: topBrands.slice(0, 3).map((b) => b.name),
  };

  // 10. Mini Interactive Quiz before revealing exact stats
  const buildQuiz = () => {
    if (totalHours >= 1) {
      const realVal = totalHours;
      const optLow = Math.max(0.5, Math.round(realVal * 0.55 * 10) / 10);
      const optHigh = Math.round((realVal * 1.55 + 1.2) * 10) / 10;
      const rawOpts = [
        { label: `${formatHoursDecimalId(optLow)} jam`, value: optLow, correct: false },
        { label: `${formatHoursDecimalId(realVal)} jam`, value: realVal, correct: true },
        { label: `${formatHoursDecimalId(optHigh)} jam`, value: optHigh, correct: false },
      ];
      // Deterministic shuffle based on userId + quarterKey so it feels fresh per user
      const seed = (myId + targetKey).split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
      const shift = seed % 3;
      const rotated = [rawOpts[shift], rawOpts[(shift + 1) % 3], rawOpts[(shift + 2) % 3]];
      return {
        kind: "hours",
        question: `Sebelum angkanya dibuka, tebak total jam aktifmu di aslispace sepanjang ${targetRange.label}:`,
        correct_index: rotated.findIndex((o) => o.correct),
        options: rotated.map((o) => ({ label: o.label })),
        reveal_text: `Tepat! Kamu menghabiskan ${formatHoursDecimalId(realVal)} jam aktif dalam ${opensCount}× buka aslispace.`,
      };
    }
    if (peakWeekdayVal > 0) {
      const alt1 = (peakWeekday + 2) % 5;
      const alt2 = (peakWeekday + 4) % 5;
      const rawOpts = [
        { label: WEEKDAY_FULL_ID[alt1], correct: false },
        { label: WEEKDAY_FULL_ID[peakWeekday], correct: true },
        { label: WEEKDAY_FULL_ID[alt2], correct: false },
      ];
      const seed = (myId + targetKey).split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
      const shift = seed % 3;
      const rotated = [rawOpts[shift], rawOpts[(shift + 1) % 3], rawOpts[(shift + 2) % 3]];
      return {
        kind: "weekday",
        question: `Tebak hari apa kamu paling aktif berkolaborasi di aslispace pada ${targetRange.label}:`,
        correct_index: rotated.findIndex((o) => o.correct),
        options: rotated.map((o) => ({ label: o.label })),
        reveal_text: `Hari ${WEEKDAY_FULL_ID[peakWeekday]} adalah hari dengan ritme aktivitas tertinggimu!`,
      };
    }
    const realOpens = Math.max(1, opensCount);
    const optA = Math.max(1, realOpens + 3);
    const optB = Math.max(2, realOpens + 8);
    const rawOpts = [
      { label: `${realOpens}× buka`, correct: true },
      { label: `${optA}× buka`, correct: false },
      { label: `${optB}× buka`, correct: false },
    ];
    const seed = (myId + targetKey).split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const shift = seed % 3;
    const rotated = [rawOpts[shift], rawOpts[(shift + 1) % 3], rawOpts[(shift + 2) % 3]];
    return {
      kind: "opens",
      question: `Tebak berapa kali kamu membuka aslispace sepanjang ${targetRange.label}:`,
      correct_index: rotated.findIndex((o) => o.correct),
      options: rotated.map((o) => ({ label: o.label })),
      reveal_text: `Tercatat ${opensCount}× buka aslispace dengan total ${formatHoursDecimalId(totalHours)} jam aktif.`,
    };
  };

  // 11. Stored Next-Quarter Personal Resolution
  const savedRes =
    db.wrapped_resolutions &&
    typeof db.wrapped_resolutions === "object" &&
    db.wrapped_resolutions[targetKey] &&
    typeof db.wrapped_resolutions[targetKey] === "object"
      ? db.wrapped_resolutions[targetKey][myId] || null
      : null;

  return {
    user: slimUser(reqUser),
    usage: {
      total_hours: totalHours,
      total_hours_label: formatHoursDecimalId(totalHours),
      total_minutes: totalMinutes,
      active_seconds: activeSeconds,
      opens_count: opensCount,
      active_days_count: personalActiveDays.size,
      avg_session_minutes: avgSessionMinutes,
      source: usageSource,
    },
    persona,
    best_moments: {
      fastest_task: fastestTask,
      most_discussed_task: mostDiscussedTask,
    },
    kudos_received: {
      total_received: totalReactionsReceived,
      top_emojis: topEmojisReceived,
      top_supporters: topSupporters,
    },
    business_highlights: businessHighlights,
    quiz: buildQuiz(),
    resolution: savedRes
      ? {
          focus_tags: Array.isArray(savedRes.focus_tags) ? savedRes.focus_tags.map(String) : [],
          note: String(savedRes.note || ""),
          updated_at: savedRes.updated_at || null,
        }
      : { focus_tags: [], note: "", updated_at: null },
    tasks: {
      total_touched: tasksTouched,
      completed: tasksCompleted,
      prev_completed: prevCompleted,
      completed_delta: pctDelta(tasksCompleted, prevCompleted),
      checkpoints_done: checkpointsDone,
      on_time_rate: onTimeRate,
      on_time_count: onTimeCount,
      with_deadline_count: withDeadline,
      fastest_task: fastestTask,
      top_brands: topBrands,
      top_categories: topCategories,
    },
    hardest_tasks: hardestTasks,
    rhythm: {
      prime_hour: primeHour,
      prime_hour_label: primeHourLabel,
      hourly_distribution: hourlyWeights.map((value, hour) => ({
        hour,
        label: `${pad2(hour)}:00`,
        value,
      })),
      peak_weekday: peakWeekday,
      peak_weekday_label: peakWeekdayLabel,
      weekday_distribution: weekdayWeights.map((value, idx) => ({
        idx,
        short: WEEKDAY_SHORT_ID[idx],
        full: WEEKDAY_FULL_ID[idx],
        value,
      })),
      longest_streak_days: streak.days,
      streak_range_label: streak.range_label,
    },
    communication: {
      top_contacts: topContacts,
      messages_sent: messagesSent,
      meetings_attended: meetingsAttended,
      comments_written: commentsWritten,
      reactions_given: reactionsGiven,
    },
    my_award: myAward || null,
  };
}

export function registerQuarterlyWrappedRoutes(app: Express, deps: QuarterlyWrappedDeps) {
  const { db, getReqUser, saveDbToFile, getWrappedBannerUrl } = deps;

  // Lightweight per-user app open & active-seconds telemetry endpoint
  app.post("/api/wrapped/usage-ping", (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) {
      return res.status(401).json({ detail: "Autentikasi diperlukan." });
    }
    const uid = String(reqUser.user_id);
    const rawDelta = Number(req.body?.delta_seconds || 0);
    const deltaSeconds = Number.isFinite(rawDelta) ? Math.max(0, Math.min(300, Math.round(rawDelta))) : 0;
    const isNewOpen = Boolean(req.body?.is_new_open);

    if (!isNewOpen && deltaSeconds <= 0) {
      return res.json({ ok: true, skipped: true });
    }

    const nowMs = Date.now();
    const nowJkt = getJakartaParts(new Date(nowMs));
    const quarterKey = formatQuarterKey(nowJkt.year, getQuarterFromMonth(nowJkt.month));
    const todayYmd = getJakartaYmd(nowMs);
    const weekdayIdx = getJakartaWeekdayIdx(nowMs);

    if (!db.wrapped_usage_stats || typeof db.wrapped_usage_stats !== "object") {
      db.wrapped_usage_stats = {};
    }
    if (!db.wrapped_usage_stats[quarterKey] || typeof db.wrapped_usage_stats[quarterKey] !== "object") {
      db.wrapped_usage_stats[quarterKey] = {};
    }
    const existing = db.wrapped_usage_stats[quarterKey][uid] || {
      opens: 0,
      active_seconds: 0,
      active_days: [],
      hourly_buckets: new Array(24).fill(0),
      weekday_buckets: new Array(7).fill(0),
      last_ping_at: null,
    };

    if (!Array.isArray(existing.hourly_buckets) || existing.hourly_buckets.length !== 24) {
      existing.hourly_buckets = new Array(24).fill(0);
    }
    if (!Array.isArray(existing.weekday_buckets) || existing.weekday_buckets.length !== 7) {
      existing.weekday_buckets = new Array(7).fill(0);
    }
    if (!Array.isArray(existing.active_days)) {
      existing.active_days = [];
    }

    if (isNewOpen) {
      existing.opens = Number(existing.opens || 0) + 1;
    } else if (Number(existing.opens || 0) === 0 && deltaSeconds > 0) {
      existing.opens = 1;
    }

    existing.active_seconds = Number(existing.active_seconds || 0) + deltaSeconds;
    if (!existing.active_days.includes(todayYmd)) {
      existing.active_days.push(todayYmd);
      if (existing.active_days.length > 120) {
        existing.active_days = existing.active_days.slice(-120);
      }
    }
    if (deltaSeconds > 0) {
      existing.hourly_buckets[nowJkt.hour] = (Number(existing.hourly_buckets[nowJkt.hour]) || 0) + deltaSeconds;
      existing.weekday_buckets[weekdayIdx] = (Number(existing.weekday_buckets[weekdayIdx]) || 0) + deltaSeconds;
    }
    existing.last_ping_at = new Date(nowMs).toISOString();

    db.wrapped_usage_stats[quarterKey][uid] = existing;
    saveDbToFile(false);

    return res.json({
      ok: true,
      quarter: quarterKey,
      opens: existing.opens,
      active_hours: Math.round((existing.active_seconds / 3600) * 10) / 10,
    });
  });

  app.get("/api/wrapped/quarterly", (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) {
      return res.status(401).json({ detail: "Autentikasi diperlukan untuk membuka Q-Recap." });
    }

    const nowMs = Date.now();
    const nowJkt = getJakartaParts(new Date(nowMs));
    const currentQ = getQuarterFromMonth(nowJkt.month);
    const currentKey = formatQuarterKey(nowJkt.year, currentQ);
    const latestCompleted = getPreviousQuarter(nowJkt.year, currentQ);
    const hasCompletedSinceStart = quarterOrdinal(latestCompleted.year, latestCompleted.q) >= MIN_QUARTER_ORDINAL;

    // Default to latest completed quarter if >= Q4 2026; otherwise open current in-progress quarter (>= Q4 2026)
    let targetYear = hasCompletedSinceStart ? latestCompleted.year : Math.max(MIN_QUARTER_YEAR, nowJkt.year);
    let targetQ = hasCompletedSinceStart
      ? latestCompleted.q
      : quarterOrdinal(nowJkt.year, currentQ) >= MIN_QUARTER_ORDINAL
      ? currentQ
      : MIN_QUARTER_NUM;

    const rawQuarter = typeof req.query.quarter === "string" ? req.query.quarter.trim().toUpperCase() : "";
    if (rawQuarter) {
      const m = rawQuarter.match(QUARTER_RE);
      if (!m) {
        return res.status(400).json({ detail: "Format kuartal tidak valid. Gunakan format YYYY-Q1 hingga YYYY-Q4." });
      }
      const reqY = Number(m[1]);
      const reqQ = Number(m[2]);
      if (quarterOrdinal(reqY, reqQ) >= MIN_QUARTER_ORDINAL) {
        targetYear = reqY;
        targetQ = reqQ;
      } else {
        targetYear = MIN_QUARTER_YEAR;
        targetQ = MIN_QUARTER_NUM;
      }
    }
    const targetKey = formatQuarterKey(targetYear, targetQ);
    const targetRange = getQuarterRangeMs(targetYear, targetQ);
    const prevQ = getPreviousQuarter(targetYear, targetQ);
    const prevRange = getQuarterRangeMs(prevQ.year, prevQ.q);
    const nextQ = getNextQuarter(targetYear, targetQ);

    // Explicit data capture date range in WIB (capped at today for in-progress quarter)
    const captureStartYmd = getJakartaYmd(targetRange.startMs);
    const captureEndMs =
      targetKey === currentKey
        ? Math.max(targetRange.startMs, Math.min(nowMs, targetRange.endMs))
        : targetRange.endMs;
    const captureEndYmd = getJakartaYmd(captureEndMs);
    const dataRangeLabel = `${formatYmdShortId(captureStartYmd)} – ${formatYmdShortId(captureEndYmd)}`;

    // Build rolling archive list: starts at Q4 2026, max 3 most recent quarters
    const availableQuarters: Array<{
      key: string;
      label: string;
      range_label: string;
      is_current: boolean;
      is_latest_completed: boolean;
    }> = [];
    {
      let cy = nowJkt.year;
      let cq = currentQ;
      for (let i = 0; i < MAX_AVAILABLE_QUARTERS; i++) {
        if (quarterOrdinal(cy, cq) < MIN_QUARTER_ORDINAL) break;
        const k = formatQuarterKey(cy, cq);
        const r = getQuarterRangeMs(cy, cq);
        availableQuarters.push({
          key: k,
          label: i === 0 ? `${r.label} (Berjalan)` : r.label,
          range_label: r.rangeLabel,
          is_current: i === 0,
          is_latest_completed: hasCompletedSinceStart && k === latestCompleted.key,
        });
        const prev = getPreviousQuarter(cy, cq);
        cy = prev.year;
        cq = prev.q;
      }
      if (availableQuarters.length === 0) {
        const r = getQuarterRangeMs(MIN_QUARTER_YEAR, MIN_QUARTER_NUM);
        const k = formatQuarterKey(MIN_QUARTER_YEAR, MIN_QUARTER_NUM);
        availableQuarters.push({
          key: k,
          label: `${r.label} (Berjalan)`,
          range_label: r.rangeLabel,
          is_current: true,
          is_latest_completed: false,
        });
      }
    }

    // Lookup maps
    const labelMap = new Map<string, string>();
    for (const l of Array.isArray(db.labels) ? db.labels : []) {
      if (l?.id && l?.name) labelMap.set(String(l.id), String(l.name).trim());
    }
    const boardMap = new Map<string, any>();
    for (const b of Array.isArray(db.boards) ? db.boards : []) {
      if (b?.id) boardMap.set(String(b.id), b);
    }

    // Group active human users by division (never fall back to "Umum"; use workspace brand name)
    const wsBrandName = String(db.workspace?.brand_name || db.workspace?.name || "Aslispace").trim() || "Aslispace";
    const activeHumans = (Array.isArray(db.users) ? db.users : []).filter(isActiveHumanUser);
    const divisionsMap = new Map<string, any[]>();
    for (const u of activeHumans) {
      const divName = normalizeDivisionName(u.department || u.division, wsBrandName);
      const list = divisionsMap.get(divName) || [];
      list.push(u);
      divisionsMap.set(divName, list);
    }

    const myDivision = normalizeDivisionName(reqUser.department || reqUser.division, wsBrandName);
    const myDivisionMembers = divisionsMap.get(myDivision) || [reqUser];
    const myFamily = detectDivisionFamily(myDivision);

    // Compute current & previous quarter metrics for user's own division
    const currentDivMetrics = collectQuarterMetricsForDivision(
      db,
      myDivisionMembers,
      targetRange.startMs,
      targetRange.endMs,
      labelMap,
      boardMap,
      targetKey
    );
    const prevDivMetrics = collectQuarterMetricsForDivision(
      db,
      myDivisionMembers,
      prevRange.startMs,
      prevRange.endMs,
      labelMap,
      boardMap,
      prevQ.key
    );

    const statsList = Array.from(currentDivMetrics.statsMap.values());
    const totalCheckpoints = statsList.reduce((s, st) => s + st.checkpointsDone, 0);
    const prevTotalCheckpoints = Array.from(prevDivMetrics.statsMap.values()).reduce(
      (s, st) => s + st.checkpointsDone,
      0
    );
    const totalMessages = statsList.reduce((s, st) => s + st.messagesSent, 0);

    // Top projects & brands for Slide 2
    const topProjects = Array.from(currentDivMetrics.projectCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([name, count]) => ({ name, count }));

    const topBrands = Array.from(currentDivMetrics.brandCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, count]) => ({ name, count }));

    const topItemTypes = Array.from(currentDivMetrics.itemTypeCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, count]) => ({ name, count }));

    // Division MVP Leaderboard (Top 5 contributors with transparent score breakdown)
    const mvpLeaderboard = [...statsList]
      .sort(
        (a, b) =>
          b.totalPoints - a.totalPoints ||
          b.tasksCompleted - a.tasksCompleted ||
          String(a.user.name).localeCompare(String(b.user.name))
      )
      .slice(0, 5)
      .map((st, idx) => ({
        rank: idx + 1,
        user: slimUser(st.user),
        points: st.totalPoints,
        tasks_completed: st.tasksCompleted,
        on_time_rate: st.onTimeRate,
        checkpoints_done: st.checkpointsDone,
        unique_brands: st.uniqueBrands.size,
        unique_types: st.uniqueItemTypes.size,
        score_breakdown: st.scoreBreakdown,
      }));

    // Build inclusive 100%-coverage awards for ALL members in the division
    const memberAwards = buildInclusiveMemberAwards(statsList);

    // Personal highlight for the logged-in user
    const myStats = currentDivMetrics.statsMap.get(String(reqUser.user_id)) || createEmptyMemberStats(reqUser);
    const myAward =
      memberAwards.find((a) => a.winner.user_id === String(reqUser.user_id)) || memberAwards[0] || null;
    const myRankIndex = [...statsList]
      .sort((a, b) => b.totalPoints - a.totalPoints || b.tasksCompleted - a.tasksCompleted)
      .findIndex((st) => String(st.user.user_id) === String(reqUser.user_id));

    const myHighlight = {
      user: slimUser(reqUser),
      rank_in_division: myRankIndex >= 0 ? myRankIndex + 1 : 1,
      total_in_division: myDivisionMembers.length,
      points: myStats.totalPoints,
      tasks_completed: myStats.tasksCompleted,
      on_time_rate: myStats.onTimeRate,
      checkpoints_done: myStats.checkpointsDone,
      active_weeks: myStats.activeWeeks.size,
      unique_brands: myStats.uniqueBrands.size,
      unique_types: myStats.uniqueItemTypes.size,
      award: myAward
        ? {
            id: myAward.id,
            title: myAward.title,
            tagline: myAward.tagline,
            headline_metric: myAward.headline_metric,
          }
        : null,
    };

    // Duo Paling Kompak (collaboration graph inside user's division)
    const userById = new Map<string, any>();
    for (const u of myDivisionMembers) userById.set(String(u.user_id), u);

    const allPairKeys = new Set<string>([
      ...Array.from(currentDivMetrics.pairSharedTasks.keys()),
      ...Array.from(currentDivMetrics.pairChatCounts.keys()),
    ]);

    const duoCandidates = Array.from(allPairKeys)
      .map((key) => {
        const [idA, idB] = key.split("|");
        const uA = userById.get(idA);
        const uB = userById.get(idB);
        if (!uA || !uB) return null;
        const shared = currentDivMetrics.pairSharedTasks.get(key) || { count: 0, titles: [] };
        const chatCount = currentDivMetrics.pairChatCounts.get(key) || 0;
        const synergyScore = Math.round(shared.count * 10 + Math.min(chatCount, 120) * 1.5);
        if (synergyScore <= 0) return null;
        return {
          pair_key: key,
          members: [slimUser(uA), slimUser(uB)],
          synergy_score: synergyScore,
          shared_tasks: shared.count,
          chat_exchanges: chatCount,
          sample_tasks: shared.titles,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.synergy_score - a.synergy_score || b.shared_tasks - a.shared_tasks);

    const topDuo = duoCandidates[0] || null;
    const runnerUpDuos = duoCandidates.slice(1, 3);

    // Cross-Division Standings + Workspace-Wide App-Open Intensity Ranking
    const allMemberUsageEntries: Array<{
      user: any;
      opens: number;
      activeSeconds: number;
      activeDays: number;
      source: UsageSourceKind;
    }> = [];
    const usageQuarterBucketAll =
      db.wrapped_usage_stats &&
      typeof db.wrapped_usage_stats === "object" &&
      db.wrapped_usage_stats[targetKey] &&
      typeof db.wrapped_usage_stats[targetKey] === "object"
        ? db.wrapped_usage_stats[targetKey]
        : null;

    const allDivisionsStandings = Array.from(divisionsMap.entries())
      .map(([divName, members]) => {
        const m =
          divName === myDivision
            ? currentDivMetrics
            : collectQuarterMetricsForDivision(
                db,
                members,
                targetRange.startMs,
                targetRange.endMs,
                labelMap,
                boardMap,
                targetKey
              );
        const mList = Array.from(m.statsMap.values());
        for (const st of mList) {
          const uid = String(st.user.user_id);
          const trackedRec = usageQuarterBucketAll ? usageQuarterBucketAll[uid] : null;
          const activeDaysSet = new Set<string>();
          if (Array.isArray(trackedRec?.active_days)) {
            for (const d of trackedRec.active_days) activeDaysSet.add(String(d));
          }
          for (const ts of st.activityTimestamps) {
            activeDaysSet.add(getJakartaYmd(ts));
          }
          allMemberUsageEntries.push({
            user: st.user,
            opens: st.appOpens || 0,
            activeSeconds: st.activeSeconds || 0,
            activeDays: activeDaysSet.size,
            source: st.usageSource || "estimated",
          });
        }
        const totalPts = mList.reduce((s, st) => s + st.totalPoints, 0);
        const checkpoints = mList.reduce((s, st) => s + st.checkpointsDone, 0);
        const leadMember =
          [...mList].sort((a, b) => b.totalPoints - a.totalPoints)[0]?.user || members[0];
        return {
          division: divName,
          family: detectDivisionFamily(divName),
          is_my_division: divName === myDivision,
          member_count: members.length,
          points: totalPts,
          tasks_completed: m.tasksCompletedCount,
          on_time_rate: m.divOnTimeRate,
          checkpoints_done: checkpoints,
          representative: leadMember ? slimUser(leadMember) : null,
          score_breakdown: [
            { label: "Tugas tuntas", value: `${m.tasksCompletedCount} tugas`, points: m.tasksCompletedCount * 10 },
            { label: "Ketepatan waktu", value: `${m.divOnTimeRate}%`, points: Math.round(m.divOnTimeRate * 0.5) },
            { label: "Checkpoint selesai", value: `${checkpoints} tahap`, points: checkpoints * 3 },
            { label: "Jumlah personel", value: `${members.length} anggota`, points: 0 },
          ],
        };
      })
      .sort((a, b) => b.points - a.points || b.tasks_completed - a.tasks_completed || a.division.localeCompare(b.division))
      .map((row, idx) => ({
        rank: idx + 1,
        ...row,
      }));

    // Division Spotlight (unique per division family)
    const divisionSpotlight = buildDivisionSpotlight(
      db,
      myDivision,
      myFamily,
      reqUser,
      currentDivMetrics,
      myDivisionMembers,
      targetRange.startMs,
      targetRange.endMs
    );

    // Strictly user-scoped personal Wrapped analytics
    const personalWrapped = buildPersonalWrapped(
      db,
      reqUser,
      targetKey,
      targetRange,
      prevRange,
      myAward,
      labelMap,
      boardMap,
      activeHumans
    );

    // Sync logged-in user's exact personal usage into workspace-open ranking for 100% consistency
    const myUsageEntry = allMemberUsageEntries.find(
      (e) => String(e.user.user_id) === String(reqUser.user_id)
    );
    if (myUsageEntry) {
      myUsageEntry.opens = Math.max(myUsageEntry.opens, personalWrapped.usage.opens_count || 0);
      myUsageEntry.activeSeconds = Math.max(
        myUsageEntry.activeSeconds,
        personalWrapped.usage.active_seconds || 0
      );
      myUsageEntry.activeDays = Math.max(
        myUsageEntry.activeDays,
        personalWrapped.usage.active_days_count || 0
      );
      myUsageEntry.source = personalWrapped.usage.source;
    } else {
      allMemberUsageEntries.push({
        user: reqUser,
        opens: personalWrapped.usage.opens_count || 0,
        activeSeconds: personalWrapped.usage.active_seconds || 0,
        activeDays: personalWrapped.usage.active_days_count || 0,
        source: personalWrapped.usage.source,
      });
    }

    const sortedOpeners = [...allMemberUsageEntries].sort(
      (a, b) =>
        b.opens - a.opens ||
        b.activeSeconds - a.activeSeconds ||
        b.activeDays - a.activeDays ||
        String(a.user.name || "").localeCompare(String(b.user.name || ""))
    );
    const totalWorkspaceMembers = Math.max(1, sortedOpeners.length);
    const myOpenRankIdx = sortedOpeners.findIndex(
      (e) => String(e.user.user_id) === String(reqUser.user_id)
    );
    const myOpenRank = myOpenRankIdx >= 0 ? myOpenRankIdx + 1 : 1;
    const myOpenEntry = sortedOpeners[myOpenRankIdx >= 0 ? myOpenRankIdx : 0];
    const leaderEntry = sortedOpeners[0] || myOpenEntry;
    const percentileTop = Math.max(
      1,
      Math.min(100, Math.round((myOpenRank / totalWorkspaceMembers) * 100))
    );
    const tierLabel =
      myOpenRank === 1
        ? "Peringkat #1 · Always-On Captain"
        : percentileTop <= 15
        ? `Top ${percentileTop}% Paling Aktif`
        : percentileTop <= 35
        ? `Top ${percentileTop}% Intensitas Tinggi`
        : "Aktif & Terhubung Rutin";

    const topOpeners = sortedOpeners.slice(0, 5).map((entry, idx) => {
      const hours = Math.round((entry.activeSeconds / 3600) * 10) / 10;
      const hoursLabel = formatHoursDecimalId(hours);
      const avgMin = entry.opens > 0 ? Math.max(1, Math.round(entry.activeSeconds / 60 / entry.opens)) : 0;
      return {
        rank: idx + 1,
        user: slimUser(entry.user),
        opens_count: entry.opens,
        total_hours: hours,
        total_hours_label: hoursLabel,
        active_days_count: entry.activeDays,
        avg_session_minutes: avgMin,
        is_me: String(entry.user.user_id) === String(reqUser.user_id),
        breakdown: [
          { label: "Frekuensi buka aslispace", value: `${entry.opens}× buka`, points: 0 },
          { label: "Total waktu aktif", value: `${hoursLabel} jam`, points: 0 },
          { label: "Hari aktif berbeda", value: `${entry.activeDays} hari`, points: 0 },
          { label: "Rata-rata durasi sesi", value: avgMin > 0 ? `${avgMin} menit` : "—", points: 0 },
        ],
      };
    });

    const myOpenHours = Math.round(((myOpenEntry?.activeSeconds || 0) / 3600) * 10) / 10;
    const leaderHours = Math.round(((leaderEntry?.activeSeconds || 0) / 3600) * 10) / 10;

    const workspaceOpenRanking = {
      my_rank: myOpenRank,
      total_members: totalWorkspaceMembers,
      percentile_top: percentileTop,
      tier_label: tierLabel,
      my_opens: myOpenEntry?.opens || 0,
      my_hours: myOpenHours,
      my_hours_label: formatHoursDecimalId(myOpenHours),
      my_active_days: myOpenEntry?.activeDays || 0,
      is_top_one: myOpenRank === 1,
      gap_to_first_opens: Math.max(0, (leaderEntry?.opens || 0) - (myOpenEntry?.opens || 0)),
      leader: leaderEntry
        ? {
            user: slimUser(leaderEntry.user),
            opens_count: leaderEntry.opens,
            total_hours: leaderHours,
            total_hours_label: formatHoursDecimalId(leaderHours),
          }
        : null,
      top_openers: topOpeners,
    };

    // Check if current quarter has data when requested quarter is empty (helpful UI hint)
    const hasActivityInQuarter =
      personalWrapped.usage.opens_count > 0 ||
      personalWrapped.tasks.total_touched > 0 ||
      personalWrapped.communication.messages_sent > 0 ||
      currentDivMetrics.tasksTouchedCount > 0 ||
      totalCheckpoints > 0 ||
      totalMessages > 0 ||
      mvpLeaderboard.some((m) => m.points > 0);

    // Seen state for auto-popup guard
    const dbUser = (Array.isArray(db.users) ? db.users : []).find(
      (u: any) => u && String(u.user_id) === String(reqUser.user_id)
    );
    const seenQuarters: string[] = Array.isArray(dbUser?.seen_wrapped_quarters)
      ? dbUser.seen_wrapped_quarters.map(String)
      : [];

    const myDivStanding = allDivisionsStandings.find((d) => d.is_my_division);
    const wrappedBannerUrl = typeof getWrappedBannerUrl === "function" ? String(getWrappedBannerUrl() || "") : "";

    const isFirst10DaysOfQuarter = (nowJkt.month - 1) % 3 === 0 && nowJkt.day >= 1 && nowJkt.day <= 10;
    const isLaunchWindow = isFirst10DaysOfQuarter && hasCompletedSinceStart;

    return res.json({
      quarter_meta: {
        key: targetKey,
        year: targetYear,
        quarter: targetQ,
        label: targetRange.label,
        range_label: targetRange.rangeLabel,
        data_range_start_ymd: captureStartYmd,
        data_range_end_ymd: captureEndYmd,
        data_range_label: dataRangeLabel,
        is_current: targetKey === currentKey,
        is_latest_completed: hasCompletedSinceStart && targetKey === latestCompleted.key,
        latest_completed_key: hasCompletedSinceStart ? latestCompleted.key : null,
        current_quarter_key: currentKey,
        previous_key: prevQ.key,
        previous_label: prevRange.label,
        next_quarter_key: nextQ.key,
        next_quarter_label: nextQ.label,
        is_launch_window: isLaunchWindow,
        launch_window_days_left: isLaunchWindow ? Math.max(0, 10 - nowJkt.day + 1) : 0,
      },
      available_quarters: availableQuarters,
      seen_wrapped_quarters: seenQuarters,
      should_auto_open: isLaunchWindow && !seenQuarters.includes(latestCompleted.key),
      has_activity: hasActivityInQuarter,
      workspace_name: String(db.workspace?.brand_name || db.workspace?.name || "aslispace"),
      wrapped_banner_url: wrappedBannerUrl,
      personal_wrapped: personalWrapped,
      workspace_open_ranking: workspaceOpenRanking,
      division_summary: {
        division_name: myDivision,
        family: myFamily,
        member_count: myDivisionMembers.length,
        rank_overall: myDivStanding?.rank || 1,
        total_divisions: allDivisionsStandings.length,
        tasks_completed: currentDivMetrics.tasksCompletedCount,
        tasks_completed_prev: prevDivMetrics.tasksCompletedCount,
        tasks_completed_delta: pctDelta(
          currentDivMetrics.tasksCompletedCount,
          prevDivMetrics.tasksCompletedCount
        ),
        tasks_touched: currentDivMetrics.tasksTouchedCount,
        on_time_rate: currentDivMetrics.divOnTimeRate,
        on_time_rate_prev: prevDivMetrics.divOnTimeRate,
        on_time_rate_delta: currentDivMetrics.divOnTimeRate - prevDivMetrics.divOnTimeRate,
        checkpoints_done: totalCheckpoints,
        checkpoints_done_prev: prevTotalCheckpoints,
        checkpoints_done_delta: pctDelta(totalCheckpoints, prevTotalCheckpoints),
        total_messages: totalMessages,
        unique_brands_count: currentDivMetrics.brandCounts.size,
        unique_types_count: currentDivMetrics.itemTypeCounts.size,
        top_projects: topProjects,
        top_brands: topBrands,
        top_item_types: topItemTypes,
      },
      division_spotlight: divisionSpotlight,
      all_divisions_standings: allDivisionsStandings,
      mvp_leaderboard: mvpLeaderboard,
      my_highlight: myHighlight,
      top_duo: topDuo,
      runner_up_duos: runnerUpDuos,
      member_awards: memberAwards,
      team_tribute: {
        division_name: myDivision,
        member_count: myDivisionMembers.length,
        members: myDivisionMembers.map(slimUser),
        headline: `Terima kasih sudah berjuang sejauh ini, ${String(reqUser.name || "Kamu").trim().split(/\s+/)[0]}!`,
        message: `Terima kasih sudah berjuang di ${targetRange.label} — teruslah melaju bersama ${wsBrandName}!`,
      },
    });
  });

  app.post("/api/wrapped/mark-seen", (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) {
      return res.status(401).json({ detail: "Autentikasi diperlukan." });
    }
    const rawQuarter = String(req.body?.quarter || "").trim().toUpperCase();
    if (!QUARTER_RE.test(rawQuarter)) {
      return res.status(400).json({ detail: "Format kuartal tidak valid." });
    }
    const dbUser = (Array.isArray(db.users) ? db.users : []).find(
      (u: any) => u && String(u.user_id) === String(reqUser.user_id)
    );
    if (!dbUser) {
      return res.status(404).json({ detail: "Pengguna tidak ditemukan." });
    }
    const existing: string[] = Array.isArray(dbUser.seen_wrapped_quarters)
      ? dbUser.seen_wrapped_quarters.map(String)
      : [];
    if (!existing.includes(rawQuarter)) {
      existing.push(rawQuarter);
    }
    dbUser.seen_wrapped_quarters = existing.slice(-24);
    saveDbToFile(false);
    return res.json({
      ok: true,
      seen_wrapped_quarters: dbUser.seen_wrapped_quarters,
    });
  });

  app.post("/api/wrapped/resolution", (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) {
      return res.status(401).json({ detail: "Autentikasi diperlukan." });
    }
    const rawQuarter = String(req.body?.quarter || "").trim().toUpperCase();
    if (!QUARTER_RE.test(rawQuarter)) {
      return res.status(400).json({ detail: "Format kuartal tidak valid." });
    }
    const rawTags = Array.isArray(req.body?.focus_tags) ? req.body.focus_tags : [];
    const focusTags = rawTags
      .map((t: any) => String(t || "").trim().slice(0, 60))
      .filter(Boolean)
      .slice(0, 4);
    const note = String(req.body?.note || "").trim().slice(0, 280);

    if (!db.wrapped_resolutions || typeof db.wrapped_resolutions !== "object") {
      db.wrapped_resolutions = {};
    }
    if (!db.wrapped_resolutions[rawQuarter] || typeof db.wrapped_resolutions[rawQuarter] !== "object") {
      db.wrapped_resolutions[rawQuarter] = {};
    }
    const saved = {
      focus_tags: focusTags,
      note,
      updated_at: new Date().toISOString(),
    };
    db.wrapped_resolutions[rawQuarter][String(reqUser.user_id)] = saved;
    saveDbToFile(false);
    return res.json({ ok: true, quarter: rawQuarter, resolution: saved });
  });
}
