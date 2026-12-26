import { memo } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ListTodo,
  Mail,
  MessageCircle,
  Scale,
} from "lucide-react";
import { Avatar, MentionText } from "../../components/common";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { AppSelect } from "../../components/ui/select";
import {
  INVOICE_STATUS_MAP,
  LEGAL_POSITION_MAP,
  LEGAL_STATUS_MAP,
  SALES_STAGES,
  STAGE_MAP,
  buildSalesMailtoUrl,
  buildSalesWhatsAppUrl,
  formatIdrCurrency,
  formatRelativeDayLabel,
  formatShortDateId,
  getLocalizedBottleneckLabel,
  resolveDealFollowUpTarget,
} from "../../lib/salesUtils";

const SalesStageSelector = memo(function SalesStageSelector({
  deal,
  stageMeta,
  localizedStages,
  disabled,
  isOpen,
  onOpen,
  onClose,
  onSelectStage,
}) {
  const triggerLabel = `${stageMeta.order}. ${stageMeta.shortLabel || stageMeta.label}`;

  if (!isOpen) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => onOpen(deal.id)}
        className={`flex h-7 w-full items-center justify-between gap-1 rounded-xl border px-2 text-left text-[11px] font-bold transition cursor-pointer disabled:opacity-60 ${stageMeta.badgeClass}`}
      >
        <span className="truncate">{triggerLabel}</span>
        <ChevronDown className="h-3 w-3 shrink-0 opacity-75" />
      </button>
    );
  }

  return (
    <DropdownMenu
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className={`flex h-7 w-full items-center justify-between gap-1 rounded-xl border px-2 text-left text-[11px] font-bold transition cursor-pointer disabled:opacity-60 ${stageMeta.badgeClass}`}
        >
          <span className="truncate">{triggerLabel}</span>
          <ChevronDown className="h-3 w-3 shrink-0 opacity-75" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        {localizedStages.map((s) => {
          const active = s.key === deal.stage;
          return (
            <DropdownMenuItem
              key={s.key}
              onClick={() => {
                onClose();
                if (s.key !== deal.stage) {
                  onSelectStage(deal, s.key);
                }
              }}
              className={`justify-between text-xs ${
                active ? "bg-brand/10 font-bold text-brand" : ""
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className={`h-2 w-2 shrink-0 rounded-full ${s.dotClass}`} />
                <span className="truncate">
                  {s.order}. {s.shortLabel || s.label}
                </span>
              </span>
              {active && <Check className="h-3.5 w-3.5 shrink-0 text-brand" />}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
});

export const SalesTablePagination = memo(function SalesTablePagination({
  totalItems,
  renderedCount,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  onExpandAllCap,
  t,
}) {
  if (!totalItems || totalItems <= 0) return null;

  const isAll = pageSize <= 0;
  const effectiveSize = isAll ? totalItems : pageSize;
  const totalPages = Math.max(1, Math.ceil(totalItems / effectiveSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIdx = isAll ? 1 : (safePage - 1) * effectiveSize + 1;
  const endIdx = isAll
    ? typeof renderedCount === "number"
      ? renderedCount
      : totalItems
    : Math.min(totalItems, safePage * effectiveSize);

  return (
    <div className="flex flex-col gap-2.5 border-t border-border bg-surface2/35 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-sub tabular-nums">
        <span>
          {t("sales_pagination_showing", "Menampilkan")}{" "}
          <strong className="text-ink">
            {startIdx}–{endIdx}
          </strong>{" "}
          {t("sales_pagination_of", "dari")}{" "}
          <strong className="text-ink">{totalItems}</strong>{" "}
          {t("sales_pagination_clients", "klien")}
        </span>
        <span className="text-border">·</span>
        <div className="inline-flex items-center gap-1.5">
          <span>{t("sales_pagination_per_page", "Per halaman:")}</span>
          <AppSelect
            value={isAll ? "0" : String(pageSize)}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            aria-label={t("sales_pagination_per_page", "Per halaman")}
            className="h-7 w-24 text-[11px]"
          >
            <option value="25">25</option>
            <option value="50">50</option>
            <option value="100">100</option>
            <option value="0">{t("sales_pagination_all", "Semua")}</option>
          </AppSelect>
        </div>
        {isAll && onExpandAllCap && endIdx < totalItems && (
          <button
            type="button"
            onClick={onExpandAllCap}
            className="rounded-lg border border-brand/30 bg-brand/10 px-2.5 py-1 text-[11px] font-bold text-brand hover:bg-brand/15 cursor-pointer"
          >
            {t("sales_pagination_load_more", "Muat")} +{Math.min(100, totalItems - endIdx)}{" "}
            {t("sales_pagination_remaining", "lagi (tersisa")} {totalItems - endIdx})
          </button>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-[11px] font-bold text-ink transition hover:bg-surface2 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>{t("common_prev", "Sebelumnya")}</span>
          </button>
          <span className="px-2 text-[11px] font-bold text-sub tabular-nums">
            {t("sales_pagination_page", "Hal")} {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-[11px] font-bold text-ink transition hover:bg-surface2 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
          >
            <span>{t("common_next", "Berikutnya")}</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
});

export const SalesPipelineTableRow = memo(function SalesPipelineTableRow({
  deal: d,
  localizedStageMap,
  localizedStages,
  customBottlenecks,
  compactLegalStatus,
  compactInvoiceStatus,
  taskStatusChipMeta,
  defaultSenderName,
  followUpIndex,
  isCreatingFollowupTask,
  isOpeningLegalDm,
  isUpdatingStage,
  isStagePickerOpen,
  onOpenStagePicker,
  onCloseStagePicker,
  onSelectDeal,
  onQuickStageChange,
  onOpenQuickFollowup,
  onCreateTask,
  onFollowUpLegal,
  t,
}) {
  const st = localizedStageMap[d.stage] || localizedStages[0] || STAGE_MAP[d.stage] || SALES_STAGES[0];
  const bnLabel =
    d.bottleneck_type && d.bottleneck_type !== "none"
      ? getLocalizedBottleneckLabel(d.bottleneck_type, customBottlenecks, t) ||
        d.bottleneck_label ||
        d.bottleneck_type
      : null;
  const waUrl = buildSalesWhatsAppUrl(d, defaultSenderName, t);
  const mailUrl = buildSalesMailtoUrl(d, defaultSenderName, t);
  const followTarget = resolveDealFollowUpTarget(d, { followUpIndex });
  const nextActionUrgent = d.is_missing_next_action || d.is_next_action_overdue;
  const ownerFirstName = String(d.sales_owner_name || "—").split(" ")[0];

  const hasNda = d.nda_status && d.nda_status !== "not_started";
  const hasPks = d.pks_status && d.pks_status !== "not_started";
  const hasInv = d.invoice_status && d.invoice_status !== "not_sent";
  const extraLinkedTasks = Array.isArray(d.linked_task_list)
    ? d.linked_task_list.filter((lt) => lt && lt.id !== d.primary_task_id).slice(0, 2)
    : [];

  return (
    <tr
      onClick={() => onSelectDeal(d.id)}
      className="group cursor-pointer align-top transition hover:bg-surface2/50"
    >
      {/* 1. Perusahaan & PIC Klien */}
      <td className="py-3.5 pr-3 pl-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="whitespace-normal break-words font-bold leading-snug text-ink group-hover:text-brand">
              {d.company_name}
            </p>
            {d.in_nurture && (
              <span className="shrink-0 rounded-sm bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                {t("sales_badge_nurture", "Nurture")}
              </span>
            )}
          </div>
          <p className="mt-1 whitespace-normal break-words text-[11px] leading-snug text-sub">
            {d.client_pic_name || "—"}
          </p>
        </div>
      </td>

      {/* 2. Produk & Nilai Deal */}
      <td className="px-3 py-3.5">
        <p className="font-bold text-ink tabular-nums">
          {formatIdrCurrency(d.deal_value)}
        </p>
        <p className="mt-1 whitespace-normal break-words text-[11px] leading-snug text-sub">
          {d.product_interest}
        </p>
      </td>

      {/* 3. Direct Stage Switcher + Compact Single-Line Aging */}
      <td className="px-3 py-3.5" onClick={(e) => e.stopPropagation()}>
        <SalesStageSelector
          deal={d}
          stageMeta={st}
          localizedStages={localizedStages}
          disabled={isUpdatingStage}
          isOpen={isStagePickerOpen}
          onOpen={onOpenStagePicker}
          onClose={onCloseStagePicker}
          onSelectStage={onQuickStageChange}
        />
        <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10px] tabular-nums">
          <span
            className={
              d.is_aging_breached
                ? "font-bold text-rose-600 dark:text-rose-400"
                : "text-sub"
            }
          >
            {d.days_in_stage}
            {t("sales_days_in_stage_compact", "h di proses ini")}
          </span>
          {d.is_aging_breached && (
            <span className="rounded-sm bg-rose-100 px-1 py-0.2 text-[9px] font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              &gt;{d.stage_max_days}
              {t("sales_day_short_unit", "h")}
            </span>
          )}
        </div>
      </td>

      {/* 4. Next Action + Tanggal + Linked Card Task + 1-Click Quick Follow-Up + Bottleneck */}
      <td className="px-3 py-3.5">
        {d.is_missing_next_action ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-300">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              {t("sales_badge_must_fill_followup", "Wajib isi follow-up!")}
            </span>
            <button
              type="button"
              onClick={(e) => onOpenQuickFollowup(d, e)}
              className="inline-flex items-center gap-0.5 rounded-sm border border-brand/30 bg-brand/10 px-1.5 py-0.2 text-[10px] font-bold text-brand transition hover:bg-brand/15 cursor-pointer"
            >
              {t("sales_btn_schedule_followup_inline", "+ Jadwalkan Follow-Up")}
            </button>
          </div>
        ) : (
          <div className="min-w-0">
            <p className="whitespace-normal break-words font-semibold leading-snug text-ink">
              {d.next_action || "—"}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
              <span
                className={`font-bold tabular-nums ${
                  d.primary_task_done
                    ? "text-emerald-700 dark:text-emerald-400"
                    : nextActionUrgent
                      ? "text-rose-600 dark:text-rose-400"
                      : d.is_next_action_today
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-sub"
                }`}
              >
                {formatShortDateId(d.next_action_date)} ·{" "}
                {d.primary_task_done
                  ? t("sales_task_done_label", "Task Selesai")
                  : formatRelativeDayLabel(d.next_action_days_from_today, t)}
              </span>

              {d.primary_task_id ? (
                (() => {
                  const stKey = d.primary_task_done ? "done" : d.primary_task_status || "todo";
                  const stMeta = taskStatusChipMeta[stKey] || taskStatusChipMeta.todo;
                  return (
                    <Link
                      to={`/tasks?task=${d.primary_task_id}`}
                      onClick={(e) => e.stopPropagation()}
                      className={`inline-flex items-center gap-0.5 rounded-sm border px-1.5 py-0.2 text-[10px] font-bold transition ${stMeta.className}`}
                      title={`${t("sales_task_card_default", "Card Tugas")} ${d.primary_task_key || "Task"} ${t("sales_tooltip_in_col", "di kolom")} "${stMeta.label}" — ${t("sales_tooltip_click_to_view", "klik untuk melihat")}`}
                    >
                      {d.primary_task_done
                        ? `✓ ${d.primary_task_key || "Task"} · ${t("common_done", "Selesai")}`
                        : `${d.primary_task_key || "Task"} · ${stMeta.label}`}
                    </Link>
                  );
                })()
              ) : (
                <button
                  type="button"
                  disabled={isCreatingFollowupTask}
                  onClick={(e) => onCreateTask(d.id, "followup", e)}
                  className="inline-flex items-center gap-0.5 rounded-sm border border-border bg-surface2/80 px-1.5 py-0.2 text-[10px] font-bold text-sub transition hover:border-brand/30 hover:bg-brand/10 hover:text-brand cursor-pointer"
                  title={t("sales_tooltip_create_followup_task", "Buat Card Tugas Follow-Up")}
                >
                  {t("sales_btn_create_task_short", "+ Buat Task")}
                </button>
              )}

              <button
                type="button"
                onClick={(e) => onOpenQuickFollowup(d, e)}
                className={`inline-flex items-center gap-0.5 rounded-sm border px-1.5 py-0.2 text-[10px] font-bold transition cursor-pointer ${
                  d.primary_task_done
                    ? "border-emerald-300 bg-emerald-600 text-white hover:bg-emerald-700 dark:border-emerald-700"
                    : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
                }`}
                title={t("sales_tooltip_log_followup", "Catat hasil follow-up & langsung jadwalkan langkah berikutnya")}
              >
                {d.primary_task_done
                  ? t("sales_btn_schedule_next", "Jadwalkan Lanjut →")
                  : t("sales_btn_done_log", "✓ Selesai / Catat")}
              </button>
            </div>
          </div>
        )}
        {d.bottleneck_type && d.bottleneck_type !== "none" && (
          <p className="mt-1 whitespace-normal break-words text-[10px] font-semibold leading-snug text-amber-700 dark:text-amber-300">
            {t("sales_label_bottleneck_prefix", "Hambatan:")} {bnLabel || d.bottleneck_type}
          </p>
        )}
      </td>

      {/* 5. Compact Legal & Tagihan Badges */}
      <td className="px-3 py-3.5">
        <div className="flex flex-col gap-1.5">
          {hasNda && (
            <span
              className={`inline-flex w-fit max-w-full flex-wrap items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-semibold leading-tight ${
                d.nda_status === "signed"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300"
                  : d.nda_status === "signing"
                    ? "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-800/70 dark:bg-violet-950/55 dark:text-violet-300"
                    : "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-800/70 dark:bg-indigo-950/55 dark:text-indigo-300"
              }`}
            >
              <strong>{t("sales_doc_nda", "NDA")}:</strong>{" "}
              {compactLegalStatus[d.nda_status] || d.nda_status} {d.nda_draft_version} ·{" "}
              {d.nda_position === "client"
                ? t("sales_pos_client_short", "Klien")
                : t("sales_pos_internal_short", "Internal")}
            </span>
          )}
          {hasPks && (
            <span
              className={`inline-flex w-fit max-w-full flex-wrap items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-semibold leading-tight ${
                d.pks_status === "signed"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300"
                  : d.pks_status === "signing"
                    ? "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-800/70 dark:bg-violet-950/55 dark:text-violet-300"
                    : "border-purple-200 bg-purple-50 text-purple-800 dark:border-purple-800/70 dark:bg-purple-950/55 dark:text-purple-300"
              }`}
            >
              <strong>{t("sales_doc_pks", "PKS")}:</strong>{" "}
              {compactLegalStatus[d.pks_status] || d.pks_status} {d.pks_draft_version} ·{" "}
              {d.pks_position === "client"
                ? t("sales_pos_client_short", "Klien")
                : t("sales_pos_internal_short", "Internal")}
            </span>
          )}
          {hasInv && (
            <span
              className={`inline-flex w-fit max-w-full flex-wrap items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-semibold leading-tight ${
                d.is_invoice_overdue
                  ? "border-rose-200 bg-rose-50 font-bold text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/55 dark:text-rose-300"
                  : d.invoice_status === "paid"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300"
                    : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/55 dark:text-amber-300"
              }`}
            >
              <strong>{t("sales_doc_inv_short", "Inv")}:</strong>{" "}
              {compactInvoiceStatus[d.invoice_status] || d.invoice_status}
              {d.invoice_due_date ? ` · ${formatShortDateId(d.invoice_due_date)}` : ""}
            </span>
          )}
          {extraLinkedTasks.map((lt) => {
            const stKey = lt.is_done ? "done" : lt.status || "todo";
            const stMeta = taskStatusChipMeta[stKey] || taskStatusChipMeta.todo;
            const stText = lt.status_label || stMeta.label;
            return (
              <Link
                key={lt.id}
                to={`/tasks?task=${lt.id}`}
                onClick={(e) => e.stopPropagation()}
                className={`inline-flex w-fit max-w-full items-center gap-1 rounded-md border px-1.5 py-0.2 text-[10px] font-bold transition ${stMeta.className}`}
                title={`${lt.board_name || "Board"}: ${lt.key} · ${stText}`}
              >
                <span>{lt.key}</span>
                <span className="opacity-75">·</span>
                <span className="max-w-[110px] truncate">
                  {lt.board_name ? `${lt.board_name}: ` : ""}
                  {stText}
                </span>
              </Link>
            );
          })}
          {!hasNda && !hasPks && !hasInv && extraLinkedTasks.length === 0 && (
            <span className="text-[11px] text-sub">—</span>
          )}
        </div>
      </td>

      {/* 6. PIC Sales */}
      <td className="px-2.5 py-3.5">
        <div
          className="flex items-center gap-1.5"
          title={d.sales_owner_name || t("sales_label_pic_sales", "PIC Sales")}
        >
          <Avatar
            user={{
              name: d.sales_owner_name || t("sales_team_sales_short", "Sales"),
              avatar: d.sales_owner_avatar,
            }}
            size={22}
          />
          <span className="whitespace-normal break-words text-[11px] font-semibold leading-tight text-ink">
            {ownerFirstName}
          </span>
        </div>
      </td>

      {/* 7. Tindakan Cepat */}
      <td className="py-3.5 pr-4 pl-2 text-right" onClick={(e) => e.stopPropagation()}>
        <div className="inline-flex items-center justify-end gap-1.5">
          {followTarget.mode === "internal_legal" ? (
            <button
              type="button"
              disabled={isOpeningLegalDm}
              onClick={(e) => onFollowUpLegal(d, followTarget, e)}
              title={`${t("sales_tooltip_fu_legal_internal", "Follow-Up")} ${followTarget.docLabel} ${t("sales_legal_pos_us", "Di Internal")} ${t("sales_tooltip_to", "ke")} ${followTarget.assignedPic?.name || t("sales_team_legal_label", "Tim Legal")}`}
              className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-indigo-200 bg-indigo-50 px-2 text-[11px] font-bold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-800/70 dark:bg-indigo-950/55 dark:text-indigo-300 dark:hover:bg-indigo-900/60 disabled:opacity-60 cursor-pointer"
            >
              <Scale className="h-3 w-3 shrink-0" />
              <span>{t("sales_board_legal", "Legal")}</span>
            </button>
          ) : (
            <>
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={t("sales_tooltip_1click_wa", "1-Klik Follow-Up via WhatsApp")}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
              >
                <MessageCircle className="h-3.5 w-3.5" />
              </a>
              <a
                href={mailUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={t("sales_tooltip_1click_email", "1-Klik Follow-Up via Gmail")}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-sky-700 transition hover:bg-sky-100 dark:border-sky-800/70 dark:bg-sky-950/55 dark:text-sky-300 dark:hover:bg-sky-900/60"
              >
                <Mail className="h-3.5 w-3.5" />
              </a>
            </>
          )}
        </div>
      </td>
    </tr>
  );
});

export const SalesKanbanCard = memo(function SalesKanbanCard({
  deal: d,
  stageMeta: st,
  taskStatusChipMeta,
  defaultSenderName,
  followUpIndex,
  isDragging,
  justDropped = false,
  isOpeningLegalDm,
  onDragStartDeal,
  onDragEndDeal,
  onSelectDeal,
  onFollowUpLegal,
  onCreateTask,
  onOpenQuickFollowup,
  t,
}) {
  const waUrl = buildSalesWhatsAppUrl(d, defaultSenderName, t);
  const mailUrl = buildSalesMailtoUrl(d, defaultSenderName, t);
  const followTarget = resolveDealFollowUpTarget(d, { followUpIndex });
  const isDone = d.stage === "closed_won";
  const progressPct = st.progressPct ?? 20;

  let compLabel = t("sales_kanban_comp_ontime", "On time");
  let compStyle = "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300";
  let compDot = "bg-emerald-500";
  if (d.is_invoice_overdue) {
    compLabel = `${t("sales_kanban_comp_inv_overdue", "Invoice Telat")} ${Math.abs(d.invoice_days_from_today || 1)}${t("sales_day_short_unit", "h")}`;
    compStyle = "bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300";
    compDot = "bg-rose-500";
  } else if (d.is_next_action_overdue || d.is_missing_next_action) {
    compLabel = d.is_missing_next_action
      ? t("sales_kanban_comp_must_action", "Wajib Isi Action")
      : t("sales_kanban_comp_overdue", "Overdue");
    compStyle = "bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300";
    compDot = "bg-rose-500";
  } else if (d.is_aging_breached) {
    compLabel = `${t("sales_kanban_comp_stalled", "Tertahan")} ${d.days_in_stage}${t("sales_day_short_unit", "h")}`;
    compStyle = "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300";
    compDot = "bg-amber-500";
  } else if (d.is_next_action_today) {
    compLabel = t("sales_badge_followup_today", "Follow-Up Hari Ini");
    compStyle = "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300";
    compDot = "bg-amber-500";
  }

  return (
    <div
      draggable
      onDragStart={(e) => onDragStartDeal(d.id, e)}
      onDragEnd={onDragEndDeal}
      onClick={() => onSelectDeal(d.id)}
      className={`group relative w-full min-w-0 cursor-grab overflow-hidden rounded-2xl sm:rounded-[26px] border border-slate-100/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-left shadow-[0_4px_20px_rgba(0,0,0,0.03)] transition-[transform,box-shadow,opacity,border-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-0.5 hover:border-brand/25 hover:shadow-[0_12px_28px_-12px_rgba(15,23,42,0.16)] active:cursor-grabbing ${
        isDragging
          ? "scale-[0.96] -rotate-[1deg] border-dashed border-brand opacity-35 shadow-none"
          : "scale-100 opacity-100"
      } ${justDropped ? "animate-sales-card-settle ring-2 ring-brand/30" : ""}`}
    >
      {/* Top Header */}
      <div className="flex items-center justify-between text-slate-400">
        <span className="text-[12px] font-medium tracking-tight text-[#64748B] dark:text-slate-400">
          {d.days_in_stage} {t("sales_days_in_stage_long", "hari di proses ini")}
        </span>
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {followTarget.mode === "internal_legal" ? (
            <button
              type="button"
              disabled={isOpeningLegalDm}
              onClick={(e) => onFollowUpLegal(d, followTarget, e)}
              title={`${t("sales_tooltip_fu_legal_internal", "Follow-Up")} ${followTarget.docLabel} ${t("sales_legal_pos_us", "Di Internal")} ${t("sales_tooltip_to", "ke")} ${followTarget.assignedPic?.name || t("sales_team_legal_label", "Tim Legal")}`}
              className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 transition-colors hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Scale size={11} strokeWidth={2.2} />
              <span>{t("sales_board_legal", "Legal")}</span>
            </button>
          ) : (
            <>
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={t("sales_tooltip_wa_pic", "WhatsApp PIC")}
                className="rounded-full p-1.5 text-emerald-600 transition-colors hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-slate-800"
              >
                <MessageCircle size={13} strokeWidth={2.2} />
              </a>
              <a
                href={mailUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={t("sales_tooltip_email_pic", "Gmail PIC")}
                className="rounded-full p-1.5 text-sky-600 transition-colors hover:bg-sky-50 dark:text-sky-400 dark:hover:bg-slate-800"
              >
                <Mail size={13} strokeWidth={2.2} />
              </a>
            </>
          )}
        </div>
      </div>

      {/* Title & Subtitle */}
      <h3 className="mt-2.5 mb-1 line-clamp-1 text-[15px] font-bold leading-snug tracking-tight text-[#0F172A] dark:text-slate-100">
        <span className={isDone ? "text-emerald-700 dark:text-emerald-300" : ""}>
          {d.company_name}
        </span>
      </h3>
      <p className="mb-2.5 truncate text-[11px] font-medium text-[#64748B] dark:text-slate-400">
        {d.client_pic_name} · {d.product_interest}
      </p>

      {/* Deal Value Chip & Compliance Badge */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-extrabold text-[#0F172A] dark:text-slate-100 tabular-nums">
          {formatIdrCurrency(d.deal_value)}
        </span>
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${compStyle}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${compDot}`} />
          {compLabel}
        </span>
      </div>

      {/* Next Action Preview */}
      <div className="mb-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 px-2.5 py-2 text-[11px]">
        <p className="line-clamp-1 font-semibold text-[#0F172A] dark:text-slate-100">
          {d.next_action || t("sales_kanban_no_next_action", "Belum ada rencana follow-up")}
        </p>
        <p className="mt-0.5 text-[10px] font-bold text-[#64748B] dark:text-slate-400">
          {t("sales_kpi_target_prefix", "Target")}: {formatShortDateId(d.next_action_date)} (
          {formatRelativeDayLabel(d.next_action_days_from_today, t)})
        </p>
      </div>

      {/* PROGRES Bar */}
      <div className="mb-3.5">
        <p className="mb-1.5 text-[10px] font-black tracking-widest text-[#64748B] dark:text-slate-400 uppercase">
          {t("sales_kanban_progress_label", "PROGRES PIPELINE")}
        </p>
        <div className="flex items-center gap-2.5">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#E2E8F0] dark:bg-slate-800">
            <div
              className="h-full w-full origin-left rounded-full bg-[#10B981] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform"
              style={{ transform: `scaleX(${Math.max(0, Math.min(100, Number(progressPct || 0))) / 100})` }}
            />
          </div>
          <span className="min-w-[32px] text-right text-[12px] font-extrabold tracking-tight text-[#0F172A] dark:text-slate-100">
            {progressPct}%
          </span>
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between pt-1" onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-wrap items-center gap-1.5 text-[12px] font-medium text-[#64748B] dark:text-slate-400">
          {d.primary_task_id ? (
            (() => {
              const stKey = d.primary_task_done ? "done" : d.primary_task_status || "todo";
              const stMeta = taskStatusChipMeta[stKey] || taskStatusChipMeta.todo;
              return (
                <Link
                  to={`/tasks?task=${d.primary_task_id}`}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-bold ${stMeta.className}`}
                  title={`${t("sales_task_card_default", "Card Tugas")} ${t("sales_tooltip_in_col", "di kolom")} "${stMeta.label}" — ${t("sales_tooltip_click_to_open", "klik untuk buka")}`}
                >
                  <ListTodo className="h-3 w-3" />
                  {d.primary_task_done
                    ? `✓ ${d.primary_task_key || "Task"}`
                    : `${d.primary_task_key || "Task"} · ${stMeta.label}`}
                </Link>
              );
            })()
          ) : (
            <button
              type="button"
              onClick={(e) => onCreateTask(d.id, "followup", e)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:border-brand hover:text-brand"
            >
              <ListTodo className="h-3 w-3 text-brand" />
              {t("sales_btn_create_task_short", "+ Buat Task")}
            </button>
          )}
          <button
            type="button"
            onClick={(e) => onOpenQuickFollowup(d, e)}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300 dark:hover:bg-emerald-900/60 cursor-pointer"
            title={t("sales_tooltip_log_followup", "Catat hasil follow-up & jadwalkan langkah berikutnya")}
          >
            {t("sales_btn_log_short", "✓ Catat")}
          </button>
        </div>

        <div className="flex items-center gap-1.5" title={d.sales_owner_name}>
          <span className="max-w-[85px] truncate text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
            {String(d.sales_owner_name || "").split(" ")[0]}
          </span>
          <Avatar
            user={{
              name: d.sales_owner_name || t("sales_team_sales_short", "Sales"),
              avatar: d.sales_owner_avatar,
            }}
            size={24}
          />
        </div>
      </div>
    </div>
  );
});

export const SalesLegalTrackerRow = memo(function SalesLegalTrackerRow({
  deal: d,
  localizedStageMap,
  legalStatusLabelMap,
  legalPositionLabelMap,
  taskStatusChipMeta,
  defaultSenderName,
  followUpIndex,
  isOpeningLegalDm,
  isCreatingNdaTask,
  isCreatingPksTask,
  onSelectDealTab,
  onFollowUpLegal,
  onCreateTask,
  t,
}) {
  const ndaSt = LEGAL_STATUS_MAP[d.nda_status] || LEGAL_STATUS_MAP.not_started;
  const pksSt = LEGAL_STATUS_MAP[d.pks_status] || LEGAL_STATUS_MAP.not_started;
  const ndaPos = LEGAL_POSITION_MAP[d.nda_position] || LEGAL_POSITION_MAP.us;
  const pksPos = LEGAL_POSITION_MAP[d.pks_position] || LEGAL_POSITION_MAP.us;
  const ndaStLabel = legalStatusLabelMap[ndaSt.key] || ndaSt.label;
  const pksStLabel = legalStatusLabelMap[pksSt.key] || pksSt.label;
  const ndaPosLabel = legalPositionLabelMap[ndaPos.key] || ndaPos.label;
  const pksPosLabel = legalPositionLabelMap[pksPos.key] || pksPos.label;
  const followTarget = resolveDealFollowUpTarget(d, { followUpIndex });
  const waUrl = buildSalesWhatsAppUrl(d, defaultSenderName, t);
  const mailUrl = buildSalesMailtoUrl(d, defaultSenderName, t);

  return (
    <tr
      onClick={() => onSelectDealTab(d.id, "legal")}
      className="cursor-pointer transition hover:bg-surface2/50"
    >
      <td className="px-4 py-3">
        <p className="font-bold text-ink">{d.company_name}</p>
        <p className="text-[11px] text-sub">
          {d.product_interest} · {t("sales_label_sales_prefix", "Sales:")} {d.sales_owner_name}
        </p>
      </td>
      <td className="px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${ndaSt.badgeClass}`}>
            {ndaStLabel}
          </span>
          {d.nda_status !== "not_started" && (
            <>
              <span className="rounded-md bg-surface2 px-1.5 py-0.5 text-[11px] font-bold text-ink">
                {d.nda_draft_version || "v1.0"}
              </span>
              <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${ndaPos.badgeClass}`}>
                {ndaPosLabel}
              </span>
            </>
          )}
          {d.nda_task_id && (
            <Link
              to={`/tasks?task=${d.nda_task_id}`}
              onClick={(e) => e.stopPropagation()}
              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold transition ${
                (taskStatusChipMeta[d.nda_task_status] || taskStatusChipMeta.todo).className
              }`}
              title={`Board Legal · ${d.nda_task_key || "Task"}`}
            >
              {d.nda_task_key || "Task"} ·{" "}
              {d.nda_task_status_label ||
                (taskStatusChipMeta[d.nda_task_status] || taskStatusChipMeta.todo).label}
            </Link>
          )}
        </div>
        {d.nda_note && (
          <p className="mt-1 max-w-[230px] truncate text-[11px] text-sub">{d.nda_note}</p>
        )}
      </td>
      <td className="px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${pksSt.badgeClass}`}>
            {pksStLabel}
          </span>
          {d.pks_status !== "not_started" && (
            <>
              <span className="rounded-md bg-surface2 px-1.5 py-0.5 text-[11px] font-bold text-ink">
                {d.pks_draft_version || "v1.0"}
              </span>
              <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${pksPos.badgeClass}`}>
                {pksPosLabel}
              </span>
            </>
          )}
          {d.pks_task_id && (
            <Link
              to={`/tasks?task=${d.pks_task_id}`}
              onClick={(e) => e.stopPropagation()}
              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold transition ${
                (taskStatusChipMeta[d.pks_task_status] || taskStatusChipMeta.todo).className
              }`}
              title={`Board Legal · ${d.pks_task_key || "Task"}`}
            >
              {d.pks_task_key || "Task"} ·{" "}
              {d.pks_task_status_label ||
                (taskStatusChipMeta[d.pks_task_status] || taskStatusChipMeta.todo).label}
            </Link>
          )}
        </div>
        {d.pks_note && (
          <p className="mt-1 max-w-[230px] truncate text-[11px] text-sub">{d.pks_note}</p>
        )}
      </td>
      <td className="px-4 py-3">
        <p
          className={`font-bold tabular-nums ${
            d.is_aging_breached ? "text-rose-600 dark:text-rose-400" : "text-ink"
          }`}
        >
          {d.days_in_stage} {t("sales_days_in_process", "hari di proses")}{" "}
          {localizedStageMap[d.stage]?.shortLabel}
        </p>
        <p className="text-[11px] text-sub">
          {t("sales_label_pic_legal", "PIC Legal:")}{" "}
          {d.legal_pic_name || t("sales_team_legal", "Tim Legal")}
        </p>
      </td>
      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
          {followTarget.mode === "internal_legal" ? (
            <button
              type="button"
              disabled={isOpeningLegalDm}
              onClick={(e) => onFollowUpLegal(d, followTarget, e)}
              title={t(
                "sales_tooltip_followup_internal",
                "Follow-Up {doc} Di Internal ke {pic}"
              )
                .replace("{doc}", followTarget.docLabel)
                .replace(
                  "{pic}",
                  followTarget.assignedPic?.name || t("sales_team_legal", "Tim Legal")
                )}
              className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800/70 dark:bg-indigo-950/55 dark:text-indigo-300 dark:hover:bg-indigo-900/60 disabled:opacity-60 cursor-pointer"
            >
              <Scale className="h-3 w-3 shrink-0" />
              {t("sales_btn_followup_legal", "Follow-Up Legal")}
            </button>
          ) : (
            <>
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={t("sales_tooltip_followup_wa", "Follow-Up Klien via WhatsApp")}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
              >
                <MessageCircle className="h-3.5 w-3.5" />
              </a>
              <a
                href={mailUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={t("sales_tooltip_followup_email", "Follow-Up Klien via Gmail")}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 dark:border-sky-800/70 dark:bg-sky-950/55 dark:text-sky-300 dark:hover:bg-sky-900/60"
              >
                <Mail className="h-3.5 w-3.5" />
              </a>
            </>
          )}
          <button
            type="button"
            disabled={isCreatingNdaTask}
            onClick={(e) => onCreateTask(d.id, "legal_nda", e)}
            className="inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800/70 dark:bg-indigo-950/55 dark:text-indigo-300 dark:hover:bg-indigo-900/60 cursor-pointer"
          >
            {t("sales_btn_task_nda", "+ Task NDA")}
          </button>
          <button
            type="button"
            disabled={isCreatingPksTask}
            onClick={(e) => onCreateTask(d.id, "legal_pks", e)}
            className="inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-xl border border-purple-200 bg-purple-50 px-3 text-[11px] font-bold text-purple-700 hover:bg-purple-100 dark:border-purple-800/70 dark:bg-purple-950/55 dark:text-purple-300 dark:hover:bg-purple-900/60 cursor-pointer"
          >
            {t("sales_btn_task_pks", "+ Task PKS")}
          </button>
        </div>
      </td>
    </tr>
  );
});

export const SalesInvoiceTrackerRow = memo(function SalesInvoiceTrackerRow({
  deal: d,
  invoiceStatusLabelMap,
  defaultFinanceSenderName,
  isCreatingInvoiceTask,
  onSelectDeal,
  onCreateTask,
  t,
}) {
  const invSt = INVOICE_STATUS_MAP[d.invoice_status] || INVOICE_STATUS_MAP.not_sent;
  const invStLabel = invoiceStatusLabelMap[invSt.key] || invSt.label;
  const waUrl = buildSalesWhatsAppUrl(d, defaultFinanceSenderName, t);

  return (
    <tr
      onClick={() => onSelectDeal(d.id)}
      className="cursor-pointer transition hover:bg-surface2/50"
    >
      <td className="px-4 py-3">
        <p className="font-bold text-ink">{d.company_name}</p>
        <p className="text-[11px] font-semibold text-sub">
          {d.invoice_number || t("sales_inv_no_number", "Belum terbit nomor invoice")}
        </p>
      </td>
      <td className="px-4 py-3 font-extrabold text-ink tabular-nums">
        {formatIdrCurrency(d.invoice_amount || d.deal_value)}
      </td>
      <td className="px-4 py-3">
        <span className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${invSt.badgeClass}`}>
          {invStLabel}
        </span>
      </td>
      <td className="px-4 py-3">
        <p className="font-bold text-ink tabular-nums">
          {formatShortDateId(d.invoice_due_date)}
        </p>
        {d.invoice_days_from_today !== null && d.invoice_status !== "paid" && (
          <p
            className={`text-[11px] font-bold ${
              d.invoice_days_from_today < 0
                ? "text-rose-600 dark:text-rose-400"
                : "text-sub"
            }`}
          >
            {formatRelativeDayLabel(d.invoice_days_from_today, t)}
          </p>
        )}
      </td>
      <td className="max-w-[220px] px-4 py-3">
        <p className="truncate text-ink">
          {d.invoice_note || d.last_note ? (
            <MentionText text={d.invoice_note || d.last_note} />
          ) : (
            "—"
          )}
        </p>
        <p className="text-[11px] text-sub">
          {t("sales_label_pic_finance", "PIC Finance:")}{" "}
          {d.finance_pic_name || t("sales_team_finance", "Tim Finance")}
        </p>
      </td>
      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
        <div className="inline-flex items-center gap-1.5">
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
          >
            <MessageCircle className="h-3 w-3" />
            {t("sales_btn_wa_billing", "WA Tagihan")}
          </a>
          <button
            type="button"
            disabled={isCreatingInvoiceTask}
            onClick={(e) => onCreateTask(d.id, "finance_invoice", e)}
            className="inline-flex h-8 items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 text-[11px] font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-800/70 dark:bg-amber-950/55 dark:text-amber-300 dark:hover:bg-amber-900/60 cursor-pointer"
          >
            <ListTodo className="h-3 w-3" />
            {t("sales_btn_task_billing", "Task Penagihan")}
          </button>
        </div>
      </td>
    </tr>
  );
});

export const SalesClientCycleRow = memo(function SalesClientCycleRow({
  deal: d,
  localizedStageMap,
  fallbackStage,
  defaultSenderName,
  isCreatingFollowupTask,
  onSelectDeal,
  onCreateTask,
  t,
}) {
  const st = localizedStageMap[d.stage] || fallbackStage;
  const waUrl = buildSalesWhatsAppUrl(d, defaultSenderName, t);

  return (
    <tr
      onClick={() => onSelectDeal(d.id)}
      className="cursor-pointer transition hover:bg-surface2/50"
    >
      <td className="px-4 py-3">
        <p className="font-bold text-ink">{d.company_name}</p>
        <div className="mt-1 flex items-center gap-1.5">
          <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${st.badgeClass}`}>
            {st.label}
          </span>
          <span className="text-[11px] font-bold text-sub tabular-nums">
            {formatIdrCurrency(d.deal_value)}
          </span>
        </div>
      </td>
      <td className="px-4 py-3">
        <p className="font-bold text-ink">{formatShortDateId(d.checkin_30d_date)}</p>
        <p className="text-[11px] text-sub">
          {formatRelativeDayLabel(d.checkin_days_from_today, t)}
        </p>
      </td>
      <td className="px-4 py-3">
        <p className="font-bold text-ink">{formatShortDateId(d.upsell_60d_date)}</p>
        <p className="text-[11px] text-sub">
          {formatRelativeDayLabel(d.upsell_days_from_today, t)}
        </p>
      </td>
      <td className="px-4 py-3">
        {d.stage === "closed_lost" || d.in_nurture ? (
          <div>
            <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
              {t("sales_cycle_recheck_prefix", "Sapa Ulang:")}{" "}
              {formatShortDateId(d.recheck_date)}
            </span>
            <p className="text-[11px] text-sub">
              {formatRelativeDayLabel(d.recheck_days_from_today, t)}
            </p>
          </div>
        ) : (
          <div>
            <p className="font-bold text-ink">{formatShortDateId(d.contract_end_date)}</p>
            {d.contract_days_left !== null && (
              <p
                className={`text-[11px] font-bold ${
                  d.contract_days_left <= 60
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400"
                }`}
              >
                H-{Math.max(0, d.contract_days_left)}{" "}
                {t("sales_cycle_to_renewal", "menuju renewal")}
              </p>
            )}
          </div>
        )}
      </td>
      <td className="max-w-[260px] px-4 py-3">
        <div className="line-clamp-2 text-ink">
          {d.stage === "closed_lost" ? (
            <>
              {t("sales_cycle_lost_reason_prefix", "Alasan batal:")}{" "}
              {d.lost_reason ? <MentionText text={d.lost_reason} /> : "—"}
            </>
          ) : d.upsell_potential_note || d.last_note ? (
            <MentionText text={d.upsell_potential_note || d.last_note} />
          ) : (
            "—"
          )}
        </div>
      </td>
      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
        <div className="inline-flex items-center gap-1.5">
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
          >
            <MessageCircle className="h-3 w-3" />
            {t("sales_btn_greet_wa", "Sapa WA")}
          </a>
          {d.primary_task_id ? (
            <Link
              to={`/tasks?task=${d.primary_task_id}`}
              className="inline-flex h-8 items-center gap-1 rounded-xl border border-brand/25 bg-brand/10 px-3 text-[11px] font-bold text-brand hover:bg-brand/15"
            >
              <ListTodo className="h-3 w-3" />
              {d.primary_task_key}
              <ArrowUpRight className="h-3 w-3" />
            </Link>
          ) : (
            <button
              type="button"
              disabled={isCreatingFollowupTask}
              onClick={(e) => onCreateTask(d.id, "followup", e)}
              className="inline-flex h-8 items-center gap-1 rounded-xl border border-border bg-surface px-3 text-[11px] font-bold text-ink hover:bg-surface2 cursor-pointer"
            >
              <ListTodo className="h-3 w-3 text-brand" />
              {t("sales_btn_create_task", "Buat Task")}
            </button>
          )}
        </div>
      </td>
    </tr>
  );
});
