import { getActiveRoomSlug } from "./roomContext";

export const SALES_OVERVIEW_CACHE_KEY = "asli_sales_overview_cache_v5";
const SALES_OVERVIEW_SHARED_MEM = new Map();
const MAX_SALES_MEM_ENTRIES = 16;

function purgeLegacyLocalSalesCaches() {
  if (typeof localStorage === "undefined") return;
  try {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (k === "asli_sales_overview_cache_v3" || k.includes("asli_sales_overview_cache_")) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
}

// Immediately purge any legacy plaintext Sales Pipeline caches from browser localStorage
purgeLegacyLocalSalesCaches();

function normalizePipelineKey(pipelineId = "default") {
  const clean = String(pipelineId || "default").trim();
  return clean || "default";
}

export function clearCachedSalesOverview(uid = null, pipelineId = null) {
  const userScope = uid ? String(uid).trim() : null;
  const pipeScope = pipelineId ? normalizePipelineKey(pipelineId) : null;
  for (const key of Array.from(SALES_OVERVIEW_SHARED_MEM.keys())) {
    const entry = SALES_OVERVIEW_SHARED_MEM.get(key);
    if (!userScope || entry?.uid === userScope || entry?.uid === "anon") {
      if (!pipeScope || entry?.pipelineId === pipeScope) {
        SALES_OVERVIEW_SHARED_MEM.delete(key);
      }
    }
  }
  purgeLegacyLocalSalesCaches();
}

export function readCachedSalesOverview(uid = null, pipelineId = "default") {
  const rid = getActiveRoomSlug();
  const userScope = uid ? String(uid).trim() : "anon";
  const pipeScope = normalizePipelineKey(pipelineId);
  const memKey = `${rid}::${userScope}::${pipeScope}`;
  const mem = SALES_OVERVIEW_SHARED_MEM.get(memKey);
  if (mem?.data) {
    return mem.data;
  }
  // Fall back to hover-prefetched RAM entry for the same room & pipeline if available
  if (userScope !== "anon") {
    const prefetched = SALES_OVERVIEW_SHARED_MEM.get(`${rid}::anon::${pipeScope}`);
    if (prefetched?.data) {
      return prefetched.data;
    }
  }
  return null;
}

export function writeCachedSalesOverview(data, uid = null, pipelineId = null) {
  if (!data || !Array.isArray(data.deals)) return;
  const rid = getActiveRoomSlug();
  const userScope = uid ? String(uid).trim() : "anon";
  const pipeScope = normalizePipelineKey(pipelineId || data.active_pipeline_id || "default");
  const memKey = `${rid}::${userScope}::${pipeScope}`;
  if (SALES_OVERVIEW_SHARED_MEM.has(memKey)) {
    SALES_OVERVIEW_SHARED_MEM.delete(memKey);
  } else if (SALES_OVERVIEW_SHARED_MEM.size >= MAX_SALES_MEM_ENTRIES) {
    const oldestKey = SALES_OVERVIEW_SHARED_MEM.keys().next().value;
    if (oldestKey) {
      SALES_OVERVIEW_SHARED_MEM.delete(oldestKey);
    }
  }
  SALES_OVERVIEW_SHARED_MEM.set(memKey, {
    room: rid,
    uid: userScope,
    pipelineId: pipeScope,
    data,
  });
}

export function getInitialSalesOverview(uid = null, pipelineId = "default") {
  return readCachedSalesOverview(uid, pipelineId) || null;
}
