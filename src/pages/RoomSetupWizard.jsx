import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  FolderArchive,
  Gamepad2,
  Megaphone,
  Monitor,
  Moon,
  Palette,
  ShoppingBag,
  Sparkles,
  Sun,
  TrendingUp,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../context/AppContext";
import { api, errMsg, fileUrl } from "../lib/api";
import {
  BG_PRESETS,
  DEFAULT_BG,
  applyTheme,
  bgLayer,
  buildTheme,
  getReadableTextColor,
  isHex,
  resolveMode,
  runThemeTransition,
} from "../lib/theme";
import { Logo } from "../components/common";
import { Switch } from "../components/ui/switch";
import { syncWorkspaceMirror } from "../lib/persistentMirror";
import SeasonalAmbientOverlay from "../components/SeasonalAmbientOverlay";
import { useSeasonalTheme } from "../hooks/useSeasonalTheme";
import { preloadWorkspaceEntryRoutes } from "../lib/routePreload";

const ACCENT_PRESETS = [
  { id: "coral", name: "Coral Brand", accent: "#FF5364", hover: "#F04456", secondary: "#6C8CFF" },
  { id: "ocean", name: "Ocean Blue", accent: "#2563EB", hover: "#1D4ED8", secondary: "#0EA5E9" },
  { id: "emerald", name: "Emerald Mint", accent: "#10B981", hover: "#059669", secondary: "#14B8A6" },
  { id: "violet", name: "Royal Violet", accent: "#7C3AED", hover: "#6D28D9", secondary: "#A855F7" },
  { id: "indigo", name: "Deep Indigo", accent: "#4F46E5", hover: "#4338CA", secondary: "#6366F1" },
  { id: "amber", name: "Warm Amber", accent: "#D97706", hover: "#B45309", secondary: "#F59E0B" },
  { id: "slate", name: "Minimal Slate", accent: "#334155", hover: "#1E293B", secondary: "#64748B" },
];

const MODE_OPTIONS = [
  { id: "light", labelKey: "onb_setup_mode_light", label: "Terang", descKey: "onb_setup_mode_light_desc", desc: "Latar terang bersih", icon: Sun },
  { id: "dark", labelKey: "onb_setup_mode_dark", label: "Gelap", descKey: "onb_setup_mode_dark_desc", desc: "Nyaman di cahaya rendah", icon: Moon },
  { id: "system", labelKey: "onb_setup_mode_system", label: "Sistem", descKey: "onb_setup_mode_system_desc", desc: "Ikuti tema perangkat", icon: Monitor },
];

const SHAPE_OPTIONS = [
  { id: "pill", labelKey: "onb_setup_shape_pill", label: "Default (Kapsul)", radiusPx: 14, previewRadius: "9999px", descKey: "onb_setup_shape_pill_desc", desc: "Sudut kapsul lembut" },
  { id: "rounded", labelKey: "onb_setup_shape_rounded", label: "Membulat", radiusPx: 12, previewRadius: "12px", descKey: "onb_setup_shape_rounded_desc", desc: "Sudut membulat modern" },
  { id: "sharp", labelKey: "onb_setup_shape_sharp", label: "Tegas (Sharp)", radiusPx: 6, previewRadius: "4px", descKey: "onb_setup_shape_sharp_desc", desc: "Sudut tegas & presisi" },
];

const BG_OPTIONS = [
  { key: "plain", labelKey: "onb_setup_bg_plain", label: "Polos", type: "solid", value: null, previewCss: "var(--c-bg)" },
  { key: "g1", labelKey: "onb_setup_bg_g1", label: "Blush", type: "gradient", value: "g1", previewCss: BG_PRESETS.gradient[0].css },
  { key: "g2", labelKey: "onb_setup_bg_g2", label: "Mint", type: "gradient", value: "g2", previewCss: BG_PRESETS.gradient[1].css },
  { key: "g3", labelKey: "onb_setup_bg_g3", label: "Sunrise", type: "gradient", value: "g3", previewCss: BG_PRESETS.gradient[2].css },
  { key: "g4", labelKey: "onb_setup_bg_g4", label: "Night", type: "gradient", value: "g4", previewCss: BG_PRESETS.gradient[3].css },
  { key: "a1", labelKey: "onb_setup_bg_a1", label: "Bubbles", type: "abstract", value: "a1", previewCss: BG_PRESETS.abstract[0].css },
  { key: "p1", labelKey: "onb_setup_bg_p1", label: "Dots", type: "pattern", value: "p1", previewCss: BG_PRESETS.pattern[0].css },
  { key: "p2", labelKey: "onb_setup_bg_p2", label: "Grid", type: "pattern", value: "p2", previewCss: BG_PRESETS.pattern[1].css },
];

function darkenHex(hex, ratio = 0.14) {
  if (!isHex(hex)) return "#F04456";
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.slice(0, 6);
  const channels = [0, 2, 4].map((i) => Math.max(0, Math.round(parseInt(full.slice(i, i + 2), 16) * (1 - ratio))));
  return `#${channels.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

export default function RoomSetupWizard() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { me, ws, prefs, setSession, setThemeDraft, savePrefs, currentRoomSlug, platformNotices, t: tr } = useApp();
  const seasonalTheme = useSeasonalTheme(me?.join_date);
  const cleanSlug = slug || currentRoomSlug || "asli-workspace";
  const dashboardUrl = `/w/${cleanSlug}`;

  const isCreatorSetup = me?.role === "super_admin" && ws?.onboarding_setup_completed === false;
  const isMemberOnboardingSetup = !isCreatorSetup && Boolean(me?.personal_setup_pending);
  const canConfigureWorkspaceModules = isCreatorSetup;

  const [step, setStep] = useState(1); // 1 | 2 | "greeting"
  const [stepDir, setStepDir] = useState(0); // 0 = initial, 1 = next, -1 = prev
  const [exitingDir, setExitingDir] = useState(0); // 0 = idle, 1 = exiting left, -1 = exiting right
  const stepTimerRef = useRef(null);
  const [saving, setSaving] = useState(false);
  const [showGreetingQuickLink, setShowGreetingQuickLink] = useState(false);

  useEffect(() => {
    return () => {
      if (stepTimerRef.current) {
        clearTimeout(stepTimerRef.current);
        stepTimerRef.current = null;
      }
    };
  }, []);

  const transitionToStep = (nextStep) => {
    if (nextStep === step) return;
    const order = (v) => (v === "greeting" ? 3 : Number(v) || 1);
    const dir = order(nextStep) >= order(step) ? 1 : -1;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    if (stepTimerRef.current || prefersReduced) {
      if (stepTimerRef.current) {
        clearTimeout(stepTimerRef.current);
        stepTimerRef.current = null;
      }
      setExitingDir(0);
      setStepDir(dir);
      setStep(nextStep);
      return;
    }

    setExitingDir(dir);
    stepTimerRef.current = setTimeout(() => {
      stepTimerRef.current = null;
      setStepDir(dir);
      setStep(nextStep);
      setExitingDir(0);
    }, 220);
  };

  // Step 1: Theme & Appearance state
  const [themeMode, setThemeMode] = useState(
    () => prefs?.theme_mode || ws?.theme?.default_mode || "light"
  );
  const initialAccent =
    prefs?.theme?.light?.accent ||
    ws?.theme?.light?.accent ||
    ws?.theme?.dark?.accent ||
    "#FF5364";
  const [accentHex, setAccentHex] = useState(() => (isHex(initialAccent) ? initialAccent : "#FF5364"));
  const [accentHoverHex, setAccentHoverHex] = useState(() => darkenHex(initialAccent));
  const [shapeMode, setShapeMode] = useState(() => prefs?.theme?.button || ws?.theme?.button || "pill");
  const [selectedBgKey, setSelectedBgKey] = useState(() => {
    const activeBg = prefs?.background || ws?.theme?.default_background;
    const bgType = activeBg?.type;
    const bgVal = activeBg?.value;
    if (bgType === "solid") return "plain";
    const found = BG_OPTIONS.find((opt) => opt.type === bgType && opt.value === bgVal);
    return found ? found.key : "p1";
  });

  // Step 2 (Creator only): Special Features & Assistant state
  const [salesEnabled, setSalesEnabled] = useState(() => ws?.sales_enabled !== false);
  const [hrEnabled, setHrEnabled] = useState(() => ws?.hr_enabled !== false);
  const [marketingEnabled, setMarketingEnabled] = useState(() => ws?.marketing_enabled !== false);
  const [studioEnabled, setStudioEnabled] = useState(() => ws?.studio_enabled !== false);
  const [gamesEnabled, setGamesEnabled] = useState(() => ws?.games_enabled !== false);
  const [marketplaceEnabled, setMarketplaceEnabled] = useState(() => ws?.marketplace_enabled !== false);
  const [assistantName, setAssistantName] = useState(() => String(ws?.assistant_name || "Asli"));

  const resolvedMode = resolveMode(themeMode);

  const selectedBgObject = useMemo(() => {
    const opt = BG_OPTIONS.find((o) => o.key === selectedBgKey) || BG_OPTIONS.find((o) => o.key === "p1") || BG_OPTIONS[0];
    if (opt.key === "plain") {
      return {
        ...DEFAULT_BG,
        type: "solid",
        value: resolvedMode === "dark" ? "#101522" : "#F5F7FB",
      };
    }
    return {
      ...DEFAULT_BG,
      type: opt.type,
      value: opt.value,
    };
  }, [selectedBgKey, resolvedMode]);

  const shapeRadius = useMemo(() => {
    const found = SHAPE_OPTIONS.find((s) => s.id === shapeMode);
    return found ? found.radiusPx : 14;
  }, [shapeMode]);

  const buildThemePayload = useMemo(() => {
    const cleanAccent = isHex(accentHex) ? accentHex : "#FF5364";
    const cleanHover = isHex(accentHoverHex) ? accentHoverHex : darkenHex(cleanAccent);
    return {
      button: shapeMode,
      radius: shapeRadius,
      light: {
        accent: cleanAccent,
        accentHover: cleanHover,
        chatBubbleMine: "#0B7F52",
        chatBubbleOther: "#FFFFFF",
      },
      dark: {
        accent: cleanAccent,
        accentHover: cleanHover,
        chatBubbleMine: "#0B7F52",
        chatBubbleOther: "#132E25",
      },
    };
  }, [accentHex, accentHoverHex, shapeMode, shapeRadius]);

  // Live preview: update active CSS variables & dark/light class instantly during setup
  useEffect(() => {
    setThemeDraft(buildThemePayload);
    setSession((s) => {
      if (!s) return s;
      const prevPrefs = s.prefs || {};
      if (prevPrefs.theme_mode === themeMode) return s;
      return {
        ...s,
        prefs: {
          ...prevPrefs,
          theme_mode: themeMode,
        },
      };
    });
  }, [buildThemePayload, themeMode, setThemeDraft, setSession]);

  // Clean up preview draft if component unmounts prematurely
  useEffect(() => () => setThemeDraft(null), [setThemeDraft]);

  useEffect(() => {
    preloadWorkspaceEntryRoutes();
  }, []);

  // Greeting screen redirect timer
  const redirectTimerRef = useRef(null);
  const quickLinkTimerRef = useRef(null);
  useEffect(() => {
    if (step !== "greeting") return undefined;
    quickLinkTimerRef.current = setTimeout(() => {
      setShowGreetingQuickLink(true);
    }, 520);
    redirectTimerRef.current = setTimeout(() => {
      navigate(dashboardUrl, { replace: true });
    }, 1850);
    return () => {
      if (quickLinkTimerRef.current) clearTimeout(quickLinkTimerRef.current);
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, [step, dashboardUrl, navigate]);

  // Guard: allow room creator (super_admin) OR newly onboarded member; keep greeting visible once triggered
  if (step !== "greeting" && me && !isCreatorSetup && !isMemberOnboardingSetup && me.role !== "super_admin") {
    return <Navigate to={dashboardUrl} replace />;
  }

  const handleSelectThemeMode = (nextMode, event) => {
    if (nextMode === themeMode) return;
    const prevResolved = resolveMode(themeMode);
    const nextResolved = resolveMode(nextMode);
    const applyNextMode = () => {
      flushSync(() => {
        setThemeMode(nextMode);
        setSession((s) =>
          s
            ? {
                ...s,
                prefs: {
                  ...(s.prefs || {}),
                  theme_mode: nextMode,
                },
              }
            : s
        );
      });
      applyTheme(buildTheme(ws?.theme, { ...(prefs || {}), theme_mode: nextMode }, buildThemePayload));
    };

    if (prevResolved !== nextResolved) {
      const lb = platformNotices?.login_branding;
      runThemeTransition(applyNextMode, {
        mode: lb?.theme_transition_mode || "circular",
        duration: lb?.theme_transition_duration || "medium",
        durationMs: lb?.theme_transition_duration_ms,
        x: event?.clientX,
        y: event?.clientY,
      });
    } else {
      applyNextMode();
    }
  };

  const handleSelectAccentPreset = (preset) => {
    setAccentHex(preset.accent);
    setAccentHoverHex(preset.hover);
  };

  const handleCustomAccentChange = (val) => {
    setAccentHex(val);
    if (isHex(val)) {
      setAccentHoverHex(darkenHex(val));
    }
  };

  const bgPreviewLayer = bgLayer(
    selectedBgObject,
    selectedBgObject?.file_id ? fileUrl(selectedBgObject.file_id) : null,
    resolvedMode
  );

  const accentTextContrast = getReadableTextColor(isHex(accentHex) ? accentHex : "#FF5364", "#FFFFFF");

  const persistAndEnterGreeting = async ({ skipToDefaults = false } = {}) => {
    if (saving) return;
    setSaving(true);
    try {
      if (canConfigureWorkspaceModules) {
        const cleanAssistantName = skipToDefaults
          ? "Asli"
          : String(assistantName || "").trim().slice(0, 60) || "Asli";

        const workspacePayload = skipToDefaults
          ? { onboarding_setup_completed: true }
          : {
              theme: {
                ...buildThemePayload,
                default_mode: themeMode,
                default_background: selectedBgObject,
              },
              hr_enabled: hrEnabled,
              sales_enabled: salesEnabled,
              marketing_enabled: marketingEnabled,
              studio_enabled: studioEnabled,
              games_enabled: gamesEnabled,
              marketplace_enabled: marketplaceEnabled,
              assistant_name: cleanAssistantName,
              onboarding_setup_completed: true,
            };

        const { data: updatedWs } = await api.patch("/workspace", workspacePayload);
        if (updatedWs && typeof updatedWs === "object") {
          setSession((s) => (s ? { ...s, workspace: updatedWs } : s));
        }

        if (!skipToDefaults) {
          await savePrefs({
            theme_mode: themeMode,
            background: selectedBgObject,
            theme: buildThemePayload,
            personal_setup_completed: true,
          });
        } else {
          await savePrefs({
            theme_mode: "light",
            background: DEFAULT_BG,
            theme: {},
            personal_setup_completed: true,
          });
        }
        syncWorkspaceMirror(api, true).catch(() => {});
      } else {
        // Newly onboarded member: only save personal account appearance preferences
        if (!skipToDefaults) {
          await savePrefs({
            theme_mode: themeMode,
            background: selectedBgObject,
            theme: buildThemePayload,
            personal_setup_completed: true,
          });
        } else {
          await savePrefs({
            personal_setup_completed: true,
          });
        }
      }

      // Mark personal setup completed in current client session so Route guard never loops back to /setup
      setSession((s) =>
        s?.user
          ? {
              ...s,
              user: { ...s.user, personal_setup_pending: false },
              prefs: { ...(s.prefs || {}), personal_setup_completed: true },
            }
          : s
      );

      setThemeDraft(null);
      transitionToStep("greeting");
    } catch (err) {
      toast.error(errMsg(err, tr("onb_setup_err_save", "Gagal menyimpan pengaturan tampilan awal")));
    } finally {
      setSaving(false);
    }
  };

  // Full-screen Windows-OOBE Welcome Screen before entering Dashboard
  if (step === "greeting") {
    return (
      <div
        className="relative flex min-h-[100dvh] w-full flex-col items-center justify-center overflow-hidden px-6 text-center select-none"
        data-testid="room-setup-greeting-screen"
      >
        <div aria-hidden className="pointer-events-none fixed inset-0 z-0" style={bgPreviewLayer.base} />
        <div aria-hidden className="pointer-events-none fixed inset-0 z-0" style={bgPreviewLayer.overlay} />
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 z-0 bg-gradient-to-b from-surface/55 via-surface/70 to-surface/85 dark:from-background/60 dark:via-background/75 dark:to-background/90"
        />
        <SeasonalAmbientOverlay theme={seasonalTheme} mode={resolvedMode} />

        <div className="relative z-10 flex max-w-xl flex-col items-center">
          <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-border bg-surface/90 shadow-lg animate-oobe-welcome">
            <Logo size={42} ws={ws} />
          </div>

          <h1
            className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight text-ink leading-tight animate-oobe-welcome"
            data-testid="room-welcome-heading"
          >
            {tr("onb_setup_welcome_title", "Welcome to aslispace")}{" "}
            <span className="inline-block" aria-hidden="true" title={seasonalTheme?.name || undefined}>
              {seasonalTheme?.emoji || "👋"}
            </span>
          </h1>

          <p className="mt-3 text-sm sm:text-base font-medium text-sub animate-oobe-sub">
            {tr("onb_setup_preparing_prefix", "Menyiapkan ruang kerja")}{" "}
            <span className="font-bold text-ink">{ws?.brand_name || ws?.name || tr("onb_setup_new_workspace", "Workspace Baru")}</span>{" "}
            {tr("onb_setup_preparing_suffix", "sesuai tampilan pilihan Anda...")}
          </p>

          <div className="mt-8 w-56 sm:w-64 overflow-hidden rounded-full bg-surface2/90 border border-border/70 h-1.5 animate-oobe-sub">
            <div
              className="h-full w-full rounded-full animate-oobe-bar"
              style={{ backgroundColor: "var(--c-accent)" }}
            />
          </div>

          <div
            className={`mt-6 transition-opacity duration-300 ${
              showGreetingQuickLink ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
          >
            <button
              type="button"
              onClick={() => navigate(dashboardUrl, { replace: true })}
              className="btn-ghost h-9 px-4 text-xs font-semibold text-sub hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
              data-testid="greeting-enter-dashboard-btn"
            >
              <span>{tr("onb_setup_go_dashboard", "Langsung ke Dashboard")}</span>
              <ArrowRight size={13} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative flex min-h-[100dvh] w-full flex-col justify-between overflow-x-hidden overflow-y-auto"
      data-testid="room-setup-wizard"
    >
      {/* Live background preview */}
      <div aria-hidden className="pointer-events-none fixed inset-0 z-0 transition-all duration-500 ease-out" style={bgPreviewLayer.base} />
      <div aria-hidden className="pointer-events-none fixed inset-0 z-0 transition-opacity duration-500 ease-out" style={bgPreviewLayer.overlay} />
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 z-0 bg-background/45 dark:bg-background/60 backdrop-blur-[2px] transition-colors duration-300"
      />

      {/* Compact Top Navigation Bar */}
      <header className="relative z-10 mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 pt-5 pb-2 sm:px-8 sm:pt-7">
        <div className="flex items-center gap-3 min-w-0">
          <Logo size={36} ws={ws} />
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-wider text-sub">
              {ws?.platform_handle || "@aslispace"} · {canConfigureWorkspaceModules ? tr("onb_setup_header_new_room", "Setup Room Baru") : tr("onb_setup_header_personal", "Personalisasi Akun")}
            </p>
            <p className="truncate text-sm font-extrabold text-ink">
              {ws?.brand_name || ws?.name || tr("onb_setup_new_workspace", "Workspace Baru")}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {canConfigureWorkspaceModules && (
            <div className="hidden sm:flex items-center gap-2 text-xs font-bold text-sub">
              <button
                type="button"
                onClick={() => transitionToStep(1)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  step === 1 ? "text-ink bg-surface/90 border border-border" : "text-sub hover:text-ink"
                }`}
              >
                <span
                  className="flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-extrabold text-white transition-colors duration-300"
                  style={{ backgroundColor: step >= 1 ? "var(--c-accent)" : "var(--c-muted)" }}
                >
                  {step > 1 ? <Check size={10} strokeWidth={3} /> : "1"}
                </span>
                <span>{tr("onb_setup_nav_theme", "Tema & Tampilan")}</span>
              </button>
              <span className="text-border">/</span>
              <button
                type="button"
                onClick={() => transitionToStep(2)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  step === 2 ? "text-ink bg-surface/90 border border-border" : "text-sub hover:text-ink"
                }`}
              >
                <span
                  className="flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-extrabold text-white transition-colors duration-300"
                  style={{ backgroundColor: step === 2 ? "var(--c-accent)" : "var(--c-muted)" }}
                >
                  2
                </span>
                <span>{tr("onb_setup_nav_modules", "Modul & Asisten")}</span>
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={() => persistAndEnterGreeting({ skipToDefaults: true })}
            className="btn-ghost h-9 px-3.5 text-xs font-semibold text-sub hover:text-ink border border-border bg-surface/80 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            data-testid="setup-skip-btn"
          >
            {tr("onb_setup_skip_btn", "Lewati")}
          </button>
        </div>
      </header>

      {/* Center OOBE Setup Card */}
      <main className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 items-center px-4 py-4 sm:px-8 sm:py-6">
        <div className="animate-oobe-card w-full overflow-hidden rounded-3xl border border-border bg-surface/95 shadow-2xl p-5 sm:p-8 lg:p-9 backdrop-blur-md transition-[colors,border-color,box-shadow] duration-300">
          {step === 1 && (
            <div
              key="step-1"
              className={`${
                exitingDir > 0
                  ? "animate-oobe-exit-next"
                  : exitingDir < 0
                  ? "animate-oobe-exit-prev"
                  : stepDir > 0
                  ? "animate-oobe-step-next"
                  : stepDir < 0
                  ? "animate-oobe-step-prev"
                  : "animate-oobe-step"
              } space-y-6`}
              data-testid="setup-step-theme"
            >
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-border pb-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-brand">
                    <Palette size={14} />
                    <span>
                      {canConfigureWorkspaceModules
                        ? tr("onb_setup_step1_badge", "Langkah 1 dari 2")
                        : tr("onb_setup_personal_badge", "Penyesuaian Tampilan Pribadi")}
                    </span>
                  </div>
                  <h1 className="mt-1 text-xl sm:text-2xl font-extrabold tracking-tight text-ink">
                    {canConfigureWorkspaceModules
                      ? tr("onb_setup_step1_title_ws", "Sesuaikan Tampilan Workspace Anda")
                      : tr("onb_setup_step1_title_acc", "Sesuaikan Tampilan Akun Anda")}
                  </h1>
                  <p className="mt-1 text-xs sm:text-sm text-sub">
                    {canConfigureWorkspaceModules
                      ? tr("onb_setup_step1_desc_ws", "Pilih mode warna, warna aksen brand, gaya sudut komponen, dan latar belakang workspace.")
                      : tr("onb_setup_step1_desc_acc", "Atur mode warna, warna aksen, gaya sudut komponen, dan latar belakang khusus untuk tampilan akun Anda sendiri.")}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left Controls */}
                <div className="lg:col-span-7 space-y-5">
                  {/* 1. Mode Tampilan */}
                  <div>
                    <label className="mb-2 block text-xs font-bold text-ink">{tr("onb_setup_mode_label", "Mode Tampilan")}</label>
                    <div className="grid grid-cols-3 gap-2.5">
                      {MODE_OPTIONS.map((m) => {
                        const Icon = m.icon;
                        const active = themeMode === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={(e) => handleSelectThemeMode(m.id, e)}
                            className={`flex flex-col items-start gap-1 rounded-2xl border p-3 text-left transition-all duration-200 cursor-pointer active:scale-[0.98] ${
                              active
                                ? "border-[var(--c-accent)] bg-surface2 text-ink shadow-xs"
                                : "border-border bg-surface text-sub hover:bg-surface2/60 hover:text-ink"
                            }`}
                            data-testid={`setup-mode-${m.id}`}
                          >
                            <div className="flex w-full items-center justify-between">
                              <Icon size={16} className={active ? "text-brand" : ""} />
                              {active && <Check size={14} className="text-brand" />}
                            </div>
                            <span className="text-xs sm:text-sm font-extrabold text-ink mt-1">{tr(m.labelKey, m.label)}</span>
                            <span className="text-[11px] text-sub leading-tight">{tr(m.descKey, m.desc)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 2. Warna Aksen Brand */}
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <label className="text-xs font-bold text-ink">
                        {canConfigureWorkspaceModules
                          ? tr("onb_setup_accent_brand", "Warna Aksen Brand")
                          : tr("onb_setup_accent_personal", "Warna Aksen Pilihan")}
                      </label>
                      <span className="font-mono text-[11px] font-semibold text-sub uppercase">
                        {accentHex}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {ACCENT_PRESETS.map((preset) => {
                        const active = accentHex.toLowerCase() === preset.accent.toLowerCase();
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => handleSelectAccentPreset(preset)}
                            title={preset.name}
                            className={`group inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                              active
                                ? "border-[var(--c-accent)] bg-surface2 text-ink shadow-xs"
                                : "border-border bg-surface text-sub hover:bg-surface2/60 hover:text-ink"
                            }`}
                            data-testid={`setup-accent-${preset.id}`}
                          >
                            <span
                              className="h-4 w-4 rounded-full border border-black/10 shrink-0 flex items-center justify-center"
                              style={{ backgroundColor: preset.accent }}
                            >
                              {active && <Check size={10} strokeWidth={3} color={getReadableTextColor(preset.accent)} />}
                            </span>
                            <span>{preset.name}</span>
                          </button>
                        );
                      })}

                      <label
                        className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
                        title={tr("onb_setup_accent_custom_title", "Pilih warna kustom")}
                      >
                        <input
                          type="color"
                          value={isHex(accentHex) ? accentHex : "#FF5364"}
                          onChange={(e) => handleCustomAccentChange(e.target.value)}
                          className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                          aria-label={tr("onb_setup_accent_custom_aria", "Warna aksen kustom")}
                          data-testid="setup-accent-custom"
                        />
                        <span>{tr("onb_setup_accent_custom", "Kustom")}</span>
                      </label>
                    </div>
                  </div>

                  {/* 3. Bentuk Sudut UI */}
                  <div>
                    <label className="mb-2 block text-xs font-bold text-ink">{tr("onb_setup_shape_label", "Bentuk Sudut Komponen UI")}</label>
                    <div className="grid grid-cols-3 gap-2.5">
                      {SHAPE_OPTIONS.map((s) => {
                        const active = shapeMode === s.id;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            data-shape-preview={s.id}
                            onClick={() => setShapeMode(s.id)}
                            style={{ borderRadius: s.previewRadius }}
                            className={`flex flex-col items-start gap-0.5 border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                              active
                                ? "border-[var(--c-accent)] bg-surface2 text-ink shadow-xs"
                                : "border-border bg-surface text-sub hover:bg-surface2/60 hover:text-ink"
                            }`}
                            data-testid={`setup-shape-${s.id}`}
                          >
                            <div className="flex w-full items-center justify-between gap-1">
                              <span className="text-xs font-extrabold text-ink">{tr(s.labelKey, s.label)}</span>
                              {active && <Check size={13} className="text-brand shrink-0" />}
                            </div>
                            <span className="text-[11px] text-sub leading-tight">{tr(s.descKey, s.desc)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 4. Latar Belakang Workspace */}
                  <div>
                    <label className="mb-2 block text-xs font-bold text-ink">{tr("onb_setup_bg_label", "Latar Belakang Workspace")}</label>
                    <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                      {BG_OPTIONS.map((opt) => {
                        const active = selectedBgKey === opt.key;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => setSelectedBgKey(opt.key)}
                            className={`group flex flex-col items-center gap-1 rounded-xl border p-1.5 transition-all cursor-pointer ${
                              active
                                ? "border-[var(--c-accent)] bg-surface2 shadow-xs"
                                : "border-border bg-surface hover:bg-surface2/50"
                            }`}
                            data-testid={`setup-bg-${opt.key}`}
                          >
                            <div
                              className="relative h-9 w-full rounded-lg border border-border/80 overflow-hidden flex items-center justify-center"
                              style={{ background: opt.previewCss }}
                            >
                              {active && (
                                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-surface/90 text-brand shadow-xs">
                                  <Check size={11} strokeWidth={3} />
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] font-semibold text-ink truncate w-full text-center">
                              {tr(opt.labelKey, opt.label)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Right Live Mini-Workspace Preview */}
                <div className="lg:col-span-5">
                  <div className="rounded-2xl border border-border bg-surface2/55 p-4 space-y-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-sub">
                        {tr("onb_setup_preview_title", "Pratinjau Langsung")}
                      </span>
                      <span className="text-[11px] font-semibold text-sub">
                        {resolvedMode === "dark" ? tr("onb_setup_preview_dark", "Mode Gelap") : tr("onb_setup_preview_light", "Mode Terang")}
                      </span>
                    </div>

                    {/* Preview Window Shell */}
                    <div className="relative overflow-hidden rounded-2xl border border-border p-4 space-y-3 min-h-[240px]">
                      <div aria-hidden className="pointer-events-none absolute inset-0" style={bgPreviewLayer.base} />
                      <div aria-hidden className="pointer-events-none absolute inset-0" style={bgPreviewLayer.overlay} />

                      <div className="relative z-10 rounded-xl border border-border bg-surface/95 p-3.5 shadow-sm space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <Logo size={28} ws={ws} />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-extrabold text-ink">
                                {ws?.name || tr("onb_setup_new_workspace", "Workspace Baru")}
                              </p>
                              <p className="text-[10px] text-sub">{tr("onb_setup_preview_dash", "Dashboard Utama")}</p>
                            </div>
                          </div>
                          <span
                            className="px-2.5 py-1 text-[10px] font-bold shrink-0"
                            style={{
                              backgroundColor: isHex(accentHex) ? accentHex : "#FF5364",
                              color: accentTextContrast,
                              borderRadius: "var(--btn-radius)",
                            }}
                          >
                            {tr("onb_setup_preview_new_task", "+ Tugas Baru")}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="rounded-lg border border-border bg-surface2/70 p-2.5">
                            <p className="text-[10px] font-semibold text-sub">{tr("onb_setup_preview_active_tasks", "Tugas Aktif")}</p>
                            <p className="mt-0.5 text-base font-extrabold text-ink tabular-nums">0</p>
                          </div>
                          <div className="rounded-lg border border-border bg-surface2/70 p-2.5">
                            <p className="text-[10px] font-semibold text-sub">{tr("onb_setup_preview_meetings", "Rapat Hari Ini")}</p>
                            <p className="mt-0.5 text-base font-extrabold text-ink tabular-nums">0</p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-border">
                          <div className="flex items-center gap-2 min-w-0">
                            <div
                              className="h-6 w-6 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0"
                              style={{
                                backgroundColor: isHex(accentHex) ? accentHex : "#FF5364",
                                color: accentTextContrast,
                              }}
                            >
                              {(me?.name || "A").slice(0, 1).toUpperCase()}
                            </div>
                            <span className="truncate text-[11px] font-medium text-sub">
                              {me?.name || tr("onb_setup_preview_account_fallback", "Akun Anda")} · {tr("onb_setup_preview_ready", "Siap bekerja")}
                            </span>
                          </div>
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: isHex(accentHex) ? accentHex : "#FF5364" }}
                          />
                        </div>
                      </div>
                    </div>

                    <p className="text-[11px] text-sub leading-relaxed">
                      {canConfigureWorkspaceModules ? (
                        <>{tr("onb_setup_preview_note_ws_prefix", "Anda maupun tim tetap dapat mengubah tampilan kapan saja di menu")} <b className="text-ink">{tr("nav_settings", "Pengaturan")}</b>.</>
                      ) : (
                        <>{tr("onb_setup_preview_note_acc_prefix", "Pengaturan ini hanya berlaku untuk akun Anda pribadi dan bisa diubah kapan saja di")} <b className="text-ink">{tr("nav_settings", "Pengaturan")}</b>.</>
                      )}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {canConfigureWorkspaceModules && step === 2 && (
            <div
              key="step-2"
              className={`${
                exitingDir > 0
                  ? "animate-oobe-exit-next"
                  : exitingDir < 0
                  ? "animate-oobe-exit-prev"
                  : stepDir > 0
                  ? "animate-oobe-step-next"
                  : stepDir < 0
                  ? "animate-oobe-step-prev"
                  : "animate-oobe-step"
              } space-y-6`}
              data-testid="setup-step-modules"
            >
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-border pb-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-brand">
                    <Sparkles size={14} />
                    <span>{tr("onb_setup_step2_badge", "Langkah 2 dari 2")}</span>
                  </div>
                  <h1 className="mt-1 text-xl sm:text-2xl font-extrabold tracking-tight text-ink">
                    {tr("onb_setup_step2_title", "Pilih Fitur Khusus & Asisten AI")}
                  </h1>
                  <p className="mt-1 text-xs sm:text-sm text-sub">
                    {tr("onb_setup_step2_desc", "Aktifkan fitur khusus yang dibutuhkan tim Anda. Semua fitur tetap dapat diubah nanti.")}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Special Features Toggle Grid */}
                <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    {
                      id: "sales",
                      title: tr("onb_setup_mod_sales_title", "Sales Pipeline & Library"),
                      desc: tr(
                        "onb_setup_mod_sales_desc",
                        "Tracker deal B2B, review Legal & Finance, serta Library dokumen (sepaket otomatis dengan Sales Pipeline)."
                      ),
                      badge: tr("onb_setup_mod_library_badge", "Termasuk Library"),
                      badgeIcon: FolderArchive,
                      icon: TrendingUp,
                      checked: salesEnabled,
                      onChange: setSalesEnabled,
                      testId: "setup-toggle-sales",
                    },
                    {
                      id: "hr",
                      title: tr("onb_setup_mod_hr_title", "HR & Karyawan"),
                      desc: tr(
                        "onb_setup_mod_hr_desc",
                        "Data karyawan, rekrutmen, offering letter, cuti tahunan & pengingat kontrak."
                      ),
                      icon: Users,
                      checked: hrEnabled,
                      onChange: setHrEnabled,
                      testId: "setup-toggle-hr",
                    },
                    {
                      id: "marketing",
                      title: tr("onb_setup_mod_marketing_title", "Marketing Hub"),
                      desc: tr(
                        "onb_setup_mod_marketing_desc",
                        "Perencanaan konten, kalender kampanye, analitik sosial & kolaborasi tim kreatif."
                      ),
                      icon: Megaphone,
                      checked: marketingEnabled,
                      onChange: setMarketingEnabled,
                      testId: "setup-toggle-marketing",
                    },
                    {
                      id: "studio",
                      title: tr("onb_setup_mod_studio_title", "Mini Studio"),
                      desc: tr(
                        "onb_setup_mod_studio_desc",
                        "Kartu ucapan otomatis & aslistudio untuk desain layout, foto dan email HTML."
                      ),
                      icon: Palette,
                      checked: studioEnabled,
                      onChange: setStudioEnabled,
                      testId: "setup-toggle-studio",
                    },
                    {
                      id: "games",
                      title: tr("onb_setup_mod_games_title", "Game"),
                      desc: tr(
                        "onb_setup_mod_games_desc",
                        "Live Quiz interaktif, ruang tunggu QR & leaderboard seru untuk engagement tim."
                      ),
                      icon: Gamepad2,
                      checked: gamesEnabled,
                      onChange: setGamesEnabled,
                      testId: "setup-toggle-games",
                    },
                    {
                      id: "marketplace",
                      title: tr("onb_setup_mod_mkt_title", "Marketplace Internal"),
                      desc: tr(
                        "onb_setup_mod_mkt_desc",
                        "Katalog produk & transaksi internal khusus antar anggota workspace."
                      ),
                      icon: ShoppingBag,
                      checked: marketplaceEnabled,
                      onChange: setMarketplaceEnabled,
                      testId: "setup-toggle-marketplace",
                    },
                  ].map((mod) => {
                    const Icon = mod.icon;
                    const BadgeIcon = mod.badgeIcon;
                    return (
                      <label
                        key={mod.id}
                        className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 transition-all duration-200 cursor-pointer ${
                          mod.checked
                            ? "border-[var(--c-accent)]/45 bg-surface shadow-xs"
                            : "border-border bg-surface/70 opacity-80 hover:opacity-100 hover:bg-surface2/40"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                              mod.checked ? "bg-brand/12 text-brand" : "bg-surface2 text-sub"
                            }`}
                          >
                            <Icon size={17} />
                          </div>
                          <Switch
                            checked={mod.checked}
                            onCheckedChange={mod.onChange}
                            data-testid={mod.testId}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-sm font-extrabold text-ink">{mod.title}</p>
                            {mod.badge && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-brand/10 px-1.5 py-0.5 text-[10px] font-bold text-brand">
                                {BadgeIcon && <BadgeIcon size={10} />}
                                {mod.badge}
                              </span>
                            )}
                          </div>
                          <p className="text-[11.5px] text-sub mt-1 leading-relaxed">{mod.desc}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>

                {/* Assistant Naming + Summary */}
                <div className="lg:col-span-5 space-y-4">
                  <div className="rounded-2xl border border-border bg-surface2/55 p-4 space-y-3 transition-colors duration-300">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
                        <Bot size={18} />
                      </div>
                      <div>
                        <p className="text-sm font-extrabold text-ink">{tr("onb_setup_ai_title", "Nama Asisten AI Workspace")}</p>
                        <p className="text-[11px] text-sub">{tr("onb_setup_ai_sub", "Muncul di obrolan, @mention & pengingat otomatis")}</p>
                      </div>
                    </div>

                    <input
                      type="text"
                      value={assistantName}
                      onChange={(e) => setAssistantName(e.target.value)}
                      placeholder={tr("onb_setup_ai_ph", "Contoh: Asli, Nova, Aura")}
                      maxLength={60}
                      className="h-11 w-full rounded-full border border-border bg-surface px-4 text-sm font-semibold text-ink outline-none focus:border-[var(--c-accent)] transition-colors"
                      data-testid="setup-assistant-name-input"
                    />

                    <div className="rounded-xl border border-border bg-surface p-3 text-xs text-sub leading-relaxed transition-colors">
                      <span className="font-bold text-ink">{assistantName.trim() || "Asli"}:</span>{" "}
                      &ldquo;{tr("onb_setup_ai_hello", "Halo")} {me?.name?.split(" ")[0] || tr("onb_setup_ai_admin_fallback", "Admin")}! {tr("onb_setup_ai_ws_word", "Workspace")}{" "}
                      <span className="font-semibold text-ink">{ws?.name}</span> {tr("onb_setup_ai_ready_suffix", "siap digunakan dalam kondisi bersih.")}&rdquo;
                    </div>
                  </div>

                  <div className="rounded-2xl border border-border bg-surface p-4 text-xs text-sub space-y-1.5 transition-colors">
                    <p className="font-extrabold text-ink">{tr("onb_setup_summary_title", "Ringkasan Konfigurasi Room")}</p>
                    <p>
                      {tr("onb_setup_summary_mode", "Mode:")} <span className="font-semibold text-ink">{(() => { const m = MODE_OPTIONS.find((x) => x.id === themeMode); return m ? tr(m.labelKey, m.label) : ""; })()}</span> ·{" "}
                      {tr("onb_setup_summary_shape", "Sudut UI:")} <span className="font-semibold text-ink">{(() => { const s = SHAPE_OPTIONS.find((x) => x.id === shapeMode); return s ? tr(s.labelKey, s.label) : ""; })()}</span>
                    </p>
                    <p>
                      {tr("onb_setup_summary_modules", "Fitur aktif:")}{" "}
                      <span className="font-semibold text-ink">
                        {[
                          salesEnabled && tr("onb_setup_mod_sales_short", "Sales Pipeline & Library"),
                          hrEnabled && tr("onb_setup_mod_hr_short", "HR & Karyawan"),
                          marketingEnabled && tr("onb_setup_mod_marketing_short", "Marketing Hub"),
                          studioEnabled && tr("onb_setup_mod_studio_short", "Mini Studio"),
                          gamesEnabled && tr("onb_setup_mod_games_short", "Game"),
                          marketplaceEnabled && tr("onb_setup_mod_mkt_short", "Marketplace"),
                        ]
                          .filter(Boolean)
                          .join(", ") || tr("onb_setup_mod_basic", "Kolaborasi Dasar")}
                      </span>
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Footer Navigation Controls */}
          <div className="mt-7 flex items-center justify-between gap-3 border-t border-border pt-5">
            {canConfigureWorkspaceModules && step === 2 ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => transitionToStep(1)}
                className="btn-ghost h-11 border border-border px-5 text-xs sm:text-sm font-bold text-ink inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                data-testid="setup-back-btn"
              >
                <ArrowLeft size={15} />
                <span>{tr("common_back", "Kembali")}</span>
              </button>
            ) : (
              <p className="text-xs text-sub hidden sm:block">
                {canConfigureWorkspaceModules
                  ? tr("onb_setup_footer_note_ws", "Room baru dimulai dalam kondisi kosong tanpa data room lain.")
                  : tr("onb_setup_footer_note_acc", "Pengaturan tampilan ini berlaku pribadi hanya untuk akun Anda.")}
              </p>
            )}

            <div className="flex items-center gap-2.5 ml-auto">
              {canConfigureWorkspaceModules && step === 1 ? (
                <button
                  type="button"
                  onClick={() => transitionToStep(2)}
                  className="btn-accent h-11 px-6 text-xs sm:text-sm font-extrabold shadow-sm inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                  data-testid="setup-next-btn"
                >
                  <span>{tr("common_next", "Lanjutkan")}</span>
                  <ArrowRight size={15} />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => persistAndEnterGreeting({ skipToDefaults: false })}
                  className="btn-accent h-11 px-6 text-xs sm:text-sm font-extrabold shadow-md inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  data-testid="setup-finish-btn"
                >
                  <span>{saving ? tr("onb_setup_saving_btn", "Menyimpan Pengaturan...") : tr("onb_setup_finish_btn", "Selesaikan & Masuk Dashboard")}</span>
                  <ArrowRight size={15} />
                </button>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
