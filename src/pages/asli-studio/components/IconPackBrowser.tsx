import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import DOMPurify from "dompurify";
import { RefreshCw, Search, X } from "lucide-react";

export interface IconPackMeta {
  id: "all" | "lucide" | "solar" | "tabler" | "ph" | "ri";
  label: string;
  countHint: string;
  prefixes: string;
  defaults: string[];
}

export interface ResolvedVectorIcon {
  id: string;
  prefix: string;
  name: string;
  body: string;
  viewBox: string;
}

export const ICON_PACK_BUNDLES: IconPackMeta[] = [
  {
    id: "all",
    label: "Semua Pack",
    countHint: "25rb+ ikon",
    prefixes: "lucide,solar,tabler,ph,ri",
    defaults: [
      "lucide:scan-face",
      "lucide:fingerprint",
      "lucide:shield-check",
      "lucide:ticket",
      "lucide:qr-code",
      "lucide:plane",
      "lucide:bell-ring",
      "lucide:check-circle-2",
      "solar:face-scan-circle-bold",
      "solar:ticket-bold",
      "solar:shield-user-bold",
      "solar:qr-code-bold",
      "solar:bell-bing-bold",
      "solar:card-bold",
      "tabler:face-id",
      "tabler:fingerprint-scan",
      "tabler:ticket",
      "tabler:barcode",
      "tabler:armchair",
      "tabler:alert-triangle",
      "ph:scan-bold",
      "ph:identification-card-bold",
      "ph:airplane-tilt-bold",
      "ph:calendar-check-bold",
      "ph:lock-key-bold",
      "ph:wallet-bold",
      "ri:pass-valid-line",
      "ri:shield-keyhole-fill",
      "ri:notification-3-fill",
      "ri:user-follow-line",
    ],
  },
  {
    id: "lucide",
    label: "Lucide",
    countHint: "Outline UI",
    prefixes: "lucide",
    defaults: [
      "lucide:scan-face",
      "lucide:fingerprint",
      "lucide:shield-check",
      "lucide:shield-alert",
      "lucide:id-card",
      "lucide:scan-line",
      "lucide:ticket",
      "lucide:ticket-check",
      "lucide:qr-code",
      "lucide:barcode",
      "lucide:plane",
      "lucide:train-front",
      "lucide:calendar-days",
      "lucide:clock",
      "lucide:bell",
      "lucide:bell-ring",
      "lucide:check-circle-2",
      "lucide:alert-circle",
      "lucide:x-circle",
      "lucide:info",
      "lucide:credit-card",
      "lucide:wallet",
      "lucide:user-check",
      "lucide:users",
      "lucide:lock",
      "lucide:key-round",
      "lucide:arrow-right",
      "lucide:sparkles",
      "lucide:map-pin",
      "lucide:camera",
    ],
  },
  {
    id: "solar",
    label: "Solar",
    countHint: "Bold & Modern",
    prefixes: "solar",
    defaults: [
      "solar:face-scan-circle-bold",
      "solar:face-scan-square-bold",
      "solar:fingerprint-bold",
      "solar:shield-check-bold",
      "solar:shield-user-bold",
      "solar:user-id-bold",
      "solar:ticket-bold",
      "solar:ticket-sale-bold",
      "solar:qr-code-bold",
      "solar:scanner-bold",
      "solar:plain-bold",
      "solar:calendar-bold",
      "solar:bell-bing-bold",
      "solar:check-circle-bold",
      "solar:danger-triangle-bold",
      "solar:info-circle-bold",
      "solar:card-bold",
      "solar:wallet-money-bold",
      "solar:lock-password-bold",
      "solar:verified-check-bold",
      "solar:map-point-bold",
      "solar:camera-bold",
      "solar:clock-circle-bold",
      "solar:star-bold",
    ],
  },
  {
    id: "tabler",
    label: "Tabler",
    countHint: "5rb+ SaaS",
    prefixes: "tabler",
    defaults: [
      "tabler:face-id",
      "tabler:face-id-error",
      "tabler:fingerprint",
      "tabler:fingerprint-scan",
      "tabler:id-badge-2",
      "tabler:shield-lock",
      "tabler:ticket",
      "tabler:ticket-off",
      "tabler:qrcode",
      "tabler:barcode",
      "tabler:armchair",
      "tabler:plane-departure",
      "tabler:building-stadium",
      "tabler:bell-ringing",
      "tabler:circle-check",
      "tabler:alert-circle",
      "tabler:credit-card",
      "tabler:receipt",
      "tabler:user-scan",
      "tabler:scan-eye",
      "tabler:calendar-event",
      "tabler:clock-hour-4",
      "tabler:arrow-narrow-right",
      "tabler:checks",
    ],
  },
  {
    id: "ph",
    label: "Phosphor",
    countHint: "9rb+ UI",
    prefixes: "ph",
    defaults: [
      "ph:scan-bold",
      "ph:fingerprint-bold",
      "ph:fingerprint-simple-bold",
      "ph:identification-card-bold",
      "ph:shield-check-bold",
      "ph:ticket-bold",
      "ph:qr-code-bold",
      "ph:barcode-bold",
      "ph:airplane-tilt-bold",
      "ph:seat-bold",
      "ph:bell-ringing-bold",
      "ph:check-circle-bold",
      "ph:warning-circle-bold",
      "ph:x-circle-bold",
      "ph:credit-card-bold",
      "ph:wallet-bold",
      "ph:user-circle-check-bold",
      "ph:lock-key-bold",
      "ph:calendar-check-bold",
      "ph:map-pin-bold",
      "ph:camera-bold",
      "ph:arrow-right-bold",
      "ph:lightning-bold",
      "ph:seal-check-bold",
    ],
  },
  {
    id: "ri",
    label: "Remix",
    countHint: "Enterprise",
    prefixes: "ri",
    defaults: [
      "ri:shield-user-fill",
      "ri:fingerprint-line",
      "ri:qr-scan-2-line",
      "ri:pass-valid-line",
      "ri:ticket-2-fill",
      "ri:coupon-3-fill",
      "ri:flight-takeoff-line",
      "ri:notification-3-fill",
      "ri:checkbox-circle-fill",
      "ri:error-warning-fill",
      "ri:close-circle-fill",
      "ri:information-fill",
      "ri:bank-card-fill",
      "ri:wallet-3-fill",
      "ri:user-follow-fill",
      "ri:lock-2-fill",
      "ri:key-2-fill",
      "ri:calendar-event-fill",
      "ri:time-fill",
      "ri:map-pin-2-fill",
      "ri:camera-lens-fill",
      "ri:arrow-right-circle-fill",
      "ri:verified-badge-fill",
      "ri:vip-crown-2-fill",
    ],
  },
];

const QUICK_TOPICS: Array<{ label: string; query: string }> = [
  { label: "Populer", query: "" },
  { label: "Biometrik", query: "face" },
  { label: "Sidik Jari", query: "fingerprint" },
  { label: "Tiket", query: "ticket" },
  { label: "QR & Scan", query: "qr" },
  { label: "Keamanan", query: "shield" },
  { label: "Notifikasi", query: "bell" },
  { label: "Pembayaran", query: "wallet" },
  { label: "Pesawat", query: "plane" },
  { label: "Status", query: "check" },
];

const ID_TO_EN_ICON_MAP: Record<string, string> = {
  wajah: "face",
  biometrik: "fingerprint",
  "sidik jari": "fingerprint",
  ktp: "id card",
  identitas: "id card",
  tiket: "ticket",
  pesawat: "plane",
  terbang: "flight",
  kereta: "train",
  kursi: "seat",
  keamanan: "shield",
  kunci: "lock",
  notifikasi: "bell",
  lonceng: "bell",
  peringatan: "alert",
  sukses: "check",
  centang: "check",
  berhasil: "check",
  gagal: "close",
  bayar: "wallet",
  pembayaran: "credit card",
  dompet: "wallet",
  kartu: "card",
  pengguna: "user",
  orang: "user",
  profil: "user",
  kamera: "camera",
  pindai: "scan",
  kalender: "calendar",
  waktu: "clock",
  jam: "clock",
  panah: "arrow",
  lokasi: "map pin",
  peta: "map",
  cari: "search",
  pengaturan: "settings",
  bintang: "star",
  hati: "heart",
  unduh: "download",
  unggah: "upload",
  bagikan: "share",
  pesan: "mail",
  telepon: "phone",
};

// Built-in offline fallback vector icons so the icon browser NEVER crashes or shows broken boxes
export const OFFLINE_FALLBACK_ICONS: ResolvedVectorIcon[] = [
  {
    id: "lucide:scan-face",
    prefix: "lucide",
    name: "scan-face",
    viewBox: "0 0 24 24",
    body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M3 7V5a2 2 0 0 1 2-2h2m10 0h2a2 2 0 0 1 2 2v2m0 10v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M8 14s1.5 2 4 2s4-2 4-2M9 9h.01M15 9h.01"/></g>',
  },
  {
    id: "lucide:fingerprint",
    prefix: "lucide",
    name: "fingerprint",
    viewBox: "0 0 24 24",
    body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"/><path d="M14 13.12c0 2.38 0 6.38-1 8.88m4.29-1.98c.12-.6.43-2.3.5-3.02M2 12a10 10 0 0 1 18-6M2 16h.01m19.79 0c.2-.6.2-2.08.2-4a10 10 0 0 0-.25-2.2"/><path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2m2.31 12c.21-.66.45-1.32.57-2"/><path d="M9 6.8a6 6 0 0 1 9 5.2v2"/></g>',
  },
  {
    id: "lucide:shield-check",
    prefix: "lucide",
    name: "shield-check",
    viewBox: "0 0 24 24",
    body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12l2 2l4-4"/></g>',
  },
  {
    id: "lucide:ticket",
    prefix: "lucide",
    name: "ticket",
    viewBox: "0 0 24 24",
    body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2m0 10v2m0-8v2"/></g>',
  },
  {
    id: "lucide:qr-code",
    prefix: "lucide",
    name: "qr-code",
    viewBox: "0 0 24 24",
    body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><rect width="5" height="5" x="3" y="3" rx="1"/><rect width="5" height="5" x="16" y="3" rx="1"/><rect width="5" height="5" x="3" y="16" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3m5 0v.01M12 7v3a2 2 0 0 1-2 2H7m-4 0h.01M12 3h.01M12 16v.01M16 12h1m4 0v.01M12 21v-1"/></g>',
  },
  {
    id: "lucide:plane",
    prefix: "lucide",
    name: "plane",
    viewBox: "0 0 24 24",
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8L4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1l3 2l2 3l1-1v-3l3-2l3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2"/>',
  },
  {
    id: "lucide:bell-ring",
    prefix: "lucide",
    name: "bell-ring",
    viewBox: "0 0 24 24",
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9m4.3 13a1.94 1.94 0 0 0 3.4 0M4 2C2.8 3.7 2 5.7 2 8m20 0c0-2.3-.8-4.3-2-6"/>',
  },
  {
    id: "lucide:check-circle-2",
    prefix: "lucide",
    name: "check-circle-2",
    viewBox: "0 0 24 24",
    body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="m9 12l2 2l4-4"/></g>',
  },
  {
    id: "lucide:lock",
    prefix: "lucide",
    name: "lock",
    viewBox: "0 0 24 24",
    body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></g>',
  },
  {
    id: "lucide:wallet",
    prefix: "lucide",
    name: "wallet",
    viewBox: "0 0 24 24",
    body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/></g>',
  },
  {
    id: "lucide:id-card",
    prefix: "lucide",
    name: "id-card",
    viewBox: "0 0 24 24",
    body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M16 10h2m-2 4h2M6.17 15a3 3 0 0 1 5.66 0"/><circle cx="9" cy="11" r="2"/><rect width="20" height="14" x="2" y="5" rx="2"/></g>',
  },
  {
    id: "lucide:alert-circle",
    prefix: "lucide",
    name: "alert-circle",
    viewBox: "0 0 24 24",
    body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01"/></g>',
  },
  {
    id: "lucide:calendar-days",
    prefix: "lucide",
    name: "calendar-days",
    viewBox: "0 0 24 24",
    body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M8 2v4m8-4v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"/></g>',
  },
  {
    id: "lucide:user-check",
    prefix: "lucide",
    name: "user-check",
    viewBox: "0 0 24 24",
    body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m16 11l2 2l4-4"/></g>',
  },
  {
    id: "lucide:credit-card",
    prefix: "lucide",
    name: "credit-card",
    viewBox: "0 0 24 24",
    body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><rect width="20" height="14" x="2" y="5" rx="2"/><path d="M2 10h20"/></g>',
  },
  {
    id: "lucide:sparkles",
    prefix: "lucide",
    name: "sparkles",
    viewBox: "0 0 24 24",
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0zM20 3v4m2-2h-4M4 17v2m1-1H3"/>',
  },
];

const ICONIFY_HOSTS = [
  "https://api.iconify.design",
  "https://api.simplesvg.com",
  "https://api.unisvg.com",
];

const ICON_CACHE_STORAGE_KEY = "aslistudio_icon_vec_cache_v1";
const ICON_CACHE_MAX_ITEMS = 120;

export const searchResultCache = new Map<string, string[]>();
const iconVectorCache = new Map<string, ResolvedVectorIcon>();

// Seed offline fallbacks into cache only as a fallback reference map
const offlineLookup = new Map<string, ResolvedVectorIcon>(
  OFFLINE_FALLBACK_ICONS.map((ic) => [ic.id, ic])
);

let persistTimer: number | null = null;

function hydrateIconCacheFromStorage(): void {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(ICON_CACHE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    for (const item of parsed) {
      if (
        item &&
        typeof item.id === "string" &&
        typeof item.prefix === "string" &&
        typeof item.name === "string" &&
        typeof item.body === "string" &&
        typeof item.viewBox === "string"
      ) {
        iconVectorCache.set(item.id, item as ResolvedVectorIcon);
      }
    }
  } catch {
    // Ignore storage read errors / corrupted cache
  }
}

function schedulePersistIconCache(): void {
  if (typeof window === "undefined") return;
  if (persistTimer !== null) return;
  persistTimer = window.setTimeout(() => {
    persistTimer = null;
    try {
      const entries = Array.from(iconVectorCache.values()).slice(-ICON_CACHE_MAX_ITEMS);
      window.localStorage.setItem(ICON_CACHE_STORAGE_KEY, JSON.stringify(entries));
    } catch {
      // Ignore quota errors
    }
  }, 400);
}

export function getCachedVectorsForIds(iconIds: string[]): {
  cached: ResolvedVectorIcon[];
  missingCount: number;
} {
  const cached: ResolvedVectorIcon[] = [];
  let missingCount = 0;
  for (const id of iconIds) {
    const hit = iconVectorCache.get(id);
    if (hit) {
      cached.push(hit);
    } else {
      missingCount += 1;
    }
  }
  return { cached, missingCount };
}

hydrateIconCacheFromStorage();

export function sanitizeSvgFragment(rawBody: string): string {
  const wrapped = `<svg xmlns="http://www.w3.org/2000/svg">${rawBody || ""}</svg>`;
  const clean = DOMPurify.sanitize(wrapped, {
    USE_PROFILES: { svg: true, svgFilters: true },
  });
  const match = clean.match(/^<svg[^>]*>([\s\S]*)<\/svg>$/i);
  return match ? match[1] : "";
}

function normalizeIconSearchQuery(raw: string): string {
  const clean = raw.trim().toLowerCase();
  if (!clean) return "";
  if (ID_TO_EN_ICON_MAP[clean]) return ID_TO_EN_ICON_MAP[clean];
  for (const [idWord, enWord] of Object.entries(ID_TO_EN_ICON_MAP)) {
    if (clean === idWord || clean.startsWith(`${idWord} `)) {
      return clean.replace(idWord, enWord);
    }
  }
  return clean;
}

export async function fetchJsonWithFailover(path: string, signal?: AbortSignal): Promise<any> {
  let lastErr: unknown = null;
  for (const host of ICONIFY_HOSTS) {
    try {
      const res = await fetch(`${host}${path}`, { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err: any) {
      if (err?.name === "AbortError") throw err;
      lastErr = err;
    }
  }
  throw lastErr || new Error("Iconify unavailable");
}

export async function fetchIconVectorsBatch(
  iconIds: string[],
  signal?: AbortSignal
): Promise<ResolvedVectorIcon[]> {
  const missingByPrefix = new Map<string, string[]>();
  for (const id of iconIds) {
    if (iconVectorCache.has(id)) continue;
    const colon = id.indexOf(":");
    if (colon <= 0) continue;
    const prefix = id.slice(0, colon);
    const name = id.slice(colon + 1);
    if (!prefix || !name) continue;
    const list = missingByPrefix.get(prefix) || [];
    if (!list.includes(name)) list.push(name);
    missingByPrefix.set(prefix, list);
  }

  let addedAny = false;
  // Batch fetch 1 JSON request per prefix (instead of 60 separate <img> tags!)
  await Promise.all(
    Array.from(missingByPrefix.entries()).map(async ([prefix, names]) => {
      // Chunk to <= 40 names per request to keep URL short
      for (let i = 0; i < names.length; i += 40) {
        const chunk = names.slice(i, i + 40);
        try {
          const data = await fetchJsonWithFailover(
            `/${encodeURIComponent(prefix)}.json?icons=${encodeURIComponent(chunk.join(","))}`,
            signal
          );
          const defaultW = Number(data?.width) || 24;
          const defaultH = Number(data?.height) || 24;
          const iconsMap: Record<string, any> = data?.icons || {};
          const aliasesMap: Record<string, any> = data?.aliases || {};

          for (const name of chunk) {
            let iconDef = iconsMap[name];
            if (!iconDef && aliasesMap[name]?.parent) {
              iconDef = iconsMap[aliasesMap[name].parent];
            }
            if (!iconDef?.body) continue;
            const safeBody = sanitizeSvgFragment(iconDef.body);
            if (!safeBody) continue;
            const left = Number(iconDef.left) || 0;
            const top = Number(iconDef.top) || 0;
            const w = Number(iconDef.width) || defaultW;
            const h = Number(iconDef.height) || defaultH;
            const fullId = `${prefix}:${name}`;
            iconVectorCache.set(fullId, {
              id: fullId,
              prefix,
              name,
              body: safeBody,
              viewBox: `${left} ${top} ${w} ${h}`,
            });
            addedAny = true;
          }
        } catch (err: any) {
          if (err?.name === "AbortError") throw err;
          // Silently skip failed prefix chunk; fallbacks handled below
        }
      }
    })
  );

  if (addedAny) {
    schedulePersistIconCache();
  }

  const resolved: ResolvedVectorIcon[] = [];
  for (const id of iconIds) {
    const found = iconVectorCache.get(id) || offlineLookup.get(id);
    if (found) resolved.push(found);
  }
  return resolved;
}

export interface IconPackBrowserProps {
  onInsertIcon: (payload: { body: string; viewBox: string; name: string }) => void;
}

export default function IconPackBrowser({ onInsertIcon }: IconPackBrowserProps) {
  const [selectedPack, setSelectedPack] = useState<IconPackMeta["id"]>("all");
  const [query, setQuery] = useState("");
  const [resolvedIcons, setResolvedIcons] = useState<ResolvedVectorIcon[]>(() => {
    const { cached } = getCachedVectorsForIds(ICON_PACK_BUNDLES[0].defaults);
    return cached.length > 0 ? cached : OFFLINE_FALLBACK_ICONS;
  });
  const [loading, setLoading] = useState(false);
  const [usingFallback, setUsingFallback] = useState(false);
  const [gridKey, setGridKey] = useState("all::init");
  const abortRef = useRef<AbortController | null>(null);

  const activePackMeta = useMemo(
    () => ICON_PACK_BUNDLES.find((p) => p.id === selectedPack) || ICON_PACK_BUNDLES[0],
    [selectedPack]
  );

  const loadIcons = useCallback(async (rawSearch: string, packMeta: IconPackMeta) => {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const mapped = normalizeIconSearchQuery(rawSearch);
    const nextGridKey = `${packMeta.id}::${mapped}`;
    setUsingFallback(false);

    // 1. Instant 0ms render if default pack or cached search is already warm
    if (!mapped) {
      const { cached, missingCount } = getCachedVectorsForIds(packMeta.defaults);
      if (cached.length > 0) {
        setResolvedIcons(cached);
        setGridKey(nextGridKey);
      }
      if (missingCount === 0 && cached.length > 0) {
        setLoading(false);
        return;
      }
    } else {
      const cacheKey = `${packMeta.id}::${mapped}`;
      if (searchResultCache.has(cacheKey)) {
        const cachedIds = searchResultCache.get(cacheKey)!;
        const { cached, missingCount } = getCachedVectorsForIds(cachedIds);
        if (cached.length > 0 || cachedIds.length === 0) {
          setResolvedIcons(cached);
          setGridKey(nextGridKey);
        }
        if (missingCount === 0) {
          setLoading(false);
          return;
        }
      }
    }

    setLoading(true);

    try {
      let iconIds: string[] = packMeta.defaults;

      if (mapped) {
        const cacheKey = `${packMeta.id}::${mapped}`;
        if (searchResultCache.has(cacheKey)) {
          iconIds = searchResultCache.get(cacheKey)!;
        } else {
          const json = await fetchJsonWithFailover(
            `/search?query=${encodeURIComponent(mapped)}&prefixes=${encodeURIComponent(packMeta.prefixes)}&limit=64`,
            controller.signal
          );
          iconIds = Array.isArray(json?.icons) ? json.icons : [];
          searchResultCache.set(cacheKey, iconIds);
        }
      }

      if (iconIds.length === 0) {
        setResolvedIcons([]);
        setGridKey(nextGridKey);
        setLoading(false);
        return;
      }

      const vectors = await fetchIconVectorsBatch(iconIds, controller.signal);
      if (controller.signal.aborted) return;

      if (vectors.length > 0) {
        setResolvedIcons(vectors);
        setGridKey(nextGridKey);
      } else if (!mapped) {
        setResolvedIcons(OFFLINE_FALLBACK_ICONS);
        setGridKey(nextGridKey);
        setUsingFallback(true);
      } else {
        const localMatches = OFFLINE_FALLBACK_ICONS.filter((ic) =>
          ic.name.toLowerCase().includes(mapped)
        );
        setResolvedIcons(localMatches);
        setGridKey(nextGridKey);
        setUsingFallback(true);
      }
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      const localMatches = mapped
        ? OFFLINE_FALLBACK_ICONS.filter((ic) => ic.name.toLowerCase().includes(mapped))
        : OFFLINE_FALLBACK_ICONS;
      setResolvedIcons(localMatches);
      setGridKey(nextGridKey);
      setUsingFallback(true);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const mapped = normalizeIconSearchQuery(query);
    // Load instantly when opening or switching packs/Populer topic; debounce only typed searches
    if (!mapped) {
      loadIcons(query, activePackMeta);
      return;
    }
    const timer = window.setTimeout(() => {
      loadIcons(query, activePackMeta);
    }, 160);
    return () => window.clearTimeout(timer);
  }, [query, activePackMeta, loadIcons]);

  // Cancel any in-flight icon request on unmount
  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  const handleClickIcon = (icon: ResolvedVectorIcon) => {
    const prettyName = `${icon.name.replace(/-/g, " ")} (${icon.prefix})`;
    onInsertIcon({
      body: icon.body,
      viewBox: icon.viewBox,
      name: prettyName,
    });
  };

  return (
    <div className="space-y-3.5">
      {/* Search Bar */}
      <div className="relative">
        <Search size={14} className="pointer-events-none absolute left-3 top-2.5 text-sub" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari 25.000+ ikon (wajah, tiket, qr, shield...)"
          className="h-9 w-full rounded-lg border border-border bg-surface2/70 pl-9 pr-8 text-xs text-ink placeholder:text-sub/70 outline-none focus:border-brand"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
            title="Hapus pencarian"
          >
            <X size={13} />
          </button>
        )}
      </div>

      {/* 5 Icon Pack Bundle Tabs — Proportional Sizing */}
      <div className="flex flex-wrap gap-1.5">
        {ICON_PACK_BUNDLES.map((pack) => {
          const active = selectedPack === pack.id;
          return (
            <button
              key={pack.id}
              type="button"
              onClick={() => setSelectedPack(pack.id)}
              className={`h-8 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                active ? "bg-brand text-white" : "bg-surface2 text-sub hover:text-ink"
              }`}
              title={`${pack.label} · ${pack.countHint}`}
            >
              {pack.label}
            </button>
          );
        })}
      </div>

      {/* Quick Domain Topics — Proportional Sizing */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_TOPICS.map((topic) => {
          const active = query.trim().toLowerCase() === topic.query;
          return (
            <button
              key={topic.label}
              type="button"
              onClick={() => setQuery(topic.query)}
              className={`h-7 rounded-lg border px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? "border-brand bg-brand/10 text-brand"
                  : "border-border bg-surface text-sub hover:border-sub hover:text-ink"
              }`}
            >
              {topic.label}
            </button>
          );
        })}
      </div>

      {/* Status Header */}
      <div className="flex items-center justify-between gap-2 text-[11px] text-sub">
        <span className="truncate">
          {activePackMeta.label} · {activePackMeta.countHint}
        </span>
        <span className="shrink-0 tabular-nums">{resolvedIcons.length} ikon</span>
      </div>

      {usingFallback && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface2/70 px-3 py-2 text-[11px] text-sub">
          <span>Menampilkan ikon lokal.</span>
          <button
            type="button"
            onClick={() => loadIcons(query, activePackMeta)}
            className="flex items-center gap-1 font-semibold text-brand hover:underline cursor-pointer"
          >
            <RefreshCw size={11} /> Muat Ulang
          </button>
        </div>
      )}

      {/* Loading Skeleton (only when nothing is rendered yet) */}
      {loading && resolvedIcons.length === 0 && (
        <div className="grid grid-cols-4 gap-2 animate-fadeIn">
          {Array.from({ length: 16 }).map((_, i) => (
            <div key={i} className="h-14 animate-pulse rounded-xl border border-border bg-surface2/80" />
          ))}
        </div>
      )}

      {/* Empty Search Result */}
      {!loading && resolvedIcons.length === 0 && (
        <div className="rounded-xl border border-border bg-surface2/50 p-5 text-center animate-fadeIn">
          <p className="text-xs font-semibold text-ink">Ikon tidak ditemukan</p>
          <p className="mt-1 text-[11px] text-sub">
            Coba kata kunci lain seperti "face", "ticket", "shield", atau pilih "Semua Pack".
          </p>
        </div>
      )}

      {/* Crisp Inline Vector SVG Icon Grid with Smooth Fade-In */}
      {resolvedIcons.length > 0 && (
        <>
          <div
            key={gridKey}
            className={`grid grid-cols-4 gap-2 transition-opacity duration-200 ${
              loading ? "opacity-55 pointer-events-none" : "opacity-100"
            }`}
          >
            {resolvedIcons.map((icon, idx) => (
              <button
                key={icon.id}
                type="button"
                onClick={() => handleClickIcon(icon)}
                style={{ animationDelay: `${Math.min(idx, 15) * 14}ms` }}
                className="animate-icon-tile group flex h-14 flex-col items-center justify-center gap-1 rounded-xl border border-border bg-surface2/60 p-2 text-ink transition-colors hover:border-brand hover:bg-surface2 cursor-pointer"
                title={`${icon.name} (${icon.prefix}) — klik untuk menambahkan, lalu ubah warna di panel kanan`}
              >
                <svg
                  viewBox={icon.viewBox}
                  preserveAspectRatio="xMidYMid meet"
                  shapeRendering="geometricPrecision"
                  className="h-6 w-6 shrink-0 transition-transform group-hover:scale-110"
                  fill="currentColor"
                  dangerouslySetInnerHTML={{ __html: icon.body }}
                />
                <span className="max-w-full truncate text-[9px] text-sub group-hover:text-ink">
                  {icon.name.split("-").slice(0, 2).join(" ")}
                </span>
              </button>
            ))}
          </div>
          <p className="pb-2 text-center text-[10px] text-sub">
            {loading ? "Memuat ikon terbaru..." : "Klik ikon untuk masuk ke artboard, lalu atur warna solid atau gradasi di panel kanan."}
          </p>
        </>
      )}
    </div>
  );
}
