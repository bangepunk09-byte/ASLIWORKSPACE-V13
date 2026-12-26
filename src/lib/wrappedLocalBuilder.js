import { readLocalUsageStats } from "../hooks/useAppUsageTracker";

const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;
const MONTH_SHORT_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const WEEKDAY_SHORT_ID = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const WEEKDAY_FULL_ID = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
const QUARTER_RE = /^(\d{4})-Q([1-4])$/;
const MIN_QUARTER_YEAR = 2026;
const MIN_QUARTER_NUM = 4;
const MAX_AVAILABLE_QUARTERS = 3;
const quarterOrdinal = (y, q) => y * 4 + q;
const MIN_QUARTER_ORDINAL = quarterOrdinal(MIN_QUARTER_YEAR, MIN_QUARTER_NUM);

function getJakartaParts(date) {
  const shifted = new Date(date.getTime() + JAKARTA_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
  };
}

function getQuarterFromMonth(month) {
  return Math.floor((month - 1) / 3) + 1;
}

function getPreviousQuarter(year, q) {
  if (q <= 1) return { year: year - 1, q: 4, key: `${year - 1}-Q4` };
  return { year, q: q - 1, key: `${year}-Q${q - 1}` };
}

function getNextQuarter(year, q) {
  const ny = q >= 4 ? year + 1 : year;
  const nq = q >= 4 ? 1 : q + 1;
  return { year: ny, q: nq, key: `${ny}-Q${nq}`, label: `Q${nq} ${ny}` };
}

function formatYmdShortId(ymd) {
  const parts = String(ymd || "").split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return String(ymd || "");
  const [y, m, d] = parts;
  return `${d} ${MONTH_SHORT_ID[Math.max(0, Math.min(11, m - 1))]} ${y}`;
}

function getQuarterRangeMs(year, q) {
  const startMonth = (q - 1) * 3;
  const endMonth = startMonth + 2;
  const startMs = Date.UTC(year, startMonth, 1, 0, 0, 0, 0) - JAKARTA_OFFSET_MS;
  const endMs = Date.UTC(year, startMonth + 3, 1, 0, 0, 0, 0) - JAKARTA_OFFSET_MS - 1;
  return {
    startMs,
    endMs,
    rangeLabel: `${MONTH_SHORT_ID[startMonth]} – ${MONTH_SHORT_ID[endMonth]} ${year}`,
    label: `Q${q} ${year}`,
  };
}

function parseTs(raw) {
  if (!raw) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  const s = String(raw).trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d, 5, 0, 0, 0);
  }
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? ms : null;
}

function getJakartaYmd(ms) {
  const shifted = new Date(ms + JAKARTA_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getJakartaWeekdayIdx(ms) {
  const shifted = new Date(ms + JAKARTA_OFFSET_MS);
  return (shifted.getUTCDay() + 6) % 7;
}

function formatDurationId(hoursRaw) {
  const hours = Math.max(0, Number(hoursRaw) || 0);
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} menit`;
  if (hours < 24) {
    const rounded = Math.round(hours * 10) / 10;
    return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1).replace(".", ",")} jam`;
  }
  const days = Math.floor(hours / 24);
  const rem = Math.round(hours - days * 24);
  return rem <= 0 || days >= 30 ? `${days} hari` : `${days} hari ${rem} jam`;
}

function formatHoursDecimalId(hoursRaw) {
  const h = Math.max(0, Math.round((Number(hoursRaw) || 0) * 10) / 10);
  return Number.isInteger(h) ? String(h) : h.toFixed(1).replace(".", ",");
}

function pctDelta(cur, prev) {
  if (prev <= 0) return cur > 0 ? 100 : 0;
  return Math.round(((cur - prev) / prev) * 100);
}

function normalizeGroup(raw, fallbackName = "Aslispace") {
  const s = String(raw || "").trim();
  if (!s || s.toLowerCase() === "umum") return fallbackName;
  return s;
}

function slimUser(u, workspaceFallback = "Aslispace") {
  const resolvedAvatar = u?.avatar_url || u?.avatar || u?.picture || null;
  const rawDept = String(u?.department || u?.division || "").trim();
  return {
    user_id: String(u?.user_id || ""),
    name: String(u?.name || "Anggota"),
    avatar: resolvedAvatar,
    avatar_url: resolvedAvatar,
    job_title: String(u?.job_title || u?.role || "Anggota Tim"),
    department: rawDept && rawDept.toLowerCase() !== "umum" ? rawDept : workspaceFallback,
  };
}

function isTaskDone(t) {
  const st = String(t?.status || "").toLowerCase();
  return st === "done" || st === "completed" || st === "selesai" || Boolean(t?.completed_at);
}

function getAssignees(t) {
  const set = new Set();
  if (Array.isArray(t?.assignee_ids)) t.assignee_ids.forEach((id) => id && set.add(String(id)));
  if (t?.assignee_id) set.add(String(t.assignee_id));
  return Array.from(set);
}

function computeStreak(ymdSet) {
  const sorted = Array.from(ymdSet)
    .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s))
    .sort();
  if (!sorted.length) return { days: 0, range_label: "" };
  const toNum = (s) => {
    const [y, m, d] = s.split("-").map(Number);
    return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  };
  let bestLen = 1;
  let bestStart = sorted[0];
  let bestEnd = sorted[0];
  let curLen = 1;
  let curStart = sorted[0];
  let prev = toNum(sorted[0]);
  for (let i = 1; i < sorted.length; i++) {
    const n = toNum(sorted[i]);
    if (n === prev + 1) {
      curLen += 1;
      if (curLen > bestLen) {
        bestLen = curLen;
        bestStart = curStart;
        bestEnd = sorted[i];
      }
    } else if (n > prev + 1) {
      curLen = 1;
      curStart = sorted[i];
    }
    prev = n;
  }
  const fmt = (ymd) => {
    const [y, m, d] = ymd.split("-").map(Number);
    return `${d} ${MONTH_SHORT_ID[Math.max(0, Math.min(11, m - 1))]} ${y}`;
  };
  return {
    days: bestLen,
    range_label: bestStart === bestEnd ? fmt(bestStart) : `${fmt(bestStart)} – ${fmt(bestEnd)}`,
  };
}

/**
 * Builds the exact personal-first Quarterly Wrapped payload from the live client
 * workspace state when the backend room is temporarily unavailable or unhydrated.
 */
export function buildLocalQuarterlyWrapped(ctx = {}, requestedQuarter = "") {
  const me = ctx.me;
  if (!me?.user_id) return null;

  const myId = String(me.user_id);
  const nowMs = Date.now();
  const nowJkt = getJakartaParts(new Date(nowMs));
  const currentQ = getQuarterFromMonth(nowJkt.month);
  const currentKey = `${nowJkt.year}-Q${currentQ}`;
  const latestCompleted = getPreviousQuarter(nowJkt.year, currentQ);
  const hasCompletedSinceStart = quarterOrdinal(latestCompleted.year, latestCompleted.q) >= MIN_QUARTER_ORDINAL;

  let targetYear = hasCompletedSinceStart ? latestCompleted.year : Math.max(MIN_QUARTER_YEAR, nowJkt.year);
  let targetQ = hasCompletedSinceStart
    ? latestCompleted.q
    : quarterOrdinal(nowJkt.year, currentQ) >= MIN_QUARTER_ORDINAL
    ? currentQ
    : MIN_QUARTER_NUM;
  const cleanQ = String(requestedQuarter || "").trim().toUpperCase();
  if (cleanQ && QUARTER_RE.test(cleanQ)) {
    const [, y, q] = cleanQ.match(QUARTER_RE);
    const reqY = Number(y);
    const reqQ = Number(q);
    if (quarterOrdinal(reqY, reqQ) >= MIN_QUARTER_ORDINAL) {
      targetYear = reqY;
      targetQ = reqQ;
    } else {
      targetYear = MIN_QUARTER_YEAR;
      targetQ = MIN_QUARTER_NUM;
    }
  }
  const targetKey = `${targetYear}-Q${targetQ}`;
  const targetRange = getQuarterRangeMs(targetYear, targetQ);
  const prevQ = getPreviousQuarter(targetYear, targetQ);
  const prevRange = getQuarterRangeMs(prevQ.year, prevQ.q);
  const nextQ = getNextQuarter(targetYear, targetQ);

  const captureStartYmd = getJakartaYmd(targetRange.startMs);
  const captureEndMs =
    targetKey === currentKey
      ? Math.max(targetRange.startMs, Math.min(nowMs, targetRange.endMs))
      : targetRange.endMs;
  const captureEndYmd = getJakartaYmd(captureEndMs);
  const dataRangeLabel = `${formatYmdShortId(captureStartYmd)} – ${formatYmdShortId(captureEndYmd)}`;

  const availableQuarters = [];
  {
    let cy = nowJkt.year;
    let cq = currentQ;
    for (let i = 0; i < MAX_AVAILABLE_QUARTERS; i++) {
      if (quarterOrdinal(cy, cq) < MIN_QUARTER_ORDINAL) break;
      const k = `${cy}-Q${cq}`;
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
      availableQuarters.push({
        key: `${MIN_QUARTER_YEAR}-Q${MIN_QUARTER_NUM}`,
        label: `${r.label} (Berjalan)`,
        range_label: r.rangeLabel,
        is_current: true,
        is_latest_completed: false,
      });
    }
  }

  const allUsers = (Array.isArray(ctx.users) ? ctx.users : []).filter(
    (u) => u?.user_id && !u.is_bot && u.role !== "assistant" && u.user_id !== "user_circle_assistant"
  );
  if (!allUsers.some((u) => String(u.user_id) === myId)) allUsers.unshift(me);
  const userMap = new Map(allUsers.map((u) => [String(u.user_id), u]));

  const workspaceBrandName =
    String(ctx.workspace?.brand_name || ctx.workspace?.name || "Aslispace").trim() || "Aslispace";
  const myDivision = normalizeGroup(me.department || me.division, workspaceBrandName);
  const myDivisionMembers = allUsers.filter(
    (u) => normalizeGroup(u.department || u.division, workspaceBrandName) === myDivision
  );
  if (!myDivisionMembers.length) myDivisionMembers.push(me);

  const tasks = (Array.isArray(ctx.tasks) ? ctx.tasks : []).filter(
    (t) => t && !t.deleted && !t.trashed && !t.sales_trashed
  );
  const meetings = Array.isArray(ctx.meetings) ? ctx.meetings : [];

  const { startMs, endMs } = targetRange;
  const nowCapMs = Math.min(Date.now(), endMs);

  let tasksTouched = 0;
  let tasksCompleted = 0;
  let prevCompleted = 0;
  let checkpointsDone = 0;
  let withDeadline = 0;
  let onTimeCount = 0;
  let commentsWritten = 0;
  const activeDays = new Set();
  const hourly = new Array(24).fill(0);
  const weekday = new Array(7).fill(0);
  const timestamps = [];
  const brandCounts = new Map();
  const categoryCounts = new Map();
  const contactMap = new Map();
  let fastestTask = null;
  let mostDiscussedTask = null;
  const hardestCandidates = [];

  const recordEv = (ms) => {
    if (ms === null || ms < startMs || ms > endMs) return;
    timestamps.push(ms);
    activeDays.add(getJakartaYmd(ms));
    hourly[getJakartaParts(new Date(ms)).hour] += 1;
    weekday[getJakartaWeekdayIdx(ms)] += 1;
  };

  const addContact = (oid, field, delta = 1) => {
    if (!oid || oid === myId || !userMap.has(oid)) return;
    const cur = contactMap.get(oid) || { dmMessages: 0, sharedTasks: 0, sharedMeetings: 0 };
    cur[field] += delta;
    contactMap.set(oid, cur);
  };

  for (const t of tasks) {
    const assignees = getAssignees(t);
    const isMine = assignees.includes(myId);
    const cps = Array.isArray(t.checkpoints) ? t.checkpoints : [];
    const comments = Array.isArray(t.comments) ? t.comments : [];
    const actMs = parseTs(t.completed_at) ?? parseTs(t.updated_at) ?? parseTs(t.created_at);
    const createdMs = parseTs(t.created_at);
    const completedMs = parseTs(t.completed_at) ?? actMs;
    const done = isTaskDone(t);

    if (isMine && done && completedMs !== null && completedMs >= prevRange.startMs && completedMs <= prevRange.endMs) {
      prevCompleted += 1;
    }

    for (const c of comments) {
      if (String(c?.user_id || "") !== myId) continue;
      const cMs = parseTs(c?.created_at);
      if (cMs !== null && cMs >= startMs && cMs <= endMs) {
        commentsWritten += 1;
        recordEv(cMs);
      }
    }

    const inQuarter =
      (actMs !== null && actMs >= startMs && actMs <= endMs) ||
      (createdMs !== null && createdMs >= startMs && createdMs <= endMs);
    if (!inQuarter) continue;

    if (isMine) {
      for (const peer of assignees) addContact(peer, "sharedTasks", 1);
      if (t.created_by) addContact(String(t.created_by), "sharedTasks", 1);
      tasksTouched += 1;
      recordEv(actMs ?? createdMs);
      if (t.item_type) {
        const cat = String(t.item_type).trim();
        categoryCounts.set(cat, (categoryCounts.get(cat) || 0) + 1);
      }
      if (Array.isArray(t.labels)) {
        t.labels.forEach((lb) => {
          const name = typeof lb === "string" ? lb : lb?.name;
          if (name) brandCounts.set(name, (brandCounts.get(name) || 0) + 1);
        });
      }

      for (const cp of cps) {
        if (String(cp?.assignee_id || "") === myId && (cp?.completed_at || String(cp?.status || "").toLowerCase() === "done")) {
          checkpointsDone += 1;
        }
      }

      const completedInQ = done && completedMs !== null && completedMs >= startMs && completedMs <= endMs;
      if (completedInQ && completedMs !== null) {
        tasksCompleted += 1;
        const dl = parseTs(t.deadline);
        if (dl !== null) {
          withDeadline += 1;
          if (completedMs <= dl) onTimeCount += 1;
        }
        const startRef = parseTs(t.started_at || t.start_date || t.created_at);
        if (startRef !== null && completedMs > startRef) {
          const dh = (completedMs - startRef) / 3600000;
          if (dh >= 0.08 && dh <= 24 * 60 && (!fastestTask || dh < fastestTask.duration_hours)) {
            fastestTask = {
              id: String(t.id || ""),
              title: String(t.title || "Tugas"),
              duration_hours: Math.round(dh * 10) / 10,
              duration_label: formatDurationId(dh),
              board_name: String(t.department || myDivision),
            };
          }
        }
      }

      const tStart = parseTs(t.started_at || t.start_date || t.created_at) ?? actMs ?? startMs;
      const tEnd = completedInQ && completedMs !== null ? completedMs : Math.max(tStart, actMs ?? nowCapMs);
      const durH = Math.min(24 * 180, Math.max(0.5, (tEnd - tStart) / 3600000));
      const dPts = Math.round(durH);
      const cPts = comments.length * 12;
      const cpPts = cps.length * 18;
      if (comments.length > 0) {
        const partSet = new Set(comments.map((c) => String(c?.user_id || "")).filter(Boolean));
        if (!mostDiscussedTask || comments.length > mostDiscussedTask.comments_count) {
          mostDiscussedTask = {
            id: String(t.id || ""),
            title: String(t.title || "Tanpa Judul"),
            comments_count: comments.length,
            participants_count: Math.max(1, partSet.size),
            board_name: String(t.department || myDivision),
            is_completed: done,
          };
        }
      }

      hardestCandidates.push({
        id: String(t.id || ""),
        title: String(t.title || "Tanpa Judul"),
        status: String(t.status || (done ? "done" : "in_progress")),
        is_completed: done,
        board_name: String(t.department || myDivision),
        brand_name: "",
        priority: String(t.priority || "normal"),
        duration_hours: Math.round(durH * 10) / 10,
        duration_label: formatDurationId(durH),
        comments_count: comments.length,
        checkpoints_count: cps.length,
        toughness_score: Math.max(1, dPts + cPts + cpPts),
        score_parts: { duration_pts: dPts, comments_pts: cPts, checkpoints_pts: cpPts },
      });
    }
  }

  let meetingsAttended = 0;
  let totalMeetingMinutes = 0;
  for (const mt of meetings) {
    const ms = parseTs(mt?.start_time || mt?.date || mt?.created_at);
    if (ms === null || ms < startMs || ms > endMs) continue;
    const set = new Set();
    if (mt.created_by) set.add(String(mt.created_by));
    (Array.isArray(mt.attendee_ids) ? mt.attendee_ids : []).forEach((id) => set.add(String(id)));
    if (set.has(myId)) {
      meetingsAttended += 1;
      const endMt = parseTs(mt.end_time);
      const explicitDur = Number(mt.duration_minutes || mt.duration || 0);
      let durMin = 45;
      if (endMt !== null && endMt > ms) {
        durMin = Math.max(15, Math.min(360, Math.round((endMt - ms) / 60000)));
      } else if (Number.isFinite(explicitDur) && explicitDur >= 10 && explicitDur <= 360) {
        durMin = Math.round(explicitDur);
      }
      totalMeetingMinutes += durMin;
      recordEv(ms);
      set.forEach((peer) => addContact(peer, "sharedMeetings", 1));
    }
  }

  // Merge local real-time usage tracker with historical untracked activity days (zero double-counting)
  const localUsage = readLocalUsageStats(myId, targetKey);
  const trackedOpens = Number(localUsage?.opens || 0);
  const trackedSeconds = Number(localUsage?.active_seconds || 0);
  const trackedDaysSet = new Set(
    Array.isArray(localUsage?.active_days) ? localUsage.active_days.map(String) : []
  );
  trackedDaysSet.forEach((d) => activeDays.add(d));

  if (Array.isArray(localUsage?.hourly_buckets) && localUsage.hourly_buckets.length === 24) {
    for (let h = 0; h < 24; h++) hourly[h] += Math.round((Number(localUsage.hourly_buckets[h]) || 0) / 60);
  }
  if (Array.isArray(localUsage?.weekday_buckets) && localUsage.weekday_buckets.length === 7) {
    for (let w = 0; w < 7; w++) weekday[w] += Math.round((Number(localUsage.weekday_buckets[w]) || 0) / 60);
  }

  let untrackedDaysCount = 0;
  for (const d of activeDays) {
    if (!trackedDaysSet.has(d)) untrackedDaysCount += 1;
  }
  const hasTracked = trackedOpens > 0 || trackedSeconds > 0;
  const estUntrackedOpens = untrackedDaysCount > 0 ? untrackedDaysCount * 2 : 0;
  const estUntrackedSeconds = estUntrackedOpens * 900;

  let opensCount = 0;
  let activeSeconds = 0;
  let usageSource = "estimated";

  if (hasTracked) {
    opensCount = Math.max(1, trackedOpens) + estUntrackedOpens;
    activeSeconds = trackedSeconds + estUntrackedSeconds;
    usageSource = estUntrackedOpens > 0 ? "blended" : "tracked";
  } else if (timestamps.length > 0 || activeDays.size > 0) {
    opensCount = Math.max(1, Math.min(Math.max(timestamps.length, activeDays.size * 2), activeDays.size * 2));
    activeSeconds = opensCount * 900;
    usageSource = "estimated";
  }

  let primeHour = 10;
  let primeVal = -1;
  hourly.forEach((v, h) => {
    if (v > primeVal) {
      primeVal = v;
      primeHour = h;
    }
  });
  let peakWeekday = 0;
  let peakVal = -1;
  weekday.forEach((v, w) => {
    if (v > peakVal) {
      peakVal = v;
      peakWeekday = w;
    }
  });

  const streak = computeStreak(activeDays);
  const totalHours = Math.round((activeSeconds / 3600) * 10) / 10;
  const totalMinutes = Math.round(activeSeconds / 60);
  const onTimeRate = withDeadline > 0 ? Math.round((onTimeCount / withDeadline) * 100) : tasksCompleted > 0 ? 100 : 0;

  const hardestTasks = hardestCandidates
    .sort((a, b) => b.toughness_score - a.toughness_score)
    .slice(0, 5)
    .map((item, idx) => ({ rank: idx + 1, ...item }));

  const topContacts = Array.from(contactMap.entries())
    .map(([uid, c]) => ({
      user: slimUser(userMap.get(uid)),
      interaction_score: c.dmMessages * 2 + c.sharedTasks * 8 + c.sharedMeetings * 6,
      dm_messages: c.dmMessages,
      shared_tasks: c.sharedTasks,
      shared_meetings: c.sharedMeetings,
    }))
    .sort((a, b) => b.interaction_score - a.interaction_score)
    .slice(0, 4)
    .map((item, idx) => ({ rank: idx + 1, ...item }));

  const myAward = {
    id: opensCount >= 1 ? "always_on_captain" : "steady_contributor",
    category: opensCount >= 1 ? "rhythm" : "pillar",
    title: opensCount >= 1 ? "Always-On Captain" : "Steady Contributor",
    tagline:
      opensCount >= 1
        ? "Paling rutin membuka aslispace dan menjaga ritme kehadiran aktif"
        : "Penggerak stabil yang menjaga pekerjaan divisi terus melaju",
    winner: slimUser(me),
    headline_metric:
      opensCount >= 1
        ? `${opensCount}× Buka · ${formatHoursDecimalId(totalHours)} Jam`
        : `${tasksCompleted} Tugas Tuntas`,
    detail_summary: `Kontribusi aktif ${me.name} sepanjang ${targetRange.label} di divisi ${myDivision}.`,
    evidence_items: [
      `${opensCount} kali membuka aplikasi (${formatHoursDecimalId(totalHours)} jam aktif)`,
      `${tasksCompleted} tugas selesai dari ${tasksTouched} tugas ditangani`,
    ],
    runners_up: [],
  };

  const memberAwards = myDivisionMembers.map((u, idx) =>
    String(u.user_id) === myId
      ? myAward
      : {
          id: `pillar_${idx}`,
          category: "pillar",
          title: ["Team Anchor", "Momentum Builder", "Detail Guardian", "Reliable Partner"][idx % 4],
          tagline: "Rekan solid yang menjaga kolaborasi divisi tetap berjalan",
          winner: slimUser(u),
          headline_metric: `Tim ${myDivision}`,
          detail_summary: `Aktif berkontribusi bersama seluruh anggota divisi ${myDivision}.`,
          evidence_items: [`Peran: ${u.job_title || "Anggota Tim"}`],
          runners_up: [],
        }
  );

  const pad2 = (n) => String(n).padStart(2, "0");
  const totalBrand = Array.from(brandCounts.values()).reduce((a, b) => a + b, 0) || 1;
  const totalCat = Array.from(categoryCounts.values()).reduce((a, b) => a + b, 0) || 1;

  // Build Workspace-Open Intensity Ranking across all workspace members
  const peerDaysMap = new Map();
  for (const u of allUsers) {
    peerDaysMap.set(String(u.user_id), new Set());
  }
  for (const t of tasks) {
    const actMs = parseTs(t.completed_at) ?? parseTs(t.updated_at) ?? parseTs(t.created_at);
    if (actMs !== null && actMs >= startMs && actMs <= endMs) {
      const ymd = getJakartaYmd(actMs);
      for (const aid of getAssignees(t)) {
        if (peerDaysMap.has(aid)) peerDaysMap.get(aid).add(ymd);
      }
    }
    const comments = Array.isArray(t.comments) ? t.comments : [];
    for (const c of comments) {
      const cMs = parseTs(c?.created_at);
      const cid = String(c?.user_id || "");
      if (cMs !== null && cMs >= startMs && cMs <= endMs && peerDaysMap.has(cid)) {
        peerDaysMap.get(cid).add(getJakartaYmd(cMs));
      }
    }
  }
  for (const mt of meetings) {
    const ms = parseTs(mt?.start_time || mt?.date || mt?.created_at);
    if (ms === null || ms < startMs || ms > endMs) continue;
    const ymd = getJakartaYmd(ms);
    const attendees = new Set([mt.created_by, ...(Array.isArray(mt.attendee_ids) ? mt.attendee_ids : [])].filter(Boolean).map(String));
    attendees.forEach((uid) => {
      if (peerDaysMap.has(uid)) peerDaysMap.get(uid).add(ymd);
    });
  }

  const openerRows = allUsers
    .map((u) => {
      const uid = String(u.user_id);
      if (uid === myId) {
        return {
          user: u,
          opens: opensCount,
          activeSeconds,
          activeDays: activeDays.size,
        };
      }
      const uLocal = readLocalUsageStats(uid, targetKey);
      const daysSet = peerDaysMap.get(uid) || new Set();
      const uTrackedDays = new Set(Array.isArray(uLocal?.active_days) ? uLocal.active_days.map(String) : []);
      uTrackedDays.forEach((d) => daysSet.add(d));
      let uUntrackedDays = 0;
      daysSet.forEach((d) => {
        if (!uTrackedDays.has(d)) uUntrackedDays += 1;
      });
      const uEstOpens = uUntrackedDays * 2;
      const uEstSecs = uEstOpens * 900;
      const uTrackedOpens = Number(uLocal?.opens || 0);
      const uTrackedSecs = Number(uLocal?.active_seconds || 0);
      const uOpens = uTrackedOpens > 0 ? uTrackedOpens + uEstOpens : uEstOpens;
      const uSecs = uTrackedSecs > 0 ? uTrackedSecs + uEstSecs : uEstSecs;
      return {
        user: u,
        opens: uOpens,
        activeSeconds: uSecs,
        activeDays: daysSet.size,
      };
    })
    .sort(
      (a, b) =>
        b.opens - a.opens ||
        b.activeSeconds - a.activeSeconds ||
        b.activeDays - a.activeDays ||
        String(a.user.name || "").localeCompare(String(b.user.name || ""))
    );

  const totalMembers = Math.max(1, openerRows.length);
  const myOpenRankIdx = openerRows.findIndex((r) => String(r.user.user_id) === myId);
  const myOpenRank = myOpenRankIdx >= 0 ? myOpenRankIdx + 1 : 1;
  const leaderRow = openerRows[0] || { user: me, opens: opensCount, activeSeconds, activeDays: activeDays.size };
  const percentileTop = Math.max(1, Math.min(100, Math.round((myOpenRank / totalMembers) * 100)));
  const tierLabel =
    myOpenRank === 1
      ? "Peringkat #1 · Always-On Captain"
      : percentileTop <= 15
      ? `Top ${percentileTop}% Paling Aktif`
      : percentileTop <= 35
      ? `Top ${percentileTop}% Intensitas Tinggi`
      : "Aktif & Terhubung Rutin";

  const topOpeners = openerRows.slice(0, 5).map((entry, idx) => {
    const hrs = Math.round((entry.activeSeconds / 3600) * 10) / 10;
    const hrsLabel = formatHoursDecimalId(hrs);
    const avgMin = entry.opens > 0 ? Math.max(1, Math.round(entry.activeSeconds / 60 / entry.opens)) : 0;
    return {
      rank: idx + 1,
      user: slimUser(entry.user),
      opens_count: entry.opens,
      total_hours: hrs,
      total_hours_label: hrsLabel,
      active_days_count: entry.activeDays,
      avg_session_minutes: avgMin,
      is_me: String(entry.user.user_id) === myId,
      breakdown: [
        { label: "Frekuensi buka aslispace", value: `${entry.opens}× buka`, points: 0 },
        { label: "Total waktu aktif", value: `${hrsLabel} jam`, points: 0 },
        { label: "Hari aktif berbeda", value: `${entry.activeDays} hari`, points: 0 },
        { label: "Rata-rata durasi sesi", value: avgMin > 0 ? `${avgMin} menit` : "—", points: 0 },
      ],
    };
  });

  const leaderHours = Math.round((leaderRow.activeSeconds / 3600) * 10) / 10;
  const workspaceOpenRanking = {
    my_rank: myOpenRank,
    total_members: totalMembers,
    percentile_top: percentileTop,
    tier_label: tierLabel,
    my_opens: opensCount,
    my_hours: totalHours,
    my_hours_label: formatHoursDecimalId(totalHours),
    my_active_days: activeDays.size,
    is_top_one: myOpenRank === 1,
    gap_to_first_opens: Math.max(0, leaderRow.opens - opensCount),
    leader: {
      user: slimUser(leaderRow.user),
      opens_count: leaderRow.opens,
      total_hours: leaderHours,
      total_hours_label: formatHoursDecimalId(leaderHours),
    },
    top_openers: topOpeners,
  };

  const meetingHours = Math.round((totalMeetingMinutes / 60) * 10) / 10;
  const localPersona =
    primeVal > 0 && primeHour >= 5 && primeHour <= 9
      ? {
          id: "dawn_strategist",
          title: "Dawn Strategist",
          emoji: "🌅",
          tagline: "Memulai hari lebih awal dan menyusun ritme kerja sebelum jam sibuk tim dimulai.",
          traits: [`Puncak fokus pukul ${pad2(primeHour)}:00 WIB`, `${onTimeRate}% tepat waktu`, `${activeDays.size} hari aktif`],
        }
      : primeVal > 0 && (primeHour >= 20 || primeHour <= 3)
      ? {
          id: "midnight_architect",
          title: "Midnight Architect",
          emoji: "🌙",
          tagline: "Fokus terdalammu bersinar di jam hening untuk menuntaskan detail penting.",
          traits: [`Jam puncak ${pad2(primeHour)}:00 WIB`, `${tasksCompleted} tugas tuntas`, `${checkpointsDone} checkpoint`],
        }
      : tasksCompleted >= 3 && onTimeRate >= 85
      ? {
          id: "lightning_closer",
          title: "Lightning Closer",
          emoji: "⚡",
          tagline: "Cepat, presisi, dan selalu menjaga tenggat waktu tetap aman tanpa drama.",
          traits: [`${onTimeRate}% tepat waktu`, `${tasksCompleted} tugas tuntas`, `${checkpointsDone} checkpoint`],
        }
      : opensCount >= 5 || streak.days >= 3
      ? {
          id: "always_on_captain",
          title: "Always-On Captain",
          emoji: "🧭",
          tagline: "Konsisten hadir memantau progres dan menjaga momentum aslispace tetap hidup.",
          traits: [`${opensCount}× buka aslispace`, `${streak.days} hari streak`, `${formatHoursDecimalId(totalHours)} jam aktif`],
        }
      : {
          id: "steady_anchor",
          title: "Steady Anchor",
          emoji: "🛡️",
          tagline: "Eksekusi tenang, rapi, dan menjadi sandaran stabil bagi tim sepanjang kuartal.",
          traits: [`${formatHoursDecimalId(totalHours)} jam di aslispace`, `${tasksTouched} tugas diikuti`, `${meetingsAttended} rapat`],
        };

  let savedResolution = { focus_tags: [], note: "", updated_at: null };
  try {
    const rawRes = localStorage.getItem(`qrecap_resolution_${myId}_${targetKey}`);
    if (rawRes) {
      const parsed = JSON.parse(rawRes);
      if (parsed && typeof parsed === "object") {
        savedResolution = {
          focus_tags: Array.isArray(parsed.focus_tags) ? parsed.focus_tags : [],
          note: String(parsed.note || ""),
          updated_at: parsed.updated_at || null,
        };
      }
    }
  } catch {}

  const quizData = (() => {
    if (totalHours >= 1) {
      const optLow = Math.max(0.5, Math.round(totalHours * 0.55 * 10) / 10);
      const optHigh = Math.round((totalHours * 1.55 + 1.2) * 10) / 10;
      const raw = [
        { label: `${formatHoursDecimalId(optLow)} jam`, correct: false },
        { label: `${formatHoursDecimalId(totalHours)} jam`, correct: true },
        { label: `${formatHoursDecimalId(optHigh)} jam`, correct: false },
      ];
      return {
        kind: "hours",
        question: `Sebelum angkanya dibuka, tebak total jam aktifmu di aslispace sepanjang ${targetRange.label}:`,
        correct_index: 1,
        options: raw.map((o) => ({ label: o.label })),
        reveal_text: `Tepat! Kamu menghabiskan ${formatHoursDecimalId(totalHours)} jam aktif dalam ${opensCount}× buka aslispace.`,
      };
    }
    const realOpens = Math.max(1, opensCount);
    return {
      kind: "opens",
      question: `Tebak berapa kali kamu membuka aslispace sepanjang ${targetRange.label}:`,
      correct_index: 0,
      options: [
        { label: `${realOpens}× buka` },
        { label: `${realOpens + 3}× buka` },
        { label: `${realOpens + 8}× buka` },
      ],
      reveal_text: `Tercatat ${opensCount}× buka aslispace dengan total ${formatHoursDecimalId(totalHours)} jam aktif.`,
    };
  })();

  return {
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
    },
    available_quarters: availableQuarters,
    seen_wrapped_quarters: [],
    should_auto_open: false,
    has_activity: opensCount > 0 || tasksTouched > 0 || meetingsAttended > 0,
    workspace_name: String(ctx.workspace?.brand_name || ctx.workspace?.name || "aslispace"),
    wrapped_banner_url: String(ctx.wrappedBannerUrl || ""),
    workspace_open_ranking: workspaceOpenRanking,
    personal_wrapped: {
      user: slimUser(me),
      usage: {
        total_hours: totalHours,
        total_hours_label: formatHoursDecimalId(totalHours),
        total_minutes: totalMinutes,
        active_seconds: activeSeconds,
        opens_count: opensCount,
        active_days_count: activeDays.size,
        avg_session_minutes: opensCount > 0 ? Math.max(1, Math.round(totalMinutes / opensCount)) : 0,
        source: usageSource,
      },
      persona: localPersona,
      best_moments: {
        fastest_task: fastestTask,
        most_discussed_task: mostDiscussedTask,
      },
      kudos_received: {
        total_received: 0,
        top_emojis: [],
        top_supporters: [],
      },
      business_highlights: {
        meetings_count: meetingsAttended,
        meeting_minutes: totalMeetingMinutes,
        meeting_hours: meetingHours,
        meeting_hours_label: formatHoursDecimalId(meetingHours),
        avg_meeting_minutes: meetingsAttended > 0 ? Math.round(totalMeetingMinutes / meetingsAttended) : 0,
        has_sales_deals: false,
        deals_touched: 0,
        deals_won: 0,
        pipeline_value: 0,
        won_value: 0,
        active_brands_count: brandCounts.size,
        deliverables_completed: tasksCompleted,
        top_brands_preview: Array.from(brandCounts.keys()).slice(0, 3),
      },
      quiz: quizData,
      resolution: savedResolution,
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
        top_brands: Array.from(brandCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([name, count]) => ({ name, count, share_pct: Math.round((count / totalBrand) * 100) })),
        top_categories: Array.from(categoryCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([name, count]) => ({ name, count, share_pct: Math.round((count / totalCat) * 100) })),
      },
      hardest_tasks: hardestTasks,
      rhythm: {
        prime_hour: primeHour,
        prime_hour_label: primeVal > 0 ? `${pad2(primeHour)}:00 – ${pad2((primeHour + 1) % 24)}:00 WIB` : "Belum tercatat",
        hourly_distribution: hourly.map((value, hour) => ({ hour, label: `${pad2(hour)}:00`, value })),
        peak_weekday: peakWeekday,
        peak_weekday_label: peakVal > 0 ? WEEKDAY_FULL_ID[peakWeekday] : "Belum tercatat",
        weekday_distribution: weekday.map((value, idx) => ({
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
        messages_sent: 0,
        meetings_attended: meetingsAttended,
        comments_written: commentsWritten,
        reactions_given: 0,
      },
      my_award: myAward,
    },
    division_summary: {
      division_name: myDivision,
      member_count: myDivisionMembers.length,
      rank_overall: 1,
      total_divisions: 1,
      tasks_completed: tasksCompleted,
      tasks_completed_delta: pctDelta(tasksCompleted, prevCompleted),
      on_time_rate: onTimeRate,
    },
    division_spotlight: {
      headline: `Capaian Bersama ${myDivision}`,
    },
    all_divisions_standings: [
      {
        rank: 1,
        division: myDivision,
        is_my_division: true,
        member_count: myDivisionMembers.length,
        points: tasksCompleted * 10 + checkpointsDone * 3,
        tasks_completed: tasksCompleted,
        on_time_rate: onTimeRate,
        representative: slimUser(me),
        score_breakdown: [
          { label: "Tugas tuntas", value: `${tasksCompleted} tugas`, points: tasksCompleted * 10 },
          { label: "Ketepatan waktu", value: `${onTimeRate}%`, points: Math.round(onTimeRate * 0.5) },
        ],
      },
    ],
    top_duo: null,
    member_awards: memberAwards,
    team_tribute: {
      division_name: myDivision,
      member_count: myDivisionMembers.length,
      members: myDivisionMembers.map((u) => slimUser(u, workspaceBrandName)),
      headline: `Terima kasih sudah berjuang sejauh ini, ${String(me.name || "Kamu").trim().split(/\s+/)[0]}!`,
      message: `Terima kasih sudah berjuang di ${targetRange.label} — teruslah melaju bersama ${workspaceBrandName}!`,
    },
  };
}
