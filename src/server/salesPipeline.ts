import crypto from "crypto";
import type { Express, Request, Response } from "express";
import { buildSummaryReportPayload } from "./assistantReports";
import { resolveAssistantAccessScope, isSameDivision } from "./assistantAccess";
import { syncSalesDailyTaskFromQuickFollowup } from "./salesDailyTask";
import { getDeletedUsersList, resolveUserFromDb } from "./deletedUsers";
import { createBookingOutlet, ensureBookingState } from "./bookingHub";

export interface SalesPipelineDeps {
  db: Record<string, any>;
  getReqUser: (req: Request) => any;
  sanitizeUser: (u: any) => any;
  saveDbToFile: (immediate?: boolean) => void;
  broadcast: (payload: any) => void;
  createNotification: (payload: any) => any;
  normalizeEmployeeOrgLevel: (lvl: any) => string | null;
  createAuditLog?: (actorId: string, action: string, meta?: any) => void;
  recordDeletedIds?: (ids: (string | undefined | null)[], specificKey?: string) => void;
  sendTaskAssignmentInvites?: (
    task: any,
    rawTargetIds: string[],
    actor: any
  ) => Array<{ user_id: string; name: string; invite_id: string; conversation_id: string; message_id: string }>;
  ensureDirectDmConversation?: (senderId: string, targetUid: string) => any;
  isHumanWorkspaceUser?: (uid: string | null | undefined) => boolean;
  shareTaskToConversation?: (
    task: any,
    actor: any,
    opts: {
      conversation_id?: string;
      recipient_user_id?: string;
      shared_version?: string;
      shared_attachments?: any[];
      shared_link_url?: string;
    }
  ) => { task: any; message: any | null; conversation: any | null };
  slimEmbeddedTaskSnapshot?: (taskObj: any, msgContext?: any) => any;
  resolveFileBuffer?: (
    fileId: string
  ) => Promise<{ buffer: Buffer; mimetype: string; name: string } | null>;
}

export function isSalesDealTrashed(deal: any): boolean {
  return Boolean(deal && (deal.trashed === true || deal.deleted === true));
}

export function isTaskSalesTrashed(task: any): boolean {
  return Boolean(task && (task.sales_trashed === true || task.trashed === true));
}

const LINKED_TASK_KIND_LABELS: Record<string, string> = {
  next_action: "Follow-Up",
  legal_nda: "Legal NDA",
  legal_pks: "Legal PKS",
  legal: "Legal",
  finance: "Invoice",
  escalation: "Eskalasi",
};

function resolvePackagedTaskKind(task: any, deal: any): string {
  const lt = deal?.linked_tasks && typeof deal.linked_tasks === "object" ? deal.linked_tasks : {};
  for (const k of ["next_action", "legal_nda", "legal_pks", "legal", "finance", "escalation"]) {
    if (lt[`${k}_task_id`] && lt[`${k}_task_id`] === task?.id) return k;
  }
  if (task?.sales_task_kind) return String(task.sales_task_kind);
  return "next_action";
}

export function collectDealPackagedTasks(db: Record<string, any>, deal: any): any[] {
  if (!deal || !Array.isArray(db.tasks)) return [];
  const dealId = String(deal.id || "").trim();
  if (!dealId) return [];

  const linkedIds = new Set<string>();
  if (deal.primary_task_id) linkedIds.add(String(deal.primary_task_id));
  if (Array.isArray(deal.trashed_task_ids)) {
    for (const id of deal.trashed_task_ids) {
      if (id) linkedIds.add(String(id));
    }
  }
  const lt = deal.linked_tasks;
  if (lt && typeof lt === "object" && !Array.isArray(lt)) {
    for (const [k, v] of Object.entries(lt)) {
      if (k.endsWith("_task_id") && typeof v === "string" && v.trim()) {
        linkedIds.add(v.trim());
      }
    }
  }

  const out: any[] = [];
  const seen = new Set<string>();
  for (const t of db.tasks) {
    if (!t || !t.id) continue;
    const tid = String(t.id);
    if (seen.has(tid)) continue;
    if (
      t.sales_deal_id === dealId ||
      t.sales_trashed_deal_id === dealId ||
      linkedIds.has(tid)
    ) {
      seen.add(tid);
      out.push(t);
    }
  }
  return out;
}

function buildPackagedTaskPreviews(db: Record<string, any>, deal: any, packagedTasks: any[]) {
  const boards = Array.isArray(db.boards) ? db.boards : [];
  return packagedTasks.map((t: any) => {
    const kind = resolvePackagedTaskKind(t, deal);
    const board = t.board_id ? boards.find((b: any) => b && b.id === t.board_id) : null;
    return {
      id: t.id,
      key: t.key || t.number_str || "Task",
      title: t.title || "Tugas terkait deal",
      kind,
      kind_label: LINKED_TASK_KIND_LABELS[kind] || "Tugas",
      status: t.status || "todo",
      archived: Boolean(t.archived),
      board_id: t.board_id || null,
      board_name: board?.name || board?.department || t.department || "",
    };
  });
}

export type SalesPipelineMode = "b2b" | "b2c";

export interface SalesPipelineConfig {
  id: string;
  name: string;
  company_label: string;
  pipeline_mode: SalesPipelineMode;
  booking_outlet_id: string;
  is_default: boolean;
  restrict_members: boolean;
  member_ids: string[];
  order: number;
  created_at: string;
  updated_at: string;
}

export function getDealPipelineId(deal: any): string {
  const raw = String(deal?.pipeline_id || "").trim();
  return raw || "default";
}

function buildDealSalesLink(deal: any): string {
  const pid = getDealPipelineId(deal);
  const qs = new URLSearchParams();
  if (deal?.id) qs.set("deal", String(deal.id));
  if (pid && pid !== "default") qs.set("pipeline", pid);
  const q = qs.toString();
  return q ? `/sales?${q}` : "/sales";
}

function buildPipelineSalesLink(pipelineId?: string | null): string {
  const pid = String(pipelineId || "").trim();
  return pid && pid !== "default" ? `/sales?pipeline=${encodeURIComponent(pid)}` : "/sales";
}

export function ensureSalesPipelines(db: Record<string, any>): SalesPipelineConfig[] {
  if (!db.workspace || typeof db.workspace !== "object") db.workspace = {};
  const nowIso = new Date().toISOString();
  const raw = Array.isArray(db.workspace.sales_pipelines) ? db.workspace.sales_pipelines : [];
  const validUserIds = new Set(
    (Array.isArray(db.users) ? db.users : [])
      .filter((u: any) => u && u.user_id && !u.is_bot && u.role !== "assistant" && u.status !== "deleted")
      .map((u: any) => String(u.user_id))
  );

  const normalized: SalesPipelineConfig[] = [];
  const seenIds = new Set<string>();
  raw.forEach((p: any, idx: number) => {
    if (!p || typeof p !== "object") return;
    const id = String(p.id || "").trim();
    if (!id || seenIds.has(id)) return;
    seenIds.add(id);
    const isDefault = id === "default" || (Boolean(p.is_default) && !normalized.some((x) => x.is_default));
    const memberIds: string[] = Array.isArray(p.member_ids)
      ? Array.from(
          new Set<string>(
            p.member_ids
              .map((m: any) => String(m || "").trim())
              .filter((m: string) => Boolean(m) && (validUserIds.size === 0 || validUserIds.has(m)))
          )
        )
      : [];
    const pipelineMode: SalesPipelineMode = isDefault
      ? "b2b"
      : p.pipeline_mode === "b2c"
      ? "b2c"
      : "b2b";
    normalized.push({
      id: isDefault ? "default" : id,
      name:
        String(p.name || (isDefault ? "Sales Pipeline" : "Pipeline Baru")).trim().slice(0, 60) ||
        "Sales Pipeline",
      company_label: String(p.company_label || "").trim().slice(0, 80),
      pipeline_mode: pipelineMode,
      booking_outlet_id: String(p.booking_outlet_id || "").trim(),
      is_default: isDefault,
      restrict_members: true,
      member_ids: memberIds,
      order: Number.isFinite(Number(p.order)) ? Number(p.order) : idx,
      created_at: String(p.created_at || nowIso),
      updated_at: String(p.updated_at || nowIso),
    });
  });

  if (!normalized.some((p) => p.id === "default" || p.is_default)) {
    normalized.unshift({
      id: "default",
      name: "Sales Pipeline",
      company_label: "",
      pipeline_mode: "b2b",
      booking_outlet_id: "",
      is_default: true,
      restrict_members: true,
      member_ids: [],
      order: 0,
      created_at: nowIso,
      updated_at: nowIso,
    });
  }

  if (!db.workspace.b2c_fnb_pipeline_initialized) {
    if (!normalized.some((p) => p.id === "b2c_fnb" || p.pipeline_mode === "b2c")) {
      const outlets = Array.isArray(db.booking_outlets) ? db.booking_outlets : [];
      const beezy = outlets.find((o: any) => o && !o.deleted);
      normalized.push({
        id: "b2c_fnb",
        name: "Booking F&B",
        company_label: beezy?.name || "Beezy Coffee Space",
        pipeline_mode: "b2c",
        booking_outlet_id: "",
        is_default: false,
        restrict_members: true,
        member_ids: [],
        order: normalized.length,
        created_at: nowIso,
        updated_at: nowIso,
      });
    }
    db.workspace.b2c_fnb_pipeline_initialized = true;
  }

  normalized.sort((a, b) => {
    if (a.is_default !== b.is_default) return a.is_default ? -1 : 1;
    return (a.order ?? 0) - (b.order ?? 0);
  });
  normalized.forEach((p, idx) => {
    p.order = idx;
  });

  db.workspace.sales_pipelines = normalized;
  return normalized;
}

export function canUserAccessPipeline(
  db: Record<string, any> | undefined,
  user: any,
  pipelineOrId: any
): boolean {
  if (!user?.user_id || user.is_bot || user.role === "assistant" || user.status === "deleted") {
    return false;
  }
  const role = String(user.role || "").toLowerCase();
  if (role === "super_admin") return true;

  const uid = String(user.user_id);
  const pipelines = db ? ensureSalesPipelines(db) : [];
  const target =
    typeof pipelineOrId === "object" && pipelineOrId !== null
      ? pipelineOrId
      : pipelines.find((p) => p.id === String(pipelineOrId || "default")) ||
        pipelines.find((p) => p.is_default) ||
        null;

  if (!target) {
    return false;
  }

  const explicitMembers = Array.isArray(target.member_ids) ? target.member_ids : [];
  if (explicitMembers.includes(uid)) {
    return user.can_access_sales !== false;
  }
  return false;
}

export function getAccessibleSalesPipelines(
  db: Record<string, any> | undefined,
  user: any
): SalesPipelineConfig[] {
  if (!db) return [];
  const all = ensureSalesPipelines(db);
  return all.filter((p) => canUserAccessPipeline(db, user, p));
}

export function resolveAuthorizedPipelineId(
  db: Record<string, any>,
  user: any,
  requestedPipelineId?: string | null
): { pipeline: SalesPipelineConfig; pipelineId: string; forbiddenRequested: boolean } {
  const all = ensureSalesPipelines(db);
  const accessible = getAccessibleSalesPipelines(db, user);
  const reqId = String(requestedPipelineId || "").trim();
  if (reqId) {
    const reqTarget = all.find((p) => p.id === reqId);
    if (reqTarget) {
      const canEnter = accessible.some((p) => p.id === reqTarget.id);
      if (!canEnter) {
        const fallback = accessible[0] || all[0];
        return { pipeline: fallback, pipelineId: fallback.id, forbiddenRequested: true };
      }
      return { pipeline: reqTarget, pipelineId: reqTarget.id, forbiddenRequested: false };
    }
  }
  const active = accessible[0] || all[0];
  return { pipeline: active, pipelineId: active.id, forbiddenRequested: false };
}

function canViewDealInSales(deal: any, reqUser: any, roleInfo: any, db?: Record<string, any>): boolean {
  if (!deal || !reqUser?.user_id) return false;
  if (db && !canUserAccessPipeline(db, reqUser, getDealPipelineId(deal))) {
    return false;
  }
  if (roleInfo?.canViewAllDeals) return true;
  const uid = reqUser.user_id;
  return Boolean(
    deal.sales_owner_id === uid ||
      deal.created_by === uid ||
      deal.legal_pic_id === uid ||
      deal.finance_pic_id === uid ||
      deal.legal_tracker?.nda?.pic_user_id === uid ||
      deal.legal_tracker?.pks?.pic_user_id === uid ||
      deal.invoice_tracker?.pic_finance_id === uid
  );
}

function canModifyDealLifecycle(deal: any, reqUser: any, roleInfo: any): boolean {
  if (!deal || !reqUser?.user_id) return false;
  if (roleInfo?.canManageSettings) return true;
  const uid = reqUser.user_id;
  return Boolean(deal.sales_owner_id === uid || deal.created_by === uid);
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CIRCLE_BOT_ID = "user_circle_assistant";

export const SALES_PIPELINE_STAGES = [
  { id: "lead", label: "Lead Masuk", order: 1, defaultMaxDays: 5 },
  { id: "initial_meeting", label: "Meeting Awal", order: 2, defaultMaxDays: 7 },
  { id: "qualification", label: "Kualifikasi", order: 3, defaultMaxDays: 7 },
  { id: "nda", label: "NDA (Legal)", order: 4, defaultMaxDays: 10 },
  { id: "poc", label: "POC / Uji Coba", order: 5, defaultMaxDays: 14 },
  { id: "proposal_negotiation", label: "Proposal & Nego", order: 6, defaultMaxDays: 10 },
  { id: "pks", label: "PKS Review", order: 7, defaultMaxDays: 14 },
  { id: "po_invoice", label: "PO & Invoice", order: 8, defaultMaxDays: 14 },
  { id: "closed_won", label: "Existing Client", order: 9, defaultMaxDays: 365 },
  { id: "closed_lost", label: "Loss Client", order: 10, defaultMaxDays: 90 },
] as const;

export const STAGE_LABEL_BY_ID: Record<string, string> = Object.fromEntries(
  SALES_PIPELINE_STAGES.map((s) => [s.id, s.label])
);

export const DEFAULT_SALES_SETTINGS = {
  stage_max_days: {
    lead: 5,
    initial_meeting: 7,
    qualification: 7,
    nda: 10,
    poc: 14,
    proposal_negotiation: 10,
    pks: 14,
    po_invoice: 14,
    closed_won: 365,
    closed_lost: 90,
  },
  lead_followup_days: [2, 5, 10],
  lead_no_reply_days: [2, 5, 10],
  auto_nurture_after_days: 10,
  lead_auto_nurture_day: 10,
  legal_reminder_interval_days: 3,
  nda_escalation_days: 10,
  nda_escalate_day: 10,
  pks_escalate_day: 14,
  proposal_followup_days: [3, 7],
  invoice_reminder_days: {
    before_due: 7,
    on_due: 0,
    finance_overdue: 3,
    sales_overdue: 7,
    manager_escalation: 14,
  },
  invoice_remind_before_days: 7,
  invoice_remind_on_due: true,
  invoice_overdue_finance_day: 3,
  invoice_overdue_sales_day: 7,
  invoice_overdue_manager_day: 14,
  client_cycle_days: {
    checkin: 30,
    upsell: 60,
    renewal_milestones: [90, 60, 30],
    lost_recheck: 90,
  },
  client_checkin_days: 30,
  client_upsell_days: 60,
  client_renewal_days: [90, 60, 30],
  closed_lost_recheck_days: 90,
  in_app_notif_enabled: true,
  send_in_app_notif: true,
  assistant_dm_enabled: true,
  send_assistant_dm: true,
  auto_create_sales_tasks: true,
  auto_create_task_from_next_action: true,
  auto_escalate_task_to_manager: true,
  custom_bottlenecks: [] as Array<{ key: string; label: string }>,
  auto_report_schedule: {
    enabled: false,
    frequency: "daily", // "daily" | "weekly" | "monthly"
    day_of_week: 1, // 1 = Senin .. 5 = Jumat
    day_of_month: 1,
    time_of_day: "09:00",
    recipient_ids: [] as string[],
    include_sections: ["kpi", "stalled", "legal", "invoice", "cycle"],
    custom_note: "",
    last_sent_at: null as string | null,
    last_sent_date: null as string | null,
  },
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(baseIso: string, addDays: number): string {
  const clean = ISO_DATE_RE.test(String(baseIso || "").slice(0, 10))
    ? String(baseIso).slice(0, 10)
    : todayIso();
  const d = new Date(`${clean}T00:00:00`);
  if (Number.isNaN(d.getTime())) return todayIso();
  d.setDate(d.getDate() + Math.round(addDays));
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function diffDaysFromToday(targetDateStr?: string | null): number | null {
  if (!targetDateStr || !ISO_DATE_RE.test(String(targetDateStr).slice(0, 10))) return null;
  const clean = String(targetDateStr).slice(0, 10);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const targetStart = new Date(`${clean}T00:00:00`);
  if (Number.isNaN(targetStart.getTime())) return null;
  return Math.round((targetStart.getTime() - todayStart.getTime()) / 86400000);
}

function daysElapsedSince(startIsoStr?: string | null): number {
  if (!startIsoStr) return 0;
  const clean = String(startIsoStr).slice(0, 10);
  if (!ISO_DATE_RE.test(clean)) return 0;
  const diff = diffDaysFromToday(clean);
  if (diff === null) return 0;
  return Math.max(0, -diff);
}

function formatRupiahNatural(amount: any): string {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) return "Rp 0";
  return `Rp ${Math.round(n).toLocaleString("id-ID")}`;
}

function formatShortDateNatural(iso?: string | null): string {
  if (!iso) return "-";
  const clean = String(iso).slice(0, 10);
  if (!ISO_DATE_RE.test(clean)) return clean;
  const d = new Date(`${clean}T00:00:00`);
  if (Number.isNaN(d.getTime())) return clean;
  const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

function escapeHtml(val: any): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const LEGAL_STATUS_LABEL_MAP: Record<string, string> = {
  not_started: "Belum Mulai",
  drafting: "Drafting / Penyusunan",
  review: "Review Internal / Klien",
  negotiation: "Negosiasi Klausul",
  waiting_client: "Menunggu Klien",
  sent_to_client: "Terkirim ke Klien",
  signing: "Signing (Tanda Tangan)",
  signed: "Signed / Selesai",
};

const INVOICE_STATUS_LABEL_MAP: Record<string, string> = {
  not_sent: "Belum Mulai",
  sent: "Terkirim ke Klien",
  overdue: "Lewat Jatuh Tempo",
  paid: "Sudah Dibayar",
  // Legacy display fallbacks
  received_by_client: "Terkirim ke Klien",
  received: "Terkirim ke Klien",
  processing: "Terkirim ke Klien",
  partial: "Terkirim ke Klien",
};

const BOTTLENECK_LABEL_MAP: Record<string, string> = {
  none: "Lancar (Tanpa Hambatan)",
  no_response: "Klien Belum Membalas",
  no_reply: "Klien Belum Membalas",
  client_slow_response: "Respons Klien Lambat (Nurture)",
  waiting_legal: "Menunggu Review Legal (NDA / PKS)",
  waiting_poc: "Menunggu Uji Coba Teknis (POC)",
  price_negotiation: "Negosiasi Harga & Kuota",
  budget_approval: "Menunggu Persetujuan Anggaran Klien",
  waiting_po_finance: "Menunggu PO / Pembayaran Tagihan",
  invoice_overdue: "Tagihan Invoice Lewat Jatuh Tempo",
  client_internal_approval: "Menunggu Persetujuan Direksi Klien",
};

function resolveBottleneckLabel(code: string, db?: Record<string, any>, pipelineId = "default"): string {
  const cleanCode = String(code || "none").trim() || "none";
  if (BOTTLENECK_LABEL_MAP[cleanCode]) return BOTTLENECK_LABEL_MAP[cleanCode];
  const pipeSettings = db ? getSalesSettingsForPipeline(db, pipelineId) : null;
  const customList = Array.isArray(pipeSettings?.custom_bottlenecks)
    ? pipeSettings.custom_bottlenecks
    : Array.isArray(db?.sales_settings?.custom_bottlenecks)
    ? db.sales_settings.custom_bottlenecks
    : [];
  const found = customList.find(
    (c: any) =>
      c &&
      (String(c.key || "") === cleanCode ||
        String(c.label || "").trim().toLowerCase() === cleanCode.toLowerCase())
  );
  if (found?.label) return String(found.label).trim();
  return cleanCode;
}

function ensureCustomBottleneckOption(
  db: Record<string, any>,
  rawLabel: string,
  preferredKey?: string,
  pipelineId = "default"
): { key: string; label: string } | null {
  const label = String(rawLabel || "").trim();
  if (!label) return null;
  const targetSettings = getSalesSettingsForPipeline(db, pipelineId);
  if (!Array.isArray(targetSettings.custom_bottlenecks)) {
    targetSettings.custom_bottlenecks = [];
  }
  const labelLower = label.toLowerCase();
  for (const [stdKey, stdLabel] of Object.entries(BOTTLENECK_LABEL_MAP)) {
    if (stdKey === "no_reply") continue;
    if (stdLabel.toLowerCase() === labelLower) {
      return { key: stdKey, label: stdLabel };
    }
  }
  const existing = targetSettings.custom_bottlenecks.find(
    (c: any) => c && String(c.label || "").trim().toLowerCase() === labelLower
  );
  if (existing) return existing;

  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 36);
  let key = String(preferredKey || "").trim();
  if (!key || key === "none" || BOTTLENECK_LABEL_MAP[key]) {
    key = `custom_${slug || Date.now()}`;
  }
  if (targetSettings.custom_bottlenecks.some((c: any) => c && c.key === key)) {
    key = `${key}_${Date.now().toString(36).slice(-4)}`;
  }
  const entry = { key, label };
  targetSettings.custom_bottlenecks.push(entry);
  return entry;
}

function normalizeBottleneckHistoryList(deal: any, db?: Record<string, any>): any[] {
  const dealPipeId = getDealPipelineId(deal);
  const existing = Array.isArray(deal?.bottleneck_history) ? deal.bottleneck_history : [];
  if (existing.length > 0) {
    return existing
      .filter((item: any) => item && typeof item === "object")
      .map((item: any, idx: number) => {
        const st = String(item.stage || deal?.stage || "lead");
        const bt = String(item.bottleneck_type || "none") === "no_reply" ? "no_response" : String(item.bottleneck_type || "none");
        return {
          id: String(item.id || `bn_${deal?.id || "deal"}_${idx}`),
          stage: st,
          stage_label: String(item.stage_label || STAGE_LABEL_BY_ID[st] || st),
          bottleneck_type: bt,
          bottleneck_label: String(item.bottleneck_label || resolveBottleneckLabel(bt, db, dealPipeId) || bt),
          note: String(item.note || "").trim(),
          solved: Boolean(item.solved),
          created_at: item.created_at || deal?.updated_at || deal?.created_at || new Date().toISOString(),
          created_by: item.created_by || "",
          created_by_name: item.created_by_name || "",
          solved_at: item.solved ? item.solved_at || item.updated_at || null : null,
          solved_by: item.solved ? item.solved_by || null : null,
          solved_by_name: item.solved ? item.solved_by_name || null : null,
        };
      });
  }

  const rawBt = String(deal?.bottleneck_type || "none");
  const bt = rawBt === "no_reply" ? "no_response" : rawBt;
  const bnNote = String(deal?.bottleneck_note || "").trim();
  if ((bt && bt !== "none") || bnNote) {
    const st = String(deal?.stage || "lead");
    const effectiveBt = bt && bt !== "none" ? bt : "client_slow_response";
    return [
      {
        id: `bn_legacy_${deal?.id || "deal"}_${st}`,
        stage: st,
        stage_label: STAGE_LABEL_BY_ID[st] || st,
        bottleneck_type: effectiveBt,
        bottleneck_label: resolveBottleneckLabel(effectiveBt, db, dealPipeId) || effectiveBt,
        note: bnNote,
        solved: false,
        created_at: deal?.updated_at || deal?.created_at || new Date().toISOString(),
        created_by: deal?.sales_owner_id || "",
        created_by_name: "",
        solved_at: null,
        solved_by: null,
        solved_by_name: null,
      },
    ];
  }

  return [];
}

function syncBottleneckHistoryEntry(
  deal: any,
  opts: {
    db?: Record<string, any>;
    actorUser?: any;
    prevStage?: string;
    stageChanged?: boolean;
    prevType?: string;
    prevNote?: string;
    nowIso?: string;
  } = {}
) {
  const nowIso = opts.nowIso || new Date().toISOString();
  const actorId = String(opts.actorUser?.user_id || "");
  const actorName = String(opts.actorUser?.name || "Tim Sales");

  if (!Array.isArray(deal.bottleneck_history) || deal.bottleneck_history.length === 0) {
    deal.bottleneck_history = normalizeBottleneckHistoryList({
      ...deal,
      bottleneck_type: opts.prevType ?? deal.bottleneck_type,
      bottleneck_note: opts.prevNote ?? deal.bottleneck_note,
      stage: opts.prevStage || deal.stage,
    }, opts.db);
  } else {
    deal.bottleneck_history = normalizeBottleneckHistoryList(deal, opts.db);
  }

  const curStage = String(deal.stage || "lead");
  const curStageLabel = STAGE_LABEL_BY_ID[curStage] || curStage;
  const curType = String(deal.bottleneck_type || "none");
  const curNote = String(deal.bottleneck_note || "").trim();

  if (curType !== "none" || curNote) {
    const effectiveType = curType !== "none" ? curType : "client_slow_response";
    const matchingUnsolved = deal.bottleneck_history.find(
      (item: any) =>
        item &&
        !item.solved &&
        item.stage === curStage &&
        item.bottleneck_type === effectiveType &&
        (item.note || "") === curNote
    );
    if (!matchingUnsolved) {
      const sameTypeEmptyNote = curNote
        ? deal.bottleneck_history.find(
            (item: any) =>
              item &&
              !item.solved &&
              item.stage === curStage &&
              item.bottleneck_type === effectiveType &&
              !item.note
          )
        : null;
      if (sameTypeEmptyNote) {
        sameTypeEmptyNote.note = curNote;
      } else {
        deal.bottleneck_history.unshift({
          id: `bn_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
          stage: curStage,
          stage_label: curStageLabel,
          bottleneck_type: effectiveType,
          bottleneck_label: BOTTLENECK_LABEL_MAP[effectiveType] || effectiveType,
          note: curNote,
          solved: false,
          created_at: nowIso,
          created_by: actorId,
          created_by_name: actorName,
          solved_at: null,
          solved_by: null,
          solved_by_name: null,
        });
      }
    }
  } else if ((opts.prevType && opts.prevType !== "none") || curStage === "closed_won") {
    let resolvedCount = 0;
    for (const item of deal.bottleneck_history) {
      if (
        item &&
        !item.solved &&
        (curStage === "closed_won" ||
          item.stage === curStage ||
          (opts.prevStage && item.stage === opts.prevStage))
      ) {
        item.solved = true;
        item.solved_at = nowIso;
        item.solved_by = actorId;
        item.solved_by_name = actorName;
        resolvedCount += 1;
      }
    }
    if (resolvedCount > 0) {
      if (!Array.isArray(deal.activity_logs)) deal.activity_logs = [];
      deal.activity_logs.unshift({
        id: `act_bn_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
        type: "bottleneck_solved",
        text: `${resolvedCount} catatan hambatan ditandai selesai (Solved) pada tahap ${curStageLabel}.`,
        actor_id: actorId,
        actor_name: actorName,
        created_at: nowIso,
      });
    }
  }
}

export function classifyUserSalesRole(user: any, db?: Record<string, any>): {
  canAccess: boolean;
  persona: "sales" | "legal" | "finance" | "leader" | "admin" | "none";
  canViewAllDeals: boolean;
  canManageSettings: boolean;
} {
  if (!user?.user_id || user.is_bot || user.role === "assistant" || user.status === "deleted") {
    return { canAccess: false, persona: "none", canViewAllDeals: false, canManageSettings: false };
  }
  const role = String(user.role || "").toLowerCase();
  const dept = String(user.department || user.division || "").toLowerCase();
  const title = String(user.job_title || "").toLowerCase();
  const level = String(user.org_level || "").toLowerCase();

  if (role === "super_admin") {
    return { canAccess: true, persona: "admin", canViewAllDeals: true, canManageSettings: true };
  }

  if (user.can_access_sales !== true) {
    return { canAccess: false, persona: "none", canViewAllDeals: false, canManageSettings: false };
  }
  if (db && getAccessibleSalesPipelines(db, user).length === 0) {
    return { canAccess: false, persona: "none", canViewAllDeals: false, canManageSettings: false };
  }

  const manualRole = String(user.sales_team_role || "").toLowerCase();

  if (manualRole === "legal") {
    return { canAccess: true, persona: "legal", canViewAllDeals: true, canManageSettings: false };
  }
  if (manualRole === "finance") {
    return { canAccess: true, persona: "finance", canViewAllDeals: true, canManageSettings: false };
  }
  if (manualRole === "sales") {
    return { canAccess: true, persona: "sales", canViewAllDeals: true, canManageSettings: false };
  }
  if (manualRole === "atasan_sales" || manualRole === "atasan") {
    return { canAccess: true, persona: "leader", canViewAllDeals: true, canManageSettings: true };
  }

  if (role === "workspace_admin") {
    return { canAccess: true, persona: "admin", canViewAllDeals: true, canManageSettings: true };
  }

  const isLeaderLevel =
    level === "c level" ||
    level === "direktur" ||
    level === "manager" ||
    level === "lead" ||
    role === "department_manager" ||
    role === "project_manager" ||
    /\b(ceo|cto|cfo|coo|cmo|founder|direktur|director|vp|head|manager|manajer|lead|supervisor)\b/i.test(title);

  if (/\b(legal|hukum|compliance|contract|kontrak|corporate secretary)\b/i.test(`${dept} ${title}`)) {
    return {
      canAccess: true,
      persona: "legal",
      canViewAllDeals: true,
      canManageSettings: isLeaderLevel,
    };
  }

  if (/\b(finance|keuangan|accounting|akuntansi|billing|invoic|ap\/ar|ar|tax|treasury)\b/i.test(`${dept} ${title}`)) {
    return {
      canAccess: true,
      persona: "finance",
      canViewAllDeals: true,
      canManageSettings: isLeaderLevel,
    };
  }

  if (
    /\b(sales|business development|bizdev|bd|partnership|commercial|account executive|account manager|ae|key account|b2b|penjualan)\b/i.test(
      `${dept} ${title}`
    )
  ) {
    return {
      canAccess: true,
      persona: isLeaderLevel ? "leader" : "sales",
      canViewAllDeals: true,
      canManageSettings: isLeaderLevel,
    };
  }

  if (isLeaderLevel) {
    return { canAccess: true, persona: "leader", canViewAllDeals: true, canManageSettings: true };
  }

  return {
    canAccess: true,
    persona: "sales",
    canViewAllDeals: true,
    canManageSettings: false,
  };
}

function resolveSalesTeamBucket(user: any): "sales" | "legal" | "finance" | "other" {
  if (!user || user.is_bot || user.role === "assistant" || user.status === "deleted") return "other";
  const manualRole = String(user.sales_team_role || "").toLowerCase();
  if (manualRole === "legal") return "legal";
  if (manualRole === "finance") return "finance";
  if (manualRole === "sales" || manualRole === "atasan_sales") return "sales";
  const dept = String(user.department || user.division || "").toLowerCase();
  const title = String(user.job_title || "").toLowerCase();
  const combined = `${dept} ${title}`;
  if (/\b(legal|hukum|compliance|contract|kontrak|corporate secretary)\b/i.test(combined)) return "legal";
  if (/\b(finance|keuangan|accounting|akuntansi|billing|invoic|ap\/ar|tax|treasury)\b/i.test(combined)) return "finance";
  if (/\b(sales|business development|bizdev|bd|partnership|commercial|account executive|account manager|key account|b2b|penjualan)\b/i.test(combined)) return "sales";
  return "other";
}

export function canAccessSalesPipelineServer(user: any, db?: Record<string, any>): boolean {
  return classifyUserSalesRole(user, db).canAccess;
}

export function isManagerOrLeadUser(user: any, db?: Record<string, any>): boolean {
  if (!user || user.is_bot || user.role === "assistant" || user.status === "deleted") return false;
  const role = String(user.role || "").trim().toLowerCase();
  if (["super_admin", "workspace_admin", "department_manager", "project_manager", "manager"].includes(role)) {
    return true;
  }
  const level = String(user.org_level || "").trim().toLowerCase();
  if (["c level", "c-level", "clevel", "direktur", "director", "manager", "manajer", "lead", "leader", "supervisor"].includes(level)) {
    return true;
  }
  const title = String(user.job_title || "").trim();
  if (/\b(ceo|cto|cfo|coo|cmo|founder|direktur|director|vp|head|manager|manajer|lead|supervisor)\b/i.test(title)) {
    return true;
  }
  if (db && Array.isArray(db.org_units)) {
    const uid = String(user.user_id || "").trim();
    if (uid && db.org_units.some((u: any) => u && String(u.head_id || "").trim() === uid)) {
      return true;
    }
  }
  return false;
}

export function findLinkedDealForTask(db: Record<string, any>, task: any): any | null {
  if (!task || isTaskSalesTrashed(task) || !Array.isArray(db?.sales_deals)) return null;
  return (
    db.sales_deals.find((d: any) => {
      if (!d || isSalesDealTrashed(d)) return false;
      if (task.sales_deal_id && d.id === task.sales_deal_id) return true;
      if (
        Array.isArray(d.custom_documents) &&
        d.custom_documents.some(
          (cd: any) =>
            cd &&
            (cd.task_id === task.id ||
              (task.sales_custom_doc_id && cd.id === task.sales_custom_doc_id))
        )
      ) {
        return true;
      }
      const lt = d.linked_tasks;
      if (!lt || typeof lt !== "object") return false;
      return (
        lt.next_action_task_id === task.id ||
        lt.legal_nda_task_id === task.id ||
        lt.legal_pks_task_id === task.id ||
        lt.legal_task_id === task.id ||
        lt.finance_task_id === task.id ||
        lt.escalation_task_id === task.id
      );
    }) || null
  );
}

export function resolveDocTargetForTask(deal: any, task: any): string | null {
  if (!task) return null;
  const customDocId = String(task.sales_custom_doc_id || "").trim();
  if (customDocId) {
    return customDocId;
  }
  if (Array.isArray(deal?.custom_documents)) {
    const matchedCustom = deal.custom_documents.find((cd: any) => cd && cd.task_id === task.id);
    if (matchedCustom?.id) return String(matchedCustom.id);
  }
  const kind = String(task.sales_task_kind || "").trim().toLowerCase();
  if (kind === "legal_nda") return "nda";
  if (kind === "legal_pks") return "pks";
  if (kind === "finance") return "invoice";
  const lt = deal?.linked_tasks && typeof deal.linked_tasks === "object" ? deal.linked_tasks : {};
  if (lt.legal_nda_task_id === task.id) return "nda";
  if (lt.legal_pks_task_id === task.id) return "pks";
  if (lt.finance_task_id === task.id) return "invoice";
  if (lt.legal_task_id === task.id || kind === "legal") {
    return task.sales_doc_type === "pks" ? "pks" : "nda";
  }
  return null;
}

function getSalesDocObject(deal: any, target: string, createIfMissing = false): any {
  if (!deal) return null;
  const t = String(target || "").trim();
  if (t === "invoice") {
    if (createIfMissing && (!deal.invoice_tracker || typeof deal.invoice_tracker !== "object")) {
      deal.invoice_tracker = {};
    }
    return deal.invoice_tracker || null;
  }
  if (t === "nda" || t === "pks") {
    if (createIfMissing && (!deal.legal_tracker || typeof deal.legal_tracker !== "object")) {
      deal.legal_tracker = {};
    }
    if (createIfMissing && (!deal.legal_tracker[t] || typeof deal.legal_tracker[t] !== "object")) {
      deal.legal_tracker[t] = {};
    }
    return deal.legal_tracker?.[t] || null;
  }
  if (!Array.isArray(deal.custom_documents)) {
    if (createIfMissing) deal.custom_documents = [];
    else return null;
  }
  return deal.custom_documents.find((cd: any) => cd && cd.id === t) || null;
}

export function resolveSalesDocTargetMeta(
  deal: any,
  rawTarget: string,
  createIfMissing = false
): {
  target: string;
  isCustom: boolean;
  team: "legal" | "finance";
  label: string;
  teamLabel: string;
  canonicalKind: "legal_nda" | "legal_pks" | "finance" | "legal_custom" | "finance_custom";
  boardKind: "legal_nda" | "legal_pks" | "finance";
  docObj: any;
  customDoc: any | null;
} | null {
  if (!deal) return null;
  const raw = String(rawTarget || "").trim();
  const lower = raw.toLowerCase();
  if (lower === "nda") {
    return {
      target: "nda",
      isCustom: false,
      team: "legal",
      label: "NDA",
      teamLabel: "Tim Legal",
      canonicalKind: "legal_nda",
      boardKind: "legal_nda",
      docObj: getSalesDocObject(deal, "nda", createIfMissing),
      customDoc: null,
    };
  }
  if (lower === "pks") {
    return {
      target: "pks",
      isCustom: false,
      team: "legal",
      label: "PKS",
      teamLabel: "Tim Legal",
      canonicalKind: "legal_pks",
      boardKind: "legal_pks",
      docObj: getSalesDocObject(deal, "pks", createIfMissing),
      customDoc: null,
    };
  }
  if (lower === "invoice") {
    return {
      target: "invoice",
      isCustom: false,
      team: "finance",
      label: "Invoice",
      teamLabel: "Tim Finance",
      canonicalKind: "finance",
      boardKind: "finance",
      docObj: getSalesDocObject(deal, "invoice", createIfMissing),
      customDoc: null,
    };
  }
  const customDocs = Array.isArray(deal.custom_documents) ? deal.custom_documents : [];
  const customDoc = customDocs.find((cd: any) => cd && String(cd.id) === raw);
  if (!customDoc) return null;
  const team: "legal" | "finance" = customDoc.team === "finance" ? "finance" : "legal";
  return {
    target: String(customDoc.id),
    isCustom: true,
    team,
    label: String(customDoc.title || (team === "finance" ? "Dokumen Finance" : "Dokumen Legal")).trim(),
    teamLabel: team === "finance" ? "Tim Finance" : "Tim Legal",
    canonicalKind: team === "finance" ? "finance_custom" : "legal_custom",
    boardKind: team === "finance" ? "finance" : "legal_pks",
    docObj: customDoc,
    customDoc,
  };
}

function findLinkedTaskForSalesDoc(
  db: Record<string, any>,
  deal: any,
  target: string,
  includeArchived = false,
  ctx?: SalesLookupContext
): any | null {
  const meta = resolveSalesDocTargetMeta(deal, target, false);
  if (!meta) return null;
  const matchesArchive = (t: any) => (includeArchived ? true : !t.archived);

  if (ctx) {
    if (meta.isCustom) {
      const cTaskId = meta.customDoc?.task_id;
      if (cTaskId) {
        const byId = ctx.taskById.get(String(cTaskId));
        if (byId && matchesArchive(byId)) return byId;
      }
      const key = `${deal.id}:${meta.target}`;
      const matched = includeArchived
        ? ctx.taskByDealAndCustomDocAny.get(key)
        : ctx.taskByDealAndCustomDocActive.get(key);
      return matched || null;
    }

    const lt = deal?.linked_tasks && typeof deal.linked_tasks === "object" ? deal.linked_tasks : {};
    const idField = `${meta.canonicalKind}_task_id`;
    const primaryTaskId = lt[idField];
    if (primaryTaskId) {
      const byId = ctx.taskById.get(String(primaryTaskId));
      if (byId && matchesArchive(byId)) return byId;
    }
    const kindKey = `${deal.id}:${meta.canonicalKind}`;
    let found =
      (includeArchived ? ctx.taskByDealAndKindAny.get(kindKey) : ctx.taskByDealAndKindActive.get(kindKey)) ||
      null;

    if (!found && (meta.target === "nda" || meta.target === "pks") && lt.legal_task_id) {
      const legacyTask = ctx.taskById.get(String(lt.legal_task_id));
      if (legacyTask && matchesArchive(legacyTask)) {
        const matchesDoc =
          meta.target === "pks" ? legacyTask.sales_doc_type === "pks" : legacyTask.sales_doc_type !== "pks";
        if (matchesDoc) found = legacyTask;
      }
    }
    return found;
  }

  const allTasks = Array.isArray(db.tasks) ? db.tasks : [];

  if (meta.isCustom) {
    const cTaskId = meta.customDoc?.task_id;
    return (
      (cTaskId && allTasks.find((t: any) => t && t.id === cTaskId && matchesArchive(t) && !isTaskSalesTrashed(t))) ||
      allTasks.find(
        (t: any) =>
          t &&
          t.sales_deal_id === deal.id &&
          t.sales_custom_doc_id === meta.target &&
          matchesArchive(t) &&
          !isTaskSalesTrashed(t)
      ) ||
      null
    );
  }

  const lt = deal?.linked_tasks && typeof deal.linked_tasks === "object" ? deal.linked_tasks : {};
  const idField = `${meta.canonicalKind}_task_id`;
  const primaryTaskId = lt[idField];
  let found =
    (primaryTaskId && allTasks.find((t: any) => t && t.id === primaryTaskId && matchesArchive(t) && !isTaskSalesTrashed(t))) ||
    allTasks.find(
      (t: any) =>
        t &&
        t.sales_deal_id === deal.id &&
        t.sales_task_kind === meta.canonicalKind &&
        matchesArchive(t) &&
        !isTaskSalesTrashed(t)
    ) ||
    null;

  if (!found && (meta.target === "nda" || meta.target === "pks") && lt.legal_task_id) {
    const legacyTask = allTasks.find(
      (t: any) => t && t.id === lt.legal_task_id && matchesArchive(t) && !isTaskSalesTrashed(t)
    );
    if (legacyTask) {
      const matchesDoc =
        meta.target === "pks" ? legacyTask.sales_doc_type === "pks" : legacyTask.sales_doc_type !== "pks";
      if (matchesDoc) found = legacyTask;
    }
  }
  return found;
}

function normalizeDeadlineNegotiation(raw: any, fallbackDeadline = "") {
  if (!raw || typeof raw !== "object") {
    return {
      status: "none" as const,
      original_deadline: fallbackDeadline || "",
      proposed_deadline: "",
      reason: "",
      proposed_by: null as string | null,
      proposed_by_name: "",
      proposed_at: null as string | null,
      resolved_by: null as string | null,
      resolved_by_name: "",
      resolved_at: null as string | null,
      counter_note: "",
      history: [] as any[],
    };
  }
  const st = ["none", "proposed", "accepted", "rejected"].includes(String(raw.status || ""))
    ? (String(raw.status) as "none" | "proposed" | "accepted" | "rejected")
    : ("none" as const);
  return {
    status: st,
    original_deadline: String(raw.original_deadline || fallbackDeadline || ""),
    proposed_deadline: String(raw.proposed_deadline || ""),
    reason: String(raw.reason || ""),
    proposed_by: raw.proposed_by ? String(raw.proposed_by) : null,
    proposed_by_name: String(raw.proposed_by_name || ""),
    proposed_at: raw.proposed_at ? String(raw.proposed_at) : null,
    resolved_by: raw.resolved_by ? String(raw.resolved_by) : null,
    resolved_by_name: String(raw.resolved_by_name || ""),
    resolved_at: raw.resolved_at ? String(raw.resolved_at) : null,
    counter_note: String(raw.counter_note || ""),
    history: Array.isArray(raw.history) ? raw.history : [],
  };
}

export function getEligibleApprovalRolesForSalesDoc(
  user: any,
  deal: any,
  target: string,
  linkedTask?: any,
  db?: Record<string, any>
): { canDeptManager: boolean; canSalesPic: boolean } {
  if (!user?.user_id || user.is_bot || user.role === "assistant" || user.status === "deleted") {
    return { canDeptManager: false, canSalesPic: false };
  }
  const uid = String(user.user_id).trim();
  const role = String(user.role || "").trim().toLowerCase();
  const isWorkspaceAdmin = role === "super_admin" || role === "workspace_admin";
  const bucket = resolveSalesTeamBucket(user);
  const deptLower = String(user.department || user.division || "").trim().toLowerCase();
  const isMgr = isManagerOrLeadUser(user, db);

  const meta = resolveSalesDocTargetMeta(deal, target, false);
  const requiredDept = meta ? meta.team : target === "invoice" ? "finance" : "legal";
  const isUnitHeadOfRequired =
    Boolean(db && Array.isArray(db.org_units)) &&
    db!.org_units.some(
      (ou: any) =>
        ou &&
        String(ou.head_id || "").trim() === uid &&
        String(ou.division || ou.name || "").trim().toLowerCase().includes(requiredDept)
    );

  const inRequiredDept = bucket === requiredDept || deptLower.includes(requiredDept) || isUnitHeadOfRequired;
  const canDeptManager = isWorkspaceAdmin || (inRequiredDept && (isMgr || isUnitHeadOfRequired));

  const reqIds = Array.isArray(linkedTask?.requestor_ids) ? linkedTask.requestor_ids.map(String) : [];
  const isRequestor =
    uid === String(deal?.sales_owner_id || "") ||
    uid === String(deal?.created_by || "") ||
    uid === String(linkedTask?.requestor_id || "") ||
    reqIds.includes(uid);
  const canSalesPic = isWorkspaceAdmin || isRequestor || bucket === "sales";

  return { canDeptManager, canSalesPic };
}

export function evaluateSalesDocApproval(
  deal: any,
  target: string,
  linkedTask?: any,
  db?: Record<string, any>,
  ctx?: SalesLookupContext
) {
  const users = Array.isArray(db?.users) ? db!.users : [];
  const findUser = (uid?: string | null) =>
    uid
      ? ctx
        ? ctx.userById.get(String(uid)) || null
        : (db ? resolveUserFromDb(db, uid) : null)
      : null;
  const meta = resolveSalesDocTargetMeta(deal, target, false);
  const docObj = meta?.docObj || getSalesDocObject(deal, target, false) || {};
  const isFinanceTarget = meta ? meta.team === "finance" : target === "invoice";
  const slot1Label = isFinanceTarget ? "Manager Finance" : "Manager Legal";
  const slot2Label = "PIC Sales";

  const storedSlots = docObj.approval_slots && typeof docObj.approval_slots === "object"
    ? docObj.approval_slots
    : linkedTask?.approvals?.sales_slots && typeof linkedTask.approvals.sales_slots === "object"
    ? linkedTask.approvals.sales_slots
    : null;

  let slot1By = storedSlots?.dept_manager?.user_id ? String(storedSlots.dept_manager.user_id) : "";
  let slot1ByName = storedSlots?.dept_manager?.user_name ? String(storedSlots.dept_manager.user_name) : "";
  let slot1At = storedSlots?.dept_manager?.approved_at || null;

  let slot2By = storedSlots?.sales_pic?.user_id ? String(storedSlots.sales_pic.user_id) : "";
  let slot2ByName = storedSlots?.sales_pic?.user_name ? String(storedSlots.sales_pic.user_name) : "";
  let slot2At = storedSlots?.sales_pic?.approved_at || null;

  const taskApprovedIds: string[] = Array.from(
    new Set(
      [
        ...(Array.isArray(linkedTask?.approvals?.approved_by) ? linkedTask.approvals.approved_by : []),
        ...(Array.isArray(linkedTask?.approval?.approved_by) ? linkedTask.approval.approved_by : []),
      ]
        .map((x: any) => String(x || "").trim())
        .filter(Boolean)
    )
  );

  // Backfill slots from legacy task.approvals.approved_by if approval_slots not yet stored
  if (!storedSlots && taskApprovedIds.length > 0) {
    for (const uid of taskApprovedIds) {
      const u = findUser(uid);
      if (!u) continue;
      const elig = getEligibleApprovalRolesForSalesDoc(u, deal, target, linkedTask, db);
      if (!slot1By && elig.canDeptManager) {
        slot1By = uid;
        slot1ByName = u.name || slot1Label;
        slot1At = docObj.review_approved_at || linkedTask?.completed_at || linkedTask?.updated_at || null;
      } else if (!slot2By && elig.canSalesPic && uid !== slot1By) {
        slot2By = uid;
        slot2ByName = u.name || slot2Label;
        slot2At = docObj.review_approved_at || linkedTask?.completed_at || linkedTask?.updated_at || null;
      }
    }
  }

  if (slot1By && !slot1ByName) {
    slot1ByName = findUser(slot1By)?.name || slot1Label;
  }
  if (slot2By && !slot2ByName) {
    slot2ByName = findUser(slot2By)?.name || slot2Label;
  }

  const slot1Approved = Boolean(slot1By);
  const slot2Approved = Boolean(slot2By);
  const approvedBy = Array.from(
    new Set([slot1By, slot2By, ...taskApprovedIds].filter(Boolean))
  );

  const count = (slot1Approved ? 1 : 0) + (slot2Approved ? 1 : 0);
  const isFullyApproved = Boolean(slot1Approved && slot2Approved && approvedBy.length >= 2);

  return {
    target,
    needed: 2,
    slot1_key: "dept_manager" as const,
    slot1_label: slot1Label,
    slot1_approved: slot1Approved,
    slot1_by: slot1By || null,
    slot1_by_name: slot1ByName || null,
    slot1_at: slot1At,
    slot2_key: "sales_pic" as const,
    slot2_label: slot2Label,
    slot2_approved: slot2Approved,
    slot2_by: slot2By || null,
    slot2_by_name: slot2ByName || null,
    slot2_at: slot2At,
    approved_by: approvedBy,
    count,
    status: isFullyApproved ? "approved" : count === 1 ? "partial" : (linkedTask?.approvals?.status === "revised" ? "revised" : "pending"),
    is_fully_approved: isFullyApproved,
    can_send_to_client: isFullyApproved,
  };
}

export function recordSalesDocApproval(
  deps: {
    db: Record<string, any>;
    sanitizeUser?: (u: any) => any;
    broadcast?: (payload: any) => void;
    createNotification?: (payload: any) => any;
    slimEmbeddedTaskSnapshot?: (t: any, msgContext?: any) => any;
  },
  deal: any,
  target: string,
  linkedTask: any | null,
  actorUser: any,
  optionalNote = ""
): {
  ok: boolean;
  statusCode?: number;
  error?: string;
  approval: any;
  task: any | null;
  taskMovedToDone: boolean;
  taskMovedToSigning: boolean;
  commentObj: any | null;
  feedbackEntry: any | null;
  notifiedIds: string[];
} {
  const { db, sanitizeUser, broadcast, createNotification, slimEmbeddedTaskSnapshot } = deps;
  const nowIso = new Date().toISOString();
  const today = todayIso();
  const actorId = String(actorUser?.user_id || "").trim();
  const actorName = actorUser?.name || "Tim";
  const actorAvatar = actorUser?.avatar || actorUser?.picture || "";
  const meta = resolveSalesDocTargetMeta(deal, target, true);
  if (!meta || !meta.docObj) {
    return {
      ok: false,
      statusCode: 404,
      error: "Dokumen tidak ditemukan pada deal ini.",
      approval: null,
      task: linkedTask,
      taskMovedToDone: false,
      taskMovedToSigning: false,
      commentObj: null,
      feedbackEntry: null,
      notifiedIds: [],
    };
  }
  const docLabel = meta.label;
  const isLegalDoc = meta.team === "legal";
  const canonicalKind = meta.canonicalKind;
  const boardKind = meta.boardKind;
  const companyName = deal?.company_name || "Klien";

  const docObj = meta.docObj;
  const currentEval = evaluateSalesDocApproval(deal, meta.target, linkedTask, db);
  const elig = getEligibleApprovalRolesForSalesDoc(actorUser, deal, meta.target, linkedTask, db);

  if (!elig.canDeptManager && !elig.canSalesPic) {
    const reqRoleMsg =
      meta.team === "finance"
        ? `Approval ${docLabel} hanya dapat diberikan oleh Manager Tim Finance atau PIC Sales (Requestor).`
        : `Approval ${docLabel} hanya dapat diberikan oleh Manager Tim Legal atau PIC Sales (Requestor).`;
    return {
      ok: false,
      statusCode: 403,
      error: reqRoleMsg,
      approval: currentEval,
      task: linkedTask,
      taskMovedToDone: false,
      taskMovedToSigning: false,
      commentObj: null,
      feedbackEntry: null,
      notifiedIds: [],
    };
  }

  // Already approved by this user?
  if (currentEval.slot1_by === actorId || currentEval.slot2_by === actorId) {
    const missingLabel = !currentEval.slot1_approved
      ? currentEval.slot1_label
      : !currentEval.slot2_approved
      ? currentEval.slot2_label
      : "";
    return {
      ok: false,
      statusCode: 409,
      error: missingLabel
        ? `Anda sudah menyetujui ${docLabel} ini. Masih menunggu approval dari ${missingLabel}.`
        : `Dokumen ${docLabel} sudah mendapatkan approval lengkap (2/2).`,
      approval: currentEval,
      task: linkedTask,
      taskMovedToDone: false,
      taskMovedToSigning: false,
      commentObj: null,
      feedbackEntry: null,
      notifiedIds: [],
    };
  }

  // Choose which slot this actor fills
  const actorBucket = resolveSalesTeamBucket(actorUser);
  let targetSlot: "dept_manager" | "sales_pic" | null = null;
  if (elig.canDeptManager && !elig.canSalesPic && !currentEval.slot1_approved) {
    targetSlot = "dept_manager";
  } else if (elig.canSalesPic && !elig.canDeptManager && !currentEval.slot2_approved) {
    targetSlot = "sales_pic";
  } else if (elig.canDeptManager && elig.canSalesPic) {
    // Dual-eligible (e.g. Super Admin or dual manager/requestor): prefer department slot if user belongs to Legal/Finance, else open slot
    const preferDept =
      (meta.team === "finance" && actorBucket === "finance") ||
      (meta.team === "legal" && actorBucket === "legal");
    if (preferDept) {
      targetSlot = !currentEval.slot1_approved ? "dept_manager" : !currentEval.slot2_approved ? "sales_pic" : null;
    } else {
      targetSlot = !currentEval.slot2_approved ? "sales_pic" : !currentEval.slot1_approved ? "dept_manager" : null;
    }
  }

  if (!targetSlot) {
    const missingLabel = !currentEval.slot1_approved
      ? currentEval.slot1_label
      : !currentEval.slot2_approved
      ? currentEval.slot2_label
      : "";
    return {
      ok: false,
      statusCode: 409,
      error: missingLabel
        ? `Slot peran Anda sudah terisi. Menunggu approval dari ${missingLabel} untuk melengkapi (2/2).`
        : `Dokumen ${docLabel} sudah mendapatkan approval lengkap (2/2).`,
      approval: currentEval,
      task: linkedTask,
      taskMovedToDone: false,
      taskMovedToSigning: false,
      commentObj: null,
      feedbackEntry: null,
      notifiedIds: [],
    };
  }

  const nextSlots: any = {
    dept_manager: currentEval.slot1_approved
      ? {
          user_id: currentEval.slot1_by,
          user_name: currentEval.slot1_by_name,
          approved_at: currentEval.slot1_at,
        }
      : null,
    sales_pic: currentEval.slot2_approved
      ? {
          user_id: currentEval.slot2_by,
          user_name: currentEval.slot2_by_name,
          approved_at: currentEval.slot2_at,
        }
      : null,
  };
  nextSlots[targetSlot] = {
    user_id: actorId,
    user_name: actorName,
    approved_at: nowIso,
  };

  docObj.approval_slots = nextSlots;
  const approvedIds = Array.from(
    new Set(
      [nextSlots.dept_manager?.user_id, nextSlots.sales_pic?.user_id]
        .filter(Boolean)
        .map(String)
    )
  );
  const nextEval = evaluateSalesDocApproval(deal, meta.target, linkedTask, db);
  const reachedFullApproval = nextEval.is_fully_approved;
  const slotRoleLabel = targetSlot === "dept_manager" ? nextEval.slot1_label : nextEval.slot2_label;

  const taskKey = linkedTask ? linkedTask.key || linkedTask.number_str || "Task" : null;
  let commentObj: any = null;
  let taskMovedToDone = false;
  let taskMovedToSigning = false;

  if (linkedTask) {
    const targetBoard =
      (Array.isArray(db.boards) ? db.boards : []).find((b: any) => b && b.id === linkedTask.board_id) || null;
    const syncedApprovals = {
      needed: 2,
      approved_by: approvedIds,
      status: reachedFullApproval ? "approved" : "partial",
      sales_slots: nextSlots,
      revised_by: null,
      revision_note: "",
    };
    linkedTask.approvals = syncedApprovals;
    linkedTask.approval = syncedApprovals;
    const prevLinkedTaskStatus = linkedTask.status;

    if (reachedFullApproval) {
      if (isLegalDoc) {
        // Legal docs (NDA, PKS, Custom Legal): 2/2 Approval moves task to Signing, NOT Done.
        // Legal team moves Signing -> Done in Menu Tugas once signature is completed.
        const signingKey = resolveBoardStatusKey(db, targetBoard, "signing");
        if (linkedTask.status !== "done") {
          linkedTask.status = signingKey;
          linkedTask.progress = 85;
          linkedTask.completed_at = null;
          linkedTask.completed_by = null;
          linkedTask.sales_review_approved = true;
          linkedTask.deadline_compliance =
            linkedTask.deadline && new Date() > new Date(linkedTask.deadline) ? "Overdue" : "In Progress";
          taskMovedToSigning = true;
        } else {
          linkedTask.sales_review_approved = true;
        }
      } else {
        const doneKey = resolveBoardStatusKey(db, targetBoard, "done");
        const wasAlreadyDone = linkedTask.status === doneKey || linkedTask.status === "done";
        linkedTask.status = doneKey;
        linkedTask.progress = 100;
        linkedTask.completed_at = linkedTask.completed_at || nowIso;
        linkedTask.completed_by = linkedTask.completed_by || actorId;
        linkedTask.sales_review_approved = true;
        linkedTask.deadline_compliance = linkedTask.deadline
          ? new Date(linkedTask.completed_at) > new Date(linkedTask.deadline)
            ? "Overdue"
            : "On time"
          : "On time";
        if (Array.isArray(linkedTask.checkpoints) && linkedTask.checkpoints.length > 0) {
          linkedTask.checkpoints = linkedTask.checkpoints.map((cp: any) =>
            cp && !cp.done ? { ...cp, done: true, done_at: cp.done_at || nowIso, done_by: actorId } : cp
          );
        }
        taskMovedToDone = !wasAlreadyDone || linkedTask.status === doneKey;
      }
    } else {
      const reviewKey = resolveBoardStatusKey(db, targetBoard, "in_review");
      if (linkedTask.status !== "done" && linkedTask.status !== "signing") {
        linkedTask.status = reviewKey;
        linkedTask.progress = Math.max(Number(linkedTask.progress) || 0, 50);
        linkedTask.sales_review_approved = false;
      }
    }

    if (!Array.isArray(linkedTask.comments)) linkedTask.comments = [];
    const remainingLabel = !nextEval.slot1_approved ? nextEval.slot1_label : !nextEval.slot2_approved ? nextEval.slot2_label : "";
    const commentBody = reachedFullApproval
      ? isLegalDoc
        ? `[Approved 2/2 ${docLabel} · ${companyName}]\n${actorName} (${slotRoleLabel}) menyetujui ${docLabel}. Seluruh approval lengkap — status otomatis masuk Signing & dokumen siap dikirim untuk tanda tangan. Pindahkan ke Done di Menu Tugas setelah tanda tangan selesai.${optionalNote ? `\n${optionalNote}` : ""}`
        : `[Approved 2/2 ${docLabel} · ${companyName}]\n${actorName} (${slotRoleLabel}) menyetujui ${docLabel}. Seluruh approval lengkap — dokumen siap dikirim ke klien & card tugas selesai (Done).${optionalNote ? `\n${optionalNote}` : ""}`
      : `[Approved 1/2 ${docLabel} · ${companyName}]\n${actorName} (${slotRoleLabel}) menyetujui ${docLabel}. Menunggu approval dari ${remainingLabel}.${optionalNote ? `\n${optionalNote}` : ""}`;
    commentObj = {
      id: `cmt_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      user_id: actorId,
      author_id: actorId,
      text: commentBody,
      mention_ids: [],
      source: "sales_review_approve",
      sales_deal_id: deal.id,
      sales_feedback_target: meta.target,
      sales_feedback_mode: "approve",
      created_at: nowIso,
    };
    linkedTask.comments.push(commentObj);
    linkedTask.updated_at = nowIso;

    if (!deal.linked_tasks || typeof deal.linked_tasks !== "object") deal.linked_tasks = {};
    const statusLabelNow = getBoardStatusLabel(db, targetBoard, linkedTask.status);
    const boardNameNow = targetBoard?.name || targetBoard?.department || linkedTask.department || "Board";
    const taskIsDoneNow = linkedTask.status === "done";
    if (!meta.isCustom) {
      deal.linked_tasks[`${canonicalKind}_task_id`] = linkedTask.id;
      deal.linked_tasks[`${canonicalKind}_task_key`] = taskKey;
      deal.linked_tasks[`${canonicalKind}_task_status`] = linkedTask.status;
      deal.linked_tasks[`${canonicalKind}_task_status_label`] = statusLabelNow;
      deal.linked_tasks[`${canonicalKind}_task_board_id`] = linkedTask.board_id || null;
      deal.linked_tasks[`${canonicalKind}_task_board_name`] = boardNameNow;
      deal.linked_tasks[`${canonicalKind}_task_done`] = taskIsDoneNow;
      if (canonicalKind === "legal_nda" || canonicalKind === "legal_pks") {
        deal.linked_tasks.legal_task_status = linkedTask.status;
        deal.linked_tasks.legal_task_done = taskIsDoneNow;
      }
    } else {
      docObj.task_id = linkedTask.id;
      docObj.task_key = taskKey;
      docObj.task_status = linkedTask.status;
      docObj.task_status_label = statusLabelNow;
      docObj.task_done = taskIsDoneNow;
    }
    if (!deal.linked_tasks.board_statuses || typeof deal.linked_tasks.board_statuses !== "object") {
      deal.linked_tasks.board_statuses = {};
    }
    deal.linked_tasks.board_statuses[linkedTask.id] = {
      task_id: linkedTask.id,
      key: taskKey,
      title: linkedTask.title || "",
      status: linkedTask.status,
      status_label: statusLabelNow,
      board_id: linkedTask.board_id || null,
      board_name: boardNameNow,
      department: targetBoard?.department || linkedTask.department || "",
      is_done: taskIsDoneNow,
      updated_at: nowIso,
    };

    const taskActText = reachedFullApproval
      ? isLegalDoc
        ? `memberikan approval 2/2 (${slotRoleLabel}) untuk ${docLabel} — status tugas otomatis masuk Signing`
        : `memberikan approval 2/2 (${slotRoleLabel}) untuk ${docLabel} — status tugas otomatis Done`
      : `memberikan approval 1/2 (${slotRoleLabel}) untuk ${docLabel}`;
    const taskAct = {
      id: `act_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      type: reachedFullApproval ? "status" : "approval",
      user_id: actorId,
      actor_id: actorId,
      task_id: linkedTask.id,
      task_key: taskKey || "",
      task_title: linkedTask.title || "",
      action: taskActText,
      text: taskActText,
      created_at: nowIso,
    };
    if (!Array.isArray(linkedTask.activity)) linkedTask.activity = [];
    linkedTask.activity.unshift(taskAct);
    if (!Array.isArray(db.activity)) db.activity = [];
    db.activity.unshift(taskAct);
    if (Array.isArray(db.audit_logs)) {
      db.audit_logs.unshift({
        id: `log_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
        actor_id: actorId,
        actor_name: actorName,
        action: `${taskActText} (${companyName} · ${taskKey})`,
        created_at: nowIso,
      });
    }

    // Sync any chat approval_card messages linked to this task
    if (Array.isArray(db.messages)) {
      db.messages.forEach((m: any) => {
        if (m && m.task_id === linkedTask.id && m.type === "approval_card") {
          m.task = slimEmbeddedTaskSnapshot ? slimEmbeddedTaskSnapshot(linkedTask, m) : { ...linkedTask };
          m.approvals = { ...syncedApprovals };
          broadcast?.({ type: "message:update", data: m });
        }
      });
    }

    broadcast?.({ type: "tasks:changed", task: linkedTask });
    if (reachedFullApproval || linkedTask.status !== prevLinkedTaskStatus) {
      broadcast?.({ type: "boards:changed" });
    }
  }

  docObj.review_approved = reachedFullApproval;
  if (reachedFullApproval) {
    docObj.review_approved_at = nowIso;
    docObj.review_approved_by = actorId;
    docObj.review_approved_by_name = actorName;
    if (isLegalDoc) {
      const nextLegalStatus = linkedTask?.status === "done" ? "signed" : "signing";
      docObj.status = nextLegalStatus;
      docObj.started_at = docObj.started_at || today;
      if (meta.target === "nda") deal.nda_status = nextLegalStatus;
      else if (meta.target === "pks") deal.pks_status = nextLegalStatus;
    }
  }
  docObj.updated_at = today;

  const remainingAfter = !nextEval.slot1_approved
    ? nextEval.slot1_label
    : !nextEval.slot2_approved
    ? nextEval.slot2_label
    : "";
  const fbText = optionalNote
    ? `[Approved ${nextEval.count}/2 · ${slotRoleLabel}] ${optionalNote}`
    : reachedFullApproval
    ? isLegalDoc
      ? `Approval lengkap 2/2 (${slotRoleLabel}). Masuk tahap Signing & siap dikirim ke klien — pindahkan ke Done di Menu Tugas setelah TTD selesai.`
      : `Approval lengkap 2/2 (${slotRoleLabel}). Tombol Kirim ke Klien aktif.`
    : `Approved 1/2 (${slotRoleLabel}). Menunggu approval ${remainingAfter}.`;

  const feedbackEntry = {
    id: `sfb_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
    target: meta.target,
    mode: "approve",
    text: fbText,
    author_id: actorId,
    author_name: actorName,
    author_role_label: slotRoleLabel,
    author_avatar: actorAvatar,
    created_at: nowIso,
    task_id: linkedTask?.id || null,
    task_key: taskKey,
    comment_id: commentObj?.id || null,
  };
  if (!Array.isArray(docObj.feedback_log)) docObj.feedback_log = [];
  docObj.feedback_log.push(feedbackEntry);
  if (optionalNote) {
    docObj.notes = optionalNote;
    if (meta.target === "nda") deal.nda_note = optionalNote;
    else if (meta.target === "pks") deal.pks_note = optionalNote;
    else if (meta.target === "invoice") deal.invoice_note = optionalNote;
  }

  if (!Array.isArray(deal.activity_logs)) deal.activity_logs = [];
  deal.activity_logs.unshift({
    id: `act_sap_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
    type: "review_approve",
    text: reachedFullApproval
      ? isLegalDoc
        ? `${actorName} (${slotRoleLabel}) melengkapi approval 2/2 ${docLabel}${taskKey ? ` (${taskKey} → Signing)` : ""}. Dokumen siap dikirim & ditandatangani klien.`
        : `${actorName} (${slotRoleLabel}) melengkapi approval 2/2 ${docLabel}${taskKey ? ` (${taskKey} → Done)` : ""}. Dokumen siap dikirim ke klien.`
      : `${actorName} (${slotRoleLabel}) menyetujui ${docLabel} (1/2). Menunggu approval ${remainingAfter}.`,
    task_id: linkedTask?.id || undefined,
    task_key: taskKey || undefined,
    actor_id: actorId,
    actor_name: actorName,
    created_at: nowIso,
  });
  deal.last_contact_at = today;
  deal.last_followup_at = nowIso;
  deal.updated_at = nowIso;

  // Notify relevant Sales + Legal/Finance members
  const recipientSet = new Set<string>();
  if (deal.sales_owner_id) recipientSet.add(String(deal.sales_owner_id));
  if (linkedTask) {
    if (linkedTask.assignee_id) recipientSet.add(String(linkedTask.assignee_id));
    if (Array.isArray(linkedTask.assignee_ids)) {
      linkedTask.assignee_ids.forEach((uid: any) => uid && recipientSet.add(String(uid)));
    }
    if (Array.isArray(linkedTask.requestor_ids)) {
      linkedTask.requestor_ids.forEach((uid: any) => uid && recipientSet.add(String(uid)));
    }
  }
  if (docObj.pic_user_id) recipientSet.add(String(docObj.pic_user_id));
  if (docObj.pic_finance_id) recipientSet.add(String(docObj.pic_finance_id));
  for (const uid of getActiveDepartmentMemberIds(db, boardKind)) {
    if (uid) recipientSet.add(String(uid));
  }
  recipientSet.delete(actorId);

  const notifTitle = reachedFullApproval
    ? isLegalDoc
      ? `${docLabel} Approved (2/2 · Signing) — ${companyName}`
      : `${docLabel} Approved (2/2) — ${companyName}`
    : `${docLabel} Approved 1/2 (${slotRoleLabel}) — ${companyName}`;
  const notifBody = reachedFullApproval
    ? isLegalDoc
      ? `${actorName} (${slotRoleLabel}) melengkapi approval 2/2 ${docLabel} ${companyName}. Status masuk Signing — pindahkan ke Done di Menu Tugas setelah TTD selesai.`
      : `${actorName} (${slotRoleLabel}) melengkapi approval 2/2 ${docLabel} ${companyName}. Dokumen siap dikirim ke klien.`
    : `${actorName} (${slotRoleLabel}) menyetujui ${docLabel} ${companyName}. Menunggu approval ${remainingAfter}.`;
  const notifiedIds = Array.from(recipientSet).filter(Boolean);
  if (typeof createNotification === "function") {
    for (const uid of notifiedIds) {
      const recUser = (Array.isArray(db.users) ? db.users : []).find((u: any) => u && u.user_id === uid);
      const perUserLink = canAccessSalesPipelineServer(recUser)
        ? buildDealSalesLink(deal)
        : linkedTask
        ? `/tasks?task=${linkedTask.id}`
        : "/tasks";
      createNotification({
        user_id: uid,
        title: notifTitle,
        body: notifBody,
        type: "sales_review_approve",
        category: canAccessSalesPipelineServer(recUser) ? "sales" : "tasks",
        actor_id: actorId,
        task_id: linkedTask?.id || undefined,
        deal_id: deal.id,
        company_name: companyName,
        link: perUserLink,
        sender: sanitizeUser ? sanitizeUser(actorUser) : undefined,
      });
    }
  }

  broadcast?.({ type: "sales:changed", deal_id: deal.id });
  return {
    ok: true,
    approval: nextEval,
    task: linkedTask,
    taskMovedToDone,
    taskMovedToSigning,
    commentObj,
    feedbackEntry,
    notifiedIds,
  };
}

export function recordSalesDocRevisionOrReset(
  db: Record<string, any>,
  deal: any,
  target: string,
  linkedTask: any | null,
  actorUser: any,
  note = "",
  broadcast?: (payload: any) => void
) {
  const nowIso = new Date().toISOString();
  const today = todayIso();
  const meta = resolveSalesDocTargetMeta(deal, target, true);
  const docObj = meta?.docObj || getSalesDocObject(deal, target, true);
  if (!docObj) return;
  docObj.approval_slots = { dept_manager: null, sales_pic: null };
  docObj.review_approved = false;
  docObj.updated_at = today;

  const cleanNote = String(note || "").trim();
  const docLabel = meta?.label || (target === "nda" ? "NDA" : target === "pks" ? "PKS" : "Invoice");
  const taskKey = linkedTask ? linkedTask.key || linkedTask.number_str || "Task" : null;
  if (cleanNote) {
    if (!Array.isArray(docObj.feedback_log)) docObj.feedback_log = [];
    docObj.feedback_log.push({
      id: `sfb_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      target: meta?.target || target,
      mode: "revision",
      text: cleanNote,
      author_id: actorUser?.user_id || "",
      author_name: actorUser?.name || "Tim",
      author_avatar: actorUser?.avatar || actorUser?.picture || "",
      created_at: nowIso,
      task_id: linkedTask?.id || null,
      task_key: taskKey,
    });
    docObj.notes = cleanNote;
    if (target === "nda") deal.nda_note = cleanNote;
    else if (target === "pks") deal.pks_note = cleanNote;
    else if (target === "invoice") deal.invoice_note = cleanNote;
  }

  if (!Array.isArray(deal.activity_logs)) deal.activity_logs = [];
  deal.activity_logs.unshift({
    id: `act_srev_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
    type: "review_feedback",
    text: `${actorUser?.name || "Tim"} meminta revisi ${docLabel}${taskKey ? ` (${taskKey})` : ""}${cleanNote ? `: "${cleanNote.slice(0, 120)}"` : ""}`,
    task_id: linkedTask?.id || undefined,
    task_key: taskKey || undefined,
    actor_id: actorUser?.user_id || undefined,
    actor_name: actorUser?.name || "Tim",
    created_at: nowIso,
  });
  deal.updated_at = nowIso;
  broadcast?.({ type: "sales:changed", deal_id: deal.id });
}

export function syncSalesDealOnTaskComment(
  db: Record<string, any>,
  task: any,
  actorUser: any,
  commentObj: any,
  broadcast?: (payload: any) => void
) {
  const linkedDeal = findLinkedDealForTask(db, task);
  if (!linkedDeal || !commentObj) return null;
  const target = resolveDocTargetForTask(linkedDeal, task);
  if (!target) return null;

  const cleanText = String(commentObj.text || "").trim();
  const cAttachments = Array.isArray(commentObj.attachments) ? commentObj.attachments : [];
  if (!cleanText && cAttachments.length === 0) return linkedDeal;

  const docObj = getSalesDocObject(linkedDeal, target, true);
  if (!Array.isArray(docObj.feedback_log)) docObj.feedback_log = [];
  const alreadyExists = docObj.feedback_log.some(
    (entry: any) => entry && entry.comment_id && entry.comment_id === commentObj.id
  );
  if (!alreadyExists) {
    const taskKey = task.key || task.number_str || "Task";
    const nowIso = commentObj.created_at || new Date().toISOString();
    docObj.feedback_log.push({
      id: `sfb_t_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      target,
      mode: commentObj.kind === "issue" ? "revision" : "comment",
      text: cleanText || `Melampirkan ${cAttachments.length} file di komentar tugas`,
      attachments: cAttachments,
      author_id: actorUser?.user_id || commentObj.user_id || commentObj.author_id || "",
      author_name: actorUser?.name || "Anggota Tim",
      author_avatar: actorUser?.avatar || actorUser?.picture || "",
      created_at: nowIso,
      task_id: task.id,
      task_key: taskKey,
      comment_id: commentObj.id,
      source: "task_comment",
    });
    linkedDeal.updated_at = nowIso;
    broadcast?.({ type: "sales:changed", deal_id: linkedDeal.id });
  }
  return linkedDeal;
}

export function syncSalesDealOnChatApprovalReply(
  db: Record<string, any>,
  task: any,
  actorUser: any,
  msg: any,
  opts?: { conversationName?: string },
  broadcast?: (payload: any) => void
) {
  if (!task || isTaskSalesTrashed(task) || !msg) return null;
  const linkedDeal = findLinkedDealForTask(db, task);
  if (!linkedDeal || isSalesDealTrashed(linkedDeal)) return null;
  const target = resolveDocTargetForTask(linkedDeal, task);
  if (!target) return null;

  const rawText = String(msg.text || "").trim();
  const msgAttachments = Array.isArray(msg.attachments) ? msg.attachments.filter(Boolean) : [];
  if (!rawText && msgAttachments.length === 0) return linkedDeal;

  const docObj = getSalesDocObject(linkedDeal, target, true);
  if (!Array.isArray(docObj.feedback_log)) docObj.feedback_log = [];
  if (docObj.feedback_log.some((entry: any) => entry && entry.chat_message_id && entry.chat_message_id === msg.id)) {
    return linkedDeal;
  }

  const revMatch = rawText.match(/^\s*revisi\s+(?:tsk|t)-\d+\b[^:\n]*:\s*([\s\S]*)$/i);
  const isRevision = Boolean(revMatch);
  const afterColon = revMatch ? String(revMatch[1] || "").trim() : rawText;
  const cleanText = isRevision
    ? afterColon || (msgAttachments.length > 0 ? `Melampirkan ${msgAttachments.length} file revisi dari chat approval` : "Meminta revisi dokumen")
    : rawText || `Melampirkan ${msgAttachments.length} file dari chat approval`;

  const nowIso = msg.created_at || new Date().toISOString();
  const taskKey = task.key || task.number_str || "Task";
  const metaChat = resolveSalesDocTargetMeta(linkedDeal, target, false);
  const docLabel = metaChat?.label || (target === "nda" ? "NDA" : target === "pks" ? "PKS" : "Invoice");
  const actorId = actorUser?.user_id || msg.sender_id || "";
  const actorName = actorUser?.name || "Anggota Tim";
  const actorAvatar = actorUser?.avatar || actorUser?.picture || "";
  const actorBucket = actorUser ? resolveSalesTeamBucket(actorUser) : "other";
  const authorRoleLabel =
    actorBucket === "legal"
      ? isManagerOrLeadUser(actorUser, db)
        ? "Manager Legal"
        : "Tim Legal"
      : actorBucket === "finance"
      ? isManagerOrLeadUser(actorUser, db)
        ? "Manager Finance"
        : "Tim Finance"
      : actorId && actorId === linkedDeal.sales_owner_id
      ? "PIC Sales"
      : actorBucket === "sales"
      ? "Tim Sales"
      : actorUser?.department || actorUser?.job_title || "";

  if (!Array.isArray(task.comments)) task.comments = [];
  let commentObj = task.comments.find((c: any) => c && c.chat_message_id && c.chat_message_id === msg.id);
  if (!commentObj) {
    commentObj = {
      id: `cmt_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      task_id: task.id,
      user_id: actorId,
      author_id: actorId,
      kind: isRevision ? "issue" : "comment",
      text: cleanText,
      attachments: msgAttachments,
      created_at: nowIso,
      source: "chat_approval_reply",
      chat_message_id: msg.id,
      conversation_id: msg.conversation_id || "",
    };
    task.comments.push(commentObj);
  }

  docObj.feedback_log.push({
    id: `sfb_chat_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
    target,
    mode: isRevision ? "revision" : "comment",
    text: cleanText,
    attachments: msgAttachments,
    author_id: actorId,
    author_name: actorName,
    author_role_label: authorRoleLabel,
    author_avatar: actorAvatar,
    created_at: nowIso,
    task_id: task.id,
    task_key: taskKey,
    comment_id: commentObj.id,
    chat_message_id: msg.id,
    conversation_id: msg.conversation_id || "",
    conversation_name: opts?.conversationName || "",
    source: "chat_approval_reply",
  });

  if (isRevision && cleanText) {
    docObj.notes = cleanText;
    docObj.updated_at = todayIso();
    if (target === "nda") linkedDeal.nda_note = cleanText;
    else if (target === "pks") linkedDeal.pks_note = cleanText;
    else linkedDeal.invoice_note = cleanText;
    if (task.approvals && typeof task.approvals === "object") {
      task.approvals.revision_note = cleanText;
    }
    if (task.approval && typeof task.approval === "object") {
      task.approval.revision_note = cleanText;
    }
  }

  if (!Array.isArray(linkedDeal.activity_logs)) linkedDeal.activity_logs = [];
  linkedDeal.activity_logs.unshift({
    id: `act_schat_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
    type: isRevision ? "review_feedback" : "comment",
    text: isRevision
      ? `${actorName} mengirim catatan revisi ${docLabel} dari chat (${taskKey}): "${cleanText.slice(0, 120)}"`
      : `${actorName} membalas card approval ${docLabel} di chat (${taskKey}): "${cleanText.slice(0, 120)}"`,
    task_id: task.id,
    task_key: taskKey,
    actor_id: actorId || undefined,
    actor_name: actorName,
    created_at: nowIso,
  });

  linkedDeal.updated_at = nowIso;
  task.updated_at = nowIso;

  broadcast?.({ type: "tasks:changed", task });
  broadcast?.({ type: "sales:changed", deal_id: linkedDeal.id });
  return linkedDeal;
}

export function syncSalesDealOnTaskAttachmentsChange(
  db: Record<string, any>,
  task: any,
  actorUser: any,
  prevAttachments: any[],
  broadcast?: (payload: any) => void
) {
  const linkedDeal = findLinkedDealForTask(db, task);
  if (!linkedDeal) return null;
  const target = resolveDocTargetForTask(linkedDeal, task);
  if (!target) return null;

  const oldList = Array.isArray(prevAttachments) ? prevAttachments : [];
  const newList = Array.isArray(task.attachments) ? task.attachments : [];
  const oldKeySet = new Set(oldList.map((a: any) => String(a?.id || a?.url || a?.name || "")).filter(Boolean));
  const added = newList.filter((a: any) => {
    const key = String(a?.id || a?.url || a?.name || "");
    return key && !oldKeySet.has(key);
  });
  if (added.length === 0) {
    if (oldList.length !== newList.length) {
      broadcast?.({ type: "sales:changed", deal_id: linkedDeal.id });
    }
    return linkedDeal;
  }

  const docObj = getSalesDocObject(linkedDeal, target, true);
  if (!Array.isArray(docObj.versions)) docObj.versions = [];
  const docLabel = target === "nda" ? "NDA" : target === "pks" ? "PKS" : "Invoice";
  const taskKey = task.key || task.number_str || "Task";
  const nowIso = new Date().toISOString();

  // Compute next version label v1.0, v2.0, ...
  const maxMajor = docObj.versions.reduce((max: number, v: any) => {
    const m = String(v?.version || "").match(/v(\d+)/i);
    return m ? Math.max(max, Number(m[1]) || 0) : max;
  }, 0);
  const nextVer = `v${maxMajor + 1}.0`;
  const stampedFiles = added.map((a: any) => ({
    id: a.id || undefined,
    name: String(a.name || "Dokumen"),
    url: String(a.url || ""),
    content_type: String(a.content_type || a.mimetype || "application/octet-stream"),
    size: Number(a.size) || undefined,
    sales_version: nextVer,
  }));

  // Stamp sales_version onto matching task.attachments
  for (const att of newList) {
    if (att && added.some((x: any) => (x.id && x.id === att.id) || (x.url && x.url === att.url))) {
      att.sales_version = att.sales_version || nextVer;
    }
  }

  docObj.versions.unshift({
    id: `sver_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
    version: nextVer,
    files: stampedFiles,
    link_url: String(task.link_url || "").trim(),
    note: `Upload dari Card Tugas ${taskKey}`,
    uploaded_by: actorUser?.user_id || "",
    uploaded_by_name: actorUser?.name || "Tim",
    uploaded_by_avatar: actorUser?.avatar || actorUser?.picture || "",
    created_at: nowIso,
    task_id: task.id,
    task_key: taskKey,
  });
  docObj.draft_version = nextVer;
  if (target === "nda") linkedDeal.nda_draft_version = nextVer;
  else if (target === "pks") linkedDeal.pks_draft_version = nextVer;

  if (!Array.isArray(linkedDeal.activity_logs)) linkedDeal.activity_logs = [];
  linkedDeal.activity_logs.unshift({
    id: `act_tatt_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
    type: "task_attachment_version",
    text: `${actorUser?.name || "Tim"} melampirkan ${added.length} file ${docLabel} (${nextVer}) di Card Tugas ${taskKey}.`,
    task_id: task.id,
    task_key: taskKey,
    actor_id: actorUser?.user_id || undefined,
    actor_name: actorUser?.name || "Tim",
    created_at: nowIso,
  });
  linkedDeal.updated_at = nowIso;
  broadcast?.({ type: "sales:changed", deal_id: linkedDeal.id });
  return linkedDeal;
}

function ensureSalesBoard(db: Record<string, any>, creatorId: string): any {
  if (!Array.isArray(db.boards)) db.boards = [];
  let salesBoard = db.boards.find(
    (b: any) =>
      b &&
      (b.id === "board_sales_pipeline" ||
        b.system_key === "sales_pipeline" ||
        String(b.name || "").toLowerCase() === "sales pipeline & follow-up")
  );
  if (!salesBoard) {
    salesBoard = {
      id: "board_sales_pipeline",
      name: "Sales Pipeline",
      description: "Board resmi divisi Sales & tindak lanjut deal Sales Pipeline.",
      department: "Sales",
      board_type: "department",
      is_collaborative: false,
      system_key: "sales_pipeline",
      is_protected: true,
      color: "#FF5364",
      invited_member_ids: [],
      member_ids: [],
      created_by: creatorId || "user_admin1",
      created_at: new Date().toISOString(),
    };
    db.boards.push(salesBoard);
  } else {
    salesBoard.id = "board_sales_pipeline";
    salesBoard.department = "Sales";
    salesBoard.board_type = "department";
    salesBoard.is_collaborative = false;
    salesBoard.system_key = "sales_pipeline";
    salesBoard.is_protected = true;
    delete salesBoard.project_id;
  }
  return salesBoard;
}

export type SalesTaskKind =
  | "next_action"
  | "legal"
  | "legal_nda"
  | "legal_pks"
  | "finance"
  | "escalation";

function resolveCanonicalTaskKind(
  kind: SalesTaskKind,
  docType?: "nda" | "pks",
  deal?: any
): "next_action" | "legal_nda" | "legal_pks" | "finance" | "escalation" {
  if (kind === "legal_nda") return "legal_nda";
  if (kind === "legal_pks") return "legal_pks";
  if (kind === "finance") return "finance";
  if (kind === "escalation") return "escalation";
  if (kind === "legal") {
    if (docType === "pks") return "legal_pks";
    if (docType === "nda") return "legal_nda";
    if (
      deal?.stage === "pks" ||
      (deal?.legal_tracker?.pks?.status && deal.legal_tracker.pks.status !== "not_started")
    ) {
      return "legal_pks";
    }
    return "legal_nda";
  }
  return "next_action";
}

function ensureDepartmentBoard(
  db: Record<string, any>,
  kind: SalesTaskKind,
  creatorId: string
): any {
  if (!Array.isArray(db.boards)) db.boards = [];
  const canonical = resolveCanonicalTaskKind(kind);

  if (canonical === "legal_nda" || canonical === "legal_pks") {
    let legalBoard = db.boards.find(
      (b: any) =>
        b &&
        (b.id === "brd_div_legal" ||
          String(b.department || "").trim().toLowerCase() === "legal" ||
          String(b.name || "").trim().toLowerCase() === "legal")
    );
    if (!legalBoard) {
      legalBoard = {
        id: "brd_div_legal",
        name: "Legal",
        description: "Board resmi divisi Legal (termasuk review NDA & PKS dari Sales Pipeline).",
        department: "Legal",
        board_type: "department",
        is_collaborative: false,
        color: "#6366F1",
        created_by: creatorId || "user_admin1",
        created_at: new Date().toISOString(),
      };
      db.boards.push(legalBoard);
    }
    return legalBoard;
  }

  if (canonical === "finance") {
    let financeBoard = db.boards.find(
      (b: any) =>
        b &&
        (b.id === "brd_div_finance" ||
          String(b.department || "").trim().toLowerCase() === "finance" ||
          String(b.name || "").trim().toLowerCase() === "finance")
    );
    if (!financeBoard) {
      financeBoard = {
        id: "brd_div_finance",
        name: "Finance",
        description: "Board resmi divisi Finance (termasuk penerbitan & penagihan Invoice dari Sales Pipeline).",
        department: "Finance",
        board_type: "department",
        is_collaborative: false,
        color: "#14B8A6",
        created_by: creatorId || "user_admin1",
        created_at: new Date().toISOString(),
      };
      db.boards.push(financeBoard);
    }
    return financeBoard;
  }

  return ensureSalesBoard(db, creatorId);
}

function getActiveHumanUsers(db: Record<string, any>): any[] {
  return (db.users || []).filter(
    (u: any) => u && !u.is_bot && u.role !== "assistant" && u.status !== "suspended" && u.status !== "deleted"
  );
}

function getActiveDepartmentMemberIds(
  db: Record<string, any>,
  kind: "legal_nda" | "legal_pks" | "finance"
): string[] {
  const bucket = kind === "finance" ? "finance" : "legal";
  return getActiveHumanUsers(db)
    .filter((u: any) => resolveSalesTeamBucket(u) === bucket)
    .map((u: any) => String(u.user_id || "").trim())
    .filter(Boolean);
}

function resolveDepartmentAssignees(
  db: Record<string, any>,
  deal: any,
  kind: "next_action" | "legal_nda" | "legal_pks" | "finance" | "escalation",
  explicitIds?: string[]
): string[] {
  const humanUsers = getActiveHumanUsers(db);
  const isValidHuman = (uid: string) => humanUsers.some((u: any) => u.user_id === uid);
  const validExplicit = Array.isArray(explicitIds)
    ? Array.from(new Set(explicitIds.map((id) => String(id || "").trim()).filter((id) => id && isValidHuman(id))))
    : [];
  if (validExplicit.length > 0) return validExplicit;

  const salesOwner = humanUsers.find((u: any) => u.user_id === deal?.sales_owner_id);

  if (kind === "legal_nda" || kind === "legal_pks") {
    const docKey = kind === "legal_pks" ? "pks" : "nda";
    const otherDocKey = docKey === "pks" ? "nda" : "pks";
    const legalUsers = humanUsers.filter((u: any) => resolveSalesTeamBucket(u) === "legal");
    const rawCandidate = String(
      deal?.legal_tracker?.[docKey]?.pic_user_id ||
        deal?.legal_tracker?.[otherDocKey]?.pic_user_id ||
        deal?.legal_pic_id ||
        ""
    ).trim();
    const isSalesOwnerFallbackOnly =
      rawCandidate &&
      rawCandidate === deal?.sales_owner_id &&
      resolveSalesTeamBucket(salesOwner) !== "legal" &&
      legalUsers.length > 0;

    let chosen = rawCandidate && isValidHuman(rawCandidate) && !isSalesOwnerFallbackOnly ? rawCandidate : "";
    if (!chosen && legalUsers.length > 0) {
      chosen = legalUsers[0].user_id;
    }
    if (!chosen && deal?.sales_owner_id && isValidHuman(deal.sales_owner_id)) {
      chosen = deal.sales_owner_id;
    }
    if (chosen && deal?.legal_tracker?.[docKey]) {
      deal.legal_tracker[docKey].pic_user_id = chosen;
    }
    return chosen ? [chosen] : [];
  }

  if (kind === "finance") {
    const financeUsers = humanUsers.filter((u: any) => resolveSalesTeamBucket(u) === "finance");
    const rawCandidate = String(
      deal?.invoice_tracker?.pic_finance_id || deal?.finance_pic_id || ""
    ).trim();
    const isSalesOwnerFallbackOnly =
      rawCandidate &&
      rawCandidate === deal?.sales_owner_id &&
      resolveSalesTeamBucket(salesOwner) !== "finance" &&
      financeUsers.length > 0;

    let chosen = rawCandidate && isValidHuman(rawCandidate) && !isSalesOwnerFallbackOnly ? rawCandidate : "";
    if (!chosen && financeUsers.length > 0) {
      chosen = financeUsers[0].user_id;
    }
    if (!chosen && deal?.sales_owner_id && isValidHuman(deal.sales_owner_id)) {
      chosen = deal.sales_owner_id;
    }
    if (chosen && deal?.invoice_tracker) {
      deal.invoice_tracker.pic_finance_id = chosen;
    }
    return chosen ? [chosen] : [];
  }

  if (kind === "escalation") {
    const leaderUsers = humanUsers.filter((u: any) => {
      const c = classifyUserSalesRole(u);
      return c.persona === "leader" || c.persona === "admin";
    });
    if (leaderUsers.length > 0) {
      return [leaderUsers[0].user_id];
    }
  }

  if (deal?.sales_owner_id && isValidHuman(deal.sales_owner_id)) {
    return [deal.sales_owner_id];
  }
  return humanUsers[0]?.user_id ? [humanUsers[0].user_id] : ["user_admin1"];
}

function nextTaskKeyAndNumber(db: Record<string, any>): { number: number; key: string } {
  const existingNums = (db.tasks || [])
    .map((t: any) => {
      const m = String(t?.key || t?.number_str || "").match(/TSK-(\d+)/i);
      if (m) return Number(m[1]);
      return Number(t?.number) || 0;
    })
    .filter((n: number) => Number.isFinite(n));
  const nextNum = (existingNums.length ? Math.max(...existingNums) : 0) + 1;
  const key = `TSK-${String(nextNum).padStart(3, "0")}`;
  return { number: nextNum, key };
}

function getSalesBoardValidStatuses(
  db: Record<string, any>,
  board?: any
): Array<{ key: string; name: string; is_done?: boolean }> {
  const defaultStandardFallback = [
    { key: "todo", name: "To Do", is_done: false },
    { key: "in_progress", name: "In Progress", is_done: false },
    { key: "in_review", name: "In Review", is_done: false },
    { key: "done", name: "Done", is_done: true },
  ];
  const defaultLegalFallback = [
    { key: "todo", name: "To Do", is_done: false },
    { key: "in_progress", name: "In Progress", is_done: false },
    { key: "in_review", name: "In Review", is_done: false },
    { key: "signing", name: "Signing", is_done: false },
    { key: "done", name: "Done", is_done: true },
  ];
  const divMap =
    db.workspace?.division_task_statuses &&
    typeof db.workspace.division_task_statuses === "object"
      ? db.workspace.division_task_statuses
      : {};
  const divName = String(board?.department || "Sales").trim().toLowerCase();
  const isLegalBoard = divName === "legal";
  const matchedKey = divName
    ? Object.keys(divMap).find((k) => String(k || "").trim().toLowerCase() === divName)
    : undefined;
  let rawList =
    matchedKey && Array.isArray(divMap[matchedKey]) && divMap[matchedKey].length > 0
      ? divMap[matchedKey]
      : isLegalBoard
      ? defaultLegalFallback
      : Array.isArray(db.workspace?.task_statuses) && db.workspace.task_statuses.length > 0
      ? db.workspace.task_statuses
      : defaultStandardFallback;

  const defaultNameMap: Record<string, string> = {
    todo: "To Do",
    in_progress: "In Progress",
    in_review: "In Review",
    signing: "Signing",
    done: "Done",
  };
  const normalized = rawList
    .map((s: any) => {
      if (typeof s === "string") {
        return {
          key: s,
          name: defaultNameMap[s] || s,
          is_done: s === "done",
        };
      }
      if (s && typeof s === "object" && s.key) {
        return {
          key: String(s.key),
          name: String(s.name || defaultNameMap[s.key] || s.key),
          is_done: Boolean(s.is_done || s.key === "done"),
        };
      }
      return null;
    })
    .filter(Boolean) as Array<{ key: string; name: string; is_done?: boolean }>;

  if (isLegalBoard && !normalized.some((s) => s.key === "signing")) {
    const doneIdx = normalized.findIndex((s) => s.key === "done" || s.is_done);
    const signingCol = { key: "signing", name: "Signing", is_done: false };
    if (doneIdx >= 0) normalized.splice(doneIdx, 0, signingCol);
    else normalized.push(signingCol);
  }
  return normalized;
}

function resolveBoardStatusKey(
  db: Record<string, any>,
  board: any,
  desiredKey: string
): string {
  const valid = getSalesBoardValidStatuses(db, board);
  const keys = valid.map((s) => s.key);
  if (keys.includes(desiredKey)) return desiredKey;
  if (desiredKey === "signing") {
    if (keys.includes("in_review")) return "in_review";
    if (keys.includes("in_progress")) return "in_progress";
  }
  if (desiredKey === "in_review" && keys.includes("in_progress")) return "in_progress";
  if (desiredKey === "in_progress" && keys.includes("todo")) return "todo";
  if (desiredKey === "done") {
    const doneCol = valid.find((s) => s.is_done);
    if (doneCol) return doneCol.key;
  }
  return keys[0] || "todo";
}

function getBoardStatusLabel(db: Record<string, any>, board: any, statusKey: string): string {
  const found = getSalesBoardValidStatuses(db, board).find((s) => s.key === statusKey);
  if (found?.name) return found.name;
  const fallback: Record<string, string> = {
    todo: "To Do",
    in_progress: "In Progress",
    in_review: "In Review",
    signing: "Signing",
    done: "Done",
  };
  return fallback[statusKey] || statusKey;
}

export function mapDealProgressToTaskStatus(
  db: Record<string, any>,
  board: any,
  deal: any,
  kind: SalesTaskKind,
  opts: {
    docType?: "nda" | "pks";
    quickFollowupOnSameStage?: boolean;
    currentStatus?: string | null;
  } = {}
): string {
  const stage = String(deal?.stage || "lead");
  const canonical = resolveCanonicalTaskKind(kind, opts.docType, deal);

  if (canonical === "legal_nda" || canonical === "legal_pks") {
    if (stage === "closed_lost") return resolveBoardStatusKey(db, board, "done");
    const docObj =
      canonical === "legal_pks" || opts.docType === "pks"
        ? deal?.legal_tracker?.pks
        : deal?.legal_tracker?.nda;
    if (docObj?.review_approved) {
      return resolveBoardStatusKey(db, board, "done");
    }
    const pksStatus = String(deal?.legal_tracker?.pks?.status || "not_started");
    const ndaStatus = String(deal?.legal_tracker?.nda?.status || "not_started");
    const activeStatus =
      canonical === "legal_pks" || opts.docType === "pks"
        ? pksStatus
        : canonical === "legal_nda" || opts.docType === "nda"
        ? ndaStatus
        : pksStatus !== "not_started"
        ? pksStatus
        : ndaStatus;

    if (activeStatus === "signed") return resolveBoardStatusKey(db, board, "done");
    if (activeStatus === "signing") return resolveBoardStatusKey(db, board, "signing");
    if (
      activeStatus === "review" ||
      activeStatus === "waiting_client" ||
      activeStatus === "sent_to_client"
    ) {
      return resolveBoardStatusKey(db, board, "in_review");
    }
    if (
      activeStatus === "drafting" ||
      activeStatus === "revision" ||
      activeStatus === "negotiation"
    ) {
      return resolveBoardStatusKey(db, board, "in_progress");
    }
    return resolveBoardStatusKey(db, board, "todo");
  }

  if (kind === "finance") {
    if (stage === "closed_lost") return resolveBoardStatusKey(db, board, "done");
    if (deal?.invoice_tracker?.review_approved) {
      return resolveBoardStatusKey(db, board, "done");
    }
    const invStatus = String(deal?.invoice_tracker?.status || "not_sent");
    if (invStatus === "paid") return resolveBoardStatusKey(db, board, "done");
    if (
      invStatus === "processing" ||
      invStatus === "received_by_client" ||
      invStatus === "received"
    ) {
      return resolveBoardStatusKey(db, board, "in_review");
    }
    if (invStatus === "sent" || invStatus === "partial" || invStatus === "overdue") {
      return resolveBoardStatusKey(db, board, "in_progress");
    }
    return resolveBoardStatusKey(db, board, "todo");
  }

  if (kind === "escalation") {
    if (stage === "closed_won" || stage === "closed_lost") {
      return resolveBoardStatusKey(db, board, "done");
    }
    if (opts.currentStatus && opts.currentStatus !== "done") {
      return resolveBoardStatusKey(db, board, opts.currentStatus);
    }
    return resolveBoardStatusKey(db, board, stage === "lead" ? "todo" : "in_progress");
  }

  // Primary follow-up / pipeline stage progression ("next_action")
  if (stage === "closed_won" || stage === "closed_lost") {
    return resolveBoardStatusKey(db, board, "done");
  }
  if (stage === "pks" || stage === "po_invoice") {
    return resolveBoardStatusKey(db, board, "in_review");
  }
  if (
    stage === "initial_meeting" ||
    stage === "qualification" ||
    stage === "nda" ||
    stage === "poc" ||
    stage === "proposal_negotiation"
  ) {
    return resolveBoardStatusKey(db, board, "in_progress");
  }
  // Stage === "lead"
  if (opts.quickFollowupOnSameStage) {
    return resolveBoardStatusKey(db, board, "in_progress");
  }
  return resolveBoardStatusKey(db, board, "todo");
}

function applyTaskStatusTransition(
  db: Record<string, any>,
  board: any,
  task: any,
  deal: any,
  targetStatus: string,
  opts: { actorId?: string } = {}
): boolean {
  if (!task || !targetStatus) return false;
  const approvedList = Array.isArray(task.approvals?.approved_by)
    ? task.approvals.approved_by
    : [];
  const isLockedByApproval = approvedList.length >= 2;
  if (isLockedByApproval && targetStatus !== "done") {
    return false;
  }

  if (task.status === targetStatus) return false;

  const prevStatus = task.status;
  const nowIso = new Date().toISOString();
  const deadlineStr = task.deadline ? String(task.deadline).slice(0, 10) : null;
  const stageLabel = STAGE_LABEL_BY_ID[deal?.stage] || deal?.stage || "-";
  const targetLabel = getBoardStatusLabel(db, board, targetStatus);

  task.status = targetStatus;
  if (targetStatus === "done") {
    task.progress = 100;
    task.completed_at = task.completed_at || nowIso;
    task.completed_by =
      task.completed_by || opts.actorId || deal?.sales_owner_id || task.assignee_id || "user_admin1";
    task.deadline_compliance =
      deadlineStr && new Date(task.completed_at) > new Date(deadlineStr) ? "Overdue" : "On time";
  } else {
    if (prevStatus === "done") {
      task.completed_at = null;
      task.completed_by = null;
    }
    const baseProgress =
      targetStatus === "signing"
        ? 90
        : targetStatus === "in_review"
        ? 75
        : targetStatus === "in_progress"
        ? 40
        : 0;
    const curProgress = Number(task.progress) || 0;
    if (prevStatus === "done") {
      task.progress = baseProgress;
    } else if (targetStatus === "todo") {
      const hasDoneCp = Array.isArray(task.checkpoints) && task.checkpoints.some((c: any) => c?.done);
      if (!hasDoneCp) task.progress = 0;
    } else if (curProgress < baseProgress) {
      task.progress = baseProgress;
    }
    task.deadline_compliance =
      deadlineStr && new Date() > new Date(deadlineStr) ? "Overdue" : "In Progress";
  }

  const actEntry = {
    id: `act_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
    actor_id: opts.actorId || deal?.sales_owner_id || "user_admin1",
    action: `memindahkan kolom status tugas ke "${targetLabel}" otomatis mengikuti progres Sales Pipeline (${stageLabel})`,
    task_id: task.id,
    task_title: task.title,
    created_at: nowIso,
  };
  task.activity = Array.isArray(task.activity) ? task.activity : [];
  task.activity.unshift(actEntry);
  if (Array.isArray(db.activity)) {
    db.activity.unshift(actEntry);
  }
  task.updated_at = nowIso;
  return true;
}

export function syncLinkedTasksStatusForDeal(
  deps: { db: Record<string, any>; broadcast?: (payload: any) => void },
  deal: any,
  opts: {
    actorId?: string;
    skipNextAction?: boolean;
    stageChanged?: boolean;
  } = {}
): any[] {
  const { db, broadcast } = deps;
  if (!deal || isSalesDealTrashed(deal) || !Array.isArray(db.tasks)) return [];
  if (!deal.linked_tasks || typeof deal.linked_tasks !== "object" || Array.isArray(deal.linked_tasks)) {
    deal.linked_tasks = {};
  }
  const stageLabel = STAGE_LABEL_BY_ID[deal.stage] || deal.stage;
  const nowIso = new Date().toISOString();
  const updatedTasks: any[] = [];
  const seenTaskIds = new Set<string>();

  const kinds: Array<SalesTaskKind> = [
    "next_action",
    "legal_nda",
    "legal_pks",
    "legal",
    "finance",
    "escalation",
  ];

  for (const kind of kinds) {
    if (kind === "next_action" && opts.skipNextAction) continue;
    const tid = deal.linked_tasks[`${kind}_task_id`];
    if (!tid) continue;
    const task = db.tasks.find((t: any) => t && t.id === tid && !t.archived && !isTaskSalesTrashed(t));
    if (!task) continue;

    const taskBoard =
      (task.board_id && (db.boards || []).find((b: any) => b && b.id === task.board_id)) ||
      ensureDepartmentBoard(db, kind, opts.actorId || deal.sales_owner_id || "user_admin1");

    let changed = false;
    if (!seenTaskIds.has(task.id)) {
      seenTaskIds.add(task.id);
      if (opts.stageChanged && typeof task.description === "string") {
        const nextDesc = task.description.replace(
          /<p>(?:Proses|Tahap) Saat Ini:\s*<strong>[^<]*<\/strong><\/p>/i,
          `<p>Proses Saat Ini: <strong>${escapeHtml(stageLabel)}</strong></p>`
        );
        if (nextDesc !== task.description) {
          task.description = nextDesc;
          task.updated_at = nowIso;
          changed = true;
        }
      }

      const targetStatus = mapDealProgressToTaskStatus(db, taskBoard, deal, kind, {
        currentStatus: task.status,
      });
      if (applyTaskStatusTransition(db, taskBoard, task, deal, targetStatus, { actorId: opts.actorId })) {
        changed = true;
      }
    }

    const stLabel = getBoardStatusLabel(db, taskBoard, task.status);
    const bName = taskBoard?.name || taskBoard?.department || task.department || "Board";
    deal.linked_tasks[`${kind}_task_key`] = task.key || task.number_str || "Task";
    deal.linked_tasks[`${kind}_task_status`] = task.status;
    deal.linked_tasks[`${kind}_task_status_label`] = stLabel;
    deal.linked_tasks[`${kind}_task_board_id`] = taskBoard?.id || task.board_id || null;
    deal.linked_tasks[`${kind}_task_board_name`] = bName;
    deal.linked_tasks[`${kind}_task_done`] = task.status === "done";
    if (!deal.linked_tasks.board_statuses || typeof deal.linked_tasks.board_statuses !== "object") {
      deal.linked_tasks.board_statuses = {};
    }
    deal.linked_tasks.board_statuses[task.id] = {
      task_id: task.id,
      key: task.key || task.number_str || "Task",
      title: task.title || "",
      status: task.status,
      status_label: stLabel,
      board_id: taskBoard?.id || task.board_id || null,
      board_name: bName,
      department: taskBoard?.department || task.department || "",
      is_done: task.status === "done",
      updated_at: nowIso,
    };

    if (changed) {
      updatedTasks.push(task);
      broadcast?.({ type: "tasks:changed", task });
    }
  }

  return updatedTasks;
}

function buildDepartmentTaskBriefHtml(
  db: Record<string, any>,
  deal: any,
  canonicalKind: "next_action" | "legal_nda" | "legal_pks" | "finance" | "escalation",
  deadline: string | null,
  extraNote?: string
): string {
  const salesOwner = resolveUserFromDb(db, deal.sales_owner_id);
  const salesOwnerLabel = escapeHtml(salesOwner?.name || deal.sales_owner_name || "Tim Sales");
  const company = escapeHtml(deal.company_name || "-");
  const clientPic = escapeHtml(deal.client_pic_name || "-");
  const clientPhone = escapeHtml(deal.client_pic_phone || "-");
  const clientEmail = escapeHtml(deal.client_pic_email || "-");
  const product = escapeHtml(deal.product_interest || "-");
  const dealValStr = escapeHtml(formatRupiahNatural(deal.deal_value));
  const stageLabel = escapeHtml(STAGE_LABEL_BY_ID[deal.stage] || deal.stage);
  const noteEsc = extraNote ? escapeHtml(extraNote) : "";
  const lastNoteEsc = deal.last_note ? escapeHtml(deal.last_note) : "";
  const bottleneckEsc =
    deal.bottleneck_type && deal.bottleneck_type !== "none" && deal.bottleneck_note
      ? escapeHtml(deal.bottleneck_note)
      : "";

  if (canonicalKind === "legal_nda") {
    const nda = deal.legal_tracker?.nda || {};
    const ndaPic = resolveUserFromDb(db, nda.pic_user_id);
    const statusLabel = escapeHtml(LEGAL_STATUS_LABEL_MAP[nda.status || "not_started"] || nda.status || "Drafting");
    const ver = escapeHtml(nda.draft_version || "v1.0");
    const pos = nda.last_position === "client" ? "Di Pihak Klien" : "Di Legal Internal";
    const targetFu = escapeHtml(formatShortDateNatural(nda.custom_followup_date || deadline));
    const ndaMaterial = escapeHtml(
      nda.notes ||
        `Mohon disiapkan/direview draf NDA (${nda.draft_version || "v1.0"}) untuk ${deal.company_name} terkait layanan ${
          deal.product_interest || "Solusi B2B"
        }.`
    );

    return [
      `<p><strong>Permintaan Dokumen Legal: NDA (Non-Disclosure Agreement) — ${company}</strong></p>`,
      `<p>Perusahaan Klien: <strong>${company}</strong> · PIC Klien: <strong>${clientPic}</strong> (WA: ${clientPhone} · Email: ${clientEmail})</p>`,
      `<p>Produk / Layanan: <strong>${product}</strong> · Nilai Estimasi Deal: <strong>${dealValStr}</strong></p>`,
      `<p>PIC Sales: <strong>${salesOwnerLabel}</strong> · PIC Legal: <strong>${escapeHtml(ndaPic?.name || "Tim Legal")}</strong> · Proses Saat Ini: <strong>${stageLabel}</strong></p>`,
      `<p>Status NDA: <strong>${statusLabel}</strong> · Versi Draf: <strong>${ver}</strong> · Posisi Dokumen: <strong>${pos}</strong> · Target Follow-Up: <strong>${targetFu}</strong></p>`,
      `<p><strong>Materi & Catatan NDA dari Sales:</strong> ${ndaMaterial}</p>`,
      `<p><strong>Kelengkapan Materi Pembuatan NDA:</strong> Pastikan nama entitas badan usaha klien, nama & jabatan penanda tangan (${clientPic}), ruang lingkup kerahasiaan (${product}), dan jadwal paraf/tanda tangan sudah lengkap.</p>`,
      lastNoteEsc ? `<p>Catatan Update Sales: ${lastNoteEsc}</p>` : "",
      bottleneckEsc ? `<p>Kendala / Perhatian Khusus: ${bottleneckEsc}</p>` : "",
      noteEsc ? `<p>Catatan Tambahan: ${noteEsc}</p>` : "",
    ]
      .filter(Boolean)
      .join("");
  }

  if (canonicalKind === "legal_pks") {
    const pks = deal.legal_tracker?.pks || {};
    const nda = deal.legal_tracker?.nda || {};
    const pksPic = resolveUserFromDb(db, pks.pic_user_id);
    const statusLabel = escapeHtml(LEGAL_STATUS_LABEL_MAP[pks.status || "not_started"] || pks.status || "Drafting");
    const ndaStatusLabel = escapeHtml(LEGAL_STATUS_LABEL_MAP[nda.status || "not_started"] || nda.status || "-");
    const ver = escapeHtml(pks.draft_version || "v1.0");
    const pos = pks.last_position === "client" ? "Di Pihak Klien" : "Di Legal Internal";
    const targetFu = escapeHtml(formatShortDateNatural(pks.custom_followup_date || deadline));
    const lc = deal.client_lifecycle || {};
    const contractRange =
      lc.contract_start || lc.contract_end
        ? `${formatShortDateNatural(lc.contract_start)} s/d ${formatShortDateNatural(lc.contract_end)}`
        : "Sesuai kesepakatan draf PKS";
    const pksMaterial = escapeHtml(
      pks.notes ||
        `Mohon disusun/direview draf PKS (${pks.draft_version || "v1.0"}) untuk ${deal.company_name} senilai ${formatRupiahNatural(
          deal.deal_value
        )} dengan ruang lingkup ${deal.product_interest || "Solusi B2B"}.`
    );

    return [
      `<p><strong>Permintaan Dokumen Legal: PKS (Perjanjian Kerja Sama) — ${company}</strong></p>`,
      `<p>Perusahaan Klien: <strong>${company}</strong> · PIC Klien: <strong>${clientPic}</strong> (WA: ${clientPhone} · Email: ${clientEmail})</p>`,
      `<p>Ruang Lingkup Produk / SLA: <strong>${product}</strong> · Nilai Kontrak: <strong>${dealValStr}</strong> · Periode Kontrak: <strong>${escapeHtml(contractRange)}</strong></p>`,
      `<p>PIC Sales: <strong>${salesOwnerLabel}</strong> · PIC Legal: <strong>${escapeHtml(pksPic?.name || "Tim Legal")}</strong> · Status NDA Sebelumnya: <strong>${ndaStatusLabel}</strong></p>`,
      `<p>Status PKS: <strong>${statusLabel}</strong> · Versi Draf: <strong>${ver}</strong> · Posisi Dokumen: <strong>${pos}</strong> · Target Follow-Up: <strong>${targetFu}</strong></p>`,
      `<p><strong>Materi, Ketentuan Komersial & Catatan PKS:</strong> ${pksMaterial}</p>`,
      `<p><strong>Kelengkapan Materi Pembuatan PKS:</strong> Verifikasi detail layanan/kuota, nilai & termin pembayaran (${dealValStr}), SLA teknis, dan penanda tangan resmi dari ${company}.</p>`,
      lastNoteEsc ? `<p>Catatan Update Sales: ${lastNoteEsc}</p>` : "",
      bottleneckEsc ? `<p>Kendala / Perhatian Khusus: ${bottleneckEsc}</p>` : "",
      noteEsc ? `<p>Catatan Tambahan: ${noteEsc}</p>` : "",
    ]
      .filter(Boolean)
      .join("");
  }

  if (canonicalKind === "finance") {
    const inv = deal.invoice_tracker || {};
    const finPic = resolveUserFromDb(db, inv.pic_finance_id);
    const invNo = escapeHtml(inv.invoice_number || "Belum terbit (Mohon diterbitkan)");
    const invAmtStr = escapeHtml(formatRupiahNatural(inv.amount || deal.deal_value));
    const invStatusLabel = escapeHtml(INVOICE_STATUS_LABEL_MAP[inv.status || "not_sent"] || inv.status || "-");
    const sentDate = escapeHtml(formatShortDateNatural(inv.sent_date));
    const dueDate = escapeHtml(formatShortDateNatural(inv.due_date || deadline));
    const pksStatusLabel = escapeHtml(
      LEGAL_STATUS_LABEL_MAP[deal.legal_tracker?.pks?.status || "not_started"] || "-"
    );
    const invMaterial = escapeHtml(
      inv.notes ||
        `Mohon diterbitkan & dilakukan penagihan invoice senilai ${formatRupiahNatural(
          inv.amount || deal.deal_value
        )} untuk ${deal.company_name} (${deal.product_interest || "Solusi B2B"}).`
    );

    return [
      `<p><strong>Permintaan Penerbitan & Penagihan Invoice (Finance) — ${company}</strong></p>`,
      `<p>Nomor Invoice: <strong>${invNo}</strong> · Nominal Tagihan: <strong>${invAmtStr}</strong> (Nilai Deal: ${dealValStr})</p>`,
      `<p>Status Tagihan: <strong>${invStatusLabel}</strong> · Tanggal Kirim: <strong>${sentDate}</strong> · Jatuh Tempo: <strong>${dueDate}</strong></p>`,
      `<p>Perusahaan & PIC Penagihan Klien: <strong>${company}</strong> · <strong>${clientPic}</strong> (WA: ${clientPhone} · Email: ${clientEmail})</p>`,
      `<p>Produk / Layanan Ditagihkan: <strong>${product}</strong> · Status PKS: <strong>${pksStatusLabel}</strong></p>`,
      `<p>PIC Finance: <strong>${escapeHtml(finPic?.name || "Tim Finance")}</strong> · PIC Sales: <strong>${salesOwnerLabel}</strong> · Proses Saat Ini: <strong>${stageLabel}</strong></p>`,
      `<p><strong>Materi & Instruksi Penagihan Invoice:</strong> ${invMaterial}</p>`,
      `<p><strong>Kelengkapan Dokumen Invoice:</strong> Pastikan nomor invoice, NPWP/entitas penagihan ${company}, lampiran PO/PKS, faktur pajak, dan jadwal jatuh tempo sudah sesuai sebelum dikirim ke klien.</p>`,
      lastNoteEsc ? `<p>Catatan Update Sales: ${lastNoteEsc}</p>` : "",
      noteEsc ? `<p>Catatan Tambahan: ${noteEsc}</p>` : "",
    ]
      .filter(Boolean)
      .join("");
  }

  if (canonicalKind === "escalation") {
    const escalationReason = noteEsc || bottleneckEsc;
    return [
      `<p><strong>Eskalasi Deal ke Pimpinan — ${company}</strong></p>`,
      `<p>Perusahaan Klien: <strong>${company}</strong> · PIC Klien: <strong>${clientPic}</strong> (${clientPhone} · ${clientEmail})</p>`,
      `<p>PIC Sales: <strong>${salesOwnerLabel}</strong> · Proses Saat Ini: <strong>${stageLabel}</strong> · Nilai Deal: <strong>${dealValStr}</strong></p>`,
      `<p>Produk / Layanan: <strong>${product}</strong> · Target Tindak Lanjut: <strong>${escapeHtml(formatShortDateNatural(deadline))}</strong></p>`,
      escalationReason ? `<p><strong>Kendala / Catatan Eskalasi:</strong> ${escalationReason}</p>` : "",
      bottleneckEsc && noteEsc && bottleneckEsc !== noteEsc ? `<p>Kendala Tercatat di Deal: ${bottleneckEsc}</p>` : "",
      lastNoteEsc ? `<p>Catatan Update Sales: ${lastNoteEsc}</p>` : "",
    ]
      .filter(Boolean)
      .join("");
  }

  return [
    `<p><strong>Tindak Lanjut Sales Pipeline — ${company}</strong></p>`,
    `<p>Kontak Klien (PIC): <strong>${clientPic}</strong> (${clientPhone} · ${clientEmail})</p>`,
    `<p>Produk Diminati: <strong>${product}</strong> · Nilai Deal: <strong>${dealValStr}</strong></p>`,
    `<p>Proses Saat Ini: <strong>${stageLabel}</strong></p>`,
    `<p>Rencana Tindak Lanjut: <strong>${escapeHtml(deal.next_action || "-")}</strong> (Target: ${escapeHtml(
      formatShortDateNatural(deadline)
    )})</p>`,
    lastNoteEsc ? `<p>Catatan Terakhir: ${lastNoteEsc}</p>` : "",
    noteEsc ? `<p>Catatan: ${noteEsc}</p>` : "",
  ]
    .filter(Boolean)
    .join("");
}

function buildDepartmentTaskCheckpoints(
  deal: any,
  canonicalKind: "next_action" | "legal_nda" | "legal_pks" | "finance" | "escalation",
  targetStatus: string,
  deadline: string | null
) {
  const doneFlag = targetStatus === "done";
  const ts = Date.now();

  if (canonicalKind === "legal_nda") {
    const ver = deal.legal_tracker?.nda?.draft_version || "v1.0";
    return [
      { id: `cp_1_${ts}`, title: `Verifikasi entitas perusahaan & PIC penanda tangan (${deal.client_pic_name || "klien"})`, done: doneFlag },
      { id: `cp_2_${ts}`, title: `Susun / review draf NDA (${ver}) sesuai ruang lingkup ${deal.product_interest || "layanan"}`, done: doneFlag },
      { id: `cp_3_${ts}`, title: "Kirim draf NDA ke klien & sinkronisasi revisi/paraf", done: doneFlag },
      { id: `cp_4_${ts}`, title: "Finalisasi tanda tangan NDA kedua pihak & update status di Sales Pipeline", done: doneFlag },
    ];
  }

  if (canonicalKind === "legal_pks") {
    const ver = deal.legal_tracker?.pks?.draft_version || "v1.0";
    return [
      { id: `cp_1_${ts}`, title: `Verifikasi ruang lingkup layanan, nilai kontrak (${formatRupiahNatural(deal.deal_value)}), & SLA`, done: doneFlag },
      { id: `cp_2_${ts}`, title: `Susun / review draf PKS (${ver}) beserta lampiran komersial`, done: doneFlag },
      { id: `cp_3_${ts}`, title: "Koordinasi revisi klausul dengan Legal klien", done: doneFlag },
      { id: `cp_4_${ts}`, title: "Finalisasi tanda tangan PKS & teruskan ke Finance/Sales", done: doneFlag },
    ];
  }

  if (canonicalKind === "finance") {
    const invAmt = formatRupiahNatural(deal.invoice_tracker?.amount || deal.deal_value);
    const rawDue = deal.invoice_tracker?.due_date || deadline;
    const dueLabel = rawDue ? ` (jatuh tempo ${formatShortDateNatural(rawDue)})` : "";
    return [
      { id: `cp_1_${ts}`, title: `Terbitkan & verifikasi dokumen Invoice (${invAmt}) beserta faktur pajak / lampiran`, done: doneFlag },
      { id: `cp_2_${ts}`, title: `Kirim Invoice ke PIC penagihan ${deal.company_name} (${deal.client_pic_name || "PIC"})`, done: doneFlag },
      { id: `cp_3_${ts}`, title: `Konfirmasi penerimaan Invoice & jadwal pembayaran${dueLabel}`, done: doneFlag },
      { id: `cp_4_${ts}`, title: "Verifikasi dana masuk & tandai tagihan Lunas", done: doneFlag },
    ];
  }

  return [
    { id: `cp_1_${ts}`, title: "Hubungi atau konfirmasi dengan PIC terkait", done: doneFlag },
    { id: `cp_2_${ts}`, title: "Perbarui catatan hasil & langkah berikutnya di Sales Pipeline", done: doneFlag },
  ];
}

export function upsertSalesDealTask(
  deps: { db: Record<string, any>; broadcast?: (payload: any) => void },
  deal: any,
  kind: SalesTaskKind,
  opts: {
    title?: string;
    deadline?: string | null;
    assigneeIds?: string[];
    priority?: string;
    note?: string;
    actorId?: string;
    docType?: "nda" | "pks";
    reopenIfDone?: boolean;
    completedNote?: string;
    syncStatus?: boolean;
    quickFollowupOnSameStage?: boolean;
    leaveUnassignedForBroadcast?: boolean;
    preserveExistingAssignees?: boolean;
    allowEmptyDeadline?: boolean;
  } = {}
): { task: any; created: boolean; prevAssigneeIds: string[]; canonicalKind: "next_action" | "legal_nda" | "legal_pks" | "finance" | "escalation"; board: any } {
  const { db, broadcast } = deps;
  if (!Array.isArray(db.tasks)) db.tasks = [];
  if (!deal.linked_tasks || typeof deal.linked_tasks !== "object" || Array.isArray(deal.linked_tasks)) {
    deal.linked_tasks = {};
  }

  const canonicalKind = resolveCanonicalTaskKind(kind, opts.docType, deal);
  const creatorFallback = opts.actorId || deal.sales_owner_id || "user_admin1";
  const board = ensureDepartmentBoard(db, canonicalKind, creatorFallback);

  const idField = `${canonicalKind}_task_id`;
  const keyField = `${canonicalKind}_task_key`;
  const doneField = `${canonicalKind}_task_done`;

  let existingTaskId = deal.linked_tasks[idField];
  // Legacy migration: if a deal only had generic `legal_task_id`, reuse it for NDA/PKS if title matches or no split yet
  if (!existingTaskId && (canonicalKind === "legal_nda" || canonicalKind === "legal_pks") && deal.linked_tasks.legal_task_id) {
    const legacyTask = db.tasks.find((t: any) => t && t.id === deal.linked_tasks.legal_task_id && !t.archived && !isTaskSalesTrashed(t));
    if (legacyTask) {
      const legacyTitle = String(legacyTask.title || "").toUpperCase();
      const matchesNda = legacyTitle.includes("NDA") && canonicalKind === "legal_nda";
      const matchesPks = legacyTitle.includes("PKS") && canonicalKind === "legal_pks";
      const neitherYet = !deal.linked_tasks.legal_nda_task_id && !deal.linked_tasks.legal_pks_task_id;
      if (matchesNda || matchesPks || neitherYet) {
        existingTaskId = legacyTask.id;
        deal.linked_tasks[idField] = legacyTask.id;
      }
    }
  }

  const existingTask = existingTaskId
    ? db.tasks.find((t: any) => t && t.id === existingTaskId && !t.archived && !isTaskSalesTrashed(t))
    : null;

  const prevAssigneeIds: string[] = existingTask
    ? Array.from(
        new Set(
          [
            ...(Array.isArray(existingTask.assignee_ids) ? existingTask.assignee_ids : []),
            existingTask.assignee_id,
          ].filter(Boolean)
        )
      )
    : [];

  const nowIso = new Date().toISOString();
  const stageLabel = STAGE_LABEL_BY_ID[deal.stage] || deal.stage;
  const invNo = deal.invoice_tracker?.invoice_number || "";

  const defaultTitle =
    canonicalKind === "legal_nda"
      ? `Review & Pembuatan NDA — ${deal.company_name}`
      : canonicalKind === "legal_pks"
      ? `Review & Penyusunan PKS — ${deal.company_name}`
      : canonicalKind === "finance"
      ? `${invNo ? `Penagihan Invoice (${invNo})` : "Penerbitan & Penagihan Invoice"} — ${deal.company_name}`
      : canonicalKind === "escalation"
      ? `Eskalasi Deal Tertahan — ${deal.company_name}`
      : `${deal.next_action || `Follow-Up ${stageLabel}`} — ${deal.company_name}`;

  const title = String(opts.title || defaultTitle).trim();
  const pickValidDate = (v?: any) =>
    v && ISO_DATE_RE.test(String(v).slice(0, 10)) ? String(v).slice(0, 10) : null;

  const deadline: string | null = opts.allowEmptyDeadline
    ? pickValidDate(opts.deadline)
    : pickValidDate(opts.deadline) ||
      (canonicalKind === "legal_nda"
        ? pickValidDate(deal.legal_tracker?.nda?.custom_followup_date) || addDaysIso(todayIso(), 3)
        : canonicalKind === "legal_pks"
        ? pickValidDate(deal.legal_tracker?.pks?.custom_followup_date) || addDaysIso(todayIso(), 5)
        : canonicalKind === "finance"
        ? pickValidDate(deal.invoice_tracker?.due_date) ||
          pickValidDate(deal.invoice_tracker?.custom_followup_date) ||
          addDaysIso(todayIso(), 14)
        : pickValidDate(deal.next_action_date) || todayIso());

  const isBroadcastDeptTask =
    Boolean(opts.leaveUnassignedForBroadcast) &&
    (canonicalKind === "legal_nda" || canonicalKind === "legal_pks" || canonicalKind === "finance");
  const assigneeIds = isBroadcastDeptTask
    ? []
    : resolveDepartmentAssignees(db, deal, canonicalKind, opts.assigneeIds);

  const targetStatus = mapDealProgressToTaskStatus(db, board, deal, canonicalKind, {
    docType: opts.docType || (canonicalKind === "legal_pks" ? "pks" : canonicalKind === "legal_nda" ? "nda" : undefined),
    quickFollowupOnSameStage: opts.quickFollowupOnSameStage,
    currentStatus: existingTask?.status,
  });

  const descHtml = buildDepartmentTaskBriefHtml(db, deal, canonicalKind, deadline, opts.note);

  if (existingTask) {
    const prevTitle = existingTask.title;
    const prevDeadline = existingTask.deadline;
    existingTask.title = title;
    existingTask.deadline = deadline;
    existingTask.description = descHtml;
    existingTask.board_id = board.id;
    existingTask.department = board.department || existingTask.department || "Sales";
    existingTask.sales_deal_id = deal.id;
    existingTask.sales_task_kind = canonicalKind;
    if (opts.priority) {
      existingTask.priority = opts.priority;
    }
    if (!opts.preserveExistingAssignees && !isBroadcastDeptTask && assigneeIds.length > 0) {
      existingTask.assignee_ids = assigneeIds;
      existingTask.assignee_id = assigneeIds[0];
    }
    const requestorId = deal.sales_owner_id || opts.actorId || existingTask.requestor_id || "user_admin1";
    existingTask.requestor_id = existingTask.requestor_id || requestorId;
    existingTask.requestor_ids = Array.from(
      new Set([...(Array.isArray(existingTask.requestor_ids) ? existingTask.requestor_ids : []), requestorId])
    );

    const shouldReopen =
      targetStatus !== "done" &&
      (opts.reopenIfDone ||
        (existingTask.status === "done" && (prevTitle !== title || prevDeadline !== deadline)));

    if (shouldReopen) {
      const reopenedProgress =
        targetStatus === "signing"
          ? 90
          : targetStatus === "in_review"
          ? 75
          : targetStatus === "in_progress"
          ? 40
          : 0;
      existingTask.status = targetStatus;
      existingTask.progress = reopenedProgress;
      existingTask.completed_at = null;
      existingTask.completed_by = null;
      existingTask.deadline_compliance =
        deadline && new Date() > new Date(deadline) ? "Overdue" : "In Progress";
      if (Array.isArray(existingTask.checkpoints)) {
        existingTask.checkpoints = existingTask.checkpoints.map((cp: any) =>
          cp && typeof cp === "object"
            ? { ...cp, done: false, done_at: null, done_by: null }
            : cp
        );
      }
      if (existingTask.approvals || existingTask.approval) {
        const resetApp = {
          needed: 2,
          approved_by: [],
          status: "pending",
          revised_by: null,
          revision_note: "",
        };
        existingTask.approvals = resetApp;
        existingTask.approval = resetApp;
      }
      const actEntry = {
        id: `act_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
        actor_id: opts.actorId || deal.sales_owner_id || "user_admin1",
        action: opts.completedNote
          ? `mencatat hasil follow-up ("${opts.completedNote}") & menjadwalkan tindak lanjut berikutnya: "${title}"`
          : `menjadwalkan tindak lanjut berikutnya di Sales Pipeline: "${title}" (Target: ${formatShortDateNatural(deadline)})`,
        task_id: existingTask.id,
        task_title: existingTask.title,
        created_at: nowIso,
      };
      existingTask.activity = Array.isArray(existingTask.activity) ? existingTask.activity : [];
      existingTask.activity.unshift(actEntry);
      if (Array.isArray(db.activity)) {
        db.activity.unshift(actEntry);
      }
    } else if (opts.syncStatus !== false) {
      applyTaskStatusTransition(db, board, existingTask, deal, targetStatus, {
        actorId: opts.actorId,
      });
    }

    existingTask.updated_at = nowIso;
    const exStatusLabel = getBoardStatusLabel(db, board, existingTask.status);
    const exBoardName = board?.name || board?.department || existingTask.department || "Board";
    deal.linked_tasks[keyField] = existingTask.key || existingTask.number_str || "Task";
    deal.linked_tasks[`${canonicalKind}_task_status`] = existingTask.status;
    deal.linked_tasks[`${canonicalKind}_task_status_label`] = exStatusLabel;
    deal.linked_tasks[`${canonicalKind}_task_board_id`] = board?.id || existingTask.board_id || null;
    deal.linked_tasks[`${canonicalKind}_task_board_name`] = exBoardName;
    deal.linked_tasks[doneField] = existingTask.status === "done";
    if (canonicalKind === "legal_nda" || canonicalKind === "legal_pks") {
      deal.linked_tasks.legal_task_id = existingTask.id;
      deal.linked_tasks.legal_task_key = existingTask.key || existingTask.number_str || "Task";
      deal.linked_tasks.legal_task_status = existingTask.status;
      deal.linked_tasks.legal_task_done = existingTask.status === "done";
    }
    if (!deal.linked_tasks.board_statuses || typeof deal.linked_tasks.board_statuses !== "object") {
      deal.linked_tasks.board_statuses = {};
    }
    deal.linked_tasks.board_statuses[existingTask.id] = {
      task_id: existingTask.id,
      key: existingTask.key || existingTask.number_str || "Task",
      title: existingTask.title || "",
      status: existingTask.status,
      status_label: exStatusLabel,
      board_id: board?.id || existingTask.board_id || null,
      board_name: exBoardName,
      department: board?.department || existingTask.department || "",
      is_done: existingTask.status === "done",
      updated_at: nowIso,
    };
    broadcast?.({ type: "tasks:changed", task: existingTask });
    broadcast?.({ type: "boards:changed" });
    return { task: existingTask, created: false, prevAssigneeIds, canonicalKind, board };
  }

  const { number, key } = nextTaskKeyAndNumber(db);
  const initialProgress =
    targetStatus === "done"
      ? 100
      : targetStatus === "signing"
      ? 90
      : targetStatus === "in_review"
      ? 75
      : targetStatus === "in_progress"
      ? 40
      : 0;
  const requestorId = deal.sales_owner_id || opts.actorId || "user_admin1";
  const newTask: any = {
    id: `task_sales_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
    number,
    key,
    number_str: key,
    board_id: board.id,
    title,
    description: descHtml,
    status: targetStatus,
    priority: opts.priority || (canonicalKind === "escalation" ? "urgent" : "high"),
    deadline,
    assignee_ids: assigneeIds,
    assignee_id: assigneeIds[0] || null,
    requestor_id: requestorId,
    requestor_ids: [requestorId],
    creator_id: opts.actorId || deal.sales_owner_id || "user_admin1",
    department: board.department || "Sales",
    label_ids: [],
    checkpoints: buildDepartmentTaskCheckpoints(deal, canonicalKind, targetStatus, deadline),
    progress: initialProgress,
    completed_at: targetStatus === "done" ? nowIso : null,
    completed_by:
      targetStatus === "done" ? opts.actorId || deal.sales_owner_id || "user_admin1" : null,
    deadline_compliance:
      targetStatus === "done"
        ? deadline && new Date(nowIso) > new Date(deadline)
          ? "Overdue"
          : "On time"
        : deadline && new Date() > new Date(deadline)
        ? "Overdue"
        : "In Progress",
    sales_deal_id: deal.id,
    sales_task_kind: canonicalKind,
    created_at: nowIso,
    updated_at: nowIso,
  };

  db.tasks.unshift(newTask);
  const newStatusLabel = getBoardStatusLabel(db, board, targetStatus);
  const newBoardName = board?.name || board?.department || newTask.department || "Board";
  deal.linked_tasks[idField] = newTask.id;
  deal.linked_tasks[keyField] = newTask.key;
  deal.linked_tasks[`${canonicalKind}_task_status`] = targetStatus;
  deal.linked_tasks[`${canonicalKind}_task_status_label`] = newStatusLabel;
  deal.linked_tasks[`${canonicalKind}_task_board_id`] = board?.id || newTask.board_id || null;
  deal.linked_tasks[`${canonicalKind}_task_board_name`] = newBoardName;
  deal.linked_tasks[doneField] = targetStatus === "done";
  if (canonicalKind === "legal_nda" || canonicalKind === "legal_pks") {
    deal.linked_tasks.legal_task_id = newTask.id;
    deal.linked_tasks.legal_task_key = newTask.key;
    deal.linked_tasks.legal_task_status = targetStatus;
    deal.linked_tasks.legal_task_done = targetStatus === "done";
  }
  if (!deal.linked_tasks.board_statuses || typeof deal.linked_tasks.board_statuses !== "object") {
    deal.linked_tasks.board_statuses = {};
  }
  deal.linked_tasks.board_statuses[newTask.id] = {
    task_id: newTask.id,
    key: newTask.key,
    title: newTask.title || "",
    status: targetStatus,
    status_label: newStatusLabel,
    board_id: board?.id || newTask.board_id || null,
    board_name: newBoardName,
    department: board?.department || newTask.department || "",
    is_done: targetStatus === "done",
    updated_at: nowIso,
  };
  broadcast?.({ type: "tasks:changed", task: newTask });
  broadcast?.({ type: "boards:changed" });
  return { task: newTask, created: true, prevAssigneeIds: [], canonicalKind, board };
}

function notifyDepartmentTaskAssignment(
  deps: SalesPipelineDeps,
  params: {
    deal: any;
    task: any;
    board: any;
    canonicalKind: "next_action" | "legal_nda" | "legal_pks" | "finance" | "escalation";
    recipientIds: string[];
    actorUser?: any;
    created: boolean;
  }
) {
  const { db, createNotification } = deps;
  const { deal, task, board, canonicalKind, recipientIds, actorUser, created } = params;
  const settings = getSalesSettingsForPipeline(db, getDealPipelineId(deal));
  const uniqueRecipients = Array.from(new Set((recipientIds || []).filter(Boolean)));
  if (uniqueRecipients.length === 0) return;

  const users = getActiveHumanUsers(db);
  const actorName = actorUser?.name || "Tim Sales";
  const boardName = board?.name || board?.department || "Tugas";
  const taskKey = task?.key || task?.number_str || "Task";
  const company = deal.company_name || "Klien";
  const clientPic = deal.client_pic_name || "-";
  const product = deal.product_interest || "Solusi B2B";
  const dealValStr = formatRupiahNatural(deal.deal_value);
  const invAmtStr = formatRupiahNatural(deal.invoice_tracker?.amount || deal.deal_value);

  const kindMeta =
    canonicalKind === "legal_nda"
      ? {
          notifTitle: `${created ? "Tugas Baru" : "Pembaruan"} Legal NDA (${taskKey}): ${company}`,
          greetingTitle: `Permintaan Review & Pembuatan NDA — ${company}`,
          badgeLabel: `Board ${boardName} · NDA ${deal.legal_tracker?.nda?.draft_version || "v1.0"}`,
          badgeTone: "warn" as const,
          detailSnippet:
            deal.legal_tracker?.nda?.notes ||
            `Materi NDA untuk ${product} (PIC klien: ${clientPic}, estimasi ${dealValStr}).`,
          actionHint: `Card Tugas ${taskKey} sudah masuk ke Board ${boardName}. Klik untuk buka brief materi NDA.`,
        }
      : canonicalKind === "legal_pks"
      ? {
          notifTitle: `${created ? "Tugas Baru" : "Pembaruan"} Legal PKS (${taskKey}): ${company}`,
          greetingTitle: `Permintaan Review & Penyusunan PKS — ${company}`,
          badgeLabel: `Board ${boardName} · PKS ${deal.legal_tracker?.pks?.draft_version || "v1.0"}`,
          badgeTone: "warn" as const,
          detailSnippet:
            deal.legal_tracker?.pks?.notes ||
            `Materi PKS untuk ${product} senilai ${dealValStr} (PIC klien: ${clientPic}).`,
          actionHint: `Card Tugas ${taskKey} sudah masuk ke Board ${boardName}. Klik untuk buka brief materi PKS.`,
        }
      : canonicalKind === "finance"
      ? {
          notifTitle: `${created ? "Tugas Baru" : "Pembaruan"} Finance Invoice (${taskKey}): ${company}`,
          greetingTitle: `Permintaan Invoice & Penagihan — ${company}`,
          badgeLabel: `Board ${boardName} · ${invAmtStr}`,
          badgeTone: "warn" as const,
          detailSnippet:
            deal.invoice_tracker?.notes ||
            `${deal.invoice_tracker?.invoice_number ? `No. ${deal.invoice_tracker.invoice_number} · ` : ""}Tagihan ${invAmtStr} untuk ${product} (jatuh tempo ${formatShortDateNatural(
              deal.invoice_tracker?.due_date || task.deadline
            )}).`,
          actionHint: `Card Tugas ${taskKey} sudah masuk ke Board ${boardName}. Klik untuk lihat detail tagihan & PIC klien.`,
        }
      : {
          notifTitle: `Eskalasi Deal (${taskKey}): ${company}`,
          greetingTitle: `Eskalasi Deal Tertahan — ${company}`,
          badgeLabel: `Eskalasi · ${taskKey}`,
          badgeTone: "danger" as const,
          detailSnippet: deal.bottleneck_note || deal.next_action || "Perlu perhatian tim.",
          actionHint: `Card Tugas ${taskKey} memerlukan koordinasi segera.`,
        };

  for (const uid of uniqueRecipients) {
    const recUser = users.find((u: any) => u.user_id === uid);
    const firstName = String(recUser?.name || "Rekan Tim").split(" ")[0];
    const naturalMessage = `Halo ${firstName} 👋, ${actorName} baru saja menugaskan ${taskKey} ("${task.title}") di Board ${boardName} untuk ${company} (${clientPic} · ${product}). Detail materi: ${kindMeta.detailSnippet}`;

    if (settings.in_app_notif_enabled !== false) {
      createNotification({
        user_id: uid,
        title: kindMeta.notifTitle,
        body: naturalMessage,
        type: "sales_task_assigned",
        category: "tasks",
        actor_id: actorUser?.user_id || deal.sales_owner_id || CIRCLE_BOT_ID,
        task_id: task.id,
        deal_id: deal.id,
        company_name: company,
        link: `/tasks?task=${task.id}`,
      });
    }

    if (settings.assistant_dm_enabled !== false) {
      sendNaturalAssistantDm(deps, uid, {
        greetingTitle: kindMeta.greetingTitle,
        naturalMessage,
        deal,
        badgeLabel: kindMeta.badgeLabel,
        badgeTone: kindMeta.badgeTone,
        actionHint: kindMeta.actionHint,
        taskId: task.id,
        taskKey,
        taskTitle: task.title,
        ctaLabel: `Buka Card Tugas (${taskKey})`,
        ctaHref: `/tasks?task=${task.id}`,
      });
    }
  }
}

function buildHumanEscalationDmText(params: {
  firstName: string;
  company: string;
  valStr?: string;
  stageLabel?: string;
  clientPic?: string;
  priority?: string;
  reason?: string;
  customMessage?: string;
}): string {
  const firstName = String(params.firstName || "").trim() || "Bapak/Ibu";
  const custom = String(params.customMessage || "").trim();
  if (custom) {
    return custom.replace(/\{nama\}/gi, firstName);
  }

  const company = params.company || "klien ini";
  const valPart = params.valStr && params.valStr !== "Rp 0" ? ` (${params.valStr})` : "";
  const stageLabel = params.stageLabel || "proses berjalan";
  const prio = String(params.priority || "urgent").toLowerCase();
  const cleanReason = String(params.reason || "")
    .trim()
    .replace(/[.]+$/, "");
  const clientPic = String(params.clientPic || "").trim();
  const mentionsPic =
    Boolean(clientPic) && cleanReason.toLowerCase().includes(clientPic.toLowerCase());
  const picSuffix = clientPic && !mentionsPic ? ` (PIC klien: ${clientPic})` : "";

  const reasonParagraph = cleanReason
    ? `Kendalanya: ${cleanReason}${picSuffix}.`
    : `Saat ini deal-nya masih perlu tinjauan bersama${picSuffix}.`;

  if (prio === "urgent") {
    return [
      `Halo ${firstName}, izin minta bantuannya sebentar ya 🙏 Untuk deal ${company}${valPart} saat ini tertahan di tahap ${stageLabel} dan perlu penanganan cepat.`,
      reasonParagraph,
      `Mohon arahan atau bantuannya ya biar prosesnya bisa segera jalan lagi. Detail lengkapnya sudah saya lampirkan di kartu tugas di bawah ini.`,
    ].join("\n\n");
  }

  if (prio === "high") {
    return [
      `Halo ${firstName}, izin koordinasi sebentar ya terkait deal ${company}${valPart} yang sekarang ada di tahap ${stageLabel}.`,
      reasonParagraph,
      `Kalau ada waktu, mohon arahannya untuk langkah selanjutnya ya. Detail lengkapnya ada di kartu tugas di bawah ini 🙏`,
    ].join("\n\n");
  }

  return [
    `Halo ${firstName}, izin update dan minta masukan terkait deal ${company}${valPart} di tahap ${stageLabel}.`,
    reasonParagraph,
    `Detail lengkapnya sudah saya lampirkan di kartu tugas di bawah ya, mohon arahannya bila ada catatan tambahan 🙏`,
  ].join("\n\n");
}

function sendDirectEscalationDm(
  deps: SalesPipelineDeps,
  params: {
    deal: any;
    task: any;
    board: any;
    recipientIds: string[];
    actorUser: any;
    note?: string;
    customMessage?: string;
    created: boolean;
  }
): Array<{ user_id: string; name: string; conversation_id: string | null }> {
  const { db, broadcast, createNotification, sanitizeUser, ensureDirectDmConversation, isHumanWorkspaceUser } = deps;
  const { deal, task, recipientIds, actorUser, note, customMessage } = params;
  const actorId = String(actorUser?.user_id || "").trim();
  const actorName = String(actorUser?.name || "Tim Sales").trim() || "Tim Sales";
  const actorSafe = actorUser ? sanitizeUser(actorUser) : undefined;
  const humanUsers = getActiveHumanUsers(db);
  const validHumanSet = new Set(
    humanUsers
      .map((u: any) => u?.user_id)
      .filter((uid: string) => Boolean(uid) && (typeof isHumanWorkspaceUser !== "function" || isHumanWorkspaceUser(uid)))
  );

  const uniqueRecipients = Array.from(new Set((recipientIds || []).map((id) => String(id || "").trim()))).filter(
    (uid) => Boolean(uid) && validHumanSet.has(uid)
  );
  if (uniqueRecipients.length === 0) return [];

  if (!Array.isArray(db.messages)) db.messages = [];

  const taskKey = task?.key || task?.number_str || "Task";
  const company = deal.company_name || "Klien";
  const clientPic = deal.client_pic_name || "";
  const stageLabel = STAGE_LABEL_BY_ID[deal.stage] || deal.stage || "-";
  const valStr = formatRupiahNatural(deal.deal_value);
  const escalationReason = String(note || deal.bottleneck_note || deal.next_action || "").trim();
  const delivered: Array<{ user_id: string; name: string; conversation_id: string | null }> = [];

  for (const uid of uniqueRecipients) {
    const recUser = humanUsers.find((u: any) => u.user_id === uid);
    const recName = String(recUser?.name || "Pimpinan").trim() || "Pimpinan";
    const firstName = recName.split(/\s+/)[0] || "Bapak/Ibu";

    const dmText = buildHumanEscalationDmText({
      firstName,
      company,
      valStr,
      stageLabel,
      clientPic,
      priority: task?.priority,
      reason: escalationReason,
      customMessage,
    });

    let conv: any = null;
    if (actorId && uid !== actorId && typeof ensureDirectDmConversation === "function") {
      conv = ensureDirectDmConversation(actorId, uid);
    }

    if (conv) {
      const mems = Array.isArray(conv.member_ids)
        ? conv.member_ids
        : Array.isArray(conv.members)
        ? conv.members
        : [actorId, uid];
      const baseTs = Date.now();
      const textIso = new Date(baseTs).toISOString();
      const cardIso = new Date(baseTs + 1).toISOString();

      const textMsg = {
        id: `msg_escdm_${baseTs}_${crypto.randomBytes(3).toString("hex")}`,
        conversation_id: conv.id,
        sender_id: actorId,
        user_id: actorId,
        type: "text",
        text: dmText,
        attachments: [],
        mention_ids: [],
        created_at: textIso,
      };
      db.messages.push(textMsg);

      const cardMsg = {
        id: `msg_esctask_${baseTs + 1}_${crypto.randomBytes(3).toString("hex")}`,
        conversation_id: conv.id,
        sender_id: actorId,
        user_id: actorId,
        type: "task",
        task_id: task.id,
        task,
        text: `Eskalasi Deal (${taskKey}): ${task?.title || company}`,
        attachments: [],
        mention_ids: [],
        created_at: cardIso,
      };
      db.messages.push(cardMsg);

      conv.last_message_preview = `Eskalasi Deal: ${company}`;
      conv.last_message_at = cardIso;
      conv.reads = conv.reads || {};
      conv.reads[actorId] = Date.now();

      for (const msg of [textMsg, cardMsg]) {
        broadcast({
          type: "message:new",
          data: {
            ...msg,
            member_ids: mems,
            conversation_type: "dm",
            conversation_name: "",
            notified_user_ids: [uid],
          },
        });
      }
      broadcast({ type: "conversations:changed" });
    }

    createNotification({
      user_id: uid,
      title: `${actorName} butuh arahan: ${company}`,
      body: escalationReason
        ? `Deal ${company} (${taskKey}): ${escalationReason}`
        : `Deal ${company} (${valStr}) di tahap ${stageLabel} butuh tinjauan Anda.`,
      type: "sales_escalation_direct",
      category: "sales",
      actor_id: actorId || undefined,
      sender: actorSafe,
      task_id: task?.id || undefined,
      deal_id: deal.id,
      company_name: company,
      conversation_id: conv?.id || undefined,
      link: conv?.id ? `/messages/${conv.id}` : `/tasks?task=${task?.id || ""}`,
    });

    delivered.push({
      user_id: uid,
      name: recName,
      conversation_id: conv?.id || null,
    });
  }

  if (delivered.length > 0) {
    if (!Array.isArray(deal.activity_logs)) deal.activity_logs = [];
    const recipientNames = delivered.map((r) => r.name).join(", ");
    deal.activity_logs.unshift({
      id: `act_escdm_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      type: "deal_escalation_direct",
      text: `${actorName} mengirim eskalasi deal (${taskKey}) secara langsung ke ${recipientNames}.`,
      task_id: task?.id,
      task_key: taskKey,
      actor_id: actorId || undefined,
      actor_name: actorName,
      created_at: new Date().toISOString(),
    });
  }

  return delivered;
}

function syncAutoDepartmentTasksForDeal(
  deps: SalesPipelineDeps,
  deal: any,
  opts: {
    actorUser?: any;
    prevSnapshot?: {
      legalNdaPicId?: string;
      legalPksPicId?: string;
      financePicId?: string;
      legalPicProvided?: boolean;
      financePicProvided?: boolean;
    };
  } = {}
): Array<{ task: any; created: boolean; board: any; canonicalKind: string }> {
  const { db } = deps;
  const pipeSettings = getSalesSettingsForPipeline(db, getDealPipelineId(deal));
  if (!deal || deal.sync_task === false || pipeSettings?.auto_create_sales_tasks === false) {
    return [];
  }

  const results: Array<{ task: any; created: boolean; board: any; canonicalKind: string }> = [];
  const allTasks = Array.isArray(db.tasks) ? db.tasks : [];
  const hasActiveTask = (tid?: string | null) =>
    Boolean(tid && allTasks.some((t: any) => t && t.id === tid && !t.archived && !isTaskSalesTrashed(t)));

  // Legal NDA, Legal PKS, and Finance Invoice tasks are only created explicitly when Sales
  // clicks "Klik Buat Task ..." so broadcast invites are sent intentionally and never double-created.
  // If already assigned, keep their brief & status synced while preserving accepted PIC assignees.
  const shouldNda = hasActiveTask(deal.linked_tasks?.legal_nda_task_id);
  const shouldPks = hasActiveTask(deal.linked_tasks?.legal_pks_task_id);
  const shouldFinance = hasActiveTask(deal.linked_tasks?.finance_task_id);

  if (shouldNda) {
    const res = upsertSalesDealTask(deps, deal, "legal_nda", {
      actorId: opts.actorUser?.user_id,
      docType: "nda",
      syncStatus: true,
      preserveExistingAssignees: true,
    });
    results.push(res);
  }

  if (shouldPks) {
    const res = upsertSalesDealTask(deps, deal, "legal_pks", {
      actorId: opts.actorUser?.user_id,
      docType: "pks",
      syncStatus: true,
      preserveExistingAssignees: true,
    });
    results.push(res);
  }

  if (shouldFinance) {
    const res = upsertSalesDealTask(deps, deal, "finance", {
      actorId: opts.actorUser?.user_id,
      syncStatus: true,
      preserveExistingAssignees: true,
    });
    results.push(res);
  }

  return results;
}

export function syncSalesDealOnTaskStatusChange(
  db: Record<string, any>,
  task: any,
  actorUser: any,
  isDone: boolean,
  broadcast?: (payload: any) => void
) {
  if (!task || isTaskSalesTrashed(task) || !Array.isArray(db.sales_deals)) return null;
  const linkedDeal = findLinkedDealForTask(db, task);
  if (!linkedDeal) return null;

  const nowIso = new Date().toISOString();
  const today = todayIso();
  const actorId = actorUser?.user_id || task.completed_by || linkedDeal.sales_owner_id || "user_admin1";
  const actorName = actorUser?.name || "Tim";
  const taskKey = task.key || task.number_str || "Task";
  const taskBoard =
    (Array.isArray(db.boards) ? db.boards : []).find((b: any) => b && b.id === task.board_id) || null;
  const boardName = taskBoard?.name || taskBoard?.department || task.department || "Board";
  const boardDept = String(taskBoard?.department || task.department || "").trim();
  const statusKey = String(task.status || (isDone ? "done" : "todo"));
  const effectiveDone = Boolean(isDone || statusKey === "done");
  const statusLabel = getBoardStatusLabel(db, taskBoard, statusKey);

  if (!linkedDeal.linked_tasks || typeof linkedDeal.linked_tasks !== "object" || Array.isArray(linkedDeal.linked_tasks)) {
    linkedDeal.linked_tasks = {};
  }
  for (const k of ["next_action", "legal_nda", "legal_pks", "legal", "finance", "escalation"]) {
    if (linkedDeal.linked_tasks[`${k}_task_id`] === task.id) {
      linkedDeal.linked_tasks[`${k}_task_key`] = taskKey;
      linkedDeal.linked_tasks[`${k}_task_status`] = statusKey;
      linkedDeal.linked_tasks[`${k}_task_status_label`] = statusLabel;
      linkedDeal.linked_tasks[`${k}_task_board_id`] = task.board_id || null;
      linkedDeal.linked_tasks[`${k}_task_board_name`] = boardName;
      linkedDeal.linked_tasks[`${k}_task_done`] = effectiveDone;
    }
  }
  if (!linkedDeal.linked_tasks.board_statuses || typeof linkedDeal.linked_tasks.board_statuses !== "object") {
    linkedDeal.linked_tasks.board_statuses = {};
  }
  linkedDeal.linked_tasks.board_statuses[task.id] = {
    task_id: task.id,
    key: taskKey,
    title: task.title || "",
    status: statusKey,
    status_label: statusLabel,
    board_id: task.board_id || null,
    board_name: boardName,
    department: boardDept,
    is_done: effectiveDone,
    updated_at: nowIso,
  };

  // Sync Legal & Custom Document board statuses (including Signing -> Done) directly into tracker
  const resolvedTarget = resolveDocTargetForTask(linkedDeal, task);
  const targetMeta = resolvedTarget ? resolveSalesDocTargetMeta(linkedDeal, resolvedTarget, true) : null;
  let legalSyncedMsg = "";

  if (targetMeta?.isCustom && targetMeta.customDoc) {
    const cdoc = targetMeta.customDoc;
    cdoc.task_id = task.id;
    cdoc.task_key = taskKey;
    cdoc.task_status = statusKey;
    cdoc.task_status_label = statusLabel;
    cdoc.task_done = effectiveDone;
    if (targetMeta.team === "legal") {
      const prevDocStatus = String(cdoc.status || "not_started");
      let nextDocStatus = prevDocStatus;
      if (effectiveDone || statusKey === "done") nextDocStatus = "signed";
      else if (statusKey === "signing") nextDocStatus = "signing";
      else if (statusKey === "in_review") {
        nextDocStatus =
          prevDocStatus === "waiting_client" || prevDocStatus === "sent_to_client" ? prevDocStatus : "review";
      } else if (statusKey === "in_progress") {
        nextDocStatus = prevDocStatus === "negotiation" ? "negotiation" : "drafting";
      } else if (statusKey === "todo") {
        nextDocStatus = "not_started";
      }
      if (nextDocStatus !== prevDocStatus) {
        cdoc.status = nextDocStatus;
        cdoc.updated_at = today;
        if (nextDocStatus !== "not_started" && (!cdoc.started_at || prevDocStatus === "not_started")) {
          cdoc.started_at = today;
        }
        legalSyncedMsg = ` Status ${cdoc.title} di Sales Pipeline otomatis diperbarui menjadi ${LEGAL_STATUS_LABEL_MAP[nextDocStatus] || nextDocStatus}.`;
      }
    }
  } else {
    const isLegalBoardTask =
      resolvedTarget === "nda" ||
      resolvedTarget === "pks" ||
      boardDept.toLowerCase() === "legal";
    if (isLegalBoardTask) {
      const docTarget: "nda" | "pks" =
        resolvedTarget === "pks" ||
        task.sales_doc_type === "pks" ||
        /\bpks\b/i.test(String(task.title || ""))
          ? "pks"
          : "nda";
      const docObj = getSalesDocObject(linkedDeal, docTarget, true);
      const prevDocStatus = String(docObj.status || "not_started");
      let nextDocStatus = prevDocStatus;
      if (effectiveDone || statusKey === "done") {
        nextDocStatus = "signed";
      } else if (statusKey === "signing") {
        nextDocStatus = "signing";
      } else if (statusKey === "in_review") {
        nextDocStatus =
          prevDocStatus === "waiting_client" || prevDocStatus === "sent_to_client"
            ? prevDocStatus
            : "review";
      } else if (statusKey === "in_progress") {
        nextDocStatus = prevDocStatus === "negotiation" ? "negotiation" : "drafting";
      } else if (statusKey === "todo") {
        nextDocStatus = "not_started";
      }
      if (nextDocStatus !== prevDocStatus) {
        docObj.status = nextDocStatus;
        docObj.updated_at = today;
        if (nextDocStatus !== "not_started" && (!docObj.started_at || prevDocStatus === "not_started")) {
          docObj.started_at = today;
        }
        if (docTarget === "nda") linkedDeal.nda_status = nextDocStatus;
        else linkedDeal.pks_status = nextDocStatus;
        legalSyncedMsg = ` Status ${docTarget.toUpperCase()} di Sales Pipeline otomatis diperbarui menjadi ${LEGAL_STATUS_LABEL_MAP[nextDocStatus] || nextDocStatus}.`;
      }
    }
  }

  if (!Array.isArray(linkedDeal.activity_logs)) {
    linkedDeal.activity_logs = [];
  }

  linkedDeal.updated_at = nowIso;
  if (effectiveDone) {
    linkedDeal.last_contact_at = today;
    linkedDeal.last_followup_at = nowIso;
    const summaryText = `Card Tugas ${taskKey} ("${task.title}") di Board ${boardName} diselesaikan (Done) oleh ${actorName}.${legalSyncedMsg}`;
    linkedDeal.activity_logs.unshift({
      id: `act_tsync_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      type: "task_completed",
      text: summaryText,
      task_id: task.id,
      task_key: taskKey,
      actor_id: actorId,
      actor_name: actorName,
      created_at: nowIso,
    });
    if (!linkedDeal.last_note || !String(linkedDeal.last_note).includes(taskKey)) {
      linkedDeal.last_note = `✓ ${taskKey} selesai (${formatShortDateNatural(today)}): ${task.title}`;
    }
  } else {
    const prevWasDone = Boolean(task.completed_at === null && task.activity?.[0]?.action && String(task.activity[0].action).toLowerCase().includes("todo"));
    const summaryText = prevWasDone
      ? `Card Tugas ${taskKey} ("${task.title}") di Board ${boardName} dibuka kembali ke "${statusLabel}" oleh ${actorName}.${legalSyncedMsg}`
      : `Status Card Tugas ${taskKey} ("${task.title}") di Board ${boardName} diperbarui ke "${statusLabel}" oleh ${actorName}.${legalSyncedMsg}`;
    linkedDeal.activity_logs.unshift({
      id: `act_tsync_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      type: "task_status_changed",
      text: summaryText,
      task_id: task.id,
      task_key: taskKey,
      actor_id: actorId,
      actor_name: actorName,
      created_at: nowIso,
    });
  }

  broadcast?.({ type: "sales:changed", deal_id: linkedDeal.id });
  return linkedDeal;
}

export function syncSalesDealOnTaskLinkChange(
  db: Record<string, any>,
  task: any,
  actorUser: any,
  prevLinkUrl: string,
  broadcast?: (payload: any) => void
) {
  if (!task || isTaskSalesTrashed(task) || !Array.isArray(db.sales_deals)) return null;
  const linkedDeal = findLinkedDealForTask(db, task);
  if (!linkedDeal) return null;

  const nextLink = String(task.link_url || "").trim();
  const prevLink = String(prevLinkUrl || "").trim();
  if (nextLink === prevLink) return linkedDeal;

  const nowIso = new Date().toISOString();
  const actorId = actorUser?.user_id || linkedDeal.sales_owner_id || "user_admin1";
  const actorName = actorUser?.name || "Tim";
  const taskKey = task.key || task.number_str || "Task";
  const lt = linkedDeal.linked_tasks && typeof linkedDeal.linked_tasks === "object" ? linkedDeal.linked_tasks : {};

  const isNda =
    lt.legal_nda_task_id === task.id ||
    task.sales_task_kind === "legal_nda" ||
    (lt.legal_task_id === task.id && (task.sales_doc_type === "nda" || (!lt.legal_nda_task_id && task.sales_doc_type !== "pks")));
  const isPks =
    lt.legal_pks_task_id === task.id ||
    task.sales_task_kind === "legal_pks" ||
    (lt.legal_task_id === task.id && task.sales_doc_type === "pks");
  const isFinance =
    lt.finance_task_id === task.id ||
    task.sales_task_kind === "finance";

  const syncedTargets: string[] = [];
  const autoMovedToReview: string[] = [];
  const today = todayIso();

  if (isNda) {
    if (!linkedDeal.legal_tracker || typeof linkedDeal.legal_tracker !== "object") {
      linkedDeal.legal_tracker = {};
    }
    if (!linkedDeal.legal_tracker.nda || typeof linkedDeal.legal_tracker.nda !== "object") {
      linkedDeal.legal_tracker.nda = {};
    }
    linkedDeal.legal_tracker.nda.preview_url = nextLink;
    linkedDeal.legal_tracker.nda.preview_updated_at = nowIso;
    if (nextLink) {
      const curNdaStatus = String(linkedDeal.legal_tracker.nda.status || "not_started");
      if (!curNdaStatus || curNdaStatus === "not_started" || curNdaStatus === "drafting") {
        linkedDeal.legal_tracker.nda.status = "review";
        linkedDeal.legal_tracker.nda.updated_at = today;
        linkedDeal.legal_tracker.nda.started_at = linkedDeal.legal_tracker.nda.started_at || today;
        autoMovedToReview.push("NDA");
      }
    }
    syncedTargets.push("NDA");
  }

  if (isPks) {
    if (!linkedDeal.legal_tracker || typeof linkedDeal.legal_tracker !== "object") {
      linkedDeal.legal_tracker = {};
    }
    if (!linkedDeal.legal_tracker.pks || typeof linkedDeal.legal_tracker.pks !== "object") {
      linkedDeal.legal_tracker.pks = {};
    }
    linkedDeal.legal_tracker.pks.preview_url = nextLink;
    linkedDeal.legal_tracker.pks.preview_updated_at = nowIso;
    if (nextLink) {
      const curPksStatus = String(linkedDeal.legal_tracker.pks.status || "not_started");
      if (!curPksStatus || curPksStatus === "not_started" || curPksStatus === "drafting") {
        linkedDeal.legal_tracker.pks.status = "review";
        linkedDeal.legal_tracker.pks.updated_at = today;
        linkedDeal.legal_tracker.pks.started_at = linkedDeal.legal_tracker.pks.started_at || today;
        autoMovedToReview.push("PKS");
      }
    }
    syncedTargets.push("PKS");
  }

  if (isFinance) {
    if (!linkedDeal.invoice_tracker || typeof linkedDeal.invoice_tracker !== "object") {
      linkedDeal.invoice_tracker = {};
    }
    linkedDeal.invoice_tracker.preview_url = nextLink;
    linkedDeal.invoice_tracker.preview_updated_at = nowIso;
    syncedTargets.push("Invoice");
  }

  const customLinkTarget = resolveDocTargetForTask(linkedDeal, task);
  const customLinkMeta = customLinkTarget ? resolveSalesDocTargetMeta(linkedDeal, customLinkTarget, false) : null;
  if (customLinkMeta?.isCustom && customLinkMeta.customDoc) {
    customLinkMeta.customDoc.preview_url = nextLink;
    customLinkMeta.customDoc.preview_updated_at = nowIso;
    if (nextLink && customLinkMeta.team === "legal") {
      const curSt = String(customLinkMeta.customDoc.status || "not_started");
      if (!curSt || curSt === "not_started" || curSt === "drafting") {
        customLinkMeta.customDoc.status = "review";
        customLinkMeta.customDoc.updated_at = today;
        customLinkMeta.customDoc.started_at = customLinkMeta.customDoc.started_at || today;
        autoMovedToReview.push(customLinkMeta.label);
      }
    }
    syncedTargets.push(customLinkMeta.label);
  }

  linkedDeal.updated_at = nowIso;
  if (syncedTargets.length > 0) {
    if (!Array.isArray(linkedDeal.activity_logs)) {
      linkedDeal.activity_logs = [];
    }
    const targetLabel = syncedTargets.join(" & ");
    const reviewSuffix =
      autoMovedToReview.length > 0
        ? ` Status ${autoMovedToReview.join(" & ")} otomatis diperbarui ke Proses Review.`
        : "";
    const summaryText = nextLink
      ? `${actorName} melampirkan link Preview ${targetLabel} di Card Tugas ${taskKey}.${reviewSuffix}`
      : `${actorName} menghapus link Preview ${targetLabel} di Card Tugas ${taskKey}.`;
    linkedDeal.activity_logs.unshift({
      id: `act_tlink_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      type: "task_preview_link",
      text: summaryText,
      task_id: task.id,
      task_key: taskKey,
      preview_url: nextLink,
      actor_id: actorId,
      actor_name: actorName,
      created_at: nowIso,
    });
  }

  broadcast?.({ type: "sales:changed", deal_id: linkedDeal.id });
  return linkedDeal;
}

export function syncSalesDealOnTaskAssignmentChange(
  db: Record<string, any>,
  task: any,
  actorUser: any,
  decision: "accept" | "reject" | "unaccept" | "sync",
  broadcast?: (payload: any) => void
) {
  if (!task || isTaskSalesTrashed(task) || !Array.isArray(db.sales_deals)) return null;
  const linkedDeal = findLinkedDealForTask(db, task);
  if (!linkedDeal) return null;

  const nowIso = new Date().toISOString();
  const actorId = actorUser?.user_id || linkedDeal.sales_owner_id || "user_admin1";
  const actorName = actorUser?.name || "Anggota Tim";
  const taskKey = task.key || task.number_str || "Task";
  const lt = linkedDeal.linked_tasks && typeof linkedDeal.linked_tasks === "object" ? linkedDeal.linked_tasks : {};

  const isNda =
    lt.legal_nda_task_id === task.id ||
    task.sales_task_kind === "legal_nda" ||
    (lt.legal_task_id === task.id && (task.sales_doc_type === "nda" || (!lt.legal_nda_task_id && task.sales_doc_type !== "pks")));
  const isPks =
    lt.legal_pks_task_id === task.id ||
    task.sales_task_kind === "legal_pks" ||
    (lt.legal_task_id === task.id && task.sales_doc_type === "pks");
  const isFinance =
    lt.finance_task_id === task.id ||
    task.sales_task_kind === "finance";

  const activeAssigneeIds: string[] = Array.from(
    new Set(
      [
        ...(Array.isArray(task.assignee_ids) ? task.assignee_ids : []),
        ...(task.assignee_id ? [task.assignee_id] : []),
      ]
        .map((id: any) => String(id || "").trim())
        .filter(Boolean)
    )
  );

  const targets: string[] = [];
  if (isNda) {
    if (!linkedDeal.legal_tracker || typeof linkedDeal.legal_tracker !== "object") linkedDeal.legal_tracker = {};
    if (!linkedDeal.legal_tracker.nda || typeof linkedDeal.legal_tracker.nda !== "object") linkedDeal.legal_tracker.nda = {};
    linkedDeal.legal_tracker.nda.pic_user_ids = activeAssigneeIds;
    linkedDeal.legal_tracker.nda.pic_user_id = activeAssigneeIds[0] || "";
    targets.push("NDA");
  }
  if (isPks) {
    if (!linkedDeal.legal_tracker || typeof linkedDeal.legal_tracker !== "object") linkedDeal.legal_tracker = {};
    if (!linkedDeal.legal_tracker.pks || typeof linkedDeal.legal_tracker.pks !== "object") linkedDeal.legal_tracker.pks = {};
    linkedDeal.legal_tracker.pks.pic_user_ids = activeAssigneeIds;
    linkedDeal.legal_tracker.pks.pic_user_id = activeAssigneeIds[0] || "";
    targets.push("PKS");
  }
  if (isFinance) {
    if (!linkedDeal.invoice_tracker || typeof linkedDeal.invoice_tracker !== "object") linkedDeal.invoice_tracker = {};
    linkedDeal.invoice_tracker.pic_finance_ids = activeAssigneeIds;
    linkedDeal.invoice_tracker.pic_finance_id = activeAssigneeIds[0] || "";
    targets.push("Invoice");
  }

  const customAssignTarget = resolveDocTargetForTask(linkedDeal, task);
  const customAssignMeta = customAssignTarget ? resolveSalesDocTargetMeta(linkedDeal, customAssignTarget, false) : null;
  if (customAssignMeta?.isCustom && customAssignMeta.customDoc) {
    if (customAssignMeta.team === "finance") {
      customAssignMeta.customDoc.pic_finance_ids = activeAssigneeIds;
      customAssignMeta.customDoc.pic_finance_id = activeAssigneeIds[0] || "";
    } else {
      customAssignMeta.customDoc.pic_user_ids = activeAssigneeIds;
      customAssignMeta.customDoc.pic_user_id = activeAssigneeIds[0] || "";
    }
    targets.push(customAssignMeta.label);
  }

  linkedDeal.updated_at = nowIso;
  if (targets.length > 0 && (decision === "accept" || decision === "reject" || decision === "unaccept")) {
    if (!Array.isArray(linkedDeal.activity_logs)) linkedDeal.activity_logs = [];
    const targetLabel = targets.join(" & ");
    const summaryText =
      decision === "accept"
        ? `${actorName} menerima penugasan ${targetLabel} pada Card Tugas ${taskKey}.`
        : decision === "unaccept"
        ? `${actorName} membatalkan penerimaan tugas ${targetLabel} (${taskKey}) — dibuka kembali untuk tim.`
        : `${actorName} menolak penugasan ${targetLabel} pada Card Tugas ${taskKey}.`;
    linkedDeal.activity_logs.unshift({
      id: `act_tresp_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      type:
        decision === "accept"
          ? "task_assignment_accepted"
          : decision === "unaccept"
          ? "task_assignment_unaccepted"
          : "task_assignment_rejected",
      text: summaryText,
      task_id: task.id,
      task_key: taskKey,
      actor_id: actorId,
      actor_name: actorName,
      created_at: nowIso,
    });
  }

  broadcast?.({ type: "sales:changed", deal_id: linkedDeal.id });
  return linkedDeal;
}

function normalizeSalesSettingsObject(raw: any = {}) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    ...DEFAULT_SALES_SETTINGS,
    ...src,
    custom_bottlenecks: Array.isArray(src.custom_bottlenecks)
      ? src.custom_bottlenecks
      : [],
    stage_max_days: {
      ...DEFAULT_SALES_SETTINGS.stage_max_days,
      ...(src.stage_max_days || {}),
    },
    invoice_reminder_days: {
      ...DEFAULT_SALES_SETTINGS.invoice_reminder_days,
      ...(src.invoice_reminder_days || {}),
    },
    client_cycle_days: {
      ...DEFAULT_SALES_SETTINGS.client_cycle_days,
      ...(src.client_cycle_days || {}),
    },
    auto_report_schedule: {
      ...DEFAULT_SALES_SETTINGS.auto_report_schedule,
      ...(src.auto_report_schedule || {}),
      include_sections: {
        ...DEFAULT_SALES_SETTINGS.auto_report_schedule.include_sections,
        ...(src.auto_report_schedule?.include_sections || {}),
      },
    },
  };
}

export function getSalesSettingsForPipeline(db: Record<string, any>, pipelineId = "default") {
  const pid = String(pipelineId || "default").trim() || "default";
  if (!db.sales_settings || typeof db.sales_settings !== "object") {
    db.sales_settings = normalizeSalesSettingsObject({});
  }
  if (!db.sales_pipeline_settings || typeof db.sales_pipeline_settings !== "object" || Array.isArray(db.sales_pipeline_settings)) {
    db.sales_pipeline_settings = {};
  }
  if (pid === "default") {
    db.sales_settings = normalizeSalesSettingsObject(db.sales_settings);
    db.sales_pipeline_settings.default = db.sales_settings;
    return db.sales_settings;
  }
  if (!db.sales_pipeline_settings[pid] || typeof db.sales_pipeline_settings[pid] !== "object") {
    const baseClone = JSON.parse(JSON.stringify(normalizeSalesSettingsObject(db.sales_settings)));
    baseClone.custom_bottlenecks = [];
    if (baseClone.auto_report_schedule) {
      baseClone.auto_report_schedule.last_sent_at = null;
      baseClone.auto_report_schedule.last_sent_date = null;
    }
    db.sales_pipeline_settings[pid] = baseClone;
  } else {
    db.sales_pipeline_settings[pid] = normalizeSalesSettingsObject(db.sales_pipeline_settings[pid]);
  }
  return db.sales_pipeline_settings[pid];
}

function ensureSalesCollections(db: Record<string, any>) {
  if (!Array.isArray(db.sales_deals)) db.sales_deals = [];
  if (!Array.isArray(db.sales_reminder_logs)) db.sales_reminder_logs = [];
  if (!Array.isArray(db.deleted_sales_deal_ids)) db.deleted_sales_deal_ids = [];
  ensureSalesPipelines(db);
  if (!db.sales_settings || typeof db.sales_settings !== "object") {
    db.sales_settings = normalizeSalesSettingsObject({});
  } else {
    db.sales_settings = normalizeSalesSettingsObject(db.sales_settings);
  }
  if (!db.sales_pipeline_settings || typeof db.sales_pipeline_settings !== "object" || Array.isArray(db.sales_pipeline_settings)) {
    db.sales_pipeline_settings = {};
  }
  db.sales_pipeline_settings.default = db.sales_settings;

  // Ensure default report recipients include managers/leaders if none selected yet
  if (
    !Array.isArray(db.sales_settings.auto_report_schedule?.recipient_ids) ||
    db.sales_settings.auto_report_schedule.recipient_ids.length === 0
  ) {
    const defaultLeaders = (db.users || []).filter((u: any) => {
      if (!u || u.is_bot || u.role === "assistant" || u.status === "suspended" || u.status === "deleted") return false;
      const c = classifyUserSalesRole(u);
      return c.persona === "leader" || c.persona === "admin";
    });
    if (defaultLeaders.length > 0) {
      db.sales_settings.auto_report_schedule.recipient_ids = defaultLeaders.slice(0, 4).map((u: any) => u.user_id);
    }
  }

  // Upgrade seed to v2 with 8 diverse, realistic B2B client simulations across all stages & cases
  // Only apply demo seed to the default legacy room (never to newly created tenant rooms)
  if (!db.workspace) db.workspace = {};
  if (!db.workspace.legal_finance_sales_access_migrated_v1) {
    if (Array.isArray(db.users)) {
      for (const u of db.users) {
        if (!u || u.is_bot || u.role === "assistant" || u.status === "deleted") continue;
        if (String(u.role || "").toLowerCase() === "super_admin") continue;
        const bucket = resolveSalesTeamBucket(u);
        if (bucket === "legal" || bucket === "finance") {
          u.can_access_sales = false;
        }
      }
    }
    db.workspace.legal_finance_sales_access_migrated_v1 = true;
  }
  const isNonDefaultRoom = Boolean(db.workspace.slug && db.workspace.slug !== "asli-workspace");
  if (isNonDefaultRoom) {
    db.workspace.sales_pipeline_seeded = true;
    db.workspace.sales_pipeline_seeded_v2 = true;
    return;
  }
  const onlyOldSeed =
    db.sales_deals.length <= 3 &&
    db.sales_deals.every((d: any) => String(d?.id || "").startsWith("sdeal_seed_"));

  const hasDeletedDeals = Array.isArray(db.deleted_sales_deal_ids) && db.deleted_sales_deal_ids.length > 0;
  if (!db.workspace.sales_pipeline_seeded_v2 && !hasDeletedDeals && (db.sales_deals.length === 0 || onlyOldSeed)) {
    db.workspace.sales_pipeline_seeded = true;
    db.workspace.sales_pipeline_seeded_v2 = true;

    const humanUsers = (db.users || []).filter(
      (u: any) => u && !u.is_bot && u.role !== "assistant" && u.status !== "deleted"
    );
    const salesUsers = humanUsers.filter((u: any) =>
      /sales|business|marketing|commercial/i.test(`${u.department || ""} ${u.job_title || ""}`)
    );
    const owner1 = salesUsers[0]?.user_id || humanUsers[0]?.user_id || "user_admin1";
    const owner2 = salesUsers[1]?.user_id || humanUsers[1]?.user_id || owner1;
    const legalUser =
      humanUsers.find((u: any) => /legal|hukum|hr|admin/i.test(`${u.department || ""} ${u.job_title || ""}`)) ||
      humanUsers[0];
    const financeUser =
      humanUsers.find((u: any) => /finance|keuangan|accounting|admin/i.test(`${u.department || ""} ${u.job_title || ""}`)) ||
      humanUsers[0];
    const legalId = legalUser?.user_id || owner1;
    const financeId = financeUser?.user_id || owner1;

    const nowIso = new Date().toISOString();
    const today = todayIso();

    const seededDeals = [
      // CASE 1: NDA Tertahan 11 Hari di Legal Klien (Bottleneck Legal + Eskalasi H+10 + Follow-Up Hari Ini)
      {
        id: "sdeal_seed_1",
        company_name: "PT Bank Nusantara Digital Tbk",
        client_pic_name: "Bpk. Hendra Wijaya (VP IT Security)",
        client_pic_phone: "6281288990011",
        client_pic_email: "hendra.wijaya@banknusantara.co.id",
        sales_owner_id: owner1,
        product_interest: "Enterprise e-KYC & Biometric Verification API",
        deal_value: 480000000,
        stage: "nda",
        is_nurture: false,
        stage_entered_at: addDaysIso(today, -11),
        last_contact_at: addDaysIso(today, -3),
        next_action: "Follow up paraf draf NDA v2.0 ke Legal klien & jadwalkan kickoff sandbox POC",
        next_action_date: today,
        reminder_config: {
          enabled: true,
          remind_before_days: 0,
          repeat_every_days: 3,
          custom_reminder_date: today,
          channels: { in_app: true, assistant_dm: true },
        },
        bottleneck_type: "waiting_legal",
        bottleneck_note: "NDA sudah 11 hari di Legal klien, menunggu persetujuan klausul retensi data ISO 27001",
        last_note: "Draf NDA v2.0 sudah disesuaikan oleh Legal Internal, sekarang posisi bola di Legal Bank Nusantara.",
        lost_reason: "",
        recheck_date: null,
        legal_tracker: {
          nda: {
            status: "review",
            draft_version: "v2.0",
            last_position: "client",
            pic_user_id: legalId,
            started_at: addDaysIso(today, -11),
            updated_at: addDaysIso(today, -2),
            custom_followup_date: today,
            notes: "Revisi pasal 4 kerahasiaan data nasabah sedang direview VP Legal klien (H+11).",
          },
          pks: {
            status: "not_started",
            draft_version: "v1.0",
            last_position: "us",
            pic_user_id: legalId,
            started_at: null,
            updated_at: null,
            custom_followup_date: null,
            notes: "",
          },
        },
        invoice_tracker: {
          invoice_number: "",
          amount: 480000000,
          status: "not_sent",
          sent_date: null,
          due_date: null,
          paid_date: null,
          pic_finance_id: financeId,
          custom_followup_date: null,
          notes: "",
        },
        client_lifecycle: {
          contract_start: null,
          contract_end: null,
          next_checkin_date: null,
          next_upsell_date: null,
          renewal_date: null,
          upsell_potential_value: 0,
          notes: "",
        },
        linked_tasks: {},
        stage_history: [
          {
            from_stage: "qualification",
            to_stage: "nda",
            days_in_prev_stage: 4,
            changed_by: owner1,
            changed_at: `${addDaysIso(today, -11)}T09:00:00.000Z`,
            note: "Kebutuhan 150.000 transaksi/bulan tervalidasi, masuk proses NDA.",
          },
        ],
        activity_logs: [
          {
            id: "act_seed_1",
            type: "note",
            text: "Mengirimkan draf NDA v2.0 ke Pak Hendra dan tim Legal Bank Nusantara.",
            actor_id: owner1,
            created_at: `${addDaysIso(today, -2)}T10:30:00.000Z`,
          },
        ],
        created_at: `${addDaysIso(today, -18)}T08:00:00.000Z`,
        updated_at: nowIso,
      },

      // CASE 2: Tagihan Invoice Terlambat H+6 (Bottleneck Finance Overdue + Follow-up Terlewat 2 Hari)
      {
        id: "sdeal_seed_2",
        company_name: "PT Sinar Logistik Mandiri",
        client_pic_name: "Ibu Rina Kartika (Head of Procurement)",
        client_pic_phone: "6281377665544",
        client_pic_email: "rina.kartika@sinarlogistik.id",
        sales_owner_id: owner1,
        product_interest: "Paket Biometric Driver Onboarding & Liveness Detection",
        deal_value: 145000000,
        stage: "po_invoice",
        is_nurture: false,
        stage_entered_at: addDaysIso(today, -16),
        last_contact_at: addDaysIso(today, -4),
        next_action: "Tagih jadwal pembayaran INV/ASLI/2026/041 & konfirmasi bukti potong PPh 23",
        next_action_date: addDaysIso(today, -2),
        reminder_config: {
          enabled: true,
          remind_before_days: 1,
          repeat_every_days: 3,
          custom_reminder_date: today,
          channels: { in_app: true, assistant_dm: true },
        },
        bottleneck_type: "invoice_overdue",
        bottleneck_note: "Tagihan melewati jatuh tempo 6 hari, menunggu persetujuan batch transfer Finance klien",
        last_note: "PKS sudah ditandatangani lengkap, invoice asli sudah diterima bagian AP klien.",
        lost_reason: "",
        recheck_date: null,
        legal_tracker: {
          nda: {
            status: "signed",
            draft_version: "Final",
            last_position: "us",
            pic_user_id: legalId,
            started_at: addDaysIso(today, -32),
            updated_at: addDaysIso(today, -27),
            custom_followup_date: null,
            notes: "NDA selesai ditandatangani kedua belah pihak.",
          },
          pks: {
            status: "signed",
            draft_version: "Final",
            last_position: "us",
            pic_user_id: legalId,
            started_at: addDaysIso(today, -22),
            updated_at: addDaysIso(today, -16),
            custom_followup_date: null,
            notes: "Kontrak PKS tahunan sudah ditandatangani.",
          },
        },
        invoice_tracker: {
          invoice_number: "INV/ASLI/2026/041",
          amount: 145000000,
          status: "overdue",
          sent_date: addDaysIso(today, -20),
          due_date: addDaysIso(today, -6),
          paid_date: null,
          pic_finance_id: financeId,
          custom_followup_date: today,
          notes: "Tagihan sudah lewat 6 hari dari jatuh tempo, perlu follow-up Finance & Sales bersama.",
        },
        client_lifecycle: {
          contract_start: null,
          contract_end: null,
          next_checkin_date: null,
          next_upsell_date: null,
          renewal_date: null,
          upsell_potential_value: 0,
          notes: "",
        },
        linked_tasks: {},
        stage_history: [],
        activity_logs: [],
        created_at: `${addDaysIso(today, -35)}T08:00:00.000Z`,
        updated_at: nowIso,
      },

      // CASE 3: Kontrak PKS Sedang Direview di Legal Internal (Posisi Di Internal · H+6)
      {
        id: "sdeal_seed_3",
        company_name: "PT Medika Sehat Sentosa",
        client_pic_name: "dr. Budi Santoso, MARS (Direktur Operasional)",
        client_pic_phone: "6281199887766",
        client_pic_email: "budi.santoso@medikasehat.co.id",
        sales_owner_id: owner2,
        product_interest: "Verifikasi Identitas Pasien & Tanda Tangan Digital Rekam Medis",
        deal_value: 420000000,
        stage: "pks",
        is_nurture: false,
        stage_entered_at: addDaysIso(today, -6),
        last_contact_at: addDaysIso(today, -2),
        next_action: "Finalisasi review klausul SLA 99.9% di draf PKS v2.1 bersama tim Legal Internal",
        next_action_date: today,
        reminder_config: {
          enabled: true,
          remind_before_days: 0,
          repeat_every_days: 3,
          custom_reminder_date: today,
          channels: { in_app: true, assistant_dm: true },
        },
        bottleneck_type: "waiting_legal",
        bottleneck_note: "Draf PKS v2.1 sedang direview tim Legal Internal terkait klausul penalti downtime",
        last_note: "Harga dan kuota tahunan sudah sepakat, tinggal paraf draf PKS final minggu ini.",
        lost_reason: "",
        recheck_date: null,
        legal_tracker: {
          nda: {
            status: "signed",
            draft_version: "Final",
            last_position: "us",
            pic_user_id: legalId,
            started_at: addDaysIso(today, -28),
            updated_at: addDaysIso(today, -22),
            custom_followup_date: null,
            notes: "NDA selesai.",
          },
          pks: {
            status: "review",
            draft_version: "v2.1",
            last_position: "us",
            pic_user_id: legalId,
            started_at: addDaysIso(today, -6),
            updated_at: addDaysIso(today, -1),
            custom_followup_date: today,
            notes: "Posisi dokumen di Legal Internal untuk pengecekan lampiran tarif tiering.",
          },
        },
        invoice_tracker: {
          invoice_number: "",
          amount: 420000000,
          status: "not_sent",
          sent_date: null,
          due_date: null,
          paid_date: null,
          pic_finance_id: financeId,
          custom_followup_date: null,
          notes: "",
        },
        client_lifecycle: {
          contract_start: null,
          contract_end: null,
          next_checkin_date: null,
          next_upsell_date: null,
          renewal_date: null,
          upsell_potential_value: 0,
          notes: "",
        },
        linked_tasks: {},
        stage_history: [],
        activity_logs: [],
        created_at: `${addDaysIso(today, -30)}T08:00:00.000Z`,
        updated_at: nowIso,
      },

      // CASE 4: Proposal & Negosiasi Harga (Proposal Terkirim H+4 · NDA Berjalan Paralel)
      {
        id: "sdeal_seed_4",
        company_name: "PT FinTech Karya Bersama",
        client_pic_name: "Bpk. Kevin Tanuwijaya (CTO)",
        client_pic_phone: "6281566778899",
        client_pic_email: "kevin@fintechkarya.id",
        sales_owner_id: owner1,
        product_interest: "OCR KTP, Face Match & Income Verification API",
        deal_value: 265000000,
        stage: "proposal_negotiation",
        is_nurture: false,
        stage_entered_at: addDaysIso(today, -4),
        last_contact_at: addDaysIso(today, -1),
        next_action: "Follow up H+4 proposal harga tiering & kirim simulasi diskon komitmen tahunan",
        next_action_date: addDaysIso(today, 1),
        reminder_config: {
          enabled: true,
          remind_before_days: 1,
          repeat_every_days: 3,
          custom_reminder_date: addDaysIso(today, 1),
          channels: { in_app: true, assistant_dm: true },
        },
        bottleneck_type: "budget_approval",
        bottleneck_note: "Klien meminta opsi pembayaran per kuartal untuk paket komitmen 1 tahun",
        last_note: "Hasil POC sangat memuaskan (akurasi 99.4%), saat ini negosiasi skema pembayaran dengan CFO klien.",
        lost_reason: "",
        recheck_date: null,
        legal_tracker: {
          nda: {
            status: "signed",
            draft_version: "Final",
            last_position: "us",
            pic_user_id: legalId,
            started_at: addDaysIso(today, -19),
            updated_at: addDaysIso(today, -14),
            custom_followup_date: null,
            notes: "NDA sudah ditandatangani sebelum POC.",
          },
          pks: {
            status: "drafting",
            draft_version: "v1.0",
            last_position: "us",
            pic_user_id: legalId,
            started_at: addDaysIso(today, -2),
            updated_at: addDaysIso(today, -1),
            custom_followup_date: addDaysIso(today, 2),
            notes: "Draf awal PKS disiapkan paralel sambil menunggu finalisasi angka proposal.",
          },
        },
        invoice_tracker: {
          invoice_number: "",
          amount: 265000000,
          status: "not_sent",
          sent_date: null,
          due_date: null,
          paid_date: null,
          pic_finance_id: financeId,
          custom_followup_date: null,
          notes: "",
        },
        client_lifecycle: {
          contract_start: null,
          contract_end: null,
          next_checkin_date: null,
          next_upsell_date: null,
          renewal_date: null,
          upsell_potential_value: 0,
          notes: "",
        },
        linked_tasks: {},
        stage_history: [],
        activity_logs: [],
        created_at: `${addDaysIso(today, -22)}T08:00:00.000Z`,
        updated_at: nowIso,
      },

      // CASE 5: POC / Uji Coba Teknis Berjalan Lancar
      {
        id: "sdeal_seed_5",
        company_name: "PT Agro Pangan Lestari",
        client_pic_name: "Ibu Maya Sari (VP Digital Transformation)",
        client_pic_phone: "6281234567890",
        client_pic_email: "maya.sari@agropangan.co.id",
        sales_owner_id: owner2,
        product_interest: "Farmer KYC & Digital Contract Signing Suite",
        deal_value: 190000000,
        stage: "poc",
        is_nurture: false,
        stage_entered_at: addDaysIso(today, -5),
        last_contact_at: addDaysIso(today, -1),
        next_action: "Evaluasi hasil uji coba 500 sampel data petani bersama tim engineer klien",
        next_action_date: addDaysIso(today, 2),
        reminder_config: {
          enabled: true,
          remind_before_days: 1,
          repeat_every_days: 0,
          custom_reminder_date: addDaysIso(today, 2),
          channels: { in_app: true, assistant_dm: true },
        },
        bottleneck_type: "none",
        bottleneck_note: "",
        last_note: "API key sandbox sudah diintegrasikan ke aplikasi mobile lapangan klien.",
        lost_reason: "",
        recheck_date: null,
        legal_tracker: {
          nda: {
            status: "signed",
            draft_version: "Final",
            last_position: "us",
            pic_user_id: legalId,
            started_at: addDaysIso(today, -12),
            updated_at: addDaysIso(today, -7),
            custom_followup_date: null,
            notes: "NDA sudah aktif.",
          },
          pks: {
            status: "not_started",
            draft_version: "v1.0",
            last_position: "us",
            pic_user_id: legalId,
            started_at: null,
            updated_at: null,
            custom_followup_date: null,
            notes: "",
          },
        },
        invoice_tracker: {
          invoice_number: "",
          amount: 190000000,
          status: "not_sent",
          sent_date: null,
          due_date: null,
          paid_date: null,
          pic_finance_id: financeId,
          custom_followup_date: null,
          notes: "",
        },
        client_lifecycle: {
          contract_start: null,
          contract_end: null,
          next_checkin_date: null,
          next_upsell_date: null,
          renewal_date: null,
          upsell_potential_value: 0,
          notes: "",
        },
        linked_tasks: {},
        stage_history: [],
        activity_logs: [],
        created_at: `${addDaysIso(today, -15)}T08:00:00.000Z`,
        updated_at: nowIso,
      },

      // CASE 6: Lead Inbound Belum Balas 11 Hari -> Otomatis Masuk Siklus Nurture
      {
        id: "sdeal_seed_6",
        company_name: "PT Retailindo Pratama Jaya",
        client_pic_name: "Bpk. Denny Kurniawan (General Manager HRIS)",
        client_pic_phone: "6281788991122",
        client_pic_email: "denny.k@retailindo.co.id",
        sales_owner_id: owner2,
        product_interest: "Automated Employee Background & Identity Check",
        deal_value: 95000000,
        stage: "lead",
        is_nurture: true,
        stage_entered_at: addDaysIso(today, -12),
        last_contact_at: addDaysIso(today, -11),
        next_action: "Kirim studi kasus efisiensi rekrutmen ritel & sapa ulang di siklus Nurture",
        next_action_date: addDaysIso(today, 5),
        reminder_config: {
          enabled: true,
          remind_before_days: 1,
          repeat_every_days: 7,
          custom_reminder_date: addDaysIso(today, 5),
          channels: { in_app: true, assistant_dm: true },
        },
        bottleneck_type: "client_slow_response",
        bottleneck_note: "Sudah dihubungi di H+2, H+5, dan H+10 belum merespons, masuk siklus Nurture",
        last_note: "Lead dari form website, sempat minta brosur harga namun belum menentukan jadwal discovery call.",
        lost_reason: "",
        recheck_date: addDaysIso(today, 14),
        legal_tracker: {
          nda: {
            status: "not_started",
            draft_version: "v1.0",
            last_position: "us",
            pic_user_id: legalId,
            started_at: null,
            updated_at: null,
            custom_followup_date: null,
            notes: "",
          },
          pks: {
            status: "not_started",
            draft_version: "v1.0",
            last_position: "us",
            pic_user_id: legalId,
            started_at: null,
            updated_at: null,
            custom_followup_date: null,
            notes: "",
          },
        },
        invoice_tracker: {
          invoice_number: "",
          amount: 95000000,
          status: "not_sent",
          sent_date: null,
          due_date: null,
          paid_date: null,
          pic_finance_id: financeId,
          custom_followup_date: null,
          notes: "",
        },
        client_lifecycle: {
          contract_start: null,
          contract_end: null,
          next_checkin_date: null,
          next_upsell_date: null,
          renewal_date: null,
          upsell_potential_value: 0,
          notes: "",
        },
        linked_tasks: {},
        stage_history: [],
        activity_logs: [],
        created_at: `${addDaysIso(today, -12)}T08:00:00.000Z`,
        updated_at: nowIso,
      },

      // CASE 7: Closed Won (Klien Aktif — Jadwal Check-In 30H Besok, Upsell 60H, & Renewal H-45)
      {
        id: "sdeal_seed_7",
        company_name: "PT Bank Mega Sejahtera Tbk",
        client_pic_name: "Bpk. Arif Budiman (SVP Digital Banking)",
        client_pic_phone: "6281122334455",
        client_pic_email: "arif.budiman@bankmegasejahtera.co.id",
        sales_owner_id: owner1,
        product_interest: "Dedicated Fraud Prevention, Liveness & OCR Suite",
        deal_value: 540000000,
        stage: "closed_won",
        is_nurture: false,
        stage_entered_at: addDaysIso(today, -320),
        last_contact_at: addDaysIso(today, -14),
        next_action: "Sapa rutin Check-in 30 hari, presentasi modul Upsell E-Meterai & persiapan Renewal H-45",
        next_action_date: addDaysIso(today, 1),
        reminder_config: {
          enabled: true,
          remind_before_days: 1,
          repeat_every_days: 0,
          custom_reminder_date: addDaysIso(today, 1),
          channels: { in_app: true, assistant_dm: true },
        },
        bottleneck_type: "none",
        bottleneck_note: "",
        last_note: "Trafik verifikasi tumbuh 40% di kuartal ini, klien tertarik menambah kuota & fitur tanda tangan digital.",
        lost_reason: "",
        recheck_date: null,
        legal_tracker: {
          nda: {
            status: "signed",
            draft_version: "Final",
            last_position: "us",
            pic_user_id: legalId,
            started_at: addDaysIso(today, -350),
            updated_at: addDaysIso(today, -345),
            custom_followup_date: null,
            notes: "Lengkap",
          },
          pks: {
            status: "signed",
            draft_version: "Final",
            last_position: "us",
            pic_user_id: legalId,
            started_at: addDaysIso(today, -335),
            updated_at: addDaysIso(today, -320),
            custom_followup_date: null,
            notes: "Kontrak tahunan berjalan, akan diperpanjang dalam 45 hari.",
          },
        },
        invoice_tracker: {
          invoice_number: "INV/ASLI/2026/019",
          amount: 540000000,
          status: "paid",
          sent_date: addDaysIso(today, -318),
          due_date: addDaysIso(today, -304),
          paid_date: addDaysIso(today, -306),
          pic_finance_id: financeId,
          custom_followup_date: null,
          notes: "Lunas tepat waktu.",
        },
        client_lifecycle: {
          contract_start: addDaysIso(today, -320),
          contract_end: addDaysIso(today, 45),
          next_checkin_date: addDaysIso(today, 1),
          next_upsell_date: addDaysIso(today, 4),
          renewal_date: addDaysIso(today, 45),
          upsell_potential_value: 180000000,
          notes: "Peluang Upsell Rp 180.000.000 untuk modul Digital Signature di 45 cabang daerah.",
        },
        linked_tasks: {},
        stage_history: [],
        activity_logs: [],
        created_at: `${addDaysIso(today, -350)}T08:00:00.000Z`,
        updated_at: nowIso,
      },

      // CASE 8: Closed Lost (Batal Sementara dengan Alasan Wajib & Jadwal Cek Ulang 90 Hari)
      {
        id: "sdeal_seed_8",
        company_name: "PT Trans Maritim Indonesia",
        client_pic_name: "Bpk. Surya Darmawan (Head of IT Infrastructure)",
        client_pic_phone: "6281677889900",
        client_pic_email: "surya.darmawan@transmaritim.co.id",
        sales_owner_id: owner2,
        product_interest: "Port Access Biometric & Crew Verification System",
        deal_value: 210000000,
        stage: "closed_lost",
        is_nurture: false,
        stage_entered_at: addDaysIso(today, -88),
        last_contact_at: addDaysIso(today, -88),
        next_action: "Hubungi kembali setelah 90 hari untuk cek pembukaan anggaran TI kuartal baru",
        next_action_date: addDaysIso(today, 2),
        reminder_config: {
          enabled: true,
          remind_before_days: 1,
          repeat_every_days: 0,
          custom_reminder_date: addDaysIso(today, 2),
          channels: { in_app: true, assistant_dm: true },
        },
        bottleneck_type: "budget_approval",
        bottleneck_note: "Anggaran kapabilitas biometrik pelabuhan digeser ke kuartal berikutnya",
        last_note: "Klien meminta dihubungi kembali setelah 90 hari saat anggaran kuartal baru disahkan.",
        lost_reason: "Anggaran TI pelabuhan tahun berjalan diprioritaskan untuk migrasi ERP terlebih dahulu, minta dihubungi kembali 90 hari lagi.",
        recheck_date: addDaysIso(today, 2),
        legal_tracker: {
          nda: {
            status: "signed",
            draft_version: "Final",
            last_position: "us",
            pic_user_id: legalId,
            started_at: addDaysIso(today, -105),
            updated_at: addDaysIso(today, -100),
            custom_followup_date: null,
            notes: "NDA sudah ditandatangani.",
          },
          pks: {
            status: "not_started",
            draft_version: "v1.0",
            last_position: "us",
            pic_user_id: legalId,
            started_at: null,
            updated_at: null,
            custom_followup_date: null,
            notes: "",
          },
        },
        invoice_tracker: {
          invoice_number: "",
          amount: 210000000,
          status: "not_sent",
          sent_date: null,
          due_date: null,
          paid_date: null,
          pic_finance_id: financeId,
          custom_followup_date: null,
          notes: "",
        },
        client_lifecycle: {
          contract_start: null,
          contract_end: null,
          next_checkin_date: null,
          next_upsell_date: null,
          renewal_date: null,
          upsell_potential_value: 0,
          notes: "",
        },
        linked_tasks: {},
        stage_history: [],
        activity_logs: [],
        created_at: `${addDaysIso(today, -110)}T08:00:00.000Z`,
        updated_at: nowIso,
      },
    ];

    db.sales_deals = seededDeals;

    // Auto-create initial Card Tasks on the "Sales Pipeline & Follow-Up" board for seeded deals
    for (const d of db.sales_deals) {
      upsertSalesDealTask({ db }, d, "next_action", {
        title: `${d.next_action} — ${d.company_name}`,
        deadline: d.next_action_date || today,
        assigneeIds: [d.sales_owner_id],
        actorId: d.sales_owner_id,
      });
    }
  }

  // Normalize any existing persisted deal text/logs that still contain "Kita" to "Internal"
  const normalizeInternalText = (val: any) => {
    if (typeof val !== "string" || !/\bkita\b/i.test(val)) return val;
    return val
      .replace(/\bLegal internal kita\b/gi, "Legal Internal")
      .replace(/\bLegal kita\b/gi, "Legal Internal")
      .replace(/\binternal kita\b/gi, "Internal")
      .replace(/\bDi Kita\b/gi, "Di Internal")
      .replace(/\bkita\b/gi, "Internal");
  };

  for (const d of db.sales_deals) {
    if (!d) continue;
    d.last_note = normalizeInternalText(d.last_note);
    d.bottleneck_note = normalizeInternalText(d.bottleneck_note);
    d.next_action = normalizeInternalText(d.next_action);
    if (!d.expected_close_date) {
      const today = todayIso();
      const defaultOffset =
        d.stage === "po_invoice"
          ? 7
          : d.stage === "pks"
          ? 14
          : d.stage === "proposal_negotiation"
          ? 25
          : d.stage === "poc"
          ? 35
          : d.stage === "nda"
          ? 45
          : d.stage === "closed_won"
          ? -300
          : d.stage === "closed_lost"
          ? 90
          : 60;
      d.expected_close_date = addDaysIso(today, defaultOffset);
    }
    if (d.legal_tracker?.nda) {
      d.legal_tracker.nda.notes = normalizeInternalText(d.legal_tracker.nda.notes);
    }
    if (d.legal_tracker?.pks) {
      d.legal_tracker.pks.notes = normalizeInternalText(d.legal_tracker.pks.notes);
    }
    if (Array.isArray(d.activity_logs)) {
      for (const act of d.activity_logs) {
        if (act && typeof act.text === "string") {
          act.text = normalizeInternalText(act.text);
        }
      }
    }
  }
}

function sendNaturalAssistantDm(
  deps: SalesPipelineDeps,
  recipientUserId: string,
  opts: {
    greetingTitle: string;
    naturalMessage: string;
    deal: any;
    badgeLabel: string;
    badgeTone: "good" | "warn" | "danger";
    actionHint: string;
    taskId?: string;
    taskKey?: string;
    taskTitle?: string;
    ctaLabel?: string;
    ctaHref?: string;
  }
) {
  const { db, broadcast } = deps;
  if (!recipientUserId) return;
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
  const nowIso = new Date().toISOString();
  if (!conv) {
    conv = {
      id: `conv_circle_${recipientUserId}`,
      type: "dm",
      name: db.workspace?.assistant_name || "Asli",
      admin_ids: [],
      members: [CIRCLE_BOT_ID, recipientUserId],
      member_ids: [CIRCLE_BOT_ID, recipientUserId],
      unread: 0,
      last_message_preview: opts.naturalMessage,
      last_message_at: nowIso,
    };
    db.conversations.unshift(conv);
  }

  const deal = opts.deal;
  const stageLabel = STAGE_LABEL_BY_ID[deal.stage] || deal.stage;
  const recUser = (Array.isArray(db.users) ? db.users : []).find((u: any) => u && u.user_id === recipientUserId);
  const recHasSalesAccess = canAccessSalesPipelineServer(recUser);
  const taskOnlyHref = opts.taskId ? `/tasks?task=${opts.taskId}` : "/tasks";
  const primaryHref = opts.taskId
    ? `/tasks?task=${opts.taskId}`
    : recHasSalesAccess
    ? buildDealSalesLink(deal)
    : "/tasks";
  const resolvedCtaHref = recHasSalesAccess
    ? opts.ctaHref || primaryHref
    : opts.ctaHref && !String(opts.ctaHref).startsWith("/sales")
    ? opts.ctaHref
    : taskOnlyHref;
  const resolvedCtaLabel = recHasSalesAccess
    ? opts.ctaLabel || "Buka Sales Pipeline"
    : opts.ctaLabel && !/sales pipeline/i.test(String(opts.ctaLabel))
    ? opts.ctaLabel
    : opts.taskKey
    ? `Buka Card Tugas (${opts.taskKey})`
    : "Buka Menu Tugas";
  const assistantReport = buildSummaryReportPayload({
    title: opts.greetingTitle,
    subtitle: `${deal.company_name} · PIC ${deal.client_pic_name || "-"}`,
    progressPercent:
      deal.stage === "closed_won"
        ? 100
        : deal.stage === "po_invoice"
        ? 85
        : deal.stage === "pks"
        ? 75
        : 50,
    progressLabel: `Proses saat ini: ${stageLabel}`,
    progressTone: opts.badgeTone === "danger" ? "danger" : opts.badgeTone === "warn" ? "warn" : "brand",
    stats: [
      {
        label: "Nilai Deal",
        value: formatRupiahNatural(deal.deal_value),
        sublabel: deal.product_interest || "Solusi B2B",
        tone: "strong",
      },
      {
        label: "Kontak Klien",
        value: deal.client_pic_name || "-",
        sublabel: deal.client_pic_phone || deal.client_pic_email || "-",
        tone: "default",
      },
      {
        label: opts.taskKey ? "Card Tugas" : "Jadwal Follow-Up",
        value: opts.taskKey || formatShortDateNatural(deal.next_action_date),
        sublabel: opts.badgeLabel,
        tone: opts.badgeTone,
      },
    ],
    metrics: [{ label: opts.badgeLabel, tone: opts.badgeTone }],
    rows: [
      {
        id: opts.taskId || deal.id,
        section: opts.taskId ? "Card Tugas & Detail Materi" : "Langkah Berikutnya",
        title: opts.taskTitle || deal.next_action || opts.actionHint,
        subtitle: opts.naturalMessage,
        status_label: opts.badgeLabel,
        status_tone: opts.badgeTone,
        right_value: formatRupiahNatural(
          opts.taskId && deal.invoice_tracker?.amount ? deal.invoice_tracker.amount : deal.deal_value
        ),
        href: recHasSalesAccess ? primaryHref : taskOnlyHref,
      },
    ],
    footerNote: opts.actionHint,
    ctaLabel: resolvedCtaLabel,
    ctaHref: resolvedCtaHref,
  });

  const msg = {
    id: `msg_sales_rem_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
    conversation_id: conv.id,
    sender_id: CIRCLE_BOT_ID,
    user_id: CIRCLE_BOT_ID,
    text: opts.naturalMessage,
    type: "text",
    assistant_report: assistantReport,
    created_at: nowIso,
  };

  db.messages.push(msg);
  conv.last_message_preview = opts.naturalMessage;
  conv.last_message_at = nowIso;
  broadcast({
    type: "message:new",
    data: {
      ...msg,
      member_ids: [CIRCLE_BOT_ID, recipientUserId],
      conversation_type: "dm",
    },
  });
  broadcast({ type: "conversations:changed" });
}

export interface SalesLookupContext {
  userById: Map<string, any>;
  boardById: Map<string, any>;
  taskById: Map<string, any>;
  activeTaskById: Map<string, any>;
  activeTasksByDealId: Map<string, any[]>;
  taskByDealAndKindActive: Map<string, any>;
  taskByDealAndKindAny: Map<string, any>;
  taskByDealAndCustomDocActive: Map<string, any>;
  taskByDealAndCustomDocAny: Map<string, any>;
  settingsByPipeline: Map<string, any>;
  pipelineById: Map<string, any>;
  boardStatusLabelCache: Map<string, string>;
}

export function buildSalesLookupContext(db: Record<string, any>): SalesLookupContext {
  ensureSalesCollections(db);
  const userById = new Map<string, any>();
  for (const du of getDeletedUsersList(db)) {
    if (du?.user_id) userById.set(String(du.user_id), du);
  }
  for (const u of Array.isArray(db.users) ? db.users : []) {
    if (u?.user_id) userById.set(String(u.user_id), u);
  }
  const boardById = new Map<string, any>();
  for (const b of Array.isArray(db.boards) ? db.boards : []) {
    if (b?.id) boardById.set(String(b.id), b);
  }
  const pipelineById = new Map<string, any>();
  for (const p of ensureSalesPipelines(db)) {
    if (p?.id) pipelineById.set(String(p.id), p);
  }
  const taskById = new Map<string, any>();
  const activeTaskById = new Map<string, any>();
  const activeTasksByDealId = new Map<string, any[]>();
  const taskByDealAndKindActive = new Map<string, any>();
  const taskByDealAndKindAny = new Map<string, any>();
  const taskByDealAndCustomDocActive = new Map<string, any>();
  const taskByDealAndCustomDocAny = new Map<string, any>();

  for (const t of Array.isArray(db.tasks) ? db.tasks : []) {
    if (!t || !t.id || isTaskSalesTrashed(t)) continue;
    const tid = String(t.id);
    taskById.set(tid, t);
    const isActive = !t.archived;
    if (isActive) {
      activeTaskById.set(tid, t);
    }
    const dealId = t.sales_deal_id ? String(t.sales_deal_id) : "";
    if (dealId) {
      if (isActive) {
        let list = activeTasksByDealId.get(dealId);
        if (!list) {
          list = [];
          activeTasksByDealId.set(dealId, list);
        }
        list.push(t);
      }
      if (t.sales_task_kind) {
        const kk = `${dealId}:${t.sales_task_kind}`;
        if (!taskByDealAndKindAny.has(kk) || (isActive && taskByDealAndKindAny.get(kk)?.archived)) {
          taskByDealAndKindAny.set(kk, t);
        }
        if (isActive && !taskByDealAndKindActive.has(kk)) {
          taskByDealAndKindActive.set(kk, t);
        }
      }
      if (t.sales_custom_doc_id) {
        const ck = `${dealId}:${t.sales_custom_doc_id}`;
        if (!taskByDealAndCustomDocAny.has(ck) || (isActive && taskByDealAndCustomDocAny.get(ck)?.archived)) {
          taskByDealAndCustomDocAny.set(ck, t);
        }
        if (isActive && !taskByDealAndCustomDocActive.has(ck)) {
          taskByDealAndCustomDocActive.set(ck, t);
        }
      }
    }
  }

  return {
    userById,
    boardById,
    taskById,
    activeTaskById,
    activeTasksByDealId,
    taskByDealAndKindActive,
    taskByDealAndKindAny,
    taskByDealAndCustomDocActive,
    taskByDealAndCustomDocAny,
    settingsByPipeline: new Map<string, any>(),
    pipelineById,
    boardStatusLabelCache: new Map<string, string>(),
  };
}

const salesOverviewMemo = new WeakMap<object, Map<string, { sig: string; payload: any }>>();
let salesMemoEpoch = 0;
export function bumpSalesOverviewCache() {
  salesMemoEpoch += 1;
}

export function decorateSalesDeal(deal: any, db: Record<string, any>, ctx?: SalesLookupContext) {
  if (!ctx) ensureSalesCollections(db);
  const pipeId = getDealPipelineId(deal);
  let settings = ctx?.settingsByPipeline.get(pipeId);
  if (!settings) {
    settings = getSalesSettingsForPipeline(db, pipeId);
    ctx?.settingsByPipeline.set(pipeId, settings);
  }
  const getUserById = (uid: any) =>
    uid
      ? ctx
        ? ctx.userById.get(String(uid))
        : resolveUserFromDb(db, uid)
      : undefined;
  const owner = getUserById(deal.sales_owner_id);
  const legalNdaPic = getUserById(deal.legal_tracker?.nda?.pic_user_id);
  const legalPksPic = getUserById(deal.legal_tracker?.pks?.pic_user_id);
  const financePic = getUserById(deal.invoice_tracker?.pic_finance_id);

  const daysInStage = daysElapsedSince(deal.stage_entered_at || deal.created_at);
  const stageMaxDays = Number(settings.stage_max_days?.[deal.stage] ?? 7);
  const isClosed = deal.stage === "closed_won" || deal.stage === "closed_lost";
  const inNurture = Boolean(deal.is_nurture || deal.in_nurture);
  const isStageAgingBreached = !isClosed && !inNurture && daysInStage > stageMaxDays;

  const hasNextAction = Boolean(String(deal.next_action || "").trim() && deal.next_action_date);
  const nextActionDiffDays = diffDaysFromToday(deal.next_action_date);
  const isNextActionOverdue = !isClosed && hasNextAction && nextActionDiffDays !== null && nextActionDiffDays < 0;
  const isNextActionToday = !isClosed && hasNextAction && nextActionDiffDays === 0;
  const isMissingNextAction = !isClosed && !inNurture && !hasNextAction;

  // Legal waiting analysis
  const ndaObj = deal.legal_tracker?.nda || {};
  const pksObj = deal.legal_tracker?.pks || {};
  const ndaStatus = ndaObj.status || deal.nda_status || "not_started";
  const pksStatus = pksObj.status || deal.pks_status || "not_started";
  const ndaPosition = ndaObj.last_position || deal.nda_position || "us";
  const pksPosition = pksObj.last_position || deal.pks_position || "us";
  const ndaDraftVersion = ndaObj.draft_version || deal.nda_draft_version || "v1.0";
  const pksDraftVersion = pksObj.draft_version || deal.pks_draft_version || "v1.0";
  const ndaNote = ndaObj.notes ?? deal.nda_note ?? "";
  const pksNote = pksObj.notes ?? deal.pks_note ?? "";

  const ACTIVE_LEGAL_WAIT_STATUSES = [
    "drafting",
    "review",
    "negotiation",
    "waiting_client",
    "sent_to_client",
    "signing",
  ];
  const isWaitingLegal =
    deal.stage === "nda" ||
    deal.stage === "pks" ||
    ACTIVE_LEGAL_WAIT_STATUSES.includes(ndaStatus) ||
    ACTIVE_LEGAL_WAIT_STATUSES.includes(pksStatus) ||
    deal.bottleneck_type === "waiting_legal";

  const ndaDaysWaiting = ACTIVE_LEGAL_WAIT_STATUSES.includes(ndaStatus)
    ? daysElapsedSince(ndaObj.started_at || deal.stage_entered_at)
    : 0;
  const pksDaysWaiting = ACTIVE_LEGAL_WAIT_STATUSES.includes(pksStatus)
    ? daysElapsedSince(pksObj.started_at || deal.stage_entered_at)
    : 0;

  // Invoice overdue analysis
  const invObj = deal.invoice_tracker || {};
  const invStatus = invObj.status || deal.invoice_status || "not_sent";
  const invDueDate = invObj.due_date || deal.invoice_due_date || null;
  const invDueDiff = diffDaysFromToday(invDueDate);
  const invDaysOverdue =
    invStatus !== "paid" && invStatus !== "not_sent" && invDueDiff !== null && invDueDiff < 0
      ? Math.abs(invDueDiff)
      : invStatus === "overdue"
      ? Math.max(1, invDueDiff !== null ? Math.abs(invDueDiff) : 1)
      : 0;
  const isInvoiceOverdue = invDaysOverdue > 0 || invStatus === "overdue";

  const isStuck =
    !isClosed &&
    !inNurture &&
    (isStageAgingBreached ||
      isNextActionOverdue ||
      isMissingNextAction ||
      isInvoiceOverdue ||
      (deal.bottleneck_type && deal.bottleneck_type !== "none"));

  // Client lifecycle analysis
  const lcObj = deal.client_lifecycle || {};
  const contractStartDate = lcObj.contract_start || deal.contract_start_date || null;
  const contractEndDate = lcObj.contract_end || deal.contract_end_date || null;
  const checkin30dDate = lcObj.next_checkin_date || deal.checkin_30d_date || null;
  const upsell60dDate = lcObj.next_upsell_date || deal.upsell_60d_date || null;
  const upsellPotentialNote = lcObj.notes || deal.upsell_potential_note || "";

  const checkinDaysFromToday = diffDaysFromToday(checkin30dDate);
  const upsellDaysFromToday = diffDaysFromToday(upsell60dDate);
  const contractDaysLeft = diffDaysFromToday(contractEndDate);
  const recheckDaysFromToday = diffDaysFromToday(deal.recheck_date);

  // Verify linked tasks still exist
  const origLinked =
    deal.linked_tasks && typeof deal.linked_tasks === "object" && !Array.isArray(deal.linked_tasks)
      ? deal.linked_tasks
      : {};
  const rawLinked: Record<string, any> = { ...origLinked };
  const linkedTaskList: any[] = [];
  const seenLinkedIds = new Set<string>();
  const seenLinkedKeys = new Set<string>();
  const seenCanonicalKinds = new Set<string>();
  const CANONICAL_KINDS = new Set(["next_action", "legal_nda", "legal_pks", "legal", "finance", "escalation"]);
  const boards = Array.isArray(db.boards) ? db.boards : [];
  const allTasks = Array.isArray(db.tasks) ? db.tasks : [];
  const getBoardById = (bid: any) =>
    bid
      ? ctx
        ? ctx.boardById.get(String(bid))
        : boards.find((b: any) => b && b.id === bid)
      : undefined;
  const getCachedBoardStatusLabel = (taskBoard: any, statusKey: string) => {
    const bid = taskBoard?.id ? String(taskBoard.id) : "";
    const cacheKey = `${bid}:${statusKey || ""}`;
    if (ctx) {
      const cached = ctx.boardStatusLabelCache.get(cacheKey);
      if (cached !== undefined) return cached;
    }
    const label = getBoardStatusLabel(db, taskBoard, statusKey);
    ctx?.boardStatusLabelCache.set(cacheKey, label);
    return label;
  };
  const pushLinkedTask = (found: any, kind: string) => {
    const keyStr = found.key || found.number_str || "Task";
    const taskBoard = getBoardById(found.board_id);
    const boardName = taskBoard?.name || taskBoard?.department || found.department || "";
    const statusLabel = getCachedBoardStatusLabel(taskBoard, found.status);
    if (!seenLinkedIds.has(found.id)) {
      seenLinkedIds.add(found.id);
      if (keyStr) seenLinkedKeys.add(`${found.board_id || ""}:${keyStr}`);
      if (kind) seenCanonicalKinds.add(kind);
      linkedTaskList.push({
        id: found.id,
        key: keyStr,
        title: found.title,
        status: found.status,
        status_label: statusLabel,
        is_done: found.status === "done",
        kind,
        link_url: String(found.link_url || "").trim(),
        assignee_ids: Array.isArray(found.assignee_ids) ? found.assignee_ids : [],
        pending_assignees: Array.isArray(found.pending_assignees) ? found.pending_assignees : [],
        board_id: found.board_id,
        board_name: boardName,
        department: taskBoard?.department || found.department || "",
      });
    }
    return { keyStr, statusLabel, boardName };
  };
  for (const k of ["next_action", "legal_nda", "legal_pks", "legal", "finance", "escalation"]) {
    const tid = rawLinked[`${k}_task_id`];
    if (tid) {
      const found = ctx
        ? ctx.activeTaskById.get(String(tid))
        : allTasks.find((t: any) => t && t.id === tid && !t.archived && !isTaskSalesTrashed(t));
      if (!found) {
        rawLinked[`${k}_task_id`] = null;
        rawLinked[`${k}_task_key`] = null;
      } else {
        const { keyStr, statusLabel, boardName } = pushLinkedTask(found, k);
        rawLinked[`${k}_task_key`] = keyStr;
        rawLinked[`${k}_task_status`] = found.status;
        rawLinked[`${k}_task_status_label`] = statusLabel;
        rawLinked[`${k}_task_board_id`] = found.board_id || null;
        rawLinked[`${k}_task_board_name`] = boardName;
        rawLinked[`${k}_task_done`] = found.status === "done";
      }
    }
  }
  // Also include any unique extra tasks across any board that reference this deal via sales_deal_id
  const dealActiveTasks = ctx
    ? ctx.activeTasksByDealId.get(String(deal.id)) || []
    : allTasks.filter((t: any) => t && !t.archived && !isTaskSalesTrashed(t) && t.sales_deal_id === deal.id);
  for (const t of dealActiveTasks) {
    if (!t || seenLinkedIds.has(t.id)) continue;
    const tKind = String(t.sales_task_kind || "board_task");
    const tKey = t.key || t.number_str || "";
    if (CANONICAL_KINDS.has(tKind) && seenCanonicalKinds.has(tKind)) continue;
    if (tKey && seenLinkedKeys.has(`${t.board_id || ""}:${tKey}`)) continue;
    pushLinkedTask(t, tKind);
  }

  // Resolve live Preview attachment links & accepted/pending PICs from linked Legal (NDA / PKS) & Finance (Invoice) tasks
  // Include archived tasks as fallback so completed/archived task links remain visible on the deal.
  const findTaskAny = (tid?: string | null) =>
    tid
      ? ctx
        ? ctx.taskById.get(String(tid)) || null
        : allTasks.find((t: any) => t && t.id === tid && !isTaskSalesTrashed(t)) || null
      : null;
  const findTaskByDealKind = (kind: string) => {
    if (ctx) {
      return ctx.taskByDealAndKindAny.get(`${deal.id}:${kind}`) || null;
    }
    const matches = allTasks.filter(
      (t: any) => t && t.sales_deal_id === deal.id && t.sales_task_kind === kind && !isTaskSalesTrashed(t)
    );
    if (matches.length === 0) return null;
    const active = matches.find((t: any) => !t.archived);
    return active || matches[0];
  };
  const legacyLegalTask = findTaskAny(origLinked.legal_task_id);
  const ndaTask =
    findTaskAny(origLinked.legal_nda_task_id) ||
    findTaskByDealKind("legal_nda") ||
    (legacyLegalTask && legacyLegalTask.sales_doc_type !== "pks" ? legacyLegalTask : null);
  const pksTask =
    findTaskAny(origLinked.legal_pks_task_id) ||
    findTaskByDealKind("legal_pks") ||
    (legacyLegalTask && legacyLegalTask.sales_doc_type === "pks" ? legacyLegalTask : null);
  const financeTask =
    findTaskAny(origLinked.finance_task_id) ||
    findTaskByDealKind("finance");

  const ndaPreviewLink = ndaTask
    ? String(ndaTask.link_url || "").trim()
    : String(ndaObj.preview_url || "").trim();
  const pksPreviewLink = pksTask
    ? String(pksTask.link_url || "").trim()
    : String(pksObj.preview_url || "").trim();
  const invoicePreviewLink = financeTask
    ? String(financeTask.link_url || "").trim()
    : String(invObj.preview_url || "").trim();

  const extractTaskPicMeta = (taskObj: any) => {
    if (!taskObj) {
      return {
        assigned: false,
        acceptedPics: [] as Array<{ user_id: string; name: string; avatar: string }>,
        pendingPics: [] as Array<{ user_id: string; name: string }>,
        pendingCount: 0,
      };
    }
    const rawIds: string[] = Array.from(
      new Set(
        [
          ...(Array.isArray(taskObj.assignee_ids) ? taskObj.assignee_ids : []),
          ...(taskObj.assignee_id ? [taskObj.assignee_id] : []),
        ]
          .map((id: any) => String(id || "").trim())
          .filter(Boolean)
      )
    );
    const acceptedPics = rawIds
      .map((uid) => {
        const u = getUserById(uid);
        if (!u) return null;
        return {
          user_id: u.user_id,
          name: u.name || u.email || uid,
          avatar: u.avatar || u.picture || "",
        };
      })
      .filter(Boolean) as Array<{ user_id: string; name: string; avatar: string }>;

    const pendingList = Array.isArray(taskObj.pending_assignees)
      ? taskObj.pending_assignees.filter((p: any) => p && p.status === "pending" && p.user_id)
      : [];
    const seenPending = new Set<string>();
    const pendingPics: Array<{ user_id: string; name: string }> = [];
    for (const p of pendingList) {
      const uid = String(p.user_id);
      if (seenPending.has(uid) || rawIds.includes(uid)) continue;
      seenPending.add(uid);
      const u = getUserById(uid);
      pendingPics.push({ user_id: uid, name: u?.name || p.name || "Anggota Tim" });
    }
    return {
      assigned: true,
      acceptedPics,
      pendingPics,
      pendingCount: pendingPics.length,
    };
  };

  const ndaPicMeta = extractTaskPicMeta(ndaTask);
  const pksPicMeta = extractTaskPicMeta(pksTask);
  const financePicMeta = extractTaskPicMeta(financeTask);

  // Deduplicated union of accepted PICs & pending invites across Legal NDA + PKS tasks
  const legalAcceptedMap = new Map<string, { user_id: string; name: string; avatar: string }>();
  for (const p of [...ndaPicMeta.acceptedPics, ...pksPicMeta.acceptedPics]) {
    if (!legalAcceptedMap.has(p.user_id)) legalAcceptedMap.set(p.user_id, p);
  }
  const legalAcceptedPics = Array.from(legalAcceptedMap.values());
  const legalPendingSet = new Set<string>();
  for (const p of [...ndaPicMeta.pendingPics, ...pksPicMeta.pendingPics]) {
    if (!legalAcceptedMap.has(p.user_id)) legalPendingSet.add(p.user_id);
  }
  const legalAssigned = ndaPicMeta.assigned || pksPicMeta.assigned;
  const legalPendingCount = legalPendingSet.size;

  let healthTone: "good" | "warn" | "danger" = "good";
  let healthLabel = "Berjalan Lancar";
  if (isMissingNextAction) {
    healthTone = "danger";
    healthLabel = "Belum Ada Jadwal Follow-Up";
  } else if (isInvoiceOverdue) {
    healthTone = "danger";
    healthLabel = `Tagihan Lewat ${invDaysOverdue} Hari`;
  } else if (isNextActionOverdue) {
    healthTone = "danger";
    healthLabel = `Follow-Up Terlewat ${Math.abs(nextActionDiffDays || 1)} Hari`;
  } else if (isStageAgingBreached) {
    healthTone = "danger";
    healthLabel = `Tertahan ${daysInStage} Hari di Proses Ini`;
  } else if (isNextActionToday) {
    healthTone = "warn";
    healthLabel = "Jadwal Follow-Up Hari Ini";
  } else if (isWaitingLegal) {
    healthTone = "warn";
    healthLabel = "Proses Dokumen Legal";
  }

  const legalPicUser = legalPksPic || legalNdaPic;
  const resolvedLegalPicName =
    legalAcceptedPics.length > 0
      ? legalAcceptedPics.map((p) => p.name).join(", ")
      : legalAssigned
      ? "Menunggu Tim Legal"
      : legalPicUser?.name || "Tim Legal";
  const resolvedFinancePicName =
    financePicMeta.acceptedPics.length > 0
      ? financePicMeta.acceptedPics.map((p) => p.name).join(", ")
      : financePicMeta.assigned
      ? "Menunggu Tim Finance"
      : financePic?.name || "Tim Finance";

  const ndaApproval = evaluateSalesDocApproval(deal, "nda", ndaTask, db, ctx);
  const pksApproval = evaluateSalesDocApproval(deal, "pks", pksTask, db, ctx);
  const invoiceApproval = evaluateSalesDocApproval(deal, "invoice", financeTask, db, ctx);

  const buildDocAttachments = (docObjArg: any, taskObj: any) => {
    const out: any[] = [];
    const seen = new Set<string>();
    const addAtt = (a: any, versionTag?: string) => {
      if (!a || !a.url) return;
      const k = String(a.id || a.url);
      if (seen.has(k)) return;
      seen.add(k);
      out.push({
        id: a.id || undefined,
        name: String(a.name || "Dokumen"),
        url: String(a.url),
        content_type: String(a.content_type || a.mimetype || "application/octet-stream"),
        size: a.size ? Number(a.size) : undefined,
        sales_version: a.sales_version || versionTag || undefined,
        uploaded_by: a.uploaded_by || undefined,
        uploaded_at: a.uploaded_at || undefined,
      });
    };
    const vers = Array.isArray(docObjArg?.versions) ? docObjArg.versions : [];
    for (const v of vers) {
      if (Array.isArray(v?.files)) {
        for (const f of v.files) addAtt(f, v.version);
      }
    }
    if (Array.isArray(taskObj?.attachments)) {
      for (const att of taskObj.attachments) addAtt(att, att?.sales_version);
    }
    return out;
  };

  const nowIsoFallback = new Date().toISOString();
  const buildDocFeedbackLog = (docObjArg: any, taskObj: any, targetKey: string) => {
    const baseLog = Array.isArray(docObjArg?.feedback_log) ? [...docObjArg.feedback_log] : [];
    const seenCommentIds = new Set(
      baseLog.map((x: any) => x?.comment_id).filter(Boolean).map(String)
    );
    const taskComments = Array.isArray(taskObj?.comments) ? taskObj.comments : [];
    const taskKeyStr = taskObj ? taskObj.key || taskObj.number_str || "Task" : null;
    for (const c of taskComments) {
      if (!c || !c.id || seenCommentIds.has(String(c.id))) continue;
      if (
        c.source === "sales_review_feedback" ||
        c.source === "sales_review_approve" ||
        c.source === "sales_doc_upload" ||
        c.source === "chat_approval_reply"
      ) {
        continue;
      }
      const uid = c.user_id || c.author_id || "";
      const author = getUserById(uid);
      baseLog.push({
        id: `sfb_tc_${c.id}`,
        target: targetKey,
        mode: c.kind === "issue" ? "revision" : "comment",
        text: String(c.text || "").trim(),
        attachments: Array.isArray(c.attachments) ? c.attachments : [],
        author_id: uid,
        author_name: author?.name || "Anggota Tim",
        author_avatar: author?.avatar || author?.picture || "",
        created_at: c.created_at || nowIsoFallback,
        task_id: taskObj?.id || null,
        task_key: taskKeyStr,
        comment_id: c.id,
        source: "task_comment",
      });
    }
    return baseLog
      .map((entry: any) => {
        if (!entry) return null;
        const author = entry.author_id ? getUserById(entry.author_id) : null;
        const bucket = author ? resolveSalesTeamBucket(author) : "other";
        const derivedRole =
          entry.author_role_label ||
          (bucket === "legal"
            ? isManagerOrLeadUser(author, db)
              ? "Manager Legal"
              : "Tim Legal"
            : bucket === "finance"
            ? isManagerOrLeadUser(author, db)
              ? "Manager Finance"
              : "Tim Finance"
            : entry.author_id && entry.author_id === deal.sales_owner_id
            ? "PIC Sales"
            : bucket === "sales"
            ? "Tim Sales"
            : author?.department || author?.job_title || "");
        return {
          ...entry,
          mode: entry.mode || (String(entry.text || "").startsWith("[Approved") ? "approve" : "revision"),
          author_name: entry.author_name || author?.name || "Tim",
          author_avatar: entry.author_avatar || author?.avatar || author?.picture || "",
          author_role_label: derivedRole,
        };
      })
      .filter(Boolean)
      .sort((a: any, b: any) => String(a.created_at || "").localeCompare(String(b.created_at || "")));
  };

  const ndaAttachments = buildDocAttachments(ndaObj, ndaTask);
  const pksAttachments = buildDocAttachments(pksObj, pksTask);
  const invoiceAttachments = buildDocAttachments(invObj, financeTask);

  const ndaVersions = Array.isArray(ndaObj.versions) ? ndaObj.versions : [];
  const pksVersions = Array.isArray(pksObj.versions) ? pksObj.versions : [];
  const invoiceVersions = Array.isArray(invObj.versions) ? invObj.versions : [];

  const ndaLatestDraftVersion = ndaVersions[0]?.version || ndaDraftVersion;
  const pksLatestDraftVersion = pksVersions[0]?.version || pksDraftVersion;
  const invoiceLatestDraftVersion = invoiceVersions[0]?.version || invObj.draft_version || "v1.0";

  return {
    ...deal,
    is_nurture: inNurture,
    in_nurture: inNurture,
    sales_owner_name: owner?.name || deal.sales_owner_name || "Tim Sales",
    sales_owner_avatar: owner?.avatar || owner?.picture || deal.sales_owner_avatar || "",
    legal_nda_pic_name:
      ndaPicMeta.acceptedPics.length > 0
        ? ndaPicMeta.acceptedPics.map((p) => p.name).join(", ")
        : ndaPicMeta.assigned
        ? "Menunggu Tim Legal"
        : legalNdaPic?.name || "Tim Legal",
    legal_pks_pic_name:
      pksPicMeta.acceptedPics.length > 0
        ? pksPicMeta.acceptedPics.map((p) => p.name).join(", ")
        : pksPicMeta.assigned
        ? "Menunggu Tim Legal"
        : legalPksPic?.name || "Tim Legal",
    legal_pic_id: legalAcceptedPics[0]?.user_id || pksObj.pic_user_id || ndaObj.pic_user_id || deal.legal_pic_id || "",
    legal_pic_name: resolvedLegalPicName,
    legal_assigned: legalAssigned,
    legal_accepted_pics: legalAcceptedPics,
    legal_pending_count: legalPendingCount,
    legal_followup_date:
      pksObj.custom_followup_date || ndaObj.custom_followup_date || deal.legal_followup_date || "",
    finance_pic_id: financePicMeta.acceptedPics[0]?.user_id || invObj.pic_finance_id || deal.finance_pic_id || "",
    finance_pic_name: resolvedFinancePicName,
    finance_assigned: financePicMeta.assigned,
    finance_accepted_pics: financePicMeta.acceptedPics,
    finance_pending_count: financePicMeta.pendingCount,
    stage_label: STAGE_LABEL_BY_ID[deal.stage] || deal.stage,
    days_in_stage: daysInStage,
    stage_max_days: stageMaxDays,
    is_stage_aging_breached: isStageAgingBreached,
    is_aging_breached: isStageAgingBreached,
    has_next_action: hasNextAction,
    next_action_diff_days: nextActionDiffDays,
    next_action_days_from_today: nextActionDiffDays,
    is_next_action_overdue: isNextActionOverdue,
    is_next_action_today: isNextActionToday,
    is_missing_next_action: isMissingNextAction,
    is_waiting_legal: isWaitingLegal,
    nda_days_waiting: ndaDaysWaiting,
    pks_days_waiting: pksDaysWaiting,
    is_invoice_overdue: isInvoiceOverdue,
    invoice_days_overdue: invDaysOverdue,
    invoice_days_from_today: invDueDiff,
    is_stuck: isStuck,
    is_stalled: isStuck,
    health_tone: healthTone,
    health_label: healthLabel,
    // Flat legal fields for frontend convenience
    nda_status: ndaStatus,
    nda_status_label: LEGAL_STATUS_LABEL_MAP[ndaStatus] || ndaStatus,
    nda_draft_version: ndaLatestDraftVersion,
    nda_position: ndaPosition,
    nda_updated_at: ndaObj.updated_at || "",
    nda_note: ndaNote,
    nda_feedback_log: buildDocFeedbackLog(ndaObj, ndaTask, "nda"),
    nda_preview_link: ndaPreviewLink,
    nda_attachments: ndaAttachments,
    nda_versions: ndaVersions,
    nda_approval: ndaApproval,
    nda_assigned: ndaPicMeta.assigned,
    nda_accepted_pics: ndaPicMeta.acceptedPics,
    nda_pending_count: ndaPicMeta.pendingCount,
    nda_task_id: ndaTask?.id || rawLinked.legal_nda_task_id || null,
    nda_task_key: ndaTask ? ndaTask.key || ndaTask.number_str || "Task" : rawLinked.legal_nda_task_key || null,
    nda_task_status: ndaTask?.status || null,
    nda_task_status_label: ndaTask
      ? getCachedBoardStatusLabel(getBoardById(ndaTask.board_id), ndaTask.status)
      : null,
    nda_task_board_name: ndaTask
      ? getBoardById(ndaTask.board_id)?.name || ndaTask.department || "Legal"
      : null,
    nda_deadline: ndaObj.deadline || ndaTask?.deadline || "",
    nda_deadline_negotiation: normalizeDeadlineNegotiation(
      ndaObj.deadline_negotiation,
      ndaObj.deadline || ndaTask?.deadline || ""
    ),
    nda_review_approved: ndaApproval.is_fully_approved,
    pks_status: pksStatus,
    pks_status_label: LEGAL_STATUS_LABEL_MAP[pksStatus] || pksStatus,
    pks_draft_version: pksLatestDraftVersion,
    pks_position: pksPosition,
    pks_updated_at: pksObj.updated_at || "",
    pks_note: pksNote,
    pks_feedback_log: buildDocFeedbackLog(pksObj, pksTask, "pks"),
    pks_preview_link: pksPreviewLink,
    pks_attachments: pksAttachments,
    pks_versions: pksVersions,
    pks_approval: pksApproval,
    pks_assigned: pksPicMeta.assigned,
    pks_accepted_pics: pksPicMeta.acceptedPics,
    pks_pending_count: pksPicMeta.pendingCount,
    pks_task_id: pksTask?.id || rawLinked.legal_pks_task_id || null,
    pks_task_key: pksTask ? pksTask.key || pksTask.number_str || "Task" : rawLinked.legal_pks_task_key || null,
    pks_task_status: pksTask?.status || null,
    pks_task_status_label: pksTask
      ? getCachedBoardStatusLabel(getBoardById(pksTask.board_id), pksTask.status)
      : null,
    pks_task_board_name: pksTask
      ? getBoardById(pksTask.board_id)?.name || pksTask.department || "Legal"
      : null,
    pks_deadline: pksObj.deadline || pksTask?.deadline || "",
    pks_deadline_negotiation: normalizeDeadlineNegotiation(
      pksObj.deadline_negotiation,
      pksObj.deadline || pksTask?.deadline || ""
    ),
    pks_review_approved: pksApproval.is_fully_approved,
    // Flat invoice fields for frontend convenience
    invoice_number: invObj.invoice_number ?? deal.invoice_number ?? "",
    invoice_amount: Number(invObj.amount ?? deal.invoice_amount ?? deal.deal_value ?? 0),
    invoice_status: isInvoiceOverdue && invStatus !== "paid" ? "overdue" : invStatus,
    invoice_status_label:
      INVOICE_STATUS_LABEL_MAP[isInvoiceOverdue && invStatus !== "paid" ? "overdue" : invStatus] || invStatus,
    invoice_draft_version: invoiceLatestDraftVersion,
    invoice_sent_date: invObj.sent_date || deal.invoice_sent_date || "",
    invoice_due_date: invDueDate || "",
    invoice_paid_date: invObj.paid_date || deal.invoice_paid_date || "",
    invoice_note: invObj.notes ?? deal.invoice_note ?? "",
    invoice_feedback_log: buildDocFeedbackLog(invObj, financeTask, "invoice"),
    invoice_preview_link: invoicePreviewLink,
    invoice_attachments: invoiceAttachments,
    invoice_versions: invoiceVersions,
    invoice_approval: invoiceApproval,
    invoice_assigned: financePicMeta.assigned,
    invoice_accepted_pics: financePicMeta.acceptedPics,
    invoice_pending_count: financePicMeta.pendingCount,
    invoice_task_id: financeTask?.id || rawLinked.finance_task_id || null,
    invoice_task_key: financeTask ? financeTask.key || financeTask.number_str || "Task" : rawLinked.finance_task_key || null,
    invoice_task_status: financeTask?.status || null,
    invoice_task_status_label: financeTask
      ? getCachedBoardStatusLabel(getBoardById(financeTask.board_id), financeTask.status)
      : null,
    invoice_task_board_name: financeTask
      ? getBoardById(financeTask.board_id)?.name || financeTask.department || "Finance"
      : null,
    invoice_deadline: invObj.deadline || financeTask?.deadline || "",
    invoice_deadline_negotiation: normalizeDeadlineNegotiation(
      invObj.deadline_negotiation,
      invObj.deadline || financeTask?.deadline || ""
    ),
    invoice_review_approved: invoiceApproval.is_fully_approved,
    // Custom Legal & Finance document requests (full feature parity with NDA/PKS/Invoice)
    custom_documents: (Array.isArray(deal.custom_documents) ? deal.custom_documents : []).map((cd: any) => {
      const cTask = findLinkedTaskForSalesDoc(db, deal, cd.id, true, ctx);
      const cPicMeta = extractTaskPicMeta(cTask);
      const cApproval = evaluateSalesDocApproval(deal, cd.id, cTask, db, ctx);
      const cVersions = Array.isArray(cd.versions) ? cd.versions : [];
      const cAttachments = buildDocAttachments(cd, cTask);
      const cFeedback = buildDocFeedbackLog(cd, cTask, cd.id);
      const cBoard = cTask ? getBoardById(cTask.board_id) : null;
      const cTeam: "legal" | "finance" = cd.team === "finance" ? "finance" : "legal";
      const cStatus = String(cd.status || (cTeam === "finance" ? "not_sent" : "not_started"));
      const cDeadline = cd.deadline || cTask?.deadline || "";
      return {
        ...cd,
        team: cTeam,
        status: cStatus,
        status_label:
          cTeam === "finance"
            ? INVOICE_STATUS_LABEL_MAP[cStatus] || cStatus
            : LEGAL_STATUS_LABEL_MAP[cStatus] || cStatus,
        draft_version: cVersions[0]?.version || cd.draft_version || "v1.0",
        position: cd.position || "internal",
        notes: cd.notes || "",
        preview_link: cTask ? String(cTask.link_url || "").trim() : String(cd.preview_url || "").trim(),
        attachments: cAttachments,
        versions: cVersions,
        approval: cApproval,
        feedback_log: cFeedback,
        assigned: cPicMeta.assigned,
        accepted_pics: cPicMeta.acceptedPics,
        pending_count: cPicMeta.pendingCount,
        task_id: cTask?.id || cd.task_id || null,
        task_key: cTask ? cTask.key || cTask.number_str || "Task" : cd.task_key || null,
        task_status: cTask?.status || cd.task_status || null,
        task_status_label: cTask ? getCachedBoardStatusLabel(cBoard, cTask.status) : cd.task_status_label || null,
        task_board_name: cTask ? cBoard?.name || cTask.department || (cTeam === "finance" ? "Finance" : "Legal") : null,
        deadline: cDeadline,
        deadline_negotiation: normalizeDeadlineNegotiation(cd.deadline_negotiation, cDeadline),
        review_approved: cApproval.is_fully_approved,
      };
    }),
    // Flat client lifecycle fields
    contract_start_date: contractStartDate || "",
    contract_end_date: contractEndDate || "",
    checkin_30d_date: checkin30dDate || "",
    upsell_60d_date: upsell60dDate || "",
    upsell_potential_note: upsellPotentialNote,
    checkin_days_from_today: checkinDaysFromToday,
    upsell_days_from_today: upsellDaysFromToday,
    contract_days_left: contractDaysLeft,
    recheck_days_from_today: recheckDaysFromToday,
    // Flat reminder fields
    remind_before_days: Number(deal.reminder_config?.remind_before_days ?? deal.remind_before_days ?? 0),
    repeat_every_days: Number(deal.reminder_config?.repeat_every_days ?? deal.repeat_every_days ?? 0),
    // Client requirement / initial message
    client_message: String(deal.client_message || ""),
    // Per-stage bottleneck checklist history
    bottleneck_type: deal.bottleneck_type === "no_reply" ? "no_response" : (deal.bottleneck_type || "none"),
    bottleneck_label: resolveBottleneckLabel(deal.bottleneck_type || "none", db, pipeId),
    bottleneck_history: normalizeBottleneckHistoryList(deal, db),
    // Expected close date & month for forecasting
    expected_close_date: deal.expected_close_date || "",
    expected_close_month: deal.expected_close_date ? String(deal.expected_close_date).slice(0, 7) : "",
    // Task links (both map & list + primary task shortcut + two-way done state)
    linked_tasks: rawLinked,
    linked_task_list: linkedTaskList,
    board_task_statuses_summary: linkedTaskList
      .map((ltItem: any) => `${ltItem.board_name || ltItem.kind}: ${ltItem.key} (${ltItem.status_label})`)
      .join(" · "),
    primary_task_id: linkedTaskList[0]?.id || rawLinked.next_action_task_id || null,
    primary_task_key: linkedTaskList[0]?.key || rawLinked.next_action_task_key || null,
    primary_task_status: linkedTaskList[0]?.status || (rawLinked.next_action_task_done ? "done" : "todo"),
    primary_task_status_label:
      linkedTaskList[0]?.status_label ||
      getBoardStatusLabel(db, null, linkedTaskList[0]?.status || (rawLinked.next_action_task_done ? "done" : "todo")),
    primary_task_board_name: linkedTaskList[0]?.board_name || "",
    primary_task_done: Boolean(
      linkedTaskList[0] ? linkedTaskList[0].status === "done" : rawLinked.next_action_task_done
    ),
    email_thread: normalizeSalesEmailThread(deal.email_thread),
    pipeline_id: pipeId,
    pipeline_name:
      (ctx
        ? ctx.pipelineById.get(pipeId)?.name
        : ensureSalesPipelines(db).find((p) => p.id === pipeId)?.name) ||
      "Sales Pipeline",
  };
}

function stripEmailHeaderVal(val: unknown): string {
  return String(val || "").replace(/[\r\n]+/g, " ").trim();
}

function normalizeSalesEmailThread(raw: any) {
  if (!raw || typeof raw !== "object") return null;
  const threadId = stripEmailHeaderVal(raw.thread_id || raw.threadId);
  if (!threadId) return null;
  return {
    thread_id: threadId,
    subject: stripEmailHeaderVal(raw.subject),
    last_message_id: stripEmailHeaderVal(raw.last_message_id || raw.lastMessageId),
    references: stripEmailHeaderVal(raw.references),
    from: stripEmailHeaderVal(raw.from),
    to: stripEmailHeaderVal(raw.to),
    snippet: String(raw.snippet || "").trim().slice(0, 320),
    message_count: Math.max(1, Number(raw.message_count ?? raw.messageCount ?? 1) || 1),
    last_message_date: String(raw.last_message_date || raw.lastMessageDate || "").trim(),
    account_email: stripEmailHeaderVal(raw.account_email || raw.accountEmail),
    linked_by: String(raw.linked_by || "").trim(),
    linked_by_name: String(raw.linked_by_name || "").trim(),
    linked_at: String(raw.linked_at || "").trim(),
    messages: Array.isArray(raw.messages)
      ? raw.messages.slice(-5).map((m: any) => ({
          id: String(m?.id || ""),
          from: stripEmailHeaderVal(m?.from),
          to: stripEmailHeaderVal(m?.to),
          date: String(m?.date || ""),
          snippet: String(m?.snippet || "").slice(0, 220),
        }))
      : [],
  };
}

function parseGmailHeadersMap(headers: Array<{ name?: string; value?: string }> = []) {
  const map: Record<string, string> = {};
  for (const h of headers) {
    if (!h?.name) continue;
    map[String(h.name).toLowerCase()] = stripEmailHeaderVal(h.value);
  }
  return map;
}

async function fetchGmailThreadMetadata(gmailToken: string, threadId: string) {
  const url =
    `https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(threadId)}` +
    `?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Date&metadataHeaders=Message-ID&metadataHeaders=References`;
  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${gmailToken}` },
  });
  if (!resp.ok) {
    const errJson: any = await resp.json().catch(() => ({}));
    const err: any = new Error(errJson?.error?.message || `Gmail API HTTP ${resp.status}`);
    err.status = resp.status;
    throw err;
  }
  const data: any = await resp.json();
  const msgs = Array.isArray(data?.messages) ? data.messages : [];
  const parsedMsgs = msgs.map((m: any) => {
    const hm = parseGmailHeadersMap(m?.payload?.headers || []);
    return {
      id: String(m?.id || ""),
      from: hm["from"] || "",
      to: hm["to"] || "",
      subject: hm["subject"] || "",
      date: hm["date"] || "",
      messageId: hm["message-id"] || "",
      references: hm["references"] || "",
      snippet: String(m?.snippet || "").trim(),
    };
  });
  const firstMsg = parsedMsgs[0] || {};
  const lastMsg = parsedMsgs[parsedMsgs.length - 1] || {};
  const subject = lastMsg.subject || firstMsg.subject || "(Tanpa Subjek)";
  const refChainParts: string[] = [];
  if (lastMsg.references) {
    refChainParts.push(lastMsg.references);
  }
  if (lastMsg.messageId && !lastMsg.references.includes(lastMsg.messageId)) {
    refChainParts.push(lastMsg.messageId);
  }
  return {
    thread_id: String(data?.id || threadId),
    subject,
    from: lastMsg.from || firstMsg.from || "",
    to: lastMsg.to || firstMsg.to || "",
    snippet: lastMsg.snippet || firstMsg.snippet || "",
    message_count: parsedMsgs.length || 1,
    last_message_id: lastMsg.messageId || "",
    references: refChainParts.join(" ").trim(),
    last_message_date: lastMsg.date || "",
    messages: parsedMsgs.slice(-5).map((m: any) => ({
      id: m.id,
      from: m.from,
      to: m.to,
      date: m.date,
      snippet: m.snippet,
    })),
  };
}

function encodeRfc2047Word(text: string): string {
  return `=?UTF-8?B?${Buffer.from(stripEmailHeaderVal(text), "utf-8").toString("base64")}?=`;
}

function wrapBase6476(b64: string): string {
  return b64.replace(/(.{1,76})/g, "$1\r\n").replace(/\r\n$/, "");
}

function buildSalesMimeEmail(opts: {
  to: string;
  cc?: string;
  subject: string;
  textBody: string;
  htmlBody: string;
  inReplyTo?: string;
  references?: string;
  attachments?: Array<{ filename: string; mimetype: string; buffer: Buffer }>;
}) {
  const cleanTo = stripEmailHeaderVal(opts.to);
  const cleanCc = stripEmailHeaderVal(opts.cc);
  const cleanSubject = stripEmailHeaderVal(opts.subject);
  const ensureMsgIdAngles = (val: string) =>
    val
      .split(/\s+/)
      .map((part) => {
        const s = part.trim();
        if (!s) return "";
        if (s.startsWith("<") && s.endsWith(">")) return s;
        return s.includes("@") ? `<${s.replace(/^<+|>+$/g, "")}>` : s;
      })
      .filter(Boolean)
      .join(" ");

  const cleanReplyTo = ensureMsgIdAngles(stripEmailHeaderVal(opts.inReplyTo));
  const cleanRefs = ensureMsgIdAngles(stripEmailHeaderVal(opts.references));
  const files = Array.isArray(opts.attachments) ? opts.attachments : [];

  const altBoundary = `alt_${crypto.randomBytes(8).toString("hex")}`;
  const mixBoundary = `mix_${crypto.randomBytes(8).toString("hex")}`;

  const headers: string[] = [
    `To: ${cleanTo}`,
    ...(cleanCc ? [`Cc: ${cleanCc}`] : []),
    `Subject: ${encodeRfc2047Word(cleanSubject)}`,
    ...(cleanReplyTo ? [`In-Reply-To: ${cleanReplyTo}`] : []),
    ...(cleanRefs ? [`References: ${cleanRefs}`] : cleanReplyTo ? [`References: ${cleanReplyTo}`] : []),
    "MIME-Version: 1.0",
  ];

  const altSection = [
    `--${altBoundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    wrapBase6476(Buffer.from(opts.textBody || "", "utf-8").toString("base64")),
    "",
    `--${altBoundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    wrapBase6476(Buffer.from(opts.htmlBody || "", "utf-8").toString("base64")),
    "",
    `--${altBoundary}--`,
  ].join("\r\n");

  let mimeMessage = "";
  if (files.length === 0) {
    headers.push(`Content-Type: multipart/alternative; boundary="${altBoundary}"`);
    mimeMessage = `${headers.join("\r\n")}\r\n\r\n${altSection}`;
  } else {
    headers.push(`Content-Type: multipart/mixed; boundary="${mixBoundary}"`);
    const parts: string[] = [
      `--${mixBoundary}`,
      `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
      "",
      altSection,
    ];
    for (const att of files) {
      const safeName = stripEmailHeaderVal(att.filename || "dokumen.pdf").replace(/["\\]/g, "_");
      const safeMime = stripEmailHeaderVal(att.mimetype || "application/octet-stream");
      const isPureAscii = /^[\x20-\x7E]+$/.test(safeName);
      const asciiFallback = safeName.replace(/[^\x20-\x7E]/g, "_") || "dokumen.pdf";
      const dispHeader = isPureAscii
        ? `Content-Disposition: attachment; filename="${safeName}"`
        : `Content-Disposition: attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(safeName)}`;
      parts.push(
        `--${mixBoundary}`,
        `Content-Type: ${safeMime}; name="${asciiFallback}"`,
        "Content-Transfer-Encoding: base64",
        dispHeader,
        "",
        wrapBase6476(att.buffer.toString("base64"))
      );
    }
    parts.push(`--${mixBoundary}--`);
    mimeMessage = `${headers.join("\r\n")}\r\n\r\n${parts.join("\r\n")}`;
  }

  return Buffer.from(mimeMessage, "utf-8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function evaluateSalesPipelineReminders(
  deps: SalesPipelineDeps,
  options: {
    forceSendForToday?: boolean;
    targetDealId?: string;
    collectAlertsOnly?: boolean;
    pipelineId?: string;
    ctx?: SalesLookupContext;
    preDecoratedById?: Map<string, any>;
  } = {}
) {
  const { db, createNotification, saveDbToFile } = deps;
  ensureSalesCollections(db);
  const ctx = options.ctx || buildSalesLookupContext(db);
  const requestedPipeId = options.pipelineId ? String(options.pipelineId).trim() : "";
  const defaultSettings = getSalesSettingsForPipeline(db, requestedPipeId || "default");
  const today = todayIso();

  const humanUsers = (db.users || []).filter(
    (u: any) => u && !u.is_bot && u.role !== "assistant" && u.status !== "suspended" && u.status !== "deleted"
  );
  const humanUserById = new Map<string, any>();
  for (const u of humanUsers) {
    if (u?.user_id) humanUserById.set(String(u.user_id), u);
  }
  const legalUsers = humanUsers.filter((u: any) => resolveSalesTeamBucket(u) === "legal");
  const financeUsers = humanUsers.filter((u: any) => resolveSalesTeamBucket(u) === "finance");
  const leaderUsers = humanUsers.filter((u: any) => {
    const c = classifyUserSalesRole(u);
    return c.persona === "leader" || c.persona === "admin";
  });

  const resolveReminderTaskForUser = (
    deal: any,
    preferredKind: "legal_nda" | "legal_pks" | "finance" | "next_action" | "escalation" | undefined,
    recUser: any
  ) => {
    const lt = deal?.linked_tasks || {};
    const findActiveTask = (tid?: string | null) =>
      tid ? ctx.activeTaskById.get(String(tid)) || null : null;

    if (preferredKind === "legal_nda") {
      return (
        findActiveTask(lt.legal_nda_task_id) ||
        findActiveTask(lt.legal_task_id) ||
        ctx.taskByDealAndKindActive.get(`${deal?.id}:legal_nda`) ||
        null
      );
    }
    if (preferredKind === "legal_pks") {
      return (
        findActiveTask(lt.legal_pks_task_id) ||
        findActiveTask(lt.legal_task_id) ||
        ctx.taskByDealAndKindActive.get(`${deal?.id}:legal_pks`) ||
        null
      );
    }
    if (preferredKind === "finance") {
      return (
        findActiveTask(lt.finance_task_id) ||
        ctx.taskByDealAndKindActive.get(`${deal?.id}:finance`) ||
        null
      );
    }
    if (preferredKind === "escalation") {
      return findActiveTask(lt.escalation_task_id) || findActiveTask(lt.next_action_task_id);
    }

    const bucket = resolveSalesTeamBucket(recUser);
    if (bucket === "legal") {
      return (
        findActiveTask(lt.legal_pks_task_id) ||
        findActiveTask(lt.legal_nda_task_id) ||
        findActiveTask(lt.legal_task_id)
      );
    }
    if (bucket === "finance") {
      return findActiveTask(lt.finance_task_id);
    }
    if (recUser?.user_id) {
      const dealTasks = ctx.activeTasksByDealId.get(String(deal?.id)) || [];
      const assignedForDeal = dealTasks.find(
        (t: any) =>
          t.assignee_id === recUser.user_id ||
          (Array.isArray(t.assignee_ids) && t.assignee_ids.includes(recUser.user_id))
      );
      if (assignedForDeal) return assignedForDeal;
    }
    return findActiveTask(lt.next_action_task_id);
  };

  const alerts: any[] = [];
  let mutated = false;
  let notificationsSent = 0;

  const sentTodayKeys = new Set<string>();
  if (!options.forceSendForToday && !options.collectAlertsOnly) {
    for (const l of db.sales_reminder_logs || []) {
      if (l && l.date === today && l.key) sentTodayKeys.add(String(l.key));
    }
  }

  const hasSentToday = (key: string): boolean => {
    if (options.forceSendForToday) return false;
    return sentTodayKeys.has(key);
  };

  const markSentToday = (key: string, dealId: string, title: string, body: string) => {
    sentTodayKeys.add(key);
    db.sales_reminder_logs.unshift({
      id: `srlog_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      key,
      deal_id: dealId,
      date: today,
      title,
      body,
      created_at: new Date().toISOString(),
    });
    if (db.sales_reminder_logs.length > 400) {
      db.sales_reminder_logs.length = 400;
    }
    mutated = true;
    notificationsSent += 1;
  };

  const dispatchFriendlyReminder = (params: {
    milestoneKey: string;
    deal: any;
    recipientIds: string[];
    title: string;
    naturalBody: string;
    buildBody?: (recUser: any, recFirstName: string) => string;
    badgeLabel: string;
    badgeTone: "good" | "warn" | "danger";
    actionHint: string;
    preferredTaskKind?: "legal_nda" | "legal_pks" | "finance" | "next_action" | "escalation";
  }) => {
    if (options.collectAlertsOnly) return;
    const uniqueRecipients = Array.from(new Set(params.recipientIds.filter(Boolean)));
    if (uniqueRecipients.length === 0) return;
    const dedupKey = `${params.deal.id}:${params.milestoneKey}`;
    if (hasSentToday(dedupKey)) return;

    markSentToday(dedupKey, params.deal.id, params.title, params.naturalBody);

    for (const uid of uniqueRecipients) {
      const recUser = humanUserById.get(String(uid));
      const recFirstName = String(recUser?.name || "").trim().split(/\s+/)[0];
      const recHasSalesAccess = canAccessSalesPipelineServer(recUser);
      const linkedTask = resolveReminderTaskForUser(params.deal, params.preferredTaskKind, recUser);
      const linkedTaskKey = linkedTask?.key || linkedTask?.number_str || undefined;
      const recipientLink = recHasSalesAccess
        ? buildDealSalesLink(params.deal)
        : linkedTask
        ? `/tasks?task=${linkedTask.id}`
        : "/tasks";
      const dealPipeSettings = getSalesSettingsForPipeline(db, getDealPipelineId(params.deal));
      const perUserBody = params.buildBody ? params.buildBody(recUser, recFirstName) : params.naturalBody;
      const perUserHint = recHasSalesAccess
        ? params.actionHint
        : linkedTask
        ? `${params.actionHint} Buka Card Tugas ${linkedTaskKey || ""} di menu Tugas.`
        : `${params.actionHint} Cek detail pekerjaan Anda di menu Tugas.`;

      if (dealPipeSettings.in_app_notif_enabled !== false) {
        createNotification({
          user_id: uid,
          title: params.title,
          body: perUserBody,
          type: "sales_pipeline_reminder",
          category: recHasSalesAccess ? "sales" : "tasks",
          task_id: linkedTask?.id || undefined,
          deal_id: params.deal.id,
          company_name: params.deal.company_name,
          link: recipientLink,
        });
      }
      if (dealPipeSettings.assistant_dm_enabled !== false) {
        sendNaturalAssistantDm(deps, uid, {
          greetingTitle: params.title,
          naturalMessage: perUserBody,
          deal: params.deal,
          badgeLabel: params.badgeLabel,
          badgeTone: params.badgeTone,
          actionHint: perUserHint,
          ...(linkedTask && !recHasSalesAccess
            ? {
                taskId: linkedTask.id,
                taskKey: linkedTaskKey,
                taskTitle: linkedTask.title,
                ctaLabel: linkedTaskKey ? `Buka Card Tugas (${linkedTaskKey})` : "Buka Card Tugas",
                ctaHref: `/tasks?task=${linkedTask.id}`,
              }
            : !recHasSalesAccess
            ? {
                ctaLabel: "Buka Menu Tugas",
                ctaHref: "/tasks",
              }
            : {}),
        });
      }
    }
  };

  for (const rawDeal of db.sales_deals || []) {
    if (!rawDeal || isSalesDealTrashed(rawDeal)) continue;
    if (options.targetDealId && rawDeal.id !== options.targetDealId) continue;
    const dealPipeId = getDealPipelineId(rawDeal);
    if (requestedPipeId && dealPipeId !== requestedPipeId) continue;
    let settings = ctx.settingsByPipeline.get(dealPipeId);
    if (!settings) {
      settings = getSalesSettingsForPipeline(db, dealPipeId) || defaultSettings;
      ctx.settingsByPipeline.set(dealPipeId, settings);
    }

    const dec = options.preDecoratedById?.get(rawDeal.id) || decorateSalesDeal(rawDeal, db, ctx);
    const ownerUser = rawDeal.sales_owner_id ? humanUserById.get(String(rawDeal.sales_owner_id)) : undefined;
    const ownerFirstName = String(ownerUser?.name || "Rekan Sales").split(" ")[0];
    const picName = rawDeal.client_pic_name || "PIC Klien";
    const company = rawDeal.company_name || "Klien";

    // 1. Custom Per-Deal Follow-Up Date / Next Action Reminder
    const customRemDate = rawDeal.reminder_config?.custom_reminder_date || rawDeal.next_action_date;
    const remindBefore = Number(rawDeal.reminder_config?.remind_before_days || 0);
    if (
      rawDeal.reminder_config?.enabled !== false &&
      rawDeal.stage !== "closed_won" &&
      rawDeal.stage !== "closed_lost" &&
      customRemDate
    ) {
      const diff = diffDaysFromToday(customRemDate);
      if (diff !== null && diff <= remindBefore) {
        const isLate = diff < 0;
        const label = isLate
          ? `Follow-Up Terlewat ${Math.abs(diff)} Hari`
          : diff === 0
          ? "Jadwal Follow-Up Hari Ini"
          : `Pengingat H-${diff} Follow-Up`;
        const naturalBody = isLate
          ? `Halo ${ownerFirstName} 👋, jadwal follow-up untuk ${company} (${picName}) seharusnya dilakukan ${Math.abs(
              diff
            )} hari lalu untuk "${rawDeal.next_action || "tindak lanjut penawaran"}". Yuk segera dihubungi atau atur jadwal follow-up yang baru ya.`
          : `Halo ${ownerFirstName} 👋, hari ini ada jadwal follow-up ke ${company} (${picName}): "${
              rawDeal.next_action || "Sapa dan tanyakan kabar penawaran"
            }". Kamu bisa langsung kirim pesan WhatsApp atau email dari dashboard Sales Pipeline.`;

        alerts.push({
          id: `alert_followup_${rawDeal.id}`,
          deal_id: rawDeal.id,
          company_name: company,
          client_pic_name: picName,
          client_pic_phone: rawDeal.client_pic_phone || "",
          client_pic_email: rawDeal.client_pic_email || "",
          sales_owner_id: rawDeal.sales_owner_id,
          sales_owner_name: dec.sales_owner_name,
          stage: rawDeal.stage,
          stage_label: dec.stage_label,
          deal_value: rawDeal.deal_value,
          category: "followup",
          tone: isLate ? "danger" : "warn",
          badge_label: label,
          summary: rawDeal.next_action || "Hubungi klien untuk tindak lanjut",
          natural_message: naturalBody,
          task_id: dec.linked_tasks?.next_action_task_id || null,
          task_key: dec.linked_tasks?.next_action_task_key || null,
        });

        dispatchFriendlyReminder({
          milestoneKey: `followup:${customRemDate}:${diff <= 0 ? "due" : "before"}`,
          deal: rawDeal,
          recipientIds: [rawDeal.sales_owner_id],
          title: `Pengingat Follow-Up: ${company}`,
          naturalBody,
          badgeLabel: label,
          badgeTone: isLate ? "danger" : "warn",
          actionHint: `Rencana tindak lanjut: ${rawDeal.next_action || "Hubungi PIC klien"}`,
        });
      }
    }

    // 2. Stage 1 (Lead) No-Reply milestones (e.g. H+2, H+5, H+10 -> Auto Nurture)
    if (rawDeal.stage === "lead" && !rawDeal.is_nurture) {
      const noReplyDays = daysElapsedSince(rawDeal.last_contact_at || rawDeal.stage_entered_at);
      const leadMilestones: number[] = Array.isArray(settings.lead_followup_days)
        ? settings.lead_followup_days.map(Number).filter((n: number) => n > 0)
        : [2, 5, 10];
      const nurtureAfter = Number(settings.auto_nurture_after_days || 10);

      if (noReplyDays >= nurtureAfter) {
        rawDeal.is_nurture = true;
        rawDeal.bottleneck_type = "client_slow_response";
        rawDeal.bottleneck_note = `Belum ada balasan selama ${noReplyDays} hari, dipindahkan otomatis ke daftar Nurture.`;
        mutated = true;
        const naturalBody = `Halo ${ownerFirstName} 👋, prospek ${company} (${picName}) sudah ${noReplyDays} hari belum membalas sejak kontak terakhir. Untuk menjaga fokus pipeline utama, deal ini otomatis dipindahkan ke daftar Nurture supaya bisa disapa kembali di waktu yang tepat.`;
        dispatchFriendlyReminder({
          milestoneKey: `lead_nurture:${noReplyDays}`,
          deal: rawDeal,
          recipientIds: [rawDeal.sales_owner_id],
          title: `Dipindahkan ke Daftar Nurture: ${company}`,
          naturalBody,
          badgeLabel: `Nurture (H+${noReplyDays})`,
          badgeTone: "warn",
          actionHint: "Jadwalkan sapaan berkala untuk menjaga hubungan baik dengan klien.",
        });
      } else {
        const hitMilestone = [...leadMilestones].sort((a, b) => b - a).find((m) => noReplyDays >= m);
        if (hitMilestone) {
          const naturalBody = `Halo ${ownerFirstName} 👋, sekadar mengingatkan kalau ${company} (${picName}) sudah ${noReplyDays} hari belum membalas sejak kontak pertama. Yuk coba disapa lagi lewat WhatsApp atau email supaya prospeknya tetap hangat.`;
          dispatchFriendlyReminder({
            milestoneKey: `lead_noreply:h${hitMilestone}`,
            deal: rawDeal,
            recipientIds: [rawDeal.sales_owner_id],
            title: `Pengingat Sapa Prospek (Hari ke-${noReplyDays}): ${company}`,
            naturalBody,
            badgeLabel: `Belum Balas ${noReplyDays} Hari`,
            badgeTone: "warn",
            actionHint: "Gunakan tombol 1-klik WhatsApp untuk menyapa kembali.",
          });
        }
      }
    }

    // 3. NDA & PKS Legal Tracker Reminders (Every N days to Sales & Legal, Escalation to Manager at H+10)
    const legalInterval = Math.max(1, Number(settings.legal_reminder_interval_days || 3));
    const ndaEscalationDays = Math.max(3, Number(settings.nda_escalation_days || 10));

    for (const docType of ["nda", "pks"] as const) {
      const doc = rawDeal.legal_tracker?.[docType];
      if (!doc || !["drafting", "review", "negotiation"].includes(doc.status)) continue;
      const docLabel = docType.toUpperCase();
      const waitDays = docType === "nda" ? dec.nda_days_waiting : dec.pks_days_waiting;
      const posLabel = doc.last_position === "client" ? "di pihak klien" : "di pihak Internal";
      const legalRecipients = [
        rawDeal.sales_owner_id,
        doc.pic_user_id,
        ...legalUsers.map((u: any) => u.user_id),
      ].filter(Boolean);

      if (waitDays >= legalInterval) {
        const bucket = Math.floor(waitDays / legalInterval) * legalInterval;
        const naturalBody = `Halo Tim Legal & ${ownerFirstName} 👋, dokumen ${docLabel} (${
          doc.draft_version || "v1"
        }) untuk ${company} saat ini sudah ${waitDays} hari dalam proses review dan posisi draf terakhir ada ${posLabel}. Mohon dibantu tindak lanjutnya ya agar kerja sama bisa segera berjalan.`;

        alerts.push({
          id: `alert_legal_${docType}_${rawDeal.id}`,
          deal_id: rawDeal.id,
          company_name: company,
          client_pic_name: picName,
          client_pic_phone: rawDeal.client_pic_phone || "",
          client_pic_email: rawDeal.client_pic_email || "",
          sales_owner_id: rawDeal.sales_owner_id,
          sales_owner_name: dec.sales_owner_name,
          stage: rawDeal.stage,
          stage_label: dec.stage_label,
          deal_value: rawDeal.deal_value,
          category: "legal",
          tone: waitDays >= ndaEscalationDays ? "danger" : "warn",
          badge_label: `${docLabel} ${waitDays} Hari (${doc.last_position === "client" ? "Di Klien" : "Di Internal"})`,
          summary: `Draf ${docLabel} ${doc.draft_version || "v1"} menunggu review ${posLabel}`,
          natural_message: naturalBody,
          task_id: dec.linked_tasks?.legal_task_id || null,
          task_key: dec.linked_tasks?.legal_task_key || null,
        });

        dispatchFriendlyReminder({
          milestoneKey: `legal_${docType}:d${bucket}`,
          deal: rawDeal,
          recipientIds: legalRecipients,
          title: `Pengingat Dokumen ${docLabel}: ${company}`,
          naturalBody,
          badgeLabel: `${docLabel} ${waitDays} Hari`,
          badgeTone: waitDays >= ndaEscalationDays ? "danger" : "warn",
          actionHint: `Posisi draf terakhir: ${posLabel}`,
          preferredTaskKind: docType === "pks" ? "legal_pks" : "legal_nda",
        });
      }

      if (docType === "nda" && waitDays >= ndaEscalationDays) {
        if (settings.auto_create_sales_tasks !== false && !rawDeal.linked_tasks?.escalation_task_id) {
          upsertSalesDealTask(deps, rawDeal, "escalation", {
            title: `Pendampingan NDA Tertahan (${waitDays} Hari) — ${company}`,
            assigneeIds: leaderUsers.length > 0 ? [leaderUsers[0].user_id] : [rawDeal.sales_owner_id],
            priority: "urgent",
            note: `Proses NDA untuk ${company} sudah berjalan ${waitDays} hari (posisi terakhir ${posLabel}).`,
          });
          mutated = true;
        }
        const formatNdaEscBody = (recipientLabel: string) =>
          `Halo ${recipientLabel} 👋, mohon bantuannya untuk meninjau deal ${company} (senilai ${formatRupiahNatural(
            rawDeal.deal_value
          )}) yang ditangani oleh ${dec.sales_owner_name}. Dokumen NDA sudah berproses selama ${waitDays} hari dan saat ini berada ${posLabel}. Card Task pendampingan sudah disiapkan agar kendalanya bisa segera teratasi.`;
        dispatchFriendlyReminder({
          milestoneKey: `nda_escalation:d${ndaEscalationDays}`,
          deal: rawDeal,
          recipientIds: [...leaderUsers.map((u: any) => u.user_id), rawDeal.sales_owner_id],
          title: `Perlu Tinjauan Pimpinan (NDA ${waitDays} Hari): ${company}`,
          naturalBody: formatNdaEscBody("Tim Manajemen"),
          buildBody: (_recUser, recFirstName) => formatNdaEscBody(recFirstName || "Tim Manajemen"),
          badgeLabel: `Eskalasi NDA ${waitDays} Hari`,
          badgeTone: "danger",
          actionHint: "Bantu percepat koordinasi NDA dengan tim Legal atau pihak klien.",
          preferredTaskKind: "escalation",
        });
      }
    }

    // 4. Proposal Sent Reminders (e.g. H+3, H+7)
    if (rawDeal.stage === "proposal_negotiation") {
      const propDays = dec.days_in_stage;
      const propMilestones: number[] = Array.isArray(settings.proposal_followup_days)
        ? settings.proposal_followup_days.map(Number).filter((n: number) => n > 0)
        : [3, 7];
      const hitProp = [...propMilestones].sort((a, b) => b - a).find((m) => propDays >= m);
      if (hitProp) {
        const naturalBody = `Halo ${ownerFirstName} 👋, proposal penawaran untuk ${company} (${picName}) senilai ${formatRupiahNatural(
          rawDeal.deal_value
        )} sudah dikirim ${propDays} hari yang lalu. Yuk tanyakan tanggapan mereka apakah ada bagian harga atau ruang lingkup yang perlu didiskusikan.`;
        dispatchFriendlyReminder({
          milestoneKey: `proposal_followup:h${hitProp}`,
          deal: rawDeal,
          recipientIds: [rawDeal.sales_owner_id],
          title: `Follow-Up Proposal (Hari ke-${propDays}): ${company}`,
          naturalBody,
          badgeLabel: `Proposal Hari ke-${propDays}`,
          badgeTone: "warn",
          actionHint: "Tanyakan feedback proposal atau jadwalkan sesi negosiasi.",
        });
      }
    }

    // 5. Invoice Reminders: H-7, H-0, H+3 (Finance), H+7 (Sales), H+14 (Atasan)
    const inv = rawDeal.invoice_tracker;
    if (inv && inv.status !== "not_sent" && inv.status !== "paid" && inv.due_date) {
      const dueDiff = diffDaysFromToday(inv.due_date);
      const invCfg = settings.invoice_reminder_days || DEFAULT_SALES_SETTINGS.invoice_reminder_days;
      const invAmountStr = formatRupiahNatural(inv.amount || rawDeal.deal_value);
      const invNo = inv.invoice_number || "Tagihan";
      const finRecipients = [inv.pic_finance_id, ...financeUsers.map((u: any) => u.user_id)].filter(Boolean);

      if (dueDiff !== null) {
        if (dueDiff < 0) {
          const daysLate = Math.abs(dueDiff);
          if (inv.status !== "overdue") {
            inv.status = "overdue";
            mutated = true;
          }
          const naturalBody = `Halo Tim Finance & ${ownerFirstName} 👋, tagihan ${invNo} untuk ${company} (${picName}) senilai ${invAmountStr} sudah melewati tanggal jatuh tempo selama ${daysLate} hari (jatuh tempo ${formatShortDateNatural(
            inv.due_date
          )}). Mohon dibantu konfirmasi jadwal pembayarannya ke pihak klien ya.`;

          alerts.push({
            id: `alert_invoice_${rawDeal.id}`,
            deal_id: rawDeal.id,
            company_name: company,
            client_pic_name: picName,
            client_pic_phone: rawDeal.client_pic_phone || "",
            client_pic_email: rawDeal.client_pic_email || "",
            sales_owner_id: rawDeal.sales_owner_id,
            sales_owner_name: dec.sales_owner_name,
            stage: rawDeal.stage,
            stage_label: dec.stage_label,
            deal_value: inv.amount || rawDeal.deal_value,
            category: "invoice",
            tone: "danger",
            badge_label: `Tagihan Terlambat ${daysLate} Hari`,
            summary: `${invNo} (${invAmountStr}) lewat jatuh tempo ${formatShortDateNatural(inv.due_date)}`,
            natural_message: naturalBody,
            task_id: dec.linked_tasks?.finance_task_id || null,
            task_key: dec.linked_tasks?.finance_task_key || null,
          });

          if (daysLate >= Number(invCfg.manager_escalation || 14)) {
            if (settings.auto_create_sales_tasks !== false && !rawDeal.linked_tasks?.escalation_task_id) {
              upsertSalesDealTask(deps, rawDeal, "escalation", {
                title: `Eskalasi Tagihan Terlambat ${daysLate} Hari (${invNo}) — ${company}`,
                assigneeIds: leaderUsers.length > 0 ? [leaderUsers[0].user_id] : [rawDeal.sales_owner_id],
                priority: "urgent",
                note: `Tagihan ${invNo} senilai ${invAmountStr} sudah melewati jatuh tempo ${daysLate} hari.`,
              });
              mutated = true;
            }
            const formatInvEscBody = (recipientLabel: string) =>
              `Halo ${recipientLabel} 👋, tagihan ${invNo} untuk ${company} senilai ${invAmountStr} sudah melewati jatuh tempo selama ${daysLate} hari. Mohon arahan serta bantuannya untuk koordinasi bersama tim Finance dan ${ownerFirstName} dengan ${picName} agar pembayaran segera diselesaikan.`;
            dispatchFriendlyReminder({
              milestoneKey: `invoice_overdue:manager_h${invCfg.manager_escalation || 14}`,
              deal: rawDeal,
              recipientIds: [...leaderUsers.map((u: any) => u.user_id), ...finRecipients, rawDeal.sales_owner_id],
              title: `Perlu Arahan Pimpinan (Tagihan Lewat ${daysLate} Hari): ${company}`,
              naturalBody: formatInvEscBody("Tim Manajemen"),
              buildBody: (_recUser, recFirstName) => formatInvEscBody(recFirstName || "Tim Manajemen"),
              badgeLabel: `Tagihan Lewat ${daysLate} Hari`,
              badgeTone: "danger",
              actionHint: "Koordinasikan penagihan prioritas bersama tim Finance dan Sales.",
              preferredTaskKind: "finance",
            });
          } else if (daysLate >= Number(invCfg.sales_overdue || 7)) {
            dispatchFriendlyReminder({
              milestoneKey: `invoice_overdue:sales_h${invCfg.sales_overdue || 7}`,
              deal: rawDeal,
              recipientIds: [rawDeal.sales_owner_id, ...finRecipients],
              title: `Follow-Up Tagihan Lewat ${daysLate} Hari: ${company}`,
              naturalBody,
              badgeLabel: `Tagihan Lewat ${daysLate} Hari`,
              badgeTone: "danger",
              actionHint: "Sales & Finance mohon bantu ingatkan PIC klien.",
              preferredTaskKind: "finance",
            });
          } else if (daysLate >= Number(invCfg.finance_overdue || 3)) {
            dispatchFriendlyReminder({
              milestoneKey: `invoice_overdue:finance_h${invCfg.finance_overdue || 3}`,
              deal: rawDeal,
              recipientIds: finRecipients.length ? finRecipients : [rawDeal.sales_owner_id],
              title: `Pengingat Tagihan Finance (H+${daysLate}): ${company}`,
              naturalBody,
              badgeLabel: `Tagihan H+${daysLate}`,
              badgeTone: "danger",
              actionHint: "Kirim pengingat pembayaran ramah ke bagian Finance klien.",
              preferredTaskKind: "finance",
            });
          }
        } else if (dueDiff === 0) {
          dispatchFriendlyReminder({
            milestoneKey: `invoice_due:h0`,
            deal: rawDeal,
            recipientIds: [...finRecipients, rawDeal.sales_owner_id],
            title: `Tagihan Jatuh Tempo Hari Ini: ${company}`,
            naturalBody: `Halo Tim Finance & ${ownerFirstName} 👋, hari ini adalah tanggal jatuh tempo pembayaran tagihan ${invNo} untuk ${company} senilai ${invAmountStr}. Yuk sapa ${picName} untuk memastikan proses pembayarannya lancar.`,
            badgeLabel: "Jatuh Tempo Hari Ini",
            badgeTone: "warn",
            actionHint: "Konfirmasi jadwal transfer hari ini.",
            preferredTaskKind: "finance",
          });
        } else if (dueDiff <= Number(invCfg.before_due || 7)) {
          dispatchFriendlyReminder({
            milestoneKey: `invoice_due:before_h${invCfg.before_due || 7}`,
            deal: rawDeal,
            recipientIds: [...finRecipients, rawDeal.sales_owner_id],
            title: `Pengingat H-${dueDiff} Jatuh Tempo Tagihan: ${company}`,
            naturalBody: `Halo Tim Finance & ${ownerFirstName} 👋, tagihan ${invNo} untuk ${company} senilai ${invAmountStr} akan jatuh tempo dalam ${dueDiff} hari (${formatShortDateNatural(
              inv.due_date
            )}). Pastikan dokumen tagihan sudah lengkap diterima oleh bagian pembayaran klien ya.`,
            badgeLabel: `Jatuh Tempo ${dueDiff} Hari Lagi`,
            badgeTone: "warn",
            actionHint: "Pastikan tidak ada kendala administrasi invoice di klien.",
            preferredTaskKind: "finance",
          });
        }
      }
    }

    // 6. Existing Client Lifecycle (Check-in 30d, Upsell 60d, Renewal H-90/H-60/H-30) & Closed Lost 90d Recheck
    if (rawDeal.stage === "closed_won" && rawDeal.client_lifecycle) {
      const lc = rawDeal.client_lifecycle;
      const checkinDiff = diffDaysFromToday(lc.next_checkin_date);
      if (checkinDiff !== null && checkinDiff <= 3) {
        const naturalBody = `Halo ${ownerFirstName} 👋, sudah waktunya sapa rutin (Check-in) dengan klien aktif ${company} (${picName}). Yuk tanyakan bagaimana pengalaman pemakaian layanan sejauh ini supaya hubungan tetap terjaga baik.`;
        dispatchFriendlyReminder({
          milestoneKey: `client_checkin:${lc.next_checkin_date}`,
          deal: rawDeal,
          recipientIds: [rawDeal.sales_owner_id],
          title: `Waktunya Sapa Klien (Check-In): ${company}`,
          naturalBody,
          badgeLabel: "Jadwal Check-In Klien",
          badgeTone: "good",
          actionHint: "Sapa klien dan pastikan layanan berjalan memuaskan.",
        });
      }
      const upsellDiff = diffDaysFromToday(lc.next_upsell_date);
      if (upsellDiff !== null && upsellDiff <= 5) {
        const naturalBody = `Halo ${ownerFirstName} 👋, klien ${company} (${picName}) sudah memasuki jadwal penjajakan Upsell. Yuk tawarkan penambahan kuota atau fitur baru yang relevan dengan perkembangan bisnis mereka.`;
        dispatchFriendlyReminder({
          milestoneKey: `client_upsell:${lc.next_upsell_date}`,
          deal: rawDeal,
          recipientIds: [rawDeal.sales_owner_id],
          title: `Peluang Upsell Klien Aktif: ${company}`,
          naturalBody,
          badgeLabel: "Jadwal Tanya Upsell",
          badgeTone: "good",
          actionHint: "Diskusikan kebutuhan ekspansi layanan dengan klien.",
        });
      }
      const contractEndDiff = diffDaysFromToday(lc.contract_end);
      const renewalMilestones: number[] = Array.isArray(settings.client_cycle_days?.renewal_milestones)
        ? settings.client_cycle_days.renewal_milestones.map(Number)
        : [90, 60, 30];
      if (contractEndDiff !== null && contractEndDiff >= 0) {
        const hitRen = [...renewalMilestones].sort((a, b) => a - b).find((m) => contractEndDiff <= m);
        if (hitRen) {
          const naturalBody = `Halo ${ownerFirstName} 👋, masa kontrak layanan ${company} (${picName}) akan berakhir dalam ${contractEndDiff} hari (${formatShortDateNatural(
            lc.contract_end
          )}). Yuk mulai siapkan penawaran perpanjangan kontrak (Renewal) dari sekarang.`;
          dispatchFriendlyReminder({
            milestoneKey: `client_renewal:h${hitRen}`,
            deal: rawDeal,
            recipientIds: [rawDeal.sales_owner_id],
            title: `Persiapan Perpanjangan Kontrak (H-${contractEndDiff}): ${company}`,
            naturalBody,
            badgeLabel: `Renewal H-${contractEndDiff}`,
            badgeTone: contractEndDiff <= 30 ? "danger" : "warn",
            actionHint: "Siapkan proposal perpanjangan kontrak sebelum masa aktif habis.",
          });
        }
      }
    }

    if (rawDeal.stage === "closed_lost" && rawDeal.recheck_date) {
      const recheckDiff = diffDaysFromToday(rawDeal.recheck_date);
      if (recheckDiff !== null && recheckDiff <= 3) {
        const naturalBody = `Halo ${ownerFirstName} 👋, sudah mendekati 90 hari sejak deal ${company} (${picName}) ditunda/batal dengan catatan "${
          rawDeal.lost_reason || "belum sesuai waktu"
        }". Yuk coba hubungi kembali untuk melihat apakah kebutuhan mereka sudah dibuka lagi sekarang.`;
        dispatchFriendlyReminder({
          milestoneKey: `lost_recheck:${rawDeal.recheck_date}`,
          deal: rawDeal,
          recipientIds: [rawDeal.sales_owner_id],
          title: `Waktunya Sapa Kembali Prospek Lama: ${company}`,
          naturalBody,
          badgeLabel: "Cek Ulang 90 Hari",
          badgeTone: "good",
          actionHint: "Sapa kembali PIC klien untuk menjajaki peluang baru.",
        });
      }
    }
  }

  // 7. Scheduled Executive Sales Report per Pipeline to Atasan / Selected Recipients
  if (!options.collectAlertsOnly) {
    const allPipelines = ensureSalesPipelines(db);
    const targetPipelines = requestedPipeId
      ? allPipelines.filter((p) => p.id === requestedPipeId)
      : allPipelines;
    const now = new Date();
    const curDayOfWeek = now.getDay(); // 0=Sun, 1=Mon...
    const curDayOfMonth = now.getDate();

    for (const pipe of targetPipelines) {
      const pipeSettings = getSalesSettingsForPipeline(db, pipe.id);
      const repSched = pipeSettings?.auto_report_schedule;
      if (!repSched || !repSched.enabled) continue;
      const freq = repSched.frequency || "daily";
      let dueToday = false;
      if (freq === "daily") {
        dueToday = true;
      } else if (freq === "weekly") {
        dueToday = curDayOfWeek === Number(repSched.day_of_week ?? 1);
      } else if (freq === "monthly") {
        dueToday = curDayOfMonth === Number(repSched.day_of_month ?? 1);
      }

      if (dueToday && repSched.last_sent_date !== today) {
        const targetRecipients =
          Array.isArray(repSched.recipient_ids) && repSched.recipient_ids.length > 0
            ? repSched.recipient_ids
            : leaderUsers.map((u: any) => u.user_id);
        if (targetRecipients.length > 0) {
          const res = dispatchExecutiveSalesReport(deps, {
            recipientIds: targetRecipients,
            includeSections: repSched.include_sections,
            customNote: repSched.custom_note,
            senderName: "Jadwal Otomatis Asli Assistant",
            isScheduled: true,
            pipelineId: pipe.id,
          });
          if (res.sent_count > 0) {
            repSched.last_sent_date = today;
            repSched.last_sent_at = new Date().toISOString();
            mutated = true;
            notificationsSent += res.sent_count;
          }
        }
      }
    }
  }

  if (mutated && !options.collectAlertsOnly) {
    saveDbToFile(false);
  }

  return {
    alerts,
    notifications_sent: notificationsSent,
  };
}

function normalizeReportSections(raw?: any): Set<string> {
  if (Array.isArray(raw) && raw.length > 0) {
    return new Set(raw.map((s) => String(s)));
  }
  if (raw && typeof raw === "object") {
    const out = new Set<string>();
    if (raw.kpi_summary !== false) out.add("kpi");
    if (raw.bottlenecks !== false) out.add("stalled");
    if (raw.legal_queue !== false) out.add("legal");
    if (raw.overdue_invoices !== false) out.add("invoice");
    if (raw.client_lifecycle !== false) out.add("cycle");
    return out.size > 0 ? out : new Set(["kpi", "stalled", "legal", "invoice", "cycle"]);
  }
  return new Set(["kpi", "stalled", "legal", "invoice", "cycle"]);
}

export function buildExecutiveSalesReportData(
  db: Record<string, any>,
  opts: {
    includeSections?: any;
    customNote?: string;
    senderName?: string;
    recipientName?: string;
    isScheduled?: boolean;
    pipelineId?: string;
    ctx?: SalesLookupContext;
    preDecoratedDeals?: any[];
  } = {}
) {
  ensureSalesCollections(db);
  const targetPipelineId = opts.pipelineId ? String(opts.pipelineId).trim() : "";
  const allPipelinesList = ensureSalesPipelines(db);
  const matchedPipeline = targetPipelineId
    ? allPipelinesList.find((p) => p.id === targetPipelineId)
    : null;
  const showPipelineLabel = allPipelinesList.length >= 2 && matchedPipeline && !matchedPipeline.is_default;
  const ctx = opts.ctx || (opts.preDecoratedDeals ? undefined : buildSalesLookupContext(db));
  const allDecorated = Array.isArray(opts.preDecoratedDeals)
    ? opts.preDecoratedDeals
    : (db.sales_deals || [])
        .filter((d: any) => d && !isSalesDealTrashed(d) && (!targetPipelineId || getDealPipelineId(d) === targetPipelineId))
        .map((d: any) => decorateSalesDeal(d, db, ctx));
  const activeDeals = allDecorated.filter((d: any) => d.stage !== "closed_won" && d.stage !== "closed_lost");
  const wonDeals = allDecorated.filter((d: any) => d.stage === "closed_won");
  const stalledDeals = allDecorated.filter((d: any) => d.is_stalled);
  const legalDeals = allDecorated.filter((d: any) => d.is_waiting_legal);
  const overdueInvoiceDeals = allDecorated.filter((d: any) => d.is_invoice_overdue);

  const totalPipelineVal = activeDeals.reduce((sum: number, d: any) => sum + Number(d.deal_value || 0), 0);
  const totalWonVal = wonDeals.reduce((sum: number, d: any) => sum + Number(d.deal_value || 0), 0);
  const stalledVal = stalledDeals.reduce((sum: number, d: any) => sum + Number(d.deal_value || 0), 0);
  const overdueInvVal = overdueInvoiceDeals.reduce(
    (sum: number, d: any) => sum + Number(d.invoice_amount || d.deal_value || 0),
    0
  );
  const activeWithNextAction = activeDeals.filter((d: any) => d.has_next_action).length;
  const coveragePct = activeDeals.length > 0 ? Math.round((activeWithNextAction / activeDeals.length) * 100) : 100;
  const avgDaysInStage =
    activeDeals.length > 0
      ? Math.round(activeDeals.reduce((sum: number, d: any) => sum + Number(d.days_in_stage || 0), 0) / activeDeals.length)
      : 0;

  const sections = normalizeReportSections(opts.includeSections);

  const stageProgressFor = (stage: string) =>
    stage === "closed_won"
      ? 100
      : stage === "po_invoice"
      ? 90
      : stage === "pks"
      ? 80
      : stage === "proposal_negotiation"
      ? 70
      : stage === "poc"
      ? 55
      : stage === "nda"
      ? 40
      : stage === "qualification"
      ? 30
      : stage === "initial_meeting"
      ? 20
      : 10;

  const rows: any[] = [];
  if (sections.has("stalled")) {
    stalledDeals.slice(0, 6).forEach((d: any) => {
      rows.push({
        id: `rep_stall_${d.id}`,
        section: "Deal Tertahan & Bottleneck",
        filter_key: "stalled",
        title: `${d.company_name} · ${d.stage_label}`,
        subtitle: `${d.days_in_stage} hari di proses ini · batas ${d.stage_max_days}h · PIC: ${d.sales_owner_name}${
          d.board_task_statuses_summary ? ` · Status Board: ${d.board_task_statuses_summary}` : ""
        } · ${d.bottleneck_note || d.next_action || "Perlu tindak lanjut"}`,
        status_label: d.health_label,
        status_tone: "danger",
        right_value: formatRupiahNatural(d.deal_value),
        user_ids: [d.sales_owner_id].filter(Boolean),
        progress: stageProgressFor(d.stage),
        href: buildDealSalesLink(d),
      });
    });
  }
  if (sections.has("legal")) {
    legalDeals.slice(0, 6).forEach((d: any) => {
      const docType =
        d.pks_status !== "not_started" && d.pks_status !== "signed"
          ? "PKS"
          : d.nda_status !== "not_started" && d.nda_status !== "signed"
          ? "NDA"
          : d.pks_status !== "not_started"
          ? "PKS"
          : "NDA";
      const ver = docType === "PKS" ? d.pks_draft_version : d.nda_draft_version;
      const docStatus = docType === "PKS" ? d.pks_status : d.nda_status;
      const docStatusLabel = LEGAL_STATUS_LABEL_MAP[docStatus] || docStatus;
      const docTaskKey = docType === "PKS" ? d.pks_task_key : d.nda_task_key;
      const docTaskStatusLabel = docType === "PKS" ? d.pks_task_status_label : d.nda_task_status_label;
      const pos = (docType === "PKS" ? d.pks_position : d.nda_position) === "client" ? "Di Klien" : "Di Internal";
      const waitDays = docType === "PKS" ? d.pks_days_waiting : d.nda_days_waiting;
      const shortStageWord =
        docStatus === "signing"
          ? "Signing"
          : docTaskStatusLabel || docStatusLabel || pos;
      rows.push({
        id: `rep_leg_${d.id}`,
        section: "Antrean Dokumen Legal (NDA & PKS)",
        filter_key: "legal",
        title: `${d.company_name} — ${docType} ${ver} (${pos})`,
        subtitle: `Status Legal: ${docStatusLabel}${
          docTaskKey ? ` · Board Legal: ${docTaskKey} (${docTaskStatusLabel || docStatusLabel})` : ""
        } · Proses ${waitDays} hari · PIC Sales: ${d.sales_owner_name} · PIC Legal: ${d.legal_pic_name} · ${
          d.nda_note || d.pks_note || d.next_action || "-"
        }`,
        status_label: `${docType}: ${shortStageWord} (${waitDays}h)`,
        status_tone: docStatus === "signing" ? "good" : waitDays >= 10 ? "danger" : "warn",
        right_value: formatRupiahNatural(d.deal_value),
        user_ids: [d.sales_owner_id, d.legal_pic_id].filter(Boolean),
        progress: docStatus === "signing" ? 90 : stageProgressFor(d.stage),
        href: buildDealSalesLink(d),
      });
    });
  }
  if (sections.has("invoice")) {
    overdueInvoiceDeals.slice(0, 6).forEach((d: any) => {
      rows.push({
        id: `rep_inv_${d.id}`,
        section: "Tagihan Invoice Lewat Jatuh Tempo",
        filter_key: "invoice",
        title: `${d.company_name} (${d.invoice_number || "Invoice"})`,
        subtitle: `Jatuh tempo ${formatShortDateNatural(d.invoice_due_date)} · Terlambat ${d.invoice_days_overdue} hari · PIC: ${d.sales_owner_name}`,
        status_label: `Telat ${d.invoice_days_overdue} Hari`,
        status_tone: "danger",
        right_value: formatRupiahNatural(d.invoice_amount || d.deal_value),
        user_ids: [d.sales_owner_id, d.finance_pic_id].filter(Boolean),
        progress: 90,
        href: buildDealSalesLink(d),
      });
    });
  }
  if (sections.has("cycle")) {
    wonDeals.slice(0, 4).forEach((d: any) => {
      rows.push({
        id: `rep_won_${d.id}`,
        section: "Siklus Klien Aktif, Upsell & Renewal",
        filter_key: "invoice",
        title: `${d.company_name} (Klien Aktif)`,
        subtitle: `PIC: ${d.sales_owner_name} · Check-in: ${formatShortDateNatural(
          d.checkin_30d_date
        )} · Upsell: ${formatShortDateNatural(d.upsell_60d_date)} · Kontrak s/d ${formatShortDateNatural(
          d.contract_end_date
        )}`,
        status_label: "Existing Client",
        status_tone: "good",
        right_value: formatRupiahNatural(d.deal_value),
        user_ids: [d.sales_owner_id].filter(Boolean),
        progress: 100,
        href: buildDealSalesLink(d),
      });
    });
  }

  const topStalledNames = stalledDeals
    .slice(0, 2)
    .map((d: any) => `${d.company_name} (${d.days_in_stage}h di ${d.stage_label})`)
    .join(" dan ");

  const executiveSummary =
    `Saat ini terdapat ${activeDeals.length} deal aktif di pipeline dengan total nilai ${formatRupiahNatural(
      totalPipelineVal
    )} serta ${wonDeals.length} klien Existing Client senilai ${formatRupiahNatural(
      totalWonVal
    )}. Tingkat kepatuhan pengisian rencana follow-up berada di angka ${coveragePct}% dengan rata-rata durasi ${avgDaysInStage} hari per proses.` +
    (stalledDeals.length > 0
      ? ` Perhatian khusus Manajemen diperlukan pada ${stalledDeals.length} deal tertahan senilai ${formatRupiahNatural(
          stalledVal
        )}${topStalledNames ? ` — terutama ${topStalledNames}` : ""}.`
      : " Seluruh deal berjalan sesuai batas waktu proses.");

  const analysisPoints: Array<{
    title: string;
    text: string;
    tone?: "good" | "warn" | "danger" | "default";
  }> = [
    {
      title: "Kesehatan Pipeline & Kepatuhan Follow-Up",
      text: `${activeWithNextAction} dari ${activeDeals.length} deal aktif · ${coveragePct}% memiliki jadwal Next Action terisi. Rata-rata durasi per proses adalah ${avgDaysInStage} hari.`,
      tone: coveragePct >= 95 ? "good" : "warn",
    },
    {
      title: "Analisis Hambatan & Deal Tertahan",
      text:
        stalledDeals.length > 0
          ? `Terdapat ${stalledDeals.length} deal senilai ${formatRupiahNatural(
              stalledVal
            )} yang melewati batas hari atau mengalami hambatan. ${
              topStalledNames ? `Prioritas eskalasi: ${topStalledNames}.` : ""
            }`
          : "Tidak ada deal yang tertahan melewati batas hari SLA saat ini.",
      tone: stalledDeals.length > 0 ? "danger" : "good",
    },
    {
      title: "Antrean Dokumen Legal",
      text:
        legalDeals.length > 0
          ? (() => {
              const signingCnt = legalDeals.filter(
                (d: any) =>
                  d.nda_status === "signing" ||
                  d.pks_status === "signing" ||
                  d.nda_task_status === "signing" ||
                  d.pks_task_status === "signing"
              ).length;
              const clientCnt = legalDeals.filter(
                (d: any) => d.nda_position === "client" || d.pks_position === "client"
              ).length;
              const internalCnt = legalDeals.filter(
                (d: any) => d.nda_position !== "client" && d.pks_position !== "client"
              ).length;
              return `${legalDeals.length} dokumen NDA & PKS sedang diproses · ${clientCnt} posisi di Klien, ${internalCnt} posisi di Internal${
                signingCnt > 0 ? ` (${signingCnt} tahap Signing)` : ""
              }.`;
            })()
          : "Tidak ada antrean dokumen NDA atau PKS yang tertahan di Legal.",
      tone: legalDeals.length > 0 ? "warn" : "good",
    },
    {
      title: "Penagihan Invoice & Retensi Klien",
      text:
        overdueInvoiceDeals.length > 0
          ? `${overdueInvoiceDeals.length} tagihan invoice senilai ${formatRupiahNatural(
              overdueInvVal
            )} melewati jatuh tempo dan memerlukan koordinasi penagihan Finance & PIC Sales.`
          : `Seluruh tagihan invoice berjalan lancar dan ${wonDeals.length} klien aktif terjadwal dalam siklus Check-in & Upsell.`,
      tone: overdueInvoiceDeals.length > 0 ? "danger" : "good",
    },
  ];

  const pipelineSuffix = showPipelineLabel && matchedPipeline ? ` (${matchedPipeline.name})` : "";
  const title = opts.isScheduled
    ? `Laporan Terjadwal Sales Pipeline${pipelineSuffix} · ${formatShortDateNatural(todayIso())}`
    : `Laporan Eksekutif Sales Pipeline${pipelineSuffix} · ${formatShortDateNatural(todayIso())}`;

  const recFirstName = String(opts.recipientName || "").trim().split(/\s+/)[0];
  const greetingPrefix = recFirstName ? `Halo ${recFirstName} 👋,` : "Halo Tim Manajemen 👋,";
  const summaryText = [
    `${greetingPrefix} berikut laporan eksekutif & analisis statistik Sales Pipeline${pipelineSuffix} dari ${
      opts.senderName || "Tim Sales"
    }:`,
    `• Ringkasan Eksekutif: ${executiveSummary}`,
    opts.customNote ? `• Catatan Pengantar: "${opts.customNote}"` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const assistantReport = buildSummaryReportPayload({
    title,
    subtitle: `Dikirim oleh ${opts.senderName || "Tim Sales"} · Klik kotak statistik di bawah untuk memfilter daftar deal`,
    ctaLabel: showPipelineLabel && matchedPipeline ? `Buka ${matchedPipeline.name}` : "Buka Sales Pipeline",
    ctaHref: buildPipelineSalesLink(targetPipelineId || "default"),
    progressPercent: coveragePct,
    progressLabel: `Kepatuhan Rencana Follow-Up: ${coveragePct}% · Target 95%`,
    progressTone: coveragePct >= 95 ? "good" : "warn",
    executiveSummary,
    analysisPoints,
    stats: [
      {
        label: "Pipeline Aktif",
        value: formatRupiahNatural(totalPipelineVal),
        sublabel: `${activeDeals.length} deal · Won ${formatRupiahNatural(totalWonVal)}`,
        tone: "strong",
        filterKey: "all",
      },
      {
        label: "Deal Tertahan",
        value: `${stalledDeals.length} Deal`,
        sublabel: stalledDeals.length > 0 ? `Nilai ${formatRupiahNatural(stalledVal)}` : `Rata-rata ${avgDaysInStage} hr/proses`,
        tone: stalledDeals.length > 0 ? "danger" : "good",
        filterKey: "stalled",
      },
      {
        label: "Antrean Legal",
        value: `${legalDeals.length} Dokumen`,
        sublabel: "NDA & PKS sedang diproses",
        tone: legalDeals.length > 0 ? "warn" : "good",
        filterKey: "legal",
      },
      {
        label: "Invoice & Siklus",
        value: overdueInvoiceDeals.length > 0 ? `${overdueInvoiceDeals.length} Telat` : `${wonDeals.length} Klien`,
        sublabel:
          overdueInvoiceDeals.length > 0
            ? `Senilai ${formatRupiahNatural(overdueInvVal)}`
            : `${wonDeals.length} klien aktif Won`,
        tone: overdueInvoiceDeals.length > 0 ? "danger" : "good",
        filterKey: "invoice",
      },
    ],
    metrics: [
      { label: `Follow-Up Terisi ${coveragePct}%`, tone: coveragePct >= 95 ? "good" : "warn" },
      { label: `Rata-rata ${avgDaysInStage} Hari/Proses`, tone: avgDaysInStage <= 10 ? "good" : "warn" },
      { label: `${stalledDeals.length} Deal Tertahan`, tone: stalledDeals.length > 0 ? "danger" : "good" },
      { label: `${overdueInvoiceDeals.length} Invoice Telat`, tone: overdueInvoiceDeals.length > 0 ? "danger" : "good" },
    ],
    rows,
    footerNote:
      opts.customNote ||
      "Klik salah satu kartu statistik di atas untuk memfilter kategori, atau klik baris klien untuk membuka detail deal.",
  });

  return {
    title,
    summaryText,
    executiveSummary,
    analysisPoints,
    assistantReport,
  };
}

export function getSalesPipelineSnapshotForAssistant(db: Record<string, any>) {
  ensureSalesCollections(db);
  const ctx = buildSalesLookupContext(db);
  const allDecorated = (db.sales_deals || [])
    .filter((d: any) => d && !isSalesDealTrashed(d))
    .map((d: any) => decorateSalesDeal(d, db, ctx));
  const activeDeals = allDecorated.filter((d: any) => d.stage !== "closed_won" && d.stage !== "closed_lost");
  const wonDeals = allDecorated.filter((d: any) => d.stage === "closed_won");
  const lostDeals = allDecorated.filter((d: any) => d.stage === "closed_lost");
  const stalledDeals = allDecorated.filter((d: any) => d.is_stalled);
  const legalDeals = allDecorated.filter((d: any) => d.is_waiting_legal);
  const overdueInvoiceDeals = allDecorated.filter((d: any) => d.is_invoice_overdue);

  const totalPipelineValue = activeDeals.reduce((sum: number, d: any) => sum + Number(d.deal_value || 0), 0);
  const totalWonValue = wonDeals.reduce((sum: number, d: any) => sum + Number(d.deal_value || 0), 0);

  return {
    total_deals: allDecorated.length,
    active_deals_count: activeDeals.length,
    won_deals_count: wonDeals.length,
    lost_deals_count: lostDeals.length,
    stalled_deals_count: stalledDeals.length,
    waiting_legal_count: legalDeals.length,
    overdue_invoice_count: overdueInvoiceDeals.length,
    total_pipeline_value: totalPipelineValue,
    total_pipeline_value_formatted: formatRupiahNatural(totalPipelineValue),
    total_won_value_formatted: formatRupiahNatural(totalWonValue),
    deals: allDecorated.map((d: any) => ({
      id: d.id,
      company_name: d.company_name,
      client_pic_name: d.client_pic_name,
      client_pic_role: d.client_pic_role,
      sales_pic_id: d.sales_owner_id,
      sales_pic_name: d.sales_owner_name,
      product_interest: d.product_interest,
      deal_value: d.deal_value,
      deal_value_formatted: formatRupiahNatural(d.deal_value),
      stage: d.stage,
      stage_label: d.stage_label,
      days_in_stage: d.days_in_stage,
      stage_max_days: d.stage_max_days,
      next_action: d.next_action,
      next_action_date: d.next_action_date,
      linked_task_key: d.linked_task_key,
      linked_task_id: d.linked_task_id,
      health_status: d.health_status,
      health_label: d.health_label,
      is_stalled: d.is_stalled,
      is_waiting_legal: d.is_waiting_legal,
      is_invoice_overdue: d.is_invoice_overdue,
      nda_status: d.nda_status_label,
      nda_position: d.nda_position === "client" ? "Di Klien" : "Di Internal",
      pks_status: d.pks_status_label,
      pks_position: d.pks_position === "client" ? "Di Klien" : "Di Internal",
      invoice_status: d.invoice_status_label,
      invoice_number: d.invoice_number,
      invoice_due_date: d.invoice_due_date,
      board_task_statuses_summary: d.board_task_statuses_summary,
      linked_task_list: (d.linked_task_list || []).map((lt: any) => ({
        key: lt.key,
        board: lt.board_name,
        status: lt.status_label,
      })),
      bottleneck_label: d.bottleneck_label,
      bottleneck_note: d.bottleneck_note,
      last_note: d.last_note,
    })),
  };
}

export function answerSalesPipelineQuery(
  question: string,
  db: Record<string, any>,
  senderUser?: any
): { handled: boolean; text: string; report: any | null } {
  ensureSalesCollections(db);
  const scope = resolveAssistantAccessScope(senderUser);
  if (!scope.canQuerySalesPipeline) {
    return { handled: false, text: "", report: null };
  }

  const rawQ = String(question || "").trim();
  const norm = rawQ
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!norm) return { handled: false, text: "", report: null };

  const ctx = buildSalesLookupContext(db);
  const allDecorated = (db.sales_deals || [])
    .filter((d: any) => d && !isSalesDealTrashed(d))
    .map((d: any) => decorateSalesDeal(d, db, ctx));
  if (allDecorated.length === 0) return { handled: false, text: "", report: null };

  const stageProgressFor = (stage: string) =>
    stage === "closed_won"
      ? 100
      : stage === "po_invoice"
      ? 90
      : stage === "pks"
      ? 80
      : stage === "proposal_negotiation"
      ? 70
      : stage === "poc"
      ? 55
      : stage === "nda"
      ? 40
      : stage === "qualification"
      ? 30
      : stage === "initial_meeting"
      ? 20
      : 10;

  // 1. Check if the query mentions a specific client company or client PIC
  const STOP_TOKENS = new Set([
    "pt",
    "cv",
    "tbk",
    "indonesia",
    "bpk",
    "ibu",
    "pak",
    "bu",
    "dr",
    "klien",
    "client",
    "perusahaan",
    "company",
    "deal",
    "progres",
    "progress",
    "status",
    "stage",
    "tahap",
    "sampe",
    "sampai",
    "mana",
    "gimana",
    "bagaimana",
    "nda",
    "pks",
    "legal",
    "invoice",
    "tagihan",
    "sales",
    "pipeline",
    "pic",
  ]);

  let matchedDeal: any = null;
  let bestScore = 0;
  for (const d of allDecorated) {
    const compNorm = String(d.company_name || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const picNorm = String(d.client_pic_name || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const compTokens = compNorm.split(" ").filter((t) => t.length >= 4 && !STOP_TOKENS.has(t));
    const picTokens = picNorm.split(" ").filter((t) => t.length >= 4 && !STOP_TOKENS.has(t));

    let score = 0;
    for (const tok of compTokens) {
      if (new RegExp(`\\b${tok}\\b`, "i").test(norm)) score += 3;
    }
    for (const tok of picTokens) {
      if (new RegExp(`\\b${tok}\\b`, "i").test(norm)) score += 2;
    }
    if (score > bestScore) {
      bestScore = score;
      matchedDeal = d;
    }
  }

  if (matchedDeal && bestScore >= 2) {
    const d = matchedDeal;
    const pct = stageProgressFor(d.stage);
    const ndaPos = d.nda_position === "client" ? "Di Klien" : "Di Internal";
    const pksPos = d.pks_position === "client" ? "Di Klien" : "Di Internal";
    const legalSummary = `NDA: ${d.nda_status_label} (${d.nda_draft_version || "v1.0"} · ${ndaPos}) · PKS: ${d.pks_status_label}${
      d.pks_status !== "not_started" ? ` (${d.pks_draft_version || "v1.0"} · ${pksPos})` : ""
    }`;
    const invSummary =
      d.invoice_status && d.invoice_status !== "not_issued"
        ? `${d.invoice_status_label}${d.invoice_number ? ` (${d.invoice_number})` : ""}${
            d.invoice_due_date ? ` · Jatuh tempo ${formatShortDateNatural(d.invoice_due_date)}` : ""
          }`
        : "Belum terbit tagihan invoice";

    const text = [
      `📊 **Progres Klien: ${d.company_name}**`,
      `• **Proses Saat Ini:** **${d.stage_label}** — sudah **${d.days_in_stage} hari** di proses ini · batas SLA ${d.stage_max_days} hari · Status: **${d.health_label}**`,
      `• **PIC Sales & Nilai Deal:** **${d.sales_owner_name}** · **${formatRupiahNatural(d.deal_value)}** (_${d.product_interest}_)`,
      `• **PIC Klien:** ${d.client_pic_name}${d.client_pic_role ? ` · ${d.client_pic_role}` : ""}`,
      `• **Rencana Follow-Up:** **${d.next_action || "Belum diisi"}** · ${
        d.next_action_date ? formatShortDateNatural(d.next_action_date) : "Tanpa tanggal"
      }${d.linked_task_key ? ` · Card Tugas: **${d.linked_task_key}**` : ""}`,
      `• **Status Legal:** ${legalSummary}`,
      `• **Status Tagihan Invoice:** ${invSummary}`,
      d.bottleneck_type && d.bottleneck_type !== "none"
        ? `• **Hambatan:** **${d.bottleneck_label}**${d.bottleneck_note ? ` — ${d.bottleneck_note}` : ""}`
        : `• **Catatan Terakhir:** ${d.last_note || "-"}`,
    ].join("\n");

    const report = buildSummaryReportPayload({
      title: `Progres Klien · ${d.company_name}`,
      subtitle: `PIC Sales: ${d.sales_owner_name} · PIC Klien: ${d.client_pic_name}`,
      subjectUserId: d.sales_owner_id,
      subjectUserName: d.sales_owner_name,
      progressPercent: pct,
      progressLabel: d.stage_label,
      progressTone: d.is_stalled ? "danger" : d.stage === "closed_won" ? "good" : "brand",
      executiveSummary: `${d.company_name} saat ini berada di proses ${d.stage_label} selama ${d.days_in_stage} hari dengan batas normal ${d.stage_max_days} hari, nilai deal ${formatRupiahNatural(
        d.deal_value
      )} yang ditangani oleh PIC Sales ${d.sales_owner_name}. ${
        d.is_stalled
          ? `Perlu perhatian karena ${d.bottleneck_note || d.bottleneck_label || "melewati batas hari proses"}.`
          : "Progres deal berjalan sesuai rencana tindak lanjut."
      }`,
      analysisPoints: [
        {
          title: "Rencana Follow-Up & Card Tugas",
          text: `${d.next_action || "Belum ada Next Action"} — Jadwal: ${
            d.next_action_date ? formatShortDateNatural(d.next_action_date) : "-"
          }${d.linked_task_key ? ` · Terhubung ke ${d.linked_task_key}` : ""}`,
          tone: d.is_next_action_overdue ? "danger" : "good",
        },
        {
          title: "Status Dokumen Legal",
          text: `${legalSummary}${d.nda_note || d.pks_note ? ` — ${d.nda_note || d.pks_note}` : ""}`,
          tone: d.is_waiting_legal ? "warn" : "good",
        },
        {
          title: "Status Tagihan & Hambatan",
          text: `${invSummary}. ${d.bottleneck_note || d.last_note || ""}`,
          tone: d.is_invoice_overdue ? "danger" : "default",
        },
      ],
      stats: [
        {
          label: "Nilai Deal",
          value: formatRupiahNatural(d.deal_value),
          sublabel: d.stage_label,
          tone: "strong",
        },
        {
          label: "Durasi Proses",
          value: `${d.days_in_stage} Hari`,
          sublabel: `Batas SLA ${d.stage_max_days} hari`,
          tone: d.days_in_stage > d.stage_max_days ? "danger" : "good",
        },
        {
          label: "Status Legal",
          value: d.pks_status !== "not_started" ? `PKS ${pksPos}` : `NDA ${ndaPos}`,
          sublabel: d.pks_status !== "not_started" ? d.pks_status_label : d.nda_status_label,
          tone: d.is_waiting_legal ? "warn" : "good",
        },
        {
          label: "Card Tugas",
          value: d.linked_task_key || "Aktif",
          sublabel: d.next_action_date ? formatShortDateNatural(d.next_action_date) : "Follow-up",
          tone: d.is_next_action_overdue ? "danger" : "strong",
        },
      ],
      metrics: [
        { label: `PIC: ${d.sales_owner_name}`, tone: "strong" },
        { label: d.health_label, tone: d.is_stalled ? "danger" : "good" },
      ],
      rows: [
        {
          id: `deal_row_${d.id}`,
          section: "Detail Proses & Follow-Up Klien",
          code: d.linked_task_key || undefined,
          title: `${d.company_name} — ${d.stage_label}`,
          subtitle: `Next Action: ${d.next_action || "-"} (${
            d.next_action_date ? formatShortDateNatural(d.next_action_date) : "-"
          })`,
          status_label: d.health_label,
          status_tone: d.is_stalled ? "danger" : "good",
          right_value: formatRupiahNatural(d.deal_value),
          user_ids: [d.sales_owner_id].filter(Boolean),
          progress: pct,
          href: `/sales?deal=${d.id}`,
        },
        ...(d.linked_task_id
          ? [
              {
                id: `task_row_${d.linked_task_id}`,
                section: "Card Tugas Terhubung di Board Sales Pipeline",
                code: d.linked_task_key || "TSK",
                title: `[${d.company_name}] ${d.next_action || "Follow-up Deal"}`,
                subtitle: `Board Sales Pipeline & Follow-Up · PIC: ${d.sales_owner_name}`,
                status_label: d.is_next_action_overdue ? "Perlu Dikejar" : "Terjadwal",
                status_tone: (d.is_next_action_overdue ? "danger" : "good") as "danger" | "good",
                href: `/tasks?task=${encodeURIComponent(d.linked_task_id)}`,
              },
            ]
          : []),
      ],
      ctaLabel: "Buka di Sales Pipeline",
      ctaHref: `/sales?deal=${d.id}`,
    });

    return { handled: true, text, report };
  }

  // 2. Check if the query asks about a specific PIC Sales or Sales/Client/Deal/Pipeline/Legal/Invoice
  const hasSalesIntentKw =
    /\b(sales|pipeline|deal|klien|client|prospek|lead|nda|pks|kontrak legal|invoice klien|tagihan klien|upsell|renewal|closed won|closed lost|follow up klien|progres client|progres klien|progress client|progress klien)\b/i.test(
      norm
    );
  const asksWhatPersonIsDoing =
    /\b(pic|ngerjain apa|pegang apa|pegang siapa|pegang klien|pegang client|pegang deal|handle siapa|handle klien|progres|progress|kerjaan|tugas)\b/i.test(
      norm
    );

  // Check if any user who owns deals in sales_deals is mentioned (only Super Admin or same-division Sales member)
  const dealOwnerIds = Array.from(new Set(allDecorated.map((d: any) => d.sales_owner_id).filter(Boolean)));
  let mentionedSalesPic: any = null;
  if (scope.isSuperAdmin || scope.salesAccessMode === "sales") {
    for (const uid of dealOwnerIds) {
      const u = (db.users || []).find((x: any) => x && x.user_id === uid);
      if (!u?.name) continue;
      if (!scope.isSuperAdmin && u.user_id !== scope.userId && !isSameDivision(u.department || u.division, scope.divisionName)) {
        continue;
      }
      const uNorm = String(u.name).toLowerCase().replace(/[^a-z0-9\s]/g, " ").trim();
      const tokens = uNorm.split(/\s+/).filter((t) => t.length >= 3);
      if (tokens.some((tok) => new RegExp(`\\b${tok}\\b`, "i").test(norm))) {
        mentionedSalesPic = u;
        break;
      }
    }
  }

  // If a Sales PIC is mentioned AND user asks about their clients/deals OR asks "si PIC A lagi ngerjain apa aja"
  if (mentionedSalesPic && (hasSalesIntentKw || asksWhatPersonIsDoing)) {
    const picDeals = allDecorated.filter((d: any) => d.sales_owner_id === mentionedSalesPic.user_id);
    const activePicDeals = picDeals.filter((d: any) => d.stage !== "closed_won" && d.stage !== "closed_lost");
    const wonPicDeals = picDeals.filter((d: any) => d.stage === "closed_won");
    const stalledPicDeals = picDeals.filter((d: any) => d.is_stalled);
    const picPipelineVal = activePicDeals.reduce((sum: number, d: any) => sum + Number(d.deal_value || 0), 0);
    const picWonVal = wonPicDeals.reduce((sum: number, d: any) => sum + Number(d.deal_value || 0), 0);

    // Also include active tasks from db.tasks assigned to this PIC
    const picTasks = (db.tasks || []).filter(
      (t: any) =>
        t &&
        !t.archived &&
        t.status !== "done" &&
        (Array.isArray(t.assignee_ids) ? t.assignee_ids.includes(mentionedSalesPic.user_id) : t.assignee_id === mentionedSalesPic.user_id)
    );

    const dealLines = picDeals.map((d: any) => {
      const taskBadge = d.linked_task_key ? ` [${d.linked_task_key}]` : "";
      const alertBadge = d.is_stalled ? ` ⚠️ _${d.health_label}_` : " ✅ _Lancar_";
      return `• **${d.company_name}** (${d.stage_label} · ${formatRupiahNatural(d.deal_value)})${alertBadge}\n  ↳ Next Action: **${
        d.next_action || "-"
      }** (${d.next_action_date ? formatShortDateNatural(d.next_action_date) : "-"})${taskBadge}`;
    });

    const text = [
      `👤 **Progres Klien & Pekerjaan PIC: ${mentionedSalesPic.name}** (${mentionedSalesPic.job_title || mentionedSalesPic.department || "Sales"})`,
      `• **Klien Dipegang:** **${picDeals.length} klien** (${activePicDeals.length} deal aktif senilai **${formatRupiahNatural(
        picPipelineVal
      )}** · ${wonPicDeals.length} Existing Client senilai **${formatRupiahNatural(picWonVal)}**)`,
      `• **Status Deal:** **${stalledPicDeals.length} deal perlu perhatian/tertahan** · **${picTasks.length} Card Tugas aktif** di Task Management`,
      ``,
      `💼 **Rincian Progres Klien yang Dipegang ${mentionedSalesPic.name}:**`,
      ...dealLines,
    ].join("\n");

    const healthyCount = Math.max(0, picDeals.length - stalledPicDeals.length);
    const healthPct = picDeals.length > 0 ? Math.round((healthyCount / picDeals.length) * 100) : 100;

    const report = buildSummaryReportPayload({
      title: `Progres Klien & Tugas · PIC ${mentionedSalesPic.name}`,
      subtitle: `${activePicDeals.length} deal aktif (${formatRupiahNatural(picPipelineVal)}) · ${picTasks.length} card tugas aktif`,
      subjectUserId: mentionedSalesPic.user_id,
      subjectUserName: mentionedSalesPic.name,
      progressPercent: healthPct,
      progressLabel: "Kelancaran Pipeline PIC",
      progressTone: stalledPicDeals.length > 0 ? "warn" : "good",
      executiveSummary: `PIC ${mentionedSalesPic.name} saat ini menangani ${activePicDeals.length} deal aktif senilai ${formatRupiahNatural(
        picPipelineVal
      )} dan ${wonPicDeals.length} Existing Client senilai ${formatRupiahNatural(picWonVal)}. ${
        stalledPicDeals.length > 0
          ? `Terdapat ${stalledPicDeals.length} deal yang memerlukan tindak lanjut segera: ${stalledPicDeals
              .map((d: any) => `${d.company_name} (${d.stage_label})`)
              .join(", ")}.`
          : "Seluruh deal yang dipegang berjalan sesuai jadwal follow-up."
      }`,
      analysisPoints: picDeals.slice(0, 4).map((d: any) => ({
        title: `${d.company_name} (${d.stage_label})`,
        text: `${formatRupiahNatural(d.deal_value)} · Next Action: ${d.next_action || "-"} (${
          d.next_action_date ? formatShortDateNatural(d.next_action_date) : "-"
        })${d.linked_task_key ? ` [${d.linked_task_key}]` : ""}`,
        tone: d.is_stalled ? ("danger" as const) : d.stage === "closed_won" ? ("good" as const) : ("default" as const),
      })),
      stats: [
        {
          label: "Pipeline Aktif",
          value: formatRupiahNatural(picPipelineVal),
          sublabel: `${activePicDeals.length} klien aktif`,
          tone: "strong",
          filterKey: "all",
        },
        {
          label: "Perlu Perhatian",
          value: `${stalledPicDeals.length} Deal`,
          sublabel: stalledPicDeals.length > 0 ? "Lewat SLA / Follow-up" : "Semua lancar",
          tone: stalledPicDeals.length > 0 ? "danger" : "good",
          filterKey: "stalled",
        },
        {
          label: "Existing Client",
          value: `${wonPicDeals.length} Klien`,
          sublabel: formatRupiahNatural(picWonVal),
          tone: "good",
          filterKey: "invoice",
        },
        {
          label: "Card Tugas",
          value: `${picTasks.length} Tugas`,
          sublabel: "Terhubung ke Board",
          tone: "strong",
        },
      ],
      metrics: [
        { label: `PIC: ${mentionedSalesPic.name}`, tone: "strong" },
        { label: `${picDeals.length} Total Klien`, tone: "good" },
      ],
      rows: picDeals.map((d: any) => ({
        id: `pic_deal_${d.id}`,
        section: d.is_stalled ? "Klien Perlu Perhatian Segera" : "Daftar Klien & Progres Proses",
        filter_key: d.is_stalled ? "stalled" : d.stage === "closed_won" ? "invoice" : "all",
        code: d.linked_task_key || undefined,
        title: `${d.company_name} · ${d.stage_label}`,
        subtitle: `${d.days_in_stage}h di proses ini · Next: ${d.next_action || "-"} · ${
          d.next_action_date ? formatShortDateNatural(d.next_action_date) : "-"
        }`,
        status_label: d.health_label,
        status_tone: d.is_stalled ? "danger" : d.stage === "closed_won" ? "good" : "default",
        right_value: formatRupiahNatural(d.deal_value),
        user_ids: [d.sales_owner_id].filter(Boolean),
        progress: stageProgressFor(d.stage),
        href: buildDealSalesLink(d),
      })),
      ctaLabel: "Buka Sales Pipeline",
      ctaHref: "/sales",
    });

    return { handled: true, text, report };
  }

  // 3. General Sales Pipeline / Client progress / Legal NDA-PKS / Invoice / Bottleneck queries
  if (hasSalesIntentKw) {
    const wantsLegalOnly = /\b(nda|pks|legal|kontrak|draft)\b/i.test(norm) && !/\b(invoice|tagihan)\b/i.test(norm);
    const wantsInvoiceOnly = /\b(invoice|tagihan|po|bayar|menunggak)\b/i.test(norm) && !/\b(nda|pks|legal)\b/i.test(norm);
    const includeSections = wantsLegalOnly
      ? ["legal", "stalled"]
      : wantsInvoiceOnly
      ? ["invoice", "cycle"]
      : ["stalled", "legal", "invoice", "cycle"];

    const execData = buildExecutiveSalesReportData(db, {
      includeSections,
      senderName: senderUser?.name || "Asli Assistant",
    });

    // Ensure all active deals are visible in rows if user asks "progres client sampe mana"
    const existingIds = new Set(execData.assistantReport.rows.map((r: any) => String(r.id)));
    for (const d of allDecorated) {
      const candidateIds = [`rep_stall_${d.id}`, `rep_leg_${d.id}`, `rep_inv_${d.id}`, `rep_won_${d.id}`];
      if (!candidateIds.some((cid) => existingIds.has(cid))) {
        execData.assistantReport.rows.push({
          id: `rep_all_${d.id}`,
          section: "Deal Berjalan Lancar Sesuai Proses",
          filter_key: "all",
          code: d.linked_task_key || undefined,
          title: `${d.company_name} · ${d.stage_label}`,
          subtitle: `PIC: ${d.sales_owner_name} · ${d.days_in_stage}h di proses ini · Next: ${d.next_action || "-"} · ${
            d.next_action_date ? formatShortDateNatural(d.next_action_date) : "-"
          }`,
          status_label: d.health_label,
          status_tone: "good",
          right_value: formatRupiahNatural(d.deal_value),
          user_ids: [d.sales_owner_id].filter(Boolean),
          progress: stageProgressFor(d.stage),
          href: buildDealSalesLink(d),
        });
      }
    }

    const dealBullets = allDecorated.slice(0, 8).map((d: any) => {
      const flag = d.is_stalled ? "⚠️" : d.stage === "closed_won" ? "✅" : "🔹";
      return `${flag} **${d.company_name}** — **${d.stage_label}** (${d.days_in_stage} hari · PIC: **${
        d.sales_owner_name
      }** · ${formatRupiahNatural(d.deal_value)})\n   ↳ Follow-up: ${d.next_action || "-"} (${
        d.next_action_date ? formatShortDateNatural(d.next_action_date) : "-"
      })${d.linked_task_key ? ` [${d.linked_task_key}]` : ""}`;
    });

    const text = [
      `📈 **Ringkasan Progres Klien & Sales Pipeline**`,
      execData.executiveSummary,
      ``,
      `📋 **Status Progres per Klien:**`,
      ...dealBullets,
    ].join("\n");

    return {
      handled: true,
      text,
      report: execData.assistantReport,
    };
  }

  return { handled: false, text: "", report: null };
}

export function dispatchExecutiveSalesReport(
  deps: SalesPipelineDeps,
  opts: {
    recipientIds: string[];
    includeSections?: any;
    customNote?: string;
    senderName?: string;
    isScheduled?: boolean;
    pipelineId?: string;
  }
) {
  const { db, broadcast, createNotification } = deps;
  const users = Array.isArray(db.users) ? db.users : [];
  const effectivePipelineId = opts.pipelineId ? String(opts.pipelineId).trim() : "default";
  const { title, summaryText, executiveSummary, assistantReport } = buildExecutiveSalesReportData(db, opts);
  const uniqueRecipients = Array.from(new Set((opts.recipientIds || []).filter(Boolean)));
  const nowIso = new Date().toISOString();

  if (!Array.isArray(db.conversations)) db.conversations = [];
  if (!Array.isArray(db.messages)) db.messages = [];

  for (const uid of uniqueRecipients) {
    const recUser = users.find((u: any) => u && u.user_id === uid);
    if (!canAccessSalesPipelineServer(recUser) || !canUserAccessPipeline(db, recUser, effectivePipelineId)) continue;
    const recFirstName = String(recUser?.name || "").trim().split(/\s+/)[0];
    const greetingPrefix = recFirstName ? `Halo ${recFirstName} 👋,` : "Halo Tim Manajemen 👋,";
    const personalizedSummaryText = [
      `${greetingPrefix} berikut laporan eksekutif & analisis statistik Sales Pipeline dari ${
        opts.senderName || "Tim Sales"
      }:`,
      `• Ringkasan Eksekutif: ${executiveSummary}`,
      opts.customNote ? `• Catatan Pengantar: "${opts.customNote}"` : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    createNotification({
      user_id: uid,
      title,
      body: personalizedSummaryText,
      type: "sales_executive_report",
      category: "sales",
      link: buildPipelineSalesLink(effectivePipelineId),
    });

    let conv = db.conversations.find(
      (c: any) =>
        c &&
        c.type === "dm" &&
        Array.isArray(c.member_ids) &&
        c.member_ids.includes(CIRCLE_BOT_ID) &&
        c.member_ids.includes(uid)
    );
    if (!conv) {
      conv = {
        id: `conv_circle_${uid}`,
        type: "dm",
        name: db.workspace?.assistant_name || "Asli",
        admin_ids: [],
        members: [CIRCLE_BOT_ID, uid],
        member_ids: [CIRCLE_BOT_ID, uid],
        unread: 0,
        last_message_preview: personalizedSummaryText,
        last_message_at: nowIso,
      };
      db.conversations.unshift(conv);
    }

    const msg = {
      id: `msg_sales_rep_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      conversation_id: conv.id,
      sender_id: CIRCLE_BOT_ID,
      user_id: CIRCLE_BOT_ID,
      text: personalizedSummaryText,
      type: "text",
      assistant_report: assistantReport,
      created_at: nowIso,
    };
    db.messages.push(msg);
    conv.last_message_preview = personalizedSummaryText;
    conv.last_message_at = nowIso;
    broadcast({
      type: "message:new",
      data: {
        ...msg,
        member_ids: [CIRCLE_BOT_ID, uid],
        conversation_type: "dm",
      },
    });
  }
  broadcast({ type: "conversations:changed" });

  return {
    sent_count: uniqueRecipients.length,
    recipient_ids: uniqueRecipients,
    summary_text: summaryText,
    report: assistantReport,
  };
}

function applyDealTrackerFieldsFromBody(
  deal: any,
  body: any,
  today: string,
  defaultUserId: string,
  options: {
    skipNdaNotStarted?: boolean;
    skipPksNotStarted?: boolean;
    skipInvoiceNotSent?: boolean;
    actorUser?: any;
  } = {}
) {
  if (!deal.legal_tracker || typeof deal.legal_tracker !== "object") deal.legal_tracker = {};
  if (!deal.legal_tracker.nda || typeof deal.legal_tracker.nda !== "object") deal.legal_tracker.nda = {};
  if (!deal.legal_tracker.pks || typeof deal.legal_tracker.pks !== "object") deal.legal_tracker.pks = {};
  if (!deal.invoice_tracker || typeof deal.invoice_tracker !== "object") deal.invoice_tracker = {};
  if (!deal.client_lifecycle || typeof deal.client_lifecycle !== "object") deal.client_lifecycle = {};
  if (!deal.reminder_config || typeof deal.reminder_config !== "object") {
    deal.reminder_config = {
      enabled: true,
      remind_before_days: 0,
      repeat_every_days: 0,
      custom_reminder_date: deal.next_action_date || today,
      channels: { in_app: true, assistant_dm: true },
    };
  }

  // Flat or nested reminder fields
  if (body.remind_before_days !== undefined) {
    deal.reminder_config.remind_before_days = Number(body.remind_before_days || 0);
  }
  if (body.repeat_every_days !== undefined) {
    deal.reminder_config.repeat_every_days = Number(body.repeat_every_days || 0);
  }
  if (body.next_action_date && ISO_DATE_RE.test(String(body.next_action_date).slice(0, 10))) {
    deal.reminder_config.custom_reminder_date = String(body.next_action_date).slice(0, 10);
  }

  // Flat or nested Legal NDA fields
  const ndaIn = body.legal_tracker?.nda || {};
  const nextNdaStatus = body.nda_status ?? ndaIn.status;
  if (nextNdaStatus !== undefined && !(options.skipNdaNotStarted && String(nextNdaStatus) === "not_started")) {
    const prev = deal.legal_tracker.nda?.status;
    deal.legal_tracker.nda.status = String(nextNdaStatus);
    if (nextNdaStatus !== "not_started" && (!deal.legal_tracker.nda.started_at || prev === "not_started")) {
      deal.legal_tracker.nda.started_at = today;
    }
    deal.legal_tracker.nda.updated_at = today;
  }
  if (body.nda_draft_version !== undefined || ndaIn.draft_version !== undefined) {
    deal.legal_tracker.nda.draft_version = String(body.nda_draft_version ?? ndaIn.draft_version ?? "v1.0").trim();
  }
  if (body.nda_position !== undefined || ndaIn.last_position !== undefined) {
    const pos = body.nda_position ?? ndaIn.last_position;
    deal.legal_tracker.nda.last_position = pos === "client" ? "client" : "us";
  }
  if (body.nda_note !== undefined || ndaIn.notes !== undefined) {
    deal.legal_tracker.nda.notes = String(body.nda_note ?? ndaIn.notes ?? "").trim();
  }
  if (body.legal_pic_id !== undefined || ndaIn.pic_user_id !== undefined) {
    deal.legal_tracker.nda.pic_user_id = String(body.legal_pic_id ?? ndaIn.pic_user_id ?? "").trim();
  }
  if (body.legal_followup_date !== undefined || ndaIn.custom_followup_date !== undefined) {
    const lf = String(body.legal_followup_date ?? ndaIn.custom_followup_date ?? "").slice(0, 10);
    deal.legal_tracker.nda.custom_followup_date = ISO_DATE_RE.test(lf) ? lf : null;
  }

  // Flat or nested Legal PKS fields
  const pksIn = body.legal_tracker?.pks || {};
  const nextPksStatus = body.pks_status ?? pksIn.status;
  if (nextPksStatus !== undefined && !(options.skipPksNotStarted && String(nextPksStatus) === "not_started")) {
    const prev = deal.legal_tracker.pks?.status;
    deal.legal_tracker.pks.status = String(nextPksStatus);
    if (nextPksStatus !== "not_started" && (!deal.legal_tracker.pks.started_at || prev === "not_started")) {
      deal.legal_tracker.pks.started_at = today;
    }
    deal.legal_tracker.pks.updated_at = today;
  }
  if (body.pks_draft_version !== undefined || pksIn.draft_version !== undefined) {
    deal.legal_tracker.pks.draft_version = String(body.pks_draft_version ?? pksIn.draft_version ?? "v1.0").trim();
  }
  if (body.pks_position !== undefined || pksIn.last_position !== undefined) {
    const pos = body.pks_position ?? pksIn.last_position;
    deal.legal_tracker.pks.last_position = pos === "client" ? "client" : "us";
  }
  if (body.pks_note !== undefined || pksIn.notes !== undefined) {
    deal.legal_tracker.pks.notes = String(body.pks_note ?? pksIn.notes ?? "").trim();
  }
  if (body.legal_pic_id !== undefined || pksIn.pic_user_id !== undefined) {
    deal.legal_tracker.pks.pic_user_id = String(body.legal_pic_id ?? pksIn.pic_user_id ?? "").trim();
  }
  if (body.legal_followup_date !== undefined || pksIn.custom_followup_date !== undefined) {
    const lf = String(body.legal_followup_date ?? pksIn.custom_followup_date ?? "").slice(0, 10);
    deal.legal_tracker.pks.custom_followup_date = ISO_DATE_RE.test(lf) ? lf : null;
  }

  // Flat or nested Invoice fields
  const invIn = body.invoice_tracker || {};
  if (body.invoice_number !== undefined || invIn.invoice_number !== undefined) {
    deal.invoice_tracker.invoice_number = String(body.invoice_number ?? invIn.invoice_number ?? "").trim();
  }
  if (body.invoice_amount !== undefined || invIn.amount !== undefined) {
    deal.invoice_tracker.amount = Math.max(
      0,
      Math.round(Number(body.invoice_amount ?? invIn.amount ?? deal.deal_value ?? 0))
    );
  }
  if (body.invoice_status !== undefined || invIn.status !== undefined) {
    const nextInvSt = String(body.invoice_status ?? invIn.status ?? "not_sent");
    if (!(options.skipInvoiceNotSent && nextInvSt === "not_sent")) {
      deal.invoice_tracker.status = nextInvSt;
      if (deal.invoice_tracker.status === "paid" && !deal.invoice_tracker.paid_date) {
        deal.invoice_tracker.paid_date = today;
      }
    }
  }
  for (const [flatK, nestedK] of [
    ["invoice_sent_date", "sent_date"],
    ["invoice_due_date", "due_date"],
    ["invoice_paid_date", "paid_date"],
  ] as const) {
    if (body[flatK] !== undefined || invIn[nestedK] !== undefined) {
      const v = String(body[flatK] ?? invIn[nestedK] ?? "").slice(0, 10);
      if (!(options.skipInvoiceNotSent && !v && deal.invoice_tracker[nestedK])) {
        deal.invoice_tracker[nestedK] = ISO_DATE_RE.test(v) ? v : null;
      }
    }
  }
  if (body.finance_pic_id !== undefined || invIn.pic_finance_id !== undefined) {
    deal.invoice_tracker.pic_finance_id = String(body.finance_pic_id ?? invIn.pic_finance_id ?? "").trim();
  }
  if (body.invoice_note !== undefined || invIn.notes !== undefined) {
    deal.invoice_tracker.notes = String(body.invoice_note ?? invIn.notes ?? "").trim();
  }

  // Flat or nested Client Lifecycle fields
  const lcIn = body.client_lifecycle || {};
  for (const [flatK, nestedK] of [
    ["contract_start_date", "contract_start"],
    ["contract_end_date", "contract_end"],
    ["checkin_30d_date", "next_checkin_date"],
    ["upsell_60d_date", "next_upsell_date"],
  ] as const) {
    if (body[flatK] !== undefined || lcIn[nestedK] !== undefined) {
      const v = String(body[flatK] ?? lcIn[nestedK] ?? "").slice(0, 10);
      deal.client_lifecycle[nestedK] = ISO_DATE_RE.test(v) ? v : null;
    }
  }
  if (body.upsell_potential_note !== undefined || lcIn.notes !== undefined) {
    deal.client_lifecycle.notes = String(body.upsell_potential_note ?? lcIn.notes ?? "").trim();
  }

  // Merge incoming bottleneck_history items if submitted from client
  if (Array.isArray(body.bottleneck_history)) {
    const nowIso = new Date().toISOString();
    const actorId = String(options.actorUser?.user_id || defaultUserId || "");
    const actorName = String(options.actorUser?.name || "");
    const prevById = new Map(
      normalizeBottleneckHistoryList(deal).map((it: any) => [it.id, it])
    );
    deal.bottleneck_history = body.bottleneck_history
      .filter((it: any) => it && typeof it === "object")
      .map((it: any) => {
        const id = String(it.id || `bn_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`);
        const prev = prevById.get(id);
        const st = String(it.stage || deal.stage || "lead");
        const bt = String(it.bottleneck_type || "none");
        const solved = Boolean(it.solved);
        return {
          id,
          stage: st,
          stage_label: String(it.stage_label || STAGE_LABEL_BY_ID[st] || st),
          bottleneck_type: bt,
          bottleneck_label: String(it.bottleneck_label || BOTTLENECK_LABEL_MAP[bt] || bt),
          note: String(it.note || "").trim(),
          solved,
          created_at: prev?.created_at || it.created_at || nowIso,
          created_by: prev?.created_by || it.created_by || actorId,
          created_by_name: prev?.created_by_name || it.created_by_name || actorName,
          solved_at: solved ? prev?.solved_at || it.solved_at || nowIso : null,
          solved_by: solved ? prev?.solved_by || it.solved_by || actorId : null,
          solved_by_name: solved ? prev?.solved_by_name || it.solved_by_name || actorName : null,
        };
      });
  }
}

export function decorateTrashedSalesDeal(
  deal: any,
  db: Record<string, any>,
  reqUser?: any,
  roleInfo?: any
) {
  const base = decorateSalesDeal(deal, db);
  const livePackaged = collectDealPackagedTasks(db, deal);
  const livePreviews = buildPackagedTaskPreviews(db, deal, livePackaged);
  const storedPreviews = Array.isArray(deal?.trashed_task_previews) ? deal.trashed_task_previews : [];
  const mergedMap = new Map<string, any>();
  for (const p of storedPreviews) {
    if (p && p.id) mergedMap.set(String(p.id), p);
  }
  for (const p of livePreviews) {
    if (p && p.id) mergedMap.set(String(p.id), p);
  }
  const packagedTasks = Array.from(mergedMap.values());
  const canModify = reqUser ? canModifyDealLifecycle(deal, reqUser, roleInfo) : false;

  return {
    ...base,
    trashed: true,
    trashed_at: deal.trashed_at || deal.updated_at || new Date().toISOString(),
    trashed_by: deal.trashed_by || null,
    trashed_by_name: deal.trashed_by_name || "Tim Sales",
    packaged_tasks: packagedTasks,
    packaged_tasks_count: packagedTasks.length,
    can_restore: canModify,
    can_permanent_delete: canModify,
  };
}

export function buildSalesOverviewForUser(
  db: Record<string, any>,
  reqUser: any,
  sanitizeUser: (u: any) => any,
  requestedPipelineId?: string
) {
  ensureSalesCollections(db);
  const roomSlug = String(db?.workspace?.slug || "default").trim().toLowerCase();
  const memoKey = [
    roomSlug,
    String(reqUser?.user_id || "anon"),
    String(reqUser?.role || ""),
    String(reqUser?.department || "").trim().toLowerCase(),
    reqUser?.can_access_sales ? "1" : "0",
    String(reqUser?.sales_team_role || ""),
    String(requestedPipelineId || ""),
  ].join("::");
  const rawDeals = Array.isArray(db.sales_deals) ? db.sales_deals : [];
  const rawTasks = Array.isArray(db.tasks) ? db.tasks : [];
  const rawUsers = Array.isArray(db.users) ? db.users : [];
  const rawBoards = Array.isArray(db.boards) ? db.boards : [];
  const rawBookings = Array.isArray(db.bookings) ? db.bookings.filter((b: any) => b && !b.deleted) : [];
  const sig = `${Number(db.revision || 0)}:${salesMemoEpoch}:${rawDeals.length}:${rawBookings.length}:${rawTasks.length}:${rawUsers.length}:${rawBoards.length}:${todayIso()}`;
  let dbCache = salesOverviewMemo.get(db);
  if (!dbCache) {
    dbCache = new Map();
    salesOverviewMemo.set(db, dbCache);
  }
  if (dbCache.size > 160) {
    dbCache.clear();
  }
  const hit = dbCache.get(memoKey);
  if (hit && hit.sig === sig) {
    return hit.payload;
  }

  const ctx = buildSalesLookupContext(db);
  const roleInfo = classifyUserSalesRole(reqUser, db);
  const allPipelines = ensureSalesPipelines(db);
  const accessiblePipelines = getAccessibleSalesPipelines(db, reqUser);
  const { pipeline: activePipeline } = resolveAuthorizedPipelineId(db, reqUser, requestedPipelineId);

  const activeCountByPipeline = new Map<string, number>();
  const totalCountByPipeline = new Map<string, number>();
  for (const d of rawDeals) {
    if (!d || isSalesDealTrashed(d)) continue;
    const pid = getDealPipelineId(d);
    totalCountByPipeline.set(pid, (totalCountByPipeline.get(pid) || 0) + 1);
    if (d.stage !== "closed_won" && d.stage !== "closed_lost") {
      activeCountByPipeline.set(pid, (activeCountByPipeline.get(pid) || 0) + 1);
    }
  }
  const enrichPipelineMeta = (p: SalesPipelineConfig) => {
    if (p.pipeline_mode === "b2c") {
      const scoped = p.booking_outlet_id
        ? rawBookings.filter((b: any) => String(b.outlet_id || "") === p.booking_outlet_id)
        : rawBookings;
      const activeB2c = scoped.filter(
        (b: any) => b.stage !== "cancelled" && b.stage !== "completed"
      ).length;
      return {
        ...p,
        deals_count: scoped.length,
        active_deals_count: activeB2c,
      };
    }
    return {
      ...p,
      deals_count: totalCountByPipeline.get(p.id) || 0,
      active_deals_count: activeCountByPipeline.get(p.id) || 0,
    };
  };

  const allDecorated = rawDeals
    .filter((d: any) => d && !isSalesDealTrashed(d) && getDealPipelineId(d) === activePipeline.id)
    .map((d: any) => decorateSalesDeal(d, db, ctx));
  const allDecoratedById = new Map<string, any>();
  for (const d of allDecorated) {
    if (d?.id) allDecoratedById.set(String(d.id), d);
  }

  const visibleDeals = allDecorated
    .filter((d: any) => canViewDealInSales(d, reqUser, roleInfo, db))
    .sort((a: any, b: any) =>
      String(b.updated_at || b.created_at || "").localeCompare(
        String(a.updated_at || a.created_at || "")
      )
    );

  const trashCount = rawDeals.filter(
    (d: any) =>
      isSalesDealTrashed(d) &&
      getDealPipelineId(d) === activePipeline.id &&
      canViewDealInSales(d, reqUser, roleInfo, db)
  ).length;

  const dealPipelineById = new Map<string, string>();
  for (const d of rawDeals) {
    if (d?.id) dealPipelineById.set(String(d.id), getDealPipelineId(d));
  }

  let allAlerts: any[] = [];
  try {
    const evalRes = evaluateSalesPipelineReminders(
      {
        db,
        getReqUser: () => reqUser,
        sanitizeUser,
        saveDbToFile: () => {},
        broadcast: () => {},
        createNotification: () => null,
        normalizeEmployeeOrgLevel: (lvl: any) => (lvl ? String(lvl) : null),
      },
      {
        collectAlertsOnly: true,
        pipelineId: activePipeline.id,
        ctx,
        preDecoratedById: allDecoratedById,
      }
    );
    allAlerts = Array.isArray(evalRes?.alerts) ? evalRes.alerts : [];
  } catch {
    allAlerts = [];
  }

  const visibleDealIds = new Set(visibleDeals.map((d: any) => d.id));
  const visibleAlerts = allAlerts.filter((a: any) => {
    if (a?.deal_id) {
      const aPipe = dealPipelineById.get(String(a.deal_id)) || "default";
      if (aPipe !== activePipeline.id) return false;
      if (!roleInfo.canViewAllDeals && !visibleDealIds.has(a.deal_id)) return false;
    }
    return true;
  });

  const activeDeals = visibleDeals.filter(
    (d: any) => d.stage !== "closed_won" && d.stage !== "closed_lost"
  );
  const wonDeals = visibleDeals.filter((d: any) => d.stage === "closed_won");
  const lostDeals = visibleDeals.filter((d: any) => d.stage === "closed_lost");
  const totalPipelineValue = activeDeals.reduce(
    (sum: number, d: any) => sum + Number(d.deal_value || 0),
    0
  );
  const totalWonValue = wonDeals.reduce(
    (sum: number, d: any) => sum + Number(d.deal_value || 0),
    0
  );
  const activeWithNextAction = activeDeals.filter((d: any) => d.has_next_action).length;
  const nextActionCoveragePct =
    activeDeals.length > 0 ? Math.round((activeWithNextAction / activeDeals.length) * 100) : 100;
  const avgDaysInStage =
    activeDeals.length > 0
      ? Math.round(
          activeDeals.reduce((sum: number, d: any) => sum + Number(d.days_in_stage || 0), 0) /
            activeDeals.length
        )
      : 0;
  const stalledDealsCount = activeDeals.filter((d: any) => d.is_stalled).length;
  const waitingLegalCount = activeDeals.filter((d: any) => d.is_waiting_legal).length;
  const overdueInvoices = visibleDeals.filter((d: any) => d.is_invoice_overdue);
  const overdueInvoicesGt14Count = overdueInvoices.filter(
    (d: any) => Number(d.invoice_days_overdue || 0) > 14
  ).length;
  const todayActionsCount = activeDeals.filter(
    (d: any) => d.is_next_action_today || d.is_next_action_overdue
  ).length;
  const scheduledUpsellRenewalCount = wonDeals.filter(
    (d: any) =>
      (d.checkin_days_from_today !== null && d.checkin_days_from_today <= 30) ||
      (d.upsell_days_from_today !== null && d.upsell_days_from_today <= 30) ||
      (d.contract_days_left !== null && d.contract_days_left <= 90)
  ).length;

  const metrics = {
    active_deals_count: activeDeals.length,
    won_deals_count: wonDeals.length,
    lost_deals_count: lostDeals.length,
    total_pipeline_value: totalPipelineValue,
    total_won_value: totalWonValue,
    next_action_coverage_pct: nextActionCoveragePct,
    next_action_target_pct: 95,
    avg_days_in_stage: avgDaysInStage,
    stalled_deals_count: stalledDealsCount,
    waiting_legal_count: waitingLegalCount,
    overdue_invoices_count: overdueInvoices.length,
    overdue_invoices_gt14_count: overdueInvoicesGt14Count,
    today_actions_count: todayActionsCount,
    scheduled_upsell_renewal_count: scheduledUpsellRenewalCount,
  };

  const humanUsers = rawUsers
    .filter(
      (u: any) => u && !u.is_bot && u.role !== "assistant" && u.status !== "deleted"
    )
    .map((u: any) => ({
      ...sanitizeUser(u),
      sales_bucket: resolveSalesTeamBucket(u),
      sales_persona: classifyUserSalesRole(u, db).persona,
    }));

  const activeSettings = ctx.settingsByPipeline.get(activePipeline.id) || getSalesSettingsForPipeline(db, activePipeline.id);
  const reportPreview = buildExecutiveSalesReportData(db, {
    includeSections: activeSettings?.auto_report_schedule?.include_sections,
    customNote: activeSettings?.auto_report_schedule?.custom_note || "",
    pipelineId: activePipeline.id,
    ctx,
    preDecoratedDeals: allDecorated,
  });

  const accessibleEnriched = accessiblePipelines.map(enrichPipelineMeta);
  const allEnriched = allPipelines.map(enrichPipelineMeta);
  const activeEnriched = enrichPipelineMeta(activePipeline);

  const payload = {
    deals: visibleDeals,
    metrics,
    alerts: visibleAlerts,
    settings: activeSettings,
    stages: SALES_PIPELINE_STAGES,
    team_members: humanUsers,
    directory: humanUsers,
    executive_report_preview: reportPreview.assistantReport,
    persona: roleInfo.persona,
    can_manage_settings: roleInfo.canManageSettings,
    trash_count: trashCount,
    access: roleInfo,
    pipelines: accessibleEnriched,
    all_pipelines: roleInfo.canManageSettings ? allEnriched : accessibleEnriched,
    active_pipeline_id: activePipeline.id,
    active_pipeline: activeEnriched,
  };
  if (dbCache.size > 40) dbCache.clear();
  dbCache.set(memoKey, { sig, payload });
  return payload;
}

export function registerSalesPipelineRoutes(app: Express, deps: SalesPipelineDeps) {
  const { db, getReqUser, sanitizeUser, saveDbToFile, broadcast, createAuditLog } = deps;

  ensureSalesCollections(db);

  const requireSalesAccess = (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) {
      res.status(401).json({ detail: "Silakan login terlebih dahulu." });
      return null;
    }
    if (db.workspace?.sales_enabled === false) {
      res.status(403).json({
        detail: "Modul Sales Pipeline sedang dinonaktifkan di workspace ini.",
      });
      return null;
    }
    const roleInfo = classifyUserSalesRole(reqUser, db);
    if (!roleInfo.canAccess) {
      res.status(403).json({
        detail:
          "Menu Sales Pipeline khusus untuk tim Sales, Pimpinan terkait, dan Admin. Tim Legal & Finance dapat menindaklanjuti tugas terkait melalui menu Tugas.",
      });
      return null;
    }
    return { reqUser, roleInfo };
  };

  let lastBackgroundReminderEvalAt = 0;

  // GET /api/sales/overview — Full Sales Pipeline payload, KPIs, Alerts, Settings, and Team Members
  app.get("/api/sales/overview", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;

    const reqPipeId = req.query?.pipeline_id ? String(req.query.pipeline_id).trim() : undefined;
    if (reqPipeId) {
      const check = resolveAuthorizedPipelineId(db, auth.reqUser, reqPipeId);
      if (check.forbiddenRequested) {
        return res.status(403).json({
          detail: "Anda tidak memiliki izin akses ke Sales Pipeline ini.",
        });
      }
    }

    const nowMs = Date.now();
    if (nowMs - lastBackgroundReminderEvalAt > 30000) {
      lastBackgroundReminderEvalAt = nowMs;
      setImmediate(() => {
        try {
          evaluateSalesPipelineReminders(deps);
        } catch (_err) {
          // ignore background eval error
        }
      });
    }

    const payload = buildSalesOverviewForUser(db, auth.reqUser, sanitizeUser, reqPipeId);
    res.json(payload);
  });

  // GET /api/sales/pipelines — List pipelines (all for managers/admins, accessible for members)
  app.get("/api/sales/pipelines", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);
    const { reqUser, roleInfo } = auth;
    const allPipelines = ensureSalesPipelines(db);
    const accessiblePipelines = getAccessibleSalesPipelines(db, reqUser);
    const rawDeals = Array.isArray(db.sales_deals) ? db.sales_deals : [];
    const rawBookings = Array.isArray(db.bookings) ? db.bookings.filter((b: any) => b && !b.deleted) : [];
    const activeByPipe = new Map<string, number>();
    const totalByPipe = new Map<string, number>();
    for (const d of rawDeals) {
      if (!d || isSalesDealTrashed(d)) continue;
      const pid = getDealPipelineId(d);
      totalByPipe.set(pid, (totalByPipe.get(pid) || 0) + 1);
      if (d.stage !== "closed_won" && d.stage !== "closed_lost") {
        activeByPipe.set(pid, (activeByPipe.get(pid) || 0) + 1);
      }
    }
    const enrich = (p: SalesPipelineConfig) => {
      if (p.pipeline_mode === "b2c") {
        const scoped = p.booking_outlet_id
          ? rawBookings.filter((b: any) => String(b.outlet_id || "") === p.booking_outlet_id)
          : rawBookings;
        return {
          ...p,
          deals_count: scoped.length,
          active_deals_count: scoped.filter(
            (b: any) => b.stage !== "cancelled" && b.stage !== "completed"
          ).length,
        };
      }
      return {
        ...p,
        deals_count: totalByPipe.get(p.id) || 0,
        active_deals_count: activeByPipe.get(p.id) || 0,
      };
    };
    res.json({
      pipelines: accessiblePipelines.map(enrich),
      all_pipelines: (roleInfo.canManageSettings ? allPipelines : accessiblePipelines).map(enrich),
    });
  });

  // POST /api/sales/pipelines — Create new custom Sales Pipeline sub-menu (B2B or B2C) & assign members
  app.post("/api/sales/pipelines", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    if (!auth.roleInfo.canManageSettings) {
      return res.status(403).json({
        detail: "Hanya Admin atau Pimpinan Sales yang dapat membuat sub-menu Sales Pipeline.",
      });
    }
    ensureSalesCollections(db);
    const { reqUser } = auth;
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const name = String(body.name || "").trim();
    if (!name) {
      return res.status(400).json({ detail: "Nama Sales Pipeline wajib diisi." });
    }
    if (name.length > 60) {
      return res.status(400).json({ detail: "Nama Sales Pipeline maksimal 60 karakter." });
    }
    const companyLabel = String(body.company_label || "").trim().slice(0, 80);
    const pipelineMode: SalesPipelineMode = body.pipeline_mode === "b2c" ? "b2c" : "b2b";
    let bookingOutletId = String(body.booking_outlet_id || "").trim();
    const restrictMembers = true;
    const validHumanIds = new Set(
      (Array.isArray(db.users) ? db.users : [])
        .filter((u: any) => u && u.user_id && !u.is_bot && u.role !== "assistant" && u.status !== "deleted")
        .map((u: any) => String(u.user_id))
    );
    const memberIds: string[] = Array.isArray(body.member_ids)
      ? Array.from(
          new Set(
            body.member_ids
              .map((m: any) => String(m || "").trim())
              .filter((m: string) => validHumanIds.has(m))
          )
        )
      : [];

    let createdOutletId = "";
    if (pipelineMode === "b2c") {
      ensureBookingState(db);
      if (bookingOutletId === "__create__" || (!bookingOutletId && body.create_outlet !== false)) {
        const outletName = companyLabel || name;
        const createdOutlet = createBookingOutlet(db, {
          name: outletName,
          created_by_id: reqUser.user_id,
          created_by_name: reqUser.name || "",
        });
        bookingOutletId = createdOutlet.id;
        createdOutletId = createdOutlet.id;
      } else if (bookingOutletId === "__all__") {
        bookingOutletId = "";
      }
    } else {
      bookingOutletId = "";
    }

    const nowIso = new Date().toISOString();
    const pipelines = ensureSalesPipelines(db);
    const newPipe: SalesPipelineConfig = {
      id: `pipe_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      name,
      company_label: companyLabel,
      pipeline_mode: pipelineMode,
      booking_outlet_id: bookingOutletId,
      is_default: false,
      restrict_members: restrictMembers,
      member_ids: memberIds,
      order: pipelines.length,
      created_at: nowIso,
      updated_at: nowIso,
    };
    pipelines.push(newPipe);
    db.workspace.sales_pipelines = pipelines;

    // Ensure assigned members have Sales Pipeline feature access enabled
    let usersTouched = false;
    if (memberIds.length > 0 && Array.isArray(db.users)) {
      const mSet = new Set(memberIds);
      for (const u of db.users) {
        if (u && mSet.has(String(u.user_id)) && u.can_access_sales !== true && String(u.role || "").toLowerCase() !== "super_admin") {
          u.can_access_sales = true;
          u.updated_at = nowIso;
          usersTouched = true;
        }
      }
    }

    createAuditLog?.(reqUser.user_id, `membuat sub-menu Sales Pipeline (${pipelineMode.toUpperCase()}): "${name}"`);
    saveDbToFile(true);
    broadcast({ type: "workspace:changed", workspace: db.workspace });
    if (usersTouched) broadcast({ type: "users:changed" });
    if (createdOutletId) broadcast({ type: "booking_updated", outlet_id: createdOutletId });
    broadcast({ type: "sales:changed" });

    const allPipes = ensureSalesPipelines(db);
    res.status(201).json({
      pipeline: { ...newPipe, deals_count: 0, active_deals_count: 0 },
      pipelines: allPipes,
      all_pipelines: allPipes,
    });
  });

  // PATCH /api/sales/pipelines/:id — Rename pipeline, update mode/company label, or assign/unassign members
  app.patch("/api/sales/pipelines/:id", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    if (!auth.roleInfo.canManageSettings) {
      return res.status(403).json({
        detail: "Hanya Admin atau Pimpinan Sales yang dapat mengubah pengaturan Sales Pipeline.",
      });
    }
    ensureSalesCollections(db);
    const { reqUser } = auth;
    const pipelines = ensureSalesPipelines(db);
    const target = pipelines.find((p) => p.id === String(req.params.id || "").trim());
    if (!target) {
      return res.status(404).json({ detail: "Sales Pipeline tidak ditemukan." });
    }
    const body = req.body && typeof req.body === "object" ? req.body : {};
    if (body.name !== undefined) {
      const nextName = String(body.name || "").trim();
      if (!nextName) {
        return res.status(400).json({ detail: "Nama Sales Pipeline tidak boleh kosong." });
      }
      target.name = nextName.slice(0, 60);
    }
    if (body.company_label !== undefined) {
      target.company_label = String(body.company_label || "").trim().slice(0, 80);
    }
    if (body.pipeline_mode !== undefined && !target.is_default && target.id !== "default") {
      target.pipeline_mode = body.pipeline_mode === "b2c" ? "b2c" : "b2b";
    }
    if (body.booking_outlet_id !== undefined) {
      const nextOutlet = String(body.booking_outlet_id || "").trim();
      target.booking_outlet_id = nextOutlet === "__all__" ? "" : nextOutlet;
    }
    target.restrict_members = true;
    const nowIso = new Date().toISOString();
    let usersTouched = false;
    if (body.member_ids !== undefined) {
      const validHumanIds = new Set(
        (Array.isArray(db.users) ? db.users : [])
          .filter((u: any) => u && u.user_id && !u.is_bot && u.role !== "assistant" && u.status !== "deleted")
          .map((u: any) => String(u.user_id))
      );
      const nextMembers: string[] = Array.isArray(body.member_ids)
        ? Array.from(
            new Set(
              body.member_ids
                .map((m: any) => String(m || "").trim())
                .filter((m: string) => validHumanIds.has(m))
            )
          )
        : [];
      const prevSet = new Set(target.member_ids || []);
      target.member_ids = nextMembers;

      // Auto-enable sales access for newly added members
      const addedSet = new Set(nextMembers.filter((id) => !prevSet.has(id)));
      if (addedSet.size > 0 && Array.isArray(db.users)) {
        for (const u of db.users) {
          if (u && addedSet.has(String(u.user_id)) && u.can_access_sales !== true && String(u.role || "").toLowerCase() !== "super_admin") {
            u.can_access_sales = true;
            u.updated_at = nowIso;
            usersTouched = true;
          }
        }
      }
    }
    if (body.order !== undefined && Number.isFinite(Number(body.order))) {
      target.order = Number(body.order);
    }
    target.updated_at = nowIso;
    db.workspace.sales_pipelines = ensureSalesPipelines(db);

    createAuditLog?.(reqUser.user_id, `memperbarui Sales Pipeline: "${target.name}"`);
    saveDbToFile(true);
    broadcast({ type: "workspace:changed", workspace: db.workspace });
    if (usersTouched) broadcast({ type: "users:changed" });
    broadcast({ type: "sales:changed" });

    res.json({
      pipeline: target,
      pipelines: db.workspace.sales_pipelines,
      all_pipelines: db.workspace.sales_pipelines,
    });
  });

  // DELETE /api/sales/pipelines/:id — Delete custom pipeline while safely preserving all its deals into default pipeline
  app.delete("/api/sales/pipelines/:id", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    if (!auth.roleInfo.canManageSettings) {
      return res.status(403).json({
        detail: "Hanya Admin atau Pimpinan Sales yang dapat menghapus sub-menu Sales Pipeline.",
      });
    }
    ensureSalesCollections(db);
    const { reqUser } = auth;
    const pipelines = ensureSalesPipelines(db);
    const targetId = String(req.params.id || "").trim();
    const target = pipelines.find((p) => p.id === targetId);
    if (!target) {
      return res.status(404).json({ detail: "Sales Pipeline tidak ditemukan." });
    }
    if (target.is_default || target.id === "default") {
      return res.status(400).json({
        detail: "Pipeline utama bawaan tidak dapat dihapus agar seluruh data lama tetap aman.",
      });
    }
    const reassignId = String(req.query?.reassign_to || req.body?.reassign_to || "default").trim() || "default";
    const reassignTarget = pipelines.find((p) => p.id === reassignId && p.id !== target.id) || pipelines.find((p) => p.is_default)!;
    let movedDealsCount = 0;
    for (const d of db.sales_deals || []) {
      if (d && getDealPipelineId(d) === target.id) {
        d.pipeline_id = reassignTarget.id;
        movedDealsCount += 1;
      }
    }
    db.workspace.sales_pipelines = pipelines.filter((p) => p.id !== target.id);
    if (db.sales_pipeline_settings && typeof db.sales_pipeline_settings === "object") {
      delete db.sales_pipeline_settings[target.id];
    }
    ensureSalesPipelines(db);

    createAuditLog?.(
      reqUser.user_id,
      `menghapus sub-menu Sales Pipeline "${target.name}" (${movedDealsCount} deal dipindahkan ke "${reassignTarget.name}")`
    );
    saveDbToFile(true);
    broadcast({ type: "workspace:changed", workspace: db.workspace });
    broadcast({ type: "sales:changed" });

    res.json({
      success: true,
      deleted_pipeline_id: target.id,
      moved_deals_count: movedDealsCount,
      reassign_to: reassignTarget.id,
      all_pipelines: db.workspace.sales_pipelines,
    });
  });

  // GET /api/sales/deals/:id — Fetch single decorated deal + directory for global drawer opening (e.g. from Chat)
  app.get("/api/sales/deals/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Silakan login terlebih dahulu." });
    if (db.workspace?.sales_enabled === false) {
      return res.status(403).json({ detail: "Modul Sales Pipeline sedang dinonaktifkan di workspace ini." });
    }
    ensureSalesCollections(db);

    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id && !isSalesDealTrashed(d));
    if (!deal) return res.status(404).json({ detail: "Data deal tidak ditemukan." });

    const roleInfo = classifyUserSalesRole(reqUser, db);
    const uid = String(reqUser.user_id);
    const bucket = resolveSalesTeamBucket(reqUser);
    const isTaskCollaborator = (Array.isArray(db.tasks) ? db.tasks : []).some((t: any) => {
      if (!t || t.sales_deal_id !== deal.id || isTaskSalesTrashed(t)) return false;
      return (
        t.assignee_id === uid ||
        (Array.isArray(t.assignee_ids) && t.assignee_ids.includes(uid)) ||
        t.requestor_id === uid ||
        (Array.isArray(t.requestor_ids) && t.requestor_ids.includes(uid)) ||
        t.created_by === uid
      );
    });
    const allowed =
      (roleInfo.canAccess && canViewDealInSales(deal, reqUser, roleInfo, db)) ||
      isTaskCollaborator ||
      bucket === "legal" ||
      bucket === "finance" ||
      isManagerOrLeadUser(reqUser, db);

    if (!allowed) {
      return res.status(403).json({ detail: "Anda tidak memiliki akses ke detail deal ini." });
    }

    const humanUsers = (Array.isArray(db.users) ? db.users : [])
      .filter((u: any) => u && !u.is_bot && u.role !== "assistant" && u.status !== "deleted" && u.user_id !== CIRCLE_BOT_ID)
      .map((u: any) => ({
        ...sanitizeUser(u),
        sales_bucket: resolveSalesTeamBucket(u),
        sales_persona: classifyUserSalesRole(u).persona,
      }));

    const dealPipeSettings = getSalesSettingsForPipeline(db, getDealPipelineId(deal));
    res.json({
      deal: decorateSalesDeal(deal, db),
      directory: humanUsers,
      custom_bottlenecks: dealPipeSettings?.custom_bottlenecks || [],
    });
  });

  // POST /api/sales/deals — Create a new B2B Sales Deal & Auto-Create Card Task on Sales Pipeline Board
  app.post("/api/sales/deals", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const requestedPipeline = body.pipeline_id ? String(body.pipeline_id).trim() : undefined;
    const pipeResolution = resolveAuthorizedPipelineId(db, reqUser, requestedPipeline);
    if (pipeResolution.forbiddenRequested) {
      return res.status(403).json({
        detail: "Anda tidak memiliki izin akses untuk menambahkan deal di Sales Pipeline tersebut.",
      });
    }
    const targetPipelineId = pipeResolution.pipelineId;
    const pipeSettings = getSalesSettingsForPipeline(db, targetPipelineId);

    const companyName = String(body.company_name || "").trim();
    const clientPicName = String(body.client_pic_name || "").trim();
    const productInterest = String(body.product_interest || "").trim();
    if (!companyName) {
      return res.status(400).json({ detail: "Nama perusahaan klien wajib diisi." });
    }
    if (!clientPicName) {
      return res.status(400).json({ detail: "Nama kontak (PIC) klien wajib diisi." });
    }
    if (!productInterest) {
      return res.status(400).json({ detail: "Produk atau layanan yang diminati wajib diisi." });
    }

    const stage = SALES_PIPELINE_STAGES.some((s) => s.id === body.stage) ? body.stage : "lead";
    if (stage === "closed_lost" && !String(body.lost_reason || "").trim()) {
      return res.status(400).json({
        detail: "Untuk deal yang batal (Loss Client), alasan batal wajib diisi.",
      });
    }

    const nowIso = new Date().toISOString();
    const today = todayIso();
    const dealValue = Math.max(0, Math.round(Number(body.deal_value) || 0));
    const salesOwnerId = String(body.sales_owner_id || reqUser.user_id).trim();
    const nextAction =
      String(body.next_action || "").trim() ||
      `Follow-up proses ${STAGE_LABEL_BY_ID[stage] || stage} dengan ${clientPicName}`;
    const nextActionDate =
      body.next_action_date && ISO_DATE_RE.test(String(body.next_action_date).slice(0, 10))
        ? String(body.next_action_date).slice(0, 10)
        : addDaysIso(today, 2);

    const newDeal: any = {
      id: `sdeal_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      pipeline_id: targetPipelineId,
      company_name: companyName,
      client_pic_name: clientPicName,
      client_pic_phone: String(body.client_pic_phone || "").trim(),
      client_pic_email: String(body.client_pic_email || "").trim(),
      client_message: String(body.client_message || "").trim(),
      sales_owner_id: salesOwnerId,
      product_interest: productInterest,
      deal_value: dealValue,
      stage,
      is_nurture: Boolean(body.is_nurture || body.in_nurture),
      stage_entered_at:
        body.stage_entered_at && ISO_DATE_RE.test(String(body.stage_entered_at).slice(0, 10))
          ? String(body.stage_entered_at).slice(0, 10)
          : today,
      last_contact_at:
        body.last_contact_at && ISO_DATE_RE.test(String(body.last_contact_at).slice(0, 10))
          ? String(body.last_contact_at).slice(0, 10)
          : today,
      expected_close_date:
        body.expected_close_date && ISO_DATE_RE.test(String(body.expected_close_date).slice(0, 10))
          ? String(body.expected_close_date).slice(0, 10)
          : addDaysIso(today, 30),
      next_action: nextAction,
      next_action_date: nextActionDate,
      reminder_config: {
        enabled: body.reminder_config?.enabled !== false,
        remind_before_days: Number(body.remind_before_days ?? body.reminder_config?.remind_before_days ?? 0),
        repeat_every_days: Number(body.repeat_every_days ?? body.reminder_config?.repeat_every_days ?? 0),
        custom_reminder_date: nextActionDate,
        channels: {
          in_app: body.reminder_config?.channels?.in_app !== false,
          assistant_dm: body.reminder_config?.channels?.assistant_dm !== false,
        },
      },
      bottleneck_type: String(body.bottleneck_type || "none") === "no_reply" ? "no_response" : String(body.bottleneck_type || "none"),
      bottleneck_note: String(body.bottleneck_note || "").trim(),
      last_note: String(body.last_note || "").trim(),
      lost_reason: stage === "closed_lost" ? String(body.lost_reason || "").trim() : "",
      recheck_date:
        stage === "closed_lost"
          ? body.recheck_date && ISO_DATE_RE.test(String(body.recheck_date).slice(0, 10))
            ? String(body.recheck_date).slice(0, 10)
            : addDaysIso(today, Number(pipeSettings?.client_cycle_days?.lost_recheck || 90))
          : null,
      legal_tracker: {
        nda: {
          status: "not_started",
          draft_version: "v1.0",
          last_position: "us",
          pic_user_id: "",
          started_at: null,
          updated_at: today,
          custom_followup_date: null,
          notes: "",
        },
        pks: {
          status: "not_started",
          draft_version: "v1.0",
          last_position: "us",
          pic_user_id: "",
          started_at: null,
          updated_at: today,
          custom_followup_date: null,
          notes: "",
        },
      },
      invoice_tracker: {
        invoice_number: "",
        amount: dealValue,
        status: "not_sent",
        sent_date: null,
        due_date: null,
        paid_date: null,
        pic_finance_id: "",
        custom_followup_date: null,
        notes: "",
      },
      client_lifecycle: {
        contract_start: stage === "closed_won" ? today : null,
        contract_end: stage === "closed_won" ? addDaysIso(today, 365) : null,
        next_checkin_date:
          stage === "closed_won"
            ? addDaysIso(today, Number(pipeSettings?.client_cycle_days?.checkin || 30))
            : null,
        next_upsell_date:
          stage === "closed_won"
            ? addDaysIso(today, Number(pipeSettings?.client_cycle_days?.upsell || 60))
            : null,
        renewal_date: stage === "closed_won" ? addDaysIso(today, 275) : null,
        upsell_potential_value: 0,
        notes: "",
      },
      linked_tasks: {},
      stage_history: [
        {
          from_stage: null,
          to_stage: stage,
          changed_by: reqUser.user_id,
          changed_at: nowIso,
          note: "Deal baru ditambahkan ke Sales Pipeline.",
        },
      ],
      activity_logs: [
        {
          id: `act_${Date.now()}`,
          type: "created",
          text: `Deal ${companyName} dibuat pada proses ${STAGE_LABEL_BY_ID[stage] || stage}.`,
          actor_id: reqUser.user_id,
          created_at: nowIso,
        },
      ],
      created_at: nowIso,
      updated_at: nowIso,
    };

    if (body.custom_bottleneck_label && String(body.custom_bottleneck_label).trim()) {
      const savedCustom = ensureCustomBottleneckOption(
        db,
        String(body.custom_bottleneck_label),
        newDeal.bottleneck_type,
        targetPipelineId
      );
      if (savedCustom) newDeal.bottleneck_type = savedCustom.key;
    }

    applyDealTrackerFieldsFromBody(newDeal, body, today, salesOwnerId, {
      actorUser: reqUser,
    });
    syncBottleneckHistoryEntry(newDeal, {
      actorUser: reqUser,
      nowIso,
    });

    let createdTaskResult: any = null;
    let autoDeptTasks: Array<{ task: any; created: boolean; board: any; canonicalKind: string }> = [];
    if (body.sync_task !== false && pipeSettings?.auto_create_sales_tasks !== false) {
      createdTaskResult = upsertSalesDealTask(deps, newDeal, "next_action", {
        title: `${nextAction} — ${companyName}`,
        deadline: nextActionDate,
        assigneeIds: [salesOwnerId],
        actorId: reqUser.user_id,
      });
      autoDeptTasks = syncAutoDepartmentTasksForDeal(deps, newDeal, {
        actorUser: reqUser,
      });
    }

    db.sales_deals.unshift(newDeal);
    createAuditLog?.(reqUser.user_id, `menambahkan deal Sales baru: ${companyName}`);
    saveDbToFile(false);
    broadcast({ type: "sales:changed", deal_id: newDeal.id });

    const decorated = decorateSalesDeal(newDeal, db);
    res.status(201).json({
      ...decorated,
      deal: decorated,
      task: createdTaskResult?.task || null,
      department_tasks: autoDeptTasks.map((r) => ({
        id: r.task?.id,
        key: r.task?.key,
        kind: r.canonicalKind,
        created: r.created,
        board_name: r.board?.name || r.board?.department || "",
      })),
    });
  });

  // POST /api/sales/deals/import — Bulk import exported CSV/XLSX Sales Pipeline deals
  app.post("/api/sales/deals/import", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const requestedPipeline = body.pipeline_id ? String(body.pipeline_id).trim() : undefined;
    const pipeResolution = resolveAuthorizedPipelineId(db, reqUser, requestedPipeline);
    if (pipeResolution.forbiddenRequested) {
      return res.status(403).json({
        detail: "Anda tidak memiliki izin akses untuk mengimpor deal ke Sales Pipeline tersebut.",
      });
    }
    const targetPipelineId = pipeResolution.pipelineId;

    const incomingDeals = Array.isArray(body.deals) ? body.deals : [];
    const mode =
      body.mode === "skip_duplicates" || body.mode === "create_new"
        ? body.mode
        : "upsert";

    if (incomingDeals.length === 0) {
      return res.status(400).json({ detail: "Tidak ada baris deal yang valid untuk diimpor." });
    }
    if (incomingDeals.length > 500) {
      return res.status(400).json({ detail: "Maksimal 500 baris deal per proses import." });
    }

    const humanUsers = (Array.isArray(db.users) ? db.users : []).filter(
      (u: any) => u && !u.is_bot && u.role !== "assistant" && u.status !== "inactive"
    );

    const resolveOwnerId = (rawOwnerId: any, rawOwnerName: any): string => {
      const idCand = String(rawOwnerId || "").trim();
      if (idCand && humanUsers.some((u: any) => String(u.user_id) === idCand)) {
        return idCand;
      }
      const nameCand = String(rawOwnerName || "").trim().toLowerCase();
      if (nameCand) {
        const exact = humanUsers.find(
          (u: any) =>
            String(u.name || "").trim().toLowerCase() === nameCand ||
            String(u.email || "").trim().toLowerCase() === nameCand
        );
        if (exact) return String(exact.user_id);
        const partial = humanUsers.find((u: any) =>
          String(u.name || "").trim().toLowerCase().includes(nameCand)
        );
        if (partial) return String(partial.user_id);
      }
      return String(reqUser.user_id);
    };

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const today = todayIso();
    const pipeSettings = getSalesSettingsForPipeline(db, targetPipelineId);
    const autoSyncTasks =
      body.sync_task !== false && pipeSettings?.auto_create_sales_tasks !== false;

    const existingByCompany = new Map<string, any>();
    for (const d of db.sales_deals || []) {
      if (!d || isSalesDealTrashed(d) || getDealPipelineId(d) !== targetPipelineId) continue;
      const key = String(d.company_name || "").trim().toLowerCase();
      if (key && !existingByCompany.has(key)) {
        existingByCompany.set(key, d);
      }
    }

    let createdCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    const errors: Array<{ index: number; company_name: string; reason: string }> = [];

    incomingDeals.forEach((rawRow: any, idx: number) => {
      const row = rawRow && typeof rawRow === "object" ? rawRow : {};
      const companyName = String(row.company_name || "").trim();
      if (!companyName) {
        skippedCount += 1;
        errors.push({ index: idx + 1, company_name: "", reason: "Nama perusahaan kosong" });
        return;
      }

      const companyKey = companyName.toLowerCase();
      const existing = mode !== "create_new" ? existingByCompany.get(companyKey) : null;

      if (existing && mode === "skip_duplicates") {
        skippedCount += 1;
        return;
      }

      const stage = SALES_PIPELINE_STAGES.some((s) => s.id === row.stage) ? row.stage : undefined;
      const resolvedOwnerId = resolveOwnerId(row.sales_owner_id, row.sales_owner_name);
      const dealValue =
        row.deal_value !== undefined && row.deal_value !== ""
          ? Math.max(0, Math.round(Number(row.deal_value) || 0))
          : undefined;

      if (existing && mode === "upsert") {
        const prevStage = existing.stage;
        const prevBnType = String(existing.bottleneck_type || "none");
        const prevBnNote = String(existing.bottleneck_note || "").trim();

        if (row.client_pic_name) existing.client_pic_name = String(row.client_pic_name).trim();
        if (row.client_pic_phone) existing.client_pic_phone = String(row.client_pic_phone).trim();
        if (row.client_pic_email) existing.client_pic_email = String(row.client_pic_email).trim();
        if (row.product_interest) existing.product_interest = String(row.product_interest).trim();
        if (row.sales_owner_name || row.sales_owner_id) existing.sales_owner_id = resolvedOwnerId;
        if (dealValue !== undefined) existing.deal_value = dealValue;
        if (row.next_action) existing.next_action = String(row.next_action).trim();
        if (row.next_action_date && ISO_DATE_RE.test(String(row.next_action_date).slice(0, 10))) {
          existing.next_action_date = String(row.next_action_date).slice(0, 10);
        }
        if (row.last_note !== undefined && String(row.last_note).trim() !== "") {
          existing.last_note = String(row.last_note).trim();
        }
        if (row.bottleneck_type !== undefined) {
          existing.bottleneck_type =
            String(row.bottleneck_type || "none") === "no_reply"
              ? "no_response"
              : String(row.bottleneck_type || "none");
        }
        if (row.bottleneck_note !== undefined) {
          existing.bottleneck_note = String(row.bottleneck_note || "").trim();
        }
        if (row.custom_bottleneck_label && String(row.custom_bottleneck_label).trim()) {
          const savedCustom = ensureCustomBottleneckOption(
            db,
            String(row.custom_bottleneck_label),
            existing.bottleneck_type,
            targetPipelineId
          );
          if (savedCustom) existing.bottleneck_type = savedCustom.key;
        }
        if (stage && stage !== existing.stage) {
          existing.stage = stage;
          existing.stage_entered_at =
            row.stage_entered_at && ISO_DATE_RE.test(String(row.stage_entered_at).slice(0, 10))
              ? String(row.stage_entered_at).slice(0, 10)
              : today;
          if (stage === "closed_lost") {
            existing.lost_reason =
              String(row.lost_reason || existing.lost_reason || existing.last_note || existing.bottleneck_note || "Diimpor sebagai Loss Client").trim();
            existing.recheck_date =
              existing.recheck_date ||
              addDaysIso(today, Number(pipeSettings?.client_cycle_days?.lost_recheck || 90));
          }
          if (!Array.isArray(existing.stage_history)) existing.stage_history = [];
          existing.stage_history.unshift({
            from_stage: prevStage,
            to_stage: stage,
            changed_by: reqUser.user_id,
            changed_at: nowIso,
            note: "Diperbarui melalui import file Sales Pipeline.",
          });
        }

        applyDealTrackerFieldsFromBody(existing, row, today, resolvedOwnerId, {
          skipNdaNotStarted: true,
          skipPksNotStarted: true,
          skipInvoiceNotSent: true,
          actorUser: reqUser,
        });
        syncBottleneckHistoryEntry(existing, {
          actorUser: reqUser,
          prevStage,
          stageChanged: Boolean(stage && stage !== prevStage),
          prevType: prevBnType,
          prevNote: prevBnNote,
          nowIso,
        });
        existing.updated_at = nowIso;
        if (!Array.isArray(existing.activity_logs)) existing.activity_logs = [];
        existing.activity_logs.unshift({
          id: `act_${nowMs}_${idx}_upd`,
          type: "imported",
          text: `Data deal ${companyName} diperbarui via import file.`,
          actor_id: reqUser.user_id,
          created_at: nowIso,
        });
        if (autoSyncTasks) {
          syncAutoDepartmentTasksForDeal(deps, existing, { actorUser: reqUser });
        }
        updatedCount += 1;
        return;
      }

      const finalStage = stage || "lead";
      const clientPicName = String(row.client_pic_name || "").trim() || "-";
      const productInterest = String(row.product_interest || "").trim() || "Layanan B2B";
      const finalValue = dealValue ?? 0;
      const nextAction =
        String(row.next_action || "").trim() ||
        `Follow-up proses ${STAGE_LABEL_BY_ID[finalStage] || finalStage}${clientPicName !== "-" ? ` dengan ${clientPicName}` : ""}`;
      const nextActionDate =
        row.next_action_date && ISO_DATE_RE.test(String(row.next_action_date).slice(0, 10))
          ? String(row.next_action_date).slice(0, 10)
          : addDaysIso(today, 2);
      const stageEnteredAt =
        row.stage_entered_at && ISO_DATE_RE.test(String(row.stage_entered_at).slice(0, 10))
          ? String(row.stage_entered_at).slice(0, 10)
          : today;

      const newDeal: any = {
        id: `sdeal_${nowMs}_${idx}_${crypto.randomBytes(2).toString("hex")}`,
        pipeline_id: targetPipelineId,
        company_name: companyName,
        client_pic_name: clientPicName,
        client_pic_phone: String(row.client_pic_phone || "").trim(),
        client_pic_email: String(row.client_pic_email || "").trim(),
        client_message: "",
        sales_owner_id: resolvedOwnerId,
        product_interest: productInterest,
        deal_value: finalValue,
        stage: finalStage,
        is_nurture: false,
        stage_entered_at: stageEnteredAt,
        last_contact_at: today,
        expected_close_date: addDaysIso(today, 30),
        next_action: nextAction,
        next_action_date: nextActionDate,
        reminder_config: {
          enabled: true,
          remind_before_days: 0,
          repeat_every_days: 0,
          custom_reminder_date: nextActionDate,
          channels: { in_app: true, assistant_dm: true },
        },
        bottleneck_type:
          String(row.bottleneck_type || "none") === "no_reply"
            ? "no_response"
            : String(row.bottleneck_type || "none"),
        bottleneck_note: String(row.bottleneck_note || "").trim(),
        last_note: String(row.last_note || "").trim(),
        lost_reason:
          finalStage === "closed_lost"
            ? String(
                row.lost_reason ||
                  row.last_note ||
                  row.bottleneck_note ||
                  "Diimpor sebagai Loss Client"
              ).trim()
            : "",
        recheck_date:
          finalStage === "closed_lost"
            ? addDaysIso(today, Number(pipeSettings?.client_cycle_days?.lost_recheck || 90))
            : null,
        legal_tracker: {
          nda: {
            status: "not_started",
            draft_version: "v1.0",
            last_position: "us",
            pic_user_id: "",
            started_at: null,
            updated_at: today,
            custom_followup_date: null,
            notes: "",
          },
          pks: {
            status: "not_started",
            draft_version: "v1.0",
            last_position: "us",
            pic_user_id: "",
            started_at: null,
            updated_at: today,
            custom_followup_date: null,
            notes: "",
          },
        },
        invoice_tracker: {
          invoice_number: "",
          amount: finalValue,
          status: "not_sent",
          sent_date: null,
          due_date: null,
          paid_date: null,
          pic_finance_id: "",
          custom_followup_date: null,
          notes: "",
        },
        client_lifecycle: {
          contract_start: finalStage === "closed_won" ? today : null,
          contract_end: finalStage === "closed_won" ? addDaysIso(today, 365) : null,
          next_checkin_date:
            finalStage === "closed_won"
              ? addDaysIso(today, Number(pipeSettings?.client_cycle_days?.checkin || 30))
              : null,
          next_upsell_date:
            finalStage === "closed_won"
              ? addDaysIso(today, Number(pipeSettings?.client_cycle_days?.upsell || 60))
              : null,
          renewal_date: finalStage === "closed_won" ? addDaysIso(today, 275) : null,
          upsell_potential_value: 0,
          notes: "",
        },
        linked_tasks: {},
        stage_history: [
          {
            from_stage: null,
            to_stage: finalStage,
            changed_by: reqUser.user_id,
            changed_at: nowIso,
            note: "Deal diimpor ke Sales Pipeline.",
          },
        ],
        activity_logs: [
          {
            id: `act_${nowMs}_${idx}_new`,
            type: "imported",
            text: `Deal ${companyName} diimpor pada proses ${STAGE_LABEL_BY_ID[finalStage] || finalStage}.`,
            actor_id: reqUser.user_id,
            created_at: nowIso,
          },
        ],
        created_at: nowIso,
        updated_at: nowIso,
      };

      if (row.custom_bottleneck_label && String(row.custom_bottleneck_label).trim()) {
        const savedCustom = ensureCustomBottleneckOption(
          db,
          String(row.custom_bottleneck_label),
          newDeal.bottleneck_type,
          targetPipelineId
        );
        if (savedCustom) newDeal.bottleneck_type = savedCustom.key;
      }

      applyDealTrackerFieldsFromBody(newDeal, row, today, resolvedOwnerId, {
        actorUser: reqUser,
      });
      syncBottleneckHistoryEntry(newDeal, {
        actorUser: reqUser,
        nowIso,
      });

      if (autoSyncTasks) {
        upsertSalesDealTask(deps, newDeal, "next_action", {
          title: `${nextAction} — ${companyName}`,
          deadline: nextActionDate,
          assigneeIds: [resolvedOwnerId],
          actorId: reqUser.user_id,
        });
        syncAutoDepartmentTasksForDeal(deps, newDeal, {
          actorUser: reqUser,
        });
      }

      db.sales_deals.unshift(newDeal);
      if (!existingByCompany.has(companyKey)) {
        existingByCompany.set(companyKey, newDeal);
      }
      createdCount += 1;
    });

    createAuditLog?.(
      reqUser.user_id,
      `mengimpor data Sales Pipeline (${createdCount} baru, ${updatedCount} diperbarui, ${skippedCount} dilewati)`
    );
    saveDbToFile(false);
    broadcast({ type: "sales:changed" });

    res.json({
      success: true,
      created_count: createdCount,
      updated_count: updatedCount,
      skipped_count: skippedCount,
      error_count: errors.length,
      total_processed: incomingDeals.length,
      errors,
    });
  });

  // PATCH /api/sales/deals/:id — Update deal fields, stage transitions, legal/invoice tracker, or follow-up schedule
  app.patch("/api/sales/deals/:id", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser, roleInfo } = auth;
    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id && !isSalesDealTrashed(d));
    if (!deal) {
      return res.status(404).json({ detail: "Data deal tidak ditemukan." });
    }
    if (!canUserAccessPipeline(db, reqUser, getDealPipelineId(deal))) {
      return res.status(403).json({ detail: "Anda tidak memiliki izin akses ke pipeline deal ini." });
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    if (body.pipeline_id !== undefined) {
      const nextPipeId = String(body.pipeline_id || "").trim() || "default";
      if (nextPipeId !== getDealPipelineId(deal)) {
        const allPipelines = ensureSalesPipelines(db);
        const validPipe = allPipelines.find((p) => p.id === nextPipeId);
        if (!validPipe) {
          return res.status(400).json({ detail: "Target Sales Pipeline tidak valid." });
        }
        if (!roleInfo.canManageSettings && !canUserAccessPipeline(db, reqUser, validPipe)) {
          return res.status(403).json({
            detail: "Anda tidak memiliki izin memindahkan deal ke Sales Pipeline tersebut.",
          });
        }
        deal.pipeline_id = validPipe.id;
      }
    }
    const activeDealPipeId = getDealPipelineId(deal);
    const dealPipeSettings = getSalesSettingsForPipeline(db, activeDealPipeId);
    const nowIso = new Date().toISOString();
    const today = todayIso();
    const stageChanged = body.stage !== undefined && String(body.stage) !== deal.stage;
    const prevStage = deal.stage;
    const prevBottleneckType = String(deal.bottleneck_type || "none");
    const prevBottleneckNote = String(deal.bottleneck_note || "").trim();
    const prevSnapshot = {
      legalNdaPicId: String(deal.legal_tracker?.nda?.pic_user_id || ""),
      legalPksPicId: String(deal.legal_tracker?.pks?.pic_user_id || ""),
      financePicId: String(deal.invoice_tracker?.pic_finance_id || ""),
    };

    if (!deal.legal_tracker || typeof deal.legal_tracker !== "object") deal.legal_tracker = {};
    if (!deal.legal_tracker.nda || typeof deal.legal_tracker.nda !== "object") deal.legal_tracker.nda = { status: "not_started" };
    if (!deal.legal_tracker.pks || typeof deal.legal_tracker.pks !== "object") deal.legal_tracker.pks = { status: "not_started" };
    if (!deal.invoice_tracker || typeof deal.invoice_tracker !== "object") deal.invoice_tracker = { status: "not_sent" };

    let justAutoPromotedNda = false;
    let justAutoPromotedPks = false;
    let justAutoPromotedInvoice = false;

    if (body.stage !== undefined && body.stage !== deal.stage) {
      const nextStage = String(body.stage);
      if (!SALES_PIPELINE_STAGES.some((s) => s.id === nextStage)) {
        return res.status(400).json({ detail: "Proses pipeline tidak valid." });
      }
      const nextLostReason =
        body.lost_reason !== undefined ? String(body.lost_reason || "").trim() : deal.lost_reason;
      if (nextStage === "closed_lost" && !nextLostReason) {
        return res.status(400).json({
          detail: "Alasan batal wajib diisi sebelum memindahkan deal ke proses ini.",
        });
      }

      const daysSpent = daysElapsedSince(deal.stage_entered_at || deal.created_at);
      deal.stage = nextStage;
      deal.stage_entered_at =
        body.stage_entered_at && ISO_DATE_RE.test(String(body.stage_entered_at).slice(0, 10))
          ? String(body.stage_entered_at).slice(0, 10)
          : today;

      if (nextStage !== "lead") {
        deal.is_nurture = false;
      }

      if (nextStage === "closed_won") {
        deal.bottleneck_type = "none";
        if (!deal.client_lifecycle) deal.client_lifecycle = {};
        if (!deal.client_lifecycle.contract_start) deal.client_lifecycle.contract_start = today;
        if (!deal.client_lifecycle.contract_end) {
          deal.client_lifecycle.contract_end = addDaysIso(today, 365);
        }
        if (!deal.client_lifecycle.next_checkin_date) {
          deal.client_lifecycle.next_checkin_date = addDaysIso(
            today,
            Number(dealPipeSettings?.client_cycle_days?.checkin || 30)
          );
        }
        if (!deal.client_lifecycle.next_upsell_date) {
          deal.client_lifecycle.next_upsell_date = addDaysIso(
            today,
            Number(dealPipeSettings?.client_cycle_days?.upsell || 60)
          );
        }
      }
      if (nextStage === "closed_lost") {
        deal.lost_reason = nextLostReason;
        deal.recheck_date = addDaysIso(
          today,
          Number(dealPipeSettings?.client_cycle_days?.lost_recheck || 90)
        );
      }

      const overrideNote = String(body.stage_override_note || body.stage_transition_note || "").trim();
      if (!Array.isArray(deal.stage_history)) deal.stage_history = [];
      deal.stage_history.unshift({
        from_stage: prevStage,
        to_stage: nextStage,
        days_in_prev_stage: daysSpent,
        changed_by: reqUser.user_id,
        changed_at: nowIso,
        override_note: overrideNote || null,
        note: overrideNote || null,
      });

      if (!Array.isArray(deal.activity_logs)) deal.activity_logs = [];
      deal.activity_logs.unshift({
        id: `act_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
        type: "stage_change",
        text: `Proses dipindahkan dari ${STAGE_LABEL_BY_ID[prevStage] || prevStage} ke ${
          STAGE_LABEL_BY_ID[nextStage] || nextStage
        }${overrideNote ? ` — ${overrideNote}` : ""}.`,
        actor_id: reqUser.user_id,
        created_at: nowIso,
      });
    }

    const stringFields = [
      "company_name",
      "client_pic_name",
      "client_pic_phone",
      "client_pic_email",
      "client_message",
      "sales_owner_id",
      "product_interest",
      "next_action",
      "bottleneck_type",
      "bottleneck_note",
      "last_note",
      "lost_reason",
    ];
    for (const f of stringFields) {
      if (body[f] !== undefined) {
        deal[f] = String(body[f] ?? "").trim();
      }
    }
    if (deal.bottleneck_type === "no_reply") {
      deal.bottleneck_type = "no_response";
    }
    if (body.custom_bottleneck_label && String(body.custom_bottleneck_label).trim()) {
      const savedCustom = ensureCustomBottleneckOption(
        db,
        String(body.custom_bottleneck_label),
        deal.bottleneck_type,
        activeDealPipeId
      );
      if (savedCustom) deal.bottleneck_type = savedCustom.key;
    }

    if (body.deal_value !== undefined) {
      deal.deal_value = Math.max(0, Math.round(Number(body.deal_value) || 0));
    }
    if (body.is_nurture !== undefined || body.in_nurture !== undefined) {
      deal.is_nurture = Boolean(body.is_nurture ?? body.in_nurture);
    }
    for (const df of [
      "stage_entered_at",
      "last_contact_at",
      "next_action_date",
      "recheck_date",
      "expected_close_date",
    ]) {
      if (body[df] !== undefined) {
        const val = String(body[df] || "").slice(0, 10);
        deal[df] = ISO_DATE_RE.test(val) ? val : null;
      }
    }
    if (body.email_thread !== undefined) {
      deal.email_thread = body.email_thread ? normalizeSalesEmailThread(body.email_thread) : null;
    }

    applyDealTrackerFieldsFromBody(deal, body, today, deal.sales_owner_id || reqUser.user_id, {
      skipNdaNotStarted: justAutoPromotedNda,
      skipPksNotStarted: justAutoPromotedPks,
      skipInvoiceNotSent: justAutoPromotedInvoice,
      actorUser: reqUser,
    });

    syncBottleneckHistoryEntry(deal, {
      actorUser: reqUser,
      prevStage,
      stageChanged,
      prevType: prevBottleneckType,
      prevNote: prevBottleneckNote,
      nowIso,
    });

    if (body.activity_note && String(body.activity_note).trim()) {
      if (!Array.isArray(deal.activity_logs)) deal.activity_logs = [];
      deal.activity_logs.unshift({
        id: `act_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
        type: body.activity_type || "followup",
        text: String(body.activity_note).trim(),
        actor_id: reqUser.user_id,
        actor_name: reqUser.name || "Tim Sales",
        created_at: nowIso,
      });
      deal.last_contact_at = today;
    }

    let syncedTaskResult: any = null;
    let autoDeptTasks: Array<{ task: any; created: boolean; board: any; canonicalKind: string }> = [];
    if (body.sync_task !== false && dealPipeSettings?.auto_create_sales_tasks !== false) {
      if (deal.next_action) {
        syncedTaskResult = upsertSalesDealTask(deps, deal, "next_action", {
          title: `${deal.next_action} — ${deal.company_name}`,
          deadline: deal.next_action_date || today,
          assigneeIds: [deal.sales_owner_id || reqUser.user_id],
          actorId: reqUser.user_id,
          reopenIfDone: Boolean(body.reopen_task_if_done),
          syncStatus: true,
        });
      }
      autoDeptTasks = syncAutoDepartmentTasksForDeal(deps, deal, {
        actorUser: reqUser,
        prevSnapshot,
      });
    }

    if (body.sync_task !== false) {
      syncLinkedTasksStatusForDeal(deps, deal, {
        actorId: reqUser.user_id,
        skipNextAction: Boolean(syncedTaskResult),
        stageChanged,
      });
    }

    deal.updated_at = nowIso;
    saveDbToFile(false);
    broadcast({ type: "sales:changed", deal_id: deal.id });

    const decorated = decorateSalesDeal(deal, db);
    res.json({
      ...decorated,
      deal: decorated,
      task: syncedTaskResult?.task || null,
      department_tasks: autoDeptTasks.map((r) => ({
        id: r.task?.id,
        key: r.task?.key,
        kind: r.canonicalKind,
        created: r.created,
        board_name: r.board?.name || r.board?.department || "",
      })),
    });
  });

  // POST /api/sales/deals/:id/quick-followup — 1-Click Complete Current Follow-Up, Log Outcome, & Schedule Next Follow-Up (Two-Way Task Sync)
  app.post("/api/sales/deals/:id/quick-followup", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id && !isSalesDealTrashed(d));
    if (!deal) {
      return res.status(404).json({ detail: "Data deal tidak ditemukan." });
    }
    if (!canUserAccessPipeline(db, reqUser, getDealPipelineId(deal))) {
      return res.status(403).json({ detail: "Anda tidak memiliki izin akses ke pipeline deal ini." });
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const nowIso = new Date().toISOString();
    const today = todayIso();

    const completedAction = String(body.completed_action || deal.next_action || "Follow-up klien").trim();
    const outcomeNote = String(body.outcome_note || "").trim();
    const nextAction = String(body.next_action || "").trim();
    const nextActionDateRaw = String(body.next_action_date || "").slice(0, 10);
    const nextActionDate = ISO_DATE_RE.test(nextActionDateRaw)
      ? nextActionDateRaw
      : addDaysIso(today, 3);

    if (!outcomeNote) {
      return res.status(400).json({ detail: "Hasil follow-up wajib diisi singkat." });
    }
    if (!nextAction) {
      return res.status(400).json({ detail: "Rencana follow-up berikutnya wajib diisi." });
    }

    if (!Array.isArray(deal.activity_logs)) deal.activity_logs = [];

    const prevStageQf = deal.stage;
    const prevTypeQf = String(deal.bottleneck_type || "none");
    const prevNoteQf = String(deal.bottleneck_note || "").trim();

    if (!deal.legal_tracker || typeof deal.legal_tracker !== "object") deal.legal_tracker = {};
    if (!deal.legal_tracker.nda || typeof deal.legal_tracker.nda !== "object") deal.legal_tracker.nda = { status: "not_started" };
    if (!deal.legal_tracker.pks || typeof deal.legal_tracker.pks !== "object") deal.legal_tracker.pks = { status: "not_started" };
    if (!deal.invoice_tracker || typeof deal.invoice_tracker !== "object") deal.invoice_tracker = { status: "not_sent" };

    // Optional stage transition during quick follow-up
    const stageChangedInQuickFollowup = Boolean(
      body.next_stage &&
        body.next_stage !== deal.stage &&
        SALES_PIPELINE_STAGES.some((s) => s.id === body.next_stage)
    );
    if (stageChangedInQuickFollowup) {
      const prevStage = deal.stage;
      const nextStage = String(body.next_stage);
      const daysSpent = daysElapsedSince(deal.stage_entered_at || deal.created_at);
      deal.stage = nextStage;
      deal.stage_entered_at = today;
      if (nextStage !== "lead") deal.is_nurture = false;
      if (nextStage === "nda" && deal.legal_tracker.nda.status === "not_started") {
        deal.legal_tracker.nda.status = "drafting";
        deal.legal_tracker.nda.started_at = today;
      }
      if (nextStage === "pks" && deal.legal_tracker.pks.status === "not_started") {
        deal.legal_tracker.pks.status = "drafting";
        deal.legal_tracker.pks.started_at = today;
      }
      if (nextStage === "po_invoice" && (deal.invoice_tracker.status === "not_sent" || !deal.invoice_tracker.status)) {
        deal.invoice_tracker.status = "sent";
        deal.invoice_tracker.sent_date = today;
        if (!deal.invoice_tracker.due_date) {
          deal.invoice_tracker.due_date = addDaysIso(today, 14);
        }
      }
      if (nextStage === "closed_won") {
        deal.bottleneck_type = "none";
        if (!deal.client_lifecycle) deal.client_lifecycle = {};
        if (!deal.client_lifecycle.contract_start) deal.client_lifecycle.contract_start = today;
        if (!deal.client_lifecycle.contract_end) {
          deal.client_lifecycle.contract_end = addDaysIso(today, 365);
        }
      }
      if (!Array.isArray(deal.stage_history)) deal.stage_history = [];
      deal.stage_history.unshift({
        from_stage: prevStage,
        to_stage: nextStage,
        days_in_prev_stage: daysSpent,
        changed_by: reqUser.user_id,
        changed_at: nowIso,
        note: outcomeNote,
      });
    }

    if (body.bottleneck_type !== undefined) {
      deal.bottleneck_type = String(body.bottleneck_type || "none");
    }
    if (body.bottleneck_note !== undefined) {
      deal.bottleneck_note = String(body.bottleneck_note || "").trim();
    }

    syncBottleneckHistoryEntry(deal, {
      actorUser: reqUser,
      prevStage: prevStageQf,
      stageChanged: stageChangedInQuickFollowup,
      prevType: prevTypeQf,
      prevNote: prevNoteQf,
      nowIso,
    });

    // Record completed follow-up in deal.activity_logs
    deal.activity_logs.unshift({
      id: `act_qf_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      type: "followup_completed",
      completed_action: completedAction,
      outcome_note: outcomeNote,
      next_action: nextAction,
      next_action_date: nextActionDate,
      text: `Selesai follow-up ("${completedAction}") — Hasil: ${outcomeNote}. Lanjut: ${nextAction} (${formatShortDateNatural(nextActionDate)}).`,
      actor_id: reqUser.user_id,
      actor_name: reqUser.name || "Tim Sales",
      created_at: nowIso,
    });

    deal.last_contact_at = today;
    deal.last_note = outcomeNote;
    deal.next_action = nextAction;
    deal.next_action_date = nextActionDate;
    if (deal.reminder_config && typeof deal.reminder_config === "object") {
      deal.reminder_config.custom_reminder_date = nextActionDate;
    }

    // Sync & update/reopen the linked Card Tugas (TSK-xxx) matching current deal stage
    const isDealClosed = deal.stage === "closed_won" || deal.stage === "closed_lost";
    const syncedTaskResult = upsertSalesDealTask(deps, deal, "next_action", {
      title: `${nextAction} — ${deal.company_name}`,
      deadline: nextActionDate,
      assigneeIds: [deal.sales_owner_id || reqUser.user_id],
      note: `Hasil follow-up sebelumnya (${formatShortDateNatural(today)}): ${outcomeNote}`,
      actorId: reqUser.user_id,
      reopenIfDone: !isDealClosed,
      quickFollowupOnSameStage: !stageChangedInQuickFollowup,
      completedNote: outcomeNote,
      syncStatus: true,
    });

    const autoDeptTasks = syncAutoDepartmentTasksForDeal(deps, deal, {
      actorUser: reqUser,
    });

    syncLinkedTasksStatusForDeal(deps, deal, {
      actorId: reqUser.user_id,
      skipNextAction: true,
      stageChanged: stageChangedInQuickFollowup,
    });

    deal.updated_at = nowIso;
    try {
      syncSalesDailyTaskFromQuickFollowup(deps, {
        deal,
        actorUser: reqUser,
        outcomeNote,
        completedAction,
        nowIso,
      });
    } catch {}
    createAuditLog?.(
      reqUser.user_id,
      `mencatat hasil follow-up & menjadwalkan langkah berikutnya untuk ${deal.company_name}`
    );
    saveDbToFile(false);
    broadcast({ type: "sales:changed", deal_id: deal.id });

    const decorated = decorateSalesDeal(deal, db);
    res.json({
      ...decorated,
      deal: decorated,
      task: syncedTaskResult?.task || null,
      department_tasks: autoDeptTasks.map((r) => ({
        id: r.task?.id,
        key: r.task?.key,
        kind: r.canonicalKind,
        created: r.created,
        board_name: r.board?.name || r.board?.department || "",
      })),
    });
  });

  const permanentlyDeleteDealPackage = (deal: any, reqUser: any) => {
    const dealId = String(deal.id || "").trim();
    const packagedTasks = collectDealPackagedTasks(db, deal);
    const packagedTaskIds = packagedTasks.map((t: any) => String(t.id)).filter(Boolean);
    const taskIdSet = new Set(packagedTaskIds);

    if (Array.isArray(db.tasks) && taskIdSet.size > 0) {
      db.tasks = db.tasks.filter((t: any) => !t || !taskIdSet.has(String(t.id)));
    }
    db.sales_deals = (db.sales_deals || []).filter((d: any) => d && d.id !== dealId);

    if (!Array.isArray(db.deleted_sales_deal_ids)) db.deleted_sales_deal_ids = [];
    if (!Array.isArray(db.deleted_task_ids)) db.deleted_task_ids = [];
    if (!Array.isArray(db.deleted_entity_ids)) db.deleted_entity_ids = [];

    db.deleted_sales_deal_ids = Array.from(new Set([...db.deleted_sales_deal_ids, dealId]));
    db.deleted_task_ids = Array.from(new Set([...db.deleted_task_ids, ...packagedTaskIds]));
    db.deleted_entity_ids = Array.from(new Set([...db.deleted_entity_ids, dealId, ...packagedTaskIds]));
    deps.recordDeletedIds?.([dealId], "deleted_sales_deal_ids");
    if (packagedTaskIds.length > 0) {
      deps.recordDeletedIds?.(packagedTaskIds, "deleted_task_ids");
    }

    const nowIso = new Date().toISOString();
    const actionText = `menghapus permanen deal "${deal.company_name || dealId}" beserta ${packagedTaskIds.length} tugas terkait dari Trash Sales Pipeline`;
    if (createAuditLog) {
      createAuditLog(reqUser.user_id, actionText, { deal_id: dealId, deleted_task_ids: packagedTaskIds });
    } else {
      if (!Array.isArray(db.audit_logs)) db.audit_logs = [];
      db.audit_logs.unshift({
        id: `log_${Date.now()}`,
        actor_id: reqUser.user_id,
        actor_name: reqUser.name || "Tim Sales",
        action: actionText,
        created_at: nowIso,
      });
    }

    return { dealId, packagedTaskIds };
  };

  // DELETE /api/sales/deals/:id — Soft-delete deal & all packaged linked tasks to Trash (or permanent if ?permanent=true)
  app.delete("/api/sales/deals/:id", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);
    const { reqUser, roleInfo } = auth;
    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id);
    if (!deal) return res.status(404).json({ detail: "Data deal tidak ditemukan." });
    if (!canUserAccessPipeline(db, reqUser, getDealPipelineId(deal))) {
      return res.status(403).json({ detail: "Anda tidak memiliki izin akses ke pipeline deal ini." });
    }
    if (!canModifyDealLifecycle(deal, reqUser, roleInfo)) {
      return res.status(403).json({
        detail: "Hanya pemilik deal, Pimpinan, atau Admin yang dapat menghapus deal ini.",
      });
    }

    const forcePermanent = String(req.query?.permanent || "").toLowerCase() === "true";
    if (forcePermanent) {
      const { dealId, packagedTaskIds } = permanentlyDeleteDealPackage(deal, reqUser);
      saveDbToFile(true);
      if (packagedTaskIds.length > 0) {
        broadcast({ type: "tasks:changed", deleted_ids: packagedTaskIds });
      } else {
        broadcast({ type: "tasks:changed" });
      }
      broadcast({ type: "boards:changed" });
      broadcast({ type: "sales:changed", deal_id: dealId, permanent: true });
      return res.json({
        success: true,
        permanent: true,
        deleted_deal_id: dealId,
        deleted_task_ids: packagedTaskIds,
        deleted_tasks_count: packagedTaskIds.length,
      });
    }

    if (isSalesDealTrashed(deal)) {
      return res.json({
        success: true,
        soft_deleted: true,
        already_trashed: true,
        deal_id: deal.id,
        trashed_tasks_count: Array.isArray(deal.trashed_task_ids) ? deal.trashed_task_ids.length : 0,
        deal: decorateTrashedSalesDeal(deal, db, reqUser, roleInfo),
      });
    }

    const nowIso = new Date().toISOString();
    const packagedTasks = collectDealPackagedTasks(db, deal);
    const packagedTaskIds = packagedTasks.map((t: any) => String(t.id)).filter(Boolean);
    const packagedPreviews = buildPackagedTaskPreviews(db, deal, packagedTasks);

    deal.trashed = true;
    deal.trashed_at = nowIso;
    deal.trashed_by = reqUser.user_id;
    deal.trashed_by_name = reqUser.name || "Tim Sales";
    deal.trashed_task_ids = packagedTaskIds;
    deal.trashed_task_previews = packagedPreviews;
    deal.updated_at = nowIso;

    for (const task of packagedTasks) {
      task.sales_trashed = true;
      task.sales_trashed_deal_id = deal.id;
      task.sales_trashed_at = nowIso;
      task.sales_trashed_by = reqUser.user_id;
      task.updated_at = nowIso;
    }

    if (!Array.isArray(deal.activity_logs)) deal.activity_logs = [];
    deal.activity_logs.unshift({
      id: `act_trash_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      type: "deal_trashed",
      text: `${reqUser.name || "Tim Sales"} memindahkan deal ke Trash beserta ${packagedTaskIds.length} tugas terkait (1 paket).`,
      actor_id: reqUser.user_id,
      actor_name: reqUser.name || "Tim Sales",
      created_at: nowIso,
    });

    const trashActionText = `memindahkan deal "${deal.company_name || deal.id}" dan ${packagedTaskIds.length} tugas terkait ke Trash Sales Pipeline`;
    if (createAuditLog) {
      createAuditLog(reqUser.user_id, trashActionText, { deal_id: deal.id, trashed_task_ids: packagedTaskIds });
    } else {
      if (!Array.isArray(db.audit_logs)) db.audit_logs = [];
      db.audit_logs.unshift({
        id: `log_${Date.now()}`,
        actor_id: reqUser.user_id,
        actor_name: reqUser.name || "Tim Sales",
        action: trashActionText,
        created_at: nowIso,
      });
    }

    saveDbToFile(true);
    // NOTE: Do NOT attach deleted_ids on soft-delete so clients do not permanently tombstone tasks locally
    broadcast({ type: "sales:changed", deal_id: deal.id, trashed: true });
    broadcast({ type: "tasks:changed" });
    broadcast({ type: "boards:changed" });

    res.json({
      success: true,
      soft_deleted: true,
      deal_id: deal.id,
      trashed_tasks_count: packagedTaskIds.length,
      trashed_task_ids: packagedTaskIds,
      deal: decorateTrashedSalesDeal(deal, db, reqUser, roleInfo),
    });
  });

  // GET /api/sales/trash — List soft-deleted deals and their packaged linked tasks
  app.get("/api/sales/trash", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);
    const { reqUser, roleInfo } = auth;
    const reqPipeId = req.query?.pipeline_id ? String(req.query.pipeline_id).trim() : "";

    const items = (db.sales_deals || [])
      .filter(
        (d: any) =>
          isSalesDealTrashed(d) &&
          (!reqPipeId || getDealPipelineId(d) === reqPipeId) &&
          canViewDealInSales(d, reqUser, roleInfo, db)
      )
      .sort((a: any, b: any) =>
        String(b.trashed_at || b.updated_at || "").localeCompare(
          String(a.trashed_at || a.updated_at || "")
        )
      )
      .map((d: any) => decorateTrashedSalesDeal(d, db, reqUser, roleInfo));

    res.json({
      items,
      count: items.length,
      can_manage_settings: roleInfo.canManageSettings,
    });
  });

  // POST /api/sales/trash/:id/restore — Restore deal & all packaged linked tasks back to active
  app.post("/api/sales/trash/:id/restore", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);
    const { reqUser, roleInfo } = auth;

    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id && isSalesDealTrashed(d));
    if (!deal) return res.status(404).json({ detail: "Data deal di Trash tidak ditemukan." });
    if (!canUserAccessPipeline(db, reqUser, getDealPipelineId(deal))) {
      return res.status(403).json({ detail: "Anda tidak memiliki izin akses ke pipeline deal ini." });
    }
    if (!canModifyDealLifecycle(deal, reqUser, roleInfo)) {
      return res.status(403).json({
        detail: "Hanya pemilik deal, Pimpinan, atau Admin yang dapat memulihkan deal dari Trash.",
      });
    }

    const nowIso = new Date().toISOString();
    const packagedTasks = collectDealPackagedTasks(db, deal);

    delete deal.trashed;
    delete deal.trashed_at;
    delete deal.trashed_by;
    delete deal.trashed_by_name;
    delete deal.trashed_task_ids;
    delete deal.trashed_task_previews;
    deal.updated_at = nowIso;

    for (const task of packagedTasks) {
      delete task.sales_trashed;
      delete task.sales_trashed_deal_id;
      delete task.sales_trashed_at;
      delete task.sales_trashed_by;
      task.updated_at = nowIso;
    }

    if (!Array.isArray(deal.activity_logs)) deal.activity_logs = [];
    deal.activity_logs.unshift({
      id: `act_restore_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      type: "deal_restored",
      text: `${reqUser.name || "Tim Sales"} memulihkan deal dari Trash beserta ${packagedTasks.length} tugas terkait.`,
      actor_id: reqUser.user_id,
      actor_name: reqUser.name || "Tim Sales",
      created_at: nowIso,
    });

    const restoreActionText = `memulihkan deal "${deal.company_name || deal.id}" beserta ${packagedTasks.length} tugas terkait dari Trash Sales Pipeline`;
    if (createAuditLog) {
      createAuditLog(reqUser.user_id, restoreActionText, { deal_id: deal.id, restored_tasks_count: packagedTasks.length });
    } else {
      if (!Array.isArray(db.audit_logs)) db.audit_logs = [];
      db.audit_logs.unshift({
        id: `log_${Date.now()}`,
        actor_id: reqUser.user_id,
        actor_name: reqUser.name || "Tim Sales",
        action: restoreActionText,
        created_at: nowIso,
      });
    }

    saveDbToFile(true);
    broadcast({ type: "sales:changed", deal_id: deal.id, restored: true });
    broadcast({ type: "tasks:changed" });
    broadcast({ type: "boards:changed" });

    res.json({
      success: true,
      deal: decorateSalesDeal(deal, db),
      restored_tasks_count: packagedTasks.length,
    });
  });

  // DELETE /api/sales/trash/:id — Permanently delete single trashed deal & all packaged tasks
  app.delete("/api/sales/trash/:id", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);
    const { reqUser, roleInfo } = auth;

    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id && isSalesDealTrashed(d));
    if (!deal) return res.status(404).json({ detail: "Data deal di Trash tidak ditemukan." });
    if (!canUserAccessPipeline(db, reqUser, getDealPipelineId(deal))) {
      return res.status(403).json({ detail: "Anda tidak memiliki izin akses ke pipeline deal ini." });
    }
    if (!canModifyDealLifecycle(deal, reqUser, roleInfo)) {
      return res.status(403).json({
        detail: "Hanya pemilik deal, Pimpinan, atau Admin yang dapat menghapus permanen deal ini.",
      });
    }

    const { dealId, packagedTaskIds } = permanentlyDeleteDealPackage(deal, reqUser);
    saveDbToFile(true);
    if (packagedTaskIds.length > 0) {
      broadcast({ type: "tasks:changed", deleted_ids: packagedTaskIds });
    } else {
      broadcast({ type: "tasks:changed" });
    }
    broadcast({ type: "boards:changed" });
    broadcast({ type: "sales:changed", deal_id: dealId, permanent: true });

    res.json({
      success: true,
      permanent: true,
      deleted_deal_id: dealId,
      deleted_task_ids: packagedTaskIds,
      deleted_tasks_count: packagedTaskIds.length,
    });
  });

  // DELETE /api/sales/trash — Permanently empty all permitted trashed deals & packaged tasks
  app.delete("/api/sales/trash", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);
    const { reqUser, roleInfo } = auth;
    const reqPipeId = req.query?.pipeline_id
      ? String(req.query.pipeline_id).trim()
      : req.body?.pipeline_id
      ? String(req.body.pipeline_id).trim()
      : "";

    const visibleTrashed = (db.sales_deals || []).filter(
      (d: any) =>
        isSalesDealTrashed(d) &&
        (!reqPipeId || getDealPipelineId(d) === reqPipeId) &&
        canViewDealInSales(d, reqUser, roleInfo, db)
    );
    if (visibleTrashed.length === 0) {
      return res.json({ success: true, deleted_deals_count: 0, deleted_tasks_count: 0, deleted_task_ids: [] });
    }

    const permittedDeals = visibleTrashed.filter((d: any) => canModifyDealLifecycle(d, reqUser, roleInfo));
    if (permittedDeals.length === 0) {
      return res.status(403).json({
        detail: "Anda tidak memiliki izin untuk mengosongkan deal milik anggota lain di Trash.",
      });
    }

    const allDeletedTaskIds: string[] = [];
    const allDeletedDealIds: string[] = [];
    for (const d of permittedDeals) {
      const { dealId, packagedTaskIds } = permanentlyDeleteDealPackage(d, reqUser);
      allDeletedDealIds.push(dealId);
      allDeletedTaskIds.push(...packagedTaskIds);
    }

    saveDbToFile(true);
    if (allDeletedTaskIds.length > 0) {
      broadcast({ type: "tasks:changed", deleted_ids: allDeletedTaskIds });
    } else {
      broadcast({ type: "tasks:changed" });
    }
    broadcast({ type: "boards:changed" });
    broadcast({ type: "sales:changed", permanent: true });

    res.json({
      success: true,
      deleted_deals_count: allDeletedDealIds.length,
      deleted_tasks_count: allDeletedTaskIds.length,
      deleted_deal_ids: allDeletedDealIds,
      deleted_task_ids: allDeletedTaskIds,
    });
  });

  // POST /api/sales/deals/:id/bottlenecks — Record a new bottleneck item on the current (or specified) stage
  app.post("/api/sales/deals/:id/bottlenecks", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id && !isSalesDealTrashed(d));
    if (!deal) return res.status(404).json({ detail: "Data deal tidak ditemukan." });

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const nowIso = new Date().toISOString();
    const targetStage =
      body.stage && SALES_PIPELINE_STAGES.some((s) => s.id === body.stage)
        ? String(body.stage)
        : String(deal.stage || "lead");
    const rawTypeRaw = String(body.bottleneck_type || deal.bottleneck_type || "none");
    let rawType = rawTypeRaw === "no_reply" ? "no_response" : rawTypeRaw;
    const customLabel = String(body.custom_label || body.bottleneck_label || "").trim();
    const note = String(body.note ?? body.bottleneck_note ?? "").trim();

    const dealPipeId = getDealPipelineId(deal);
    if (customLabel) {
      const savedCustom = ensureCustomBottleneckOption(db, customLabel, rawType, dealPipeId);
      if (savedCustom) rawType = savedCustom.key;
    }

    if (rawType === "none" && !note) {
      return res.status(400).json({ detail: "Pilih kategori hambatan atau isi detail hambatan terlebih dahulu." });
    }

    const effectiveType = rawType !== "none" ? rawType : "client_slow_response";
    deal.bottleneck_history = normalizeBottleneckHistoryList(deal, db);

    const newItem = {
      id: `bn_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      stage: targetStage,
      stage_label: STAGE_LABEL_BY_ID[targetStage] || targetStage,
      bottleneck_type: effectiveType,
      bottleneck_label: customLabel || resolveBottleneckLabel(effectiveType, db, dealPipeId),
      note,
      solved: false,
      created_at: nowIso,
      created_by: reqUser.user_id,
      created_by_name: reqUser.name || "Tim Sales",
      solved_at: null,
      solved_by: null,
      solved_by_name: null,
    };

    deal.bottleneck_history.unshift(newItem);
    deal.bottleneck_type = effectiveType;
    if (note) deal.bottleneck_note = note;

    if (!Array.isArray(deal.activity_logs)) deal.activity_logs = [];
    deal.activity_logs.unshift({
      id: `act_bn_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      type: "bottleneck_added",
      text: `Hambatan dicatat pada tahap ${newItem.stage_label}: ${newItem.bottleneck_label}${note ? ` — ${note}` : ""}.`,
      actor_id: reqUser.user_id,
      actor_name: reqUser.name || "Tim Sales",
      created_at: nowIso,
    });

    deal.updated_at = nowIso;
    saveDbToFile(false);
    broadcast({ type: "sales:changed", deal_id: deal.id });

    res.json({
      item: newItem,
      deal: decorateSalesDeal(deal, db),
      custom_bottlenecks: getSalesSettingsForPipeline(db, dealPipeId)?.custom_bottlenecks || [],
    });
  });

  // POST /api/sales/custom-bottlenecks — Add a reusable custom bottleneck option scoped by pipeline_id
  app.post("/api/sales/custom-bottlenecks", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);
    const { reqUser } = auth;
    const requestedPipe = String(req.body?.pipeline_id || req.query?.pipeline_id || "default").trim();
    const pipeCheck = resolveAuthorizedPipelineId(db, reqUser, requestedPipe);
    if (pipeCheck.forbiddenRequested) {
      return res.status(403).json({ detail: "Anda tidak memiliki izin akses untuk Sales Pipeline ini." });
    }
    const targetPipeId = pipeCheck.pipelineId;
    const label = String(req.body?.label || "").trim();
    if (!label) {
      return res.status(400).json({ detail: "Nama kategori hambatan wajib diisi." });
    }
    const created = ensureCustomBottleneckOption(db, label, undefined, targetPipeId);
    saveDbToFile(false);
    broadcast({ type: "sales:changed" });
    res.status(201).json({
      item: created,
      custom_bottlenecks: getSalesSettingsForPipeline(db, targetPipeId)?.custom_bottlenecks || [],
    });
  });

  // DELETE /api/sales/custom-bottlenecks/:key — Remove a custom bottleneck option scoped by pipeline_id
  app.delete("/api/sales/custom-bottlenecks/:key", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);
    const { reqUser } = auth;
    const requestedPipe = String(req.query?.pipeline_id || req.body?.pipeline_id || "default").trim();
    const pipeCheck = resolveAuthorizedPipelineId(db, reqUser, requestedPipe);
    if (pipeCheck.forbiddenRequested) {
      return res.status(403).json({ detail: "Anda tidak memiliki izin akses untuk Sales Pipeline ini." });
    }
    const targetPipeId = pipeCheck.pipelineId;
    const targetSettings = getSalesSettingsForPipeline(db, targetPipeId);
    const targetKey = decodeURIComponent(String(req.params.key || "")).trim();
    const list = Array.isArray(targetSettings?.custom_bottlenecks)
      ? targetSettings.custom_bottlenecks
      : [];
    targetSettings.custom_bottlenecks = list.filter((c: any) => c && c.key !== targetKey);
    saveDbToFile(false);
    broadcast({ type: "sales:changed" });
    res.json({
      deleted: targetKey,
      custom_bottlenecks: targetSettings.custom_bottlenecks,
    });
  });

  // PATCH /api/sales/deals/:id/bottlenecks/:bnId — Toggle solved state (or update note) on a bottleneck record
  app.patch("/api/sales/deals/:id/bottlenecks/:bnId", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id && !isSalesDealTrashed(d));
    if (!deal) return res.status(404).json({ detail: "Data deal tidak ditemukan." });

    deal.bottleneck_history = normalizeBottleneckHistoryList(deal, db);
    const target = deal.bottleneck_history.find((it: any) => it && it.id === req.params.bnId);
    if (!target) {
      return res.status(404).json({ detail: "Catatan hambatan tidak ditemukan." });
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const nowIso = new Date().toISOString();
    const nextSolved = body.solved !== undefined ? Boolean(body.solved) : !Boolean(target.solved);

    target.solved = nextSolved;
    target.solved_at = nextSolved ? nowIso : null;
    target.solved_by = nextSolved ? reqUser.user_id : null;
    target.solved_by_name = nextSolved ? reqUser.name || "Tim Sales" : null;
    if (body.note !== undefined) {
      target.note = String(body.note || "").trim();
    }

    // Keep deal.bottleneck_type / deal.bottleneck_note in sync with active unsolved bottlenecks on current stage
    const activeOnCurrentStage = deal.bottleneck_history.find(
      (it: any) => it && !it.solved && it.stage === deal.stage
    );
    const anyActive = activeOnCurrentStage || deal.bottleneck_history.find((it: any) => it && !it.solved);
    if (anyActive) {
      deal.bottleneck_type = anyActive.bottleneck_type || "none";
      deal.bottleneck_note = anyActive.note || "";
    } else {
      deal.bottleneck_type = "none";
    }

    if (!Array.isArray(deal.activity_logs)) deal.activity_logs = [];
    deal.activity_logs.unshift({
      id: `act_bn_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      type: nextSolved ? "bottleneck_solved" : "bottleneck_reopened",
      text: `${nextSolved ? "Hambatan selesai (Solved)" : "Hambatan dibuka kembali"} pada tahap ${
        target.stage_label
      }: ${target.bottleneck_label}${target.note ? ` — ${target.note}` : ""}.`,
      actor_id: reqUser.user_id,
      actor_name: reqUser.name || "Tim Sales",
      created_at: nowIso,
    });

    deal.updated_at = nowIso;
    saveDbToFile(false);
    broadcast({ type: "sales:changed", deal_id: deal.id });

    res.json({ item: target, deal: decorateSalesDeal(deal, db) });
  });

  // POST /api/sales/deals/:id/create-task — 1-Click create or update Sales, Legal (NDA/PKS), Finance (Invoice), or Escalation Task Card
  app.post("/api/sales/deals/:id/create-task", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id && !isSalesDealTrashed(d));
    if (!deal) return res.status(404).json({ detail: "Data deal tidak ditemukan." });

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const today = todayIso();

    // Allow passing draft legal/invoice material fields from the Drawer so 1-Click always carries the latest brief
    if (
      body.legal_pic_id !== undefined ||
      body.finance_pic_id !== undefined ||
      body.nda_status !== undefined ||
      body.nda_note !== undefined ||
      body.pks_status !== undefined ||
      body.pks_note !== undefined ||
      body.invoice_number !== undefined ||
      body.invoice_amount !== undefined ||
      body.invoice_status !== undefined ||
      body.invoice_note !== undefined ||
      body.invoice_due_date !== undefined ||
      body.legal_followup_date !== undefined
    ) {
      applyDealTrackerFieldsFromBody(deal, body, today, deal.sales_owner_id || reqUser.user_id);
      deal.updated_at = new Date().toISOString();
    }

    const kindRaw = String(body.kind || "next_action").toLowerCase();
    let kind: SalesTaskKind = "next_action";
    let docType: "nda" | "pks" | undefined;

    if (kindRaw === "legal_nda") {
      kind = "legal_nda";
      docType = "nda";
    } else if (kindRaw === "legal_pks") {
      kind = "legal_pks";
      docType = "pks";
    } else if (kindRaw === "legal") {
      kind = "legal";
    } else if (kindRaw === "finance" || kindRaw === "finance_invoice") {
      kind = "finance";
    } else if (kindRaw === "escalation" || kindRaw === "manager_escalation") {
      kind = "escalation";
    }

    const canonicalKind = resolveCanonicalTaskKind(kind, docType, deal);
    const isTeamBroadcastKind =
      canonicalKind === "legal_nda" || canonicalKind === "legal_pks" || canonicalKind === "finance";

    // Anti-double guard for Legal NDA, Legal PKS, and Finance Invoice tasks
    if (isTeamBroadcastKind) {
      const idField = `${canonicalKind}_task_id`;
      const existingId = deal.linked_tasks?.[idField];
      const existingTask =
        (existingId && (db.tasks || []).find((t: any) => t && t.id === existingId && !t.archived)) ||
        (db.tasks || []).find(
          (t: any) => t && t.sales_deal_id === deal.id && t.sales_task_kind === canonicalKind && !t.archived
        ) ||
        null;

      if (existingTask) {
        const board =
          (db.boards || []).find((b: any) => b && b.id === existingTask.board_id) ||
          ensureDepartmentBoard(db, canonicalKind, reqUser.user_id);
        return res.json({
          created: false,
          already_assigned: true,
          invited_count: Array.isArray(existingTask.pending_assignees)
            ? existingTask.pending_assignees.filter((p: any) => p && p.status === "pending").length
            : 0,
          task: existingTask,
          board_name: board?.name || board?.department || (canonicalKind === "finance" ? "Finance" : "Legal"),
          deal: decorateSalesDeal(deal, db),
        });
      }

      // Deadline is optional when dispatching Legal (NDA/PKS) or Finance (Invoice) tasks
    }

    const rawDeadlineVal = String(body.deadline || "").trim().slice(0, 10);
    const validOptionalDeadline = rawDeadlineVal && ISO_DATE_RE.test(rawDeadlineVal) ? rawDeadlineVal : null;

    const allowedPriorities = new Set(["urgent", "high", "medium", "low"]);
    const rawPriority = String(body.priority || "").trim().toLowerCase();
    const safePriority = allowedPriorities.has(rawPriority) ? rawPriority : undefined;
    const safeNote =
      typeof body.note === "string" ? body.note.trim().slice(0, 2000) : undefined;

    let explicitIds: string[] | undefined = undefined;
    if (Array.isArray(body.assignee_ids)) {
      const humanUsers = getActiveHumanUsers(db);
      const validSet = new Set(
        humanUsers
          .map((u: any) => u?.user_id)
          .filter(
            (uid: string) =>
              Boolean(uid) &&
              (typeof deps.isHumanWorkspaceUser !== "function" || deps.isHumanWorkspaceUser(uid))
          )
      );
      const cleanedIds = Array.from(
        new Set(
          body.assignee_ids
            .map((id: any) => String(id || "").trim())
            .filter((id: string) => id && validSet.has(id))
        )
      ) as string[];
      if (canonicalKind === "escalation" && cleanedIds.length === 0) {
        return res.status(400).json({ detail: "Pilih minimal 1 penerima eskalasi yang aktif." });
      }
      if (cleanedIds.length > 0) {
        explicitIds = cleanedIds;
      }
    }

    const result = upsertSalesDealTask(deps, deal, canonicalKind, {
      title: typeof body.title === "string" ? body.title.trim().slice(0, 200) : undefined,
      deadline: isTeamBroadcastKind ? validOptionalDeadline : body.deadline,
      assigneeIds: isTeamBroadcastKind ? [] : explicitIds,
      priority: safePriority,
      note: safeNote,
      actorId: reqUser.user_id,
      docType,
      reopenIfDone: canonicalKind === "escalation",
      leaveUnassignedForBroadcast: isTeamBroadcastKind,
      allowEmptyDeadline: isTeamBroadcastKind,
    });

    if (isTeamBroadcastKind) {
      const targetKey =
        canonicalKind === "legal_nda" ? "nda" : canonicalKind === "legal_pks" ? "pks" : "invoice";
      const docObj = getSalesDocObject(deal, targetKey, true);
      if (docObj) {
        const finalDl = result.task?.deadline || "";
        docObj.deadline = finalDl;
        docObj.deadline_requested_by = finalDl ? reqUser.user_id : "";
        docObj.deadline_requested_at = finalDl ? new Date().toISOString() : "";
        docObj.deadline_negotiation = normalizeDeadlineNegotiation(
          {
            status: "none",
            original_deadline: finalDl,
            proposed_deadline: "",
            reason: "",
            history: [],
          },
          finalDl
        );
      }
    }

    let invitedCount = 0;
    let invitedNames: string[] = [];
    let escalationRecipients: Array<{ user_id: string; name: string; conversation_id: string | null }> = [];

    if (isTeamBroadcastKind) {
      const deptMemberIds = getActiveDepartmentMemberIds(db, canonicalKind);
      const sentInvites: Array<{ user_id: string; name: string }> = [];

      if (typeof deps.sendTaskAssignmentInvites === "function" && deptMemberIds.length > 0) {
        const otherMemberIds = deptMemberIds.filter((uid) => uid !== reqUser.user_id);
        if (otherMemberIds.length > 0) {
          sentInvites.push(...deps.sendTaskAssignmentInvites(result.task, otherMemberIds, reqUser));
        }
        // If actor is also a member of that department (e.g. testing or dual role), send via Circle Assistant
        if (deptMemberIds.includes(reqUser.user_id)) {
          const botActor = (db.users || []).find((u: any) => u && u.user_id === CIRCLE_BOT_ID) || {
            user_id: CIRCLE_BOT_ID,
            name: db.workspace?.assistant_name || "Asli",
            role: "assistant",
          };
          sentInvites.push(...deps.sendTaskAssignmentInvites(result.task, [reqUser.user_id], botActor));
        }
      }

      invitedCount = sentInvites.length;
      invitedNames = sentInvites.map((x) => x.name);

      if (!Array.isArray(deal.activity_logs)) deal.activity_logs = [];
      const docLabel =
        canonicalKind === "legal_nda" ? "NDA" : canonicalKind === "legal_pks" ? "PKS" : "Invoice";
      const teamLabel = canonicalKind === "finance" ? "Tim Finance" : "Tim Legal";
      const taskKey = result.task?.key || result.task?.number_str || "Task";
      const deadlineLabel = result.task?.deadline
        ? ` · Deadline: ${formatShortDateNatural(result.task.deadline)}`
        : "";
      deal.activity_logs.unshift({
        id: `act_tbcast_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
        type: "task_team_broadcast",
        text:
          invitedCount > 0
            ? `${reqUser.name || "Tim Sales"} mengirim penugasan ${docLabel} (${taskKey}${deadlineLabel}) ke ${teamLabel} (${invitedCount} anggota menerima kartu konfirmasi).`
            : `${reqUser.name || "Tim Sales"} membuat tugas ${docLabel} (${taskKey}${deadlineLabel}) di Board ${teamLabel}.`,
        task_id: result.task?.id,
        task_key: taskKey,
        actor_id: reqUser.user_id,
        actor_name: reqUser.name || "Tim Sales",
        created_at: new Date().toISOString(),
      });
      broadcast({ type: "tasks:changed", task: result.task });
    } else if (canonicalKind === "escalation") {
      const safeCustomMessage =
        typeof body.custom_message === "string" ? body.custom_message.trim().slice(0, 3000) : undefined;
      const notifyIds: string[] =
        explicitIds && explicitIds.length > 0
          ? explicitIds
          : Array.isArray(result.task?.assignee_ids)
          ? result.task.assignee_ids
          : [];
      escalationRecipients = sendDirectEscalationDm(deps, {
        deal,
        task: result.task,
        board: result.board,
        recipientIds: notifyIds,
        actorUser: reqUser,
        note: safeNote,
        customMessage: safeCustomMessage,
        created: result.created,
      });
      broadcast({ type: "tasks:changed", task: result.task });
    }

    saveDbToFile(false);
    broadcast({ type: "sales:changed", deal_id: deal.id });

    res.json({
      created: result.created,
      already_assigned: false,
      invited_count: invitedCount,
      invited_names: invitedNames,
      escalation_recipients: escalationRecipients,
      task: result.task,
      board_name: result.board?.name || result.board?.department || "Sales Pipeline",
      deal: decorateSalesDeal(deal, db),
    });
  });

  // POST /api/sales/deals/:id/review-feedback — Send 2-way comment or revision feedback for NDA, PKS, or Invoice (synced with linked Legal/Finance task card)
  app.post("/api/sales/deals/:id/review-feedback", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id && !isSalesDealTrashed(d));
    if (!deal) return res.status(404).json({ detail: "Data deal tidak ditemukan." });

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const rawTarget = String(body.target || "").trim();
    const targetMeta = resolveSalesDocTargetMeta(deal, rawTarget, true);
    if (!targetMeta || !targetMeta.docObj) {
      return res.status(400).json({ detail: "Target dokumen tidak ditemukan (gunakan nda, pks, invoice, atau ID dokumen custom)." });
    }
    const target = targetMeta.target;
    const modeRaw = String(body.mode || "revision").trim().toLowerCase();
    const mode: "comment" | "revision" = modeRaw === "comment" ? "comment" : "revision";
    const cleanText = String(body.text || "").trim();
    if (!cleanText) {
      return res.status(400).json({ detail: mode === "comment" ? "Isi komentar tidak boleh kosong." : "Isi catatan revisi tidak boleh kosong." });
    }

    const nowIso = new Date().toISOString();
    const today = todayIso();
    const canonicalKind = targetMeta.canonicalKind;
    const boardKind = targetMeta.boardKind;
    const docLabel = targetMeta.label;
    const teamLabel = targetMeta.teamLabel;
    const actorName = reqUser.name || "Tim";
    const actorAvatar = reqUser.avatar || reqUser.picture || "";
    const companyName = deal.company_name || "Klien";

    const actorBucket = resolveSalesTeamBucket(reqUser);
    const actorRoleLabel =
      actorBucket === "legal"
        ? isManagerOrLeadUser(reqUser, db)
          ? "Manager Legal"
          : "Tim Legal"
        : actorBucket === "finance"
        ? isManagerOrLeadUser(reqUser, db)
          ? "Manager Finance"
          : "Tim Finance"
        : reqUser.user_id === deal.sales_owner_id
        ? "PIC Sales"
        : actorBucket === "sales"
        ? "Tim Sales"
        : reqUser.department || reqUser.job_title || "Tim";

    // Locate linked Legal / Finance task card
    const targetTask = findLinkedTaskForSalesDoc(db, deal, target, false);

    const taskKey = targetTask ? targetTask.key || targetTask.number_str || "Task" : null;
    let commentObj: any = null;
    let reopenedFromDone = false;

    if (targetTask) {
      if (!Array.isArray(targetTask.comments)) targetTask.comments = [];
      commentObj = {
        id: `cmt_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
        user_id: reqUser.user_id,
        author_id: reqUser.user_id,
        text:
          mode === "revision"
            ? `[Revisi ${docLabel} · ${companyName}]\n${cleanText}`
            : `[Komentar ${docLabel} · ${companyName}]\n${cleanText}`,
        mention_ids: [],
        source: "sales_review_feedback",
        sales_deal_id: deal.id,
        sales_feedback_target: target,
        sales_feedback_mode: mode,
        created_at: nowIso,
      };
      targetTask.comments.push(commentObj);

      if (mode === "revision") {
        const currentApp = evaluateSalesDocApproval(deal, target, targetTask, db);
        if (!currentApp.is_fully_approved) {
          targetTask.approvals = {
            needed: 2,
            approved_by: [],
            status: "revised",
            sales_slots: { dept_manager: null, sales_pic: null },
            revised_by: reqUser.user_id,
            revised_at: nowIso,
            revision_note: cleanText,
          };
          targetTask.approval = targetTask.approvals;
          const targetBoard =
            (Array.isArray(db.boards) ? db.boards : []).find((b: any) => b && b.id === targetTask.board_id) || null;
          if (targetTask.status === "done" || targetTask.status === "in_review" || targetTask.status === "signing") {
            const reopenKey = resolveBoardStatusKey(db, targetBoard, "in_progress");
            targetTask.status = reopenKey;
            targetTask.progress = 40;
            targetTask.completed_at = null;
            targetTask.completed_by = null;
            targetTask.sales_review_approved = false;
            targetTask.deadline_compliance =
              targetTask.deadline && new Date() > new Date(targetTask.deadline) ? "Overdue" : "In Progress";
            if (!deal.linked_tasks || typeof deal.linked_tasks !== "object") deal.linked_tasks = {};
            if (!targetMeta.isCustom) {
              deal.linked_tasks[`${canonicalKind}_task_status`] = reopenKey;
              deal.linked_tasks[`${canonicalKind}_task_status_label`] = getBoardStatusLabel(db, targetBoard, reopenKey);
              deal.linked_tasks[`${canonicalKind}_task_done`] = false;
              if (canonicalKind === "legal_nda" || canonicalKind === "legal_pks") {
                deal.linked_tasks.legal_task_status = reopenKey;
                deal.linked_tasks.legal_task_done = false;
              }
            } else {
              targetMeta.docObj.task_status = reopenKey;
              targetMeta.docObj.task_status_label = getBoardStatusLabel(db, targetBoard, reopenKey);
              targetMeta.docObj.task_done = false;
            }
            reopenedFromDone = true;
          }
          if (Array.isArray(db.messages)) {
            db.messages.forEach((m: any) => {
              if (m && m.task_id === targetTask.id && m.type === "approval_card") {
                m.task = deps.slimEmbeddedTaskSnapshot ? deps.slimEmbeddedTaskSnapshot(targetTask, m) : { ...targetTask };
                m.approvals = { ...targetTask.approvals };
                broadcast({ type: "message:update", data: m });
              }
            });
          }
        }
      }

      targetTask.updated_at = nowIso;

      const taskAct = {
        id: `act_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
        type: "comment",
        user_id: reqUser.user_id,
        task_id: targetTask.id,
        task_key: taskKey || "",
        task_title: targetTask.title || "",
        text:
          mode === "comment"
            ? `menambahkan komentar ${docLabel} dari Sales Pipeline`
            : reopenedFromDone
            ? `mengirim catatan revisi ${docLabel} dari Sales Pipeline & membuka kembali tugas`
            : `mengirim catatan revisi ${docLabel} dari Sales Pipeline`,
        created_at: nowIso,
      };
      if (!Array.isArray(targetTask.activity)) targetTask.activity = [];
      targetTask.activity.unshift(taskAct);
      if (!Array.isArray(db.activity)) db.activity = [];
      db.activity.unshift(taskAct);

      broadcast({ type: "tasks:changed", task: targetTask });
      if (reopenedFromDone) broadcast({ type: "boards:changed" });
    }

    const feedbackEntry = {
      id: `sfb_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      target,
      mode,
      text: cleanText,
      author_id: reqUser.user_id,
      author_name: actorName,
      author_role_label: actorRoleLabel,
      author_avatar: actorAvatar,
      created_at: nowIso,
      task_id: targetTask?.id || null,
      task_key: taskKey,
      comment_id: commentObj?.id || null,
    };

    const docObj = targetMeta.docObj;
    if (!Array.isArray(docObj.feedback_log)) docObj.feedback_log = [];
    docObj.feedback_log.push(feedbackEntry);
    docObj.notes = cleanText;
    if (mode === "revision") {
      const currentApp = evaluateSalesDocApproval(deal, target, targetTask, db);
      if (!currentApp.is_fully_approved) {
        docObj.review_approved = false;
        docObj.approval_slots = { dept_manager: null, sales_pic: null };
      }
    }
    docObj.updated_at = today;
    if (target === "nda") {
      deal.nda_note = cleanText;
    } else if (target === "pks") {
      deal.pks_note = cleanText;
    } else if (target === "invoice") {
      deal.invoice_note = cleanText;
    }

    if (!Array.isArray(deal.activity_logs)) deal.activity_logs = [];
    deal.activity_logs.unshift({
      id: `act_sfb_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      type: mode === "comment" ? "doc_comment" : "review_feedback",
      text: `${actorName} (${actorRoleLabel}) ${mode === "comment" ? "berkomentar di" : "mengirim revisi"} ${docLabel}${taskKey ? ` (${taskKey})` : ""}: "${cleanText.slice(0, 120)}${cleanText.length > 120 ? "..." : ""}"`,
      task_id: targetTask?.id || undefined,
      task_key: taskKey || undefined,
      actor_id: reqUser.user_id,
      actor_name: actorName,
      created_at: nowIso,
    });
    deal.updated_at = nowIso;

    // Collect recipients: Sales owner/requestors + Legal/Finance PICs & active dept members
    const recipientSet = new Set<string>();
    if (deal.sales_owner_id) recipientSet.add(String(deal.sales_owner_id));
    if (deal.created_by) recipientSet.add(String(deal.created_by));
    if (targetTask) {
      if (targetTask.assignee_id) recipientSet.add(String(targetTask.assignee_id));
      if (Array.isArray(targetTask.assignee_ids)) {
        for (const uid of targetTask.assignee_ids) {
          if (uid) recipientSet.add(String(uid));
        }
      }
      if (Array.isArray(targetTask.requestor_ids)) {
        for (const uid of targetTask.requestor_ids) {
          if (uid) recipientSet.add(String(uid));
        }
      }
      if (Array.isArray(targetTask.pending_assignees)) {
        for (const p of targetTask.pending_assignees) {
          if (p && p.status === "pending" && p.user_id) recipientSet.add(String(p.user_id));
        }
      }
    }
    if (targetMeta.team === "finance") {
      if (docObj?.pic_finance_id) recipientSet.add(String(docObj.pic_finance_id));
      if (deal.invoice_tracker?.pic_finance_id) recipientSet.add(String(deal.invoice_tracker.pic_finance_id));
      if (deal.finance_pic_id) recipientSet.add(String(deal.finance_pic_id));
    } else {
      if (docObj?.pic_user_id) recipientSet.add(String(docObj.pic_user_id));
      if (deal.legal_pic_id) recipientSet.add(String(deal.legal_pic_id));
    }
    for (const uid of getActiveDepartmentMemberIds(db, boardKind)) {
      if (uid) recipientSet.add(String(uid));
    }
    recipientSet.delete(String(reqUser.user_id));

    const previewSnippet = cleanText.length > 140 ? `${cleanText.slice(0, 137)}...` : cleanText;
    const notifTitle =
      mode === "comment" ? `Komentar ${docLabel} — ${companyName}` : `Revisi ${docLabel} — ${companyName}`;
    const notifBody =
      mode === "comment"
        ? `${actorName} berkomentar pada ${docLabel} ${companyName}${taskKey ? ` (${taskKey})` : ""}: "${previewSnippet}"`
        : `${actorName} mengirim catatan revisi untuk ${docLabel} ${companyName}${taskKey ? ` (${taskKey})` : ""}: "${previewSnippet}"`;
    const notifiedIds = Array.from(recipientSet).filter(Boolean);
    for (const uid of notifiedIds) {
      const recUser = (Array.isArray(db.users) ? db.users : []).find((u: any) => u && u.user_id === uid);
      const perUserLink = canAccessSalesPipelineServer(recUser)
        ? buildDealSalesLink(deal)
        : targetTask
        ? `/tasks?task=${targetTask.id}`
        : "/tasks";
      deps.createNotification({
        user_id: uid,
        title: notifTitle,
        body: notifBody,
        type: "sales_review_feedback",
        category: canAccessSalesPipelineServer(recUser) ? "sales" : "tasks",
        actor_id: reqUser.user_id,
        task_id: targetTask?.id || undefined,
        deal_id: deal.id,
        company_name: companyName,
        link: perUserLink,
        sender: sanitizeUser(reqUser),
      });
    }

    saveDbToFile(true);
    broadcast({ type: "sales:changed", deal_id: deal.id });

    res.json({
      entry: feedbackEntry,
      deal: decorateSalesDeal(deal, db),
      task: targetTask || null,
      task_commented: Boolean(targetTask),
      task_id: targetTask?.id || null,
      task_key: taskKey,
      team_label: teamLabel,
      notified_count: notifiedIds.length,
    });
  });

  // POST /api/sales/deals/:id/review-approve — Role-gated 2-party approval (Manager Legal/Finance + PIC Sales) for NDA, PKS, Invoice, or Custom Docs
  app.post("/api/sales/deals/:id/review-approve", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id && !isSalesDealTrashed(d));
    if (!deal) return res.status(404).json({ detail: "Data deal tidak ditemukan." });

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const rawTarget = String(body.target || "").trim();
    const targetMeta = resolveSalesDocTargetMeta(deal, rawTarget, true);
    if (!targetMeta || !targetMeta.docObj) {
      return res.status(400).json({ detail: "Target approval tidak ditemukan." });
    }
    const target = targetMeta.target;
    const optionalNote = String(body.text || "").trim();
    const teamLabel = targetMeta.teamLabel;

    if (!deal.linked_tasks || typeof deal.linked_tasks !== "object") deal.linked_tasks = {};
    const targetTask = findLinkedTaskForSalesDoc(db, deal, target, false);

    const result = recordSalesDocApproval(
      {
        db,
        sanitizeUser,
        broadcast,
        createNotification: deps.createNotification,
        slimEmbeddedTaskSnapshot: deps.slimEmbeddedTaskSnapshot,
      },
      deal,
      target,
      targetTask,
      reqUser,
      optionalNote
    );

    if (!result.ok) {
      return res.status(result.statusCode || 400).json({
        detail: result.error || "Approval tidak dapat diproses.",
        approval: result.approval,
      });
    }

    saveDbToFile(true);
    broadcast({ type: "sales:changed", deal_id: deal.id });

    res.json({
      entry: result.feedbackEntry,
      approval: result.approval,
      deal: decorateSalesDeal(deal, db),
      task: result.task || null,
      task_completed: result.taskMovedToDone,
      task_moved_to_signing: result.taskMovedToSigning,
      task_id: result.task?.id || null,
      task_key: result.task ? result.task.key || result.task.number_str || "Task" : null,
      team_label: teamLabel,
      notified_count: result.notifiedIds.length,
    });
  });

  // POST /api/sales/deals/:id/documents/:target/upload — Direct multi-file + link upload with auto version tracking (v1.0, v2.0, ...) connected 2-way with Legal/Finance Task Card
  app.post("/api/sales/deals/:id/documents/:target/upload", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id && !isSalesDealTrashed(d));
    if (!deal) return res.status(404).json({ detail: "Data deal tidak ditemukan." });

    const rawTarget = String(req.params.target || "").trim();
    const targetMeta = resolveSalesDocTargetMeta(deal, rawTarget, true);
    if (!targetMeta || !targetMeta.docObj) {
      return res.status(400).json({ detail: "Target dokumen tidak ditemukan." });
    }
    const target = targetMeta.target;

    const userRole = String(reqUser.role || "").trim().toLowerCase();
    const isAdmin = userRole === "super_admin" || userRole === "workspace_admin";
    const userBucket = resolveSalesTeamBucket(reqUser);
    const isAuthorizedUploader =
      isAdmin ||
      userBucket === "sales" ||
      deal.sales_owner_id === reqUser.user_id ||
      (targetMeta.team === "finance" ? userBucket === "finance" : userBucket === "legal");

    if (!isAuthorizedUploader) {
      return res.status(403).json({
        detail:
          targetMeta.team === "finance"
            ? `Upload file & versi ${targetMeta.label} langsung di Sales Pipeline khusus untuk Tim Sales, Finance, atau Admin.`
            : `Upload file & versi ${targetMeta.label} langsung di Sales Pipeline khusus untuk Tim Sales, Legal, atau Admin.`,
      });
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const rawFiles = Array.isArray(body.files) ? body.files : [];
    const sanitizedFiles = rawFiles
      .filter((f: any) => f && typeof f === "object" && f.url)
      .slice(0, 15)
      .map((f: any) => {
        const urlStr = String(f.url || "").trim();
        const isSafeUrl = urlStr.startsWith("/api/files/") || /^https?:\/\//i.test(urlStr);
        if (!isSafeUrl) return null;
        return {
          id: f.id ? String(f.id) : undefined,
          name: String(f.name || "Dokumen").slice(0, 180),
          url: urlStr,
          content_type: String(f.content_type || f.mimetype || "application/octet-stream").slice(0, 120),
          size: Number(f.size) ? Number(f.size) : undefined,
        };
      })
      .filter(Boolean) as Array<{ id?: string; name: string; url: string; content_type: string; size?: number }>;

    const rawLink = typeof body.link_url === "string" ? body.link_url.trim().slice(0, 600) : "";
    const cleanLink = rawLink && (/^https?:\/\//i.test(rawLink) || rawLink.startsWith("/api/files/")) ? rawLink : "";
    const cleanNote = typeof body.note === "string" ? body.note.trim().slice(0, 1000) : "";

    if (sanitizedFiles.length === 0 && !cleanLink) {
      return res.status(400).json({ detail: "Lampirkan minimal 1 file dokumen atau link preview sebelum mengirim." });
    }

    const nowIso = new Date().toISOString();
    const today = todayIso();
    const canonicalKind = targetMeta.canonicalKind;
    const docLabel = targetMeta.label;
    const companyName = deal.company_name || "Klien";
    const actorName = reqUser.name || "Tim";

    // Ensure linked task card exists so uploads always connect 2-way to Legal/Finance task card
    let targetTask = findLinkedTaskForSalesDoc(db, deal, target, false);

    if (!targetTask && !targetMeta.isCustom) {
      const createdRes = upsertSalesDealTask(deps, deal, targetMeta.boardKind, {
        actorId: reqUser.user_id,
        docType: target === "pks" ? "pks" : target === "nda" ? "nda" : undefined,
        assigneeIds: [reqUser.user_id],
        preserveExistingAssignees: true,
      });
      targetTask = createdRes.task;
    }

    const taskKey = targetTask ? targetTask.key || targetTask.number_str || "Task" : null;
    const docObj = targetMeta.docObj;
    if (!Array.isArray(docObj.versions)) docObj.versions = [];

    const maxMajor = docObj.versions.reduce((max: number, v: any) => {
      const m = String(v?.version || "").match(/v(\d+)/i);
      return m ? Math.max(max, Number(m[1]) || 0) : max;
    }, 0);
    const nextVersion = `v${maxMajor + 1}.0`;

    const stampedFiles = sanitizedFiles.map((f) => ({
      ...f,
      sales_version: nextVersion,
      sales_doc_target: target,
      uploaded_by: reqUser.user_id,
      uploaded_at: nowIso,
    }));

    const versionEntry = {
      id: `sver_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      version: nextVersion,
      files: stampedFiles,
      link_url: cleanLink,
      note: cleanNote,
      uploaded_by: reqUser.user_id,
      uploaded_by_name: actorName,
      uploaded_by_avatar: reqUser.avatar || reqUser.picture || "",
      created_at: nowIso,
      task_id: targetTask?.id || null,
      task_key: taskKey,
    };
    docObj.versions.unshift(versionEntry);
    docObj.draft_version = nextVersion;
    docObj.updated_at = today;
    if (cleanLink) {
      docObj.preview_url = cleanLink;
      docObj.preview_updated_at = nowIso;
    }
    if (targetMeta.team === "legal") {
      if (target === "nda") deal.nda_draft_version = nextVersion;
      else if (target === "pks") deal.pks_draft_version = nextVersion;
      if (!docObj.status || docObj.status === "not_started" || docObj.status === "drafting") {
        docObj.status = "review";
        docObj.started_at = docObj.started_at || today;
      }
    }

    let commentObj: any = null;
    if (targetTask) {
      if (!Array.isArray(targetTask.attachments)) targetTask.attachments = [];
      for (const f of stampedFiles) {
        if (!targetTask.attachments.some((existing: any) => (f.id && existing.id === f.id) || (existing.url === f.url))) {
          targetTask.attachments.push(f);
        }
      }
      if (cleanLink) {
        targetTask.link_url = cleanLink;
      }
      const targetBoard =
        (Array.isArray(db.boards) ? db.boards : []).find((b: any) => b && b.id === targetTask.board_id) || null;
      const prevUploadTaskStatus = targetTask.status;
      if (targetTask.status !== "done" && targetTask.status !== "signing") {
        const nextRevKey = resolveBoardStatusKey(db, targetBoard, "in_review");
        const nextRevLabel = getBoardStatusLabel(db, targetBoard, nextRevKey);
        const boardNameNow = targetBoard?.name || targetBoard?.department || targetTask.department || "Board";
        targetTask.status = nextRevKey;
        targetTask.progress = Math.max(Number(targetTask.progress) || 0, 50);
        if (!deal.linked_tasks || typeof deal.linked_tasks !== "object") deal.linked_tasks = {};
        if (!targetMeta.isCustom) {
          deal.linked_tasks[`${canonicalKind}_task_status`] = nextRevKey;
          deal.linked_tasks[`${canonicalKind}_task_status_label`] = nextRevLabel;
          if (canonicalKind === "legal_nda" || canonicalKind === "legal_pks") {
            deal.linked_tasks.legal_task_status = nextRevKey;
          }
        } else {
          docObj.task_status = nextRevKey;
          docObj.task_status_label = nextRevLabel;
        }
        if (!deal.linked_tasks.board_statuses || typeof deal.linked_tasks.board_statuses !== "object") {
          deal.linked_tasks.board_statuses = {};
        }
        deal.linked_tasks.board_statuses[targetTask.id] = {
          task_id: targetTask.id,
          key: taskKey || targetTask.number_str || "",
          title: targetTask.title || "",
          status: nextRevKey,
          status_label: nextRevLabel,
          board_id: targetTask.board_id || null,
          board_name: boardNameNow,
          department: targetBoard?.department || targetTask.department || "",
          is_done: false,
          updated_at: nowIso,
        };
      }

      if (!Array.isArray(targetTask.comments)) targetTask.comments = [];
      const fileNames = stampedFiles.map((f) => f.name).join(", ");
      const summaryLines = [
        `[Upload ${docLabel} ${nextVersion} · ${companyName}]`,
        stampedFiles.length > 0 ? `File (${stampedFiles.length}): ${fileNames}` : "",
        cleanLink ? `Link: ${cleanLink}` : "",
        cleanNote ? `Catatan: ${cleanNote}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      commentObj = {
        id: `cmt_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
        user_id: reqUser.user_id,
        author_id: reqUser.user_id,
        text: summaryLines,
        attachments: stampedFiles,
        mention_ids: [],
        source: "sales_doc_upload",
        sales_deal_id: deal.id,
        sales_feedback_target: target,
        sales_version: nextVersion,
        created_at: nowIso,
      };
      targetTask.comments.push(commentObj);
      targetTask.updated_at = nowIso;

      const taskAct = {
        id: `act_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
        type: "attachment",
        user_id: reqUser.user_id,
        actor_id: reqUser.user_id,
        task_id: targetTask.id,
        task_key: taskKey || "",
        task_title: targetTask.title || "",
        action: `mengunggah ${docLabel} versi ${nextVersion} (${stampedFiles.length} file${cleanLink ? " + link" : ""}) dari Sales Pipeline`,
        created_at: nowIso,
      };
      if (!Array.isArray(targetTask.activity)) targetTask.activity = [];
      targetTask.activity.unshift(taskAct);
      if (!Array.isArray(db.activity)) db.activity = [];
      db.activity.unshift(taskAct);

      if (Array.isArray(db.messages)) {
        db.messages.forEach((m: any) => {
          if (m && m.task_id === targetTask.id && (m.type === "approval_card" || m.type === "task")) {
            m.task = deps.slimEmbeddedTaskSnapshot ? deps.slimEmbeddedTaskSnapshot(targetTask, m) : { ...targetTask };
            if (targetTask.approvals) m.approvals = { ...targetTask.approvals };
            broadcast({ type: "message:update", data: m });
          }
        });
      }

      broadcast({ type: "tasks:changed", task: targetTask });
      if (targetTask.status !== prevUploadTaskStatus) {
        broadcast({ type: "boards:changed" });
      }
    }

    const uploadRoleLabel =
      userBucket === "legal"
        ? isManagerOrLeadUser(reqUser, db)
          ? "Manager Legal"
          : "Tim Legal"
        : userBucket === "finance"
        ? isManagerOrLeadUser(reqUser, db)
          ? "Manager Finance"
          : "Tim Finance"
        : reqUser.user_id === deal.sales_owner_id
        ? "PIC Sales"
        : userBucket === "sales"
        ? "Tim Sales"
        : reqUser.department || reqUser.job_title || targetMeta.teamLabel;

    if (!Array.isArray(docObj.feedback_log)) docObj.feedback_log = [];
    docObj.feedback_log.push({
      id: `sfb_ver_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      target,
      mode: "version",
      version: nextVersion,
      text: cleanNote
        ? `Mengunggah ${docLabel} ${nextVersion}${stampedFiles.length ? ` (${stampedFiles.length} file)` : ""}: ${cleanNote}`
        : `Mengunggah ${docLabel} ${nextVersion}${stampedFiles.length ? ` (${stampedFiles.length} file)` : ""}${cleanLink ? " + link preview" : ""}`,
      attachments: stampedFiles,
      link_url: cleanLink,
      author_id: reqUser.user_id,
      author_name: actorName,
      author_role_label: uploadRoleLabel,
      author_avatar: reqUser.avatar || reqUser.picture || "",
      created_at: nowIso,
      task_id: targetTask?.id || null,
      task_key: taskKey,
      comment_id: commentObj?.id || null,
    });

    if (!Array.isArray(deal.activity_logs)) deal.activity_logs = [];
    deal.activity_logs.unshift({
      id: `act_sver_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      type: "doc_version_upload",
      text: `${actorName} mengunggah ${docLabel} versi ${nextVersion} (${stampedFiles.length} file${cleanLink ? " + link" : ""})${taskKey ? ` — sinkron ke ${taskKey}` : ""}.`,
      task_id: targetTask?.id || undefined,
      task_key: taskKey || undefined,
      actor_id: reqUser.user_id,
      actor_name: actorName,
      created_at: nowIso,
    });
    deal.updated_at = nowIso;

    // Notify Sales PIC / requestors
    const notifySet = new Set<string>();
    if (deal.sales_owner_id) notifySet.add(String(deal.sales_owner_id));
    if (deal.created_by) notifySet.add(String(deal.created_by));
    if (Array.isArray(targetTask?.requestor_ids)) {
      targetTask.requestor_ids.forEach((uid: any) => uid && notifySet.add(String(uid)));
    }
    notifySet.delete(String(reqUser.user_id));

    for (const uid of Array.from(notifySet)) {
      const recUser = (Array.isArray(db.users) ? db.users : []).find((u: any) => u && u.user_id === uid);
      deps.createNotification({
        user_id: uid,
        title: `Upload ${docLabel} ${nextVersion} — ${companyName}`,
        body: `${actorName} mengunggah draf ${docLabel} ${nextVersion} (${stampedFiles.length} file${cleanLink ? " + link" : ""}) untuk ${companyName}.`,
        type: "sales_doc_upload",
        category: canAccessSalesPipelineServer(recUser) ? "sales" : "tasks",
        actor_id: reqUser.user_id,
        task_id: targetTask?.id || undefined,
        deal_id: deal.id,
        company_name: companyName,
        link: canAccessSalesPipelineServer(recUser) ? buildDealSalesLink(deal) : targetTask ? `/tasks?task=${targetTask.id}` : "/tasks",
        sender: sanitizeUser(reqUser),
      });
    }

    saveDbToFile(true);
    broadcast({ type: "sales:changed", deal_id: deal.id });

    res.json({
      version: versionEntry,
      deal: decorateSalesDeal(deal, db),
      task: targetTask || null,
    });
  });

  // POST /api/sales/deals/:id/documents/:target/remove-file — Retract/remove an attached NDA/PKS/Invoice/Custom file and sync 2-way with linked Task Card
  app.post("/api/sales/deals/:id/documents/:target/remove-file", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id && !isSalesDealTrashed(d));
    if (!deal) return res.status(404).json({ detail: "Data deal tidak ditemukan." });

    const rawTarget = String(req.params.target || "").trim();
    const targetMeta = resolveSalesDocTargetMeta(deal, rawTarget, true);
    if (!targetMeta || !targetMeta.docObj) {
      return res.status(400).json({ detail: "Target dokumen tidak ditemukan." });
    }
    const target = targetMeta.target;

    const userRole = String(reqUser.role || "").trim().toLowerCase();
    const isAdmin = userRole === "super_admin" || userRole === "workspace_admin";
    const userBucket = resolveSalesTeamBucket(reqUser);
    const isAuthorized =
      isAdmin ||
      userBucket === "sales" ||
      deal.sales_owner_id === reqUser.user_id ||
      (targetMeta.team === "finance" ? userBucket === "finance" : userBucket === "legal");

    if (!isAuthorized) {
      return res.status(403).json({
        detail:
          targetMeta.team === "finance"
            ? `Menarik file ${targetMeta.label} khusus untuk Tim Sales, Finance, atau Admin.`
            : `Menarik file ${targetMeta.label} khusus untuk Tim Sales, Legal, atau Admin.`,
      });
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const fileId = String(body.file_id || "").trim();
    const fileUrlStr = String(body.file_url || "").trim();
    const fallbackName = String(body.file_name || "").trim();

    if (!fileId && !fileUrlStr) {
      return res.status(400).json({ detail: "Parameter file yang akan ditarik tidak valid." });
    }

    const matchesFile = (f: any) => {
      if (!f || typeof f !== "object") return false;
      if (fileId && f.id && String(f.id) === fileId) return true;
      if (fileUrlStr && f.url && String(f.url) === fileUrlStr) return true;
      return false;
    };

    const nowIso = new Date().toISOString();
    const today = todayIso();
    const docObj = targetMeta.docObj;
    const docLabel = targetMeta.label;
    const actorName = reqUser.name || "Tim";
    const targetTask = findLinkedTaskForSalesDoc(db, deal, target, false);
    const taskKey = targetTask ? targetTask.key || targetTask.number_str || "Task" : null;

    let removedCount = 0;
    let removedFileName = fallbackName;

    // 1. Remove from docObj.versions[].files & clean empty versions
    if (Array.isArray(docObj.versions)) {
      const nextVersions: any[] = [];
      for (const v of docObj.versions) {
        if (!v || typeof v !== "object") continue;
        const origFiles = Array.isArray(v.files) ? v.files : [];
        const keptFiles = origFiles.filter((f: any) => {
          if (matchesFile(f)) {
            removedCount++;
            if (!removedFileName && f?.name) removedFileName = String(f.name);
            return false;
          }
          return true;
        });
        const hasLink = Boolean(String(v.link_url || "").trim());
        if (keptFiles.length > 0 || hasLink) {
          nextVersions.push({ ...v, files: keptFiles });
        }
      }
      docObj.versions = nextVersions;
    }

    // 2. Remove from legacy deal.<target>_attachments if present
    const legacyAttKey = !targetMeta.isCustom ? `${target}_attachments` : "";
    if (legacyAttKey && Array.isArray(deal[legacyAttKey])) {
      deal[legacyAttKey] = deal[legacyAttKey].filter((f: any) => {
        if (matchesFile(f)) {
          removedCount++;
          if (!removedFileName && f?.name) removedFileName = String(f.name);
          return false;
        }
        return true;
      });
    }

    // 3. Remove from linked Legal/Finance Task Card attachments (2-way sync)
    if (targetTask && Array.isArray(targetTask.attachments)) {
      const beforeLen = targetTask.attachments.length;
      targetTask.attachments = targetTask.attachments.filter((f: any) => {
        if (matchesFile(f)) {
          if (!removedFileName && f?.name) removedFileName = String(f.name);
          return false;
        }
        return true;
      });
      if (targetTask.attachments.length < beforeLen) {
        removedCount += beforeLen - targetTask.attachments.length;
        targetTask.updated_at = nowIso;

        const taskAct = {
          id: `act_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
          type: "attachment",
          user_id: reqUser.user_id,
          actor_id: reqUser.user_id,
          task_id: targetTask.id,
          task_key: taskKey || "",
          task_title: targetTask.title || "",
          action: `menarik file "${removedFileName || "Dokumen"}" dari ${docLabel} melalui Sales Pipeline`,
          created_at: nowIso,
        };
        if (!Array.isArray(targetTask.activity)) targetTask.activity = [];
        targetTask.activity.unshift(taskAct);
        if (!Array.isArray(db.activity)) db.activity = [];
        db.activity.unshift(taskAct);

        if (Array.isArray(db.messages)) {
          db.messages.forEach((m: any) => {
            if (m && m.task_id === targetTask.id && (m.type === "approval_card" || m.type === "task")) {
              m.task = deps.slimEmbeddedTaskSnapshot ? deps.slimEmbeddedTaskSnapshot(targetTask, m) : { ...targetTask };
              if (targetTask.approvals) m.approvals = { ...targetTask.approvals };
              broadcast({ type: "message:update", data: m });
            }
          });
        }
        broadcast({ type: "tasks:changed", task: targetTask });
      }
    }

    if (removedCount === 0) {
      return res.status(404).json({ detail: "File lampiran tidak ditemukan atau sudah ditarik." });
    }

    // Refresh latest draft_version from remaining versions
    const latestVer = Array.isArray(docObj.versions) && docObj.versions[0]?.version ? docObj.versions[0].version : "v1.0";
    docObj.draft_version = latestVer;
    docObj.updated_at = today;
    if (target === "nda") deal.nda_draft_version = latestVer;
    else if (target === "pks") deal.pks_draft_version = latestVer;

    const cleanFileName = removedFileName || "Dokumen";
    if (!Array.isArray(docObj.feedback_log)) docObj.feedback_log = [];
    docObj.feedback_log.push({
      id: `sfb_rm_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      target,
      mode: "comment",
      text: `Menarik file lampiran "${cleanFileName}" dari dokumen ${docLabel}.`,
      author_id: reqUser.user_id,
      author_name: actorName,
      author_avatar: reqUser.avatar || reqUser.picture || "",
      created_at: nowIso,
      task_id: targetTask?.id || null,
      task_key: taskKey,
    });

    if (!Array.isArray(deal.activity_logs)) deal.activity_logs = [];
    deal.activity_logs.unshift({
      id: `act_srm_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      type: "doc_file_removed",
      text: `${actorName} menarik file "${cleanFileName}" dari ${docLabel}${taskKey ? ` (tersinkron ke ${taskKey})` : ""}.`,
      task_id: targetTask?.id || undefined,
      task_key: taskKey || undefined,
      actor_id: reqUser.user_id,
      actor_name: actorName,
      created_at: nowIso,
    });
    deal.updated_at = nowIso;

    saveDbToFile(true);
    broadcast({ type: "sales:changed", deal_id: deal.id });

    res.json({
      success: true,
      removed_name: cleanFileName,
      deal: decorateSalesDeal(deal, db),
      task: targetTask || null,
    });
  });

  // POST /api/sales/deals/:id/documents/:target/share-approval — Send approval card for NDA/PKS/Invoice/Custom Docs to a selectable Group or DM
  app.post("/api/sales/deals/:id/documents/:target/share-approval", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id && !isSalesDealTrashed(d));
    if (!deal) return res.status(404).json({ detail: "Data deal tidak ditemukan." });

    const rawTarget = String(req.params.target || "").trim();
    const targetMeta = resolveSalesDocTargetMeta(deal, rawTarget, true);
    if (!targetMeta || !targetMeta.docObj) {
      return res.status(400).json({ detail: "Target dokumen tidak ditemukan." });
    }
    const target = targetMeta.target;
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const conversationId = typeof body.conversation_id === "string" ? body.conversation_id.trim() : "";
    const recipientUserId = typeof body.recipient_user_id === "string" ? body.recipient_user_id.trim() : "";

    if (!conversationId && !recipientUserId) {
      return res.status(400).json({ detail: "Pilih grup atau penerima terlebih dahulu." });
    }
    if (typeof deps.shareTaskToConversation !== "function") {
      return res.status(500).json({ detail: "Layanan kirim approval grup belum tersedia." });
    }

    const docLabel = targetMeta.label;
    let targetTask = findLinkedTaskForSalesDoc(db, deal, target, false);

    if (!targetTask && !targetMeta.isCustom) {
      const createdRes = upsertSalesDealTask(deps, deal, targetMeta.boardKind, {
        actorId: reqUser.user_id,
        docType: target === "pks" ? "pks" : target === "nda" ? "nda" : undefined,
        preserveExistingAssignees: true,
      });
      targetTask = createdRes.task;
    }
    if (!targetTask) {
      return res.status(400).json({ detail: `Task untuk ${docLabel} belum ditemukan.` });
    }

    // Preserve sales slot metadata and latest document attachments/link on task before sharing
    const curEval = evaluateSalesDocApproval(deal, target, targetTask, db);
    const docObj = targetMeta.docObj;
    if (!targetTask.link_url && docObj.preview_url) {
      targetTask.link_url = docObj.preview_url;
    }
    if (!Array.isArray(targetTask.attachments)) targetTask.attachments = [];
    const latestVerFiles =
      Array.isArray(docObj.versions) && docObj.versions.length > 0 && Array.isArray(docObj.versions[0]?.files)
        ? docObj.versions[0].files
        : [];
    const legacyDealFiles = !targetMeta.isCustom && Array.isArray(deal[`${target}_attachments`]) ? deal[`${target}_attachments`] : [];
    const seedFiles = latestVerFiles.length > 0 ? latestVerFiles : legacyDealFiles.slice(-1);
    for (const f of seedFiles) {
      if (f && (f.id || f.url) && !targetTask.attachments.some((ex: any) => (f.id && ex.id === f.id) || (f.url && ex.url === f.url))) {
        targetTask.attachments.push(f);
      }
    }
    targetTask.approvals = {
      needed: 2,
      approved_by: curEval.approved_by,
      status: curEval.status,
      sales_slots: docObj.approval_slots || {
        dept_manager: curEval.slot1_approved
          ? { user_id: curEval.slot1_by, user_name: curEval.slot1_by_name, approved_at: curEval.slot1_at }
          : null,
        sales_pic: curEval.slot2_approved
          ? { user_id: curEval.slot2_by, user_name: curEval.slot2_by_name, approved_at: curEval.slot2_at }
          : null,
      },
      revised_by: targetTask.approvals?.revised_by || null,
      revision_note: targetTask.approvals?.revision_note || "",
    };
    targetTask.approval = targetTask.approvals;

    const latestVersionLabel =
      (Array.isArray(docObj.versions) && docObj.versions.length > 0 && docObj.versions[0]?.version) ||
      seedFiles[0]?.sales_version ||
      docObj.draft_version ||
      "";
    const shareRes = deps.shareTaskToConversation(targetTask, reqUser, {
      conversation_id: conversationId || undefined,
      recipient_user_id: recipientUserId || undefined,
      shared_version: String(latestVersionLabel || ""),
      shared_attachments: seedFiles,
      shared_link_url: docObj.preview_url || targetTask.link_url || "",
    });

    const convName = shareRes.conversation?.name || "Chat";
    const taskKey = targetTask.key || targetTask.number_str || "Task";
    const nowIso = new Date().toISOString();
    const today = todayIso();

    if (targetMeta.team === "legal") {
      if (!docObj.status || docObj.status === "not_started" || docObj.status === "drafting") {
        docObj.status = "review";
        docObj.started_at = docObj.started_at || today;
        docObj.updated_at = today;
      }
    }

    if (!Array.isArray(deal.activity_logs)) deal.activity_logs = [];
    deal.activity_logs.unshift({
      id: `act_sshare_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      type: "doc_approval_shared",
      text: `${reqUser.name || "Tim"} mengirim permintaan approval ${docLabel} (${taskKey}) ke ${convName}.`,
      task_id: targetTask.id,
      task_key: taskKey,
      actor_id: reqUser.user_id,
      actor_name: reqUser.name || "Tim",
      created_at: nowIso,
    });
    deal.updated_at = nowIso;

    saveDbToFile(true);
    broadcast({ type: "sales:changed", deal_id: deal.id });

    res.json({
      success: true,
      deal: decorateSalesDeal(deal, db),
      task: shareRes.task,
      message: shareRes.message,
      conversation_name: convName,
    });
  });

  // POST /api/sales/deals/:id/gmail/threads — Search user's Gmail threads matching client email/company
  app.post("/api/sales/deals/:id/gmail/threads", async (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id && !isSalesDealTrashed(d));
    if (!deal) return res.status(404).json({ detail: "Data deal tidak ditemukan." });

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const gmailToken =
      (typeof body.gmail_access_token === "string" && body.gmail_access_token.trim()) ||
      String(req.headers["x-gmail-token"] || "").trim();
    if (!gmailToken) {
      return res.status(401).json({
        detail: "Hubungkan akun Gmail terlebih dahulu untuk melihat daftar thread email.",
        gmail_auth_expired: true,
      });
    }

    const rawQuery = typeof body.query === "string" ? body.query.trim() : "";
    const clientEmail = String(deal.client_pic_email || "").trim();
    const companyWords = String(deal.company_name || "")
      .replace(/^(pt|cv|tbk|yayasan)\b\.?\s*/i, "")
      .trim();
    const queryUsed = rawQuery || clientEmail || companyWords || "";
    const maxResults = Math.min(20, Math.max(5, Number(body.max_results || 12) || 12));

    try {
      const profileRes = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
        headers: { Authorization: `Bearer ${gmailToken}` },
      });
      if (profileRes.status === 401 || profileRes.status === 403) {
        const errJson: any = await profileRes.json().catch(() => ({}));
        return res.status(profileRes.status).json({
          detail: errJson?.error?.message || "Izin membaca Gmail diperlukan. Silakan hubungkan ulang Gmail.",
          gmail_auth_expired: true,
        });
      }
      const profileData: any = profileRes.ok ? await profileRes.json().catch(() => ({})) : {};
      const accountEmail = String(profileData?.emailAddress || "").trim();

      const listParams = new URLSearchParams({ maxResults: String(maxResults) });
      if (queryUsed) listParams.set("q", queryUsed);
      const listRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/threads?${listParams.toString()}`,
        { headers: { Authorization: `Bearer ${gmailToken}` } }
      );
      if (!listRes.ok) {
        const errJson: any = await listRes.json().catch(() => ({}));
        if (listRes.status === 401 || listRes.status === 403) {
          return res.status(listRes.status).json({
            detail: errJson?.error?.message || "Sesi atau izin membaca Gmail tidak mencukupi.",
            gmail_auth_expired: true,
          });
        }
        return res.status(502).json({
          detail: errJson?.error?.message || `Gagal memuat thread Gmail (HTTP ${listRes.status})`,
        });
      }

      const listData: any = await listRes.json();
      const threadStubs = Array.isArray(listData?.threads) ? listData.threads.slice(0, 12) : [];
      const detailed = await Promise.all(
        threadStubs.map((st: any) =>
          fetchGmailThreadMetadata(gmailToken, String(st.id)).catch(() => null)
        )
      );
      const threads = detailed.filter(Boolean);

      res.json({
        success: true,
        account_email: accountEmail,
        query_used: queryUsed,
        threads,
      });
    } catch (err: any) {
      if (err?.status === 401 || err?.status === 403) {
        return res.status(err.status).json({
          detail: err?.message || "Sesi Gmail berakhir, silakan autentikasi ulang.",
          gmail_auth_expired: true,
        });
      }
      res.status(502).json({ detail: err?.message || "Gagal mengambil daftar thread Gmail." });
    }
  });

  // POST /api/sales/deals/:id/email-thread/link — Save linked Gmail thread on deal
  app.post("/api/sales/deals/:id/email-thread/link", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id && !isSalesDealTrashed(d));
    if (!deal) return res.status(404).json({ detail: "Data deal tidak ditemukan." });

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const nowIso = new Date().toISOString();
    const linked = normalizeSalesEmailThread({
      ...body,
      linked_by: reqUser.user_id,
      linked_by_name: reqUser.name || "Tim Sales",
      linked_at: nowIso,
    });
    if (!linked) {
      return res.status(400).json({ detail: "thread_id Gmail tidak valid." });
    }

    deal.email_thread = linked;
    if (!Array.isArray(deal.activity_logs)) deal.activity_logs = [];
    deal.activity_logs.unshift({
      id: `act_gth_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      type: "email_thread_linked",
      text: `${reqUser.name || "Tim Sales"} menautkan thread email awal "${linked.subject || "(Tanpa Subjek)"}" (${linked.message_count} email).`,
      actor_id: reqUser.user_id,
      actor_name: reqUser.name || "Tim Sales",
      created_at: nowIso,
    });
    deal.updated_at = nowIso;

    saveDbToFile(true);
    broadcast({ type: "sales:changed", deal_id: deal.id });

    res.json({
      success: true,
      deal: decorateSalesDeal(deal, db),
      email_thread: linked,
    });
  });

  // DELETE /api/sales/deals/:id/email-thread — Unlink Gmail thread from deal
  app.delete("/api/sales/deals/:id/email-thread", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id && !isSalesDealTrashed(d));
    if (!deal) return res.status(404).json({ detail: "Data deal tidak ditemukan." });

    deal.email_thread = null;
    deal.updated_at = new Date().toISOString();
    saveDbToFile(true);
    broadcast({ type: "sales:changed", deal_id: deal.id });

    res.json({
      success: true,
      deal: decorateSalesDeal(deal, db),
    });
  });

  // POST /api/sales/deals/:id/documents/:target/send-gmail — Send approved NDA/PKS/Invoice via Gmail (replying in thread if linked)
  app.post("/api/sales/deals/:id/documents/:target/send-gmail", async (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id && !isSalesDealTrashed(d));
    if (!deal) return res.status(404).json({ detail: "Data deal tidak ditemukan." });

    const rawTarget = String(req.params.target || "").trim();
    const targetMeta = resolveSalesDocTargetMeta(deal, rawTarget, true);
    if (!targetMeta || !targetMeta.docObj) {
      return res.status(400).json({ detail: "Target dokumen tidak ditemukan." });
    }
    const target = targetMeta.target;
    const docLabel = targetMeta.label;
    const linkedTask = findLinkedTaskForSalesDoc(db, deal, target, false);
    const approvalEval = evaluateSalesDocApproval(deal, target, linkedTask, db);
    if (!approvalEval.is_fully_approved) {
      return res.status(403).json({
        detail: `Dokumen ${docLabel} belum mendapat approval lengkap 2/2 (${approvalEval.slot1_label} & ${approvalEval.slot2_label}).`,
      });
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const gmailToken =
      (typeof body.gmail_access_token === "string" && body.gmail_access_token.trim()) ||
      String(req.headers["x-gmail-token"] || "").trim();
    if (!gmailToken) {
      return res.status(401).json({
        detail: "Autentikasi Gmail diperlukan untuk mengirim email.",
        gmail_auth_expired: true,
      });
    }

    const toEmail = stripEmailHeaderVal(body.to_email || deal.client_pic_email);
    if (!toEmail || !toEmail.includes("@")) {
      return res.status(400).json({ detail: "Alamat email PIC klien tidak valid." });
    }
    const ccEmail = stripEmailHeaderVal(body.cc_email || "");

    const useThread = body.reply_in_thread !== false;
    let threadId = useThread ? stripEmailHeaderVal(body.thread_id || deal.email_thread?.thread_id) : "";
    let inReplyTo = useThread ? stripEmailHeaderVal(body.in_reply_to || deal.email_thread?.last_message_id) : "";
    let references = useThread ? stripEmailHeaderVal(body.references || deal.email_thread?.references) : "";
    let baseSubject = stripEmailHeaderVal(body.subject || "");
    let latestThreadMeta: any = null;

    if (threadId) {
      try {
        latestThreadMeta = await fetchGmailThreadMetadata(gmailToken, threadId);
        if (latestThreadMeta.last_message_id) {
          inReplyTo = latestThreadMeta.last_message_id;
        }
        if (latestThreadMeta.references) {
          references = latestThreadMeta.references;
        }
        if (!baseSubject && latestThreadMeta.subject) {
          baseSubject = latestThreadMeta.subject;
        }
      } catch (err: any) {
        if (err?.status === 401 || err?.status === 403) {
          return res.status(err.status).json({
            detail: err?.message || "Sesi Gmail berakhir, silakan autentikasi ulang.",
            gmail_auth_expired: true,
          });
        }
        // If Gmail thread lookup fails with 404 (deleted thread), fall back cleanly to fresh send
        if (err?.status === 404) {
          threadId = "";
          inReplyTo = "";
          references = "";
        }
      }
    }

    if (!baseSubject) {
      baseSubject = `Pengiriman ${docLabel} — ${deal.company_name || "Klien"}`;
    }
    if (threadId && !/^re:/i.test(baseSubject)) {
      baseSubject = `Re: ${baseSubject}`;
    }

    const messageText = String(body.body || "").trim();
    if (!messageText) {
      return res.status(400).json({ detail: "Isi pesan email tidak boleh kosong." });
    }
    const htmlBody = `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; font-size: 14px; line-height: 1.6; color: #1e293b;">${escapeHtml(
      messageText
    ).replace(/\n/g, "<br/>")}</div>`;

    // Resolve uploaded document files (latest version only unless explicit attachment_ids requested)
    const docObj = targetMeta.docObj;
    const versionsList = Array.isArray(docObj.versions) ? [...docObj.versions] : [];
    const parseVerScore = (vStr: unknown) => {
      const m = String(vStr || "").match(/v?(\d+)(?:\.(\d+))?/i);
      if (!m) return 0;
      return (Number(m[1]) || 0) * 1000 + (Number(m[2]) || 0);
    };
    versionsList.sort((a: any, b: any) => {
      const diff = parseVerScore(b?.version) - parseVerScore(a?.version);
      if (diff !== 0) return diff;
      return String(b?.created_at || "").localeCompare(String(a?.created_at || ""));
    });
    const latestVerObj = versionsList[0] || null;
    const latestVerTag = String(latestVerObj?.version || "").trim();
    const latestVerFiles = Array.isArray(latestVerObj?.files) ? latestVerObj.files : [];
    const allVersionFiles = versionsList.flatMap((v: any) => (Array.isArray(v?.files) ? v.files : []));
    const dealAtts = Array.isArray(docObj.attachments) ? docObj.attachments : [];
    const taskAtts = Array.isArray(linkedTask?.attachments) ? linkedTask.attachments : [];
    const requestedIds = Array.isArray(body.attachment_ids)
      ? body.attachment_ids.map((x: any) => String(x || "").trim()).filter(Boolean)
      : null;

    const candidateAtts = requestedIds
      ? [...allVersionFiles, ...dealAtts, ...taskAtts]
      : latestVerObj
      ? [
          ...latestVerFiles,
          ...[...dealAtts, ...taskAtts].filter((a: any) => {
            const av = String(a?.sales_version || "").trim();
            return latestVerTag && av === latestVerTag;
          }),
        ]
      : [...dealAtts, ...taskAtts];

    const allAttsMap = new Map<string, any>();
    for (const a of candidateAtts) {
      if (!a) continue;
      const key = String(a.id || a.url || a.name || "");
      if (key && !allAttsMap.has(key)) allAttsMap.set(key, a);
    }
    const attachFiles = body.attach_files !== false;
    const emailAttachments: Array<{ filename: string; mimetype: string; buffer: Buffer }> = [];

    if (attachFiles && typeof deps.resolveFileBuffer === "function") {
      let totalBytes = 0;
      const MAX_TOTAL_BYTES = 15 * 1024 * 1024;
      for (const att of allAttsMap.values()) {
        const urlMatch = String(att.url || "").match(/\/api\/files\/([^/?#]+)/);
        const attId = String(att.id || (urlMatch ? urlMatch[1] : "") || "").trim();
        if (!attId) continue;
        if (requestedIds && !requestedIds.includes(attId)) continue;
        const resolved = await deps.resolveFileBuffer(attId).catch(() => null);
        if (!resolved || !Buffer.isBuffer(resolved.buffer)) continue;
        if (totalBytes + resolved.buffer.length > MAX_TOTAL_BYTES) continue;
        totalBytes += resolved.buffer.length;
        emailAttachments.push({
          filename: att.name || resolved.name || `${docLabel}.pdf`,
          mimetype: att.mime || att.content_type || resolved.mimetype || "application/octet-stream",
          buffer: resolved.buffer,
        });
      }
    }

    const rawMime = buildSalesMimeEmail({
      to: toEmail,
      cc: ccEmail,
      subject: baseSubject,
      textBody: messageText,
      htmlBody,
      inReplyTo,
      references,
      attachments: emailAttachments,
    });

    try {
      const sendPayload: Record<string, any> = { raw: rawMime };
      if (threadId) sendPayload.threadId = threadId;

      const gRes = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${gmailToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(sendPayload),
      });

      if (!gRes.ok) {
        const errJson: any = await gRes.json().catch(() => ({}));
        const errMsgText = errJson?.error?.message || `Gmail API HTTP ${gRes.status}`;
        if (gRes.status === 401 || gRes.status === 403) {
          return res.status(gRes.status).json({
            detail: errMsgText,
            gmail_auth_expired: true,
          });
        }
        return res.status(502).json({ detail: errMsgText || "Gagal mengirim email melalui Gmail." });
      }

      const sentData: any = await gRes.json().catch(() => ({}));
      const resultingThreadId = String(sentData?.threadId || threadId || "").trim();
      const nowIso = new Date().toISOString();
      const today = todayIso();

      // Update deal.email_thread so future stages (PKS / Invoice) seamlessly continue the same thread
      if (resultingThreadId) {
        let refreshedMeta: any = null;
        try {
          refreshedMeta = await fetchGmailThreadMetadata(gmailToken, resultingThreadId);
        } catch {}
        const sameExistingThread = Boolean(
          deal.email_thread?.thread_id && deal.email_thread.thread_id === resultingThreadId
        );
        deal.email_thread = normalizeSalesEmailThread({
          ...(sameExistingThread ? deal.email_thread || {} : {}),
          ...(latestThreadMeta || {}),
          ...(refreshedMeta || {}),
          thread_id: resultingThreadId,
          subject:
            refreshedMeta?.subject ||
            latestThreadMeta?.subject ||
            (sameExistingThread ? deal.email_thread?.subject : "") ||
            baseSubject,
          account_email: stripEmailHeaderVal(
            body.account_email ||
              (sameExistingThread ? deal.email_thread?.account_email : "") ||
              reqUser.email
          ),
          linked_by: (sameExistingThread && deal.email_thread?.linked_by) || reqUser.user_id,
          linked_by_name:
            (sameExistingThread && deal.email_thread?.linked_by_name) || reqUser.name || "Tim Sales",
          linked_at: (sameExistingThread && deal.email_thread?.linked_at) || nowIso,
        });
      }

      if (targetMeta.team === "legal") {
        docObj.position = "client";
        docObj.updated_at = today;
        if (!docObj.status || docObj.status === "not_started" || docObj.status === "drafting" || docObj.status === "review") {
          docObj.status = "sent_to_client";
        }
        if (target === "nda") {
          deal.nda_position = "client";
          deal.nda_status = docObj.status;
        } else if (target === "pks") {
          deal.pks_position = "client";
          deal.pks_status = docObj.status;
        }
      } else if (targetMeta.team === "finance") {
        if (!docObj.status || docObj.status === "not_sent") {
          docObj.status = "sent";
          if (target === "invoice") deal.invoice_status = "sent";
        }
        if (!docObj.sent_date) {
          docObj.sent_date = today;
          if (target === "invoice") deal.invoice_sent_date = today;
        }
        docObj.updated_at = today;
      }

      const draftVer = docObj.draft_version || "";
      const attNote = emailAttachments.length > 0 ? ` + ${emailAttachments.length} lampiran file` : "";
      const ccNote = ccEmail ? ` (CC: ${ccEmail})` : "";
      const threadNote = threadId ? " (Balas Thread Gmail)" : " (Email Baru Gmail)";

      if (!Array.isArray(deal.activity_logs)) deal.activity_logs = [];
      deal.activity_logs.unshift({
        id: `act_gmail_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
        type: "doc_sent",
        text: `${reqUser.name || "Tim Sales"} mengirim ${docLabel}${draftVer ? ` (${draftVer})` : ""} ke ${toEmail}${ccNote} via Gmail${threadNote}${attNote}.`,
        actor_id: reqUser.user_id,
        actor_name: reqUser.name || "Tim Sales",
        created_at: nowIso,
      });
      deal.last_contact_at = today;
      deal.updated_at = nowIso;

      saveDbToFile(true);
      broadcast({ type: "sales:changed", deal_id: deal.id });

      res.json({
        success: true,
        deal: decorateSalesDeal(deal, db),
        message_id: sentData?.id || "",
        thread_id: resultingThreadId,
        replied_in_thread: Boolean(threadId),
        attached_count: emailAttachments.length,
      });
    } catch (err: any) {
      res.status(502).json({ detail: err?.message || "Gagal menghubungi Gmail API." });
    }
  });

  // POST /api/sales/deals/:id/documents/:target/deadline-negotiation — Propose, Accept, or Reject deadline negotiation between Legal/Finance & Sales
  app.post("/api/sales/deals/:id/documents/:target/deadline-negotiation", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id && !isSalesDealTrashed(d));
    if (!deal) return res.status(404).json({ detail: "Data deal tidak ditemukan." });

    const targetMeta = resolveSalesDocTargetMeta(deal, String(req.params.target || "").trim(), true);
    if (!targetMeta || !targetMeta.docObj) {
      return res.status(404).json({ detail: "Dokumen tidak ditemukan." });
    }
    const docObj = targetMeta.docObj;
    const linkedTask = findLinkedTaskForSalesDoc(db, deal, targetMeta.target, false);
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const action = String(body.action || "").trim().toLowerCase();
    if (!["propose", "accept", "reject"].includes(action)) {
      return res.status(400).json({ detail: "Aksi negosiasi deadline harus berupa propose, accept, atau reject." });
    }

    const nowIso = new Date().toISOString();
    const actorId = String(reqUser.user_id || "");
    const actorName = reqUser.name || "Tim";
    const actorAvatar = reqUser.avatar || reqUser.picture || "";
    const actorRole = String(reqUser.role || "").toLowerCase();
    const isAdmin = actorRole === "super_admin" || actorRole === "workspace_admin";
    const actorBucket = resolveSalesTeamBucket(reqUser);
    const isTeamMember = actorBucket === targetMeta.team || isAdmin;
    const isTaskAssignee = Boolean(
      linkedTask &&
        ((Array.isArray(linkedTask.assignee_ids) && linkedTask.assignee_ids.includes(actorId)) ||
          linkedTask.assignee_id === actorId)
    );
    const isSalesSide =
      isAdmin ||
      actorBucket === "sales" ||
      actorId === String(deal.sales_owner_id || "") ||
      actorId === String(deal.created_by || "");

    const curDeadline = String(docObj.deadline || linkedTask?.deadline || "").slice(0, 10);
    const prevNego = normalizeDeadlineNegotiation(docObj.deadline_negotiation, curDeadline);
    const history = Array.isArray(prevNego.history) ? [...prevNego.history] : [];
    const docLabel = targetMeta.label;
    const companyName = deal.company_name || "Klien";
    const taskKey = linkedTask ? linkedTask.key || linkedTask.number_str || "Task" : null;

    let feedbackText = "";
    let notifTitle = "";
    let notifBody = "";
    const recipientSet = new Set<string>();

    if (action === "propose") {
      if (!isTeamMember && !isTaskAssignee) {
        return res.status(403).json({
          detail: `Usulan negosiasi deadline ${docLabel} hanya dapat diajukan oleh ${targetMeta.teamLabel} atau Admin.`,
        });
      }
      const proposedDate = String(body.proposed_deadline || "").trim().slice(0, 10);
      const reason = String(body.reason || "").trim().slice(0, 500);
      if (!proposedDate || !ISO_DATE_RE.test(proposedDate)) {
        return res.status(400).json({ detail: "Pilih tanggal usulan deadline baru terlebih dahulu." });
      }
      if (!reason) {
        return res.status(400).json({ detail: "Tulis alasan negosiasi deadline agar tim Sales mudah mempertimbangkan." });
      }
      history.push({
        id: `dneg_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
        action: "propose",
        from_deadline: curDeadline,
        to_deadline: proposedDate,
        note: reason,
        actor_id: actorId,
        actor_name: actorName,
        created_at: nowIso,
      });
      docObj.deadline_negotiation = {
        status: "proposed",
        original_deadline: curDeadline || proposedDate,
        proposed_deadline: proposedDate,
        reason,
        proposed_by: actorId,
        proposed_by_name: actorName,
        proposed_at: nowIso,
        resolved_by: null,
        resolved_by_name: "",
        resolved_at: null,
        counter_note: "",
        history,
      };
      feedbackText = `[Nego Deadline] Mengusulkan perubahan deadline ${docLabel} dari ${formatShortDateNatural(curDeadline)} ke ${formatShortDateNatural(proposedDate)}. Alasan: ${reason}`;
      notifTitle = `Usulan Nego Deadline ${docLabel} — ${companyName}`;
      notifBody = `${actorName} (${targetMeta.teamLabel}) mengusulkan deadline baru ${formatShortDateNatural(proposedDate)} untuk ${docLabel} ${companyName}. Alasan: "${reason.slice(0, 120)}"`;
      if (deal.sales_owner_id) recipientSet.add(String(deal.sales_owner_id));
      if (deal.created_by) recipientSet.add(String(deal.created_by));
      if (Array.isArray(linkedTask?.requestor_ids)) {
        linkedTask.requestor_ids.forEach((uid: any) => uid && recipientSet.add(String(uid)));
      }
    } else if (action === "accept") {
      if (!isSalesSide) {
        return res.status(403).json({
          detail: "Persetujuan negosiasi deadline hanya dapat dilakukan oleh Tim Sales atau Admin.",
        });
      }
      if (prevNego.status !== "proposed" || !prevNego.proposed_deadline || !ISO_DATE_RE.test(prevNego.proposed_deadline)) {
        return res.status(400).json({ detail: "Tidak ada usulan negosiasi deadline aktif untuk disetujui." });
      }
      const agreedDeadline = prevNego.proposed_deadline;
      const note = String(body.note || "").trim().slice(0, 400);
      docObj.deadline = agreedDeadline;
      if (linkedTask) {
        linkedTask.deadline = agreedDeadline;
        linkedTask.deadline_compliance =
          linkedTask.status === "done"
            ? linkedTask.completed_at && new Date(linkedTask.completed_at) > new Date(agreedDeadline)
              ? "Overdue"
              : "On time"
            : new Date() > new Date(agreedDeadline)
            ? "Overdue"
            : "In Progress";
        linkedTask.updated_at = nowIso;
      }
      history.push({
        id: `dneg_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
        action: "accept",
        from_deadline: curDeadline,
        to_deadline: agreedDeadline,
        note,
        actor_id: actorId,
        actor_name: actorName,
        created_at: nowIso,
      });
      docObj.deadline_negotiation = {
        ...prevNego,
        status: "accepted",
        resolved_by: actorId,
        resolved_by_name: actorName,
        resolved_at: nowIso,
        counter_note: note,
        history,
      };
      feedbackText = `[Deadline Disepakati] ${actorName} menyetujui usulan deadline baru ${docLabel}: ${formatShortDateNatural(agreedDeadline)}${note ? `. Catatan: ${note}` : ""}`;
      notifTitle = `Deadline ${docLabel} Disepakati — ${companyName}`;
      notifBody = `${actorName} menyetujui deadline baru ${formatShortDateNatural(agreedDeadline)} untuk ${docLabel} ${companyName}.`;
      if (prevNego.proposed_by) recipientSet.add(String(prevNego.proposed_by));
      for (const uid of getActiveDepartmentMemberIds(db, targetMeta.boardKind)) {
        if (uid) recipientSet.add(String(uid));
      }
    } else if (action === "reject") {
      if (!isSalesSide) {
        return res.status(403).json({
          detail: "Keputusan negosiasi deadline hanya dapat dilakukan oleh Tim Sales atau Admin.",
        });
      }
      if (prevNego.status !== "proposed") {
        return res.status(400).json({ detail: "Tidak ada usulan negosiasi deadline aktif untuk ditolak." });
      }
      const counterDeadlineRaw = String(body.counter_deadline || "").trim().slice(0, 10);
      const hasCounter = Boolean(counterDeadlineRaw && ISO_DATE_RE.test(counterDeadlineRaw));
      const note = String(body.note || "").trim().slice(0, 400);
      const finalDeadline = hasCounter ? counterDeadlineRaw : prevNego.original_deadline || curDeadline;
      if (hasCounter) {
        docObj.deadline = finalDeadline;
        if (linkedTask) {
          linkedTask.deadline = finalDeadline;
          linkedTask.deadline_compliance =
            linkedTask.status === "done"
              ? linkedTask.completed_at && new Date(linkedTask.completed_at) > new Date(finalDeadline)
                ? "Overdue"
                : "On time"
              : new Date() > new Date(finalDeadline)
              ? "Overdue"
              : "In Progress";
          linkedTask.updated_at = nowIso;
        }
      }
      history.push({
        id: `dneg_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
        action: "reject",
        from_deadline: prevNego.proposed_deadline,
        to_deadline: finalDeadline,
        note,
        actor_id: actorId,
        actor_name: actorName,
        created_at: nowIso,
      });
      docObj.deadline_negotiation = {
        ...prevNego,
        status: "rejected",
        resolved_by: actorId,
        resolved_by_name: actorName,
        resolved_at: nowIso,
        counter_note: note,
        history,
      };
      feedbackText = hasCounter
        ? `[Nego Deadline · Usul Balik] ${actorName} menetapkan deadline alternatif ${docLabel}: ${formatShortDateNatural(finalDeadline)}${note ? `. Catatan: ${note}` : ""}`
        : `[Nego Deadline Ditolak] ${actorName} mempertahankan deadline ${docLabel}: ${formatShortDateNatural(finalDeadline)}${note ? `. Alasan: ${note}` : ""}`;
      notifTitle = `Respon Nego Deadline ${docLabel} — ${companyName}`;
      notifBody = feedbackText;
      if (prevNego.proposed_by) recipientSet.add(String(prevNego.proposed_by));
      for (const uid of getActiveDepartmentMemberIds(db, targetMeta.boardKind)) {
        if (uid) recipientSet.add(String(uid));
      }
    }

    let commentObj: any = null;
    if (linkedTask) {
      if (!Array.isArray(linkedTask.comments)) linkedTask.comments = [];
      commentObj = {
        id: `cmt_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
        user_id: actorId,
        author_id: actorId,
        text: feedbackText,
        mention_ids: [],
        source: "sales_review_feedback",
        sales_deal_id: deal.id,
        sales_feedback_target: targetMeta.target,
        sales_feedback_mode: "deadline_nego",
        created_at: nowIso,
      };
      linkedTask.comments.push(commentObj);
      linkedTask.updated_at = nowIso;
      if (Array.isArray(db.messages)) {
        db.messages.forEach((m: any) => {
          if (m && m.task_id === linkedTask.id && (m.type === "approval_card" || m.type === "task")) {
            m.task = deps.slimEmbeddedTaskSnapshot ? deps.slimEmbeddedTaskSnapshot(linkedTask, m) : { ...linkedTask };
            broadcast({ type: "message:update", data: m });
          }
        });
      }
      broadcast({ type: "tasks:changed", task: linkedTask });
    }

    if (!Array.isArray(docObj.feedback_log)) docObj.feedback_log = [];
    docObj.feedback_log.push({
      id: `sfb_dn_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      target: targetMeta.target,
      mode: "comment",
      text: feedbackText,
      author_id: actorId,
      author_name: actorName,
      author_avatar: actorAvatar,
      created_at: nowIso,
      task_id: linkedTask?.id || null,
      task_key: taskKey,
      comment_id: commentObj?.id || null,
    });

    if (!Array.isArray(deal.activity_logs)) deal.activity_logs = [];
    deal.activity_logs.unshift({
      id: `act_dneg_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      type: "deadline_negotiation",
      text: feedbackText,
      task_id: linkedTask?.id || undefined,
      task_key: taskKey || undefined,
      actor_id: actorId,
      actor_name: actorName,
      created_at: nowIso,
    });
    deal.updated_at = nowIso;

    recipientSet.delete(actorId);
    for (const uid of Array.from(recipientSet)) {
      const recUser = (Array.isArray(db.users) ? db.users : []).find((u: any) => u && u.user_id === uid);
      deps.createNotification({
        user_id: uid,
        title: notifTitle,
        body: notifBody,
        type: "sales_deadline_negotiation",
        category: canAccessSalesPipelineServer(recUser) ? "sales" : "tasks",
        actor_id: actorId,
        task_id: linkedTask?.id || undefined,
        deal_id: deal.id,
        company_name: companyName,
        link: canAccessSalesPipelineServer(recUser) ? buildDealSalesLink(deal) : linkedTask ? `/tasks?task=${linkedTask.id}` : "/tasks",
        sender: sanitizeUser(reqUser),
      });
    }

    saveDbToFile(true);
    broadcast({ type: "sales:changed", deal_id: deal.id });

    res.json({
      success: true,
      deadline: docObj.deadline || linkedTask?.deadline || "",
      deadline_negotiation: docObj.deadline_negotiation,
      task: linkedTask || null,
      deal: decorateSalesDeal(deal, db),
    });
  });

  // POST /api/sales/deals/:id/custom-documents — Request a custom Legal or Finance document (with mandatory deadline & linked Task Card)
  app.post("/api/sales/deals/:id/custom-documents", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id && !isSalesDealTrashed(d));
    if (!deal) return res.status(404).json({ detail: "Data deal tidak ditemukan." });

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const teamRaw = String(body.team || "legal").trim().toLowerCase();
    const team: "legal" | "finance" = teamRaw === "finance" ? "finance" : "legal";
    const title = String(body.title || "").trim().slice(0, 120);
    if (title.length < 2) {
      return res.status(400).json({ detail: "Masukkan nama dokumen yang ingin direquest (minimal 2 karakter)." });
    }
    const deadlineRaw = String(body.deadline || "").trim().slice(0, 10);
    const validDeadline = deadlineRaw && ISO_DATE_RE.test(deadlineRaw) ? deadlineRaw : "";
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 1200) : "";
    const allowedPriorities = new Set(["urgent", "high", "medium", "low"]);
    const safePriority = allowedPriorities.has(String(body.priority || "").toLowerCase())
      ? String(body.priority).toLowerCase()
      : "high";

    const nowIso = new Date().toISOString();
    const today = todayIso();
    const customId = `cdoc_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
    const boardKind: "legal_pks" | "finance" = team === "finance" ? "finance" : "legal_pks";
    const canonicalKind = team === "finance" ? "finance_custom" : "legal_custom";
    const teamLabel = team === "finance" ? "Tim Finance" : "Tim Legal";
    const board = ensureDepartmentBoard(db, boardKind, reqUser.user_id || deal.sales_owner_id || "user_admin1");
    const { number, key } = nextTaskKeyAndNumber(db);
    const requestorId = deal.sales_owner_id || reqUser.user_id || "user_admin1";
    const companyEsc = escapeHtml(deal.company_name || "Klien");
    const titleEsc = escapeHtml(title);
    const clientPicEsc = escapeHtml(deal.client_pic_name || "-");
    const noteEsc = note ? escapeHtml(note) : "";
    const deadlineBriefStr = validDeadline
      ? `Target Deadline: <strong>${escapeHtml(formatShortDateNatural(validDeadline))}</strong> · `
      : "";
    const descHtml = [
      `<p><strong>Permintaan Dokumen ${team === "finance" ? "Finance" : "Legal"} Custom: ${titleEsc} — ${companyEsc}</strong></p>`,
      `<p>Perusahaan Klien: <strong>${companyEsc}</strong> · PIC Klien: <strong>${clientPicEsc}</strong></p>`,
      `<p>${deadlineBriefStr}PIC Sales: <strong>${escapeHtml(reqUser.name || "Tim Sales")}</strong></p>`,
      noteEsc ? `<p><strong>Instruksi / Catatan Request:</strong> ${noteEsc}</p>` : "",
    ]
      .filter(Boolean)
      .join("");

    const ts = Date.now();
    const checkpoints =
      team === "finance"
        ? [
            { id: `cp_1_${ts}`, title: `Siapkan & verifikasi dokumen ${title} untuk ${deal.company_name}`, done: false },
            { id: `cp_2_${ts}`, title: `Approval 2/2 (Manager Finance & PIC Sales) lalu kirim ke klien`, done: false },
          ]
        : [
            { id: `cp_1_${ts}`, title: `Susun / review draf ${title} untuk ${deal.company_name}`, done: false },
            { id: `cp_2_${ts}`, title: `Approval 2/2 (Manager Legal & PIC Sales) untuk masuk tahap Signing`, done: false },
            { id: `cp_3_${ts}`, title: `Finalisasi tanda tangan ${title} lalu pindahkan ke Done`, done: false },
          ];

    const newTask: any = {
      id: `task_sales_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      number,
      key,
      number_str: key,
      board_id: board.id,
      title: `Request ${title} — ${deal.company_name}`,
      description: descHtml,
      status: resolveBoardStatusKey(db, board, "todo"),
      priority: safePriority,
      deadline: validDeadline || null,
      assignee_ids: [],
      assignee_id: null,
      requestor_id: requestorId,
      requestor_ids: [requestorId],
      creator_id: reqUser.user_id || requestorId,
      department: board.department || (team === "finance" ? "Finance" : "Legal"),
      label_ids: [],
      checkpoints,
      progress: 0,
      completed_at: null,
      completed_by: null,
      deadline_compliance: validDeadline && new Date() > new Date(validDeadline) ? "Overdue" : "In Progress",
      sales_deal_id: deal.id,
      sales_task_kind: canonicalKind,
      sales_custom_doc_id: customId,
      sales_doc_label: title,
      created_at: nowIso,
      updated_at: nowIso,
    };
    if (!Array.isArray(db.tasks)) db.tasks = [];
    db.tasks.unshift(newTask);

    const statusLabelNow = getBoardStatusLabel(db, board, newTask.status);
    const boardNameNow = board?.name || board?.department || (team === "finance" ? "Finance" : "Legal");

    const newCustomDoc: any = {
      id: customId,
      team,
      title,
      status: team === "finance" ? "not_sent" : "not_started",
      draft_version: "v1.0",
      position: "internal",
      notes: note,
      deadline: validDeadline,
      deadline_requested_by: validDeadline ? reqUser.user_id : "",
      deadline_requested_at: validDeadline ? nowIso : "",
      deadline_negotiation: normalizeDeadlineNegotiation(
        {
          status: "none",
          original_deadline: validDeadline,
          proposed_deadline: "",
          reason: "",
          history: [],
        },
        validDeadline
      ),
      preview_url: "",
      versions: [],
      feedback_log: [],
      approval_slots: { dept_manager: null, sales_pic: null },
      review_approved: false,
      task_id: newTask.id,
      task_key: newTask.key,
      task_status: newTask.status,
      task_status_label: statusLabelNow,
      task_done: false,
      created_by: reqUser.user_id,
      created_by_name: reqUser.name || "Tim Sales",
      created_at: nowIso,
      updated_at: today,
    };
    if (!Array.isArray(deal.custom_documents)) deal.custom_documents = [];
    deal.custom_documents.push(newCustomDoc);

    if (!deal.linked_tasks || typeof deal.linked_tasks !== "object") deal.linked_tasks = {};
    if (!deal.linked_tasks.board_statuses || typeof deal.linked_tasks.board_statuses !== "object") {
      deal.linked_tasks.board_statuses = {};
    }
    deal.linked_tasks.board_statuses[newTask.id] = {
      task_id: newTask.id,
      key: newTask.key,
      title: newTask.title,
      status: newTask.status,
      status_label: statusLabelNow,
      board_id: board.id,
      board_name: boardNameNow,
      department: board.department || "",
      is_done: false,
      updated_at: nowIso,
    };

    // Broadcast invites to Legal / Finance team members
    const deptMemberIds = getActiveDepartmentMemberIds(db, boardKind);
    const sentInvites: Array<{ user_id: string; name: string }> = [];
    if (typeof deps.sendTaskAssignmentInvites === "function" && deptMemberIds.length > 0) {
      const otherIds = deptMemberIds.filter((uid) => uid !== reqUser.user_id);
      if (otherIds.length > 0) {
        sentInvites.push(...deps.sendTaskAssignmentInvites(newTask, otherIds, reqUser));
      }
      if (deptMemberIds.includes(reqUser.user_id)) {
        const botActor = (db.users || []).find((u: any) => u && u.user_id === CIRCLE_BOT_ID) || {
          user_id: CIRCLE_BOT_ID,
          name: db.workspace?.assistant_name || "Asli",
          role: "assistant",
        };
        sentInvites.push(...deps.sendTaskAssignmentInvites(newTask, [reqUser.user_id], botActor));
      }
    }

    const dlActSuffix = validDeadline ? ` · Deadline: ${formatShortDateNatural(validDeadline)}` : "";
    if (!Array.isArray(deal.activity_logs)) deal.activity_logs = [];
    deal.activity_logs.unshift({
      id: `act_cdoc_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      type: "custom_doc_requested",
      text: `${reqUser.name || "Tim Sales"} mengirim request dokumen ${title} (${newTask.key}${dlActSuffix}) ke ${teamLabel}${sentInvites.length > 0 ? ` (${sentInvites.length} anggota menerima kartu konfirmasi)` : ""}.`,
      task_id: newTask.id,
      task_key: newTask.key,
      actor_id: reqUser.user_id,
      actor_name: reqUser.name || "Tim Sales",
      created_at: nowIso,
    });
    deal.updated_at = nowIso;

    saveDbToFile(true);
    broadcast({ type: "tasks:changed", task: newTask });
    broadcast({ type: "boards:changed" });
    broadcast({ type: "sales:changed", deal_id: deal.id });

    res.status(201).json({
      success: true,
      custom_document: newCustomDoc,
      task: newTask,
      invited_count: sentInvites.length,
      invited_names: sentInvites.map((x) => x.name),
      board_name: boardNameNow,
      deal: decorateSalesDeal(deal, db),
    });
  });

  // PATCH /api/sales/deals/:id/custom-documents/:docId — Update custom Legal/Finance document metadata (status, version, position, notes, title)
  app.patch("/api/sales/deals/:id/custom-documents/:docId", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id && !isSalesDealTrashed(d));
    if (!deal) return res.status(404).json({ detail: "Data deal tidak ditemukan." });

    const cdoc = (Array.isArray(deal.custom_documents) ? deal.custom_documents : []).find(
      (c: any) => c && c.id === req.params.docId
    );
    if (!cdoc) return res.status(404).json({ detail: "Dokumen custom tidak ditemukan." });

    const body = req.body && typeof req.body === "object" ? req.body : {};
    if (typeof body.title === "string" && body.title.trim().length >= 2) {
      cdoc.title = body.title.trim().slice(0, 120);
      const linkedTask = findLinkedTaskForSalesDoc(db, deal, cdoc.id, false);
      if (linkedTask) {
        linkedTask.title = `Request ${cdoc.title} — ${deal.company_name}`;
        linkedTask.sales_doc_label = cdoc.title;
        linkedTask.updated_at = new Date().toISOString();
        broadcast({ type: "tasks:changed", task: linkedTask });
      }
    }
    if (typeof body.status === "string" && body.status.trim()) {
      cdoc.status = body.status.trim();
    }
    if (typeof body.draft_version === "string" && body.draft_version.trim()) {
      cdoc.draft_version = body.draft_version.trim().slice(0, 40);
    }
    if (typeof body.position === "string" && body.position.trim()) {
      cdoc.position = body.position.trim();
    }
    if (typeof body.notes === "string") {
      cdoc.notes = body.notes.trim().slice(0, 2000);
    }
    cdoc.updated_at = todayIso();
    deal.updated_at = new Date().toISOString();

    saveDbToFile(true);
    broadcast({ type: "sales:changed", deal_id: deal.id });
    res.json({ success: true, custom_document: cdoc, deal: decorateSalesDeal(deal, db) });
  });

  // DELETE /api/sales/deals/:id/custom-documents/:docId — Remove a custom Legal/Finance document request
  app.delete("/api/sales/deals/:id/custom-documents/:docId", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id && !isSalesDealTrashed(d));
    if (!deal) return res.status(404).json({ detail: "Data deal tidak ditemukan." });
    if (!Array.isArray(deal.custom_documents)) deal.custom_documents = [];

    const idx = deal.custom_documents.findIndex((c: any) => c && c.id === req.params.docId);
    if (idx === -1) return res.status(404).json({ detail: "Dokumen custom tidak ditemukan." });

    const [removed] = deal.custom_documents.splice(idx, 1);
    const linkedTask = removed?.task_id
      ? (Array.isArray(db.tasks) ? db.tasks : []).find((t: any) => t && t.id === removed.task_id)
      : null;
    if (linkedTask) {
      linkedTask.archived = true;
      linkedTask.updated_at = new Date().toISOString();
      broadcast({ type: "tasks:changed", task: linkedTask });
      broadcast({ type: "boards:changed" });
    }
    if (!Array.isArray(deal.activity_logs)) deal.activity_logs = [];
    deal.activity_logs.unshift({
      id: `act_cdel_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      type: "custom_doc_deleted",
      text: `${reqUser.name || "Tim"} menghapus request dokumen custom "${removed?.title || "Dokumen"}".`,
      actor_id: reqUser.user_id,
      actor_name: reqUser.name || "Tim",
      created_at: new Date().toISOString(),
    });
    deal.updated_at = new Date().toISOString();

    saveDbToFile(true);
    broadcast({ type: "sales:changed", deal_id: deal.id });
    res.json({ success: true, deal: decorateSalesDeal(deal, db) });
  });

  // PATCH /api/sales/settings — Update customizable reminder days & stage aging SLA scoped per pipeline_id
  app.patch("/api/sales/settings", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const requestedPipe = String(body.pipeline_id || req.query?.pipeline_id || "default").trim();
    const pipeCheck = resolveAuthorizedPipelineId(db, reqUser, requestedPipe);
    if (pipeCheck.forbiddenRequested) {
      return res.status(403).json({
        detail: "Anda tidak memiliki izin akses untuk mengubah pengaturan Sales Pipeline ini.",
      });
    }
    const targetPipeId = pipeCheck.pipelineId;
    const cur = getSalesSettingsForPipeline(db, targetPipeId);

    if (body.stage_max_days && typeof body.stage_max_days === "object") {
      const nextMap: Record<string, number> = { ...cur.stage_max_days };
      for (const [k, v] of Object.entries(body.stage_max_days)) {
        const num = Math.max(1, Math.min(180, Math.round(Number(v) || 7)));
        nextMap[k] = num;
      }
      cur.stage_max_days = nextMap;
    }

    const rawLeadDays = Array.isArray(body.lead_followup_days)
      ? body.lead_followup_days
      : Array.isArray(body.lead_no_reply_days)
        ? body.lead_no_reply_days
        : null;
    if (rawLeadDays) {
      const parsed: number[] = rawLeadDays
        .map((n: any) => Math.max(1, Math.min(90, Math.round(Number(n) || 0))))
        .filter((n: number) => n > 0);
      if (parsed.length > 0) {
        cur.lead_followup_days = Array.from(new Set<number>(parsed)).sort((a: number, b: number) => a - b);
        cur.lead_no_reply_days = cur.lead_followup_days;
      }
    }

    const rawNurtureDay = body.auto_nurture_after_days ?? body.lead_auto_nurture_day;
    if (rawNurtureDay !== undefined) {
      cur.auto_nurture_after_days = Math.max(2, Math.min(120, Math.round(Number(rawNurtureDay) || 10)));
      cur.lead_auto_nurture_day = cur.auto_nurture_after_days;
    }
    if (body.legal_reminder_interval_days !== undefined) {
      cur.legal_reminder_interval_days = Math.max(
        1,
        Math.min(30, Math.round(Number(body.legal_reminder_interval_days) || 3))
      );
    }
    const rawNdaEsc = body.nda_escalation_days ?? body.nda_escalate_day;
    if (rawNdaEsc !== undefined) {
      cur.nda_escalation_days = Math.max(2, Math.min(60, Math.round(Number(rawNdaEsc) || 10)));
      cur.nda_escalate_day = cur.nda_escalation_days;
    }
    if (body.pks_escalate_day !== undefined) {
      cur.pks_escalate_day = Math.max(2, Math.min(60, Math.round(Number(body.pks_escalate_day) || 14)));
    }
    if (Array.isArray(body.proposal_followup_days)) {
      const parsed: number[] = body.proposal_followup_days
        .map((n: any) => Math.max(1, Math.min(90, Math.round(Number(n) || 0))))
        .filter((n: number) => n > 0);
      if (parsed.length > 0) {
        cur.proposal_followup_days = Array.from(new Set<number>(parsed)).sort((a: number, b: number) => a - b);
      }
    }
    if (
      (body.invoice_reminder_days && typeof body.invoice_reminder_days === "object") ||
      body.invoice_remind_before_days !== undefined ||
      body.invoice_overdue_finance_day !== undefined ||
      body.invoice_overdue_sales_day !== undefined ||
      body.invoice_overdue_manager_day !== undefined
    ) {
      const invObj = body.invoice_reminder_days || {};
      cur.invoice_reminder_days = {
        ...cur.invoice_reminder_days,
        before_due: Math.max(
          1,
          Math.min(60, Math.round(Number(invObj.before_due ?? body.invoice_remind_before_days ?? 7)))
        ),
        on_due: 0,
        finance_overdue: Math.max(
          1,
          Math.min(60, Math.round(Number(invObj.finance_overdue ?? body.invoice_overdue_finance_day ?? 3)))
        ),
        sales_overdue: Math.max(
          1,
          Math.min(90, Math.round(Number(invObj.sales_overdue ?? body.invoice_overdue_sales_day ?? 7)))
        ),
        manager_escalation: Math.max(
          2,
          Math.min(120, Math.round(Number(invObj.manager_escalation ?? body.invoice_overdue_manager_day ?? 14)))
        ),
      };
      cur.invoice_remind_before_days = cur.invoice_reminder_days.before_due;
      cur.invoice_overdue_finance_day = cur.invoice_reminder_days.finance_overdue;
      cur.invoice_overdue_sales_day = cur.invoice_reminder_days.sales_overdue;
      cur.invoice_overdue_manager_day = cur.invoice_reminder_days.manager_escalation;
    }
    if (
      (body.client_cycle_days && typeof body.client_cycle_days === "object") ||
      body.client_checkin_days !== undefined ||
      body.client_upsell_days !== undefined ||
      body.closed_lost_recheck_days !== undefined ||
      Array.isArray(body.client_renewal_days)
    ) {
      const cycObj = body.client_cycle_days || {};
      const rawRenewals = Array.isArray(cycObj.renewal_milestones)
        ? cycObj.renewal_milestones
        : Array.isArray(body.client_renewal_days)
          ? body.client_renewal_days
          : cur.client_cycle_days?.renewal_milestones || [90, 60, 30];
      cur.client_cycle_days = {
        ...cur.client_cycle_days,
        checkin: Math.max(7, Math.min(180, Math.round(Number(cycObj.checkin ?? body.client_checkin_days ?? 30)))),
        upsell: Math.max(14, Math.min(365, Math.round(Number(cycObj.upsell ?? body.client_upsell_days ?? 60)))),
        lost_recheck: Math.max(
          14,
          Math.min(365, Math.round(Number(cycObj.lost_recheck ?? body.closed_lost_recheck_days ?? 90)))
        ),
        renewal_milestones: rawRenewals
          .map((n: any) => Math.max(7, Math.min(365, Math.round(Number(n) || 30))))
          .sort((a: number, b: number) => b - a),
      };
      cur.client_checkin_days = cur.client_cycle_days.checkin;
      cur.client_upsell_days = cur.client_cycle_days.upsell;
      cur.closed_lost_recheck_days = cur.client_cycle_days.lost_recheck;
      cur.client_renewal_days = cur.client_cycle_days.renewal_milestones;
    }
    const rawInApp = body.in_app_notif_enabled ?? body.send_in_app_notif;
    if (rawInApp !== undefined) {
      cur.in_app_notif_enabled = Boolean(rawInApp);
      cur.send_in_app_notif = Boolean(rawInApp);
    }
    const rawDm = body.assistant_dm_enabled ?? body.send_assistant_dm;
    if (rawDm !== undefined) {
      cur.assistant_dm_enabled = Boolean(rawDm);
      cur.send_assistant_dm = Boolean(rawDm);
    }
    const rawAutoTasks = body.auto_create_sales_tasks ?? body.auto_create_task_from_next_action;
    if (rawAutoTasks !== undefined) {
      cur.auto_create_sales_tasks = Boolean(rawAutoTasks);
      cur.auto_create_task_from_next_action = Boolean(rawAutoTasks);
    }
    if (body.auto_escalate_task_to_manager !== undefined) {
      cur.auto_escalate_task_to_manager = Boolean(body.auto_escalate_task_to_manager);
    }

    if (body.auto_report_schedule && typeof body.auto_report_schedule === "object") {
      const sched = body.auto_report_schedule;
      const curSched = cur.auto_report_schedule || DEFAULT_SALES_SETTINGS.auto_report_schedule;
      const freqRaw = String(sched.frequency || curSched.frequency || "weekly").toLowerCase();
      const frequency = ["daily", "weekly", "monthly"].includes(freqRaw)
        ? (freqRaw as "daily" | "weekly" | "monthly")
        : "weekly";
      const recipientIds = Array.isArray(sched.recipient_ids)
        ? Array.from(new Set(sched.recipient_ids.map((id: any) => String(id || "").trim()).filter(Boolean)))
        : curSched.recipient_ids || [];
      const inc = sched.include_sections && typeof sched.include_sections === "object" ? sched.include_sections : {};
      cur.auto_report_schedule = {
        ...curSched,
        enabled: sched.enabled !== undefined ? Boolean(sched.enabled) : Boolean(curSched.enabled),
        frequency,
        day_of_week: Math.max(0, Math.min(6, Math.round(Number(sched.day_of_week ?? curSched.day_of_week ?? 1)))),
        day_of_month: Math.max(1, Math.min(28, Math.round(Number(sched.day_of_month ?? curSched.day_of_month ?? 1)))),
        time_of_day: /^\d{2}:\d{2}$/.test(String(sched.time_of_day || ""))
          ? String(sched.time_of_day)
          : curSched.time_of_day || "09:00",
        recipient_ids: recipientIds,
        include_sections: {
          kpi_summary:
            inc.kpi_summary !== undefined
              ? Boolean(inc.kpi_summary)
              : curSched.include_sections?.kpi_summary !== false,
          bottlenecks:
            inc.bottlenecks !== undefined
              ? Boolean(inc.bottlenecks)
              : curSched.include_sections?.bottlenecks !== false,
          legal_queue:
            inc.legal_queue !== undefined
              ? Boolean(inc.legal_queue)
              : curSched.include_sections?.legal_queue !== false,
          overdue_invoices:
            inc.overdue_invoices !== undefined
              ? Boolean(inc.overdue_invoices)
              : curSched.include_sections?.overdue_invoices !== false,
          client_lifecycle:
            inc.client_lifecycle !== undefined
              ? Boolean(inc.client_lifecycle)
              : curSched.include_sections?.client_lifecycle !== false,
        },
        custom_note:
          sched.custom_note !== undefined
            ? String(sched.custom_note || "").trim()
            : String(curSched.custom_note || ""),
      };
    }

    cur.updated_at = new Date().toISOString();
    if (!db.sales_pipeline_settings || typeof db.sales_pipeline_settings !== "object") {
      db.sales_pipeline_settings = {};
    }
    db.sales_pipeline_settings[targetPipeId] = cur;
    if (targetPipeId === "default") {
      db.sales_settings = cur;
    }
    saveDbToFile(false);
    broadcast({ type: "sales:changed" });

    res.json({ pipeline_id: targetPipeId, settings: cur, ...cur });
  });

  // POST /api/sales/reports/send — Send executive Sales Pipeline report immediately to selected Atasan / recipients (and optionally save schedule)
  app.post("/api/sales/reports/send", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const reqPipeId = body.pipeline_id ? String(body.pipeline_id).trim() : undefined;
    const pipeCheck = resolveAuthorizedPipelineId(db, reqUser, reqPipeId);
    if (pipeCheck.forbiddenRequested) {
      return res.status(403).json({
        detail: "Anda tidak memiliki izin akses untuk mengirim laporan Sales Pipeline ini.",
      });
    }
    const targetPipeId = pipeCheck.pipelineId;
    const cur = getSalesSettingsForPipeline(db, targetPipeId);

    // Optional schedule update alongside send
    if (body.auto_report_schedule && typeof body.auto_report_schedule === "object") {
      const sched = body.auto_report_schedule;
      const curSched = cur.auto_report_schedule || DEFAULT_SALES_SETTINGS.auto_report_schedule;
      const freqRaw = String(sched.frequency || curSched.frequency || "weekly").toLowerCase();
      const frequency = ["daily", "weekly", "monthly"].includes(freqRaw)
        ? (freqRaw as "daily" | "weekly" | "monthly")
        : "weekly";
      const recipientIds = Array.isArray(sched.recipient_ids)
        ? Array.from(new Set(sched.recipient_ids.map((id: any) => String(id || "").trim()).filter(Boolean)))
        : curSched.recipient_ids || [];
      const inc = sched.include_sections && typeof sched.include_sections === "object" ? sched.include_sections : {};
      cur.auto_report_schedule = {
        ...curSched,
        enabled: sched.enabled !== undefined ? Boolean(sched.enabled) : Boolean(curSched.enabled),
        frequency,
        day_of_week: Math.max(0, Math.min(6, Math.round(Number(sched.day_of_week ?? curSched.day_of_week ?? 1)))),
        day_of_month: Math.max(1, Math.min(28, Math.round(Number(sched.day_of_month ?? curSched.day_of_month ?? 1)))),
        time_of_day: /^\d{2}:\d{2}$/.test(String(sched.time_of_day || ""))
          ? String(sched.time_of_day)
          : curSched.time_of_day || "09:00",
        recipient_ids: recipientIds,
        include_sections: {
          kpi_summary:
            inc.kpi_summary !== undefined
              ? Boolean(inc.kpi_summary)
              : curSched.include_sections?.kpi_summary !== false,
          bottlenecks:
            inc.bottlenecks !== undefined
              ? Boolean(inc.bottlenecks)
              : curSched.include_sections?.bottlenecks !== false,
          legal_queue:
            inc.legal_queue !== undefined
              ? Boolean(inc.legal_queue)
              : curSched.include_sections?.legal_queue !== false,
          overdue_invoices:
            inc.overdue_invoices !== undefined
              ? Boolean(inc.overdue_invoices)
              : curSched.include_sections?.overdue_invoices !== false,
          client_lifecycle:
            inc.client_lifecycle !== undefined
              ? Boolean(inc.client_lifecycle)
              : curSched.include_sections?.client_lifecycle !== false,
        },
        custom_note:
          sched.custom_note !== undefined
            ? String(sched.custom_note || "").trim()
            : String(curSched.custom_note || ""),
      };
    }

    const rawRecipients = Array.isArray(body.recipient_ids)
      ? body.recipient_ids
      : cur.auto_report_schedule?.recipient_ids || [];
    let recipientIds: string[] = Array.from(
      new Set(rawRecipients.map((id: any) => String(id || "").trim()).filter(Boolean))
    );
    if (recipientIds.length === 0) {
      recipientIds = (db.users || [])
        .filter((u: any) => {
          if (!u || u.is_bot || u.role === "assistant" || u.status === "suspended" || u.status === "deleted") return false;
          const c = classifyUserSalesRole(u, db);
          return c.persona === "leader" || c.persona === "admin";
        })
        .map((u: any) => u.user_id);
    }
    if (recipientIds.length === 0) {
      return res.status(400).json({ detail: "Pilih minimal 1 penerima laporan (Pimpinan / Manajemen)." });
    }

    const includeSections =
      body.include_sections && typeof body.include_sections === "object"
        ? body.include_sections
        : cur.auto_report_schedule?.include_sections || DEFAULT_SALES_SETTINGS.auto_report_schedule.include_sections;
    const customNote =
      body.custom_note !== undefined
        ? String(body.custom_note || "").trim()
        : String(cur.auto_report_schedule?.custom_note || "");

    const sentResult = dispatchExecutiveSalesReport(deps, {
      recipientIds,
      includeSections,
      customNote,
      senderName: reqUser.name || "Tim Sales",
      isScheduled: false,
      pipelineId: targetPipeId,
    });

    if (cur.auto_report_schedule) {
      cur.auto_report_schedule.last_sent_at = new Date().toISOString();
    }
    if (!db.sales_pipeline_settings || typeof db.sales_pipeline_settings !== "object") {
      db.sales_pipeline_settings = {};
    }
    db.sales_pipeline_settings[targetPipeId] = cur;
    if (targetPipeId === "default") {
      db.sales_settings = cur;
    }
    saveDbToFile(false);
    broadcast({ type: "sales:changed" });

    res.json({
      success: true,
      sent_count: sentResult.sent_count,
      recipient_ids: sentResult.recipient_ids,
      report: sentResult.report,
      settings: cur,
    });
  });

  // POST /api/sales/reminders/run — Trigger immediate reminder & bottleneck check (with optional deal_id / pipeline_id)
  app.post("/api/sales/reminders/run", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    const { reqUser } = auth;
    const targetDealId = req.body?.deal_id ? String(req.body.deal_id) : undefined;
    const reqPipeId = req.body?.pipeline_id ? String(req.body.pipeline_id).trim() : undefined;
    if (reqPipeId) {
      const pipeCheck = resolveAuthorizedPipelineId(db, reqUser, reqPipeId);
      if (pipeCheck.forbiddenRequested) {
        return res.status(403).json({
          detail: "Anda tidak memiliki izin akses untuk menjalankan pengingat Sales Pipeline ini.",
        });
      }
    }
    const result = evaluateSalesPipelineReminders(deps, {
      forceSendForToday: true,
      targetDealId,
      pipelineId: reqPipeId,
    });
    saveDbToFile(false);
    broadcast({ type: "sales:changed" });
    res.json({
      success: true,
      alerts_count: result.alerts.length,
      notifications_sent: result.notifications_sent,
      sent_count: result.notifications_sent,
    });
  });
}
