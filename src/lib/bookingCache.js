import { getActiveRoomSlug, roomStorageKey } from "./roomContext";

export const BOOKING_OVERVIEW_CACHE_KEY = "asli_booking_overview_cache_v1";
const BOOKING_OVERVIEW_SHARED_MEM = new Map();
const PENDING_PERSIST_HANDLES = new Map();

function cancelPendingPersist(memKey) {
  const handle = PENDING_PERSIST_HANDLES.get(memKey);
  if (!handle) return;
  PENDING_PERSIST_HANDLES.delete(memKey);
  if (handle.kind === "idle" && typeof cancelIdleCallback === "function") {
    cancelIdleCallback(handle.id);
  } else {
    clearTimeout(handle.id);
  }
}

function getBookingStorageKey(uid = null) {
  const rid = getActiveRoomSlug();
  const userScope = uid ? String(uid).trim() : "anon";
  return roomStorageKey(`${BOOKING_OVERVIEW_CACHE_KEY}_${userScope}`, rid);
}

export function clearCachedBookingOverview(uid = null) {
  const userScope = uid ? String(uid).trim() : null;
  for (const key of Array.from(BOOKING_OVERVIEW_SHARED_MEM.keys())) {
    const entry = BOOKING_OVERVIEW_SHARED_MEM.get(key);
    if (!userScope || entry?.uid === userScope) {
      BOOKING_OVERVIEW_SHARED_MEM.delete(key);
      cancelPendingPersist(key);
    }
  }
  if (typeof localStorage === "undefined") return;
  try {
    if (uid) {
      localStorage.removeItem(getBookingStorageKey(uid));
      return;
    }
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.includes(BOOKING_OVERVIEW_CACHE_KEY)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
}

export function readCachedBookingOverview(uid = null) {
  const rid = getActiveRoomSlug();
  const userScope = uid ? String(uid).trim() : "anon";
  const memKey = `${rid}::${userScope}`;
  const mem = BOOKING_OVERVIEW_SHARED_MEM.get(memKey);
  if (mem?.data) {
    return mem.data;
  }
  // Fallback to "anon" entry if preloaded before user scope resolved
  if (userScope !== "anon") {
    const anonMem = BOOKING_OVERVIEW_SHARED_MEM.get(`${rid}::anon`);
    if (anonMem?.data) return anonMem.data;
  }
  if (typeof localStorage === "undefined") return null;
  try {
    const raw =
      localStorage.getItem(getBookingStorageKey(uid)) ||
      (userScope !== "anon" ? localStorage.getItem(getBookingStorageKey(null)) : null);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.outlets)) {
      BOOKING_OVERVIEW_SHARED_MEM.set(memKey, {
        room: rid,
        uid: userScope,
        data: parsed,
      });
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

const MAX_BOOKING_MEM_ENTRIES = 8;
const LOCAL_BOOKINGS_PERSIST_LIMIT = 250;

function compactBookingOverviewForStorage(latest) {
  if (!latest || typeof latest !== "object") return latest;
  const bookings = Array.isArray(latest.bookings) ? latest.bookings : [];
  const invoices = Array.isArray(latest.invoices) ? latest.invoices : [];
  if (bookings.length <= 120 && invoices.length <= 120) return latest;
  return {
    ...latest,
    bookings: bookings.slice(0, LOCAL_BOOKINGS_PERSIST_LIMIT).map((b) => {
      if (!b || typeof b !== "object") return b;
      return Array.isArray(b.activity_logs) && b.activity_logs.length > 2
        ? { ...b, activity_logs: b.activity_logs.slice(-2) }
        : b;
    }),
    invoices: invoices.slice(0, LOCAL_BOOKINGS_PERSIST_LIMIT),
  };
}

export function writeCachedBookingOverview(data, uid = null) {
  if (!data || !Array.isArray(data.outlets)) return;
  const rid = getActiveRoomSlug();
  const userScope = uid ? String(uid).trim() : "anon";
  const memKey = `${rid}::${userScope}`;
  if (BOOKING_OVERVIEW_SHARED_MEM.has(memKey)) {
    BOOKING_OVERVIEW_SHARED_MEM.delete(memKey);
  } else if (BOOKING_OVERVIEW_SHARED_MEM.size >= MAX_BOOKING_MEM_ENTRIES) {
    const oldestKey = BOOKING_OVERVIEW_SHARED_MEM.keys().next().value;
    if (oldestKey) {
      BOOKING_OVERVIEW_SHARED_MEM.delete(oldestKey);
      cancelPendingPersist(oldestKey);
    }
  }
  BOOKING_OVERVIEW_SHARED_MEM.set(memKey, {
    room: rid,
    uid: userScope,
    data,
  });

  if (typeof localStorage === "undefined") return;
  cancelPendingPersist(memKey);
  const storageKey = getBookingStorageKey(uid);
  const flush = () => {
    PENDING_PERSIST_HANDLES.delete(memKey);
    const latest = BOOKING_OVERVIEW_SHARED_MEM.get(memKey)?.data;
    if (!latest) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(compactBookingOverviewForStorage(latest)));
    } catch {
      // ignore storage errors
    }
  };

  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(flush, { timeout: 1200 });
    PENDING_PERSIST_HANDLES.set(memKey, { kind: "idle", id });
  } else {
    const id = setTimeout(flush, 60);
    PENDING_PERSIST_HANDLES.set(memKey, { kind: "timeout", id });
  }
}

export function getInitialBookingOverview(uid = null) {
  return readCachedBookingOverview(uid) || null;
}
