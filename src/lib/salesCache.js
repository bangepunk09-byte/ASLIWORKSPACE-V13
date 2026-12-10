import { getActiveRoomSlug, roomStorageKey } from "./roomContext";

export const SALES_OVERVIEW_CACHE_KEY = "asli_sales_overview_cache_v5";
const SALES_OVERVIEW_SHARED_MEM = new Map();

function normalizePipelineKey(pipelineId = "default") {
  const clean = String(pipelineId || "default").trim();
  return clean || "default";
}

function getSalesOverviewStorageKey(uid = null, pipelineId = "default") {
  const rid = getActiveRoomSlug();
  const userScope = uid ? String(uid).trim() : "anon";
  const pipeScope = normalizePipelineKey(pipelineId);
  return roomStorageKey(`${SALES_OVERVIEW_CACHE_KEY}_${userScope}_${pipeScope}`, rid);
}

export function clearCachedSalesOverview(uid = null, pipelineId = null) {
  const userScope = uid ? String(uid).trim() : null;
  const pipeScope = pipelineId ? normalizePipelineKey(pipelineId) : null;
  for (const key of Array.from(SALES_OVERVIEW_SHARED_MEM.keys())) {
    const entry = SALES_OVERVIEW_SHARED_MEM.get(key);
    if (!userScope || entry?.uid === userScope) {
      if (!pipeScope || entry?.pipelineId === pipeScope) {
        SALES_OVERVIEW_SHARED_MEM.delete(key);
      }
    }
  }
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem("asli_sales_overview_cache_v3");
    if (uid && pipeScope) {
      localStorage.removeItem(getSalesOverviewStorageKey(uid, pipeScope));
      return;
    }
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (k.includes("asli_sales_overview_cache_")) {
        if (!userScope || k.includes(`_${userScope}_`) || k.endsWith(`_${userScope}`)) {
          keysToRemove.push(k);
        }
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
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
  try {
    localStorage.removeItem("asli_sales_overview_cache_v3");
    const raw = localStorage.getItem(getSalesOverviewStorageKey(uid, pipeScope));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.deals)) {
      SALES_OVERVIEW_SHARED_MEM.set(memKey, {
        room: rid,
        uid: userScope,
        pipelineId: pipeScope,
        data: parsed,
      });
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function writeCachedSalesOverview(data, uid = null, pipelineId = null) {
  if (!data || !Array.isArray(data.deals)) return;
  const rid = getActiveRoomSlug();
  const userScope = uid ? String(uid).trim() : "anon";
  const pipeScope = normalizePipelineKey(pipelineId || data.active_pipeline_id || "default");
  const memKey = `${rid}::${userScope}::${pipeScope}`;
  SALES_OVERVIEW_SHARED_MEM.set(memKey, {
    room: rid,
    uid: userScope,
    pipelineId: pipeScope,
    data,
  });
  try {
    localStorage.removeItem("asli_sales_overview_cache_v3");
    localStorage.setItem(getSalesOverviewStorageKey(uid, pipeScope), JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

export function getInitialSalesOverview(uid = null, pipelineId = "default") {
  return readCachedSalesOverview(uid, pipelineId) || null;
}
