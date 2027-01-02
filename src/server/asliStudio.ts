import crypto from "crypto";
import { WebSocket, type WebSocketServer } from "ws";
import { canAccessMiniStudioServer, type MiniStudioDeps } from "./miniStudio.js";

const VALID_MODULES = new Set(["graphic", "photo", "video", "presentation", "document", "email"]);
const VALID_ASSET_TYPES = new Set(["image", "video", "audio", "vector", "font", "document"]);
const VALID_COLLAB_ROLES = new Set(["editor", "commenter", "viewer"]);

const COLLAB_COLORS = [
  "#6366F1", // Indigo
  "#10B981", // Emerald
  "#F43F5E", // Rose
  "#F59E0B", // Amber
  "#06B6D4", // Cyan
  "#8B5CF6", // Violet
  "#EC4899", // Pink
  "#0EA5E9", // Sky
];

type StudioRole = "owner" | "editor" | "commenter" | "viewer";
type StudioCollabRole = "editor" | "commenter" | "viewer";

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
}

function makeShareToken(): string {
  return crypto.randomBytes(16).toString("base64url");
}

function cleanStr(val: any, maxLen = 160, fallback = ""): string {
  if (typeof val !== "string") return fallback;
  return val.trim().slice(0, maxLen) || fallback;
}

function pickCollaboratorColor(userId: string): string {
  let hash = 0;
  const s = String(userId || "anon");
  for (let i = 0; i < s.length; i++) {
    hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  }
  return COLLAB_COLORS[hash % COLLAB_COLORS.length];
}

function timingSafeTokenMatch(expected: string, provided: string): boolean {
  if (!expected || !provided || typeof expected !== "string" || typeof provided !== "string") return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function isSafeMediaUrl(raw: any): boolean {
  if (typeof raw !== "string") return false;
  const s = raw.trim();
  if (!s || s.length > 2048) return false;
  if (/^\/api\/files\/[a-zA-Z0-9_-]{3,120}(\?room=[a-z0-9-]+)?$/i.test(s)) return true;
  if (/^\/assets\/[a-zA-Z0-9_./-]{2,200}$/i.test(s)) return true;
  if (/^https:\/\/[^\s"'<>]+$/i.test(s)) return true;
  return false;
}

function getDefaultBrandKit(workspaceName: string) {
  return {
    brand_name: workspaceName || "ASLISPACE",
    tagline: "Precision Creative Ecosystem",
    colors: [
      { id: "clr_navy", name: "Deep Navy", hex: "#0F172A" },
      { id: "clr_red", name: "ASLISPACE Red", hex: "#FF5364" },
      { id: "clr_slate", name: "Slate Ink", hex: "#334155" },
      { id: "clr_muted", name: "Cool Gray", hex: "#64748B" },
      { id: "clr_bg", name: "Canvas Off-White", hex: "#F5F7FB" },
      { id: "clr_white", name: "Pure Surface", hex: "#FFFFFF" },
    ],
    fonts: [
      { id: "fnt_display", role: "Heading / Display", family: "DM Sans", weight: 700 },
      { id: "fnt_body", role: "Body Copy", family: "DM Sans", weight: 400 },
      { id: "fnt_accent", role: "Editorial Accent", family: "Plus Jakarta Sans", weight: 600 },
    ],
    logos: [
      {
        id: "logo_asli_mark",
        name: "ASLISPACE Primary Mark",
        url: "/assets/aistudio/Asset_1_2x_7df3eec2.png",
        variant: "dark",
      },
    ],
    custom_fonts: [],
    updated_at: new Date().toISOString(),
  };
}

function getDefaultFolders() {
  const now = new Date().toISOString();
  return [
    { id: "fld_campaigns", name: "Kampanye & Sosial Media", scope: "projects", created_at: now },
    { id: "fld_brand", name: "Brand & Korporat", scope: "projects", created_at: now },
    { id: "fld_media", name: "Aset Visual & Foto", scope: "assets", created_at: now },
  ];
}

function getDefaultStudioConfig() {
  return {
    hero_eyebrow: "Mulai Membuat",
    hero_title: "Desain, Edit Foto, dalam Satu Editor",
    hero_subtitle:
      "Buat desain visual, edit dan retouch foto, atur compositing, hingga export—semua dalam satu workspace.",
    hero_banner_url: "",
    studio_logo_url: "",
    updated_at: new Date().toISOString(),
  };
}

function normalizeProjectPrivacy(proj: any): boolean {
  if (!proj || typeof proj !== "object") return false;
  let changed = false;

  if (!Array.isArray(proj.collaborators)) {
    proj.collaborators = [];
    changed = true;
  }

  if (typeof proj.revision !== "number" || !Number.isFinite(proj.revision) || proj.revision < 1) {
    proj.revision = 1;
    changed = true;
  }

  const prev = proj.share_settings && typeof proj.share_settings === "object" ? proj.share_settings : {};
  const needsPrivateMigration = !prev.migrated_private_v2;
  const nextToken =
    typeof prev.share_token === "string" && prev.share_token.length >= 16
      ? prev.share_token
      : makeShareToken();
  const nextLinkRole: StudioCollabRole = VALID_COLLAB_ROLES.has(prev.link_role) ? prev.link_role : "viewer";
  const nextLinkEnabled = needsPrivateMigration ? false : Boolean(prev.link_enabled);
  const nextAllowComments = prev.allow_comments !== false;

  if (
    needsPrivateMigration ||
    prev.visibility !== "private" ||
    prev.share_token !== nextToken ||
    prev.link_role !== nextLinkRole ||
    typeof prev.link_enabled !== "boolean" ||
    typeof prev.allow_comments !== "boolean"
  ) {
    proj.share_settings = {
      visibility: "private",
      allow_comments: nextAllowComments,
      share_token: nextToken,
      link_enabled: nextLinkEnabled,
      link_role: nextLinkRole,
      migrated_private_v2: true,
    };
    changed = true;
  }

  return changed;
}

function ensureAsliStudioCollections(db: any) {
  let dirty = false;
  if (!Array.isArray(db.asli_studio_projects)) {
    db.asli_studio_projects = [];
    dirty = true;
  } else {
    for (const proj of db.asli_studio_projects) {
      if (normalizeProjectPrivacy(proj)) {
        dirty = true;
      }
    }
  }
  if (!Array.isArray(db.asli_studio_templates)) {
    db.asli_studio_templates = [];
    dirty = true;
  }
  if (!Array.isArray(db.asli_studio_folders) || db.asli_studio_folders.length === 0) {
    db.asli_studio_folders = getDefaultFolders();
    dirty = true;
  }
  if (!Array.isArray(db.asli_studio_assets)) {
    db.asli_studio_assets = [];
    dirty = true;
  }
  if (!db.asli_studio_brand_kit || typeof db.asli_studio_brand_kit !== "object") {
    db.asli_studio_brand_kit = getDefaultBrandKit(db?.workspace?.name || "ASLISPACE");
    dirty = true;
  }
  if (!Array.isArray(db.asli_studio_exports)) {
    db.asli_studio_exports = [];
    dirty = true;
  }
  if (!db.asli_studio_config || typeof db.asli_studio_config !== "object") {
    db.asli_studio_config = getDefaultStudioConfig();
    dirty = true;
  }
  return dirty;
}

function getWorkspaceUsersList(roomDb: any): any[] {
  const raw = roomDb?.users;
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === "object") return Object.values(raw);
  return [];
}

function findWorkspaceUserById(roomDb: any, userId: string): any | null {
  if (!userId) return null;
  const users = getWorkspaceUsersList(roomDb);
  return users.find((u: any) => u && u.user_id === userId) || null;
}

function resolveUserAvatar(u: any): string | null {
  if (!u || typeof u !== "object") return null;
  const candidate = u.avatar_url || u.avatar || u.picture || u.photo_url || null;
  return typeof candidate === "string" && candidate.trim() ? candidate.trim() : null;
}

function buildPublicMember(u: any) {
  if (!u || !u.user_id) return null;
  return {
    user_id: String(u.user_id),
    name: cleanStr(u.name || u.full_name || u.email || "Pengguna", 100, "Pengguna"),
    email: cleanStr(u.email || "", 140, ""),
    avatar_url: resolveUserAvatar(u),
    role: cleanStr(u.role || "", 40, ""),
    department: cleanStr(u.department || u.title || "", 80, ""),
  };
}

function getStudioProjectRole(proj: any, reqUser: any, providedShareToken?: string | null): StudioRole | null {
  if (!proj || !reqUser?.user_id) return null;
  if (proj.created_by && proj.created_by === reqUser.user_id) {
    return "owner";
  }

  const collabs = Array.isArray(proj.collaborators) ? proj.collaborators : [];
  const entry = collabs.find((c: any) => c && c.user_id === reqUser.user_id);
  if (entry && VALID_COLLAB_ROLES.has(entry.role)) {
    return entry.role as StudioCollabRole;
  }

  const ss = proj.share_settings;
  if (
    ss?.link_enabled === true &&
    VALID_COLLAB_ROLES.has(ss.link_role) &&
    providedShareToken &&
    typeof ss.share_token === "string" &&
    timingSafeTokenMatch(ss.share_token, String(providedShareToken).trim())
  ) {
    return ss.link_role as StudioCollabRole;
  }

  return null;
}

function enrichCollaborators(proj: any, roomDb: any) {
  const collabs = Array.isArray(proj?.collaborators) ? proj.collaborators : [];
  return collabs
    .filter((c: any) => c && c.user_id && VALID_COLLAB_ROLES.has(c.role))
    .map((c: any) => {
      const u = findWorkspaceUserById(roomDb, c.user_id);
      return {
        user_id: String(c.user_id),
        role: c.role as StudioCollabRole,
        name: u ? cleanStr(u.name || u.full_name || u.email || "Pengguna", 100, "Pengguna") : c.name || "Pengguna",
        email: u ? cleanStr(u.email || "", 140, "") : c.email || "",
        avatar_url: resolveUserAvatar(u) || c.avatar_url || null,
        title: u ? cleanStr(u.department || u.title || "", 80, "") : c.title || "",
        added_by: c.added_by || proj.created_by || null,
        added_at: c.added_at || null,
      };
    });
}

function sanitizeShareSettingsForRole(proj: any, role: StudioRole) {
  const ss = proj?.share_settings || {};
  const base = {
    visibility: "private" as const,
    allow_comments: ss.allow_comments !== false,
    link_enabled: Boolean(ss.link_enabled),
    link_role: (VALID_COLLAB_ROLES.has(ss.link_role) ? ss.link_role : "viewer") as StudioCollabRole,
  };
  if (role === "owner") {
    return {
      ...base,
      share_token: ss.share_token || "",
    };
  }
  return base;
}

function extractShareToken(req: any): string | null {
  const q = req?.query?.share_token;
  if (typeof q === "string" && q.trim()) return q.trim().slice(0, 128);
  const h = req?.headers?.["x-studio-share-token"];
  if (typeof h === "string" && h.trim()) return h.trim().slice(0, 128);
  return null;
}

function applyGraphicDeltaOp(projData: any, opType: string, payload: any): boolean {
  if (!projData || typeof projData !== "object") return false;
  if (!Array.isArray(projData.nodes)) projData.nodes = [];
  if (!Array.isArray(projData.artboards)) projData.artboards = [];

  if (opType === "project:replace_data") {
    if (!payload || typeof payload !== "object") return false;
    const size = JSON.stringify(payload).length;
    if (size > 8 * 1024 * 1024) return false;
    Object.keys(projData).forEach((k) => delete projData[k]);
    Object.assign(projData, payload);
    return true;
  }

  if (opType === "graphic:nodes_patch") {
    const patches = Array.isArray(payload?.patches) ? payload.patches : [];
    if (patches.length === 0) return false;
    let mutated = false;
    const map = new Map<string, any>();
    for (const p of patches) {
      if (p && typeof p.id === "string" && p.patch && typeof p.patch === "object") {
        map.set(p.id, p.patch);
      }
    }
    for (const node of projData.nodes) {
      const patch = map.get(node?.id);
      if (patch) {
        const { id: _id, type: _type, ...safePatch } = patch;
        Object.assign(node, safePatch);
        mutated = true;
      }
    }
    return mutated;
  }

  if (opType === "graphic:node_create") {
    const node = payload?.node;
    if (!node || typeof node.id !== "string") return false;
    if (projData.nodes.some((n: any) => n && n.id === node.id)) return false; // idempotent
    projData.nodes.push(node);
    return true;
  }

  if (opType === "graphic:node_delete") {
    const ids = Array.isArray(payload?.ids) ? payload.ids : payload?.id ? [payload.id] : [];
    if (ids.length === 0) return false;
    const idSet = new Set(ids.filter((x: any) => typeof x === "string"));
    const before = projData.nodes.length;
    projData.nodes = projData.nodes.filter((n: any) => n && !idSet.has(n.id));
    return projData.nodes.length !== before;
  }

  if (opType === "graphic:nodes_reorder") {
    const orderIds = Array.isArray(payload?.order) ? payload.order : [];
    if (orderIds.length === 0) return false;
    const nodeMap = new Map<string, any>();
    for (const n of projData.nodes) {
      if (n?.id) nodeMap.set(n.id, n);
    }
    const nextNodes: any[] = [];
    for (const id of orderIds) {
      const n = nodeMap.get(id);
      if (n) {
        nextNodes.push(n);
        nodeMap.delete(id);
      }
    }
    for (const rest of nodeMap.values()) nextNodes.push(rest);
    projData.nodes = nextNodes;
    return true;
  }

  if (opType === "graphic:artboard_patch") {
    const abId = payload?.id;
    const patch = payload?.patch;
    if (!abId || !patch || typeof patch !== "object") return false;
    const ab = projData.artboards.find((a: any) => a && a.id === abId);
    if (!ab) return false;
    const { id: _id, ...safePatch } = patch;
    Object.assign(ab, safePatch);
    return true;
  }

  if (opType === "graphic:artboard_create") {
    const ab = payload?.artboard;
    if (!ab || typeof ab.id !== "string") return false;
    if (projData.artboards.some((a: any) => a && a.id === ab.id)) return false;
    projData.artboards.push(ab);
    return true;
  }

  if (opType === "graphic:artboard_delete") {
    const abId = payload?.id;
    if (!abId) return false;
    if (projData.artboards.length <= 1) return false;
    const before = projData.artboards.length;
    projData.artboards = projData.artboards.filter((a: any) => a && a.id !== abId);
    projData.nodes = projData.nodes.filter((n: any) => n && n.artboardId !== abId);
    return projData.artboards.length !== before;
  }

  return false;
}

export interface AsliStudioBannerOverride {
  hero_eyebrow?: string;
  hero_title?: string;
  hero_subtitle?: string;
  hero_banner_url?: string;
}

export interface AsliStudioRealtimeDeps {
  studioWss?: WebSocketServer;
  getActiveRoomSlug?: () => string;
  resolveRoomSlug?: (raw?: string | null) => string;
  getRoomDb?: (slug: string) => any;
  runInRoom?: <T>(slug: string, fn: () => T) => T;
  verifyAuthenticatedUserFromToken?: (token: string | null) => any;
  parseCookies?: (cookieHeader?: string) => Record<string, string>;
}

interface StudioSocketMeta {
  ws: WebSocket;
  clientId: string;
  roomSlug: string;
  userId: string | null;
  userName: string;
  avatarUrl: string | null;
  color: string;
  projectId: string | null;
  role: StudioRole | null;
  cursor: {
    x: number | null;
    y: number | null;
    artboardId: string | null;
    selectedIds: string[];
    editingNodeId: string | null;
  };
  lastCursorAt: number;
  lastActive: number;
}

export function registerAsliStudioRoutes(
  app: any,
  deps: MiniStudioDeps &
    AsliStudioRealtimeDeps & { getPlatformStudioBanner?: () => AsliStudioBannerOverride }
) {
  const {
    db,
    getReqUser,
    saveDbToFile,
    createAuditLog,
    getPlatformStudioBanner,
    studioWss,
    getActiveRoomSlug,
    resolveRoomSlug,
    getRoomDb,
    runInRoom,
    verifyAuthenticatedUserFromToken,
    parseCookies,
  } = deps;

  // =========================================================================
  // REAL-TIME COLLABORATION ROOM MANAGER (WebSocket)
  // =========================================================================
  const studioRooms = new Map<string, Set<StudioSocketMeta>>();
  const saveDebounceTimers = new Map<string, ReturnType<typeof setTimeout>>();

  const makeRoomKey = (roomSlug: string, projectId: string) => `${roomSlug}::${projectId}`;

  const getPresenceList = (roomSlug: string, projectId: string) => {
    const set = studioRooms.get(makeRoomKey(roomSlug, projectId));
    if (!set) return [];
    const list: any[] = [];
    for (const meta of set) {
      if (meta.ws.readyState !== WebSocket.OPEN || !meta.userId) continue;
      list.push({
        client_id: meta.clientId,
        user_id: meta.userId,
        name: meta.userName,
        avatar_url: meta.avatarUrl,
        role: meta.role || "viewer",
        color: meta.color,
        x: meta.cursor.x,
        y: meta.cursor.y,
        artboardId: meta.cursor.artboardId,
        selectedIds: meta.cursor.selectedIds,
        editingNodeId: meta.cursor.editingNodeId,
        lastActive: meta.lastActive,
      });
    }
    return list;
  };

  const broadcastToProject = (
    roomSlug: string,
    projectId: string,
    payload: any,
    excludeClientId?: string
  ) => {
    const set = studioRooms.get(makeRoomKey(roomSlug, projectId));
    if (!set || set.size === 0) return;
    const msg = JSON.stringify(payload);
    for (const meta of set) {
      if (excludeClientId && meta.clientId === excludeClientId) continue;
      if (meta.ws.readyState === WebSocket.OPEN) {
        try {
          meta.ws.send(msg);
        } catch {}
      }
    }
  };

  const broadcastPresence = (roomSlug: string, projectId: string) => {
    broadcastToProject(roomSlug, projectId, {
      type: "studio:presence",
      project_id: projectId,
      presence: getPresenceList(roomSlug, projectId),
    });
  };

  const detachMetaFromRoom = (meta: StudioSocketMeta) => {
    if (!meta.projectId) return;
    const prevProjId = meta.projectId;
    const key = makeRoomKey(meta.roomSlug, prevProjId);
    const set = studioRooms.get(key);
    if (set) {
      set.delete(meta);
      if (set.size === 0) studioRooms.delete(key);
    }
    meta.projectId = null;
    meta.role = null;
    meta.cursor = { x: null, y: null, artboardId: null, selectedIds: [], editingNodeId: null };
    broadcastPresence(meta.roomSlug, prevProjId);
  };

  const scheduleRoomSave = (roomSlug: string) => {
    const existing = saveDebounceTimers.get(roomSlug);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      saveDebounceTimers.delete(roomSlug);
      if (typeof runInRoom === "function") {
        runInRoom(roomSlug, () => saveDbToFile(false));
      } else {
        saveDbToFile(false);
      }
    }, 350);
    saveDebounceTimers.set(roomSlug, timer);
  };

  const notifyAccessChanged = (
    roomSlug: string,
    projectId: string,
    targetUserId: string | null,
    nextRole: StudioRole | null,
    collaboratorsPayload?: any[],
    shareSettingsForOwner?: any
  ) => {
    const set = studioRooms.get(makeRoomKey(roomSlug, projectId));
    if (!set || set.size === 0) return;

    const toDetach: StudioSocketMeta[] = [];
    for (const meta of set) {
      if (meta.ws.readyState !== WebSocket.OPEN) continue;

      if (targetUserId === null) {
        // Share link settings changed — re-evaluate non-collaborators
        const roomDb = typeof getRoomDb === "function" ? getRoomDb(roomSlug) : db;
        const proj = (roomDb?.asli_studio_projects || []).find((p: any) => p.id === projectId);
        if (proj) {
          const isOwner = proj.created_by === meta.userId;
          const isDirectCollab = (proj.collaborators || []).some((c: any) => c.user_id === meta.userId);
          if (!isOwner && !isDirectCollab) {
            if (!proj.share_settings?.link_enabled) {
              try {
                meta.ws.send(
                  JSON.stringify({
                    type: "studio:access_changed",
                    project_id: projectId,
                    role: null,
                    revoked: true,
                    reason: "Tautan berbagi telah dinonaktifkan oleh pemilik.",
                  })
                );
              } catch {}
              toDetach.push(meta);
              continue;
            } else {
              meta.role = proj.share_settings.link_role || "viewer";
              try {
                meta.ws.send(
                  JSON.stringify({
                    type: "studio:access_changed",
                    project_id: projectId,
                    role: meta.role,
                    revoked: false,
                    collaborators: collaboratorsPayload,
                  })
                );
              } catch {}
            }
          } else {
            try {
              meta.ws.send(
                JSON.stringify({
                  type: "studio:access_changed",
                  project_id: projectId,
                  role: meta.role,
                  revoked: false,
                  collaborators: collaboratorsPayload,
                  ...(isOwner && shareSettingsForOwner ? { share_settings: shareSettingsForOwner } : {}),
                })
              );
            } catch {}
          }
        }
        continue;
      }

      if (meta.userId === targetUserId) {
        if (!nextRole) {
          try {
            meta.ws.send(
              JSON.stringify({
                type: "studio:access_changed",
                project_id: projectId,
                role: null,
                revoked: true,
                reason: "Akses Anda ke desain ini telah dicabut oleh pemilik.",
              })
            );
          } catch {}
          toDetach.push(meta);
        } else {
          meta.role = nextRole;
          try {
            meta.ws.send(
              JSON.stringify({
                type: "studio:access_changed",
                project_id: projectId,
                role: nextRole,
                revoked: false,
                collaborators: collaboratorsPayload,
              })
            );
          } catch {}
        }
      } else {
        try {
          meta.ws.send(
            JSON.stringify({
              type: "studio:access_changed",
              project_id: projectId,
              role: meta.role,
              revoked: false,
              collaborators: collaboratorsPayload,
            })
          );
        } catch {}
      }
    }

    for (const meta of toDetach) {
      detachMetaFromRoom(meta);
    }
    broadcastPresence(roomSlug, projectId);
  };

  const notifyCommentEvent = (
    roomSlug: string,
    projectId: string,
    action: "created" | "updated" | "deleted",
    comment: any,
    comments: any[]
  ) => {
    broadcastToProject(roomSlug, projectId, {
      type: "studio:comment",
      project_id: projectId,
      action,
      comment,
      comments,
    });
  };

  const notifyMetaUpdated = (roomSlug: string, projectId: string, patch: any, excludeUserId?: string) => {
    const set = studioRooms.get(makeRoomKey(roomSlug, projectId));
    if (!set) return;
    const msg = JSON.stringify({
      type: "studio:meta_updated",
      project_id: projectId,
      patch,
    });
    for (const meta of set) {
      if (excludeUserId && meta.userId === excludeUserId) continue;
      if (meta.ws.readyState === WebSocket.OPEN) {
        try {
          meta.ws.send(msg);
        } catch {}
      }
    }
  };

  if (studioWss && typeof verifyAuthenticatedUserFromToken === "function") {
    studioWss.on("connection", (ws: WebSocket, request: any) => {
      let roomSlug = "default";
      const meta: StudioSocketMeta = {
        ws,
        clientId: makeId("cli"),
        roomSlug,
        userId: null,
        userName: "Pengguna",
        avatarUrl: null,
        color: "#6366F1",
        projectId: null,
        role: null,
        cursor: { x: null, y: null, artboardId: null, selectedIds: [], editingNodeId: null },
        lastCursorAt: 0,
        lastActive: Date.now(),
      };

      const authenticateSocket = (tokenRaw: string | null) => {
        const roomDb = typeof getRoomDb === "function" ? getRoomDb(meta.roomSlug) : db;
        const doVerify = () => {
          const verified = verifyAuthenticatedUserFromToken(tokenRaw);
          if (verified && verified.user_id && canAccessMiniStudioServer(verified, roomDb)) {
            meta.userId = String(verified.user_id);
            meta.userName = cleanStr(verified.name || verified.email || "Pengguna", 80, "Pengguna");
            meta.avatarUrl = resolveUserAvatar(verified);
            meta.color = pickCollaboratorColor(meta.userId);
            return true;
          }
          return false;
        };
        return typeof runInRoom === "function" ? runInRoom(meta.roomSlug, doVerify) : doVerify();
      };

      try {
        const reqUrl = new URL(request?.url || "", `http://${request?.headers?.host || "localhost"}`);
        const rawSlug = reqUrl.searchParams.get("room");
        roomSlug = typeof resolveRoomSlug === "function" ? resolveRoomSlug(rawSlug) : rawSlug || "default";
        meta.roomSlug = roomSlug;
        const cookies = typeof parseCookies === "function" ? parseCookies(request?.headers?.cookie) : {};
        const token = reqUrl.searchParams.get("token") || cookies.circle_session || null;
        if (token) authenticateSocket(token);
      } catch {}

      ws.on("message", (raw: any) => {
        let msg: any = null;
        try {
          msg = JSON.parse(String(raw || ""));
        } catch {
          return;
        }
        if (!msg || typeof msg !== "object") return;
        const type = String(msg.type || "");
        meta.lastActive = Date.now();

        if (type === "ping") {
          try {
            ws.send(JSON.stringify({ type: "pong", ts: Date.now() }));
          } catch {}
          return;
        }

        if (type === "auth" && typeof msg.token === "string") {
          authenticateSocket(msg.token);
          return;
        }

        if (!meta.userId) {
          try {
            ws.send(JSON.stringify({ type: "studio:error", code: "unauthorized", message: "Sesi belum terverifikasi." }));
          } catch {}
          return;
        }

        const roomDb = typeof getRoomDb === "function" ? getRoomDb(meta.roomSlug) : db;

        if (type === "studio:join") {
          const projectId = cleanStr(msg.project_id, 80);
          const shareToken = typeof msg.share_token === "string" ? msg.share_token.trim().slice(0, 128) : null;
          if (!projectId) return;

          const runJoin = () => {
            ensureAsliStudioCollections(roomDb);
            const proj = (roomDb?.asli_studio_projects || []).find((p: any) => p.id === projectId);
            if (!proj) {
              try {
                ws.send(JSON.stringify({ type: "studio:error", project_id: projectId, code: "not_found", message: "Desain tidak ditemukan." }));
              } catch {}
              return;
            }
            const userObj = findWorkspaceUserById(roomDb, meta.userId!) || { user_id: meta.userId };
            const role = getStudioProjectRole(proj, userObj, shareToken);
            if (!role) {
              try {
                ws.send(
                  JSON.stringify({
                    type: "studio:access_changed",
                    project_id: projectId,
                    role: null,
                    revoked: true,
                    reason: "Desain ini bersifat privat dan Anda tidak memiliki akses.",
                  })
                );
              } catch {}
              return;
            }

            if (meta.projectId && meta.projectId !== projectId) {
              detachMetaFromRoom(meta);
            }
            meta.projectId = projectId;
            meta.role = role;

            const key = makeRoomKey(meta.roomSlug, projectId);
            let set = studioRooms.get(key);
            if (!set) {
              set = new Set();
              studioRooms.set(key, set);
            }
            set.add(meta);

            try {
              ws.send(
                JSON.stringify({
                  type: "studio:joined",
                  project_id: projectId,
                  client_id: meta.clientId,
                  role,
                  color: meta.color,
                  revision: proj.revision || 1,
                  presence: getPresenceList(meta.roomSlug, projectId),
                })
              );
            } catch {}
            broadcastPresence(meta.roomSlug, projectId);
          };

          if (typeof runInRoom === "function") runInRoom(meta.roomSlug, runJoin);
          else runJoin();
          return;
        }

        if (type === "studio:leave") {
          detachMetaFromRoom(meta);
          return;
        }

        if (!meta.projectId) return;

        if (type === "studio:cursor") {
          const now = Date.now();
          if (now - meta.lastCursorAt < 28) return; // gentle relay cap (~35fps)
          meta.lastCursorAt = now;

          const x = typeof msg.x === "number" && Number.isFinite(msg.x) ? Math.round(msg.x * 10) / 10 : null;
          const y = typeof msg.y === "number" && Number.isFinite(msg.y) ? Math.round(msg.y * 10) / 10 : null;
          const artboardId = typeof msg.artboardId === "string" ? msg.artboardId.slice(0, 80) : null;
          const selectedIds = Array.isArray(msg.selectedIds)
            ? msg.selectedIds.filter((id: any) => typeof id === "string").slice(0, 30)
            : [];
          const editingNodeId = typeof msg.editingNodeId === "string" ? msg.editingNodeId.slice(0, 80) : null;

          meta.cursor = { x, y, artboardId, selectedIds, editingNodeId };
          broadcastToProject(
            meta.roomSlug,
            meta.projectId,
            {
              type: "studio:cursor",
              project_id: meta.projectId,
              client_id: meta.clientId,
              user_id: meta.userId,
              name: meta.userName,
              avatar_url: meta.avatarUrl,
              role: meta.role || "viewer",
              color: meta.color,
              x,
              y,
              artboardId,
              selectedIds,
              editingNodeId,
            },
            meta.clientId
          );
          return;
        }

        if (type === "studio:op") {
          const runOp = () => {
            const proj = (roomDb?.asli_studio_projects || []).find((p: any) => p.id === meta.projectId);
            if (!proj) return;
            const userObj = findWorkspaceUserById(roomDb, meta.userId!) || { user_id: meta.userId };
            const currentRole = getStudioProjectRole(proj, userObj, msg.share_token || null);
            if (currentRole !== "owner" && currentRole !== "editor") {
              try {
                ws.send(
                  JSON.stringify({
                    type: "studio:error",
                    project_id: meta.projectId,
                    op_id: msg.op_id,
                    code: "forbidden",
                    message: "Anda hanya memiliki izin baca/komentar pada desain ini.",
                  })
                );
              } catch {}
              return;
            }
            meta.role = currentRole;

            const opType = cleanStr(msg.op_type, 64);
            const opId = cleanStr(msg.op_id, 80, makeId("op"));
            const applied = applyGraphicDeltaOp(proj.data, opType, msg.payload);
            if (!applied) {
              try {
                ws.send(JSON.stringify({ type: "studio:ack", project_id: meta.projectId, op_id: opId, revision: proj.revision || 1, noop: true }));
              } catch {}
              return;
            }

            proj.revision = (proj.revision || 1) + 1;
            proj.updated_by = meta.userId;
            proj.updated_at = new Date().toISOString();
            scheduleRoomSave(meta.roomSlug);

            try {
              ws.send(
                JSON.stringify({
                  type: "studio:ack",
                  project_id: meta.projectId,
                  op_id: opId,
                  revision: proj.revision,
                })
              );
            } catch {}

            broadcastToProject(
              meta.roomSlug,
              meta.projectId!,
              {
                type: "studio:op",
                project_id: meta.projectId,
                op_id: opId,
                op_type: opType,
                payload: msg.payload,
                revision: proj.revision,
                sender_id: meta.userId,
                sender_client_id: meta.clientId,
                sender_name: meta.userName,
              },
              meta.clientId
            );
          };

          if (typeof runInRoom === "function") runInRoom(meta.roomSlug, runOp);
          else runOp();
        }
      });

      ws.on("close", () => {
        detachMetaFromRoom(meta);
      });

      ws.on("error", () => {
        detachMetaFromRoom(meta);
      });
    });
  }

  // =========================================================================
  // HELPERS
  // =========================================================================
  const mergeEffectiveStudioConfig = (rawCfg: any) => {
    const base = { ...getDefaultStudioConfig(), ...(rawCfg || {}) };
    const platformBanner = typeof getPlatformStudioBanner === "function" ? getPlatformStudioBanner() : null;
    if (platformBanner && typeof platformBanner === "object") {
      if (typeof platformBanner.hero_eyebrow === "string" && platformBanner.hero_eyebrow.trim()) {
        base.hero_eyebrow = platformBanner.hero_eyebrow.trim();
      }
      if (typeof platformBanner.hero_title === "string" && platformBanner.hero_title.trim()) {
        base.hero_title = platformBanner.hero_title.trim();
      }
      if (typeof platformBanner.hero_subtitle === "string" && platformBanner.hero_subtitle.trim()) {
        base.hero_subtitle = platformBanner.hero_subtitle.trim();
      }
      if (typeof platformBanner.hero_banner_url === "string") {
        base.hero_banner_url = platformBanner.hero_banner_url.trim();
      }
    }
    return base;
  };

  const currentRoomSlug = () => (typeof getActiveRoomSlug === "function" ? getActiveRoomSlug() : "default");

  const requireStudioUser = (req: any, res: any) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) {
      res.status(401).json({ detail: "Unauthorized" });
      return null;
    }
    if (!canAccessMiniStudioServer(reqUser, db)) {
      res.status(403).json({
        detail: "Akses ditolak. ASLI Studio hanya tersedia bagi anggota yang memiliki izin akses Studio.",
      });
      return null;
    }
    if (ensureAsliStudioCollections(db)) {
      saveDbToFile(false);
    }
    return reqUser;
  };

  const formatProjectResponse = (proj: any, reqUser: any, role: StudioRole, includeData = true) => {
    normalizeProjectPrivacy(proj);
    const ownerUser = findWorkspaceUserById(db, proj.created_by);
    const base: any = {
      id: proj.id,
      name: proj.name,
      module: proj.module,
      folder_id: proj.folder_id || null,
      starred: Boolean(proj.starred),
      trashed: Boolean(proj.trashed),
      trashed_at: proj.trashed_at || null,
      thumbnail_meta: proj.thumbnail_meta || null,
      share_settings: sanitizeShareSettingsForRole(proj, role),
      collaborators: enrichCollaborators(proj, db),
      my_role: role,
      is_owner: role === "owner",
      revision: proj.revision || 1,
      versions_count: Array.isArray(proj.versions) ? proj.versions.length : 0,
      comments_count: Array.isArray(proj.comments) ? proj.comments.length : 0,
      created_by: proj.created_by || null,
      updated_by: proj.updated_by || null,
      created_by_name: ownerUser?.name || proj.created_by_name || "Pengguna",
      owner_name: ownerUser?.name || proj.created_by_name || "Pengguna",
      owner_avatar: resolveUserAvatar(ownerUser),
      created_at: proj.created_at,
      updated_at: proj.updated_at,
    };
    if (includeData) {
      base.data = proj.data;
      base.versions = Array.isArray(proj.versions) ? proj.versions : [];
      base.comments = Array.isArray(proj.comments) ? proj.comments : [];
    }
    return base;
  };

  // =========================================================================
  // ROUTES
  // =========================================================================
  app.get("/api/asli-studio/members", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const q = cleanStr(String(req.query?.q || ""), 100).toLowerCase();
    const members = getWorkspaceUsersList(db)
      .filter((u: any) => u && u.user_id && !u.disabled && !u.deleted && u.user_id !== "user_circle_assistant")
      .map(buildPublicMember)
      .filter(Boolean)
      .filter((m: any) => {
        if (!q) return true;
        return `${m.name} ${m.email} ${m.department || ""}`.toLowerCase().includes(q);
      })
      .sort((a: any, b: any) => a.name.localeCompare(b.name));

    res.json({ members });
  });

  app.get("/api/asli-studio/bootstrap", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const aiEndpointConfigured = Boolean(
      process.env.ASLI_STUDIO_AI_IMAGE_ENDPOINT && process.env.ASLI_STUDIO_AI_IMAGE_KEY
    );

    const buildProjectMiniPreview = (p: any) => {
      if (p?.thumbnail_meta?.preview_url) return null;
      const artboards = Array.isArray(p?.data?.artboards) ? p.data.artboards : [];
      const firstAb = artboards[0];
      if (!firstAb || !firstAb.width || !firstAb.height) return null;
      const rawNodes = Array.isArray(p?.data?.nodes) ? p.data.nodes : [];
      const nodes = rawNodes
        .filter((n: any) => n && n.artboardId === firstAb.id && !n.hidden)
        .slice(0, 40)
        .map((n: any) => {
          const safeSrc = typeof n.src === "string" && n.src.length <= 280000 ? n.src : undefined;
          return {
            id: n.id,
            type: n.type,
            x: n.x || 0,
            y: n.y || 0,
            width: n.width || 0,
            height: n.height || 0,
            rotation: n.rotation || 0,
            opacity: n.opacity ?? 1,
            fill: n.fill,
            strokeColor: n.strokeColor,
            strokeWidth: n.strokeWidth,
            cornerRadius: n.cornerRadius,
            text: typeof n.text === "string" ? n.text.slice(0, 220) : undefined,
            fontSize: n.fontSize,
            fontWeight: n.fontWeight,
            fontFamily: n.fontFamily,
            fontStyle: n.fontStyle,
            textAlign: n.textAlign,
            lineHeight: n.lineHeight,
            letterSpacing: n.letterSpacing,
            textTransform: n.textTransform,
            textBgColor: n.textBgColor,
            src: safeSrc,
            svgBody: typeof n.svgBody === "string" && n.svgBody.length <= 8000 ? n.svgBody : undefined,
            svgViewBox: n.svgViewBox,
            flipX: Boolean(n.flipX),
            flipY: Boolean(n.flipY),
          };
        });
      return {
        artboard: {
          width: firstAb.width,
          height: firstAb.height,
          background: firstAb.background,
        },
        nodes,
      };
    };

    const projects = (db.asli_studio_projects || [])
      .map((p: any) => {
        const role = getStudioProjectRole(p, reqUser, null);
        if (!role) return null;
        const summary = formatProjectResponse(p, reqUser, role, false);
        summary.mini_preview = buildProjectMiniPreview(p);
        return summary;
      })
      .filter(Boolean);

    const hasValidMediaUrl = (rawUrl: any): boolean => {
      const s = String(rawUrl || "").trim();
      if (!s) return false;
      const m = s.match(/^\/api\/files\/([^/?#]+)/);
      if (m) {
        const fid = decodeURIComponent(m[1]);
        if (!fid || fid === "undefined" || fid === "null") return false;
        if (db?.files && typeof db.files === "object" && !db.files[fid]) {
          return false;
        }
      }
      return true;
    };

    const rawAssets = Array.isArray(db.asli_studio_assets) ? db.asli_studio_assets : [];
    const validAssets = rawAssets.filter((a: any) => hasValidMediaUrl(a?.url));
    if (validAssets.length !== rawAssets.length) {
      db.asli_studio_assets = validAssets;
      saveDbToFile(false);
    }

    const rawCfg = mergeEffectiveStudioConfig(db.asli_studio_config);
    const cleanedCfg = {
      ...rawCfg,
      hero_banner_url: hasValidMediaUrl(rawCfg.hero_banner_url) ? rawCfg.hero_banner_url : "",
      studio_logo_url: hasValidMediaUrl(rawCfg.studio_logo_url) ? rawCfg.studio_logo_url : "",
    };

    res.json({
      projects,
      templates: db.asli_studio_templates || [],
      folders: db.asli_studio_folders || [],
      assets: validAssets,
      brand_kit: db.asli_studio_brand_kit,
      exports: db.asli_studio_exports || [],
      studio_config: cleanedCfg,
      ai_status: {
        configured: aiEndpointConfigured,
        provider: aiEndpointConfigured ? "external" : null,
        message: aiEndpointConfigured
          ? "Provider AI Image aktif."
          : "Smart Cutout & Smart Outpaint aktif di browser. Fitur generasi gambar AI memerlukan konfigurasi provider.",
      },
    });
  });

  app.patch("/api/asli-studio/config", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const current = { ...getDefaultStudioConfig(), ...(db.asli_studio_config || {}) };
    if (req.body?.studio_logo_url !== undefined) {
      const u = cleanStr(req.body.studio_logo_url, 2048);
      if (u && !isSafeMediaUrl(u)) {
        return res.status(400).json({ detail: "URL logo studio tidak valid." });
      }
      current.studio_logo_url = u;
    }
    current.updated_at = new Date().toISOString();
    db.asli_studio_config = current;
    saveDbToFile(false);
    createAuditLog?.(reqUser.user_id, "asli_studio_update_config");
    res.json(mergeEffectiveStudioConfig(current));
  });

  app.post("/api/asli-studio/ai-image", async (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const action = cleanStr(req.body?.action, 40, "generate").toLowerCase();
    const prompt = cleanStr(req.body?.prompt, 600);
    const aspectRatio = cleanStr(req.body?.aspect_ratio, 20, "1:1");
    const allowedActions = new Set(["generate", "fill", "remove_bg", "expand", "recolor", "enhance"]);
    if (!allowedActions.has(action)) {
      return res.status(400).json({ detail: "Aksi AI tidak dikenali." });
    }
    if ((action === "generate" || action === "fill" || action === "recolor") && !prompt) {
      return res.status(400).json({ detail: "Prompt wajib diisi." });
    }

    const endpoint = process.env.ASLI_STUDIO_AI_IMAGE_ENDPOINT;
    const apiKey = process.env.ASLI_STUDIO_AI_IMAGE_KEY;
    if (!endpoint || !apiKey) {
      if (action === "remove_bg" || action === "expand") {
        return res.json({
          mode: "local",
          action,
          prompt,
          aspect_ratio: aspectRatio,
          message:
            action === "remove_bg"
              ? "Diproses secara lokal menggunakan Smart Cutout Engine."
              : "Diproses secara lokal menggunakan Smart Outpaint Engine.",
        });
      }
      return res.status(503).json({
        detail:
          "Generasi gambar AI belum dikonfigurasi pada server (memerlukan variabel environment ASLI_STUDIO_AI_IMAGE_ENDPOINT dan ASLI_STUDIO_AI_IMAGE_KEY).",
      });
    }

    try {
      const upstream = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          action,
          prompt,
          aspect_ratio: aspectRatio,
        }),
      });
      if (!upstream.ok) {
        return res.status(502).json({ detail: "Provider AI mengembalikan error." });
      }
      const out = await upstream.json();
      return res.json({ mode: "provider", ...out });
    } catch {
      return res.status(502).json({ detail: "Gagal menghubungi provider AI." });
    }
  });

  app.get("/api/asli-studio/projects/:id", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const project = (db.asli_studio_projects || []).find((p: any) => p.id === req.params.id);
    if (!project) {
      return res.status(404).json({ detail: "Project tidak ditemukan." });
    }
    const shareToken = extractShareToken(req);
    const role = getStudioProjectRole(project, reqUser, shareToken);
    if (!role) {
      return res.status(403).json({
        detail: "Desain ini bersifat privat. Minta pemilik desain untuk membagikan akses kepada akun Anda.",
      });
    }
    res.json(formatProjectResponse(project, reqUser, role, true));
  });

  app.post("/api/asli-studio/projects", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const moduleType = cleanStr(req.body?.module, 32).toLowerCase();
    if (!VALID_MODULES.has(moduleType)) {
      return res.status(400).json({ detail: "Modul studio tidak valid." });
    }
    const name = cleanStr(req.body?.name, 140, "Project Tanpa Judul");
    const folderId = req.body?.folder_id ? cleanStr(req.body.folder_id, 80) : null;
    const rawData = req.body?.data ?? {};
    const serializedSize = JSON.stringify(rawData).length;
    if (serializedSize > 8 * 1024 * 1024) {
      return res.status(413).json({ detail: "Ukuran data project melebihi batas 8MB." });
    }

    const now = new Date().toISOString();
    const project = {
      id: makeId("proj"),
      name,
      module: moduleType,
      folder_id: folderId,
      starred: false,
      trashed: false,
      trashed_at: null,
      data: rawData,
      revision: 1,
      thumbnail_meta:
        req.body?.thumbnail_meta && typeof req.body.thumbnail_meta === "object" ? req.body.thumbnail_meta : null,
      versions: [
        {
          id: makeId("ver"),
          label: "Versi Awal",
          saved_by: reqUser.name || reqUser.email || "User",
          saved_at: now,
          data: rawData,
        },
      ],
      comments: [],
      collaborators: [],
      share_settings: {
        visibility: "private",
        allow_comments: true,
        share_token: makeShareToken(),
        link_enabled: false,
        link_role: "viewer",
        migrated_private_v2: true,
      },
      created_by: reqUser.user_id,
      updated_by: reqUser.user_id,
      created_by_name: reqUser.name || "Pengguna",
      created_at: now,
      updated_at: now,
    };

    db.asli_studio_projects.unshift(project);
    saveDbToFile(false);
    createAuditLog?.(reqUser.user_id, `asli_studio_create_project:${project.id}:${moduleType}`);
    res.status(201).json(formatProjectResponse(project, reqUser, "owner", true));
  });

  app.patch("/api/asli-studio/projects/:id", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const idx = (db.asli_studio_projects || []).findIndex((p: any) => p.id === req.params.id);
    if (idx === -1) {
      return res.status(404).json({ detail: "Project tidak ditemukan." });
    }
    const proj = db.asli_studio_projects[idx];
    const shareToken = extractShareToken(req);
    const role = getStudioProjectRole(proj, reqUser, shareToken);
    if (!role) {
      return res.status(403).json({ detail: "Anda tidak memiliki izin untuk mengubah project privat ini." });
    }

    const wantsOwnerOnlyChange =
      typeof req.body?.name === "string" ||
      req.body?.folder_id !== undefined ||
      typeof req.body?.starred === "boolean" ||
      typeof req.body?.trashed === "boolean" ||
      req.body?.share_settings !== undefined;

    const wantsDataChange = req.body?.data !== undefined || req.body?.thumbnail_meta !== undefined;

    if (wantsDataChange && role !== "owner" && role !== "editor") {
      return res.status(403).json({
        detail: "Peran Anda tidak memiliki izin mengedit isi desain ini.",
      });
    }

    if (wantsOwnerOnlyChange && role !== "owner") {
      return res.status(403).json({
        detail: "Hanya pemilik desain yang dapat mengubah nama, folder, status bintang, sampah, atau pengaturan berbagi.",
      });
    }

    const metaPatch: any = {};
    if (role === "owner") {
      if (typeof req.body?.name === "string") {
        proj.name = cleanStr(req.body.name, 140, proj.name);
        metaPatch.name = proj.name;
      }
      if (req.body?.folder_id !== undefined) {
        proj.folder_id = req.body.folder_id ? cleanStr(req.body.folder_id, 80) : null;
      }
      if (typeof req.body?.starred === "boolean") {
        proj.starred = req.body.starred;
      }
      if (typeof req.body?.trashed === "boolean") {
        proj.trashed = req.body.trashed;
        proj.trashed_at = req.body.trashed ? new Date().toISOString() : null;
      }
      if (req.body?.share_settings && typeof req.body.share_settings === "object") {
        normalizeProjectPrivacy(proj);
        proj.share_settings = {
          ...proj.share_settings,
          visibility: "private",
          allow_comments:
            req.body.share_settings.allow_comments !== undefined
              ? Boolean(req.body.share_settings.allow_comments)
              : proj.share_settings.allow_comments,
          link_enabled:
            req.body.share_settings.link_enabled !== undefined
              ? Boolean(req.body.share_settings.link_enabled)
              : proj.share_settings.link_enabled,
          link_role: VALID_COLLAB_ROLES.has(req.body.share_settings.link_role)
            ? req.body.share_settings.link_role
            : proj.share_settings.link_role,
          migrated_private_v2: true,
        };
      }
    }

    if (req.body?.thumbnail_meta && typeof req.body.thumbnail_meta === "object") {
      proj.thumbnail_meta = req.body.thumbnail_meta;
    }
    if (req.body?.data !== undefined) {
      const serializedSize = JSON.stringify(req.body.data).length;
      if (serializedSize > 8 * 1024 * 1024) {
        return res.status(413).json({ detail: "Ukuran data project melebihi batas 8MB." });
      }
      proj.data = req.body.data;
      proj.revision = (proj.revision || 1) + 1;
    }
    proj.updated_by = reqUser.user_id;
    proj.updated_at = new Date().toISOString();

    saveDbToFile(false);
    if (Object.keys(metaPatch).length > 0) {
      notifyMetaUpdated(currentRoomSlug(), proj.id, metaPatch, reqUser.user_id);
    }
    res.json(formatProjectResponse(proj, reqUser, role, true));
  });

  // =========================================================================
  // SHARING, COLLABORATORS & PRIVATE SHARE LINK
  // =========================================================================
  app.get("/api/asli-studio/projects/:id/share", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const proj = (db.asli_studio_projects || []).find((p: any) => p.id === req.params.id);
    if (!proj) return res.status(404).json({ detail: "Project tidak ditemukan." });
    const role = getStudioProjectRole(proj, reqUser, extractShareToken(req));
    if (!role) return res.status(403).json({ detail: "Anda tidak memiliki akses ke project ini." });

    const ownerUser = findWorkspaceUserById(db, proj.created_by);
    res.json({
      project_id: proj.id,
      my_role: role,
      is_owner: role === "owner",
      owner: {
        user_id: proj.created_by,
        name: ownerUser?.name || proj.created_by_name || "Pemilik",
        email: ownerUser?.email || "",
        avatar_url: resolveUserAvatar(ownerUser),
      },
      collaborators: enrichCollaborators(proj, db),
      share_settings: sanitizeShareSettingsForRole(proj, role),
    });
  });

  app.post("/api/asli-studio/projects/:id/collaborators", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const proj = (db.asli_studio_projects || []).find((p: any) => p.id === req.params.id);
    if (!proj) return res.status(404).json({ detail: "Project tidak ditemukan." });
    if (getStudioProjectRole(proj, reqUser) !== "owner") {
      return res.status(403).json({ detail: "Hanya pemilik desain yang dapat mengundang kolaborator." });
    }

    const targetUserId = cleanStr(req.body?.user_id, 120);
    const nextRole = cleanStr(req.body?.role, 24, "viewer").toLowerCase() as StudioCollabRole;
    if (!targetUserId || !VALID_COLLAB_ROLES.has(nextRole)) {
      return res.status(400).json({ detail: "Pengguna atau peran kolaborator tidak valid." });
    }
    if (targetUserId === proj.created_by) {
      return res.status(400).json({ detail: "Anda sudah menjadi pemilik desain ini." });
    }
    const targetUser = findWorkspaceUserById(db, targetUserId);
    if (!targetUser) {
      return res.status(404).json({ detail: "Akun pengguna tidak ditemukan di workspace ini." });
    }

    if (!Array.isArray(proj.collaborators)) proj.collaborators = [];
    const existingIdx = proj.collaborators.findIndex((c: any) => c && c.user_id === targetUserId);
    if (existingIdx !== -1) {
      proj.collaborators[existingIdx].role = nextRole;
    } else {
      proj.collaborators.push({
        user_id: targetUserId,
        role: nextRole,
        added_by: reqUser.user_id,
        added_at: new Date().toISOString(),
      });
    }
    proj.updated_at = new Date().toISOString();
    saveDbToFile(false);

    const enriched = enrichCollaborators(proj, db);
    notifyAccessChanged(currentRoomSlug(), proj.id, targetUserId, nextRole, enriched);
    createAuditLog?.(reqUser.user_id, `asli_studio_share:${proj.id}:${targetUserId}:${nextRole}`);
    res.status(201).json({ collaborators: enriched });
  });

  app.patch("/api/asli-studio/projects/:id/collaborators/:userId", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const proj = (db.asli_studio_projects || []).find((p: any) => p.id === req.params.id);
    if (!proj) return res.status(404).json({ detail: "Project tidak ditemukan." });
    if (getStudioProjectRole(proj, reqUser) !== "owner") {
      return res.status(403).json({ detail: "Hanya pemilik desain yang dapat mengubah peran kolaborator." });
    }

    const targetUserId = cleanStr(req.params.userId, 120);
    const nextRole = cleanStr(req.body?.role, 24).toLowerCase() as StudioCollabRole;
    if (!VALID_COLLAB_ROLES.has(nextRole)) {
      return res.status(400).json({ detail: "Peran kolaborator tidak valid." });
    }
    const entry = (proj.collaborators || []).find((c: any) => c && c.user_id === targetUserId);
    if (!entry) return res.status(404).json({ detail: "Kolaborator tidak ditemukan." });

    entry.role = nextRole;
    proj.updated_at = new Date().toISOString();
    saveDbToFile(false);

    const enriched = enrichCollaborators(proj, db);
    notifyAccessChanged(currentRoomSlug(), proj.id, targetUserId, nextRole, enriched);
    res.json({ collaborators: enriched });
  });

  app.delete("/api/asli-studio/projects/:id/collaborators/:userId", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const proj = (db.asli_studio_projects || []).find((p: any) => p.id === req.params.id);
    if (!proj) return res.status(404).json({ detail: "Project tidak ditemukan." });
    if (getStudioProjectRole(proj, reqUser) !== "owner") {
      return res.status(403).json({ detail: "Hanya pemilik desain yang dapat mencabut akses kolaborator." });
    }

    const targetUserId = cleanStr(req.params.userId, 120);
    if (!Array.isArray(proj.collaborators)) proj.collaborators = [];
    const before = proj.collaborators.length;
    proj.collaborators = proj.collaborators.filter((c: any) => c && c.user_id !== targetUserId);
    if (proj.collaborators.length === before) {
      return res.status(404).json({ detail: "Kolaborator tidak ditemukan." });
    }
    proj.updated_at = new Date().toISOString();
    saveDbToFile(false);

    const enriched = enrichCollaborators(proj, db);
    notifyAccessChanged(currentRoomSlug(), proj.id, targetUserId, null, enriched);
    res.json({ ok: true, collaborators: enriched });
  });

  app.patch("/api/asli-studio/projects/:id/share-link", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const proj = (db.asli_studio_projects || []).find((p: any) => p.id === req.params.id);
    if (!proj) return res.status(404).json({ detail: "Project tidak ditemukan." });
    if (getStudioProjectRole(proj, reqUser) !== "owner") {
      return res.status(403).json({ detail: "Hanya pemilik desain yang dapat mengatur link privat." });
    }

    normalizeProjectPrivacy(proj);
    const ss = { ...proj.share_settings };
    if (typeof req.body?.link_enabled === "boolean") ss.link_enabled = req.body.link_enabled;
    if (req.body?.link_role && VALID_COLLAB_ROLES.has(String(req.body.link_role))) {
      ss.link_role = String(req.body.link_role) as StudioCollabRole;
    }
    if (typeof req.body?.allow_comments === "boolean") ss.allow_comments = req.body.allow_comments;
    if (req.body?.regenerate_token === true) {
      ss.share_token = makeShareToken();
    }
    ss.visibility = "private";
    ss.migrated_private_v2 = true;
    proj.share_settings = ss;
    proj.updated_at = new Date().toISOString();
    saveDbToFile(false);

    const safeOwnerShare = sanitizeShareSettingsForRole(proj, "owner");
    const enriched = enrichCollaborators(proj, db);
    notifyAccessChanged(currentRoomSlug(), proj.id, null, null, enriched, safeOwnerShare);
    res.json({ share_settings: safeOwnerShare });
  });

  app.post("/api/asli-studio/projects/:id/join-link", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const proj = (db.asli_studio_projects || []).find((p: any) => p.id === req.params.id);
    if (!proj) return res.status(404).json({ detail: "Project tidak ditemukan." });

    const providedToken = cleanStr(req.body?.share_token || extractShareToken(req) || "", 128);
    const existingRole = getStudioProjectRole(proj, reqUser, null);
    if (existingRole) {
      return res.json(formatProjectResponse(proj, reqUser, existingRole, true));
    }
    const ss = proj.share_settings;
    if (!ss?.link_enabled || !providedToken || !timingSafeTokenMatch(ss.share_token, providedToken)) {
      return res.status(403).json({ detail: "Tautan berbagi tidak valid atau sudah dinonaktifkan." });
    }
    const grantedRole: StudioCollabRole = VALID_COLLAB_ROLES.has(ss.link_role) ? ss.link_role : "viewer";
    if (!Array.isArray(proj.collaborators)) proj.collaborators = [];
    proj.collaborators.push({
      user_id: reqUser.user_id,
      role: grantedRole,
      added_by: proj.created_by || "link",
      added_at: new Date().toISOString(),
    });
    proj.updated_at = new Date().toISOString();
    saveDbToFile(false);

    const enriched = enrichCollaborators(proj, db);
    notifyAccessChanged(currentRoomSlug(), proj.id, reqUser.user_id, grantedRole, enriched);
    res.json(formatProjectResponse(proj, reqUser, grantedRole, true));
  });

  app.post("/api/asli-studio/projects/:id/duplicate", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const source = (db.asli_studio_projects || []).find((p: any) => p.id === req.params.id);
    if (!source) {
      return res.status(404).json({ detail: "Project tidak ditemukan." });
    }
    const role = getStudioProjectRole(source, reqUser, extractShareToken(req));
    if (!role || role === "viewer") {
      return res.status(403).json({ detail: "Anda tidak memiliki izin untuk menduplikasi desain ini." });
    }
    const now = new Date().toISOString();
    const copy = {
      ...JSON.parse(JSON.stringify(source)),
      id: makeId("proj"),
      name: `${source.name} (Salinan)`.slice(0, 140),
      starred: false,
      trashed: false,
      trashed_at: null,
      revision: 1,
      collaborators: [],
      share_settings: {
        visibility: "private",
        allow_comments: true,
        share_token: makeShareToken(),
        link_enabled: false,
        link_role: "viewer",
        migrated_private_v2: true,
      },
      created_by: reqUser.user_id,
      updated_by: reqUser.user_id,
      created_by_name: reqUser.name || "Pengguna",
      created_at: now,
      updated_at: now,
    };
    db.asli_studio_projects.unshift(copy);
    saveDbToFile(false);
    res.status(201).json(formatProjectResponse(copy, reqUser, "owner", true));
  });

  app.delete("/api/asli-studio/projects/:id", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const permanent = String(req.query.permanent || "") === "true";
    const idx = (db.asli_studio_projects || []).findIndex((p: any) => p.id === req.params.id);
    if (idx === -1) {
      return res.status(404).json({ detail: "Project tidak ditemukan." });
    }
    const proj = db.asli_studio_projects[idx];
    if (getStudioProjectRole(proj, reqUser) !== "owner") {
      return res.status(403).json({ detail: "Hanya pemilik desain yang dapat menghapus desain ini." });
    }
    if (permanent || proj.trashed) {
      db.asli_studio_projects.splice(idx, 1);
      notifyAccessChanged(currentRoomSlug(), proj.id, null, null, []);
    } else {
      proj.trashed = true;
      proj.trashed_at = new Date().toISOString();
    }
    saveDbToFile(false);
    res.json({ ok: true });
  });

  app.post("/api/asli-studio/projects/:id/versions", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const proj = (db.asli_studio_projects || []).find((p: any) => p.id === req.params.id);
    if (!proj) return res.status(404).json({ detail: "Project tidak ditemukan." });
    const role = getStudioProjectRole(proj, reqUser, extractShareToken(req));
    if (role !== "owner" && role !== "editor") {
      return res.status(403).json({ detail: "Hanya pemilik atau editor yang dapat menyimpan versi." });
    }

    const label = cleanStr(req.body?.label, 80, `Snapshot ${new Date().toLocaleTimeString("id-ID")}`);
    const snap = {
      id: makeId("ver"),
      label,
      saved_by: reqUser.name || "Pengguna",
      saved_at: new Date().toISOString(),
      data: req.body?.data ?? proj.data,
    };
    if (!Array.isArray(proj.versions)) proj.versions = [];
    proj.versions.unshift(snap);
    if (proj.versions.length > 15) proj.versions = proj.versions.slice(0, 15);
    saveDbToFile(false);
    res.status(201).json({ version: snap, versions: proj.versions });
  });

  app.post("/api/asli-studio/projects/:id/comments", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const proj = (db.asli_studio_projects || []).find((p: any) => p.id === req.params.id);
    if (!proj) return res.status(404).json({ detail: "Project tidak ditemukan." });
    const role = getStudioProjectRole(proj, reqUser, extractShareToken(req));
    if (!role) {
      return res.status(403).json({ detail: "Anda tidak memiliki akses ke project privat ini." });
    }
    if (role === "viewer") {
      return res.status(403).json({ detail: "Peran Hanya Lihat tidak dapat mengirim komentar." });
    }
    if (proj.share_settings?.allow_comments === false && role !== "owner") {
      return res.status(403).json({ detail: "Komentar dinonaktifkan untuk project ini." });
    }

    const text = cleanStr(req.body?.text, 800);
    if (!text) return res.status(400).json({ detail: "Isi komentar tidak boleh kosong." });

    const comment = {
      id: makeId("cmt"),
      text,
      author_id: reqUser.user_id,
      author_name: reqUser.name || "Pengguna",
      author_avatar: resolveUserAvatar(reqUser),
      artboard_id: req.body?.artboard_id ? cleanStr(req.body.artboard_id, 80) : null,
      resolved: false,
      created_at: new Date().toISOString(),
    };
    if (!Array.isArray(proj.comments)) proj.comments = [];
    proj.comments.unshift(comment);
    saveDbToFile(false);
    notifyCommentEvent(currentRoomSlug(), proj.id, "created", comment, proj.comments);
    res.status(201).json({ comment, comments: proj.comments });
  });

  app.patch("/api/asli-studio/projects/:id/comments/:commentId", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const proj = (db.asli_studio_projects || []).find((p: any) => p.id === req.params.id);
    if (!proj) return res.status(404).json({ detail: "Project tidak ditemukan." });
    const role = getStudioProjectRole(proj, reqUser, extractShareToken(req));
    if (!role || role === "viewer") {
      return res.status(403).json({ detail: "Anda tidak memiliki izin mengubah status komentar." });
    }
    const comment = (proj.comments || []).find((c: any) => c && c.id === req.params.commentId);
    if (!comment) return res.status(404).json({ detail: "Komentar tidak ditemukan." });
    if (typeof req.body?.resolved === "boolean") {
      comment.resolved = req.body.resolved;
    }
    saveDbToFile(false);
    notifyCommentEvent(currentRoomSlug(), proj.id, "updated", comment, proj.comments);
    res.json({ comment, comments: proj.comments });
  });

  app.delete("/api/asli-studio/projects/:id/comments/:commentId", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const proj = (db.asli_studio_projects || []).find((p: any) => p.id === req.params.id);
    if (!proj) return res.status(404).json({ detail: "Project tidak ditemukan." });
    const role = getStudioProjectRole(proj, reqUser, extractShareToken(req));
    if (!role) return res.status(403).json({ detail: "Anda tidak memiliki akses." });

    if (!Array.isArray(proj.comments)) proj.comments = [];
    const target = proj.comments.find((c: any) => c && c.id === req.params.commentId);
    if (!target) return res.status(404).json({ detail: "Komentar tidak ditemukan." });
    if (role !== "owner" && target.author_id !== reqUser.user_id) {
      return res.status(403).json({ detail: "Hanya pembuat komentar atau pemilik desain yang dapat menghapusnya." });
    }
    proj.comments = proj.comments.filter((c: any) => c && c.id !== req.params.commentId);
    saveDbToFile(false);
    notifyCommentEvent(currentRoomSlug(), proj.id, "deleted", target, proj.comments);
    res.json({ ok: true, comments: proj.comments });
  });

  // Templates (custom saved/published templates)
  app.post("/api/asli-studio/templates", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const moduleType = cleanStr(req.body?.module, 32).toLowerCase();
    if (!VALID_MODULES.has(moduleType)) {
      return res.status(400).json({ detail: "Modul template tidak valid." });
    }
    const tpl = {
      id: makeId("tpl"),
      name: cleanStr(req.body?.name, 120, "Template Kustom"),
      module: moduleType,
      category: cleanStr(req.body?.category, 64, "Kustom"),
      description: cleanStr(req.body?.description, 240, "Template tersimpan dari project ASLI Studio"),
      accent: cleanStr(req.body?.accent, 24, "#0F172A"),
      data: req.body?.data ?? {},
      is_custom: true,
      created_by: reqUser.user_id,
      created_by_name: reqUser.name || "Pengguna",
      created_at: new Date().toISOString(),
    };
    db.asli_studio_templates.unshift(tpl);
    saveDbToFile(false);
    res.status(201).json(tpl);
  });

  app.delete("/api/asli-studio/templates/:id", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const idx = (db.asli_studio_templates || []).findIndex((t: any) => t.id === req.params.id);
    if (idx === -1) return res.status(404).json({ detail: "Template tidak ditemukan." });
    db.asli_studio_templates.splice(idx, 1);
    saveDbToFile(false);
    res.json({ ok: true });
  });

  // Folders
  app.post("/api/asli-studio/folders", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const name = cleanStr(req.body?.name, 80);
    if (!name) return res.status(400).json({ detail: "Nama folder wajib diisi." });
    const scope = req.body?.scope === "assets" ? "assets" : "projects";
    const folder = {
      id: makeId("fld"),
      name,
      scope,
      created_by: reqUser.user_id,
      created_at: new Date().toISOString(),
    };
    db.asli_studio_folders.push(folder);
    saveDbToFile(false);
    res.status(201).json(folder);
  });

  app.delete("/api/asli-studio/folders/:id", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const idx = (db.asli_studio_folders || []).findIndex((f: any) => f.id === req.params.id);
    if (idx === -1) return res.status(404).json({ detail: "Folder tidak ditemukan." });
    const [removed] = db.asli_studio_folders.splice(idx, 1);
    for (const p of db.asli_studio_projects || []) {
      if (p.folder_id === removed.id && p.created_by === reqUser.user_id) p.folder_id = null;
    }
    for (const a of db.asli_studio_assets || []) {
      if (a.folder_id === removed.id) a.folder_id = null;
    }
    saveDbToFile(false);
    res.json({ ok: true });
  });

  // Asset Library
  app.post("/api/asli-studio/assets", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const url = cleanStr(req.body?.url, 2048);
    if (!isSafeMediaUrl(url)) {
      return res.status(400).json({ detail: "URL aset tidak valid atau tidak diizinkan." });
    }
    const type = cleanStr(req.body?.type, 24, "image").toLowerCase();
    const asset = {
      id: makeId("ast"),
      name: cleanStr(req.body?.name, 140, "Aset Tanpa Nama"),
      type: VALID_ASSET_TYPES.has(type) ? type : "image",
      category: cleanStr(req.body?.category, 60, "Umum"),
      folder_id: req.body?.folder_id ? cleanStr(req.body.folder_id, 80) : null,
      url,
      mime_type: cleanStr(req.body?.mime_type, 80, "application/octet-stream"),
      size: Number(req.body?.size) || 0,
      starred: false,
      created_by: reqUser.user_id,
      created_at: new Date().toISOString(),
    };
    db.asli_studio_assets.unshift(asset);
    saveDbToFile(false);
    res.status(201).json(asset);
  });

  app.patch("/api/asli-studio/assets/:id", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const asset = (db.asli_studio_assets || []).find((a: any) => a.id === req.params.id);
    if (!asset) return res.status(404).json({ detail: "Aset tidak ditemukan." });
    if (typeof req.body?.name === "string") asset.name = cleanStr(req.body.name, 140, asset.name);
    if (typeof req.body?.starred === "boolean") asset.starred = req.body.starred;
    if (req.body?.folder_id !== undefined) {
      asset.folder_id = req.body.folder_id ? cleanStr(req.body.folder_id, 80) : null;
    }
    saveDbToFile(false);
    res.json(asset);
  });

  app.delete("/api/asli-studio/assets/:id", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const idx = (db.asli_studio_assets || []).findIndex((a: any) => a.id === req.params.id);
    if (idx === -1) return res.status(404).json({ detail: "Aset tidak ditemukan." });
    db.asli_studio_assets.splice(idx, 1);
    saveDbToFile(false);
    res.json({ ok: true });
  });

  // Brand Kit
  app.patch("/api/asli-studio/brand-kit", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const kit = db.asli_studio_brand_kit || getDefaultBrandKit(db?.workspace?.name || "ASLISPACE");
    if (typeof req.body?.brand_name === "string") {
      kit.brand_name = cleanStr(req.body.brand_name, 100, kit.brand_name);
    }
    if (typeof req.body?.tagline === "string") {
      kit.tagline = cleanStr(req.body.tagline, 160, kit.tagline);
    }
    if (Array.isArray(req.body?.colors)) {
      kit.colors = req.body.colors.slice(0, 24).map((c: any) => ({
        id: cleanStr(c.id, 40) || makeId("clr"),
        name: cleanStr(c.name, 60, "Brand Color"),
        hex: /^#[0-9a-fA-F]{3,8}$/.test(String(c.hex || "")) ? String(c.hex) : "#0F172A",
      }));
    }
    if (Array.isArray(req.body?.fonts)) {
      kit.fonts = req.body.fonts.slice(0, 12).map((f: any) => ({
        id: cleanStr(f.id, 40) || makeId("fnt"),
        role: cleanStr(f.role, 60, "Body"),
        family: cleanStr(f.family, 80, "DM Sans"),
        weight: Math.min(900, Math.max(100, Number(f.weight) || 500)),
      }));
    }
    if (Array.isArray(req.body?.logos)) {
      kit.logos = req.body.logos
        .filter((l: any) => isSafeMediaUrl(l?.url))
        .slice(0, 12)
        .map((l: any) => ({
          id: cleanStr(l.id, 40) || makeId("logo"),
          name: cleanStr(l.name, 80, "Logo"),
          url: String(l.url).trim(),
          variant: cleanStr(l.variant, 24, "primary"),
        }));
    }
    kit.updated_at = new Date().toISOString();
    db.asli_studio_brand_kit = kit;
    saveDbToFile(false);
    res.json(kit);
  });

  // Export log history
  app.post("/api/asli-studio/exports", (req: any, res: any) => {
    const reqUser = requireStudioUser(req, res);
    if (!reqUser) return;

    const entry = {
      id: makeId("exp"),
      project_id: cleanStr(req.body?.project_id, 60),
      project_name: cleanStr(req.body?.project_name, 140, "Tanpa Judul"),
      module: cleanStr(req.body?.module, 32, "graphic"),
      format: cleanStr(req.body?.format, 24, "PNG").toUpperCase(),
      detail: cleanStr(req.body?.detail, 120, ""),
      exported_by: reqUser.name || "Pengguna",
      created_at: new Date().toISOString(),
    };
    db.asli_studio_exports.unshift(entry);
    if (db.asli_studio_exports.length > 100) {
      db.asli_studio_exports = db.asli_studio_exports.slice(0, 100);
    }
    saveDbToFile(false);
    res.status(201).json(entry);
  });
}
