import { Component, Suspense, useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Gamepad2,
  Hash,
  Maximize2,
  Minimize2,
  Play,
  Plus,
  RefreshCw,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import { api } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { isChunkLoadError, lazyWithRetry, recoverFromChunkError } from "../../lib/lazyWithRetry";
import { useSmoothExpandWidth } from "../../lib/useSmoothExpandWidth";
import { ExpandWidthButton, PageHeader } from "../../components/common";
import { formatGamePin } from "./liveQuizHelpers";
import { playQuizSfx, stopQuizBgm, unlockQuizAudio } from "./liveQuizAudio";
import liveQuizCover from "../../assets/images/live_quiz_cover_1798192957781.jpg";

const loadLiveQuizApp = () => import("./LiveQuizApp");
const loadLiveQuizHost = () => import("./LiveQuizHost");
const loadLiveQuizJoin = () => import("./LiveQuizJoin");

const LiveQuizApp = lazyWithRetry(loadLiveQuizApp, "games_studio");
const LiveQuizHost = lazyWithRetry(loadLiveQuizHost, "games_host");
const LiveQuizJoin = lazyWithRetry(loadLiveQuizJoin, "games_join");

class StageErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, isChunk: false, errorMessage: "" };
  }
  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      isChunk: isChunkLoadError(error),
      errorMessage: String(error?.message || error || "").trim().slice(0, 260),
    };
  }
  componentDidCatch(error, info) {
    console.error("GamesHub StageErrorBoundary caught error:", error, info);
    if (isChunkLoadError(error)) {
      void recoverFromChunkError("games_stage");
    }
  }
  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, isChunk: false, errorMessage: "" });
    }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[540px] w-full flex-col items-center justify-center gap-3 bg-background p-8 text-center">
          <Gamepad2 size={36} className="text-brand/70" />
          <p className="text-base font-bold text-ink">
            {this.state.isChunk
              ? "Versi game baru tersedia atau koneksi sempat terputus."
              : "Tampilan game mengalami kendala sementara."}
          </p>
          <p className="max-w-sm text-xs text-sub">
            Klik muat ulang untuk membuka ulang panggung game tanpa keluar dari workspace.
          </p>
          {!this.state.isChunk && this.state.errorMessage && (
            <p className="max-w-md rounded-xl border border-border bg-surface2/70 px-3 py-1.5 font-mono text-[11px] text-sub break-words">
              {this.state.errorMessage}
            </p>
          )}
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (this.state.isChunk) {
                  window.location.reload();
                } else {
                  this.setState({ hasError: false, isChunk: false, errorMessage: "" });
                }
              }}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-brand px-5 text-xs font-bold text-white hover:bg-brand-hover cursor-pointer"
            >
              <RefreshCw size={14} />
              Muat Ulang Game
            </button>
            {typeof this.props.onResetCover === "function" && (
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, isChunk: false, errorMessage: "" });
                  this.props.onResetCover();
                }}
                className="inline-flex h-10 items-center rounded-full border border-border bg-surface px-4 text-xs font-semibold text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
              >
                Kembali ke Cover
              </button>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function StageLoader({ label = "Menyiapkan panggung kuis..." }) {
  return (
    <div className="flex min-h-[540px] w-full flex-col items-center justify-center gap-3 bg-background p-8 text-center">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand/20 border-t-brand" />
      <p className="text-sm font-bold text-ink">{label}</p>
    </div>
  );
}

const gamesOverviewCache = new Map();
const GAMES_OVERVIEW_STORAGE_PREFIX = "asli_games_overview_v1:";

function isValidGamesOverview(obj) {
  return Boolean(
    obj &&
      typeof obj === "object" &&
      (obj.active_sessions === undefined || Array.isArray(obj.active_sessions))
  );
}

function readCachedGamesOverview(roomKey) {
  if (!roomKey) return null;
  const mem = gamesOverviewCache.get(roomKey);
  if (isValidGamesOverview(mem)) return mem;
  if (mem) gamesOverviewCache.delete(roomKey);
  try {
    const raw = sessionStorage.getItem(`${GAMES_OVERVIEW_STORAGE_PREFIX}${roomKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (isValidGamesOverview(parsed)) {
      gamesOverviewCache.set(roomKey, parsed);
      return parsed;
    }
  } catch {}
  return null;
}

function writeCachedGamesOverview(roomKey, data) {
  if (!roomKey || !data) return;
  gamesOverviewCache.set(roomKey, data);
  try {
    sessionStorage.setItem(`${GAMES_OVERVIEW_STORAGE_PREFIX}${roomKey}`, JSON.stringify(data));
  } catch {}
}

export default function GamesHub() {
  const { platformNotices, currentRoomSlug } = useApp();
  const roomKey = currentRoomSlug || "asli-workspace";
  const gameBranding = platformNotices?.login_branding || {};
  const gameHubTitle = gameBranding.game_hub_title || "Game";
  const gameName = gameBranding.game_name || "ASLISPACE LIVE QUIZ";
  const gameDescription =
    gameBranding.game_description ||
    "Pilih kuis siap pakai atau buat baru, buka radar lobi QR Code (peserta HP langsung masuk tanpa login & pilih avatar), lalu bagikan gambar podium pemenang ke Beranda.";
  const gameCoverSrc = gameBranding.game_cover_url || liveQuizCover;
  const gameLogoUrl = gameBranding.game_logo_url || "";

  const { containerRef, wideLayout, toggleWideLayout } = useSmoothExpandWidth("circle_games_wide_layout_v2", true);

  const [overview, setOverview] = useState(() => readCachedGamesOverview(roomKey));
  const [joinPin, setJoinPin] = useState("");
  const [coverFailed, setCoverFailed] = useState(false);

  useEffect(() => {
    setCoverFailed(false);
  }, [gameCoverSrc]);

  // Warm lazy stage chunks on user hover/focus intent (avoids automatic vite:preloadError reloads after deploy)
  const warmStudioChunk = useCallback(() => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    loadLiveQuizApp().catch(() => {});
  }, []);

  // Embedded stage controller: plays directly inside the featured game viewport area
  // "cover" | "studio" | "host" | "join"
  const [stageMode, setStageMode] = useState("cover");
  const [studioOpenCreate, setStudioOpenCreate] = useState(false);
  const [activeHostSessionId, setActiveHostSessionId] = useState("");
  const [activeJoinPin, setActiveJoinPin] = useState("");
  const [stageFullscreen, setStageFullscreen] = useState(false);

  const stageRef = useRef(null);

  const loadSummary = useCallback(async () => {
    try {
      const { data } = await api.get("/live-quiz/overview", { noCache: true });
      setOverview(data);
      writeCachedGamesOverview(roomKey, data);
    } catch {
      // Optional summary — GamesHub remains immediately usable even before data loads
    }
  }, [roomKey]);

  useEffect(() => {
    const cached = readCachedGamesOverview(roomKey);
    if (cached) {
      setOverview(cached);
    }
    loadSummary();
  }, [roomKey, loadSummary]);

  // Keep native browser fullscreen and scoped stage fullscreen synchronized
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement && stageFullscreen) {
        setStageFullscreen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape" && stageFullscreen) {
        setStageFullscreen(false);
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        }
      }
    };
    document.addEventListener("fullscreenchange", onFsChange);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [stageFullscreen]);

  const toggleStageFullscreen = useCallback(async () => {
    unlockQuizAudio();
    playQuizSfx("click");
    const next = !stageFullscreen;
    setStageFullscreen(next);
    try {
      if (next && stageRef.current?.requestFullscreen && !document.fullscreenElement) {
        await stageRef.current.requestFullscreen();
      } else if (!next && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Safe fallback inside sandboxed iframes — fixed scoped stage overlay still works seamlessly
    }
  }, [stageFullscreen]);

  const exitFullscreenIfNeeded = useCallback(() => {
    setStageFullscreen(false);
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const openStudioInStage = (openBuilderDirectly = false) => {
    unlockQuizAudio();
    playQuizSfx("click");
    setActiveHostSessionId("");
    setStudioOpenCreate(Boolean(openBuilderDirectly));
    setStageMode("studio");
  };

  const openHostInStage = (sessionId) => {
    unlockQuizAudio();
    playQuizSfx("click");
    setActiveHostSessionId(sessionId);
    setStageMode("host");
  };

  const openJoinInStage = (pinValue = "") => {
    unlockQuizAudio();
    playQuizSfx("click");
    const cleaned = String(pinValue || "").replace(/\D+/g, "").slice(0, 6);
    setActiveJoinPin(cleaned);
    setStageMode("join");
  };

  const returnToCover = () => {
    stopQuizBgm();
    exitFullscreenIfNeeded();
    setActiveHostSessionId("");
    setActiveJoinPin("");
    setStudioOpenCreate(false);
    setStageMode("cover");
    loadSummary();
  };

  const activeSessions = overview?.active_sessions || [];
  const stats = overview?.stats || null;
  const isPlayingInStage = stageMode !== "cover";

  return (
    <div
      ref={containerRef}
      data-wide={wideLayout ? "true" : "false"}
      className="expandable-page-container mx-auto w-full min-w-0 overflow-x-clip px-3.5 py-4 sm:px-6 sm:py-6 lg:px-10 lg:py-10 space-y-6"
      data-testid="games-hub-page"
    >
      <PageHeader
        icon={Gamepad2}
        title={gameHubTitle}
        subtitle="Buat kuis atau kuisioner dalam hitungan detik, buka radar lobi QR Code, dan mainkan langsung di area panggung."
        actions={
          <div className="flex flex-wrap items-center gap-2 shrink-0 whitespace-nowrap">
            {isPlayingInStage ? (
              <button
                type="button"
                onClick={toggleStageFullscreen}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-border bg-surface hover:bg-surface2 px-4 text-xs sm:text-sm font-semibold text-ink shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                data-testid="games-stage-fullscreen-header-btn"
              >
                {stageFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                <span>{stageFullscreen ? "Perkecil Area Main" : "Layar Penuh Area Main"}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openStudioInStage(true)}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-brand hover:bg-brand-hover px-4 text-xs sm:text-sm font-bold text-white shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                data-testid="games-header-create-quiz-btn"
              >
                <Plus size={15} />
                <span>Buat Kuis Baru</span>
              </button>
            )}

            <ExpandWidthButton
              wideLayout={wideLayout}
              onToggle={toggleWideLayout}
              testid="games-expand-width-btn"
            />
          </div>
        }
      />

      {/* Primary Game Area Grid — Stage stays strictly in lg:col-span-8 unless Fullscreen */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Featured Game Stage Container */}
        <article
          ref={stageRef}
          data-testid="live-quiz-stage-container"
          className={
            stageFullscreen
              ? "lq-fullscreen-stage fixed inset-0 z-[120] flex h-dvh w-screen flex-col overflow-y-auto bg-background text-ink transition-all duration-500 ease-out"
              : "lg:col-span-8 flex min-h-[580px] flex-col overflow-hidden rounded-3xl border border-border bg-surface shadow-xs transition-all duration-300 hover:shadow-md"
          }
        >
          {stageMode === "cover" ? (
            <>
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-950">
                {!coverFailed ? (
                  <img
                    src={gameCoverSrc}
                    alt={`${gameName} Arena`}
                    referrerPolicy="no-referrer"
                    decoding="async"
                    fetchPriority="high"
                    onError={() => setCoverFailed(true)}
                    className="h-full w-full object-cover transition-transform duration-700 hover:scale-[1.03]"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#0F1B3D] via-[#172554] to-[#0B132B]">
                    <Gamepad2 size={56} className="text-white/30" />
                  </div>
                )}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/40 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-end sm:p-7">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex items-center gap-2.5">
                      {gameLogoUrl && (
                        <img
                          src={gameLogoUrl}
                          alt={gameName}
                          referrerPolicy="no-referrer"
                          className="h-9 w-9 shrink-0 rounded-xl border border-white/25 bg-white/10 object-contain p-1 backdrop-blur-sm"
                        />
                      )}
                      <h2 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                        {gameName}
                      </h2>
                    </div>
                    <p className="max-w-lg text-xs leading-relaxed text-slate-200 sm:text-sm">
                      {gameDescription}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openStudioInStage(true)}
                      onPointerEnter={warmStudioChunk}
                      onFocus={warmStudioChunk}
                      data-testid="games-cover-create-btn"
                      className="inline-flex h-12 shrink-0 items-center justify-center gap-1.5 rounded-2xl border border-white/25 bg-white/15 px-4 text-sm font-bold text-white backdrop-blur-sm transition-colors hover:bg-white/25 whitespace-nowrap cursor-pointer"
                    >
                      <Plus size={16} />
                      Buat Kuis
                    </button>
                    <button
                      type="button"
                      onClick={() => openStudioInStage(false)}
                      onPointerEnter={warmStudioChunk}
                      onFocus={warmStudioChunk}
                      data-testid="launch-live-quiz-btn"
                      className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-2xl border-b-4 border-rose-800 bg-brand px-6 text-sm font-extrabold text-white shadow-lg transition-all hover:bg-brand-hover active:translate-y-0.5 active:border-b-0 whitespace-nowrap cursor-pointer"
                    >
                      <Play size={16} className="fill-current" />
                      Mainkan Sekarang
                      <ArrowRight size={15} />
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-1 flex-wrap items-center justify-between gap-4 border-t border-border/70 px-6 py-4 sm:px-7">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-sub">
                  <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                    <Users size={14} className="text-brand" />
                    Scan QR tanpa login · PIN otomatis via profil
                  </span>
                  <span aria-hidden="true" className="text-border">·</span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                    <Zap size={14} className="text-amber-500" />
                    Live standing real-time + snare drum podium
                  </span>
                  <span aria-hidden="true" className="text-border">·</span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                    <Trophy size={14} className="text-emerald-500" />
                    Share gambar podium ke Beranda
                  </span>
                </div>

                <div
                  className={`flex items-center gap-4 text-xs tabular-nums text-sub transition-opacity duration-300 ${
                    stats ? "opacity-100" : "opacity-0"
                  }`}
                >
                  <span>
                    <strong className="font-bold text-ink">{stats?.total_quizzes ?? 0}</strong> kuis
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    <strong className="font-bold text-ink">{stats?.total_live_sessions ?? 0}</strong> sesi
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    <strong className="font-bold text-ink">{stats?.total_participants ?? 0}</strong> peserta
                  </span>
                </div>
              </div>
            </>
          ) : (
            <StageErrorBoundary
              resetKey={`${stageMode}:${activeHostSessionId}:${activeJoinPin}`}
              onResetCover={returnToCover}
            >
              {stageMode === "studio" ? (
                <Suspense fallback={<StageLoader label="Memuat Live Quiz..." />}>
                  <LiveQuizApp
                    embedded
                    initialOverview={overview}
                    initialOpenBuilder={studioOpenCreate}
                    onBackToCover={returnToCover}
                    onLaunchHost={openHostInStage}
                    onOpenJoin={openJoinInStage}
                    controlledFullscreen={stageFullscreen}
                    onToggleFullscreen={toggleStageFullscreen}
                  />
                </Suspense>
              ) : stageMode === "host" ? (
                <Suspense fallback={<StageLoader label="Menyiapkan layar Host & Radar Lobi..." />}>
                  <LiveQuizHost
                    embedded
                    sessionId={activeHostSessionId}
                    onExit={() => {
                      stopQuizBgm();
                      setStageMode("studio");
                      loadSummary();
                    }}
                    onTestJoin={(pin) => openJoinInStage(pin)}
                    controlledFullscreen={stageFullscreen}
                    onToggleFullscreen={toggleStageFullscreen}
                  />
                </Suspense>
              ) : (
                <Suspense fallback={<StageLoader label="Memuat ruang gabung peserta..." />}>
                  <LiveQuizJoin
                    embedded
                    useAccountProfile
                    initialPin={activeJoinPin}
                    onExit={returnToCover}
                    controlledFullscreen={stageFullscreen}
                    onToggleFullscreen={toggleStageFullscreen}
                  />
                </Suspense>
              )}
            </StageErrorBoundary>
          )}
        </article>

        {/* Right Panel: Quick Join by PIN (Auto-Profile) + Active Live Rooms */}
        {!stageFullscreen && (
          <div className="lg:col-span-4 flex flex-col justify-between gap-5 rounded-3xl border border-border bg-surface p-5 sm:p-6 shadow-xs">
            <div className="space-y-4">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-sub">Peserta</p>
                <h3 className="text-lg font-bold tracking-tight text-ink">
                  Gabung ke Sesi Live
                </h3>
                <p className="text-xs text-sub leading-relaxed">
                  Masukkan 6 digit Game PIN untuk langsung masuk otomatis menggunakan profil ASLISPACE kamu, atau scan QR Code dari HP tanpa perlu login.
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  openJoinInStage(joinPin);
                }}
                className="space-y-3"
              >
                <label htmlFor="games-hub-pin-input" className="sr-only">
                  Masukkan 6 digit Game PIN
                </label>
                <div className="flex h-12 items-center gap-2.5 rounded-2xl border border-border bg-surface2 px-4 focus-within:border-brand transition-colors">
                  <Hash size={16} className="text-sub shrink-0" />
                  <input
                    id="games-hub-pin-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={7}
                    value={joinPin}
                    onChange={(e) => setJoinPin(e.target.value.replace(/[^\d\s]/g, "").slice(0, 7))}
                    placeholder="Contoh: 829 451"
                    data-testid="games-hub-pin-input"
                    className="h-full w-full bg-transparent text-base font-bold tracking-widest text-ink placeholder:font-medium placeholder:tracking-normal placeholder:text-sub outline-none tabular-nums"
                  />
                </div>
                <button
                  type="submit"
                  data-testid="games-hub-join-btn"
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 dark:bg-white px-5 text-sm font-bold text-white dark:text-slate-900 transition-opacity hover:opacity-90 whitespace-nowrap cursor-pointer"
                >
                  Masuk Ruang Kuis
                  <ArrowRight size={15} />
                </button>
              </form>
            </div>

            <div className="space-y-3 border-t border-border/70 pt-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-ink">Sesi Aktif di Workspace</span>
                <span className="text-xs text-sub tabular-nums">{activeSessions.length} aktif</span>
              </div>
              {activeSessions.length === 0 ? (
                <p className="text-xs text-sub leading-relaxed">
                  Belum ada sesi live yang berjalan. Klik &ldquo;Buat Kuis&rdquo; atau &ldquo;Mainkan Sekarang&rdquo; untuk membuka ruang kuis atau kuisioner pertama.
                </p>
              ) : (
                <div className="space-y-2.5 max-h-60 overflow-y-auto pr-0.5">
                  {activeSessions.slice(0, 5).map((sess) => (
                    <div
                      key={sess.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-border/80 bg-surface2/60 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-ink">{sess.quiz_title}</p>
                        <p className="mt-0.5 text-[11px] text-sub tabular-nums">
                          PIN {formatGamePin(sess.game_pin)} · {sess.participants_count} peserta
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openJoinInStage(sess.game_pin)}
                        className="inline-flex h-9 items-center gap-1 rounded-xl bg-brand px-3 text-xs font-bold text-white hover:bg-brand-hover whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Gabung
                        <ArrowRight size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
