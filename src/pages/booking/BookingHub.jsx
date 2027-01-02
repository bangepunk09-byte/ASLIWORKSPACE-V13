import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Flame,
  LayoutGrid,
  Lock,
  MessageCircle,
  Plus,
  Settings2,
  Share2,
  Store,
  Table2,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../context/AppContext";
import { api, errMsg, invalidateApiGetCache } from "../../lib/api";
import { ProgressLoader } from "../../components/ProgressLoader";
import { Avatar, ExpandWidthButton, PageHeader, SearchBar } from "../../components/common";
import { AppSelect } from "../../components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { SlidingTabsTrack } from "../../components/ui/SlidingTabsTrack";
import { useSmoothExpandWidth, runSmoothExpandTransition } from "../../lib/useSmoothExpandWidth";
import {
  getInitialBookingOverview,
  readCachedBookingOverview,
  writeCachedBookingOverview,
} from "../../lib/bookingCache";
import { RupiahReceiptIcon } from "../marketplace/catalogAssets";
import {
  BOOKING_STAGES,
  LOCKING_STAGE_SET,
  STAGE_MAP,
  buildPublicBookingPath,
  buildPublicBookingUrl,
  buildWhatsAppLink,
  computeEndTime,
  formatCompactRupiah,
  formatDateId,
  formatRupiah,
} from "./bookingAssets";
import BookingCalendarView from "./BookingCalendarView";
import BookingCreateModal from "./BookingCreateModal";
import BookingDetailDrawer from "./BookingDetailDrawer";
import BookingInvoiceStudio from "./BookingInvoiceStudio";
import BookingOutletSettings from "./BookingOutletSettings";

const DAY_MS = 24 * 60 * 60 * 1000;
const BOOKING_KANBAN_INITIAL_LIMIT = 20;

function getTodayLocalMs() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

function daysUntilEvent(isoDate, todayMs = getTodayLocalMs()) {
  if (!isoDate) return null;
  const parts = String(isoDate).slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  return Math.round((target.getTime() - todayMs) / DAY_MS);
}

const BookingStageSelector = memo(function BookingStageSelector({
  booking,
  stageMeta,
  disabled,
  isOpen,
  onOpen,
  onClose,
  onSelectStage,
}) {
  const triggerLabel = `${stageMeta.order || 1}. ${stageMeta.shortLabel || stageMeta.label}`;

  if (!isOpen) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => onOpen(booking.id)}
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
      <DropdownMenuContent align="start" className="w-60">
        {BOOKING_STAGES.map((s) => {
          const active = s.key === booking.stage;
          return (
            <DropdownMenuItem
              key={s.key}
              onClick={() => {
                onClose();
                if (s.key !== booking.stage) {
                  onSelectStage(booking, s.key);
                }
              }}
              className={`justify-between text-xs ${
                active ? "bg-brand/10 font-bold text-brand" : ""
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className={`h-2 w-2 shrink-0 rounded-full ${s.dotClass}`} />
                <span className="truncate">
                  {s.order}. {s.label}
                </span>
              </span>
              <span className="flex items-center gap-1 shrink-0">
                {s.locksSlot && <Lock className="h-3 w-3 text-sub" />}
                {active && <Check className="h-3.5 w-3.5 text-brand" />}
              </span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
});

const BookingTableRow = memo(function BookingTableRow({
  bk,
  outletName,
  latestInv,
  picAvatar,
  isUpdatingStage,
  isStagePickerOpen,
  onOpenDrawer,
  onOpenInvoiceStudio,
  onOpenStagePicker,
  onCloseStagePicker,
  onQuickStageChange,
}) {
  const st = STAGE_MAP[bk.stage] || BOOKING_STAGES[0];
  const endT = computeEndTime(bk.start_time, bk.duration_label, bk.end_time);
  const picFirst = String(bk.pic_user_name || "Belum ada").split(" ")[0];
  const waHref = buildWhatsAppLink(
    bk.phone,
    `Halo Kak ${bk.full_name}, saya dari tim ${outletName || "Beezy Coffee Space"} ingin follow-up booking ${bk.room_name || "ruangan"} (${bk.booking_code}) tanggal ${formatDateId(bk.event_date)}.`
  );
  const lastNote =
    Array.isArray(bk.activities) && bk.activities.length > 0 ? bk.activities[0]?.text : "";

  return (
    <tr
      onClick={() => onOpenDrawer(bk)}
      className="group cursor-pointer align-top transition hover:bg-surface2/50"
    >
      <td className="py-3.5 pr-3 pl-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="whitespace-normal break-words font-bold leading-snug text-ink group-hover:text-brand">
              {bk.full_name}
            </p>
            <span className="rounded bg-surface2 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-sub tabular-nums">
              {bk.booking_code}
            </span>
          </div>
          <p className="mt-1 whitespace-normal break-words text-[11px] leading-snug text-sub">
            {bk.organization_name || bk.booking_type || "Individual"}
            {bk.expected_pax ? ` · ${bk.expected_pax}` : ""}
          </p>
        </div>
      </td>

      <td className="px-3 py-3.5">
        <p className="font-bold text-ink tabular-nums">{formatRupiah(bk.total_amount || 0)}</p>
        <p className="mt-1 whitespace-normal break-words text-[11px] leading-snug text-sub">
          {bk.room_name || "-"}
        </p>
      </td>

      <td className="px-3 py-3.5" onClick={(e) => e.stopPropagation()}>
        <BookingStageSelector
          booking={bk}
          stageMeta={st}
          disabled={isUpdatingStage}
          isOpen={isStagePickerOpen}
          onOpen={onOpenStagePicker}
          onClose={onCloseStagePicker}
          onSelectStage={onQuickStageChange}
        />
        <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10px] text-sub tabular-nums">
          <span className="font-semibold text-ink">{formatDateId(bk.event_date)}</span>
          {bk.start_time && <span>· {bk.start_time}–{endT}</span>}
          {LOCKING_STAGE_SET.has(bk.stage) && (
            <Lock className="h-2.5 w-2.5 text-emerald-600 shrink-0" title="Slot terkunci" />
          )}
        </div>
      </td>

      <td className="px-3 py-3.5">
        <p className="line-clamp-2 whitespace-normal break-words font-medium leading-snug text-ink">
          {bk.event_description || "Belum ada catatan acara."}
        </p>
        <p className="mt-1 line-clamp-1 text-[10px] text-sub">
          {lastNote ? lastNote : `Lead dari: ${bk.referred_by_name || "Form Publik"}`}
        </p>
      </td>

      <td className="px-3 py-3.5">
        <div className="flex flex-col gap-1.5">
          <span
            className={`inline-flex w-fit max-w-full items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-semibold leading-tight tabular-nums ${
              bk.settlement_verified
                ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300"
                : bk.dp_verified
                  ? "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/55 dark:text-sky-300"
                  : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/55 dark:text-amber-300"
            }`}
          >
            <strong>DP:</strong>{" "}
            {bk.settlement_verified
              ? "Lunas"
              : bk.dp_verified
                ? `${formatCompactRupiah(bk.dp_amount || 0)} ✓`
                : `${formatCompactRupiah(bk.dp_amount || 0)} · Tunggu`}
          </span>

          <div className="flex flex-wrap items-center gap-1">
            {latestInv ? (
              <button
                type="button"
                onClick={(e) => onOpenInvoiceStudio(bk, e)}
                className="inline-flex w-fit max-w-full items-center gap-1 rounded-md border border-border bg-surface2/80 px-1.5 py-0.5 text-[10px] font-bold text-ink transition hover:border-brand/40 hover:text-brand cursor-pointer"
              >
                <RupiahReceiptIcon className="h-3 w-3 text-brand shrink-0" />
                <span className="truncate font-mono">{latestInv.invoice_number}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={(e) => onOpenInvoiceStudio(bk, e)}
                className="inline-flex w-fit items-center gap-1 rounded-md border border-border bg-surface2/70 px-1.5 py-0.5 text-[10px] font-bold text-sub transition hover:border-brand/40 hover:text-brand cursor-pointer"
              >
                + Invoice Studio
              </button>
            )}
            {Array.isArray(bk.attachments) && bk.attachments.length > 0 && (
              <span
                title={`${bk.attachments.length} lampiran bukti pembayaran/invoice`}
                className="inline-flex items-center gap-0.5 rounded-md border border-border bg-surface2/60 px-1.5 py-0.5 text-[10px] font-semibold text-sub tabular-nums"
              >
                📎 {bk.attachments.length}
              </span>
            )}
          </div>
        </div>
      </td>

      <td className="px-2.5 py-3.5">
        <div className="flex items-center gap-1.5" title={bk.pic_user_name || "Belum ditentukan"}>
          <Avatar
            user={{
              name: bk.pic_user_name || "PIC",
              avatar: picAvatar,
            }}
            size={22}
          />
          <span className="whitespace-normal break-words text-[11px] font-semibold leading-tight text-ink">
            {picFirst}
          </span>
        </div>
      </td>

      <td className="py-3.5 pr-4 pl-2 text-right" onClick={(e) => e.stopPropagation()}>
        <div className="inline-flex items-center justify-end gap-1.5">
          {waHref && (
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              title="1-Klik Follow-Up via WhatsApp"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
            >
              <MessageCircle className="h-3.5 w-3.5" />
            </a>
          )}
          <button
            type="button"
            onClick={(e) => onOpenInvoiceStudio(bk, e)}
            title="Buat / Buka di Invoice Studio"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-sky-700 transition hover:bg-sky-100 dark:border-sky-800/70 dark:bg-sky-950/55 dark:text-sky-300 dark:hover:bg-sky-900/60 cursor-pointer"
          >
            <RupiahReceiptIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      </td>
    </tr>
  );
});

const BookingKanbanCard = memo(function BookingKanbanCard({
  bk,
  stage,
  outletName,
  picAvatar,
  isDragging,
  onDragStart,
  onDragEnd,
  onOpenDrawer,
  onOpenInvoiceStudio,
}) {
  const endT = computeEndTime(bk.start_time, bk.duration_label, bk.end_time);
  const waHref = buildWhatsAppLink(
    bk.phone,
    `Halo Kak ${bk.full_name}, saya dari tim ${outletName || "Beezy Coffee Space"} ingin follow-up booking ${bk.room_name || "ruangan"} (${bk.booking_code}).`
  );
  const picFirst = String(bk.pic_user_name || "PIC").split(" ")[0];
  const progressPct = stage.progressPct ?? 20;

  return (
    <div
      draggable
      onDragStart={(e) => onDragStart(bk.id, e)}
      onDragEnd={onDragEnd}
      onClick={() => onOpenDrawer(bk)}
      className={`group relative w-full min-w-0 cursor-grab overflow-hidden rounded-2xl sm:rounded-[26px] border border-slate-100/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-left shadow-[0_4px_20px_rgba(0,0,0,0.03)] transition-[transform,box-shadow,opacity] duration-150 ease-out hover:-translate-y-0.5 hover:shadow-[0_8px_30px_rgba(0,0,0,0.08)] active:cursor-grabbing ${
        isDragging
          ? "scale-95 border-dashed border-brand opacity-30 shadow-none"
          : "scale-100 opacity-100"
      }`}
    >
      <div className="flex items-center justify-between text-slate-400">
        <span className="font-mono text-[11px] font-bold tracking-tight text-[#64748B] dark:text-slate-400 tabular-nums">
          {bk.booking_code}
        </span>
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {waHref && (
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              title="WhatsApp Client"
              className="rounded-full p-1.5 text-emerald-600 transition-colors hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-slate-800"
            >
              <MessageCircle size={13} strokeWidth={2.2} />
            </a>
          )}
          <button
            type="button"
            onClick={(e) => onOpenInvoiceStudio(bk, e)}
            title="Buka di Invoice Studio"
            className="rounded-full p-1.5 text-sky-600 transition-colors hover:bg-sky-50 dark:text-sky-400 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RupiahReceiptIcon size={13} />
          </button>
        </div>
      </div>

      <h3 className="mt-2 mb-0.5 line-clamp-1 text-[15px] font-bold leading-snug tracking-tight text-[#0F172A] dark:text-slate-100">
        {bk.full_name}
      </h3>
      <p className="mb-2.5 truncate text-[11px] font-medium text-[#64748B] dark:text-slate-400">
        {bk.organization_name || bk.booking_type || "Individual"} · {bk.room_name}
      </p>

      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-extrabold text-[#0F172A] dark:text-slate-100 tabular-nums">
          {formatRupiah(bk.total_amount || 0)}
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
            bk.settlement_verified
              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
              : bk.dp_verified
                ? "bg-sky-100 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300"
                : "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
          }`}
        >
          {bk.settlement_verified
            ? "Lunas"
            : bk.dp_verified
              ? "DP Verified ✓"
              : `DP ${formatCompactRupiah(bk.dp_amount || 0)}`}
        </span>
      </div>

      <div className="mb-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 px-2.5 py-2 text-[11px]">
        <p className="font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums">
          {formatDateId(bk.event_date)}
          {bk.start_time ? ` · ${bk.start_time}–${endT}` : ""}
        </p>
        <p className="mt-0.5 line-clamp-1 text-[10px] text-[#64748B] dark:text-slate-400">
          {bk.event_description || `Lead: ${bk.referred_by_name || "Form Publik"}`}
        </p>
      </div>

      <div className="mb-3">
        <p className="mb-1.5 text-[10px] font-black tracking-widest text-[#64748B] dark:text-slate-400 uppercase">
          PROGRES PIPELINE
        </p>
        <div className="flex items-center gap-2.5">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#E2E8F0] dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-[#10B981] transition-[width] duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <span className="min-w-[32px] text-right text-[12px] font-extrabold tracking-tight text-[#0F172A] dark:text-slate-100 tabular-nums">
            {progressPct}%
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between pt-1">
        <span className="text-[10.5px] font-medium text-[#64748B] dark:text-slate-400 truncate max-w-[140px]">
          {bk.expected_pax || "-"}
        </span>
        <div className="flex items-center gap-1.5" title={bk.pic_user_name}>
          <span className="max-w-[80px] truncate text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
            {picFirst}
          </span>
          <Avatar
            user={{
              name: bk.pic_user_name || "PIC",
              avatar: picAvatar,
            }}
            size={22}
          />
        </div>
      </div>
    </div>
  );
});

const BookingTablePagination = memo(function BookingTablePagination({
  totalItems,
  renderedCount,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  onExpandAllCap,
}) {
  if (!totalItems || totalItems <= 0) return null;

  const isAll = pageSize <= 0;
  const effectiveSize = isAll ? totalItems : pageSize;
  const totalPages = Math.max(1, Math.ceil(totalItems / effectiveSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIdx = isAll ? 1 : (safePage - 1) * effectiveSize + 1;
  const endIdx = isAll ? renderedCount : Math.min(totalItems, safePage * effectiveSize);

  return (
    <div className="flex flex-col gap-2.5 border-t border-border bg-surface2/35 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-sub tabular-nums">
        <span>
          Menampilkan <strong className="text-ink">{startIdx}–{endIdx}</strong> dari{" "}
          <strong className="text-ink">{totalItems}</strong> client
        </span>
        <span className="text-border">·</span>
        <div className="inline-flex items-center gap-1.5">
          <span>Per halaman:</span>
          <AppSelect
            value={isAll ? "0" : String(pageSize)}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            aria-label="Per halaman"
            className="h-7 w-24 text-[11px]"
          >
            <option value="25">25</option>
            <option value="50">50</option>
            <option value="100">100</option>
            <option value="0">Semua</option>
          </AppSelect>
        </div>
        {isAll && renderedCount < totalItems && (
          <button
            type="button"
            onClick={onExpandAllCap}
            className="rounded-lg border border-brand/30 bg-brand/10 px-2.5 py-1 text-[11px] font-bold text-brand hover:bg-brand/15 cursor-pointer"
          >
            Muat +{Math.min(100, totalItems - renderedCount)} lagi (tersisa {totalItems - renderedCount})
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
            <span>Sebelumnya</span>
          </button>
          <span className="px-2 text-[11px] font-bold text-sub tabular-nums">
            Hal {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-[11px] font-bold text-ink transition hover:bg-surface2 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
          >
            <span>Berikutnya</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
});

export default function BookingHub({
  embeddedPipeline = null,
  pipelines = [],
  activePipelineId = "b2c_fnb",
  onSelectPipeline = null,
  onPrefetchPipeline = null,
  canManagePipelines = false,
  onOpenPipelineManager = null,
  isSwitchingPipeline = false,
  wideLayout: propWideLayout,
  onToggleWideLayout: propToggleWideLayout,
} = {}) {
  const { me, currentRoomSlug, subscribe } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    containerRef,
    wideLayout: localWideLayout,
    toggleWideLayout: localToggleWideLayout,
  } = useSmoothExpandWidth("circle_booking_wide_layout");
  const wideLayout = propWideLayout !== undefined ? propWideLayout : localWideLayout;
  const toggleWideLayout = propToggleWideLayout || localToggleWideLayout;

  const currentUserId = me?.user_id || null;
  const preferredOutletId = embeddedPipeline?.booking_outlet_id || "";

  const [loading, setLoading] = useState(() => !readCachedBookingOverview(currentUserId));
  const [data, setData] = useState(() => {
    return (
      getInitialBookingOverview(currentUserId) || {
        room_slug: currentRoomSlug || "asli-workspace",
        outlets: [],
        bookings: [],
        invoices: [],
        team_members: [],
        stats: {},
      }
    );
  });

  const [activeTab, setActiveTab] = useState(() => searchParams.get("tab") || "pipeline");
  const [selectedOutletId, setSelectedOutletId] = useState(() => {
    const cached = readCachedBookingOverview(currentUserId);
    const outlets = cached?.outlets || [];
    if (preferredOutletId && outlets.some((o) => o.id === preferredOutletId)) {
      return preferredOutletId;
    }
    return outlets[0]?.id || "";
  });
  const [pipelineLayout, setPipelineLayout] = useState("table"); // "table" (default) | "card"
  const [quickView, setQuickView] = useState("all"); // "all" | "leads" | "holds" | "booked" | "paid" | "upcoming"
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("");
  const [stageFilter, setStageFilter] = useState("ALL");
  const [roomFilter, setRoomFilter] = useState("ALL");
  const [picFilter, setPicFilter] = useState("ALL");
  const [tablePage, setTablePage] = useState(1);
  const [tablePageSize, setTablePageSize] = useState(50);
  const [allViewCap, setAllViewCap] = useState(100);
  const [expandedKanbanStages, setExpandedKanbanStages] = useState({});
  const [shareMenuOpen, setShareMenuOpen] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [createPreset, setCreatePreset] = useState(null);
  const [addOutletOpen, setAddOutletOpen] = useState(false);
  const [newOutletForm, setNewOutletForm] = useState({
    name: "",
    address: "",
    whatsapp_pic: "",
    first_room_name: "Main Event Space",
    first_room_pax: "40",
  });
  const [creatingOutlet, setCreatingOutlet] = useState(false);
  const [activeBookingId, setActiveBookingId] = useState(() => searchParams.get("booking") || "");
  const [invoiceIntent, setInvoiceIntent] = useState(null);
  const [dragBookingId, setDragBookingId] = useState(null);
  const [dragOverStage, setDragOverStage] = useState(null);
  const [openStagePickerId, setOpenStagePickerId] = useState(null);
  const [updatingStageId, setUpdatingStageId] = useState(null);
  const shareRef = useRef(null);
  const expandTimerRef = useRef(null);
  const seenPublicBookingIdsRef = useRef(new Set());

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 140);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const updateBookingData = useCallback(
    (updater) => {
      setData((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater;
        if (next && Array.isArray(next.outlets)) {
          writeCachedBookingOverview(next, currentUserId);
        }
        return next;
      });
    },
    [currentUserId]
  );

  const handleToggleWide = useCallback(() => {
    const nextWide = !wideLayout;
    runSmoothExpandTransition({
      el: containerRef.current,
      storageKey: "circle_booking_wide_layout",
      nextWide,
      timerRef: expandTimerRef,
    });
    if (propToggleWideLayout) {
      propToggleWideLayout();
    } else {
      localToggleWideLayout();
    }
  }, [wideLayout, containerRef, propToggleWideLayout, localToggleWideLayout]);

  const fetchOverview = useCallback(
    async (silent = false) => {
      const hasCached = Boolean(readCachedBookingOverview(currentUserId));
      if (!silent && !hasCached) setLoading(true);
      try {
        const res = await api.get("/bookings/overview", { noCache: silent });
        const payload = res.data || {};
        setData(payload);
        writeCachedBookingOverview(payload, currentUserId);
        setSelectedOutletId((prev) => {
          if (preferredOutletId && (payload.outlets || []).some((o) => o.id === preferredOutletId)) {
            return prev && (payload.outlets || []).some((o) => o.id === prev) ? prev : preferredOutletId;
          }
          if (prev && (payload.outlets || []).some((o) => o.id === prev)) return prev;
          return payload.outlets?.[0]?.id || "";
        });
      } catch (err) {
        if (!silent && !hasCached) toast.error(errMsg(err, "Gagal memuat data Booking F&B."));
      } finally {
        setLoading(false);
      }
    },
    [preferredOutletId, currentUserId]
  );

  useEffect(() => {
    if (preferredOutletId && (data.outlets || []).some((o) => o.id === preferredOutletId)) {
      setSelectedOutletId(preferredOutletId);
      setRoomFilter("ALL");
    }
  }, [preferredOutletId, data.outlets]);

  useEffect(() => {
    const hasCached = Boolean(readCachedBookingOverview(currentUserId));
    fetchOverview(hasCached);
  }, [fetchOverview, currentUserId]);

  useEffect(() => {
    let wsTimer = null;
    const handleBookingWsEvent = (evt) => {
      if (!evt || evt.type !== "booking_updated") return;
      invalidateApiGetCache("/bookings");

      // Immediate 0ms idempotent upsert into React state so new client bookings appear without refresh
      if (evt.booking || evt.invoice || evt.outlet || Array.isArray(evt.synced_invoices)) {
        updateBookingData((prev) => {
          let nextOutlets = prev.outlets || [];
          let nextBookings = prev.bookings || [];
          let nextInvoices = prev.invoices || [];

          if (evt.outlet && evt.outlet.id) {
            const existsOut = nextOutlets.some((o) => o && o.id === evt.outlet.id);
            nextOutlets = existsOut
              ? nextOutlets.map((o) => (o.id === evt.outlet.id ? evt.outlet : o))
              : [...nextOutlets, evt.outlet];
          }
          if (evt.booking && evt.booking.id) {
            const existsBk = nextBookings.some((b) => b && b.id === evt.booking.id);
            nextBookings = existsBk
              ? nextBookings.map((b) => (b.id === evt.booking.id ? evt.booking : b))
              : [evt.booking, ...nextBookings];
          }
          if (evt.invoice && evt.invoice.id) {
            const existsInv = nextInvoices.some((i) => i && i.id === evt.invoice.id);
            nextInvoices = existsInv
              ? nextInvoices.map((i) => (i.id === evt.invoice.id ? evt.invoice : i))
              : [evt.invoice, ...nextInvoices];
          }
          if (Array.isArray(evt.synced_invoices) && evt.synced_invoices.length > 0) {
            const syncedMap = new Map(evt.synced_invoices.map((s) => [s.id, s]));
            nextInvoices = nextInvoices.map((inv) => syncedMap.get(inv.id) || inv);
          }
          return {
            ...prev,
            outlets: nextOutlets,
            bookings: nextBookings,
            invoices: nextInvoices,
          };
        });
      }

      if (evt.action === "created" && evt.is_public_booking && evt.booking_id) {
        if (!seenPublicBookingIdsRef.current.has(evt.booking_id)) {
          seenPublicBookingIdsRef.current.add(evt.booking_id);
          toast.success(
            `Booking baru masuk! ${evt.client_name || evt.booking?.full_name || "Client"} · ${evt.room_name || evt.outlet_name || "Event Space"}`
          );
        }
      }

      if (wsTimer) clearTimeout(wsTimer);
      wsTimer = setTimeout(() => {
        wsTimer = null;
        fetchOverview(true);
      }, 260);
    };

    const unsub = typeof subscribe === "function" ? subscribe(handleBookingWsEvent) : null;
    const onWs = (e) => handleBookingWsEvent(e?.detail);
    window.addEventListener("circle:ws", onWs);
    return () => {
      unsub?.();
      window.removeEventListener("circle:ws", onWs);
      if (wsTimer) clearTimeout(wsTimer);
    };
  }, [fetchOverview, subscribe, updateBookingData]);

  const handleQuickCreateOutlet = useCallback(
    async (e) => {
      e?.preventDefault?.();
      const name = String(newOutletForm.name || "").trim();
      if (!name) {
        toast.error("Nama outlet wajib diisi.");
        return;
      }
      setCreatingOutlet(true);
      try {
        const roomName = String(newOutletForm.first_room_name || "").trim() || "Main Event Space";
        const maxPax = Math.max(1, Number(newOutletForm.first_room_pax) || 40);
        const { data: res } = await api.post("/bookings/outlets", {
          name,
          address: String(newOutletForm.address || "").trim(),
          whatsapp_pic: String(newOutletForm.whatsapp_pic || "").trim(),
          rooms: [
            {
              name: roomName,
              max_pax: maxPax,
              capacity_label: `up to ${maxPax} people`,
              description: "Ruang serbaguna untuk gathering, meeting, dan acara komunitas.",
              image_url: "preset:beezy_regular",
              color: "#0EA5E9",
              base_price: 0,
              min_spend: 0,
              dp_default: 0,
              active: true,
            },
          ],
        });
        const createdOut = res.outlet;
        updateBookingData((prev) => ({
          ...prev,
          outlets: [...(prev.outlets || []).filter((o) => o.id !== createdOut.id), createdOut],
        }));
        setSelectedOutletId(createdOut.id);
        setRoomFilter("ALL");
        setAddOutletOpen(false);
        setNewOutletForm({
          name: "",
          address: "",
          whatsapp_pic: "",
          first_room_name: "Main Event Space",
          first_room_pax: "40",
        });
        toast.success(`Outlet "${createdOut.name}" berhasil ditambahkan.`);
      } catch (err) {
        toast.error(errMsg(err, "Gagal menambahkan outlet baru."));
      } finally {
        setCreatingOutlet(false);
      }
    },
    [newOutletForm, updateBookingData]
  );

  useEffect(() => {
    if (!shareMenuOpen) return undefined;
    const onDown = (e) => {
      if (shareRef.current && !shareRef.current.contains(e.target)) {
        setShareMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [shareMenuOpen]);

  useEffect(() => {
    const bParam = searchParams.get("booking");
    if (bParam) setActiveBookingId(bParam);
  }, [searchParams]);

  const activeOutlet = useMemo(
    () => (data.outlets || []).find((o) => o.id === selectedOutletId) || data.outlets?.[0] || null,
    [data.outlets, selectedOutletId]
  );

  const location = useLocation();
  const effectiveRoomSlug = data.room_slug || currentRoomSlug || "asli-workspace";
  const returnToPath = `${location.pathname}${location.search || ""}`;
  const publicFormUrl = activeOutlet ? buildPublicBookingUrl(activeOutlet, effectiveRoomSlug) : "";
  const publicFormAppPath = activeOutlet
    ? buildPublicBookingPath(activeOutlet, effectiveRoomSlug, { extraQuery: { from: returnToPath } })
    : "";
  const publicFormPreviewUrl = activeOutlet
    ? buildPublicBookingUrl(activeOutlet, effectiveRoomSlug, { forceCurrentOrigin: true })
    : "";

  const memberAvatarMap = useMemo(() => {
    const map = new Map();
    for (const m of data.team_members || []) {
      if (m?.user_id) map.set(m.user_id, m.avatar || "");
    }
    return map;
  }, [data.team_members]);

  const invoicesByBookingId = useMemo(() => {
    const map = new Map();
    for (const inv of data.invoices || []) {
      if (!inv || inv.deleted || !inv.booking_id) continue;
      if (!map.has(inv.booking_id)) map.set(inv.booking_id, []);
      map.get(inv.booking_id).push(inv);
    }
    return map;
  }, [data.invoices]);

  const scopedBookings = useMemo(() => {
    return (data.bookings || []).filter(
      (b) => b && !b.deleted && (!activeOutlet || b.outlet_id === activeOutlet.id)
    );
  }, [data.bookings, activeOutlet]);

  const bookingSearchBlobMap = useMemo(() => {
    const map = new Map();
    for (let i = 0; i < scopedBookings.length; i += 1) {
      const b = scopedBookings[i];
      if (!b?.id) continue;
      map.set(
        b.id,
        `${b.booking_code || ""} ${b.full_name || ""} ${b.organization_name || ""} ${b.phone || ""} ${b.room_name || ""} ${b.event_description || ""} ${b.pic_user_name || ""} ${b.referred_by_name || ""}`.toLowerCase()
      );
    }
    return map;
  }, [scopedBookings]);

  const { outletMetrics, urgentBannerBookings } = useMemo(() => {
    const todayMs = getTodayLocalMs();
    let activeCount = 0;
    let totalPipelineValue = 0;
    let leadsCount = 0;
    let holdsCount = 0;
    let holdValue = 0;
    let bookedCount = 0;
    let bookedValue = 0;
    let paidCount = 0;
    let dpVerifiedCount = 0;
    let dpCollected = 0;
    let upcomingCount = 0;
    const urgent = [];

    for (let i = 0; i < scopedBookings.length; i += 1) {
      const b = scopedBookings[i];
      const stage = b.stage;
      const amt = Number(b.total_amount) || 0;
      const diff = daysUntilEvent(b.event_date, todayMs);
      const isUpcoming = diff !== null && diff >= 0 && diff <= 7;

      if (stage !== "cancelled") {
        activeCount += 1;
        totalPipelineValue += amt;
        if (isUpcoming) upcomingCount += 1;
        if (b.dp_verified) {
          dpVerifiedCount += 1;
          dpCollected += Number(b.dp_amount) || 0;
        }
        if (stage !== "completed" && (stage === "lead_in" || stage === "hold_slot" || isUpcoming)) {
          const rank =
            stage === "hold_slot" ? 0 : stage === "lead_in" ? 1 : diff !== null && diff <= 2 ? 2 : 3;
          urgent.push({ b, rank });
        }
      }
      if (stage === "lead_in" || stage === "follow_up") {
        leadsCount += 1;
      } else if (stage === "hold_slot") {
        holdsCount += 1;
        holdValue += amt;
      } else if (stage === "dp_verified") {
        bookedCount += 1;
        bookedValue += amt;
      } else if (stage === "paid" || stage === "completed") {
        bookedCount += 1;
        bookedValue += amt;
        paidCount += 1;
      }
    }

    urgent.sort((x, y) => x.rank - y.rank);

    return {
      outletMetrics: {
        activeCount,
        totalPipelineValue,
        leadsCount,
        holdsCount,
        holdValue,
        bookedCount,
        bookedValue,
        paidCount,
        dpVerifiedCount,
        dpCollected,
        upcomingCount,
        quickCounts: {
          all: scopedBookings.length,
          leads: leadsCount,
          holds: holdsCount,
          booked: bookedCount,
          paid: paidCount,
          upcoming: upcomingCount,
        },
      },
      urgentBannerBookings: urgent.map((u) => u.b),
    };
  }, [scopedBookings]);

  const outletBookings = useMemo(() => {
    const q = debouncedSearchQuery.trim().toLowerCase();
    const todayMs = quickView === "upcoming" ? getTodayLocalMs() : 0;
    return scopedBookings.filter((b) => {
      if (quickView === "leads" && b.stage !== "lead_in" && b.stage !== "follow_up") return false;
      if (quickView === "holds" && b.stage !== "hold_slot") return false;
      if (quickView === "booked" && b.stage !== "dp_verified") return false;
      if (quickView === "paid" && b.stage !== "paid" && b.stage !== "completed") return false;
      if (quickView === "upcoming") {
        const diff = daysUntilEvent(b.event_date, todayMs);
        if (b.stage === "cancelled" || diff === null || diff < 0 || diff > 7) return false;
      }
      if (stageFilter !== "ALL" && b.stage !== stageFilter) return false;
      if (roomFilter !== "ALL" && b.room_id !== roomFilter) return false;
      if (picFilter !== "ALL" && b.pic_user_id !== picFilter) return false;
      if (q) {
        const blob = bookingSearchBlobMap.get(b.id);
        if (!blob || !blob.includes(q)) return false;
      }
      return true;
    });
  }, [scopedBookings, bookingSearchBlobMap, quickView, stageFilter, roomFilter, picFilter, debouncedSearchQuery]);

  useEffect(() => {
    setTablePage(1);
    setAllViewCap(100);
  }, [selectedOutletId, quickView, stageFilter, roomFilter, picFilter, debouncedSearchQuery]);

  const paginatedOutletBookings = useMemo(() => {
    if (tablePageSize <= 0) return outletBookings.slice(0, allViewCap);
    const totalPages = Math.max(1, Math.ceil(outletBookings.length / tablePageSize));
    const safePage = Math.min(Math.max(1, tablePage), totalPages);
    const start = (safePage - 1) * tablePageSize;
    return outletBookings.slice(start, start + tablePageSize);
  }, [outletBookings, tablePage, tablePageSize, allViewCap]);

  const kanbanBuckets = useMemo(() => {
    const map = new Map();
    for (let i = 0; i < BOOKING_STAGES.length; i += 1) {
      map.set(BOOKING_STAGES[i].key, { items: [], total: 0 });
    }
    for (let i = 0; i < outletBookings.length; i += 1) {
      const b = outletBookings[i];
      let bucket = map.get(b.stage);
      if (!bucket) {
        bucket = { items: [], total: 0 };
        map.set(b.stage, bucket);
      }
      bucket.items.push(b);
      bucket.total += Number(b.total_amount) || 0;
    }
    return map;
  }, [outletBookings]);

  const activeBooking = useMemo(
    () => (data.bookings || []).find((b) => b && b.id === activeBookingId) || null,
    [data.bookings, activeBookingId]
  );

  const handleQuickStageChange = useCallback(
    async (bk, targetStage) => {
      if (!bk?.id || bk.stage === targetStage) return;
      setUpdatingStageId(bk.id);
      try {
        const { data: res } = await api.patch(`/bookings/${bk.id}`, { stage: targetStage });
        updateBookingData((prev) => ({
          ...prev,
          bookings: (prev.bookings || []).map((x) => (x.id === bk.id ? res.booking : x)),
          invoices: Array.isArray(res.synced_invoices) && res.synced_invoices.length > 0
            ? (prev.invoices || []).map((inv) => res.synced_invoices.find((s) => s.id === inv.id) || inv)
            : prev.invoices,
        }));
        const stLabel = STAGE_MAP[targetStage]?.shortLabel || targetStage;
        toast.success(`${bk.full_name} dipindahkan ke ${stLabel}.`);
      } catch (err) {
        toast.error(errMsg(err, "Tidak bisa memindahkan status booking."));
      } finally {
        setUpdatingStageId(null);
      }
    },
    [updateBookingData]
  );

  const handleStageDrop = useCallback(
    async (bookingId, targetStage) => {
      setDragBookingId(null);
      setDragOverStage(null);
      const bk = (data.bookings || []).find((b) => b.id === bookingId);
      if (!bk || bk.stage === targetStage) return;
      await handleQuickStageChange(bk, targetStage);
    },
    [data.bookings, handleQuickStageChange]
  );

  const openBookingDrawer = useCallback(
    (bk) => {
      setActiveBookingId(bk.id);
      const next = new URLSearchParams(searchParams);
      next.set("booking", bk.id);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const closeBookingDrawer = useCallback(() => {
    setActiveBookingId("");
    const next = new URLSearchParams(searchParams);
    next.delete("booking");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const openBookingInvoiceStudio = useCallback(
    (bk, e) => {
      e?.stopPropagation?.();
      const linked = invoicesByBookingId.get(bk.id) || [];
      if (linked.length > 0) {
        const target =
          (bk.dp_verified && linked.find((i) => i.invoice_type === "settlement")) || linked[0];
        setInvoiceIntent({ invoice: target });
      } else {
        setInvoiceIntent({ booking: bk, invoiceType: bk.dp_verified ? "settlement" : "dp" });
      }
      setActiveTab("invoices");
    },
    [invoicesByBookingId]
  );

  const handleOpenStagePicker = useCallback((id) => setOpenStagePickerId(id), []);
  const handleCloseStagePicker = useCallback(() => setOpenStagePickerId(null), []);
  const handleKanbanDragStart = useCallback((id, e) => {
    setDragBookingId(id);
    e.dataTransfer.setData("text/plain", id);
  }, []);
  const handleKanbanDragEnd = useCallback(() => {
    setDragBookingId(null);
    setDragOverStage(null);
  }, []);

  const dark =
    typeof document !== "undefined" && document.documentElement.classList.contains("dark");

  const isColdLoading = loading && !(data.outlets || []).length;
  if (!embeddedPipeline && isColdLoading) {
    return <ProgressLoader label="Memuat Booking F&B" className="min-h-[60vh]" />;
  }

  return (
    <div
      ref={containerRef}
      data-wide={wideLayout ? "true" : "false"}
      className="expandable-page-container mx-auto w-full min-w-0 overflow-x-clip px-3.5 py-4 sm:px-6 sm:py-6 lg:px-10 lg:py-10 space-y-5"
    >
      {/* Standardized Page Header matching SalesPipeline & App Pages */}
      <PageHeader
        icon={CalendarCheck}
        title={embeddedPipeline?.name || "Booking F&B"}
        subtitle={`${activeOutlet?.name || embeddedPipeline?.company_label || "Beezy Coffee Space"} · Mode B2C · Kelola pipeline client, jadwal kalender ruangan, verifikasi DP & pelunasan, serta Invoice Studio PDF.`}
        wideActions
        actions={
          <div className="flex flex-wrap w-full xl:w-auto xl:shrink-0 xl:flex-nowrap items-center gap-2 sm:gap-2.5 whitespace-nowrap">
            <AppSelect
              value={activeOutlet?.id || ""}
              onValueChange={(val) => {
                if (val === "__ADD_OUTLET__") {
                  setAddOutletOpen(true);
                  return;
                }
                setSelectedOutletId(val);
                setRoomFilter("ALL");
              }}
              placeholder="Pilih Outlet"
              className="h-10 w-full sm:w-44 min-w-0 rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm font-semibold text-ink shadow-xs"
              options={[
                ...(data.outlets || []).map((o) => ({
                  value: o.id,
                  label: o.name,
                })),
                {
                  value: "__ADD_OUTLET__",
                  label: "+ Tambah Outlet Baru...",
                  dividerTop: (data.outlets || []).length > 0,
                  className: "font-bold text-brand",
                },
              ]}
            />

            {activeOutlet && (
              <div className="relative" ref={shareRef}>
                <button
                  type="button"
                  onClick={() => setShareMenuOpen((v) => !v)}
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm font-semibold text-ink shadow-xs transition hover:bg-surface2 cursor-pointer"
                >
                  <Share2 className="h-3.5 w-3.5 text-brand shrink-0" />
                  <span>Form Publik Client</span>
                </button>
                {shareMenuOpen && (
                  <div className="absolute left-0 sm:left-auto sm:right-0 z-40 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-2xl border border-border bg-surface p-4 shadow-xl whitespace-normal">
                    <p className="text-xs font-bold text-ink">Link Form Booking · {activeOutlet.name}</p>
                    <p className="mt-0.5 text-[11px] text-sub">
                      Bagikan ke bio Instagram atau WhatsApp client. Slot bentrok otomatis terblokir live.
                    </p>
                    <div className="mt-3 rounded-xl border border-border bg-surface2 px-3 py-2 font-mono text-[11px] text-ink break-all">
                      {publicFormUrl}
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(publicFormUrl);
                          toast.success("Link form publik disalin.");
                          setShareMenuOpen(false);
                        }}
                        className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-surface2 px-3 text-xs font-bold text-ink hover:bg-surface whitespace-nowrap cursor-pointer"
                      >
                        <Copy size={13} />
                        Salin Link
                      </button>
                      <Link
                        to={publicFormAppPath}
                        onClick={() => setShareMenuOpen(false)}
                        className="btn-accent inline-flex h-9 flex-1 items-center justify-center gap-1.5 px-3 text-xs font-bold whitespace-nowrap"
                      >
                        <ExternalLink size={13} />
                        Buka Form
                      </Link>
                      <a
                        href={publicFormPreviewUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Buka di tab baru"
                        onClick={() => setShareMenuOpen(false)}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-surface2 text-sub hover:bg-surface hover:text-ink"
                      >
                        <ExternalLink size={13} />
                      </a>
                    </div>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(
                        `Halo! Untuk pemesanan ruang acara di ${activeOutlet.name}, silakan isi form booking berikut ya: ${publicFormUrl}`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setShareMenuOpen(false)}
                      className="mt-2 flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 whitespace-nowrap"
                    >
                      <MessageCircle size={13} />
                      Bagikan via WhatsApp
                    </a>
                  </div>
                )}
              </div>
            )}

            <ExpandWidthButton
              wideLayout={wideLayout}
              onToggle={handleToggleWide}
              testid="booking-expand-width-btn"
            />

            <button
              type="button"
              onClick={() => {
                setCreatePreset({ outlet_id: activeOutlet?.id, fromCalendar: false });
                setCreateOpen(true);
              }}
              className="btn-accent order-first sm:order-none inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-4 text-xs sm:text-sm font-bold shadow-xs cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Tambah Booking</span>
            </button>
          </div>
        }
      />

      {/* Shared Sub-Menu Pipeline Switcher Bar (B2B <-> B2C) matching SalesPipeline.jsx */}
      {embeddedPipeline && pipelines.length >= 2 && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface px-3.5 py-2.5"
          data-testid="sales-pipeline-switcher-bar"
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="mr-0.5 text-[11px] font-bold uppercase tracking-wider text-sub">
              Sub-Menu Pipeline
            </span>
            <SlidingTabsTrack
              activeKey={activePipelineId}
              persistKey="sales-pipeline-switcher"
              className="flex flex-wrap items-center gap-1.5 min-w-0"
              indicatorClassName="rounded-full bg-brand shadow-2xs"
            >
              {pipelines.map((p) => {
                const active = p.id === activePipelineId;
                const isB2c = p.pipeline_mode === "b2c";
                return (
                  <button
                    key={p.id}
                    type="button"
                    data-sliding-active={active ? "true" : "false"}
                    onClick={() => onSelectPipeline?.(p.id)}
                    onMouseEnter={() => onPrefetchPipeline?.(p)}
                    onFocus={() => onPrefetchPipeline?.(p)}
                    data-testid={`sales-pipeline-tab-${p.id}`}
                    className={`relative z-10 inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors duration-200 cursor-pointer ${
                      active
                        ? "border border-transparent text-white"
                        : "border border-border bg-surface2/60 text-ink hover:bg-surface2"
                    }`}
                  >
                    <span className="truncate max-w-[200px]">{p.name}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider transition-colors duration-200 ${
                        active
                          ? "bg-white/20 text-white"
                          : isB2c
                          ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          : "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                      }`}
                    >
                      {isB2c ? "B2C" : "B2B"}
                    </span>
                    {p.company_label && (
                      <span
                        className={`hidden sm:inline text-[10.5px] font-semibold truncate max-w-[140px] transition-colors duration-200 ${
                          active ? "text-white/80" : "text-sub"
                        }`}
                      >
                        · {p.company_label}
                      </span>
                    )}
                    {typeof p.active_deals_count === "number" && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums transition-colors duration-200 ${
                          active
                            ? "bg-white/20 text-white"
                            : "bg-surface text-sub border border-border/70"
                        }`}
                      >
                        {p.active_deals_count}
                      </span>
                    )}
                  </button>
                );
              })}
            </SlidingTabsTrack>
            {isSwitchingPipeline && (
              <span className="ml-1 inline-flex items-center gap-1.5 text-[11px] font-medium text-sub">
                <span className="h-3 w-3 animate-spin rounded-full border-2 border-brand border-t-transparent" />
                <span>Memuat data pipeline...</span>
              </span>
            )}
          </div>

          {canManagePipelines && onOpenPipelineManager && (
            <button
              type="button"
              onClick={onOpenPipelineManager}
              data-testid="open-sales-pipeline-manager-btn"
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface2/60 px-3.5 text-xs font-bold text-ink transition hover:border-brand/40 hover:bg-surface2 cursor-pointer"
            >
              <Settings2 className="h-3.5 w-3.5 text-brand" />
              <span>Atur Sub-Menu &amp; Akses</span>
            </button>
          )}
        </div>
      )}

      <div
        key={`b2c-content-${activePipelineId}`}
        className="space-y-5 animate-pipeline-enter"
      >
      {isColdLoading ? (
        <ProgressLoader label="Memuat Booking F&B" className="min-h-[45vh]" />
      ) : (
      <>
      {/* 4 KPI Cards — Mirroring SalesPipeline.jsx */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setActiveTab("pipeline");
            setQuickView("all");
            setStageFilter("ALL");
          }}
          className="text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer min-w-0"
        >
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
            <span className="truncate">Pipeline Booking Aktif</span>
            <TrendingUp size={15} className="text-brand shrink-0" />
          </div>
          <p className="mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight text-ink tabular-nums truncate">
            {formatCompactRupiah(outletMetrics.totalPipelineValue)}
          </p>
          <div className="mt-1 sm:mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] sm:text-xs text-sub tabular-nums">
            <span className="whitespace-nowrap">{outletMetrics.activeCount} client aktif</span>
            <span>·</span>
            <span className="whitespace-nowrap">{outletMetrics.leadsCount} lead & follow-up</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("pipeline");
            setQuickView("booked");
            setStageFilter("ALL");
          }}
          className="text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer min-w-0"
        >
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
            <span className="truncate">Booked & Lunas</span>
            <Flame size={15} className="text-emerald-600 shrink-0" />
          </div>
          <div className="mt-2 sm:mt-2.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-lg sm:text-3xl font-extrabold tracking-tight text-emerald-600 dark:text-emerald-400 tabular-nums">
              {formatCompactRupiah(outletMetrics.bookedValue)}
            </span>
            <span className="text-[11px] sm:text-xs font-bold text-ink tabular-nums whitespace-nowrap">
              {outletMetrics.bookedCount} booking
            </span>
          </div>
          <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub tabular-nums leading-snug">
            {outletMetrics.bookedCount > 0
              ? `Jadwal terkunci resmi · ${outletMetrics.paidCount} lunas/selesai`
              : "Belum ada booking terverifikasi DP"}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("pipeline");
            setQuickView("holds");
            setStageFilter("ALL");
          }}
          className="text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer min-w-0"
        >
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
            <span className="truncate">Hold Slot / Tunggu DP</span>
            <AlertTriangle
              size={15}
              className={outletMetrics.holdsCount > 0 ? "text-amber-500 shrink-0" : "text-emerald-600 shrink-0"}
            />
          </div>
          <p
            className={`mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight tabular-nums ${
              outletMetrics.holdsCount > 0
                ? "text-amber-600 dark:text-amber-400"
                : "text-emerald-600 dark:text-emerald-400"
            }`}
          >
            {outletMetrics.holdsCount} Slot
          </p>
          <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub tabular-nums leading-snug">
            {outletMetrics.holdsCount > 0
              ? `Potensi ${formatCompactRupiah(outletMetrics.holdValue)} menunggu DP`
              : "Tidak ada hold menunggu verifikasi"}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("invoices");
          }}
          className="text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer min-w-0"
        >
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
            <span className="truncate">Total DP Terverifikasi</span>
            <CalendarClock size={15} className="text-brand shrink-0" />
          </div>
          <p className="mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight text-ink tabular-nums truncate">
            {formatCompactRupiah(outletMetrics.dpCollected)}
          </p>
          <div className="mt-1 sm:mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] sm:text-xs text-sub tabular-nums">
            <span className="whitespace-nowrap">{outletMetrics.dpVerifiedCount} DP terverifikasi</span>
            <span>·</span>
            <span className="whitespace-nowrap">{outletMetrics.upcomingCount} acara 7 hari</span>
          </div>
        </button>
      </div>

      {/* Direct Follow-Up & Upcoming Booking Reminder Strip (Matching SalesPipeline.jsx) */}
      {urgentBannerBookings.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/75 px-4 py-3 dark:border-amber-800/60 dark:bg-amber-950/35">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <h3 className="text-xs font-bold text-amber-950 dark:text-amber-100">
                Prioritas Follow-Up & Jadwal Terdekat ({urgentBannerBookings.length} Client Perlu Tindakan)
              </h3>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab("calendar")}
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 text-[11px] font-bold text-amber-900 transition hover:bg-amber-100 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60 cursor-pointer"
              >
                <CalendarDays className="h-3 w-3" />
                Cek Kalender
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("invoices")}
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 text-[11px] font-bold text-amber-900 transition hover:bg-amber-100 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60 cursor-pointer"
              >
                <RupiahReceiptIcon className="h-3 w-3" />
                Invoice Studio
              </button>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {urgentBannerBookings.slice(0, 6).map((b) => {
              const dDiff = daysUntilEvent(b.event_date);
              let badgeText = "Lead Baru";
              let badgeColor = "bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-200";
              if (b.stage === "hold_slot") {
                badgeText = "Hold · Tunggu DP";
                badgeColor = "bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200";
              } else if (dDiff !== null && dDiff === 0) {
                badgeText = "Acara Hari Ini";
                badgeColor = "bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-200";
              } else if (dDiff !== null && dDiff > 0 && dDiff <= 7) {
                badgeText = `H-${dDiff} Acara`;
                badgeColor = "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200";
              } else if (b.stage === "follow_up") {
                badgeText = "Follow Up";
                badgeColor = "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-200";
              }

              const waHref = buildWhatsAppLink(
                b.phone,
                `Halo Kak ${b.full_name}, saya dari tim ${activeOutlet?.name || "Beezy Coffee Space"} ingin follow-up rencana booking ${b.room_name || "ruangan"} (${b.booking_code}) tanggal ${formatDateId(b.event_date)}.`
              );

              return (
                <div
                  key={b.id}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/80 bg-surface px-2.5 py-1 text-xs shadow-2xs dark:border-amber-700/60 dark:bg-slate-900/90"
                >
                  <button
                    type="button"
                    onClick={() => openBookingDrawer(b)}
                    className="flex items-center gap-1.5 text-left font-bold text-ink hover:text-brand cursor-pointer"
                  >
                    <span className="max-w-[155px] truncate">{b.full_name}</span>
                    <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${badgeColor}`}>
                      {badgeText}
                    </span>
                  </button>
                  <div className="flex items-center gap-0.5 border-l border-border pl-1.5">
                    {waHref && (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Follow-Up WhatsApp Client"
                        className="rounded-md p-1 text-emerald-600 transition hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/60"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={(e) => openBookingInvoiceStudio(b, e)}
                      title="Buka di Invoice Studio"
                      className="rounded-md p-1 text-brand transition hover:bg-brand/10 cursor-pointer"
                    >
                      <RupiahReceiptIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Primary Section Tabs + Layout Switcher Pill (Default: Tabel Compact + Mode Card) */}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
        <SlidingTabsTrack
          activeKey={activeTab}
          className="flex w-full lg:w-auto items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar lg:flex-wrap pb-0.5 lg:pb-0"
          indicatorClassName="rounded-full bg-brand shadow-xs"
        >
          <button
            type="button"
            data-sliding-active={activeTab === "pipeline" ? "true" : "false"}
            onClick={() => setActiveTab("pipeline")}
            className={`relative z-10 inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-4 text-xs font-bold transition-colors duration-200 cursor-pointer ${
              activeTab === "pipeline"
                ? "border border-transparent text-white"
                : "border border-border bg-surface text-sub hover:bg-surface2 hover:text-ink"
            }`}
          >
            <CalendarCheck className="h-3.5 w-3.5 shrink-0" />
            <span>Pipeline Booking ({scopedBookings.length})</span>
          </button>

          <button
            type="button"
            data-sliding-active={activeTab === "calendar" ? "true" : "false"}
            onClick={() => setActiveTab("calendar")}
            className={`relative z-10 inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-4 text-xs font-bold transition-colors duration-200 cursor-pointer ${
              activeTab === "calendar"
                ? "border border-transparent text-white"
                : "border border-border bg-surface text-sub hover:bg-surface2 hover:text-ink"
            }`}
          >
            <CalendarDays className="h-3.5 w-3.5 shrink-0" />
            <span>Kalender Ruangan</span>
          </button>

          <button
            type="button"
            data-sliding-active={activeTab === "invoices" ? "true" : "false"}
            onClick={() => setActiveTab("invoices")}
            className={`relative z-10 inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-4 text-xs font-bold transition-colors duration-200 cursor-pointer ${
              activeTab === "invoices"
                ? "border border-transparent text-white"
                : "border border-border bg-surface text-sub hover:bg-surface2 hover:text-ink"
            }`}
          >
            <RupiahReceiptIcon className="h-3.5 w-3.5 shrink-0" />
            <span>Invoice Studio</span>
          </button>

          <button
            type="button"
            data-sliding-active={activeTab === "settings" ? "true" : "false"}
            onClick={() => setActiveTab("settings")}
            className={`relative z-10 inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-4 text-xs font-bold transition-colors duration-200 cursor-pointer ${
              activeTab === "settings"
                ? "border border-transparent text-white"
                : "border border-border bg-surface text-sub hover:bg-surface2 hover:text-ink"
            }`}
          >
            <Store className="h-3.5 w-3.5 shrink-0" />
            <span>Outlet & Form Publik</span>
          </button>
        </SlidingTabsTrack>

        {activeTab === "pipeline" && (
          <div className="flex w-full lg:w-auto items-center justify-end gap-2">
            <SlidingTabsTrack
              activeKey={pipelineLayout}
              className="inline-flex h-9 flex-1 lg:flex-initial items-center rounded-full border border-border bg-surface p-1 shadow-xs"
              indicatorClassName="rounded-full bg-brand shadow-xs"
            >
              <button
                type="button"
                data-sliding-active={pipelineLayout === "table" ? "true" : "false"}
                onClick={() => setPipelineLayout("table")}
                className={`relative z-10 inline-flex h-7 flex-1 lg:flex-initial justify-center items-center gap-1.5 rounded-full px-3 text-xs font-semibold whitespace-nowrap transition-colors duration-200 cursor-pointer ${
                  pipelineLayout === "table" ? "text-white" : "text-sub hover:text-ink"
                }`}
              >
                <Table2 className="h-3.5 w-3.5 shrink-0" />
                <span>Tabel Compact</span>
              </button>
              <button
                type="button"
                data-sliding-active={pipelineLayout === "card" ? "true" : "false"}
                onClick={() => setPipelineLayout("card")}
                className={`relative z-10 inline-flex h-7 flex-1 lg:flex-initial justify-center items-center gap-1.5 rounded-full px-3 text-xs font-semibold whitespace-nowrap transition-colors duration-200 cursor-pointer ${
                  pipelineLayout === "card" ? "text-white" : "text-sub hover:text-ink"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
                <span>Mode Card</span>
              </button>
            </SlidingTabsTrack>
          </div>
        )}
      </div>

      {/* TAB 1: PIPELINE BOOKING (Quick Filter Chips + SearchBar + AppSelect Filter Bar + Table/Card View) */}
      {activeTab === "pipeline" && (
        <div key="bk-tab-pipeline" data-tab-panel className="space-y-3.5 animate-sales-soft-fade">
          {/* Quick View Presets + Uniform AppSelect Filter Bar */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar lg:flex-wrap pb-0.5 lg:pb-0">
              {[
                { id: "all", label: "Semua Client", count: outletMetrics.quickCounts.all },
                { id: "leads", label: "Lead & Follow Up", count: outletMetrics.quickCounts.leads },
                {
                  id: "holds",
                  label: "Hold Slot / Tunggu DP",
                  count: outletMetrics.quickCounts.holds,
                  alert: true,
                },
                { id: "booked", label: "Booked (DP)", count: outletMetrics.quickCounts.booked },
                { id: "paid", label: "Lunas & Selesai", count: outletMetrics.quickCounts.paid },
                {
                  id: "upcoming",
                  label: "Jadwal 7 Hari",
                  count: outletMetrics.quickCounts.upcoming,
                },
              ].map((v) => {
                const active = quickView === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setQuickView(v.id)}
                    className={`inline-flex h-8 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition cursor-pointer ${
                      active
                        ? "border-brand/40 bg-brand/10 text-brand"
                        : "border-border bg-surface text-sub hover:bg-surface2 hover:text-ink"
                    }`}
                  >
                    <span>{v.label}</span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                        active
                          ? "bg-brand text-white"
                          : v.alert && v.count > 0
                            ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                            : "bg-surface2 text-sub"
                      }`}
                    >
                      {v.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* SearchBar & Uniform AppSelect Filter Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 lg:flex lg:flex-wrap lg:items-center">
              <SearchBar
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder="Cari nama client, organisasi, kode booking, ruangan, atau PIC..."
                className="col-span-2 sm:col-span-3 lg:col-span-1 lg:min-w-[220px] lg:flex-1 rounded-full shadow-xs px-3.5"
              />

              <AppSelect
                value={stageFilter}
                onValueChange={setStageFilter}
                placeholder="Semua Proses"
                className="h-9 w-full lg:w-44 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink"
                options={[
                  { value: "ALL", label: "Semua Proses" },
                  ...BOOKING_STAGES.map((s) => ({
                    value: s.key,
                    label: `${s.order}. ${s.shortLabel}`,
                    color: s.color,
                  })),
                ]}
              />

              <AppSelect
                value={roomFilter}
                onValueChange={setRoomFilter}
                placeholder="Semua Ruangan"
                className="h-9 w-full lg:w-44 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink"
                options={[
                  { value: "ALL", label: "Semua Ruangan" },
                  ...(activeOutlet?.rooms || []).map((r) => ({
                    value: r.id,
                    label: r.name,
                    color: r.color,
                  })),
                ]}
              />

              <AppSelect
                value={picFilter}
                onValueChange={setPicFilter}
                placeholder="Semua PIC"
                className="col-span-2 sm:col-span-1 h-9 w-full lg:w-40 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink"
                options={[
                  { value: "ALL", label: "Semua PIC" },
                  ...(data.team_members || []).map((u) => ({
                    value: u.user_id,
                    label: u.name,
                  })),
                ]}
              />
            </div>
          </div>

          {/* DEFAULT VIEW: COMPACT CLIENT LIST TABLE (Mirroring SalesPipelineTableRow) */}
          {pipelineLayout === "table" ? (
            <div key="bk-layout-table" className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs animate-sales-soft-fade">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px] table-fixed text-left text-xs">
                  <thead>
                    <tr className="border-b border-border bg-surface2/60 text-[10px] font-extrabold tracking-wider text-sub uppercase select-none">
                      <th className="w-[20%] py-3.5 pr-3 pl-4">Client & Acara</th>
                      <th className="w-[15%] px-3 py-3.5">Ruangan & Nilai</th>
                      <th className="w-[16%] px-3 py-3.5">Proses & Jadwal</th>
                      <th className="w-[21%] px-3 py-3.5">Kebutuhan & Follow-Up</th>
                      <th className="w-[13%] px-3 py-3.5">DP & Invoice Studio</th>
                      <th className="w-[8%] px-2.5 py-3.5">PIC</th>
                      <th className="w-[7%] py-3.5 pr-4 pl-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {outletBookings.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-12 text-center text-sm text-sub">
                          Belum ada data client booking yang sesuai filter. Klik{" "}
                          <strong className="text-ink">Tambah Booking</strong> atau bagikan{" "}
                          <strong className="text-ink">Form Publik Client</strong>.
                        </td>
                      </tr>
                    ) : (
                      paginatedOutletBookings.map((bk) => {
                        const linkedInvs = invoicesByBookingId.get(bk.id) || [];
                        return (
                          <BookingTableRow
                            key={bk.id}
                            bk={bk}
                            outletName={activeOutlet?.name}
                            latestInv={linkedInvs[0] || null}
                            picAvatar={memberAvatarMap.get(bk.pic_user_id) || ""}
                            isUpdatingStage={updatingStageId === bk.id}
                            isStagePickerOpen={openStagePickerId === bk.id}
                            onOpenDrawer={openBookingDrawer}
                            onOpenInvoiceStudio={openBookingInvoiceStudio}
                            onOpenStagePicker={handleOpenStagePicker}
                            onCloseStagePicker={handleCloseStagePicker}
                            onQuickStageChange={handleQuickStageChange}
                          />
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              <BookingTablePagination
                totalItems={outletBookings.length}
                renderedCount={paginatedOutletBookings.length}
                page={tablePage}
                pageSize={tablePageSize}
                onPageChange={setTablePage}
                onPageSizeChange={(nextSize) => {
                  setTablePageSize(nextSize);
                  setTablePage(1);
                  setAllViewCap(100);
                }}
                onExpandAllCap={() => setAllViewCap((prev) => prev + 100)}
              />
            </div>
          ) : (
            /* MODE CARD (Kanban Board Matching SalesKanbanCard & Board.jsx) */
            <div key="bk-layout-card" className="space-y-3 animate-sales-soft-fade">
              {/* Stage Quick-Jump Pill Strip */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {BOOKING_STAGES.map((st) => {
                  const count = kanbanBuckets.get(st.key)?.items.length || 0;
                  return (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() =>
                        document.getElementById(`booking-kanban-col-${st.key}`)?.scrollIntoView({
                          behavior: "smooth",
                          inline: "center",
                          block: "nearest",
                        })
                      }
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-ink shadow-2xs transition hover:border-brand/40 active:scale-95 cursor-pointer"
                    >
                      <span className={`h-2 w-2 rounded-full ${st.dotClass}`} />
                      <span>
                        {st.order}. {st.shortLabel}
                      </span>
                      <span className="rounded-full bg-surface2 px-1.5 text-[10px] font-bold text-sub tabular-nums">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Kanban Columns */}
              <div className="flex snap-x snap-mandatory gap-3.5 overflow-x-auto pb-4">
                {BOOKING_STAGES.map((stage) => {
                  const bucket = kanbanBuckets.get(stage.key);
                  const stageItems = bucket?.items || [];
                  const stageTotal = bucket?.total || 0;
                  const stageExpanded = Boolean(expandedKanbanStages[stage.key]);
                  const visibleStageItems =
                    stageExpanded || stageItems.length <= BOOKING_KANBAN_INITIAL_LIMIT
                      ? stageItems
                      : stageItems.slice(0, BOOKING_KANBAN_INITIAL_LIMIT);
                  const hiddenCount = stageItems.length - visibleStageItems.length;
                  const isDropTarget = dragOverStage === stage.key;
                  const colBg = stage.columnColor || "#F0F4FA";

                  return (
                    <div
                      key={stage.key}
                      id={`booking-kanban-col-${stage.key}`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (dragOverStage !== stage.key) setDragOverStage(stage.key);
                      }}
                      onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget)) {
                          setDragOverStage(null);
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const bid = e.dataTransfer.getData("text/plain") || dragBookingId;
                        if (bid) handleStageDrop(bid, stage.key);
                      }}
                      className={`flex w-[295px] shrink-0 snap-center flex-col rounded-2xl sm:rounded-3xl border p-2.5 sm:p-3 transition-[transform,box-shadow,border-color] duration-150 ease-out ${
                        isDropTarget
                          ? "border-brand scale-[1.01] shadow-lg"
                          : "border-transparent scale-100 shadow-none"
                      }`}
                      style={{
                        background: dark ? `${colBg}1A` : colBg,
                      }}
                    >
                      {/* Column Header */}
                      <div className="mb-3 flex items-center gap-2 px-1">
                        <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-surface px-1.5 text-xs font-bold text-ink shadow-2xs tabular-nums">
                          {stageItems.length}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="block truncate text-sm font-bold text-ink">
                              {stage.order}. {stage.shortLabel}
                            </span>
                            {stage.locksSlot && (
                              <Lock size={11} className="shrink-0 text-sub" title="Mengunci slot ruangan" />
                            )}
                          </div>
                          <span className="block text-[11px] font-bold text-sub tabular-nums">
                            {formatCompactRupiah(stageTotal)}
                          </span>
                        </div>
                        {stage.key !== "cancelled" && (
                          <button
                            type="button"
                            onClick={() => {
                              setCreatePreset({ outlet_id: activeOutlet?.id, stage: stage.key });
                              setCreateOpen(true);
                            }}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sub transition-colors hover:bg-surface hover:text-ink cursor-pointer"
                            title={`Tambah booking di tahap ${stage.shortLabel}`}
                          >
                            <Plus size={16} />
                          </button>
                        )}
                      </div>

                      {/* Column Cards (SalesKanbanCard aesthetic) */}
                      <div className="flex min-h-[140px] flex-1 flex-col gap-3">
                        {stageItems.length === 0 ? (
                          <div className="flex h-24 items-center justify-center rounded-2xl border border-dashed border-border/80 bg-surface/50 px-3 text-center text-[11px] text-sub">
                            Belum ada client di tahap ini
                          </div>
                        ) : (
                          <>
                            {visibleStageItems.map((bk) => (
                              <BookingKanbanCard
                                key={bk.id}
                                bk={bk}
                                stage={stage}
                                outletName={activeOutlet?.name}
                                picAvatar={memberAvatarMap.get(bk.pic_user_id) || ""}
                                isDragging={dragBookingId === bk.id}
                                onDragStart={handleKanbanDragStart}
                                onDragEnd={handleKanbanDragEnd}
                                onOpenDrawer={openBookingDrawer}
                                onOpenInvoiceStudio={openBookingInvoiceStudio}
                              />
                            ))}
                            {hiddenCount > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedKanbanStages((prev) => ({
                                    ...prev,
                                    [stage.key]: true,
                                  }))
                                }
                                className="flex h-9 items-center justify-center rounded-xl border border-border bg-surface/90 text-xs font-bold text-brand shadow-2xs transition hover:bg-surface cursor-pointer"
                              >
                                Tampilkan +{hiddenCount} booking
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ROOM SCHEDULE CALENDAR */}
      {activeTab === "calendar" && (
        <div key="bk-tab-calendar" data-tab-panel className="animate-sales-soft-fade">
          <BookingCalendarView
            outlet={activeOutlet}
            bookings={data.bookings || []}
            onSelectBooking={openBookingDrawer}
            onCreateFromSlot={(slot) => {
              setCreatePreset({ ...slot, fromCalendar: true });
              setCreateOpen(true);
            }}
          />
        </div>
      )}

      {/* TAB 3: INVOICE STUDIO & PDF EXPORT */}
      {activeTab === "invoices" && (
        <div key="bk-tab-invoices" data-tab-panel className="animate-sales-soft-fade">
          <BookingInvoiceStudio
            outlet={activeOutlet}
            outlets={data.outlets || []}
            bookings={data.bookings || []}
            invoices={data.invoices || []}
            roomSlug={effectiveRoomSlug}
            currentUserName={me?.name || ""}
            initialIntent={invoiceIntent}
            onClearIntent={() => setInvoiceIntent(null)}
            onSaved={(savedInv, updatedBooking) => {
              updateBookingData((prev) => {
                const exists = (prev.invoices || []).some((i) => i.id === savedInv.id);
                const nextInvoices = exists
                  ? prev.invoices.map((i) => (i.id === savedInv.id ? savedInv : i))
                  : [savedInv, ...(prev.invoices || [])];
                const nextBookings = updatedBooking
                  ? (prev.bookings || []).map((b) => (b.id === updatedBooking.id ? updatedBooking : b))
                  : prev.bookings;
                return {
                  ...prev,
                  invoices: nextInvoices,
                  bookings: nextBookings,
                };
              });
            }}
            onDeleted={(invId) => {
              updateBookingData((prev) => ({
                ...prev,
                invoices: (prev.invoices || []).filter((i) => i.id !== invId),
              }));
            }}
          />
        </div>
      )}

      {/* TAB 4: OUTLETS, ROOMS & PUBLIC FORM EDITOR */}
      {activeTab === "settings" && (
        <div key="bk-tab-settings" data-tab-panel className="animate-sales-soft-fade">
          <BookingOutletSettings
            outlet={activeOutlet}
            teamMembers={data.team_members || []}
            roomSlug={effectiveRoomSlug}
            onOutletSaved={(updatedOut) => {
              updateBookingData((prev) => ({
                ...prev,
                outlets: (prev.outlets || []).map((o) => (o.id === updatedOut.id ? updatedOut : o)),
              }));
            }}
            onOutletCreated={(createdOut) => {
              updateBookingData((prev) => ({
                ...prev,
                outlets: [...(prev.outlets || []), createdOut],
              }));
              setSelectedOutletId(createdOut.id);
            }}
          />
        </div>
      )}
      </>
      )}
      </div>

      {/* Create Booking Modal */}
      <BookingCreateModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        outlets={data.outlets || []}
        bookings={data.bookings || []}
        teamMembers={data.team_members || []}
        currentUserId={me?.user_id || ""}
        initialPreset={createPreset}
        onCreated={(newBk, newInv) => {
          updateBookingData((prev) => ({
            ...prev,
            bookings: [newBk, ...(prev.bookings || [])],
            invoices: newInv
              ? [newInv, ...(prev.invoices || []).filter((i) => i.id !== newInv.id)]
              : prev.invoices || [],
          }));
        }}
      />

      {/* Booking Detail Drawer */}
      <BookingDetailDrawer
        booking={activeBooking}
        outlets={data.outlets || []}
        allBookings={data.bookings || []}
        invoices={data.invoices || []}
        teamMembers={data.team_members || []}
        roomSlug={effectiveRoomSlug}
        onClose={closeBookingDrawer}
        onUpdated={(updatedBk, syncedInvs) => {
          updateBookingData((prev) => ({
            ...prev,
            bookings: (prev.bookings || []).map((b) => (b.id === updatedBk.id ? updatedBk : b)),
            invoices: Array.isArray(syncedInvs) && syncedInvs.length > 0
              ? (prev.invoices || []).map((inv) => syncedInvs.find((s) => s.id === inv.id) || inv)
              : prev.invoices,
          }));
        }}
        onDeleted={(deletedId) => {
          updateBookingData((prev) => ({
            ...prev,
            bookings: (prev.bookings || []).filter((b) => b.id !== deletedId),
          }));
        }}
        onCreateInvoice={(bk, type) => {
          closeBookingDrawer();
          setInvoiceIntent({ booking: bk, invoiceType: type });
          setActiveTab("invoices");
        }}
        onOpenInvoice={(inv) => {
          closeBookingDrawer();
          setInvoiceIntent({ invoice: inv });
          setActiveTab("invoices");
        }}
      />

      {/* Quick Add New Outlet Modal */}
      <Dialog open={addOutletOpen} onOpenChange={(next) => !creatingOutlet && setAddOutletOpen(next)}>
        <DialogContent className="flex max-w-md flex-col gap-0 overflow-hidden rounded-2xl border border-border bg-[var(--c-surface)] p-0 sm:p-0 shadow-2xl">
          <DialogHeader className="border-b border-border bg-surface2/50 px-5 py-4 text-left">
            <div className="flex items-center gap-2 pr-6">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-brand/10 text-brand">
                <Store className="h-4 w-4" />
              </span>
              <DialogTitle className="text-sm font-extrabold text-ink">
                Tambah Outlet F&amp;B Baru
              </DialogTitle>
            </div>
            <DialogDescription className="pt-1 text-xs text-sub">
              Setiap outlet memiliki kalender ruangan, link form booking publik, dan pengaturan invoice tersendiri.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleQuickCreateOutlet} className="space-y-3.5 p-5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-sub">
                Nama Outlet <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                autoFocus
                value={newOutletForm.name}
                onChange={(e) => setNewOutletForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Contoh: Beezy Coffee Senopati"
                className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink outline-none transition focus:border-brand"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-sub">
                Alamat Outlet
              </label>
              <input
                type="text"
                value={newOutletForm.address}
                onChange={(e) => setNewOutletForm((p) => ({ ...p, address: e.target.value }))}
                placeholder="Contoh: Jl. Senopati No. 18, Jakarta Selatan"
                className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink outline-none transition focus:border-brand"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-sub">
                No. WhatsApp PIC Outlet
              </label>
              <input
                type="tel"
                value={newOutletForm.whatsapp_pic}
                onChange={(e) => setNewOutletForm((p) => ({ ...p, whatsapp_pic: e.target.value }))}
                placeholder="0812-xxxx-xxxx"
                className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink tabular-nums outline-none transition focus:border-brand"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-sub">
                  Ruangan Pertama
                </label>
                <input
                  type="text"
                  value={newOutletForm.first_room_name}
                  onChange={(e) => setNewOutletForm((p) => ({ ...p, first_room_name: e.target.value }))}
                  placeholder="Main Event Space"
                  className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink outline-none transition focus:border-brand"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">
                  Kapasitas
                </label>
                <input
                  type="number"
                  min={1}
                  max={2000}
                  value={newOutletForm.first_room_pax}
                  onChange={(e) => setNewOutletForm((p) => ({ ...p, first_room_pax: e.target.value }))}
                  placeholder="40"
                  className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink tabular-nums outline-none transition focus:border-brand"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-border pt-3.5">
              <button
                type="button"
                disabled={creatingOutlet}
                onClick={() => setAddOutletOpen(false)}
                className="inline-flex h-9 items-center justify-center rounded-full border border-border bg-surface px-4 text-xs font-bold text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={creatingOutlet}
                className="btn-accent inline-flex h-9 items-center justify-center gap-1.5 px-4 text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{creatingOutlet ? "Menyimpan..." : "Simpan Outlet"}</span>
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
