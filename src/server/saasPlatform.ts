import { AsyncLocalStorage } from "async_hooks";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import {
  signSessionToken,
  verifySessionToken,
  encryptDbSensitiveSnapshot,
  decryptDbSensitiveInPlace,
} from "./security.js";

export const DEFAULT_ROOM_SLUG = "asli-workspace";
export const DEFAULT_PLATFORM_LOGIN_LOGO = "/assets/aistudio/Asset_1_2x_7df3eec2.png";
export const DEFAULT_PLATFORM_FAVICON =
  "/assets/aistudio/657343220_18309991366279811_6828424809008890253_n_c00cf220.png";
export const DEFAULT_PLATFORM_LOGIN_HERO_IMAGE = "/assets/aistudio/SIGN_DEPAN_2_86dd649d.jpg";
export const LEGACY_REMOVED_OWNER_EMAIL = "owner@asliworkspace.id";
export const INITIAL_PLATFORM_OWNER_EMAILS = [
  { email: "saeful.rohman@asliri.id", name: "Saeful Rohman" },
  { email: "bangepunk09@gmail.com", name: "Bang Epunk" },
];

export const VALID_THEME_TRANSITION_MODES = [
  "circular",
  "curtain_down",
  "curtain_right",
  "diagonal",
  "crossfade",
  "blur_bloom",
] as const;

export type ThemeTransitionMode = (typeof VALID_THEME_TRANSITION_MODES)[number];

export function sanitizeThemeTransitionMode(raw: unknown): ThemeTransitionMode {
  const val = String(raw ?? "").trim().toLowerCase();
  if ((VALID_THEME_TRANSITION_MODES as readonly string[]).includes(val)) {
    return val as ThemeTransitionMode;
  }
  return "circular";
}

export const VALID_THEME_TRANSITION_DURATIONS = ["fast", "medium", "slow", "custom"] as const;
export type ThemeTransitionDuration = (typeof VALID_THEME_TRANSITION_DURATIONS)[number];

const THEME_TRANSITION_PRESET_MS: Record<ThemeTransitionDuration, number> = {
  fast: 260,
  medium: 520,
  slow: 920,
  custom: 520,
};

export function sanitizeThemeTransitionDuration(raw: unknown): ThemeTransitionDuration {
  const val = String(raw ?? "").trim().toLowerCase();
  if ((VALID_THEME_TRANSITION_DURATIONS as readonly string[]).includes(val)) {
    return val as ThemeTransitionDuration;
  }
  return "medium";
}

export function sanitizeThemeTransitionDurationMs(
  raw: unknown,
  preset: ThemeTransitionDuration = "medium"
): number {
  const fallback = THEME_TRANSITION_PRESET_MS[preset] ?? 520;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.max(150, Math.min(2000, Math.round(num)));
}

export interface PlatformLoginBranding {
  logo_url: string;
  logo_file_id?: string | null;
  favicon_url: string;
  favicon_file_id?: string | null;
  hero_image_url: string;
  hero_image_file_id?: string | null;
  wrapped_banner_url: string;
  wrapped_banner_file_id?: string | null;
  asli_studio_banner_eyebrow: string;
  asli_studio_banner_title: string;
  asli_studio_banner_subtitle: string;
  asli_studio_banner_url: string;
  asli_studio_banner_file_id?: string | null;
  game_hub_title: string;
  game_name: string;
  game_brand_prefix: string;
  game_brand_accent: string;
  game_description: string;
  game_cover_url: string;
  game_cover_file_id?: string | null;
  game_logo_url: string;
  game_logo_file_id?: string | null;
  game_mascot_url: string;
  game_mascot_file_id?: string | null;
  game_planet_url: string;
  game_planet_file_id?: string | null;
  game_join_base_url: string;
  game_join_path: GameJoinPath;
  heading: string;
  subtitle: string;
  footer_note: string;
  theme_transition_mode: ThemeTransitionMode;
  theme_transition_duration: ThemeTransitionDuration;
  theme_transition_duration_ms: number;
  updated_at?: string;
  updated_by?: string;
}

export const DEFAULT_PLATFORM_LOGIN_BRANDING: PlatformLoginBranding = {
  logo_url: DEFAULT_PLATFORM_LOGIN_LOGO,
  logo_file_id: null,
  favicon_url: DEFAULT_PLATFORM_FAVICON,
  favicon_file_id: null,
  hero_image_url: DEFAULT_PLATFORM_LOGIN_HERO_IMAGE,
  hero_image_file_id: null,
  wrapped_banner_url: "",
  wrapped_banner_file_id: null,
  asli_studio_banner_eyebrow: "Mulai Membuat",
  asli_studio_banner_title: "Desain, Edit Foto, dalam Satu Editor",
  asli_studio_banner_subtitle:
    "Buat desain visual, edit dan retouch foto, atur compositing, hingga export—semua dalam satu workspace.",
  asli_studio_banner_url: "",
  asli_studio_banner_file_id: null,
  game_hub_title: "Game",
  game_name: "ASLISPACE LIVE QUIZ",
  game_brand_prefix: "ASLISPACE",
  game_brand_accent: "LIVE QUIZ",
  game_description:
    "Pilih kuis siap pakai atau buat baru, buka radar lobi QR Code (peserta HP langsung masuk tanpa login & pilih avatar), lalu bagikan gambar podium pemenang ke Beranda.",
  game_cover_url: "",
  game_cover_file_id: null,
  game_logo_url: "",
  game_logo_file_id: null,
  game_mascot_url: "",
  game_mascot_file_id: null,
  game_planet_url: "",
  game_planet_file_id: null,
  game_join_base_url: "",
  game_join_path: "/play",
  heading: "Selamat Datang Kembali",
  subtitle: "",
  footer_note: "Autentikasi Google terisolasi aman per workspace room.",
  theme_transition_mode: "circular",
  theme_transition_duration: "medium",
  theme_transition_duration_ms: 520,
};

export function sanitizePlatformLoginBrandingUrl(
  raw: unknown,
  fallbackUrl: string = DEFAULT_PLATFORM_LOGIN_LOGO
): string | null {
  const str = String(raw ?? "").trim();
  if (!str) return fallbackUrl;
  if (str.length > 500 || /[\r\n\0]/.test(str)) return null;
  if (str.startsWith("/assets/")) {
    if (str.includes("..") || str.includes("\\")) return null;
    return str;
  }
  if (
    /^\/api\/platform-branding\/file\/(loginlogo|favicon|loginhero|wrappedbanner|aslistudiobanner|gamecover|gamelogo|gamemascot|gameplanet)_[a-zA-Z0-9_-]{6,80}$/.test(
      str
    )
  ) {
    return str;
  }
  try {
    const parsed = new URL(str);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export type GameJoinPath = "/play" | "/j" | "/quiz/join";

export function sanitizeGameJoinPath(raw: unknown): GameJoinPath {
  const s = String(raw ?? "").trim();
  if (s === "/play" || s === "/j" || s === "/quiz/join") return s;
  return "/play";
}

export function sanitizeGameJoinBaseUrl(raw: unknown): string | null {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return "";
  if (trimmed.length > 260 || /[\r\n\0\s]/.test(trimmed)) return null;
  const hasScheme = trimmed.includes("://");
  if (!hasScheme && trimmed.includes(":") && !/^[a-zA-Z0-9.-]+:\d{1,5}(\/.*)?$/.test(trimmed)) {
    return null;
  }
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    const host = parsed.hostname.toLowerCase();
    if (!host || (!host.includes(".") && host !== "localhost")) return null;
    const cleanPath = parsed.pathname.replace(/\/+$/, "");
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return null;
  }
}

export function normalizePlatformLoginBranding(raw: any): PlatformLoginBranding {
  const safeLogo =
    sanitizePlatformLoginBrandingUrl(raw?.logo_url, DEFAULT_PLATFORM_LOGIN_LOGO) || DEFAULT_PLATFORM_LOGIN_LOGO;
  const safeFavicon =
    sanitizePlatformLoginBrandingUrl(raw?.favicon_url, DEFAULT_PLATFORM_FAVICON) || DEFAULT_PLATFORM_FAVICON;
  const safeHeroImage =
    sanitizePlatformLoginBrandingUrl(raw?.hero_image_url, DEFAULT_PLATFORM_LOGIN_HERO_IMAGE) ||
    DEFAULT_PLATFORM_LOGIN_HERO_IMAGE;
  const cleanOptionalUrl = (v: unknown) => {
    const trimmed = String(v ?? "").trim();
    return trimmed ? sanitizePlatformLoginBrandingUrl(trimmed, "") || "" : "";
  };
  const safeWrappedBanner = cleanOptionalUrl(raw?.wrapped_banner_url);
  const safeStudioBanner = cleanOptionalUrl(raw?.asli_studio_banner_url);
  const safeGameCover = cleanOptionalUrl(raw?.game_cover_url);
  const safeGameLogo = cleanOptionalUrl(raw?.game_logo_url);
  const safeGameMascot = cleanOptionalUrl(raw?.game_mascot_url);
  const safeGamePlanet = cleanOptionalUrl(raw?.game_planet_url);

  const rawHeading = typeof raw?.heading === "string" ? raw.heading.trim().slice(0, 80) : "";
  const rawSubtitle = typeof raw?.subtitle === "string" ? raw.subtitle.trim().slice(0, 160) : "";
  const rawFooter = typeof raw?.footer_note === "string" ? raw.footer_note.trim().slice(0, 180) : "";
  const rawStudioEyebrow =
    typeof raw?.asli_studio_banner_eyebrow === "string"
      ? raw.asli_studio_banner_eyebrow.trim().slice(0, 60)
      : "";
  const rawStudioTitle =
    typeof raw?.asli_studio_banner_title === "string"
      ? raw.asli_studio_banner_title.trim().slice(0, 140)
      : "";
  const rawStudioSubtitle =
    typeof raw?.asli_studio_banner_subtitle === "string"
      ? raw.asli_studio_banner_subtitle.trim().slice(0, 280)
      : "";
  const rawGameHubTitle =
    typeof raw?.game_hub_title === "string" ? raw.game_hub_title.trim().slice(0, 60) : "";
  const rawGameName =
    typeof raw?.game_name === "string" ? raw.game_name.trim().slice(0, 80) : "";
  const rawGameBrandPrefix =
    typeof raw?.game_brand_prefix === "string" ? raw.game_brand_prefix.trim().slice(0, 40) : "";
  const rawGameBrandAccent =
    typeof raw?.game_brand_accent === "string" ? raw.game_brand_accent.trim().slice(0, 40) : "";
  const rawGameDesc =
    typeof raw?.game_description === "string" ? raw.game_description.trim().slice(0, 280) : "";

  const logoFileMatch = safeLogo.match(/^\/api\/platform-branding\/file\/(loginlogo_[a-zA-Z0-9_-]{6,80})$/);
  const faviconFileMatch = safeFavicon.match(/^\/api\/platform-branding\/file\/(favicon_[a-zA-Z0-9_-]{6,80})$/);
  const heroFileMatch = safeHeroImage.match(/^\/api\/platform-branding\/file\/(loginhero_[a-zA-Z0-9_-]{6,80})$/);
  const wrappedBannerFileMatch = safeWrappedBanner.match(
    /^\/api\/platform-branding\/file\/(wrappedbanner_[a-zA-Z0-9_-]{6,80})$/
  );
  const studioBannerFileMatch = safeStudioBanner.match(
    /^\/api\/platform-branding\/file\/(aslistudiobanner_[a-zA-Z0-9_-]{6,80})$/
  );
  const gameCoverFileMatch = safeGameCover.match(
    /^\/api\/platform-branding\/file\/(gamecover_[a-zA-Z0-9_-]{6,80})$/
  );
  const gameLogoFileMatch = safeGameLogo.match(
    /^\/api\/platform-branding\/file\/(gamelogo_[a-zA-Z0-9_-]{6,80})$/
  );
  const gameMascotFileMatch = safeGameMascot.match(
    /^\/api\/platform-branding\/file\/(gamemascot_[a-zA-Z0-9_-]{6,80})$/
  );
  const gamePlanetFileMatch = safeGamePlanet.match(
    /^\/api\/platform-branding\/file\/(gameplanet_[a-zA-Z0-9_-]{6,80})$/
  );
  const safeTransitionDuration = sanitizeThemeTransitionDuration(raw?.theme_transition_duration);
  const safeTransitionDurationMs = sanitizeThemeTransitionDurationMs(
    raw?.theme_transition_duration_ms,
    safeTransitionDuration
  );
  return {
    logo_url: safeLogo,
    logo_file_id: logoFileMatch ? logoFileMatch[1] : null,
    favicon_url: safeFavicon,
    favicon_file_id: faviconFileMatch ? faviconFileMatch[1] : null,
    hero_image_url: safeHeroImage,
    hero_image_file_id: heroFileMatch ? heroFileMatch[1] : null,
    wrapped_banner_url: safeWrappedBanner,
    wrapped_banner_file_id: wrappedBannerFileMatch ? wrappedBannerFileMatch[1] : null,
    asli_studio_banner_eyebrow:
      rawStudioEyebrow || DEFAULT_PLATFORM_LOGIN_BRANDING.asli_studio_banner_eyebrow,
    asli_studio_banner_title:
      rawStudioTitle || DEFAULT_PLATFORM_LOGIN_BRANDING.asli_studio_banner_title,
    asli_studio_banner_subtitle:
      rawStudioSubtitle || DEFAULT_PLATFORM_LOGIN_BRANDING.asli_studio_banner_subtitle,
    asli_studio_banner_url: safeStudioBanner,
    asli_studio_banner_file_id: studioBannerFileMatch ? studioBannerFileMatch[1] : null,
    game_hub_title: rawGameHubTitle || DEFAULT_PLATFORM_LOGIN_BRANDING.game_hub_title,
    game_name: rawGameName || DEFAULT_PLATFORM_LOGIN_BRANDING.game_name,
    game_brand_prefix: rawGameBrandPrefix || DEFAULT_PLATFORM_LOGIN_BRANDING.game_brand_prefix,
    game_brand_accent: rawGameBrandAccent || DEFAULT_PLATFORM_LOGIN_BRANDING.game_brand_accent,
    game_description: rawGameDesc || DEFAULT_PLATFORM_LOGIN_BRANDING.game_description,
    game_cover_url: safeGameCover,
    game_cover_file_id: gameCoverFileMatch ? gameCoverFileMatch[1] : null,
    game_logo_url: safeGameLogo,
    game_logo_file_id: gameLogoFileMatch ? gameLogoFileMatch[1] : null,
    game_mascot_url: safeGameMascot,
    game_mascot_file_id: gameMascotFileMatch ? gameMascotFileMatch[1] : null,
    game_planet_url: safeGamePlanet,
    game_planet_file_id: gamePlanetFileMatch ? gamePlanetFileMatch[1] : null,
    game_join_base_url: sanitizeGameJoinBaseUrl(raw?.game_join_base_url) || "",
    game_join_path: sanitizeGameJoinPath(raw?.game_join_path),
    heading: rawHeading || DEFAULT_PLATFORM_LOGIN_BRANDING.heading,
    subtitle: rawSubtitle,
    footer_note: rawFooter || DEFAULT_PLATFORM_LOGIN_BRANDING.footer_note,
    theme_transition_mode: sanitizeThemeTransitionMode(raw?.theme_transition_mode),
    theme_transition_duration: safeTransitionDuration,
    theme_transition_duration_ms: safeTransitionDurationMs,
    updated_at: typeof raw?.updated_at === "string" ? raw.updated_at : undefined,
    updated_by: typeof raw?.updated_by === "string" ? raw.updated_by : undefined,
  };
}

export interface SaaSPlan {
  id: string;
  name: string;
  badge: string;
  description: string;
  monthly_price: number;
  annual_price: number;
  max_members: number;
  storage_mb: number;
  highlight?: boolean;
  is_active: boolean;
  features: string[];
}

export interface IssuedInviteCode {
  code: string;
  issued_at: string;
  expires_at: string;
}

export interface RoomMeta {
  slug: string;
  name: string;
  brand_name: string;
  platform_handle?: string;
  invite_code: string;
  issued_invite_codes?: IssuedInviteCode[];
  custom_domain: string;
  status: "active" | "suspended";
  plan_id: string;
  billing_cycle: "monthly" | "annual";
  owner_email: string;
  owner_name: string;
  created_at: string;
  last_active_at: string;
  expires_at?: string;
  max_members_override?: number | null;
  storage_mb_override?: number | null;
  maintenance_mode?: boolean;
  maintenance_message?: string;
  telemetry: {
    req_24h: number;
    errors_4xx: number;
    errors_5xx: number;
    last_request_at: string;
  };
}

export interface PlatformAnnouncement {
  id: string;
  title: string;
  message: string;
  severity: "info" | "warning" | "maintenance";
  target_scope: "all" | "selected" | "rooms";
  target_slugs: string[];
  is_active: boolean;
  created_by: string;
  created_at: string;
  expires_at?: string | null;
}

export interface GlobalMaintenanceConfig {
  enabled: boolean;
  message: string;
  updated_at?: string;
  updated_by?: string;
}

export interface PlatformAdPlacement {
  id: string;
  placement: "beranda_sidebar";
  title: string;
  caption: string;
  sponsor_label: string;
  cta_label: string;
  cta_url: string;
  image_url: string;
  image_file_id?: string | null;
  aspect_ratio: "4:5";
  target_scope: "all" | "selected";
  target_slugs: string[];
  is_active: boolean;
  priority: number;
  expires_at?: string | null;
  clicks: number;
  created_by: string;
  created_at: string;
  updated_at?: string;
}

export interface PlatformAuditEntry {
  id: string;
  timestamp: string;
  actor_email: string;
  action: string;
  category: "auth" | "room" | "user" | "billing" | "security" | "broadcast" | "ads" | "system";
  target: string;
  detail: string;
}

export interface SaaSTransaction {
  id: string;
  invoice_no: string;
  room_slug: string;
  room_name: string;
  plan_id: string;
  plan_name: string;
  billing_cycle: "monthly" | "annual";
  amount: number;
  method: string;
  gateway_mode: "sandbox" | "live";
  gateway_provider: string;
  payer_email: string;
  status: "paid" | "pending" | "failed";
  created_at: string;
  paid_at?: string;
  snap_url?: string;
  va_number?: string;
}

export interface PaymentGatewayConfig {
  mode: "sandbox" | "live";
  live_provider: "midtrans" | "xendit";
  midtrans_is_production: boolean;
  enabled_channels: string[];
  updated_at: string;
}

export interface GovernancePolicies {
  enforce_free_quota: boolean;
  local_gateway_enabled: boolean;
  custom_domain_cname: boolean;
  firestore_backup_sync: boolean;
  security_anomaly_alert: boolean;
  soft_delete_grace: boolean;
}

export interface PlatformSnapshot {
  id: string;
  created_at: string;
  created_by: string;
  rooms_count: number;
  total_size_kb: number;
  note: string;
}

export const DEFAULT_SAAS_PLANS: SaaSPlan[] = [
  {
    id: "free_starter",
    name: "Free Starter",
    badge: "Gratis",
    description: "Paket dasar untuk tim kecil hingga 5 anggota.",
    monthly_price: 0,
    annual_price: 0,
    max_members: 5,
    storage_mb: 512,
    highlight: false,
    is_active: true,
    features: [
      "Maksimal 5 anggota tim aktif",
      "Chat, Grup Divisi, Beranda & Kanban Tugas",
      "Sinkronisasi Google Calendar & Google Drive",
      "Penyimpanan workspace 512 MB",
    ],
  },
  {
    id: "growth_team",
    name: "Growth Team",
    badge: "Populer",
    description: "Untuk tim berkembang yang membutuhkan kuota hingga 25 anggota.",
    monthly_price: 149000,
    annual_price: 1490000,
    max_members: 25,
    storage_mb: 5120,
    highlight: true,
    is_active: true,
    features: [
      "Hingga 25 anggota tim aktif",
      "Penyimpanan workspace 5 GB",
      "Undangan Email & Google Workspace Sync penuh",
      "Auto Backup harian & Log Audit lengkap",
    ],
  },
  {
    id: "business_pro",
    name: "Business Pro",
    badge: "Terbaik",
    description: "Untuk perusahaan menengah hingga 100 karyawan aktif.",
    monthly_price: 399000,
    annual_price: 3990000,
    max_members: 100,
    storage_mb: 20480,
    highlight: false,
    is_active: true,
    features: [
      "Hingga 100 anggota tim aktif",
      "Penyimpanan workspace 20 GB",
      "Custom Domain Perusahaan (CNAME)",
      "Laporan Mingguan Email & Priority Support",
    ],
  },
  {
    id: "enterprise_scale",
    name: "Enterprise Scale",
    badge: "Enterprise",
    description: "Skala organisasi besar dengan kuota hingga 500 anggota.",
    monthly_price: 999000,
    annual_price: 9990000,
    max_members: 500,
    storage_mb: 102400,
    highlight: false,
    is_active: true,
    features: [
      "Hingga 500 anggota tim aktif",
      "Penyimpanan workspace 100 GB",
      "Custom Domain & Kontrol Kebijakan Penuh",
      "Dedicated Backup & Pemulihan Instan",
    ],
  },
];

export const roomAls = new AsyncLocalStorage<{ slug: string; db: Record<string, any> }>();

export function slugifyRoom(raw: string): string {
  return (
    String(raw || "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, "")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-+|-+$/g, "") || "workspace-baru"
  );
}

export function normalizePlatformHandle(raw: unknown): string {
  const cleaned = String(raw || "")
    .trim()
    .replace(/\s+/g, "")
    .replace(/^@+/, "")
    .replace(/[^a-zA-Z0-9._-]/g, "")
    .slice(0, 39);
  return cleaned ? `@${cleaned}` : "@aslispace";
}

export function validatePlatformHandle(raw: unknown): { ok: boolean; handle: string; error?: string } {
  const trimmed = String(raw || "").trim();
  if (!trimmed) {
    return { ok: false, handle: "@aslispace", error: "Handle platform tidak boleh kosong." };
  }
  if (/\s/.test(trimmed)) {
    return { ok: false, handle: "", error: "Handle platform tidak boleh mengandung spasi." };
  }
  const stripped = trimmed.replace(/^@+/, "");
  if (!/^[a-zA-Z0-9._-]{2,39}$/.test(stripped)) {
    return {
      ok: false,
      handle: "",
      error: "Handle platform harus 2–39 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).",
    };
  }
  return { ok: true, handle: `@${stripped}` };
}

export function syncWorkspaceIdentityRecord(
  ws: Record<string, any> | null | undefined,
  fallbackBrand = "ASLI",
  fallbackHandle = "@aslispace"
): { name: string; brand_name: string; platform_handle: string } {
  const target = ws && typeof ws === "object" ? ws : {};
  const rawBrand = String(target.brand_name || "").trim();
  const rawName = String(target.name || "").trim();
  const isPlaceholderOrHandle = (v: string) =>
    !v ||
    v.startsWith("@") ||
    /^aslispace$/i.test(v) ||
    /\bcircle\b|circleos|\basli\s*workspace\b/i.test(v);

  let resolvedName = rawBrand;
  if (isPlaceholderOrHandle(resolvedName)) {
    resolvedName = !isPlaceholderOrHandle(rawName) ? rawName : fallbackBrand;
  } else if (!isPlaceholderOrHandle(rawName) && rawName !== resolvedName && /^asli$/i.test(resolvedName)) {
    resolvedName = rawName;
  }
  if (!resolvedName || resolvedName.startsWith("@")) {
    resolvedName = fallbackBrand || "ASLI";
  }
  const resolvedHandle = normalizePlatformHandle(target.platform_handle || fallbackHandle);
  if (ws && typeof ws === "object") {
    ws.app_name = "aslispace";
    ws.brand_name = resolvedName;
    ws.name = resolvedName;
    ws.platform_handle = resolvedHandle;
  }
  return { name: resolvedName, brand_name: resolvedName, platform_handle: resolvedHandle };
}

export function validateCustomInviteCode(raw: string): { ok: boolean; code: string; error?: string } {
  const trimmed = String(raw || "").trim();
  if (!trimmed) {
    return { ok: false, code: "", error: "Kode undangan room wajib diisi." };
  }
  if (/\s/.test(trimmed)) {
    return { ok: false, code: "", error: "Kode undangan room tidak boleh mengandung spasi." };
  }
  const code = trimmed.toUpperCase();
  if (code.length < 9) {
    return { ok: false, code, error: "Kode undangan room minimal 9 karakter." };
  }
  if (code.length > 32) {
    return { ok: false, code, error: "Kode undangan room maksimal 32 karakter." };
  }
  if (!/[0-9]/.test(code)) {
    return { ok: false, code, error: "Kode undangan room wajib mengandung minimal 1 angka (0-9)." };
  }
  if (!/[^A-Z0-9]/.test(code)) {
    return { ok: false, code, error: "Kode undangan room wajib mengandung minimal 1 simbol (cth: -, #, @, !, _)." };
  }
  return { ok: true, code };
}

export function generateInviteCode(slug: string, existingCodes?: Set<string>): string {
  const prefix =
    slug
      .replace(/[^a-z0-9]/gi, "")
      .toUpperCase()
      .slice(0, 4)
      .padEnd(4, "X") || "ROOM";
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const digits = "23456789";
  const symbols = ["#", "@", "!", "*"];
  for (let attempt = 0; attempt < 30; attempt++) {
    const b = crypto.randomBytes(6);
    const part = `${letters[b[0] % letters.length]}${digits[b[1] % digits.length]}${letters[b[2] % letters.length]}${digits[b[3] % digits.length]}`;
    const sym = symbols[b[4] % symbols.length];
    const tail = `${digits[b[5] % digits.length]}${(b[0] + b[3]) % 10}`;
    const candidate = `${prefix}-${part}${sym}${tail}`;
    if (!existingCodes || !existingCodes.has(candidate)) {
      return candidate;
    }
  }
  const fallback = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${fallback}#9`;
}

export function createScopedDbProxy(defaultDb: Record<string, any>): Record<string, any> {
  return new Proxy(defaultDb, {
    get(_target, prop) {
      const store = roomAls.getStore();
      const target = store?.db || defaultDb;
      const val = Reflect.get(target, prop);
      return typeof val === "function" ? val.bind(target) : val;
    },
    set(_target, prop, value) {
      const store = roomAls.getStore();
      const target = store?.db || defaultDb;
      return Reflect.set(target, prop, value);
    },
    deleteProperty(_target, prop) {
      const store = roomAls.getStore();
      const target = store?.db || defaultDb;
      return Reflect.deleteProperty(target, prop);
    },
    ownKeys() {
      const store = roomAls.getStore();
      const target = store?.db || defaultDb;
      return Reflect.ownKeys(target);
    },
    getOwnPropertyDescriptor(_target, prop) {
      const store = roomAls.getStore();
      const target = store?.db || defaultDb;
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
    has(_target, prop) {
      const store = roomAls.getStore();
      const target = store?.db || defaultDb;
      return Reflect.has(target, prop);
    },
  });
}

export function createFreshRoomDb(params: {
  slug: string;
  workspaceName: string;
  tagline?: string;
  description?: string;
  orgLevels?: string[];
  divisions?: string[];
  logoFileId?: string | null;
  faviconFileId?: string | null;
  loginImageFileId?: string | null;
  allowedDomains?: string[];
  autoJoinDomain?: boolean;
  requireApproval?: boolean;
  superAdminName: string;
  superAdminEmail: string;
  superAdminPicture?: string;
}): Record<string, any> {
  const cleanDivisions = Array.isArray(params.divisions)
    ? Array.from(new Set(params.divisions.map((d) => String(d || "").trim()).filter(Boolean)))
    : [];
  const cleanLevels =
    Array.isArray(params.orgLevels) && params.orgLevels.length > 0
      ? Array.from(new Set(params.orgLevels.map((l) => String(l || "").trim()).filter(Boolean)))
      : ["Executive", "Division", "Department", "Team"];
  const nowIso = new Date().toISOString();
  const cleanAdminEmail = params.superAdminEmail.toLowerCase().trim();
  const adminDomain = cleanAdminEmail.split("@")[1] || "";
  const allowedDomains =
    Array.isArray(params.allowedDomains) && params.allowedDomains.length > 0
      ? params.allowedDomains
      : adminDomain && !["gmail.com", "googlemail.com"].includes(adminDomain)
      ? [adminDomain]
      : [];

  const boardPalette = ["#10B981", "#F59E0B", "#06B6D4", "#14B8A6", "#6366F1", "#F97316", "#EC4899"];
  const boards = cleanDivisions.map((d, idx) => {
    const slug = d.toLowerCase().replace(/[^a-z0-9]+/g, "_");
    const isSales = slug === "sales";
    return {
      id: isSales ? "board_sales_pipeline" : `brd_div_${slug}`,
      name: isSales ? "Sales Pipeline" : d,
      department: d,
      color: isSales ? "#FF5364" : boardPalette[idx % boardPalette.length],
      board_type: "department",
      is_collaborative: false,
      ...(isSales ? { system_key: "sales_pipeline", is_protected: true } : {}),
      invited_member_ids: [],
      member_ids: [],
    };
  });

  const orgUnits = cleanDivisions.map((d, idx) => ({
    id: `unit_${d.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
    name: d,
    division: d,
    description: "",
    level: idx === 0 ? (cleanLevels[0] || "Executive") : (cleanLevels[1] || "Division"),
    parent_id: idx === 0 ? null : `unit_${cleanDivisions[0].toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
    head_id: null,
    color: boardPalette[idx % boardPalette.length],
    order: idx,
  }));

  const adminUserId = `user_sa_${crypto.createHash("sha1").update(`${params.slug}:${cleanAdminEmail}`).digest("hex").slice(0, 10)}`;
  const botId = "user_circle_assistant";
  const avatarUrl =
    params.superAdminPicture ||
    `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(params.superAdminName)}&backgroundColor=FF5364`;

  return {
    files: {},
    meetings: [],
    org_aligned_v2: true,
    org_aligned_v3: true,
    workspace: {
      id: `ws_${params.slug}`,
      slug: params.slug,
      app_name: "aslispace",
      platform_handle: "@aslispace",
      name: params.workspaceName,
      brand_name: params.workspaceName,
      assistant_name: "Asli",
      tagline: params.tagline || "Enterprise Collaboration & Management",
      description: params.description || "",
      logo_file_id: params.logoFileId || "default_workspace_logo",
      favicon_file_id: params.faviconFileId || params.logoFileId || "default_workspace_logo",
      login_image_file_id: params.loginImageFileId || "default_login_bg",
      theme: {
        button: "pill",
        radius: 14,
        light: { chatBubbleMine: "#0B7F52", chatBubbleOther: "#FFFFFF" },
        dark: { chatBubbleMine: "#0B7F52", chatBubbleOther: "#132E25" },
      },
      task_statuses: ["todo", "in_progress", "in_review", "done"],
      division_task_statuses: {},
      task_fields: [],
      org_levels: cleanLevels,
      divisions: cleanDivisions,
      item_types: [],
      checkpoint_templates: [],
      instagram_accounts: [],
      allowed_domains: allowedDomains,
      auto_join_domain: params.autoJoinDomain !== false,
      require_approval: params.requireApproval !== false,
      hr_enabled: true,
      sales_enabled: true,
      marketing_enabled: true,
      studio_enabled: true,
      games_enabled: true,
      marketplace_enabled: true,
      asli_assistant_enabled: true,
      onboarding_setup_completed: false,
      marketplace_seeded: true,
      marketplace_config: {
        store_name: `${params.workspaceName} Market`,
      },
      sales_pipeline_seeded: true,
      sales_pipeline_seeded_v2: true,
      subscription: {
        plan_id: "free_starter",
        plan: "free_starter",
        billing_cycle: "monthly",
        updated_at: nowIso,
      },
    },
    users: [
      {
        user_id: adminUserId,
        email: cleanAdminEmail,
        name: params.superAdminName,
        role: "super_admin",
        job_title: "Super Admin",
        department: cleanDivisions[0] || "",
        org_unit_id: orgUnits[0]?.id || null,
        auth_provider: "google",
        onboarding_completed: true,
        join_date: nowIso.slice(0, 10),
        token_version: 1,
        online: true,
        is_demo: false,
        status: "active",
        avatar: avatarUrl,
        picture: avatarUrl,
      },
      {
        user_id: botId,
        email: `asli-bot@${params.slug}.local`,
        name: "Asli",
        role: "assistant",
        job_title: "Workspace AI Assistant",
        department: "System",
        online: true,
        is_demo: false,
        is_bot: true,
        status: "active",
        avatar: "https://api.dicebear.com/7.x/bottts/svg?seed=aslispace&backgroundColor=FF5364",
        picture: "https://api.dicebear.com/7.x/bottts/svg?seed=aslispace&backgroundColor=FF5364",
      },
    ],
    labels: [],
    notifications: [],
    tasks: [],
    projects: [],
    boards,
    conversations: [],
    groups: [],
    messages: [],
    posts: [],
    org_units: orgUnits,
    activity: [],
    reminders: [],
    polls: [],
    task_automations: [],
    audit_logs: [],
    invitations: [],
    drive_shortcuts: [],
    prefs: {},
    marketplace_listings: [],
    marketplace_orders: [],
    marketplace_reviews: [],
    marketplace_vouchers: [],
    marketplace_carts: {},
    marketplace_wishlists: {},
    marketplace_webhook_logs: [],
    sales_deals: [],
    sales_reminder_logs: [],
    hr_candidates: [],
    hr_offerings: [],
    hr_leave_records: [],
    hr_contract_reminders: [],
    circle_notes: [],
    employee_archives: [],
    access_requests: [],
    password_reset_secrets: {},
    deleted_user_ids: [],
    deleted_user_emails: [],
    deleted_user_profiles: {},
    deleted_task_ids: [],
    deleted_entity_ids: [],
    deleted_marketplace_listing_ids: [],
    revision: 1,
    last_mutated_at: nowIso,
  };
}

export interface SaaSPersistenceHandlers {
  onSavePlatformState?: (snapshot: Record<string, any>, revision: number) => void | Promise<void>;
  onSaveRoomDb?: (slug: string, roomDb: Record<string, any>, immediate: boolean) => void | Promise<void>;
  onDeleteRoomDb?: (slug: string) => void | Promise<void>;
}

export class SaaSPlatformManager {
  rootDir: string;
  masterKey: Buffer;
  platformStateFile: string;
  platformStateTmpFile: string;
  defaultDb: Record<string, any>;
  roomDbs = new Map<string, Record<string, any>>();
  roomSaveTimers = new Map<string, ReturnType<typeof setTimeout>>();
  platformRevision = 1;
  hadExistingLocalStateOnBoot = false;
  private isHydratingFromRemote = false;
  private persistenceHandlers: SaaSPersistenceHandlers = {};

  roomsMeta: Record<string, RoomMeta> = {};
  plans: SaaSPlan[] = JSON.parse(JSON.stringify(DEFAULT_SAAS_PLANS));
  gatewayConfig: PaymentGatewayConfig = {
    mode: "sandbox",
    live_provider: process.env.PAYMENT_GATEWAY_PROVIDER === "xendit" ? "xendit" : "midtrans",
    midtrans_is_production: process.env.MIDTRANS_IS_PRODUCTION === "true",
    enabled_channels: ["qris", "va_bca", "va_mandiri", "va_bni", "va_bri", "gopay", "ovo", "dana"],
    updated_at: new Date().toISOString(),
  };
  transactions: SaaSTransaction[] = [];
  governance: GovernancePolicies = {
    enforce_free_quota: true,
    local_gateway_enabled: true,
    custom_domain_cname: true,
    firestore_backup_sync: true,
    security_anomaly_alert: true,
    soft_delete_grace: true,
  };
  platformOwners: Array<{
    email: string;
    name: string;
    role: "superpower_admin";
    token_version?: number;
    job_title?: string;
    phone?: string;
    updated_at?: string;
    last_login_at?: string;
  }> = [
    {
      email: "saeful.rohman@asliri.id",
      name: "Saeful Rohman",
      role: "superpower_admin",
      job_title: "Superpower Platform Owner",
      token_version: 1,
    },
    {
      email: "bangepunk09@gmail.com",
      name: "Bang Epunk",
      role: "superpower_admin",
      job_title: "Superpower Platform Owner",
      token_version: 1,
    },
  ];
  ownerMigrationV2Applied = false;
  announcements: PlatformAnnouncement[] = [];
  adPlacements: PlatformAdPlacement[] = [];
  adsMockupSeeded = false;
  maintenanceConfig: GlobalMaintenanceConfig = {
    enabled: false,
    message: "Sistem sedang menjalani pemeliharaan terjadwal. Beberapa fitur penulisan data sementara dibatasi.",
  };
  loginBranding: PlatformLoginBranding = { ...DEFAULT_PLATFORM_LOGIN_BRANDING };
  platformCopywriting: Record<string, string> = {};
  auditLogs: PlatformAuditEntry[] = [];
  snapshots: PlatformSnapshot[] = [];
  minuteTelemetryBuckets = new Map<number, { requests: number; errors_4xx: number; errors_5xx: number; online_users: number }>();
  hourTelemetryBuckets = new Map<number, { requests: number; errors_4xx: number; errors_5xx: number; online_users: number }>();
  private roomStorageCache = new Map<string, { mb: number; revision: number; computedAt: number }>();

  constructor(rootDir: string, masterKey: Buffer, defaultDb: Record<string, any>) {
    this.rootDir = rootDir;
    this.masterKey = masterKey;
    this.defaultDb = defaultDb;
    this.platformStateFile = path.join(rootDir, ".circle_platform_state.json");
    this.platformStateTmpFile = path.join(rootDir, ".circle_platform_state.tmp.json");
    this.hadExistingLocalStateOnBoot = fs.existsSync(this.platformStateFile);
    this.roomDbs.set(DEFAULT_ROOM_SLUG, defaultDb);
    this.loadPlatformState();
    const migrated = this.applyGoogleOnlyOwnerMigrationIfNeeded();
    const seededAds = this.ensureDefaultAdMockupSeeded();
    this.ensureDefaultRoomSeed();
    if (!fs.existsSync(this.platformStateFile) || migrated || seededAds) {
      this.savePlatformState();
    }
  }

  private ensureDefaultAdMockupSeeded(): boolean {
    if (this.adsMockupSeeded || this.adPlacements.length > 0) {
      let changed = false;
      if (!this.adsMockupSeeded) {
        this.adsMockupSeeded = true;
        changed = true;
      }
      // Upgrade initial system-seeded mockup label & default CTA URL
      const defaultMock = this.adPlacements.find(
        (ad) => ad && ad.id === "ad_beranda_mockup_1" && ad.created_by === "system"
      );
      if (defaultMock) {
        if (defaultMock.sponsor_label === "Sponsored") {
          defaultMock.sponsor_label = "Sorotan";
          changed = true;
        }
        if (!defaultMock.cta_url || defaultMock.cta_url === "https://asliworkspace.tech") {
          defaultMock.cta_url = "https://aslispace.tech";
          defaultMock.cta_label = defaultMock.cta_label || "Pelajari Selengkapnya";
          changed = true;
        }
      }
      return changed;
    }
    this.adPlacements = [
      {
        id: "ad_beranda_mockup_1",
        placement: "beranda_sidebar",
        title: "Kolaborasi Tim Lebih Terarah",
        caption:
          "Ruang placement vertikal 4:5 tepat di bawah Topik & Diskusi Hangat. Superpower Admin dapat mengganti visual (JPG, PNG, WebP, GIF), caption, tombol CTA, serta target room kapan saja melalui Platform Owner Console.",
        sponsor_label: "Sorotan",
        cta_label: "Pelajari Selengkapnya",
        cta_url: "https://aslispace.tech",
        image_url: "__default_mockup__",
        image_file_id: null,
        aspect_ratio: "4:5",
        target_scope: "all",
        target_slugs: [],
        is_active: true,
        priority: 10,
        expires_at: null,
        clicks: 0,
        created_by: "system",
        created_at: new Date().toISOString(),
      },
    ];
    this.adsMockupSeeded = true;
    return true;
  }

  private sanitizeOwnersListInPlace() {
    const seen = new Set<string>();
    const cleaned: typeof this.platformOwners = [];
    for (const raw of this.platformOwners || []) {
      const email = String(raw?.email || "").toLowerCase().trim();
      if (!email || !email.includes("@")) continue;
      if (email === LEGACY_REMOVED_OWNER_EMAIL) continue;
      if (seen.has(email)) continue;
      seen.add(email);
      cleaned.push({
        email,
        name: String(raw?.name || email.split("@")[0]).trim() || "Platform Owner",
        role: "superpower_admin",
        token_version: Number(raw?.token_version || 1),
        job_title: raw?.job_title || "Superpower Platform Owner",
        phone: raw?.phone || "",
        updated_at: raw?.updated_at,
        last_login_at: raw?.last_login_at,
      });
    }
    this.platformOwners = cleaned;
  }

  private applyGoogleOnlyOwnerMigrationIfNeeded(): boolean {
    let changed = false;
    const hadPasswordHash = (this.platformOwners || []).some((o: any) => Boolean(o?.password_hash));
    const hadLegacyRoot = (this.platformOwners || []).some(
      (o) => String(o?.email || "").toLowerCase().trim() === LEGACY_REMOVED_OWNER_EMAIL
    );
    this.sanitizeOwnersListInPlace();
    if (hadPasswordHash || hadLegacyRoot) changed = true;

    if (!this.ownerMigrationV2Applied) {
      // Remove legacy seeded defaults that were replaced by the requested owners
      const legacySeedsToDrop = new Set([
        LEGACY_REMOVED_OWNER_EMAIL,
        "be.creativestudio21@gmail.com",
        "saeful@asliri.id",
      ]);
      const filtered = this.platformOwners.filter(
        (o) => !legacySeedsToDrop.has(o.email.toLowerCase().trim())
      );
      this.platformOwners = filtered;
      for (const reqOwner of INITIAL_PLATFORM_OWNER_EMAILS) {
        if (!this.platformOwners.some((o) => o.email.toLowerCase().trim() === reqOwner.email)) {
          this.platformOwners.push({
            email: reqOwner.email,
            name: reqOwner.name,
            role: "superpower_admin",
            job_title: "Superpower Platform Owner",
            token_version: 1,
            updated_at: new Date().toISOString(),
          });
        }
      }
      this.ownerMigrationV2Applied = true;
      changed = true;
    }

    if (this.platformOwners.length === 0) {
      this.platformOwners = INITIAL_PLATFORM_OWNER_EMAILS.map((reqOwner) => ({
        email: reqOwner.email,
        name: reqOwner.name,
        role: "superpower_admin",
        job_title: "Superpower Platform Owner",
        token_version: 1,
      }));
      changed = true;
    }
    return changed;
  }

  recordAudit(entry: Omit<PlatformAuditEntry, "id" | "timestamp">) {
    const item: PlatformAuditEntry = {
      id: `aud_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      timestamp: new Date().toISOString(),
      actor_email: String(entry.actor_email || "system").toLowerCase().trim(),
      action: String(entry.action || "UNKNOWN").trim(),
      category: entry.category || "system",
      target: String(entry.target || "-").slice(0, 140),
      detail: String(entry.detail || "").slice(0, 400),
    };
    this.auditLogs.unshift(item);
    if (this.auditLogs.length > 500) {
      this.auditLogs = this.auditLogs.slice(0, 500);
    }
    return item;
  }

  setPersistenceHandlers(handlers: SaaSPersistenceHandlers) {
    this.persistenceHandlers = handlers || {};
  }

  exportPlatformStateSnapshot(): Record<string, any> {
    return {
      roomsMeta: this.roomsMeta,
      plans: this.plans,
      gatewayConfig: this.gatewayConfig,
      transactions: this.transactions,
      governance: this.governance,
      platformOwners: this.platformOwners,
      ownerMigrationV2Applied: this.ownerMigrationV2Applied,
      announcements: this.announcements,
      adPlacements: this.adPlacements,
      adsMockupSeeded: this.adsMockupSeeded,
      maintenanceConfig: this.maintenanceConfig,
      loginBranding: this.loginBranding,
      platformCopywriting: this.platformCopywriting,
      auditLogs: this.auditLogs.slice(0, 500),
      snapshots: this.snapshots,
      platformRevision: this.platformRevision,
    };
  }

  getPlatformCopywriting(): Record<string, string> {
    const out: Record<string, string> = {};
    if (this.platformCopywriting && typeof this.platformCopywriting === "object") {
      for (const [k, v] of Object.entries(this.platformCopywriting)) {
        if (typeof v === "string" && v.trim().length > 0) {
          out[String(k).trim()] = v;
        }
      }
    }
    return out;
  }

  setPlatformCopywriting(raw: unknown): Record<string, string> {
    const out: Record<string, string> = {};
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
        const cleanKey = String(k || "").trim();
        if (!cleanKey || cleanKey.length > 120) continue;
        if (typeof v === "string" && v.trim().length > 0) {
          out[cleanKey] = v.slice(0, 4000);
        }
      }
    }
    this.platformCopywriting = out;
    return out;
  }

  getPublicLoginBranding() {
    const clean = normalizePlatformLoginBranding(this.loginBranding);
    return {
      logo_url: clean.logo_url,
      favicon_url: clean.favicon_url,
      hero_image_url: clean.hero_image_url,
      wrapped_banner_url: clean.wrapped_banner_url,
      asli_studio_banner_eyebrow: clean.asli_studio_banner_eyebrow,
      asli_studio_banner_title: clean.asli_studio_banner_title,
      asli_studio_banner_subtitle: clean.asli_studio_banner_subtitle,
      asli_studio_banner_url: clean.asli_studio_banner_url,
      game_hub_title: clean.game_hub_title,
      game_name: clean.game_name,
      game_brand_prefix: clean.game_brand_prefix,
      game_brand_accent: clean.game_brand_accent,
      game_description: clean.game_description,
      game_cover_url: clean.game_cover_url,
      game_logo_url: clean.game_logo_url,
      game_mascot_url: clean.game_mascot_url,
      game_planet_url: clean.game_planet_url,
      game_join_base_url: clean.game_join_base_url,
      game_join_path: clean.game_join_path,
      heading: clean.heading,
      subtitle: clean.subtitle,
      footer_note: clean.footer_note,
      theme_transition_mode: clean.theme_transition_mode,
      theme_transition_duration: clean.theme_transition_duration,
      theme_transition_duration_ms: clean.theme_transition_duration_ms,
    };
  }

  exportNonDefaultRooms(): Array<{ slug: string; db: Record<string, any> }> {
    const out: Array<{ slug: string; db: Record<string, any> }> = [];
    for (const [slug, rdb] of this.roomDbs.entries()) {
      if (slug && slug !== DEFAULT_ROOM_SLUG && rdb && typeof rdb === "object") {
        out.push({ slug, db: rdb });
      }
    }
    return out;
  }

  hasCustomStateWorthSeeding(): boolean {
    if (this.hadExistingLocalStateOnBoot) return true;
    if (Object.keys(this.roomsMeta).some((s) => s !== DEFAULT_ROOM_SLUG)) return true;
    if (this.exportNonDefaultRooms().length > 0) return true;
    if (
      this.transactions.length > 0 ||
      this.snapshots.length > 0 ||
      this.announcements.length > 0 ||
      this.adPlacements.length > 0 ||
      this.auditLogs.length > 0 ||
      Object.keys(this.platformCopywriting || {}).length > 0
    )
      return true;
    return false;
  }

  applyHydratedPlatformState(
    parsed: Record<string, any> | null,
    hydratedRooms: Record<string, Record<string, any>> = {},
    revision = 0
  ) {
    this.isHydratingFromRemote = true;
    try {
      if (parsed && typeof parsed === "object") {
        if (parsed.roomsMeta && typeof parsed.roomsMeta === "object") {
          this.roomsMeta = parsed.roomsMeta;
          // Drop any stale non-default rooms from RAM not present in authoritative Postgres roomsMeta
          for (const existingSlug of Array.from(this.roomDbs.keys())) {
            if (existingSlug !== DEFAULT_ROOM_SLUG && !this.roomsMeta[existingSlug] && !hydratedRooms[existingSlug]) {
              this.roomDbs.delete(existingSlug);
            }
          }
        }
        if (Array.isArray(parsed.plans) && parsed.plans.length > 0) {
          this.plans = parsed.plans;
        }
        if (parsed.gatewayConfig && typeof parsed.gatewayConfig === "object") {
          this.gatewayConfig = { ...this.gatewayConfig, ...parsed.gatewayConfig };
        }
        if (Array.isArray(parsed.transactions)) {
          this.transactions = parsed.transactions;
        }
        if (parsed.governance && typeof parsed.governance === "object") {
          this.governance = { ...this.governance, ...parsed.governance };
        }
        if (typeof parsed.ownerMigrationV2Applied === "boolean") {
          this.ownerMigrationV2Applied = parsed.ownerMigrationV2Applied;
        }
        if (Array.isArray(parsed.platformOwners) && parsed.platformOwners.length > 0) {
          this.platformOwners = parsed.platformOwners;
        }
        if (Array.isArray(parsed.announcements)) {
          this.announcements = parsed.announcements;
        }
        if (typeof parsed.adsMockupSeeded === "boolean") {
          this.adsMockupSeeded = parsed.adsMockupSeeded;
        }
        if (Array.isArray(parsed.adPlacements)) {
          this.adPlacements = parsed.adPlacements;
        }
        if (parsed.maintenanceConfig && typeof parsed.maintenanceConfig === "object") {
          this.maintenanceConfig = {
            enabled: Boolean(parsed.maintenanceConfig.enabled),
            message: String(parsed.maintenanceConfig.message || this.maintenanceConfig.message),
            updated_at: parsed.maintenanceConfig.updated_at,
            updated_by: parsed.maintenanceConfig.updated_by,
          };
        }
        if (parsed.loginBranding && typeof parsed.loginBranding === "object") {
          this.loginBranding = normalizePlatformLoginBranding(parsed.loginBranding);
        }
        if (parsed.platformCopywriting && typeof parsed.platformCopywriting === "object") {
          this.setPlatformCopywriting(parsed.platformCopywriting);
        }
        if (Array.isArray(parsed.auditLogs)) {
          this.auditLogs = parsed.auditLogs.slice(0, 500);
        }
        if (Array.isArray(parsed.snapshots)) {
          this.snapshots = parsed.snapshots;
        }
      }
      this.applyGoogleOnlyOwnerMigrationIfNeeded();
      this.ensureDefaultAdMockupSeeded();

      this.platformRevision = Math.max(
        this.platformRevision,
        Number(revision || parsed?.platformRevision || 1)
      );

      for (const [rawSlug, roomData] of Object.entries(hydratedRooms || {})) {
        const slug = slugifyRoom(rawSlug);
        if (!slug || slug === DEFAULT_ROOM_SLUG || !roomData || typeof roomData !== "object") continue;
        this.roomDbs.set(slug, roomData);
        if (!roomData.workspace || typeof roomData.workspace !== "object") {
          roomData.workspace = {};
        }
        const identity = syncWorkspaceIdentityRecord(
          roomData.workspace,
          this.roomsMeta[slug]?.brand_name || this.roomsMeta[slug]?.name || slug,
          this.roomsMeta[slug]?.platform_handle || "@aslispace"
        );
        if (!this.roomsMeta[slug]) {
          const admin =
            (roomData.users || []).find((u: any) => u?.role === "super_admin" && !u?.is_bot) ||
            (roomData.users || []).find((u: any) => !u?.is_bot);
          const nowIso = new Date().toISOString();
          this.roomsMeta[slug] = {
            slug,
            name: identity.name,
            brand_name: identity.brand_name,
            platform_handle: identity.platform_handle,
            invite_code: generateInviteCode(slug),
            custom_domain: "",
            status: "active",
            plan_id: roomData.workspace?.subscription?.plan_id || "free_starter",
            billing_cycle: roomData.workspace?.subscription?.billing_cycle || "monthly",
            owner_email: String(admin?.email || "saeful.rohman@asliri.id").toLowerCase(),
            owner_name: String(admin?.name || "Super Admin"),
            created_at: roomData.last_mutated_at || nowIso,
            last_active_at: roomData.last_mutated_at || nowIso,
            telemetry: { req_24h: 0, errors_4xx: 0, errors_5xx: 0, last_request_at: nowIso },
          };
        } else {
          this.roomsMeta[slug].name = identity.name;
          this.roomsMeta[slug].brand_name = identity.brand_name;
          this.roomsMeta[slug].platform_handle = identity.platform_handle;
        }
        decryptDbSensitiveInPlace(roomData, this.masterKey);
        try {
          const fp = this.roomDbFilePath(slug);
          const tmp = `${fp}.tmp`;
          const encryptedSnapshot = encryptDbSensitiveSnapshot(roomData, this.masterKey);
          fs.writeFileSync(tmp, JSON.stringify(encryptedSnapshot), "utf-8");
          fs.renameSync(tmp, fp);
        } catch {}
      }

      this.ensureDefaultRoomSeed();
      try {
        const payload = JSON.stringify(this.exportPlatformStateSnapshot());
        fs.writeFileSync(this.platformStateTmpFile, payload, "utf-8");
        fs.renameSync(this.platformStateTmpFile, this.platformStateFile);
      } catch {}
    } finally {
      this.isHydratingFromRemote = false;
    }
  }

  private roomDbFilePath(slug: string): string {
    const clean = slugifyRoom(slug);
    return path.join(this.rootDir, `.circle_room_${clean}.json`);
  }

  syncDefaultRoomFromDb() {
    this.ensureDefaultRoomSeed();
  }

  private ensureDefaultRoomSeed() {
    if (!this.defaultDb.workspace || typeof this.defaultDb.workspace !== "object") {
      this.defaultDb.workspace = {};
    }
    const existing = this.roomsMeta[DEFAULT_ROOM_SLUG];
    this.defaultDb.workspace.slug = DEFAULT_ROOM_SLUG;
    const identity = syncWorkspaceIdentityRecord(
      this.defaultDb.workspace,
      existing?.brand_name || "ASLI",
      existing?.platform_handle || this.defaultDb.workspace.platform_handle || "@aslispace"
    );
    if (!this.defaultDb.workspace.subscription) {
      this.defaultDb.workspace.subscription = {
        plan_id: "free_starter",
        plan: "free_starter",
        billing_cycle: "monthly",
        updated_at: new Date().toISOString(),
      };
    } else if (!this.defaultDb.workspace.subscription.plan_id) {
      this.defaultDb.workspace.subscription.plan_id =
        this.defaultDb.workspace.subscription.plan || "free_starter";
    }

    const nowIso = new Date().toISOString();
    const superAdmin = (this.defaultDb.users || []).find((u: any) => u?.role === "super_admin");
    this.roomsMeta[DEFAULT_ROOM_SLUG] = {
      slug: DEFAULT_ROOM_SLUG,
      name: identity.name,
      brand_name: identity.brand_name,
      platform_handle: identity.platform_handle,
      invite_code: existing?.invite_code || "ASLI-MAIN",
      custom_domain: existing?.custom_domain || "",
      status: existing?.status || "active",
      plan_id: this.defaultDb.workspace.subscription?.plan_id || existing?.plan_id || "free_starter",
      billing_cycle: this.defaultDb.workspace.subscription?.billing_cycle || existing?.billing_cycle || "monthly",
      owner_email: existing?.owner_email || superAdmin?.email || "saeful@asliri.id",
      owner_name: existing?.owner_name || superAdmin?.name || "Saeful",
      created_at: existing?.created_at || nowIso,
      last_active_at: existing?.last_active_at || nowIso,
      expires_at: this.defaultDb.workspace.subscription?.expires_at || existing?.expires_at,
      telemetry: existing?.telemetry || {
        req_24h: 0,
        errors_4xx: 0,
        errors_5xx: 0,
        last_request_at: nowIso,
      },
    };
  }

  private loadPlatformState() {
    try {
      if (fs.existsSync(this.platformStateFile)) {
        const raw = fs.readFileSync(this.platformStateFile, "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          if (parsed.roomsMeta && typeof parsed.roomsMeta === "object") {
            this.roomsMeta = parsed.roomsMeta;
          }
          if (Array.isArray(parsed.plans) && parsed.plans.length > 0) {
            this.plans = parsed.plans;
          }
          if (parsed.gatewayConfig && typeof parsed.gatewayConfig === "object") {
            this.gatewayConfig = { ...this.gatewayConfig, ...parsed.gatewayConfig };
          }
          if (Array.isArray(parsed.transactions)) {
            this.transactions = parsed.transactions;
          }
          if (parsed.governance && typeof parsed.governance === "object") {
            this.governance = { ...this.governance, ...parsed.governance };
          }
          if (typeof parsed.ownerMigrationV2Applied === "boolean") {
            this.ownerMigrationV2Applied = parsed.ownerMigrationV2Applied;
          }
          if (Array.isArray(parsed.platformOwners) && parsed.platformOwners.length > 0) {
            this.platformOwners = parsed.platformOwners;
          }
          if (Array.isArray(parsed.announcements)) {
            this.announcements = parsed.announcements;
          }
          if (typeof parsed.adsMockupSeeded === "boolean") {
            this.adsMockupSeeded = parsed.adsMockupSeeded;
          }
          if (Array.isArray(parsed.adPlacements)) {
            this.adPlacements = parsed.adPlacements;
          }
          if (parsed.maintenanceConfig && typeof parsed.maintenanceConfig === "object") {
            this.maintenanceConfig = {
              enabled: Boolean(parsed.maintenanceConfig.enabled),
              message: String(parsed.maintenanceConfig.message || this.maintenanceConfig.message),
              updated_at: parsed.maintenanceConfig.updated_at,
              updated_by: parsed.maintenanceConfig.updated_by,
            };
          }
          if (parsed.loginBranding && typeof parsed.loginBranding === "object") {
            this.loginBranding = normalizePlatformLoginBranding(parsed.loginBranding);
          }
          if (parsed.platformCopywriting && typeof parsed.platformCopywriting === "object") {
            this.setPlatformCopywriting(parsed.platformCopywriting);
          }
          if (Array.isArray(parsed.auditLogs)) {
            this.auditLogs = parsed.auditLogs.slice(0, 500);
          }
          if (Array.isArray(parsed.snapshots)) {
            this.snapshots = parsed.snapshots;
          }
        }
      }
    } catch (e) {
      console.warn("[SaaSPlatform] Failed loading platform state:", e);
    }

    // Load all registered non-default rooms from disk
    for (const slug of Object.keys(this.roomsMeta)) {
      if (slug === DEFAULT_ROOM_SLUG) continue;
      const fp = this.roomDbFilePath(slug);
      try {
        if (fs.existsSync(fp)) {
          const parsedRoom = JSON.parse(fs.readFileSync(fp, "utf-8"));
          if (parsedRoom && typeof parsedRoom === "object") {
            decryptDbSensitiveInPlace(parsedRoom, this.masterKey);
            if (!parsedRoom.workspace || typeof parsedRoom.workspace !== "object") {
              parsedRoom.workspace = {};
            }
            const identity = syncWorkspaceIdentityRecord(
              parsedRoom.workspace,
              this.roomsMeta[slug]?.brand_name || this.roomsMeta[slug]?.name || slug,
              this.roomsMeta[slug]?.platform_handle || "@aslispace"
            );
            this.roomsMeta[slug].name = identity.name;
            this.roomsMeta[slug].brand_name = identity.brand_name;
            this.roomsMeta[slug].platform_handle = identity.platform_handle;
            this.roomDbs.set(slug, parsedRoom);
          }
        }
      } catch (e) {
        console.warn(`[SaaSPlatform] Failed loading room ${slug}:`, e);
      }
    }

    // Also recover any orphaned .circle_room_<slug>.json files on disk not present in roomsMeta
    try {
      const files = fs.readdirSync(this.rootDir);
      for (const file of files) {
        if (!file.startsWith(".circle_room_") || !file.endsWith(".json") || file.endsWith(".tmp.json")) continue;
        const rawSlug = file.slice(".circle_room_".length, -".json".length);
        const slug = slugifyRoom(rawSlug);
        if (!slug || slug === DEFAULT_ROOM_SLUG || this.roomsMeta[slug]) continue;
        try {
          const parsedRoom = JSON.parse(fs.readFileSync(path.join(this.rootDir, file), "utf-8"));
          if (parsedRoom && typeof parsedRoom === "object") {
            decryptDbSensitiveInPlace(parsedRoom, this.masterKey);
            if (!parsedRoom.workspace || typeof parsedRoom.workspace !== "object") {
              parsedRoom.workspace = {};
            }
            const identity = syncWorkspaceIdentityRecord(parsedRoom.workspace, slug, "@aslispace");
            this.roomDbs.set(slug, parsedRoom);
            const admin = (parsedRoom.users || []).find((u: any) => u?.role === "super_admin" && !u?.is_bot) || (parsedRoom.users || []).find((u: any) => !u?.is_bot);
            const nowIso = new Date().toISOString();
            this.roomsMeta[slug] = {
              slug,
              name: identity.name,
              brand_name: identity.brand_name,
              platform_handle: identity.platform_handle,
              invite_code: generateInviteCode(slug),
              custom_domain: "",
              status: "active",
              plan_id: parsedRoom.workspace?.subscription?.plan_id || "free_starter",
              billing_cycle: parsedRoom.workspace?.subscription?.billing_cycle || "monthly",
              owner_email: String(admin?.email || "saeful.rohman@asliri.id").toLowerCase(),
              owner_name: String(admin?.name || "Super Admin"),
              created_at: parsedRoom.last_mutated_at || nowIso,
              last_active_at: parsedRoom.last_mutated_at || nowIso,
              telemetry: { req_24h: 0, errors_4xx: 0, errors_5xx: 0, last_request_at: nowIso },
            };
          }
        } catch (err) {
          console.warn(`[SaaSPlatform] Failed recovering orphaned room ${slug}:`, err);
        }
      }
    } catch {}
  }

  savePlatformState() {
    this.platformRevision += 1;
    const snapshot = this.exportPlatformStateSnapshot();
    try {
      const payload = JSON.stringify(snapshot);
      fs.writeFileSync(this.platformStateTmpFile, payload, "utf-8");
      fs.renameSync(this.platformStateTmpFile, this.platformStateFile);
    } catch (e) {
      console.warn("[SaaSPlatform] Failed saving platform state:", e);
    }
    if (!this.isHydratingFromRemote && this.persistenceHandlers.onSavePlatformState) {
      try {
        void this.persistenceHandlers.onSavePlatformState(snapshot, this.platformRevision);
      } catch {}
    }
  }

  deleteRoom(slug: string): boolean {
    const clean = slugifyRoom(slug);
    if (!clean || clean === DEFAULT_ROOM_SLUG || !this.roomsMeta[clean]) {
      return false;
    }
    const existingTimer = this.roomSaveTimers.get(clean);
    if (existingTimer) {
      clearTimeout(existingTimer);
      this.roomSaveTimers.delete(clean);
    }
    delete this.roomsMeta[clean];
    this.roomDbs.delete(clean);
    const roomFile = this.roomDbFilePath(clean);
    try {
      if (fs.existsSync(roomFile)) fs.unlinkSync(roomFile);
    } catch {}
    if (!this.isHydratingFromRemote && this.persistenceHandlers.onDeleteRoomDb) {
      try {
        void this.persistenceHandlers.onDeleteRoomDb(clean);
      } catch {}
    }
    this.savePlatformState();
    return true;
  }

  scheduleSaveRoomDb(slug: string, immediate = false) {
    const clean = slugifyRoom(slug);
    if (clean === DEFAULT_ROOM_SLUG) return;
    const roomDb = this.roomDbs.get(clean);
    if (!roomDb) return;

    const existingTimer = this.roomSaveTimers.get(clean);
    if (existingTimer) clearTimeout(existingTimer);

    const writeFn = () => {
      this.roomSaveTimers.delete(clean);
      try {
        const fp = this.roomDbFilePath(clean);
        const tmp = `${fp}.tmp`;
        const encryptedSnapshot = encryptDbSensitiveSnapshot(roomDb, this.masterKey);
        fs.writeFileSync(tmp, JSON.stringify(encryptedSnapshot), "utf-8");
        fs.renameSync(tmp, fp);
      } catch (e) {
        console.warn(`[SaaSPlatform] Failed saving room ${clean}:`, e);
      }
    };

    if (immediate) {
      writeFn();
    } else {
      this.roomSaveTimers.set(clean, setTimeout(writeFn, 250));
    }

    if (!this.isHydratingFromRemote && this.persistenceHandlers.onSaveRoomDb) {
      try {
        void this.persistenceHandlers.onSaveRoomDb(clean, roomDb, immediate);
      } catch {}
    }
  }

  hasRoom(rawSlug?: string | null): boolean {
    if (!rawSlug) return false;
    const clean = slugifyRoom(rawSlug);
    if (!clean) return false;
    return this.roomDbs.has(clean) || Boolean(this.roomsMeta[clean]);
  }

  resolveRoomSlug(rawSlug?: string | null): string {
    if (!rawSlug) return DEFAULT_ROOM_SLUG;
    const clean = slugifyRoom(rawSlug);
    if (this.roomDbs.has(clean) || this.roomsMeta[clean]) {
      return clean;
    }
    return DEFAULT_ROOM_SLUG;
  }

  private pruneIssuedInviteCodes(meta: RoomMeta): IssuedInviteCode[] {
    const nowMs = Date.now();
    const raw = Array.isArray(meta.issued_invite_codes) ? meta.issued_invite_codes : [];
    const valid = raw.filter((entry) => {
      if (!entry || typeof entry.code !== "string" || !entry.code.trim()) return false;
      const exp = new Date(entry.expires_at || 0).getTime();
      return !Number.isFinite(exp) || exp > nowMs;
    });
    meta.issued_invite_codes = valid.slice(-100);
    return meta.issued_invite_codes;
  }

  getAllInviteCodes(excludeSlug?: string): Set<string> {
    const codes = new Set<string>();
    const cleanExcl = excludeSlug ? slugifyRoom(excludeSlug) : "";
    for (const [slug, meta] of Object.entries(this.roomsMeta)) {
      if (cleanExcl && slug === cleanExcl) continue;
      const c = String(meta?.invite_code || "").trim().toUpperCase();
      if (c) codes.add(c);
      const issued = this.pruneIssuedInviteCodes(meta);
      for (const entry of issued) {
        const ic = String(entry.code || "").trim().toUpperCase();
        if (ic) codes.add(ic);
      }
    }
    return codes;
  }

  regenerateRoomInviteCode(slug: string): string | null {
    const clean = slugifyRoom(slug);
    const meta = this.roomsMeta[clean];
    if (!meta) return null;
    const existingCodes = this.getAllInviteCodes();
    const currentCode = String(meta.invite_code || "").trim().toUpperCase();
    if (currentCode) existingCodes.add(currentCode);
    const nextCode = generateInviteCode(clean, existingCodes);
    meta.invite_code = nextCode;
    this.savePlatformState();
    return nextCode;
  }

  rotateRoomInviteCodeOnCopy(
    slug: string,
    copiedCodeRaw?: string
  ): { copied_code: string; invite_code: string } | null {
    const clean = slugifyRoom(slug);
    const meta = this.roomsMeta[clean];
    if (!meta) return null;
    const issued = this.pruneIssuedInviteCodes(meta);
    const currentCode = String(meta.invite_code || "").trim().toUpperCase();
    const requestedCopied = String(copiedCodeRaw || "").trim().toUpperCase();
    const effectiveCopied = requestedCopied && requestedCopied === currentCode ? requestedCopied : currentCode;

    if (effectiveCopied) {
      const alreadyIssued = issued.some((e) => String(e.code || "").trim().toUpperCase() === effectiveCopied);
      if (!alreadyIssued) {
        const nowMs = Date.now();
        issued.push({
          code: effectiveCopied,
          issued_at: new Date(nowMs).toISOString(),
          expires_at: new Date(nowMs + 7 * 24 * 60 * 60 * 1000).toISOString(),
        });
        meta.issued_invite_codes = issued.slice(-100);
      }
    }

    const existingCodes = this.getAllInviteCodes();
    if (currentCode) existingCodes.add(currentCode);
    if (effectiveCopied) existingCodes.add(effectiveCopied);
    const nextCode = generateInviteCode(clean, existingCodes);
    meta.invite_code = nextCode;
    this.savePlatformState();
    return { copied_code: effectiveCopied, invite_code: nextCode };
  }

  consumeRoomInviteCode(slug: string, codeRaw: string): string | null {
    const clean = slugifyRoom(slug);
    const meta = this.roomsMeta[clean];
    if (!meta) return null;
    const targetCode = String(codeRaw || "").trim().toUpperCase();
    if (!targetCode) return meta.invite_code || null;

    const issued = this.pruneIssuedInviteCodes(meta);
    const beforeLen = issued.length;
    meta.issued_invite_codes = issued.filter(
      (entry) => String(entry.code || "").trim().toUpperCase() !== targetCode
    );
    let changed = meta.issued_invite_codes.length !== beforeLen;

    const currentCode = String(meta.invite_code || "").trim().toUpperCase();
    if (currentCode === targetCode) {
      const existingCodes = this.getAllInviteCodes();
      existingCodes.add(currentCode);
      meta.invite_code = generateInviteCode(clean, existingCodes);
      changed = true;
    }

    if (changed) {
      this.savePlatformState();
    }
    return meta.invite_code;
  }

  setCustomRoomInviteCode(slug: string, rawCode: string): { ok: boolean; invite_code?: string; error?: string } {
    const clean = slugifyRoom(slug);
    const meta = this.roomsMeta[clean];
    if (!meta) return { ok: false, error: "Room tidak ditemukan." };
    const check = validateCustomInviteCode(rawCode);
    if (!check.ok) return { ok: false, error: check.error };
    const conflict = Object.entries(this.roomsMeta).find(
      ([s, m]) => s !== clean && String(m?.invite_code || "").trim().toUpperCase() === check.code
    );
    if (conflict) {
      return { ok: false, error: `Kode undangan "${check.code}" sudah dipakai oleh workspace lain.` };
    }
    meta.invite_code = check.code;
    this.savePlatformState();
    return { ok: true, invite_code: check.code };
  }

  findAccountExistingRoom(
    rawEmail: string,
    excludeSlug?: string
  ): {
    slug: string;
    meta: RoomMeta;
    user_status: "active" | "pending";
    user_role: string;
  } | null {
    const cleanEmail = String(rawEmail || "").toLowerCase().trim();
    if (!cleanEmail || !cleanEmail.includes("@")) return null;
    const cleanExcl = excludeSlug ? slugifyRoom(excludeSlug) : "";

    // Check default room first, then newest rooms
    const slugs = Object.keys(this.roomsMeta).sort((a, b) => {
      if (a === DEFAULT_ROOM_SLUG) return -1;
      if (b === DEFAULT_ROOM_SLUG) return 1;
      return (
        new Date(this.roomsMeta[b]?.last_active_at || 0).getTime() -
        new Date(this.roomsMeta[a]?.last_active_at || 0).getTime()
      );
    });

    for (const slug of slugs) {
      if (cleanExcl && slug === cleanExcl) continue;
      const meta = this.roomsMeta[slug];
      if (!meta) continue;
      const rdb = this.getRoomDb(slug);
      const usersList = Array.isArray(rdb.users) ? rdb.users : [];
      const deletedEmails = new Set(
        (Array.isArray(rdb.deleted_user_emails) ? rdb.deleted_user_emails : [])
          .map((e: any) => String(e || "").toLowerCase().trim())
          .filter(Boolean)
      );
      const matchedUser = usersList.find(
        (u: any) =>
          u &&
          !u.is_bot &&
          u.role !== "assistant" &&
          String(u?.email || "").toLowerCase().trim() === cleanEmail
      );
      if (matchedUser) {
        if (matchedUser.status === "inactive" || matchedUser.status === "rejected") {
          continue;
        }
        return {
          slug,
          meta,
          user_status: matchedUser.status === "pending" ? "pending" : "active",
          user_role: String(matchedUser.role || "employee"),
        };
      }
      const isRoomOwner =
        !deletedEmails.has(cleanEmail) &&
        String(meta.owner_email || "").toLowerCase().trim() === cleanEmail;
      if (isRoomOwner) {
        return {
          slug,
          meta,
          user_status: "active",
          user_role: "super_admin",
        };
      }
    }
    return null;
  }

  findRoomByInviteCode(
    code?: string | null
  ): { slug: string; meta: RoomMeta; db: Record<string, any>; matched_via: "active" | "issued" } | null {
    const clean = String(code || "").trim().toUpperCase();
    if (!clean) return null;
    for (const [slug, meta] of Object.entries(this.roomsMeta)) {
      if (String(meta.invite_code || "").trim().toUpperCase() === clean) {
        return { slug, meta, db: this.getRoomDb(slug), matched_via: "active" };
      }
      const issued = this.pruneIssuedInviteCodes(meta);
      if (issued.some((entry) => String(entry.code || "").trim().toUpperCase() === clean)) {
        return { slug, meta, db: this.getRoomDb(slug), matched_via: "issued" };
      }
    }
    return null;
  }

  resolveRoomSlugFromHost(hostHeader?: string | null): string | null {
    const cleanHost = String(hostHeader || "").split(":")[0].toLowerCase().trim();
    if (!cleanHost) return null;
    for (const [slug, meta] of Object.entries(this.roomsMeta)) {
      if (meta.custom_domain && String(meta.custom_domain).toLowerCase().trim() === cleanHost) {
        return slug;
      }
    }
    return null;
  }

  getRoomDb(slug: string): Record<string, any> {
    const clean = slugifyRoom(slug);
    return this.roomDbs.get(clean) || this.defaultDb;
  }

  getRoomMeta(slug: string): RoomMeta {
    const clean = slugifyRoom(slug);
    if (this.roomsMeta[clean]) return this.roomsMeta[clean];
    return this.roomsMeta[DEFAULT_ROOM_SLUG];
  }

  private countAllOnlineUsers(): number {
    let total = 0;
    for (const slug of Object.keys(this.roomsMeta)) {
      const rdb = this.getRoomDb(slug);
      total += (rdb.users || []).filter((u: any) => u && !u.is_bot && u.role !== "assistant" && u.status === "active" && u.online).length;
    }
    return total;
  }

  recordTelemetry(slug: string, statusCode: number) {
    const meta = this.roomsMeta[slug];
    if (!meta) return;
    if (!meta.telemetry) {
      meta.telemetry = { req_24h: 0, errors_4xx: 0, errors_5xx: 0, last_request_at: new Date().toISOString() };
    }
    meta.telemetry.req_24h += 1;
    if (statusCode >= 400 && statusCode < 500) meta.telemetry.errors_4xx += 1;
    if (statusCode >= 500) meta.telemetry.errors_5xx += 1;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    meta.telemetry.last_request_at = nowIso;
    meta.last_active_at = nowIso;

    const onlineNow = this.countAllOnlineUsers();
    const minKey = Math.floor(nowMs / 60000);
    const minBucket = this.minuteTelemetryBuckets.get(minKey) || { requests: 0, errors_4xx: 0, errors_5xx: 0, online_users: onlineNow };
    minBucket.requests += 1;
    if (statusCode >= 400 && statusCode < 500) minBucket.errors_4xx += 1;
    if (statusCode >= 500) minBucket.errors_5xx += 1;
    minBucket.online_users = Math.max(minBucket.online_users, onlineNow);
    this.minuteTelemetryBuckets.set(minKey, minBucket);
    if (this.minuteTelemetryBuckets.size > 90) {
      const cutoff = minKey - 65;
      for (const k of this.minuteTelemetryBuckets.keys()) {
        if (k < cutoff) this.minuteTelemetryBuckets.delete(k);
      }
    }

    const hourKey = Math.floor(nowMs / 3600000);
    const hourBucket = this.hourTelemetryBuckets.get(hourKey) || { requests: 0, errors_4xx: 0, errors_5xx: 0, online_users: onlineNow };
    hourBucket.requests += 1;
    if (statusCode >= 400 && statusCode < 500) hourBucket.errors_4xx += 1;
    if (statusCode >= 500) hourBucket.errors_5xx += 1;
    hourBucket.online_users = Math.max(hourBucket.online_users, onlineNow);
    this.hourTelemetryBuckets.set(hourKey, hourBucket);
    if (this.hourTelemetryBuckets.size > 36) {
      const cutoffHr = hourKey - 28;
      for (const k of this.hourTelemetryBuckets.keys()) {
        if (k < cutoffHr) this.hourTelemetryBuckets.delete(k);
      }
    }
  }

  getPlanById(planId?: string): SaaSPlan {
    const found = this.plans.find((p) => p.id === planId);
    if (found) return found;
    return this.plans[0] || DEFAULT_SAAS_PLANS[0];
  }

  getRoomActiveMemberCount(slug: string): number {
    const rdb = this.getRoomDb(slug);
    return (rdb.users || []).filter(
      (u: any) => u && !u.is_bot && u.role !== "assistant" && u.status === "active"
    ).length;
  }

  getRoomStorageUsedMb(slug: string, force = false): number {
    const rdb = this.getRoomDb(slug);
    const curRev = Number(rdb?.revision || 0);
    const now = Date.now();
    const cached = this.roomStorageCache.get(slug);
    if (
      !force &&
      cached &&
      ((cached.revision === curRev && now - cached.computedAt < 60_000) ||
        now - cached.computedAt < 15_000)
    ) {
      return cached.mb;
    }
    try {
      const jsonBytes = Buffer.byteLength(JSON.stringify(rdb), "utf-8");
      let filesBytes = 0;
      if (rdb.files && typeof rdb.files === "object") {
        for (const f of Object.values(rdb.files) as any[]) {
          filesBytes += Number(f?.size || 0);
        }
      }
      const mb = Math.max(0.1, Number(((jsonBytes + filesBytes) / (1024 * 1024)).toFixed(1)));
      this.roomStorageCache.set(slug, { mb, revision: curRev, computedAt: now });
      return mb;
    } catch {
      return cached?.mb ?? 0.1;
    }
  }

  checkRoomMemberQuota(slug: string): { exceeded: boolean; current: number; max: number; plan: SaaSPlan } {
    const rdb = this.getRoomDb(slug);
    const meta = this.getRoomMeta(slug);
    const planId = rdb.workspace?.subscription?.plan_id || meta?.plan_id || "free_starter";
    const plan = this.getPlanById(planId);
    const overrideMax = Number(meta?.max_members_override || 0);
    const effectiveMax = overrideMax > 0 ? overrideMax : plan.max_members;
    const current = this.getRoomActiveMemberCount(slug);
    if (!this.governance.enforce_free_quota && plan.id === "free_starter" && overrideMax <= 0) {
      return { exceeded: false, current, max: effectiveMax, plan };
    }
    const exceeded = effectiveMax > 0 && current >= effectiveMax;
    return { exceeded, current, max: effectiveMax, plan };
  }

  isPlatformOwnerEmail(email: string): boolean {
    const clean = String(email || "").toLowerCase().trim();
    if (!clean) return false;
    return this.platformOwners.some((o) => o.email.toLowerCase().trim() === clean);
  }

  getOwnerRecord(email: string) {
    const clean = String(email || "").toLowerCase().trim();
    return this.platformOwners.find((o) => o.email.toLowerCase().trim() === clean) || null;
  }

  sanitizeOwnerProfile(owner: {
    email: string;
    name: string;
    role: "superpower_admin";
    token_version?: number;
    job_title?: string;
    phone?: string;
    updated_at?: string;
    last_login_at?: string;
  }) {
    return {
      email: owner.email,
      name: owner.name || "Platform Owner",
      role: owner.role || "superpower_admin",
      job_title: owner.job_title || "Superpower Platform Owner",
      phone: owner.phone || "",
      auth_mode: "google_oauth_only",
      token_version: Number(owner.token_version || 1),
      updated_at: owner.updated_at || null,
      last_login_at: owner.last_login_at || null,
    };
  }

  signOwnerToken(email: string, _name: string): string {
    const clean = String(email || "").toLowerCase().trim();
    const owner = this.getOwnerRecord(clean);
    const tv = Number(owner?.token_version || 1);
    if (owner) {
      owner.last_login_at = new Date().toISOString();
      this.savePlatformState();
    }
    return signSessionToken(
      `platform_owner_${clean}`,
      tv,
      this.masterKey,
      undefined,
      clean
    );
  }

  verifyOwnerToken(req: any) {
    const raw =
      String(req.headers?.["x-platform-owner-token"] || "").trim() ||
      String(req.headers?.["authorization"] || "").replace(/^Bearer\s+/i, "").trim();
    if (!raw) return null;
    const payload = verifySessionToken(raw, this.masterKey);
    if (!payload?.email) return null;
    const owner = this.getOwnerRecord(payload.email);
    if (!owner) return null;
    if (Number(payload.tv || 1) !== Number(owner.token_version || 1)) return null;
    return this.sanitizeOwnerProfile(owner);
  }

  updateOwnerProfile(email: string, patch: { name?: string; job_title?: string; phone?: string }) {
    const owner = this.getOwnerRecord(email);
    if (!owner) return { ok: false, error: "Akun Platform Owner tidak ditemukan." };
    const cleanName = typeof patch.name === "string" ? patch.name.trim() : owner.name;
    if (!cleanName || cleanName.length < 2) {
      return { ok: false, error: "Nama lengkap minimal 2 karakter." };
    }
    owner.name = cleanName.slice(0, 80);
    if (typeof patch.job_title === "string") {
      owner.job_title = patch.job_title.trim().slice(0, 80) || "Superpower Platform Owner";
    }
    if (typeof patch.phone === "string") {
      owner.phone = patch.phone.trim().slice(0, 32);
    }
    owner.updated_at = new Date().toISOString();
    this.savePlatformState();
    return { ok: true, owner: this.sanitizeOwnerProfile(owner) };
  }

  revokeOwnerSessions(email: string, actorEmail?: string) {
    const owner = this.getOwnerRecord(email);
    if (!owner) return { ok: false, error: "Akun Platform Owner tidak ditemukan." };
    owner.token_version = Number(owner.token_version || 1) + 1;
    owner.updated_at = new Date().toISOString();
    this.recordAudit({
      actor_email: actorEmail || owner.email,
      action: "REVOKE_OWNER_SESSIONS",
      category: "security",
      target: owner.email,
      detail: `Mencabut seluruh token sesi aktif untuk owner ${owner.email} (v${owner.token_version}).`,
    });
    this.savePlatformState();
    const isSelf = actorEmail && actorEmail.toLowerCase().trim() === owner.email.toLowerCase().trim();
    const token = isSelf ? this.signOwnerToken(owner.email, owner.name) : undefined;
    return { ok: true, token, owner: this.sanitizeOwnerProfile(owner) };
  }

  resetOwnerDefaults(email: string, mode: "profile_and_governance" | "telemetry_only" = "profile_and_governance") {
    const owner = this.getOwnerRecord(email);
    if (!owner) return { ok: false, error: "Akun Platform Owner tidak ditemukan." };

    if (mode === "telemetry_only") {
      this.minuteTelemetryBuckets.clear();
      this.hourTelemetryBuckets.clear();
      for (const meta of Object.values(this.roomsMeta)) {
        meta.telemetry = {
          req_24h: 0,
          errors_4xx: 0,
          errors_5xx: 0,
          last_request_at: new Date().toISOString(),
        };
      }
      this.recordAudit({
        actor_email: owner.email,
        action: "RESET_TELEMETRY",
        category: "system",
        target: "platform_telemetry",
        detail: "Mereset seluruh metrik trafik dan error counter sementara.",
      });
      this.savePlatformState();
      return { ok: true, owner: this.sanitizeOwnerProfile(owner) };
    }

    owner.name =
      owner.email.toLowerCase() === "saeful.rohman@asliri.id"
        ? "Saeful Rohman"
        : owner.email.toLowerCase() === "bangepunk09@gmail.com"
        ? "Bang Epunk"
        : owner.email.split("@")[0];
    owner.job_title = "Superpower Platform Owner";
    owner.phone = "";
    owner.updated_at = new Date().toISOString();
    this.governance = {
      enforce_free_quota: true,
      local_gateway_enabled: true,
      custom_domain_cname: true,
      firestore_backup_sync: true,
      security_anomaly_alert: true,
      soft_delete_grace: true,
    };
    this.recordAudit({
      actor_email: owner.email,
      action: "RESET_DEFAULTS",
      category: "system",
      target: "profile_and_governance",
      detail: "Memulihkan profil owner & kebijakan tata kelola SaaS ke standar awal.",
    });
    this.savePlatformState();
    return { ok: true, owner: this.sanitizeOwnerProfile(owner), governance: this.governance };
  }

  addPlatformOwnerAccount(rawEmail: string, rawName?: string, actorEmail?: string) {
    const cleanEmail = String(rawEmail || "").toLowerCase().trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { ok: false, error: "Format email Google tidak valid." };
    }
    if (this.isPlatformOwnerEmail(cleanEmail)) {
      return { ok: false, error: `Email ${cleanEmail} sudah terdaftar sebagai Platform Owner.` };
    }
    const cleanName = String(rawName || "").trim() || cleanEmail.split("@")[0];
    this.platformOwners.push({
      email: cleanEmail,
      name: cleanName.slice(0, 80),
      role: "superpower_admin",
      job_title: "Superpower Platform Owner",
      token_version: 1,
      updated_at: new Date().toISOString(),
    });
    this.recordAudit({
      actor_email: actorEmail || cleanEmail,
      action: "ADD_PLATFORM_OWNER",
      category: "security",
      target: cleanEmail,
      detail: `Menambahkan akun Google ${cleanEmail} (${cleanName}) sebagai Platform Owner.`,
    });
    this.savePlatformState();
    return { ok: true, platform_owners: this.platformOwners.map((o) => this.sanitizeOwnerProfile(o)) };
  }

  removePlatformOwnerAccount(targetEmail: string, actorEmail: string) {
    const cleanTarget = String(targetEmail || "").toLowerCase().trim();
    const cleanActor = String(actorEmail || "").toLowerCase().trim();
    if (cleanTarget === cleanActor) {
      return { ok: false, error: "Anda tidak dapat menghapus akun yang sedang aktif digunakan." };
    }
    if (this.platformOwners.length <= 1) {
      return { ok: false, error: "Minimal harus ada 1 akun Platform Owner aktif." };
    }
    const before = this.platformOwners.length;
    this.platformOwners = this.platformOwners.filter((o) => o.email.toLowerCase().trim() !== cleanTarget);
    if (this.platformOwners.length === before) {
      return { ok: false, error: "Akun Platform Owner tidak ditemukan." };
    }
    this.recordAudit({
      actor_email: cleanActor,
      action: "REMOVE_PLATFORM_OWNER",
      category: "security",
      target: cleanTarget,
      detail: `Mencabut akses Platform Owner dari email ${cleanTarget}.`,
    });
    this.savePlatformState();
    return { ok: true, platform_owners: this.platformOwners.map((o) => this.sanitizeOwnerProfile(o)) };
  }

  findRoomsForGoogleAccount(rawEmail: string) {
    const cleanEmail = String(rawEmail || "").toLowerCase().trim();
    const domain = cleanEmail.split("@")[1] || "";

    const buildRoomCard = (
      slug: string,
      meta: RoomMeta,
      userStatus: "active" | "pending" | "invited" | "domain_eligible",
      userRole: string
    ) => {
      const rdb = this.getRoomDb(slug);
      const usersList = Array.isArray(rdb.users) ? rdb.users : [];
      const humanUsers = usersList.filter((u: any) => u && !u.is_bot && u.role !== "assistant" && u.status === "active");
      const identity = syncWorkspaceIdentityRecord(
        rdb.workspace,
        meta.brand_name || meta.name || slug,
        meta.platform_handle || "@aslispace"
      );
      return {
        slug,
        name: identity.name,
        brand_name: identity.brand_name,
        platform_handle: identity.platform_handle,
        logo_file_id: rdb.workspace?.logo_file_id || null,
        member_count: humanUsers.length,
        member_avatars: humanUsers.slice(0, 3).map((u: any) => ({
          name: u.name || "Member",
          avatar: u.avatar || u.picture || "",
        })),
        last_active_at: meta.last_active_at || meta.created_at,
        user_status: userStatus,
        user_role: userRole,
        plan_id: rdb.workspace?.subscription?.plan_id || meta.plan_id || "free_starter",
        custom_domain: meta.custom_domain || "",
        status: meta.status || "active",
      };
    };

    // Rule: 1 akun Google hanya terhubung ke 1 workspace.
    const existingBinding = this.findAccountExistingRoom(cleanEmail);
    if (existingBinding) {
      return [
        buildRoomCard(
          existingBinding.slug,
          existingBinding.meta,
          existingBinding.user_status,
          existingBinding.user_role
        ),
      ];
    }

    const candidates: Array<{
      slug: string;
      name: string;
      brand_name: string;
      platform_handle: string;
      logo_file_id: string | null;
      member_count: number;
      member_avatars: Array<{ name: string; avatar: string }>;
      last_active_at: string;
      user_status: "active" | "pending" | "invited" | "domain_eligible";
      user_role: string;
      plan_id: string;
      custom_domain: string;
      status: "active" | "suspended";
      _priority: number;
    }> = [];

    for (const [slug, meta] of Object.entries(this.roomsMeta)) {
      const rdb = this.getRoomDb(slug);
      const usersList = Array.isArray(rdb.users) ? rdb.users : [];
      const deletedEmails = new Set(
        (Array.isArray(rdb.deleted_user_emails) ? rdb.deleted_user_emails : [])
          .map((e: any) => String(e || "").toLowerCase().trim())
          .filter(Boolean)
      );
      const matchedUser = usersList.find((u: any) => String(u?.email || "").toLowerCase().trim() === cleanEmail);
      if (matchedUser && (matchedUser.status === "inactive" || matchedUser.status === "rejected")) continue;

      const invited = (Array.isArray(rdb.invitations) ? rdb.invitations : []).find(
        (inv: any) =>
          !inv?.used &&
          String(inv?.source || "").toLowerCase() === "hr" &&
          String(inv?.email || "").toLowerCase().trim() === cleanEmail
      );

      // Strict HR-only invite gate: uninvited domain emails are NOT auto-discovered
      if (!invited) continue;

      candidates.push({
        ...buildRoomCard(slug, meta, "invited", invited?.role || "employee"),
        _priority: 2,
      });
    }

    candidates.sort((a, b) => {
      if (b._priority !== a._priority) return b._priority - a._priority;
      if (a.slug === DEFAULT_ROOM_SLUG && b.slug !== DEFAULT_ROOM_SLUG) return -1;
      if (b.slug === DEFAULT_ROOM_SLUG && a.slug !== DEFAULT_ROOM_SLUG) return 1;
      return new Date(b.last_active_at || 0).getTime() - new Date(a.last_active_at || 0).getTime();
    });

    if (candidates.length === 0) return [];
    const { _priority: _ignored, ...singleEligible } = candidates[0];
    return [singleEligible];
  }

  createRoom(input: {
    workspace_name: string;
    slug?: string;
    tagline?: string;
    description?: string;
    org_levels?: string[] | string;
    divisions?: string[] | string;
    logo_file_id?: string | null;
    favicon_file_id?: string | null;
    login_image_file_id?: string | null;
    custom_domain?: string;
    allowed_domains?: string[] | string;
    auto_join_domain?: boolean;
    require_approval?: boolean;
    super_admin_name: string;
    super_admin_email: string;
    super_admin_picture?: string;
  }): { ok: boolean; error?: string; slug?: string; meta?: RoomMeta; db?: Record<string, any> } {
    const wsName = String(input.workspace_name || "").trim();
    const adminName = String(input.super_admin_name || "").trim();
    const adminEmail = String(input.super_admin_email || "").toLowerCase().trim();
    if (!wsName) return { ok: false, error: "Nama Workspace wajib diisi." };
    if (!adminName || !adminEmail || !adminEmail.includes("@")) {
      return { ok: false, error: "Nama Lengkap dan Email Google Super Admin wajib diisi dengan benar." };
    }

    const existingBinding = this.findAccountExistingRoom(adminEmail);
    if (existingBinding) {
      return {
        ok: false,
        error: `Akun Google ${adminEmail} sudah terhubung ke workspace "${existingBinding.meta.name}". 1 akun Google hanya dapat masuk ke 1 workspace.`,
      };
    }

    let slug = slugifyRoom(input.slug || wsName);
    if (this.roomsMeta[slug] || this.roomDbs.has(slug)) {
      return { ok: false, error: `Slug URL "/w/${slug}" sudah dipakai workspace lain. Gunakan nama atau slug lain.` };
    }

    const parseCsv = (val: string[] | string | undefined): string[] => {
      if (Array.isArray(val)) return val.map((x) => String(x || "").trim()).filter(Boolean);
      return String(val || "")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
    };

    const divisions = parseCsv(input.divisions);
    const orgLevels = parseCsv(input.org_levels);
    const allowedDomains = parseCsv(input.allowed_domains).map((d) => d.toLowerCase().replace(/^@+/, ""));

    const freshDb = createFreshRoomDb({
      slug,
      workspaceName: wsName,
      tagline: input.tagline,
      description: input.description,
      orgLevels,
      divisions,
      logoFileId: input.logo_file_id,
      faviconFileId: input.favicon_file_id,
      loginImageFileId: input.login_image_file_id,
      allowedDomains,
      autoJoinDomain: input.auto_join_domain,
      requireApproval: input.require_approval,
      superAdminName: adminName,
      superAdminEmail: adminEmail,
      superAdminPicture: input.super_admin_picture,
    });

    const nowIso = new Date().toISOString();
    const existingCodes = this.getAllInviteCodes();
    const meta: RoomMeta = {
      slug,
      name: wsName,
      brand_name: wsName,
      platform_handle: "@aslispace",
      invite_code: generateInviteCode(slug, existingCodes),
      custom_domain: String(input.custom_domain || "").trim(),
      status: "active",
      plan_id: "free_starter",
      billing_cycle: "monthly",
      owner_email: adminEmail,
      owner_name: adminName,
      created_at: nowIso,
      last_active_at: nowIso,
      telemetry: { req_24h: 1, errors_4xx: 0, errors_5xx: 0, last_request_at: nowIso },
    };

    this.roomDbs.set(slug, freshDb);
    this.roomsMeta[slug] = meta;
    this.scheduleSaveRoomDb(slug, true);
    this.savePlatformState();

    return { ok: true, slug, meta, db: freshDb };
  }

  getGatewayStatusInfo() {
    const midtransReady = Boolean(process.env.MIDTRANS_SERVER_KEY && process.env.MIDTRANS_CLIENT_KEY);
    const xenditReady = Boolean(process.env.XENDIT_SECRET_KEY);
    const xenditWebhookReady = Boolean(process.env.XENDIT_WEBHOOK_TOKEN);
    return {
      ...this.gatewayConfig,
      env_ready: {
        midtrans: midtransReady,
        xendit: xenditReady,
        xendit_webhook: xenditWebhookReady,
      },
      webhook_paths: {
        unified: "/api/payments/webhook",
        midtrans: "/api/payments/webhook/midtrans",
        xendit: "/api/payments/webhook/xendit",
        billing_midtrans: "/api/billing/webhook/midtrans",
        billing_xendit: "/api/billing/webhook/xendit",
      },
      display_label:
        this.gatewayConfig.mode === "sandbox"
          ? "Gateway Pembayaran Lokal (sandbox)"
          : this.gatewayConfig.live_provider === "xendit"
          ? "Xendit Invoice (Production/Live)"
          : "Midtrans Snap (Production/Live)",
    };
  }

  getActiveAnnouncementsForRoom(slug: string): PlatformAnnouncement[] {
    const clean = slugifyRoom(slug);
    const nowMs = Date.now();
    return this.announcements.filter((a) => {
      if (!a || !a.is_active) return false;
      if (a.expires_at && new Date(a.expires_at).getTime() <= nowMs) return false;
      if (a.target_scope === "all") return true;
      return Array.isArray(a.target_slugs) && a.target_slugs.includes(clean);
    });
  }

  sanitizeAdTargetUrl(raw: unknown): string {
    const s = String(raw || "").trim();
    if (!s) return "";
    try {
      const parsed = new URL(s);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.toString().slice(0, 500);
      }
    } catch {}
    return "";
  }

  sanitizeAdImageUrl(raw: unknown): string {
    const s = String(raw || "").trim();
    if (!s || s === "__default_mockup__") return "__default_mockup__";
    if (/^\/api\/platform-ads\/file\/adfile_[a-zA-Z0-9_-]{6,80}$/.test(s)) {
      return s;
    }
    try {
      const parsed = new URL(s);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.toString().slice(0, 700);
      }
    } catch {}
    return "__default_mockup__";
  }

  getActiveAdsForRoom(slug: string, placement: "beranda_sidebar" = "beranda_sidebar") {
    const clean = slugifyRoom(slug);
    const nowMs = Date.now();
    return this.adPlacements
      .filter((ad) => {
        if (!ad || !ad.is_active) return false;
        if ((ad.placement || "beranda_sidebar") !== placement) return false;
        if (ad.expires_at && new Date(ad.expires_at).getTime() <= nowMs) return false;
        if (ad.target_scope === "all") return true;
        return Array.isArray(ad.target_slugs) && ad.target_slugs.includes(clean);
      })
      .sort((a, b) => {
        const diff = Number(b.priority || 0) - Number(a.priority || 0);
        if (diff !== 0) return diff;
        return String(b.updated_at || b.created_at || "").localeCompare(String(a.updated_at || a.created_at || ""));
      })
      .map((ad) => ({
        id: ad.id,
        placement: ad.placement || "beranda_sidebar",
        title: ad.title || "",
        caption: ad.caption || "",
        sponsor_label: ad.sponsor_label || "Sorotan",
        cta_label: ad.cta_label || "",
        cta_url: this.sanitizeAdTargetUrl(ad.cta_url),
        image_url: this.sanitizeAdImageUrl(ad.image_url),
        aspect_ratio: "4:5" as const,
        priority: Number(ad.priority || 0),
        updated_at: ad.updated_at || ad.created_at,
      }));
  }

  recordAdClick(adId: string, slug: string): boolean {
    const cleanSlug = slugifyRoom(slug);
    const nowMs = Date.now();
    const ad = this.adPlacements.find((item) => {
      if (!item || item.id !== adId || !item.is_active) return false;
      if (item.expires_at && new Date(item.expires_at).getTime() <= nowMs) return false;
      return item.target_scope === "all" || (Array.isArray(item.target_slugs) && item.target_slugs.includes(cleanSlug));
    });
    if (!ad) return false;
    ad.clicks = Number(ad.clicks || 0) + 1;
    this.savePlatformState();
    return true;
  }

  getEffectiveMaintenanceForRoom(slug: string): { enabled: boolean; scope: "global" | "room" | null; message: string } {
    if (this.maintenanceConfig.enabled) {
      return {
        enabled: true,
        scope: "global",
        message: this.maintenanceConfig.message || "Platform sedang dalam mode pemeliharaan terjadwal.",
      };
    }
    const clean = slugifyRoom(slug);
    const meta = this.roomsMeta[clean];
    if (meta?.maintenance_mode) {
      return {
        enabled: true,
        scope: "room",
        message: meta.maintenance_message || `Workspace ${meta.name} sedang dalam pemeliharaan sementara.`,
      };
    }
    return { enabled: false, scope: null, message: "" };
  }

  inspectRoomDetails(slug: string) {
    const clean = slugifyRoom(slug);
    const meta = this.roomsMeta[clean];
    if (!meta) return null;
    const rdb = this.getRoomDb(clean);
    const plan = this.getPlanById(rdb.workspace?.subscription?.plan_id || meta.plan_id);
    const maxMembersOverride = Number(meta.max_members_override || 0) || null;
    const storageMbOverride = Number(meta.storage_mb_override || 0) || null;
    const effectiveMaxMembers = maxMembersOverride || plan.max_members;
    const effectiveStorageMb = storageMbOverride || plan.storage_mb;
    const storageMb = this.getRoomStorageUsedMb(clean, true);
    const members = (Array.isArray(rdb.users) ? rdb.users : [])
      .filter((u: any) => u && !u.is_bot && u.role !== "assistant")
      .map((u: any) => ({
        user_id: u.user_id,
        name: u.name || u.email,
        email: u.email || "",
        role: u.role || "employee",
        department: u.department || "-",
        status: u.status || "active",
        online: Boolean(u.online),
        auth_provider: u.auth_provider || "google",
        last_seen: u.last_seen || u.updated_at || null,
        token_version: Number(u.token_version || 1),
        avatar: u.avatar || u.picture || "",
      }));

    const boards = Array.isArray(rdb.boards) ? rdb.boards : [];
    const tasks = Array.isArray(rdb.tasks) ? rdb.tasks : [];
    const activeAnnouncements = this.getActiveAnnouncementsForRoom(clean);

    const identity = syncWorkspaceIdentityRecord(
      rdb.workspace,
      meta.brand_name || meta.name || clean,
      meta.platform_handle || "@aslispace"
    );

    return {
      slug: clean,
      meta: {
        ...meta,
        name: identity.name,
        brand_name: identity.brand_name,
        platform_handle: identity.platform_handle,
        logo_file_id: rdb.workspace?.logo_file_id ?? (meta as any).logo_file_id ?? null,
        login_image_file_id: rdb.workspace?.login_image_file_id ?? (meta as any).login_image_file_id ?? null,
        tagline: rdb.workspace?.tagline || "",
        description: rdb.workspace?.description || "",
        org_levels: Array.isArray(rdb.workspace?.org_levels) ? rdb.workspace.org_levels : [],
        plan_id: plan.id,
        plan_name: plan.name,
        max_members: effectiveMaxMembers,
        plan_max_members: plan.max_members,
        max_members_override: maxMembersOverride,
        storage_quota_mb: effectiveStorageMb,
        plan_storage_mb: plan.storage_mb,
        storage_mb_override: storageMbOverride,
        storage_mb: storageMb,
        storage_kb: Math.round(storageMb * 1024),
        expires_at: meta.expires_at || rdb.workspace?.subscription?.expires_at || null,
        maintenance_mode: Boolean(meta.maintenance_mode),
        maintenance_message: meta.maintenance_message || "",
      },
      modules: {
        sales_enabled: rdb.workspace?.sales_enabled !== false,
        hr_enabled: rdb.workspace?.hr_enabled !== false,
        marketing_enabled: rdb.workspace?.marketing_enabled !== false,
        studio_enabled: rdb.workspace?.studio_enabled !== false,
        games_enabled: rdb.workspace?.games_enabled !== false,
        marketplace_enabled: rdb.workspace?.marketplace_enabled !== false,
        asli_assistant_enabled: rdb.workspace?.asli_assistant_enabled !== false,
      },
      sidebar_order: Array.isArray(rdb.workspace?.sidebar_order) ? rdb.workspace.sidebar_order : [],
      notification_sound_config:
        rdb.workspace?.notification_sound_config && typeof rdb.workspace.notification_sound_config === "object"
          ? rdb.workspace.notification_sound_config
          : null,
      stats: {
        total_members: members.length,
        active_members: members.filter((m) => m.status === "active").length,
        online_members: members.filter((m) => m.status === "active" && m.online).length,
        boards_count: boards.length,
        tasks_count: tasks.length,
        projects_count: Array.isArray(rdb.projects) ? rdb.projects.length : 0,
        files_count: rdb.files && typeof rdb.files === "object" ? Object.keys(rdb.files).length : 0,
      },
      members,
      active_announcements: activeAnnouncements,
    };
  }

  searchUsersAcrossRooms(query = "", roomFilter = "", roleFilter = "") {
    const q = String(query || "").toLowerCase().trim();
    const cleanRoom = roomFilter ? slugifyRoom(roomFilter) : "";
    const cleanRole = String(roleFilter || "").toLowerCase().trim();
    const results: Array<{
      user_id: string;
      name: string;
      email: string;
      role: string;
      department: string;
      status: string;
      online: boolean;
      auth_provider: string;
      last_seen: string | null;
      token_version: number;
      avatar: string;
      room_slug: string;
      room_name: string;
      room_status: string;
    }> = [];

    for (const [slug, meta] of Object.entries(this.roomsMeta)) {
      if (cleanRoom && slug !== cleanRoom) continue;
      const rdb = this.getRoomDb(slug);
      const roomName = String(rdb.workspace?.name || meta.name || slug);
      for (const u of Array.isArray(rdb.users) ? rdb.users : []) {
        if (!u || u.is_bot || u.role === "assistant") continue;
        if (cleanRole && String(u.role || "").toLowerCase() !== cleanRole) continue;
        if (q) {
          const hay = `${u.name || ""} ${u.email || ""} ${u.department || ""} ${u.role || ""} ${roomName} ${slug}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        results.push({
          user_id: u.user_id,
          name: u.name || u.email || "User",
          email: u.email || "",
          role: u.role || "employee",
          department: u.department || "-",
          status: u.status || "active",
          online: Boolean(u.online),
          auth_provider: u.auth_provider || "google",
          last_seen: u.last_seen || u.updated_at || null,
          token_version: Number(u.token_version || 1),
          avatar: u.avatar || u.picture || "",
          room_slug: slug,
          room_name: roomName,
          room_status: meta.status || "active",
        });
      }
    }

    results.sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      return String(a.name || "").localeCompare(String(b.name || ""), "id");
    });

    return results.slice(0, 200);
  }

  revokeWorkspaceUserSessions(slug: string, userId: string, actorEmail: string) {
    const clean = slugifyRoom(slug);
    const meta = this.roomsMeta[clean];
    if (!meta) return { ok: false, error: "Room tidak ditemukan." };
    const rdb = this.getRoomDb(clean);
    const targetUser = (Array.isArray(rdb.users) ? rdb.users : []).find((u: any) => u && u.user_id === userId);
    if (!targetUser) return { ok: false, error: "Pengguna tidak ditemukan di room tersebut." };

    targetUser.token_version = Number(targetUser.token_version || 1) + 1;
    targetUser.online = false;
    if (clean === DEFAULT_ROOM_SLUG) {
      // Caller (server.ts) persists defaultDb immediately as needed
    } else {
      this.scheduleSaveRoomDb(clean, true);
    }
    this.recordAudit({
      actor_email: actorEmail,
      action: "FORCE_LOGOUT_USER",
      category: "user",
      target: `${targetUser.email || userId} @ ${clean}`,
      detail: `Mencabut seluruh sesi login aktif untuk ${targetUser.name || userId} (${targetUser.email || "-"}) di /w/${clean}.`,
    });
    this.savePlatformState();
    return { ok: true, user_id: userId, room_slug: clean, email: targetUser.email || "", token_version: targetUser.token_version };
  }

  buildDashboardPayload() {
    const roomRows = Object.entries(this.roomsMeta).map(([slug, meta]) => {
      const rdb = this.getRoomDb(slug);
      const humanUsers = (rdb.users || []).filter((u: any) => u && !u.is_bot && u.role !== "assistant");
      const activeUsers = humanUsers.filter((u: any) => u.status === "active");
      const onlineUsers = activeUsers.filter((u: any) => u.online);
      const pendingApprovals = (rdb.access_requests || []).filter((r: any) => r?.status === "pending").length;
      const plan = this.getPlanById(rdb.workspace?.subscription?.plan_id || meta.plan_id);
      const maxMembersOverride = Number(meta.max_members_override || 0) || null;
      const storageMbOverride = Number(meta.storage_mb_override || 0) || null;
      const effectiveMaxMembers = maxMembersOverride || plan.max_members;
      const effectiveStorageMb = storageMbOverride || plan.storage_mb;
      const storageMb = this.getRoomStorageUsedMb(slug);
      const identity = syncWorkspaceIdentityRecord(
        rdb.workspace,
        meta.brand_name || meta.name || slug,
        meta.platform_handle || "@aslispace"
      );
      return {
        ...meta,
        name: identity.name,
        brand_name: identity.brand_name,
        platform_handle: identity.platform_handle,
        plan_id: plan.id,
        plan_name: plan.name,
        max_members: effectiveMaxMembers,
        plan_max_members: plan.max_members,
        max_members_override: maxMembersOverride,
        storage_quota_mb: effectiveStorageMb,
        plan_storage_mb: plan.storage_mb,
        storage_mb_override: storageMbOverride,
        active_members: activeUsers.length,
        online_members: onlineUsers.length,
        pending_approvals: pendingApprovals,
        tasks_count: Array.isArray(rdb.tasks) ? rdb.tasks.length : 0,
        posts_count: Array.isArray(rdb.posts) ? rdb.posts.length : 0,
        boards_count: Array.isArray(rdb.boards) ? rdb.boards.length : 0,
        messages_count: Array.isArray(rdb.messages) ? rdb.messages.length : 0,
        storage_mb: storageMb,
        storage_kb: Math.round(storageMb * 1024),
        maintenance_mode: Boolean(meta.maintenance_mode),
        maintenance_message: meta.maintenance_message || "",
        expires_at: meta.expires_at || rdb.workspace?.subscription?.expires_at || null,
        modules: {
          sales_enabled: rdb.workspace?.sales_enabled !== false,
          hr_enabled: rdb.workspace?.hr_enabled !== false,
          marketing_enabled: rdb.workspace?.marketing_enabled !== false,
          studio_enabled: rdb.workspace?.studio_enabled !== false,
          games_enabled: rdb.workspace?.games_enabled !== false,
          marketplace_enabled: rdb.workspace?.marketplace_enabled !== false,
          asli_assistant_enabled: rdb.workspace?.asli_assistant_enabled !== false,
        },
      };
    });

    const activeRooms = roomRows.filter((r) => r.status === "active").length;
    const suspendedRooms = roomRows.filter((r) => r.status !== "active").length;
    const totalUsers = roomRows.reduce((s, r) => s + r.active_members, 0);
    const totalOnline = roomRows.reduce((s, r) => s + r.online_members, 0);
    const totalPending = roomRows.reduce((s, r) => s + r.pending_approvals, 0);
    const paidTxs = this.transactions.filter((t) => t.status === "paid");
    const totalRevenue = paidTxs.reduce((s, t) => s + Number(t.amount || 0), 0);
    const totalStorageKb = roomRows.reduce((s, r) => s + r.storage_kb, 0);
    const totalReq24h = roomRows.reduce((s, r) => s + Number(r.telemetry?.req_24h || 0), 0);

    const nowMs = Date.now();
    const curMinKey = Math.floor(nowMs / 60000);
    const realtimeSeries: Array<{ time: string; requests: number; errors: number; online_users: number }> = [];
    for (let i = 19; i >= 0; i--) {
      const k = curMinKey - i;
      const d = new Date(k * 60000);
      const hh = String(d.getHours()).padStart(2, "0");
      const mm = String(d.getMinutes()).padStart(2, "0");
      const bucket = this.minuteTelemetryBuckets.get(k);
      realtimeSeries.push({
        time: `${hh}:${mm}`,
        requests: bucket ? bucket.requests : 0,
        errors: bucket ? bucket.errors_4xx + bucket.errors_5xx : 0,
        online_users: bucket ? bucket.online_users : i === 0 ? totalOnline : 0,
      });
    }

    const curHourKey = Math.floor(nowMs / 3600000);
    const hourlySeries: Array<{ time: string; requests: number; errors: number; online_users: number }> = [];
    for (let i = 11; i >= 0; i--) {
      const k = curHourKey - i;
      const d = new Date(k * 3600000);
      const hh = String(d.getHours()).padStart(2, "0");
      const bucket = this.hourTelemetryBuckets.get(k);
      hourlySeries.push({
        time: `${hh}:00`,
        requests: bucket ? bucket.requests : i === 0 ? totalReq24h : 0,
        errors: bucket ? bucket.errors_4xx + bucket.errors_5xx : 0,
        online_users: bucket ? bucket.online_users : i === 0 ? totalOnline : 0,
      });
    }

    // 7-day real workspace activity series (tasks + posts vs messages across all rooms)
    const MONTH_SHORT_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    const toLocalDayKey = (raw: unknown): string | null => {
      if (!raw) return null;
      const dt = new Date(raw as string | number);
      if (Number.isNaN(dt.getTime())) return null;
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    };

    const activityBucketMap = new Map<
      string,
      { label: string; tasks: number; posts: number; messages: number; work_actions: number; collaboration: number; total_actions: number }
    >();
    const activityOrder: string[] = [];
    const todayBase = new Date(nowMs);
    todayBase.setHours(0, 0, 0, 0);
    for (let i = 6; i >= 0; i--) {
      const d = new Date(todayBase.getTime() - i * 86400000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      activityOrder.push(key);
      activityBucketMap.set(key, {
        label: `${d.getDate()} ${MONTH_SHORT_ID[d.getMonth()]}`,
        tasks: 0,
        posts: 0,
        messages: 0,
        work_actions: 0,
        collaboration: 0,
        total_actions: 0,
      });
    }

    for (const slug of Object.keys(this.roomsMeta)) {
      const rdb = this.getRoomDb(slug);
      if (Array.isArray(rdb.tasks)) {
        for (const t of rdb.tasks) {
          const dk = toLocalDayKey(t?.created_at || t?.updated_at);
          const b = dk ? activityBucketMap.get(dk) : undefined;
          if (b) {
            b.tasks += 1;
            b.work_actions += 1;
            b.total_actions += 1;
          }
        }
      }
      if (Array.isArray(rdb.posts)) {
        for (const p of rdb.posts) {
          const dk = toLocalDayKey(p?.created_at);
          const b = dk ? activityBucketMap.get(dk) : undefined;
          if (b) {
            b.posts += 1;
            b.work_actions += 1;
            b.total_actions += 1;
          }
        }
      }
      if (Array.isArray(rdb.messages)) {
        for (const m of rdb.messages) {
          const dk = toLocalDayKey(m?.created_at || m?.timestamp);
          const b = dk ? activityBucketMap.get(dk) : undefined;
          if (b) {
            b.messages += 1;
            b.collaboration += 1;
            b.total_actions += 1;
          }
        }
      }
    }
    const activitySeries = activityOrder.map((k) => activityBucketMap.get(k)!);

    // 6-month subscription revenue trend from real paid transactions
    const revenueBucketMap = new Map<string, { label: string; revenue: number; paid_count: number }>();
    const revenueOrder: string[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(todayBase.getFullYear(), todayBase.getMonth() - i, 1);
      const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      revenueOrder.push(mk);
      revenueBucketMap.set(mk, {
        label: `${MONTH_SHORT_ID[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`,
        revenue: 0,
        paid_count: 0,
      });
    }
    for (const tx of paidTxs) {
      const dt = new Date(tx.paid_at || tx.created_at);
      if (Number.isNaN(dt.getTime())) continue;
      const mk = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
      const b = revenueBucketMap.get(mk);
      if (b) {
        b.revenue += Number(tx.amount || 0);
        b.paid_count += 1;
      }
    }
    const revenueSeries = revenueOrder.map((k) => revenueBucketMap.get(k)!);

    return {
      kpis: {
        total_rooms: roomRows.length,
        active_rooms: activeRooms,
        suspended_rooms: suspendedRooms,
        total_users: totalUsers,
        online_users: totalOnline,
        pending_approvals: totalPending,
        total_revenue: totalRevenue,
        paid_tx_count: paidTxs.length,
        total_tx_count: this.transactions.length,
        storage_kb: totalStorageKb,
        req_24h: totalReq24h,
        snapshot_count: this.snapshots.length,
        active_announcements_count: this.announcements.filter(
          (a) => a.is_active && (!a.expires_at || new Date(a.expires_at).getTime() > nowMs)
        ).length,
        active_ads_count: this.adPlacements.filter(
          (ad) => ad.is_active && (!ad.expires_at || new Date(ad.expires_at).getTime() > nowMs)
        ).length,
      },
      realtime_series: realtimeSeries,
      hourly_series: hourlySeries,
      activity_series: activitySeries,
      revenue_series: revenueSeries,
      rooms: roomRows,
      plans: this.plans,
      transactions: this.transactions,
      gateway: this.getGatewayStatusInfo(),
      governance: this.governance,
      platform_owners: this.platformOwners.map((o) => this.sanitizeOwnerProfile(o)),
      announcements: this.announcements,
      ad_placements: this.adPlacements,
      maintenance: this.maintenanceConfig,
      login_branding: normalizePlatformLoginBranding(this.loginBranding),
      audit_logs: this.auditLogs.slice(0, 120),
      snapshots: this.snapshots,
    };
  }
}
