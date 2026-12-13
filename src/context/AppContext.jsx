import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { api, wsUrl, fileUrl, setAuthUserId, setAuthToken, getAuthToken, getAuthGeneration, invalidateApiGetCache, switchActiveRoom } from "../lib/api";
import { DEFAULT_ROOM_SLUG, getActiveRoomSlug, setActiveRoomSlug, extractRoomSlugFromPath, roomStorageKey, recordRecentGoogleAccount } from "../lib/roomContext";
import { applyTheme, buildTheme } from "../lib/theme";
import { getTranslation, getEffectiveCopywriting } from "../lib/i18nCore";
import { playSound, setWorkspaceSoundConfig } from "../lib/sound";
import {
  hydrateConversationsCache,
  getCachedConversationList,
  getCachedUnreadMessagesCount,
  subscribeUnreadMessages,
  incrementConversationUnreadInCache,
  markConversationReadInCache,
  upsertConversationInCache,
  removeConversationFromCache,
  purgeDeletedUserConversationsFromCache,
  clearConversationMessagesCache,
  appendMessageToCache,
  updateMessageInCache,
  clearChatCache,
  hydratePostsCache,
  hydrateGroupsCache,
  upsertGroupInCache,
  removeGroupFromCache,
  scheduleJsonStorageWrite,
  cancelScheduledStorageWrite,
} from "../lib/workspaceCaches";
import { setDraftActiveUserId, flushAllDrafts } from "../lib/draftStorage";
import { clearFailedImages, prewarmImages } from "../lib/imagePreloader";
import { preloadAllRoutes, preloadRoute, prefetchRouteData } from "../lib/routePreload";
import { canAccessEmployeeArchives, canAccessHrHub, isHrRole, canAccessSalesPipeline, canAccessMarketingHub, getUserSalesPersona, getWorkspaceSalesPipelines, getAccessibleSalesPipelines } from "../lib/orgLevels";
import { writeCachedSalesOverview, clearCachedSalesOverview } from "../lib/salesCache";
import { clearArchivesCache } from "../lib/archivesCache";
import { normalizeTaskStatusList, getDivisionTaskStatuses, getAllKnownTaskStatuses } from "../lib/taskStatuses";
import { setCachedDriveShortcuts, clearDriveShortcutsCache } from "../data/initialDriveShortcuts";
import { showSystemNotification, syncPushSubscription, syncAppBadge } from "../lib/systemNotifications";
import {
  upsertAccountInVault,
  upsertAccountsListInVault,
  getKnownAccountsFromVault,
  removeAccountFromVault,
  hasCompletedInitialHydrate,
} from "../lib/mirrorLite";
let persistentMirrorPromise = null;
const loadPersistentMirror = () => {
  if (!persistentMirrorPromise) {
    persistentMirrorPromise = import("../lib/persistentMirror");
  }
  return persistentMirrorPromise;
};
let firestoreBackupPromise = null;
const loadFirestoreBackup = () => {
  if (!firestoreBackupPromise) {
    firestoreBackupPromise = import("../lib/firestoreBackup");
  }
  return firestoreBackupPromise;
};
let authModulePromise = null;
const loadAuthModule = () => {
  if (!authModulePromise) {
    authModulePromise = import("../lib/auth");
  }
  return authModulePromise;
};
const INITIAL_CLOUD_SYNC_STATUS = {
  firebaseConnected: false,
  emailVerified: false,
  userEmail: null,
  isSharedTeamMember: false,
  syncing: false,
  lastSyncedAt: null,
  lastSyncedSummary: null,
  lastError: null,
  lastErrorIsQuota: false,
  quotaUpgradeUrl: null,
};
import {
  DEFAULT_BOARDS,
  INITIAL_UNITS,
  hydrateTasksWorkspaceCache,
  hydrateOrgUnitsCache,
  hydrateAdminPanelsCache,
  hydrateTeamStatsCache,
  reconcileMarketplaceEnabledCacheLite as reconcileMarketplaceEnabledCache,
  resetAllBootstrapCaches,
  recordBootstrapDashboardData,
  setBootstrapInFlight,
} from "../lib/bootstrapCaches";
import { setTopQuickActionNotifActive } from "../lib/sonnerCompat";
import { hasTopNotifQuickAction } from "../lib/notifHelpers";
import { enforceTaskApprovalInvariant, mergeTasksArrayNonDestructive } from "../lib/snapshotMerge";
import {
  autoActivateLocationOnOpen,
  autoSyncLocationIfGranted,
  detectAndSyncLiveLocation,
  formatRadiusMeters,
  resolveRadiusMeters,
  subscribeGeolocationPermissionChange,
} from "../lib/liveLocation";

const prefetchMarketplaceStateLazy = (uid) =>
  import("../pages/marketplace/marketplaceStore")
    .then((m) => m.prefetchMarketplaceState?.(uid))
    .catch(() => null);

const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

const DEFAULT_USERS = [
  { user_id: "user_admin1", name: "Admin ASLI", email: "admin@asliri.local", role: "super_admin", job_title: "Super Admin", department: "Management", org_unit_id: "unit_mgmt", manager_id: "user_superadmin_saeful", status: "active", online: true, avatar: "/assets/aistudio/657343220_18309991366279811_6828424809008890253_n_c00cf220.png" },
  { user_id: "user_superadmin_saeful", name: "Saeful", email: "saeful@asliri.id", role: "super_admin", job_title: "Super Administrator", department: "Management", org_unit_id: "unit_mgmt", manager_id: null, status: "active", online: true, avatar: "/assets/aistudio/657343220_18309991366279811_6828424809008890253_n_c00cf220.png" }
];

try {
  if (typeof window !== "undefined") {
    const pathSlug = extractRoomSlugFromPath(window.location.pathname);
    if (pathSlug) setActiveRoomSlug(pathSlug);
    if (localStorage.getItem("circle_prod_clean_v5") !== "1") {
      localStorage.setItem("circle_prod_clean_v5", "1");
    }
  }
} catch {}

export function AppProvider({ children }) {
  const [currentRoomSlug, setCurrentRoomSlug] = useState(() => getActiveRoomSlug());
  const [session, setSessionState] = useState(() => {
    try {
      const rid = getActiveRoomSlug();
      const tabCached = sessionStorage.getItem(roomStorageKey("circle_tab_session_cache", rid));
      const cached = tabCached || localStorage.getItem(roomStorageKey("circle_session_cache", rid));
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && typeof parsed === "object" && parsed.user && typeof parsed.user === "object" && parsed.user.user_id) {
          const normalized = {
            ...parsed,
            workspace: parsed.workspace && typeof parsed.workspace === "object" ? parsed.workspace : {},
            prefs: parsed.prefs && typeof parsed.prefs === "object" ? parsed.prefs : {},
          };
          setAuthUserId(normalized.user.user_id);
          setDraftActiveUserId(normalized.user.user_id);
          setAuthToken(normalized.token || null);
          return normalized;
        }
      }
    } catch {}
    setAuthUserId(null);
    setDraftActiveUserId(null);
    setAuthToken(null);
    return null;
  });
  const sessionRef = useRef(session);
  sessionRef.current = session;

  const setSession = useCallback((updater) => {
    const rid = getActiveRoomSlug();
    const prev = sessionRef.current;
    const rawNext = typeof updater === "function" ? updater(prev) : updater;
    const prevUid = prev?.user?.user_id || null;
    const rawNextUid = rawNext?.user?.user_id || null;
    const next =
      rawNext && rawNextUid && !rawNext.token && prev?.token && prevUid === rawNextUid
        ? { ...rawNext, token: prev.token }
        : rawNext;
    const nextUid = next?.user?.user_id || null;

    if (prevUid !== nextUid) {
      lastBootstrapEtagRef.current = null;
      lastSecondaryEtagRef.current = null;
      if (secondaryBootTimerRef.current) {
        clearTimeout(secondaryBootTimerRef.current);
        secondaryBootTimerRef.current = null;
      }
      lastLoadAllAtRef.current = 0;
      if (prevUid && prevUid !== nextUid) {
        clearChatCache();
        clearCachedSalesOverview();
        try {
          [
            "circle_convs_cache",
            "circle_cache_conversations",
            "circle_tasks_cache",
            "circle_cache_tasks",
            "circle_admin_stats",
            "circle_admin_audit",
            "circle_admin_users",
            "circle_admin_invites",
            "circle_admin_access_reqs",
          ].forEach((k) => localStorage.removeItem(roomStorageKey(k, rid)));
        } catch {}
      }
    }

    sessionRef.current = next;
    cancelScheduledStorageWrite(roomStorageKey("circle_session_cache", rid));
    setAuthUserId(nextUid);
    setDraftActiveUserId(nextUid);
    setAuthToken(next?.token || null);

    try {
      const tabKey = roomStorageKey("circle_tab_session_cache", rid);
      const locKey = roomStorageKey("circle_session_cache", rid);
      if (next && nextUid) {
        upsertAccountInVault(next.account_vault_entry || next.user);
        recordRecentGoogleAccount({
          email: next.user?.email,
          name: next.user?.name,
          picture: next.user?.avatar || next.user?.picture,
          last_room_slug: rid,
        });
        const serialized = JSON.stringify(next);
        sessionStorage.setItem(tabKey, serialized);
        localStorage.setItem(locKey, serialized);
      } else {
        sessionStorage.removeItem(tabKey);
        localStorage.removeItem(locKey);
      }
    } catch {}

    setSessionState(next);
  }, []);

  const sortUsersAlphabetically = useCallback((list) => {
    if (!Array.isArray(list)) return [];
    return list
      .filter((u) => u && u.user_id && u.status !== "deleted")
      .sort((a, b) => {
        const nameA = String(a?.name || a?.email || "").trim();
        const nameB = String(b?.name || b?.email || "").trim();
        return nameA.localeCompare(nameB, "id", { sensitivity: "base" });
      });
  }, []);

  const [users, setUsersState] = useState(() => {
    try {
      const rid = getActiveRoomSlug();
      const cached = localStorage.getItem(roomStorageKey("circle_users_cache", rid));
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed
            .filter((u) => u && u.user_id && u.status !== "deleted")
            .sort((a, b) =>
              String(a?.name || a?.email || "").trim().localeCompare(String(b?.name || b?.email || "").trim(), "id", { sensitivity: "base" })
            );
        }
      }
      if (rid !== DEFAULT_ROOM_SLUG) return [];
    } catch {}
    return DEFAULT_USERS
      .filter((u) => u && u.user_id && u.status !== "deleted")
      .sort((a, b) =>
        String(a?.name || a?.email || "").trim().localeCompare(String(b?.name || b?.email || "").trim(), "id", { sensitivity: "base" })
      );
  });
  const setUsers = useCallback(
    (nextOrUpdater) => {
      setUsersState((prev) => {
        const next = typeof nextOrUpdater === "function" ? nextOrUpdater(prev) : nextOrUpdater;
        return sortUsersAlphabetically(next);
      });
    },
    [sortUsersAlphabetically]
  );

  const [deletedUsers, setDeletedUsersState] = useState(() => {
    try {
      const rid = getActiveRoomSlug();
      const cached = localStorage.getItem(roomStorageKey("circle_deleted_users_cache", rid));
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          return parsed.filter((u) => u && u.user_id && u.name);
        }
      }
    } catch {}
    return [];
  });
  const deletedUsersRef = useRef(deletedUsers);
  deletedUsersRef.current = deletedUsers;

  const setDeletedUsers = useCallback((nextOrUpdater, ridOverride) => {
    setDeletedUsersState((prev) => {
      const rawNext = typeof nextOrUpdater === "function" ? nextOrUpdater(prev) : nextOrUpdater;
      const byId = new Map();
      for (const u of Array.isArray(rawNext) ? rawNext : []) {
        if (!u || !u.user_id || !u.name) continue;
        byId.set(u.user_id, {
          ...u,
          status: "deleted",
          is_deleted: true,
          online: false,
        });
      }
      const list = Array.from(byId.values());
      deletedUsersRef.current = list;
      scheduleJsonStorageWrite(roomStorageKey("circle_deleted_users_cache", ridOverride), list);
      return list;
    });
  }, []);
  const [labels, setLabels] = useState(() => {
    try {
      const rid = getActiveRoomSlug();
      const cached = localStorage.getItem(roomStorageKey("circle_labels_cache", rid));
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) return parsed;
      }
      if (rid !== DEFAULT_ROOM_SLUG) return [];
    } catch {}
    return [
      { id: "lbl_asliri", name: "ASLI RI", color: "#FF5364" },
      { id: "lbl_tixfly", name: "TIXFLY", color: "#8B5CF6" },
      { id: "lbl_internal", name: "INTERNAL", color: "#1E293B" }
    ];
  });
  const [online, setOnline] = useState(() =>
    getActiveRoomSlug() === DEFAULT_ROOM_SLUG
      ? new Set(DEFAULT_USERS.map((u) => u.user_id))
      : new Set()
  );
  const [unread, setUnread] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(() =>
    getCachedUnreadMessagesCount(session?.user?.user_id)
  );
  useEffect(() => {
    setUnreadMessages(getCachedUnreadMessagesCount(session?.user?.user_id));
    return subscribeUnreadMessages((count) => {
      setUnreadMessages((prev) => (prev === count ? prev : count));
    });
  }, [session?.user?.user_id, currentRoomSlug]);
  const [serverCanAccessArchives, setServerCanAccessArchivesState] = useState(() => {
    try {
      const rid = getActiveRoomSlug();
      return localStorage.getItem(roomStorageKey("circle_can_access_archives_cache", rid)) === "1";
    } catch {
      return false;
    }
  });
  const setServerCanAccessArchives = useCallback((allowed, ridOverride = null) => {
    const nextVal = Boolean(allowed);
    setServerCanAccessArchivesState((prev) => (prev === nextVal ? prev : nextVal));
    try {
      const rid = ridOverride || getActiveRoomSlug();
      localStorage.setItem(roomStorageKey("circle_can_access_archives_cache", rid), nextVal ? "1" : "0");
    } catch {}
  }, []);
  const [themeDraft, setThemeDraft] = useState(null);
  const [topNotif, setTopNotif] = useState(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState(INITIAL_CLOUD_SYNC_STATUS);
  const [tasks, setTasks] = useState(() => {
    try {
      const rid = getActiveRoomSlug();
      const cached = localStorage.getItem(roomStorageKey("circle_tasks_cache", rid)) || localStorage.getItem(roomStorageKey("circle_cache_tasks", rid));
      const parsed = cached ? JSON.parse(cached) : [];
      return Array.isArray(parsed) ? parsed.map((t) => enforceTaskApprovalInvariant(t)) : [];
    } catch {
      return [];
    }
  });
  const [boards, setBoards] = useState(() => {
    try {
      const rid = getActiveRoomSlug();
      const cached = localStorage.getItem(roomStorageKey("circle_boards_cache", rid));
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          return parsed.filter((b) => b && b.id !== "brd_1").map((b) => ({ ...b, is_accessible: b.is_accessible ?? true }));
        }
      }
      if (rid !== DEFAULT_ROOM_SLUG) return [];
    } catch {}
    return DEFAULT_BOARDS;
  });
  const [orgUnits, setOrgUnits] = useState(() => {
    try {
      const rid = getActiveRoomSlug();
      const cached = localStorage.getItem(roomStorageKey("circle_org_units_cache", rid));
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) return parsed;
      }
      if (rid !== DEFAULT_ROOM_SLUG) return [];
    } catch {}
    return INITIAL_UNITS;
  });
  const readCachedPlatformNotices = useCallback((ridOverride = null) => {
    const fallback = {
      announcements: [],
      maintenance: { enabled: false, scope: null, message: "" },
      ads: [],
      login_branding: null,
      copywriting: {},
    };
    try {
      const rid = ridOverride || getActiveRoomSlug();
      const rawRoom = localStorage.getItem(roomStorageKey("circle_platform_notices_cache", rid));
      const rawGlobalCopy = localStorage.getItem("circle_platform_copywriting_cache");
      const parsedRoom = rawRoom ? JSON.parse(rawRoom) : null;
      const parsedGlobalCopy = rawGlobalCopy ? JSON.parse(rawGlobalCopy) : null;
      const copywriting =
        parsedRoom?.copywriting && typeof parsedRoom.copywriting === "object" && Object.keys(parsedRoom.copywriting).length > 0
          ? parsedRoom.copywriting
          : parsedGlobalCopy && typeof parsedGlobalCopy === "object"
            ? parsedGlobalCopy
            : {};
      return {
        announcements: Array.isArray(parsedRoom?.announcements) ? parsedRoom.announcements : [],
        maintenance: parsedRoom?.maintenance || fallback.maintenance,
        ads: Array.isArray(parsedRoom?.ads) ? parsedRoom.ads : [],
        login_branding: parsedRoom?.login_branding || null,
        copywriting,
      };
    } catch {
      return fallback;
    }
  }, []);
  const [platformNotices, setPlatformNoticesState] = useState(() => {
    const fallback = {
      announcements: [],
      maintenance: { enabled: false, scope: null, message: "" },
      ads: [],
      login_branding: null,
      copywriting: {},
    };
    try {
      const rid = getActiveRoomSlug();
      const rawRoom = localStorage.getItem(roomStorageKey("circle_platform_notices_cache", rid));
      const rawGlobalCopy = localStorage.getItem("circle_platform_copywriting_cache");
      const parsedRoom = rawRoom ? JSON.parse(rawRoom) : null;
      const parsedGlobalCopy = rawGlobalCopy ? JSON.parse(rawGlobalCopy) : null;
      const copywriting =
        parsedRoom?.copywriting && typeof parsedRoom.copywriting === "object" && Object.keys(parsedRoom.copywriting).length > 0
          ? parsedRoom.copywriting
          : parsedGlobalCopy && typeof parsedGlobalCopy === "object"
            ? parsedGlobalCopy
            : {};
      return {
        announcements: Array.isArray(parsedRoom?.announcements) ? parsedRoom.announcements : [],
        maintenance: parsedRoom?.maintenance || fallback.maintenance,
        ads: Array.isArray(parsedRoom?.ads) ? parsedRoom.ads : [],
        login_branding: parsedRoom?.login_branding || null,
        copywriting,
      };
    } catch {
      return fallback;
    }
  });
  const setPlatformNotices = useCallback((updater, ridOverride = null) => {
    setPlatformNoticesState((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      if (!next || typeof next !== "object") return prev;
      try {
        const rid = ridOverride || getActiveRoomSlug();
        scheduleJsonStorageWrite(roomStorageKey("circle_platform_notices_cache", rid), next);
        if (next.copywriting && typeof next.copywriting === "object") {
          localStorage.setItem("circle_platform_copywriting_cache", JSON.stringify(next.copywriting));
        }
      } catch {}
      try {
        if (JSON.stringify(prev) === JSON.stringify(next)) return prev;
      } catch {}
      return next;
    });
  }, []);
  const [dismissedAnnouncementIds, setDismissedAnnouncementIds] = useState([]);
  const dismissPlatformAnnouncement = useCallback((id) => {
    if (!id) return;
    setDismissedAnnouncementIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);
  const subs = useRef(new Set());
  const emit = useCallback((evt) => {
    subs.current.forEach((fn) => {
      try {
        fn(evt);
      } catch (err) {
        console.error("WS/event subscriber error:", err);
      }
    });
  }, []);
  const sock = useRef(null);
  /** @type {import("react").MutableRefObject<((force?: boolean) => Promise<void>) | null>} */
  const loadAllRef = useRef(null);
  const loadAllInFlightRef = useRef(null);
  const lastLoadAllAtRef = useRef(0);
  const lastBootstrapEtagRef = useRef(null);
  const lastSecondaryEtagRef = useRef(null);
  const secondaryBootTimerRef = useRef(null);
  const lastMsgSoundAtRef = useRef(0);
  const lastBookingSoundAtRef = useRef(0);

  const me = session?.user;
  const ws = session?.workspace;
  const prefs = useMemo(() => session?.prefs || {}, [session?.prefs]);
  const meRef = useRef(me);
  const wsRef = useRef(ws);
  const usersRef = useRef(users);
  const prefsRef = useRef(prefs);
  const tasksRef = useRef(tasks);
  meRef.current = me;
  wsRef.current = ws;
  usersRef.current = users;
  prefsRef.current = prefs;
  tasksRef.current = tasks;

  const applyServerTasksSafely = useCallback((incomingList, { silentSync = false } = {}) => {
    if (!Array.isArray(incomingList)) return false;
    const rid = getActiveRoomSlug();
    if (incomingList.length === 0 && rid === DEFAULT_ROOM_SLUG && (!hasCompletedInitialHydrate() || (Array.isArray(tasksRef.current) && tasksRef.current.length > 0))) {
      loadPersistentMirror()
        .then((m) => m.rehydrateIfServerRestarted(api))
        .then((restored) => {
        if (restored) {
          api.get("/tasks").then((r) => {
            if (Array.isArray(r.data)) {
              const normalized = r.data.map((t) => enforceTaskApprovalInvariant(t));
              setTasks(normalized);
              hydrateTasksWorkspaceCache({ tasks: normalized });
              scheduleJsonStorageWrite(roomStorageKey("circle_tasks_cache", rid), normalized);
              scheduleJsonStorageWrite(roomStorageKey("circle_cache_tasks", rid), normalized);
              emit({ type: "tasks:changed", silentSync: true });
            }
          }).catch(() => {});
        } else {
          setTasks([]);
          hydrateTasksWorkspaceCache({ tasks: [] });
          scheduleJsonStorageWrite(roomStorageKey("circle_tasks_cache", rid), []);
          scheduleJsonStorageWrite(roomStorageKey("circle_cache_tasks", rid), []);
          emit({ type: "tasks:changed", silentSync: true });
        }
      }).catch(() => {});
      return false;
    }
    const normalized = incomingList
      .filter((t) => t && !t.sales_trashed && !t.trashed)
      .map((t) => enforceTaskApprovalInvariant(t));
    setTasks(normalized);
    hydrateTasksWorkspaceCache({ tasks: normalized });
    scheduleJsonStorageWrite(roomStorageKey("circle_tasks_cache", rid), normalized);
    scheduleJsonStorageWrite(roomStorageKey("circle_cache_tasks", rid), normalized);
    if (silentSync) {
      emit({ type: "tasks:changed", silentSync: true });
    }
    return true;
  }, [emit]);

  const { userDeadlinesToday, userDeadlineReasons } = useMemo(() => {
    const set = new Set();
    const reasons = {};
    const statsByUser = new Map();
    const now = new Date();
    const nowMs = now.getTime();
    const todayY = now.getFullYear();
    const todayM = now.getMonth();
    const todayD = now.getDate();

    const doneKeys = new Set(["done"]);
    getAllKnownTaskStatuses(ws).forEach((s) => {
      if (s && s.is_done && s.key) doneKeys.add(s.key);
    });

    const ensureUserStat = (uid) => {
      let entry = statsByUser.get(uid);
      if (!entry) {
        entry = { active: 0, overdue: 0, today: 0, soon24h: 0, dueByTomorrow: 0 };
        statsByUser.set(uid, entry);
      }
      return entry;
    };

    (tasks || []).forEach((item) => {
      if (!item || item.archived || doneKeys.has(item.status)) return;

      const assignees = new Set();
      if (item.assignee_id) assignees.add(item.assignee_id);
      if (Array.isArray(item.assignee_ids)) {
        item.assignee_ids.forEach((id) => { if (id) assignees.add(id); });
      }
      if (Array.isArray(item.assignees)) {
        item.assignees.forEach((a) => {
          const uid = typeof a === "string" ? a : a?.user_id;
          if (uid) assignees.add(uid);
        });
      }
      if (assignees.size === 0) return;

      let isOverdue = false;
      let isToday = false;
      let isSoon24h = false;
      let isDueByTomorrow = false;

      if (item.deadline) {
        try {
          const dl = new Date(item.deadline);
          if (!isNaN(dl.getTime())) {
            const diffMs = dl.getTime() - nowMs;
            const hoursLeft = diffMs / 3600000;
            isToday = dl.getFullYear() === todayY && dl.getMonth() === todayM && dl.getDate() === todayD;
            isOverdue = diffMs < 0;
            isSoon24h = diffMs >= 0 && hoursLeft <= 24;
            isDueByTomorrow = diffMs < 0 || hoursLeft <= 48;
          }
        } catch {}
      }

      assignees.forEach((uid) => {
        const st = ensureUserStat(uid);
        st.active += 1;
        if (isOverdue) st.overdue += 1;
        if (isToday) st.today += 1;
        if (isSoon24h) st.soon24h += 1;
        if (isDueByTomorrow) st.dueByTomorrow += 1;
      });
    });

    statsByUser.forEach((st, uid) => {
      const isPressure = st.overdue > 0 || st.dueByTomorrow >= 5 || st.active >= 8;
      if (st.overdue > 0 || st.today > 0 || st.soon24h > 0 || isPressure) {
        set.add(uid);
        const parts = [];
        if (st.overdue > 0) parts.push(`${st.overdue} tugas overdue`);
        if (st.today > 0) parts.push(`${st.today} deadline hari ini`);
        else if (st.soon24h > 0) parts.push(`${st.soon24h} deadline < 24 jam`);
        if (st.dueByTomorrow >= 5 || st.active >= 8) parts.push(`Under Pressure (${st.active} tugas aktif)`);
        reasons[uid] = parts.join(" · ") || "Ada deadline mendesak / Under Pressure";
      }
    });

    return { userDeadlinesToday: set, userDeadlineReasons: reasons };
  }, [tasks, ws?.task_statuses, ws?.division_task_statuses]);

  const hasDeadlineToday = useCallback((userId) => {
    return Boolean(userId && userDeadlinesToday.has(userId));
  }, [userDeadlinesToday]);

  const loadAll = useCallback(async (force = false) => {
    if (!me?.user_id) return;
    if (loadAllInFlightRef.current) return loadAllInFlightRef.current;
    const now = Date.now();
    if (!force && now - lastLoadAllAtRef.current < 2000) {
      return;
    }
    const currentUid = me.user_id;
    const applySecondaryPayload = (secData, uid, rid) => {
      if (!secData || typeof secData !== "object") return;
      if (secData.notifications) {
        setUnread(secData.notifications.unread || 0);
        scheduleJsonStorageWrite(roomStorageKey(`circle_notifications_cache_${uid}`, rid), secData.notifications);
      }
      if (Array.isArray(secData.conversations)) {
        hydrateConversationsCache(secData.conversations, uid);
        emit({ type: "bootstrap:messages", conversations: secData.conversations });
      }
      if (Array.isArray(secData.tasks)) {
        applyServerTasksSafely(secData.tasks);
      }
      hydrateTasksWorkspaceCache({
        tasks: Array.isArray(secData.tasks) ? secData.tasks : undefined,
        allBoards: Array.isArray(secData.all_boards) ? secData.all_boards : undefined,
        projects: Array.isArray(secData.projects) ? secData.projects : undefined,
      });
      hydrateAdminPanelsCache({
        adminStats: secData.admin_stats,
        auditLogs: secData.audit_logs,
        invitations: secData.invitations,
        accessRequests: secData.access_requests,
        stickers: secData.stickers,
        recoveryKey: secData.recovery_key,
      });
      if (Array.isArray(secData.posts) || Array.isArray(secData.trending)) {
        hydratePostsCache(
          Array.isArray(secData.posts) ? secData.posts : undefined,
          Array.isArray(secData.trending) ? secData.trending : undefined
        );
        emit({
          type: "bootstrap:beranda",
          posts: Array.isArray(secData.posts) ? secData.posts : undefined,
          trending: Array.isArray(secData.trending) ? secData.trending : undefined,
        });
      }
      if (Array.isArray(secData.groups)) {
        hydrateGroupsCache(secData.groups, uid);
      }
      if (Array.isArray(secData.meetings)) {
        scheduleJsonStorageWrite(roomStorageKey(`circle_meetings_cache_${uid}`, rid), secData.meetings);
        scheduleJsonStorageWrite(roomStorageKey("circle_meetings_cache", rid), secData.meetings);
      }
      if (Array.isArray(secData.projects)) {
        scheduleJsonStorageWrite(roomStorageKey("circle_projects_cache", rid), secData.projects);
        if (uid) {
          scheduleJsonStorageWrite(roomStorageKey(`circle_projects_cache_${uid}`, rid), secData.projects);
        }
        emit({
          type: "bootstrap:dashboard",
          projects: secData.projects,
          meetings: secData.meetings,
        });
      }
    };

    const scheduleSecondaryBootstrap = (uid, rid, isForced) => {
      if (secondaryBootTimerRef.current) clearTimeout(secondaryBootTimerRef.current);
      const runSecondary = () => {
        secondaryBootTimerRef.current = null;
        if (meRef.current?.user_id !== uid) return;
        const secHeaders = !isForced && lastSecondaryEtagRef.current ? { "If-None-Match": lastSecondaryEtagRef.current } : {};
        api.get("/bootstrap?stage=secondary", {
          headers: secHeaders,
          validateStatus: (s) => (s >= 200 && s < 300) || s === 304,
        }).then((secRes) => {
          if (meRef.current?.user_id !== uid) return;
          if (secRes.status === 304) return;
          if (secRes.headers?.etag) lastSecondaryEtagRef.current = secRes.headers.etag;
          applySecondaryPayload(secRes.data, uid, rid);
        }).catch(() => {});
      };
      secondaryBootTimerRef.current = setTimeout(() => {
        if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
          window.requestIdleCallback(runSecondary, { timeout: 350 });
        } else {
          runSecondary();
        }
      }, 120);
    };

    const runPromise = (async () => {
      setBootstrapInFlight(true);
      try {
        let bootData = null;
        let usedStagedCore = false;
        try {
          const headers = !force && lastBootstrapEtagRef.current ? { "If-None-Match": lastBootstrapEtagRef.current } : {};
          const res = await api.get("/bootstrap?stage=core", {
            headers,
            timeout: 18000,
            validateStatus: (s) => (s >= 200 && s < 300) || s === 304,
          });
          if (res.status === 304) {
            lastLoadAllAtRef.current = Date.now();
            return;
          }
          if (res.headers?.etag) {
            lastBootstrapEtagRef.current = res.headers.etag;
          }
          bootData = res.data;
          usedStagedCore = bootData?.stage === "core";
        } catch {
          // Fallback to legacy individual calls if /bootstrap fails
          const [w, u, l, n, c, t, ds, p, tr, g] = await Promise.all([
            api.get("/workspace").catch(() => ({ data: null })),
            api.get("/users").catch(() => ({ data: null })),
            api.get("/labels").catch(() => ({ data: null })),
            api.get("/notifications").catch(() => ({ data: null })),
            api.get("/conversations").catch(() => ({ data: null })),
            api.get("/tasks").catch(() => ({ data: null })),
            api.get("/drive-shortcuts").catch(() => ({ data: null })),
            api.get("/posts").catch(() => ({ data: null })),
            api.get("/posts/trending").catch(() => ({ data: null })),
            api.get("/groups/browse").catch(() => ({ data: null })),
          ]);
          bootData = {
            workspace: w?.data,
            users: u?.data,
            labels: l?.data,
            notifications: n?.data,
            conversations: c?.data,
            tasks: t?.data,
            drive_shortcuts: ds?.data,
            posts: p?.data,
            trending: tr?.data,
            groups: g?.data,
          };
        }

        if (!bootData || typeof bootData !== "object") return;

        const rid = getActiveRoomSlug();
        let nextWorkspacePatch = null;
        let nextUserPatch = null;
        let nextPrefsPatch = null;

        if (bootData.workspace && typeof bootData.workspace === "object") {
          nextWorkspacePatch = bootData.workspace;
          reconcileMarketplaceEnabledCache(
            currentUid,
            bootData.workspace.marketplace_enabled !== false,
            bootData.workspace.marketplace_config
          );
        }
        if (Array.isArray(bootData.users) && bootData.users.length > 0) {
          const syncedUsers = bootData.users
            .filter((x) => x && x.user_id && x.status !== "deleted")
            .map((x) => (x.user_id === currentUid ? { ...x, online: true } : x));
          setUsers(syncedUsers);
          upsertAccountsListInVault(syncedUsers);
          setOnline(new Set([...syncedUsers.filter((x) => x.online).map((x) => x.user_id), currentUid]));
          scheduleJsonStorageWrite(roomStorageKey("circle_users_cache", rid), syncedUsers);
          const syncedMe = syncedUsers.find((x) => x.user_id === currentUid);
          if (syncedMe) {
            nextUserPatch = syncedMe;
            upsertAccountInVault(syncedMe);
          }
        } else {
          setOnline((prev) => (prev.has(currentUid) ? prev : new Set([...prev, currentUid])));
        }
        if (Array.isArray(bootData.deleted_users)) {
          setDeletedUsers(bootData.deleted_users, rid);
        }
        if (Array.isArray(bootData.labels)) {
          setLabels(bootData.labels);
          scheduleJsonStorageWrite(roomStorageKey("circle_labels_cache", rid), bootData.labels);
        }
        if (bootData.notifications) {
          setUnread(bootData.notifications.unread || 0);
          scheduleJsonStorageWrite(roomStorageKey(`circle_notifications_cache_${currentUid}`, rid), bootData.notifications);
        }
        if (Array.isArray(bootData.conversations)) {
          hydrateConversationsCache(bootData.conversations, currentUid);
          emit({ type: "bootstrap:messages", conversations: bootData.conversations });
        }
        if (Array.isArray(bootData.tasks)) {
          applyServerTasksSafely(bootData.tasks);
        }
        if (Array.isArray(bootData.boards)) {
          const cleanBoards = bootData.boards
            .filter((b) => b && b.id !== "brd_1")
            .map((b) => ({ ...b, is_accessible: b.is_accessible ?? true }));
          setBoards(cleanBoards);
          scheduleJsonStorageWrite(roomStorageKey("circle_boards_cache", rid), cleanBoards);
        }
        hydrateTasksWorkspaceCache({
          tasks: Array.isArray(bootData.tasks) ? bootData.tasks : undefined,
          boards: Array.isArray(bootData.boards) ? bootData.boards : undefined,
          allBoards: Array.isArray(bootData.all_boards) ? bootData.all_boards : undefined,
          projects: Array.isArray(bootData.projects) ? bootData.projects : undefined,
        });
        if (Array.isArray(bootData.org_units)) {
          setOrgUnits(bootData.org_units);
          hydrateOrgUnitsCache(bootData.org_units);
          scheduleJsonStorageWrite(roomStorageKey("circle_org_units_cache", rid), bootData.org_units);
        }
        hydrateAdminPanelsCache({
          adminStats: bootData.admin_stats,
          auditLogs: bootData.audit_logs,
          users: bootData.users,
          invitations: bootData.invitations,
          accessRequests: bootData.access_requests,
          divisions: bootData.workspace?.divisions,
          stickers: bootData.stickers,
          recoveryKey: bootData.recovery_key,
        });
        if (Array.isArray(bootData.drive_shortcuts)) {
          setCachedDriveShortcuts(bootData.drive_shortcuts);
        }
        if (Array.isArray(bootData.posts) || Array.isArray(bootData.trending)) {
          hydratePostsCache(
            Array.isArray(bootData.posts) ? bootData.posts : undefined,
            Array.isArray(bootData.trending) ? bootData.trending : undefined
          );
          if (Array.isArray(bootData.posts) && bootData.posts.length > 0) {
            const postImgUrls = [];
            for (const p of bootData.posts.slice(0, 20)) {
              for (const att of p?.attachments || []) {
                if (att?.id) postImgUrls.push(fileUrl(att.id));
              }
            }
            if (postImgUrls.length > 0) {
              setTimeout(() => {
                prewarmImages(postImgUrls, { concurrency: 8, maxCount: 36, optimizeAsAvatar: false });
              }, 30);
            }
          }
          emit({
            type: "bootstrap:beranda",
            posts: Array.isArray(bootData.posts) ? bootData.posts : undefined,
            trending: Array.isArray(bootData.trending) ? bootData.trending : undefined,
          });
        }
        if (Array.isArray(bootData.groups)) {
          hydrateGroupsCache(bootData.groups, currentUid);
        }
        if (bootData.prefs && typeof bootData.prefs === "object") {
          nextPrefsPatch = bootData.prefs;
          scheduleJsonStorageWrite(roomStorageKey("circle_user_prefs", rid), bootData.prefs);
        }
        // Apply workspace, synced user profile, and prefs in ONE batched setSession call
        if (nextWorkspacePatch || nextUserPatch || nextPrefsPatch) {
          setSession((s) => {
            if (!s) return s;
            return {
              ...s,
              ...(nextWorkspacePatch ? { workspace: nextWorkspacePatch } : {}),
              ...(nextUserPatch && s.user ? { user: { ...s.user, ...nextUserPatch } } : {}),
              ...(nextPrefsPatch ? { prefs: { ...(s.prefs || {}), ...nextPrefsPatch } } : {}),
            };
          });
        }
        if (Array.isArray(bootData.meetings)) {
          scheduleJsonStorageWrite(roomStorageKey(`circle_meetings_cache_${currentUid}`, rid), bootData.meetings);
          scheduleJsonStorageWrite(roomStorageKey("circle_meetings_cache", rid), bootData.meetings);
        }
        if (Array.isArray(bootData.notes)) {
          scheduleJsonStorageWrite(roomStorageKey(`circle_notes_cache_${currentUid || "anon"}`, rid), bootData.notes);
          scheduleJsonStorageWrite(roomStorageKey(`circle_sticky_notes_v1_${currentUid}`, rid), bootData.notes);
          scheduleJsonStorageWrite(roomStorageKey("circle_sticky_notes_v1", rid), bootData.notes);
        }
        if (Array.isArray(bootData.projects)) {
          scheduleJsonStorageWrite(roomStorageKey("circle_projects_cache", rid), bootData.projects);
          if (currentUid) {
            scheduleJsonStorageWrite(roomStorageKey(`circle_projects_cache_${currentUid}`, rid), bootData.projects);
          }
        }
        if (bootData.sales_overview && Array.isArray(bootData.sales_overview.deals)) {
          writeCachedSalesOverview(bootData.sales_overview, currentUid);
        }
        if (bootData.stats_team && typeof bootData.stats_team === "object") {
          hydrateTeamStatsCache(currentUid, bootData.stats_team, "default", "7d");
        }
        if (typeof bootData.can_access_archives === "boolean") {
          setServerCanAccessArchives(bootData.can_access_archives);
        }
        if (bootData.platform_notices && typeof bootData.platform_notices === "object") {
          setPlatformNotices((prev) => ({
            announcements: Array.isArray(bootData.platform_notices.announcements)
              ? bootData.platform_notices.announcements
              : prev.announcements || [],
            maintenance: bootData.platform_notices.maintenance || prev.maintenance || { enabled: false, scope: null, message: "" },
            ads: Array.isArray(bootData.platform_notices.ads)
              ? bootData.platform_notices.ads
              : prev.ads || [],
            login_branding: bootData.platform_notices.login_branding || prev.login_branding || null,
            copywriting:
              bootData.platform_notices.copywriting && typeof bootData.platform_notices.copywriting === "object"
                ? bootData.platform_notices.copywriting
                : prev.copywriting || {},
          }));
        }
        recordBootstrapDashboardData(currentUid, bootData);
        emit({
          type: "bootstrap:dashboard",
          meetings: bootData.meetings,
          notes: bootData.notes,
          projects: bootData.projects,
          boards: bootData.boards,
          sales_overview: bootData.sales_overview,
          stats_team: bootData.stats_team,
          drive_shortcuts: bootData.drive_shortcuts,
        });
        lastLoadAllAtRef.current = Date.now();
        if (usedStagedCore) {
          scheduleSecondaryBootstrap(currentUid, rid, force);
        }
      } finally {
        setBootstrapInFlight(false);
        loadAllInFlightRef.current = null;
      }
    })();
    loadAllInFlightRef.current = runPromise;
    return runPromise;
  }, [me?.user_id, setSession, applyServerTasksSafely, emit]);
  loadAllRef.current = loadAll;

  const checkAuth = useCallback(async () => {
    const rid = getActiveRoomSlug();
    let cachedPrefs = {};
    try {
      cachedPrefs = JSON.parse(localStorage.getItem(roomStorageKey("circle_user_prefs", rid)) || "{}");
    } catch {}
    try {
      const { data } = await api.get("/auth/me", { timeout: 15000 });
      const mergedPrefs = { ...cachedPrefs, ...(data.prefs || {}) };
      const resolvedToken = data.token || getAuthToken();
      if (resolvedToken) setAuthToken(resolvedToken);
      const nextSession = {
        token: resolvedToken || undefined,
        user: data.user,
        account_vault_entry: data.account_vault_entry || data.user,
        workspace: data.workspace,
        prefs: mergedPrefs
      };
      setSession(nextSession);
      if (data.workspace && typeof data.workspace === "object") {
        reconcileMarketplaceEnabledCache(
          data.user?.user_id,
          data.workspace.marketplace_enabled !== false,
          data.workspace.marketplace_config
        );
      }
      if (data.account_vault_entry || data.user) {
        upsertAccountInVault(data.account_vault_entry || data.user);
      }
      if (Array.isArray(data.users) && data.users.length > 0) {
        const cleanUsers = data.users.filter((x) => x && x.user_id && x.status !== "deleted");
        setUsers(cleanUsers);
        upsertAccountsListInVault(cleanUsers);
        setOnline(new Set(cleanUsers.filter((x) => x.online).map((x) => x.user_id)));
        scheduleJsonStorageWrite(roomStorageKey("circle_users_cache", rid), cleanUsers);
      }
      if (Array.isArray(data.deleted_users)) {
        setDeletedUsers(data.deleted_users, rid);
      }
      if (Array.isArray(data.labels) && data.labels.length > 0) {
        setLabels(data.labels);
        scheduleJsonStorageWrite(roomStorageKey("circle_labels_cache", rid), data.labels);
      }
      if (Array.isArray(data.org_units)) {
        setOrgUnits(data.org_units);
        hydrateOrgUnitsCache(data.org_units);
        scheduleJsonStorageWrite(roomStorageKey("circle_org_units_cache", rid), data.org_units);
      }
      if (Array.isArray(data.drive_shortcuts)) {
        setCachedDriveShortcuts(data.drive_shortcuts);
      }
      if (typeof data.can_access_archives === "boolean") {
        setServerCanAccessArchives(data.can_access_archives, rid);
      }
      if (data.platform_notices && typeof data.platform_notices === "object") {
        setPlatformNotices((prev) => ({
          announcements: Array.isArray(data.platform_notices.announcements)
            ? data.platform_notices.announcements
            : prev.announcements || [],
          maintenance: data.platform_notices.maintenance || prev.maintenance || { enabled: false, scope: null, message: "" },
          ads: Array.isArray(data.platform_notices.ads)
            ? data.platform_notices.ads
            : prev.ads || [],
          login_branding: data.platform_notices.login_branding || prev.login_branding || null,
          copywriting:
            data.platform_notices.copywriting && typeof data.platform_notices.copywriting === "object"
              ? data.platform_notices.copywriting
              : prev.copywriting || {},
        }), rid);
      }
      scheduleJsonStorageWrite(roomStorageKey("circle_user_prefs", rid), mergedPrefs);
    } catch (err) {
      const status = err?.response?.status;
      if (status === 401 || status === 403) {
        if (err?.response?.data?.was_removed || err?.response?.data?.revoked) {
          const curMe = meRef.current;
          if (curMe) removeAccountFromVault(curMe);
          setSession(null);
          return;
        }
        await loadPersistentMirror().then((m) => m.attemptAutoHydrateServer(api)).catch(() => false);
        try {
          const cachedRaw = sessionStorage.getItem(roomStorageKey("circle_tab_session_cache", rid)) || localStorage.getItem(roomStorageKey("circle_session_cache", rid));
          const cachedSess = cachedRaw ? JSON.parse(cachedRaw) : null;
          if (cachedSess?.user?.user_id) {
            const { data: rec } = await api.post("/auth/session-recover", {
              token: cachedSess.token || getAuthToken(),
              user: cachedSess.user,
              known_accounts: getKnownAccountsFromVault()
            });
            if (rec?.token && rec?.user) {
              setAuthToken(rec.token);
              if (typeof rec.can_access_archives === "boolean") {
                setServerCanAccessArchives(rec.can_access_archives, rid);
              }
              if (rec.platform_notices && typeof rec.platform_notices === "object") {
                setPlatformNotices((prev) => ({
                  announcements: Array.isArray(rec.platform_notices.announcements)
                    ? rec.platform_notices.announcements
                    : prev.announcements || [],
                  maintenance: rec.platform_notices.maintenance || prev.maintenance || { enabled: false, scope: null, message: "" },
                  ads: Array.isArray(rec.platform_notices.ads)
                    ? rec.platform_notices.ads
                    : prev.ads || [],
                  login_branding: rec.platform_notices.login_branding || prev.login_branding || null,
                  copywriting:
                    rec.platform_notices.copywriting && typeof rec.platform_notices.copywriting === "object"
                      ? rec.platform_notices.copywriting
                      : prev.copywriting || {},
                }), rid);
              }
              setSession({
                token: rec.token,
                user: rec.user,
                account_vault_entry: rec.account_vault_entry || rec.user,
                workspace: rec.workspace || cachedSess.workspace,
                prefs: { ...cachedPrefs, ...(rec.prefs || cachedSess.prefs || {}) }
              });
              return;
            }
          }
        } catch (recErr) {
          if (recErr?.response?.data?.was_removed || recErr?.response?.data?.revoked) {
            const curMe = meRef.current;
            if (curMe) removeAccountFromVault(curMe);
          }
        }
        setSession(null);
      } else if (!sessionRef.current?.user?.user_id) {
        setSession(null);
      }
    }
  }, [setSession]);

  const lastFreshLoginAtRef = useRef(0);

  // Listen for 401 session revocation / expiration from API interceptor (attempt auto-hydrate & session-recover before kicking out)
  useEffect(() => {
    let lastNotified = 0;
    let handling = false;
    const handleExpired = async (evt) => {
      if (handling) return;
      const eventAuthGen = evt?.detail?.authGen;
      const currentGenBefore = getAuthGeneration();
      if (typeof eventAuthGen === "number" && eventAuthGen !== currentGenBefore) {
        return;
      }
      const hadSessionUid = sessionRef.current?.user?.user_id || null;
      const hadToken = sessionRef.current?.token || getAuthToken();
      if (!hadSessionUid && !hadToken) {
        return;
      }
      handling = true;
      try {
        if (evt?.detail?.wasRemoved) {
          const curMe = meRef.current;
          if (curMe) removeAccountFromVault(curMe);
          invalidateApiGetCache();
          clearChatCache();
          setSession(null);
          const now = Date.now();
          if (now - lastNotified > 3000) {
            lastNotified = now;
            toast.error("Akun Anda telah dihapus oleh Super Admin. Silakan lengkapi data ulang jika ingin bergabung kembali.");
          }
          return;
        }
        await loadPersistentMirror().then((m) => m.attemptAutoHydrateServer(api)).catch(() => false);
        // If user just signed in manually while auto-hydrate ran, do NOT wipe out their new session
        if (getAuthGeneration() !== currentGenBefore && sessionRef.current?.user?.user_id && sessionRef.current?.token) {
          return;
        }
        try {
          const rid = getActiveRoomSlug();
          const cachedRaw = sessionStorage.getItem(roomStorageKey("circle_tab_session_cache", rid)) || localStorage.getItem(roomStorageKey("circle_session_cache", rid));
          const cachedSess = cachedRaw ? JSON.parse(cachedRaw) : null;
          if (cachedSess?.user?.user_id) {
            const { data: rec } = await api.post("/auth/session-recover", {
              token: cachedSess.token || getAuthToken(),
              user: cachedSess.user,
              known_accounts: getKnownAccountsFromVault()
            });
            if (rec?.token && rec?.user) {
              setSession((prev) => ({
                ...(prev || cachedSess),
                token: rec.token,
                user: rec.user,
                account_vault_entry: rec.account_vault_entry || rec.user,
                workspace: rec.workspace || prev?.workspace || cachedSess.workspace
              }));
              return;
            }
          }
        } catch (recErr) {
          if (recErr?.response?.data?.was_removed || recErr?.response?.data?.revoked) {
            const curMe = meRef.current;
            if (curMe) removeAccountFromVault(curMe);
          }
        }
        if (getAuthGeneration() !== currentGenBefore && sessionRef.current?.user?.user_id && sessionRef.current?.token) {
          return;
        }
        const now = Date.now();
        setSession(null);
        if (now - lastNotified > 3000) {
          lastNotified = now;
          toast.error("Sesi login berakhir atau telah dicabut. Silakan masuk kembali.");
        }
      } finally {
        handling = false;
      }
    };
    window.addEventListener("circle:session-expired", handleExpired);
    return () => window.removeEventListener("circle:session-expired", handleExpired);
  }, [setSession, checkAuth]);

  useEffect(() => {
    if (me?.user_id) {
      setAuthUserId(me.user_id);
      if (session?.token) setAuthToken(session.token);
      let cancelled = false;
      let bgHydrateTimer = null;
      let bgMirrorTimer = null;
      let bgPrefetchTimer = null;
      (async () => {
        // 1. Critical path: 1 single /api/bootstrap request so workspace is interactive ASAP
        await loadAll(true).catch(() => {});
        if (cancelled) return;
        // 2. Defer non-critical background hydration, mirror sync & push setup so initial render has zero contention
        bgHydrateTimer = setTimeout(async () => {
          if (cancelled) return;
          const mirrorMod = await loadPersistentMirror().catch(() => null);
          const restored = mirrorMod ? await mirrorMod.attemptAutoHydrateServer(api).catch(() => false) : false;
          if (!cancelled && restored) {
            clearFailedImages();
            await loadAll(true).catch(() => {});
          }
          if (!cancelled && mirrorMod) {
            bgMirrorTimer = setTimeout(() => {
              if (!cancelled) {
                mirrorMod.syncWorkspaceMirror(api, false).catch(() => {});
              }
            }, 6000);
          }
        }, 3500);
        bgPrefetchTimer = setTimeout(() => {
          if (cancelled) return;
          syncPushSubscription(api).catch(() => {});
        }, 4500);
      })();
      return () => {
        cancelled = true;
        if (bgHydrateTimer) clearTimeout(bgHydrateTimer);
        if (bgMirrorTimer) clearTimeout(bgMirrorTimer);
        if (bgPrefetchTimer) clearTimeout(bgPrefetchTimer);
      };
    }
  }, [me?.user_id, session?.token, loadAll]);

  // Reactive Cloud Firestore sync status + automatic persistent mirror (deferred after first paint & only when authenticated)
  useEffect(() => {
    if (!me?.user_id) {
      return undefined;
    }
    let cancelled = false;
    let fbSyncTimer = null;
    let unsubStatus = null;
    let unsubFb = null;

    const attachFirebaseListeners = () => {
      loadFirestoreBackup()
        .then((fb) => {
          if (cancelled) return;
          unsubStatus = fb.subscribeCloudSyncStatus(setCloudSyncStatus);
          unsubFb = fb.subscribeFirebaseAuth((fbUser) => {
            if (fbUser?.emailVerified && me?.user_id) {
              if (fbSyncTimer) clearTimeout(fbSyncTimer);
              fbSyncTimer = setTimeout(async () => {
                const mirrorMod = await loadPersistentMirror().catch(() => null);
                if (!mirrorMod) return;
                const restored = await mirrorMod.attemptAutoHydrateServer(api).catch(() => false);
                if (restored) {
                  loadAll().catch(() => {});
                } else {
                  mirrorMod.syncWorkspaceMirror(api, false, () => loadAllRef.current?.().catch(() => {})).catch(() => {});
                }
              }, 8000);
            }
          });
        })
        .catch(() => {});
    };

    const bootDeferTimer = setTimeout(() => {
      if (cancelled) return;
      if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(attachFirebaseListeners, { timeout: 2500 });
      } else {
        attachFirebaseListeners();
      }
    }, 2400);

    const intervalId = setInterval(() => {
      loadPersistentMirror()
        .then((m) => m.syncWorkspaceMirror(api, false, () => loadAllRef.current?.().catch(() => {})))
        .catch(() => {});
    }, 300000);

    const onHide = () => {
      if (document.visibilityState === "hidden") {
        loadPersistentMirror().then((m) => m.syncWorkspaceMirror(api, false)).catch(() => {});
      }
    };
    const onPageHide = () => {
      loadPersistentMirror().then((m) => m.syncWorkspaceMirror(api, false)).catch(() => {});
    };

    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      cancelled = true;
      clearTimeout(bootDeferTimer);
      if (fbSyncTimer) clearTimeout(fbSyncTimer);
      unsubStatus?.();
      unsubFb?.();
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [me?.user_id, loadAll]);

  const syncCloudNow = useCallback(async () => {
    const [fb, mirrorMod] = await Promise.all([loadFirestoreBackup(), loadPersistentMirror()]);
    if (!fb.firebaseAuth.currentUser?.emailVerified) {
      toast.info("Hubungkan akun Google terlebih dahulu agar Cloud Firestore aktif.");
      return false;
    }
    if (fb.isFirestoreQuotaPaused()) {
      toast.warning("Kuota tulis harian gratis Firestore sudah tercapai hari ini (reset besok 00:05 UTC). Data Anda tetap aman tersimpan di server & cache lokal.");
      return false;
    }
    const res = await mirrorMod.syncWorkspaceMirror(api, true, () => loadAllRef.current?.().catch(() => {}), true);
    const latest = fb.getCloudSyncStatus();
    if (latest.lastError) {
      toast.error(latest.lastError);
      return false;
    }
    if (res?.pulledNewFromShared) {
      await loadAllRef.current?.().catch(() => {});
      toast.success("Data tim terbaru dari Cloud Firestore berhasil digabungkan & disinkronkan!");
    } else {
      toast.success("Semua data workspace tersimpan aman di Cloud Firestore!");
    }
    return true;
  }, []);

  const connectCloudGoogle = useCallback(async () => {
    try {
      const [{ googleBasicSignIn }, fb, mirrorMod] = await Promise.all([
        loadAuthModule(),
        loadFirestoreBackup(),
        loadPersistentMirror(),
      ]);
      const res = await googleBasicSignIn();
      if (res?.user) {
        await mirrorMod.attemptAutoHydrateServer(api).catch(() => false);
        await mirrorMod.syncWorkspaceMirror(api, false, () => loadAllRef.current?.().catch(() => {}), false).catch(() => {});
        await loadAllRef.current?.().catch(() => {});
        if (fb.isFirestoreQuotaPaused()) {
          toast.info(`Akun Google terhubung (${res.user.email}). Sinkronisasi Firestore dijeda hingga reset kuota besok; data aman di server lokal.`);
        } else {
          toast.success(`Cloud Firestore aktif (${res.user.email})!`);
        }
        return true;
      }
      return false;
    } catch (err) {
      const code = err?.code || "";
      if (code === "auth/unauthorized-domain") {
        toast.error(`Domain "${window.location.hostname}" belum ditambahkan ke Authorized Domains Firebase Auth.`);
      } else if (code === "auth/popup-blocked") {
        toast.error("Popup Google diblokir browser. Izinkan pop-up untuk menghubungkan Cloud Firestore.");
      } else if (code === "auth/popup-closed-by-user") {
        toast.info("Popup login Google ditutup sebelum selesai.");
      } else {
        toast.error(err?.message || "Gagal menghubungkan Google OAuth (pastikan popup tidak diblokir atau email terverifikasi).");
      }
      return false;
    }
  }, []);

  // Sync PWA App Badge count with unread notifications
  useEffect(() => {
    syncAppBadge(unread);
  }, [unread]);

  // Forward Service Worker notificationclick navigation events into React Router
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return undefined;
    const onSwMessage = (event) => {
      if (event?.data?.type === "CIRCLE_NAVIGATE" && event?.data?.url) {
        window.dispatchEvent(new CustomEvent("circle:navigate", { detail: { url: event.data.url } }));
      }
    };
    navigator.serviceWorker.addEventListener("message", onSwMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onSwMessage);
  }, []);

  useEffect(() => {
    applyTheme(buildTheme(ws?.theme, prefs, themeDraft));
  }, [ws?.theme, prefs, themeDraft]);

  useEffect(() => {
    if (ws?.notification_sound_config) {
      setWorkspaceSoundConfig(ws.notification_sound_config);
    }
  }, [ws?.notification_sound_config]);

  // Synchronize browser tab Favicon dynamically with Global Platform Favicon (controlled exclusively by Superpower Admin in Platform Console)
  useEffect(() => {
    const faviconHref =
      platformNotices?.login_branding?.favicon_url ||
      "/assets/aistudio/657343220_18309991366279811_6828424809008890253_n_c00cf220.png";

    const iconLinks = document.querySelectorAll("link[rel='icon'], link[rel='shortcut icon']");
    if (iconLinks.length > 0) {
      iconLinks.forEach((lnk) => {
        if (lnk.getAttribute("href") !== faviconHref) {
          lnk.setAttribute("href", faviconHref);
        }
      });
    } else {
      const iconLink = document.createElement("link");
      iconLink.rel = "icon";
      iconLink.href = faviconHref;
      document.head.appendChild(iconLink);
    }

    let appleTouchLink = document.querySelector("link[rel='apple-touch-icon']");
    if (!appleTouchLink) {
      appleTouchLink = document.createElement("link");
      appleTouchLink.rel = "apple-touch-icon";
      document.head.appendChild(appleTouchLink);
    }
    if (appleTouchLink.getAttribute("href") !== faviconHref) {
      appleTouchLink.setAttribute("href", faviconHref);
    }
  }, [platformNotices?.login_branding?.favicon_url]);

  useEffect(() => {
    const effectiveMode = prefs?.theme_mode || ws?.theme?.default_mode || "light";
    if (effectiveMode !== "system") return undefined;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const fn = () => applyTheme(buildTheme(ws?.theme, prefs, themeDraft));
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, [prefs, ws?.theme, themeDraft]);

  useEffect(() => {
    if (!me?.user_id || me?.is_demo || me?.needs_onboarding || me?.is_verified) return;
    const seenKey = roomStorageKey(`circle_verify_prompt_seen_${me.user_id}`);
    try {
      if (localStorage.getItem(seenKey)) return;
      localStorage.setItem(seenKey, "1");
    } catch {}
    const timer = setTimeout(() => {
      setTopNotif({
        id: `verify_prompt_${me.user_id}`,
        title: "Lengkapi Profil 100% untuk Centang Verified",
        body: `Profil Anda baru terisi ${me.profile_completion || 0}%. Lengkapi seluruh form di Ubah Profil untuk mendapatkan centang Verified!`,
        type: "profile_verify",
        link: `/people/${me.user_id}?edit=1`,
      });
    }, 900);
    return () => clearTimeout(timer);
  }, [me?.user_id, me?.is_demo, me?.needs_onboarding, me?.is_verified, me?.profile_completion]);

  useEffect(() => {
    if (!me?.user_id) return undefined;
    let closed = false;
    let timer;
    let hasWsConnectedOnce = false;
    const connect = () => {
      const s = new WebSocket(wsUrl());
      sock.current = s;
      s.onopen = () => {
        if (me?.user_id && s.readyState === 1) {
          s.send(JSON.stringify({ type: "identify", user_id: me.user_id, token: getAuthToken() }));
        }
        if (hasWsConnectedOnce) {
          api.get("/tasks").then((r) => {
            if (Array.isArray(r.data)) {
              applyServerTasksSafely(r.data, { silentSync: true });
            }
          }).catch(() => {});
        }
        hasWsConnectedOnce = true;
      };
      s.onmessage = (m) => {
        let evt;
        try {
          evt = JSON.parse(m.data);
        } catch {
          return;
        }
        if (!evt || typeof evt !== "object") return;
        try {
        if (evt.type === "presence" && evt.data?.user_id) {
          const targetUid = evt.data.user_id;
          const myUid = meRef.current?.user_id || me?.user_id;
          const isUserOnline = targetUid === myUid ? true : Boolean(evt.data.online);
          const incomingAvail = evt.data.availability_status;
          setOnline((prev) => {
            const hasTarget = prev.has(targetUid);
            const hasMe = !myUid || prev.has(myUid);
            if (hasTarget === isUserOnline && hasMe) return prev;
            const n = new Set(prev);
            isUserOnline ? n.add(targetUid) : n.delete(targetUid);
            if (myUid) n.add(myUid);
            return n;
          });
          setUsers((prev) => {
            const list = Array.isArray(prev) ? prev : [];
            const idx = list.findIndex((u) => u.user_id === targetUid);
            if (idx === -1) return prev;
            const cur = list[idx];
            const nextAvail = incomingAvail || cur.availability_status;
            if (Boolean(cur.online) === isUserOnline && cur.availability_status === nextAvail) {
              return prev;
            }
            const next = list.map((u, i) =>
              i === idx
                ? {
                    ...u,
                    online: isUserOnline,
                    ...(incomingAvail ? { availability_status: incomingAvail } : {}),
                  }
                : u
            );
            return next;
          });
          if (incomingAvail && targetUid === myUid) {
            setSession((s) => {
              if (!s?.user) return s;
              if (s.user.availability_status === incomingAvail && s.user.online === true) return s;
              return { ...s, user: { ...s.user, availability_status: incomingAvail, online: true } };
            });
          }
        }
        if (evt.type === "location:ping") {
          const curMe = meRef.current;
          if (curMe?.user_id && curMe.share_location !== false) {
            autoSyncLocationIfGranted(curMe, { force: true }).catch(() => {});
          }
          return;
        }
        const playMsgSoundOnce = () => {
          const nowMs = Date.now();
          if (nowMs - lastMsgSoundAtRef.current > 450) {
            lastMsgSoundAtRef.current = nowMs;
            playSound("message_notif");
          }
        };
        const playBookingRegisterSoundOnce = () => {
          const nowMs = Date.now();
          if (nowMs - lastBookingSoundAtRef.current > 1800) {
            lastBookingSoundAtRef.current = nowMs;
            playSound("cash_register");
          }
        };
        const myUid = meRef.current?.user_id || me?.user_id;
        if (evt.type === "notification") {
          if (evt.data?.user_id && myUid && evt.data.user_id !== myUid) return;
          const curCid = evt.data?.conversation_id;
          const curPath = typeof window !== "undefined" ? window.location.pathname : "";
          const isViewingThisChat = Boolean(
            curCid && (curPath === `/messages/${curCid}` || curPath.endsWith(`/messages/${curCid}`))
          );
          if (!isViewingThisChat) {
            if (!evt.data?.replaced_unread) {
              setUnread((x) => x + 1);
            }
            const nextNotif = {
              id: evt.data.id || `notif_${Date.now()}`,
              title: evt.data.title,
              body: evt.data.body,
              type: evt.data.type,
              category: evt.data.category,
              link: evt.data.link,
              access_request: evt.data.access_request,
              group_id: evt.data.group_id,
              requester_id: evt.data.requester_id,
              conversation_id: evt.data.conversation_id,
              task_id: evt.data.task_id,
              post_id: evt.data.post_id,
              sender: evt.data.sender
            };
            if (hasTopNotifQuickAction(nextNotif)) setTopQuickActionNotifActive(true);
            setTopNotif(nextNotif);
            const isBookingNotif = evt.data?.type === "booking_new";
            const isMsgNotif =
              evt.data?.category === "messages" ||
              evt.data?.category === "dm" ||
              ["dm", "message", "group_message"].includes(evt.data?.type) ||
              Boolean(evt.data?.conversation_id);
            if (isBookingNotif) {
              playBookingRegisterSoundOnce();
            } else if (isMsgNotif) {
              playMsgSoundOnce();
            } else {
              playSound("notification");
            }
            const curPrefs = prefsRef.current || prefs;
            const catKey = evt.data?.category === "dm" ? "messages" : evt.data?.category;
            const catEnabled = !catKey || curPrefs?.notifications?.[catKey] !== false;
            if (catEnabled) {
              showSystemNotification(evt.data, {
                alwaysWhenVisible: Boolean(curPrefs?.notifications?.system_always_in_pwa)
              });
            }
          }
        }
        if (evt.type === "message:new" && evt.data) {
          // Ignore private/group messages meant for conversations this user is not part of
          if (Array.isArray(evt.data.member_ids) && myUid && !evt.data.member_ids.includes(myUid)) {
            return;
          }
          if (String(evt.data.conversation_id || "").startsWith("conv_circle_") && myUid && evt.data.conversation_id !== `conv_circle_${myUid}`) {
            return;
          }
          if (!Array.isArray(evt.data.member_ids) && myUid && evt.data.conversation_id) {
            const cachedConvs = getCachedConversationList(myUid);
            if (Array.isArray(cachedConvs) && cachedConvs.length > 0) {
              const knownConv = cachedConvs.find((c) => c && c.id === evt.data.conversation_id);
              if (knownConv) {
                const knownMems = Array.isArray(knownConv.member_ids)
                  ? knownConv.member_ids
                  : (Array.isArray(knownConv.members) ? knownConv.members : null);
                if ((knownMems && !knownMems.includes(myUid)) || knownConv.is_member === false) {
                  return;
                }
              } else if (evt.data.conversation_type === "group") {
                return;
              }
            }
          }
          // Always cache incoming messages immediately in memory & localStorage so opening any chat has 0ms delay
          appendMessageToCache(evt.data);
          const curPathForUnread = typeof window !== "undefined" ? window.location.pathname : "";
          const incomingCid = evt.data.conversation_id;
          const isViewingIncomingChat = Boolean(
            incomingCid && (curPathForUnread === `/messages/${incomingCid}` || curPathForUnread.endsWith(`/messages/${incomingCid}`))
          );
          if (evt.data.sender_id !== myUid && incomingCid && !isViewingIncomingChat) {
            incrementConversationUnreadInCache(incomingCid, myUid, evt.data.id);
          }
          const alreadyNotifiedViaEvent =
            Array.isArray(evt.data.notified_user_ids) &&
            Boolean(myUid) &&
            evt.data.notified_user_ids.includes(myUid);
          if (evt.data.sender_id !== myUid && !evt.data.silent_popup && !alreadyNotifiedViaEvent) {
            const curPath = typeof window !== "undefined" ? window.location.pathname : "";
            const targetCid = evt.data.conversation_id;
            const isCurrentlyInThisChat = Boolean(
              targetCid && (curPath === `/messages/${targetCid}` || curPath.endsWith(`/messages/${targetCid}`))
            );
            if (!isCurrentlyInThisChat) {
              const curUsers = usersRef.current || users;
              const curDeleted = deletedUsersRef.current || [];
              const curWs = wsRef.current || ws;
              const curPrefs = prefsRef.current || prefs;
              const sid = evt.data.sender_id;
              const sender =
                (sid === "user_circle_assistant"
                  ? { name: curWs?.assistant_name || "Asli", avatar: curWs?.assistant_avatar }
                  : null) ||
                (Array.isArray(curUsers) ? curUsers.find((u) => u && u.user_id === sid) : null) ||
                (Array.isArray(curDeleted) ? curDeleted.find((u) => u && u.user_id === sid) : null);
              const msgTitle = evt.data.conversation_type === "group" && evt.data.conversation_name
                ? `${sender?.name || "Rekan Kerja"} di ${evt.data.conversation_name}`
                : `Pesan Baru dari ${sender?.name || "Asli"}`;
              const msgBody = evt.data.text || "Mengirimkan pesan baru";
              const nextNotif = {
                id: `msg_notif_${Date.now()}`,
                title: msgTitle,
                body: msgBody,
                type: evt.data.type || "dm",
                conversation_id: evt.data.conversation_id,
                sender,
                access_request: evt.data.access_request
              };
              if (hasTopNotifQuickAction(nextNotif)) setTopQuickActionNotifActive(true);
              setTopNotif(nextNotif);
              const isMutedConv = (curPrefs?.muted_conversations || []).includes(evt.data.conversation_id);
              if (!isMutedConv && curPrefs?.notifications?.messages !== false) {
                playMsgSoundOnce();
              }
              // For group chats (which don't emit a separate notification event), trigger OS/PWA notification too
              if (evt.data.conversation_type === "group" && !isMutedConv && curPrefs?.notifications?.messages !== false) {
                showSystemNotification(
                  {
                    id: evt.data.id,
                    title: msgTitle,
                    body: msgBody,
                    type: "message",
                    conversation_id: evt.data.conversation_id,
                    tag: evt.data.conversation_id
                  },
                  { alwaysWhenVisible: Boolean(curPrefs?.notifications?.system_always_in_pwa) }
                );
              }
            }
          }
        }
        if (evt.type === "read" && evt.data?.conversation_id && evt.data?.user_id === myUid) {
          markConversationReadInCache(evt.data.conversation_id, myUid);
        }
        if (evt.type === "message:update" && evt.data) {
          updateMessageInCache(evt.data);
        }
        if (evt.type === "conversation:upsert" && evt.data) {
          invalidateApiGetCache("/conversations");
          const mems = Array.isArray(evt.data.member_ids)
            ? evt.data.member_ids
            : (Array.isArray(evt.data.members) ? evt.data.members : null);
          const isNonMember =
            Boolean(myUid) &&
            evt.data.id !== `conv_circle_${myUid}` &&
            ((mems && !mems.includes(myUid)) || evt.data.is_member === false);
          if (isNonMember) {
            removeConversationFromCache(evt.data.id, myUid);
          } else {
            upsertConversationInCache(evt.data, myUid);
          }
        }
        if ((evt.type === "groups:changed" || evt.type === "group:updated") && evt.data) {
          invalidateApiGetCache("/groups/browse");
          invalidateApiGetCache("/conversations");
          upsertGroupInCache(evt.data, myUid);
          const mems = Array.isArray(evt.data.member_ids)
            ? evt.data.member_ids
            : (Array.isArray(evt.data.members) ? evt.data.members : null);
          const isNonMember =
            Boolean(myUid) &&
            ((mems && !mems.includes(myUid)) || evt.data.is_member === false);
          if (isNonMember) {
            removeConversationFromCache(evt.data.id, myUid);
          } else {
            upsertConversationInCache({ ...evt.data, type: "group" }, myUid);
          }
        } else if (evt.type === "groups:changed" || evt.type === "group:deleted") {
          invalidateApiGetCache("/groups/browse");
          invalidateApiGetCache("/conversations");
        }
        if (evt.type === "conversations:changed") {
          invalidateApiGetCache("/conversations");
          api.get("/conversations", { noCache: true }).then((r) => {
            if (Array.isArray(r.data)) hydrateConversationsCache(r.data, myUid);
          }).catch(() => {});
        }
        if (evt.type === "sales:changed") {
          invalidateApiGetCache("/sales");
        }
        if (evt.type === "booking_updated") {
          invalidateApiGetCache("/bookings");
          if (evt.action === "created" && evt.is_public_booking) {
            playBookingRegisterSoundOnce();
          }
        }
        if (evt.type === "tasks:changed" || evt.type === "boards:changed") {
          invalidateApiGetCache("/tasks");
          invalidateApiGetCache("/boards");
          invalidateApiGetCache("/stats/team");
          invalidateApiGetCache("/projects");
          invalidateApiGetCache("/sales");
        } else if (evt.type === "post:updated" || evt.type === "post:created" || evt.type === "post:deleted") {
          invalidateApiGetCache("/posts");
        } else if (evt.type === "meeting:new" || evt.type === "meeting:updated" || evt.type === "meeting:delete") {
          invalidateApiGetCache("/meetings");
        } else if (evt.type === "projects:changed") {
          invalidateApiGetCache("/projects");
        } else if (evt.type === "drive_shortcuts:changed") {
          invalidateApiGetCache("/drive-shortcuts");
        } else if (evt.type === "marketplace:changed") {
          invalidateApiGetCache("/marketplace");
        } else if (evt.type === "users:changed") {
          invalidateApiGetCache("/users");
          invalidateApiGetCache("/admin/users");
          invalidateApiGetCache("/hr");
          invalidateApiGetCache("/org");
        } else if (
          evt.type === "workspace:changed" ||
          evt.type === "workspace:updated" ||
          evt.type === "workspace:restored"
        ) {
          invalidateApiGetCache();
        }
        if (evt.type === "conversation:deleted" && evt.id) {
          const curUid = meRef.current?.user_id || me?.user_id;
          const delMsgIds = Array.isArray(evt.deleted_message_ids) ? evt.deleted_message_ids : [];
          if (evt.is_circle_clear) {
            if (delMsgIds.length > 0) loadPersistentMirror().then((m) => m.recordDeletedEntityIds(delMsgIds)).catch(() => {});
            clearConversationMessagesCache(evt.id, curUid);
          } else {
            loadPersistentMirror().then((m) => m.recordDeletedEntityIds([evt.id, ...delMsgIds])).catch(() => {});
            removeConversationFromCache(evt.id, curUid);
            if (evt.conv_type === "group") {
              removeGroupFromCache(evt.id, curUid);
            }
          }
        }
        if (evt.type === "group:deleted" && evt.id) {
          const delMsgIds = Array.isArray(evt.deleted_message_ids) ? evt.deleted_message_ids : [];
          loadPersistentMirror().then((m) => m.recordDeletedEntityIds([evt.id, ...delMsgIds])).catch(() => {});
        }
        if (evt.type === "notes:changed" && evt.action === "delete" && evt.deleted_id) {
          loadPersistentMirror().then((m) => m.recordDeletedEntityIds([evt.deleted_id])).catch(() => {});
        }
        if (evt.type === "post:deleted" && (evt.id || Array.isArray(evt.deleted_ids))) {
          loadPersistentMirror().then((m) => m.recordDeletedEntityIds(Array.isArray(evt.deleted_ids) ? evt.deleted_ids : [evt.id])).catch(() => {});
        }
        if (evt.type === "meeting:delete" && (evt.id || Array.isArray(evt.deleted_ids))) {
          loadPersistentMirror().then((m) => m.recordDeletedEntityIds([
            ...(evt.id ? [evt.id] : []),
            ...(Array.isArray(evt.deleted_ids) ? evt.deleted_ids : []),
          ])).catch(() => {});
        }
        if (evt.type === "boards:changed" && evt.deleted_id) {
          loadPersistentMirror().then((m) => m.recordDeletedEntityIds([evt.deleted_id])).catch(() => {});
        }
        if (evt.type === "instagram_tracker:changed" && evt.deleted_id) {
          loadPersistentMirror().then((m) => m.recordDeletedEntityIds([evt.deleted_id])).catch(() => {});
        }
        if (evt.type === "checkpoint_templates:changed") {
          if (Array.isArray(evt.deleted_ids) && evt.deleted_ids.length > 0) {
            loadPersistentMirror().then((m) => m.recordDeletedCheckpointTemplateIds(evt.deleted_ids)).catch(() => {});
          }
          if (Array.isArray(evt.templates)) {
            try {
              localStorage.setItem(roomStorageKey("circle_checkpoint_templates"), JSON.stringify(evt.templates));
            } catch {}
            setSession((s) =>
              s
                ? {
                    ...s,
                    workspace: {
                      ...(s.workspace || {}),
                      checkpoint_templates: evt.templates,
                      checkpoint_templates_initialized: true,
                      deleted_checkpoint_template_ids:
                        evt.deleted_ids || s.workspace?.deleted_checkpoint_template_ids || [],
                    },
                  }
                : s
            );
          }
        }
        if (evt.type === "workspace:restored") {
          lastBootstrapEtagRef.current = null;
          lastSecondaryEtagRef.current = null;
          lastLoadAllAtRef.current = 0;
          clearChatCache();
          loadPersistentMirror()
            .then((m) => m.resetLocalMirrorAfterRestore(api))
            .catch(() => {})
            .finally(() => {
              loadAllRef.current?.(true)?.catch(() => {});
            });
          emit(evt);
          return;
        }
        if (evt.type === "labels:changed") {
          api.get("/labels").then((r) => {
            if (Array.isArray(r.data)) setLabels(r.data);
          }).catch(() => {});
          emit(evt);
          return;
        }
        if (evt.type === "workspace:changed" || evt.type === "workspace:updated") {
          if (evt.data && typeof evt.data === "object") {
            if (Array.isArray(evt.data.deleted_checkpoint_template_ids) && evt.data.deleted_checkpoint_template_ids.length > 0) {
              loadPersistentMirror().then((m) => m.recordDeletedCheckpointTemplateIds(evt.data.deleted_checkpoint_template_ids)).catch(() => {});
            }
            if (Array.isArray(evt.data.checkpoint_templates)) {
              try {
                localStorage.setItem(roomStorageKey("circle_checkpoint_templates"), JSON.stringify(evt.data.checkpoint_templates));
              } catch {}
            }
            setSession((s) => (s ? { ...s, workspace: evt.data } : s));
            reconcileMarketplaceEnabledCache(
              me?.user_id,
              evt.data.marketplace_enabled !== false,
              evt.data.marketplace_config
            );
          } else {
            api.get("/workspace").then((r) => {
              if (r.data && typeof r.data === "object") {
                if (Array.isArray(r.data.deleted_checkpoint_template_ids) && r.data.deleted_checkpoint_template_ids.length > 0) {
                  loadPersistentMirror().then((m) => m.recordDeletedCheckpointTemplateIds(r.data.deleted_checkpoint_template_ids)).catch(() => {});
                }
                if (Array.isArray(r.data.checkpoint_templates)) {
                  try {
                    localStorage.setItem(roomStorageKey("circle_checkpoint_templates"), JSON.stringify(r.data.checkpoint_templates));
                  } catch {}
                }
                setSession((s) => (s ? { ...s, workspace: r.data } : s));
                reconcileMarketplaceEnabledCache(
                  me?.user_id,
                  r.data.marketplace_enabled !== false,
                  r.data.marketplace_config
                );
              }
            }).catch(() => {});
          }
          if (evt.data?.marketplace_enabled !== undefined) {
            prefetchMarketplaceStateLazy(me?.user_id);
          }
        }
        if (evt.type === "platform:announcements") {
          setPlatformNotices((prev) => ({
            ...prev,
            announcements: Array.isArray(evt.data) ? evt.data : [],
          }));
        }
        if (evt.type === "platform:maintenance") {
          setPlatformNotices((prev) => ({
            ...prev,
            maintenance: evt.data || { enabled: false, scope: null, message: "" },
          }));
        }
        if (evt.type === "platform:ads") {
          setPlatformNotices((prev) => ({
            ...prev,
            ads: Array.isArray(evt.data) ? evt.data : [],
          }));
        }
        if (evt.type === "platform:branding") {
          setPlatformNotices((prev) => ({
            ...prev,
            login_branding: evt.data || prev.login_branding || null,
          }));
        }
        if (evt.type === "platform:copywriting") {
          const nextCopy = evt.data && typeof evt.data === "object" ? evt.data : {};
          setPlatformNotices((prev) => ({
            ...prev,
            copywriting: nextCopy,
          }));
          setSession((s) => {
            if (!s) return s;
            const nextWs = s.workspace ? { ...s.workspace, custom_copywriting: {} } : s.workspace;
            const nextPrefs = s.prefs ? { ...s.prefs } : s.prefs;
            if (nextPrefs && nextPrefs.custom_copywriting) {
              delete nextPrefs.custom_copywriting;
            }
            return { ...s, workspace: nextWs, prefs: nextPrefs };
          });
        }
        if (evt.type === "user:force_logout") {
          const curMe = meRef.current;
          const targetUid = String(evt.user_id || "").trim();
          if (curMe && targetUid && curMe.user_id === targetUid) {
            invalidateApiGetCache();
            clearChatCache();
            setSession(null);
            toast.error(evt.reason || "Sesi login Anda dicabut. Silakan masuk kembali.");
          }
          return;
        }
        if (evt.type === "user:removed") {
          const curMe = meRef.current;
          const remUid = String(evt.user_id || "").trim();
          const remEmail = String(evt.email || "").toLowerCase().trim();
          if (remUid || remEmail) {
            removeAccountFromVault({ user_id: remUid, email: remEmail });
            // Capture the deleted user's display profile before removing from active users so historical
            // ownership (tasks, deals, posts, logs, etc.) keeps showing their real name instead of "?".
            const existingRemoved = (Array.isArray(usersRef.current) ? usersRef.current : []).find(
              (u) =>
                u &&
                ((remUid && u.user_id === remUid) ||
                  (remEmail && String(u.email || "").toLowerCase().trim() === remEmail))
            );
            const tombstone = evt.deleted_profile && evt.deleted_profile.user_id
              ? evt.deleted_profile
              : existingRemoved && existingRemoved.user_id && existingRemoved.name
                ? {
                    user_id: existingRemoved.user_id,
                    name: existingRemoved.name,
                    email: existingRemoved.email,
                    avatar: existingRemoved.avatar || existingRemoved.picture,
                    picture: existingRemoved.picture || existingRemoved.avatar,
                    department: existingRemoved.department,
                    job_title: existingRemoved.job_title,
                    role: existingRemoved.role,
                    deleted_at: new Date().toISOString(),
                    status: "deleted",
                    is_deleted: true,
                  }
                : null;
            if (tombstone) {
              setDeletedUsers((prev) => [...(Array.isArray(prev) ? prev : []), tombstone]);
            }
            setUsers((prev) => {
              const next = (Array.isArray(prev) ? prev : []).filter(
                (u) =>
                  u &&
                  u.status !== "deleted" &&
                  (!remUid || u.user_id !== remUid) &&
                  (!remEmail || String(u.email || "").toLowerCase().trim() !== remEmail)
              );
              scheduleJsonStorageWrite(roomStorageKey("circle_users_cache"), next);
              return next;
            });
          }
          if (remUid) {
            purgeDeletedUserConversationsFromCache(remUid, myUid);
            invalidateApiGetCache("/conversations");
            invalidateApiGetCache("/users");
          }
          if (
            curMe &&
            ((remUid && curMe.user_id === remUid) ||
              (remEmail && String(curMe.email || "").toLowerCase().trim() === remEmail))
          ) {
            invalidateApiGetCache();
            clearChatCache();
            setSession(null);
            toast.error("Akun Anda telah dihapus oleh Super Admin. Silakan lengkapi data ulang jika ingin bergabung kembali.");
          }
        }
        if (evt.type === "users:changed") {
          api.get("/users").then((r) => {
            if (Array.isArray(r.data)) {
              const curUid = meRef.current?.user_id;
              const synced = r.data
                .filter((u) => u && u.user_id && u.status !== "deleted")
                .map((u) => (u.user_id === curUid ? { ...u, online: true } : u));
              setUsers(synced);
              setOnline(new Set([...synced.filter((x) => x.online).map((x) => x.user_id), ...(curUid ? [curUid] : [])]));
              scheduleJsonStorageWrite(roomStorageKey("circle_users_cache"), synced);
              setSession((s) => {
                if (!s?.user) return s;
                const updatedMe = synced.find((u) => u.user_id === s.user.user_id);
                if (!updatedMe) return s;
                return { ...s, user: { ...s.user, ...updatedMe } };
              });
            }
          }).catch(() => {});
          api.get("/users/deleted").then((r) => {
            if (Array.isArray(r.data)) {
              setDeletedUsers(r.data);
            }
          }).catch(() => {});
        }
        if (evt.type === "org:changed" && Array.isArray(evt.units)) {
          setOrgUnits(evt.units);
          hydrateOrgUnitsCache(evt.units);
          scheduleJsonStorageWrite(roomStorageKey("circle_org_units_cache"), evt.units);
        }
        if (evt.type === "drive_shortcuts:changed" && Array.isArray(evt.data)) {
          if (evt.deleted_id) loadPersistentMirror().then((m) => m.recordDeletedEntityIds([evt.deleted_id])).catch(() => {});
          setCachedDriveShortcuts(evt.data);
        }
        if (evt.type === "tasks:changed") {
          if (evt.deleted_id || (Array.isArray(evt.deleted_ids) && evt.deleted_ids.length > 0)) {
            const delList = evt.deleted_id ? [evt.deleted_id] : evt.deleted_ids;
            loadPersistentMirror().then((m) => m.recordDeletedTaskIds(delList)).catch(() => {});
            const delSet = new Set(delList.map(String));
            setTasks((prev) => {
              const list = Array.isArray(prev) ? prev : [];
              const next = list.filter((x) => !delSet.has(String(x.id)));
              scheduleJsonStorageWrite(roomStorageKey("circle_tasks_cache"), next);
              scheduleJsonStorageWrite(roomStorageKey("circle_cache_tasks"), next);
              return next;
            });
          } else if (evt.task) {
            const incoming = evt.task;
            const curMe = meRef.current || me;
            const uid = curMe?.user_id;
            const isSuper = ["super_admin", "workspace_admin"].includes(curMe?.role);
            const isInvolved = Boolean(
              uid && (
                incoming.assignee_id === uid ||
                (Array.isArray(incoming.assignee_ids) && incoming.assignee_ids.includes(uid)) ||
                incoming.created_by === uid ||
                (Array.isArray(incoming.requestor_ids) && incoming.requestor_ids.includes(uid)) ||
                (Array.isArray(incoming.collaborator_ids) && incoming.collaborator_ids.includes(uid)) ||
                (Array.isArray(incoming.checkpoints) && incoming.checkpoints.some((c) => c && c.assignee_id === uid))
              )
            );
            const matchesDept = Boolean(
              curMe?.department && incoming.department &&
              String(curMe.department).trim().toLowerCase() === String(incoming.department).trim().toLowerCase()
            );
            if (incoming.sales_trashed || incoming.trashed) {
              setTasks((prev) => {
                const list = Array.isArray(prev) ? prev : [];
                const next = list.filter((x) => x.id !== incoming.id);
                scheduleJsonStorageWrite(roomStorageKey("circle_tasks_cache"), next);
                scheduleJsonStorageWrite(roomStorageKey("circle_cache_tasks"), next);
                return next;
              });
            } else if (isSuper || isInvolved || matchesDept) {
              setTasks((prev) => {
                const list = Array.isArray(prev) ? prev : [];
                const existing = list.find((x) => x.id === incoming.id);
                const mergedIncoming = existing
                  ? (mergeTasksArrayNonDestructive([existing], [incoming])[0] || enforceTaskApprovalInvariant(incoming))
                  : enforceTaskApprovalInvariant(incoming);
                const next = existing
                  ? list.map((x) => (x.id === incoming.id ? mergedIncoming : x))
                  : [mergedIncoming, ...list];
                scheduleJsonStorageWrite(roomStorageKey("circle_tasks_cache"), next);
                scheduleJsonStorageWrite(roomStorageKey("circle_cache_tasks"), next);
                return next;
              });
            } else {
              // If user previously saw it or might have invited-board access, sync cleanly with server
              api.get("/tasks").then((r) => {
                if (Array.isArray(r.data)) {
                  applyServerTasksSafely(r.data);
                }
              }).catch(() => {});
            }
          } else {
            api.get("/tasks").then((r) => {
              if (Array.isArray(r.data)) {
                applyServerTasksSafely(r.data);
              }
            }).catch(() => {});
          }
        }
        if (evt.type === "tasks:deleted" && (evt.id || Array.isArray(evt.ids))) {
          const delList = evt.id ? [evt.id] : evt.ids;
          loadPersistentMirror().then((m) => m.recordDeletedTaskIds(delList)).catch(() => {});
          const delSet = new Set(delList.map(String));
          setTasks((prev) => {
            const list = Array.isArray(prev) ? prev : [];
            const next = list.filter((x) => !delSet.has(String(x.id)));
            scheduleJsonStorageWrite(roomStorageKey("circle_tasks_cache"), next);
            scheduleJsonStorageWrite(roomStorageKey("circle_cache_tasks"), next);
            return next;
          });
        }
        if (evt.type === "marketplace:changed") {
          if (typeof evt.enabled === "boolean") {
            setSession((s) => {
              if (!s?.workspace || s.workspace.marketplace_enabled === evt.enabled) return s;
              return { ...s, workspace: { ...s.workspace, marketplace_enabled: evt.enabled } };
            });
            reconcileMarketplaceEnabledCache(me?.user_id, evt.enabled);
            prefetchMarketplaceStateLazy(me?.user_id);
          }
        }
        if (
          [
            "tasks:changed",
            "tasks:deleted",
            "notes:changed",
            "message:new",
            "message:update",
            "posts:changed",
            "users:changed",
            "workspace:changed",
            "workspace:updated",
            "org:changed",
            "groups:changed",
            "conversations:changed",
            "conversation:deleted",
            "marketplace:changed",
            "auto_backup:created",
          ].includes(evt.type)
        ) {
          loadPersistentMirror()
            .then((m) =>
              m.scheduleRealtimeCloudSync(api, 4000, () => {
                loadAllRef.current?.().catch(() => {});
              })
            )
            .catch(() => {});
        }
        emit(evt);
        try {
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("circle:ws", { detail: evt }));
          }
        } catch {}
        } catch (err) {
          console.error("WS message handler error:", err);
        }
      };
      s.onerror = () => {
        // Silent error handler to prevent unhandled rejection when connection closes prematurely
      };
      s.onclose = () => {
        if (!closed) timer = setTimeout(connect, 3000);
      };
    };
    connect();
    const ping = setInterval(() => {
      if (sock.current?.readyState === 1) {
        sock.current.send(JSON.stringify({ type: "ping", user_id: me.user_id }));
      }
    }, 20000);
    let lastFocusWorkspaceSync = 0;
    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible" && me?.user_id) {
        const wsOpen = sock.current?.readyState === 1;
        if (wsOpen) {
          sock.current.send(JSON.stringify({ type: "identify", user_id: me.user_id, token: getAuthToken() }));
        }
        const now = Date.now();
        // Throttle focus sync to 30s and leverage ETag-cached /api/bootstrap (304 Not Modified when unchanged)
        if (now - lastFocusWorkspaceSync >= 30000) {
          lastFocusWorkspaceSync = now;
          if (!wsOpen) {
            loadAllRef.current?.(false).catch(() => {});
          }
        }
      }
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    return () => {
      closed = true;
      clearTimeout(timer);
      clearInterval(ping);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      sock.current?.close();
    };
  }, [me?.user_id, currentRoomSlug]);

  const userMap = useMemo(() => {
    const map = {};
    if (Array.isArray(deletedUsers)) {
      for (const u of deletedUsers) {
        if (u?.user_id) map[u.user_id] = u;
      }
    }
    if (Array.isArray(users)) {
      for (const u of users) {
        if (u?.user_id) map[u.user_id] = u;
      }
    }
    return map;
  }, [users, deletedUsers]);
  const labelMap = useMemo(
    () => Object.fromEntries((Array.isArray(labels) ? labels : []).map((l) => [l.id, l])),
    [labels]
  );
  const statuses = useMemo(
    () => normalizeTaskStatusList(ws?.task_statuses, true),
    [ws?.task_statuses]
  );
  const allStatuses = useMemo(
    () => getAllKnownTaskStatuses(ws),
    [ws?.task_statuses, ws?.division_task_statuses]
  );
  const getStatusesForDivision = useCallback(
    (division) => getDivisionTaskStatuses(ws, division),
    [ws?.task_statuses, ws?.division_task_statuses]
  );
  const effectiveCopywriting = useMemo(
    () => getEffectiveCopywriting(ws?.custom_copywriting, prefs?.custom_copywriting, platformNotices?.copywriting),
    [ws?.custom_copywriting, prefs?.custom_copywriting, platformNotices?.copywriting]
  );
  const t = useCallback(
    (key, fallback) => getTranslation(key, effectiveCopywriting, fallback),
    [effectiveCopywriting]
  );

  const reloadTasks = useCallback(() => api.get("/tasks").then((r) => {
    if (Array.isArray(r.data)) {
      applyServerTasksSafely(r.data);
    }
  }), [applyServerTasksSafely]);

  const handleSetTopNotif = useCallback((d) => {
    setTopQuickActionNotifActive(hasTopNotifQuickAction(d));
    setTopNotif(d);
  }, []);

  const closeTopNotif = useCallback(() => {
    setTopQuickActionNotifActive(false);
    setTopNotif(null);
  }, []);

  const reloadUsers = useCallback(() => {
    api.get("/users/deleted").then((r) => {
      if (Array.isArray(r.data)) setDeletedUsers(r.data);
    }).catch(() => {});
    return api.get("/users").then((r) => {
      if (Array.isArray(r.data)) {
        const curUid = meRef.current?.user_id;
        const synced = r.data
          .filter((u) => u && u.user_id && u.status !== "deleted")
          .map((u) => (u.user_id === curUid ? { ...u, online: true } : u));
        setUsers(synced);
      setOnline(new Set([...synced.filter((x) => x.online).map((x) => x.user_id), ...(curUid ? [curUid] : [])]));
      scheduleJsonStorageWrite(roomStorageKey("circle_users_cache"), synced);
      setSession((s) => {
        if (!s?.user) return s;
        const updatedMe = synced.find((u) => u.user_id === s.user.user_id);
        if (!updatedMe) return s;
        return { ...s, user: { ...s.user, ...updatedMe } };
      });
    }
    });
  }, [setSession, setDeletedUsers, setUsers]);

  const reloadLabels = useCallback(() => api.get("/labels").then((r) => {
    if (Array.isArray(r.data)) {
      setLabels(r.data);
      scheduleJsonStorageWrite(roomStorageKey("circle_labels_cache"), r.data);
    }
  }), []);

  const reloadWs = useCallback(() => api.get("/workspace").then((r) => {
    if (r.data && typeof r.data === "object") {
      reconcileMarketplaceEnabledCache(
        meRef.current?.user_id,
        r.data.marketplace_enabled !== false,
        r.data.marketplace_config
      );
    }
    setSession((s) => {
      if (Array.isArray(r.data?.divisions)) {
        scheduleJsonStorageWrite(roomStorageKey("circle_admin_divisions"), r.data.divisions);
      }
      return s ? { ...s, workspace: r.data } : s;
    });
  }), [setSession]);

  const savePrefs = useCallback(async (patch) => {
    setSession((s) => {
      const nextPrefs = { ...(s?.prefs || {}), ...patch };
      scheduleJsonStorageWrite(roomStorageKey("circle_user_prefs"), nextPrefs);
      return s ? { ...s, prefs: nextPrefs } : s;
    });
    try {
      const { data } = await api.put("/prefs", patch);
      setSession((s) => {
        const synced = { ...(s?.prefs || {}), ...data };
        scheduleJsonStorageWrite(roomStorageKey("circle_user_prefs"), synced);
        return s ? { ...s, prefs: synced } : s;
      });
    } catch (e) {
      console.warn("Server prefs sync warning:", e);
    }
  }, [setSession]);

  const subscribe = useCallback((fn) => {
    subs.current.add(fn);
    return () => subs.current.delete(fn);
  }, []);

  const send = useCallback(
    (obj) => sock.current?.readyState === 1 && sock.current.send(JSON.stringify(obj)),
    []
  );

  const updateAvailabilityStatus = useCallback(async (newStatus) => {
    const normalized = String(newStatus || "online").toLowerCase().trim();
    const uid = meRef.current?.user_id;
    if (!uid) return;
    setSession((s) => {
      if (!s?.user) return s;
      return { ...s, user: { ...s.user, availability_status: normalized, online: true } };
    });
    setUsers((prev) => {
      const next = (Array.isArray(prev) ? prev : []).map((u) =>
        u.user_id === uid ? { ...u, availability_status: normalized, online: true } : u
      );
      scheduleJsonStorageWrite(roomStorageKey("circle_users_cache"), next);
      return next;
    });
    try {
      await api.post("/presence/status", { user_id: uid, availability_status: normalized });
    } catch (err) {
      console.warn("Failed to sync availability status:", err);
    }
  }, [setSession]);

  const enterRoomSession = useCallback((slug, sessionPayload) => {
    const cleanSlug = switchActiveRoom(slug);
    clearChatCache();
    clearCachedSalesOverview();
    clearDriveShortcutsCache();
    clearArchivesCache();
    resetAllBootstrapCaches();
    import("../pages/marketplace/marketplaceStore")
      .then((m) => m.clearMarketplaceCache?.())
      .catch(() => {});
    loadPersistentMirror()
      .then((m) => m.resetMirrorRuntimeState?.())
      .catch(() => {});
    lastBootstrapEtagRef.current = null;
    lastSecondaryEtagRef.current = null;
    if (secondaryBootTimerRef.current) {
      clearTimeout(secondaryBootTimerRef.current);
      secondaryBootTimerRef.current = null;
    }
    lastLoadAllAtRef.current = 0;
    setCurrentRoomSlug(cleanSlug);
    const initialUsers = sessionPayload?.user?.user_id ? [sessionPayload.user] : [];
    setUsers(initialUsers);
    try {
      const cachedDel = localStorage.getItem(roomStorageKey("circle_deleted_users_cache", cleanSlug));
      const parsedDel = cachedDel ? JSON.parse(cachedDel) : [];
      setDeletedUsers(Array.isArray(parsedDel) ? parsedDel : [], cleanSlug);
    } catch {
      setDeletedUsers([], cleanSlug);
    }
    setOnline(sessionPayload?.user?.user_id ? new Set([sessionPayload.user.user_id]) : new Set());
    setLabels([]);
    setTasks([]);
    setBoards([]);
    setOrgUnits([]);
    setUnread(0);
    setPlatformNotices(readCachedPlatformNotices(cleanSlug), cleanSlug);
    try {
      setServerCanAccessArchivesState(
        localStorage.getItem(roomStorageKey("circle_can_access_archives_cache", cleanSlug)) === "1"
      );
    } catch {}
    if (sessionPayload && sessionPayload.user?.user_id) {
      lastFreshLoginAtRef.current = Date.now();
      if (typeof sessionPayload.can_access_archives === "boolean") {
        setServerCanAccessArchives(sessionPayload.can_access_archives, cleanSlug);
      }
      if (sessionPayload.platform_notices && typeof sessionPayload.platform_notices === "object") {
        setPlatformNotices((prev) => ({
          announcements: Array.isArray(sessionPayload.platform_notices.announcements)
            ? sessionPayload.platform_notices.announcements
            : prev.announcements || [],
          maintenance: sessionPayload.platform_notices.maintenance || prev.maintenance || { enabled: false, scope: null, message: "" },
          ads: Array.isArray(sessionPayload.platform_notices.ads)
            ? sessionPayload.platform_notices.ads
            : prev.ads || [],
          login_branding: sessionPayload.platform_notices.login_branding || prev.login_branding || null,
          copywriting:
            sessionPayload.platform_notices.copywriting && typeof sessionPayload.platform_notices.copywriting === "object"
              ? sessionPayload.platform_notices.copywriting
              : prev.copywriting || {},
        }), cleanSlug);
      }
      const nextSess = {
        token: sessionPayload.token,
        user: sessionPayload.user,
        account_vault_entry: sessionPayload.account_vault_entry || sessionPayload.user,
        workspace: sessionPayload.workspace,
        prefs: sessionPayload.prefs || {},
      };
      setSession(nextSess);
      if (nextSess.user?.user_id) setAuthUserId(nextSess.user.user_id);
      if (nextSess.token) setAuthToken(nextSess.token);
      if (cleanSlug === DEFAULT_ROOM_SLUG && (nextSess.account_vault_entry || nextSess.user)) {
        upsertAccountInVault(nextSess.account_vault_entry || nextSess.user);
      }
    } else {
      setSession(null);
    }
    return cleanSlug;
  }, [setSession]);

  const logout = useCallback(async () => {
    flushAllDrafts();
    await Promise.race([
      api.post("/auth/logout").catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 200)),
    ]);
    clearChatCache();
    clearCachedSalesOverview();
    clearDriveShortcutsCache();
    clearArchivesCache();
    resetAllBootstrapCaches();
    import("../pages/marketplace/marketplaceStore")
      .then((m) => m.clearMarketplaceCache?.())
      .catch(() => {});
    loadPersistentMirror()
      .then((m) => m.resetMirrorRuntimeState?.())
      .catch(() => {});
    setSession(null);
  }, [setSession]);

  // Lazily prewarm only NEW avatar URLs during idle time so presence updates never re-trigger image bursts.
  const warmedAvatarUrlsRef = useRef(new Set());
  useEffect(() => {
    if (!me?.user_id) return;
    const newAvatars = [];
    const seen = warmedAvatarUrlsRef.current;
    const enqueue = (src) => {
      if (!src || seen.has(src)) return;
      seen.add(src);
      newAvatars.push(src);
    };
    enqueue(me.avatar || me.picture);
    enqueue(ws?.assistant_avatar);
    if (Array.isArray(users)) {
      for (const u of users) {
        enqueue(u?.avatar || u?.picture);
      }
    }
    const logoUrl =
      ws?.logo_file_id && ws.logo_file_id !== "default_workspace_logo"
        ? fileUrl(ws.logo_file_id)
        : null;
    const shouldWarmLogo = Boolean(logoUrl && !seen.has(logoUrl));
    if (shouldWarmLogo) seen.add(logoUrl);

    // Warm all sidebar/workspace route chunks immediately after authentication so every menu click renders in 0ms
    preloadAllRoutes();

    if (newAvatars.length === 0 && !shouldWarmLogo) return;
    const timer = setTimeout(() => {
      if (newAvatars.length > 0) {
        prewarmImages(newAvatars, { concurrency: 6, maxCount: 40, optimizeAsAvatar: true });
      }
      if (shouldWarmLogo) {
        prewarmImages([logoUrl], { concurrency: 2, maxCount: 2, optimizeAsAvatar: false });
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [me?.user_id, me?.avatar, me?.picture, ws?.logo_file_id, ws?.assistant_avatar, users]);

  const canAccessArchives = useMemo(
    () => canAccessEmployeeArchives(me, { users, serverFlag: serverCanAccessArchives }),
    [me, users, serverCanAccessArchives]
  );
  const hrModuleEnabled = ws?.hr_enabled !== false;
  const salesModuleEnabled = ws?.sales_enabled !== false;
  const marketingModuleEnabled = ws?.marketing_enabled !== false;
  const canAccessHr = useMemo(() => hrModuleEnabled && canAccessHrHub(me), [hrModuleEnabled, me]);
  const isHr = useMemo(() => isHrRole(me), [me]);
  const salesPipelines = useMemo(() => getWorkspaceSalesPipelines(ws), [ws]);
  const accessibleSalesPipelines = useMemo(
    () => (salesModuleEnabled ? getAccessibleSalesPipelines(ws, me) : []),
    [salesModuleEnabled, ws, me]
  );
  const canAccessSales = useMemo(
    () => salesModuleEnabled && canAccessSalesPipeline(me, ws),
    [salesModuleEnabled, me, ws]
  );
  const canAccessMarketing = useMemo(
    () => marketingModuleEnabled && canAccessMarketingHub(me),
    [marketingModuleEnabled, me]
  );

  // Prewarm Marketing Hub chunk & dashboard data during idle so first click opens instantly with 0ms delay
  useEffect(() => {
    if (!me?.user_id || !canAccessMarketing) return undefined;
    const timer = setTimeout(() => {
      preloadRoute("/marketing");
      prefetchRouteData("/marketing");
    }, 600);
    return () => clearTimeout(timer);
  }, [me?.user_id, canAccessMarketing, currentRoomSlug]);

  const salesPersona = useMemo(() => getUserSalesPersona(me), [me]);

  const [gpsStatus, setGpsStatus] = useState("idle");
  const [gpsActivating, setGpsActivating] = useState(false);

  const applySyncedLiveLocation = useCallback(
    (res) => {
      if (!res?.live_location) return;
      const uid = meRef.current?.user_id;
      if (!uid) return;
      const patch = {
        live_location: res.live_location,
        location_status: res.location_status || res.live_location.label,
      };
      setSession((s) => (s?.user?.user_id === uid ? { ...s, user: { ...s.user, ...patch } } : s));
      setUsers((prev) => {
        const next = (Array.isArray(prev) ? prev : []).map((u) =>
          u.user_id === uid ? { ...u, ...patch } : u
        );
        scheduleJsonStorageWrite(roomStorageKey("circle_users_cache"), next);
        return next;
      });
    },
    [setSession]
  );

  const activateLiveGpsNow = useCallback(async () => {
    if (!meRef.current?.user_id) return null;
    setGpsActivating(true);
    try {
      const res = await detectAndSyncLiveLocation({
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 0,
      });
      if (res?.live_location) {
        applySyncedLiveLocation(res);
        setGpsStatus("granted");
        toast.success(
          `GPS aktif · ${res.live_location.label || "Lokasi terdeteksi"} (${formatRadiusMeters(resolveRadiusMeters(res.live_location))})`
        );
      }
      return res;
    } catch (err) {
      if (err?.code === 1) {
        setGpsStatus("denied");
      } else {
        setGpsStatus("needs_gesture");
      }
      toast.error(err?.message || "Gagal mengaktifkan lokasi GPS.");
      return null;
    } finally {
      setGpsActivating(false);
    }
  }, [applySyncedLiveLocation]);

  // Automatically activate & sync live GPS location as soon as the user opens the app
  useEffect(() => {
    if (!me?.user_id || me?.share_location === false) {
      setGpsStatus("idle");
      return;
    }
    let cancelled = false;
    const uid = me.user_id;
    const autoPromptKey = `circle_gps_auto_prompted_${uid}`;

    const runOpenSync = async ({ force = false, allowAutoPrompt = false } = {}) => {
      const result = await autoActivateLocationOnOpen(meRef.current, { force, allowAutoPrompt });
      if (cancelled || !result) return;
      if (result.data?.live_location) {
        applySyncedLiveLocation(result.data);
      }
      if (result.status && result.status !== "disabled") {
        setGpsStatus(result.status);
      }
    };

    const initTimer = setTimeout(() => {
      let alreadyAutoPrompted = false;
      try {
        alreadyAutoPrompted = sessionStorage.getItem(autoPromptKey) === "1";
        if (!alreadyAutoPrompted) sessionStorage.setItem(autoPromptKey, "1");
      } catch {}
      runOpenSync({ force: false, allowAutoPrompt: !alreadyAutoPrompted });
    }, 2200);

    const interval = setInterval(() => {
      runOpenSync({ force: true, allowAutoPrompt: false });
    }, 10 * 60 * 1000);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        runOpenSync({ force: false, allowAutoPrompt: false });
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    const unsubPerm = subscribeGeolocationPermissionChange((nextState) => {
      if (cancelled) return;
      if (nextState === "granted") {
        setGpsStatus("granted");
        runOpenSync({ force: true, allowAutoPrompt: false });
      } else if (nextState === "denied") {
        setGpsStatus("denied");
      } else if (nextState === "prompt") {
        setGpsStatus("needs_gesture");
      }
    });

    return () => {
      cancelled = true;
      clearTimeout(initTimer);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      unsubPerm();
    };
  }, [me?.user_id, me?.share_location, applySyncedLiveLocation]);

  const value = useMemo(() => {
    return {
      session, setSession, currentRoomSlug, enterRoomSession,
      me, ws, prefs, users, deletedUsers, userMap, labels, labelMap, online, unread, setUnread, unreadMessages,
      tasks, boards, orgUnits, userDeadlinesToday, userDeadlineReasons, hasDeadlineToday,
      reloadTasks,
      topNotif,
      setTopNotif: handleSetTopNotif,
      showTopNotif: handleSetTopNotif,
      closeTopNotif,
      statuses,
      allStatuses,
      getStatusesForDivision,
      isAdmin: ["super_admin", "workspace_admin"].includes(me?.role),
      isHr,
      canAccessHr,
      canAccessSales,
      canAccessMarketing,
      salesPipelines,
      accessibleSalesPipelines,
      salesPersona,
      isManager: ["super_admin", "workspace_admin", "department_manager", "project_manager"].includes(me?.role),
      canAccessArchives,
      isDemo: !!me?.is_demo,
      lang: "en",
      effectiveCopywriting,
      t,
      themeDraft, setThemeDraft,
      reloadUsers,
      reloadLabels,
      reloadWs,
      savePrefs,
      subscribe,
      send,
      updateAvailabilityStatus,
      logout,
      checkAuth,
      reloadAll: loadAll,
      cloudSyncStatus,
      syncCloudNow,
      connectCloudGoogle,
      gpsStatus,
      gpsActivating,
      activateLiveGpsNow,
      platformNotices,
      dismissedAnnouncementIds,
      dismissPlatformAnnouncement,
    };
  }, [session, setSession, currentRoomSlug, enterRoomSession, me, ws, prefs, users, deletedUsers, userMap, labels, labelMap, statuses, allStatuses, getStatusesForDivision, effectiveCopywriting, t, online, unread, unreadMessages, topNotif, themeDraft, tasks, boards, orgUnits, userDeadlinesToday, userDeadlineReasons, hasDeadlineToday, reloadTasks, handleSetTopNotif, closeTopNotif, canAccessArchives, isHr, canAccessHr, canAccessSales, canAccessMarketing, salesPipelines, accessibleSalesPipelines, salesPersona, reloadUsers, reloadLabels, reloadWs, savePrefs, subscribe, send, updateAvailabilityStatus, logout, checkAuth, loadAll, cloudSyncStatus, syncCloudNow, connectCloudGoogle, gpsStatus, gpsActivating, activateLiveGpsNow, platformNotices, dismissedAnnouncementIds, dismissPlatformAnnouncement]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
