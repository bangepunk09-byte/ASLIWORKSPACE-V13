import axios from "axios";
import { getKnownAccountsFromVault, upsertAccountInVault } from "./mirrorLite";
import { getActiveRoomSlug, setActiveRoomSlug, roomStorageKey } from "./roomContext";

export const BASE = "";
export const api = axios.create({ baseURL: `/api`, withCredentials: true, timeout: 20000 });

let activeTabUserId = null;
let activeAuthToken = null;
let authGeneration = 0;
let recoveryInFlight = null;
let cachedProfileHeader = { uid: null, token: null, room: null, value: "", expiresAt: 0 };

export function switchActiveRoom(slug) {
  const clean = setActiveRoomSlug(slug);
  activeTabUserId = null;
  activeAuthToken = null;
  authGeneration += 1;
  apiGetCache.clear();
  apiInflightGets.clear();
  invalidateProfileHeaderCache();
  return clean;
}

export function getAuthGeneration() {
  return authGeneration;
}

export function invalidateProfileHeaderCache() {
  cachedProfileHeader = { uid: null, token: null, room: null, value: "", expiresAt: 0 };
}

const CACHEABLE_GET_PREFIXES = [
  "/tasks",
  "/groups/browse",
  "/projects",
  "/boards",
  "/meetings",
  "/drive-shortcuts",
  "/posts",
  "/conversations",
  "/stats/team",
  "/stickers",
  "/workspace",
  "/users",
  "/labels",
  "/marketplace/state",
  "/org/units",
  "/admin/stats",
  "/admin/audit",
  "/admin/users",
  "/admin/invitations",
  "/admin/access-requests",
  "/admin/room-invite-code",
  "/admin/recovery-key",
  "/admin/backup/summary",
  "/profile-fields",
  "/billing/overview",
  "/hr/overview",
  "/sales/overview",
  "/sales/deals",
  "/sales/reminder-settings",
  "/marketing/overview",
  "/marketing/social-dashboard",
  "/bookings/overview",
  "/employee-archives",
  "/document-vault/overview",
];
const GET_CACHE_TTL_MS = 45000;
const GET_CACHE_MAX_ENTRIES = 180;
const apiGetCache = new Map();
const apiInflightGets = new Map();

function buildGetCacheKey(url, params) {
  const uid = getAuthUserId() || "anon";
  const room = getActiveRoomSlug();
  let paramKey = "";
  if (params && typeof params === "object") {
    const entries = Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== null && v !== "")
      .sort(([a], [b]) => a.localeCompare(b));
    if (entries.length > 0) {
      paramKey = `?${entries.map(([k, v]) => `${k}=${String(v)}`).join("&")}`;
    }
  }
  return `${room}::${uid}::${url}${paramKey}`;
}

function isCacheableGetUrl(url) {
  if (typeof url !== "string") return false;
  const clean = url.split("?")[0];
  if (clean.includes("/messages")) return false;
  return CACHEABLE_GET_PREFIXES.some((p) => clean === p || clean.startsWith(`${p}/`));
}

export function invalidateApiGetCache(prefix = "") {
  if (!prefix) {
    apiGetCache.clear();
    return;
  }
  for (const key of apiGetCache.keys()) {
    if (key.includes(prefix)) {
      apiGetCache.delete(key);
    }
  }
}

function invalidateAffectedGetCache(reqUrl = "") {
  const clean = String(reqUrl || "").split("?")[0];
  if (!clean) {
    apiGetCache.clear();
    return;
  }
  // High-frequency background mutations (notifications, presence, status, GPS, prefs, uploads) should NOT wipe other menus' caches
  if (
    clean.startsWith("/notifications") ||
    clean.startsWith("/presence") ||
    clean.startsWith("/location") ||
    clean.startsWith("/prefs") ||
    clean.startsWith("/upload") ||
    clean.startsWith("/notes") ||
    clean.startsWith("/assistant")
  ) {
    return;
  }
  if (clean.startsWith("/posts") || clean.startsWith("/polls")) {
    invalidateApiGetCache("/posts");
    return;
  }
  if (clean.startsWith("/conversations") || clean.startsWith("/messages")) {
    invalidateApiGetCache("/conversations");
    return;
  }
  if (clean.startsWith("/tasks") || clean.startsWith("/boards")) {
    invalidateApiGetCache("/tasks");
    invalidateApiGetCache("/boards");
    invalidateApiGetCache("/stats/team");
    invalidateApiGetCache("/projects");
    invalidateApiGetCache("/sales");
    invalidateApiGetCache("/document-vault");
    return;
  }
  if (clean.startsWith("/sales")) {
    invalidateApiGetCache("/sales");
    invalidateApiGetCache("/document-vault");
    invalidateApiGetCache("/marketing");
    invalidateApiGetCache("/tasks");
    invalidateApiGetCache("/conversations");
    return;
  }
  if (clean.startsWith("/document-vault")) {
    invalidateApiGetCache("/document-vault");
    return;
  }
  if (clean.startsWith("/marketing")) {
    invalidateApiGetCache("/marketing");
    invalidateApiGetCache("/sales");
    invalidateApiGetCache("/tasks");
    invalidateApiGetCache("/conversations");
    return;
  }
  if (clean.startsWith("/bookings")) {
    invalidateApiGetCache("/bookings");
    return;
  }
  if (clean.startsWith("/hr")) {
    invalidateApiGetCache("/hr");
    invalidateApiGetCache("/users");
    return;
  }
  if (clean.startsWith("/meetings")) {
    invalidateApiGetCache("/meetings");
    return;
  }
  if (clean.startsWith("/projects")) {
    invalidateApiGetCache("/projects");
    return;
  }
  if (clean.startsWith("/groups")) {
    invalidateApiGetCache("/groups");
    invalidateApiGetCache("/conversations");
    return;
  }
  if (clean.startsWith("/drive")) {
    invalidateApiGetCache("/drive-shortcuts");
    return;
  }
  if (clean.startsWith("/marketplace")) {
    invalidateApiGetCache("/marketplace");
    return;
  }
  if (clean.startsWith("/employee-archives")) {
    invalidateApiGetCache("/employee-archives");
    return;
  }
  if (clean.startsWith("/org")) {
    invalidateApiGetCache("/org");
    invalidateApiGetCache("/users");
    return;
  }
  if (clean.startsWith("/stickers")) {
    invalidateApiGetCache("/stickers");
    return;
  }
  if (clean.startsWith("/labels")) {
    invalidateApiGetCache("/labels");
    return;
  }
  if (clean.startsWith("/users")) {
    invalidateApiGetCache("/users");
    invalidateApiGetCache("/admin/users");
    return;
  }
  if (clean.startsWith("/admin/")) {
    invalidateApiGetCache("/admin/");
    invalidateApiGetCache("/users");
    invalidateApiGetCache("/workspace");
    return;
  }
  apiGetCache.clear();
}

export function setAuthToken(token) {
  const next = token || null;
  if (activeAuthToken !== next) {
    authGeneration += 1;
    apiGetCache.clear();
    apiInflightGets.clear();
  }
  activeAuthToken = next;
  invalidateProfileHeaderCache();
  try {
    const tokKey = roomStorageKey("circle_active_token");
    if (next) {
      sessionStorage.setItem(tokKey, next);
    } else {
      sessionStorage.removeItem(tokKey);
    }
  } catch {}
}

export function getAuthToken() {
  if (activeAuthToken) return activeAuthToken;
  try {
    const tabTok = sessionStorage.getItem(roomStorageKey("circle_active_token"));
    if (tabTok) {
      activeAuthToken = tabTok;
      return tabTok;
    }
    const tabSess = sessionStorage.getItem(roomStorageKey("circle_tab_session_cache"));
    if (tabSess) {
      const parsed = JSON.parse(tabSess);
      if (parsed?.token) {
        activeAuthToken = parsed.token;
        return activeAuthToken;
      }
    }
    const cached = localStorage.getItem(roomStorageKey("circle_session_cache"));
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed?.token) {
        activeAuthToken = parsed.token;
        return activeAuthToken;
      }
    }
  } catch {}
  return null;
}

export function setAuthUserId(uid) {
  const next = uid || null;
  if (activeTabUserId !== next) {
    authGeneration += 1;
    apiGetCache.clear();
    apiInflightGets.clear();
  }
  activeTabUserId = next;
  invalidateProfileHeaderCache();
  try {
    const uidKey = roomStorageKey("circle_active_user_id");
    if (next) {
      sessionStorage.setItem(uidKey, next);
    } else {
      sessionStorage.removeItem(uidKey);
    }
  } catch {}
}

export function getAuthUserId() {
  if (activeTabUserId) return activeTabUserId;
  try {
    const tabUid = sessionStorage.getItem(roomStorageKey("circle_active_user_id"));
    if (tabUid) {
      activeTabUserId = tabUid;
      return tabUid;
    }
    const tabSess = sessionStorage.getItem(roomStorageKey("circle_tab_session_cache"));
    if (tabSess) {
      const parsed = JSON.parse(tabSess);
      if (parsed?.user?.user_id) {
        activeTabUserId = parsed.user.user_id;
        return activeTabUserId;
      }
    }
    const cached = localStorage.getItem(roomStorageKey("circle_session_cache"));
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed?.user?.user_id) {
        activeTabUserId = parsed.user.user_id;
        return activeTabUserId;
      }
    }
  } catch {}
  return null;
}

export function getCachedSessionUser() {
  try {
    const tabSess = sessionStorage.getItem(roomStorageKey("circle_tab_session_cache"));
    const raw = tabSess || localStorage.getItem(roomStorageKey("circle_session_cache"));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.user?.user_id) return parsed.user;
    }
  } catch {}
  return null;
}

function encodeBase64Json(obj) {
  try {
    const json = JSON.stringify(obj);
    return btoa(unescape(encodeURIComponent(json)));
  } catch {
    return "";
  }
}

api.interceptors.request.use((config) => {
  const token = getAuthToken();
  const uid = getAuthUserId();
  const activeRoom = getActiveRoomSlug();
  config._authGen = authGeneration;
  config.headers = config.headers || {};
  if (activeRoom && !config.headers["X-Workspace-Room"]) {
    config.headers["X-Workspace-Room"] = activeRoom;
  }
  if (token) {
    config.headers["Authorization"] = `Bearer ${token}`;
  }
  if (uid) {
    config.headers["x-user-id"] = uid;
  }

  // Attach compact self-healing session user profile header (memoized 5s to avoid per-request localStorage/btoa overhead)
  const nowTs = Date.now();
  if (
    cachedProfileHeader.value &&
    cachedProfileHeader.uid === uid &&
    cachedProfileHeader.token === token &&
    cachedProfileHeader.room === activeRoom &&
    nowTs < cachedProfileHeader.expiresAt
  ) {
    config.headers["x-user-profile"] = cachedProfileHeader.value;
  } else {
    const sessUser = getCachedSessionUser();
    if (sessUser?.user_id && sessUser?.email) {
      const vaultMatch = getKnownAccountsFromVault().find(
        (u) => u.user_id === sessUser.user_id || u.email?.toLowerCase() === sessUser.email?.toLowerCase()
      );
      const compactProfile = {
        user_id: sessUser.user_id,
        email: sessUser.email,
        name: sessUser.name,
        role: sessUser.role || vaultMatch?.role || "employee",
        department:
          sessUser.department !== undefined
            ? sessUser.department
            : vaultMatch?.department || "",
        job_title: sessUser.job_title || vaultMatch?.job_title || "Staff Member",
        org_unit_id: sessUser.org_unit_id || vaultMatch?.org_unit_id || null,
        status: sessUser.status || "pending",
        avatar:
          sessUser.avatar && !String(sessUser.avatar).startsWith("data:")
            ? sessUser.avatar
            : undefined,
        token_version: Number(sessUser.token_version || vaultMatch?.token_version || 1),
      };
      const encoded = encodeBase64Json(compactProfile);
      if (encoded && encoded.length < 4096) {
        cachedProfileHeader = { uid, token, room: activeRoom, value: encoded, expiresAt: nowTs + 5000 };
        config.headers["x-user-profile"] = encoded;
      }
    }
  }

  // Only pass known_accounts to password-reset endpoints when needed; NEVER attach to login/google lookup
  const reqUrl = String(config.url || "");
  const isHeavyRequest =
    config.data instanceof FormData ||
    reqUrl.includes("/upload") ||
    reqUrl.includes("/backup") ||
    reqUrl.includes("/import") ||
    reqUrl.includes("/workspace/persistent-snapshot") ||
    reqUrl.includes("/workspace/auto-hydrate") ||
    reqUrl.includes("/marketing/sync") ||
    reqUrl.includes("/marketing/followers");
  if (isHeavyRequest) {
    config.timeout = Math.max(Number(config.timeout || 0), 60000);
  }
  if (
    config.method === "post" &&
    config.data &&
    typeof config.data === "object" &&
    !(config.data instanceof FormData) &&
    (reqUrl.includes("/auth/forgot-password") ||
      reqUrl.includes("/auth/reset-with-recovery-key"))
  ) {
    const known = getKnownAccountsFromVault();
    if (known.length > 0 && !config.data.known_accounts) {
      config.data = { ...config.data, known_accounts: known };
    }
  }

  return config;
});

async function recoverActiveSession() {
  if (recoveryInFlight) return recoveryInFlight;
  recoveryInFlight = (async () => {
    try {
      const sessUser = getCachedSessionUser();
      const token = getAuthToken();
      const known = getKnownAccountsFromVault();
      if (!token && !sessUser?.user_id) return false;

      // 1. Hydrate workspace mirror if server cold-started (lazy-loaded only on 401 recovery)
      await import("./persistentMirror")
        .then((m) => m.attemptAutoHydrateServer(api))
        .catch(() => false);

      // 2. Request session self-healing from server
      const { data } = await api.post("/auth/session-recover", {
        token,
        user: sessUser,
        known_accounts: known,
      });

      if (data?.token && data?.user?.user_id) {
        setAuthToken(data.token);
        setAuthUserId(data.user.user_id);
        upsertAccountInVault(data.account_vault_entry || data.user);
        try {
          const tabKey = roomStorageKey("circle_tab_session_cache");
          const locKey = roomStorageKey("circle_session_cache");
          const tabRaw = sessionStorage.getItem(tabKey);
          const locRaw = localStorage.getItem(locKey);
          const prev = JSON.parse(tabRaw || locRaw || "{}");
          const next = {
            ...prev,
            token: data.token,
            user: data.user,
            workspace: data.workspace || prev.workspace,
          };
          const serialized = JSON.stringify(next);
          sessionStorage.setItem(tabKey, serialized);
          localStorage.setItem(locKey, serialized);
        } catch {}
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      recoveryInFlight = null;
    }
  })();
  return recoveryInFlight;
}

api.interceptors.response.use(
  (res) => {
    const method = String(res?.config?.method || "get").toLowerCase();
    if (method !== "get" && method !== "head" && method !== "options") {
      invalidateAffectedGetCache(res?.config?.url);
    }
    return res;
  },
  async (err) => {
    const status = err?.response?.status;
    const originalConfig = err?.config;
    const reqUrl = String(originalConfig?.url || "");
    const isPublicOrLogin =
      reqUrl.includes("/auth/login") ||
      reqUrl.includes("/auth/register") ||
      reqUrl.includes("/auth/forgot-password") ||
      reqUrl.includes("/auth/reset-with-recovery-key") ||
      reqUrl.includes("/auth/google") ||
      reqUrl.includes("/auth/session-recover") ||
      reqUrl.includes("/saas/") ||
      reqUrl.includes("/platform-owner/") ||
      reqUrl.includes("/workspace/persistence-status") ||
      reqUrl.includes("/workspace/auto-hydrate") ||
      reqUrl.includes("/public/");

    if (status === 401 && !isPublicOrLogin) {
      const reqAuthGen = originalConfig?._authGen;
      // If a newer login / token rotation already happened while this stale request was in-flight,
      // replay once with the fresh credentials instead of falsely kicking out the newly logged-in user.
      if (typeof reqAuthGen === "number" && reqAuthGen !== authGeneration) {
        const freshToken = getAuthToken();
        const freshUid = getAuthUserId();
        if (freshToken && freshUid && originalConfig && !originalConfig._retriedAfterAuthChange) {
          originalConfig._retriedAfterAuthChange = true;
          originalConfig._authGen = authGeneration;
          originalConfig.headers = originalConfig.headers || {};
          originalConfig.headers["Authorization"] = `Bearer ${freshToken}`;
          originalConfig.headers["x-user-id"] = freshUid;
          delete originalConfig.headers["x-user-profile"];
          return api.request(originalConfig);
        }
        return Promise.reject(err);
      }

      if (getAuthToken() || getAuthUserId()) {
        const wasExplicitlyRevoked = Boolean(err?.response?.data?.was_removed || err?.response?.data?.revoked);
        if (!wasExplicitlyRevoked && originalConfig && !originalConfig._retriedAfterRecover) {
          originalConfig._retriedAfterRecover = true;
          const recovered = await recoverActiveSession();
          // Re-check if user logged in manually while recovery was in-flight
          if (typeof reqAuthGen === "number" && reqAuthGen !== authGeneration) {
            const freshToken = getAuthToken();
            const freshUid = getAuthUserId();
            if (freshToken && freshUid && !originalConfig._retriedAfterAuthChange) {
              originalConfig._retriedAfterAuthChange = true;
              originalConfig._authGen = authGeneration;
              originalConfig.headers = originalConfig.headers || {};
              originalConfig.headers["Authorization"] = `Bearer ${freshToken}`;
              originalConfig.headers["x-user-id"] = freshUid;
              delete originalConfig.headers["x-user-profile"];
              return api.request(originalConfig);
            }
            return Promise.reject(err);
          }
          if (recovered) {
            const freshToken = getAuthToken();
            const freshUid = getAuthUserId();
            originalConfig._authGen = authGeneration;
            originalConfig.headers = originalConfig.headers || {};
            if (freshToken) {
              originalConfig.headers["Authorization"] = `Bearer ${freshToken}`;
            }
            if (freshUid) {
              originalConfig.headers["x-user-id"] = freshUid;
            }
            delete originalConfig.headers["x-user-profile"];
            return api.request(originalConfig);
          }
        }

        if (typeof reqAuthGen !== "number" || reqAuthGen === authGeneration) {
          try {
            window.dispatchEvent(
              new CustomEvent("circle:session-expired", {
                detail: { authGen: reqAuthGen ?? authGeneration, wasRemoved: wasExplicitlyRevoked },
              })
            );
          } catch {}
        }
      }
    }
    return Promise.reject(err);
  }
);

// Transparent in-memory GET deduplication & short-TTL cache for snappy menu switching
const rawApiGet = api.get.bind(api);
api.get = function cachedApiGet(url, config) {
  const skipCache = Boolean(
    config?.noCache ||
    config?.responseType === "blob" ||
    config?.responseType === "arraybuffer" ||
    config?.signal ||
    !isCacheableGetUrl(url)
  );
  if (skipCache) {
    return rawApiGet(url, config);
  }
  const cacheKey = buildGetCacheKey(url, config?.params);
  const now = Date.now();
  const cached = apiGetCache.get(cacheKey);
  if (cached && now < cached.expiresAt) {
    return Promise.resolve(cached.response);
  }
  const inflight = apiInflightGets.get(cacheKey);
  if (inflight) {
    return inflight;
  }
  const reqPromise = rawApiGet(url, config)
    .then((res) => {
      if (res && res.status >= 200 && res.status < 300) {
        if (apiGetCache.size >= GET_CACHE_MAX_ENTRIES) {
          const oldestKey = apiGetCache.keys().next().value;
          if (oldestKey) apiGetCache.delete(oldestKey);
        }
        apiGetCache.set(cacheKey, {
          response: res,
          expiresAt: Date.now() + GET_CACHE_TTL_MS,
        });
      }
      return res;
    })
    .finally(() => {
      apiInflightGets.delete(cacheKey);
    });
  apiInflightGets.set(cacheKey, reqPromise);
  return reqPromise;
};

export function extractAttachmentFileId(fileOrId) {
  if (!fileOrId) return "";
  if (typeof fileOrId === "object") {
    const directId = String(fileOrId.id || fileOrId.file_id || "").trim();
    if (directId) {
      if (directId.startsWith("/api/files/")) {
        const m = /^\/api\/files\/([^/?#]+)/.exec(directId);
        return m ? decodeURIComponent(m[1]) : "";
      }
      if (!directId.includes("/") && !/^https?:/i.test(directId)) {
        return directId;
      }
    }
    const rawUrl = String(fileOrId.url || fileOrId.link_url || "").trim();
    if (!rawUrl) return "";
    return extractAttachmentFileId(rawUrl);
  }
  const str = String(fileOrId || "").trim();
  if (!str) return "";
  if (str.startsWith("/api/files/")) {
    const m = /^\/api\/files\/([^/?#]+)/.exec(str);
    return m ? decodeURIComponent(m[1]) : "";
  }
  try {
    if (/^https?:\/\//i.test(str) && typeof window !== "undefined") {
      const parsed = new URL(str);
      if (parsed.origin === window.location.origin && parsed.pathname.startsWith("/api/files/")) {
        const m = /^\/api\/files\/([^/?#]+)/.exec(parsed.pathname);
        return m ? decodeURIComponent(m[1]) : "";
      }
    }
  } catch {}
  if (!str.includes("/") && !/^https?:/i.test(str) && !str.startsWith("data:") && !str.startsWith("blob:")) {
    return str;
  }
  return "";
}

export function resolveAttachmentSafeUrl(fileOrUrl) {
  if (!fileOrUrl) return "";
  const id = extractAttachmentFileId(fileOrUrl);
  if (id) return fileUrl(id);
  const raw =
    typeof fileOrUrl === "string"
      ? fileOrUrl.trim()
      : String(fileOrUrl.url || fileOrUrl.link_url || "").trim();
  if (!raw) return "";
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  try {
    const parsed = new URL(raw);
    if (["http:", "https:"].includes(parsed.protocol)) return parsed.toString();
  } catch {}
  return "";
}

export const fileUrl = (id) => {
  if (!id) return "";
  const raw = String(id).trim();
  if (/^https?:\/\//i.test(raw) || raw.startsWith("blob:") || raw.startsWith("data:")) {
    return raw;
  }
  const extracted = extractAttachmentFileId(raw);
  const slug = getActiveRoomSlug();
  const base = extracted
    ? `/api/files/${encodeURIComponent(extracted)}`
    : raw.startsWith("/")
      ? raw
      : `/api/files/${encodeURIComponent(raw)}`;
  if (slug && slug !== "asli-workspace" && base.startsWith("/api/files/") && !/[?&]room=/.test(base)) {
    return `${base}${base.includes("?") ? "&" : "?"}room=${encodeURIComponent(slug)}`;
  }
  return base;
};

export function buildFileDownloadUrl(fileOrId) {
  const base = resolveAttachmentSafeUrl(fileOrId);
  if (!base) return "";
  if (/[?&](?:download|dl)=1\b/.test(base)) return base;
  return `${base}${base.includes("?") ? "&" : "?"}download=1`;
}

export function triggerBlobDownload(blob, filename = "file") {
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download =
    String(filename || "file")
      .replace(/[\x00-\x1f\x7f/\\]/g, "_")
      .trim() || "file";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function downloadAttachment(fileOrUrl, overrideName = "") {
  const fileObj =
    typeof fileOrUrl === "object" && fileOrUrl
      ? fileOrUrl
      : { url: String(fileOrUrl || "") };
  const fileId = extractAttachmentFileId(fileObj);
  const displayName =
    String(overrideName || fileObj.name || fileObj.filename || fileObj.original_name || "").trim() ||
    (fileId ? `lampiran-${fileId}` : "lampiran");

  if (fileId) {
    let res;
    try {
      res = await api.get(`/files/${encodeURIComponent(fileId)}`, {
        params: { download: 1 },
        responseType: "blob",
        noCache: true,
      });
    } catch (err) {
      if (err?.response?.data instanceof Blob) {
        try {
          const parsed = JSON.parse(await err.response.data.text());
          if (parsed?.detail) throw new Error(parsed.detail);
        } catch (inner) {
          if (inner instanceof Error && inner.message && !inner.message.startsWith("Unexpected")) {
            throw inner;
          }
        }
      }
      throw new Error(errMsg(err, "Gagal mengunduh file lampiran."));
    }
    const contentType = String(res?.headers?.["content-type"] || res?.data?.type || "").toLowerCase();
    if (contentType.includes("application/json") && res?.data instanceof Blob) {
      let detail = "File lampiran tidak ditemukan di server.";
      try {
        const parsed = JSON.parse(await res.data.text());
        if (parsed?.detail) detail = parsed.detail;
      } catch {}
      throw new Error(detail);
    }
    triggerBlobDownload(res.data, displayName);
    return true;
  }

  const safeUrl = resolveAttachmentSafeUrl(fileObj);
  if (!safeUrl) {
    throw new Error("Sumber file lampiran tidak valid.");
  }

  if (safeUrl.startsWith("/")) {
    const resp = await fetch(buildFileDownloadUrl(safeUrl), { credentials: "include" });
    if (!resp.ok) {
      let detail = `Gagal mengunduh file (${resp.status})`;
      try {
        const j = await resp.json();
        if (j?.detail) detail = j.detail;
      } catch {}
      throw new Error(detail);
    }
    const blob = await resp.blob();
    triggerBlobDownload(blob, displayName);
    return true;
  }

  try {
    const resp = await fetch(safeUrl, { mode: "cors" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const blob = await resp.blob();
    triggerBlobDownload(blob, displayName);
    return true;
  } catch {
    const a = document.createElement("a");
    a.href = safeUrl;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.download = displayName;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  }
}
export const wsUrl = () => {
  const token = getAuthToken();
  const uid = getAuthUserId();
  const slug = getActiveRoomSlug();
  const base = `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}/api/ws`;
  const params = new URLSearchParams();
  if (token) params.set("token", token);
  if (uid) params.set("user_id", uid);
  if (slug) params.set("room", slug);
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
};

export function errMsg(e, fallback = "Something went wrong") {
  const d = e?.response?.data?.detail;
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((x) => x.msg).join(", ");
  if (e?.code === "ECONNABORTED" || /timeout/i.test(String(e?.message || ""))) {
    return "Koneksi ke server lambat / timeout. Silakan coba lagi.";
  }
  return e?.message || fallback;
}

export async function compressImageForUpload(
  file,
  {
    maxDim = 2048,
    quality = 0.88,
    minBytesToCompress = 120 * 1024,
    preservePngThresholdBytes = 750 * 1024,
  } = {}
) {
  try {
    if (typeof window === "undefined" || typeof document === "undefined") return file;
    if (!(file instanceof Blob)) return file;
    const type = String(file.type || "").toLowerCase();
    // Skip non-raster images (SVG, GIF animations), small images, or non-images
    if (!type.startsWith("image/") || type.includes("svg") || type.includes("gif") || file.size < minBytesToCompress) {
      return file;
    }
    const bitmap = typeof createImageBitmap === "function"
      ? await createImageBitmap(file)
      : await new Promise((resolve, reject) => {
          const img = new Image();
          const objUrl = URL.createObjectURL(file);
          img.onload = () => {
            URL.revokeObjectURL(objUrl);
            resolve(img);
          };
          img.onerror = (err) => {
            URL.revokeObjectURL(objUrl);
            reject(err);
          };
          img.src = objUrl;
        });

    const srcW = bitmap.width || 0;
    const srcH = bitmap.height || 0;
    if (!srcW || !srcH) {
      if (typeof bitmap.close === "function") bitmap.close();
      return file;
    }

    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    // Preserve crisp lossless PNGs when dimensions are already within bounds and size is reasonable
    if (type === "image/png" && scale === 1 && file.size <= preservePngThresholdBytes) {
      if (typeof bitmap.close === "function") bitmap.close();
      return file;
    }

    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      if (typeof bitmap.close === "function") bitmap.close();
      return file;
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);
    if (typeof bitmap.close === "function") bitmap.close();

    const preferredMime = "image/webp";
    const blob = await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b), preferredMime, quality)
    );
    const finalBlob =
      blob && blob.type === preferredMime
        ? blob
        : await new Promise((resolve) =>
            canvas.toBlob((b) => resolve(b), type === "image/png" ? "image/png" : "image/jpeg", quality)
          );

    if (!finalBlob || finalBlob.size >= file.size * 0.92) {
      return file;
    }

    const ext = finalBlob.type === "image/webp" ? ".webp" : finalBlob.type === "image/jpeg" ? ".jpg" : ".png";
    const baseName = String(file.name || "image").replace(/\.[^.]+$/, "");
    return new File([finalBlob], `${baseName}${ext}`, {
      type: finalBlob.type,
      lastModified: Date.now(),
    });
  } catch {
    return file;
  }
}

export const MAX_UPLOAD_FILE_MB = 10;
export const MAX_UPLOAD_FILE_BYTES = MAX_UPLOAD_FILE_MB * 1024 * 1024;

export async function uploadFile(file, opts = {}) {
  if (file && typeof file.size === "number" && file.size > MAX_UPLOAD_FILE_BYTES) {
    const msg = `Ukuran file "${file.name || "file"}" melebihi batas maksimal ${MAX_UPLOAD_FILE_MB} MB.`;
    const err = new Error(msg);
    err.response = { status: 413, data: { detail: msg } };
    throw err;
  }
  const prepared = opts?.skipCompress ? file : await compressImageForUpload(file, opts);
  if (prepared && typeof prepared.size === "number" && prepared.size > MAX_UPLOAD_FILE_BYTES) {
    const msg = `Ukuran file "${prepared.name || file?.name || "file"}" melebihi batas maksimal ${MAX_UPLOAD_FILE_MB} MB.`;
    const err = new Error(msg);
    err.response = { status: 413, data: { detail: msg } };
    throw err;
  }
  const fd = new FormData();
  fd.append("file", prepared);
  const { data } = await api.post("/upload", fd);
  return data;
}

export async function downloadFrom(path, params, filename) {
  const res = await api.get(path, { params, responseType: "blob", noCache: true });
  triggerBlobDownload(res.data, filename);
  return res;
}
