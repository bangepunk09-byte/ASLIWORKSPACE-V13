/**
 * Automatic Task Delegation for Approved Leave / Sick / Off Requests
 *
 * When a "leave" Form Approval with a designated delegate_id reaches 100% approval:
 *  - Reassigns active (incomplete, non-archived) tasks & incomplete checkpoints
 *    from the requester to the delegate while keeping the requester in collaborator_ids.
 *  - Respects protected Sales Pipeline board access boundaries.
 *  - Records full delegation metadata on each task + activity/audit logs so delegation
 *    is completely transparent and cleanly reversible (on unapprove/reject or manual restore).
 *  - Optionally syncs the requester's availability_status ("sick_leave" / "cuti")
 *    when today (Asia/Jakarta) falls inside the approved leave date range (excluding WFH).
 */

import {
  formatLeavePeriodLabelServer,
  normalizeWeekdayDatesServer,
} from "./leaveDateUtils.js";

export interface LeaveDelegationTaskSummary {
  status: "active" | "no_active_tasks" | "reverted" | "restored";
  delegate_id: string;
  delegate_name: string;
  task_count: number;
  task_ids: string[];
  task_titles: string[];
  skipped_protected_count: number;
  executed_at: string;
  executed_by: string | null;
  restored_at?: string;
  restored_by?: string | null;
  restored_count?: number;
}

export interface ExecuteDelegationResult {
  executed: boolean;
  alreadyExecuted?: boolean;
  delegation: LeaveDelegationTaskSummary | null;
  changedTasks: any[];
  statusChangedUser: any | null;
  delegateUser: any | null;
  requesterUser: any | null;
}

export interface RestoreDelegationResult {
  restored: boolean;
  delegation: LeaveDelegationTaskSummary | null;
  restoredTasks: any[];
  statusChangedUser: any | null;
  delegateUser: any | null;
  requesterUser: any | null;
}

function getTodayWibDateStr(nowIso: string): string {
  try {
    const dt = new Date(nowIso);
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    return fmt.format(dt);
  } catch {
    return nowIso.slice(0, 10);
  }
}

export function isTaskDoneOrClosed(db: any, task: any): boolean {
  if (!task || task.archived || task.deleted || task.completed === true) return true;
  const statusKey = String(task.status || "").trim();
  if (!statusKey) return false;
  if (statusKey === "done") return true;

  const taskBoard = task.board_id
    ? (db.boards || []).find((b: any) => b && b.id === task.board_id)
    : null;
  const divName = String(taskBoard?.department || task.department || "").trim().toLowerCase();
  const divMap = db.workspace?.division_task_statuses || {};
  const matchedKey = divName
    ? Object.keys(divMap).find((k) => String(k || "").trim().toLowerCase() === divName)
    : undefined;
  const divStatuses =
    matchedKey && Array.isArray(divMap[matchedKey]) ? divMap[matchedKey] : [];

  const divMatch = divStatuses.find(
    (s: any) => (typeof s === "string" ? s : s?.key) === statusKey
  );
  if (divMatch && typeof divMatch === "object" && divMatch.is_done) return true;

  const wsStatuses = Array.isArray(db.workspace?.task_statuses)
    ? db.workspace.task_statuses
    : [];
  const wsMatch = wsStatuses.find(
    (s: any) => (typeof s === "string" ? s : s?.key) === statusKey
  );
  return Boolean(wsMatch && typeof wsMatch === "object" && wsMatch.is_done);
}

export function isUserActiveAssigneeOnTask(task: any, userId: string): boolean {
  if (!task || !userId) return false;
  if (task.assignee_id === userId) return true;
  if (Array.isArray(task.assignee_ids) && task.assignee_ids.includes(userId)) return true;
  if (
    Array.isArray(task.checkpoints) &&
    task.checkpoints.some((cp: any) => cp && !cp.done && cp.assignee_id === userId)
  ) {
    return true;
  }
  return false;
}

function getNormalizedAssigneeIds(task: any): string[] {
  const arr: string[] = [];
  if (Array.isArray(task.assignee_ids)) {
    for (const id of task.assignee_ids) {
      if (typeof id === "string" && id.trim() && !arr.includes(id)) arr.push(id);
    }
  }
  if (typeof task.assignee_id === "string" && task.assignee_id.trim() && !arr.includes(task.assignee_id)) {
    arr.unshift(task.assignee_id);
  }
  return arr;
}

function pushTaskDelegationLog(
  db: any,
  task: any,
  actorUser: any,
  action: string,
  detail: string,
  nowIso: string
) {
  const actorId = actorUser?.user_id || "system";
  const actorName = actorUser?.name || "Sistem";
  const act = {
    id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    actor_id: actorId,
    action,
    detail,
    task_id: task.id,
    task_title: task.title,
    created_at: nowIso,
  };
  task.activity = Array.isArray(task.activity) ? task.activity : [];
  task.activity.unshift(act);
  db.activity = Array.isArray(db.activity) ? db.activity : [];
  db.activity.unshift(act);
  db.audit_logs = Array.isArray(db.audit_logs) ? db.audit_logs : [];
  db.audit_logs.unshift({
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    actor_id: actorId,
    actor_name: actorName,
    action: `${action} pada ${task.number_str || task.title} — ${detail}`,
    created_at: nowIso,
  });
}

function isWfhOrBusinessTrip(leaveCategory: string): boolean {
  return /\b(wfh|work from home|dinas luar|remote)\b/i.test(leaveCategory);
}

export function executeLeaveTaskDelegation(params: {
  db: any;
  msg: any;
  actorUser: any;
  nowIso: string;
  isProtectedSalesPipelineBoard: (board: any) => boolean;
  canAccessSalesPipeline: (user: any) => boolean;
}): ExecuteDelegationResult {
  const {
    db,
    msg,
    actorUser,
    nowIso,
    isProtectedSalesPipelineBoard,
    canAccessSalesPipeline,
  } = params;

  const appr = msg?.form_approval;
  if (!appr || appr.form_type !== "leave" || appr.status !== "approved") {
    return {
      executed: false,
      delegation: null,
      changedTasks: [],
      statusChangedUser: null,
      delegateUser: null,
      requesterUser: null,
    };
  }

  const requesterId = String(appr.requester_id || msg.sender_id || "").trim();
  const delegateId = String(appr.fields?.delegate_id || "").trim();
  if (!requesterId || !delegateId || requesterId === delegateId) {
    return {
      executed: false,
      delegation: null,
      changedTasks: [],
      statusChangedUser: null,
      delegateUser: null,
      requesterUser: null,
    };
  }

  const users = Array.isArray(db.users) ? db.users : [];
  const delegateUser = users.find(
    (u: any) =>
      u &&
      u.user_id === delegateId &&
      !u.is_bot &&
      u.role !== "assistant" &&
      !u.archived &&
      u.status !== "rejected"
  );
  if (!delegateUser) {
    return {
      executed: false,
      delegation: null,
      changedTasks: [],
      statusChangedUser: null,
      delegateUser: null,
      requesterUser: null,
    };
  }

  const requesterUser = users.find((u: any) => u && u.user_id === requesterId) || null;
  const requesterName = requesterUser?.name || appr.requester_name || "Anggota Tim";
  const delegateName = delegateUser.name || appr.fields?.delegate_name || "Delegasi";

  // Idempotent guard: already executed and still active
  if (
    appr.delegation &&
    (appr.delegation.status === "active" || appr.delegation.status === "no_active_tasks") &&
    appr.delegation.delegate_id === delegateId
  ) {
    return {
      executed: false,
      alreadyExecuted: true,
      delegation: appr.delegation,
      changedTasks: [],
      statusChangedUser: null,
      delegateUser,
      requesterUser,
    };
  }

  const leaveCategory = String(
    appr.fields?.leave_category || appr.fields?.category || "Cuti"
  ).trim();
  const selectedDates = normalizeWeekdayDatesServer(
    appr.fields?.selected_dates || appr.fields?.leave_dates
  );
  const startDate = String(
    appr.fields?.start_date || selectedDates[0] || ""
  ).slice(0, 10);
  const endDate = String(
    appr.fields?.end_date || selectedDates[selectedDates.length - 1] || startDate
  ).slice(0, 10);
  const periodLabel = formatLeavePeriodLabelServer(selectedDates, startDate, endDate);

  const tasks = Array.isArray(db.tasks) ? db.tasks : [];
  const boards = Array.isArray(db.boards) ? db.boards : [];
  const changedTasks: any[] = [];
  let skippedProtectedCount = 0;

  for (const t of tasks) {
    if (!t || t.sales_trashed || t.trashed || isTaskDoneOrClosed(db, t)) continue;
    if (!isUserActiveAssigneeOnTask(t, requesterId)) continue;

    // Enforce protected Sales Pipeline access boundary
    const taskBoard = t.board_id ? boards.find((b: any) => b && b.id === t.board_id) : null;
    if (isProtectedSalesPipelineBoard(taskBoard) && !canAccessSalesPipeline(delegateUser)) {
      skippedProtectedCount += 1;
      continue;
    }

    const prevAssigneeIds = getNormalizedAssigneeIds(t);
    const prevAssigneeId = t.assignee_id || prevAssigneeIds[0] || null;
    const wasDirectlyAssigned = prevAssigneeIds.includes(requesterId);

    // Build next assignees: replace requesterId with delegateId (deduplicated)
    let nextAssigneeIds: string[];
    if (wasDirectlyAssigned) {
      const replaced: string[] = [];
      for (const uid of prevAssigneeIds) {
        const mapped = uid === requesterId ? delegateId : uid;
        if (!replaced.includes(mapped)) replaced.push(mapped);
      }
      if (!replaced.includes(delegateId)) replaced.push(delegateId);
      nextAssigneeIds = replaced;
    } else {
      // Requester was only assigned on an incomplete checkpoint
      nextAssigneeIds = prevAssigneeIds.includes(delegateId)
        ? [...prevAssigneeIds]
        : [...prevAssigneeIds, delegateId];
    }

    // Reassign incomplete checkpoints owned by requester to delegate
    const delegatedCheckpointIds: string[] = [];
    if (Array.isArray(t.checkpoints)) {
      t.checkpoints = t.checkpoints.map((cp: any) => {
        if (cp && !cp.done && cp.assignee_id === requesterId) {
          if (cp.id) delegatedCheckpointIds.push(cp.id);
          return { ...cp, assignee_id: delegateId };
        }
        return cp;
      });
    }

    t.assignee_ids = nextAssigneeIds;
    t.assignee_id = nextAssigneeIds[0] || delegateId;

    // Keep requester + delegate in collaborator_ids so neither loses visibility
    const existingCollabs = Array.isArray(t.collaborator_ids) ? t.collaborator_ids : [];
    t.collaborator_ids = Array.from(
      new Set([...existingCollabs, requesterId, delegateId].filter(Boolean))
    );

    t.delegation = {
      active: true,
      approval_id: appr.id,
      message_id: msg.id,
      from_user_id: requesterId,
      from_user_name: requesterName,
      to_user_id: delegateId,
      to_user_name: delegateName,
      leave_category: leaveCategory,
      start_date: startDate,
      end_date: endDate,
      delegated_at: nowIso,
      prev_assignee_id: prevAssigneeId,
      prev_assignee_ids: prevAssigneeIds,
      delegated_checkpoint_ids: delegatedCheckpointIds,
    };
    t.updated_at = nowIso;

    pushTaskDelegationLog(
      db,
      t,
      actorUser,
      `mendelegasikan tugas otomatis dari ${requesterName} ke ${delegateName}`,
      `${leaveCategory} (${periodLabel})`,
      nowIso
    );

    changedTasks.push(t);
  }

  // Sync requester presence status if today (WIB) is within approved off-duty period
  let statusChangedUser: any = null;
  if (requesterUser && (selectedDates.length > 0 || startDate) && !isWfhOrBusinessTrip(leaveCategory)) {
    const todayWib = getTodayWibDateStr(nowIso);
    const isOffToday =
      selectedDates.length > 0
        ? selectedDates.includes(todayWib)
        : Boolean(startDate && todayWib >= startDate && todayWib <= (endDate || startDate));
    if (isOffToday) {
      const targetStatus = /sakit/i.test(leaveCategory) ? "sick_leave" : "cuti";
      if (requesterUser.availability_status !== targetStatus) {
        requesterUser.availability_status = targetStatus;
        statusChangedUser = requesterUser;
      }
    }
  }

  const delegationSummary: LeaveDelegationTaskSummary = {
    status: changedTasks.length > 0 ? "active" : "no_active_tasks",
    delegate_id: delegateId,
    delegate_name: delegateName,
    task_count: changedTasks.length,
    task_ids: changedTasks.map((t) => t.id),
    task_titles: changedTasks.slice(0, 6).map((t) => String(t.title || "Tugas")),
    skipped_protected_count: skippedProtectedCount,
    executed_at: nowIso,
    executed_by: actorUser?.user_id || null,
  };

  appr.fields = {
    ...(appr.fields || {}),
    delegate_id: delegateId,
    delegate_name: delegateName,
  };
  appr.delegation = delegationSummary;

  return {
    executed: true,
    delegation: delegationSummary,
    changedTasks,
    statusChangedUser,
    delegateUser,
    requesterUser,
  };
}

export function restoreLeaveTaskDelegation(params: {
  db: any;
  msg: any;
  actorUser: any;
  nowIso: string;
  mode: "reverted" | "restored";
}): RestoreDelegationResult {
  const { db, msg, actorUser, nowIso, mode } = params;
  const appr = msg?.form_approval;
  if (!appr || appr.form_type !== "leave" || !appr.delegation) {
    return {
      restored: false,
      delegation: null,
      restoredTasks: [],
      statusChangedUser: null,
      delegateUser: null,
      requesterUser: null,
    };
  }

  const prevDel = appr.delegation as LeaveDelegationTaskSummary;
  if (prevDel.status !== "active" && prevDel.status !== "no_active_tasks") {
    return {
      restored: false,
      delegation: prevDel,
      restoredTasks: [],
      statusChangedUser: null,
      delegateUser: null,
      requesterUser: null,
    };
  }

  const requesterId = String(appr.requester_id || msg.sender_id || "").trim();
  const delegateId = String(prevDel.delegate_id || appr.fields?.delegate_id || "").trim();
  const users = Array.isArray(db.users) ? db.users : [];
  const requesterUser = users.find((u: any) => u && u.user_id === requesterId) || null;
  const delegateUser = users.find((u: any) => u && u.user_id === delegateId) || null;
  const requesterName = requesterUser?.name || appr.requester_name || "Anggota Tim";
  const delegateName = delegateUser?.name || prevDel.delegate_name || "Delegasi";

  const tasks = Array.isArray(db.tasks) ? db.tasks : [];
  const restoredTasks: any[] = [];

  for (const t of tasks) {
    const td = t?.delegation;
    if (!td || !td.active) continue;
    const matchesApproval =
      (appr.id && td.approval_id === appr.id) ||
      (msg.id && td.message_id === msg.id);
    if (!matchesApproval) continue;

    // If task was already completed while delegated, just close the delegation marker
    if (isTaskDoneOrClosed(db, t)) {
      t.delegation = {
        ...td,
        active: false,
        completed_by_delegate: true,
        restored_at: nowIso,
        restored_by: actorUser?.user_id || null,
        restore_reason: mode,
      };
      t.updated_at = nowIso;
      continue;
    }

    const origAssignees: string[] = Array.isArray(td.prev_assignee_ids)
      ? td.prev_assignee_ids.filter(Boolean)
      : [];
    const delegateWasOriginalAssignee = origAssignees.includes(delegateId);
    const requesterWasOriginalAssignee = origAssignees.includes(requesterId);

    const curAssignees = getNormalizedAssigneeIds(t);
    let nextAssignees: string[] = [];

    if (requesterWasOriginalAssignee) {
      if (delegateWasOriginalAssignee) {
        // Both were originally assigned: keep current assignees and make sure requester is back
        nextAssignees = curAssignees.includes(requesterId)
          ? [...curAssignees]
          : [requesterId, ...curAssignees];
      } else {
        // Replace delegate back with requester
        for (const uid of curAssignees) {
          const mapped = uid === delegateId ? requesterId : uid;
          if (!nextAssignees.includes(mapped)) nextAssignees.push(mapped);
        }
        if (!nextAssignees.includes(requesterId)) nextAssignees.unshift(requesterId);
      }
    } else {
      // Requester was only on checkpoints; remove delegate if they weren't originally assigned
      nextAssignees = delegateWasOriginalAssignee
        ? [...curAssignees]
        : curAssignees.filter((uid) => uid !== delegateId);
      if (nextAssignees.length === 0 && origAssignees.length > 0) {
        nextAssignees = [...origAssignees];
      }
    }

    // Restore incomplete delegated checkpoints back to requester
    const delCpIds: string[] = Array.isArray(td.delegated_checkpoint_ids)
      ? td.delegated_checkpoint_ids
      : [];
    if (delCpIds.length > 0 && Array.isArray(t.checkpoints)) {
      t.checkpoints = t.checkpoints.map((cp: any) => {
        if (cp && !cp.done && delCpIds.includes(cp.id) && cp.assignee_id === delegateId) {
          return { ...cp, assignee_id: requesterId };
        }
        return cp;
      });
    }

    t.assignee_ids = nextAssignees;
    t.assignee_id =
      td.prev_assignee_id && nextAssignees.includes(td.prev_assignee_id)
        ? td.prev_assignee_id
        : nextAssignees[0] || null;

    t.delegation = {
      ...td,
      active: false,
      restored_at: nowIso,
      restored_by: actorUser?.user_id || null,
      restore_reason: mode,
    };
    t.updated_at = nowIso;

    const actionText =
      mode === "reverted"
        ? `membatalkan delegasi tugas dari ${delegateName} kembali ke ${requesterName}`
        : `mengembalikan tugas delegasi dari ${delegateName} ke ${requesterName}`;
    const detailText =
      mode === "reverted"
        ? "Approval cuti/izin dibatalkan"
        : "Masa cuti/izin selesai";
    pushTaskDelegationLog(db, t, actorUser, actionText, detailText, nowIso);

    restoredTasks.push(t);
  }

  // If requester manually restores tasks or approval is reverted while on cuti/sick_leave, restore presence to online
  let statusChangedUser: any = null;
  if (
    requesterUser &&
    (requesterUser.availability_status === "cuti" ||
      requesterUser.availability_status === "sick_leave")
  ) {
    requesterUser.availability_status = "online";
    statusChangedUser = requesterUser;
  }

  const nextDelegation: LeaveDelegationTaskSummary = {
    ...prevDel,
    status: mode,
    restored_at: nowIso,
    restored_by: actorUser?.user_id || null,
    restored_count: restoredTasks.length,
  };
  appr.delegation = nextDelegation;

  return {
    restored: true,
    delegation: nextDelegation,
    restoredTasks,
    statusChangedUser,
    delegateUser,
    requesterUser,
  };
}
