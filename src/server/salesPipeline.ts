import crypto from "crypto";
import type { Express, Request, Response } from "express";
import { buildSummaryReportPayload } from "./assistantReports";
import { resolveAssistantAccessScope, isSameDivision } from "./assistantAccess";

export interface SalesPipelineDeps {
  db: Record<string, any>;
  getReqUser: (req: Request) => any;
  sanitizeUser: (u: any) => any;
  saveDbToFile: (immediate?: boolean) => void;
  broadcast: (payload: any) => void;
  createNotification: (payload: any) => any;
  normalizeEmployeeOrgLevel: (lvl: any) => string | null;
  createAuditLog?: (actorId: string, action: string, meta?: any) => void;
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
  { id: "pks", label: "PKS (Kontrak)", order: 7, defaultMaxDays: 14 },
  { id: "po_invoice", label: "PO & Invoice", order: 8, defaultMaxDays: 14 },
  { id: "closed_won", label: "Closed Won", order: 9, defaultMaxDays: 365 },
  { id: "closed_lost", label: "Closed Lost", order: 10, defaultMaxDays: 90 },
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

export function classifyUserSalesRole(user: any): {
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

  if (user.can_access_sales === false) {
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
    return { canAccess: true, persona: "sales", canViewAllDeals: false, canManageSettings: false };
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
      canViewAllDeals: isLeaderLevel,
      canManageSettings: isLeaderLevel,
    };
  }

  if (isLeaderLevel) {
    return { canAccess: true, persona: "leader", canViewAllDeals: true, canManageSettings: true };
  }

  if (user.can_access_sales === true) {
    return {
      canAccess: true,
      persona: "sales",
      canViewAllDeals: true,
      canManageSettings: false,
    };
  }

  return { canAccess: false, persona: "none", canViewAllDeals: false, canManageSettings: false };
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

export function canAccessSalesPipelineServer(user: any): boolean {
  return classifyUserSalesRole(user).canAccess;
}

function ensureSalesBoard(db: Record<string, any>, creatorId: string): any {
  if (!Array.isArray(db.boards)) db.boards = [];
  let salesBoard = db.boards.find(
    (b: any) =>
      b &&
      (b.id === "board_sales_pipeline" ||
        String(b.name || "").toLowerCase() === "sales pipeline & follow-up")
  );
  if (!salesBoard) {
    salesBoard = {
      id: "board_sales_pipeline",
      name: "Sales Pipeline & Follow-Up",
      description: "Board khusus tindak lanjut deal Sales, review NDA/PKS Legal, dan penagihan Invoice.",
      department: "Sales",
      color: "#FF5364",
      created_by: creatorId || "user_admin1",
      created_at: new Date().toISOString(),
    };
    db.boards.push(salesBoard);
  }
  return salesBoard;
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

export function upsertSalesDealTask(
  deps: { db: Record<string, any>; broadcast?: (payload: any) => void },
  deal: any,
  kind: "next_action" | "legal" | "finance" | "escalation",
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
  } = {}
): any {
  const { db, broadcast } = deps;
  if (!Array.isArray(db.tasks)) db.tasks = [];
  if (!deal.linked_tasks || typeof deal.linked_tasks !== "object" || Array.isArray(deal.linked_tasks)) {
    deal.linked_tasks = {};
  }

  const board = ensureSalesBoard(db, opts.actorId || deal.sales_owner_id || "user_admin1");
  const idField = `${kind}_task_id`;
  const keyField = `${kind}_task_key`;
  const existingTaskId = deal.linked_tasks[idField];
  let existingTask = existingTaskId
    ? db.tasks.find((t: any) => t && t.id === existingTaskId && !t.archived)
    : null;

  const nowIso = new Date().toISOString();
  const stageLabel = STAGE_LABEL_BY_ID[deal.stage] || deal.stage;
  const docLabel =
    opts.docType === "pks"
      ? "PKS"
      : opts.docType === "nda"
      ? "NDA"
      : deal.legal_tracker?.pks?.status && deal.legal_tracker?.pks?.status !== "not_started"
      ? "PKS"
      : "NDA";

  const defaultTitle =
    kind === "legal"
      ? `Review Dokumen Legal (${docLabel}) — ${deal.company_name}`
      : kind === "finance"
      ? `Penagihan Invoice ${deal.invoice_tracker?.invoice_number || ""} — ${deal.company_name}`.trim()
      : kind === "escalation"
      ? `Eskalasi Deal Tertahan — ${deal.company_name}`
      : `${deal.next_action || `Follow-Up ${stageLabel}`} — ${deal.company_name}`;

  const title = String(opts.title || defaultTitle).trim();
  const deadline =
    opts.deadline && ISO_DATE_RE.test(String(opts.deadline).slice(0, 10))
      ? String(opts.deadline).slice(0, 10)
      : deal.next_action_date && ISO_DATE_RE.test(String(deal.next_action_date).slice(0, 10))
      ? String(deal.next_action_date).slice(0, 10)
      : todayIso();

  const assigneeIds =
    Array.isArray(opts.assigneeIds) && opts.assigneeIds.length > 0
      ? opts.assigneeIds
      : [deal.sales_owner_id || opts.actorId || "user_admin1"].filter(Boolean);

  const descHtml = [
    `<p><strong>Tindak Lanjut Sales Pipeline — ${deal.company_name}</strong></p>`,
    `<p>Kontak Klien (PIC): <strong>${deal.client_pic_name || "-"}</strong> (${deal.client_pic_phone || "-"} · ${deal.client_pic_email || "-"})</p>`,
    `<p>Produk Diminati: <strong>${deal.product_interest || "-"}</strong> · Nilai Deal: <strong>${formatRupiahNatural(deal.deal_value)}</strong></p>`,
    `<p>Proses Saat Ini: <strong>${stageLabel}</strong></p>`,
    `<p>Rencana Tindak Lanjut: <strong>${deal.next_action || "-"}</strong> (Target: ${formatShortDateNatural(deadline)})</p>`,
    opts.note ? `<p>Catatan: ${opts.note}</p>` : "",
  ]
    .filter(Boolean)
    .join("");

  if (existingTask) {
    const prevTitle = existingTask.title;
    const prevDeadline = existingTask.deadline;
    existingTask.title = title;
    existingTask.deadline = deadline;
    existingTask.description = descHtml;
    if (Array.isArray(opts.assigneeIds) && opts.assigneeIds.length > 0) {
      existingTask.assignee_ids = assigneeIds;
      existingTask.assignee_id = assigneeIds[0];
    }

    const shouldReopen =
      opts.reopenIfDone ||
      (existingTask.status === "done" && (prevTitle !== title || prevDeadline !== deadline));

    if (shouldReopen) {
      existingTask.status = "todo";
      existingTask.progress = 0;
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
    }

    existingTask.updated_at = nowIso;
    deal.linked_tasks[keyField] = existingTask.key || existingTask.number_str || "Task";
    deal.linked_tasks[`${kind}_task_done`] = existingTask.status === "done";
    broadcast?.({ type: "tasks:changed", task: existingTask });
    return { task: existingTask, created: false };
  }

  const { number, key } = nextTaskKeyAndNumber(db);
  const newTask = {
    id: `task_sales_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
    number,
    key,
    number_str: key,
    board_id: board.id,
    title,
    description: descHtml,
    status: "todo",
    priority: opts.priority || (kind === "escalation" ? "urgent" : "high"),
    deadline,
    assignee_ids: assigneeIds,
    assignee_id: assigneeIds[0] || null,
    creator_id: opts.actorId || deal.sales_owner_id || "user_admin1",
    department: "Sales",
    label_ids: [],
    checkpoints: [
      { id: `cp_1_${Date.now()}`, title: "Hubungi atau konfirmasi dengan PIC terkait", done: false },
      { id: `cp_2_${Date.now()}`, title: "Perbarui catatan hasil & langkah berikutnya di Sales Pipeline", done: false },
    ],
    progress: 0,
    sales_deal_id: deal.id,
    sales_task_kind: kind,
    created_at: nowIso,
    updated_at: nowIso,
  };

  db.tasks.unshift(newTask);
  deal.linked_tasks[idField] = newTask.id;
  deal.linked_tasks[keyField] = newTask.key;
  deal.linked_tasks[`${kind}_task_done`] = false;
  broadcast?.({ type: "tasks:changed" });
  broadcast?.({ type: "boards:changed" });
  return { task: newTask, created: true };
}

export function syncSalesDealOnTaskStatusChange(
  db: Record<string, any>,
  task: any,
  actorUser: any,
  isDone: boolean,
  broadcast?: (payload: any) => void
) {
  if (!task || !Array.isArray(db.sales_deals)) return null;
  const linkedDeal = db.sales_deals.find((d: any) => {
    if (!d) return false;
    if (task.sales_deal_id && d.id === task.sales_deal_id) return true;
    const lt = d.linked_tasks;
    if (!lt || typeof lt !== "object") return false;
    return (
      lt.next_action_task_id === task.id ||
      lt.legal_task_id === task.id ||
      lt.finance_task_id === task.id ||
      lt.escalation_task_id === task.id
    );
  });
  if (!linkedDeal) return null;

  const nowIso = new Date().toISOString();
  const today = todayIso();
  const actorId = actorUser?.user_id || task.completed_by || linkedDeal.sales_owner_id || "user_admin1";
  const actorName = actorUser?.name || "Tim";
  const taskKey = task.key || task.number_str || "Task";

  if (!linkedDeal.linked_tasks || typeof linkedDeal.linked_tasks !== "object") {
    linkedDeal.linked_tasks = {};
  }
  for (const k of ["next_action", "legal", "finance", "escalation"]) {
    if (linkedDeal.linked_tasks[`${k}_task_id`] === task.id) {
      linkedDeal.linked_tasks[`${k}_task_done`] = isDone;
    }
  }

  if (!Array.isArray(linkedDeal.activity_logs)) {
    linkedDeal.activity_logs = [];
  }

  if (isDone) {
    linkedDeal.updated_at = nowIso;
    linkedDeal.last_contact_at = today;
    linkedDeal.last_followup_at = nowIso;
    const summaryText = `Card Tugas ${taskKey} ("${task.title}") diselesaikan di Menu Tugas oleh ${actorName}.`;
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
    linkedDeal.updated_at = nowIso;
    linkedDeal.activity_logs.unshift({
      id: `act_tsync_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      type: "task_reopened",
      text: `Card Tugas ${taskKey} ("${task.title}") dibuka kembali di Menu Tugas oleh ${actorName}.`,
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

function ensureSalesCollections(db: Record<string, any>) {
  if (!Array.isArray(db.sales_deals)) db.sales_deals = [];
  if (!Array.isArray(db.sales_reminder_logs)) db.sales_reminder_logs = [];
  if (!db.sales_settings || typeof db.sales_settings !== "object") {
    db.sales_settings = JSON.parse(JSON.stringify(DEFAULT_SALES_SETTINGS));
  } else {
    db.sales_settings = {
      ...DEFAULT_SALES_SETTINGS,
      ...db.sales_settings,
      stage_max_days: {
        ...DEFAULT_SALES_SETTINGS.stage_max_days,
        ...(db.sales_settings.stage_max_days || {}),
      },
      invoice_reminder_days: {
        ...DEFAULT_SALES_SETTINGS.invoice_reminder_days,
        ...(db.sales_settings.invoice_reminder_days || {}),
      },
      client_cycle_days: {
        ...DEFAULT_SALES_SETTINGS.client_cycle_days,
        ...(db.sales_settings.client_cycle_days || {}),
      },
      auto_report_schedule: {
        ...DEFAULT_SALES_SETTINGS.auto_report_schedule,
        ...(db.sales_settings.auto_report_schedule || {}),
        include_sections: {
          ...DEFAULT_SALES_SETTINGS.auto_report_schedule.include_sections,
          ...(db.sales_settings.auto_report_schedule?.include_sections || {}),
        },
      },
    };
  }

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
  if (!db.workspace) db.workspace = {};
  const onlyOldSeed =
    db.sales_deals.length <= 3 &&
    db.sales_deals.every((d: any) => String(d?.id || "").startsWith("sdeal_seed_"));

  if (!db.workspace.sales_pipeline_seeded_v2 && (db.sales_deals.length === 0 || onlyOldSeed)) {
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
        label: "Jadwal Follow-Up",
        value: formatShortDateNatural(deal.next_action_date),
        sublabel: opts.badgeLabel,
        tone: opts.badgeTone,
      },
    ],
    metrics: [{ label: opts.badgeLabel, tone: opts.badgeTone }],
    rows: [
      {
        id: deal.id,
        section: "Langkah Berikutnya",
        title: deal.next_action || opts.actionHint,
        subtitle: opts.naturalMessage,
        status_label: opts.badgeLabel,
        status_tone: opts.badgeTone,
        right_value: formatRupiahNatural(deal.deal_value),
        href: `/sales?deal=${deal.id}`,
      },
    ],
    footerNote: opts.actionHint,
    ctaLabel: "Buka Sales Pipeline",
    ctaHref: `/sales?deal=${deal.id}`,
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
  broadcast({ type: "message:new", data: msg });
  broadcast({ type: "conversations:changed" });
}

export function decorateSalesDeal(deal: any, db: Record<string, any>) {
  ensureSalesCollections(db);
  const settings = db.sales_settings || DEFAULT_SALES_SETTINGS;
  const users = Array.isArray(db.users) ? db.users : [];
  const owner = users.find((u: any) => u && u.user_id === deal.sales_owner_id);
  const legalNdaPic = users.find((u: any) => u && u.user_id === deal.legal_tracker?.nda?.pic_user_id);
  const legalPksPic = users.find((u: any) => u && u.user_id === deal.legal_tracker?.pks?.pic_user_id);
  const financePic = users.find((u: any) => u && u.user_id === deal.invoice_tracker?.pic_finance_id);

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

  const isWaitingLegal =
    deal.stage === "nda" ||
    deal.stage === "pks" ||
    ["drafting", "review", "negotiation"].includes(ndaStatus) ||
    ["drafting", "review", "negotiation"].includes(pksStatus) ||
    deal.bottleneck_type === "waiting_legal";

  const ndaDaysWaiting = ["drafting", "review", "negotiation"].includes(ndaStatus)
    ? daysElapsedSince(ndaObj.started_at || deal.stage_entered_at)
    : 0;
  const pksDaysWaiting = ["drafting", "review", "negotiation"].includes(pksStatus)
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
  const rawLinked =
    deal.linked_tasks && typeof deal.linked_tasks === "object" && !Array.isArray(deal.linked_tasks)
      ? { ...deal.linked_tasks }
      : {};
  const linkedTaskList: any[] = [];
  for (const k of ["next_action", "legal", "finance", "escalation"]) {
    const tid = rawLinked[`${k}_task_id`];
    if (tid) {
      const found = (db.tasks || []).find((t: any) => t && t.id === tid && !t.archived);
      if (!found) {
        rawLinked[`${k}_task_id`] = null;
        rawLinked[`${k}_task_key`] = null;
      } else {
        const keyStr = found.key || found.number_str || "Task";
        rawLinked[`${k}_task_key`] = keyStr;
        rawLinked[`${k}_task_done`] = found.status === "done";
        linkedTaskList.push({
          id: found.id,
          key: keyStr,
          title: found.title,
          status: found.status,
          kind: k,
          board_id: found.board_id,
        });
      }
    }
  }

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

  return {
    ...deal,
    is_nurture: inNurture,
    in_nurture: inNurture,
    sales_owner_name: owner?.name || "Tim Sales",
    sales_owner_avatar: owner?.avatar || owner?.picture || "",
    legal_nda_pic_name: legalNdaPic?.name || "Tim Legal",
    legal_pks_pic_name: legalPksPic?.name || "Tim Legal",
    legal_pic_id: pksObj.pic_user_id || ndaObj.pic_user_id || deal.legal_pic_id || "",
    legal_pic_name: legalPicUser?.name || "Tim Legal",
    legal_followup_date:
      pksObj.custom_followup_date || ndaObj.custom_followup_date || deal.legal_followup_date || "",
    finance_pic_id: invObj.pic_finance_id || deal.finance_pic_id || "",
    finance_pic_name: financePic?.name || "Tim Finance",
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
    nda_draft_version: ndaDraftVersion,
    nda_position: ndaPosition,
    nda_updated_at: ndaObj.updated_at || "",
    nda_note: ndaNote,
    pks_status: pksStatus,
    pks_draft_version: pksDraftVersion,
    pks_position: pksPosition,
    pks_updated_at: pksObj.updated_at || "",
    pks_note: pksNote,
    // Flat invoice fields for frontend convenience
    invoice_number: invObj.invoice_number ?? deal.invoice_number ?? "",
    invoice_amount: Number(invObj.amount ?? deal.invoice_amount ?? deal.deal_value ?? 0),
    invoice_status: isInvoiceOverdue && invStatus !== "paid" ? "overdue" : invStatus,
    invoice_sent_date: invObj.sent_date || deal.invoice_sent_date || "",
    invoice_due_date: invDueDate || "",
    invoice_paid_date: invObj.paid_date || deal.invoice_paid_date || "",
    invoice_note: invObj.notes ?? deal.invoice_note ?? "",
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
    // Expected close date & month for forecasting
    expected_close_date: deal.expected_close_date || "",
    expected_close_month: deal.expected_close_date ? String(deal.expected_close_date).slice(0, 7) : "",
    // Task links (both map & list + primary task shortcut + two-way done state)
    linked_tasks: rawLinked,
    linked_task_list: linkedTaskList,
    primary_task_id: linkedTaskList[0]?.id || rawLinked.next_action_task_id || null,
    primary_task_key: linkedTaskList[0]?.key || rawLinked.next_action_task_key || null,
    primary_task_status: linkedTaskList[0]?.status || (rawLinked.next_action_task_done ? "done" : "todo"),
    primary_task_done: Boolean(
      linkedTaskList[0] ? linkedTaskList[0].status === "done" : rawLinked.next_action_task_done
    ),
  };
}

export function evaluateSalesPipelineReminders(
  deps: SalesPipelineDeps,
  options: { forceSendForToday?: boolean; targetDealId?: string; collectAlertsOnly?: boolean } = {}
) {
  const { db, createNotification, saveDbToFile } = deps;
  ensureSalesCollections(db);
  const settings = db.sales_settings || DEFAULT_SALES_SETTINGS;
  const today = todayIso();

  const humanUsers = (db.users || []).filter(
    (u: any) => u && !u.is_bot && u.role !== "assistant" && u.status !== "suspended" && u.status !== "deleted"
  );
  const legalUsers = humanUsers.filter((u: any) => classifyUserSalesRole(u).persona === "legal");
  const financeUsers = humanUsers.filter((u: any) => classifyUserSalesRole(u).persona === "finance");
  const leaderUsers = humanUsers.filter((u: any) => {
    const c = classifyUserSalesRole(u);
    return c.persona === "leader" || c.persona === "admin";
  });

  const alerts: any[] = [];
  let mutated = false;
  let notificationsSent = 0;

  const hasSentToday = (key: string): boolean => {
    if (options.forceSendForToday) return false;
    return (db.sales_reminder_logs || []).some((l: any) => l && l.key === key && l.date === today);
  };

  const markSentToday = (key: string, dealId: string, title: string, body: string) => {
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
    badgeLabel: string;
    badgeTone: "good" | "warn" | "danger";
    actionHint: string;
  }) => {
    if (options.collectAlertsOnly) return;
    const uniqueRecipients = Array.from(new Set(params.recipientIds.filter(Boolean)));
    if (uniqueRecipients.length === 0) return;
    const dedupKey = `${params.deal.id}:${params.milestoneKey}`;
    if (hasSentToday(dedupKey)) return;

    markSentToday(dedupKey, params.deal.id, params.title, params.naturalBody);

    for (const uid of uniqueRecipients) {
      if (settings.in_app_notif_enabled !== false) {
        createNotification({
          user_id: uid,
          title: params.title,
          body: params.naturalBody,
          type: "sales_pipeline_reminder",
          category: "sales",
          deal_id: params.deal.id,
          company_name: params.deal.company_name,
          link: `/sales?deal=${params.deal.id}`,
        });
      }
      if (settings.assistant_dm_enabled !== false) {
        sendNaturalAssistantDm(deps, uid, {
          greetingTitle: params.title,
          naturalMessage: params.naturalBody,
          deal: params.deal,
          badgeLabel: params.badgeLabel,
          badgeTone: params.badgeTone,
          actionHint: params.actionHint,
        });
      }
    }
  };

  for (const rawDeal of db.sales_deals || []) {
    if (!rawDeal) continue;
    if (options.targetDealId && rawDeal.id !== options.targetDealId) continue;

    const dec = decorateSalesDeal(rawDeal, db);
    const ownerUser = humanUsers.find((u: any) => u.user_id === rawDeal.sales_owner_id);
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
        const escBody = `Halo Rekan Atasan 👋, mohon perhatiannya untuk deal ${company} (senilai ${formatRupiahNatural(
          rawDeal.deal_value
        )}) yang dipegang oleh ${dec.sales_owner_name}. Dokumen NDA sudah berproses selama ${waitDays} hari dan saat ini berada ${posLabel}. Kami sudah menyiapkan Card Task pendampingan agar kendalanya bisa segera teratasi.`;
        dispatchFriendlyReminder({
          milestoneKey: `nda_escalation:d${ndaEscalationDays}`,
          deal: rawDeal,
          recipientIds: [...leaderUsers.map((u: any) => u.user_id), rawDeal.sales_owner_id],
          title: `Perlu Perhatian Atasan (NDA ${waitDays} Hari): ${company}`,
          naturalBody: escBody,
          badgeLabel: `Eskalasi NDA ${waitDays} Hari`,
          badgeTone: "danger",
          actionHint: "Bantu percepat koordinasi NDA dengan Legal atau pihak klien.",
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
            dispatchFriendlyReminder({
              milestoneKey: `invoice_overdue:manager_h${invCfg.manager_escalation || 14}`,
              deal: rawDeal,
              recipientIds: [...leaderUsers.map((u: any) => u.user_id), ...finRecipients, rawDeal.sales_owner_id],
              title: `Perlu Perhatian Atasan (Tagihan Lewat ${daysLate} Hari): ${company}`,
              naturalBody: `Halo Rekan Atasan, Finance & ${ownerFirstName} 👋, tagihan ${invNo} untuk ${company} senilai ${invAmountStr} sudah terlambat ${daysLate} hari dari jadwal jatuh tempo. Mohon bantuan eskalasi dan koordinasi dengan ${picName} agar pembayaran segera diselesaikan.`,
              badgeLabel: `Tagihan Lewat ${daysLate} Hari`,
              badgeTone: "danger",
              actionHint: "Koordinasikan penagihan prioritas bersama Finance dan Sales.",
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

  // 7. Scheduled Executive Sales Report to Atasan / Selected Recipients
  const repSched = settings.auto_report_schedule;
  if (!options.collectAlertsOnly && repSched && repSched.enabled) {
    const now = new Date();
    const curDayOfWeek = now.getDay(); // 0=Sun, 1=Mon...
    const curDayOfMonth = now.getDate();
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
    isScheduled?: boolean;
  } = {}
) {
  ensureSalesCollections(db);
  const allDecorated = (db.sales_deals || []).map((d: any) => decorateSalesDeal(d, db));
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
        subtitle: `${d.days_in_stage} hari di proses ini · batas ${d.stage_max_days}h · PIC: ${d.sales_owner_name} · ${
          d.bottleneck_note || d.next_action || "Perlu tindak lanjut"
        }`,
        status_label: d.health_label,
        status_tone: "danger",
        right_value: formatRupiahNatural(d.deal_value),
        user_ids: [d.sales_owner_id].filter(Boolean),
        progress: stageProgressFor(d.stage),
        href: `/sales?deal=${d.id}`,
      });
    });
  }
  if (sections.has("legal")) {
    legalDeals.slice(0, 6).forEach((d: any) => {
      const docType = d.pks_status !== "not_started" && d.pks_status !== "signed" ? "PKS" : "NDA";
      const ver = docType === "PKS" ? d.pks_draft_version : d.nda_draft_version;
      const pos = (docType === "PKS" ? d.pks_position : d.nda_position) === "client" ? "Di Klien" : "Di Internal";
      const waitDays = docType === "PKS" ? d.pks_days_waiting : d.nda_days_waiting;
      rows.push({
        id: `rep_leg_${d.id}`,
        section: "Antrean Dokumen Legal (NDA & PKS)",
        filter_key: "legal",
        title: `${d.company_name} — ${docType} ${ver} (${pos})`,
        subtitle: `Proses ${waitDays} hari · PIC Sales: ${d.sales_owner_name} · PIC Legal: ${d.legal_pic_name} · ${
          d.nda_note || d.pks_note || d.next_action || "-"
        }`,
        status_label: `${docType} ${pos} (${waitDays}h)`,
        status_tone: waitDays >= 10 ? "danger" : "warn",
        right_value: formatRupiahNatural(d.deal_value),
        user_ids: [d.sales_owner_id, d.legal_pic_id].filter(Boolean),
        progress: stageProgressFor(d.stage),
        href: `/sales?deal=${d.id}`,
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
        href: `/sales?deal=${d.id}`,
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
        status_label: "Closed Won",
        status_tone: "good",
        right_value: formatRupiahNatural(d.deal_value),
        user_ids: [d.sales_owner_id].filter(Boolean),
        progress: 100,
        href: `/sales?deal=${d.id}`,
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
    )} serta ${wonDeals.length} klien Closed Won senilai ${formatRupiahNatural(
      totalWonVal
    )}. Tingkat kepatuhan pengisian rencana follow-up berada di angka ${coveragePct}% dengan rata-rata durasi ${avgDaysInStage} hari per proses.` +
    (stalledDeals.length > 0
      ? ` Perhatian utama Atasan diperlukan pada ${stalledDeals.length} deal tertahan senilai ${formatRupiahNatural(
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
          ? `${legalDeals.length} dokumen NDA & PKS sedang diproses · ${
              legalDeals.filter((d: any) => d.nda_position === "client" || d.pks_position === "client").length
            } posisi di Klien, ${
              legalDeals.filter((d: any) => d.nda_position !== "client" && d.pks_position !== "client").length
            } posisi di Internal.`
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

  const title = opts.isScheduled
    ? `Laporan Terjadwal Sales Pipeline · ${formatShortDateNatural(todayIso())}`
    : `Laporan Eksekutif Sales Pipeline · ${formatShortDateNatural(todayIso())}`;

  const summaryText = [
    `Halo Rekan Atasan 👋, berikut Laporan Eksekutif & Analisis Statistik Sales Pipeline dari ${
      opts.senderName || "Tim Sales"
    }:`,
    `• Ringkasan Eksekutif: ${executiveSummary}`,
    opts.customNote ? `• Catatan PIC / Pengirim: "${opts.customNote}"` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const assistantReport = buildSummaryReportPayload({
    title,
    subtitle: `Dikirim oleh ${opts.senderName || "Tim Sales"} · Klik kotak statistik di bawah untuk memfilter daftar deal`,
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
    ctaLabel: "Buka Dashboard Sales Pipeline",
    ctaHref: "/sales",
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
  const allDecorated = (db.sales_deals || []).map((d: any) => decorateSalesDeal(d, db));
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

  const allDecorated = (db.sales_deals || []).map((d: any) => decorateSalesDeal(d, db));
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
      )}** · ${wonPicDeals.length} Closed Won senilai **${formatRupiahNatural(picWonVal)}**)`,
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
      )} dan ${wonPicDeals.length} klien aktif (Closed Won) senilai ${formatRupiahNatural(picWonVal)}. ${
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
          label: "Closed Won",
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
        href: `/sales?deal=${d.id}`,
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
          href: `/sales?deal=${d.id}`,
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
  }
) {
  const { db, broadcast, createNotification } = deps;
  const { title, summaryText, assistantReport } = buildExecutiveSalesReportData(db, opts);
  const uniqueRecipients = Array.from(new Set((opts.recipientIds || []).filter(Boolean)));
  const nowIso = new Date().toISOString();

  if (!Array.isArray(db.conversations)) db.conversations = [];
  if (!Array.isArray(db.messages)) db.messages = [];

  for (const uid of uniqueRecipients) {
    createNotification({
      user_id: uid,
      title,
      body: summaryText,
      type: "sales_executive_report",
      category: "sales",
      link: "/sales",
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
        last_message_preview: summaryText,
        last_message_at: nowIso,
      };
      db.conversations.unshift(conv);
    }

    const msg = {
      id: `msg_sales_rep_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      conversation_id: conv.id,
      sender_id: CIRCLE_BOT_ID,
      user_id: CIRCLE_BOT_ID,
      text: summaryText,
      type: "text",
      assistant_report: assistantReport,
      created_at: nowIso,
    };
    db.messages.push(msg);
    conv.last_message_preview = summaryText;
    conv.last_message_at = nowIso;
    broadcast({ type: "message:new", data: msg });
  }
  broadcast({ type: "conversations:changed" });

  return { sent_count: uniqueRecipients.length, recipient_ids: uniqueRecipients, report: assistantReport };
}

function applyDealTrackerFieldsFromBody(deal: any, body: any, today: string, defaultUserId: string) {
  if (!deal.legal_tracker) deal.legal_tracker = { nda: {}, pks: {} };
  if (!deal.invoice_tracker) deal.invoice_tracker = {};
  if (!deal.client_lifecycle) deal.client_lifecycle = {};
  if (!deal.reminder_config) {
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
  if (nextNdaStatus !== undefined) {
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
    deal.legal_tracker.nda.pic_user_id = String(body.legal_pic_id || ndaIn.pic_user_id || defaultUserId);
  }
  if (body.legal_followup_date !== undefined || ndaIn.custom_followup_date !== undefined) {
    const lf = String(body.legal_followup_date ?? ndaIn.custom_followup_date ?? "").slice(0, 10);
    deal.legal_tracker.nda.custom_followup_date = ISO_DATE_RE.test(lf) ? lf : null;
  }

  // Flat or nested Legal PKS fields
  const pksIn = body.legal_tracker?.pks || {};
  const nextPksStatus = body.pks_status ?? pksIn.status;
  if (nextPksStatus !== undefined) {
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
    deal.legal_tracker.pks.pic_user_id = String(body.legal_pic_id || pksIn.pic_user_id || defaultUserId);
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
    deal.invoice_tracker.status = String(body.invoice_status ?? invIn.status ?? "not_sent");
    if (deal.invoice_tracker.status === "paid" && !deal.invoice_tracker.paid_date) {
      deal.invoice_tracker.paid_date = today;
    }
  }
  for (const [flatK, nestedK] of [
    ["invoice_sent_date", "sent_date"],
    ["invoice_due_date", "due_date"],
    ["invoice_paid_date", "paid_date"],
  ] as const) {
    if (body[flatK] !== undefined || invIn[nestedK] !== undefined) {
      const v = String(body[flatK] ?? invIn[nestedK] ?? "").slice(0, 10);
      deal.invoice_tracker[nestedK] = ISO_DATE_RE.test(v) ? v : null;
    }
  }
  if (body.finance_pic_id !== undefined || invIn.pic_finance_id !== undefined) {
    deal.invoice_tracker.pic_finance_id = String(body.finance_pic_id || invIn.pic_finance_id || defaultUserId);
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
}

export function buildSalesOverviewForUser(
  db: Record<string, any>,
  reqUser: any,
  sanitizeUser: (u: any) => any
) {
  ensureSalesCollections(db);
  const roleInfo = classifyUserSalesRole(reqUser);
  const allDecorated = (db.sales_deals || []).map((d: any) => decorateSalesDeal(d, db));

  const visibleDeals = (
    roleInfo.canViewAllDeals
      ? allDecorated
      : allDecorated.filter(
          (d: any) =>
            d.sales_owner_id === reqUser?.user_id ||
            d.created_by === reqUser?.user_id ||
            d.legal_pic_id === reqUser?.user_id ||
            d.finance_pic_id === reqUser?.user_id
        )
  ).sort((a: any, b: any) =>
    String(b.updated_at || b.created_at || "").localeCompare(
      String(a.updated_at || a.created_at || "")
    )
  );

  const visibleDealIds = new Set(visibleDeals.map((d: any) => d.id));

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
      { collectAlertsOnly: true }
    );
    allAlerts = Array.isArray(evalRes?.alerts) ? evalRes.alerts : [];
  } catch {
    allAlerts = [];
  }

  const visibleAlerts = roleInfo.canViewAllDeals
    ? allAlerts
    : allAlerts.filter((a: any) => !a?.deal_id || visibleDealIds.has(a.deal_id));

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

  const humanUsers = (db.users || [])
    .filter(
      (u: any) => u && !u.is_bot && u.role !== "assistant" && u.status !== "deleted"
    )
    .map((u: any) => ({
      ...sanitizeUser(u),
      sales_bucket: resolveSalesTeamBucket(u),
      sales_persona: classifyUserSalesRole(u).persona,
    }));

  const reportPreview = buildExecutiveSalesReportData(db, {
    includeSections: db.sales_settings?.auto_report_schedule?.include_sections,
    customNote: db.sales_settings?.auto_report_schedule?.custom_note || "",
  });

  return {
    deals: visibleDeals,
    metrics,
    alerts: visibleAlerts,
    settings: db.sales_settings || DEFAULT_SALES_SETTINGS,
    stages: SALES_PIPELINE_STAGES,
    team_members: humanUsers,
    directory: humanUsers,
    executive_report_preview: reportPreview.assistantReport,
    persona: roleInfo.persona,
    can_manage_settings: roleInfo.canManageSettings,
    access: roleInfo,
  };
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
    const roleInfo = classifyUserSalesRole(reqUser);
    if (!roleInfo.canAccess) {
      res.status(403).json({
        detail:
          "Menu Sales Pipeline khusus untuk anggota divisi Sales, Legal, Finance, serta Atasan dan Admin.",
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

    const payload = buildSalesOverviewForUser(db, auth.reqUser, sanitizeUser);
    res.json(payload);
  });

  // POST /api/sales/deals — Create a new B2B Sales Deal & Auto-Create Card Task on Sales Pipeline Board
  app.post("/api/sales/deals", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const body = req.body && typeof req.body === "object" ? req.body : {};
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
        detail: "Untuk deal yang batal (Closed Lost), alasan batal wajib diisi.",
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
      company_name: companyName,
      client_pic_name: clientPicName,
      client_pic_phone: String(body.client_pic_phone || "").trim(),
      client_pic_email: String(body.client_pic_email || "").trim(),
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
      bottleneck_type: String(body.bottleneck_type || "none"),
      bottleneck_note: String(body.bottleneck_note || "").trim(),
      last_note: String(body.last_note || "").trim(),
      lost_reason: stage === "closed_lost" ? String(body.lost_reason || "").trim() : "",
      recheck_date:
        stage === "closed_lost"
          ? body.recheck_date && ISO_DATE_RE.test(String(body.recheck_date).slice(0, 10))
            ? String(body.recheck_date).slice(0, 10)
            : addDaysIso(today, Number(db.sales_settings?.client_cycle_days?.lost_recheck || 90))
          : null,
      legal_tracker: {
        nda: {
          status: stage === "nda" ? "drafting" : "not_started",
          draft_version: "v1.0",
          last_position: "us",
          pic_user_id: salesOwnerId,
          started_at: stage === "nda" ? today : null,
          updated_at: today,
          custom_followup_date: null,
          notes: "",
        },
        pks: {
          status: stage === "pks" ? "drafting" : "not_started",
          draft_version: "v1.0",
          last_position: "us",
          pic_user_id: salesOwnerId,
          started_at: stage === "pks" ? today : null,
          updated_at: today,
          custom_followup_date: null,
          notes: "",
        },
      },
      invoice_tracker: {
        invoice_number: "",
        amount: dealValue,
        status: stage === "po_invoice" ? "sent" : "not_sent",
        sent_date: stage === "po_invoice" ? today : null,
        due_date: stage === "po_invoice" ? addDaysIso(today, 14) : null,
        paid_date: null,
        pic_finance_id: salesOwnerId,
        custom_followup_date: null,
        notes: "",
      },
      client_lifecycle: {
        contract_start: stage === "closed_won" ? today : null,
        contract_end: stage === "closed_won" ? addDaysIso(today, 365) : null,
        next_checkin_date:
          stage === "closed_won"
            ? addDaysIso(today, Number(db.sales_settings?.client_cycle_days?.checkin || 30))
            : null,
        next_upsell_date:
          stage === "closed_won"
            ? addDaysIso(today, Number(db.sales_settings?.client_cycle_days?.upsell || 60))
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

    applyDealTrackerFieldsFromBody(newDeal, body, today, salesOwnerId);

    let createdTaskResult: any = null;
    if (body.sync_task !== false && db.sales_settings?.auto_create_sales_tasks !== false) {
      createdTaskResult = upsertSalesDealTask(deps, newDeal, "next_action", {
        title: `${nextAction} — ${companyName}`,
        deadline: nextActionDate,
        assigneeIds: [salesOwnerId],
        actorId: reqUser.user_id,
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
    });
  });

  // PATCH /api/sales/deals/:id — Update deal fields, stage transitions, legal/invoice tracker, or follow-up schedule
  app.patch("/api/sales/deals/:id", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id);
    if (!deal) {
      return res.status(404).json({ detail: "Data deal tidak ditemukan." });
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const nowIso = new Date().toISOString();
    const today = todayIso();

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

      const prevStage = deal.stage;
      const daysSpent = daysElapsedSince(deal.stage_entered_at || deal.created_at);
      deal.stage = nextStage;
      deal.stage_entered_at =
        body.stage_entered_at && ISO_DATE_RE.test(String(body.stage_entered_at).slice(0, 10))
          ? String(body.stage_entered_at).slice(0, 10)
          : today;

      if (nextStage !== "lead") {
        deal.is_nurture = false;
      }

      if (nextStage === "nda" && deal.legal_tracker?.nda?.status === "not_started") {
        deal.legal_tracker.nda.status = "drafting";
        deal.legal_tracker.nda.started_at = today;
      }
      if (nextStage === "pks" && deal.legal_tracker?.pks?.status === "not_started") {
        deal.legal_tracker.pks.status = "drafting";
        deal.legal_tracker.pks.started_at = today;
      }
      if (nextStage === "po_invoice" && deal.invoice_tracker?.status === "not_sent") {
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
        if (!deal.client_lifecycle.next_checkin_date) {
          deal.client_lifecycle.next_checkin_date = addDaysIso(
            today,
            Number(db.sales_settings?.client_cycle_days?.checkin || 30)
          );
        }
        if (!deal.client_lifecycle.next_upsell_date) {
          deal.client_lifecycle.next_upsell_date = addDaysIso(
            today,
            Number(db.sales_settings?.client_cycle_days?.upsell || 60)
          );
        }
      }
      if (nextStage === "closed_lost") {
        deal.lost_reason = nextLostReason;
        deal.recheck_date = addDaysIso(
          today,
          Number(db.sales_settings?.client_cycle_days?.lost_recheck || 90)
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

    applyDealTrackerFieldsFromBody(deal, body, today, deal.sales_owner_id || reqUser.user_id);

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
    if (
      body.sync_task !== false &&
      deal.next_action &&
      db.sales_settings?.auto_create_sales_tasks !== false
    ) {
      syncedTaskResult = upsertSalesDealTask(deps, deal, "next_action", {
        title: `${deal.next_action} — ${deal.company_name}`,
        deadline: deal.next_action_date || today,
        assigneeIds: [deal.sales_owner_id || reqUser.user_id],
        actorId: reqUser.user_id,
        reopenIfDone: Boolean(body.reopen_task_if_done),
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
    });
  });

  // POST /api/sales/deals/:id/quick-followup — 1-Click Complete Current Follow-Up, Log Outcome, & Schedule Next Follow-Up (Two-Way Task Sync)
  app.post("/api/sales/deals/:id/quick-followup", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id);
    if (!deal) {
      return res.status(404).json({ detail: "Data deal tidak ditemukan." });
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

    // Optional stage transition during quick follow-up
    if (
      body.next_stage &&
      body.next_stage !== deal.stage &&
      SALES_PIPELINE_STAGES.some((s) => s.id === body.next_stage)
    ) {
      const prevStage = deal.stage;
      const nextStage = String(body.next_stage);
      const daysSpent = daysElapsedSince(deal.stage_entered_at || deal.created_at);
      deal.stage = nextStage;
      deal.stage_entered_at = today;
      if (nextStage !== "lead") deal.is_nurture = false;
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

    // Sync & reopen/update the linked Card Tugas (TSK-xxx) to Todo with the new next_action & deadline
    const syncedTaskResult = upsertSalesDealTask(deps, deal, "next_action", {
      title: `${nextAction} — ${deal.company_name}`,
      deadline: nextActionDate,
      assigneeIds: [deal.sales_owner_id || reqUser.user_id],
      note: `Hasil follow-up sebelumnya (${formatShortDateNatural(today)}): ${outcomeNote}`,
      actorId: reqUser.user_id,
      reopenIfDone: true,
      completedNote: outcomeNote,
    });

    deal.updated_at = nowIso;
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
    });
  });

  // DELETE /api/sales/deals/:id
  app.delete("/api/sales/deals/:id", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);
    const idx = (db.sales_deals || []).findIndex((d: any) => d && d.id === req.params.id);
    if (idx === -1) return res.status(404).json({ detail: "Data deal tidak ditemukan." });
    const [removed] = db.sales_deals.splice(idx, 1);
    saveDbToFile(false);
    broadcast({ type: "sales:changed", deal_id: removed?.id });
    res.json({ success: true });
  });

  // POST /api/sales/deals/:id/create-task — 1-Click create or update Sales, Legal (NDA/PKS), Finance (Invoice), or Escalation Task Card
  app.post("/api/sales/deals/:id/create-task", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const deal = (db.sales_deals || []).find((d: any) => d && d.id === req.params.id);
    if (!deal) return res.status(404).json({ detail: "Data deal tidak ditemukan." });

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const kindRaw = String(body.kind || "next_action").toLowerCase();
    let kind: "next_action" | "legal" | "finance" | "escalation" = "next_action";
    let docType: "nda" | "pks" | undefined;

    if (kindRaw === "legal" || kindRaw === "legal_nda" || kindRaw === "legal_pks") {
      kind = "legal";
      docType = kindRaw === "legal_pks" ? "pks" : kindRaw === "legal_nda" ? "nda" : undefined;
    } else if (kindRaw === "finance" || kindRaw === "finance_invoice") {
      kind = "finance";
    } else if (kindRaw === "escalation" || kindRaw === "manager_escalation") {
      kind = "escalation";
    }

    const defaultAssignee =
      kind === "legal"
        ? docType === "pks" || deal.legal_tracker?.pks?.status !== "not_started"
          ? deal.legal_tracker?.pks?.pic_user_id
          : deal.legal_tracker?.nda?.pic_user_id
        : kind === "finance"
        ? deal.invoice_tracker?.pic_finance_id
        : deal.sales_owner_id;

    const assigneeIds =
      Array.isArray(body.assignee_ids) && body.assignee_ids.length > 0
        ? body.assignee_ids
        : [defaultAssignee || deal.sales_owner_id || reqUser.user_id].filter(Boolean);

    const result = upsertSalesDealTask(deps, deal, kind, {
      title: body.title,
      deadline: body.deadline || deal.next_action_date || todayIso(),
      assigneeIds,
      priority: body.priority,
      note: body.note,
      actorId: reqUser.user_id,
      docType,
    });

    saveDbToFile(false);
    broadcast({ type: "sales:changed", deal_id: deal.id });

    res.json({
      created: result.created,
      task: result.task,
      deal: decorateSalesDeal(deal, db),
    });
  });

  // PATCH /api/sales/settings — Update customizable reminder days & stage aging SLA
  app.patch("/api/sales/settings", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const cur = db.sales_settings || DEFAULT_SALES_SETTINGS;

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
    db.sales_settings = cur;
    saveDbToFile(false);
    broadcast({ type: "sales:changed" });

    res.json({ settings: db.sales_settings, ...db.sales_settings });
  });

  // POST /api/sales/reports/send — Send executive Sales Pipeline report immediately to selected Atasan / recipients (and optionally save schedule)
  app.post("/api/sales/reports/send", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    ensureSalesCollections(db);

    const { reqUser } = auth;
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const cur = db.sales_settings || DEFAULT_SALES_SETTINGS;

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
          const c = classifyUserSalesRole(u);
          return c.persona === "leader" || c.persona === "admin";
        })
        .map((u: any) => u.user_id);
    }
    if (recipientIds.length === 0) {
      return res.status(400).json({ detail: "Pilih minimal 1 penerima report (Atasan / Manajemen)." });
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
    });

    if (cur.auto_report_schedule) {
      cur.auto_report_schedule.last_sent_at = new Date().toISOString();
    }
    db.sales_settings = cur;
    saveDbToFile(false);
    broadcast({ type: "sales:changed" });

    res.json({
      success: true,
      sent_count: sentResult.sent_count,
      recipient_ids: sentResult.recipient_ids,
      settings: db.sales_settings,
    });
  });

  // POST /api/sales/reminders/run — Trigger immediate reminder & bottleneck check (with optional deal_id)
  app.post("/api/sales/reminders/run", (req, res) => {
    const auth = requireSalesAccess(req, res);
    if (!auth) return;
    const targetDealId = req.body?.deal_id ? String(req.body.deal_id) : undefined;
    const result = evaluateSalesPipelineReminders(deps, {
      forceSendForToday: true,
      targetDealId,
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
