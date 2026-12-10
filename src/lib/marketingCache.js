import { getActiveRoomSlug, roomStorageKey } from "./roomContext";

const MARKETING_CACHE_PREFIX = "asli_marketing_overview_v2";
const MEM_CACHE = new Map();

function buildCacheKey(uid = null, range = "4w", brand = "all") {
  const rid = getActiveRoomSlug();
  const userScope = uid ? String(uid).trim() : "anon";
  const r = String(range || "4w").trim();
  const b = String(brand || "all").trim();
  return roomStorageKey(`${MARKETING_CACHE_PREFIX}_${userScope}_${r}_${b}`, rid);
}

export function readCachedMarketingOverview(uid = null, range = "4w", brand = "all") {
  const key = buildCacheKey(uid, range, brand);
  if (MEM_CACHE.has(key)) {
    return MEM_CACHE.get(key);
  }
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && parsed.kpis) {
      MEM_CACHE.set(key, parsed);
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function writeCachedMarketingOverview(data, uid = null, range = "4w", brand = "all") {
  if (!data || typeof data !== "object" || !data.kpis) return;
  const key = buildCacheKey(uid, range, brand);
  MEM_CACHE.set(key, data);
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // ignore quota / storage errors
  }
}

export function clearCachedMarketingOverview(uid = null) {
  MEM_CACHE.clear();
  if (typeof localStorage === "undefined") return;
  try {
    const prefix = uid ? `${MARKETING_CACHE_PREFIX}_${String(uid).trim()}_` : MARKETING_CACHE_PREFIX;
    const toRemove = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.includes(prefix)) toRemove.push(k);
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
}
