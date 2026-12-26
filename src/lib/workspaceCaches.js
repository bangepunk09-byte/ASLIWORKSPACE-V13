import { hasCompletedInitialHydrate } from "./mirrorLite";
import { getActiveRoomSlug, roomStorageKey } from "./roomContext";

// ---- Poll Cache ----
export const POLL_CACHE = {};

export function seedPollCache(poll) {
  if (poll && poll.id) {
    POLL_CACHE[poll.id] = poll;
  }
}

// ---- Chat / Conversations Cache ----
export const CHAT_CACHE = {};

const pendingStorageWrites = new Map();
const lastWrittenStorageValues = new Map();
const lastScheduledJsonRefs = new Map();
let storageFlushTimer = null;

function flushPendingStorageWrites() {
  storageFlushTimer = null;
  if (typeof localStorage === "undefined") {
    pendingStorageWrites.clear();
    return;
  }
  pendingStorageWrites.forEach((entry, key) => {
    try {
      const value =
        entry && typeof entry === "object" && entry.__jsonPending
          ? JSON.stringify(entry.data)
          : entry;
      if (value === null) {
        lastWrittenStorageValues.delete(key);
        lastScheduledJsonRefs.delete(key);
        localStorage.removeItem(key);
      } else if (lastWrittenStorageValues.get(key) !== value) {
        localStorage.setItem(key, value);
        lastWrittenStorageValues.set(key, value);
      }
    } catch {}
  });
  pendingStorageWrites.clear();
}

function scheduleFlushTimer() {
  if (!storageFlushTimer) {
    if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
      storageFlushTimer = window.requestIdleCallback(flushPendingStorageWrites, { timeout: 300 });
    } else {
      storageFlushTimer = setTimeout(flushPendingStorageWrites, 64);
    }
  }
}

export function cancelScheduledStorageWrite(key) {
  if (!key) return;
  pendingStorageWrites.delete(key);
  lastScheduledJsonRefs.delete(key);
}

export function scheduleStorageWrite(key, serializedValue) {
  if (!key) return;
  if (serializedValue !== null && lastWrittenStorageValues.get(key) === serializedValue && !pendingStorageWrites.has(key)) {
    return;
  }
  lastScheduledJsonRefs.delete(key);
  pendingStorageWrites.set(key, serializedValue);
  scheduleFlushTimer();
}

export function scheduleJsonStorageWrite(key, data) {
  if (!key) return;
  if (data === null) {
    scheduleStorageWrite(key, null);
    return;
  }
  if (typeof data === "object" && lastScheduledJsonRefs.get(key) === data) {
    return;
  }
  if (typeof data === "object") {
    lastScheduledJsonRefs.set(key, data);
  }
  pendingStorageWrites.set(key, { __jsonPending: true, data });
  scheduleFlushTimer();
}

function readPendingOrLocalList(key) {
  const pending = pendingStorageWrites.get(key);
  if (pending !== undefined) {
    if (pending === null) return null;
    if (typeof pending === "object" && pending.__jsonPending) {
      return Array.isArray(pending.data) ? pending.data : null;
    }
    if (typeof pending === "string") {
      try {
        const parsed = JSON.parse(pending);
        return Array.isArray(parsed) ? parsed : null;
      } catch {
        return null;
      }
    }
  }
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function stripMessagesFromConv(conv) {
  if (!conv || typeof conv !== "object") return conv;
  if (!("messages" in conv)) return conv;
  const { messages: _omitted, ...rest } = conv;
  return rest;
}

const unreadMessageListeners = new Set();
const countedUnreadMessageIds = new Set();

export function computeTotalUnreadMessages(convs) {
  if (!Array.isArray(convs) || convs.length === 0) return 0;
  const seen = new Set();
  let total = 0;
  for (const c of convs) {
    if (!c || !c.id || seen.has(c.id)) continue;
    seen.add(c.id);
    const n = Number(c.unread || 0);
    if (Number.isFinite(n) && n > 0) total += Math.floor(n);
  }
  return total;
}

function notifyUnreadMessages(total) {
  const safeTotal = Math.max(0, Math.floor(Number(total || 0) || 0));
  unreadMessageListeners.forEach((fn) => {
    try {
      fn(safeTotal);
    } catch {}
  });
}

export function subscribeUnreadMessages(listener) {
  if (typeof listener !== "function") return () => {};
  unreadMessageListeners.add(listener);
  return () => {
    unreadMessageListeners.delete(listener);
  };
}

export function getCachedUnreadMessagesCount(userId) {
  return computeTotalUnreadMessages(getCachedConversationList(userId));
}

export function saveConversationListCache(convs, userId) {
  if (!Array.isArray(convs)) return;
  if (convs.length === 0 && !hasCompletedInitialHydrate()) return;
  const slim = convs.map(stripMessagesFromConv);
  const rid = getActiveRoomSlug();
  CHAT_CACHE[userId ? `__convs_list_${rid}_${userId}` : `__convs_list_${rid}`] = slim;
  notifyUnreadMessages(computeTotalUnreadMessages(slim));
  if (userId) scheduleJsonStorageWrite(roomStorageKey(`circle_convs_cache_${userId}`, rid), slim);
  scheduleJsonStorageWrite(roomStorageKey("circle_convs_cache", rid), slim);
}

export function incrementConversationUnreadInCache(convId, userId, messageId = null) {
  if (!convId) return;
  if (messageId) {
    const key = `${convId}:${messageId}`;
    if (countedUnreadMessageIds.has(key)) return;
    countedUnreadMessageIds.add(key);
    if (countedUnreadMessageIds.size > 200) {
      const first = countedUnreadMessageIds.values().next().value;
      if (first) countedUnreadMessageIds.delete(first);
    }
  }
  const existing = getCachedConversationList(userId);
  if (!Array.isArray(existing) || existing.length === 0) return;
  const idx = existing.findIndex((c) => c && c.id === convId);
  if (idx === -1) return;
  const next = existing.map((c, i) =>
    i === idx ? { ...c, unread: Math.max(0, Number(c.unread || 0)) + 1 } : c
  );
  saveConversationListCache(next, userId);
}

export function markConversationReadInCache(convId, userId) {
  if (!convId) return;
  const existing = getCachedConversationList(userId);
  if (!Array.isArray(existing) || existing.length === 0) return;
  const target = existing.find((c) => c && c.id === convId);
  if (!target || !target.unread) return;
  const next = existing.map((c) => (c && c.id === convId ? { ...c, unread: 0 } : c));
  saveConversationListCache(next, userId);
}

export function getCachedConversationList(userId) {
  const rid = getActiveRoomSlug();
  const memKey = userId ? `__convs_list_${rid}_${userId}` : `__convs_list_${rid}`;
  if (Array.isArray(CHAT_CACHE[memKey])) return CHAT_CACHE[memKey];
  try {
    const saved =
      (userId && localStorage.getItem(roomStorageKey(`circle_convs_cache_${userId}`, rid))) ||
      localStorage.getItem(roomStorageKey("circle_convs_cache", rid));
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        CHAT_CACHE[memKey] = parsed;
        return parsed;
      }
    }
  } catch {}
  return null;
}

export function getLastConvsHydratedAt(userId) {
  const rid = getActiveRoomSlug();
  return CHAT_CACHE[userId ? `__convs_hydrated_at_${rid}_${userId}` : `__convs_hydrated_at_${rid}`] || 0;
}

export function clearChatCache() {
  Object.keys(CHAT_CACHE).forEach((k) => delete CHAT_CACHE[k]);
  countedUnreadMessageIds.clear();
  pendingStorageWrites.clear();
  lastWrittenStorageValues.clear();
  lastScheduledJsonRefs.clear();
  postsCacheByRoom.clear();
  trendingCacheByRoom.clear();
  groupsCache = [];
  notifyUnreadMessages(0);
}

export function getInitialMsgs(cid) {
  if (!cid) return [];
  const rid = getActiveRoomSlug();
  const memKey = `msgs_${rid}_${cid}`;
  if (CHAT_CACHE[memKey]) return CHAT_CACHE[memKey];
  try {
    const saved = localStorage.getItem(roomStorageKey(`circle_msgs_cache_${cid}`, rid));
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        CHAT_CACHE[memKey] = parsed;
        return parsed;
      }
    }
    const savedConvs = localStorage.getItem(roomStorageKey("circle_convs_cache", rid));
    if (savedConvs) {
      const arr = JSON.parse(savedConvs);
      const found = Array.isArray(arr) ? arr.find((x) => x && x.id === cid) : null;
      if (found && Array.isArray(found.messages)) {
        CHAT_CACHE[memKey] = found.messages;
        return found.messages;
      }
    }
  } catch {}
  return [];
}

export function hydrateConversationsCache(convs, userId) {
  if (!Array.isArray(convs)) return;
  const rid = getActiveRoomSlug();
  CHAT_CACHE[userId ? `__convs_hydrated_at_${rid}_${userId}` : `__convs_hydrated_at_${rid}`] = Date.now();
  convs.forEach((c) => {
    if (!c || !c.id) return;
    CHAT_CACHE[`conv_${rid}_${c.id}`] = stripMessagesFromConv(c);
    if (Array.isArray(c.messages)) {
      if (c.messages.length === 0 && !hasCompletedInitialHydrate()) {
        const existing = getInitialMsgs(c.id);
        if (existing.length > 0) return;
      }
      CHAT_CACHE[`msgs_${rid}_${c.id}`] = c.messages;
      scheduleJsonStorageWrite(roomStorageKey(`circle_msgs_cache_${c.id}`, rid), c.messages);
    }
  });
  saveConversationListCache(convs, userId);
}

export function upsertConversationInCache(conv, userId) {
  if (!conv || !conv.id) return;
  if (userId && conv.id !== `conv_circle_${userId}`) {
    const mems = Array.isArray(conv.member_ids)
      ? conv.member_ids
      : (Array.isArray(conv.members) ? conv.members : null);
    if ((mems && !mems.includes(userId)) || conv.is_member === false) {
      removeConversationFromCache(conv.id, userId);
      return;
    }
  }
  const rid = getActiveRoomSlug();
  const slimConv = stripMessagesFromConv(conv);
  const merged = { ...(CHAT_CACHE[`conv_${rid}_${conv.id}`] || {}), ...slimConv };
  CHAT_CACHE[`conv_${rid}_${conv.id}`] = merged;
  if (Array.isArray(conv.messages) && conv.messages.length > 0) {
    CHAT_CACHE[`msgs_${rid}_${conv.id}`] = conv.messages;
    scheduleJsonStorageWrite(roomStorageKey(`circle_msgs_cache_${conv.id}`, rid), conv.messages);
  }
  try {
    const key = roomStorageKey(userId ? `circle_convs_cache_${userId}` : "circle_convs_cache", rid);
    const fallbackKey = roomStorageKey("circle_convs_cache", rid);
    const memKey = userId ? `__convs_list_${rid}_${userId}` : `__convs_list_${rid}`;
    const list =
      (Array.isArray(CHAT_CACHE[memKey]) ? CHAT_CACHE[memKey] : null) ||
      readPendingOrLocalList(key) ||
      readPendingOrLocalList(fallbackKey) ||
      [];
    if (Array.isArray(list)) {
      const idx = list.findIndex((c) => c && c.id === conv.id);
      const next = idx !== -1
        ? list.map((c, i) => (i === idx ? stripMessagesFromConv({ ...c, ...merged }) : stripMessagesFromConv(c)))
        : [merged, ...list.map(stripMessagesFromConv)];
      CHAT_CACHE[memKey] = next;
      notifyUnreadMessages(computeTotalUnreadMessages(next));
      if (userId) scheduleJsonStorageWrite(roomStorageKey(`circle_convs_cache_${userId}`, rid), next);
      scheduleJsonStorageWrite(fallbackKey, next);
    }
  } catch {}
}

export function removeConversationFromCache(convId, userId) {
  if (!convId) return;
  const rid = getActiveRoomSlug();
  delete CHAT_CACHE[`conv_${rid}_${convId}`];
  delete CHAT_CACHE[`msgs_${rid}_${convId}`];
  try {
    const msgsKey = roomStorageKey(`circle_msgs_cache_${convId}`, rid);
    cancelScheduledStorageWrite(msgsKey);
    localStorage.removeItem(msgsKey);
    const keys = [
      userId ? roomStorageKey(`circle_convs_cache_${userId}`, rid) : null,
      roomStorageKey("circle_convs_cache", rid),
    ].filter(Boolean);
    let latestNext = null;
    keys.forEach((key) => {
      const list = readPendingOrLocalList(key);
      if (Array.isArray(list)) {
        const next = list.filter((c) => c && c.id !== convId);
        latestNext = next;
        cancelScheduledStorageWrite(key);
        localStorage.setItem(key, JSON.stringify(next));
      }
    });
    if (Array.isArray(latestNext)) {
      CHAT_CACHE[userId ? `__convs_list_${rid}_${userId}` : `__convs_list_${rid}`] = latestNext;
      notifyUnreadMessages(computeTotalUnreadMessages(latestNext));
    }
  } catch {}
}

export function purgeDeletedUserConversationsFromCache(deletedUserId, currentUserId) {
  if (!deletedUserId) return;
  const delUid = String(deletedUserId).trim();
  const rid = getActiveRoomSlug();
  const memListKey = currentUserId ? `__convs_list_${rid}_${currentUserId}` : `__convs_list_${rid}`;
  const idsToPurge = new Set([`conv_circle_${delUid}`]);

  const scanConvList = (list) => {
    if (!Array.isArray(list)) return;
    for (const c of list) {
      if (!c || !c.id) continue;
      const cid = String(c.id);
      if (cid === `conv_circle_${delUid}`) {
        idsToPurge.add(cid);
        continue;
      }
      if (c.type === "dm") {
        const rawMems = Array.isArray(c.member_ids) ? c.member_ids : (Array.isArray(c.members) ? c.members : []);
        const cleanMems = Array.from(new Set(rawMems.map((x) => String(x || "").trim()).filter((x) => Boolean(x) && x !== "user_circle_assistant")));
        if (cleanMems.includes(delUid) || (cleanMems.length < 2 && !c.is_self_dm)) {
          idsToPurge.add(cid);
        }
      }
    }
  };

  scanConvList(CHAT_CACHE[memListKey]);
  Object.keys(CHAT_CACHE).forEach((k) => {
    if (k.startsWith(`conv_${rid}_`) && CHAT_CACHE[k]) {
      scanConvList([CHAT_CACHE[k]]);
    }
  });

  try {
    const keys = [
      currentUserId ? roomStorageKey(`circle_convs_cache_${currentUserId}`, rid) : null,
      roomStorageKey("circle_convs_cache", rid),
    ].filter(Boolean);
    keys.forEach((key) => {
      const list = readPendingOrLocalList(key);
      if (list) scanConvList(list);
    });
  } catch {}

  if (Array.isArray(CHAT_CACHE[memListKey])) {
    CHAT_CACHE[memListKey] = CHAT_CACHE[memListKey].filter((c) => c && !idsToPurge.has(String(c.id)));
  }

  idsToPurge.forEach((cid) => removeConversationFromCache(cid, currentUserId));
}

export function clearConversationMessagesCache(convId, userId) {
  if (!convId) return;
  const rid = getActiveRoomSlug();
  CHAT_CACHE[`msgs_${rid}_${convId}`] = [];
  if (CHAT_CACHE[`conv_${rid}_${convId}`]) {
    CHAT_CACHE[`conv_${rid}_${convId}`] = {
      ...CHAT_CACHE[`conv_${rid}_${convId}`],
      last_message_preview: "",
      unread: 0,
    };
  }
  try {
    const msgsKey = roomStorageKey(`circle_msgs_cache_${convId}`, rid);
    cancelScheduledStorageWrite(msgsKey);
    localStorage.setItem(msgsKey, "[]");
    const keys = [
      userId ? roomStorageKey(`circle_convs_cache_${userId}`, rid) : null,
      roomStorageKey("circle_convs_cache", rid),
    ].filter(Boolean);
    keys.forEach((key) => {
      const list = readPendingOrLocalList(key);
      if (Array.isArray(list)) {
        const next = list.map((c) =>
          c && c.id === convId
            ? { ...stripMessagesFromConv(c), last_message_preview: "", unread: 0 }
            : stripMessagesFromConv(c)
        );
        cancelScheduledStorageWrite(key);
        localStorage.setItem(key, JSON.stringify(next));
      }
    });
  } catch {}
}

export function appendMessageToCache(msg) {
  if (!msg || !msg.conversation_id) return;
  const rid = getActiveRoomSlug();
  const cid = msg.conversation_id;
  const existing = getInitialMsgs(cid);
  const idx = existing.findIndex((m) => m.id === msg.id);
  const next = idx !== -1
    ? existing.map((m, i) => (i === idx ? msg : m))
    : [...existing, msg];
  CHAT_CACHE[`msgs_${rid}_${cid}`] = next;
  scheduleJsonStorageWrite(roomStorageKey(`circle_msgs_cache_${cid}`, rid), next);
}

export function updateMessageInCache(msg) {
  if (!msg || !msg.conversation_id) return;
  const rid = getActiveRoomSlug();
  const cid = msg.conversation_id;
  const existing = getInitialMsgs(cid);
  const next = existing.map((m) => (m.id === msg.id ? msg : m));
  CHAT_CACHE[`msgs_${rid}_${cid}`] = next;
  scheduleJsonStorageWrite(roomStorageKey(`circle_msgs_cache_${cid}`, rid), next);
}

// ---- Posts / Beranda Feed Cache ----
const postsCacheByRoom = new Map();
const trendingCacheByRoom = new Map();

function readRoomPostsFromStorage(rid) {
  try {
    const scopedKey = roomStorageKey("circle_cache_posts_feed", rid);
    const saved =
      localStorage.getItem(scopedKey) ||
      (rid === "asli-workspace" ? localStorage.getItem("circle_cache_posts_feed") : null);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch {}
  return [];
}

function readRoomTrendingFromStorage(rid) {
  try {
    const scopedKey = roomStorageKey("circle_cache_trending", rid);
    const saved =
      localStorage.getItem(scopedKey) ||
      (rid === "asli-workspace" ? localStorage.getItem("circle_cache_trending") : null);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch {}
  return [];
}

export function getPostsCache() {
  const rid = getActiveRoomSlug();
  if (postsCacheByRoom.has(rid)) {
    return postsCacheByRoom.get(rid);
  }
  const loaded = readRoomPostsFromStorage(rid);
  if (loaded.length > 0) {
    postsCacheByRoom.set(rid, loaded);
  }
  return loaded;
}

export function setPostsCache(next) {
  const rid = getActiveRoomSlug();
  if (Array.isArray(next)) {
    postsCacheByRoom.set(rid, next);
    scheduleJsonStorageWrite(roomStorageKey("circle_cache_posts_feed", rid), next);
    return next;
  }
  return getPostsCache();
}

export function getTrendingCache() {
  const rid = getActiveRoomSlug();
  if (trendingCacheByRoom.has(rid)) {
    return trendingCacheByRoom.get(rid);
  }
  const loaded = readRoomTrendingFromStorage(rid);
  if (loaded.length > 0) {
    trendingCacheByRoom.set(rid, loaded);
  }
  return loaded;
}

export function setTrendingCache(next) {
  const rid = getActiveRoomSlug();
  if (Array.isArray(next)) {
    trendingCacheByRoom.set(rid, next);
    scheduleJsonStorageWrite(roomStorageKey("circle_cache_trending", rid), next);
    return next;
  }
  return getTrendingCache();
}

export function hydratePostsCache(posts, trending) {
  const rid = getActiveRoomSlug();
  if (Array.isArray(posts)) {
    postsCacheByRoom.set(rid, posts);
    posts.forEach((p) => {
      if (p?.poll) seedPollCache(p.poll);
    });
    scheduleJsonStorageWrite(roomStorageKey("circle_cache_posts_feed", rid), posts);
  }
  if (Array.isArray(trending)) {
    trendingCacheByRoom.set(rid, trending);
    scheduleJsonStorageWrite(roomStorageKey("circle_cache_trending", rid), trending);
  }
}

// ---- Groups Cache ----
let groupsCache = [];

function getGroupsCacheKey(userId, rid = getActiveRoomSlug()) {
  return roomStorageKey(userId ? `circle_groups_cache_${userId}` : "circle_groups_cache", rid);
}

export function getGroupsCache() {
  return groupsCache;
}

export function setGroupsCache(next) {
  if (Array.isArray(next)) groupsCache = next;
  return groupsCache;
}

export function readGroupsCacheForUser(userId) {
  try {
    const saved = localStorage.getItem(getGroupsCacheKey(userId));
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed.filter((g) => {
          if (!g || !g.id) return false;
          const mems = Array.isArray(g.member_ids) ? g.member_ids : [];
          const isMem = userId ? mems.includes(userId) : Boolean(g.is_member);
          return isMem || Boolean(g.has_invitation);
        });
      }
    }
  } catch {}
  return [];
}

export function hydrateGroupsCache(arr, userId) {
  if (!Array.isArray(arr)) return;
  const filtered = arr.filter((g) => g && g.id && (g.is_member || g.has_invitation));
  groupsCache = filtered;
  scheduleJsonStorageWrite(getGroupsCacheKey(userId), filtered);
}

export function upsertGroupInCache(group, userId) {
  if (!group || !group.id) return groupsCache;
  const mems = Array.isArray(group.member_ids) ? group.member_ids : null;
  const isMember = mems && userId ? mems.includes(userId) : Boolean(group.is_member);
  const hasInvite = Boolean(group.has_invitation);
  let next;
  if (!isMember && !hasInvite) {
    next = groupsCache.filter((g) => g.id !== group.id);
  } else {
    const idx = groupsCache.findIndex((g) => g.id === group.id);
    next = idx !== -1
      ? groupsCache.map((g, i) => (i === idx ? { ...g, ...group, is_member: isMember } : g))
      : [{ ...group, is_member: isMember }, ...groupsCache];
  }
  groupsCache = next;
  scheduleJsonStorageWrite(getGroupsCacheKey(userId), next);
  return next;
}

export function removeGroupFromCache(groupId, userId) {
  if (!groupId) return groupsCache;
  const rid = getActiveRoomSlug();
  const next = groupsCache.filter((g) => g && g.id !== groupId);
  groupsCache = next;
  try {
    const keys = [getGroupsCacheKey(userId, rid), roomStorageKey("circle_groups_cache", rid)];
    keys.forEach((key) => {
      const raw = localStorage.getItem(key);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        localStorage.setItem(key, JSON.stringify(parsed.filter((g) => g && g.id !== groupId)));
      }
    });
  } catch {}
  return next;
}
