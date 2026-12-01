import { getActiveRoomSlug, roomStorageKey } from "./roomContext";

export const SALES_OVERVIEW_CACHE_KEY = "asli_sales_overview_cache_v4";
let SALES_OVERVIEW_SHARED_MEM = null;

function getSalesOverviewStorageKey(uid = null) {
  const rid = getActiveRoomSlug();
  const userScope = uid ? String(uid).trim() : "anon";
  return roomStorageKey(`${SALES_OVERVIEW_CACHE_KEY}_${userScope}`, rid);
}

export function clearCachedSalesOverview(uid = null) {
  SALES_OVERVIEW_SHARED_MEM = null;
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem("asli_sales_overview_cache_v3");
    if (uid) {
      localStorage.removeItem(getSalesOverviewStorageKey(uid));
      return;
    }
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.includes("asli_sales_overview_cache_")) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
}

export function readCachedSalesOverview(uid = null) {
  const rid = getActiveRoomSlug();
  const userScope = uid ? String(uid).trim() : "anon";
  if (
    SALES_OVERVIEW_SHARED_MEM &&
    SALES_OVERVIEW_SHARED_MEM.room === rid &&
    SALES_OVERVIEW_SHARED_MEM.uid === userScope
  ) {
    return SALES_OVERVIEW_SHARED_MEM.data;
  }
  try {
    localStorage.removeItem("asli_sales_overview_cache_v3");
    const raw = localStorage.getItem(getSalesOverviewStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.deals)) {
      SALES_OVERVIEW_SHARED_MEM = { room: rid, uid: userScope, data: parsed };
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function writeCachedSalesOverview(data, uid = null) {
  if (!data || !Array.isArray(data.deals)) return;
  const rid = getActiveRoomSlug();
  const userScope = uid ? String(uid).trim() : "anon";
  SALES_OVERVIEW_SHARED_MEM = { room: rid, uid: userScope, data };
  try {
    localStorage.removeItem("asli_sales_overview_cache_v3");
    localStorage.setItem(getSalesOverviewStorageKey(uid), JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

export function getInitialSalesOverview(uid = null) {
  return readCachedSalesOverview(uid) || null;
}
