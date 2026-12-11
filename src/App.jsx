import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { Component, Suspense, lazy, useEffect, useRef, useState } from "react";
import { Toaster } from "./components/ui/sonner";
import { AppProvider, useApp } from "./context/AppContext";
import { routeLoaders } from "./lib/routePreload";
import { isValidRoomSlug, OWNER_CONSOLE_PATH, roomStorageKey } from "./lib/roomContext";
import { DOC_PREVIEW_EVENT } from "./lib/docPreview";
import NotFoundPage from "./components/NotFoundPage";
import GlobalImageCropper from "./components/GlobalImageCropper";

function Spinner({ label = "Memuat..." }) {
  return (
    <div className="flex min-h-[60vh] w-full flex-col items-center justify-center gap-3 p-6 text-sub">
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-brand/25 border-t-brand" />
      {label ? <p className="text-xs font-semibold tracking-tight opacity-80">{label}</p> : null}
    </div>
  );
}

function isChunkLoadError(err) {
  const msg = String(err?.message || err || "");
  return (
    err?.name === "ChunkLoadError" ||
    /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i.test(msg)
  );
}

function canTriggerChunkReload(key) {
  if (typeof window === "undefined") return false;
  const now = Date.now();
  try {
    const retryKey = `chunk_retry_${key}`;
    if (sessionStorage.getItem(retryKey) === "1") return false;
    const lastTs = Number(sessionStorage.getItem("circle_chunk_reload_ts") || "0");
    if (now - lastTs < 30000) return false;
    sessionStorage.setItem(retryKey, "1");
    sessionStorage.setItem("circle_chunk_reload_ts", String(now));
    return true;
  } catch {
    const marker = `__chunk_reload_${key}__`;
    if (String(window.name || "").includes(marker)) return false;
    try {
      window.name = `${window.name || ""}${marker}`;
    } catch {}
    return true;
  }
}

async function purgeStaleAppCaches() {
  try {
    if (typeof caches !== "undefined" && typeof caches.keys === "function") {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => /html-nav-cache|workbox-precache|vite-immutable-chunks/i.test(k))
          .map((k) => caches.delete(k).catch(() => false))
      );
    }
  } catch {}
}

function lazyWithRetry(loader, key = "route") {
  return lazy(async () => {
    try {
      const mod = await loader();
      try { sessionStorage.removeItem(`chunk_retry_${key}`); } catch {}
      return mod;
    } catch (firstErr) {
      if (isChunkLoadError(firstErr)) {
        await new Promise((r) => setTimeout(r, 250));
        try {
          const retryMod = await loader();
          try { sessionStorage.removeItem(`chunk_retry_${key}`); } catch {}
          return retryMod;
        } catch (secondErr) {
          if (canTriggerChunkReload(key)) {
            await purgeStaleAppCaches();
            window.location.reload();
            return new Promise(() => {});
          }
          throw secondErr;
        }
      }
      throw firstErr;
    }
  });
}

const Shell = lazyWithRetry(routeLoaders["__shell__"], "shell");
const Dashboard = lazyWithRetry(routeLoaders["/"], "dashboard");
const Beranda = lazyWithRetry(routeLoaders["/beranda"], "beranda");
const Messages = lazyWithRetry(routeLoaders["/messages"], "messages");
const Login = lazyWithRetry(routeLoaders["/login"], "login");
const Tasks = lazyWithRetry(routeLoaders["/tasks"], "tasks");
const Projects = lazyWithRetry(routeLoaders["/projects"], "projects");
const EmployeeArchives = lazyWithRetry(routeLoaders["/archives"], "archives");
const HRHub = lazyWithRetry(routeLoaders["/hr"], "hr");
const SalesPipeline = lazyWithRetry(routeLoaders["/sales"], "sales");
const MarketingHub = lazyWithRetry(routeLoaders["/marketing"], "marketing");

const PlatformOwnerConsole = lazyWithRetry(routeLoaders[OWNER_CONSOLE_PATH], "platform_owner");
const Groups = lazyWithRetry(routeLoaders["/groups"], "groups");
const Directory = lazyWithRetry(routeLoaders["/directory"], "directory");
const Profile = lazyWithRetry(routeLoaders["/people"], "people");
const Org = lazyWithRetry(routeLoaders["/org"], "org");
const Settings = lazyWithRetry(routeLoaders["/settings"], "settings");
const Onboarding = lazyWithRetry(routeLoaders["/onboarding"], "onboarding");
const RoomSetupWizard = lazyWithRetry(routeLoaders["/setup"], "room_setup");
const Schedule = lazyWithRetry(routeLoaders["/schedule"], "schedule");
const Marketplace = lazyWithRetry(routeLoaders["/marketplace"], "marketplace");
const PublicOfferingPage = lazyWithRetry(() => import("./pages/hr/PublicOfferingPage"), "public_offering");
const NotificationList = lazyWithRetry(
  () => import("./components/NotificationPanel").then((m) => ({ default: m.NotificationList })),
  "notifications"
);
const DocumentPreviewModal = lazyWithRetry(() => import("./components/DocumentPreviewModal"), "doc_preview");

function RouteFallback() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setVisible(true), 60);
    return () => clearTimeout(id);
  }, []);
  if (!visible) return <div className="min-h-[40vh]" />;
  return (
    <div className="relative min-h-[50vh] w-full">
      <div className="h-0.5 w-full overflow-hidden bg-brand/15">
        <div className="h-full w-1/3 animate-pulse bg-brand" />
      </div>
      <div className="flex min-h-[48vh] items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand/25 border-t-brand" />
      </div>
    </div>
  );
}

function ErrorFallback({ onReload, onResetCache }) {
  const { t } = useApp() || {};
  const tr = t || ((_k, fb) => fb || _k);
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background p-6 text-center text-ink">
      <p className="text-base font-bold">{tr("err_page_title", "Terjadi kendala saat memuat halaman.")}</p>
      <p className="max-w-sm text-xs text-sub">
        {tr("err_page_hint", "Coba muat ulang halaman, atau bersihkan cache aplikasi jika tampilan masih bermasalah.")}
      </p>
      <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={onReload}
          className="btn-accent h-10 px-5 text-xs font-bold cursor-pointer"
        >
          {tr("err_reload_btn", "Muat Ulang Halaman")}
        </button>
        <button
          type="button"
          onClick={onResetCache}
          className="h-10 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
        >
          {tr("err_reset_cache_btn", "Bersihkan Cache & Masuk Ulang")}
        </button>
      </div>
    </div>
  );
}

class AppErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(error, info) {
    console.error("AppErrorBoundary caught error:", error, info);
  }
  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }
  render() {
    if (this.state.hasError) {
      return (
        <ErrorFallback
          onReload={async () => {
            await purgeStaleAppCaches();
            this.setState({ hasError: false });
            window.location.reload();
          }}
          onResetCache={async () => {
            await purgeStaleAppCaches();
            try {
              const keysToClear = [];
              for (let i = 0; i < localStorage.length; i += 1) {
                const k = localStorage.key(i);
                if (
                  k &&
                  (k.includes("circle_session_cache") ||
                    k.includes("circle_user_prefs") ||
                    k.includes("circle_dashboard_layout") ||
                    k.includes("asli_sales_overview_cache") ||
                    k.includes("circle_tasks_cache") ||
                    k.includes("circle_convs_cache"))
                ) {
                  keysToClear.push(k);
                }
              }
              keysToClear.forEach((k) => {
                try { localStorage.removeItem(k); } catch {}
              });
              sessionStorage.clear();
            } catch {}
            window.location.assign("/login");
          }}
        />
      );
    }
    return this.props.children;
  }
}

function RouteErrorBoundary({ children }) {
  const location = useLocation();
  return <AppErrorBoundary resetKey={location.pathname}>{children}</AppErrorBoundary>;
}

function AuthCallback() {
  const done = useRef(false);
  const navigate = useNavigate();
  const { setSession, t } = useApp();
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    window.history.replaceState(null, "", window.location.pathname);
    setSession(null);
    navigate("/login", { replace: true });
  }, [navigate, setSession]);
  return <Spinner label={t("err_signing_in", "Signing you in")} />;
}

function Protected({ children }) {
  const { session, currentRoomSlug, t } = useApp();
  if (session === undefined) return <Spinner label={t("err_loading_circle", "Loading aslispace")} />;
  if (!session?.user?.user_id) return <Navigate to="/login" replace />;
  if (session.user?.needs_onboarding) {
    return (
      <Suspense fallback={<Spinner label={t("err_loading_page", "Memuat halaman")} />}>
        <Onboarding />
      </Suspense>
    );
  }
  const needsCreatorSetup =
    session.user?.role === "super_admin" &&
    session.workspace?.onboarding_setup_completed === false;
  const needsMemberSetup =
    session.user?.personal_setup_pending === true &&
    session.prefs?.personal_setup_completed !== true;
  if (needsCreatorSetup || needsMemberSetup) {
    return <Navigate to={`/w/${currentRoomSlug || "asli-workspace"}/setup`} replace />;
  }
  return children;
}

function RoomProtected({ children, allowPendingSetup = false }) {
  const { slug } = useParams();
  const location = useLocation();
  const { session, currentRoomSlug, enterRoomSession, t } = useApp();
  const cleanSlug = isValidRoomSlug(slug) ? slug : "asli-workspace";
  const [switching, setSwitching] = useState(() => cleanSlug !== currentRoomSlug);

  useEffect(() => {
    if (cleanSlug === currentRoomSlug) {
      setSwitching(false);
      return;
    }
    setSwitching(true);
    try {
      const raw =
        sessionStorage.getItem(roomStorageKey("circle_tab_session_cache", cleanSlug)) ||
        localStorage.getItem(roomStorageKey("circle_session_cache", cleanSlug));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.user?.user_id) {
          enterRoomSession(cleanSlug, parsed);
          setSwitching(false);
          return;
        }
      }
    } catch {}
    setSwitching(false);
  }, [cleanSlug, currentRoomSlug, enterRoomSession]);

  if (switching || session === undefined) {
    return <Spinner label={t("err_loading_circle", "Memuat Workspace Room")} />;
  }
  if (!session?.user?.user_id || cleanSlug !== currentRoomSlug) {
    return <Navigate to={`/w/${cleanSlug}/login`} replace />;
  }
  if (session.user?.needs_onboarding) {
    return (
      <Suspense fallback={<Spinner label={t("err_loading_page", "Memuat halaman")} />}>
        <Onboarding />
      </Suspense>
    );
  }
  const needsCreatorSetup =
    session.user?.role === "super_admin" &&
    session.workspace?.onboarding_setup_completed === false;
  const needsMemberSetup =
    session.user?.personal_setup_pending === true &&
    session.prefs?.personal_setup_completed !== true;
  if (
    !allowPendingSetup &&
    (needsCreatorSetup || needsMemberSetup) &&
    !location.pathname.endsWith("/setup")
  ) {
    return <Navigate to={`/w/${cleanSlug}/setup`} replace />;
  }
  return children;
}

function LazyPage({ children }) {
  return <Suspense fallback={<RouteFallback />}>{children}</Suspense>;
}

const workspaceChildRoutes = (
  <>
    <Route index element={<LazyPage><Dashboard /></LazyPage>} />
    <Route path="beranda" element={<LazyPage><Beranda /></LazyPage>} />
    <Route path="beranda/:pid" element={<LazyPage><Beranda /></LazyPage>} />
    <Route path="messages" element={<LazyPage><Messages /></LazyPage>} />
    <Route path="messages/:cid" element={<LazyPage><Messages /></LazyPage>} />
    <Route path="groups" element={<LazyPage><Groups /></LazyPage>} />
    <Route path="directory" element={<LazyPage><Directory /></LazyPage>} />
    <Route path="employee" element={<Navigate to="../org?view=employee" replace />} />
    <Route path="hr" element={<LazyPage><HRHub /></LazyPage>} />
    <Route path="sales" element={<LazyPage><SalesPipeline /></LazyPage>} />
    <Route path="marketing" element={<LazyPage><MarketingHub /></LazyPage>} />
    <Route path="people" element={<Navigate to="../org?view=employee" replace />} />
    <Route path="people/:uid" element={<LazyPage><Profile /></LazyPage>} />
    <Route path="org" element={<LazyPage><Org /></LazyPage>} />
    <Route path="tasks" element={<LazyPage><Tasks /></LazyPage>} />
    <Route path="schedule" element={<LazyPage><Schedule /></LazyPage>} />
    <Route path="projects" element={<LazyPage><Projects /></LazyPage>} />
    <Route path="projects/:pid" element={<LazyPage><Projects /></LazyPage>} />
    <Route path="marketplace" element={<LazyPage><Marketplace /></LazyPage>} />
    <Route path="marketplace/:itemId" element={<LazyPage><Marketplace /></LazyPage>} />
    <Route
      path="notifications"
      element={
        <LazyPage>
          <div className="h-[calc(100dvh-7.5rem)] bg-surface md:h-screen">
            <NotificationList />
          </div>
        </LazyPage>
      }
    />
    <Route path="archives" element={<LazyPage><EmployeeArchives /></LazyPage>} />
    <Route path="settings" element={<LazyPage><Settings /></LazyPage>} />
  </>
);

function Router() {
  const location = useLocation();
  const { t } = useApp();
  if (location.hash?.includes("session_id=")) return <AuthCallback />;
  return (
    <Routes>
      <Route path="/login" element={<LazyPage><Login /></LazyPage>} />
      <Route path="/w/:slug/login" element={<LazyPage><Login /></LazyPage>} />
      <Route path="/platform-owner" element={<NotFoundPage />} />
      <Route path="/platform-owner/*" element={<NotFoundPage />} />
      <Route
        path={OWNER_CONSOLE_PATH}
        element={
          <Suspense fallback={<RouteFallback />}>
            <PlatformOwnerConsole />
          </Suspense>
        }
      />
      <Route
        path={`${OWNER_CONSOLE_PATH}/*`}
        element={
          <Suspense fallback={<RouteFallback />}>
            <PlatformOwnerConsole />
          </Suspense>
        }
      />
      <Route
        path="/offer/:token"
        element={
          <Suspense fallback={<Spinner label={t("err_loading_page", "Memuat Offering")} />}>
            <PublicOfferingPage />
          </Suspense>
        }
      />
      <Route
        path="/w/:slug/setup"
        element={
          <RoomProtected allowPendingSetup>
            <Suspense fallback={<Spinner label={t("err_loading_page", "Menyiapkan Workspace")} />}>
              <RoomSetupWizard />
            </Suspense>
          </RoomProtected>
        }
      />
      <Route
        path="/w/:slug"
        element={
          <RoomProtected>
            <Suspense fallback={<Spinner label={t("err_loading_circle", "Memuat Workspace Room")} />}>
              <Shell />
            </Suspense>
          </RoomProtected>
        }
      >
        {workspaceChildRoutes}
      </Route>
      <Route
        path="/"
        element={
          <Protected>
            <Suspense fallback={<Spinner label={t("err_loading_circle", "Loading aslispace")} />}>
              <Shell />
            </Suspense>
          </Protected>
        }
      >
        {workspaceChildRoutes}
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function PWANavigationBridge() {
  const navigate = useNavigate();
  useEffect(() => {
    const onNav = (e) => {
      const url = e?.detail?.url;
      if (url && typeof url === "string") {
        navigate(url);
      }
    };
    window.addEventListener("circle:navigate", onNav);
    return () => window.removeEventListener("circle:navigate", onNav);
  }, [navigate]);
  return null;
}

function DocumentPreviewHost() {
  const [activeFile, setActiveFile] = useState(null);
  useEffect(() => {
    const onOpen = (e) => {
      if (e?.detail) setActiveFile(e.detail);
    };
    window.addEventListener(DOC_PREVIEW_EVENT, onOpen);
    return () => window.removeEventListener(DOC_PREVIEW_EVENT, onOpen);
  }, []);

  if (!activeFile) return null;
  return (
    <Suspense fallback={null}>
      <DocumentPreviewModal file={activeFile} onClose={() => setActiveFile(null)} />
    </Suspense>
  );
}

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <RouteErrorBoundary>
          <PWANavigationBridge />
          <Router />
        </RouteErrorBoundary>
      </BrowserRouter>
      <DocumentPreviewHost />
      <GlobalImageCropper />
      <Toaster position="top-center" richColors closeButton />
    </AppProvider>
  );
}
