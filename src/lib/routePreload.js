import { api, fileUrl } from "./api";
import { hydratePostsCache } from "./workspaceCaches";
import { prewarmImages } from "./imagePreloader";
import { OWNER_CONSOLE_PATH } from "./roomContext";
import { writeCachedSalesOverview } from "./salesCache";
import { writeCachedBookingOverview } from "./bookingCache";
import { writeCachedMarketingSocial } from "./marketingCache";
import { writeCachedLibraryOverview } from "./libraryCache";
import { writeCachedMiniStudioOverview } from "./miniStudioCache";

// Shared dynamic import loaders so React.lazy routes and hover-prefetching share identical chunks.
export const routeLoaders = {
  "/login": () => import("../pages/Login"),
  "/": () => import("../pages/Dashboard"),
  "/beranda": () => import("../pages/Beranda"),
  "/messages": () => import("../pages/Messages"),
  "/groups": () => import("../pages/Groups"),
  "/directory": () => import("../pages/Directory"),
  "/employee": () => import("../pages/Org"),
  "/people": () => import("../pages/Profile"),
  "/org": () => import("../pages/Org"),
  "/tasks": () => import("../pages/Tasks"),
  "/schedule": () => import("../pages/Schedule"),
  "/projects": () => import("../pages/Projects"),
  "/marketplace": () => import("../pages/Marketplace"),
  "/games": () => import("../pages/games/GamesHub"),
  "/live-quiz": () => import("../pages/games/LiveQuizApp"),
  "/live-quiz/host": () => import("../pages/games/LiveQuizHost"),
  "/quiz/join": () => import("../pages/games/LiveQuizJoin"),
  "/archives": () => import("../pages/EmployeeArchives"),
  "/hr": () => import("../pages/hr/HRHub"),
  "/sales": () => import("../pages/sales/SalesPipeline"),
  "/doc-vault": () => import("../pages/documents/DocumentVault"),
  "/bookings": () => import("../pages/booking/BookingHub"),
  "/marketing": () => import("../pages/marketing/MarketingHub"),
  "/mini-studio": () => import("../pages/studio/MiniStudioPage"),
  "/aslistudio": () => import("../pages/asli-studio/AsliStudioConsole"),
  "/asli-studio": () => import("../pages/asli-studio/AsliStudioConsole"),
  "/settings": () => import("../pages/Settings"),
  "/onboarding": () => import("../pages/Onboarding"),
  "/setup": () => import("../pages/RoomSetupWizard"),
  [OWNER_CONSOLE_PATH]: () => import("../pages/PlatformOwnerConsole"),
};

const prefetched = new Set();
const dataPrefetchTimestamps = new Map();

function normalizeRoutePath(path) {
  if (!path || typeof path !== "string") return "";
  if (path === "__shell__") return "__shell__";
  const noQuery = path.split("?")[0].replace(/\/+$/, "") || "/";
  if (routeLoaders[noQuery]) return noQuery;
  if (noQuery === OWNER_CONSOLE_PATH || noQuery.startsWith(`${OWNER_CONSOLE_PATH}/`)) {
    return OWNER_CONSOLE_PATH;
  }
  const cleaned = noQuery.replace(/^\/w\/[a-z0-9-]+(?=\/|$)/i, "") || "/";
  return cleaned === "/" ? "/" : `/${cleaned.split("/").filter(Boolean)[0] || ""}`;
}

export function preloadRoute(path) {
  const normalized = normalizeRoutePath(path);
  if (!normalized || prefetched.has(normalized)) return;
  const loader = routeLoaders[normalized];
  if (!loader) return;
  prefetched.add(normalized);
  try {
    void loader().catch(() => {
      prefetched.delete(normalized);
    });
  } catch {
    prefetched.delete(normalized);
  }
}

/**
 * Kick off Shell + active route chunk downloads in parallel right when the entry script
 * starts, eliminating the sequential index -> Shell -> Page lazy-loading waterfall.
 */
export function preloadInitialRoute(pathname) {
  if (!pathname || typeof pathname !== "string") return;
  const normalized = normalizeRoutePath(pathname);
  if (normalized && routeLoaders[normalized]) {
    preloadRoute(normalized);
  }
}

// Warm the primary read-only API endpoint for a menu item on hover/touchstart
// so data is already in the short-TTL RAM cache by the time the click completes.
export function prefetchRouteData(path) {
  const normalized = normalizeRoutePath(path);
  if (!normalized) return;
  const qsIdx = typeof path === "string" ? path.indexOf("?") : -1;
  const queryStr = qsIdx >= 0 ? path.slice(qsIdx + 1) : "";
  const pipeId =
    normalized === "/sales"
      ? String(new URLSearchParams(queryStr).get("pipeline") || "").trim() || "default"
      : "";
  const throttleKey = normalized === "/sales" ? `/sales::${pipeId}` : normalized;
  const now = Date.now();
  const lastAt = dataPrefetchTimestamps.get(throttleKey) || 0;
  if (now - lastAt < 8000) return;
  dataPrefetchTimestamps.set(throttleKey, now);

  const warm = (url, params) => {
    api.get(url, params ? { params } : undefined).catch(() => {});
  };

  switch (normalized) {
    case "/messages":
      warm("/conversations");
      break;
    case "/groups":
      warm("/groups/browse");
      break;
    case "/projects":
      warm("/projects");
      break;
    case "/schedule":
      warm("/meetings");
      break;
    case "/directory":
      warm("/drive-shortcuts");
      break;
    case "/beranda":
      api.get("/posts").then((r) => {
        if (Array.isArray(r?.data)) {
          hydratePostsCache(r.data, undefined);
          const urls = [];
          for (const p of r.data.slice(0, 10)) {
            for (const att of p?.attachments || []) {
              if (att?.id) urls.push(fileUrl(att.id));
            }
          }
          if (urls.length > 0) {
            prewarmImages(urls, { concurrency: 6, maxCount: 24, optimizeAsAvatar: false });
          }
        }
      }).catch(() => {});
      api.get("/posts/trending").then((r) => {
        if (Array.isArray(r?.data)) hydratePostsCache(undefined, r.data);
      }).catch(() => {});
      break;
    case "/tasks":
      warm("/boards");
      warm("/tasks");
      break;
    case "/employee":
    case "/people":
      warm("/users");
      break;
    case "/marketplace":
      warm("/marketplace/state");
      break;
    case "/games":
      warm("/live-quiz/overview");
      break;
    case "/archives":
      warm("/employee-archives");
      break;
    case "/hr":
      warm("/hr/overview", { year: new Date().getFullYear() });
      break;
    case "/sales":
      if (pipeId.startsWith("b2c")) {
        api
          .get("/bookings/overview")
          .then((r) => {
            if (r?.data) writeCachedBookingOverview(r.data, null);
          })
          .catch(() => {});
        break;
      }
      api
        .get("/sales/overview", pipeId !== "default" ? { params: { pipeline_id: pipeId } } : undefined)
        .then((r) => {
          if (r?.data) {
            writeCachedSalesOverview(r.data, null, r.data.active_pipeline_id || pipeId || "default");
          }
        })
        .catch(() => {});
      break;
    case "/doc-vault":
      api
        .get("/document-vault/overview")
        .then((r) => {
          if (r?.data) writeCachedLibraryOverview(r.data, null);
        })
        .catch(() => {});
      break;
    case "/marketing":
      api
        .get("/marketing/social-dashboard")
        .then((r) => {
          if (r?.data) {
            writeCachedMarketingSocial(r.data, null);
          }
        })
        .catch(() => {});
      break;
    case "/mini-studio": {
      const now = new Date();
      const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      api
        .get("/mini-studio/overview", { params: { month: monthKey } })
        .then((r) => {
          if (r?.data) writeCachedMiniStudioOverview(r.data, null, monthKey);
        })
        .catch(() => {});
      break;
    }
    case "/bookings":
      api
        .get("/bookings/overview")
        .then((r) => {
          if (r?.data) writeCachedBookingOverview(r.data, null);
        })
        .catch(() => {});
      break;
    case "/org":
      warm("/org/units");
      break;
    case "/settings":
      break;
    case "/":
      warm("/boards");
      break;
    default:
      break;
  }
}

let entryRoutesPreloaded = false;
export function preloadWorkspaceEntryRoutes() {
  if (entryRoutesPreloaded) return;
  entryRoutesPreloaded = true;
  if (typeof navigator !== "undefined" && navigator.connection) {
    const conn = navigator.connection;
    if (conn.saveData || conn.effectiveType === "slow-2g" || conn.effectiveType === "2g") {
      return;
    }
  }
  preloadRoute("/");
  preloadRoute("/setup");
}

let allRoutesPreloaded = false;
export function preloadAllRoutes() {
  if (allRoutesPreloaded) return;
  allRoutesPreloaded = true;
  if (import.meta.env.DEV) {
    return;
  }
  if (typeof navigator !== "undefined" && navigator.connection) {
    const conn = navigator.connection;
    if (conn.saveData || conn.effectiveType === "slow-2g" || conn.effectiveType === "2g") {
      return;
    }
  }
  // Gently warm only the 3 highest-frequency routes during true browser idle
  // so initial load bandwidth and CPU remain dedicated to the active view.
  // All other routes preload on hover/pointerdown via Sidebar navigation.
  const coreTargets = ["/", "/messages", "/tasks", "/people"];
  const scheduleIdleStart = () => {
    const warmCore = () => {
      coreTargets.forEach((route, idx) => {
        setTimeout(() => preloadRoute(route), idx * 180);
      });
    };
    if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(warmCore, { timeout: 3500 });
    } else {
      setTimeout(warmCore, 1500);
    }
  };
  setTimeout(scheduleIdleStart, 1800);
}
