import { api, fileUrl } from "./api";
import { hydratePostsCache } from "./workspaceCaches";
import { prewarmImages } from "./imagePreloader";
import { OWNER_CONSOLE_PATH } from "./roomContext";

// Shared dynamic import loaders so React.lazy routes and hover-prefetching share identical chunks.
export const routeLoaders = {
  "/login": () => import("../pages/Login"),
  "/": () => import("../pages/Dashboard"),
  "/beranda": () => import("../pages/Beranda"),
  "/messages": () => import("../pages/Messages"),
  "/groups": () => import("../pages/Groups"),
  "/directory": () => import("../pages/Directory"),
  "/employee": () => import("../pages/Employees"),
  "/people": () => import("../pages/Profile"),
  "/org": () => import("../pages/Org"),
  "/tasks": () => import("../pages/Tasks"),
  "/schedule": () => import("../pages/Schedule"),
  "/projects": () => import("../pages/Projects"),
  "/marketplace": () => import("../pages/Marketplace"),
  "/archives": () => import("../pages/EmployeeArchives"),
  "/hr": () => import("../pages/hr/HRHub"),
  "/sales": () => import("../pages/sales/SalesPipeline"),
  "/marketing": () => import("../pages/marketing/MarketingHub"),
  "/settings": () => import("../pages/Settings"),
  "/onboarding": () => import("../pages/Onboarding"),
  "/setup": () => import("../pages/RoomSetupWizard"),
  [OWNER_CONSOLE_PATH]: () => import("../pages/PlatformOwnerConsole"),
};

const prefetched = new Set();
const dataPrefetchTimestamps = new Map();

function normalizeRoutePath(path) {
  if (!path || typeof path !== "string") return "";
  const cleaned = path.replace(/^\/w\/[a-z0-9-]+(?=\/|$)/i, "") || "/";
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

// Warm the primary read-only API endpoint for a menu item on hover/touchstart
// so data is already in the short-TTL RAM cache by the time the click completes.
export function prefetchRouteData(path) {
  const normalized = normalizeRoutePath(path);
  if (!normalized) return;
  const now = Date.now();
  const lastAt = dataPrefetchTimestamps.get(normalized) || 0;
  if (now - lastAt < 8000) return;
  dataPrefetchTimestamps.set(normalized, now);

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
    case "/archives":
      warm("/employee-archives");
      break;
    case "/hr":
      warm("/hr/overview", { year: new Date().getFullYear() });
      break;
    case "/sales":
      warm("/sales/overview");
      break;
    case "/marketing":
      warm("/marketing/overview", { range: "4w", brand: "all" });
      break;
    case "/org":
      warm("/org/units");
      break;
    case "/settings":
      warm("/admin/users");
      warm("/admin/access-requests");
      break;
    case "/":
      warm("/boards");
      break;
    default:
      break;
  }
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
  // Warm all sidebar workspace chunks rapidly in small parallel batches right after first paint
  // so every menu switch renders instantaneously without waiting for chunk downloads.
  const allTargets = [
    "/",
    "/sales",
    "/marketing",
    "/settings",
    "/tasks",
    "/hr",
    "/org",
    "/employee",
    "/projects",
    "/schedule",
    "/groups",
    "/directory",
    "/archives",
    "/marketplace",
    "/people",
  ];
  const BATCH_SIZE = 4;
  const runBatch = (idx) => {
    if (idx >= allTargets.length) return;
    const end = Math.min(allTargets.length, idx + BATCH_SIZE);
    for (let i = idx; i < end; i++) {
      preloadRoute(allTargets[i]);
    }
    if (end < allTargets.length) {
      setTimeout(() => runBatch(end), 75);
    }
  };
  const scheduleIdleStart = () => {
    if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(() => runBatch(0), { timeout: 1100 });
    } else {
      setTimeout(() => runBatch(0), 650);
    }
  };
  setTimeout(scheduleIdleStart, 450);
}
