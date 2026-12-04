import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { tryExecuteCircleCommand, type CircleReplyEffects } from "./circleCommands";
import { CIRCLE_FEATURE_CATALOG } from "./circleCatalog";
import {
  computeTaskProgressPercent,
  extractTaskCheckpointInfo,
  buildTaskReportPayload,
  buildSummaryReportPayload,
  type AssistantReportItem,
  type AssistantReportPayload
} from "./assistantReports";
import {
  getSalesPipelineSnapshotForAssistant,
  answerSalesPipelineQuery
} from "./salesPipeline";
import {
  createDivisionScopedDb,
  detectAssistantScopeViolation,
  type AssistantAccessScope
} from "./assistantAccess";

export { computeTaskProgressPercent, extractTaskCheckpointInfo };
export type { AssistantReportItem, AssistantReportPayload };

export const CIRCLE_BOT_ID = "user_circle_assistant";

const WIB_OFFSET_MS = 7 * 3600000;

export const LOAD_STATUS_LABELS: Record<string, string> = {
  optimal: "Optimal",
  stabil: "Stabil",
  pressure: "Under Pressure"
};

function getWibDayIndex(dt: Date): number {
  return Math.floor((dt.getTime() + WIB_OFFSET_MS) / 86400000);
}

export function formatWibDateTime(iso?: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  const wib = new Date(d.getTime() + WIB_OFFSET_MS);
  const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const day = wib.getUTCDate();
  const mon = months[wib.getUTCMonth()];
  const yr = wib.getUTCFullYear();
  const hh = String(wib.getUTCHours()).padStart(2, "0");
  const mm = String(wib.getUTCMinutes()).padStart(2, "0");
  return `${day} ${mon} ${yr}, ${hh}:${mm} WIB`;
}

function formatDurationLate(msLate: number): string {
  const totalMins = Math.max(1, Math.round(msLate / 60000));
  if (totalMins < 60) return `${totalMins} menit`;
  const totalHours = Math.floor(totalMins / 60);
  if (totalHours < 24) return `${totalHours} jam`;
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0 ? `${days} hari ${remHours} jam` : `${days} hari`;
}

export function isHumanUser(u: any): boolean {
  if (!u) return false;
  return !u.is_bot && u.role !== "assistant" && u.user_id !== CIRCLE_BOT_ID;
}

export function isUserAssignedToTask(t: any, uid: string): boolean {
  if (!t || !uid) return false;
  return (Array.isArray(t.assignee_ids) && t.assignee_ids.includes(uid)) || t.assignee_id === uid;
}

export interface PersonWorkload {
  user_id: string;
  name: string;
  department: string;
  job_title: string;
  role: string;
  online: boolean;
  account_status: string;
  status: "optimal" | "stabil" | "pressure";
  status_label: string;
  status_reason: string;
  active: number;
  done: number;
  share: number;
  day_deadlines: number;
  due_by_tomorrow: number;
  today_rest: number;
  under_6h: number;
  overdue: number;
  min_hours_left: number | null;
  tasks: Array<{ id: string; number_str?: string; title: string; deadline: string | null; priority?: string; status?: string }>;
  all_active_tasks: Array<{ id: string; number_str?: string; title: string; deadline: string | null; priority?: string; status?: string }>;
  more: number;
}

export function computeWorkspaceWorkload(
  db: Record<string, any>,
  now = new Date(),
  anchor?: string,
  options?: { tasks?: any[]; users?: any[] }
) {
  const todayStr = now.toISOString().slice(0, 10);
  const effectiveAnchor = anchor || todayStr;
  const rawTasks = Array.isArray(options?.tasks) ? options.tasks : (Array.isArray(db.tasks) ? db.tasks : []);
  const allTasks = rawTasks.filter((t: any) => t && !t.sales_trashed && !t.trashed);
  const allUsers = Array.isArray(options?.users) ? options.users : (Array.isArray(db.users) ? db.users : []);
  const activeTasksTotal = allTasks.filter((t: any) => t.status !== "done" && !t.archived).length;
  const todayWibIdx = getWibDayIndex(now);

  const people: PersonWorkload[] = allUsers.filter(isHumanUser).map((u: any) => {
    const userTasks = allTasks.filter((t: any) => isUserAssignedToTask(t, u.user_id));
    const userActiveTasks = userTasks.filter((t: any) => t.status !== "done" && !t.archived);
    const userDoneTasks = userTasks.filter((t: any) => t.status === "done" || t.archived);
    const activeCount = userActiveTasks.length;
    const share = activeTasksTotal > 0 ? Math.round((activeCount / activeTasksTotal) * 100) : 0;
    const dayDeadlines = userActiveTasks.filter((t: any) => t.deadline && String(t.deadline).slice(0, 10) === effectiveAnchor).length;

    let overdueCount = 0;
    let under6hCount = 0;
    let todayRestCount = 0;
    let dueByTomorrowCount = 0;
    let minHoursLeft: number | null = null;

    userActiveTasks.forEach((t: any) => {
      if (!t.deadline) return;
      const dl = new Date(t.deadline);
      if (isNaN(dl.getTime())) return;
      const hoursLeft = (dl.getTime() - now.getTime()) / 3600000;
      if (minHoursLeft === null || hoursLeft < minHoursLeft) minHoursLeft = hoursLeft;

      const dayDiff = getWibDayIndex(dl) - todayWibIdx;
      if (hoursLeft <= 0) {
        overdueCount++;
        dueByTomorrowCount++;
      } else if (hoursLeft < 6) {
        under6hCount++;
        dueByTomorrowCount++;
      } else {
        if (dayDiff <= 0) todayRestCount++;
        if (dayDiff <= 1) dueByTomorrowCount++;
      }
    });

    let status: "optimal" | "stabil" | "pressure" = "optimal";
    let status_reason = "Belum ada pekerjaan aktif saat ini";

    if (activeCount === 0) {
      status = "optimal";
      status_reason = "Sedang luang dan siap menerima pekerjaan baru";
    } else if (overdueCount > 0) {
      status = "pressure";
      status_reason = `Ada ${overdueCount} pekerjaan yang sudah lewat batas waktu`;
    } else if (under6hCount > 0) {
      status = "pressure";
      const nearestH = minHoursLeft !== null ? Math.max(1, Math.ceil(minHoursLeft)) : 6;
      status_reason = `Ada ${under6hCount} pekerjaan mendesak yang harus selesai sekitar ${nearestH} jam lagi`;
    } else if (dueByTomorrowCount >= 5) {
      status = "pressure";
      status_reason = `Cukup padat, ada ${dueByTomorrowCount} pekerjaan yang harus selesai paling lambat besok`;
    } else if (activeCount >= 8) {
      status = "pressure";
      status_reason = `Sedang menangani cukup banyak pekerjaan (${activeCount} tugas berjalan)`;
    } else if (dueByTomorrowCount >= 3) {
      status = "stabil";
      status_reason = `Perlu fokus, ada ${dueByTomorrowCount} pekerjaan dengan batas waktu sampai besok`;
    } else if (todayRestCount > 0 || (minHoursLeft !== null && minHoursLeft < 18)) {
      status = "stabil";
      status_reason = `Ada pekerjaan yang perlu diselesaikan hari ini`;
    } else if (activeCount >= 5) {
      status = "stabil";
      status_reason = `Menangani ${activeCount} pekerjaan aktif dengan jadwal yang masih terkendali`;
    } else if (dueByTomorrowCount > 0) {
      status = "optimal";
      status_reason = `Beban kerja ringan, ada ${dueByTomorrowCount} pekerjaan untuk besok`;
    } else if (minHoursLeft !== null) {
      const daysLeft = Math.max(2, Math.floor(minHoursLeft / 24));
      status = "optimal";
      status_reason = `Jadwal masih longgar, batas waktu terdekat masih sekitar ${daysLeft} hari lagi`;
    } else {
      status = "optimal";
      status_reason = `Menangani ${activeCount} pekerjaan aktif tanpa batas waktu mendesak`;
    }

    const mappedTasks = userActiveTasks.map((t: any) => ({
      id: t.id,
      number_str: t.number_str || (t.number ? `TSK-${String(t.number).padStart(3, "0")}` : undefined),
      title: t.title || "Tanpa Judul",
      deadline: t.deadline || null,
      priority: t.priority || "medium",
      status: t.status || "todo"
    }));

    return {
      user_id: u.user_id,
      name: u.name || u.email || u.user_id,
      department: u.department || "Umum",
      job_title: u.job_title || (u.role === "super_admin" ? "Super Administrator" : "Employee"),
      role: u.role || "member",
      online: Boolean(u.online),
      account_status: u.status || "active",
      status,
      status_label: LOAD_STATUS_LABELS[status] || status,
      status_reason,
      active: activeCount,
      done: userDoneTasks.length,
      share,
      day_deadlines: dayDeadlines,
      due_by_tomorrow: dueByTomorrowCount,
      today_rest: todayRestCount,
      under_6h: under6hCount,
      overdue: overdueCount,
      min_hours_left: minHoursLeft !== null ? Math.round(minHoursLeft * 10) / 10 : null,
      tasks: mappedTasks.slice(0, 3),
      all_active_tasks: mappedTasks,
      more: Math.max(0, userActiveTasks.length - 3)
    };
  });

  return {
    activeTasksTotal,
    people
  };
}

function normalizeText(s: string): string {
  return (s || "")
    .toLowerCase()
    .replace(/[^\w\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildWorkspaceIntelligence(db: Record<string, any>, senderUser?: any, now = new Date()) {
  const allUsers = (Array.isArray(db.users) ? db.users : []).filter(isHumanUser);
  const userById = new Map<string, any>(allUsers.map((u: any) => [u.user_id, u]));
  const allBoards = Array.isArray(db.boards) ? db.boards : [];
  const boardById = new Map<string, any>(allBoards.map((b: any) => [b.id, b]));
  const allTasks = (Array.isArray(db.tasks) ? db.tasks : []).filter((t: any) => t && !t.sales_trashed && !t.trashed);
  const allProjects = Array.isArray(db.projects) ? db.projects : [];
  const allLabels = Array.isArray(db.labels) ? db.labels : [];
  const allPosts = Array.isArray(db.posts) ? db.posts : [];
  const allPolls = Array.isArray(db.polls) ? db.polls : [];
  const allConversations = Array.isArray(db.conversations) ? db.conversations : [];
  const allGroups = Array.isArray(db.groups) ? db.groups : [];
  const allMessages = Array.isArray(db.messages) ? db.messages : [];
  const allMeetings = Array.isArray(db.meetings) ? db.meetings : [];
  const allReminders = Array.isArray(db.reminders) ? db.reminders : [];
  const allDrive = Array.isArray(db.drive_shortcuts) ? db.drive_shortcuts : [];
  const allOrgUnits = Array.isArray(db.org_units) ? db.org_units : [];
  const allAccessReqs = Array.isArray(db.access_requests) ? db.access_requests : [];
  const allInvitations = Array.isArray(db.invitations) ? db.invitations : [];
  const allActivity = Array.isArray(db.activity) ? db.activity : [];

  const workload = computeWorkspaceWorkload(db, now);
  const personWorkloadById = new Map<string, PersonWorkload>(workload.people.map((p) => [p.user_id, p]));
  const todayWibIdx = getWibDayIndex(now);

  const formatTaskSummary = (t: any) => {
    const board = boardById.get(t.board_id);
    const assignees: string[] = [];
    if (Array.isArray(t.assignee_ids)) assignees.push(...t.assignee_ids);
    if (t.assignee_id && !assignees.includes(t.assignee_id)) assignees.push(t.assignee_id);
    const uniqueAssignees = Array.from(new Set(assignees));
    const assigneeNames = uniqueAssignees.map((uid) => userById.get(uid)?.name || "Rekan Lintas Divisi");
    const dl = t.deadline ? new Date(t.deadline) : null;
    const dlValid = dl && !isNaN(dl.getTime());
    const isDone = t.status === "done" || Boolean(t.archived);
    const hoursLeft = dlValid ? (dl!.getTime() - now.getTime()) / 3600000 : null;
    const isOverdue = !isDone && hoursLeft !== null && hoursLeft <= 0;
    const isUnder6h = !isDone && hoursLeft !== null && hoursLeft > 0 && hoursLeft < 6;
    const dayDiff = dlValid ? getWibDayIndex(dl!) - todayWibIdx : null;
    const labelIds = Array.isArray(t.label_ids) ? t.label_ids : (Array.isArray(t.labels) ? t.labels : []);
    const labelNames = labelIds
      .map((lid: string) => allLabels.find((l: any) => l.id === lid || l.name === lid)?.name || lid)
      .filter(Boolean);

    const cpInfo = extractTaskCheckpointInfo(t);

    return {
      id: t.id,
      number_str: t.number_str || (t.number ? `TSK-${String(t.number).padStart(3, "0")}` : t.id),
      title: t.title || "Tanpa Judul",
      status: t.status || "todo",
      priority: t.priority || "medium",
      progress: computeTaskProgressPercent(t),
      checkpoints_done: cpInfo.checkpoints_done,
      checkpoints_total: cpInfo.checkpoints_total,
      current_checkpoint: cpInfo.current_checkpoint,
      archived: Boolean(t.archived),
      is_done: isDone,
      board_id: t.board_id || null,
      board_name: board?.name || board?.department || "Tanpa Board",
      board_department: board?.department || board?.name || null,
      project_id: t.project_id || null,
      assignee_ids: uniqueAssignees,
      assignee_names: assigneeNames,
      label_names: labelNames,
      deadline: t.deadline || null,
      deadline_wib: formatWibDateTime(t.deadline),
      hours_left: hoursLeft !== null ? Math.round(hoursLeft * 10) / 10 : null,
      day_diff: dayDiff,
      is_overdue: isOverdue,
      late_duration: isOverdue && dlValid ? formatDurationLate(now.getTime() - dl!.getTime()) : null,
      is_under_6h: isUnder6h,
      is_due_today: !isDone && dayDiff !== null && dayDiff === 0 && !isOverdue,
      is_due_tomorrow: !isDone && dayDiff !== null && dayDiff === 1
    };
  };

  const enrichedTasks = allTasks.map(formatTaskSummary);
  const activeTasks = enrichedTasks.filter((t) => !t.is_done);
  const doneTasks = enrichedTasks.filter((t) => t.is_done);
  const overdueTasks = enrichedTasks.filter((t) => t.is_overdue);
  const under6hTasks = enrichedTasks.filter((t) => t.is_under_6h);
  const dueTodayTasks = enrichedTasks.filter((t) => t.is_due_today);
  const dueTomorrowTasks = enrichedTasks.filter((t) => t.is_due_tomorrow);

  // Build division names map (case-insensitive canonical names)
  const divisionMap = new Map<string, string>();
  const registerDivision = (raw?: string) => {
    const clean = String(raw || "").trim();
    if (!clean || clean.toLowerCase() === "system") return;
    const key = clean.toLowerCase();
    if (!divisionMap.has(key)) divisionMap.set(key, clean);
  };
  allBoards.forEach((b: any) => registerDivision(b.department || b.name));
  allOrgUnits.forEach((o: any) => registerDivision(o.name));
  allUsers.forEach((u: any) => registerDivision(u.department));

  const divisions = Array.from(divisionMap.entries()).map(([key, name]) => {
    const members = allUsers.filter((u: any) => String(u.department || "").trim().toLowerCase() === key);
    const memberIds = new Set(members.map((m: any) => m.user_id));
    const memberWorkloads = members.map((m: any) => personWorkloadById.get(m.user_id)).filter(Boolean) as PersonWorkload[];
    const matchingBoards = allBoards.filter(
      (b: any) => String(b.department || b.name || "").trim().toLowerCase() === key
    );
    const boardIds = new Set(matchingBoards.map((b: any) => b.id));

    // Tasks belonging to this division (on division board OR assigned to a division member)
    const divTasks = enrichedTasks.filter(
      (t) => (t.board_id && boardIds.has(t.board_id)) || t.assignee_ids.some((uid) => memberIds.has(uid))
    );
    const divActive = divTasks.filter((t) => !t.is_done);
    const divDone = divTasks.filter((t) => t.is_done);
    const divOverdue = divTasks.filter((t) => t.is_overdue);
    const divUnder6h = divTasks.filter((t) => t.is_under_6h);
    const divDueToday = divTasks.filter((t) => t.is_due_today);
    const divDueTomorrow = divTasks.filter((t) => t.is_due_tomorrow);

    const optimalMembers = memberWorkloads.filter((m) => m.status === "optimal").length;
    const stabilMembers = memberWorkloads.filter((m) => m.status === "stabil").length;
    const pressureMembers = memberWorkloads.filter((m) => m.status === "pressure").length;

    let loadStatus: "optimal" | "stabil" | "pressure" = "optimal";
    let loadReason = " Seluruh anggota tim dalam kondisi kerja yang nyaman dan terkendali";
    if (pressureMembers > 0 || divOverdue.length > 0 || divUnder6h.length > 0) {
      loadStatus = "pressure";
      const reasons: string[] = [];
      if (divOverdue.length > 0) reasons.push(`${divOverdue.length} pekerjaan lewat batas waktu`);
      if (divUnder6h.length > 0) reasons.push(`${divUnder6h.length} pekerjaan harus selesai dalam beberapa jam`);
      if (pressureMembers > 0) reasons.push(`${pressureMembers} anggota sedang cukup padat`);
      loadReason = reasons.join(", ");
    } else if (stabilMembers > 0 || divDueTomorrow.length >= 3 || divActive.length >= Math.max(5, members.length * 4)) {
      loadStatus = "stabil";
      const reasons: string[] = [];
      if (stabilMembers > 0) reasons.push(`${stabilMembers} anggota memiliki jadwal aktif yang stabil`);
      if (divDueTomorrow.length >= 3) reasons.push(`${divDueTomorrow.length} pekerjaan dijadwalkan selesai besok`);
      if (!reasons.length) reasons.push(`${divActive.length} pekerjaan sedang berjalan lancar`);
      loadReason = reasons.join(", ");
    } else if (divActive.length === 0) {
      loadStatus = "optimal";
      loadReason = "Tim sedang luang dan siap menerima pekerjaan baru";
    } else {
      loadStatus = "optimal";
      loadReason = `${divActive.length} pekerjaan berjalan lancar tanpa antrean mendesak`;
    }

    const shareOfWorkspaceActive = activeTasks.length > 0
      ? Math.round((divActive.length / activeTasks.length) * 100)
      : 0;

    return {
      key,
      name,
      member_count: members.length,
      online_count: members.filter((m: any) => m.online).length,
      members: memberWorkloads,
      boards: matchingBoards.map((b: any) => ({ id: b.id, name: b.name })),
      total_tasks: divTasks.length,
      active_tasks_count: divActive.length,
      done_tasks_count: divDone.length,
      overdue_tasks: divOverdue,
      under_6h_tasks: divUnder6h,
      due_today_tasks: divDueToday,
      due_tomorrow_tasks: divDueTomorrow,
      active_tasks: divActive,
      share_percent: shareOfWorkspaceActive,
      load_status: loadStatus,
      load_status_label: LOAD_STATUS_LABELS[loadStatus],
      load_reason: loadReason,
      member_status_counts: {
        optimal: optimalMembers,
        stabil: stabilMembers,
        pressure: pressureMembers
      }
    };
  });

  // Task breakdowns
  const statusCounts: Record<string, number> = {};
  const priorityCounts: Record<string, number> = {};
  enrichedTasks.forEach((t) => {
    statusCounts[t.status] = (statusCounts[t.status] || 0) + 1;
    priorityCounts[t.priority] = (priorityCounts[t.priority] || 0) + 1;
  });

  const labelBreakdown = allLabels.map((l: any) => {
    const matched = enrichedTasks.filter((t) => t.label_names.includes(l.name));
    return {
      id: l.id,
      name: l.name,
      total: matched.length,
      active: matched.filter((t) => !t.is_done).length,
      done: matched.filter((t) => t.is_done).length,
      overdue: matched.filter((t) => t.is_overdue).length
    };
  });

  const projectSummaries = allProjects.map((p: any) => {
    const pTasks = enrichedTasks.filter((t) => t.project_id === p.id);
    const pDone = pTasks.filter((t) => t.is_done).length;
    const pOverdue = pTasks.filter((t) => t.is_overdue).length;
    const pct = pTasks.length > 0 ? Math.round((pDone / pTasks.length) * 100) : 0;
    return {
      id: p.id,
      name: p.name,
      status: p.status || "active",
      total_tasks: pTasks.length,
      done_tasks: pDone,
      active_tasks: pTasks.length - pDone,
      overdue_tasks: pOverdue,
      progress_percent: pct
    };
  });

  const mainPosts = allPosts.filter((p: any) => !p.parent_id);
  const postComments = allPosts.filter((p: any) => Boolean(p.parent_id));
  const sortedPosts = [...mainPosts].sort((a: any, b: any) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
  const topPosts = [...mainPosts].sort((a: any, b: any) => (b.likes?.length || 0) - (a.likes?.length || 0));

  const groupConvs = allConversations.filter((c: any) => c.type === "group");
  const dmConvs = allConversations.filter((c: any) => c.type === "dm");

  const pollSummaries = allPolls.map((p: any) => {
    const options = Array.isArray(p.options) ? p.options : [];
    const votesByUser: Record<string, string[]> = p.votes_by_user || {};
    const voteCounts: Record<string, number> = {};
    Object.values(votesByUser).forEach((chosen) => {
      if (Array.isArray(chosen)) {
        chosen.forEach((oid) => {
          voteCounts[oid] = (voteCounts[oid] || 0) + 1;
        });
      }
    });
    const hasVotesMap = Object.keys(votesByUser).length > 0;
    const mappedOptions = options.map((o: any, idx: number) => {
      const optId = o.id || `opt_${idx + 1}`;
      const v = hasVotesMap
        ? (voteCounts[optId] || 0)
        : (Array.isArray(o.votes) ? o.votes.length : (o.count || 0));
      return {
        text: o.text || o.label || "",
        votes: v
      };
    });
    const totalVotes = mappedOptions.reduce((sum: number, o: any) => sum + o.votes, 0);
    return {
      id: p.id,
      question: p.question || "Polling",
      total_votes: totalVotes,
      closed: Boolean(p.closed || p.status === "closed"),
      options: mappedOptions
    };
  });

  const upcomingMeetings = [...allMeetings]
    .filter((m: any) => {
      const isoGuess = m.start || m.start_time_iso || (m.date ? `${m.date}T${m.start_time || "09:00"}:00+07:00` : 0);
      const start = new Date(isoGuess);
      return isNaN(start.getTime()) || start.getTime() >= now.getTime() - 3600000;
    })
    .sort((a: any, b: any) => {
      const da = new Date(a.start || (a.date ? `${a.date}T${a.start_time || "00:00"}:00+07:00` : 0)).getTime();
      const dbTime = new Date(b.start || (b.date ? `${b.date}T${b.start_time || "00:00"}:00+07:00` : 0)).getTime();
      return da - dbTime;
    });

  const pendingAccessReqs = allAccessReqs.filter((r: any) => r.status === "pending");
  const pendingInvites = allInvitations.filter((inv: any) => !inv.status || inv.status === "pending");

  const myWorkload = senderUser?.user_id ? personWorkloadById.get(senderUser.user_id) || null : null;
  const myTasks = senderUser?.user_id
    ? enrichedTasks.filter((t) => t.assignee_ids.includes(senderUser.user_id))
    : [];

  return {
    generated_at_wib: formatWibDateTime(now.toISOString()),
    workspace_name: db.workspace?.name || "ASLI Workspace",
    employees: {
      total: allUsers.length,
      active: allUsers.filter((u: any) => (u.status || "active") === "active").length,
      inactive: allUsers.filter((u: any) => u.status && u.status !== "active").length,
      online: allUsers.filter((u: any) => Boolean(u.online)).length,
      list: workload.people.map((p) => ({
        user_id: p.user_id,
        name: p.name,
        department: p.department,
        job_title: p.job_title,
        role: p.role,
        online: p.online,
        load_status: p.status_label,
        active_tasks: p.active,
        overdue_tasks: p.overdue
      }))
    },
    workload_summary: {
      total_active_tasks: activeTasks.length,
      optimal_count: workload.people.filter((p) => p.status === "optimal").length,
      stabil_count: workload.people.filter((p) => p.status === "stabil").length,
      pressure_count: workload.people.filter((p) => p.status === "pressure").length,
      people: workload.people
    },
    divisions,
    tasks: {
      total: enrichedTasks.length,
      active: activeTasks.length,
      done: doneTasks.length,
      archived: enrichedTasks.filter((t) => t.archived).length,
      unassigned_active: activeTasks.filter((t) => t.assignee_ids.length === 0).length,
      overdue_count: overdueTasks.length,
      overdue_list: overdueTasks,
      under_6h_count: under6hTasks.length,
      under_6h_list: under6hTasks,
      due_today_count: dueTodayTasks.length,
      due_today_list: dueTodayTasks,
      due_tomorrow_count: dueTomorrowTasks.length,
      due_tomorrow_list: dueTomorrowTasks,
      by_status: statusCounts,
      by_priority: priorityCounts,
      by_label: labelBreakdown,
      all_active: activeTasks
    },
    my_summary: senderUser ? {
      user_id: senderUser.user_id,
      name: senderUser.name,
      department: senderUser.department,
      workload: myWorkload,
      tasks_total: myTasks.length,
      tasks_active: myTasks.filter((t) => !t.is_done),
      tasks_overdue: myTasks.filter((t) => t.is_overdue),
      tasks_done: myTasks.filter((t) => t.is_done)
    } : null,
    projects: projectSummaries,
    boards: allBoards.map((b: any) => ({
      id: b.id,
      name: b.name,
      department: b.department || b.name,
      tasks_total: enrichedTasks.filter((t) => t.board_id === b.id).length,
      tasks_active: activeTasks.filter((t) => t.board_id === b.id).length,
      tasks_overdue: overdueTasks.filter((t) => t.board_id === b.id).length
    })),
    feed: {
      posts_count: mainPosts.length,
      comments_count: postComments.length,
      latest_posts: sortedPosts.slice(0, 5).map((p: any) => ({
        author: userById.get(p.author_id || p.user_id)?.name || p.author_name || "Anggota",
        created_at: formatWibDateTime(p.created_at),
        content: String(p.text || p.content || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140),
        likes: Array.isArray(p.likes) ? p.likes.length : (p.like_count || 0),
        comments: postComments.filter((c: any) => c.parent_id === p.id).length
      })),
      top_post: topPosts[0] ? {
        author: userById.get(topPosts[0].author_id || topPosts[0].user_id)?.name || "Anggota",
        content: String(topPosts[0].text || topPosts[0].content || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 120),
        likes: Array.isArray(topPosts[0].likes) ? topPosts[0].likes.length : (topPosts[0].like_count || 0)
      } : null
    },
    chat: {
      groups_count: groupConvs.length || allGroups.length,
      dm_count: dmConvs.length,
      messages_count: allMessages.length,
      groups: groupConvs.map((g: any) => ({
        name: g.name || "Grup",
        members_count: (g.member_ids || g.members || []).filter((id: string) => id !== CIRCLE_BOT_ID).length
      }))
    },
    polls: pollSummaries,
    meetings: {
      total: allMeetings.length,
      upcoming: upcomingMeetings.slice(0, 5).map((m: any) => ({
        title: m.title || m.name || "Meeting",
        when: m.date ? `${m.date}${m.start_time ? ` ${m.start_time} WIB` : ""}` : formatWibDateTime(m.start || m.start_time),
        location: m.location || m.meet_link || m.link || "-"
      }))
    },
    reminders: {
      total: allReminders.length,
      pending: allReminders.filter((r: any) => !r.done).map((r: any) => ({ title: r.title || r.text || "Pengingat", due: r.due || r.date || null }))
    },
    drive: {
      total: allDrive.length,
      items: allDrive.map((d: any) => ({ title: d.title || d.name, division: d.division || d.department || "Umum" }))
    },
    access_requests: {
      pending_count: pendingAccessReqs.length,
      pending_list: pendingAccessReqs.map((r: any) => ({
        name: r.name,
        email: r.email,
        department: r.department || "General",
        type: r.type || "join"
      })),
      pending_invitations_count: pendingInvites.length
    },
    activity_recent: allActivity.slice(0, 6).map((a: any) => a.text || a.title || a.action || "").filter(Boolean),
    sales_pipeline: getSalesPipelineSnapshotForAssistant(db)
  };
}

const DIVISION_ALIASES: Record<string, string[]> = {
  marketing: ["marketing", "mkt", "pemasaran", "iklan", "konten", "creative", "sosmed"],
  sales: ["sales", "penjualan", "bisnis", "komersial", "bd"],
  it: ["it", "teknologi", "engineering", "developer", "dev", "tech", "sistem", "infra"],
  finance: ["finance", "keuangan", "akunting", "accounting", "fin", "pajak"],
  legal: ["legal", "hukum", "kontrak", "compliance"],
  hrga: ["hrga", "hr", "ga", "sdm", "personalia", "rekrutmen", "hc"],
  management: ["management", "manajemen", "direksi", "eksekutif", "pimpinan", "mgmt"]
};

function findMentionedDivision(norm: string, intel: ReturnType<typeof buildWorkspaceIntelligence>) {
  // Check exact/substring match with actual division names first
  for (const div of intel.divisions) {
    const divNorm = normalizeText(div.name);
    if (divNorm && new RegExp(`\\b${divNorm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(norm)) {
      return div;
    }
  }
  // Check aliases
  for (const div of intel.divisions) {
    const aliases = DIVISION_ALIASES[div.key] || [];
    if (aliases.some((al) => new RegExp(`\\b${al}\\b`, "i").test(norm))) {
      return div;
    }
  }
  return null;
}

function findMentionedPerson(norm: string, intel: ReturnType<typeof buildWorkspaceIntelligence>) {
  for (const p of intel.workload_summary.people) {
    const full = normalizeText(p.name);
    if (full && norm.includes(full)) return p;
    const tokens = full.split(" ").filter((tok) => tok.length >= 3);
    if (tokens.some((tok) => !["admin", "team", "tim", "divisi"].includes(tok) && new RegExp(`\\b${tok}\\b`, "i").test(norm))) {
      return p;
    }
  }
  return null;
}

function findMentionedLabel(norm: string, intel: ReturnType<typeof buildWorkspaceIntelligence>) {
  for (const lbl of intel.tasks.by_label) {
    const ln = normalizeText(lbl.name);
    if (ln && norm.includes(ln)) return lbl;
  }
  return null;
}

function findMentionedProject(norm: string, intel: ReturnType<typeof buildWorkspaceIntelligence>) {
  for (const prj of intel.projects) {
    const pn = normalizeText(prj.name);
    if (pn && norm.includes(pn)) return prj;
  }
  return null;
}

function formatTaskListLines(tasks: any[], limit = 8): string {
  if (!tasks.length) return "- Tidak ada.";
  const slice = tasks.slice(0, limit);
  const lines = slice.map((t) => {
    const pic = t.assignee_names?.length ? t.assignee_names.join(", ") : "Belum di-assign";
    const dlInfo = t.is_overdue
      ? `telat ${t.late_duration} (${t.deadline_wib})`
      : (t.deadline ? t.deadline_wib : "tanpa deadline");
    return `• **${t.number_str}** — ${t.title} | PIC: ${pic} | Board: ${t.board_name} | ${dlInfo}`;
  });
  if (tasks.length > limit) {
    lines.push(`• ...dan ${tasks.length - limit} tugas lainnya.`);
  }
  return lines.join("\n");
}

function buildCapabilityHelpMessage(
  intel: ReturnType<typeof buildWorkspaceIntelligence>,
  scope?: AssistantAccessScope
): string {
  const effectiveScope = scope || {
    isSuperAdmin: true,
    userId: "",
    divisionName: "",
    divisionKey: "",
    divisionFamily: "",
    canQuerySalesPipeline: true,
    salesAccessMode: "all" as const,
    scopeLabel: "Seluruh Workspace"
  };

  if (!effectiveScope.isSuperAdmin) {
    const divLabel = effectiveScope.divisionName ? `Divisi ${effectiveScope.divisionName}` : "tugas & jadwal pribadi Anda";
    const lines = [
      `Halo! Saya **Asli**, asisten kerja harian Anda di **${intel.workspace_name}**.`,
      `Cakupan akses Anda saat ini: **${effectiveScope.scopeLabel}**. Anda bisa bertanya dengan bahasa sehari-hari, misalnya:`,
      ``,
      `📌 **Cek Pekerjaan & Jadwal ${effectiveScope.divisionName ? `Tim ${effectiveScope.divisionName}` : "Anda"}**`,
      `• _"Apa saja pekerjaan saya yang harus diselesaikan hari ini?"_`,
      ...(effectiveScope.divisionName
        ? [
            `• _"Bagaimana kondisi beban kerja tim ${effectiveScope.divisionName}?"_`,
            `• _"Apakah ada pekerjaan di Divisi ${effectiveScope.divisionName} yang lewat batas waktu?"_`
          ]
        : [`• _"Apakah ada tugas saya yang lewat batas waktu?"_`])
    ];

    if (effectiveScope.canQuerySalesPipeline) {
      lines.push(
        ``,
        `💼 **Pantau Pipeline Sales, Legal & Tagihan**`,
        ...(effectiveScope.salesAccessMode === "legal"
          ? [`• _"Dokumen NDA atau PKS mana yang masih ditunggu?"_`]
          : effectiveScope.salesAccessMode === "finance"
          ? [`• _"Cek tagihan invoice yang sudah jatuh tempo"_`]
          : [
              `• _"Ada deal klien yang perlu di-follow up hari ini?"_`,
              `• _"Dokumen NDA atau PKS mana yang masih ditunggu?"_`,
              `• _"Cek tagihan invoice yang sudah jatuh tempo"_`
            ])
      );
    }

    lines.push(
      ``,
      `☕ **Ngobrol Santai & Topik Bebas**`,
      `• _"Rekomendasi menu makan siang yang enak hari ini dong"_`,
      `• _"Kasih tebak-tebakan lucu biar gak ngantuk"_`,
      `• _"Rekomendasi film, resep kopi, tips liburan, atau pengetahuan umum apa saja"_`,
      ``,
      `⚡ **Pintasan Cepat**`,
      `• Buat tugas baru: \`/task [judul] @nama deadline besok\``,
      `• Ringkasan pagi: \`/morning-brief\` · Jadwal rapat: \`/meeting Judul | besok | 14:00\``,
      ``,
      `_Cakupan data internal: ${divLabel} (akses lintas divisi khusus Super Admin)._`
    );
    return lines.join("\n");
  }

  const divNames = intel.divisions.map((d) => d.name).join(", ") || "Marketing, Sales, IT, Finance, Legal, HRGA, Management";
  return [
    `Halo! Saya **Asli**, asisten kerja & teman ngobrol santai Anda di **${intel.workspace_name}**.`,
    `Selain bantu urusan kerja (sebagai **Super Admin**, Anda bisa cek data semua divisi & pekerjaan siapa saja), Anda juga bebas ajak saya ngobrol santai soal apa pun di luar kerjaan:`,
    ``,
    `📌 **Cek Pekerjaan & Jadwal Tim**`,
    `• _"Apa saja pekerjaan saya yang harus diselesaikan hari ini?"_`,
    `• _"Bagaimana kondisi beban kerja tim Sales atau Marketing?"_`,
    `• _"Apakah ada pekerjaan yang lewat batas waktu?"_`,
    ``,
    `💼 **Pantau Pipeline Sales, Legal & Tagihan**`,
    `• _"Ada deal klien yang perlu di-follow up hari ini?"_`,
    `• _"Dokumen NDA atau PKS mana yang masih ditunggu?"_`,
    `• _"Cek tagihan invoice yang sudah jatuh tempo"_`,
    ``,
    `☕ **Ngobrol Santai & Topik Bebas**`,
    `• _"Rekomendasi makan siang atau kopi enak dong"_`,
    `• _"Kasih tebak-tebakan atau jokes biar rileks"_`,
    `• _"Bahas film, musik, resep, traveling, tips hidup, atau pengetahuan umum apa pun"_`,
    ``,
    `⚡ **Pintasan Cepat**`,
    `• Buat tugas baru: \`/task [judul] @nama deadline besok\``,
    `• Ringkasan pagi: \`/morning-brief\` · Jadwal rapat: \`/meeting Judul | besok | 14:00\``,
    ``,
    `_Divisi aktif yang terhubung: ${divNames}_`
  ].join("\n");
}

function formatFullOverview(
  intel: ReturnType<typeof buildWorkspaceIntelligence>,
  scope?: AssistantAccessScope
): string {
  const isSuperAdmin = scope ? scope.isSuperAdmin : true;
  const scopeTitle = isSuperAdmin ? "Workspace" : scope?.scopeLabel || "Divisi Anda";

  const topDivs = intel.divisions.map((d) => {
    const lateTag = d.overdue_tasks.length > 0 ? `, ${d.overdue_tasks.length} telat` : "";
    return `• **${d.name}** (${d.member_count} orang): **${d.load_status_label}** — ${d.active_tasks_count} aktif${lateTag}, ${d.done_tasks_count} selesai`;
  });

  const sections: string[] = [
    `📊 **Ringkasan Lengkap ${scopeTitle} (${intel.generated_at_wib})**`,
    ``,
    `👥 **Employee:** **${intel.employees.total} orang** (${intel.employees.active} aktif, ${intel.employees.online} sedang online)`,
    `⚡ **Beban Kerja Employee:** ${intel.workload_summary.optimal_count} Optimal · ${intel.workload_summary.stabil_count} Stabil · ${intel.workload_summary.pressure_count} Under Pressure`,
    `📌 **Tugas (Task):** **${intel.tasks.total} total** (${intel.tasks.active} aktif, ${intel.tasks.done} selesai, **${intel.tasks.overdue_count} telat/overdue**, ${intel.tasks.under_6h_count} deadline <6 jam)`,
    `🗂️ **Proyek & Board:** ${intel.projects.length} proyek · ${intel.boards.length} board divisi`,
    `📰 **Beranda & Chat:** ${intel.feed.posts_count} postingan (${intel.feed.comments_count} komentar) · ${intel.chat.groups_count} grup chat · ${intel.polls.length} polling`,
    isSuperAdmin
      ? `📅 **Jadwal & Akses:** ${intel.meetings.upcoming.length} meeting mendatang · ${intel.access_requests.pending_count} permintaan akses pending · ${intel.drive.total} shortcut Drive`
      : `📅 **Jadwal & Drive:** ${intel.meetings.upcoming.length} meeting mendatang · ${intel.drive.total} shortcut Drive`,
    ...(topDivs.length > 0
      ? [
          ``,
          isSuperAdmin ? `🏢 **Status Load per Divisi:**` : `🏢 **Status Load ${scopeTitle}:**`,
          ...topDivs
        ]
      : [])
  ];

  if (intel.tasks.overdue_count > 0) {
    sections.push(``, `🚨 **Tugas Telat Teratas:**`, formatTaskListLines(intel.tasks.overdue_list, 3));
  }

  return sections.join("\n");
}

export function answerWorkspaceQuestionDeterministically(
  question: string,
  db: Record<string, any>,
  senderUser?: any,
  now = new Date(),
  precomputed?: { scopedDb?: Record<string, any>; scope?: AssistantAccessScope; intel?: ReturnType<typeof buildWorkspaceIntelligence> }
): string {
  const scopeCheck = precomputed?.scope
    ? { allowed: true }
    : detectAssistantScopeViolation(question, db, senderUser);
  if (!scopeCheck.allowed && scopeCheck.replyText) {
    return scopeCheck.replyText;
  }

  const scopedPair = precomputed?.scopedDb && precomputed?.scope
    ? { scopedDb: precomputed.scopedDb, scope: precomputed.scope }
    : createDivisionScopedDb(db, senderUser);
  const { scopedDb, scope } = scopedPair;
  const intel = precomputed?.intel || buildWorkspaceIntelligence(scopedDb, senderUser, now);
  const norm = normalizeText(question);

  if (!norm) {
    return buildCapabilityHelpMessage(intel, scope);
  }

  if (scope.canQuerySalesPipeline) {
    const salesAns = answerSalesPipelineQuery(question, scopedDb, senderUser);
    if (salesAns.handled) {
      return salesAns.text;
    }
  }

  const targetDiv = findMentionedDivision(norm, intel);
  const targetPerson = findMentionedPerson(norm, intel);
  const targetLabel = findMentionedLabel(norm, intel);
  const targetProject = findMentionedProject(norm, intel);
  const asksAboutMe = /\b(saya|aku|punyaku|milikku|taskku|tugasku|gue|gw)\b/i.test(norm);

  const hasOverdueKw = /(telat|terlambat|terlewat|overdue|molor|lewat batas|lewat deadline|lewat tenggat)/i.test(norm);
  const hasDeadlineKw = /(deadline|tenggat|jatuh tempo|6 jam|hari ini|besok|mendesak|urgent deadline)/i.test(norm);
  const hasLoadKw = /(\bload\b|beban|kapasitas|workload|optimal|stabil|pressure|under pressure|sibuk|padat|luang|santai|kosong|overload|performa tim|kondisi tim)/i.test(norm);
  const hasEmployeeKw = /(employee|karyawan|pegawai|karyawati|staff|staf|\bmbr\b|member|anggota|orang|personil|sdm|headcount|siapa saja|siapa aja|online|hadir)/i.test(norm);
  const hasTaskKw = /(task|tugas|pekerjaan|kerjaan|todo|progress|review|done|selesai|prioritas|urgent|high|medium|low|kanban)/i.test(norm);
  const hasOverviewKw = /(ringkasan|overview|summary|laporan|briefing|semua data|rekap|statistik|dashboard|apa kabar workspace|kondisi workspace)/i.test(norm);
  const hasHelpKw = /^(halo|hai|hi|hello|pagi|siang|sore|malam|tes|test|p)\b|(\bbantuan\b|\bhelp\b|bisa apa|bisa tanya|fitur|perintah|panduan|menu)/i.test(norm);
  const hasAccessKw = /(akses|permintaan|request|approval|setuju|undangan|invite|pending)/i.test(norm);
  const hasProjectKw = /(proyek|project)/i.test(norm);
  const hasBoardKw = /(board|papan|divisi|departemen|struktur|organisasi|org)/i.test(norm);
  const hasFeedKw = /(feed|beranda|postingan|post|trending|pengumuman|berita)/i.test(norm);
  const hasPollKw = /(poll|polling|voting|vote|suara|survey|survei)/i.test(norm);
  const hasChatKw = /(grup|group|chat|percakapan|pesan|obrolan)/i.test(norm);
  const hasMeetingKw = /(meeting|rapat|jadwal|agenda|kalender|event)/i.test(norm);
  const hasReminderKw = /(reminder|pengingat)/i.test(norm);
  const hasDriveKw = /(drive|dokumen|file|folder|shortcut)/i.test(norm);
  const hasActivityKw = /(aktivitas|activity|riwayat|history|log)/i.test(norm);

  // Greeting / Help (only when it's strictly greeting or asking what bot can do, without specific data query)
  if (hasHelpKw && !hasOverdueKw && !hasLoadKw && !hasEmployeeKw && !hasTaskKw && !hasOverviewKw && !hasProjectKw && !hasFeedKw && !hasPollKw && !hasMeetingKw && !hasAccessKw && !targetDiv) {
    return buildCapabilityHelpMessage(intel, scope);
  }

  // Full Overview
  if (hasOverviewKw && !targetDiv && !targetPerson && !hasOverdueKw && !hasLoadKw && !hasEmployeeKw) {
    return formatFullOverview(intel, scope);
  }

  const answerBlocks: string[] = [];

  // 1. Specific Division / Team queries (e.g. "load team marketing", "tugas telat team marketing", "employee marketing")
  if (targetDiv) {
    const matchedMultipleSpecific = (hasEmployeeKw ? 1 : 0) + (hasLoadKw ? 1 : 0) + (hasOverdueKw ? 1 : 0);

    if (hasOverdueKw) {
      answerBlocks.push(
        `⏰ **Tugas Telat (Overdue) — Tim ${targetDiv.name}: ${targetDiv.overdue_tasks.length} tugas**` +
        (targetDiv.overdue_tasks.length > 0
          ? `\n${formatTaskListLines(targetDiv.overdue_tasks, 10)}`
          : `\nSemua tugas di tim **${targetDiv.name}** masih sesuai tenggat waktu (tidak ada yang terlambat).`)
      );
    }

    if (hasLoadKw || (!hasOverdueKw && !hasEmployeeKw && !hasDeadlineKw)) {
      const mLines = targetDiv.members.length > 0
        ? targetDiv.members.map((m) => `• **${m.name}** (${m.job_title}): **${m.status_label}** — ${m.active} tugas aktif (${m.share}% beban workspace) · _${m.status_reason}_`).join("\n")
        : "• Belum ada anggota yang terdaftar di divisi ini.";

      answerBlocks.push([
        `📊 **Load / Beban Kerja Tim ${targetDiv.name}: ${targetDiv.load_status_label}**`,
        `• Alasan status: ${targetDiv.load_reason}`,
        `• Anggota tim: **${targetDiv.member_count} orang** (${targetDiv.member_status_counts.optimal} Optimal, ${targetDiv.member_status_counts.stabil} Stabil, ${targetDiv.member_status_counts.pressure} Under Pressure)`,
        `• Beban tugas tim: **${targetDiv.active_tasks_count} aktif** (${targetDiv.share_percent}% dari total tugas aktif workspace) · **${targetDiv.done_tasks_count} selesai** · **${targetDiv.overdue_tasks.length} telat** · **${targetDiv.under_6h_tasks.length} deadline < 6 jam** · **${targetDiv.due_tomorrow_tasks.length} deadline besok**`,
        ``,
        `👤 **Rincian Beban per Anggota ${targetDiv.name}:**`,
        mLines
      ].join("\n"));
    }

    if (hasEmployeeKw) {
      const empLines = targetDiv.members.length > 0
        ? targetDiv.members.map((m) => `• **${m.name}** — ${m.job_title} (${m.online ? "Online" : "Offline"} · Load: ${m.status_label}, ${m.active} tugas aktif)`).join("\n")
        : "• Belum ada employee di divisi ini.";
      answerBlocks.push(`👥 **Anggota Tim ${targetDiv.name}: ${targetDiv.member_count} orang** (${targetDiv.online_count} online)\n${empLines}`);
    }

    if (hasDeadlineKw && !hasOverdueKw) {
      const urgentDiv = [...targetDiv.overdue_tasks, ...targetDiv.under_6h_tasks, ...targetDiv.due_today_tasks, ...targetDiv.due_tomorrow_tasks];
      const uniqueUrgent = Array.from(new Map(urgentDiv.map((t) => [t.id, t])).values());
      answerBlocks.push(
        `📅 **Deadline Mendesak Tim ${targetDiv.name}:**\n` +
        `• Telat: ${targetDiv.overdue_tasks.length} | < 6 jam: ${targetDiv.under_6h_tasks.length} | Hari ini: ${targetDiv.due_today_tasks.length} | Besok: ${targetDiv.due_tomorrow_tasks.length}\n` +
        (uniqueUrgent.length > 0 ? formatTaskListLines(uniqueUrgent, 8) : "• Tidak ada tugas dengan deadline mendesak dalam 2 hari ke depan.")
      );
    }

    if (hasTaskKw && !hasOverdueKw && !hasLoadKw && !hasDeadlineKw && matchedMultipleSpecific === 0) {
      answerBlocks.push(
        `📌 **Daftar Tugas Tim ${targetDiv.name}:** ${targetDiv.total_tasks} total (${targetDiv.active_tasks_count} aktif, ${targetDiv.done_tasks_count} selesai, ${targetDiv.overdue_tasks.length} telat)\n` +
        (targetDiv.active_tasks.length > 0 ? formatTaskListLines(targetDiv.active_tasks, 8) : "• Tidak ada tugas aktif di tim ini.")
      );
    }

    if (answerBlocks.length > 0) return answerBlocks.join("\n\n");
  }

  // 2. Specific Person (or "Tugas saya / load saya")
  if (targetPerson || (asksAboutMe && intel.my_summary)) {
    const person = targetPerson || intel.my_summary?.workload;
    if (person) {
      const personTasks = intel.tasks.all_active.filter((t) => t.assignee_ids.includes(person.user_id));
      const personOverdue = intel.tasks.overdue_list.filter((t) => t.assignee_ids.includes(person.user_id));
      const roleDivLabel = formatPersonRoleDivision(person);

      if (hasOverdueKw) {
        return `⏰ **Tugas Telat ${person.name}: ${personOverdue.length} tugas**\n` +
          (personOverdue.length > 0 ? formatTaskListLines(personOverdue, 8) : `Tidak ada tugas ${person.name} yang melewati tenggat waktu.`);
      }
      return [
        `👤 **Profil & Beban Kerja: ${person.name}**${roleDivLabel ? ` (${roleDivLabel})` : ""}`,
        `• Status Load: **${person.status_label}** — ${person.status_reason}`,
        `• Tugas Aktif: **${person.active} tugas** (${person.share}% beban workspace) · Selesai: **${person.done}** · Telat: **${person.overdue}** · Deadline < 6 jam: **${person.under_6h}**`,
        ``,
        `📌 **Tugas Aktif ${person.name}:**`,
        personTasks.length > 0 ? formatTaskListLines(personTasks, 8) : "• Tidak ada tugas aktif saat ini."
      ].join("\n");
    }
  }

  // 3. Employees / Members count & list
  if (hasEmployeeKw) {
    const byDeptLines = intel.divisions
      .filter((d) => d.member_count > 0)
      .map((d) => {
        const names = d.members.map((m) => `${m.name}${m.online ? " 🟢" : ""}`).join(", ");
        return `• **${d.name}**: ${d.member_count} orang (${names})`;
      });
    const emptyDepts = intel.divisions.filter((d) => d.member_count === 0).map((d) => d.name);

    const empText = [
      `👥 **Data Employee ${scope.isSuperAdmin ? intel.workspace_name : scope.scopeLabel}**`,
      `• Total Employee: **${intel.employees.total} orang** (${intel.employees.active} aktif, ${intel.employees.online} sedang online)`,
      ...(intel.employees.inactive > 0 ? [`• Nonaktif/Suspended: ${intel.employees.inactive} orang`] : []),
      ...(scope.isSuperAdmin && intel.access_requests.pending_count > 0 ? [`• Menunggu Approval Akses: ${intel.access_requests.pending_count} orang`] : []),
      ``,
      `🏢 **Sebaran per Divisi:**`,
      ...(byDeptLines.length ? byDeptLines : ["• Belum ada employee terdaftar."]),
      ...(emptyDepts.length ? [`• _Divisi belum memiliki anggota: ${emptyDepts.join(", ")}_`] : [])
    ].join("\n");
    answerBlocks.push(empText);
  }

  // 4. Overdue / Late tasks
  if (hasOverdueKw) {
    const divLateSummary = intel.divisions
      .filter((d) => d.overdue_tasks.length > 0)
      .map((d) => `• **${d.name}**: ${d.overdue_tasks.length} tugas telat`)
      .join("\n");

    answerBlocks.push([
      `⏰ **Laporan Tugas Telat (Overdue) ${scope.isSuperAdmin ? "Workspace" : scope.scopeLabel}: ${intel.tasks.overdue_count} tugas**`,
      intel.tasks.overdue_count > 0
        ? `Sebaran per Divisi:\n${divLateSummary || "- Tersebar di board"}\n\n📋 **Daftar Tugas Telat:**\n${formatTaskListLines(intel.tasks.overdue_list, 10)}`
        : `Semua **${intel.tasks.active} tugas aktif** berada dalam tenggat waktu (0 tugas terlambat).`
    ].join("\n"));
  }

  // 5. Global Workload / Load (Optimal / Stabil / Under Pressure)
  if (hasLoadKw) {
    const wantsBusiest = /(paling sibuk|paling padat|terpadat|overload|paling berat|under pressure|tertinggi)/i.test(norm);
    const wantsFree = /(paling santai|paling luang|kosong|tersedia|available|ringan|terendah)/i.test(norm);

    const sortedPeople = [...intel.workload_summary.people].sort((a, b) => {
      const rank = { pressure: 3, stabil: 2, optimal: 1 };
      return (rank[b.status] - rank[a.status]) || (b.active - a.active);
    });

    const filteredPeople = wantsBusiest
      ? sortedPeople.filter((p) => p.status === "pressure" || p.active > 0)
      : wantsFree
        ? [...sortedPeople].reverse().filter((p) => p.status === "optimal")
        : sortedPeople;

    const divLoadLines = intel.divisions.map((d) =>
      `• **${d.name}** (${d.member_count} orang): **${d.load_status_label}** — ${d.active_tasks_count} tugas aktif (${d.overdue_tasks.length} telat) · _${d.load_reason}_`
    );

    const peopleLoadLines = (filteredPeople.length ? filteredPeople : sortedPeople).map((p) =>
      `• **${p.name}** (${p.department}): **${p.status_label}** — ${p.active} aktif (${p.share}%), ${p.overdue} telat · _${p.status_reason}_`
    );

    answerBlocks.push([
      `📊 **Analisa Load / Beban Kerja ${scope.isSuperAdmin ? "Workspace" : scope.scopeLabel}**`,
      `• Ringkasan Employee: **${intel.workload_summary.optimal_count} Optimal** · **${intel.workload_summary.stabil_count} Stabil** · **${intel.workload_summary.pressure_count} Under Pressure**`,
      `• Total Tugas Aktif Berjalan: **${intel.workload_summary.total_active_tasks} tugas**`,
      ``,
      `🏢 **Load per Divisi:**`,
      ...divLoadLines,
      ``,
      `👤 **Load per Employee${wantsBusiest ? " (Tertinggi / Sibuk)" : wantsFree ? " (Kapasitas Luang)" : ""}:**`,
      ...peopleLoadLines
    ].join("\n"));
  }

  // 6. Urgent deadlines (non-overdue)
  if (hasDeadlineKw && !hasOverdueKw) {
    const urgentAll = [...intel.tasks.under_6h_list, ...intel.tasks.due_today_list, ...intel.tasks.due_tomorrow_list];
    const uniqueUrgent = Array.from(new Map(urgentAll.map((t) => [t.id, t])).values());
    answerBlocks.push([
      `⏳ **Monitoring Deadline Terdekat (${intel.generated_at_wib})**`,
      `• Terlewat (Overdue): **${intel.tasks.overdue_count}** | < 6 Jam: **${intel.tasks.under_6h_count}** | Hari Ini: **${intel.tasks.due_today_count}** | Besok: **${intel.tasks.due_tomorrow_count}**`,
      uniqueUrgent.length > 0
        ? `\n📋 **Daftar Tugas Deadline Terdekat:**\n${formatTaskListLines(uniqueUrgent, 8)}`
        : `\nTidak ada tugas dengan deadline mendesak dalam 48 jam ke depan.`
    ].join("\n"));
  }

  // 7. Brand / Label specific tasks
  if (targetLabel) {
    const labelTasks = intel.tasks.all_active.filter((t) => t.label_names.includes(targetLabel.name));
    answerBlocks.push([
      `🏷️ **Data Tugas Brand / Label: ${targetLabel.name}**`,
      `• Total: **${targetLabel.total} tugas** (${targetLabel.active} aktif, ${targetLabel.done} selesai, ${targetLabel.overdue} telat)`,
      labelTasks.length > 0 ? `\n${formatTaskListLines(labelTasks, 8)}` : `\nTidak ada tugas aktif untuk label **${targetLabel.name}**.`
    ].join("\n"));
  }

  // 8. Project specific or project list
  if (targetProject || hasProjectKw) {
    if (targetProject) {
      const pTasks = intel.tasks.all_active.filter((t) => t.project_id === targetProject.id);
      answerBlocks.push([
        `🗂️ **Detail Proyek: ${targetProject.name}** (Status: ${targetProject.status})`,
        `• Progress: **${targetProject.progress_percent}%** (${targetProject.done_tasks}/${targetProject.total_tasks} tugas selesai, ${targetProject.active_tasks} aktif, ${targetProject.overdue_tasks} telat)`,
        pTasks.length > 0 ? `\n${formatTaskListLines(pTasks, 6)}` : ``
      ].filter(Boolean).join("\n"));
    } else {
      const pLines = intel.projects.length
        ? intel.projects.map((p) => `• **${p.name}** (${p.status}) — ${p.progress_percent}% (${p.done_tasks}/${p.total_tasks} tugas selesai, ${p.overdue_tasks} telat)`)
        : ["• Belum ada proyek yang dibuat."];
      answerBlocks.push(`🗂️ **Daftar Proyek (${intel.projects.length} proyek):**\n${pLines.join("\n")}`);
    }
  }

  // 9. General Task Breakdown
  if (hasTaskKw && !hasOverdueKw && !hasLoadKw && !hasDeadlineKw && !targetLabel && !targetProject) {
    const statusMapLabel: Record<string, string> = {
      todo: "To Do",
      in_progress: "In Progress",
      in_review: "In Review",
      done: "Done"
    };
    const stLines = Object.entries(intel.tasks.by_status)
      .map(([k, v]) => `${statusMapLabel[k] || k}: **${v}**`)
      .join(" · ");
    const prLines = Object.entries(intel.tasks.by_priority)
      .map(([k, v]) => `${k.toUpperCase()}: **${v}**`)
      .join(" · ");
    const boardLines = intel.boards
      .map((b) => `• **${b.name}**: ${b.tasks_total} total (${b.tasks_active} aktif, ${b.tasks_overdue} telat)`)
      .join("\n");

    answerBlocks.push([
      `📌 **Statistik Tugas ${scope.isSuperAdmin ? "Workspace" : scope.scopeLabel}: ${intel.tasks.total} total** (${intel.tasks.active} aktif · ${intel.tasks.done} selesai · ${intel.tasks.overdue_count} telat)`,
      stLines ? `• Per Status: ${stLines}` : "",
      prLines ? `• Per Prioritas: ${prLines}` : "",
      `• Belum Di-assign (Unassigned): ${intel.tasks.unassigned_active} tugas aktif`,
      ``,
      `📋 **Sebaran per Board:**`,
      boardLines || "• Belum ada board.",
      ...(intel.tasks.all_active.length > 0 ? [``, `⚡ **Tugas Aktif Terbaru:**`, formatTaskListLines(intel.tasks.all_active, 6)] : [])
    ].filter(Boolean).join("\n"));
  }

  // 10. Boards / Org structure
  if (hasBoardKw && !hasEmployeeKw && !hasLoadKw && !hasTaskKw) {
    const bLines = intel.boards.map((b) => `• **${b.name}** (Divisi ${b.department}): ${b.tasks_total} tugas (${b.tasks_active} aktif, ${b.tasks_overdue} telat)`);
    answerBlocks.push(`🧩 **Daftar Board ${scope.isSuperAdmin ? "& Divisi" : scope.scopeLabel} (${intel.boards.length} board):**\n${bLines.join("\n")}`);
  }

  // 11. Access Requests / Invitations (Super Admin only)
  if (hasAccessKw && scope.isSuperAdmin) {
    const reqLines = intel.access_requests.pending_list.map((r) => `• **${r.name}** (${r.email}) — Divisi ${r.department} [${r.type}]`);
    answerBlocks.push([
      `🔐 **Permintaan Akses & Undangan**`,
      `• Permintaan Akses Pending: **${intel.access_requests.pending_count}**`,
      `• Undangan Terkirim Pending: **${intel.access_requests.pending_invitations_count}**`,
      ...(reqLines.length ? [`\nDaftar Pending:\n${reqLines.join("\n")}`] : [`\nTidak ada permintaan akses yang menunggu approval.`])
    ].join("\n"));
  }

  // 12. Feed Beranda
  if (hasFeedKw) {
    const pLines = intel.feed.latest_posts.map((p) => `• **${p.author}** (${p.created_at}): "${p.content || "(Lampiran/media)"}" — ❤️ ${p.likes} · 💬 ${p.comments}`);
    answerBlocks.push([
      `📰 **Feed Beranda Workspace**`,
      `• Total Postingan: **${intel.feed.posts_count}** · Total Komentar: **${intel.feed.comments_count}**`,
      ...(intel.feed.top_post ? [`• Postingan Terpopuler: **${intel.feed.top_post.author}** (❤️ ${intel.feed.top_post.likes}): "${intel.feed.top_post.content}"`] : []),
      ...(pLines.length ? [`\nPostingan Terbaru:\n${pLines.join("\n")}`] : [`\nBelum ada postingan di Beranda.`])
    ].join("\n"));
  }

  // 13. Polls
  if (hasPollKw) {
    const pollLines = intel.polls.map((pl) => {
      const optStr = pl.options.map((o: { text: string; votes: number }) => `${o.text} (${o.votes})`).join(", ");
      return `• **${pl.question}** — ${pl.total_votes} suara [${pl.closed ? "Selesai" : "Aktif"}]\n  Opsi: ${optStr}`;
    });
    answerBlocks.push(
      `📊 **Data Polling (${intel.polls.length} polling):**\n` +
      (pollLines.length ? pollLines.join("\n") : "• Belum ada polling yang dibuat di chat grup.")
    );
  }

  // 14. Chat & Groups
  if (hasChatKw) {
    const gLines = intel.chat.groups.map((g) => `• **${g.name}** (${g.members_count} anggota)`);
    answerBlocks.push([
      `💬 **Statistik Chatting & Grup**`,
      `• Grup Chat: **${intel.chat.groups_count}** · Percakapan DM: **${intel.chat.dm_count}** · Total Pesan Tersimpan: **${intel.chat.messages_count}**`,
      ...(gLines.length ? [`\nDaftar Grup:\n${gLines.join("\n")}`] : [])
    ].join("\n"));
  }

  // 15. Meetings / Schedules
  if (hasMeetingKw) {
    const mLines = intel.meetings.upcoming.map((m) => `• **${m.title}** — ${m.when}${m.location && m.location !== "-" ? ` (${m.location})` : ""}`);
    answerBlocks.push([
      `📅 **Jadwal & Meeting (${intel.meetings.total} total, ${intel.meetings.upcoming.length} mendatang)**`,
      mLines.length ? mLines.join("\n") : "• Tidak ada jadwal meeting mendatang."
    ].join("\n"));
  }

  // 16. Reminders
  if (hasReminderKw) {
    const rLines = intel.reminders.pending.map((r) => `• ${r.title}${r.due ? ` (${r.due})` : ""}`);
    answerBlocks.push(
      `🔔 **Pengingat Aktif: ${intel.reminders.pending.length} dari ${intel.reminders.total} total**\n` +
      (rLines.length ? rLines.join("\n") : "• Tidak ada pengingat yang belum selesai.")
    );
  }

  // 17. Drive
  if (hasDriveKw) {
    const dLines = intel.drive.items.map((d) => `• **${d.title}** (${d.division})`);
    answerBlocks.push(
      `📁 **Shortcut Google Drive & Dokumen (${intel.drive.total} item):**\n` +
      (dLines.length ? dLines.join("\n") : "• Belum ada shortcut Drive.")
    );
  }

  // 18. Recent Activity
  if (hasActivityKw) {
    answerBlocks.push(
      `🕒 **Aktivitas Terbaru Workspace:**\n` +
      (intel.activity_recent.length ? intel.activity_recent.map((a) => `• ${a}`).join("\n") : "• Belum ada log aktivitas terbaru.")
    );
  }

  if (answerBlocks.length > 0) {
    return answerBlocks.join("\n\n");
  }

  // Smart fallback: return concise live overview + tip so user always gets real data
  const fallbackTip = scope.isSuperAdmin
    ? `💡 _Tips: Anda bisa tanya lebih spesifik, misalnya "Berapa jumlah employee?", "Berapa load team Marketing?", "Tugas yang telat di IT?", atau "Feed & polling terbaru"._`
    : `💡 _Tips: Anda bisa tanya lebih spesifik seputar ${scope.scopeLabel}, misalnya "Tugas saya hari ini?", "Bagaimana beban kerja tim ${scope.divisionName || "saya"}?", atau "Tugas yang telat?"._`;
  return [
    `Saya sudah memeriksa data langsung ${scope.isSuperAdmin ? "workspace" : scope.scopeLabel} untuk pertanyaan: _"${question}"_`,
    ``,
    formatFullOverview(intel, scope),
    ``,
    fallbackTip
  ].join("\n");
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
}

function formatPersonRoleDivision(person: { job_title?: string; department?: string }): string {
  const rawTitle = String(person?.job_title || "").trim();
  const rawDept = String(person?.department || "").trim();
  const isGenericTitle = !rawTitle || /^(anggota tim|employee|member|user|staff member)$/i.test(rawTitle);
  const titlePart = isGenericTitle ? "" : rawTitle;
  const deptPart = rawDept && rawDept.toLowerCase() !== "umum" ? rawDept : "";
  if (titlePart && deptPart) {
    if (titlePart.toLowerCase() === deptPart.toLowerCase()) return deptPart;
    return `${titlePart} - ${deptPart}`;
  }
  return titlePart || deptPart || rawDept || "";
}

function buildFullOverviewReport(
  intel: ReturnType<typeof buildWorkspaceIntelligence>,
  scope?: AssistantAccessScope
): AssistantReportPayload {
  const isSuperAdmin = scope ? scope.isSuperAdmin : true;
  const scopeTitle = isSuperAdmin ? "Workspace" : scope?.scopeLabel || "Divisi Anda";
  const completionPct = intel.tasks.total > 0 ? Math.round((intel.tasks.done / intel.tasks.total) * 100) : 100;
  return buildSummaryReportPayload({
    title: `Ringkasan Lengkap ${scopeTitle}`,
    subtitle: `${isSuperAdmin ? intel.workspace_name : scopeTitle} · ${intel.generated_at_wib}`,
    progressPercent: completionPct,
    progressLabel: "Penyelesaian tugas",
    progressTone: intel.tasks.overdue_count === 0 ? "good" : "brand",
    stats: [
      { label: "Employee", value: String(intel.employees.active), sublabel: `${intel.employees.online} online`, tone: "strong" },
      { label: "Tugas Aktif", value: String(intel.tasks.active), sublabel: `${intel.tasks.total} total`, tone: "strong" },
      { label: "Selesai", value: String(intel.tasks.done), tone: intel.tasks.done > 0 ? "good" : "default" },
      { label: "Terlambat", value: String(intel.tasks.overdue_count), tone: intel.tasks.overdue_count > 0 ? "danger" : "good" }
    ],
    metrics: [
      { label: `${intel.workload_summary.optimal_count} optimal`, tone: "good" },
      { label: `${intel.workload_summary.stabil_count} stabil`, tone: "warn" },
      { label: `${intel.workload_summary.pressure_count} under pressure`, tone: intel.workload_summary.pressure_count > 0 ? "danger" : "good" },
      { label: `${intel.projects.length} proyek · ${intel.boards.length} board` }
    ],
    rows: intel.divisions.map((d) => ({
      id: d.key || d.name,
      section: isSuperAdmin ? "Status Load per Divisi" : `Status Load ${scopeTitle}`,
      title: `Divisi ${d.name}`,
      subtitle: `${d.member_count} anggota · ${d.done_tasks_count}/${d.total_tasks} selesai · ${d.active_tasks_count} aktif${d.overdue_tasks.length > 0 ? ` · ${d.overdue_tasks.length} telat` : ""}`,
      status_label: d.load_status_label,
      status_tone: d.load_status === "pressure" ? "danger" : d.load_status === "stabil" ? "warn" : "good",
      progress: d.total_tasks > 0 ? Math.round((d.done_tasks_count / d.total_tasks) * 100) : 100,
      href: "/tasks"
    })),
    ctaLabel: "Buka Tugas",
    ctaHref: "/tasks"
  });
}

function extractStructuredReport(
  question: string,
  intel: ReturnType<typeof buildWorkspaceIntelligence>,
  scope?: AssistantAccessScope
): AssistantReportPayload | null {
  const isSuperAdmin = scope ? scope.isSuperAdmin : true;
  const scopeLabel = isSuperAdmin ? intel.workspace_name : (scope?.scopeLabel || intel.workspace_name);
  const norm = normalizeText(question);
  if (!norm) return null;

  const targetDiv = findMentionedDivision(norm, intel);
  const targetPerson = findMentionedPerson(norm, intel);
  const targetLabel = findMentionedLabel(norm, intel);
  const targetProject = findMentionedProject(norm, intel);
  const asksAboutMe = /\b(saya|aku|punyaku|milikku|taskku|tugasku|gue|gw)\b/i.test(norm);

  const hasExplicitWorkCtx = /(task|tugas|pekerjaan|kerjaan|deadline|tenggat|proyek|project|divisi|tim|team|employee|karyawan|pegawai|anggota|workspace|board|kanban|kpi|sla|meeting|rapat|beranda|feed|polling|drive|approval|akses)/i.test(norm);

  const hasOverdueKw = /(telat|terlambat|terlewat|overdue|molor|lewat batas|lewat deadline|lewat tenggat)/i.test(norm);
  const hasDeadlineKw =
    /(deadline|tenggat|jatuh tempo|6 jam|urgent deadline)/i.test(norm) ||
    (/(hari ini|besok|mendesak)/i.test(norm) && hasExplicitWorkCtx);
  const hasLoadKw =
    /(\bload\b|beban kerja|workload|kapasitas tim|kapasitas kerja|overload|under pressure|performa tim|kondisi tim|kinerja tim|kinerja karyawan)/i.test(norm) ||
    (/(beban|kapasitas|optimal|stabil|pressure|sibuk|padat|luang|kosong|profil|kinerja)/i.test(norm) && hasExplicitWorkCtx);
  const hasEmployeeKw =
    /(employee|karyawan|pegawai|karyawati|staff|staf|\bmbr\b|member|anggota|personil|sdm|headcount|yang online|sedang online|siapa online)/i.test(norm) ||
    (/(siapa saja|siapa aja)/i.test(norm) && /(divisi|tim|team|kantor|workspace|kerja|online|hadir|anggota|karyawan|employee|proyek|board)/i.test(norm));
  const hasTaskKw = /(task|tugas|pekerjaan|kerjaan|todo|progres kerja|progress kerja|in review|kanban|prioritas tugas)/i.test(norm) ||
    (/(progress|progres|review|done|selesai|prioritas|urgent)/i.test(norm) && hasExplicitWorkCtx);
  const hasOverviewKw = /(ringkasan|overview|summary|laporan|briefing|semua data|rekap|statistik|dashboard|apa kabar workspace|kondisi workspace)/i.test(norm);
  const hasHelpKw = /^(halo|hai|hi|hello|pagi|siang|sore|malam|tes|test|p)\b|(\bbantuan\b|\bhelp\b|bisa apa|bisa tanya|fitur|perintah|panduan|menu)/i.test(norm);
  const hasProjectKw = /(proyek|project)/i.test(norm);
  const hasBoardKw = /(board|papan tugas|daftar divisi|divisi|departemen|struktur organisasi)/i.test(norm);
  const hasAccessKw = /(permintaan akses|access request|undangan pending|approval pending|antrean approval|request akses|pending invite)/i.test(norm);
  const hasFeedKw = /(feed|beranda|postingan|pengumuman kantor|trending beranda|post workspace)/i.test(norm);
  const hasPollKw = /(poll|polling|voting|vote|survei workspace|survey workspace)/i.test(norm);
  const hasChatKw = /(grup chat|daftar grup|jumlah grup|statistik chat|statistik pesan|percakapan dm|total pesan|chat workspace)/i.test(norm);
  const hasMeetingKw = /(meeting|rapat|jadwal rapat|jadwal meeting|jadwal kerja|jadwal saya|agenda rapat|agenda kantor|kalender kerja)/i.test(norm);
  const hasReminderKw = /(reminder|pengingat)/i.test(norm);
  const hasDriveKw = /(google drive|\bdrive\b|shortcut drive|folder drive)/i.test(norm);
  const hasActivityKw = /(aktivitas workspace|aktivitas terbaru|aktivitas tim|riwayat aktivitas|log aktivitas|activity log)/i.test(norm);

  const hasAnyWorkspaceSignal = Boolean(
    targetDiv || targetPerson || targetLabel || targetProject ||
    hasOverdueKw || hasDeadlineKw || hasLoadKw || hasEmployeeKw || hasTaskKw ||
    hasOverviewKw || hasProjectKw || hasBoardKw || hasAccessKw || hasFeedKw ||
    hasPollKw || hasChatKw || hasMeetingKw || hasReminderKw || hasDriveKw || hasActivityKw
  );

  // Do not turn casual, general-knowledge, lifestyle, entertainment, or creative prompts into rigid work report cards
  const isCasualOrNonWork =
    /(buatin|buatkan|bikin|tulis|caption|strategi|ide|brainstorm|sop|translate|terjemah|email|surat|coding|script|hitung|kalkulasi|jokes|joke|lelucon|lucu|ngakak|tebak|pantun|resep|masak|makan siang|makan malam|sarapan|kuliner|kopi|nongkrong|jajanan|film|movie|drakor|anime|lagu|musik|konser|game|buku|novel|wisata|liburan|travel|healing|staycation|olahraga|gym|lari|tidur|ngantuk|capek|lelah|stres|burnout|curhat|semangatin|motivasi|quote|kutipan|puisi|cerita|dongeng|sejarah|fakta unik|trivia|cuaca|hujan|zodiak|horoskop|ngobrol|iseng|bosan|gabut|menurut kamu|menurutmu|pendapatmu|rekomendasi|saran dong|kenapa sih|mengapa|apa bedanya|apa arti|jelaskan tentang|ceritain)/i.test(
      norm
    );
  const asksWorkspaceRecommendation = /(rekomendasi|saran).*(siapa|assignee|orang|anggota|tim|divisi|task|tugas|proyek|beban)/i.test(norm);
  if (isCasualOrNonWork && !asksWorkspaceRecommendation && !targetDiv && !targetPerson && !targetProject) {
    return null;
  }

  // Pure greetings / help menu / casual chat stay conversational (handled by Gemini)
  if (!hasAnyWorkspaceSignal || (hasHelpKw && !hasAnyWorkspaceSignal)) return null;

  // 0. Full Workspace / Division Overview
  if (hasOverviewKw && !targetDiv && !targetPerson && !hasOverdueKw && !hasLoadKw && !hasEmployeeKw && !hasTaskKw && !hasProjectKw && !hasFeedKw && !hasPollKw && !hasChatKw && !hasMeetingKw) {
    return buildFullOverviewReport(intel, scope);
  }

  // 1. Specific Person (ANY query mentioning a person, or "tugas/load/profil saya")
  if (targetPerson || (asksAboutMe && intel.my_summary && (hasTaskKw || hasOverdueKw || hasDeadlineKw || hasLoadKw || hasOverviewKw))) {
    const person = targetPerson || intel.my_summary?.workload;
    if (person) {
      const personTasks = intel.tasks.all_active.filter((t) => t.assignee_ids.includes(person.user_id));
      const personOverdue = intel.tasks.overdue_list.filter((t) => t.assignee_ids.includes(person.user_id));
      const roleDiv = formatPersonRoleDivision(person);
      const personStats = [
        {
          label: "Tugas Aktif",
          value: String(person.active),
          sublabel: `${person.share}% beban tim`,
          tone: (person.active >= 8 ? "danger" : person.active >= 5 ? "warn" : "strong") as "danger" | "warn" | "strong"
        },
        {
          label: "Selesai",
          value: String(person.done),
          tone: (person.done > 0 ? "good" : "default") as "good" | "default"
        },
        {
          label: "Terlambat",
          value: String(person.overdue),
          tone: (person.overdue > 0 ? "danger" : "good") as "danger" | "good"
        },
        {
          label: "Deadline < 6j",
          value: String(person.under_6h),
          tone: (person.under_6h > 0 ? "warn" : "default") as "warn" | "default"
        }
      ];

      if (hasOverdueKw) {
        return buildTaskReportPayload({
          title: `Tugas Terlambat · ${person.name}`,
          subtitle: roleDiv || undefined,
          subjectUserId: person.user_id,
          subjectUserName: person.name,
          loadStatus: person.status,
          loadLabel: person.status_label,
          stats: personStats,
          tasks: personOverdue,
          doneCount: 0,
          totalCount: personOverdue.length,
          emptyNote: `Tidak ada tugas ${person.name} yang melewati tenggat waktu.`,
          ctaLabel: "Buka Profil",
          ctaHref: `/people/${person.user_id}`
        });
      }

      const isIdle = personTasks.length === 0 && person.done === 0;
      return buildTaskReportPayload({
        title: `Profil & Beban Kerja · ${person.name}`,
        subtitle: [roleDiv, person.status_reason].filter(Boolean).join(" · "),
        subjectUserId: person.user_id,
        subjectUserName: person.name,
        loadStatus: person.status,
        loadLabel: person.status_label,
        progressLabel: isIdle ? "Kapasitas siap" : undefined,
        stats: personStats,
        tasks: personTasks,
        doneCount: person.done,
        totalCount: person.done + personTasks.length,
        emptyNote: personTasks.length === 0
          ? (person.done > 0
              ? `Semua ${person.done} tugas selesai — kapasitas tersedia penuh.`
              : "Tidak ada tugas aktif saat ini — kapasitas tersedia penuh.")
          : undefined,
        ctaLabel: "Buka Profil",
        ctaHref: `/people/${person.user_id}`
      });
    }
  }

  // 2. Specific Division queries (overdue, deadline, tasks, load, or members)
  if (targetDiv) {
    const divStats = [
      { label: "Anggota", value: String(targetDiv.member_count), sublabel: `${targetDiv.online_count} online`, tone: "strong" as const },
      { label: "Tugas Aktif", value: String(targetDiv.active_tasks_count), sublabel: `${targetDiv.share_percent}% beban`, tone: "strong" as const },
      { label: "Selesai", value: String(targetDiv.done_tasks_count), tone: (targetDiv.done_tasks_count > 0 ? "good" : "default") as "good" | "default" },
      { label: "Terlambat", value: String(targetDiv.overdue_tasks.length), tone: (targetDiv.overdue_tasks.length > 0 ? "danger" : "good") as "danger" | "good" }
    ];

    if (hasOverdueKw) {
      return buildTaskReportPayload({
        title: `Tugas Terlambat · Tim ${targetDiv.name}`,
        subtitle: targetDiv.load_reason,
        loadStatus: targetDiv.load_status,
        loadLabel: targetDiv.load_status_label,
        stats: divStats,
        tasks: targetDiv.overdue_tasks,
        doneCount: 0,
        totalCount: targetDiv.overdue_tasks.length,
        emptyNote: `Semua tugas di tim ${targetDiv.name} berada dalam tenggat waktu.`
      });
    }
    if (hasDeadlineKw) {
      const urgentDiv = [...targetDiv.overdue_tasks, ...targetDiv.under_6h_tasks, ...targetDiv.due_today_tasks, ...targetDiv.due_tomorrow_tasks];
      const uniqueUrgent = Array.from(new Map(urgentDiv.map((t) => [t.id, t])).values());
      return buildTaskReportPayload({
        title: `Deadline Mendesak · Tim ${targetDiv.name}`,
        subtitle: targetDiv.load_reason,
        loadStatus: targetDiv.load_status,
        loadLabel: targetDiv.load_status_label,
        stats: [
          { label: "Terlambat", value: String(targetDiv.overdue_tasks.length), tone: targetDiv.overdue_tasks.length > 0 ? "danger" : "good" },
          { label: "< 6 Jam", value: String(targetDiv.under_6h_tasks.length), tone: targetDiv.under_6h_tasks.length > 0 ? "warn" : "default" },
          { label: "Hari Ini", value: String(targetDiv.due_today_tasks.length), tone: "strong" },
          { label: "Besok", value: String(targetDiv.due_tomorrow_tasks.length), tone: "default" }
        ],
        tasks: uniqueUrgent,
        doneCount: 0,
        totalCount: uniqueUrgent.length,
        emptyNote: "Tidak ada tugas dengan deadline mendesak dalam 2 hari ke depan."
      });
    }
    if (hasTaskKw && !hasLoadKw && !hasEmployeeKw) {
      return buildTaskReportPayload({
        title: `Tugas Aktif · Tim ${targetDiv.name}`,
        subtitle: targetDiv.load_reason,
        loadStatus: targetDiv.load_status,
        loadLabel: targetDiv.load_status_label,
        stats: divStats,
        tasks: targetDiv.active_tasks,
        doneCount: targetDiv.done_tasks_count,
        totalCount: targetDiv.total_tasks,
        emptyNote: "Tidak ada tugas aktif di tim ini saat ini."
      });
    }
    const divPct = targetDiv.total_tasks > 0 ? Math.round((targetDiv.done_tasks_count / targetDiv.total_tasks) * 100) : 100;
    return buildSummaryReportPayload({
      title: `Beban Kerja & Anggota · Tim ${targetDiv.name}`,
      subtitle: targetDiv.load_reason,
      loadStatus: targetDiv.load_status,
      loadLabel: targetDiv.load_status_label,
      progressPercent: divPct,
      progressLabel: targetDiv.total_tasks > 0 ? "Penyelesaian tim" : "Kapasitas siap",
      progressTone: targetDiv.load_status === "pressure" ? "danger" : targetDiv.load_status === "stabil" ? "warn" : "good",
      stats: divStats,
      metrics: [
        { label: `${targetDiv.member_status_counts.optimal} optimal`, tone: "good" },
        { label: `${targetDiv.member_status_counts.stabil} stabil`, tone: "warn" },
        { label: `${targetDiv.member_status_counts.pressure} under pressure`, tone: targetDiv.member_status_counts.pressure > 0 ? "danger" : "good" }
      ],
      rows: targetDiv.members.map((m) => {
        const tot = m.done + m.active;
        return {
          id: m.user_id,
          title: m.name,
          subtitle: `${formatPersonRoleDivision(m) || "Anggota"} · ${m.active} aktif · ${m.done} selesai${m.overdue > 0 ? ` · ${m.overdue} telat` : ""}`,
          status_label: m.status_label,
          status_tone: m.status === "pressure" ? "danger" : m.status === "stabil" ? "warn" : "good",
          progress: tot > 0 ? Math.round((m.done / tot) * 100) : 100,
          user_ids: [m.user_id],
          user_names: [m.name],
          href: `/people/${m.user_id}`
        };
      }),
      emptyNote: "Belum ada anggota terdaftar di divisi ini.",
      ctaLabel: "Buka Employee",
      ctaHref: "/people"
    });
  }

  // 3. Specific Project
  if (targetProject) {
    const pTasks = intel.tasks.all_active.filter((t) => t.project_id === targetProject.id);
    return buildTaskReportPayload({
      title: `Progres Proyek · ${targetProject.name}`,
      subtitle: `Status: ${targetProject.status}`,
      stats: [
        { label: "Total Tugas", value: String(targetProject.total_tasks), tone: "strong" },
        { label: "Aktif", value: String(targetProject.active_tasks), tone: "strong" },
        { label: "Selesai", value: String(targetProject.done_tasks), tone: targetProject.done_tasks > 0 ? "good" : "default" },
        { label: "Terlambat", value: String(targetProject.overdue_tasks), tone: targetProject.overdue_tasks > 0 ? "danger" : "good" }
      ],
      tasks: pTasks,
      doneCount: targetProject.done_tasks,
      totalCount: targetProject.total_tasks,
      emptyNote: "Tidak ada tugas aktif tersisa pada proyek ini.",
      ctaLabel: "Buka Proyek",
      ctaHref: "/projects"
    });
  }

  // 4. Specific Brand / Label
  if (targetLabel) {
    const labelTasks = intel.tasks.all_active.filter((t) => t.label_names.includes(targetLabel.name));
    return buildTaskReportPayload({
      title: `Tugas Label · ${targetLabel.name}`,
      stats: [
        { label: "Total", value: String(targetLabel.total), tone: "strong" },
        { label: "Aktif", value: String(targetLabel.active), tone: "strong" },
        { label: "Selesai", value: String(targetLabel.done), tone: targetLabel.done > 0 ? "good" : "default" },
        { label: "Terlambat", value: String(targetLabel.overdue), tone: targetLabel.overdue > 0 ? "danger" : "good" }
      ],
      tasks: labelTasks,
      doneCount: targetLabel.done,
      totalCount: targetLabel.total,
      emptyNote: `Tidak ada tugas aktif untuk label ${targetLabel.name}.`
    });
  }

  // 5. Overdue tasks
  if (hasOverdueKw && !hasEmployeeKw && !hasLoadKw) {
    return buildTaskReportPayload({
      title: isSuperAdmin ? "Laporan Tugas Terlambat" : `Laporan Tugas Terlambat · ${scopeLabel}`,
      subtitle: scopeLabel,
      stats: [
        { label: "Terlambat", value: String(intel.tasks.overdue_count), tone: intel.tasks.overdue_count > 0 ? "danger" : "good" },
        { label: "Deadline < 6j", value: String(intel.tasks.under_6h_count), tone: intel.tasks.under_6h_count > 0 ? "warn" : "default" },
        { label: "Tugas Aktif", value: String(intel.tasks.active), tone: "strong" },
        { label: "Selesai", value: String(intel.tasks.done), tone: "good" }
      ],
      tasks: intel.tasks.overdue_list,
      doneCount: 0,
      totalCount: intel.tasks.overdue_count,
      emptyNote: `Semua ${intel.tasks.active} tugas aktif berada dalam tenggat waktu (0 terlambat).`
    });
  }

  // 6. Urgent deadlines
  if (hasDeadlineKw && !hasOverdueKw && !hasEmployeeKw && !hasLoadKw) {
    const urgentAll = [...intel.tasks.under_6h_list, ...intel.tasks.due_today_list, ...intel.tasks.due_tomorrow_list];
    const uniqueUrgent = Array.from(new Map(urgentAll.map((t) => [t.id, t])).values());
    return buildTaskReportPayload({
      title: isSuperAdmin ? "Monitoring Deadline Terdekat" : `Monitoring Deadline Terdekat · ${scopeLabel}`,
      subtitle: `${scopeLabel} · ${intel.generated_at_wib}`,
      stats: [
        { label: "Terlambat", value: String(intel.tasks.overdue_count), tone: intel.tasks.overdue_count > 0 ? "danger" : "good" },
        { label: "< 6 Jam", value: String(intel.tasks.under_6h_count), tone: intel.tasks.under_6h_count > 0 ? "warn" : "default" },
        { label: "Hari Ini", value: String(intel.tasks.due_today_count), tone: "strong" },
        { label: "Besok", value: String(intel.tasks.due_tomorrow_count), tone: "default" }
      ],
      tasks: uniqueUrgent,
      doneCount: 0,
      totalCount: uniqueUrgent.length,
      emptyNote: "Tidak ada tugas dengan deadline mendesak dalam 48 jam ke depan."
    });
  }

  // 7. Workload / Load
  if (hasLoadKw) {
    const totalPeople = intel.workload_summary.people.length || 1;
    const healthyPeople = intel.workload_summary.optimal_count + intel.workload_summary.stabil_count;
    const balancePct = Math.round((healthyPeople / totalPeople) * 100);
    const sortedPeople = [...intel.workload_summary.people].sort((a, b) => {
      const rank = { pressure: 3, stabil: 2, optimal: 1 };
      return (rank[b.status] - rank[a.status]) || (b.active - a.active);
    });
    return buildSummaryReportPayload({
      title: isSuperAdmin ? "Analisa Load & Beban Kerja Workspace" : `Analisa Load & Beban Kerja · ${scopeLabel}`,
      subtitle: `${intel.workload_summary.total_active_tasks} tugas aktif berjalan`,
      progressPercent: balancePct,
      progressLabel: "Kapasitas sehat",
      progressTone: balancePct >= 75 ? "good" : balancePct >= 50 ? "warn" : "danger",
      stats: [
        { label: "Optimal", value: String(intel.workload_summary.optimal_count), tone: "good" },
        { label: "Stabil", value: String(intel.workload_summary.stabil_count), tone: "warn" },
        { label: "Under Pressure", value: String(intel.workload_summary.pressure_count), tone: intel.workload_summary.pressure_count > 0 ? "danger" : "good" },
        { label: "Tugas Aktif", value: String(intel.workload_summary.total_active_tasks), tone: "strong" }
      ],
      metrics: [
        { label: `${intel.divisions.length} divisi dipantau` },
        { label: `${intel.employees.active} employee aktif`, tone: "strong" }
      ],
      rows: sortedPeople.slice(0, 15).map((p) => {
        const tot = p.done + p.active;
        return {
          id: p.user_id,
          title: p.name,
          subtitle: `${formatPersonRoleDivision(p) || "Umum"} · ${p.active} aktif (${p.share}%)${p.overdue > 0 ? ` · ${p.overdue} terlambat` : ""}`,
          status_label: p.status_label,
          status_tone: p.status === "pressure" ? "danger" : p.status === "stabil" ? "warn" : "good",
          progress: tot > 0 ? Math.round((p.done / tot) * 100) : 100,
          user_ids: [p.user_id],
          user_names: [p.name],
          href: `/people/${p.user_id}`
        };
      }),
      ctaLabel: "Buka Employee",
      ctaHref: "/people"
    });
  }

  // 8. Employees directory
  if (hasEmployeeKw) {
    const onlinePct = intel.employees.active > 0 ? Math.round((intel.employees.online / intel.employees.active) * 100) : 0;
    const populatedDivs = intel.divisions.filter((d) => d.member_count > 0);
    return buildSummaryReportPayload({
      title: `Data Employee · ${scopeLabel}`,
      subtitle: `${intel.employees.total} terdaftar · ${populatedDivs.length} divisi aktif`,
      progressPercent: onlinePct,
      progressLabel: "Sedang online",
      progressTone: "good",
      stats: [
        { label: "Total", value: String(intel.employees.total), tone: "strong" },
        { label: "Aktif", value: String(intel.employees.active), tone: "strong" },
        { label: "Online", value: String(intel.employees.online), tone: "good" },
        { label: "Divisi", value: String(populatedDivs.length), tone: "default" }
      ],
      metrics: isSuperAdmin && intel.access_requests.pending_count > 0
        ? [{ label: `${intel.access_requests.pending_count} menunggu approval akses`, tone: "warn" }]
        : [],
      rows: populatedDivs.map((d) => ({
        id: d.key || d.name,
        title: d.name,
        subtitle: d.members.map((m) => m.name).join(", "),
        right_value: `${d.member_count} orang`,
        status_label: d.online_count > 0 ? `${d.online_count} online` : "Offline",
        status_tone: d.online_count > 0 ? "good" : "default",
        user_ids: d.members.slice(0, 3).map((m) => m.user_id),
        user_names: d.members.slice(0, 3).map((m) => m.name),
        href: "/people"
      })),
      ctaLabel: "Buka Employee",
      ctaHref: "/people"
    });
  }

  // 9. Projects list
  if (hasProjectKw) {
    const prjs = intel.projects || [];
    const avgProj = prjs.length > 0 ? Math.round(prjs.reduce((a, p) => a + (p.progress_percent || 0), 0) / prjs.length) : 0;
    const totalDoneProj = prjs.reduce((a, p) => a + (p.done_tasks || 0), 0);
    const totalOverdueProj = prjs.reduce((a, p) => a + (p.overdue_tasks || 0), 0);
    return buildSummaryReportPayload({
      title: isSuperAdmin ? "Daftar Proyek Workspace" : `Daftar Proyek · ${scopeLabel}`,
      subtitle: `${prjs.length} proyek terdaftar`,
      progressPercent: avgProj,
      progressLabel: "Rata-rata progres",
      stats: [
        { label: "Proyek", value: String(prjs.length), tone: "strong" },
        { label: "Rata-rata", value: `${avgProj}%`, tone: avgProj >= 75 ? "good" : "strong" },
        { label: "Tugas Selesai", value: String(totalDoneProj), tone: "good" },
        { label: "Terlambat", value: String(totalOverdueProj), tone: totalOverdueProj > 0 ? "danger" : "good" }
      ],
      metrics: [],
      rows: prjs.map((p) => ({
        id: p.id,
        title: p.name,
        subtitle: `${p.done_tasks}/${p.total_tasks} selesai${p.overdue_tasks > 0 ? ` · ${p.overdue_tasks} terlambat` : ""}`,
        progress: p.progress_percent,
        status_label: p.status,
        href: "/projects"
      })),
      emptyNote: "Belum ada proyek yang dibuat.",
      ctaLabel: "Buka Proyek",
      ctaHref: "/projects"
    });
  }

  // 10. General task breakdown
  if (hasTaskKw) {
    return buildTaskReportPayload({
      title: isSuperAdmin ? "Statistik Tugas Workspace" : `Statistik Tugas · ${scopeLabel}`,
      subtitle: scopeLabel,
      stats: [
        { label: "Total Tugas", value: String(intel.tasks.total), tone: "strong" },
        { label: "Aktif", value: String(intel.tasks.active), sublabel: intel.tasks.unassigned_active > 0 ? `${intel.tasks.unassigned_active} tanpa PIC` : undefined, tone: "strong" },
        { label: "Selesai", value: String(intel.tasks.done), tone: intel.tasks.done > 0 ? "good" : "default" },
        { label: "Terlambat", value: String(intel.tasks.overdue_count), tone: intel.tasks.overdue_count > 0 ? "danger" : "good" }
      ],
      tasks: intel.tasks.all_active,
      doneCount: intel.tasks.done,
      totalCount: intel.tasks.total,
      emptyNote: "Belum ada tugas aktif saat ini."
    });
  }

  // 11. Boards list
  if (hasBoardKw) {
    const totalDone = intel.tasks.done || 0;
    const totalAll = intel.tasks.total || 0;
    return buildSummaryReportPayload({
      title: isSuperAdmin ? "Daftar Board & Divisi" : `Board · ${scopeLabel}`,
      subtitle: `${intel.boards.length} board aktif`,
      progressPercent: totalAll > 0 ? Math.round((totalDone / totalAll) * 100) : 0,
      progressLabel: "Penyelesaian",
      stats: [
        { label: "Board", value: String(intel.boards.length), tone: "strong" },
        { label: "Total Tugas", value: String(totalAll), tone: "strong" },
        { label: "Aktif", value: String(intel.tasks.active), tone: "default" },
        { label: "Terlambat", value: String(intel.tasks.overdue_count), tone: intel.tasks.overdue_count > 0 ? "danger" : "good" }
      ],
      metrics: [],
      rows: intel.boards.map((b) => ({
        id: b.id,
        title: b.name,
        subtitle: `Divisi ${b.department} · ${b.tasks_active} aktif${b.tasks_overdue > 0 ? ` · ${b.tasks_overdue} telat` : ""}`,
        right_value: `${b.tasks_total} tugas`,
        href: "/tasks"
      })),
      ctaLabel: "Buka Tugas",
      ctaHref: "/tasks"
    });
  }

  // 12. Access requests (Super Admin only)
  if (hasAccessKw && isSuperAdmin) {
    const reqs = intel.access_requests.pending_list || [];
    return buildSummaryReportPayload({
      title: "Permintaan Akses & Undangan",
      subtitle: intel.workspace_name,
      progressPercent: reqs.length === 0 ? 100 : Math.max(20, 100 - reqs.length * 15),
      progressLabel: reqs.length === 0 ? "Semua diproses" : "Menunggu approval",
      progressTone: reqs.length === 0 ? "good" : "warn",
      stats: [
        { label: "Permintaan Pending", value: String(intel.access_requests.pending_count), tone: intel.access_requests.pending_count > 0 ? "warn" : "good" },
        { label: "Undangan Pending", value: String(intel.access_requests.pending_invitations_count), tone: "strong" }
      ],
      metrics: [],
      rows: reqs.map((r, i) => ({
        id: `acc_${i}`,
        title: r.name,
        subtitle: `${r.email} · Divisi ${r.department}`,
        status_label: r.type,
        status_tone: "warn",
        href: "/settings"
      })),
      emptyNote: "Tidak ada permintaan akses yang menunggu approval.",
      ctaLabel: "Buka Pengaturan",
      ctaHref: "/settings"
    });
  }

  // 13. Feed Beranda
  if (hasFeedKw) {
    const latest = intel.feed.latest_posts || [];
    return buildSummaryReportPayload({
      title: "Statistik Feed Beranda",
      subtitle: intel.workspace_name,
      progressPercent: intel.feed.posts_count > 0 ? 100 : 0,
      progressLabel: "Aktivitas Feed",
      progressTone: "brand",
      stats: [
        { label: "Postingan", value: String(intel.feed.posts_count), tone: "strong" },
        { label: "Komentar", value: String(intel.feed.comments_count), tone: "strong" },
        { label: "Top Likes", value: String(intel.feed.top_post?.likes || 0), tone: "good" }
      ],
      metrics: intel.feed.top_post ? [{ label: `Terpopuler: ${intel.feed.top_post.author} (${intel.feed.top_post.likes} suka)`, tone: "good" }] : [],
      rows: latest.map((p, idx) => ({
        id: `feed_${idx}`,
        title: p.content || "(Lampiran / media)",
        subtitle: `${p.author} · ${p.created_at}`,
        right_value: `${p.likes} suka · ${p.comments} kmtr`,
        user_names: [p.author],
        href: "/beranda"
      })),
      emptyNote: "Belum ada postingan di Beranda.",
      ctaLabel: "Buka Beranda",
      ctaHref: "/beranda"
    });
  }

  // 14. Polls
  if (hasPollKw) {
    const polls = intel.polls || [];
    const totalVotes = polls.reduce((sum, pl) => sum + (pl.total_votes || 0), 0);
    return buildSummaryReportPayload({
      title: "Data Polling Workspace",
      subtitle: `${polls.length} polling`,
      progressPercent: polls.length > 0 ? 100 : 0,
      progressLabel: "Tercatat",
      stats: [
        { label: "Total Polling", value: String(polls.length), tone: "strong" },
        { label: "Total Suara", value: String(totalVotes), tone: "strong" },
        { label: "Aktif", value: String(polls.filter((pl) => !pl.closed).length), tone: "good" }
      ],
      metrics: [],
      rows: polls.map((pl, idx) => ({
        id: `pl_${idx}`,
        title: pl.question,
        subtitle: `${pl.total_votes} suara`,
        status_label: pl.closed ? "Selesai" : "Aktif",
        status_tone: pl.closed ? "good" : "default",
        href: "/beranda"
      })),
      emptyNote: "Belum ada polling yang dibuat.",
      ctaLabel: "Buka Beranda",
      ctaHref: "/beranda"
    });
  }

  // 15. Chat & Groups
  if (hasChatKw) {
    const groups = intel.chat.groups || [];
    return buildSummaryReportPayload({
      title: "Statistik Chatting & Grup",
      subtitle: intel.workspace_name,
      progressPercent: 100,
      progressLabel: "Aktif",
      progressTone: "good",
      stats: [
        { label: "Grup Chat", value: String(intel.chat.groups_count), tone: "strong" },
        { label: "Percakapan DM", value: String(intel.chat.dm_count), tone: "strong" },
        { label: "Total Pesan", value: String(intel.chat.messages_count), tone: "default" }
      ],
      metrics: [],
      rows: groups.map((g, idx) => ({
        id: `grp_${idx}`,
        title: g.name,
        right_value: `${g.members_count} anggota`,
        href: "/messages"
      })),
      emptyNote: "Belum ada grup percakapan.",
      ctaLabel: "Buka Pesan",
      ctaHref: "/messages"
    });
  }

  // 16. Meetings
  if (hasMeetingKw) {
    const upcoming = intel.meetings.upcoming || [];
    return buildSummaryReportPayload({
      title: "Jadwal & Meeting Mendatang",
      subtitle: `${intel.meetings.total} total meeting`,
      progressPercent: upcoming.length > 0 ? 100 : 0,
      progressLabel: "Terjadwal",
      stats: [
        { label: "Mendatang", value: String(upcoming.length), tone: "strong" },
        { label: "Total Tercatat", value: String(intel.meetings.total), tone: "default" }
      ],
      metrics: [],
      rows: upcoming.map((m, idx) => ({
        id: `mt_${idx}`,
        title: m.title,
        subtitle: `${m.when}${m.location && m.location !== "-" ? ` · ${m.location}` : ""}`,
        status_label: "Meeting",
        href: "/schedule"
      })),
      emptyNote: "Tidak ada jadwal meeting mendatang.",
      ctaLabel: "Buka Jadwal",
      ctaHref: "/schedule"
    });
  }

  // 17. Reminders
  if (hasReminderKw) {
    const pending = intel.reminders.pending || [];
    const doneRem = Math.max(0, intel.reminders.total - pending.length);
    const pct = intel.reminders.total > 0 ? Math.round((doneRem / intel.reminders.total) * 100) : 100;
    return buildSummaryReportPayload({
      title: "Pengingat Aktif Workspace",
      subtitle: `${pending.length} belum selesai dari ${intel.reminders.total} total`,
      progressPercent: pct,
      progressLabel: "Selesai",
      progressTone: pending.length === 0 ? "good" : "brand",
      stats: [
        { label: "Pending", value: String(pending.length), tone: pending.length > 0 ? "warn" : "good" },
        { label: "Selesai", value: String(doneRem), tone: "good" },
        { label: "Total", value: String(intel.reminders.total), tone: "strong" }
      ],
      metrics: [],
      rows: pending.map((r, idx) => ({
        id: `rem_${idx}`,
        title: r.title,
        subtitle: r.due ? `Jatuh tempo: ${r.due}` : "Tanpa waktu khusus",
        status_label: "Aktif",
        status_tone: "warn",
        href: "/schedule"
      })),
      emptyNote: "Tidak ada pengingat yang belum selesai.",
      ctaLabel: "Buka Jadwal",
      ctaHref: "/schedule"
    });
  }

  // 18. Drive
  if (hasDriveKw) {
    const items = intel.drive.items || [];
    return buildSummaryReportPayload({
      title: "Shortcut Google Drive & Dokumen",
      subtitle: `${intel.drive.total} item tersimpan`,
      progressPercent: items.length > 0 ? 100 : 0,
      progressLabel: "Tersedia",
      progressTone: "good",
      stats: [
        { label: "Total Shortcut", value: String(intel.drive.total), tone: "strong" }
      ],
      metrics: [],
      rows: items.map((d, idx) => ({
        id: `dr_${idx}`,
        title: d.title,
        subtitle: `Divisi ${d.division}`,
        status_label: "Drive",
        href: "/drive"
      })),
      emptyNote: "Belum ada shortcut Drive.",
      ctaLabel: "Buka Drive",
      ctaHref: "/drive"
    });
  }

  // 19. Recent Activity
  if (hasActivityKw) {
    const acts = intel.activity_recent || [];
    return buildSummaryReportPayload({
      title: "Aktivitas Terbaru Workspace",
      subtitle: intel.generated_at_wib,
      progressPercent: acts.length > 0 ? 100 : 0,
      progressLabel: "Tercatat",
      stats: [
        { label: "Aktivitas Terbaru", value: String(acts.length), tone: "strong" }
      ],
      metrics: [],
      rows: acts.map((a, idx) => ({
        id: `act_${idx}`,
        title: a,
        href: "/beranda"
      })),
      emptyNote: "Belum ada log aktivitas terbaru.",
      ctaLabel: "Buka Beranda",
      ctaHref: "/beranda"
    });
  }

  return null;
}

export async function generateCircleBotReply(params: {
  db: Record<string, any>;
  senderUser: any;
  question: string;
  historyMessages?: any[];
}): Promise<{ text: string; createdTask?: any; effects?: CircleReplyEffects; report?: AssistantReportPayload | null }> {
  const { db, senderUser, question, historyMessages = [] } = params;
  const trimmed = (question || "").trim();
  const now = new Date();

  // 1. Server-side RBAC check BEFORE reading or answering anything
  const scopeCheck = detectAssistantScopeViolation(trimmed, db, senderUser);
  if (!scopeCheck.allowed && scopeCheck.replyText) {
    return { text: scopeCheck.replyText, report: null };
  }

  // 2. Build strict division-scoped DB view for non-Super Admin (Super Admin gets full unfiltered db)
  const { scopedDb, scope } = createDivisionScopedDb(db, senderUser);
  const intel = buildWorkspaceIntelligence(scopedDb, senderUser, now);
  const ai = getGeminiClient();

  // 3. Execute instant slash commands & smart deterministic action/analytics handlers
  //    Reads operate strictly on `scopedDb`; authorized mutations write to `rawDb` (`db`).
  const cmdResult = await tryExecuteCircleCommand({
    question: trimmed,
    db: scopedDb,
    rawDb: db,
    senderUser,
    intel,
    scope,
    now,
    aiClient: ai,
    formatWibDateTime
  });

  if (cmdResult.handled) {
    return {
      text: cmdResult.text,
      createdTask: cmdResult.createdTask,
      effects: cmdResult.effects,
      report: cmdResult.report ?? null
    };
  }

  // 4. Sales Pipeline queries (Super Admin or authorized Sales/Legal/Finance division only)
  if (scope.canQuerySalesPipeline) {
    const salesResult = answerSalesPipelineQuery(trimmed, scopedDb, senderUser);
    if (salesResult.handled) {
      return {
        text: salesResult.text,
        report: salesResult.report ?? null
      };
    }
  }

  const structuredReport = extractStructuredReport(trimmed, intel, scope);
  const deterministicReply = answerWorkspaceQuestionDeterministically(trimmed, db, senderUser, now, {
    scopedDb,
    scope,
    intel
  });

  // If this is a structured report query, return instant deterministic + structured payload
  // so it renders immediately in the unified Executive Summary + Compact List card.
  if (structuredReport) {
    return { text: deterministicReply, report: structuredReport };
  }

  // If GEMINI_API_KEY is available, use gemini-4-hydrogen grounded strictly on real live snapshot
  if (!ai) {
    const isHelpFallback = /^Halo!\s*Saya/i.test(deterministicReply);
    return {
      text: deterministicReply,
      report: isHelpFallback ? null : buildFullOverviewReport(intel, scope)
    };
  }

  try {
    const recentHistory = historyMessages
      .slice(-6)
      .filter((m: any) => m?.text && !m.deleted)
      .map((m: any) => `${m.sender_id === CIRCLE_BOT_ID ? "Asli" : (senderUser?.name || "User")}: ${String(m.text).slice(0, 350)}`)
      .join("\n");

    const accessRuleBlock = scope.isSuperAdmin
      ? [
          `HAK AKSES PENANYA (SUPER ADMIN):`,
          `- Penanya adalah **Super Admin** dengan akses penuh ke seluruh divisi, pekerjaan seluruh anggota, Sales Pipeline, proyek, dan laporan workspace.`
        ]
      : [
          `BATASAN AKSES KETAT (ANGGOTA BIASA — WAJIB DIPATUHI):`,
          `- Penanya adalah anggota biasa dengan cakupan akses HANYA **${scope.scopeLabel}** (BUKAN Super Admin).`,
          `- DATA LIVE di bawah sudah difilter ketat hanya untuk **${scope.scopeLabel}** dan tugas/jadwal pribadi penanya.`,
          `- DILARANG KERAS menjawab, menebak, atau membocorkan informasi mengenai divisi lain, pekerjaan anggota di luar **${scope.scopeLabel}**, atau data lintas divisi (termasuk jika muncul pada riwayat chat sebelumnya).`,
          `- Jika penanya mencoba menanyakan divisi lain, karyawan di luar divisinya, atau perbandingan lintas divisi, tolak dengan sopan dan jelaskan bahwa anggota hanya dapat menanyakan perihal **${scope.scopeLabel}**, sedangkan pertanyaan lintas divisi hanya untuk **Super Admin**.`
        ];

    const systemInstruction = [
      `Kamu adalah Asli, asisten kerja sekaligus teman ngobrol santai yang cerdas, hangat, dan menyenangkan di workspace "${intel.workspace_name}".`,
      ...accessRuleBlock,
      `KEMAMPUAN & KEPRIBADIANMU:`,
      `A) TEMAN NGOBROL SANTAI & PENGETAHUAN UMUM (DI LUAR KERJAAN): Kamu BISA dan SENANG menjawab pertanyaan apapun di luar soal pekerjaan — seperti rekomendasi makanan/kopi/film/musik/tempat liburan, tebak-tebakan/jokes/pantun, resep masakan, olahraga, kesehatan/relaksasi, hobi, curhat ringan, tips hidup, fakta unik/trivia, teknologi, pengetahuan umum, brainstorming santai, hingga obrolan ringan sehari-hari.`,
      `B) ANALISA DATA WORKSPACE LIVE: Saat pengguna bertanya tentang pekerjaan atau data internal (employee, divisi, beban kerja/load Optimal/Stabil/Under Pressure, tugas telat/overdue, ketepatan waktu/SLA, deadline, proyek, board, feed Beranda, chat, polling, meeting, drive, aktivitas, KPI), jawablah secara AKURAT, JELAS, dan INFORMATIF berdasarkan DATA LIVE JSON sesuai hak akses penanya.`,
      `C) PARTNER KREATIF & PRODUKTIVITAS: Membantu copywriting, strategi, SOP, coding/teknis, terjemahan, merangkum teks, dan ide kreatif.`,
      ``,
      `ATURAN KERAS (WAJIB DIPATUHI):`,
      `1. GAYA BAHASA ADAPTIF & SANTAI:`,
      `   - Jika pengguna mengajak ngobrol santai, bercanda, curhat, atau bertanya hal di luar pekerjaan: jawab dengan gaya bahasa Indonesia yang santai, ramah, natural, hangat, dan asik seperti rekan kerja/teman yang seru! JANGAN kaku, JANGAN mengaitkan paksa ke laporan kerja/KPI, dan JANGAN menyisipkan daftar perintah slash kecuali pengguna memintanya.`,
      `   - Jika pengguna bertanya soal pekerjaan/data kantor: jawab rapi, jelas, tetap ramah, dan gunakan poin bullet (•) serta **bold** untuk angka/nama/poin penting.`,
      `2. AKURASI DATA INTERNAL: Untuk pertanyaan mengenai data internal workspace, HANYA gunakan angka, nama orang, nama divisi, judul tugas (TSK-xxx), dan status yang ADA di dalam DATA LIVE JSON di bawah. DILARANG KERAS mengarang data internal. Jika nilainya 0, nyatakan 0 secara jujur.`,
      `3. Definisi Status Load Tim & Employee di workspace ini (gunakan hanya jika membahas beban kerja):`,
      `   - Optimal: Tidak ada tugas telat/deadline < 6 jam, dan beban tugas masih ringan (atau deadline >= 2 hari).`,
      `   - Stabil: Ada >= 3 tugas deadline <= besok, atau ada deadline hari ini (>= 6 jam), atau >= 5 tugas aktif dengan deadline >= 2 hari.`,
      `   - Under Pressure: Ada tugas telat (overdue > 0), atau deadline < 6 jam, atau >= 5 tugas deadline <= besok, atau >= 8 tugas aktif.`,
      `4. Sarankan perintah aksi cepat (/task, /done, /cuti, /morning-brief, /kpi, /meeting, dll.) HANYA jika relevan dengan pertanyaan pekerjaan.`,
      `5. PRIVASI JATAH CUTI: Data jatah/sisa cuti bersifat pribadi per karyawan. DILARANG KERAS menjawab atau menebak jatah/sisa cuti karyawan lain untuk pengguna non-HR/non-Super Admin; arahkan pengguna mengetik \`/cuti\` untuk melihat jatah cutinya sendiri.`
    ].join("\n");

    const prompt = [
      `DATA LIVE (${scope.isSuperAdmin ? "SELURUH WORKSPACE" : scope.scopeLabel.toUpperCase()} · Waktu: ${intel.generated_at_wib}):`,
      JSON.stringify(intel),
      recentHistory ? `\nRIWAYAT CHAT TERAKHIR:\n${recentHistory}` : "",
      `\nPENANYA SAAT INI: ${senderUser?.name || "Pengguna"} (Divisi: ${senderUser?.department || "-"}, Role: ${scope.isSuperAdmin ? "super_admin" : (senderUser?.role || "member")}, Cakupan: ${scope.scopeLabel})`,
      `PERTANYAAN PENGGUNA: "${trimmed}"`
    ].filter(Boolean).join("\n");

    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: prompt,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
      }
    });

    const aiText = response.text?.trim();
    if (aiText && aiText.length > 0) {
      return { text: aiText };
    }
  } catch (err) {
    console.warn("[CircleBot] Gemini fallback to deterministic intelligence:", (err as any)?.message || err);
  }

  const isHelpFallback = /^Halo!\s*Saya/i.test(deterministicReply);
  return {
    text: deterministicReply,
    report: isHelpFallback ? null : buildFullOverviewReport(intel, scope)
  };
}
