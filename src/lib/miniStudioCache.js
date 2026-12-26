import { getActiveRoomSlug, roomStorageKey } from "./roomContext";

const MINI_STUDIO_CACHE_PREFIX = "asli_mini_studio_overview_v1";
const MEM_CACHE = new Map();
const MAX_MEM_ENTRIES = 12;

function getDefaultMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function buildCacheKey(uid = null, month = null) {
  const rid = getActiveRoomSlug();
  const userScope = uid ? String(uid).trim() : "anon";
  const monthScope = String(month || getDefaultMonthKey()).trim();
  return roomStorageKey(`${MINI_STUDIO_CACHE_PREFIX}_${userScope}_${monthScope}`, rid);
}

export function readCachedMiniStudioOverview(uid = null, month = null) {
  const keysToTry = uid
    ? [buildCacheKey(uid, month), buildCacheKey(null, month)]
    : [buildCacheKey(null, month)];
  for (const key of keysToTry) {
    if (MEM_CACHE.has(key)) {
      return MEM_CACHE.get(key);
    }
  }
  if (typeof localStorage === "undefined") return null;
  for (const key of keysToTry) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && Array.isArray(parsed.templates)) {
        MEM_CACHE.set(key, parsed);
        if (uid) MEM_CACHE.set(keysToTry[0], parsed);
        return parsed;
      }
    } catch {
      // ignore storage errors
    }
  }
  return null;
}

export function writeCachedMiniStudioOverview(data, uid = null, month = null) {
  if (!data || typeof data !== "object" || !Array.isArray(data.templates)) return;
  const resolvedMonth = month || data?.anniversary_queue?.month_key || getDefaultMonthKey();
  const key = buildCacheKey(uid, resolvedMonth);
  const sharedKey = buildCacheKey(null, resolvedMonth);
  const setMem = (k) => {
    if (MEM_CACHE.has(k)) {
      MEM_CACHE.delete(k);
    } else if (MEM_CACHE.size >= MAX_MEM_ENTRIES) {
      const oldest = MEM_CACHE.keys().next().value;
      if (oldest) MEM_CACHE.delete(oldest);
    }
    MEM_CACHE.set(k, data);
  };
  setMem(key);
  if (sharedKey !== key) setMem(sharedKey);

  if (typeof localStorage === "undefined") return;
  try {
    const serialized = JSON.stringify(data);
    localStorage.setItem(key, serialized);
    if (sharedKey !== key) {
      localStorage.setItem(sharedKey, serialized);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function clearCachedMiniStudioOverview(uid = null) {
  MEM_CACHE.clear();
  if (typeof localStorage === "undefined") return;
  try {
    const prefix = uid ? `${MINI_STUDIO_CACHE_PREFIX}_${String(uid).trim()}` : MINI_STUDIO_CACHE_PREFIX;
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
