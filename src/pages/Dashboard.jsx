import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { id as localeId } from "date-fns/locale/id";
import {
  CheckSquare,
  Clock,
  Video,
  ChevronRight,
  Plus,
  CalendarDays,
  CheckCircle2,
  Image,
  ExternalLink,
  BarChart3,
  TrendingUp,
  SlidersHorizontal,
  Eye,
  EyeOff,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  LayoutGrid,
  Columns,
  Maximize2,
  Check,
  Move,
  FolderKanban,
  ShieldCheck,
  Pin,
  Pencil,
  StickyNote,
  AlertTriangle,
  Instagram,
  ArrowUp,
  ArrowDown,
  Briefcase,
  Sparkles
} from "lucide-react";
import StickyNotesWidget from "../components/StickyNotesWidget";
import InstagramTrackerWidget from "../components/InstagramTrackerWidget";
import { toast } from "sonner";
import { useApp } from "../context/AppContext";
import { api, errMsg, fileUrl } from "../lib/api";
import { hasCompletedInitialHydrate } from "../lib/mirrorLite";
import { getRecentBootstrapDashboard, isBootstrapInFlight } from "../lib/bootstrapCaches";
import { scheduleJsonStorageWrite } from "../lib/workspaceCaches";
import { roomStorageKey } from "../lib/roomContext";
import { canAccessSalesPipeline } from "../lib/orgLevels";
import { useSmoothExpandWidth } from "../lib/useSmoothExpandWidth";
import { AvatarStack, AccentButton, GhostButton, ExpandWidthButton } from "../components/common";
import { sanitizeMeetUrl } from "../lib/meetUrl";
import { dedupeMeetingsList } from "../lib/meetingDedupe";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "../components/ui/sheet";
import {
  BOOKING_DASHBOARD_WIDGET_META,
  DEFAULT_SALES_DASHBOARD_LAYOUT,
  SALES_DASHBOARD_WIDGET_META,
  SALES_WIDGET_KEYS,
} from "./dashboard/salesDashboardConfig";
import { playQrappedSound, playSound } from "../lib/sound";
import { useSeasonalTheme } from "../hooks/useSeasonalTheme";
import MonthlyStats from "./dashboard/MonthlyStats";
import SalesDashboardOverview from "./dashboard/SalesDashboardOverview";
import QuarterlyWrappedModal from "./dashboard/QuarterlyWrappedModal";
import { getCachedWrapped, prefetchWrapped } from "../lib/wrappedCache";
import { lazyWithRetry } from "../lib/lazyWithRetry";

const BackgroundEditor = lazyWithRetry(() => import("./settings/BackgroundEditor"), "bg_editor");
const TaskCreate = lazyWithRetry(() => import("./tasks/TaskCreate"), "task_create");
const TaskDetail = lazyWithRetry(() => import("./tasks/TaskDetail"), "task_detail");
const DriveShortcutDialog = lazyWithRetry(() => import("./Directory").then((m) => ({ default: m.DriveShortcutDialog })), "drive_shortcut");
const DriveAccessDialog = lazyWithRetry(() => import("./Directory").then((m) => ({ default: m.DriveAccessDialog })), "drive_access");
const GoogleDriveBrowserDialog = lazyWithRetry(() => import("./Directory").then((m) => ({ default: m.GoogleDriveBrowserDialog })), "drive_browser");

function getLatestCompletedQuarterKeyWib() {
  const shifted = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const year = shifted.getUTCFullYear();
  const q = Math.floor(shifted.getUTCMonth() / 3) + 1;
  const prevYear = q <= 1 ? year - 1 : year;
  const prevQ = q <= 1 ? 4 : q - 1;
  // Data starts from Q4 2026; never auto-prompt for quarters earlier than 2026-Q4
  if (prevYear * 4 + prevQ < 2026 * 4 + 4) return null;
  return `${prevYear}-Q${prevQ}`;
}

function getTodayYmdWib() {
  const shifted = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Q-Recap menu & auto-popup are ONLY visible during the first 10 calendar days
 * of a new quarter in WIB (Jan 1–10, Apr 1–10, Jul 1–10, Oct 1–10),
 * starting once Q4 2026 has completed (Jan 1–10, 2027 onward).
 */
function isQRecapWindowOpenWib() {
  const shifted = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const month = shifted.getUTCMonth() + 1; // 1..12
  const day = shifted.getUTCDate(); // 1..31
  const isFirst10DaysOfQuarter = (month - 1) % 3 === 0 && day >= 1 && day <= 10;
  return isFirst10DaysOfQuarter && Boolean(getLatestCompletedQuarterKeyWib());
}

const VALID_DASH_COLUMNS = ["meetings", "tasks", "messages"];
const VALID_DASH_DENSITIES = new Set(["spacious", "normal", "compact"]);
const VALID_DASH_GRIDS = new Set(["3col", "2col", "focus"]);

const DEFAULT_WIDGET_CONFIG = {
  columns: ["meetings", "tasks", "messages"],
  visible: {
    meetings: true,
    tasks: true,
    messages: true,
    performance: true,
    bottleneck: true,
    personnel: true,
    instagram_tracker: false,
    drive_directory: true
  },
  gridStyle: "3col", // '3col' | '2col' | 'focus'
  density: "spacious", // 'spacious' | 'normal' | 'compact'
  _igDefaultHiddenV1: true
};

function normalizeDashboardLayout(parsed) {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return DEFAULT_WIDGET_CONFIG;
  }
  const rawCols = Array.isArray(parsed.columns) ? parsed.columns : DEFAULT_WIDGET_CONFIG.columns;
  const cleanCols = [];
  for (const col of rawCols) {
    if (VALID_DASH_COLUMNS.includes(col) && !cleanCols.includes(col)) {
      cleanCols.push(col);
    }
  }
  for (const col of VALID_DASH_COLUMNS) {
    if (!cleanCols.includes(col)) cleanCols.push(col);
  }
  const rawVisible = parsed.visible && typeof parsed.visible === "object" && !Array.isArray(parsed.visible) ? parsed.visible : {};
  const mergedVisible = { ...DEFAULT_WIDGET_CONFIG.visible, ...rawVisible };
  if (!parsed._igDefaultHiddenV1) {
    mergedVisible.instagram_tracker = false;
  }
  return {
    ...DEFAULT_WIDGET_CONFIG,
    columns: cleanCols,
    visible: mergedVisible,
    gridStyle: VALID_DASH_GRIDS.has(parsed.gridStyle) ? parsed.gridStyle : DEFAULT_WIDGET_CONFIG.gridStyle,
    density: VALID_DASH_DENSITIES.has(parsed.density) ? parsed.density : DEFAULT_WIDGET_CONFIG.density,
    _igDefaultHiddenV1: true,
  };
}

const getWidgetLabels = (tr) => ({
  meetings: {
    title: tr("dash_meetings_title", "Jadwal Rapat Mendatang"),
    desc: tr("dash_meetings_desc", "Agenda rapat Google Calendar & Google Meet"),
    icon: Video,
    color: "emerald"
  },
  tasks: {
    title: tr("dash_tasks_title", "Tugas Prioritas Hari Ini"),
    desc: tr("dash_tasks_desc", "Checklist tugas operasional & deadline aktif"),
    icon: CheckSquare,
    color: "amber"
  },
  messages: {
    title: tr("dash_messages_title", "Sticky Notes Checklist"),
    desc: tr("dash_messages_desc", "Catatan tempel, checklist progres %, arsip & kirim ke grup"),
    icon: StickyNote,
    color: "amber"
  }
});


import {
  getCachedDriveShortcuts,
  setCachedDriveShortcuts,
  hasShortcutAccess
} from "../data/initialDriveShortcuts";
import { DriveIcon } from "../components/DriveIcon";

export default function Dashboard() {
  const {
    me,
    ws,
    prefs,
    users,
    t: tr,
    subscribe,
    tasks: ctxTasks,
    canAccessSales,
    accessibleSalesPipelines = [],
  } = useApp();
  const seasonalTheme = useSeasonalTheme(me?.join_date);
  const { containerRef, wideLayout, toggleWideLayout } = useSmoothExpandWidth("circle_dashboard_wide_layout");
  const hasSalesAccess = Boolean(ws?.sales_enabled !== false && (canAccessSales || canAccessSalesPipeline(me)));
  // Dashboard Data Caching & Hydration
  const [tasks, setTasks] = useState(() => {
    if (Array.isArray(ctxTasks) && ctxTasks.length > 0) return ctxTasks;
    try {
      const saved =
        localStorage.getItem(roomStorageKey("circle_tasks_cache")) ||
        localStorage.getItem(roomStorageKey("circle_cache_tasks"));
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  useEffect(() => {
    if (Array.isArray(ctxTasks) && (ctxTasks.length > 0 || hasCompletedInitialHydrate())) {
      setTasks(ctxTasks);
    }
  }, [ctxTasks]);
  const meetingsCacheKey = roomStorageKey(`circle_meetings_cache_${me?.user_id || "default"}`);
  const [meetings, setMeetings] = useState(() => {
    const recentBoot = getRecentBootstrapDashboard(me?.user_id);
    if (Array.isArray(recentBoot?.meetings)) return recentBoot.meetings;
    try {
      const uid = me?.user_id || "default";
      const saved =
        localStorage.getItem(roomStorageKey(`circle_meetings_cache_${uid}`)) ||
        localStorage.getItem(roomStorageKey(`circle_cache_meetings_${uid}`)) ||
        localStorage.getItem(roomStorageKey("circle_meetings_cache"));
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });
  const lastBootstrapMeetingsAtRef = useRef(getRecentBootstrapDashboard(me?.user_id)?.at || 0);
  const [driveShortcuts, setDriveShortcuts] = useState(() => {
    const recentBoot = getRecentBootstrapDashboard(me?.user_id);
    if (Array.isArray(recentBoot?.drive_shortcuts)) return recentBoot.drive_shortcuts;
    return getCachedDriveShortcuts();
  });
  const [driveCatFilter, setDriveCatFilter] = useState("ALL");
  const [showAllMobileDrive, setShowAllMobileDrive] = useState(false);
  const [shortcutDialogOpen, setShortcutDialogOpen] = useState(false);
  const [editingShortcut, setEditingShortcut] = useState(null);
  const [accessDialogShortcut, setAccessDialogShortcut] = useState(null);
  const [driveBrowserOpen, setDriveBrowserOpen] = useState(false);

  const [bgOpen, setBgOpen] = useState(false);
  const [layoutOpen, setLayoutOpen] = useState(false);
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [newDealOpen, setNewDealOpen] = useState(false);
  const [dashboardMode, setDashboardMode] = useState(() => (hasSalesAccess ? "sales" : "general"));
  const hasUserSwitchedModeRef = useRef(false);

  useEffect(() => {
    if (!hasSalesAccess) {
      setDashboardMode("general");
    } else if (!hasUserSwitchedModeRef.current) {
      setDashboardMode("sales");
    }
  }, [hasSalesAccess]);

  const isSalesMode = hasSalesAccess && dashboardMode === "sales";
  const [mountedModes, setMountedModes] = useState(() => ({
    sales: hasSalesAccess && dashboardMode === "sales",
    general: !hasSalesAccess || dashboardMode !== "sales",
  }));

  useEffect(() => {
    setMountedModes((prev) => {
      if (isSalesMode && !prev.sales) return { ...prev, sales: true };
      if (!isSalesMode && !prev.general) return { ...prev, general: true };
      return prev;
    });
  }, [isSalesMode]);

  // Mount the alternate hidden mode only when browser is idle so initial render & data hydration are zero-contention
  useEffect(() => {
    if (!hasSalesAccess) return undefined;
    let cancelled = false;
    const mountBoth = () => {
      if (cancelled) return;
      setMountedModes((prev) => (prev.general && prev.sales ? prev : { sales: true, general: true }));
    };
    if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
      const idleId = window.requestIdleCallback(mountBoth, { timeout: 2000 });
      return () => {
        cancelled = true;
        window.cancelIdleCallback(idleId);
      };
    }
    const mountTimer = setTimeout(mountBoth, 1400);
    return () => {
      cancelled = true;
      clearTimeout(mountTimer);
    };
  }, [hasSalesAccess]);
  const salesPipelinePrefKey = roomStorageKey(`circle_dashboard_sales_pipeline_v1_${me?.user_id || "default"}`);
  const [selectedSalesPipelineId, setSelectedSalesPipelineId] = useState(() => {
    try {
      const saved = localStorage.getItem(salesPipelinePrefKey);
      if (saved) return saved;
    } catch {}
    return (Array.isArray(accessibleSalesPipelines) && accessibleSalesPipelines[0]?.id) || "default";
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(salesPipelinePrefKey);
      if (saved) setSelectedSalesPipelineId(saved);
    } catch {}
  }, [salesPipelinePrefKey]);

  const activeSalesPipelineMeta = useMemo(() => {
    const list = Array.isArray(accessibleSalesPipelines) ? accessibleSalesPipelines : [];
    return (
      list.find((p) => p && p.id === selectedSalesPipelineId) ||
      list[0] || { id: "default", pipeline_mode: "b2b" }
    );
  }, [accessibleSalesPipelines, selectedSalesPipelineId]);

  const activeSalesPipelineId = activeSalesPipelineMeta?.id || "default";
  const isB2cSalesMode = activeSalesPipelineMeta?.pipeline_mode === "b2c";

  const handleSelectSalesPipeline = useCallback(
    (nextId) => {
      if (!nextId) return;
      setSelectedSalesPipelineId(nextId);
      setNewDealOpen(false);
      try {
        localStorage.setItem(salesPipelinePrefKey, nextId);
      } catch {}
    },
    [salesPipelinePrefKey]
  );

  const activeSalesPipelineUrl = useMemo(() => {
    if (activeSalesPipelineId && activeSalesPipelineId !== "default") {
      return `/sales?pipeline=${encodeURIComponent(activeSalesPipelineId)}`;
    }
    return "/sales";
  }, [activeSalesPipelineId]);

  const salesLayoutStorageKey = roomStorageKey(`circle_sales_dashboard_layout_v1_${me?.user_id || "default"}`);

  const [salesWidgetLayout, setSalesWidgetLayout] = useState(() => {
    try {
      const saved = localStorage.getItem(salesLayoutStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          ...DEFAULT_SALES_DASHBOARD_LAYOUT,
          ...parsed,
          order: Array.isArray(parsed.order)
            ? [
                ...parsed.order.filter((k) => SALES_WIDGET_KEYS.includes(k)),
                ...SALES_WIDGET_KEYS.filter((k) => !parsed.order.includes(k)),
              ]
            : [...SALES_WIDGET_KEYS],
          visible: { ...DEFAULT_SALES_DASHBOARD_LAYOUT.visible, ...(parsed.visible || {}) },
        };
      }
    } catch {
      // ignore
    }
    return DEFAULT_SALES_DASHBOARD_LAYOUT;
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(salesLayoutStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        setSalesWidgetLayout({
          ...DEFAULT_SALES_DASHBOARD_LAYOUT,
          ...parsed,
          order: Array.isArray(parsed.order)
            ? [
                ...parsed.order.filter((k) => SALES_WIDGET_KEYS.includes(k)),
                ...SALES_WIDGET_KEYS.filter((k) => !parsed.order.includes(k)),
              ]
            : [...SALES_WIDGET_KEYS],
          visible: { ...DEFAULT_SALES_DASHBOARD_LAYOUT.visible, ...(parsed.visible || {}) },
        });
      }
    } catch {
      // ignore
    }
  }, [salesLayoutStorageKey]);

  const updateSalesLayout = (updater) => {
    setSalesWidgetLayout((prev) => {
      const next = typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
      scheduleJsonStorageWrite(salesLayoutStorageKey, next);
      return next;
    });
  };

  const moveSalesWidget = (widgetKey, direction) => {
    playSound("click");
    updateSalesLayout((prev) => {
      const ord = [...(prev.order || SALES_WIDGET_KEYS)];
      const idx = ord.indexOf(widgetKey);
      if (idx === -1) return prev;
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= ord.length) return prev;
      const tmp = ord[idx];
      ord[idx] = ord[targetIdx];
      ord[targetIdx] = tmp;
      return { ...prev, order: ord };
    });
  };

  const toggleSalesWidget = (widgetKey) => {
    playSound("click");
    updateSalesLayout((prev) => ({
      ...prev,
      visible: {
        ...prev.visible,
        [widgetKey]: prev.visible?.[widgetKey] === false,
      },
    }));
  };

  const resetSalesLayout = () => {
    playSound("click");
    updateSalesLayout(DEFAULT_SALES_DASHBOARD_LAYOUT);
    toast.success("Tata letak Dashboard Sales dikembalikan ke standar.");
  };

  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const selectedTaskObj = useMemo(() => {
    if (!selectedTaskId) return null;
    const pool = Array.isArray(tasks) && tasks.length > 0 ? tasks : ctxTasks;
    return (Array.isArray(pool) ? pool.find((x) => x.id === selectedTaskId) : null) || null;
  }, [selectedTaskId, tasks, ctxTasks]);
  const handleCloseTask = useCallback(() => setSelectedTaskId(null), []);
  const navigate = useNavigate();

  // Widget Layout Configuration
  const [widgetLayout, setWidgetLayout] = useState(() => {
    try {
      const storageKey = roomStorageKey("circle_dashboard_layout_v2");
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        const normalized = normalizeDashboardLayout(parsed);
        if (!parsed?._igDefaultHiddenV1) {
          scheduleJsonStorageWrite(storageKey, normalized);
        }
        return normalized;
      }
    } catch {
      // ignore
    }
    return DEFAULT_WIDGET_CONFIG;
  });

  const updateLayout = (updater) => {
    setWidgetLayout((prev) => {
      const rawNext = typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
      const next = { ...rawNext, _igDefaultHiddenV1: true };
      scheduleJsonStorageWrite(roomStorageKey("circle_dashboard_layout_v2"), next);
      return next;
    });
  };

  const moveColumn = (colKey, direction) => {
    playSound("click");
    updateLayout((prev) => {
      const cols = [...prev.columns];
      const idx = cols.indexOf(colKey);
      if (idx === -1) return prev;
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= cols.length) return prev;
      const temp = cols[idx];
      cols[idx] = cols[targetIdx];
      cols[targetIdx] = temp;
      return { ...prev, columns: cols };
    });
  };

  const toggleWidget = (widgetKey) => {
    playSound("click");
    updateLayout((prev) => ({
      ...prev,
      visible: {
        ...prev.visible,
        [widgetKey]: !prev.visible[widgetKey]
      }
    }));
  };

  const resetLayout = () => {
    playSound("click");
    updateLayout(DEFAULT_WIDGET_CONFIG);
    toast.success("Tata letak dikembalikan ke pengaturan default.");
  };

  const ctxTasksRef = useRef(ctxTasks);
  ctxTasksRef.current = ctxTasks;
  const driveShortcutsRef = useRef(driveShortcuts);
  driveShortcutsRef.current = driveShortcuts;

  const [wrappedOpen, setWrappedOpen] = useState(false);
  const [wrappedPrefetchedData, setWrappedPrefetchedData] = useState(() =>
    me?.user_id ? getCachedWrapped(me.user_id, "") : null
  );
  const wrappedAutoCheckedUserRef = useRef(null);

  const markWrappedSeenLocal = useCallback(
    (quarterKey) => {
      if (!quarterKey || !me?.user_id) return;
      try {
        const storageKey = roomStorageKey(`circle_wrapped_seen_v1_${me.user_id}`);
        const prev = JSON.parse(localStorage.getItem(storageKey) || "[]");
        const arr = Array.isArray(prev) ? prev.map(String) : [];
        if (!arr.includes(quarterKey)) {
          arr.push(quarterKey);
          localStorage.setItem(storageKey, JSON.stringify(arr.slice(-24)));
        }
      } catch {}
    },
    [me?.user_id]
  );

  const showQRecapMenu = isQRecapWindowOpenWib();

  // Warm background prefetch strictly scoped to `me.user_id` only during the 10-day quarter-start window
  useEffect(() => {
    const uid = me?.user_id ? String(me.user_id) : "";
    if (!uid || !showQRecapMenu) {
      setWrappedPrefetchedData(null);
      wrappedAutoCheckedUserRef.current = null;
      return;
    }

    const existing = getCachedWrapped(uid, "");
    if (existing) {
      setWrappedPrefetchedData(existing);
    } else {
      setWrappedPrefetchedData(null);
    }

    let cancelled = false;
    const latestKey = getLatestCompletedQuarterKeyWib();
    const serverSeen = Array.isArray(me.seen_wrapped_quarters)
      ? me.seen_wrapped_quarters.map(String)
      : [];
    let localSeen = [];
    try {
      const parsed = JSON.parse(
        localStorage.getItem(roomStorageKey(`circle_wrapped_seen_v1_${uid}`)) || "[]"
      );
      if (Array.isArray(parsed)) localSeen = parsed.map(String);
    } catch {}
    const alreadySeenLatest = Boolean(
      latestKey && (serverSeen.includes(latestKey) || localSeen.includes(latestKey))
    );

    // Prefetch quickly (250ms) so clicking Q-Recap has zero delay
    const prefetchTimer = setTimeout(async () => {
      const data = await prefetchWrapped(uid, "");
      if (cancelled || !data) return;
      setWrappedPrefetchedData(data);

      // Start-of-quarter auto-popup: triggers max 1x/day (WIB) in both General & Sales modes
      // until the user finishes exploring through the final Summary Card slide (Slide 10).
      const targetSeenKey = data?.quarter_meta?.latest_completed_key || latestKey;
      const isCompletedAlready = Boolean(
        !targetSeenKey ||
          alreadySeenLatest ||
          serverSeen.includes(targetSeenKey) ||
          localSeen.includes(targetSeenKey)
      );

      if (
        !isCompletedAlready &&
        data?.should_auto_open &&
        wrappedAutoCheckedUserRef.current !== uid
      ) {
        wrappedAutoCheckedUserRef.current = uid;
        const todayYmd = getTodayYmdWib();
        const dailyPromptKey = roomStorageKey(`circle_wrapped_daily_prompt_v1_${uid}_${targetSeenKey}`);
        let lastPromptedDay = "";
        try {
          lastPromptedDay = String(localStorage.getItem(dailyPromptKey) || "");
        } catch {}

        if (lastPromptedDay !== todayYmd) {
          setTimeout(() => {
            if (!cancelled) {
              try {
                localStorage.setItem(dailyPromptKey, todayYmd);
              } catch {}
              setWrappedOpen(true);
            }
          }, 900);
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(prefetchTimer);
    };
  }, [me?.user_id, me?.seen_wrapped_quarters, markWrappedSeenLocal, showQRecapMenu]);

  const loadData = useCallback(async (force = false) => {
    try {
      const curTasks = ctxTasksRef.current;
      const curDrive = driveShortcutsRef.current;
      const needTasks = force || !Array.isArray(curTasks) || curTasks.length === 0;
      const needDrive = force || !Array.isArray(curDrive) || curDrive.length === 0;
      const [tRes, mRes, dRes] = await Promise.all([
        needTasks ? api.get("/tasks") : Promise.resolve({ data: null }),
        api.get("/meetings").catch(() => ({ data: [] })),
        needDrive ? api.get("/drive-shortcuts").catch(() => ({ data: null })) : Promise.resolve({ data: null })
      ]);

      if (tRes?.data && ((Array.isArray(tRes.data) && tRes.data.length > 0) || hasCompletedInitialHydrate())) {
        setTasks(tRes.data || []);
        scheduleJsonStorageWrite(roomStorageKey("circle_cache_tasks"), tRes.data || []);
      }
      const dedupedMeetings = dedupeMeetingsList(Array.isArray(mRes.data) ? mRes.data : [], { currentUid: me?.user_id });
      setMeetings(dedupedMeetings);
      if (Array.isArray(dRes.data)) {
        setDriveShortcuts(dRes.data);
        setCachedDriveShortcuts(dRes.data);
      }

      // Update Cache per user
      if (dedupedMeetings.length > 0 || hasCompletedInitialHydrate()) {
        scheduleJsonStorageWrite(meetingsCacheKey, dedupedMeetings);
      }
    } catch (e) {
      console.warn("Failed to load dashboard data:", e);
    }
  }, [meetingsCacheKey, me?.user_id]);

  const prevMeetingsUidRef = useRef(me?.user_id);
  useEffect(() => {
    const uid = me?.user_id || "default";
    if (prevMeetingsUidRef.current !== me?.user_id) {
      prevMeetingsUidRef.current = me?.user_id;
      try {
        const saved =
          localStorage.getItem(roomStorageKey(`circle_meetings_cache_${uid}`)) ||
          localStorage.getItem(roomStorageKey(`circle_cache_meetings_${uid}`));
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) setMeetings(parsed);
        } else {
          setMeetings([]);
        }
      } catch {
        setMeetings([]);
      }
    }
    const recentBoot = getRecentBootstrapDashboard(me?.user_id);
    if (recentBoot) {
      lastBootstrapMeetingsAtRef.current = recentBoot.at;
      if (Array.isArray(recentBoot.meetings)) setMeetings(recentBoot.meetings);
      if (Array.isArray(recentBoot.drive_shortcuts)) setDriveShortcuts(recentBoot.drive_shortcuts);
      return undefined;
    }
    if (Date.now() - lastBootstrapMeetingsAtRef.current < 4000) {
      return undefined;
    }
    if (!isBootstrapInFlight()) {
      loadData();
      return undefined;
    }
    // Coalesce with AppContext /api/bootstrap so Dashboard does not fire duplicate requests
    const timer = setTimeout(() => {
      if (Date.now() - lastBootstrapMeetingsAtRef.current < 4000) return;
      if (getRecentBootstrapDashboard(me?.user_id)) return;
      loadData();
    }, 900);
    return () => clearTimeout(timer);
  }, [me?.user_id, loadData]);

  useEffect(
    () =>
      subscribe((evt) => {
        if (evt.type === "bootstrap:dashboard") {
          lastBootstrapMeetingsAtRef.current = Date.now();
          if (Array.isArray(evt.meetings)) {
            setMeetings(evt.meetings);
            scheduleJsonStorageWrite(meetingsCacheKey, evt.meetings);
          }
          if (Array.isArray(evt.drive_shortcuts)) {
            setDriveShortcuts(evt.drive_shortcuts);
            setCachedDriveShortcuts(evt.drive_shortcuts);
          }
          return;
        }
        if (evt.type === "drive_shortcuts:changed" && Array.isArray(evt.data)) {
          setDriveShortcuts(evt.data);
          setCachedDriveShortcuts(evt.data);
        }
        if (evt.type === "tasks:changed") {
          if (evt.deleted_id) {
            setTasks((prev) => {
              const next = (Array.isArray(prev) ? prev : []).filter((x) => x.id !== evt.deleted_id);
              scheduleJsonStorageWrite(roomStorageKey("circle_cache_tasks"), next);
              return next;
            });
          } else if (evt.task?.id) {
            setTasks((prev) => {
              const list = Array.isArray(prev) ? prev : [];
              const exists = list.some((x) => x.id === evt.task.id);
              const next = exists
                ? list.map((x) => (x.id === evt.task.id ? { ...x, ...evt.task } : x))
                : [evt.task, ...list];
              scheduleJsonStorageWrite(roomStorageKey("circle_cache_tasks"), next);
              return next;
            });
          } else {
            api.get("/tasks").then((r) => {
              if (Array.isArray(r.data)) {
                setTasks(r.data);
                scheduleJsonStorageWrite(roomStorageKey("circle_cache_tasks"), r.data);
              }
            }).catch(() => {});
          }
        }
        if (evt.type === "tasks:deleted" && evt.id) {
          setTasks((prev) => {
            const next = (Array.isArray(prev) ? prev : []).filter((x) => x.id !== evt.id);
            scheduleJsonStorageWrite(roomStorageKey("circle_cache_tasks"), next);
            scheduleJsonStorageWrite(roomStorageKey("circle_tasks_cache"), next);
            return next;
          });
        }
        if (evt.type === "meeting:new" && evt.data) {
          const m = evt.data;
          const myUid = me?.user_id;
          const myEmail = (me?.email || "").toLowerCase();
          const isMine =
            !m.owner_user_id ||
            m.owner_user_id === myUid ||
            m.created_by === myUid ||
            (Array.isArray(m.attendee_ids) && m.attendee_ids.includes(myUid)) ||
            (myEmail && Array.isArray(m.attendee_emails) && m.attendee_emails.some((e) => String(e).toLowerCase() === myEmail));
          if (!isMine) return;
          setMeetings((prev) => {
            const list = Array.isArray(prev) ? prev : [];
            const next = dedupeMeetingsList([...list, evt.data], { currentUid: myUid });
            scheduleJsonStorageWrite(meetingsCacheKey, next);
            return next;
          });
        }
        if (evt.type === "meeting:update" && evt.data) {
          setMeetings((prev) => {
            const list = Array.isArray(prev) ? prev : [];
            const next = dedupeMeetingsList(
              list.map((m) => (m.id === evt.data.id ? { ...m, ...evt.data } : m)),
              { currentUid: me?.user_id }
            );
            scheduleJsonStorageWrite(meetingsCacheKey, next);
            return next;
          });
        }
        if (evt.type === "meeting:delete" && evt.id) {
          setMeetings((prev) => {
            const list = Array.isArray(prev) ? prev : [];
            const deletedSet = new Set([String(evt.id), ...(Array.isArray(evt.deleted_ids) ? evt.deleted_ids.map(String) : [])]);
            const next = list.filter((m) => m && !deletedSet.has(String(m.id)));
            scheduleJsonStorageWrite(meetingsCacheKey, next);
            return next;
          });
        }
        if (evt.type === "meetings:synced" && Array.isArray(evt.data)) {
          if (evt.user_id && me?.user_id && evt.user_id !== me.user_id) return;
          const next = dedupeMeetingsList(evt.data, { currentUid: me?.user_id });
          setMeetings(next);
          scheduleJsonStorageWrite(meetingsCacheKey, next);
        }
      }),
    [subscribe, me?.user_id, me?.email, meetingsCacheKey]
  );

  const humanUsers = useMemo(
    () => (users || []).filter((u) => !u.is_bot && u.role !== "assistant" && u.user_id !== "user_circle_assistant"),
    [users]
  );
  const usersByEmail = useMemo(() => {
    const map = new Map();
    for (const u of Array.isArray(users) ? users : []) {
      if (!u?.user_id) continue;
      for (const rawEm of [u.email, u.google_email, u.work_email, u.alt_email]) {
        const em = String(rawEm || "").trim().toLowerCase();
        if (em) map.set(em, u.user_id);
      }
    }
    return map;
  }, [users]);
  const divisionsList = useMemo(
    () => [...new Set(humanUsers.map((u) => u.department || "Lainnya"))].sort(),
    [humanUsers]
  );

  // Strictly filter shortcuts on Dashboard so ONLY shortcuts the current user has access to are shown
  const accessibleDashboardShortcuts = useMemo(
    () =>
      (Array.isArray(driveShortcuts) ? driveShortcuts : [])
        .filter((s) => s && s.show_on_dashboard !== false && hasShortcutAccess(s, me))
        .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned)),
    [driveShortcuts, me]
  );

  const dashboardDriveCategories = useMemo(
    () => ["ALL", ...new Set(accessibleDashboardShortcuts.map((s) => s.category || "General"))],
    [accessibleDashboardShortcuts]
  );

  const displayedDriveShortcuts = useMemo(
    () =>
      accessibleDashboardShortcuts.filter(
        (s) => driveCatFilter === "ALL" || (s.category || "General") === driveCatFilter
      ),
    [accessibleDashboardShortcuts, driveCatFilter]
  );

  const handleSaveDashboardShortcut = (payload) => {
    const exists = driveShortcuts.some((s) => s.id === payload.id);
    let next;
    if (exists) {
      const updated = { ...payload, updated_at: new Date().toISOString() };
      next = driveShortcuts.map((s) => (s.id === payload.id ? updated : s));
      api.patch(`/drive-shortcuts/${payload.id}`, updated).catch((e) => toast.error(errMsg(e)));
      toast.success(`Shortcut "${payload.name}" berhasil diperbarui`);
    } else {
      const created = {
        ...payload,
        id: `drv_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        created_by: me?.user_id || "user_admin1",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      next = [created, ...driveShortcuts];
      api.post("/drive-shortcuts", created).catch((e) => toast.error(errMsg(e)));
      toast.success(`Shortcut folder "${created.name}" berhasil ditambahkan`);
    }
    setDriveShortcuts(next);
    setCachedDriveShortcuts(next);
  };

  const handleSaveDashboardAccess = (shortcutId, patch) => {
    setDriveShortcuts((prev) => {
      const next = prev.map((s) =>
        s.id === shortcutId ? { ...s, ...patch, updated_at: new Date().toISOString() } : s
      );
      setCachedDriveShortcuts(next);
      return next;
    });
    toast.success("Akses member folder berhasil diperbarui");
    api.patch(`/drive-shortcuts/${shortcutId}`, patch).catch((e) => toast.error(errMsg(e)));
  };

  const toggleTaskDone = (t, e) => {
    e.stopPropagation();
    const isDone = t.status === "done";
    const approvalCount = (t.approvals?.approved_by || t.approval?.approved_by || []).length;
    if (isDone && approvalCount >= 2) {
      toast.error("Tugas sudah 2/2 Approved (100%) dan terkunci saklek di Done.");
      return;
    }
    const nextStatus = isDone ? "in_progress" : "done";
    if (!isDone) {
      playSound("task_done");
    } else {
      playSound("click");
    }
    setTasks((prev) => {
      const next = prev.map((item) => (item.id === t.id ? { ...item, status: nextStatus, progress: !isDone ? 100 : 50 } : item));
      scheduleJsonStorageWrite(roomStorageKey("circle_cache_tasks"), next);
      scheduleJsonStorageWrite(roomStorageKey("circle_tasks_cache"), next);
      return next;
    });
    toast.success(isDone ? `Tugas dikembalikan ke In Progress` : `Tugas selesai! (100%)`);
    api.patch(`/tasks/${t.id}`, { status: nextStatus }).catch((err) => {
      toast.error(errMsg(err));
      loadData(true);
    });
  };

  const hour = new Date().getHours();
  const greet = hour < 12
    ? tr("dash_greeting_morning", "Selamat Pagi")
    : hour < 17
    ? tr("dash_greeting_afternoon", "Selamat Siang")
    : hour < 21
    ? tr("dash_greeting_evening", "Selamat Sore")
    : tr("dash_greeting_night", "Selamat Malam");

  // Data for Column 1: Meetings (strictly deduplicate, filter, and sort the 3 nearest upcoming meetings)
  const displayMeetings = useMemo(() => {
    const nowDate = new Date();
    const todayIsoStr = format(nowDate, "yyyy-MM-dd");
    const nowHhMmStr = format(nowDate, "HH:mm");
    return dedupeMeetingsList(Array.isArray(meetings) ? meetings : [], { currentUid: me?.user_id })
      .filter((m) => {
        if (!m || !m.date) return false;
        const mDate = String(m.date).slice(0, 10);
        if (mDate > todayIsoStr) return true;
        if (mDate === todayIsoStr) {
          const endT = String(m.end_time || m.start_time || "23:59").slice(0, 5);
          return endT >= nowHhMmStr;
        }
        return false;
      })
      .sort((a, b) => {
        const da = `${String(a.date || "").slice(0, 10)}T${String(a.start_time || "00:00").slice(0, 5)}`;
        const db = `${String(b.date || "").slice(0, 10)}T${String(b.start_time || "00:00").slice(0, 5)}`;
        return da.localeCompare(db);
      })
      .slice(0, 3);
  }, [meetings, me?.user_id]);

  // Data for Column 2: Today's Priority Tasks (active non-archived tasks sorted by closest deadline)
  const todayTasks = useMemo(
    () =>
      (tasks || [])
        .filter((t) => t && !t.archived && t.status !== "done")
        .sort((a, b) => new Date(a.deadline || "9999-12-31").getTime() - new Date(b.deadline || "9999-12-31").getTime())
        .slice(0, 3),
    [tasks]
  );

  // Density Spacing Presets (Responsive mobile-first padding + spacious desktop)
  const densityStyles = {
    spacious: {
      outer: "space-y-5 sm:space-y-8 px-3.5 py-4 sm:px-6 sm:py-6 lg:px-10 lg:py-10",
      gridGap: "gap-5 sm:gap-8",
      cardPadding: "p-4 sm:p-7 lg:p-8",
      cardHeader: "pb-3.5 sm:pb-5 mb-3.5 sm:mb-5",
      itemSpacing: "space-y-3 sm:space-y-4",
      itemPadding: "p-3.5 sm:p-5",
      footerMargin: "mt-5 sm:mt-7 pt-4 sm:pt-5"
    },
    normal: {
      outer: "space-y-5 sm:space-y-7 px-3.5 py-4 sm:px-6 sm:py-6 lg:px-10 lg:py-10",
      gridGap: "gap-4 sm:gap-6",
      cardPadding: "p-4 sm:p-6 lg:p-7",
      cardHeader: "pb-3.5 sm:pb-5 mb-3.5 sm:mb-4",
      itemSpacing: "space-y-3 sm:space-y-3.5",
      itemPadding: "p-3.5 sm:p-4",
      footerMargin: "mt-4 sm:mt-6 pt-3.5 sm:pt-4"
    },
    compact: {
      outer: "space-y-4 sm:space-y-6 px-3.5 py-4 sm:px-6 sm:py-6 lg:px-10 lg:py-10",
      gridGap: "gap-4 sm:gap-5",
      cardPadding: "p-4 sm:p-5",
      cardHeader: "pb-3 sm:pb-4 mb-3",
      itemSpacing: "space-y-2.5",
      itemPadding: "p-3 sm:p-3.5",
      footerMargin: "mt-4 sm:mt-5 pt-3 sm:pt-3.5"
    }
  }[widgetLayout.density || "spacious"];

  // Filter visible columns
  const visibleColumns = widgetLayout.columns.filter((c) => widgetLayout.visible[c] !== false);

  // Compute Grid Classes based on count & layout mode
  let gridColsClass = "grid grid-cols-1 gap-6 lg:grid-cols-3";
  if (widgetLayout.gridStyle === "focus" || visibleColumns.length === 1) {
    gridColsClass = "grid grid-cols-1 max-w-4xl mx-auto";
  } else if (widgetLayout.gridStyle === "2col" || visibleColumns.length === 2) {
    gridColsClass = "grid grid-cols-1 md:grid-cols-2";
  } else {
    gridColsClass = "grid grid-cols-1 lg:grid-cols-3";
  }

  // Column Renderer: Upcoming Meetings
  const renderMeetingsColumn = () => (
    <div
      key="meetings"
      className={`flex min-w-0 w-full flex-col justify-between overflow-hidden rounded-2xl sm:rounded-[28px] border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${densityStyles.cardPadding} shadow-[0_4px_24px_rgba(0,0,0,0.03)] hover:shadow-md transition-shadow duration-150`}
    >
      <div className="min-w-0">
        {/* Header */}
        <div className={`flex items-center justify-between gap-2 min-w-0 border-b border-slate-100 dark:border-slate-800 ${densityStyles.cardHeader}`}>
          <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-bold text-emerald-700 dark:text-emerald-300 shadow-xs">
            <Video size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="leading-snug py-0.5">{tr("dash_meetings_title", "Jadwal Rapat Mendatang")}</span>
          </span>
          <Link
            to="/schedule"
            className="inline-flex shrink-0 items-center gap-0.5 text-[11px] sm:text-xs font-bold text-sky-600 hover:text-sky-700 dark:text-sky-400 transition-colors whitespace-nowrap"
          >
            {tr("dash_view_all", "Lihat Semua")} <ChevronRight size={13} />
          </Link>
        </div>

        {/* Cards List */}
        <div className={densityStyles.itemSpacing}>
          {displayMeetings.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-6 text-center rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-dashed">
              <CalendarDays size={24} className="text-sub mb-2 opacity-50" />
              <p className="text-xs font-semibold text-ink">{tr("dash_meetings_empty", "Belum ada jadwal rapat mendatang")}</p>
              <p className="text-[11px] text-sub mt-0.5">{tr("dash_meetings_empty_sub", "Jadwal baru yang akan datang otomatis muncul di sini")}</p>
            </div>
          ) : (
            displayMeetings.map((m) => {
              const resolvedIdSet = new Set(Array.isArray(m.attendee_ids) ? m.attendee_ids.filter(Boolean) : []);
              for (const att of Array.isArray(m.attendees) ? m.attendees : []) {
                if (att?.user_id) resolvedIdSet.add(att.user_id);
                const em = String(att?.email || "").trim().toLowerCase();
                if (em && usersByEmail.has(em)) resolvedIdSet.add(usersByEmail.get(em));
              }
              for (const rawEm of Array.isArray(m.attendee_emails) ? m.attendee_emails : []) {
                const em = String(rawEm || "").trim().toLowerCase();
                if (em && usersByEmail.has(em)) resolvedIdSet.add(usersByEmail.get(em));
              }
              const resolvedIds = Array.from(resolvedIdSet);
              const totalCount = Math.max(
                resolvedIds.length,
                Array.isArray(m.attendees) ? m.attendees.length : 0,
                Array.isArray(m.attendee_emails) ? m.attendee_emails.length : 0,
                1
              );
              const safeMeet = sanitizeMeetUrl(m.meet_link);
              const targetHref = safeMeet || sanitizeMeetUrl(m.html_link);

              return (
                <div
                  key={m.id}
                  className={`group rounded-2xl border border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-800/40 ${densityStyles.itemPadding} transition-colors duration-150 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-white dark:hover:bg-slate-800`}
                >
                  {/* Time pill & Date */}
                  <div className="flex items-center justify-between gap-3 mb-2.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 dark:border-emerald-800/60 bg-emerald-100/70 dark:bg-emerald-950/60 px-3 py-1 text-xs font-bold text-emerald-800 dark:text-emerald-200">
                      <Clock size={11} strokeWidth={2.4} />
                      <span>{m.start_time} — {m.end_time}</span>
                    </span>
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {m.date}
                    </span>
                  </div>

                  {/* Title & Location */}
                  <h4 className="mt-2 text-base font-bold text-ink leading-snug break-words">
                    {m.title}
                  </h4>
                  <p className="mt-1.5 text-xs text-sub leading-relaxed break-words">
                    {m.location || (safeMeet ? "Google Meet" : "Google Calendar")}
                  </p>

                  {/* Footer: Attendees & Join button */}
                  <div className="mt-4 flex items-center justify-between pt-3 border-t border-slate-200/60 dark:border-slate-800/60">
                    <div className="flex items-center gap-2 text-xs font-medium text-sub">
                      <AvatarStack ids={resolvedIds.length > 0 ? resolvedIds : (me?.user_id ? [me.user_id] : [])} max={2} size={22} />
                      <span className="text-slate-600 dark:text-slate-300 font-semibold">
                        {totalCount} {tr("dash_meetings_participants", "peserta")}
                      </span>
                    </div>
                    {targetHref ? (
                      <a
                        href={targetHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-1.5 text-xs font-bold shadow-sm transition-transform duration-150 hover:scale-102 active:scale-98"
                      >
                        <Video size={13} />
                        <span>{safeMeet ? tr("dash_meetings_join", "Gabung") : tr("dash_meetings_open", "Buka")}</span>
                        <ExternalLink size={11} />
                      </a>
                    ) : (
                      <Link
                        to="/schedule"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-1.5 text-xs font-bold shadow-sm transition-transform duration-150 hover:scale-102 active:scale-98"
                      >
                        <Video size={13} />
                        <span>{tr("dash_meetings_join", "Gabung")}</span>
                        <ChevronRight size={12} />
                      </Link>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Bottom Action (Single primary CTA, avoiding redundancy with header link) */}
      <div className={`${densityStyles.footerMargin} border-t border-slate-100 dark:border-slate-800`}>
        <button
          onClick={() => navigate("/schedule")}
          className="flex h-11 sm:h-12 w-full items-center justify-center gap-2 rounded-full border border-slate-200/90 dark:border-slate-700 bg-surface px-4 text-xs sm:text-sm font-bold text-emerald-700 dark:text-emerald-400 hover:border-emerald-400 shadow-xs transition-[transform,border-color] duration-150 hover:scale-[1.01] active:scale-[0.99]"
        >
          <Plus size={15} />
          <span>{tr("dash_new_schedule", "Jadwal Baru")}</span>
        </button>
      </div>
    </div>
  );

  // Column Renderer: Today's Priority Tasks
  const renderTasksColumn = () => (
    <div
      key="tasks"
      className={`flex min-w-0 w-full flex-col justify-between overflow-hidden rounded-2xl sm:rounded-[28px] border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${densityStyles.cardPadding} shadow-[0_4px_24px_rgba(0,0,0,0.03)] hover:shadow-md transition-shadow duration-150`}
    >
      <div className="min-w-0">
        {/* Header */}
        <div className={`flex items-center justify-between gap-2 min-w-0 border-b border-slate-100 dark:border-slate-800 ${densityStyles.cardHeader}`}>
          <span className="inline-flex min-w-0 items-center gap-1.5 sm:gap-2 rounded-full border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 sm:px-3.5 py-1 text-xs font-bold text-amber-700 dark:text-amber-300 shadow-xs">
            <CheckSquare size={14} className="text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="truncate leading-snug py-0.5">{tr("dash_tasks_title", "Tugas Prioritas Hari Ini")}</span>
          </span>
          <Link
            to="/tasks?kanban=1"
            className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-rose-600 hover:text-rose-700 dark:text-rose-400 transition-colors whitespace-nowrap"
          >
            {tr("dash_view_kanban", "Buka Board")} <ChevronRight size={14} />
          </Link>
        </div>

        {/* Tasks List */}
        <div className={densityStyles.itemSpacing}>
          {todayTasks.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-6 text-center rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-dashed">
              <CheckSquare size={24} className="text-sub mb-2 opacity-50" />
              <p className="text-xs font-semibold text-ink">{tr("dash_tasks_empty", "Semua tugas selesai")}</p>
              <p className="text-[11px] text-sub mt-0.5">{tr("dash_tasks_empty_sub", "Belum ada tugas prioritas aktif")}</p>
            </div>
          ) : (
            todayTasks.map((t) => {
            const isDone = t.status === "done";
            const checkpointTotal = t.checkpoints?.length || t.checkpoints_total || 3;
            const checkpointDone = t.checkpoints?.filter((c) => c.done).length ?? (isDone ? checkpointTotal : 0);

            return (
              <div
                key={t.id}
                onClick={() => setSelectedTaskId(t.id)}
                className={`group cursor-pointer rounded-2xl border ${densityStyles.itemPadding} transition-colors duration-150 ${
                  isDone
                    ? "border-emerald-200 bg-emerald-50/30 dark:border-emerald-900/40 dark:bg-emerald-950/20"
                    : "border-slate-100 bg-slate-50/70 hover:border-slate-300 hover:bg-white dark:border-slate-800/80 dark:bg-slate-800/40 dark:hover:bg-slate-800"
                }`}
              >
                {/* Badges + Check toggle */}
                <div className="flex items-center justify-between gap-3 mb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-sky-100 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                      {({ low: tr("common_priority_low", "Rendah"), medium: tr("common_priority_medium", "Sedang"), high: tr("common_priority_high", "Tinggi"), urgent: tr("common_priority_urgent", "Urgent") }[String(t.priority || "medium").toLowerCase()] || t.priority || tr("common_priority_medium", "Sedang"))}
                    </span>
                    <span className="rounded-full bg-purple-100 dark:bg-purple-950/60 border border-purple-200 dark:border-purple-800 px-2.5 py-0.5 text-[10px] font-bold text-purple-700 dark:text-purple-300">
                      {t.label || tr("dash_tasks_general_label", "Umum")}
                    </span>
                  </div>

                  {/* Circular Done Checkbox Button */}
                  <button
                    type="button"
                    onClick={(e) => toggleTaskDone(t, e)}
                    className={`flex h-6 w-6 items-center justify-center rounded-full transition-colors duration-150 ${
                      isDone
                        ? "bg-emerald-500 text-white shadow-xs"
                        : "border-2 border-slate-300 hover:border-emerald-500 dark:border-slate-600"
                    }`}
                    title={isDone ? tr("dash_tasks_mark_undone", "Tandai belum selesai") : tr("dash_tasks_mark_done", "Tandai selesai")}
                  >
                    {isDone && <CheckCircle2 size={16} strokeWidth={2.5} />}
                  </button>
                </div>

                {/* Task Title */}
                <h4
                  className={`text-[15px] font-bold tracking-tight text-ink leading-normal line-clamp-1 group-hover:text-brand transition-colors ${
                    isDone ? "line-through text-slate-400 dark:text-slate-500" : ""
                  }`}
                >
                  {t.title}
                </h4>

                {/* Footer: Deadline & Checklist info */}
                <div className="mt-3.5 flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400 pt-2.5 border-t border-slate-200/50 dark:border-slate-800/60">
                  <span className="flex items-center gap-1.5">
                    <Clock size={12} />
                    <span>Deadline: {t.deadline ? String(t.deadline).slice(0, 10) : tr("dash_tasks_no_deadline", "Tanpa deadline")}</span>
                  </span>
                  <span>
                    {checkpointDone}/{checkpointTotal} Checklist
                  </span>
                </div>
              </div>
            );
          })
          )}
        </div>
      </div>

      {/* Bottom Add Task Button */}
      <div className={`${densityStyles.footerMargin} border-t border-slate-100 dark:border-slate-800`}>
        <button
          onClick={() => setNewTaskOpen(true)}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-slate-200/90 dark:border-slate-700 bg-surface px-4 text-xs sm:text-sm font-bold text-sub hover:text-ink hover:border-slate-400 dark:hover:border-slate-500 shadow-xs transition-[transform,border-color,color] duration-150 hover:scale-[1.01] active:scale-[0.99]"
        >
          <Plus size={15} className="text-rose-500" />
          <span>{tr("dash_add_task_item", "Tugas Baru")}</span>
        </button>
      </div>
    </div>
  );

  // Column Renderer: Sticky Notes Checklist
  const renderMessagesColumn = () => (
    <StickyNotesWidget key="messages" densityStyles={densityStyles} />
  );

  return (
    <div className="relative min-h-full w-full max-w-full min-w-0 overflow-x-clip animate-dashboard-enter" data-testid="dashboard-page">
      <div
        ref={containerRef}
        data-wide={wideLayout ? "true" : "false"}
        className={`relative z-10 expandable-page-container mx-auto w-full min-w-0 ${densityStyles.outer}`}
      >
        {/* Top Header */}
        <div className="flex flex-col gap-3.5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-semibold text-sub" data-testid="dashboard-date">
              {format(new Date(), "EEEE, d MMMM yyyy", { locale: localeId })}
            </p>
            <h1 className="mt-0.5 text-2xl sm:text-4xl font-extrabold tracking-tight text-ink leading-[1.3] pb-0.5 break-words" data-testid="dashboard-greeting">
              {(() => {
                const firstName = typeof me?.name === "string" ? me.name.split(" ")[0] : "";
                return seasonalTheme?.id === "work_anniversary"
                  ? `Happy Work Anniversary${firstName ? `, ${firstName}` : ""}`
                  : `${greet}${firstName ? `, ${firstName}` : ""}`;
              })()}{" "}
              <span aria-hidden="true" title={seasonalTheme?.name || undefined}>
                {seasonalTheme?.emoji || "👋"}
              </span>
            </h1>
            {hasSalesAccess && (
              <div className="mt-2.5 flex w-full sm:inline-flex sm:w-auto items-center gap-1 rounded-full border border-slate-200/80 dark:border-slate-800 bg-surface p-1 shadow-2xs" data-testid="dashboard-mode-switcher">
                <button
                  type="button"
                  onMouseEnter={() => setMountedModes((prev) => (prev.sales ? prev : { ...prev, sales: true }))}
                  onPointerDown={() => setMountedModes((prev) => (prev.sales ? prev : { ...prev, sales: true }))}
                  onClick={() => {
                    playSound("click");
                    hasUserSwitchedModeRef.current = true;
                    setMountedModes((prev) => (prev.sales ? prev : { ...prev, sales: true }));
                    setDashboardMode("sales");
                  }}
                  className={`inline-flex h-8 flex-1 sm:flex-initial justify-center items-center gap-1.5 rounded-full px-3.5 text-xs font-bold whitespace-nowrap transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.98] cursor-pointer ${
                    isSalesMode
                      ? "bg-brand text-white shadow-2xs"
                      : "text-sub hover:text-ink"
                  }`}
                  data-testid="dashboard-mode-sales-btn"
                >
                  <Briefcase size={13} />
                  <span>{tr("sales_mode_sales", "Sales Pipeline")}</span>
                </button>
                <button
                  type="button"
                  onMouseEnter={() => setMountedModes((prev) => (prev.general ? prev : { ...prev, general: true }))}
                  onPointerDown={() => setMountedModes((prev) => (prev.general ? prev : { ...prev, general: true }))}
                  onClick={() => {
                    playSound("click");
                    hasUserSwitchedModeRef.current = true;
                    setMountedModes((prev) => (prev.general ? prev : { ...prev, general: true }));
                    setDashboardMode("general");
                  }}
                  className={`inline-flex h-8 flex-1 sm:flex-initial justify-center items-center gap-1.5 rounded-full px-3.5 text-xs font-bold whitespace-nowrap transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.98] cursor-pointer ${
                    !isSalesMode
                      ? "bg-brand text-white shadow-2xs"
                      : "text-sub hover:text-ink"
                  }`}
                  data-testid="dashboard-mode-general-btn"
                >
                  <LayoutGrid size={13} />
                  <span>{tr("sales_mode_general", "Umum")}</span>
                </button>
              </div>
            )}
          </div>

          {/* Action Buttons in Top Right: 2-Col Mobile, 3/4-Col Tablet, Flex on Desktop */}
          <div className={`grid grid-cols-2 ${showQRecapMenu ? "sm:grid-cols-4" : "sm:grid-cols-3"} lg:flex lg:flex-wrap items-center gap-2 sm:gap-2.5 lg:gap-3 w-full lg:w-auto min-w-0`}>
            {isSalesMode ? (
              <>
                <AccentButton
                  onClick={() => setNewDealOpen(true)}
                  data-testid="dashboard-new-deal-btn"
                  className="col-span-2 sm:col-span-1 h-10 w-full lg:w-auto justify-center"
                >
                  <Plus size={16} />{" "}
                  {isB2cSalesMode
                    ? tr("booking_btn_add", "Tambah Booking")
                    : tr("sales_btn_add_deal", "Tambah Deal")}
                </AccentButton>

                <GhostButton
                  onClick={() => navigate(activeSalesPipelineUrl)}
                  data-testid="dashboard-open-sales-btn"
                  className="h-10 w-full min-w-0 lg:w-auto justify-center text-xs sm:text-sm px-2.5 sm:px-4"
                >
                  <TrendingUp size={15} className="text-brand shrink-0" />
                  <span className="truncate">
                    {isB2cSalesMode
                      ? tr("booking_btn_open", "Buka Booking")
                      : tr("sales_btn_open_pipeline", "Buka Pipeline")}
                  </span>
                </GhostButton>

                <GhostButton
                  onClick={() => {
                    playSound("click");
                    setLayoutOpen(true);
                  }}
                  data-testid="dashboard-customize-layout-btn"
                  className="h-10 w-full min-w-0 lg:w-auto justify-center border-slate-200 dark:border-slate-700 font-semibold text-xs sm:text-sm px-2.5 sm:px-4 shadow-xs hover:border-slate-300 dark:hover:border-slate-600"
                >
                  <SlidersHorizontal size={15} className="text-rose-500 shrink-0" />
                  <span className="truncate">{tr("dash_customize_layout", "Atur Tata Letak")}</span>
                </GhostButton>

                {showQRecapMenu && (
                  <GhostButton
                    onClick={() => {
                      const muted = (() => {
                        try {
                          return localStorage.getItem("qrapped_sfx_muted") === "1";
                        } catch {
                          return false;
                        }
                      })();
                      playQrappedSound("open", { muted });
                      setWrappedOpen(true);
                    }}
                    title="Q-Recap — Kilas Balik Kuartal Personal"
                    data-testid="dashboard-quarterly-wrapped-btn"
                    className="h-10 w-full min-w-0 lg:w-auto justify-center border-brand/30 font-semibold text-xs sm:text-sm px-2.5 sm:px-4 shadow-xs hover:border-brand/60 whitespace-nowrap"
                  >
                    <Sparkles size={15} className="text-brand shrink-0" />
                    <span className="truncate">{tr("dash_q_recap", "Q-Recap")}</span>
                  </GhostButton>
                )}
              </>
            ) : (
              <>
                <AccentButton
                  onClick={() => setNewTaskOpen(true)}
                  data-testid="dashboard-new-task-btn"
                  className="col-span-2 sm:col-span-1 h-10 w-full lg:w-auto justify-center"
                >
                  <Plus size={16} /> {tr("dash_new_task", "Tugas Baru")}
                </AccentButton>

                <GhostButton
                  onClick={() => setBgOpen(true)}
                  data-testid="dashboard-background-btn"
                  className="h-10 w-full min-w-0 lg:w-auto justify-center text-xs sm:text-sm px-2.5 sm:px-4"
                >
                  <Image size={15} className="shrink-0" /> <span className="truncate">{tr("dash_background", "Latar Dashboard")}</span>
                </GhostButton>

                <GhostButton
                  onClick={() => {
                    playSound("click");
                    setLayoutOpen(true);
                  }}
                  data-testid="dashboard-customize-layout-btn"
                  className="h-10 w-full min-w-0 lg:w-auto justify-center border-slate-200 dark:border-slate-700 font-semibold text-xs sm:text-sm px-2.5 sm:px-4 shadow-xs hover:border-slate-300 dark:hover:border-slate-600"
                >
                  <SlidersHorizontal size={15} className="text-rose-500 shrink-0" />
                  <span className="truncate">{tr("dash_customize_layout", "Atur Tata Letak")}</span>
                </GhostButton>

                {showQRecapMenu && (
                  <GhostButton
                    onClick={() => {
                      const muted = (() => {
                        try {
                          return localStorage.getItem("qrapped_sfx_muted") === "1";
                        } catch {
                          return false;
                        }
                      })();
                      playQrappedSound("open", { muted });
                      setWrappedOpen(true);
                    }}
                    title="Q-Recap — Kilas Balik Kuartal Personal"
                    data-testid="dashboard-quarterly-wrapped-btn"
                    className="h-10 w-full min-w-0 lg:w-auto justify-center border-brand/30 font-semibold text-xs sm:text-sm px-2.5 sm:px-4 shadow-xs hover:border-brand/60 whitespace-nowrap"
                  >
                    <Sparkles size={15} className="text-brand shrink-0" />
                    <span className="truncate">{tr("dash_q_recap", "Q-Recap")}</span>
                  </GhostButton>
                )}
              </>
            )}
            <ExpandWidthButton wideLayout={wideLayout} onToggle={toggleWideLayout} />
          </div>
        </div>

        {hasSalesAccess && mountedModes.sales && (
          <div className={isSalesMode ? "block animate-mode-switch" : "hidden"} aria-hidden={!isSalesMode}>
            <SalesDashboardOverview
              layout={salesWidgetLayout}
              createOpen={newDealOpen}
              onCreateOpenChange={setNewDealOpen}
              onResetLayout={resetSalesLayout}
              activePipelineId={activeSalesPipelineId}
              onSelectPipeline={handleSelectSalesPipeline}
            />
          </div>
        )}

        {mountedModes.general && (
        <div className={!isSalesMode ? "space-y-4 sm:space-y-6 animate-mode-switch" : "hidden"} aria-hidden={isSalesMode}>
        {/* ============================================================ */}
        {/* TEAM WORKLOAD & MONTHLY PERFORMANCE SECTION (MOVED TO TOP)   */}
        {/* ============================================================ */}
        {(widgetLayout.visible.performance !== false || widgetLayout.visible.bottleneck !== false || widgetLayout.visible.personnel !== false) && (
          <div className="w-full min-w-0">
            <MonthlyStats
              showPerformance={widgetLayout.visible.performance !== false}
              showBottleneck={widgetLayout.visible.bottleneck !== false}
              showPersonnel={widgetLayout.visible.personnel !== false}
              tasks={tasks}
              onOpenTask={setSelectedTaskId}
            />
          </div>
        )}

        {/* ============================================================ */}
        {/* DYNAMIC 3-COLUMN DASHBOARD LAYOUT (CONFIGURABLE & SPACIOUS)  */}
        {/* ============================================================ */}
        {visibleColumns.length > 0 ? (
          <div className={`${gridColsClass} ${densityStyles.gridGap}`} data-testid="main-3-columns">
            {visibleColumns.map((colKey) => {
              if (colKey === "meetings") return renderMeetingsColumn();
              if (colKey === "tasks") return renderTasksColumn();
              if (colKey === "messages") return renderMessagesColumn();
              return null;
            })}
          </div>
        ) : (
          <div className="rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 p-12 text-center bg-white/50 dark:bg-slate-900/50">
            <LayoutGrid size={32} className="mx-auto text-sub mb-3" />
            <h3 className="font-bold text-ink text-lg">{tr("dash_widgets_hidden_title", "Semua widget utama disembunyikan")}</h3>
            <p className="text-sub text-sm mt-1 max-w-md mx-auto">
              {tr("dash_widgets_hidden_desc", "Anda dapat mengaktifkan kembali widget melalui menu Atur Tata Letak di pojok kanan atas.")}
            </p>
            <button
              onClick={resetLayout}
              className="btn-accent mt-5 px-5 py-2.5 text-sm font-semibold inline-flex items-center gap-2"
            >
              <RotateCcw size={15} /> {tr("dash_widgets_reset_btn", "Reset ke Tampilan Standar")}
            </button>
          </div>
        )}

        {/* ============================================================ */}
        {/* INSTAGRAM LATEST POST TRACKER (LIVE CONTENT MONITOR)         */}
        {/* ============================================================ */}
        {Boolean(widgetLayout.visible.instagram_tracker) && (
          <InstagramTrackerWidget densityStyles={densityStyles} />
        )}

        {/* ============================================================ */}
        {/* DIREKTORI SHORTCUT FOLDER GOOGLE DRIVE (FILTERED BY ACCESS)  */}
        {/* ============================================================ */}
        {widgetLayout.visible.drive_directory !== false && (
          <div
            className={`w-full min-w-0 overflow-hidden rounded-2xl sm:rounded-[28px] border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 ${densityStyles.cardPadding} shadow-[0_4px_24px_rgba(0,0,0,0.03)]`}
            data-testid="dashboard-drive-directory"
          >
            <div className="flex flex-col gap-3.5 sm:gap-4 lg:flex-row lg:items-center lg:justify-between border-b border-slate-100 dark:border-slate-800 pb-4 sm:pb-5 mb-4 sm:mb-5 min-w-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="inline-flex max-w-full min-w-0 items-center gap-1.5 sm:gap-2 rounded-full border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 sm:px-3.5 py-1 text-xs font-bold text-rose-700 dark:text-rose-300">
                    <FolderKanban size={14} className="text-brand shrink-0" />
                    <span className="truncate leading-snug py-0.5">{tr("dash_drive_title", "Direktori Shortcut Google Drive")}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                    <ShieldCheck size={13} /> {tr("dash_drive_your_access", "Akses Anda")} ({accessibleDashboardShortcuts.length})
                  </span>
                </div>
                <p className="mt-1.5 text-xs sm:text-sm text-sub break-words">
                  {tr("dash_drive_subtitle", "Akses cepat ke folder Google Drive sesuai otorisasi akun Anda.")} ({me?.name} · {me?.department || "Management"}).
                </p>
              </div>

              <div className="grid grid-cols-2 lg:flex lg:flex-wrap items-center gap-2 w-full lg:w-auto min-w-0 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setEditingShortcut(null);
                    setShortcutDialogOpen(true);
                  }}
                  className="btn-accent inline-flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-full px-2.5 sm:px-4 text-xs sm:text-sm font-bold text-white shadow-xs"
                  data-testid="dashboard-add-drive-shortcut-btn"
                >
                  <Plus size={15} className="shrink-0" />
                  <span className="truncate">{tr("dash_drive_add", "Tambah Shortcut")}</span>
                </button>
                <Link
                  to="/directory"
                  className="inline-flex h-10 min-w-0 items-center justify-center gap-1 rounded-full border bg-surface px-2.5 sm:px-4 text-xs sm:text-sm font-bold text-sub hover:text-ink transition-colors"
                  data-testid="dashboard-open-directory-link"
                >
                  <span className="truncate">{tr("dash_drive_manage", "Kelola Direktori")}</span>
                  <ChevronRight size={14} className="shrink-0" />
                </Link>
              </div>
            </div>

            {/* Category Filter Pills (single-line scrollable on mobile) */}
            <div className="mb-4 sm:mb-5 flex w-full max-w-full min-w-0 items-center gap-2 overflow-x-auto pb-1 scroll-thin">
              {dashboardDriveCategories.map((cat) => {
                const active = driveCatFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setDriveCatFilter(cat)}
                    className={`h-9 shrink-0 whitespace-nowrap rounded-full px-4 text-xs sm:text-sm font-semibold transition-colors ${
                      active
                        ? "bg-brand text-white shadow-xs"
                        : "border bg-surface text-sub hover:text-ink"
                    }`}
                  >
                    {cat === "ALL" ? tr("dash_drive_all_my_folders", "Semua Folder Akses Saya") : cat}
                  </button>
                );
              })}
            </div>

            {displayedDriveShortcuts.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed bg-slate-50/70 dark:bg-slate-800/40 p-8 text-center">
                <FolderKanban size={28} className="text-sub mb-2 opacity-60" />
                <p className="text-sm font-bold text-ink">{tr("dash_drive_empty_title", "Belum ada shortcut folder untuk kategori ini")}</p>
                <p className="text-xs text-sub mt-1 max-w-md">
                  {tr("dash_drive_empty_desc", "Tambahkan shortcut folder Google Drive baru atau atur hak akses member melalui halaman Direktori.")}
                </p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-3.5 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3 min-w-0">
                  {displayedDriveShortcuts.map((s, idx) => {
                    const accentColor = s.color || "#FF5364";
                    const cardStyle = s.card_style || "accent_top";
                    const memberIds =
                      s.access_type === "all"
                        ? humanUsers.map((u) => u.user_id)
                        : Array.from(
                            new Set([
                              ...(Array.isArray(s.allowed_user_ids) ? s.allowed_user_ids : []),
                              ...(s.access_type === "department" && Array.isArray(s.allowed_departments)
                                ? humanUsers
                                    .filter((u) => s.allowed_departments.includes(u.department))
                                    .map((u) => u.user_id)
                                : [])
                            ])
                          );

                    return (
                      <div
                        key={s.id}
                        className={`group relative min-w-0 w-full flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-3.5 sm:p-5 transition-[background-color,border-color,box-shadow] duration-150 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-white dark:hover:bg-slate-800 hover:shadow-sm ${
                          !showAllMobileDrive && idx >= 3 ? "hidden sm:flex" : "flex"
                        }`}
                        style={{
                          borderTopWidth: cardStyle === "accent_top" ? "4px" : undefined,
                          borderTopColor: cardStyle === "accent_top" ? accentColor : undefined,
                          backgroundColor: cardStyle === "soft_tint" ? `${accentColor}08` : undefined
                        }}
                        data-testid={`dashboard-drive-card-${s.id}`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-start justify-between gap-2.5 min-w-0">
                            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                              <div
                                className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-xs transition-transform group-hover:scale-105"
                                style={{ backgroundColor: accentColor }}
                              >
                                <DriveIcon name={s.icon} size={20} />
                              </div>
                              <div className="min-w-0 flex-1">
                                <h4 className="truncate min-w-0 text-sm sm:text-base font-bold text-ink leading-snug py-0.5">{s.name}</h4>
                                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                                  <span className="rounded-full bg-surface2 px-2 py-0.5 font-semibold text-sub">
                                    {s.category || "General"}
                                  </span>
                                  {s.badge && (
                                    <span
                                      className="rounded-full px-2 py-0.5 font-bold"
                                      style={{ backgroundColor: `${accentColor}1A`, color: accentColor }}
                                    >
                                      {s.badge}
                                    </span>
                                  )}
                                  {s.pinned && <Pin size={12} className="text-brand shrink-0 fill-current" title="Disematkan" />}
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setEditingShortcut(s);
                                setShortcutDialogOpen(true);
                              }}
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border bg-surface text-sub hover:text-ink"
                              title="Atur Shortcut"
                            >
                              <Pencil size={13} />
                            </button>
                          </div>

                          <p className="mt-2.5 sm:mt-3 line-clamp-2 text-xs sm:text-sm text-sub leading-relaxed break-words">
                            {s.description || tr("dash_drive_default_desc", "Shortcut folder Google Drive terhubung langsung.")}
                          </p>
                        </div>

                        <div className="mt-3.5 sm:mt-4 pt-3 border-t border-slate-200/60 dark:border-slate-800/60 flex flex-wrap items-center justify-between gap-2 min-w-0">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <AvatarStack ids={memberIds} max={3} size={22} />
                            <button
                              type="button"
                              onClick={() => setAccessDialogShortcut(s)}
                              className="inline-flex min-w-0 items-center gap-1 text-xs font-bold text-sub hover:text-brand transition-colors"
                              title="Atur siapa saja member yang punya akses"
                            >
                              <ShieldCheck size={13} className="text-brand shrink-0" />
                              <span className="truncate">{tr("dash_drive_manage_access", "Atur Akses")} ({memberIds.length})</span>
                            </button>
                          </div>

                          <a
                            href={s.drive_url || "https://drive.google.com"}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn-accent inline-flex h-8 sm:h-9 shrink-0 items-center gap-1.5 rounded-full px-3 sm:px-3.5 text-xs font-bold text-white shadow-xs whitespace-nowrap"
                          >
                            <span>{tr("dash_drive_open", "Buka Folder")}</span>
                            <ExternalLink size={12} />
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {displayedDriveShortcuts.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setShowAllMobileDrive((v) => !v)}
                    className="mt-3.5 sm:hidden w-full rounded-2xl border bg-surface2/60 py-2.5 text-xs font-bold text-sub hover:text-ink transition-colors"
                    data-testid="dashboard-drive-toggle-all"
                  >
                    {showAllMobileDrive ? tr("dash_drive_show_less", "Tampilkan lebih sedikit") : `${tr("dash_drive_show_all_prefix", "Lihat semua folder")} (${displayedDriveShortcuts.length})`}
                  </button>
                )}
              </>
            )}
          </div>
        )}
        </div>
        )}
      </div>

      {/* ============================================================ */}
      {/* WIDGET LAYOUT CUSTOMIZER DRAWER (SHEET)                      */}
      {/* ============================================================ */}
      <Sheet open={layoutOpen} onOpenChange={setLayoutOpen}>
        <SheetContent className="w-full overflow-y-auto bg-surface sm:max-w-lg p-4 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5 sm:space-y-7">
          <SheetHeader className="pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400">
                <SlidersHorizontal size={20} />
              </span>
              <div>
                <SheetTitle className="text-lg font-bold">
                  {isSalesMode ? tr("sales_dash_layout_title", "Atur Widget Sales Pipeline") : tr("dash_layout_title", "Atur Tata Letak Widget")}
                </SheetTitle>
                <SheetDescription className="text-xs text-sub mt-0.5">
                  {isSalesMode
                    ? tr("sales_dash_layout_desc", "Pilih widget analitik Sales Pipeline yang ingin ditampilkan dan atur urutannya sesuai kebutuhan Anda.")
                    : tr("dash_layout_desc", "Atur urutan kartu, visibilitas widget, dan kerapatan tampilan dashboard Anda.")}
                </SheetDescription>
              </div>
            </div>
          </SheetHeader>

          {isSalesMode ? (
            <>
              <div className="space-y-3">
                <label className="block text-xs font-bold uppercase tracking-wider text-sub">
                  Kerapatan Tampilan
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    { id: "spacious", label: "Lega & Luas", desc: "Margin lega" },
                    { id: "normal", label: "Standar", desc: "Proporsional" },
                    { id: "compact", label: "Kompak", desc: "Hemat ruang" },
                  ].map((d) => {
                    const active = (salesWidgetLayout.density || "spacious") === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          playSound("click");
                          updateSalesLayout({ density: d.id });
                        }}
                        className={`flex flex-col items-center justify-center rounded-2xl border p-3 text-center transition-colors duration-120 cursor-pointer ${
                          active
                            ? "border-rose-500 bg-rose-50/50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300"
                            : "border-slate-200 dark:border-slate-800 bg-surface2/50 hover:bg-surface2 text-sub"
                        }`}
                      >
                        <span className="text-xs font-bold text-ink">{d.label}</span>
                        <span className="text-[10px] text-sub mt-0.5">{d.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold uppercase tracking-wider text-sub">
                    {isB2cSalesMode ? "Widget Overview Booking F&B" : "Widget Overview Sales Pipeline"}
                  </label>
                  <span className="text-[11px] text-sub">Urutkan & pilih tampil</span>
                </div>
                <div className="space-y-2.5">
                  {(salesWidgetLayout.order || SALES_WIDGET_KEYS).map((wKey, index, arr) => {
                    const meta = isB2cSalesMode
                      ? BOOKING_DASHBOARD_WIDGET_META[wKey] || SALES_DASHBOARD_WIDGET_META[wKey]
                      : SALES_DASHBOARD_WIDGET_META[wKey];
                    if (!meta) return null;
                    const Icon = meta.icon;
                    const isVisible = salesWidgetLayout.visible?.[wKey] !== false;
                    return (
                      <div
                        key={wKey}
                        className={`flex items-center justify-between gap-2 rounded-2xl border p-3.5 transition-colors duration-120 ${
                          isVisible
                            ? "border-slate-200 dark:border-slate-700 bg-surface shadow-xs"
                            : "border-slate-200/60 dark:border-slate-800/60 bg-surface2/40 opacity-60"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs tabular-nums">
                            {index + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <Icon size={14} className="text-brand shrink-0" />
                              <p className="text-xs font-bold text-ink truncate">{meta.title}</p>
                            </div>
                            <p className="text-[11px] text-sub truncate mt-0.5">{meta.desc}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => moveSalesWidget(wKey, -1)}
                            disabled={index === 0}
                            className="flex h-8 w-8 items-center justify-center rounded-xl border bg-surface hover:bg-surface2 text-sub disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                            title="Geser ke atas"
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveSalesWidget(wKey, 1)}
                            disabled={index === arr.length - 1}
                            className="flex h-8 w-8 items-center justify-center rounded-xl border bg-surface hover:bg-surface2 text-sub disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                            title="Geser ke bawah"
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleSalesWidget(wKey)}
                            className={`flex h-8 px-2.5 items-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                              isVisible
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                                : "border-slate-200 bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                            }`}
                          >
                            {isVisible ? <Eye size={13} /> : <EyeOff size={13} />}
                            <span>{isVisible ? "Tampil" : "Sembunyi"}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={resetSalesLayout}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-sub hover:text-ink px-3 py-2 rounded-xl transition-colors cursor-pointer"
                >
                  <RotateCcw size={14} /> Reset Standar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playSound("click");
                    setLayoutOpen(false);
                    toast.success("Tata letak Dashboard Sales berhasil disimpan.");
                  }}
                  className="btn-accent px-5 py-2.5 text-xs font-bold shadow-md inline-flex items-center gap-2 cursor-pointer"
                >
                  <Check size={14} /> Simpan & Terapkan
                </button>
              </div>
            </>
          ) : (
            <>
          {/* Section 1: Kerapatan & Jarak Tampilan (Spacing Audit) */}
          <div className="space-y-3">
            <label className="block text-xs font-bold uppercase tracking-wider text-sub">
              {tr("dash_layout_density_label", "Kerapatan Margin & Spacing")}
            </label>
            <div className="grid grid-cols-3 gap-2.5">
              {[
                { id: "spacious", label: tr("dash_layout_density_spacious", "Lega & Luas"), desc: tr("dash_layout_density_spacious_desc", "Margin lega") },
                { id: "normal", label: tr("dash_layout_density_normal", "Standar"), desc: tr("dash_layout_density_normal_desc", "Proporsional") },
                { id: "compact", label: tr("dash_layout_density_compact", "Kompak"), desc: tr("dash_layout_density_compact_desc", "Hemat ruang") }
              ].map((d) => {
                const active = (widgetLayout.density || "spacious") === d.id;
                return (
                  <button
                    key={d.id}
                    onClick={() => {
                      playSound("click");
                      updateLayout({ density: d.id });
                    }}
                    className={`flex flex-col items-center justify-center rounded-2xl border p-3 text-center transition-colors duration-120 ${
                      active
                        ? "border-rose-500 bg-rose-50/50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300"
                        : "border-slate-200 dark:border-slate-800 bg-surface2/50 hover:bg-surface2 text-sub"
                    }`}
                  >
                    <span className="text-xs font-bold text-ink">{d.label}</span>
                    <span className="text-[10px] text-sub mt-0.5">{d.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 2: Format Tata Letak Grid */}
          <div className="space-y-3">
            <label className="block text-xs font-bold uppercase tracking-wider text-sub">
              {tr("dash_layout_grid_label", "Format Kolom Grid")}
            </label>
            <div className="grid grid-cols-3 gap-2.5">
              {[
                { id: "3col", label: tr("dash_layout_grid_3col", "3 Kolom"), icon: LayoutGrid, desc: tr("dash_layout_grid_3col_desc", "Seimbang") },
                { id: "2col", label: tr("dash_layout_grid_2col", "2 Kolom"), icon: Columns, desc: tr("dash_layout_grid_2col_desc", "Lebar") },
                { id: "focus", label: tr("dash_layout_grid_focus", "1 Kolom"), icon: Maximize2, desc: tr("dash_layout_grid_focus_desc", "Fokus") }
              ].map((style) => {
                const active = (widgetLayout.gridStyle || "3col") === style.id;
                const Icon = style.icon;
                return (
                  <button
                    key={style.id}
                    onClick={() => {
                      playSound("click");
                      updateLayout({ gridStyle: style.id });
                    }}
                    className={`flex flex-col items-center justify-center rounded-2xl border p-3 text-center transition-colors duration-120 ${
                      active
                        ? "border-rose-500 bg-rose-50/50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300"
                        : "border-slate-200 dark:border-slate-800 bg-surface2/50 hover:bg-surface2 text-sub"
                    }`}
                  >
                    <Icon size={18} className={active ? "text-rose-500" : "text-sub"} />
                    <span className="text-xs font-bold text-ink mt-1.5">{style.label}</span>
                    <span className="text-[10px] text-sub">{style.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 3: Urutan & Visibilitas 3 Widget Utama */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold uppercase tracking-wider text-sub">
                {tr("dash_layout_order_label", "Urutan & Visibilitas 3 Widget Utama")}
              </label>
              <span className="text-[11px] text-sub">{tr("dash_layout_order_hint", "Geser urutan posisi:")}</span>
            </div>

            <div className="space-y-2.5">
              {(Array.isArray(widgetLayout.columns) ? widgetLayout.columns : DEFAULT_WIDGET_CONFIG.columns).map((colKey, index) => {
                const meta = getWidgetLabels(tr)[colKey];
                if (!meta) return null;
                const Icon = meta.icon;
                const isVisible = widgetLayout.visible[colKey] !== false;
                const isFirst = index === 0;
                const isLast = index === widgetLayout.columns.length - 1;

                return (
                  <div
                    key={colKey}
                    className={`flex items-center justify-between rounded-2xl border p-3.5 transition-colors duration-120 ${
                      isVisible
                        ? "border-slate-200 dark:border-slate-700 bg-surface shadow-xs"
                        : "border-slate-200/60 dark:border-slate-800/60 bg-surface2/40 opacity-60"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs">
                        {index + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <Icon size={14} className="text-sub shrink-0" />
                          <p className="text-xs sm:text-sm font-bold text-ink truncate">{meta.title}</p>
                        </div>
                        <p className="text-[11px] text-sub truncate mt-0.5">{meta.desc}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 ml-2">
                      {/* Move Up/Left */}
                      <button
                        onClick={() => moveColumn(colKey, -1)}
                        disabled={isFirst}
                        className="flex h-8 w-8 items-center justify-center rounded-xl border bg-surface hover:bg-surface2 text-sub disabled:opacity-30 disabled:pointer-events-none"
                        title="Pindah ke kiri / atas"
                      >
                        <ArrowLeft size={14} />
                      </button>

                      {/* Move Down/Right */}
                      <button
                        onClick={() => moveColumn(colKey, 1)}
                        disabled={isLast}
                        className="flex h-8 w-8 items-center justify-center rounded-xl border bg-surface hover:bg-surface2 text-sub disabled:opacity-30 disabled:pointer-events-none"
                        title="Pindah ke kanan / bawah"
                      >
                        <ArrowRight size={14} />
                      </button>

                      {/* Toggle Visibility */}
                      <button
                        onClick={() => toggleWidget(colKey)}
                        className={`flex h-8 px-2.5 items-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors duration-120 ${
                          isVisible
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                            : "border-slate-200 bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                        }`}
                      >
                        {isVisible ? <Eye size={13} /> : <EyeOff size={13} />}
                        <span>{isVisible ? tr("dash_layout_visible_on", "Tampil") : tr("dash_layout_visible_off", "Disembunyikan")}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section 4: Widget Analitik & Tim */}
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <label className="block text-xs font-bold uppercase tracking-wider text-sub">
              {tr("dash_layout_analytics_label", "Widget Analitik & Performa Tim")}
            </label>
            <div className="space-y-2.5">
              {[
                {
                  key: "performance",
                  title: tr("dash_layout_perf_title", "Performa & Monitoring Bulanan"),
                  desc: tr("dash_layout_perf_desc", "Grafik tugas selesai, overdue, dan ketepatan waktu"),
                  icon: TrendingUp
                },
                {
                  key: "bottleneck",
                  title: tr("dash_layout_bn_title", "Rekap Bottleneck Project"),
                  desc: tr("dash_layout_bn_desc", "Ringkasan project tersendat, kendala aktif, dan PIC terkait"),
                  icon: AlertTriangle
                },
                {
                  key: "personnel",
                  title: tr("dash_layout_pers_title", "Kapasitas & Beban Kerja Personel"),
                  desc: tr("dash_layout_pers_desc", "Kartu beban kerja anggota tim dan indikator tekanan"),
                  icon: BarChart3
                },
                {
                  key: "instagram_tracker",
                  title: tr("dash_layout_ig_title", "Tracker Postingan Instagram"),
                  desc: tr("dash_layout_ig_desc", "Pantau status tayangan konten terakhir akun Instagram tim (Sudah Naik / Belum Naik)"),
                  icon: Instagram
                },
                {
                  key: "drive_directory",
                  title: tr("dash_layout_drive_title", "Direktori Shortcut Google Drive"),
                  desc: tr("dash_layout_drive_desc", "Tampilkan shortcut folder Google Drive sesuai hak akses Anda"),
                  icon: FolderKanban
                }
              ].map((item) => {
                const Icon = item.icon;
                const isVisible =
                  item.key === "instagram_tracker"
                    ? Boolean(widgetLayout.visible[item.key])
                    : widgetLayout.visible[item.key] !== false;
                return (
                  <div
                    key={item.key}
                    className={`flex items-center justify-between rounded-2xl border p-3.5 transition-colors duration-120 ${
                      isVisible
                        ? "border-slate-200 dark:border-slate-700 bg-surface shadow-xs"
                        : "border-slate-200/60 dark:border-slate-800/60 bg-surface2/40 opacity-60"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400">
                        <Icon size={16} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-ink truncate">{item.title}</p>
                        <p className="text-[11px] text-sub truncate mt-0.5">{item.desc}</p>
                      </div>
                    </div>

                    <button
                      onClick={() => toggleWidget(item.key)}
                      className={`flex h-8 px-2.5 items-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors duration-120 shrink-0 ml-2 ${
                        isVisible
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                          : "border-slate-200 bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                      }`}
                    >
                      {isVisible ? <Eye size={13} /> : <EyeOff size={13} />}
                      <span>{isVisible ? tr("dash_layout_visible_on", "Tampil") : tr("dash_layout_visible_off", "Disembunyikan")}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom Actions */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <button
              onClick={resetLayout}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-sub hover:text-ink px-3 py-2 rounded-xl transition-colors"
            >
              <RotateCcw size={14} /> {tr("dash_layout_reset_btn", "Reset Default")}
            </button>
            <button
              onClick={() => {
                playSound("click");
                setLayoutOpen(false);
                toast.success("Tata letak widget berhasil disimpan!");
              }}
              className="btn-accent px-5 py-2.5 text-xs font-bold shadow-md inline-flex items-center gap-2"
            >
              <Check size={14} /> {tr("dash_layout_save_btn", "Simpan & Terapkan")}
            </button>
          </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Background Customizer Drawer */}
      <Sheet open={bgOpen} onOpenChange={setBgOpen}>
        <SheetContent className="w-full overflow-y-auto bg-surface sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{tr("dash_background", "Latar Dashboard")}</SheetTitle>
          </SheetHeader>
          {bgOpen && (
            <Suspense fallback={<div className="py-8 text-center text-xs text-sub">Memuat…</div>}>
              <BackgroundEditor />
            </Suspense>
          )}
        </SheetContent>
      </Sheet>

      {/* Task Creation & Detail Sheets (mounted lazily only when open) */}
      {newTaskOpen && (
        <Suspense fallback={null}>
          <TaskCreate open={newTaskOpen} onOpenChange={setNewTaskOpen} onCreated={() => loadData(true)} />
        </Suspense>
      )}
      {selectedTaskId && (
        <Suspense fallback={null}>
          <TaskDetail
            id={selectedTaskId}
            initialTask={selectedTaskObj}
            onClose={handleCloseTask}
            onChanged={() => loadData(true)}
          />
        </Suspense>
      )}

      {/* Drive Shortcut Customize & Member Access Dialogs (mounted lazily only when open) */}
      {shortcutDialogOpen && (
        <Suspense fallback={null}>
          <DriveShortcutDialog
            open={shortcutDialogOpen}
            onOpenChange={setShortcutDialogOpen}
            initialData={editingShortcut}
            users={humanUsers}
            divisions={divisionsList}
            me={me}
            onSave={handleSaveDashboardShortcut}
            onOpenDriveBrowser={() => setDriveBrowserOpen(true)}
          />
        </Suspense>
      )}
      {accessDialogShortcut && (
        <Suspense fallback={null}>
          <DriveAccessDialog
            open={!!accessDialogShortcut}
            onOpenChange={(v) => !v && setAccessDialogShortcut(null)}
            shortcut={accessDialogShortcut}
            users={humanUsers}
            divisions={divisionsList}
            me={me}
            onSaveAccess={handleSaveDashboardAccess}
          />
        </Suspense>
      )}
      {driveBrowserOpen && (
        <Suspense fallback={null}>
          <GoogleDriveBrowserDialog
            open={driveBrowserOpen}
            onOpenChange={setDriveBrowserOpen}
            onSelectDriveFolder={(folderData) => {
              setEditingShortcut({
                name: folderData.name,
                drive_folder_id: folderData.drive_folder_id,
                drive_url: folderData.drive_url,
                category: me?.department || "General",
                badge: "Google Drive",
                color: "#FF5364",
                icon: "Folder",
                pinned: true,
                show_on_dashboard: true,
                access_type: "custom",
                allowed_departments: me?.department ? [me.department] : [],
                allowed_user_ids: me?.user_id ? [me.user_id] : ["user_admin1"]
              });
              setShortcutDialogOpen(true);
            }}
          />
        </Suspense>
      )}
      {wrappedOpen && (
        <QuarterlyWrappedModal
          open={wrappedOpen}
          onOpenChange={setWrappedOpen}
          onMarkedSeen={markWrappedSeenLocal}
          userId={me?.user_id || null}
          initialData={wrappedPrefetchedData}
        />
      )}
    </div>
  );
}
