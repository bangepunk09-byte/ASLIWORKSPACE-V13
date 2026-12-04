import { getAuthUserId } from "./api";
import { getActiveRoomSlug } from "./roomContext";

export const DRAFT_TTL_MS = 24 * 60 * 60 * 1000; // 24 jam sejak terakhir diketik
export const DRAFT_KEY_PREFIX = "asli_draft_v1:";
export const DRAFT_EVENT_NAME = "asli:draft-changed";

const SENSITIVE_FIELD_RX = /password|passcode|\bpin\b|secret|token|\botp\b|recovery|private_?key|api_?key|\bcvv\b|card_?number/i;

let activeDraftUserId = null;
const pendingWrites = new Map(); // fullKey -> { scopeKey, roomSlug, userId, record, timer }
const listeners = new Set();
let lifecycleListenersBound = false;

export function setDraftActiveUserId(uid) {
  const next = uid ? String(uid).trim() : null;
  if (activeDraftUserId !== next) {
    flushAllDrafts();
    activeDraftUserId = next;
    schedulePruneExpiredDrafts();
    emitDraftEvent({ type: "user-changed", userId: next });
  }
}

export function getDraftActiveUserId() {
  if (activeDraftUserId) return activeDraftUserId;
  const authUid = getAuthUserId();
  if (authUid) return String(authUid).trim();
  if (typeof window !== "undefined") {
    try {
      const rid = getActiveRoomSlug();
      const prefix = rid === "asli-workspace" ? "" : `asli_w_${rid}__`;
      const raw = sessionStorage.getItem(`${prefix}circle_tab_session_cache`) || localStorage.getItem(`${prefix}circle_session_cache`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.user?.user_id) return String(parsed.user.user_id).trim();
      }
    } catch {}
  }
  return null;
}

export function buildDraftStorageKey(scopeKey, opts = {}) {
  const roomSlug = String(opts.roomSlug || getActiveRoomSlug() || "asli-workspace").trim() || "asli-workspace";
  const userId = String(opts.userId || getDraftActiveUserId() || "").trim();
  const cleanScope = String(scopeKey || "").trim();
  if (!userId || !cleanScope) return null;
  return `${DRAFT_KEY_PREFIX}${roomSlug}:${userId}:${cleanScope}`;
}

export function stripSensitiveFields(input, depth = 0) {
  if (depth > 8 || input == null) return input;
  if (typeof input === "string" || typeof input === "number" || typeof input === "boolean") return input;
  if (Array.isArray(input)) {
    return input.map((item) => stripSensitiveFields(item, depth + 1));
  }
  if (typeof input === "object") {
    const out = {};
    for (const [k, v] of Object.entries(input)) {
      if (SENSITIVE_FIELD_RX.test(k)) continue;
      if (k === "preview" && typeof v === "string" && v.startsWith("blob:")) continue;
      if (v === undefined || typeof v === "function") continue;
      out[k] = stripSensitiveFields(v, depth + 1);
    }
    return out;
  }
  return undefined;
}

export function isDraftValueEmpty(value, meta) {
  const hasMetaFiles = Array.isArray(meta?.files) && meta.files.some((f) => f && f.id && !f.uploading);
  const hasReply = Boolean(meta?.reply?.id);
  const hasTag = Boolean(meta?.tag_id || meta?.tagId);
  if (hasMetaFiles || hasReply || hasTag) return false;
  if (value == null) return true;
  if (typeof value === "string") return value.trim().length === 0;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "object") {
    return Object.values(value).every((v) => {
      if (v == null || v === false) return true;
      if (typeof v === "string") return v.trim().length === 0;
      if (Array.isArray(v)) return v.length === 0;
      if (typeof v === "object") return isDraftValueEmpty(v, null);
      return false;
    });
  }
  return false;
}

function emitDraftEvent(detail) {
  for (const fn of listeners) {
    try {
      fn(detail);
    } catch {}
  }
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent(DRAFT_EVENT_NAME, { detail }));
    } catch {}
  }
}

export function subscribeDraftChanges(fn) {
  if (typeof fn !== "function") return () => {};
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function removeKeyFromStorage(fullKey) {
  if (typeof window === "undefined" || !fullKey) return;
  try {
    localStorage.removeItem(fullKey);
  } catch {}
}

function commitPendingEntry(fullKey) {
  const entry = pendingWrites.get(fullKey);
  if (!entry) return;
  if (entry.timer) {
    clearTimeout(entry.timer);
    entry.timer = null;
  }
  pendingWrites.delete(fullKey);
  if (typeof window === "undefined") return;
  try {
    if (!entry.record) {
      localStorage.removeItem(fullKey);
    } else {
      localStorage.setItem(fullKey, JSON.stringify(entry.record));
    }
  } catch {}
}

export function flushAllDrafts() {
  if (pendingWrites.size === 0) return;
  const keys = Array.from(pendingWrites.keys());
  for (const fullKey of keys) {
    commitPendingEntry(fullKey);
  }
}

export function flushDraft(scopeKey, opts = {}) {
  const fullKey = buildDraftStorageKey(scopeKey, opts);
  if (!fullKey) return;
  if (pendingWrites.has(fullKey)) {
    commitPendingEntry(fullKey);
  }
}

function ensureLifecycleListeners() {
  if (lifecycleListenersBound || typeof window === "undefined") return;
  lifecycleListenersBound = true;
  window.addEventListener("pagehide", flushAllDrafts);
  window.addEventListener("beforeunload", flushAllDrafts);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      flushAllDrafts();
    }
  });
}

function parseValidRecord(raw, fullKey) {
  if (!raw) return null;
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== "object") {
      if (fullKey) removeKeyFromStorage(fullKey);
      return null;
    }
    const now = Date.now();
    const expiresAt = Number(parsed.expiresAt || 0);
    if (!expiresAt || Number.isNaN(expiresAt) || expiresAt <= now) {
      if (fullKey) removeKeyFromStorage(fullKey);
      return null;
    }
    return parsed;
  } catch {
    if (fullKey) removeKeyFromStorage(fullKey);
    return null;
  }
}

export function readDraft(scopeKey, opts = {}) {
  if (typeof window === "undefined") return null;
  ensureLifecycleListeners();
  const fullKey = buildDraftStorageKey(scopeKey, opts);
  if (!fullKey) return null;
  const pending = pendingWrites.get(fullKey);
  if (pending) {
    return parseValidRecord(pending.record, fullKey);
  }
  try {
    const raw = localStorage.getItem(fullKey);
    return parseValidRecord(raw, fullKey);
  } catch {
    return null;
  }
}

function buildRecord(value, meta, opts = {}) {
  const cleanValue = stripSensitiveFields(value);
  const cleanMeta = meta ? stripSensitiveFields(meta) : null;
  if (!opts.allowEmpty && isDraftValueEmpty(cleanValue, cleanMeta)) {
    return null;
  }
  const now = Date.now();
  return {
    v: 1,
    value: cleanValue,
    meta: cleanMeta,
    updatedAt: now,
    expiresAt: now + (Number(opts.ttlMs) > 0 ? Number(opts.ttlMs) : DRAFT_TTL_MS),
  };
}

export function writeDraftNow(scopeKey, payload, opts = {}) {
  if (typeof window === "undefined") return null;
  ensureLifecycleListeners();
  const fullKey = buildDraftStorageKey(scopeKey, opts);
  if (!fullKey) return null;

  const existingPending = pendingWrites.get(fullKey);
  if (existingPending?.timer) clearTimeout(existingPending.timer);
  pendingWrites.delete(fullKey);

  const value = payload && typeof payload === "object" && "value" in payload && ("meta" in payload || Object.keys(payload).length <= 2)
    ? payload.value
    : payload;
  const meta = payload && typeof payload === "object" && "meta" in payload ? payload.meta : opts.meta || null;

  const record = buildRecord(value, meta, opts);
  const roomSlug = String(opts.roomSlug || getActiveRoomSlug() || "asli-workspace").trim();
  const userId = String(opts.userId || getDraftActiveUserId() || "").trim();

  if (!record) {
    removeKeyFromStorage(fullKey);
    emitDraftEvent({ type: "cleared", fullKey, scopeKey, roomSlug, userId, record: null });
    return null;
  }

  try {
    localStorage.setItem(fullKey, JSON.stringify(record));
  } catch {}
  emitDraftEvent({ type: "updated", fullKey, scopeKey, roomSlug, userId, record });
  return record;
}

export function scheduleDraftWrite(scopeKey, payload, opts = {}) {
  if (typeof window === "undefined") return;
  ensureLifecycleListeners();
  const fullKey = buildDraftStorageKey(scopeKey, opts);
  if (!fullKey) return;

  const value = payload && typeof payload === "object" && "value" in payload && ("meta" in payload || Object.keys(payload).length <= 2)
    ? payload.value
    : payload;
  const meta = payload && typeof payload === "object" && "meta" in payload ? payload.meta : opts.meta || null;

  const record = buildRecord(value, meta, opts);
  const roomSlug = String(opts.roomSlug || getActiveRoomSlug() || "asli-workspace").trim();
  const userId = String(opts.userId || getDraftActiveUserId() || "").trim();

  if (!record) {
    clearDraft(scopeKey, opts);
    return;
  }

  const prev = pendingWrites.get(fullKey);
  if (prev?.timer) clearTimeout(prev.timer);

  const delayMs = typeof opts.delayMs === "number" ? opts.delayMs : 280;
  if (delayMs <= 0) {
    pendingWrites.delete(fullKey);
    try {
      localStorage.setItem(fullKey, JSON.stringify(record));
    } catch {}
    emitDraftEvent({ type: "updated", fullKey, scopeKey, roomSlug, userId, record });
    return;
  }

  const timer = setTimeout(() => {
    commitPendingEntry(fullKey);
  }, delayMs);

  pendingWrites.set(fullKey, { scopeKey, roomSlug, userId, record, timer });
  emitDraftEvent({ type: "updated", fullKey, scopeKey, roomSlug, userId, record });
}

export function clearDraft(scopeKey, opts = {}) {
  if (typeof window === "undefined") return;
  const fullKey = buildDraftStorageKey(scopeKey, opts);
  if (!fullKey) return;
  const prev = pendingWrites.get(fullKey);
  if (prev?.timer) clearTimeout(prev.timer);
  pendingWrites.delete(fullKey);
  removeKeyFromStorage(fullKey);
  const roomSlug = String(opts.roomSlug || getActiveRoomSlug() || "asli-workspace").trim();
  const userId = String(opts.userId || getDraftActiveUserId() || "").trim();
  emitDraftEvent({ type: "cleared", fullKey, scopeKey, roomSlug, userId, record: null });
}

export function listDraftsByPrefix(scopePrefix, opts = {}) {
  const out = new Map();
  if (typeof window === "undefined") return out;
  const roomSlug = String(opts.roomSlug || getActiveRoomSlug() || "asli-workspace").trim();
  const userId = String(opts.userId || getDraftActiveUserId() || "").trim();
  if (!userId) return out;
  const fullPrefix = `${DRAFT_KEY_PREFIX}${roomSlug}:${userId}:${String(scopePrefix || "")}`;

  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(fullPrefix)) continue;
      const scopeKey = k.slice(`${DRAFT_KEY_PREFIX}${roomSlug}:${userId}:`.length);
      const record = parseValidRecord(localStorage.getItem(k), k);
      if (record) out.set(scopeKey, record);
    }
  } catch {}

  for (const [k, entry] of pendingWrites.entries()) {
    if (!k.startsWith(fullPrefix)) continue;
    const scopeKey = k.slice(`${DRAFT_KEY_PREFIX}${roomSlug}:${userId}:`.length);
    const valid = parseValidRecord(entry.record, k);
    if (valid) out.set(scopeKey, valid);
    else out.delete(scopeKey);
  }

  return out;
}

export function pruneExpiredDrafts() {
  if (typeof window === "undefined") return 0;
  let removed = 0;
  const now = Date.now();
  try {
    const draftKeys = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(DRAFT_KEY_PREFIX)) draftKeys.push(k);
    }
    for (const k of draftKeys) {
      try {
        const raw = localStorage.getItem(k);
        const parsed = raw ? JSON.parse(raw) : null;
        if (!parsed || !parsed.expiresAt || Number(parsed.expiresAt) <= now) {
          localStorage.removeItem(k);
          removed += 1;
        }
      } catch {
        localStorage.removeItem(k);
        removed += 1;
      }
    }
  } catch {}
  return removed;
}

let pruneScheduled = false;
export function schedulePruneExpiredDrafts() {
  if (pruneScheduled || typeof window === "undefined") return;
  pruneScheduled = true;
  const run = () => {
    pruneScheduled = false;
    pruneExpiredDrafts();
  };
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(run, { timeout: 2500 });
  } else {
    setTimeout(run, 150);
  }
}

if (typeof window !== "undefined") {
  ensureLifecycleListeners();
  schedulePruneExpiredDrafts();
  setInterval(pruneExpiredDrafts, 5 * 60 * 1000);
}
