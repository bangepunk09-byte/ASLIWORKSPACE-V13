import { api } from "./api";
import { getActiveRoomSlug } from "./roomContext";

// Strictly user-scoped & room-scoped in-memory cache for zero-delay Quarterly Wrapped opens
const wrappedMemoryCache = new Map();
const wrappedInFlight = new Map();

function buildCacheKey(userId, quarterKey = "") {
  const room = getActiveRoomSlug() || "asli-workspace";
  const uid = String(userId || "").trim();
  const q = String(quarterKey || "default").trim().toUpperCase() || "DEFAULT";
  return `${room}::${uid}::${q}`;
}

export function getCachedWrapped(userId, quarterKey = "") {
  if (!userId) return null;
  const key = buildCacheKey(userId, quarterKey);
  const entry = wrappedMemoryCache.get(key);
  if (!entry) return null;
  // Double-check strict user isolation before returning
  if (entry.data?.personal_wrapped?.user?.user_id && String(entry.data.personal_wrapped.user.user_id) !== String(userId)) {
    wrappedMemoryCache.delete(key);
    return null;
  }
  return entry.data;
}

export function setCachedWrapped(userId, quarterKey, data) {
  if (!userId || !data || typeof data !== "object") return;
  // Verify payload belongs strictly to this user
  const payloadUid = data?.personal_wrapped?.user?.user_id || data?.my_highlight?.user?.user_id;
  if (payloadUid && String(payloadUid) !== String(userId)) return;

  const entry = { data, fetchedAt: Date.now() };
  wrappedMemoryCache.set(buildCacheKey(userId, quarterKey || "default"), entry);
  if (data?.quarter_meta?.key) {
    wrappedMemoryCache.set(buildCacheKey(userId, data.quarter_meta.key), entry);
  }
}

export function prefetchWrapped(userId, quarterKey = "", { force = false } = {}) {
  if (!userId) return Promise.resolve(null);
  const key = buildCacheKey(userId, quarterKey);
  if (!force) {
    const existing = wrappedMemoryCache.get(key);
    // Reuse fresh cache (< 2 min old)
    if (existing && Date.now() - existing.fetchedAt < 120_000) {
      return Promise.resolve(existing.data);
    }
  }
  if (wrappedInFlight.has(key)) {
    return wrappedInFlight.get(key);
  }
  const url = quarterKey
    ? `/wrapped/quarterly?quarter=${encodeURIComponent(quarterKey)}`
    : "/wrapped/quarterly";
  const req = api
    .get(url)
    .then((res) => {
      const data = res?.data || null;
      if (data) setCachedWrapped(userId, quarterKey, data);
      return data;
    })
    .catch(() => null)
    .finally(() => {
      wrappedInFlight.delete(key);
    });
  wrappedInFlight.set(key, req);
  return req;
}

export function clearWrappedCache() {
  wrappedMemoryCache.clear();
  wrappedInFlight.clear();
}
