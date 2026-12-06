import { scheduleJsonStorageWrite } from "./workspaceCaches";
import { enforceTaskApprovalInvariant } from "./snapshotMerge";
import { getActiveRoomSlug, roomStorageKey } from "./roomContext";

// ---- Shared Tasks & Boards Workspace Cache ----
export const DEFAULT_BOARDS = [
  { id: "brd_div_marketing", name: "Marketing", department: "Marketing", color: "#10B981", is_accessible: true },
  {
    id: "board_sales_pipeline",
    name: "Sales Pipeline",
    department: "Sales",
    board_type: "department",
    is_collaborative: false,
    system_key: "sales_pipeline",
    is_protected: true,
    color: "#FF5364",
    is_accessible: true,
  },
  { id: "brd_div_it", name: "IT", department: "IT", color: "#06B6D4", is_accessible: true },
  { id: "brd_div_finance", name: "Finance", department: "Finance", color: "#14B8A6", is_accessible: true },
  { id: "brd_div_legal", name: "Legal", department: "Legal", color: "#6366F1", is_accessible: true },
  { id: "brd_div_hrga", name: "HRGA", department: "HRGA", color: "#F97316", is_accessible: true },
  { id: "brd_div_management", name: "Management", department: "Management", color: "#FF5364", is_accessible: true },
  { id: "brd_div_project", name: "Project", department: "Project", color: "#8B5CF6", is_accessible: true },
];

export const TASKS_CACHE_BOX = {
  tasks: null,
  boards: null,
  allBoards: null,
  projects: null,
};

export function hydrateTasksWorkspaceCache({ tasks, boards, allBoards, projects } = {}) {
  const rid = getActiveRoomSlug();
  if (Array.isArray(tasks)) {
    TASKS_CACHE_BOX.tasks = tasks.map((t) => enforceTaskApprovalInvariant(t));
  }
  if (Array.isArray(boards)) {
    const hasCanonicalSales = boards.some(
      (b) => b && (b.id === "board_sales_pipeline" || b.system_key === "sales_pipeline")
    );
    const clean = boards
      .filter((b) => b && b.id !== "brd_1" && !(hasCanonicalSales && b.id === "brd_div_sales"))
      .map((b) => ({ ...b, is_accessible: b.is_accessible ?? true }));
    TASKS_CACHE_BOX.boards = clean;
    scheduleJsonStorageWrite(roomStorageKey("circle_boards_cache", rid), clean);
  }
  if (Array.isArray(allBoards)) {
    const hasCanonicalAllSales = allBoards.some(
      (b) => b && (b.id === "board_sales_pipeline" || b.system_key === "sales_pipeline")
    );
    TASKS_CACHE_BOX.allBoards = allBoards.filter(
      (b) => b && b.id !== "brd_1" && !(hasCanonicalAllSales && b.id === "brd_div_sales")
    );
  }
  if (Array.isArray(projects)) {
    const cleanProjects = projects.filter(
      (p) =>
        p &&
        p.id !== "prj_board_sales_pipeline" &&
        p.board_id !== "board_sales_pipeline" &&
        p.system_key !== "sales_pipeline"
    );
    TASKS_CACHE_BOX.projects = Object.fromEntries(cleanProjects.map((p) => [p.id, p]));
  }
}

// ---- Shared Org Units Cache ----
export const INITIAL_UNITS = [
  { id: "unit_mgmt", name: "Management", division: "Management", description: "Board of Directors & C-Level Leadership", level: "Executive", color: "#FF5364", head_id: "user_superadmin_saeful", parent_id: null, order: 0 },
  { id: "unit_mkt", name: "Marketing", division: "Marketing", description: "Brand Marketing, Campaign & Social Media Growth", level: "Division", color: "#10B981", head_id: null, parent_id: "unit_mgmt", order: 1 },
  { id: "unit_sales", name: "Sales", division: "Sales", description: "Enterprise Sales, Partnership & Business Development", level: "Division", color: "#F59E0B", head_id: null, parent_id: "unit_mgmt", order: 2 },
  { id: "unit_it", name: "IT", division: "IT", description: "IT Infrastructure, Security & Internal Support", level: "Division", color: "#06B6D4", head_id: "user_admin1", parent_id: "unit_mgmt", order: 3 },
  { id: "unit_fin", name: "Finance", division: "Finance", description: "Financial Planning, Accounting & Treasury", level: "Division", color: "#14B8A6", head_id: null, parent_id: "unit_mgmt", order: 4 },
  { id: "unit_legal", name: "Legal", division: "Legal", description: "Corporate Legal, Compliance & Contracts", level: "Division", color: "#6366F1", head_id: null, parent_id: "unit_mgmt", order: 5 },
  { id: "unit_hrga", name: "HRGA", division: "HRGA", description: "Human Resources, Talent & General Affairs", level: "Division", color: "#F97316", head_id: null, parent_id: "unit_mgmt", order: 6 },
];

const RESTORE_UNIT_LEVEL_MAP = {
  "c level": "Executive",
  direktur: "Division",
  manager: "Department",
  lead: "Team",
};

const restoreCachedUnits = (arr) =>
  arr.map((u) => {
    if (!u) return u;
    const restored = RESTORE_UNIT_LEVEL_MAP[String(u.level || "").trim().toLowerCase()];
    return restored ? { ...u, level: restored } : u;
  });

export const ORG_UNITS_CACHE_BOX = {
  units: [],
  roomSlug: null,
};

try {
  if (typeof localStorage !== "undefined") {
    const rid = getActiveRoomSlug();
    const saved = localStorage.getItem(roomStorageKey("circle_org_units_cache", rid));
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        ORG_UNITS_CACHE_BOX.units = restoreCachedUnits(parsed);
        ORG_UNITS_CACHE_BOX.roomSlug = rid;
      }
    }
  }
} catch {}

export function hydrateOrgUnitsCache(units) {
  if (Array.isArray(units)) {
    const rid = getActiveRoomSlug();
    ORG_UNITS_CACHE_BOX.units = units;
    ORG_UNITS_CACHE_BOX.roomSlug = rid;
    scheduleJsonStorageWrite(roomStorageKey("circle_org_units_cache", rid), units);
  }
}

// ---- Shared Admin Panels Cache ----
export const ADMIN_PANELS_CACHE_BOX = {
  stats: null,
  auditLogs: null,
  users: null,
  invites: null,
  accessReqs: null,
  divisions: null,
  stickers: null,
  recoveryKey: "",
};

export const LAST_BOOTSTRAP_DASHBOARD = {
  room: null,
  uid: null,
  at: 0,
  inFlight: false,
  meetings: null,
  notes: null,
  projects: null,
  boards: null,
  sales_overview: null,
  stats_team: null,
  drive_shortcuts: null,
};

export function setBootstrapInFlight(val) {
  LAST_BOOTSTRAP_DASHBOARD.inFlight = Boolean(val);
}

export function isBootstrapInFlight() {
  return Boolean(LAST_BOOTSTRAP_DASHBOARD.inFlight);
}

export function recordBootstrapDashboardData(uid, data) {
  if (!data || typeof data !== "object") return;
  LAST_BOOTSTRAP_DASHBOARD.room = getActiveRoomSlug();
  LAST_BOOTSTRAP_DASHBOARD.uid = uid || null;
  LAST_BOOTSTRAP_DASHBOARD.at = Date.now();
  if (Array.isArray(data.meetings)) LAST_BOOTSTRAP_DASHBOARD.meetings = data.meetings;
  if (Array.isArray(data.notes)) LAST_BOOTSTRAP_DASHBOARD.notes = data.notes;
  if (Array.isArray(data.projects)) LAST_BOOTSTRAP_DASHBOARD.projects = data.projects;
  if (Array.isArray(data.boards)) LAST_BOOTSTRAP_DASHBOARD.boards = data.boards;
  if (data.sales_overview && Array.isArray(data.sales_overview.deals)) {
    LAST_BOOTSTRAP_DASHBOARD.sales_overview = data.sales_overview;
  }
  if (data.stats_team && typeof data.stats_team === "object") {
    LAST_BOOTSTRAP_DASHBOARD.stats_team = data.stats_team;
  }
  if (Array.isArray(data.drive_shortcuts)) {
    LAST_BOOTSTRAP_DASHBOARD.drive_shortcuts = data.drive_shortcuts;
  }
}

export function getRecentBootstrapDashboard(uid, maxAgeMs = 15000) {
  const rid = getActiveRoomSlug();
  if (
    LAST_BOOTSTRAP_DASHBOARD.at > 0 &&
    LAST_BOOTSTRAP_DASHBOARD.room === rid &&
    (!uid || LAST_BOOTSTRAP_DASHBOARD.uid === uid) &&
    Date.now() - LAST_BOOTSTRAP_DASHBOARD.at < maxAgeMs
  ) {
    return LAST_BOOTSTRAP_DASHBOARD;
  }
  return null;
}

export function resetAllBootstrapCaches() {
  TASKS_CACHE_BOX.tasks = null;
  TASKS_CACHE_BOX.boards = null;
  TASKS_CACHE_BOX.allBoards = null;
  TASKS_CACHE_BOX.projects = null;
  ORG_UNITS_CACHE_BOX.units = [];
  ORG_UNITS_CACHE_BOX.roomSlug = getActiveRoomSlug();
  ADMIN_PANELS_CACHE_BOX.stats = null;
  ADMIN_PANELS_CACHE_BOX.auditLogs = null;
  ADMIN_PANELS_CACHE_BOX.users = null;
  ADMIN_PANELS_CACHE_BOX.invites = null;
  ADMIN_PANELS_CACHE_BOX.accessReqs = null;
  ADMIN_PANELS_CACHE_BOX.divisions = null;
  ADMIN_PANELS_CACHE_BOX.stickers = null;
  ADMIN_PANELS_CACHE_BOX.recoveryKey = "";
  LAST_BOOTSTRAP_DASHBOARD.room = null;
  LAST_BOOTSTRAP_DASHBOARD.uid = null;
  LAST_BOOTSTRAP_DASHBOARD.at = 0;
  LAST_BOOTSTRAP_DASHBOARD.inFlight = false;
  LAST_BOOTSTRAP_DASHBOARD.meetings = null;
  LAST_BOOTSTRAP_DASHBOARD.notes = null;
  LAST_BOOTSTRAP_DASHBOARD.projects = null;
  LAST_BOOTSTRAP_DASHBOARD.boards = null;
  LAST_BOOTSTRAP_DASHBOARD.sales_overview = null;
  LAST_BOOTSTRAP_DASHBOARD.stats_team = null;
  LAST_BOOTSTRAP_DASHBOARD.drive_shortcuts = null;
  Object.keys(TEAM_STATS_MEMORY_CACHE).forEach((k) => delete TEAM_STATS_MEMORY_CACHE[k]);
}

export function hydrateAdminPanelsCache({
  adminStats,
  auditLogs,
  users,
  invitations,
  accessRequests,
  divisions,
  stickers,
  recoveryKey,
} = {}) {
  const rid = getActiveRoomSlug();
  try {
    if (adminStats && typeof adminStats === "object") {
      ADMIN_PANELS_CACHE_BOX.stats = adminStats;
      scheduleJsonStorageWrite(roomStorageKey("circle_admin_stats", rid), adminStats);
    }
    if (Array.isArray(auditLogs)) {
      ADMIN_PANELS_CACHE_BOX.auditLogs = auditLogs;
      scheduleJsonStorageWrite(roomStorageKey("circle_admin_audit", rid), auditLogs);
    }
    if (Array.isArray(users) && users.length > 0) {
      ADMIN_PANELS_CACHE_BOX.users = users;
      scheduleJsonStorageWrite(roomStorageKey("circle_admin_users", rid), users);
    }
    if (Array.isArray(invitations)) {
      ADMIN_PANELS_CACHE_BOX.invites = invitations;
      scheduleJsonStorageWrite(roomStorageKey("circle_admin_invites", rid), invitations);
    }
    if (Array.isArray(accessRequests)) {
      ADMIN_PANELS_CACHE_BOX.accessReqs = accessRequests;
      scheduleJsonStorageWrite(roomStorageKey("circle_admin_access_reqs", rid), accessRequests);
    }
    if (Array.isArray(divisions)) {
      ADMIN_PANELS_CACHE_BOX.divisions = divisions;
      scheduleJsonStorageWrite(roomStorageKey("circle_admin_divisions", rid), divisions);
    }
    if (stickers && Array.isArray(stickers.packs)) {
      ADMIN_PANELS_CACHE_BOX.stickers = stickers;
      scheduleJsonStorageWrite(roomStorageKey("circle_admin_stickers_data", rid), stickers);
    }
    if (typeof recoveryKey === "string" && recoveryKey) {
      ADMIN_PANELS_CACHE_BOX.recoveryKey = recoveryKey;
    }
  } catch {}
}

// ---- Shared Team Stats Memory Cache ----
export const TEAM_STATS_MEMORY_CACHE = {};

export function resolveActiveStatsUserId(userIdOrMe) {
  if (typeof userIdOrMe === "string" && userIdOrMe && userIdOrMe !== "anon") return userIdOrMe;
  if (userIdOrMe && typeof userIdOrMe === "object" && userIdOrMe.user_id) return userIdOrMe.user_id;
  try {
    const rid = getActiveRoomSlug();
    const raw =
      sessionStorage.getItem(roomStorageKey("circle_tab_session_cache", rid)) ||
      localStorage.getItem(roomStorageKey("circle_session_cache", rid)) ||
      localStorage.getItem(roomStorageKey("circle_me_cache", rid)) ||
      localStorage.getItem(roomStorageKey("circle_user", rid));
    if (raw) {
      const parsed = JSON.parse(raw);
      const u = parsed?.user || parsed;
      if (u?.user_id) return String(u.user_id);
    }
  } catch {}
  return "anon";
}

export function isValidStats(d) {
  return Boolean(
    d &&
      typeof d === "object" &&
      d.summary &&
      typeof d.summary === "object" &&
      Array.isArray(d.series) &&
      Array.isArray(d.people)
  );
}

export function makeStatsCacheKey(userId, boardScopeKey, rRange) {
  const rid = getActiveRoomSlug();
  const uid = resolveActiveStatsUserId(userId);
  return `${rid}::${uid}::${boardScopeKey || "default"}::${rRange || "7d"}`;
}

export function hydrateTeamStatsCache(userId, statsData, boardScopeKey = "default", rRange = "7d") {
  if (!isValidStats(statsData)) return;
  const uid = resolveActiveStatsUserId(userId);
  const { scopes_stats: peerScopesMap, ...cleanPrimary } = statsData;
  const cleanPayload = { ...cleanPrimary, __serverAuthoritative: true };
  const key = makeStatsCacheKey(uid, boardScopeKey, rRange);
  TEAM_STATS_MEMORY_CACHE[key] = cleanPayload;
  scheduleJsonStorageWrite(`circle_stats_team_v2_cache_${key}`, cleanPayload);

  if (cleanPayload.scope?.board_id && cleanPayload.scope.board_id !== boardScopeKey) {
    const altKey = makeStatsCacheKey(uid, cleanPayload.scope.board_id, rRange);
    TEAM_STATS_MEMORY_CACHE[altKey] = cleanPayload;
    scheduleJsonStorageWrite(`circle_stats_team_v2_cache_${altKey}`, cleanPayload);
  }

  if (peerScopesMap && typeof peerScopesMap === "object") {
    Object.entries(peerScopesMap).forEach(([peerBoardId, peerData]) => {
      if (!peerBoardId || !isValidStats(peerData)) return;
      const { scopes_stats: _nested, ...cleanPeer } = peerData;
      const peerPayload = {
        ...cleanPeer,
        available_scopes:
          Array.isArray(cleanPeer.available_scopes) && cleanPeer.available_scopes.length > 0
            ? cleanPeer.available_scopes
            : cleanPayload.available_scopes || [],
        __serverAuthoritative: true,
      };
      const peerKey = makeStatsCacheKey(uid, peerBoardId, peerPayload.range || rRange);
      TEAM_STATS_MEMORY_CACHE[peerKey] = peerPayload;
      scheduleJsonStorageWrite(`circle_stats_team_v2_cache_${peerKey}`, peerPayload);
    });
  }
}

// ---- Lightweight Marketplace Flag Reconciliation (avoids importing heavy marketplace bundle into AppContext) ----
export function reconcileMarketplaceEnabledCacheLite(uid, enabled, wsConfig) {
  if (typeof enabled !== "boolean") return;
  const rid = getActiveRoomSlug();
  const k = roomStorageKey(`circle_marketplace_state_${uid || "anon"}`, rid);
  try {
    const raw = localStorage.getItem(k);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        const updated = {
          ...parsed,
          enabled,
          ...(wsConfig && typeof wsConfig === "object"
            ? { config: { ...(parsed.config || {}), ...wsConfig } }
            : {}),
        };
        scheduleJsonStorageWrite(k, updated);
      }
    }
  } catch {}
}
