import { Suspense, startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  TrendingUp,
  BarChart3,
  CalendarClock,
  Scale,
  Users,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  MessageCircle,
  Mail,
  Plus,
  Clock,
  RotateCcw,
  LayoutGrid,
  Flame,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../context/AppContext";
import { api, invalidateApiGetCache } from "../../lib/api";
import { Avatar } from "../../components/common";
import { RupiahReceiptIcon } from "../marketplace/catalogAssets";
import { lazyWithRetry } from "../../lib/lazyWithRetry";
const SalesDealDrawer = lazyWithRetry(() => import("../sales/SalesDealDrawer"), "sales_deal_drawer");
const BookingDashboardSection = lazyWithRetry(() => import("./BookingDashboardSection"), "booking_dashboard_section");
import {
  getLocalizedSalesStages,
  getLocalizedLegalStatusOptions,
  getLocalizedLegalPositionOptions,
  getLocalizedInvoiceStatusOptions,
  isLateStageDeal,
  formatIdrCurrency,
  formatCompactIdr,
  formatShortDateId,
  formatRelativeDayLabel,
  buildSalesWhatsAppUrl,
  buildSalesMailtoUrl,
} from "../../lib/salesUtils";
import {
  readCachedSalesOverview as readCachedOverview,
  writeCachedSalesOverview as writeCachedOverview,
  clearCachedSalesOverview,
  getInitialSalesOverview,
} from "../../lib/salesCache";
import {
  readCachedBookingOverview,
  writeCachedBookingOverview,
} from "../../lib/bookingCache";
import { getRecentBootstrapDashboard, isBootstrapInFlight } from "../../lib/bootstrapCaches";

import {
  SALES_WIDGET_KEYS,
  DEFAULT_SALES_DASHBOARD_LAYOUT,
  SALES_DASHBOARD_WIDGET_META,
} from "./salesDashboardConfig";
export {
  SALES_WIDGET_KEYS,
  DEFAULT_SALES_DASHBOARD_LAYOUT,
  SALES_DASHBOARD_WIDGET_META,
};

function daysUntilIso(isoDate) {
  if (!isoDate) return null;
  const target = new Date(`${String(isoDate).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

export default function SalesDashboardOverview({
  layout = DEFAULT_SALES_DASHBOARD_LAYOUT,
  createOpen = false,
  onCreateOpenChange,
  onResetLayout,
  activePipelineId: propActivePipelineId,
  onSelectPipeline: propOnSelectPipeline,
}) {
  const { me, users, userMap: appUserMap, accessibleSalesPipelines = [], subscribe, reloadTasks, t } = useApp();
  const navigate = useNavigate();

  const currentUserId = me?.user_id || null;
  const [internalPipelineId, setInternalPipelineId] = useState(
    () => (Array.isArray(accessibleSalesPipelines) && accessibleSalesPipelines[0]?.id) || "default"
  );
  const pipelineList = useMemo(() => {
    if (Array.isArray(accessibleSalesPipelines) && accessibleSalesPipelines.length > 0) {
      return accessibleSalesPipelines;
    }
    return [{ id: "default", name: t("sales_page_title", "Sales Pipeline"), is_default: true, pipeline_mode: "b2b" }];
  }, [accessibleSalesPipelines, t]);

  const requestedPipelineId = propActivePipelineId || internalPipelineId;
  const activePipelineMeta = useMemo(
    () => pipelineList.find((p) => p.id === requestedPipelineId) || pipelineList[0] || { id: "default", pipeline_mode: "b2b" },
    [pipelineList, requestedPipelineId]
  );
  const activePipelineId = activePipelineMeta?.id || "default";
  const isB2cMode = activePipelineMeta?.pipeline_mode === "b2c";

  const handleSwitchPipeline = useCallback(
    (nextId) => {
      if (!nextId || nextId === activePipelineId) return;
      startTransition(() => {
        if (typeof propOnSelectPipeline === "function") {
          propOnSelectPipeline(nextId);
        } else {
          setInternalPipelineId(nextId);
        }
      });
    },
    [activePipelineId, propOnSelectPipeline]
  );

  const buildSalesUrl = useCallback(
    (extraParams = {}) => {
      const params = new URLSearchParams();
      if (activePipelineId && activePipelineId !== "default") {
        params.set("pipeline", activePipelineId);
      }
      Object.entries(extraParams).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
      });
      const qs = params.toString();
      return qs ? `/sales?${qs}` : "/sales";
    },
    [activePipelineId]
  );

  const [overview, setOverview] = useState(() => {
    if (isB2cMode) return null;
    const recentBoot = getRecentBootstrapDashboard(currentUserId);
    if (
      recentBoot?.sales_overview &&
      Array.isArray(recentBoot.sales_overview.deals) &&
      (recentBoot.sales_overview.active_pipeline_id || "default") === activePipelineId
    ) {
      return recentBoot.sales_overview;
    }
    return getInitialSalesOverview(currentUserId, activePipelineId);
  });
  const [loading, setLoading] = useState(() => {
    if (isB2cMode) return false;
    const recentBoot = getRecentBootstrapDashboard(currentUserId);
    if (
      recentBoot?.sales_overview &&
      Array.isArray(recentBoot.sales_overview.deals) &&
      (recentBoot.sales_overview.active_pipeline_id || "default") === activePipelineId
    ) {
      return false;
    }
    return !readCachedOverview(currentUserId, activePipelineId);
  });
  const [selectedDealId, setSelectedDealId] = useState(null);
  const [openMoreStageKey, setOpenMoreStageKey] = useState(null);
  const moreHoverTimerRef = useRef(null);
  const funnelContainerRef = useRef(null);
  const prefetchedSiblingsRef = useRef(new Set());
  const lastBootstrapSalesAtRef = useRef(
    getRecentBootstrapDashboard(currentUserId)?.sales_overview ? getRecentBootstrapDashboard(currentUserId).at : 0
  );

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

  const latestPipeIdRef = useRef(activePipelineId);
  latestPipeIdRef.current = activePipelineId;
  const overviewSeqRef = useRef(0);

  const loadOverview = useCallback(async ({ silent = false, bypassCache = true } = {}) => {
    if (isB2cMode) return;
    const targetPipeId = activePipelineId || "default";
    const seq = ++overviewSeqRef.current;
    const cached = readCachedOverview(currentUserId, targetPipeId);
    if (!silent && !cached) setLoading(true);
    if (bypassCache) invalidateApiGetCache("/sales");
    try {
      const { data } = await api.get("/sales/overview", {
        params: { pipeline_id: targetPipeId },
      });
      if (seq !== overviewSeqRef.current || latestPipeIdRef.current !== targetPipeId) return;
      if (data) {
        const resolvedId = data.active_pipeline_id || targetPipeId;
        writeCachedOverview(data, currentUserId, resolvedId);
        setOverview(data);
      }
    } catch (err) {
      if (seq !== overviewSeqRef.current || latestPipeIdRef.current !== targetPipeId) return;
      setOverview((prev) =>
        prev && (prev.active_pipeline_id || "default") === targetPipeId
          ? prev
          : { active_pipeline_id: targetPipeId, deals: [], metrics: {} }
      );
      if (!silent) {
        toast.error(err?.response?.data?.detail || "Gagal memuat ringkasan Sales Pipeline");
      }
    } finally {
      if (seq === overviewSeqRef.current) setLoading(false);
    }
  }, [currentUserId, activePipelineId, isB2cMode]);

  const prefetchPipelineSibling = useCallback(
    (targetPipeline) => {
      if (!targetPipeline?.id || targetPipeline.id === activePipelineId) return;
      if (targetPipeline.pipeline_mode === "b2c") {
        if (prefetchedSiblingsRef.current.has("__b2c__") || readCachedBookingOverview(currentUserId)) {
          return;
        }
        prefetchedSiblingsRef.current.add("__b2c__");
        api
          .get("/bookings/overview")
          .then(({ data }) => {
            if (data) writeCachedBookingOverview(data, currentUserId);
          })
          .catch(() => {
            prefetchedSiblingsRef.current.delete("__b2c__");
          });
        return;
      }
      if (
        prefetchedSiblingsRef.current.has(targetPipeline.id) ||
        readCachedOverview(currentUserId, targetPipeline.id)
      ) {
        return;
      }
      prefetchedSiblingsRef.current.add(targetPipeline.id);
      api
        .get("/sales/overview", { params: { pipeline_id: targetPipeline.id } })
        .then(({ data }) => {
          if (data) {
            writeCachedOverview(data, currentUserId, data.active_pipeline_id || targetPipeline.id);
          }
        })
        .catch(() => {
          prefetchedSiblingsRef.current.delete(targetPipeline.id);
        });
    },
    [activePipelineId, currentUserId]
  );

  // Warm sibling pipeline caches shortly after mount so switching sub-menus is instantaneous
  useEffect(() => {
    if (!Array.isArray(pipelineList) || pipelineList.length < 2) return undefined;
    const timer = setTimeout(() => {
      pipelineList.forEach((p) => {
        if (p?.id && p.id !== activePipelineId) {
          prefetchPipelineSibling(p);
        }
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [pipelineList, activePipelineId, prefetchPipelineSibling]);

  useEffect(() => {
    setSelectedDealId(null);
    setOpenMoreStageKey(null);
    if (isB2cMode) {
      setLoading(false);
      return undefined;
    }
    const recentBoot = getRecentBootstrapDashboard(currentUserId);
    if (
      recentBoot?.sales_overview &&
      Array.isArray(recentBoot.sales_overview.deals) &&
      (recentBoot.sales_overview.active_pipeline_id || "default") === activePipelineId
    ) {
      lastBootstrapSalesAtRef.current = recentBoot.at;
      writeCachedOverview(recentBoot.sales_overview, currentUserId, activePipelineId);
      setOverview(recentBoot.sales_overview);
      setLoading(false);
      return undefined;
    }
    const cached = readCachedOverview(currentUserId, activePipelineId);
    if (cached) {
      setOverview((prev) => (prev === cached ? prev : cached));
      setLoading(false);
    } else {
      setOverview((prev) =>
        prev && (prev.active_pipeline_id || "default") === activePipelineId ? prev : null
      );
      setLoading(true);
    }
    if (Date.now() - lastBootstrapSalesAtRef.current < 4000 && cached) {
      return undefined;
    }
    if (!cached && !isBootstrapInFlight()) {
      loadOverview({ silent: false, bypassCache: false });
      return undefined;
    }
    const delayMs = cached ? 1200 : 350;
    const timer = setTimeout(() => {
      if (Date.now() - lastBootstrapSalesAtRef.current < 4000 && cached) return;
      const latestBoot = getRecentBootstrapDashboard(currentUserId);
      if (
        latestBoot?.sales_overview &&
        Array.isArray(latestBoot.sales_overview.deals) &&
        (latestBoot.sales_overview.active_pipeline_id || "default") === activePipelineId
      ) {
        lastBootstrapSalesAtRef.current = latestBoot.at;
        setOverview(latestBoot.sales_overview);
        setLoading(false);
        return;
      }
      loadOverview({ silent: Boolean(cached), bypassCache: true });
    }, delayMs);
    return () => clearTimeout(timer);
  }, [currentUserId, activePipelineId, isB2cMode, loadOverview]);

  useEffect(() => {
    if (!subscribe) return undefined;
    return subscribe((msg) => {
      if (msg?.type === "bootstrap:dashboard" && msg.sales_overview && Array.isArray(msg.sales_overview.deals)) {
        const bootPipeId = msg.sales_overview.active_pipeline_id || "default";
        writeCachedOverview(msg.sales_overview, currentUserId, bootPipeId);
        if (!isB2cMode && bootPipeId === activePipelineId) {
          lastBootstrapSalesAtRef.current = Date.now();
          setOverview(msg.sales_overview);
          setLoading(false);
        }
        return;
      }
      if (
        msg?.type === "sales:changed" ||
        msg?.type === "tasks:changed" ||
        msg?.type === "users:changed" ||
        msg?.type === "workspace:changed"
      ) {
        clearCachedSalesOverview(currentUserId, isB2cMode ? null : activePipelineId);
        if (!isB2cMode) {
          loadOverview({ silent: true, bypassCache: true });
        }
      }
    });
  }, [subscribe, loadOverview, currentUserId, activePipelineId, isB2cMode]);

  const effectiveOverview = useMemo(() => {
    if (!overview) return null;
    const ovPipeId = overview.active_pipeline_id || "default";
    return ovPipeId === activePipelineId ? overview : null;
  }, [overview, activePipelineId]);

  const deals = useMemo(
    () => (Array.isArray(effectiveOverview?.deals) ? effectiveOverview.deals : []),
    [effectiveOverview]
  );

  const directory = useMemo(() => {
    if (Array.isArray(effectiveOverview?.directory) && effectiveOverview.directory.length > 0) {
      return effectiveOverview.directory;
    }
    if (Array.isArray(effectiveOverview?.team_members) && effectiveOverview.team_members.length > 0) {
      return effectiveOverview.team_members;
    }
    return (Array.isArray(users) ? users : []).filter(
      (u) => u && !u.is_bot && u.role !== "assistant" && u.status !== "deleted"
    );
  }, [effectiveOverview, users]);

  const userMap = useMemo(() => {
    const map = new Map();
    if (appUserMap && typeof appUserMap === "object") {
      for (const u of Object.values(appUserMap)) {
        if (u?.user_id) map.set(u.user_id, u);
      }
    }
    for (const u of directory) {
      if (u?.user_id) map.set(u.user_id, u);
    }
    return map;
  }, [directory, appUserMap]);

  const selectedDeal = useMemo(
    () => deals.find((d) => d.id === selectedDealId) || null,
    [deals, selectedDealId]
  );

  const localizedStages = useMemo(() => getLocalizedSalesStages(t), [t]);
  const localizedStageMap = useMemo(
    () => Object.fromEntries(localizedStages.map((s) => [s.key, s])),
    [localizedStages]
  );
  const localizedLegalStatusMap = useMemo(
    () => Object.fromEntries(getLocalizedLegalStatusOptions(t).map((s) => [s.key, s])),
    [t]
  );
  const localizedLegalPosMap = useMemo(
    () => Object.fromEntries(getLocalizedLegalPositionOptions(t).map((s) => [s.key, s])),
    [t]
  );
  const localizedInvoiceStatusMap = useMemo(() => {
    const base = Object.fromEntries(getLocalizedInvoiceStatusOptions(t).map((s) => [s.key, s]));
    return {
      ...base,
      received_by_client: base.sent,
      received: base.sent,
      processing: base.sent,
      partial: base.sent,
    };
  }, [t]);

  const computed = useMemo(() => {
    const activeDeals = deals.filter(
      (d) => d.stage !== "closed_won" && d.stage !== "closed_lost"
    );
    const wonDeals = deals.filter((d) => d.stage === "closed_won");
    const lostDeals = deals.filter((d) => d.stage === "closed_lost");
    const closedTotal = wonDeals.length + lostDeals.length;
    const winRatePct = closedTotal > 0 ? Math.round((wonDeals.length / closedTotal) * 100) : 0;

    const lateStageDeals = activeDeals.filter((d) => isLateStageDeal(d));
    const lateStageValue = lateStageDeals.reduce((acc, d) => acc + Number(d.deal_value || 0), 0);
    const lateProposalCount = lateStageDeals.filter((d) => d.stage === "proposal_negotiation").length;
    const latePksCount = lateStageDeals.filter((d) => d.stage === "pks").length;
    const latePoCount = lateStageDeals.filter((d) => d.stage === "po_invoice").length;

    const totalPipelineValue = activeDeals.reduce(
      (acc, d) => acc + Number(d.deal_value || 0),
      0
    );
    const totalWonValue = wonDeals.reduce((acc, d) => acc + Number(d.deal_value || 0), 0);

    const stalledDeals = activeDeals
      .filter((d) => d.is_stalled || d.is_aging_breached)
      .sort((a, b) => Number(b.days_in_stage || 0) - Number(a.days_in_stage || 0));
    const stalledValue = stalledDeals.reduce((acc, d) => acc + Number(d.deal_value || 0), 0);

    const avgDaysInStage =
      activeDeals.length > 0
        ? Math.round(
            activeDeals.reduce((acc, d) => acc + Number(d.days_in_stage || 0), 0) /
              activeDeals.length
          )
        : 0;

    const withNextAction = activeDeals.filter((d) => d.has_next_action).length;
    const coveragePct =
      activeDeals.length > 0 ? Math.round((withNextAction / activeDeals.length) * 100) : 100;

    const funnelStages = localizedStages.map((st) => {
      const stageDeals = deals
        .filter((d) => d.stage === st.key)
        .sort((a, b) => Number(b.deal_value || 0) - Number(a.deal_value || 0));
      const value = stageDeals.reduce((acc, d) => acc + Number(d.deal_value || 0), 0);
      return {
        ...st,
        count: stageDeals.length,
        value,
        deals: stageDeals,
      };
    });
    const maxStageCount = Math.max(1, ...funnelStages.map((s) => s.count));

    const followupDeals = activeDeals
      .filter(
        (d) =>
          d.is_next_action_overdue ||
          d.is_next_action_today ||
          d.is_missing_next_action ||
          Boolean(d.next_action_date)
      )
      .sort((a, b) => {
        const score = (x) => {
          if (x.is_next_action_overdue) return 0;
          if (x.is_missing_next_action) return 1;
          if (x.is_next_action_today) return 2;
          return 3;
        };
        const diff = score(a) - score(b);
        if (diff !== 0) return diff;
        return String(a.next_action_date || "9999").localeCompare(
          String(b.next_action_date || "9999")
        );
      });

    const legalQueue = deals.filter(
      (d) =>
        d.is_waiting_legal ||
        (d.nda_status && d.nda_status !== "not_started" && d.nda_status !== "signed") ||
        (d.pks_status && d.pks_status !== "not_started" && d.pks_status !== "signed")
    );

    const invoiceQueue = deals
      .filter(
        (d) =>
          d.is_invoice_overdue ||
          (d.invoice_status && d.invoice_status !== "not_sent" && d.invoice_status !== "paid")
      )
      .sort((a, b) => Number(Boolean(b.is_invoice_overdue)) - Number(Boolean(a.is_invoice_overdue)));

    const picMap = new Map();
    for (const d of deals) {
      const pid = d.sales_owner_id || "unassigned";
      if (!picMap.has(pid)) {
        const u = userMap.get(pid);
        picMap.set(pid, {
          user_id: pid,
          name: u?.name || d.sales_owner_name || "Belum Ditentukan",
          user: u || { user_id: pid, name: d.sales_owner_name || "?" },
          activeCount: 0,
          pipelineValue: 0,
          stalledCount: 0,
          wonCount: 0,
          wonValue: 0,
          lostCount: 0,
        });
      }
      const row = picMap.get(pid);
      if (d.stage === "closed_won") {
        row.wonCount += 1;
        row.wonValue += Number(d.deal_value || 0);
      } else if (d.stage === "closed_lost") {
        row.lostCount += 1;
      } else {
        row.activeCount += 1;
        row.pipelineValue += Number(d.deal_value || 0);
        if (d.is_stalled || d.is_aging_breached) row.stalledCount += 1;
      }
    }
    const picRows = Array.from(picMap.values())
      .map((r) => {
        const closed = r.wonCount + r.lostCount;
        return {
          ...r,
          winRate: closed > 0 ? Math.round((r.wonCount / closed) * 100) : 0,
        };
      })
      .sort((a, b) => b.pipelineValue - a.pipelineValue || b.activeCount - a.activeCount);

    const lifecycleDeals = wonDeals
      .map((d) => ({
        ...d,
        contractDaysLeft: daysUntilIso(d.contract_end_date),
        checkinDaysLeft: daysUntilIso(d.checkin_30d_date),
        upsellDaysLeft: daysUntilIso(d.upsell_60d_date),
      }))
      .sort((a, b) => {
        const aMin = Math.min(
          a.contractDaysLeft ?? 9999,
          a.checkinDaysLeft ?? 9999,
          a.upsellDaysLeft ?? 9999
        );
        const bMin = Math.min(
          b.contractDaysLeft ?? 9999,
          b.checkinDaysLeft ?? 9999,
          b.upsellDaysLeft ?? 9999
        );
        return aMin - bMin;
      });

    return {
      activeDeals,
      wonDeals,
      lostDeals,
      winRatePct,
      lateStageDeals,
      lateStageValue,
      lateProposalCount,
      latePksCount,
      latePoCount,
      totalPipelineValue,
      totalWonValue,
      stalledDeals,
      stalledValue,
      avgDaysInStage,
      coveragePct,
      funnelStages,
      maxStageCount,
      followupDeals,
      legalQueue,
      invoiceQueue,
      picRows,
      lifecycleDeals,
    };
  }, [deals, userMap, localizedStages]);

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

  const handleDealSaved = () => {
    clearCachedSalesOverview(currentUserId, activePipelineId);
    loadOverview({ silent: true, bypassCache: true });
    reloadTasks?.();
  };

  const b2bSkeleton = (
    <div className="space-y-5 animate-skeleton-fade" data-testid="sales-dashboard-loading">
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

  const renderKpiWidget = () => {
    const coverageHealthy = computed.coveragePct >= 95;
    const urgentFollowups = computed.followupDeals.filter(
      (d) => d.is_next_action_overdue || d.is_next_action_today || d.is_missing_next_action
    ).length;

    return (
      <section
        key="kpi"
        className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4"
        data-testid="sales-widget-kpi"
      >
        <button
          type="button"
          onClick={() => navigate(buildSalesUrl())}
          className={`text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${padCard} transition-colors hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer min-w-0`}
        >
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
            <span className="truncate">{t("sales_kpi_pipeline_title", "Pipeline Aktif")}</span>
            <TrendingUp size={15} className="text-brand shrink-0" />
          </div>
          <p className="mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight text-ink tabular-nums truncate">
            {formatCompactIdr(computed.totalPipelineValue)}
          </p>
          <div className="mt-1 sm:mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] sm:text-xs text-sub tabular-nums">
            <span className="whitespace-nowrap">{computed.activeDeals.length} {t("sales_kpi_active_unit", "deal aktif")}</span>
            <span>·</span>
            <span className="whitespace-nowrap">{t("sales_kpi_avg_prefix", "Rata-rata")} {computed.avgDaysInStage}{t("sales_kpi_avg_suffix", "h/proses")}</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate(buildSalesUrl({ quick: "late_stage" }))}
          className={`text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${padCard} transition-colors hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer min-w-0`}
        >
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
            <span className="truncate">{t("sales_kpi_late_stage_title", "Deal Tahap Akhir")}</span>
            <Flame size={15} className="text-emerald-600 shrink-0" />
          </div>
          <div className="mt-2 sm:mt-2.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-lg sm:text-3xl font-extrabold tracking-tight text-emerald-600 dark:text-emerald-400 tabular-nums">
              {formatCompactIdr(computed.lateStageValue)}
            </span>
            <span className="text-[11px] sm:text-xs font-bold text-ink tabular-nums whitespace-nowrap">
              {computed.lateStageDeals.length} deal
            </span>
          </div>
          <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub tabular-nums leading-snug">
            {computed.lateStageDeals.length > 0
              ? `${computed.lateProposalCount} Proposal · ${computed.latePksCount} PKS · ${computed.latePoCount} PO/Inv`
              : t("sales_kpi_late_stage_empty", "Belum ada deal di tahap akhir")}
          </p>
        </button>

        <button
          type="button"
          onClick={() => navigate(buildSalesUrl({ quick: "stalled" }))}
          className={`text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${padCard} transition-colors hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer min-w-0`}
        >
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
            <span className="truncate">{t("sales_kpi_stalled_title", "Deal Tertahan SLA")}</span>
            <AlertTriangle
              size={15}
              className={computed.stalledDeals.length > 0 ? "text-rose-600 shrink-0" : "text-emerald-600 shrink-0"}
            />
          </div>
          <p
            className={`mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight tabular-nums ${
              computed.stalledDeals.length > 0
                ? "text-rose-600 dark:text-rose-400"
                : "text-emerald-600 dark:text-emerald-400"
            }`}
          >
            {computed.stalledDeals.length} Deal
          </p>
          <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub tabular-nums leading-snug">
            {computed.stalledDeals.length > 0
              ? `${t("sales_kpi_stalled_value_prefix", "Nilai tertahan")} ${formatCompactIdr(computed.stalledValue)}`
              : t("sales_kpi_stalled_empty", "Seluruh deal berjalan sesuai SLA")}
          </p>
        </button>

        <button
          type="button"
          onClick={() => navigate(buildSalesUrl({ quick: "today_followup" }))}
          className={`text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${padCard} transition-colors hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer min-w-0`}
        >
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
            <span className="truncate">{t("sales_kpi_followup_title", "Kepatuhan Follow-Up")}</span>
            <CalendarClock
              size={15}
              className={coverageHealthy ? "text-emerald-600 shrink-0" : "text-amber-600 shrink-0"}
            />
          </div>
          <p
            className={`mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight tabular-nums ${
              coverageHealthy ? "text-ink" : "text-amber-600 dark:text-amber-400"
            }`}
          >
            {computed.coveragePct}%
          </p>
          <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub tabular-nums leading-snug">
            {t("sales_kpi_followup_target", "Target 95%")} · {urgentFollowups} {t("sales_kpi_followup_today_unit", "agenda prioritas hari ini")}
          </p>
        </button>
      </section>
    );
  };

  const renderFunnelWidget = () => (
    <section
      key="funnel"
      className="grid grid-cols-1 gap-5 lg:grid-cols-12"
      data-testid="sales-widget-funnel"
    >
      {/* Left: 10-Process List with Client Chips */}
      <div
        ref={funnelContainerRef}
        className={`lg:col-span-7 overflow-visible rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${padCard}`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5 mb-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-bold text-ink">
                {t("sales_dash_funnel_title", "Funnel 10 Proses Pipeline")}
              </h3>
              {activePipelineMeta?.name && (
                <span className="inline-flex items-center rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                  B2B · {activePipelineMeta.name}
                </span>
              )}
            </div>
            <p className="text-xs text-sub mt-0.5">
              {t("sales_dash_funnel_subtitle", "Klik baris proses untuk buka papan, atau klik nama klien untuk detail deal")}
            </p>
          </div>
          <Link
            to={buildSalesUrl()}
            className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-brand hover:underline whitespace-nowrap"
          >
            {t("sales_dash_open_board", "Buka Papan")} <ChevronRight size={14} />
          </Link>
        </div>

        <div className="divide-y divide-slate-100/80 dark:divide-slate-800/70">
          {computed.funnelStages.map((st) => {
            const hasDeals = st.count > 0;
            const visibleDeals = st.deals.slice(0, 3);
            const hiddenDeals = st.deals.slice(3);
            const isMoreOpen = openMoreStageKey === st.key;
            const openUpward = st.order >= 7;
            return (
              <div
                key={st.key}
                role="button"
                tabIndex={0}
                onClick={() => navigate(buildSalesUrl({ stage: st.key }))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    navigate(buildSalesUrl({ stage: st.key }));
                  }
                }}
                className="group flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 py-2.5 first:pt-1.5 last:pb-1.5 px-2 -mx-2 rounded-xl transition-colors hover:bg-slate-50/90 dark:hover:bg-slate-800/50 cursor-pointer text-left"
              >
                <div className="flex items-center gap-2 sm:w-36 shrink-0 min-w-0">
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${
                      hasDeals ? st.dotClass || "bg-brand" : "bg-slate-300 dark:bg-slate-600"
                    }`}
                  />
                  <span
                    className={`text-xs font-semibold truncate ${
                      hasDeals ? "text-ink" : "text-slate-400 dark:text-slate-500"
                    }`}
                  >
                    {st.order}. {st.shortLabel || st.label}
                  </span>
                </div>

                <div className="flex-1 min-w-0 flex flex-wrap items-center gap-1.5 pl-4 sm:pl-0">
                  {hasDeals ? (
                    <>
                      {visibleDeals.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          title={`${d.company_name} · ${formatCompactIdr(d.deal_value)}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMoreStageKey(null);
                            setSelectedDealId(d.id);
                          }}
                          className="inline-flex h-6 max-w-[155px] items-center rounded-lg border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-[11px] font-medium text-ink shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition-colors hover:border-brand/50 hover:text-brand cursor-pointer"
                        >
                          <span className="truncate">{d.company_name}</span>
                        </button>
                      ))}
                      {hiddenDeals.length > 0 && (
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
                              if (isMoreOpen) {
                                setOpenMoreStageKey(null);
                              } else {
                                openMorePopover(st.key);
                              }
                            }}
                            aria-expanded={isMoreOpen}
                            data-testid={`funnel-more-btn-${st.key}`}
                            className={`inline-flex h-6 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                              isMoreOpen
                                ? "border-brand/50 bg-brand/10 text-brand"
                                : "border-slate-200/90 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/80 text-sub hover:border-brand/50 hover:text-brand hover:bg-brand/5"
                            }`}
                          >
                            +{hiddenDeals.length} lainnya
                          </button>

                          {isMoreOpen && (
                            <div
                              role="dialog"
                              aria-label={`${st.shortLabel || st.label} · ${hiddenDeals.length} klien lainnya`}
                              onMouseEnter={() => openMorePopover(st.key)}
                              onMouseLeave={scheduleCloseMorePopover}
                              onClick={(e) => e.stopPropagation()}
                              data-testid={`funnel-more-popover-${st.key}`}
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
                                  +{hiddenDeals.length} lainnya
                                </span>
                              </div>

                              <div className="max-h-60 overflow-y-auto scroll-thin divide-y divide-slate-100 dark:divide-slate-800/80">
                                {hiddenDeals.map((d) => (
                                  <button
                                    key={d.id}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setOpenMoreStageKey(null);
                                      setSelectedDealId(d.id);
                                    }}
                                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate text-xs font-semibold text-ink">
                                        {d.company_name}
                                      </p>
                                      {(d.pic_name || d.product_name) && (
                                        <p className="truncate text-[10.5px] text-sub">
                                          {d.pic_name || d.product_name}
                                        </p>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <span className="text-[11px] font-semibold text-sub tabular-nums">
                                        {Number(d.deal_value || 0) > 0 ? formatCompactIdr(d.deal_value) : "Rp 0"}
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
                                  navigate(buildSalesUrl({ stage: st.key }));
                                }}
                                className="flex w-full items-center justify-center gap-1 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-2 text-[11px] font-bold text-brand hover:bg-brand/10 transition-colors cursor-pointer"
                              >
                                <span>Lihat semua {st.count} klien di papan</span>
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
                    className={`inline-flex h-6 min-w-[54px] items-center justify-center rounded-md px-1.5 text-[11px] font-bold whitespace-nowrap ${
                      hasDeals
                        ? "bg-slate-100 text-ink dark:bg-slate-800 dark:text-slate-200"
                        : "text-slate-400 dark:text-slate-600 font-medium"
                    }`}
                  >
                    {st.count} klien
                  </span>
                  <span
                    className={`whitespace-nowrap text-right min-w-[66px] ${
                      hasDeals ? "font-semibold text-ink" : "text-slate-400 dark:text-slate-600"
                    }`}
                  >
                    {st.value > 0 ? formatCompactIdr(st.value) : "Rp 0"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Deal Tertahan SLA */}
      <div
        className={`lg:col-span-5 flex flex-col justify-between rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${padCard}`}
      >
        <div>
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5 mb-4">
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-ink">
                {t("sales_dash_stalled_title", "Deal Tertahan Melewati SLA")}
              </h3>
              <p className="text-xs text-sub mt-0.5 tabular-nums">
                {computed.stalledDeals.length} {t("sales_dash_stalled_sub_suffix", "deal memerlukan perhatian segera")}
              </p>
            </div>
            <Link
              to={buildSalesUrl({ quick: "stalled" })}
              className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-rose-600 hover:underline whitespace-nowrap"
            >
              {t("sales_dash_all_short", "Semua")} <ChevronRight size={14} />
            </Link>
          </div>

          {computed.stalledDeals.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center">
              <CheckCircle2 size={24} className="mx-auto text-emerald-600 mb-2" />
              <p className="text-xs font-bold text-ink">{t("sales_dash_stalled_empty_title", "Tidak ada deal tertahan")}</p>
              <p className="text-xs text-sub mt-1">
                {t("sales_dash_stalled_empty_desc", "Seluruh deal aktif masih berada dalam batas durasi proses normal.")}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {computed.stalledDeals.slice(0, 5).map((d) => {
                const st = localizedStageMap[d.stage];
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setSelectedDealId(d.id)}
                    className="w-full py-3 first:pt-0 last:pb-0 text-left flex items-start justify-between gap-3 hover:opacity-85 transition-opacity cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs sm:text-sm font-bold text-ink truncate">
                        {d.company_name}
                      </p>
                      <p className="text-xs text-sub mt-0.5 truncate">
                        {st?.shortLabel || d.stage_label} · PIC {d.sales_owner_name || "-"}
                      </p>
                      {d.bottleneck_note && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-1 line-clamp-1">
                          {d.bottleneck_note}
                        </p>
                      )}
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <p className="text-xs font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                        {d.days_in_stage}h · {t("sales_dash_limit_prefix", "batas")} {d.stage_max_days}h
                      </p>
                      <p className="text-[11px] font-semibold text-sub mt-0.5 whitespace-nowrap">
                        {formatCompactIdr(d.deal_value)}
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
      data-testid="sales-widget-followups"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5 mb-4">
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-bold text-ink">
            {t("sales_dash_followup_title", "Daftar Follow-Up Hari Ini & Terlewat")}
          </h3>
          <p className="text-xs text-sub mt-0.5">
            {t("sales_dash_followup_subtitle", "Prioritas tindak lanjut klien terdekat — klik baris untuk perbarui catatan & jadwal")}
          </p>
        </div>
        <Link
          to={buildSalesUrl({ quick: "today_followup" })}
          className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-brand hover:underline whitespace-nowrap"
        >
          {t("dash_view_all", "Lihat Semua")} <ChevronRight size={14} />
        </Link>
      </div>

      {computed.followupDeals.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center">
          <CalendarClock size={24} className="mx-auto text-sub mb-2 opacity-60" />
          <p className="text-xs font-bold text-ink">{t("sales_dash_followup_empty", "Belum ada jadwal follow-up aktif")}</p>
          <button
            type="button"
            onClick={() => onCreateOpenChange?.(true)}
            className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-bold text-white cursor-pointer"
          >
            <Plus size={13} /> {t("sales_btn_add_deal", "Tambah Deal")}
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {computed.followupDeals.slice(0, 6).map((d) => {
            const waUrl = buildSalesWhatsAppUrl(d, me?.name || "Tim Sales");
            const mailUrl = buildSalesMailtoUrl(d, me?.name || "Tim Sales", t, {
              currentUserEmail: me?.email || "",
              currentUserId: me?.user_id || "",
            });
            const urgent = d.is_next_action_overdue || d.is_missing_next_action;
            const today = d.is_next_action_today;

            return (
              <div
                key={d.id}
                onClick={() => setSelectedDealId(d.id)}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 -mx-2 px-2 rounded-xl transition-colors cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-xs sm:text-sm font-bold text-ink">
                      {d.company_name}
                    </span>
                    <span className="text-xs text-sub">·</span>
                    <span className="text-xs text-sub">{d.client_pic_name || "-"}</span>
                    <span className="text-xs text-sub">·</span>
                    <span className="text-xs font-semibold text-sub">
                      {localizedStageMap[d.stage]?.shortLabel || d.stage_label}
                    </span>
                  </div>
                  <p className="text-xs text-ink/90 mt-1 line-clamp-1">
                    {d.next_action || t("sales_dash_no_next_action", "Belum ada rencana follow-up")}
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <div className="text-left sm:text-right tabular-nums">
                    <p
                      className={`text-xs font-bold ${
                        urgent
                          ? "text-rose-600 dark:text-rose-400"
                          : today
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-ink"
                      }`}
                    >
                      {d.next_action_date
                        ? `${formatShortDateId(d.next_action_date)} · ${formatRelativeDayLabel(
                            d.next_action_days_from_today ?? daysUntilIso(d.next_action_date),
                            t
                          )}`
                        : t("sales_rel_unscheduled", "Belum dijadwalkan")}
                    </p>
                    <p className="text-[11px] text-sub">PIC {d.sales_owner_name || "-"}</p>
                  </div>

                  <div
                    className="flex items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={t("sales_btn_contact_wa", "Hubungi via WhatsApp")}
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                    >
                      <MessageCircle size={14} />
                    </a>
                    <a
                      href={mailUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={t("sales_btn_send_email", "Kirim Email")}
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-950/40"
                    >
                      <Mail size={14} />
                    </a>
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
      data-testid="sales-widget-legal-invoice"
    >
      {/* Legal Queue */}
      <div
        className={`rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${padCard}`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5 mb-4">
          <div className="flex items-center gap-2 min-w-0">
            <Scale size={16} className="text-indigo-600 shrink-0" />
            <h3 className="text-sm sm:text-base font-bold text-ink truncate">
              {t("sales_dash_legal_title", "Antrean Dokumen Legal")}
            </h3>
          </div>
          <Link
            to={buildSalesUrl({ tab: "legal_invoice" })}
            className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-indigo-600 hover:underline whitespace-nowrap"
          >
            {t("sales_dash_manage", "Kelola")} <ChevronRight size={14} />
          </Link>
        </div>

        {computed.legalQueue.length === 0 ? (
          <p className="py-6 text-center text-xs text-sub">
            {t("sales_dash_legal_empty", "Tidak ada dokumen NDA atau PKS yang sedang menunggu review saat ini.")}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {computed.legalQueue.slice(0, 5).map((d) => {
              const docType =
                d.pks_status && d.pks_status !== "not_started" && d.pks_status !== "signed"
                  ? "PKS"
                  : "NDA";
              const statusKey = docType === "PKS" ? d.pks_status : d.nda_status;
              const posKey = docType === "PKS" ? d.pks_position : d.nda_position;
              const ver = docType === "PKS" ? d.pks_draft_version : d.nda_draft_version;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setSelectedDealId(d.id)}
                  className="w-full py-3 first:pt-0 last:pb-0 text-left flex items-center justify-between gap-3 hover:opacity-85 transition-opacity cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs sm:text-sm font-bold text-ink truncate">
                      {d.company_name}
                    </p>
                    <p className="text-xs text-sub mt-0.5 truncate">
                      {docType} {ver || "v1.0"} · {localizedLegalStatusMap[statusKey]?.label || statusKey} ·{" "}
                      {localizedLegalPosMap[posKey]?.label || t("sales_legal_pos_us", "Di Internal")}
                    </p>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <p className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                      {d.days_in_stage} {t("common_day_unit", "hari")}
                    </p>
                    <p className="text-[11px] text-sub">
                      {d.legal_pic_name || "Tim Legal"}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Invoice Status */}
      <div
        className={`rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${padCard}`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5 mb-4">
          <div className="flex items-center gap-2 min-w-0">
            <RupiahReceiptIcon size={16} className="text-amber-600 shrink-0" />
            <h3 className="text-sm sm:text-base font-bold text-ink truncate">
              {t("sales_dash_invoice_title", "Status Tagihan Invoice")}
            </h3>
          </div>
          <Link
            to={buildSalesUrl({ tab: "legal_invoice" })}
            className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-amber-600 hover:underline whitespace-nowrap"
          >
            {t("sales_dash_manage", "Kelola")} <ChevronRight size={14} />
          </Link>
        </div>

        {computed.invoiceQueue.length === 0 ? (
          <p className="py-6 text-center text-xs text-sub">
            {t("sales_dash_invoice_empty", "Tidak ada tagihan invoice tertunda atau lewat jatuh tempo saat ini.")}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {computed.invoiceQueue.slice(0, 5).map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setSelectedDealId(d.id)}
                className="w-full py-3 first:pt-0 last:pb-0 text-left flex items-center justify-between gap-3 hover:opacity-85 transition-opacity cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs sm:text-sm font-bold text-ink truncate">
                    {d.company_name}
                  </p>
                  <p className="text-xs text-sub mt-0.5 truncate">
                    {d.invoice_number || "Invoice"} ·{" "}
                    {localizedInvoiceStatusMap[d.invoice_status]?.label || d.invoice_status} · PIC{" "}
                    {d.finance_pic_name || "Finance"}
                  </p>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <p
                    className={`text-xs font-bold ${
                      d.is_invoice_overdue
                        ? "text-rose-600 dark:text-rose-400"
                        : "text-amber-600 dark:text-amber-400"
                    }`}
                  >
                    {formatCompactIdr(d.invoice_amount || d.deal_value)}
                  </p>
                  <p className="text-[11px] text-sub">
                    {d.invoice_due_date
                      ? `${t("sales_inv_due_short", "Tempo")} ${formatShortDateId(d.invoice_due_date)}`
                      : t("sales_inv_no_due", "Tanpa jatuh tempo")}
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
      data-testid="sales-widget-pic-performance"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5 mb-4">
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-bold text-ink">
            {t("sales_dash_pic_title", "Performa & Beban Deal per PIC Sales")}
          </h3>
          <p className="text-xs text-sub mt-0.5">
            {t("sales_dash_pic_subtitle", "Klik baris PIC untuk memfilter deal milik PIC tersebut di Sales Pipeline")}
          </p>
        </div>
        <span className="text-xs font-semibold text-sub tabular-nums shrink-0">
          {computed.picRows.length} PIC aktif
        </span>
      </div>

      {computed.picRows.length === 0 ? (
        <p className="py-6 text-center text-xs text-sub">{t("sales_dash_pic_empty", "Belum ada data deal per PIC Sales.")}</p>
      ) : (
        <div className="overflow-x-auto -mx-2 px-2 py-1 scroll-thin">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-bold text-sub">
                <th className="py-2.5 pl-3 pr-4 whitespace-nowrap">{t("sales_dash_pic_col_pic", "PIC Sales")}</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">{t("sales_dash_pic_col_active", "Deal Aktif")}</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">{t("sales_dash_pic_col_value", "Nilai Pipeline")}</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">{t("sales_dash_pic_col_stalled", "Tertahan SLA")}</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">{t("sales_dash_pic_col_won", "Existing Client")}</th>
                <th className="py-2.5 pl-3 pr-3 text-right whitespace-nowrap">{t("sales_dash_pic_col_winrate", "Win Rate")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {computed.picRows.map((row) => (
                <tr
                  key={row.user_id}
                  onClick={() => navigate(buildSalesUrl({ owner: row.user_id }))}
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
                    {formatIdrCurrency(row.pipelineValue)}
                  </td>
                  <td
                    className={`py-3.5 px-3 text-right font-bold tabular-nums whitespace-nowrap ${
                      row.stalledCount > 0 ? "text-rose-600 dark:text-rose-400" : "text-sub"
                    }`}
                  >
                    {row.stalledCount}
                  </td>
                  <td className="py-3.5 px-3 text-right font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                    {row.wonCount} · {formatCompactIdr(row.wonValue)}
                  </td>
                  <td className="py-3.5 pl-3 pr-3 text-right font-bold text-ink tabular-nums whitespace-nowrap">
                    {row.winRate}%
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
      data-testid="sales-widget-client-lifecycle"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5 mb-4">
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-bold text-ink">
            {t("sales_dash_lifecycle_title", "Siklus Klien Aktif, Upsell & Kontrak Berakhir")}
          </h3>
          <p className="text-xs text-sub mt-0.5">
            {t("sales_dash_lifecycle_subtitle", "Pantau jadwal check-in rutin 30 hari, penawaran upsell 60 hari, dan pembaruan kontrak")}
          </p>
        </div>
        <Link
          to={buildSalesUrl({ tab: "siklus_klien" })}
          className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-emerald-600 hover:underline whitespace-nowrap"
        >
          {t("sales_dash_lifecycle_all", "Semua Klien")} <ChevronRight size={14} />
        </Link>
      </div>

      {computed.lifecycleDeals.length === 0 ? (
        <p className="py-6 text-center text-xs text-sub">
          {t("sales_dash_lifecycle_empty", "Belum ada klien Existing Client yang masuk siklus retensi & upsell.")}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {computed.lifecycleDeals.slice(0, 6).map((d) => {
            const contractUrgent =
              typeof d.contractDaysLeft === "number" && d.contractDaysLeft <= 90;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => setSelectedDealId(d.id)}
                className="text-left rounded-xl border border-slate-200/80 dark:border-slate-800 p-4 transition-colors hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs sm:text-sm font-bold text-ink truncate">
                    {d.company_name}
                  </p>
                  <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                    {formatCompactIdr(d.deal_value)}
                  </span>
                </div>
                <p className="text-[11px] text-sub mt-0.5 truncate">
                  PIC {d.sales_owner_name || "-"} · {d.product_interest || "Klien Aktif"}
                </p>

                <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-[11px] tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sub">{t("sales_cycle_checkin_30", "Check-in 30 Hari")}</span>
                    <span className="font-semibold text-ink">
                      {d.checkin_30d_date ? formatShortDateId(d.checkin_30d_date) : "-"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sub">{t("sales_cycle_upsell_60", "Peluang Upsell 60 Hari")}</span>
                    <span className="font-semibold text-ink">
                      {d.upsell_60d_date ? formatShortDateId(d.upsell_60d_date) : "-"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sub flex items-center gap-1">
                      <Clock size={11} /> {t("sales_cycle_contract_end", "Kontrak Berakhir")}
                    </span>
                    <span
                      className={`font-bold ${
                        contractUrgent
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-ink"
                      }`}
                    >
                      {d.contract_end_date
                        ? `${formatShortDateId(d.contract_end_date)}${
                            typeof d.contractDaysLeft === "number"
                              ? ` · ${d.contractDaysLeft}h`
                              : ""
                          }`
                        : "-"}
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
    <div className={`${sectionGap} animate-dashboard-section animate-dashboard-stagger`} data-testid="sales-dashboard-overview">
      {pipelineList.length >= 2 && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5"
          data-testid="sales-dashboard-pipeline-switcher"
        >
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-sub">
              {t("sales_submenu_label", "Sub-Menu Pipeline")}
            </span>
            {pipelineList.map((p) => {
              const active = p.id === activePipelineId;
              const pIsB2c = p.pipeline_mode === "b2c";
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSwitchPipeline(p.id)}
                  onMouseEnter={() => prefetchPipelineSibling(p)}
                  onFocus={() => prefetchPipelineSibling(p)}
                  data-testid={`dashboard-pipeline-tab-${p.id}`}
                  className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-bold transition-all duration-200 ease-out cursor-pointer ${
                    active
                      ? "bg-brand text-white shadow-2xs"
                      : "border border-border bg-surface2/60 text-ink hover:bg-surface2"
                  }`}
                >
                  <span className="truncate max-w-[190px]">{p.name}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider ${
                      active
                        ? "bg-white/20 text-white"
                        : pIsB2c
                        ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                        : "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                    }`}
                  >
                    {pIsB2c ? "B2C" : "B2B"}
                  </span>
                  {p.company_label && (
                    <span className={`hidden sm:inline text-[10.5px] font-semibold truncate max-w-[130px] ${active ? "text-white/80" : "text-sub"}`}>
                      · {p.company_label}
                    </span>
                  )}
                  {typeof p.active_deals_count === "number" && (
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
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
          </div>
          <Link
            to={buildSalesUrl()}
            className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline whitespace-nowrap"
          >
            {isB2cMode ? "Buka Booking" : t("sales_dash_open_board", "Buka Papan")} <ChevronRight size={14} />
          </Link>
        </div>
      )}

      <div
        key={`dash-pipe-view-${activePipelineId}-${isB2cMode ? "b2c" : "b2b"}`}
        className={`${sectionGap} animate-pipeline-enter`}
      >
        {isB2cMode ? (
          <Suspense fallback={b2bSkeleton}>
            <BookingDashboardSection
              activePipelineId={activePipelineId}
              activePipelineMeta={activePipelineMeta}
              layout={layout}
              createOpen={createOpen}
              onCreateOpenChange={onCreateOpenChange}
              onResetLayout={onResetLayout}
              buildSalesUrl={buildSalesUrl}
            />
          </Suspense>
        ) : !effectiveOverview || (loading && deals.length === 0) ? (
          b2bSkeleton
        ) : (
          <>
            {visibleOrder.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center bg-white/70 dark:bg-slate-900/60">
                <LayoutGrid size={28} className="mx-auto text-sub mb-2.5" />
                <h3 className="font-bold text-ink text-base">
                  {t("sales_dash_hidden_all_title", "Semua widget Sales Pipeline disembunyikan")}
                </h3>
                <p className="text-sub text-xs mt-1 max-w-md mx-auto">
                  {t("sales_dash_hidden_all_desc", "Aktifkan kembali widget yang ingin Anda pantau melalui tombol Atur Tata Letak di pojok kanan atas.")}
                </p>
                {onResetLayout && (
                  <button
                    type="button"
                    onClick={onResetLayout}
                    className="btn-accent mt-4 px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw size={14} /> {t("sales_dash_reset_layout", "Reset ke Tampilan Standar")}
                  </button>
                )}
              </div>
            ) : (
              visibleOrder.map((key) => widgetRenderers[key]?.())
            )}

            {/* Direct Deal Detail / Create Drawer on Dashboard */}
            {(Boolean(selectedDealId) || Boolean(createOpen)) && (
              <Suspense fallback={null}>
                <SalesDealDrawer
                  open={Boolean(selectedDealId) || Boolean(createOpen)}
                  deal={selectedDealId ? selectedDeal : null}
                  directory={directory}
                  pipelineId={activePipelineId}
                  accessiblePipelines={pipelineList}
                  canManageSettings={Boolean(effectiveOverview?.can_manage_settings || me?.role === "super_admin")}
                  customBottlenecks={effectiveOverview?.settings?.custom_bottlenecks || []}
                  onCustomBottlenecksChanged={(nextCustom) => {
                    setOverview((prev) =>
                      prev
                        ? {
                            ...prev,
                            settings: {
                              ...(prev.settings || {}),
                              custom_bottlenecks: nextCustom,
                            },
                          }
                        : prev
                    );
                  }}
                  me={me}
                  canDelete={me?.role === "super_admin" || me?.role === "workspace_admin"}
                  onClose={() => {
                    setSelectedDealId(null);
                    onCreateOpenChange?.(false);
                  }}
                  onSaved={() => {
                    handleDealSaved();
                  }}
                  onDeleted={() => {
                    setSelectedDealId(null);
                    handleDealSaved();
                  }}
                  onTaskCreated={handleDealSaved}
                />
              </Suspense>
            )}
          </>
        )}
      </div>
    </div>
  );
}
