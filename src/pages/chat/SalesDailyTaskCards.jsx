import { memo, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  CalendarRange,
  Check,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Clock,
  FileBarChart2,
  FileDown,
  Mail,
  MessageCircle,
  Search,
  Send,
  Users,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { canAccessSalesPipeline } from "../../lib/orgLevels";
import { downloadSalesDailyTaskReportPDF } from "../../lib/printReport";
import { Avatar } from "../../components/common";
import { AppSelect } from "../../components/ui/select";
import {
  buildSalesMailtoUrl,
  buildSalesWhatsAppUrl,
  getLocalizedStageLabel,
} from "../../lib/salesUtils";

const LEADER_ROLE_RX =
  /(super_admin|workspace_admin|admin|manager|head|lead|director|vp|ceo|coo|cfo|cto|founder|supervisor|chief)/i;

/**
 * Opens the Sales Deal sidebar drawer directly in place without switching routes/menus.
 * Handled globally by Shell.jsx ("circle:open-sales-deal").
 */
function openSalesDealSidebarInline(dealId) {
  if (!dealId) return;
  window.dispatchEvent(
    new CustomEvent("circle:open-sales-deal", {
      detail: { dealId, tab: "utama" },
    })
  );
}

function formatWibTime(iso) {
  if (!iso) return "";
  try {
    return (
      new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date(iso)) + " WIB"
    );
  } catch {
    return "";
  }
}

function computeClientStats(items = []) {
  const list = Array.isArray(items) ? items : [];
  const total = list.length;
  const contacted = list.filter((it) => it.contacted).length;
  const respondedYes = list.filter((it) => it.responded === "yes").length;
  const respondedNo = list.filter((it) => it.responded === "no").length;
  const uncontacted = total - contacted;
  const progressPercent = total > 0 ? Math.round((contacted / total) * 100) : 0;
  return {
    total,
    contacted,
    uncontacted,
    responded_yes: respondedYes,
    responded_no: respondedNo,
    progress_percent: progressPercent,
  };
}

/**
 * Interactive editable Daily Task Card sent in the Sales creator's personal DM.
 * Clicking WhatsApp/Email opens the channel and immediately advances client progress to 100%,
 * syncing status, response, and notes directly back to Sales Pipeline & linked Follow-Up Tasks.
 */
export const SalesDailyTaskCard = memo(function SalesDailyTaskCard({ m }) {
  const { me, t } = useApp();

  const [task, setTask] = useState(() => m?.sales_daily_task || null);
  const [noteDrafts, setNoteDrafts] = useState({});
  const [savingDealId, setSavingDealId] = useState(null);
  const [savedNoticeDealId, setSavedNoticeDealId] = useState(null);
  const [sendingSummary, setSendingSummary] = useState(false);

  // Sync live updates pushed from server (WebSocket message:update or quick-followup sync)
  useEffect(() => {
    if (!m?.sales_daily_task) return;
    setTask(m.sales_daily_task);
    setNoteDrafts((prev) => {
      const next = { ...prev };
      for (const it of m.sales_daily_task.items || []) {
        if (next[it.deal_id] === undefined) {
          next[it.deal_id] = it.notes || "";
        }
      }
      return next;
    });
  }, [m?.sales_daily_task]);

  const items = useMemo(() => (Array.isArray(task?.items) ? task.items : []), [task?.items]);
  const stats = useMemo(() => computeClientStats(items), [items]);
  const canEdit = useMemo(() => {
    if (!me?.user_id || !task) return false;
    const isAdmin = ["super_admin", "workspace_admin"].includes(String(me.role || ""));
    return isAdmin || task.created_by === me.user_id;
  }, [me?.user_id, me?.role, task]);

  if (!task) return null;

  const patchItem = async (dealId, patchPayload, { optimisticPatch = null, silentToast = false } = {}) => {
    if (!canEdit) return;
    if (optimisticPatch) {
      setTask((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          items: (prev.items || []).map((it) =>
            it.deal_id === dealId ? { ...it, ...optimisticPatch } : it
          ),
        };
      });
    }

    setSavingDealId(dealId);
    try {
      const { data } = await api.patch(
        `/sales/daily-tasks/${encodeURIComponent(task.id)}/items/${encodeURIComponent(dealId)}`,
        patchPayload
      );
      if (data?.task) {
        setTask(data.task);
        const updatedItem = (data.task.items || []).find((it) => it.deal_id === dealId);
        if (updatedItem) {
          setNoteDrafts((prev) => ({ ...prev, [dealId]: updatedItem.notes || "" }));
        }
      }
      setSavedNoticeDealId(dealId);
      setTimeout(() => {
        setSavedNoticeDealId((cur) => (cur === dealId ? null : cur));
      }, 2200);
    } catch (err) {
      if (!silentToast) {
        toast.error(err?.response?.data?.detail || "Gagal memperbarui status follow-up.");
      }
    } finally {
      setSavingDealId((cur) => (cur === dealId ? null : cur));
    }
  };

  const handleContactChannel = (item, channel) => {
    if (!canEdit) return;
    const nowIso = new Date().toISOString();
    patchItem(
      item.deal_id,
      { contacted: true, contact_channel: channel },
      {
        optimisticPatch: {
          contacted: true,
          contact_channel: channel,
          contacted_at: nowIso,
        },
      }
    );
  };

  const handleResponseChange = (item, rawValue) => {
    const val = rawValue === "" ? null : rawValue;
    patchItem(
      item.deal_id,
      { responded: val },
      {
        optimisticPatch: {
          responded: val,
          contacted: val ? true : item.contacted,
        },
      }
    );
  };

  const handleNotesCommit = (item) => {
    const draft = noteDrafts[item.deal_id] ?? item.notes ?? "";
    if (draft === (item.notes || "")) return;
    patchItem(
      item.deal_id,
      { notes: draft },
      {
        optimisticPatch: { notes: draft },
      }
    );
  };

  const handleSendSummaryNow = async () => {
    if (!canEdit || sendingSummary) return;
    setSendingSummary(true);
    try {
      const { data } = await api.post(
        `/sales/daily-tasks/${encodeURIComponent(task.id)}/send-summary`
      );
      if (data?.task) setTask(data.task);
      toast.success(
        `Ringkasan Daily Task terkirim ke ${(task.recipient_names || []).join(", ") || "atasan"}.`
      );
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Gagal mengirim ringkasan ke atasan.");
    } finally {
      setSendingSummary(false);
    }
  };

  const senderName = me?.name || task.created_by_name || "Tim Sales";
  const recipientsLabel =
    Array.isArray(task.recipient_names) && task.recipient_names.length > 0
      ? task.recipient_names.join(", ")
      : "Atasan";

  return (
    <div
      className="w-full max-w-[580px] min-w-0 overflow-hidden rounded-2xl border border-border bg-surface text-ink"
      data-testid={`sales-daily-task-card-${task.id}`}
    >
      {/* Header + Live Overall Progress */}
      <div className="px-4 py-3.5 border-b border-border space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
              <ClipboardCheck className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h4 className="text-sm font-bold text-ink leading-snug">
                Daily Task Follow-Up
              </h4>
              <p className="text-[11px] text-sub truncate mt-0.5">
                {task.date_label || task.task_date} · Atasan: {recipientsLabel}
              </p>
            </div>
          </div>

          <span className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 text-[11px] font-medium text-sub tabular-nums">
            <Clock className="h-3 w-3 text-brand" />
            {task.summary_sent_at
              ? `Terkirim ${formatWibTime(task.summary_sent_at)}`
              : `Auto ${task.auto_send_time || "17:00"} WIB`}
          </span>
        </div>

        {/* Overall Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-sub">Progres Kontak Hari Ini</span>
            <span className="font-bold text-ink tabular-nums">
              {stats.contacted}/{stats.total} klien · {stats.progress_percent}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-surface2">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                stats.progress_percent >= 100 ? "bg-emerald-500" : "bg-brand"
              }`}
              style={{ width: `${stats.progress_percent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Hairline-divided Client Rows */}
      <div className="divide-y divide-border/70">
        {items.map((item) => {
          const waUrl = buildSalesWhatsAppUrl(item, senderName, t);
          const mailUrl = buildSalesMailtoUrl(item, senderName, t);
          const stageLabel = getLocalizedStageLabel(item.stage, t);
          const noteVal = noteDrafts[item.deal_id] ?? item.notes ?? "";
          const isSaving = savingDealId === item.deal_id;
          const isSaved = savedNoticeDealId === item.deal_id;
          const channelText =
            item.contact_channel === "whatsapp"
              ? "WhatsApp"
              : item.contact_channel === "email"
              ? "Email"
              : item.contact_channel === "pipeline_followup"
              ? "Sales Pipeline"
              : null;

          return (
            <div key={item.deal_id} className="px-4 py-3 space-y-2.5">
              {/* Row Top: Client Identity + Per-client 0%/100% */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  {item.contacted ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Circle className="mt-0.5 h-4 w-4 shrink-0 text-sub/50" />
                  )}
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => openSalesDealSidebarInline(item.deal_id)}
                      className="group/link inline-flex items-center gap-1 text-left text-xs font-bold text-ink hover:text-brand cursor-pointer"
                      title="Buka sidebar detail deal"
                    >
                      <span className="truncate">{item.company_name}</span>
                      <ArrowUpRight className="h-3 w-3 shrink-0 opacity-60 group-hover/link:opacity-100" />
                    </button>
                    <p className="text-[11px] text-sub leading-snug mt-0.5">
                      {item.client_pic_name || "PIC belum diisi"} · {stageLabel}
                      {item.linked_task_number && (
                        <span className="tabular-nums">
                          {" "}
                          · {item.linked_task_number}
                          {typeof item.linked_task_progress === "number"
                            ? ` (${item.linked_task_progress}%)`
                            : ""}
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <span
                  className={`shrink-0 text-xs font-bold tabular-nums ${
                    item.contacted
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-sub"
                  }`}
                >
                  {item.contacted ? "100%" : "0%"}
                </span>
              </div>

              {/* Contact Buttons + Contacted Timestamp */}
              <div className="pl-6 flex flex-wrap items-center gap-2">
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => handleContactChannel(item, "whatsapp")}
                  className={`inline-flex h-7 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold transition ${
                    item.contact_channel === "whatsapp"
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "border-border bg-surface text-ink hover:bg-surface2"
                  }`}
                  title={
                    item.client_pic_phone
                      ? `Hubungi ${item.client_pic_phone} via WhatsApp Web`
                      : "Buka WhatsApp Web dengan draf pesan follow-up"
                  }
                >
                  <MessageCircle className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>WhatsApp</span>
                </a>

                <a
                  href={mailUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => handleContactChannel(item, "email")}
                  className={`inline-flex h-7 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold transition ${
                    item.contact_channel === "email"
                      ? "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                      : "border-border bg-surface text-ink hover:bg-surface2"
                  }`}
                  title={
                    item.client_pic_email
                      ? `Kirim email ke ${item.client_pic_email}`
                      : "Buka aplikasi email dengan draf pesan follow-up"
                  }
                >
                  <Mail className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>Email</span>
                </a>

                {item.contacted && (
                  <span className="text-[11px] text-sub tabular-nums">
                    Dikontak{channelText ? ` via ${channelText}` : ""}
                    {item.contacted_at ? ` · ${formatWibTime(item.contacted_at)}` : ""}
                  </span>
                )}
              </div>

              {/* Inline Editable Response Dropdown + Optional Notes once contacted */}
              {item.contacted && (
                <div className="pl-6 pt-1 space-y-2">
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <label
                      htmlFor={`sdt-resp-${task.id}-${item.deal_id}`}
                      className="text-[11px] font-semibold text-sub shrink-0 whitespace-nowrap"
                    >
                      Apakah client merespon?
                    </label>
                    <AppSelect
                      id={`sdt-resp-${task.id}-${item.deal_id}`}
                      value={item.responded || ""}
                      disabled={!canEdit}
                      onValueChange={(val) => handleResponseChange(item, val)}
                      className="h-8 w-52 shrink-0 px-3 text-xs"
                      options={[
                        { value: "", label: "Belum diisi" },
                        { value: "yes", label: "Ya — Client merespon" },
                        { value: "no", label: "Tidak — Belum merespon" },
                      ]}
                    />
                    {(isSaving || isSaved) && (
                      <span className="text-[11px] whitespace-nowrap text-emerald-600 dark:text-emerald-400">
                        {isSaving ? "Menyimpan..." : "Tersimpan · Tersinkron"}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={noteVal}
                      disabled={!canEdit}
                      onChange={(e) =>
                        setNoteDrafts((prev) => ({
                          ...prev,
                          [item.deal_id]: e.target.value,
                        }))
                      }
                      onBlur={() => handleNotesCommit(item)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          e.currentTarget.blur();
                        }
                      }}
                      placeholder="Tambahkan catatan opsional (hasil respon / tindak lanjut)..."
                      className="h-8 flex-1 rounded-full border border-border bg-surface2/40 px-3 text-[11px] text-ink placeholder:text-sub outline-none transition focus:border-brand focus:bg-surface disabled:opacity-60"
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer: Sync assurance + Manual Send Summary Button */}
      <div className="flex items-center justify-between gap-3 border-t border-border bg-surface2/40 px-4 py-3">
        <span className="min-w-0 flex-1 truncate text-[11px] text-sub">
          Tersinkron otomatis ke Sales Pipeline & Card Tugas.
        </span>
        {canEdit && (
          <button
            type="button"
            disabled={sendingSummary}
            onClick={handleSendSummaryNow}
            data-testid={`sales-daily-task-send-summary-${task.id}`}
            className="inline-flex h-8 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full bg-brand px-3.5 text-[11px] font-bold text-white transition hover:bg-brand/90 disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5 shrink-0" />
            <span>
              {sendingSummary
                ? "Mengirim..."
                : task.summary_sent_at
                ? "Kirim Ulang Ringkasan"
                : "Kirim Ringkasan ke Atasan"}
            </span>
          </button>
        )}
      </div>
    </div>
  );
});

/**
 * Executive Interactive Summary Card dispatched automatically at 17:00 WIB (or manually)
 * directly from the sender to selected Supervisor(s) / Atasan in DM.
 */
export const SalesDailyTaskSummaryCard = memo(function SalesDailyTaskSummaryCard({ m }) {
  const { ws } = useApp();
  const summary = m?.sales_daily_task_summary;
  const [activeFilter, setActiveFilter] = useState("all"); // "all" | "yes" | "no" | "uncontacted"
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const items = useMemo(
    () => (Array.isArray(summary?.items) ? summary.items : []),
    [summary?.items]
  );

  const stats = useMemo(
    () => summary?.stats || computeClientStats(items),
    [summary?.stats, items]
  );

  const filteredItems = useMemo(() => {
    return items.filter((it) => {
      if (activeFilter === "yes") return it.responded === "yes";
      if (activeFilter === "no") return it.responded === "no";
      if (activeFilter === "uncontacted") return !it.contacted;
      return true;
    });
  }, [items, activeFilter]);

  if (!summary) return null;

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      await downloadSalesDailyTaskReportPDF(summary, {
        workspaceName: ws?.brand_name || ws?.name || "aslispace",
      });
      toast.success("Laporan Daily Task berhasil diunduh (PDF).");
    } catch (err) {
      toast.error(err?.message || "Gagal membuat file PDF laporan.");
    } finally {
      setDownloadingPdf(false);
    }
  };

  const filterTabs = [
    { key: "all", label: `Semua (${stats.total})` },
    { key: "yes", label: `Merespon (${stats.responded_yes})` },
    { key: "no", label: `Tidak Merespon (${stats.responded_no})` },
    { key: "uncontacted", label: `Belum Dikontak (${stats.uncontacted})` },
  ];

  return (
    <div
      className="w-full max-w-[600px] min-w-0 overflow-hidden rounded-2xl border border-border bg-surface text-ink"
      data-testid={`sales-daily-task-summary-card-${summary.task_id}`}
    >
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-border space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
              <FileBarChart2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-brand">
                Ringkasan Daily Task ·{" "}
                {summary.dispatch_mode === "auto_1700" ? "Otomatis 17:00 WIB" : "Laporan Langsung"}
              </p>
              <h4 className="text-sm font-bold text-ink leading-snug mt-0.5">
                {summary.sales_name}
                {summary.sales_role ? (
                  <span className="font-normal text-sub"> · {summary.sales_role}</span>
                ) : null}
              </h4>
              <p className="text-[11px] text-sub tabular-nums mt-0.5">
                {summary.date_label || summary.task_date} · Dikirim {summary.sent_time_wib}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloadingPdf}
            data-testid={`sales-daily-task-summary-pdf-btn-${summary.task_id}`}
            className="shrink-0 whitespace-nowrap inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-[11px] font-semibold text-ink transition hover:bg-surface2 disabled:opacity-50 cursor-pointer"
          >
            <FileDown className="h-3.5 w-3.5 text-brand shrink-0" />
            <span>{downloadingPdf ? "Menyiapkan..." : "Download PDF"}</span>
          </button>
        </div>

        {/* Executive Narrative */}
        <p className="text-xs leading-relaxed text-ink/90">{summary.narrative}</p>
        {summary.priority_highlight && (
          <p className="text-[11px] leading-relaxed text-sub">
            <span className="font-semibold text-ink">Sorotan Respon:</span>{" "}
            {summary.priority_highlight}
          </p>
        )}
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border border-b border-border bg-surface2/30">
        <div className="px-3.5 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-sub">
            Total Klien
          </p>
          <p className="mt-0.5 text-base font-bold text-ink tabular-nums">{stats.total}</p>
        </div>
        <div className="px-3.5 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-sub">
            Sudah Dikontak
          </p>
          <p className="mt-0.5 text-base font-bold text-brand tabular-nums">
            {stats.contacted}{" "}
            <span className="text-[11px] font-semibold text-sub">
              ({stats.progress_percent}%)
            </span>
          </p>
        </div>
        <div className="px-3.5 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-sub">
            Merespon
          </p>
          <p className="mt-0.5 text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {stats.responded_yes}
          </p>
        </div>
        <div className="px-3.5 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-sub">
            Tidak Merespon
          </p>
          <p className="mt-0.5 text-base font-bold text-rose-600 dark:text-rose-400 tabular-nums">
            {stats.responded_no}
          </p>
        </div>
      </div>

      {/* Interactive Filter Tabs */}
      <div className="px-4 py-2.5 border-b border-border flex flex-wrap items-center gap-1.5 bg-surface">
        {filterTabs.map((tab) => {
          const active = activeFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveFilter(tab.key)}
              className={`whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer tabular-nums ${
                active
                  ? "bg-brand text-white"
                  : "bg-surface2/70 text-sub hover:text-ink"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Detailed Client List */}
      <div className="divide-y divide-border/70 max-h-80 overflow-y-auto">
        {filteredItems.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-sub">
            Tidak ada klien pada kategori filter ini.
          </div>
        ) : (
          filteredItems.map((it) => {
            const statusMeta = !it.contacted
              ? {
                  label: "Belum Dikontak",
                  color: "text-sub",
                  Icon: Circle,
                }
              : it.responded === "yes"
              ? {
                  label: "Merespon",
                  color: "text-emerald-600 dark:text-emerald-400",
                  Icon: CheckCircle2,
                }
              : it.responded === "no"
              ? {
                  label: "Tidak Merespon",
                  color: "text-rose-600 dark:text-rose-400",
                  Icon: XCircle,
                }
              : {
                  label: "Menunggu Respon",
                  color: "text-amber-600 dark:text-amber-400",
                  Icon: Clock,
                };
            const StatusIcon = statusMeta.Icon;
            const chLabel =
              it.contact_channel === "whatsapp"
                ? "WhatsApp"
                : it.contact_channel === "email"
                ? "Email"
                : it.contact_channel === "pipeline_followup"
                ? "Sales Pipeline"
                : null;

            return (
              <div
                key={it.deal_id}
                className="px-4 py-3 flex items-start justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-xs font-bold text-ink">{it.company_name}</span>
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold ${statusMeta.color}`}
                    >
                      <StatusIcon className="h-3.5 w-3.5 shrink-0" />
                      {statusMeta.label}
                    </span>
                  </div>

                  <p className="text-[11px] text-sub tabular-nums">
                    {it.client_pic_name || "PIC belum diisi"} · {it.stage_label || it.stage}
                    {chLabel ? ` · ${chLabel}` : ""}
                    {it.contacted_time_wib ? ` ${it.contacted_time_wib}` : ""}
                    {it.linked_task_number
                      ? ` · ${it.linked_task_number}${
                          typeof it.linked_task_progress === "number"
                            ? ` (${it.linked_task_progress}%)`
                            : ""
                        }`
                      : ""}
                  </p>

                  {it.notes && (
                    <p className="text-[11px] text-ink/85 leading-snug">
                      Catatan: {it.notes}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => openSalesDealSidebarInline(it.deal_id)}
                  className="shrink-0 whitespace-nowrap inline-flex h-7 items-center gap-1 rounded-full border border-border bg-surface px-2.5 text-[11px] font-semibold text-ink transition hover:bg-surface2 cursor-pointer"
                >
                  <span>Buka Deal</span>
                  <ArrowUpRight className="h-3 w-3 text-brand" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
});

/**
 * Automatic Friday 10:00 WIB Weekly Recap Card (Senin–Kamis approached clients)
 * sent to each PIC, with an inline selectable "Laporkan ke Atasan" picker.
 */
export const SalesWeeklyRecapCard = memo(function SalesWeeklyRecapCard({ m }) {
  const { me, ws, users = [] } = useApp();
  const [recap, setRecap] = useState(() => m?.sales_weekly_recap || null);
  const [activeFilter, setActiveFilter] = useState("all"); // "all" | "yes" | "no" | "pending"
  const [pickerOpen, setPickerOpen] = useState(false);
  const [recipientQuery, setRecipientQuery] = useState("");
  const [selectedRecipientIds, setSelectedRecipientIds] = useState([]);
  const [reportNote, setReportNote] = useState("");
  const [sendingReport, setSendingReport] = useState(false);

  useEffect(() => {
    if (m?.sales_weekly_recap) setRecap(m.sales_weekly_recap);
  }, [m?.sales_weekly_recap]);

  const items = useMemo(() => (Array.isArray(recap?.items) ? recap.items : []), [recap?.items]);
  const stats = useMemo(
    () =>
      recap?.stats || {
        unique_clients: items.length,
        total_followups: items.length,
        responded_yes: items.filter((i) => i.responded === "yes").length,
        responded_no: items.filter((i) => i.responded === "no").length,
        awaiting_response: items.filter((i) => !i.responded).length,
        response_rate: 0,
        by_day: { senin: 0, selasa: 0, rabu: 0, kamis: 0 },
      },
    [recap?.stats, items]
  );

  const canReport = useMemo(() => {
    if (!me?.user_id || !recap) return false;
    const isAdmin = ["super_admin", "workspace_admin"].includes(String(me.role || ""));
    return isAdmin || recap.pic_user_id === me.user_id;
  }, [me?.user_id, me?.role, recap]);

  const candidateRecipients = useMemo(() => {
    const defaults = Array.isArray(recap?.default_recipient_ids) ? recap.default_recipient_ids : [];
    const list = (Array.isArray(users) ? users : []).filter((u) => {
      if (!u || !u.user_id || u.is_bot || u.role === "assistant") return false;
      if (
        u.status === "deleted" ||
        u.status === "inactive" ||
        u.status === "rejected" ||
        u.status === "pending"
      ) {
        return false;
      }
      return canAccessSalesPipeline(u, ws);
    });
    const score = (u) => {
      let s = 0;
      if (defaults.includes(u.user_id)) s += 5;
      if (LEADER_ROLE_RX.test(`${u.role || ""} ${u.job_title || ""} ${u.org_level || ""}`)) s += 3;
      if (me?.user_id && u.user_id === me.user_id) s -= 6;
      return s;
    };
    return [...list].sort((a, b) => {
      const diff = score(b) - score(a);
      return diff !== 0 ? diff : String(a.name || "").localeCompare(String(b.name || ""));
    });
  }, [users, ws, recap?.default_recipient_ids, me?.user_id]);

  const filteredRecipients = useMemo(() => {
    const q = recipientQuery.trim().toLowerCase();
    if (!q) return candidateRecipients;
    return candidateRecipients.filter((u) =>
      `${u.name || ""} ${u.job_title || ""} ${u.department || ""}`.toLowerCase().includes(q)
    );
  }, [candidateRecipients, recipientQuery]);

  const filteredItems = useMemo(() => {
    return items.filter((it) => {
      if (activeFilter === "yes") return it.responded === "yes";
      if (activeFilter === "no") return it.responded === "no";
      if (activeFilter === "pending") return !it.responded;
      return true;
    });
  }, [items, activeFilter]);

  if (!recap) return null;

  const toggleRecipient = (uid) => {
    setSelectedRecipientIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSendWeeklyReport = async () => {
    if (!canReport || sendingReport) return;
    if (selectedRecipientIds.length === 0) {
      toast.error("Pilih minimal 1 atasan penerima laporan mingguan.");
      return;
    }
    setSendingReport(true);
    try {
      const { data } = await api.post(
        `/sales/daily-tasks/weekly-recaps/${encodeURIComponent(recap.id)}/report`,
        {
          recipient_ids: selectedRecipientIds,
          note: reportNote.trim(),
        }
      );
      if (data?.recap) setRecap(data.recap);
      setPickerOpen(false);
      toast.success(
        `Rekap mingguan terkirim ke ${(data?.recipient_names || []).join(", ") || "atasan"}.`
      );
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Gagal mengirim rekap mingguan ke atasan.");
    } finally {
      setSendingReport(false);
    }
  };

  const byDay = stats.by_day || { senin: 0, selasa: 0, rabu: 0, kamis: 0 };
  const filterTabs = [
    { key: "all", label: `Semua (${stats.unique_clients})` },
    { key: "yes", label: `Merespon (${stats.responded_yes})` },
    { key: "no", label: `Tidak Merespon (${stats.responded_no})` },
    { key: "pending", label: `Menunggu (${stats.awaiting_response})` },
  ];

  return (
    <div
      className="w-full max-w-[600px] min-w-0 overflow-hidden rounded-2xl border border-border bg-surface text-ink"
      data-testid={`sales-weekly-recap-card-${recap.id}`}
    >
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-border space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
              <CalendarRange className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-brand">
                Rekap Mingguan Daily Task · Otomatis Jumat 10:00 WIB
              </p>
              <h4 className="text-sm font-bold text-ink leading-snug mt-0.5">
                Klien Di-Approach (Senin–Kamis)
              </h4>
              <p className="text-[11px] text-sub tabular-nums mt-0.5">
                {recap.week_range_label}
              </p>
            </div>
          </div>
        </div>
        <p className="text-[11px] text-sub tabular-nums">
          Aktivitas per hari: Senin {byDay.senin} · Selasa {byDay.selasa} · Rabu {byDay.rabu} · Kamis {byDay.kamis}
        </p>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border border-b border-border bg-surface2/30">
        <div className="px-3.5 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-sub">
            Klien Approach
          </p>
          <p className="mt-0.5 text-base font-bold text-ink tabular-nums">
            {stats.unique_clients}
          </p>
        </div>
        <div className="px-3.5 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-sub">
            Total Follow-Up
          </p>
          <p className="mt-0.5 text-base font-bold text-brand tabular-nums">
            {stats.total_followups}
          </p>
        </div>
        <div className="px-3.5 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-sub">
            Merespon
          </p>
          <p className="mt-0.5 text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {stats.responded_yes}
          </p>
        </div>
        <div className="px-3.5 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-sub">
            Tidak Merespon
          </p>
          <p className="mt-0.5 text-base font-bold text-rose-600 dark:text-rose-400 tabular-nums">
            {stats.responded_no}
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="px-4 py-2.5 border-b border-border flex flex-wrap items-center gap-1.5 bg-surface">
        {filterTabs.map((tab) => {
          const active = activeFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveFilter(tab.key)}
              className={`whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer tabular-nums ${
                active
                  ? "bg-brand text-white"
                  : "bg-surface2/70 text-sub hover:text-ink"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Client List */}
      <div className="divide-y divide-border/70 max-h-72 overflow-y-auto">
        {filteredItems.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-sub">
            Tidak ada klien pada kategori filter ini.
          </div>
        ) : (
          filteredItems.map((it) => {
            const statusMeta =
              it.responded === "yes"
                ? { label: "Merespon", color: "text-emerald-600 dark:text-emerald-400", Icon: CheckCircle2 }
                : it.responded === "no"
                ? { label: "Tidak Merespon", color: "text-rose-600 dark:text-rose-400", Icon: XCircle }
                : { label: "Menunggu Respon", color: "text-amber-600 dark:text-amber-400", Icon: Clock };
            const StatusIcon = statusMeta.Icon;
            const daysText = Array.isArray(it.days_touched) ? it.days_touched.join(", ") : "";

            return (
              <div
                key={it.deal_id}
                className="px-4 py-3 flex items-start justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-xs font-bold text-ink">{it.company_name}</span>
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold ${statusMeta.color}`}
                    >
                      <StatusIcon className="h-3.5 w-3.5 shrink-0" />
                      {statusMeta.label}
                    </span>
                  </div>
                  <p className="text-[11px] text-sub tabular-nums">
                    {it.client_pic_name || "PIC belum diisi"} · {it.stage_label || it.stage}
                    {daysText ? ` · ${daysText}` : ""}
                    {it.touch_count > 1 ? ` (${it.touch_count}x)` : ""}
                    {it.linked_task_number
                      ? ` · ${it.linked_task_number}${
                          typeof it.linked_task_progress === "number"
                            ? ` (${it.linked_task_progress}%)`
                            : ""
                        }`
                      : ""}
                  </p>
                  {it.notes && (
                    <p className="text-[11px] text-ink/85 leading-snug">
                      Catatan: {it.notes}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => openSalesDealSidebarInline(it.deal_id)}
                  className="shrink-0 whitespace-nowrap inline-flex h-7 items-center gap-1 rounded-full border border-border bg-surface px-2.5 text-[11px] font-semibold text-ink transition hover:bg-surface2 cursor-pointer"
                >
                  <span>Buka Deal</span>
                  <ArrowUpRight className="h-3 w-3 text-brand" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Expandable Supervisor Picker for Reporting */}
      {pickerOpen && canReport && (
        <div className="border-t border-border bg-surface px-4 py-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink">
              Pilih Atasan Penerima Laporan
            </span>
            <span className="text-[11px] font-semibold text-brand tabular-nums">
              {selectedRecipientIds.length} dipilih
            </span>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-sub" />
            <input
              type="text"
              value={recipientQuery}
              onChange={(e) => setRecipientQuery(e.target.value)}
              placeholder="Cari nama atasan atau manager..."
              className="h-8 w-full rounded-full border border-border bg-surface2/40 pl-8 pr-3 text-xs text-ink placeholder:text-sub outline-none focus:border-brand focus:bg-surface"
            />
          </div>

          <div className="max-h-36 overflow-y-auto rounded-xl border border-border bg-surface divide-y divide-border/70">
            {filteredRecipients.length === 0 ? (
              <div className="px-3 py-4 text-center text-[11px] text-sub">
                Tidak ada anggota ditemukan.
              </div>
            ) : (
              filteredRecipients.map((u) => {
                const checked = selectedRecipientIds.includes(u.user_id);
                const sub = [u.job_title, u.department].filter(Boolean).join(" · ");
                return (
                  <button
                    key={u.user_id}
                    type="button"
                    onClick={() => toggleRecipient(u.user_id)}
                    className={`flex w-full items-center gap-2.5 px-3 py-2 text-left transition cursor-pointer ${
                      checked ? "bg-brand/[0.06]" : "hover:bg-surface2/60"
                    }`}
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                        checked
                          ? "border-brand bg-brand text-white"
                          : "border-border bg-surface text-transparent"
                      }`}
                    >
                      <Check className="h-3 w-3 stroke-[3]" />
                    </span>
                    <Avatar user={u} size={22} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-ink">{u.name}</p>
                      {sub && <p className="truncate text-[10.5px] text-sub">{sub}</p>}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <input
            type="text"
            value={reportNote}
            onChange={(e) => setReportNote(e.target.value)}
            placeholder="Tambahkan catatan ringkas untuk atasan (opsional)..."
            className="h-8 w-full rounded-full border border-border bg-surface2/40 px-3 text-xs text-ink placeholder:text-sub outline-none focus:border-brand focus:bg-surface"
          />

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setPickerOpen(false)}
              className="inline-flex h-8 shrink-0 whitespace-nowrap items-center justify-center rounded-full border border-border bg-surface px-3.5 text-[11px] font-semibold text-ink transition hover:bg-surface2 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={sendingReport || selectedRecipientIds.length === 0}
              onClick={handleSendWeeklyReport}
              data-testid={`sales-weekly-recap-confirm-report-${recap.id}`}
              className="inline-flex h-8 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full bg-brand px-4 text-[11px] font-bold text-white transition hover:bg-brand/90 disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5 shrink-0" />
              <span>
                {sendingReport
                  ? "Mengirim..."
                  : `Kirim ke Atasan (${selectedRecipientIds.length})`}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="flex items-center justify-between gap-3 border-t border-border bg-surface2/40 px-4 py-3">
        <span className="min-w-0 flex-1 truncate text-[11px] text-sub tabular-nums">
          {recap.reported_at
            ? `Dilaporkan ke ${(recap.reported_recipient_names || []).join(", ")} · ${
                recap.reported_time_wib || formatWibTime(recap.reported_at)
              }`
            : "Siap dilaporkan ke atasan pilihan Anda."}
        </span>
        {canReport && !pickerOpen && (
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            data-testid={`sales-weekly-recap-report-btn-${recap.id}`}
            className="inline-flex h-8 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full bg-brand px-3.5 text-[11px] font-bold text-white transition hover:bg-brand/90 cursor-pointer"
          >
            <Users className="h-3.5 w-3.5 shrink-0" />
            <span>{recap.reported_at ? "Laporkan Lagi" : "Report ke Atasan"}</span>
          </button>
        )}
      </div>
    </div>
  );
});

/**
 * Executive Weekly Recap Report Card delivered to selected Supervisor(s)
 * when a PIC submits their Friday Mon–Thu weekly recap.
 */
export const SalesWeeklyRecapReportCard = memo(function SalesWeeklyRecapReportCard({ m }) {
  const report = m?.sales_weekly_recap_report;
  const [activeFilter, setActiveFilter] = useState("all");

  const items = useMemo(() => (Array.isArray(report?.items) ? report.items : []), [report?.items]);
  const stats = useMemo(
    () =>
      report?.stats || {
        unique_clients: items.length,
        total_followups: items.length,
        responded_yes: items.filter((i) => i.responded === "yes").length,
        responded_no: items.filter((i) => i.responded === "no").length,
        awaiting_response: items.filter((i) => !i.responded).length,
        response_rate: 0,
        by_day: { senin: 0, selasa: 0, rabu: 0, kamis: 0 },
      },
    [report?.stats, items]
  );

  const filteredItems = useMemo(() => {
    return items.filter((it) => {
      if (activeFilter === "yes") return it.responded === "yes";
      if (activeFilter === "no") return it.responded === "no";
      if (activeFilter === "pending") return !it.responded;
      return true;
    });
  }, [items, activeFilter]);

  if (!report) return null;

  const byDay = stats.by_day || { senin: 0, selasa: 0, rabu: 0, kamis: 0 };
  const filterTabs = [
    { key: "all", label: `Semua (${stats.unique_clients})` },
    { key: "yes", label: `Merespon (${stats.responded_yes})` },
    { key: "no", label: `Tidak Merespon (${stats.responded_no})` },
    { key: "pending", label: `Menunggu (${stats.awaiting_response})` },
  ];

  return (
    <div
      className="w-full max-w-[600px] min-w-0 overflow-hidden rounded-2xl border border-border bg-surface text-ink"
      data-testid={`sales-weekly-recap-report-card-${report.recap_id}`}
    >
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-border space-y-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
            <FileBarChart2 className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-brand">
              Laporan Mingguan Sales · Senin–Kamis
            </p>
            <h4 className="text-sm font-bold text-ink leading-snug mt-0.5">
              {report.pic_name}
              {report.pic_role ? (
                <span className="font-normal text-sub"> · {report.pic_role}</span>
              ) : null}
            </h4>
            <p className="text-[11px] text-sub tabular-nums mt-0.5">
              {report.week_range_label} · Dikirim {report.sent_time_wib}
            </p>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-ink/90">{report.narrative}</p>
        {report.pic_note && (
          <p className="text-[11px] leading-relaxed text-sub">
            <span className="font-semibold text-ink">Catatan PIC:</span> {report.pic_note}
          </p>
        )}
        <p className="text-[11px] text-sub tabular-nums">
          Distribusi harian: Senin {byDay.senin} · Selasa {byDay.selasa} · Rabu {byDay.rabu} · Kamis {byDay.kamis}
        </p>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border border-b border-border bg-surface2/30">
        <div className="px-3.5 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-sub">
            Klien Approach
          </p>
          <p className="mt-0.5 text-base font-bold text-ink tabular-nums">
            {stats.unique_clients}
          </p>
        </div>
        <div className="px-3.5 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-sub">
            Total Follow-Up
          </p>
          <p className="mt-0.5 text-base font-bold text-brand tabular-nums">
            {stats.total_followups}
          </p>
        </div>
        <div className="px-3.5 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-sub">
            Merespon
          </p>
          <p className="mt-0.5 text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {stats.responded_yes}
          </p>
        </div>
        <div className="px-3.5 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-sub">
            Tidak Merespon
          </p>
          <p className="mt-0.5 text-base font-bold text-rose-600 dark:text-rose-400 tabular-nums">
            {stats.responded_no}
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="px-4 py-2.5 border-b border-border flex flex-wrap items-center gap-1.5 bg-surface">
        {filterTabs.map((tab) => {
          const active = activeFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveFilter(tab.key)}
              className={`whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer tabular-nums ${
                active
                  ? "bg-brand text-white"
                  : "bg-surface2/70 text-sub hover:text-ink"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Detailed Client List */}
      <div className="divide-y divide-border/70 max-h-80 overflow-y-auto">
        {filteredItems.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-sub">
            Tidak ada klien pada kategori filter ini.
          </div>
        ) : (
          filteredItems.map((it) => {
            const statusMeta =
              it.responded === "yes"
                ? { label: "Merespon", color: "text-emerald-600 dark:text-emerald-400", Icon: CheckCircle2 }
                : it.responded === "no"
                ? { label: "Tidak Merespon", color: "text-rose-600 dark:text-rose-400", Icon: XCircle }
                : { label: "Menunggu Respon", color: "text-amber-600 dark:text-amber-400", Icon: Clock };
            const StatusIcon = statusMeta.Icon;
            const daysText = Array.isArray(it.days_touched) ? it.days_touched.join(", ") : "";

            return (
              <div
                key={it.deal_id}
                className="px-4 py-3 flex items-start justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-xs font-bold text-ink">{it.company_name}</span>
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold ${statusMeta.color}`}
                    >
                      <StatusIcon className="h-3.5 w-3.5 shrink-0" />
                      {statusMeta.label}
                    </span>
                  </div>
                  <p className="text-[11px] text-sub tabular-nums">
                    {it.client_pic_name || "PIC belum diisi"} · {it.stage_label || it.stage}
                    {daysText ? ` · ${daysText}` : ""}
                    {it.touch_count > 1 ? ` (${it.touch_count}x)` : ""}
                    {it.linked_task_number
                      ? ` · ${it.linked_task_number}${
                          typeof it.linked_task_progress === "number"
                            ? ` (${it.linked_task_progress}%)`
                            : ""
                        }`
                      : ""}
                  </p>
                  {it.notes && (
                    <p className="text-[11px] text-ink/85 leading-snug">
                      Catatan: {it.notes}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => openSalesDealSidebarInline(it.deal_id)}
                  className="shrink-0 whitespace-nowrap inline-flex h-7 items-center gap-1 rounded-full border border-border bg-surface px-2.5 text-[11px] font-semibold text-ink transition hover:bg-surface2 cursor-pointer"
                >
                  <span>Buka Deal</span>
                  <ArrowUpRight className="h-3 w-3 text-brand" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
});
