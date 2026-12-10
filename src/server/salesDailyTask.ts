import crypto from "crypto";
import type { Express, Request, Response } from "express";
import { isSalesDealTrashed, type SalesPipelineDeps } from "./salesPipeline";

const CIRCLE_BOT_ID = "user_circle_assistant";

export interface SalesDailyTaskItem {
  deal_id: string;
  company_name: string;
  client_pic_name: string;
  client_pic_phone: string;
  client_pic_email: string;
  stage: string;
  product_interest: string;
  deal_value: number;
  next_action: string;
  next_action_date: string | null;
  linked_task_id: string | null;
  linked_task_number: string | null;
  linked_task_progress: number | null;
  contacted: boolean;
  contact_channel: "whatsapp" | "email" | "pipeline_followup" | null;
  contacted_at: string | null;
  responded: "yes" | "no" | null;
  responded_at: string | null;
  notes: string;
  synced_activity_id: string | null;
  updated_at: string;
}

export interface SalesDailyTaskRecord {
  id: string;
  task_date: string; // YYYY-MM-DD in Asia/Jakarta
  created_by: string;
  created_by_name: string;
  created_by_role: string;
  created_by_department: string;
  recipient_ids: string[];
  recipient_names: string[];
  auto_send_time: string; // "17:00"
  creator_conversation_id: string | null;
  creator_message_id: string | null;
  summary_sent_at: string | null;
  summary_sent_by: string | null;
  summary_send_count: number;
  summary_message_ids: string[];
  items: SalesDailyTaskItem[];
  created_at: string;
  updated_at: string;
}

export interface SalesWeeklyRecapItem {
  deal_id: string;
  company_name: string;
  client_pic_name: string;
  stage: string;
  stage_label: string;
  linked_task_number: string | null;
  linked_task_progress: number | null;
  touch_count: number;
  days_touched: string[];
  day_keys: string[];
  last_contact_date: string;
  last_contacted_at: string | null;
  last_contacted_time_wib: string;
  last_channel: "whatsapp" | "email" | "pipeline_followup" | null;
  responded: "yes" | "no" | null;
  notes: string;
}

export interface SalesWeeklyRecapRecord {
  id: string;
  week_key: string; // Monday YYYY-MM-DD in Asia/Jakarta
  week_start: string; // Monday YYYY-MM-DD
  week_end: string; // Thursday YYYY-MM-DD
  week_range_label: string;
  recap_date: string; // Friday YYYY-MM-DD
  pic_user_id: string;
  pic_name: string;
  pic_role: string;
  pic_department: string;
  default_recipient_ids: string[];
  pic_conversation_id: string | null;
  pic_message_id: string | null;
  reported_at: string | null;
  reported_recipient_ids: string[];
  reported_recipient_names: string[];
  report_count: number;
  report_note: string;
  report_message_ids: string[];
  stats: {
    unique_clients: number;
    total_followups: number;
    responded_yes: number;
    responded_no: number;
    awaiting_response: number;
    response_rate: number;
    by_day: { senin: number; selasa: number; rabu: number; kamis: number };
  };
  items: SalesWeeklyRecapItem[];
  created_at: string;
  updated_at: string;
}

const STAGE_LABELS_ID: Record<string, string> = {
  lead: "Prospek / Lead",
  qualification: "Kualifikasi",
  proposal: "Proposal & Penawaran",
  poc: "POC / Sandbox",
  nda: "Proses NDA",
  pks: "Proses PKS",
  negotiation: "Negosiasi",
  po_invoice: "PO & Invoice",
  closed_won: "Closed Won",
  closed_lost: "Closed Lost",
};

function getJakartaNowParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const map: Record<string, string> = {};
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== "literal") map[part.type] = part.value;
  }
  const year = map.year || String(date.getFullYear());
  const month = map.month || String(date.getMonth() + 1).padStart(2, "0");
  const day = map.day || String(date.getDate()).padStart(2, "0");
  const hour = Number(map.hour === "24" ? 0 : map.hour || 0);
  const minute = Number(map.minute || 0);
  return {
    dateStr: `${year}-${month}-${day}`,
    hour,
    minute,
    timeStr: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}

function formatJakartaDateLong(dateStr: string): string {
  try {
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 5, 0, 0));
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(dt);
  } catch {
    return dateStr;
  }
}

function formatJakartaTime(iso: string | null | undefined): string {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso)) + " WIB";
  } catch {
    return "";
  }
}

function getJakartaDateOffsetStr(baseDateStr: string, offsetDays: number): string {
  const [y, m, d] = baseDateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + offsetDays, 12, 0, 0));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function getJakartaWeekdayIndex(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
  return dt.getUTCDay(); // 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
}

function formatJakartaDateShort(dateStr: string): string {
  try {
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(dt);
  } catch {
    return dateStr;
  }
}

const WEEKDAY_LABEL_ID: Record<number, { key: "senin" | "selasa" | "rabu" | "kamis"; label: string }> = {
  1: { key: "senin", label: "Senin" },
  2: { key: "selasa", label: "Selasa" },
  3: { key: "rabu", label: "Rabu" },
  4: { key: "kamis", label: "Kamis" },
};

export function ensureSalesDailyTaskCollection(db: Record<string, any>): SalesDailyTaskRecord[] {
  if (!Array.isArray(db.sales_daily_tasks)) {
    db.sales_daily_tasks = [];
  }
  return db.sales_daily_tasks as SalesDailyTaskRecord[];
}

export function ensureSalesWeeklyRecapCollection(db: Record<string, any>): SalesWeeklyRecapRecord[] {
  if (!Array.isArray(db.sales_daily_weekly_recaps)) {
    db.sales_daily_weekly_recaps = [];
  }
  return db.sales_daily_weekly_recaps as SalesWeeklyRecapRecord[];
}

function ensureAsliAssistantDmConversation(db: Record<string, any>, recipientUserId: string) {
  if (!Array.isArray(db.conversations)) db.conversations = [];
  if (!Array.isArray(db.messages)) db.messages = [];

  let conv = db.conversations.find(
    (c: any) =>
      c &&
      c.type === "dm" &&
      Array.isArray(c.member_ids) &&
      c.member_ids.includes(CIRCLE_BOT_ID) &&
      c.member_ids.includes(recipientUserId)
  );
  if (!conv) {
    conv = {
      id: `conv_circle_${recipientUserId}`,
      type: "dm",
      name: "Asli Assistant",
      members: [CIRCLE_BOT_ID, recipientUserId],
      member_ids: [CIRCLE_BOT_ID, recipientUserId],
      created_at: new Date().toISOString(),
      last_message_at: new Date().toISOString(),
      last_message_preview: "",
      unread: {},
    };
    db.conversations.unshift(conv);
  }
  return conv;
}

function findLinkedFollowupTaskForDeal(db: Record<string, any>, deal: any) {
  if (!deal || !Array.isArray(db.tasks)) return null;
  const lt = deal.linked_tasks && typeof deal.linked_tasks === "object" ? deal.linked_tasks : {};
  const candidateIds = [lt.next_action_task_id, deal.primary_task_id].filter(Boolean).map(String);
  for (const tid of candidateIds) {
    const found = db.tasks.find((t: any) => t && String(t.id) === tid && !t.trashed && !t.sales_trashed);
    if (found) return found;
  }
  return (
    db.tasks.find(
      (t: any) =>
        t &&
        t.sales_deal_id === deal.id &&
        (t.sales_task_kind === "next_action" || !t.sales_task_kind) &&
        !t.trashed &&
        !t.sales_trashed
    ) || null
  );
}

function hydrateDailyTaskSnapshot(db: Record<string, any>, task: SalesDailyTaskRecord): SalesDailyTaskRecord {
  const deals = Array.isArray(db.sales_deals) ? db.sales_deals : [];
  const users = Array.isArray(db.users) ? db.users : [];
  const recipientNames = (task.recipient_ids || []).map((uid) => {
    const u = users.find((x: any) => x && x.user_id === uid);
    return u?.name || uid;
  });

  const hydratedItems = (task.items || []).map((item) => {
    const deal = deals.find((d: any) => d && d.id === item.deal_id && !isSalesDealTrashed(d));
    const linkedTask = deal ? findLinkedFollowupTaskForDeal(db, deal) : null;
    return {
      ...item,
      company_name: deal?.company_name || item.company_name,
      client_pic_name: deal?.client_pic_name ?? item.client_pic_name ?? "",
      client_pic_phone: deal?.client_pic_phone ?? item.client_pic_phone ?? "",
      client_pic_email: deal?.client_pic_email ?? item.client_pic_email ?? "",
      stage: deal?.stage || item.stage || "lead",
      product_interest: deal?.product_interest ?? item.product_interest ?? "",
      deal_value: Number(deal?.deal_value ?? item.deal_value ?? 0) || 0,
      next_action: deal?.next_action ?? item.next_action ?? "",
      next_action_date: deal?.next_action_date ?? item.next_action_date ?? null,
      linked_task_id: linkedTask?.id || item.linked_task_id || null,
      linked_task_number: linkedTask?.number_str || linkedTask?.key || item.linked_task_number || null,
      linked_task_progress:
        linkedTask && typeof linkedTask.progress === "number"
          ? Math.round(linkedTask.progress)
          : item.linked_task_progress ?? null,
    };
  });

  return {
    ...task,
    recipient_names: recipientNames,
    items: hydratedItems,
  };
}

function computeDailyTaskStats(task: SalesDailyTaskRecord) {
  const items = Array.isArray(task.items) ? task.items : [];
  const total = items.length;
  const contacted = items.filter((it) => it.contacted).length;
  const uncontacted = total - contacted;
  const respondedYes = items.filter((it) => it.responded === "yes").length;
  const respondedNo = items.filter((it) => it.responded === "no").length;
  const awaitingResponse = items.filter((it) => it.contacted && !it.responded).length;
  const progressPercent = total > 0 ? Math.round((contacted / total) * 100) : 0;
  const responseRate = contacted > 0 ? Math.round((respondedYes / contacted) * 100) : 0;
  return {
    total,
    contacted,
    uncontacted,
    responded_yes: respondedYes,
    responded_no: respondedNo,
    awaiting_response: awaitingResponse,
    progress_percent: progressPercent,
    response_rate: responseRate,
  };
}

function buildDailyTaskSummaryPayload(
  db: Record<string, any>,
  task: SalesDailyTaskRecord,
  opts: { isAuto?: boolean; sentAtIso: string }
) {
  const hydrated = hydrateDailyTaskSnapshot(db, task);
  const stats = computeDailyTaskStats(hydrated);
  const dateLong = formatJakartaDateLong(hydrated.task_date);
  const sentTimeWib = formatJakartaTime(opts.sentAtIso);
  const salesName = hydrated.created_by_name || "Tim Sales";

  // Direct, formal, executive Indonesian narrative
  let narrative = `Laporan Ringkas Follow-Up Harian — ${salesName} (${dateLong}). `;
  if (stats.contacted === stats.total && stats.total > 0) {
    narrative += `Seluruh target follow-up harian (${stats.contacted} dari ${stats.total} klien, 100%) telah selesai dikontak.`;
  } else {
    narrative += `Dari ${stats.total} klien yang ditargetkan hari ini, ${stats.contacted} klien (${stats.progress_percent}%) telah dikontak dan ${stats.uncontacted} klien masih menunggu tindak lanjut.`;
  }

  if (stats.contacted > 0) {
    narrative += ` Tingkat respon tercatat ${stats.responded_yes} klien merespon (${stats.response_rate}%)`;
    if (stats.responded_no > 0) {
      narrative += `, ${stats.responded_no} klien belum memberikan respon`;
    }
    if (stats.awaiting_response > 0) {
      narrative += `, serta ${stats.awaiting_response} klien masih menunggu konfirmasi status respon`;
    }
    narrative += ".";
  }

  const priorityHighlight = hydrated.items
    .filter((it) => it.responded === "yes" && it.notes)
    .slice(0, 2)
    .map((it) => `${it.company_name}: ${it.notes}`)
    .join(" | ");

  return {
    task_id: hydrated.id,
    task_date: hydrated.task_date,
    date_label: dateLong,
    sent_at: opts.sentAtIso,
    sent_time_wib: sentTimeWib,
    dispatch_mode: opts.isAuto ? "auto_1700" : "manual",
    sales_user_id: hydrated.created_by,
    sales_name: salesName,
    sales_role: hydrated.created_by_role || "Sales",
    sales_department: hydrated.created_by_department || "Sales",
    recipient_ids: hydrated.recipient_ids,
    recipient_names: hydrated.recipient_names,
    narrative,
    priority_highlight: priorityHighlight || null,
    stats,
    items: hydrated.items.map((it) => ({
      ...it,
      stage_label: STAGE_LABELS_ID[it.stage] || it.stage || "Pipeline",
      contacted_time_wib: formatJakartaTime(it.contacted_at),
    })),
  };
}

function syncCreatorChatCardMessage(deps: SalesPipelineDeps, task: SalesDailyTaskRecord) {
  const { db, broadcast } = deps;
  if (!task.creator_message_id || !Array.isArray(db.messages)) return;
  const msg = db.messages.find((m: any) => m && m.id === task.creator_message_id);
  if (!msg) return;

  const hydrated = hydrateDailyTaskSnapshot(db, task);
  const stats = computeDailyTaskStats(hydrated);
  msg.sales_daily_task = {
    ...hydrated,
    date_label: formatJakartaDateLong(hydrated.task_date),
    stats,
  };
  msg.text = `Daily Task Follow-Up (${hydrated.task_date}) — ${stats.contacted}/${stats.total} klien dikontak (${stats.progress_percent}%)`;

  broadcast({
    type: "message:update",
    data: {
      ...msg,
      member_ids: [CIRCLE_BOT_ID, task.created_by],
      conversation_type: "dm",
    },
  });
}

function applyDailyTaskProgressToDealAndTask(
  deps: SalesPipelineDeps,
  task: SalesDailyTaskRecord,
  item: SalesDailyTaskItem,
  actorUser: any,
  nowIso: string
): { dealUpdated: boolean; taskUpdated: boolean; linkedTask: any | null } {
  const { db, broadcast } = deps;
  const deal = (db.sales_deals || []).find((d: any) => d && d.id === item.deal_id && !isSalesDealTrashed(d));
  if (!deal) return { dealUpdated: false, taskUpdated: false, linkedTask: null };

  const todayWib = getJakartaNowParts().dateStr;
  const channelLabel =
    item.contact_channel === "whatsapp"
      ? "WhatsApp"
      : item.contact_channel === "email"
      ? "Email"
      : "Follow-Up";
  const responseLabel =
    item.responded === "yes"
      ? "Client Merespon (Ya)"
      : item.responded === "no"
      ? "Belum Merespon (Tidak)"
      : "Menunggu respon";
  const noteSuffix = item.notes?.trim() ? ` · Catatan: ${item.notes.trim()}` : "";
  const logText = `Daily Task Follow-Up via ${channelLabel} — ${responseLabel}${noteSuffix}`;

  let dealUpdated = false;
  if (item.contacted) {
    deal.last_contact_at = todayWib;
    deal.updated_at = nowIso;
    if (item.notes?.trim()) {
      deal.last_note = item.notes.trim();
    }
    if (!Array.isArray(deal.activity_logs)) deal.activity_logs = [];
    const existingLog = item.synced_activity_id
      ? deal.activity_logs.find((l: any) => l && l.id === item.synced_activity_id)
      : null;

    if (existingLog) {
      existingLog.text = logText;
      existingLog.channel = item.contact_channel;
      existingLog.responded = item.responded;
      existingLog.outcome_note = item.notes?.trim() || "";
      existingLog.updated_at = nowIso;
    } else {
      const actId = `act_dt_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
      deal.activity_logs.unshift({
        id: actId,
        type: "daily_task_followup",
        daily_task_id: task.id,
        channel: item.contact_channel,
        responded: item.responded,
        outcome_note: item.notes?.trim() || "",
        text: logText,
        actor_id: actorUser?.user_id || task.created_by,
        actor_name: actorUser?.name || task.created_by_name || "Tim Sales",
        created_at: nowIso,
      });
      item.synced_activity_id = actId;
    }
    dealUpdated = true;
  }

  // Two-way monotonic progress boost on linked Follow-Up Card Tugas (TSK-xxx)
  let taskUpdated = false;
  const linkedTask = findLinkedFollowupTaskForDeal(db, deal);
  if (linkedTask && item.contacted) {
    const curStatus = String(linkedTask.status || "todo").toLowerCase();
    const isAlreadyDone = curStatus === "done" || curStatus === "completed" || Boolean(linkedTask.archived);
    if (!isAlreadyDone) {
      const curProgress = Number(linkedTask.progress) || 0;
      let targetProgress = curProgress;
      if (item.responded === "yes") {
        targetProgress = Math.max(curProgress, 85);
      } else {
        targetProgress = Math.max(curProgress, Math.min(75, Math.max(50, curProgress + 25)));
      }

      if (curStatus === "todo" || curStatus === "backlog") {
        linkedTask.status = "in_progress";
        taskUpdated = true;
      }
      if (targetProgress > curProgress) {
        linkedTask.progress = targetProgress;
        taskUpdated = true;
      }

      // Sync a concise audit comment on the linked task so Menu Tugas shows the follow-up update
      if (!Array.isArray(linkedTask.comments)) linkedTask.comments = [];
      const existingTaskComment = linkedTask.comments.find(
        (c: any) => c && c.daily_task_id === task.id && c.deal_id === deal.id
      );
      if (existingTaskComment) {
        existingTaskComment.text = logText;
        existingTaskComment.updated_at = nowIso;
      } else {
        linkedTask.comments.push({
          id: `cmt_dt_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
          daily_task_id: task.id,
          deal_id: deal.id,
          user_id: actorUser?.user_id || task.created_by,
          author_id: actorUser?.user_id || task.created_by,
          author_name: actorUser?.name || task.created_by_name || "Tim Sales",
          text: logText,
          created_at: nowIso,
        });
      }
      linkedTask.updated_at = nowIso;
      taskUpdated = true;
    }

    item.linked_task_id = linkedTask.id;
    item.linked_task_number = linkedTask.number_str || linkedTask.key || item.linked_task_number;
    item.linked_task_progress =
      typeof linkedTask.progress === "number" ? Math.round(linkedTask.progress) : item.linked_task_progress;
  }

  if (dealUpdated) {
    broadcast({ type: "sales:changed", deal_id: deal.id });
  }
  if (taskUpdated) {
    broadcast({ type: "tasks:changed", task_id: linkedTask?.id });
  }
  return { dealUpdated, taskUpdated, linkedTask };
}

export function dispatchSalesDailyTaskSummary(
  deps: SalesPipelineDeps,
  task: SalesDailyTaskRecord,
  opts: { isAuto?: boolean; triggeredByUserId?: string } = {}
): { sent_count: number; recipient_ids: string[]; summary: any } {
  const { db, broadcast, createNotification } = deps;
  const nowIso = new Date().toISOString();
  const recipientIds = Array.from(
    new Set((task.recipient_ids || []).map((id) => String(id || "").trim()).filter(Boolean))
  );
  if (recipientIds.length === 0) {
    return { sent_count: 0, recipient_ids: [], summary: null };
  }

  const summaryPayload = buildDailyTaskSummaryPayload(db, task, {
    isAuto: opts.isAuto,
    sentAtIso: nowIso,
  });

  const sentTo: string[] = [];
  const createdMessageIds: string[] = [];

  for (const recipientUid of recipientIds) {
    const recipientUser = (db.users || []).find(
      (u: any) => u && u.user_id === recipientUid && !u.is_bot && u.status !== "deleted"
    );
    if (!recipientUser) continue;

    const conv = ensureAsliAssistantDmConversation(db, recipientUid);
    const msgId = `msg_sdt_sum_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
    const previewText = `Ringkasan Daily Task ${summaryPayload.sales_name} (${summaryPayload.stats.contacted}/${summaryPayload.stats.total} dikontak · ${summaryPayload.stats.responded_yes} merespon)`;

    const msg = {
      id: msgId,
      conversation_id: conv.id,
      sender_id: CIRCLE_BOT_ID,
      user_id: CIRCLE_BOT_ID,
      type: "sales_daily_task_summary",
      text: previewText,
      sales_daily_task_summary: summaryPayload,
      created_at: nowIso,
    };

    db.messages.push(msg);
    conv.last_message_preview = previewText;
    conv.last_message_at = nowIso;

    broadcast({
      type: "message:new",
      data: {
        ...msg,
        member_ids: [CIRCLE_BOT_ID, recipientUid],
        conversation_type: "dm",
      },
    });

    createNotification?.({
      user_id: recipientUid,
      type: "sales_daily_task_summary",
      title: `Ringkasan Daily Task — ${summaryPayload.sales_name}`,
      body: summaryPayload.narrative,
      link: `/messages/${conv.id}`,
      actor_id: task.created_by,
      created_at: nowIso,
    });

    sentTo.push(recipientUid);
    createdMessageIds.push(msgId);
  }

  task.summary_sent_at = nowIso;
  task.summary_sent_by = opts.isAuto ? "auto_1700" : opts.triggeredByUserId || task.created_by;
  task.summary_send_count = Number(task.summary_send_count || 0) + 1;
  task.summary_message_ids = [...(task.summary_message_ids || []), ...createdMessageIds];
  task.updated_at = nowIso;

  syncCreatorChatCardMessage(deps, task);
  broadcast({ type: "conversations:changed" });
  broadcast({ type: "sales:daily_tasks:changed", task_id: task.id });

  return {
    sent_count: sentTo.length,
    recipient_ids: sentTo,
    summary: summaryPayload,
  };
}

/**
 * Two-way sync hook invoked when a sales user completes Quick Follow-Up directly from Sales Pipeline.
 * If the deal is listed in today's active Daily Task, automatically marks it as contacted & updates progress.
 */
export function syncSalesDailyTaskFromQuickFollowup(
  deps: SalesPipelineDeps,
  opts: {
    deal: any;
    actorUser: any;
    outcomeNote: string;
    completedAction?: string;
    nowIso?: string;
  }
): number {
  const { db, broadcast } = deps;
  const list = ensureSalesDailyTaskCollection(db);
  const todayWib = getJakartaNowParts().dateStr;
  const nowIso = opts.nowIso || new Date().toISOString();
  const dealId = String(opts.deal?.id || "");
  if (!dealId) return 0;

  let updatedTasks = 0;
  for (const task of list) {
    if (!task || task.task_date !== todayWib || !Array.isArray(task.items)) continue;
    const item = task.items.find((it) => it && it.deal_id === dealId);
    if (!item) continue;

    item.contacted = true;
    if (!item.contact_channel) item.contact_channel = "pipeline_followup";
    if (!item.contacted_at) item.contacted_at = nowIso;
    if (opts.outcomeNote && !item.notes) {
      item.notes = String(opts.outcomeNote).trim();
    }
    item.updated_at = nowIso;
    task.updated_at = nowIso;

    syncCreatorChatCardMessage(deps, task);
    broadcast({ type: "sales:daily_tasks:changed", task_id: task.id });
    updatedTasks++;
  }
  return updatedTasks;
}

/**
 * Periodic 17:00 WIB automatic sweep across the active room DB.
 * Idempotent: only dispatches tasks for today (WIB) once Jakarta time >= 17:00 and `summary_sent_at` is empty.
 */
export function evaluateSalesDailyTaskEveningSummaries(deps: SalesPipelineDeps): {
  dispatched_tasks: number;
  messages_sent: number;
} {
  const { db, saveDbToFile } = deps;
  const list = ensureSalesDailyTaskCollection(db);
  if (list.length === 0) return { dispatched_tasks: 0, messages_sent: 0 };

  const jkt = getJakartaNowParts(new Date());
  if (jkt.hour < 17) {
    return { dispatched_tasks: 0, messages_sent: 0 };
  }

  let dispatchedTasks = 0;
  let messagesSent = 0;

  for (const task of list) {
    if (!task || task.task_date !== jkt.dateStr) continue;
    if (task.summary_sent_at) continue;
    if (!Array.isArray(task.recipient_ids) || task.recipient_ids.length === 0) continue;

    const res = dispatchSalesDailyTaskSummary(deps, task, { isAuto: true });
    if (res.sent_count > 0) {
      dispatchedTasks++;
      messagesSent += res.sent_count;
    }
  }

  if (dispatchedTasks > 0) {
    saveDbToFile(false);
  }
  return { dispatched_tasks: dispatchedTasks, messages_sent: messagesSent };
}

function syncWeeklyRecapPicCardMessage(deps: SalesPipelineDeps, recap: SalesWeeklyRecapRecord) {
  const { db, broadcast } = deps;
  if (!recap.pic_message_id || !Array.isArray(db.messages)) return;
  const msg = db.messages.find((m: any) => m && m.id === recap.pic_message_id);
  if (!msg) return;

  msg.sales_weekly_recap = {
    ...recap,
    reported_time_wib: recap.reported_at ? formatJakartaTime(recap.reported_at) : null,
  };
  broadcast({
    type: "message:update",
    data: {
      ...msg,
      member_ids: [CIRCLE_BOT_ID, recap.pic_user_id],
      conversation_type: "dm",
    },
  });
}

function buildWeeklyRecapRecordForPic(
  db: Record<string, any>,
  opts: {
    picUser: any;
    weekStart: string;
    weekEnd: string;
    recapDate: string;
    tasksInWindow: SalesDailyTaskRecord[];
    nowIso: string;
  }
): SalesWeeklyRecapRecord | null {
  const { picUser, weekStart, weekEnd, recapDate, tasksInWindow, nowIso } = opts;
  const deals = Array.isArray(db.sales_deals) ? db.sales_deals : [];

  const byDeal = new Map<
    string,
    {
      deal_id: string;
      company_name: string;
      client_pic_name: string;
      stage: string;
      stage_label: string;
      linked_task_number: string | null;
      linked_task_progress: number | null;
      touch_count: number;
      days_touched: string[];
      day_keys: string[];
      last_contact_date: string;
      last_contacted_at: string | null;
      last_channel: "whatsapp" | "email" | "pipeline_followup" | null;
      responded: "yes" | "no" | null;
      notes_list: string[];
    }
  >();

  const defaultRecipientSet = new Set<string>();
  const byDay = { senin: 0, selasa: 0, rabu: 0, kamis: 0 };
  let totalFollowups = 0;

  // Sort chronologically (Mon -> Thu) so latest response/notes win naturally
  const sortedTasks = [...tasksInWindow].sort((a, b) =>
    `${a.task_date}_${a.created_at}`.localeCompare(`${b.task_date}_${b.created_at}`)
  );

  for (const task of sortedTasks) {
    for (const rid of task.recipient_ids || []) {
      if (rid) defaultRecipientSet.add(String(rid));
    }
    const dow = getJakartaWeekdayIndex(task.task_date);
    const dayMeta = WEEKDAY_LABEL_ID[dow];
    if (!dayMeta) continue;

    for (const item of task.items || []) {
      if (!item || !item.contacted) continue;
      totalFollowups++;
      byDay[dayMeta.key] += 1;

      const liveDeal = deals.find((d: any) => d && d.id === item.deal_id && !isSalesDealTrashed(d));
      const linkedTask = liveDeal ? findLinkedFollowupTaskForDeal(db, liveDeal) : null;
      const stageVal = liveDeal?.stage || item.stage || "lead";
      const existing = byDeal.get(item.deal_id);

      if (!existing) {
        byDeal.set(item.deal_id, {
          deal_id: item.deal_id,
          company_name: liveDeal?.company_name || item.company_name || "Klien",
          client_pic_name: liveDeal?.client_pic_name ?? item.client_pic_name ?? "",
          stage: stageVal,
          stage_label: STAGE_LABELS_ID[stageVal] || stageVal,
          linked_task_number: linkedTask?.number_str || linkedTask?.key || item.linked_task_number || null,
          linked_task_progress:
            linkedTask && typeof linkedTask.progress === "number"
              ? Math.round(linkedTask.progress)
              : item.linked_task_progress ?? null,
          touch_count: 1,
          days_touched: [dayMeta.label],
          day_keys: [dayMeta.key],
          last_contact_date: task.task_date,
          last_contacted_at: item.contacted_at || task.updated_at || null,
          last_channel: item.contact_channel || null,
          responded: item.responded || null,
          notes_list: item.notes?.trim() ? [item.notes.trim()] : [],
        });
      } else {
        existing.touch_count += 1;
        if (!existing.day_keys.includes(dayMeta.key)) {
          existing.day_keys.push(dayMeta.key);
          existing.days_touched.push(dayMeta.label);
        }
        existing.last_contact_date = task.task_date;
        if (item.contacted_at) existing.last_contacted_at = item.contacted_at;
        if (item.contact_channel) existing.last_channel = item.contact_channel;
        if (item.responded) existing.responded = item.responded;
        const cleanNote = item.notes?.trim();
        if (cleanNote && !existing.notes_list.includes(cleanNote)) {
          existing.notes_list.push(cleanNote);
        }
      }
    }
  }

  if (byDeal.size === 0) return null;

  const items: SalesWeeklyRecapItem[] = Array.from(byDeal.values()).map((entry) => ({
    deal_id: entry.deal_id,
    company_name: entry.company_name,
    client_pic_name: entry.client_pic_name,
    stage: entry.stage,
    stage_label: entry.stage_label,
    linked_task_number: entry.linked_task_number,
    linked_task_progress: entry.linked_task_progress,
    touch_count: entry.touch_count,
    days_touched: entry.days_touched,
    day_keys: entry.day_keys,
    last_contact_date: entry.last_contact_date,
    last_contacted_at: entry.last_contacted_at,
    last_contacted_time_wib: formatJakartaTime(entry.last_contacted_at),
    last_channel: entry.last_channel,
    responded: entry.responded,
    notes: entry.notes_list.join(" · "),
  }));

  const uniqueClients = items.length;
  const respondedYes = items.filter((it) => it.responded === "yes").length;
  const respondedNo = items.filter((it) => it.responded === "no").length;
  const awaitingResponse = uniqueClients - respondedYes - respondedNo;
  const responseRate = uniqueClients > 0 ? Math.round((respondedYes / uniqueClients) * 100) : 0;

  return {
    id: `sdwr_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
    week_key: weekStart,
    week_start: weekStart,
    week_end: weekEnd,
    week_range_label: `Senin, ${formatJakartaDateShort(weekStart)} – Kamis, ${formatJakartaDateShort(weekEnd)}`,
    recap_date: recapDate,
    pic_user_id: picUser.user_id,
    pic_name: picUser.name || "Tim Sales",
    pic_role: picUser.job_title || picUser.role || "Sales",
    pic_department: picUser.department || "Sales",
    default_recipient_ids: Array.from(defaultRecipientSet),
    pic_conversation_id: null,
    pic_message_id: null,
    reported_at: null,
    reported_recipient_ids: [],
    reported_recipient_names: [],
    report_count: 0,
    report_note: "",
    report_message_ids: [],
    stats: {
      unique_clients: uniqueClients,
      total_followups: totalFollowups,
      responded_yes: respondedYes,
      responded_no: respondedNo,
      awaiting_response: awaitingResponse,
      response_rate: responseRate,
      by_day: byDay,
    },
    items,
    created_at: nowIso,
    updated_at: nowIso,
  };
}

export function dispatchSalesWeeklyRecapReport(
  deps: SalesPipelineDeps,
  recap: SalesWeeklyRecapRecord,
  opts: { recipientIds: string[]; note?: string; actorUserId?: string }
): { sent_count: number; recipient_ids: string[]; recipient_names: string[]; report_payload: any } {
  const { db, broadcast, createNotification } = deps;
  const nowIso = new Date().toISOString();
  const users = Array.isArray(db.users) ? db.users : [];
  const validRecipientIds = Array.from(
    new Set(
      (opts.recipientIds || [])
        .map((id) => String(id || "").trim())
        .filter((uid) => users.some((u: any) => u && u.user_id === uid && !u.is_bot && u.status !== "deleted"))
    )
  );
  if (validRecipientIds.length === 0) {
    return { sent_count: 0, recipient_ids: [], recipient_names: [], report_payload: null };
  }

  const recipientNames = validRecipientIds.map((uid) => {
    const u = users.find((x: any) => x && x.user_id === uid);
    return u?.name || uid;
  });

  const cleanNote = String(opts.note || "").trim().slice(0, 1000);
  const sentTimeWib = formatJakartaTime(nowIso);
  const st = recap.stats;

  let narrative = `Laporan Rekap Mingguan Follow-Up (Senin–Kamis) dari ${recap.pic_name} (${recap.week_range_label}). `;
  narrative += `Sepanjang Senin hingga Kamis, total ${st.unique_clients} klien telah di-approach (${st.total_followups} aktivitas follow-up)`;
  narrative += ` dengan ${st.responded_yes} klien merespon (${st.response_rate}%)`;
  if (st.responded_no > 0) narrative += `, ${st.responded_no} klien belum merespon`;
  if (st.awaiting_response > 0) narrative += `, serta ${st.awaiting_response} klien menunggu konfirmasi respon`;
  narrative += ".";

  const reportPayload = {
    recap_id: recap.id,
    week_key: recap.week_key,
    week_range_label: recap.week_range_label,
    sent_at: nowIso,
    sent_time_wib: sentTimeWib,
    pic_user_id: recap.pic_user_id,
    pic_name: recap.pic_name,
    pic_role: recap.pic_role,
    pic_department: recap.pic_department,
    recipient_ids: validRecipientIds,
    recipient_names: recipientNames,
    narrative,
    pic_note: cleanNote || null,
    stats: recap.stats,
    items: recap.items,
  };

  const createdMsgIds: string[] = [];
  for (const uid of validRecipientIds) {
    const conv = ensureAsliAssistantDmConversation(db, uid);
    const msgId = `msg_sdwr_rpt_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
    const previewText = `Laporan Mingguan Follow-Up ${recap.pic_name} (${st.unique_clients} klien Senin–Kamis · ${st.responded_yes} merespon)`;

    const msg = {
      id: msgId,
      conversation_id: conv.id,
      sender_id: CIRCLE_BOT_ID,
      user_id: CIRCLE_BOT_ID,
      type: "sales_weekly_recap_report",
      text: previewText,
      sales_weekly_recap_report: reportPayload,
      created_at: nowIso,
    };
    db.messages.push(msg);
    conv.last_message_preview = previewText;
    conv.last_message_at = nowIso;

    broadcast({
      type: "message:new",
      data: {
        ...msg,
        member_ids: [CIRCLE_BOT_ID, uid],
        conversation_type: "dm",
      },
    });

    createNotification?.({
      user_id: uid,
      type: "sales_weekly_recap_report",
      title: `Laporan Mingguan Sales — ${recap.pic_name}`,
      body: narrative,
      link: `/messages/${conv.id}`,
      actor_id: opts.actorUserId || recap.pic_user_id,
      created_at: nowIso,
    });

    createdMsgIds.push(msgId);
  }

  recap.reported_at = nowIso;
  recap.reported_recipient_ids = validRecipientIds;
  recap.reported_recipient_names = recipientNames;
  recap.report_count = Number(recap.report_count || 0) + 1;
  recap.report_note = cleanNote;
  recap.report_message_ids = [...(recap.report_message_ids || []), ...createdMsgIds];
  recap.updated_at = nowIso;

  syncWeeklyRecapPicCardMessage(deps, recap);
  broadcast({ type: "conversations:changed" });
  broadcast({ type: "sales:daily_tasks:changed", recap_id: recap.id });

  return {
    sent_count: validRecipientIds.length,
    recipient_ids: validRecipientIds,
    recipient_names: recipientNames,
    report_payload: reportPayload,
  };
}

/**
 * Automatic Friday 10:00 WIB weekly recap sweep across the active room DB.
 * Aggregates every approached (contacted) client from Monday–Thursday per PIC,
 * skips PICs with 0 approached clients, and sends each PIC an interactive card
 * with a selectable "Laporkan ke Atasan" action. Idempotent per week + PIC.
 */
export function evaluateSalesDailyTaskWeeklyRecaps(deps: SalesPipelineDeps): {
  dispatched_recaps: number;
} {
  const { db, broadcast, createNotification, saveDbToFile } = deps;
  const tasks = ensureSalesDailyTaskCollection(db);
  if (tasks.length === 0) return { dispatched_recaps: 0 };

  const jkt = getJakartaNowParts(new Date());
  const dow = getJakartaWeekdayIndex(jkt.dateStr);
  // 5 === Friday, hour >= 10 === 10:00 WIB+
  if (dow !== 5 || jkt.hour < 10) {
    return { dispatched_recaps: 0 };
  }

  const weekStart = getJakartaDateOffsetStr(jkt.dateStr, -4); // Monday
  const weekEnd = getJakartaDateOffsetStr(jkt.dateStr, -1); // Thursday
  const recaps = ensureSalesWeeklyRecapCollection(db);
  const users = Array.isArray(db.users) ? db.users : [];
  const nowIso = new Date().toISOString();

  // Group Mon-Thu tasks by PIC (created_by)
  const tasksByPic = new Map<string, SalesDailyTaskRecord[]>();
  for (const t of tasks) {
    if (!t || !t.created_by) continue;
    if (t.task_date < weekStart || t.task_date > weekEnd) continue;
    const arr = tasksByPic.get(t.created_by) || [];
    arr.push(t);
    tasksByPic.set(t.created_by, arr);
  }

  let dispatched = 0;
  for (const [picUid, picTasks] of tasksByPic.entries()) {
    // Idempotency: already sent for this week + PIC
    if (recaps.some((r) => r && r.week_key === weekStart && r.pic_user_id === picUid)) {
      continue;
    }

    const picUser = users.find((u: any) => u && u.user_id === picUid && !u.is_bot && u.status !== "deleted");
    if (!picUser) continue;

    const recap = buildWeeklyRecapRecordForPic(db, {
      picUser,
      weekStart,
      weekEnd,
      recapDate: jkt.dateStr,
      tasksInWindow: picTasks,
      nowIso,
    });
    if (!recap) continue; // Zero approached clients Mon-Thu -> skip silently

    const conv = ensureAsliAssistantDmConversation(db, picUid);
    const msgId = `msg_sdwr_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
    recap.pic_conversation_id = conv.id;
    recap.pic_message_id = msgId;
    recaps.unshift(recap);

    const previewText = `Rekap Mingguan Daily Task (Senin–Kamis): ${recap.stats.unique_clients} klien di-approach · ${recap.stats.responded_yes} merespon`;
    const msg = {
      id: msgId,
      conversation_id: conv.id,
      sender_id: CIRCLE_BOT_ID,
      user_id: CIRCLE_BOT_ID,
      type: "sales_weekly_recap",
      text: previewText,
      sales_weekly_recap: {
        ...recap,
        reported_time_wib: null,
      },
      created_at: nowIso,
    };

    db.messages.push(msg);
    conv.last_message_preview = previewText;
    conv.last_message_at = nowIso;

    broadcast({
      type: "message:new",
      data: {
        ...msg,
        member_ids: [CIRCLE_BOT_ID, picUid],
        conversation_type: "dm",
      },
    });

    createNotification?.({
      user_id: picUid,
      type: "sales_weekly_recap",
      title: `Rekap Mingguan Follow-Up (Senin–Kamis)`,
      body: `Total ${recap.stats.unique_clients} klien telah Anda approach sepanjang Senin–Kamis (${recap.stats.responded_yes} merespon). Siap dilaporkan ke atasan.`,
      link: `/messages/${conv.id}`,
      actor_id: CIRCLE_BOT_ID,
      created_at: nowIso,
    });

    dispatched++;
  }

  if (dispatched > 0) {
    broadcast({ type: "conversations:changed" });
    saveDbToFile(false);
  }
  return { dispatched_recaps: dispatched };
}

export function registerSalesDailyTaskRoutes(app: Express, deps: SalesPipelineDeps) {
  const { db, getReqUser, saveDbToFile, broadcast, createNotification, createAuditLog } = deps;

  // GET /api/sales/daily-tasks — List daily tasks created by user or addressed to user
  app.get("/api/sales/daily-tasks", (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });

    const list = ensureSalesDailyTaskCollection(db);
    const todayWib = getJakartaNowParts().dateStr;
    const isAdmin = ["super_admin", "workspace_admin"].includes(String(reqUser.role || ""));

    const visible = list
      .filter(
        (t) =>
          t &&
          (isAdmin ||
            t.created_by === reqUser.user_id ||
            (Array.isArray(t.recipient_ids) && t.recipient_ids.includes(reqUser.user_id)))
      )
      .slice(0, 40)
      .map((t) => {
        const hydrated = hydrateDailyTaskSnapshot(db, t);
        return {
          ...hydrated,
          date_label: formatJakartaDateLong(hydrated.task_date),
          stats: computeDailyTaskStats(hydrated),
        };
      });

    res.json({
      today_wib: todayWib,
      tasks: visible,
    });
  });

  // GET /api/sales/daily-tasks/weekly-recaps — List Friday weekly recaps visible to user
  app.get("/api/sales/daily-tasks/weekly-recaps", (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });

    const recaps = ensureSalesWeeklyRecapCollection(db);
    const isAdmin = ["super_admin", "workspace_admin"].includes(String(reqUser.role || ""));
    const visible = recaps
      .filter(
        (r) =>
          r &&
          (isAdmin ||
            r.pic_user_id === reqUser.user_id ||
            (Array.isArray(r.reported_recipient_ids) && r.reported_recipient_ids.includes(reqUser.user_id)))
      )
      .slice(0, 30);

    res.json({ recaps: visible });
  });

  // GET /api/sales/daily-tasks/:id — Fetch live hydrated daily task state
  app.get("/api/sales/daily-tasks/:id", (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });

    const list = ensureSalesDailyTaskCollection(db);
    const task = list.find((t) => t && t.id === req.params.id);
    if (!task) return res.status(404).json({ detail: "Daily Task tidak ditemukan." });

    const isAdmin = ["super_admin", "workspace_admin"].includes(String(reqUser.role || ""));
    const canView =
      isAdmin ||
      task.created_by === reqUser.user_id ||
      (Array.isArray(task.recipient_ids) && task.recipient_ids.includes(reqUser.user_id));
    if (!canView) return res.status(403).json({ detail: "Anda tidak memiliki akses ke Daily Task ini." });

    const hydrated = hydrateDailyTaskSnapshot(db, task);
    res.json({
      ...hydrated,
      date_label: formatJakartaDateLong(hydrated.task_date),
      stats: computeDailyTaskStats(hydrated),
    });
  });

  // POST /api/sales/daily-tasks — Create Daily Task & send editable Asli Assistant card to creator
  app.post("/api/sales/daily-tasks", (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });

    const list = ensureSalesDailyTaskCollection(db);
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const dealIds: string[] = Array.from(
      new Set(
        (Array.isArray(body.deal_ids) ? body.deal_ids : [])
          .map((id: any) => String(id || "").trim())
          .filter(Boolean)
      )
    );
    const recipientIds: string[] = Array.from(
      new Set(
        (Array.isArray(body.recipient_ids) ? body.recipient_ids : [])
          .map((id: any) => String(id || "").trim())
          .filter(Boolean)
      )
    );

    if (dealIds.length === 0) {
      return res.status(400).json({ detail: "Pilih minimal 1 klien untuk di-follow up hari ini." });
    }
    if (recipientIds.length === 0) {
      return res.status(400).json({ detail: "Pilih minimal 1 atasan penerima ringkasan laporan sore (17:00 WIB)." });
    }

    const activeDeals = (Array.isArray(db.sales_deals) ? db.sales_deals : []).filter(
      (d: any) => d && !isSalesDealTrashed(d)
    );
    const selectedDeals = dealIds
      .map((did) => activeDeals.find((d: any) => d.id === did))
      .filter(Boolean);

    if (selectedDeals.length === 0) {
      return res.status(400).json({ detail: "Klien yang dipilih tidak ditemukan di Sales Pipeline." });
    }

    const nowIso = new Date().toISOString();
    const jkt = getJakartaNowParts();
    const users = Array.isArray(db.users) ? db.users : [];
    const validRecipientIds = recipientIds.filter((uid) =>
      users.some((u: any) => u && u.user_id === uid && !u.is_bot && u.status !== "deleted")
    );
    if (validRecipientIds.length === 0) {
      return res.status(400).json({ detail: "Penerima laporan atasan tidak valid." });
    }

    const items: SalesDailyTaskItem[] = selectedDeals.map((deal: any) => {
      const linkedTask = findLinkedFollowupTaskForDeal(db, deal);
      const alreadyContactedToday = String(deal.last_contact_at || "").slice(0, 10) === jkt.dateStr;
      return {
        deal_id: deal.id,
        company_name: String(deal.company_name || "Klien").trim(),
        client_pic_name: String(deal.client_pic_name || "").trim(),
        client_pic_phone: String(deal.client_pic_phone || "").trim(),
        client_pic_email: String(deal.client_pic_email || "").trim(),
        stage: String(deal.stage || "lead"),
        product_interest: String(deal.product_interest || "").trim(),
        deal_value: Number(deal.deal_value || 0) || 0,
        next_action: String(deal.next_action || "").trim(),
        next_action_date: deal.next_action_date || null,
        linked_task_id: linkedTask?.id || null,
        linked_task_number: linkedTask?.number_str || linkedTask?.key || null,
        linked_task_progress:
          linkedTask && typeof linkedTask.progress === "number" ? Math.round(linkedTask.progress) : null,
        contacted: alreadyContactedToday,
        contact_channel: alreadyContactedToday ? "pipeline_followup" : null,
        contacted_at: alreadyContactedToday ? nowIso : null,
        responded: null,
        responded_at: null,
        notes: "",
        synced_activity_id: null,
        updated_at: nowIso,
      };
    });

    const recipientNames = validRecipientIds.map((uid) => {
      const u = users.find((x: any) => x && x.user_id === uid);
      return u?.name || uid;
    });

    const taskId = `sdt_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
    const conv = ensureAsliAssistantDmConversation(db, reqUser.user_id);
    const msgId = `msg_sdt_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;

    const newTask: SalesDailyTaskRecord = {
      id: taskId,
      task_date: jkt.dateStr,
      created_by: reqUser.user_id,
      created_by_name: reqUser.name || "Tim Sales",
      created_by_role: reqUser.job_title || reqUser.role || "Sales",
      created_by_department: reqUser.department || "Sales",
      recipient_ids: validRecipientIds,
      recipient_names: recipientNames,
      auto_send_time: "17:00",
      creator_conversation_id: conv.id,
      creator_message_id: msgId,
      summary_sent_at: null,
      summary_sent_by: null,
      summary_send_count: 0,
      summary_message_ids: [],
      items,
      created_at: nowIso,
      updated_at: nowIso,
    };

    list.unshift(newTask);

    const hydrated = hydrateDailyTaskSnapshot(db, newTask);
    const stats = computeDailyTaskStats(hydrated);
    const previewText = `Daily Task Follow-Up (${jkt.dateStr}) — ${stats.contacted}/${stats.total} klien dikontak (${stats.progress_percent}%)`;

    const msg = {
      id: msgId,
      conversation_id: conv.id,
      sender_id: CIRCLE_BOT_ID,
      user_id: CIRCLE_BOT_ID,
      type: "sales_daily_task",
      text: previewText,
      sales_daily_task: {
        ...hydrated,
        date_label: formatJakartaDateLong(hydrated.task_date),
        stats,
      },
      created_at: nowIso,
    };

    db.messages.push(msg);
    conv.last_message_preview = previewText;
    conv.last_message_at = nowIso;

    broadcast({
      type: "message:new",
      data: {
        ...msg,
        member_ids: [CIRCLE_BOT_ID, reqUser.user_id],
        conversation_type: "dm",
      },
    });
    broadcast({ type: "conversations:changed" });
    broadcast({ type: "sales:daily_tasks:changed", task_id: newTask.id });

    createNotification?.({
      user_id: reqUser.user_id,
      type: "sales_daily_task",
      title: `Daily Task Follow-Up (${stats.total} Klien)`,
      body: `Daftar follow-up hari ini sudah dikirim Asli Assistant. Ringkasan otomatis akan dikirim ke ${recipientNames.join(", ")} pukul 17:00 WIB.`,
      link: `/messages/${conv.id}`,
      actor_id: CIRCLE_BOT_ID,
      created_at: nowIso,
    });

    createAuditLog?.(
      reqUser.user_id,
      `membuat Daily Task Follow-Up (${stats.total} klien) dengan laporan sore otomatis ke ${recipientNames.join(", ")}`
    );
    saveDbToFile(false);

    res.status(201).json({
      success: true,
      task: {
        ...hydrated,
        date_label: formatJakartaDateLong(hydrated.task_date),
        stats,
      },
      conversation_id: conv.id,
      message_id: msgId,
    });
  });

  // PATCH /api/sales/daily-tasks/:id/items/:dealId — Update client contact status, response ("yes"|"no"|null), and notes + Two-Way Sync to Sales Pipeline & Linked Task
  app.patch("/api/sales/daily-tasks/:id/items/:dealId", (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });

    const list = ensureSalesDailyTaskCollection(db);
    const task = list.find((t) => t && t.id === req.params.id);
    if (!task) return res.status(404).json({ detail: "Daily Task tidak ditemukan." });

    const isAdmin = ["super_admin", "workspace_admin"].includes(String(reqUser.role || ""));
    if (!isAdmin && task.created_by !== reqUser.user_id) {
      return res.status(403).json({ detail: "Hanya pembuat Daily Task atau Admin yang dapat memperbarui progres ini." });
    }

    const item = (task.items || []).find((it) => it && it.deal_id === req.params.dealId);
    if (!item) return res.status(404).json({ detail: "Klien tidak ditemukan di dalam Daily Task ini." });

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const nowIso = new Date().toISOString();

    if (typeof body.contacted === "boolean") {
      item.contacted = body.contacted;
      if (body.contacted && !item.contacted_at) {
        item.contacted_at = nowIso;
      }
      if (!body.contacted) {
        item.contact_channel = null;
        item.contacted_at = null;
        item.responded = null;
        item.responded_at = null;
      }
    }

    if (body.contact_channel === "whatsapp" || body.contact_channel === "email") {
      item.contacted = true;
      item.contact_channel = body.contact_channel;
      item.contacted_at = nowIso;
    }

    if (body.responded !== undefined) {
      const rawResp = body.responded === null || body.responded === "" ? null : String(body.responded).toLowerCase();
      if (rawResp === "yes" || rawResp === "no" || rawResp === null) {
        item.responded = rawResp;
        item.responded_at = rawResp ? nowIso : null;
        if (rawResp && !item.contacted) {
          item.contacted = true;
          item.contacted_at = nowIso;
        }
      }
    }

    if (body.notes !== undefined) {
      item.notes = String(body.notes || "").slice(0, 1000);
    }

    item.updated_at = nowIso;
    task.updated_at = nowIso;

    // Two-way sync directly to Sales Pipeline Deal + linked Follow-Up Card Tugas (TSK-xxx)
    const syncResult = applyDailyTaskProgressToDealAndTask(deps, task, item, reqUser, nowIso);

    // Update live message card in creator's Asli Assistant DM
    syncCreatorChatCardMessage(deps, task);
    broadcast({ type: "sales:daily_tasks:changed", task_id: task.id, deal_id: item.deal_id });
    saveDbToFile(false);

    const hydrated = hydrateDailyTaskSnapshot(db, task);
    const stats = computeDailyTaskStats(hydrated);

    res.json({
      success: true,
      task: {
        ...hydrated,
        date_label: formatJakartaDateLong(hydrated.task_date),
        stats,
      },
      synced_deal: syncResult.dealUpdated,
      synced_task: syncResult.taskUpdated,
      linked_task_progress:
        syncResult.linkedTask && typeof syncResult.linkedTask.progress === "number"
          ? Math.round(syncResult.linkedTask.progress)
          : null,
    });
  });

  // POST /api/sales/daily-tasks/:id/send-summary — Manually dispatch executive summary to selected Atasan immediately
  app.post("/api/sales/daily-tasks/:id/send-summary", (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });

    const list = ensureSalesDailyTaskCollection(db);
    const task = list.find((t) => t && t.id === req.params.id);
    if (!task) return res.status(404).json({ detail: "Daily Task tidak ditemukan." });

    const isAdmin = ["super_admin", "workspace_admin"].includes(String(reqUser.role || ""));
    if (!isAdmin && task.created_by !== reqUser.user_id) {
      return res.status(403).json({ detail: "Hanya pembuat Daily Task atau Admin yang dapat mengirim ringkasan." });
    }

    const result = dispatchSalesDailyTaskSummary(deps, task, {
      isAuto: false,
      triggeredByUserId: reqUser.user_id,
    });
    if (result.sent_count === 0) {
      return res.status(400).json({ detail: "Tidak ada penerima atasan yang valid untuk dikirimi ringkasan." });
    }

    saveDbToFile(false);
    const hydrated = hydrateDailyTaskSnapshot(db, task);
    res.json({
      success: true,
      sent_count: result.sent_count,
      recipient_ids: result.recipient_ids,
      summary: result.summary,
      task: {
        ...hydrated,
        date_label: formatJakartaDateLong(hydrated.task_date),
        stats: computeDailyTaskStats(hydrated),
      },
    });
  });

  // POST /api/sales/daily-tasks/weekly-recaps/:id/report — PIC selects supervisor(s) & sends Friday Mon-Thu weekly recap report
  app.post("/api/sales/daily-tasks/weekly-recaps/:id/report", (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });

    const recaps = ensureSalesWeeklyRecapCollection(db);
    const recap = recaps.find((r) => r && r.id === req.params.id);
    if (!recap) return res.status(404).json({ detail: "Rekap mingguan tidak ditemukan." });

    const isAdmin = ["super_admin", "workspace_admin"].includes(String(reqUser.role || ""));
    if (!isAdmin && recap.pic_user_id !== reqUser.user_id) {
      return res.status(403).json({ detail: "Hanya PIC terkait atau Admin yang dapat mengirim laporan rekap ini." });
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const recipientIds = Array.isArray(body.recipient_ids)
      ? body.recipient_ids.map((id: any) => String(id || "").trim()).filter(Boolean)
      : [];
    if (recipientIds.length === 0) {
      return res.status(400).json({ detail: "Pilih minimal 1 atasan penerima laporan mingguan." });
    }

    const result = dispatchSalesWeeklyRecapReport(deps, recap, {
      recipientIds,
      note: typeof body.note === "string" ? body.note : "",
      actorUserId: reqUser.user_id,
    });
    if (result.sent_count === 0) {
      return res.status(400).json({ detail: "Penerima atasan yang dipilih tidak valid." });
    }

    createAuditLog?.(
      reqUser.user_id,
      `mengirim Laporan Rekap Mingguan Follow-Up (Senin–Kamis, ${recap.stats.unique_clients} klien) ke ${result.recipient_names.join(", ")}`
    );
    saveDbToFile(false);

    res.json({
      success: true,
      sent_count: result.sent_count,
      recipient_ids: result.recipient_ids,
      recipient_names: result.recipient_names,
      recap: {
        ...recap,
        reported_time_wib: recap.reported_at ? formatJakartaTime(recap.reported_at) : null,
      },
    });
  });
}
