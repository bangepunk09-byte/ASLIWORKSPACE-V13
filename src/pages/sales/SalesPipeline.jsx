import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  TrendingUp,
  Search,
  RefreshCw,
  Plus,
  Bell,
  Settings2,
  Download,
  FileSpreadsheet,
  AlertTriangle,
  Scale,
  CalendarClock,
  CheckCircle2,
  MessageCircle,
  Mail,
  ListTodo,
  LayoutGrid,
  Table2,
  ArrowUpRight,
  Send,
  FileText,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { useApp } from "../../context/AppContext";
import { api, invalidateApiGetCache } from "../../lib/api";
import { Avatar } from "../../components/common";
import { AppSelect } from "../../components/ui/select";
import { RupiahReceiptIcon } from "../marketplace/catalogAssets";
import SalesDealDrawer from "./SalesDealDrawer";
import SalesReminderSettingsModal from "./SalesReminderSettingsModal";
import {
  SALES_STAGES,
  STAGE_MAP,
  BOTTLENECK_OPTIONS,
  BOTTLENECK_MAP,
  LEGAL_STATUS_MAP,
  LEGAL_POSITION_MAP,
  INVOICE_STATUS_MAP,
  formatIdrCurrency,
  formatCompactIdr,
  formatShortDateId,
  formatRelativeDayLabel,
  buildSalesWhatsAppUrl,
  buildSalesMailtoUrl,
  exportSalesDealsToCsv,
  exportSalesDealsToExcel,
} from "../../lib/salesUtils";

const SALES_OVERVIEW_MEM_CACHE = new Map();
const SALES_OVERVIEW_LS_KEY = "asli_sales_overview_cache_v3";

function readCachedSalesOverview() {
  const mem = SALES_OVERVIEW_MEM_CACHE.get("latest");
  if (mem) return mem;
  try {
    const raw = localStorage.getItem(SALES_OVERVIEW_LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.deals)) {
      SALES_OVERVIEW_MEM_CACHE.set("latest", parsed);
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCachedSalesOverview(data) {
  if (!data || !Array.isArray(data.deals)) return;
  SALES_OVERVIEW_MEM_CACHE.set("latest", data);
  try {
    localStorage.setItem(SALES_OVERVIEW_LS_KEY, JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

const PERSONA_BADGE_MAP = {
  sales: { label: "Divisi Sales", cls: "bg-brand/10 text-brand border-brand/20" },
  atasan_sales: { label: "Lead / Manager Sales", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  legal: { label: "Tim Legal", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  finance: { label: "Tim Finance", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  atasan: { label: "Atasan & Manajemen", cls: "bg-purple-50 text-purple-700 border-purple-200" },
  leader: { label: "Atasan & Manajemen", cls: "bg-purple-50 text-purple-700 border-purple-200" },
  admin: { label: "Admin Workspace", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
};

const COMPACT_LEGAL_STATUS = {
  not_started: "Belum",
  drafting: "Draf",
  sent_to_client: "Terkirim",
  review: "Review",
  negotiation: "Revisi",
  signed: "TTD",
};

const COMPACT_INVOICE_STATUS = {
  not_sent: "Belum",
  sent: "Terkirim",
  received: "Diterima",
  processing: "Diproses",
  paid: "Lunas",
  overdue: "Telat",
};

export default function SalesPipeline() {
  const { me, users, canAccessSales, salesPersona, subscribe, reloadTasks } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();

  const [overview, setOverview] = useState(() => readCachedSalesOverview());
  const [loading, setLoading] = useState(() => !readCachedSalesOverview());
  const [refreshing, setRefreshing] = useState(false);
  const [runningReminders, setRunningReminders] = useState(false);
  const [creatingTaskForDealId, setCreatingTaskForDealId] = useState(null);
  const [updatingStageDealId, setUpdatingStageDealId] = useState(null);

  // Primary tab: "pipeline" | "legal_invoice" | "siklus_klien"
  const [activeTab, setActiveTab] = useState("pipeline");
  // Quick view preset: "all" | "today_followup" | "stalled" | "waiting_legal" | "overdue_invoice" | "nurture_recheck"
  const [quickView, setQuickView] = useState("all");
  // Layout mode: "table" | "kanban"
  const [viewMode, setViewMode] = useState("table");

  // Kanban drag state (matching Board.jsx)
  const [draggingDealId, setDraggingDealId] = useState(null);
  const [overStageKey, setOverStageKey] = useState(null);

  // Filters
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState("ALL");
  const [ownerFilter, setOwnerFilter] = useState("ALL");
  const [bottleneckFilter, setBottleneckFilter] = useState("ALL");

  // Modals / Drawers
  const [selectedDealId, setSelectedDealId] = useState(null);
  const [createDrawerOpen, setCreateDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState("jadwal");

  const hasSetDefaultQuickViewRef = useRef(false);

  const updateOverviewState = useCallback((updater) => {
    setOverview((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      if (next) writeCachedSalesOverview(next);
      return next;
    });
  }, []);

  const loadOverview = useCallback(
    async ({ silent = false, bypassCache = true } = {}) => {
      const cached = readCachedSalesOverview();
      if (!silent && !cached) setLoading(true);
      else setRefreshing(true);

      if (bypassCache) {
        invalidateApiGetCache("/sales");
      }

      try {
        const { data } = await api.get("/sales/overview");
        if (data) {
          writeCachedSalesOverview(data);
          setOverview(data);
        }
      } catch (err) {
        if (!silent) {
          toast.error(
            err?.response?.data?.detail || err?.message || "Gagal memuat data Sales Pipeline"
          );
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!canAccessSales) return;
    loadOverview({ silent: Boolean(readCachedSalesOverview()), bypassCache: false });
  }, [canAccessSales, loadOverview]);

  // Open deal drawer or apply filters immediately when navigated via URL query params (from Dashboard or Asli Assistant)
  useEffect(() => {
    const dealParam = searchParams.get("deal");
    const stageParam = searchParams.get("stage");
    const quickParam = searchParams.get("quick");
    const tabParam = searchParams.get("tab");
    const ownerParam = searchParams.get("owner");
    const nextParams = new URLSearchParams(searchParams);
    let mutated = false;

    if (tabParam && ["pipeline", "legal_invoice", "siklus_klien"].includes(tabParam)) {
      setActiveTab(tabParam);
      hasSetDefaultQuickViewRef.current = true;
      nextParams.delete("tab");
      mutated = true;
    }
    if (stageParam && SALES_STAGES.some((s) => s.key === stageParam)) {
      setActiveTab("pipeline");
      setQuickView("all");
      setStageFilter(stageParam);
      nextParams.delete("stage");
      mutated = true;
    }
    if (
      quickParam &&
      ["all", "today_followup", "stalled", "waiting_legal", "overdue_invoice", "nurture_recheck"].includes(
        quickParam
      )
    ) {
      setActiveTab("pipeline");
      setQuickView(quickParam);
      nextParams.delete("quick");
      mutated = true;
    }
    if (ownerParam) {
      setActiveTab("pipeline");
      setOwnerFilter(ownerParam);
      nextParams.delete("owner");
      mutated = true;
    }
    if (dealParam && Array.isArray(overview?.deals)) {
      const exists = overview.deals.some((d) => d.id === dealParam);
      if (exists) {
        setSelectedDealId(dealParam);
        nextParams.delete("deal");
        mutated = true;
      }
    }
    if (mutated) {
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, setSearchParams, overview]);

  useEffect(() => {
    if (hasSetDefaultQuickViewRef.current || !overview) return;
    hasSetDefaultQuickViewRef.current = true;
    const p = overview.persona || salesPersona;
    if (p === "legal" || p === "finance") {
      setActiveTab("legal_invoice");
    }
  }, [overview, salesPersona]);

  useEffect(() => {
    if (!subscribe || !canAccessSales) return;
    return subscribe((msg) => {
      if (
        msg?.type === "sales:changed" ||
        msg?.type === "tasks:changed" ||
        msg?.type === "users:changed"
      ) {
        loadOverview({ silent: true, bypassCache: true });
      }
    });
  }, [subscribe, canAccessSales, loadOverview]);

  const deals = useMemo(
    () => (Array.isArray(overview?.deals) ? overview.deals : []),
    [overview]
  );

  const directory = useMemo(() => {
    if (Array.isArray(overview?.directory) && overview.directory.length > 0) {
      return overview.directory;
    }
    if (Array.isArray(overview?.team_members) && overview.team_members.length > 0) {
      return overview.team_members;
    }
    return (Array.isArray(users) ? users : []).filter(
      (u) => u && !u.is_bot && u.role !== "assistant" && u.status === "active"
    );
  }, [overview, users]);

  const metrics = useMemo(() => {
    return (
      overview?.metrics || {
        active_deals_count: 0,
        won_deals_count: 0,
        lost_deals_count: 0,
        total_pipeline_value: 0,
        total_won_value: 0,
        next_action_coverage_pct: 100,
        next_action_target_pct: 95,
        avg_days_in_stage: 0,
        stalled_deals_count: 0,
        waiting_legal_count: 0,
        overdue_invoices_count: 0,
        overdue_invoices_gt14_count: 0,
        today_actions_count: 0,
        scheduled_upsell_renewal_count: 0,
      }
    );
  }, [overview]);

  const salesOwnersList = useMemo(() => {
    const map = new Map();
    deals.forEach((d) => {
      if (d.sales_owner_id && d.sales_owner_name) {
        map.set(d.sales_owner_id, d.sales_owner_name);
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [deals]);

  const urgentBannerDeals = useMemo(() => {
    return deals
      .filter((d) => {
        if (d.stage === "closed_won") {
          return (
            (d.checkin_days_from_today !== null && d.checkin_days_from_today <= 3) ||
            (d.upsell_days_from_today !== null && d.upsell_days_from_today <= 5) ||
            (d.contract_days_left !== null && d.contract_days_left <= 60)
          );
        }
        if (d.stage === "closed_lost") {
          return d.recheck_days_from_today !== null && d.recheck_days_from_today <= 3;
        }
        return (
          d.is_next_action_today ||
          d.is_next_action_overdue ||
          d.is_missing_next_action ||
          d.is_aging_breached ||
          d.is_invoice_overdue ||
          d.is_waiting_legal
        );
      })
      .sort((a, b) => {
        const score = (x) =>
          (x.is_invoice_overdue ? 100 : 0) +
          (x.is_next_action_overdue ? 80 : 0) +
          (x.is_missing_next_action ? 70 : 0) +
          (x.is_next_action_today ? 60 : 0) +
          (x.is_aging_breached ? 50 : 0) +
          (x.is_waiting_legal ? 40 : 0);
        return score(b) - score(a);
      });
  }, [deals]);

  const filteredDeals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deals.filter((d) => {
      if (quickView === "today_followup") {
        const isTodayOrOverdue =
          d.is_next_action_today || d.is_next_action_overdue || d.is_missing_next_action;
        if (!isTodayOrOverdue) return false;
      } else if (quickView === "stalled") {
        if (!d.is_stalled) return false;
      } else if (quickView === "waiting_legal") {
        if (!d.is_waiting_legal) return false;
      } else if (quickView === "overdue_invoice") {
        if (!d.is_invoice_overdue) return false;
      } else if (quickView === "nurture_recheck") {
        if (!d.in_nurture && d.stage !== "closed_lost") return false;
      }

      if (stageFilter !== "ALL" && d.stage !== stageFilter) return false;
      if (ownerFilter !== "ALL" && d.sales_owner_id !== ownerFilter) return false;
      if (bottleneckFilter !== "ALL" && d.bottleneck_type !== bottleneckFilter) return false;

      if (!q) return true;
      return (
        String(d.company_name || "").toLowerCase().includes(q) ||
        String(d.client_pic_name || "").toLowerCase().includes(q) ||
        String(d.product_interest || "").toLowerCase().includes(q) ||
        String(d.sales_owner_name || "").toLowerCase().includes(q) ||
        String(d.next_action || "").toLowerCase().includes(q) ||
        String(d.invoice_number || "").toLowerCase().includes(q)
      );
    });
  }, [deals, quickView, stageFilter, ownerFilter, bottleneckFilter, search]);

  const legalAndInvoiceDeals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deals.filter((d) => {
      const hasLegalOrInvoice =
        d.is_waiting_legal ||
        d.nda_status !== "not_started" ||
        d.pks_status !== "not_started" ||
        d.invoice_status !== "not_sent" ||
        Boolean(d.invoice_number) ||
        ["nda", "pks", "po_invoice"].includes(d.stage);
      if (!hasLegalOrInvoice) return false;
      if (!q) return true;
      return (
        String(d.company_name || "").toLowerCase().includes(q) ||
        String(d.client_pic_name || "").toLowerCase().includes(q) ||
        String(d.invoice_number || "").toLowerCase().includes(q)
      );
    });
  }, [deals, search]);

  const activeClientCycleDeals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deals.filter((d) => {
      const inCycle =
        d.stage === "closed_won" ||
        d.stage === "closed_lost" ||
        Boolean(d.in_nurture) ||
        Boolean(d.contract_end_date) ||
        Boolean(d.checkin_30d_date) ||
        Boolean(d.upsell_60d_date);
      if (!inCycle) return false;
      if (!q) return true;
      return (
        String(d.company_name || "").toLowerCase().includes(q) ||
        String(d.client_pic_name || "").toLowerCase().includes(q) ||
        String(d.product_interest || "").toLowerCase().includes(q)
      );
    });
  }, [deals, search]);

  const selectedDeal = useMemo(
    () => deals.find((d) => d.id === selectedDealId) || null,
    [deals, selectedDealId]
  );

  const openSettingsModal = (tabKey = "jadwal") => {
    setSettingsInitialTab(tabKey);
    setSettingsOpen(true);
  };

  const handleRunRemindersNow = async () => {
    setRunningReminders(true);
    try {
      const { data } = await api.post("/sales/reminders/run", { force: true });
      const count = Number(data?.sent_count ?? data?.notifications_sent ?? 0);
      if (count > 0) {
        toast.success(
          `Asli Assistant baru saja mengirimkan ${count} pengingat follow-up & update Card Tugas ke tim terkait`
        );
      } else {
        toast.success(
          "Semua jadwal follow-up hari ini sudah terpantau dan pengingat terbaru sudah dikirim"
        );
      }
      await loadOverview({ silent: true });
      reloadTasks?.();
    } catch (err) {
      toast.error(err?.response?.data?.detail || err?.message || "Gagal menjalankan pengingat otomatis");
    } finally {
      setRunningReminders(false);
    }
  };

  const handleOneClickCreateTask = async (dealId, kind, e) => {
    e?.stopPropagation?.();
    setCreatingTaskForDealId(`${dealId}:${kind}`);
    try {
      const { data } = await api.post(`/sales/deals/${dealId}/create-task`, { kind });
      invalidateApiGetCache("/sales");
      if (data?.deal) {
        updateOverviewState((prev) => {
          if (!prev || !Array.isArray(prev.deals)) return prev;
          return {
            ...prev,
            deals: prev.deals.map((d) => (d.id === data.deal.id ? { ...d, ...data.deal } : d)),
          };
        });
      }
      const labelMap = {
        followup: "Card Tugas Follow-Up Sales",
        legal_nda: "Card Tugas Review NDA untuk Tim Legal",
        legal_pks: "Card Tugas Review PKS untuk Tim Legal",
        finance_invoice: "Card Tugas Penagihan Invoice untuk Tim Finance",
        manager_escalation: "Card Tugas Eskalasi Deal ke Atasan",
      };
      const keyStr = data?.task?.key ? ` (${data.task.key})` : "";
      toast.success(`${labelMap[kind] || "Card Tugas"}${keyStr} berhasil dibuat di Board Sales Pipeline`);
      loadOverview({ silent: true, bypassCache: true });
      reloadTasks?.();
    } catch (err) {
      toast.error(err?.response?.data?.detail || err?.message || "Gagal membuat Card Tugas");
    } finally {
      setCreatingTaskForDealId(null);
    }
  };

  const handleQuickStageChange = async (dealObj, nextStage) => {
    if (!dealObj?.id || dealObj.stage === nextStage) return;
    if (nextStage === "closed_lost" && !dealObj.lost_reason) {
      setSelectedDealId(dealObj.id);
      toast.info("Untuk memindahkan ke Closed Lost, mohon isi alasan batal di panel detail.");
      return;
    }
    const prevStage = dealObj.stage;
    const stLabel = STAGE_MAP[nextStage]?.label || nextStage;

    // Instant 0ms optimistic stage update
    updateOverviewState((prev) => {
      if (!prev || !Array.isArray(prev.deals)) return prev;
      return {
        ...prev,
        deals: prev.deals.map((d) =>
          d.id === dealObj.id
            ? {
                ...d,
                stage: nextStage,
                stage_label: stLabel,
                days_in_stage: 0,
                is_aging_breached: false,
                is_stage_aging_breached: false,
              }
            : d
        ),
      };
    });

    setUpdatingStageDealId(dealObj.id);
    try {
      const { data } = await api.patch(`/sales/deals/${dealObj.id}`, { stage: nextStage });
      invalidateApiGetCache("/sales");
      const updatedDeal = data?.deal || data;
      if (updatedDeal?.id) {
        updateOverviewState((prev) => {
          if (!prev || !Array.isArray(prev.deals)) return prev;
          return {
            ...prev,
            deals: prev.deals.map((d) => (d.id === updatedDeal.id ? { ...d, ...updatedDeal } : d)),
          };
        });
      }
      toast.success(`Proses ${dealObj.company_name} dipindahkan ke ${stLabel}`);
      loadOverview({ silent: true, bypassCache: true });
      reloadTasks?.();
    } catch (err) {
      // Revert optimistic update on failure
      updateOverviewState((prev) => {
        if (!prev || !Array.isArray(prev.deals)) return prev;
        return {
          ...prev,
          deals: prev.deals.map((d) => (d.id === dealObj.id ? { ...d, stage: prevStage } : d)),
        };
      });
      toast.error(err?.response?.data?.detail || err?.message || "Gagal memperbarui proses deal");
    } finally {
      setUpdatingStageDealId(null);
    }
  };

  const handleKanbanDrop = async (e, targetStageKey) => {
    e.preventDefault();
    setOverStageKey(null);
    const dealId = e.dataTransfer.getData("text/plain") || draggingDealId;
    setDraggingDealId(null);
    if (!dealId) return;
    const dealObj = deals.find((d) => d.id === dealId);
    if (dealObj && dealObj.stage !== targetStageKey) {
      await handleQuickStageChange(dealObj, targetStageKey);
    }
  };

  if (!canAccessSales) {
    return (
      <div className="mx-auto max-w-3xl p-8 text-center">
        <div className="rounded-3xl border border-border bg-surface p-8 shadow-xs">
          <TrendingUp className="mx-auto h-12 w-12 text-brand" />
          <h2 className="mt-3 text-xl font-bold text-ink">
            Akses Khusus Tim Sales, Legal, Finance & Atasan
          </h2>
          <p className="mt-1 text-sm text-sub">
            Halaman Sales Pipeline Tracker ini hanya dapat diakses oleh anggota Divisi Sales, Legal, Finance, serta Atasan (Lead, Manager, Direktur, C-Level) dan Admin.
          </p>
        </div>
      </div>
    );
  }

  const personaKey = overview?.persona || salesPersona || "sales";
  const personaBadge = PERSONA_BADGE_MAP[personaKey] || PERSONA_BADGE_MAP.sales;
  const coverageHealthy =
    metrics.next_action_coverage_pct >= (metrics.next_action_target_pct || 95);
  const dark =
    typeof document !== "undefined" && document.documentElement.classList.contains("dark");

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 p-4 md:p-6">
      {/* Top Header matching HRHub.jsx — Single-line right action bar + Report to Atasan + Icon-only Sync */}
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-4 lg:flex-row lg:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-extrabold tracking-tight text-ink">
              Sales Pipeline & Pengingat Klien
            </h1>
            <span
              className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-bold ${personaBadge.cls}`}
            >
              {personaBadge.label}
            </span>
          </div>
          <p className="mt-1 text-xs sm:text-sm text-sub">
            Pantau proses deal B2B, jadwal follow-up otomatis Asli Assistant, progres NDA & PKS di Legal, penagihan invoice Finance, serta laporan otomatis ke Atasan.
          </p>
        </div>

        {/* 1-Line Action Buttons on Right */}
        <div className="flex shrink-0 flex-nowrap items-center gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => openSettingsModal("report")}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-brand/30 bg-brand/10 px-3.5 text-xs font-bold text-brand transition hover:bg-brand/15"
            title="Kirim laporan Sales Pipeline ke Atasan atau atur jadwal report otomatis"
          >
            <Send className="h-3.5 w-3.5" />
            Kirim / Jadwal Report
          </button>

          <button
            type="button"
            onClick={() => openSettingsModal("jadwal")}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-ink transition hover:bg-surface2"
            title="Atur jadwal follow-up & batas hari tiap proses"
          >
            <Settings2 className="h-3.5 w-3.5 text-brand" />
            Atur Reminder
          </button>

          <button
            type="button"
            onClick={handleRunRemindersNow}
            disabled={runningReminders}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-ink transition hover:bg-surface2 disabled:opacity-50"
            title="Kirim pengingat follow-up ke Asli Assistant & Notifikasi sekarang"
          >
            <Bell
              className={`h-3.5 w-3.5 text-amber-500 ${runningReminders ? "animate-bounce" : ""}`}
            />
            {runningReminders ? "Mengirim..." : "Ingatkan Sekarang"}
          </button>

          <button
            type="button"
            onClick={() => loadOverview({ silent: true })}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-sub transition hover:bg-surface2 hover:text-ink"
            title="Sinkronisasi Data Pipeline"
            aria-label="Sinkronisasi Data Pipeline"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin text-brand" : ""}`} />
          </button>

          <button
            type="button"
            onClick={() => setCreateDrawerOpen(true)}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-brand px-4 text-xs font-bold text-white shadow-xs transition hover:bg-brand/90"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah Deal
          </button>
        </div>
      </div>

      {/* 4 Separated KPI Cards matching HRHub.jsx */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-3xl border border-border bg-surface p-5 shadow-xs">
          <div className="flex items-center justify-between text-sub">
            <span className="text-xs font-semibold">Rencana Follow-Up Terisi</span>
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-full ${
                coverageHealthy
                  ? "bg-emerald-500/10 text-emerald-600"
                  : "bg-amber-500/10 text-amber-600"
              }`}
            >
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </div>
          <div
            className={`mt-3 text-3xl font-extrabold tracking-tight tabular-nums ${
              coverageHealthy ? "text-ink" : "text-amber-600"
            }`}
          >
            {metrics.next_action_coverage_pct}%
          </div>
          <div className="mt-1 text-xs text-sub">
            Target {metrics.next_action_target_pct || 95}% · {metrics.today_actions_count} perlu dikejar hari ini
          </div>
        </div>

        <div className="rounded-3xl border border-border bg-surface p-5 shadow-xs">
          <div className="flex items-center justify-between text-sub">
            <span className="text-xs font-semibold">
              Pipeline Aktif ({metrics.active_deals_count} Deal)
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand/10 text-brand">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-extrabold tracking-tight text-ink tabular-nums">
            {formatCompactIdr(metrics.total_pipeline_value)}
          </div>
          <div className="mt-1 text-xs text-sub">
            Rata-rata {metrics.avg_days_in_stage} hari/proses · Won {formatCompactIdr(metrics.total_won_value)}
          </div>
        </div>

        <div className="rounded-3xl border border-border bg-surface p-5 shadow-xs">
          <div className="flex items-center justify-between text-sub">
            <span className="text-xs font-semibold">Deal Tertahan & Antrean Legal</span>
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-full ${
                metrics.stalled_deals_count > 0
                  ? "bg-rose-500/10 text-rose-600"
                  : "bg-indigo-500/10 text-indigo-600"
              }`}
            >
              <Scale className="h-4 w-4" />
            </div>
          </div>
          <div
            className={`mt-3 text-3xl font-extrabold tracking-tight tabular-nums ${
              metrics.stalled_deals_count > 0 ? "text-rose-600" : "text-ink"
            }`}
          >
            {metrics.stalled_deals_count}
          </div>
          <div className="mt-1 text-xs text-sub">
            {metrics.waiting_legal_count} dokumen NDA/PKS sedang diproses Legal
          </div>
        </div>

        <div className="rounded-3xl border border-border bg-surface p-5 shadow-xs">
          <div className="flex items-center justify-between text-sub">
            <span className="text-xs font-semibold">Tagihan Telat & Siklus Klien</span>
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-full ${
                metrics.overdue_invoices_count > 0
                  ? "bg-amber-500/10 text-amber-600"
                  : "bg-emerald-500/10 text-emerald-600"
              }`}
            >
              <RupiahReceiptIcon size={16} className="h-4 w-4" />
            </div>
          </div>
          <div
            className={`mt-3 text-3xl font-extrabold tracking-tight tabular-nums ${
              metrics.overdue_invoices_count > 0 ? "text-amber-600" : "text-ink"
            }`}
          >
            {metrics.overdue_invoices_count}
          </div>
          <div className="mt-1 text-xs text-sub">
            {metrics.overdue_invoices_gt14_count} telat &gt;14 hari · {metrics.scheduled_upsell_renewal_count} jadwal upsell/renewal
          </div>
        </div>
      </div>

      {/* Direct Follow-Up & Bottleneck Reminder Strip */}
      {urgentBannerDeals.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/75 px-4 py-3">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              <h3 className="text-xs font-bold text-amber-950">
                Prioritas Follow-Up & Bottleneck Hari Ini ({urgentBannerDeals.length} Klien Perlu Tindakan)
              </h3>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => openSettingsModal("report")}
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 text-[11px] font-bold text-amber-900 transition hover:bg-amber-100"
              >
                <FileText className="h-3 w-3" />
                Report ke Atasan
              </button>
              <button
                type="button"
                onClick={() => openSettingsModal("jadwal")}
                className="inline-flex h-7 shrink-0 items-center rounded-lg border border-amber-300 bg-white px-2.5 text-[11px] font-bold text-amber-900 transition hover:bg-amber-100"
              >
                Atur Jadwal
              </button>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {urgentBannerDeals.slice(0, 6).map((d) => {
              let badgeText = "Follow-Up Hari Ini";
              let badgeColor = "bg-amber-100 text-amber-800";
              if (d.is_invoice_overdue) {
                badgeText = `Inv Telat ${Math.abs(d.invoice_days_from_today || d.invoice_days_overdue || 1)}h`;
                badgeColor = "bg-rose-100 text-rose-700";
              } else if (d.is_missing_next_action) {
                badgeText = "Wajib Isi Next Action";
                badgeColor = "bg-rose-100 text-rose-700";
              } else if (d.is_next_action_overdue) {
                badgeText = `Terlewat ${Math.abs(d.next_action_days_from_today || 1)}h`;
                badgeColor = "bg-rose-100 text-rose-700";
              } else if (d.is_aging_breached) {
                badgeText = `${STAGE_MAP[d.stage]?.shortLabel || d.stage} ${d.days_in_stage}h`;
                badgeColor = "bg-amber-100 text-amber-800";
              } else if (d.is_waiting_legal) {
                badgeText =
                  d.nda_status !== "signed" && d.nda_status !== "not_started"
                    ? `NDA ${d.nda_position === "client" ? "Di Klien" : "Di Internal"}`
                    : `PKS ${d.pks_position === "client" ? "Di Klien" : "Di Internal"}`;
                badgeColor = "bg-indigo-100 text-indigo-800";
              }

              const waHref = buildSalesWhatsAppUrl(d, me?.name || "Tim ASLI RI");

              return (
                <div
                  key={d.id}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/80 bg-white px-2.5 py-1 text-xs shadow-2xs"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedDealId(d.id)}
                    className="flex items-center gap-1.5 text-left font-bold text-ink hover:text-brand"
                  >
                    <span className="max-w-[155px] truncate">{d.company_name}</span>
                    <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${badgeColor}`}>
                      {badgeText}
                    </span>
                  </button>
                  <div className="flex items-center gap-0.5 border-l border-border pl-1.5">
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Kirim pesan follow-up WhatsApp"
                      className="rounded-md p-1 text-emerald-600 transition hover:bg-emerald-50"
                    >
                      <MessageCircle className="h-3 w-3" />
                    </a>
                    {d.primary_task_id ? (
                      <Link
                        to={`/tasks?task=${d.primary_task_id}`}
                        title={`Buka Card Tugas ${d.primary_task_key || ""}`}
                        className="rounded-md p-1 text-brand transition hover:bg-brand/10"
                      >
                        <ListTodo className="h-3 w-3" />
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) =>
                          handleOneClickCreateTask(
                            d.id,
                            d.is_invoice_overdue
                              ? "finance_invoice"
                              : d.is_waiting_legal
                                ? d.pks_status !== "not_started" && d.pks_status !== "signed"
                                  ? "legal_pks"
                                  : "legal_nda"
                                : "followup",
                            e
                          )
                        }
                        title="Buat Card Tugas"
                        className="rounded-md p-1 text-brand transition hover:bg-brand/10"
                      >
                        <ListTodo className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Primary Tabs + Layout Switcher & Export Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("pipeline")}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition ${
              activeTab === "pipeline"
                ? "bg-brand text-white shadow-xs"
                : "border border-border bg-surface text-sub hover:bg-surface2 hover:text-ink"
            }`}
          >
            <TrendingUp className="h-3.5 w-3.5" />
            Pipeline Deal ({deals.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("legal_invoice")}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition ${
              activeTab === "legal_invoice"
                ? "bg-brand text-white shadow-xs"
                : "border border-border bg-surface text-sub hover:bg-surface2 hover:text-ink"
            }`}
          >
            <Scale className="h-3.5 w-3.5" />
            Antrean Legal & Tagihan Invoice ({legalAndInvoiceDeals.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("siklus_klien")}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition ${
              activeTab === "siklus_klien"
                ? "bg-brand text-white shadow-xs"
                : "border border-border bg-surface text-sub hover:bg-surface2 hover:text-ink"
            }`}
          >
            <CalendarClock className="h-3.5 w-3.5" />
            Siklus Klien Aktif & Sapa Ulang ({activeClientCycleDeals.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeTab === "pipeline" && (
            <div className="inline-flex h-9 items-center rounded-xl border border-border bg-surface p-1">
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition ${
                  viewMode === "table" ? "bg-brand text-white" : "text-sub hover:text-ink"
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                Tabel Compact
              </button>
              <button
                type="button"
                onClick={() => setViewMode("kanban")}
                className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition ${
                  viewMode === "kanban" ? "bg-brand text-white" : "text-sub hover:text-ink"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Papan 10 Proses
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => exportSalesDealsToCsv(filteredDeals)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-ink transition hover:bg-surface2"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => exportSalesDealsToExcel(filteredDeals)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-ink transition hover:bg-surface2"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
            Excel
          </button>
        </div>
      </div>

      {/* TAB 1: PIPELINE DEAL */}
      {activeTab === "pipeline" && (
        <div className="space-y-3.5">
          {/* Quick View Presets + Uniform AppSelect Dropdown Filter Bar */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: "all", label: "Semua Kasus Klien", count: deals.length },
                {
                  id: "today_followup",
                  label: "Follow-Up Hari Ini / Terlewat",
                  count: deals.filter(
                    (d) =>
                      d.is_next_action_today ||
                      d.is_next_action_overdue ||
                      d.is_missing_next_action
                  ).length,
                  alert: true,
                },
                {
                  id: "stalled",
                  label: "Deal Tertahan (Bottleneck)",
                  count: deals.filter((d) => d.is_stalled).length,
                  alert: true,
                },
                {
                  id: "waiting_legal",
                  label: "Menunggu Legal (NDA / PKS)",
                  count: deals.filter((d) => d.is_waiting_legal).length,
                },
                {
                  id: "overdue_invoice",
                  label: "Tagihan Invoice Terlambat",
                  count: deals.filter((d) => d.is_invoice_overdue).length,
                  alert: true,
                },
                {
                  id: "nurture_recheck",
                  label: "Nurture & Cek Ulang 90 Hari",
                  count: deals.filter((d) => d.in_nurture || d.stage === "closed_lost").length,
                },
              ].map((v) => {
                const active = quickView === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setQuickView(v.id)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition ${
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
                            ? "bg-rose-100 text-rose-700"
                            : "bg-surface2 text-sub"
                      }`}
                    >
                      {v.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Search & Uniform AppSelect Filter Bar */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-sub" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari perusahaan, PIC klien, produk, nomor invoice, atau next action..."
                  className="h-9 w-full rounded-xl border border-border bg-surface pr-3 pl-9 text-xs text-ink placeholder:text-sub outline-none transition focus:border-brand"
                />
              </div>

              <AppSelect
                value={stageFilter}
                onValueChange={setStageFilter}
                placeholder="Semua Proses"
                className="h-9 w-44 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-ink"
                options={[
                  { value: "ALL", label: "Semua Proses" },
                  ...SALES_STAGES.map((s) => ({
                    value: s.key,
                    label: `${s.order}. ${s.label}`,
                  })),
                ]}
              />

              <AppSelect
                value={ownerFilter}
                onValueChange={setOwnerFilter}
                placeholder="Semua PIC Sales"
                className="h-9 w-40 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-ink"
                options={[
                  { value: "ALL", label: "Semua PIC Sales" },
                  ...salesOwnersList.map((o) => ({
                    value: o.id,
                    label: o.name,
                  })),
                ]}
              />

              <AppSelect
                value={bottleneckFilter}
                onValueChange={setBottleneckFilter}
                placeholder="Semua Kondisi"
                className="h-9 w-44 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-ink"
                options={[
                  { value: "ALL", label: "Semua Kondisi / Hambatan" },
                  ...BOTTLENECK_OPTIONS.map((b) => ({
                    value: b.key,
                    label: b.label,
                  })),
                ]}
              />
            </div>
          </div>

          {/* VIEW 1A: COMPACT TABLE — ZERO HORIZONTAL SCROLL, ZERO TRUNCATION & NO COMPANY AVATAR */}
          {viewMode === "table" ? (
            <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs">
              <table className="w-full table-fixed text-left text-xs">
                <thead>
                  <tr className="border-b border-border bg-surface2/60 text-[10px] font-extrabold tracking-wider text-sub uppercase">
                    <th className="w-[17.5%] px-3 py-2.5">Perusahaan & PIC Klien</th>
                    <th className="w-[15%] px-2 py-2.5">Produk & Nilai Deal</th>
                    <th className="w-[14.5%] px-2 py-2.5">Proses & Durasi</th>
                    <th className="w-[23.5%] px-2 py-2.5">Rencana Follow-Up & Task</th>
                    <th className="w-[13%] px-2 py-2.5">Legal & Tagihan</th>
                    <th className="w-[8%] px-2 py-2.5">PIC</th>
                    <th className="w-[8.5%] px-2.5 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-sub">
                        Memuat simulasi pipeline klien...
                      </td>
                    </tr>
                  ) : filteredDeals.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-sub">
                        Tidak ada deal yang sesuai dengan filter saat ini.
                      </td>
                    </tr>
                  ) : (
                    filteredDeals.map((d) => {
                      const st = STAGE_MAP[d.stage] || SALES_STAGES[0];
                      const bn = BOTTLENECK_MAP[d.bottleneck_type];
                      const waUrl = buildSalesWhatsAppUrl(d, me?.name || "Tim ASLI RI");
                      const mailUrl = buildSalesMailtoUrl(d, me?.name || "Tim ASLI RI");
                      const nextActionUrgent =
                        d.is_missing_next_action || d.is_next_action_overdue;
                      const ownerFirstName = String(d.sales_owner_name || "—").split(" ")[0];

                      const hasNda = d.nda_status && d.nda_status !== "not_started";
                      const hasPks = d.pks_status && d.pks_status !== "not_started";
                      const hasInv = d.invoice_status && d.invoice_status !== "not_sent";

                      return (
                        <tr
                          key={d.id}
                          onClick={() => setSelectedDealId(d.id)}
                          className="group cursor-pointer align-middle transition hover:bg-surface2/50"
                        >
                          {/* 1. Perusahaan & PIC Klien (Full Text, Zero Ellipsis, No Company Avatar) */}
                          <td className="px-3 py-2.5">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="whitespace-normal break-words font-bold leading-snug text-ink group-hover:text-brand">
                                  {d.company_name}
                                </p>
                                {d.in_nurture && (
                                  <span className="shrink-0 rounded-sm bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                                    Nurture
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 whitespace-normal break-words text-[11px] leading-snug text-sub">
                                {d.client_pic_name || "—"}
                              </p>
                            </div>
                          </td>

                          {/* 2. Produk & Nilai Deal (Full Text, Zero Ellipsis) */}
                          <td className="px-2 py-2.5">
                            <p className="font-bold text-ink tabular-nums">
                              {formatIdrCurrency(d.deal_value)}
                            </p>
                            <p className="mt-0.5 whitespace-normal break-words text-[11px] leading-snug text-sub">
                              {d.product_interest}
                            </p>
                          </td>

                          {/* 3. Direct Stage Switcher + Compact Single-Line Aging (Full Concise Stage Label) */}
                          <td
                            className="px-2 py-2.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <AppSelect
                              value={d.stage}
                              disabled={updatingStageDealId === d.id}
                              onValueChange={(nextStage) => handleQuickStageChange(d, nextStage)}
                              className={`h-7 w-full rounded-xl border px-2 text-[11px] font-bold ${st.badgeClass}`}
                              options={SALES_STAGES.map((s) => ({
                                value: s.key,
                                label: `${s.order}. ${s.label}`,
                              }))}
                            />
                            <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px] tabular-nums">
                              <span
                                className={
                                  d.is_aging_breached
                                    ? "font-bold text-rose-600"
                                    : "text-sub"
                                }
                              >
                                {d.days_in_stage}h di proses ini
                              </span>
                              {d.is_aging_breached && (
                                <span className="rounded-sm bg-rose-100 px-1 py-0.2 text-[9px] font-bold text-rose-700">
                                  &gt;{d.stage_max_days}h
                                </span>
                              )}
                            </div>
                          </td>

                          {/* 4. Next Action + Tanggal + Linked Card Task + Bottleneck (Full Text, Zero Ellipsis) */}
                          <td className="px-2 py-2.5">
                            {d.is_missing_next_action ? (
                              <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                                <AlertTriangle className="h-3 w-3 shrink-0" />
                                Wajib isi follow-up!
                              </span>
                            ) : (
                              <div className="min-w-0">
                                <p className="whitespace-normal break-words font-semibold leading-snug text-ink">
                                  {d.next_action || "—"}
                                </p>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px]">
                                  <span
                                    className={`font-bold tabular-nums ${
                                      nextActionUrgent
                                        ? "text-rose-600"
                                        : d.is_next_action_today
                                          ? "text-amber-600"
                                          : "text-sub"
                                    }`}
                                  >
                                    {formatShortDateId(d.next_action_date)} ·{" "}
                                    {formatRelativeDayLabel(d.next_action_days_from_today)}
                                  </span>
                                  {d.primary_task_id && (
                                    <Link
                                      to={`/tasks?task=${d.primary_task_id}`}
                                      onClick={(e) => e.stopPropagation()}
                                      className="inline-flex items-center gap-0.5 rounded-sm border border-brand/25 bg-brand/10 px-1.5 py-0.2 text-[10px] font-bold text-brand hover:bg-brand/15"
                                      title="Buka Card Tugas di Board Sales Pipeline"
                                    >
                                      {d.primary_task_key || "Task"}
                                    </Link>
                                  )}
                                </div>
                              </div>
                            )}
                            {d.bottleneck_type && d.bottleneck_type !== "none" && (
                              <p className="mt-0.5 whitespace-normal break-words text-[10px] font-semibold leading-snug text-amber-700">
                                Hambatan: {bn?.label || d.bottleneck_type}
                              </p>
                            )}
                          </td>

                          {/* 5. Compact Legal & Tagihan Badges */}
                          <td className="px-2 py-2.5">
                            <div className="flex flex-col gap-1">
                              {hasNda && (
                                <span
                                  className={`inline-flex w-fit max-w-full flex-wrap items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold leading-tight ${
                                    d.nda_status === "signed"
                                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                      : "border-indigo-200 bg-indigo-50 text-indigo-800"
                                  }`}
                                >
                                  <strong>NDA:</strong> {COMPACT_LEGAL_STATUS[d.nda_status] || d.nda_status}{" "}
                                  {d.nda_draft_version} · {d.nda_position === "client" ? "Klien" : "Internal"}
                                </span>
                              )}
                              {hasPks && (
                                <span
                                  className={`inline-flex w-fit max-w-full flex-wrap items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold leading-tight ${
                                    d.pks_status === "signed"
                                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                      : "border-purple-200 bg-purple-50 text-purple-800"
                                  }`}
                                >
                                  <strong>PKS:</strong> {COMPACT_LEGAL_STATUS[d.pks_status] || d.pks_status}{" "}
                                  {d.pks_draft_version} · {d.pks_position === "client" ? "Klien" : "Internal"}
                                </span>
                              )}
                              {hasInv && (
                                <span
                                  className={`inline-flex w-fit max-w-full flex-wrap items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold leading-tight ${
                                    d.is_invoice_overdue
                                      ? "border-rose-200 bg-rose-50 font-bold text-rose-700"
                                      : d.invoice_status === "paid"
                                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                        : "border-amber-200 bg-amber-50 text-amber-800"
                                  }`}
                                >
                                  <strong>Inv:</strong>{" "}
                                  {COMPACT_INVOICE_STATUS[d.invoice_status] || d.invoice_status}
                                  {d.invoice_due_date ? ` · ${formatShortDateId(d.invoice_due_date)}` : ""}
                                </span>
                              )}
                              {!hasNda && !hasPks && !hasInv && (
                                <span className="text-[11px] text-sub">—</span>
                              )}
                            </div>
                          </td>

                          {/* 6. PIC Sales */}
                          <td className="px-2 py-2.5">
                            <div
                              className="flex items-center gap-1.5"
                              title={d.sales_owner_name || "PIC Sales"}
                            >
                              <Avatar
                                user={{
                                  name: d.sales_owner_name || "Sales",
                                  avatar: d.sales_owner_avatar,
                                }}
                                size={20}
                              />
                              <span className="whitespace-normal break-words text-[11px] font-semibold leading-tight text-ink">
                                {ownerFirstName}
                              </span>
                            </div>
                          </td>

                          {/* 7. Tindakan Cepat (WA, Email, Task) — All 3 Buttons Fit 100% Without Clipping */}
                          <td
                            className="px-2.5 py-2.5 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center justify-end gap-1">
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="1-Klik Follow-Up via WhatsApp"
                                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 transition hover:bg-emerald-100"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                              </a>
                              <a
                                href={mailUrl}
                                title="1-Klik Follow-Up via Email"
                                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-sky-700 transition hover:bg-sky-100"
                              >
                                <Mail className="h-3.5 w-3.5" />
                              </a>
                              {d.primary_task_id ? (
                                <Link
                                  to={`/tasks?task=${d.primary_task_id}`}
                                  title={`Buka Card Tugas ${d.primary_task_key || ""}`}
                                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-brand/25 bg-brand/10 text-brand transition hover:bg-brand/15"
                                >
                                  <ListTodo className="h-3.5 w-3.5" />
                                </Link>
                              ) : (
                                <button
                                  type="button"
                                  disabled={creatingTaskForDealId === `${d.id}:followup`}
                                  onClick={(e) => handleOneClickCreateTask(d.id, "followup", e)}
                                  title="Buat Card Tugas di Board Sales Pipeline"
                                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-sub transition hover:bg-surface2 hover:text-brand"
                                >
                                  <ListTodo className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            /* VIEW 1B: PAPAN 10 TAHAP — IDENTICAL UI STYLE TO TASK MANAGEMENT (Board.jsx) */
            <div className="space-y-3">
              {/* Stage Quick-Jump Pill Strip matching Board.jsx */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {SALES_STAGES.map((st) => {
                  const count = filteredDeals.filter((d) => d.stage === st.key).length;
                  return (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() =>
                        document.getElementById(`sales-kanban-col-${st.key}`)?.scrollIntoView({
                          behavior: "smooth",
                          inline: "center",
                          block: "nearest",
                        })
                      }
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-ink shadow-2xs transition hover:border-brand/40 active:scale-95"
                    >
                      <span className={`h-2 w-2 rounded-full ${st.dotClass}`} />
                      <span>
                        {st.order}. {st.shortLabel}
                      </span>
                      <span className="rounded-full bg-surface2 px-1.5 text-[10px] font-bold text-sub">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* 10-Stage Kanban Columns Styled Identically to Board.jsx */}
              <div className="flex snap-x snap-mandatory gap-3.5 overflow-x-auto pb-4">
                {SALES_STAGES.map((st) => {
                  const stageDeals = filteredDeals.filter((d) => d.stage === st.key);
                  const stageTotal = stageDeals.reduce(
                    (sum, d) => sum + Number(d.deal_value || 0),
                    0
                  );
                  const isColumnOver = overStageKey === st.key;
                  const colBg = st.columnColor || "#F0F4FA";

                  return (
                    <div
                      key={st.key}
                      id={`sales-kanban-col-${st.key}`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (overStageKey !== st.key) setOverStageKey(st.key);
                      }}
                      onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget)) {
                          setOverStageKey(null);
                        }
                      }}
                      onDrop={(e) => handleKanbanDrop(e, st.key)}
                      className={`flex w-[295px] shrink-0 snap-center flex-col rounded-2xl sm:rounded-3xl border p-2.5 sm:p-3 transition-[transform,box-shadow,border-color] duration-150 ease-out ${
                        isColumnOver
                          ? "border-brand scale-[1.01] shadow-lg"
                          : "border-transparent scale-100 shadow-none"
                      }`}
                      style={{
                        background: dark ? `${colBg}1A` : colBg,
                      }}
                    >
                      {/* Column Header matching Board.jsx */}
                      <div className="mb-3 flex items-center gap-2 px-1">
                        <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-surface px-1.5 text-xs font-bold text-ink shadow-2xs">
                          {stageDeals.length}
                        </span>
                        <div className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-bold text-ink">
                            {st.order}. {st.label}
                          </span>
                          <span className="block text-[11px] font-bold text-sub tabular-nums">
                            {formatCompactIdr(stageTotal)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCreateDrawerOpen(true)}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sub transition-colors hover:bg-surface hover:text-ink"
                          title={`Tambah deal di proses ${st.label}`}
                        >
                          <Plus size={16} />
                        </button>
                      </div>

                      {/* Column Cards matching TaskCard in Board.jsx */}
                      <div className="flex min-h-[120px] flex-1 flex-col gap-3">
                        {stageDeals.map((d) => {
                          const waUrl = buildSalesWhatsAppUrl(d, me?.name || "Tim ASLI RI");
                          const mailUrl = buildSalesMailtoUrl(d, me?.name || "Tim ASLI RI");
                          const isDragging = draggingDealId === d.id;
                          const isDone = d.stage === "closed_won";
                          const progressPct = st.progressPct ?? 20;

                          // Compliance status pill matching TaskCard in Board.jsx
                          let compLabel = "On time";
                          let compStyle =
                            "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300";
                          let compDot = "bg-emerald-500";
                          if (d.is_invoice_overdue) {
                            compLabel = `Invoice Telat ${Math.abs(d.invoice_days_from_today || 1)}h`;
                            compStyle =
                              "bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300";
                            compDot = "bg-rose-500";
                          } else if (d.is_next_action_overdue || d.is_missing_next_action) {
                            compLabel = d.is_missing_next_action
                              ? "Wajib Isi Action"
                              : "Overdue";
                            compStyle =
                              "bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300";
                            compDot = "bg-rose-500";
                          } else if (d.is_aging_breached) {
                            compLabel = `Tertahan ${d.days_in_stage}h`;
                            compStyle =
                              "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300";
                            compDot = "bg-amber-500";
                          } else if (d.is_next_action_today) {
                            compLabel = "Follow-Up Hari Ini";
                            compStyle =
                              "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300";
                            compDot = "bg-amber-500";
                          }

                          return (
                            <div
                              key={d.id}
                              draggable
                              onDragStart={(e) => {
                                setDraggingDealId(d.id);
                                e.dataTransfer.effectAllowed = "move";
                                e.dataTransfer.setData("text/plain", d.id);
                              }}
                              onDragEnd={() => {
                                setDraggingDealId(null);
                                setOverStageKey(null);
                              }}
                              onClick={() => setSelectedDealId(d.id)}
                              className={`group relative w-full min-w-0 cursor-grab overflow-hidden rounded-2xl sm:rounded-[26px] border border-slate-100/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-left shadow-[0_4px_20px_rgba(0,0,0,0.03)] transition-[transform,box-shadow,opacity] duration-150 ease-out hover:-translate-y-0.5 hover:shadow-[0_8px_30px_rgba(0,0,0,0.08)] active:cursor-grabbing ${
                                isDragging
                                  ? "scale-95 border-dashed border-brand opacity-30 shadow-none"
                                  : "scale-100 opacity-100"
                              }`}
                            >
                              {/* Top Header: Days in stage + Quick actions */}
                              <div className="flex items-center justify-between text-slate-400">
                                <span className="text-[12px] font-medium tracking-tight text-[#64748B] dark:text-slate-400">
                                  {d.days_in_stage} hari di proses ini
                                </span>
                                <div
                                  className="flex items-center gap-1"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <a
                                    href={waUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="WhatsApp PIC"
                                    className="rounded-full p-1.5 text-emerald-600 transition-colors hover:bg-emerald-50 dark:hover:bg-slate-800"
                                  >
                                    <MessageCircle size={13} strokeWidth={2.2} />
                                  </a>
                                  <a
                                    href={mailUrl}
                                    title="Email PIC"
                                    className="rounded-full p-1.5 text-sky-600 transition-colors hover:bg-sky-50 dark:hover:bg-slate-800"
                                  >
                                    <Mail size={13} strokeWidth={2.2} />
                                  </a>
                                </div>
                              </div>

                              {/* Title & Subtitle */}
                              <h3 className="mt-2.5 mb-1 line-clamp-1 text-[15px] font-bold leading-snug tracking-tight text-[#0F172A] dark:text-slate-100">
                                <span
                                  className={
                                    isDone
                                      ? "text-emerald-700 dark:text-emerald-300"
                                      : ""
                                  }
                                >
                                  {d.company_name}
                                </span>
                              </h3>
                              <p className="mb-2.5 truncate text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                                {d.client_pic_name} · {d.product_interest}
                              </p>

                              {/* Deal Value Chip & Compliance Badge matching TaskCard */}
                              <div className="mb-3 flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex items-center rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-extrabold text-[#0F172A] dark:text-slate-100 tabular-nums">
                                  {formatIdrCurrency(d.deal_value)}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${compStyle}`}
                                >
                                  <span className={`h-1.5 w-1.5 rounded-full ${compDot}`} />
                                  {compLabel}
                                </span>
                              </div>

                              {/* Next Action Preview */}
                              <div className="mb-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 px-2.5 py-2 text-[11px]">
                                <p className="line-clamp-1 font-semibold text-[#0F172A] dark:text-slate-100">
                                  {d.next_action || "Belum ada rencana follow-up"}
                                </p>
                                <p className="mt-0.5 text-[10px] font-bold text-[#64748B] dark:text-slate-400">
                                  Target: {formatShortDateId(d.next_action_date)} (
                                  {formatRelativeDayLabel(d.next_action_days_from_today)})
                                </p>
                              </div>

                              {/* PROGRES Bar matching TaskCard in Board.jsx */}
                              <div className="mb-3.5">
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
                                  <span className="min-w-[32px] text-right text-[12px] font-extrabold tracking-tight text-[#0F172A] dark:text-slate-100">
                                    {progressPct}%
                                  </span>
                                </div>
                              </div>

                              {/* Footer: Card Task Chip + Owner Avatar matching TaskCard */}
                              <div
                                className="flex items-center justify-between pt-1"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="flex items-center gap-2 text-[12px] font-medium text-[#64748B] dark:text-slate-400">
                                  {d.primary_task_id ? (
                                    <Link
                                      to={`/tasks?task=${d.primary_task_id}`}
                                      className="inline-flex items-center gap-1 rounded-lg border border-brand/25 bg-brand/10 px-2 py-0.5 text-[11px] font-bold text-brand hover:bg-brand/15"
                                      title="Buka Card Tugas di Task Management"
                                    >
                                      <ListTodo className="h-3 w-3" />
                                      {d.primary_task_key || "Task"}
                                    </Link>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={(e) =>
                                        handleOneClickCreateTask(d.id, "followup", e)
                                      }
                                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:border-brand hover:text-brand"
                                    >
                                      <ListTodo className="h-3 w-3 text-brand" />
                                      + Buat Task
                                    </button>
                                  )}
                                </div>

                                <div
                                  className="flex items-center gap-1.5"
                                  title={d.sales_owner_name}
                                >
                                  <span className="max-w-[85px] truncate text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                                    {String(d.sales_owner_name || "").split(" ")[0]}
                                  </span>
                                  <Avatar
                                    user={{
                                      name: d.sales_owner_name || "Sales",
                                      avatar: d.sales_owner_avatar,
                                    }}
                                    size={24}
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}

                        {/* Drop Target Helper when dragging over column */}
                        {isColumnOver &&
                          draggingDealId &&
                          !stageDeals.some((x) => x.id === draggingDealId) && (
                            <div className="pointer-events-none animate-pulse rounded-2xl border-2 border-dashed border-brand/60 bg-brand/5 p-4 text-center text-xs font-bold text-brand">
                              Lepas untuk pindahkan ke {st.label}
                            </div>
                          )}

                        {/* Bottom Dashed Button matching Board.jsx */}
                        <button
                          type="button"
                          onClick={() => setCreateDrawerOpen(true)}
                          className="mt-1 flex h-11 items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-[color:var(--c-border)] text-sm font-semibold text-sub transition-colors hover:bg-surface hover:text-ink"
                        >
                          + Deal Baru
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ANTREAN LEGAL (NDA & PKS) DAN TAGIHAN INVOICE (FINANCE) */}
      {activeTab === "legal_invoice" && (
        <div className="space-y-6">
          {/* Tracker Legal Section */}
          <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface2/40 px-5 py-3.5">
              <div>
                <h2 className="text-sm font-extrabold text-ink">
                  Antrean Dokumen Legal (Status NDA & PKS Terpisah)
                </h2>
                <p className="text-xs text-sub">
                  Pengingat otomatis dikirim setiap 3 hari ke Sales & Legal, serta eskalasi ke Atasan bila NDA melewati H+10.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border bg-surface2/60 text-[11px] font-bold tracking-wider text-sub uppercase">
                    <th className="px-4 py-3">Perusahaan & Produk</th>
                    <th className="px-4 py-3">Status & Versi NDA</th>
                    <th className="px-4 py-3">Status & Versi PKS</th>
                    <th className="px-4 py-3">Durasi & PIC Legal</th>
                    <th className="px-4 py-3 text-right">1-Klik Task ke Legal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {legalAndInvoiceDeals.map((d) => {
                    const ndaSt = LEGAL_STATUS_MAP[d.nda_status] || LEGAL_STATUS_MAP.not_started;
                    const pksSt = LEGAL_STATUS_MAP[d.pks_status] || LEGAL_STATUS_MAP.not_started;
                    const ndaPos = LEGAL_POSITION_MAP[d.nda_position] || LEGAL_POSITION_MAP.us;
                    const pksPos = LEGAL_POSITION_MAP[d.pks_position] || LEGAL_POSITION_MAP.us;

                    return (
                      <tr
                        key={d.id}
                        onClick={() => setSelectedDealId(d.id)}
                        className="cursor-pointer transition hover:bg-surface2/50"
                      >
                        <td className="px-4 py-3">
                          <p className="font-bold text-ink">{d.company_name}</p>
                          <p className="text-[11px] text-sub">
                            {d.product_interest} · Sales: {d.sales_owner_name}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${ndaSt.badgeClass}`}
                            >
                              {ndaSt.label}
                            </span>
                            {d.nda_status !== "not_started" && (
                              <>
                                <span className="rounded-md bg-surface2 px-1.5 py-0.5 text-[11px] font-bold text-ink">
                                  {d.nda_draft_version || "v1.0"}
                                </span>
                                <span
                                  className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${ndaPos.badgeClass}`}
                                >
                                  {ndaPos.label}
                                </span>
                              </>
                            )}
                          </div>
                          {d.nda_note && (
                            <p className="mt-1 max-w-[230px] truncate text-[11px] text-sub">
                              {d.nda_note}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${pksSt.badgeClass}`}
                            >
                              {pksSt.label}
                            </span>
                            {d.pks_status !== "not_started" && (
                              <>
                                <span className="rounded-md bg-surface2 px-1.5 py-0.5 text-[11px] font-bold text-ink">
                                  {d.pks_draft_version || "v1.0"}
                                </span>
                                <span
                                  className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${pksPos.badgeClass}`}
                                >
                                  {pksPos.label}
                                </span>
                              </>
                            )}
                          </div>
                          {d.pks_note && (
                            <p className="mt-1 max-w-[230px] truncate text-[11px] text-sub">
                              {d.pks_note}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <p
                            className={`font-bold tabular-nums ${
                              d.is_aging_breached ? "text-rose-600" : "text-ink"
                            }`}
                          >
                            {d.days_in_stage} hari di proses {STAGE_MAP[d.stage]?.shortLabel}
                          </p>
                          <p className="text-[11px] text-sub">
                            PIC Legal: {d.legal_pic_name || "Tim Legal"}
                          </p>
                        </td>
                        <td
                          className="px-4 py-3 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={creatingTaskForDealId === `${d.id}:legal_nda`}
                              onClick={(e) => handleOneClickCreateTask(d.id, "legal_nda", e)}
                              className="inline-flex h-8 items-center rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                            >
                              + Task NDA
                            </button>
                            <button
                              type="button"
                              disabled={creatingTaskForDealId === `${d.id}:legal_pks`}
                              onClick={(e) => handleOneClickCreateTask(d.id, "legal_pks", e)}
                              className="inline-flex h-8 items-center rounded-xl border border-purple-200 bg-purple-50 px-3 text-[11px] font-bold text-purple-700 hover:bg-purple-100"
                            >
                              + Task PKS
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tracker Invoice Section */}
          <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface2/40 px-5 py-3.5">
              <div>
                <h2 className="text-sm font-extrabold text-ink">
                  Tracker Tagihan & Penagihan Invoice (Finance)
                </h2>
                <p className="text-xs text-sub">
                  Pengingat otomatis jalan di H-7, H-0 (hari jatuh tempo), H+3 (Finance), H+7 (Sales), dan H+14 (Eskalasi Atasan).
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border bg-surface2/60 text-[11px] font-bold tracking-wider text-sub uppercase">
                    <th className="px-4 py-3">Perusahaan & No. Invoice</th>
                    <th className="px-4 py-3">Nominal Tagihan</th>
                    <th className="px-4 py-3">Status Tagihan</th>
                    <th className="px-4 py-3">Jatuh Tempo & Keterlambatan</th>
                    <th className="px-4 py-3">Catatan Finance</th>
                    <th className="px-4 py-3 text-right">Tindakan Penagihan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {legalAndInvoiceDeals.map((d) => {
                    const invSt =
                      INVOICE_STATUS_MAP[d.invoice_status] || INVOICE_STATUS_MAP.not_sent;
                    const waUrl = buildSalesWhatsAppUrl(d, me?.name || "Tim Finance ASLI RI");
                    return (
                      <tr
                        key={d.id}
                        onClick={() => setSelectedDealId(d.id)}
                        className="cursor-pointer transition hover:bg-surface2/50"
                      >
                        <td className="px-4 py-3">
                          <p className="font-bold text-ink">{d.company_name}</p>
                          <p className="text-[11px] font-semibold text-sub">
                            {d.invoice_number || "Belum terbit nomor invoice"}
                          </p>
                        </td>
                        <td className="px-4 py-3 font-extrabold text-ink tabular-nums">
                          {formatIdrCurrency(d.invoice_amount || d.deal_value)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${invSt.badgeClass}`}
                          >
                            {invSt.label}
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
                                  ? "text-rose-600"
                                  : "text-sub"
                              }`}
                            >
                              {formatRelativeDayLabel(d.invoice_days_from_today)}
                            </p>
                          )}
                        </td>
                        <td className="max-w-[220px] px-4 py-3">
                          <p className="truncate text-ink">{d.invoice_note || d.last_note || "—"}</p>
                          <p className="text-[11px] text-sub">
                            PIC Finance: {d.finance_pic_name || "Tim Finance"}
                          </p>
                        </td>
                        <td
                          className="px-4 py-3 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-8 items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100"
                            >
                              <MessageCircle className="h-3 w-3" />
                              WA Tagihan
                            </a>
                            <button
                              type="button"
                              disabled={creatingTaskForDealId === `${d.id}:finance_invoice`}
                              onClick={(e) =>
                                handleOneClickCreateTask(d.id, "finance_invoice", e)
                              }
                              className="inline-flex h-8 items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
                            >
                              <ListTodo className="h-3 w-3" />
                              Task Penagihan
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SIKLUS KLIEN AKTIF & SAPA ULANG 90H */}
      {activeTab === "siklus_klien" && (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs">
          <div className="border-b border-border bg-surface2/40 px-5 py-3.5">
            <h2 className="text-sm font-extrabold text-ink">
              Siklus Pendampingan Klien Aktif (Closed Won) & Jadwal Sapa Ulang (Closed Lost / Nurture)
            </h2>
            <p className="text-xs text-sub">
              Menjaga retensi klien lewat jadwal check-in 30 hari, penawaran upsell 60 hari, pengingat perpanjangan kontrak H-90/H-60/H-30, serta hubungi ulang deal batal setelah 90 hari.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-surface2/60 text-[11px] font-bold tracking-wider text-sub uppercase">
                  <th className="px-4 py-3">Klien & Status</th>
                  <th className="px-4 py-3">Jadwal Sapa Rutin (30 Hari)</th>
                  <th className="px-4 py-3">Jadwal Tanya Upsell (60 Hari)</th>
                  <th className="px-4 py-3">Akhir Kontrak / Sapa Ulang 90H</th>
                  <th className="px-4 py-3">Peluang Upsell / Alasan Batal</th>
                  <th className="px-4 py-3 text-right">Aksi Cepat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {activeClientCycleDeals.map((d) => {
                  const st = STAGE_MAP[d.stage] || SALES_STAGES[0];
                  const waUrl = buildSalesWhatsAppUrl(d, me?.name || "Tim ASLI RI");
                  return (
                    <tr
                      key={d.id}
                      onClick={() => setSelectedDealId(d.id)}
                      className="cursor-pointer transition hover:bg-surface2/50"
                    >
                      <td className="px-4 py-3">
                        <p className="font-bold text-ink">{d.company_name}</p>
                        <div className="mt-1 flex items-center gap-1.5">
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${st.badgeClass}`}
                          >
                            {st.label}
                          </span>
                          <span className="text-[11px] font-bold text-sub tabular-nums">
                            {formatIdrCurrency(d.deal_value)}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-ink">
                          {formatShortDateId(d.checkin_30d_date)}
                        </p>
                        <p className="text-[11px] text-sub">
                          {formatRelativeDayLabel(d.checkin_days_from_today)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-ink">
                          {formatShortDateId(d.upsell_60d_date)}
                        </p>
                        <p className="text-[11px] text-sub">
                          {formatRelativeDayLabel(d.upsell_days_from_today)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        {d.stage === "closed_lost" || d.in_nurture ? (
                          <div>
                            <span className="text-[11px] font-bold text-amber-700">
                              Sapa Ulang: {formatShortDateId(d.recheck_date)}
                            </span>
                            <p className="text-[11px] text-sub">
                              {formatRelativeDayLabel(d.recheck_days_from_today)}
                            </p>
                          </div>
                        ) : (
                          <div>
                            <p className="font-bold text-ink">
                              {formatShortDateId(d.contract_end_date)}
                            </p>
                            {d.contract_days_left !== null && (
                              <p
                                className={`text-[11px] font-bold ${
                                  d.contract_days_left <= 60
                                    ? "text-amber-600"
                                    : "text-emerald-600"
                                }`}
                              >
                                H-{Math.max(0, d.contract_days_left)} menuju renewal
                              </p>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="max-w-[260px] px-4 py-3">
                        <p className="line-clamp-2 text-ink">
                          {d.stage === "closed_lost"
                            ? `Alasan batal: ${d.lost_reason || "—"}`
                            : d.upsell_potential_note || d.last_note || "—"}
                        </p>
                      </td>
                      <td
                        className="px-4 py-3 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100"
                          >
                            <MessageCircle className="h-3 w-3" />
                            Sapa WA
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
                              onClick={(e) => handleOneClickCreateTask(d.id, "followup", e)}
                              className="inline-flex h-8 items-center gap-1 rounded-xl border border-border bg-surface px-3 text-[11px] font-bold text-ink hover:bg-surface2"
                            >
                              <ListTodo className="h-3 w-3 text-brand" />
                              Buat Task
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Deal Detail / Edit Drawer (Sheet Portal) */}
      <SalesDealDrawer
        open={Boolean(selectedDeal) || createDrawerOpen}
        deal={createDrawerOpen ? null : selectedDeal}
        directory={directory}
        me={me}
        canDelete={Boolean(overview?.can_manage_settings)}
        onClose={() => {
          setSelectedDealId(null);
          setCreateDrawerOpen(false);
        }}
        onSaved={(savedDeal) => {
          if (savedDeal?.id) {
            updateOverviewState((prev) => {
              if (!prev || !Array.isArray(prev.deals)) return prev;
              const exists = prev.deals.some((d) => d.id === savedDeal.id);
              const nextDeals = exists
                ? prev.deals.map((d) => (d.id === savedDeal.id ? { ...d, ...savedDeal } : d))
                : [savedDeal, ...prev.deals];
              return { ...prev, deals: nextDeals };
            });
          }
          loadOverview({ silent: true, bypassCache: true });
          reloadTasks?.();
        }}
        onDeleted={(deletedId) => {
          if (deletedId) {
            updateOverviewState((prev) => {
              if (!prev || !Array.isArray(prev.deals)) return prev;
              return {
                ...prev,
                deals: prev.deals.filter((d) => d.id !== deletedId),
              };
            });
          }
          loadOverview({ silent: true, bypassCache: true });
          reloadTasks?.();
        }}
        onTaskCreated={(resData) => {
          if (resData?.deal?.id) {
            updateOverviewState((prev) => {
              if (!prev || !Array.isArray(prev.deals)) return prev;
              return {
                ...prev,
                deals: prev.deals.map((d) =>
                  d.id === resData.deal.id ? { ...d, ...resData.deal } : d
                ),
              };
            });
          }
          loadOverview({ silent: true, bypassCache: true });
          reloadTasks?.();
        }}
      />

      {/* Global Reminder, Follow-Up & Executive Report Schedule Modal */}
      <SalesReminderSettingsModal
        open={settingsOpen}
        initialTab={settingsInitialTab}
        settings={overview?.settings}
        directory={directory}
        reportPreview={overview?.executive_report_preview}
        metrics={metrics}
        deals={deals}
        onClose={() => setSettingsOpen(false)}
        onSaved={(nextSettings) => {
          if (nextSettings) {
            updateOverviewState((prev) => (prev ? { ...prev, settings: nextSettings } : prev));
          }
          loadOverview({ silent: true, bypassCache: true });
        }}
        onRunRemindersNow={handleRunRemindersNow}
      />
    </div>
  );
}
