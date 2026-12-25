import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Award,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Briefcase,
  Check,
  Clock,
  Compass,
  Download,
  Flame,
  Heart,
  HelpCircle,
  Layers,
  MessageSquare,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  Target,
  TrendingUp,
  Trophy,
  Users,
  Video,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../context/AppContext";
import { api } from "../../lib/api";
import { playQrappedSound } from "../../lib/sound";
import { getCachedWrapped, setCachedWrapped } from "../../lib/wrappedCache";
import { buildLocalQuarterlyWrapped } from "../../lib/wrappedLocalBuilder";
import { Avatar } from "../../components/common";
import { AppSelect } from "../../components/ui/select";
import { downloadQuarterlyWrappedPNG } from "../../lib/wrappedPosterExport";
import { WrappedBannerBackground } from "./WrappedRedPatterns";
import { WrappedSummaryCard16x9 } from "./WrappedSummaryCard16x9";

const TOTAL_SLIDES = 10;

const SLIDE_LABELS = [
  "Kuis & Waktumu",
  "Persona & Rekor",
  "Tugas & Fokus",
  "5 Tugas Menantang",
  "Prime Time & Streak",
  "Kolaborasi & Kudos",
  "Highlight Bisnis",
  "Intensitas Aslispace",
  "Target & Resolusi",
  "Kartu Ringkasan",
];

const RESOLUTION_PRESETS = [
  "On-Time ≥ 90%",
  "Zero Pending Review",
  "Kolaborasi Lintas Divisi",
  "Tuntaskan Target Closing",
  "Ritme Fokus Tanpa Lembur",
  "Respon Diskusi Lebih Cepat",
];

function formatCompactIdrShort(amountRaw) {
  const n = Math.max(0, Number(amountRaw) || 0);
  if (n >= 1_000_000_000) {
    const b = Math.round((n / 1_000_000_000) * 10) / 10;
    return `Rp ${String(b).replace(".", ",")} M`;
  }
  if (n >= 1_000_000) {
    const m = Math.round((n / 1_000_000) * 10) / 10;
    return `Rp ${String(m).replace(".", ",")} Jt`;
  }
  if (n >= 1_000) {
    return `Rp ${Math.round(n / 1_000).toLocaleString("id-ID")} Rb`;
  }
  return `Rp ${Math.round(n).toLocaleString("id-ID")}`;
}

const JAKARTA_FONT_STYLE = { fontFamily: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif" };

// Sports-broadcast crimson-anchored rank palettes for Top 5 Hardest Tasks & Workspace-Open Ranking
const SPORTS_RANK_THEMES = [
  {
    bar: "linear-gradient(96deg, #FF475C 0%, #D91E3A 58%, #881337 100%)",
    wedgeBg: "#FFFFFF",
    wedgeText: "#BE123C",
    scoreColor: "#FEF08A",
  },
  {
    bar: "linear-gradient(96deg, #B91C3C 0%, #881337 62%, #4C0519 100%)",
    wedgeBg: "#FFE4E6",
    wedgeText: "#9F1239",
    scoreColor: "#FFFFFF",
  },
  {
    bar: "linear-gradient(96deg, #272738 0%, #1C1C2B 60%, #14141F 100%)",
    wedgeBg: "#FECDD3",
    wedgeText: "#881337",
    scoreColor: "#FDA4AF",
  },
  {
    bar: "linear-gradient(96deg, #1E2436 0%, #141827 65%, #0D101B 100%)",
    wedgeBg: "#E2E8F0",
    wedgeText: "#0F172A",
    scoreColor: "#E2E8F0",
  },
  {
    bar: "linear-gradient(96deg, #2B1A22 0%, #1B1117 65%, #110B0F 100%)",
    wedgeBg: "#FEE2E2",
    wedgeText: "#7F1D1D",
    scoreColor: "#FCA5A5",
  },
];

const AWARD_ICON_MAP = {
  always_on_captain: Activity,
  palugada: Layers,
  pemadam: Flame,
  andalan: Users,
  penjelajah: Compass,
  brand_specialist: Target,
  speedrunner: Zap,
  marathon: Trophy,
  clutch: Clock,
  ontime_champion: CheckCircle2,
  konsisten: Calendar,
  early_bird: Sun,
  night_owl: Moon,
  diskusi_aktif: MessageSquare,
  hype_builder: Heart,
};

const AWARD_ACCENT_MAP = {
  variety: {
    iconBg: "bg-rose-500/15 text-rose-600 dark:text-rose-300",
    metric: "text-rose-600 dark:text-rose-300",
  },
  speed: {
    iconBg: "bg-brand/15 text-brand",
    metric: "text-brand",
  },
  rhythm: {
    iconBg: "bg-amber-500/15 text-amber-600 dark:text-amber-300",
    metric: "text-amber-600 dark:text-amber-300",
  },
  pillar: {
    iconBg: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300",
    metric: "text-emerald-600 dark:text-emerald-300",
  },
};

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (e) => setReduced(e.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  return reduced;
}

function AnimatedNumber({ value = 0, suffix = "", decimals = 0, duration = 640, className = "" }) {
  const reducedMotion = usePrefersReducedMotion();
  const target = Number(value) || 0;
  const [display, setDisplay] = useState(reducedMotion ? target : 0);

  useEffect(() => {
    if (reducedMotion) {
      setDisplay(target);
      return;
    }
    let rafId = null;
    const startTs = performance.now();
    const step = (now) => {
      const progress = Math.min(1, (now - startTs) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const nextVal = target * eased;
      setDisplay(decimals > 0 ? Math.round(nextVal * 10) / 10 : Math.round(nextVal));
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        setDisplay(target);
      }
    };
    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [target, duration, decimals, reducedMotion]);

  const formatted =
    decimals > 0
      ? Number.isInteger(display)
        ? display.toLocaleString("id-ID")
        : display.toFixed(decimals).replace(".", ",")
      : Math.round(display).toLocaleString("id-ID");

  return (
    <span className={`tabular-nums ${className}`}>
      {formatted}
      {suffix}
    </span>
  );
}

function DeltaReadout({ delta, unit = "%", label = "vs kuartal lalu", dark = false }) {
  if (delta === null || delta === undefined) return null;
  const num = Number(delta);
  const positive = num > 0;
  const negative = num < 0;
  const Icon = positive ? ArrowUpRight : negative ? ArrowDownRight : TrendingUp;
  const colorClass = dark
    ? positive
      ? "text-emerald-300"
      : negative
      ? "text-rose-300"
      : "text-white/75"
    : positive
    ? "text-emerald-600 dark:text-emerald-400"
    : negative
    ? "text-rose-600 dark:text-rose-400"
    : "text-sub";

  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold tabular-nums ${colorClass}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>
        {positive ? "+" : ""}
        {num}
        {unit}
      </span>
      {label ? (
        <span className={dark ? "font-normal text-white/65 truncate" : "font-normal text-sub truncate"}>
          {label}
        </span>
      ) : null}
    </span>
  );
}

function RedPatternBanner({ bannerUrl = "", className = "", children }) {
  return (
    <div
      className={`relative overflow-hidden rounded-[22px] border border-rose-500/25 bg-[#12141B] text-white shadow-lg ${className}`}
    >
      <WrappedBannerBackground customUrl={bannerUrl} className="absolute inset-0 h-full w-full" />
      <div className="relative z-10">{children}</div>
    </div>
  );
}

function SportsStandingRow({
  rank,
  score,
  scoreUnit = "JAM",
  title,
  subtitle,
  avatarUser,
  isHighlighted = false,
  highlightLabel = "Kamu",
  index = 0,
  expanded = false,
  onToggle,
  breakdown = [],
  metaLine = "",
}) {
  const theme = SPORTS_RANK_THEMES[Math.min(index, SPORTS_RANK_THEMES.length - 1)];

  return (
    <div className="wrapped-row-enter space-y-1.5" style={{ animationDelay: `${index * 75}ms` }}>
      <button
        type="button"
        onClick={onToggle}
        className={`group relative flex min-h-[72px] w-full items-stretch overflow-hidden rounded-xl text-left transition-transform duration-150 hover:scale-[1.008] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand cursor-pointer ${
          isHighlighted ? "ring-2 ring-rose-400 ring-offset-2 ring-offset-surface" : ""
        }`}
        style={{ background: theme.bar }}
      >
        {/* Left Metric Column */}
        <div className="flex w-[84px] sm:w-[96px] shrink-0 flex-col items-center justify-center px-2 py-2.5 bg-black/25">
          <span
            className="text-[22px] sm:text-[26px] leading-none font-extrabold tracking-tight tabular-nums"
            style={{ color: theme.scoreColor }}
          >
            <AnimatedNumber value={score} duration={540 + index * 65} />
          </span>
          <span className="mt-1 text-[9px] font-bold tracking-[0.12em] text-white/80 uppercase">
            {scoreUnit}
          </span>
        </div>

        {/* Center Identity */}
        <div className="flex min-w-0 flex-1 items-center gap-3 px-3 sm:px-4 py-2.5">
          {avatarUser ? (
            <div className="relative shrink-0">
              <Avatar
                user={avatarUser}
                size={38}
                showStatus={false}
                ringDeadline={false}
                className="ring-2 ring-white/35 shadow-sm"
              />
            </div>
          ) : null}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p
                className="truncate text-[14px] sm:text-[15px] font-extrabold tracking-tight text-white leading-snug"
                style={{ color: "#FFFFFF" }}
              >
                {title}
              </p>
              {isHighlighted && (
                <span className="shrink-0 text-[10px] font-bold tracking-wide text-amber-200">
                  · {highlightLabel}
                </span>
              )}
            </div>
            <p
              className="truncate text-[11px] sm:text-[12px] font-medium text-white/95 mt-0.5"
              style={{ color: "rgba(255, 255, 255, 0.92)" }}
            >
              {subtitle}
            </p>
            {metaLine ? (
              <p
                className="truncate text-[11px] text-white/80 mt-0.5"
                style={{ color: "rgba(255, 255, 255, 0.78)" }}
              >
                {metaLine}
              </p>
            ) : null}
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-white/90 transition-transform duration-150 ${
              expanded ? "rotate-180" : ""
            }`}
            style={{ color: "rgba(255, 255, 255, 0.88)" }}
          />
        </div>

        {/* Right Slanted Rank Wedge */}
        <div
          className="flex w-[54px] sm:w-[62px] shrink-0 items-center justify-center pl-2"
          style={{
            background: theme.wedgeBg,
            color: theme.wedgeText,
            clipPath: "polygon(22% 0%, 100% 0%, 100% 100%, 0% 100%)",
          }}
        >
          <span className="text-[16px] sm:text-[18px] font-extrabold tracking-tight tabular-nums">
            #{rank}
          </span>
        </div>
      </button>

      {expanded && Array.isArray(breakdown) && breakdown.length > 0 && (
        <div className="wrapped-fade-down rounded-xl border border-border bg-surface2/75 px-3.5 py-2.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
            {breakdown.map((item, i) => (
              <div key={i} className="flex items-center justify-between gap-2">
                <span className="text-sub truncate">{item.label}</span>
                <span className="font-semibold text-ink tabular-nums shrink-0">
                  {item.value}
                  {item.points > 0 ? <span className="ml-1.5 text-brand font-bold">+{item.points}</span> : null}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function QuarterlyWrappedModal({
  open,
  onOpenChange,
  onMarkedSeen,
  userId = null,
  initialData = null,
}) {
  const { session, users: ctxUsers, tasks: ctxTasks, meetings: ctxMeetings, platformNotices } = useApp() || {};
  const effectiveUserId = userId || session?.user?.user_id || null;
  const platformWrappedBannerUrl = String(platformNotices?.login_branding?.wrapped_banner_url || "").trim();

  const localCtxRef = useRef({
    me: session?.user || null,
    workspace: session?.workspace || null,
    users: ctxUsers,
    tasks: ctxTasks,
    meetings: ctxMeetings,
    wrappedBannerUrl: platformWrappedBannerUrl,
  });
  localCtxRef.current = {
    me: session?.user || null,
    workspace: session?.workspace || null,
    users: ctxUsers,
    tasks: ctxTasks,
    meetings: ctxMeetings,
    wrappedBannerUrl: platformWrappedBannerUrl,
  };

  const [selectedQuarter, setSelectedQuarter] = useState("");
  const [data, setData] = useState(
    () =>
      initialData ||
      getCachedWrapped(effectiveUserId, "") ||
      (session?.user?.user_id ? buildLocalQuarterlyWrapped(localCtxRef.current, "") : null)
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [slide, setSlide] = useState(0);
  const [direction, setDirection] = useState(1);
  const [exitDir, setExitDir] = useState(0);
  const [expandedTaskId, setExpandedTaskId] = useState(null);
  const [expandedOpenerId, setExpandedOpenerId] = useState(null);
  const [awardFilter, setAwardFilter] = useState("all");
  const [selectedAwardId, setSelectedAwardId] = useState(null);
  const [downloadingPng, setDownloadingPng] = useState(false);
  const [quizChoice, setQuizChoice] = useState(null);
  const [quizRevealed, setQuizRevealed] = useState(false);
  const [resTags, setResTags] = useState([]);
  const [resNote, setResNote] = useState("");
  const [savingResolution, setSavingResolution] = useState(false);
  const [resolutionSaved, setResolutionSaved] = useState(false);

  const touchStartXRef = useRef(null);
  const markedRef = useRef(false);
  const stageRef = useRef(null);
  const slideTimerRef = useRef(null);

  const syncResolutionFromPayload = useCallback((payload) => {
    const res = payload?.personal_wrapped?.resolution;
    if (res && typeof res === "object") {
      setResTags(Array.isArray(res.focus_tags) ? res.focus_tags : []);
      setResNote(String(res.note || ""));
      setResolutionSaved(Boolean(res.updated_at || (res.focus_tags?.length || 0) > 0 || res.note));
    } else {
      setResTags([]);
      setResNote("");
      setResolutionSaved(false);
    }
  }, []);

  const fetchWrapped = useCallback(
    async (quarterKey = "", { silent = false } = {}) => {
      if (!silent) setLoading(true);
      setError("");
      try {
        const url = quarterKey
          ? `/wrapped/quarterly?quarter=${encodeURIComponent(quarterKey)}`
          : "/wrapped/quarterly";
        const res = await api.get(url);
        const payload = res.data;
        setData(payload);
        syncResolutionFromPayload(payload);
        if (effectiveUserId) setCachedWrapped(effectiveUserId, quarterKey, payload);
        if (!quarterKey && payload?.quarter_meta?.key) {
          setSelectedQuarter(payload.quarter_meta.key);
        }
        setExpandedTaskId(null);
        setExpandedOpenerId(null);
        setSelectedAwardId(null);
      } catch (err) {
        const localFallback = buildLocalQuarterlyWrapped(localCtxRef.current, quarterKey);
        if (localFallback) {
          setData(localFallback);
          syncResolutionFromPayload(localFallback);
          if (!quarterKey && localFallback?.quarter_meta?.key) {
            setSelectedQuarter(localFallback.quarter_meta.key);
          }
          setError("");
        } else if (!silent) {
          setError(err?.response?.data?.detail || "Gagal memuat data Q-Recap.");
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [effectiveUserId, syncResolutionFromPayload]
  );

  // Instant open with cached/local seed (zero delay), quiet server refresh in background
  useEffect(() => {
    if (!open) return;
    if (slideTimerRef.current) {
      clearTimeout(slideTimerRef.current);
      slideTimerRef.current = null;
    }
    setSlide(0);
    setDirection(1);
    setExitDir(0);
    setAwardFilter("all");
    setExpandedTaskId(null);
    setExpandedOpenerId(null);
    setSelectedAwardId(null);
    setQuizChoice(null);
    setQuizRevealed(false);
    markedRef.current = false;

    const cached = initialData || getCachedWrapped(effectiveUserId, "");
    if (cached) {
      setData(cached);
      syncResolutionFromPayload(cached);
      setLoading(false);
      if (cached?.quarter_meta?.key) {
        setSelectedQuarter(cached.quarter_meta.key);
      }
      fetchWrapped("", { silent: true });
    } else {
      const localSeed = buildLocalQuarterlyWrapped(localCtxRef.current, "");
      if (localSeed) {
        setData(localSeed);
        syncResolutionFromPayload(localSeed);
        setLoading(false);
        if (localSeed?.quarter_meta?.key) {
          setSelectedQuarter(localSeed.quarter_meta.key);
        }
        fetchWrapped("", { silent: true });
      } else {
        fetchWrapped("");
      }
    }
  }, [open, effectiveUserId, initialData, fetchWrapped, syncResolutionFromPayload]);

  // Lock background page scroll while portal modal is open
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const [sfxMuted, setSfxMuted] = useState(() => {
    try {
      return typeof window !== "undefined" && localStorage.getItem("qrapped_sfx_muted") === "1";
    } catch {
      return false;
    }
  });

  const playSfx = useCallback(
    (effect) => {
      playQrappedSound(effect, { muted: sfxMuted });
    },
    [sfxMuted]
  );

  const toggleSfxMute = useCallback(() => {
    setSfxMuted((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("qrapped_sfx_muted", next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      if (!next) {
        playQrappedSound("pop_expand", { muted: false });
      }
      return next;
    });
  }, []);

  // Permanently mark quarter as explored ONLY once the user reaches the final Summary Card slide
  useEffect(() => {
    if (!open || slide !== TOTAL_SLIDES - 1) return;
    const latestKey = data?.quarter_meta?.latest_completed_key;
    if (latestKey && !markedRef.current) {
      markedRef.current = true;
      onMarkedSeen?.(latestKey);
      api.post("/wrapped/mark-seen", { quarter: latestKey }).catch(() => {});
    }
  }, [open, slide, data?.quarter_meta?.latest_completed_key, onMarkedSeen]);

  const handleClose = useCallback(() => {
    playSfx("close");
    onOpenChange(false);
  }, [onOpenChange, playSfx]);

  useEffect(() => {
    return () => {
      if (slideTimerRef.current) {
        clearTimeout(slideTimerRef.current);
        slideTimerRef.current = null;
      }
    };
  }, []);

  const goToSlide = useCallback(
    (nextIdx) => {
      const clamped = Math.max(0, Math.min(TOTAL_SLIDES - 1, nextIdx));
      if (clamped === slide && !slideTimerRef.current) return;
      const forward = clamped >= slide;

      if (forward && clamped === 1) {
        playSfx("reveal_award");
      } else if (forward && clamped === 7) {
        playSfx("reveal_rank");
      } else if (clamped === TOTAL_SLIDES - 1) {
        playSfx("reveal_finale");
      } else {
        playSfx(forward ? "whoosh_next" : "whoosh_prev");
      }

      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

      // If rapid-clicking mid-transition or reduced motion, commit cleanly without stacking delays
      if (slideTimerRef.current || prefersReduced) {
        if (slideTimerRef.current) {
          clearTimeout(slideTimerRef.current);
          slideTimerRef.current = null;
        }
        if (stageRef.current) stageRef.current.scrollTop = 0;
        setExitDir(0);
        setDirection(forward ? 1 : -1);
        setSlide(clamped);
        return;
      }

      setExitDir(forward ? 1 : -1);
      slideTimerRef.current = setTimeout(() => {
        slideTimerRef.current = null;
        if (stageRef.current) stageRef.current.scrollTop = 0;
        setDirection(forward ? 1 : -1);
        setSlide(clamped);
        setExitDir(0);
      }, 220);
    },
    [slide, playSfx]
  );

  const handleQuarterChange = (nextKey) => {
    if (slideTimerRef.current) {
      clearTimeout(slideTimerRef.current);
      slideTimerRef.current = null;
    }
    playSfx("quarter_switch");
    setSelectedQuarter(nextKey);
    setSlide(0);
    setDirection(1);
    setExitDir(0);
    setQuizChoice(null);
    setQuizRevealed(false);
    const cached = getCachedWrapped(effectiveUserId, nextKey);
    if (cached) {
      setData(cached);
      syncResolutionFromPayload(cached);
      fetchWrapped(nextKey, { silent: true });
    } else {
      const localSeed = buildLocalQuarterlyWrapped(localCtxRef.current, nextKey);
      if (localSeed) {
        setData(localSeed);
        syncResolutionFromPayload(localSeed);
        fetchWrapped(nextKey, { silent: true });
      } else {
        fetchWrapped(nextKey);
      }
    }
  };

  const handleToggleResTag = (tag) => {
    playSfx("pop_expand");
    setResolutionSaved(false);
    setResTags((prev) => {
      if (prev.includes(tag)) return prev.filter((t) => t !== tag);
      if (prev.length >= 3) return [...prev.slice(1), tag];
      return [...prev, tag];
    });
  };

  const handleSaveResolution = async () => {
    const qKey = data?.quarter_meta?.key;
    if (!qKey || savingResolution) return;
    setSavingResolution(true);
    const payloadRes = {
      focus_tags: resTags,
      note: resNote.trim(),
      updated_at: new Date().toISOString(),
    };
    try {
      await api.post("/wrapped/resolution", {
        quarter: qKey,
        focus_tags: payloadRes.focus_tags,
        note: payloadRes.note,
      });
    } catch {
      // gracefully persist locally as fallback
    } finally {
      try {
        if (effectiveUserId) {
          localStorage.setItem(
            `qrecap_resolution_${effectiveUserId}_${qKey}`,
            JSON.stringify(payloadRes)
          );
        }
      } catch {}
      setData((prev) =>
        prev
          ? {
              ...prev,
              personal_wrapped: {
                ...(prev.personal_wrapped || {}),
                resolution: payloadRes,
              },
            }
          : prev
      );
      setSavingResolution(false);
      setResolutionSaved(true);
      playSfx("resolution_save");
      toast.success("Target & resolusi kuartal berikutnya berhasil disimpan!");
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleClose();
      } else if (e.key === "ArrowRight") {
        if (slide < TOTAL_SLIDES - 1) goToSlide(slide + 1);
      } else if (e.key === "ArrowLeft") {
        if (slide > 0) goToSlide(slide - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, slide, goToSlide, handleClose]);

  const handleDownloadPng = async () => {
    if (!data || downloadingPng) return;
    setDownloadingPng(true);
    try {
      await downloadQuarterlyWrappedPNG(data);
      playSfx("download_png");
      toast.success("Kartu ringkasan Q-Recap personal berhasil diunduh (PNG).");
    } catch (err) {
      toast.error(err?.message || "Gagal mengunduh gambar PNG.");
    } finally {
      setDownloadingPng(false);
    }
  };

  const awards = useMemo(() => (Array.isArray(data?.member_awards) ? data.member_awards : []), [data]);
  const filteredAwards = useMemo(() => {
    if (awardFilter === "all") return awards;
    return awards.filter((a) => a.category === awardFilter);
  }, [awards, awardFilter]);

  const selectedAward = useMemo(
    () => awards.find((a) => a.id === selectedAwardId) || null,
    [awards, selectedAwardId]
  );

  const awardFilterCounts = useMemo(() => {
    const counts = { all: awards.length, variety: 0, speed: 0, rhythm: 0, pillar: 0 };
    for (const a of awards) {
      if (counts[a.category] !== undefined) counts[a.category] += 1;
    }
    return counts;
  }, [awards]);

  if (!open || typeof document === "undefined") return null;

  const qMeta = data?.quarter_meta || {};
  const personal = data?.personal_wrapped || {};
  const pUser = personal.user || data?.my_highlight?.user || session?.user || {};
  const pUsage = personal.usage || {};
  const pTasks = personal.tasks || {};
  const hardestTasks = Array.isArray(personal.hardest_tasks) ? personal.hardest_tasks : [];
  const pRhythm = personal.rhythm || {};
  const pComm = personal.communication || {};
  const topContacts = Array.isArray(pComm.top_contacts) ? pComm.top_contacts : [];
  const myAward = personal.my_award || data?.my_highlight?.award || null;
  const persona = personal.persona || {
    id: "steady_anchor",
    title: "Steady Anchor",
    emoji: "🛡️",
    tagline: "Eksekusi tenang, rapi, dan menjadi sandaran stabil bagi tim sepanjang kuartal.",
    traits: [],
  };
  const bestMoments = personal.best_moments || {
    fastest_task: pTasks.fastest_task || null,
    most_discussed_task: null,
  };
  const kudosReceived = personal.kudos_received || {
    total_received: 0,
    top_emojis: [],
    top_supporters: [],
  };
  const bizHighlights = personal.business_highlights || {
    meetings_count: pComm.meetings_attended || 0,
    meeting_hours: 0,
    meeting_hours_label: "0",
    avg_meeting_minutes: 0,
    has_sales_deals: false,
    deals_touched: 0,
    deals_won: 0,
    pipeline_value: 0,
    won_value: 0,
    active_brands_count: Array.isArray(pTasks.top_brands) ? pTasks.top_brands.length : 0,
    deliverables_completed: pTasks.completed || 0,
    top_brands_preview: [],
  };
  const quiz = personal.quiz || null;

  const openRanking = data?.workspace_open_ranking || {
    my_rank: 1,
    total_members: 1,
    percentile_top: 100,
    tier_label: "Aktif & Terhubung Rutin",
    my_opens: pUsage.opens_count || 0,
    my_hours: pUsage.total_hours || 0,
    my_hours_label: pUsage.total_hours_label || "0",
    my_active_days: pUsage.active_days_count || 0,
    is_top_one: true,
    gap_to_first_opens: 0,
    leader: null,
    top_openers: [],
  };
  const topOpeners = Array.isArray(openRanking.top_openers) ? openRanking.top_openers : [];

  const divSum = data?.division_summary || {};
  const topDuo = data?.top_duo || null;
  const availableQuarters = Array.isArray(data?.available_quarters) ? data.available_quarters : [];
  const workspaceName =
    String(data?.workspace_name || session?.workspace?.brand_name || session?.workspace?.name || "Aslispace").trim() ||
    "Aslispace";
  const cleanDept = (raw) => {
    const s = String(raw || "").trim();
    return s && s.toLowerCase() !== "umum" ? s : "";
  };

  // Live Platform Owner Console banner URL (GIF / Image) takes immediate effect, fallback to default red orbital arcs
  const activeBannerUrl = platformWrappedBannerUrl || String(data?.wrapped_banner_url || "").trim();

  const slideAnimClass =
    exitDir > 0
      ? "wrapped-slide-exit-next"
      : exitDir < 0
      ? "wrapped-slide-exit-prev"
      : direction >= 0
      ? "wrapped-slide-next"
      : "wrapped-slide-prev";
  const firstName = String(pUser.name || "Kamu").trim().split(/\s+/)[0];

  const hourlyDist = Array.isArray(pRhythm.hourly_distribution) ? pRhythm.hourly_distribution : [];
  const maxHourly = Math.max(1, ...hourlyDist.map((h) => Number(h.value || 0)));

  const weekdayDist = Array.isArray(pRhythm.weekday_distribution) ? pRhythm.weekday_distribution : [];
  const maxWeekday = Math.max(1, ...weekdayDist.map((w) => Number(w.value || 0)));

  const modalNode = (
    <div
      className="wrapped-backdrop-enter fixed inset-0 z-[250] flex items-center justify-center bg-slate-950/75 backdrop-blur-md p-2.5 sm:p-5 font-sans"
      style={JAKARTA_FONT_STYLE}
      role="dialog"
      aria-modal="true"
      aria-label="Q-Recap Personal"
      data-testid="quarterly-wrapped-modal"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        onTouchStart={(e) => {
          touchStartXRef.current = e.touches?.[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          const startX = touchStartXRef.current;
          touchStartXRef.current = null;
          if (startX === null) return;
          const endX = e.changedTouches?.[0]?.clientX ?? startX;
          const deltaX = endX - startX;
          if (Math.abs(deltaX) > 54) {
            if (deltaX < 0 && slide < TOTAL_SLIDES - 1) goToSlide(slide + 1);
            if (deltaX > 0 && slide > 0) goToSlide(slide - 1);
          }
        }}
        className="wrapped-modal-enter relative flex h-[min(690px,90dvh)] w-full max-w-[780px] flex-col overflow-hidden rounded-[26px] border border-border bg-surface text-ink shadow-2xl font-sans"
        style={JAKARTA_FONT_STYLE}
      >
        {/* Top Story Progress + Archive Quarter Picker Header */}
        <div className="shrink-0 border-b border-border bg-surface px-4 sm:px-6 pt-4 pb-3 space-y-2.5">
          <div className="grid grid-cols-10 gap-1.5" role="tablist" aria-label="Tahap slide Q-Recap">
            {SLIDE_LABELS.map((label, idx) => {
              const filled = idx <= slide;
              return (
                <button
                  key={label}
                  type="button"
                  role="tab"
                  aria-selected={idx === slide}
                  title={`${idx + 1}. ${label}`}
                  onClick={() => goToSlide(idx)}
                  className="group py-1 cursor-pointer"
                >
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface2">
                    <div
                      className={`h-full w-full origin-left rounded-full bg-brand transition-transform duration-500 ease-out ${
                        filled ? "scale-x-100" : "scale-x-0"
                      }`}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-sub min-w-0">
              <span className="font-bold text-ink truncate">
                {pUser.name ? `${pUser.name}` : "Q-Recap"}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{SLIDE_LABELS[slide]}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums font-medium">
                {slide + 1}/{TOTAL_SLIDES}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {availableQuarters.length > 0 && (
                <AppSelect
                  value={selectedQuarter || qMeta.key || ""}
                  onValueChange={handleQuarterChange}
                  options={availableQuarters.map((q) => ({ value: q.key, label: q.label }))}
                  aria-label="Pilih arsip kuartal"
                  align="end"
                  className="h-8 w-auto min-w-[152px] px-3 text-xs"
                />
              )}

              <button
                type="button"
                onClick={toggleSfxMute}
                aria-label={sfxMuted ? "Aktifkan efek suara Q-Recap" : "Bisukan efek suara Q-Recap"}
                title={sfxMuted ? "Aktifkan suara" : "Bisukan suara"}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface2 text-sub hover:text-ink hover:bg-surface2/80 transition-colors cursor-pointer"
              >
                {sfxMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4 text-brand" />}
              </button>

              <button
                type="button"
                onClick={handleClose}
                aria-label="Tutup Q-Recap"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface2 text-sub hover:text-ink hover:bg-surface2/80 transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Main Scrollable Slide Stage (Consistent height container across all slides) */}
        <div
          ref={stageRef}
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 sm:px-6 py-4 sm:py-5"
        >
          {loading && !data ? (
            <div className="space-y-4">
              <RedPatternBanner bannerUrl={activeBannerUrl} className="p-6 sm:p-7 min-h-[260px] flex flex-col justify-center">
                <div className="h-3.5 w-40 rounded bg-white/15 animate-pulse" />
                <div className="mt-3 h-10 w-64 rounded bg-white/20 animate-pulse" />
                <div className="mt-4 h-3 w-72 rounded bg-white/10 animate-pulse" />
              </RedPatternBanner>
              <div className="grid grid-cols-3 gap-3 items-stretch">
                <div className="h-[116px] rounded-2xl bg-surface2 animate-pulse" />
                <div className="h-[116px] rounded-2xl bg-surface2 animate-pulse" />
                <div className="h-[116px] rounded-2xl bg-surface2 animate-pulse" />
              </div>
            </div>
          ) : error && !data ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 py-14 text-center">
              <p className="text-sm font-semibold text-ink">{error}</p>
              <button
                type="button"
                onClick={() => fetchWrapped(selectedQuarter)}
                className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white hover:opacity-95 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Coba Muat Ulang
              </button>
            </div>
          ) : data ? (
            <div key={`${qMeta.key}-${slide}`} className={`${slideAnimClass} space-y-4`}>
              {/* ================================================================
                  SLIDE 1 — MINI KUIS & WAKTU DI ASLISPACE (DENGAN PERIODE DATA)
                 ================================================================ */}
              {slide === 0 && (
                <div className="space-y-4">
                  <RedPatternBanner bannerUrl={activeBannerUrl} className="p-5 sm:p-6">
                    <div className="flex items-center gap-3.5">
                      <Avatar
                        user={pUser}
                        size={48}
                        showStatus={false}
                        ringDeadline={false}
                        className="ring-2 ring-rose-400/75 shadow-md shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-rose-200">
                          Q-Recap Personal · {qMeta.label} · {qMeta.range_label}
                        </p>
                        <h2 className="mt-0.5 text-xl sm:text-2xl font-extrabold tracking-tight text-white [text-wrap:balance]">
                          Halo {firstName}, ini jejak kerjamu di {qMeta.label}
                        </h2>
                      </div>
                    </div>

                    {/* Interactive Mini Quiz before revealing exact numbers */}
                    {quiz && !quizRevealed ? (
                      <div className="mt-5 rounded-2xl bg-black/60 backdrop-blur-sm border border-white/15 p-4 sm:p-5 space-y-3.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand/25 text-rose-200 border border-rose-400/40">
                              <HelpCircle className="h-4 w-4" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-[11px] font-bold uppercase tracking-wider text-rose-200">
                                Mini Kuis Pemanasan
                              </p>
                              <p className="mt-0.5 text-sm font-bold text-white leading-snug">
                                {quiz.question}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              playSfx("quiz_reveal");
                              setQuizRevealed(true);
                            }}
                            className="shrink-0 text-[11px] font-semibold text-white/75 hover:text-white underline underline-offset-2 cursor-pointer"
                          >
                            Langsung buka
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {(quiz.options || []).map((opt, idx) => (
                            <button
                              key={opt.label}
                              type="button"
                              onClick={() => {
                                setQuizChoice(idx);
                                setQuizRevealed(true);
                                playSfx(idx === quiz.correct_index ? "quiz_correct" : "quiz_reveal");
                              }}
                              className="group flex items-center justify-between rounded-xl border border-white/20 bg-white/10 px-3.5 py-3 text-left text-sm font-extrabold text-white transition-all duration-150 hover:border-rose-300 hover:bg-brand/30 active:scale-[0.98] cursor-pointer"
                            >
                              <span className="tabular-nums">{opt.label}</span>
                              <ArrowRight className="h-3.5 w-3.5 text-white/70 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-white" />
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <>
                        {quiz && quizChoice !== null && (
                          <div className="wrapped-fade-down mt-4 flex items-center justify-between gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-2 text-xs text-white">
                            <span className="font-semibold">
                              {quizChoice === quiz.correct_index
                                ? "🎯 Tebakanmu jitu! "
                                : "✨ Hampir tepat! "}
                              <span className="font-normal text-white/90">{quiz.reveal_text}</span>
                            </span>
                          </div>
                        )}

                        {/* Two strictly equal-height hero metric boxes */}
                        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-stretch">
                          <div className="wrapped-stagger-1 flex h-full min-h-[168px] flex-col justify-between rounded-2xl bg-black/55 backdrop-blur-sm border border-white/15 p-4">
                            <p className="text-[11px] font-bold tracking-wider text-rose-200 uppercase">
                              Waktu Dihabiskan di Aslispace
                            </p>
                            <div className="my-2 flex items-baseline gap-2">
                              <span className="text-4xl sm:text-[46px] font-extrabold leading-none tracking-tight text-white">
                                <AnimatedNumber value={pUsage.total_hours || 0} decimals={1} />
                              </span>
                              <span className="text-sm font-bold text-rose-200">jam</span>
                            </div>
                            <div className="space-y-1">
                              <p className="text-[11px] font-semibold text-amber-200/95 tabular-nums">
                                Periode data: {qMeta.data_range_label || qMeta.range_label} (WIB)
                              </p>
                              <p className="text-xs text-white/80 leading-relaxed line-clamp-2 tabular-nums">
                                {pUsage.avg_session_minutes > 0
                                  ? `Rata-rata ${pUsage.avg_session_minutes} menit per sesi · ${
                                      pUsage.source === "tracked"
                                        ? "tercatat real-time"
                                        : pUsage.source === "blended"
                                          ? "real-time + histori aktivitas"
                                          : "estimasi aktivitas historis"
                                    }`
                                  : `Tercatat otomatis saat kamu aktif · ${
                                      pUsage.source === "tracked"
                                        ? "real-time"
                                        : pUsage.source === "blended"
                                          ? "real-time + histori"
                                          : "estimasi aktivitas historis"
                                    }`}
                              </p>
                            </div>
                          </div>

                          <div className="wrapped-stagger-2 flex h-full min-h-[168px] flex-col justify-between rounded-2xl bg-black/55 backdrop-blur-sm border border-white/15 p-4">
                            <p className="text-[11px] font-bold tracking-wider text-rose-200 uppercase">
                              Frekuensi Buka Aslispace
                            </p>
                            <div className="my-2 flex items-baseline gap-2">
                              <span className="text-4xl sm:text-[46px] font-extrabold leading-none tracking-tight text-white">
                                <AnimatedNumber value={pUsage.opens_count || 0} />
                              </span>
                              <span className="text-sm font-bold text-rose-200">kali buka</span>
                            </div>
                            <p className="text-xs text-white/80 leading-relaxed line-clamp-2 tabular-nums">
                              Hadir aktif pada {pUsage.active_days_count || 0} hari berbeda · Peringkat #{openRanking.my_rank} dari {openRanking.total_members} anggota
                            </p>
                          </div>
                        </div>
                      </>
                    )}

                    {!data.has_activity && qMeta.current_quarter_key && !qMeta.is_current && (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-300/25 bg-black/55 px-3.5 py-2.5 text-xs text-white/90">
                        <span>Belum ada aktivitas pribadimu tercatat di {qMeta.label}.</span>
                        <button
                          type="button"
                          onClick={() => handleQuarterChange(qMeta.current_quarter_key)}
                          className="font-bold text-rose-300 hover:text-white underline underline-offset-2 cursor-pointer"
                        >
                          Lihat Kuartal Berjalan ({qMeta.current_quarter_key})
                        </button>
                      </div>
                    )}
                  </RedPatternBanner>

                  {/* Personal Quick Preview Strip — 3 identical height cards */}
                  <div className="wrapped-stagger-3 grid grid-cols-1 sm:grid-cols-3 gap-3 items-stretch">
                    <div className="flex h-full min-h-[112px] flex-col justify-between rounded-2xl border border-border bg-surface2/55 p-4">
                      <p className="text-[11px] text-sub font-semibold">Total Tugasmu</p>
                      <p className="text-2xl sm:text-[28px] font-extrabold text-ink leading-none tracking-tight">
                        <AnimatedNumber value={pTasks.total_touched || 0} />
                      </p>
                      <p className="text-[11px] text-sub tabular-nums truncate">
                        {pTasks.completed || 0} tuntas penuh
                      </p>
                    </div>

                    <div className="flex h-full min-h-[112px] flex-col justify-between rounded-2xl border border-border bg-surface2/55 p-4">
                      <p className="text-[11px] text-sub font-semibold">Rekor Streak</p>
                      <p className="text-2xl sm:text-[28px] font-extrabold text-brand leading-none tracking-tight">
                        <AnimatedNumber value={pRhythm.longest_streak_days || 0} />
                        <span className="ml-1 text-sm font-bold">hari</span>
                      </p>
                      <p className="text-[11px] text-sub truncate">
                        {pRhythm.streak_range_label || "Aktif berturut-turut"}
                      </p>
                    </div>

                    <div className="flex h-full min-h-[112px] flex-col justify-between rounded-2xl border border-border bg-surface2/55 p-4">
                      <p className="text-[11px] text-sub font-semibold">Persona Kerjamu</p>
                      <p className="text-[15px] font-extrabold text-ink leading-snug line-clamp-2">
                        {persona.emoji} {persona.title}
                      </p>
                      <p className="text-[11px] text-brand font-semibold truncate tabular-nums">
                        {myAward?.title || "Pilar Tim"}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* ================================================================
                  SLIDE 2 — PERSONA KERJA UNIK & REKOR MOMEN TERBAIK
                 ================================================================ */}
              {slide === 1 && (
                <div className="space-y-4">
                  <RedPatternBanner bannerUrl={activeBannerUrl} className="p-5 sm:p-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-start gap-4 min-w-0">
                        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-black/55 border border-rose-400/45 text-3xl shadow-lg">
                          <span role="img" aria-label={persona.title}>
                            {persona.emoji}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-rose-200">
                            Persona Kerja Unikmu · {qMeta.label}
                          </p>
                          <h2 className="mt-0.5 text-2xl sm:text-3xl font-extrabold tracking-tight text-white leading-tight">
                            {persona.title}
                          </h2>
                          <p className="mt-1.5 text-xs sm:text-sm text-white/85 leading-relaxed">
                            {persona.tagline}
                          </p>
                        </div>
                      </div>
                    </div>

                    {Array.isArray(persona.traits) && persona.traits.length > 0 && (
                      <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {persona.traits.map((trait, idx) => (
                          <div
                            key={trait}
                            className={`wrapped-stagger-${Math.min(3, idx + 1)} flex items-center gap-2 rounded-xl bg-black/55 border border-white/15 px-3.5 py-2.5 text-xs font-semibold text-white/95`}
                          >
                            <Sparkles className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                            <span className="truncate tabular-nums">{trait}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </RedPatternBanner>

                  {/* Rekor Momen Terbaik — 2 Equal Spotlight Cards */}
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-ink">Rekor Momen Terbaikmu di {qMeta.label}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch">
                      <div className="wrapped-card-enter flex h-full min-h-[152px] flex-col justify-between rounded-2xl border border-border bg-surface2/55 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-brand">
                            Tugas Tercepat Tuntas
                          </span>
                          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand/15 text-brand">
                            <Zap className="h-4 w-4" />
                          </div>
                        </div>
                        {bestMoments.fastest_task ? (
                          <>
                            <div className="my-2">
                              <p className="text-2xl font-extrabold text-brand leading-none tabular-nums">
                                {bestMoments.fastest_task.duration_label}
                              </p>
                              <p className="mt-1.5 text-sm font-bold text-ink line-clamp-2">
                                {bestMoments.fastest_task.title}
                              </p>
                            </div>
                            <p className="text-xs text-sub truncate">
                              {bestMoments.fastest_task.board_name}
                            </p>
                          </>
                        ) : (
                          <p className="text-xs text-sub leading-relaxed my-auto">
                            Selesaikan tugas dengan waktu mulai tercatat untuk membuka rekor kecepatanmu di kuartal ini.
                          </p>
                        )}
                      </div>

                      <div
                        className="wrapped-card-enter flex h-full min-h-[152px] flex-col justify-between rounded-2xl border border-border bg-surface2/55 p-4"
                        style={{ animationDelay: "70ms" }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-300">
                            Tugas Paling Ramai Diskusi
                          </span>
                          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-300">
                            <MessageSquare className="h-4 w-4" />
                          </div>
                        </div>
                        {bestMoments.most_discussed_task ? (
                          <>
                            <div className="my-2">
                              <p className="text-2xl font-extrabold text-ink leading-none tabular-nums">
                                {bestMoments.most_discussed_task.comments_count} komentar
                              </p>
                              <p className="mt-1.5 text-sm font-bold text-ink line-clamp-2">
                                {bestMoments.most_discussed_task.title}
                              </p>
                            </div>
                            <p className="text-xs text-sub truncate tabular-nums">
                              {bestMoments.most_discussed_task.participants_count} peserta diskusi ·{" "}
                              {bestMoments.most_discussed_task.board_name}
                            </p>
                          </>
                        ) : (
                          <p className="text-xs text-sub leading-relaxed my-auto">
                            Belum ada diskusi komentar pada tugas yang kamu ikuti di kuartal ini.
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ================================================================
                  SLIDE 3 — TOTAL TUGAS, KETEPATAN WAKTU & FOKUS PEKERJAANMU
                 ================================================================ */}
              {slide === 2 && (
                <div className="space-y-4">
                  <RedPatternBanner bannerUrl={activeBannerUrl} className="p-5 sm:p-6">
                    <p className="text-xs font-semibold text-rose-200">
                      Statistik Tugas Pribadi · {pUser.name} · {qMeta.label}
                    </p>
                    <h2 className="mt-1 text-xl sm:text-2xl font-extrabold tracking-tight text-white [text-wrap:balance]">
                      Seberapa banyak tugas yang kamu selesaikan?
                    </h2>

                    <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3 items-stretch">
                      <div className="wrapped-stagger-1 flex h-full min-h-[132px] flex-col justify-between rounded-2xl bg-black/55 backdrop-blur-sm border border-white/15 p-4">
                        <p className="text-[11px] font-bold text-rose-200 uppercase tracking-wider">
                          Tugas Tuntas
                        </p>
                        <p className="my-1.5 text-3xl sm:text-4xl font-extrabold leading-none tracking-tight text-white">
                          <AnimatedNumber value={pTasks.completed || 0} />
                        </p>
                        <div className="min-w-0">
                          <DeltaReadout
                            delta={pTasks.completed_delta}
                            label={`vs ${qMeta.previous_label}`}
                            dark
                          />
                        </div>
                      </div>

                      <div className="wrapped-stagger-2 flex h-full min-h-[132px] flex-col justify-between rounded-2xl bg-black/55 backdrop-blur-sm border border-white/15 p-4">
                        <p className="text-[11px] font-bold text-rose-200 uppercase tracking-wider">
                          Total Ditangani
                        </p>
                        <p className="my-1.5 text-3xl sm:text-4xl font-extrabold leading-none tracking-tight text-white">
                          <AnimatedNumber value={pTasks.total_touched || 0} />
                        </p>
                        <p className="text-xs text-white/80 tabular-nums truncate">
                          {pTasks.checkpoints_done || 0} checkpoint tuntas
                        </p>
                      </div>

                      <div className="wrapped-stagger-3 flex h-full min-h-[132px] flex-col justify-between rounded-2xl bg-black/55 backdrop-blur-sm border border-white/15 p-4">
                        <p className="text-[11px] font-bold text-rose-200 uppercase tracking-wider">
                          Ketepatan Waktu
                        </p>
                        <p className="my-1.5 text-3xl sm:text-4xl font-extrabold leading-none tracking-tight text-emerald-300">
                          <AnimatedNumber value={pTasks.on_time_rate || 0} suffix="%" />
                        </p>
                        <p className="text-xs text-white/80 tabular-nums truncate">
                          {pTasks.with_deadline_count > 0
                            ? `${pTasks.on_time_count}/${pTasks.with_deadline_count} tepat tenggat`
                            : "Tanpa keterlambatan"}
                        </p>
                      </div>
                    </div>
                  </RedPatternBanner>

                  {/* Dominant Brands & Job Categories — Strictly Equal Height */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch">
                    <div className="flex h-full min-h-[192px] flex-col rounded-2xl border border-border bg-surface2/45 p-4 space-y-3">
                      <p className="text-xs font-bold text-ink">Brand Paling Sering Kamu Pegang</p>
                      {Array.isArray(pTasks.top_brands) && pTasks.top_brands.length > 0 ? (
                        <div className="space-y-2.5 flex-1">
                          {pTasks.top_brands.slice(0, 4).map((b, i) => (
                            <div key={b.name} className="space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold text-ink truncate">{b.name}</span>
                                <span className="text-sub tabular-nums shrink-0 ml-2">
                                  {b.count} tugas · {b.share_pct}%
                                </span>
                              </div>
                              <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
                                <div
                                  className="wrapped-bar-fill h-full w-full rounded-full bg-brand"
                                  style={{
                                    "--wrapped-scale": Math.max(0.08, b.share_pct / 100),
                                    animationDelay: `${i * 75}ms`,
                                  }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="flex flex-1 items-center">
                          <p className="text-xs text-sub">
                            Belum ada label brand tercatat pada tugasmu di kuartal ini.
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="flex h-full min-h-[192px] flex-col rounded-2xl border border-border bg-surface2/45 p-4 space-y-3">
                      <p className="text-xs font-bold text-ink">Kategori Pekerjaan Dominan</p>
                      {Array.isArray(pTasks.top_categories) && pTasks.top_categories.length > 0 ? (
                        <div className="space-y-2.5 flex-1">
                          {pTasks.top_categories.slice(0, 4).map((c, i) => (
                            <div key={c.name} className="space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold text-ink truncate">{c.name}</span>
                                <span className="text-sub tabular-nums shrink-0 ml-2">
                                  {c.count} tugas · {c.share_pct}%
                                </span>
                              </div>
                              <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
                                <div
                                  className="wrapped-bar-fill h-full w-full rounded-full bg-rose-500"
                                  style={{
                                    "--wrapped-scale": Math.max(0.08, c.share_pct / 100),
                                    animationDelay: `${i * 75}ms`,
                                  }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="flex flex-1 items-center">
                          <p className="text-xs text-sub">
                            Belum ada kategori job spesifik pada tugasmu di kuartal ini.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* ================================================================
                  SLIDE 4 — TOP 5 TUGAS PALING MENANTANG MILIKMU
                 ================================================================ */}
              {slide === 3 && (
                <div className="space-y-4">
                  <RedPatternBanner bannerUrl={activeBannerUrl} className="px-5 py-5 sm:px-6">
                    <p className="text-xs font-semibold text-rose-200">
                      Ujian Ketahanan Pribadi · {pUser.name}
                    </p>
                    <h2 className="mt-1 text-xl sm:text-2xl font-extrabold tracking-tight text-white [text-wrap:balance]">
                      Top 5 Tugas Paling Menantang di {qMeta.label}
                    </h2>
                    <p className="mt-1.5 text-xs sm:text-sm text-white/85">
                      Dinilai dari durasi pengerjaan + intensitas diskusi komentar + tahapan checkpoint. Klik tiap kartu untuk melihat rinciannya.
                    </p>
                  </RedPatternBanner>

                  {hardestTasks.length > 0 ? (
                    <div className="space-y-2.5">
                      {hardestTasks.map((task, idx) => {
                        const rowKey = `${task.id}_${idx}`;
                        const isOpen = expandedTaskId === rowKey;
                        const statusText = task.is_completed ? "Tuntas" : "Berjalan";
                        const metaParts = [
                          `Durasi ${task.duration_label}`,
                          `${task.comments_count} komentar`,
                          `${task.checkpoints_count} checkpoint`,
                          statusText,
                        ];
                        return (
                          <SportsStandingRow
                            key={rowKey}
                            rank={task.rank}
                            index={idx}
                            score={Math.round(task.duration_hours)}
                            scoreUnit="JAM"
                            title={task.title}
                            subtitle={[task.board_name, task.brand_name].filter(Boolean).join(" · ")}
                            metaLine={metaParts.join(" · ")}
                            expanded={isOpen}
                            onToggle={() => {
                              playSfx("pop_expand");
                              setExpandedTaskId(isOpen ? null : rowKey);
                            }}
                            breakdown={[
                              {
                                label: "Durasi pengerjaan",
                                value: task.duration_label,
                                points: task.score_parts?.duration_pts || 0,
                              },
                              {
                                label: "Beban diskusi",
                                value: `${task.comments_count} komentar`,
                                points: task.score_parts?.comments_pts || 0,
                              },
                              {
                                label: "Tahapan checkpoint",
                                value: `${task.checkpoints_count} tahap`,
                                points: task.score_parts?.checkpoints_pts || 0,
                              },
                              {
                                label: "Skor kompleksitas",
                                value: `${task.toughness_score} poin`,
                                points: 0,
                              },
                            ]}
                          />
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex min-h-[240px] flex-col items-center justify-center rounded-2xl border border-border bg-surface2/55 p-6 text-center space-y-1.5">
                      <p className="text-sm font-bold text-ink">Belum ada tugas yang tercatat di {qMeta.label}</p>
                      <p className="text-xs text-sub max-w-md">
                        Begitu tugas ditugaskan padamu, daftar Top 5 Tugas Paling Menantang akan tersusun otomatis.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* ================================================================
                  SLIDE 5 — RITME KERJAMU: PRIME TIME & REKOR STREAK
                 ================================================================ */}
              {slide === 4 && (
                <div className="space-y-4">
                  <RedPatternBanner bannerUrl={activeBannerUrl} className="p-5 sm:p-6">
                    <p className="text-xs font-semibold text-rose-200">
                      Ritme & Konsistensi Pribadi · {pUser.name}
                    </p>
                    <h2 className="mt-1 text-xl sm:text-2xl font-extrabold tracking-tight text-white [text-wrap:balance]">
                      Kapan energi kerjamu paling memuncak?
                    </h2>

                    <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3 items-stretch">
                      <div className="wrapped-stagger-1 flex h-full min-h-[124px] flex-col justify-between rounded-2xl bg-black/55 backdrop-blur-sm border border-white/15 p-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-rose-200">
                          Jam Tersibuk (Prime Time)
                        </p>
                        <p className="my-1.5 text-lg sm:text-xl font-extrabold text-white leading-tight tabular-nums">
                          {pRhythm.prime_hour_label || "Belum tercatat"}
                        </p>
                        <p className="text-[11px] text-white/80">Puncak fokus harianmu</p>
                      </div>

                      <div className="wrapped-stagger-2 flex h-full min-h-[124px] flex-col justify-between rounded-2xl bg-black/55 backdrop-blur-sm border border-white/15 p-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-rose-200">
                          Hari Paling Produktif
                        </p>
                        <p className="my-1.5 text-xl sm:text-2xl font-extrabold text-white leading-tight">
                          {pRhythm.peak_weekday_label || "Belum tercatat"}
                        </p>
                        <p className="text-[11px] text-white/80">Aktivitas tertinggi tiap pekan</p>
                      </div>

                      <div className="wrapped-stagger-3 flex h-full min-h-[124px] flex-col justify-between rounded-2xl bg-black/55 backdrop-blur-sm border border-white/15 p-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-rose-200">
                          Rekor Streak Aktif
                        </p>
                        <p className="my-1.5 text-xl sm:text-2xl font-extrabold text-amber-200 leading-tight tabular-nums">
                          <AnimatedNumber value={pRhythm.longest_streak_days || 0} /> hari
                        </p>
                        <p className="text-[11px] text-white/80 truncate">
                          {pRhythm.streak_range_label || "Berturut-turut tanpa jeda"}
                        </p>
                      </div>
                    </div>
                  </RedPatternBanner>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch">
                    {/* 24-Hour Rhythm Sparkbar Chart */}
                    <div className="flex h-full min-h-[188px] flex-col justify-between rounded-2xl border border-border bg-surface2/45 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-ink">Pola Aktivitas 24 Jam (WIB)</p>
                        <span className="text-[11px] text-sub tabular-nums">
                          Puncak {String(pRhythm.prime_hour ?? 10).padStart(2, "0")}:00
                        </span>
                      </div>
                      <div className="flex h-24 items-end gap-[2px] pt-2">
                        {hourlyDist.map((slot) => {
                          const pct = Math.max(8, Math.round((Number(slot.value || 0) / maxHourly) * 100));
                          const isPeak = slot.hour === pRhythm.prime_hour && Number(slot.value || 0) > 0;
                          return (
                            <div
                              key={slot.hour}
                              title={`${slot.label} WIB · ${slot.value} aktivitas`}
                              className="flex-1 flex flex-col items-center justify-end h-full"
                            >
                              <div
                                className={`wrapped-bar-fill-y w-full rounded-t-sm transition-opacity ${
                                  isPeak
                                    ? "bg-brand"
                                    : Number(slot.value || 0) > 0
                                    ? "bg-rose-500/45 dark:bg-rose-400/45"
                                    : "bg-border/70"
                                }`}
                                style={{
                                  height: `${Number(slot.value || 0) > 0 ? pct : 8}%`,
                                  animationDelay: `${slot.hour * 14}ms`,
                                }}
                              />
                            </div>
                          );
                        })}
                      </div>
                      <div className="flex justify-between text-[10px] font-medium text-sub tabular-nums">
                        <span>00:00</span>
                        <span>06:00</span>
                        <span>12:00</span>
                        <span>18:00</span>
                        <span>23:00</span>
                      </div>
                    </div>

                    {/* 7-Day Weekday Productivity Distribution */}
                    <div className="flex h-full min-h-[188px] flex-col justify-between rounded-2xl border border-border bg-surface2/45 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-ink">Distribusi Hari Kerja</p>
                        <span className="text-[11px] text-sub">Senin – Minggu</span>
                      </div>
                      <div className="grid grid-cols-7 gap-2 items-end h-24 pt-2">
                        {weekdayDist.map((d) => {
                          const pct = Math.max(12, Math.round((Number(d.value || 0) / maxWeekday) * 100));
                          const isPeak = d.idx === pRhythm.peak_weekday && Number(d.value || 0) > 0;
                          return (
                            <div key={d.short} className="flex flex-col items-center justify-end h-full gap-1.5">
                              <div className="w-full flex-1 flex items-end">
                                <div
                                  className={`wrapped-bar-fill-y w-full rounded-md ${
                                    isPeak
                                      ? "bg-brand"
                                      : Number(d.value || 0) > 0
                                      ? "bg-rose-500/40 dark:bg-rose-400/40"
                                      : "bg-border/60"
                                  }`}
                                  style={{
                                    height: `${Number(d.value || 0) > 0 ? pct : 12}%`,
                                    animationDelay: `${d.idx * 40}ms`,
                                  }}
                                />
                              </div>
                              <span
                                className={`text-[11px] font-semibold ${isPeak ? "text-brand" : "text-sub"}`}
                              >
                                {d.short}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                      <p className="text-[10px] font-medium text-sub">
                        Paling aktif pada hari {pRhythm.peak_weekday_label || "kerja"}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* ================================================================
                  SLIDE 6 — KOLABORASI, KUDOS & REAKSI TERBANYAK DARI TIM
                 ================================================================ */}
              {slide === 5 && (
                <div className="space-y-4">
                  <RedPatternBanner bannerUrl={activeBannerUrl} className="p-5 sm:p-6">
                    <p className="text-xs font-semibold text-rose-200">
                      Lingkar Kolaborasi & Apresiasi Tim · {pUser.name}
                    </p>
                    <h2 className="mt-1 text-xl sm:text-2xl font-extrabold tracking-tight text-white [text-wrap:balance]">
                      Koneksi terdekat & kudos yang kamu terima
                    </h2>

                    <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch">
                      {/* Top Contact #1 */}
                      <div className="wrapped-stagger-1 flex flex-col justify-between rounded-2xl bg-black/55 backdrop-blur-sm border border-white/15 p-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-rose-200">
                          Kontak #1 Paling Dekat
                        </p>
                        {topContacts[0] ? (
                          <div className="mt-3 flex items-center gap-3 min-w-0">
                            <Avatar
                              user={topContacts[0].user}
                              size={46}
                              showStatus={false}
                              ringDeadline={false}
                              className="ring-2 ring-rose-400 shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-base font-extrabold text-white truncate">
                                {topContacts[0].user?.name}
                              </p>
                              <p className="text-xs text-amber-200 font-semibold tabular-nums mt-0.5">
                                {topContacts[0].dm_messages} DM · {topContacts[0].shared_tasks} tugas bareng
                              </p>
                            </div>
                          </div>
                        ) : (
                          <p className="mt-3 text-xs text-white/80">
                            Belum ada interaksi DM atau kolaborasi langsung yang tercatat di {qMeta.label}.
                          </p>
                        )}
                      </div>

                      {/* Kudos & Reactions Received */}
                      <div className="wrapped-stagger-2 flex flex-col justify-between rounded-2xl bg-black/55 backdrop-blur-sm border border-white/15 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-rose-200">
                            Kudos & Reaksi Diterima
                          </p>
                          <Heart className="h-4 w-4 text-rose-300 shrink-0" />
                        </div>
                        <div className="mt-2 flex items-baseline gap-2">
                          <span className="text-3xl font-extrabold text-white leading-none tabular-nums">
                            <AnimatedNumber value={kudosReceived.total_received || 0} />
                          </span>
                          <span className="text-xs font-semibold text-rose-200">reaksi dari tim</span>
                        </div>
                        {Array.isArray(kudosReceived.top_emojis) && kudosReceived.top_emojis.length > 0 ? (
                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            {kudosReceived.top_emojis.map((item) => (
                              <span
                                key={item.emoji}
                                className="inline-flex items-center gap-1 rounded-lg bg-white/10 border border-white/15 px-2 py-0.5 text-xs font-bold text-white tabular-nums"
                              >
                                <span>{item.emoji}</span>
                                <span>{item.count}</span>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="mt-2 text-xs text-white/80">
                            Terus bagikan progresmu agar makin banyak apresiasi emoji masuk!
                          </p>
                        )}
                      </div>
                    </div>
                  </RedPatternBanner>

                  {/* Top Supporters & Closest Circle */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch">
                    <div className="rounded-2xl border border-border bg-surface2/50 p-4 space-y-2.5">
                      <p className="text-xs font-bold text-ink">Pendukung Terbanyak (Kudos)</p>
                      {Array.isArray(kudosReceived.top_supporters) && kudosReceived.top_supporters.length > 0 ? (
                        <div className="space-y-2">
                          {kudosReceived.top_supporters.map((sup, idx) => (
                            <div key={sup.user.user_id} className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="text-xs font-extrabold text-brand tabular-nums">#{idx + 1}</span>
                                <Avatar user={sup.user} size={28} showStatus={false} ringDeadline={false} />
                                <span className="text-xs font-bold text-ink truncate">{sup.user.name}</span>
                              </div>
                              <span className="text-xs font-bold text-brand tabular-nums shrink-0">
                                {sup.count} reaksi
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-sub">
                          Rekan yang paling sering memberi reaksi pada pesan dan postinganmu akan tampil di sini.
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 items-stretch">
                      <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface2/45 p-3.5">
                        <span className="text-[11px] font-semibold text-sub">Pesan Terkirim</span>
                        <p className="text-2xl font-extrabold text-ink leading-none tabular-nums">
                          <AnimatedNumber value={pComm.messages_sent || 0} />
                        </p>
                      </div>
                      <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface2/45 p-3.5">
                        <span className="text-[11px] font-semibold text-sub">Komentar Tugas</span>
                        <p className="text-2xl font-extrabold text-ink leading-none tabular-nums">
                          <AnimatedNumber value={pComm.comments_written || 0} />
                        </p>
                      </div>
                      <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface2/45 p-3.5">
                        <span className="text-[11px] font-semibold text-sub">Reaksi Diberikan</span>
                        <p className="text-2xl font-extrabold text-ink leading-none tabular-nums">
                          <AnimatedNumber value={pComm.reactions_given || 0} />
                        </p>
                      </div>
                      <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface2/45 p-3.5">
                        <span className="text-[11px] font-semibold text-sub">Rekan Terhubung</span>
                        <p className="text-2xl font-extrabold text-brand leading-none tabular-nums">
                          <AnimatedNumber value={topContacts.length} />
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ================================================================
                  SLIDE 7 — HIGHLIGHT BISNIS (JAM RAPAT & PROGRES SALES/KLIEN) + GELAR TIM
                 ================================================================ */}
              {slide === 6 && (
                <div className="space-y-4">
                  <RedPatternBanner bannerUrl={activeBannerUrl} className="p-5 sm:p-6">
                    <p className="text-xs font-semibold text-rose-200">
                      Highlight Bisnis & Dampak · {qMeta.label}
                    </p>
                    <h2 className="mt-1 text-xl sm:text-2xl font-extrabold tracking-tight text-white [text-wrap:balance]">
                      Total jam rapat & progres klien sepanjang kuartal
                    </h2>

                    <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3 items-stretch">
                      <div className="wrapped-stagger-1 flex h-full min-h-[126px] flex-col justify-between rounded-2xl bg-black/55 backdrop-blur-sm border border-white/15 p-4">
                        <div className="flex items-center justify-between text-rose-200">
                          <span className="text-[11px] font-bold uppercase tracking-wider">Jam Rapat</span>
                          <Video className="h-4 w-4 shrink-0" />
                        </div>
                        <p className="my-1 text-3xl font-extrabold text-white leading-none tabular-nums">
                          <AnimatedNumber value={bizHighlights.meeting_hours || 0} decimals={1} />
                          <span className="ml-1 text-sm font-bold text-rose-200">jam</span>
                        </p>
                        <p className="text-xs text-white/80 tabular-nums truncate">
                          {bizHighlights.meetings_count || 0} sesi rapat
                          {bizHighlights.avg_meeting_minutes > 0
                            ? ` · rata-rata ${bizHighlights.avg_meeting_minutes} mnt`
                            : ""}
                        </p>
                      </div>

                      {bizHighlights.has_sales_deals ? (
                        <>
                          <div className="wrapped-stagger-2 flex h-full min-h-[126px] flex-col justify-between rounded-2xl bg-black/55 backdrop-blur-sm border border-white/15 p-4">
                            <div className="flex items-center justify-between text-rose-200">
                              <span className="text-[11px] font-bold uppercase tracking-wider">Progres Sales</span>
                              <Briefcase className="h-4 w-4 shrink-0" />
                            </div>
                            <p className="my-1 text-3xl font-extrabold text-amber-200 leading-none tabular-nums">
                              <AnimatedNumber value={bizHighlights.deals_touched || 0} />
                              <span className="ml-1 text-sm font-bold text-rose-200">deal</span>
                            </p>
                            <p className="text-xs text-white/80 tabular-nums truncate">
                              {bizHighlights.deals_won || 0} closing won · {formatCompactIdrShort(bizHighlights.pipeline_value)}
                            </p>
                          </div>

                          <div className="wrapped-stagger-3 flex h-full min-h-[126px] flex-col justify-between rounded-2xl bg-black/55 backdrop-blur-sm border border-white/15 p-4">
                            <div className="flex items-center justify-between text-rose-200">
                              <span className="text-[11px] font-bold uppercase tracking-wider">Nilai Closing</span>
                              <TrendingUp className="h-4 w-4 shrink-0" />
                            </div>
                            <p className="my-1 text-2xl sm:text-3xl font-extrabold text-emerald-300 leading-none tabular-nums truncate">
                              {formatCompactIdrShort(bizHighlights.won_value)}
                            </p>
                            <p className="text-xs text-white/80 truncate">
                              Kontribusi langsung pada revenue tim
                            </p>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="wrapped-stagger-2 flex h-full min-h-[126px] flex-col justify-between rounded-2xl bg-black/55 backdrop-blur-sm border border-white/15 p-4">
                            <div className="flex items-center justify-between text-rose-200">
                              <span className="text-[11px] font-bold uppercase tracking-wider">Brand / Klien</span>
                              <Briefcase className="h-4 w-4 shrink-0" />
                            </div>
                            <p className="my-1 text-3xl font-extrabold text-amber-200 leading-none tabular-nums">
                              <AnimatedNumber value={bizHighlights.active_brands_count || 0} />
                              <span className="ml-1 text-sm font-bold text-rose-200">brand</span>
                            </p>
                            <p className="text-xs text-white/80 truncate">
                              {bizHighlights.top_brands_preview?.length
                                ? bizHighlights.top_brands_preview.join(", ")
                                : `Lintas inisiatif ${workspaceName}`}
                            </p>
                          </div>

                          <div className="wrapped-stagger-3 flex h-full min-h-[126px] flex-col justify-between rounded-2xl bg-black/55 backdrop-blur-sm border border-white/15 p-4">
                            <div className="flex items-center justify-between text-rose-200">
                              <span className="text-[11px] font-bold uppercase tracking-wider">Deliverables</span>
                              <CheckCircle2 className="h-4 w-4 shrink-0" />
                            </div>
                            <p className="my-1 text-3xl font-extrabold text-emerald-300 leading-none tabular-nums">
                              <AnimatedNumber value={bizHighlights.deliverables_completed || 0} />
                              <span className="ml-1 text-sm font-bold text-emerald-200">tuntas</span>
                            </p>
                            <p className="text-xs text-white/80 truncate">
                              {pTasks.checkpoints_done || 0} checkpoint diselesaikan
                            </p>
                          </div>
                        </>
                      )}
                    </div>
                  </RedPatternBanner>

                  {/* Division Awards Compact Section */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-ink">
                        Gelar Unik Tim {cleanDept(divSum.division_name) || workspaceName}
                      </p>
                      <p className="text-xs text-sub">
                        Gelarmu: <span className="font-bold text-brand">{myAward?.title || "Pilar Tim"}</span> · Klik kartu anggota untuk rincian.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1 rounded-xl bg-surface2 p-1">
                      {[
                        { key: "all", label: "Semua" },
                        { key: "rhythm", label: "Ritme" },
                        { key: "variety", label: "Variasi" },
                        { key: "speed", label: "Kecepatan" },
                        { key: "pillar", label: "Pilar" },
                      ]
                        .filter((t) => t.key === "all" || awardFilterCounts[t.key] > 0)
                        .map((tab) => (
                          <button
                            key={tab.key}
                            type="button"
                            onClick={() => {
                              playSfx("pop_expand");
                              setAwardFilter(tab.key);
                              setSelectedAwardId(null);
                            }}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                              awardFilter === tab.key
                                ? "bg-surface text-ink shadow-sm"
                                : "text-sub hover:text-ink"
                            }`}
                          >
                            {tab.label} ({awardFilterCounts[tab.key] || 0})
                          </button>
                        ))}
                    </div>
                  </div>

                  {selectedAward && (
                    <div className="wrapped-fade-down rounded-2xl border border-brand/40 bg-brand/5 p-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar user={selectedAward.winner} size={38} showStatus={false} ringDeadline={false} />
                          <div className="min-w-0">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-brand">
                              {selectedAward.title} · {selectedAward.headline_metric}
                            </p>
                            <p className="text-sm font-extrabold text-ink truncate">{selectedAward.winner?.name}</p>
                            <p className="text-xs text-sub">{selectedAward.detail_summary}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedAwardId(null)}
                          aria-label="Tutup rincian gelar"
                          className="text-sub hover:text-ink p-1 cursor-pointer"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-stretch">
                    {filteredAwards.slice(0, 6).map((aw, idx) => {
                      const IconComp = AWARD_ICON_MAP[aw.id] || Award;
                      const accent = AWARD_ACCENT_MAP[aw.category] || AWARD_ACCENT_MAP.pillar;
                      const isSelected = selectedAwardId === aw.id;
                      const isMe = String(aw.winner?.user_id) === String(pUser.user_id);
                      return (
                        <button
                          key={aw.id}
                          type="button"
                          onClick={() => {
                            playSfx("pop_expand");
                            setSelectedAwardId(isSelected ? null : aw.id);
                          }}
                          className={`wrapped-card-enter flex h-full min-h-[86px] items-start gap-3 rounded-2xl border p-3 text-left transition-all duration-150 cursor-pointer ${
                            isSelected
                              ? "border-brand bg-brand/5 shadow-sm"
                              : isMe
                              ? "border-brand/45 bg-surface2/60 hover:border-brand"
                              : "border-border bg-surface2/40 hover:border-brand/35 hover:bg-surface2/75"
                          }`}
                          style={{ animationDelay: `${idx * 24}ms` }}
                        >
                          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${accent.iconBg}`}>
                            <IconComp className="h-4 w-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-ink truncate">
                              {aw.title}
                              {isMe ? <span className="ml-1.5 text-brand">· Kamu</span> : null}
                            </p>
                            <p className="text-xs text-sub truncate mt-0.5">{aw.winner?.name}</p>
                            <p className={`mt-1 text-xs font-bold tabular-nums truncate ${accent.metric}`}>
                              {aw.headline_metric}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ================================================================
                  SLIDE 8 — PERINGKAT INTENSITAS BUKA ASLISPACE KAMU
                 ================================================================ */}
              {slide === 7 && (
                <div className="space-y-4">
                  <RedPatternBanner bannerUrl={activeBannerUrl} className="p-5 sm:p-6">
                    <p className="text-xs font-semibold text-rose-200">
                      Peringkat Intensitas Buka Aslispace · {qMeta.label}
                    </p>
                    <h2 className="mt-1 text-xl sm:text-2xl font-extrabold tracking-tight text-white [text-wrap:balance]">
                      {openRanking.is_top_one
                        ? `Kamu Peringkat #1 paling sering buka aslispace!`
                        : `Kamu di Peringkat #${openRanking.my_rank} dari ${openRanking.total_members} anggota`}
                    </h2>

                    {/* 3 Strictly Equal-Height Intensity KPI Boxes */}
                    <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3 items-stretch">
                      <div className="wrapped-stagger-1 flex h-full min-h-[124px] flex-col justify-between rounded-2xl bg-black/55 backdrop-blur-sm border border-white/15 p-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-rose-200">
                          Peringkatmu
                        </p>
                        <p className="my-1.5 text-3xl sm:text-4xl font-extrabold text-amber-200 leading-none tabular-nums">
                          #<AnimatedNumber value={openRanking.my_rank || 1} />
                        </p>
                        <p className="text-xs text-white/80 truncate">
                          dari {openRanking.total_members || 1} anggota · {openRanking.tier_label}
                        </p>
                      </div>

                      <div className="wrapped-stagger-2 flex h-full min-h-[124px] flex-col justify-between rounded-2xl bg-black/55 backdrop-blur-sm border border-white/15 p-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-rose-200">
                          Total Buka App
                        </p>
                        <p className="my-1.5 text-3xl sm:text-4xl font-extrabold text-white leading-none tabular-nums">
                          <AnimatedNumber value={openRanking.my_opens || 0} />
                          <span className="ml-1 text-base font-bold text-rose-200">kali</span>
                        </p>
                        <p className="text-xs text-white/80 truncate tabular-nums">
                          {openRanking.is_top_one
                            ? "Paling konsisten hadir di aslispace"
                            : openRanking.gap_to_first_opens > 0
                            ? `Selisih ${openRanking.gap_to_first_opens}× buka dari #1`
                            : "Sejajar dengan peringkat #1"}
                        </p>
                      </div>

                      <div className="wrapped-stagger-3 flex h-full min-h-[124px] flex-col justify-between rounded-2xl bg-black/55 backdrop-blur-sm border border-white/15 p-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-rose-200">
                          Durasi Aktifmu
                        </p>
                        <p className="my-1.5 text-3xl sm:text-4xl font-extrabold text-emerald-300 leading-none tabular-nums">
                          <AnimatedNumber value={openRanking.my_hours || 0} decimals={1} />
                          <span className="ml-1 text-base font-bold text-emerald-200">jam</span>
                        </p>
                        <p className="text-xs text-white/80 truncate tabular-nums">
                          {openRanking.my_active_days || 0} hari aktif di {qMeta.label}
                        </p>
                      </div>
                    </div>
                  </RedPatternBanner>

                  {/* Top 5 Aslispace-Open Intensity Leaderboard */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold text-ink">
                        Top 5 Intensitas Buka Aslispace ({qMeta.label})
                      </p>
                      <span className="text-[11px] text-sub">Klik baris untuk detail sesi</span>
                    </div>
                    {topOpeners.length > 0 ? (
                      <div className="space-y-2">
                        {topOpeners.map((row, idx) => (
                          <SportsStandingRow
                            key={row.user?.user_id || idx}
                            rank={row.rank}
                            index={idx}
                            score={row.opens_count}
                            scoreUnit="BUKA"
                            title={row.user?.name || "Anggota"}
                            subtitle={`${row.total_hours_label} jam aktif · ${row.active_days_count} hari hadir · ${
                              cleanDept(row.user?.department) ? `Divisi ${cleanDept(row.user?.department)}` : workspaceName
                            }`}
                            avatarUser={row.user}
                            isHighlighted={Boolean(row.is_me)}
                            highlightLabel="Kamu"
                            expanded={expandedOpenerId === row.user?.user_id}
                            onToggle={() => {
                              playSfx("pop_expand");
                              setExpandedOpenerId((cur) =>
                                cur === row.user?.user_id ? null : row.user?.user_id
                              );
                            }}
                            breakdown={row.breakdown}
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-border bg-surface2/55 p-5 text-center text-xs text-sub">
                        Peringkat intensitas buka aslispace mulai terhitung otomatis saat anggota aktif.
                      </div>
                    )}
                  </div>

                  {/* Top Duo Kompak Compact Highlight */}
                  {topDuo && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface2/55 px-4 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex -space-x-2.5 shrink-0">
                          <Avatar
                            user={topDuo.members?.[0]}
                            size={34}
                            showStatus={false}
                            ringDeadline={false}
                            className="ring-2 ring-surface"
                          />
                          <Avatar
                            user={topDuo.members?.[1]}
                            size={34}
                            showStatus={false}
                            ringDeadline={false}
                            className="ring-2 ring-surface"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-brand">
                            Duo Paling Kompak · {cleanDept(divSum.division_name) || workspaceName}
                          </p>
                          <p className="text-sm font-extrabold text-ink truncate">
                            {topDuo.members?.[0]?.name} & {topDuo.members?.[1]?.name}
                          </p>
                        </div>
                      </div>
                      <p className="text-xs font-semibold text-sub tabular-nums">
                        {topDuo.shared_tasks} tugas bersama · {topDuo.chat_exchanges} pesan DM
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* ================================================================
                  SLIDE 9 — KARTU TARGET & RESOLUSI PRIBADI KUARTAL BERIKUTNYA
                 ================================================================ */}
              {slide === 8 && (
                <div className="space-y-4">
                  <RedPatternBanner bannerUrl={activeBannerUrl} className="p-5 sm:p-6">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand/25 border border-rose-400/45 text-rose-200">
                        <Target className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-rose-200">
                          Langkah Berikutnya · Menuju {qMeta.next_quarter_label || "Kuartal Berikutnya"}
                        </p>
                        <h2 className="mt-0.5 text-xl sm:text-2xl font-extrabold tracking-tight text-white [text-wrap:balance]">
                          Apa target & resolusimu di {qMeta.next_quarter_label || "kuartal depan"}?
                        </h2>
                      </div>
                    </div>
                    <p className="mt-2.5 text-xs sm:text-sm text-white/85">
                      Pilih hingga 3 fokus utama dan tulis satu komitmen singkat. Resolusimu akan tersimpan otomatis dan ikut tampil di Kartu Ringkasan 16:9!
                    </p>
                  </RedPatternBanner>

                  <div className="rounded-2xl border border-border bg-surface2/50 p-4 sm:p-5 space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold text-ink">Pilih Fokus Prioritas (maks. 3)</p>
                        <span className="text-[11px] text-sub tabular-nums">{resTags.length}/3 dipilih</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {RESOLUTION_PRESETS.map((tag) => {
                          const active = resTags.includes(tag);
                          return (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => handleToggleResTag(tag)}
                              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all duration-150 active:scale-[0.98] cursor-pointer ${
                                active
                                  ? "border-brand bg-brand text-white shadow-sm"
                                  : "border-border bg-surface text-ink hover:border-brand/45 hover:bg-surface2"
                              }`}
                            >
                              {active && <Check className="h-3.5 w-3.5" />}
                              <span>{tag}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="qrecap-resolution-note" className="block text-xs font-bold text-ink">
                        Catatan Resolusi Pribadi untuk {qMeta.next_quarter_label || "Kuartal Depan"}
                      </label>
                      <textarea
                        id="qrecap-resolution-note"
                        rows={3}
                        maxLength={240}
                        value={resNote}
                        onChange={(e) => {
                          setResNote(e.target.value);
                          setResolutionSaved(false);
                        }}
                        placeholder="Contoh: Ingin lebih rapi membagi jadwal fokus pagi, jaga on-time di atas 95%, dan bantu tim closing lebih cepat."
                        className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs sm:text-sm text-ink placeholder:text-sub/70 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 resize-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <p className="text-[11px] text-sub">
                        {resolutionSaved ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Resolusi tersimpan untuk {qMeta.next_quarter_label || "kuartal depan"}
                          </span>
                        ) : (
                          "Simpan agar tampil di Kartu Ringkasan Personal 16:9."
                        )}
                      </p>
                      <button
                        type="button"
                        onClick={handleSaveResolution}
                        disabled={savingResolution || (resTags.length === 0 && !resNote.trim())}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed transition-all active:scale-[0.98] cursor-pointer"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {savingResolution ? "Menyimpan..." : resolutionSaved ? "Perbarui Resolusi" : "Simpan Resolusi"}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ================================================================
                  SLIDE 10 (FINAL) — KARTU RINGKASAN PERSONAL 16:9
                 ================================================================ */}
              {slide === 9 && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-ink">
                        Kartu Ringkasan Personal · {qMeta.label}
                      </p>
                      <p className="text-xs text-sub">
                        Merangkum seluruh perjalanan kerjamu bersama {workspaceName} dalam satu kartu 16:9.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleDownloadPng}
                      disabled={downloadingPng}
                      className="inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-xl bg-brand px-4 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer whitespace-nowrap"
                    >
                      <Download className="h-4 w-4" />
                      {downloadingPng ? "Menyiapkan PNG..." : "Download PNG 16:9"}
                    </button>
                  </div>

                  <WrappedSummaryCard16x9 data={data} onJumpSlide={goToSlide} sfxMuted={sfxMuted} />
                </div>
              )}
            </div>
          ) : null}
        </div>

        {/* Sticky Wizard Navigation Footer */}
        <div className="shrink-0 flex items-center justify-between gap-3 border-t border-border bg-surface px-4 sm:px-6 py-3.5">
          <button
            type="button"
            onClick={() => goToSlide(slide - 1)}
            disabled={slide === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface2 px-3.5 text-xs font-semibold text-ink hover:bg-surface2/80 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
          >
            <ChevronLeft className="h-4 w-4" />
            Sebelumnya
          </button>

          <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-sub">
            <Sparkles className="h-3.5 w-3.5 text-brand" />
            <span>
              {slide === TOTAL_SLIDES - 1
                ? `Teruslah melaju bersama ${workspaceName}!`
                : `Berikutnya: ${SLIDE_LABELS[slide + 1]}`}
            </span>
          </div>

          {slide < TOTAL_SLIDES - 1 ? (
            <button
              type="button"
              onClick={() => goToSlide(slide + 1)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white shadow-sm hover:opacity-95 transition-opacity cursor-pointer whitespace-nowrap"
            >
              Lanjut
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleClose}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white shadow-sm hover:opacity-95 transition-opacity cursor-pointer whitespace-nowrap"
            >
              Selesai
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modalNode, document.body);
}
