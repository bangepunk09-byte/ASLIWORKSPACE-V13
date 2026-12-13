import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flame,
  LayoutGrid,
  Lock,
  MessageCircle,
  Plus,
  RotateCcw,
  Store,
  TrendingUp,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../context/AppContext";
import { api, errMsg, invalidateApiGetCache } from "../../lib/api";
import { Avatar } from "../../components/common";
import { RupiahReceiptIcon } from "../marketplace/catalogAssets";
import { lazyWithRetry } from "../../lib/lazyWithRetry";
import {
  getInitialBookingOverview,
  readCachedBookingOverview,
  writeCachedBookingOverview,
} from "../../lib/bookingCache";
import {
  BOOKING_STAGES,
  STAGE_MAP,
  buildWhatsAppLink,
  computeEndTime,
  formatCompactRupiah,
  formatDateId,
  formatRupiah,
} from "../booking/bookingAssets";
import { DEFAULT_SALES_DASHBOARD_LAYOUT, SALES_WIDGET_KEYS } from "./salesDashboardConfig";

const BookingCreateModal = lazyWithRetry(
  () => import("../booking/BookingCreateModal"),
  "booking_create_modal"
);
const BookingDetailDrawer = lazyWithRetry(
  () => import("../booking/BookingDetailDrawer"),
  "booking_detail_drawer"
);

const DAY_MS = 24 * 60 * 60 * 1000;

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

const INVOICE_STATUS_META = {
  draft: {
    label: "Draf",
    cls: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  },
  sent: {
    label: "Terkirim",
    cls: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60",
  },
  partial: {
    label: "DP Masuk",
    cls: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60",
  },
  paid: {
    label: "Lunas",
    cls: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60",
  },
  verified: {
    label: "Terverifikasi",
    cls: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60",
  },
  overdue: {
    label: "Jatuh Tempo",
    cls: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60",
  },
};

export default function BookingDashboardSection({
  activePipelineId = "b2c_fnb",
  activePipelineMeta = null,
  layout = DEFAULT_SALES_DASHBOARD_LAYOUT,
  createOpen = false,
  onCreateOpenChange,
  onResetLayout,
  buildSalesUrl,
}) {
  const { me, users, userMap: appUserMap, currentRoomSlug, subscribe } = useApp();
  const navigate = useNavigate();

  const currentUserId = me?.user_id || null;
  const preferredOutletId = String(activePipelineMeta?.booking_outlet_id || "").trim();

  const [data, setData] = useState(() => getInitialBookingOverview(currentUserId));
  const [loading, setLoading] = useState(() => !readCachedBookingOverview(currentUserId));
  const [selectedBookingId, setSelectedBookingId] = useState(null);
  const [openMoreStageKey, setOpenMoreStageKey] = useState(null);
  const moreHoverTimerRef = useRef(null);
  const funnelContainerRef = useRef(null);
  const fetchSeqRef = useRef(0);

  const openMorePopover = useCallback((stageKey) => {
    if (moreHoverTimerRef.current) {
      clearTimeout(moreHoverTimerRef.current);
      moreHoverTimerRef.current = null;
    }
    setOpenMoreStageKey(stageKey);
  }, []);

  const scheduleCloseMorePopover = useCallback(() => {
    if (moreHoverTimerRef.current) clearTimeout(moreHoverTimerRef.current);
    moreHoverTimerRef.current = setTimeout(() => {
      setOpenMoreStageKey(null);
    }, 140);
  }, []);

  useEffect(() => {
    return () => {
      if (moreHoverTimerRef.current) clearTimeout(moreHoverTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!openMoreStageKey) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape" || e.key === "Esc") {
        e.preventDefault();
        e.stopPropagation();
        setOpenMoreStageKey(null);
      }
    };
    const onDocDown = (e) => {
      if (!funnelContainerRef.current?.contains(e.target)) {
        setOpenMoreStageKey(null);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("mousedown", onDocDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("mousedown", onDocDown);
    };
  }, [openMoreStageKey]);

  const updateBookingData = useCallback(
    (updater) => {
      setData((prev) => {
        const base = prev || {
          room_slug: currentRoomSlug || "asli-workspace",
          outlets: [],
          bookings: [],
          invoices: [],
          team_members: [],
        };
        const next = typeof updater === "function" ? updater(base) : updater;
        if (next && Array.isArray(next.outlets)) {
          writeCachedBookingOverview(next, currentUserId);
        }
        return next;
      });
    },
    [currentUserId, currentRoomSlug]
  );

  const fetchOverview = useCallback(
    async (silent = false) => {
      const seq = ++fetchSeqRef.current;
      const hasCached = Boolean(readCachedBookingOverview(currentUserId));
      if (!silent && !hasCached) setLoading(true);
      try {
        const res = await api.get("/bookings/overview", { noCache: silent });
        if (seq !== fetchSeqRef.current) return;
        const payload = res.data || {
          room_slug: currentRoomSlug || "asli-workspace",
          outlets: [],
          bookings: [],
          invoices: [],
          team_members: [],
        };
        setData(payload);
        writeCachedBookingOverview(payload, currentUserId);
      } catch (err) {
        if (seq !== fetchSeqRef.current) return;
        setData(
          (prev) =>
            prev || {
              room_slug: currentRoomSlug || "asli-workspace",
              outlets: [],
              bookings: [],
              invoices: [],
              team_members: [],
            }
        );
        if (!silent && !hasCached) {
          toast.error(errMsg(err, "Gagal memuat ringkasan Booking F&B."));
        }
      } finally {
        if (seq === fetchSeqRef.current) setLoading(false);
      }
    },
    [currentUserId, currentRoomSlug]
  );

  useEffect(() => {
    const cached = readCachedBookingOverview(currentUserId);
    if (cached) {
      setData((prev) => (prev === cached ? prev : cached));
      setLoading(false);
    }
    fetchOverview(Boolean(cached));
  }, [currentUserId, activePipelineId, fetchOverview]);

  useEffect(() => {
    if (typeof subscribe !== "function") return undefined;
    let wsTimer = null;
    const unsub = subscribe((evt) => {
      if (!evt || evt.type !== "booking_updated") return;
      invalidateApiGetCache("/bookings");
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
      if (wsTimer) clearTimeout(wsTimer);
      wsTimer = setTimeout(() => {
        wsTimer = null;
        fetchOverview(true);
      }, 280);
    });
    return () => {
      if (wsTimer) clearTimeout(wsTimer);
      if (typeof unsub === "function") unsub();
    };
  }, [subscribe, updateBookingData, fetchOverview]);

  const effectiveRoomSlug = data?.room_slug || currentRoomSlug || "asli-workspace";
  const allOutlets = useMemo(() => (Array.isArray(data?.outlets) ? data.outlets : []), [data]);
  const allBookings = useMemo(() => (Array.isArray(data?.bookings) ? data.bookings : []), [data]);
  const allInvoices = useMemo(() => (Array.isArray(data?.invoices) ? data.invoices : []), [data]);
  const teamMembers = useMemo(() => {
    if (Array.isArray(data?.team_members) && data.team_members.length > 0) return data.team_members;
    return (Array.isArray(users) ? users : []).filter(
      (u) => u && !u.is_bot && u.role !== "assistant" && u.status !== "deleted"
    );
  }, [data, users]);

  const scopedOutlets = useMemo(() => {
    if (!preferredOutletId) return allOutlets;
    const matched = allOutlets.filter((o) => o && o.id === preferredOutletId);
    return matched.length > 0 ? matched : allOutlets;
  }, [allOutlets, preferredOutletId]);

  const outletMap = useMemo(() => {
    const map = new Map();
    for (const o of allOutlets) {
      if (o?.id) map.set(o.id, o);
    }
    return map;
  }, [allOutlets]);

  const scopedBookings = useMemo(() => {
    return allBookings.filter(
      (b) => b && !b.deleted && (!preferredOutletId || b.outlet_id === preferredOutletId)
    );
  }, [allBookings, preferredOutletId]);

  const scopedBookingIds = useMemo(
    () => new Set(scopedBookings.map((b) => b.id)),
    [scopedBookings]
  );

  const scopedInvoices = useMemo(() => {
    return allInvoices.filter((inv) => {
      if (!inv || inv.deleted) return false;
      if (!preferredOutletId) return true;
      return inv.outlet_id === preferredOutletId || scopedBookingIds.has(inv.booking_id);
    });
  }, [allInvoices, preferredOutletId, scopedBookingIds]);

  const userMap = useMemo(() => {
    const map = new Map();
    if (appUserMap && typeof appUserMap === "object") {
      for (const u of Object.values(appUserMap)) {
        if (u?.user_id) map.set(u.user_id, u);
      }
    }
    for (const m of teamMembers) {
      if (m?.user_id) map.set(m.user_id, m);
    }
    return map;
  }, [appUserMap, teamMembers]);

  const selectedBooking = useMemo(
    () => allBookings.find((b) => b && b.id === selectedBookingId) || null,
    [allBookings, selectedBookingId]
  );

  const computed = useMemo(() => {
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

    const holdPriority = [];
    const upcomingAgenda = [];
    const confirmedBookings = [];

    for (let i = 0; i < scopedBookings.length; i += 1) {
      const b = scopedBookings[i];
      const stage = b.stage || "lead_in";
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
        if (stage === "hold_slot") {
          holdPriority.push({ b, diff, rank: 0 });
        } else if (stage === "lead_in" || stage === "follow_up") {
          holdPriority.push({ b, diff, rank: stage === "lead_in" ? 1 : 2 });
        }
        if (stage !== "completed" && (isUpcoming || stage === "hold_slot" || stage === "lead_in" || stage === "follow_up")) {
          const rank =
            diff !== null && diff === 0
              ? 0
              : stage === "hold_slot"
              ? 1
              : diff !== null && diff > 0 && diff <= 2
              ? 2
              : stage === "lead_in"
              ? 3
              : isUpcoming
              ? 4
              : 5;
          upcomingAgenda.push({ b, diff, rank });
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
        confirmedBookings.push({ b, diff });
      } else if (stage === "paid" || stage === "completed") {
        bookedCount += 1;
        bookedValue += amt;
        paidCount += 1;
        confirmedBookings.push({ b, diff });
      }
    }

    holdPriority.sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      return String(a.b.event_date || "9999").localeCompare(String(b.b.event_date || "9999"));
    });

    upcomingAgenda.sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      return String(a.b.event_date || "9999").localeCompare(String(b.b.event_date || "9999"));
    });

    confirmedBookings.sort((a, b) => {
      const aFuture = a.diff !== null && a.diff >= 0 ? 0 : 1;
      const bFuture = b.diff !== null && b.diff >= 0 ? 0 : 1;
      if (aFuture !== bFuture) return aFuture - bFuture;
      return String(a.b.event_date || "9999").localeCompare(String(b.b.event_date || "9999"));
    });

    const funnelStages = BOOKING_STAGES.map((st) => {
      const stageBookings = scopedBookings
        .filter((b) => (b.stage || "lead_in") === st.key)
        .sort((a, b) => {
          const valDiff = Number(b.total_amount || 0) - Number(a.total_amount || 0);
          if (valDiff !== 0) return valDiff;
          return String(a.event_date || "9999").localeCompare(String(b.event_date || "9999"));
        });
      const value = stageBookings.reduce((acc, b) => acc + Number(b.total_amount || 0), 0);
      return {
        ...st,
        count: stageBookings.length,
        value,
        bookings: stageBookings,
      };
    });

    const pendingInvoices = scopedInvoices
      .filter((inv) => inv.status !== "paid" && inv.status !== "verified")
      .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));

    const recentInvoices =
      pendingInvoices.length > 0
        ? pendingInvoices
        : [...scopedInvoices].sort((a, b) =>
            String(b.created_at || "").localeCompare(String(a.created_at || ""))
          );

    const picMap = new Map();
    for (const b of scopedBookings) {
      if (b.stage === "cancelled") continue;
      const pid = b.pic_user_id || "unassigned";
      if (!picMap.has(pid)) {
        const u = userMap.get(pid);
        picMap.set(pid, {
          user_id: pid,
          name: u?.name || b.pic_user_name || "Belum Ditentukan",
          user: u || { user_id: pid, name: b.pic_user_name || "?" },
          activeCount: 0,
          pipelineValue: 0,
          holdCount: 0,
          bookedCount: 0,
          bookedValue: 0,
          dpCollected: 0,
        });
      }
      const row = picMap.get(pid);
      const amt = Number(b.total_amount) || 0;
      row.activeCount += 1;
      row.pipelineValue += amt;
      if (b.stage === "hold_slot") row.holdCount += 1;
      if (b.stage === "dp_verified" || b.stage === "paid" || b.stage === "completed") {
        row.bookedCount += 1;
        row.bookedValue += amt;
      }
      if (b.dp_verified) {
        row.dpCollected += Number(b.dp_amount) || 0;
      }
    }
    const picRows = Array.from(picMap.values()).sort(
      (a, b) => b.pipelineValue - a.pipelineValue || b.activeCount - a.activeCount
    );

    const outletSummaries = scopedOutlets.map((o) => {
      const oBookings = scopedBookings.filter((b) => b.outlet_id === o.id && b.stage !== "cancelled");
      const oLocked = oBookings.filter(
        (b) => b.stage === "hold_slot" || b.stage === "dp_verified" || b.stage === "paid" || b.stage === "completed"
      );
      const oUpcoming = oBookings.filter((b) => {
        const d = daysUntilEvent(b.event_date, todayMs);
        return d !== null && d >= 0 && d <= 7;
      });
      const oValue = oBookings.reduce((acc, b) => acc + Number(b.total_amount || 0), 0);
      return {
        ...o,
        roomCount: Array.isArray(o.rooms) ? o.rooms.length : 0,
        activeCount: oBookings.length,
        lockedCount: oLocked.length,
        upcomingCount: oUpcoming.length,
        totalValue: oValue,
      };
    });

    return {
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
      funnelStages,
      holdPriority,
      upcomingAgenda,
      confirmedBookings,
      recentInvoices,
      pendingInvoiceCount: pendingInvoices.length,
      picRows,
      outletSummaries,
    };
  }, [scopedBookings, scopedInvoices, scopedOutlets, userMap]);

  const density = layout?.density || "spacious";
  const padCard =
    density === "compact" ? "p-4" : density === "normal" ? "p-5" : "p-5 sm:p-6";
  const sectionGap =
    density === "compact" ? "space-y-4" : density === "normal" ? "space-y-5" : "space-y-6";

  const visibleOrder = useMemo(() => {
    const rawOrder = Array.isArray(layout?.order) ? layout.order : SALES_WIDGET_KEYS;
    const normalized = [
      ...rawOrder.filter((k) => SALES_WIDGET_KEYS.includes(k)),
      ...SALES_WIDGET_KEYS.filter((k) => !rawOrder.includes(k)),
    ];
    return normalized.filter((k) => layout?.visible?.[k] !== false);
  }, [layout]);

  const pipelineTitle = activePipelineMeta?.name || "Booking F&B";
  const pipelineCompany = activePipelineMeta?.company_label || scopedOutlets[0]?.name || "";

  if (!data && loading) {
    return (
      <div className="space-y-5 animate-skeleton-fade" data-testid="b2c-dashboard-loading">
        <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-24 sm:h-28 rounded-2xl border border-border bg-surface/85 p-3.5 sm:p-5 space-y-3"
            >
              <div className="h-3 w-24 rounded-full bg-surface2 animate-pulse" />
              <div className="h-6 w-28 rounded-lg bg-surface2 animate-pulse" />
              <div className="h-2.5 w-32 rounded-full bg-surface2/80 animate-pulse" />
            </div>
          ))}
        </div>
        <div className="h-72 rounded-2xl border border-border bg-surface/85 p-5 space-y-4">
          <div className="h-4 w-48 rounded-full bg-surface2 animate-pulse" />
          <div className="h-48 w-full rounded-xl bg-surface2/70 animate-pulse" />
        </div>
      </div>
    );
  }

  const renderKpiWidget = () => (
    <section
      key="kpi"
      className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4"
      data-testid="b2c-widget-kpi"
    >
      <button
        type="button"
        onClick={() => navigate(buildSalesUrl())}
        className={`text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${padCard} transition-colors hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer min-w-0`}
      >
        <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
          <span className="truncate">Pipeline Booking Aktif</span>
          <TrendingUp size={15} className="text-brand shrink-0" />
        </div>
        <p className="mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight text-ink tabular-nums truncate">
          {formatCompactRupiah(computed.totalPipelineValue)}
        </p>
        <div className="mt-1 sm:mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] sm:text-xs text-sub tabular-nums">
          <span className="whitespace-nowrap">{computed.activeCount} client aktif</span>
          <span>·</span>
          <span className="whitespace-nowrap">{computed.leadsCount} lead & follow-up</span>
        </div>
      </button>

      <button
        type="button"
        onClick={() => navigate(buildSalesUrl())}
        className={`text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${padCard} transition-colors hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer min-w-0`}
      >
        <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
          <span className="truncate">Booked & Lunas</span>
          <Flame size={15} className="text-emerald-600 shrink-0" />
        </div>
        <div className="mt-2 sm:mt-2.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-lg sm:text-3xl font-extrabold tracking-tight text-emerald-600 dark:text-emerald-400 tabular-nums">
            {formatCompactRupiah(computed.bookedValue)}
          </span>
          <span className="text-[11px] sm:text-xs font-bold text-ink tabular-nums whitespace-nowrap">
            {computed.bookedCount} booking
          </span>
        </div>
        <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub tabular-nums leading-snug">
          {computed.bookedCount > 0
            ? `Jadwal terkunci resmi · ${computed.paidCount} lunas/selesai`
            : "Belum ada booking terverifikasi DP"}
        </p>
      </button>

      <button
        type="button"
        onClick={() => navigate(buildSalesUrl({ tab: "calendar" }))}
        className={`text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${padCard} transition-colors hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer min-w-0`}
      >
        <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
          <span className="truncate">Hold Slot / Tunggu DP</span>
          <AlertTriangle
            size={15}
            className={computed.holdsCount > 0 ? "text-amber-500 shrink-0" : "text-emerald-600 shrink-0"}
          />
        </div>
        <p
          className={`mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight tabular-nums ${
            computed.holdsCount > 0
              ? "text-amber-600 dark:text-amber-400"
              : "text-emerald-600 dark:text-emerald-400"
          }`}
        >
          {computed.holdsCount} Slot
        </p>
        <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub tabular-nums leading-snug">
          {computed.holdsCount > 0
            ? `Potensi ${formatCompactRupiah(computed.holdValue)} menunggu DP`
            : "Tidak ada hold menunggu verifikasi"}
        </p>
      </button>

      <button
        type="button"
        onClick={() => navigate(buildSalesUrl({ tab: "invoices" }))}
        className={`text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${padCard} transition-colors hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer min-w-0`}
      >
        <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
          <span className="truncate">Total DP Terverifikasi</span>
          <CalendarClock size={15} className="text-brand shrink-0" />
        </div>
        <p className="mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight text-ink tabular-nums truncate">
          {formatCompactRupiah(computed.dpCollected)}
        </p>
        <div className="mt-1 sm:mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] sm:text-xs text-sub tabular-nums">
          <span className="whitespace-nowrap">{computed.dpVerifiedCount} DP terverifikasi</span>
          <span>·</span>
          <span className="whitespace-nowrap">{computed.upcomingCount} acara 7 hari</span>
        </div>
      </button>
    </section>
  );

  const renderFunnelWidget = () => (
    <section
      key="funnel"
      className="grid grid-cols-1 gap-5 lg:grid-cols-12"
      data-testid="b2c-widget-funnel"
    >
      {/* Left: 7-Stage Booking Funnel */}
      <div
        ref={funnelContainerRef}
        className={`lg:col-span-7 overflow-visible rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${padCard}`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5 mb-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-bold text-ink">
                Funnel 7 Tahap Booking
              </h3>
              <span className="inline-flex items-center rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                B2C · {pipelineCompany || pipelineTitle}
              </span>
            </div>
            <p className="text-xs text-sub mt-0.5">
              Klik baris tahap untuk buka papan booking, atau klik nama client untuk detail acara
            </p>
          </div>
          <Link
            to={buildSalesUrl()}
            className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-brand hover:underline whitespace-nowrap"
          >
            Buka Papan <ChevronRight size={14} />
          </Link>
        </div>

        <div className="divide-y divide-slate-100/80 dark:divide-slate-800/70">
          {computed.funnelStages.map((st) => {
            const hasItems = st.count > 0;
            const visibleItems = st.bookings.slice(0, 3);
            const hiddenItems = st.bookings.slice(3);
            const isMoreOpen = openMoreStageKey === st.key;
            const openUpward = st.order >= 5;
            return (
              <div
                key={st.key}
                role="button"
                tabIndex={0}
                onClick={() => navigate(buildSalesUrl())}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    navigate(buildSalesUrl());
                  }
                }}
                className="group flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 py-2.5 first:pt-1.5 last:pb-1.5 px-2 -mx-2 rounded-xl transition-colors hover:bg-slate-50/90 dark:hover:bg-slate-800/50 cursor-pointer text-left"
              >
                <div className="flex items-center gap-2 sm:w-40 shrink-0 min-w-0">
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${
                      hasItems ? st.dotClass || "bg-brand" : "bg-slate-300 dark:bg-slate-600"
                    }`}
                  />
                  <span
                    className={`text-xs font-semibold truncate ${
                      hasItems ? "text-ink" : "text-slate-400 dark:text-slate-500"
                    }`}
                  >
                    {st.order}. {st.shortLabel || st.label}
                  </span>
                </div>

                <div className="flex-1 min-w-0 flex flex-wrap items-center gap-1.5 pl-4 sm:pl-0">
                  {hasItems ? (
                    <>
                      {visibleItems.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          title={`${b.full_name}${b.organization_name ? ` (${b.organization_name})` : ""} · ${formatCompactRupiah(b.total_amount)}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMoreStageKey(null);
                            setSelectedBookingId(b.id);
                          }}
                          className="inline-flex h-6 max-w-[165px] items-center gap-1 rounded-lg border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-[11px] font-medium text-ink shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition-colors hover:border-brand/50 hover:text-brand cursor-pointer"
                        >
                          {st.locksSlot && (
                            <Lock size={10} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
                          )}
                          <span className="truncate">{b.organization_name || b.full_name}</span>
                        </button>
                      ))}
                      {hiddenItems.length > 0 && (
                        <div
                          className="relative inline-flex"
                          onMouseEnter={() => openMorePopover(st.key)}
                          onMouseLeave={scheduleCloseMorePopover}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isMoreOpen) setOpenMoreStageKey(null);
                              else openMorePopover(st.key);
                            }}
                            aria-expanded={isMoreOpen}
                            className={`inline-flex h-6 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                              isMoreOpen
                                ? "border-brand/50 bg-brand/10 text-brand"
                                : "border-slate-200/90 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/80 text-sub hover:border-brand/50 hover:text-brand hover:bg-brand/5"
                            }`}
                          >
                            +{hiddenItems.length} lainnya
                          </button>

                          {isMoreOpen && (
                            <div
                              role="dialog"
                              aria-label={`${st.shortLabel || st.label} · ${hiddenItems.length} client lainnya`}
                              onMouseEnter={() => openMorePopover(st.key)}
                              onMouseLeave={scheduleCloseMorePopover}
                              onClick={(e) => e.stopPropagation()}
                              className={`absolute left-0 sm:left-auto sm:right-0 z-50 w-72 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl shadow-slate-900/12 dark:shadow-black/50 overflow-hidden ${
                                openUpward ? "bottom-full mb-1.5" : "top-full mt-1.5"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 px-3 py-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className={`h-2 w-2 rounded-full shrink-0 ${st.dotClass || "bg-brand"}`} />
                                  <span className="truncate text-[11px] font-bold text-ink">
                                    {st.order}. {st.shortLabel || st.label}
                                  </span>
                                </div>
                                <span className="shrink-0 rounded-md bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 px-1.5 py-0.5 text-[10px] font-bold text-sub tabular-nums">
                                  +{hiddenItems.length} lainnya
                                </span>
                              </div>

                              <div className="max-h-60 overflow-y-auto scroll-thin divide-y divide-slate-100 dark:divide-slate-800/80">
                                {hiddenItems.map((b) => (
                                  <button
                                    key={b.id}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setOpenMoreStageKey(null);
                                      setSelectedBookingId(b.id);
                                    }}
                                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate text-xs font-semibold text-ink">
                                        {b.organization_name || b.full_name}
                                      </p>
                                      <p className="truncate text-[10.5px] text-sub">
                                        {b.room_name || "Event Space"} · {formatDateId(b.event_date)}
                                      </p>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <span className="text-[11px] font-semibold text-sub tabular-nums">
                                        {Number(b.total_amount || 0) > 0 ? formatCompactRupiah(b.total_amount) : "Rp 0"}
                                      </span>
                                      <ChevronRight size={12} className="text-slate-400 shrink-0" />
                                    </div>
                                  </button>
                                ))}
                              </div>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMoreStageKey(null);
                                  navigate(buildSalesUrl());
                                }}
                                className="flex w-full items-center justify-center gap-1 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-2 text-[11px] font-bold text-brand hover:bg-brand/10 transition-colors cursor-pointer"
                              >
                                <span>Lihat semua {st.count} client di papan</span>
                                <ChevronRight size={12} />
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <span className="inline-flex h-6 items-center text-xs text-slate-300 dark:text-slate-700 select-none">
                      —
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 shrink-0 text-xs tabular-nums pl-4 sm:pl-0">
                  <span
                    className={`inline-flex h-6 min-w-[56px] items-center justify-center rounded-md px-1.5 text-[11px] font-bold whitespace-nowrap ${
                      hasItems
                        ? "bg-slate-100 text-ink dark:bg-slate-800 dark:text-slate-200"
                        : "text-slate-400 dark:text-slate-600 font-medium"
                    }`}
                  >
                    {st.count} client
                  </span>
                  <span
                    className={`whitespace-nowrap text-right min-w-[66px] ${
                      hasItems ? "font-semibold text-ink" : "text-slate-400 dark:text-slate-600"
                    }`}
                  >
                    {st.value > 0 ? formatCompactRupiah(st.value) : "Rp 0"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Hold Slot & Lead Menunggu DP */}
      <div
        className={`lg:col-span-5 flex flex-col justify-between rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${padCard}`}
      >
        <div>
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5 mb-4">
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-ink">
                Hold Slot &amp; Menunggu DP
              </h3>
              <p className="text-xs text-sub mt-0.5 tabular-nums">
                {computed.holdPriority.length} booking perlu konfirmasi slot atau pembayaran DP
              </p>
            </div>
            <Link
              to={buildSalesUrl({ tab: "calendar" })}
              className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-amber-600 hover:underline whitespace-nowrap"
            >
              Kalender <ChevronRight size={14} />
            </Link>
          </div>

          {computed.holdPriority.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center">
              <CheckCircle2 size={24} className="mx-auto text-emerald-600 mb-2" />
              <p className="text-xs font-bold text-ink">Semua slot sudah terverifikasi</p>
              <p className="text-xs text-sub mt-1">
                Tidak ada hold slot atau lead baru yang tertunda pembayarannya saat ini.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {computed.holdPriority.slice(0, 5).map(({ b, diff }) => {
                const st = STAGE_MAP[b.stage || "lead_in"];
                const endT = computeEndTime(b.start_time, b.duration_label, b.end_time);
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedBookingId(b.id)}
                    className="w-full py-3 first:pt-0 last:pb-0 text-left flex items-start justify-between gap-3 hover:opacity-85 transition-opacity cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="text-xs sm:text-sm font-bold text-ink truncate">
                          {b.organization_name || b.full_name}
                        </p>
                        {st && (
                          <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${st.badgeClass}`}>
                            {st.shortLabel}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-sub mt-0.5 truncate">
                        {b.room_name || "Ruangan"} · {formatDateId(b.event_date)}
                        {b.start_time ? ` · ${b.start_time}–${endT}` : ""}
                      </p>
                      <p className="text-[11px] text-sub mt-0.5 truncate">
                        {b.expected_pax || "-"} · PIC {b.pic_user_name || "-"}
                      </p>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <p className="text-xs font-bold text-ink whitespace-nowrap">
                        {Number(b.total_amount || 0) > 0 ? formatCompactRupiah(b.total_amount) : "Rp 0"}
                      </p>
                      <p
                        className={`text-[11px] font-semibold mt-0.5 whitespace-nowrap ${
                          diff !== null && diff >= 0 && diff <= 2
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        {diff === null
                          ? "Tanggal belum diisi"
                          : diff === 0
                          ? "Hari Ini"
                          : diff > 0
                          ? `H-${diff} Acara`
                          : `Lewat ${Math.abs(diff)}h`}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );

  const renderFollowupsWidget = () => (
    <section
      key="followups"
      className={`rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${padCard}`}
      data-testid="b2c-widget-followups"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5 mb-4">
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-bold text-ink">
            Jadwal Acara Terdekat &amp; Follow-Up Client
          </h3>
          <p className="text-xs text-sub mt-0.5">
            Prioritas acara 7 hari ke depan &amp; client yang perlu ditindaklanjuti — klik baris untuk detail booking
          </p>
        </div>
        <Link
          to={buildSalesUrl({ tab: "calendar" })}
          className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-brand hover:underline whitespace-nowrap"
        >
          Kalender Ruangan <ChevronRight size={14} />
        </Link>
      </div>

      {computed.upcomingAgenda.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center">
          <CalendarCheck size={24} className="mx-auto text-sub mb-2 opacity-60" />
          <p className="text-xs font-bold text-ink">Belum ada jadwal acara atau follow-up booking aktif</p>
          <button
            type="button"
            onClick={() => onCreateOpenChange?.(true)}
            className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-bold text-white cursor-pointer"
          >
            <Plus size={13} /> Tambah Booking
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {computed.upcomingAgenda.slice(0, 6).map(({ b, diff }) => {
            const st = STAGE_MAP[b.stage || "lead_in"];
            const out = outletMap.get(b.outlet_id);
            const endT = computeEndTime(b.start_time, b.duration_label, b.end_time);
            const waUrl = buildWhatsAppLink(
              b.phone,
              `Halo Kak ${b.full_name}, saya dari tim ${out?.name || pipelineCompany || "Beezy Coffee Space"} ingin konfirmasi rencana booking ${b.room_name || "ruangan"} (${b.booking_code}) tanggal ${formatDateId(b.event_date)}.`
            );
            const urgent = b.stage === "hold_slot" || (diff !== null && diff >= 0 && diff <= 2);

            return (
              <div
                key={b.id}
                onClick={() => setSelectedBookingId(b.id)}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 -mx-2 px-2 rounded-xl transition-colors cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-xs sm:text-sm font-bold text-ink">
                      {b.organization_name ? `${b.organization_name} · ${b.full_name}` : b.full_name}
                    </span>
                    <span className="text-xs text-sub">·</span>
                    <span className="text-xs text-sub">{b.room_name || "Event Space"}</span>
                    {st && (
                      <>
                        <span className="text-xs text-sub">·</span>
                        <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${st.badgeClass}`}>
                          {st.shortLabel}
                        </span>
                      </>
                    )}
                  </div>
                  <p className="text-xs text-ink/90 mt-1 line-clamp-1">
                    {b.event_description || `${b.expected_pax || "Acara"} · ${b.booking_type || "Individual"}`}
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <div className="text-left sm:text-right tabular-nums">
                    <p
                      className={`text-xs font-bold ${
                        urgent
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-ink"
                      }`}
                    >
                      {formatDateId(b.event_date)}
                      {b.start_time ? ` · ${b.start_time}–${endT}` : ""}
                    </p>
                    <p className="text-[11px] text-sub">
                      {b.booking_code} · PIC {b.pic_user_name || "-"}
                    </p>
                  </div>

                  <div
                    className="flex items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Hubungi Client via WhatsApp"
                        className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                      >
                        <MessageCircle size={14} />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate(buildSalesUrl({ tab: "invoices" }))}
                      title="Buka Invoice Studio"
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-brand hover:bg-brand/10 cursor-pointer"
                    >
                      <RupiahReceiptIcon size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );

  const renderLegalInvoiceWidget = () => (
    <section
      key="legal_invoice"
      className="grid grid-cols-1 gap-5 lg:grid-cols-2"
      data-testid="b2c-widget-invoices-outlets"
    >
      {/* Left: Invoice DP & Pelunasan */}
      <div
        className={`rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${padCard}`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5 mb-4">
          <div className="flex items-center gap-2 min-w-0">
            <RupiahReceiptIcon size={16} className="text-amber-600 shrink-0" />
            <h3 className="text-sm sm:text-base font-bold text-ink truncate">
              Tagihan Invoice DP &amp; Pelunasan
            </h3>
          </div>
          <Link
            to={buildSalesUrl({ tab: "invoices" })}
            className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-amber-600 hover:underline whitespace-nowrap"
          >
            Invoice Studio <ChevronRight size={14} />
          </Link>
        </div>

        {computed.recentInvoices.length === 0 ? (
          <p className="py-6 text-center text-xs text-sub">
            Belum ada tagihan invoice DP atau pelunasan yang diterbitkan.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {computed.recentInvoices.slice(0, 5).map((inv) => {
              const statusMeta = INVOICE_STATUS_META[inv.status] || {
                label: inv.status || "Draf",
                cls: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300",
              };
              const isPaid = inv.status === "paid" || inv.status === "verified";
              return (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => {
                    if (inv.booking_id) setSelectedBookingId(inv.booking_id);
                    else navigate(buildSalesUrl({ tab: "invoices" }));
                  }}
                  className="w-full py-3 first:pt-0 last:pb-0 text-left flex items-center justify-between gap-3 hover:opacity-85 transition-opacity cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs sm:text-sm font-bold text-ink truncate">
                        {inv.client_name || inv.organization_name || "Client Booking"}
                      </p>
                      <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${statusMeta.cls}`}>
                        {statusMeta.label}
                      </span>
                    </div>
                    <p className="text-xs text-sub mt-0.5 truncate">
                      {inv.invoice_number || "INV"} ·{" "}
                      {inv.invoice_type === "dp"
                        ? "Invoice DP"
                        : inv.invoice_type === "settlement"
                        ? "Pelunasan"
                        : "Tagihan Penuh"}
                    </p>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <p
                      className={`text-xs font-bold ${
                        isPaid
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-amber-600 dark:text-amber-400"
                      }`}
                    >
                      {formatCompactRupiah(inv.amount || inv.total_amount)}
                    </p>
                    <p className="text-[11px] text-sub">
                      {inv.due_date ? `Tempo ${formatDateId(inv.due_date)}` : "Tanpa tempo"}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right: Outlet & Ruangan */}
      <div
        className={`rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${padCard}`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5 mb-4">
          <div className="flex items-center gap-2 min-w-0">
            <Store size={16} className="text-brand shrink-0" />
            <h3 className="text-sm sm:text-base font-bold text-ink truncate">
              Outlet &amp; Kapasitas Ruangan
            </h3>
          </div>
          <Link
            to={buildSalesUrl({ tab: "settings" })}
            className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-brand hover:underline whitespace-nowrap"
          >
            Kelola Outlet <ChevronRight size={14} />
          </Link>
        </div>

        {computed.outletSummaries.length === 0 ? (
          <p className="py-6 text-center text-xs text-sub">
            Belum ada outlet F&amp;B terdaftar pada pipeline ini.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {computed.outletSummaries.map((out) => (
              <button
                key={out.id}
                type="button"
                onClick={() => navigate(buildSalesUrl({ tab: "calendar" }))}
                className="w-full py-3 first:pt-0 last:pb-0 text-left flex items-center justify-between gap-3 hover:opacity-85 transition-opacity cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs sm:text-sm font-bold text-ink truncate">
                    {out.name}
                  </p>
                  <p className="text-xs text-sub mt-0.5 truncate">
                    {out.roomCount} ruangan · {out.lockedCount} slot terkunci · {out.upcomingCount} acara 7 hari
                  </p>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <p className="text-xs font-bold text-ink">
                    {formatCompactRupiah(out.totalValue)}
                  </p>
                  <p className="text-[11px] text-sub">
                    {out.activeCount} client aktif
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );

  const renderPicPerformanceWidget = () => (
    <section
      key="pic_performance"
      className={`rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${padCard}`}
      data-testid="b2c-widget-pic-performance"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5 mb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Users size={16} className="text-brand shrink-0" />
            <h3 className="text-sm sm:text-base font-bold text-ink">
              Performa Booking per PIC
            </h3>
          </div>
          <p className="text-xs text-sub mt-0.5">
            Rekap client aktif, potensi booking, slot hold, dan nilai DP yang diamankan tiap PIC
          </p>
        </div>
        <span className="text-xs font-semibold text-sub tabular-nums shrink-0">
          {computed.picRows.length} PIC aktif
        </span>
      </div>

      {computed.picRows.length === 0 ? (
        <p className="py-6 text-center text-xs text-sub">
          Belum ada data booking per PIC.
        </p>
      ) : (
        <div className="overflow-x-auto -mx-2 px-2 py-1 scroll-thin">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-bold text-sub">
                <th className="py-2.5 pl-3 pr-4 whitespace-nowrap">PIC Booking</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Client Aktif</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Potensi Booking</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Hold Slot</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Booked &amp; Lunas</th>
                <th className="py-2.5 pl-3 pr-3 text-right whitespace-nowrap">DP Terverifikasi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {computed.picRows.map((row) => (
                <tr
                  key={row.user_id}
                  onClick={() => navigate(buildSalesUrl())}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                >
                  <td className="py-3.5 pl-3 pr-4">
                    <div className="flex items-center gap-3 min-w-[160px]">
                      <Avatar user={row.user} size={28} showStatus={false} className="shrink-0" />
                      <span className="font-bold text-ink whitespace-nowrap">{row.name}</span>
                    </div>
                  </td>
                  <td className="py-3.5 px-3 text-right font-semibold text-ink tabular-nums whitespace-nowrap">
                    {row.activeCount}
                  </td>
                  <td className="py-3.5 px-3 text-right font-bold text-ink tabular-nums whitespace-nowrap">
                    {formatRupiah(row.pipelineValue)}
                  </td>
                  <td
                    className={`py-3.5 px-3 text-right font-bold tabular-nums whitespace-nowrap ${
                      row.holdCount > 0 ? "text-amber-600 dark:text-amber-400" : "text-sub"
                    }`}
                  >
                    {row.holdCount}
                  </td>
                  <td className="py-3.5 px-3 text-right font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                    {row.bookedCount} · {formatCompactRupiah(row.bookedValue)}
                  </td>
                  <td className="py-3.5 pl-3 pr-3 text-right font-bold text-ink tabular-nums whitespace-nowrap">
                    {formatCompactRupiah(row.dpCollected)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );

  const renderClientLifecycleWidget = () => (
    <section
      key="client_lifecycle"
      className={`rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${padCard}`}
      data-testid="b2c-widget-confirmed"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5 mb-4">
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-bold text-ink">
            Booking Terkonfirmasi &amp; Acara Selesai
          </h3>
          <p className="text-xs text-sub mt-0.5">
            Daftar event yang sudah kunci DP, lunas, atau selesai dilaksanakan
          </p>
        </div>
        <Link
          to={buildSalesUrl({ tab: "calendar" })}
          className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-emerald-600 hover:underline whitespace-nowrap"
        >
          Lihat Kalender <ChevronRight size={14} />
        </Link>
      </div>

      {computed.confirmedBookings.length === 0 ? (
        <p className="py-6 text-center text-xs text-sub">
          Belum ada booking yang DP-nya terverifikasi atau berstatus lunas.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {computed.confirmedBookings.slice(0, 6).map(({ b, diff }) => {
            const st = STAGE_MAP[b.stage || "dp_verified"];
            const endT = computeEndTime(b.start_time, b.duration_label, b.end_time);
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelectedBookingId(b.id)}
                className="text-left rounded-xl border border-slate-200/80 dark:border-slate-800 p-4 transition-colors hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs sm:text-sm font-bold text-ink truncate">
                    {b.organization_name || b.full_name}
                  </p>
                  <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                    {formatCompactRupiah(b.total_amount)}
                  </span>
                </div>
                <p className="text-[11px] text-sub mt-0.5 truncate">
                  {b.room_name || "Event Space"} · {b.expected_pax || "-"}
                </p>

                <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-[11px] tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sub flex items-center gap-1">
                      <CalendarDays size={11} /> Tanggal Acara
                    </span>
                    <span className="font-semibold text-ink">
                      {formatDateId(b.event_date)}
                      {b.start_time ? ` · ${b.start_time}–${endT}` : ""}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sub">Status Pembayaran</span>
                    {st && (
                      <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${st.badgeClass}`}>
                        {st.shortLabel}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sub flex items-center gap-1">
                      <Clock size={11} /> Hitung Mundur
                    </span>
                    <span
                      className={`font-bold ${
                        diff !== null && diff >= 0 && diff <= 3
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-ink"
                      }`}
                    >
                      {diff === null
                        ? "-"
                        : diff === 0
                        ? "Hari Ini"
                        : diff > 0
                        ? `H-${diff} lagi`
                        : "Sudah lewat"}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );

  const widgetRenderers = {
    kpi: renderKpiWidget,
    funnel: renderFunnelWidget,
    followups: renderFollowupsWidget,
    legal_invoice: renderLegalInvoiceWidget,
    pic_performance: renderPicPerformanceWidget,
    client_lifecycle: renderClientLifecycleWidget,
  };

  return (
    <div className={sectionGap} data-testid="b2c-dashboard-section">
      {visibleOrder.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center bg-white/70 dark:bg-slate-900/60">
          <LayoutGrid size={28} className="mx-auto text-sub mb-2.5" />
          <h3 className="font-bold text-ink text-base">
            Semua widget Booking F&amp;B disembunyikan
          </h3>
          <p className="text-sub text-xs mt-1 max-w-md mx-auto">
            Aktifkan kembali widget yang ingin Anda pantau melalui tombol Atur Tata Letak di pojok kanan atas.
          </p>
          {onResetLayout && (
            <button
              type="button"
              onClick={onResetLayout}
              className="btn-accent mt-4 px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw size={14} /> Reset ke Tampilan Standar
            </button>
          )}
        </div>
      ) : (
        visibleOrder.map((key) => widgetRenderers[key]?.())
      )}

      {/* Create Booking Modal */}
      {Boolean(createOpen) && (
        <Suspense fallback={null}>
          <BookingCreateModal
            open={Boolean(createOpen)}
            onClose={() => onCreateOpenChange?.(false)}
            outlets={scopedOutlets}
            bookings={allBookings}
            teamMembers={teamMembers}
            currentUserId={me?.user_id || ""}
            initialPreset={preferredOutletId ? { outlet_id: preferredOutletId } : null}
            onCreated={(newBk, newInv) => {
              updateBookingData((prev) => ({
                ...prev,
                bookings: [newBk, ...(prev.bookings || [])],
                invoices: newInv
                  ? [newInv, ...(prev.invoices || []).filter((i) => i.id !== newInv.id)]
                  : prev.invoices || [],
              }));
              onCreateOpenChange?.(false);
            }}
          />
        </Suspense>
      )}

      {/* Booking Detail Drawer */}
      {Boolean(selectedBooking) && (
        <Suspense fallback={null}>
          <BookingDetailDrawer
            booking={selectedBooking}
            outlets={allOutlets}
            allBookings={allBookings}
            invoices={allInvoices}
            teamMembers={teamMembers}
            roomSlug={effectiveRoomSlug}
            onClose={() => setSelectedBookingId(null)}
            onUpdated={(updatedBk, syncedInvs) => {
              updateBookingData((prev) => ({
                ...prev,
                bookings: (prev.bookings || []).map((b) =>
                  b.id === updatedBk.id ? updatedBk : b
                ),
                invoices:
                  Array.isArray(syncedInvs) && syncedInvs.length > 0
                    ? (prev.invoices || []).map(
                        (inv) => syncedInvs.find((s) => s.id === inv.id) || inv
                      )
                    : prev.invoices,
              }));
            }}
            onDeleted={(deletedId) => {
              setSelectedBookingId(null);
              updateBookingData((prev) => ({
                ...prev,
                bookings: (prev.bookings || []).filter((b) => b.id !== deletedId),
              }));
            }}
            onCreateInvoice={() => {
              setSelectedBookingId(null);
              navigate(buildSalesUrl({ tab: "invoices" }));
            }}
            onOpenInvoice={() => {
              setSelectedBookingId(null);
              navigate(buildSalesUrl({ tab: "invoices" }));
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
