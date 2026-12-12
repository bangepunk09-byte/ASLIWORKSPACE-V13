import { getActiveRoomSlug, roomStorageKey } from "./roomContext";

const MARKETING_CACHE_PREFIX = "asli_marketing_social_v3";
const MEM_CACHE = new Map();
const PENDING_PERSIST_HANDLES = new Map();
const MAX_MARKETING_MEM_ENTRIES = 8;

function cancelPendingPersist(key) {
  const handle = PENDING_PERSIST_HANDLES.get(key);
  if (!handle) return;
  PENDING_PERSIST_HANDLES.delete(key);
  if (handle.kind === "idle" && typeof cancelIdleCallback === "function") {
    cancelIdleCallback(handle.id);
  } else {
    clearTimeout(handle.id);
  }
}

function buildCacheKey(uid = null) {
  const rid = getActiveRoomSlug();
  const userScope = uid ? String(uid).trim() : "anon";
  return roomStorageKey(`${MARKETING_CACHE_PREFIX}_${userScope}`, rid);
}

export function readCachedMarketingSocial(uid = null) {
  const key = buildCacheKey(uid);
  if (MEM_CACHE.has(key)) {
    return MEM_CACHE.get(key);
  }
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && Array.isArray(parsed.brands) && Array.isArray(parsed.posts)) {
      MEM_CACHE.set(key, parsed);
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function writeCachedMarketingSocial(data, uid = null) {
  if (!data || typeof data !== "object" || !Array.isArray(data.brands)) return;
  const key = buildCacheKey(uid);
  if (MEM_CACHE.has(key)) {
    MEM_CACHE.delete(key);
  } else if (MEM_CACHE.size >= MAX_MARKETING_MEM_ENTRIES) {
    const oldestKey = MEM_CACHE.keys().next().value;
    if (oldestKey) {
      MEM_CACHE.delete(oldestKey);
      cancelPendingPersist(oldestKey);
    }
  }
  MEM_CACHE.set(key, data);
  if (typeof localStorage === "undefined") return;
  cancelPendingPersist(key);
  const flush = () => {
    PENDING_PERSIST_HANDLES.delete(key);
    const latest = MEM_CACHE.get(key);
    if (!latest) return;
    try {
      const compact =
        Array.isArray(latest.posts) && latest.posts.length > 250
          ? { ...latest, posts: latest.posts.slice(0, 250) }
          : latest;
      localStorage.setItem(key, JSON.stringify(compact));
    } catch {
      // ignore quota errors
    }
  };
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(flush, { timeout: 1200 });
    PENDING_PERSIST_HANDLES.set(key, { kind: "idle", id });
  } else {
    const id = setTimeout(flush, 60);
    PENDING_PERSIST_HANDLES.set(key, { kind: "timeout", id });
  }
}

export function clearCachedMarketingSocial(uid = null) {
  for (const key of Array.from(PENDING_PERSIST_HANDLES.keys())) {
    cancelPendingPersist(key);
  }
  MEM_CACHE.clear();
  if (typeof localStorage === "undefined") return;
  try {
    const prefix = uid ? `${MARKETING_CACHE_PREFIX}_${String(uid).trim()}` : MARKETING_CACHE_PREFIX;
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

// Keep alias exported for backward compatibility with routePreload
export const writeCachedMarketingOverview = writeCachedMarketingSocial;
