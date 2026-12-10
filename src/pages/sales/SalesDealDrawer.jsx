import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Building2,
  Briefcase,
  Calendar,
  Scale,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  MessageCircle,
  Mail,
  Send,
  ListTodo,
  Trash2,
  ArrowUpRight,
  History,
  Save,
  Plus,
  Link2,
  Clock,
  Users,
  User,
  Video,
  MapPin,
  Search,
  CalendarPlus,
  Check,
  ExternalLink,
  X,
  Paperclip,
  FileText,
  Lock,
  Share2,
  Download,
  RotateCcw,
  Reply,
  Unlink,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useApp } from "../../context/AppContext";
import { api, downloadAttachment, invalidateApiGetCache, uploadFile, fileUrl } from "../../lib/api";
import { dedupeMeetingsList } from "../../lib/meetingDedupe";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "../../components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "../../components/ui/dialog";
import { AppSelect } from "../../components/ui/select";
import { DatePicker, TimePicker } from "../../components/ui/date-picker";
import { Avatar, MentionText, SearchBar } from "../../components/common";
import { SmartTextarea } from "../../components/SmartLinkPrompt";
import SmartLinkChip from "../../components/SmartLinkChip";
import { normalizeExplicitLinkInput, normalizeSafeHttpUrl } from "../../lib/smartLinks";
import { isPreviewableDocument, openDocumentPreview } from "../../lib/docPreview";
import { playSound } from "../../lib/sound";
import {
  getAccessToken,
  googleGmailOAuthSignIn,
  getGmailAccessToken,
  clearGmailAuth,
  getConnectedGmailEmail,
} from "../../lib/auth";
import { createEvent, extractMeetUrlFromEvent } from "../../lib/calendar";
import { RupiahReceiptIcon } from "../marketplace/catalogAssets";
import { useDraftPersistence, useDraftText } from "../../hooks/useDraft";
import { readDraft } from "../../lib/draftStorage";
import {
  SALES_STAGES,
  STAGE_MAP,
  BOTTLENECK_OPTIONS,
  BOTTLENECK_MAP,
  getLocalizedSalesStages,
  getLocalizedBottleneckOptions,
  getLocalizedLegalStatusOptions,
  getLocalizedLegalPositionOptions,
  getLocalizedInvoiceStatusOptions,
  getLocalizedFollowupPresets,
  getLocalizedRemindBeforeOptions,
  getLocalizedRepeatReminderOptions,
  addDaysIsoDate,
  formatIdrCurrency,
  parseIdrDigits,
  formatIdrDigits,
  formatShortDateId,
  buildSalesWhatsAppUrl,
  buildSalesMailtoUrl,
  buildSalesDocumentCopy,
  buildSalesDocumentWhatsAppUrl,
  buildSalesDocumentMailtoUrl,
  resolveDealFollowUpTarget,
  buildSalesLegalFollowUpMessage,
  clearCachedSalesOverview,
} from "../../lib/salesUtils";
import {
  partitionSalesDirectory,
  inferUserOrgLevel,
  getOrgLevelRank,
  getOrgLevelMeta,
  getUserSalesTeamBucket,
} from "../../lib/orgLevels";
import { IdrCurrencyInput } from "../../components/ui/idr-currency-input";
import { UnifiedDocumentCard, CustomDocumentRequestCard } from "./SalesDealDrawerUnified";
import { ReviewFeedbackComposer, formatFeedbackTimestamp } from "./ReviewFeedbackComposer";

export { ReviewFeedbackComposer, formatFeedbackTimestamp };

function isEscalationLeaderUser(u) {
  if (!u || u.is_bot || u.role === "assistant" || u.status === "deleted") return false;
  const salesRole = String(u.sales_team_role || "").toLowerCase();
  if (salesRole === "atasan" || salesRole === "atasan_sales") return true;
  const role = String(u.role || "").toLowerCase();
  if (
    [
      "super_admin",
      "owner",
      "admin",
      "workspace_admin",
      "manager",
      "department_manager",
      "project_manager",
      "head",
      "lead",
      "director",
      "vp",
      "c-level",
    ].includes(role)
  ) {
    return true;
  }
  const rank = getOrgLevelRank(inferUserOrgLevel(u));
  if (rank <= 4) return true;
  const text = `${u.department || ""} ${u.job_title || ""} ${u.position || ""}`.toLowerCase();
  return /\b(ceo|cto|cfo|coo|cmo|cio|chief|vp|vice president|director|direktur|general manager|gm|head|lead|manager|manajer|supervisor|komisaris|founder|owner|atasan|pimpinan|management)\b/i.test(
    text
  );
}

function buildHumanEscalationPreview({
  firstName,
  company,
  valStr,
  stageLabel,
  clientPic,
  priority,
  reason,
}) {
  const nameLabel = String(firstName || "").trim() || "{nama}";
  const co = company || "klien ini";
  const valPart = valStr && valStr !== "Rp 0" ? ` (${valStr})` : "";
  const st = stageLabel || "proses berjalan";
  const prio = String(priority || "urgent").toLowerCase();
  const cleanReason = String(reason || "")
    .trim()
    .replace(/[.]+$/, "");
  const pic = String(clientPic || "").trim();
  const mentionsPic = Boolean(pic) && cleanReason.toLowerCase().includes(pic.toLowerCase());
  const picSuffix = pic && !mentionsPic ? ` (PIC klien: ${pic})` : "";

  const reasonParagraph = cleanReason
    ? `Kendalanya: ${cleanReason}${picSuffix}.`
    : `Saat ini deal-nya masih perlu tinjauan bersama${picSuffix}.`;

  if (prio === "urgent") {
    return [
      `Halo ${nameLabel}, izin minta bantuannya sebentar ya 🙏 Untuk deal ${co}${valPart} saat ini tertahan di tahap ${st} dan perlu penanganan cepat.`,
      reasonParagraph,
      `Mohon arahan atau bantuannya ya biar prosesnya bisa segera jalan lagi. Detail lengkapnya sudah saya lampirkan di kartu tugas di bawah ini.`,
    ].join("\n\n");
  }
  if (prio === "high") {
    return [
      `Halo ${nameLabel}, izin koordinasi sebentar ya terkait deal ${co}${valPart} yang sekarang ada di tahap ${st}.`,
      reasonParagraph,
      `Kalau ada waktu, mohon arahannya untuk langkah selanjutnya ya. Detail lengkapnya ada di kartu tugas di bawah ini 🙏`,
    ].join("\n\n");
  }
  return [
    `Halo ${nameLabel}, izin update dan minta masukan terkait deal ${co}${valPart} di tahap ${st}.`,
    reasonParagraph,
    `Detail lengkapnya sudah saya lampirkan di kartu tugas di bawah ya, mohon arahannya bila ada catatan tambahan 🙏`,
  ].join("\n\n");
}

const EMPTY_FORM = {
  pipeline_id: "default",
  company_name: "",
  client_pic_name: "",
  client_pic_phone: "",
  client_pic_email: "",
  client_message: "",
  sales_owner_id: "",
  product_interest: "",
  deal_value: "",
  expected_close_date: addDaysIsoDate(30),
  stage: "lead",
  stage_entered_at: new Date().toISOString().slice(0, 10),
  stage_override_note: "",
  next_action: "",
  next_action_date: addDaysIsoDate(2),
  remind_before_days: 0,
  repeat_every_days: 0,
  custom_reminder_note: "",
  bottleneck_type: "none",
  bottleneck_note: "",
  last_note: "",
  lost_reason: "",
  in_nurture: false,
  recheck_date: "",
  nda_status: "not_started",
  nda_draft_version: "v1.0",
  nda_position: "us",
  nda_updated_at: "",
  nda_note: "",
  pks_status: "not_started",
  pks_draft_version: "v1.0",
  pks_position: "us",
  pks_updated_at: "",
  pks_note: "",
  legal_pic_id: "",
  legal_followup_date: "",
  invoice_number: "",
  invoice_amount: "",
  invoice_status: "not_sent",
  invoice_sent_date: "",
  invoice_due_date: "",
  invoice_paid_date: "",
  finance_pic_id: "",
  invoice_note: "",
  contract_start_date: "",
  contract_end_date: "",
  checkin_30d_date: "",
  upsell_60d_date: "",
  upsell_potential_note: "",
  bottleneck_history: [],
  sync_task: true,
  open_task_after_save: false,
};

const inpCls =
  "h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink outline-none transition focus:border-brand";
const selCls =
  "h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink outline-none transition focus:border-brand";
const dateCls =
  "h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink";
const areaCls =
  "w-full rounded-xl border border-border bg-surface p-2.5 text-xs font-medium text-ink outline-none transition focus:border-brand";

function buildDrawerFormFromDeal(
  deal,
  { me, salesTeam, legalTeam, financeTeam, allHumans, pipelineId = "default" }
) {
  if (deal?.id) {
    return {
      pipeline_id: deal.pipeline_id || pipelineId || "default",
      company_name: deal.company_name || "",
      client_pic_name: deal.client_pic_name || "",
      client_pic_phone: deal.client_pic_phone || "",
      client_pic_email: deal.client_pic_email || "",
      client_message: deal.client_message || "",
      sales_owner_id: deal.sales_owner_id || me?.user_id || "",
      product_interest: deal.product_interest || "",
      deal_value:
        deal.deal_value !== null && deal.deal_value !== undefined && deal.deal_value !== ""
          ? parseIdrDigits(Number(deal.deal_value))
          : "",
      expected_close_date: deal.expected_close_date
        ? String(deal.expected_close_date).slice(0, 10)
        : addDaysIsoDate(30),
      stage: deal.stage || "lead",
      stage_entered_at: (deal.stage_entered_at || new Date().toISOString()).slice(0, 10),
      stage_override_note: "",
      next_action: deal.next_action || "",
      next_action_date: deal.next_action_date ? String(deal.next_action_date).slice(0, 10) : "",
      remind_before_days: Number(deal.remind_before_days ?? 0),
      repeat_every_days: Number(deal.repeat_every_days ?? 0),
      custom_reminder_note: deal.custom_reminder_note || "",
      bottleneck_type: deal.bottleneck_type === "no_reply" ? "no_response" : (deal.bottleneck_type || "none"),
      bottleneck_note: deal.bottleneck_note || "",
      bottleneck_history: Array.isArray(deal.bottleneck_history) ? deal.bottleneck_history : [],
      last_note: deal.last_note || "",
      lost_reason: deal.lost_reason || "",
      in_nurture: Boolean(deal.in_nurture || deal.is_nurture),
      recheck_date: deal.recheck_date ? String(deal.recheck_date).slice(0, 10) : "",
      nda_status: deal.nda_status || "not_started",
      nda_draft_version: deal.nda_draft_version || "v1.0",
      nda_position: deal.nda_position === "client" ? "client" : "us",
      nda_updated_at: deal.nda_updated_at ? String(deal.nda_updated_at).slice(0, 10) : "",
      nda_note: deal.nda_note || "",
      pks_status: deal.pks_status || "not_started",
      pks_draft_version: deal.pks_draft_version || "v1.0",
      pks_position: deal.pks_position === "client" ? "client" : "us",
      pks_updated_at: deal.pks_updated_at ? String(deal.pks_updated_at).slice(0, 10) : "",
      pks_note: deal.pks_note || "",
      legal_pic_id: deal.legal_pic_id || (legalTeam.length === 1 ? legalTeam[0].user_id : ""),
      legal_followup_date: deal.legal_followup_date ? String(deal.legal_followup_date).slice(0, 10) : "",
      invoice_number: deal.invoice_number || "",
      invoice_amount:
        deal.invoice_amount !== null && deal.invoice_amount !== undefined && deal.invoice_amount !== ""
          ? parseIdrDigits(Number(deal.invoice_amount))
          : deal.deal_value !== null && deal.deal_value !== undefined && deal.deal_value !== ""
            ? parseIdrDigits(Number(deal.deal_value))
            : "",
      invoice_status: ["not_sent", "sent", "paid", "overdue"].includes(deal.invoice_status)
        ? deal.invoice_status
        : deal.invoice_status
        ? "sent"
        : "not_sent",
      invoice_sent_date: deal.invoice_sent_date ? String(deal.invoice_sent_date).slice(0, 10) : "",
      invoice_due_date: deal.invoice_due_date ? String(deal.invoice_due_date).slice(0, 10) : "",
      invoice_paid_date: deal.invoice_paid_date ? String(deal.invoice_paid_date).slice(0, 10) : "",
      finance_pic_id: deal.finance_pic_id || (financeTeam.length === 1 ? financeTeam[0].user_id : ""),
      invoice_note: deal.invoice_note || "",
      contract_start_date: deal.contract_start_date ? String(deal.contract_start_date).slice(0, 10) : "",
      contract_end_date: deal.contract_end_date ? String(deal.contract_end_date).slice(0, 10) : "",
      checkin_30d_date: deal.checkin_30d_date ? String(deal.checkin_30d_date).slice(0, 10) : "",
      upsell_60d_date: deal.upsell_60d_date ? String(deal.upsell_60d_date).slice(0, 10) : "",
      upsell_potential_note: deal.upsell_potential_note || "",
      sync_task: true,
      open_task_after_save: false,
    };
  }

  const meInSales = salesTeam.some((u) => u.user_id === me?.user_id);
  const defaultSalesOwner = meInSales
    ? me?.user_id
    : salesTeam.length === 1
    ? salesTeam[0].user_id
    : me?.user_id || salesTeam[0]?.user_id || allHumans[0]?.user_id || "";
  return {
    ...EMPTY_FORM,
    pipeline_id: pipelineId || "default",
    sales_owner_id: defaultSalesOwner,
    legal_pic_id: legalTeam.length === 1 ? legalTeam[0].user_id : "",
    finance_pic_id: financeTeam.length === 1 ? financeTeam[0].user_id : "",
    stage_entered_at: new Date().toISOString().slice(0, 10),
    expected_close_date: addDaysIsoDate(30),
    next_action_date: addDaysIsoDate(2),
    bottleneck_history: [],
  };
}

function formatFileBytes(bytes) {
  const num = Number(bytes || 0);
  if (!num || !Number.isFinite(num)) return "";
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

function resolveDocAttachmentHref(att) {
  if (!att) return "";
  if (att.id) return fileUrl(att.id);
  return String(att.url || "");
}

function resolveAbsoluteDocHref(att) {
  const rel = resolveDocAttachmentHref(att);
  if (!rel) return "";
  if (/^https?:\/\//i.test(rel)) return rel;
  if (typeof window !== "undefined") {
    return `${window.location.origin}${rel.startsWith("/") ? "" : "/"}${rel}`;
  }
  return rel;
}

function isClientManagerOrLead(user, orgUnits = []) {
  if (!user || !user.user_id) return false;
  const role = String(user.role || "").trim().toLowerCase();
  if (
    [
      "super_admin",
      "workspace_admin",
      "department_manager",
      "project_manager",
      "manager",
      "head",
      "lead",
      "director",
      "vp",
      "c-level",
    ].includes(role)
  ) {
    return true;
  }
  const rank = getOrgLevelRank(inferUserOrgLevel(user));
  if (rank <= 4) return true;
  if (Array.isArray(orgUnits) && orgUnits.some((ou) => ou && String(ou.head_id || "") === user.user_id)) {
    return true;
  }
  const title = `${user.job_title || ""} ${user.position || ""}`.toLowerCase();
  return /\b(ceo|cto|cfo|coo|cmo|cio|chief|vp|vice president|director|direktur|general manager|gm|head|lead|manager|manajer|supervisor|koordinator|coordinator|pimpinan|owner|founder)\b/i.test(
    title
  );
}

function computeSalesDocApprovalView(
  target,
  { deal, liveTask, me, orgUnits = [], salesOwnerId = "", overrideApproval = null, team = null, docObj = null }
) {
  const isFinanceDoc = team ? team === "finance" : target === "invoice";
  const slot1Label = isFinanceDoc ? "Manager Finance" : "Manager Legal";
  const slot2Label = "PIC Sales";
  const serverApp = overrideApproval || docObj?.approval || deal?.[`${target}_approval`] || null;
  const taskSlots = liveTask?.approvals?.sales_slots || liveTask?.approval?.sales_slots || null;

  let slot1Approved = Boolean(serverApp?.slot1_approved);
  let slot1By = serverApp?.slot1_by || null;
  let slot1ByName = serverApp?.slot1_by_name || null;
  let slot1At = serverApp?.slot1_at || null;

  let slot2Approved = Boolean(serverApp?.slot2_approved);
  let slot2By = serverApp?.slot2_by || null;
  let slot2ByName = serverApp?.slot2_by_name || null;
  let slot2At = serverApp?.slot2_at || null;

  if (taskSlots) {
    if (taskSlots.dept_manager?.user_id && !slot1By) {
      slot1Approved = true;
      slot1By = taskSlots.dept_manager.user_id;
      slot1ByName = taskSlots.dept_manager.user_name || slot1Label;
      slot1At = taskSlots.dept_manager.approved_at || null;
    }
    if (taskSlots.sales_pic?.user_id && !slot2By) {
      slot2Approved = true;
      slot2By = taskSlots.sales_pic.user_id;
      slot2ByName = taskSlots.sales_pic.user_name || slot2Label;
      slot2At = taskSlots.sales_pic.approved_at || null;
    }
  }

  const count = (slot1Approved ? 1 : 0) + (slot2Approved ? 1 : 0);
  const isFullyApproved = Boolean(
    overrideApproval
      ? overrideApproval.is_fully_approved
      : (slot1Approved && slot2Approved) || serverApp?.is_fully_approved
  );

  // Check current user eligibility matching backend rules
  const uid = String(me?.user_id || "").trim();
  const roleLower = String(me?.role || "").trim().toLowerCase();
  const isAdmin = roleLower === "super_admin" || roleLower === "workspace_admin";
  const bucket = getUserSalesTeamBucket(me);
  const deptLower = String(me?.department || me?.division || "").trim().toLowerCase();
  const requiredDept = isFinanceDoc ? "finance" : "legal";
  const isMgr = isClientManagerOrLead(me, orgUnits);
  const isUnitHeadOfRequired =
    Array.isArray(orgUnits) &&
    orgUnits.some(
      (ou) =>
        ou &&
        String(ou.head_id || "") === uid &&
        String(ou.division || ou.name || "").toLowerCase().includes(requiredDept)
    );
  const inRequiredDept =
    bucket === requiredDept || deptLower.includes(requiredDept) || isUnitHeadOfRequired;
  const canDeptManager = isAdmin || (inRequiredDept && (isMgr || isUnitHeadOfRequired));

  const reqIds = Array.isArray(liveTask?.requestor_ids) ? liveTask.requestor_ids.map(String) : [];
  const isRequestor =
    Boolean(uid) &&
    (uid === String(salesOwnerId || deal?.sales_owner_id || "") ||
      uid === String(deal?.created_by || "") ||
      uid === String(liveTask?.requestor_id || "") ||
      reqIds.includes(uid));
  const canSalesPic = isAdmin || isRequestor || bucket === "sales";

  const alreadyApprovedByMe = Boolean(uid && (slot1By === uid || slot2By === uid));
  let canCurrentUserApprove = false;
  let blockReason = "";

  if (!isFullyApproved) {
    if (!uid) {
      blockReason = "Silakan login untuk menyetujui.";
    } else if (alreadyApprovedByMe) {
      const missing = !slot1Approved ? slot1Label : slot2Label;
      blockReason = `Anda sudah menyetujui. Menunggu approval ${missing}.`;
    } else if (!canDeptManager && !canSalesPic) {
      blockReason = `Khusus ${slot1Label} atau ${slot2Label} (Requestor).`;
    } else if (canDeptManager && !canSalesPic && slot1Approved) {
      blockReason = `Approval ${slot1Label} sudah lengkap. Menunggu ${slot2Label}.`;
    } else if (canSalesPic && !canDeptManager && slot2Approved) {
      blockReason = `Approval ${slot2Label} sudah lengkap. Menunggu ${slot1Label}.`;
    } else {
      canCurrentUserApprove = true;
    }
  }

  const missingRoles = [];
  if (!slot1Approved) missingRoles.push(slot1Label);
  if (!slot2Approved) missingRoles.push(slot2Label);

  return {
    target,
    needed: 2,
    slot1_label: slot1Label,
    slot1_approved: slot1Approved,
    slot1_by: slot1By,
    slot1_by_name: slot1ByName,
    slot1_at: slot1At,
    slot2_label: slot2Label,
    slot2_approved: slot2Approved,
    slot2_by: slot2By,
    slot2_by_name: slot2ByName,
    slot2_at: slot2At,
    count,
    status: isFullyApproved ? "approved" : count === 1 ? "partial" : serverApp?.status || "pending",
    is_fully_approved: isFullyApproved,
    already_approved_by_me: alreadyApprovedByMe,
    can_current_user_approve: canCurrentUserApprove,
    block_reason: blockReason,
    missing_roles_label: missingRoles.join(" & "),
  };
}

function DocApprovalStatusPanel({ approval, docLabel }) {
  if (!approval) return null;
  const pct = approval.is_fully_approved ? 100 : approval.count === 1 ? 50 : 0;
  return (
    <div
      className={`rounded-xl border p-3 space-y-2.5 transition-colors ${
        approval.is_fully_approved
          ? "border-emerald-200 bg-emerald-50/60 dark:border-emerald-800/70 dark:bg-emerald-950/20"
          : approval.count === 1
          ? "border-amber-200 bg-amber-50/50 dark:border-amber-800/60 dark:bg-amber-950/15"
          : "border-border bg-surface/85"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {approval.is_fully_approved ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <Lock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          )}
          <span className="text-xs font-extrabold text-ink truncate">
            Approval {docLabel}
          </span>
        </div>
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${
            approval.is_fully_approved
              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300"
              : approval.count === 1
              ? "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300"
              : "bg-surface2 text-sub"
          }`}
        >
          {approval.is_fully_approved
            ? `2/2 Approved · Siap Kirim Klien`
            : `${approval.count}/2 Approved`}
        </span>
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
        <div
          className={`h-full transition-all duration-300 ${
            approval.is_fully_approved ? "bg-emerald-500" : "bg-amber-500"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {[
          {
            key: "slot1",
            label: approval.slot1_label,
            done: approval.slot1_approved,
            byName: approval.slot1_by_name,
          },
          {
            key: "slot2",
            label: approval.slot2_label,
            done: approval.slot2_approved,
            byName: approval.slot2_by_name,
          },
        ].map((slot) => (
          <div
            key={slot.key}
            className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
              slot.done
                ? "border-emerald-200 bg-white/80 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300"
                : "border-dashed border-border bg-surface2/40 text-sub"
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {slot.done ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Clock className="h-3.5 w-3.5 shrink-0 opacity-70" />
              )}
              <span className="font-bold truncate">{slot.label}</span>
            </div>
            <span className="truncate font-semibold max-w-[130px]">
              {slot.done ? slot.byName || "Approved" : "Menunggu"}
            </span>
          </div>
        ))}
      </div>

      {!approval.is_fully_approved && approval.block_reason && (
        <p className="text-[11px] font-medium text-sub">{approval.block_reason}</p>
      )}
    </div>
  );
}

function DocShareApprovalPicker({
  open,
  target,
  docLabel,
  groups = [],
  loadingGroups = false,
  users = [],
  me,
  sending = false,
  onSelectGroup,
  onSelectUser,
  onClose,
}) {
  const [tab, setTab] = useState("group");
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (open) {
      setTab("group");
      setSearch("");
    }
  }, [open, target]);

  const officialCollabGroupId =
    target === "invoice" ? "group_private_salesxfinance" : "group_private_salesxlegal";
  const officialCollabName = target === "invoice" ? "salesxfinance" : "salesxlegal";

  const sortedFilteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (Array.isArray(groups) ? groups : []).filter((g) => {
      if (!g || !g.id) return false;
      if (!q) return true;
      return String(g.name || "").toLowerCase().includes(q);
    });
    return [...list].sort((a, b) => {
      const aOfficial =
        a.id === officialCollabGroupId ||
        String(a.name || "").trim().toLowerCase() === officialCollabName;
      const bOfficial =
        b.id === officialCollabGroupId ||
        String(b.name || "").trim().toLowerCase() === officialCollabName;
      if (aOfficial && !bOfficial) return -1;
      if (!aOfficial && bOfficial) return 1;
      return String(a.name || "").localeCompare(String(b.name || ""), "id", { sensitivity: "base" });
    });
  }, [groups, search, officialCollabGroupId, officialCollabName]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (Array.isArray(users) ? users : [])
      .filter(
        (u) =>
          u &&
          u.user_id &&
          u.user_id !== me?.user_id &&
          !u.is_bot &&
          u.role !== "assistant" &&
          u.user_id !== "user_circle_assistant" &&
          u.status !== "deleted"
      )
      .filter((u) => {
        if (!q) return true;
        return (
          String(u.name || "").toLowerCase().includes(q) ||
          String(u.department || "").toLowerCase().includes(q) ||
          String(u.job_title || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "id", { sensitivity: "base" }));
  }, [users, me?.user_id, search]);

  if (!open) return null;

  return (
    <div className="rounded-2xl border border-brand/30 bg-surface p-3 space-y-2.5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-extrabold text-ink">
          Kirim approval {docLabel} ke group atau rekan:
        </p>
        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-xl border border-border bg-surface2/60 p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => {
                setTab("group");
                setSearch("");
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 transition-colors cursor-pointer ${
                tab === "group" ? "bg-surface text-ink shadow-2xs" : "text-sub hover:text-ink"
              }`}
            >
              <Users className="h-3 w-3" />
              <span>Grup ({groups.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("personal");
                setSearch("");
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 transition-colors cursor-pointer ${
                tab === "personal" ? "bg-surface text-ink shadow-2xs" : "text-sub hover:text-ink"
              }`}
            >
              <User className="h-3 w-3" />
              <span>Personal ({filteredUsers.length})</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
            title="Tutup"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <SearchBar
        value={search}
        onChange={setSearch}
        placeholder={tab === "group" ? "Cari grup (misal: SalesxLegal / SalesxFinance)..." : "Cari rekan kerja atau divisi..."}
      />

      {loadingGroups && tab === "group" ? (
        <p className="py-2 text-center text-xs text-sub">Memuat daftar grup...</p>
      ) : tab === "group" ? (
        sortedFilteredGroups.length === 0 ? (
          <p className="py-2 text-xs text-sub">
            {groups.length === 0 ? "Anda belum bergabung ke grup mana pun." : "Tidak ada grup yang cocok."}
          </p>
        ) : (
          <div className="grid max-h-44 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-2">
            {sortedFilteredGroups.map((g) => {
              const isOfficial =
                g.id === officialCollabGroupId ||
                String(g.name || "").trim().toLowerCase() === officialCollabName;
              return (
                <button
                  key={g.id}
                  type="button"
                  disabled={sending}
                  onClick={() => onSelectGroup?.(g.id)}
                  className={`flex items-center justify-between gap-2 rounded-xl border p-2 text-left text-xs font-semibold transition hover:border-brand disabled:opacity-50 cursor-pointer ${
                    isOfficial ? "border-brand/40 bg-brand/5" : "border-border bg-surface2/35"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-xs font-extrabold text-brand">
                      #
                    </span>
                    <span className="truncate text-ink">{g.name}</span>
                  </div>
                  {isOfficial && (
                    <span className="shrink-0 rounded-md bg-brand/15 px-1.5 py-0.5 text-[10px] font-bold text-brand">
                      Resmi
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )
      ) : filteredUsers.length === 0 ? (
        <p className="py-2 text-xs text-sub">Tidak ada rekan yang cocok.</p>
      ) : (
        <div className="grid max-h-44 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-2">
          {filteredUsers.map((u) => (
            <button
              key={u.user_id}
              type="button"
              disabled={sending}
              onClick={() => onSelectUser?.(u.user_id)}
              className="flex items-center gap-2 rounded-xl border border-border bg-surface2/35 p-2 text-left text-xs font-semibold transition hover:border-brand disabled:opacity-50 cursor-pointer"
            >
              <Avatar user={u} size={24} showStatus={false} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-ink">{u.name}</p>
                {(u.department || u.job_title) && (
                  <p className="truncate text-[10.5px] font-normal text-sub">
                    {u.department || u.job_title}
                  </p>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function formatGmailAuthError(err, fallback = "Gagal terhubung ke akun Gmail.") {
  const code = String(err?.code || "");
  if (code === "auth/popup-closed-by-user") return "Popup login Gmail ditutup sebelum selesai.";
  if (code === "auth/popup-blocked") return "Popup login Gmail diblokir browser. Izinkan popup lalu coba lagi.";
  return err?.response?.data?.detail || err?.message || fallback;
}

async function ensureSalesGmailToken(forcePrompt = false) {
  if (!forcePrompt) {
    const existing = await getGmailAccessToken();
    if (existing) {
      return { token: existing, email: getConnectedGmailEmail() || "" };
    }
  }
  if (forcePrompt) {
    clearGmailAuth();
  }
  const authRes = await googleGmailOAuthSignIn();
  if (!authRes?.accessToken) {
    throw new Error("Token akses Gmail tidak diperoleh. Pastikan izin membaca & mengirim Gmail disetujui.");
  }
  return {
    token: authRes.accessToken,
    email: authRes.email || getConnectedGmailEmail() || "",
  };
}

function GmailThreadPickerBox({
  dealId,
  defaultQuery = "",
  linkedThreadId = "",
  onPickThread,
  picking = false,
  onClose,
}) {
  const [query, setQuery] = useState(defaultQuery || "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [threads, setThreads] = useState([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [accountEmail, setAccountEmail] = useState(() => getConnectedGmailEmail() || "");

  useEffect(() => {
    setQuery((prev) => prev || defaultQuery || "");
  }, [defaultQuery]);

  const loadThreads = async (searchText, forcePrompt = false) => {
    if (!dealId) return;
    setLoading(true);
    setError("");
    try {
      let authInfo = await ensureSalesGmailToken(forcePrompt);
      if (authInfo.email) setAccountEmail(authInfo.email);

      const postSearch = async (token) =>
        api.post(`/sales/deals/${dealId}/gmail/threads`, {
          gmail_access_token: token,
          query: String(searchText ?? query).trim(),
          max_results: 12,
        });

      let resp;
      try {
        resp = await postSearch(authInfo.token);
      } catch (err) {
        const status = err?.response?.status;
        const expired = Boolean(err?.response?.data?.gmail_auth_expired);
        if ((status === 401 || status === 403 || expired) && !forcePrompt) {
          authInfo = await ensureSalesGmailToken(true);
          if (authInfo.email) setAccountEmail(authInfo.email);
          resp = await postSearch(authInfo.token);
        } else {
          throw err;
        }
      }

      const data = resp?.data || {};
      if (data.account_email) setAccountEmail(data.account_email);
      setThreads(Array.isArray(data.threads) ? data.threads : []);
      setHasLoaded(true);
    } catch (err) {
      setError(formatGmailAuthError(err, "Gagal memuat daftar thread Gmail."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const existingToken = await getGmailAccessToken();
      if (existingToken && !cancelled && !hasLoaded && dealId) {
        loadThreads(defaultQuery || "", false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dealId]);

  return (
    <div className="space-y-2.5 rounded-xl border border-sky-200/80 bg-surface p-3 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-extrabold text-ink">Pilih Thread Email Awal (Gmail)</p>
          <p className="text-[11px] text-sub">
            {accountEmail
              ? `Akun terhubung: ${accountEmail}`
              : "Hubungkan Gmail untuk mencari riwayat email approach klien"}
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <SearchBar
          value={query}
          onChange={setQuery}
          variant="subtle"
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              loadThreads(query, false);
            }
          }}
          placeholder="Cari email klien, nama PT, atau subjek..."
          className="flex-1"
        />
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={loading}
            onClick={() => loadThreads(query, false)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-[11px] font-bold text-white shadow-2xs transition hover:bg-sky-700 disabled:opacity-55 cursor-pointer"
          >
            <RefreshCw className={`h-3 w-3 shrink-0 ${loading ? "animate-spin" : ""}`} />
            <span>
              {loading
                ? "Memuat..."
                : hasLoaded
                ? "Cari Thread"
                : accountEmail
                ? "Muat Thread"
                : "Hubungkan & Cari"}
            </span>
          </button>
          {accountEmail && (
            <button
              type="button"
              disabled={loading}
              onClick={() => loadThreads(query, true)}
              title="Ganti akun Gmail"
              className="inline-flex h-8 items-center rounded-lg border border-border bg-surface px-2.5 text-[11px] font-semibold text-sub transition hover:bg-surface2 hover:text-ink disabled:opacity-50 cursor-pointer"
            >
              Ganti Akun
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] font-medium text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/45 dark:text-rose-300">
          {error}
        </div>
      )}

      {hasLoaded && threads.length === 0 && !loading && !error && (
        <div className="rounded-lg border border-dashed border-border bg-surface2/40 px-3 py-3 text-center text-[11px] text-sub">
          Tidak ditemukan thread Gmail untuk kata kunci{" "}
          <span className="font-bold text-ink">{query || "(kosong)"}</span>. Coba ubah kata kunci atau kosongkan untuk melihat email terbaru.
        </div>
      )}

      {threads.length > 0 && (
        <div className="max-h-60 space-y-1.5 overflow-y-auto pr-0.5">
          {threads.map((th) => {
            const isSelected = Boolean(linkedThreadId && linkedThreadId === th.thread_id);
            const recentMsgs = Array.isArray(th.messages) ? th.messages.slice(-2) : [];
            return (
              <div
                key={th.thread_id}
                className={`rounded-xl border p-2.5 transition ${
                  isSelected
                    ? "border-sky-400 bg-sky-50/70 dark:border-sky-700 dark:bg-sky-950/40"
                    : "border-border bg-surface2/30 hover:border-sky-300 dark:hover:border-sky-700"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-xs font-bold text-ink">
                        {th.subject || "(Tanpa Subjek)"}
                      </p>
                      <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-extrabold text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                        {th.message_count || 1} email
                      </span>
                    </div>
                    <p className="truncate text-[11px] text-sub">
                      {th.from || th.to || "-"}
                      {th.last_message_date ? ` · ${th.last_message_date}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={picking}
                    onClick={() => onPickThread?.({ ...th, account_email: accountEmail })}
                    className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition cursor-pointer ${
                      isSelected
                        ? "bg-sky-600 text-white"
                        : "border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 dark:border-sky-800/70 dark:bg-sky-950/55 dark:text-sky-300 dark:hover:bg-sky-900/60"
                    }`}
                  >
                    {isSelected ? <Check className="h-3 w-3" /> : <Reply className="h-3 w-3" />}
                    <span>{isSelected ? "Terpilih" : "Pilih Thread"}</span>
                  </button>
                </div>
                {recentMsgs.length > 0 ? (
                  <div className="mt-1.5 space-y-1 border-t border-border/60 pt-1.5">
                    {recentMsgs.map((m, idx) => (
                      <p key={m.id || idx} className="truncate text-[10.5px] text-sub">
                        <span className="font-semibold text-ink/80">
                          {String(m.from || "").replace(/<[^>]+>/g, "").trim() || "Email"}:
                        </span>{" "}
                        {m.snippet || "(Tanpa pratinjau)"}
                      </p>
                    ))}
                  </div>
                ) : th.snippet ? (
                  <p className="mt-1 truncate text-[10.5px] text-sub">{th.snippet}</p>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function EmailThreadLinkerCard({ dealId, linkedThread, defaultQuery = "", onUpdated }) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleLink = async (th) => {
    if (!dealId || !th?.thread_id) return;
    setSaving(true);
    try {
      const { data } = await api.post(`/sales/deals/${dealId}/email-thread/link`, th);
      setPickerOpen(false);
      onUpdated?.(data?.deal || null, data?.email_thread || th);
      toast.success(`Thread "${th.subject || "Email"}" ditautkan ke deal.`);
    } catch (err) {
      toast.error(err?.response?.data?.detail || err?.message || "Gagal menautkan thread Gmail.");
    } finally {
      setSaving(false);
    }
  };

  const handleUnlink = async () => {
    if (!dealId) return;
    setSaving(true);
    try {
      const { data } = await api.delete(`/sales/deals/${dealId}/email-thread`);
      onUpdated?.(data?.deal || null, null);
      toast.success("Tautan thread Gmail dilepas dari deal.");
    } catch (err) {
      toast.error(err?.response?.data?.detail || err?.message || "Gagal melepas tautan thread.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="sm:col-span-2 rounded-xl border border-border bg-surface px-3.5 py-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-700 border border-sky-200 dark:border-sky-800/70 dark:bg-sky-950/55 dark:text-sky-300">
            <Reply className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-ink">
              Thread Email Awal Klien (Gmail)
            </p>
            <p className="text-[11px] text-sub">
              {linkedThread?.thread_id
                ? "Pengiriman NDA, PKS & Invoice via Email akan membalas thread ini agar history menyambung."
                : "Tautkan thread approach awal sales supaya pengiriman NDA, PKS & Invoice bisa langsung reply."}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={saving}
            onClick={() => setPickerOpen((v) => !v)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 text-[11px] font-bold text-sky-700 transition hover:bg-sky-100 dark:border-sky-800/70 dark:bg-sky-950/55 dark:text-sky-300 dark:hover:bg-sky-900/60 disabled:opacity-50 cursor-pointer"
          >
            <Mail className="h-3.5 w-3.5 shrink-0" />
            <span>{linkedThread?.thread_id ? "Ganti Thread" : "Tautkan Thread Gmail"}</span>
          </button>
          {linkedThread?.thread_id && (
            <button
              type="button"
              disabled={saving}
              onClick={handleUnlink}
              title="Lepas tautan thread"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-[11px] font-semibold text-sub transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:hover:border-rose-800/70 dark:hover:bg-rose-950/45 dark:hover:text-rose-300 disabled:opacity-50 cursor-pointer"
            >
              <Unlink className="h-3 w-3 shrink-0" />
              <span>Putus</span>
            </button>
          )}
        </div>
      </div>

      {linkedThread?.thread_id && (
        <div className="rounded-lg border border-sky-200/70 bg-sky-50/40 dark:border-sky-800/60 dark:bg-sky-950/30 px-3 py-2 text-xs space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="font-bold text-ink truncate">
              {linkedThread.subject || "(Tanpa Subjek)"}
            </span>
            <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-extrabold text-sky-700 dark:bg-sky-900/60 dark:text-sky-300">
              {linkedThread.message_count || 1} email dalam thread
            </span>
          </div>
          {(linkedThread.from || linkedThread.last_message_date) && (
            <p className="truncate text-[11px] text-sub">
              {linkedThread.from || "-"}
              {linkedThread.last_message_date ? ` · ${linkedThread.last_message_date}` : ""}
            </p>
          )}
          {Array.isArray(linkedThread.messages) && linkedThread.messages.length > 0 ? (
            <div className="space-y-0.5 border-t border-sky-200/60 dark:border-sky-800/60 pt-1">
              {linkedThread.messages.slice(-2).map((m, idx) => (
                <p key={m.id || idx} className="truncate text-[10.5px] text-sub">
                  <span className="font-semibold text-ink/80">
                    {String(m.from || "").replace(/<[^>]+>/g, "").trim() || "Email"}:
                  </span>{" "}
                  {m.snippet || "(Tanpa pratinjau)"}
                </p>
              ))}
            </div>
          ) : linkedThread.snippet ? (
            <p className="truncate text-[10.5px] text-sub">{linkedThread.snippet}</p>
          ) : null}
        </div>
      )}

      {pickerOpen && (
        <GmailThreadPickerBox
          dealId={dealId}
          defaultQuery={defaultQuery}
          linkedThreadId={linkedThread?.thread_id || ""}
          picking={saving}
          onPickThread={handleLink}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </div>
  );
}

function SalesGmailSendModal({
  open,
  target,
  customDoc = null,
  deal,
  form,
  linkedThread,
  attachments = [],
  docUrl = "",
  mailDocUrl = "",
  senderName = "Tim ASLI RI",
  onClose,
  onSent,
  onMailtoFallback,
}) {
  const docLabel =
    customDoc?.title || (target === "nda" ? "NDA" : target === "pks" ? "PKS" : "Invoice");
  const draftVersion = customDoc
    ? customDoc.draft_version || ""
    : target === "nda"
    ? form?.nda_draft_version
    : target === "pks"
    ? form?.pks_draft_version
    : "";
  const fileAttachments = useMemo(() => {
    if (!Array.isArray(attachments)) return [];
    return attachments
      .map((a) => {
        if (!a) return null;
        const urlMatch = String(a.url || "").match(/\/api\/files\/([^/?#]+)/);
        const resolvedId = String(a.id || (urlMatch ? urlMatch[1] : "") || "").trim();
        if (!resolvedId) return null;
        return { ...a, _resolvedId: resolvedId };
      })
      .filter(Boolean);
  }, [attachments]);

  const [selectedThread, setSelectedThread] = useState(null);
  const [replyInThread, setReplyInThread] = useState(false);
  const [showThreadPicker, setShowThreadPicker] = useState(false);
  const [toEmail, setToEmail] = useState("");
  const [ccEmail, setCcEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [selectedAttIds, setSelectedAttIds] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || !target) return;
    const baseCopy = buildSalesDocumentCopy(
      { ...(deal || {}), ...(form || {}) },
      { docLabel, draftVersion, docUrl, senderName }
    );
    const hasLinked = Boolean(linkedThread?.thread_id);
    setSelectedThread(hasLinked ? linkedThread : null);
    setReplyInThread(hasLinked);
    setShowThreadPicker(false);
    setToEmail(String(form?.client_pic_email || "").trim());
    setCcEmail("");
    if (hasLinked && linkedThread?.subject) {
      const cleanSubj = String(linkedThread.subject).replace(/^re:\s*/i, "").trim();
      setSubject(cleanSubj ? `Re: ${cleanSubj}` : baseCopy.subject);
    } else {
      setSubject(baseCopy.subject);
    }
    setBodyText(baseCopy.message);
    const taggedVers = fileAttachments
      .map((a) => String(a.sales_version || "").trim())
      .filter(Boolean);
    let defaultAtts = fileAttachments;
    if (taggedVers.length > 0) {
      const targetVer = String(draftVersion || "").trim();
      const matchedCurrent = targetVer
        ? fileAttachments.filter((a) => String(a.sales_version || "").trim() === targetVer)
        : [];
      if (matchedCurrent.length > 0) {
        defaultAtts = matchedCurrent;
      } else {
        const highestVer = [...taggedVers].sort((a, b) => {
          const na = Number((a.match(/(\d+)/) || [])[1] || 0);
          const nb = Number((b.match(/(\d+)/) || [])[1] || 0);
          return nb - na;
        })[0];
        const matchedHighest = fileAttachments.filter(
          (a) => String(a.sales_version || "").trim() === highestVer
        );
        if (matchedHighest.length > 0) defaultAtts = matchedHighest;
      }
    }
    setSelectedAttIds(defaultAtts.map((a) => a._resolvedId));
    setError("");
  }, [open, target]);

  const handleToggleReplyMode = (nextReply) => {
    setReplyInThread(nextReply);
    if (nextReply && selectedThread?.subject) {
      const cleanSubj = String(selectedThread.subject).replace(/^re:\s*/i, "").trim();
      if (cleanSubj) setSubject(`Re: ${cleanSubj}`);
    } else if (!nextReply) {
      const baseCopy = buildSalesDocumentCopy(
        { ...(deal || {}), ...(form || {}) },
        { docLabel, draftVersion, docUrl, senderName }
      );
      setSubject(baseCopy.subject);
    }
  };

  const handlePickThreadInModal = (th) => {
    setSelectedThread(th);
    setReplyInThread(true);
    setShowThreadPicker(false);
    if (th?.subject) {
      const cleanSubj = String(th.subject).replace(/^re:\s*/i, "").trim();
      if (cleanSubj) setSubject(`Re: ${cleanSubj}`);
    }
  };

  const toggleAttachment = (attId) => {
    setSelectedAttIds((prev) =>
      prev.includes(attId) ? prev.filter((id) => id !== attId) : [...prev, attId]
    );
  };

  const handleConfirmSend = async (e) => {
    e?.preventDefault?.();
    if (!deal?.id || !target || sending) return;
    const cleanTo = String(toEmail || "").trim();
    if (!cleanTo || !cleanTo.includes("@")) {
      setError("Masukkan alamat email tujuan (Kepada) yang valid.");
      return;
    }
    if (!String(bodyText || "").trim()) {
      setError("Isi pesan email tidak boleh kosong.");
      return;
    }
    if (replyInThread && !selectedThread?.thread_id) {
      setError("Pilih thread email terlebih dahulu atau ubah mode ke Email Baru.");
      return;
    }

    setSending(true);
    setError("");
    try {
      let authInfo = await ensureSalesGmailToken(false);
      const sendReq = async (token, accountEmail) =>
        api.post(`/sales/deals/${deal.id}/documents/${target}/send-gmail`, {
          gmail_access_token: token,
          account_email: accountEmail || "",
          to_email: cleanTo,
          cc_email: String(ccEmail || "").trim(),
          subject: String(subject || "").trim(),
          body: String(bodyText || "").trim(),
          reply_in_thread: Boolean(replyInThread && selectedThread?.thread_id),
          thread_id: replyInThread ? selectedThread?.thread_id || "" : "",
          in_reply_to: replyInThread ? selectedThread?.last_message_id || "" : "",
          references: replyInThread ? selectedThread?.references || "" : "",
          attach_files: selectedAttIds.length > 0,
          attachment_ids: selectedAttIds,
        });

      let resp;
      try {
        resp = await sendReq(authInfo.token, authInfo.email);
      } catch (err) {
        const status = err?.response?.status;
        const expired = Boolean(err?.response?.data?.gmail_auth_expired);
        if (status === 401 || status === 403 || expired) {
          if (status === 403 && !expired) throw err;
          authInfo = await ensureSalesGmailToken(true);
          resp = await sendReq(authInfo.token, authInfo.email);
        } else {
          throw err;
        }
      }

      onSent?.(resp?.data || {});
      onClose?.();
    } catch (err) {
      setError(formatGmailAuthError(err, `Gagal mengirim ${docLabel} via Gmail.`));
    } finally {
      setSending(false);
    }
  };

  if (!open || !target) return null;

  const connectedEmail = getConnectedGmailEmail() || selectedThread?.account_email || "";

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !sending && onClose?.()}>
      <DialogContent className="max-w-2xl overflow-hidden bg-[var(--c-surface)] p-0">
        <DialogHeader className="border-b border-border bg-surface2/40 px-5 py-4 text-left">
          <div className="flex items-center gap-2.5 pr-6">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800/70 dark:bg-sky-950/55 dark:text-sky-300">
              {replyInThread && selectedThread?.thread_id ? (
                <Reply className="h-4 w-4" />
              ) : (
                <Mail className="h-4 w-4" />
              )}
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-base font-extrabold text-ink">
                Konfirmasi Kirim {docLabel} via Gmail
              </DialogTitle>
              <DialogDescription className="text-xs text-sub">
                {form?.company_name || deal?.company_name || "Klien"}
                {connectedEmail ? ` · Akun pengirim: ${connectedEmail}` : ""}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleConfirmSend} className="flex max-h-[78vh] flex-col overflow-hidden">
          <div className="flex-1 space-y-3.5 overflow-y-auto px-5 py-4">
            {/* Mode Toggle: Reply Thread vs New Email */}
            <div className="rounded-xl border border-border bg-surface2/35 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg bg-surface p-0.5 border border-border">
                  <button
                    type="button"
                    onClick={() => handleToggleReplyMode(true)}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-bold transition cursor-pointer ${
                      replyInThread
                        ? "bg-sky-600 text-white shadow-2xs"
                        : "text-sub hover:text-ink"
                    }`}
                  >
                    <Reply className="h-3 w-3" />
                    <span>Balas Thread Email Awal</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleReplyMode(false)}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-bold transition cursor-pointer ${
                      !replyInThread
                        ? "bg-brand text-white shadow-2xs"
                        : "text-sub hover:text-ink"
                    }`}
                  >
                    <Mail className="h-3 w-3" />
                    <span>Email Baru</span>
                  </button>
                </div>

                {replyInThread && (
                  <button
                    type="button"
                    onClick={() => setShowThreadPicker((v) => !v)}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 text-[11px] font-bold text-sky-700 hover:bg-sky-100 dark:border-sky-800/70 dark:bg-sky-950/55 dark:text-sky-300 dark:hover:bg-sky-900/60 cursor-pointer"
                  >
                    <Search className="h-3 w-3" />
                    <span>{selectedThread?.thread_id ? "Ganti Thread" : "Cari & Pilih Thread"}</span>
                  </button>
                )}
              </div>

              {replyInThread && selectedThread?.thread_id && (
                <div className="rounded-lg border border-sky-200/80 bg-sky-50/50 dark:border-sky-800/60 dark:bg-sky-950/30 px-3 py-2 text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-bold text-ink truncate">
                      Membalas thread: {selectedThread.subject || "(Tanpa Subjek)"}
                    </span>
                    <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-extrabold text-sky-700 dark:bg-sky-900/60 dark:text-sky-300">
                      {selectedThread.message_count || 1} email sebelumnya
                    </span>
                  </div>
                  {Array.isArray(selectedThread.messages) && selectedThread.messages.length > 0 && (
                    <div className="space-y-1 border-t border-sky-200/60 dark:border-sky-800/60 pt-1">
                      {selectedThread.messages.slice(-3).map((m, idx) => (
                        <p key={m.id || idx} className="truncate text-[10.5px] text-sub">
                          <span className="font-semibold text-ink/85">
                            {String(m.from || "").replace(/<[^>]+>/g, "").trim() || "Email"}:
                          </span>{" "}
                          {m.snippet || "(Tanpa pratinjau)"}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {replyInThread && !selectedThread?.thread_id && !showThreadPicker && (
                <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 dark:border-amber-800/70 dark:bg-amber-950/45 dark:text-amber-300 rounded-lg px-2.5 py-1.5">
                  Belum ada thread email awal yang dipilih. Klik{" "}
                  <button
                    type="button"
                    onClick={() => setShowThreadPicker(true)}
                    className="font-bold underline cursor-pointer"
                  >
                    Cari &amp; Pilih Thread
                  </button>{" "}
                  atau pilih mode Email Baru.
                </p>
              )}

              {showThreadPicker && (
                <GmailThreadPickerBox
                  dealId={deal?.id}
                  defaultQuery={form?.client_pic_email || form?.company_name || ""}
                  linkedThreadId={selectedThread?.thread_id || ""}
                  onPickThread={handlePickThreadInModal}
                  onClose={() => setShowThreadPicker(false)}
                />
              )}
            </div>

            {/* Recipient & Subject */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">
                  Kepada (Email Klien) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={toEmail}
                  onChange={(e) => setToEmail(e.target.value)}
                  placeholder="nama@perusahaan.co.id"
                  className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs text-ink outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">
                  CC (Opsional, pisahkan koma)
                </label>
                <input
                  type="text"
                  value={ccEmail}
                  onChange={(e) => setCcEmail(e.target.value)}
                  placeholder="legal@klien.co.id, finance@..."
                  className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs text-ink outline-none focus:border-brand"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-sub">Subjek Email</label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-ink outline-none focus:border-brand"
                />
              </div>
            </div>

            {/* Body */}
            <div>
              <label className="mb-1 block text-xs font-semibold text-sub">Isi Email</label>
              <textarea
                rows={6}
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface p-3 text-xs leading-relaxed text-ink outline-none focus:border-brand"
              />
            </div>

            {/* File Attachments */}
            {fileAttachments.length > 0 && (
              <div className="rounded-xl border border-border bg-surface2/30 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink">
                    Lampirkan File Dokumen ({selectedAttIds.length}/{fileAttachments.length})
                  </span>
                  <span className="text-[10.5px] text-sub">Otomatis terlampir di email</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {fileAttachments.map((att) => {
                    const aid = att._resolvedId;
                    const checked = selectedAttIds.includes(aid);
                    return (
                      <button
                        key={aid}
                        type="button"
                        onClick={() => toggleAttachment(aid)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                          checked
                            ? "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-700/70 dark:bg-sky-950/55 dark:text-sky-200"
                            : "border-border bg-surface text-sub opacity-70"
                        }`}
                      >
                        <Paperclip className="h-3 w-3 shrink-0" />
                        <span className="max-w-[200px] truncate">{att.name || "Dokumen"}</span>
                        {att.sales_version && (
                          <span className="rounded bg-indigo-100 px-1 py-0.5 text-[9.5px] font-extrabold text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300">
                            {att.sales_version}
                          </span>
                        )}
                        {checked && <Check className="h-3 w-3 text-sky-600 dark:text-sky-400" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/45 dark:text-rose-300">
                {error}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-[var(--c-surface)] px-5 py-3.5">
            {mailDocUrl ? (
              <a
                href={mailDocUrl}
                onClick={() => {
                  onMailtoFallback?.();
                  onClose?.();
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[11px] font-semibold text-sub transition hover:bg-surface2 hover:text-ink"
              >
                <ExternalLink className="h-3 w-3 shrink-0" />
                <span>Buka App Email (mailto:)</span>
              </a>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={sending}
                onClick={onClose}
                className="inline-flex h-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface px-4 text-xs font-bold text-sub transition hover:bg-surface2 hover:text-ink disabled:opacity-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={sending}
                className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 text-xs font-bold text-white shadow-xs transition hover:bg-sky-700 disabled:opacity-55 cursor-pointer"
              >
                {replyInThread && selectedThread?.thread_id ? (
                  <Reply className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Send className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>
                  {sending
                    ? "Mengirim via Gmail..."
                    : replyInThread && selectedThread?.thread_id
                    ? "Konfirmasi & Balas Thread"
                    : "Konfirmasi & Kirim via Gmail"}
                </span>
              </button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SyncedTaskPreviewField({
  label,
  teamLabel,
  docLabel = "Dokumen",
  previewUrl,
  attachments = [],
  versions = [],
  canUpload = false,
  uploading = false,
  nextVersionLabel = "v1.0",
  approval = null,
  taskId,
  taskKey,
  waDocUrl,
  mailDocUrl,
  linkedThread = null,
  onUploadVersion,
  onSendDocument,
  onOpenGmailModal,
  onCloseDrawer,
  isCreate,
}) {
  const { t: tr } = useApp();
  const safeUrl = normalizeExplicitLinkInput(previewUrl) || normalizeSafeHttpUrl(previewUrl);
  const attList = Array.isArray(attachments) ? attachments : [];
  const versionList = Array.isArray(versions) ? versions : [];
  const hasDocContent = Boolean(safeUrl || attList.length > 0);
  const isFullyApproved = Boolean(approval?.is_fully_approved);
  const canSendToClient = Boolean(hasDocContent && isFullyApproved);

  const fileInputRef = useRef(null);
  const [pendingFiles, setPendingFiles] = useState([]);
  const [linkDraft, setLinkDraft] = useState("");
  const [noteDraft, setNoteDraft] = useState("");
  const [showVersions, setShowVersions] = useState(false);

  const lockHint = !hasDocContent
    ? `Unggah file atau tambahkan link ${docLabel} & lengkapi approval 2/2 agar tombol kirim aktif`
    : !isFullyApproved
    ? `Terkunci: butuh approval ${approval?.missing_roles_label || "2 pihak"} (${approval?.count || 0}/2)`
    : "";

  const handleFilesSelected = (e) => {
    const picked = Array.from(e.target.files || []);
    if (picked.length > 0) {
      setPendingFiles((prev) => [...prev, ...picked].slice(0, 15));
    }
    e.target.value = "";
  };

  const handleUploadSubmit = async () => {
    if (uploading || isCreate || !canUpload) return;
    const cleanLink = linkDraft.trim();
    if (pendingFiles.length === 0 && !cleanLink) return;
    const ok = await onUploadVersion?.({
      files: pendingFiles,
      linkUrl: cleanLink,
      note: noteDraft.trim(),
    });
    if (ok) {
      setPendingFiles([]);
      setLinkDraft("");
      setNoteDraft("");
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-sub">{label}</label>
          {versionList.length > 0 && (
            <button
              type="button"
              onClick={() => setShowVersions((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800/70 dark:bg-indigo-950/55 dark:text-indigo-300 dark:hover:bg-indigo-900/60 cursor-pointer"
            >
              <History className="h-2.5 w-2.5" />
              <span>{versionList.length} versi ({versionList[0]?.version || nextVersionLabel})</span>
            </button>
          )}
        </div>
        {!isCreate && taskId && taskKey && (
          <Link
            to={`/tasks?task=${taskId}`}
            onClick={() => onCloseDrawer?.()}
            title={tr("sales_drawer_open_task_tooltip", "Buka card tugas {key}").replace("{key}", taskKey)}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold text-sub transition hover:bg-surface2 hover:text-brand"
          >
            <span>{taskKey}</span>
            <ArrowUpRight className="h-3 w-3" />
          </Link>
        )}
      </div>

      {/* Expandable Version Tracking List */}
      {showVersions && versionList.length > 0 && (
        <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-indigo-200/70 bg-indigo-50/30 dark:border-indigo-800/60 dark:bg-indigo-950/25 p-2.5">
          {versionList.map((v) => (
            <div
              key={v.id || v.version}
              className="rounded-lg border border-border/70 bg-surface px-2.5 py-2 text-[11px]"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5">
                  <span className="rounded bg-indigo-100 px-1.5 py-0.5 font-extrabold text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300">
                    {v.version}
                  </span>
                  <span className="font-bold text-ink">{v.uploaded_by_name || teamLabel}</span>
                </div>
                <span className="text-[10px] text-sub">{formatFeedbackTimestamp(v.created_at)}</span>
              </div>
              {v.note && <p className="mt-1 text-ink/90">{v.note}</p>}
              {Array.isArray(v.files) && v.files.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {v.files.map((f, idx) => (
                    <button
                      key={f.id || `${v.version}-${idx}`}
                      type="button"
                      onClick={() =>
                        void downloadAttachment(f).catch((err) =>
                          toast.error(err?.message || "Gagal mengunduh file.")
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-surface2/60 px-2 py-0.5 text-[10px] font-semibold text-ink hover:border-brand hover:text-brand cursor-pointer"
                    >
                      <FileText className="h-2.5 w-2.5 shrink-0" />
                      <span className="max-w-[160px] truncate">{f.name}</span>
                    </button>
                  ))}
                </div>
              )}
              {normalizeSafeHttpUrl(v.link_url) && (
                <div className="mt-1">
                  <a
                    href={normalizeSafeHttpUrl(v.link_url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-brand hover:underline"
                  >
                    <Link2 className="h-2.5 w-2.5" />
                    <span className="max-w-[260px] truncate">{v.link_url}</span>
                  </a>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Synced Attachments + Preview Link */}
      {hasDocContent ? (
        <div className="space-y-2 rounded-xl border border-border bg-surface px-3 py-2.5">
          {safeUrl && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SmartLinkChip href={safeUrl} autoResolve className="min-w-0" />
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-border bg-surface2/60 px-2.5 text-[11px] font-bold text-ink transition hover:border-brand/40 hover:text-brand"
              >
                {tr("sales_drawer_btn_open_link", "Buka Link")}
                <ArrowUpRight className="h-3 w-3" />
              </a>
            </div>
          )}

          {attList.length > 0 && (
            <div className={`space-y-1.5 ${safeUrl ? "border-t border-border/60 pt-2" : ""}`}>
              <div className="flex flex-wrap gap-1.5">
                {attList.map((att, idx) => {
                  const sz = formatFileBytes(att.size);
                  return (
                    <button
                      key={att.id || `${att.url}-${idx}`}
                      type="button"
                      onClick={() =>
                        void downloadAttachment(att).catch((err) =>
                          toast.error(err?.message || "Gagal mengunduh file.")
                        )
                      }
                      className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-border bg-surface2/50 px-2.5 py-1.5 text-[11px] font-semibold text-ink transition hover:border-brand hover:text-brand cursor-pointer"
                      title={att.name}
                    >
                      <FileText className="h-3.5 w-3.5 shrink-0 text-brand" />
                      {att.sales_version && (
                        <span className="shrink-0 rounded bg-indigo-100 px-1 py-0.5 text-[9.5px] font-extrabold text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300">
                          {att.sales_version}
                        </span>
                      )}
                      <span className="max-w-[180px] truncate">{att.name || "Dokumen"}</span>
                      {sz && <span className="shrink-0 text-[10px] text-sub">{sz}</span>}
                      <Download className="h-3 w-3 shrink-0 opacity-70" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-xl border border-dashed border-border bg-surface/60 px-3.5 py-2.5 text-xs text-sub">
          <Link2 className="h-3.5 w-3.5 shrink-0 opacity-60" />
          <span>
            {taskId
              ? tr(
                  "sales_drawer_preview_empty_linked",
                  "Belum ada file atau link di bagian Preview card tugas {team}"
                ).replace("{team}", teamLabel)
              : isCreate
              ? tr(
                  "sales_drawer_preview_empty_create",
                  "Otomatis tersinkronisasi dari Preview card tugas {team} setelah deal dibuat"
                ).replace("{team}", teamLabel)
              : tr(
                  "sales_drawer_preview_empty_unlinked",
                  "Otomatis muncul saat {team} mengunggah file atau menambahkan link"
                ).replace("{team}", teamLabel)}
          </span>
        </div>
      )}

      {/* Direct Multi-File + Link Upload Bar with right-side Send button (Legal/Finance/Admin) */}
      {!isCreate && canUpload && (
        <div className="rounded-xl border border-border/90 bg-surface p-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-ink">
              Upload {docLabel} ({nextVersionLabel}) · sinkron ke {taskKey || `card ${teamLabel}`}
            </span>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              onChange={handleFilesSelected}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-surface2/60 px-2.5 text-[11px] font-bold text-ink transition hover:border-brand hover:text-brand cursor-pointer"
            >
              <Paperclip className="h-3 w-3" />
              <span>Tambah File</span>
            </button>
          </div>

          {pendingFiles.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {pendingFiles.map((pf, idx) => (
                <span
                  key={`${pf.name}-${pf.size}-${idx}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-800 dark:border-indigo-800/70 dark:bg-indigo-950/55 dark:text-indigo-300"
                >
                  <FileText className="h-3 w-3 shrink-0" />
                  <span className="max-w-[160px] truncate">{pf.name}</span>
                  <button
                    type="button"
                    onClick={() => setPendingFiles((prev) => prev.filter((_, i) => i !== idx))}
                    className="ml-0.5 text-indigo-500 hover:text-rose-600 dark:text-indigo-300 dark:hover:text-rose-400 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="grid flex-1 grid-cols-1 gap-1.5 sm:grid-cols-2">
              <input
                type="url"
                value={linkDraft}
                onChange={(e) => setLinkDraft(e.target.value)}
                placeholder="Link preview Google Docs/Drive (opsional)..."
                className="h-8 w-full rounded-lg border border-border bg-surface2/40 px-2.5 text-xs text-ink outline-none focus:border-brand"
              />
              <input
                type="text"
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder={`Catatan versi ${nextVersionLabel} (opsional)...`}
                className="h-8 w-full rounded-lg border border-border bg-surface2/40 px-2.5 text-xs text-ink outline-none focus:border-brand"
              />
            </div>
            <button
              type="button"
              disabled={uploading || (pendingFiles.length === 0 && !linkDraft.trim())}
              onClick={handleUploadSubmit}
              className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-brand px-3.5 text-xs font-bold text-white shadow-xs transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5 shrink-0" />
              <span>{uploading ? "Mengirim..." : "Send"}</span>
            </button>
          </div>
        </div>
      )}

      {/* Gated Client Document Send Bar */}
      {!isCreate && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-surface2/40 px-3 py-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {!canSendToClient ? (
              <Lock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            )}
            <span className="text-[11px] font-semibold text-sub truncate">
              {canSendToClient
                ? `${docLabel} siap dikirim ke klien (Approval 2/2 lengkap)`
                : lockHint}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {canSendToClient && waDocUrl ? (
              <a
                href={waDocUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onSendDocument?.("whatsapp", safeUrl)}
                title={tr(
                  "sales_drawer_send_wa_doc_tooltip",
                  "Kirim {doc} ke Klien via WhatsApp (otomatis ubah posisi ke Di Klien)"
                ).replace("{doc}", docLabel)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-[11px] font-bold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
              >
                <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                <span>Kirim Surat WA</span>
              </a>
            ) : (
              <button
                type="button"
                disabled
                title={lockHint}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[11px] font-bold text-sub opacity-50 cursor-not-allowed"
              >
                <Lock className="h-3 w-3 shrink-0" />
                <span>Kirim Surat WA</span>
              </button>
            )}

            {canSendToClient ? (
              <button
                type="button"
                onClick={() => onOpenGmailModal?.(safeUrl)}
                title={
                  linkedThread?.thread_id
                    ? `Balas thread Gmail "${linkedThread.subject || docLabel}" & lampirkan file ${docLabel}`
                    : tr(
                        "sales_drawer_send_email_doc_tooltip",
                        "Kirim {doc} ke Klien via Email (otomatis ubah posisi ke Di Klien)"
                      ).replace("{doc}", docLabel)
                }
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 text-[11px] font-bold text-sky-700 transition hover:bg-sky-100 dark:border-sky-800/70 dark:bg-sky-950/55 dark:text-sky-300 dark:hover:bg-sky-900/60 cursor-pointer"
              >
                {linkedThread?.thread_id ? (
                  <Reply className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Mail className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>
                  {linkedThread?.thread_id ? "Balas Thread Email" : "Kirim Surat Email"}
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled
                title={lockHint}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[11px] font-bold text-sub opacity-50 cursor-not-allowed"
              >
                <Lock className="h-3 w-3 shrink-0" />
                <span>Kirim Surat Email</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function AutoAssignedPicField({
  label,
  teamLabel,
  assigned,
  acceptedPics = [],
  pendingCount = 0,
  isCreate = false,
}) {
  const { t: tr } = useApp();
  const pics = Array.isArray(acceptedPics) ? acceptedPics : [];
  const pendingText =
    pendingCount > 0
      ? tr("sales_drawer_pic_waiting_count", "Menunggu {team} ({count} diundang)")
          .replace("{team}", teamLabel)
          .replace("{count}", String(pendingCount))
      : tr("sales_drawer_pic_waiting_confirm", "Menunggu konfirmasi {team}").replace(
          "{team}",
          teamLabel
        );
  const emptyText = tr("sales_drawer_pic_auto_fill", "Otomatis terisi saat {team} terima tugas").replace(
    "{team}",
    teamLabel
  );

  return (
    <div>
      <label className="mb-1.5 block text-xs font-semibold text-sub">{label}</label>
      {pics.length > 0 ? (
        <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-xl border border-border bg-surface px-2.5 py-1.5">
          {pics.map((pic) => (
            <span
              key={pic.user_id || pic.name}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300"
            >
              <CheckCircle2 className="h-3 w-3 shrink-0" />
              <span>{pic.name}</span>
            </span>
          ))}
          {pendingCount > 0 && (
            <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-medium text-sub">
              · {pendingCount} {tr("sales_drawer_pic_waiting_suffix", "menunggu")}
            </span>
          )}
        </div>
      ) : assigned ? (
        <div
          title={pendingText}
          className="flex h-9 items-center gap-2 overflow-hidden rounded-xl border border-dashed border-amber-300/80 bg-amber-50/40 px-3 text-xs font-medium text-amber-800 dark:bg-amber-950/20 dark:text-amber-300"
        >
          <Clock className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate whitespace-nowrap">{pendingText}</span>
        </div>
      ) : (
        <div
          title={emptyText}
          className="flex h-9 items-center gap-2 overflow-hidden rounded-xl border border-dashed border-border bg-surface/60 px-3 text-xs text-sub"
        >
          <Users className="h-3.5 w-3.5 shrink-0 opacity-60" />
          <span className="truncate whitespace-nowrap">{emptyText}</span>
        </div>
      )}
    </div>
  );
}

export default function SalesDealDrawer({
  open,
  loading = false,
  loadingTitle = "",
  deal,
  initialTab = "utama",
  directory = [],
  customBottlenecks = [],
  onCustomBottlenecksChanged,
  pipelineId = "default",
  accessiblePipelines = [],
  canManageSettings = false,
  me,
  canDelete = false,
  onClose,
  onSaved,
  onDeleted,
  onTaskCreated,
}) {
  const { t: tr, tasks: ctxTasks = [], users: ctxUsers = [], orgUnits = [], reloadTasks } = useApp();
  const navigate = useNavigate();
  const isCreate = !loading && !deal?.id;
  const [activeTab, setActiveTab] = useState(initialTab || "utama");
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [openingLegalDm, setOpeningLegalDm] = useState(false);
  const [creatingTaskKind, setCreatingTaskKind] = useState(null);
  const [justAssignedKinds, setJustAssignedKinds] = useState({});
  const [savingBottleneck, setSavingBottleneck] = useState(false);
  const [togglingBnId, setTogglingBnId] = useState(null);
  const [localCustomBottlenecks, setLocalCustomBottlenecks] = useState([]);
  const [showCustomBnInput, setShowCustomBnInput] = useState(false);
  const [customBnDraft, setCustomBnDraft] = useState("");
  const [savingCustomBn, setSavingCustomBn] = useState(false);
  const [deletingCustomBnKey, setDeletingCustomBnKey] = useState(null);
  const customBnInputRef = useRef(null);
  const [sendingFeedbackTarget, setSendingFeedbackTarget] = useState(null);
  const [approvingTarget, setApprovingTarget] = useState(null);
  const [localApprovedTargets, setLocalApprovedTargets] = useState({});
  const [localFeedbackLogs, setLocalFeedbackLogs] = useState({ nda: null, pks: null, invoice: null });
  const [sharePickerTarget, setSharePickerTarget] = useState(null);
  const [shareGroups, setShareGroups] = useState(null);
  const [shareLoading, setShareLoading] = useState(false);
  const [sharingTarget, setSharingTarget] = useState(null);
  const [uploadingTarget, setUploadingTarget] = useState(null);
  const [removingDocFileKey, setRemovingDocFileKey] = useState(null);
  const [withdrawingPicTarget, setWithdrawingPicTarget] = useState(null);
  const [localDocOverrides, setLocalDocOverrides] = useState({ nda: null, pks: null, invoice: null });
  const [localDeadlines, setLocalDeadlines] = useState({});
  const [localCustomDocs, setLocalCustomDocs] = useState(null);
  const [negotiatingDeadlineTarget, setNegotiatingDeadlineTarget] = useState(null);
  const [creatingCustomTeam, setCreatingCustomTeam] = useState(null);
  const [deletingCustomDocId, setDeletingCustomDocId] = useState(null);
  const [localEmailThread, setLocalEmailThread] = useState(undefined);
  const [gmailModalTarget, setGmailModalTarget] = useState(null);
  const [gmailModalDocUrl, setGmailModalDocUrl] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [escalateModalOpen, setEscalateModalOpen] = useState(false);
  const [escalateRecipientIds, setEscalateRecipientIds] = useState([]);
  const [escalateSearch, setEscalateSearch] = useState("");
  const [escalatePriority, setEscalatePriority] = useState("urgent");
  const [escalateNote, setEscalateNote] = useState("");
  const [escalateCustomMsg, setEscalateCustomMsg] = useState("");
  const [escalateEditingMsg, setEscalateEditingMsg] = useState(false);
  const [escalateSubmitting, setEscalateSubmitting] = useState(false);

  // Quick Meeting Awal state (when stage === "initial_meeting")
  const [quickMeeting, setQuickMeeting] = useState({
    title: "",
    date: addDaysIsoDate(1),
    start_time: "10:00",
    end_time: "11:00",
    location_type: "online",
    location: "Google Meet",
    attendee_ids: [],
    include_client_email: true,
  });
  const [quickMeetingSearch, setQuickMeetingSearch] = useState("");
  const [creatingQuickMeeting, setCreatingQuickMeeting] = useState(false);
  const [createdQuickMeeting, setCreatedQuickMeeting] = useState(null);
  const [autoScheduleOnSave, setAutoScheduleOnSave] = useState(false);
  const [quickMeetingTouchedTitle, setQuickMeetingTouchedTitle] = useState(false);

  const localizedStages = useMemo(() => getLocalizedSalesStages(tr), [tr]);
  const localizedStageMap = useMemo(
    () => Object.fromEntries(localizedStages.map((s) => [s.key, s])),
    [localizedStages]
  );
  const localizedLegalStatuses = useMemo(() => getLocalizedLegalStatusOptions(tr), [tr]);
  const localizedLegalPositions = useMemo(() => getLocalizedLegalPositionOptions(tr), [tr]);
  const localizedInvoiceStatuses = useMemo(() => getLocalizedInvoiceStatusOptions(tr), [tr]);
  const localizedFollowupPresets = useMemo(() => getLocalizedFollowupPresets(tr), [tr]);
  const localizedRemindBeforeOpts = useMemo(() => getLocalizedRemindBeforeOptions(tr), [tr]);
  const localizedRepeatReminderOpts = useMemo(() => getLocalizedRepeatReminderOptions(tr), [tr]);

  const mergedBottleneckOptions = useMemo(() => {
    const combined = getLocalizedBottleneckOptions(
      [...(Array.isArray(customBottlenecks) ? customBottlenecks : []), ...localCustomBottlenecks],
      tr
    );
    if (
      form.bottleneck_type &&
      form.bottleneck_type !== "none" &&
      !combined.some((b) => b.key === form.bottleneck_type)
    ) {
      combined.push({
        key: form.bottleneck_type,
        label: deal?.bottleneck_label || form.bottleneck_type,
        tone: "amber",
        isCustom: true,
      });
    }
    return combined;
  }, [
    customBottlenecks,
    localCustomBottlenecks,
    tr,
    form.bottleneck_type,
    deal?.bottleneck_label,
  ]);

  const savedCustomBottlenecks = useMemo(
    () => mergedBottleneckOptions.filter((b) => b.isCustom),
    [mergedBottleneckOptions]
  );

  useEffect(() => {
    if (!showCustomBnInput) return;
    const timer = setTimeout(() => {
      customBnInputRef.current?.focus();
    }, 60);
    return () => clearTimeout(timer);
  }, [showCustomBnInput]);

  const mergedBottleneckMap = useMemo(
    () => ({
      ...BOTTLENECK_MAP,
      ...Object.fromEntries(mergedBottleneckOptions.map((b) => [b.key, b])),
    }),
    [mergedBottleneckOptions]
  );

  // Track active drawer session & user-edited fields so background WebSocket/overview
  // refreshes never overwrite unsaved edits or kick the user back to Tab 1.
  const activeSessionRef = useRef("__closed__");
  const dirtyFieldsRef = useRef(new Set());

  const { salesTeam, legalTeam, financeTeam, allHumans } = useMemo(
    () => partitionSalesDirectory(directory),
    [directory]
  );

  const meetingParticipantCandidates = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const u of [...allHumans, ...(Array.isArray(ctxUsers) ? ctxUsers : [])]) {
      if (
        !u ||
        !u.user_id ||
        u.is_bot ||
        u.role === "assistant" ||
        u.status === "deleted" ||
        u.user_id === "user_circle_assistant" ||
        seen.has(u.user_id)
      ) {
        continue;
      }
      seen.add(u.user_id);
      list.push(u);
    }
    return list;
  }, [allHumans, ctxUsers]);

  const escalationCandidateGroups = useMemo(() => {
    const othersOnly = meetingParticipantCandidates.filter(
      (u) => !me?.user_id || u.user_id !== me.user_id
    );
    const pool = othersOnly.length > 0 ? othersOnly : meetingParticipantCandidates;
    const leaders = [];
    const members = [];
    for (const u of pool) {
      if (isEscalationLeaderUser(u)) leaders.push(u);
      else members.push(u);
    }
    const sortByRankAndName = (a, b) => {
      const ra = getOrgLevelRank(inferUserOrgLevel(a));
      const rb = getOrgLevelRank(inferUserOrgLevel(b));
      if (ra !== rb) return ra - rb;
      return String(a.name || "").localeCompare(String(b.name || ""), "id");
    };
    leaders.sort(sortByRankAndName);
    members.sort(sortByRankAndName);
    return { pool, leaders, members };
  }, [meetingParticipantCandidates, me?.user_id]);

  const buildPrioritizedGroups = (primaryTeam, primaryLabel, allList, fallbackId, fallbackName) => {
    const formatOpt = (u) => ({
      value: u.user_id,
      label: `${u.name}${u.department ? ` · ${u.department}` : ""}`,
    });
    const primaryIds = new Set(primaryTeam.map((u) => u.user_id));
    const others = allList.filter((u) => !primaryIds.has(u.user_id));
    const groups = [];
    if (primaryTeam.length > 0) {
      groups.push({ label: primaryLabel, options: primaryTeam.map(formatOpt) });
    }
    if (others.length > 0) {
      groups.push({
        label:
          primaryTeam.length > 0
            ? tr("sales_drawer_group_others", "Anggota Lainnya")
            : tr("sales_drawer_group_all", "Semua Anggota"),
        options: others.map(formatOpt),
      });
    }
    if (fallbackId && !allList.some((u) => u.user_id === fallbackId)) {
      groups.push({
        label: tr("sales_drawer_group_current_pic", "PIC Saat Ini"),
        options: [{ value: fallbackId, label: fallbackName || fallbackId }],
      });
    }
    return groups;
  };

  const salesSelectGroups = useMemo(
    () =>
      buildPrioritizedGroups(
        salesTeam,
        tr("sales_team_sales", "Tim Sales"),
        allHumans,
        form.sales_owner_id,
        deal?.sales_owner_name
      ),
    [salesTeam, allHumans, form.sales_owner_id, deal?.sales_owner_name, tr]
  );

  const legalSelectGroups = useMemo(
    () =>
      buildPrioritizedGroups(
        legalTeam,
        tr("sales_team_legal", "Tim Legal"),
        allHumans,
        form.legal_pic_id,
        deal?.legal_pic_name
      ),
    [legalTeam, allHumans, form.legal_pic_id, deal?.legal_pic_name, tr]
  );

  const financeSelectGroups = useMemo(
    () =>
      buildPrioritizedGroups(
        financeTeam,
        tr("sales_team_finance", "Tim Finance"),
        allHumans,
        form.finance_pic_id,
        deal?.finance_pic_name
      ),
    [financeTeam, allHumans, form.finance_pic_id, deal?.finance_pic_name, tr]
  );

  const dealDraftScope = deal?.id ? `sales:deal:edit:${deal.id}` : "sales:deal:new";
  const dealFreshBaseline = useMemo(
    () =>
      deal?.id
        ? buildDrawerFormFromDeal(deal, {
            me,
            salesTeam,
            legalTeam,
            financeTeam,
            allHumans,
            pipelineId,
          })
        : null,
    [deal, me, salesTeam, legalTeam, financeTeam, allHumans, pipelineId]
  );

  const { clearDraft: clearDealDraft } = useDraftPersistence({
    scopeKey: open ? dealDraftScope : null,
    userId: me?.user_id,
    value: form,
    enabled: Boolean(open && me?.user_id),
    baselineValue: deal?.id ? dealFreshBaseline : undefined,
    isDirty: (v) => {
      if (!v || typeof v !== "object") return false;
      if (deal?.id) return dirtyFieldsRef.current.size > 0;
      return Boolean(
        String(v.company_name || "").trim() ||
          String(v.client_pic_name || "").trim() ||
          String(v.client_pic_email || "").trim() ||
          String(v.product_interest || "").trim() ||
          String(v.client_message || "").trim() ||
          String(v.next_action || "").trim() ||
          String(v.notes || "").trim() ||
          String(v.bottleneck_note || "").trim()
      );
    },
    onRestore: (saved) => {
      if (saved?.value && typeof saved.value === "object") {
        Object.keys(saved.value).forEach((k) => dirtyFieldsRef.current.add(k));
        setForm((prev) => ({ ...prev, ...saved.value }));
      }
    },
  });

  useLayoutEffect(() => {
    if (!open) {
      activeSessionRef.current = "__closed__";
      dirtyFieldsRef.current.clear();
      setConfirmDeleteOpen(false);
      setSharePickerTarget(null);
      return;
    }
    if (loading && !deal?.id) return;

    const sessionKey = deal?.id ? String(deal.id) : "__create__";
    const isNewSession = activeSessionRef.current !== sessionKey;
    const fresh = buildDrawerFormFromDeal(deal, {
      me,
      salesTeam,
      legalTeam,
      financeTeam,
      allHumans,
      pipelineId,
    });

    if (isNewSession) {
      activeSessionRef.current = sessionKey;
      dirtyFieldsRef.current.clear();
      const savedDraft = readDraft(dealDraftScope, { userId: me?.user_id });
      const hydrated = savedDraft?.value && typeof savedDraft.value === "object"
        ? { ...fresh, ...savedDraft.value }
        : fresh;
      if (savedDraft?.value && typeof savedDraft.value === "object") {
        Object.keys(savedDraft.value).forEach((k) => {
          if (savedDraft.value[k] !== fresh[k]) dirtyFieldsRef.current.add(k);
        });
      }
      setActiveTab(initialTab || "utama");
      setJustAssignedKinds({});
      setLocalApprovedTargets({});
      setLocalFeedbackLogs({ nda: null, pks: null, invoice: null });
      setLocalDocOverrides({ nda: null, pks: null, invoice: null });
      setLocalDeadlines({});
      setLocalCustomDocs(null);
      setLocalEmailThread(undefined);
      setGmailModalTarget(null);
      setGmailModalDocUrl("");
      setSharePickerTarget(null);
      setForm(hydrated);
      setCreatedQuickMeeting(null);
      setQuickMeetingSearch("");
      setQuickMeetingTouchedTitle(false);
      setQuickMeeting({
        title: hydrated.company_name ? `Meeting Awal — ${hydrated.company_name}` : "Meeting Awal Klien",
        date: hydrated.next_action_date || addDaysIsoDate(1),
        start_time: "10:00",
        end_time: "11:00",
        location_type: "online",
        location: "Google Meet",
        attendee_ids: Array.from(new Set([me?.user_id, hydrated.sales_owner_id].filter(Boolean))),
        include_client_email: Boolean(String(hydrated.client_pic_email || "").trim()),
      });
      setAutoScheduleOnSave(Boolean(!deal?.id && hydrated.stage === "initial_meeting"));

      if (deal?.id && fresh.stage === "initial_meeting") {
        api
          .get("/meetings")
          .then((res) => {
            if (activeSessionRef.current !== sessionKey) return;
            const arr = Array.isArray(res?.data) ? res.data : [];
            const compLower = String(fresh.company_name || "").trim().toLowerCase();
            const match = arr.find(
              (m) =>
                m &&
                (m.sales_deal_id === deal.id ||
                  (compLower &&
                    String(m.title || "").toLowerCase().includes("meeting awal") &&
                    String(m.title || "").toLowerCase().includes(compLower)))
            );
            if (match) {
              setCreatedQuickMeeting(match);
              setAutoScheduleOnSave(false);
            }
          })
          .catch(() => {});
      }
      return;
    }

    // Same deal remained open while background refresh arrived:
    // NEVER reset activeTab and NEVER overwrite any field the user touched!
    setForm((prev) => {
      const next = { ...prev };
      let changed = false;
      const dirty = dirtyFieldsRef.current;

      for (const k of Object.keys(fresh)) {
        if (dirty.has(k)) continue;
        if (k === "bottleneck_history") {
          const prevStr = JSON.stringify(prev.bottleneck_history || []);
          const nextStr = JSON.stringify(fresh.bottleneck_history || []);
          if (prevStr !== nextStr) {
            next.bottleneck_history = fresh.bottleneck_history;
            changed = true;
          }
          continue;
        }
        // Fill empty defaults cleanly (e.g. directory loaded after drawer opened)
        if (!prev[k] && fresh[k]) {
          next[k] = fresh[k];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [open, loading, deal, me, salesTeam, legalTeam, financeTeam, allHumans, pipelineId]);

  useEffect(() => {
    if (!open || !deal?.id) return;
    setLocalFeedbackLogs((prev) => {
      let next = prev;
      for (const [targetKey, fieldKey] of [
        ["nda", "nda_feedback_log"],
        ["pks", "pks_feedback_log"],
        ["invoice", "invoice_feedback_log"],
      ]) {
        const localArr = prev[targetKey];
        if (!Array.isArray(localArr)) continue;
        const serverArr = Array.isArray(deal[fieldKey]) ? deal[fieldKey] : [];
        const localIds = new Set(localArr.map((item) => item?.id).filter(Boolean));
        const hasNewServerItems = serverArr.some((item) => item?.id && !localIds.has(item.id));
        if (hasNewServerItems || serverArr.length >= localArr.length) {
          if (next === prev) next = { ...prev };
          next[targetKey] = null;
        }
      }
      return next;
    });
  }, [open, deal?.id, deal?.nda_feedback_log, deal?.pks_feedback_log, deal?.invoice_feedback_log]);

  const stageMeta = useMemo(
    () => localizedStageMap[form.stage] || localizedStages[0],
    [localizedStageMap, localizedStages, form.stage]
  );
  const stageChanged = Boolean(deal?.id && deal.stage !== form.stage);

  const setField = (key, val) => {
    dirtyFieldsRef.current.add(key);
    setForm((prev) => {
      const next = { ...prev, [key]: val };
      if (key === "company_name" && !quickMeetingTouchedTitle) {
        setQuickMeeting((qm) => ({
          ...qm,
          title: val ? `Meeting Awal — ${val}` : "Meeting Awal Klien",
        }));
      }
      if (key === "sales_owner_id" && val) {
        setQuickMeeting((qm) => ({
          ...qm,
          attendee_ids: qm.attendee_ids.includes(val)
            ? qm.attendee_ids
            : [...qm.attendee_ids, val],
        }));
      }
      if (key === "client_pic_email" && String(val || "").trim()) {
        setQuickMeeting((qm) => ({ ...qm, include_client_email: true }));
      }
      if (key === "stage") {
        if (val === "initial_meeting") {
          setQuickMeeting((qm) => ({
            ...qm,
            title:
              quickMeetingTouchedTitle && qm.title.trim()
                ? qm.title
                : prev.company_name
                  ? `Meeting Awal — ${prev.company_name}`
                  : "Meeting Awal Klien",
            date: qm.date || prev.next_action_date || addDaysIsoDate(1),
            attendee_ids:
              qm.attendee_ids.length > 0
                ? qm.attendee_ids
                : Array.from(new Set([me?.user_id, prev.sales_owner_id].filter(Boolean))),
          }));
          if (prev.stage !== "initial_meeting" && !createdQuickMeeting) {
            setAutoScheduleOnSave(true);
          }
        }
        if (val === "closed_won") {
          if (!next.contract_start_date) {
            next.contract_start_date = addDaysIsoDate(0);
            dirtyFieldsRef.current.add("contract_start_date");
          }
          if (!next.contract_end_date) {
            next.contract_end_date = addDaysIsoDate(365);
            dirtyFieldsRef.current.add("contract_end_date");
          }
          if (!next.checkin_30d_date) {
            next.checkin_30d_date = addDaysIsoDate(30);
            dirtyFieldsRef.current.add("checkin_30d_date");
          }
          if (!next.upsell_60d_date) {
            next.upsell_60d_date = addDaysIsoDate(60);
            dirtyFieldsRef.current.add("upsell_60d_date");
          }
        }
        if (val === "closed_lost" && !next.recheck_date) {
          next.recheck_date = addDaysIsoDate(90);
          dirtyFieldsRef.current.add("recheck_date");
        }
      }
      return next;
    });
  };

  const handleAddCustomBottleneckOption = async () => {
    const clean = customBnDraft.trim();
    if (!clean || savingCustomBn) return;
    setSavingCustomBn(true);
    try {
      const targetPipeId = form.pipeline_id || deal?.pipeline_id || pipelineId || "default";
      const { data } = await api.post("/sales/custom-bottlenecks", {
        label: clean,
        pipeline_id: targetPipeId,
      });
      const created = data?.item;
      const nextList = Array.isArray(data?.custom_bottlenecks)
        ? data.custom_bottlenecks
        : created
        ? [...localCustomBottlenecks, created]
        : localCustomBottlenecks;
      setLocalCustomBottlenecks(nextList);
      onCustomBottlenecksChanged?.(nextList);
      if (created?.key) {
        setField("bottleneck_type", created.key);
      }
      invalidateApiGetCache("/sales");
      clearCachedSalesOverview(me?.user_id, targetPipeId);
      setCustomBnDraft("");
      setShowCustomBnInput(false);
      toast.success(
        tr("sales_drawer_toast_custom_bn_added", 'Kategori hambatan "{label}" ditambahkan').replace(
          "{label}",
          created?.label || clean
        )
      );
    } catch (err) {
      toast.error(
        err?.response?.data?.detail ||
          err?.message ||
          tr("sales_drawer_toast_custom_bn_fail", "Gagal menambahkan hambatan custom")
      );
    } finally {
      setSavingCustomBn(false);
    }
  };

  const handleDeleteCustomBottleneckOption = async (targetKey) => {
    if (!targetKey || deletingCustomBnKey) return;
    setDeletingCustomBnKey(targetKey);
    try {
      const targetPipeId = form.pipeline_id || deal?.pipeline_id || pipelineId || "default";
      const { data } = await api.delete(`/sales/custom-bottlenecks/${encodeURIComponent(targetKey)}`, {
        params: { pipeline_id: targetPipeId },
      });
      const nextList = Array.isArray(data?.custom_bottlenecks)
        ? data.custom_bottlenecks
        : localCustomBottlenecks.filter((c) => c && c.key !== targetKey);
      setLocalCustomBottlenecks(nextList);
      onCustomBottlenecksChanged?.(nextList);
      if (form.bottleneck_type === targetKey) {
        setField("bottleneck_type", "none");
      }
      invalidateApiGetCache("/sales");
      clearCachedSalesOverview(me?.user_id, targetPipeId);
      toast.success(tr("sales_drawer_toast_custom_bn_deleted", "Kategori hambatan custom dihapus"));
    } catch (err) {
      toast.error(
        err?.response?.data?.detail ||
          err?.message ||
          tr("sales_drawer_toast_custom_bn_delete_fail", "Gagal menghapus hambatan custom")
      );
    } finally {
      setDeletingCustomBnKey(null);
    }
  };

  const runCreateQuickMeeting = async ({ targetDealId = deal?.id || null, silentToast = false } = {}) => {
    const finalTitle =
      String(quickMeeting.title || "").trim() ||
      (form.company_name ? `Meeting Awal — ${form.company_name}` : "Meeting Awal Klien");
    const finalDate = quickMeeting.date || addDaysIsoDate(1);
    const finalStart = quickMeeting.start_time || "10:00";
    const finalEnd = quickMeeting.end_time || "11:00";
    const participantMap = new Map(meetingParticipantCandidates.map((u) => [u.user_id, u]));
    const finalAttendeeIds = Array.from(
      new Set(
        (quickMeeting.attendee_ids.length > 0 ? quickMeeting.attendee_ids : [me?.user_id]).filter(Boolean)
      )
    );

    const attendeeEmailsSet = new Set();
    const attendeeObjs = [];
    for (const uid of finalAttendeeIds) {
      const u = participantMap.get(uid);
      const em = String(u?.email || u?.google_email || "").trim().toLowerCase();
      if (em) attendeeEmailsSet.add(em);
      attendeeObjs.push({
        user_id: uid,
        name: u?.name || uid,
        email: em || "",
      });
    }

    const clientEmail = String(form.client_pic_email || "").trim().toLowerCase();
    if (quickMeeting.include_client_email && clientEmail) {
      attendeeEmailsSet.add(clientEmail);
      attendeeObjs.push({
        user_id: null,
        name: form.client_pic_name || form.company_name || "PIC Klien",
        email: clientEmail,
      });
    }
    const attendeeEmails = Array.from(attendeeEmailsSet);
    const desc = [
      form.company_name ? `Klien: ${form.company_name}` : "",
      form.client_pic_name ? `PIC Klien: ${form.client_pic_name}` : "",
      form.product_interest ? `Solusi: ${form.product_interest}` : "",
      form.client_message ? `Catatan Kebutuhan:\n${form.client_message}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    let gcalSynced = false;
    let gcalEventId = null;
    let gcalHtmlLink = "";
    let finalMeetLink = "";

    const uid = me?.user_id || "default";
    try {
      const gcalToken = await getAccessToken(uid);
      if (gcalToken) {
        const startIso = new Date(`${finalDate}T${finalStart}:00`).toISOString();
        const endIso = new Date(`${finalDate}T${finalEnd}:00`).toISOString();
        const gcalRes = await createEvent(
          {
            summary: finalTitle,
            description: `${desc}\n\naslispace Scheduled Meeting`.trim(),
            location:
              quickMeeting.location_type === "online"
                ? "Google Meet"
                : quickMeeting.location || "Ruang Rapat Utama",
            start: { dateTime: startIso, timeZone: "Asia/Jakarta" },
            end: { dateTime: endIso, timeZone: "Asia/Jakarta" },
            attendees: attendeeEmails.map((em) => ({ email: em })),
          },
          { uid, withMeet: quickMeeting.location_type === "online" }
        );
        if (gcalRes?.id) {
          gcalSynced = true;
          gcalEventId = gcalRes.id;
          gcalHtmlLink = gcalRes.htmlLink || "";
          finalMeetLink = extractMeetUrlFromEvent(gcalRes) || "";
        }
      }
    } catch {
      // Fall back silently to workspace schedule creation
    }

    const payload = {
      title: finalTitle,
      description: desc,
      date: finalDate,
      start_time: finalStart,
      end_time: finalEnd,
      location_type: quickMeeting.location_type,
      location:
        quickMeeting.location_type === "online"
          ? "Google Meet"
          : quickMeeting.location || "Ruang Rapat Utama",
      meet_link: finalMeetLink,
      html_link: gcalHtmlLink,
      attendee_ids: finalAttendeeIds,
      attendee_emails: attendeeEmails,
      attendees: attendeeObjs,
      gcal_synced: gcalSynced,
      gcal_event_id: gcalEventId,
      sales_deal_id: targetDealId || null,
    };

    const { data: created } = await api.post("/meetings", payload);
    invalidateApiGetCache("/meetings");
    const savedMeeting = created || payload;

    try {
      const cacheKey = `circle_meetings_cache_${me?.user_id || "default"}`;
      const prevRaw = localStorage.getItem(cacheKey);
      const prevArr = prevRaw ? JSON.parse(prevRaw) : [];
      if (Array.isArray(prevArr)) {
        const nextArr = dedupeMeetingsList([...prevArr, savedMeeting], { currentUid: me?.user_id });
        localStorage.setItem(cacheKey, JSON.stringify(nextArr));
      }
    } catch {}

    setCreatedQuickMeeting(savedMeeting);
    setAutoScheduleOnSave(false);
    playSound("meeting");
    if (!silentToast) {
      toast.success(
        tr("sales_drawer_toast_meeting_added", 'Jadwal "{title}" otomatis ditambahkan ke Jadwal').replace(
          "{title}",
          savedMeeting.title
        )
      );
    }
    return savedMeeting;
  };

  const handleQuickCreateInitialMeeting = async () => {
    if (creatingQuickMeeting) return;
    if (!String(quickMeeting.title || "").trim() && !String(form.company_name || "").trim()) {
      toast.error(tr("sales_drawer_err_meeting_title", "Judul meeting wajib diisi terlebih dahulu"));
      return;
    }
    setCreatingQuickMeeting(true);
    try {
      await runCreateQuickMeeting({ targetDealId: deal?.id || null, silentToast: false });
    } catch (err) {
      toast.error(
        err?.response?.data?.detail ||
          err?.message ||
          tr("sales_drawer_err_meeting_create", "Gagal membuat jadwal meeting")
      );
    } finally {
      setCreatingQuickMeeting(false);
    }
  };

  const handleSave = async (e) => {
    e?.preventDefault?.();
    if (!String(form.company_name || "").trim()) {
      toast.error(tr("sales_drawer_err_company_required", "Nama perusahaan wajib diisi"));
      setActiveTab("utama");
      return;
    }
    if (!String(form.client_pic_name || "").trim()) {
      toast.error(tr("sales_drawer_err_pic_required", "Nama PIC klien wajib diisi"));
      setActiveTab("utama");
      return;
    }
    if (!String(form.product_interest || "").trim()) {
      toast.error(tr("sales_drawer_err_product_required", "Produk yang diminati wajib diisi"));
      setActiveTab("utama");
      return;
    }
    if (form.stage === "closed_lost" && !String(form.lost_reason || "").trim()) {
      toast.error(
        tr(
          "sales_drawer_err_lost_reason_required",
          "Alasan batal (Loss Client) wajib diisi agar tercatat untuk evaluasi 90 hari"
        )
      );
      setActiveTab("utama");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        pipeline_id: form.pipeline_id || pipelineId || "default",
        deal_value: Number(form.deal_value || 0),
        invoice_amount: Number(form.invoice_amount || form.deal_value || 0),
        remind_before_days: Number(form.remind_before_days || 0),
        repeat_every_days: Number(form.repeat_every_days || 0),
      };
      // Legal & Finance PICs are auto-populated from accepted team task assignments
      delete payload.legal_pic_id;
      delete payload.finance_pic_id;
      const { data } = isCreate
        ? await api.post("/sales/deals", payload)
        : await api.patch(`/sales/deals/${deal.id}`, payload);
      invalidateApiGetCache("/sales");
      clearCachedSalesOverview(me?.user_id);

      const savedDeal = data?.deal || data || payload;
      let autoMeetingSuffix = "";
      if (form.stage === "initial_meeting" && autoScheduleOnSave && !createdQuickMeeting) {
        try {
          const mtg = await runCreateQuickMeeting({
            targetDealId: savedDeal?.id || deal?.id || null,
            silentToast: true,
          });
          if (mtg?.title) {
            autoMeetingSuffix = ` + ${tr("sales_drawer_toast_schedule_prefix", "Jadwal")} "${mtg.title}" ${tr(
              "sales_drawer_toast_created_suffix",
              "dibuat"
            )}`;
          }
        } catch {
          // Non-blocking if quick meeting creation failed; deal itself already saved
        }
      }

      const createdTask = data?.task || null;
      const deptTasks = Array.isArray(data?.department_tasks) ? data.department_tasks : [];
      const deptSummary =
        deptTasks.length > 0
          ? ` + ${deptTasks
              .map(
                (dt) =>
                  `${dt.key || "Task"} → Board ${dt.board_name || tr("sales_drawer_related_board", "Terkait")}`
              )
              .join(", ")}`
          : "";
      const taskKey =
        createdTask?.key ||
        savedDeal?.primary_task_key ||
        savedDeal?.linked_tasks?.next_action_task_key ||
        null;
      const taskId =
        createdTask?.id ||
        savedDeal?.primary_task_id ||
        savedDeal?.linked_tasks?.next_action_task_id ||
        null;

      toast.success(
        isCreate
          ? taskKey
            ? `${tr("sales_drawer_toast_deal_added_task", "Deal {company} ditambahkan & otomatis dibuat Card Tugas ({taskKey}) di Board Sales Pipeline")
                .replace("{company}", form.company_name)
                .replace("{taskKey}", taskKey)}${deptSummary}${autoMeetingSuffix}`
            : `${tr("sales_drawer_toast_deal_added", "Deal {company} berhasil ditambahkan ke pipeline").replace(
                "{company}",
                form.company_name
              )}${deptSummary}${autoMeetingSuffix}`
          : taskKey
            ? `${tr("sales_drawer_toast_deal_updated_task", "Deal {company} & Card Tugas ({taskKey}) berhasil diperbarui")
                .replace("{company}", form.company_name)
                .replace("{taskKey}", taskKey)}${deptSummary}${autoMeetingSuffix}`
            : `${tr("sales_drawer_toast_deal_updated", "Data deal {company} berhasil diperbarui").replace(
                "{company}",
                form.company_name
              )}${deptSummary}${autoMeetingSuffix}`
      );
      clearDealDraft();
      dirtyFieldsRef.current.clear();
      onSaved?.(savedDeal);
      onClose?.();

      if (form.open_task_after_save && taskId) {
        navigate(`/tasks?task=${taskId}`);
      }
    } catch (err) {
      toast.error(
        err?.response?.data?.detail ||
          err?.message ||
          tr("sales_drawer_err_save_fail", "Gagal menyimpan data deal")
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAddBottleneckRecord = async () => {
    const note = String(form.bottleneck_note || "").trim();
    const bt = String(form.bottleneck_type || "none");
    if (bt === "none" && !note) {
      toast.error(
        tr("sales_drawer_err_bn_empty", "Pilih kategori hambatan atau isi detail hambatan terlebih dahulu")
      );
      return;
    }

    if (isCreate || !deal?.id) {
      const effectiveBt = bt !== "none" ? bt : "client_slow_response";
      const newItem = {
        id: `bn_local_${Date.now()}`,
        stage: form.stage || "lead",
        stage_label: stageMeta.label,
        bottleneck_type: effectiveBt,
        bottleneck_label: mergedBottleneckMap[effectiveBt]?.label || effectiveBt,
        note,
        solved: false,
        created_at: new Date().toISOString(),
        created_by: me?.user_id || "",
        created_by_name: me?.name || tr("common_you", "Anda"),
        solved_at: null,
      };
      dirtyFieldsRef.current.add("bottleneck_history");
      setForm((prev) => ({
        ...prev,
        bottleneck_type: effectiveBt,
        bottleneck_history: [newItem, ...(prev.bottleneck_history || [])],
      }));
      toast.success(
        tr("sales_drawer_toast_bn_added_local", "Catatan hambatan ditambahkan ke checklist tahap {stage}").replace(
          "{stage}",
          stageMeta.label
        )
      );
      return;
    }

    setSavingBottleneck(true);
    try {
      const { data } = await api.post(`/sales/deals/${deal.id}/bottlenecks`, {
        stage: form.stage,
        bottleneck_type: bt,
        note,
      });
      invalidateApiGetCache("/sales");
      clearCachedSalesOverview(me?.user_id);
      if (data?.deal) {
        dirtyFieldsRef.current.delete("bottleneck_history");
        setForm((prev) => ({
          ...prev,
          bottleneck_history: Array.isArray(data.deal.bottleneck_history)
            ? data.deal.bottleneck_history
            : prev.bottleneck_history,
        }));
        onSaved?.(data.deal);
      }
      toast.success(
        tr("sales_drawer_toast_bn_saved", "Hambatan tahap {stage} berhasil dicatat ke checklist").replace(
          "{stage}",
          stageMeta.label
        )
      );
    } catch (err) {
      toast.error(
        err?.response?.data?.detail || err?.message || tr("sales_drawer_err_bn_save", "Gagal mencatat hambatan")
      );
    } finally {
      setSavingBottleneck(false);
    }
  };

  const handleToggleBottleneckSolved = async (item) => {
    if (!item?.id) return;
    const nextSolved = !Boolean(item.solved);

    const syncLocalFromHistory = (list) => {
      const activeForStage = list.find((it) => it && !it.solved && it.stage === form.stage);
      const anyActive = activeForStage || list.find((it) => it && !it.solved);
      return {
        bottleneck_history: list,
        bottleneck_type: anyActive ? anyActive.bottleneck_type || "none" : "none",
        bottleneck_note: anyActive ? anyActive.note || "" : form.bottleneck_note,
      };
    };

    if (isCreate || !deal?.id) {
      const nextList = (form.bottleneck_history || []).map((it) =>
        it.id === item.id
          ? {
              ...it,
              solved: nextSolved,
              solved_at: nextSolved ? new Date().toISOString() : null,
              solved_by_name: nextSolved ? me?.name || tr("common_you", "Anda") : null,
            }
          : it
      );
      dirtyFieldsRef.current.add("bottleneck_history");
      setForm((prev) => ({ ...prev, ...syncLocalFromHistory(nextList) }));
      return;
    }

    setTogglingBnId(item.id);
    const optimisticList = (form.bottleneck_history || []).map((it) =>
      it.id === item.id
        ? {
            ...it,
            solved: nextSolved,
            solved_at: nextSolved ? new Date().toISOString() : null,
            solved_by_name: nextSolved ? me?.name || tr("common_you", "Anda") : null,
          }
        : it
    );
    setForm((prev) => ({ ...prev, ...syncLocalFromHistory(optimisticList) }));

    try {
      const { data } = await api.patch(`/sales/deals/${deal.id}/bottlenecks/${item.id}`, {
        solved: nextSolved,
      });
      invalidateApiGetCache("/sales");
      clearCachedSalesOverview(me?.user_id);
      if (data?.deal) {
        dirtyFieldsRef.current.delete("bottleneck_history");
        dirtyFieldsRef.current.delete("bottleneck_type");
        dirtyFieldsRef.current.delete("bottleneck_note");
        setForm((prev) => ({
          ...prev,
          bottleneck_history: Array.isArray(data.deal.bottleneck_history)
            ? data.deal.bottleneck_history
            : prev.bottleneck_history,
          bottleneck_type: data.deal.bottleneck_type || "none",
          bottleneck_note: data.deal.bottleneck_note || "",
        }));
        onSaved?.(data.deal);
      }
      toast.success(
        nextSolved
          ? tr("sales_drawer_toast_bn_solved", "Hambatan ditandai selesai (Solved)")
          : tr("sales_drawer_toast_bn_reopened", "Hambatan dibuka kembali")
      );
    } catch (err) {
      toast.error(
        err?.response?.data?.detail ||
          err?.message ||
          tr("sales_drawer_err_bn_toggle", "Gagal memperbarui status hambatan")
      );
    } finally {
      setTogglingBnId(null);
    }
  };

  const handleCreateOneClickTask = async (kind, opts = {}) => {
    if (!deal?.id) {
      toast.info(
        tr(
          "sales_drawer_toast_save_first",
          "Simpan deal baru ini terlebih dahulu (otomatis membuat Card Tugas)"
        )
      );
      return;
    }
    if (
      (kind === "legal_nda" && syncedTaskPreviews.nda.assigned) ||
      (kind === "legal_pks" && syncedTaskPreviews.pks.assigned) ||
      (kind === "finance_invoice" && syncedTaskPreviews.invoice.assigned)
    ) {
      return;
    }
    const isDeptBroadcast =
      kind === "legal_nda" || kind === "legal_pks" || kind === "finance_invoice";
    const cleanDeadline = String(opts?.deadline || "").trim().slice(0, 10);
    setCreatingTaskKind(kind);
    try {
      const extraPayload =
        kind === "legal_nda" || kind === "legal_pks"
          ? {
              deadline: cleanDeadline,
              legal_followup_date: form.legal_followup_date,
              nda_status: form.nda_status,
              nda_draft_version: form.nda_draft_version,
              nda_position: form.nda_position,
              nda_note: form.nda_note,
              pks_status: form.pks_status,
              pks_draft_version: form.pks_draft_version,
              pks_position: form.pks_position,
              pks_note: form.pks_note,
            }
          : kind === "finance_invoice"
          ? {
              deadline: cleanDeadline,
              invoice_number: form.invoice_number,
              invoice_amount: Number(form.invoice_amount || form.deal_value || 0),
              invoice_status: form.invoice_status,
              invoice_sent_date: form.invoice_sent_date,
              invoice_due_date: form.invoice_due_date,
              invoice_paid_date: form.invoice_paid_date,
              invoice_note: form.invoice_note,
            }
          : {};
      const { data } = await api.post(`/sales/deals/${deal.id}/create-task`, {
        kind,
        ...extraPayload,
      });
      invalidateApiGetCache("/sales");
      clearCachedSalesOverview(me?.user_id);

      if (isDeptBroadcast) {
        const tKey =
          kind === "legal_nda" ? "nda" : kind === "legal_pks" ? "pks" : "invoice";
        setJustAssignedKinds((prev) => ({
          ...prev,
          [kind]: {
            taskId: data?.task?.id || null,
            taskKey: data?.task?.key || data?.task?.number_str || null,
            invitedCount: Number(data?.invited_count || 0),
          },
        }));
        if (cleanDeadline) {
          setLocalDeadlines((prev) => ({
            ...prev,
            [tKey]: {
              deadline: data?.deal?.[`${tKey}_deadline`] || cleanDeadline,
              negotiation: data?.deal?.[`${tKey}_deadline_negotiation`] || {
                status: "none",
                original_deadline: cleanDeadline,
                current_deadline: cleanDeadline,
              },
            },
          }));
        }
        if (data?.deal) {
          onSaved?.(data.deal);
        }
      }

      const labelMap = {
        followup: tr("sales_task_kind_followup", "Card Tugas Follow-Up Sales"),
        legal_nda: tr("sales_task_kind_nda", "Task NDA"),
        legal_pks: tr("sales_task_kind_pks", "Task PKS"),
        finance_invoice: tr("sales_task_kind_invoice", "Task Invoice"),
        manager_escalation: tr("sales_task_kind_escalation", "Card Tugas Eskalasi Deal ke Pimpinan"),
      };
      const teamLabel =
        kind === "finance_invoice"
          ? tr("sales_team_finance", "Tim Finance")
          : tr("sales_team_legal", "Tim Legal");
      const defaultBoardName =
        kind === "legal_nda" || kind === "legal_pks"
          ? "Legal"
          : kind === "finance_invoice"
          ? "Finance"
          : "Sales Pipeline";
      const boardName = data?.board_name || defaultBoardName;
      const keyStr = data?.task?.key ? ` ${data.task.key}` : "";
      const dlSuffix = cleanDeadline ? ` · Deadline ${formatShortDateId(cleanDeadline)}` : "";

      if (data?.already_assigned) {
        toast.info(
          tr("sales_toast_task_already_assigned", "{label}{key} sudah pernah di-assign ke {team}")
            .replace("{label}", labelMap[kind] || "Task")
            .replace("{key}", keyStr)
            .replace("{team}", teamLabel)
        );
      } else if (isDeptBroadcast) {
        const invitedCount = Number(data?.invited_count || 0);
        toast.success(
          invitedCount > 0
            ? `${labelMap[kind]}${keyStr} dikirim ke ${teamLabel}${dlSuffix} · ${invitedCount} anggota menerima kartu konfirmasi`
            : `${labelMap[kind]}${keyStr} berhasil dibuat di Board ${boardName}${dlSuffix}`
        );
      } else {
        toast.success(
          tr("sales_toast_task_sent_board", "{label}{key} dikirim ke Board {board}")
            .replace("{label}", labelMap[kind] || "Card Tugas")
            .replace("{key}", keyStr)
            .replace("{board}", boardName)
        );
      }
      for (const k of Object.keys(extraPayload)) {
        dirtyFieldsRef.current.delete(k);
      }
      onTaskCreated?.(data);
    } catch (err) {
      toast.error(
        err?.response?.data?.detail || err?.message || tr("sales_err_create_task", "Gagal membuat Card Tugas")
      );
    } finally {
      setCreatingTaskKind(null);
    }
  };

  const openEscalateModal = () => {
    if (!deal?.id) {
      toast.info(
        tr(
          "sales_drawer_toast_save_first",
          "Simpan deal baru ini terlebih dahulu (otomatis membuat Card Tugas)"
        )
      );
      return;
    }
    const existingEscTaskId = deal?.linked_tasks?.escalation_task_id;
    const existingEscTask = existingEscTaskId
      ? (Array.isArray(ctxTasks) ? ctxTasks : []).find((t) => t && t.id === existingEscTaskId)
      : null;
    const validCandidateIds = new Set(escalationCandidateGroups.pool.map((u) => u.user_id));
    const existingAssignees = Array.isArray(existingEscTask?.assignee_ids)
      ? existingEscTask.assignee_ids.filter((id) => validCandidateIds.has(id))
      : [];
    setEscalateRecipientIds(existingAssignees);
    setEscalateSearch("");
    setEscalatePriority("urgent");
    setEscalateNote(String(form.bottleneck_note || deal?.bottleneck_note || "").trim());
    setEscalateCustomMsg("");
    setEscalateEditingMsg(false);
    setEscalateModalOpen(true);
  };

  const toggleEscalateRecipient = (uid) => {
    setEscalateRecipientIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const generatedEscalationPreview = useMemo(() => {
    const firstRecipient =
      escalateRecipientIds.length === 1
        ? escalationCandidateGroups.pool.find((u) => u.user_id === escalateRecipientIds[0])
        : null;
    const firstName =
      escalateRecipientIds.length > 1
        ? "{nama}"
        : String(firstRecipient?.name || "").trim().split(/\s+/)[0] || "Bapak/Ibu";
    const numVal = Number(form.deal_value || deal?.deal_value || 0);
    const valStr = numVal > 0 ? formatIdrCurrency(numVal) : "";
    const stageLabel = localizedStageMap[form.stage]?.label || form.stage || "proses berjalan";
    return buildHumanEscalationPreview({
      firstName,
      company: form.company_name || deal?.company_name || "",
      valStr,
      stageLabel,
      clientPic: form.client_pic_name || deal?.client_pic_name || "",
      priority: escalatePriority,
      reason: escalateNote,
    });
  }, [
    escalateRecipientIds,
    escalationCandidateGroups.pool,
    form.deal_value,
    form.stage,
    form.company_name,
    form.client_pic_name,
    deal?.deal_value,
    deal?.company_name,
    deal?.client_pic_name,
    localizedStageMap,
    escalatePriority,
    escalateNote,
  ]);

  const handleSubmitEscalation = async (e) => {
    e?.preventDefault?.();
    if (!deal?.id || escalateSubmitting) return;
    if (escalateRecipientIds.length === 0) {
      toast.error(
        tr("sales_esc_err_pick_recipient", "Pilih minimal 1 pimpinan atau penerima eskalasi.")
      );
      return;
    }
    setEscalateSubmitting(true);
    setCreatingTaskKind("manager_escalation");
    try {
      const { data } = await api.post(`/sales/deals/${deal.id}/create-task`, {
        kind: "manager_escalation",
        assignee_ids: escalateRecipientIds,
        priority: escalatePriority,
        note: escalateNote.trim(),
        ...(escalateEditingMsg && escalateCustomMsg.trim()
          ? { custom_message: escalateCustomMsg.trim() }
          : {}),
      });
      invalidateApiGetCache("/sales");
      clearCachedSalesOverview(me?.user_id);

      const deliveredList = Array.isArray(data?.escalation_recipients)
        ? data.escalation_recipients
        : [];
      const names =
        deliveredList.length > 0
          ? deliveredList.map((r) => r.name).filter(Boolean)
          : escalateRecipientIds.map((id) => {
              const found = escalationCandidateGroups.pool.find((u) => u.user_id === id);
              return found?.name || id;
            });
      const keyStr = data?.task?.key ? ` (${data.task.key})` : "";
      toast.success(
        tr(
          "sales_esc_toast_sent_direct",
          "Eskalasi{key} dikirim langsung via DM ke {names}"
        )
          .replace("{key}", keyStr)
          .replace("{names}", names.join(", "))
      );
      setEscalateModalOpen(false);
      onTaskCreated?.(data);
    } catch (err) {
      toast.error(
        err?.response?.data?.detail ||
          err?.message ||
          tr("sales_esc_err_failed", "Gagal mengirim eskalasi")
      );
    } finally {
      setEscalateSubmitting(false);
      setCreatingTaskKind(null);
    }
  };

  const mySalesBucket = useMemo(() => getUserSalesTeamBucket(me), [me]);
  const isWorkspaceAdmin = useMemo(() => {
    const r = String(me?.role || "").trim().toLowerCase();
    return r === "super_admin" || r === "workspace_admin";
  }, [me?.role]);
  const canUploadLegalDoc = isWorkspaceAdmin || mySalesBucket === "legal";
  const canUploadFinanceDoc = isWorkspaceAdmin || mySalesBucket === "finance";
  const canResolveDeadlineNego =
    isWorkspaceAdmin ||
    mySalesBucket === "sales" ||
    Boolean(me?.user_id && String(me.user_id) === String(form.sales_owner_id || deal?.sales_owner_id || ""));

  const customDocsList = useMemo(() => {
    if (Array.isArray(localCustomDocs)) return localCustomDocs;
    return Array.isArray(deal?.custom_documents) ? deal.custom_documents : [];
  }, [localCustomDocs, deal?.custom_documents]);

  const legalCustomDocs = useMemo(
    () => customDocsList.filter((c) => c && c.team !== "finance"),
    [customDocsList]
  );
  const financeCustomDocs = useMemo(
    () => customDocsList.filter((c) => c && c.team === "finance"),
    [customDocsList]
  );

  const resolveDocDisplayInfo = (target) => {
    if (target === "nda") {
      return {
        isCustom: false,
        customDoc: null,
        docLabel: "NDA",
        team: "legal",
        teamLabel: tr("sales_team_legal", "Tim Legal"),
        draftVersion: form.nda_draft_version || "v1.0",
      };
    }
    if (target === "pks") {
      return {
        isCustom: false,
        customDoc: null,
        docLabel: "PKS",
        team: "legal",
        teamLabel: tr("sales_team_legal", "Tim Legal"),
        draftVersion: form.pks_draft_version || "v1.0",
      };
    }
    if (target === "invoice") {
      return {
        isCustom: false,
        customDoc: null,
        docLabel: "Invoice",
        team: "finance",
        teamLabel: tr("sales_team_finance", "Tim Finance"),
        draftVersion: "",
      };
    }
    const found = customDocsList.find((c) => c && c.id === target) || null;
    const isFin = found?.team === "finance";
    return {
      isCustom: true,
      customDoc: found,
      docLabel: found?.title || "Dokumen Custom",
      team: isFin ? "finance" : "legal",
      teamLabel: isFin
        ? tr("sales_team_finance", "Tim Finance")
        : tr("sales_team_legal", "Tim Legal"),
      draftVersion: found?.draft_version || "v1.0",
    };
  };

  const syncDealDocStateFromServer = (updatedDeal) => {
    if (!updatedDeal) return;
    if (Array.isArray(updatedDeal.custom_documents)) {
      setLocalCustomDocs(updatedDeal.custom_documents);
    }
    onSaved?.(updatedDeal);
  };

  const handleNegotiateDeadline = async (target, payload) => {
    if (!deal?.id || !target || negotiatingDeadlineTarget) return false;
    setNegotiatingDeadlineTarget(target);
    try {
      const { data } = await api.post(
        `/sales/deals/${deal.id}/documents/${target}/deadline-negotiation`,
        payload
      );
      invalidateApiGetCache("/sales");
      invalidateApiGetCache("/tasks");
      clearCachedSalesOverview(me?.user_id);

      const info = resolveDocDisplayInfo(target);
      if (data?.deal) {
        if (!info.isCustom) {
          setLocalDeadlines((prev) => ({
            ...prev,
            [target]: {
              deadline: data.deal[`${target}_deadline`] || data.deadline || "",
              negotiation: data.deal[`${target}_deadline_negotiation`] || data.deadline_negotiation || null,
            },
          }));
        }
        syncDealDocStateFromServer(data.deal);
      }
      reloadTasks?.();

      const action = String(payload?.action || "").toLowerCase();
      if (action === "propose") {
        toast.success(`Usulan nego deadline ${info.docLabel} dikirim ke PIC Sales.`);
      } else if (action === "accept") {
        toast.success(`Deadline baru ${info.docLabel} disetujui & disinkronkan ke Card Tugas.`);
      } else {
        toast.success(
          payload?.counter_deadline
            ? `Usulan deadline balik ${info.docLabel} berhasil diterapkan.`
            : `Usulan nego deadline ${info.docLabel} ditolak.`
        );
      }
      return true;
    } catch (err) {
      toast.error(
        err?.response?.data?.detail || err?.message || "Gagal memproses negosiasi deadline"
      );
      return false;
    } finally {
      setNegotiatingDeadlineTarget(null);
    }
  };

  const handleCreateCustomDoc = async ({ team = "legal", title, deadline, note = "" }) => {
    if (!deal?.id || creatingCustomTeam) return false;
    setCreatingCustomTeam(team);
    try {
      const { data } = await api.post(`/sales/deals/${deal.id}/custom-documents`, {
        team,
        title,
        deadline,
        note,
      });
      invalidateApiGetCache("/sales");
      invalidateApiGetCache("/tasks");
      clearCachedSalesOverview(me?.user_id);
      if (data?.deal) {
        syncDealDocStateFromServer(data.deal);
      }
      if (data?.task) {
        onTaskCreated?.(data);
      }
      reloadTasks?.();
      const teamLabel = team === "finance" ? "Tim Finance" : "Tim Legal";
      const keyStr = data?.task?.key ? ` (${data.task.key})` : "";
      const dlSuffix = deadline ? ` · Deadline ${formatShortDateId(deadline)}` : "";
      toast.success(
        `Request "${title}"${keyStr} berhasil dikirim ke ${teamLabel}${dlSuffix}`
      );
      return true;
    } catch (err) {
      toast.error(
        err?.response?.data?.detail || err?.message || "Gagal membuat request dokumen custom"
      );
      return false;
    } finally {
      setCreatingCustomTeam(null);
    }
  };

  const handleUpdateCustomDoc = async (docId, patch) => {
    if (!deal?.id || !docId) return false;
    try {
      const { data } = await api.patch(`/sales/deals/${deal.id}/custom-documents/${docId}`, patch);
      invalidateApiGetCache("/sales");
      invalidateApiGetCache("/tasks");
      clearCachedSalesOverview(me?.user_id);
      if (data?.deal) {
        syncDealDocStateFromServer(data.deal);
      }
      reloadTasks?.();
      toast.success("Detail dokumen custom berhasil diperbarui.");
      return true;
    } catch (err) {
      toast.error(
        err?.response?.data?.detail || err?.message || "Gagal memperbarui dokumen custom"
      );
      return false;
    }
  };

  const handleDeleteCustomDoc = async (docId) => {
    if (!deal?.id || !docId || deletingCustomDocId) return false;
    setDeletingCustomDocId(docId);
    try {
      const { data } = await api.delete(`/sales/deals/${deal.id}/custom-documents/${docId}`);
      invalidateApiGetCache("/sales");
      invalidateApiGetCache("/tasks");
      clearCachedSalesOverview(me?.user_id);
      if (data?.deal) {
        syncDealDocStateFromServer(data.deal);
      }
      reloadTasks?.();
      toast.success("Dokumen custom berhasil dihapus.");
      return true;
    } catch (err) {
      toast.error(
        err?.response?.data?.detail || err?.message || "Gagal menghapus dokumen custom"
      );
      return false;
    } finally {
      setDeletingCustomDocId(null);
    }
  };

  const toggleSharePicker = async (target) => {
    if (sharePickerTarget === target) {
      setSharePickerTarget(null);
      return;
    }
    setSharePickerTarget(target);
    if (!Array.isArray(shareGroups)) {
      setShareLoading(true);
      try {
        const { data } = await api.get("/conversations");
        const list = (Array.isArray(data) ? data : []).filter((c) => c && c.type === "group");
        setShareGroups(list);
      } catch {
        setShareGroups([]);
      } finally {
        setShareLoading(false);
      }
    }
  };

  const handleShareApprovalToTarget = async (target, { conversationId = "", recipientUserId = "" }) => {
    if (!deal?.id || sharingTarget) return;
    setSharingTarget(target);
    try {
      const { data } = await api.post(`/sales/deals/${deal.id}/documents/${target}/share-approval`, {
        conversation_id: conversationId || undefined,
        recipient_user_id: recipientUserId || undefined,
      });
      invalidateApiGetCache("/sales");
      invalidateApiGetCache("/tasks");
      clearCachedSalesOverview(me?.user_id);

      const info = resolveDocDisplayInfo(target);
      if (data?.deal) {
        if (!info.isCustom) {
          const approvalKey = `${target}_approval`;
          const versionsKey = `${target}_versions`;
          const attKey = `${target}_attachments`;
          setLocalDocOverrides((prev) => ({
            ...prev,
            [target]: {
              ...(prev[target] || {}),
              approval: data.deal[approvalKey] || prev[target]?.approval || null,
              versions: Array.isArray(data.deal[versionsKey]) ? data.deal[versionsKey] : prev[target]?.versions,
              attachments: Array.isArray(data.deal[attKey]) ? data.deal[attKey] : prev[target]?.attachments,
            },
          }));
        }
        syncDealDocStateFromServer(data.deal);
      }
      if (data?.task?.id) {
        onTaskCreated?.(data.task);
      }
      reloadTasks?.();
      setSharePickerTarget(null);

      const destLabel = data?.conversation_name || (recipientUserId ? "Direct Message" : "Grup");
      toast.success(`Kartu approval ${info.docLabel} berhasil dikirim ke ${destLabel}`);
    } catch (err) {
      toast.error(
        err?.response?.data?.detail ||
          err?.message ||
          "Gagal mengirim approval ke grup"
      );
    } finally {
      setSharingTarget(null);
    }
  };

  const handleUploadDocVersion = async (target, { files = [], linkUrl = "", note = "" }) => {
    if (!deal?.id) return false;
    if ((!Array.isArray(files) || files.length === 0) && !String(linkUrl || "").trim()) {
      toast.error("Pilih minimal 1 file atau masukkan link dokumen.");
      return false;
    }
    setUploadingTarget(target);
    try {
      const uploadedFiles = [];
      for (const f of files) {
        const uploaded = await uploadFile(f, { skipCompress: true });
        if (uploaded && (uploaded.id || uploaded.url)) {
          uploadedFiles.push({
            id: uploaded.id || "",
            name: uploaded.name || f.name || "Dokumen",
            url: uploaded.url || (uploaded.id ? fileUrl(uploaded.id) : ""),
            size: uploaded.size || f.size || 0,
            mime: uploaded.mime || f.type || "",
          });
        }
      }

      const { data } = await api.post(`/sales/deals/${deal.id}/documents/${target}/upload`, {
        files: uploadedFiles,
        link_url: String(linkUrl || "").trim(),
        note: String(note || "").trim(),
      });

      invalidateApiGetCache("/sales");
      invalidateApiGetCache("/tasks");
      clearCachedSalesOverview(me?.user_id);

      const info = resolveDocDisplayInfo(target);
      if (data?.deal) {
        if (info.isCustom) {
          const updatedCustom = (data.deal.custom_documents || []).find((c) => c && c.id === target);
          if (updatedCustom) {
            if (Array.isArray(updatedCustom.feedback_log)) {
              setLocalFeedbackLogs((prev) => ({ ...prev, [target]: updatedCustom.feedback_log }));
            }
            setLocalDocOverrides((prev) => ({
              ...prev,
              [target]: {
                approval: updatedCustom.approval || prev[target]?.approval || null,
                versions: Array.isArray(updatedCustom.versions) ? updatedCustom.versions : null,
                attachments: Array.isArray(updatedCustom.attachments) ? updatedCustom.attachments : null,
                preview_url:
                  updatedCustom.preview_link ||
                  data.task?.link_url ||
                  String(linkUrl || "").trim() ||
                  prev[target]?.preview_url ||
                  "",
                draft_version: data.version?.version || updatedCustom.draft_version || "",
              },
            }));
          }
        } else {
          const logKey = `${target}_feedback_log`;
          const versionsKey = `${target}_versions`;
          const attKey = `${target}_attachments`;
          const approvalKey = `${target}_approval`;
          const draftKey = target === "nda" ? "nda_draft_version" : target === "pks" ? "pks_draft_version" : "";

          const nextLog = Array.isArray(data.deal[logKey]) ? data.deal[logKey] : null;
          if (nextLog) {
            setLocalFeedbackLogs((prev) => ({ ...prev, [target]: nextLog }));
          }
          setLocalDocOverrides((prev) => ({
            ...prev,
            [target]: {
              approval: data.deal[approvalKey] || prev[target]?.approval || null,
              versions: Array.isArray(data.deal[versionsKey]) ? data.deal[versionsKey] : null,
              attachments: Array.isArray(data.deal[attKey]) ? data.deal[attKey] : null,
              preview_url:
                data.deal[`${target}_preview_link`] ||
                data.task?.link_url ||
                String(linkUrl || "").trim() ||
                prev[target]?.preview_url ||
                "",
              draft_version: data.version?.version || "",
            },
          }));
          if (draftKey && data.version?.version) {
            setForm((prev) => ({ ...prev, [draftKey]: data.version.version }));
            dirtyFieldsRef.current.delete(draftKey);
          }
        }
        syncDealDocStateFromServer(data.deal);
      }
      reloadTasks?.();

      toast.success(
        `${info.docLabel} ${data?.version?.version || ""} (${uploadedFiles.length} file) berhasil diunggah & disinkronkan`
      );
      return true;
    } catch (err) {
      toast.error(
        err?.response?.data?.detail ||
          err?.message ||
          "Gagal mengunggah file versi dokumen"
      );
      return false;
    } finally {
      setUploadingTarget(null);
    }
  };

  const handleRemoveDocFile = async (target, att) => {
    if (!deal?.id || !att) return false;
    const fileKey = `${target}::${att.id || att.url || att.name}`;
    setRemovingDocFileKey(fileKey);
    try {
      const { data } = await api.post(`/sales/deals/${deal.id}/documents/${target}/remove-file`, {
        file_id: att.id || "",
        file_url: att.url || "",
        file_name: att.name || "",
      });

      invalidateApiGetCache("/sales");
      invalidateApiGetCache("/tasks");
      clearCachedSalesOverview(me?.user_id);

      const info = resolveDocDisplayInfo(target);
      if (data?.deal) {
        if (info.isCustom) {
          const updatedCustom = (data.deal.custom_documents || []).find((c) => c && c.id === target);
          if (updatedCustom) {
            if (Array.isArray(updatedCustom.feedback_log)) {
              setLocalFeedbackLogs((prev) => ({ ...prev, [target]: updatedCustom.feedback_log }));
            }
            setLocalDocOverrides((prev) => ({
              ...prev,
              [target]: {
                approval: updatedCustom.approval || prev[target]?.approval || null,
                versions: Array.isArray(updatedCustom.versions) ? updatedCustom.versions : [],
                attachments: Array.isArray(updatedCustom.attachments) ? updatedCustom.attachments : [],
                preview_url: updatedCustom.preview_link || "",
                draft_version: updatedCustom.draft_version || "v1.0",
              },
            }));
          }
        } else {
          const logKey = `${target}_feedback_log`;
          const versionsKey = `${target}_versions`;
          const attKey = `${target}_attachments`;
          const approvalKey = `${target}_approval`;
          const draftKey = target === "nda" ? "nda_draft_version" : target === "pks" ? "pks_draft_version" : "";

          if (Array.isArray(data.deal[logKey])) {
            setLocalFeedbackLogs((prev) => ({ ...prev, [target]: data.deal[logKey] }));
          }
          setLocalDocOverrides((prev) => ({
            ...prev,
            [target]: {
              approval: data.deal[approvalKey] || prev[target]?.approval || null,
              versions: Array.isArray(data.deal[versionsKey]) ? data.deal[versionsKey] : [],
              attachments: Array.isArray(data.deal[attKey]) ? data.deal[attKey] : [],
              preview_url: data.deal[`${target}_preview_link`] || "",
              draft_version: data.deal[`${target}_draft_version`] || "v1.0",
            },
          }));
          if (draftKey) {
            setForm((prev) => ({ ...prev, [draftKey]: data.deal[draftKey] || "v1.0" }));
            dirtyFieldsRef.current.delete(draftKey);
          }
        }
        syncDealDocStateFromServer(data.deal);
      }
      reloadTasks?.();

      toast.success(`File "${data?.removed_name || att.name || "Dokumen"}" berhasil ditarik dari ${info.docLabel}`);
      return true;
    } catch (err) {
      toast.error(
        err?.response?.data?.detail ||
          err?.message ||
          "Gagal menarik file lampiran dokumen"
      );
      return false;
    } finally {
      setRemovingDocFileKey((cur) => (cur === fileKey ? null : cur));
    }
  };

  const handleWithdrawPic = async (target, taskId, docLabel, teamLabel) => {
    if (!taskId) return false;
    setWithdrawingPicTarget(target);
    try {
      await api.post(`/tasks/${taskId}/assignment-response`, { decision: "unaccept" });
      invalidateApiGetCache("/sales");
      invalidateApiGetCache("/tasks");
      clearCachedSalesOverview(me?.user_id);
      await reloadTasks?.({ silent: true });
      if (deal?.id) {
        try {
          const { data } = await api.get(`/sales/deals/${encodeURIComponent(deal.id)}`);
          if (data?.deal) {
            syncDealDocStateFromServer(data.deal);
            onSaved?.(data.deal);
          }
        } catch {}
      }
      toast.success(
        `Anda telah menarik diri dari tugas ${docLabel || "dokumen"}. Penawaran dibuka kembali ke ${teamLabel || "tim"}.`
      );
      return true;
    } catch (err) {
      toast.error(
        err?.response?.data?.detail ||
          err?.message ||
          "Gagal menarik diri dari penugasan dokumen"
      );
      return false;
    } finally {
      setWithdrawingPicTarget((cur) => (cur === target ? null : cur));
    }
  };

  const handleSendReviewFeedback = async (target, text, mode = "revision") => {
    if (!deal?.id) return false;
    const clean = String(text || "").trim();
    if (!clean) return false;
    setSendingFeedbackTarget(target);
    try {
      const { data } = await api.post(`/sales/deals/${deal.id}/review-feedback`, {
        target,
        text: clean,
        mode,
      });
      invalidateApiGetCache("/sales");
      clearCachedSalesOverview(me?.user_id);

      const info = resolveDocDisplayInfo(target);
      const noteKey = !info.isCustom
        ? target === "nda"
          ? "nda_note"
          : target === "pks"
          ? "pks_note"
          : "invoice_note"
        : "";

      if (data?.deal) {
        const updatedCustom = info.isCustom
          ? (data.deal.custom_documents || []).find((c) => c && c.id === target)
          : null;
        const nextLog = info.isCustom
          ? Array.isArray(updatedCustom?.feedback_log)
            ? updatedCustom.feedback_log
            : null
          : Array.isArray(data.deal[`${target}_feedback_log`])
          ? data.deal[`${target}_feedback_log`]
          : null;
        setLocalFeedbackLogs((prev) => ({ ...prev, [target]: nextLog }));
        if (mode === "revision") {
          setLocalApprovedTargets((prev) => ({ ...prev, [target]: false }));
        }
        setLocalDocOverrides((prev) => ({
          ...prev,
          [target]: {
            ...(prev[target] || {}),
            approval:
              (info.isCustom ? updatedCustom?.approval : data.deal[`${target}_approval`]) ||
              (mode === "revision"
                ? { slot1_approved: false, slot2_approved: false, count: 0, is_fully_approved: false }
                : prev[target]?.approval || null),
          },
        }));
        if (noteKey) {
          setForm((prev) => ({ ...prev, [noteKey]: clean }));
          dirtyFieldsRef.current.delete(noteKey);
        }
        syncDealDocStateFromServer(data.deal);
      } else if (data?.entry) {
        setLocalFeedbackLogs((prev) => {
          const base =
            prev[target] ??
            (info.isCustom
              ? Array.isArray(info.customDoc?.feedback_log)
                ? info.customDoc.feedback_log
                : []
              : Array.isArray(deal?.[`${target}_feedback_log`])
              ? deal[`${target}_feedback_log`]
              : []);
          return { ...prev, [target]: [...base, data.entry] };
        });
        if (mode === "revision") {
          setLocalApprovedTargets((prev) => ({ ...prev, [target]: false }));
          setLocalDocOverrides((prev) => ({
            ...prev,
            [target]: {
              ...(prev[target] || {}),
              approval: { slot1_approved: false, slot2_approved: false, count: 0, is_fully_approved: false },
            },
          }));
        }
        if (noteKey) {
          setForm((prev) => ({ ...prev, [noteKey]: clean }));
          dirtyFieldsRef.current.delete(noteKey);
        }
      }
      reloadTasks?.();

      const teamLabel = data?.team_label || info.teamLabel;
      if (mode === "comment") {
        if (data?.task_commented && data?.task_key) {
          toast.success(`Komentar ${info.docLabel} terkirim & sinkron ke komentar ${data.task_key}`);
        } else {
          toast.success(`Komentar ${info.docLabel} terkirim ke thread dokumen`);
        }
      } else if (data?.task_commented && data?.task_key) {
        toast.success(
          tr(
            "sales_drawer_toast_feedback_commented",
            "Catatan revisi {doc} terkirim ke komentar {taskKey} & notifikasi {team}"
          )
            .replace("{doc}", info.docLabel)
            .replace("{taskKey}", data.task_key)
            .replace("{team}", teamLabel)
        );
      } else {
        toast.success(
          tr(
            "sales_drawer_toast_feedback_saved",
            "Catatan revisi {doc} tersimpan & notifikasi dikirim ke {team}"
          )
            .replace("{doc}", info.docLabel)
            .replace("{team}", teamLabel)
        );
      }
      return true;
    } catch (err) {
      toast.error(
        err?.response?.data?.detail ||
          err?.message ||
          tr("sales_drawer_err_feedback_send", "Gagal mengirim catatan revisi")
      );
      return false;
    } finally {
      setSendingFeedbackTarget(null);
    }
  };

  const handleApproveReview = async (target, optionalText = "") => {
    if (!deal?.id) return false;
    const clean = String(optionalText || "").trim();
    setApprovingTarget(target);
    try {
      const { data } = await api.post(`/sales/deals/${deal.id}/review-approve`, {
        target,
        text: clean,
      });
      invalidateApiGetCache("/sales");
      clearCachedSalesOverview(me?.user_id);

      const info = resolveDocDisplayInfo(target);
      const noteKey = !info.isCustom
        ? target === "nda"
          ? "nda_note"
          : target === "pks"
          ? "pks_note"
          : "invoice_note"
        : "";
      const updatedCustom =
        info.isCustom && data?.deal
          ? (data.deal.custom_documents || []).find((c) => c && c.id === target)
          : null;

      const nextApproval =
        data?.approval ||
        (info.isCustom ? updatedCustom?.approval : data?.deal?.[`${target}_approval`]) ||
        null;
      const fullyApproved = Boolean(nextApproval?.is_fully_approved);
      setLocalApprovedTargets((prev) => ({ ...prev, [target]: fullyApproved }));
      if (nextApproval) {
        setLocalDocOverrides((prev) => ({
          ...prev,
          [target]: {
            ...(prev[target] || {}),
            approval: nextApproval,
          },
        }));
      }
      if (data?.deal) {
        const nextLog = info.isCustom
          ? Array.isArray(updatedCustom?.feedback_log)
            ? updatedCustom.feedback_log
            : null
          : Array.isArray(data.deal[`${target}_feedback_log`])
          ? data.deal[`${target}_feedback_log`]
          : null;
        if (nextLog) {
          setLocalFeedbackLogs((prev) => ({ ...prev, [target]: nextLog }));
        }
        if (clean && noteKey) {
          setForm((prev) => ({ ...prev, [noteKey]: clean }));
          dirtyFieldsRef.current.delete(noteKey);
        }
        if (!info.isCustom && info.team === "legal" && data.deal[`${target}_status`]) {
          setForm((prev) => ({ ...prev, [`${target}_status`]: data.deal[`${target}_status`] }));
          dirtyFieldsRef.current.delete(`${target}_status`);
        }
        syncDealDocStateFromServer(data.deal);
      }
      reloadTasks?.();

      const teamLabel = data?.team_label || info.teamLabel;
      if (fullyApproved && data?.task_moved_to_signing && data?.task_key) {
        toast.success(
          `${info.docLabel} di-approve 2/2! Status ${data.task_key} otomatis masuk Signing — pindahkan ke Done di Menu Tugas setelah tanda tangan selesai.`
        );
      } else if (fullyApproved && data?.task_completed && data?.task_key) {
        toast.success(
          tr(
            "sales_drawer_toast_approve_done",
            "{doc} di-approve 2/2 & card {taskKey} di {team} otomatis pindah ke Done"
          )
            .replace("{doc}", info.docLabel)
            .replace("{taskKey}", data.task_key)
            .replace("{team}", teamLabel)
        );
      } else if (fullyApproved) {
        toast.success(
          info.team === "legal"
            ? `${info.docLabel} di-approve lengkap (2/2) & masuk tahap Signing! Tombol kirim ke klien kini aktif.`
            : `${info.docLabel} telah di-approve lengkap (2/2)! Tombol kirim ke klien kini aktif.`
        );
      } else {
        const missing = nextApproval?.slot1_approved ? nextApproval?.slot2_label : nextApproval?.slot1_label;
        toast.success(
          `Approval ${info.docLabel} tercatat (1/2). Menunggu persetujuan ${missing || "pihak kedua"}.`
        );
      }
      return true;
    } catch (err) {
      toast.error(
        err?.response?.data?.detail ||
          err?.message ||
          tr("sales_drawer_err_approve", "Gagal menyetujui review")
      );
      return false;
    } finally {
      setApprovingTarget(null);
    }
  };

  const handleDelete = async () => {
    if (!deal?.id) return;
    setDeleting(true);
    try {
      const { data } = await api.delete(`/sales/deals/${deal.id}`);
      invalidateApiGetCache("/sales");
      invalidateApiGetCache("/tasks");
      clearCachedSalesOverview(me?.user_id);
      const trashedCount = Number(data?.trashed_tasks_count ?? deletePackageTasks.length ?? 0);
      toast.success(
        trashedCount > 0
          ? tr(
              "sales_drawer_toast_deleted_pkg",
              "Deal {company} & {count} tugas terkait dipindahkan ke Trash"
            )
              .replace("{company}", deal.company_name)
              .replace("{count}", String(trashedCount))
          : tr("sales_drawer_toast_deleted", "Deal {company} dipindahkan ke Trash").replace(
              "{company}",
              deal.company_name
            )
      );
      setConfirmDeleteOpen(false);
      onDeleted?.(deal.id, data);
      onClose?.();
    } catch (err) {
      toast.error(
        err?.response?.data?.detail ||
          err?.message ||
          tr("sales_drawer_err_delete", "Gagal memindahkan deal ke Trash")
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleSendDocumentToClient = async (docType, channel) => {
    const info = resolveDocDisplayInfo(docType);
    const approvalView = docApprovalViews?.[docType];
    if (!approvalView?.is_fully_approved) {
      toast.error(
        `Dokumen ${info.docLabel} belum disetujui penuh 2/2 (${approvalView?.missing_roles_label || "Manager & PIC Sales"})`
      );
      return;
    }
    const channelLabel = channel === "whatsapp" ? "WhatsApp" : "Email";
    if (info.isCustom) {
      if (!isCreate && deal?.id && info.customDoc?.id) {
        try {
          const patch = info.team === "finance" ? { status: "sent" } : { position: "client" };
          const { data } = await api.patch(
            `/sales/deals/${deal.id}/custom-documents/${info.customDoc.id}`,
            patch
          );
          invalidateApiGetCache("/sales");
          clearCachedSalesOverview(me?.user_id);
          if (data?.deal) syncDealDocStateFromServer(data.deal);
        } catch {
          // non-blocking
        }
      }
      return;
    }

    if (docType === "nda" || docType === "pks") {
      const posField = docType === "nda" ? "nda_position" : "pks_position";
      const docName = docType === "nda" ? "NDA" : "PKS";
      const draftVer = docType === "nda" ? form.nda_draft_version : form.pks_draft_version;
      const alreadyAtClient = form[posField] === "client";

      setField(posField, "client");

      if (!isCreate && deal?.id) {
        try {
          const { data } = await api.patch(`/sales/deals/${deal.id}`, {
            [posField]: "client",
            sync_task: false,
            activity_type: "doc_sent",
            activity_note: `Dokumen ${docName}${draftVer ? ` (${draftVer})` : ""} dikirim ke klien via ${channelLabel} — posisi dokumen otomatis diatur ke Di Klien.`,
          });
          dirtyFieldsRef.current.delete(posField);
          invalidateApiGetCache("/sales");
          clearCachedSalesOverview(me?.user_id);
          if (data?.deal) onSaved?.(data.deal);
          if (!alreadyAtClient) {
            toast.success(
              tr(
                "sales_drawer_toast_doc_at_client",
                'Posisi Dokumen {doc} otomatis diubah ke "Di Klien"'
              ).replace("{doc}", docName)
            );
          }
        } catch (err) {
          toast.error(
            err?.response?.data?.detail ||
              err?.message ||
              tr("sales_drawer_err_doc_pos", "Gagal memperbarui posisi dokumen {doc}").replace(
                "{doc}",
                docName
              )
          );
        }
      } else if (!alreadyAtClient) {
        toast.success(
          tr(
            "sales_drawer_toast_doc_at_client",
            'Posisi Dokumen {doc} otomatis diubah ke "Di Klien"'
          ).replace("{doc}", docName)
        );
      }
      return;
    }

    if (docType === "invoice") {
      const shouldMarkSent = !form.invoice_status || form.invoice_status === "not_sent";
      const sentDate = form.invoice_sent_date || addDaysIsoDate(0);
      if (shouldMarkSent) {
        setField("invoice_status", "sent");
        if (!form.invoice_sent_date) setField("invoice_sent_date", sentDate);
      }
      if (!isCreate && deal?.id) {
        try {
          const patchPayload = {
            sync_task: false,
            activity_type: "doc_sent",
            activity_note: `Link Invoice${form.invoice_number ? ` ${form.invoice_number}` : ""} dikirim ke klien via ${channelLabel}.`,
            ...(shouldMarkSent ? { invoice_status: "sent", invoice_sent_date: sentDate } : {}),
          };
          const { data } = await api.patch(`/sales/deals/${deal.id}`, patchPayload);
          if (shouldMarkSent) {
            dirtyFieldsRef.current.delete("invoice_status");
            dirtyFieldsRef.current.delete("invoice_sent_date");
          }
          invalidateApiGetCache("/sales");
          clearCachedSalesOverview(me?.user_id);
          if (data?.deal) onSaved?.(data.deal);
          if (shouldMarkSent) {
            toast.success(
              tr(
                "sales_drawer_toast_inv_sent",
                'Status Invoice otomatis diperbarui ke "Terkirim ke Klien"'
              )
            );
          }
        } catch {
          // non-blocking
        }
      }
    }
  };

  const activeEmailThread =
    localEmailThread !== undefined ? localEmailThread : deal?.email_thread || null;

  const openGmailModal = (docType, resolvedUrl = "") => {
    const info = resolveDocDisplayInfo(docType);
    const approvalView = docApprovalViews?.[docType];
    if (!approvalView?.is_fully_approved) {
      toast.error(
        `Dokumen ${info.docLabel} belum disetujui penuh 2/2 (${approvalView?.missing_roles_label || "Manager & PIC Sales"})`
      );
      return;
    }
    setGmailModalDocUrl(resolvedUrl || "");
    setGmailModalTarget(docType);
  };

  const handleGmailSentSuccess = (docType, result = {}) => {
    const info = resolveDocDisplayInfo(docType);
    if (result?.deal) {
      if (result.deal.email_thread !== undefined) {
        setLocalEmailThread(result.deal.email_thread || null);
      }
      if (docType === "nda") {
        setField("nda_position", result.deal.nda_position || "client");
        dirtyFieldsRef.current.delete("nda_position");
        if (result.deal.nda_status) {
          setField("nda_status", result.deal.nda_status);
          dirtyFieldsRef.current.delete("nda_status");
        }
      } else if (docType === "pks") {
        setField("pks_position", result.deal.pks_position || "client");
        dirtyFieldsRef.current.delete("pks_position");
        if (result.deal.pks_status) {
          setField("pks_status", result.deal.pks_status);
          dirtyFieldsRef.current.delete("pks_status");
        }
      } else if (docType === "invoice") {
        setField("invoice_status", result.deal.invoice_status || "sent");
        if (result.deal.invoice_sent_date) {
          setField("invoice_sent_date", result.deal.invoice_sent_date);
        }
        dirtyFieldsRef.current.delete("invoice_status");
        dirtyFieldsRef.current.delete("invoice_sent_date");
      }
      invalidateApiGetCache("/sales");
      clearCachedSalesOverview(me?.user_id);
      syncDealDocStateFromServer(result.deal);
    }

    const attCount = Number(result?.attached_count || 0);
    const modeMsg = result?.replied_in_thread
      ? "berhasil dibalas di thread email awal"
      : "berhasil dikirim via Gmail";
    const attMsg = attCount > 0 ? ` (+${attCount} lampiran)` : "";
    toast.success(`${info.docLabel} ${modeMsg}${attMsg}.`);
  };

  const mergedDealForCopy = useMemo(
    () => ({ ...(deal || {}), ...form }),
    [deal, form]
  );
  const waUrl = buildSalesWhatsAppUrl(
    mergedDealForCopy,
    me?.name || tr("sales_default_sender", "Tim ASLI RI"),
    tr
  );
  const mailUrl = buildSalesMailtoUrl(
    mergedDealForCopy,
    me?.name || tr("sales_default_sender", "Tim ASLI RI"),
    tr
  );

  const linkedTaskList = useMemo(() => {
    if (Array.isArray(deal?.linked_task_list)) return deal.linked_task_list;
    const lt = deal?.linked_tasks;
    if (!lt || typeof lt !== "object") return [];
    const list = [];
    for (const [k, label] of [
      ["next_action", tr("sales_kind_followup", "Follow-Up")],
      ["legal_nda", tr("sales_kind_legal_nda", "Legal NDA")],
      ["legal_pks", tr("sales_kind_legal_pks", "Legal PKS")],
      ["legal", tr("sales_kind_legal", "Legal")],
      ["finance", tr("sales_kind_invoice", "Invoice")],
      ["escalation", tr("sales_kind_escalation", "Eskalasi")],
    ]) {
      if (lt[`${k}_task_id`]) {
        list.push({
          id: lt[`${k}_task_id`],
          key: lt[`${k}_task_key`] || "Task",
          kindLabel: label,
        });
      }
    }
    return list;
  }, [deal, tr]);

  const deletePackageTasks = useMemo(() => {
    const taskArr = Array.isArray(ctxTasks) ? ctxTasks : [];
    const byId = new Map();
    const kindLabelMap = {
      next_action: tr("sales_kind_followup", "Follow-Up"),
      legal_nda: tr("sales_kind_legal_nda", "Legal NDA"),
      legal_pks: tr("sales_kind_legal_pks", "Legal PKS"),
      legal: tr("sales_kind_legal", "Legal"),
      finance: tr("sales_kind_invoice", "Invoice"),
      escalation: tr("sales_kind_escalation", "Eskalasi"),
    };

    for (const item of linkedTaskList) {
      if (!item?.id) continue;
      const live = taskArr.find((t) => t && t.id === item.id);
      if (live && (live.sales_trashed || live.trashed)) continue;
      byId.set(String(item.id), {
        id: String(item.id),
        key: live?.key || live?.number_str || item.key || "Task",
        title: live?.title || item.title || "",
        kindLabel: item.kindLabel || kindLabelMap[item.kind] || tr("sales_kind_related", "Tugas Terkait"),
      });
    }

    if (deal?.id) {
      for (const t of taskArr) {
        if (!t || !t.id || t.sales_trashed || t.trashed) continue;
        if (t.sales_deal_id === deal.id || t.sales_trashed_deal_id === deal.id) {
          const existing = byId.get(String(t.id));
          if (!existing) {
            byId.set(String(t.id), {
              id: String(t.id),
              key: t.key || t.number_str || "Task",
              title: t.title || "",
              kindLabel: kindLabelMap[t.sales_task_kind] || tr("sales_kind_related", "Tugas Terkait"),
            });
          } else if (!existing.title && t.title) {
            existing.title = t.title;
          }
        }
      }
    }

    return Array.from(byId.values());
  }, [linkedTaskList, ctxTasks, deal?.id, tr]);

  const syncedTaskPreviews = useMemo(() => {
    const taskArr = Array.isArray(ctxTasks) ? ctxTasks : [];
    const lt = deal?.linked_tasks && typeof deal.linked_tasks === "object" ? deal.linked_tasks : {};
    const listArr = Array.isArray(deal?.linked_task_list) ? deal.linked_task_list : [];

    const userLookup = new Map();
    for (const u of [...(Array.isArray(ctxUsers) ? ctxUsers : []), ...(Array.isArray(directory) ? directory : [])]) {
      if (u && u.user_id && !userLookup.has(u.user_id)) {
        userLookup.set(u.user_id, {
          user_id: u.user_id,
          name: u.name || u.email || u.user_id,
          avatar: u.avatar || u.picture || "",
        });
      }
    }

    const resolveOne = ({
      kind,
      optimisticKey,
      primaryTaskId,
      primaryTaskKey,
      legacyDocType,
      serverLink,
      trackerFallbackLink,
      serverAssigned,
      serverAcceptedPics,
      serverPendingCount,
      serverTaskStatus,
      serverReviewApproved,
    }) => {
      const listItem = listArr.find((item) => item && item.kind === kind);
      const opt = justAssignedKinds[optimisticKey];
      let taskId = primaryTaskId || listItem?.id || opt?.taskId || null;
      let taskKey = primaryTaskKey || listItem?.key || opt?.taskKey || null;

      let liveTask = taskId ? taskArr.find((item) => item && item.id === taskId) : null;
      if (!liveTask && deal?.id) {
        liveTask =
          taskArr.find(
            (item) => item && item.sales_deal_id === deal.id && item.sales_task_kind === kind
          ) || null;
      }
      if (!liveTask && legacyDocType && lt.legal_task_id) {
        const leg = taskArr.find((item) => item && item.id === lt.legal_task_id);
        if (leg) {
          const matchesLegacy =
            legacyDocType === "pks"
              ? leg.sales_doc_type === "pks"
              : leg.sales_doc_type !== "pks";
          if (matchesLegacy) liveTask = leg;
        }
      }

      if (liveTask) {
        taskId = liveTask.id;
        taskKey = liveTask.key || liveTask.number_str || taskKey || "Task";
      }

      const targetKey =
        kind === "legal_nda" ? "nda" : kind === "legal_pks" ? "pks" : "invoice";
      const docOverride = localDocOverrides?.[targetKey] || null;
      const previewUrl = String(
        docOverride?.preview_url ||
          (liveTask ? liveTask.link_url || "" : "") ||
          serverLink ||
          listItem?.link_url ||
          trackerFallbackLink ||
          ""
      ).trim();

      const serverAttachments = Array.isArray(deal?.[`${targetKey}_attachments`])
        ? deal[`${targetKey}_attachments`]
        : [];
      const overrideAttachments = Array.isArray(docOverride?.attachments)
        ? docOverride.attachments
        : [];
      const taskAttachments = Array.isArray(liveTask?.attachments) ? liveTask.attachments : [];
      const seenAtt = new Set();
      const mergedAttachments = [];
      for (const att of [...overrideAttachments, ...serverAttachments, ...taskAttachments]) {
        if (!att) continue;
        const sig = String(att.id || att.url || att.name || "");
        if (!sig || seenAtt.has(sig)) continue;
        seenAtt.add(sig);
        mergedAttachments.push(att);
      }

      const rawVersions = Array.isArray(docOverride?.versions)
        ? docOverride.versions
        : Array.isArray(deal?.[`${targetKey}_versions`])
        ? deal[`${targetKey}_versions`]
        : [];
      const maxVerNum = rawVersions.reduce((acc, v) => {
        const m = String(v?.version || "").match(/v?(\d+)/i);
        return m ? Math.max(acc, Number(m[1])) : acc;
      }, 0);
      const nextVersionLabel = `v${maxVerNum + 1}.0`;

      const assigned = Boolean(opt || liveTask || serverAssigned || taskId);
      const taskStatus = liveTask ? liveTask.status : serverTaskStatus || listItem?.status || null;
      const isDone = taskStatus === "done" || Boolean(serverReviewApproved);

      let acceptedPics = Array.isArray(serverAcceptedPics) ? serverAcceptedPics : [];
      let pendingCount = Number(serverPendingCount || 0);

      if (liveTask) {
        const liveIds = Array.from(
          new Set(
            [
              ...(Array.isArray(liveTask.assignee_ids) ? liveTask.assignee_ids : []),
              ...(liveTask.assignee_id ? [liveTask.assignee_id] : []),
            ]
              .map((id) => String(id || "").trim())
              .filter(Boolean)
          )
        );
        acceptedPics = liveIds
          .map((uid) => userLookup.get(uid) || serverAcceptedPics?.find((p) => p.user_id === uid))
          .filter(Boolean);

        const pendingIds = new Set(
          (Array.isArray(liveTask.pending_assignees) ? liveTask.pending_assignees : [])
            .filter((p) => p && p.status === "pending" && p.user_id && !liveIds.includes(String(p.user_id)))
            .map((p) => String(p.user_id))
        );
        pendingCount = pendingIds.size;
      } else if (opt && !serverAssigned) {
        pendingCount = Math.max(pendingCount, Number(opt.invitedCount || 0));
      }

      return {
        previewUrl,
        attachments: mergedAttachments,
        versions: rawVersions,
        nextVersionLabel,
        liveTask,
        taskId,
        taskKey,
        assigned,
        acceptedPics,
        pendingCount,
        taskStatus,
        isDone,
      };
    };

    const nda = resolveOne({
      kind: "legal_nda",
      optimisticKey: "legal_nda",
      primaryTaskId: deal?.nda_task_id || lt.legal_nda_task_id,
      primaryTaskKey: deal?.nda_task_key || lt.legal_nda_task_key,
      legacyDocType: "nda",
      serverLink: deal?.nda_preview_link,
      trackerFallbackLink: deal?.legal_tracker?.nda?.preview_url,
      serverAssigned: deal?.nda_assigned,
      serverAcceptedPics: deal?.nda_accepted_pics,
      serverPendingCount: deal?.nda_pending_count,
      serverTaskStatus: deal?.nda_task_status,
      serverReviewApproved: deal?.nda_review_approved,
    });

    const pks = resolveOne({
      kind: "legal_pks",
      optimisticKey: "legal_pks",
      primaryTaskId: deal?.pks_task_id || lt.legal_pks_task_id,
      primaryTaskKey: deal?.pks_task_key || lt.legal_pks_task_key,
      legacyDocType: "pks",
      serverLink: deal?.pks_preview_link,
      trackerFallbackLink: deal?.legal_tracker?.pks?.preview_url,
      serverAssigned: deal?.pks_assigned,
      serverAcceptedPics: deal?.pks_accepted_pics,
      serverPendingCount: deal?.pks_pending_count,
      serverTaskStatus: deal?.pks_task_status,
      serverReviewApproved: deal?.pks_review_approved,
    });

    const invoice = resolveOne({
      kind: "finance",
      optimisticKey: "finance_invoice",
      primaryTaskId: deal?.invoice_task_id || lt.finance_task_id,
      primaryTaskKey: deal?.invoice_task_key || lt.finance_task_key,
      legacyDocType: null,
      serverLink: deal?.invoice_preview_link,
      trackerFallbackLink: deal?.invoice_tracker?.preview_url,
      serverAssigned: deal?.invoice_assigned,
      serverAcceptedPics: deal?.invoice_accepted_pics,
      serverPendingCount: deal?.invoice_pending_count,
      serverTaskStatus: deal?.invoice_task_status,
      serverReviewApproved: deal?.invoice_review_approved,
    });

    const customById = {};
    for (const cdoc of customDocsList) {
      if (!cdoc || !cdoc.id) continue;
      let liveTask = cdoc.task_id
        ? taskArr.find((item) => item && item.id === cdoc.task_id)
        : null;
      if (!liveTask && deal?.id) {
        liveTask =
          taskArr.find(
            (item) =>
              item &&
              item.sales_deal_id === deal.id &&
              item.sales_custom_doc_id === cdoc.id
          ) || null;
      }
      const taskId = liveTask?.id || cdoc.task_id || null;
      const taskKey = liveTask?.key || liveTask?.number_str || cdoc.task_key || (taskId ? "Task" : null);
      const docOverride = localDocOverrides?.[cdoc.id] || null;
      const previewUrl = String(
        docOverride?.preview_url ||
          (liveTask ? liveTask.link_url || "" : "") ||
          cdoc.preview_link ||
          ""
      ).trim();

      const serverAttachments = Array.isArray(cdoc.attachments) ? cdoc.attachments : [];
      const overrideAttachments = Array.isArray(docOverride?.attachments)
        ? docOverride.attachments
        : [];
      const taskAttachments = Array.isArray(liveTask?.attachments) ? liveTask.attachments : [];
      const seenAtt = new Set();
      const mergedAttachments = [];
      for (const att of [...overrideAttachments, ...serverAttachments, ...taskAttachments]) {
        if (!att) continue;
        const sig = String(att.id || att.url || att.name || "");
        if (!sig || seenAtt.has(sig)) continue;
        seenAtt.add(sig);
        mergedAttachments.push(att);
      }

      const rawVersions = Array.isArray(docOverride?.versions)
        ? docOverride.versions
        : Array.isArray(cdoc.versions)
        ? cdoc.versions
        : [];
      const maxVerNum = rawVersions.reduce((acc, v) => {
        const m = String(v?.version || "").match(/v?(\d+)/i);
        return m ? Math.max(acc, Number(m[1])) : acc;
      }, 0);
      const nextVersionLabel = `v${maxVerNum + 1}.0`;
      const assigned = Boolean(liveTask || cdoc.assigned || taskId);
      const taskStatus = liveTask ? liveTask.status : cdoc.task_status || null;
      const isDone = taskStatus === "done";

      let acceptedPics = Array.isArray(cdoc.accepted_pics) ? cdoc.accepted_pics : [];
      let pendingCount = Number(cdoc.pending_count || 0);
      if (liveTask) {
        const liveIds = Array.from(
          new Set(
            [
              ...(Array.isArray(liveTask.assignee_ids) ? liveTask.assignee_ids : []),
              ...(liveTask.assignee_id ? [liveTask.assignee_id] : []),
            ]
              .map((id) => String(id || "").trim())
              .filter(Boolean)
          )
        );
        acceptedPics = liveIds
          .map((uid) => userLookup.get(uid) || cdoc.accepted_pics?.find((p) => p.user_id === uid))
          .filter(Boolean);
        const pendingIds = new Set(
          (Array.isArray(liveTask.pending_assignees) ? liveTask.pending_assignees : [])
            .filter((p) => p && p.status === "pending" && p.user_id && !liveIds.includes(String(p.user_id)))
            .map((p) => String(p.user_id))
        );
        pendingCount = pendingIds.size;
      }

      customById[cdoc.id] = {
        previewUrl,
        attachments: mergedAttachments,
        versions: rawVersions,
        nextVersionLabel,
        liveTask,
        taskId,
        taskKey,
        assigned,
        acceptedPics,
        pendingCount,
        taskStatus,
        isDone,
      };
    }

    const legalAcceptedMap = new Map();
    for (const p of [...nda.acceptedPics, ...pks.acceptedPics]) {
      if (p?.user_id && !legalAcceptedMap.has(p.user_id)) legalAcceptedMap.set(p.user_id, p);
    }
    const legalAcceptedPics =
      legalAcceptedMap.size > 0
        ? Array.from(legalAcceptedMap.values())
        : Array.isArray(deal?.legal_accepted_pics)
        ? deal.legal_accepted_pics
        : [];
    const legalAssigned = nda.assigned || pks.assigned || Boolean(deal?.legal_assigned);
    const legalPendingCount = Math.max(
      nda.pendingCount,
      pks.pendingCount,
      legalAcceptedPics.length === 0 ? Number(deal?.legal_pending_count || 0) : 0
    );

    return {
      nda,
      pks,
      invoice,
      customById,
      legal: {
        assigned: legalAssigned,
        acceptedPics: legalAcceptedPics,
        pendingCount: legalPendingCount,
      },
    };
  }, [deal, ctxTasks, ctxUsers, directory, justAssignedKinds, localDocOverrides, customDocsList]);

  const docApprovalViews = useMemo(() => {
    const salesOwnerId = form.sales_owner_id || deal?.sales_owner_id || "";
    const views = {
      nda: computeSalesDocApprovalView("nda", {
        deal,
        liveTask: syncedTaskPreviews.nda.liveTask,
        me,
        orgUnits,
        salesOwnerId,
        overrideApproval: localDocOverrides.nda?.approval || null,
        team: "legal",
      }),
      pks: computeSalesDocApprovalView("pks", {
        deal,
        liveTask: syncedTaskPreviews.pks.liveTask,
        me,
        orgUnits,
        salesOwnerId,
        overrideApproval: localDocOverrides.pks?.approval || null,
        team: "legal",
      }),
      invoice: computeSalesDocApprovalView("invoice", {
        deal,
        liveTask: syncedTaskPreviews.invoice.liveTask,
        me,
        orgUnits,
        salesOwnerId,
        overrideApproval: localDocOverrides.invoice?.approval || null,
        team: "finance",
      }),
    };
    for (const cdoc of customDocsList) {
      if (!cdoc?.id) continue;
      views[cdoc.id] = computeSalesDocApprovalView(cdoc.id, {
        deal,
        liveTask: syncedTaskPreviews.customById?.[cdoc.id]?.liveTask || null,
        me,
        orgUnits,
        salesOwnerId,
        overrideApproval: localDocOverrides[cdoc.id]?.approval || null,
        team: cdoc.team === "finance" ? "finance" : "legal",
        docObj: cdoc,
      });
    }
    return views;
  }, [deal, syncedTaskPreviews, me, orgUnits, form.sales_owner_id, localDocOverrides, customDocsList]);

  const followUpTarget = useMemo(
    () =>
      resolveDealFollowUpTarget(
        {
          ...(deal || {}),
          ...form,
          nda_task_id: syncedTaskPreviews.nda.taskId || deal?.nda_task_id,
          nda_task_key: syncedTaskPreviews.nda.taskKey || deal?.nda_task_key,
          nda_assigned: syncedTaskPreviews.nda.assigned || deal?.nda_assigned,
          nda_accepted_pics: syncedTaskPreviews.nda.acceptedPics,
          nda_review_approved:
            typeof localApprovedTargets.nda === "boolean"
              ? localApprovedTargets.nda
              : docApprovalViews.nda.is_fully_approved || syncedTaskPreviews.nda.isDone,
          pks_task_id: syncedTaskPreviews.pks.taskId || deal?.pks_task_id,
          pks_task_key: syncedTaskPreviews.pks.taskKey || deal?.pks_task_key,
          pks_assigned: syncedTaskPreviews.pks.assigned || deal?.pks_assigned,
          pks_accepted_pics: syncedTaskPreviews.pks.acceptedPics,
          pks_review_approved:
            typeof localApprovedTargets.pks === "boolean"
              ? localApprovedTargets.pks
              : docApprovalViews.pks.is_fully_approved || syncedTaskPreviews.pks.isDone,
          legal_accepted_pics: syncedTaskPreviews.legal.acceptedPics,
        },
        { liveTasks: ctxTasks, directory }
      ),
    [deal, form, syncedTaskPreviews, docApprovalViews, localApprovedTargets, ctxTasks, directory]
  );

  const handleFollowUpLegalDirect = async () => {
    const pic = followUpTarget.assignedPic;
    if (pic?.user_id) {
      if (pic.user_id === me?.user_id) {
        if (followUpTarget.taskId) {
          onClose?.();
          navigate(`/tasks?task=${followUpTarget.taskId}`);
          toast.info(
            tr("sales_toast_you_are_legal_pic", "Anda adalah PIC Legal untuk {doc} deal ini").replace(
              "{doc}",
              followUpTarget.docLabel
            )
          );
        } else {
          setActiveTab("legal");
          toast.info(
            tr("sales_toast_you_are_legal_pic", "Anda adalah PIC Legal untuk {doc} deal ini").replace(
              "{doc}",
              followUpTarget.docLabel
            )
          );
        }
        return;
      }
      setOpeningLegalDm(true);
      try {
        const draftMsg = buildSalesLegalFollowUpMessage(
          mergedDealForCopy,
          {
            docLabel: followUpTarget.docLabel,
            draftVersion: followUpTarget.draftVersion,
            taskKey: followUpTarget.taskKey,
            picName: pic.name,
          },
          tr
        );
        const { data } = await api.post("/conversations/dm", { user_id: pic.user_id });
        if (data?.id) {
          toast.success(
            tr(
              "sales_toast_dm_legal_open",
              "Membuka pesan langsung ke {pic} ({doc} Di Internal)"
            )
              .replace("{pic}", pic.name)
              .replace("{doc}", followUpTarget.docLabel)
          );
          onClose?.();
          navigate(`/messages/${data.id}?draft=${encodeURIComponent(draftMsg)}`);
          return;
        }
      } catch (err) {
        toast.error(
          err?.response?.data?.detail ||
            tr("sales_err_dm_legal", "Gagal membuka chat dengan Tim Legal")
        );
      } finally {
        setOpeningLegalDm(false);
      }
    }

    if (followUpTarget.taskId) {
      toast.info(
        tr(
          "sales_toast_legal_not_accepted",
          "Tim Legal belum menerima tugas {doc} — membuka card tugas"
        ).replace("{doc}", followUpTarget.taskKey || followUpTarget.docLabel)
      );
      onClose?.();
      navigate(`/tasks?task=${followUpTarget.taskId}`);
      return;
    }

    setActiveTab("legal");
    toast.info(
      tr(
        "sales_toast_no_legal_assigned",
        "Belum ada tim Legal yang ditugaskan untuk {doc} — silakan buat task di tab Legal"
      ).replace("{doc}", followUpTarget.docLabel)
    );
  };

  return (
    <>
    <Sheet open={open} onOpenChange={(nextOpen) => !nextOpen && onClose?.()}>
      <SheetContent
        side="right"
        onEscapeKeyDown={(e) => {
          if (gmailModalTarget) {
            e.preventDefault();
            setGmailModalTarget(null);
            return;
          }
          if (sharePickerTarget) {
            e.preventDefault();
            setSharePickerTarget(null);
            return;
          }
          if (escalateModalOpen || confirmDeleteOpen) {
            e.preventDefault();
          }
        }}
        className="flex w-full flex-col gap-0 overflow-hidden bg-surface p-0 sm:max-w-[770px]"
      >
        {loading && !deal?.id ? (
          <>
            <SheetHeader className="shrink-0 space-y-1 border-b border-border bg-surface2/35 px-4 pt-5 pb-4 sm:px-6 sm:pt-6 sm:pb-5 text-left">
              <SheetTitle className="truncate text-[18px] font-extrabold leading-snug tracking-tight text-ink">
                {loadingTitle || tr("sales_drawer_loading_title", "Memuat Detail Deal...")}
              </SheetTitle>
              <SheetDescription className="text-[13px] text-sub">
                {tr("sales_drawer_loading_desc", "Menyiapkan informasi pipeline, dokumen & progres...")}
              </SheetDescription>
            </SheetHeader>
            <div className="flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-6 animate-pulse">
              <div className="h-10 w-full rounded-xl bg-surface2" />
              <div className="h-32 w-full rounded-2xl bg-surface2" />
              <div className="h-44 w-full rounded-2xl bg-surface2" />
            </div>
          </>
        ) : (
        <>
        {/* Balanced Header */}
        <SheetHeader className="shrink-0 space-y-0 border-b border-border bg-surface2/35 px-4 pt-5 pb-4 sm:px-6 sm:pt-6 sm:pb-5 text-left">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2 pr-8">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${stageMeta.badgeClass}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${stageMeta.dotClass}`} />
                  {String(stageMeta.label || "").replace(/\s*\([^)]*\)/g, "").trim()}
                </span>
                {deal?.is_aging_breached && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/55 dark:text-rose-300">
                    <AlertTriangle className="h-3 w-3 shrink-0" />
                    {tr("sales_stalled_short", "Tertahan")} {deal.days_in_stage}
                    {tr("sales_unit_day_short", "h")} · {tr("sales_sla_limit", "Batas")}{" "}
                    {deal.stage_max_days}
                    {tr("sales_unit_day_short", "h")}
                  </span>
                )}
                {form.in_nurture && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-700 dark:border-amber-800/70 dark:bg-amber-950/55 dark:text-amber-300">
                    {tr("sales_badge_nurture_cycle", "Siklus Nurture")}
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <SheetTitle className="truncate text-[18px] font-extrabold leading-snug tracking-tight text-ink">
                  {isCreate
                    ? tr("sales_drawer_title_create", "Tambah Deal Klien Baru")
                    : form.company_name || tr("sales_drawer_title_detail", "Detail Deal Klien")}
                </SheetTitle>
                {isCreate ? (
                  <SheetDescription className="sr-only">
                    {tr("sales_drawer_title_create", "Tambah Deal Klien Baru")}
                  </SheetDescription>
                ) : (
                  <SheetDescription className="truncate text-[13px] leading-relaxed text-sub">
                    {`${form.product_interest || tr("sales_default_product", "Solusi B2B")} · ${tr(
                      "sales_drawer_value_prefix",
                      "Nilai"
                    )} ${formatIdrCurrency(form.deal_value || 0)}`}
                  </SheetDescription>
                )}
              </div>
            </div>

            {/* Direct Action Strip (Only shown for existing deals so Create Drawer stays clean & compact) */}
            {!isCreate && (
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border/70 pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  {followUpTarget.mode === "internal_legal" ? (
                    <button
                      type="button"
                      disabled={openingLegalDm}
                      onClick={handleFollowUpLegalDirect}
                      title={tr(
                        "sales_drawer_tooltip_followup_internal",
                        "Status {doc} masih Di Internal — langsung follow-up ke {pic}"
                      )
                        .replace("{doc}", followUpTarget.docLabel)
                        .replace(
                          "{pic}",
                          followUpTarget.assignedPic?.name || tr("sales_team_legal", "Tim Legal")
                        )}
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-800/70 dark:bg-indigo-950/55 dark:text-indigo-300 dark:hover:bg-indigo-900/60 disabled:opacity-60 cursor-pointer"
                    >
                      <Scale className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {openingLegalDm
                          ? tr("sales_drawer_opening_chat", "Membuka Chat...")
                          : followUpTarget.assignedPic?.name
                            ? `${tr("sales_btn_followup_legal", "Follow-Up Legal")} (${followUpTarget.assignedPic.name.split(" ")[0]})`
                            : `${tr("sales_btn_followup_legal_team", "Follow-Up Tim Legal")} (${followUpTarget.docLabel})`}
                      </span>
                    </button>
                  ) : (
                    <>
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
                      >
                        <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                        {tr("sales_drawer_btn_wa_pic", "WhatsApp PIC")}
                      </a>
                      <a
                        href={mailUrl}
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-sky-200 bg-sky-50 px-3 text-xs font-bold text-sky-700 transition hover:bg-sky-100 dark:border-sky-800/70 dark:bg-sky-950/55 dark:text-sky-300 dark:hover:bg-sky-900/60"
                      >
                        <Send className="h-3.5 w-3.5 shrink-0" />
                        {tr("sales_drawer_btn_email", "Email")}
                      </a>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={creatingTaskKind === "followup"}
                    onClick={() => handleCreateOneClickTask("followup")}
                    className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-bold text-ink transition hover:bg-surface2 disabled:opacity-50 cursor-pointer"
                  >
                    <ListTodo className="h-3.5 w-3.5 shrink-0 text-brand" />
                    {creatingTaskKind === "followup"
                      ? tr("sales_drawer_creating", "Membuat...")
                      : tr("sales_drawer_btn_update_task", "Update Card Tugas")}
                  </button>
                  {linkedTaskList.length > 0 && (
                    <Link
                      to={`/tasks?task=${linkedTaskList[0].id}`}
                      onClick={() => onClose?.()}
                      className="inline-flex h-8 items-center gap-1 rounded-xl border border-brand/25 bg-brand/10 px-3 text-xs font-bold text-brand transition hover:bg-brand/15"
                      title={tr("sales_drawer_open_linked_task", "Buka langsung Card Tugas di Task Management")}
                    >
                      {linkedTaskList[0].key}
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                    </Link>
                  )}
                </div>
              </div>
            )}
          </div>
        </SheetHeader>

        {/* Symmetrical Single-Line Segmented Sub-Tabs (no outline border) */}
        <div className="shrink-0 border-b border-border bg-surface px-3 py-2.5 sm:px-6 sm:py-3">
          <div className="flex items-center justify-start sm:justify-between gap-1 overflow-x-auto no-scrollbar rounded-xl bg-surface2/70 p-1">
            {[
              { id: "utama", label: tr("sales_drawer_tab_info", "Info & Follow-Up"), icon: Briefcase },
              { id: "legal", label: tr("sales_drawer_tab_legal", "Legal NDA/PKS"), icon: Scale },
              { id: "invoice", label: tr("sales_drawer_tab_invoice", "Invoice"), icon: RupiahReceiptIcon },
              { id: "siklus", label: tr("sales_drawer_tab_cycle", "Siklus & Log"), icon: RefreshCw },
            ].map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex h-8 shrink-0 sm:flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                    active
                      ? "bg-surface text-brand shadow-2xs"
                      : "text-sub hover:text-ink"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Flex-Column Form with Independent Scroll Body & Flush Bottom Footer */}
        <form onSubmit={handleSave} noValidate className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 sm:space-y-5 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {activeTab === "utama" && (
            <div className="space-y-4">
              {/* Section 1: Data Klien & Nilai Deal */}
              <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-3.5">
                <div className="flex items-center gap-2 text-xs font-extrabold tracking-wider text-sub uppercase">
                  <Building2 className="h-3.5 w-3.5 text-brand" />
                  {tr("sales_drawer_sec_client", "1. Informasi Perusahaan & PIC Klien")}
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  {Array.isArray(accessiblePipelines) && accessiblePipelines.length >= 2 && (
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-sub">
                        {tr("sales_drawer_lbl_pipeline_menu", "Sub-Menu Sales Pipeline")}
                      </label>
                      <AppSelect
                        value={form.pipeline_id || pipelineId || "default"}
                        onValueChange={(v) => setField("pipeline_id", v)}
                        disabled={!isCreate && !canManageSettings}
                        className={selCls}
                        data-testid="sales-drawer-pipeline-select"
                        options={accessiblePipelines.map((p) => ({
                          value: p.id,
                          label: p.company_label ? `${p.name} (${p.company_label})` : p.name,
                        }))}
                      />
                    </div>
                  )}

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_company", "Nama Perusahaan Klien")}{" "}
                      <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={form.company_name}
                      onChange={(e) => setField("company_name", e.target.value)}
                      placeholder={tr("sales_drawer_ph_company", "Contoh: PT Bank Nusantara Digital Tbk")}
                      className={inpCls}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_product", "Produk / Solusi yang Diminati")}{" "}
                      <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={form.product_interest}
                      onChange={(e) => setField("product_interest", e.target.value)}
                      placeholder={tr(
                        "sales_drawer_ph_product",
                        "Contoh: Enterprise e-KYC & Biometric Verification API"
                      )}
                      className={inpCls}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_client_pic", "Nama & Jabatan PIC Klien")}{" "}
                      <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={form.client_pic_name}
                      onChange={(e) => setField("client_pic_name", e.target.value)}
                      placeholder={tr("sales_drawer_ph_client_pic", "Contoh: Bpk. Hendra (VP IT)")}
                      className={inpCls}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_pic_sales", "PIC Sales")}{" "}
                      <span className="text-rose-500">*</span>
                    </label>
                    <AppSelect
                      value={form.sales_owner_id}
                      onValueChange={(v) => setField("sales_owner_id", v)}
                      placeholder={tr("sales_drawer_ph_pic_sales", "Pilih PIC Sales")}
                      className={selCls}
                      groups={salesSelectGroups}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_client_wa", "No. WhatsApp PIC Klien")}
                    </label>
                    <input
                      type="text"
                      value={form.client_pic_phone}
                      onChange={(e) => setField("client_pic_phone", e.target.value)}
                      placeholder={tr("sales_drawer_ph_client_wa", "62812xxxxxxx")}
                      className={inpCls}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_client_email", "Email PIC Klien")}
                    </label>
                    <input
                      type="email"
                      value={form.client_pic_email}
                      onChange={(e) => setField("client_pic_email", e.target.value)}
                      placeholder={tr("sales_drawer_ph_client_email", "nama@perusahaan.co.id")}
                      className={inpCls}
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_deal_value", "Nilai Deal")}{" "}
                      <span className="text-rose-500">*</span>
                    </label>
                    <IdrCurrencyInput
                      value={form.deal_value}
                      onValueChange={(val) => setField("deal_value", val)}
                      placeholder="10.000.000"
                      className={`${inpCls} font-bold tabular-nums`}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_stage_entered", "Tanggal Masuk Proses Ini")}
                    </label>
                    <DatePicker
                      value={form.stage_entered_at}
                      onChange={(v) => setField("stage_entered_at", v)}
                      className={dateCls}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_client_msg", "Pesan / Kebutuhan Klien")}
                    </label>
                    <textarea
                      rows={3}
                      value={form.client_message}
                      onChange={(e) => setField("client_message", e.target.value)}
                      placeholder={tr(
                        "sales_drawer_ph_client_msg",
                        "Catat pesan awal dari klien atau detail kebutuhan, ruang lingkup, dan permintaan khusus mereka..."
                      )}
                      className={`${areaCls} min-h-[88px] resize-y leading-relaxed`}
                    />
                  </div>

                  {!isCreate && deal?.id && (
                    <EmailThreadLinkerCard
                      dealId={deal.id}
                      linkedThread={activeEmailThread}
                      defaultQuery={form.client_pic_email || form.company_name || ""}
                      onUpdated={(updatedDeal, nextThread) => {
                        setLocalEmailThread(nextThread || null);
                        invalidateApiGetCache("/sales");
                        clearCachedSalesOverview(me?.user_id);
                        if (updatedDeal) onSaved?.(updatedDeal);
                      }}
                    />
                  )}
                </div>
              </div>

              {/* Section 2: Proses Pipeline */}
              <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-extrabold tracking-wider text-sub uppercase">
                  <CheckCircle2 className="h-3.5 w-3.5 text-brand" />
                  {tr("sales_drawer_sec_stage", "2. Proses Pipeline Deal")}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_current_stage", "Proses Saat Ini")}
                    </label>
                    <AppSelect
                      value={form.stage}
                      onValueChange={(v) => setField("stage", v)}
                      className={selCls}
                      options={localizedStages.map((s) => ({
                        value: s.key,
                        label: `${s.order}. ${s.label}`,
                      }))}
                    />
                  </div>

                  <div className="flex flex-col justify-center rounded-xl border border-border bg-surface px-3 py-2">
                    <span className="text-[11px] font-bold text-sub">
                      {tr("sales_drawer_lbl_exit_criteria", "Syarat Lanjut:")}
                    </span>
                    <span className="text-xs font-medium text-ink">{stageMeta.exitCriteria}</span>
                  </div>
                </div>

                {form.stage === "initial_meeting" && (
                  <div className="rounded-xl border border-brand/25 bg-surface p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-brand/10 text-brand">
                          <CalendarPlus className="h-3.5 w-3.5" />
                        </span>
                        <div>
                          <p className="text-xs font-extrabold text-ink">
                            {tr("sales_drawer_qm_title", "Quick Set Jadwal Meeting Awal")}
                          </p>
                          <p className="text-[11px] text-sub">
                            {tr("sales_drawer_qm_subtitle", "Langsung tercatat otomatis ke halaman Jadwal tim")}
                          </p>
                        </div>
                      </div>

                      {createdQuickMeeting && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300">
                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                          {tr("sales_drawer_qm_scheduled", "Sudah Terjadwal")}
                        </span>
                      )}
                    </div>

                    {createdQuickMeeting ? (
                      <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 dark:border-emerald-800/60 dark:bg-emerald-950/25 p-3 space-y-2">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-xs font-bold text-ink truncate">
                              {createdQuickMeeting.title}
                            </p>
                            <p className="text-[11px] font-medium text-sub">
                              {formatShortDateId(createdQuickMeeting.date)} ·{" "}
                              {createdQuickMeeting.start_time}–{createdQuickMeeting.end_time} WIB ·{" "}
                              {createdQuickMeeting.location || "Google Meet"} ·{" "}
                              {Array.isArray(createdQuickMeeting.attendee_ids)
                                ? createdQuickMeeting.attendee_ids.length
                                : 1}{" "}
                              {tr("sales_drawer_qm_team_participants", "peserta tim")}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <Link
                              to="/schedule"
                              onClick={() => onClose?.()}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-emerald-200 bg-surface px-2.5 text-[11px] font-bold text-emerald-700 transition hover:bg-emerald-50 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
                            >
                              <span>{tr("sales_drawer_qm_open_schedule", "Buka Jadwal")}</span>
                              <ExternalLink className="h-3 w-3" />
                            </Link>
                            <button
                              type="button"
                              onClick={() => {
                                setCreatedQuickMeeting(null);
                                setAutoScheduleOnSave(false);
                              }}
                              className="inline-flex h-7 items-center rounded-lg border border-border bg-surface px-2.5 text-[11px] font-bold text-sub transition hover:bg-surface2 hover:text-ink cursor-pointer"
                            >
                              {tr("sales_drawer_qm_create_again", "+ Buat Lagi")}
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-sub">
                            {tr("sales_drawer_qm_lbl_title", "Judul Meeting")}{" "}
                            <span className="text-rose-500">*</span>
                          </label>
                          <input
                            type="text"
                            value={quickMeeting.title}
                            onChange={(e) => {
                              setQuickMeetingTouchedTitle(true);
                              setQuickMeeting((prev) => ({ ...prev, title: e.target.value }));
                            }}
                            placeholder={`${tr("sales_drawer_qm_ph_prefix", "Contoh: Meeting Awal")} — ${form.company_name || tr("sales_drawer_qm_ph_client", "Nama Klien")}`}
                            className={inpCls}
                          />
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                          <div className="sm:col-span-4">
                            <label className="mb-1 block text-[11px] font-semibold text-sub">
                              {tr("sales_drawer_qm_lbl_date", "Tanggal")}
                            </label>
                            <DatePicker
                              clearable={false}
                              value={quickMeeting.date}
                              onChange={(v) => setQuickMeeting((prev) => ({ ...prev, date: v }))}
                              className={dateCls}
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="mb-1 block text-[11px] font-semibold text-sub">
                              {tr("sales_drawer_qm_lbl_start", "Mulai")}
                            </label>
                            <TimePicker
                              value={quickMeeting.start_time}
                              onChange={(v) =>
                                setQuickMeeting((prev) => ({ ...prev, start_time: v }))
                              }
                              className={dateCls}
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="mb-1 block text-[11px] font-semibold text-sub">
                              {tr("sales_drawer_qm_lbl_end", "Selesai")}
                            </label>
                            <TimePicker
                              value={quickMeeting.end_time}
                              onChange={(v) =>
                                setQuickMeeting((prev) => ({ ...prev, end_time: v }))
                              }
                              className={dateCls}
                            />
                          </div>
                          <div className="sm:col-span-4">
                            <label className="mb-1 block text-[11px] font-semibold text-sub">
                              {tr("sales_drawer_qm_lbl_platform", "Platform")}
                            </label>
                            <div className="grid h-9 grid-cols-2 gap-1 rounded-xl border border-border bg-surface2/50 p-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setQuickMeeting((prev) => ({
                                    ...prev,
                                    location_type: "online",
                                    location: "Google Meet",
                                  }))
                                }
                                className={`inline-flex items-center justify-center gap-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                                  quickMeeting.location_type === "online"
                                    ? "bg-surface text-brand shadow-2xs"
                                    : "text-sub hover:text-ink"
                                }`}
                              >
                                <Video className="h-3 w-3 shrink-0" />
                                {tr("sales_drawer_qm_meet", "Meet")}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setQuickMeeting((prev) => ({
                                    ...prev,
                                    location_type: "offline",
                                    location: "Ruang Rapat Utama",
                                  }))
                                }
                                className={`inline-flex items-center justify-center gap-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                                  quickMeeting.location_type === "offline"
                                    ? "bg-surface text-brand shadow-2xs"
                                    : "text-sub hover:text-ink"
                                }`}
                              >
                                <MapPin className="h-3 w-3 shrink-0" />
                                {tr("sales_drawer_qm_offline", "Offline")}
                              </button>
                            </div>
                          </div>
                        </div>

                        {quickMeeting.location_type === "offline" && (
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-sub">
                              {tr("sales_drawer_qm_lbl_location", "Lokasi Pertemuan")}
                            </label>
                            <input
                              type="text"
                              value={quickMeeting.location}
                              onChange={(e) =>
                                setQuickMeeting((prev) => ({ ...prev, location: e.target.value }))
                              }
                              placeholder={tr("sales_drawer_qm_ph_location", "Contoh: Kantor Klien / Ruang Rapat Lt. 3")}
                              className={inpCls}
                            />
                          </div>
                        )}

                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="text-[11px] font-semibold text-sub">
                              {tr("sales_drawer_qm_lbl_participants", "Peserta Tim")} ({quickMeeting.attendee_ids.length}{" "}
                              {tr("sales_drawer_qm_selected_suffix", "dipilih")})
                            </label>
                            <SearchBar
                              value={quickMeetingSearch}
                              onChange={setQuickMeetingSearch}
                              placeholder={tr("sales_drawer_qm_ph_search_participant", "Cari peserta...")}
                              className="sm:w-56"
                            />
                          </div>

                          <div className="max-h-32 space-y-1 overflow-y-auto rounded-xl border border-border bg-surface2/35 p-1.5">
                            {meetingParticipantCandidates
                              .filter((u) => {
                                const q = quickMeetingSearch.trim().toLowerCase();
                                if (!q) return true;
                                return (
                                  String(u.name || "").toLowerCase().includes(q) ||
                                  String(u.department || "").toLowerCase().includes(q) ||
                                  String(u.job_title || "").toLowerCase().includes(q)
                                );
                              })
                              .map((u) => {
                                const selected = quickMeeting.attendee_ids.includes(u.user_id);
                                return (
                                  <button
                                    key={u.user_id}
                                    type="button"
                                    onClick={() =>
                                      setQuickMeeting((prev) => ({
                                        ...prev,
                                        attendee_ids: selected
                                          ? prev.attendee_ids.filter((id) => id !== u.user_id)
                                          : [...prev.attendee_ids, u.user_id],
                                      }))
                                    }
                                    className={`flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-xs transition cursor-pointer ${
                                      selected
                                        ? "bg-brand/10 text-ink font-semibold"
                                        : "hover:bg-surface text-ink"
                                    }`}
                                  >
                                    <span
                                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                                        selected
                                          ? "border-brand bg-brand text-white"
                                          : "border-border bg-surface"
                                      }`}
                                    >
                                      {selected && <Check className="h-2.5 w-2.5" />}
                                    </span>
                                    <Avatar user={u} size={20} showStatus={false} />
                                    <span className="min-w-0 flex-1 truncate">{u.name}</span>
                                    {(u.department || u.job_title) && (
                                      <span className="max-w-[140px] shrink-0 truncate text-[10px] text-sub">
                                        {u.department || u.job_title}
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                          </div>

                          {String(form.client_pic_email || "").trim() && (
                            <label className="flex items-center gap-2 pt-0.5 text-[11px] font-medium text-sub cursor-pointer">
                              <input
                                type="checkbox"
                                checked={quickMeeting.include_client_email}
                                onChange={(e) =>
                                  setQuickMeeting((prev) => ({
                                    ...prev,
                                    include_client_email: e.target.checked,
                                  }))
                                }
                                className="h-3.5 w-3.5 rounded accent-brand"
                              />
                              <span>
                                {tr("sales_drawer_qm_include_client", "Sertakan PIC klien")} (
                                {form.client_pic_email.trim()})
                              </span>
                            </label>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
                          <label className="flex items-center gap-1.5 text-[11px] font-medium text-sub cursor-pointer">
                            <input
                              type="checkbox"
                              checked={autoScheduleOnSave}
                              onChange={(e) => setAutoScheduleOnSave(e.target.checked)}
                              className="h-3.5 w-3.5 rounded accent-brand"
                            />
                            <span>
                              {tr("sales_drawer_qm_auto_on_save", "Otomatis buat jadwal saat simpan deal")}
                            </span>
                          </label>

                          <button
                            type="button"
                            disabled={creatingQuickMeeting}
                            onClick={handleQuickCreateInitialMeeting}
                            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-brand px-3.5 text-xs font-bold text-white shadow-xs transition hover:opacity-95 disabled:opacity-50 cursor-pointer"
                          >
                            <CalendarPlus className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              {creatingQuickMeeting
                                ? tr("sales_drawer_qm_scheduling", "Menjadwalkan...")
                                : tr("sales_drawer_qm_btn_create", "Buat Jadwal Meeting")}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {stageChanged && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_stage_override", "Catatan Perpindahan Proses")}
                    </label>
                    <input
                      type="text"
                      value={form.stage_override_note}
                      onChange={(e) => setField("stage_override_note", e.target.value)}
                      placeholder={tr(
                        "sales_drawer_ph_stage_override",
                        "Contoh: NDA berjalan paralel sambil review proposal awal"
                      )}
                      className={inpCls}
                    />
                  </div>
                )}

                {form.stage === "closed_lost" && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50/70 dark:border-rose-800/70 dark:bg-rose-950/35 p-3 space-y-2.5">
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-rose-800 dark:text-rose-200">
                        {tr("sales_drawer_lbl_lost_reason", "Alasan Batal / Loss Client")}{" "}
                        <span className="text-rose-600 dark:text-rose-400">*</span>
                      </label>
                      <SmartTextarea
                        rows={2}
                        required
                        value={form.lost_reason}
                        onChangeText={(val) => setField("lost_reason", val)}
                        placeholder={tr(
                          "sales_drawer_ph_lost_reason",
                          "Jelaskan alasan klien menunda atau membatalkan deal ini..."
                        )}
                        className={`${areaCls} border-rose-200 bg-surface dark:border-rose-800/70`}
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:items-center">
                      <span className="text-xs font-semibold text-rose-800 dark:text-rose-200">
                        {tr("sales_drawer_lbl_auto_recheck", "Jadwal Otomatis Cek Ulang:")}
                      </span>
                      <DatePicker
                        value={form.recheck_date}
                        onChange={(v) => setField("recheck_date", v)}
                        className={dateCls}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Section 3: Rencana Follow-Up (Next Action) & Jadwal Reminder */}
              <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold tracking-wider text-sub uppercase">
                    <Calendar className="h-3.5 w-3.5 text-brand" />
                    {tr("sales_drawer_sec_followup", "3. Rencana Follow-Up & Pengingat")}
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {localizedFollowupPresets.map((preset) => {
                      const targetIso = addDaysIsoDate(preset.addDays);
                      const isSelected = form.next_action_date === targetIso;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setField("next_action_date", targetIso)}
                          className={`rounded-lg px-2 py-0.5 text-[11px] font-bold transition ${
                            isSelected
                              ? "bg-brand text-white"
                              : "border border-border bg-surface text-sub hover:text-ink"
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-sub">
                    {tr("sales_drawer_lbl_next_action", "Apa Langkah Follow-Up Berikutnya?")}{" "}
                    <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={form.next_action}
                    onChange={(e) => setField("next_action", e.target.value)}
                    placeholder={tr(
                      "sales_drawer_ph_next_action",
                      "Contoh: Follow up hasil review draf NDA ke Legal klien & konfirmasi jadwal POC"
                    )}
                    className={inpCls}
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_followup_date", "Tanggal Follow-Up")}
                    </label>
                    <DatePicker
                      value={form.next_action_date}
                      onChange={(v) => setField("next_action_date", v)}
                      className={dateCls}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_remind_before", "Waktu Pengingat")}
                    </label>
                    <AppSelect
                      value={String(form.remind_before_days)}
                      onValueChange={(v) => setField("remind_before_days", Number(v))}
                      className={selCls}
                      options={localizedRemindBeforeOpts.map((opt) => ({
                        value: String(opt.value),
                        label: opt.label,
                      }))}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_repeat_remind", "Pengingat Berulang")}
                    </label>
                    <AppSelect
                      value={String(form.repeat_every_days)}
                      onValueChange={(v) => setField("repeat_every_days", Number(v))}
                      className={selCls}
                      options={localizedRepeatReminderOpts.map((opt) => ({
                        value: String(opt.value),
                        label: opt.label,
                      }))}
                    />
                  </div>
                </div>
              </div>

              {/* Section 4: Status Hambatan */}
              <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-3.5">
                <div className="flex items-center gap-2 text-xs font-extrabold tracking-wider text-sub uppercase">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                  {tr("sales_drawer_sec_bottleneck", "4. Status Hambatan")}
                </div>

                <div className="space-y-3">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-sub">
                        {tr("sales_drawer_lbl_bn_cat", "Kategori Hambatan")}
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowCustomBnInput((v) => !v)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold text-brand transition hover:bg-brand/10 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        <span>
                          {showCustomBnInput
                            ? tr("common_close", "Tutup")
                            : tr("sales_drawer_btn_add_custom_bn", "Tambah Hambatan Custom")}
                        </span>
                      </button>
                    </div>

                    {showCustomBnInput && (
                      <div className="mb-2.5 space-y-2 rounded-xl border border-brand/25 bg-surface p-2.5">
                        <div className="flex items-center gap-2">
                          <input
                            ref={customBnInputRef}
                            type="text"
                            value={customBnDraft}
                            onChange={(e) => setCustomBnDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleAddCustomBottleneckOption();
                              } else if (e.key === "Escape") {
                                e.preventDefault();
                                e.stopPropagation();
                                setShowCustomBnInput(false);
                                setCustomBnDraft("");
                              }
                            }}
                            placeholder={tr("sales_drawer_ph_custom_bn", "Ketik kategori hambatan baru...")}
                            className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-surface2/50 px-2.5 text-xs font-medium text-ink outline-none focus:border-brand"
                          />
                          <button
                            type="button"
                            disabled={!customBnDraft.trim() || savingCustomBn}
                            onClick={handleAddCustomBottleneckOption}
                            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-brand px-3 text-xs font-bold text-white transition hover:opacity-95 disabled:opacity-45 cursor-pointer"
                          >
                            {savingCustomBn ? "..." : tr("common_save", "Simpan")}
                          </button>
                        </div>
                        {savedCustomBottlenecks.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border/60">
                            <span className="text-[10.5px] font-semibold text-sub">
                              {tr("sales_drawer_custom_bn_saved_label", "Hambatan custom tersimpan:")}
                            </span>
                            {savedCustomBottlenecks.map((item) => (
                              <span
                                key={item.key}
                                className="inline-flex items-center gap-1 rounded-md border border-border bg-surface2/70 px-2 py-0.5 text-[11px] font-semibold text-ink"
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setField("bottleneck_type", item.key);
                                    setShowCustomBnInput(false);
                                  }}
                                  className="hover:text-brand transition cursor-pointer"
                                >
                                  {item.label}
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingCustomBnKey === item.key}
                                  onClick={() => handleDeleteCustomBottleneckOption(item.key)}
                                  title={tr("common_delete", "Hapus")}
                                  aria-label={tr("common_delete", "Hapus")}
                                  className="text-sub hover:text-rose-600 transition cursor-pointer disabled:opacity-40"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <AppSelect
                          value={form.bottleneck_type}
                          onValueChange={(v) => {
                            if (v === "__add_custom_bottleneck__") {
                              setShowCustomBnInput(true);
                              return;
                            }
                            setField("bottleneck_type", v);
                          }}
                          className={selCls}
                          options={[
                            ...mergedBottleneckOptions.map((b) => ({
                              value: b.key,
                              label: b.label,
                            })),
                            {
                              value: "__add_custom_bottleneck__",
                              label: tr("sales_drawer_opt_add_custom_bn", "+ Tambah Hambatan Custom..."),
                              dividerTop: true,
                              className: "font-bold text-brand focus:text-brand data-[highlighted]:text-brand",
                            },
                          ]}
                        />
                      </div>
                      <button
                        type="button"
                        disabled={savingBottleneck}
                        onClick={handleAddBottleneckRecord}
                        title={tr("sales_drawer_tooltip_add_bn_checklist", "Tambah ke checklist hambatan tahap ini")}
                        aria-label={tr("sales_drawer_tooltip_add_bn_checklist", "Tambah ke checklist hambatan tahap ini")}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-300 bg-amber-50 text-amber-800 transition hover:bg-amber-100 disabled:opacity-50 cursor-pointer dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-900/50"
                      >
                        <Plus className={`h-4 w-4 ${savingBottleneck ? "animate-pulse" : ""}`} />
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_bn_detail", "Detail Hambatan")}
                    </label>
                    <SmartTextarea
                      rows={2}
                      value={form.bottleneck_note}
                      onChangeText={(val) => setField("bottleneck_note", val)}
                      placeholder={tr(
                        "sales_drawer_ph_bn_detail",
                        "Contoh: Menunggu revisi klausul penalti SLA dari Legal klien"
                      )}
                      className={`${areaCls} min-h-[72px] resize-y`}
                    />
                  </div>
                </div>

                {Array.isArray(form.bottleneck_history) && form.bottleneck_history.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-border bg-surface p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold tracking-wider text-sub uppercase">
                        {tr("sales_drawer_bn_history_title", "Checklist Riwayat Hambatan Tiap Tahap")}
                      </span>
                      <span className="text-[11px] font-semibold text-sub tabular-nums">
                        {form.bottleneck_history.filter((x) => !x.solved).length}{" "}
                        {tr("sales_drawer_bn_active", "aktif")} ·{" "}
                        {form.bottleneck_history.filter((x) => x.solved).length}{" "}
                        {tr("sales_drawer_bn_solved", "solved")}
                      </span>
                    </div>
                    <div className="max-h-52 space-y-1.5 overflow-y-auto pr-0.5">
                      {form.bottleneck_history.map((item) => {
                        const isSolved = Boolean(item.solved);
                        const stMeta = localizedStageMap[item.stage];
                        const stLabel = stMeta?.label || item.stage_label || item.stage;
                        const bnLabel =
                          mergedBottleneckMap[item.bottleneck_type]?.label ||
                          item.bottleneck_label ||
                          item.bottleneck_type;
                        return (
                          <label
                            key={item.id}
                            className={`flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2 text-xs transition ${
                              isSolved
                                ? "border-emerald-200/70 bg-emerald-50/40 dark:border-emerald-900/40 dark:bg-emerald-950/20"
                                : "border-amber-200/80 bg-amber-50/35 hover:border-amber-300 dark:border-amber-900/40 dark:bg-amber-950/15"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isSolved}
                              disabled={togglingBnId === item.id}
                              onChange={() => handleToggleBottleneckSolved(item)}
                              className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-border accent-emerald-600"
                            />
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                    stMeta?.badgeClass || "border-border bg-surface2 text-sub"
                                  }`}
                                >
                                  {stLabel}
                                </span>
                                <span
                                  className={`font-bold ${
                                    isSolved
                                      ? "text-sub line-through decoration-slate-400"
                                      : "text-ink"
                                  }`}
                                >
                                  {bnLabel}
                                </span>
                                {isSolved && (
                                  <span className="inline-flex items-center rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
                                    {tr("sales_drawer_bn_badge_solved", "Solved")}
                                  </span>
                                )}
                              </div>
                              {item.note && (
                                <p
                                  className={`text-[11px] leading-snug break-words ${
                                    isSolved
                                      ? "text-sub line-through decoration-slate-400 opacity-80"
                                      : "text-ink/85"
                                  }`}
                                >
                                  {item.note}
                                </p>
                              )}
                              <div className="flex flex-wrap items-center gap-2 text-[10px] text-sub">
                                <span>
                                  {tr("sales_drawer_bn_recorded", "Dicatat")}{" "}
                                  {formatShortDateId(item.created_at)}
                                </span>
                                {isSolved && item.solved_at && (
                                  <span>
                                    · {tr("common_done", "Selesai")}{" "}
                                    {formatShortDateId(item.solved_at)}
                                  </span>
                                )}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === "legal" && (
            <div className="space-y-4">
              <UnifiedDocumentCard
                target="nda"
                team="legal"
                docLabel="NDA"
                teamLabel={tr("sales_team_legal", "Tim Legal")}
                deadline={
                  localDeadlines.nda?.deadline ||
                  deal?.nda_deadline ||
                  syncedTaskPreviews.nda.liveTask?.deadline ||
                  ""
                }
                deadlineNegotiation={
                  localDeadlines.nda?.negotiation || deal?.nda_deadline_negotiation || null
                }
                canProposeDeadlineNego={
                  isWorkspaceAdmin ||
                  mySalesBucket === "legal" ||
                  Boolean(
                    me?.user_id &&
                      syncedTaskPreviews.nda.acceptedPics.some((p) => p?.user_id === me.user_id)
                  )
                }
                canResolveDeadlineNego={canResolveDeadlineNego}
                negotiatingDeadline={negotiatingDeadlineTarget === "nda"}
                onNegotiateDeadline={(payload) => handleNegotiateDeadline("nda", payload)}
                form={form}
                setField={setField}
                approval={docApprovalViews.nda}
                preview={syncedTaskPreviews.nda}
                linkedThread={activeEmailThread}
                canUpload={canUploadLegalDoc}
                uploading={uploadingTarget === "nda"}
                onUploadVersion={(payload) => handleUploadDocVersion("nda", payload)}
                onRemoveDocFile={(att) => handleRemoveDocFile("nda", att)}
                removingDocFileKey={removingDocFileKey}
                onSendDocument={(channel) => handleSendDocumentToClient("nda", channel)}
                onOpenGmailModal={(resolvedUrl) => openGmailModal("nda", resolvedUrl)}
                onShare={() => toggleSharePicker("nda")}
                sharePickerOpen={sharePickerTarget === "nda"}
                shareGroups={shareGroups || []}
                shareLoading={shareLoading}
                meetingParticipantCandidates={meetingParticipantCandidates}
                me={me}
                onShareApproval={(payload) => handleShareApprovalToTarget("nda", payload)}
                onCreateTask={(deadline) => handleCreateOneClickTask("legal_nda", { deadline })}
                creatingTask={creatingTaskKind === "legal_nda"}
                onWithdrawPic={(taskId) => handleWithdrawPic("nda", taskId, "NDA", tr("sales_team_legal", "Tim Legal"))}
                withdrawingPic={withdrawingPicTarget === "nda"}
                feedbackLog={localFeedbackLogs.nda ?? (Array.isArray(deal?.nda_feedback_log) ? deal.nda_feedback_log : [])}
                legacyNote={deal?.nda_note || form.nda_note}
                onSendFeedback={(text, mode) => handleSendReviewFeedback("nda", text, mode)}
                onApproveReview={(text, mode) => mode === "revision" ? handleSendReviewFeedback("nda", text, "revision") : handleApproveReview("nda", text)}
                sendingFeedback={sendingFeedbackTarget === "nda"}
                approving={approvingTarget === "nda"}
                onCloseDrawer={onClose}
                isCreate={isCreate}
                localizedStatuses={localizedLegalStatuses}
                localizedPositions={localizedLegalPositions}
                deal={deal}
              />

              <UnifiedDocumentCard
                target="pks"
                team="legal"
                docLabel="PKS"
                teamLabel={tr("sales_team_legal", "Tim Legal")}
                deadline={
                  localDeadlines.pks?.deadline ||
                  deal?.pks_deadline ||
                  syncedTaskPreviews.pks.liveTask?.deadline ||
                  ""
                }
                deadlineNegotiation={
                  localDeadlines.pks?.negotiation || deal?.pks_deadline_negotiation || null
                }
                canProposeDeadlineNego={
                  isWorkspaceAdmin ||
                  mySalesBucket === "legal" ||
                  Boolean(
                    me?.user_id &&
                      syncedTaskPreviews.pks.acceptedPics.some((p) => p?.user_id === me.user_id)
                  )
                }
                canResolveDeadlineNego={canResolveDeadlineNego}
                negotiatingDeadline={negotiatingDeadlineTarget === "pks"}
                onNegotiateDeadline={(payload) => handleNegotiateDeadline("pks", payload)}
                form={form}
                setField={setField}
                approval={docApprovalViews.pks}
                preview={syncedTaskPreviews.pks}
                linkedThread={activeEmailThread}
                canUpload={canUploadLegalDoc}
                uploading={uploadingTarget === "pks"}
                onUploadVersion={(payload) => handleUploadDocVersion("pks", payload)}
                onRemoveDocFile={(att) => handleRemoveDocFile("pks", att)}
                removingDocFileKey={removingDocFileKey}
                onSendDocument={(channel) => handleSendDocumentToClient("pks", channel)}
                onOpenGmailModal={(resolvedUrl) => openGmailModal("pks", resolvedUrl)}
                onShare={() => toggleSharePicker("pks")}
                sharePickerOpen={sharePickerTarget === "pks"}
                shareGroups={shareGroups || []}
                shareLoading={shareLoading}
                meetingParticipantCandidates={meetingParticipantCandidates}
                me={me}
                onShareApproval={(payload) => handleShareApprovalToTarget("pks", payload)}
                onCreateTask={(deadline) => handleCreateOneClickTask("legal_pks", { deadline })}
                creatingTask={creatingTaskKind === "legal_pks"}
                onWithdrawPic={(taskId) => handleWithdrawPic("pks", taskId, "PKS", tr("sales_team_legal", "Tim Legal"))}
                withdrawingPic={withdrawingPicTarget === "pks"}
                feedbackLog={localFeedbackLogs.pks ?? (Array.isArray(deal?.pks_feedback_log) ? deal.pks_feedback_log : [])}
                legacyNote={deal?.pks_note || form.pks_note}
                onSendFeedback={(text, mode) => handleSendReviewFeedback("pks", text, mode)}
                onApproveReview={(text, mode) => mode === "revision" ? handleSendReviewFeedback("pks", text, "revision") : handleApproveReview("pks", text)}
                sendingFeedback={sendingFeedbackTarget === "pks"}
                approving={approvingTarget === "pks"}
                onCloseDrawer={onClose}
                isCreate={isCreate}
                localizedStatuses={localizedLegalStatuses}
                localizedPositions={localizedLegalPositions}
                deal={deal}
              />

              {legalCustomDocs.map((cdoc) => {
                const cPreview = syncedTaskPreviews.customById?.[cdoc.id] || {
                  previewUrl: cdoc.preview_link || "",
                  attachments: Array.isArray(cdoc.attachments) ? cdoc.attachments : [],
                  versions: Array.isArray(cdoc.versions) ? cdoc.versions : [],
                  assigned: Boolean(cdoc.assigned || cdoc.task_id),
                  acceptedPics: Array.isArray(cdoc.accepted_pics) ? cdoc.accepted_pics : [],
                  pendingCount: Number(cdoc.pending_count || 0),
                  taskId: cdoc.task_id || null,
                  taskKey: cdoc.task_key || null,
                  taskStatus: cdoc.task_status || null,
                };
                return (
                  <UnifiedDocumentCard
                    key={cdoc.id}
                    target={cdoc.id}
                    team="legal"
                    isCustom
                    customDoc={cdoc}
                    docLabel={cdoc.title || "Dokumen Legal"}
                    teamLabel={tr("sales_team_legal", "Tim Legal")}
                    deadline={cdoc.deadline || cPreview.liveTask?.deadline || ""}
                    deadlineNegotiation={cdoc.deadline_negotiation || null}
                    canProposeDeadlineNego={
                      isWorkspaceAdmin ||
                      mySalesBucket === "legal" ||
                      Boolean(
                        me?.user_id &&
                          cPreview.acceptedPics.some((p) => p?.user_id === me.user_id)
                      )
                    }
                    canResolveDeadlineNego={canResolveDeadlineNego}
                    negotiatingDeadline={negotiatingDeadlineTarget === cdoc.id}
                    onNegotiateDeadline={(payload) => handleNegotiateDeadline(cdoc.id, payload)}
                    onUpdateCustomDoc={(patch) => handleUpdateCustomDoc(cdoc.id, patch)}
                    onDeleteCustomDoc={() => handleDeleteCustomDoc(cdoc.id)}
                    deletingCustomDoc={deletingCustomDocId === cdoc.id}
                    form={form}
                    setField={setField}
                    approval={docApprovalViews[cdoc.id]}
                    preview={cPreview}
                    linkedThread={activeEmailThread}
                    canUpload={canUploadLegalDoc}
                    uploading={uploadingTarget === cdoc.id}
                    onUploadVersion={(payload) => handleUploadDocVersion(cdoc.id, payload)}
                    onRemoveDocFile={(att) => handleRemoveDocFile(cdoc.id, att)}
                    removingDocFileKey={removingDocFileKey}
                    onSendDocument={(channel) => handleSendDocumentToClient(cdoc.id, channel)}
                    onOpenGmailModal={(resolvedUrl) => openGmailModal(cdoc.id, resolvedUrl)}
                    onShare={() => toggleSharePicker(cdoc.id)}
                    sharePickerOpen={sharePickerTarget === cdoc.id}
                    shareGroups={shareGroups || []}
                    shareLoading={shareLoading}
                    meetingParticipantCandidates={meetingParticipantCandidates}
                    me={me}
                    onShareApproval={(payload) => handleShareApprovalToTarget(cdoc.id, payload)}
                    onWithdrawPic={(taskId) =>
                      handleWithdrawPic(
                        cdoc.id,
                        taskId,
                        cdoc.title || "Dokumen Legal",
                        tr("sales_team_legal", "Tim Legal")
                      )
                    }
                    withdrawingPic={withdrawingPicTarget === cdoc.id}
                    feedbackLog={
                      localFeedbackLogs[cdoc.id] ??
                      (Array.isArray(cdoc.feedback_log) ? cdoc.feedback_log : [])
                    }
                    legacyNote={cdoc.notes || ""}
                    onSendFeedback={(text, mode) => handleSendReviewFeedback(cdoc.id, text, mode)}
                    onApproveReview={(text, mode) =>
                      mode === "revision"
                        ? handleSendReviewFeedback(cdoc.id, text, "revision")
                        : handleApproveReview(cdoc.id, text)
                    }
                    sendingFeedback={sendingFeedbackTarget === cdoc.id}
                    approving={approvingTarget === cdoc.id}
                    onCloseDrawer={onClose}
                    isCreate={isCreate}
                    localizedStatuses={localizedLegalStatuses}
                    localizedPositions={localizedLegalPositions}
                    deal={deal}
                  />
                );
              })}

              <CustomDocumentRequestCard
                team="legal"
                isCreate={isCreate}
                creating={creatingCustomTeam === "legal"}
                onCreateCustomDoc={handleCreateCustomDoc}
              />
            </div>
          )}

          {activeTab === "invoice" && (
            <div className="space-y-4">
              <UnifiedDocumentCard
                target="invoice"
                team="finance"
                docLabel="Invoice"
                teamLabel={tr("sales_team_finance", "Tim Finance")}
                deadline={
                  localDeadlines.invoice?.deadline ||
                  deal?.invoice_deadline ||
                  syncedTaskPreviews.invoice.liveTask?.deadline ||
                  ""
                }
                deadlineNegotiation={
                  localDeadlines.invoice?.negotiation || deal?.invoice_deadline_negotiation || null
                }
                canProposeDeadlineNego={
                  isWorkspaceAdmin ||
                  mySalesBucket === "finance" ||
                  Boolean(
                    me?.user_id &&
                      syncedTaskPreviews.invoice.acceptedPics.some((p) => p?.user_id === me.user_id)
                  )
                }
                canResolveDeadlineNego={canResolveDeadlineNego}
                negotiatingDeadline={negotiatingDeadlineTarget === "invoice"}
                onNegotiateDeadline={(payload) => handleNegotiateDeadline("invoice", payload)}
                form={form}
                setField={setField}
                approval={docApprovalViews.invoice}
                preview={syncedTaskPreviews.invoice}
                linkedThread={activeEmailThread}
                canUpload={canUploadFinanceDoc}
                uploading={uploadingTarget === "invoice"}
                onUploadVersion={(payload) => handleUploadDocVersion("invoice", payload)}
                onRemoveDocFile={(att) => handleRemoveDocFile("invoice", att)}
                removingDocFileKey={removingDocFileKey}
                onSendDocument={(channel) => handleSendDocumentToClient("invoice", channel)}
                onOpenGmailModal={(resolvedUrl) => openGmailModal("invoice", resolvedUrl)}
                onShare={() => toggleSharePicker("invoice")}
                sharePickerOpen={sharePickerTarget === "invoice"}
                shareGroups={shareGroups || []}
                shareLoading={shareLoading}
                meetingParticipantCandidates={meetingParticipantCandidates}
                me={me}
                onShareApproval={(payload) => handleShareApprovalToTarget("invoice", payload)}
                onCreateTask={(deadline) => handleCreateOneClickTask("finance_invoice", { deadline })}
                creatingTask={creatingTaskKind === "finance_invoice"}
                onWithdrawPic={(taskId) =>
                  handleWithdrawPic("invoice", taskId, "Invoice", tr("sales_team_finance", "Tim Finance"))
                }
                withdrawingPic={withdrawingPicTarget === "invoice"}
                feedbackLog={localFeedbackLogs.invoice ?? (Array.isArray(deal?.invoice_feedback_log) ? deal.invoice_feedback_log : [])}
                legacyNote={deal?.invoice_note || form.invoice_note}
                onSendFeedback={(text, mode) => handleSendReviewFeedback("invoice", text, mode)}
                onApproveReview={(text, mode) => mode === "revision" ? handleSendReviewFeedback("invoice", text, "revision") : handleApproveReview("invoice", text)}
                sendingFeedback={sendingFeedbackTarget === "invoice"}
                approving={approvingTarget === "invoice"}
                onCloseDrawer={onClose}
                isCreate={isCreate}
                localizedStatuses={localizedInvoiceStatuses}
                deal={deal}
                extraContent={
                  <div className="border-t border-border/70 pt-3.5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-sub">
                        {tr("sales_drawer_lbl_inv_number", "Nomor Invoice")}
                      </label>
                      <input
                        type="text"
                        value={form.invoice_number}
                        onChange={(e) => setField("invoice_number", e.target.value)}
                        placeholder={tr("sales_drawer_ph_inv_number", "Contoh: INV/ASLI/2026/041")}
                        className={inpCls}
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-sub">
                        {tr("sales_drawer_lbl_inv_status", "Status Tagihan")}
                      </label>
                      <AppSelect
                        value={form.invoice_status}
                        onValueChange={(v) => setField("invoice_status", v)}
                        className={selCls}
                        options={localizedInvoiceStatuses.map((opt) => ({
                          value: opt.key,
                          label: opt.label,
                        }))}
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-sub">
                        {tr("sales_drawer_lbl_inv_amount", "Nominal Tagihan")}
                      </label>
                      <IdrCurrencyInput
                        value={form.invoice_amount}
                        onValueChange={(val) => setField("invoice_amount", val)}
                        placeholder={formatIdrDigits(form.deal_value) || "150.000.000"}
                        className={`${inpCls} font-bold tabular-nums`}
                      />
                    </div>
                    <AutoAssignedPicField
                      label={tr("sales_drawer_lbl_pic_finance", "PIC Tim Finance")}
                      teamLabel={tr("sales_team_finance", "Tim Finance")}
                      assigned={syncedTaskPreviews.invoice.assigned}
                      acceptedPics={syncedTaskPreviews.invoice.acceptedPics}
                      pendingCount={syncedTaskPreviews.invoice.pendingCount}
                      isCreate={isCreate}
                    />
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-sub">
                        {tr("sales_drawer_lbl_inv_sent_date", "Tanggal Invoice Dikirim")}
                      </label>
                      <DatePicker
                        value={form.invoice_sent_date}
                        onChange={(v) => setField("invoice_sent_date", v)}
                        className={dateCls}
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-sub">
                        {tr("sales_drawer_lbl_inv_due_date", "Tanggal Jatuh Tempo")}
                      </label>
                      <DatePicker
                        value={form.invoice_due_date}
                        onChange={(v) => setField("invoice_due_date", v)}
                        className={dateCls}
                      />
                    </div>
                    {form.invoice_status === "paid" && (
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-xs font-semibold text-sub">
                          {tr("sales_drawer_lbl_inv_paid_date", "Tanggal Lunas Dibayar")}
                        </label>
                        <DatePicker
                          value={form.invoice_paid_date}
                          onChange={(v) => setField("invoice_paid_date", v)}
                          className={dateCls}
                        />
                      </div>
                    )}
                  </div>
                }
              />

              {financeCustomDocs.map((cdoc) => {
                const cPreview = syncedTaskPreviews.customById?.[cdoc.id] || {
                  previewUrl: cdoc.preview_link || "",
                  attachments: Array.isArray(cdoc.attachments) ? cdoc.attachments : [],
                  versions: Array.isArray(cdoc.versions) ? cdoc.versions : [],
                  assigned: Boolean(cdoc.assigned || cdoc.task_id),
                  acceptedPics: Array.isArray(cdoc.accepted_pics) ? cdoc.accepted_pics : [],
                  pendingCount: Number(cdoc.pending_count || 0),
                  taskId: cdoc.task_id || null,
                  taskKey: cdoc.task_key || null,
                  taskStatus: cdoc.task_status || null,
                };
                return (
                  <UnifiedDocumentCard
                    key={cdoc.id}
                    target={cdoc.id}
                    team="finance"
                    isCustom
                    customDoc={cdoc}
                    docLabel={cdoc.title || "Dokumen Finance"}
                    teamLabel={tr("sales_team_finance", "Tim Finance")}
                    deadline={cdoc.deadline || cPreview.liveTask?.deadline || ""}
                    deadlineNegotiation={cdoc.deadline_negotiation || null}
                    canProposeDeadlineNego={
                      isWorkspaceAdmin ||
                      mySalesBucket === "finance" ||
                      Boolean(
                        me?.user_id &&
                          cPreview.acceptedPics.some((p) => p?.user_id === me.user_id)
                      )
                    }
                    canResolveDeadlineNego={canResolveDeadlineNego}
                    negotiatingDeadline={negotiatingDeadlineTarget === cdoc.id}
                    onNegotiateDeadline={(payload) => handleNegotiateDeadline(cdoc.id, payload)}
                    onUpdateCustomDoc={(patch) => handleUpdateCustomDoc(cdoc.id, patch)}
                    onDeleteCustomDoc={() => handleDeleteCustomDoc(cdoc.id)}
                    deletingCustomDoc={deletingCustomDocId === cdoc.id}
                    form={form}
                    setField={setField}
                    approval={docApprovalViews[cdoc.id]}
                    preview={cPreview}
                    linkedThread={activeEmailThread}
                    canUpload={canUploadFinanceDoc}
                    uploading={uploadingTarget === cdoc.id}
                    onUploadVersion={(payload) => handleUploadDocVersion(cdoc.id, payload)}
                    onRemoveDocFile={(att) => handleRemoveDocFile(cdoc.id, att)}
                    removingDocFileKey={removingDocFileKey}
                    onSendDocument={(channel) => handleSendDocumentToClient(cdoc.id, channel)}
                    onOpenGmailModal={(resolvedUrl) => openGmailModal(cdoc.id, resolvedUrl)}
                    onShare={() => toggleSharePicker(cdoc.id)}
                    sharePickerOpen={sharePickerTarget === cdoc.id}
                    shareGroups={shareGroups || []}
                    shareLoading={shareLoading}
                    meetingParticipantCandidates={meetingParticipantCandidates}
                    me={me}
                    onShareApproval={(payload) => handleShareApprovalToTarget(cdoc.id, payload)}
                    onWithdrawPic={(taskId) =>
                      handleWithdrawPic(
                        cdoc.id,
                        taskId,
                        cdoc.title || "Dokumen Finance",
                        tr("sales_team_finance", "Tim Finance")
                      )
                    }
                    withdrawingPic={withdrawingPicTarget === cdoc.id}
                    feedbackLog={
                      localFeedbackLogs[cdoc.id] ??
                      (Array.isArray(cdoc.feedback_log) ? cdoc.feedback_log : [])
                    }
                    legacyNote={cdoc.notes || ""}
                    onSendFeedback={(text, mode) => handleSendReviewFeedback(cdoc.id, text, mode)}
                    onApproveReview={(text, mode) =>
                      mode === "revision"
                        ? handleSendReviewFeedback(cdoc.id, text, "revision")
                        : handleApproveReview(cdoc.id, text)
                    }
                    sendingFeedback={sendingFeedbackTarget === cdoc.id}
                    approving={approvingTarget === cdoc.id}
                    onCloseDrawer={onClose}
                    isCreate={isCreate}
                    localizedStatuses={localizedInvoiceStatuses}
                    deal={deal}
                  />
                );
              })}

              <CustomDocumentRequestCard
                team="finance"
                isCreate={isCreate}
                creating={creatingCustomTeam === "finance"}
                onCreateCustomDoc={handleCreateCustomDoc}
              />
            </div>
          )}

          {activeTab === "siklus" && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-3.5">
                <h3 className="text-sm font-extrabold text-ink">
                  {tr("sales_drawer_cycle_heading", "Jadwal Check-In, Upsell & Masa Aktif Kontrak")}
                </h3>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_contract_start", "Tanggal Mulai Kontrak")}
                    </label>
                    <DatePicker
                      value={form.contract_start_date}
                      onChange={(v) => setField("contract_start_date", v)}
                      className={dateCls}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_contract_end", "Tanggal Berakhir Kontrak")}
                    </label>
                    <DatePicker
                      value={form.contract_end_date}
                      onChange={(v) => setField("contract_end_date", v)}
                      className={dateCls}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_checkin_30d", "Jadwal Sapa Rutin")}
                    </label>
                    <DatePicker
                      value={form.checkin_30d_date}
                      onChange={(v) => setField("checkin_30d_date", v)}
                      className={dateCls}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_upsell_60d", "Jadwal Penawaran Upsell")}
                    </label>
                    <DatePicker
                      value={form.upsell_60d_date}
                      onChange={(v) => setField("upsell_60d_date", v)}
                      className={dateCls}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-sub">
                    {tr("sales_drawer_lbl_upsell_note", "Catatan Potensi Upsell / Cross-Sell")}
                  </label>
                  <SmartTextarea
                    rows={2}
                    value={form.upsell_potential_note}
                    onChangeText={(val) => setField("upsell_potential_note", val)}
                    placeholder={tr(
                      "sales_drawer_ph_upsell_note",
                      "Contoh: Potensi tambah kuota verifikasi 100.000 hit/bulan & modul Digital Signature..."
                    )}
                    className={areaCls}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink">
                    <input
                      type="checkbox"
                      checked={form.in_nurture}
                      onChange={(e) => setField("in_nurture", e.target.checked)}
                      className="h-4 w-4 rounded-sm border-border text-brand"
                    />
                    {tr("sales_drawer_chk_nurture", "Masukkan ke Daftar Siklus Nurture")}
                  </label>
                  <div className="w-full sm:w-48">
                    <DatePicker
                      value={form.recheck_date}
                      onChange={(v) => setField("recheck_date", v)}
                      placeholder={tr("sales_drawer_ph_recheck_date", "Tanggal Sapa Ulang")}
                      className={dateCls}
                    />
                  </div>
                </div>
              </div>

              {/* Linked Tasks & Stage History */}
              {!isCreate && (
                <div className="rounded-2xl border border-border bg-surface2/30 p-3.5 sm:p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="flex items-center gap-1.5 text-xs font-extrabold tracking-wider text-sub uppercase">
                      <History className="h-3.5 w-3.5 text-brand" />
                      {tr("sales_drawer_linked_tasks_heading", "Card Tugas Terhubung & Riwayat Proses")}
                    </h4>
                    <button
                      type="button"
                      disabled={creatingTaskKind === "manager_escalation"}
                      onClick={openEscalateModal}
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-800/70 dark:bg-rose-950/55 dark:text-rose-300 dark:hover:bg-rose-900/60 cursor-pointer"
                    >
                      {tr("sales_drawer_btn_escalate", "+ Eskalasi ke Pimpinan")}
                    </button>
                  </div>

                  {linkedTaskList.length > 0 ? (
                    <div className="space-y-2">
                      {linkedTaskList.map((t) => {
                        const isDone = t.status === "done";
                        const statusLabelMap = {
                          todo: tr("tasks_status_todo", "To Do"),
                          in_progress: tr("tasks_status_in_progress", "In Progress"),
                          in_review: tr("tasks_status_in_review", "In Review"),
                          signing: tr("tasks_status_signing", "Signing"),
                          done: tr("common_done", "Selesai"),
                        };
                        const statusBadgeClassMap = {
                          todo: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
                          in_progress: "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
                          in_review: "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
                          signing: "bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300",
                          done: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
                        };
                        const stKey = isDone ? "done" : t.status || "todo";
                        const stLabel = t.status_label || statusLabelMap[stKey] || stKey;
                        const stBadgeClass = statusBadgeClassMap[stKey] || statusBadgeClassMap.todo;
                        return (
                          <Link
                            key={t.id}
                            to={`/tasks?task=${t.id}`}
                            onClick={() => onClose?.()}
                            className={`group flex flex-col gap-1.5 rounded-xl border px-3.5 py-2.5 transition ${
                              isDone
                                ? "border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:bg-emerald-50 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-100 dark:hover:bg-emerald-950/60"
                                : "border-border bg-surface text-ink hover:border-brand/60 hover:bg-surface2/30"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                {isDone ? (
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                ) : (
                                  <ListTodo className="h-3.5 w-3.5 shrink-0 text-brand" />
                                )}
                                <span className="shrink-0 whitespace-nowrap text-xs font-extrabold tracking-tight text-ink">
                                  {t.key}
                                </span>
                                {t.board_name && (
                                  <span className="shrink-0 whitespace-nowrap rounded-md bg-surface2 px-2 py-0.5 text-[11px] font-semibold text-sub">
                                    {t.board_name}
                                  </span>
                                )}
                                <span
                                  className={`shrink-0 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold ${stBadgeClass}`}
                                >
                                  {stLabel}
                                </span>
                              </div>
                              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-sub transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand" />
                            </div>
                            {t.title && (
                              <p className="line-clamp-2 text-xs font-medium leading-relaxed text-sub group-hover:text-ink">
                                {t.title}
                              </p>
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-sub">
                      {tr(
                        "sales_drawer_no_linked_tasks",
                        "Belum ada Card Tugas terhubung. Klik Simpan untuk membuat otomatis."
                      )}
                    </p>
                  )}

                  {Array.isArray(form.bottleneck_history) && form.bottleneck_history.length > 0 && (
                    <div className="space-y-2 border-t border-border pt-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="block text-[11px] font-extrabold tracking-wider text-sub uppercase">
                          {tr("sales_drawer_bn_cycle_title", "Catatan Hambatan Tiap Tahap (Checklist)")}
                        </span>
                        <span className="text-[11px] font-semibold text-sub tabular-nums">
                          {form.bottleneck_history.filter((x) => !x.solved).length}{" "}
                          {tr("sales_drawer_bn_active", "aktif")} ·{" "}
                          {form.bottleneck_history.filter((x) => x.solved).length}{" "}
                          {tr("sales_drawer_bn_solved", "solved")}
                        </span>
                      </div>
                      <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                        {form.bottleneck_history.map((item) => {
                          const isSolved = Boolean(item.solved);
                          const stLabel =
                            localizedStageMap[item.stage]?.label || item.stage_label || item.stage;
                          const bnLabel =
                            mergedBottleneckMap[item.bottleneck_type]?.label ||
                            item.bottleneck_label ||
                            item.bottleneck_type;
                          return (
                            <label
                              key={item.id}
                              className={`flex cursor-pointer items-start gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                                isSolved
                                  ? "border-emerald-200/70 bg-emerald-50/40 dark:border-emerald-900/40 dark:bg-emerald-950/20"
                                  : "border-border bg-surface hover:border-amber-300"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isSolved}
                                disabled={togglingBnId === item.id}
                                onChange={() => handleToggleBottleneckSolved(item)}
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer rounded border-border accent-emerald-600"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <span
                                    className={`font-semibold ${
                                      isSolved ? "text-sub line-through" : "text-ink"
                                    }`}
                                  >
                                    [{stLabel}] {bnLabel}
                                  </span>
                                  <span className="text-[10px] font-semibold text-sub tabular-nums">
                                    {formatShortDateId(item.created_at)}
                                  </span>
                                </div>
                                {item.note && (
                                  <p
                                    className={`mt-0.5 text-[11px] ${
                                      isSolved ? "text-sub line-through opacity-80" : "text-sub"
                                    }`}
                                  >
                                    {item.note}
                                  </p>
                                )}
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {Array.isArray(deal?.activity_logs) && deal.activity_logs.length > 0 && (
                    <div className="space-y-2 border-t border-border pt-3">
                      <span className="block text-[11px] font-extrabold tracking-wider text-sub uppercase">
                        {tr("sales_drawer_activity_log_title", "Riwayat Log Follow-Up & Sinkronisasi Task")}
                      </span>
                      <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                        {deal.activity_logs.slice(0, 12).map((act, idx) => (
                          <div
                            key={act.id || idx}
                            className="rounded-xl border border-border bg-surface px-3 py-2 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-medium leading-snug text-ink">
                                <MentionText text={act.text} />
                              </p>
                              <span className="shrink-0 text-[10px] font-semibold text-sub tabular-nums">
                                {formatShortDateId(act.created_at)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {Array.isArray(deal?.stage_history) && deal.stage_history.length > 0 && (
                    <div className="space-y-1.5 border-t border-border pt-2.5">
                      <span className="block text-[11px] font-extrabold tracking-wider text-sub uppercase">
                        {tr("sales_drawer_stage_history_title", "Riwayat Perpindahan Proses")}
                      </span>
                      {deal.stage_history.slice(0, 5).map((h, i) => (
                        <div key={i} className="flex items-start justify-between gap-2 text-xs">
                          <span className="font-medium text-ink">
                            {h.from_stage
                              ? `${localizedStageMap[h.from_stage]?.shortLabel || h.from_stage} → `
                              : ""}
                            <strong>
                              {localizedStageMap[h.to_stage]?.shortLabel || h.to_stage}
                            </strong>
                            {h.note || h.override_note ? ` — ${h.note || h.override_note}` : ""}
                          </span>
                          <span className="shrink-0 text-[11px] text-sub">
                            {formatShortDateId(h.changed_at)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          </div>

          {/* Flush Bottom Action Bar with zero gap below */}
          <div className="shrink-0 flex items-center justify-between gap-2 sm:gap-3 border-t border-border bg-surface px-4 py-3 sm:px-5 sm:py-3.5">
            <div>
              {!isCreate && canDelete && (
                  <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-rose-200 bg-rose-50 px-2.5 sm:px-3 text-xs font-bold text-rose-700 transition hover:bg-rose-100 dark:border-rose-800/70 dark:bg-rose-950/55 dark:text-rose-300 dark:hover:bg-rose-900/60 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {deleting
                      ? tr("sales_drawer_moving_trash", "Memindahkan...")
                      : tr("common_delete", "Hapus")}
                  </span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 sm:gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-9 items-center justify-center rounded-xl border border-border bg-surface px-3 sm:px-4 text-xs font-bold text-sub transition hover:bg-surface2 hover:text-ink cursor-pointer"
              >
                {tr("common_cancel", "Batal")}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-brand px-3.5 sm:px-4 text-xs font-bold text-white shadow-xs transition hover:bg-brand/90 disabled:opacity-50 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {saving
                    ? tr("common_saving", "Menyimpan...")
                    : isCreate
                      ? tr("sales_drawer_btn_save_create", "Simpan & Buat Card")
                      : tr("common_save", "Simpan")}
                </span>
              </button>
            </div>
          </div>
        </form>
        </>
        )}
      </SheetContent>
    </Sheet>

    <Dialog
      open={confirmDeleteOpen}
      onOpenChange={(nextOpen) => !nextOpen && !deleting && setConfirmDeleteOpen(false)}
    >
      <DialogContent className="flex max-w-md flex-col gap-0 overflow-hidden rounded-2xl border border-border bg-[var(--c-surface)] p-0 sm:p-0 shadow-2xl data-[state=open]:!animate-none">
        <DialogHeader className="border-b border-border bg-rose-50 dark:bg-rose-950/40 px-5 py-4 text-left">
          <div className="flex items-center gap-2 pr-6">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 bg-rose-100 text-rose-700 dark:border-rose-800/70 dark:bg-rose-900/60 dark:text-rose-300">
              <Trash2 className="h-4 w-4" />
            </span>
            <DialogTitle className="text-sm font-extrabold text-ink">
              {tr("sales_drawer_del_confirm_title", "Pindahkan Deal ke Trash?")}
            </DialogTitle>
          </div>
          <DialogDescription className="pt-1 text-xs leading-relaxed text-sub">
            {tr("sales_drawer_del_deal_word", "Deal")}{" "}
            <strong className="text-ink">
              {deal?.company_name || tr("sales_drawer_del_this_deal", "ini")}
            </strong>{" "}
            {deletePackageTasks.length > 0 ? (
              <>
                {tr("sales_drawer_del_pkg_prefix", "beserta")}{" "}
                <strong className="text-ink tabular-nums">
                  {deletePackageTasks.length} {tr("sales_drawer_del_related_tasks", "tugas terkait")}
                </strong>{" "}
                {tr(
                  "sales_drawer_del_pkg_suffix",
                  "akan dipindahkan sebagai 1 paket ke Trash. Item tidak langsung hilang permanen dan masih bisa dipulihkan dari tombol Trash."
                )}
              </>
            ) : (
              <>
                {tr(
                  "sales_drawer_del_single_suffix",
                  "akan dipindahkan ke Trash dan disembunyikan dari Sales Pipeline aktif. Anda masih bisa memulihkan atau menghapus permanen melalui tombol Trash."
                )}
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        {deletePackageTasks.length > 0 && (
          <div className="bg-[var(--c-surface)] px-5 pt-3.5">
            <div className="rounded-xl border border-border bg-slate-50/70 dark:bg-slate-800/35 p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-bold text-sub">
                <span className="inline-flex items-center gap-1.5">
                  <ListTodo className="h-3.5 w-3.5 text-brand shrink-0" />
                  {tr("sales_drawer_del_pkg_list_title", "Tugas dalam 1 paket yang ikut dipindahkan:")}
                </span>
                <span className="text-ink tabular-nums">
                  {deletePackageTasks.length} {tr("sales_drawer_del_task_unit", "tugas")}
                </span>
              </div>
              <div className="max-h-40 overflow-y-auto space-y-1.5">
                {deletePackageTasks.map((pt) => (
                  <div
                    key={pt.id}
                    className="flex items-center gap-2 rounded-lg border border-border bg-[var(--c-surface)] px-2.5 py-1.5 text-xs"
                  >
                    <span className="inline-flex h-5 shrink-0 items-center rounded border border-brand/25 bg-brand/10 px-1.5 text-[10px] font-bold text-brand tabular-nums">
                      {pt.key}
                    </span>
                    <span className="shrink-0 text-[10px] font-semibold text-sub">
                      {pt.kindLabel}
                    </span>
                    {pt.title && (
                      <span className="truncate font-medium text-ink">{pt.title}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 bg-[var(--c-surface)] px-5 py-4">
          <button
            type="button"
            disabled={deleting}
            onClick={() => setConfirmDeleteOpen(false)}
            className="inline-flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-border bg-surface px-4 text-xs font-bold text-sub transition hover:bg-surface2 hover:text-ink disabled:opacity-50 cursor-pointer"
          >
            {tr("common_cancel", "Batal")}
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={handleDelete}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-rose-600 px-4 text-xs font-bold text-white shadow-xs transition hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" />
            <span>
              {deleting
                ? tr("sales_drawer_moving_trash", "Memindahkan...")
                : tr("sales_drawer_btn_move_trash", "Pindahkan ke Trash")}
            </span>
          </button>
        </div>
      </DialogContent>
    </Dialog>

    <Dialog
      open={Boolean(open && escalateModalOpen)}
      onOpenChange={(nextOpen) => {
        if (!escalateSubmitting) setEscalateModalOpen(nextOpen);
      }}
    >
      <DialogContent className="max-w-lg overflow-hidden p-0 rounded-2xl border border-border bg-[var(--c-surface)] shadow-xl">
        <DialogHeader className="border-b border-border bg-[var(--c-surface)] px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600 dark:bg-rose-900/40 dark:text-rose-400">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1 pr-6">
              <DialogTitle className="text-base font-extrabold text-ink">
                {tr("sales_esc_modal_title", "Eskalasi Deal ke Pimpinan")}
              </DialogTitle>
              <DialogDescription className="mt-0.5 text-xs leading-relaxed text-sub">
                <strong className="text-ink">{form.company_name || deal?.company_name || "Deal"}</strong>
                {Number(form.deal_value || deal?.deal_value || 0) > 0
                  ? ` · ${formatIdrCurrency(Number(form.deal_value || deal?.deal_value || 0))}`
                  : ""}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmitEscalation} className="flex max-h-[78vh] flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {/* Recipient Picker */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-extrabold tracking-wide text-ink">
                  {tr("sales_esc_pick_recipients", "Pilih Tujuan Eskalasi")}{" "}
                  <span className="text-rose-500">*</span>
                </label>
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="font-semibold text-sub tabular-nums">
                    {escalateRecipientIds.length} {tr("common_selected", "dipilih")}
                  </span>
                  {escalationCandidateGroups.leaders.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setEscalateRecipientIds(
                          escalationCandidateGroups.leaders.map((u) => u.user_id)
                        )
                      }
                      className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-800/70 dark:bg-rose-950/55 dark:text-rose-300 dark:hover:bg-rose-900/60 cursor-pointer"
                    >
                      {tr("sales_esc_select_all_leaders", "Pilih Semua Pimpinan")}
                    </button>
                  )}
                  {escalateRecipientIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setEscalateRecipientIds([])}
                      className="rounded-md border border-border bg-surface2/60 px-2 py-0.5 font-semibold text-sub hover:text-ink cursor-pointer"
                    >
                      {tr("common_reset", "Reset")}
                    </button>
                  )}
                </div>
              </div>

              <SearchBar
                value={escalateSearch}
                onChange={setEscalateSearch}
                placeholder={tr("sales_esc_search_ph", "Cari nama, jabatan, atau divisi...")}
              />

              {(() => {
                const q = escalateSearch.trim().toLowerCase();
                const matchUser = (u) => {
                  if (!q) return true;
                  const hay = `${u.name || ""} ${u.job_title || ""} ${u.position || ""} ${u.department || ""} ${u.role || ""}`.toLowerCase();
                  return hay.includes(q);
                };
                const filteredLeaders = escalationCandidateGroups.leaders.filter(matchUser);
                const filteredMembers = escalationCandidateGroups.members.filter(matchUser);

                const renderUserRow = (u) => {
                  const selected = escalateRecipientIds.includes(u.user_id);
                  const level = inferUserOrgLevel(u);
                  const levelMeta = getOrgLevelMeta(level);
                  const subtitle = [u.job_title || u.position, u.department]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <button
                      key={u.user_id}
                      type="button"
                      onClick={() => toggleEscalateRecipient(u.user_id)}
                      className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                        selected
                          ? "border-rose-300 bg-rose-50/70 dark:border-rose-800 dark:bg-rose-950/30"
                          : "border-border bg-surface hover:bg-surface2/50"
                      }`}
                    >
                      <Avatar user={u} size={32} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-bold text-ink">{u.name}</span>
                          <span
                            className={`inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[10px] font-bold ${levelMeta.badge}`}
                          >
                            {levelMeta.label}
                          </span>
                        </div>
                        {subtitle && (
                          <p className="truncate text-[11px] text-sub">{subtitle}</p>
                        )}
                      </div>
                      <span
                        className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                          selected
                            ? "border-rose-600 bg-rose-600 text-white"
                            : "border-border bg-surface text-transparent"
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    </button>
                  );
                };

                if (filteredLeaders.length === 0 && filteredMembers.length === 0) {
                  return (
                    <div className="rounded-xl border border-dashed border-border py-6 text-center text-xs text-sub">
                      {tr("sales_esc_no_match", "Tidak ada anggota yang sesuai pencarian.")}
                    </div>
                  );
                }

                return (
                  <div className="max-h-56 space-y-3 overflow-y-auto rounded-xl border border-border bg-surface2/25 p-2.5">
                    {filteredLeaders.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="px-1 text-[10px] font-extrabold tracking-wider text-rose-700 dark:text-rose-400 uppercase">
                          {tr("sales_esc_group_leaders", "Pimpinan & Manajemen")} ({filteredLeaders.length})
                        </div>
                        <div className="space-y-1.5">{filteredLeaders.map(renderUserRow)}</div>
                      </div>
                    )}
                    {filteredMembers.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="px-1 text-[10px] font-extrabold tracking-wider text-sub uppercase">
                          {tr("sales_esc_group_members", "Anggota Tim Lainnya")} ({filteredMembers.length})
                        </div>
                        <div className="space-y-1.5">{filteredMembers.map(renderUserRow)}</div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Priority */}
            <div className="space-y-1.5">
              <label className="text-xs font-extrabold tracking-wide text-ink">
                {tr("sales_esc_priority", "Tingkat Prioritas")}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  {
                    value: "urgent",
                    label: tr("prio_urgent", "Urgent"),
                    activeCls: "border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300",
                  },
                  {
                    value: "high",
                    label: tr("prio_high", "Tinggi"),
                    activeCls: "border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300",
                  },
                  {
                    value: "medium",
                    label: tr("prio_medium", "Sedang"),
                    activeCls: "border-sky-500 bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300",
                  },
                ].map((opt) => {
                  const active = escalatePriority === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setEscalatePriority(opt.value)}
                      className={`h-8 rounded-xl border text-xs font-bold transition cursor-pointer ${
                        active
                          ? opt.activeCls
                          : "border-border bg-surface text-sub hover:bg-surface2 hover:text-ink"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Escalation Note */}
            <div className="space-y-1.5">
              <label className="text-xs font-extrabold tracking-wide text-ink">
                {tr("sales_esc_note_label", "Kendala / Hal yang Butuh Arahan")}
              </label>
              <textarea
                rows={2}
                value={escalateNote}
                onChange={(e) => setEscalateNote(e.target.value)}
                placeholder={tr(
                  "sales_esc_note_ph",
                  "Contoh: NDA sudah 11 hari di Legal klien, menunggu persetujuan klausul retensi data ISO 27001..."
                )}
                className="w-full rounded-xl border border-border bg-surface p-2.5 text-xs text-ink outline-none focus:border-brand"
              />
            </div>

            {/* Human-centric DM Preview / Custom Message */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-extrabold tracking-wide text-ink">
                  {tr("sales_esc_dm_preview_label", "Isi Pesan DM ke Penerima")}
                </label>
                <button
                  type="button"
                  onClick={() => {
                    if (!escalateEditingMsg) {
                      setEscalateCustomMsg(generatedEscalationPreview);
                      setEscalateEditingMsg(true);
                    } else {
                      setEscalateCustomMsg("");
                      setEscalateEditingMsg(false);
                    }
                  }}
                  className="text-[11px] font-bold text-brand hover:underline cursor-pointer"
                >
                  {escalateEditingMsg
                    ? tr("sales_esc_use_auto_msg", "Pakai format otomatis")
                    : tr("sales_esc_edit_msg", "Ubah kalimat pesan")}
                </button>
              </div>
              {escalateEditingMsg ? (
                <textarea
                  rows={5}
                  value={escalateCustomMsg}
                  onChange={(e) => setEscalateCustomMsg(e.target.value)}
                  className="w-full rounded-xl border border-border bg-surface p-2.5 text-xs leading-relaxed text-ink outline-none focus:border-brand"
                />
              ) : (
                <div className="whitespace-pre-line rounded-xl border border-border bg-surface2/40 p-3 text-xs leading-relaxed text-ink">
                  {generatedEscalationPreview}
                </div>
              )}
              {escalateRecipientIds.length > 1 && (
                <p className="text-[10px] text-sub">
                  {tr(
                    "sales_esc_multi_name_hint",
                    "Sapaan {nama} akan menyesuaikan nama masing-masing penerima secara otomatis."
                  )}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-border bg-[var(--c-surface)] px-5 py-3.5">
            <button
              type="button"
              disabled={escalateSubmitting}
              onClick={() => setEscalateModalOpen(false)}
              className="inline-flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-border bg-surface px-4 text-xs font-bold text-sub transition hover:bg-surface2 hover:text-ink disabled:opacity-50 cursor-pointer"
            >
              {tr("common_cancel", "Batal")}
            </button>
            <button
              type="submit"
              disabled={escalateSubmitting || escalateRecipientIds.length === 0}
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-rose-600 px-4 text-xs font-bold text-white shadow-xs transition hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5 shrink-0" />
              <span>
                {escalateSubmitting
                  ? tr("sales_esc_sending", "Mengirim DM...")
                  : tr("sales_esc_btn_send", "Kirim Eskalasi Langsung (DM)")}
              </span>
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>

    {(() => {
      const gmailDocInfo = gmailModalTarget ? resolveDocDisplayInfo(gmailModalTarget) : null;
      const gmailAttachments = gmailModalTarget
        ? gmailDocInfo?.isCustom
          ? syncedTaskPreviews.customById?.[gmailModalTarget]?.attachments || []
          : syncedTaskPreviews[gmailModalTarget]?.attachments || []
        : [];
      return (
        <SalesGmailSendModal
          open={Boolean(gmailModalTarget)}
          target={gmailModalTarget}
          customDoc={gmailDocInfo?.customDoc || null}
          deal={deal}
          form={form}
          linkedThread={activeEmailThread}
          attachments={gmailAttachments}
          docUrl={gmailModalDocUrl}
          mailDocUrl={
            gmailModalTarget
              ? buildSalesDocumentMailtoUrl(form, {
                  docLabel: gmailDocInfo?.docLabel || "Dokumen",
                  draftVersion: gmailDocInfo?.draftVersion || "",
                  docUrl: gmailModalDocUrl,
                  senderName: me?.name || tr("sales_default_sender", "Tim ASLI RI"),
                  t: tr,
                })
              : ""
          }
          senderName={me?.name || tr("sales_default_sender", "Tim ASLI RI")}
          onClose={() => setGmailModalTarget(null)}
          onSent={(result) => handleGmailSentSuccess(gmailModalTarget, result)}
          onMailtoFallback={() =>
            gmailModalTarget && handleSendDocumentToClient(gmailModalTarget, "email")
          }
        />
      );
    })()}
    </>
  );
}
