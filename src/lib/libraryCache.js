import { getActiveRoomSlug } from "./roomContext";

const LIBRARY_OVERVIEW_MEM = new Map();
const MAX_MEM_ENTRIES = 12;

export function clearCachedLibraryOverview(uid = null) {
  const userScope = uid ? String(uid).trim() : null;
  for (const key of Array.from(LIBRARY_OVERVIEW_MEM.keys())) {
    const entry = LIBRARY_OVERVIEW_MEM.get(key);
    if (!userScope || entry?.uid === userScope || entry?.uid === "anon") {
      LIBRARY_OVERVIEW_MEM.delete(key);
    }
  }
}

export function readCachedLibraryOverview(uid = null) {
  const rid = getActiveRoomSlug();
  const userScope = uid ? String(uid).trim() : "anon";
  const exact = LIBRARY_OVERVIEW_MEM.get(`${rid}::${userScope}`);
  if (exact?.data) return exact.data;
  if (userScope !== "anon") {
    const prefetched = LIBRARY_OVERVIEW_MEM.get(`${rid}::anon`);
    if (prefetched?.data) return prefetched.data;
  }
  return null;
}

export function writeCachedLibraryOverview(data, uid = null) {
  if (!data || typeof data !== "object" || !data.summary) return;
  const rid = getActiveRoomSlug();
  const userScope = uid ? String(uid).trim() : "anon";
  const memKey = `${rid}::${userScope}`;
  if (LIBRARY_OVERVIEW_MEM.has(memKey)) {
    LIBRARY_OVERVIEW_MEM.delete(memKey);
  } else if (LIBRARY_OVERVIEW_MEM.size >= MAX_MEM_ENTRIES) {
    const oldestKey = LIBRARY_OVERVIEW_MEM.keys().next().value;
    if (oldestKey) LIBRARY_OVERVIEW_MEM.delete(oldestKey);
  }
  LIBRARY_OVERVIEW_MEM.set(memKey, {
    room: rid,
    uid: userScope,
    data,
    updatedAt: Date.now(),
  });
}
