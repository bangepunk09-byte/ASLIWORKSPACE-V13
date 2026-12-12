import { getActiveRoomSlug, roomStorageKey } from "./roomContext";

export const SALES_OVERVIEW_CACHE_KEY = "asli_sales_overview_cache_v5";
const SALES_OVERVIEW_SHARED_MEM = new Map();
const PENDING_PERSIST_HANDLES = new Map();
let cleanedLegacyV3 = false;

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
        cancelPendingPersist(key);
      }
    }
  }
  if (typeof localStorage === "undefined") return;
  try {
    if (!cleanedLegacyV3) {
      localStorage.removeItem("asli_sales_overview_cache_v3");
      cleanedLegacyV3 = true;
    }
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
  if (typeof localStorage === "undefined") return null;
  try {
    if (!cleanedLegacyV3) {
      localStorage.removeItem("asli_sales_overview_cache_v3");
      cleanedLegacyV3 = true;
    }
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

const MAX_SALES_MEM_ENTRIES = 12;
const LOCAL_DEALS_PERSIST_LIMIT = 250;

function trimLogList(list, max = 3) {
  return Array.isArray(list) && list.length > max ? list.slice(-max) : list;
}

function compactSalesOverviewForStorage(latest) {
  if (!latest || !Array.isArray(latest.deals)) return latest;
  if (latest.deals.length <= 120) return latest;
  return {
    ...latest,
    deals: latest.deals.slice(0, LOCAL_DEALS_PERSIST_LIMIT).map((d) => {
      if (!d || typeof d !== "object") return d;
      return {
        ...d,
        activities: trimLogList(d.activities, 3),
        nda_feedback_log: trimLogList(d.nda_feedback_log, 2),
        pks_feedback_log: trimLogList(d.pks_feedback_log, 2),
        invoice_feedback_log: trimLogList(d.invoice_feedback_log, 2),
        bottleneck_history: trimLogList(d.bottleneck_history, 3),
      };
    }),
  };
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
      cancelPendingPersist(oldestKey);
    }
  }
  SALES_OVERVIEW_SHARED_MEM.set(memKey, {
    room: rid,
    uid: userScope,
    pipelineId: pipeScope,
    data,
  });

  if (typeof localStorage === "undefined") return;
  cancelPendingPersist(memKey);
  const storageKey = roomStorageKey(`${SALES_OVERVIEW_CACHE_KEY}_${userScope}_${pipeScope}`, rid);
  const flush = () => {
    PENDING_PERSIST_HANDLES.delete(memKey);
    const latest = SALES_OVERVIEW_SHARED_MEM.get(memKey)?.data;
    if (!latest) return;
    try {
      if (!cleanedLegacyV3) {
        localStorage.removeItem("asli_sales_overview_cache_v3");
        cleanedLegacyV3 = true;
      }
      localStorage.setItem(storageKey, JSON.stringify(compactSalesOverviewForStorage(latest)));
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

export function getInitialSalesOverview(uid = null, pipelineId = "default") {
  return readCachedSalesOverview(uid, pipelineId) || null;
}
