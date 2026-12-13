import beezyCoverImg from "../../assets/images/beezy_cover_banner_1797073571070.jpg";
import beezyVipImg from "../../assets/images/beezy_vip_room_1797073570994.jpg";
import beezyRegularImg from "../../assets/images/beezy_regular_room_1797073569512.jpg";
import beezySmokingImg from "../../assets/images/beezy_smoking_room_1797073571948.jpg";
import { fileUrl } from "../../lib/api";

export const PRESET_BOOKING_IMAGES = {
  "preset:beezy_cover": beezyCoverImg,
  "preset:beezy_vip": beezyVipImg,
  "preset:beezy_regular": beezyRegularImg,
  "preset:beezy_smoking": beezySmokingImg,
};

export function resolveBookingMediaUrl(rawUrl, roomSlug = "") {
  if (!rawUrl) return "";
  const str = String(rawUrl).trim();
  if (!str) return "";
  if (PRESET_BOOKING_IMAGES[str]) return PRESET_BOOKING_IMAGES[str];
  if (/^https?:\/\//i.test(str) || str.startsWith("data:") || str.startsWith("blob:")) {
    return str;
  }
  const base = fileUrl(str);
  if (roomSlug && roomSlug !== "asli-workspace" && base.startsWith("/api/files/") && !/[?&]room=/.test(base)) {
    return `${base}${base.includes("?") ? "&" : "?"}room=${encodeURIComponent(roomSlug)}`;
  }
  return base;
}

export const BOOKING_STAGES = [
  {
    key: "lead_in",
    label: "Lead Masuk",
    shortLabel: "Lead Masuk",
    order: 1,
    progressPct: 15,
    color: "#3B82F6",
    columnColor: "#EFF6FF",
    badgeClass:
      "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60",
    dotClass: "bg-blue-500",
    locksSlot: false,
  },
  {
    key: "follow_up",
    label: "Follow Up & Penawaran",
    shortLabel: "Follow Up",
    order: 2,
    progressPct: 35,
    color: "#6366F1",
    columnColor: "#EEF2FF",
    badgeClass:
      "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800/60",
    dotClass: "bg-indigo-500",
    locksSlot: false,
  },
  {
    key: "hold_slot",
    label: "Hold Slot / Tunggu DP",
    shortLabel: "Hold Slot",
    order: 3,
    progressPct: 55,
    color: "#D97706",
    columnColor: "#FEF3C7",
    badgeClass:
      "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60",
    dotClass: "bg-amber-500",
    locksSlot: true,
  },
  {
    key: "dp_verified",
    label: "DP Terverifikasi / Booked",
    shortLabel: "Booked (DP)",
    order: 4,
    progressPct: 75,
    color: "#16A34A",
    columnColor: "#DCFCE7",
    badgeClass:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60",
    dotClass: "bg-emerald-500",
    locksSlot: true,
  },
  {
    key: "paid",
    label: "Lunas",
    shortLabel: "Lunas",
    order: 5,
    progressPct: 90,
    color: "#059669",
    columnColor: "#D1FAE5",
    badgeClass:
      "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800/60",
    dotClass: "bg-teal-500",
    locksSlot: true,
  },
  {
    key: "completed",
    label: "Selesai",
    shortLabel: "Selesai",
    order: 6,
    progressPct: 100,
    color: "#0F766E",
    columnColor: "#CCFBF1",
    badgeClass:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60",
    dotClass: "bg-emerald-600",
    locksSlot: true,
  },
  {
    key: "cancelled",
    label: "Batal",
    shortLabel: "Batal",
    order: 7,
    progressPct: 0,
    color: "#DC2626",
    columnColor: "#FEE2E2",
    badgeClass:
      "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60",
    dotClass: "bg-rose-500",
    locksSlot: false,
  },
];

export const STAGE_MAP = Object.fromEntries(BOOKING_STAGES.map((s) => [s.key, s]));
export const LOCKING_STAGE_SET = new Set(BOOKING_STAGES.filter((s) => s.locksSlot).map((s) => s.key));

export const BOOKING_TYPE_OPTIONS = [
  "Individual",
  "Company / Brand",
  "Community / Organization",
];

export const HEAR_ABOUT_OPTIONS = [
  "Instagram",
  "TikTok",
  "Threads",
  "Google Maps",
  "Friend / Colleague",
  "Walk-in / Visited Beezy",
  "Other",
];

export const EXPECTED_PAX_OPTIONS = [
  "Fewer than 10",
  "10–20 people",
  "21–30 people",
  "31–60 people",
  "More than 60 people",
];

export const EVENT_ACCESS_OPTIONS = [
  "Open for Public",
  "Invite Only",
  "Not decided yet",
];

export const DURATION_OPTIONS = [
  { label: "1–2 hours", minutes: 120 },
  { label: "3–4 hours", minutes: 240 },
  { label: "5–6 hours", minutes: 360 },
  { label: "More than 6 hours", minutes: 480 },
];

export const FACILITY_OPTIONS = [
  "Tables and chairs",
  "TV / Projector",
  "Microphone / Sound System",
  "Power Outlets",
  "Custom Setup / Decoration",
  "No additional setup needed",
  "Other",
];

export const TIXFLY_OPTIONS = [
  "Yes, I want to claim it",
  "No, I'll manage registration myself",
];

export const CALENDAR_HOURS = Array.from({ length: 16 }, (_, idx) => {
  const h = 8 + idx;
  return `${String(h).padStart(2, "0")}:00`;
});

export function parseTimeToMinutes(timeStr) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(timeStr || "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isInteger(h) || !Number.isInteger(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return null;
  }
  return h * 60 + min;
}

export function minutesToTimeStr(totalMinutes) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function computeEndTime(startTime, durationLabel, explicitEndTime = "") {
  const startMin = parseTimeToMinutes(startTime);
  if (startMin === null) return explicitEndTime || "12:00";
  const parsedEnd = parseTimeToMinutes(explicitEndTime);
  if (parsedEnd !== null && parsedEnd > startMin) {
    return minutesToTimeStr(parsedEnd);
  }
  const found = DURATION_OPTIONS.find((d) => d.label === durationLabel);
  const mins = found ? found.minutes : 120;
  return minutesToTimeStr(Math.min(23 * 60 + 30, startMin + mins));
}

export function checkTimeOverlap(startA, endA, startB, endB) {
  const a1 = parseTimeToMinutes(startA);
  const a2 = parseTimeToMinutes(endA);
  const b1 = parseTimeToMinutes(startB);
  const b2 = parseTimeToMinutes(endB);
  if (a1 === null || a2 === null || b1 === null || b2 === null) return false;
  return a1 < b2 && a2 > b1;
}

export function formatRupiah(amount) {
  const n = Math.round(Number(amount || 0));
  return `Rp ${n.toLocaleString("id-ID")}`;
}

export function formatCompactRupiah(amount) {
  const v = Number(amount || 0);
  if (!Number.isFinite(v) || v === 0) return "Rp 0";
  const abs = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  if (abs >= 1_000_000_000) {
    const num = (abs / 1_000_000_000).toFixed(2).replace(/\.?0+$/, "").replace(".", ",");
    return `${sign}Rp ${num} M`;
  }
  if (abs >= 1_000_000) {
    const num = (abs / 1_000_000).toFixed(1).replace(/\.0$/, "").replace(".", ",");
    return `${sign}Rp ${num} Jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp ${Math.round(abs / 1_000).toLocaleString("id-ID")} Rb`;
  }
  return `${sign}Rp ${Math.round(abs).toLocaleString("id-ID")}`;
}

export function formatDateId(isoDate) {
  if (!isoDate) return "Belum dijadwalkan";
  const raw = typeof isoDate === "string" || typeof isoDate === "number" ? String(isoDate).trim() : "";
  if (!raw) return "Belum dijadwalkan";
  try {
    const [y, m, d] = raw.slice(0, 10).split("-").map(Number);
    if (!y || !m || !d) return raw;
    const dt = new Date(y, m - 1, d);
    if (Number.isNaN(dt.getTime())) return raw;
    return dt.toLocaleDateString("id-ID", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return raw;
  }
}

export function formatDateLongId(isoDate) {
  if (!isoDate) return "-";
  const raw = typeof isoDate === "string" || typeof isoDate === "number" ? String(isoDate).trim() : "";
  if (!raw) return "-";
  try {
    const [y, m, d] = raw.slice(0, 10).split("-").map(Number);
    if (!y || !m || !d) return raw;
    const dt = new Date(y, m - 1, d);
    if (Number.isNaN(dt.getTime())) return raw;
    return dt.toLocaleDateString("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } catch {
    return raw;
  }
}

export function toIsoDateStr(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function buildWhatsAppLink(phone, message = "") {
  const digits = String(phone || "").replace(/[^0-9]/g, "");
  if (!digits) return "";
  let intl = digits;
  if (intl.startsWith("0")) intl = `62${intl.slice(1)}`;
  else if (!intl.startsWith("62") && intl.length >= 9 && intl.length <= 12) intl = `62${intl}`;
  const encoded = message ? `?text=${encodeURIComponent(message)}` : "";
  return `https://wa.me/${intl}${encoded}`;
}

export function normalizePublicDomainBase(rawDomain = "") {
  const trimmed = String(rawDomain || "").trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return `${parsed.protocol}//${parsed.host}`;
    }
  } catch {}
  return "";
}

export function buildPublicBookingPath(outletOrSlug, roomSlug = "", { extraQuery = {} } = {}) {
  const isObj = outletOrSlug && typeof outletOrSlug === "object";
  const outletSlug = isObj
    ? String(outletOrSlug.slug || "beezy-coffee-space").trim().toLowerCase()
    : String(outletOrSlug || "beezy-coffee-space").trim().toLowerCase();
  const rawPublicPath = isObj ? String(outletOrSlug.public_path || "") : "";
  const cleanPath = rawPublicPath
    .trim()
    .toLowerCase()
    .replace(/^\/+|\/+$/g, "")
    .replace(/\/+/g, "/");

  const encodeSegments = (p) =>
    p
      .split("/")
      .filter(Boolean)
      .map((seg) => encodeURIComponent(seg))
      .join("/");

  let routePath = "/formbooking";
  if (cleanPath) {
    if (cleanPath === "formbooking" || cleanPath === "book") {
      routePath = `/${cleanPath}`;
    } else if (cleanPath.startsWith("formbooking/") || cleanPath.startsWith("book/")) {
      routePath = `/${encodeSegments(cleanPath)}`;
    } else {
      routePath = `/formbooking/${encodeSegments(cleanPath)}`;
    }
  } else if (outletSlug && outletSlug !== "beezy-coffee-space") {
    routePath = `/formbooking/${encodeURIComponent(outletSlug)}`;
  }

  const params = new URLSearchParams();
  if (roomSlug && roomSlug !== "asli-workspace") {
    params.set("room", roomSlug);
  }
  if (extraQuery && typeof extraQuery === "object") {
    for (const [k, v] of Object.entries(extraQuery)) {
      if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
    }
  }
  const qs = params.toString();
  return `${routePath}${qs ? `?${qs}` : ""}`;
}

export function buildPublicBookingUrl(outletOrSlug, roomSlug = "", { forceCurrentOrigin = false } = {}) {
  const isObj = outletOrSlug && typeof outletOrSlug === "object";
  const pathWithQuery = buildPublicBookingPath(outletOrSlug, roomSlug);
  const customBase = !forceCurrentOrigin && isObj ? normalizePublicDomainBase(outletOrSlug.public_domain) : "";
  const origin = customBase || (typeof window !== "undefined" ? window.location.origin : "");
  return `${origin}${pathWithQuery}`;
}
