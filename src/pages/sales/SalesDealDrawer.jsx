import { useEffect, useMemo, useRef, useState } from "react";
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
  Video,
  MapPin,
  Search,
  CalendarPlus,
  Check,
  ExternalLink,
  X,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useApp } from "../../context/AppContext";
import { api, invalidateApiGetCache } from "../../lib/api";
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
import { Avatar, MentionText } from "../../components/common";
import { SmartTextarea } from "../../components/SmartLinkPrompt";
import SmartLinkChip from "../../components/SmartLinkChip";
import { normalizeExplicitLinkInput, normalizeSafeHttpUrl } from "../../lib/smartLinks";
import { playSound } from "../../lib/sound";
import { getAccessToken } from "../../lib/auth";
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
} from "../../lib/orgLevels";
import { IdrCurrencyInput } from "../../components/ui/idr-currency-input";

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

function buildDrawerFormFromDeal(deal, { me, salesTeam, legalTeam, financeTeam, allHumans }) {
  if (deal?.id) {
    return {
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
    sales_owner_id: defaultSalesOwner,
    legal_pic_id: legalTeam.length === 1 ? legalTeam[0].user_id : "",
    finance_pic_id: financeTeam.length === 1 ? financeTeam[0].user_id : "",
    stage_entered_at: new Date().toISOString().slice(0, 10),
    expected_close_date: addDaysIsoDate(30),
    next_action_date: addDaysIsoDate(2),
    bottleneck_history: [],
  };
}

function SyncedTaskPreviewField({
  label,
  teamLabel,
  docLabel = "Dokumen",
  previewUrl,
  taskId,
  taskKey,
  waDocUrl,
  mailDocUrl,
  onSendDocument,
  onCloseDrawer,
  isCreate,
}) {
  const { t: tr } = useApp();
  const safeUrl = normalizeExplicitLinkInput(previewUrl) || normalizeSafeHttpUrl(previewUrl);
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-sub">{label}</label>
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
      {safeUrl ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2.5">
          <SmartLinkChip href={safeUrl} autoResolve className="min-w-0" />
          <div className="flex shrink-0 items-center gap-1.5">
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-border bg-surface2/60 px-3 text-[11px] font-bold text-ink transition hover:border-brand/40 hover:text-brand"
            >
              {tr("sales_drawer_btn_open_link", "Buka Link")}
              <ArrowUpRight className="h-3 w-3" />
            </a>
            {waDocUrl && (
              <a
                href={waDocUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onSendDocument?.("whatsapp", safeUrl)}
                title={tr(
                  "sales_drawer_send_wa_doc_tooltip",
                  "Kirim {doc} ke Klien via WhatsApp (otomatis ubah posisi ke Di Klien)"
                ).replace("{doc}", docLabel)}
                aria-label={tr("sales_drawer_send_wa_doc_aria", "Kirim {doc} ke Klien via WhatsApp").replace(
                  "{doc}",
                  docLabel
                )}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
              >
                <MessageCircle className="h-4 w-4" />
              </a>
            )}
            {mailDocUrl && (
              <a
                href={mailDocUrl}
                onClick={() => onSendDocument?.("email", safeUrl)}
                title={tr(
                  "sales_drawer_send_email_doc_tooltip",
                  "Kirim {doc} ke Klien via Email (otomatis ubah posisi ke Di Klien)"
                ).replace("{doc}", docLabel)}
                aria-label={tr("sales_drawer_send_email_doc_aria", "Kirim {doc} ke Klien via Email").replace(
                  "{doc}",
                  docLabel
                )}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-sky-200 bg-sky-50 text-sky-700 transition hover:bg-sky-100 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-300 dark:hover:bg-sky-900/50"
              >
                <Mail className="h-4 w-4" />
              </a>
            )}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-xl border border-dashed border-border bg-surface/60 px-3.5 py-2.5 text-xs text-sub">
          <Link2 className="h-3.5 w-3.5 shrink-0 opacity-60" />
          <span>
            {taskId
              ? tr(
                  "sales_drawer_preview_empty_linked",
                  "Belum ada link di bagian Preview card tugas {team}"
                ).replace("{team}", teamLabel)
              : isCreate
              ? tr(
                  "sales_drawer_preview_empty_create",
                  "Otomatis tersinkronisasi dari Preview card tugas {team} setelah deal dibuat"
                ).replace("{team}", teamLabel)
              : tr(
                  "sales_drawer_preview_empty_unlinked",
                  "Otomatis muncul saat {team} menambahkan link di Preview card tugas"
                ).replace("{team}", teamLabel)}
          </span>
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
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700"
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

function formatFeedbackTimestamp(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return formatShortDateId(iso);
  const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${d.getDate()} ${months[d.getMonth()]} · ${hh}:${mm}`;
}

function ReviewFeedbackComposer({
  label,
  placeholder,
  teamLabel,
  docLabel,
  taskId,
  taskKey,
  isCreate = false,
  createValue = "",
  onCreateChange,
  feedbackLog = [],
  legacyNote = "",
  sending = false,
  approving = false,
  isApproved = false,
  onSend,
  onApprove,
  onCloseDrawer,
  draftScopeKey = null,
}) {
  const { t: tr } = useApp();
  const [draft, setDraft, clearFeedbackDraft] = useDraftText(draftScopeKey, "", {
    enabled: Boolean(draftScopeKey && !isCreate),
  });
  const textareaRef = useRef(null);
  const listEndRef = useRef(null);

  const items = Array.isArray(feedbackLog) ? feedbackLog : [];
  const hasLegacyOnly = !isCreate && items.length === 0 && Boolean(String(legacyNote || "").trim());

  const adjustHeight = (el, val) => {
    if (!el) return;
    if (!val) {
      el.style.height = "84px";
      return;
    }
    const maxAutoHeight = 240;
    if (el.scrollHeight > el.clientHeight && el.clientHeight < maxAutoHeight) {
      el.style.height = `${Math.min(el.scrollHeight, maxAutoHeight)}px`;
    }
  };

  const handleSubmit = async () => {
    const clean = draft.trim();
    if (!clean || sending || approving || isCreate) return;
    const ok = await onSend?.(clean);
    if (ok) {
      clearFeedbackDraft();
      setDraft("");
      if (textareaRef.current) {
        textareaRef.current.style.height = "84px";
      }
      setTimeout(() => {
        listEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 60);
    }
  };

  const handleApproveClick = async () => {
    if (approving || sending || isApproved || isCreate) return;
    const clean = draft.trim();
    const ok = await onApprove?.(clean);
    if (ok && clean) {
      clearFeedbackDraft();
      setDraft("");
      if (textareaRef.current) {
        textareaRef.current.style.height = "84px";
      }
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs font-semibold text-sub">{label}</label>
        {!isCreate && items.length > 0 && (
          <span className="text-[11px] font-semibold text-sub tabular-nums">
            {items.length} {tr("sales_drawer_feedback_count", "feedback terkirim")}
          </span>
        )}
      </div>

      {/* Sent Feedback History */}
      {!isCreate && (items.length > 0 || hasLegacyOnly) && (
        <div className="max-h-52 space-y-2 overflow-y-auto rounded-xl border border-border/80 bg-surface/75 p-2.5">
          {hasLegacyOnly ? (
            <div className="rounded-lg border border-border/70 bg-surface2/45 px-3 py-2">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-sub">
                  {tr("sales_drawer_prev_note", "Catatan sebelumnya")}
                </span>
              </div>
              <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-ink">
                {legacyNote}
              </p>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.id || `${item.created_at}-${item.text?.slice(0, 12)}`}
                className="rounded-lg border border-border/70 bg-surface2/45 px-3 py-2"
              >
                <div className="mb-1 flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="truncate text-[11px] font-bold text-ink">
                      {item.author_name || tr("sales_team_sales", "Tim Sales")}
                    </span>
                    {item.task_id && item.task_key && (
                      <Link
                        to={`/tasks?task=${item.task_id}`}
                        onClick={() => onCloseDrawer?.()}
                        className="inline-flex shrink-0 items-center gap-0.5 rounded bg-brand/10 px-1.5 py-0.5 text-[10px] font-bold text-brand hover:bg-brand/15"
                        title={tr("sales_drawer_feedback_sent_comment", "Terkirim ke komentar {key}").replace(
                          "{key}",
                          item.task_key
                        )}
                      >
                        <span>{item.task_key}</span>
                        <ArrowUpRight className="h-2.5 w-2.5" />
                      </Link>
                    )}
                  </div>
                  <span className="shrink-0 text-[10px] font-medium text-sub">
                    {formatFeedbackTimestamp(item.created_at)}
                  </span>
                </div>
                <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-ink">
                  {item.text}
                </p>
              </div>
            ))
          )}
          <div ref={listEndRef} />
        </div>
      )}

      {/* Adjustable Chat-Style Composer */}
      <div className="overflow-hidden rounded-xl border border-border bg-surface transition focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15">
        <textarea
          ref={textareaRef}
          rows={3}
          value={isCreate ? createValue : draft}
          onChange={(e) => {
            const nextVal = e.target.value;
            if (isCreate) {
              onCreateChange?.(nextVal);
            } else {
              setDraft(nextVal);
            }
            adjustHeight(e.target, nextVal);
          }}
          onKeyDown={(e) => {
            if (!isCreate && (e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              handleSubmit();
            }
          }}
          placeholder={placeholder}
          className="block min-h-[84px] w-full resize-y bg-transparent px-3 pt-2.5 pb-2 text-xs font-medium leading-relaxed text-ink placeholder:text-sub/70 outline-none"
        />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-surface2/35 px-3 py-2">
          <span className="text-[11px] font-medium text-sub">
            {isCreate ? (
              tr(
                "sales_drawer_feedback_create_hint",
                "Setelah deal disimpan, pesan bisa langsung dikirim ke komentar card & notifikasi {team}"
              ).replace("{team}", teamLabel)
            ) : taskKey ? (
              <>
                {tr("sales_drawer_feedback_into_comment", "Masuk ke komentar")}{" "}
                {taskId ? (
                  <Link
                    to={`/tasks?task=${taskId}`}
                    onClick={() => onCloseDrawer?.()}
                    className="font-bold text-brand hover:underline"
                  >
                    {taskKey}
                  </Link>
                ) : (
                  <span className="font-bold text-ink">{taskKey}</span>
                )}{" "}
                & {tr("sales_drawer_feedback_notif_hint", "notifikasi {team} · Ctrl+Enter revisi").replace(
                  "{team}",
                  teamLabel
                )}
              </>
            ) : (
              tr(
                "sales_drawer_feedback_unlinked_hint",
                "Kirim notifikasi ke {team} (buat card {doc} agar otomatis masuk komentar)"
              )
                .replace("{team}", teamLabel)
                .replace("{doc}", docLabel)
            )}
          </span>
          {!isCreate && (
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                disabled={!draft.trim() || sending || approving}
                onClick={handleSubmit}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-brand px-3.5 text-xs font-bold text-white shadow-xs transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5 shrink-0" />
                <span>{sending ? tr("sales_drawer_sending", "Mengirim...") : tr("sales_drawer_btn_revision", "Revisi")}</span>
              </button>
              <button
                type="button"
                disabled={approving || sending || isApproved}
                onClick={handleApproveClick}
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold shadow-xs transition ${
                  isApproved
                    ? "border border-emerald-200 bg-emerald-50 text-emerald-700 cursor-default"
                    : "bg-emerald-600 text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {approving
                    ? tr("common_saving", "Menyimpan...")
                    : isApproved
                    ? tr("sales_drawer_btn_approved", "Approved")
                    : tr("sales_drawer_btn_approve", "Approve")}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function SalesDealDrawer({
  open,
  deal,
  initialTab = "utama",
  directory = [],
  customBottlenecks = [],
  onCustomBottlenecksChanged,
  me,
  canDelete = false,
  onClose,
  onSaved,
  onDeleted,
  onTaskCreated,
}) {
  const { t: tr, tasks: ctxTasks = [], users: ctxUsers = [], reloadTasks } = useApp();
  const navigate = useNavigate();
  const isCreate = !deal?.id;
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
          })
        : null,
    [deal, me, salesTeam, legalTeam, financeTeam, allHumans]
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

  useEffect(() => {
    if (!open) {
      activeSessionRef.current = "__closed__";
      dirtyFieldsRef.current.clear();
      setConfirmDeleteOpen(false);
      return;
    }

    const sessionKey = deal?.id ? String(deal.id) : "__create__";
    const isNewSession = activeSessionRef.current !== sessionKey;
    const fresh = buildDrawerFormFromDeal(deal, {
      me,
      salesTeam,
      legalTeam,
      financeTeam,
      allHumans,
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
  }, [open, deal, me, salesTeam, legalTeam, financeTeam, allHumans]);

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
      const { data } = await api.post("/sales/custom-bottlenecks", { label: clean });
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
      clearCachedSalesOverview(me?.user_id);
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
      const { data } = await api.delete(`/sales/custom-bottlenecks/${encodeURIComponent(targetKey)}`);
      const nextList = Array.isArray(data?.custom_bottlenecks)
        ? data.custom_bottlenecks
        : localCustomBottlenecks.filter((c) => c && c.key !== targetKey);
      setLocalCustomBottlenecks(nextList);
      onCustomBottlenecksChanged?.(nextList);
      if (form.bottleneck_type === targetKey) {
        setField("bottleneck_type", "none");
      }
      invalidateApiGetCache("/sales");
      clearCachedSalesOverview(me?.user_id);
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

  const handleCreateOneClickTask = async (kind) => {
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
    setCreatingTaskKind(kind);
    try {
      const extraPayload =
        kind === "legal_nda" || kind === "legal_pks"
          ? {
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

      const isDeptBroadcast =
        kind === "legal_nda" || kind === "legal_pks" || kind === "finance_invoice";
      if (isDeptBroadcast) {
        setJustAssignedKinds((prev) => ({
          ...prev,
          [kind]: {
            taskId: data?.task?.id || null,
            taskKey: data?.task?.key || data?.task?.number_str || null,
            invitedCount: Number(data?.invited_count || 0),
          },
        }));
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
            ? tr(
                "sales_toast_task_broadcast_invited",
                "{label}{key} berhasil di-assign ke {team} · {count} anggota menerima kartu konfirmasi"
              )
                .replace("{label}", labelMap[kind])
                .replace("{key}", keyStr)
                .replace("{team}", teamLabel)
                .replace("{count}", String(invitedCount))
            : tr("sales_toast_task_created_board", "{label}{key} berhasil dibuat di Board {board}")
                .replace("{label}", labelMap[kind])
                .replace("{key}", keyStr)
                .replace("{board}", boardName)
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

  const handleSendReviewFeedback = async (target, text) => {
    if (!deal?.id) return false;
    const clean = String(text || "").trim();
    if (!clean) return false;
    setSendingFeedbackTarget(target);
    try {
      const { data } = await api.post(`/sales/deals/${deal.id}/review-feedback`, {
        target,
        text: clean,
      });
      invalidateApiGetCache("/sales");
      clearCachedSalesOverview(me?.user_id);

      const noteKey =
        target === "nda" ? "nda_note" : target === "pks" ? "pks_note" : "invoice_note";
      const logKey =
        target === "nda"
          ? "nda_feedback_log"
          : target === "pks"
          ? "pks_feedback_log"
          : "invoice_feedback_log";

      if (data?.deal) {
        const nextLog = Array.isArray(data.deal[logKey]) ? data.deal[logKey] : null;
        setLocalFeedbackLogs((prev) => ({ ...prev, [target]: nextLog }));
        setLocalApprovedTargets((prev) => ({ ...prev, [target]: false }));
        setForm((prev) => ({ ...prev, [noteKey]: clean }));
        dirtyFieldsRef.current.delete(noteKey);
        onSaved?.(data.deal);
      } else if (data?.entry) {
        setLocalFeedbackLogs((prev) => {
          const base =
            prev[target] ??
            (Array.isArray(deal?.[logKey]) ? deal[logKey] : []);
          return { ...prev, [target]: [...base, data.entry] };
        });
        setLocalApprovedTargets((prev) => ({ ...prev, [target]: false }));
        setForm((prev) => ({ ...prev, [noteKey]: clean }));
        dirtyFieldsRef.current.delete(noteKey);
      }
      reloadTasks?.();

      const docLabel = target === "nda" ? "NDA" : target === "pks" ? "PKS" : "Invoice";
      const teamLabel =
        data?.team_label ||
        (target === "invoice"
          ? tr("sales_team_finance", "Tim Finance")
          : tr("sales_team_legal", "Tim Legal"));
      if (data?.task_commented && data?.task_key) {
        toast.success(
          tr(
            "sales_drawer_toast_feedback_commented",
            "Catatan revisi {doc} terkirim ke komentar {taskKey} & notifikasi {team}"
          )
            .replace("{doc}", docLabel)
            .replace("{taskKey}", data.task_key)
            .replace("{team}", teamLabel)
        );
      } else {
        toast.success(
          tr(
            "sales_drawer_toast_feedback_saved",
            "Catatan revisi {doc} tersimpan & notifikasi dikirim ke {team}"
          )
            .replace("{doc}", docLabel)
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

      const noteKey =
        target === "nda" ? "nda_note" : target === "pks" ? "pks_note" : "invoice_note";
      const logKey =
        target === "nda"
          ? "nda_feedback_log"
          : target === "pks"
          ? "pks_feedback_log"
          : "invoice_feedback_log";

      setLocalApprovedTargets((prev) => ({ ...prev, [target]: true }));
      if (data?.deal) {
        if (clean) {
          const nextLog = Array.isArray(data.deal[logKey]) ? data.deal[logKey] : null;
          setLocalFeedbackLogs((prev) => ({ ...prev, [target]: nextLog }));
          setForm((prev) => ({ ...prev, [noteKey]: clean }));
          dirtyFieldsRef.current.delete(noteKey);
        }
        onSaved?.(data.deal);
      }
      reloadTasks?.();

      const docLabel = target === "nda" ? "NDA" : target === "pks" ? "PKS" : "Invoice";
      const teamLabel =
        data?.team_label ||
        (target === "invoice"
          ? tr("sales_team_finance", "Tim Finance")
          : tr("sales_team_legal", "Tim Legal"));
      if (data?.task_completed && data?.task_key) {
        toast.success(
          tr(
            "sales_drawer_toast_approve_done",
            "{doc} di-approve & card {taskKey} di {team} otomatis pindah ke Done"
          )
            .replace("{doc}", docLabel)
            .replace("{taskKey}", data.task_key)
            .replace("{team}", teamLabel)
        );
      } else {
        toast.success(
          tr("sales_drawer_toast_approve_saved", "{doc} di-approve & notifikasi dikirim ke {team}")
            .replace("{doc}", docLabel)
            .replace("{team}", teamLabel)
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
    const channelLabel = channel === "whatsapp" ? "WhatsApp" : "Email";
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

      const previewUrl = liveTask
        ? String(liveTask.link_url || "").trim()
        : String(serverLink || listItem?.link_url || trackerFallbackLink || "").trim();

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

      return { previewUrl, taskId, taskKey, assigned, acceptedPics, pendingCount, taskStatus, isDone };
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
      legal: {
        assigned: legalAssigned,
        acceptedPics: legalAcceptedPics,
        pendingCount: legalPendingCount,
      },
    };
  }, [deal, ctxTasks, ctxUsers, directory, justAssignedKinds]);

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
              : syncedTaskPreviews.nda.isDone,
          pks_task_id: syncedTaskPreviews.pks.taskId || deal?.pks_task_id,
          pks_task_key: syncedTaskPreviews.pks.taskKey || deal?.pks_task_key,
          pks_assigned: syncedTaskPreviews.pks.assigned || deal?.pks_assigned,
          pks_accepted_pics: syncedTaskPreviews.pks.acceptedPics,
          pks_review_approved:
            typeof localApprovedTargets.pks === "boolean"
              ? localApprovedTargets.pks
              : syncedTaskPreviews.pks.isDone,
          legal_accepted_pics: syncedTaskPreviews.legal.acceptedPics,
        },
        { liveTasks: ctxTasks, directory }
      ),
    [deal, form, syncedTaskPreviews, localApprovedTargets, ctxTasks, directory]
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
          if (escalateModalOpen || confirmDeleteOpen) {
            e.preventDefault();
          }
        }}
        className="flex w-full flex-col gap-0 overflow-hidden bg-surface p-0 sm:max-w-[770px]"
      >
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
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700">
                    <AlertTriangle className="h-3 w-3 shrink-0" />
                    {tr("sales_stalled_short", "Tertahan")} {deal.days_in_stage}
                    {tr("sales_unit_day_short", "h")} · {tr("sales_sla_limit", "Batas")}{" "}
                    {deal.stage_max_days}
                    {tr("sales_unit_day_short", "h")}
                  </span>
                )}
                {form.in_nurture && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-700">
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
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-60 cursor-pointer"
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
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100"
                      >
                        <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                        {tr("sales_drawer_btn_wa_pic", "WhatsApp PIC")}
                      </a>
                      <a
                        href={mailUrl}
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-sky-200 bg-sky-50 px-3 text-xs font-bold text-sky-700 transition hover:bg-sky-100"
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
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                          {tr("sales_drawer_qm_scheduled", "Sudah Terjadwal")}
                        </span>
                      )}
                    </div>

                    {createdQuickMeeting ? (
                      <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3 space-y-2">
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
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 text-[11px] font-bold text-emerald-700 transition hover:bg-emerald-50"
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
                              className="inline-flex h-7 items-center rounded-lg border border-border bg-white px-2.5 text-[11px] font-bold text-sub transition hover:text-ink cursor-pointer"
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
                            <div className="relative w-full sm:w-56">
                              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-sub" />
                              <input
                                type="text"
                                value={quickMeetingSearch}
                                onChange={(e) => setQuickMeetingSearch(e.target.value)}
                                placeholder={tr("sales_drawer_qm_ph_search_participant", "Cari peserta...")}
                                className="h-9 w-full rounded-xl border border-border bg-surface pl-9 pr-3.5 text-xs font-medium text-ink placeholder:text-sub outline-none transition focus:border-brand"
                              />
                            </div>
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
                  <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 space-y-2.5">
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-rose-800">
                        {tr("sales_drawer_lbl_lost_reason", "Alasan Batal / Loss Client")}{" "}
                        <span className="text-rose-600">*</span>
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
                        className={`${areaCls} border-rose-200 bg-white`}
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:items-center">
                      <span className="text-xs font-semibold text-rose-800">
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
              {/* NDA Section */}
              <div className="rounded-2xl border border-border bg-surface2/30 p-3.5 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
                  <h3 className="min-w-0 text-sm font-extrabold text-ink">
                    {tr("sales_drawer_nda_heading", "Dokumen NDA")}
                  </h3>
                  {!isCreate &&
                    (syncedTaskPreviews.nda.assigned ? (
                      <button
                        type="button"
                        disabled
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-bold text-emerald-700 opacity-90 cursor-not-allowed"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        {tr("sales_drawer_assigned_legal", "Sudah Assign ke Tim Legal")}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={creatingTaskKind === "legal_nda"}
                        onClick={() => handleCreateOneClickTask("legal_nda")}
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-60 cursor-pointer"
                      >
                        <ListTodo className="h-3.5 w-3.5 shrink-0" />
                        {creatingTaskKind === "legal_nda"
                          ? tr("sales_drawer_sending", "Mengirim...")
                          : tr("sales_drawer_btn_create_nda", "Klik Buat Task NDA ke Legal")}
                      </button>
                    ))}
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_nda_status", "Status NDA")}
                    </label>
                    <AppSelect
                      value={form.nda_status}
                      onValueChange={(v) => setField("nda_status", v)}
                      className={selCls}
                      options={localizedLegalStatuses.map((opt) => ({
                        value: opt.key,
                        label: opt.label,
                      }))}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_nda_version", "Versi Draf NDA")}
                    </label>
                    <input
                      type="text"
                      value={form.nda_draft_version}
                      onChange={(e) => setField("nda_draft_version", e.target.value)}
                      placeholder="v1.0 / v2.0 / Final"
                      className={inpCls}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_doc_pos", "Posisi Dokumen")}
                    </label>
                    <AppSelect
                      value={form.nda_position}
                      onValueChange={(v) => setField("nda_position", v)}
                      className={selCls}
                      options={localizedLegalPositions.map((opt) => ({
                        value: opt.key,
                        label: opt.label,
                      }))}
                    />
                  </div>
                </div>

                <SyncedTaskPreviewField
                  label={tr("sales_drawer_lbl_att_legal", "Attachment Link dari Tim Legal")}
                  teamLabel={tr("sales_team_legal", "Tim Legal")}
                  docLabel="NDA"
                  previewUrl={syncedTaskPreviews.nda.previewUrl}
                  taskId={syncedTaskPreviews.nda.taskId}
                  taskKey={syncedTaskPreviews.nda.taskKey}
                  waDocUrl={buildSalesDocumentWhatsAppUrl(form, {
                    docLabel: "NDA",
                    draftVersion: form.nda_draft_version,
                    docUrl: normalizeExplicitLinkInput(syncedTaskPreviews.nda.previewUrl) || syncedTaskPreviews.nda.previewUrl,
                    senderName: me?.name || tr("sales_default_sender", "Tim ASLI RI"),
                    t: tr,
                  })}
                  mailDocUrl={buildSalesDocumentMailtoUrl(form, {
                    docLabel: "NDA",
                    draftVersion: form.nda_draft_version,
                    docUrl: normalizeExplicitLinkInput(syncedTaskPreviews.nda.previewUrl) || syncedTaskPreviews.nda.previewUrl,
                    senderName: me?.name || tr("sales_default_sender", "Tim ASLI RI"),
                    t: tr,
                  })}
                  onSendDocument={(channel) => handleSendDocumentToClient("nda", channel)}
                  onCloseDrawer={onClose}
                  isCreate={isCreate}
                />

                <ReviewFeedbackComposer
                  label={tr("sales_drawer_lbl_nda_review", "Catatan Review NDA")}
                  placeholder={tr(
                    "sales_drawer_ph_nda_review",
                    "Tulis materi review atau revisi klausul NDA di sini... (tarik sudut bawah untuk memperluas kotak)"
                  )}
                  teamLabel={tr("sales_team_legal", "Tim Legal")}
                  docLabel="NDA"
                  taskId={syncedTaskPreviews.nda.taskId}
                  taskKey={syncedTaskPreviews.nda.taskKey}
                  isCreate={isCreate}
                  createValue={form.nda_note}
                  onCreateChange={(val) => setField("nda_note", val)}
                  draftScopeKey={deal?.id ? `sales:feedback:${deal.id}:nda` : null}
                  feedbackLog={
                    localFeedbackLogs.nda ??
                    (Array.isArray(deal?.nda_feedback_log) ? deal.nda_feedback_log : [])
                  }
                  legacyNote={deal?.nda_note || form.nda_note}
                  sending={sendingFeedbackTarget === "nda"}
                  approving={approvingTarget === "nda"}
                  isApproved={
                    typeof localApprovedTargets.nda === "boolean"
                      ? localApprovedTargets.nda
                      : syncedTaskPreviews.nda.isDone
                  }
                  onSend={(text) => handleSendReviewFeedback("nda", text)}
                  onApprove={(text) => handleApproveReview("nda", text)}
                  onCloseDrawer={onClose}
                />
              </div>

              {/* PKS Section */}
              <div className="rounded-2xl border border-border bg-surface2/30 p-3.5 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
                  <h3 className="min-w-0 text-sm font-extrabold text-ink">
                    {tr("sales_drawer_pks_heading", "Dokumen PKS")}
                  </h3>
                  {!isCreate &&
                    (syncedTaskPreviews.pks.assigned ? (
                      <button
                        type="button"
                        disabled
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-bold text-emerald-700 opacity-90 cursor-not-allowed"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        {tr("sales_drawer_assigned_legal", "Sudah Assign ke Tim Legal")}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={creatingTaskKind === "legal_pks"}
                        onClick={() => handleCreateOneClickTask("legal_pks")}
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-purple-200 bg-purple-50 px-3 text-xs font-bold text-purple-700 transition hover:bg-purple-100 disabled:opacity-60 cursor-pointer"
                      >
                        <ListTodo className="h-3.5 w-3.5 shrink-0" />
                        {creatingTaskKind === "legal_pks"
                          ? tr("sales_drawer_sending", "Mengirim...")
                          : tr("sales_drawer_btn_create_pks", "Klik Buat Task PKS ke Legal")}
                      </button>
                    ))}
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_pks_status", "Status PKS")}
                    </label>
                    <AppSelect
                      value={form.pks_status}
                      onValueChange={(v) => setField("pks_status", v)}
                      className={selCls}
                      options={localizedLegalStatuses.map((opt) => ({
                        value: opt.key,
                        label: opt.label,
                      }))}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_pks_version", "Versi Draf PKS")}
                    </label>
                    <input
                      type="text"
                      value={form.pks_draft_version}
                      onChange={(e) => setField("pks_draft_version", e.target.value)}
                      placeholder="v1.0 / v2.1 / Final"
                      className={inpCls}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_doc_pos", "Posisi Dokumen")}
                    </label>
                    <AppSelect
                      value={form.pks_position}
                      onValueChange={(v) => setField("pks_position", v)}
                      className={selCls}
                      options={localizedLegalPositions.map((opt) => ({
                        value: opt.key,
                        label: opt.label,
                      }))}
                    />
                  </div>
                </div>

                <SyncedTaskPreviewField
                  label={tr("sales_drawer_lbl_att_legal", "Attachment Link dari Tim Legal")}
                  teamLabel={tr("sales_team_legal", "Tim Legal")}
                  docLabel="PKS"
                  previewUrl={syncedTaskPreviews.pks.previewUrl}
                  taskId={syncedTaskPreviews.pks.taskId}
                  taskKey={syncedTaskPreviews.pks.taskKey}
                  waDocUrl={buildSalesDocumentWhatsAppUrl(form, {
                    docLabel: "PKS",
                    draftVersion: form.pks_draft_version,
                    docUrl: normalizeExplicitLinkInput(syncedTaskPreviews.pks.previewUrl) || syncedTaskPreviews.pks.previewUrl,
                    senderName: me?.name || tr("sales_default_sender", "Tim ASLI RI"),
                    t: tr,
                  })}
                  mailDocUrl={buildSalesDocumentMailtoUrl(form, {
                    docLabel: "PKS",
                    draftVersion: form.pks_draft_version,
                    docUrl: normalizeExplicitLinkInput(syncedTaskPreviews.pks.previewUrl) || syncedTaskPreviews.pks.previewUrl,
                    senderName: me?.name || tr("sales_default_sender", "Tim ASLI RI"),
                    t: tr,
                  })}
                  onSendDocument={(channel) => handleSendDocumentToClient("pks", channel)}
                  onCloseDrawer={onClose}
                  isCreate={isCreate}
                />

                <ReviewFeedbackComposer
                  label={tr("sales_drawer_lbl_pks_review", "Catatan Review PKS")}
                  placeholder={tr(
                    "sales_drawer_ph_pks_review",
                    "Tulis materi review PKS, revisi SLA, atau harga tiering di sini... (tarik sudut bawah untuk memperluas kotak)"
                  )}
                  teamLabel={tr("sales_team_legal", "Tim Legal")}
                  docLabel="PKS"
                  taskId={syncedTaskPreviews.pks.taskId}
                  taskKey={syncedTaskPreviews.pks.taskKey}
                  isCreate={isCreate}
                  createValue={form.pks_note}
                  onCreateChange={(val) => setField("pks_note", val)}
                  draftScopeKey={deal?.id ? `sales:feedback:${deal.id}:pks` : null}
                  feedbackLog={
                    localFeedbackLogs.pks ??
                    (Array.isArray(deal?.pks_feedback_log) ? deal.pks_feedback_log : [])
                  }
                  legacyNote={deal?.pks_note || form.pks_note}
                  sending={sendingFeedbackTarget === "pks"}
                  approving={approvingTarget === "pks"}
                  isApproved={
                    typeof localApprovedTargets.pks === "boolean"
                      ? localApprovedTargets.pks
                      : syncedTaskPreviews.pks.isDone
                  }
                  onSend={(text) => handleSendReviewFeedback("pks", text)}
                  onApprove={(text) => handleApproveReview("pks", text)}
                  onCloseDrawer={onClose}
                />
              </div>

              {/* PIC Legal & Target Follow-Up */}
              <div className="rounded-2xl border border-border bg-surface2/30 p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <AutoAssignedPicField
                    label={tr("sales_drawer_lbl_pic_legal_internal", "PIC Tim Legal Internal")}
                    teamLabel={tr("sales_team_legal", "Tim Legal")}
                    assigned={syncedTaskPreviews.legal.assigned}
                    acceptedPics={syncedTaskPreviews.legal.acceptedPics}
                    pendingCount={syncedTaskPreviews.legal.pendingCount}
                    isCreate={isCreate}
                  />
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_drawer_lbl_legal_followup_date", "Jadwal Follow-Up Dokumen Legal")}
                    </label>
                    <DatePicker
                      value={form.legal_followup_date}
                      onChange={(v) => setField("legal_followup_date", v)}
                      className={dateCls}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "invoice" && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-border bg-surface2/30 p-3.5 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
                  <h3 className="min-w-0 text-sm font-extrabold text-ink">
                    {tr("sales_drawer_inv_heading", "Detail Tagihan Invoice")}
                  </h3>
                  {!isCreate &&
                    (syncedTaskPreviews.invoice.assigned ? (
                      <button
                        type="button"
                        disabled
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-bold text-emerald-700 opacity-90 cursor-not-allowed"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        {tr("sales_drawer_assigned_finance", "Sudah Assign ke Tim Finance")}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={creatingTaskKind === "finance_invoice"}
                        onClick={() => handleCreateOneClickTask("finance_invoice")}
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-bold text-amber-800 transition hover:bg-amber-100 disabled:opacity-60 cursor-pointer"
                      >
                        <ListTodo className="h-3.5 w-3.5 shrink-0" />
                        {creatingTaskKind === "finance_invoice"
                          ? tr("sales_drawer_sending", "Mengirim...")
                          : tr("sales_drawer_btn_create_inv", "Klik Buat Task Tagih Invoice")}
                      </button>
                    ))}
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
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

                <SyncedTaskPreviewField
                  label={tr("sales_drawer_lbl_att_finance", "Attachment Link dari Tim Finance")}
                  teamLabel={tr("sales_team_finance", "Tim Finance")}
                  docLabel="Invoice"
                  previewUrl={syncedTaskPreviews.invoice.previewUrl}
                  taskId={syncedTaskPreviews.invoice.taskId}
                  taskKey={syncedTaskPreviews.invoice.taskKey}
                  waDocUrl={buildSalesDocumentWhatsAppUrl(form, {
                    docLabel: "Invoice",
                    docUrl: normalizeExplicitLinkInput(syncedTaskPreviews.invoice.previewUrl) || syncedTaskPreviews.invoice.previewUrl,
                    senderName: me?.name || tr("sales_default_sender", "Tim ASLI RI"),
                    t: tr,
                  })}
                  mailDocUrl={buildSalesDocumentMailtoUrl(form, {
                    docLabel: "Invoice",
                    docUrl: normalizeExplicitLinkInput(syncedTaskPreviews.invoice.previewUrl) || syncedTaskPreviews.invoice.previewUrl,
                    senderName: me?.name || tr("sales_default_sender", "Tim ASLI RI"),
                    t: tr,
                  })}
                  onSendDocument={(channel) => handleSendDocumentToClient("invoice", channel)}
                  onCloseDrawer={onClose}
                  isCreate={isCreate}
                />

                <ReviewFeedbackComposer
                  label={tr("sales_drawer_lbl_inv_notes", "Catatan Penagihan Finance")}
                  placeholder={tr(
                    "sales_drawer_ph_inv_notes",
                    "Tulis feedback atau catatan penagihan invoice, PPh 23, jadwal pencairan, atau revisi faktur di sini... (tarik sudut bawah untuk memperluas kotak)"
                  )}
                  teamLabel={tr("sales_team_finance", "Tim Finance")}
                  docLabel="Invoice"
                  taskId={syncedTaskPreviews.invoice.taskId}
                  taskKey={syncedTaskPreviews.invoice.taskKey}
                  isCreate={isCreate}
                  createValue={form.invoice_note}
                  onCreateChange={(val) => setField("invoice_note", val)}
                  draftScopeKey={deal?.id ? `sales:feedback:${deal.id}:invoice` : null}
                  feedbackLog={
                    localFeedbackLogs.invoice ??
                    (Array.isArray(deal?.invoice_feedback_log) ? deal.invoice_feedback_log : [])
                  }
                  legacyNote={deal?.invoice_note || form.invoice_note}
                  sending={sendingFeedbackTarget === "invoice"}
                  approving={approvingTarget === "invoice"}
                  isApproved={
                    typeof localApprovedTargets.invoice === "boolean"
                      ? localApprovedTargets.invoice
                      : syncedTaskPreviews.invoice.isDone
                  }
                  onSend={(text) => handleSendReviewFeedback("invoice", text)}
                  onApprove={(text) => handleApproveReview("invoice", text)}
                  onCloseDrawer={onClose}
                />
              </div>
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
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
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
                          done: tr("common_done", "Selesai"),
                        };
                        const statusBadgeClassMap = {
                          todo: "bg-slate-100 text-slate-700",
                          in_progress: "bg-sky-100 text-sky-700",
                          in_review: "bg-amber-100 text-amber-700",
                          done: "bg-emerald-100 text-emerald-700",
                        };
                        const stKey = isDone ? "done" : t.status || "todo";
                        const stLabel = statusLabelMap[stKey] || stKey;
                        const stBadgeClass = statusBadgeClassMap[stKey] || statusBadgeClassMap.todo;
                        return (
                          <Link
                            key={t.id}
                            to={`/tasks?task=${t.id}`}
                            onClick={() => onClose?.()}
                            className={`group flex flex-col gap-1.5 rounded-xl border px-3.5 py-2.5 transition ${
                              isDone
                                ? "border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:bg-emerald-50"
                                : "border-border bg-surface text-ink hover:border-brand/60 hover:bg-surface2/30"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                {isDone ? (
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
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
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-rose-200 bg-rose-50 px-2.5 sm:px-3 text-xs font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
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
      </SheetContent>
    </Sheet>

    <Dialog
      open={confirmDeleteOpen}
      onOpenChange={(nextOpen) => !nextOpen && !deleting && setConfirmDeleteOpen(false)}
    >
      <DialogContent className="flex max-w-md flex-col gap-0 overflow-hidden rounded-2xl border border-border bg-[var(--c-surface)] p-0 sm:p-0 shadow-2xl data-[state=open]:!animate-none">
        <DialogHeader className="border-b border-border bg-rose-50 px-5 py-4 text-left">
          <div className="flex items-center gap-2 pr-6">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 bg-rose-100 text-rose-700">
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
                      className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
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

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-sub" />
                <input
                  type="text"
                  value={escalateSearch}
                  onChange={(e) => setEscalateSearch(e.target.value)}
                  placeholder={tr("sales_esc_search_ph", "Cari nama, jabatan, atau divisi...")}
                  className="h-9 w-full rounded-xl border border-border bg-surface pl-8 pr-8 text-xs text-ink outline-none focus:border-brand"
                />
                {escalateSearch && (
                  <button
                    type="button"
                    onClick={() => setEscalateSearch("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-sub hover:text-ink cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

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
    </>
  );
}
