import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Bell,
  Clock,
  Scale,
  RefreshCw,
  Check,
  Sparkles,
  RotateCcw,
  Send,
  FileText,
  Users,
  CalendarClock,
  MessageCircle,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { api, invalidateApiGetCache } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { AppSelect } from "../../components/ui/select";
import { getLocalizedSalesStages, formatIdrCurrency } from "../../lib/salesUtils";
import { RupiahReceiptIcon } from "../marketplace/catalogAssets";
import AssistantReportCard from "../chat/AssistantReportCard";

const DEFAULT_REPORT_SCHEDULE = {
  enabled: true,
  frequency: "weekly",
  day_of_week: 1,
  day_of_month: 1,
  time_of_day: "09:00",
  recipient_ids: [],
  include_sections: {
    kpi_summary: true,
    bottlenecks: true,
    legal_queue: true,
    overdue_invoices: true,
    client_lifecycle: true,
  },
  custom_note: "",
};

const DEFAULT_SETTINGS = {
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
  lead_no_reply_days: [2, 5, 10],
  lead_auto_nurture_day: 10,
  legal_reminder_interval_days: 3,
  nda_escalate_day: 10,
  pks_escalate_day: 14,
  proposal_followup_days: [3, 7],
  invoice_remind_before_days: 7,
  invoice_remind_on_due: true,
  invoice_overdue_finance_day: 3,
  invoice_overdue_sales_day: 7,
  invoice_overdue_manager_day: 14,
  client_checkin_days: 30,
  client_upsell_days: 60,
  client_renewal_days: [90, 60, 30],
  closed_lost_recheck_days: 90,
  auto_create_task_from_next_action: true,
  auto_escalate_task_to_manager: true,
  send_assistant_dm: true,
  send_in_app_notif: true,
  auto_report_schedule: DEFAULT_REPORT_SCHEDULE,
};

function parseDayList(raw, fallback = []) {
  if (Array.isArray(raw)) return raw;
  const parts = String(raw || "")
    .split(/[,;\s]+/)
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 365);
  return parts.length > 0 ? Array.from(new Set(parts)).sort((a, b) => a - b) : fallback;
}

function isLeaderOrManagerUser(u) {
  if (!u) return false;
  const role = String(u.role || "").toLowerCase();
  const text = `${u.department || ""} ${u.job_title || ""} ${u.position || ""}`.toLowerCase();
  if (["super_admin", "owner", "admin", "manager", "head", "lead", "director", "vp", "c-level"].includes(role)) {
    return true;
  }
  return /\b(ceo|cto|cfo|coo|chief|vp|vice president|director|direktur|general manager|gm|head|lead|manager|manajer|supervisor|komisaris|founder|owner|atasan|pimpinan|management)\b/i.test(
    text
  );
}

export default function SalesReminderSettingsModal({
  open,
  initialTab = "jadwal",
  settings,
  directory = [],
  reportPreview = null,
  metrics = null,
  deals = [],
  pipelineId = "default",
  onClose,
  onSaved,
  onRunRemindersNow,
}) {
  const { t: tr } = useApp();
  const navigate = useNavigate();
  const localizedStages = useMemo(() => getLocalizedSalesStages(tr), [tr]);
  const [tab, setTab] = useState(initialTab || "jadwal");
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [sendingReport, setSendingReport] = useState(false);
  const [lastSentReportPayload, setLastSentReportPayload] = useState(null);

  const [leadDaysInput, setLeadDaysInput] = useState("2, 5, 10");
  const [leadAutoNurtureDay, setLeadAutoNurtureDay] = useState(10);
  const [proposalDaysInput, setProposalDaysInput] = useState("3, 7");
  const [legalIntervalDays, setLegalIntervalDays] = useState(3);
  const [ndaEscalateDay, setNdaEscalateDay] = useState(10);
  const [pksEscalateDay, setPksEscalateDay] = useState(14);
  const [invoiceBeforeDays, setInvoiceBeforeDays] = useState(7);
  const [invoiceOnDue, setInvoiceOnDue] = useState(true);
  const [invoiceFinanceDay, setInvoiceFinanceDay] = useState(3);
  const [invoiceSalesDay, setInvoiceSalesDay] = useState(7);
  const [invoiceManagerDay, setInvoiceManagerDay] = useState(14);
  const [clientCheckinDays, setClientCheckinDays] = useState(30);
  const [clientUpsellDays, setClientUpsellDays] = useState(60);
  const [clientRenewalInput, setClientRenewalInput] = useState("90, 60, 30");
  const [closedLostRecheckDays, setClosedLostRecheckDays] = useState(90);
  const [stageMaxDays, setStageMaxDays] = useState(DEFAULT_SETTINGS.stage_max_days);
  const [autoTaskNextAction, setAutoTaskNextAction] = useState(true);
  const [autoEscalateManager, setAutoEscalateManager] = useState(true);
  const [sendAssistantDm, setSendAssistantDm] = useState(true);
  const [sendInAppNotif, setSendInAppNotif] = useState(true);

  // Executive Report & Auto-Schedule state
  const [reportSchedule, setReportSchedule] = useState(DEFAULT_REPORT_SCHEDULE);

  const leaderUsers = useMemo(
    () => directory.filter((u) => isLeaderOrManagerUser(u)),
    [directory]
  );

  const previewRecipientFirstName = useMemo(() => {
    const firstId = Array.isArray(reportSchedule.recipient_ids) ? reportSchedule.recipient_ids[0] : null;
    const matched = directory.find((u) => u.user_id === firstId) || leaderUsers[0];
    return String(matched?.name || "").trim().split(/\s+/)[0] || "";
  }, [directory, leaderUsers, reportSchedule.recipient_ids]);

  const wasOpenRef = useRef(false);
  const lastPipelineRef = useRef(pipelineId);
  const recipientsTouchedRef = useRef(false);

  useLayoutEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      recipientsTouchedRef.current = false;
      return;
    }

    const justOpened = !wasOpenRef.current;
    const pipelineChanged = lastPipelineRef.current !== pipelineId;

    if (!justOpened && !pipelineChanged) {
      return;
    }

    wasOpenRef.current = true;
    lastPipelineRef.current = pipelineId;
    recipientsTouchedRef.current = false;

    setTab(initialTab || "jadwal");
    const s = { ...DEFAULT_SETTINGS, ...(settings || {}) };
    setLeadDaysInput((s.lead_no_reply_days || [2, 5, 10]).join(", "));
    setLeadAutoNurtureDay(Number(s.lead_auto_nurture_day || 10));
    setProposalDaysInput((s.proposal_followup_days || [3, 7]).join(", "));
    setLegalIntervalDays(Number(s.legal_reminder_interval_days || 3));
    setNdaEscalateDay(Number(s.nda_escalate_day || 10));
    setPksEscalateDay(Number(s.pks_escalate_day || 14));
    setInvoiceBeforeDays(Number(s.invoice_remind_before_days ?? 7));
    setInvoiceOnDue(s.invoice_remind_on_due !== false);
    setInvoiceFinanceDay(Number(s.invoice_overdue_finance_day || 3));
    setInvoiceSalesDay(Number(s.invoice_overdue_sales_day || 7));
    setInvoiceManagerDay(Number(s.invoice_overdue_manager_day || 14));
    setClientCheckinDays(Number(s.client_checkin_days || 30));
    setClientUpsellDays(Number(s.client_upsell_days || 60));
    setClientRenewalInput((s.client_renewal_days || [90, 60, 30]).join(", "));
    setClosedLostRecheckDays(Number(s.closed_lost_recheck_days || 90));
    setStageMaxDays({ ...DEFAULT_SETTINGS.stage_max_days, ...(s.stage_max_days || {}) });
    setAutoTaskNextAction(s.auto_create_task_from_next_action !== false);
    setAutoEscalateManager(s.auto_escalate_task_to_manager !== false);
    setSendAssistantDm(s.send_assistant_dm !== false);
    setSendInAppNotif(s.send_in_app_notif !== false);

    const rawSched = s.auto_report_schedule || DEFAULT_REPORT_SCHEDULE;
    const defaultLeaderIds =
      Array.isArray(rawSched.recipient_ids) && rawSched.recipient_ids.length > 0
        ? rawSched.recipient_ids
        : leaderUsers.map((u) => u.user_id);

    setReportSchedule({
      ...DEFAULT_REPORT_SCHEDULE,
      ...rawSched,
      recipient_ids: defaultLeaderIds,
      include_sections: {
        ...DEFAULT_REPORT_SCHEDULE.include_sections,
        ...(rawSched.include_sections || {}),
      },
    });
  }, [open, initialTab, pipelineId, settings, leaderUsers]);

  // If leaderUsers loads asynchronously after opening and recipient list is still empty, populate defaults without disturbing active tab
  useEffect(() => {
    if (!open || recipientsTouchedRef.current || leaderUsers.length === 0) return;
    setReportSchedule((prev) => {
      if (Array.isArray(prev.recipient_ids) && prev.recipient_ids.length > 0) return prev;
      return { ...prev, recipient_ids: leaderUsers.map((u) => u.user_id) };
    });
  }, [open, leaderUsers]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key !== "Escape" && e.key !== "Esc") return;
      if (document.querySelector('[data-radix-popper-content-wrapper], [role="listbox"]')) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation?.();
      onClose?.();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  const toggleRecipient = (userId) => {
    recipientsTouchedRef.current = true;
    setReportSchedule((prev) => {
      const exists = prev.recipient_ids.includes(userId);
      const nextIds = exists
        ? prev.recipient_ids.filter((id) => id !== userId)
        : [...prev.recipient_ids, userId];
      return { ...prev, recipient_ids: nextIds };
    });
  };

  const selectAllLeaders = () => {
    recipientsTouchedRef.current = true;
    const ids = (leaderUsers.length > 0 ? leaderUsers : directory).map((u) => u.user_id);
    setReportSchedule((prev) => ({ ...prev, recipient_ids: ids }));
  };

  const selectAllDirectory = () => {
    recipientsTouchedRef.current = true;
    setReportSchedule((prev) => ({
      ...prev,
      recipient_ids: directory.map((u) => u.user_id),
    }));
  };

  const toggleReportSection = (sectionKey) => {
    setReportSchedule((prev) => ({
      ...prev,
      include_sections: {
        ...prev.include_sections,
        [sectionKey]: !prev.include_sections?.[sectionKey],
      },
    }));
  };

  const handleSendReportNow = async () => {
    if (!reportSchedule.recipient_ids || reportSchedule.recipient_ids.length === 0) {
      toast.error(tr("sales_rem_err_no_recipient", "Pilih minimal 1 penerima laporan (Pimpinan / Manajemen)"));
      return;
    }
    setSendingReport(true);
    try {
      const { data } = await api.post("/sales/reports/send", {
        pipeline_id: pipelineId || "default",
        recipient_ids: reportSchedule.recipient_ids,
        include_sections: reportSchedule.include_sections,
        custom_note: reportSchedule.custom_note,
        auto_report_schedule: reportSchedule,
      });
      invalidateApiGetCache("/sales");
      if (data?.report) {
        setLastSentReportPayload(data.report);
      }
      toast.success(
        `${tr("sales_rem_toast_report_sent", "Laporan Statistik & Ringkasan Eksekutif berhasil dikirim ke")} ${
          data?.sent_count || reportSchedule.recipient_ids.length
        } ${tr("sales_rem_toast_report_recipients", "penerima di Asli Assistant")}`
      );
      if (data?.settings) {
        onSaved?.(data.settings);
      }
    } catch (err) {
      toast.error(err?.response?.data?.detail || err?.message || tr("sales_rem_err_report_send", "Gagal mengirim laporan ke penerima"));
    } finally {
      setSendingReport(false);
    }
  };

  const handleResetDefault = () => {
    const s = DEFAULT_SETTINGS;
    setLeadDaysInput(s.lead_no_reply_days.join(", "));
    setLeadAutoNurtureDay(s.lead_auto_nurture_day);
    setProposalDaysInput(s.proposal_followup_days.join(", "));
    setLegalIntervalDays(s.legal_reminder_interval_days);
    setNdaEscalateDay(s.nda_escalate_day);
    setPksEscalateDay(s.pks_escalate_day);
    setInvoiceBeforeDays(s.invoice_remind_before_days);
    setInvoiceOnDue(s.invoice_remind_on_due);
    setInvoiceFinanceDay(s.invoice_overdue_finance_day);
    setInvoiceSalesDay(s.invoice_overdue_sales_day);
    setInvoiceManagerDay(s.invoice_overdue_manager_day);
    setClientCheckinDays(s.client_checkin_days);
    setClientUpsellDays(s.client_upsell_days);
    setClientRenewalInput(s.client_renewal_days.join(", "));
    setClosedLostRecheckDays(s.closed_lost_recheck_days);
    setStageMaxDays({ ...s.stage_max_days });
    setAutoTaskNextAction(true);
    setAutoEscalateManager(true);
    setSendAssistantDm(true);
    setSendInAppNotif(true);
    toast.success(tr("sales_rem_toast_reset_prd", "Dikembalikan ke pengaturan awal PRD"));
  };

  const handleSave = async (e) => {
    e?.preventDefault?.();
    setSaving(true);
    try {
      const payload = {
        pipeline_id: pipelineId || "default",
        lead_no_reply_days: parseDayList(leadDaysInput, [2, 5, 10]),
        lead_auto_nurture_day: Math.max(3, Number(leadAutoNurtureDay || 10)),
        proposal_followup_days: parseDayList(proposalDaysInput, [3, 7]),
        legal_reminder_interval_days: Math.max(1, Number(legalIntervalDays || 3)),
        nda_escalate_day: Math.max(3, Number(ndaEscalateDay || 10)),
        pks_escalate_day: Math.max(3, Number(pksEscalateDay || 14)),
        invoice_remind_before_days: Math.max(1, Number(invoiceBeforeDays || 7)),
        invoice_remind_on_due: Boolean(invoiceOnDue),
        invoice_overdue_finance_day: Math.max(1, Number(invoiceFinanceDay || 3)),
        invoice_overdue_sales_day: Math.max(2, Number(invoiceSalesDay || 7)),
        invoice_overdue_manager_day: Math.max(3, Number(invoiceManagerDay || 14)),
        client_checkin_days: Math.max(7, Number(clientCheckinDays || 30)),
        client_upsell_days: Math.max(14, Number(clientUpsellDays || 60)),
        client_renewal_days: parseDayList(clientRenewalInput, [90, 60, 30]).sort((a, b) => b - a),
        closed_lost_recheck_days: Math.max(14, Number(closedLostRecheckDays || 90)),
        stage_max_days: stageMaxDays,
        auto_create_task_from_next_action: Boolean(autoTaskNextAction),
        auto_escalate_task_to_manager: Boolean(autoEscalateManager),
        send_assistant_dm: Boolean(sendAssistantDm),
        send_in_app_notif: Boolean(sendInAppNotif),
        auto_report_schedule: reportSchedule,
      };
      const { data } = await api.patch("/sales/settings", payload);
      invalidateApiGetCache("/sales");
      toast.success(tr("sales_rem_toast_saved", "Pengaturan pengingat & jadwal report otomatis berhasil disimpan"));
      onSaved?.(data?.settings || data || payload);
      onClose?.();
    } catch (err) {
      toast.error(err?.message || tr("sales_rem_err_save", "Gagal menyimpan pengaturan"));
    } finally {
      setSaving(false);
    }
  };

  const handleRunNow = async () => {
    setRunning(true);
    try {
      await onRunRemindersNow?.();
    } finally {
      setRunning(false);
    }
  };

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="sales-reminder-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      className="fixed inset-0 z-50 !m-0 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-border bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand/10 text-brand">
              {tab === "report" ? <FileText className="h-5 w-5" /> : <Bell className="h-5 w-5" />}
            </div>
            <div>
              <h2 className="text-base font-extrabold text-ink">
                {tab === "report"
                  ? tr("sales_rem_title_report", "Kirim & Jadwalkan Laporan Sales Pipeline")
                  : tr("sales_rem_title_settings", "Pengaturan Jadwal Follow-Up, Reminder & Laporan")}
              </h2>
              <p className="text-xs text-sub">
                {tr("sales_rem_subtitle", "Atur jadwal pengingat otomatis Asli Assistant serta pengiriman laporan berkala ke Pimpinan & Manajemen")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-sub transition hover:bg-surface2 hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Sub-tabs — single stable non-wrapping strip so active tab buttons never jump or reflow */}
        <div className="flex items-center justify-between gap-2 border-b border-border bg-surface2/40 px-4 sm:px-6 py-2.5">
          <div className="flex flex-1 min-w-0 items-center gap-1.5 overflow-x-auto no-scrollbar">
            {[
              { id: "report", label: tr("sales_rem_tab_report", "Kirim & Jadwal Laporan"), icon: FileText },
              { id: "jadwal", label: tr("sales_rem_tab_schedule", "Jadwal Follow-Up & Tagihan"), icon: Bell },
              { id: "aging", label: tr("sales_rem_tab_aging", "Batas Hari Proses"), icon: Clock },
              { id: "otomasi", label: tr("sales_rem_tab_automation", "Saluran & Task Otomatis"), icon: Sparkles },
            ].map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? "border border-brand bg-brand text-white shadow-xs"
                      : "border border-border bg-surface text-sub hover:text-ink"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  {t.label}
                </button>
              );
            })}
          </div>
          {tab !== "report" && (
            <button
              type="button"
              onClick={handleResetDefault}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-border bg-surface px-2.5 text-xs font-semibold text-sub transition-colors hover:text-ink cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">{tr("sales_rem_btn_reset_prd", "Standar PRD")}</span>
            </button>
          )}
        </div>

        {/* Body */}
        <form onSubmit={handleSave} className="flex-1 space-y-4 overflow-y-auto p-6">
          {tab === "report" && (
            <div key="rem-tab-report" data-tab-panel className="space-y-4 animate-tab-in">
              {/* Interactive Asli Assistant Stats & Executive Summary Preview */}
              {(lastSentReportPayload || reportPreview) && (
                <div className="rounded-2xl border border-brand/25 bg-brand/5 p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                      <div className="min-w-0">
                        <h3 className="text-xs font-extrabold text-ink">
                          {tr("sales_rem_preview_title", "Preview Interaktif Kartu Laporan di Asli Assistant")}
                        </h3>
                        <p className="text-[11px] text-sub">
                          {tr("sales_rem_preview_desc", "Setiap penerima disapa langsung sesuai namanya dan dapat mengklik kotak statistik untuk memfilter deal")}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose?.();
                        navigate("/messages");
                      }}
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 self-start sm:self-center rounded-xl border border-brand/30 bg-surface px-3 text-[11px] font-bold text-brand shadow-2xs transition hover:bg-brand/10 dark:bg-surface2 cursor-pointer"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      {tr("sales_rem_btn_open_assistant", "Buka Chat Asli Assistant")}
                    </button>
                  </div>

                  <div className="w-full">
                    <AssistantReportCard
                      fullWidth
                      report={{
                        ...(lastSentReportPayload || reportPreview),
                        footer_note:
                          reportSchedule.custom_note ||
                          (lastSentReportPayload || reportPreview)?.footer_note ||
                          `Nilai Pipeline Aktif: ${formatIdrCurrency(metrics?.total_pipeline_value || 0)} · ${deals.length} total deal`,
                      }}
                    />
                  </div>
                </div>
              )}

              {/* 1. Pilih Penerima Report */}
              <div className="rounded-2xl border border-border bg-surface2/25 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-brand" />
                    <div>
                      <h3 className="text-sm font-bold text-ink">
                        {tr("sales_rem_sec_recipients", "1. Pilih Penerima Report")}
                      </h3>
                      <p className="text-[11px] text-sub">
                        {tr("sales_rem_sec_recipients_desc", "Pilih siapa saja yang menerima laporan ringkasan Sales Pipeline lewat Chat Asli Assistant & Notifikasi")}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={selectAllLeaders}
                      className="rounded-lg border border-brand/30 bg-brand/10 px-2.5 py-1 text-[11px] font-bold text-brand transition hover:bg-brand/15"
                    >
                      {tr("sales_rem_btn_select_leaders", "Pilih Semua Pimpinan")}
                    </button>
                    <button
                      type="button"
                      onClick={selectAllDirectory}
                      className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-sub transition hover:text-ink"
                    >
                      {tr("sales_rem_btn_select_all", "Pilih Semua")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setReportSchedule((prev) => ({ ...prev, recipient_ids: [] }))}
                      className="rounded-lg border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-sub transition hover:text-rose-600"
                    >
                      {tr("common_reset", "Reset")}
                    </button>
                  </div>
                </div>

                <div className="grid max-h-48 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                  {directory.map((u) => {
                    const checked = reportSchedule.recipient_ids.includes(u.user_id);
                    const isLeader = isLeaderOrManagerUser(u);
                    return (
                      <label
                        key={u.user_id}
                        className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 transition ${
                          checked
                            ? "border-brand bg-brand/5 text-ink"
                            : "border-border bg-surface text-sub hover:border-slate-300"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRecipient(u.user_id)}
                            className="h-3.5 w-3.5 rounded-sm border-border text-brand"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-ink">{u.name}</p>
                            <p className="truncate text-[10px] text-sub">
                              {u.job_title || u.department || u.email || "Workspace Member"}
                            </p>
                          </div>
                        </div>
                        {isLeader && (
                          <span className="shrink-0 rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/55 dark:text-amber-300">
                            {tr("sales_rem_leader_badge", "Pimpinan")}
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* 2. Isi Konten Report & Catatan Pengantar */}
              <div className="rounded-2xl border border-border bg-surface2/25 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  <h3 className="text-sm font-bold text-ink">
                    {tr("sales_rem_sec_report_content", "2. Rincian Informasi yang Disertakan dalam Report")}
                  </h3>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {[
                    {
                      key: "kpi_summary",
                      label: tr("sales_rem_sec_opt_kpi", "Ringkasan KPI, Total Pipeline & Kepatuhan Next Action"),
                    },
                    {
                      key: "bottlenecks",
                      label: tr("sales_rem_sec_opt_bottlenecks", "Daftar Deal Tertahan & Eskalasi"),
                    },
                    {
                      key: "legal_queue",
                      label: tr("sales_rem_sec_opt_legal", "Antrean Dokumen Legal NDA & PKS"),
                    },
                    {
                      key: "overdue_invoices",
                      label: tr("sales_rem_sec_opt_invoice", "Daftar Tagihan Invoice Terlambat"),
                    },
                    {
                      key: "client_lifecycle",
                      label: tr("sales_rem_sec_opt_lifecycle", "Siklus Klien Aktif, Upsell & Renewal"),
                    },
                  ].map((sec) => (
                    <label
                      key={sec.key}
                      className="flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-semibold text-ink"
                    >
                      <input
                        type="checkbox"
                        checked={reportSchedule.include_sections?.[sec.key] !== false}
                        onChange={() => toggleReportSection(sec.key)}
                        className="h-3.5 w-3.5 rounded-sm border-border text-brand"
                      />
                      <span>{sec.label}</span>
                    </label>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3 sm:items-end">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_rem_report_note_label", "Catatan Pengantar untuk Penerima")}
                    </label>
                    <input
                      type="text"
                      value={reportSchedule.custom_note || ""}
                      onChange={(e) =>
                        setReportSchedule((prev) => ({ ...prev, custom_note: e.target.value }))
                      }
                      placeholder={tr("sales_rem_report_note_ph", "Contoh: Mohon arahan untuk percepatan review NDA Bank Nusantara & penagihan Sinar Logistik")}
                      className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink outline-none focus:border-brand"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={sendingReport}
                    onClick={handleSendReportNow}
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white shadow-xs transition hover:bg-brand/90 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {sendingReport ? tr("sales_rem_sending_report", "Mengirim Report...") : tr("sales_rem_send_report_now", "Kirim Report Sekarang")}
                  </button>
                </div>
              </div>

              {/* 3. Jadwal Pengiriman Report Otomatis */}
              <div className="rounded-2xl border border-border bg-surface2/25 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CalendarClock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <div>
                      <h3 className="text-sm font-bold text-ink">
                        {tr("sales_rem_sec_auto_schedule", "3. Jadwal Pengiriman Report Otomatis ke Penerima Terpilih")}
                      </h3>
                      <p className="text-[11px] text-sub">
                        {tr("sales_rem_sec_auto_schedule_desc", "Asli Assistant akan mengirimkan laporan lengkap secara otomatis sesuai jadwal di bawah ini")}
                      </p>
                    </div>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-bold text-ink">
                    <input
                      type="checkbox"
                      checked={Boolean(reportSchedule.enabled)}
                      onChange={(e) =>
                        setReportSchedule((prev) => ({ ...prev, enabled: e.target.checked }))
                      }
                      className="h-4 w-4 rounded-sm border-border text-brand"
                    />
                    {tr("sales_rem_enable_auto_schedule", "Aktifkan Jadwal Otomatis")}
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_rem_report_freq_label", "Frekuensi Report Otomatis")}
                    </label>
                    <AppSelect
                      value={reportSchedule.frequency || "weekly"}
                      onValueChange={(v) =>
                        setReportSchedule((prev) => ({ ...prev, frequency: v }))
                      }
                      className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-ink"
                      options={[
                        { value: "daily", label: tr("sales_rem_freq_daily", "Harian") },
                        { value: "weekly", label: tr("sales_rem_freq_weekly", "Mingguan") },
                        { value: "monthly", label: tr("sales_rem_freq_monthly", "Bulanan") },
                      ]}
                    />
                  </div>

                  {reportSchedule.frequency === "weekly" && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-sub">
                        {tr("sales_rem_report_weekday_label", "Hari Pengiriman Mingguan")}
                      </label>
                      <AppSelect
                        value={String(reportSchedule.day_of_week ?? 1)}
                        onValueChange={(v) =>
                          setReportSchedule((prev) => ({ ...prev, day_of_week: Number(v) }))
                        }
                        className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-ink"
                        options={[
                          { value: "1", label: tr("sales_rem_weekday_1", "Setiap Hari Senin") },
                          { value: "2", label: tr("sales_rem_weekday_2", "Setiap Hari Selasa") },
                          { value: "3", label: tr("sales_rem_weekday_3", "Setiap Hari Rabu") },
                          { value: "4", label: tr("sales_rem_weekday_4", "Setiap Hari Kamis") },
                          { value: "5", label: tr("sales_rem_weekday_5", "Setiap Hari Jumat") },
                        ]}
                      />
                    </div>
                  )}

                  {reportSchedule.frequency === "monthly" && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-sub">
                        {tr("sales_rem_report_monthday_label", "Tanggal Pengiriman Bulanan")}
                      </label>
                      <AppSelect
                        value={String(reportSchedule.day_of_month ?? 1)}
                        onValueChange={(v) =>
                          setReportSchedule((prev) => ({ ...prev, day_of_month: Number(v) }))
                        }
                        className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-ink"
                        options={[
                          { value: "1", label: tr("sales_rem_monthday_1", "Tanggal 1 Setiap Bulan") },
                          { value: "5", label: tr("sales_rem_monthday_5", "Tanggal 5 Setiap Bulan") },
                          { value: "15", label: tr("sales_rem_monthday_15", "Tanggal 15 Setiap Bulan") },
                          { value: "25", label: tr("sales_rem_monthday_25", "Tanggal 25 Setiap Bulan") },
                        ]}
                      />
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_rem_report_time_label", "Jam Pengiriman")}
                    </label>
                    <AppSelect
                      value={reportSchedule.time_of_day || "09:00"}
                      onValueChange={(v) =>
                        setReportSchedule((prev) => ({ ...prev, time_of_day: v }))
                      }
                      className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-ink"
                      options={[
                        { value: "08:00", label: tr("sales_rem_time_0800", "08:00 Pagi") },
                        { value: "09:00", label: tr("sales_rem_time_0900", "09:00 Pagi") },
                        { value: "13:00", label: tr("sales_rem_time_1300", "13:00 Siang") },
                        { value: "16:00", label: tr("sales_rem_time_1600", "16:00 Sore") },
                        { value: "17:00", label: tr("sales_rem_time_1700", "17:00 Sore") },
                      ]}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === "jadwal" && (
            <div key="rem-tab-jadwal" data-tab-panel className="space-y-4 animate-tab-in">
              {/* 1. Lead & Proposal */}
              <div className="rounded-2xl border border-border bg-surface2/25 p-4">
                <div className="mb-3 flex items-center gap-2">
                  <Clock className="h-4 w-4 text-brand" />
                  <h3 className="text-sm font-bold text-ink">
                    {tr("sales_rem_sec1_title", "1. Pengingat Lead Baru & Proposal Terkirim")}
                  </h3>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_rem_lead_days_label", "Pengingat Lead Belum Membalas")}
                    </label>
                    <input
                      type="text"
                      value={leadDaysInput}
                      onChange={(e) => setLeadDaysInput(e.target.value)}
                      placeholder="2, 5, 10"
                      className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink focus:border-brand focus:outline-hidden"
                    />
                    <p className="mt-1 text-[11px] text-sub">
                      {tr("sales_rem_lead_days_hint", "Contoh: 2, 5, 10")}
                    </p>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_rem_nurture_after_label", "Pindah Otomatis ke Nurture Setelah")}
                    </label>
                    <input
                      type="number"
                      min={3}
                      max={90}
                      value={leadAutoNurtureDay}
                      onChange={(e) => setLeadAutoNurtureDay(e.target.value)}
                      className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink focus:border-brand focus:outline-hidden"
                    />
                    <p className="mt-1 text-[11px] text-sub">
                      {tr("sales_rem_nurture_after_hint", "Default H+10 jika lead belum merespons")}
                    </p>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_rem_proposal_days_label", "Follow-Up Proposal Terkirim")}
                    </label>
                    <input
                      type="text"
                      value={proposalDaysInput}
                      onChange={(e) => setProposalDaysInput(e.target.value)}
                      placeholder="3, 7"
                      className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink focus:border-brand focus:outline-hidden"
                    />
                    <p className="mt-1 text-[11px] text-sub">
                      {tr("sales_rem_proposal_days_hint", "Contoh: 3, 7")}
                    </p>
                  </div>
                </div>
              </div>

              {/* 2. Legal NDA & PKS */}
              <div className="rounded-2xl border border-border bg-surface2/25 p-4">
                <div className="mb-3 flex items-center gap-2">
                  <Scale className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  <h3 className="text-sm font-bold text-ink">
                    {tr("sales_rem_sec2_title", "2. Pengingat Dokumen Legal")}
                  </h3>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_rem_legal_interval_label", "Ingatkan Sales & Legal Setiap")}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={legalIntervalDays}
                      onChange={(e) => setLegalIntervalDays(e.target.value)}
                      className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink focus:border-brand focus:outline-hidden"
                    />
                    <p className="mt-1 text-[11px] text-sub">
                      {tr("sales_rem_legal_interval_hint", "Default setiap 3 hari selama draf belum ditandatangani")}
                    </p>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_rem_nda_escalate_label", "Eskalasi NDA ke Pimpinan Setelah")}
                    </label>
                    <input
                      type="number"
                      min={3}
                      max={60}
                      value={ndaEscalateDay}
                      onChange={(e) => setNdaEscalateDay(e.target.value)}
                      className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink focus:border-brand focus:outline-hidden"
                    />
                    <p className="mt-1 text-[11px] text-sub">
                      {tr("sales_rem_nda_escalate_hint", "Default H+10 otomatis info & buat task ke Pimpinan")}
                    </p>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_rem_pks_escalate_label", "Eskalasi PKS ke Pimpinan Setelah")}
                    </label>
                    <input
                      type="number"
                      min={3}
                      max={60}
                      value={pksEscalateDay}
                      onChange={(e) => setPksEscalateDay(e.target.value)}
                      className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink focus:border-brand focus:outline-hidden"
                    />
                    <p className="mt-1 text-[11px] text-sub">
                      {tr("sales_rem_pks_escalate_hint", "Default H+14 jika draf kontrak PKS masih tertahan")}
                    </p>
                  </div>
                </div>
              </div>

              {/* 3. Invoice & Penagihan */}
              <div className="rounded-2xl border border-border bg-surface2/25 p-4">
                <div className="mb-3 flex items-center gap-2">
                  <RupiahReceiptIcon size={16} className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  <h3 className="text-sm font-bold text-ink">
                    {tr("sales_rem_sec3_title", "3. Pengingat Tagihan Invoice")}
                  </h3>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_rem_inv_before_label", "Ingatkan Sebelum Jatuh Tempo")}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={invoiceBeforeDays}
                      onChange={(e) => setInvoiceBeforeDays(e.target.value)}
                      className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink focus:border-brand focus:outline-hidden"
                    />
                    <p className="mt-1 text-[11px] text-sub">{tr("sales_rem_inv_before_hint", "Default H-7 sebelum jatuh tempo")}</p>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_rem_inv_finance_label", "Telat Bayar → Info Finance")}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={invoiceFinanceDay}
                      onChange={(e) => setInvoiceFinanceDay(e.target.value)}
                      className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink focus:border-brand focus:outline-hidden"
                    />
                    <p className="mt-1 text-[11px] text-sub">{tr("sales_rem_inv_finance_hint", "Default H+3 ke tim Finance")}</p>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_rem_inv_sales_label", "Telat Bayar → Info Sales")}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={invoiceSalesDay}
                      onChange={(e) => setInvoiceSalesDay(e.target.value)}
                      className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink focus:border-brand focus:outline-hidden"
                    />
                    <p className="mt-1 text-[11px] text-sub">{tr("sales_rem_inv_sales_hint", "Default H+7 ke PIC Sales")}</p>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_rem_inv_manager_label", "Telat Bayar → Eskalasi Pimpinan")}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={90}
                      value={invoiceManagerDay}
                      onChange={(e) => setInvoiceManagerDay(e.target.value)}
                      className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink focus:border-brand focus:outline-hidden"
                    />
                    <p className="mt-1 text-[11px] text-sub">{tr("sales_rem_inv_manager_hint", "Default H+14 eskalasi ke Pimpinan")}</p>
                  </div>
                </div>
              </div>

              {/* 4. Siklus Klien Aktif & Cek Ulang Closed Lost */}
              <div className="rounded-2xl border border-border bg-surface2/25 p-4">
                <div className="mb-3 flex items-center gap-2">
                  <RefreshCw className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <h3 className="text-sm font-bold text-ink">
                    {tr("sales_rem_sec4_title", "4. Siklus Klien Aktif & Sapa Ulang")}
                  </h3>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_rem_checkin_label", "Sapa Rutin Klien Aktif")}
                    </label>
                    <input
                      type="number"
                      min={7}
                      max={180}
                      value={clientCheckinDays}
                      onChange={(e) => setClientCheckinDays(e.target.value)}
                      className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink focus:border-brand focus:outline-hidden"
                    />
                    <p className="mt-1 text-[11px] text-sub">{tr("sales_rem_checkin_hint", "Default siklus 30 hari")}</p>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_rem_upsell_label", "Tawarkan Upsell Layanan")}
                    </label>
                    <input
                      type="number"
                      min={14}
                      max={365}
                      value={clientUpsellDays}
                      onChange={(e) => setClientUpsellDays(e.target.value)}
                      className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink focus:border-brand focus:outline-hidden"
                    />
                    <p className="mt-1 text-[11px] text-sub">{tr("sales_rem_upsell_hint", "Default siklus 60 hari")}</p>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_rem_renewal_label", "Pengingat Kontrak Berakhir")}
                    </label>
                    <input
                      type="text"
                      value={clientRenewalInput}
                      onChange={(e) => setClientRenewalInput(e.target.value)}
                      placeholder="90, 60, 30"
                      className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink focus:border-brand focus:outline-hidden"
                    />
                    <p className="mt-1 text-[11px] text-sub">{tr("sales_rem_renewal_hint", "Default H-90, H-60, H-30")}</p>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {tr("sales_rem_lost_recheck_label", "Hubungi Ulang Deal Batal")}
                    </label>
                    <input
                      type="number"
                      min={14}
                      max={365}
                      value={closedLostRecheckDays}
                      onChange={(e) => setClosedLostRecheckDays(e.target.value)}
                      className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink focus:border-brand focus:outline-hidden"
                    />
                    <p className="mt-1 text-[11px] text-sub">{tr("sales_rem_lost_recheck_hint", "Default 90 hari setelah batal")}</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === "aging" && (
            <div key="rem-tab-aging" data-tab-panel className="space-y-4 animate-tab-in">
              <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 p-3.5 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
                {tr("sales_rem_aging_notice", "Apabila sebuah deal berada di proses yang sama melebihi batas hari di bawah ini, sistem otomatis menandainya sebagai Deal Tertahan dan mengirimkan pengingat ramah melalui Asli Assistant.")}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {localizedStages.filter((s) => s.key !== "closed_won" && s.key !== "closed_lost").map(
                  (st) => (
                    <div
                      key={st.key}
                      className="flex items-center justify-between rounded-2xl border border-border bg-surface2/20 px-4 py-2.5"
                    >
                      <div className="min-w-0 pr-3">
                        <div className="flex items-center gap-2">
                          <span className={`h-2 w-2 rounded-full ${st.dotClass}`} />
                          <p className="text-xs font-bold text-ink">{st.label}</p>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-sub">
                          {st.exitCriteria}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={180}
                          value={stageMaxDays[st.key] ?? st.defaultMaxDays}
                          onChange={(e) =>
                            setStageMaxDays((prev) => ({
                              ...prev,
                              [st.key]: Math.max(1, Number(e.target.value || st.defaultMaxDays)),
                            }))
                          }
                          className="h-8 w-16 rounded-xl border border-border bg-surface px-2 text-center text-xs font-bold text-ink tabular-nums focus:border-brand focus:outline-hidden"
                        />
                        <span className="text-xs font-semibold text-sub">{tr("common_day_unit", "hari")}</span>
                      </div>
                    </div>
                  )
                )}
              </div>
            </div>
          )}

          {tab === "otomasi" && (
            <div key="rem-tab-otomasi" data-tab-panel className="space-y-3 animate-tab-in">
              {[
                {
                  checked: sendAssistantDm,
                  onChange: setSendAssistantDm,
                  title: tr("sales_rem_auto_dm_title", "Pesan Pengingat Ramah dari Asli Assistant di Chat / DM"),
                  desc: tr("sales_rem_auto_dm_desc", "Asli Assistant akan mengirimkan pesan pengingat dengan bahasa sehari-hari yang mudah dipahami beserta kartu ringkasan deal."),
                },
                {
                  checked: sendInAppNotif,
                  onChange: setSendInAppNotif,
                  title: tr("sales_rem_auto_notif_title", "Notifikasi Lonceng & Popup Pengingat di Workspace"),
                  desc: tr("sales_rem_auto_notif_desc", "Menampilkan notifikasi instan di lonceng atas saat ada jadwal follow-up hari ini, dokumen legal tertahan, atau invoice jatuh tempo."),
                },
                {
                  checked: autoTaskNextAction,
                  onChange: setAutoTaskNextAction,
                  title: tr("sales_rem_auto_task_title", "Otomatis Buat / Perbarui Card Task dari Rencana Follow-Up"),
                  desc: tr("sales_rem_auto_task_desc", "Setiap kali Sales mengisi Next Action & tanggalnya, sistem otomatis memperbarui Card Task di papan khusus 'Sales Pipeline & Follow-Up' tanpa mengganggu papan divisi lain."),
                },
                {
                  checked: autoEscalateManager,
                  onChange: setAutoEscalateManager,
                  title: tr("sales_rem_auto_escalate_title", "Otomatis Buat Task Eskalasi ke Pimpinan Saat Deal Tertahan / Invoice Telat"),
                  desc: tr("sales_rem_auto_escalate_desc", "Saat NDA lewat H+10, deal macet parah, atau tagihan lewat jatuh tempo H+14, sistem otomatis membuat Card Task eskalasi untuk Pimpinan."),
                },
              ].map((item, idx) => (
                <label
                  key={idx}
                  className="flex cursor-pointer items-start gap-3.5 rounded-2xl border border-border bg-surface2/20 p-4 transition hover:bg-surface2/40"
                >
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={(e) => item.onChange(e.target.checked)}
                    className="mt-1 h-4 w-4 rounded-sm border-border text-brand focus:ring-brand"
                  />
                  <div>
                    <p className="text-xs font-bold text-ink">{item.title}</p>
                    <p className="mt-0.5 text-xs text-sub">{item.desc}</p>
                  </div>
                </label>
              ))}
            </div>
          )}
        </form>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface2/30 px-6 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRunNow}
              disabled={running}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 text-xs font-bold text-ink transition hover:bg-surface2 disabled:opacity-50"
            >
              <Bell className="h-3.5 w-3.5 text-brand" />
              {running ? tr("sales_rem_checking", "Memeriksa...") : tr("sales_rem_btn_check_now", "Cek Reminder Sekarang")}
            </button>
            {tab !== "report" && (
              <button
                type="button"
                onClick={() => setTab("report")}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-brand/25 bg-brand/10 px-3.5 text-xs font-bold text-brand transition hover:bg-brand/15"
              >
                <Send className="h-3.5 w-3.5" />
                {tr("sales_rem_btn_send_leader", "Kirim Laporan ke Pimpinan")}
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center rounded-xl border border-border bg-surface px-4 text-xs font-bold text-sub transition hover:text-ink"
            >
              {tr("common_cancel", "Batal")}
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-5 text-xs font-bold text-white shadow-xs transition hover:bg-brand/90 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              {saving ? tr("common_saving", "Menyimpan...") : tr("sales_rem_btn_save", "Simpan Pengaturan & Jadwal")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalContent, document.body) : modalContent;
}
