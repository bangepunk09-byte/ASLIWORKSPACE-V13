import { Suspense, lazy, useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  LogOut,
  Mail,
  MessageCircle,
  CheckSquare,
  Users,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Ticket,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../context/AppContext";
import { api, errMsg, fileUrl, setAuthToken, setAuthUserId } from "../lib/api";
import { getActiveRoomSlug, isValidRoomSlug, roomStorageKey, getRecentGoogleAccounts, recordRecentGoogleAccount } from "../lib/roomContext";
import { Avatar } from "../components/common";
import { getTranslation } from "../lib/i18nCore";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../components/ui/dialog";
import { AppSelect } from "../components/ui/select";
import { preloadRoute, preloadWorkspaceEntryRoutes } from "../lib/routePreload";
import { lazyWithRetry } from "../lib/lazyWithRetry";

const loadCreateRoomModal = () => import("../components/CreateRoomModal");
const CreateRoomModal = lazyWithRetry(loadCreateRoomModal, "create_room");
const loadAuthModule = () => import("../lib/auth");
const loadPersistentMirror = () => import("../lib/persistentMirror");

const DEFAULT_LOGO = "/assets/aistudio/657343220_18309991366279811_6828424809008890253_n_c00cf220.png";
const DEFAULT_PLATFORM_LOGIN_LOGO = "/assets/aistudio/Asset_1_2x_7df3eec2.png";
const DEFAULT_LOGIN_IMG = "/assets/aistudio/SIGN_DEPAN_2_86dd649d.jpg";
const PUBLIC_BRANDING_CACHE_KEY = "asli_public_branding_cache_v1";

function readCachedPublicBranding(roomSlug) {
  if (typeof window === "undefined") return {};
  try {
    const key = roomSlug ? `${PUBLIC_BRANDING_CACHE_KEY}__${roomSlug}` : PUBLIC_BRANDING_CACHE_KEY;
    const raw = localStorage.getItem(key) || localStorage.getItem(PUBLIC_BRANDING_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") return parsed;
    }
  } catch {}
  return {};
}

function writeCachedPublicBranding(roomSlug, data) {
  if (typeof window === "undefined" || !data || typeof data !== "object") return;
  try {
    const serialized = JSON.stringify(data);
    localStorage.setItem(PUBLIC_BRANDING_CACHE_KEY, serialized);
    if (roomSlug) {
      localStorage.setItem(`${PUBLIC_BRANDING_CACHE_KEY}__${roomSlug}`, serialized);
    }
  } catch {}
}

function formatRelativeIndo(isoStr, t) {
  const tr = t || ((_k, fb) => fb);
  if (!isoStr) return tr("auth_rel_just_now", "baru saja");
  const ts = new Date(isoStr).getTime();
  if (!Number.isFinite(ts)) return tr("auth_rel_just_now", "baru saja");
  const diffSec = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return tr("auth_rel_just_now", "baru saja");
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} ${tr("auth_rel_minutes_ago", "menit lalu")}`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} ${tr("auth_rel_hours_ago", "jam lalu")}`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} ${tr("auth_rel_days_ago", "hari lalu")}`;
}

function resolveRoomLogo(logoId) {
  if (!logoId || logoId === "default_workspace_logo") return DEFAULT_LOGO;
  return fileUrl(logoId);
}

function GoogleLogoIcon({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.3 0 6.08-1.09 8.105-2.96l-3.88-3.05c-1.09.73-2.49 1.16-4.225 1.16-3.25 0-6.005-2.19-6.985-5.14H1.01v3.14C3.035 21.17 7.19 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.015 14.01a7.17 7.17 0 0 1 0-4.02V6.85H1.01a11.99 11.99 0 0 0 0 10.3l4.005-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.85c1.8 0 3.415.62 4.685 1.835l3.515-3.515C18.075 1.19 15.295 0 12 0 7.19 0 3.035 2.83 1.01 6.85l4.005 3.14C5.995 7.04 8.75 4.85 12 4.85Z"
      />
    </svg>
  );
}

function Floating({ image, globalImageUrl, isRoomScoped, t }) {
  const roomCustomSrc =
    image && image !== "default_login_bg" ? `/api/public/login-image/${image}` : "";
  const globalSrc = typeof globalImageUrl === "string" ? globalImageUrl.trim() : "";
  const src = isRoomScoped
    ? roomCustomSrc || globalSrc || DEFAULT_LOGIN_IMG
    : globalSrc || roomCustomSrc || DEFAULT_LOGIN_IMG;
  const heroCards = [
    [MessageCircle, t("auth_hero_card_1", "Pesan & Panggilan")],
    [CheckSquare, t("auth_hero_card_2", "Tugas & Proyek")],
    [Users, t("auth_hero_card_3", "Tim & Organisasi")],
  ];
  return (
    <div
      className="relative hidden lg:flex lg:h-full flex-1 overflow-hidden rounded-[32px] bg-[#20283B] p-10 text-white shrink-0"
      data-testid="login-hero"
    >
      <img
        src={src}
        alt="aslispace Showcase"
        decoding="async"
        fetchPriority="high"
        onError={(e) => {
          e.currentTarget.src = DEFAULT_LOGIN_IMG;
        }}
        className="absolute inset-0 h-full w-full object-cover object-center"
        data-testid="login-hero-image"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-[#20283B]/90 via-[#20283B]/35 to-transparent" />
      <div className="relative z-10 flex w-full flex-col justify-between">
        <span
          className="inline-flex w-fit items-center gap-2 rounded-full bg-white/20 px-4 py-1.5 text-sm font-medium backdrop-blur"
          data-testid="login-hero-badge"
        >
          <Sparkles size={14} />
          {t("auth_hero_badge", "Satu Workspace. Satu Lingkaran Kolaborasi.")}
        </span>
        <div>
          <h2 className="max-w-md text-5xl font-extrabold leading-[1.05] tracking-tight" data-testid="login-hero-title">
            {t("auth_hero_title", "Satukan Tim, Percepat Eksekusi.")}
          </h2>
          <p className="mt-4 max-w-md text-white/85" data-testid="login-hero-subtitle">
            {t(
              "auth_hero_subtitle",
              "Satu ruang kerja terpadu untuk komunikasi tim, manajemen tugas, dan kontrol operasional perusahaan."
            )}
          </p>
          <div className="mt-10 grid max-w-lg grid-cols-3 gap-3">
            {heroCards.map(([I, label], i) => (
              <div
                key={i}
                className="animate-float rounded-3xl bg-white/95 p-4 text-[#20283B] shadow-xl"
                style={{ animationDelay: `${i * 0.8}s` }}
              >
                <I size={20} className="text-[#FF5364]" />
                <p className="mt-6 text-sm font-semibold">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Login({ roomSlugOverride = null }) {
  const { session, ws, platformNotices, enterRoomSession, currentRoomSlug } = useApp();
  const { slug: paramSlug } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const targetRoomSlug = isValidRoomSlug(roomSlugOverride || paramSlug)
    ? roomSlugOverride || paramSlug
    : null;
  const switchMode = searchParams.get("switch") === "1";

  const [brand, setBrand] = useState(() => readCachedPublicBranding(targetRoomSlug));
  const targetLogoUrl =
    brand?.login_branding?.logo_url ||
    platformNotices?.login_branding?.logo_url ||
    DEFAULT_PLATFORM_LOGIN_LOGO;
  const [stableLogoSrc, setStableLogoSrc] = useState(() => targetLogoUrl || DEFAULT_PLATFORM_LOGIN_LOGO);

  useEffect(() => {
    const nextLogo = targetLogoUrl || DEFAULT_PLATFORM_LOGIN_LOGO;
    if (nextLogo === stableLogoSrc) return undefined;
    if (nextLogo === DEFAULT_PLATFORM_LOGIN_LOGO) {
      setStableLogoSrc(DEFAULT_PLATFORM_LOGIN_LOGO);
      return undefined;
    }
    let cancelled = false;
    const probe = new Image();
    probe.decoding = "async";
    probe.onload = () => {
      if (!cancelled) setStableLogoSrc(nextLogo);
    };
    probe.onerror = () => {
      if (!cancelled) setStableLogoSrc(DEFAULT_PLATFORM_LOGIN_LOGO);
    };
    probe.src = nextLogo;
    return () => {
      cancelled = true;
    };
  }, [targetLogoUrl, stableLogoSrc]);

  const effectiveCopy = {
    ...(ws?.custom_copywriting || {}),
    ...(brand?.custom_copywriting || {}),
  };
  const t = (key, fallback) => getTranslation(key, effectiveCopy, fallback);

  // 'signin' | 'rooms' | 'onboarding'
  const [step, setStep] = useState("signin");
  const [googleAccount, setGoogleAccount] = useState(null); // { email, name, picture, idToken, rooms, is_platform_owner }
  const [recentGoogleAccounts, setRecentGoogleAccounts] = useState(() => getRecentGoogleAccounts());
  const [busyGoogle, setBusyGoogle] = useState(false);
  const [busyRecentEmail, setBusyRecentEmail] = useState("");
  const [enteringSlug, setEnteringSlug] = useState("");
  const [loginAlert, setLoginAlert] = useState(null);

  // Onboarding Profile State (mandatory for first-time room entry / join-by-code)
  const [onboardingCtx, setOnboardingCtx] = useState(null); // { flow, slug, roomName, inviteCode, divisions, autoApproveEligible }
  const [obName, setObName] = useState("");
  const [obDept, setObDept] = useState("");
  const [obTitle, setObTitle] = useState("");
  const [obPhone, setObPhone] = useState("");
  const [obWorkMode, setObWorkMode] = useState("On-site");
  const [obNote, setObNote] = useState("");
  const [busyOnboarding, setBusyOnboarding] = useState(false);

  // Modals
  const [createRoomOpen, setCreateRoomOpen] = useState(false);
  const [fallbackEmailModalOpen, setFallbackEmailModalOpen] = useState(false);
  const [fallbackEmail, setFallbackEmail] = useState("");
  const [fallbackPassword, setFallbackPassword] = useState("");
  const [fallbackError, setFallbackError] = useState("");
  const [busyFallback, setBusyFallback] = useState(false);

  const initialInviteCode = String(searchParams.get("invite") || "").trim().toUpperCase();
  const [inviteCode, setInviteCode] = useState(initialInviteCode);
  const [busyJoinCode, setBusyJoinCode] = useState(false);

  // Detect any active Firebase Google user lazily after paint (auth-only, zero Firestore SDK)
  useEffect(() => {
    let cancelled = false;
    let unsub = null;
    const syncFirebaseUser = (fbUser) => {
      if (fbUser?.email) {
        recordRecentGoogleAccount({
          email: fbUser.email,
          name: fbUser.displayName || fbUser.email.split("@")[0],
          picture: fbUser.photoURL || "",
          last_room_slug: targetRoomSlug || getActiveRoomSlug(),
        });
      }
      const nextList = getRecentGoogleAccounts();
      setRecentGoogleAccounts((prev) => {
        const prevSig = Array.isArray(prev)
          ? prev.map((x) => `${x.email}|${x.name}|${x.picture}`).join(";;")
          : "";
        const nextSig = nextList.map((x) => `${x.email}|${x.name}|${x.picture}`).join(";;");
        return prevSig === nextSig ? prev : nextList;
      });
    };
    const attach = () => {
      if (cancelled) return;
      loadAuthModule()
        .then((authMod) => {
          if (cancelled) return;
          const cur = authMod.getCurrentFirebaseUser?.();
          if (cur) syncFirebaseUser(cur);
          unsub = authMod.subscribeFirebaseAuthLight?.((fbUser) => {
            if (!cancelled) syncFirebaseUser(fbUser);
          });
        })
        .catch(() => {});
    };
    const timer = setTimeout(attach, 40);
    const warmTimer = setTimeout(() => {
      if (cancelled) return;
      const runWarm = () => {
        if (cancelled) return;
        preloadWorkspaceEntryRoutes();
        loadCreateRoomModal().catch(() => {});
      };
      if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(runWarm, { timeout: 500 });
      } else {
        runWarm();
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearTimeout(warmTimer);
      unsub?.();
    };
  }, [targetRoomSlug]);

  // Fetch target room public branding (or default room branding)
  useEffect(() => {
    let active = true;
    const url = targetRoomSlug
      ? `/saas/rooms/${encodeURIComponent(targetRoomSlug)}/public-branding`
      : "/public/branding";
    const applyBrandData = (incoming) => {
      if (!active || !incoming || typeof incoming !== "object") return;
      writeCachedPublicBranding(targetRoomSlug, incoming);
      setBrand((prev) => {
        try {
          if (JSON.stringify(prev) === JSON.stringify(incoming)) return prev;
        } catch {}
        return incoming;
      });
    };
    api
      .get(url)
      .then((r) => applyBrandData(r?.data))
      .catch(() => {
        if (targetRoomSlug && active) {
          api.get("/public/branding").then((r) => applyBrandData(r?.data)).catch(() => {});
        }
      });

    return () => {
      active = false;
    };
  }, [targetRoomSlug]);

  useEffect(() => {
    const faviconHref =
      brand?.login_branding?.favicon_url ||
      brand?.platform_favicon_url ||
      platformNotices?.login_branding?.favicon_url ||
      DEFAULT_LOGO;
    if (typeof document === "undefined") return;
    const iconLinks = document.querySelectorAll("link[rel='icon'], link[rel='shortcut icon']");
    if (iconLinks.length > 0) {
      iconLinks.forEach((lnk) => {
        if (lnk.getAttribute("href") !== faviconHref) {
          lnk.setAttribute("href", faviconHref);
        }
      });
    } else {
      const iconLink = document.createElement("link");
      iconLink.rel = "icon";
      iconLink.href = faviconHref;
      document.head.appendChild(iconLink);
    }
    let appleTouchLink = document.querySelector("link[rel='apple-touch-icon']");
    if (!appleTouchLink) {
      appleTouchLink = document.createElement("link");
      appleTouchLink.rel = "apple-touch-icon";
      document.head.appendChild(appleTouchLink);
    }
    if (appleTouchLink.getAttribute("href") !== faviconHref) {
      appleTouchLink.setAttribute("href", faviconHref);
    }
  }, [brand?.login_branding?.favicon_url, brand?.platform_favicon_url, platformNotices?.login_branding?.favicon_url]);

  // Clear orphaned credentials when logged out cleanly
  useEffect(() => {
    if (!session?.user?.user_id && !switchMode) {
      try {
        const rid = targetRoomSlug || getActiveRoomSlug();
        const hasStoredSession = Boolean(
          sessionStorage.getItem(roomStorageKey("circle_tab_session_cache", rid)) ||
            localStorage.getItem(roomStorageKey("circle_session_cache", rid))
        );
        if (!hasStoredSession) {
          setAuthToken(null, rid);
          setAuthUserId(null, rid);
        }
      } catch {
        setAuthToken(null);
        setAuthUserId(null);
      }
    }
  }, [session?.user?.user_id, targetRoomSlug, switchMode]);

  // Redirect if already authenticated and NOT switching rooms
  if (session?.user?.user_id && !switchMode) {
    if (!targetRoomSlug || targetRoomSlug === currentRoomSlug) {
      return <Navigate to={`/w/${currentRoomSlug}`} replace />;
    }
  }

  const runGoogleLookup = async ({ email, name, picture, idToken = "" }) => {
    const cleanEmail = String(email || "").toLowerCase().trim();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      toast.error(t("auth_err_invalid_google_email", "Masukkan alamat Email Google yang valid."));
      return;
    }
    setLoginAlert(null);
    const lookupPayload = {
      email: cleanEmail,
      name: String(name || "").trim(),
      picture: String(picture || "").trim(),
      idToken,
      auto_enter: true,
      target_room_slug: targetRoomSlug || "",
    };
    let { data } = await api.post("/saas/auth/google-lookup", lookupPayload);

    // Cold-start fallback: only run mirror hydration if server explicitly booted in an empty fresh-seed state
    if ((!Array.isArray(data?.rooms) || data.rooms.length === 0) && data?.cold_start_empty === true) {
      const restored = await Promise.race([
        loadPersistentMirror()
          .then((m) => m.attemptAutoHydrateServer(api))
          .catch(() => false),
        new Promise((resolve) => setTimeout(() => resolve(false), 1800)),
      ]);
      if (restored) {
        const retry = await api.post("/saas/auth/google-lookup", lookupPayload);
        data = retry.data;
      }
    }

    const resolvedAcc = {
      email: data.email || cleanEmail,
      name: data.name || name || cleanEmail.split("@")[0],
      picture: data.picture || picture || "",
      idToken: idToken || "",
      verified_oauth: Boolean(data.verified_oauth),
      rooms: Array.isArray(data.rooms) ? data.rooms : [],
      is_platform_owner: Boolean(data.is_platform_owner),
    };

    recordRecentGoogleAccount({
      email: resolvedAcc.email,
      name: resolvedAcc.name,
      picture: resolvedAcc.picture,
      last_room_slug: resolvedAcc.rooms?.[0]?.slug || targetRoomSlug || getActiveRoomSlug(),
    });
    setRecentGoogleAccounts(getRecentGoogleAccounts());

    // Fast path: server already verified & issued the room session in 1 single request
    if (data?.entered_session?.token && data?.entered_session?.slug) {
      const entered = data.entered_session;
      enterRoomSession(entered.slug, entered);
      toast.success(`${t("auth_welcome_to_prefix", "Selamat datang di")} ${entered.workspace?.name || entered.slug}!`);
      const needsSetup =
        (entered?.user?.role === "super_admin" && entered?.workspace?.onboarding_setup_completed === false) ||
        (entered?.user?.personal_setup_pending === true && entered?.prefs?.personal_setup_completed !== true);
      navigate(needsSetup ? `/w/${entered.slug}/setup` : `/w/${entered.slug}`, { replace: true });
      return;
    }

    if (data?.entry_blocked?.detail) {
      setLoginAlert({
        type: data.entry_blocked.status === "pending" ? "quota" : "error",
        message: data.entry_blocked.detail,
      });
      toast.error(data.entry_blocked.detail);
      setGoogleAccount(resolvedAcc);
      setStep("rooms");
      return;
    }

    if (data?.onboarding_payload?.status === "needs_onboarding") {
      beginRoomOnboarding(data.onboarding_payload, resolvedAcc, "enter");
      return;
    }

    // Enforce 1 akun Google = 1 workspace:
    // Kalo akun Google sudah punya room -> langsung masuk ke room tersebut.
    if (resolvedAcc.rooms.length > 0) {
      const boundRoom = resolvedAcc.rooms[0];
      if (targetRoomSlug && targetRoomSlug !== boundRoom.slug) {
        setLoginAlert({
          type: "error",
          message: `${t("auth_err_account_bound_prefix", "Akun")} ${resolvedAcc.email} ${t("auth_err_account_bound_mid", "sudah terdaftar di workspace")} "${boundRoom.name}". ${t("auth_err_account_bound_suffix", "1 akun Google hanya dapat masuk ke 1 workspace.")}`,
        });
        setGoogleAccount(resolvedAcc);
        setStep("rooms");
        return;
      }
      await handleEnterRoom(boundRoom.slug, resolvedAcc);
      return;
    }

    // Jika belum punya room sama sekali -> tampilkan opsi Masukan Undangan atau Buat Room Baru
    setGoogleAccount(resolvedAcc);
    setStep("rooms");
  };

  const handleRecentAccountClick = async (acc) => {
    if (!acc?.email) return;
    setBusyRecentEmail(acc.email);
    setLoginAlert(null);
    try {
      let liveToken = "";
      const authMod = await loadAuthModule().catch(() => null);
      const fbCurrentUser = authMod?.getCurrentFirebaseUser?.();
      if (
        fbCurrentUser?.email &&
        fbCurrentUser.email.toLowerCase().trim() === acc.email.toLowerCase().trim()
      ) {
        liveToken =
          (await Promise.race([
            fbCurrentUser.getIdToken(false).catch(() => ""),
            new Promise((resolve) => setTimeout(() => resolve(""), 3500)),
          ])) || "";
      }
      if (!liveToken) {
        const { googleBasicSignIn } = await loadAuthModule();
        const authRes = await googleBasicSignIn();
        const fbUser = authRes?.user || authRes;
        const email = String(authRes?.email || fbUser?.email || "").trim().toLowerCase();
        const name = String(authRes?.name || fbUser?.displayName || (email ? email.split("@")[0] : "")).trim();
        const picture = String(authRes?.picture || fbUser?.photoURL || "").trim();
        liveToken = authRes?.idToken || (await fbUser?.getIdToken?.().catch(() => "")) || "";
        if (!liveToken || !email) {
          throw new Error(t("auth_err_google_failed", "Verifikasi Google diperlukan. Silakan masuk dengan Google atau Email & Password."));
        }
        await runGoogleLookup({ email, name, picture, idToken: liveToken });
        return;
      }
      await runGoogleLookup({
        email: acc.email,
        name: acc.name,
        picture: acc.picture,
        idToken: liveToken,
      });
    } catch (err) {
      const hasHttpResponse = Boolean(err?.response);
      const code = String(err?.code || "");
      const rawMsg = String(err?.message || "").toLowerCase();
      const isPopupBlocked =
        !hasHttpResponse &&
        (code === "auth/popup-blocked" ||
          code === "auth/unauthorized-domain" ||
          code === "auth/operation-not-supported-in-this-environment");
      const isPopupCancelled =
        !hasHttpResponse &&
        (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request");

      if (isPopupBlocked) {
        setFallbackEmail(acc.email);
        setFallbackPassword("");
        setFallbackError("");
        setFallbackEmailModalOpen(true);
        toast.info(t("auth_info_popup_blocked_pw", "Popup Google dibatasi browser. Silakan masuk menggunakan Email & Password Anda."));
      } else if (isPopupCancelled) {
        const cancelMsg = t("auth_info_popup_closed", "Jendela login Google ditutup sebelum selesai. Klik lagi untuk mencoba masuk.");
        setLoginAlert({ type: "error", message: cancelMsg });
        toast.info(cancelMsg);
      } else {
        const message = errMsg(
          err,
          rawMsg.includes("network")
            ? t("auth_err_network", "Koneksi ke server bermasalah. Periksa jaringan Anda lalu coba lagi.")
            : t("auth_err_check_rooms", "Gagal memverifikasi akun Google. Silakan coba lagi atau gunakan Email & Password.")
        );
        setLoginAlert({ type: "error", message });
        toast.error(message);
      }
    } finally {
      setBusyRecentEmail("");
    }
  };

  const handleGooglePopupSignIn = async () => {
    setBusyGoogle(true);
    setLoginAlert(null);
    try {
      const { googleBasicSignIn } = await loadAuthModule();
      const authRes = await googleBasicSignIn();
      const fbUser = authRes?.user || authRes;
      const email = String(authRes?.email || fbUser?.email || "").trim().toLowerCase();
      const name = String(authRes?.name || fbUser?.displayName || (email ? email.split("@")[0] : "")).trim();
      const picture = String(authRes?.picture || fbUser?.photoURL || "").trim();
      const idToken = authRes?.idToken || (await fbUser?.getIdToken?.().catch(() => "")) || "";
      if (!email || !idToken) {
        throw new Error(t("auth_err_no_email_returned", "Akun Google tidak mengembalikan token verifikasi yang valid."));
      }
      await runGoogleLookup({
        email,
        name,
        picture,
        idToken,
      });
    } catch (err) {
      const hasHttpResponse = Boolean(err?.response);
      const code = String(err?.code || "");
      const isPopupBlocked =
        !hasHttpResponse &&
        (code === "auth/popup-blocked" ||
          code === "auth/unauthorized-domain" ||
          code === "auth/operation-not-supported-in-this-environment");
      const isPopupCancelled =
        !hasHttpResponse &&
        (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request");

      if (isPopupBlocked) {
        toast.info(t("auth_info_popup_blocked_pw", "Popup Google dibatasi browser. Silakan masuk menggunakan Email & Password Anda."));
        setFallbackPassword("");
        setFallbackError("");
        setFallbackEmailModalOpen(true);
      } else if (isPopupCancelled) {
        const cancelMsg = t("auth_info_popup_closed", "Jendela login Google ditutup sebelum selesai. Klik tombol Login Google untuk mencoba lagi.");
        setLoginAlert({ type: "error", message: cancelMsg });
        toast.info(cancelMsg);
      } else {
        const message = errMsg(err, t("auth_err_google_failed", "Autentikasi Google gagal. Silakan coba lagi atau masuk dengan Email & Password."));
        setLoginAlert({ type: "error", message });
        toast.error(message);
      }
    } finally {
      setBusyGoogle(false);
    }
  };

  const handleFallbackEmailSubmit = async (e) => {
    e.preventDefault();
    const clean = fallbackEmail.trim().toLowerCase();
    if (!clean || !clean.includes("@")) {
      const errTxt = t("auth_err_invalid_google_email", "Masukkan alamat Email yang valid.");
      setFallbackError(errTxt);
      toast.error(errTxt);
      return;
    }
    if (!fallbackPassword) {
      const errTxt = t("auth_err_password_required", "Masukkan password akun Anda untuk verifikasi keamanan.");
      setFallbackError(errTxt);
      toast.error(errTxt);
      return;
    }
    setBusyFallback(true);
    setFallbackError("");
    try {
      const slug = targetRoomSlug || getActiveRoomSlug();
      const { data } = await api.post(
        "/auth/login",
        { email: clean, password: fallbackPassword },
        { headers: { "X-Room-Slug": slug } }
      );
      if (data?.token) {
        enterRoomSession(slug, data);
        setFallbackPassword("");
        setFallbackEmailModalOpen(false);
        toast.success(`${t("auth_welcome_to_prefix", "Selamat datang di")} ${data.workspace?.name || slug}!`);
        const needsSetup =
          (data?.user?.role === "super_admin" && data?.workspace?.onboarding_setup_completed === false) ||
          (data?.user?.personal_setup_pending === true && data?.prefs?.personal_setup_completed !== true);
        navigate(needsSetup ? `/w/${slug}/setup` : `/w/${slug}`, { replace: true });
      }
    } catch (err) {
      const msg = errMsg(err, t("auth_err_invalid_credentials", "Email atau password tidak sesuai."));
      setFallbackError(msg);
      toast.error(msg);
    } finally {
      setBusyFallback(false);
    }
  };

  const beginRoomOnboarding = (data, acc, flowFallback, codeFallback = "") => {
    const divisions = Array.isArray(data?.room?.divisions)
      ? data.room.divisions.filter(Boolean)
      : [];
    const gp = data?.google_profile || {};
    setGoogleAccount(acc);
    setOnboardingCtx({
      flow: data?.flow || flowFallback,
      slug: data?.room?.slug || "",
      roomName: data?.room?.brand_name || data?.room?.name || data?.room?.slug || "Workspace",
      inviteCode: data?.invite_code || codeFallback || "",
      divisions,
      autoApproveEligible: Boolean(data?.auto_approve_eligible),
      wasRemoved: Boolean(data?.was_removed),
    });
    setObName(gp.name || acc?.name || "");
    setObDept(gp.department && divisions.includes(gp.department) ? gp.department : "");
    setObTitle(gp.job_title || "");
    setObPhone(gp.phone || "");
    setObWorkMode(gp.work_mode || "On-site");
    setObNote(gp.bio || "");
    setLoginAlert(
      data?.was_removed
        ? {
            type: "quota",
            message: t(
              "auth_alert_was_removed",
              "Akun Anda sebelumnya telah dihapus dari workspace ini. Silakan lengkapi kembali data profil Anda untuk melanjutkan."
            ),
          }
        : null
    );
    preloadRoute("/setup");
    setStep("onboarding");
  };

  const handleEnterRoom = async (roomSlug, accOverride = null) => {
    const acc = accOverride || googleAccount;
    if (!acc?.email) {
      toast.error(t("auth_err_pick_google", "Pilih akun Google terlebih dahulu."));
      return;
    }
    setEnteringSlug(roomSlug);
    setLoginAlert(null);
    try {
      const { data } = await api.post(`/saas/rooms/${encodeURIComponent(roomSlug)}/enter`, {
        email: acc.email,
        name: acc.name,
        picture: acc.picture,
        idToken: acc.idToken || "",
      });
      if (data?.status === "needs_onboarding") {
        beginRoomOnboarding(data, acc, "enter");
        return;
      }
      if (data?.status === "registered_pending") {
        setGoogleAccount(acc);
        setLoginAlert({ type: "quota", message: data.detail });
        setStep("rooms");
        return;
      }
      enterRoomSession(data.slug, data);
      toast.success(`${t("auth_welcome_to_prefix", "Selamat datang di")} ${data.workspace?.name || roomSlug}!`);
      const needsSetup =
        (data?.user?.role === "super_admin" && data?.workspace?.onboarding_setup_completed === false) ||
        (data?.user?.personal_setup_pending === true && data?.prefs?.personal_setup_completed !== true);
      navigate(needsSetup ? `/w/${data.slug}/setup` : `/w/${data.slug}`, { replace: true });
    } catch (err) {
      const status = err?.response?.status;
      const errStatus = err?.response?.data?.status;
      const detail = errMsg(err, t("auth_err_enter_room", "Gagal masuk ke workspace room."));
      setLoginAlert({
        type: status === 402 || errStatus === "pending" ? "quota" : "error",
        message: detail,
      });
      toast.error(detail);
      setGoogleAccount(acc);
      setStep("rooms");
    } finally {
      setEnteringSlug("");
    }
  };

  const handleJoinByCodeSubmit = async (e) => {
    e.preventDefault();
    const cleanCode = inviteCode.trim().toUpperCase();
    const cleanEmail = (googleAccount?.email || "").trim().toLowerCase();
    if (!cleanCode) return toast.error(t("auth_err_enter_invite_code", "Masukkan kode undangan room."));
    if (!cleanEmail || !cleanEmail.includes("@")) {
      return toast.error(t("auth_err_signin_google_first", "Masuk dengan akun Google terlebih dahulu."));
    }
    setBusyJoinCode(true);
    setLoginAlert(null);
    try {
      const { data } = await api.post("/saas/rooms/join-by-code", {
        invite_code: cleanCode,
        email: cleanEmail,
        name: googleAccount?.name || cleanEmail.split("@")[0],
        picture: googleAccount?.picture || "",
        idToken: googleAccount?.idToken || "",
      });
      if (data?.status === "needs_onboarding") {
        beginRoomOnboarding(data, googleAccount, "join_by_code", cleanCode);
        return;
      }
      if (data?.status === "registered_pending") {
        setLoginAlert({ type: "quota", message: data.detail });
        toast.info(data.detail);
        return;
      }
      enterRoomSession(data.slug, data);
      toast.success(`${t("auth_joined_room_prefix", "Berhasil bergabung ke room")} ${data.workspace?.name || data.slug}!`);
      const needsSetup =
        (data?.user?.role === "super_admin" && data?.workspace?.onboarding_setup_completed === false) ||
        (data?.user?.personal_setup_pending === true && data?.prefs?.personal_setup_completed !== true);
      navigate(needsSetup ? `/w/${data.slug}/setup` : `/w/${data.slug}`, { replace: true });
    } catch (err) {
      const errStatus = err?.response?.data?.status;
      const detail = errMsg(err, t("auth_err_join_invite_code", "Gagal bergabung dengan kode undangan."));
      setLoginAlert({ type: errStatus === "pending" ? "quota" : "error", message: detail });
      toast.error(detail);
    } finally {
      setBusyJoinCode(false);
    }
  };

  const handleOnboardingSubmit = async (e) => {
    e.preventDefault();
    if (!googleAccount?.email || !onboardingCtx) return;
    const requiresDivision = Array.isArray(onboardingCtx.divisions) && onboardingCtx.divisions.length > 0;
    if (!obName.trim() || (requiresDivision && !obDept.trim()) || !obTitle.trim() || !obPhone.trim()) {
      const msg = requiresDivision
        ? t("auth_err_onboarding_req_div", "Nama lengkap, divisi, jabatan/posisi, dan nomor WhatsApp wajib diisi.")
        : t("auth_err_onboarding_req", "Nama lengkap, jabatan/posisi, dan nomor WhatsApp wajib diisi.");
      setLoginAlert({ type: "error", message: msg });
      toast.error(msg);
      return;
    }
    setBusyOnboarding(true);
    setLoginAlert(null);
    try {
      const endpoint =
        onboardingCtx.flow === "join_by_code"
          ? "/saas/rooms/join-by-code"
          : `/saas/rooms/${encodeURIComponent(onboardingCtx.slug)}/enter`;
      const payload = {
        ...(onboardingCtx.flow === "join_by_code" ? { invite_code: onboardingCtx.inviteCode } : {}),
        email: googleAccount.email,
        name: obName.trim(),
        picture: googleAccount.picture || "",
        idToken: googleAccount.idToken || "",
        department: obDept.trim(),
        job_title: obTitle.trim(),
        phone: obPhone.trim(),
        work_mode: obWorkMode || "On-site",
        note: obNote.trim(),
        profile_submitted: true,
      };
      const { data } = await api.post(endpoint, payload);
      if (data?.status === "registered_pending") {
        setOnboardingCtx(null);
        setLoginAlert({ type: "quota", message: data.detail });
        setStep("rooms");
        toast.success(t("auth_onboarding_pending_toast", "Data diri terkirim! Menunggu persetujuan Super Admin room."));
        return;
      }
      enterRoomSession(data.slug, data);
      toast.success(`${t("auth_welcome_to_prefix", "Selamat datang di")} ${data.workspace?.name || onboardingCtx.roomName}!`);
      navigate(
        data?.user?.personal_setup_pending ? `/w/${data.slug}/setup` : `/w/${data.slug}`,
        { replace: true }
      );
    } catch (err) {
      const detail = errMsg(err, t("auth_err_save_onboarding", "Gagal menyimpan data profil anggota."));
      setLoginAlert({ type: err?.response?.status === 402 ? "quota" : "error", message: detail });
      toast.error(detail);
    } finally {
      setBusyOnboarding(false);
    }
  };

  const handleSwitchGoogleAccount = () => {
    setGoogleAccount(null);
    setOnboardingCtx(null);
    setStep("signin");
    setLoginAlert(null);
  };

  return (
    <div
      className="animate-login-page-enter flex min-h-screen w-full items-stretch bg-background p-3 sm:p-5 lg:h-screen lg:overflow-hidden font-sans"
      data-testid="login-page"
    >
      {/* Left Showcase Panel */}
      <Floating
        image={brand?.login_image_file_id}
        globalImageUrl={
          brand?.login_branding?.hero_image_url ||
          platformNotices?.login_branding?.hero_image_url ||
          ""
        }
        isRoomScoped={Boolean(targetRoomSlug)}
        t={t}
      />

      {/* Right Auth / Room Picker Panel */}
      <div className="animate-login-card-enter flex w-full flex-col items-center justify-center px-3 py-6 sm:px-8 lg:w-[540px] lg:shrink-0 lg:overflow-y-auto scroll-thin">
        <div className="w-full max-w-[440px] space-y-6">
          {/* Top Brand Bar (Platform Wordmark Logo — configurable in Platform Owner Console) */}
          <div className="flex h-11 sm:h-12 items-center justify-center" data-testid="login-brand-bar">
            <img
              src={stableLogoSrc || DEFAULT_PLATFORM_LOGIN_LOGO}
              alt="aslispace"
              width={211}
              height={44}
              loading="eager"
              decoding="sync"
              fetchPriority="high"
              draggable={false}
              onError={() => {
                if (stableLogoSrc !== DEFAULT_PLATFORM_LOGIN_LOGO) {
                  setStableLogoSrc(DEFAULT_PLATFORM_LOGIN_LOGO);
                }
              }}
              className="login-logo-stable h-10 sm:h-11 w-auto max-w-[240px] object-contain shrink-0"
              data-testid="login-platform-logo"
            />
          </div>

          {/* Step 1: Google-Only Sign In */}
          {step === "signin" && (
            <div className="space-y-5 pt-2" data-testid="login-signin-step">
              <div className="text-center space-y-1.5">
                <h1
                  className="text-3xl sm:text-[34px] font-extrabold tracking-tight text-ink leading-tight"
                  data-testid="login-heading"
                >
                  {brand?.login_branding?.heading || t("auth_login_title", "Selamat Datang Kembali")}
                </h1>
                {Boolean(brand?.login_branding?.subtitle) && (
                  <p className="text-xs sm:text-sm font-medium text-sub" data-testid="login-subtitle">
                    {brand.login_branding.subtitle}
                  </p>
                )}
              </div>

              {loginAlert && (
                <div
                  className={`flex items-start gap-2.5 rounded-2xl border p-3.5 text-xs font-medium ${
                    loginAlert.type === "quota"
                      ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200"
                      : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200"
                  }`}
                  data-testid="login-alert-banner"
                >
                  <ShieldAlert size={16} className="shrink-0 mt-0.5" />
                  <p className="leading-relaxed">{loginAlert.message}</p>
                </div>
              )}

              <button
                type="button"
                disabled={busyGoogle || Boolean(busyRecentEmail)}
                onClick={handleGooglePopupSignIn}
                data-testid="google-signin-btn"
                className="flex h-[54px] min-h-[54px] w-full items-center justify-center gap-3 rounded-full border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-surface px-6 py-3.5 text-[15px] font-bold text-ink shadow-[0_2px_10px_rgba(15,23,42,0.06)] transition-all hover:bg-slate-50/90 dark:hover:bg-surface2 hover:shadow-[0_4px_16px_rgba(15,23,42,0.1)] disabled:opacity-60 cursor-pointer"
              >
                <GoogleLogoIcon size={20} />
                <span>
                  {busyGoogle
                    ? t("auth_google_verifying_btn", "Memverifikasi Akun Google...")
                    : t("auth_google_signin_btn", "Masuk dengan Akun Google")}
                </span>
              </button>

              {recentGoogleAccounts.length > 0 && (
                <div className="space-y-2 pt-1" data-testid="recent-google-accounts">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-sub">
                    {t("auth_recent_google_title", "Akun Google Pernah Masuk")}
                  </p>
                  <div className="space-y-2">
                    {recentGoogleAccounts.slice(0, 3).map((acc) => {
                      const isBusyAcc = busyRecentEmail === acc.email;
                      return (
                        <button
                          key={acc.email}
                          type="button"
                          disabled={busyGoogle || Boolean(busyRecentEmail)}
                          onClick={() => handleRecentAccountClick(acc)}
                          data-testid={`recent-google-account-${acc.email}`}
                          className="group flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-surface px-3.5 py-2.5 text-left shadow-2xs transition-all hover:border-brand/50 hover:bg-surface2/50 disabled:opacity-60 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar
                              user={{ name: acc.name, avatar: acc.picture }}
                              size={34}
                              showStatus={false}
                            />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-ink">{acc.name}</p>
                              <p className="truncate text-[11px] text-sub">{acc.email}</p>
                            </div>
                          </div>
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface2 px-2.5 py-1 text-[11px] font-bold text-ink group-hover:bg-brand group-hover:text-white transition-colors">
                            <span>{isBusyAcc ? t("auth_loading_short", "Memuat...") : t("auth_enter_short", "Masuk")}</span>
                            <ArrowRight size={12} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-center gap-2 pt-1 text-xs text-sub" data-testid="login-footer-note">
                <ShieldCheck size={15} className="text-emerald-600 shrink-0" />
                <span>
                  {brand?.login_branding?.footer_note ||
                    t("auth_isolated_security_note", "Autentikasi Google terisolasi aman per workspace room.")}
                </span>
              </div>
            </div>
          )}

          {/* Step 2: Post-Google Onboarding (Unbound: Invite Code or Create Room | Bound fallback on error) */}
          {step === "rooms" && googleAccount && (
            <div className="space-y-5" data-testid="login-rooms-step">
              {/* Signed-in Google Profile Card */}
              <div className="flex items-center justify-between gap-3 rounded-[24px] border border-slate-200/90 dark:border-slate-800 bg-surface px-4 py-3 shadow-xs">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    user={{ name: googleAccount.name, avatar: googleAccount.picture }}
                    size={40}
                    showStatus={false}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-ink">{googleAccount.name}</p>
                    <p className="truncate text-xs text-sub">{googleAccount.email}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSwitchGoogleAccount}
                  data-testid="switch-google-account-btn"
                  className="inline-flex shrink-0 items-center gap-1.5 text-xs font-bold text-brand hover:underline cursor-pointer"
                >
                  <LogOut size={13} />
                  <span>{t("auth_switch_account_btn", "Ganti akun")}</span>
                </button>
              </div>

              {loginAlert && (
                <div
                  className={`flex items-start gap-2.5 rounded-2xl border p-3.5 text-xs font-medium ${
                    loginAlert.type === "quota"
                      ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200"
                      : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200"
                  }`}
                  data-testid="rooms-alert-banner"
                >
                  <ShieldAlert size={16} className="shrink-0 mt-0.5" />
                  <p className="leading-relaxed">{loginAlert.message}</p>
                </div>
              )}

              {googleAccount.rooms.length > 0 ? (
                /* Fallback only shown if bound room blocked (quota/suspended/wrong URL) */
                <div className="space-y-4">
                  <div>
                    <h1 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-ink">
                      {t("auth_your_workspace_title", "Workspace Anda")}
                    </h1>
                    <p className="mt-1 text-sm text-sub">
                      {t("auth_your_workspace_desc", "Akun Google ini hanya terhubung ke 1 workspace berikut.")}
                    </p>
                  </div>

                  {googleAccount.rooms.slice(0, 1).map((room) => {
                    const isBusy = enteringSlug === room.slug;
                    const avatars = Array.isArray(room.member_avatars) ? room.member_avatars.slice(0, 3) : [];
                    return (
                      <button
                        key={room.slug}
                        type="button"
                        disabled={Boolean(enteringSlug) || room.status === "suspended"}
                        onClick={() => handleEnterRoom(room.slug)}
                        data-testid={`room-picker-card-${room.slug}`}
                        className="group flex w-full items-center justify-between gap-3 rounded-[24px] border border-slate-200/90 dark:border-slate-800 bg-surface px-4 py-3.5 text-left shadow-xs transition-colors hover:border-brand/50 disabled:opacity-60 cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <img
                            src={resolveRoomLogo(room.logo_file_id)}
                            alt={room.brand_name || room.name}
                            onError={(e) => {
                              e.currentTarget.src = DEFAULT_LOGO;
                            }}
                            className="h-12 w-12 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="truncate text-sm font-extrabold tracking-tight text-ink">
                                {room.brand_name || room.name}
                              </p>
                              <span className="text-xs font-sans text-sub">
                                {room.platform_handle || "@aslispace"} · /w/{room.slug}
                              </span>
                              {room.status === "suspended" && (
                                <span className="text-xs font-bold text-rose-600">· {t("auth_room_suspended_badge", "Suspended")}</span>
                              )}
                            </div>
                            <div className="mt-1 flex items-center gap-2 text-xs text-sub font-sans tabular-nums">
                              {avatars.length > 0 && (
                                <span className="flex -space-x-2 overflow-hidden">
                                  {avatars.map((m, idx) => (
                                    <Avatar
                                      key={`${room.slug}-av-${idx}`}
                                      user={{ name: m.name, avatar: m.avatar }}
                                      size={20}
                                      showStatus={false}
                                    />
                                  ))}
                                </span>
                              )}
                              <span className="truncate">
                                {room.member_count} {t("auth_room_members_label", "anggota")} · {formatRelativeIndo(room.last_active_at, t)}
                              </span>
                            </div>
                          </div>
                        </div>
                        <ArrowRight
                          size={18}
                          className={`shrink-0 text-sub group-hover:text-brand ${isBusy ? "text-brand" : ""}`}
                        />
                      </button>
                    );
                  })}
                </div>
              ) : (
                /* Akun Google belum memiliki room -> hanya opsi Masukan Undangan atau Buat Room Baru */
                <div className="space-y-4">
                  <div>
                    <h1 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-ink">
                      {t("auth_unbound_welcome_title", "Selamat datang!")}
                    </h1>
                    <p className="mt-1 text-sm text-sub leading-relaxed">
                      {t("auth_unbound_welcome_desc", "Akun Google ini belum terdaftar di workspace mana pun. Masukkan kode undangan room atau buat workspace baru.")}
                    </p>
                  </div>

                  {/* Opsi 1: Masukan Kode Undangan / Invitation */}
                  <form
                    onSubmit={handleJoinByCodeSubmit}
                    className="rounded-[24px] border border-slate-200/90 dark:border-slate-800 bg-surface p-4 sm:p-5 space-y-3 shadow-xs"
                    data-testid="onboarding-join-invite-card"
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand/10 text-brand shrink-0">
                        <Ticket size={18} />
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-sm font-extrabold text-ink">{t("auth_invite_card_title", "Masukan Undangan / Invitation")}</h2>
                        <p className="text-xs text-sub mt-0.5">
                          {t("auth_invite_card_desc", "Masukkan kode undangan unik room yang diberikan Admin perusahaan Anda.")}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        required
                        value={inviteCode}
                        onChange={(e) => setInviteCode(e.target.value.replace(/\s+/g, "").toUpperCase())}
                        placeholder={t("auth_invite_code_placeholder", "Kode undangan (cth: ASLI-9F2A#1)")}
                        className="h-11 flex-1 rounded-full border border-border bg-surface2/60 px-4 font-sans text-sm font-bold uppercase tracking-wide text-ink placeholder:normal-case placeholder:font-normal placeholder:tracking-normal placeholder:text-sub/70 outline-none focus:border-brand tabular-nums"
                        data-testid="join-invite-code-input"
                      />
                      <button
                        type="submit"
                        disabled={busyJoinCode || !inviteCode.trim()}
                        data-testid="join-code-submit-btn"
                        className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-brand px-5 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        <span>{busyJoinCode ? t("auth_processing_btn", "Memproses...") : t("auth_join_room_btn", "Gabung Room")}</span>
                        <ArrowRight size={14} />
                      </button>
                    </div>
                  </form>

                  <div className="flex items-center gap-3 py-0.5">
                    <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-sub">{t("auth_or_divider", "atau")}</span>
                    <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                  </div>

                  {/* Opsi 2: Buat Workspace / Room Baru */}
                  <button
                    type="button"
                    onClick={() => setCreateRoomOpen(true)}
                    data-testid="picker-create-room-btn"
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-amber-300 bg-amber-50/90 dark:bg-amber-950/30 dark:border-amber-700/60 px-4 text-sm font-bold text-ink hover:bg-amber-100/80 transition-colors cursor-pointer"
                  >
                    <Plus size={16} />
                    <span>{t("auth_create_room_btn", "Buat workspace / room baru")}</span>
                  </button>
                </div>
              )}

              <div className="flex items-center justify-center gap-2 pt-1 text-xs text-sub">
                <ShieldCheck size={15} className="text-emerald-600 shrink-0" />
                <span>{t("auth_single_room_rule", "1 akun Google hanya dapat masuk ke 1 workspace room.")}</span>
              </div>
            </div>
          )}

          {/* Step 3: Wajib Lengkapi Data Diri Sebelum Masuk Room */}
          {step === "onboarding" && googleAccount && onboardingCtx && (
            <div className="space-y-4" data-testid="login-onboarding-step">
              <div className="flex items-center justify-between gap-3 rounded-[24px] border border-slate-200/90 dark:border-slate-800 bg-surface px-4 py-3 shadow-xs">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    user={{ name: googleAccount.name, avatar: googleAccount.picture }}
                    size={38}
                    showStatus={false}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-ink">{googleAccount.name}</p>
                    <p className="truncate text-xs text-sub">{googleAccount.email}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOnboardingCtx(null);
                    setStep("rooms");
                    setLoginAlert(null);
                  }}
                  className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-sub hover:text-ink cursor-pointer"
                >
                  <ArrowLeft size={13} />
                  <span>{t("auth_back_btn", "Kembali")}</span>
                </button>
              </div>

              <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-ink">{t("auth_onboarding_title", "Lengkapi Data Profil")}</h1>
                <p className="mt-1 text-xs text-sub leading-relaxed">
                  {onboardingCtx.autoApproveEligible ? (
                    <>{t("auth_onboarding_desc_auto", "Isi data diri Anda untuk langsung masuk ke")} <span className="font-bold text-ink">{onboardingCtx.roomName}</span>.</>
                  ) : onboardingCtx.slug === "asli-workspace" ? (
                    <>{t("auth_onboarding_desc_domain_prefix", "Akun di luar")} <span className="font-semibold text-ink">@asliri.id</span> {t("auth_onboarding_desc_domain_mid", "wajib mengisi data diri dan menunggu approval Super Admin sebelum masuk ke")} <span className="font-bold text-ink">{onboardingCtx.roomName}</span>.</>
                  ) : (
                    <>{t("auth_onboarding_desc_approval", "Lengkapi data diri Anda dan tunggu approval Super Admin sebelum masuk ke")} <span className="font-bold text-ink">{onboardingCtx.roomName}</span>.</>
                  )}
                </p>
              </div>

              {loginAlert && (
                <div
                  className={`flex items-start gap-2.5 rounded-2xl border p-3 text-xs font-medium ${
                    loginAlert.type === "quota"
                      ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200"
                      : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200"
                  }`}
                >
                  <ShieldAlert size={15} className="shrink-0 mt-0.5" />
                  <p className="leading-relaxed">{loginAlert.message}</p>
                </div>
              )}

              <form onSubmit={handleOnboardingSubmit} className="space-y-3 rounded-[24px] border border-slate-200/90 dark:border-slate-800 bg-surface p-4 sm:p-5 shadow-xs">
                <label className="block text-xs font-semibold text-sub">
                  {t("auth_onboarding_name_label", "Nama Lengkap *")}
                  <input
                    type="text"
                    required
                    value={obName}
                    onChange={(e) => setObName(e.target.value)}
                    placeholder={t("auth_onboarding_name_placeholder", "Nama lengkap sesuai identitas tim")}
                    className="mt-1.5 h-10 w-full rounded-full border border-border bg-surface2/70 px-4 text-sm text-ink outline-none focus:border-brand"
                    data-testid="onboarding-name-input"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="text-xs font-semibold text-sub">
                    <span>
                      {(onboardingCtx.divisions || []).length > 0
                        ? t("auth_onboarding_dept_req_label", "Divisi *")
                        : t("auth_onboarding_dept_opt_label", "Divisi / Tim (Opsional)")}
                    </span>
                    <div className="mt-1.5">
                      {(onboardingCtx.divisions || []).length > 0 ? (
                        <AppSelect
                          value={obDept}
                          onValueChange={setObDept}
                          options={(onboardingCtx.divisions || []).map((d) => ({ value: d, label: d }))}
                          placeholder={t("auth_onboarding_dept_select_ph", "Pilih divisi")}
                          data-testid="onboarding-dept-select"
                        />
                      ) : (
                        <input
                          type="text"
                          value={obDept}
                          onChange={(e) => setObDept(e.target.value)}
                          placeholder={t("auth_onboarding_dept_input_ph", "Opsional (belum ada divisi)")}
                          className="h-10 w-full rounded-full border border-border bg-surface2/70 px-4 text-sm text-ink outline-none focus:border-brand"
                          data-testid="onboarding-dept-input"
                        />
                      )}
                    </div>
                  </div>
                  <div className="text-xs font-semibold text-sub">
                    <span>{t("auth_onboarding_workmode_label", "Mode Kerja *")}</span>
                    <div className="mt-1.5">
                      <AppSelect
                        value={obWorkMode}
                        onValueChange={setObWorkMode}
                        options={[
                          { value: "On-site", label: t("auth_workmode_onsite", "On-site") },
                          { value: "Hybrid", label: t("auth_workmode_hybrid", "Hybrid") },
                          { value: "Remote", label: t("auth_workmode_remote", "Remote") },
                        ]}
                        placeholder={t("auth_onboarding_workmode_ph", "Pilih mode kerja")}
                        data-testid="onboarding-workmode-select"
                      />
                    </div>
                  </div>
                </div>

                <label className="block text-xs font-semibold text-sub">
                  {t("auth_onboarding_title_label", "Jabatan / Posisi *")}
                  <input
                    type="text"
                    required
                    value={obTitle}
                    onChange={(e) => setObTitle(e.target.value)}
                    placeholder={t("auth_onboarding_title_ph", "Contoh: Product Manager, Backend Engineer")}
                    className="mt-1.5 h-10 w-full rounded-full border border-border bg-surface2/70 px-4 text-sm text-ink outline-none focus:border-brand"
                    data-testid="onboarding-title-input"
                  />
                </label>

                <label className="block text-xs font-semibold text-sub">
                  {t("auth_onboarding_phone_label", "Nomor WhatsApp / Telepon *")}
                  <input
                    type="tel"
                    required
                    value={obPhone}
                    onChange={(e) => setObPhone(e.target.value)}
                    placeholder={t("auth_onboarding_phone_ph", "Contoh: 081234567890")}
                    className="mt-1.5 h-10 w-full rounded-full border border-border bg-surface2/70 px-4 text-sm text-ink outline-none focus:border-brand tabular-nums"
                    data-testid="onboarding-phone-input"
                  />
                </label>

                <label className="block text-xs font-semibold text-sub">
                  {t("auth_onboarding_note_label", "Catatan Singkat (Opsional)")}
                  <input
                    type="text"
                    value={obNote}
                    onChange={(e) => setObNote(e.target.value)}
                    placeholder={t("auth_onboarding_note_ph", "Peran atau tim yang dituju")}
                    className="mt-1.5 h-10 w-full rounded-full border border-border bg-surface2/70 px-4 text-sm text-ink outline-none focus:border-brand"
                    data-testid="onboarding-note-input"
                  />
                </label>

                <button
                  type="submit"
                  disabled={busyOnboarding}
                  data-testid="onboarding-submit-btn"
                  className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-60 cursor-pointer"
                >
                  <span>
                    {busyOnboarding
                      ? t("auth_onboarding_saving_btn", "Menyimpan Profil...")
                      : onboardingCtx.autoApproveEligible
                      ? t("auth_onboarding_enter_btn", "Simpan Data & Masuk Workspace")
                      : t("auth_onboarding_submit_btn", "Kirim Data & Ajukan Persetujuan")}
                  </span>
                  <ArrowRight size={15} />
                </button>
              </form>
            </div>
          )}
        </div>
      </div>

      {/* Create New Company Room Modal */}
      {createRoomOpen && (
        <Suspense fallback={null}>
          <CreateRoomModal
            open={createRoomOpen}
            onOpenChange={setCreateRoomOpen}
            prefillGoogle={googleAccount}
            lockGoogleEmail={Boolean(googleAccount?.email)}
          />
        </Suspense>
      )}

      {/* Fallback Email Google Modal */}
      <Dialog open={fallbackEmailModalOpen} onOpenChange={setFallbackEmailModalOpen}>
        <DialogContent className="max-w-md rounded-3xl border bg-surface p-6 shadow-2xl" data-testid="google-email-fallback-modal">
          <DialogHeader className="pb-3 border-b">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand/10 text-brand shrink-0">
                <Mail size={19} />
              </div>
              <div className="text-left">
                <DialogTitle className="text-base font-extrabold text-ink">
                  {t("auth_fallback_modal_title_pw", "Masuk dengan Email & Password")}
                </DialogTitle>
                <DialogDescription className="text-xs text-sub">
                  {t("auth_fallback_modal_desc_pw", "Alternatif aman apabila popup Google OAuth diblokir oleh browser atau iframe.")}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <form onSubmit={handleFallbackEmailSubmit} className="space-y-4 pt-3">
            {fallbackError && (
              <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200">
                <ShieldAlert size={15} className="shrink-0 mt-0.5" />
                <span>{fallbackError}</span>
              </div>
            )}
            <label className="block text-xs font-semibold text-sub">
              {t("auth_fallback_email_label", "Alamat Email *")}
              <input
                type="email"
                required
                autoFocus
                value={fallbackEmail}
                onChange={(e) => setFallbackEmail(e.target.value)}
                placeholder={t("auth_fallback_email_ph", "nama@perusahaan.com")}
                className="mt-1.5 h-10 w-full rounded-full border border-border bg-surface2/70 px-4 text-sm text-ink outline-none focus:border-brand"
                data-testid="fallback-google-email-input"
              />
            </label>

            <label className="block text-xs font-semibold text-sub">
              {t("auth_fallback_password_label", "Password Akun *")}
              <input
                type="password"
                required
                autoComplete="current-password"
                value={fallbackPassword}
                onChange={(e) => setFallbackPassword(e.target.value)}
                placeholder={t("auth_fallback_password_ph", "Masukkan password workspace Anda")}
                className="mt-1.5 h-10 w-full rounded-full border border-border bg-surface2/70 px-4 text-sm text-ink outline-none focus:border-brand"
                data-testid="fallback-password-input"
              />
            </label>

            <div className="flex items-center justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => setFallbackEmailModalOpen(false)}
                className="h-10 rounded-full border bg-surface px-4 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
              >
                {t("auth_cancel_btn", "Batal")}
              </button>
              <button
                type="submit"
                disabled={busyFallback}
                data-testid="fallback-google-submit-btn"
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-brand px-5 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-60 cursor-pointer"
              >
                <span>{busyFallback ? t("auth_logging_in_btn", "Memverifikasi...") : t("auth_login_btn", "Masuk Workspace")}</span>
                <ArrowRight size={14} />
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
