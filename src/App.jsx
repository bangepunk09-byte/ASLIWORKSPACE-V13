import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { Component, Suspense, useEffect, useRef, useState } from "react";
import { Toaster } from "./components/ui/sonner";
import { AppProvider, useApp } from "./context/AppContext";
import { routeLoaders } from "./lib/routePreload";
import { isChunkLoadError, lazyWithRetry, purgeStaleAppCaches, recoverFromChunkError } from "./lib/lazyWithRetry";
import { isValidRoomSlug, OWNER_CONSOLE_PATH, roomStorageKey } from "./lib/roomContext";
import { DOC_PREVIEW_EVENT } from "./lib/docPreview";
import NotFoundPage from "./components/NotFoundPage";
import { ProgressLoader } from "./components/ProgressLoader";
import Shell from "./components/Shell";
import { useAppUsageTracker } from "./hooks/useAppUsageTracker";
import { clearWrappedCache } from "./lib/wrappedCache";

const GlobalImageCropper = lazyWithRetry(
  () => import("./components/GlobalImageCropper"),
  "image_cropper"
);

function Spinner({ label = "Memuat...", inheritBoot = false, fullScreen = false }) {
  return <ProgressLoader label={label} inheritBoot={inheritBoot} fullScreen={fullScreen} />;
}

const Dashboard = lazyWithRetry(routeLoaders["/"], "dashboard");
const Beranda = lazyWithRetry(routeLoaders["/beranda"], "beranda");
const Messages = lazyWithRetry(routeLoaders["/messages"], "messages");
const Login = lazyWithRetry(routeLoaders["/login"], "login");
const Tasks = lazyWithRetry(routeLoaders["/tasks"], "tasks");
const Projects = lazyWithRetry(routeLoaders["/projects"], "projects");
const EmployeeArchives = lazyWithRetry(routeLoaders["/archives"], "archives");
const HRHub = lazyWithRetry(routeLoaders["/hr"], "hr");
const SalesPipeline = lazyWithRetry(routeLoaders["/sales"], "sales");
const DocumentVault = lazyWithRetry(routeLoaders["/doc-vault"], "doc_vault");
const MarketingHub = lazyWithRetry(routeLoaders["/marketing"], "marketing");
const MiniStudioPage = lazyWithRetry(routeLoaders["/mini-studio"], "mini_studio");
const AsliStudioConsole = lazyWithRetry(routeLoaders["/aslistudio"], "asli_studio");

function BookingsLegacyRedirect() {
  const loc = useLocation();
  const nextParams = new URLSearchParams(loc.search || "");
  if (!nextParams.get("pipeline")) {
    nextParams.set("pipeline", "b2c_fnb");
  }
  return <Navigate to={`../sales?${nextParams.toString()}`} replace />;
}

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
const GamesHub = lazyWithRetry(routeLoaders["/games"], "games_hub");
const LiveQuizApp = lazyWithRetry(routeLoaders["/live-quiz"], "live_quiz_app");
const LiveQuizHost = lazyWithRetry(routeLoaders["/live-quiz/host"], "live_quiz_host");
const LiveQuizJoin = lazyWithRetry(routeLoaders["/quiz/join"], "live_quiz_join");
const PublicOfferingPage = lazyWithRetry(() => import("./pages/hr/PublicOfferingPage"), "public_offering");
const PublicBookingPage = lazyWithRetry(() => import("./pages/booking/PublicBookingPage"), "public_booking");
const NotificationList = lazyWithRetry(
  () => import("./components/NotificationPanel").then((m) => ({ default: m.NotificationList })),
  "notifications"
);
const DocumentPreviewModal = lazyWithRetry(() => import("./components/DocumentPreviewModal"), "doc_preview");

function RouteFallback() {
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    const tBar = setTimeout(() => setPhase(1), 110);
    const tLoader = setTimeout(() => setPhase(2), 450);
    return () => {
      clearTimeout(tBar);
      clearTimeout(tLoader);
    };
  }, []);
  if (phase === 0) return <div className="min-h-[40vh]" />;
  return (
    <div className="relative min-h-[50vh] w-full animate-fadeIn">
      <div className="h-[2.5px] w-full overflow-hidden bg-brand/12">
        <div className="h-full w-1/3 rounded-full bg-brand animate-route-bar" />
      </div>
      {phase >= 2 && <ProgressLoader label="Memuat halaman" className="min-h-[46vh] animate-fadeIn" />}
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
    if (isChunkLoadError(error)) {
      void recoverFromChunkError("boundary");
    }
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
                    k.includes("asli_booking_overview_cache") ||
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
  if (session === undefined) {
    return <Spinner label={t("err_loading_circle", "Loading aslispace")} inheritBoot fullScreen />;
  }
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
    return <Spinner label={t("err_loading_circle", "Memuat Workspace Room")} inheritBoot fullScreen />;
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

const MOBILE_INITIAL_LANDED_KEY = "asli_mobile_initial_landed_v1";

function WorkspaceIndexRoute() {
  const location = useLocation();
  const isMobileViewport =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(max-width: 767px)").matches;
  const explicitDashboard = Boolean(location.state?.explicitDashboard);
  let hasLanded = false;
  try {
    hasLanded = sessionStorage.getItem(MOBILE_INITIAL_LANDED_KEY) === "1";
  } catch {}

  if (isMobileViewport && !explicitDashboard && !hasLanded) {
    return <Navigate to="messages" replace />;
  }
  return (
    <LazyPage>
      <Dashboard />
    </LazyPage>
  );
}

const workspaceChildRoutes = (
  <>
    <Route index element={<WorkspaceIndexRoute />} />
    <Route path="beranda" element={<LazyPage><Beranda /></LazyPage>} />
    <Route path="beranda/:pid" element={<LazyPage><Beranda /></LazyPage>} />
    <Route path="messages" element={<LazyPage><Messages /></LazyPage>} />
    <Route path="messages/:cid" element={<LazyPage><Messages /></LazyPage>} />
    <Route path="groups" element={<LazyPage><Groups /></LazyPage>} />
    <Route path="directory" element={<LazyPage><Directory /></LazyPage>} />
    <Route path="employee" element={<Navigate to="../org?view=employee" replace />} />
    <Route path="hr" element={<LazyPage><HRHub /></LazyPage>} />
    <Route path="sales" element={<LazyPage><SalesPipeline /></LazyPage>} />
    <Route path="doc-vault" element={<LazyPage><DocumentVault /></LazyPage>} />
    <Route path="bookings" element={<BookingsLegacyRedirect />} />
    <Route path="marketing" element={<LazyPage><MarketingHub /></LazyPage>} />
    <Route path="mini-studio" element={<LazyPage><MiniStudioPage /></LazyPage>} />
    <Route path="people" element={<Navigate to="../org?view=employee" replace />} />
    <Route path="people/:uid" element={<LazyPage><Profile /></LazyPage>} />
    <Route path="org" element={<LazyPage><Org /></LazyPage>} />
    <Route path="tasks" element={<LazyPage><Tasks /></LazyPage>} />
    <Route path="schedule" element={<LazyPage><Schedule /></LazyPage>} />
    <Route path="projects" element={<LazyPage><Projects /></LazyPage>} />
    <Route path="projects/:pid" element={<LazyPage><Projects /></LazyPage>} />
    <Route path="marketplace" element={<LazyPage><Marketplace /></LazyPage>} />
    <Route path="marketplace/:itemId" element={<LazyPage><Marketplace /></LazyPage>} />
    <Route path="games" element={<LazyPage><GamesHub /></LazyPage>} />
    <Route path="games/live-quiz" element={<LazyPage><LiveQuizApp embedded /></LazyPage>} />
    <Route path="games/live-quiz/host/:sessionId" element={<LazyPage><LiveQuizHost embedded /></LazyPage>} />
    <Route path="games/join" element={<LazyPage><LiveQuizJoin embedded /></LazyPage>} />
    <Route path="games/join/:pin" element={<LazyPage><LiveQuizJoin embedded /></LazyPage>} />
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
        path="/formbooking"
        element={
          <Suspense fallback={<Spinner label="Memuat Form Booking" />}>
            <PublicBookingPage />
          </Suspense>
        }
      />
      <Route
        path="/formbooking/*"
        element={
          <Suspense fallback={<Spinner label="Memuat Form Booking" />}>
            <PublicBookingPage />
          </Suspense>
        }
      />
      <Route
        path="/book"
        element={
          <Suspense fallback={<Spinner label="Memuat Form Booking" />}>
            <PublicBookingPage />
          </Suspense>
        }
      />
      <Route
        path="/book/*"
        element={
          <Suspense fallback={<Spinner label="Memuat Form Booking" />}>
            <PublicBookingPage />
          </Suspense>
        }
      />
      <Route
        path="/w/:roomSlug/formbooking"
        element={
          <Suspense fallback={<Spinner label="Memuat Form Booking" />}>
            <PublicBookingPage />
          </Suspense>
        }
      />
      <Route
        path="/w/:roomSlug/formbooking/*"
        element={
          <Suspense fallback={<Spinner label="Memuat Form Booking" />}>
            <PublicBookingPage />
          </Suspense>
        }
      />
      <Route
        path="/w/:roomSlug/book"
        element={
          <Suspense fallback={<Spinner label="Memuat Form Booking" />}>
            <PublicBookingPage />
          </Suspense>
        }
      />
      <Route
        path="/w/:roomSlug/book/*"
        element={
          <Suspense fallback={<Spinner label="Memuat Form Booking" />}>
            <PublicBookingPage />
          </Suspense>
        }
      />
      <Route
        path="/play"
        element={
          <Suspense fallback={<Spinner label="Memuat Live Quiz" fullScreen />}>
            <LiveQuizJoin />
          </Suspense>
        }
      />
      <Route
        path="/play/:pin"
        element={
          <Suspense fallback={<Spinner label="Memuat Live Quiz" fullScreen />}>
            <LiveQuizJoin />
          </Suspense>
        }
      />
      <Route
        path="/j/:pin"
        element={
          <Suspense fallback={<Spinner label="Memuat Live Quiz" fullScreen />}>
            <LiveQuizJoin />
          </Suspense>
        }
      />
      <Route
        path="/quiz/join"
        element={
          <Suspense fallback={<Spinner label="Memuat Live Quiz" fullScreen />}>
            <LiveQuizJoin />
          </Suspense>
        }
      />
      <Route
        path="/quiz/join/:pin"
        element={
          <Suspense fallback={<Spinner label="Memuat Live Quiz" fullScreen />}>
            <LiveQuizJoin />
          </Suspense>
        }
      />
      <Route
        path="/w/:slug/quiz/join"
        element={
          <Suspense fallback={<Spinner label="Memuat Live Quiz" fullScreen />}>
            <LiveQuizJoin />
          </Suspense>
        }
      />
      <Route
        path="/w/:slug/quiz/join/:pin"
        element={
          <Suspense fallback={<Spinner label="Memuat Live Quiz" fullScreen />}>
            <LiveQuizJoin />
          </Suspense>
        }
      />
      <Route
        path="/w/:slug/live-quiz"
        element={
          <RoomProtected>
            <Suspense fallback={<Spinner label="Memuat ASLISPACE Live Quiz" fullScreen />}>
              <LiveQuizApp />
            </Suspense>
          </RoomProtected>
        }
      />
      <Route
        path="/w/:slug/live-quiz/host/:sessionId"
        element={
          <RoomProtected>
            <Suspense fallback={<Spinner label="Memuat Host Live Quiz" fullScreen />}>
              <LiveQuizHost />
            </Suspense>
          </RoomProtected>
        }
      />
      <Route
        path="/live-quiz"
        element={
          <Protected>
            <Suspense fallback={<Spinner label="Memuat ASLISPACE Live Quiz" fullScreen />}>
              <LiveQuizApp />
            </Suspense>
          </Protected>
        }
      />
      <Route
        path="/live-quiz/host/:sessionId"
        element={
          <Protected>
            <Suspense fallback={<Spinner label="Memuat Host Live Quiz" fullScreen />}>
              <LiveQuizHost />
            </Suspense>
          </Protected>
        }
      />
      <Route
        path="/aslistudio"
        element={
          <Protected>
            <Suspense fallback={<Spinner label="Memuat aslistudio" fullScreen />}>
              <AsliStudioConsole />
            </Suspense>
          </Protected>
        }
      />
      <Route
        path="/aslistudio/*"
        element={
          <Protected>
            <Suspense fallback={<Spinner label="Memuat aslistudio" fullScreen />}>
              <AsliStudioConsole />
            </Suspense>
          </Protected>
        }
      />
      <Route
        path="/asli-studio"
        element={
          <Protected>
            <Suspense fallback={<Spinner label="Memuat aslistudio" fullScreen />}>
              <AsliStudioConsole />
            </Suspense>
          </Protected>
        }
      />
      <Route
        path="/asli-studio/*"
        element={
          <Protected>
            <Suspense fallback={<Spinner label="Memuat aslistudio" fullScreen />}>
              <AsliStudioConsole />
            </Suspense>
          </Protected>
        }
      />
      <Route
        path="/w/:slug/aslistudio"
        element={
          <RoomProtected>
            <Suspense fallback={<Spinner label="Memuat aslistudio" fullScreen />}>
              <AsliStudioConsole />
            </Suspense>
          </RoomProtected>
        }
      />
      <Route
        path="/w/:slug/aslistudio/*"
        element={
          <RoomProtected>
            <Suspense fallback={<Spinner label="Memuat aslistudio" fullScreen />}>
              <AsliStudioConsole />
            </Suspense>
          </RoomProtected>
        }
      />
      <Route
        path="/w/:slug/asli-studio"
        element={
          <RoomProtected>
            <Suspense fallback={<Spinner label="Memuat aslistudio" fullScreen />}>
              <AsliStudioConsole />
            </Suspense>
          </RoomProtected>
        }
      />
      <Route
        path="/w/:slug/asli-studio/*"
        element={
          <RoomProtected>
            <Suspense fallback={<Spinner label="Memuat aslistudio" fullScreen />}>
              <AsliStudioConsole />
            </Suspense>
          </RoomProtected>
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
            <Suspense
              fallback={<Spinner label={t("err_loading_circle", "Memuat Workspace Room")} inheritBoot fullScreen />}
            >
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
            <Suspense
              fallback={<Spinner label={t("err_loading_circle", "Loading aslispace")} inheritBoot fullScreen />}
            >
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

function DeferredImageCropper() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (mounted) return;
    let done = false;
    const mountNow = () => {
      if (done) return;
      done = true;
      setMounted(true);
    };

    const onFileIntent = (e) => {
      const target = e?.target;
      if (target instanceof HTMLInputElement && target.type === "file") {
        mountNow();
      }
    };
    document.addEventListener("click", onFileIntent, true);
    document.addEventListener("focusin", onFileIntent, true);

    let idleId = null;
    let timerId = null;
    if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
      idleId = window.requestIdleCallback(mountNow, { timeout: 1400 });
    } else {
      timerId = setTimeout(mountNow, 750);
    }

    return () => {
      document.removeEventListener("click", onFileIntent, true);
      document.removeEventListener("focusin", onFileIntent, true);
      if (idleId !== null && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleId);
      }
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [mounted]);

  if (!mounted) return null;
  return (
    <Suspense fallback={null}>
      <GlobalImageCropper />
    </Suspense>
  );
}

function AppUsageTrackerHost() {
  const { session } = useApp() || {};
  const userId = session?.user?.user_id || null;
  const prevUserRef = useRef(userId);
  useEffect(() => {
    if (prevUserRef.current && prevUserRef.current !== userId) {
      clearWrappedCache();
    }
    prevUserRef.current = userId;
  }, [userId]);
  useAppUsageTracker(userId);
  return null;
}

export default function App() {
  return (
    <AppProvider>
      <AppUsageTrackerHost />
      <BrowserRouter>
        <RouteErrorBoundary>
          <PWANavigationBridge />
          <Router />
        </RouteErrorBoundary>
      </BrowserRouter>
      <DocumentPreviewHost />
      <DeferredImageCropper />
      <Toaster position="top-center" richColors closeButton />
    </AppProvider>
  );
}
