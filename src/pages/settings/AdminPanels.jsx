import { useEffect, useMemo, useRef, useState } from "react";
import { Trash2, Plus, ArrowUp, ArrowDown, Upload, KeyRound, Eye, EyeOff, RefreshCw, Copy, Check, Pencil, ShieldCheck, Zap, Webhook, CheckCircle2, RotateCcw, Building2, Lock } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../context/AppContext";
import { api, errMsg, uploadFile, fileUrl } from "../../lib/api";
import { DEFAULT_COPYWRITING, LOGIN_COPYWRITING_SECTIONS, cleanCopywritingMap } from "../../lib/i18n";
import { Avatar, LabelChip, ROLE_OPTIONS, rel, Logo, Spinner, renderFormattedCopy, RichCopyField } from "../../components/common";
import { humanizeLogAction, resolveActorName } from "../../lib/logHumanizer";
import { Switch } from "../../components/ui/switch";
import { AppSelect, Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "../../components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "../../components/ui/dialog";
import { ItemChip, DEFAULT_ITEM_TYPES, isDarkHex } from "../tasks/fields";
import { PasswordStrengthMeter } from "../../components/PasswordStrengthMeter";
import { DivisionDeleteDialog } from "../../components/DivisionDeleteDialog";
import {
  getCachedMarketplaceStats,
  setCachedMarketplaceStats,
  getCachedGatewayInfo,
  setCachedGatewayInfo,
  DEFAULT_MARKETPLACE_COPYWRITING,
  prefetchMarketplaceState,
  reconcileMarketplaceEnabledCache,
} from "../marketplace/marketplaceStore";
import { syncWorkspaceMirror } from "../../lib/persistentMirror";
import { ADMIN_PANELS_CACHE_BOX, hydrateAdminPanelsCache } from "../../lib/bootstrapCaches";
import { getActiveRoomSlug, roomStorageKey, DEFAULT_ROOM_SLUG } from "../../lib/roomContext";
import {
  DEFAULT_ORG_LEVELS,
  SALES_TEAM_ROLE_OPTIONS,
  inferUserOrgLevel,
  canAccessHrHub,
  canAccessSalesPipeline,
  getUserSalesPersona,
  getUserSalesTeamBucket,
} from "../../lib/orgLevels";
import {
  normalizeTaskStatusList,
  findDivisionStatusEntry,
  getDivisionTaskStatuses,
  collectWorkspaceDivisions,
} from "../../lib/taskStatuses";
import { googleGmailOAuthSignIn, getGmailAccessToken, clearGmailAuth } from "../../lib/auth";
import {
  BANNER_IMAGE_PRESETS,
  BANNER_OVERLAY_STYLES,
  resolveMarketplaceBannerImage,
  resolveMarketplaceBannerOverlay,
} from "../marketplace/catalogAssets";

const inp = "h-10 rounded-xl border border-border bg-surface2/75 px-3.5 text-sm outline-none";
const run = async (fn, msg) => { try { await fn(); if (msg) toast.success(msg); return true; } catch (e) { toast.error(errMsg(e)); return false; } };
export const Card = ({ title, children, testid }) => <section className="card p-4 sm:p-5" data-testid={testid}><h3 className="mb-3.5 sm:mb-4 font-bold">{title}</h3>{children}</section>;

const EMPTY_ADMIN_STATS = {
  total_employees: 0,
  active_employees: 0,
  pending_employees: 0,
  departments: 0,
  groups: 0,
  active_projects: 0,
  open_tasks: 0,
  overdue_tasks: 0
};

const INITIAL_ADMIN_STATS = {
  total_employees: 5,
  active_employees: 4,
  pending_employees: 1,
  departments: 4,
  groups: 1,
  active_projects: 1,
  open_tasks: 1,
  overdue_tasks: 0
};

const INITIAL_AUDIT_LOGS = [
  { id: "log_1", actor_name: "Admin ASLI RI", action: "memperbarui konfigurasi workspace identity & logo portal", created_at: new Date(Date.now() - 7200000).toISOString() },
  { id: "log_2", actor_name: "Admin ASLI RI", action: "menghubungkan integrasi Google Workspace (Calendar & Meet)", created_at: new Date(Date.now() - 28800000).toISOString() },
  { id: "log_3", actor_name: "Siti Rahma", action: "meng-approve final (2/2) pada tugas TSK-002", created_at: new Date(Date.now() - 64800000).toISOString() },
  { id: "log_4", actor_name: "Budi Santoso", action: "menyelesaikan checkpoint 'Audit stats endpoint' pada tugas TSK-002", created_at: new Date(Date.now() - 86400000).toISOString() },
  { id: "log_5", actor_name: "Admin ASLI RI", action: "menerima permohonan bergabung employee baru Dian Pratama", created_at: new Date(Date.now() - 172800000).toISOString() }
];

const DEFAULT_STICKERS_DATA = {
  recent: [],
  frequent: [],
  packs: [
    { id: "pk_work", name: "Kerja & Memes", category: "Kerja & Memes", workspace_id: "global" },
    { id: "pk_reactions", name: "Reactions & Memoji", category: "Reactions", workspace_id: "global" },
    { id: "pk_creative", name: "Design & Creative", category: "Design", workspace_id: "global" },
    { id: "pk_dev", name: "Tech & Engineering", category: "Dev", workspace_id: "global" },
    { id: "pk_custom", name: "Custom Stickers", category: "Custom", workspace_id: "user" }
  ],
  stickers: [
    { id: "stk_w1", pack_id: "pk_work", name: "SIAP MANDAN", emoji: "🫡", bg: "#E0F2FE", category: "Kerja & Memes" },
    { id: "stk_w2", pack_id: "pk_work", name: "MANTAP!", emoji: "🔥", bg: "#FFEDD5", category: "Kerja & Memes" },
    { id: "stk_w3", pack_id: "pk_work", name: "NEED REVIEW", emoji: "👀", bg: "#FEF3C7", category: "Kerja & Memes" },
    { id: "stk_w4", pack_id: "pk_work", name: "APPROVED!", emoji: "✅", bg: "#DCFCE7", category: "Kerja & Memes" },
    { id: "stk_w5", pack_id: "pk_work", name: "REVISI DIKIT", emoji: "✏️", bg: "#F3E8FF", category: "Kerja & Memes" },
    { id: "stk_w6", pack_id: "pk_work", name: "GASKEN!", emoji: "🚀", bg: "#FCE7F3", category: "Kerja & Memes" },
    { id: "stk_w7", pack_id: "pk_work", name: "OTW", emoji: "🏎️", bg: "#E0E7FF", category: "Kerja & Memes" },
    { id: "stk_w8", pack_id: "pk_work", name: "COPY THAT", emoji: "👍", bg: "#DBEAFE", category: "Kerja & Memes" },
    { id: "stk_w9", pack_id: "pk_work", name: "URGENT!", emoji: "🚨", bg: "#FEE2E2", category: "Kerja & Memes" },
    { id: "stk_w10", pack_id: "pk_work", name: "NGOPI DULU", emoji: "☕", bg: "#FEF3C7", category: "Kerja & Memes" },
    { id: "stk_w11", pack_id: "pk_work", name: "LENGKAP!", emoji: "💯", bg: "#DCFCE7", category: "Kerja & Memes" },
    { id: "stk_w12", pack_id: "pk_work", name: "DEADLINE", emoji: "⏰", bg: "#FEE2E2", category: "Kerja & Memes" },
    { id: "stk_w13", pack_id: "pk_work", name: "DONE DEAL", emoji: "🤝", bg: "#DCFCE7", category: "Kerja & Memes" },
    { id: "stk_w14", pack_id: "pk_work", name: "MENANGIS", emoji: "😭", bg: "#E0F2FE", category: "Kerja & Memes" },
    { id: "stk_r1", pack_id: "pk_reactions", name: "GREAT JOB", emoji: "🎉", bg: "#FEF3C7", category: "Reactions" },
    { id: "stk_r2", pack_id: "pk_reactions", name: "BRAVO", emoji: "👏", bg: "#DCFCE7", category: "Reactions" },
    { id: "stk_r3", pack_id: "pk_reactions", name: "LOVE IT", emoji: "❤️", bg: "#FCE7F3", category: "Reactions" },
    { id: "stk_r4", pack_id: "pk_reactions", name: "BRILLIANT", emoji: "💡", bg: "#FEF3C7", category: "Reactions" },
    { id: "stk_r5", pack_id: "pk_reactions", name: "SUPER!", emoji: "⭐", bg: "#FFEDD5", category: "Reactions" },
    { id: "stk_r6", pack_id: "pk_reactions", name: "MIND BLOWN", emoji: "🤯", bg: "#E0E7FF", category: "Reactions" },
    { id: "stk_r7", pack_id: "pk_reactions", name: "FIGHTING!", emoji: "💪", bg: "#DCFCE7", category: "Reactions" },
    { id: "stk_r8", pack_id: "pk_reactions", name: "TARGET!", emoji: "🎯", bg: "#FEE2E2", category: "Reactions" },
    { id: "stk_c1", pack_id: "pk_creative", name: "PIXEL PERFECT", emoji: "📐", bg: "#E0F2FE", category: "Design" },
    { id: "stk_c2", pack_id: "pk_creative", name: "DRAFT READY", emoji: "🎨", bg: "#F3E8FF", category: "Design" },
    { id: "stk_c3", pack_id: "pk_creative", name: "ASSET LOADED", emoji: "📸", bg: "#DCFCE7", category: "Design" },
    { id: "stk_c4", pack_id: "pk_creative", name: "MAGIC VIBES", emoji: "✨", bg: "#FEF3C7", category: "Design" },
    { id: "stk_c5", pack_id: "pk_creative", name: "STORYBOARD", emoji: "🎬", bg: "#FFEDD5", category: "Design" },
    { id: "stk_c6", pack_id: "pk_creative", name: "FEEDBACK?", emoji: "💬", bg: "#E0E7FF", category: "Design" },
    { id: "stk_d1", pack_id: "pk_dev", name: "SHIP IT!", emoji: "🚢", bg: "#E0F2FE", category: "Dev" },
    { id: "stk_d2", pack_id: "pk_dev", name: "NO BUG", emoji: "🐛", bg: "#DCFCE7", category: "Dev" },
    { id: "stk_d3", pack_id: "pk_dev", name: "PASSING QA", emoji: "🧪", bg: "#F3E8FF", category: "Dev" },
    { id: "stk_d4", pack_id: "pk_dev", name: "BUILD OK", emoji: "🟢", bg: "#DCFCE7", category: "Dev" },
    { id: "stk_d5", pack_id: "pk_dev", name: "MERGE PR", emoji: "🔀", bg: "#E0E7FF", category: "Dev" },
    { id: "stk_d6", pack_id: "pk_dev", name: "DEPLOYED!", emoji: "🚀", bg: "#FEF3C7", category: "Dev" }
  ]
};

export { hydrateAdminPanelsCache };

let ADMIN_CACHE_ROOM = null;
let ADMIN_STATS_CACHE = null;
let AUDIT_LOGS_CACHE = null;
let USERS_CACHE = null;
let INVITES_CACHE = null;
let ACCESS_REQ_CACHE = null;
let DIVISIONS_CACHE = null;
let STICKERS_CACHE = DEFAULT_STICKERS_DATA;
let RECOVERY_KEY_CACHE = "";
let ROOM_INVITE_CODE_CACHE = "";

let adminAccessPrefetchAt = 0;
let adminOverviewPrefetchAt = 0;

function ensureAdminCacheRoom() {
  const rid = getActiveRoomSlug();
  if (ADMIN_CACHE_ROOM === rid) return rid;
  ADMIN_CACHE_ROOM = rid;
  adminAccessPrefetchAt = 0;
  adminOverviewPrefetchAt = 0;
  ADMIN_STATS_CACHE = ADMIN_PANELS_CACHE_BOX.stats;
  AUDIT_LOGS_CACHE = ADMIN_PANELS_CACHE_BOX.auditLogs;
  USERS_CACHE = ADMIN_PANELS_CACHE_BOX.users;
  INVITES_CACHE = ADMIN_PANELS_CACHE_BOX.invites;
  ACCESS_REQ_CACHE = ADMIN_PANELS_CACHE_BOX.accessReqs;
  DIVISIONS_CACHE = ADMIN_PANELS_CACHE_BOX.divisions;
  STICKERS_CACHE = ADMIN_PANELS_CACHE_BOX.stickers || DEFAULT_STICKERS_DATA;
  RECOVERY_KEY_CACHE = ADMIN_PANELS_CACHE_BOX.recoveryKey || "";
  ROOM_INVITE_CODE_CACHE = "";
  try {
    if (!ADMIN_STATS_CACHE) {
      const sStats = localStorage.getItem(roomStorageKey("circle_admin_stats", rid));
      if (sStats) ADMIN_STATS_CACHE = JSON.parse(sStats);
    }
    if (!AUDIT_LOGS_CACHE) {
      const sAudit = localStorage.getItem(roomStorageKey("circle_admin_audit", rid));
      if (sAudit) AUDIT_LOGS_CACHE = JSON.parse(sAudit);
    }
    if (!USERS_CACHE) {
      const sUsers = localStorage.getItem(roomStorageKey("circle_admin_users", rid));
      if (sUsers) USERS_CACHE = JSON.parse(sUsers);
    }
    if (!INVITES_CACHE) {
      const sInvites = localStorage.getItem(roomStorageKey("circle_admin_invites", rid));
      if (sInvites) INVITES_CACHE = JSON.parse(sInvites);
    }
    if (!ACCESS_REQ_CACHE) {
      const sAccess = localStorage.getItem(roomStorageKey("circle_admin_access_reqs", rid));
      if (sAccess) ACCESS_REQ_CACHE = JSON.parse(sAccess);
    }
    if (!DIVISIONS_CACHE) {
      const sDivs = localStorage.getItem(roomStorageKey("circle_admin_divisions", rid));
      if (sDivs) DIVISIONS_CACHE = JSON.parse(sDivs);
    }
    if (!RECOVERY_KEY_CACHE) {
      const sRec = localStorage.getItem(roomStorageKey("circle_admin_recovery_key", rid));
      if (sRec) RECOVERY_KEY_CACHE = sRec;
    }
    const sRoomInvite = localStorage.getItem(roomStorageKey("circle_admin_room_invite_code", rid));
    if (sRoomInvite) ROOM_INVITE_CODE_CACHE = sRoomInvite;
    if (STICKERS_CACHE === DEFAULT_STICKERS_DATA) {
      const sStickers = localStorage.getItem(roomStorageKey("circle_admin_stickers_data", rid));
      if (sStickers) {
        const parsedStickers = JSON.parse(sStickers);
        if (parsedStickers && Array.isArray(parsedStickers.packs)) STICKERS_CACHE = parsedStickers;
      }
    }
  } catch (e) {
    console.warn("Failed to load admin cache", e);
  }
  return rid;
}

ensureAdminCacheRoom();

export function prefetchAdminOverviewData() {
  const rid = ensureAdminCacheRoom();
  const now = Date.now();
  if (now - adminOverviewPrefetchAt < 8000) return;
  adminOverviewPrefetchAt = now;
  Promise.allSettled([
    api.get("/admin/stats").then((r) => {
      if (r.data && getActiveRoomSlug() === rid) {
        ADMIN_STATS_CACHE = r.data;
        try { localStorage.setItem(roomStorageKey("circle_admin_stats", rid), JSON.stringify(r.data)); } catch {}
      }
    }),
    api.get("/admin/audit").then((r) => {
      if (Array.isArray(r.data) && getActiveRoomSlug() === rid) {
        AUDIT_LOGS_CACHE = r.data;
        try { localStorage.setItem(roomStorageKey("circle_admin_audit", rid), JSON.stringify(r.data)); } catch {}
      }
    }),
  ]);
}

export function prefetchAdminAccessData(isTopAdmin = false) {
  const rid = ensureAdminCacheRoom();
  const now = Date.now();
  if (now - adminAccessPrefetchAt < 8000) return;
  adminAccessPrefetchAt = now;
  const tasks = [
    api.get("/admin/users").then((r) => {
      if (Array.isArray(r.data) && getActiveRoomSlug() === rid) {
        USERS_CACHE = r.data;
        try { localStorage.setItem(roomStorageKey("circle_admin_users", rid), JSON.stringify(r.data)); } catch {}
      }
    }),
    api.get("/admin/invitations").then((r) => {
      if (Array.isArray(r.data) && getActiveRoomSlug() === rid) {
        INVITES_CACHE = r.data;
        try { localStorage.setItem(roomStorageKey("circle_admin_invites", rid), JSON.stringify(r.data)); } catch {}
      }
    }),
    api.get("/admin/access-requests").then((r) => {
      if (Array.isArray(r.data) && getActiveRoomSlug() === rid) {
        ACCESS_REQ_CACHE = r.data;
        try { localStorage.setItem(roomStorageKey("circle_admin_access_reqs", rid), JSON.stringify(r.data)); } catch {}
      }
    }),
    api.get("/admin/room-invite-code").then((r) => {
      if (r.data?.invite_code && getActiveRoomSlug() === rid) {
        ROOM_INVITE_CODE_CACHE = r.data.invite_code;
        try { localStorage.setItem(roomStorageKey("circle_admin_room_invite_code", rid), r.data.invite_code); } catch {}
      }
    }),
  ];
  if (isTopAdmin) {
    tasks.push(
      api.get("/admin/recovery-key").then((r) => {
        if (r.data?.recovery_key && getActiveRoomSlug() === rid) {
          RECOVERY_KEY_CACHE = r.data.recovery_key;
          try { localStorage.setItem(roomStorageKey("circle_admin_recovery_key", rid), r.data.recovery_key); } catch {}
        }
      })
    );
  }
  Promise.allSettled(tasks);
}

export function AdminOverview() {
  const { userMap, users: appUsers, tasks: appTasks, ws, currentRoomSlug, t: tr } = useApp();
  const rid = currentRoomSlug || ensureAdminCacheRoom();
  const isDefaultRoom = rid === DEFAULT_ROOM_SLUG;
  const [s, setS] = useState(() => {
    ensureAdminCacheRoom();
    if (ADMIN_STATS_CACHE) return ADMIN_STATS_CACHE;
    if (Array.isArray(appUsers) && appUsers.length > 0) {
      const nowMs = Date.now();
      const activeTasks = Array.isArray(appTasks) ? appTasks.filter((t) => !t?.archived && t?.status !== "done") : [];
      const divCount = Array.isArray(ws?.divisions) ? ws.divisions.length : 0;
      return {
        total_employees: appUsers.length,
        active_employees: appUsers.filter((u) => u?.status === "active").length,
        pending_employees: appUsers.filter((u) => u?.status === "pending").length,
        departments: divCount,
        groups: divCount,
        active_projects: 0,
        open_tasks: activeTasks.length,
        overdue_tasks: activeTasks.filter((t) => t?.deadline && new Date(t.deadline).getTime() < nowMs).length,
      };
    }
    return isDefaultRoom ? INITIAL_ADMIN_STATS : EMPTY_ADMIN_STATS;
  });
  const [logs, setLogs] = useState(() => {
    ensureAdminCacheRoom();
    if (Array.isArray(AUDIT_LOGS_CACHE)) return AUDIT_LOGS_CACHE;
    return isDefaultRoom ? INITIAL_AUDIT_LOGS : [];
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const activeSlug = ensureAdminCacheRoom();
    api.get("/admin/stats").then((r) => { 
      if (r.data && getActiveRoomSlug() === activeSlug) { 
        ADMIN_STATS_CACHE = r.data; 
        setS(r.data); 
        try { localStorage.setItem(roomStorageKey("circle_admin_stats", activeSlug), JSON.stringify(r.data)); } catch {}
      } 
    }).catch(() => {});
    api.get("/admin/audit").then((r) => { 
      if (Array.isArray(r.data) && getActiveRoomSlug() === activeSlug) { 
        AUDIT_LOGS_CACHE = r.data; 
        setLogs(r.data); 
        try { localStorage.setItem(roomStorageKey("circle_admin_audit", activeSlug), JSON.stringify(r.data)); } catch {}
      } 
    }).catch(() => {}).finally(() => setLoading(false));
  }, [rid]);

  const stats = s ? [
    [tr("admin_stat_total_emp", "Total Employee"), s.total_employees],
    [tr("admin_stat_active", "Aktif"), s.active_employees],
    [tr("admin_stat_pending", "Menunggu Approval"), s.pending_employees],
    [tr("admin_stat_divisions", "Divisi"), s.departments],
    [tr("admin_stat_groups", "Grup"), s.groups],
    [tr("admin_stat_projects", "Proyek Aktif"), s.active_projects],
    [tr("admin_stat_open_tasks", "Tugas Terbuka"), s.open_tasks],
    [tr("admin_stat_overdue", "Tugas Overdue"), s.overdue_tasks]
  ] : [];

  return (
    <div className="space-y-5 animate-crossfade">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="admin-stats">
        {stats.map(([l, v], i) => (
          <div
            key={l}
            className={`rounded-2xl sm:rounded-3xl p-3.5 sm:p-4 transition-all duration-200 hover:shadow-sm ${
              ["bg-soft-red", "bg-soft-blue", "bg-soft-yellow", "bg-soft-purple", "bg-soft-green"][i % 5]
            }`}
          >
            <p className="text-xs font-semibold text-sub">{l}</p>
            <p className="mt-2 text-3xl font-bold text-ink">{v}</p>
          </div>
        ))}
      </div>

      <Card title={tr("admin_audit_title", "Aktivitas Workspace Terbaru")} testid="audit-log">
        <ul className="max-h-96 space-y-2 overflow-y-auto px-2 py-1 -mx-1">
          {logs.map((l) => {
            const displayActor = resolveActorName(l.actor_id, l.actor_name, userMap);
            const displayAction = humanizeLogAction(l.action, userMap);
            return (
              <li key={l.id} className="flex items-start gap-3 text-sm py-2.5 border-b border-slate-100 dark:border-slate-800/60 last:border-0">
                <div className="mt-0.5 shrink-0 pl-0.5">
                  <Avatar user={userMap[l.actor_id] || { name: displayActor }} size={24} showStatus={false} />
                </div>
                <div className="min-w-0 flex-1 leading-relaxed break-words">
                  <span className="font-bold text-ink mr-1.5">{displayActor}</span>
                  <span className="text-sub">{displayAction}</span>
                </div>
                <span className="ml-auto text-[11px] text-sub shrink-0 whitespace-nowrap pt-0.5 tabular-nums">{rel(l.created_at)}</span>
              </li>
            );
          })}
          {!logs.length && <li className="text-sm text-sub">{tr("admin_audit_empty", "Belum ada aktivitas workspace.")}</li>}
        </ul>
      </Card>
    </div>
  );
}

export function PeopleAccess() {
  const { me, ws, users: appUsers, setSession, reloadWs, reloadUsers, subscribe, currentRoomSlug, t: tr } = useApp();
  const rid = currentRoomSlug || ensureAdminCacheRoom();
  const [users, setUsers] = useState(() => (Array.isArray(appUsers) && appUsers.length > 0 ? appUsers : USERS_CACHE || []));
  const [invites, setInvites] = useState(() => INVITES_CACHE || []);
  const [accessRequests, setAccessRequests] = useState(() => ACCESS_REQ_CACHE || []);
  const [loading, setLoading] = useState(false);
  const [reqFilter, setReqFilter] = useState("pending");
  const [featureAccessFilter, setFeatureAccessFilter] = useState("all");
  const [featureAccessSearch, setFeatureAccessSearch] = useState("");
  const [inv, setInv] = useState({ email: "", role: "employee" });
  const formatDomains = (raw) => {
    if (Array.isArray(raw) && raw.length > 0) return raw.join(", ");
    if (typeof raw === "string" && raw.trim()) return raw;
    return rid === DEFAULT_ROOM_SLUG ? "asliri.id" : "";
  };
  const [domains, setDomains] = useState(formatDomains(ws?.allowed_domains));
  useEffect(() => {
    setDomains(formatDomains(ws?.allowed_domains));
  }, [ws?.allowed_domains, rid]);
  const [busyAction, setBusyAction] = useState(null);
  const [deleteTargetUser, setDeleteTargetUser] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Admin Reset Password modal & Recovery Key state
  const [resetPwUser, setResetPwUser] = useState(null);
  const [resetPwValue, setResetPwValue] = useState("");
  const [showResetPw, setShowResetPw] = useState(false);
  const [busyResetPw, setBusyResetPw] = useState(false);
  const [recoveryKey, setRecoveryKey] = useState(() => RECOVERY_KEY_CACHE || "");
  const [showRecoveryKey, setShowRecoveryKey] = useState(false);
  const [copiedRecoveryKey, setCopiedRecoveryKey] = useState(false);
  const [busyRecoveryKey, setBusyRecoveryKey] = useState(false);

  const [roomInviteCode, setRoomInviteCode] = useState(() => ROOM_INVITE_CODE_CACHE || "");
  const [copiedInviteCode, setCopiedInviteCode] = useState(false);
  const [busyRegenInviteCode, setBusyRegenInviteCode] = useState(false);
  const [editingInviteCode, setEditingInviteCode] = useState(false);
  const [customInviteInput, setCustomInviteInput] = useState("");
  const [busySaveInviteCode, setBusySaveInviteCode] = useState(false);

  const isTopAdmin = me?.role === "super_admin" || me?.role === "workspace_admin";

  const handleDeleteClick = (userToDelete) => {
    if (userToDelete.user_id === me?.user_id) {
      toast.error(tr("admin_err_delete_self", "Anda tidak dapat menghapus akun Anda sendiri yang sedang aktif."));
      return;
    }
    setDeleteTargetUser(userToDelete);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTargetUser) return;
    setIsDeleting(true);
    try {
      const res = await api.delete(`/admin/users/${deleteTargetUser.user_id}`);
      const selfIsApprover =
        isTopAdmin ||
        (me?.role === "department_manager" &&
          (me?.department === deleteTargetUser.department || me?.department === "General"));
      if (res.data?.pending_approval) {
        if (!selfIsApprover) {
          toast.success(res.data.detail || `${tr("admin_msg_delete_pending", "Permohonan hapus diajukan ke Manajer Divisi:")} ${deleteTargetUser.name}`);
        }
      } else {
        toast.success(res.data?.message || `${tr("admin_msg_delete_ok", "Employee berhasil dihapus:")} ${deleteTargetUser.name}`);
      }
      setDeleteTargetUser(null);
      load();
      reloadUsers();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setIsDeleting(false);
    }
  };

  const sortUsersAlpha = (list) =>
    Array.isArray(list)
      ? [...list].sort((a, b) =>
          String(a?.name || a?.email || "")
            .trim()
            .localeCompare(String(b?.name || b?.email || "").trim(), "id", { sensitivity: "base" })
        )
      : [];

  useEffect(() => {
    if (Array.isArray(appUsers) && appUsers.length > 0) {
      const sorted = sortUsersAlpha(appUsers);
      USERS_CACHE = sorted;
      setUsers(sorted);
    }
  }, [appUsers]);

  const load = () => {
    const activeSlug = ensureAdminCacheRoom();
    api.get("/admin/users").then((r) => { 
      if (getActiveRoomSlug() !== activeSlug) return;
      const sorted = sortUsersAlpha(r.data);
      USERS_CACHE = sorted; 
      setUsers(sorted); 
      try { localStorage.setItem(roomStorageKey("circle_admin_users", activeSlug), JSON.stringify(sorted)); } catch {}
    }).catch(() => {});
    api.get("/admin/invitations").then((r) => { 
      if (getActiveRoomSlug() !== activeSlug) return;
      INVITES_CACHE = r.data; 
      setInvites(r.data); 
      try { localStorage.setItem(roomStorageKey("circle_admin_invites", activeSlug), JSON.stringify(r.data)); } catch {}
    }).catch(() => {});
    api.get("/admin/access-requests").then((r) => { 
      if (getActiveRoomSlug() !== activeSlug) return;
      ACCESS_REQ_CACHE = r.data; 
      setAccessRequests(r.data); 
      try { localStorage.setItem(roomStorageKey("circle_admin_access_reqs", activeSlug), JSON.stringify(r.data)); } catch {}
    }).catch(() => {}).finally(() => setLoading(false));
    api.get("/admin/room-invite-code").then((r) => {
      if (r.data?.invite_code && getActiveRoomSlug() === activeSlug) {
        ROOM_INVITE_CODE_CACHE = r.data.invite_code;
        try { localStorage.setItem(roomStorageKey("circle_admin_room_invite_code", activeSlug), r.data.invite_code); } catch {}
        setRoomInviteCode(r.data.invite_code);
      }
    }).catch(() => {});
    if (isTopAdmin) {
      api.get("/admin/recovery-key").then((r) => {
        if (r.data?.recovery_key && getActiveRoomSlug() === activeSlug) {
          RECOVERY_KEY_CACHE = r.data.recovery_key;
          try { localStorage.setItem(roomStorageKey("circle_admin_recovery_key", activeSlug), r.data.recovery_key); } catch {}
          setRecoveryKey(r.data.recovery_key);
        }
      }).catch(() => {});
    }
  };

  useEffect(() => {
    load();
  }, [rid]);

  useEffect(() => {
    return subscribe((e) => {
      if (e.type === "access_requests:changed" || e.type === "users:changed") {
        load();
      }
    });
  }, [subscribe]);

  const upd = async (uid, body, customMsg = tr("admin_msg_user_updated", "Data anggota diperbarui")) => {
    setUsers((prev) =>
      prev.map((u) => (u && u.user_id === uid ? { ...u, ...body } : u))
    );
    if (uid === me?.user_id && typeof setSession === "function") {
      setSession((prev) =>
        prev?.user ? { ...prev, user: { ...prev.user, ...body } } : prev
      );
    }
    const ok = await run(() => api.patch(`/admin/users/${uid}`, body), customMsg);
    load();
    reloadUsers();
    return ok;
  };

  const approveRequest = async (id, role, department, reqType) => {
    setBusyAction(id);
    try {
      await api.post(
        `/admin/access-requests/${id}/approve`,
        reqType === "password_reset" || reqType === "delete_user" ? {} : { role, department }
      );
      toast.success(
        reqType === "password_reset"
          ? tr("admin_msg_req_pw_approved", "Permintaan reset password di-approve! Password baru sekarang aktif.")
          : reqType === "delete_user"
          ? tr("admin_msg_req_del_approved", "Permohonan hapus employee di-approve.")
          : tr("admin_msg_req_access_approved", "Permintaan akses berhasil di-approve! Akun sekarang aktif.")
      );
      load();
      reloadUsers();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusyAction(null);
    }
  };

  const rejectRequest = async (id) => {
    setBusyAction(id);
    try {
      await api.post(`/admin/access-requests/${id}/reject`);
      toast.info(tr("admin_msg_req_rejected", "Permintaan telah ditolak."));
      load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusyAction(null);
    }
  };

  const openResetPwModal = (targetUser) => {
    setResetPwUser(targetUser);
    setResetPwValue("");
    setShowResetPw(true);
  };

  const generateRandomPassword = () => {
    const num = Math.floor(1000 + Math.random() * 9000);
    setResetPwValue(`AsliRi#${num}`);
    setShowResetPw(true);
  };

  const handleConfirmResetPw = async (e) => {
    if (e) e.preventDefault();
    if (!resetPwUser) return;
    if (!resetPwValue || resetPwValue.length < 6) {
      return toast.error(tr("admin_err_pw_min6", "Password baru minimal 6 karakter."));
    }
    setBusyResetPw(true);
    try {
      const { data } = await api.post(`/admin/users/${resetPwUser.user_id}/reset-password`, {
        new_password: resetPwValue
      });
      toast.success(data?.detail || `${tr("admin_msg_pw_reset_ok", "Password berhasil direset untuk")} ${resetPwUser.name}`);
      setResetPwUser(null);
      setResetPwValue("");
      load();
      reloadUsers();
    } catch (err) {
      toast.error(errMsg(err, tr("admin_err_pw_reset", "Gagal mereset password")));
    } finally {
      setBusyResetPw(false);
    }
  };

  const handleCopyRecoveryKey = async () => {
    if (!recoveryKey) return;
    try {
      await navigator.clipboard.writeText(recoveryKey);
      setCopiedRecoveryKey(true);
      toast.success(tr("admin_msg_rec_key_copied", "Kode Pemulihan Workspace disalin!"));
      setTimeout(() => setCopiedRecoveryKey(false), 2000);
    } catch {
      toast.info(`${tr("admin_msg_rec_key_info", "Kode Pemulihan:")} ${recoveryKey}`);
    }
  };

  const handleRegenerateRecoveryKey = async () => {
    setBusyRecoveryKey(true);
    try {
      const { data } = await api.post("/admin/recovery-key/regenerate");
      if (data?.recovery_key) setRecoveryKey(data.recovery_key);
      setShowRecoveryKey(true);
      toast.success(data?.detail || tr("admin_msg_rec_key_regen", "Kode Pemulihan baru berhasil dibuat!"));
    } catch (err) {
      toast.error(errMsg(err, tr("admin_err_rec_key_regen", "Gagal membuat ulang kode pemulihan")));
    } finally {
      setBusyRecoveryKey(false);
    }
  };

  const pendingCount = accessRequests.filter((r) => r.status === "pending").length;
  const filteredRequests = accessRequests.filter((r) => {
    if (reqFilter === "pending") return r.status === "pending";
    if (reqFilter === "approved") return r.status === "approved";
    if (reqFilter === "rejected") return r.status === "rejected";
    return true;
  });

  return (
    <div className="space-y-5 animate-crossfade">
      {/* 1. Access Requests & Password Resets from "Circle" Assistant */}
      <Card title={tr("admin_req_title", "Permintaan Akses & Reset Password")} testid="access-requests-card">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
            <p className="text-xs text-sub leading-relaxed max-w-md">
              {tr("admin_req_desc", "Permintaan akses masuk employee baru dan permohonan reset lupa password diteruskan melalui Asisten \"Asli\" berupa Approval Card.")}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setReqFilter("all")}
                className={`h-10 rounded-2xl px-4 text-sm font-semibold transition-colors cursor-pointer ${
                  reqFilter === "all" ? "bg-brand text-white shadow-xs" : "bg-surface2 text-ink hover:bg-surface2/70"
                }`}
              >
                {tr("admin_filter_all", "Semua")} · {accessRequests.length}
              </button>
              <button
                type="button"
                onClick={() => setReqFilter("pending")}
                className={`h-10 rounded-2xl px-4 text-sm font-semibold transition-colors cursor-pointer ${
                  reqFilter === "pending" ? "bg-amber-500 text-white shadow-xs" : "bg-surface2 text-ink hover:bg-surface2/70"
                }`}
              >
                {tr("admin_filter_pending", "Menunggu")} · {pendingCount}
              </button>
              <button
                type="button"
                onClick={() => setReqFilter("approved")}
                className={`h-10 rounded-2xl px-4 text-sm font-semibold transition-colors cursor-pointer ${
                  reqFilter === "approved" ? "bg-emerald-600 text-white shadow-xs" : "bg-surface2 text-ink hover:bg-surface2/70"
                }`}
              >
                {tr("admin_filter_approved", "Approved")}
              </button>
              <button
                type="button"
                onClick={() => setReqFilter("rejected")}
                className={`h-10 rounded-2xl px-4 text-sm font-semibold transition-colors cursor-pointer ${
                  reqFilter === "rejected" ? "bg-rose-500 text-white shadow-xs" : "bg-surface2 text-ink hover:bg-surface2/70"
                }`}
              >
                {tr("admin_filter_rejected", "Ditolak")}
              </button>
            </div>
          </div>

          {filteredRequests.length === 0 ? (
            <div className="py-6 text-center text-xs text-sub">
              {reqFilter === "pending"
                ? tr("admin_req_empty_pending", "Tidak ada permintaan akses yang sedang menunggu approval.")
                : tr("admin_req_empty_all", "Belum ada riwayat permohonan akses masuk.")}
            </div>
          ) : (
            <div className="divide-y">
              {filteredRequests.map((r) => {
                const isPending = r.status === "pending";
                const isApproved = r.status === "approved";
                const isRejected = r.status === "rejected";
                return (
                  <div key={r.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs" data-testid={`req-row-${r.id}`}>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-ink">{r.name}</span>
                        {r.type === "password_reset" && (
                          <span className="rounded-full bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 px-2 py-0.5 text-[10px] font-bold">
                            🔑 {tr("admin_req_badge_pw_reset", "Reset Password")}
                          </span>
                        )}
                        {r.type === "delete_user" && (
                          <span className="rounded-full bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 px-2 py-0.5 text-[10px] font-bold">
                            {tr("admin_req_badge_delete_user", "Hapus Akun")}
                          </span>
                        )}
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isApproved
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : isRejected
                            ? "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                            : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                        }`}>
                          {isApproved
                            ? tr("admin_filter_approved", "Approved")
                            : isRejected
                            ? tr("admin_filter_rejected", "Ditolak")
                            : tr("admin_filter_pending", "Menunggu")}
                        </span>
                      </div>
                      <p className="text-sub truncate">{r.email}</p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-sub pt-0.5">
                        <span className="font-medium text-ink">{tr("admin_label_division", "Divisi:")} <b className="text-brand">{r.department}</b></span>
                        <span>·</span>
                        <span>{tr("admin_label_job_title", "Jabatan:")} {r.job_title}</span>
                        {r.note && r.note !== "-" && (
                          <>
                            <span>·</span>
                            <span className="italic truncate max-w-xs">"{r.note}"</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
                      {isPending ? (
                        <>
                          <button
                            disabled={busyAction === r.id}
                            onClick={() => approveRequest(r.id, "employee", r.department, r.type)}
                            className={`rounded-full px-3 py-1.5 font-bold text-white shadow-2xs transition-colors disabled:opacity-50 ${
                              r.type === "password_reset" ? "bg-indigo-600 hover:bg-indigo-700" : "bg-emerald-600 hover:bg-emerald-700"
                            }`}
                            data-testid={`admin-approve-req-${r.id}`}
                          >
                            {r.type === "password_reset" ? tr("admin_btn_approve_reset", "Approve Reset") : tr("admin_btn_approve", "Approve")}
                          </button>
                          <button
                            disabled={busyAction === r.id}
                            onClick={() => rejectRequest(r.id)}
                            className="rounded-full border border-rose-300 bg-rose-50 px-3 py-1.5 font-bold text-rose-700 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300 transition-colors disabled:opacity-50"
                            data-testid={`admin-reject-req-${r.id}`}
                          >
                            {tr("admin_btn_reject", "Tolak")}
                          </button>
                        </>
                      ) : (
                        <div className="text-[11px] text-sub text-right">
                          {isApproved
                            ? `${tr("admin_approved_by", "Approved oleh")} ${r.approved_by || tr("admin_role_admin", "Admin")}`
                            : `${tr("admin_rejected_by", "Ditolak oleh")} ${r.rejected_by || tr("admin_role_admin", "Admin")}`}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>

      <Card title={tr("admin_access_card_title", "Akses Masuk Workspace")} testid="access-settings">
        <label className="block text-xs font-semibold text-sub">
          {tr("admin_allowed_domains_label", "Domain email perusahaan (otomatis masuk tanpa approval, pisahkan dengan koma)")}
          <input
            value={domains}
            onChange={(e) => setDomains(e.target.value)}
            placeholder={
              rid === DEFAULT_ROOM_SLUG
                ? tr("admin_domains_ph_default", "Contoh: asliri.id, company.co.id")
                : tr("admin_domains_ph_custom", "Contoh: perusahaananda.com")
            }
            className={`${inp} mt-1 w-full`}
            data-testid="allowed-domains-input"
          />
        </label>
        <label className="mt-3 flex items-center justify-between text-sm">{tr("admin_auto_join_label", "Akun dengan domain perusahaan otomatis bergabung")}<Switch checked={ws.auto_join_domain !== false} onCheckedChange={(v) => run(() => api.patch("/workspace", { auto_join_domain: v })).then(reloadWs)} data-testid="auto-join-switch" /></label>
        <label className="mt-3 flex items-center justify-between text-sm">{tr("admin_require_approval_label", "Akun di luar domain masuk antrean approval")}<Switch checked={ws.require_approval !== false} onCheckedChange={(v) => run(() => api.patch("/workspace", { require_approval: v })).then(reloadWs)} data-testid="require-approval-switch" /></label>
        <button type="button" onClick={() => run(() => api.patch("/workspace", { allowed_domains: String(domains || "").split(",").map((x) => x.trim().replace(/^@/, "")).filter(Boolean) }), tr("admin_msg_domains_saved", "Domain berhasil disimpan!")).then(reloadWs)} className="btn-accent mt-3 h-10 px-4 text-sm font-semibold" data-testid="save-domains-btn">{tr("admin_btn_save_domains", "Simpan Domain")}</button>
      </Card>

      <Card title={tr("admin_invite_card_title", "Undang Anggota Baru")} testid="invite-card">
        <div className="mb-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-surface2/50 p-3.5 sm:p-4 space-y-2.5" data-testid="room-unique-invite-box">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-ink">{tr("admin_invite_code_title", "Kode Undangan Unik Room")}</p>
                <p className="text-[11px] text-sub">
                  {tr("admin_invite_code_desc", "Bagikan kode ini ke rekan tim yang belum memiliki workspace (1 akun Google hanya untuk 1 workspace).")}
                </p>
              </div>
              <div className="font-sans text-base font-extrabold tracking-wide text-brand tabular-nums sm:text-right" data-testid="room-invite-code-value">
                {roomInviteCode || <span className="inline-block h-5 w-28 animate-pulse rounded-md bg-slate-200 dark:bg-slate-700 align-middle" />}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!roomInviteCode}
                onClick={async () => {
                  if (!roomInviteCode) return;
                  try {
                    await navigator.clipboard.writeText(roomInviteCode);
                    setCopiedInviteCode(true);
                    setTimeout(() => setCopiedInviteCode(false), 1800);
                    toast.success(tr("admin_msg_invite_code_copied", "Kode undangan room berhasil disalin!"));
                  } catch {}
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface2 transition-colors cursor-pointer disabled:opacity-50"
                data-testid="copy-room-invite-code-btn"
              >
                {copiedInviteCode ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                <span>{copiedInviteCode ? tr("admin_btn_code_copied", "Kode Disalin") : tr("admin_btn_copy_code", "Salin Kode")}</span>
              </button>
              {isTopAdmin && (
                <>
                  <button
                    type="button"
                    disabled={!roomInviteCode}
                    onClick={() => {
                      setCustomInviteInput(roomInviteCode);
                      setEditingInviteCode((v) => !v);
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface2 transition-colors cursor-pointer disabled:opacity-50"
                    data-testid="custom-room-invite-code-btn"
                  >
                    <Pencil size={12} />
                    <span>{tr("admin_btn_custom_code", "Custom Kode")}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyRegenInviteCode}
                    onClick={async () => {
                      setBusyRegenInviteCode(true);
                      try {
                        const r = await api.post("/admin/room-invite-code/regenerate");
                        if (r.data?.invite_code) {
                          ROOM_INVITE_CODE_CACHE = r.data.invite_code;
                          try { localStorage.setItem(roomStorageKey("circle_admin_room_invite_code"), r.data.invite_code); } catch {}
                          setRoomInviteCode(r.data.invite_code);
                          setEditingInviteCode(false);
                          toast.success(`${tr("admin_msg_invite_code_regen", "Kode undangan unik diperbarui:")} ${r.data.invite_code}`);
                        }
                      } catch (err) {
                        toast.error(errMsg(err, tr("admin_err_invite_code_regen", "Gagal memperbarui kode undangan room")));
                      } finally {
                        setBusyRegenInviteCode(false);
                      }
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-sub hover:text-ink transition-colors cursor-pointer disabled:opacity-50"
                    data-testid="regen-room-invite-code-btn"
                  >
                    <RefreshCw size={12} className={busyRegenInviteCode ? "animate-spin" : ""} />
                    <span>{tr("admin_btn_regen_code", "Acak Kode")}</span>
                  </button>
                </>
              )}
            </div>
            {editingInviteCode && isTopAdmin && (() => {
              const trimmed = String(customInviteInput || "").trim();
              const hasMinLen = trimmed.length >= 9 && !/\s/.test(trimmed);
              const hasDigit = /[0-9]/.test(trimmed);
              const hasSymbol = /[^A-Za-z0-9\s]/.test(trimmed);
              const isValidCode = hasMinLen && hasDigit && hasSymbol;
              return (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!isValidCode) return;
                    setBusySaveInviteCode(true);
                    try {
                        const r = await api.put("/admin/room-invite-code", { invite_code: trimmed });
                        if (r.data?.invite_code) {
                          ROOM_INVITE_CODE_CACHE = r.data.invite_code;
                          try { localStorage.setItem(roomStorageKey("circle_admin_room_invite_code"), r.data.invite_code); } catch {}
                          setRoomInviteCode(r.data.invite_code);
                          setEditingInviteCode(false);
                          toast.success(`${tr("admin_msg_invite_code_saved", "Kode undangan custom disimpan:")} ${r.data.invite_code}`);
                        }
                    } catch (err) {
                      toast.error(errMsg(err, tr("admin_err_invite_code_save", "Gagal menyimpan kode undangan custom")));
                    } finally {
                      setBusySaveInviteCode(false);
                    }
                  }}
                  className="pt-2.5 border-t border-slate-200/80 dark:border-slate-700/80 space-y-2.5"
                  data-testid="custom-room-invite-form"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={customInviteInput}
                      onChange={(e) => setCustomInviteInput(e.target.value.replace(/\s+/g, "").toUpperCase())}
                      placeholder={tr("admin_custom_invite_ph", "Contoh: ASLI-TIM#2026")}
                      maxLength={32}
                      className={`${inp} h-9 flex-1 min-w-[200px] font-sans font-bold uppercase tracking-wide placeholder:normal-case placeholder:font-normal placeholder:tracking-normal text-xs tabular-nums`}
                      data-testid="custom-room-invite-input"
                    />
                    <button
                      type="submit"
                      disabled={!isValidCode || busySaveInviteCode}
                      className="btn-accent h-9 px-3.5 text-xs font-bold disabled:opacity-50"
                      data-testid="save-custom-invite-code-btn"
                    >
                      {busySaveInviteCode ? tr("common_saving", "Menyimpan...") : tr("admin_btn_save_code", "Simpan Kode")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingInviteCode(false)}
                      className="inline-flex h-9 items-center rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
                    >
                      {tr("common_cancel", "Batal")}
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-medium">
                    <span className={hasMinLen ? "text-emerald-600 font-semibold" : "text-sub"}>
                      {hasMinLen ? "✓" : "•"} {tr("admin_invite_rule_len", "Minimal 9 karakter (tanpa spasi)")}
                    </span>
                    <span className={hasDigit ? "text-emerald-600 font-semibold" : "text-sub"}>
                      {hasDigit ? "✓" : "•"} {tr("admin_invite_rule_digit", "Wajib ada angka (0-9)")}
                    </span>
                    <span className={hasSymbol ? "text-emerald-600 font-semibold" : "text-sub"}>
                      {hasSymbol ? "✓" : "•"} {tr("admin_invite_rule_symbol", "Wajib ada simbol (-, #, @, !, _)")}
                    </span>
                  </div>
                </form>
              );
            })()}
          </div>
        <p className="mb-2 text-xs font-semibold text-sub">{tr("admin_invite_google_label", "Undang langsung via Email Google")}</p>
        <div className="flex flex-wrap gap-2"><input value={inv.email} onChange={(e) => setInv({ ...inv, email: e.target.value })} placeholder={tr("admin_invite_email_ph", "nama@perusahaan.com")} className={`${inp} min-w-[200px] flex-1`} data-testid="invite-email-input" />
          <AppSelect value={inv.role} onChange={(e) => setInv({ ...inv, role: e.target.value })} className={`${inp} font-medium`} data-testid="invite-role-select">{ROLE_OPTIONS.filter(([k]) => k !== "super_admin" || me?.role === "super_admin").map(([k, l]) => <option key={k} value={k}>{l}</option>)}</AppSelect>
          <button onClick={() => run(() => api.post("/admin/invitations", inv), tr("admin_msg_invite_sent", "Undangan tersimpan — rekan tim dapat langsung masuk dengan Google")).then((ok) => { if (ok) { setInv({ email: "", role: "employee" }); load(); } })} className="btn-accent h-10 px-4 text-sm font-semibold" data-testid="invite-submit-btn">{tr("admin_btn_invite", "Undang")}</button></div>
        <ul className="mt-3 space-y-1">{invites.map((i) => <li key={i.id} className="flex items-center gap-2 text-sm"><span className="flex-1">{i.email}</span><span className="text-xs text-sub">{i.used ? tr("admin_invite_used", "bergabung") : tr("admin_invite_waiting", "menunggu")}</span><button onClick={() => run(() => api.delete(`/admin/invitations/${i.id}`)).then(load)} className="text-sub" aria-label={tr("admin_aria_delete_invite", "Hapus undangan")}><Trash2 size={14} /></button></li>)}</ul>
      </Card>

      {/* Hak Akses Fitur Khusus: HR & Sales Pipeline */}
      {isTopAdmin && (() => {
        const humanUsers = sortUsersAlpha(
          users.filter(
            (u) => u && !u.is_bot && u.role !== "assistant" && u.user_id !== "user_circle_assistant"
          )
        );
        const hrUsersCount = humanUsers.filter((u) => canAccessHrHub(u)).length;
        const salesUsersCount = humanUsers.filter((u) => canAccessSalesPipeline(u)).length;
        const qNorm = featureAccessSearch.trim().toLowerCase();
        const filteredFeatureUsers = humanUsers.filter((u) => {
          if (featureAccessFilter === "hr" && !canAccessHrHub(u)) return false;
          if (featureAccessFilter === "sales" && !canAccessSalesPipeline(u)) return false;
          if (!qNorm) return true;
          return (
            String(u.name || "").toLowerCase().includes(qNorm) ||
            String(u.department || "").toLowerCase().includes(qNorm) ||
            String(u.job_title || "").toLowerCase().includes(qNorm) ||
            String(u.email || "").toLowerCase().includes(qNorm)
          );
        });

        const personaLabelMap = {
          admin: tr("admin_feat_persona_admin", "Admin"),
          atasan_sales: tr("admin_feat_persona_atasan_sales", "Pimpinan Sales"),
          atasan: tr("admin_feat_persona_atasan", "Pimpinan"),
          sales: tr("admin_feat_persona_sales", "PIC Sales"),
          legal: tr("admin_feat_persona_legal", "Legal"),
          finance: tr("admin_feat_persona_finance", "Finance"),
          none: tr("admin_feat_persona_none", "Nonaktif"),
        };

        const hrModuleOn = ws?.hr_enabled !== false;
        const salesModuleOn = ws?.sales_enabled !== false;
        const toggleWorkspaceModule = async (field, nextVal, label) => {
          if (me?.role !== "super_admin") {
            toast.error(tr("admin_feat_err_super_only", "Hanya Super Admin yang dapat mengubah status modul workspace."));
            return;
          }
          setSession((s) => (s?.workspace ? { ...s, workspace: { ...s.workspace, [field]: Boolean(nextVal) } } : s));
          toast.success(
            nextVal
              ? tr("admin_feat_mod_enabled", `Modul ${label} diaktifkan.`).replace("{label}", label)
              : tr("admin_feat_mod_disabled", `Modul ${label} dinonaktifkan.`).replace("{label}", label)
          );
          try {
            const { data } = await api.patch("/workspace", { [field]: Boolean(nextVal) });
            if (data && typeof data === "object") {
              setSession((s) => (s ? { ...s, workspace: data } : s));
            }
            syncWorkspaceMirror(api, true).catch(() => {});
          } catch (err) {
            setSession((s) => (s?.workspace ? { ...s, workspace: { ...s.workspace, [field]: !nextVal } } : s));
            toast.error(errMsg(err, tr("admin_feat_mod_err", `Gagal mengubah status modul ${label}`).replace("{label}", label)));
          }
        };

        return (
          <Card title={tr("admin_feat_title", "Hak Akses Fitur HR & Sales Pipeline")} testid="feature-access-admin">
            <div className="space-y-4">
              {me?.role === "super_admin" && (
                <div className="grid gap-3 sm:grid-cols-2 rounded-2xl border border-border bg-surface2/50 p-3.5" data-testid="workspace-hr-sales-module-toggles">
                  <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3 cursor-pointer">
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-ink">{tr("admin_feat_mod_hr_title", "Modul HR & Karyawan")}</p>
                      <p className="text-[11px] text-sub mt-0.5">{tr("admin_feat_mod_hr_desc", "Tampilkan menu HR Hub di workspace ini")}</p>
                    </div>
                    <Switch
                      checked={hrModuleOn}
                      onCheckedChange={(v) => toggleWorkspaceModule("hr_enabled", v, tr("admin_feat_mod_hr_short", "HR & Karyawan"))}
                      data-testid="toggle-workspace-hr-enabled"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3 cursor-pointer">
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-ink">{tr("admin_feat_mod_sales_title", "Modul Sales Pipeline")}</p>
                      <p className="text-[11px] text-sub mt-0.5">{tr("admin_feat_mod_sales_desc", "Tampilkan tracker Sales Pipeline & tab Dashboard")}</p>
                    </div>
                    <Switch
                      checked={salesModuleOn}
                      onCheckedChange={(v) => toggleWorkspaceModule("sales_enabled", v, tr("admin_feat_mod_sales_short", "Sales Pipeline"))}
                      data-testid="toggle-workspace-sales-enabled"
                    />
                  </label>
                </div>
              )}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
                <p className="text-xs text-sub leading-relaxed max-w-xl">
                  {tr("admin_feat_desc", "Atur siapa saja yang di-assign untuk mengakses fitur khusus HR & Karyawan dan Sales Pipeline. Anggota baru (termasuk saat onboarding) tidak memiliki akses ke kedua fitur ini sebelum diaktifkan di sini.")}
                </p>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setFeatureAccessFilter("all")}
                    className={`h-8 rounded-xl px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                      featureAccessFilter === "all"
                        ? "bg-brand text-white shadow-2xs"
                        : "bg-surface2 text-sub hover:text-ink"
                    }`}
                    data-testid="feature-access-filter-all"
                  >
                    {tr("admin_feat_filter_all", "Semua")} · {humanUsers.length}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeatureAccessFilter("hr")}
                    className={`h-8 rounded-xl px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                      featureAccessFilter === "hr"
                        ? "bg-indigo-600 text-white shadow-2xs"
                        : "bg-surface2 text-sub hover:text-ink"
                    }`}
                    data-testid="feature-access-filter-hr"
                  >
                    {tr("admin_feat_filter_hr", "Akses HR")} · {hrUsersCount}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeatureAccessFilter("sales")}
                    className={`h-8 rounded-xl px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                      featureAccessFilter === "sales"
                        ? "bg-emerald-600 text-white shadow-2xs"
                        : "bg-surface2 text-sub hover:text-ink"
                    }`}
                    data-testid="feature-access-filter-sales"
                  >
                    {tr("admin_feat_filter_sales", "Akses Sales")} · {salesUsersCount}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="text"
                  value={featureAccessSearch}
                  onChange={(e) => setFeatureAccessSearch(e.target.value)}
                  placeholder={tr("admin_feat_search_ph", "Cari nama anggota, jabatan, atau divisi...")}
                  className={`${inp} h-9 flex-1 min-w-[220px] text-xs`}
                  data-testid="feature-access-search"
                />
                <div className="flex items-center gap-2 text-[11px] text-sub">
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 px-3 py-1.5 font-semibold text-indigo-700 dark:text-indigo-300">
                    {tr("admin_feat_hr_active", "HR Aktif:")} <b>{hrUsersCount}</b>
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                    {tr("admin_feat_sales_active", "Sales Aktif:")} <b>{salesUsersCount}</b>
                  </span>
                </div>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800/80 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface">
                {filteredFeatureUsers.map((u) => {
                  const isSuper = u.role === "super_admin";
                  const canManageTarget = me?.role === "super_admin" || !isSuper;
                  const hasHr = canAccessHrHub(u);
                  const hasSales = canAccessSalesPipeline(u);
                  const salesPersona = getUserSalesPersona(u);
                  const salesTeamBucket = getUserSalesTeamBucket(u);
                  const lvl = inferUserOrgLevel(u, DEFAULT_ORG_LEVELS);

                  return (
                    <div
                      key={`feat_${u.user_id}`}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 px-4 py-3.5 text-xs"
                      data-testid={`feature-access-row-${u.user_id}`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <Avatar user={u} size={36} showStatus={false} />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm text-ink truncate">{u.name}</span>
                            <span className="rounded-md bg-surface2 px-2 py-0.5 text-[10.5px] font-semibold text-sub">
                              {u.department || tr("common_general", "General")} · {lvl}
                            </span>
                            {isSuper && (
                              <span className="rounded-md bg-brand/10 px-2 py-0.5 text-[10.5px] font-bold text-brand">
                                {tr("admin_role_super_admin", "Super Admin")}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-sub truncate">
                            {u.job_title || u.email}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        {/* Toggle Akses HR */}
                        <div className="flex items-center gap-2.5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-surface2/40 px-3 py-2">
                          <div>
                            <span className="block text-[11px] font-bold text-ink leading-tight">
                              {tr("admin_feat_hr_label", "Fitur HR")}
                            </span>
                            <span className="block text-[10px] text-sub leading-tight mt-0.5">
                              {isSuper ? tr("admin_role_super_admin", "Super Admin") : hasHr ? tr("admin_feat_assigned", "Di-assign") : tr("admin_feat_unassigned", "Tidak Di-assign")}
                            </span>
                          </div>
                          <Switch
                            checked={hasHr}
                            disabled={!canManageTarget || isSuper}
                            onCheckedChange={(checked) =>
                              upd(
                                u.user_id,
                                { can_access_hr: checked },
                                checked
                                  ? tr("admin_feat_hr_toggled_on", `Akses HR untuk ${u.name} diaktifkan`).replace("{name}", u.name)
                                  : tr("admin_feat_hr_toggled_off", `Akses HR untuk ${u.name} dinonaktifkan`).replace("{name}", u.name)
                              )
                            }
                            data-testid={`toggle-hr-access-${u.user_id}`}
                          />
                        </div>

                        {/* Toggle Akses Sales Pipeline & Override Peran Tim */}
                        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-surface2/40 px-3 py-2">
                          <div>
                            <span className="block text-[11px] font-bold text-ink leading-tight">
                              {tr("admin_feat_sales_label", "Sales Pipeline")}
                            </span>
                            <span className="block text-[10px] text-sub leading-tight mt-0.5">
                              {hasSales
                                ? `${personaLabelMap[salesPersona] || tr("admin_feat_active", "Aktif")} · ${isSuper ? tr("admin_role_super_admin", "Super Admin") : tr("admin_feat_assigned", "Di-assign")}`
                                : salesTeamBucket === "legal"
                                ? tr("admin_feat_legal_task_only", "Tim Legal · Nonaktif (Via Tugas)")
                                : salesTeamBucket === "finance"
                                ? tr("admin_feat_finance_task_only", "Tim Finance · Nonaktif (Via Tugas)")
                                : tr("admin_feat_unassigned", "Tidak Di-assign")}
                            </span>
                          </div>
                          {!isSuper && canManageTarget && (
                            <AppSelect
                              value={u.sales_team_role || "auto"}
                              onValueChange={(val) => {
                                const nextRole = val === "auto" ? null : val;
                                const isTaskOnlyTeam = nextRole === "legal" || nextRole === "finance";
                                const payload = nextRole
                                  ? isTaskOnlyTeam
                                    ? { sales_team_role: nextRole, can_access_sales: false }
                                    : { sales_team_role: nextRole, can_access_sales: true }
                                  : { sales_team_role: null };
                                const roleLabel =
                                  SALES_TEAM_ROLE_OPTIONS.find((o) => o.value === val)?.label || tr("admin_feat_role_auto", "Sesuai Profil");
                                upd(
                                  u.user_id,
                                  payload,
                                  isTaskOnlyTeam
                                    ? `Peran ${u.name} diatur ke ${roleLabel} (menu Sales Pipeline nonaktif — tugas dikirim ke menu Tugas)`
                                    : `Peran tim Sales Pipeline ${u.name} diatur ke ${roleLabel}`
                                );
                              }}
                              className="h-8 w-[132px] shrink-0 rounded-lg border-slate-200 dark:border-slate-700 bg-surface px-2.5 text-[11px] font-semibold"
                              options={SALES_TEAM_ROLE_OPTIONS}
                              data-testid={`sales-team-role-${u.user_id}`}
                              title={tr("admin_feat_role_tooltip", "Atur tim Sales, Legal, atau Finance secara manual")}
                            />
                          )}
                          <Switch
                            checked={hasSales}
                            disabled={!canManageTarget || isSuper}
                            onCheckedChange={(checked) => {
                              const keepTaskOnlyRole =
                                u.sales_team_role === "legal" || u.sales_team_role === "finance";
                              upd(
                                u.user_id,
                                checked
                                  ? { can_access_sales: true }
                                  : keepTaskOnlyRole
                                  ? { can_access_sales: false }
                                  : { can_access_sales: false, sales_team_role: null },
                                checked
                                  ? tr("admin_feat_sales_toggled_on", `Akses Sales Pipeline untuk ${u.name} diaktifkan`).replace("{name}", u.name)
                                  : tr("admin_feat_sales_toggled_off", `Akses Sales Pipeline untuk ${u.name} dinonaktifkan`).replace("{name}", u.name)
                              );
                            }}
                            data-testid={`toggle-sales-access-${u.user_id}`}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </Card>
        );
      })()}

      <Card title={tr("admin_users_title", "Tim, Divisi & Akses")} testid="users-admin">
        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {(() => {
            const sortedAdminUsers = sortUsersAlpha(
              users.filter((u) => !u.is_bot && u.role !== "assistant" && u.user_id !== "user_circle_assistant")
            );
            const wsDivs = Array.isArray(ws?.divisions)
              ? ws.divisions.map((d) => String(d || "").trim()).filter(Boolean)
              : [];
            const fallbackDivs = wsDivs.length > 0
              ? wsDivs
              : Array.from(new Set(sortedAdminUsers.map((x) => String(x.department || "").trim()).filter(Boolean)));
            return sortedAdminUsers.map((u) => {
              const allDivs = Array.from(
                new Set([
                  ...fallbackDivs,
                  String(u.department || "").trim()
                ].filter(Boolean))
              );
              const targetIsSuperAdmin = u.role === "super_admin";
              const canManageTarget = me?.role === "super_admin" || !targetIsSuperAdmin;
              const teamBucket = getUserSalesTeamBucket(u);
              return (
                <div
                  key={u.user_id}
                  className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 py-3"
                  data-testid={`admin-user-${u.user_id}`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <Avatar user={u} size={34} showStatus={false} />
                    <div className="min-w-0 flex-1">
                      <span className="text-sm font-bold text-ink truncate block" title={u.name}>
                        {u.name}
                      </span>
                      {teamBucket !== "other" && (
                        <span className="text-[11px] font-medium text-sub block truncate">
                          {teamBucket === "sales" ? tr("admin_users_team_sales", "Tim Sales") : teamBucket === "legal" ? tr("admin_users_team_legal", "Tim Legal") : tr("admin_users_team_finance", "Tim Finance")}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Select
                      value={u.department || ""}
                      onValueChange={(val) => upd(u.user_id, { department: val })}
                      disabled={!canManageTarget}
                    >
                      <SelectTrigger className="h-9 w-[152px] shrink-0 rounded-xl bg-surface2 border-slate-200 dark:border-slate-800 px-3 text-xs font-medium" data-testid={`dept-select-${u.user_id}`}>
                        <SelectValue placeholder={tr("admin_users_select_div_ph", "Pilih divisi")} />
                      </SelectTrigger>
                      <SelectContent>
                        {allDivs.map((d) => (
                          <SelectItem key={d} value={d}>{d}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Select
                      value={inferUserOrgLevel(u, DEFAULT_ORG_LEVELS)}
                      onValueChange={(val) => upd(u.user_id, { org_level: val })}
                      disabled={!canManageTarget}
                    >
                      <SelectTrigger className="h-9 w-[110px] shrink-0 rounded-xl bg-surface2 border-slate-200 dark:border-slate-800 px-3 text-xs font-medium" data-testid={`level-select-${u.user_id}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {DEFAULT_ORG_LEVELS.map((lvl) => (
                          <SelectItem key={lvl} value={lvl}>{lvl}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Select
                      value={u.role === "super_admin" ? "super_admin" : u.role === "hr" ? "hr" : "employee"}
                      onValueChange={(val) => upd(u.user_id, { role: val })}
                      disabled={!canManageTarget}
                    >
                      <SelectTrigger className="h-9 w-[130px] shrink-0 rounded-xl bg-surface2 border-slate-200 dark:border-slate-800 px-3 text-xs font-medium" data-testid={`role-select-${u.user_id}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ROLE_OPTIONS
                          .filter(([k]) => k !== "super_admin" || me?.role === "super_admin" || u.role === "super_admin")
                          .map(([k, l]) => (
                            <SelectItem key={k} value={k}>{l}</SelectItem>
                          ))}
                      </SelectContent>
                    </Select>

                    <button
                      type="button"
                      disabled={!canManageTarget}
                      onClick={() => canManageTarget && openResetPwModal(u)}
                      className="h-9 w-9 shrink-0 rounded-xl flex items-center justify-center text-sub hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 border border-transparent hover:border-indigo-200 dark:hover:border-indigo-900/50 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      aria-label={tr("admin_users_reset_pw_aria", `Reset password untuk ${u.name}`).replace("{name}", u.name)}
                      title={canManageTarget ? tr("admin_users_reset_pw_aria", `Reset password untuk ${u.name}`).replace("{name}", u.name) : tr("admin_users_super_only_tooltip", "Hanya Super Admin yang dapat mengelola akun Super Admin")}
                      data-testid={`reset-pw-user-${u.user_id}`}
                    >
                      <KeyRound size={15} />
                    </button>

                    <button
                      type="button"
                      disabled={u.user_id === me?.user_id || !canManageTarget}
                      onClick={() => canManageTarget && handleDeleteClick(u)}
                      className={`h-9 w-9 shrink-0 rounded-xl flex items-center justify-center transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        u.user_id === me?.user_id || !canManageTarget
                          ? "text-slate-300 dark:text-slate-600 hover:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                          : "text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-transparent hover:border-rose-200 dark:hover:border-rose-900/50"
                      }`}
                      title={
                        u.user_id === me?.user_id
                          ? tr("admin_users_cant_delete_self", "Tidak dapat menghapus akun sendiri")
                          : !canManageTarget
                          ? tr("admin_users_super_only_tooltip", "Hanya Super Admin yang dapat mengelola akun Super Admin")
                          : `${tr("common_delete", "Hapus")} ${u.name}`
                      }
                      data-testid={`delete-user-${u.user_id}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              );
            });
          })()}
        </div>
      </Card>

      {/* Dialog Konfirmasi Penghapusan Employee */}
      <Dialog open={!!deleteTargetUser} onOpenChange={(open) => !open && !isDeleting && setDeleteTargetUser(null)}>
        <DialogContent className="max-w-md p-4 sm:p-6 bg-surface rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl">
          <DialogHeader className="pb-3 border-b">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400 shrink-0">
                <Trash2 size={20} />
              </div>
              <div className="text-left">
                <DialogTitle className="text-base font-bold text-ink">{tr("admin_del_emp_title", "Hapus Employee")}</DialogTitle>
                <DialogDescription className="text-xs text-sub">{tr("admin_del_emp_subtitle", "Memerlukan approval Manajer Divisi")}</DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {deleteTargetUser && (
            <div className="space-y-4 py-2">
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-surface2/70 border border-slate-200/60 dark:border-slate-700/60">
                <Avatar user={deleteTargetUser} size={40} showStatus={false} />
                <div className="min-w-0 flex-1 text-left">
                  <p className="font-bold text-sm text-ink truncate">{deleteTargetUser.name}</p>
                  <p className="text-xs text-sub truncate">{deleteTargetUser.email}</p>
                  <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand/10 text-brand">
                      {tr("admin_del_emp_div_prefix", "Divisi:")} {deleteTargetUser.department || tr("common_general", "General")}
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 dark:border-amber-900/40 dark:bg-amber-950/30 p-3.5 text-xs text-amber-900 dark:text-amber-200 leading-relaxed text-left">
                <p className="font-bold mb-1 flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
                  <span>⚠️</span> {tr("admin_del_emp_warn_title", "Approval Manajer Divisi")}
                </p>
                <p className="text-[11.5px] opacity-90">
                  {tr("admin_del_emp_warn_desc", `Penghapusan akun ${deleteTargetUser.name} akan diajukan ke Manajer Divisi ${deleteTargetUser.department || "General"} melalui Asisten berupa kartu approval. Akun akan dihapus permanen setelah di-approve.`).replace("{name}", deleteTargetUser.name).replace("{division}", deleteTargetUser.department || "General")}
                </p>
              </div>
            </div>
          )}

          <DialogFooter className="pt-3 border-t flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => setDeleteTargetUser(null)}
              className="h-10 px-4 rounded-xl border bg-surface hover:bg-surface2 text-xs font-semibold text-sub hover:text-ink transition-colors cursor-pointer"
            >
              {tr("common_cancel", "Batal")}
            </button>
            <button
              type="button"
              disabled={isDeleting}
              onClick={handleConfirmDelete}
              className="h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              data-testid="confirm-delete-user-btn"
            >
              <Trash2 size={14} />
              {isDeleting ? tr("common_processing", "Memproses...") : tr("admin_del_emp_confirm_btn", "Ajukan Hapus ke Manajer Divisi")}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Workspace Recovery Key (Super Admin / Workspace Admin Only) */}
      {isTopAdmin && (
        <Card title={tr("admin_recovery_title", "Kode Pemulihan Password Darurat (Super Admin)")} testid="workspace-recovery-key-card">
          <div className="space-y-3">
            <p className="text-xs text-sub leading-relaxed">
              {tr("admin_recovery_desc", 'Gunakan kode ini pada menu "Lupa password? → Kode Pemulihan" di halaman Login untuk mereset password secara instan (termasuk jika Super Admin lupa password dan tidak ada admin lain yang sedang online).')}
            </p>
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border bg-surface2/60 p-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600">
                <KeyRound size={17} />
              </div>
              <div className="min-w-0 flex-1 font-mono text-sm font-bold tracking-wider text-ink">
                {showRecoveryKey ? (recoveryKey || tr("common_loading", "Memuat...")) : "CRCL-••••-••••"}
              </div>
              <button
                type="button"
                onClick={() => setShowRecoveryKey(!showRecoveryKey)}
                className="h-9 rounded-xl border bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface2 flex items-center gap-1.5 cursor-pointer"
                data-testid="toggle-recovery-key-btn"
              >
                {showRecoveryKey ? <EyeOff size={14} /> : <Eye size={14} />}
                <span>{showRecoveryKey ? tr("common_hide", "Sembunyikan") : tr("common_show", "Tampilkan")}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyRecoveryKey}
                disabled={!recoveryKey}
                className="h-9 rounded-xl border bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface2 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                data-testid="copy-recovery-key-btn"
              >
                {copiedRecoveryKey ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                <span>{copiedRecoveryKey ? tr("common_copied", "Disalin") : tr("common_copy", "Salin")}</span>
              </button>
              <button
                type="button"
                onClick={handleRegenerateRecoveryKey}
                disabled={busyRecoveryKey}
                className="h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                data-testid="regenerate-recovery-key-btn"
              >
                <RefreshCw size={13} className={busyRecoveryKey ? "animate-spin" : ""} />
                <span>{tr("admin_recovery_btn_new", "Buat Kode Baru")}</span>
              </button>
            </div>
          </div>
        </Card>
      )}

      {/* Dialog Reset Password Employee oleh Admin */}
      <Dialog open={!!resetPwUser} onOpenChange={(open) => !open && !busyResetPw && setResetPwUser(null)}>
        <DialogContent className="max-w-md p-6 bg-surface rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl" data-testid="admin-reset-pw-dialog">
          <DialogHeader className="pb-3 border-b">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400 shrink-0">
                <KeyRound size={20} />
              </div>
              <div className="text-left">
                <DialogTitle className="text-base font-bold text-ink">{tr("admin_reset_pw_title", "Reset Password Employee")}</DialogTitle>
                <DialogDescription className="text-xs text-sub">{tr("admin_reset_pw_desc", "Atur ulang password login untuk akun anggota")}</DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {resetPwUser && (
            <form onSubmit={handleConfirmResetPw} className="space-y-4 pt-2">
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-surface2/70 border border-slate-200/60 dark:border-slate-700/60">
                <Avatar user={resetPwUser} size={40} showStatus={false} />
                <div className="min-w-0 flex-1 text-left">
                  <p className="font-bold text-sm text-ink truncate">{resetPwUser.name}</p>
                  <p className="text-xs text-sub truncate">{resetPwUser.email}</p>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-sub">{tr("admin_reset_pw_new_label", "Password Baru *")}</label>
                  <button
                    type="button"
                    onClick={generateRandomPassword}
                    className="text-[11px] font-bold text-indigo-600 hover:underline flex items-center gap-1 cursor-pointer"
                    data-testid="generate-random-pw-btn"
                  >
                    <RefreshCw size={11} /> {tr("admin_reset_pw_gen_btn", "Generate Acak")}
                  </button>
                </div>
                <div className="relative flex items-center">
                  <input
                    type={showResetPw ? "text" : "password"}
                    required
                    autoFocus
                    value={resetPwValue}
                    onChange={(e) => setResetPwValue(e.target.value)}
                    placeholder={tr("admin_reset_pw_ph", "Minimal 6 karakter")}
                    className="h-10 w-full rounded-xl border bg-surface2 pl-3 pr-10 text-xs text-ink outline-none focus:border-brand font-mono"
                    data-testid="admin-reset-pw-input"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPw(!showResetPw)}
                    className="absolute right-3 text-sub hover:text-ink cursor-pointer"
                  >
                    {showResetPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                <PasswordStrengthMeter password={resetPwValue} />
              </div>

              <DialogFooter className="pt-2 border-t flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={busyResetPw}
                  onClick={() => setResetPwUser(null)}
                  className="h-10 px-4 rounded-xl border bg-surface hover:bg-surface2 text-xs font-semibold text-sub hover:text-ink transition-colors cursor-pointer"
                >
                  {tr("common_cancel", "Batal")}
                </button>
                <button
                  type="submit"
                  disabled={busyResetPw}
                  className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  data-testid="confirm-reset-pw-btn"
                >
                  <KeyRound size={14} />
                  {busyResetPw ? tr("common_saving", "Menyimpan...") : tr("admin_reset_pw_save_btn", "Simpan Password Baru")}
                </button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function WeeklyReportCard() {
  const { ws, users = [], reloadWs, t: tr } = useApp();
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const normalizeReportRoles = (arr) =>
    Array.from(new Set((arr || []).map((r) => (r === "super_admin" ? "super_admin" : "employee"))));
  const [selectedRoles, setSelectedRoles] = useState(() =>
    Array.isArray(ws?.report_recipient_roles)
      ? normalizeReportRoles(ws.report_recipient_roles)
      : ["super_admin", "employee"]
  );
  const [selectedUserIds, setSelectedUserIds] = useState(() =>
    Array.isArray(ws?.report_recipient_ids) ? ws.report_recipient_ids : []
  );
  const [customEmails, setCustomEmails] = useState(() =>
    Array.isArray(ws?.report_custom_emails) ? ws.report_custom_emails : []
  );
  const [newEmail, setNewEmail] = useState("");

  useEffect(() => {
    if (Array.isArray(ws?.report_recipient_roles)) setSelectedRoles(normalizeReportRoles(ws.report_recipient_roles));
    if (Array.isArray(ws?.report_recipient_ids)) setSelectedUserIds(ws.report_recipient_ids);
    if (Array.isArray(ws?.report_custom_emails)) setCustomEmails(ws.report_custom_emails);
  }, [ws?.report_recipient_roles, ws?.report_recipient_ids, ws?.report_custom_emails]);

  const humanUsers = (users || []).filter(
    (u) => u && !u.is_bot && u.role !== "assistant" && u.user_id !== "user_circle_assistant" && u.status !== "inactive"
  );

  const toggleRole = (roleKey) => {
    setSelectedRoles((prev) =>
      prev.includes(roleKey) ? prev.filter((r) => r !== roleKey) : [...prev, roleKey]
    );
  };

  const toggleUser = (uid) => {
    setSelectedUserIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const addCustomEmail = () => {
    const clean = newEmail.trim().toLowerCase();
    if (!clean || !clean.includes("@")) return toast.error(tr("admin_report_err_invalid_email", "Masukkan alamat email yang valid"));
    if (customEmails.includes(clean)) return toast.error(tr("admin_report_err_duplicate_email", "Email sudah ada di daftar penerima"));
    setCustomEmails((prev) => [...prev, clean]);
    setNewEmail("");
  };

  const removeCustomEmail = (em) => {
    setCustomEmails((prev) => prev.filter((x) => x !== em));
  };

  const saveRecipients = async () => {
    setSaving(true);
    try {
      await api.patch("/workspace", {
        report_recipient_roles: selectedRoles,
        report_recipient_ids: selectedUserIds,
        report_custom_emails: customEmails,
      });
      await reloadWs();
      toast.success(tr("admin_report_save_success", "Daftar penerima laporan berhasil disimpan!"));
    } catch (e) {
      toast.error(errMsg(e, tr("admin_report_save_err", "Gagal menyimpan penerima laporan")));
    } finally {
      setSaving(false);
    }
  };

  const [confirmSendOpen, setConfirmSendOpen] = useState(false);

  const activeRecipientUsers = humanUsers.filter((u) => {
    const uRoleKey = u.role === "super_admin" ? "super_admin" : "employee";
    return selectedUserIds.includes(u.user_id) || selectedRoles.includes(uRoleKey);
  });

  const computedRecipientEmails = Array.from(
    new Set([
      ...activeRecipientUsers
        .map((u) => String(u.email || "").trim())
        .filter((em) => em && em.includes("@") && !em.endsWith(".local")),
      ...customEmails.map((em) => String(em || "").trim()).filter((em) => em && em.includes("@")),
    ])
  );

  const handleOpenSendConfirm = () => {
    setConfirmSendOpen(true);
  };

  const executeSendWeeklyReport = async () => {
    setConfirmSendOpen(false);
    setBusy(true);
    try {
      let gmailToken = await getGmailAccessToken();
      if (!gmailToken) {
        try {
          const authRes = await googleGmailOAuthSignIn();
          gmailToken = authRes?.accessToken || null;
        } catch (authErr) {
          const code = authErr?.code || "";
          if (code === "auth/popup-closed-by-user") {
            toast.info(tr("admin_report_gmail_popup_closed", "Popup otorisasi Gmail ditutup."));
            setBusy(false);
            return;
          }
          console.warn("Gmail OAuth popup note:", authErr);
        }
      }

      let { data } = await api.post("/reports/weekly/test", {
        recipient_roles: selectedRoles,
        recipient_ids: selectedUserIds,
        custom_emails: customEmails,
        gmail_access_token: gmailToken,
      });

      // If cached token expired (401/403 from Gmail API), clear & re-prompt once
      if (!data?.email_delivered && gmailToken && data?.email_error) {
        clearGmailAuth();
        try {
          const retryAuth = await googleGmailOAuthSignIn();
          if (retryAuth?.accessToken) {
            const retryRes = await api.post("/reports/weekly/test", {
              recipient_roles: selectedRoles,
              recipient_ids: selectedUserIds,
              custom_emails: customEmails,
              gmail_access_token: retryAuth.accessToken,
            });
            data = retryRes.data;
          }
        } catch {}
      }

      await reloadWs();
      if (data?.email_delivered) {
        toast.success(`${tr("admin_report_sent_email_prefix", "Email Laporan Progres Mingguan berhasil terkirim ke inbox:")} ${data.sent_to}`);
      } else if (data?.email_error) {
        toast.warning(`${tr("admin_report_sent_chat_err_prefix", "Laporan terkirim ke chat Asli")} (${data.sent_to}), ${tr("admin_report_sent_chat_err_mid", "namun pengiriman Gmail gagal:")} ${data.email_error}`);
      } else {
        toast.info(`${tr("admin_report_sent_chat_err_prefix", "Laporan terkirim ke chat Asli")} (${data.sent_to}). ${tr("admin_report_allow_gmail_note", "Izinkan popup Google Gmail agar masuk ke kotak masuk email.")}`);
      }
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={tr("admin_report_title", "Laporan Progres Mingguan")} testid="weekly-report-card">
      <p className="text-xs text-sub leading-relaxed">
        {tr("admin_report_desc", "Atur penerima laporan progres mingguan, ringkasan checkpoint, dan kendala tugas di seluruh board workspace.")}
      </p>

      {/* 1. Filter by Role */}
      <div className="mt-4">
        <p className="text-xs font-bold text-ink mb-2">{tr("admin_report_roles_label", "Role Penerima Otomatis")}</p>
        <div className="flex flex-wrap gap-2">
          {ROLE_OPTIONS.map(([roleKey, roleLabel]) => {
            const active = selectedRoles.includes(roleKey);
            return (
              <button
                key={roleKey}
                type="button"
                onClick={() => toggleRole(roleKey)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? "bg-brand text-white border-brand shadow-xs"
                    : "bg-surface2 text-sub border-transparent hover:text-ink"
                }`}
                data-testid={`report-role-${roleKey}`}
              >
                <span>{roleLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Specific Team Members */}
      <div className="mt-4">
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-bold text-ink">{tr("admin_report_members_label", "Pilih Anggota Tim Tertentu")}</p>
          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => setSelectedUserIds(humanUsers.map((u) => u.user_id))}
              className="font-semibold text-brand hover:underline cursor-pointer"
            >
              {tr("admin_report_select_all_btn", "Pilih Semua")}
            </button>
            <span className="text-sub">·</span>
            <button
              type="button"
              onClick={() => setSelectedUserIds([])}
              className="font-medium text-sub hover:text-ink cursor-pointer"
            >
              {tr("admin_report_reset_selection_btn", "Reset Pilihan")}
            </button>
          </div>
        </div>
        <div className="max-h-48 overflow-y-auto divide-y rounded-2xl border bg-surface2/40 px-3 py-1">
          {humanUsers.map((u) => {
            const uRoleKey = u.role === "super_admin" ? "super_admin" : "employee";
            const isRoleMatched = selectedRoles.includes(uRoleKey);
            const isChecked = selectedUserIds.includes(u.user_id) || isRoleMatched;
            return (
              <label
                key={u.user_id}
                className="flex items-center justify-between gap-3 py-2 text-xs cursor-pointer"
                data-testid={`report-recipient-user-${u.user_id}`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => {
                      if (isRoleMatched && !selectedUserIds.includes(u.user_id)) {
                        toggleRole(uRoleKey);
                      } else {
                        toggleUser(u.user_id);
                      }
                    }}
                    className="h-4 w-4 rounded accent-[var(--c-accent)]"
                  />
                  <Avatar user={u} size={26} showStatus={false} />
                  <div className="min-w-0">
                    <p className="font-bold text-ink truncate">{u.name}</p>
                    <p className="text-[11px] text-sub truncate">{u.email} · {u.department || "Workspace"}</p>
                  </div>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      {/* 3. Additional Custom Emails */}
      <div className="mt-4">
        <p className="text-xs font-bold text-ink mb-1.5">{tr("admin_report_extra_emails_label", "Email Penerima Tambahan")}</p>
        <div className="flex items-center gap-2">
          <input
            type="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addCustomEmail())}
            placeholder={tr("admin_report_extra_email_ph", "Tambahkan email eksternal / manajemen...")}
            className={`${inp} flex-1 text-xs`}
            data-testid="report-custom-email-input"
          />
          <button
            type="button"
            onClick={addCustomEmail}
            className="btn-ghost h-10 border bg-surface px-4 text-xs font-semibold text-ink shrink-0 cursor-pointer"
            data-testid="report-add-email-btn"
          >
            {tr("admin_report_add_email_btn", "+ Tambah Email")}
          </button>
        </div>
        {customEmails.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {customEmails.map((em) => (
              <span
                key={em}
                className="inline-flex items-center gap-1.5 rounded-full border bg-surface2 px-3 py-1 text-xs font-medium text-ink"
              >
                {em}
                <button
                  type="button"
                  onClick={() => removeCustomEmail(em)}
                  className="text-sub hover:text-rose-500 font-bold cursor-pointer"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <span className="text-xs text-sub">
          {tr("admin_report_total_recipients_prefix", "Total penerima aktif:")} <b className="text-ink">{activeRecipientUsers.length + customEmails.length} {tr("admin_report_people_unit", "orang")}</b>
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={saveRecipients}
            disabled={saving}
            className="btn-accent h-10 px-5 text-xs font-bold disabled:opacity-50 cursor-pointer"
            data-testid="save-report-recipients-btn"
          >
            {saving ? tr("admin_saving_short", "Menyimpan...") : tr("admin_report_save_btn", "Simpan Penerima Laporan")}
          </button>
          <button
            type="button"
            onClick={handleOpenSendConfirm}
            disabled={busy}
            className="btn-ghost h-10 border bg-surface px-5 text-xs font-semibold text-ink disabled:opacity-50 cursor-pointer"
            data-testid="weekly-report-test-btn"
          >
            {busy ? tr("admin_report_sending_btn", "Mengirim ke Email…") : tr("admin_report_send_now_btn", "Kirim Laporan Sekarang")}
          </button>
        </div>
      </div>

      <Dialog open={confirmSendOpen} onOpenChange={setConfirmSendOpen}>
        <DialogContent className="max-w-md rounded-3xl bg-surface p-6 shadow-xl" data-testid="weekly-report-confirm-dialog">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-ink">
              {tr("admin_report_confirm_title", "Kirim Email Laporan Progres Mingguan?")}
            </DialogTitle>
            <DialogDescription className="text-xs text-sub leading-relaxed pt-1">
              {tr("admin_report_confirm_desc", "Laporan progres mingguan beserta ringkasan tugas per divisi/board akan dikirim langsung ke kotak masuk email penerima melalui akun Gmail Anda:")}
            </DialogDescription>
          </DialogHeader>
          <div className="my-2 max-h-36 overflow-y-auto rounded-2xl border bg-surface2/60 p-3 text-xs text-ink space-y-1">
            {computedRecipientEmails.length > 0 ? (
              computedRecipientEmails.map((em) => (
                <div key={em} className="flex items-center gap-2 font-medium">
                  <span className="h-1.5 w-1.5 rounded-full bg-brand shrink-0" />
                  <span className="truncate">{em}</span>
                </div>
              ))
            ) : (
              <p className="text-sub">
                {tr("admin_report_confirm_empty", "Belum ada email eksternal/anggota yang dipilih (tambahkan email anggota atau alamat tujuan di daftar penerima).")}
              </p>
            )}
          </div>
          <DialogFooter className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setConfirmSendOpen(false)}
              className="btn-ghost h-10 rounded-xl border px-4 text-xs font-semibold cursor-pointer"
            >
              {tr("admin_cancel_btn", "Batal")}
            </button>
            <button
              type="button"
              onClick={executeSendWeeklyReport}
              className="btn-accent h-10 rounded-xl px-4 text-xs font-bold cursor-pointer"
              data-testid="confirm-send-weekly-report-btn"
            >
              {tr("admin_report_confirm_send_btn", "Ya, Kirim Email Sekarang")}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

export function WorkspaceBranding() {
  const { me, ws, platformNotices, reloadWs, setSession, savePrefs, t: tr } = useApp();
  const isSuperAdmin = me?.role === "super_admin";
  const globalFaviconUrl =
    platformNotices?.login_branding?.favicon_url ||
    "/assets/aistudio/657343220_18309991366279811_6828424809008890253_n_c00cf220.png";
  const formatOrgLevels = (val) => Array.isArray(val) ? val.join(", ") : String(val || "");
  const resolvedWsName = ws?.brand_name || ws?.name || "";
  const resolvedPlatformHandle = ws?.platform_handle || "@aslispace";
  const [f, setF] = useState({
    brand_name: resolvedWsName,
    name: resolvedWsName,
    tagline: ws?.tagline || "",
    description: ws?.description || "",
    org_levels: formatOrgLevels(ws?.org_levels)
  });

  const buildLoginTextsState = (copyMap) => {
    const src = copyMap && typeof copyMap === "object" ? copyMap : {};
    const next = {};
    LOGIN_COPYWRITING_SECTIONS.forEach((sec) => {
      sec.fields.forEach(([key]) => {
        next[key] = typeof src[key] === "string" && src[key].trim() ? src[key] : (DEFAULT_COPYWRITING[key] || "");
      });
    });
    return next;
  };

  const [loginTexts, setLoginTexts] = useState(() => buildLoginTextsState(ws?.custom_copywriting));
  const [activeLoginSec, setActiveLoginSec] = useState(0);
  const [savingLoginTexts, setSavingLoginTexts] = useState(false);

  useEffect(() => {
    const nextWsName = ws?.brand_name || ws?.name || "";
    setF({
      brand_name: nextWsName,
      name: nextWsName,
      tagline: ws?.tagline || "",
      description: ws?.description || "",
      org_levels: formatOrgLevels(ws?.org_levels)
    });
    setLoginTexts(buildLoginTextsState(ws?.custom_copywriting));
  }, [ws]);

  const computeMergedCopywriting = (overrideLoginMap = loginTexts) => {
    const base = cleanCopywritingMap(ws?.custom_copywriting || {});
    LOGIN_COPYWRITING_SECTIONS.forEach((sec) => {
      sec.fields.forEach(([key]) => {
        const val = String(overrideLoginMap[key] ?? "").trim();
        const defVal = String(DEFAULT_COPYWRITING[key] ?? "").trim();
        if (!val || val === defVal) {
          delete base[key];
        } else {
          base[key] = val;
        }
      });
    });
    return cleanCopywritingMap(base);
  };

  const saveAllWorkspaceAndLogin = async () => {
    const cleanWsName = String(f.brand_name || f.name || "").trim();
    if (isSuperAdmin && !cleanWsName) {
      toast.error(tr("admin_branding_err_name_required", "Nama Workspace tidak boleh kosong."));
      return;
    }
    setSavingLoginTexts(true);
    try {
      const mergedCopy = computeMergedCopywriting(loginTexts);
      const payload = {
        tagline: f.tagline,
        description: f.description,
        org_levels: String(f.org_levels || "").split(",").map((x) => x.trim()).filter(Boolean),
        custom_copywriting: mergedCopy,
        ...(isSuperAdmin
          ? {
              name: cleanWsName,
              brand_name: cleanWsName,
            }
          : {}),
      };
      const { data } = await api.patch("/workspace", payload);
      if (data && typeof data === "object") {
        setSession?.((s) => (s ? { ...s, workspace: data } : s));
      } else {
        await reloadWs();
      }
      await savePrefs?.({ custom_copywriting: mergedCopy });
      syncWorkspaceMirror(api, true).catch(() => {});
      toast.success(tr("admin_branding_save_success", "Identitas Workspace & teks halaman login berhasil disimpan!"));
    } catch (er) {
      toast.error(errMsg(er, tr("admin_branding_save_err", "Gagal menyimpan pengaturan workspace")));
    } finally {
      setSavingLoginTexts(false);
    }
  };

  const resetAllLoginTexts = async () => {
    const defaultLoginMap = buildLoginTextsState({});
    setLoginTexts(defaultLoginMap);
    setSavingLoginTexts(true);
    try {
      const mergedCopy = computeMergedCopywriting({});
      const { data } = await api.patch("/workspace", { custom_copywriting: mergedCopy });
      if (data && typeof data === "object") {
        setSession?.((s) => (s ? { ...s, workspace: data } : s));
      } else {
        await reloadWs();
      }
      await savePrefs?.({ custom_copywriting: mergedCopy });
      syncWorkspaceMirror(api, true).catch(() => {});
      toast.success(tr("admin_branding_reset_login_success", "Seluruh teks halaman login dikembalikan ke default!"));
    } catch (er) {
      toast.error(errMsg(er, tr("admin_branding_reset_login_err", "Gagal mereset teks halaman login")));
    } finally {
      setSavingLoginTexts(false);
    }
  };

  const logo = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const up = await uploadFile(file, {
        maxDim: 1024,
        quality: 0.92,
        minBytesToCompress: 200 * 1024,
        preservePngThresholdBytes: 512 * 1024,
      });
      await api.patch("/workspace", { logo_file_id: up.id });
      toast.success(tr("admin_branding_logo_success", "Foto profil workspace berhasil diperbarui!"));
      reloadWs();
    } catch (er) {
      toast.error(errMsg(er, tr("admin_branding_logo_err", "Gagal mengupload logo workspace")));
    }
  };
  const loginImg = async (e) => {
    const fl = e.target.files[0];
    if (!fl) return;
    if (!fl.type.startsWith("image/")) return toast.error(tr("admin_branding_err_image_only", "Pilih file gambar"));
    try {
      const up = await uploadFile(fl, {
        maxDim: 2880,
        quality: 0.93,
        minBytesToCompress: 600 * 1024,
        preservePngThresholdBytes: 2 * 1024 * 1024,
      });
      await api.patch("/workspace", { login_image_file_id: up.id });
      toast.success(tr("admin_branding_login_img_success", "Gambar halaman login berhasil diperbarui!"));
      reloadWs();
    } catch (er) {
      toast.error(errMsg(er, tr("admin_branding_login_img_err", "Gagal mengupload gambar login")));
    }
  };
  return (
    <Card title={tr("admin_branding_title", "Identitas & Branding Workspace")} testid="workspace-branding">
      <div className="mb-5 flex flex-wrap items-center gap-4 rounded-2xl border bg-surface2/50 p-4">
        <Logo ws={ws} size={56} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">{tr("admin_branding_logo_title", "Foto Profil / Logo Workspace")}</p>
          <p className="text-xs text-sub">{tr("admin_branding_logo_desc", "Tampil di header sidebar dan identitas room workspace ini.")}</p>
          <div className="mt-2 flex items-center gap-3">
            <label className="cursor-pointer rounded-xl bg-brand px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:opacity-90 transition-opacity">
              {tr("admin_branding_logo_change_btn", "Ubah Foto Profil Workspace")}
              <input type="file" accept="image/*" hidden onChange={logo} data-testid="logo-upload-input" />
            </label>
            {ws.logo_file_id && (
              <button onClick={() => run(() => api.patch("/workspace", { logo_file_id: null }), tr("admin_branding_logo_deleted", "Logo dihapus")).then(reloadWs)} className="text-xs text-rose-500 hover:underline">
                {tr("admin_branding_logo_delete_btn", "Hapus Logo Kustom")}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Favicon (Icon Tab Browser Global - Locked to Superpower Admin in Platform Console) */}
      <div className="mb-5 flex flex-wrap items-center gap-4 rounded-2xl border bg-surface2/50 p-4" data-testid="favicon-setting">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border bg-surface p-2 shadow-xs">
          <img
            src={globalFaviconUrl}
            alt="Global platform favicon"
            onError={(e) => {
              e.currentTarget.src = "/assets/aistudio/657343220_18309991366279811_6828424809008890253_n_c00cf220.png";
            }}
            className="h-10 w-10 object-contain rounded-lg"
            data-testid="favicon-preview"
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-bold">{tr("admin_branding_favicon_title", "Icon Website (Browser Tab)")}</p>
            <span className="rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 px-2.5 py-0.5 text-[10px] font-bold">
              {tr("admin_branding_favicon_locked_badge", "Dikunci · Hanya Superpower Admin (Platform Console)")}
            </span>
          </div>
          <p className="text-xs text-sub mt-1">
            {tr(
              "admin_branding_favicon_locked_desc",
              "Meskipun setiap room dapat mengatur Foto Profil / Logo Workspace masing-masing, icon tab browser bersifat global platform dan hanya dapat diatur oleh Superpower Admin di Platform Owner Console."
            )}
          </p>
        </div>
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-4 rounded-2xl border bg-surface2/50 p-4" data-testid="login-image-setting">
        <img
          src={ws.login_image_file_id && ws.login_image_file_id !== "default_login_bg" ? `/api/public/login-image/${ws.login_image_file_id}` : "/assets/aistudio/SIGN_DEPAN_2_86dd649d.jpg"}
          alt="Gambar login"
          onError={(e) => { e.currentTarget.src = "/assets/aistudio/SIGN_DEPAN_2_86dd649d.jpg"; }}
          className="h-16 w-28 rounded-xl object-cover shadow-sm border"
          data-testid="login-image-preview"
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">{tr("admin_branding_login_img_title", "Gambar Halaman Login")}</p>
          <p className="text-xs text-sub">{tr("admin_branding_login_img_desc", "Background ilustrasi di sisi kiri halaman masuk (kompresi optimal hingga 2K/Retina agar detail tetap tajam).")}</p>
          <div className="mt-2 flex items-center gap-3">
            <label className="cursor-pointer rounded-xl bg-brand px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:opacity-90 transition-opacity">
              {tr("admin_branding_login_img_change_btn", "Ubah Gambar Login")}
              <input type="file" accept="image/*" hidden onChange={loginImg} data-testid="login-image-upload-input" />
            </label>
            {ws.login_image_file_id && (
              <button onClick={() => run(() => api.patch("/workspace", { login_image_file_id: null }), tr("admin_branding_login_img_reset_msg", "Kembali ke gambar default")).then(reloadWs)} className="text-xs text-sub hover:underline" data-testid="login-image-reset">
                {tr("admin_branding_use_default_btn", "Pakai Default")}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold text-sub">
          <span className="flex items-center justify-between gap-2">
            <span>{tr("admin_branding_field_name", "Nama Workspace")}</span>
            {!isSuperAdmin && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-sub">
                <Lock size={11} /> {tr("admin_branding_super_admin_only_badge", "Khusus Super Admin")}
              </span>
            )}
          </span>
          <input
            value={f.brand_name || ""}
            readOnly={!isSuperAdmin}
            disabled={!isSuperAdmin}
            onChange={(e) => setF({ ...f, brand_name: e.target.value, name: e.target.value })}
            placeholder="Contoh: ASLI GROUP"
            className={`${inp} mt-1 w-full font-bold ${!isSuperAdmin ? "bg-surface2/90 text-ink/75 cursor-not-allowed" : ""}`}
            data-testid="ws-name-input"
          />
          <span className="mt-1 block text-[11px] font-normal text-sub">
            {tr("admin_branding_field_name_hint", "Tampil di header sidebar & halaman masuk. Dapat disesuaikan oleh Super Admin.")}
          </span>
        </label>
        <label className="text-xs font-semibold text-sub">
          <span className="flex items-center justify-between gap-2">
            <span>{tr("admin_branding_app_name_label", "Sub-identitas Sidebar")}</span>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-sub">
              <Lock size={11} /> {tr("admin_branding_locked_badge", "Terkunci")}
            </span>
          </span>
          <input
            value={resolvedPlatformHandle}
            readOnly
            disabled
            className={`${inp} mt-1 w-full bg-surface2/90 font-extrabold text-ink/80 cursor-not-allowed`}
            data-testid="ws-app-name-locked"
          />
          <span className="mt-1 block text-[11px] font-normal text-sub">
            {tr("admin_branding_platform_handle_hint", "Tetap — hanya dapat diubah oleh Superpower Admin melalui Platform Console.")}
          </span>
        </label>
        {[
          ["tagline", tr("admin_branding_field_tagline", "Tagline")],
          ["description", tr("admin_branding_field_desc", "Deskripsi")],
          ["org_levels", tr("admin_branding_field_org_levels", "Level Organisasi")],
        ].map(([k, l]) => <label key={k} className="text-xs font-semibold text-sub">{l}<input value={f[k] || ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={`${inp} mt-1 w-full`} data-testid={`ws-${k}-input`} /></label>)}
      </div>

      {/* Pengaturan Teks Halaman Login & Pendaftaran */}
      <div className="mt-6 rounded-2xl border bg-surface2/40 p-4 sm:p-5" data-testid="login-page-text-settings">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-3.5">
          <div>
            <h4 className="text-sm font-bold text-ink">{tr("admin_branding_login_texts_title", "Pengaturan Teks Halaman Login & Pendaftaran")}</h4>
            <p className="text-xs text-sub mt-0.5">
              {tr("admin_branding_login_texts_desc", "Ubah seluruh teks, judul hero, tab, label input, placeholder, tombol, hingga pesan di halaman masuk & pendaftaran akun.")}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetAllLoginTexts}
              disabled={savingLoginTexts}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border bg-surface px-3 text-xs font-semibold text-sub hover:text-rose-600 hover:border-rose-300 transition-colors cursor-pointer"
              data-testid="reset-login-texts-btn"
            >
              <RotateCcw size={12} /> {tr("admin_branding_reset_default_btn", "Reset Default")}
            </button>
            <button
              type="button"
              onClick={saveAllWorkspaceAndLogin}
              disabled={savingLoginTexts}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-semibold text-white shadow-xs hover:opacity-90 transition-opacity cursor-pointer"
              data-testid="save-login-texts-btn"
            >
              <Check size={13} /> {savingLoginTexts ? tr("admin_saving_short", "Menyimpan...") : tr("admin_branding_save_login_texts_btn", "Simpan Teks Login")}
            </button>
          </div>
        </div>

        {/* Section Tabs */}
        <div className="mb-4 flex items-center gap-1.5 overflow-x-auto pb-1 scroll-thin">
          {LOGIN_COPYWRITING_SECTIONS.map((sec, idx) => {
            const active = activeLoginSec === idx;
            return (
              <button
                key={sec.title}
                type="button"
                onClick={() => setActiveLoginSec(idx)}
                className={`h-8 shrink-0 whitespace-nowrap rounded-full px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                  active ? "bg-brand text-white shadow-xs" : "border bg-surface text-sub hover:bg-surface2 hover:text-ink"
                }`}
                data-testid={`login-text-tab-${idx}`}
              >
                {sec.title}
              </button>
            );
          })}
        </div>

        {LOGIN_COPYWRITING_SECTIONS[activeLoginSec] && (
          <div className="space-y-3">
            <p className="text-[11px] font-medium text-sub">
              {LOGIN_COPYWRITING_SECTIONS[activeLoginSec].subtitle}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {LOGIN_COPYWRITING_SECTIONS[activeLoginSec].fields.map(([key, label]) => {
                const defVal = DEFAULT_COPYWRITING[key] || "";
                const curVal = loginTexts[key] ?? defVal;
                const isModified = String(curVal).trim() !== String(defVal).trim();
                const isLongText = defVal.length > 70 || key.includes("subtitle") || key.includes("notice") || key.includes("desc") || key.includes("status_");
                return (
                  <div
                    key={key}
                    className={`flex flex-col justify-between rounded-xl border bg-surface p-3 ${isLongText ? "sm:col-span-2" : ""}`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-xs font-semibold text-ink">{label}</span>
                      {isModified && (
                        <button
                          type="button"
                          onClick={() => setLoginTexts((prev) => ({ ...prev, [key]: defVal }))}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-500 hover:underline cursor-pointer"
                          title={tr("admin_branding_restore_default_tooltip", "Kembalikan ke teks default")}
                        >
                          <RotateCcw size={10} /> {tr("admin_branding_default_chip", "Default")}
                        </button>
                      )}
                    </div>
                    {isLongText ? (
                      <textarea
                        rows={2}
                        value={curVal}
                        onChange={(e) => setLoginTexts((prev) => ({ ...prev, [key]: e.target.value }))}
                        placeholder={defVal}
                        className="w-full rounded-xl border bg-surface2 p-2.5 text-xs text-ink outline-none focus:border-brand resize-none"
                        data-testid={`login-copy-${key}`}
                      />
                    ) : (
                      <input
                        value={curVal}
                        onChange={(e) => setLoginTexts((prev) => ({ ...prev, [key]: e.target.value }))}
                        placeholder={defVal}
                        className="h-9 w-full rounded-xl border bg-surface2 px-3 text-xs text-ink outline-none focus:border-brand"
                        data-testid={`login-copy-${key}`}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <button
        type="button"
        disabled={savingLoginTexts}
        onClick={saveAllWorkspaceAndLogin}
        className="btn-accent mt-5 h-10 px-5 text-sm font-semibold cursor-pointer disabled:opacity-50"
        data-testid="ws-save-btn"
      >
        {savingLoginTexts ? tr("admin_saving_short", "Menyimpan...") : tr("admin_save_btn", "Simpan")}
      </button>
    </Card>
  );
}

export function DivisionsAdmin() {
  const { ws, reloadWs, currentRoomSlug, t: tr } = useApp();
  const rid = currentRoomSlug || ensureAdminCacheRoom();
  const [list, setList] = useState(() => {
    ensureAdminCacheRoom();
    return Array.isArray(ws?.divisions) ? ws.divisions : (DIVISIONS_CACHE || []);
  });
  const [n, setN] = useState("");
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);

  useEffect(() => {
    const activeSlug = ensureAdminCacheRoom();
    api.get("/workspace").then((r) => {
      if (getActiveRoomSlug() !== activeSlug) return;
      const divs = Array.isArray(r.data?.divisions) ? r.data.divisions : [];
      DIVISIONS_CACHE = divs;
      setList(divs);
      try { localStorage.setItem(roomStorageKey("circle_admin_divisions", activeSlug), JSON.stringify(divs)); } catch {}
    }).catch(() => {});
  }, [rid]);

  useEffect(() => {
    if (Array.isArray(ws?.divisions)) {
      const activeSlug = ensureAdminCacheRoom();
      DIVISIONS_CACHE = ws.divisions;
      setList(ws.divisions);
      try { localStorage.setItem(roomStorageKey("circle_admin_divisions", activeSlug), JSON.stringify(ws.divisions)); } catch {}
    }
  }, [ws?.divisions]);

  const save = async (
    nextList,
    msg = tr("admin_divisions_saved", "Daftar divisi, struktur organisasi & grup berhasil diselaraskan!"),
    extraPayload = {}
  ) => {
    const cleaned = Array.from(
      new Set(nextList.map((d) => String(d || "").trim()).filter(Boolean))
    );
    const activeSlug = ensureAdminCacheRoom();
    // 0ms optimistic update
    DIVISIONS_CACHE = cleaned;
    setList(cleaned);
    try { localStorage.setItem(roomStorageKey("circle_admin_divisions", activeSlug), JSON.stringify(cleaned)); } catch {}
    setSaving(true);
    try {
      await api.patch("/workspace", { divisions: cleaned, ...extraPayload });
      const syncRes = await api.post("/org/sync-divisions", { divisions: cleaned }).catch(() => null);
      if (syncRes?.data) {
        if (Array.isArray(syncRes.data.units)) {
          try { localStorage.setItem(roomStorageKey("circle_org_units_cache", activeSlug), JSON.stringify(syncRes.data.units)); } catch {}
        }
        if (Array.isArray(syncRes.data.groups)) {
          try { localStorage.setItem(roomStorageKey("circle_groups_cache", activeSlug), JSON.stringify(syncRes.data.groups)); } catch {}
        }
      }
      await reloadWs();
      toast.success(msg);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  const add = () => {
    const clean = n.trim();
    if (!clean) return;
    if (list.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      return toast.error(tr("admin_divisions_duplicate", "Divisi tersebut sudah ada"));
    }
    const next = [...list, clean];
    setN("");
    save(next, `${tr("admin_divisions_added_prefix", "Divisi")} "${clean}" ${tr("admin_divisions_added_suffix", "ditambahkan & diselaraskan ke Struktur Organisasi dan Grup!")}`);
  };

  const move = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    const next = [...list];
    [next[idx], next[target]] = [next[target], next[idx]];
    setList(next);
  };

  const renameItem = (idx, val) => {
    const next = [...list];
    next[idx] = val;
    setList(next);
  };

  const requestRemoveDivision = (divName, idx) => {
    const cleanName = String(divName || "").trim();
    const nextList = list.filter((_, i) => i !== idx);
    const serverDivs = Array.isArray(ws?.divisions) ? ws.divisions : list;
    const existsOnServer = serverDivs.some((d) => String(d || "").trim().toLowerCase() === cleanName.toLowerCase());
    if (!existsOnServer) {
      setList(nextList);
      return;
    }
    setPendingDelete({
      divisions: [cleanName],
      nextList,
      msg: `${tr("admin_divisions_added_prefix", "Divisi")} "${cleanName}" ${tr("admin_divisions_removed_suffix", "berhasil dihapus & diselaraskan")}`,
    });
  };

  const handleSaveListClick = () => {
    const cleaned = Array.from(new Set(list.map((d) => String(d || "").trim()).filter(Boolean)));
    const serverDivs = Array.isArray(ws?.divisions) ? ws.divisions : [];
    const nextLower = new Set(cleaned.map((d) => d.toLowerCase()));
    const isRenameOnly = serverDivs.length === cleaned.length;
    const removedDivs = !isRenameOnly
      ? serverDivs.filter((d) => d && !nextLower.has(String(d).trim().toLowerCase()))
      : [];
    if (removedDivs.length > 0) {
      setPendingDelete({
        divisions: removedDivs,
        nextList: cleaned,
        msg: tr("admin_divisions_saved", "Daftar divisi, struktur organisasi & grup berhasil diselaraskan!"),
      });
      return;
    }
    save(cleaned);
  };

  return (
    <Card title={tr("admin_divisions_title", "Daftar Divisi & Penyelarasan Struktur Organisasi")} testid="divisions-admin">
      <p className="mb-3 text-xs text-sub">
        {tr("admin_divisions_desc", "Kelola daftar divisi resmi perusahaan. Setiap perubahan divisi di sini otomatis tersinkronisasi dengan halaman Struktur Organisasi, Grup, Employee, dan Direktori Drive.")}
      </p>
      <div className="flex items-center gap-2">
        <input
          value={n}
          onChange={(e) => setN(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder={tr("admin_divisions_placeholder", "Tambah nama divisi baru...")}
          className={`${inp} flex-1 min-w-0`}
          data-testid="division-name-input"
        />
        <button
          type="button"
          onClick={add}
          disabled={saving}
          className="btn-accent h-10 px-5 text-sm font-semibold whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          data-testid="division-add-btn"
        >
          <Plus size={14} className="shrink-0" />
          <span>{tr("admin_add_btn", "Tambah")}</span>
        </button>
      </div>

      <div className="mt-3 space-y-2 max-h-80 overflow-y-auto pr-1">
        {list.map((d, i) => (
          <div
            key={`${d}-${i}`}
            className="flex items-center gap-2 rounded-xl border bg-surface2/60 px-3 py-1.5"
            data-testid={`division-item-${String(d).replace(/\s/g, "-")}`}
          >
            <span className="text-xs font-bold text-sub w-5">{i + 1}.</span>
            <input
              value={d}
              onChange={(e) => renameItem(i, e.target.value)}
              className="h-8 flex-1 rounded-lg border bg-surface px-2.5 text-xs font-semibold text-ink outline-none focus:border-brand"
            />
            <button
              type="button"
              disabled={i === 0}
              onClick={() => move(i, -1)}
              className="text-sub hover:text-ink disabled:opacity-30 p-1 cursor-pointer"
              title={tr("admin_move_up", "Geser ke atas")}
            >
              <ArrowUp size={14} />
            </button>
            <button
              type="button"
              disabled={i === list.length - 1}
              onClick={() => move(i, 1)}
              className="text-sub hover:text-ink disabled:opacity-30 p-1 cursor-pointer"
              title={tr("admin_move_down", "Geser ke bawah")}
            >
              <ArrowDown size={14} />
            </button>
            <button
              type="button"
              onClick={() => requestRemoveDivision(d, i)}
              className="text-sub hover:text-[#FF5364] p-1 cursor-pointer"
              aria-label={`${tr("admin_delete_prefix", "Hapus")} ${d}`}
              data-testid={`division-remove-${String(d).replace(/\s/g, "-")}`}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
        {!list.length && <p className="text-sm text-sub py-2">{tr("admin_divisions_empty", "Belum ada divisi.")}</p>}
      </div>

      <div className="mt-4 flex justify-end border-t pt-3">
        <button
          type="button"
          disabled={saving}
          onClick={handleSaveListClick}
          className="btn-accent h-10 px-5 text-sm font-semibold whitespace-nowrap disabled:opacity-50 cursor-pointer"
          data-testid="divisions-save-btn"
        >
          {saving ? tr("admin_saving_short", "Menyimpan...") : tr("admin_divisions_save_btn", "Simpan & Selaraskan Divisi")}
        </button>
      </div>

      <DivisionDeleteDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(v) => !v && setPendingDelete(null)}
        divisions={pendingDelete?.divisions || []}
        allDivisions={Array.isArray(ws?.divisions) ? ws.divisions : list}
        onConfirm={(reassignTo) =>
          save(pendingDelete.nextList, pendingDelete.msg, {
            removed_divisions: pendingDelete.divisions,
            division_reassign_to: reassignTo || "",
          })
        }
      />
    </Card>
  );
}

export function BoardsNameAdmin() {
  const { boards: ctxBoards, reloadTasks, t: tr } = useApp();
  const [boards, setBoards] = useState(() => (Array.isArray(ctxBoards) ? ctxBoards : []));
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(() => !Array.isArray(ctxBoards) || ctxBoards.length === 0);
  const [savingId, setSavingId] = useState(null);

  const syncDraftsFromList = (list) => {
    setDrafts((prev) => {
      const next = { ...prev };
      list.forEach((b) => {
        if (b?.id) next[b.id] = b.name || "";
      });
      return next;
    });
  };

  useEffect(() => {
    if (Array.isArray(ctxBoards) && ctxBoards.length > 0) {
      setBoards(ctxBoards);
      setDrafts((prev) => {
        const next = { ...prev };
        ctxBoards.forEach((b) => {
          if (b?.id && next[b.id] === undefined) next[b.id] = b.name || "";
        });
        return next;
      });
      setLoading(false);
    }
  }, [ctxBoards]);

  const fetchBoards = async () => {
    try {
      const { data } = await api.get("/boards?all=1");
      const list = Array.isArray(data) ? data.filter((b) => b && b.id !== "brd_1") : [];
      setBoards(list);
      syncDraftsFromList(list);
    } catch (e) {
      toast.error(errMsg(e, tr("admin_boards_load_err", "Gagal memuat daftar board.")));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBoards();
  }, []);

  const isSalesPipelineBoard = (b) =>
    b?.id === "board_sales_pipeline" ||
    b?.system_key === "sales_pipeline" ||
    Boolean(b?.is_protected);

  const divisionBoards = useMemo(
    () => boards.filter((b) => String(b?.id || "").startsWith("brd_div_") || isSalesPipelineBoard(b)),
    [boards]
  );
  const projectBoards = useMemo(
    () => boards.filter((b) => !String(b?.id || "").startsWith("brd_div_") && !isSalesPipelineBoard(b)),
    [boards]
  );

  const handleSaveName = async (b) => {
    const nextName = String(drafts[b.id] ?? "").trim();
    if (!nextName) {
      toast.error(tr("admin_boards_empty_err", "Nama board tidak boleh kosong."));
      return;
    }
    if (nextName === String(b.name || "").trim()) return;
    setSavingId(b.id);
    try {
      const { data } = await api.patch(`/boards/${b.id}`, { name: nextName });
      setBoards((prev) => prev.map((x) => (x.id === b.id ? { ...x, ...(data || {}), name: nextName } : x)));
      setDrafts((prev) => ({ ...prev, [b.id]: nextName }));
      toast.success(`${tr("admin_boards_renamed_prefix", "Nama board diubah menjadi")} "${nextName}"`);
      reloadTasks?.({ silent: true });
    } catch (e) {
      toast.error(errMsg(e, tr("admin_boards_rename_err", "Gagal mengubah nama board.")));
    } finally {
      setSavingId(null);
    }
  };

  const handleResetDivisionName = async (b) => {
    setSavingId(b.id);
    try {
      const { data } = await api.patch(`/boards/${b.id}`, { reset_name: true });
      const fallbackDefault = isSalesPipelineBoard(b) ? "Sales Pipeline" : (b.department || b.name);
      const resetName = data?.name || fallbackDefault;
      setBoards((prev) => prev.map((x) => (x.id === b.id ? { ...x, ...(data || {}), name: resetName, custom_name_set: false } : x)));
      setDrafts((prev) => ({ ...prev, [b.id]: resetName }));
      toast.success(`${tr("admin_boards_reset_prefix", "Nama board dikembalikan ke")} "${resetName}"`);
      reloadTasks?.({ silent: true });
    } catch (e) {
      toast.error(errMsg(e, tr("admin_boards_reset_err", "Gagal mereset nama board.")));
    } finally {
      setSavingId(null);
    }
  };

  const renderRow = (b, isDiv) => {
    const val = drafts[b.id] ?? b.name ?? "";
    const isDirty = val.trim() !== String(b.name || "").trim() && val.trim().length > 0;
    const isProtected = isSalesPipelineBoard(b);
    const defaultDivName = isProtected ? "Sales Pipeline" : b.department;
    const canReset = isDiv && defaultDivName && String(b.name || "").trim() !== String(defaultDivName || "").trim();
    const busy = savingId === b.id;

    return (
      <div
        key={b.id}
        className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-xl border border-border bg-surface2/60 px-3 py-2"
        data-testid={`board-name-row-${b.id}`}
      >
        <div className="flex items-center gap-2.5 flex-1 min-w-0">
          <span
            className="h-3 w-3 shrink-0 rounded-full ring-2 ring-surface"
            style={{ backgroundColor: b.color || "#3B82F6" }}
          />
          <input
            value={val}
            onChange={(e) => setDrafts((prev) => ({ ...prev, [b.id]: e.target.value }))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && isDirty && !busy) {
                e.preventDefault();
                handleSaveName(b);
              }
            }}
            placeholder={tr("admin_boards_name_placeholder", "Nama board...")}
            className="h-8 flex-1 min-w-0 rounded-lg border border-border bg-surface px-2.5 text-xs font-semibold text-ink outline-none focus:border-brand"
            data-testid={`board-name-input-${b.id}`}
          />
        </div>
        <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 flex-wrap">
          {isDiv ? (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center rounded-md border border-border bg-surface px-2 py-0.5 text-[10px] font-semibold text-sub">
                {tr("admin_boards_div_badge", "Divisi:")} {b.department || (isProtected ? "Sales" : tr("admin_boards_div_general", "Umum"))}
              </span>
              {isProtected && (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-300/70 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                  <Lock size={10} />
                  {tr("admin_boards_sales_badge", "Bawaan Sales Pipeline")}
                </span>
              )}
            </div>
          ) : isProtected ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-amber-300/70 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
              <Lock size={10} />
              {tr("admin_boards_sales_badge", "Bawaan Sales Pipeline")}
            </span>
          ) : (
            <span className="inline-flex items-center rounded-md border border-border bg-surface px-2 py-0.5 text-[10px] font-semibold text-sub">
              {tr("admin_boards_project_badge", "Proyek & Kolaborasi")}
            </span>
          )}
          {canReset && (
            <button
              type="button"
              disabled={busy}
              onClick={() => handleResetDivisionName(b)}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-2 text-[11px] font-semibold text-sub hover:text-ink disabled:opacity-50 cursor-pointer"
              title={`${tr("admin_boards_reset_tooltip", "Kembalikan ke nama divisi")} (${defaultDivName})`}
              data-testid={`board-name-reset-${b.id}`}
            >
              <RotateCcw size={12} />
              <span className="hidden sm:inline">{tr("admin_reset_btn", "Reset")}</span>
            </button>
          )}
          <button
            type="button"
            disabled={!isDirty || busy}
            onClick={() => handleSaveName(b)}
            className={`inline-flex h-8 items-center gap-1 rounded-lg px-3 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              isDirty
                ? "btn-accent"
                : "border border-border bg-surface text-sub opacity-50 cursor-not-allowed"
            }`}
            data-testid={`board-name-save-${b.id}`}
          >
            <Check size={12} />
            <span>{busy ? tr("admin_saving_short", "Menyimpan...") : tr("admin_save_btn", "Simpan")}</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <Card title={tr("admin_boards_title", "Pengaturan Nama Board")} testid="boards-name-admin">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-sub">
          {tr("admin_boards_desc", "Atur nama tampilan untuk setiap board divisi maupun board proyek/kolaborasi. Nama proyek yang terhubung otomatis ikut diperbarui.")}
        </p>
        <button
          type="button"
          onClick={fetchBoards}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[11px] font-semibold text-sub hover:text-ink cursor-pointer"
        >
          <RefreshCw size={12} />
          <span>{tr("admin_reload_btn", "Muat Ulang")}</span>
        </button>
      </div>

      {loading ? (
        <div className="py-6 text-center text-xs text-sub">{tr("admin_boards_loading", "Memuat daftar board...")}</div>
      ) : (
        <div className="space-y-5">
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-sub">
              {tr("admin_boards_div_section", "Board Divisi")} ({divisionBoards.length})
            </p>
            <div className="space-y-2">
              {divisionBoards.length > 0 ? (
                divisionBoards.map((b) => renderRow(b, true))
              ) : (
                <p className="text-xs text-sub py-2">{tr("admin_boards_div_empty", "Belum ada board divisi.")}</p>
              )}
            </div>
          </div>

          <div className="border-t border-border pt-4">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-sub">
              {tr("admin_boards_proj_section", "Board Proyek & Kolaborasi")} ({projectBoards.length})
            </p>
            <div className="space-y-2">
              {projectBoards.length > 0 ? (
                projectBoards.map((b) => renderRow(b, false))
              ) : (
                <p className="text-xs text-sub py-2">{tr("admin_boards_proj_empty", "Belum ada board proyek atau kolaborasi.")}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}

function ColorSwatch({ value, onSave, testid }) {
  const { t: tr } = useApp();
  const [c, setC] = useState(value);
  const timer = useRef(null);
  useEffect(() => { setC(value); }, [value]);
  const change = (v) => { setC(v); clearTimeout(timer.current); timer.current = setTimeout(() => v.toLowerCase() !== value.toLowerCase() && onSave(v), 200); };
  return <input type="color" value={c} onChange={(e) => change(e.target.value)} className="h-8 w-8" aria-label={tr("admin_item_color_aria", "Warna item")} data-testid={testid} />;
}

export function ItemTypesAdmin() {
  const { ws, reloadWs, t: tr } = useApp();
  const [n, setN] = useState("");
  const [color, setColor] = useState("#2563EB");
  const rawList = Array.isArray(ws?.item_types) && (ws.item_types.length > 0 || ws?.item_types_configured) ? ws.item_types : DEFAULT_ITEM_TYPES;
  const combinedMap = new Map();
  rawList.forEach((i) => i?.name && combinedMap.set(i.name.toLowerCase(), i));
  const list = Array.from(combinedMap.values());

  const save = (l, msg) => run(() => api.patch("/workspace", { item_types: l, item_types_configured: true }), msg).then(reloadWs);
  const add = () => {
    const trimmed = n.trim();
    if (!trimmed) return;
    const isDark = isDarkHex(color);
    return run(
      () => api.post("/item-types", {
        name: trimmed,
        color,
        text_color: isDark ? "#FFFFFF" : "#1E293B",
        border_color: color
      }),
      tr("admin_item_added", "Item ditambahkan")
    ).then(() => { setN(""); reloadWs(); });
  };
  return (
    <Card title={tr("admin_item_types_title", "Jenis Item Tugas")} testid="item-types-admin">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-sub">{tr("admin_item_types_desc", "Daftar jenis item resmi dan kustom untuk tugas. Anda dapat menambah jenis item baru, mengatur warna, atau menghapusnya.")}</p>
        <button
          type="button"
          onClick={() => save(DEFAULT_ITEM_TYPES, tr("admin_item_types_reset_msg", "Daftar jenis item direset ke 13 standar"))}
          className="rounded-full border px-3 py-1 text-[11px] font-semibold text-sub hover:border-brand hover:text-brand transition-colors cursor-pointer"
          data-testid="item-type-reset-btn"
        >
          {tr("admin_item_types_reset_btn", "Reset Default (13 Item)")}
        </button>
      </div>
      <div className="flex items-center gap-2">
        <input value={n} onChange={(e) => setN(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} placeholder={tr("admin_item_name_placeholder", "Nama item baru...")} className={`${inp} flex-1 min-w-0`} data-testid="item-type-name-input" />
        <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-10 w-10 shrink-0 cursor-pointer rounded-lg border p-1" title={tr("admin_item_color_pick", "Pilih warna item")} />
        <button type="button" onClick={add} className="btn-accent h-10 px-5 text-sm font-semibold whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5 cursor-pointer" data-testid="item-type-add-btn"><Plus size={14} className="shrink-0" /><span>{tr("admin_add_btn", "Tambah")}</span></button>
      </div>
      <div className="mt-3 divide-y max-h-96 overflow-y-auto pr-1">{list.map((it, i) => (
        <div key={it.name} className="flex items-center gap-3 py-2" data-testid={`item-type-row-${it.name.replace(/\s/g, "-")}`}>
          <ColorSwatch
            value={it.color}
            onSave={(c) => save(
              list.map((x, j) => (j === i ? { ...x, color: c, text_color: isDarkHex(c) ? "#FFFFFF" : "#1E293B", border_color: c } : x)),
              tr("admin_color_saved", "Warna disimpan")
            )}
            testid={`item-type-color-${it.name.replace(/\s/g, "-")}`}
          />
          <span className="flex-1"><ItemChip name={it.name} /></span>
          <button onClick={() => save(list.filter((_, j) => j !== i), tr("admin_item_deleted", "Item dihapus"))} className="text-sub hover:text-rose-500 cursor-pointer" aria-label={`${tr("admin_delete_prefix", "Hapus")} ${it.name}`} data-testid={`item-type-remove-${it.name.replace(/\s/g, "-")}`}><Trash2 size={14} /></button>
        </div>))}</div>
    </Card>
  );
}

export function LabelsAdmin() {
  const { labels, reloadLabels, isManager, t: tr } = useApp();
  const [n, setN] = useState({ name: "", color: "#2F7DE1", description: "" });
  return (
    <Card title={tr("admin_labels_title", "Brand & Label")} testid="labels-admin">
      <div className="mb-4 flex flex-wrap gap-2"><input value={n.name} onChange={(e) => setN({ ...n, name: e.target.value })} placeholder={tr("admin_labels_name_placeholder", "Nama label")} className={`${inp} flex-1`} data-testid="label-name-input" /><input type="color" value={n.color} onChange={(e) => setN({ ...n, color: e.target.value })} className="h-10 w-12" aria-label={tr("admin_color_aria", "Warna")} /><input value={n.description} onChange={(e) => setN({ ...n, description: e.target.value })} placeholder={tr("admin_labels_desc_placeholder", "Deskripsi")} className={`${inp} flex-1`} />
        <button onClick={() => run(() => api.post("/labels", n), tr("admin_labels_created", "Label berhasil dibuat")).then((ok) => { if (ok) { setN({ name: "", color: "#2F7DE1", description: "" }); reloadLabels(); } })} className="btn-accent h-10 px-4 text-sm font-semibold" data-testid="label-create-btn"><Plus size={14} /></button></div>
      <div className="divide-y">{labels.map((l) => (
        <div key={l.id} className="flex flex-wrap items-center gap-2 py-2" data-testid={`label-row-${l.id}`}>
          <input type="color" value={l.color} disabled={!isManager} onChange={(e) => run(() => api.patch(`/labels/${l.id}`, { color: e.target.value })).then(reloadLabels)} className="h-8 w-8" aria-label={tr("admin_labels_color_aria", "Warna label")} data-testid={`label-color-${l.id}`} />
          <input defaultValue={l.name} disabled={!isManager} onBlur={(e) => e.target.value !== l.name && run(() => api.patch(`/labels/${l.id}`, { name: e.target.value }), tr("admin_labels_updated", "Nama label diperbarui")).then(reloadLabels)} className="h-9 w-40 rounded-lg border bg-surface2 px-3 text-sm" data-testid={`label-name-${l.id}`} />
          <LabelChip label={l} small /><span className="flex-1 truncate text-xs text-sub">{l.description}</span>
          {isManager && <><button onClick={() => run(() => api.patch(`/labels/${l.id}`, { archived: !l.archived }), l.archived ? tr("admin_labels_restored", "Label dipulihkan") : tr("admin_labels_archived", "Label diarsipkan")).then(reloadLabels)} className="text-xs font-semibold text-sub" data-testid={`label-archive-${l.id}`}>{l.archived ? tr("admin_labels_restore_btn", "Pulihkan") : tr("admin_labels_archive_btn", "Arsipkan")}</button>
            <button onClick={() => run(() => api.delete(`/labels/${l.id}`), tr("admin_labels_deleted", "Label dihapus")).then(reloadLabels)} className="text-rose-500" aria-label={tr("admin_labels_delete_aria", "Hapus label")} data-testid={`label-delete-${l.id}`}><Trash2 size={14} /></button></>}
        </div>))}</div>
    </Card>
  );
}

export function StatusesAdmin() {
  const { me, ws, users, boards, reloadWs, t: tr } = useApp();
  const isSuperAdmin = me?.role === "super_admin";
  const myDivision = String(me?.department || "").trim();

  const allDivisions = useMemo(() => {
    const list = collectWorkspaceDivisions(ws, users, boards);
    if (myDivision && !list.some((d) => d.toLowerCase() === myDivision.toLowerCase())) {
      list.push(myDivision);
      list.sort((a, b) => a.localeCompare(b, "id"));
    }
    return list;
  }, [ws, users, boards, myDivision]);

  const [selectedScope, setSelectedScope] = useState(() =>
    isSuperAdmin ? "__default__" : (myDivision || "__default__")
  );
  const [saving, setSaving] = useState(false);

  // Enforce strict own-division lock for non-super-admins
  const activeScope = isSuperAdmin ? selectedScope : myDivision;
  const isDefaultScope = isSuperAdmin && activeScope === "__default__";

  const hasCustomForActive = useMemo(() => {
    if (isDefaultScope || !activeScope) return false;
    return Boolean(findDivisionStatusEntry(ws?.division_task_statuses, activeScope));
  }, [isDefaultScope, activeScope, ws?.division_task_statuses]);

  const resolvedServerStatuses = useMemo(() => {
    if (isDefaultScope) return normalizeTaskStatusList(ws?.task_statuses, true);
    if (!activeScope) return normalizeTaskStatusList(ws?.task_statuses, true);
    return getDivisionTaskStatuses(ws, activeScope);
  }, [isDefaultScope, activeScope, ws]);

  const [list, setList] = useState(() => resolvedServerStatuses);

  useEffect(() => {
    setList(resolvedServerStatuses);
  }, [resolvedServerStatuses]);

  const mv = (i, d) => {
    const l = [...list];
    [l[i], l[i + d]] = [l[i + d], l[i]];
    setList(l);
  };

  const handleSave = async () => {
    if (list.length === 0) {
      toast.error(tr("admin_statuses_min_err", "Minimal harus ada 1 status tugas."));
      return;
    }
    const invalid = list.some((s) => !String(s.name || "").trim());
    if (invalid) {
      toast.error(tr("admin_statuses_empty_name_err", "Nama status tidak boleh kosong."));
      return;
    }
    setSaving(true);
    try {
      const payload = isDefaultScope
        ? { division: "__default__", task_statuses: list }
        : { division: activeScope, task_statuses: list };
      await api.put("/settings/task-config", payload);
      await reloadWs();
      toast.success(
        isDefaultScope
          ? tr("admin_statuses_saved_default", "Status default workspace berhasil disimpan!")
          : `${tr("admin_statuses_saved_div_prefix", "Status tugas divisi")} ${activeScope} ${tr("admin_statuses_saved_div_suffix", "berhasil disimpan!")}`
      );
    } catch (e) {
      toast.error(errMsg(e, tr("admin_statuses_save_err", "Gagal menyimpan status tugas")));
    } finally {
      setSaving(false);
    }
  };

  const handleResetToDefault = async () => {
    if (isDefaultScope || !activeScope) return;
    setSaving(true);
    try {
      await api.put("/settings/task-config", { division: activeScope, reset_to_default: true });
      await reloadWs();
      toast.success(`${tr("admin_statuses_reset_prefix", "Status divisi")} ${activeScope} ${tr("admin_statuses_reset_suffix", "dikembalikan ke Default Workspace.")}`);
    } catch (e) {
      toast.error(errMsg(e, tr("admin_statuses_reset_err", "Gagal mereset status divisi")));
    } finally {
      setSaving(false);
    }
  };

  if (!isSuperAdmin && !myDivision) {
    return (
      <Card title={tr("admin_statuses_title", "Status Tugas")} testid="statuses-admin">
        <div className="rounded-xl border border-border bg-surface2/60 p-4 text-sm text-sub">
          {tr("admin_statuses_no_div_notice", "Akun Anda belum memiliki divisi yang ditetapkan. Hubungi Super Admin untuk menetapkan divisi Anda terlebih dahulu.")}
        </div>
      </Card>
    );
  }

  return (
    <Card title={tr("admin_statuses_title", "Status Tugas")} testid="statuses-admin">
      {/* Division Scope Header */}
      <div className="mb-4 rounded-2xl border border-border/80 bg-surface2/55 p-3.5">
        {isSuperAdmin ? (
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
                <Building2 size={14} className="text-brand shrink-0" />
                <span>{tr("admin_statuses_pick_div", "Pilih Divisi")}</span>
              </div>
              <p className="mt-0.5 text-[11px] text-sub">
                {tr("admin_statuses_pick_div_desc", "Super Admin dapat mengatur status default maupun status khusus untuk masing-masing divisi.")}
              </p>
            </div>
            <div className="sm:w-64 shrink-0">
              <AppSelect
                value={activeScope}
                onChange={(e) => setSelectedScope(e.target.value)}
                className="h-10 w-full rounded-xl border border-border bg-surface px-3 text-xs sm:text-sm font-semibold text-ink"
                data-testid="status-division-select"
              >
                <option value="__default__">{tr("admin_statuses_default_opt", "Default Workspace (Semua Divisi)")}</option>
                {allDivisions.map((divName) => {
                  const isCustom = Boolean(findDivisionStatusEntry(ws?.division_task_statuses, divName));
                  return (
                    <option key={divName} value={divName}>
                      {tr("admin_statuses_div_prefix", "Divisi")} {divName}{isCustom ? ` (${tr("admin_statuses_tag_custom", "Kustom")})` : ` (${tr("admin_statuses_tag_default", "Default")})`}
                    </option>
                  );
                })}
              </AppSelect>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
                <Building2 size={15} />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-ink">{tr("admin_statuses_div_prefix", "Divisi")} {myDivision}</span>
                  <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-1.5 py-0.5 text-[10px] font-semibold text-sub">
                    <Lock size={10} /> {tr("admin_statuses_your_div", "Divisi Anda")}
                  </span>
                </div>
                <p className="text-[11px] text-sub">
                  {tr("admin_statuses_your_div_desc", "Perubahan status tugas hanya berlaku untuk divisi Anda sendiri.")}
                </p>
              </div>
            </div>
            <span
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                hasCustomForActive
                  ? "bg-brand/10 text-brand"
                  : "bg-surface text-sub border border-border"
              }`}
            >
              {hasCustomForActive ? tr("admin_statuses_custom_active", "Status Kustom Aktif") : tr("admin_statuses_follow_default", "Mengikuti Default")}
            </span>
          </div>
        )}

        {!isDefaultScope && activeScope && (
          <p className="mt-2.5 border-t border-border/60 pt-2 text-[11px] text-sub">
            {hasCustomForActive
              ? `${tr("admin_statuses_div_prefix", "Divisi")} ${activeScope} ${tr("admin_statuses_using_custom_desc", "sedang menggunakan status tugas kustom.")}`
              : `${tr("admin_statuses_div_prefix", "Divisi")} ${activeScope} ${tr("admin_statuses_using_default_desc", "saat ini mengikuti status Default Workspace. Klik Simpan untuk menerapkan status khusus divisi ini.")}`}
          </p>
        )}
      </div>

      {/* Status List Editor */}
      <div className="space-y-2">
        {list.map((s, i) => (
          <div key={s.key || i} className="flex flex-wrap items-center gap-2">
            <input
              type="color"
              value={s.color || "#F0F4FA"}
              onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)))}
              className="h-9 w-9 rounded-md cursor-pointer"
              aria-label={tr("admin_statuses_color_aria", "Warna status")}
            />
            <input
              value={s.name}
              onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
              className={`${inp} flex-1 min-w-[160px]`}
              data-testid={`status-name-${s.key || i}`}
            />
            <label className="flex items-center gap-1.5 text-xs select-none cursor-pointer">
              <input
                type="checkbox"
                checked={!!s.is_done}
                onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, is_done: e.target.checked } : x)))}
                className="accent-[var(--c-accent)]"
              />
              {tr("admin_statuses_done_label", "Selesai")}
            </label>
            <button
              type="button"
              disabled={!i}
              onClick={() => mv(i, -1)}
              className="text-sub hover:text-ink disabled:opacity-30 cursor-pointer"
              aria-label={tr("admin_move_up", "Geser ke atas")}
            >
              <ArrowUp size={14} />
            </button>
            <button
              type="button"
              disabled={i === list.length - 1}
              onClick={() => mv(i, 1)}
              className="text-sub hover:text-ink disabled:opacity-30 cursor-pointer"
              aria-label={tr("admin_move_down", "Geser ke bawah")}
            >
              <ArrowDown size={14} />
            </button>
            <button
              type="button"
              disabled={list.length <= 1}
              onClick={() => setList(list.filter((_, j) => j !== i))}
              className="text-rose-500 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
              aria-label={tr("admin_statuses_delete_aria", "Hapus status")}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>

      {/* Actions */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() =>
            setList([
              ...list,
              {
                key: `st_${Date.now().toString(36)}`,
                name: tr("admin_statuses_new_default_name", "Status baru"),
                color: "#EEE6FF",
                is_done: false,
              },
            ])
          }
          className="btn-ghost h-10 border px-4 text-sm font-semibold"
          data-testid="add-status-btn"
        >
          {tr("admin_statuses_add_btn", "Tambah Status")}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="btn-accent h-10 px-5 text-sm font-semibold disabled:opacity-60"
          data-testid="save-statuses-btn"
        >
          {saving ? tr("admin_saving_short", "Menyimpan...") : tr("admin_save_btn", "Simpan")}
        </button>
        {!isDefaultScope && hasCustomForActive && (
          <button
            type="button"
            disabled={saving}
            onClick={handleResetToDefault}
            className="btn-ghost h-10 border px-3.5 text-xs sm:text-sm font-semibold text-sub hover:text-ink inline-flex items-center gap-1.5 ml-auto"
            data-testid="reset-division-statuses-btn"
          >
            <RotateCcw size={13} />
            {tr("admin_statuses_reset_btn", "Reset ke Default")}
          </button>
        )}
      </div>
    </Card>
  );
}

const TYPES = ["short_text", "long_text", "email", "phone", "date", "dropdown", "multi_select", "url", "boolean", "location"];
const STD_FIELD_LABELS = { email: "Email", phone: "No. Telepon", employee_id: "ID Employee", employment_status: "Status Kepegawaian", join_date: "Tanggal Bergabung" };
export function ProfileFieldsAdmin() {
  const { ws, reloadWs, t: tr } = useApp();
  const [fields, setFields] = useState(ws?.profile_fields || []);
  const [vis, setVis] = useState(ws?.field_visibility || {});
  useEffect(() => {
    setFields(ws?.profile_fields || []);
    setVis(ws?.field_visibility || {});
  }, [ws?.profile_fields, ws?.field_visibility]);
  const upd = (i, p) => setFields(fields.map((f, j) => (j === i ? { ...f, ...p } : f)));
  const mv = (i, d) => { const l = [...fields]; [l[i], l[i + d]] = [l[i + d], l[i]]; setFields(l); };
  const stdFieldLabel = (k) => tr(`admin_profile_std_${k}`, STD_FIELD_LABELS[k] || k);
  const V = ({ value, onChange, testid }) => <AppSelect value={value} onChange={(e) => onChange(e.target.value)} className="h-9 rounded-xl border bg-surface2 px-3 text-xs font-medium" data-testid={testid}><option value="everyone">{tr("admin_profile_vis_everyone", "Semua Orang")}</option><option value="managers">{tr("admin_profile_vis_managers", "Manajer")}</option><option value="admins">{tr("admin_profile_vis_admins", "Hanya Admin")}</option></AppSelect>;
  return (
    <Card title={tr("admin_profile_fields_title", "Kolom Profil Employee")} testid="profile-fields-admin">
      <p className="mb-2 text-xs font-semibold text-sub">{tr("admin_profile_std_heading", "Visibilitas kolom standar")}</p>
      <div className="mb-5 grid gap-2 sm:grid-cols-2">{["email", "phone", "employee_id", "employment_status", "join_date"].map((k) => <div key={k} className="flex items-center justify-between rounded-xl bg-surface2 px-3 py-2 text-sm">{stdFieldLabel(k)}<V value={vis[k] || "everyone"} onChange={(v) => setVis({ ...vis, [k]: v })} testid={`vis-${k}`} /></div>)}</div>
      <p className="mb-2 text-xs font-semibold text-sub">{tr("admin_profile_custom_heading", "Kolom kustom")}</p>
      <div className="space-y-2">{fields.map((f, i) => (
        <div key={f.key || i} className="flex flex-wrap items-center gap-2 rounded-xl border p-2">
          <input value={f.name} onChange={(e) => upd(i, { name: e.target.value })} className="h-9 flex-1 rounded-lg border bg-surface2 px-3 text-sm" data-testid={`cf-name-${i}`} />
          <AppSelect value={f.type} onChange={(e) => upd(i, { type: e.target.value })} className="h-9 rounded-xl border bg-surface2 px-3 text-xs font-medium">{TYPES.map((t) => <option key={t} value={t}>{t.replace("_", " ")}</option>)}</AppSelect>
          {["dropdown", "multi_select"].includes(f.type) && <input defaultValue={(f.options || []).join(", ")} onBlur={(e) => upd(i, { options: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} placeholder={tr("admin_profile_options_placeholder", "Opsi, pisahkan dengan koma")} className="h-9 rounded-lg border bg-surface2 px-3 text-xs" />}
          <V value={f.visibility} onChange={(v) => upd(i, { visibility: v })} />
          <button type="button" disabled={!i} onClick={() => mv(i, -1)} className="text-sub disabled:opacity-30" aria-label={tr("admin_move_up", "Geser ke atas")}><ArrowUp size={14} /></button>
          <button type="button" onClick={() => setFields(fields.filter((_, j) => j !== i))} className="text-rose-500" aria-label={tr("admin_profile_delete_aria", "Hapus kolom")}><Trash2 size={14} /></button>
        </div>))}</div>
      <div className="mt-3 flex gap-2"><button type="button" onClick={() => setFields([...fields, { key: `cf_${Date.now()}`, name: tr("admin_profile_new_col_name", "Kolom baru"), type: "short_text", visibility: "everyone", options: [] }])} className="btn-ghost h-10 border px-4 text-sm font-semibold" data-testid="add-profile-field-btn">{tr("admin_profile_add_col_btn", "Tambah Kolom")}</button>
        <button type="button" onClick={() => run(() => api.put("/settings/profile-fields", { fields, field_visibility: vis }), tr("admin_profile_saved", "Kolom profil berhasil disimpan!")).then(reloadWs)} className="btn-accent h-10 px-4 text-sm font-semibold" data-testid="save-profile-fields-btn">{tr("admin_save_btn", "Simpan")}</button></div>
    </Card>
  );
}

export function StickersAdmin() {
  const { subscribe, currentRoomSlug, t: tr } = useApp();
  const [name, setName] = useState("");
  const [data, setData] = useState(() => {
    ensureAdminCacheRoom();
    return STICKERS_CACHE;
  });
  const load = () => {
    const activeSlug = ensureAdminCacheRoom();
    api.get("/stickers").then((r) => { 
      if (getActiveRoomSlug() !== activeSlug) return;
      setData(r.data); 
      STICKERS_CACHE = r.data;
      try { localStorage.setItem(roomStorageKey("circle_admin_stickers_data", activeSlug), JSON.stringify(r.data)); } catch {}
    }).catch(() => {});
  };
  useEffect(() => {
    load();
    return subscribe?.((e) => {
      if (e?.type === "stickers:changed") load();
    });
  }, [subscribe, currentRoomSlug]);

  const handleCreatePack = async () => {
    if (!name.trim()) return toast.error(tr("admin_stickers_empty_err", "Ketik nama paket stiker"));
    try {
      await api.post("/sticker-packs", { name: name.trim(), category: name.trim() });
      toast.success(`${tr("admin_stickers_created_prefix", "Paket stiker")} "${name.trim()}" ${tr("admin_stickers_created_suffix", "berhasil dibuat")}`);
      setName("");
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const handleDeleteSticker = async (stkId) => {
    try {
      await api.delete(`/stickers/${stkId}`);
      toast.success(tr("admin_stickers_deleted", "Stiker berhasil dihapus"));
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <Card title={tr("admin_stickers_title", "Paket & Perpustakaan Stiker Workspace")} testid="stickers-admin">
      <div className="space-y-4">
        <p className="text-xs text-sub leading-relaxed">
          {tr("admin_stickers_desc", "Kelola paket stiker dan perpustakaan stiker aslispace. Anggota tim juga dapat membuat stiker custom sendiri secara langsung dari sticker picker di obrolan chat.")}
        </p>

        <div className="flex gap-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={tr("admin_stickers_placeholder", "Nama paket stiker baru (mis. Marketing Memes, Squad Reactions)")}
            className={`${inp} flex-1 text-xs`}
            data-testid="pack-name-input"
          />
          <button
            type="button"
            onClick={handleCreatePack}
            className="btn-accent h-10 px-4 text-xs font-bold shrink-0"
            data-testid="pack-create-btn"
          >
            {tr("admin_stickers_create_btn", "Buat Paket")}
          </button>
        </div>

        <div>
          <h4 className="text-xs font-bold text-sub mb-2">{tr("admin_stickers_active_packs", "Paket Stiker Aktif")} ({data?.packs?.length || 0}):</h4>
          <ul className="grid gap-2 sm:grid-cols-2">
            {(data?.packs || []).map((p) => {
              const count = (data?.stickers || []).filter((s) => s.pack_id === p.id || s.category === p.category).length;
              return (
                <li key={p.id} className="rounded-xl border bg-surface2 px-3 py-2 text-xs flex items-center justify-between">
                  <div>
                    <span className="font-bold text-ink">{p.name}</span>
                    <span className="ml-1.5 text-[11px] text-sub">({count} {tr("admin_stickers_unit", "stiker")})</span>
                  </div>
                  <span className="text-[10px] font-semibold text-sub rounded-full bg-surface px-2 py-0.5 border">
                    {p.workspace_id === "global" ? tr("admin_stickers_system_pack", "Bawaan Sistem") : tr("admin_stickers_custom_pack", "Paket Custom")}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Custom Stickers Section */}
        <div>
          <h4 className="text-xs font-bold text-sub mb-2">{tr("admin_stickers_total_label", "Total Stiker Tersedia")} ({(data?.stickers || []).length}):</h4>
          <div className="flex flex-wrap gap-2 max-h-60 overflow-y-auto p-2 rounded-xl border bg-surface2/30">
            {(data?.stickers || []).map((s) => (
              <div key={s.id} className="relative group flex items-center justify-center p-1.5 rounded-xl border bg-surface shadow-2xs">
                {s.file_id ? (
                  <img src={fileUrl(s.file_id)} alt={s.name} className="h-7 w-7 rounded-lg object-cover" />
                ) : (
                  <span className="text-2xl">{s.emoji || "✨"}</span>
                )}
                <span className="text-[9px] font-extrabold max-w-[70px] truncate ml-1 text-ink">{s.name}</span>
                {(s.category === "Custom" || s.category === "Kustom" || s.pack_id === "pk_custom") && (
                  <button
                    type="button"
                    onClick={() => handleDeleteSticker(s.id)}
                    className="ml-1 text-sub hover:text-rose-500 text-xs font-bold"
                    title={tr("admin_stickers_delete_tooltip", "Hapus stiker")}
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </Card>
  );
}

export function AssistantBranding() {
  const { ws, reloadWs, isAdmin, t: tr } = useApp();
  const [name, setName] = useState(ws.assistant_name || "Asli");
  const [avatar, setAvatar] = useState(ws.assistant_avatar || "");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    setName(ws.assistant_name || "Asli");
    setAvatar(ws.assistant_avatar || "");
  }, [ws]);

  if (!isAdmin) return null;

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadFile(file);
      const fileId = res.id || res.file_id || res.data?.id;
      if (!fileId) throw new Error(tr("admin_assistant_file_id_err", "ID file tidak ditemukan."));
      const uploadedUrl = fileUrl(fileId);
      setAvatar(uploadedUrl);
      await api.patch("/workspace", { assistant_avatar: uploadedUrl });
      toast.success(tr("admin_assistant_avatar_saved", "Foto profil chatbot berhasil diperbarui & disimpan!"));
      reloadWs();
    } catch (e) {
      toast.error(errMsg(e, tr("admin_assistant_upload_err", "Gagal mengunggah foto")));
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleReset = async () => {
    setAvatar("");
    try {
      await api.patch("/workspace", { assistant_avatar: "" });
      toast.success(tr("admin_assistant_avatar_reset", "Foto profil dikembalikan ke default"));
      reloadWs();
    } catch (e) {
      toast.error(errMsg(e, tr("admin_assistant_reset_err", "Gagal mereset foto profil")));
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      await api.patch("/workspace", { assistant_name: name, assistant_avatar: avatar });
      toast.success(tr("admin_assistant_saved", "Pengaturan Asisten ASLI berhasil disimpan!"));
      reloadWs();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  const defaultAvatar = "https://api.dicebear.com/7.x/bottts/svg?seed=aslispace&backgroundColor=FF5364";
  const displayAvatar = avatar || defaultAvatar;

  return (
    <Card title={tr("admin_assistant_title", "Pengaturan Asisten ASLI")} testid="assistant-branding-card">
      {/* Bot Avatar Section - Matches Workspace Identity & Branding card style */}
      <div className="mb-5 flex flex-wrap items-center gap-4 rounded-2xl border bg-surface2/50 p-4">
        <img
          src={displayAvatar}
          alt={name}
          className="h-14 w-14 rounded-2xl object-cover shadow-sm border bg-surface"
          onError={(e) => { e.currentTarget.src = defaultAvatar; }}
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">{tr("admin_assistant_avatar_title", "Foto Profil / Avatar Assistant")}</p>
          <p className="text-xs text-sub">{tr("admin_assistant_avatar_desc", "Foto profil asisten AI yang muncul pada obrolan pesan, notifikasi, dan tugas.")}</p>
          <div className="mt-2 flex items-center gap-3">
            <input type="file" ref={fileInputRef} onChange={handleUpload} accept="image/*" className="hidden" />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="cursor-pointer rounded-xl bg-brand px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:opacity-90 transition-opacity disabled:opacity-50"
              data-testid="upload-bot-avatar-btn"
            >
              {uploading ? tr("admin_uploading", "Mengunggah...") : tr("admin_assistant_upload_btn", "Ubah Foto Profil Bot")}
            </button>
            {avatar && (
              <button
                type="button"
                onClick={handleReset}
                className="text-xs text-sub hover:underline"
                data-testid="reset-bot-avatar-btn"
              >
                {tr("admin_assistant_use_default_btn", "Pakai Default")}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Bot Name & Save Settings */}
      <div className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-semibold text-sub">{tr("admin_assistant_name_label", "Nama Asisten AI")}</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={tr("admin_assistant_name_placeholder", "Mis. Asli, Assistant, Soni")}
            className="h-10 w-full rounded-xl border bg-surface2 px-3 text-sm outline-none font-medium"
            data-testid="assistant-name-input"
          />
        </div>
        <button
          type="button"
          onClick={save}
          disabled={saving || uploading}
          className="btn-accent h-10 px-5 rounded-xl text-xs font-bold disabled:opacity-50"
          data-testid="assistant-save-btn"
        >
          {saving ? tr("admin_saving_short", "Menyimpan...") : tr("admin_assistant_save_btn", "Simpan Perubahan Assistant")}
        </button>
      </div>
    </Card>
  );
}

export function MarketplaceSettingsCard({ compact = false }) {
  const { me, ws, setSession, reloadWs, subscribe, t: tr } = useApp();
  const isSuperAdmin = me?.role === "super_admin";
  const enabled = ws?.marketplace_enabled !== false;

  const [saving, setSaving] = useState(false);
  const [togglingEnabled, setTogglingEnabled] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [simulatingWh, setSimulatingWh] = useState(false);
  const [copiedWhUrl, setCopiedWhUrl] = useState(false);
  const [copyTab, setCopyTab] = useState("header_nav");
  const bannerFileRef = useRef(null);
  const [stats, setStats] = useState(() => getCachedMarketplaceStats());
  const [gwInfo, setGwInfo] = useState(() => getCachedGatewayInfo());

  const buildMergedConfig = (rawCfg) => ({
    ...DEFAULT_MARKETPLACE_COPYWRITING,
    ...(rawCfg || {}),
    banner_enabled: rawCfg?.banner_enabled !== false,
    banner_image_url: rawCfg?.banner_image_url || "",
    banner_overlay_style: rawCfg?.banner_overlay_style || "dark_slate",
    allow_qris: rawCfg?.allow_qris !== false,
    allow_bank_transfer: rawCfg?.allow_bank_transfer !== false,
    allow_ewallet: rawCfg?.allow_ewallet !== false,
    allow_payroll: rawCfg?.allow_payroll !== false,
    allow_cod: rawCfg?.allow_cod !== false,
    platform_fee_pct: Number(rawCfg?.platform_fee_pct ?? 0),
    payment_gateway_enabled: rawCfg?.payment_gateway_enabled !== false,
    payment_gateway_provider: rawCfg?.payment_gateway_provider || "midtrans",
    payment_gateway_env: rawCfg?.payment_gateway_env || "sandbox",
    payment_gateway_mode: rawCfg?.payment_gateway_mode || "snap_popup",
    payment_gateway_auto_verify: rawCfg?.payment_gateway_auto_verify !== false,
    payment_expiry_minutes: Number(rawCfg?.payment_expiry_minutes ?? 60),
  });

  const [cfg, setCfg] = useState(() => buildMergedConfig(ws?.marketplace_config));

  useEffect(() => {
    setCfg(buildMergedConfig(ws?.marketplace_config));
  }, [ws?.marketplace_config]);

  const refreshStats = () => {
    if (!isSuperAdmin) return;
    api
      .get("/marketplace/config")
      .then((r) => {
        if (r.data?.stats) {
          setCachedMarketplaceStats(r.data.stats);
          setStats(r.data.stats);
        }
        if (r.data?.payment_gateway || r.data?.webhook_logs) {
          const nextGw = {
            payment_gateway: r.data.payment_gateway || gwInfo.payment_gateway,
            webhook_logs: r.data.webhook_logs || gwInfo.webhook_logs,
          };
          setCachedGatewayInfo(nextGw);
          setGwInfo(nextGw);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    refreshStats();
  }, [isSuperAdmin, enabled]);

  useEffect(() => {
    if (!subscribe) return undefined;
    return subscribe((evt) => {
      if (evt.type === "marketplace:changed") refreshStats();
    });
  }, [subscribe, isSuperAdmin]);

  if (!isSuperAdmin) return null;

  const applyOptimisticWs = (patch) => {
    setSession((s) => {
      if (!s) return s;
      const nextWs = { ...(s.workspace || {}), ...patch };
      return { ...s, workspace: nextWs };
    });
  };

  const handleToggleEnabled = async (nextVal) => {
    if (togglingEnabled) return;
    const boolVal = Boolean(nextVal);
    setTogglingEnabled(true);
    // 0ms optimistic update so UI + Sidebar respond immediately
    applyOptimisticWs({ marketplace_enabled: boolVal });
    reconcileMarketplaceEnabledCache(me?.user_id, boolVal);
    toast.success(
      boolVal
        ? tr("admin_mkt_enabled_toast", "Fitur Marketplace Employee diaktifkan untuk seluruh tim!")
        : tr("admin_mkt_disabled_toast", "Fitur Marketplace Employee dinonaktifkan sementara.")
    );
    try {
      const { data } = await api.patch("/workspace", { marketplace_enabled: boolVal });
      if (data && typeof data === "object") {
        setSession((s) => (s ? { ...s, workspace: data } : s));
        reconcileMarketplaceEnabledCache(me?.user_id, data.marketplace_enabled !== false, data.marketplace_config);
      }
      prefetchMarketplaceState(me?.user_id).catch(() => null);
      syncWorkspaceMirror(api, true).catch(() => {});
    } catch (e) {
      applyOptimisticWs({ marketplace_enabled: !boolVal });
      reconcileMarketplaceEnabledCache(me?.user_id, !boolVal);
      toast.error(errMsg(e, tr("admin_mkt_toggle_err", "Gagal mengubah status Marketplace")));
    } finally {
      setTogglingEnabled(false);
    }
  };

  const handleInstantConfigField = async (patch) => {
    const nextCfg = {
      ...cfg,
      ...patch,
      platform_fee_pct: Math.max(0, Math.min(15, Number((patch.platform_fee_pct ?? cfg.platform_fee_pct) || 0))),
      payment_expiry_minutes: Math.max(
        5,
        Math.min(1440, Number((patch.payment_expiry_minutes ?? cfg.payment_expiry_minutes) || 60))
      ),
    };
    setCfg(nextCfg);
    applyOptimisticWs({ marketplace_config: nextCfg });
    reconcileMarketplaceEnabledCache(me?.user_id, ws?.marketplace_enabled !== false, nextCfg);
    try {
      const { data } = await api.patch("/workspace", { marketplace_config: nextCfg });
      if (data && typeof data === "object") {
        setSession((s) => (s ? { ...s, workspace: data } : s));
      }
      refreshStats();
      syncWorkspaceMirror(api, true).catch(() => {});
    } catch (err) {
      toast.error(errMsg(err, tr("admin_mkt_config_err", "Gagal memperbarui konfigurasi Marketplace")));
    }
  };

  const handleTogglePaymentKey = (key, nextVal) => {
    handleInstantConfigField({ [key]: Boolean(nextVal) });
  };

  const handleBannerImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error(tr("admin_mkt_banner_file_err", "Pilih file gambar (JPG, PNG, atau WebP)."));
      return;
    }
    setUploadingBanner(true);
    try {
      // Read instant data URL for 0ms preview & fallback
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      if (dataUrl) {
        setCfg((prev) => ({ ...prev, banner_image_url: dataUrl }));
        applyOptimisticWs({
          marketplace_config: { ...cfg, banner_image_url: dataUrl },
        });
      }
      try {
        const uploaded = await uploadFile(file);
        const finalRef = uploaded?.id ? fileUrl(uploaded.id) : dataUrl;
        await handleInstantConfigField({ banner_image_url: finalRef });
        toast.success(tr("admin_mkt_banner_updated", "Gambar Hero Banner berhasil diperbarui!"));
      } catch {
        // Fallback to dataUrl if upload endpoint fails
        await handleInstantConfigField({ banner_image_url: dataUrl });
        toast.success(tr("admin_mkt_banner_applied", "Gambar Hero Banner berhasil diterapkan!"));
      }
    } catch (err) {
      toast.error(errMsg(err, tr("admin_mkt_banner_upload_err", "Gagal mengunggah gambar banner")));
    } finally {
      setUploadingBanner(false);
      if (bannerFileRef.current) bannerFileRef.current.value = "";
    }
  };

  const handleResetBannerDefaults = () => {
    handleInstantConfigField({
      banner_enabled: true,
      banner_kicker: DEFAULT_MARKETPLACE_COPYWRITING.banner_kicker,
      banner_title: DEFAULT_MARKETPLACE_COPYWRITING.banner_title,
      banner_subtitle: DEFAULT_MARKETPLACE_COPYWRITING.banner_subtitle,
      banner_promo_prefix: DEFAULT_MARKETPLACE_COPYWRITING.banner_promo_prefix,
      banner_promo_code: DEFAULT_MARKETPLACE_COPYWRITING.banner_promo_code,
      banner_promo_text: DEFAULT_MARKETPLACE_COPYWRITING.banner_promo_text,
      banner_image_url: "",
      banner_overlay_style: "dark_slate",
    });
    toast.success(tr("admin_mkt_banner_reset_toast", "Hero Banner dikembalikan ke tampilan default."));
  };

  const handleResetAllMarketplaceCopywriting = async () => {
    const nextCfg = { ...cfg, ...DEFAULT_MARKETPLACE_COPYWRITING };
    const nextCustomCopy = { ...(ws?.custom_copywriting || {}) };
    Object.keys(DEFAULT_MARKETPLACE_COPYWRITING).forEach((k) => {
      delete nextCustomCopy[`mkt_${k}`];
    });
    setCfg(nextCfg);
    applyOptimisticWs({ marketplace_config: nextCfg, custom_copywriting: nextCustomCopy });
    reconcileMarketplaceEnabledCache(me?.user_id, ws?.marketplace_enabled !== false, nextCfg);
    try {
      const { data } = await api.patch("/workspace", {
        marketplace_config: nextCfg,
        custom_copywriting: nextCustomCopy,
      });
      if (data && typeof data === "object") {
        setSession((s) => (s ? { ...s, workspace: data } : s));
        reconcileMarketplaceEnabledCache(me?.user_id, data.marketplace_enabled !== false, data.marketplace_config);
      }
      toast.success(tr("admin_mkt_copy_reset_toast", "Seluruh copywriting Marketplace dikembalikan ke default."));
      refreshStats();
      syncWorkspaceMirror(api, true).catch(() => {});
    } catch (err) {
      toast.error(errMsg(err, tr("admin_mkt_copy_reset_err", "Gagal mereset copywriting Marketplace")));
    }
  };

  const handleSaveConfig = async (e) => {
    e?.preventDefault();
    const nextCfg = {
      ...cfg,
      platform_fee_pct: Math.max(0, Math.min(15, Number(cfg.platform_fee_pct || 0))),
      payment_expiry_minutes: Math.max(5, Math.min(1440, Number(cfg.payment_expiry_minutes || 60))),
    };
    // Also sync mkt_* keys into workspace.custom_copywriting so both Settings tabs stay 100% synced
    const nextCustomCopy = { ...(ws?.custom_copywriting || {}) };
    Object.keys(DEFAULT_MARKETPLACE_COPYWRITING).forEach((k) => {
      const mktKey = `mkt_${k}`;
      if (nextCfg[k] !== undefined && nextCfg[k] !== DEFAULT_MARKETPLACE_COPYWRITING[k]) {
        nextCustomCopy[mktKey] = String(nextCfg[k]);
      } else {
        delete nextCustomCopy[mktKey];
      }
    });
    applyOptimisticWs({ marketplace_config: nextCfg, custom_copywriting: nextCustomCopy });
    setSaving(true);
    try {
      const { data } = await api.patch("/workspace", {
        marketplace_config: nextCfg,
        custom_copywriting: nextCustomCopy,
      });
      if (data && typeof data === "object") {
        setSession((s) => (s ? { ...s, workspace: data } : s));
        reconcileMarketplaceEnabledCache(me?.user_id, data.marketplace_enabled !== false, data.marketplace_config);
      } else {
        reloadWs();
      }
      toast.success(tr("admin_mkt_saved_toast", "Seluruh pengaturan & copywriting Marketplace berhasil disimpan!"));
      refreshStats();
      syncWorkspaceMirror(api, true).catch(() => {});
    } catch (err) {
      toast.error(errMsg(err, tr("admin_mkt_save_err", "Gagal menyimpan pengaturan Marketplace")));
    } finally {
      setSaving(false);
    }
  };

  const webhookUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/payments/webhook`
      : "/api/payments/webhook";

  const copyWebhookUrl = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopiedWhUrl(true);
      toast.success(tr("admin_mkt_wh_copied", "URL Webhook Payment Gateway berhasil disalin!"));
      setTimeout(() => setCopiedWhUrl(false), 1800);
    } catch {}
  };

  const handleSimulateWebhook = async (statusType = "settlement") => {
    const provider = cfg.payment_gateway_provider || "midtrans";
    const now = new Date().toISOString();
    const optimisticLog = {
      id: `wh_opt_${Date.now()}`,
      provider,
      event_type: `payment.${statusType}`,
      order_number: `ORD-SIM-${Date.now().toString().slice(-4)}`,
      transaction_status: statusType,
      payment_type: "qris",
      gross_amount: 95000,
      status_code: "200",
      verified_signature: true,
      message: `${tr("admin_mkt_wh_sim_msg_prefix", "Simulasi Webhook")} ${provider.toUpperCase()} (${statusType.toUpperCase()}) ${tr("admin_mkt_wh_sim_msg_suffix", "berhasil diterima (200 OK).")}`,
      created_at: now,
    };

    // 0ms optimistic log prepend
    const nextGw = {
      ...gwInfo,
      webhook_logs: [optimisticLog, ...(gwInfo?.webhook_logs || [])].slice(0, 15),
    };
    setGwInfo(nextGw);
    setCachedGatewayInfo(nextGw);
    toast.success(`Webhook ${provider.toUpperCase()} (${statusType.toUpperCase()}) ${tr("admin_mkt_wh_sim_toast_suffix", "berhasil disimulasikan!")}`);

    setSimulatingWh(true);
    try {
      const { data } = await api.post("/marketplace/payment-gateway/simulate-webhook", {
        transaction_status: statusType,
        provider,
      });
      if (data?.webhook_logs) {
        const synced = { ...gwInfo, webhook_logs: data.webhook_logs };
        setGwInfo(synced);
        setCachedGatewayInfo(synced);
      }
      refreshStats();
    } catch (err) {
      toast.error(errMsg(err, tr("admin_mkt_wh_sim_err", "Gagal menjalankan simulasi webhook")));
    } finally {
      setSimulatingWh(false);
    }
  };

  const envDetected = gwInfo?.payment_gateway?.env_vars_detected || {};
  const isLiveKeyReady =
    cfg.payment_gateway_provider === "midtrans"
      ? Boolean(envDetected.MIDTRANS_SERVER_KEY)
      : cfg.payment_gateway_provider === "xendit"
      ? Boolean(envDetected.XENDIT_SECRET_KEY)
      : cfg.payment_gateway_provider === "doku"
      ? Boolean(envDetected.DOKU_SECRET_KEY)
      : false;

  return (
    <Card title={tr("admin_mkt_card_title", "Marketplace Employee (Kontrol Super Admin)")} testid="marketplace-settings-card">
      <div className="space-y-4">
        {/* Primary On/Off Control */}
        <div className="flex items-center justify-between gap-4 rounded-2xl border bg-surface2/60 p-4">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-extrabold text-ink">{tr("admin_mkt_status_heading", "Status Fitur Marketplace")}</span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold whitespace-nowrap ${
                  enabled
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                    : "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                }`}
                data-testid="marketplace-status-badge"
              >
                {enabled ? tr("admin_mkt_status_on", "Aktif (ON)") : tr("admin_mkt_status_off", "Nonaktif (OFF)")}
              </span>
            </div>
            <p className="text-xs text-sub leading-relaxed">
              {enabled
                ? tr("admin_mkt_status_on_desc", "Menu Marketplace tampil di sidebar seluruh employee dan transaksi jual-beli diizinkan.")
                : tr("admin_mkt_status_off_desc", "Menu Marketplace disembunyikan dari sidebar employee dan akses transaksi ditutup sementara tanpa menghapus data.")}
            </p>
          </div>
          <Switch
            checked={enabled}
            disabled={togglingEnabled}
            onCheckedChange={handleToggleEnabled}
            data-testid="marketplace-enabled-switch"
          />
        </div>

        {/* Instant 0ms Quick Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-2xl border bg-surface2/40 p-3">
            <p className="text-[11px] font-semibold text-sub">{tr("admin_mkt_stat_active_products", "Produk Aktif")}</p>
            <p className="mt-1 text-xl font-extrabold text-ink tabular-nums">{stats?.active_listings ?? 4}</p>
          </div>
          <div className="rounded-2xl border bg-surface2/40 p-3">
            <p className="text-[11px] font-semibold text-sub">{tr("admin_mkt_stat_total_orders", "Total Pesanan")}</p>
            <p className="mt-1 text-xl font-extrabold text-ink tabular-nums">{stats?.total_orders ?? 0}</p>
          </div>
          <div className="rounded-2xl border bg-surface2/40 p-3">
            <p className="text-[11px] font-semibold text-sub">{tr("admin_mkt_stat_pending_verify", "Perlu Verifikasi")}</p>
            <p className="mt-1 text-xl font-extrabold text-brand tabular-nums">{stats?.pending_verification ?? 0}</p>
          </div>
          <div className="rounded-2xl border bg-surface2/40 p-3">
            <p className="text-[11px] font-semibold text-sub">{tr("admin_mkt_stat_total_tx", "Total Transaksi")}</p>
            <p className="mt-1 text-lg font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums truncate">
              Rp {Math.round(Number(stats?.gmv || 0)).toLocaleString("id-ID")}
            </p>
          </div>
        </div>

        {!compact && (
          <form onSubmit={handleSaveConfig} className="space-y-5 pt-2 border-t">
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="text-xs font-semibold text-sub">
                {tr("admin_mkt_store_name_label", "Nama Etalase Marketplace")}
                <input
                  value={cfg.store_name}
                  onChange={(e) => setCfg({ ...cfg, store_name: e.target.value })}
                  className={`${inp} mt-1 w-full`}
                  data-testid="marketplace-store-name-input"
                />
              </label>
              <label className="text-xs font-semibold text-sub">
                {tr("admin_mkt_platform_fee_label", "Biaya Admin / Platform (%)")}
                <input
                  type="number"
                  min={0}
                  max={15}
                  step={0.5}
                  value={cfg.platform_fee_pct}
                  onChange={(e) => setCfg({ ...cfg, platform_fee_pct: e.target.value })}
                  className={`${inp} mt-1 w-full tabular-nums`}
                />
              </label>
            </div>

            <label className="block text-xs font-semibold text-sub">
              {tr("admin_mkt_tagline_label", "Tagline Marketplace")}
              <input
                value={cfg.store_tagline}
                onChange={(e) => setCfg({ ...cfg, store_tagline: e.target.value })}
                className={`${inp} mt-1 w-full`}
              />
            </label>

            {/* Hero Banner Customization (Clean, Minimalist & Live Preview) */}
            <div
              className="rounded-2xl border bg-surface2/30 p-4 space-y-3.5"
              data-testid="marketplace-banner-customizer"
            >
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-ink">
                      {tr("admin_mkt_banner_title", "Kustomisasi Hero Banner Marketplace")}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${
                        cfg.banner_enabled !== false
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                      }`}
                    >
                      {cfg.banner_enabled !== false ? tr("admin_mkt_banner_visible", "Tampil di Beranda") : tr("admin_mkt_banner_hidden", "Disembunyikan")}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-sub">
                    {tr("admin_mkt_banner_desc", "Sesuaikan gambar latar, teks utama, dan kode promo pada banner utama halaman Jelajahi Marketplace.")}
                  </p>
                </div>
                <Switch
                  checked={cfg.banner_enabled !== false}
                  onCheckedChange={(v) => handleInstantConfigField({ banner_enabled: Boolean(v) })}
                  data-testid="marketplace-banner-enabled-switch"
                />
              </div>

              {cfg.banner_enabled !== false && (
                <div className="space-y-3.5 pt-3 border-t">
                  {/* Live Banner Preview */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-sub">
                        {tr("admin_mkt_banner_preview_label", "Live Preview Banner")}
                      </span>
                      <button
                        type="button"
                        onClick={handleResetBannerDefaults}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-sub hover:text-ink cursor-pointer"
                        data-testid="marketplace-banner-reset-btn"
                      >
                        <RefreshCw size={11} />
                        <span>{tr("admin_mkt_reset_default_btn", "Reset Default")}</span>
                      </button>
                    </div>

                    {(() => {
                      const previewTitle = cfg.banner_title || tr("mkt_banner_title", "Temukan Produk Pilihan & Jasa Rekan Kantor");
                      const titleHasExplicitBold = /(\*\*[^*]+\*\*|<b>[\s\S]+?<\/b>|<strong>[\s\S]+?<\/strong>)/.test(previewTitle);
                      return (
                        <div
                          className="relative overflow-hidden rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-900"
                          data-testid="marketplace-banner-preview"
                        >
                          <img
                            src={resolveMarketplaceBannerImage(cfg.banner_image_url)}
                            alt={tr("admin_mkt_banner_preview_alt", "Preview Hero Banner Marketplace")}
                            className="absolute inset-0 h-full w-full object-cover opacity-80"
                          />
                          <div
                            className={`relative min-h-[10rem] sm:min-h-[12rem] bg-gradient-to-r ${
                              resolveMarketplaceBannerOverlay(cfg.banner_overlay_style).overlayClass
                            } flex items-center p-4 sm:p-6`}
                          >
                            <div className="max-w-xl space-y-1.5 text-white">
                              {cfg.banner_kicker && (
                                <p
                                  className={`text-[10px] sm:text-[11px] font-bold uppercase tracking-widest whitespace-pre-line ${
                                    resolveMarketplaceBannerOverlay(cfg.banner_overlay_style).kickerClass
                                  }`}
                                >
                                  {renderFormattedCopy(cfg.banner_kicker, {
                                    boldClass: "font-black text-white",
                                    highlightClass: "rounded bg-white/20 px-1.5 py-0.5 font-extrabold text-white",
                                  })}
                                </p>
                              )}
                              <h4
                                className={`text-lg sm:text-2xl leading-tight whitespace-pre-line ${
                                  titleHasExplicitBold ? "font-medium text-white/90" : "font-extrabold text-white"
                                }`}
                              >
                                {renderFormattedCopy(previewTitle, {
                                  boldClass: "font-extrabold text-white",
                                  normalPartClass: titleHasExplicitBold ? "font-normal text-white/90" : "",
                                  highlightClass: "rounded-lg bg-brand/90 px-2 py-0.5 font-extrabold text-white",
                                })}
                              </h4>
                              {(cfg.banner_subtitle || cfg.banner_promo_code || cfg.banner_promo_text) && (
                                <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-line">
                                  {renderFormattedCopy(cfg.banner_subtitle, {
                                    boldClass: "font-extrabold text-white",
                                    highlightClass: "rounded bg-white/20 px-1.5 py-0.5 font-bold text-white",
                                  })}
                                  {cfg.banner_promo_code ? (
                                    <>
                                      {cfg.banner_subtitle ? " " : ""}
                                      {cfg.banner_promo_prefix ? (
                                        <>
                                          {renderFormattedCopy(cfg.banner_promo_prefix, { boldClass: "font-extrabold text-white" })}{" "}
                                        </>
                                      ) : null}
                                      <strong className="font-mono font-extrabold text-white">
                                        {renderFormattedCopy(cfg.banner_promo_code, { boldClass: "font-extrabold text-white" })}
                                      </strong>
                                      {cfg.banner_promo_text ? (
                                        <>
                                          {" "}
                                          {renderFormattedCopy(cfg.banner_promo_text, { boldClass: "font-extrabold text-white" })}
                                        </>
                                      ) : null}
                                    </>
                                  ) : cfg.banner_promo_text ? (
                                    <>
                                      {cfg.banner_subtitle ? " " : ""}
                                      {renderFormattedCopy(cfg.banner_promo_text, { boldClass: "font-extrabold text-white" })}
                                    </>
                                  ) : null}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Image Picker & Theme Overlay */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="text-xs font-semibold text-sub">
                      {tr("admin_mkt_banner_preset_label", "Preset Gambar Latar")}
                      <AppSelect
                        value={
                          BANNER_IMAGE_PRESETS.some((p) => p.key === cfg.banner_image_url)
                            ? cfg.banner_image_url
                            : cfg.banner_image_url
                            ? "custom"
                            : "preset_default"
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === "custom") return;
                          handleInstantConfigField({
                            banner_image_url: val === "preset_default" ? "" : val,
                          });
                        }}
                        className={`${inp} mt-1 w-full text-xs font-semibold`}
                        data-testid="marketplace-banner-preset-select"
                      >
                        {BANNER_IMAGE_PRESETS.map((p) => (
                          <option key={p.key} value={p.key}>
                            {p.labelKey ? tr(p.labelKey, p.label) : p.label}
                          </option>
                        ))}
                        {cfg.banner_image_url &&
                          !BANNER_IMAGE_PRESETS.some((p) => p.key === cfg.banner_image_url) && (
                            <option value="custom">{tr("admin_mkt_banner_custom_img_opt", "Gambar Kustom (Diunggah)")}</option>
                          )}
                      </AppSelect>
                    </label>

                    <label className="text-xs font-semibold text-sub">
                      {tr("admin_mkt_banner_overlay_label", "Tema Gradasi Overlay")}
                      <AppSelect
                        value={cfg.banner_overlay_style || "dark_slate"}
                        onChange={(e) =>
                          handleInstantConfigField({ banner_overlay_style: e.target.value })
                        }
                        className={`${inp} mt-1 w-full text-xs font-semibold`}
                        data-testid="marketplace-banner-overlay-select"
                      >
                        {BANNER_OVERLAY_STYLES.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.labelKey ? tr(s.labelKey, s.label) : s.label}
                          </option>
                        ))}
                      </AppSelect>
                    </label>
                  </div>

                  {/* Upload Custom Image Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-surface px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-ink">{tr("admin_mkt_banner_upload_title", "Unggah Foto Banner Kustom")}</p>
                      <p className="text-[11px] text-sub truncate">
                        {tr("admin_mkt_banner_upload_hint", "Rekomendasi rasio landscape 16:5 (JPG, PNG, atau WebP).")}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        ref={bannerFileRef}
                        type="file"
                        accept="image/*"
                        onChange={handleBannerImageUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadingBanner}
                        onClick={() => bannerFileRef.current?.click()}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border bg-surface2 px-3 text-xs font-bold text-ink hover:bg-surface cursor-pointer disabled:opacity-50"
                        data-testid="marketplace-banner-upload-btn"
                      >
                        <Upload size={13} />
                        <span>{uploadingBanner ? tr("admin_uploading", "Mengunggah...") : tr("admin_mkt_banner_upload_btn", "Upload Gambar")}</span>
                      </button>
                    </div>
                  </div>

                  {/* Text Customization Fields (Supports Enter Line Breaks & Bold Selection) */}
                  <div className="rounded-xl border border-brand/20 bg-brand/5 px-3 py-2 text-[11px] text-sub flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {tr("admin_mkt_banner_tips", "Tips Edit Banner: Tekan Enter (atau klik ↵) untuk mengatur penggalan baris baru, dan blok kata lalu klik B (Ctrl+B) untuk memilih teks yang ingin di-Bold.")}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                    <RichCopyField
                      label={tr("admin_mkt_field_kicker", "Label Atas (Kicker)")}
                      singleLineLabel
                      value={cfg.banner_kicker}
                      onChange={(val) => setCfg({ ...cfg, banner_kicker: val })}
                      placeholder={DEFAULT_MARKETPLACE_COPYWRITING.banner_kicker}
                      testid="marketplace-banner-kicker-input"
                    />

                    <RichCopyField
                      label={tr("admin_mkt_field_headline", "Judul Utama Banner (Headline)")}
                      singleLineLabel
                      value={cfg.banner_title}
                      onChange={(val) => setCfg({ ...cfg, banner_title: val })}
                      placeholder={DEFAULT_MARKETPLACE_COPYWRITING.banner_title}
                      testid="marketplace-banner-title-input"
                    />
                  </div>

                  <RichCopyField
                    label={tr("admin_mkt_field_subtitle", "Deskripsi / Subjudul Banner")}
                    value={cfg.banner_subtitle}
                    onChange={(val) => setCfg({ ...cfg, banner_subtitle: val })}
                    placeholder={DEFAULT_MARKETPLACE_COPYWRITING.banner_subtitle}
                    minRows={2}
                    testid="marketplace-banner-subtitle-input"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
                    <RichCopyField
                      label={tr("admin_mkt_field_promo_prefix", "Teks Pengantar Promo")}
                      singleLineLabel
                      value={cfg.banner_promo_prefix}
                      onChange={(val) => setCfg({ ...cfg, banner_promo_prefix: val })}
                      placeholder={DEFAULT_MARKETPLACE_COPYWRITING.banner_promo_prefix}
                      testid="marketplace-banner-promo-prefix-input"
                    />

                    <RichCopyField
                      label={tr("admin_mkt_field_promo_code", "Highlight Kode Voucher")}
                      singleLineLabel
                      value={cfg.banner_promo_code}
                      onChange={(val) => setCfg({ ...cfg, banner_promo_code: val })}
                      placeholder={DEFAULT_MARKETPLACE_COPYWRITING.banner_promo_code}
                      mono
                      uppercase
                      testid="marketplace-banner-promo-code-input"
                    />

                    <RichCopyField
                      label={tr("admin_mkt_field_promo_text", "Keterangan Promo Voucher")}
                      singleLineLabel
                      value={cfg.banner_promo_text}
                      onChange={(val) => setCfg({ ...cfg, banner_promo_text: val })}
                      placeholder={DEFAULT_MARKETPLACE_COPYWRITING.banner_promo_text}
                      testid="marketplace-banner-promo-text-input"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Full Marketplace Copywriting Editor (Super Admin Only) */}
            <div
              className="rounded-2xl border bg-surface2/30 p-4 space-y-3.5"
              data-testid="marketplace-copywriting-customizer"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-ink">
                      {tr("admin_mkt_copy_title", "Kustomisasi Seluruh Copywriting Marketplace")}
                    </span>
                    <span className="rounded-md bg-brand/10 px-2 py-0.5 text-[10px] font-bold text-brand whitespace-nowrap">
                      {tr("admin_mkt_copy_superadmin_badge", "Khusus Super Admin")}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-sub">
                    {tr("admin_mkt_copy_desc", "Ubah seluruh teks tombol, tab navigasi, placeholder pencarian, Toko Saya, keranjang, hingga pesan status kosong. Mendukung Enter (baris baru) & Bold (**teks**).")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleResetAllMarketplaceCopywriting}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border bg-surface px-2.5 text-[11px] font-bold text-sub hover:text-ink cursor-pointer shrink-0"
                  data-testid="marketplace-copywriting-reset-btn"
                >
                  <RefreshCw size={11} />
                  <span>{tr("admin_mkt_copy_reset_btn", "Reset Default Teks")}</span>
                </button>
              </div>

              {/* Copywriting Category Sub-Tabs */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
                {[
                  { id: "header_nav", label: tr("admin_mkt_copy_tab_header", "Header, Tab & Tombol") },
                  { id: "seller_cart", label: tr("admin_mkt_copy_tab_seller", "Toko Saya & Keranjang") },
                  { id: "empty_disabled", label: tr("admin_mkt_copy_tab_empty", "Status Kosong & Nonaktif") },
                ].map((ct) => (
                  <button
                    key={ct.id}
                    type="button"
                    onClick={() => setCopyTab(ct.id)}
                    className={`h-8 shrink-0 rounded-xl px-3 text-xs font-bold transition-colors cursor-pointer ${
                      copyTab === ct.id
                        ? "bg-ink text-surface"
                        : "border bg-surface text-sub hover:text-ink"
                    }`}
                    data-testid={`marketplace-copy-tab-${ct.id}`}
                  >
                    {ct.label}
                  </button>
                ))}
              </div>

              {copyTab === "header_nav" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 items-start">
                  {[
                    ["cart_btn_label", tr("admin_mkt_lbl_cart_btn", "Tombol Keranjang (Header)")],
                    ["sell_btn_label", tr("admin_mkt_lbl_sell_btn", "Tombol Jual Barang / Jasa (Header)")],
                    ["tab_explore_label", tr("admin_mkt_lbl_tab_explore", "Label Tab 1 (Jelajahi)")],
                    ["tab_orders_label", tr("admin_mkt_lbl_tab_orders", "Label Tab 2 (Pesanan Saya)")],
                    ["tab_seller_label", tr("admin_mkt_lbl_tab_seller", "Label Tab 3 (Toko Saya)")],
                    ["tab_wishlist_label", tr("admin_mkt_lbl_tab_wishlist", "Label Tab 4 (Favorit)")],
                    ["add_to_cart_label", tr("admin_mkt_lbl_add_cart", "Tombol Tambah ke Keranjang (Kartu Produk)")],
                    ["sold_out_label", tr("admin_mkt_lbl_sold_out", "Badge Stok Habis (Kartu Produk)")],
                  ].map(([k, label]) => (
                    <RichCopyField
                      key={k}
                      label={label}
                      singleLineLabel
                      value={cfg[k] ?? ""}
                      onChange={(val) => setCfg({ ...cfg, [k]: val })}
                      placeholder={DEFAULT_MARKETPLACE_COPYWRITING[k]}
                      testid={`marketplace-copy-${k}`}
                    />
                  ))}
                  <RichCopyField
                    className="sm:col-span-2"
                    label={tr("admin_mkt_lbl_search_placeholder", "Placeholder Kolom Pencarian Produk")}
                    value={cfg.search_placeholder ?? ""}
                    onChange={(val) => setCfg({ ...cfg, search_placeholder: val })}
                    placeholder={DEFAULT_MARKETPLACE_COPYWRITING.search_placeholder}
                    testid="marketplace-copy-search_placeholder"
                  />
                </div>
              )}

              {copyTab === "seller_cart" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 items-start">
                  {[
                    ["seller_kpi_products_label", tr("admin_mkt_lbl_kpi_products", "KPI 1 Toko Saya (Produk Saya)")],
                    ["seller_kpi_pending_label", tr("admin_mkt_lbl_kpi_pending", "KPI 2 Toko Saya (Pesanan Perlu Diproses)")],
                    ["seller_kpi_revenue_label", tr("admin_mkt_lbl_kpi_revenue", "KPI 3 Toko Saya (Total Omzet Toko)")],
                    ["seller_incoming_title", tr("admin_mkt_lbl_incoming_title", "Judul Seksi Pesanan Masuk")],
                    ["seller_catalog_title", tr("admin_mkt_lbl_catalog_title", "Judul Seksi Etalase Produk Saya")],
                    ["seller_add_product_btn", tr("admin_mkt_lbl_add_product", "Tombol Tambah Produk (Toko Saya)")],
                    ["cart_drawer_title", tr("admin_mkt_lbl_cart_drawer", "Judul Panel Keranjang Belanja")],
                    ["cart_checkout_btn", tr("admin_mkt_lbl_cart_checkout", "Tombol Lanjut ke Pembayaran (Keranjang)")],
                  ].map(([k, label]) => (
                    <RichCopyField
                      key={k}
                      label={label}
                      singleLineLabel
                      value={cfg[k] ?? ""}
                      onChange={(val) => setCfg({ ...cfg, [k]: val })}
                      placeholder={DEFAULT_MARKETPLACE_COPYWRITING[k]}
                      testid={`marketplace-copy-${k}`}
                    />
                  ))}
                </div>
              )}

              {copyTab === "empty_disabled" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 items-start">
                  {[
                    ["empty_explore_title", tr("admin_mkt_lbl_empty_explore_title", "Judul Produk Tidak Ditemukan")],
                    ["empty_wishlist_title", tr("admin_mkt_lbl_empty_wishlist_title", "Judul Favorit Kosong")],
                    ["empty_explore_subtitle", tr("admin_mkt_lbl_empty_explore_sub", "Subjudul Produk Tidak Ditemukan")],
                    ["empty_orders_title", tr("admin_mkt_lbl_empty_orders_title", "Judul Pesanan Pembelian Kosong")],
                    ["empty_orders_subtitle", tr("admin_mkt_lbl_empty_orders_sub", "Subjudul Pesanan Pembelian Kosong")],
                    ["empty_orders_cta", tr("admin_mkt_lbl_empty_orders_cta", "Tombol Aksi Saat Pesanan Kosong")],
                    ["seller_incoming_empty", tr("admin_mkt_lbl_seller_incoming_empty", "Teks Pesanan Masuk Kosong (Toko Saya)")],
                    ["seller_catalog_empty_title", tr("admin_mkt_lbl_seller_catalog_empty_title", "Judul Etalase Produk Saya Kosong")],
                    ["seller_catalog_empty_subtitle", tr("admin_mkt_lbl_seller_catalog_empty_sub", "Subjudul Etalase Produk Saya Kosong")],
                    ["cart_empty_title", tr("admin_mkt_lbl_cart_empty_title", "Judul Keranjang Kosong")],
                    ["cart_empty_subtitle", tr("admin_mkt_lbl_cart_empty_sub", "Subjudul Keranjang Kosong")],
                    ["disabled_title", tr("admin_mkt_lbl_disabled_title", "Judul Saat Marketplace Dinonaktifkan")],
                  ].map(([k, label]) => (
                    <RichCopyField
                      key={k}
                      label={label}
                      singleLineLabel
                      value={cfg[k] ?? ""}
                      onChange={(val) => setCfg({ ...cfg, [k]: val })}
                      placeholder={DEFAULT_MARKETPLACE_COPYWRITING[k]}
                      testid={`marketplace-copy-${k}`}
                    />
                  ))}
                  <RichCopyField
                    className="sm:col-span-2"
                    label={tr("admin_mkt_lbl_disabled_subtitle", "Deskripsi Saat Marketplace Dinonaktifkan")}
                    value={cfg.disabled_subtitle ?? ""}
                    onChange={(val) => setCfg({ ...cfg, disabled_subtitle: val })}
                    placeholder={DEFAULT_MARKETPLACE_COPYWRITING.disabled_subtitle}
                    minRows={2}
                    testid="marketplace-copy-disabled_subtitle"
                  />
                </div>
              )}
            </div>

            {/* Payment Gateway Integration (Clean & Minimalist) */}
            <div className="rounded-2xl border bg-surface2/30 p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <ShieldCheck size={15} className="text-brand shrink-0" />
                    <span className="text-sm font-bold text-ink">{tr("admin_mkt_pg_title", "Payment Gateway")}</span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${
                        cfg.payment_gateway_enabled
                          ? isLiveKeyReady
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : "bg-slate-200/80 text-ink dark:bg-slate-800 dark:text-slate-200"
                          : "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                      }`}
                    >
                      {cfg.payment_gateway_enabled
                        ? isLiveKeyReady
                          ? tr("admin_mkt_pg_live", "Live API")
                          : tr("admin_mkt_pg_sandbox", "Sandbox Simulator")
                        : tr("admin_mkt_pg_off", "Nonaktif")}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-sub">
                    {tr("admin_mkt_pg_desc", "Otomatis buat Snap Token, Virtual Account, QRIS dinamis, dan verifikasi pembayaran via Webhook.")}
                  </p>
                </div>
                <Switch
                  checked={Boolean(cfg.payment_gateway_enabled)}
                  onCheckedChange={(v) => handleInstantConfigField({ payment_gateway_enabled: v })}
                  data-testid="payment-gateway-enabled-switch"
                />
              </div>

              {cfg.payment_gateway_enabled && (
                <div className="space-y-3 pt-3 border-t">
                  {/* 2x2 Grid so select labels never truncate */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="text-xs font-semibold text-sub">
                      {tr("admin_mkt_pg_provider_label", "Provider Gateway")}
                      <AppSelect
                        value={cfg.payment_gateway_provider}
                        onChange={(e) =>
                          handleInstantConfigField({ payment_gateway_provider: e.target.value })
                        }
                        className={`${inp} mt-1 w-full text-xs font-semibold`}
                        data-testid="pg-provider-select"
                      >
                        <option value="midtrans">Midtrans (Snap & Core API)</option>
                        <option value="xendit">Xendit Checkout</option>
                        <option value="doku">DOKU Jokul</option>
                        <option value="manual">{tr("admin_mkt_pg_provider_manual", "Internal Escrow / Manual")}</option>
                      </AppSelect>
                    </label>

                    <label className="text-xs font-semibold text-sub">
                      {tr("admin_mkt_pg_env_label", "Environment")}
                      <AppSelect
                        value={cfg.payment_gateway_env}
                        onChange={(e) =>
                          handleInstantConfigField({ payment_gateway_env: e.target.value })
                        }
                        className={`${inp} mt-1 w-full text-xs font-semibold`}
                        data-testid="pg-env-select"
                      >
                        <option value="sandbox">{tr("admin_mkt_pg_env_sandbox", "Sandbox (Testing)")}</option>
                        <option value="production">{tr("admin_mkt_pg_env_prod", "Production (Live)")}</option>
                      </AppSelect>
                    </label>

                    <label className="text-xs font-semibold text-sub">
                      {tr("admin_mkt_pg_mode_label", "Mode Checkout")}
                      <AppSelect
                        value={cfg.payment_gateway_mode}
                        onChange={(e) =>
                          handleInstantConfigField({ payment_gateway_mode: e.target.value })
                        }
                        className={`${inp} mt-1 w-full text-xs font-semibold`}
                        data-testid="pg-mode-select"
                      >
                        <option value="snap_popup">Snap Popup In-App</option>
                        <option value="core_api">Core API (Direct VA & QRIS)</option>
                        <option value="redirect">Redirect Payment Page</option>
                      </AppSelect>
                    </label>

                    <label className="text-xs font-semibold text-sub">
                      {tr("admin_mkt_pg_expiry_label", "Batas Waktu Bayar")}
                      <AppSelect
                        value={String(cfg.payment_expiry_minutes || 60)}
                        onChange={(e) =>
                          handleInstantConfigField({
                            payment_expiry_minutes: Number(e.target.value),
                          })
                        }
                        className={`${inp} mt-1 w-full text-xs font-semibold`}
                      >
                        <option value="15">{tr("admin_mkt_pg_exp_15", "15 Menit")}</option>
                        <option value="30">{tr("admin_mkt_pg_exp_30", "30 Menit")}</option>
                        <option value="60">{tr("admin_mkt_pg_exp_60", "60 Menit (1 Jam)")}</option>
                        <option value="1440">{tr("admin_mkt_pg_exp_1440", "24 Jam")}</option>
                      </AppSelect>
                    </label>
                  </div>

                  {/* Auto-verify toggle (strictly single-row right-aligned switch) */}
                  <label className="flex items-center justify-between gap-4 rounded-xl border bg-surface px-3.5 py-2.5 cursor-pointer">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-ink">{tr("admin_mkt_pg_autoverify_title", "Auto-Verifikasi Lunas via Webhook")}</p>
                      <p className="text-[11px] text-sub truncate">
                        {tr("admin_mkt_pg_autoverify_desc", "Otomatis proses pesanan saat status settlement diterima.")}
                      </p>
                    </div>
                    <Switch
                      checked={Boolean(cfg.payment_gateway_auto_verify)}
                      onCheckedChange={(v) =>
                        handleInstantConfigField({ payment_gateway_auto_verify: v })
                      }
                      data-testid="pg-auto-verify-switch"
                    />
                  </label>

                  {/* Compact Webhook URL Copy Bar */}
                  <div className="flex items-center gap-2 rounded-xl border bg-surface px-3 py-2">
                    <Webhook size={14} className="text-sub shrink-0" />
                    <span className="text-[11px] font-semibold text-sub shrink-0">{tr("admin_mkt_wh_url_label", "Webhook Gabungan:")}</span>
                    <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink select-all">
                      {webhookUrl}
                    </code>
                    <button
                      type="button"
                      onClick={copyWebhookUrl}
                      className="inline-flex h-7 items-center gap-1 rounded-lg border bg-surface2 px-2.5 text-[11px] font-bold text-ink hover:bg-surface whitespace-nowrap shrink-0 cursor-pointer"
                      data-testid="copy-webhook-url-btn"
                    >
                      {copiedWhUrl ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                      <span>{copiedWhUrl ? tr("admin_mkt_copied_btn", "Disalin") : tr("admin_mkt_copy_url_btn", "Salin URL")}</span>
                    </button>
                  </div>

                  {/* Minimalist Env Status + Webhook Simulator Footer */}
                  <div className="rounded-xl border bg-surface p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                        <span
                          className="rounded-md bg-surface2 px-2 py-0.5 font-semibold text-ink border"
                          data-testid="env-midtrans-is-production"
                        >
                          ENV: {cfg.payment_gateway_env === "production" ? "PRODUCTION" : "SANDBOX"}
                        </span>
                        <span className="rounded-md bg-surface2 px-2 py-0.5 text-sub border">
                          KEY: {isLiveKeyReady ? "LIVE" : "SANDBOX"}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={simulatingWh}
                          onClick={() => handleSimulateWebhook("settlement")}
                          className="h-7 rounded-lg bg-ink text-surface hover:opacity-90 px-2.5 text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-50"
                          data-testid="simulate-webhook-settlement-btn"
                        >
                          <Zap size={11} />
                          <span>{tr("admin_mkt_wh_test_settlement", "Tes Settlement")}</span>
                        </button>
                        <button
                          type="button"
                          disabled={simulatingWh}
                          onClick={() => handleSimulateWebhook("expire")}
                          className="h-7 rounded-lg border bg-surface2 hover:bg-surface px-2.5 text-[11px] font-semibold text-sub hover:text-ink whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          {tr("admin_mkt_wh_test_expire", "Tes Expire")}
                        </button>
                      </div>
                    </div>

                    {Array.isArray(gwInfo?.webhook_logs) && gwInfo.webhook_logs.length > 0 && (
                      <div className="divide-y rounded-lg border bg-surface2/30 px-2.5 text-[11px]">
                        {gwInfo.webhook_logs.slice(0, 2).map((log) => (
                          <div key={log.id} className="py-1.5 flex items-center justify-between gap-2">
                            <div className="min-w-0 flex-1 flex items-center gap-2">
                              <CheckCircle2 size={12} className="text-emerald-600 shrink-0" />
                              <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap shrink-0">
                                {log.status_code} · {log.transaction_status}
                              </span>
                              <span className="text-sub truncate">{log.message}</span>
                            </div>
                            <span className="text-[10px] text-sub font-mono whitespace-nowrap shrink-0">
                              {log.order_number}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2 pt-1">
              <p className="text-xs font-bold text-ink">{tr("admin_mkt_pm_heading", "Metode Pembayaran yang Diizinkan")}</p>
              <div className="divide-y rounded-2xl border bg-surface2/30 px-3.5">
                {[
                  ["allow_qris", tr("admin_mkt_pm_qris", "QRIS Instan (Semua E-Wallet & Mobile Banking)")],
                  ["allow_bank_transfer", tr("admin_mkt_pm_bank", "Transfer Bank / Virtual Account (BCA, Mandiri, BNI, BRI)")],
                  ["allow_ewallet", tr("admin_mkt_pm_ewallet", "E-Wallet (GoPay, OVO, DANA, ShopeePay)")],
                  ["allow_payroll", tr("admin_mkt_pm_payroll", "Potong Gaji / Kasbon Employee (Payroll)")],
                  ["allow_cod", tr("admin_mkt_pm_cod", "COD (Bayar di Tempat / Meja Kantor)")],
                ].map(([key, label]) => (
                  <label key={key} className="flex items-center justify-between gap-3 py-2.5 text-xs sm:text-sm cursor-pointer">
                    <span className="font-medium text-ink">{label}</span>
                    <Switch
                      checked={Boolean(cfg[key])}
                      onCheckedChange={(v) => handleTogglePaymentKey(key, v)}
                      data-testid={`marketplace-pm-${key}`}
                    />
                  </label>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="btn-accent h-10 px-5 rounded-xl text-xs font-bold disabled:opacity-50 cursor-pointer"
              data-testid="marketplace-config-save-btn"
            >
              {saving ? tr("admin_saving_short", "Menyimpan...") : tr("admin_mkt_save_btn", "Simpan Pengaturan Marketplace")}
            </button>
          </form>
        )}
      </div>
    </Card>
  );
}

