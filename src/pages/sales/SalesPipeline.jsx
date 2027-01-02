import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  TrendingUp,
  Plus,
  Bell,
  Settings2,
  Download,
  Upload,
  ChevronDown,
  FileSpreadsheet,
  AlertTriangle,
  Scale,
  CalendarClock,
  CheckCircle2,
  MessageCircle,
  Mail,
  LayoutGrid,
  Table2,
  Send,
  FileText,
  Flame,
  Trash2,
  X,
  ClipboardCheck,
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { useApp } from "../../context/AppContext";
import { api, invalidateApiGetCache } from "../../lib/api";
import { ExpandWidthButton, PageHeader, SearchBar } from "../../components/common";
import { SortableTh, compareSortValues } from "../../components/SortableTh";
import { AppSelect } from "../../components/ui/select";
import { DatePicker } from "../../components/ui/date-picker";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
} from "../../components/ui/dropdown-menu";
import { SmartTextarea } from "../../components/SmartLinkPrompt";
import { useSmoothExpandWidth } from "../../lib/useSmoothExpandWidth";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "../../components/ui/dialog";
import { SlidingTabsTrack } from "../../components/ui/SlidingTabsTrack";
import { RupiahReceiptIcon } from "../marketplace/catalogAssets";
import SalesDealDrawer from "./SalesDealDrawer";
import SalesReminderSettingsModal from "./SalesReminderSettingsModal";
import SalesTrashModal from "./SalesTrashModal";
import SalesDailyTaskModal from "./SalesDailyTaskModal";
import SalesPipelineManagerModal from "./SalesPipelineManagerModal";
import BookingHub from "../booking/BookingHub";
import { readCachedBookingOverview, writeCachedBookingOverview } from "../../lib/bookingCache";
import {
  SalesTablePagination,
  SalesPipelineTableRow,
  SalesKanbanCard,
  SalesLegalTrackerRow,
  SalesInvoiceTrackerRow,
  SalesClientCycleRow,
} from "./SalesPipelineRows";
import { useDraftPersistence } from "../../hooks/useDraft";
import { readDraft } from "../../lib/draftStorage";
import {
  SALES_STAGES,
  STAGE_MAP,
  isLateStageDeal,
  getLocalizedSalesStages,
  getLocalizedStageLabel,
  getLocalizedBottleneckOptions,
  getLocalizedLegalStatusOptions,
  getLocalizedLegalPositionOptions,
  getLocalizedInvoiceStatusOptions,
  getLocalizedFollowupPresets,
  getLocalizedQuickFollowupOutcomes,
  addDaysIsoDate,
  formatCompactIdr,
  buildSalesWhatsAppUrl,
  buildSalesMailtoUrl,
  buildSalesFollowUpIndex,
  resolveDealFollowUpTarget,
  buildSalesLegalFollowUpMessage,
  exportSalesDealsToExcel,
  parseSalesImportFile,
  readCachedSalesOverview,
  writeCachedSalesOverview,
  clearCachedSalesOverview,
  getInitialSalesOverview,
} from "../../lib/salesUtils";

const DEFAULT_PIPELINE_COL_WIDTHS = {
  perusahaan: 185,
  produk: 160,
  proses: 145,
  followup: 255,
  legal: 145,
  pic: 80,
  aksi: 84,
};

const KANBAN_INITIAL_COL_LIMIT = 20;
const SALES_PAGE_SIZE_STORAGE_KEY = "asli_sales_page_size";

function readSavedSalesPageSize() {
  try {
    const raw = Number(localStorage.getItem(SALES_PAGE_SIZE_STORAGE_KEY));
    if ([0, 25, 50, 100].includes(raw)) return raw;
  } catch {
    // ignore storage errors
  }
  return 25;
}

export default function SalesPipeline() {
  const {
    me,
    ws,
    users,
    tasks = [],
    canAccessSales,
    salesPipelines = [],
    accessibleSalesPipelines = [],
    salesPersona,
    subscribe,
    reloadTasks,
    reloadWs,
    currentRoomSlug,
    t,
  } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const localizedStages = useMemo(() => getLocalizedSalesStages(t), [t]);
  const localizedStageMap = useMemo(
    () => Object.fromEntries(localizedStages.map((s) => [s.key, s])),
    [localizedStages]
  );
  const compactLegalStatus = useMemo(
    () => ({
      not_started: t("sales_compact_legal_not_started", "Belum"),
      drafting: t("sales_compact_legal_drafting", "Draf"),
      sent_to_client: t("sales_compact_legal_sent", "Terkirim"),
      waiting_client: t("sales_compact_legal_waiting", "Menunggu"),
      review: t("sales_compact_legal_review", "Review"),
      negotiation: t("sales_compact_legal_negotiation", "Revisi"),
      signing: t("sales_compact_legal_signing", "Signing"),
      signed: t("sales_compact_legal_signed", "TTD"),
    }),
    [t]
  );
  const compactInvoiceStatus = useMemo(
    () => ({
      not_sent: t("sales_compact_inv_not_sent", "Belum"),
      sent: t("sales_compact_inv_sent", "Terkirim"),
      received_by_client: t("sales_compact_inv_received", "Diterima"),
      received: t("sales_compact_inv_received", "Diterima"),
      processing: t("sales_compact_inv_processing", "Diproses"),
      paid: t("sales_compact_inv_paid", "Lunas"),
      overdue: t("sales_compact_inv_overdue", "Telat"),
    }),
    [t]
  );
  const taskStatusChipMeta = useMemo(
    () => ({
      todo: {
        label: t("tasks_status_todo", "To Do"),
        className: "border-brand/25 bg-brand/10 text-brand hover:bg-brand/15",
      },
      in_progress: {
        label: t("tasks_status_in_progress", "In Progress"),
        className: "border-sky-300 bg-sky-50 text-sky-700 hover:bg-sky-100 dark:border-sky-800/70 dark:bg-sky-950/55 dark:text-sky-300 dark:hover:bg-sky-900/60",
      },
      in_review: {
        label: t("tasks_status_in_review", "In Review"),
        className: "border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-800/70 dark:bg-amber-950/55 dark:text-amber-300 dark:hover:bg-amber-900/60",
      },
      signing: {
        label: t("tasks_status_signing", "Signing"),
        className: "border-violet-300 bg-violet-50 text-violet-700 hover:bg-violet-100 dark:border-violet-800/70 dark:bg-violet-950/55 dark:text-violet-300 dark:hover:bg-violet-900/60",
      },
      done: {
        label: t("common_done", "Selesai"),
        className: "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300 dark:hover:bg-emerald-900/60",
      },
    }),
    [t]
  );
  const legalStatusLabelMap = useMemo(
    () => Object.fromEntries(getLocalizedLegalStatusOptions(t).map((o) => [o.key, o.label])),
    [t]
  );
  const legalPositionLabelMap = useMemo(
    () => Object.fromEntries(getLocalizedLegalPositionOptions(t).map((o) => [o.key, o.label])),
    [t]
  );
  const invoiceStatusLabelMap = useMemo(
    () => Object.fromEntries(getLocalizedInvoiceStatusOptions(t).map((o) => [o.key, o.label])),
    [t]
  );
  const quickOutcomes = useMemo(() => getLocalizedQuickFollowupOutcomes(t), [t]);
  const followupPresets = useMemo(() => getLocalizedFollowupPresets(t), [t]);

  const currentUserId = me?.user_id || null;
  const pipelineList = useMemo(() => {
    if (Array.isArray(accessibleSalesPipelines) && accessibleSalesPipelines.length > 0) {
      return accessibleSalesPipelines;
    }
    return [{ id: "default", name: t("sales_page_title", "Sales Pipeline"), is_default: true }];
  }, [accessibleSalesPipelines, t]);

  const activePipelineId = useMemo(() => {
    const requested = String(searchParams.get("pipeline") || "").trim();
    if (requested && pipelineList.some((p) => p.id === requested)) {
      return requested;
    }
    return pipelineList[0]?.id || "default";
  }, [searchParams, pipelineList]);

  const [overview, setOverview] = useState(() =>
    getInitialSalesOverview(currentUserId, activePipelineId)
  );
  const [loading, setLoading] = useState(
    () => !readCachedSalesOverview(currentUserId, activePipelineId)
  );
  const [isSwitchingPipeline, setIsSwitchingPipeline] = useState(false);
  const [runningReminders, setRunningReminders] = useState(false);
  const [creatingTaskForDealId, setCreatingTaskForDealId] = useState(null);
  const [openingLegalDmDealId, setOpeningLegalDmDealId] = useState(null);
  const [updatingStageDealId, setUpdatingStageDealId] = useState(null);
  const { containerRef, wideLayout, toggleWideLayout } = useSmoothExpandWidth("circle_sales_wide_layout");

  // Primary tab: "pipeline" | "legal_invoice" | "siklus_klien"
  const [activeTab, setActiveTab] = useState("pipeline");
  // Quick view preset: "all" | "today_followup" | "stalled" | "waiting_legal" | "overdue_invoice" | "nurture_recheck"
  const [quickView, setQuickView] = useState("all");
  // Layout mode: "table" | "kanban"
  const [viewMode, setViewMode] = useState("table");

  // Kanban drag state (matching Board.jsx)
  const [draggingDealId, setDraggingDealId] = useState(null);
  const [overStageKey, setOverStageKey] = useState(null);
  const [justDroppedDealId, setJustDroppedDealId] = useState(null);
  const [openStagePickerDealId, setOpenStagePickerDealId] = useState(null);
  const [expandedKanbanStages, setExpandedKanbanStages] = useState({});

  // Filters + debounced search + pagination
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [stageFilter, setStageFilter] = useState("ALL");
  const [ownerFilter, setOwnerFilter] = useState("ALL");
  const [bottleneckFilter, setBottleneckFilter] = useState("ALL");
  const [pageSize, setPageSize] = useState(() => readSavedSalesPageSize());
  const [pipelinePage, setPipelinePage] = useState(1);
  const [legalPage, setLegalPage] = useState(1);
  const [invoicePage, setInvoicePage] = useState(1);
  const [cyclePage, setCyclePage] = useState(1);
  const [allViewCap, setAllViewCap] = useState(100);
  const [dealSort, setDealSort] = useState(null);
  const [legalSort, setLegalSort] = useState(null);
  const [invoiceSort, setInvoiceSort] = useState(null);
  const [cycleSort, setCycleSort] = useState(null);

  useEffect(() => {
    const clean = search.trim();
    if (!clean) {
      setDebouncedSearch("");
      return undefined;
    }
    const timer = setTimeout(() => setDebouncedSearch(search), 140);
    return () => clearTimeout(timer);
  }, [search]);

  const handlePageSizeChange = useCallback((nextSize) => {
    const valid = [0, 25, 50, 100].includes(nextSize) ? nextSize : 25;
    setPageSize(valid);
    setPipelinePage(1);
    setLegalPage(1);
    setInvoicePage(1);
    setCyclePage(1);
    setAllViewCap(100);
    try {
      localStorage.setItem(SALES_PAGE_SIZE_STORAGE_KEY, String(valid));
    } catch {
      // ignore storage errors
    }
  }, []);

  // Modals / Drawers
  const [selectedDealId, setSelectedDealId] = useState(null);
  const [selectedDealInitialTab, setSelectedDealInitialTab] = useState("utama");
  const [createDrawerOpen, setCreateDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState("jadwal");
  const [dailyTaskModalOpen, setDailyTaskModalOpen] = useState(false);
  const [trashModalOpen, setTrashModalOpen] = useState(false);
  const [trashRefreshNonce, setTrashRefreshNonce] = useState(0);
  const [pipelineManagerOpen, setPipelineManagerOpen] = useState(false);
  const importInputRef = useRef(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importMode, setImportMode] = useState("upsert");
  const [importParsing, setImportParsing] = useState(false);
  const [importSubmitting, setImportSubmitting] = useState(false);
  const [importDragActive, setImportDragActive] = useState(false);
  const [importPreview, setImportPreview] = useState(null);
  const [importError, setImportError] = useState("");

  // 1-Click Quick Follow-Up Modal state
  const [quickFollowupDeal, setQuickFollowupDeal] = useState(null);
  const [quickFollowupForm, setQuickFollowupForm] = useState({
    outcome_note: "",
    next_action: "",
    next_action_date: addDaysIsoDate(3),
    next_stage: "",
    bottleneck_type: "none",
  });
  const [savingQuickFollowup, setSavingQuickFollowup] = useState(false);

  const { clearDraft: clearQuickFollowupDraft } = useDraftPersistence({
    scopeKey: quickFollowupDeal?.id ? `sales:quick-followup:${quickFollowupDeal.id}` : null,
    userId: me?.user_id,
    value: quickFollowupForm,
    enabled: Boolean(quickFollowupDeal?.id && me?.user_id),
    isDirty: (v) => Boolean(String(v?.outcome_note || "").trim() || String(v?.next_action || "").trim()),
    onRestore: (saved) => {
      if (saved?.value && typeof saved.value === "object") {
        setQuickFollowupForm((prev) => ({ ...prev, ...saved.value }));
      }
    },
  });

  // Adjustable column widths for Sales Pipeline table (RAF CSS vars during drag, commit on mouseup)
  const [colWidths, setColWidths] = useState(DEFAULT_PIPELINE_COL_WIDTHS);
  const [colWidthsCustomized, setColWidthsCustomized] = useState(false);
  const pipelineTableRef = useRef(null);
  const colWidthsRef = useRef(colWidths);
  colWidthsRef.current = colWidths;

  const startColResize = useCallback(
    (colKey, minWidth = 72) =>
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        const startX = e.clientX;
        const thEl = e.currentTarget.parentElement;
        const startWidth = thEl
          ? thEl.getBoundingClientRect().width
          : colWidthsRef.current[colKey] || 140;
        const draftWidths = { ...colWidthsRef.current };
        let rafId = null;

        const applyCssVars = () => {
          rafId = null;
          const tbl = pipelineTableRef.current;
          if (!tbl) return;
          tbl.style.setProperty(`--col-${colKey}`, `${draftWidths[colKey]}px`);
          const totalMin = Object.values(draftWidths).reduce((acc, w) => acc + w, 0);
          tbl.style.minWidth = `${totalMin}px`;
        };

        const onMouseMove = (moveEvt) => {
          const nextWidth = Math.max(minWidth, Math.round(startWidth + (moveEvt.clientX - startX)));
          if (draftWidths[colKey] === nextWidth) return;
          draftWidths[colKey] = nextWidth;
          if (!rafId) {
            rafId = requestAnimationFrame(applyCssVars);
          }
        };

        const onMouseUp = () => {
          if (rafId) cancelAnimationFrame(rafId);
          window.removeEventListener("mousemove", onMouseMove);
          window.removeEventListener("mouseup", onMouseUp);
          document.body.style.cursor = "";
          document.body.style.userSelect = "";
          setColWidthsCustomized(true);
          setColWidths(draftWidths);
        };

        const tbl = pipelineTableRef.current;
        if (tbl) {
          Object.entries(draftWidths).forEach(([k, w]) => {
            tbl.style.setProperty(`--col-${k}`, `${w}px`);
          });
        }
        document.body.style.cursor = "col-resize";
        document.body.style.userSelect = "none";
        window.addEventListener("mousemove", onMouseMove);
        window.addEventListener("mouseup", onMouseUp);
      },
    []
  );

  const resetColWidths = useCallback(() => {
    setColWidths(DEFAULT_PIPELINE_COL_WIDTHS);
    setColWidthsCustomized(false);
    const tbl = pipelineTableRef.current;
    if (tbl) {
      Object.keys(DEFAULT_PIPELINE_COL_WIDTHS).forEach((k) => {
        tbl.style.removeProperty(`--col-${k}`);
      });
      tbl.style.minWidth = "";
    }
  }, []);

  const hasSetDefaultQuickViewRef = useRef(false);

  const prevPipelineIdRef = useRef(activePipelineId);
  const latestPipelineIdRef = useRef(activePipelineId);
  latestPipelineIdRef.current = activePipelineId;
  const overviewRequestSeqRef = useRef(0);
  const lastDirectReloadAtRef = useRef(0);
  const wsRefreshTimerRef = useRef(null);
  const prefetchedSiblingPipesRef = useRef(new Set());

  const updateOverviewState = useCallback((updater) => {
    setOverview((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      if (next && next !== prev) {
        writeCachedSalesOverview(next, currentUserId, next.active_pipeline_id || activePipelineId);
      }
      return next;
    });
  }, [currentUserId, activePipelineId]);

  const handleTrashCountChange = useCallback(
    (nextCount) => {
      const normalized = Number(nextCount || 0);
      updateOverviewState((prev) => {
        if (!prev) return prev;
        if (Number(prev.trash_count ?? 0) === normalized) return prev;
        return { ...prev, trash_count: normalized };
      });
    },
    [updateOverviewState]
  );

  const loadOverview = useCallback(
    async ({ silent = false, bypassCache = true, pipelineIdOverride = null, switching = false } = {}) => {
      const targetPipelineId = pipelineIdOverride || activePipelineId || "default";
      const seq = ++overviewRequestSeqRef.current;
      const cached = readCachedSalesOverview(currentUserId, targetPipelineId);
      if (switching && !cached) {
        setIsSwitchingPipeline(true);
      } else if (!silent && !cached) {
        setLoading(true);
      }

      if (bypassCache) {
        lastDirectReloadAtRef.current = Date.now();
        invalidateApiGetCache("/sales");
      }

      try {
        const { data } = await api.get("/sales/overview", {
          params: { pipeline_id: targetPipelineId },
        });
        if (seq !== overviewRequestSeqRef.current || latestPipelineIdRef.current !== targetPipelineId) {
          return;
        }
        if (data) {
          const resolvedId = data.active_pipeline_id || targetPipelineId;
          writeCachedSalesOverview(data, currentUserId, resolvedId);
          setOverview(data);
        }
      } catch (err) {
        if (seq !== overviewRequestSeqRef.current || latestPipelineIdRef.current !== targetPipelineId) {
          return;
        }
        setOverview((prev) => prev || { deals: [], metrics: {} });
        if (!silent) {
          toast.error(
            err?.response?.data?.detail ||
              err?.message ||
              t("sales_err_load_overview", "Gagal memuat data Sales Pipeline")
          );
        }
      } finally {
        if (seq === overviewRequestSeqRef.current) {
          setLoading(false);
          setIsSwitchingPipeline(false);
        }
      }
    },
    [currentUserId, activePipelineId, t]
  );

  const activePipelineMode = useMemo(() => {
    const matched = pipelineList.find((p) => p.id === activePipelineId);
    return matched?.pipeline_mode === "b2c" ? "b2c" : "b2b";
  }, [pipelineList, activePipelineId]);

  const prefetchPipelineSibling = useCallback(
    (targetPipeline) => {
      if (!canAccessSales || !targetPipeline?.id || targetPipeline.id === activePipelineId) return;
      if (targetPipeline.pipeline_mode === "b2c") {
        if (prefetchedSiblingPipesRef.current.has("__b2c_booking__") || readCachedBookingOverview(currentUserId)) {
          return;
        }
        prefetchedSiblingPipesRef.current.add("__b2c_booking__");
        api
          .get("/bookings/overview")
          .then(({ data }) => {
            if (data) writeCachedBookingOverview(data, currentUserId);
          })
          .catch(() => {
            prefetchedSiblingPipesRef.current.delete("__b2c_booking__");
          });
        return;
      }
      if (
        prefetchedSiblingPipesRef.current.has(targetPipeline.id) ||
        readCachedSalesOverview(currentUserId, targetPipeline.id)
      ) {
        return;
      }
      prefetchedSiblingPipesRef.current.add(targetPipeline.id);
      api
        .get("/sales/overview", { params: { pipeline_id: targetPipeline.id } })
        .then(({ data }) => {
          if (data) {
            writeCachedSalesOverview(data, currentUserId, data.active_pipeline_id || targetPipeline.id);
          }
        })
        .catch(() => {
          prefetchedSiblingPipesRef.current.delete(targetPipeline.id);
        });
    },
    [canAccessSales, activePipelineId, currentUserId]
  );

  // Gently prefetch sibling pipelines shortly after mount so switching between ASLI RI, TIXFLY, and Booking F&B is instant
  useEffect(() => {
    if (!canAccessSales || !Array.isArray(pipelineList) || pipelineList.length < 2) return undefined;
    const timer = setTimeout(() => {
      pipelineList.forEach((pipe) => {
        if (pipe?.id && pipe.id !== activePipelineId) {
          prefetchPipelineSibling(pipe);
        }
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [canAccessSales, pipelineList, activePipelineId, prefetchPipelineSibling]);

  useEffect(() => {
    if (!canAccessSales) return;
    const isPipelineSwitch = prevPipelineIdRef.current !== activePipelineId;
    if (isPipelineSwitch) {
      prevPipelineIdRef.current = activePipelineId;
      setOwnerFilter("ALL");
      setBottleneckFilter("ALL");
      if (!searchParams.get("deal")) {
        setSelectedDealId(null);
      }
    }
    if (activePipelineMode === "b2c") {
      setLoading(false);
      setIsSwitchingPipeline(false);
      return;
    }
    const cached = readCachedSalesOverview(currentUserId, activePipelineId);
    if (cached) {
      setOverview((prev) => (prev === cached ? prev : cached));
      setLoading(false);
      setIsSwitchingPipeline(false);
    } else if (!isPipelineSwitch) {
      setOverview(null);
    }
    loadOverview({
      silent: Boolean(cached),
      bypassCache: !cached || !isPipelineSwitch,
      switching: isPipelineSwitch && !cached,
    });
  }, [canAccessSales, currentUserId, activePipelineId, activePipelineMode, loadOverview]);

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
      [
        "all",
        "late_stage",
        "today_followup",
        "stalled",
        "waiting_legal",
        "overdue_invoice",
        "nurture_recheck",
      ].includes(quickParam)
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
    if (!subscribe || !canAccessSales) return undefined;
    const unsub = subscribe((msg) => {
      if (
        msg?.type === "bootstrap:dashboard" &&
        msg.sales_overview &&
        Array.isArray(msg.sales_overview.deals)
      ) {
        const bootPipeId = msg.sales_overview.active_pipeline_id || "default";
        writeCachedSalesOverview(msg.sales_overview, currentUserId, bootPipeId);
        if (bootPipeId === activePipelineId) {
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
        if (msg?.type === "sales:changed") {
          setTrashRefreshNonce((n) => n + 1);
        }
        clearCachedSalesOverview(currentUserId, activePipelineId);
        // Skip redundant echo fetch immediately after our own mutation already reloaded
        if (Date.now() - lastDirectReloadAtRef.current < 450) {
          return;
        }
        if (wsRefreshTimerRef.current) clearTimeout(wsRefreshTimerRef.current);
        wsRefreshTimerRef.current = setTimeout(() => {
          wsRefreshTimerRef.current = null;
          loadOverview({ silent: true, bypassCache: true });
        }, 220);
      }
    });
    return () => {
      if (wsRefreshTimerRef.current) {
        clearTimeout(wsRefreshTimerRef.current);
        wsRefreshTimerRef.current = null;
      }
      unsub?.();
    };
  }, [subscribe, canAccessSales, loadOverview, currentUserId, activePipelineId]);

  const trashCount = Number(overview?.trash_count ?? 0);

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

  const followUpIndex = useMemo(
    () => buildSalesFollowUpIndex({ liveTasks: tasks, directory }),
    [tasks, directory]
  );

  const dealsByIdMap = useMemo(() => {
    const map = new Map();
    for (let i = 0; i < deals.length; i += 1) {
      const d = deals[i];
      if (d?.id) map.set(d.id, d);
    }
    return map;
  }, [deals]);
  const dealsByIdRef = useRef(dealsByIdMap);
  dealsByIdRef.current = dealsByIdMap;

  const dealSearchBlobMap = useMemo(() => {
    const map = new Map();
    for (let i = 0; i < deals.length; i += 1) {
      const d = deals[i];
      if (!d?.id) continue;
      map.set(
        d.id,
        `${d.company_name || ""}\n${d.client_pic_name || ""}\n${d.product_interest || ""}\n${d.sales_owner_name || ""}\n${d.next_action || ""}\n${d.invoice_number || ""}`.toLowerCase()
      );
    }
    return map;
  }, [deals]);

  const kpiSummary = useMemo(() => {
    let activeCount = 0;
    let wonCount = 0;
    let lostCount = 0;
    let totalPipelineValue = 0;
    let totalWonValue = 0;
    let stalledCount = 0;
    let stalledValue = 0;
    let totalDaysInStage = 0;
    let withNextAction = 0;
    let urgentFollowups = 0;
    let lateStageCount = 0;
    let lateStageValue = 0;
    let lateProposalCount = 0;
    let latePksCount = 0;
    let latePoCount = 0;
    let quickTodayFollowup = 0;
    let quickStalled = 0;
    let quickWaitingLegal = 0;
    let quickOverdueInvoice = 0;
    let quickNurtureRecheck = 0;

    for (let i = 0; i < deals.length; i += 1) {
      const d = deals[i];
      const val = Number(d.deal_value || 0);
      if (d.is_next_action_today || d.is_next_action_overdue || d.is_missing_next_action) {
        quickTodayFollowup += 1;
      }
      if (d.is_stalled) quickStalled += 1;
      if (d.is_waiting_legal) quickWaitingLegal += 1;
      if (d.is_invoice_overdue) quickOverdueInvoice += 1;
      if (d.in_nurture || d.stage === "closed_lost") quickNurtureRecheck += 1;

      if (d.stage === "closed_won") {
        wonCount += 1;
        totalWonValue += val;
      } else if (d.stage === "closed_lost") {
        lostCount += 1;
      } else {
        activeCount += 1;
        totalPipelineValue += val;
        totalDaysInStage += Number(d.days_in_stage || 0);
        if (d.has_next_action) withNextAction += 1;
        if (d.is_stalled || d.is_aging_breached) {
          stalledCount += 1;
          stalledValue += val;
        }
        if (d.is_next_action_overdue || d.is_next_action_today || d.is_missing_next_action) {
          urgentFollowups += 1;
        }
        if (isLateStageDeal(d)) {
          lateStageCount += 1;
          lateStageValue += val;
          if (d.stage === "proposal_negotiation") lateProposalCount += 1;
          else if (d.stage === "pks") latePksCount += 1;
          else if (d.stage === "po_invoice") latePoCount += 1;
        }
      }
    }

    const closedTotal = wonCount + lostCount;
    const winRatePct = closedTotal > 0 ? Math.round((wonCount / closedTotal) * 100) : 0;
    const avgDaysInStage = activeCount > 0 ? Math.round(totalDaysInStage / activeCount) : 0;
    const coveragePct = activeCount > 0 ? Math.round((withNextAction / activeCount) * 100) : 100;

    return {
      activeCount,
      wonCount,
      lostCount,
      winRatePct,
      lateStageCount,
      lateStageValue,
      lateProposalCount,
      latePksCount,
      latePoCount,
      totalPipelineValue,
      totalWonValue,
      stalledCount,
      stalledValue,
      avgDaysInStage,
      coveragePct,
      urgentFollowups,
      quickViewCounts: {
        all: deals.length,
        late_stage: lateStageCount,
        today_followup: quickTodayFollowup,
        stalled: quickStalled,
        waiting_legal: quickWaitingLegal,
        overdue_invoice: quickOverdueInvoice,
        nurture_recheck: quickNurtureRecheck,
      },
    };
  }, [deals]);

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
    const q = debouncedSearch.trim().toLowerCase();
    return deals.filter((d) => {
      if (quickView === "late_stage") {
        if (!isLateStageDeal(d)) return false;
      } else if (quickView === "today_followup") {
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
      const blob = dealSearchBlobMap.get(d.id);
      if (blob !== undefined) return blob.includes(q);
      return String(d.company_name || "").toLowerCase().includes(q);
    });
  }, [deals, dealSearchBlobMap, quickView, stageFilter, ownerFilter, bottleneckFilter, debouncedSearch]);

  const legalAndInvoiceDeals = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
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
      const blob = dealSearchBlobMap.get(d.id);
      if (blob !== undefined) return blob.includes(q);
      return String(d.company_name || "").toLowerCase().includes(q);
    });
  }, [deals, dealSearchBlobMap, debouncedSearch]);

  const activeClientCycleDeals = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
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
      const blob = dealSearchBlobMap.get(d.id);
      if (blob !== undefined) return blob.includes(q);
      return String(d.company_name || "").toLowerCase().includes(q);
    });
  }, [deals, dealSearchBlobMap, debouncedSearch]);

  const sortedFilteredDeals = useMemo(() => {
    if (!dealSort) return filteredDeals;
    const { key, dir } = dealSort;
    return [...filteredDeals].sort((a, b) => {
      if (key === "produk") return compareSortValues(Number(a.deal_value || 0), Number(b.deal_value || 0), dir, "number");
      if (key === "proses") return compareSortValues(Number(a.days_in_stage || 0), Number(b.days_in_stage || 0), dir, "number");
      if (key === "followup") return compareSortValues(a.next_action_date || "", b.next_action_date || "", dir, "date");
      if (key === "legal") return compareSortValues(a.invoice_status || a.pks_status || a.nda_status || "", b.invoice_status || b.pks_status || b.nda_status || "", dir);
      if (key === "pic") return compareSortValues(a.sales_owner_name || "", b.sales_owner_name || "", dir);
      return compareSortValues(a.company_name || "", b.company_name || "", dir);
    });
  }, [filteredDeals, dealSort]);

  const sortedLegalDeals = useMemo(() => {
    if (!legalSort) return legalAndInvoiceDeals;
    const { key, dir } = legalSort;
    return [...legalAndInvoiceDeals].sort((a, b) => {
      if (key === "nda") return compareSortValues(a.nda_status || "", b.nda_status || "", dir);
      if (key === "pks") return compareSortValues(a.pks_status || "", b.pks_status || "", dir);
      if (key === "duration") return compareSortValues(Number(a.days_in_stage || 0), Number(b.days_in_stage || 0), dir, "number");
      return compareSortValues(a.company_name || "", b.company_name || "", dir);
    });
  }, [legalAndInvoiceDeals, legalSort]);

  const sortedInvoiceDeals = useMemo(() => {
    if (!invoiceSort) return legalAndInvoiceDeals;
    const { key, dir } = invoiceSort;
    return [...legalAndInvoiceDeals].sort((a, b) => {
      if (key === "amount") return compareSortValues(Number(a.invoice_amount ?? a.deal_value ?? 0), Number(b.invoice_amount ?? b.deal_value ?? 0), dir, "number");
      if (key === "status") return compareSortValues(a.invoice_status || "", b.invoice_status || "", dir);
      if (key === "due") return compareSortValues(a.invoice_due_date || "", b.invoice_due_date || "", dir, "date");
      if (key === "notes") return compareSortValues(a.finance_notes || a.invoice_notes || "", b.finance_notes || b.invoice_notes || "", dir);
      return compareSortValues(a.company_name || "", b.company_name || "", dir);
    });
  }, [legalAndInvoiceDeals, invoiceSort]);

  const sortedCycleDeals = useMemo(() => {
    if (!cycleSort) return activeClientCycleDeals;
    const { key, dir } = cycleSort;
    return [...activeClientCycleDeals].sort((a, b) => {
      if (key === "d30") return compareSortValues(a.checkin_30d_date || "", b.checkin_30d_date || "", dir, "date");
      if (key === "d60") return compareSortValues(a.upsell_60d_date || "", b.upsell_60d_date || "", dir, "date");
      if (key === "end") return compareSortValues(a.contract_end_date || "", b.contract_end_date || "", dir, "date");
      if (key === "notes") return compareSortValues(a.upsell_potential_note || a.lost_reason || "", b.upsell_potential_note || b.lost_reason || "", dir);
      return compareSortValues(a.company_name || "", b.company_name || "", dir);
    });
  }, [activeClientCycleDeals, cycleSort]);

  // Reset pagination to page 1 when filters/search/pipeline change
  useEffect(() => {
    setPipelinePage(1);
    setLegalPage(1);
    setInvoicePage(1);
    setCyclePage(1);
    setAllViewCap(100);
  }, [debouncedSearch, activePipelineId]);

  useEffect(() => {
    setPipelinePage(1);
    setAllViewCap(100);
  }, [quickView, stageFilter, ownerFilter, bottleneckFilter, dealSort]);

  useEffect(() => {
    setLegalPage(1);
  }, [legalSort]);

  useEffect(() => {
    setInvoicePage(1);
  }, [invoiceSort]);

  useEffect(() => {
    setCyclePage(1);
  }, [cycleSort]);

  const paginatedDeals = useMemo(() => {
    if (pageSize <= 0) return sortedFilteredDeals.slice(0, allViewCap);
    const totalPages = Math.max(1, Math.ceil(sortedFilteredDeals.length / pageSize));
    const safePage = Math.min(Math.max(1, pipelinePage), totalPages);
    const start = (safePage - 1) * pageSize;
    return sortedFilteredDeals.slice(start, start + pageSize);
  }, [sortedFilteredDeals, pipelinePage, pageSize, allViewCap]);

  const paginatedLegalDeals = useMemo(() => {
    if (pageSize <= 0) return sortedLegalDeals.slice(0, allViewCap);
    const totalPages = Math.max(1, Math.ceil(sortedLegalDeals.length / pageSize));
    const safePage = Math.min(Math.max(1, legalPage), totalPages);
    const start = (safePage - 1) * pageSize;
    return sortedLegalDeals.slice(start, start + pageSize);
  }, [sortedLegalDeals, legalPage, pageSize, allViewCap]);

  const paginatedInvoiceDeals = useMemo(() => {
    if (pageSize <= 0) return sortedInvoiceDeals.slice(0, allViewCap);
    const totalPages = Math.max(1, Math.ceil(sortedInvoiceDeals.length / pageSize));
    const safePage = Math.min(Math.max(1, invoicePage), totalPages);
    const start = (safePage - 1) * pageSize;
    return sortedInvoiceDeals.slice(start, start + pageSize);
  }, [sortedInvoiceDeals, invoicePage, pageSize, allViewCap]);

  const paginatedCycleDeals = useMemo(() => {
    if (pageSize <= 0) return sortedCycleDeals.slice(0, allViewCap);
    const totalPages = Math.max(1, Math.ceil(sortedCycleDeals.length / pageSize));
    const safePage = Math.min(Math.max(1, cyclePage), totalPages);
    const start = (safePage - 1) * pageSize;
    return sortedCycleDeals.slice(start, start + pageSize);
  }, [sortedCycleDeals, cyclePage, pageSize, allViewCap]);

  const handleExpandAllViewCap = useCallback(() => {
    setAllViewCap((prev) => prev + 100);
  }, []);

  const kanbanBuckets = useMemo(() => {
    const map = new Map();
    for (let i = 0; i < localizedStages.length; i += 1) {
      map.set(localizedStages[i].key, { deals: [], totalValue: 0, dealIdSet: new Set() });
    }
    for (let i = 0; i < filteredDeals.length; i += 1) {
      const d = filteredDeals[i];
      let bucket = map.get(d.stage);
      if (!bucket) {
        bucket = { deals: [], totalValue: 0, dealIdSet: new Set() };
        map.set(d.stage, bucket);
      }
      bucket.deals.push(d);
      bucket.totalValue += Number(d.deal_value || 0);
      if (d.id) bucket.dealIdSet.add(d.id);
    }
    return map;
  }, [filteredDeals, localizedStages]);

  const selectedDeal = useMemo(
    () => (selectedDealId ? dealsByIdMap.get(selectedDealId) || null : null),
    [dealsByIdMap, selectedDealId]
  );

  const openSettingsModal = useCallback((tabKey = "jadwal") => {
    setSettingsInitialTab(tabKey);
    setSettingsOpen(true);
  }, []);

  const handleSelectDeal = useCallback((dealId) => {
    setSelectedDealInitialTab("utama");
    setSelectedDealId(dealId);
  }, []);

  const handleSelectDealTab = useCallback((dealId, tabKey) => {
    setSelectedDealInitialTab(tabKey || "utama");
    setSelectedDealId(dealId);
  }, []);

  const handleOpenStagePicker = useCallback((dealId) => {
    setOpenStagePickerDealId(dealId);
  }, []);

  const handleCloseStagePicker = useCallback(() => {
    setOpenStagePickerDealId(null);
  }, []);

  const handleDragStartDeal = useCallback((dealId, e) => {
    setDraggingDealId(dealId);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", dealId);
  }, []);

  const handleDragEndDeal = useCallback(() => {
    setDraggingDealId(null);
    setOverStageKey(null);
  }, []);

  const handleRunRemindersNow = async () => {
    setRunningReminders(true);
    try {
      const { data } = await api.post("/sales/reminders/run", {
        force: true,
        pipeline_id: activePipelineId,
      });
      const count = Number(data?.sent_count ?? data?.notifications_sent ?? 0);
      if (count > 0) {
        toast.success(
          `${t("sales_toast_reminders_sent_prefix", "Asli Assistant baru saja mengirimkan")} ${count} ${t("sales_toast_reminders_sent_suffix", "pengingat follow-up & update Card Tugas ke tim terkait")}`
        );
      } else {
        toast.success(
          t("sales_toast_reminders_up_to_date", "Semua jadwal follow-up hari ini sudah terpantau dan pengingat terbaru sudah dikirim")
        );
      }
      await loadOverview({ silent: true });
      reloadTasks?.();
    } catch (err) {
      toast.error(err?.response?.data?.detail || err?.message || t("sales_err_run_reminders", "Gagal menjalankan pengingat otomatis"));
    } finally {
      setRunningReminders(false);
    }
  };

  const handleOneClickCreateTask = useCallback(async (dealId, kind, e) => {
    e?.stopPropagation?.();
    if (kind === "legal_nda" || kind === "legal_pks" || kind === "finance_invoice") {
      const targetTab = kind === "finance_invoice" ? "invoice" : "legal";
      const dealObj = dealsByIdRef.current.get(dealId) || null;
      const alreadyAssigned =
        (kind === "legal_nda" && Boolean(dealObj?.nda_assigned || dealObj?.nda_task_id)) ||
        (kind === "legal_pks" && Boolean(dealObj?.pks_assigned || dealObj?.pks_task_id)) ||
        (kind === "finance_invoice" && Boolean(dealObj?.invoice_assigned || dealObj?.invoice_task_id));
      if (alreadyAssigned) {
        setSelectedDealInitialTab(targetTab);
        setSelectedDealId(dealId);
        return;
      }
    }
    setCreatingTaskForDealId(`${dealId}:${kind}`);
    try {
      const { data } = await api.post(`/sales/deals/${dealId}/create-task`, { kind });
      invalidateApiGetCache("/sales");
      clearCachedSalesOverview(me?.user_id, activePipelineId);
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
        followup: t("sales_task_kind_followup", "Card Tugas Follow-Up Sales"),
        legal_nda: t("sales_task_kind_legal_nda", "Card Tugas Review NDA"),
        legal_pks: t("sales_task_kind_legal_pks", "Card Tugas Review PKS"),
        finance_invoice: t("sales_task_kind_finance_inv", "Card Tugas Penagihan Invoice"),
        manager_escalation: t("sales_task_kind_escalation", "Card Tugas Eskalasi Deal ke Pimpinan"),
      };
      const defaultBoardName =
        kind === "legal_nda" || kind === "legal_pks"
          ? t("sales_board_legal", "Legal")
          : kind === "finance_invoice"
          ? t("sales_board_finance", "Finance")
          : t("sales_page_title", "Sales Pipeline");
      const boardName = data?.board_name || defaultBoardName;
      const keyStr = data?.task?.key ? ` (${data.task.key})` : "";
      toast.success(
        `${labelMap[kind] || t("sales_task_card_default", "Card Tugas")}${keyStr} ${t("sales_toast_task_sent_to", "dikirim ke Board")} ${boardName} ${t("sales_toast_task_notified", "& dinotifikasikan ke PIC")}`
      );
      loadOverview({ silent: true, bypassCache: true });
      reloadTasks?.();
    } catch (err) {
      toast.error(err?.response?.data?.detail || err?.message || t("sales_err_create_task", "Gagal membuat Card Tugas"));
    } finally {
      setCreatingTaskForDealId(null);
    }
  }, [me?.user_id, activePipelineId, updateOverviewState, loadOverview, reloadTasks, t]);

  const handleFollowUpLegalTeam = useCallback(async (dealObj, targetInfo, e) => {
    e?.stopPropagation?.();
    if (!dealObj) return;
    const target = targetInfo || resolveDealFollowUpTarget(dealObj, { followUpIndex });
    const pic = target.assignedPic;

    if (pic?.user_id) {
      if (pic.user_id === me?.user_id) {
        if (target.taskId) {
          toast.info(`${t("sales_info_you_are_legal_pic", "Anda ditugaskan sebagai PIC Legal untuk")} ${target.docLabel} ${t("sales_info_deal_this", "deal ini")}`);
          navigate(`/tasks?task=${target.taskId}`);
        } else {
          setSelectedDealInitialTab("legal");
          setSelectedDealId(dealObj.id);
          toast.info(`${t("sales_info_you_are_legal_pic", "Anda ditugaskan sebagai PIC Legal untuk")} ${target.docLabel} ${t("sales_info_deal_this", "deal ini")}`);
        }
        return;
      }

      setOpeningLegalDmDealId(dealObj.id);
      try {
        const draftMsg = buildSalesLegalFollowUpMessage(dealObj, {
          docLabel: target.docLabel,
          draftVersion: target.draftVersion,
          taskKey: target.taskKey,
          picName: pic.name,
          t,
        });
        const { data } = await api.post("/conversations/dm", { user_id: pic.user_id });
        if (data?.id) {
          toast.success(
            `${t("sales_toast_open_dm_legal", "Membuka pesan langsung ke")} ${pic.name} (${target.docLabel} ${t("sales_legal_pos_us", "Di Internal")})`
          );
          navigate(`/messages/${data.id}?draft=${encodeURIComponent(draftMsg)}`);
          return;
        }
      } catch (err) {
        toast.error(err?.response?.data?.detail || t("sales_err_open_legal_dm", "Gagal membuka chat dengan Tim Legal"));
      } finally {
        setOpeningLegalDmDealId(null);
      }
    }

    if (target.taskId) {
      toast.info(
        `${t("sales_info_no_legal_accepted", "Belum ada tim Legal yang menerima")} ${target.taskKey || target.docLabel} — ${t("sales_info_opening_task", "membuka card tugas")}`
      );
      navigate(`/tasks?task=${target.taskId}`);
      return;
    }

    setSelectedDealInitialTab("legal");
    setSelectedDealId(dealObj.id);
    toast.info(
      `${t("sales_info_no_legal_assigned", "Belum ada tim Legal yang ditugaskan untuk")} ${target.docLabel || t("sales_doc_generic", "dokumen")} — ${t("sales_info_create_task_legal_tab", "silakan buat task di tab Legal")}`
    );
  }, [followUpIndex, me?.user_id, navigate, t]);

  const handleQuickStageChange = useCallback(async (dealObj, nextStage) => {
    if (!dealObj?.id || dealObj.stage === nextStage) return;
    if (nextStage === "closed_lost" && !dealObj.lost_reason) {
      setSelectedDealId(dealObj.id);
      toast.info(t("sales_info_closed_lost_reason_req", "Untuk memindahkan ke Loss Client, mohon isi alasan batal di panel detail."));
      return;
    }
    const prevStage = dealObj.stage;
    const stLabel = getLocalizedStageLabel(nextStage, t);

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
      clearCachedSalesOverview(me?.user_id, activePipelineId);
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
      const deptTasks = Array.isArray(data?.department_tasks) ? data.department_tasks : [];
      const createdDept = deptTasks.filter((dt) => dt?.created);
      const deptMsg =
        createdDept.length > 0
          ? ` — ${t("sales_task_card_default", "Card Tugas")} ${createdDept
              .map((dt) => `${dt.key || "Task"} (${t("sales_board_prefix", "Board")} ${dt.board_name || t("sales_board_related", "Terkait")})`)
              .join(", ")} ${t("sales_toast_auto_created", "otomatis dibuat & dinotifikasikan")}`
          : "";
      toast.success(`${t("sales_toast_stage_prefix", "Proses")} ${dealObj.company_name} ${t("sales_toast_stage_moved", "dipindahkan ke")} ${stLabel}${deptMsg}`);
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
      toast.error(err?.response?.data?.detail || err?.message || t("sales_err_update_stage", "Gagal memperbarui proses deal"));
    } finally {
      setUpdatingStageDealId(null);
    }
  }, [me?.user_id, activePipelineId, updateOverviewState, loadOverview, reloadTasks, t]);

  const handleKanbanDrop = useCallback(async (e, targetStageKey) => {
    e.preventDefault();
    setOverStageKey(null);
    const dealId = e.dataTransfer.getData("text/plain") || draggingDealId;
    setDraggingDealId(null);
    if (!dealId) return;
    const dealObj = dealsByIdRef.current.get(dealId);
    if (dealObj && dealObj.stage !== targetStageKey) {
      setJustDroppedDealId(dealObj.id);
      setTimeout(() => {
        setJustDroppedDealId((cur) => (cur === dealObj.id ? null : cur));
      }, 420);
      await handleQuickStageChange(dealObj, targetStageKey);
    }
  }, [draggingDealId, handleQuickStageChange]);

  const openQuickFollowupModal = useCallback((dealObj, e) => {
    e?.stopPropagation?.();
    if (!dealObj) return;
    const baseForm = {
      outcome_note: dealObj.primary_task_done
        ? `${t("sales_task_card_default", "Card Tugas")} ${dealObj.primary_task_key || ""} ${t("sales_followup_task_done_suffix", "selesai dikerjakan.")}`
        : "",
      next_action: "",
      next_action_date: addDaysIsoDate(3),
      next_stage: dealObj.stage || "lead",
      bottleneck_type: dealObj.bottleneck_type || "none",
    };
    const saved = readDraft(`sales:quick-followup:${dealObj.id}`, { userId: me?.user_id });
    setQuickFollowupDeal(dealObj);
    setQuickFollowupForm(saved?.value && typeof saved.value === "object" ? { ...baseForm, ...saved.value } : baseForm);
  }, [me?.user_id, t]);

  const handleSaveQuickFollowup = async (e) => {
    e?.preventDefault?.();
    if (!quickFollowupDeal?.id) return;
    if (!String(quickFollowupForm.outcome_note || "").trim()) {
      toast.error(t("sales_err_followup_outcome_req", "Hasil follow-up wajib diisi singkat"));
      return;
    }
    if (!String(quickFollowupForm.next_action || "").trim()) {
      toast.error(t("sales_err_followup_next_req", "Rencana follow-up berikutnya wajib diisi"));
      return;
    }

    setSavingQuickFollowup(true);
    try {
      const { data } = await api.post(
        `/sales/deals/${quickFollowupDeal.id}/quick-followup`,
        {
          completed_action: quickFollowupDeal.next_action,
          outcome_note: quickFollowupForm.outcome_note,
          next_action: quickFollowupForm.next_action,
          next_action_date: quickFollowupForm.next_action_date,
          next_stage: quickFollowupForm.next_stage,
          bottleneck_type: quickFollowupForm.bottleneck_type,
        }
      );
      invalidateApiGetCache("/sales");
      const updatedDeal = data?.deal || data;
      if (updatedDeal?.id) {
        updateOverviewState((prev) => {
          if (!prev || !Array.isArray(prev.deals)) return prev;
          return {
            ...prev,
            deals: prev.deals.map((d) =>
              d.id === updatedDeal.id ? { ...d, ...updatedDeal } : d
            ),
          };
        });
      }
      const taskKey =
        data?.task?.key ||
        updatedDeal?.primary_task_key ||
        quickFollowupDeal.primary_task_key ||
        "Task";
      toast.success(
        `${t("sales_toast_followup_saved_prefix", "Follow-up tercatat & Card Tugas")} (${taskKey}) ${t("sales_toast_followup_saved_suffix", "otomatis diperbarui untuk jadwal berikutnya")}`
      );
      clearQuickFollowupDraft();
      setQuickFollowupDeal(null);
      loadOverview({ silent: true, bypassCache: true });
      reloadTasks?.();
    } catch (err) {
      toast.error(
        err?.response?.data?.detail || err?.message || t("sales_err_save_followup", "Gagal menyimpan hasil follow-up")
      );
    } finally {
      setSavingQuickFollowup(false);
    }
  };

  const resetImportModal = useCallback(() => {
    setImportPreview(null);
    setImportError("");
    setImportDragActive(false);
    setImportParsing(false);
    if (importInputRef.current) {
      importInputRef.current.value = "";
    }
  }, []);

  const effectivePipelines = useMemo(() => {
    if (Array.isArray(overview?.pipelines) && overview.pipelines.length > 0) {
      return overview.pipelines;
    }
    return pipelineList;
  }, [overview?.pipelines, pipelineList]);

  const activePipelineMeta = useMemo(
    () =>
      effectivePipelines.find((p) => p.id === activePipelineId) ||
      effectivePipelines[0] || {
        id: "default",
        name: t("sales_page_title", "Sales Pipeline"),
        is_default: true,
      },
    [effectivePipelines, activePipelineId, t]
  );

  const canManagePipelines = Boolean(
    overview?.can_manage_settings ||
      me?.role === "super_admin" ||
      me?.role === "workspace_admin"
  );

  const handleSelectActivePipeline = useCallback(
    (nextPipelineId) => {
      const targetId = String(nextPipelineId || "default").trim() || "default";
      if (targetId === activePipelineId) return;
      const targetMeta = effectivePipelines.find((p) => p.id === targetId);
      if (targetMeta?.pipeline_mode === "b2c") {
        const cachedB2c = readCachedBookingOverview(currentUserId);
        setIsSwitchingPipeline(!cachedB2c);
      } else {
        const cachedNext = readCachedSalesOverview(currentUserId, targetId);
        if (cachedNext) {
          setOverview(cachedNext);
          setLoading(false);
          setIsSwitchingPipeline(false);
        } else {
          setIsSwitchingPipeline(true);
        }
      }
      const nextParams = new URLSearchParams(searchParams);
      if (targetId === "default") {
        nextParams.delete("pipeline");
      } else {
        nextParams.set("pipeline", targetId);
      }
      nextParams.delete("deal");
      startTransition(() => {
        setSearchParams(nextParams);
      });
    },
    [activePipelineId, effectivePipelines, currentUserId, searchParams, setSearchParams]
  );

  const handleExportDeals = async () => {
    if (!filteredDeals.length) {
      toast.info(t("sales_export_empty", "Tidak ada data deal yang sesuai filter untuk diexport."));
      return;
    }
    const pipeSlug =
      activePipelineMeta && !activePipelineMeta.is_default
        ? `-${String(activePipelineMeta.name || activePipelineId)
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "")}`
        : "";
    try {
      await exportSalesDealsToExcel(filteredDeals, `sales-pipeline${pipeSlug}-deals.xlsx`, t);
      toast.success(
        t("sales_toast_export_excel", `${filteredDeals.length} deal berhasil diekspor ke Excel (.xlsx).`)
      );
    } catch {
      toast.error(t("sales_err_export_excel", "Gagal mengekspor data deal ke Excel."));
    }
  };

  const handleSelectImportFile = async (file) => {
    if (!file) return;
    if (!/\.(csv|xlsx|xls)$/i.test(file.name || "")) {
      setImportError(
        t("sales_import_invalid_ext", "Format file harus .xlsx, .xls, atau .csv hasil export Sales Pipeline.")
      );
      setImportPreview(null);
      return;
    }
    setImportParsing(true);
    setImportError("");
    try {
      const parsed = await parseSalesImportFile(file, {
        customBottlenecks: overview?.settings?.custom_bottlenecks || [],
        t,
      });
      if (!parsed.validRows) {
        setImportError(
          t(
            "sales_import_no_valid_rows",
            "Tidak ada baris deal dengan kolom Perusahaan yang valid di dalam file ini."
          )
        );
        setImportPreview(null);
      } else {
        setImportPreview(parsed);
      }
    } catch (err) {
      setImportError(
        err?.message || t("sales_import_parse_error", "Gagal membaca isi file import.")
      );
      setImportPreview(null);
    } finally {
      setImportParsing(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview?.rows?.length) return;
    setImportSubmitting(true);
    try {
      const { data } = await api.post("/sales/deals/import", {
        deals: importPreview.rows,
        mode: importMode,
        pipeline_id: activePipelineId,
      });
      invalidateApiGetCache("/sales");
      clearCachedSalesOverview(me?.user_id, activePipelineId);
      const created = Number(data?.created_count || 0);
      const updated = Number(data?.updated_count || 0);
      const skipped = Number(data?.skipped_count || 0);
      const parts = [];
      if (created > 0) parts.push(`${created} ${t("sales_import_stat_created", "deal baru")}`);
      if (updated > 0) parts.push(`${updated} ${t("sales_import_stat_updated", "diperbarui")}`);
      if (skipped > 0) parts.push(`${skipped} ${t("sales_import_stat_skipped", "dilewati")}`);
      toast.success(
        parts.length > 0
          ? `${t("sales_import_success_prefix", "Import selesai:")} ${parts.join(", ")}`
          : t("sales_import_success_done", "Data Sales Pipeline berhasil diimpor")
      );
      setImportModalOpen(false);
      resetImportModal();
      await loadOverview({ silent: true, bypassCache: true });
      reloadTasks?.();
    } catch (err) {
      toast.error(
        err?.response?.data?.detail ||
          err?.message ||
          t("sales_import_err_submit", "Gagal mengimpor data Sales Pipeline")
      );
    } finally {
      setImportSubmitting(false);
    }
  };

  if (!canAccessSales) {
    const moduleDisabled = ws?.sales_enabled === false;
    const roomPrefix = `/w/${currentRoomSlug || "asli-workspace"}`;
    return (
      <div className="mx-auto max-w-3xl p-8 text-center">
        <div className="rounded-3xl border border-border bg-surface p-8 shadow-xs">
          <TrendingUp className="mx-auto h-12 w-12 text-brand" />
          <h2 className="mt-3 text-xl font-bold text-ink">
            {moduleDisabled
              ? t("sales_access_disabled_title", "Modul Sales Pipeline Sedang Dinonaktifkan")
              : t("sales_access_denied_title", "Akses Khusus Tim Sales, Pimpinan & Admin")}
          </h2>
          <p className="mt-1 text-sm text-sub">
            {moduleDisabled
              ? t("sales_access_disabled_desc", "Modul Sales Pipeline belum diaktifkan di workspace ini. Super Admin dapat mengaktifkannya kapan saja melalui Pengaturan Workspace.")
              : t("sales_access_denied_desc", "Halaman Sales Pipeline Tracker ini hanya dapat diakses oleh anggota yang diizinkan (Tim Sales, Pimpinan terkait, dan Admin). Tim Legal & Finance dapat menindaklanjuti tugas yang masuk langsung melalui menu Tugas.")}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate(roomPrefix)}
              className="btn-accent h-10 px-5 text-xs font-bold"
            >
              {t("common_back_to_dashboard", "Kembali ke Dashboard")}
            </button>
            {moduleDisabled && me?.role === "super_admin" && (
              <button
                type="button"
                onClick={() => navigate(`${roomPrefix}/settings?tab=features`)}
                className="btn-ghost h-10 border px-5 text-xs font-bold"
              >
                {t("sales_manage_module_btn", "Kelola Modul di Pengaturan")}
              </button>
            )}
            {!moduleDisabled && (
              <button
                type="button"
                onClick={() => navigate(`${roomPrefix}/tasks`)}
                className="btn-ghost h-10 border px-5 text-xs font-bold"
              >
                {t("sales_btn_open_tasks_menu", "Buka Menu Tugas")}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const coverageHealthy =
    kpiSummary.coveragePct >= (metrics.next_action_target_pct || 95);
  const hasMultiplePipelines = effectivePipelines.length >= 2;
  const dark =
    typeof document !== "undefined" && document.documentElement.classList.contains("dark");
  const defaultSenderName = me?.name || t("sales_team_default_sender", "Tim ASLI RI");
  const defaultFinanceSenderName = me?.name || t("sales_default_finance_sender", "Tim Finance ASLI RI");
  const customBottlenecksList = overview?.settings?.custom_bottlenecks;

  const isB2cView = activePipelineMeta?.pipeline_mode === "b2c" || activePipelineMode === "b2c";

  return (
    <>
      {isB2cView ? (
        <BookingHub
          embeddedPipeline={activePipelineMeta}
          pipelines={effectivePipelines}
          activePipelineId={activePipelineId}
          onSelectPipeline={handleSelectActivePipeline}
          onPrefetchPipeline={prefetchPipelineSibling}
          canManagePipelines={canManagePipelines}
          onOpenPipelineManager={() => setPipelineManagerOpen(true)}
          isSwitchingPipeline={isSwitchingPipeline}
          wideLayout={wideLayout}
          onToggleWideLayout={toggleWideLayout}
        />
      ) : (
      <div
        key="b2b-pipeline-shell"
        ref={containerRef}
        data-wide={wideLayout ? "true" : "false"}
        className="expandable-page-container mx-auto w-full min-w-0 overflow-x-clip px-3.5 py-4 sm:px-6 sm:py-6 lg:px-10 lg:py-10 space-y-5"
        data-testid="sales-pipeline-page"
      >
      <PageHeader
        icon={TrendingUp}
        title={
          hasMultiplePipelines
            ? activePipelineMeta?.name || t("sales_page_title", "Sales Pipeline")
            : t("sales_page_title", "Sales Pipeline")
        }
        subtitle={
          hasMultiplePipelines && activePipelineMeta?.company_label
            ? `${activePipelineMeta.company_label} · ${t("sales_page_subtitle", "Pantau proses deal B2B, jadwal follow-up otomatis Asli Assistant, progres NDA & PKS di Legal, penagihan invoice Finance, serta laporan otomatis ke Pimpinan.")}`
            : t("sales_page_subtitle", "Pantau proses deal B2B, jadwal follow-up otomatis Asli Assistant, progres NDA & PKS di Legal, penagihan invoice Finance, serta laporan otomatis ke Pimpinan.")
        }
        wideActions
        actions={
          <div className="flex flex-wrap w-full xl:w-auto xl:shrink-0 xl:flex-nowrap items-center gap-2 sm:gap-2.5 whitespace-nowrap">
            <button
              type="button"
              onClick={() => openSettingsModal("report")}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm font-semibold text-ink shadow-xs transition hover:bg-surface2 cursor-pointer"
              title={t("sales_btn_report_title", "Kirim laporan Sales Pipeline ke Pimpinan atau atur jadwal laporan otomatis")}
            >
              <Send className="h-3.5 w-3.5 text-brand shrink-0" />
              <span className="truncate">{t("sales_btn_report", "Kirim / Jadwal Report")}</span>
            </button>

            <button
              type="button"
              onClick={() => openSettingsModal("jadwal")}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-ink shadow-xs transition hover:bg-surface2 cursor-pointer"
              title={t("sales_btn_reminder_title", "Atur jadwal follow-up & batas hari tiap proses")}
              aria-label={t("sales_btn_reminder", "Atur Reminder")}
            >
              <Settings2 className="h-4 w-4 text-brand shrink-0" />
            </button>

            <button
              type="button"
              onClick={handleRunRemindersNow}
              disabled={runningReminders}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-ink shadow-xs transition hover:bg-surface2 disabled:opacity-50 cursor-pointer"
              title={
                runningReminders
                  ? t("common_sending", "Mengirim...")
                  : t("sales_btn_remind_now_title", "Kirim pengingat follow-up ke Asli Assistant & Notifikasi sekarang")
              }
              aria-label={t("sales_btn_remind_now", "Ingatkan Sekarang")}
            >
              <Bell
                className={`h-4 w-4 text-amber-500 shrink-0 ${runningReminders ? "animate-bounce" : ""}`}
              />
            </button>

            <ExpandWidthButton
              wideLayout={wideLayout}
              onToggle={toggleWideLayout}
              testid="sales-expand-width-btn"
            />

            <button
              type="button"
              onClick={() => setDailyTaskModalOpen(true)}
              data-testid="sales-daily-task-btn"
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm font-semibold text-ink shadow-xs transition hover:bg-surface2 cursor-pointer"
              title={t("sales_btn_daily_task_title", "Pilih klien untuk di-follow up hari ini & kirim daftar interaktif ke Asli Assistant")}
            >
              <ClipboardCheck className="h-4 w-4 text-brand shrink-0" />
              <span>{t("sales_btn_daily_task", "Daily Task")}</span>
            </button>

            <button
              type="button"
              onClick={() => setCreateDrawerOpen(true)}
              className="btn-accent order-first sm:order-none inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-4 text-xs sm:text-sm font-bold shadow-xs cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>{t("sales_btn_add_deal", "Tambah Deal")}</span>
            </button>
          </div>
        }
      />

      {hasMultiplePipelines && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface px-3.5 py-2.5"
          data-testid="sales-pipeline-switcher-bar"
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="mr-0.5 text-[11px] font-bold uppercase tracking-wider text-sub">
              {t("sales_submenu_label", "Sub-Menu Pipeline")}
            </span>
            <SlidingTabsTrack
              activeKey={activePipelineId}
              persistKey="sales-pipeline-switcher"
              className="flex flex-wrap items-center gap-1.5 min-w-0"
              indicatorClassName="rounded-full bg-brand shadow-2xs"
            >
              {effectivePipelines.map((p) => {
                const active = p.id === activePipelineId;
                const isB2c = p.pipeline_mode === "b2c";
                return (
                  <button
                    key={p.id}
                    type="button"
                    data-sliding-active={active ? "true" : "false"}
                    onClick={() => handleSelectActivePipeline(p.id)}
                    onMouseEnter={() => prefetchPipelineSibling(p)}
                    onFocus={() => prefetchPipelineSibling(p)}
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
                <span>{t("sales_switching_pipeline", "Memuat data pipeline...")}</span>
              </span>
            )}
          </div>

          {canManagePipelines && (
            <button
              type="button"
              onClick={() => setPipelineManagerOpen(true)}
              data-testid="open-sales-pipeline-manager-btn"
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface2/60 px-3.5 text-xs font-bold text-ink transition hover:border-brand/40 hover:bg-surface2 cursor-pointer"
            >
              <Settings2 className="h-3.5 w-3.5 text-brand" />
              <span>{t("sales_btn_manage_pipelines", "Atur Sub-Menu & Akses")}</span>
            </button>
          )}
        </div>
      )}

      <div
        key={`b2b-content-${activePipelineId}`}
        className="space-y-5 animate-pipeline-enter"
      >
      {/* 4 KPI Cards — Unified with SalesDashboardOverview.jsx */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setActiveTab("pipeline");
            setQuickView("all");
            setStageFilter("ALL");
          }}
          className="asli-kpi-card text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer min-w-0"
        >
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
            <span className="truncate">{t("sales_kpi_pipeline_title", "Pipeline Aktif")}</span>
            <TrendingUp size={15} className="text-brand shrink-0" />
          </div>
          {!overview ? (
            <div className="mt-3 h-7 sm:h-8 w-24 sm:w-28 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
          ) : (
            <p className="mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight text-ink tabular-nums truncate">
              {formatCompactIdr(kpiSummary.totalPipelineValue)}
            </p>
          )}
          <div className="mt-1 sm:mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] sm:text-xs text-sub tabular-nums">
            <span className="whitespace-nowrap">
              {!overview
                ? t("common_loading", "Memuat...")
                : `${kpiSummary.activeCount} ${t("sales_kpi_active_deals_unit", "deal aktif")}`}
            </span>
            {overview && (
              <>
                <span>·</span>
                <span className="whitespace-nowrap">
                  {t("sales_kpi_avg_prefix", "Rata-rata")} {kpiSummary.avgDaysInStage}{t("sales_kpi_days_per_stage_unit", "h/proses")}
                </span>
              </>
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("pipeline");
            setQuickView("late_stage");
            setStageFilter("ALL");
          }}
          className="asli-kpi-card text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer min-w-0"
        >
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
            <span className="truncate">{t("sales_kpi_late_stage_title", "Deal Tahap Akhir")}</span>
            <Flame size={15} className="text-emerald-600 shrink-0" />
          </div>
          {!overview ? (
            <div className="mt-3 h-7 sm:h-8 w-24 sm:w-28 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
          ) : (
            <div className="mt-2 sm:mt-2.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-lg sm:text-3xl font-extrabold tracking-tight text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatCompactIdr(kpiSummary.lateStageValue)}
              </span>
              <span className="text-[11px] sm:text-xs font-bold text-ink tabular-nums whitespace-nowrap">
                {kpiSummary.lateStageCount} {t("sales_deal_unit_lower", "deal")}
              </span>
            </div>
          )}
          <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub tabular-nums leading-snug">
            {!overview
              ? t("common_loading", "Memuat...")
              : kpiSummary.lateStageCount > 0
              ? `${kpiSummary.lateProposalCount} ${t("sales_stage_proposal_short", "Proposal")} · ${kpiSummary.latePksCount} ${t("sales_doc_pks", "PKS")} · ${kpiSummary.latePoCount} ${t("sales_kpi_po_inv_short", "PO/Inv")}`
              : t("sales_kpi_late_stage_empty", "Belum ada deal di tahap akhir")}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("pipeline");
            setQuickView("stalled");
            setStageFilter("ALL");
          }}
          className="asli-kpi-card text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer min-w-0"
        >
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
            <span className="truncate">{t("sales_kpi_stalled_title", "Deal Tertahan SLA")}</span>
            <AlertTriangle
              size={15}
              className={
                kpiSummary.stalledCount > 0 ? "text-rose-600 shrink-0" : "text-emerald-600 shrink-0"
              }
            />
          </div>
          {!overview ? (
            <div className="mt-3 h-7 sm:h-8 w-20 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
          ) : (
            <p
              className={`mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight tabular-nums ${
                kpiSummary.stalledCount > 0
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-emerald-600 dark:text-emerald-400"
              }`}
            >
              {kpiSummary.stalledCount} {t("sales_deal_unit_cap", "Deal")}
            </p>
          )}
          <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub tabular-nums leading-snug">
            {!overview
              ? t("common_loading", "Memuat...")
              : kpiSummary.stalledCount > 0
              ? `${t("sales_kpi_stalled_value_prefix", "Nilai tertahan")} ${formatCompactIdr(kpiSummary.stalledValue)}`
              : t("sales_kpi_stalled_empty", "Seluruh deal berjalan sesuai SLA")}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("pipeline");
            setQuickView("today_followup");
            setStageFilter("ALL");
          }}
          className="asli-kpi-card text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer min-w-0"
        >
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
            <span className="truncate">{t("sales_kpi_followup_title", "Kepatuhan Follow-Up")}</span>
            <CalendarClock
              size={15}
              className={coverageHealthy ? "text-emerald-600 shrink-0" : "text-amber-600 shrink-0"}
            />
          </div>
          {!overview ? (
            <div className="mt-3 h-7 sm:h-8 w-16 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
          ) : (
            <p
              className={`mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight tabular-nums ${
                coverageHealthy ? "text-ink" : "text-amber-600 dark:text-amber-400"
              }`}
            >
              {kpiSummary.coveragePct}%
            </p>
          )}
          <div className="mt-1 sm:mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] sm:text-xs text-sub tabular-nums">
            <span className="whitespace-nowrap">
              {t("sales_kpi_target_prefix", "Target")} {metrics.next_action_target_pct || 95}%
            </span>
            <span>·</span>
            <span className="whitespace-nowrap">
              {!overview
                ? t("common_loading", "Memuat...")
                : `${kpiSummary.urgentFollowups} ${t("sales_kpi_urgent_agenda_suffix", "agenda prioritas hari ini")}`}
            </span>
          </div>
        </button>
      </div>

      {/* Direct Follow-Up & Bottleneck Reminder Strip */}
      {urgentBannerDeals.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/75 px-4 py-3 dark:border-amber-800/60 dark:bg-amber-950/35">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <h3 className="text-xs font-bold text-amber-950 dark:text-amber-100">
                {t("sales_urgent_banner_title", "Prioritas Follow-Up & Bottleneck Hari Ini")} ({urgentBannerDeals.length} {t("sales_urgent_clients_need_action", "Klien Perlu Tindakan")})
              </h3>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => openSettingsModal("report")}
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 text-[11px] font-bold text-amber-900 transition hover:bg-amber-100 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60 cursor-pointer"
              >
                <FileText className="h-3 w-3" />
                {t("sales_urgent_btn_report", "Laporan ke Pimpinan")}
              </button>
              <button
                type="button"
                onClick={() => openSettingsModal("jadwal")}
                className="inline-flex h-7 shrink-0 items-center rounded-lg border border-amber-300 bg-white px-2.5 text-[11px] font-bold text-amber-900 transition hover:bg-amber-100 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60 cursor-pointer"
              >
                {t("sales_urgent_btn_schedule", "Atur Jadwal")}
              </button>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {urgentBannerDeals.slice(0, 6).map((d) => {
              const followTarget = resolveDealFollowUpTarget(d, { followUpIndex });
              let badgeText = t("sales_badge_followup_today", "Follow-Up Hari Ini");
              let badgeColor = "bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200";
              if (d.is_invoice_overdue) {
                badgeText = `${t("sales_badge_inv_overdue_short", "Inv Telat")} ${Math.abs(d.invoice_days_from_today || d.invoice_days_overdue || 1)}${t("sales_day_short_unit", "h")}`;
                badgeColor = "bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-200";
              } else if (d.is_missing_next_action) {
                badgeText = t("sales_badge_missing_next_action", "Wajib Isi Next Action");
                badgeColor = "bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-200";
              } else if (d.is_next_action_overdue) {
                badgeText = `${t("sales_rel_overdue_prefix", "Terlewat")} ${Math.abs(d.next_action_days_from_today || 1)}${t("sales_day_short_unit", "h")}`;
                badgeColor = "bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-200";
              } else if (followTarget.docLabel && d.is_waiting_legal) {
                const daysStr = d.is_aging_breached ? ` ${d.days_in_stage}${t("sales_day_short_unit", "h")} ·` : "";
                const localizedPosLabel = legalPositionLabelMap[followTarget.position] || followTarget.positionLabel;
                badgeText = `${followTarget.docLabel}${daysStr} ${localizedPosLabel}`;
                badgeColor =
                  followTarget.mode === "internal_legal"
                    ? "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-200"
                    : "bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-200";
              } else if (d.is_aging_breached) {
                badgeText = `${localizedStageMap[d.stage]?.shortLabel || STAGE_MAP[d.stage]?.shortLabel || d.stage} ${d.days_in_stage}${t("sales_day_short_unit", "h")}`;
                badgeColor = "bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200";
              }

              const waHref = buildSalesWhatsAppUrl(d, me?.name || t("sales_team_default_sender", "Tim ASLI RI"), t);
              const mailHref = buildSalesMailtoUrl(d, me?.name || t("sales_team_default_sender", "Tim ASLI RI"), t, {
                currentUserEmail: me?.email || "",
                currentUserId: me?.user_id || "",
              });

              return (
                <div
                  key={d.id}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/80 bg-surface px-2.5 py-1 text-xs shadow-2xs dark:border-amber-700/60 dark:bg-slate-900/90"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDealInitialTab("utama");
                      setSelectedDealId(d.id);
                    }}
                    className="flex items-center gap-1.5 text-left font-bold text-ink hover:text-brand"
                  >
                    <span className="max-w-[155px] truncate">{d.company_name}</span>
                    <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${badgeColor}`}>
                      {badgeText}
                    </span>
                  </button>
                  <div className="flex items-center gap-0.5 border-l border-border pl-1.5">
                    {followTarget.mode === "internal_legal" ? (
                      <button
                        type="button"
                        disabled={openingLegalDmDealId === d.id}
                        onClick={(e) => handleFollowUpLegalTeam(d, followTarget, e)}
                        title={`${t("sales_tooltip_fu_legal_internal", "Follow-Up")} ${followTarget.docLabel} ${t("sales_legal_pos_us", "Di Internal")} ${t("sales_tooltip_direct_to", "langsung ke")} ${followTarget.assignedPic?.name || t("sales_team_legal_label", "Tim Legal")}`}
                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold text-indigo-700 transition hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950/60 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Scale className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          {followTarget.assignedPic?.name
                            ? followTarget.assignedPic.name.split(" ")[0]
                            : t("sales_board_legal", "Legal")}
                        </span>
                      </button>
                    ) : (
                      <>
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={t("sales_tooltip_send_wa", "Kirim pesan follow-up WhatsApp ke Klien")}
                          className="rounded-md p-1 text-emerald-600 transition hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/60"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                        </a>
                        <a
                          href={mailHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={t("sales_tooltip_send_email", "Kirim email follow-up ke Klien")}
                          className="rounded-md p-1 text-sky-600 transition hover:bg-sky-50 dark:text-sky-400 dark:hover:bg-sky-950/60"
                        >
                          <Mail className="h-3.5 w-3.5" />
                        </a>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Primary Tabs + Layout Switcher & Export Buttons */}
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
            <TrendingUp className="h-3.5 w-3.5 shrink-0" />
            {t("sales_tab_pipeline", "Pipeline Deal")} ({deals.length})
          </button>
          <button
            type="button"
            data-sliding-active={activeTab === "legal_invoice" ? "true" : "false"}
            onClick={() => setActiveTab("legal_invoice")}
            className={`relative z-10 inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-4 text-xs font-bold transition-colors duration-200 cursor-pointer ${
              activeTab === "legal_invoice"
                ? "border border-transparent text-white"
                : "border border-border bg-surface text-sub hover:bg-surface2 hover:text-ink"
            }`}
          >
            <Scale className="h-3.5 w-3.5 shrink-0" />
            {t("sales_tab_legal_invoice", "Antrean Legal & Tagihan Invoice")} ({legalAndInvoiceDeals.length})
          </button>
          <button
            type="button"
            data-sliding-active={activeTab === "siklus_klien" ? "true" : "false"}
            onClick={() => setActiveTab("siklus_klien")}
            className={`relative z-10 inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-4 text-xs font-bold transition-colors duration-200 cursor-pointer ${
              activeTab === "siklus_klien"
                ? "border border-transparent text-white"
                : "border border-border bg-surface text-sub hover:bg-surface2 hover:text-ink"
            }`}
          >
            <CalendarClock className="h-3.5 w-3.5 shrink-0" />
            {t("sales_tab_client_cycle", "Siklus Klien Aktif & Sapa Ulang")} ({activeClientCycleDeals.length})
          </button>
        </SlidingTabsTrack>

        <div className="flex w-full lg:w-auto flex-wrap items-center justify-between lg:justify-end gap-2">
          {activeTab === "pipeline" && (
            <SlidingTabsTrack
              activeKey={viewMode}
              className="inline-flex h-9 flex-1 lg:flex-initial items-center rounded-full border border-border bg-surface p-1 shadow-xs"
              indicatorClassName="rounded-full bg-brand shadow-xs"
            >
              <button
                type="button"
                data-sliding-active={viewMode === "table" ? "true" : "false"}
                onClick={() => setViewMode("table")}
                className={`relative z-10 inline-flex h-7 flex-1 lg:flex-initial justify-center items-center gap-1.5 rounded-full px-3 text-xs font-semibold whitespace-nowrap transition-colors duration-200 cursor-pointer ${
                  viewMode === "table" ? "text-white" : "text-sub hover:text-ink"
                }`}
              >
                <Table2 className="h-3.5 w-3.5 shrink-0" />
                <span>{t("sales_view_table", "Tabel Compact")}</span>
              </button>
              <button
                type="button"
                data-sliding-active={viewMode === "kanban" ? "true" : "false"}
                onClick={() => setViewMode("kanban")}
                className={`relative z-10 inline-flex h-7 flex-1 lg:flex-initial justify-center items-center gap-1.5 rounded-full px-3 text-xs font-semibold whitespace-nowrap transition-colors duration-200 cursor-pointer ${
                  viewMode === "kanban" ? "text-white" : "text-sub hover:text-ink"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
                <span>{t("sales_view_kanban", "Papan 10 Proses")}</span>
              </button>
            </SlidingTabsTrack>
          )}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportDeals}
              data-testid="sales-export-excel-btn"
              title={t("sales_btn_export_excel_full", "Export Excel (.xlsx)")}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink shadow-xs transition hover:bg-surface2 cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>{t("sales_btn_export_excel", "Export Excel")}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                resetImportModal();
                setImportModalOpen(true);
              }}
              data-testid="sales-import-btn"
              title={t("sales_btn_import_title", "Import data deal dari file CSV atau Excel hasil export")}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink shadow-xs transition hover:bg-surface2 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5 shrink-0 text-brand" />
              <span>{t("sales_btn_import", "Import")}</span>
            </button>

            <button
              type="button"
              onClick={() => setTrashModalOpen(true)}
              title={t("sales_btn_trash_title", "Buka Trash Sales Pipeline")}
              className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold shadow-xs transition cursor-pointer ${
                trashCount > 0
                  ? "border-rose-200 bg-rose-50/75 text-rose-700 hover:bg-rose-100/80 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                  : "border-border bg-surface text-ink hover:bg-surface2"
              }`}
            >
              <Trash2
                className={`h-3.5 w-3.5 shrink-0 ${trashCount > 0 ? "text-rose-600 dark:text-rose-400" : "text-sub"}`}
              />
              <span>{t("sales_btn_trash", "Trash")}</span>
              {trashCount > 0 && (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1.5 text-[10px] font-bold text-white tabular-nums">
                  {trashCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* TAB 1: PIPELINE DEAL */}
      {activeTab === "pipeline" && (
        <div key="tab-pipeline" data-tab-panel className="space-y-3.5 animate-sales-soft-fade">
          {/* Quick View Presets + Uniform AppSelect Dropdown Filter Bar */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar lg:flex-wrap pb-0.5 lg:pb-0">
              {[
                { id: "all", label: t("sales_quick_all", "Semua Kasus Klien"), count: kpiSummary.quickViewCounts.all },
                {
                  id: "late_stage",
                  label: t("sales_quick_late_stage", "Deal Tahap Akhir"),
                  count: kpiSummary.quickViewCounts.late_stage,
                },
                {
                  id: "today_followup",
                  label: t("sales_quick_today_followup", "Follow-Up Hari Ini / Terlewat"),
                  count: kpiSummary.quickViewCounts.today_followup,
                  alert: true,
                },
                {
                  id: "stalled",
                  label: t("sales_quick_stalled", "Deal Tertahan (Bottleneck)"),
                  count: kpiSummary.quickViewCounts.stalled,
                  alert: true,
                },
                {
                  id: "waiting_legal",
                  label: t("sales_quick_waiting_legal", "Menunggu Legal (NDA / PKS)"),
                  count: kpiSummary.quickViewCounts.waiting_legal,
                },
                {
                  id: "overdue_invoice",
                  label: t("sales_quick_overdue_invoice", "Tagihan Invoice Terlambat"),
                  count: kpiSummary.quickViewCounts.overdue_invoice,
                  alert: true,
                },
                {
                  id: "nurture_recheck",
                  label: t("sales_quick_nurture_recheck", "Nurture & Cek Ulang 90 Hari"),
                  count: kpiSummary.quickViewCounts.nurture_recheck,
                },
              ].map((v) => {
                const active = quickView === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setQuickView(v.id)}
                    className={`inline-flex h-8 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition ${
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
                            ? "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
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
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 lg:flex lg:flex-wrap lg:items-center">
              <SearchBar
                value={search}
                onChange={setSearch}
                placeholder={t("sales_search_placeholder", "Cari perusahaan, PIC klien, produk, nomor invoice, atau next action...")}
                className="col-span-2 sm:col-span-3 lg:col-span-1 lg:min-w-[220px] lg:flex-1 rounded-full shadow-xs px-3.5"
              />

              <AppSelect
                value={stageFilter}
                onValueChange={setStageFilter}
                placeholder={t("sales_filter_all_stages", "Semua Proses")}
                className="h-9 w-full lg:w-44 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink"
                options={[
                  { value: "ALL", label: t("sales_filter_all_stages", "Semua Proses") },
                  ...localizedStages.map((s) => ({
                    value: s.key,
                    label: `${s.order}. ${s.label}`,
                  })),
                ]}
              />

              <AppSelect
                value={ownerFilter}
                onValueChange={setOwnerFilter}
                placeholder={t("sales_filter_all_owners", "Semua PIC Sales")}
                className="h-9 w-full lg:w-40 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink"
                options={[
                  { value: "ALL", label: t("sales_filter_all_owners", "Semua PIC Sales") },
                  ...salesOwnersList.map((o) => ({
                    value: o.id,
                    label: o.name,
                  })),
                ]}
              />

              <AppSelect
                value={bottleneckFilter}
                onValueChange={setBottleneckFilter}
                placeholder={t("sales_filter_all_bottlenecks_short", "Semua Kondisi")}
                className="col-span-2 sm:col-span-1 h-9 w-full lg:w-44 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink"
                options={[
                  { value: "ALL", label: t("sales_filter_all_bottlenecks", "Semua Kondisi / Hambatan") },
                  ...getLocalizedBottleneckOptions(overview?.settings?.custom_bottlenecks, t).map((b) => ({
                    value: b.key,
                    label: b.label,
                  })),
                ]}
              />

              {viewMode === "table" && colWidthsCustomized && (
                <button
                  type="button"
                  onClick={resetColWidths}
                  className="col-span-2 sm:col-span-3 lg:col-span-1 inline-flex h-9 items-center justify-center lg:justify-start gap-1 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-sub shadow-xs transition hover:bg-surface2 hover:text-ink cursor-pointer"
                  title={t("sales_btn_reset_columns_title", "Kembalikan lebar kolom tabel ke ukuran standar")}
                >
                  {t("sales_btn_reset_columns", "Reset Kolom")}
                </button>
              )}
            </div>
          </div>

          {/* VIEW 1A: COMPACT TABLE — ADJUSTABLE COLUMNS, ZERO TRUNCATION & PAGINATED FOR HIGH VOLUME */}
          {viewMode === "table" ? (
            <div key="view-table" className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs animate-sales-soft-fade">
              <div className="overflow-x-auto">
                <table
                  ref={pipelineTableRef}
                  className="w-full table-fixed text-left text-xs"
                  style={
                    colWidthsCustomized
                      ? {
                          minWidth: Object.values(colWidths).reduce((acc, w) => acc + w, 0),
                          "--col-perusahaan": `${colWidths.perusahaan}px`,
                          "--col-produk": `${colWidths.produk}px`,
                          "--col-proses": `${colWidths.proses}px`,
                          "--col-followup": `${colWidths.followup}px`,
                          "--col-legal": `${colWidths.legal}px`,
                          "--col-pic": `${colWidths.pic}px`,
                          "--col-aksi": `${colWidths.aksi}px`,
                        }
                      : undefined
                  }
                >
                  <thead>
                    <tr className="border-b border-border bg-surface2/60 text-[10px] font-extrabold tracking-wider text-sub uppercase select-none">
                      <SortableTh
                        label={t("sales_col_company_pic", "Perusahaan & PIC Klien")}
                        sortKey="perusahaan"
                        sort={dealSort}
                        onSort={setDealSort}
                        style={{
                          width: colWidthsCustomized ? "var(--col-perusahaan, 185px)" : "18%",
                        }}
                        className="group/th py-3.5 pr-3 pl-4"
                      >
                        <div
                          onMouseDown={startColResize("perusahaan", 140)}
                          title={t("sales_col_resize_title", "Geser untuk menyesuaikan lebar kolom")}
                          className="absolute top-0 right-0 h-full w-1.5 cursor-col-resize select-none transition-colors hover:bg-brand/40 active:bg-brand"
                        />
                      </SortableTh>
                      <SortableTh
                        label={t("sales_col_product_value", "Produk & Nilai Deal")}
                        sortKey="produk"
                        sort={dealSort}
                        onSort={setDealSort}
                        defaultDir="desc"
                        style={{
                          width: colWidthsCustomized ? "var(--col-produk, 160px)" : "15%",
                        }}
                        className="group/th px-3 py-3.5"
                      >
                        <div
                          onMouseDown={startColResize("produk", 125)}
                          title={t("sales_col_resize_title", "Geser untuk menyesuaikan lebar kolom")}
                          className="absolute top-0 right-0 h-full w-1.5 cursor-col-resize select-none transition-colors hover:bg-brand/40 active:bg-brand"
                        />
                      </SortableTh>
                      <SortableTh
                        label={t("sales_col_stage_duration", "Proses & Durasi")}
                        sortKey="proses"
                        sort={dealSort}
                        onSort={setDealSort}
                        defaultDir="desc"
                        style={{
                          width: colWidthsCustomized ? "var(--col-proses, 145px)" : "15.5%",
                        }}
                        className="group/th px-3 py-3.5"
                      >
                        <div
                          onMouseDown={startColResize("proses", 135)}
                          title={t("sales_col_resize_title", "Geser untuk menyesuaikan lebar kolom")}
                          className="absolute top-0 right-0 h-full w-1.5 cursor-col-resize select-none transition-colors hover:bg-brand/40 active:bg-brand"
                        />
                      </SortableTh>
                      <SortableTh
                        label={t("sales_col_followup_task", "Rencana Follow-Up & Task")}
                        sortKey="followup"
                        sort={dealSort}
                        onSort={setDealSort}
                        style={{
                          width: colWidthsCustomized ? "var(--col-followup, 255px)" : "23%",
                        }}
                        className="group/th px-3 py-3.5"
                      >
                        <div
                          onMouseDown={startColResize("followup", 170)}
                          title={t("sales_col_resize_title", "Geser untuk menyesuaikan lebar kolom")}
                          className="absolute top-0 right-0 h-full w-1.5 cursor-col-resize select-none transition-colors hover:bg-brand/40 active:bg-brand"
                        />
                      </SortableTh>
                      <SortableTh
                        label={t("sales_col_legal_invoice", "Legal & Tagihan")}
                        sortKey="legal"
                        sort={dealSort}
                        onSort={setDealSort}
                        style={{
                          width: colWidthsCustomized ? "var(--col-legal, 145px)" : "13%",
                        }}
                        className="group/th px-3 py-3.5"
                      >
                        <div
                          onMouseDown={startColResize("legal", 115)}
                          title={t("sales_col_resize_title", "Geser untuk menyesuaikan lebar kolom")}
                          className="absolute top-0 right-0 h-full w-1.5 cursor-col-resize select-none transition-colors hover:bg-brand/40 active:bg-brand"
                        />
                      </SortableTh>
                      <SortableTh
                        label={t("sales_col_pic", "PIC")}
                        sortKey="pic"
                        sort={dealSort}
                        onSort={setDealSort}
                        style={{
                          width: colWidthsCustomized ? "var(--col-pic, 80px)" : "7.5%",
                        }}
                        className="group/th px-2.5 py-3.5"
                      >
                        <div
                          onMouseDown={startColResize("pic", 70)}
                          title={t("sales_col_resize_title", "Geser untuk menyesuaikan lebar kolom")}
                          className="absolute top-0 right-0 h-full w-1.5 cursor-col-resize select-none transition-colors hover:bg-brand/40 active:bg-brand"
                        />
                      </SortableTh>
                      <th
                        style={{
                          width: colWidthsCustomized ? "var(--col-aksi, 84px)" : "8%",
                        }}
                        className="py-3.5 pr-4 pl-2 text-right"
                      >
                        {t("common_action", "Aksi")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {loading || !overview ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-sub">
                          {t("sales_loading_pipeline", "Memuat data pipeline klien...")}
                        </td>
                      </tr>
                    ) : filteredDeals.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-sub">
                          {t("sales_empty_filtered", "Tidak ada deal yang sesuai dengan filter saat ini.")}
                        </td>
                      </tr>
                    ) : (
                      paginatedDeals.map((d) => (
                        <SalesPipelineTableRow
                          key={d.id}
                          deal={d}
                          localizedStageMap={localizedStageMap}
                          localizedStages={localizedStages}
                          customBottlenecks={customBottlenecksList}
                          compactLegalStatus={compactLegalStatus}
                          compactInvoiceStatus={compactInvoiceStatus}
                          taskStatusChipMeta={taskStatusChipMeta}
                          defaultSenderName={defaultSenderName}
                          followUpIndex={followUpIndex}
                          isCreatingFollowupTask={creatingTaskForDealId === `${d.id}:followup`}
                          isOpeningLegalDm={openingLegalDmDealId === d.id}
                          isUpdatingStage={updatingStageDealId === d.id}
                          isStagePickerOpen={openStagePickerDealId === d.id}
                          onOpenStagePicker={handleOpenStagePicker}
                          onCloseStagePicker={handleCloseStagePicker}
                          onSelectDeal={handleSelectDeal}
                          onQuickStageChange={handleQuickStageChange}
                          onOpenQuickFollowup={openQuickFollowupModal}
                          onCreateTask={handleOneClickCreateTask}
                          onFollowUpLegal={handleFollowUpLegalTeam}
                          t={t}
                        />
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <SalesTablePagination
                totalItems={filteredDeals.length}
                renderedCount={paginatedDeals.length}
                page={pipelinePage}
                pageSize={pageSize}
                onPageChange={setPipelinePage}
                onPageSizeChange={handlePageSizeChange}
                onExpandAllCap={handleExpandAllViewCap}
                t={t}
              />
            </div>
          ) : (
            /* VIEW 1B: PAPAN 10 TAHAP — IDENTICAL UI STYLE TO TASK MANAGEMENT (Board.jsx) */
            <div key="view-kanban" className="space-y-3 animate-sales-soft-fade">
              {/* Stage Quick-Jump Pill Strip matching Board.jsx */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {localizedStages.map((st) => {
                  const count = kanbanBuckets.get(st.key)?.deals.length || 0;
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
                {localizedStages.map((st) => {
                  const bucket = kanbanBuckets.get(st.key);
                  const stageDeals = bucket?.deals || [];
                  const stageTotal = bucket?.totalValue || 0;
                  const stageExpanded = Boolean(expandedKanbanStages[st.key]);
                  const visibleStageDeals =
                    stageExpanded || stageDeals.length <= KANBAN_INITIAL_COL_LIMIT
                      ? stageDeals
                      : stageDeals.slice(0, KANBAN_INITIAL_COL_LIMIT);
                  const hiddenCount = stageDeals.length - visibleStageDeals.length;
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
                      className={`flex w-[295px] shrink-0 snap-center flex-col rounded-2xl sm:rounded-3xl border p-2.5 sm:p-3 transition-[transform,box-shadow,border-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                        isColumnOver
                          ? "border-brand scale-[1.012] shadow-lg ring-2 ring-brand/15"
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
                          title={`${t("sales_tooltip_add_deal_stage", "Tambah deal di proses")} ${st.label}`}
                        >
                          <Plus size={16} />
                        </button>
                      </div>

                      {/* Column Cards matching TaskCard in Board.jsx */}
                      <div className="flex min-h-[120px] flex-1 flex-col gap-3">
                        {visibleStageDeals.map((d) => (
                          <SalesKanbanCard
                            key={d.id}
                            deal={d}
                            stageMeta={st}
                            taskStatusChipMeta={taskStatusChipMeta}
                            defaultSenderName={defaultSenderName}
                            followUpIndex={followUpIndex}
                            isDragging={draggingDealId === d.id}
                            justDropped={justDroppedDealId === d.id}
                            isOpeningLegalDm={openingLegalDmDealId === d.id}
                            onDragStartDeal={handleDragStartDeal}
                            onDragEndDeal={handleDragEndDeal}
                            onSelectDeal={handleSelectDeal}
                            onFollowUpLegal={handleFollowUpLegalTeam}
                            onCreateTask={handleOneClickCreateTask}
                            onOpenQuickFollowup={openQuickFollowupModal}
                            t={t}
                          />
                        ))}

                        {hiddenCount > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedKanbanStages((prev) => ({ ...prev, [st.key]: true }))
                            }
                            className="flex h-9 items-center justify-center rounded-xl border border-border bg-surface/90 text-xs font-bold text-brand shadow-2xs transition hover:bg-surface cursor-pointer"
                          >
                            {t("sales_kanban_show_more", "Tampilkan")} +{hiddenCount}{" "}
                            {t("sales_deal_unit_lower", "deal")}
                          </button>
                        )}

                        {/* Drop Target Helper when dragging over column */}
                        {isColumnOver &&
                          draggingDealId &&
                          !bucket?.dealIdSet.has(draggingDealId) && (
                            <div className="pointer-events-none animate-pulse rounded-2xl border-2 border-dashed border-brand/60 bg-brand/5 p-4 text-center text-xs font-bold text-brand">
                              {t("sales_kanban_drop_hint", "Lepas untuk pindahkan ke")} {st.label}
                            </div>
                          )}

                        {/* Bottom Dashed Button matching Board.jsx */}
                        <button
                          type="button"
                          onClick={() => setCreateDrawerOpen(true)}
                          className="mt-1 flex h-11 items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-[color:var(--c-border)] text-sm font-semibold text-sub transition-colors hover:bg-surface hover:text-ink"
                        >
                          {t("sales_btn_new_deal_short", "+ Deal Baru")}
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
        <div key="tab-legal-invoice" data-tab-panel className="space-y-6 animate-sales-soft-fade">
          {/* Tracker Legal Section */}
          <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface2/40 px-5 py-3.5">
              <div>
                <h2 className="text-sm font-extrabold text-ink">
                  {t("sales_legal_tracker_title", "Antrean Dokumen Legal (Status NDA & PKS Terpisah)")}
                </h2>
                <p className="text-xs text-sub">
                  {t(
                    "sales_legal_tracker_subtitle",
                    "Pengingat otomatis dikirim setiap 3 hari ke Sales & Legal, serta eskalasi ke Pimpinan bila NDA melewati H+10."
                  )}
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border bg-surface2/60 text-[11px] font-bold tracking-wider text-sub uppercase">
                    <SortableTh label={t("sales_legal_col_company", "Perusahaan & Produk")} sortKey="company" sort={legalSort} onSort={setLegalSort} className="px-4 py-3" />
                    <SortableTh label={t("sales_legal_col_nda", "Status & Versi NDA")} sortKey="nda" sort={legalSort} onSort={setLegalSort} className="px-4 py-3" />
                    <SortableTh label={t("sales_legal_col_pks", "Status & Versi PKS")} sortKey="pks" sort={legalSort} onSort={setLegalSort} className="px-4 py-3" />
                    <SortableTh label={t("sales_legal_col_duration", "Durasi & PIC Legal")} sortKey="duration" sort={legalSort} onSort={setLegalSort} defaultDir="desc" className="px-4 py-3" />
                    <th className="px-4 py-3 text-right">{t("sales_legal_col_action", "1-Klik Task ke Legal")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {paginatedLegalDeals.map((d) => (
                    <SalesLegalTrackerRow
                      key={d.id}
                      deal={d}
                      localizedStageMap={localizedStageMap}
                      legalStatusLabelMap={legalStatusLabelMap}
                      legalPositionLabelMap={legalPositionLabelMap}
                      taskStatusChipMeta={taskStatusChipMeta}
                      defaultSenderName={defaultSenderName}
                      followUpIndex={followUpIndex}
                      isOpeningLegalDm={openingLegalDmDealId === d.id}
                      isCreatingNdaTask={creatingTaskForDealId === `${d.id}:legal_nda`}
                      isCreatingPksTask={creatingTaskForDealId === `${d.id}:legal_pks`}
                      onSelectDealTab={handleSelectDealTab}
                      onFollowUpLegal={handleFollowUpLegalTeam}
                      onCreateTask={handleOneClickCreateTask}
                      t={t}
                    />
                  ))}
                </tbody>
              </table>
            </div>
            <SalesTablePagination
              totalItems={legalAndInvoiceDeals.length}
              renderedCount={paginatedLegalDeals.length}
              page={legalPage}
              pageSize={pageSize}
              onPageChange={setLegalPage}
              onPageSizeChange={handlePageSizeChange}
              onExpandAllCap={handleExpandAllViewCap}
              t={t}
            />
          </div>

          {/* Tracker Invoice Section */}
          <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface2/40 px-5 py-3.5">
              <div>
                <h2 className="text-sm font-extrabold text-ink">
                  {t("sales_invoice_tracker_title", "Tracker Tagihan & Penagihan Invoice (Finance)")}
                </h2>
                <p className="text-xs text-sub">
                  {t(
                    "sales_invoice_tracker_subtitle",
                    "Pengingat otomatis jalan di H-7, H-0 (hari jatuh tempo), H+3 (Finance), H+7 (Sales), dan H+14 (Eskalasi Pimpinan)."
                  )}
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border bg-surface2/60 text-[11px] font-bold tracking-wider text-sub uppercase">
                    <SortableTh label={t("sales_inv_col_company", "Perusahaan & No. Invoice")} sortKey="company" sort={invoiceSort} onSort={setInvoiceSort} className="px-4 py-3" />
                    <SortableTh label={t("sales_inv_col_amount", "Nominal Tagihan")} sortKey="amount" sort={invoiceSort} onSort={setInvoiceSort} defaultDir="desc" className="px-4 py-3" />
                    <SortableTh label={t("sales_inv_col_status", "Status Tagihan")} sortKey="status" sort={invoiceSort} onSort={setInvoiceSort} className="px-4 py-3" />
                    <SortableTh label={t("sales_inv_col_due", "Jatuh Tempo & Keterlambatan")} sortKey="due" sort={invoiceSort} onSort={setInvoiceSort} className="px-4 py-3" />
                    <SortableTh label={t("sales_inv_col_notes", "Catatan Finance")} sortKey="notes" sort={invoiceSort} onSort={setInvoiceSort} className="px-4 py-3" />
                    <th className="px-4 py-3 text-right">{t("sales_inv_col_action", "Tindakan Penagihan")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {paginatedInvoiceDeals.map((d) => (
                    <SalesInvoiceTrackerRow
                      key={d.id}
                      deal={d}
                      invoiceStatusLabelMap={invoiceStatusLabelMap}
                      defaultFinanceSenderName={defaultFinanceSenderName}
                      isCreatingInvoiceTask={creatingTaskForDealId === `${d.id}:finance_invoice`}
                      onSelectDeal={handleSelectDeal}
                      onCreateTask={handleOneClickCreateTask}
                      t={t}
                    />
                  ))}
                </tbody>
              </table>
            </div>
            <SalesTablePagination
              totalItems={legalAndInvoiceDeals.length}
              renderedCount={paginatedInvoiceDeals.length}
              page={invoicePage}
              pageSize={pageSize}
              onPageChange={setInvoicePage}
              onPageSizeChange={handlePageSizeChange}
              onExpandAllCap={handleExpandAllViewCap}
              t={t}
            />
          </div>
        </div>
      )}

      {/* TAB 3: SIKLUS KLIEN AKTIF & SAPA ULANG 90H */}
      {activeTab === "siklus_klien" && (
        <div key="tab-siklus-klien" data-tab-panel className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs animate-sales-soft-fade">
          <div className="border-b border-border bg-surface2/40 px-5 py-3.5">
            <h2 className="text-sm font-extrabold text-ink">
              {t(
                "sales_cycle_tab_title",
                "Siklus Pendampingan Klien Aktif (Existing Client) & Jadwal Sapa Ulang (Loss Client / Nurture)"
              )}
            </h2>
            <p className="text-xs text-sub">
              {t(
                "sales_cycle_tab_subtitle",
                "Menjaga retensi klien lewat jadwal check-in 30 hari, penawaran upsell 60 hari, pengingat perpanjangan kontrak H-90/H-60/H-30, serta hubungi ulang deal batal setelah 90 hari."
              )}
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-surface2/60 text-[11px] font-bold tracking-wider text-sub uppercase">
                  <SortableTh label={t("sales_cycle_col_client", "Klien & Status")} sortKey="client" sort={cycleSort} onSort={setCycleSort} className="px-4 py-3" />
                  <SortableTh label={t("sales_cycle_col_30d", "Jadwal Sapa Rutin (30 Hari)")} sortKey="d30" sort={cycleSort} onSort={setCycleSort} className="px-4 py-3" />
                  <SortableTh label={t("sales_cycle_col_60d", "Jadwal Tanya Upsell (60 Hari)")} sortKey="d60" sort={cycleSort} onSort={setCycleSort} className="px-4 py-3" />
                  <SortableTh label={t("sales_cycle_col_end", "Akhir Kontrak / Sapa Ulang 90H")} sortKey="end" sort={cycleSort} onSort={setCycleSort} className="px-4 py-3" />
                  <SortableTh label={t("sales_cycle_col_notes", "Peluang Upsell / Alasan Batal")} sortKey="notes" sort={cycleSort} onSort={setCycleSort} className="px-4 py-3" />
                  <th className="px-4 py-3 text-right">{t("sales_cycle_col_action", "Aksi Cepat")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {paginatedCycleDeals.map((d) => (
                  <SalesClientCycleRow
                    key={d.id}
                    deal={d}
                    localizedStageMap={localizedStageMap}
                    fallbackStage={localizedStages[0]}
                    defaultSenderName={defaultSenderName}
                    isCreatingFollowupTask={creatingTaskForDealId === `${d.id}:followup`}
                    onSelectDeal={handleSelectDeal}
                    onCreateTask={handleOneClickCreateTask}
                    t={t}
                  />
                ))}
              </tbody>
            </table>
          </div>
          <SalesTablePagination
            totalItems={activeClientCycleDeals.length}
            renderedCount={paginatedCycleDeals.length}
            page={cyclePage}
            pageSize={pageSize}
            onPageChange={setCyclePage}
            onPageSizeChange={handlePageSizeChange}
            onExpandAllCap={handleExpandAllViewCap}
            t={t}
          />
        </div>
      )}
      </div>

      {/* Deal Detail / Edit Drawer (Sheet Portal) */}
      <SalesDealDrawer
        open={Boolean(selectedDeal) || createDrawerOpen}
        deal={createDrawerOpen ? null : selectedDeal}
        initialTab={selectedDealInitialTab}
        directory={directory}
        pipelineId={activePipelineId}
        accessiblePipelines={effectivePipelines}
        canManageSettings={canManagePipelines}
        customBottlenecks={overview?.settings?.custom_bottlenecks || []}
        onCustomBottlenecksChanged={(nextCustom) => {
          updateOverviewState((prev) =>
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
        canDelete={Boolean(
          overview?.can_manage_settings ||
            (selectedDeal &&
              (selectedDeal.sales_owner_id === me?.user_id ||
                selectedDeal.created_by === me?.user_id))
        )}
        onClose={() => {
          setSelectedDealId(null);
          setSelectedDealInitialTab("utama");
          setCreateDrawerOpen(false);
        }}
        onSaved={(savedDeal) => {
          if (savedDeal?.id) {
            const belongsHere = (savedDeal.pipeline_id || "default") === activePipelineId;
            updateOverviewState((prev) => {
              if (!prev || !Array.isArray(prev.deals)) return prev;
              const exists = prev.deals.some((d) => d.id === savedDeal.id);
              const nextDeals = belongsHere
                ? exists
                  ? prev.deals.map((d) => (d.id === savedDeal.id ? { ...d, ...savedDeal } : d))
                  : [savedDeal, ...prev.deals]
                : prev.deals.filter((d) => d.id !== savedDeal.id);
              return { ...prev, deals: nextDeals };
            });
            if (!belongsHere && selectedDealId === savedDeal.id) {
              setSelectedDealId(null);
            }
          }
          clearCachedSalesOverview(currentUserId, activePipelineId);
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
                trash_count: Number(prev.trash_count || 0) + 1,
              };
            });
          }
          setTrashRefreshNonce((n) => n + 1);
          clearCachedSalesOverview(currentUserId, activePipelineId);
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
        pipelineId={activePipelineId}
        onClose={() => setSettingsOpen(false)}
        onSaved={(nextSettings) => {
          if (nextSettings) {
            updateOverviewState((prev) => (prev ? { ...prev, settings: nextSettings } : prev));
          }
          loadOverview({ silent: true, bypassCache: true });
        }}
        onRunRemindersNow={handleRunRemindersNow}
      />

      {/* 1-Click Quick Follow-Up Completion & Next Schedule Modal */}
      <Dialog
        open={Boolean(quickFollowupDeal)}
        onOpenChange={(nextOpen) => !nextOpen && setQuickFollowupDeal(null)}
      >
        <DialogContent className="max-w-lg rounded-2xl border border-border bg-surface p-0 overflow-hidden">
          <DialogHeader className="border-b border-border bg-surface2/40 px-5 py-4 text-left">
            <div className="flex items-center gap-2 pr-8">
              <span className="inline-flex h-6 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 text-[11px] font-bold text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {t("sales_qf_badge", "Catat Hasil & Jadwalkan Lanjut")}
              </span>
              {quickFollowupDeal?.primary_task_key && (
                <span className="rounded-md border border-brand/25 bg-brand/10 px-2 py-0.5 text-[11px] font-bold text-brand">
                  {t("sales_qf_sync_prefix", "Sinkron")} {quickFollowupDeal.primary_task_key}
                </span>
              )}
            </div>
            <DialogTitle className="mt-1.5 text-base font-extrabold text-ink">
              {quickFollowupDeal?.company_name || t("sales_qf_default_title", "Follow-Up Klien")}
            </DialogTitle>
            <DialogDescription className="text-xs text-sub">
              {t("sales_qf_prev_agenda", "Agenda sebelumnya:")}{" "}
              <strong className="text-ink">
                {quickFollowupDeal?.next_action ||
                  t("sales_qf_prev_agenda_fallback", "Follow-up proses berjalan")}
              </strong>
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveQuickFollowup} className="space-y-4 px-5 py-4">
            {/* 1. Hasil Follow-Up Saat Ini + Quick Chips */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-ink">
                {t("sales_qf_sec1_label", "1. Hasil Follow-Up yang Baru Selesai")}{" "}
                <span className="text-rose-500">*</span>
              </label>
              <div className="flex flex-wrap gap-1.5">
                {quickOutcomes.map((item) => (
                  <button
                    key={item.key || item.label}
                    type="button"
                    onClick={() =>
                      setQuickFollowupForm((prev) => ({
                        ...prev,
                        outcome_note: item.outcome,
                        next_action: prev.next_action || item.suggestedNext,
                        next_action_date: addDaysIsoDate(item.addDays),
                      }))
                    }
                    className="rounded-lg border border-border bg-surface2/70 px-2.5 py-1 text-[11px] font-semibold text-sub transition hover:border-brand/40 hover:bg-brand/10 hover:text-brand cursor-pointer text-left"
                  >
                    + {item.label}
                  </button>
                ))}
              </div>
              <SmartTextarea
                rows={2}
                required
                value={quickFollowupForm.outcome_note}
                onChangeText={(val) =>
                  setQuickFollowupForm((prev) => ({ ...prev, outcome_note: val }))
                }
                placeholder={t(
                  "sales_qf_outcome_placeholder",
                  "Tulis singkat hasil komunikasi dengan PIC klien..."
                )}
                className="w-full rounded-xl border border-border bg-surface p-2.5 text-xs font-medium text-ink outline-none transition focus:border-brand"
              />
            </div>

            {/* 2. Rencana Follow-Up Berikutnya & Target Tanggal */}
            <div className="space-y-2.5 rounded-xl border border-border bg-surface2/30 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <label className="text-xs font-bold text-ink">
                  {t("sales_qf_sec2_label", "2. Langkah Follow-Up Berikutnya (Next Action)")}{" "}
                  <span className="text-rose-500">*</span>
                </label>
                <div className="flex flex-wrap items-center gap-1">
                  {followupPresets.slice(1, 7).map((preset) => {
                    const iso = addDaysIsoDate(preset.addDays);
                    const active = quickFollowupForm.next_action_date === iso;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          setQuickFollowupForm((prev) => ({ ...prev, next_action_date: iso }))
                        }
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition cursor-pointer ${
                          active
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

              <input
                type="text"
                required
                value={quickFollowupForm.next_action}
                onChange={(e) =>
                  setQuickFollowupForm((prev) => ({ ...prev, next_action: e.target.value }))
                }
                placeholder={t(
                  "sales_qf_next_placeholder",
                  "Contoh: Follow up hasil review draf PKS & jadwalkan tanda tangan"
                )}
                className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink outline-none transition focus:border-brand"
              />

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-sub">
                    {t("sales_qf_target_date", "Target Tanggal Follow-Up")}
                  </label>
                  <DatePicker
                    value={quickFollowupForm.next_action_date}
                    onChange={(v) =>
                      setQuickFollowupForm((prev) => ({ ...prev, next_action_date: v }))
                    }
                    className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-sub">
                    {t("sales_qf_pipeline_stage", "Proses Pipeline")}
                  </label>
                  <AppSelect
                    value={quickFollowupForm.next_stage}
                    onValueChange={(v) =>
                      setQuickFollowupForm((prev) => ({ ...prev, next_stage: v }))
                    }
                    className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-ink"
                    options={localizedStages.map((s) => ({
                      value: s.key,
                      label: `${s.order}. ${s.label}`,
                    }))}
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={() => setQuickFollowupDeal(null)}
                className="inline-flex h-9 items-center justify-center rounded-xl border border-border bg-surface px-4 text-xs font-bold text-sub transition hover:bg-surface2 hover:text-ink cursor-pointer"
              >
                {t("common_cancel", "Batal")}
              </button>
              <button
                type="submit"
                disabled={savingQuickFollowup}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white shadow-xs transition hover:bg-brand/90 disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {savingQuickFollowup
                  ? t("common_saving", "Menyimpan...")
                  : t("sales_qf_btn_save", "Simpan & Sinkronkan Card Tugas")}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Sales Pipeline Trash Modal */}
      <SalesTrashModal
        open={trashModalOpen}
        onClose={() => setTrashModalOpen(false)}
        me={me}
        pipelineId={activePipelineId}
        refreshNonce={trashRefreshNonce}
        onTrashCountChange={handleTrashCountChange}
        onRestored={() => {
          clearCachedSalesOverview(currentUserId, activePipelineId);
          loadOverview({ silent: true, bypassCache: true });
          reloadTasks?.();
        }}
        onPermanentlyDeleted={() => {
          clearCachedSalesOverview(currentUserId, activePipelineId);
          loadOverview({ silent: true, bypassCache: true });
          reloadTasks?.();
        }}
      />

      {/* Sales Daily Task Modal */}
      <SalesDailyTaskModal
        open={dailyTaskModalOpen}
        onOpenChange={setDailyTaskModalOpen}
        deals={overview?.deals || []}
        users={users || []}
        currentUser={me}
        pipelineId={activePipelineId}
        defaultRecipientIds={overview?.settings?.auto_report_schedule?.recipient_ids || []}
        t={t}
        onCreated={() => {
          loadOverview({ silent: true, bypassCache: true });
        }}
      />

      {/* Sales Pipeline Import Dialog */}
      <Dialog
        open={importModalOpen}
        onOpenChange={(open) => {
          setImportModalOpen(open);
          if (!open) resetImportModal();
        }}
      >
        <DialogContent className="sm:max-w-lg rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-ink">
              <Upload className="h-4 w-4 text-brand shrink-0" />
              <span>{t("sales_import_modal_title", "Import Data Sales Pipeline")}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-sub">
              {t(
                "sales_import_modal_desc",
                "Unggah file Excel (.xlsx) atau CSV (.csv) hasil export Sales Pipeline untuk menambah atau memperbarui daftar deal."
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-ink">
                {t("sales_import_mode_label", "Penanganan Perusahaan yang Sudah Ada")}
              </label>
              <AppSelect
                value={importMode}
                onValueChange={setImportMode}
                className="h-9 w-full rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink"
                data-testid="sales-import-mode-select"
                options={[
                  {
                    value: "upsert",
                    label: t(
                      "sales_import_mode_upsert",
                      "Perbarui deal yang sudah ada & tambahkan yang baru"
                    ),
                  },
                  {
                    value: "skip_duplicates",
                    label: t(
                      "sales_import_mode_skip",
                      "Lewati perusahaan yang sudah ada, tambahkan yang baru saja"
                    ),
                  },
                  {
                    value: "create_new",
                    label: t(
                      "sales_import_mode_create",
                      "Selalu buat deal baru untuk semua baris"
                    ),
                  },
                ]}
              />
            </div>

            <div>
              <input
                ref={importInputRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                className="hidden"
                data-testid="sales-import-file-input"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleSelectImportFile(file);
                }}
              />
              <div
                role="button"
                tabIndex={0}
                onClick={() => importInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    importInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setImportDragActive(true);
                }}
                onDragLeave={() => setImportDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setImportDragActive(false);
                  const file = e.dataTransfer?.files?.[0];
                  if (file) handleSelectImportFile(file);
                }}
                className={`flex flex-col items-center justify-center rounded-2xl border border-dashed px-4 py-6 text-center transition cursor-pointer ${
                  importDragActive
                    ? "border-brand bg-brand/5"
                    : "border-border bg-surface2/50 hover:border-brand/50 hover:bg-surface2"
                }`}
              >
                <FileSpreadsheet className="h-7 w-7 text-brand mb-2" />
                <p className="text-xs font-semibold text-ink">
                  {importParsing
                    ? t("sales_import_parsing", "Membaca file...")
                    : importPreview
                      ? importPreview.fileName
                      : t("sales_import_drop_title", "Klik untuk pilih file atau tarik file ke sini")}
                </p>
                <p className="mt-1 text-[11px] text-sub">
                  {t(
                    "sales_import_drop_hint",
                    "Mendukung .xlsx, .xls, dan .csv (pemisah koma atau titik koma)"
                  )}
                </p>
              </div>
            </div>

            {importError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/75 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                {importError}
              </div>
            )}

            {importPreview && (
              <div className="rounded-xl border border-border bg-surface2/60 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-ink">
                    {t("sales_import_preview_ready", "Ringkasan Data Siap Impor")}
                  </span>
                  <div className="flex items-center gap-2 tabular-nums">
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      {importPreview.validRows} {t("sales_import_valid_unit", "baris valid")}
                    </span>
                    {importPreview.skippedRows > 0 && (
                      <span className="text-sub">
                        · {importPreview.skippedRows} {t("sales_import_skipped_unit", "baris kosong dilewati")}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        resetImportModal();
                      }}
                      className="rounded-md p-0.5 text-sub hover:bg-surface hover:text-ink cursor-pointer"
                      title={t("common_reset", "Reset")}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="divide-y divide-border/70 rounded-lg border border-border/70 bg-surface px-2.5 text-[11px]">
                  {importPreview.rows.slice(0, 3).map((r, idx) => (
                    <div key={`${r.company_name}-${idx}`} className="flex items-center justify-between gap-2 py-1.5">
                      <span className="font-semibold text-ink truncate">{r.company_name}</span>
                      <span className="shrink-0 text-sub tabular-nums">
                        {getLocalizedStageLabel(r.stage, t)} · {formatCompactIdr(r.deal_value || 0)}
                      </span>
                    </div>
                  ))}
                  {importPreview.rows.length > 3 && (
                    <div className="py-1.5 text-center text-sub tabular-nums">
                      +{importPreview.rows.length - 3} {t("sales_import_more_rows", "perusahaan lainnya")}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="rounded-xl bg-surface2/70 px-3 py-2.5 text-[11px] text-sub space-y-1">
              <p className="font-semibold text-ink">
                {t("sales_import_cols_title", "Kolom hasil export yang otomatis dikenali:")}
              </p>
              <p className="leading-relaxed">
                Perusahaan (wajib), PIC Klien, WhatsApp PIC, Email PIC, PIC Sales, Produk Diminati, Nilai Deal (IDR), Proses Pipeline, Rencana Follow-Up, Tanggal Follow-Up, Hambatan, Status/Versi NDA & PKS, Nomor/Status/Jatuh Tempo Invoice, Catatan Terakhir.
              </p>
            </div>
          </div>

          <DialogFooter className="gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setImportModalOpen(false);
                resetImportModal();
              }}
              className="inline-flex h-9 items-center justify-center rounded-full border border-border bg-surface px-4 text-xs font-semibold text-ink transition hover:bg-surface2 cursor-pointer"
            >
              {t("common_cancel", "Batal")}
            </button>
            <button
              type="button"
              disabled={!importPreview?.validRows || importSubmitting || importParsing}
              onClick={handleConfirmImport}
              data-testid="sales-confirm-import-btn"
              className="btn-accent inline-flex h-9 items-center justify-center gap-1.5 rounded-full px-5 text-xs font-bold shadow-xs disabled:opacity-50 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5 shrink-0" />
              <span>
                {importSubmitting
                  ? t("sales_import_submitting", "Mengimpor...")
                  : importPreview?.validRows
                    ? `${t("sales_btn_import", "Import")} (${importPreview.validRows})`
                    : t("sales_btn_import", "Import")}
              </span>
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      </div>
      )}

      <SalesPipelineManagerModal
        open={pipelineManagerOpen}
        onOpenChange={setPipelineManagerOpen}
        pipelines={overview?.all_pipelines || salesPipelines}
        users={directory.length > 0 ? directory : users}
        activePipelineId={activePipelineId}
        onSelectPipeline={(nextId) => handleSelectActivePipeline(nextId)}
        onUpdated={() => {
          clearCachedSalesOverview(currentUserId);
          reloadWs?.();
          loadOverview({ silent: true, bypassCache: true });
        }}
      />
    </>
  );
}
