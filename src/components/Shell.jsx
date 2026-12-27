import { lazy, memo, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Home,
  MessageCircle,
  CheckSquare,
  Bell,
  Search,
  Moon,
  Sun,
  LogOut,
  Menu,
  ChevronsLeft,
  ChevronsRight,
  FlaskConical,
  Newspaper,
  Volume2,
  VolumeX,
  ChevronRight,
  ChevronDown,
  Check,
  User as UserIcon,
  ArrowLeftRight,
  ArrowUpDown,
  AlertTriangle,
  ArrowUp,
  Megaphone,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../context/AppContext";
import { Avatar, Logo, AVAILABILITY_STATUS_OPTIONS, getAvailabilityStatusMeta, VerifiedBadge } from "./common";
import { NotificationRail } from "./NotificationPanel";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "./ui/sheet";
import { isSoundEnabled, setSoundEnabled, playSound } from "../lib/sound";
import TopNotificationPopup from "./TopNotificationPopup";
import GpsAutoActivatePrompt from "./GpsAutoActivatePrompt";
import HolidayGreetingModal from "./HolidayGreetingModal";
import ProfileCompletionReminderModal from "./ProfileCompletionReminderModal";
import { PWAInstallButton, OfflineIndicator } from "./PWAInstallButton";
import { usePWAInstall } from "../hooks/usePWAInstall";
import { preloadRoute, prefetchRouteData } from "../lib/routePreload";
import { DEFAULT_SIDEBAR_NAV, SIDEBAR_SECTIONS, getOrderedSidebarNav } from "../lib/sidebarNav";
import { bgLayer, resolveMode } from "../lib/theme";
import { api, fileUrl } from "../lib/api";
import { readCachedSalesOverview } from "../lib/salesCache";
import SeasonalAmbientOverlay from "./SeasonalAmbientOverlay";
import { useSeasonalTheme } from "../hooks/useSeasonalTheme";
import { lazyWithRetry } from "../lib/lazyWithRetry";

const SearchDialog = lazyWithRetry(() => import("./SearchDialog"), "search_dialog");
const TaskDetail = lazyWithRetry(() => import("../pages/tasks/TaskDetail"), "task_detail");
const SalesDealDrawer = lazyWithRetry(() => import("../pages/sales/SalesDealDrawer"), "sales_deal_drawer");
const SidebarOrderDialog = lazyWithRetry(
  () => import("./SidebarOrderEditor").then((m) => ({ default: m.SidebarOrderDialog })),
  "sidebar_order"
);

const warmNavTarget = (path) => {
  preloadRoute(path);
  prefetchRouteData(path);
};

const NAV = DEFAULT_SIDEBAR_NAV;

const MOBILE_TABS = [
  { to: "/", icon: Home, label: "Dashboard", id: "home" },
  { to: "/beranda", icon: Newspaper, label: "Beranda", id: "beranda" },
  { to: "/messages", icon: MessageCircle, label: "Pesan", id: "messages" },
  { to: "/tasks", icon: CheckSquare, label: "Tugas", id: "tasks" },
];

const NavItem = memo(function NavItem({ item, toPath, labelOverride, compact, unread, unreadMessages = 0, onClick }) {
  const { t } = useApp();
  const Icon = item.icon;
  const label = labelOverride || t(`nav_${item.id}`, item.label);
  const resolvedTo = toPath || item.to;
  const hoverTimerRef = useRef(null);

  useEffect(() => () => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
  }, []);

  const scheduleHoverWarm = () => {
    preloadRoute(resolvedTo);
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = setTimeout(() => {
      hoverTimerRef.current = null;
      prefetchRouteData(resolvedTo);
    }, 40);
  };
  const cancelHoverWarm = () => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };

  return (
    <NavLink
      to={resolvedTo}
      end={item.to === "/"}
      state={item.to === "/" ? { explicitDashboard: true } : undefined}
      onClick={(e) => {
        if (item.to === "/") {
          try { sessionStorage.setItem("asli_mobile_initial_landed_v1", "1"); } catch {}
        }
        cancelHoverWarm();
        playSound("tab");
        onClick?.(e);
      }}
      onMouseEnter={scheduleHoverWarm}
      onFocus={scheduleHoverWarm}
      onMouseLeave={cancelHoverWarm}
      onPointerDown={() => {
        cancelHoverWarm();
        warmNavTarget(resolvedTo);
      }}
      onTouchStart={() => warmNavTarget(resolvedTo)}
      data-testid={`sidebar-${item.id}-link`}
      title={label}
      className={({ isActive }) =>
        `group relative flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors ${
          isActive ? "bg-surface2 text-ink font-semibold" : "text-sub hover:bg-surface2 hover:text-ink"
        } ${compact ? "justify-center px-0" : ""}`
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <span className="nav-indicator-y absolute left-0 top-2 bottom-2 w-1 rounded-full bg-brand" />}
          <Icon size={18} className={`transition-colors duration-150 ${isActive ? "text-brand" : ""}`} />
          {!compact && <span className="flex-1 truncate">{label}</span>}
          {item.id === "messages" && unreadMessages > 0 && (
            <span
              className={`inline-flex shrink-0 items-center justify-center rounded-full bg-brand font-bold leading-none text-white tabular-nums ${
                compact
                  ? "absolute right-1.5 top-1 min-w-[16px] h-4 px-1 text-[9.5px]"
                  : "min-w-[20px] h-5 px-1.5 text-[10.5px]"
              }`}
              data-testid="messages-unread-count"
            >
              {unreadMessages > 99 ? "99+" : unreadMessages}
            </span>
          )}
          {item.id === "notifications" && unread > 0 && (
            <span
              className={`rounded-full bg-brand px-1.5 text-[10px] font-bold text-white tabular-nums ${
                compact ? "absolute right-1 top-1" : ""
              }`}
              data-testid="unread-count"
            >
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </>
      )}
    </NavLink>
  );
});


const Sidebar = memo(function Sidebar({ compact, setCompact, openSearch }) {
  const { me, ws, savePrefs, logout, unread, unreadMessages, isDemo, t, updateAvailabilityStatus, canAccessArchives, canAccessHr, canAccessSales, canAccessMarketing, canAccessMiniStudio, accessibleSalesPipelines = [], currentRoomSlug } = useApp();
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled());
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [orderDialogOpen, setOrderDialogOpen] = useState(false);
  const { isInstalled } = usePWAInstall();
  const navigate = useNavigate();
  const loc = useLocation();
  const dark = document.documentElement.classList.contains("dark");
  const isSuperAdmin = me?.role === "super_admin";
  const orderedNav = useMemo(() => getOrderedSidebarNav(ws?.sidebar_order, NAV), [ws?.sidebar_order]);
  const visibleNav = useMemo(
    () =>
      orderedNav.filter(
        (n) =>
          (!n.requiresMarketplace || ws?.marketplace_enabled !== false) &&
          (!n.requiresGames || ws?.games_enabled !== false) &&
          (!n.requiresArchiveAccess || canAccessArchives) &&
          (!n.requiresHrAccess || canAccessHr) &&
          (!n.requiresSalesAccess || canAccessSales) &&
          (!n.requiresMarketingAccess || canAccessMarketing) &&
          (!n.requiresMiniStudioAccess || canAccessMiniStudio) &&
          (!n.requiresSuperAdmin || isSuperAdmin)
      ),
    [orderedNav, ws?.marketplace_enabled, ws?.games_enabled, canAccessArchives, canAccessHr, canAccessSales, canAccessMarketing, canAccessMiniStudio, isSuperAdmin]
  );
  const currentStatusMeta = getAvailabilityStatusMeta(me?.availability_status);
  const roomPrefix = `/w/${currentRoomSlug || "asli-workspace"}`;
  const withRoom = (p) => (p === "/" ? roomPrefix : `${roomPrefix}${p}`);
  const strippedPath = loc.pathname.replace(/^\/w\/[a-z0-9-]+(?=\/|$)/i, "") || "/";
  const onSalesRoute = strippedPath === "/sales" || strippedPath.startsWith("/sales/");
  const [salesMenuOpen, setSalesMenuOpen] = useState(onSalesRoute);
  useEffect(() => {
    if (onSalesRoute) setSalesMenuOpen(true);
  }, [onSalesRoute]);
  const activeSalesPipeId = useMemo(() => {
    const qPipe = new URLSearchParams(loc.search || "").get("pipeline");
    if (qPipe && accessibleSalesPipelines.some((p) => p.id === qPipe)) return qPipe;
    return accessibleSalesPipelines[0]?.id || "default";
  }, [loc.search, accessibleSalesPipelines]);

  // Grouped sidebar structure: standalone top, collapsible middle (Kerja & Project open by default), pinned bottom
  const SIDEBAR_GROUPS_STORAGE_KEY = "asli_sidebar_groups_v1";
  const [openGroups, setOpenGroups] = useState(() => {
    const defaults = {};
    for (const g of SIDEBAR_SECTIONS.groups) {
      defaults[g.id] = !!g.defaultOpen;
    }
    try {
      const saved = JSON.parse(localStorage.getItem(SIDEBAR_GROUPS_STORAGE_KEY) || "null");
      if (saved && typeof saved === "object") {
        for (const g of SIDEBAR_SECTIONS.groups) {
          if (typeof saved[g.id] === "boolean") defaults[g.id] = saved[g.id];
        }
      }
    } catch {}
    return defaults;
  });

  const { standaloneTopItems, groupedSections, pinnedBottomItems, activeGroupId } = useMemo(() => {
    const byId = new Map(visibleNav.map((n) => [n.id, n]));
    const indexMap = new Map(visibleNav.map((n, idx) => [n.id, idx]));
    const sortByVisibleOrder = (ids) =>
      ids
        .map((id) => byId.get(id))
        .filter(Boolean)
        .sort((a, b) => (indexMap.get(a.id) ?? 999) - (indexMap.get(b.id) ?? 999));

    const knownIds = new Set([
      ...SIDEBAR_SECTIONS.standaloneTopIds,
      ...SIDEBAR_SECTIONS.groups.flatMap((g) => g.itemIds),
      ...SIDEBAR_SECTIONS.pinnedBottomIds,
    ]);
    const extraItems = visibleNav.filter((n) => !knownIds.has(n.id));
    const top = [...sortByVisibleOrder(SIDEBAR_SECTIONS.standaloneTopIds), ...extraItems];
    const bottom = sortByVisibleOrder(SIDEBAR_SECTIONS.pinnedBottomIds);
    const sections = SIDEBAR_SECTIONS.groups
      .map((g) => ({ ...g, items: sortByVisibleOrder(g.itemIds) }))
      .filter((g) => g.items.length > 0);

    let matchedGroup = null;
    for (const sec of sections) {
      if (
        sec.items.some((n) =>
          n.to === "/"
            ? strippedPath === "/"
            : strippedPath === n.to || strippedPath.startsWith(`${n.to}/`)
        )
      ) {
        matchedGroup = sec.id;
        break;
      }
    }
    return { standaloneTopItems: top, groupedSections: sections, pinnedBottomItems: bottom, activeGroupId: matchedGroup };
  }, [visibleNav, strippedPath]);

  useEffect(() => {
    if (!activeGroupId) return;
    setOpenGroups((prev) => {
      if (prev[activeGroupId]) return prev;
      const next = { ...prev, [activeGroupId]: true };
      try {
        localStorage.setItem(SIDEBAR_GROUPS_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, [activeGroupId]);

  const toggleSidebarGroup = (groupId) => {
    playSound("click");
    setOpenGroups((prev) => {
      const next = { ...prev, [groupId]: !prev[groupId] };
      try {
        localStorage.setItem(SIDEBAR_GROUPS_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const handleSelectStatus = async (statusValue) => {
    setStatusMenuOpen(false);
    playSound("pop");
    const meta = getAvailabilityStatusMeta(statusValue);
    await updateAvailabilityStatus?.(statusValue);
    toast.success(`${t("nav_status_changed", "Status diubah ke")} ${t(`nav_status_${meta.value}`, meta.label)}`);
  };

  useEffect(() => {
    if (!statusMenuOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key !== "Escape" && e.key !== "Esc") return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation?.();
      setStatusMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [statusMenuOpen]);

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
    if (next) playSound("click");
  };
  return (
    <aside
      className={`hidden md:flex fixed inset-y-0 left-0 z-40 h-screen shrink-0 flex-col border-r bg-sidebar transition-[width] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
        compact ? "w-[76px]" : "w-[248px]"
      }`}
      data-testid="sidebar"
    >
      <div className={`flex items-center gap-2.5 p-4 ${compact ? "justify-center" : ""}`}>
        <Logo ws={ws} />
        {!compact && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-extrabold tracking-tight" data-testid="workspace-brand">
              {ws?.brand_name || ws?.name || "ASLI"}
            </p>
            <p className="truncate text-xs text-sub" data-testid="workspace-name">
              {ws?.platform_handle || "@aslispace"}
              {isDemo && t("nav_demo_suffix", " · Demo")}
            </p>
          </div>
        )}
        <button
          onClick={() => {
            playSound("click");
            setCompact(!compact);
          }}
          className="btn-ghost hidden h-8 w-8 items-center justify-center lg:flex text-sub"
          aria-label="Toggle sidebar"
          data-testid="sidebar-collapse-btn"
        >
          {compact ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
        </button>
      </div>
      {isDemo && !compact && (
        <div
          className="mx-4 mb-2 flex items-center gap-2 rounded-xl bg-soft-yellow px-3 py-2 text-xs font-semibold text-amber-800 dark:text-amber-200"
          data-testid="demo-banner"
        >
          <FlaskConical size={14} />
          {t("nav_demo_banner", "Mode Demo · Data Contoh")}
        </div>
      )}
      <div className="px-3">
        <button
          onClick={openSearch}
          className={`flex h-10 w-full items-center gap-2 rounded-xl border bg-surface2 px-3 text-sm text-sub ${
            compact ? "justify-center px-0" : ""
          }`}
          data-testid="sidebar-search-btn"
        >
          <Search size={16} />
          {!compact && (
            <>
              <span className="flex-1 text-left">{t("nav_search")}</span>
              <kbd className="rounded-md border bg-surface px-1.5 text-[10px]">Ctrl K</kbd>
            </>
          )}
        </button>
      </div>
      <nav className="mt-3 flex-1 overflow-y-auto px-3 pb-2 scroll-thin space-y-1">
        {(() => {
          const renderNavEntry = (n) => {
            if (n.id === "sales") {
              if (accessibleSalesPipelines.length <= 1) {
                const singlePipe = accessibleSalesPipelines[0];
                const singleTo =
                  singlePipe && singlePipe.id !== "default"
                    ? `/sales?pipeline=${encodeURIComponent(singlePipe.id)}`
                    : "/sales";
                const singleLabel = t("nav_sales", n.label);
                return (
                  <NavItem
                    key={n.id}
                    item={n}
                    toPath={withRoom(singleTo)}
                    labelOverride={singleLabel}
                    compact={compact}
                    unread={unread}
                  />
                );
              }
              if (compact) {
                const firstPipe = accessibleSalesPipelines[0];
                const firstTo =
                  firstPipe && firstPipe.id !== "default"
                    ? `/sales?pipeline=${encodeURIComponent(firstPipe.id)}`
                    : "/sales";
                return (
                  <NavItem
                    key={n.id}
                    item={n}
                    toPath={withRoom(firstTo)}
                    compact={true}
                    unread={unread}
                  />
                );
              }
              const SalesIcon = n.icon;
              return (
                <div key={n.id} className="space-y-0.5" data-testid="sidebar-sales-dropdown">
                  <button
                    type="button"
                    onClick={() => {
                      playSound("click");
                      setSalesMenuOpen((prev) => !prev);
                    }}
                    onMouseEnter={() => {
                      preloadRoute(withRoom("/sales"));
                      prefetchRouteData(withRoom(activeSalesPipeId === "default" ? "/sales" : `/sales?pipeline=${encodeURIComponent(activeSalesPipeId)}`));
                    }}
                    data-testid="sidebar-sales-dropdown-btn"
                    aria-expanded={salesMenuOpen}
                    className={`group relative flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors cursor-pointer ${
                      onSalesRoute
                        ? "bg-surface2 text-ink font-semibold"
                        : "text-sub hover:bg-surface2 hover:text-ink"
                    }`}
                  >
                    {onSalesRoute && <span className="nav-indicator-y absolute left-0 top-2 bottom-2 w-1 rounded-full bg-brand" />}
                    <SalesIcon size={18} className={`transition-colors duration-150 ${onSalesRoute ? "text-brand" : ""}`} />
                    <span className="flex-1 truncate text-left">{t("nav_sales", n.label)}</span>
                    <ChevronDown
                      size={15}
                      className={`shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        salesMenuOpen ? "rotate-180 text-ink" : "text-sub"
                      }`}
                    />
                  </button>
                  <div
                    aria-hidden={!salesMenuOpen}
                    className={`grid transition-[grid-template-rows,opacity] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      salesMenuOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0 pointer-events-none"
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="ml-4 space-y-0.5 border-l border-border/80 pl-2.5 py-0.5">
                        {accessibleSalesPipelines.map((pipe) => {
                          const pipePath =
                            pipe.id === "default"
                              ? withRoom("/sales")
                              : withRoom(`/sales?pipeline=${encodeURIComponent(pipe.id)}`);
                          const isSubActive = onSalesRoute && activeSalesPipeId === pipe.id;
                          return (
                            <NavLink
                              key={pipe.id}
                              to={pipePath}
                              end
                              tabIndex={salesMenuOpen ? 0 : -1}
                              onClick={() => playSound("tab")}
                              onMouseEnter={() => warmNavTarget(pipePath)}
                              onFocus={() => warmNavTarget(pipePath)}
                              onPointerDown={() => warmNavTarget(pipePath)}
                              onTouchStart={() => warmNavTarget(pipePath)}
                              data-testid={`sidebar-sales-sub-${pipe.id}`}
                              title={pipe.company_label ? `${pipe.name} · ${pipe.company_label}` : pipe.name}
                              className={`flex h-9 items-center gap-2 rounded-lg px-2.5 text-xs transition-colors duration-150 ${
                                isSubActive
                                  ? "bg-brand/12 text-brand font-bold"
                                  : "text-sub hover:bg-surface2 hover:text-ink font-medium"
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 shrink-0 rounded-full transition-colors duration-150 ${
                                  isSubActive ? "bg-brand" : "bg-slate-400 dark:bg-slate-600"
                                }`}
                              />
                              <span className="truncate flex-1">{pipe.name}</span>
                              <span
                                className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-extrabold uppercase tracking-wider ${
                                  pipe.pipeline_mode === "b2c"
                                    ? isSubActive
                                      ? "bg-brand/15 text-brand"
                                      : "bg-amber-500/12 text-amber-700 dark:text-amber-300"
                                    : isSubActive
                                    ? "bg-brand/15 text-brand"
                                    : "bg-surface2 text-sub"
                                }`}
                              >
                                {pipe.pipeline_mode === "b2c" ? "B2C" : "B2B"}
                              </span>
                            </NavLink>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              );
            }
            return (
              <NavItem
                key={n.id}
                item={n}
                toPath={withRoom(n.to)}
                compact={compact}
                unread={unread}
                unreadMessages={unreadMessages}
              />
            );
          };

          return (
            <>
              {/* Standalone Top Items (never collapsed) */}
              <div className="space-y-0.5" data-testid="sidebar-standalone-top">
                {standaloneTopItems.map((n) => renderNavEntry(n))}
              </div>

              {/* Collapsible Middle Groups */}
              {groupedSections.map((section) => {
                const isOpen = compact ? true : Boolean(openGroups[section.id]);
                const hasActiveChild = activeGroupId === section.id;
                return (
                  <div
                    key={section.id}
                    className={compact ? "pt-1.5 mt-1.5 border-t border-slate-200/70 dark:border-slate-800/70 space-y-0.5" : "pt-2.5"}
                    data-testid={`sidebar-group-${section.id}`}
                  >
                    {!compact && (
                      <button
                        type="button"
                        onClick={() => toggleSidebarGroup(section.id)}
                        aria-expanded={isOpen}
                        data-testid={`sidebar-group-toggle-${section.id}`}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-[0.06em] transition-colors cursor-pointer ${
                          hasActiveChild && !isOpen
                            ? "text-brand hover:bg-surface2/70"
                            : "text-sub/80 hover:bg-surface2/60 hover:text-ink"
                        }`}
                      >
                        <span className="truncate">{t(section.labelKey, section.defaultLabel)}</span>
                        <ChevronDown
                          size={13}
                          className={`shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            isOpen ? "rotate-0 text-sub/70" : "-rotate-90 text-sub/60"
                          }`}
                        />
                      </button>
                    )}
                    <div
                      aria-hidden={!isOpen}
                      className={
                        compact
                          ? "space-y-0.5"
                          : `grid transition-[grid-template-rows,opacity] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                              isOpen ? "grid-rows-[1fr] opacity-100 mt-0.5" : "grid-rows-[0fr] opacity-0 pointer-events-none"
                            }`
                      }
                    >
                      <div className={compact ? "space-y-0.5" : "overflow-hidden space-y-0.5"}>
                        {section.items.map((n) => renderNavEntry(n))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </>
          );
        })()}
      </nav>
      {pinnedBottomItems.length > 0 && (
        <div
          className="border-t border-slate-200/70 dark:border-slate-800/70 px-3 pt-2 pb-1.5 space-y-0.5"
          data-testid="sidebar-pinned-bottom"
        >
          {pinnedBottomItems.map((n) => (
            <NavItem
              key={n.id}
              item={n}
              toPath={withRoom(n.to)}
              compact={compact}
              unread={unread}
              unreadMessages={unreadMessages}
            />
          ))}
        </div>
      )}
      {isSuperAdmin && (
        <div className="px-2.5 pb-1.5">
          <button
            type="button"
            onClick={() => setOrderDialogOpen(true)}
            className={`flex h-9 w-full items-center gap-2.5 rounded-xl border border-dashed border-slate-300/80 dark:border-slate-700/80 px-3 text-xs font-semibold text-sub transition-colors hover:border-brand/50 hover:bg-surface2 hover:text-ink cursor-pointer ${
              compact ? "justify-center px-0" : ""
            }`}
            title={t("nav_reorder_sidebar", "Atur Urutan Menu")}
            data-testid="sidebar-reorder-btn"
          >
            <ArrowUpDown size={15} className="shrink-0" />
            {!compact && <span className="truncate">{t("nav_reorder_sidebar", "Atur Urutan Menu")}</span>}
          </button>
          {orderDialogOpen && (
            <Suspense fallback={null}>
              <SidebarOrderDialog open={orderDialogOpen} onOpenChange={setOrderDialogOpen} />
            </Suspense>
          )}
        </div>
      )}
      <div className="border-t border-slate-200/70 dark:border-slate-800/70 px-2.5 py-2.5 space-y-1.5 relative">
        {statusMenuOpen && (
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={() => setStatusMenuOpen(false)}
            />
            <div
              data-side="top"
              className={`animate-popover-enter absolute bottom-full mb-1.5 z-50 rounded-2xl border border-slate-200/90 dark:border-slate-700/90 bg-surface p-2 shadow-xl ${
                compact ? "left-2.5 w-48" : "inset-x-2.5"
              }`}
              data-testid="sidebar-status-menu"
            >
              <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-sub">
                {t("nav_status_menu_title", "Pilih Status")}
              </p>
              <div className="mt-0.5 space-y-0.5">
                {AVAILABILITY_STATUS_OPTIONS.map((opt) => {
                  const isActive = currentStatusMeta.value === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => handleSelectStatus(opt.value)}
                      data-testid={`status-option-${opt.value}`}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors ${
                        isActive
                          ? opt.activeRowClass
                          : "text-ink hover:bg-surface2"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span className={`h-2.5 w-2.5 rounded-full ${opt.dotClass}`} />
                        <span>{t(`nav_status_${opt.value}`, opt.label)}</span>
                      </span>
                      {isActive && <Check size={14} className="shrink-0" />}
                    </button>
                  );
                })}
              </div>
              <div className="mt-1.5 border-t border-slate-200/70 dark:border-slate-800 pt-1.5">
                <button
                  type="button"
                  onMouseEnter={() => me?.user_id && warmNavTarget(withRoom(`/people/${me.user_id}`))}
                  onPointerDown={() => me?.user_id && warmNavTarget(withRoom(`/people/${me.user_id}`))}
                  onClick={() => {
                    setStatusMenuOpen(false);
                    if (me?.user_id) {
                      playSound("tab");
                      navigate(withRoom(`/people/${me.user_id}`));
                    }
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-sub hover:bg-surface2 hover:text-ink transition-colors"
                >
                  <UserIcon size={13} />
                  <span>{t("nav_view_my_profile", "Lihat Profil Saya")}</span>
                </button>
              </div>
            </div>
          </>
        )}

        <div
          onMouseEnter={() => me?.user_id && warmNavTarget(withRoom(`/people/${me.user_id}`))}
          onTouchStart={() => me?.user_id && warmNavTarget(withRoom(`/people/${me.user_id}`))}
          onClick={() => {
            if (!compact && me?.user_id) {
              playSound("tab");
              navigate(withRoom(`/people/${me.user_id}`));
            }
          }}
          className={`flex w-full items-center rounded-xl transition-colors ${
            compact ? "flex-col justify-center p-1.5 gap-1.5" : "cursor-pointer gap-2.5 px-2.5 py-2"
          }`}
        >
          <button
            type="button"
            onPointerDown={() => me?.user_id && warmNavTarget(withRoom(`/people/${me.user_id}`))}
            onClick={(e) => {
              e.stopPropagation();
              if (compact) {
                setStatusMenuOpen((v) => !v);
              } else if (me?.user_id) {
                playSound("tab");
                navigate(withRoom(`/people/${me.user_id}`));
              }
            }}
            className="shrink-0 cursor-pointer rounded-full focus:outline-none"
            data-testid="sidebar-profile-btn"
            title={`${me?.name || "Akun"} (${t(`nav_status_${currentStatusMeta.value}`, currentStatusMeta.label)})`}
          >
            <Avatar user={me} size={compact ? 34 : 36} />
          </button>
          {!compact ? (
            <>
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onPointerDown={() => me?.user_id && warmNavTarget(withRoom(`/people/${me.user_id}`))}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (me?.user_id) {
                      playSound("tab");
                      navigate(withRoom(`/people/${me.user_id}`));
                    }
                  }}
                  className="flex w-full cursor-pointer items-center gap-1 truncate text-left text-[13px] font-bold text-ink leading-tight hover:text-brand transition-colors"
                >
                  <span className="truncate">{me?.name || me?.email || "Pengguna"}</span>
                  <VerifiedBadge user={me} size={13} />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setStatusMenuOpen((v) => !v);
                  }}
                  data-testid="sidebar-status-trigger"
                  className={`mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold leading-none transition-opacity hover:opacity-90 ${currentStatusMeta.badgeClass}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${currentStatusMeta.dotClass}`} />
                  <span>{t(`nav_status_${currentStatusMeta.value}`, currentStatusMeta.label)}</span>
                  <ChevronDown size={11} className="opacity-75" />
                </button>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  logout();
                }}
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-sub hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 transition-colors"
                aria-label="Log out"
                title={t("nav_logout", "Keluar Akun")}
                data-testid="logout-btn"
              >
                <LogOut size={15} />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setStatusMenuOpen((v) => !v)}
              data-testid="sidebar-status-trigger-compact"
              title={`Status: ${t(`nav_status_${currentStatusMeta.value}`, currentStatusMeta.label)}`}
              className={`inline-flex items-center justify-center rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${currentStatusMeta.badgeClass}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${currentStatusMeta.dotClass}`} />
            </button>
          )}
        </div>

        <div className={`flex items-center ${compact ? "flex-col gap-1" : "gap-1.5"}`}>
          {!compact && <PWAInstallButton variant="sidebar" compact={false} />}
          <div
            className={`rounded-lg border border-slate-200/70 dark:border-slate-800/80 bg-surface2/60 p-0.5 ${
              compact
                ? "flex flex-col items-center gap-0.5 w-full"
                : !isInstalled
                ? "flex items-center shrink-0 gap-0.5"
                : "flex items-center w-full gap-0.5"
            }`}
          >
            <button
              onClick={toggleSound}
              className={`flex h-7 items-center justify-center gap-1.5 rounded-md text-sub hover:bg-surface hover:text-ink transition-colors ${
                !compact && isInstalled ? "flex-1 px-2 text-[11px] font-medium" : "w-7"
              }`}
              aria-label="Toggle sound"
              title={soundOn ? t("nav_sound_title_on", "Sound FX: Aktif") : t("nav_sound_title_off", "Sound FX: Mute")}
              data-testid="sound-toggle-btn"
            >
              {soundOn ? <Volume2 size={14} className="text-brand" /> : <VolumeX size={14} />}
              {!compact && isInstalled && <span>{soundOn ? t("nav_sound_on", "Suara") : t("nav_sound_off", "Senyap")}</span>}
            </button>
            <button
              onClick={() => {
                playSound("tab");
                savePrefs({ theme_mode: dark ? "light" : "dark" });
              }}
              className={`flex h-7 items-center justify-center gap-1.5 rounded-md text-sub hover:bg-surface hover:text-ink transition-colors ${
                !compact && isInstalled ? "flex-1 px-2 text-[11px] font-medium" : "w-7"
              }`}
              aria-label="Toggle theme"
              title={dark ? t("nav_theme_light", "Mode Terang") : t("nav_theme_dark", "Mode Gelap")}
              data-testid="theme-toggle-btn"
            >
              {dark ? <Sun size={14} /> : <Moon size={14} />}
              {!compact && isInstalled && <span>{dark ? t("nav_theme_short_light", "Terang") : t("nav_theme_short_dark", "Gelap")}</span>}
            </button>
            {compact && (
              <button
                onClick={logout}
                className="flex h-7 w-7 items-center justify-center rounded-md text-sub hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 transition-colors"
                aria-label="Log out"
                title={t("nav_logout", "Keluar Akun")}
                data-testid="logout-btn"
              >
                <LogOut size={14} />
              </button>
            )}
          </div>
          {compact && <PWAInstallButton variant="sidebar" compact={true} />}
        </div>
      </div>
    </aside>
  );
});

function MobileNav({ openSearch, scrolled = false }) {
  const [more, setMore] = useState(false);
  const [mobileSalesOpen, setMobileSalesOpen] = useState(false);
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled());
  const { unread, unreadMessages, me, logout, ws, savePrefs, isDemo, t, updateAvailabilityStatus, canAccessArchives, canAccessHr, canAccessSales, canAccessMarketing, canAccessMiniStudio, accessibleSalesPipelines = [], currentRoomSlug } = useApp();
  const loc = useLocation();
  const navigate = useNavigate();
  const dark = document.documentElement.classList.contains("dark");
  const currentStatusMeta = getAvailabilityStatusMeta(me?.availability_status);
  const roomPrefix = `/w/${currentRoomSlug || "asli-workspace"}`;
  const withRoom = (p) => (p === "/" ? roomPrefix : `${roomPrefix}${p}`);
  const strippedPath = loc.pathname.replace(/^\/w\/[a-z0-9-]+(?=\/|$)/i, "") || "/";
  const onSalesRoute = strippedPath === "/sales" || strippedPath.startsWith("/sales/");
  useEffect(() => {
    if (onSalesRoute) setMobileSalesOpen(true);
  }, [onSalesRoute]);
  const activeSalesPipeId = useMemo(() => {
    const qPipe = new URLSearchParams(loc.search || "").get("pipeline");
    if (qPipe && accessibleSalesPipelines.some((p) => p.id === qPipe)) return qPipe;
    return accessibleSalesPipelines[0]?.id || "default";
  }, [loc.search, accessibleSalesPipelines]);

  const handleMobileStatusSelect = async (statusValue) => {
    playSound("pop");
    const meta = getAvailabilityStatusMeta(statusValue);
    await updateAvailabilityStatus?.(statusValue);
    toast.success(`${t("nav_status_changed", "Status diubah ke")} ${t(`nav_status_${meta.value}`, meta.label)}`);
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
    if (next) playSound("click");
  };

  const orderedNav = useMemo(() => getOrderedSidebarNav(ws?.sidebar_order, NAV), [ws?.sidebar_order]);
  const currentNav = orderedNav.find((n) => (n.to === "/" ? strippedPath === "/" : strippedPath.startsWith(n.to)));
  const activeTitle = onSalesRoute
    ? (accessibleSalesPipelines.length >= 2 ? accessibleSalesPipelines.find((p) => p.id === activeSalesPipeId)?.name : null) || t("nav_sales", "Sales Pipeline")
    : currentNav
    ? t(`nav_${currentNav.id}`, currentNav.label)
    : ws?.brand_name || ws?.name || "ASLI";

  const isSuperAdmin = me?.role === "super_admin";
  const marketplaceOn = ws?.marketplace_enabled !== false;
  const gamesOn = ws?.games_enabled !== false;
  const collabItems = orderedNav.filter(
    (n) =>
      ["schedule", "directory", "groups", "marketplace", "games"].includes(n.id) &&
      (!n.requiresMarketplace || marketplaceOn) &&
      (!n.requiresGames || gamesOn)
  );
  const hasMultiSalesDropdown = canAccessSales && accessibleSalesPipelines.length >= 2;
  const orgItems = orderedNav.filter(
    (n) =>
      ["hr", "sales", "marketing", "mini_studio", "org", "projects"].includes(n.id) &&
      (!hasMultiSalesDropdown || n.id !== "sales") &&
      (!n.requiresHrAccess || canAccessHr) &&
      (!n.requiresSalesAccess || canAccessSales) &&
      (!n.requiresMarketingAccess || canAccessMarketing) &&
      (!n.requiresMiniStudioAccess || canAccessMiniStudio) &&
      (!n.requiresSuperAdmin || isSuperAdmin)
  );
  const salesNavMeta = orderedNav.find((n) => n.id === "sales");
  const sysItems = orderedNav.filter((n) => ["archives", "settings"].includes(n.id) && (!n.requiresArchiveAccess || canAccessArchives));

  return (
    <>
      {/* Mobile Top App Bar (48px height, clean 3-zone structure, unified solid surface color with status bar) */}
      <header
        className={`md:hidden shrink-0 z-30 flex min-h-12 w-full max-w-full items-center justify-between gap-2 border-b bg-surface px-3 pt-safe select-none transition-[box-shadow,border-color] duration-200 ${
          scrolled
            ? "border-slate-200/95 dark:border-slate-700/90 shadow-[0_6px_20px_-10px_rgba(15,23,42,0.18)]"
            : "border-transparent shadow-none"
        }`}
        data-testid="mobile-header"
      >
        <button
          type="button"
          onClick={() => {
            try { sessionStorage.setItem("asli_mobile_initial_landed_v1", "1"); } catch {}
            navigate(withRoom("/"), { state: { explicitDashboard: true } });
          }}
          className="flex items-center gap-2 min-w-0 text-left py-1"
        >
          <Logo size={26} ws={ws} />
          <div className="min-w-0">
            <span className="block truncate text-[13px] font-extrabold tracking-tight text-ink leading-snug">
              {ws?.brand_name || ws?.name || "ASLI"}
            </span>
            <span className="block truncate text-[10.5px] font-medium text-sub leading-snug">
              {activeTitle}
              {isDemo ? t("nav_demo_suffix", " · Demo") : ""}
            </span>
          </div>
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          <PWAInstallButton variant="mobile-header" />
          <button
            type="button"
            onClick={openSearch}
            className="btn-ghost flex h-10 w-10 items-center justify-center rounded-xl text-sub hover:text-ink"
            aria-label="Cari di Workspace"
            data-testid="mobile-search-btn"
          >
            <Search size={18} />
          </button>
          <NavLink
            to={withRoom("/notifications")}
            className="btn-ghost relative flex h-10 w-10 items-center justify-center rounded-xl text-sub hover:text-ink"
            aria-label="Notifikasi"
            data-testid="mobile-notifications-btn"
          >
            <Bell size={18} />
            {unread > 0 && (
              <span className="absolute right-1.5 top-1.5 min-w-[16px] rounded-full bg-brand px-1 text-center text-[9px] font-bold leading-4 text-white">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </NavLink>
        </div>
      </header>

      {/* Mobile Fixed Bottom Navigation Bar (56px ergonomic thumb zone) */}
      <nav
        className="md:hidden fixed inset-x-0 bottom-0 z-40 grid w-full max-w-[100vw] grid-cols-5 items-center min-h-14 border-t border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-slate-900 pb-safe select-none touch-none"
        data-testid="mobile-bottom-nav"
      >
        {MOBILE_TABS.map((n) => (
          <NavLink
            key={n.id}
            to={withRoom(n.to)}
            end={n.to === "/"}
            state={n.to === "/" ? { explicitDashboard: true } : undefined}
            onClick={() => {
              if (n.to === "/") {
                try { sessionStorage.setItem("asli_mobile_initial_landed_v1", "1"); } catch {}
              }
              playSound("tab");
            }}
            onPointerDown={() => warmNavTarget(withRoom(n.to))}
            onTouchStart={() => warmNavTarget(withRoom(n.to))}
            data-testid={`mobile-nav-${n.id}`}
            className={({ isActive }) =>
              `relative flex h-14 min-h-[44px] flex-col items-center justify-center gap-0.5 transition-colors ${
                isActive ? "text-brand font-bold" : "text-sub font-medium hover:text-ink"
              }`
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <span className="nav-indicator-x absolute top-0 h-0.5 w-7 rounded-full bg-brand" />
                )}
                <span className="relative inline-flex items-center justify-center">
                  <n.icon size={19} strokeWidth={isActive ? 2.4 : 2} />
                  {n.id === "messages" && unreadMessages > 0 && (
                    <span
                      className="absolute -right-2.5 -top-1.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand px-1 text-[9px] font-bold leading-none text-white tabular-nums"
                      data-testid="mobile-messages-unread-count"
                    >
                      {unreadMessages > 99 ? "99+" : unreadMessages}
                    </span>
                  )}
                </span>
                <span className="text-[10px] tracking-tight leading-tight pb-0.5">{t(`nav_${n.id}`, n.label)}</span>
              </>
            )}
          </NavLink>
        ))}
        <button
          type="button"
          onClick={() => {
            playSound("click");
            setMore(true);
          }}
          className={`relative flex h-14 min-h-[44px] flex-col items-center justify-center gap-0.5 transition-colors ${
            more ? "text-brand font-bold" : "text-sub font-medium hover:text-ink"
          }`}
          data-testid="mobile-nav-more"
        >
          <Menu size={19} />
          <span className="text-[10px] tracking-tight leading-tight pb-0.5">{t("nav_menu", "Menu")}</span>
        </button>
      </nav>

      {/* Structured Mobile Workspace Menu Sheet */}
      <Sheet open={more} onOpenChange={setMore}>
        <SheetContent
          side="bottom"
          className="max-h-[88dvh] w-full max-w-[100vw] overflow-y-auto overflow-x-hidden overscroll-contain rounded-t-3xl bg-surface px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-3"
        >
          <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
          <SheetHeader className="text-left mb-3">
            <SheetTitle className="text-base font-extrabold text-ink">{t("nav_mobile_menu_title", "Menu Workspace")}</SheetTitle>
          </SheetHeader>

          <div className="space-y-4">
            {/* Profile Card + Status Selector */}
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/60 p-3 space-y-3">
              <button
                type="button"
                onMouseEnter={() => me?.user_id && warmNavTarget(withRoom(`/people/${me.user_id}`))}
                onPointerDown={() => me?.user_id && warmNavTarget(withRoom(`/people/${me.user_id}`))}
                onTouchStart={() => me?.user_id && warmNavTarget(withRoom(`/people/${me.user_id}`))}
                onClick={() => {
                  setMore(false);
                  if (me?.user_id) {
                    playSound("tab");
                    navigate(withRoom(`/people/${me.user_id}`));
                  }
                }}
                className="flex w-full cursor-pointer items-center justify-between gap-3 text-left hover:opacity-90 transition-opacity"
                data-testid="more-nav-profile"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar user={me} size={42} />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 truncate text-sm font-bold text-ink">
                      <span className="truncate">{me.name}</span>
                      <VerifiedBadge user={me} size={14} />
                    </p>
                    <span className={`mt-1 inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${currentStatusMeta.badgeClass}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${currentStatusMeta.dotClass}`} />
                      <span>{t(`nav_status_${currentStatusMeta.value}`, currentStatusMeta.label)}</span>
                    </span>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand shrink-0">
                  {t("nav_profile", "Profil")} <ChevronRight size={14} />
                </span>
              </button>

              <div className="border-t border-slate-200/70 dark:border-slate-800/80 pt-2.5">
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-sub">
                  {t("nav_mobile_status_title", "Status Kehadiran")}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-1.5" data-testid="mobile-status-selector">
                  {AVAILABILITY_STATUS_OPTIONS.map((opt) => {
                    const isActive = currentStatusMeta.value === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleMobileStatusSelect(opt.value)}
                        data-testid={`mobile-status-${opt.value}`}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 sm:px-2 sm:py-1.5 text-[11px] font-semibold transition-colors ${
                          isActive
                            ? opt.badgeClass
                            : "border-slate-200/70 dark:border-slate-800 bg-surface text-sub hover:text-ink"
                        }`}
                      >
                        <span className={`h-2 w-2 shrink-0 rounded-full ${opt.dotClass}`} />
                        <span className="truncate">{t(`nav_status_${opt.value}`, opt.label)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* PWA Install Banner inside Drawer */}
            <PWAInstallButton variant="card" />

            {/* Section 1: Kolaborasi & Direktori */}
            <div>
              <p className="mb-2 px-1 text-[11px] font-bold uppercase tracking-wider text-sub">
                {t("nav_mobile_sec_collab", "Jadwal & Direktori Drive")}
              </p>
              <div className={`grid gap-2 ${collabItems.length % 3 === 0 ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-3"}`}>
                {collabItems.map((n) => (
                  <NavLink
                    key={n.id}
                    to={withRoom(n.to)}
                    onClick={() => setMore(false)}
                    onMouseEnter={() => warmNavTarget(withRoom(n.to))}
                    onPointerDown={() => warmNavTarget(withRoom(n.to))}
                    onTouchStart={() => warmNavTarget(withRoom(n.to))}
                    data-testid={`more-nav-${n.id}`}
                    className={({ isActive }) =>
                      `flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border p-2.5 text-xs font-semibold transition-colors ${
                        isActive
                          ? "border-brand bg-brand/10 text-brand"
                          : "border-slate-200/70 dark:border-slate-800 bg-surface2/60 text-ink hover:bg-surface2"
                      }`
                    }
                  >
                    <n.icon size={20} className="text-brand shrink-0" />
                    <span className="text-center text-[11px] leading-snug pb-0.5 line-clamp-2 max-w-full">{t(`nav_${n.id}`, n.label)}</span>
                  </NavLink>
                ))}
              </div>
            </div>

            {/* Section 2: Organisasi & Project */}
            <div>
              <p className="mb-2 px-1 text-[11px] font-bold uppercase tracking-wider text-sub">
                {t("nav_mobile_sec_org", "Organisasi & Project")}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {orgItems.map((n) => {
                  const singlePipe = n.id === "sales" && accessibleSalesPipelines.length === 1 ? accessibleSalesPipelines[0] : null;
                  const targetTo =
                    singlePipe && singlePipe.id !== "default"
                      ? `/sales?pipeline=${encodeURIComponent(singlePipe.id)}`
                      : n.to;
                  const tileLabel = t(`nav_${n.id}`, n.label);
                  return (
                    <NavLink
                      key={n.id}
                      to={withRoom(targetTo)}
                      onClick={() => setMore(false)}
                      onMouseEnter={() => warmNavTarget(withRoom(targetTo))}
                      onPointerDown={() => warmNavTarget(withRoom(targetTo))}
                      onTouchStart={() => warmNavTarget(withRoom(targetTo))}
                      data-testid={`more-nav-${n.id}`}
                      className={({ isActive }) =>
                        `flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border p-2.5 text-xs font-semibold transition-colors ${
                          isActive
                            ? "border-brand bg-brand/10 text-brand"
                            : "border-slate-200/70 dark:border-slate-800 bg-surface2/60 text-ink hover:bg-surface2"
                        }`
                      }
                    >
                      <n.icon size={20} className="text-brand shrink-0" />
                      <span className="text-center text-[11px] leading-snug pb-0.5 line-clamp-2 max-w-full">{tileLabel}</span>
                    </NavLink>
                  );
                })}
              </div>

              {hasMultiSalesDropdown && salesNavMeta && (
                <div className="mt-2 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/50 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setMobileSalesOpen((v) => !v)}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs font-bold text-ink"
                  >
                    <span className="flex items-center gap-2">
                      <salesNavMeta.icon size={17} className="text-brand shrink-0" />
                      <span>{t("nav_sales", "Sales Pipeline")}</span>
                      <span className="rounded-md bg-surface px-1.5 py-0.5 text-[10px] font-bold text-sub">
                        {accessibleSalesPipelines.length}
                      </span>
                    </span>
                    <ChevronDown
                      size={15}
                      className={`text-sub transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${mobileSalesOpen ? "rotate-180" : ""}`}
                    />
                  </button>
                  <div
                    aria-hidden={!mobileSalesOpen}
                    className={`grid transition-[grid-template-rows,opacity] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      mobileSalesOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0 pointer-events-none"
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="border-t border-border/70 px-2 py-1.5 grid grid-cols-1 gap-1 bg-surface/70">
                        {accessibleSalesPipelines.map((pipe) => {
                          const pipePath =
                            pipe.id === "default"
                              ? withRoom("/sales")
                              : withRoom(`/sales?pipeline=${encodeURIComponent(pipe.id)}`);
                          const isSubActive = onSalesRoute && activeSalesPipeId === pipe.id;
                          return (
                            <NavLink
                              key={pipe.id}
                              to={pipePath}
                              tabIndex={mobileSalesOpen ? 0 : -1}
                              onClick={() => setMore(false)}
                              onMouseEnter={() => warmNavTarget(pipePath)}
                              onPointerDown={() => warmNavTarget(pipePath)}
                              onTouchStart={() => warmNavTarget(pipePath)}
                              className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition-colors duration-150 ${
                                isSubActive
                                  ? "bg-brand/12 text-brand font-bold"
                                  : "text-ink hover:bg-surface2 font-medium"
                              }`}
                            >
                              <span className="truncate">{pipe.name}</span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {pipe.company_label && (
                                  <span className="truncate max-w-[120px] text-[10.5px] text-sub">{pipe.company_label}</span>
                                )}
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider ${
                                    pipe.pipeline_mode === "b2c"
                                      ? "bg-amber-500/12 text-amber-700 dark:text-amber-300"
                                      : "bg-surface2 text-sub"
                                  }`}
                                >
                                  {pipe.pipeline_mode === "b2c" ? "B2C" : "B2B"}
                                </span>
                              </div>
                            </NavLink>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Section 3: Pengaturan & Preferensi */}
            <div>
              <p className="mb-2 px-1 text-[11px] font-bold uppercase tracking-wider text-sub">
                {t("nav_mobile_sec_sys", "Pengaturan & Sistem")}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {sysItems.map((n) => (
                  <NavLink
                    key={n.id}
                    to={withRoom(n.to)}
                    onClick={() => setMore(false)}
                    onMouseEnter={() => warmNavTarget(withRoom(n.to))}
                    onPointerDown={() => warmNavTarget(withRoom(n.to))}
                    onTouchStart={() => warmNavTarget(withRoom(n.to))}
                    data-testid={`more-nav-${n.id}`}
                    className="flex h-12 items-center gap-2.5 rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-surface2/60 px-3.5 text-xs font-semibold text-ink hover:bg-surface2"
                  >
                    <n.icon size={18} className="text-brand shrink-0" />
                    <span>{t(`nav_${n.id}`, n.label)}</span>
                  </NavLink>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    playSound("tab");
                    savePrefs({ theme_mode: dark ? "light" : "dark" });
                  }}
                  className="flex h-12 items-center gap-2.5 rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-surface2/60 px-3.5 text-xs font-semibold text-ink hover:bg-surface2"
                >
                  {dark ? <Sun size={18} className="text-amber-500 shrink-0" /> : <Moon size={18} className="text-brand shrink-0" />}
                  <span>{dark ? t("nav_theme_light", "Mode Terang") : t("nav_theme_dark", "Mode Gelap")}</span>
                </button>
                <button
                  type="button"
                  onClick={toggleSound}
                  className="flex h-12 items-center gap-2.5 rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-surface2/60 px-3.5 text-xs font-semibold text-ink hover:bg-surface2"
                >
                  {soundOn ? <Volume2 size={18} className="text-emerald-600 shrink-0" /> : <VolumeX size={18} className="text-sub shrink-0" />}
                  <span>{soundOn ? t("nav_mobile_sound_on", "Suara: Aktif") : t("nav_mobile_sound_off", "Suara: Mute")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMore(false);
                    navigate("/login?switch=1");
                  }}
                  className="flex h-12 items-center gap-2.5 rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-surface2/60 px-3.5 text-xs font-semibold text-ink hover:bg-surface2"
                >
                  <ArrowLeftRight size={18} className="text-brand shrink-0" />
                  <span className="truncate">Ganti Akun</span>
                </button>
                <button
                  type="button"
                  onClick={logout}
                  data-testid="more-nav-logout"
                  className="flex h-12 items-center gap-2.5 rounded-2xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/60 dark:bg-rose-950/30 px-3.5 text-xs font-semibold text-rose-600 dark:text-rose-400"
                >
                  <LogOut size={18} className="shrink-0" />
                  <span>{t("nav_logout", "Keluar Akun")}</span>
                </button>
              </div>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

export default function Shell() {
  const { me, prefs, ws, tasks = [], boards = [], reloadTasks, subscribe, topNotif, closeTopNotif, platformNotices, dismissedAnnouncementIds, dismissPlatformAnnouncement } = useApp();
  const [search, setSearch] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [globalTaskDetail, setGlobalTaskDetail] = useState(null);
  const [taskDetailReady, setTaskDetailReady] = useState(false);
  const [globalSalesDeal, setGlobalSalesDeal] = useState(null);
  const [salesDrawerReady, setSalesDrawerReady] = useState(false);
  const [compact, setCompactState] = useState(() => window.innerWidth < 1024 || !!prefs?.sidebar_compact);
  const loc = useLocation();
  const chatOpen = /^(\/w\/[^/]+)?\/messages\/.+/.test(loc.pathname);
  const isMessagesRoot = /^(\/w\/[^/]+)?\/messages\/?$/.test(loc.pathname);
  const isMiniStudioRoute = /^(\/w\/[^/]+)?\/mini-studio\/?$/.test(loc.pathname);
  const isEmbeddedAsliStudio =
    isMiniStudioRoute && new URLSearchParams(loc.search).get("mode") === "aslistudio";
  const isFullBleedWorkspace = chatOpen || isMessagesRoot || isMiniStudioRoute;
  const pageTransitionKey = useMemo(() => {
    const stripped = loc.pathname.replace(/^\/w\/[a-z0-9-]+(?=\/|$)/i, "") || "/";
    if (stripped === "/messages" || stripped.startsWith("/messages/")) return "/messages";
    return stripped;
  }, [loc.pathname]);
  const [mobileViewportStyle, setMobileViewportStyle] = useState(null);
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const meRef = useRef(me);
  meRef.current = me;

  useEffect(() => {
    const timer = setTimeout(() => {
      import("../pages/tasks/TaskDetail")
        .then(() => setTaskDetailReady(true))
        .catch(() => {});
    }, 250);
    const salesTimer = setTimeout(() => {
      import("../pages/sales/SalesDealDrawer")
        .then(() => setSalesDrawerReady(true))
        .catch(() => {});
    }, 150);
    const previewTimer = setTimeout(() => {
      import("./DocumentPreviewModal").catch(() => {});
    }, 750);
    return () => {
      clearTimeout(timer);
      clearTimeout(salesTimer);
      clearTimeout(previewTimer);
    };
  }, []);

  useEffect(() => {
    setGlobalTaskDetail(null);
    setGlobalSalesDeal(null);
  }, [loc.pathname]);

  useEffect(() => {
    const matchTaskByCode = (list, rawCode) => {
      const clean = String(rawCode || "").trim().toUpperCase();
      if (!clean) return null;
      const numMatch = clean.match(/^(?:TSK|T)-(\d+)$/i);
      const numVal = numMatch ? Number(numMatch[1]) : null;
      return (
        (Array.isArray(list) ? list : []).find((t) => {
          if (!t) return false;
          const tCode = String(t.number_str || "").trim().toUpperCase();
          if (tCode && tCode === clean) return true;
          if (numVal !== null && Number(t.number) === numVal) return true;
          return false;
        }) || null
      );
    };

    const handleOpenTaskDetail = (evt) => {
      const detail = evt?.detail || {};
      const hrefMatch = String(detail.href || "").match(/[?&]task=([^&#]+)/);
      const extractedId = hrefMatch ? decodeURIComponent(hrefMatch[1]) : "";
      const directId = String(detail.id || detail.taskId || extractedId || "").trim();
      const rawCode = String(detail.code || detail.number_str || "").trim();
      const currentTasks = Array.isArray(tasksRef.current) ? tasksRef.current : [];

      const byId = directId ? currentTasks.find((t) => t && String(t.id) === directId) || null : null;
      const byCode = !byId && rawCode ? matchTaskByCode(currentTasks, rawCode) : null;
      const matched = byId || byCode;
      const resolvedId = directId || matched?.id || "";

      if (resolvedId) {
        setTaskDetailReady(true);
        setGlobalTaskDetail({
          id: resolvedId,
          initialTask: matched || (detail.initialTask?.id ? detail.initialTask : null),
        });
        return;
      }

      if (rawCode) {
        api
          .get("/tasks")
          .then((r) => {
            const list = Array.isArray(r.data) ? r.data : [];
            const found = matchTaskByCode(list, rawCode);
            if (found?.id) {
              setTaskDetailReady(true);
              setGlobalTaskDetail({ id: found.id, initialTask: found });
            } else {
              toast.info(`Detail tugas ${rawCode} tidak ditemukan.`);
            }
          })
          .catch(() => {
            toast.error(`Gagal memuat detail tugas ${rawCode}.`);
          });
      }
    };

    window.addEventListener("circle:open-task-detail", handleOpenTaskDetail);
    return () => window.removeEventListener("circle:open-task-detail", handleOpenTaskDetail);
  }, []);

  useEffect(() => {
    const fetchDealIntoDrawer = (dealId, tab = "utama", fallbackTask = null) => {
      if (!dealId) return;
      import("../pages/sales/SalesDealDrawer")
        .then(() => setSalesDrawerReady(true))
        .catch(() => {});

      const cachedOverview = readCachedSalesOverview(meRef.current?.user_id);
      const cachedDeal = Array.isArray(cachedOverview?.deals)
        ? cachedOverview.deals.find((d) => d && d.id === dealId)
        : null;

      if (cachedDeal) {
        setGlobalSalesDeal({
          deal: cachedDeal,
          tab: tab || "utama",
          directory: Array.isArray(cachedOverview?.users) ? cachedOverview.users : [],
          customBottlenecks: Array.isArray(cachedOverview?.custom_bottlenecks)
            ? cachedOverview.custom_bottlenecks
            : [],
          loading: false,
        });
      } else {
        setGlobalSalesDeal({
          deal: null,
          dealId,
          tab: tab || "utama",
          directory: Array.isArray(cachedOverview?.users) ? cachedOverview.users : [],
          customBottlenecks: Array.isArray(cachedOverview?.custom_bottlenecks)
            ? cachedOverview.custom_bottlenecks
            : [],
          fallbackTask,
          loading: true,
        });
      }

      api
        .get(`/sales/deals/${encodeURIComponent(dealId)}`)
        .then((r) => {
          if (r.data?.deal) {
            setGlobalSalesDeal((prev) => {
              if (prev && prev.dealId && prev.dealId !== dealId && prev.deal?.id !== dealId) {
                return prev;
              }
              return {
                deal: r.data.deal,
                tab: prev?.tab || tab || "utama",
                directory: Array.isArray(r.data.directory) ? r.data.directory : [],
                customBottlenecks: Array.isArray(r.data.custom_bottlenecks) ? r.data.custom_bottlenecks : [],
                loading: false,
              };
            });
          } else if (fallbackTask?.id) {
            setGlobalSalesDeal(null);
            setTaskDetailReady(true);
            setGlobalTaskDetail({ id: fallbackTask.id, initialTask: fallbackTask });
          } else {
            setGlobalSalesDeal(null);
          }
        })
        .catch((err) => {
          if (!cachedDeal) {
            setGlobalSalesDeal(null);
            if (fallbackTask?.id) {
              setTaskDetailReady(true);
              setGlobalTaskDetail({ id: fallbackTask.id, initialTask: fallbackTask });
            } else {
              toast.error(err?.response?.data?.detail || "Gagal membuka detail deal.");
            }
          }
        });
    };

    const handleOpenSalesDeal = (evt) => {
      const detail = evt?.detail || {};
      const dealId = String(detail.dealId || detail.id || "").trim();
      const tab = String(detail.tab || "utama").trim() || "utama";
      const fallbackTask = detail.fallbackTask || null;
      if (dealId) {
        fetchDealIntoDrawer(dealId, tab, fallbackTask);
      } else if (fallbackTask?.id) {
        setTaskDetailReady(true);
        setGlobalTaskDetail({ id: fallbackTask.id, initialTask: fallbackTask });
      }
    };

    window.addEventListener("circle:open-sales-deal", handleOpenSalesDeal);
    return () => window.removeEventListener("circle:open-sales-deal", handleOpenSalesDeal);
  }, []);

  useEffect(() => {
    const openDealId = globalSalesDeal?.deal?.id;
    if (!openDealId || typeof subscribe !== "function") return undefined;
    return subscribe((e) => {
      if (e.type === "sales:changed" && (!e.deal_id || e.deal_id === openDealId)) {
        api
          .get(`/sales/deals/${encodeURIComponent(openDealId)}`, { noCache: true })
          .then((r) => {
            if (r.data?.deal) {
              setGlobalSalesDeal((prev) =>
                prev && prev.deal?.id === openDealId
                  ? {
                      ...prev,
                      deal: r.data.deal,
                      directory: Array.isArray(r.data.directory) ? r.data.directory : prev.directory,
                      customBottlenecks: Array.isArray(r.data.custom_bottlenecks)
                        ? r.data.custom_bottlenecks
                        : prev.customBottlenecks,
                    }
                  : prev
              );
            }
          })
          .catch(() => {});
      }
    });
  }, [globalSalesDeal?.deal?.id, subscribe]);

  useEffect(() => {
    if (!chatOpen || typeof window === "undefined") {
      setMobileViewportStyle(null);
      return undefined;
    }
    const vv = window.visualViewport;
    if (!vv || window.innerWidth >= 768) {
      setMobileViewportStyle(null);
      return undefined;
    }
    const syncViewport = () => {
      if (window.innerWidth >= 768) {
        setMobileViewportStyle(null);
        return;
      }
      const h = Math.round(vv.height);
      const top = Math.max(0, Math.round(vv.offsetTop));
      setMobileViewportStyle({ height: `${h}px`, maxHeight: `${h}px`, top: `${top}px`, bottom: "auto" });
    };
    syncViewport();
    vv.addEventListener("resize", syncViewport);
    vv.addEventListener("scroll", syncViewport);
    window.addEventListener("resize", syncViewport);
    return () => {
      vv.removeEventListener("resize", syncViewport);
      vv.removeEventListener("scroll", syncViewport);
      window.removeEventListener("resize", syncViewport);
    };
  }, [chatOpen]);

  useEffect(() => {
    const k = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch(true);
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  useEffect(() => {
    const r = () => window.innerWidth < 1024 && setCompactState(true);
    window.addEventListener("resize", r);
    return () => window.removeEventListener("resize", r);
  }, []);
  const setCompact = setCompactState;
  const resolvedThemeMode = resolveMode(prefs?.theme_mode || ws?.theme?.default_mode || "light");
  const effectiveBackground = prefs?.background || ws?.theme?.default_background;
  const seasonalTheme = useSeasonalTheme(me?.join_date);
  const pageBgLayer = useMemo(
    () =>
      bgLayer(
        effectiveBackground,
        effectiveBackground?.file_id ? fileUrl(effectiveBackground.file_id) : null,
        resolvedThemeMode
      ),
    [effectiveBackground, resolvedThemeMode]
  );

  const mainScrollRef = useRef(null);
  const scrollProgressBarRef = useRef(null);
  const [headerScrolled, setHeaderScrolled] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);

  // Mark initial mobile landing once Messages (or any non-index route) commits so tapping Dashboard never bounces back
  useEffect(() => {
    const stripped = loc.pathname.replace(/^\/w\/[a-z0-9-]+(?=\/|$)/i, "") || "/";
    if (stripped !== "/") {
      try { sessionStorage.setItem("asli_mobile_initial_landed_v1", "1"); } catch {}
    }
  }, [loc.pathname]);

  // Reset scroll to top BEFORE paint when switching top-level pages to prevent 1-frame scroll-jump glitches
  useLayoutEffect(() => {
    const el = mainScrollRef.current;
    if (el && !chatOpen && !isMessagesRoot) {
      el.scrollTo?.({ top: 0, behavior: "instant" });
      el.scrollTop = 0;
    }
    setHeaderScrolled(false);
    setShowBackToTop(false);
    if (scrollProgressBarRef.current) {
      scrollProgressBarRef.current.style.transform = "scaleX(0)";
      scrollProgressBarRef.current.style.opacity = "0";
    }
  }, [pageTransitionKey, chatOpen, isMessagesRoot]);

  // Passive rAF-throttled scroll progress hairline + header elevation + back-to-top trigger
  useEffect(() => {
    const el = mainScrollRef.current;
    if (!el || chatOpen || isMessagesRoot) return undefined;

    let rafId = 0;
    const syncScroll = () => {
      rafId = 0;
      const top = el.scrollTop || 0;
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      const bar = scrollProgressBarRef.current;
      if (bar) {
        if (maxScroll > 48 && top > 6) {
          const pct = Math.min(1, Math.max(0, top / maxScroll));
          bar.style.transform = `scaleX(${pct.toFixed(4)})`;
          bar.style.opacity = "1";
        } else {
          bar.style.transform = "scaleX(0)";
          bar.style.opacity = "0";
        }
      }
      setHeaderScrolled((prev) => (prev === (top > 10) ? prev : top > 10));
      setShowBackToTop((prev) => (prev === (top > 340) ? prev : top > 340));
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(syncScroll);
    };

    syncScroll();
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [loc.pathname, chatOpen, isMessagesRoot]);

  return (
    <>
      <TopNotificationPopup notif={topNotif} onClose={closeTopNotif} />
      <GpsAutoActivatePrompt />
      <HolidayGreetingModal mode={resolvedThemeMode} />
      <ProfileCompletionReminderModal />
      <OfflineIndicator />
      <div aria-hidden="true" className="md:hidden fixed inset-x-0 top-0 z-50 h-[env(safe-area-inset-top,0px)] bg-surface pointer-events-none" />
      <div
        style={mobileViewportStyle || undefined}
        className="fixed inset-0 flex h-[100dvh] max-h-[100dvh] w-full max-w-[100vw] bg-surface md:bg-background overflow-hidden overscroll-none print:static print:h-auto print:max-h-none print:overflow-visible"
      >
        <Sidebar compact={compact} setCompact={setCompact} openSearch={() => setSearch(true)} />
        <div className={`relative flex h-full max-h-full min-w-0 flex-1 flex-col overflow-hidden transition-[margin] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${compact ? "md:ml-[76px]" : "md:ml-[248px]"} md:mr-[60px] print:!ml-0 print:!mr-0 print:h-auto print:max-h-none print:overflow-visible`}>
          {/* Unified Workspace Background Layer (consistent with Dashboard across all menus) */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden print:hidden">
            <div className="absolute inset-0" style={pageBgLayer.base} />
            <div className="absolute inset-0" style={pageBgLayer.overlay} />
            <SeasonalAmbientOverlay
              theme={seasonalTheme}
              mode={resolvedThemeMode}
              subdued={chatOpen || isMessagesRoot}
            />
          </div>
          {!chatOpen && <MobileNav openSearch={() => setSearch(true)} scrolled={headerScrolled} />}
          {!chatOpen && !isMessagesRoot && (
            <div
              aria-hidden="true"
              className="pointer-events-none relative z-30 h-0 w-full print:hidden"
            >
              <div
                ref={scrollProgressBarRef}
                data-testid="workspace-scroll-progress"
                className="asli-scroll-progress absolute inset-x-0 top-0 h-[2.5px] bg-gradient-to-r from-brand via-rose-400 to-amber-400"
              />
            </div>
          )}
          <main
            ref={mainScrollRef}
            data-scroll-container="workspace"
            className={`relative z-10 min-w-0 min-h-0 flex-1 w-full max-w-full bg-transparent overflow-x-hidden overscroll-y-contain ${
              isFullBleedWorkspace
                ? "overflow-hidden"
                : "overflow-y-auto pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0"
            } print:!pb-0 print:overflow-visible print:bg-white`}
          >
            <div className={`${isFullBleedWorkspace ? "h-full max-h-full" : "min-h-full"} w-full max-w-full min-w-0 overflow-x-clip`}>
              {!isEmbeddedAsliStudio &&
                (platformNotices?.maintenance?.enabled ||
                  (platformNotices?.announcements || []).some((a) => !dismissedAnnouncementIds?.includes(a.id))) && (
                <div className="space-y-2 px-4 pt-3 sm:px-6 print:hidden" data-testid="platform-notices-bar">
                  {platformNotices?.maintenance?.enabled && (
                    <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50/95 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-100">
                      <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-600" />
                      <div className="min-w-0 flex-1">
                        <span className="font-extrabold">Mode Pemeliharaan: </span>
                        <span>{platformNotices.maintenance.message}</span>
                      </div>
                    </div>
                  )}
                  {(platformNotices?.announcements || [])
                    .filter((a) => !dismissedAnnouncementIds?.includes(a.id))
                    .map((a) => (
                      <div
                        key={a.id}
                        className={`flex items-start gap-2.5 rounded-2xl border px-4 py-2.5 text-xs ${
                          a.severity === "maintenance"
                            ? "border-rose-300 bg-rose-50/95 text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-100"
                            : a.severity === "warning"
                            ? "border-amber-300 bg-amber-50/95 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100"
                            : "border-blue-200 bg-blue-50/95 text-blue-900 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-100"
                        }`}
                      >
                        <Megaphone size={15} className="mt-0.5 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <span className="font-extrabold">{a.title}: </span>
                          <span>{a.message}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => dismissPlatformAnnouncement?.(a.id)}
                          aria-label="Tutup pengumuman"
                          className="shrink-0 rounded-lg p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                </div>
              )}
              <Suspense fallback={<div className="min-h-[40vh]" />}>
                <div
                  key={pageTransitionKey}
                  className={`${isFullBleedWorkspace ? "h-full max-h-full" : "min-h-full"} animate-route-enter`}
                >
                  <Outlet />
                </div>
              </Suspense>
            </div>
          </main>
          {!isFullBleedWorkspace && (
            <button
              type="button"
              onClick={() => mainScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" })}
              aria-label="Kembali ke atas"
              title="Kembali ke atas"
              data-testid="scroll-back-to-top"
              className={`asli-back-to-top fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:right-[76px] md:bottom-6 z-30 inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-surface/95 text-ink shadow-lg backdrop-blur-md hover:border-brand/40 hover:text-brand cursor-pointer print:hidden ${
                showBackToTop
                  ? "pointer-events-auto translate-y-0 opacity-100 scale-100"
                  : "pointer-events-none translate-y-3 opacity-0 scale-95"
              }`}
            >
              <ArrowUp size={17} strokeWidth={2.4} />
            </button>
          )}
        </div>
        <NotificationRail open={notifOpen} setOpen={setNotifOpen} />
      </div>
      {search && (
        <Suspense fallback={null}>
          <SearchDialog open={search} onOpenChange={setSearch} />
        </Suspense>
      )}
      {(taskDetailReady || globalTaskDetail?.id) && (
        <Suspense fallback={null}>
          <TaskDetail
            id={globalTaskDetail?.id || null}
            initialTask={globalTaskDetail?.initialTask || null}
            boards={boards}
            onClose={() => setGlobalTaskDetail(null)}
            onChanged={() => reloadTasks?.({ silent: true })}
          />
        </Suspense>
      )}
      {(salesDrawerReady || Boolean(globalSalesDeal)) && (
        <Suspense
          fallback={
            globalSalesDeal ? (
              <Sheet open onOpenChange={(nextOpen) => !nextOpen && setGlobalSalesDeal(null)}>
                <SheetContent
                  side="right"
                  className="flex w-full flex-col gap-0 overflow-hidden bg-surface p-0 sm:max-w-[770px]"
                >
                  <SheetHeader className="shrink-0 space-y-1 border-b border-border bg-surface2/35 px-4 pt-5 pb-4 sm:px-6 sm:pt-6 sm:pb-5 text-left">
                    <SheetTitle className="text-base font-extrabold text-ink">
                      {globalSalesDeal?.deal?.company_name ||
                        globalSalesDeal?.fallbackTask?.title ||
                        "Memuat Detail Deal..."}
                    </SheetTitle>
                  </SheetHeader>
                  <div className="flex-1 space-y-4 p-6 animate-pulse">
                    <div className="h-9 w-2/3 rounded-xl bg-surface2" />
                    <div className="h-28 w-full rounded-2xl bg-surface2" />
                    <div className="h-40 w-full rounded-2xl bg-surface2" />
                  </div>
                </SheetContent>
              </Sheet>
            ) : null
          }
        >
          <SalesDealDrawer
            open={Boolean(globalSalesDeal)}
            loading={Boolean(globalSalesDeal?.loading && !globalSalesDeal?.deal)}
            loadingTitle={
              globalSalesDeal?.fallbackTask?.title ||
              globalSalesDeal?.deal?.company_name ||
              ""
            }
            deal={globalSalesDeal?.deal || null}
            initialTab={globalSalesDeal?.tab || "utama"}
            directory={globalSalesDeal?.directory || []}
            customBottlenecks={globalSalesDeal?.customBottlenecks || []}
            onCustomBottlenecksChanged={(nextCustom) =>
              setGlobalSalesDeal((prev) => (prev ? { ...prev, customBottlenecks: nextCustom } : prev))
            }
            me={me}
            canDelete={me?.role === "super_admin" || me?.role === "workspace_admin"}
            onClose={() => setGlobalSalesDeal(null)}
            onSaved={(savedDeal) => {
              if (savedDeal?.id) {
                setGlobalSalesDeal((prev) => (prev ? { ...prev, deal: savedDeal, loading: false } : prev));
              }
              reloadTasks?.({ silent: true });
            }}
            onDeleted={() => {
              setGlobalSalesDeal(null);
              reloadTasks?.({ silent: true });
            }}
          />
        </Suspense>
      )}
    </>
  );
}
