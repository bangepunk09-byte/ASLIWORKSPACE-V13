import crypto from 'crypto';
import dns from 'dns';
import net from 'net';
import express from 'express';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import multer from 'multer';
import fs from 'fs';
import helmet from 'helmet';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import cors from 'cors';
import compression from 'compression';
import * as webpush from 'web-push';
import nodemailer from 'nodemailer';
import { INITIAL_TASKS } from './src/data/initialTasks.js';
import { INITIAL_DRIVE_SHORTCUTS } from './src/data/initialDriveShortcuts.js';
import { computeWorkspaceWorkload, generateCircleBotReply } from './src/server/circleBot.js';
import { CIRCLE_FEATURE_CATALOG, CIRCLE_FEATURE_CATEGORIES } from './src/server/circleCatalog.js';
import { ensureMarketplaceData, registerMarketplaceRoutes } from './src/server/marketplace.js';
import {
  registerHrHubRoutes,
  validateContractDateRange,
  evaluateContractReminders,
  canAccessHrHubServer,
} from './src/server/hrHub.js';
import {
  registerSalesPipelineRoutes,
  evaluateSalesPipelineReminders,
  canAccessSalesPipelineServer,
  buildSalesOverviewForUser,
  syncSalesDealOnTaskStatusChange,
  syncSalesDealOnTaskLinkChange,
  syncSalesDealOnTaskAssignmentChange,
} from './src/server/salesPipeline.js';
import {
  getMasterKey,
  hashPassword,
  isPasswordHashed,
  verifyPassword,
  encryptSecret,
  decryptSecret,
  digestSecret,
  verifySecretDigest,
  signSessionToken,
  verifySessionToken,
  parseCookies,
  getAuthThrottleStatus,
  recordFailedAuthAttempt,
  clearAuthAttempts,
  validatePasswordPolicy,
} from './src/server/security.js';
import {
  isPostgresAvailable,
  loadWorkspaceFromPostgres,
  saveWorkspaceToPostgres,
  saveUploadedFileToPostgres,
  getUploadedFileFromPostgres,
  getAllUploadedFilesFromPostgres,
  syncUploadedFilesMapToPostgres,
  saveWorkspaceSnapshotToPostgres,
  listWorkspaceSnapshotsFromPostgres,
  getWorkspaceSnapshotFromPostgres,
  loadSaasPlatformFromPostgres,
  saveSaasPlatformToPostgres,
  saveSaasRoomToPostgres,
  deleteSaasRoomFromPostgres,
} from './src/db/persistence.ts';
import { verifyFirebaseIdTokenSafe } from './src/middleware/auth.ts';
import { humanizeLogAction, resolveActorName } from './src/lib/logHumanizer.ts';
import {
  roomAls,
  createScopedDbProxy,
  SaaSPlatformManager,
  DEFAULT_ROOM_SLUG,
  slugifyRoom,
  generateInviteCode,
} from './src/server/saasPlatform.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MASTER_KEY = getMasterKey(__dirname);

async function startServer() {
  const app = express();
  const server = createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  const hmrWss = new WebSocketServer({
    noServer: true,
    handleProtocols: (protocols) => {
      if (protocols.has('vite-hmr')) return 'vite-hmr';
      const first = protocols.values().next().value;
      return first || false;
    }
  });

  server.on('upgrade', (request, socket, head) => {
    const { pathname } = new URL(request.url || '', `http://${request.headers.host || 'localhost'}`);
    if (pathname === '/api/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      // Accept Vite HMR or auxiliary WebSocket upgrades cleanly so @vite/client never throws "WebSocket closed without opened"
      hmrWss.handleUpgrade(request, socket, head, (ws) => {
        ws.on('error', () => {});
        try {
          ws.send(JSON.stringify({ type: 'connected' }));
        } catch {}
      });
    }
  });

  const broadcast = (data: any) => {
    const activeSlug = roomAls.getStore()?.slug || DEFAULT_ROOM_SLUG;
    const payload =
      data && typeof data === 'object' && !data.room_slug
        ? { ...data, room_slug: activeSlug }
        : data;
    const msg = JSON.stringify(payload);
    wss.clients.forEach((client: any) => {
      if (client.readyState === WebSocket.OPEN) {
        const clientRoom = client._roomSlug || DEFAULT_ROOM_SLUG;
        if (clientRoom === activeSlug) {
          client.send(msg);
        }
      }
    });
  };

  const createNotification = (params: { 
    user_id: string, 
    title: string, 
    body?: string, 
    type?: string, 
    category?: string, 
    actor_id?: string,
    link?: string,
    access_request?: any,
    task_id?: string,
    post_id?: string,
    conversation_id?: string,
    group_id?: string,
    requester_id?: string,
    archive_request_id?: string,
    month?: string,
    sender?: any
  }) => {
    const notif = {
      id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      read: false,
      created_at: new Date().toISOString(),
      category: params.category || "general",
      ...params
    };
    if (!db.notifications) db.notifications = [];
    db.notifications.unshift(notif);
    // Keep only last 100 notifications per user or overall
    if (db.notifications.length > 1000) db.notifications = db.notifications.slice(0, 1000);
    
    broadcast({ type: "notification", data: notif });
    try {
      const targetUrl =
        notif.link ||
        (notif.post_id
          ? `/beranda/${notif.post_id}`
          : notif.conversation_id
          ? `/messages/${notif.conversation_id}`
          : notif.task_id
          ? `/tasks?task=${notif.task_id}`
          : notif.access_request
          ? "/settings"
          : "/notifications");
      sendWebPushToUser(params.user_id, {
        id: notif.id,
        title: notif.title,
        body: notif.body || "Ada pembaruan baru di ASLI Workspace.",
        type: notif.type || "general",
        category: notif.category || "general",
        url: targetUrl,
        post_id: notif.post_id || null,
        conversation_id: notif.conversation_id || null,
        task_id: notif.task_id || null,
        access_request: Boolean(notif.access_request),
        tag: notif.post_id || notif.conversation_id || notif.task_id || notif.id,
      });
    } catch {}
    return notif;
  };

  const MAX_UPLOAD_FILE_BYTES = 10 * 1024 * 1024;
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_FILE_BYTES }
  });
  const uploadSingleFile = (req: any, res: any, next: any) => {
    upload.single("file")(req, res, (err: any) => {
      if (err) {
        if (err?.code === "LIMIT_FILE_SIZE") {
          return res.status(413).json({ detail: "Ukuran file melebihi batas maksimal 10 MB." });
        }
        return res.status(400).json({ detail: err?.message || "Gagal mengunggah file." });
      }
      if (req.file && req.file.size > MAX_UPLOAD_FILE_BYTES) {
        return res.status(413).json({ detail: "Ukuran file melebihi batas maksimal 10 MB." });
      }
      next();
    });
  };

  app.set('trust proxy', 1);
  app.set('etag', 'strong');
  app.disable('x-powered-by');

  // Security Middleware
  app.use(helmet({
    contentSecurityPolicy: false, // Allow Vite client scripts and external avatar images in dev/preview
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
    crossOriginResourcePolicy: false,
    frameguard: false
  }));
  app.use(cors());
  app.use(compression({
    level: 6,
    threshold: 512,
    filter: (req, res) => {
      const ct = String(res.getHeader('Content-Type') || '').toLowerCase();
      // Skip re-compressing already-compressed raster images, audio, and video to save CPU on Hostinger
      if (
        ct.startsWith('image/webp') ||
        ct.startsWith('image/jpeg') ||
        ct.startsWith('image/png') ||
        ct.startsWith('image/gif') ||
        ct.startsWith('audio/') ||
        ct.startsWith('video/')
      ) {
        return false;
      }
      return compression.filter(req, res);
    },
  }));
  // Serve public/assets with aggressive 1-year immutable browser & CDN caching
  app.use('/assets', express.static(path.join(__dirname, 'public', 'assets'), {
    maxAge: '365d',
    etag: true,
    immutable: true,
    setHeaders: (res) => {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
  }));
  const getClientRateLimitIp = (req: any): string => {
    const pickHeaderIp = (val: unknown): string => {
      if (typeof val !== 'string') return '';
      const first = val.split(',')[0]?.trim() || '';
      // Strip optional IPv4 port suffix (e.g. 1.2.3.4:5678) without breaking IPv6
      if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(first)) {
        return first.split(':')[0];
      }
      return first;
    };
    const rawIp =
      pickHeaderIp(req.headers?.['cf-connecting-ip']) ||
      pickHeaderIp(req.headers?.['true-client-ip']) ||
      pickHeaderIp(req.headers?.['x-real-ip']) ||
      pickHeaderIp(req.headers?.['x-forwarded-for']) ||
      String(req.ip || req.socket?.remoteAddress || '127.0.0.1');
    try {
      return ipKeyGenerator(rawIp);
    } catch {
      return rawIp || '127.0.0.1';
    }
  };

  const getApiRateLimitKey = (req: any): string => {
    const ipKey = getClientRateLimitIp(req);
    const uidHeader = typeof req.headers?.['x-user-id'] === 'string' ? req.headers['x-user-id'].trim() : '';
    if (uidHeader) {
      return `user:${uidHeader.slice(0, 80)}:${ipKey}`;
    }
    return `ip:${ipKey}`;
  };

  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 4000, // Generous per user+IP quota for active workspace usage behind proxies/NAT
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: getApiRateLimitKey,
    skip: (req) => {
      const p = String(req.path || '');
      return (
        p.startsWith('/files/') ||
        p === '/instagram-tracker/media' ||
        p === '/presence/online' ||
        p === '/health' ||
        p === '/workspace/persistence-status'
      );
    },
    validate: { xForwardedForHeader: false, keyGeneratorIpFallback: false },
    message: { detail: 'Terlalu banyak permintaan API dalam waktu singkat. Mohon tunggu sebentar lalu coba lagi.' },
  });
  app.use('/api/', limiter);

  app.use(express.json({ limit: '200mb' }));

  const authRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
      const ipKey = getClientRateLimitIp(req);
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 120) : '';
      return email ? `auth:${email}:${ipKey}` : `auth:${ipKey}`;
    },
    validate: { xForwardedForHeader: false, keyGeneratorIpFallback: false },
    message: { detail: 'Terlalu banyak percobaan autentikasi. Silakan tunggu beberapa menit sebelum mencoba lagi.' },
  });
  app.use('/api/auth/login', authRateLimiter);
  app.use('/api/auth/forgot-password', authRateLimiter);
  app.use('/api/auth/reset-with-recovery-key', authRateLimiter);
  app.use('/api/auth/forgot-password/verify-google', authRateLimiter);
  app.use('/api/auth/forgot-password/send-otp', authRateLimiter);
  app.use('/api/auth/forgot-password/verify-otp', authRateLimiter);

  const initialServerTasks: any[] = [];

  // In-memory store for default room (ASLI WORKSPACE /w/asli-workspace) wrapped in ALS-scoped Proxy for multi-room isolation
  const defaultDb: Record<string, any> = {
    files: {},
    meetings: [],
    workspace: {
      id: "ws_main",
      name: "ASLI Workspace",
      brand_name: "ASLI",
      assistant_name: "Asli",
      tagline: "Enterprise Collaboration & Management",
      logo_file_id: "default_workspace_logo",
      login_image_file_id: "default_login_bg",
      theme: { primary: "#2F7DE1", mode: "light" },
      task_statuses: ["todo", "in_progress", "in_review", "done"],
      division_task_statuses: {},
      task_fields: [],
      divisions: ["Engineering", "Product", "Operations", "Design"],
      item_types: [],
      allowed_domains: ["asliri.id"],
      auto_join_domain: true,
      require_approval: true,
    },
    users: [
      {
        user_id: "user_admin1",
        email: "admin@asliri.local",
        password_hash: hashPassword("AdminAsliRi2026!"),
        password_updated_at: new Date().toISOString(),
        token_version: 1,
        name: "Admin ASLI RI",
        role: "super_admin",
        job_title: "Workspace Administrator",
        department: "Engineering",
        online: true,
        is_demo: false,
        status: "active",
        avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80",
        picture: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80"
      }
    ],
    labels: [
      { id: "lbl_asliri", name: "ASLI RI", color: "#EF4444", description: "IP / Brand ASLI RI" },
      { id: "lbl_tixfly", name: "TIXFLY", color: "#8B5CF6", description: "IP / Brand TIXFLY" },
      { id: "lbl_bankabdi", name: "BANK ABDI", color: "#0EA5E9", description: "IP / Brand BANK ABDI" },
      { id: "lbl_tommy", name: "TOMMY FONDY", color: "#F97316", description: "IP / Brand TOMMY FONDY" },
      { id: "lbl_trinity", name: "TRINITY", color: "#EC4899", description: "IP / Brand TRINITY" },
      { id: "lbl_beezy", name: "BEEZY", color: "#EAB308", description: "IP / Brand BEEZY" },
      { id: "lbl_internal", name: "INTERNAL", color: "#1E293B", description: "IP / Brand INTERNAL" }
    ],
    notifications: [],
    tasks: [],
    projects: [],
    boards: [
      { id: "brd_div_marketing", name: "Marketing", department: "Marketing", color: "#10B981" },
      { id: "brd_div_sales", name: "Sales", department: "Sales", color: "#F59E0B" },
      { id: "brd_div_it", name: "IT", department: "IT", color: "#06B6D4" },
      { id: "brd_div_finance", name: "Finance", department: "Finance", color: "#14B8A6" },
      { id: "brd_div_legal", name: "Legal", department: "Legal", color: "#6366F1" },
      { id: "brd_div_hrga", name: "HRGA", department: "HRGA", color: "#F97316" }
    ],
    conversations: [],
    groups: [],
    messages: [],
    posts: [],
    org_units: [],
    activity: [],
    reminders: [],
    polls: [],
    task_automations: [],
    audit_logs: [],
    invitations: [],
    drive_shortcuts: [],
    prefs: {},
    marketplace_listings: [],
    marketplace_orders: [],
    marketplace_reviews: [],
    marketplace_vouchers: [],
    marketplace_carts: {},
    marketplace_wishlists: {},
    circle_notes: [],
    employee_archives: [],
    hr_candidates: [],
    hr_offerings: [],
    hr_leave_records: [],
    hr_contract_reminders: [],
    deleted_user_ids: [],
    deleted_user_emails: [],
    deleted_task_ids: [],
    deleted_marketplace_listing_ids: [],
  };
  const db: Record<string, any> = createScopedDbProxy(defaultDb);

  const DB_FILE = path.join(__dirname, '.circle_workspace_db.json');
  const DB_MIRROR_FILE = path.join(__dirname, '.circle_workspace_db.mirror.json');
  const DB_TMP_FILE = path.join(__dirname, '.circle_workspace_db.tmp.json');
  const DB_MIRROR_TMP_FILE = path.join(__dirname, '.circle_workspace_db.mirror.tmp.json');
  const UPLOADS_DIR = path.join(__dirname, 'public', 'uploads');
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }

  let serverBootedFreshSeed = false;

  function applyLoadedDbObject(parsed: any) {
    if (!parsed || typeof parsed !== 'object') return false;
    const rawData = parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
    Object.keys(rawData).forEach((key) => {
      if (rawData[key] !== undefined) {
        db[key] = rawData[key];
      }
    });
    if (parsed.uploaded_files_base64 && typeof parsed.uploaded_files_base64 === 'object') {
      try {
        for (const [rawName, b64] of Object.entries(parsed.uploaded_files_base64)) {
          if (typeof b64 !== 'string' || !rawName) continue;
          const safeName = path.basename(rawName);
          if (!safeName || safeName.startsWith('.')) continue;
          fs.writeFileSync(path.join(UPLOADS_DIR, safeName), Buffer.from(b64, 'base64'));
        }
      } catch {}
    }
    migrateLegacyCircleBranding();
    return true;
  }

  function migrateLegacyCircleBranding() {
    if (db.workspace && typeof db.workspace === 'object') {
      const wsName = String(db.workspace.name || '').trim();
      if (!wsName || /^circle(\s+workspace)?$/i.test(wsName)) {
        db.workspace.name = 'ASLI Workspace';
      }
      const wsBrand = String(db.workspace.brand_name || '').trim();
      if (!wsBrand || /^circle(\s+workspace)?$/i.test(wsBrand)) {
        db.workspace.brand_name = 'ASLI';
      }
      const asstName = String(db.workspace.assistant_name || '').trim();
      if (!asstName || /^circle(\s*(assistant|ai))?$/i.test(asstName)) {
        db.workspace.assistant_name = 'Asli';
      }
      if (typeof db.workspace.assistant_avatar === 'string' && db.workspace.assistant_avatar.includes('seed=CircleWorkspace')) {
        db.workspace.assistant_avatar = db.workspace.assistant_avatar.replace('seed=CircleWorkspace', 'seed=AsliWorkspace');
      }
      if (db.workspace.marketplace_config && typeof db.workspace.marketplace_config === 'object') {
        if (/^circle\s+market$/i.test(String(db.workspace.marketplace_config.store_name || '').trim())) {
          db.workspace.marketplace_config.store_name = 'ASLI Market';
        }
      }
      if (!Array.isArray(db.workspace.allowed_domains) || db.workspace.allowed_domains.length === 0) {
        db.workspace.allowed_domains = ['asliri.id'];
      }
      if (db.workspace.auto_join_domain === undefined) {
        db.workspace.auto_join_domain = true;
      }
      if (db.workspace.require_approval === undefined) {
        db.workspace.require_approval = true;
      }
    }
    if (Array.isArray(db.users)) {
      const botUser = db.users.find((u: any) => u?.user_id === 'user_circle_assistant');
      if (botUser) {
        if (!botUser.name || /^circle(\s*\(workspace assistant\))?$/i.test(String(botUser.name).trim())) {
          botUser.name = db.workspace?.assistant_name || 'Asli';
        }
        if (typeof botUser.avatar === 'string' && botUser.avatar.includes('seed=CircleWorkspace')) {
          botUser.avatar = botUser.avatar.replace('seed=CircleWorkspace', 'seed=AsliWorkspace');
        }
        if (typeof botUser.picture === 'string' && botUser.picture.includes('seed=CircleWorkspace')) {
          botUser.picture = botUser.picture.replace('seed=CircleWorkspace', 'seed=AsliWorkspace');
        }
      }
    }
    if (Array.isArray(db.conversations)) {
      db.conversations.forEach((c: any) => {
        if (c && String(c.id || '').startsWith('conv_circle_')) {
          const nm = String(c.name || '').trim();
          if (!nm || /^circle(\s*\(workspace assistant\))?$/i.test(nm)) {
            c.name = db.workspace?.assistant_name || 'Asli';
          }
        }
      });
    }
  }

  function findNewestBackupSnapshotOnDisk(): string | null {
    try {
      const backupsRoot = path.join(__dirname, 'backups');
      if (!fs.existsSync(backupsRoot)) return null;
      const candidates: { filePath: string; mtimeMs: number }[] = [];
      const years = fs.readdirSync(backupsRoot).filter((x) => /^\d{4}$/.test(x));
      for (const yr of years) {
        const yrPath = path.join(backupsRoot, yr);
        if (!fs.statSync(yrPath).isDirectory()) continue;
        for (const mo of fs.readdirSync(yrPath)) {
          const moPath = path.join(yrPath, mo);
          if (!fs.statSync(moPath).isDirectory()) continue;
          for (const dy of fs.readdirSync(moPath)) {
            const dyPath = path.join(moPath, dy);
            if (!fs.statSync(dyPath).isDirectory()) continue;
            for (const fname of fs.readdirSync(dyPath)) {
              if (!fname.endsWith('.json') || fname.endsWith('.meta.json')) continue;
              const full = path.join(dyPath, fname);
              candidates.push({ filePath: full, mtimeMs: fs.statSync(full).mtimeMs });
            }
          }
        }
      }
      candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
      return candidates[0]?.filePath || null;
    } catch {
      return null;
    }
  }

  function isDatabaseInEmptySeedState(): boolean {
    const humanUsers = (db.users || []).filter((u: any) => u && !u.is_bot && u.role !== 'assistant');
    const hasCustomUser = humanUsers.some(
      (u: any) =>
        u?.user_id &&
        !['user_admin1', 'user_superadmin_saeful', 'user_circle_assistant'].includes(String(u.user_id))
    );
    const tasksCount = Array.isArray(db.tasks) ? db.tasks.length : 0;
    const notesCount = Array.isArray(db.circle_notes) ? db.circle_notes.length : 0;
    const postsCount = Array.isArray(db.posts) ? db.posts.length : 0;
    const msgsCount = Array.isArray(db.messages) ? db.messages.length : 0;
    return !hasCustomUser && humanUsers.length <= 2 && tasksCount === 0 && notesCount === 0 && postsCount <= 1 && msgsCount <= 3;
  }

  function loadDbFromFile() {
    const candidates = [DB_FILE, DB_MIRROR_FILE];
    for (const filePath of candidates) {
      try {
        if (fs.existsSync(filePath)) {
          const raw = fs.readFileSync(filePath, 'utf-8');
          const parsed = JSON.parse(raw);
          if (applyLoadedDbObject(parsed)) {
            console.log(`Successfully loaded ASLI workspace database from ${path.basename(filePath)}.`);
            if (isDatabaseInEmptySeedState()) {
              serverBootedFreshSeed = true;
              db.revision = 0;
            } else {
              serverBootedFreshSeed = false;
            }
            return;
          }
        }
      } catch (e) {
        console.warn(`Failed to load ${path.basename(filePath)}:`, e);
      }
    }

    // Fallback: recover automatically from newest daily auto-backup snapshot on disk if available
    const newestBackup = findNewestBackupSnapshotOnDisk();
    if (newestBackup) {
      try {
        const parsed = JSON.parse(fs.readFileSync(newestBackup, 'utf-8'));
        if (applyLoadedDbObject(parsed)) {
          console.log(`Recovered ASLI workspace database from snapshot ${path.basename(newestBackup)}.`);
          serverBootedFreshSeed = isDatabaseInEmptySeedState();
          if (serverBootedFreshSeed) db.revision = 0;
          return;
        }
      } catch (e) {
        console.warn('Failed to recover from disk backup snapshot:', e);
      }
    }

    serverBootedFreshSeed = true;
    db.revision = 0;
    db.last_mutated_at = db.last_mutated_at || new Date().toISOString();
  }

  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let isWritingDb = false;
  let pendingWrite = false;
  let isServerBootstrapping = true;
  let saveInvokeSeq = 0;

  function getNextTaskNumber(tasksList: any[]): number {
    let maxNum = 0;
    if (Array.isArray(tasksList)) {
      for (const t of tasksList) {
        const match = typeof t?.number_str === "string" ? t.number_str.match(/TSK-(\d+)/i) : null;
        const parsed = match ? Number(match[1]) : Number(t?.number || 0);
        if (Number.isFinite(parsed) && parsed > maxNum) maxNum = parsed;
      }
    }
    return Math.max(maxNum + 1, (Array.isArray(tasksList) ? tasksList.length : 0) + 1);
  }

  function bumpDbRevision() {
    if (isServerBootstrapping) {
      db.last_mutated_at = db.last_mutated_at || new Date().toISOString();
      return;
    }
    if (isDatabaseInEmptySeedState()) {
      db.revision = 0;
      serverBootedFreshSeed = true;
      db.last_mutated_at = new Date().toISOString();
      return;
    }
    db.revision = Number(db.revision || 0) + 1;
    db.last_mutated_at = new Date().toISOString();
    serverBootedFreshSeed = false;
  }

  function flushDbToFileSync() {
    try {
      const payload = JSON.stringify(defaultDb);
      fs.writeFileSync(DB_TMP_FILE, payload, 'utf-8');
      fs.renameSync(DB_TMP_FILE, DB_FILE);
      fs.writeFileSync(DB_MIRROR_TMP_FILE, payload, 'utf-8');
      fs.renameSync(DB_MIRROR_TMP_FILE, DB_MIRROR_FILE);
    } catch (e) {
      console.warn('Failed to save DB file to disk:', e);
    }
  }

  let lastMirrorWriteAt = 0;
  let pendingForceMirror = false;

  async function flushDbToFileAsync(forceMirror = false) {
    if (forceMirror) pendingForceMirror = true;
    if (isWritingDb) {
      pendingWrite = true;
      return;
    }
    isWritingDb = true;
    try {
      do {
        pendingWrite = false;
        const shouldWriteMirror = pendingForceMirror || Date.now() - lastMirrorWriteAt >= 5000;
        pendingForceMirror = false;
        const payload = JSON.stringify(defaultDb);
        if (shouldWriteMirror) {
          await Promise.all([
            fs.promises.writeFile(DB_TMP_FILE, payload, 'utf-8').then(() => fs.promises.rename(DB_TMP_FILE, DB_FILE)),
            fs.promises.writeFile(DB_MIRROR_TMP_FILE, payload, 'utf-8').then(() => fs.promises.rename(DB_MIRROR_TMP_FILE, DB_MIRROR_FILE)),
          ]);
          lastMirrorWriteAt = Date.now();
        } else {
          await fs.promises.writeFile(DB_TMP_FILE, payload, 'utf-8');
          await fs.promises.rename(DB_TMP_FILE, DB_FILE);
        }
      } while (pendingWrite);
    } catch (e) {
      console.warn('Failed to save DB file asynchronously:', e);
    } finally {
      isWritingDb = false;
    }
  }

  function scheduleAsyncDbFlush(immediate = false) {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    // Micro-batch immediate writes (40ms) and debounce regular writes (500ms) to avoid blocking the event loop on bursts
    const delayMs = immediate ? 40 : 500;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void flushDbToFileAsync(immediate);
    }, delayMs);
  }

  let pgHydrated = false;
  let pgHydrateInFlight: Promise<void> | null = null;
  let pgSaveChain: Promise<void> = Promise.resolve();
  let pgSaveTimer: ReturnType<typeof setTimeout> | null = null;
  let pgSavePendingOptions: { allowEmptyOverwrite?: boolean } = {};

  function enqueuePostgresSave(options: { allowEmptyOverwrite?: boolean } = {}): Promise<void> {
    if (!isPostgresAvailable()) {
      return Promise.resolve();
    }
    let snapshotClone: Record<string, any>;
    try {
      snapshotClone = typeof structuredClone === 'function'
        ? structuredClone(defaultDb)
        : JSON.parse(JSON.stringify(defaultDb));
    } catch {
      snapshotClone = JSON.parse(JSON.stringify(defaultDb));
    }
    pgSaveChain = pgSaveChain
      .catch(() => {})
      .then(() => saveWorkspaceToPostgres(snapshotClone, options))
      .catch(() => {});
    return pgSaveChain;
  }

  function schedulePostgresSave(immediate = false, options: { allowEmptyOverwrite?: boolean } = {}) {
    if (isServerBootstrapping || !isPostgresAvailable()) return;
    if (options.allowEmptyOverwrite) {
      pgSavePendingOptions.allowEmptyOverwrite = true;
    }
    if (pgSaveTimer) {
      clearTimeout(pgSaveTimer);
      pgSaveTimer = null;
    }
    const delayMs = immediate ? 80 : 1500;
    pgSaveTimer = setTimeout(() => {
      pgSaveTimer = null;
      const opts = { ...pgSavePendingOptions };
      pgSavePendingOptions = {};
      void enqueuePostgresSave(opts);
    }, delayMs);
  }

  let warmAvatarFilesInRamRef: (() => Promise<void>) | null = null;
  let clearMissingFileCacheRef: (() => void) | null = null;

  let saasRef: SaaSPlatformManager | null = null;
  let saasPgSaveChain: Promise<void> = Promise.resolve();
  let saasPgTimer: ReturnType<typeof setTimeout> | null = null;
  const saasRoomPgTimers = new Map<string, ReturnType<typeof setTimeout>>();

  function cloneJsonSafe<T>(obj: T): T {
    try {
      return typeof structuredClone === 'function' ? structuredClone(obj) : JSON.parse(JSON.stringify(obj));
    } catch {
      return JSON.parse(JSON.stringify(obj));
    }
  }

  function enqueueSaasPlatformPostgresSave(snapshot: Record<string, any>, revision: number): Promise<void> {
    if (!isPostgresAvailable()) return Promise.resolve();
    const cloned = cloneJsonSafe(snapshot);
    saasPgSaveChain = saasPgSaveChain
      .catch(() => {})
      .then(() => saveSaasPlatformToPostgres(cloned, revision))
      .catch(() => {});
    return saasPgSaveChain;
  }

  function scheduleSaasPlatformPostgresSave(snapshot: Record<string, any>, revision: number) {
    if (isServerBootstrapping || !isPostgresAvailable()) return;
    if (saasPgTimer) {
      clearTimeout(saasPgTimer);
      saasPgTimer = null;
    }
    saasPgTimer = setTimeout(() => {
      saasPgTimer = null;
      void enqueueSaasPlatformPostgresSave(snapshot, revision);
    }, 150);
  }

  function scheduleSaasRoomPostgresSave(slug: string, roomDb: Record<string, any>, immediate = false) {
    if (isServerBootstrapping || !isPostgresAvailable()) return;
    const clean = slugifyRoom(slug);
    if (!clean || clean === DEFAULT_ROOM_SLUG) return;
    const prevTimer = saasRoomPgTimers.get(clean);
    if (prevTimer) {
      clearTimeout(prevTimer);
      saasRoomPgTimers.delete(clean);
    }
    const delayMs = immediate ? 80 : 1200;
    const timer = setTimeout(() => {
      saasRoomPgTimers.delete(clean);
      const latestDb = saasRef?.getRoomDb(clean) || roomDb;
      if (!latestDb || saasRef?.roomsMeta && !saasRef.roomsMeta[clean]) return;
      const cloned = cloneJsonSafe(latestDb);
      saasPgSaveChain = saasPgSaveChain
        .catch(() => {})
        .then(() => saveSaasRoomToPostgres(clean, cloned))
        .catch(() => {});
    }, delayMs);
    saasRoomPgTimers.set(clean, timer);
  }

  function enqueueSaasRoomDeletePostgres(slug: string) {
    const clean = slugifyRoom(slug);
    if (!clean || clean === DEFAULT_ROOM_SLUG) return;
    const prevTimer = saasRoomPgTimers.get(clean);
    if (prevTimer) {
      clearTimeout(prevTimer);
      saasRoomPgTimers.delete(clean);
    }
    if (!isPostgresAvailable()) return;
    saasPgSaveChain = saasPgSaveChain
      .catch(() => {})
      .then(() => deleteSaasRoomFromPostgres(clean))
      .catch(() => {});
  }

  async function flushPendingSaasPostgresSaves(): Promise<void> {
    if (!isPostgresAvailable() || !saasRef) return;
    if (saasPgTimer) {
      clearTimeout(saasPgTimer);
      saasPgTimer = null;
      void enqueueSaasPlatformPostgresSave(saasRef.exportPlatformStateSnapshot(), saasRef.platformRevision);
    }
    for (const [slug, t] of Array.from(saasRoomPgTimers.entries())) {
      clearTimeout(t);
      saasRoomPgTimers.delete(slug);
      const rdb = saasRef.roomDbs.get(slug);
      if (rdb && slug !== DEFAULT_ROOM_SLUG) {
        const cloned = cloneJsonSafe(rdb);
        saasPgSaveChain = saasPgSaveChain
          .catch(() => {})
          .then(() => saveSaasRoomToPostgres(slug, cloned))
          .catch(() => {});
      }
    }
    await saasPgSaveChain.catch(() => {});
  }

  async function ensurePostgresHydrated() {
    if (pgHydrated) return;
    if (!isPostgresAvailable()) {
      pgHydrated = true;
      return;
    }
    if (pgHydrateInFlight) return pgHydrateInFlight;
    pgHydrateInFlight = (async () => {
      try {
        const loaded = await loadWorkspaceFromPostgres(UPLOADS_DIR);
        if (loaded && loaded.hasPersistedData) {
          if (loaded.stateData && typeof loaded.stateData === 'object') {
            Object.keys(loaded.stateData).forEach((key) => {
              if (loaded.stateData[key] !== undefined) {
                db[key] = loaded.stateData[key];
              }
            });
          }
          if (Array.isArray(loaded.users) && loaded.users.length > 0) {
            db.users = loaded.users;
          }
          db.tasks = Array.isArray(loaded.tasks) ? loaded.tasks : [];
          db.conversations = Array.isArray(loaded.conversations) ? loaded.conversations : [];
          db.messages = Array.isArray(loaded.messages) ? loaded.messages : [];
          db.posts = Array.isArray(loaded.posts) ? loaded.posts : [];
          db.circle_notes = Array.isArray(loaded.circle_notes) ? loaded.circle_notes : [];

          if (!Array.isArray(db.drive_shortcuts) || db.drive_shortcuts.length === 0) {
            db.drive_shortcuts = [...INITIAL_DRIVE_SHORTCUTS];
          }
          ensureMarketplaceData(db);
          migrateLegacyCircleBranding();
          ensureWorkspaceCheckpointTemplates();
          migrateSecurityAtRest();
          sanitizeConversationsAndMessages();
          migrateInlineDataImagesInDb();
          // Ensure designated @asliri.id super_admin accounts retain super_admin role across Cloud SQL hydrations (never revive deleted accounts)
          for (const targetEmail of ["saeful@asliri.id", "saeful.rohman@asliri.id"]) {
            if (isUserExplicitlyDeleted(undefined, targetEmail)) continue;
            const su = (Array.isArray(db.users) ? db.users : []).find(
              (u: any) => String(u?.email || "").toLowerCase().trim() === targetEmail
            );
            if (su) {
              su.role = "super_admin";
              su.status = "active";
              if (!su.org_unit_id) su.org_unit_id = "unit_mgmt";
            }
          }
          db.revision = Math.max(Number(db.revision || 0), Number(loaded.revision || 0));
          serverBootedFreshSeed = isDatabaseInEmptySeedState();
          flushDbToFileSync();
          console.log(
            `[PostgreSQL] Hydrated ASLI workspace (rev ${db.revision}, users=${db.users.length}, tasks=${db.tasks.length}, messages=${db.messages.length}).`
          );
          if (typeof warmAvatarFilesInRamRef === "function") {
            void warmAvatarFilesInRamRef();
          }
        } else if (!isDatabaseInEmptySeedState()) {
          await saveWorkspaceToPostgres(defaultDb, { allowEmptyOverwrite: false });
          await syncUploadedFilesMapToPostgres(getCachedUploadedFilesBase64(), defaultDb.files || {});
          console.log('[PostgreSQL] Seeded Cloud SQL from existing local workspace database.');
        }

        // Hydrate SaaS platform state (Platform Owner Console & isolated non-default rooms)
        if (saasRef) {
          const loadedSaas = await loadSaasPlatformFromPostgres();
          if (loadedSaas && loadedSaas.hasPersistedData) {
            saasRef.applyHydratedPlatformState(
              loadedSaas.platformState,
              loadedSaas.rooms,
              loadedSaas.revision
            );
            const nonDefaultCount = saasRef.exportNonDefaultRooms().length;
            console.log(
              `[PostgreSQL] Hydrated SaaS Platform state (rev ${loadedSaas.revision}, extra_rooms=${nonDefaultCount}).`
            );
          } else if (saasRef.hasCustomStateWorthSeeding()) {
            await saveSaasPlatformToPostgres(
              cloneJsonSafe(saasRef.exportPlatformStateSnapshot()),
              saasRef.platformRevision
            );
            const extraRooms = saasRef.exportNonDefaultRooms();
            for (const r of extraRooms) {
              await saveSaasRoomToPostgres(r.slug, cloneJsonSafe(r.db));
            }
            console.log(
              `[PostgreSQL] Seeded Cloud SQL with SaaS Platform state and ${extraRooms.length} room(s).`
            );
          }
        }

        pgHydrated = true;
      } catch {
        pgHydrated = true;
      } finally {
        pgHydrateInFlight = null;
      }
    })();
    return pgHydrateInFlight;
  }

  function saveDbToFile(immediate = false, options: { allowEmptyOverwrite?: boolean } = {}) {
    const alsStore = roomAls.getStore();
    if (alsStore && alsStore.slug !== DEFAULT_ROOM_SLUG) {
      alsStore.db.revision = Number(alsStore.db.revision || 0) + 1;
      alsStore.db.last_mutated_at = new Date().toISOString();
      saasRef?.scheduleSaveRoomDb(alsStore.slug, immediate);
      return;
    }
    saveInvokeSeq++;
    bumpDbRevision();
    scheduleAsyncDbFlush(immediate);
    schedulePostgresSave(immediate, options);
  }

  const DEFAULT_WORKSPACE_CHECKPOINT_PRESETS = [
    {
      id: "builtin_video",
      label: "🎬 Video Content",
      department: "Marketing",
      items: ["Pembuatan Script / Naskah", "Persiapan Aset Visual", "Shooting / Recording", "Editing & Post-Production"],
    },
    {
      id: "builtin_design",
      label: "🎨 Graphic & Design",
      department: "Marketing",
      items: ["Brief & Riset Konsep", "Draft Desain Awal", "Review & Revisi", "Final Export Asset"],
    },
    {
      id: "builtin_web",
      label: "💻 Web & Tech",
      department: "IT",
      items: ["Requirement & Wireframe", "UI/UX Design", "Frontend / Backend Dev", "QA & Final Testing"],
    },
    {
      id: "builtin_daily_content",
      label: "Daily Content",
      department: "Marketing",
      items: ["Ide & Brief Konten", "Copywriting & Caption", "Produksi Visual / Video", "Review & Approval", "Scheduling & Posting"],
    },
    {
      id: "builtin_seasonal_menu",
      label: "Seasonal Menu",
      department: "Marketing",
      items: [
        "Riset & Konsep Menu",
        "R&D Resep & Trial Produk",
        "Costing & HPP",
        "Approval Direksi",
        "Photoshoot & Key Visual",
        "Desain Materi Promosi",
        "Cetak & Distribusi POSM",
        "Training Tim Outlet",
        "Persiapan Bahan Baku",
        "Teaser & Kampanye Sosmed",
        "Launching & Evaluasi",
      ],
    },
  ];

  function normalizeCheckpointTplDept(raw: any): string {
    const clean = String(raw || "").trim();
    if (!clean) return "";
    if (["semua divisi", "all", "kolaborasi", "all divisions"].includes(clean.toLowerCase())) {
      return "";
    }
    return clean;
  }

  function resolveEffectiveCheckpointTplDept(reqUser: any, requestedDept?: any): string {
    const roleLower = String(reqUser?.role || "").toLowerCase();
    const isAdminRole = ["super_admin", "workspace_admin", "admin", "bod"].includes(roleLower);
    const userDept = normalizeCheckpointTplDept(reqUser?.department || reqUser?.division);
    const reqDept = normalizeCheckpointTplDept(requestedDept);
    if (isAdminRole) {
      return reqDept || userDept || "Umum";
    }
    return userDept || reqDept || "Umum";
  }

  function normalizeCheckpointTplScope(raw: any): "division" | "project" {
    return String(raw || "").trim().toLowerCase() === "project" ? "project" : "division";
  }

  function resolveCheckpointTemplateContext(reqUser: any, rawParams: any = {}) {
    const roleLower = String(reqUser?.role || "").toLowerCase();
    const isAdminRole = ["super_admin", "workspace_admin", "admin", "bod"].includes(roleLower);
    const userDept = normalizeCheckpointTplDept(reqUser?.department || reqUser?.division) || "Umum";
    const reqDeptRaw = String(rawParams?.department || "").trim();
    const reqDept = normalizeCheckpointTplDept(reqDeptRaw);
    const reqBoardId = String(rawParams?.board_id || "").trim();
    const reqProjectId = String(rawParams?.project_id || "").trim();

    const boards = Array.isArray(db.boards) ? db.boards : [];
    const targetBoard =
      (reqBoardId ? boards.find((b: any) => b && String(b.id) === reqBoardId) : null) ||
      (reqProjectId ? boards.find((b: any) => b && String(b.project_id || "") === reqProjectId) : null) ||
      null;

    const reqDeptIsCollab = ["semua divisi", "all", "kolaborasi", "all divisions"].includes(reqDeptRaw.toLowerCase());
    const isProjectBoard = Boolean(
      (targetBoard && isBoardCollaborativeServer(targetBoard)) ||
        reqProjectId ||
        reqDeptIsCollab ||
        rawParams?.is_project_board === true ||
        rawParams?.is_project_board === "1"
    );

    let hasBoardAccess = true;
    if (targetBoard && reqUser) {
      if (!isAdminRole) {
        const uid = String(reqUser.user_id || "").trim();
        const scopeInfo = getBoardAllowedMemberIds(targetBoard);
        const isCreator = String(targetBoard.created_by || "").trim() === uid;
        const isInvited =
          Array.isArray(targetBoard.invited_member_ids) && targetBoard.invited_member_ids.includes(uid);
        const isAllowed = scopeInfo.allowedIds.includes(uid);
        const isDeptMember =
          !isBoardCollaborativeServer(targetBoard) &&
          normalizeCheckpointTplDept(targetBoard.department).toLowerCase() === userDept.toLowerCase();
        hasBoardAccess = Boolean(isCreator || isInvited || isAllowed || isDeptMember);
      }
    }

    // In Board Project, every account carries strictly its OWN division templates (+ project-scoped templates of that board).
    // In regular Division Boards, admins can inspect the selected board's division; staff strictly use their own division.
    const effectiveDept = isProjectBoard
      ? userDept
      : isAdminRole
      ? reqDept || userDept || "Umum"
      : userDept || reqDept || "Umum";

    return {
      isAdminRole,
      userDept,
      effectiveDept,
      isProjectBoard,
      hasBoardAccess,
      boardId: String(targetBoard?.id || reqBoardId || "").trim(),
      projectId: String(targetBoard?.project_id || reqProjectId || "").trim(),
      boardName: String(targetBoard?.name || rawParams?.board_name || "").trim(),
    };
  }

  function filterCheckpointTemplatesForContext(list: any[], ctx: ReturnType<typeof resolveCheckpointTemplateContext>) {
    const deptKey = String(ctx.effectiveDept || "Umum").toLowerCase();
    return (Array.isArray(list) ? list : []).filter((t: any) => {
      if (!t || typeof t !== "object") return false;
      const tScope = normalizeCheckpointTplScope(t.scope);
      if (tScope === "project") {
        if (!ctx.isProjectBoard || !ctx.hasBoardAccess) return false;
        const tBoardId = String(t.board_id || "").trim();
        const tProjectId = String(t.project_id || "").trim();
        return Boolean(
          (ctx.boardId && tBoardId && tBoardId === ctx.boardId) ||
            (ctx.projectId && tProjectId && tProjectId === ctx.projectId)
        );
      }
      const tDept = (normalizeCheckpointTplDept(t.department || "Umum") || "Umum").toLowerCase();
      return tDept === deptKey;
    });
  }

  function ensureWorkspaceCheckpointTemplates() {
    db.workspace = db.workspace && typeof db.workspace === "object" ? db.workspace : {};
    const topDel = Array.isArray(db.deleted_checkpoint_template_ids) ? db.deleted_checkpoint_template_ids : [];
    const wsDel = Array.isArray(db.workspace.deleted_checkpoint_template_ids)
      ? db.workspace.deleted_checkpoint_template_ids
      : [];
    const mergedDel = Array.from(
      new Set([...topDel, ...wsDel].map((x: any) => String(x || "").trim()).filter(Boolean))
    );
    db.deleted_checkpoint_template_ids = mergedDel;
    db.workspace.deleted_checkpoint_template_ids = mergedDel;
    const delSet = new Set<string>(mergedDel);

    const resolveTplDept = (t: any, matchedBuiltin?: any): string => {
      const explicit = normalizeCheckpointTplDept(t?.department || t?.division);
      if (explicit) return explicit;
      if (matchedBuiltin?.department) return matchedBuiltin.department;
      const createdBy = String(t?.created_by || "").trim();
      if (createdBy) {
        const creator = (db.users || []).find((u: any) => u.user_id === createdBy);
        const creatorDept = normalizeCheckpointTplDept(creator?.department || creator?.division);
        if (creatorDept) return creatorDept;
      }
      return "Umum";
    };

    const existingList = Array.isArray(db.workspace.checkpoint_templates)
      ? db.workspace.checkpoint_templates
      : [];

    if (!db.workspace.checkpoint_templates_initialized) {
      const mergedMap = new Map<string, any>();
      const seenLabels = new Set<string>();

      const addCandidate = (tpl: any) => {
        if (!tpl || typeof tpl !== "object") return;
        const label = String(tpl.label || "").trim();
        const items = (Array.isArray(tpl.items) ? tpl.items : [])
          .map((it: any) => String(it || "").trim())
          .filter(Boolean);
        if (!label || items.length === 0) return;
        const matchedBuiltin = DEFAULT_WORKSPACE_CHECKPOINT_PRESETS.find(
          (b) => b.id === tpl.id || b.label.trim().toLowerCase() === label.toLowerCase()
        );
        const id = String(tpl.id || matchedBuiltin?.id || `tpl_${label.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`).trim();
        if (!id || delSet.has(id)) return;
        const scope = normalizeCheckpointTplScope(tpl.scope);
        const boardId = scope === "project" && tpl.board_id ? String(tpl.board_id).trim() : null;
        const projectId = scope === "project" && tpl.project_id ? String(tpl.project_id).trim() : null;
        const boardName = scope === "project" && tpl.board_name ? String(tpl.board_name).trim() : null;
        const department = resolveTplDept(tpl, matchedBuiltin);
        const scopeTarget = scope === "project" ? (boardId || projectId || "project") : department.toLowerCase();
        const labelKey = `${scope}::${scopeTarget}::${label.toLowerCase()}`;
        if (mergedMap.has(id) || seenLabels.has(labelKey)) return;
        seenLabels.add(labelKey);
        mergedMap.set(id, {
          id,
          label,
          items,
          scope,
          department,
          ...(boardId ? { board_id: boardId } : {}),
          ...(projectId ? { project_id: projectId } : {}),
          ...(boardName ? { board_name: boardName } : {}),
          ...(tpl.created_by ? { created_by: String(tpl.created_by) } : {}),
          ...(tpl.created_by_name ? { created_by_name: String(tpl.created_by_name) } : {}),
          ...(tpl.updated_by ? { updated_by: String(tpl.updated_by) } : {}),
          updated_at: tpl.updated_at || new Date().toISOString(),
        });
      };

      // First include any existing workspace templates
      for (const t of existingList) addCandidate(t);
      // Then include defaults (unless deleted)
      for (const d of DEFAULT_WORKSPACE_CHECKPOINT_PRESETS) addCandidate(d);
      // Also migrate any custom templates previously saved in user prefs
      if (db.prefs && typeof db.prefs === "object") {
        for (const prefObj of Object.values(db.prefs)) {
          if (!prefObj || typeof prefObj !== "object") continue;
          const p = prefObj as any;
          const userTpls = Array.isArray(p.user_checkpoint_templates)
            ? p.user_checkpoint_templates
            : Array.isArray(p.checkpoint_templates)
            ? p.checkpoint_templates
            : [];
          for (const ut of userTpls) addCandidate(ut);
        }
      }

      db.workspace.checkpoint_templates = Array.from(mergedMap.values());
      db.workspace.checkpoint_templates_initialized = true;
    } else {
      db.workspace.checkpoint_templates = existingList
        .filter((t: any) => t && typeof t === "object" && t.label && Array.isArray(t.items))
        .map((t: any) => {
          const createdBy = t.created_by ? String(t.created_by).trim() : "";
          const resolvedCreator = createdBy
            ? (db.users || []).find((u: any) => u.user_id === createdBy)
            : null;
          const matchedBuiltin = DEFAULT_WORKSPACE_CHECKPOINT_PRESETS.find(
            (b) => b.id === t.id || b.label.trim().toLowerCase() === String(t.label).trim().toLowerCase()
          );
          const scope = normalizeCheckpointTplScope(t.scope);
          const boardId = scope === "project" && t.board_id ? String(t.board_id).trim() : null;
          const projectId = scope === "project" && t.project_id ? String(t.project_id).trim() : null;
          const boardName = scope === "project" && t.board_name ? String(t.board_name).trim() : null;
          const department = resolveTplDept(t, matchedBuiltin);
          return {
            ...t,
            id: String(t.id || `tpl_${String(t.label).toLowerCase().replace(/[^a-z0-9]+/g, "_")}`).trim(),
            label: String(t.label).trim(),
            items: t.items.map((x: any) => String(x || "").trim()).filter(Boolean),
            scope,
            department,
            ...(boardId ? { board_id: boardId } : {}),
            ...(projectId ? { project_id: projectId } : {}),
            ...(boardName ? { board_name: boardName } : {}),
            ...(createdBy ? { created_by: createdBy } : {}),
            ...(t.created_by_name || resolvedCreator?.name
              ? { created_by_name: String(t.created_by_name || resolvedCreator?.name || "").trim() }
              : {}),
          };
        })
        .filter((t: any) => t.id && t.items.length > 0 && !delSet.has(t.id));
    }
    return db.workspace.checkpoint_templates;
  }

  const INLINE_DATA_IMAGE_RE = /data:image\/(png|jpeg|jpg|gif|webp);base64,([A-Za-z0-9+/=]{2048,})/gi;

  function externalizeInlineImagesInHtml(html: any): string {
    if (typeof html !== "string" || !html.includes("data:image/")) return html;
    let changed = false;
    const replaced = html.replace(INLINE_DATA_IMAGE_RE, (fullMatch, rawExt, b64) => {
      try {
        const cleanB64 = String(b64 || "").replace(/\s+/g, "");
        const buf = Buffer.from(cleanB64, "base64");
        if (!buf || buf.length < 64) return fullMatch;
        const extNorm = String(rawExt || "png").toLowerCase() === "jpeg" ? "jpg" : String(rawExt || "png").toLowerCase();
        const mimetype = extNorm === "jpg" ? "image/jpeg" : `image/${extNorm}`;
        const hash = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 20);
        const fileId = `img_${hash}`;
        const filename = `${fileId}.${extNorm}`;
        const diskPath = path.join(UPLOADS_DIR, filename);

        if (!fs.existsSync(UPLOADS_DIR)) {
          fs.mkdirSync(UPLOADS_DIR, { recursive: true });
        }
        if (!fs.existsSync(diskPath)) {
          fs.writeFileSync(diskPath, buf);
        }

        if (!db.files || typeof db.files !== "object") db.files = {};
        if (!db.files[fileId]) {
          db.files[fileId] = {
            id: fileId,
            name: filename,
            filename,
            mimetype,
            size: buf.length,
          };
          void saveUploadedFileToPostgres({
            id: fileId,
            filename,
            originalName: filename,
            mimetype,
            sizeBytes: buf.length,
            buffer: buf,
          }).catch(() => {});
        }
        changed = true;
        return `/api/files/${fileId}`;
      } catch {
        return fullMatch;
      }
    });
    return changed ? replaced : html;
  }

  function slimEmbeddedTaskSnapshot(taskObj: any) {
    if (!taskObj || typeof taskObj !== "object") return taskObj;
    const approvals = taskObj.approvals || taskObj.approval || undefined;
    return {
      id: taskObj.id,
      number: taskObj.number,
      number_str: taskObj.number_str,
      title: taskObj.title,
      status: taskObj.status,
      priority: taskObj.priority,
      progress: taskObj.progress,
      deadline: taskObj.deadline ?? null,
      deadline_compliance: taskObj.deadline_compliance,
      department: taskObj.department,
      board_id: taskObj.board_id,
      project_id: taskObj.project_id ?? null,
      assignee_id: taskObj.assignee_id ?? null,
      assignee_ids: Array.isArray(taskObj.assignee_ids) ? taskObj.assignee_ids : [],
      requestor_id: taskObj.requestor_id ?? null,
      requestor_ids: Array.isArray(taskObj.requestor_ids) ? taskObj.requestor_ids : [],
      created_by: taskObj.created_by ?? null,
      link_url: taskObj.link_url ?? "",
      completed_at: taskObj.completed_at ?? null,
      updated_at: taskObj.updated_at ?? null,
      ...(approvals ? { approvals: { ...approvals }, approval: { ...approvals } } : {}),
    };
  }

  function migrateInlineDataImagesInDb(): boolean {
    let migrated = false;
    if (Array.isArray(db.tasks)) {
      for (const t of db.tasks) {
        if (!t || typeof t !== "object") continue;
        if (typeof t.description === "string" && t.description.includes("data:image/")) {
          const nextDesc = externalizeInlineImagesInHtml(t.description);
          if (nextDesc !== t.description) {
            t.description = nextDesc;
            migrated = true;
          }
        }
      }
    }
    if (Array.isArray(db.messages)) {
      for (const m of db.messages) {
        if (!m || typeof m !== "object") continue;
        if (m.task && typeof m.task === "object") {
          const hasHeavyFields =
            "description" in m.task ||
            "activity" in m.task ||
            "comments" in m.task ||
            "checkpoints" in m.task ||
            "attachments" in m.task;
          if (hasHeavyFields) {
            if (typeof m.task.description === "string" && m.task.description.includes("data:image/")) {
              externalizeInlineImagesInHtml(m.task.description);
            }
            m.task = slimEmbeddedTaskSnapshot(m.task);
            migrated = true;
          }
        }
      }
    }
    if (Array.isArray(db.posts)) {
      for (const p of db.posts) {
        if (!p || typeof p !== "object") continue;
        if (typeof p.content === "string" && p.content.includes("data:image/")) {
          const nextContent = externalizeInlineImagesInHtml(p.content);
          if (nextContent !== p.content) {
            p.content = nextContent;
            migrated = true;
          }
        }
      }
    }
    if (migrated) {
      console.log("[Perf] Externalized inline base64 images & slimmed embedded task snapshots in DB.");
    }
    return migrated;
  }

  // Load persistent DB state on startup
  loadDbFromFile();
  ensureMarketplaceData(db);
  ensureWorkspaceCheckpointTemplates();
  if (migrateInlineDataImagesInDb()) {
    saveDbToFile(true);
  }

  // Clean up any historical approval/rejection text messages so only clean approval cards remain
  if (Array.isArray(db.messages)) {
    db.messages = db.messages.filter((m: any) => 
      !m.id?.startsWith('msg_approved_') && 
      !m.id?.startsWith('msg_rejected_') && 
      !m.text?.startsWith('✅ Permintaan akses') && 
      !m.text?.startsWith('❌ Permintaan akses')
    );
  }

  // Ensure access_requests array & password reset stores exist
  if (!Array.isArray(db.access_requests)) {
    db.access_requests = [];
  }
  if (!db.password_reset_secrets || typeof db.password_reset_secrets !== "object") {
    db.password_reset_secrets = {};
  }
  function generateRecoveryKey() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const seg = (n: number) => Array.from({ length: n }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
    return `CRCL-${seg(4)}-${seg(4)}`;
  }
  function setEncryptedRecoveryKey(plainKey: string) {
    const clean = String(plainKey || "").trim().toUpperCase();
    db.recovery_key_enc = encryptSecret(clean, MASTER_KEY);
    db.recovery_key_hash = digestSecret(clean, MASTER_KEY);
    delete db.recovery_key;
    return clean;
  }
  function getDecryptedRecoveryKey(): string {
    if (db.recovery_key_enc) {
      const dec = decryptSecret(db.recovery_key_enc, MASTER_KEY);
      if (dec) return dec;
    }
    if (db.recovery_key) {
      return setEncryptedRecoveryKey(db.recovery_key);
    }
    return setEncryptedRecoveryKey(generateRecoveryKey());
  }
  function migrateSecurityAtRest(): boolean {
    let changed = false;
    if (Array.isArray(db.users)) {
      db.users.forEach((u: any) => {
        if (!u || typeof u !== "object") return;
        if (typeof u.password === "string" && u.password.length > 0) {
          if (!isPasswordHashed(u.password_hash)) {
            u.password_hash = hashPassword(u.password);
            u.password_updated_at = u.password_updated_at || new Date().toISOString();
          }
          delete u.password;
          changed = true;
        }
        if (typeof u.token_version !== "number" || u.token_version < 1) {
          u.token_version = 1;
          changed = true;
        }
      });
    }
    if (db.recovery_key) {
      setEncryptedRecoveryKey(db.recovery_key);
      changed = true;
    } else if (!db.recovery_key_enc || !decryptSecret(db.recovery_key_enc, MASTER_KEY)) {
      setEncryptedRecoveryKey(generateRecoveryKey());
      changed = true;
    }
    if (db.password_reset_secrets && typeof db.password_reset_secrets === "object") {
      Object.entries(db.password_reset_secrets).forEach(([k, v]) => {
        if (typeof v === "string" && v.length > 0 && !isPasswordHashed(v)) {
          db.password_reset_secrets[k] = hashPassword(v);
          changed = true;
        }
      });
    }
    return changed;
  }
  function computeProfileCompletion(u: any) {
    if (!u || typeof u !== "object") {
      return { percent: 0, filledCount: 0, totalCount: 9, isVerified: false };
    }
    if (u.is_bot || u.role === "assistant") {
      return { percent: 100, filledCount: 1, totalCount: 1, isVerified: true };
    }
    const isAdminRole = ["super_admin", "workspace_admin"].includes(u.role);
    const isCustomMode = u.work_mode === "Custom" || u.work_mode === "Kustom";
    const hasSkills = Array.isArray(u.skills) && u.skills.filter((s: any) => String(s || "").trim()).length > 0;
    const checks = [
      Boolean(String(u.name || "").trim()),
      Boolean(String(u.phone || "").trim()),
      Boolean(String(u.employee_id || "").trim()),
      Boolean(String(u.employment_status || "").trim()),
      Boolean(String(u.join_date || "").trim()),
      ...(isAdminRole
        ? [
            Boolean(String(u.job_title || "").trim()),
            Boolean(String(u.department || "").trim()),
            Boolean(String(u.team || "").trim()),
          ]
        : []),
      Boolean(String(u.work_mode || "").trim()),
      ...(isCustomMode ? [Boolean(String(u.custom_location || "").trim())] : []),
      Boolean(String(u.city || "").trim()),
      Boolean(String(u.office || "").trim()),
      hasSkills,
      Boolean(String(u.bio || "").trim()),
    ];
    const totalCount = checks.length;
    const filledCount = checks.filter(Boolean).length;
    const percent = totalCount > 0 ? Math.round((filledCount / totalCount) * 100) : 0;
    return {
      percent,
      filledCount,
      totalCount,
      isVerified: filledCount === totalCount && totalCount > 0,
    };
  }

  function ensureProfileCompletionReminder(user: any, force = false) {
    if (!user || user.is_bot || user.role === "assistant" || user.is_demo || user.status !== "active") {
      return;
    }
    const comp = computeProfileCompletion(user);
    if (comp.isVerified) {
      user.is_verified = true;
      return;
    }
    if (user.profile_verify_notified && !force) return;
    user.profile_verify_notified = true;
    createNotification({
      user_id: user.user_id,
      title: "Lengkapi Profil 100% untuk Centang Verified",
      body: `Profil Anda saat ini terisi ${comp.percent}%. Isi semua kolom di Ubah Profil agar akun Anda mendapat lencana Verified.`,
      type: "profile_verify",
      category: "system",
      link: `/people/${user.user_id}?edit=1`,
      actor_id: CIRCLE_BOT_ID,
    });
  }

  function sanitizeUser(u: any) {
    if (!u || typeof u !== "object") return u;
    const { password: _pw, password_hash: _pwh, ...rest } = u;
    const comp = computeProfileCompletion(u);
    return {
      ...rest,
      availability_status: u.availability_status || "online",
      live_location: u.share_location === false ? null : (u.live_location || null),
      is_verified: Boolean(comp.isVerified),
      profile_completion: comp.percent,
      has_password: Boolean(u.password_hash || u.password),
      security_encryption: "scrypt+AES-256-GCM"
    };
  }
  function sanitizeUsersList(list: any[]) {
    if (!Array.isArray(list)) return [];
    return list
      .map(sanitizeUser)
      .sort((a: any, b: any) => {
        const nameA = String(a?.name || a?.email || "").trim();
        const nameB = String(b?.name || b?.email || "").trim();
        return nameA.localeCompare(nameB, "id", { sensitivity: "base" });
      });
  }

  function ensureVapidKeys(): { publicKey: string; privateKey: string } {
    let keys: { publicKey: string; privateKey: string } | null = null;
    if (db.vapid_keys_enc) {
      const dec = decryptSecret(db.vapid_keys_enc, MASTER_KEY);
      if (dec) {
        try {
          const parsed = JSON.parse(dec);
          if (parsed?.publicKey && parsed?.privateKey) keys = parsed;
        } catch {}
      }
    }
    if (!keys) {
      keys = webpush.generateVAPIDKeys();
      db.vapid_keys_enc = encryptSecret(JSON.stringify(keys), MASTER_KEY);
      saveDbToFile();
    }
    try {
      webpush.setVapidDetails("mailto:security@asliri.local", keys.publicKey, keys.privateKey);
    } catch {}
    return keys;
  }

  function sendWebPushToUser(userId: string, payload: Record<string, any>) {
    if (!userId || userId === CIRCLE_BOT_ID) return;
    const userPrefs = db.prefs?.[userId]?.notifications || {};
    const cat = String(payload?.category || "general");
    if (cat === "dm" && userPrefs.messages === false) return;
    if (cat !== "dm" && cat !== "general" && cat !== "system" && userPrefs[cat] === false) return;

    const subsMap = db.push_subscriptions;
    const list = subsMap && Array.isArray(subsMap[userId]) ? subsMap[userId] : [];
    if (!list.length) return;

    ensureVapidKeys();
    const jsonPayload = JSON.stringify(payload);
    list.forEach((sub: any) => {
      if (!sub?.endpoint) return;
      webpush.sendNotification(sub, jsonPayload).catch((err: any) => {
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          db.push_subscriptions[userId] = (db.push_subscriptions[userId] || []).filter(
            (x: any) => x?.endpoint !== sub.endpoint
          );
          saveDbToFile();
        }
      });
    });
  }

  // Ensure no duplicate priority in task_fields
  if (Array.isArray(db.workspace?.task_fields)) {
    db.workspace.task_fields = db.workspace.task_fields.filter(
      (f: any) => f?.name?.toLowerCase() !== "priority" && f?.name?.toLowerCase() !== "estimate"
    );
  }

  // Ensure Assistant Bot user exists
  const CIRCLE_BOT_ID = "user_circle_assistant";
  let circleBot = db.users.find((u: any) => u.user_id === CIRCLE_BOT_ID);
  if (!circleBot) {
    circleBot = {
      user_id: CIRCLE_BOT_ID,
      email: "asli-bot@asliri.local",
      name: db.workspace.assistant_name || "Asli",
      role: "assistant",
      job_title: "Workspace AI Assistant",
      department: "System",
      online: true,
      is_demo: false,
      is_bot: true,
      status: "active",
      avatar: db.workspace.assistant_avatar || "https://api.dicebear.com/7.x/bottts/svg?seed=AsliWorkspace&backgroundColor=FF5364",
      picture: db.workspace.assistant_avatar || "https://api.dicebear.com/7.x/bottts/svg?seed=AsliWorkspace&backgroundColor=FF5364"
    };
    db.users.push(circleBot);
  } else {
    circleBot.name = db.workspace.assistant_name || circleBot.name || "Asli";
    if (db.workspace.assistant_avatar) {
      circleBot.avatar = db.workspace.assistant_avatar;
      circleBot.picture = db.workspace.assistant_avatar;
    }
  }

  // Ensure Super Admin user saeful@asliri.id exists & saeful.rohman@asliri.id is promoted to super_admin
  let saefulAdmin = db.users.find((u: any) => u.email?.toLowerCase() === "saeful@asliri.id");
  if (!saefulAdmin) {
    saefulAdmin = {
      user_id: "user_superadmin_saeful",
      email: "saeful@asliri.id",
      password_hash: hashPassword("AsliRi2026!"),
      password_updated_at: new Date().toISOString(),
      token_version: 1,
      name: "Saeful",
      role: "super_admin",
      job_title: "Super Administrator",
      department: "Management",
      online: true,
      is_demo: false,
      status: "active",
      avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80",
      picture: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80"
    };
    db.users.push(saefulAdmin);
  } else {
    saefulAdmin.role = "super_admin";
    saefulAdmin.status = "active";
    if (!saefulAdmin.password_hash && !saefulAdmin.password) {
      saefulAdmin.password_hash = hashPassword("AsliRi2026!");
      saefulAdmin.password_updated_at = new Date().toISOString();
    }
  }

  let saefulRohmanPromoted = false;
  const saefulRohmanAdmin = db.users.find((u: any) => String(u?.email || "").toLowerCase().trim() === "saeful.rohman@asliri.id");
  if (saefulRohmanAdmin) {
    if (saefulRohmanAdmin.role !== "super_admin" || saefulRohmanAdmin.status !== "active") {
      saefulRohmanAdmin.role = "super_admin";
      saefulRohmanAdmin.status = "active";
      if (!saefulRohmanAdmin.org_unit_id) saefulRohmanAdmin.org_unit_id = "unit_mgmt";
      saefulRohmanPromoted = true;
    }
  }

  // Ensure Admin ASLI RI has a password set
  const defaultAdmin = db.users.find((u: any) => u.email?.toLowerCase() === "admin@asliri.local");
  if (defaultAdmin && !defaultAdmin.password_hash && !defaultAdmin.password) {
    defaultAdmin.password_hash = hashPassword("AdminAsliRi2026!");
    defaultAdmin.password_updated_at = new Date().toISOString();
  }

  const PURGED_TESTER_USER_IDS = new Set<string>([
    "user_g_e232f75102",
    "user_g_6136358215",
    "user_g_9187e6f0d2",
    "user_1795703796220",
    "user_g_d45ca9e11d",
    "user_test_mkt",
    "user_g_9bbc314397",
    "user_g_ba2b982a77",
  ]);
  const PURGED_TESTER_USER_EMAILS = new Set<string>([
    "test.bypass@gmail.com",
    "test.asli@asliri.id",
    "smoke.ext@gmail.com",
    "verify_1795703796213@asliri.id",
    "smoke.asli@asliri.id",
    "delext_1795882470821@gmail.com",
    "deltest_1795882470790@asliri.id",
    "jessica@asliri.id",
  ]);

  function isPurgedTesterAccount(userId?: string, email?: string): boolean {
    const cleanUid = userId ? String(userId).trim() : "";
    const cleanEmail = email ? String(email).toLowerCase().trim() : "";
    if (cleanUid && PURGED_TESTER_USER_IDS.has(cleanUid)) return true;
    if (cleanEmail && PURGED_TESTER_USER_EMAILS.has(cleanEmail)) return true;
    return false;
  }

  function isFallbackAvatar(url: any): boolean {
    const s = String(url || "").trim();
    return !s || s.includes("api.dicebear.com") || s.startsWith("data:image/svg+xml");
  }

  function mergeDuplicateServerUsers(existing: any, incoming: any): any {
    const curTime = new Date(existing?.updated_at || existing?.created_at || 0).getTime() || 0;
    const incTime = new Date(incoming?.updated_at || incoming?.created_at || 0).getTime() || 0;
    const curKeys = Object.keys(existing || {}).length;
    const incKeys = Object.keys(incoming || {}).length;
    const incomingWins = incTime > curTime || (incTime === curTime && incKeys > curKeys);

    const primary = incomingWins ? incoming : existing;
    const secondary = incomingWins ? existing : incoming;
    const merged: any = { ...secondary, ...primary };

    for (const [k, v] of Object.entries(secondary || {})) {
      const pv = merged[k];
      const isEmptyPrimary =
        pv === undefined || pv === null || pv === "" || (Array.isArray(pv) && pv.length === 0);
      const hasSecondary =
        v !== undefined && v !== null && v !== "" && (!Array.isArray(v) || v.length > 0);
      if (isEmptyPrimary && hasSecondary) {
        merged[k] = v;
      }
    }

    if (isFallbackAvatar(merged.avatar) && !isFallbackAvatar(secondary?.avatar)) {
      merged.avatar = secondary.avatar;
    }
    if (isFallbackAvatar(merged.picture) && !isFallbackAvatar(secondary?.picture)) {
      merged.picture = secondary.picture;
    }
    if (isFallbackAvatar(merged.avatar) && !isFallbackAvatar(merged.picture)) {
      merged.avatar = merged.picture;
    }
    if (isFallbackAvatar(merged.picture) && !isFallbackAvatar(merged.avatar)) {
      merged.picture = merged.avatar;
    }

    if (existing?.status === "active" || incoming?.status === "active") {
      merged.status = "active";
    }
    if (existing?.role === "super_admin" || incoming?.role === "super_admin") {
      merged.role = "super_admin";
    }
    merged.token_version = Math.max(
      Number(existing?.token_version || 1),
      Number(incoming?.token_version || 1)
    );
    if (existing?.password_hash && !merged.password_hash) {
      merged.password_hash = existing.password_hash;
      merged.password_updated_at = existing.password_updated_at;
    } else if (incoming?.password_hash && !merged.password_hash) {
      merged.password_hash = incoming.password_hash;
      merged.password_updated_at = incoming.password_updated_at;
    }
    if (existing?.user_id) {
      merged.user_id = String(existing.user_id).trim();
    }
    if (merged.email) {
      merged.email = String(merged.email).trim();
    }
    return merged;
  }

  function deduplicateAndSanitizeUsersInDb(options?: {
    persist?: boolean;
    bumpRevision?: boolean;
  }): boolean {
    let changed = false;

    if (!Array.isArray(db.deleted_user_ids)) db.deleted_user_ids = [];
    if (!Array.isArray(db.deleted_user_emails)) db.deleted_user_emails = [];
    if (!Array.isArray(db.deleted_entity_ids)) db.deleted_entity_ids = [];

    const prevDelIdCount = db.deleted_user_ids.length;
    const prevDelEmailCount = db.deleted_user_emails.length;
    db.deleted_user_ids = Array.from(
      new Set(
        [...db.deleted_user_ids, ...Array.from(PURGED_TESTER_USER_IDS)]
          .map((id: any) => String(id || "").trim())
          .filter(Boolean)
      )
    );
    db.deleted_user_emails = Array.from(
      new Set(
        [...db.deleted_user_emails, ...Array.from(PURGED_TESTER_USER_EMAILS)]
          .map((e: any) => String(e || "").toLowerCase().trim())
          .filter(Boolean)
      )
    );
    if (
      db.deleted_user_ids.length !== prevDelIdCount ||
      db.deleted_user_emails.length !== prevDelEmailCount
    ) {
      changed = true;
    }

    const delIdSet = new Set<string>(db.deleted_user_ids);
    const delEmailSet = new Set<string>(db.deleted_user_emails);

    if (Array.isArray(db.users)) {
      const beforeUsersLen = db.users.length;
      const deduped: any[] = [];
      const idxById = new Map<string, number>();
      const idxByEmail = new Map<string, number>();

      for (const u of db.users) {
        if (!u || typeof u !== "object") {
          changed = true;
          continue;
        }
        const uid = String(u.user_id || u.id || "").trim();
        const email = String(u.email || "").toLowerCase().trim();
        if (!uid && !email) {
          changed = true;
          continue;
        }
        // Remove purged tester accounts (and any explicitly deleted non-bot/non-seed users)
        if (isPurgedTesterAccount(uid, email)) {
          changed = true;
          continue;
        }
        if (
          !u.is_bot &&
          uid !== CIRCLE_BOT_ID &&
          uid !== "user_admin1" &&
          uid !== "user_superadmin_saeful" &&
          ((uid && delIdSet.has(uid)) || (email && delEmailSet.has(email)))
        ) {
          changed = true;
          continue;
        }

        const existingIdx =
          (uid ? idxById.get(uid) : undefined) ??
          (email ? idxByEmail.get(email) : undefined);

        if (existingIdx === undefined) {
          const nextIdx = deduped.length;
          deduped.push(u);
          if (uid) idxById.set(uid, nextIdx);
          if (email) idxByEmail.set(email, nextIdx);
        } else {
          const merged = mergeDuplicateServerUsers(deduped[existingIdx], u);
          deduped[existingIdx] = merged;
          const mergedUid = String(merged.user_id || "").trim();
          const mergedEmail = String(merged.email || "").toLowerCase().trim();
          if (mergedUid) idxById.set(mergedUid, existingIdx);
          if (uid) idxById.set(uid, existingIdx);
          if (mergedEmail) idxByEmail.set(mergedEmail, existingIdx);
          if (email) idxByEmail.set(email, existingIdx);
          changed = true;
        }
      }

      if (deduped.length !== beforeUsersLen) {
        changed = true;
      }
      db.users = deduped;
    }

    // Clean references to purged tester IDs from groups, conversations, boards, org_units
    if (Array.isArray(db.groups)) {
      for (const g of db.groups) {
        if (!g || typeof g !== "object") continue;
        if (Array.isArray(g.member_ids)) {
          const next = Array.from(
            new Set(g.member_ids.filter((id: any) => !PURGED_TESTER_USER_IDS.has(String(id || "").trim())))
          );
          if (next.length !== g.member_ids.length) {
            g.member_ids = next;
            changed = true;
          }
        }
        if (Array.isArray(g.admin_ids)) {
          const next = Array.from(
            new Set(g.admin_ids.filter((id: any) => !PURGED_TESTER_USER_IDS.has(String(id || "").trim())))
          );
          if (next.length !== g.admin_ids.length) {
            g.admin_ids = next;
            changed = true;
          }
        }
      }
    }

    if (Array.isArray(db.conversations)) {
      for (const c of db.conversations) {
        if (!c || typeof c !== "object") continue;
        if (Array.isArray(c.member_ids)) {
          const next = Array.from(
            new Set(c.member_ids.filter((id: any) => !PURGED_TESTER_USER_IDS.has(String(id || "").trim())))
          );
          if (next.length !== c.member_ids.length) {
            c.member_ids = next;
            changed = true;
          }
        }
        if (Array.isArray(c.members)) {
          const next = Array.from(
            new Set(c.members.filter((id: any) => !PURGED_TESTER_USER_IDS.has(String(id || "").trim())))
          );
          if (next.length !== c.members.length) {
            c.members = next;
            changed = true;
          }
        }
      }
    }

    if (Array.isArray(db.boards)) {
      for (const b of db.boards) {
        if (!b || typeof b !== "object") continue;
        for (const field of ["member_ids", "invited_member_ids"]) {
          if (Array.isArray(b[field])) {
            const next = Array.from(
              new Set(b[field].filter((id: any) => !PURGED_TESTER_USER_IDS.has(String(id || "").trim())))
            );
            if (next.length !== b[field].length) {
              b[field] = next;
              changed = true;
            }
          }
        }
      }
    }

    if (Array.isArray(db.org_units)) {
      for (const o of db.org_units) {
        if (!o || typeof o !== "object") continue;
        if (Array.isArray(o.member_ids)) {
          const next = Array.from(
            new Set(o.member_ids.filter((id: any) => !PURGED_TESTER_USER_IDS.has(String(id || "").trim())))
          );
          if (next.length !== o.member_ids.length) {
            o.member_ids = next;
            changed = true;
          }
        }
        if (o.lead_id && PURGED_TESTER_USER_IDS.has(String(o.lead_id).trim())) {
          o.lead_id = null;
          changed = true;
        }
      }
    }

    // Remove tester/smoke/verify access requests and record their IDs in deleted_entity_ids
    if (Array.isArray(db.access_requests)) {
      const removedReqIds: string[] = [];
      const nextReqs = db.access_requests.filter((r: any) => {
        if (!r || typeof r !== "object") return false;
        const reqId = String(r.id || "").trim();
        const reqEmail = String(r.email || "").toLowerCase().trim();
        const reqName = String(r.name || "").toLowerCase().trim();
        const isTesterReq =
          reqId.startsWith("req_test_") ||
          PURGED_TESTER_USER_EMAILS.has(reqEmail) ||
          reqName === "test bypass" ||
          reqName === "test asli" ||
          reqName === "smoke ext" ||
          reqName === "smoke asli" ||
          reqName === "smoke external" ||
          reqName === "verify user";
        if (isTesterReq) {
          if (reqId) removedReqIds.push(reqId);
          return false;
        }
        return true;
      });
      if (nextReqs.length !== db.access_requests.length) {
        db.access_requests = nextReqs;
        if (removedReqIds.length > 0) {
          db.deleted_entity_ids = Array.from(new Set([...db.deleted_entity_ids, ...removedReqIds]));
        }
        changed = true;
      }
    }

    // Remove tester invitations
    if (Array.isArray(db.invitations)) {
      const nextInv = db.invitations.filter(
        (inv: any) => !PURGED_TESTER_USER_EMAILS.has(String(inv?.email || "").toLowerCase().trim())
      );
      if (nextInv.length !== db.invitations.length) {
        db.invitations = nextInv;
        changed = true;
      }
    }

    if (changed && options?.persist) {
      if (options?.bumpRevision) {
        db.revision = Number(db.revision || 1) + 10;
        db.last_mutated_at = new Date().toISOString();
      }
      saveDbToFile(true);
    }

    return changed;
  }

  // Migrate any legacy plaintext passwords or recovery keys to salted scrypt & AES-256-GCM on startup
  const didCleanUsers = deduplicateAndSanitizeUsersInDb({ persist: true, bumpRevision: true });
  if (migrateSecurityAtRest() || saefulRohmanPromoted) {
    if (!didCleanUsers) {
      saveDbToFile(true);
    } else {
      saveDbToFile(true);
    }
  }

  // Production cleanup: clear only initial uninitialized seed, NEVER wipe real persisted users/tasks/chats
  const hasRealUserData =
    (Array.isArray(db.tasks) && db.tasks.length > 0) ||
    (Array.isArray(db.messages) && db.messages.length > 3) ||
    (Array.isArray(db.posts) && db.posts.length > 1) ||
    (Array.isArray(db.users) && db.users.filter((u: any) => !u?.is_bot && u?.role !== "assistant").length > 2);

  if (!db.prod_clean_v2 && !hasRealUserData) {
    db.users = (db.users || []).filter(
      (u: any) => u.role === "super_admin" || u.user_id === CIRCLE_BOT_ID || u.is_bot || u.role === "assistant"
    );
    const validIds = new Set(db.users.map((u: any) => u.user_id));
    const validHumanIds = db.users
      .filter((u: any) => !u.is_bot && u.role !== "assistant" && u.user_id !== CIRCLE_BOT_ID)
      .map((u: any) => u.user_id);

    db.tasks = [];
    db.access_requests = [];
    db.invitations = [];
    db.notifications = [];
    db.activity = [];

    if (Array.isArray(db.messages)) {
      db.messages = db.messages.filter(
        (m: any) =>
          !m.id?.startsWith("msg_req_") &&
          !m.access_request &&
          validIds.has(m.sender_id)
      );
    }

    if (Array.isArray(db.conversations)) {
      db.conversations = db.conversations
        .filter((c: any) => {
          if (c.type === "dm") {
            const mems = Array.isArray(c.member_ids) ? c.member_ids : [];
            return mems.every((id: string) => validIds.has(id));
          }
          return true;
        })
        .map((c: any) => {
          const next = { ...c };
          if (Array.isArray(next.member_ids)) {
            next.member_ids = next.member_ids.filter((id: string) => validIds.has(id));
          }
          if (Array.isArray(next.members)) {
            next.members = next.members.filter((id: string) => validIds.has(id));
          }
          if (next.last_message?.id?.startsWith("msg_req_") || next.last_message?.access_request) {
            next.last_message = null;
          }
          return next;
        });
    }

    if (Array.isArray(db.groups)) {
      db.groups.forEach((g: any) => {
        g.member_ids = [...validHumanIds];
        g.members = [...validHumanIds];
        g.member_count = validHumanIds.length;
      });
    }

    if (Array.isArray(db.boards)) {
      db.boards.forEach((b: any) => {
        b.member_ids = [...validHumanIds];
      });
    }

    if (Array.isArray(db.projects)) {
      db.projects.forEach((p: any) => {
        if (!validIds.has(p.owner_id)) p.owner_id = "user_admin1";
        p.member_ids = [...validHumanIds];
      });
    }

    if (Array.isArray(db.meetings)) {
      db.meetings.forEach((m: any) => {
        if (!validIds.has(m.created_by)) m.created_by = "user_admin1";
        m.attendee_ids = Array.isArray(m.attendee_ids)
          ? m.attendee_ids.filter((id: string) => validIds.has(id))
          : [...validHumanIds];
        if (m.attendee_ids.length === 0) m.attendee_ids = [...validHumanIds];
      });
    }

    if (Array.isArray(db.posts)) {
      db.posts = db.posts
        .filter((p: any) => validIds.has(p.author_id))
        .map((p: any) => ({
          ...p,
          likes: Array.isArray(p.likes) ? p.likes.filter((id: string) => validIds.has(id)) : [],
          like_count: Array.isArray(p.likes) ? p.likes.filter((id: string) => validIds.has(id)).length : 0,
          reactions: { "👍": ["user_admin1"] },
          replies_preview: Array.isArray(p.replies_preview)
            ? p.replies_preview.filter((r: any) => validIds.has(r.author_id))
            : [],
          reply_count: Array.isArray(p.replies_preview)
            ? p.replies_preview.filter((r: any) => validIds.has(r.author_id)).length
            : 0
        }));
    }

    if (Array.isArray(db.org_units)) {
      db.org_units.forEach((u: any) => {
        if (u.head_id && !validIds.has(u.head_id)) {
          u.head_id = "user_admin1";
        }
      });
    }

    if (Array.isArray(db.drive_shortcuts)) {
      db.drive_shortcuts.forEach((s: any) => {
        if (!validIds.has(s.owner_id)) s.owner_id = "user_admin1";
        s.allowed_user_ids = [...validHumanIds];
      });
    }

    if (!validIds.has(db.session_user_id)) {
      db.session_user_id = "user_admin1";
    }

    db.prod_clean_v2 = true;
    saveDbToFile(true);
  } else if (!db.prod_clean_v2 && hasRealUserData) {
    db.prod_clean_v2 = true;
    saveDbToFile(true);
  }

  // Initialize boards without forcing all users into every board (division access is automatic)
  if (Array.isArray(db.boards)) {
    db.boards.forEach((b: any) => {
      if (!Array.isArray(b.invited_member_ids)) b.invited_member_ids = [];
      b.invited_member_ids = b.invited_member_ids.filter((id: string) => id !== CIRCLE_BOT_ID);
      b.member_ids = [...b.invited_member_ids];
    });
  }

  // Ensure all tasks have valid status, board_id, and synced assignee_ids
  if (Array.isArray(db.tasks)) {
    const defaultBoardId = db.boards?.[0]?.id || "brd_div_marketing";
    db.tasks.forEach((t: any) => {
      if (!t.status) t.status = "todo";
      if (!t.board_id || t.board_id === "brd_1") t.board_id = defaultBoardId;
      if (!t.priority) t.priority = "medium";
      let aIds = Array.isArray(t.assignee_ids) ? [...t.assignee_ids] : [];
      if (t.assignee_id && !aIds.includes(t.assignee_id)) aIds.unshift(t.assignee_id);
      aIds = aIds.filter((id: string) => Boolean(id) && id !== CIRCLE_BOT_ID);
      if (aIds.length === 0 && Array.isArray(t.checkpoints)) {
        const cpPics = t.checkpoints.map((c: any) => c?.assignee_id).filter((id: string) => Boolean(id) && id !== CIRCLE_BOT_ID);
        if (cpPics.length > 0) aIds = Array.from(new Set(cpPics));
      }
      t.assignee_ids = aIds;
      t.assignee_id = aIds[0] || null;
      if (t.assignee_id && Array.isArray(t.checkpoints)) {
        t.checkpoints = t.checkpoints.map((c: any) =>
          c && typeof c === "object" && !c.assignee_id && !c.unassigned
            ? { ...c, assignee_id: t.assignee_id }
            : c
        );
      }
    });
  }

  // Ensure all projects calculate progress strictly from real task data
  if (Array.isArray(db.projects)) {
    db.projects.forEach((p: any) => {
      const pTasks = (db.tasks || []).filter((t: any) => t.project_id === p.id);
      p.task_total = pTasks.length;
      p.task_done = pTasks.filter((t: any) => t.status === "done").length;
      p.progress = p.task_total > 0 ? Math.round((p.task_done / p.task_total) * 100) : 0;
    });
  }

  // Helper for color contrast
  function isDarkColor(hex: string): boolean {
    if (!hex || typeof hex !== 'string') return false;
    const c = hex.replace('#', '');
    if (c.length !== 6) return false;
    const r = parseInt(c.slice(0, 2), 16);
    const g = parseInt(c.slice(2, 4), 16);
    const b = parseInt(c.slice(4, 6), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance < 0.55;
  }

  // 13 Standard Task Item Types
  const DEFAULT_WORKSPACE_ITEM_TYPES = [
    { name: "Feed Post", color: "#FFE4E6", text_color: "#BE123C", border_color: "#FECDD3" },
    { name: "Reels", color: "#FFEDD5", text_color: "#C2410C", border_color: "#FED7AA" },
    { name: "Story", color: "#FEF08A", text_color: "#854D0E", border_color: "#FDE047" },
    { name: "Ads", color: "#DC2626", text_color: "#FFFFFF", border_color: "#B91C1C" },
    { name: "Youtube", color: "#FEE2E2", text_color: "#991B1B", border_color: "#FCA5A5" },
    { name: "Deck", color: "#2563EB", text_color: "#FFFFFF", border_color: "#1D4ED8" },
    { name: "Proposal", color: "#DDD6FE", text_color: "#4C1D95", border_color: "#C4B5FD" },
    { name: "Poster", color: "#F3E8FF", text_color: "#7E22CE", border_color: "#E9D5FF" },
    { name: "Campaign", color: "#DCFCE7", text_color: "#15803D", border_color: "#BBF7D0" },
    { name: "Research", color: "#BAE6FD", text_color: "#0369A1", border_color: "#7DD3FC" },
    { name: "Documentation", color: "#F1F5F9", text_color: "#334155", border_color: "#CBD5E1" },
    { name: "Photo Editing", color: "#CCFBF1", text_color: "#0F766E", border_color: "#99F6E4" },
    { name: "Printing", color: "#1E293B", text_color: "#FFFFFF", border_color: "#0F172A" }
  ];

  const LEGACY_DEFAULT_ITEM_NAMES = new Set([
    "article asset",
    "article copywriting",
    "socmed asset",
    "socmed copywriting",
    "video storyline",
    "video storyboard",
    "video editing",
    "deck copywriting",
    "deck asset",
    "documentation",
    "leads",
    "ui/ux",
    "shooting",
    "video motion",
    "request hr",
    "other",
  ]);

  if (!db.workspace) db.workspace = {};
  if (db.workspace.item_types_version !== 2) {
    const newNameSet = new Set(DEFAULT_WORKSPACE_ITEM_TYPES.map((x) => x.name.toLowerCase()));
    const customExtras = Array.isArray(db.workspace.item_types)
      ? db.workspace.item_types.filter(
          (x: any) =>
            x?.name &&
            !LEGACY_DEFAULT_ITEM_NAMES.has(String(x.name).trim().toLowerCase()) &&
            !newNameSet.has(String(x.name).trim().toLowerCase())
        )
      : [];
    db.workspace.item_types = [...DEFAULT_WORKSPACE_ITEM_TYPES, ...customExtras];
    db.workspace.item_types_version = 2;
    saveDbToFile();
  } else if (!Array.isArray(db.workspace.item_types)) {
    db.workspace.item_types = [...DEFAULT_WORKSPACE_ITEM_TYPES];
  }

  // Ensure default IP/Brand labels exist
  const DEFAULT_LABELS = [
    { id: "lbl_asliri", name: "ASLI RI", color: "#EF4444", description: "IP / Brand ASLI RI" },
    { id: "lbl_tixfly", name: "TIXFLY", color: "#8B5CF6", description: "IP / Brand TIXFLY" },
    { id: "lbl_bankabdi", name: "BANK ABDI", color: "#0EA5E9", description: "IP / Brand BANK ABDI" },
    { id: "lbl_tommy", name: "TOMMY FONDY", color: "#F97316", description: "IP / Brand TOMMY FONDY" },
    { id: "lbl_trinity", name: "TRINITY", color: "#EC4899", description: "IP / Brand TRINITY" },
    { id: "lbl_beezy", name: "BEEZY", color: "#EAB308", description: "IP / Brand BEEZY" },
    { id: "lbl_internal", name: "INTERNAL", color: "#1E293B", description: "IP / Brand INTERNAL" }
  ];

  if (!Array.isArray(db.labels)) {
    db.labels = [...DEFAULT_LABELS];
  } else {
    DEFAULT_LABELS.forEach((dl) => {
      const found = db.labels.find((l: any) => l.name.toLowerCase() === dl.name.toLowerCase() || l.id === dl.id);
      if (!found) {
        db.labels.push(dl);
      } else {
        if (!found.color) found.color = dl.color;
      }
    });
  }

  // Ensure official department groups exist
  const officialGroups = [
    { name: "Marketing", description: "Official channel for Marketing department discussions" },
    { name: "Sales", description: "Official channel for Sales department discussions" },
    { name: "IT", description: "Official channel for IT department discussions" },
    { name: "Finance", description: "Official channel for Finance department discussions" },
    { name: "Legal", description: "Official channel for Legal department discussions" },
    { name: "HRGA", description: "Official channel for HRGA department discussions" },
  ];

  officialGroups.forEach((og) => {
    const groupId = `group_official_${og.name.toLowerCase()}`;
    let g = db.groups.find((x: any) => x.id === groupId || (x.name === og.name && x.is_verified));
    const deptMems = (db.users || [])
      .filter((u: any) => {
        if (!u || u.is_bot || u.role === "assistant" || u.user_id === CIRCLE_BOT_ID) return false;
        return String(u.department || "").trim().toLowerCase() === og.name.toLowerCase();
      })
      .map((u: any) => u.user_id);

    if (g) {
      g.id = groupId;
      g.name = og.name;
      g.group_type = "department";
      g.is_verified = true;
      g.type = "group";
      const manualIds = Array.isArray(g.manually_joined_ids) ? g.manually_joined_ids : [];
      const leftIds = new Set(Array.isArray(g.left_member_ids) ? g.left_member_ids : []);
      g.member_ids = Array.from(new Set([...deptMems, ...manualIds])).filter((id: string) => id && id !== CIRCLE_BOT_ID && !leftIds.has(id));
      g.members = g.member_ids;
      g.member_count = g.member_ids.length;
    } else {
      g = {
        id: groupId,
        name: og.name,
        description: og.description,
        group_type: "department",
        is_verified: true,
        created_at: new Date().toISOString(),
        member_ids: [...deptMems],
        members: [...deptMems],
        member_count: deptMems.length,
        type: "group"
      };
      db.groups.push(g);
    }

    const convIdx = db.conversations.findIndex((c: any) => c.id === g.id || (c.name === og.name && c.is_verified));
    if (convIdx === -1) {
      db.conversations.push({ ...g });
    } else {
      const c = db.conversations[convIdx];
      c.id = g.id;
      c.name = g.name;
      c.group_type = "department";
      c.is_verified = true;
      c.type = "group";
      c.member_ids = [...g.member_ids];
      c.members = [...g.member_ids];
      c.member_count = g.member_ids.length;
    }
  });

  // Remove Circle Assistant from ALL group conversations and groups (Circle is strictly a DM chat bot)
  if (Array.isArray(db.groups)) {
    db.groups.forEach((g: any) => {
      if (Array.isArray(g.member_ids)) {
        g.member_ids = g.member_ids.filter((id: string) => id !== CIRCLE_BOT_ID);
      }
      if (Array.isArray(g.members)) {
        g.members = g.members.filter((id: string) => id !== CIRCLE_BOT_ID);
      }
      g.member_count = (g.member_ids || []).length;
    });
  }
  if (Array.isArray(db.conversations)) {
    db.conversations.forEach((c: any) => {
      if (c && (c.type === "group" || c.group_type || String(c.id || "").startsWith("group_"))) {
        if (Array.isArray(c.member_ids)) {
          c.member_ids = c.member_ids.filter((id: string) => id !== CIRCLE_BOT_ID);
        }
        if (Array.isArray(c.members)) {
          c.members = c.members.filter((id: string) => id !== CIRCLE_BOT_ID);
        }
      }
    });
  }
  saveDbToFile();

  // Ensure default posts exist so Beranda has initial welcome post without preset topics
  if (!Array.isArray(db.posts) || db.posts.length === 0) {
    const h2 = new Date(Date.now() - 3600000 * 5).toISOString();
    db.posts = [
      {
        id: "pst_init_1",
        author_id: "user_admin1",
        topic: null,
        text: "Selamat datang di workspace internal ASLI RI! 🎉 Silakan gunakan Beranda ini untuk update info, obrolan santai, atau diskusi lintas divisi.",
        attachments: [],
        likes: ["user_admin1", "user_superadmin_saeful"],
        like_count: 2,
        liked: true,
        reactions: { "🎉": ["user_superadmin_saeful"], "👍": ["user_admin1"] },
        reply_count: 0,
        replies_preview: [],
        created_at: h2
      }
    ];
  } else {
    const initPost = db.posts.find((p: any) => p.id === "pst_init_1");
    if (initPost) {
      if (initPost.topic === "Pengumuman Kantor") initPost.topic = null;
      if (typeof initPost.text === "string" && (initPost.text.includes("#welcome") || initPost.text.includes("#update"))) {
        initPost.text = "Selamat datang di workspace internal ASLI RI! 🎉 Silakan gunakan Beranda ini untuk update info, obrolan santai, atau diskusi lintas divisi.";
      }
      saveDbToFile();
    }
  }

  // Keep tasks array initialized without re-seeding dummy tasks when cleared
  if (!Array.isArray(db.tasks)) {
    db.tasks = [];
  }
  if (!Array.isArray(db.archive_delete_requests)) {
    db.archive_delete_requests = [];
  }

  // Ensure default project exists if empty
  if (!Array.isArray(db.projects) || db.projects.length === 0) {
    db.projects = [
      {
        id: "prj_1",
        name: "Enterprise Workspace Migration",
        description: "Migrasi sistem kolaborasi internal ASLI RI ke platform terpadu.",
        status: "active",
        progress: 0,
        owner_id: "user_admin1",
        member_ids: ["user_admin1", "user_superadmin_saeful"],
        label_ids: ["lbl_asliri", "lbl_internal"]
      }
    ];
  }

  // Ensure default meetings exist if empty
  if (!Array.isArray(db.meetings) || db.meetings.length === 0) {
    const todayStr = new Date().toISOString().slice(0, 10);
    db.meetings = [
      {
        id: "mtg_seed_1",
        title: "Sprint Planning & Backlog Review",
        description: "Review sprint backlog, prioritasi tiket, dan pembagian tugas antar divisi.",
        date: todayStr,
        start_time: "10:00",
        end_time: "11:30",
        location: "Google Meet",
        meet_link: "",
        attendee_ids: ["user_admin1", "user_superadmin_saeful"],
        gcal_synced: false,
        created_by: "user_admin1",
        created_at: new Date(Date.now() - 86400000).toISOString()
      }
    ];
  }

  const DEFAULT_ALIGNED_DIVISIONS = [
    "Management",
    "Marketing",
    "Sales",
    "IT",
    "Finance",
    "Legal",
    "HRGA",
    "Project"
  ];

  const EMPLOYEE_ORG_LEVELS = ["C Level", "Direktur", "Manager", "Lead", "Staff"];
  const EMPLOYEE_ORG_LEVEL_MAP: Record<string, string> = {
    "c-level": "C Level",
    "c level": "C Level",
    clevel: "C Level",
    director: "Direktur",
    direktur: "Direktur",
    manager: "Manager",
    manajer: "Manager",
    lead: "Lead",
    leader: "Lead",
    supervisor: "Lead",
    staff: "Staff",
    staf: "Staff",
    employee: "Staff",
  };
  const normalizeEmployeeOrgLevel = (raw: any): string => {
    const s = String(raw || "").trim();
    if (!s) return "";
    const mapped = EMPLOYEE_ORG_LEVEL_MAP[s.toLowerCase()];
    if (mapped) return mapped;
    const exact = EMPLOYEE_ORG_LEVELS.find((l) => l.toLowerCase() === s.toLowerCase());
    return exact || "";
  };

  const DEFAULT_ALIGNED_ORG_UNITS = [
    { id: "unit_mgmt", name: "Management", division: "Management", description: "Board of Directors & C-Level Leadership", level: "Executive", color: "#FF5364", head_id: "user_superadmin_saeful", parent_id: null, order: 0 },
    { id: "unit_mkt", name: "Marketing", division: "Marketing", description: "Brand Marketing, Campaign & Social Media Growth", level: "Division", color: "#10B981", head_id: null, parent_id: "unit_mgmt", order: 1 },
    { id: "unit_sales", name: "Sales", division: "Sales", description: "Enterprise Sales, Partnership & Business Development", level: "Division", color: "#F59E0B", head_id: null, parent_id: "unit_mgmt", order: 2 },
    { id: "unit_it", name: "IT", division: "IT", description: "IT Infrastructure, Security & Internal Support", level: "Division", color: "#06B6D4", head_id: "user_admin1", parent_id: "unit_mgmt", order: 3 },
    { id: "unit_fin", name: "Finance", division: "Finance", description: "Financial Planning, Accounting & Treasury", level: "Division", color: "#14B8A6", head_id: null, parent_id: "unit_mgmt", order: 4 },
    { id: "unit_legal", name: "Legal", division: "Legal", description: "Corporate Legal, Compliance & Contracts", level: "Division", color: "#6366F1", head_id: null, parent_id: "unit_mgmt", order: 5 },
    { id: "unit_hrga", name: "HRGA", division: "HRGA", description: "Human Resources, Talent & General Affairs", level: "Division", color: "#F97316", head_id: null, parent_id: "unit_mgmt", order: 6 },
    { id: "unit_project", name: "Project", division: "Project", description: "Project Management & Execution Division", level: "Division", color: "#8B5CF6", head_id: null, parent_id: "unit_mgmt", order: 7 }
  ];

  // Restore workspace org_levels & org_units back to original unit hierarchy if previously auto-migrated
  const curOrgLevelsLower = Array.isArray(db.workspace.org_levels)
    ? db.workspace.org_levels.map((x: any) => String(x || "").trim().toLowerCase())
    : [];
  const wasMigratedToEmpLevels =
    curOrgLevelsLower.length === 5 &&
    curOrgLevelsLower[0] === "c level" &&
    curOrgLevelsLower[1] === "direktur" &&
    curOrgLevelsLower[2] === "manager" &&
    curOrgLevelsLower[3] === "lead" &&
    curOrgLevelsLower[4] === "staff";
  let orgStructureRestored = false;
  if (wasMigratedToEmpLevels) {
    db.workspace.org_levels = ["Executive", "Division", "Department", "Team"];
    orgStructureRestored = true;
  }
  const RESTORE_UNIT_LEVEL_MAP: Record<string, string> = {
    "c level": "Executive",
    direktur: "Division",
    manager: "Department",
    lead: "Team",
  };
  if (Array.isArray(db.org_units)) {
    db.org_units.forEach((u: any) => {
      if (!u) return;
      const restored = RESTORE_UNIT_LEVEL_MAP[String(u.level || "").trim().toLowerCase()];
      if (restored && restored !== u.level) {
        u.level = restored;
        orgStructureRestored = true;
      }
    });
  }
  if (orgStructureRestored) {
    saveDbToFile();
  }

  function getDepartmentGroupMemberIds(divName: string, existingGroup?: any): string[] {
    const cleanDiv = String(divName || "").trim().toLowerCase();
    const manualIds = Array.isArray(existingGroup?.manually_joined_ids) ? existingGroup.manually_joined_ids : [];
    const leftIds = new Set(Array.isArray(existingGroup?.left_member_ids) ? existingGroup.left_member_ids : []);
    const matchedUserIds = (db.users || [])
      .filter((u: any) => {
        if (!u || u.is_bot || u.role === "assistant" || u.user_id === CIRCLE_BOT_ID) return false;
        if (leftIds.has(u.user_id)) return false;
        return String(u.department || "").trim().toLowerCase() === cleanDiv;
      })
      .map((u: any) => u.user_id);
    return Array.from(new Set([...matchedUserIds, ...manualIds])).filter((id: string) => Boolean(id) && id !== CIRCLE_BOT_ID && !leftIds.has(id));
  }

  // Helper to sync user department <-> org_unit_id AND official division group membership
  function syncUserDivisionAndGroupMembership(user: any) {
    if (!user || user.is_bot || user.role === "assistant" || user.user_id === CIRCLE_BOT_ID) return;
    const uid = user.user_id;
    const userDept = String(user.department || "").trim();
    const userDeptLower = userDept.toLowerCase();

    // 1. Ensure user's org_unit_id matches their selected division
    if (userDept) {
      const matchedUnit = (db.org_units || []).find(
        (u: any) =>
          String(u.division || "").trim().toLowerCase() === userDeptLower ||
          String(u.name || "").trim().toLowerCase() === userDeptLower
      );
      if (matchedUnit) {
        user.org_unit_id = matchedUnit.id;
        user.department = matchedUnit.division || matchedUnit.name;
      }
    } else if (user.org_unit_id) {
      const matchedUnit = (db.org_units || []).find((u: any) => u.id === user.org_unit_id);
      if (matchedUnit) {
        user.department = matchedUnit.division || matchedUnit.name;
      }
    }

    const effectiveDeptLower = String(user.department || "").trim().toLowerCase();

    // 2. Sync official department groups so ALL users (including super_admin) ONLY belong to their chosen division's group (unless manually joined)
    const syncGroupList = (list: any[]) => {
      (list || []).forEach((g: any) => {
        if (!g || g.id === "conv_1") return;
        const isDeptGroup =
          g.group_type === "department" ||
          String(g.id || "").startsWith("group_official_") ||
          Boolean(g.is_verified && g.type === "group");
        if (!isDeptGroup) return;

        const gNameLower = String(g.name || "").trim().toLowerCase();
        const gSlug = `group_official_${effectiveDeptLower.replace(/[^a-z0-9]+/g, "_")}`;
        const isMatchingDept = Boolean(effectiveDeptLower) && (gNameLower === effectiveDeptLower || g.id === gSlug);
        const manualIds = Array.isArray(g.manually_joined_ids) ? g.manually_joined_ids : [];
        const leftIds = Array.isArray(g.left_member_ids) ? g.left_member_ids : [];
        const shouldBeMember = !leftIds.includes(uid) && (isMatchingDept || manualIds.includes(uid));

        const rawMems = Array.isArray(g.member_ids) ? g.member_ids : (Array.isArray(g.members) ? g.members : []);
        let nextMems = rawMems.filter((id: string) => Boolean(id) && id !== CIRCLE_BOT_ID);
        if (shouldBeMember) {
          if (!nextMems.includes(uid)) nextMems.push(uid);
        } else {
          nextMems = nextMems.filter((id: string) => id !== uid);
        }
        nextMems = Array.from(new Set(nextMems));
        g.member_ids = nextMems;
        g.members = nextMems;
        g.member_count = nextMems.length;
      });
    };

    syncGroupList(db.groups);
    syncGroupList(db.conversations);

    // 3. Also add user to matching department boards
    (db.boards || []).forEach((b: any) => {
      if (!b || !b.department) return;
      const bDeptLower = String(b.department || "").trim().toLowerCase();
      if (bDeptLower === effectiveDeptLower) {
        const mems = Array.isArray(b.member_ids) ? b.member_ids : [];
        if (!mems.includes(uid)) {
          b.member_ids = [...mems, uid];
        }
      }
    });
  }

  function syncUserOrgAndDepartment(user: any, body: any = {}) {
    if (!user || user.is_bot || user.role === "assistant" || user.user_id === CIRCLE_BOT_ID) return;
    if ("org_unit_id" in body) {
      if (body.org_unit_id) {
        const unit = (db.org_units || []).find((u: any) => u.id === body.org_unit_id);
        if (unit && !("department" in body)) {
          user.department = unit.division || unit.name;
        }
      }
    } else if ("department" in body && body.department) {
      const matched = (db.org_units || []).find(
        (u: any) =>
          (u.division || "").toLowerCase() === String(body.department).toLowerCase() ||
          (u.name || "").toLowerCase() === String(body.department).toLowerCase()
      );
      if (matched) {
        user.org_unit_id = matched.id;
      }
    }
    syncUserDivisionAndGroupMembership(user);
  }

  // Helper to sync db.workspace.divisions <-> db.org_units <-> db.groups & db.conversations
  function syncDivisionsToOrgUnits(divisionsList: string[], options: { removeMissing?: boolean } = {}) {
    if (!Array.isArray(divisionsList)) return;
    const removeMissing = options.removeMissing !== false;
    const cleaned = Array.from(
      new Set(divisionsList.map((d) => String(d || "").trim()).filter(Boolean))
    );
    db.workspace.divisions = cleaned;
    db.org_units = Array.isArray(db.org_units) ? db.org_units : [];

    const validLowerSet = new Set(cleaned.map((d) => d.toLowerCase()));

    if (removeMissing) {
      db.org_units = db.org_units.filter((u: any) => {
        const divKey = String(u.division || u.name || "").trim().toLowerCase();
        return validLowerSet.has(divKey);
      });
    }

    const rootUnit =
      db.org_units.find((u: any) => !u.parent_id || u.id === "unit_mgmt" || (u.name || "").toLowerCase() === "management") ||
      db.org_units[0] ||
      null;
    const palette = ["#FF5364", "#10B981", "#F59E0B", "#06B6D4", "#14B8A6", "#6366F1", "#F97316", "#3B82F6", "#8B5CF6", "#EC4899", "#64748B"];

    cleaned.forEach((clean, idx) => {
      const existing = db.org_units.find(
        (u: any) =>
          (u.division || "").toLowerCase() === clean.toLowerCase() ||
          (u.name || "").toLowerCase() === clean.toLowerCase()
      );
      if (existing) {
        existing.name = clean;
        existing.division = clean;
        existing.order = idx;
      } else {
        const slug = clean.toLowerCase().replace(/[^a-z0-9]+/g, "_");
        const isMgmt = clean.toLowerCase() === "management";
        db.org_units.push({
          id: isMgmt ? "unit_mgmt" : `unit_${slug}`,
          name: clean,
          division: clean,
          description: isMgmt ? "Board of Directors & C-Level Leadership" : `Divisi ${clean}`,
          level: isMgmt || !rootUnit ? "Executive" : "Division",
          color: palette[idx % palette.length],
          head_id: null,
          parent_id: isMgmt || !rootUnit ? null : rootUnit.id,
          order: idx
        });
      }
    });

    // Reparent any orphaned units
    const currentUnitIds = new Set(db.org_units.map((u: any) => u.id));
    const currentRoot = db.org_units.find((u: any) => !u.parent_id) || db.org_units[0] || null;
    db.org_units.forEach((u: any) => {
      if (u.parent_id && !currentUnitIds.has(u.parent_id)) {
        u.parent_id = currentRoot && currentRoot.id !== u.id ? currentRoot.id : null;
      }
    });
    db.org_units.sort((a: any, b: any) => (a.order ?? 999) - (b.order ?? 999));

    const deptDivisions = cleaned.filter((d) => d.toLowerCase() !== "management");
    const validGroupSlugs = new Set(
      cleaned.map((d) => `group_official_${d.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`)
    );

    if (removeMissing) {
      const isStaleDeptGroup = (g: any) => {
        if (!g || g.id === "conv_1") return false;
        const isOfficialOrDept =
          g.group_type === "department" ||
          String(g.id || "").startsWith("group_official_") ||
          Boolean(g.is_verified && g.type === "group");
        if (!isOfficialOrDept) return false;
        const gNameLower = String(g.name || "").trim().toLowerCase();
        return !validLowerSet.has(gNameLower) && !validGroupSlugs.has(String(g.id));
      };

      const removedGroupIds = (db.groups || []).filter(isStaleDeptGroup).map((g: any) => g.id);
      db.groups = (db.groups || []).filter((g: any) => !isStaleDeptGroup(g));
      db.conversations = (db.conversations || []).filter((c: any) => !isStaleDeptGroup(c));
      removedGroupIds.forEach((gid: string) => {
        try { broadcast({ type: "group:deleted", id: gid }); } catch {}
      });
    }

    deptDivisions.forEach((divName) => {
      const slug = divName.toLowerCase().replace(/[^a-z0-9]+/g, "_");
      const groupId = `group_official_${slug}`;
      let g = (db.groups || []).find(
        (x: any) => x.id === groupId || (String(x.name || "").toLowerCase() === divName.toLowerCase() && (x.is_verified || x.group_type === "department"))
      );
      const deptMems = getDepartmentGroupMemberIds(divName, g);
      if (g) {
        g.id = groupId;
        g.name = divName;
        g.group_type = "department";
        g.is_verified = true;
        g.type = "group";
        g.member_ids = deptMems;
        g.members = deptMems;
        g.member_count = deptMems.length;
      } else {
        g = {
          id: groupId,
          name: divName,
          description: `Official channel for ${divName} department discussions`,
          group_type: "department",
          is_verified: true,
          created_at: new Date().toISOString(),
          member_ids: deptMems,
          members: deptMems,
          member_count: deptMems.length,
          type: "group"
        };
        db.groups.push(g);
      }

      const convIdx = (db.conversations || []).findIndex(
        (c: any) => c.id === g.id || (String(c.name || "").toLowerCase() === divName.toLowerCase() && (c.is_verified || c.group_type === "department"))
      );
      if (convIdx === -1) {
        db.conversations.push({ ...g });
      } else {
        const c = db.conversations[convIdx];
        c.id = g.id;
        c.name = g.name;
        c.group_type = "department";
        c.is_verified = true;
        c.type = "group";
        c.member_ids = g.member_ids;
        c.members = g.member_ids;
        c.member_count = g.member_ids.length;
      }
    });

    // Automatically sync boards whenever workspace divisions change
    syncDivisionsToBoards(cleaned);
    try { broadcast({ type: "boards:changed" }); } catch {}
    try { broadcast({ type: "tasks:changed" }); } catch {}
  }

  const DIVISION_BOARD_COLORS: Record<string, string> = {
    Management: "#FF5364",
    Marketing: "#10B981",
    Sales: "#F59E0B",
    IT: "#06B6D4",
    Finance: "#14B8A6",
    Legal: "#6366F1",
    HRGA: "#F97316",
    Project: "#8B5CF6"
  };

  function syncDivisionsToBoards(divisionsList?: string[]) {
    if (!Array.isArray(db.boards)) db.boards = [];
    const baseDivs = Array.isArray(divisionsList) && divisionsList.length > 0
      ? divisionsList
      : (Array.isArray(db.workspace?.divisions) && db.workspace.divisions.length > 0
          ? db.workspace.divisions
          : DEFAULT_ALIGNED_DIVISIONS);

    const divisions: string[] = Array.from(new Set(baseDivs.map((d: any) => String(d || "").trim()).filter(Boolean)));
    if (!divisions.some((d) => d.toLowerCase() === "project")) {
      divisions.push("Project");
      if (Array.isArray(db.workspace?.divisions) && !db.workspace.divisions.some((d: string) => String(d || "").trim().toLowerCase() === "project")) {
        db.workspace.divisions.push("Project");
      }
    }

    // Ensure all official department groups from Groups are registered as division boards
    (db.groups || []).forEach((g: any) => {
      if (g.group_type === "department" || String(g.id || "").startsWith("group_official_")) {
        const cleanG = String(g.name || "").trim();
        if (cleanG && !divisions.some((d) => d.toLowerCase() === cleanG.toLowerCase())) {
          divisions.push(cleanG);
        }
      }
    });

    const activeDivSet = new Set(divisions.map((d) => d.toLowerCase()));

    // Official division board IDs (1 division = 1 board)
    const officialDivBoardIds = new Set<string>();

    divisions.forEach((divName: string, idx: number) => {
      const cleanDiv = String(divName || "").trim();
      if (!cleanDiv) return;
      const lowerDiv = cleanDiv.toLowerCase();
      if (lowerDiv === "kolaborasi" || lowerDiv === "semua divisi") return;
      const slug = lowerDiv.replace(/[^a-z0-9]+/g, "_");
      const officialId = `brd_div_${slug}`;
      officialDivBoardIds.add(officialId);

      let b = db.boards.find((x: any) =>
        x.id === officialId ||
        (!String(x.id || "").startsWith("brd_div_") &&
          x.name &&
          String(x.name).trim().toLowerCase() === lowerDiv)
      );

      const color = DIVISION_BOARD_COLORS[cleanDiv] || ["#10B981", "#F59E0B", "#06B6D4", "#14B8A6", "#6366F1", "#F97316", "#3B82F6", "#8B5CF6"][idx % 8];

      if (b) {
        const oldId = b.id;
        b.id = officialId;
        b.department = cleanDiv;
        if (!b.custom_name_set || !String(b.name || "").trim()) {
          b.name = cleanDiv;
        }
        b.color = b.color || color;
        b.board_type = "department";
        b.is_collaborative = false;
        delete b.project_id;
        b.invited_member_ids = Array.isArray(b.invited_member_ids) ? b.invited_member_ids : [];
        b.member_ids = Array.isArray(b.member_ids) ? b.member_ids : [];
        if (oldId && oldId !== officialId) {
          (db.tasks || []).forEach((t: any) => {
            if (t && t.board_id === oldId) {
              t.board_id = officialId;
              t.department = cleanDiv;
            }
          });
          if (Array.isArray(db.projects)) {
            db.projects = db.projects.filter(
              (p: any) => p && p.board_id !== oldId && p.board_id !== officialId && String(p.name || "").trim().toLowerCase() !== lowerDiv
            );
          }
        }
      } else {
        b = {
          id: officialId,
          name: cleanDiv,
          description: `Official board untuk divisi ${cleanDiv}`,
          department: cleanDiv,
          board_type: "department",
          is_collaborative: false,
          color,
          invited_member_ids: [],
          member_ids: [],
          created_at: new Date().toISOString()
        };
        db.boards.push(b);
      }
    });

    // Clean up any accidental project entry linked to official division boards (e.g. "Project" division)
    if (Array.isArray(db.projects)) {
      db.projects = db.projects.filter((p: any) => {
        if (!p) return false;
        if (p.board_id && officialDivBoardIds.has(String(p.board_id))) return false;
        if (String(p.id || "") === "prj_div_project" || String(p.name || "").trim().toLowerCase() === "project") return false;
        return true;
      });
    }

    // Keep official division boards for active divisions + all custom boards (which are always collaborative/project boards)
    db.boards = db.boards.filter((b: any) => {
      if (!b || b.id === "brd_1") return false;
      if (String(b.id || "").startsWith("brd_div_")) {
        return officialDivBoardIds.has(b.id);
      }
      // Every non-official board is a Collaborative / Project board
      b.board_type = "collaborative";
      b.is_collaborative = true;
      b.department = "Semua Divisi";
      return true;
    });

    // Bi-directionally sync custom collaborative boards with db.projects
    if (!Array.isArray(db.projects)) db.projects = [];

    // 1. Ensure every custom collaborative board has a linked project in db.projects
    db.boards.forEach((b: any) => {
      if (String(b.id || "").startsWith("brd_div_")) return;
      const isSalesBoard = b.id === "board_sales_pipeline" || b.system_key === "sales_pipeline";
      if (isSalesBoard) {
        b.system_key = "sales_pipeline";
        b.is_protected = true;
      }
      let linkedPrj = db.projects.find(
        (p: any) =>
          p &&
          ((b.project_id && p.id === b.project_id) ||
            p.board_id === b.id ||
            (isSalesBoard && (p.id === "prj_board_sales_pipeline" || p.system_key === "sales_pipeline")) ||
            String(p.name || "").trim().toLowerCase() === String(b.name || "").trim().toLowerCase())
      );
      if (!linkedPrj) {
        const newPrjId = b.project_id || `prj_${b.id.replace(/^brd_/, "")}`;
        linkedPrj = {
          id: newPrjId,
          board_id: b.id,
          name: b.name || "Proyek Kolaborasi",
          description: b.description || "",
          color: b.color || "#60A5FA",
          status: "active",
          progress: 0,
          owner_id: b.created_by || "user_admin1",
          member_ids: Array.isArray(b.member_ids) ? b.member_ids : [],
          label_ids: [],
          department: "Semua Divisi",
          ...(isSalesBoard ? { system_key: "sales_pipeline", is_protected: true } : {}),
          created_at: b.created_at || new Date().toISOString()
        };
        db.projects.push(linkedPrj);
      } else {
        linkedPrj.board_id = b.id;
        if (b.color && !linkedPrj.color) linkedPrj.color = b.color;
        if (isSalesBoard) {
          linkedPrj.system_key = "sales_pipeline";
          linkedPrj.is_protected = true;
        }
      }
      b.project_id = linkedPrj.id;
    });

    // 2. Ensure every project in db.projects has a linked collaborative board in db.boards
    db.projects.forEach((p: any) => {
      if (!p || !p.id) return;
      let linkedBoard = db.boards.find(
        (b: any) =>
          b &&
          !String(b.id || "").startsWith("brd_div_") &&
          (b.project_id === p.id ||
            (p.board_id && b.id === p.board_id) ||
            String(b.name || "").trim().toLowerCase() === String(p.name || "").trim().toLowerCase())
      );
      if (!linkedBoard) {
        const newBoardId = p.board_id || `brd_${p.id.replace(/^prj_/, "")}`;
        linkedBoard = {
          id: newBoardId,
          name: p.name || "Proyek Kolaborasi",
          description: p.description || "",
          color: p.color || "#60A5FA",
          department: "Semua Divisi",
          board_type: "collaborative",
          is_collaborative: true,
          all_workspace_members: false,
          project_id: p.id,
          invited_member_ids: Array.isArray(p.member_ids) ? p.member_ids : [],
          member_ids: Array.isArray(p.member_ids) ? p.member_ids : [],
          created_by: p.owner_id || "user_admin1",
          created_at: p.created_at || new Date().toISOString()
        };
        db.boards.push(linkedBoard);
      } else {
        linkedBoard.project_id = p.id;
        linkedBoard.board_type = "collaborative";
        linkedBoard.is_collaborative = true;
        linkedBoard.department = "Semua Divisi";
      }
      p.board_id = linkedBoard.id;
    });

    // Remap legacy generic "brd_1" tasks to division boards and remove brd_1 completely
    const brd1Tasks = (db.tasks || []).filter((t: any) => t.board_id === "brd_1" || !t.board_id);
    if (brd1Tasks.length > 0) {
      brd1Tasks.forEach((t: any) => {
        if (t.project_id) {
          const prjBoard = db.boards.find((x: any) => x.project_id === t.project_id);
          if (prjBoard) {
            t.board_id = prjBoard.id;
            return;
          }
        }
        const assignee = (db.users || []).find((u: any) => u.user_id === t.assignee_id);
        const dept = t.department || assignee?.department || "Marketing";
        const deptSlug = dept.toLowerCase().replace(/[^a-z0-9]+/g, "_");
        const targetBoard = db.boards.find(
          (x: any) => x.id === `brd_div_${deptSlug}` || (x.department && x.department.toLowerCase() === dept.toLowerCase())
        );
        t.board_id = targetBoard ? targetBoard.id : (db.boards[0]?.id || "brd_div_marketing");
        if (!t.department && targetBoard?.department) t.department = targetBoard.department;
      });
    }
    db.boards = db.boards.filter((x: any) => x.id !== "brd_1");

    // Deduplicate boards by id
    const seenIds = new Set<string>();
    db.boards = db.boards.filter((b: any) => {
      if (seenIds.has(b.id)) return false;
      seenIds.add(b.id);
      return true;
    });
  }

  function isTaskAccessible(t: any, user: any): boolean {
    if (!user) return false;
    // Super Admin has unrestricted access
    if (user.role === "super_admin") return true;
    const taskBoard = t.board_id ? db.boards?.find((b: any) => b.id === t.board_id) : null;
    if (isProtectedSalesPipelineBoard(taskBoard)) {
      return canAccessSalesPipelineServer(user);
    }
    if (user.role === "workspace_admin") return true;

    const userDept = String(user.department || "").trim().toLowerCase();

    // Direct task assignment or involvement
    if (t.assignee_id === user.user_id || (Array.isArray(t.assignee_ids) && t.assignee_ids.includes(user.user_id))) return true;
    if (t.created_by === user.user_id || (Array.isArray(t.requestor_ids) && t.requestor_ids.includes(user.user_id))) return true;
    if (Array.isArray(t.collaborator_ids) && t.collaborator_ids.includes(user.user_id)) return true;
    if (Array.isArray(t.checkpoints) && t.checkpoints.some((c: any) => c && c.assignee_id === user.user_id)) return true;
    if (Array.isArray(t.pending_assignees) && t.pending_assignees.some((p: any) => p && p.user_id === user.user_id && p.status === "pending")) return true;
    if (Array.isArray(t.comments) && t.comments.some((c: any) => Array.isArray(c?.mention_ids) && c.mention_ids.includes(user.user_id))) return true;

    // Check board permission
    if (t.board_id) {
      const board = db.boards?.find((b: any) => b.id === t.board_id);
      if (board) {
        const boardDept = String(board.department || "").trim().toLowerCase();
        const isCollabBoard = Boolean(
          board.is_collaborative ||
          board.board_type === "collaborative" ||
          board.board_type === "project" ||
          board.project_id ||
          !boardDept ||
          boardDept === "semua divisi" ||
          boardDept === "all"
        );
        if (isCollabBoard) {
          if (board.all_workspace_members !== false || boardDept === "semua divisi") return true;
          if (Array.isArray(board.member_ids) && board.member_ids.includes(user.user_id)) return true;
        }
        // 1. Division member automatic access
        if (userDept && boardDept === userDept) return true;
        // 2. Explicitly invited cross-division collaborator
        if (Array.isArray(board.invited_member_ids) && board.invited_member_ids.includes(user.user_id)) return true;
        if (board.created_by === user.user_id) return true;
        return false;
      }
    }

    // Fallback: task department match
    if (t.department && userDept && String(t.department).trim().toLowerCase() === userDept) return true;

    return false;
  }

  // Align workspace divisions, org_units, and official groups with the active divisions
  if (!db.org_aligned_v3 || !Array.isArray(db.org_units) || db.org_units.length === 0) {
    db.workspace.divisions = [...DEFAULT_ALIGNED_DIVISIONS];
    db.org_units = JSON.parse(JSON.stringify(DEFAULT_ALIGNED_ORG_UNITS));

    (db.users || []).forEach((u: any) => {
      if (u.is_bot || u.role === "assistant" || u.user_id === CIRCLE_BOT_ID) {
        u.org_unit_id = null;
        return;
      }
      if (u.user_id === "user_superadmin_saeful") {
        u.department = "Management";
        u.org_unit_id = "unit_mgmt";
        u.manager_id = null;
      } else if (u.user_id === "user_admin1") {
        u.department = "Management";
        u.org_unit_id = "unit_mgmt";
        u.manager_id = "user_superadmin_saeful";
      } else {
        const dept = u.department || "Marketing";
        const matchedUnit = db.org_units.find(
          (unit: any) => (unit.division || unit.name || "").toLowerCase() === dept.toLowerCase()
        );
        u.org_unit_id = matchedUnit ? matchedUnit.id : "unit_mgmt";
        if (matchedUnit) u.department = matchedUnit.division || matchedUnit.name;
      }
    });

    syncDivisionsToOrgUnits(db.workspace.divisions, { removeMissing: true });
    (db.users || []).forEach((u: any) => syncUserDivisionAndGroupMembership(u));

    db.org_aligned_v2 = true;
    db.org_aligned_v3 = true;
    saveDbToFile();
  } else {
    syncDivisionsToOrgUnits(db.workspace.divisions || DEFAULT_ALIGNED_DIVISIONS, { removeMissing: true });
    (db.users || []).forEach((u: any) => syncUserDivisionAndGroupMembership(u));
  }
  syncDivisionsToBoards(db.workspace.divisions);

  if (!Array.isArray(db.drive_shortcuts) || db.drive_shortcuts.length === 0) {
    db.drive_shortcuts = [...INITIAL_DRIVE_SHORTCUTS];
  }

  // Sanitize DM conversations so accounts never share or merge private DMs
  function sanitizeConversationsAndMessages() {
    if (!Array.isArray(db.conversations)) db.conversations = [];
    if (!Array.isArray(db.messages)) db.messages = [];

    const newConvs: any[] = [];
    const seenCircleIds = new Set<string>();

    for (const c of db.conversations) {
      if (!c || !c.id) continue;

      // 1. Strict isolation for Circle Assistant DMs: conv_circle_<uid>
      if (String(c.id).startsWith("conv_circle_")) {
        const ownerUid = String(c.id).replace("conv_circle_", "");
        if (!ownerUid || seenCircleIds.has(c.id)) continue;
        seenCircleIds.add(c.id);
        c.type = "dm";
        c.name = db.workspace?.assistant_name || "Asli";
        c.member_ids = [CIRCLE_BOT_ID, ownerUid];
        c.members = [CIRCLE_BOT_ID, ownerUid];
        // Remove any messages in this Circle DM that were accidentally sent by other human users
        db.messages = db.messages.filter((m: any) => {
          if (m.conversation_id !== c.id) return true;
          const sId = m.sender_id || m.user_id;
          return sId === CIRCLE_BOT_ID || sId === ownerUid || Boolean(m.access_request);
        });
        newConvs.push(c);
        continue;
      }

      // 2. Group conversations keep all human members
      if (c.type === "group" || c.group_type || String(c.id).startsWith("group_")) {
        const rawMems = Array.isArray(c.member_ids) ? c.member_ids : (Array.isArray(c.members) ? c.members : []);
        const cleanMems = Array.from(new Set(rawMems.filter((id: string) => Boolean(id) && id !== CIRCLE_BOT_ID)));
        c.member_ids = cleanMems;
        c.members = cleanMems;
        newConvs.push(c);
        continue;
      }

      // 3. Human-to-Human DMs: must strictly have 2 distinct participants
      if (c.type === "dm") {
        const rawMems = Array.isArray(c.member_ids) ? c.member_ids : (Array.isArray(c.members) ? c.members : []);
        const uniqueMems = Array.from(new Set(rawMems.filter((id: string) => Boolean(id) && id !== CIRCLE_BOT_ID))) as string[];

        if (uniqueMems.length === 2) {
          c.member_ids = uniqueMems;
          c.members = uniqueMems;
          c.name = "";
          // Filter out any stray messages from a 3rd user who is not one of the 2 DM participants
          db.messages = db.messages.filter((m: any) => {
            if (m.conversation_id !== c.id) return true;
            const sId = m.sender_id || m.user_id;
            return uniqueMems.includes(sId);
          });
          newConvs.push(c);
        } else if (uniqueMems.length > 2) {
          // This DM was corrupted by multiple users being pushed into member_ids.
          // Split messages by actual 2-person conversation pairs or keep the original 2 members if identifiable.
          const firstTwo = uniqueMems.slice(0, 2);
          c.member_ids = firstTwo;
          c.members = firstTwo;
          c.name = "";
          db.messages = db.messages.filter((m: any) => {
            if (m.conversation_id !== c.id) return true;
            const sId = m.sender_id || m.user_id;
            return firstTwo.includes(sId);
          });
          newConvs.push(c);
        }
        continue;
      }

      newConvs.push(c);
    }

    // Deduplicate any 2-person human DMs that have the exact same pair of users
    const dmPairMap = new Map<string, any>();
    const deduplicatedConvs: any[] = [];
    for (const c of newConvs) {
      if (c.type === "dm" && !String(c.id).startsWith("conv_circle_")) {
        const mems = (c.member_ids || []).slice().sort();
        if (mems.length === 2) {
          const pairKey = `${mems[0]}__${mems[1]}`;
          if (dmPairMap.has(pairKey)) {
            const primary = dmPairMap.get(pairKey);
            // Reassign any messages from the duplicate DM to the primary DM
            db.messages.forEach((m: any) => {
              if (m.conversation_id === c.id) {
                m.conversation_id = primary.id;
              }
            });
            continue;
          }
          dmPairMap.set(pairKey, c);
        }
      }
      deduplicatedConvs.push(c);
    }

    db.conversations = deduplicatedConvs;
  }

  sanitizeConversationsAndMessages();
  saveDbToFile();
  isServerBootstrapping = false;

  const saas = new SaaSPlatformManager(__dirname, MASTER_KEY, defaultDb);
  saas.setPersistenceHandlers({
    onSavePlatformState: (snapshot, revision) => scheduleSaasPlatformPostgresSave(snapshot, revision),
    onSaveRoomDb: (slug, roomDb, immediate) => scheduleSaasRoomPostgresSave(slug, roomDb, immediate),
    onDeleteRoomDb: (slug) => enqueueSaasRoomDeletePostgres(slug),
  });
  saasRef = saas;

  const resolveRequestRoomSlug = (req: any): string => {
    const headerSlug = req.headers?.['x-workspace-room'];
    if (typeof headerSlug === 'string' && headerSlug.trim()) {
      return saas.resolveRoomSlug(headerSlug.trim());
    }
    const querySlug = req.query?.room;
    if (typeof querySlug === 'string' && querySlug.trim()) {
      return saas.resolveRoomSlug(querySlug.trim());
    }
    const customDomainMatch = saas.resolveRoomSlugFromHost(req.headers?.['x-forwarded-host'] || req.headers?.host);
    if (customDomainMatch) return customDomainMatch;
    const ref = String(req.headers?.referer || '');
    const m = /\/w\/([a-z0-9-]+)/i.exec(ref);
    if (m && m[1]) {
      return saas.resolveRoomSlug(m[1]);
    }
    return DEFAULT_ROOM_SLUG;
  };

  // Lazy-hydrate workspace state from Cloud SQL PostgreSQL on the very first incoming API request,
  // and bind AsyncLocalStorage multi-room database context for complete tenant isolation.
  app.use('/api', async (req, res, next) => {
    await ensurePostgresHydrated();
    saas.syncDefaultRoomFromDb();

    const p = String(req.path || '');
    const isPlatformLevel =
      p.startsWith('/platform-owner') ||
      p.startsWith('/saas') ||
      p.startsWith('/billing/webhook') ||
      p === '/health';

    const slug = resolveRequestRoomSlug(req);
    const meta = saas.getRoomMeta(slug);

    if (
      !isPlatformLevel &&
      !p.startsWith('/billing') &&
      !p.startsWith('/public') &&
      meta?.status === 'suspended'
    ) {
      return res.status(403).json({
        code: 'ROOM_SUSPENDED',
        detail: `Workspace room "${meta.name}" sedang dinonaktifkan sementara oleh Platform Owner.`,
      });
    }

    res.on('finish', () => {
      if (!p.startsWith('/platform-owner')) {
        saas.recordTelemetry(slug, res.statusCode);
      }
    });

    const roomDb = saas.getRoomDb(slug);
    return roomAls.run({ slug, db: roomDb }, () => next());
  });

  // Auto-save DB on any data-modifying HTTP request (only if handler did not already save)
  app.use((req, res, next) => {
    const startSaveSeq = saveInvokeSeq;
    res.on('finish', () => {
      if (
        saveInvokeSeq === startSaveSeq &&
        ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
        res.statusCode >= 200 &&
        res.statusCode < 300
      ) {
        saveDbToFile();
      }
    });
    next();
  });

  const ALLOWED_ROLES = new Set([
    "super_admin",
    "workspace_admin",
    "hr",
    "department_manager",
    "project_manager",
    "employee",
    "guest",
  ]);
  const isValidWorkspaceRole = (role: any): boolean => ALLOWED_ROLES.has(String(role || ""));

  function setUserOnlineStatus(userId: string | undefined | null, isOnline: boolean): boolean {
    if (!userId || userId === CIRCLE_BOT_ID) return false;
    const u = (db.users || []).find((x: any) => x.user_id === userId);
    if (!u) return false;
    const prev = Boolean(u.online);
    const nowMs = Date.now();
    if (prev !== isOnline) {
      u.online = isOnline;
      if (!u.availability_status) u.availability_status = "online";
      u.last_seen_at = new Date(nowMs).toISOString();
      broadcast({ type: "presence", data: { user_id: userId, online: isOnline, availability_status: u.availability_status || "online" } });
      return true;
    }
    if (!u.availability_status) u.availability_status = "online";
    const lastSeenMs = u.last_seen_at ? Date.parse(u.last_seen_at) : 0;
    if (!lastSeenMs || nowMs - lastSeenMs > 30000) {
      u.last_seen_at = new Date(nowMs).toISOString();
    }
    return false;
  }

  const PROFILE_PERSIST_KEYS = [
    "phone",
    "employee_id",
    "employment_status",
    "contract_start",
    "contract_end",
    "annual_leave_quota",
    "annual_leave_adjustment",
    "hr_notes",
    "join_date",
    "bio",
    "skills",
    "work_mode",
    "custom_location",
    "city",
    "office",
    "location_status",
    "live_location",
    "share_location",
    "timezone",
    "team",
    "division",
    "manager_id",
    "cover_bg",
    "cover_image",
    "cover_position",
    "is_verified",
    "verified_at",
    "profile_completion",
    "onboarded",
    "onboarding_completed",
    "auth_provider",
    "firebase_uid",
    "custom",
    "custom_fields",
    "nickname",
    "company",
    "can_access_hr",
    "can_access_sales",
    "sales_team_role",
    "can_access_archives",
  ];

  function buildAccountVaultEntry(user: any) {
    if (!user || typeof user !== "object") return null;
    const entry: any = {
      user_id: user.user_id,
      email: String(user.email || "").toLowerCase().trim(),
      name: user.name,
      role: user.role || "employee",
      job_title: user.job_title || "Staff Member",
      department: user.department || "Marketing",
      org_unit_id: user.org_unit_id || null,
      status: user.status || "active",
      availability_status: user.availability_status || "online",
      avatar: user.avatar || user.picture || "",
      picture: user.picture || user.avatar || "",
      onboarding_completed: user.onboarding_completed === true || user.status === "active",
      password_hash: user.password_hash || undefined,
      password_updated_at: user.password_updated_at || undefined,
      token_version: Number(user.token_version || 1),
    };
    for (const k of PROFILE_PERSIST_KEYS) {
      if (user[k] !== undefined) {
        entry[k] = user[k];
      }
    }
    return entry;
  }

  function unmarkUserDeleted(userId?: string, email?: string) {
    const cleanUid = userId ? String(userId).trim() : "";
    const cleanEmail = email ? String(email).toLowerCase().trim() : "";
    if (cleanUid && Array.isArray(db.deleted_user_ids)) {
      db.deleted_user_ids = db.deleted_user_ids.filter((id: any) => String(id || "").trim() !== cleanUid);
    }
    if (cleanEmail && Array.isArray(db.deleted_user_emails)) {
      db.deleted_user_emails = db.deleted_user_emails.filter(
        (e: any) => String(e || "").toLowerCase().trim() !== cleanEmail
      );
    }
  }

  function isUserExplicitlyDeleted(userId?: string, email?: string): boolean {
    const cleanUid = userId ? String(userId).trim() : "";
    const cleanEmail = email ? String(email).toLowerCase().trim() : "";
    if (isPurgedTesterAccount(cleanUid, cleanEmail)) {
      return true;
    }
    if (cleanUid && db.session_user_id && String(db.session_user_id) === cleanUid) {
      return false;
    }
    // Never treat an active user currently present in db.users as explicitly deleted
    if ((cleanUid || cleanEmail) && Array.isArray(db.users)) {
      const activeMatch = db.users.find(
        (u: any) =>
          u &&
          !u.is_bot &&
          u.status === "active" &&
          ((cleanUid && String(u.user_id || "").trim() === cleanUid) ||
            (cleanEmail && String(u.email || "").toLowerCase().trim() === cleanEmail))
      );
      if (activeMatch) return false;
    }
    const deletedIds = Array.isArray(db.deleted_user_ids) ? db.deleted_user_ids : [];
    const deletedEmails = Array.isArray(db.deleted_user_emails) ? db.deleted_user_emails : [];
    if (cleanUid && deletedIds.includes(cleanUid)) return true;
    if (cleanEmail && deletedEmails.includes(cleanEmail)) return true;
    return false;
  }

  function mergeKnownAccountsIntoDb(
    accounts: any[] | undefined | null,
    forceActiveUserId?: string,
    options?: { allowCreateUsers?: boolean }
  ): boolean {
    if (!Array.isArray(accounts) || accounts.length === 0) return false;
    if (!Array.isArray(db.users)) db.users = [];
    const allowCreate = Boolean(options?.allowCreateUsers);
    let changed = false;

    for (const raw of accounts) {
      if (!raw || typeof raw !== "object") continue;
      if (raw.is_bot || raw.role === "assistant" || raw.user_id === CIRCLE_BOT_ID) continue;
      const cleanEmail = String(raw.email || "").toLowerCase().trim();
      const uid = String(raw.user_id || "").trim();
      if (!cleanEmail || !uid) continue;
      if (isUserExplicitlyDeleted(uid, cleanEmail)) continue;

      const existing = db.users.find(
        (u: any) => u?.user_id === uid || (u?.email && String(u.email).toLowerCase().trim() === cleanEmail)
      );

      if (!existing) {
        if (!allowCreate) continue;
        const defaultAvatar =
          raw.avatar ||
          raw.picture ||
          `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(raw.name || cleanEmail)}`;
        const restoredStatus =
          raw.status === "inactive" || raw.status === "rejected" || raw.status === "pending"
            ? raw.status
            : raw.status === "active" && (raw.onboarding_completed === true || raw.onboarded === true)
            ? "active"
            : "pending";
        const restoredUser: any = {
          user_id: uid,
          email: cleanEmail,
          name: String(raw.name || cleanEmail.split("@")[0]).trim(),
          role: raw.role || "employee",
          job_title: raw.job_title || "Staff Member",
          department: raw.department || "Marketing",
          org_unit_id: raw.org_unit_id || null,
          status: restoredStatus,
          online: restoredStatus === "active" && uid === forceActiveUserId,
          is_demo: false,
          avatar: defaultAvatar,
          picture: defaultAvatar,
          token_version: Number(raw.token_version || 1),
        };
        for (const k of PROFILE_PERSIST_KEYS) {
          if (raw[k] !== undefined) {
            restoredUser[k] = raw[k];
          }
        }
        if (raw.password_hash && typeof raw.password_hash === "string") {
          restoredUser.password_hash = raw.password_hash;
          restoredUser.password_updated_at = raw.password_updated_at || new Date().toISOString();
        }
        if (
          restoredUser.onboarding_completed === undefined &&
          (raw.onboarding_completed === true ||
            raw.onboarded === true ||
            Boolean(restoredUser.password_hash))
        ) {
          restoredUser.onboarding_completed = true;
        }
        db.users.push(restoredUser);
        syncUserDivisionAndGroupMembership(restoredUser);
        changed = true;
      } else {
        // Restore missing password_hash or missing extended profile fields (NEVER auto-promote pending -> active)
        if (!existing.password_hash && raw.password_hash && typeof raw.password_hash === "string") {
          existing.password_hash = raw.password_hash;
          existing.password_updated_at = raw.password_updated_at || new Date().toISOString();
          changed = true;
        }
        for (const k of PROFILE_PERSIST_KEYS) {
          const curVal = existing[k];
          const rawVal = raw[k];
          const isEmptyCur = curVal === undefined || curVal === null || curVal === "" || (Array.isArray(curVal) && curVal.length === 0);
          const hasRawVal = rawVal !== undefined && rawVal !== null && rawVal !== "" && (!Array.isArray(rawVal) || rawVal.length > 0);
          if (isEmptyCur && hasRawVal) {
            existing[k] = rawVal;
            changed = true;
          }
        }
      }
    }

    if (deduplicateAndSanitizeUsersInDb()) {
      changed = true;
    }

    if (changed) {
      saveDbToFile(true);
    }
    return changed;
  }

  function decodeUserProfileHeader(req: any): any {
    const raw = req.headers?.["x-user-profile"];
    if (!raw || typeof raw !== "string" || raw.length > 8192) return null;
    try {
      const json = Buffer.from(raw.trim(), "base64").toString("utf8");
      const parsed = JSON.parse(json);
      if (parsed && typeof parsed === "object" && parsed.user_id && parsed.email) {
        return parsed;
      }
    } catch {}
    return null;
  }

  function extractAuthToken(req: any): string | null {
    const authHeader = req.headers?.authorization as string | undefined;
    if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
      const t = authHeader.slice(7).trim();
      if (t && t !== "null" && t !== "undefined") return t;
    }
    const cookies = parseCookies(req.headers?.cookie);
    if (cookies.circle_session && cookies.circle_session !== "null" && cookies.circle_session !== "undefined") {
      return cookies.circle_session;
    }
    return null;
  }

  function verifyAuthenticatedUserFromToken(token: string | null, req?: any): any {
    const payload = verifySessionToken(token, MASTER_KEY);
    if (!payload?.uid) return null;

    const headerProfile = req ? decodeUserProfileHeader(req) : null;
    const tokenEmail = payload.email ? String(payload.email).toLowerCase().trim() : "";
    const headerEmail =
      headerProfile?.email
        ? String(headerProfile.email).toLowerCase().trim()
        : "";
    const candidateEmail = tokenEmail || (headerProfile?.user_id === payload.uid ? headerEmail : "") || headerEmail;
    if (isUserExplicitlyDeleted(payload.uid, candidateEmail)) {
      return null;
    }
    let found = (db.users || []).find(
      (u: any) =>
        u &&
        (u.user_id === payload.uid ||
          (candidateEmail && String(u.email || "").toLowerCase().trim() === candidateEmail))
    );
    if (!found || found.is_bot) return null;
    if (found.status === "inactive" || found.status === "rejected" || found.status === "pending") {
      return null;
    }
    const tokenTv = Number(payload.tv || 1);
    if (typeof found.token_version !== "number" || found.token_version < 1) {
      found.token_version = tokenTv;
    }
    return found;
  }

  function isHttpsRequest(req?: any): boolean {
    const proto = String(req?.headers?.["x-forwarded-proto"] || "").toLowerCase();
    return Boolean(req?.secure || proto.split(",").some((p) => p.trim() === "https"));
  }

  function setSessionCookie(req: any, res: any, token: string) {
    const isHttps = isHttpsRequest(req);
    const parts = [
      `circle_session=${encodeURIComponent(token)}`,
      "Path=/",
      "HttpOnly",
      isHttps ? "SameSite=None" : "SameSite=Lax",
      `Max-Age=${7 * 24 * 60 * 60}`
    ];
    if (isHttps) {
      parts.push("Secure");
      parts.push("Partitioned");
    }
    res.setHeader("Set-Cookie", parts.join("; "));
  }

  function clearSessionCookie(res: any, req?: any) {
    const isHttps = isHttpsRequest(req);
    const parts = [
      "circle_session=",
      "Path=/",
      "HttpOnly",
      isHttps ? "SameSite=None" : "SameSite=Lax",
      "Max-Age=0"
    ];
    if (isHttps) {
      parts.push("Secure");
      parts.push("Partitioned");
    }
    res.setHeader("Set-Cookie", parts.join("; "));
  }

  function issueUserSession(req: any, res: any, user: any) {
    if (typeof user.token_version !== "number" || user.token_version < 1) {
      user.token_version = 1;
    }
    unmarkUserDeleted(user.user_id, user.email);
    const token = signSessionToken(
      user.user_id,
      user.token_version,
      MASTER_KEY,
      undefined,
      user.email
    );
    setSessionCookie(req, res, token);
    db.session_user_id = user.user_id;
    return token;
  }

  function getReqUser(req: any): any {
    const token = extractAuthToken(req);
    const verified = verifyAuthenticatedUserFromToken(token, req);
    if (verified) return verified;
    return null;
  }

  // Per-request cryptographic session binding middleware (never trusts raw spoofable user_id headers)
  app.use((req, _res, next) => {
    const verified = getReqUser(req);
    if (verified) {
      if (!verified.online && req.path !== "/api/auth/logout" && req.path !== "/api/presence/offline") {
        setUserOnlineStatus(verified.user_id, true);
      }
    }
    next();
  });

  // API Routes
  app.post("/api/admin/reset-data", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Super Admin / Workspace Admin yang dapat mereset data." });
    }
    db.tasks = [];
    db.messages = [];
    db.posts = [];
    db.conversations = [];
    db.activity = [];
    db.audit_logs = [];
    // Reset workspace branding
    db.workspace.logo_file_id = null;
    db.workspace.login_image_file_id = null;
    
    saveDbToFile(true, { allowEmptyOverwrite: true });
    console.log('Database state reset successfully.');
    res.json({ success: true });
  });

  function buildBackupSummary() {
    let uploadFilesCount = 0;
    try {
      if (fs.existsSync(UPLOADS_DIR)) {
        uploadFilesCount = fs.readdirSync(UPLOADS_DIR).filter((f) => !f.startsWith(".")).length;
      }
    } catch {}
    return {
      users: Array.isArray(db.users) ? db.users.filter((u: any) => !u?.is_bot && u?.role !== "assistant").length : 0,
      tasks: Array.isArray(db.tasks) ? db.tasks.length : 0,
      projects: Array.isArray(db.projects) ? db.projects.length : 0,
      boards: Array.isArray(db.boards) ? db.boards.length : 0,
      conversations: Array.isArray(db.conversations) ? db.conversations.length : 0,
      groups: Array.isArray(db.groups) ? db.groups.length : 0,
      messages: Array.isArray(db.messages) ? db.messages.length : 0,
      posts: Array.isArray(db.posts) ? db.posts.length : 0,
      polls: Array.isArray(db.polls) ? db.polls.length : 0,
      org_units: Array.isArray(db.org_units) ? db.org_units.length : 0,
      labels: Array.isArray(db.labels) ? db.labels.length : 0,
      notifications: Array.isArray(db.notifications) ? db.notifications.length : 0,
      drive_shortcuts: Array.isArray(db.drive_shortcuts) ? db.drive_shortcuts.length : 0,
      reminders: Array.isArray(db.reminders) ? db.reminders.length : 0,
      task_automations: Array.isArray(db.task_automations) ? db.task_automations.length : 0,
      audit_logs: Array.isArray(db.audit_logs) ? db.audit_logs.length : 0,
      access_requests: Array.isArray(db.access_requests) ? db.access_requests.length : 0,
      invitations: Array.isArray(db.invitations) ? db.invitations.length : 0,
      files: db.files && typeof db.files === "object" ? Object.keys(db.files).length : 0,
      stickers: Array.isArray(db.stickers) ? db.stickers.length : 0,
      marketplace_listings: Array.isArray(db.marketplace_listings) ? db.marketplace_listings.length : 0,
      marketplace_orders: Array.isArray(db.marketplace_orders) ? db.marketplace_orders.length : 0,
      circle_notes: Array.isArray(db.circle_notes) ? db.circle_notes.length : 0,
      upload_files: uploadFilesCount,
    };
  }

  const BACKUPS_DIR = path.join(__dirname, "backups");
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }

  const ID_MONTHS = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
  ];
  const ID_WEEKDAYS: Record<string, string> = {
    Sun: "Minggu",
    Mon: "Senin",
    Tue: "Selasa",
    Wed: "Rabu",
    Thu: "Kamis",
    Fri: "Jumat",
    Sat: "Sabtu",
  };

  function getJakartaParts(date = new Date()) {
    const fmt = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
      hour12: false,
    });
    const map: Record<string, string> = {};
    for (const part of fmt.formatToParts(date)) {
      if (part.type !== "literal") map[part.type] = part.value;
    }
    const year = map.year || String(date.getFullYear());
    const month = map.month || String(date.getMonth() + 1).padStart(2, "0");
    const day = map.day || String(date.getDate()).padStart(2, "0");
    const hour = map.hour === "24" ? "00" : (map.hour || "00");
    const minute = map.minute || "00";
    const second = map.second || "00";
    const monthIdx = Math.max(0, Math.min(11, Number(month) - 1));
    const monthName = ID_MONTHS[monthIdx] || month;
    const weekday = ID_WEEKDAYS[map.weekday] || map.weekday || "";
    const ddMmYyyy = `${day}-${month}-${year}`;
    const monthFolder = `${month}-${monthName}`;
    return {
      year,
      month,
      day,
      hour,
      minute,
      second,
      monthName,
      weekday,
      ddMmYyyy,
      monthFolder,
      hhmm: `${hour}:${minute}`,
      hhmmCompact: `${hour}${minute}${second}`,
      relativeDir: `${year}/${monthFolder}/${ddMmYyyy}`,
    };
  }

  function ensureAutoBackupConfig() {
    if (!db.auto_backup_config || typeof db.auto_backup_config !== "object") {
      db.auto_backup_config = {};
    }
    if (typeof db.auto_backup_config.enabled !== "boolean") {
      db.auto_backup_config.enabled = true;
    }
    if (!/^\d{2}:\d{2}$/.test(String(db.auto_backup_config.schedule_time || ""))) {
      db.auto_backup_config.schedule_time = "23:59";
    }
    if (!db.auto_backup_config.timezone) {
      db.auto_backup_config.timezone = "Asia/Jakarta";
    }
    if (typeof db.auto_backup_config.retention_days !== "number") {
      db.auto_backup_config.retention_days = 30;
    }
    return db.auto_backup_config;
  }
  ensureAutoBackupConfig();

  let cachedUploadsSig = "";
  let cachedUploadsBase64: Record<string, string> = {};

  function invalidateUploadedFilesCache() {
    cachedUploadsSig = "";
    cachedUploadsBase64 = {};
  }

  function getCachedUploadedFilesBase64(options: { maxBytes?: number; fresh?: boolean } = {}): Record<string, string> {
    const MAX_UPLOAD_BACKUP_BYTES = options.maxBytes ?? 60 * 1024 * 1024;
    try {
      if (!fs.existsSync(UPLOADS_DIR)) {
        cachedUploadsSig = "";
        cachedUploadsBase64 = {};
        return {};
      }
      const referencedNames = new Set<string>();
      if (db.files && typeof db.files === "object") {
        Object.values(db.files).forEach((meta: any) => {
          if (meta?.filename) referencedNames.add(path.basename(String(meta.filename)));
        });
      }
      const names = fs
        .readdirSync(UPLOADS_DIR)
        .filter((f) => !f.startsWith("."))
        .sort((a, b) => {
          const aRef = referencedNames.has(a) ? 0 : 1;
          const bRef = referencedNames.has(b) ? 0 : 1;
          if (aRef !== bRef) return aRef - bRef;
          return a.localeCompare(b);
        });
      const statsList: { fname: string; full: string; size: number; mtimeMs: number }[] = [];
      let totalBytes = 0;
      for (const fname of names) {
        const full = path.join(UPLOADS_DIR, fname);
        const stat = fs.statSync(full);
        if (!stat.isFile()) continue;
        if (totalBytes + stat.size > MAX_UPLOAD_BACKUP_BYTES) continue;
        totalBytes += stat.size;
        statsList.push({ fname, full, size: stat.size, mtimeMs: stat.mtimeMs });
      }
      const sig = `${MAX_UPLOAD_BACKUP_BYTES}|` + statsList.map((s) => `${s.fname}:${s.size}:${s.mtimeMs}`).join("|");
      if (!options.fresh && sig === cachedUploadsSig) {
        return cachedUploadsBase64;
      }
      const out: Record<string, string> = {};
      for (const s of statsList) {
        out[s.fname] = fs.readFileSync(s.full).toString("base64");
      }
      cachedUploadsSig = sig;
      cachedUploadsBase64 = out;
      return out;
    } catch (e) {
      console.warn("Backup export upload read warning:", e);
      return {};
    }
  }

  async function collectFullUploadedFilesForExport(maxBytes = 150 * 1024 * 1024): Promise<Record<string, string>> {
    const out: Record<string, string> = { ...getCachedUploadedFilesBase64({ maxBytes, fresh: true }) };
    let totalBytes = Object.values(out).reduce((sum, b64) => sum + Math.floor((b64.length * 3) / 4), 0);

    // Also include any in-memory file buffers not yet on disk
    if (db.files && typeof db.files === "object") {
      for (const [fid, meta] of Object.entries<any>(db.files)) {
        if (!meta || typeof meta !== "object") continue;
        const safeName = path.basename(String(meta.filename || `${fid}.bin`));
        if (!safeName || safeName.startsWith(".") || out[safeName]) continue;
        if (meta.buffer && Buffer.isBuffer(meta.buffer)) {
          if (totalBytes + meta.buffer.length <= maxBytes) {
            out[safeName] = meta.buffer.toString("base64");
            totalBytes += meta.buffer.length;
          }
        }
      }
    }

    // Also include any files persisted in PostgreSQL that are not currently materialized on disk
    try {
      const pgFiles = await getAllUploadedFilesFromPostgres();
      if (Array.isArray(pgFiles) && pgFiles.length > 0) {
        const uploadsRoot = path.resolve(UPLOADS_DIR);
        if (!fs.existsSync(uploadsRoot)) {
          fs.mkdirSync(uploadsRoot, { recursive: true });
        }
        for (const f of pgFiles) {
          if (!f?.contentBase64) continue;
          const safeName = path.basename(String(f.filename || `${f.id}.bin`));
          if (!safeName || safeName.startsWith(".")) continue;
          if (!out[safeName]) {
            const approxBytes = Math.floor((f.contentBase64.length * 3) / 4);
            if (totalBytes + approxBytes <= maxBytes) {
              out[safeName] = f.contentBase64;
              totalBytes += approxBytes;
            }
          }
          // Ensure db.files metadata has this file entry as well
          if (db.files && typeof db.files === "object" && f.id && !db.files[f.id]) {
            db.files[f.id] = {
              id: f.id,
              name: f.originalName || safeName,
              filename: safeName,
              mimetype: f.mimetype || "application/octet-stream",
              size: f.sizeBytes || Math.floor((f.contentBase64.length * 3) / 4),
            };
          }
          // Materialize missing disk file safely inside UPLOADS_DIR
          try {
            const dest = path.resolve(uploadsRoot, safeName);
            if (dest.startsWith(uploadsRoot + path.sep) && !fs.existsSync(dest)) {
              fs.writeFileSync(dest, Buffer.from(f.contentBase64, "base64"));
            }
          } catch {}
        }
      }
    } catch (e) {
      console.warn("Backup export postgres upload read warning:", e);
    }

    return out;
  }

  function recordServerDeletedIds(ids: (string | undefined | null)[], specificKey?: string) {
    const clean = (Array.isArray(ids) ? ids : [ids])
      .map((x) => String(x || "").trim())
      .filter(Boolean);
    if (clean.length === 0) return;
    db.deleted_entity_ids = Array.from(
      new Set([...(Array.isArray(db.deleted_entity_ids) ? db.deleted_entity_ids : []), ...clean])
    );
    if (specificKey) {
      db[specificKey] = Array.from(
        new Set([...(Array.isArray(db[specificKey]) ? db[specificKey] : []), ...clean])
      );
    }
  }

  function buildFullBackupPayload(
    exportedBy: any = { user_id: "system_scheduler", name: "Auto Backup Harian", email: "system@asli.local" },
    options: {
      includeFiles?: boolean;
      preloadedFilesBase64?: Record<string, string>;
      maxFileBytes?: number;
      freshFiles?: boolean;
    } = {}
  ) {
    const uploadedFilesBase64 =
      options.includeFiles === false
        ? {}
        : options.preloadedFilesBase64 ??
          getCachedUploadedFilesBase64({
            maxBytes: options.maxFileBytes,
            fresh: options.freshFiles,
          });

    const backupKeys = [
      "workspace",
      "users",
      "labels",
      "notifications",
      "tasks",
      "projects",
      "boards",
      "conversations",
      "groups",
      "messages",
      "posts",
      "org_units",
      "activity",
      "reminders",
      "polls",
      "task_automations",
      "audit_logs",
      "invitations",
      "drive_shortcuts",
      "prefs",
      "user_preferences",
      "auto_backup_config",
      "access_requests",
      "archive_delete_requests",
      "sticker_packs",
      "stickers",
      "recent_stickers",
      "statuses",
      "files",
      "meetings",
      "circle_notes",
      "employee_archives",
      "hr_candidates",
      "hr_offerings",
      "hr_leave_records",
      "hr_contract_reminders",
      "marketplace_listings",
      "marketplace_orders",
      "marketplace_reviews",
      "marketplace_vouchers",
      "marketplace_carts",
      "marketplace_wishlists",
      "deleted_user_ids",
      "deleted_user_emails",
      "deleted_task_ids",
      "deleted_checkpoint_template_ids",
      "deleted_marketplace_listing_ids",
      "deleted_entity_ids",
      "deleted_note_ids",
      "deleted_meeting_ids",
      "deleted_gcal_ids",
      "deleted_meeting_keys",
    ];

    const snapshotData: Record<string, any> = {};
    for (const key of backupKeys) {
      if (db[key] !== undefined) {
        if (key === "files" && db.files && typeof db.files === "object") {
          const cleanFiles: Record<string, any> = {};
          for (const [fid, fmeta] of Object.entries<any>(db.files)) {
            if (!fmeta || typeof fmeta !== "object") continue;
            const { buffer: _buf, ...restMeta } = fmeta;
            cleanFiles[fid] = {
              ...restMeta,
              filename: restMeta.filename ? path.basename(String(restMeta.filename)) : restMeta.filename,
            };
          }
          snapshotData.files = cleanFiles;
        } else {
          snapshotData[key] = JSON.parse(JSON.stringify(db[key]));
        }
      }
    }
    if (Array.isArray(snapshotData.users)) {
      snapshotData.users = snapshotData.users.map((u: any) => {
        if (!u || typeof u !== "object") return u;
        const copy = { ...u };
        delete copy.password;
        return copy;
      });
    }

    snapshotData.revision = Number(db.revision || 0);

    return {
      app: "ASLI Workspace",
      version: 3,
      revision: Number(db.revision || 0),
      exported_at: new Date().toISOString(),
      exported_by: exportedBy,
      workspace_name: db.workspace?.name || "ASLI Workspace",
      summary: buildBackupSummary(),
      data: snapshotData,
      uploaded_files_base64: uploadedFilesBase64,
    };
  }

  function pruneOldBackupFolders(retentionDays: number) {
    if (!retentionDays || retentionDays <= 0) return;
    try {
      if (!fs.existsSync(BACKUPS_DIR)) return;
      const cutoffMs = Date.now() - retentionDays * 86400000;
      const years = fs.readdirSync(BACKUPS_DIR);
      for (const yr of years) {
        const yrPath = path.join(BACKUPS_DIR, yr);
        if (!fs.statSync(yrPath).isDirectory()) continue;
        const months = fs.readdirSync(yrPath);
        for (const mo of months) {
          const moPath = path.join(yrPath, mo);
          if (!fs.statSync(moPath).isDirectory()) continue;
          const days = fs.readdirSync(moPath);
          for (const dy of days) {
            const dyPath = path.join(moPath, dy);
            if (!fs.statSync(dyPath).isDirectory()) continue;
            const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(dy);
            if (m) {
              const folderDate = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), 23, 59, 59);
              if (!Number.isNaN(folderDate.getTime()) && folderDate.getTime() < cutoffMs) {
                fs.rmSync(dyPath, { recursive: true, force: true });
              }
            }
          }
          if (fs.existsSync(moPath) && fs.readdirSync(moPath).length === 0) {
            fs.rmdirSync(moPath);
          }
        }
        if (fs.existsSync(yrPath) && fs.readdirSync(yrPath).length === 0) {
          fs.rmdirSync(yrPath);
        }
      }
    } catch (e) {
      console.warn("Prune old auto backups warning:", e);
    }
  }

  function executeServerAutoBackup(triggerType: "auto" | "manual" = "auto", actor?: any) {
    const cfg = ensureAutoBackupConfig();
    const now = new Date();
    const parts = getJakartaParts(now);
    const dayDir = path.join(BACKUPS_DIR, parts.year, parts.monthFolder, parts.ddMmYyyy);
    fs.mkdirSync(dayDir, { recursive: true });

    const exportedBy = actor
      ? { user_id: actor.user_id, name: actor.name, email: actor.email }
      : { user_id: "system_auto_backup", name: "Auto Backup Harian (23:59 WIB)", email: "system@asli.local" };

    const payload = buildFullBackupPayload(exportedBy);
    const fileBase = `asli-backup-${parts.ddMmYyyy}-${parts.hhmmCompact}-${triggerType}`;
    const jsonFileName = `${fileBase}.json`;
    const metaFileName = `${fileBase}.meta.json`;
    const jsonPath = path.join(dayDir, jsonFileName);
    const metaPath = path.join(dayDir, metaFileName);

    const serialized = JSON.stringify(payload, null, 2);
    fs.writeFileSync(jsonPath, serialized, "utf-8");
    const sizeBytes = Buffer.byteLength(serialized, "utf-8");

    const id = `${parts.year}__${parts.monthFolder}__${parts.ddMmYyyy}__${jsonFileName}`;
    const label = triggerType === "auto"
      ? `Auto Backup Harian (${parts.hhmm} WIB)`
      : `Backup Server Manual (${parts.hhmm} WIB)`;

    const meta = {
      id,
      fileName: jsonFileName,
      relativePath: `backups/${parts.relativeDir}/${jsonFileName}`,
      folderPath: `backups/${parts.relativeDir}`,
      year: parts.year,
      month: parts.month,
      monthName: parts.monthName,
      monthFolder: parts.monthFolder,
      day: parts.day,
      weekday: parts.weekday,
      ddMmYyyy: parts.ddMmYyyy,
      timeLabel: `${parts.hhmm} WIB`,
      triggerType,
      label,
      sizeBytes,
      summary: payload.summary,
      createdAtIso: now.toISOString(),
    };
    fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), "utf-8");

    cfg.last_run_at = now.toISOString();
    cfg.last_run_date = parts.ddMmYyyy;
    cfg.last_status = "success";
    cfg.last_error = null;
    if (triggerType === "auto") {
      pruneOldBackupFolders(Number(cfg.retention_days || 0));
    }
    saveDbToFile();
    void saveWorkspaceSnapshotToPostgres({
      snapshotId: id,
      label,
      source: triggerType,
      revision: Number(db.revision || 0),
      summary: payload.summary || {},
      payload,
    }).catch((err) => console.warn('[PostgreSQL] Snapshot backup warning:', err));
    broadcast({ type: "auto_backup:created", data: meta });
    return meta;
  }

  function listAutoBackupSnapshots() {
    const items: any[] = [];
    try {
      if (!fs.existsSync(BACKUPS_DIR)) return items;
      const years = fs.readdirSync(BACKUPS_DIR).filter((x) => /^\d{4}$/.test(x));
      for (const yr of years) {
        const yrPath = path.join(BACKUPS_DIR, yr);
        if (!fs.statSync(yrPath).isDirectory()) continue;
        const months = fs.readdirSync(yrPath);
        for (const mo of months) {
          const moPath = path.join(yrPath, mo);
          if (!fs.statSync(moPath).isDirectory()) continue;
          const days = fs.readdirSync(moPath);
          for (const dy of days) {
            const dyPath = path.join(moPath, dy);
            if (!fs.statSync(dyPath).isDirectory()) continue;
            const files = fs.readdirSync(dyPath).filter((f) => f.endsWith(".json") && !f.endsWith(".meta.json"));
            for (const fname of files) {
              const jsonPath = path.join(dyPath, fname);
              const metaPath = path.join(dyPath, fname.replace(/\.json$/, ".meta.json"));
              let meta: any = null;
              if (fs.existsSync(metaPath)) {
                try {
                  meta = JSON.parse(fs.readFileSync(metaPath, "utf-8"));
                } catch {}
              }
              if (!meta) {
                const stat = fs.statSync(jsonPath);
                const mMonth = /^(\d{2})-(.+)$/.exec(mo);
                const mDay = /^(\d{2})-(\d{2})-(\d{4})$/.exec(dy);
                const parts = getJakartaParts(stat.mtime);
                meta = {
                  id: `${yr}__${mo}__${dy}__${fname}`,
                  fileName: fname,
                  relativePath: `backups/${yr}/${mo}/${dy}/${fname}`,
                  folderPath: `backups/${yr}/${mo}/${dy}`,
                  year: yr,
                  month: mMonth ? mMonth[1] : parts.month,
                  monthName: mMonth ? mMonth[2] : parts.monthName,
                  monthFolder: mo,
                  day: mDay ? mDay[1] : parts.day,
                  weekday: parts.weekday,
                  ddMmYyyy: dy,
                  timeLabel: `${parts.hhmm} WIB`,
                  triggerType: fname.includes("-auto.") ? "auto" : "manual",
                  label: fname.includes("-auto.") ? `Auto Backup Harian (${parts.hhmm} WIB)` : `Backup Server (${parts.hhmm} WIB)`,
                  sizeBytes: stat.size,
                  summary: {},
                  createdAtIso: stat.mtime.toISOString(),
                };
              }
              items.push(meta);
            }
          }
        }
      }
    } catch (e) {
      console.warn("List auto backup warning:", e);
    }
    items.sort((a, b) => String(b.createdAtIso || "").localeCompare(String(a.createdAtIso || "")));
    return items;
  }

  function resolveSnapshotFilePath(snapshotId: string) {
    const segments = String(snapshotId || "").split("__");
    if (segments.length !== 4) return null;
    const [yr, mo, dy, fname] = segments;
    if (!/^\d{4}$/.test(yr) || !/^[0-9A-Za-z_-]+$/.test(mo) || !/^\d{2}-\d{2}-\d{4}$/.test(dy) || !/^[0-9A-Za-z._-]+\.json$/.test(fname)) {
      return null;
    }
    const target = path.resolve(BACKUPS_DIR, yr, mo, dy, fname);
    if (!target.startsWith(path.resolve(BACKUPS_DIR) + path.sep)) return null;
    if (!fs.existsSync(target)) return null;
    return { target, metaTarget: target.replace(/\.json$/, ".meta.json"), yr, mo, dy, fname };
  }

  // Daily 23:59 WIB Auto-Backup Scheduler Loop (checks every 20 seconds)
  setInterval(() => {
    try {
      const cfg = ensureAutoBackupConfig();
      if (!cfg.enabled) return;
      const parts = getJakartaParts(new Date());
      const targetTime = cfg.schedule_time || "23:59";
      if (parts.hhmm === targetTime && cfg.last_run_date !== parts.ddMmYyyy) {
        executeServerAutoBackup("auto");
        console.log(`[Auto Backup] Snapshot harian berhasil dibuat di backups/${parts.relativeDir}`);
      }
    } catch (err: any) {
      const cfg = ensureAutoBackupConfig();
      cfg.last_status = "error";
      cfg.last_error = err?.message || "Auto backup gagal";
      console.error("[Auto Backup] Error:", err);
    }
  }, 20000);

  app.get("/api/admin/backup/summary", async (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Super Admin yang dapat mengakses backup." });
    }
    const diskSnaps = listAutoBackupSnapshots();
    const pgSnaps = await listWorkspaceSnapshotsFromPostgres(30);
    const seen = new Set(diskSnaps.map((s: any) => s.id));
    const mergedSnaps = [
      ...diskSnaps,
      ...pgSnaps
        .filter((s: any) => s?.snapshotId && !seen.has(s.snapshotId))
        .map((s: any) => ({
          id: s.snapshotId,
          label: s.label,
          triggerType: s.source,
          summary: s.summary || {},
          createdAtIso: s.createdAt ? new Date(s.createdAt).toISOString() : new Date().toISOString(),
        })),
    ];
    res.json({
      workspace_name: db.workspace?.name || "ASLI Workspace",
      summary: buildBackupSummary(),
      auto_backup: {
        config: ensureAutoBackupConfig(),
        snapshots: mergedSnaps,
      },
      generated_at: new Date().toISOString(),
    });
  });

  app.get("/api/admin/backup/auto/status", async (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Super Admin yang dapat mengakses auto backup." });
    }
    const diskSnaps = listAutoBackupSnapshots();
    const pgSnaps = await listWorkspaceSnapshotsFromPostgres(30);
    const seen = new Set(diskSnaps.map((s: any) => s.id));
    const mergedSnaps = [
      ...diskSnaps,
      ...pgSnaps
        .filter((s: any) => s?.snapshotId && !seen.has(s.snapshotId))
        .map((s: any) => ({
          id: s.snapshotId,
          label: s.label,
          triggerType: s.source,
          summary: s.summary || {},
          createdAtIso: s.createdAt ? new Date(s.createdAt).toISOString() : new Date().toISOString(),
        })),
    ];
    res.json({
      config: ensureAutoBackupConfig(),
      snapshots: mergedSnaps,
      server_time_wib: getJakartaParts(new Date()),
    });
  });

  app.patch("/api/admin/backup/auto/config", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Super Admin yang dapat mengubah konfigurasi auto backup." });
    }
    const cfg = ensureAutoBackupConfig();
    const { enabled, schedule_time, retention_days } = req.body || {};
    if (typeof enabled === "boolean") {
      cfg.enabled = enabled;
    }
    if (typeof schedule_time === "string" && /^\d{2}:\d{2}$/.test(schedule_time.trim())) {
      const [hh, mm] = schedule_time.trim().split(":").map(Number);
      if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
        cfg.schedule_time = schedule_time.trim();
      }
    }
    if (retention_days !== undefined) {
      const num = Number(retention_days);
      if (Number.isFinite(num) && num >= 0 && num <= 3650) {
        cfg.retention_days = num;
      }
    }
    saveDbToFile();
    res.json({ success: true, config: cfg });
  });

  app.post("/api/admin/backup/auto/run", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Super Admin yang dapat menjalankan auto backup." });
    }
    try {
      const meta = executeServerAutoBackup("manual", reqUser);
      res.json({
        success: true,
        snapshot: meta,
        config: ensureAutoBackupConfig(),
        snapshots: listAutoBackupSnapshots(),
      });
    } catch (e: any) {
      res.status(500).json({ detail: e?.message || "Gagal membuat backup harian ke folder." });
    }
  });

  app.get("/api/admin/backup/auto/snapshot/:id", async (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Super Admin yang dapat mengakses snapshot." });
    }
    const resolved = resolveSnapshotFilePath(req.params.id);
    if (resolved) {
      try {
        const raw = fs.readFileSync(resolved.target, "utf-8");
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        if (req.query.download === "1" || req.query.download === "true") {
          res.setHeader("Content-Disposition", `attachment; filename="${resolved.fname}"`);
        }
        return res.send(raw);
      } catch {
        return res.status(500).json({ detail: "Gagal membaca file snapshot." });
      }
    }
    const pgSnap = await getWorkspaceSnapshotFromPostgres(req.params.id);
    if (!pgSnap) return res.status(404).json({ detail: "Snapshot backup tidak ditemukan." });
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    if (req.query.download === "1" || req.query.download === "true") {
      res.setHeader("Content-Disposition", `attachment; filename="${req.params.id}.json"`);
    }
    return res.send(JSON.stringify(pgSnap.payload, null, 2));
  });

  app.delete("/api/admin/backup/auto/snapshot/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Super Admin yang dapat menghapus snapshot." });
    }
    const resolved = resolveSnapshotFilePath(req.params.id);
    if (!resolved) return res.status(404).json({ detail: "Snapshot backup tidak ditemukan." });
    try {
      if (fs.existsSync(resolved.target)) fs.unlinkSync(resolved.target);
      if (fs.existsSync(resolved.metaTarget)) fs.unlinkSync(resolved.metaTarget);
      const dyPath = path.join(BACKUPS_DIR, resolved.yr, resolved.mo, resolved.dy);
      const moPath = path.join(BACKUPS_DIR, resolved.yr, resolved.mo);
      const yrPath = path.join(BACKUPS_DIR, resolved.yr);
      if (fs.existsSync(dyPath) && fs.readdirSync(dyPath).length === 0) fs.rmdirSync(dyPath);
      if (fs.existsSync(moPath) && fs.readdirSync(moPath).length === 0) fs.rmdirSync(moPath);
      if (fs.existsSync(yrPath) && fs.readdirSync(yrPath).length === 0) fs.rmdirSync(yrPath);
      res.json({ success: true, snapshots: listAutoBackupSnapshots() });
    } catch {
      res.status(500).json({ detail: "Gagal menghapus file snapshot." });
    }
  });

  app.get("/api/admin/backup/export", async (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Super Admin yang dapat mengekspor backup." });
    }

    const preloadedFilesBase64 = await collectFullUploadedFilesForExport(150 * 1024 * 1024);
    const payload = buildFullBackupPayload(
      {
        user_id: reqUser.user_id,
        name: reqUser.name,
        email: reqUser.email,
      },
      {
        includeFiles: true,
        preloadedFilesBase64,
      }
    );

    if (req.query.download === "1" || req.query.download === "true") {
      const parts = getJakartaParts(new Date());
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="asli-workspace-backup-${parts.ddMmYyyy}-${parts.hhmmCompact}.json"`);
      return res.send(JSON.stringify(payload, null, 2));
    }

    return res.json(payload);
  });

  app.post("/api/admin/backup/restore", async (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Super Admin yang dapat memulihkan backup." });
    }

    const body = req.body || {};
    const rawData = body.data && typeof body.data === "object" ? body.data : body;
    if (!rawData || typeof rawData !== "object") {
      return res.status(400).json({ detail: "Format file backup tidak valid." });
    }

    const collectionArrayKeys = [
      "users",
      "labels",
      "notifications",
      "tasks",
      "projects",
      "boards",
      "conversations",
      "groups",
      "messages",
      "posts",
      "org_units",
      "activity",
      "reminders",
      "polls",
      "task_automations",
      "audit_logs",
      "invitations",
      "drive_shortcuts",
      "access_requests",
      "archive_delete_requests",
      "sticker_packs",
      "stickers",
      "recent_stickers",
      "statuses",
      "meetings",
      "circle_notes",
      "employee_archives",
      "hr_candidates",
      "hr_offerings",
      "hr_leave_records",
      "hr_contract_reminders",
      "marketplace_listings",
      "marketplace_orders",
      "marketplace_reviews",
      "marketplace_vouchers",
    ];

    const tombstoneArrayKeys = [
      "deleted_user_ids",
      "deleted_user_emails",
      "deleted_task_ids",
      "deleted_checkpoint_template_ids",
      "deleted_marketplace_listing_ids",
      "deleted_entity_ids",
      "deleted_note_ids",
      "deleted_meeting_ids",
      "deleted_gcal_ids",
      "deleted_meeting_keys",
    ];

    const hasRecognizedCollection =
      collectionArrayKeys.some((k) => Array.isArray(rawData[k])) ||
      (rawData.workspace && typeof rawData.workspace === "object");

    if (!hasRecognizedCollection) {
      return res.status(400).json({ detail: "File backup tidak memiliki koleksi data ASLI Workspace yang valid." });
    }

    const prevRevision = Number(db.revision || 0);

    for (const k of collectionArrayKeys) {
      if (Array.isArray(rawData[k])) {
        db[k] = JSON.parse(JSON.stringify(rawData[k]));
      }
    }

    // Always restore or reset server tombstone lists so post-backup deletions NEVER filter out restored items
    for (const tk of tombstoneArrayKeys) {
      db[tk] = Array.isArray(rawData[tk]) ? JSON.parse(JSON.stringify(rawData[tk])) : [];
    }

    if (rawData.workspace && typeof rawData.workspace === "object") {
      db.workspace = JSON.parse(JSON.stringify(rawData.workspace));
      if (!Array.isArray(db.workspace.deleted_checkpoint_template_ids)) {
        db.workspace.deleted_checkpoint_template_ids = [...db.deleted_checkpoint_template_ids];
      }
    }
    if (rawData.prefs && typeof rawData.prefs === "object") {
      db.prefs = JSON.parse(JSON.stringify(rawData.prefs));
    }
    if (rawData.user_preferences && typeof rawData.user_preferences === "object") {
      db.user_preferences = JSON.parse(JSON.stringify(rawData.user_preferences));
    }
    if (rawData.auto_backup_config && typeof rawData.auto_backup_config === "object") {
      db.auto_backup_config = JSON.parse(JSON.stringify(rawData.auto_backup_config));
    }
    if (rawData.files && typeof rawData.files === "object") {
      const normalizedFiles: Record<string, any> = {};
      for (const [fid, fmeta] of Object.entries<any>(rawData.files)) {
        if (!fmeta || typeof fmeta !== "object") continue;
        const { buffer: _buf, ...restMeta } = fmeta;
        normalizedFiles[fid] = {
          ...restMeta,
          id: restMeta.id || fid,
          filename: restMeta.filename ? path.basename(String(restMeta.filename)) : restMeta.filename,
        };
      }
      db.files = normalizedFiles;
    } else if (!db.files || typeof db.files !== "object") {
      db.files = {};
    }
    if (rawData.marketplace_carts && typeof rawData.marketplace_carts === "object") {
      db.marketplace_carts = JSON.parse(JSON.stringify(rawData.marketplace_carts));
    }
    if (rawData.marketplace_wishlists && typeof rawData.marketplace_wishlists === "object") {
      db.marketplace_wishlists = JSON.parse(JSON.stringify(rawData.marketplace_wishlists));
    }
    ensureMarketplaceData(db);

    // Restore uploaded binary files safely inside UPLOADS_DIR and sync to PostgreSQL
    const uploadedBase64 = body.uploaded_files_base64 || rawData.uploaded_files_base64;
    let restoredFilesCount = 0;
    if (uploadedBase64 && typeof uploadedBase64 === "object") {
      try {
        const uploadsRoot = path.resolve(UPLOADS_DIR);
        if (!fs.existsSync(uploadsRoot)) {
          fs.mkdirSync(uploadsRoot, { recursive: true });
        }
        const safeMapForPg: Record<string, string> = {};
        for (const [rawName, b64] of Object.entries(uploadedBase64)) {
          if (typeof b64 !== "string" || !rawName) continue;
          const safeName = path.basename(String(rawName));
          if (!safeName || safeName.startsWith(".") || safeName.includes("/") || safeName.includes("\\")) continue;
          const dest = path.resolve(uploadsRoot, safeName);
          if (!dest.startsWith(uploadsRoot + path.sep)) continue;
          const buf = Buffer.from(b64, "base64");
          fs.writeFileSync(dest, buf);
          safeMapForPg[safeName] = b64;
          restoredFilesCount++;

          // Ensure db.files has a matching metadata entry for every restored file
          const matchedEntry = Object.values<any>(db.files || {}).find(
            (m: any) => m && (path.basename(String(m.filename || "")) === safeName || m.id === safeName)
          );
          if (!matchedEntry) {
            const derivedId = safeName.replace(/\.[^.]+$/, "");
            if (derivedId && !db.files[derivedId]) {
              const ext = path.extname(safeName).toLowerCase();
              const mimeMap: Record<string, string> = {
                ".png": "image/png",
                ".jpg": "image/jpeg",
                ".jpeg": "image/jpeg",
                ".webp": "image/webp",
                ".gif": "image/gif",
                ".svg": "image/svg+xml",
                ".pdf": "application/pdf",
                ".mp3": "audio/mpeg",
                ".wav": "audio/wav",
                ".ogg": "audio/ogg",
                ".m4a": "audio/mp4",
                ".mp4": "video/mp4",
                ".doc": "application/msword",
                ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                ".xls": "application/vnd.ms-excel",
                ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                ".zip": "application/zip",
              };
              db.files[derivedId] = {
                id: derivedId,
                name: safeName,
                filename: safeName,
                mimetype: mimeMap[ext] || "application/octet-stream",
                size: buf.length,
              };
            }
          }
        }
        invalidateUploadedFilesCache();
        if (Object.keys(safeMapForPg).length > 0) {
          await syncUploadedFilesMapToPostgres(safeMapForPg, db.files || {}).catch(() => {});
        }
      } catch (e) {
        console.warn("Backup restore upload write warning:", e);
      }
    }

    // Keep current executing admin account present so active session stays valid
    if (!Array.isArray(db.users)) db.users = [];
    const reqUserEmail = String(reqUser?.email || "").toLowerCase().trim();
    if (
      !db.users.some(
        (u: any) =>
          u?.user_id === reqUser.user_id ||
          (reqUserEmail && String(u?.email || "").toLowerCase().trim() === reqUserEmail)
      )
    ) {
      db.users.push(reqUser);
    }
    deduplicateAndSanitizeUsersInDb();

    // Prevent startup cleanup from removing restored data
    db.prod_clean_v2 = true;
    db.org_aligned_v2 = true;
    db.org_aligned_v3 = true;

    // Bump revision strictly above both previous DB revision and backup revision so client mirrors accept restored state as authoritative
    db.revision = Math.max(prevRevision, Number(rawData.revision || 0), Number(body.revision || 0)) + 10;
    db.last_mutated_at = new Date().toISOString();

    migrateSecurityAtRest();
    sanitizeConversationsAndMessages();

    if (!Array.isArray(db.audit_logs)) db.audit_logs = [];
    db.audit_logs.unshift({
      id: `log_restore_${Date.now()}`,
      actor_id: reqUser.user_id,
      actor_name: reqUser.name || "Admin",
      action: "memulihkan full backup data workspace (chat, task, file, member, feed, dll)",
      created_at: new Date().toISOString(),
    });

    saveDbToFile(true, { allowEmptyOverwrite: true });

    const restoredAt = new Date().toISOString();
    broadcast({ type: "workspace:restored", revision: db.revision, restored_at: restoredAt });
    broadcast({ type: "users:changed" });
    broadcast({ type: "tasks:changed" });
    broadcast({ type: "boards:changed" });
    broadcast({ type: "projects:changed" });
    broadcast({ type: "posts:changed" });
    broadcast({ type: "notes:changed" });
    broadcast({ type: "conversations:changed" });
    broadcast({ type: "groups:changed" });
    broadcast({ type: "org:changed", units: db.org_units || [] });
    broadcast({ type: "drive_shortcuts:changed", data: db.drive_shortcuts || [] });
    broadcast({ type: "workspace:updated", data: db.workspace });

    const summary = buildBackupSummary();
    serverBootedFreshSeed = false;
    res.json({
      success: true,
      restored_at: restoredAt,
      restored_files: restoredFilesCount,
      revision: db.revision,
      summary,
    });
  });

  function signSnapshotPayload(payload: any): string {
    const body = JSON.stringify(payload);
    return crypto.createHmac('sha256', MASTER_KEY).update(body).digest('hex');
  }

  function verifySnapshotSignature(payload: any, sig: string | undefined): boolean {
    if (!sig || typeof sig !== 'string') return false;
    try {
      const expected = Buffer.from(signSnapshotPayload(payload), 'hex');
      const actual = Buffer.from(sig.trim(), 'hex');
      if (expected.length !== actual.length) return false;
      return crypto.timingSafeEqual(expected, actual);
    } catch {
      return false;
    }
  }

  function getTaskApprovedList(task: any, extraApproved: string[] = []): string[] {
    if (!task || typeof task !== "object") return [];
    const a = Array.isArray(task.approvals?.approved_by) ? task.approvals.approved_by : [];
    const b = Array.isArray(task.approval?.approved_by) ? task.approval.approved_by : [];
    return Array.from(
      new Set(
        [...a, ...b, ...(Array.isArray(extraApproved) ? extraApproved : [])]
          .map((x: any) => String(x || "").trim())
          .filter(Boolean)
      )
    );
  }

  function enforceTaskSaklekDone(task: any, extraApproved: string[] = []): boolean {
    if (!task || typeof task !== "object") return false;
    let changed = false;
    const tid = String(task.id || task.task_id || "").trim();
    const cardApproved = tid
      ? (db.messages || [])
          .filter((m: any) => m && m.task_id === tid && m.type === "approval_card")
          .flatMap((m: any) => [
            ...(Array.isArray(m.approvals?.approved_by) ? m.approvals.approved_by : []),
            ...(Array.isArray(m.task?.approvals?.approved_by) ? m.task.approvals.approved_by : []),
          ])
      : [];
    const mergedApproved = getTaskApprovedList(task, [...extraApproved, ...cardApproved]);
    const prevApproved = Array.isArray(task.approvals?.approved_by) ? task.approvals.approved_by : [];
    const hasFullApproval = mergedApproved.length >= 2;
    const expectedAppStatus =
      hasFullApproval || task.status === "done"
        ? "approved"
        : mergedApproved.length === 1
        ? "partial"
        : (task.approvals?.status || task.approval?.status || "pending");

    if (hasFullApproval) {
      if (task.status !== "done") {
        task.status = "done";
        changed = true;
      }
      if (Number(task.progress) !== 100) {
        task.progress = 100;
        changed = true;
      }
      const compAt = task.completed_at || task.updated_at || new Date().toISOString();
      if (task.completed_at !== compAt) {
        task.completed_at = compAt;
        changed = true;
      }
      if (!task.completed_by) {
        task.completed_by = mergedApproved[mergedApproved.length - 1];
        changed = true;
      }
      const nextComp = task.deadline
        ? (new Date(compAt).getTime() > new Date(task.deadline).getTime() ? "Overdue" : "On time")
        : "On time";
      if (task.deadline_compliance !== nextComp) {
        task.deadline_compliance = nextComp;
        changed = true;
      }
    }

    if (
      prevApproved.length !== mergedApproved.length ||
      task.approvals?.status !== expectedAppStatus ||
      !task.approval
    ) {
      const syncedApprovals = {
        needed: 2,
        ...(task.approvals || task.approval || {}),
        approved_by: mergedApproved,
        status: expectedAppStatus,
      };
      task.approvals = syncedApprovals;
      task.approval = syncedApprovals;
      changed = true;
    }

    if (hasFullApproval && tid) {
      (db.messages || []).forEach((m: any) => {
        if (m && m.task_id === tid && m.type === "approval_card") {
          const cardCount = Array.isArray(m.approvals?.approved_by) ? m.approvals.approved_by.length : 0;
          if (m.task?.status !== "done" || cardCount < mergedApproved.length) {
            m.task = slimEmbeddedTaskSnapshot(task);
            m.approvals = { ...task.approvals };
            changed = true;
          }
        }
      });
    }

    return changed;
  }

  let lastSaklekNormalizedRev = -1;
  let lastSaklekNormalizedLen = -1;
  let lastCheckpointNotifyRev = -1;
  let lastCheckpointNotifyLen = -1;

  function normalizeDbTasksSaklek(force = false): boolean {
    if (!Array.isArray(db.tasks)) return false;
    const curRev = Number(db.revision || 0);
    const curLen = db.tasks.length;
    if (!force && curRev === lastSaklekNormalizedRev && curLen === lastSaklekNormalizedLen) {
      return false;
    }
    let anyChanged = false;
    for (const t of db.tasks) {
      if (enforceTaskSaklekDone(t)) {
        anyChanged = true;
      }
    }
    lastSaklekNormalizedRev = curRev;
    lastSaklekNormalizedLen = curLen;
    return anyChanged;
  }

  function applySnapshotToDb(body: any) {
    lastSaklekNormalizedRev = -1;
    lastCheckpointNotifyRev = -1;
    const rawData = body.data && typeof body.data === "object" ? body.data : body;
    if (!rawData || typeof rawData !== "object") return false;

    const arrayKeys = [
      "users", "labels", "notifications", "tasks", "projects", "boards",
      "conversations", "groups", "messages", "posts", "org_units", "activity",
      "reminders", "polls", "task_automations", "audit_logs", "invitations",
      "drive_shortcuts", "access_requests", "sticker_packs", "stickers", "meetings",
      "circle_notes",
      "employee_archives",
      "hr_candidates",
      "hr_offerings",
      "hr_leave_records",
      "hr_contract_reminders",
      "marketplace_listings", "marketplace_orders", "marketplace_reviews", "marketplace_vouchers",
    ];

    const hasRecognized =
      arrayKeys.some((k) => Array.isArray(rawData[k])) ||
      (rawData.workspace && typeof rawData.workspace === "object");
    if (!hasRecognized) return false;

    // Protect currently active non-tester users in db.users from stale deleted_user_ids/deleted_user_emails in snapshots
    const protectedActiveIds = new Set<string>();
    const protectedActiveEmails = new Set<string>();
    if (db.session_user_id && !PURGED_TESTER_USER_IDS.has(String(db.session_user_id).trim())) {
      protectedActiveIds.add(String(db.session_user_id).trim());
    }
    for (const u of Array.isArray(db.users) ? db.users : []) {
      if (u && !u.is_bot && u.status === "active" && !isPurgedTesterAccount(u.user_id, u.email)) {
        if (u.user_id) protectedActiveIds.add(String(u.user_id).trim());
        if (u.email) protectedActiveEmails.add(String(u.email).toLowerCase().trim());
      }
    }

    const prevDelIds = Array.isArray(db.deleted_user_ids) ? db.deleted_user_ids : [];
    const nextDelIds = Array.isArray(rawData.deleted_user_ids) ? rawData.deleted_user_ids : [];
    db.deleted_user_ids = Array.from(
      new Set(
        [...prevDelIds, ...nextDelIds, ...Array.from(PURGED_TESTER_USER_IDS)]
          .map((id: any) => String(id || "").trim())
          .filter((id: string) => Boolean(id) && (PURGED_TESTER_USER_IDS.has(id) || !protectedActiveIds.has(id)))
      )
    );

    const prevDelEmails = Array.isArray(db.deleted_user_emails) ? db.deleted_user_emails : [];
    const nextDelEmails = Array.isArray(rawData.deleted_user_emails) ? rawData.deleted_user_emails : [];
    db.deleted_user_emails = Array.from(
      new Set(
        [...prevDelEmails, ...nextDelEmails, ...Array.from(PURGED_TESTER_USER_EMAILS)]
          .map((e: any) => String(e || "").toLowerCase().trim())
          .filter((e: string) => Boolean(e) && (PURGED_TESTER_USER_EMAILS.has(e) || !protectedActiveEmails.has(e)))
      )
    );

    const prevDelMktIds = Array.isArray(db.deleted_marketplace_listing_ids) ? db.deleted_marketplace_listing_ids : [];
    const nextDelMktIds = Array.isArray(rawData.deleted_marketplace_listing_ids) ? rawData.deleted_marketplace_listing_ids : [];
    db.deleted_marketplace_listing_ids = Array.from(new Set([...prevDelMktIds, ...nextDelMktIds].filter(Boolean)));
    const delMktSet = new Set<string>(db.deleted_marketplace_listing_ids.map((id: any) => String(id)));

    const prevDelTaskIds = Array.isArray(db.deleted_task_ids) ? db.deleted_task_ids : [];
    const nextDelTaskIds = Array.isArray(rawData.deleted_task_ids) ? rawData.deleted_task_ids : [];
    db.deleted_task_ids = Array.from(new Set([...prevDelTaskIds, ...nextDelTaskIds].map((id: any) => String(id || "").trim()).filter(Boolean)));
    const delTaskSet = new Set<string>(db.deleted_task_ids);

    const prevDelEntityIds = [
      ...(Array.isArray(db.deleted_entity_ids) ? db.deleted_entity_ids : []),
      ...(Array.isArray(db.deleted_note_ids) ? db.deleted_note_ids : []),
      ...(Array.isArray(db.deleted_meeting_ids) ? db.deleted_meeting_ids : []),
      ...(Array.isArray(db.deleted_gcal_ids) ? db.deleted_gcal_ids : []),
    ];
    const nextDelEntityIds = [
      ...(Array.isArray(rawData.deleted_entity_ids) ? rawData.deleted_entity_ids : []),
      ...(Array.isArray(rawData.deleted_note_ids) ? rawData.deleted_note_ids : []),
      ...(Array.isArray(rawData.deleted_meeting_ids) ? rawData.deleted_meeting_ids : []),
      ...(Array.isArray(rawData.deleted_gcal_ids) ? rawData.deleted_gcal_ids : []),
    ];
    db.deleted_entity_ids = Array.from(
      new Set([...prevDelEntityIds, ...nextDelEntityIds].map((id: any) => String(id || "").trim()).filter(Boolean))
    );
    db.deleted_note_ids = Array.from(
      new Set([
        ...(Array.isArray(db.deleted_note_ids) ? db.deleted_note_ids : []),
        ...(Array.isArray(rawData.deleted_note_ids) ? rawData.deleted_note_ids : []),
      ].map((id: any) => String(id || "").trim()).filter(Boolean))
    );
    const delEntitySet = new Set<string>(db.deleted_entity_ids);

    for (const k of arrayKeys) {
      if (Array.isArray(rawData[k])) {
        if (k === "users") {
          const existingUsers = Array.isArray(db.users) ? [...db.users] : [];
          const existingById = new Map<string, any>();
          const existingByEmail = new Map<string, any>();
          for (const ex of existingUsers) {
            if (!ex || typeof ex !== "object") continue;
            if (ex.user_id) existingById.set(String(ex.user_id), ex);
            if (ex.email) existingByEmail.set(String(ex.email).toLowerCase().trim(), ex);
          }
          db.users = rawData.users
            .filter((u: any) => u && !isUserExplicitlyDeleted(u.user_id, u.email))
            .map((u: any) => {
              const ex =
                (u.user_id ? existingById.get(String(u.user_id)) : null) ||
                (u.email ? existingByEmail.get(String(u.email).toLowerCase().trim()) : null);
              if (!ex) {
                return u.token_version !== undefined ? u : { ...u, token_version: 1 };
              }
              const mergedUser: any = { ...u };
              // Preserve live server user_id and active status if matched by email so active session tokens never lose their uid
              if (ex.user_id && ex.status === "active") {
                mergedUser.user_id = ex.user_id;
                mergedUser.status = "active";
              }
              // Always keep live server token_version so snapshot hydration never invalidates an active login or resurrects a revoked session
              mergedUser.token_version = Number(ex.token_version || 1);
              if (ex.password_hash && (!u.password_hash || (ex.password_updated_at && (!u.password_updated_at || new Date(ex.password_updated_at).getTime() >= new Date(u.password_updated_at).getTime())))) {
                mergedUser.password_hash = ex.password_hash;
                mergedUser.password_updated_at = ex.password_updated_at;
              }
              return mergedUser;
            });
          mergeKnownAccountsIntoDb(existingUsers, undefined, { allowCreateUsers: true });
          deduplicateAndSanitizeUsersInDb();
        } else if (k === "tasks") {
          db.tasks = rawData.tasks.filter(
            (t: any) =>
              t &&
              !delTaskSet.has(String(t.id || t.task_id || "").trim()) &&
              !delEntitySet.has(String(t.id || t.task_id || "").trim())
          );
        } else if (k === "marketplace_listings") {
          db.marketplace_listings = rawData.marketplace_listings.filter(
            (l: any) => l && !delMktSet.has(String(l.id))
          );
        } else if (k === "invitations") {
          const delEmailSet = new Set(
            (Array.isArray(db.deleted_user_emails) ? db.deleted_user_emails : [])
              .map((e: any) => String(e || "").toLowerCase().trim())
              .filter(Boolean)
          );
          db.invitations = rawData.invitations.filter((item: any) => {
            if (!item || typeof item !== "object") return false;
            const itemId = String(item.id || "").trim();
            if (itemId && delEntitySet.has(itemId)) return false;
            const invEmail = String(item.email || "").toLowerCase().trim();
            if (invEmail && delEmailSet.has(invEmail) && item.used) return false;
            return true;
          });
        } else {
          db[k] = rawData[k].filter((item: any) => {
            if (!item || typeof item !== "object") return true;
            const itemId = String(
              item.id || item.note_id || item.board_id || item.post_id || ""
            ).trim();
            const gcalId = String(item.gcal_event_id || item.gcal_id || "").trim();
            return !(itemId && delEntitySet.has(itemId)) && !(gcalId && delEntitySet.has(gcalId));
          });
        }
      }
    }
    if (rawData.workspace && typeof rawData.workspace === "object") {
      db.workspace = { ...(db.workspace || {}), ...rawData.workspace };
    }
    if (rawData.prefs && typeof rawData.prefs === "object") {
      db.prefs = rawData.prefs;
    }
    if (rawData.files && typeof rawData.files === "object") {
      db.files = rawData.files;
    }
    if (rawData.marketplace_carts && typeof rawData.marketplace_carts === "object") {
      db.marketplace_carts = rawData.marketplace_carts;
    }
    if (rawData.marketplace_wishlists && typeof rawData.marketplace_wishlists === "object") {
      db.marketplace_wishlists = rawData.marketplace_wishlists;
    }
    ensureMarketplaceData(db);
    if (rawData.auto_backup_config && typeof rawData.auto_backup_config === "object") {
      db.auto_backup_config = rawData.auto_backup_config;
    }

    const uploadedBase64 = body.uploaded_files_base64 || rawData.uploaded_files_base64;
    if (uploadedBase64 && typeof uploadedBase64 === "object") {
      try {
        if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
        for (const [rawName, b64] of Object.entries(uploadedBase64)) {
          if (typeof b64 !== "string" || !rawName) continue;
          const safeName = path.basename(rawName);
          if (!safeName || safeName.startsWith(".")) continue;
          fs.writeFileSync(path.join(UPLOADS_DIR, safeName), Buffer.from(b64, "base64"));
        }
        void syncUploadedFilesMapToPostgres(uploadedBase64 as Record<string, string>, db.files || {});
      } catch {}
    }

    const incomingRev = Number(rawData.revision ?? body.revision ?? 0);
    if (Number.isFinite(incomingRev) && incomingRev > Number(db.revision || 0)) {
      db.revision = incomingRev;
    }

    db.prod_clean_v2 = true;
    db.org_aligned_v2 = true;
    db.org_aligned_v3 = true;
    migrateSecurityAtRest();
    sanitizeConversationsAndMessages();
    normalizeDbTasksSaklek(true);
    serverBootedFreshSeed = false;
    saveDbToFile(true);

    broadcast({ type: "users:changed" });
    broadcast({ type: "tasks:changed" });
    broadcast({ type: "posts:changed" });
    broadcast({ type: "notes:changed" });
    broadcast({ type: "conversations:changed" });
    broadcast({ type: "groups:changed" });
    broadcast({ type: "workspace:changed" });
    broadcast({ type: "workspace:updated", data: db.workspace });
    return true;
  }

  function mergeArrayById(existingArr: any[], incomingArr: any[], idKey = "id") {
    const out = Array.isArray(existingArr) ? [...existingArr] : [];
    const indexMap = new Map<string, number>();
    out.forEach((item, idx) => {
      const k = item && item[idKey] ? String(item[idKey]) : "";
      if (k) indexMap.set(k, idx);
    });
    let changed = false;

    for (const inc of Array.isArray(incomingArr) ? incomingArr : []) {
      if (!inc || typeof inc !== "object") continue;
      const k = inc[idKey] ? String(inc[idKey]) : "";
      if (!k) continue;
      const existingIdx = indexMap.get(k);
      if (existingIdx === undefined) {
        indexMap.set(k, out.length);
        out.push(inc);
        changed = true;
      } else {
        const cur = out[existingIdx];
        const curTime = new Date(cur?.updated_at || cur?.created_at || 0).getTime();
        const incTime = new Date(inc?.updated_at || inc?.created_at || 0).getTime();
        if (incTime > curTime) {
          out[existingIdx] = { ...cur, ...inc };
          changed = true;
        }
      }
    }
    return { list: out, changed };
  }

  function mergeTasksNonDestructive(existingTasks: any[], incomingTasks: any[]) {
    const delTaskSet = new Set<string>(
      (Array.isArray(db.deleted_task_ids) ? db.deleted_task_ids : []).map((id: any) => String(id || "").trim())
    );
    const out = (Array.isArray(existingTasks) ? [...existingTasks] : []).filter(
      (t) => t && !delTaskSet.has(String(t.id || t.task_id || "").trim())
    );
    const indexMap = new Map<string, number>();
    out.forEach((t, idx) => {
      const tid = t?.id || t?.task_id;
      if (tid) indexMap.set(String(tid), idx);
    });
    let changed = out.length !== (Array.isArray(existingTasks) ? existingTasks.length : 0);

    for (const rawInc of Array.isArray(incomingTasks) ? incomingTasks : []) {
      if (!rawInc || typeof rawInc !== "object") continue;
      const resolvedId = rawInc.id || rawInc.task_id;
      if (!resolvedId) continue;
      const tid = String(resolvedId).trim();
      if (!tid || delTaskSet.has(tid)) continue;
      const inc = rawInc.id ? { ...rawInc } : { ...rawInc, id: tid };
      const existingIdx = indexMap.get(tid);
      if (existingIdx === undefined) {
        enforceTaskSaklekDone(inc);
        indexMap.set(tid, out.length);
        out.push(inc);
        changed = true;
      } else {
        const cur = out[existingIdx];
        const curTime = new Date(cur?.updated_at || cur?.created_at || 0).getTime();
        const incTime = new Date(inc?.updated_at || inc?.created_at || 0).getTime();

        const curApproved = getTaskApprovedList(cur);
        const incApproved = getTaskApprovedList(inc);
        const incWasExplicitlyRevised =
          inc?.approvals?.status === "revised" &&
          incApproved.length === 0 &&
          curApproved.length < 2 &&
          incTime > curTime;
        const mergedApproved = incWasExplicitlyRevised
          ? []
          : Array.from(new Set([...curApproved, ...incApproved].filter(Boolean)));

        const curComments = Array.isArray(cur?.comments) ? cur.comments : [];
        const incComments = Array.isArray(inc?.comments) ? inc.comments : [];
        const mergedComments = mergeArrayById(curComments, incComments, "id").list;

        const curCps = Array.isArray(cur?.checkpoints) ? cur.checkpoints : [];
        const incCps = Array.isArray(inc?.checkpoints) ? inc.checkpoints : [];
        const mergedCps = incCps.length > curCps.length || incTime > curTime ? incCps : curCps;

        const hasFullApproval = mergedApproved.length >= 2;
        const curCompleted100Done =
          cur?.status === "done" && Number(cur?.progress ?? 0) >= 100 && inc?.approvals?.status !== "revised";
        const incCompleted100Done =
          inc?.status === "done" && Number(inc?.progress ?? 0) >= 100 && cur?.approvals?.status !== "revised";

        if (
          incTime > curTime ||
          mergedApproved.length > curApproved.length ||
          mergedComments.length > curComments.length ||
          mergedCps.length > curCps.length ||
          (hasFullApproval && cur.status !== "done")
        ) {
          const base = incTime > curTime ? { ...cur, ...inc } : { ...inc, ...cur };
          const keepDone =
            hasFullApproval ||
            base.status === "done" ||
            curCompleted100Done ||
            incCompleted100Done;
          const doneSrc = curCompleted100Done ? cur : inc;
          const syncedApprovals = {
            needed: 2,
            ...(base.approvals || base.approval || {}),
            approved_by: mergedApproved,
            status:
              keepDone
                ? "approved"
                : mergedApproved.length === 1
                ? "partial"
                : (base.approvals?.status || base.approval?.status || "pending"),
          };
          const nextTask: any = {
            ...base,
            ...(keepDone
              ? {
                  status: "done",
                  progress: hasFullApproval || curCompleted100Done || incCompleted100Done ? 100 : (base.progress ?? 100),
                  completed_at:
                    cur?.completed_at ||
                    doneSrc?.completed_at ||
                    base.completed_at ||
                    base.updated_at ||
                    new Date().toISOString(),
                  completed_by:
                    cur?.completed_by ||
                    doneSrc?.completed_by ||
                    base.completed_by ||
                    mergedApproved[mergedApproved.length - 1],
                }
              : {}),
            comments: mergedComments,
            checkpoints: mergedCps,
            approvals: syncedApprovals,
            approval: syncedApprovals,
          };
          enforceTaskSaklekDone(nextTask, mergedApproved);
          out[existingIdx] = nextTask;
          changed = true;
        } else if (enforceTaskSaklekDone(cur, mergedApproved)) {
          changed = true;
        }
      }
    }
    return { list: out, changed };
  }

  function mergeSnapshotIntoDb(body: any): boolean {
    const rawData = body?.data && typeof body.data === "object" ? body.data : body;
    if (!rawData || typeof rawData !== "object") return false;

    let anyChanged = false;

    // 1. Sync deletion tombstones first, while protecting currently active non-tester users in db.users
    const protectedActiveIds = new Set<string>();
    const protectedActiveEmails = new Set<string>();
    if (db.session_user_id && !PURGED_TESTER_USER_IDS.has(String(db.session_user_id).trim())) {
      protectedActiveIds.add(String(db.session_user_id).trim());
    }
    for (const u of Array.isArray(db.users) ? db.users : []) {
      if (u && !u.is_bot && u.status === "active" && !isPurgedTesterAccount(u.user_id, u.email)) {
        if (u.user_id) protectedActiveIds.add(String(u.user_id).trim());
        if (u.email) protectedActiveEmails.add(String(u.email).toLowerCase().trim());
      }
    }

    const prevDelIds = Array.isArray(db.deleted_user_ids) ? db.deleted_user_ids : [];
    const nextDelIds = Array.isArray(rawData.deleted_user_ids) ? rawData.deleted_user_ids : [];
    db.deleted_user_ids = Array.from(
      new Set(
        [...prevDelIds, ...nextDelIds, ...Array.from(PURGED_TESTER_USER_IDS)]
          .map((id: any) => String(id || "").trim())
          .filter((id: string) => Boolean(id) && (PURGED_TESTER_USER_IDS.has(id) || !protectedActiveIds.has(id)))
      )
    );

    const prevDelEmails = Array.isArray(db.deleted_user_emails) ? db.deleted_user_emails : [];
    const nextDelEmails = Array.isArray(rawData.deleted_user_emails) ? rawData.deleted_user_emails : [];
    db.deleted_user_emails = Array.from(
      new Set(
        [...prevDelEmails, ...nextDelEmails, ...Array.from(PURGED_TESTER_USER_EMAILS)]
          .map((e: any) => String(e || "").toLowerCase().trim())
          .filter((e: string) => Boolean(e) && (PURGED_TESTER_USER_EMAILS.has(e) || !protectedActiveEmails.has(e)))
      )
    );

    const prevDelMktIds = Array.isArray(db.deleted_marketplace_listing_ids) ? db.deleted_marketplace_listing_ids : [];
    const nextDelMktIds = Array.isArray(rawData.deleted_marketplace_listing_ids) ? rawData.deleted_marketplace_listing_ids : [];
    db.deleted_marketplace_listing_ids = Array.from(new Set([...prevDelMktIds, ...nextDelMktIds].filter(Boolean)));

    const prevDelTaskIds = Array.isArray(db.deleted_task_ids) ? db.deleted_task_ids : [];
    const nextDelTaskIds = Array.isArray(rawData.deleted_task_ids) ? rawData.deleted_task_ids : [];
    db.deleted_task_ids = Array.from(
      new Set([...prevDelTaskIds, ...nextDelTaskIds].map((id: any) => String(id || "").trim()).filter(Boolean))
    );

    const prevDelEntityIds = [
      ...(Array.isArray(db.deleted_entity_ids) ? db.deleted_entity_ids : []),
      ...(Array.isArray(db.deleted_note_ids) ? db.deleted_note_ids : []),
      ...(Array.isArray(db.deleted_meeting_ids) ? db.deleted_meeting_ids : []),
      ...(Array.isArray(db.deleted_gcal_ids) ? db.deleted_gcal_ids : []),
    ];
    const nextDelEntityIds = [
      ...(Array.isArray(rawData.deleted_entity_ids) ? rawData.deleted_entity_ids : []),
      ...(Array.isArray(rawData.deleted_note_ids) ? rawData.deleted_note_ids : []),
      ...(Array.isArray(rawData.deleted_meeting_ids) ? rawData.deleted_meeting_ids : []),
      ...(Array.isArray(rawData.deleted_gcal_ids) ? rawData.deleted_gcal_ids : []),
    ];
    const mergedDelEntityIds = Array.from(
      new Set([...prevDelEntityIds, ...nextDelEntityIds].map((id: any) => String(id || "").trim()).filter(Boolean))
    );
    if (mergedDelEntityIds.length !== (Array.isArray(db.deleted_entity_ids) ? db.deleted_entity_ids.length : 0)) {
      anyChanged = true;
    }
    db.deleted_entity_ids = mergedDelEntityIds;
    db.deleted_note_ids = Array.from(
      new Set([
        ...(Array.isArray(db.deleted_note_ids) ? db.deleted_note_ids : []),
        ...(Array.isArray(rawData.deleted_note_ids) ? rawData.deleted_note_ids : []),
      ].map((id: any) => String(id || "").trim()).filter(Boolean))
    );
    db.deleted_meeting_ids = Array.from(
      new Set([
        ...(Array.isArray(db.deleted_meeting_ids) ? db.deleted_meeting_ids : []),
        ...(Array.isArray(rawData.deleted_meeting_ids) ? rawData.deleted_meeting_ids : []),
      ].map((id: any) => String(id || "").trim()).filter(Boolean))
    );
    db.deleted_gcal_ids = Array.from(
      new Set([
        ...(Array.isArray(db.deleted_gcal_ids) ? db.deleted_gcal_ids : []),
        ...(Array.isArray(rawData.deleted_gcal_ids) ? rawData.deleted_gcal_ids : []),
      ].map((id: any) => String(id || "").trim()).filter(Boolean))
    );
    const delEntitySet = new Set<string>(db.deleted_entity_ids);
    const isItemDeleted = (item: any) => {
      if (!item || typeof item !== "object") return false;
      const itemId = String(item.id || item.note_id || item.board_id || item.post_id || item.task_id || "").trim();
      const gcalId = String(item.gcal_event_id || item.gcal_id || "").trim();
      return Boolean((itemId && delEntitySet.has(itemId)) || (gcalId && delEntitySet.has(gcalId)));
    };

    if ((db.deleted_task_ids.length > 0 || delEntitySet.size > 0) && Array.isArray(db.tasks)) {
      const delSet = new Set<string>([...db.deleted_task_ids, ...db.deleted_entity_ids]);
      const beforeTaskLen = db.tasks.length;
      db.tasks = db.tasks.filter((t: any) => t && !delSet.has(String(t.id || t.task_id || "").trim()));
      if (db.tasks.length !== beforeTaskLen) anyChanged = true;
    }

    // 2. Users
    if (Array.isArray(rawData.users) && rawData.users.length > 0) {
      const beforeCount = (db.users || []).length;
      mergeKnownAccountsIntoDb(rawData.users, undefined, { allowCreateUsers: Boolean(serverBootedFreshSeed) });
      if (deduplicateAndSanitizeUsersInDb() || (db.users || []).length !== beforeCount) anyChanged = true;
    }

    // 3. Tasks
    if (Array.isArray(rawData.tasks) && rawData.tasks.length > 0) {
      const { list, changed } = mergeTasksNonDestructive(
        db.tasks || [],
        rawData.tasks.filter((t: any) => !isItemDeleted(t))
      );
      if (changed) {
        db.tasks = list;
        anyChanged = true;
      }
    }

    // 4. Boards (also union member_ids and invited_member_ids)
    if (Array.isArray(rawData.boards) && rawData.boards.length > 0) {
      const incomingBoards = rawData.boards.filter((b: any) => !isItemDeleted(b));
      const { list, changed } = mergeArrayById(db.boards || [], incomingBoards, "id");
      for (const incB of incomingBoards) {
        if (!incB?.id) continue;
        const target = list.find((b: any) => b && b.id === incB.id);
        if (target) {
          const m1 = Array.isArray(target.member_ids) ? target.member_ids : [];
          const m2 = Array.isArray(incB.member_ids) ? incB.member_ids : [];
          target.member_ids = Array.from(new Set([...m1, ...m2].filter(Boolean)));
          const inv1 = Array.isArray(target.invited_member_ids) ? target.invited_member_ids : [];
          const inv2 = Array.isArray(incB.invited_member_ids) ? incB.invited_member_ids : [];
          target.invited_member_ids = Array.from(new Set([...inv1, ...inv2].filter(Boolean)));
        }
      }
      const filteredBoards = list.filter((b: any) => !isItemDeleted(b));
      if (filteredBoards.length !== (db.boards || []).length || changed) anyChanged = true;
      db.boards = filteredBoards;
    } else if (Array.isArray(db.boards) && delEntitySet.size > 0) {
      const beforeLen = db.boards.length;
      db.boards = db.boards.filter((b: any) => !isItemDeleted(b));
      if (db.boards.length !== beforeLen) anyChanged = true;
    }

    // 5. Standard ID-based collections
    const idCollections = [
      "labels",
      "projects",
      "conversations",
      "groups",
      "messages",
      "posts",
      "org_units",
      "activity",
      "reminders",
      "polls",
      "task_automations",
      "invitations",
      "drive_shortcuts",
      "access_requests",
      "meetings",
      "circle_notes",
      "employee_archives",
      "hr_candidates",
      "hr_offerings",
      "hr_leave_records",
      "hr_contract_reminders",
      "notifications",
      "marketplace_listings",
      "marketplace_orders",
      "marketplace_reviews",
      "marketplace_vouchers",
    ];
    for (const key of idCollections) {
      if (Array.isArray(rawData[key]) && rawData[key].length > 0) {
        const cleanIncoming = rawData[key].filter((item: any) => !isItemDeleted(item));
        const { list, changed } = mergeArrayById(db[key] || [], cleanIncoming, "id");
        const filteredList = list.filter((item: any) => {
          if (isItemDeleted(item)) return false;
          if (key === "invitations" && item?.used) {
            const invEmail = String(item.email || "").toLowerCase().trim();
            if (invEmail && isUserExplicitlyDeleted(undefined, invEmail)) return false;
          }
          return true;
        });
        if (changed || filteredList.length !== (db[key] || []).length) {
          if (key === "messages") {
            filteredList.sort(
              (a: any, b: any) =>
                new Date(a?.created_at || 0).getTime() - new Date(b?.created_at || 0).getTime()
            );
          }
          db[key] = filteredList;
          anyChanged = true;
        }
      } else if (Array.isArray(db[key]) && delEntitySet.size > 0) {
        const beforeLen = db[key].length;
        db[key] = db[key].filter((item: any) => !isItemDeleted(item));
        if (db[key].length !== beforeLen) anyChanged = true;
      }
    }
    if (Array.isArray(db.deleted_marketplace_listing_ids) && db.deleted_marketplace_listing_ids.length > 0 && Array.isArray(db.marketplace_listings)) {
      const delSet = new Set<string>(db.deleted_marketplace_listing_ids.map((id: any) => String(id)));
      const beforeLen = db.marketplace_listings.length;
      db.marketplace_listings = db.marketplace_listings.filter((l: any) => l && !delSet.has(String(l.id)));
      if (db.marketplace_listings.length !== beforeLen) anyChanged = true;
    }

    // 6. Workspace config & shared checkpoint templates
    const prevDelTplIds = [
      ...(Array.isArray(db.deleted_checkpoint_template_ids) ? db.deleted_checkpoint_template_ids : []),
      ...(Array.isArray(db.workspace?.deleted_checkpoint_template_ids)
        ? db.workspace.deleted_checkpoint_template_ids
        : []),
    ];
    const nextDelTplIds = [
      ...(Array.isArray(rawData.deleted_checkpoint_template_ids) ? rawData.deleted_checkpoint_template_ids : []),
      ...(Array.isArray(rawData.workspace?.deleted_checkpoint_template_ids)
        ? rawData.workspace.deleted_checkpoint_template_ids
        : []),
    ];
    const mergedDelTplIds = Array.from(
      new Set([...prevDelTplIds, ...nextDelTplIds].map((id: any) => String(id || "").trim()).filter(Boolean))
    );
    if (mergedDelTplIds.length !== prevDelTplIds.length) anyChanged = true;
    db.deleted_checkpoint_template_ids = mergedDelTplIds;
    db.workspace = db.workspace || {};
    db.workspace.deleted_checkpoint_template_ids = mergedDelTplIds;
    const delTplSet = new Set<string>(mergedDelTplIds);

    if (rawData.workspace && typeof rawData.workspace === "object") {
      if (rawData.workspace.checkpoint_templates_initialized) {
        db.workspace.checkpoint_templates_initialized = true;
      }
      if (Array.isArray(rawData.workspace.checkpoint_templates) && rawData.workspace.checkpoint_templates.length > 0) {
        const { list, changed: tplChanged } = mergeArrayById(
          db.workspace.checkpoint_templates || [],
          rawData.workspace.checkpoint_templates,
          "id"
        );
        db.workspace.checkpoint_templates = list.filter(
          (t: any) => t && t.id && !delTplSet.has(String(t.id).trim())
        );
        if (tplChanged) anyChanged = true;
      }
      const maxTaskNum = (db.tasks || []).reduce((mx: number, t: any) => {
        const n = Number(t?.number || String(t?.number_str || "").replace(/\D+/g, "") || 0);
        return n > mx ? n : mx;
      }, Number(db.workspace.next_task_number || 0));
      if (maxTaskNum >= Number(db.workspace.next_task_number || 1)) {
        db.workspace.next_task_number = maxTaskNum + 1;
      }
    }
    ensureWorkspaceCheckpointTemplates();

    // 7. Prefs & Files
    if (rawData.prefs && typeof rawData.prefs === "object") {
      db.prefs = { ...(rawData.prefs || {}), ...(db.prefs || {}) };
    }
    if (rawData.files && typeof rawData.files === "object") {
      db.files = { ...(rawData.files || {}), ...(db.files || {}) };
    }

    const uploadedBase64 = body?.uploaded_files_base64 || rawData.uploaded_files_base64;
    if (uploadedBase64 && typeof uploadedBase64 === "object") {
      try {
        if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
        for (const [rawName, b64] of Object.entries(uploadedBase64)) {
          if (typeof b64 !== "string" || !rawName) continue;
          const safeName = path.basename(rawName);
          if (!safeName || safeName.startsWith(".")) continue;
          const dest = path.join(UPLOADS_DIR, safeName);
          if (!fs.existsSync(dest)) {
            fs.writeFileSync(dest, Buffer.from(b64, "base64"));
            anyChanged = true;
          }
        }
        void syncUploadedFilesMapToPostgres(uploadedBase64 as Record<string, string>, db.files || {});
        clearMissingFileCacheRef?.();
        if (typeof warmAvatarFilesInRamRef === "function") {
          void warmAvatarFilesInRamRef();
        }
      } catch {}
    }

    if (normalizeDbTasksSaklek(true)) {
      anyChanged = true;
    }

    if (anyChanged) {
      const incomingRev = Number(rawData.revision ?? body?.revision ?? 0);
      if (Number.isFinite(incomingRev) && incomingRev > Number(db.revision || 0)) {
        db.revision = incomingRev;
      }
      migrateSecurityAtRest();
      sanitizeConversationsAndMessages();
      saveDbToFile(true);
      broadcast({ type: "users:changed" });
      broadcast({ type: "tasks:changed" });
      broadcast({ type: "posts:changed" });
      broadcast({ type: "notes:changed" });
      broadcast({ type: "conversations:changed" });
      broadcast({ type: "groups:changed" });
      broadcast({ type: "workspace:changed" });
      broadcast({ type: "workspace:updated", data: db.workspace });
    }

    return anyChanged;
  }

  app.get("/api/workspace/persistence-status", (_req, res) => {
    const summary = buildBackupSummary();
    const isFreshSeedState = Boolean(serverBootedFreshSeed && isDatabaseInEmptySeedState());

    const userEmails = (db.users || [])
      .filter((u: any) => u && !u.is_bot && u.role !== "assistant")
      .map((u: any) => String(u.email || "").toLowerCase().trim())
      .filter(Boolean);

    const taskIds = (db.tasks || []).map((t: any) => t?.id || t?.task_id).filter(Boolean);
    const boardIds = (db.boards || []).map((b: any) => b?.id || b?.board_id).filter(Boolean);
    const postIds = (db.posts || []).map((p: any) => p?.id || p?.post_id).filter(Boolean);
    const noteIds = (db.circle_notes || []).map((n: any) => n?.id || n?.note_id).filter(Boolean);
    const messageIds = (db.messages || []).map((m: any) => m?.id).filter(Boolean);
    const conversationIds = (db.conversations || []).map((c: any) => c?.id).filter(Boolean);
    const groupIds = (db.groups || []).map((g: any) => g?.id).filter(Boolean);
    const meetingIds = (db.meetings || []).map((m: any) => m?.id).filter(Boolean);
    const projectIds = (db.projects || []).map((p: any) => p?.id).filter(Boolean);
    const templateIds = (db.workspace?.checkpoint_templates || []).map((t: any) => t?.id).filter(Boolean);

    res.json({
      booted_fresh_seed: isFreshSeedState,
      revision: isDatabaseInEmptySeedState() ? 0 : Number(db.revision || 0),
      last_mutated_at: db.last_mutated_at || null,
      user_emails: userEmails,
      task_ids: taskIds,
      board_ids: boardIds,
      post_ids: postIds,
      note_ids: noteIds,
      message_ids: messageIds,
      conversation_ids: conversationIds,
      group_ids: groupIds,
      meeting_ids: meetingIds,
      project_ids: projectIds,
      template_ids: templateIds,
      deleted_user_ids: Array.isArray(db.deleted_user_ids) ? db.deleted_user_ids : [],
      deleted_user_emails: Array.isArray(db.deleted_user_emails) ? db.deleted_user_emails : [],
      deleted_task_ids: Array.isArray(db.deleted_task_ids) ? db.deleted_task_ids : [],
      deleted_checkpoint_template_ids: Array.isArray(db.deleted_checkpoint_template_ids)
        ? db.deleted_checkpoint_template_ids
        : [],
      deleted_entity_ids: Array.isArray(db.deleted_entity_ids) ? db.deleted_entity_ids : [],
      deleted_note_ids: Array.isArray(db.deleted_note_ids) ? db.deleted_note_ids : [],
      deleted_meeting_ids: Array.isArray(db.deleted_meeting_ids) ? db.deleted_meeting_ids : [],
      firestore_quota_paused_until:
        Number(db.workspace?.firestore_quota_paused_until || 0) > Date.now()
          ? Number(db.workspace.firestore_quota_paused_until)
          : 0,
      counts: {
        users: summary.users,
        tasks: summary.tasks,
        conversations: summary.conversations,
        messages: summary.messages,
        posts: summary.posts,
        notes: summary.circle_notes,
      },
    });
  });

  app.post("/api/workspace/firestore-quota-pause", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser) {
      return res.status(401).json({ detail: "Autentikasi diperlukan." });
    }
    const rawUntil = Number(req.body?.paused_until || 0);
    const maxUntil = Date.now() + 36 * 60 * 60 * 1000;
    if (!Number.isFinite(rawUntil) || rawUntil <= Date.now()) {
      return res.status(400).json({ detail: "Timestamp paused_until tidak valid." });
    }
    const clampedUntil = Math.min(rawUntil, maxUntil);
    if (!db.workspace) db.workspace = {};
    const prev = Number(db.workspace.firestore_quota_paused_until || 0);
    if (clampedUntil > prev) {
      db.workspace.firestore_quota_paused_until = clampedUntil;
      saveDbToFile(true);
    }
    res.json({ ok: true, firestore_quota_paused_until: Number(db.workspace.firestore_quota_paused_until || clampedUntil) });
  });

  app.get("/api/workspace/persistent-snapshot", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser) {
      return res.status(401).json({ detail: "Autentikasi diperlukan." });
    }
    const includeFiles = req.query.include_files === "1" || req.query.include_files === "true";
    const payload = buildFullBackupPayload(
      {
        user_id: reqUser.user_id,
        name: reqUser.name,
        email: reqUser.email,
      },
      { includeFiles }
    );
    if (db.auto_backup_config && payload.data) {
      payload.data.auto_backup_config = JSON.parse(JSON.stringify(db.auto_backup_config));
    }
    const snapshot_sig = signSnapshotPayload(payload);
    res.json({
      revision: Number(db.revision || 1),
      last_mutated_at: db.last_mutated_at || new Date().toISOString(),
      snapshot: payload,
      snapshot_sig,
    });
  });

  app.post("/api/workspace/auto-hydrate", async (req, res) => {
    const { snapshot, snapshot_sig, revision: clientRevision } = req.body || {};

    if (!snapshot || typeof snapshot !== "object") {
      return res.json({
        restored: true,
        revision: Number(db.revision || 1),
        summary: buildBackupSummary(),
      });
    }

    const reqUser = getReqUser(req);
    const preAuthUserId = reqUser?.user_id ? String(reqUser.user_id) : null;
    const preAuthEmail = reqUser?.email ? String(reqUser.email).toLowerCase().trim() : null;
    const preTokenVersion = reqUser ? Number(reqUser.token_version || 1) : null;
    const preUserSnapshot = reqUser ? JSON.parse(JSON.stringify(reqUser)) : null;
    if (preAuthUserId || preAuthEmail) {
      unmarkUserDeleted(preAuthUserId || undefined, preAuthEmail || undefined);
    }
    const isAdmin = Boolean(reqUser && ["super_admin", "workspace_admin"].includes(reqUser.role));
    const isSignedSnapshot = verifySnapshotSignature(snapshot, snapshot_sig);

    const summary = buildBackupSummary();
    const currentServerRev = Number(db.revision || 0);
    const isFreshSeedState =
      serverBootedFreshSeed &&
      currentServerRev === 0 &&
      summary.tasks === 0 &&
      summary.messages <= 3 &&
      summary.posts <= 1 &&
      summary.users <= 2;

    const rawSnapData = snapshot.data && typeof snapshot.data === "object" ? snapshot.data : snapshot;
    if ((isFreshSeedState || (isAdmin && isSignedSnapshot)) && Array.isArray(rawSnapData?.users)) {
      mergeKnownAccountsIntoDb(rawSnapData.users, undefined, { allowCreateUsers: true });
    }

    const incomingRev = Number(clientRevision ?? snapshot.revision ?? rawSnapData?.revision ?? 0);
    const shouldOverwriteWholeDb =
      isFreshSeedState || (isAdmin && isSignedSnapshot && incomingRev > currentServerRev);

    if (shouldOverwriteWholeDb) {
      // Preserve any existing items before applying snapshot, then merge back so nothing is lost
      const prevCopy = JSON.parse(
        JSON.stringify({
          users: db.users || [],
          tasks: db.tasks || [],
          boards: db.boards || [],
          projects: db.projects || [],
          conversations: db.conversations || [],
          groups: db.groups || [],
          messages: db.messages || [],
          posts: db.posts || [],
          circle_notes: db.circle_notes || [],
          meetings: db.meetings || [],
        })
      );
      applySnapshotToDb(snapshot);
      mergeSnapshotIntoDb({ data: prevCopy });
    } else {
      mergeSnapshotIntoDb(snapshot);
    }

    if (preAuthUserId || preAuthEmail) {
      unmarkUserDeleted(preAuthUserId || undefined, preAuthEmail || undefined);
      if (Array.isArray(db.users)) {
        let callerUser = db.users.find(
          (u: any) =>
            u &&
            ((preAuthUserId && String(u.user_id) === preAuthUserId) ||
              (preAuthEmail && String(u.email || "").toLowerCase().trim() === preAuthEmail))
        );
        if (!callerUser && preUserSnapshot) {
          db.users.push(preUserSnapshot);
          callerUser = preUserSnapshot;
        }
        if (callerUser) {
          if (preAuthUserId) callerUser.user_id = preAuthUserId;
          if (preTokenVersion !== null) callerUser.token_version = preTokenVersion;
        }
      }
    }
    deduplicateAndSanitizeUsersInDb();

    serverBootedFreshSeed = false;
    await enqueuePostgresSave({ allowEmptyOverwrite: false });

    res.json({
      restored: true,
      revision: Number(db.revision || 1),
      summary: buildBackupSummary(),
    });
  });

  // Self-healing session recovery endpoint for seamless survival across container restarts (requires valid signed token)
  app.post("/api/auth/session-recover", (req, res) => {
    const { token: bodyToken, user, known_accounts } = req.body || {};
    const candidateToken = (typeof bodyToken === "string" && bodyToken.trim()) || extractAuthToken(req);
    const tokenPayload = verifySessionToken(candidateToken, MASTER_KEY);
    if (!tokenPayload?.uid) {
      return res.status(401).json({ detail: "Token sesi tidak valid atau sudah kedaluwarsa." });
    }

    const headerProfile = decodeUserProfileHeader(req);
    const knownMatch = Array.isArray(known_accounts)
      ? known_accounts.find((a: any) => a && a.user_id === tokenPayload.uid && a.email)
      : null;
    const candidateEmail = String(
      tokenPayload.email ||
        (user?.user_id === tokenPayload.uid && user?.email) ||
        knownMatch?.email ||
        (headerProfile?.user_id === tokenPayload.uid && headerProfile?.email) ||
        user?.email ||
        headerProfile?.email ||
        ""
    )
      .toLowerCase()
      .trim();

    if (isUserExplicitlyDeleted(tokenPayload.uid, candidateEmail)) {
      return res.status(401).json({
        revoked: true,
        was_removed: true,
        detail: "Akun Anda telah dihapus oleh Administrator. Silakan daftar dan isi data ulang untuk masuk kembali."
      });
    }

    let reqUser = (db.users || []).find(
      (u: any) =>
        u &&
        (u.user_id === tokenPayload.uid ||
          (candidateEmail && String(u.email || "").toLowerCase().trim() === candidateEmail))
    );
    if (!reqUser && serverBootedFreshSeed && Array.isArray(known_accounts) && known_accounts.length > 0) {
      const matchingKnown = known_accounts.filter(
        (a: any) =>
          a &&
          (a.user_id === tokenPayload.uid ||
            (candidateEmail && String(a.email || "").toLowerCase().trim() === candidateEmail))
      );
      if (matchingKnown.length > 0) {
        mergeKnownAccountsIntoDb(matchingKnown, tokenPayload.uid, { allowCreateUsers: true });
        reqUser = (db.users || []).find(
          (u: any) =>
            u &&
            (u.user_id === tokenPayload.uid ||
              (candidateEmail && String(u.email || "").toLowerCase().trim() === candidateEmail))
        );
      }
    }

    if (!reqUser || reqUser.is_bot) {
      return res.status(401).json({ detail: "Sesi tidak dapat dipulihkan." });
    }
    if (reqUser.status === "inactive" || reqUser.status === "rejected") {
      return res.status(401).json({ revoked: true, detail: "Akun telah dinonaktifkan." });
    }
    if (reqUser.status === "pending") {
      return res.status(403).json({
        status: "pending",
        revoked: true,
        detail: "Akun Anda masih menunggu approval Super Admin."
      });
    }
    const tokenTv = Number(tokenPayload.tv || 1);
    if (typeof reqUser.token_version !== "number" || reqUser.token_version < 1) {
      reqUser.token_version = tokenTv;
    }

    setUserOnlineStatus(reqUser.user_id, true);
    syncUserDivisionAndGroupMembership(reqUser);
    const freshToken = issueUserSession(req, res, reqUser);
    saveDbToFile(true);

    res.json({
      recovered: true,
      token: freshToken,
      user: sanitizeUser(reqUser),
      account_vault_entry: buildAccountVaultEntry(reqUser),
      workspace: db.workspace,
      prefs: db.prefs[reqUser.user_id] || { theme_mode: "light" },
    });
  });

  app.get("/api/auth/me", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser) {
      const token = extractAuthToken(req);
      const tokenPayload = verifySessionToken(token, MASTER_KEY);
      const headerProfile = decodeUserProfileHeader(req);
      const candUid = tokenPayload?.uid || headerProfile?.user_id;
      const candEmail = tokenPayload?.email || headerProfile?.email;
      const wasRemoved = Boolean(
        (candUid || candEmail) && isUserExplicitlyDeleted(candUid, candEmail)
      );
      return res.status(401).json({
        error: "Not authenticated",
        ...(wasRemoved ? { was_removed: true, revoked: true } : {}),
      });
    }
    const latestUser = db.users.find((u: any) => u.user_id === reqUser.user_id) || reqUser;
    setUserOnlineStatus(latestUser.user_id, true);
    syncUserDivisionAndGroupMembership(latestUser);
    const activeToken = extractAuthToken(req) || issueUserSession(req, res, latestUser);
    res.json({
      token: activeToken,
      user: sanitizeUser(latestUser),
      account_vault_entry: buildAccountVaultEntry(latestUser),
      workspace: db.workspace,
      prefs: db.prefs[latestUser.user_id] || { theme_mode: "light" },
      users: sanitizeUsersList(db.users),
      labels: db.labels,
      org_units: db.org_units || [],
      drive_shortcuts: db.drive_shortcuts || []
    });
  });

  const BLOCKED_FAKE_DOMAINS = new Set([
    "mailinator.com",
    "tempmail.com",
    "temp-mail.org",
    "10minutemail.com",
    "guerrillamail.com",
    "yopmail.com",
    "trashmail.com",
    "fakeinbox.com",
    "sharklasers.com",
    "getnada.com",
    "maildrop.cc",
    "dispostable.com",
    "example.com",
    "test.com",
    "testing.com",
    "invalid.com",
    "fake.com",
    "palsu.com",
    "ngawur.com",
    "dummy.com",
    "asdf.com",
    "qwerty.com",
    "localhost"
  ]);

  function validateWorkspaceEmail(rawEmail: string): { ok: boolean; email: string; domain: string; detail?: string } {
    const clean = String(rawEmail || "").toLowerCase().trim();
    if (!clean) {
      return { ok: false, email: "", domain: "", detail: "Alamat email wajib diisi." };
    }
    // Allow internal seeded demo accounts (@asliri.local)
    if (clean.endsWith("@asliri.local")) {
      return { ok: true, email: clean, domain: "asliri.local" };
    }
    const emailRegex = /^[a-zA-Z0-9._%+-]+@([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,12}$/;
    if (!emailRegex.test(clean) || clean.includes("..")) {
      return {
        ok: false,
        email: clean,
        domain: "",
        detail: "Format email tidak valid. Masukkan alamat email resmi yang benar (contoh: nama@perusahaan.com)."
      };
    }
    const [localPart, domain = ""] = clean.split("@");
    if (!localPart || localPart.length < 2 || !domain || domain.length < 4) {
      return {
        ok: false,
        email: clean,
        domain,
        detail: "Alamat email tidak valid atau terlalu pendek."
      };
    }
    if (BLOCKED_FAKE_DOMAINS.has(domain)) {
      return {
        ok: false,
        email: clean,
        domain,
        detail: `Domain email "${domain}" tidak diizinkan (terdeteksi email sementara/dummy). Gunakan email kerja atau email aktif yang valid.`
      };
    }
    return { ok: true, email: clean, domain };
  }

  function getNormalizedAllowedDomains(): string[] {
    const rawDomains = db.workspace?.allowed_domains;
    const hasConfigured =
      rawDomains !== undefined &&
      rawDomains !== null &&
      (Array.isArray(rawDomains) ? rawDomains.length > 0 : String(rawDomains).trim().length > 0);
    const rawItems = hasConfigured
      ? Array.isArray(rawDomains)
        ? rawDomains
        : String(rawDomains || "").split(",")
      : ["asliri.id"];
    const normalized = rawItems
      .flatMap((d) => String(d || "").split(","))
      .map((d) => d.trim().toLowerCase().replace(/^@+/, ""))
      .filter(Boolean);
    return normalized.length > 0 ? Array.from(new Set(normalized)) : ["asliri.id"];
  }

  function isAllowedCompanyDomain(domain: string): boolean {
    if (!domain) return false;
    const target = String(domain).trim().toLowerCase().replace(/^@+/, "");
    if (!target) return false;
    return getNormalizedAllowedDomains().some((d) => d === target);
  }

  function autoApprovePendingAccessRequestsForEmail(
    cleanEmail: string,
    approvedByLabel = "Otomatis (Domain Perusahaan)"
  ): boolean {
    if (!cleanEmail || !Array.isArray(db.access_requests)) return false;
    let changed = false;
    const nowIso = new Date().toISOString();
    db.access_requests.forEach((r: any) => {
      if (
        r &&
        r.status === "pending" &&
        r.type !== "password_reset" &&
        r.type !== "delete_user" &&
        String(r.email || "").toLowerCase().trim() === cleanEmail
      ) {
        r.status = "approved";
        r.approved_by = approvedByLabel;
        r.approved_at = nowIso;
        changed = true;
      }
    });
    return changed;
  }

  // Email & Password Login (with scrypt constant-time verification, brute-force lockout & HMAC session token)
  app.post("/api/auth/login", (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ detail: "Email dan password wajib diisi." });
    }

    const emailCheck = validateWorkspaceEmail(email);
    if (!emailCheck.ok) {
      return res.status(400).json({ detail: emailCheck.detail });
    }

    const cleanEmail = emailCheck.email;
    const throttleKey = `login:${req.ip || "local"}:${cleanEmail}`;
    const throttle = getAuthThrottleStatus(throttleKey);
    if (throttle.blocked) {
      const mins = Math.max(1, Math.ceil(throttle.retryAfterSec / 60));
      return res.status(429).json({
        detail: `Terlalu banyak percobaan login gagal. Akun dikunci sementara selama ${mins} menit untuk keamanan.`
      });
    }

    const user = db.users.find((u: any) => u.email?.toLowerCase() === cleanEmail);

    if (!user) {
      if (isUserExplicitlyDeleted(undefined, cleanEmail)) {
        return res.status(401).json({
          was_removed: true,
          detail: "Akun Anda sebelumnya telah dihapus oleh Super Admin. Silakan daftar ulang dan lengkapi data profil Anda kembali."
        });
      }
      recordFailedAuthAttempt(throttleKey);
      return res.status(401).json({ detail: "Akun dengan email tersebut belum terdaftar. Silakan lakukan pendaftaran terlebih dahulu." });
    }

    if (user.password_hash || user.password) {
      const check = verifyPassword(String(password), user);
      if (!check.valid) {
        const failInfo = recordFailedAuthAttempt(throttleKey);
        if (failInfo.locked) {
          if (!Array.isArray(db.audit_logs)) db.audit_logs = [];
          db.audit_logs.unshift({
            id: `log_lock_${Date.now()}`,
            actor_id: user.user_id,
            actor_name: user.name,
            action: `keamanan: percobaan login gagal berulang pada ${cleanEmail} (lockout sementara)`,
            created_at: new Date().toISOString()
          });
          saveDbToFile();
          return res.status(429).json({
            detail: "Terlalu banyak percobaan password salah (5x). Silakan coba lagi dalam 5 menit atau gunakan Lupa Password."
          });
        }
        return res.status(401).json({
          detail: `Password yang Anda masukkan salah (sisa ${failInfo.remainingAttempts} percobaan sebelum penguncian sementara).`
        });
      }
      if (check.needsMigration) {
        user.password_hash = hashPassword(String(password));
        user.password_updated_at = new Date().toISOString();
        delete user.password;
      }
    }

    const canAutoJoinLoginDomain =
      db.workspace?.auto_join_domain !== false && isAllowedCompanyDomain(emailCheck.domain);
    if (user.status === "pending" && (canAutoJoinLoginDomain || db.workspace?.require_approval === false)) {
      user.status = "active";
      if (autoApprovePendingAccessRequestsForEmail(cleanEmail)) {
        broadcast({ type: "access_requests:changed" });
      }
      broadcast({ type: "users:changed" });
    }

    if (user.status === "pending") {
      return res.status(403).json({
        status: "pending",
        detail: "Akun Anda sedang dalam proses peninjauan & approval oleh Super Admin. Mohon tunggu approval."
      });
    }

    if (user.status === "inactive" || user.status === "rejected") {
      return res.status(403).json({
        status: "inactive",
        detail: "Akun Anda dinonaktifkan atau ditolak. Silakan hubungi Super Admin."
      });
    }

    clearAuthAttempts(throttleKey);
    setUserOnlineStatus(user.user_id, true);
    syncUserDivisionAndGroupMembership(user);
    const token = issueUserSession(req, res, user);
    saveDbToFile(true);

    res.json({
      token,
      user: sanitizeUser(user),
      account_vault_entry: buildAccountVaultEntry(user),
      workspace: db.workspace,
      prefs: db.prefs[user.user_id] || { theme_mode: "light" }
    });
  });

  // Email & Password Registration / Signup
  app.post("/api/auth/register", (req, res) => {
    const { name, email, password, department, job_title, phone, work_mode, note, avatar } = req.body || {};
    if (!email || !password || !name) {
      return res.status(400).json({ detail: "Nama lengkap, email, dan password wajib diisi." });
    }

    const emailCheck = validateWorkspaceEmail(email);
    if (!emailCheck.ok) {
      return res.status(400).json({ detail: emailCheck.detail });
    }

    const pwPolicy = validatePasswordPolicy(String(password));
    if (!pwPolicy.ok) {
      return res.status(400).json({ detail: pwPolicy.detail });
    }

    const cleanEmail = emailCheck.email;
    const wasExplicitlyDeleted = isUserExplicitlyDeleted(undefined, cleanEmail);
    const existingUser = db.users.find((u: any) => u.email?.toLowerCase() === cleanEmail);

    const invitation = (Array.isArray(db.invitations) ? db.invitations : []).find(
      (inv: any) => !inv?.used && inv.email?.toLowerCase() === cleanEmail
    );
    const canAutoJoinDomain =
      db.workspace?.auto_join_domain !== false && isAllowedCompanyDomain(emailCheck.domain);
    const autoApproveNow = Boolean(
      (invitation && !wasExplicitlyDeleted) || canAutoJoinDomain || db.workspace?.require_approval === false
    );

    if (existingUser && existingUser.status === "active") {
      return res.status(400).json({ detail: "Email ini sudah memiliki akun aktif. Silakan langsung masuk (login)." });
    }

    if (existingUser && existingUser.status === "pending" && !autoApproveNow) {
      return res.status(400).json({ detail: "Pendaftaran untuk email ini sudah diajukan dan sedang menunggu approval Super Admin." });
    }

    const reqId = `req_${Date.now()}`;
    const newUserId = existingUser ? existingUser.user_id : `user_${Date.now()}`;
    const selectedDept = String(department || "Marketing").trim();
    const cleanPhone = String(phone || "").trim();
    const cleanWorkMode = String(work_mode || "On-site").trim();
    const cleanNote = String(note || "").trim();
    const passwordHash = hashPassword(String(password));
    const nowIso = new Date().toISOString();

    if (invitation) invitation.used = true;

    let newUserObj: any = null;
    const defaultAvatar = avatar || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(name)}`;
    if (!existingUser) {
      newUserObj = {
        user_id: newUserId,
        email: cleanEmail,
        password_hash: passwordHash,
        password_updated_at: nowIso,
        token_version: 1,
        name: name.trim(),
        role: invitation?.role || "employee",
        job_title: String(job_title || "").trim() || "Staff Member",
        department: selectedDept,
        phone: cleanPhone,
        work_mode: cleanWorkMode,
        bio: cleanNote,
        join_date: nowIso.slice(0, 10),
        onboarding_completed: true,
        auth_provider: "password",
        status: autoApproveNow ? "active" : "pending",
        online: autoApproveNow,
        is_demo: false,
        can_access_hr: false,
        can_access_sales: false,
        avatar: defaultAvatar,
        picture: defaultAvatar
      };
      db.users.push(newUserObj);
    } else {
      existingUser.password_hash = passwordHash;
      existingUser.password_updated_at = nowIso;
      delete existingUser.password;
      existingUser.name = name.trim();
      if (department) existingUser.department = selectedDept;
      if (job_title) existingUser.job_title = String(job_title).trim();
      if (cleanPhone) existingUser.phone = cleanPhone;
      if (cleanWorkMode) existingUser.work_mode = cleanWorkMode;
      if (cleanNote) existingUser.bio = cleanNote;
      existingUser.onboarding_completed = true;
      existingUser.avatar = defaultAvatar;
      existingUser.picture = defaultAvatar;
      existingUser.status = autoApproveNow ? "active" : "pending";
      newUserObj = existingUser;
    }

    syncUserDivisionAndGroupMembership(newUserObj);
    unmarkUserDeleted(newUserObj.user_id, cleanEmail);

    if (autoApproveNow) {
      setUserOnlineStatus(newUserObj.user_id, true);
      ensureProfileCompletionReminder(newUserObj);
      if (autoApprovePendingAccessRequestsForEmail(cleanEmail)) {
        broadcast({ type: "access_requests:changed" });
      }
      const token = issueUserSession(req, res, newUserObj);
      saveDbToFile(true);
      broadcast({ type: "users:changed" });
      broadcast({ type: "groups:changed" });
      return res.json({
        success: true,
        status: "active",
        token,
        user: sanitizeUser(newUserObj),
        account_vault_entry: buildAccountVaultEntry(newUserObj),
        workspace: db.workspace,
        prefs: db.prefs[newUserObj.user_id] || { theme_mode: "light" },
        detail: `Pendaftaran berhasil! Email domain ${emailCheck.domain} otomatis di-approve.`
      });
    }

    const accessReq = {
      id: reqId,
      name: name.trim(),
      email: cleanEmail,
      department: newUserObj.department || selectedDept,
      job_title: String(job_title || "").trim() || "Staff Member",
      phone: cleanPhone,
      note: cleanNote || "Pendaftaran akun baru via Email & Password",
      status: "pending",
      created_at: new Date().toISOString()
    };
    db.access_requests.unshift(accessReq);

    // Notify Super Admins / Managers
    const approvers = db.users.filter((u: any) => 
      u.role === "super_admin" || 
      u.role === "workspace_admin" || 
      (u.role === "department_manager" && (!department || u.department === department || u.department === "General"))
    );
    const targetApprovers = approvers.length > 0 ? approvers : [db.users[0]];

    targetApprovers.forEach((admin: any) => {
      let conv = db.conversations.find((c: any) => 
        c.type === "dm" && 
        (c.member_ids || []).includes(CIRCLE_BOT_ID) && 
        (c.member_ids || []).includes(admin.user_id)
      );

      if (!conv) {
        conv = {
          id: `conv_circle_${admin.user_id}`,
          type: "dm",
          name: "Asli (Workspace Assistant)",
          admin_ids: [],
          members: [CIRCLE_BOT_ID, admin.user_id],
          member_ids: [CIRCLE_BOT_ID, admin.user_id],
          unread: 1,
          last_message_preview: `Pendaftaran akun baru dari ${name}`,
          last_message_at: new Date().toISOString()
        };
        db.conversations.unshift(conv);
      } else {
        conv.unread = (conv.unread || 0) + 1;
        conv.last_message_preview = `Pendaftaran akun baru dari ${name}`;
        conv.last_message_at = new Date().toISOString();
      }

      const msg = {
        id: `msg_req_${reqId}_${admin.user_id}`,
        conversation_id: conv.id,
        sender_id: CIRCLE_BOT_ID,
        user_id: CIRCLE_BOT_ID,
        text: `Halo ${admin.name.split(' ')[0]}! Ada pendaftaran akun baru (${cleanEmail}) untuk divisi ${newUserObj.department || selectedDept}. Silakan tinjau card approval di bawah ini:`,
        type: "access_request_card",
        access_request: accessReq,
        created_at: new Date().toISOString()
      };
      db.messages.push(msg);
      broadcast({ type: "message:new", data: msg });

      createNotification({
        user_id: admin.user_id,
        title: "Pendaftaran Akun Baru",
        body: `${name} (${cleanEmail}) mendaftar akun baru di divisi ${newUserObj.department || selectedDept} dan menunggu approval Super Admin`,
        type: "access_request",
        category: "system",
        access_request: accessReq
      });
    });

    saveDbToFile(true);
    broadcast({ type: "access_requests:changed" });
    broadcast({ type: "conversations:changed" });
    broadcast({ type: "groups:changed" });

    res.json({
      success: true,
      status: "pending",
      user: sanitizeUser(newUserObj),
      account_vault_entry: buildAccountVaultEntry(newUserObj),
      detail: "Pendaftaran berhasil! Akun Anda sedang dalam proses peninjauan & approval oleh Super Admin."
    });
  });

  app.post("/api/auth/google", async (req, res) => {
    const {
      email,
      name,
      picture,
      avatar,
      department,
      job_title,
      phone,
      work_mode,
      note,
      password,
      mode,
      idToken,
      check_only,
      profile_submitted
    } = req.body || {};
    const verifiedFirebase = idToken ? await verifyFirebaseIdTokenSafe(idToken) : null;
    const resolvedEmail = verifiedFirebase?.email || email;
    const resolvedName = name || verifiedFirebase?.name;
    const resolvedPicture = avatar || picture || verifiedFirebase?.picture;
    if (!resolvedEmail) return res.status(400).json({ detail: "Email wajib diisi" });

    const emailCheck = validateWorkspaceEmail(resolvedEmail);
    if (!emailCheck.ok) {
      return res.status(400).json({ detail: emailCheck.detail });
    }

    const cleanEmail = emailCheck.email;
    const wasExplicitlyDeleted = isUserExplicitlyDeleted(undefined, cleanEmail);
    // Keep deleted tombstones intact during lookup so a user removed by Super Admin is NEVER resurrected from browser known_accounts cache and MUST complete onboarding again.
    let user = db.users.find((u: any) => u.email?.toLowerCase() === cleanEmail);
    if (user && verifiedFirebase?.uid && !user.firebase_uid) {
      user.firebase_uid = verifiedFirebase.uid;
    }

    // Super admin default email whitelist (hanya @asliri.id dan root lokal)
    const isSuperAdminEmail =
      cleanEmail === "admin@asliri.local" ||
      cleanEmail === "saeful@asliri.id" ||
      cleanEmail === "saeful.rohman@asliri.id";

    // Check if email has an UNUSED invitation from Admin or belongs to @asliri.id / allowed company domain
    const invitation = (Array.isArray(db.invitations) ? db.invitations : []).find(
      (inv: any) => !inv?.used && inv.email?.toLowerCase() === cleanEmail
    );
    const isAsliDomain = emailCheck.domain === "asliri.id";
    const canAutoJoinDomain =
      isAsliDomain || (db.workspace?.auto_join_domain !== false && isAllowedCompanyDomain(emailCheck.domain));
    const isAutoApproveEligible = Boolean(
      isSuperAdminEmail || invitation || canAutoJoinDomain
    );

    const makeCleanUserSlug = (nameStr: string, emailStr: string) => {
      const raw = (nameStr || emailStr.split("@")[0] || "member")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 24) || "member";
      let candidate = `user_${raw}`;
      let suffix = 2;
      while (db.users.some((u: any) => u?.user_id === candidate)) {
        candidate = `user_${raw}_${suffix++}`;
      }
      return candidate;
    };

    if (user && !wasExplicitlyDeleted && (user.status === "inactive" || user.status === "rejected")) {
      return res.status(403).json({
        status: "inactive",
        detail: "Akun Anda dinonaktifkan atau ditolak. Silakan hubungi Workspace Administrator."
      });
    }

    const hasExistingProfileData = Boolean(
      user &&
        !wasExplicitlyDeleted &&
        String(user.name || "").trim() &&
        String(user.department || "").trim() &&
        (user.status === "active" ||
          user.status === "pending" ||
          user.auth_provider === "google" ||
          Boolean(user.password_hash))
    );
    const hasCompletedOnboarding = Boolean(
      user &&
        !wasExplicitlyDeleted &&
        user.onboarding_completed !== false &&
        (user.onboarding_completed === true ||
          user.onboarded === true ||
          user.status === "active" ||
          hasExistingProfileData)
    );

    if (user && !wasExplicitlyDeleted && user.status === "pending" && hasCompletedOnboarding && !isAutoApproveEligible) {
      return res.status(403).json({
        status: "pending",
        detail: "Permintaan akses untuk akun Anda sedang ditinjau oleh Super Admin / Manajer Divisi. Anda dapat masuk setelah di-approve.",
        email: cleanEmail,
        name: user.name
      });
    }

    const needsOnboarding = !user || wasExplicitlyDeleted || !hasCompletedOnboarding;

    if (needsOnboarding && (check_only === true || profile_submitted !== true)) {
      const existingTitle = wasExplicitlyDeleted ? "" : String(user?.job_title || "").trim();
      const sanitizeExistingTitle = ["Staff Member", "Anggota Tim", "Workspace Administrator"].includes(existingTitle)
        ? ""
        : existingTitle;
      const existingName = wasExplicitlyDeleted ? "" : String(user?.name || "").trim();
      const sanitizeExistingName = existingName && existingName !== "Super Admin" ? existingName : "";
      return res.json({
        status: "needs_onboarding",
        requires_profile_data: true,
        was_removed: wasExplicitlyDeleted,
        existing_user: Boolean(user && !wasExplicitlyDeleted),
        auto_approve_eligible: isAutoApproveEligible,
        google_profile: {
          email: cleanEmail,
          name: sanitizeExistingName || String(resolvedName || "").trim(),
          picture: (wasExplicitlyDeleted ? resolvedPicture : user?.avatar || resolvedPicture) || "",
          department: wasExplicitlyDeleted ? "" : (user?.department || ""),
          job_title: sanitizeExistingTitle,
          phone: wasExplicitlyDeleted ? "" : (user?.phone || ""),
          work_mode: wasExplicitlyDeleted ? "On-site" : (user?.work_mode || "On-site"),
          bio: wasExplicitlyDeleted ? "" : (user?.bio || "")
        }
      });
    }

    if (needsOnboarding && profile_submitted === true) {
      const cleanName = String(resolvedName || "").trim();
      const cleanDept = String(department || "").trim();
      const cleanTitle = String(job_title || "").trim();
      const cleanPhone = String(phone || "").trim();
      const cleanWorkMode = String(work_mode || "On-site").trim() || "On-site";
      const cleanNote = String(note || "").trim();

      if (!cleanName || !cleanDept || !cleanTitle || !cleanPhone) {
        return res.status(400).json({
          detail: "Nama lengkap, divisi, jabatan/posisi, dan nomor telepon wajib diisi terlebih dahulu."
        });
      }

      let optionalPasswordHash: string | undefined;
      if (password && String(password).trim().length > 0) {
        const pwPolicy = validatePasswordPolicy(String(password));
        if (!pwPolicy.ok) {
          return res.status(400).json({ detail: pwPolicy.detail });
        }
        optionalPasswordHash = hashPassword(String(password));
      }

      const nowIso = new Date().toISOString();
      const avatarUrl = resolvedPicture || `https://api.dicebear.com/7.x/pixel-art/svg?seed=${encodeURIComponent(cleanName)}`;

      if (!user) {
        if (isAutoApproveEligible) {
          const activeSlug = roomAls.getStore()?.slug || DEFAULT_ROOM_SLUG;
          const qCheck = saas.checkRoomMemberQuota(activeSlug);
          if (qCheck.exceeded) {
            return res.status(402).json({
              code: "QUOTA_EXCEEDED",
              detail: `Kuota anggota paket ${qCheck.plan.name} (maks. ${qCheck.max} anggota) sudah penuh (${qCheck.current}/${qCheck.max}). Hubungi Admin untuk upgrade paket di Pengaturan -> Langganan & Kuota.`,
              quota: qCheck,
            });
          }
        }
        const newUserId = isSuperAdminEmail ? "user_superadmin_google" : makeCleanUserSlug(cleanName, cleanEmail);
        user = {
          user_id: newUserId,
          firebase_uid: verifiedFirebase?.uid || undefined,
          email: cleanEmail,
          name: cleanName,
          role: isSuperAdminEmail ? "super_admin" : (invitation?.role || "employee"),
          job_title: cleanTitle,
          department: cleanDept,
          phone: cleanPhone,
          work_mode: cleanWorkMode,
          bio: cleanNote,
          join_date: nowIso.slice(0, 10),
          org_unit_id: isSuperAdminEmail ? "unit_mgmt" : undefined,
          token_version: 1,
          ...(optionalPasswordHash ? { password_hash: optionalPasswordHash, password_updated_at: nowIso } : {}),
          onboarding_completed: true,
          auth_provider: "google",
          online: isAutoApproveEligible,
          is_demo: false,
          status: isAutoApproveEligible ? "active" : "pending",
          can_access_hr: isSuperAdminEmail,
          can_access_sales: isSuperAdminEmail,
          avatar: avatarUrl,
          picture: avatarUrl
        };
        db.users.push(user);
      } else {
        if (user.status !== "active" && isAutoApproveEligible) {
          const activeSlug = roomAls.getStore()?.slug || DEFAULT_ROOM_SLUG;
          const qCheck = saas.checkRoomMemberQuota(activeSlug);
          if (qCheck.exceeded) {
            return res.status(402).json({
              code: "QUOTA_EXCEEDED",
              detail: `Kuota anggota paket ${qCheck.plan.name} (maks. ${qCheck.max} anggota) sudah penuh (${qCheck.current}/${qCheck.max}). Upgrade paket di Pengaturan -> Langganan & Kuota.`,
              quota: qCheck,
            });
          }
        }
        if (verifiedFirebase?.uid) user.firebase_uid = verifiedFirebase.uid;
        user.name = cleanName;
        user.department = cleanDept;
        user.job_title = cleanTitle;
        user.phone = cleanPhone;
        user.work_mode = cleanWorkMode;
        if (cleanNote) user.bio = cleanNote;
        if (!user.join_date) user.join_date = nowIso.slice(0, 10);
        if (optionalPasswordHash) {
          user.password_hash = optionalPasswordHash;
          user.password_updated_at = nowIso;
          delete user.password;
        }
        if (avatarUrl) {
          user.avatar = avatarUrl;
          user.picture = avatarUrl;
        }
        if (isSuperAdminEmail) user.role = "super_admin";
        else if (invitation?.role && !user.role) user.role = invitation.role;
        user.onboarding_completed = true;
        user.auth_provider = user.auth_provider || "google";
        user.status = isAutoApproveEligible ? "active" : "pending";
      }

      unmarkUserDeleted(user.user_id, cleanEmail);
      syncUserDivisionAndGroupMembership(user);

      if (!isAutoApproveEligible) {
        user.online = false;
        const reqId = `req_${Date.now()}`;
        const existingReq = (db.access_requests || []).find(
          (r: any) => r.email?.toLowerCase() === cleanEmail && r.status === "pending"
        );
        const accessReq = existingReq || {
          id: reqId,
          name: cleanName,
          email: cleanEmail,
          department: user.department || cleanDept,
          job_title: cleanTitle,
          phone: cleanPhone,
          note: cleanNote || "Pendaftaran akun baru via Google",
          status: "pending",
          created_at: nowIso
        };
        if (!existingReq) {
          db.access_requests.unshift(accessReq);

          const approvers = db.users.filter((u: any) =>
            u.role === "super_admin" ||
            u.role === "workspace_admin" ||
            (u.role === "department_manager" && (!cleanDept || u.department === cleanDept || u.department === "General"))
          );
          const targetApprovers = approvers.length > 0 ? approvers : [db.users[0]];

          targetApprovers.forEach((admin: any) => {
            if (!admin?.user_id) return;
            const convId = `conv_circle_${admin.user_id}`;
            let conv = db.conversations.find((c: any) => c.id === convId);
            if (!conv) {
              conv = {
                id: convId,
                type: "dm",
                name: db.workspace?.assistant_name || "Asli",
                admin_ids: [CIRCLE_BOT_ID],
                members: [CIRCLE_BOT_ID, admin.user_id],
                member_ids: [CIRCLE_BOT_ID, admin.user_id],
                unread: 1,
                last_message_preview: `Pendaftaran akun Google dari ${cleanName}`,
                last_message_at: nowIso
              };
              db.conversations.unshift(conv);
            } else {
              conv.member_ids = [CIRCLE_BOT_ID, admin.user_id];
              conv.members = [CIRCLE_BOT_ID, admin.user_id];
              conv.unread = (conv.unread || 0) + 1;
              conv.last_message_preview = `Pendaftaran akun Google dari ${cleanName}`;
              conv.last_message_at = nowIso;
            }

            const msg = {
              id: `msg_req_${reqId}_${admin.user_id}`,
              conversation_id: conv.id,
              sender_id: CIRCLE_BOT_ID,
              user_id: CIRCLE_BOT_ID,
              text: `Halo ${admin.name.split(" ")[0]}! Ada pendaftaran akun Google baru (${cleanEmail}) untuk divisi ${user.department || cleanDept}. Silakan tinjau card approval di bawah ini:`,
              type: "access_request_card",
              access_request: accessReq,
              created_at: nowIso
            };
            db.messages.push(msg);
            broadcast({ type: "message:new", data: { ...msg, member_ids: [CIRCLE_BOT_ID, admin.user_id] } });

            createNotification({
              user_id: admin.user_id,
              title: "Pendaftaran Akun Google Baru",
              body: `${cleanName} (${cleanEmail}) mendaftar via Google di divisi ${user.department || cleanDept} dan menunggu approval Super Admin`,
              type: "access_request",
              category: "system",
              access_request: accessReq
            });
          });
        }

        saveDbToFile(true);
        broadcast({ type: "access_requests:changed" });
        broadcast({ type: "conversations:changed" });
        broadcast({ type: "groups:changed" });

        return res.json({
          status: "registered_pending",
          detail: "Data diri berhasil disimpan! Permohonan akses akun Google Anda sedang menunggu approval Super Admin.",
          user: sanitizeUser(user),
          account_vault_entry: buildAccountVaultEntry(user),
          access_request: accessReq
        });
      }

      if (invitation) invitation.used = true;
      user.status = "active";
      if (autoApprovePendingAccessRequestsForEmail(cleanEmail)) {
        broadcast({ type: "access_requests:changed" });
      }
      broadcast({ type: "users:changed" });
      broadcast({ type: "groups:changed" });
    } else if (user.status === "pending") {
      if (isAutoApproveEligible) {
        if (invitation) invitation.used = true;
        user.status = "active";
        if (autoApprovePendingAccessRequestsForEmail(cleanEmail)) {
          broadcast({ type: "access_requests:changed" });
        }
        broadcast({ type: "users:changed" });
      } else {
        return res.status(403).json({
          status: "pending",
          detail: "Permintaan akses untuk akun Anda sedang ditinjau oleh Super Admin / Manajer Divisi. Anda dapat masuk setelah di-approve.",
          email: cleanEmail,
          name: user.name
        });
      }
    }

    if (check_only === true && !verifiedFirebase) {
      return res.json({
        status: "ready_to_login",
        email: cleanEmail,
        name: user.name,
        picture: user.avatar || user.picture || "",
        department: user.department || "",
        job_title: user.job_title || ""
      });
    }

    if (resolvedPicture && !user.avatar) {
      user.avatar = resolvedPicture;
      user.picture = resolvedPicture;
    }
    if (user.status === "active" && user.onboarding_completed !== true) {
      user.onboarding_completed = true;
    }

    unmarkUserDeleted(user.user_id, cleanEmail);
    setUserOnlineStatus(user.user_id, true);
    syncUserDivisionAndGroupMembership(user);
    ensureProfileCompletionReminder(user);
    const token = issueUserSession(req, res, user);
    saveDbToFile(true);

    res.json({
      token,
      user: sanitizeUser(user),
      account_vault_entry: buildAccountVaultEntry(user),
      workspace: db.workspace,
      prefs: db.prefs[user.user_id] || { theme_mode: "light" }
    });
  });

  // Forgot Password: Request Reset via Admin / Manager Approval (Circle Assistant Card)
  app.post("/api/auth/forgot-password", (req, res) => {
    const { email, new_password, note, known_accounts } = req.body || {};
    if (Array.isArray(known_accounts) && known_accounts.length > 0) {
      mergeKnownAccountsIntoDb(known_accounts);
    }
    if (!email || !new_password) {
      return res.status(400).json({ detail: "Email dan password baru wajib diisi." });
    }
    const pwPolicy = validatePasswordPolicy(String(new_password));
    if (!pwPolicy.ok) {
      return res.status(400).json({ detail: pwPolicy.detail });
    }

    const cleanEmail = String(email).toLowerCase().trim();
    const user = (db.users || []).find((u: any) => u.email?.toLowerCase() === cleanEmail);
    if (!user || user.is_bot || user.user_id === CIRCLE_BOT_ID) {
      return res.status(404).json({ detail: "Akun dengan email tersebut tidak ditemukan di workspace." });
    }
    if (user.status === "pending") {
      return res.status(400).json({ detail: "Akun Anda masih menunggu approval pendaftaran awal oleh Super Admin." });
    }
    if (user.status === "inactive" || user.status === "rejected") {
      return res.status(403).json({ detail: "Akun Anda sedang nonaktif. Silakan hubungi Super Admin workspace." });
    }

    if (!db.password_reset_secrets || typeof db.password_reset_secrets !== "object") {
      db.password_reset_secrets = {};
    }

    const hashedPendingPw = hashPassword(String(new_password));

    const existingReq = (db.access_requests || []).find(
      (r: any) => r.type === "password_reset" && r.email?.toLowerCase() === cleanEmail && r.status === "pending"
    );

    if (existingReq) {
      db.password_reset_secrets[existingReq.id] = hashedPendingPw;
      if (note && String(note).trim()) {
        existingReq.note = String(note).trim();
      }
      existingReq.updated_at = new Date().toISOString();
      saveDbToFile();
      broadcast({ type: "access_requests:changed" });
      return res.json({
        success: true,
        request_id: existingReq.id,
        status: "pending",
        detail: "Password baru pada pengajuan reset Anda telah diperbarui & dienkripsi. Menunggu approval Super Admin / Manajer."
      });
    }

    const reqId = `pw_req_${Date.now()}`;
    db.password_reset_secrets[reqId] = hashedPendingPw;

    const accessReq = {
      id: reqId,
      type: "password_reset",
      target_user_id: user.user_id,
      name: user.name,
      email: cleanEmail,
      department: user.department || "General",
      job_title: user.job_title || "Employee",
      note: (note && String(note).trim()) || "Lupa password — permohonan reset password baru",
      status: "pending",
      created_at: new Date().toISOString()
    };
    db.access_requests.unshift(accessReq);

    let approvers = (db.users || []).filter((u: any) =>
      !u.is_bot &&
      u.status === "active" &&
      u.user_id !== user.user_id &&
      (
        u.role === "super_admin" ||
        (user.role !== "super_admin" && (
          u.role === "workspace_admin" ||
          (u.role === "department_manager" && (u.department === user.department || u.department === "General"))
        ))
      )
    );
    if (approvers.length === 0) {
      approvers = (db.users || []).filter((u: any) => !u.is_bot && u.role === "super_admin");
    }
    const targetApprovers = approvers.length > 0 ? approvers : [db.users[0]].filter(Boolean);

    targetApprovers.forEach((admin: any) => {
      if (!admin?.user_id) return;
      let conv = db.conversations.find((c: any) =>
        c.type === "dm" &&
        (c.member_ids || []).includes(CIRCLE_BOT_ID) &&
        (c.member_ids || []).includes(admin.user_id)
      );

      if (!conv) {
        conv = {
          id: `conv_circle_${admin.user_id}`,
          type: "dm",
          name: db.workspace?.assistant_name || "Asli",
          admin_ids: [CIRCLE_BOT_ID],
          members: [CIRCLE_BOT_ID, admin.user_id],
          member_ids: [CIRCLE_BOT_ID, admin.user_id],
          unread: 1,
          last_message_preview: `Permintaan reset password dari ${user.name}`,
          last_message_at: new Date().toISOString()
        };
        db.conversations.unshift(conv);
      } else {
        conv.unread = (conv.unread || 0) + 1;
        conv.last_message_preview = `Permintaan reset password dari ${user.name}`;
        conv.last_message_at = new Date().toISOString();
      }

      const msg = {
        id: `msg_req_${reqId}_${admin.user_id}`,
        conversation_id: conv.id,
        sender_id: CIRCLE_BOT_ID,
        user_id: CIRCLE_BOT_ID,
        text: `Halo ${admin.name.split(" ")[0]}! Ada permohonan **reset password** dari **${user.name}** (${cleanEmail} · Divisi ${user.department || "General"}). Silakan tinjau card approval di bawah ini:`,
        type: "access_request_card",
        access_request: accessReq,
        created_at: new Date().toISOString()
      };
      db.messages.push(msg);
      broadcast({ type: "message:new", data: { ...msg, member_ids: [CIRCLE_BOT_ID, admin.user_id] } });

      createNotification({
        user_id: admin.user_id,
        title: "Permintaan Reset Password",
        body: `${user.name} (${cleanEmail}) mengajukan reset password dan menunggu approval.`,
        type: "access_request",
        category: "system",
        access_request: accessReq
      });
    });

    if (!Array.isArray(db.audit_logs)) db.audit_logs = [];
    db.audit_logs.unshift({
      id: `log_pwreq_${Date.now()}`,
      actor_id: user.user_id,
      actor_name: user.name,
      action: `mengajukan permohonan reset password (${cleanEmail})`,
      created_at: new Date().toISOString()
    });

    saveDbToFile();
    broadcast({ type: "access_requests:changed" });
    broadcast({ type: "conversations:changed" });

    res.json({
      success: true,
      request_id: reqId,
      status: "pending",
      detail: "Permintaan reset password berhasil dikirim! Asisten Asli telah meneruskan ke Super Admin / Manajer."
    });
  });

  // Check Forgot Password Request Status
  app.get("/api/auth/forgot-password/status", (req, res) => {
    const requestId = String(req.query.request_id || "").trim();
    const email = String(req.query.email || "").toLowerCase().trim();
    const list = (db.access_requests || []).filter((r: any) => r.type === "password_reset");
    const found = requestId
      ? list.find((r: any) => r.id === requestId)
      : list.find((r: any) => r.email?.toLowerCase() === email);

    if (!found) {
      return res.status(404).json({ detail: "Permintaan reset password tidak ditemukan." });
    }
    res.json({
      request_id: found.id,
      status: found.status,
      approved_by: found.approved_by,
      rejected_by: found.rejected_by,
      updated_at: found.approved_at || found.rejected_at || found.updated_at || found.created_at
    });
  });

  // Instant Password Reset via Workspace Recovery Key (AES-256-GCM + constant-time HMAC check + brute-force lockout)
  app.post("/api/auth/reset-with-recovery-key", (req, res) => {
    const { email, recovery_key, new_password, known_accounts } = req.body || {};
    if (Array.isArray(known_accounts) && known_accounts.length > 0) {
      mergeKnownAccountsIntoDb(known_accounts);
    }
    if (!email || !recovery_key || !new_password) {
      return res.status(400).json({ detail: "Email, kode pemulihan workspace, dan password baru wajib diisi." });
    }
    const pwPolicy = validatePasswordPolicy(String(new_password));
    if (!pwPolicy.ok) {
      return res.status(400).json({ detail: pwPolicy.detail });
    }

    const cleanEmail = String(email).toLowerCase().trim();
    const throttleKey = `recovery:${req.ip || "local"}:${cleanEmail}`;
    const throttle = getAuthThrottleStatus(throttleKey);
    if (throttle.blocked) {
      const mins = Math.max(1, Math.ceil(throttle.retryAfterSec / 60));
      return res.status(429).json({
        detail: `Terlalu banyak percobaan kode pemulihan gagal. Coba lagi dalam ${mins} menit.`
      });
    }

    const inputKey = String(recovery_key).trim().toUpperCase();
    getDecryptedRecoveryKey(); // Ensures recovery_key_hash exists
    if (!verifySecretDigest(inputKey, db.recovery_key_hash, MASTER_KEY)) {
      const failInfo = recordFailedAuthAttempt(throttleKey);
      return res.status(failInfo.locked ? 429 : 401).json({
        detail: failInfo.locked
          ? "Terlalu banyak percobaan kode pemulihan salah. Dikunci sementara 5 menit."
          : `Kode pemulihan workspace tidak valid (sisa ${failInfo.remainingAttempts} percobaan).`
      });
    }

    const user = (db.users || []).find((u: any) => u.email?.toLowerCase() === cleanEmail);
    if (!user || user.is_bot || user.user_id === CIRCLE_BOT_ID) {
      return res.status(404).json({ detail: "Akun dengan email tersebut tidak ditemukan." });
    }
    if (user.status === "inactive" || user.status === "rejected") {
      return res.status(403).json({ detail: "Akun Anda dinonaktifkan. Hubungi Super Admin." });
    }

    clearAuthAttempts(throttleKey);
    user.password_hash = hashPassword(String(new_password));
    user.password_updated_at = new Date().toISOString();
    user.token_version = Number(user.token_version || 1) + 1;
    delete user.password;
    if (user.status === "pending") user.status = "active";

    // Mark any pending password_reset requests for this user as resolved
    (db.access_requests || []).forEach((r: any) => {
      if (r.type === "password_reset" && r.email?.toLowerCase() === cleanEmail && r.status === "pending") {
        r.status = "approved";
        r.approved_by = "Kode Pemulihan Workspace";
        r.approved_at = new Date().toISOString();
        if (db.password_reset_secrets) delete db.password_reset_secrets[r.id];
        (db.messages || []).forEach((m: any) => {
          if (m.access_request && m.access_request.id === r.id) {
            m.access_request.status = "approved";
            m.access_request.approved_by = r.approved_by;
            m.access_request.approved_at = r.approved_at;
            broadcast({ type: "message:update", data: m });
          }
        });
      }
    });

    if (!Array.isArray(db.audit_logs)) db.audit_logs = [];
    db.audit_logs.unshift({
      id: `log_pwrkey_${Date.now()}`,
      actor_id: user.user_id,
      actor_name: user.name,
      action: `mereset password menggunakan Kode Pemulihan Workspace (${cleanEmail})`,
      created_at: new Date().toISOString()
    });

    createNotification({
      user_id: user.user_id,
      title: "Password Berhasil Direset",
      body: "Password akun Anda telah direset menggunakan Kode Pemulihan Workspace. Semua sesi lama telah dicabut.",
      type: "system",
      category: "system",
      link: "/settings"
    });

    saveDbToFile();
    broadcast({ type: "users:changed" });
    broadcast({ type: "access_requests:changed" });

    res.json({
      success: true,
      user: sanitizeUser(user),
      account_vault_entry: buildAccountVaultEntry(user),
      detail: "Password berhasil direset dengan Kode Pemulihan! Silakan masuk dengan password baru Anda."
    });
  });

  // Helper to send 6-digit OTP email via Resend API or Nodemailer SMTP (if configured)
  async function sendPasswordResetOtpEmail(toEmail: string, userName: string, otpCode: string): Promise<{ delivered: boolean; provider: string }> {
    const brandName = db.workspace?.brand_name || db.workspace?.name || "ASLI Workspace";
    const subject = `[${brandName}] Kode Verifikasi Reset Password: ${otpCode}`;
    const htmlBody = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 28px; border: 1px solid #e2e8f0; border-radius: 16px; background: #ffffff; color: #0f172a;">
        <h2 style="margin: 0 0 8px 0; font-size: 20px; color: #0f172a;">Verifikasi Reset Password</h2>
        <p style="margin: 0 0 18px 0; font-size: 14px; color: #475569; line-height: 1.6;">
          Halo <b>${userName || toEmail}</b>,<br/>
          Kami menerima permintaan untuk mereset password akun Anda di <b>${brandName}</b>. Gunakan kode OTP 6 digit berikut untuk memverifikasi email Anda:
        </p>
        <div style="margin: 20px 0; padding: 18px; border-radius: 12px; background: #f8fafc; border: 1px dashed #94a3b8; text-align: center;">
          <span style="font-family: monospace; font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #0f172a;">${otpCode}</span>
        </div>
        <p style="margin: 0; font-size: 12px; color: #64748b; line-height: 1.5;">
          Kode ini berlaku selama <b>10 menit</b>. Jika Anda tidak meminta reset password, abaikan pesan ini.
        </p>
      </div>
    `;

    // 1. Try Resend API if RESEND_API_KEY is configured
    const resendKey = String(process.env.RESEND_API_KEY || "").trim();
    if (resendKey) {
      try {
        const fromAddr = String(process.env.SMTP_FROM || "ASLI Workspace <onboarding@resend.dev>").trim();
        const r = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: fromAddr,
            to: [toEmail],
            subject,
            html: htmlBody,
          }),
        });
        if (r.ok) {
          return { delivered: true, provider: "resend" };
        }
      } catch (e) {
        console.warn("Resend email delivery failed:", e);
      }
    }

    // 2. Try SMTP via Nodemailer if SMTP_USER & SMTP_PASS are configured
    const smtpUser = String(process.env.SMTP_USER || "").trim();
    const smtpPass = String(process.env.SMTP_PASS || "").trim();
    if (smtpUser && smtpPass) {
      try {
        const smtpHost = String(process.env.SMTP_HOST || "smtp.gmail.com").trim();
        const smtpPort = Number(process.env.SMTP_PORT || 465);
        const smtpSecure = String(process.env.SMTP_SECURE || "true").toLowerCase() !== "false" && smtpPort === 465;
        const transporter = nodemailer.createTransport({
          host: smtpHost,
          port: smtpPort,
          secure: smtpSecure,
          auth: { user: smtpUser, pass: smtpPass },
        });
        await transporter.sendMail({
          from: String(process.env.SMTP_FROM || `"${brandName}" <${smtpUser}>`),
          to: toEmail,
          subject,
          html: htmlBody,
        });
        return { delivered: true, provider: "smtp" };
      } catch (e) {
        console.warn("SMTP email delivery failed:", e);
      }
    }

    return { delivered: false, provider: "none" };
  }

  // Instant Password Reset via Google Email Ownership Verification (Firebase ID Token)
  app.post("/api/auth/forgot-password/verify-google", async (req, res) => {
    const { email, id_token, new_password, known_accounts } = req.body || {};
    if (Array.isArray(known_accounts) && known_accounts.length > 0) {
      mergeKnownAccountsIntoDb(known_accounts);
    }
    if (!id_token || !new_password) {
      return res.status(400).json({ detail: "Token verifikasi email Google dan password baru wajib diisi." });
    }
    const pwPolicy = validatePasswordPolicy(String(new_password));
    if (!pwPolicy.ok) {
      return res.status(400).json({ detail: pwPolicy.detail });
    }

    const decoded = await verifyFirebaseIdTokenSafe(String(id_token));
    if (!decoded || !decoded.email || decoded.email_verified === false) {
      return res.status(401).json({ detail: "Verifikasi kepemilikan email Google tidak valid atau sudah kedaluwarsa. Silakan ulangi verifikasi." });
    }

    const verifiedEmail = String(decoded.email).toLowerCase().trim();
    const requestedEmail = email ? String(email).toLowerCase().trim() : verifiedEmail;
    if (requestedEmail && requestedEmail !== verifiedEmail) {
      return res.status(400).json({
        detail: `Email yang diverifikasi (${verifiedEmail}) tidak sama dengan email akun yang dimasukkan (${requestedEmail}). Pilih akun Google yang sesuai.`
      });
    }

    const user = (db.users || []).find((u: any) => u.email?.toLowerCase() === verifiedEmail);
    if (!user || user.is_bot || user.user_id === CIRCLE_BOT_ID) {
      return res.status(404).json({ detail: `Akun dengan email ${verifiedEmail} tidak ditemukan di workspace.` });
    }
    if (user.status === "inactive" || user.status === "rejected") {
      return res.status(403).json({ detail: "Akun Anda sedang nonaktif. Hubungi Super Admin workspace." });
    }

    user.password_hash = hashPassword(String(new_password));
    user.password_updated_at = new Date().toISOString();
    user.token_version = Number(user.token_version || 1) + 1;
    delete user.password;
    if (user.status === "pending") user.status = "active";

    // Mark any pending password_reset requests for this user as resolved
    (db.access_requests || []).forEach((r: any) => {
      if (r.type === "password_reset" && r.email?.toLowerCase() === verifiedEmail && r.status === "pending") {
        r.status = "approved";
        r.approved_by = "Verifikasi Email Google";
        r.approved_at = new Date().toISOString();
        if (db.password_reset_secrets) delete db.password_reset_secrets[r.id];
        (db.messages || []).forEach((m: any) => {
          if (m.access_request && m.access_request.id === r.id) {
            m.access_request.status = "approved";
            m.access_request.approved_by = r.approved_by;
            m.access_request.approved_at = r.approved_at;
            broadcast({ type: "message:update", data: m });
          }
        });
      }
    });

    if (!Array.isArray(db.audit_logs)) db.audit_logs = [];
    db.audit_logs.unshift({
      id: `log_pwgverify_${Date.now()}`,
      actor_id: user.user_id,
      actor_name: user.name,
      action: `mereset password melalui Verifikasi Kepemilikan Email (${verifiedEmail})`,
      created_at: new Date().toISOString()
    });

    createNotification({
      user_id: user.user_id,
      title: "Password Berhasil Direset via Verifikasi Email",
      body: `Password akun Anda (${verifiedEmail}) telah berhasil diperbarui setelah verifikasi kepemilikan email.`,
      type: "system",
      category: "system",
      link: "/settings"
    });

    saveDbToFile();
    broadcast({ type: "users:changed" });
    broadcast({ type: "access_requests:changed" });

    res.json({
      success: true,
      email: verifiedEmail,
      user: sanitizeUser(user),
      account_vault_entry: buildAccountVaultEntry(user),
      detail: `Email ${verifiedEmail} berhasil diverifikasi! Password baru Anda sudah aktif.`
    });
  });

  // Send 6-Digit Email OTP Code for Forgot Password
  app.post("/api/auth/forgot-password/send-otp", async (req, res) => {
    const { email, known_accounts } = req.body || {};
    if (Array.isArray(known_accounts) && known_accounts.length > 0) {
      mergeKnownAccountsIntoDb(known_accounts);
    }
    const cleanEmail = String(email || "").toLowerCase().trim();
    if (!cleanEmail) {
      return res.status(400).json({ detail: "Masukkan alamat email akun Anda terlebih dahulu." });
    }

    const user = (db.users || []).find((u: any) => u.email?.toLowerCase() === cleanEmail);
    if (!user || user.is_bot || user.user_id === CIRCLE_BOT_ID) {
      return res.status(404).json({ detail: "Akun dengan email tersebut tidak ditemukan di workspace." });
    }
    if (user.status === "inactive" || user.status === "rejected") {
      return res.status(403).json({ detail: "Akun Anda sedang nonaktif. Hubungi Super Admin workspace." });
    }

    if (!db.email_reset_otps || typeof db.email_reset_otps !== "object") {
      db.email_reset_otps = {};
    }

    const existing = db.email_reset_otps[cleanEmail];
    if (existing && existing.sent_at && Date.now() - Number(existing.sent_at) < 30_000) {
      const waitSec = Math.ceil((30_000 - (Date.now() - Number(existing.sent_at))) / 1000);
      return res.status(429).json({ detail: `Tunggu ${waitSec} detik sebelum meminta kode OTP baru.` });
    }

    const otpCode = String(crypto.randomInt(100000, 999999));
    const expiresAt = Date.now() + 10 * 60 * 1000; // 10 minutes
    db.email_reset_otps[cleanEmail] = {
      otp_hash: digestSecret(otpCode, MASTER_KEY),
      expires_at: expiresAt,
      sent_at: Date.now(),
      attempts: 0,
    };

    const sendResult = await sendPasswordResetOtpEmail(cleanEmail, user.name, otpCode);

    // Also deliver OTP notification to the user & Super Admin Circle Assistant DM as backup visibility
    createNotification({
      user_id: user.user_id,
      title: "Kode OTP Reset Password",
      body: `Kode OTP verifikasi reset password Anda: ${otpCode} (berlaku 10 menit).`,
      type: "system",
      category: "system"
    });

    saveDbToFile();

    if (sendResult.delivered) {
      return res.json({
        success: true,
        delivered_via: sendResult.provider,
        expires_in_sec: 600,
        detail: `Kode verifikasi 6 digit telah dikirim ke kotak masuk ${cleanEmail}.`
      });
    }

    return res.json({
      success: true,
      delivered_via: "google_fallback",
      smtp_configured: false,
      expires_in_sec: 600,
      detail: `Server belum memiliki konfigurasi SMTP_USER/SMTP_PASS untuk mengirim email keluar. Gunakan tombol "Verifikasi Instan via Email Google" di atas untuk memverifikasi ${cleanEmail} secara langsung.`
    });
  });

  // Verify 6-Digit Email OTP Code and Reset Password
  app.post("/api/auth/forgot-password/verify-otp", (req, res) => {
    const { email, otp_code, new_password, known_accounts } = req.body || {};
    if (Array.isArray(known_accounts) && known_accounts.length > 0) {
      mergeKnownAccountsIntoDb(known_accounts);
    }
    const cleanEmail = String(email || "").toLowerCase().trim();
    const cleanOtp = String(otp_code || "").replace(/\s+/g, "").trim();
    if (!cleanEmail || !cleanOtp || !new_password) {
      return res.status(400).json({ detail: "Email, kode OTP 6 digit, dan password baru wajib diisi." });
    }

    const pwPolicy = validatePasswordPolicy(String(new_password));
    if (!pwPolicy.ok) {
      return res.status(400).json({ detail: pwPolicy.detail });
    }

    const record = db.email_reset_otps?.[cleanEmail];
    if (!record || !record.otp_hash) {
      return res.status(400).json({ detail: "Kode OTP belum diminta atau sudah tidak berlaku. Silakan minta kode baru." });
    }
    if (Date.now() > Number(record.expires_at || 0)) {
      delete db.email_reset_otps[cleanEmail];
      return res.status(400).json({ detail: "Kode OTP sudah kedaluwarsa (lebih dari 10 menit). Silakan kirim ulang kode." });
    }
    if (Number(record.attempts || 0) >= 5) {
      delete db.email_reset_otps[cleanEmail];
      return res.status(429).json({ detail: "Terlalu banyak percobaan OTP salah. Silakan minta kode OTP baru." });
    }

    if (!verifySecretDigest(cleanOtp, record.otp_hash, MASTER_KEY)) {
      record.attempts = Number(record.attempts || 0) + 1;
      const left = Math.max(0, 5 - record.attempts);
      return res.status(401).json({ detail: `Kode OTP tidak sesuai (sisa ${left} percobaan).` });
    }

    const user = (db.users || []).find((u: any) => u.email?.toLowerCase() === cleanEmail);
    if (!user || user.is_bot || user.user_id === CIRCLE_BOT_ID) {
      return res.status(404).json({ detail: "Akun dengan email tersebut tidak ditemukan." });
    }
    if (user.status === "inactive" || user.status === "rejected") {
      return res.status(403).json({ detail: "Akun Anda sedang nonaktif. Hubungi Super Admin." });
    }

    delete db.email_reset_otps[cleanEmail];
    user.password_hash = hashPassword(String(new_password));
    user.password_updated_at = new Date().toISOString();
    user.token_version = Number(user.token_version || 1) + 1;
    delete user.password;
    if (user.status === "pending") user.status = "active";

    (db.access_requests || []).forEach((r: any) => {
      if (r.type === "password_reset" && r.email?.toLowerCase() === cleanEmail && r.status === "pending") {
        r.status = "approved";
        r.approved_by = "Verifikasi Kode OTP Email";
        r.approved_at = new Date().toISOString();
        if (db.password_reset_secrets) delete db.password_reset_secrets[r.id];
      }
    });

    if (!Array.isArray(db.audit_logs)) db.audit_logs = [];
    db.audit_logs.unshift({
      id: `log_pwotp_${Date.now()}`,
      actor_id: user.user_id,
      actor_name: user.name,
      action: `mereset password melalui Kode OTP Email (${cleanEmail})`,
      created_at: new Date().toISOString()
    });

    saveDbToFile();
    broadcast({ type: "users:changed" });
    broadcast({ type: "access_requests:changed" });

    res.json({
      success: true,
      user: sanitizeUser(user),
      account_vault_entry: buildAccountVaultEntry(user),
      detail: "Kode OTP valid! Password berhasil direset, silakan masuk dengan password baru Anda."
    });
  });

  // Self-service Change Password for Logged-In User (re-hashes with scrypt + rotates session token)
  app.post("/api/auth/change-password", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser) {
      return res.status(401).json({ detail: "Sesi tidak valid. Silakan login terlebih dahulu." });
    }
    const user = (db.users || []).find((u: any) => u.user_id === reqUser.user_id);
    if (!user) {
      return res.status(404).json({ detail: "Akun tidak ditemukan." });
    }

    const { current_password, new_password } = req.body || {};
    const pwPolicy = validatePasswordPolicy(String(new_password || ""));
    if (!pwPolicy.ok) {
      return res.status(400).json({ detail: pwPolicy.detail });
    }

    if (user.password_hash || user.password) {
      const check = verifyPassword(String(current_password || ""), user);
      if (!check.valid) {
        return res.status(400).json({ detail: "Password saat ini yang Anda masukkan salah." });
      }
    }

    user.password_hash = hashPassword(String(new_password));
    user.password_updated_at = new Date().toISOString();
    user.token_version = Number(user.token_version || 1) + 1;
    delete user.password;

    // Mint fresh session token for the active device while invalidating all other older devices
    const newToken = issueUserSession(req, res, user);

    if (!Array.isArray(db.audit_logs)) db.audit_logs = [];
    db.audit_logs.unshift({
      id: `log_pwchg_${Date.now()}`,
      actor_id: user.user_id,
      actor_name: user.name,
      action: "memperbarui password & merotasi token sesi akun pribadi",
      created_at: new Date().toISOString()
    });

    saveDbToFile();
    broadcast({ type: "users:changed", user: sanitizeUser(user) });

    res.json({
      success: true,
      token: newToken,
      user: sanitizeUser(user),
      detail: "Password akun diperbarui & token sesi perangkat lain telah dicabut!"
    });
  });

  // Revoke All Other Sessions (invalidate all old HMAC tokens across devices)
  app.post("/api/auth/revoke-sessions", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser) {
      return res.status(401).json({ detail: "Silakan login terlebih dahulu." });
    }
    const user = (db.users || []).find((u: any) => u.user_id === reqUser.user_id);
    if (!user) {
      return res.status(404).json({ detail: "Akun tidak ditemukan." });
    }

    user.token_version = Number(user.token_version || 1) + 1;
    const keepCurrent = req.body?.keep_current !== false;
    let newToken: string | null = null;
    if (keepCurrent) {
      newToken = issueUserSession(req, res, user);
    } else {
      clearSessionCookie(res, req);
      setUserOnlineStatus(user.user_id, false);
    }

    if (!Array.isArray(db.audit_logs)) db.audit_logs = [];
    db.audit_logs.unshift({
      id: `log_revokesess_${Date.now()}`,
      actor_id: user.user_id,
      actor_name: user.name,
      action: "mencabut seluruh token sesi login aktif di perangkat lain",
      created_at: new Date().toISOString()
    });

    saveDbToFile();
    res.json({
      success: true,
      token: newToken,
      user: sanitizeUser(user),
      detail: keepCurrent
        ? "Semua sesi di perangkat lain berhasil dikeluarkan!"
        : "Semua sesi akun Anda telah dikeluarkan."
    });
  });

  // 1. Submit Access Request
  app.post("/api/auth/request-access", (req, res) => {
    const { name, email, department, job_title, note } = req.body || {};
    if (!email || !name) {
      return res.status(400).json({ detail: "Nama dan email wajib diisi." });
    }

    const cleanEmail = email.toLowerCase().trim();
    const existingUser = db.users.find((u: any) => u.email?.toLowerCase() === cleanEmail);
    if (existingUser && existingUser.status === "active") {
      return res.status(400).json({ detail: "Email ini sudah memiliki akun aktif. Silakan langsung login." });
    }

    const existingReq = (db.access_requests || []).find((r: any) => r.email?.toLowerCase() === cleanEmail && r.status === "pending");
    if (existingReq) {
      return res.status(400).json({ detail: "Permintaan akses untuk email ini sudah diajukan dan sedang menunggu approval." });
    }

    const reqId = `req_${Date.now()}`;
    const selectedDept = String(department || "Marketing").trim();
    const accessReq = {
      id: reqId,
      name: name.trim(),
      email: cleanEmail,
      department: selectedDept,
      job_title: job_title || "Employee",
      note: note || "-",
      status: "pending",
      created_at: new Date().toISOString()
    };
    db.access_requests.unshift(accessReq);

    // Also register as pending user if not present
    let targetUser = existingUser;
    if (!targetUser) {
      targetUser = {
        user_id: `user_${Date.now()}`,
        email: cleanEmail,
        name: name.trim(),
        role: "employee",
        job_title: job_title || "Employee",
        department: selectedDept,
        status: "pending",
        online: false,
        is_demo: false,
        avatar: `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(name)}`
      };
      db.users.push(targetUser);
    } else {
      targetUser.status = "pending";
      if (department) targetUser.department = selectedDept;
    }
    syncUserDivisionAndGroupMembership(targetUser);

    // "Circle" Assistant sends approval card message to Super Admins & Managers
    const approvers = db.users.filter((u: any) => 
      u.role === "super_admin" || 
      u.role === "workspace_admin" || 
      (u.role === "department_manager" && (!department || u.department === department || u.department === "General"))
    );
    const targetApprovers = approvers.length > 0 ? approvers : [db.users[0]];

    targetApprovers.forEach((admin: any) => {
      // Find or create DM with Circle Assistant
      let conv = db.conversations.find((c: any) => 
        c.type === "dm" && 
        (c.member_ids || []).includes(CIRCLE_BOT_ID) && 
        (c.member_ids || []).includes(admin.user_id)
      );

      if (!conv) {
        conv = {
          id: `conv_circle_${admin.user_id}`,
          type: "dm",
          name: "Asli (Workspace Assistant)",
          admin_ids: [],
          members: [CIRCLE_BOT_ID, admin.user_id],
          member_ids: [CIRCLE_BOT_ID, admin.user_id],
          unread: 1,
          last_message_preview: `Permintaan akses baru dari ${name}`,
          last_message_at: new Date().toISOString()
        };
        db.conversations.unshift(conv);
      } else {
        conv.unread = (conv.unread || 0) + 1;
        conv.last_message_preview = `Permintaan akses baru dari ${name}`;
        conv.last_message_at = new Date().toISOString();
      }

      const msg = {
        id: `msg_req_${reqId}_${admin.user_id}`,
        conversation_id: conv.id,
        sender_id: CIRCLE_BOT_ID,
        user_id: CIRCLE_BOT_ID,
        text: `Halo ${admin.name.split(' ')[0]}! Ada permohonan akses login baru ke workspace dari ${name} (${cleanEmail}) untuk divisi ${targetUser.department || selectedDept}. Silakan tinjau card approval di bawah ini:`,
        type: "access_request_card",
        access_request: accessReq,
        created_at: new Date().toISOString()
      };
      db.messages.push(msg);
      broadcast({ type: "message:new", data: msg });

      createNotification({
        user_id: admin.user_id,
        title: "Permintaan Akses Masuk Baru",
        body: `${name} (${targetUser.department || selectedDept}) mengajukan permohonan akses masuk`,
        type: "access_request",
        category: "system",
        access_request: accessReq
      });
    });

    saveDbToFile();
    broadcast({ type: "access_requests:changed" });
    broadcast({ type: "conversations:changed" });
    broadcast({ type: "groups:changed" });

    res.json({
      success: true,
      message: "Permintaan akses berhasil dikirim! Asisten Asli telah meneruskan ke Super Admin / Manager.",
      request_id: reqId
    });
  });

  // 2. Get Access Requests
  app.get("/api/admin/access-requests", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin", "department_manager", "project_manager"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Manajer yang dapat melihat daftar permintaan akses." });
    }
    res.json(db.access_requests || []);
  });

  // 3. Approve Access Request
  app.post("/api/admin/access-requests/:id/approve", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin", "department_manager", "project_manager"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Manajer yang dapat meng-approve permintaan akses." });
    }
    const { role, department } = req.body || {};
    if (role !== undefined) {
      if (!isValidWorkspaceRole(role)) {
        return res.status(400).json({ detail: "Role tidak valid." });
      }
      if (role === "super_admin" && reqUser.role !== "super_admin") {
        return res.status(403).json({ detail: "Hanya Super Admin yang dapat menetapkan role Super Admin." });
      }
      if (role === "workspace_admin" && !["super_admin", "workspace_admin"].includes(reqUser.role)) {
        return res.status(403).json({ detail: "Hanya Admin yang dapat menetapkan role Workspace Admin." });
      }
    }
    const accessReq = (db.access_requests || []).find((r: any) => r.id === req.params.id);
    if (!accessReq) return res.status(404).json({ detail: "Permintaan akses tidak ditemukan." });

    accessReq.status = "approved";
    accessReq.approved_by = reqUser.name || "Manager / Admin";
    accessReq.approved_at = new Date().toISOString();

    if (accessReq.type === "delete_user") {
      if (!Array.isArray(db.deleted_user_ids)) db.deleted_user_ids = [];
      if (!Array.isArray(db.deleted_user_emails)) db.deleted_user_emails = [];
      const delUid = accessReq.target_user_id;
      const delEmail = String(accessReq.email || "").toLowerCase().trim();
      if (delUid && !db.deleted_user_ids.includes(delUid)) {
        db.deleted_user_ids.push(delUid);
      }
      if (delEmail && !db.deleted_user_emails.includes(delEmail)) {
        db.deleted_user_emails.push(delEmail);
      }
      db.users = (db.users || []).filter(
        (u: any) =>
          u &&
          u.user_id !== delUid &&
          (!delEmail || String(u.email || "").toLowerCase().trim() !== delEmail)
      );
      if (Array.isArray(db.invitations) && delEmail) {
        const removedInvIds = db.invitations
          .filter((inv: any) => String(inv?.email || "").toLowerCase().trim() === delEmail)
          .map((inv: any) => inv?.id)
          .filter(Boolean);
        if (removedInvIds.length > 0) recordServerDeletedIds(removedInvIds);
        db.invitations = db.invitations.filter(
          (inv: any) => String(inv?.email || "").toLowerCase().trim() !== delEmail
        );
      }
      if (Array.isArray(db.access_requests) && delEmail) {
        db.access_requests.forEach((r: any) => {
          if (
            r &&
            r.id !== accessReq.id &&
            r.type !== "delete_user" &&
            r.status === "pending" &&
            String(r.email || "").toLowerCase().trim() === delEmail
          ) {
            r.status = "rejected";
            r.rejected_by = "System (Akun Dihapus)";
            r.rejected_at = accessReq.approved_at;
          }
        });
      }
      if (db.session_user_id === delUid) db.session_user_id = null;
      [db.groups, db.conversations].forEach((list) => {
        (list || []).forEach((g: any) => {
          if (Array.isArray(g.member_ids)) g.member_ids = g.member_ids.filter((id: string) => id !== delUid);
          if (Array.isArray(g.members)) g.members = g.members.filter((id: string) => id !== delUid);
          if (Array.isArray(g.admin_ids)) g.admin_ids = g.admin_ids.filter((id: string) => id !== delUid);
        });
      });
      if (db.marketplace_carts && delUid) delete db.marketplace_carts[delUid];
      if (db.marketplace_wishlists && delUid) delete db.marketplace_wishlists[delUid];
      db.messages.forEach((m: any) => {
        if (m.access_request && m.access_request.id === accessReq.id) {
          m.access_request.status = "approved";
          m.access_request.approved_by = reqUser.name || "Manager";
          m.access_request.approved_at = accessReq.approved_at;
          broadcast({ type: "message:update", data: m });
        }
      });
      saveDbToFile(true);
      saas.savePlatformState();
      broadcast({ type: "user:removed", user_id: delUid, email: delEmail });
      broadcast({ type: "access_requests:changed" });
      broadcast({ type: "users:changed" });
      broadcast({ type: "groups:changed" });
      broadcast({ type: "conversations:changed" });
      broadcast({ type: "org:changed", units: db.org_units });
      return res.json({ success: true, access_request: accessReq });
    }

    if (accessReq.type === "password_reset") {
      const targetUser = (db.users || []).find(
        (u: any) =>
          (accessReq.target_user_id && u.user_id === accessReq.target_user_id) ||
          u.email?.toLowerCase() === accessReq.email?.toLowerCase()
      );
      const pendingSecret = db.password_reset_secrets?.[accessReq.id];
      if (!targetUser || !pendingSecret) {
        return res.status(400).json({ detail: "Data password reset tidak ditemukan atau sudah diproses." });
      }

      targetUser.password_hash = isPasswordHashed(pendingSecret) ? pendingSecret : hashPassword(pendingSecret);
      targetUser.password_updated_at = new Date().toISOString();
      targetUser.token_version = Number(targetUser.token_version || 1) + 1;
      delete targetUser.password;
      delete db.password_reset_secrets[accessReq.id];

      db.messages.forEach((m: any) => {
        if (m.access_request && m.access_request.id === accessReq.id) {
          m.access_request.status = "approved";
          m.access_request.approved_by = accessReq.approved_by;
          m.access_request.approved_at = accessReq.approved_at;
          broadcast({ type: "message:update", data: m });
        }
      });

      if (!Array.isArray(db.audit_logs)) db.audit_logs = [];
      db.audit_logs.unshift({
        id: `log_pwappr_${Date.now()}`,
        actor_id: reqUser.user_id,
        actor_name: accessReq.approved_by,
        action: `meng-approve reset password untuk ${targetUser.name} (${targetUser.email})`,
        created_at: new Date().toISOString()
      });

      createNotification({
        user_id: targetUser.user_id,
        title: "Password Anda Telah Direset",
        body: `Permintaan reset password Anda telah di-approve oleh ${accessReq.approved_by}. Silakan login menggunakan password baru Anda.`,
        type: "system",
        category: "system"
      });

      saveDbToFile();
      broadcast({ type: "access_requests:changed" });
      broadcast({ type: "users:changed", user: sanitizeUser(targetUser) });
      return res.json({ success: true, user: sanitizeUser(targetUser), access_request: accessReq });
    }

    if (role) accessReq.assigned_role = role;
    if (department) accessReq.assigned_department = department;

    // Enforce active member quota before activating a member
    const existingTargetUser = db.users.find((u: any) => u.email?.toLowerCase() === accessReq.email.toLowerCase());
    if (!existingTargetUser || existingTargetUser.status !== "active") {
      const activeSlug = roomAls.getStore()?.slug || DEFAULT_ROOM_SLUG;
      const qCheck = saas.checkRoomMemberQuota(activeSlug);
      if (qCheck.exceeded) {
        return res.status(402).json({
          code: "QUOTA_EXCEEDED",
          detail: `Kuota anggota paket ${qCheck.plan.name} (maks. ${qCheck.max} anggota aktif) sudah penuh. Silakan upgrade paket di Pengaturan -> Langganan & Kuota untuk meng-approve anggota baru.`,
          quota: qCheck,
        });
      }
    }

    // Activate user in db.users
    unmarkUserDeleted(accessReq.target_user_id, accessReq.email);
    let user = existingTargetUser;
    if (user) {
      user.status = "active";
      if (role) user.role = role;
      if (department) user.department = department;
      if (user.onboarding_completed !== false && (user.department || accessReq.department)) {
        user.onboarding_completed = true;
      }
      if (!user.phone && accessReq.phone) user.phone = accessReq.phone;
      unmarkUserDeleted(user.user_id, user.email);
    } else {
      user = {
        user_id: `user_${Date.now()}`,
        email: accessReq.email,
        name: accessReq.name,
        role: role || "employee",
        job_title: accessReq.job_title || "Employee",
        department: department || accessReq.department || "Marketing",
        phone: accessReq.phone || "",
        onboarding_completed: Boolean(accessReq.department && accessReq.job_title && accessReq.phone),
        auth_provider: "google",
        status: "active",
        online: false,
        is_demo: false,
        avatar: `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(accessReq.name)}`
      };
      db.users.push(user);
    }

    syncUserDivisionAndGroupMembership(user);
    ensureProfileCompletionReminder(user);

    // Update all card messages in db.messages and broadcast update
    db.messages.forEach((m: any) => {
      if (m.access_request && m.access_request.id === accessReq.id) {
        m.access_request.status = "approved";
        m.access_request.approved_by = reqUser.name || "Admin";
        m.access_request.approved_at = accessReq.approved_at;
        m.access_request.assigned_role = role || accessReq.assigned_role;
        broadcast({ type: "message:update", data: m });
      }
    });

    saveDbToFile();
    broadcast({ type: "access_requests:changed" });
    broadcast({ type: "users:changed" });
    broadcast({ type: "org:changed", units: db.org_units });
    broadcast({ type: "groups:changed" });
    broadcast({ type: "conversations:changed" });

    // Notify user of approval
    createNotification({
      user_id: user.user_id,
      title: "Selamat! Akses Kamu Telah Di-approve",
      body: `Permohonan akses kamu ke ASLI Workspace (${user.department}) telah di-approve oleh Super Admin.`,
      type: "access_approved",
      category: "system"
    });

    res.json({ success: true, user: sanitizeUser(user), access_request: accessReq });
  });

  // 4. Reject Access Request
  app.post("/api/admin/access-requests/:id/reject", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin", "department_manager", "project_manager"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Manajer yang dapat menolak permintaan akses." });
    }
    const accessReq = (db.access_requests || []).find((r: any) => r.id === req.params.id);
    if (!accessReq) return res.status(404).json({ detail: "Permintaan akses tidak ditemukan." });

    accessReq.status = "rejected";
    accessReq.rejected_by = reqUser.name || "Admin";
    accessReq.rejected_at = new Date().toISOString();

    if (accessReq.type === "password_reset") {
      if (db.password_reset_secrets) {
        delete db.password_reset_secrets[accessReq.id];
      }
      const targetUser = (db.users || []).find(
        (u: any) =>
          (accessReq.target_user_id && u.user_id === accessReq.target_user_id) ||
          u.email?.toLowerCase() === accessReq.email?.toLowerCase()
      );
      if (targetUser) {
        createNotification({
          user_id: targetUser.user_id,
          title: "Permintaan Reset Password Ditolak",
          body: `Permintaan reset password Anda ditolak oleh ${accessReq.rejected_by}. Hubungi Super Admin jika ini kesalahan.`,
          type: "system",
          category: "system"
        });
      }
    } else if (accessReq.type !== "delete_user") {
      let user = db.users.find((u: any) => u.email?.toLowerCase() === accessReq.email.toLowerCase());
      if (user && user.status === "pending") {
        user.status = "inactive";
      }
    }

    db.messages.forEach((m: any) => {
      if (m.access_request && m.access_request.id === accessReq.id) {
        m.access_request.status = "rejected";
        m.access_request.rejected_by = reqUser.name || "Admin";
        m.access_request.rejected_at = accessReq.rejected_at;
        broadcast({ type: "message:update", data: m });
      }
    });

    saveDbToFile();
    broadcast({ type: "access_requests:changed" });
    broadcast({ type: "users:changed" });

    res.json({ success: true, access_request: accessReq });
  });

  app.get("/api/auth/demo-users", (req, res) => {
    res.json({
      enabled: true,
      users: sanitizeUsersList(db.users.filter((u: any) => u.is_demo || u.role === "super_admin"))
    });
  });

  app.post("/api/auth/demo", (req, res) => {
    const { user_id } = req.body;
    const user = db.users.find((u: any) => u.user_id === user_id);
    if (!user) return res.status(404).json({ detail: "User not found" });
    setUserOnlineStatus(user.user_id, true);
    syncUserDivisionAndGroupMembership(user);
    const token = issueUserSession(req, res, user);
    res.json({
      token,
      user: sanitizeUser(user),
      workspace: db.workspace,
      prefs: db.prefs[user.user_id] || { theme_mode: "light" }
    });
  });

  app.post("/api/auth/logout", (req, res) => {
    const reqUser = getReqUser(req);
    if (reqUser?.user_id) {
      setUserOnlineStatus(reqUser.user_id, false);
    }
    clearSessionCookie(res, req);
    saveDbToFile();
    res.json({ success: true });
  });

  app.post("/api/presence/online", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const uid = reqUser.user_id;
    if (setUserOnlineStatus(uid, true)) {
      saveDbToFile(false);
    }
    res.json({ success: true, user_id: uid, online: true });
  });

  app.post("/api/presence/offline", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const uid = reqUser.user_id;
    if (setUserOnlineStatus(uid, false)) {
      saveDbToFile(false);
    }
    res.json({ success: true, user_id: uid, online: false });
  });

  app.post("/api/presence/status", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) {
      return res.status(401).json({ detail: "Silakan login terlebih dahulu." });
    }
    const requestedUid = req.body?.user_id;
    const isAdmin = ["super_admin", "workspace_admin"].includes(reqUser.role);
    if (requestedUid && requestedUid !== reqUser.user_id && !isAdmin) {
      return res.status(403).json({ detail: "Tidak diizinkan mengubah status kehadiran pengguna lain." });
    }
    const uid = requestedUid || reqUser.user_id;
    const rawStatus = String(req.body?.availability_status || "").toLowerCase().trim();
    const validStatuses = ["online", "sick_leave", "cuti", "busy"];
    const nextStatus = validStatuses.includes(rawStatus) ? rawStatus : "online";

    const user = (db.users || []).find((u: any) => u.user_id === uid);
    if (!user) {
      return res.status(404).json({ detail: "Pengguna tidak ditemukan." });
    }

    user.availability_status = nextStatus;
    user.online = true;
    user.last_seen_at = new Date().toISOString();
    saveDbToFile();

    broadcast({
      type: "presence",
      data: {
        user_id: user.user_id,
        online: true,
        availability_status: user.availability_status,
      },
    });
    broadcast({ type: "users:changed", user: sanitizeUser(user) });

    res.json({
      success: true,
      user_id: user.user_id,
      availability_status: user.availability_status,
      user: sanitizeUser(user),
      account_vault_entry: buildAccountVaultEntry(user),
    });
  });

  function canAccessLocationTrackingServer(u: any): boolean {
    if (!u || u.is_bot || u.role === "assistant") return false;
    const role = String(u.role || "").toLowerCase();
    if (["super_admin", "workspace_admin", "hr", "department_manager", "project_manager", "manager"].includes(role)) {
      return true;
    }
    const rawLevel = String(u.org_level || "").replace(/^\s*\d+\.\s*/, "").trim().toLowerCase();
    if (rawLevel) {
      if (["c level", "c-level", "clevel", "executive", "direktur", "director", "division", "manager", "manajer", "department", "lead", "leader", "supervisor", "team"].includes(rawLevel)) {
        return true;
      }
      if (["staff", "staf", "employee", "intern", "magang"].includes(rawLevel)) {
        return false;
      }
    }
    const title = String(u.job_title || "").toLowerCase();
    if (/\b(ceo|cto|cfo|coo|cmo|cio|cpo|chro|chief|c-level|c level|founder|co-founder|president|komisaris|commissioner|direktur|director|vp|vice president|svp|evp|general manager|gm|head of|manager|manajer|pm|lead|leader|supervisor|spv|koordinator|coordinator|principal|head|senior)\b/i.test(title)) {
      return true;
    }
    return false;
  }

  function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const R = 6371000;
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
  }

  const pendingLocationPings = new Map<string, Array<() => void>>();

  app.get("/api/users", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser) return res.status(401).json({ detail: "Silakan login terlebih dahulu." });
    const allowLiveLoc = canAccessLocationTrackingServer(reqUser);
    const list = sanitizeUsersList(db.users);
    if (!allowLiveLoc) {
      return res.json(list.map((u: any) => ({ ...u, live_location: null })));
    }
    res.json(list);
  });

  const reverseGeoCache = new Map<string, { label: string; full_address: string; city: string; expiresAt: number }>();

  async function reverseGeocodeCoords(lat: number, lng: number) {
    const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
    const now = Date.now();
    const cached = reverseGeoCache.get(key);
    if (cached && cached.expiresAt > now) {
      return { label: cached.label, full_address: cached.full_address, city: cached.city };
    }
    const fallbackLabel = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4500);
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat
      )}&lon=${encodeURIComponent(lng)}&zoom=16&accept-language=id`;
      const resp = await fetch(url, {
        headers: {
          "User-Agent": "ASLIWORKSPACE-LiveLocation/1.0",
          Accept: "application/json",
        },
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (resp.ok) {
        const geo: any = await resp.json();
        const addr = geo?.address || {};
        const primary =
          addr.suburb ||
          addr.neighbourhood ||
          addr.village ||
          addr.city_district ||
          addr.town ||
          addr.road ||
          "";
        const secondary =
          addr.city ||
          addr.municipality ||
          addr.county ||
          addr.state_district ||
          addr.state ||
          "";
        const parts = [primary, secondary].filter(Boolean);
        const uniqueParts = parts.filter(
          (p, i) => parts.findIndex((x) => x.toLowerCase() === p.toLowerCase()) === i
        );
        const label = uniqueParts.join(", ") || String(geo?.name || "").trim() || fallbackLabel;
        const full_address = String(geo?.display_name || label);
        const city = String(secondary || primary || "");
        reverseGeoCache.set(key, { label, full_address, city, expiresAt: now + 10 * 60_000 });
        if (reverseGeoCache.size > 500) {
          const oldestKey = reverseGeoCache.keys().next().value;
          if (oldestKey) reverseGeoCache.delete(oldestKey);
        }
        return { label, full_address, city };
      }
    } catch {}
    return { label: fallbackLabel, full_address: fallbackLabel, city: "" };
  }

  app.post("/api/users/me/live-location", async (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Silakan login terlebih dahulu." });
    const user = db.users.find((u: any) => u.user_id === reqUser.user_id);
    if (!user) return res.status(404).json({ detail: "User not found" });

    if (req.body?.clear === true) {
      user.live_location = null;
      saveDbToFile();
      broadcast({ type: "users:changed" });
      return res.json({ live_location: null, location_status: user.location_status || "" });
    }

    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    const accuracy = req.body?.accuracy !== undefined && req.body?.accuracy !== null ? Math.round(Number(req.body.accuracy)) : null;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({ detail: "Koordinat lokasi tidak valid." });
    }

    const geo = await reverseGeocodeCoords(lat, lng);
    const nowIso = new Date().toISOString();
    const radiusMeters = Number.isFinite(accuracy as number) && (accuracy as number) > 0
      ? Math.max(10, Math.round(accuracy as number))
      : 50;
    user.share_location = true;
    user.live_location = {
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      accuracy: Number.isFinite(accuracy as number) ? accuracy : radiusMeters,
      radius_meters: radiusMeters,
      label: geo.label,
      full_address: geo.full_address,
      updated_at: nowIso,
      source: "gps",
    };
    user.location_status = geo.label;
    if (geo.city && !String(user.city || "").trim()) {
      user.city = geo.city;
    }
    saveDbToFile();
    broadcast({ type: "users:changed" });

    const activeSlug = roomAls.getStore()?.slug || DEFAULT_ROOM_SLUG;
    const pingKey = `${activeSlug}::${user.user_id}`;
    const waiters = pendingLocationPings.get(pingKey);
    if (waiters && waiters.length > 0) {
      pendingLocationPings.delete(pingKey);
      waiters.forEach((resolveFn) => {
        try { resolveFn(); } catch {}
      });
    }

    res.json({
      live_location: user.live_location,
      location_status: user.location_status,
      radius_meters: radiusMeters,
      user: sanitizeUser(user),
    });
  });

  app.post("/api/users/:id/track-location", async (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Silakan login terlebih dahulu." });
    if (!canAccessLocationTrackingServer(reqUser)) {
      return res.status(403).json({ detail: "Fitur lacak lokasi tidak dapat diakses oleh level Staff." });
    }

    const target = db.users.find((u: any) => u.user_id === req.params.id);
    if (!target) return res.status(404).json({ detail: "Pengguna tidak ditemukan." });
    if (target.share_location === false) {
      return res.status(403).json({ detail: "Pengguna menonaktifkan fitur berbagi lokasi." });
    }

    const activeSlug = roomAls.getStore()?.slug || DEFAULT_ROOM_SLUG;
    const targetSockets: any[] = [];
    wss.clients.forEach((client: any) => {
      if (
        client.readyState === WebSocket.OPEN &&
        client.userId === target.user_id &&
        (client._roomSlug || DEFAULT_ROOM_SLUG) === activeSlug
      ) {
        targetSockets.push(client);
      }
    });

    const prevUpdatedAt = target.live_location?.updated_at
      ? new Date(target.live_location.updated_at).getTime()
      : 0;
    const isStale = !prevUpdatedAt || Date.now() - prevUpdatedAt > 20_000;
    let refreshedLive = false;

    if (targetSockets.length > 0 && isStale && target.user_id !== reqUser.user_id) {
      const pingKey = `${activeSlug}::${target.user_id}`;
      const waitPromise = new Promise<boolean>((resolve) => {
        const list = pendingLocationPings.get(pingKey) || [];
        let settled = false;
        const done = (ok: boolean) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(ok);
        };
        const onUpdated = () => done(true);
        const timer = setTimeout(() => {
          const cur = pendingLocationPings.get(pingKey);
          if (cur) {
            const remaining = cur.filter((fn) => fn !== onUpdated);
            if (remaining.length > 0) pendingLocationPings.set(pingKey, remaining);
            else pendingLocationPings.delete(pingKey);
          }
          done(false);
        }, 2500);
        list.push(onUpdated);
        pendingLocationPings.set(pingKey, list);
      });

      const pingPayload = JSON.stringify({
        type: "location:ping",
        requester_id: reqUser.user_id,
        room_slug: activeSlug,
      });
      targetSockets.forEach((sock) => {
        try { sock.send(pingPayload); } catch {}
      });
      refreshedLive = await waitPromise;
    }

    const freshTarget = db.users.find((u: any) => u.user_id === target.user_id) || target;
    if (!freshTarget.live_location || !Number.isFinite(Number(freshTarget.live_location.lat))) {
      return res.json({
        available: false,
        online: targetSockets.length > 0 || Boolean(freshTarget.online),
        detail:
          targetSockets.length > 0
            ? "Perangkat pengguna belum mengaktifkan izin lokasi GPS di browser."
            : "Lokasi GPS pengguna belum tersedia karena perangkat belum membagikan lokasi.",
      });
    }

    const loc = freshTarget.live_location;
    const radiusMeters = Math.max(
      10,
      Math.round(Number(loc.radius_meters ?? loc.accuracy) || 50)
    );
    const enrichedLoc = {
      ...loc,
      radius_meters: radiusMeters,
    };

    let distanceFromYouMeters: number | null = null;
    const requesterRecord = db.users.find((u: any) => u.user_id === reqUser.user_id);
    if (
      requesterRecord &&
      requesterRecord.user_id !== freshTarget.user_id &&
      Number.isFinite(Number(requesterRecord.live_location?.lat)) &&
      Number.isFinite(Number(requesterRecord.live_location?.lng))
    ) {
      distanceFromYouMeters = haversineMeters(
        Number(requesterRecord.live_location.lat),
        Number(requesterRecord.live_location.lng),
        Number(loc.lat),
        Number(loc.lng)
      );
    }

    res.json({
      available: true,
      refreshed_live: refreshedLive,
      live_location: enrichedLoc,
      radius_meters: radiusMeters,
      distance_from_you_meters: distanceFromYouMeters,
      location_status: freshTarget.location_status || loc.label,
      user: sanitizeUser(freshTarget),
    });
  });

  app.get("/api/users/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser) return res.status(401).json({ detail: "Silakan login terlebih dahulu." });
    const user = db.users.find((u: any) => u.user_id === req.params.id);
    if (!user) return res.status(404).json({ detail: "User not found" });
    const canEdit = user.user_id === reqUser.user_id;
    const sanitized = sanitizeUser(user);
    if (!canAccessLocationTrackingServer(reqUser)) {
      sanitized.live_location = null;
    }
    res.json({ ...sanitized, can_edit: canEdit });
  });

  app.get("/api/users/:id/posts", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser) return res.status(401).json({ detail: "Silakan login terlebih dahulu." });
    const targetId = req.params.id;
    const reqUid = reqUser.user_id;
    const allPosts = Array.isArray(db.posts) ? db.posts : [];
    const postById = new Map(allPosts.map((item: any) => [item.id, item]));
    const userById = new Map((db.users || []).map((u: any) => [u.user_id, u]));

    const userHistory = allPosts
      .filter((p: any) => p.author_id === targetId)
      .sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 100)
      .map((p: any) => {
        const hydrated = hydratePostForUser(p, reqUid, !p.parent_id);
        if (p.parent_id) {
          const parent = postById.get(p.parent_id);
          const parentAuthor: any = parent ? userById.get(parent.author_id) : null;
          hydrated.parent_post = parent
            ? {
                id: parent.id,
                text: parent.text || "",
                topic: parent.topic || null,
                author_id: parent.author_id,
                author_name: parentAuthor?.name || "Rekan Kerja",
              }
            : null;
        }
        return hydrated;
      });

    res.json(userHistory);
  });

  app.patch("/api/users/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser) return res.status(401).json({ detail: "Not authenticated" });
    let user = db.users.find((u: any) => u.user_id === req.params.id);
    if (!user && req.params.id === "me") {
      user = db.users.find((u: any) => u.user_id === reqUser.user_id);
    }
    if (!user) return res.status(404).json({ detail: "User not found" });
    if (user.user_id !== reqUser.user_id) {
      return res.status(403).json({ detail: "Tidak diizinkan mengubah profil pengguna lain. Setiap pengguna hanya dapat mengedit profilnya sendiri." });
    }
    const {
      password: _ignorePw,
      password_hash: _ignorePwh,
      token_version: _ignoreTv,
      has_password: _ignoreHasPw,
      role: _ignoreRole,
      status: _ignoreStatus,
      is_verified: _ignoreVerified,
      verified_at: _ignoreVerifiedAt,
      ...safeBody
    } = req.body || {};
    if (safeBody.org_level !== undefined) {
      const cleanLvl = normalizeEmployeeOrgLevel(safeBody.org_level);
      safeBody.org_level = cleanLvl || null;
    }
    if (safeBody.share_location === false) {
      safeBody.live_location = null;
    }
    if (
      safeBody.employment_status !== undefined ||
      safeBody.contract_start !== undefined ||
      safeBody.contract_end !== undefined
    ) {
      const nextEmpStatus =
        safeBody.employment_status !== undefined ? safeBody.employment_status : user.employment_status;
      const nextStart =
        safeBody.contract_start !== undefined ? safeBody.contract_start : user.contract_start;
      const nextEnd =
        safeBody.contract_end !== undefined ? safeBody.contract_end : user.contract_end;
      const contractCheck = validateContractDateRange(nextEmpStatus, nextStart, nextEnd);
      if (!contractCheck.ok) {
        return res.status(400).json({ detail: contractCheck.detail });
      }
      safeBody.contract_start = contractCheck.contract_start;
      safeBody.contract_end = contractCheck.contract_end;
    }
    if (safeBody.avatar && !safeBody.picture) safeBody.picture = safeBody.avatar;
    if (safeBody.picture && !safeBody.avatar) safeBody.avatar = safeBody.picture;
    if (safeBody.custom && !safeBody.custom_fields) safeBody.custom_fields = safeBody.custom;
    if (safeBody.custom_fields && !safeBody.custom) safeBody.custom = safeBody.custom_fields;
    if (safeBody.department && !safeBody.division) safeBody.division = safeBody.department;
    if (safeBody.division && !safeBody.department) safeBody.department = safeBody.division;
    const wasVerifiedBefore = computeProfileCompletion(user).isVerified;
    Object.assign(user, safeBody);
    user.updated_at = new Date().toISOString();
    syncUserOrgAndDepartment(user, safeBody);
    try {
      evaluateContractReminders({ db, createNotification, saveDbToFile } as any);
    } catch {}
    const nowComp = computeProfileCompletion(user);
    user.is_verified = nowComp.isVerified;
    user.profile_completion = nowComp.percent;
    if (!wasVerifiedBefore && nowComp.isVerified) {
      user.verified_at = new Date().toISOString();
      createNotification({
        user_id: user.user_id,
        title: "Selamat! Akun Anda Kini Terverifikasi",
        body: "Profil Anda sudah 100% lengkap dan lencana centang Verified kini aktif di seluruh workspace.",
        type: "profile_verified",
        category: "system",
        link: `/people/${user.user_id}`,
        actor_id: CIRCLE_BOT_ID,
      });
    }
    saveDbToFile(true);
    const safeUpdatedUser = sanitizeUser(user);
    broadcast({ type: "users:changed", user: safeUpdatedUser });
    broadcast({ type: "org:changed", units: db.org_units });
    broadcast({ type: "groups:changed" });
    broadcast({ type: "conversations:changed" });
    broadcast({ type: "hr:changed", user_id: user.user_id });
    res.json(safeUpdatedUser);
  });

  app.patch("/api/admin/users/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin", "department_manager"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Manajer yang dapat memperbarui akun." });
    }
    const user = db.users.find((u: any) => u.user_id === req.params.id);
    if (!user) return res.status(404).json({ detail: "User not found" });

    if (reqUser.role === "department_manager") {
      if (["super_admin", "workspace_admin"].includes(user.role)) {
        return res.status(403).json({ detail: "Manajer Divisi tidak dapat mengubah akun Admin." });
      }
      if (reqUser.department !== "General" && user.department !== reqUser.department) {
        return res.status(403).json({ detail: "Manajer hanya dapat mengelola anggota divisinya sendiri." });
      }
    }

    // Admins/managers updating another user's account may only manage organizational/account fields,
    // never personal profile fields (name, bio, avatar, cover, phone, skills, etc.).
    const ADMIN_MANAGED_USER_FIELDS = new Set([
      "role",
      "status",
      "department",
      "division",
      "org_unit_id",
      "org_level",
      "manager_id",
      "can_access_hr",
      "can_access_sales",
      "sales_team_role",
      "can_access_archives",
    ]);
    const rawBody = req.body && typeof req.body === "object" ? req.body : {};
    const isEditingOtherUser = user.user_id !== reqUser.user_id;
    const safeBody: Record<string, any> = {};
    if (isEditingOtherUser) {
      const attemptedKeys = Object.keys(rawBody);
      const disallowedKeys = attemptedKeys.filter((k) => !ADMIN_MANAGED_USER_FIELDS.has(k));
      for (const key of attemptedKeys) {
        if (ADMIN_MANAGED_USER_FIELDS.has(key)) {
          safeBody[key] = rawBody[key];
        }
      }
      if (Object.keys(safeBody).length === 0 && disallowedKeys.length > 0) {
        return res.status(403).json({
          detail: "Admin tidak dapat mengedit profil pribadi pengguna lain. Hanya pengaturan role, status akun, divisi, atau level yang diizinkan.",
        });
      }
    } else {
      const {
        password: _ignorePw,
        password_hash: _ignorePwh,
        token_version: _ignoreTv,
        has_password: _ignoreHasPw,
        is_verified: _ignoreVerified,
        verified_at: _ignoreVerifiedAt,
        ...rest
      } = rawBody;
      Object.assign(safeBody, rest);
    }

    if (safeBody.role !== undefined) {
      if (!isValidWorkspaceRole(safeBody.role)) {
        return res.status(400).json({ detail: "Role tidak valid." });
      }
      if ((safeBody.role === "super_admin" || user.role === "super_admin") && reqUser.role !== "super_admin") {
        return res.status(403).json({ detail: "Hanya Super Admin yang dapat menetapkan atau mengubah role Super Admin." });
      }
      if (reqUser.role === "department_manager" && ["super_admin", "workspace_admin"].includes(safeBody.role)) {
        return res.status(403).json({ detail: "Manajer Divisi tidak dapat memberikan role Admin." });
      }
    }
    if (
      reqUser.role !== "super_admin" &&
      reqUser.role !== "workspace_admin" &&
      ["can_access_hr", "can_access_sales", "sales_team_role", "can_access_archives"].some(
        (f) => safeBody[f] !== undefined
      )
    ) {
      return res.status(403).json({
        detail: "Hanya Super Admin atau Workspace Admin yang dapat mengatur akses fitur khusus (HR & Sales Pipeline).",
      });
    }
    if (safeBody.status !== undefined && user.role === "super_admin" && reqUser.role !== "super_admin") {
      return res.status(403).json({ detail: "Hanya Super Admin yang dapat mengubah status akun Super Admin." });
    }
    if (safeBody.org_level !== undefined) {
      const cleanLvl = normalizeEmployeeOrgLevel(safeBody.org_level);
      safeBody.org_level = cleanLvl || null;
    }

    if (safeBody.department && !safeBody.division) safeBody.division = safeBody.department;
    if (safeBody.division && !safeBody.department) safeBody.department = safeBody.division;
    const wasVerifiedBefore = computeProfileCompletion(user).isVerified;
    Object.assign(user, safeBody);
    user.updated_at = new Date().toISOString();
    syncUserOrgAndDepartment(user, safeBody);
    try {
      evaluateContractReminders({ db, createNotification, saveDbToFile } as any);
    } catch {}
    const nowComp = computeProfileCompletion(user);
    user.is_verified = nowComp.isVerified;
    user.profile_completion = nowComp.percent;
    if (!wasVerifiedBefore && nowComp.isVerified) {
      user.verified_at = new Date().toISOString();
      createNotification({
        user_id: user.user_id,
        title: "Selamat! Akun Anda Kini Terverifikasi",
        body: "Profil Anda sudah 100% lengkap dan lencana centang Verified kini aktif di seluruh workspace.",
        type: "profile_verified",
        category: "system",
        link: `/people/${user.user_id}`,
        actor_id: CIRCLE_BOT_ID,
      });
    }
    saveDbToFile(true);
    const safeUpdatedAdminUser = sanitizeUser(user);
    broadcast({ type: "users:changed", user: safeUpdatedAdminUser });
    broadcast({ type: "org:changed", units: db.org_units });
    broadcast({ type: "groups:changed" });
    broadcast({ type: "conversations:changed" });
    broadcast({ type: "hr:changed", user_id: user.user_id });
    res.json(safeUpdatedAdminUser);
  });

  // Admin Direct Reset Password for any Employee
  app.post("/api/admin/users/:id/reset-password", (req, res) => {
    const reqUser = getReqUser(req);
    const callerRole = reqUser?.role;
    const isAdminOrMgr = ["super_admin", "workspace_admin", "department_manager"].includes(callerRole);
    if (!reqUser || !isAdminOrMgr) {
      return res.status(403).json({ detail: "Hanya Super Admin / Workspace Admin / Manajer Divisi yang dapat mereset password." });
    }

    const targetUser = db.users.find((u: any) => u.user_id === req.params.id);
    if (!targetUser || targetUser.is_bot) {
      return res.status(404).json({ detail: "Employee tidak ditemukan." });
    }

    if (callerRole === "department_manager") {
      if (["super_admin", "workspace_admin"].includes(targetUser.role)) {
        return res.status(403).json({ detail: "Manajer Divisi tidak dapat mereset password Admin." });
      }
      if (reqUser.department !== "General" && targetUser.department !== reqUser.department) {
        return res.status(403).json({ detail: "Manajer hanya dapat mereset password anggota divisinya sendiri." });
      }
    }

    const { new_password } = req.body || {};
    const pwPolicy = validatePasswordPolicy(String(new_password || ""));
    if (!pwPolicy.ok) {
      return res.status(400).json({ detail: pwPolicy.detail });
    }

    targetUser.password_hash = hashPassword(String(new_password));
    targetUser.password_updated_at = new Date().toISOString();
    targetUser.token_version = Number(targetUser.token_version || 1) + 1;
    delete targetUser.password;

    // Resolve any pending password_reset requests for this user
    (db.access_requests || []).forEach((r: any) => {
      if (r.type === "password_reset" && (r.target_user_id === targetUser.user_id || r.email?.toLowerCase() === targetUser.email?.toLowerCase()) && r.status === "pending") {
        r.status = "approved";
        r.approved_by = reqUser.name || "Admin";
        r.approved_at = new Date().toISOString();
        if (db.password_reset_secrets) delete db.password_reset_secrets[r.id];
        (db.messages || []).forEach((m: any) => {
          if (m.access_request && m.access_request.id === r.id) {
            m.access_request.status = "approved";
            m.access_request.approved_by = r.approved_by;
            m.access_request.approved_at = r.approved_at;
            broadcast({ type: "message:update", data: m });
          }
        });
      }
    });

    if (!Array.isArray(db.audit_logs)) db.audit_logs = [];
    db.audit_logs.unshift({
      id: `log_adminpw_${Date.now()}`,
      actor_id: reqUser.user_id,
      actor_name: reqUser.name || "Admin",
      action: `mereset kata sandi untuk ${targetUser.name}`,
      created_at: new Date().toISOString()
    });

    createNotification({
      user_id: targetUser.user_id,
      title: "Password Anda Direset oleh Admin",
      body: `Admin (${reqUser.name}) telah mengatur ulang password akun ASLI Anda. Silakan masuk dengan password baru yang diberikan.`,
      type: "system",
      category: "system"
    });

    saveDbToFile(true);
    broadcast({ type: "users:changed", user: sanitizeUser(targetUser) });
    broadcast({ type: "access_requests:changed" });

    res.json({
      success: true,
      user: sanitizeUser(targetUser),
      detail: `Password untuk ${targetUser.name} berhasil direset!`
    });
  });

  // Admin Workspace Recovery Key View & Regenerate (stored AES-256-GCM encrypted at rest)
  app.get("/api/admin/recovery-key", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Super Admin / Workspace Admin yang dapat melihat kode pemulihan." });
    }
    const plainKey = getDecryptedRecoveryKey();
    saveDbToFile();
    res.json({ recovery_key: plainKey });
  });

  app.post("/api/admin/recovery-key/regenerate", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Super Admin / Workspace Admin yang dapat membuat ulang kode pemulihan." });
    }
    const plainKey = setEncryptedRecoveryKey(generateRecoveryKey());
    if (!Array.isArray(db.audit_logs)) db.audit_logs = [];
    db.audit_logs.unshift({
      id: `log_rkey_${Date.now()}`,
      actor_id: reqUser.user_id,
      actor_name: reqUser.name || "Admin",
      action: "membuat ulang Kode Pemulihan Workspace",
      created_at: new Date().toISOString()
    });
    saveDbToFile();
    res.json({ recovery_key: plainKey, detail: "Kode pemulihan workspace baru berhasil dibuat & dienkripsi." });
  });

  app.delete("/api/admin/users/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin", "department_manager"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Manajer Divisi yang dapat menghapus employee." });
    }
    const targetUser = db.users.find((u: any) => u.user_id === req.params.id);
    if (!targetUser) return res.status(404).json({ detail: "User not found" });
    if (targetUser.user_id === reqUser.user_id) {
      return res.status(400).json({ detail: "Tidak dapat menghapus akun sendiri." });
    }

    const canImmediateDelete =
      ["super_admin", "workspace_admin"].includes(reqUser.role) ||
      (reqUser.role === "department_manager" &&
        (reqUser.department?.toLowerCase() === targetUser.department?.toLowerCase() || reqUser.department === "General"));

    if (canImmediateDelete && req.query.force === "true") {
      if (!Array.isArray(db.deleted_user_ids)) db.deleted_user_ids = [];
      if (!Array.isArray(db.deleted_user_emails)) db.deleted_user_emails = [];
      const delEmail = String(targetUser.email || "").toLowerCase().trim();
      const delUid = targetUser.user_id;
      if (delUid && !db.deleted_user_ids.includes(delUid)) {
        db.deleted_user_ids.push(delUid);
      }
      if (delEmail && !db.deleted_user_emails.includes(delEmail)) {
        db.deleted_user_emails.push(delEmail);
      }
      db.users = (db.users || []).filter(
        (u: any) =>
          u &&
          u.user_id !== delUid &&
          (!delEmail || String(u.email || "").toLowerCase().trim() !== delEmail)
      );
      if (Array.isArray(db.invitations) && delEmail) {
        const removedInvIds = db.invitations
          .filter((inv: any) => String(inv?.email || "").toLowerCase().trim() === delEmail)
          .map((inv: any) => inv?.id)
          .filter(Boolean);
        if (removedInvIds.length > 0) recordServerDeletedIds(removedInvIds);
        db.invitations = db.invitations.filter(
          (inv: any) => String(inv?.email || "").toLowerCase().trim() !== delEmail
        );
      }
      if (Array.isArray(db.access_requests) && delEmail) {
        const nowDelIso = new Date().toISOString();
        db.access_requests.forEach((r: any) => {
          if (
            r &&
            r.type !== "delete_user" &&
            r.status === "pending" &&
            String(r.email || "").toLowerCase().trim() === delEmail
          ) {
            r.status = "rejected";
            r.rejected_by = "System (Akun Dihapus)";
            r.rejected_at = nowDelIso;
          }
        });
      }
      if (db.session_user_id === delUid) db.session_user_id = null;
      [db.groups, db.conversations].forEach((list) => {
        (list || []).forEach((g: any) => {
          if (Array.isArray(g.member_ids)) g.member_ids = g.member_ids.filter((id: string) => id !== delUid);
          if (Array.isArray(g.members)) g.members = g.members.filter((id: string) => id !== delUid);
          if (Array.isArray(g.admin_ids)) g.admin_ids = g.admin_ids.filter((id: string) => id !== delUid);
        });
      });
      if (db.marketplace_carts && delUid) delete db.marketplace_carts[delUid];
      if (db.marketplace_wishlists && delUid) delete db.marketplace_wishlists[delUid];
      saveDbToFile(true);
      saas.savePlatformState();
      broadcast({ type: "user:removed", user_id: delUid, email: delEmail });
      broadcast({ type: "access_requests:changed" });
      broadcast({ type: "users:changed" });
      broadcast({ type: "groups:changed" });
      broadcast({ type: "conversations:changed" });
      broadcast({ type: "org:changed", units: db.org_units });
      return res.json({ success: true, message: `Employee ${targetUser.name} berhasil dihapus secara permanen.` });
    }

    const reqId = `del_req_${Date.now()}`;
    const accessReq = {
      id: reqId,
      type: "delete_user",
      target_user_id: targetUser.user_id,
      name: targetUser.name,
      email: targetUser.email,
      department: targetUser.department || "General",
      requested_by: reqUser.name || "Admin",
      status: "pending",
      created_at: new Date().toISOString()
    };
    if (!Array.isArray(db.access_requests)) db.access_requests = [];
    db.access_requests.unshift(accessReq);

    const approvers = db.users.filter((u: any) => 
      u.role === "super_admin" || 
      u.role === "workspace_admin" || 
      (u.role === "department_manager" && (u.department === targetUser.department || u.department === "General"))
    );
    const targetApprovers = approvers.length > 0 ? approvers : [db.users[0]];

    targetApprovers.forEach((manager: any) => {
      let conv = db.conversations.find((c: any) => 
        c.type === "dm" && 
        (c.member_ids || []).includes(CIRCLE_BOT_ID) && 
        (c.member_ids || []).includes(manager.user_id)
      );
      if (!conv) {
        conv = {
          id: `conv_circle_${manager.user_id}`,
          type: "dm",
          name: "Asli (Workspace Assistant)",
          admin_ids: [],
          members: [CIRCLE_BOT_ID, manager.user_id],
          member_ids: [CIRCLE_BOT_ID, manager.user_id],
          unread: 1,
          last_message_preview: `Permintaan hapus employee: ${targetUser.name}`,
          last_message_at: new Date().toISOString()
        };
        db.conversations.unshift(conv);
      } else {
        conv.unread = (conv.unread || 0) + 1;
        conv.last_message_preview = `Permintaan hapus employee: ${targetUser.name}`;
        conv.last_message_at = new Date().toISOString();
      }

      const msg = {
        id: `msg_del_${reqId}_${manager.user_id}`,
        conversation_id: conv.id,
        sender_id: CIRCLE_BOT_ID,
        user_id: CIRCLE_BOT_ID,
        text: `Halo ${manager.name.split(' ')[0]}! Ada permohonan penghapusan employee **${targetUser.name}** (${targetUser.department || "General"}) dari ${reqUser.name || "Admin"}. Silakan tinjau card approval di bawah ini:`,
        type: "access_request_card",
        access_request: accessReq,
        created_at: new Date().toISOString()
      };
      db.messages.push(msg);
      broadcast({ type: "message:new", data: msg });
    });

    saveDbToFile();
    broadcast({ type: "access_requests:changed" });
    res.json({ success: true, pending_approval: true, detail: `Permintaan hapus dikirim ke Manajer Divisi ${targetUser.department || "General"} untuk approval.` });
  });

  app.post("/api/me/onboarding", (req, res) => {
    const actor = getReqUser(req);
    if (!actor?.user_id) {
      return res.status(401).json({ detail: "Not authenticated" });
    }
    const {
      password: _igPw,
      password_hash: _igPwh,
      token_version: _igTv,
      role: _igRole,
      status: _igStatus,
      is_verified: _igVer,
      verified_at: _igVerAt,
      can_access_hr: _igHr,
      can_access_sales: _igSales,
      sales_team_role: _igSalesRole,
      can_access_archives: _igArch,
      can_approve: _igAppr,
      archive_access: _igArchAcc,
      org_level: _igOrgLvl,
      manager_id: _igMgr,
      org_unit_id: _igOrgUnit,
      created_by_hr: _igHrBy,
      ...safeOnbBody
    } = req.body || {};
    if (
      safeOnbBody.employment_status !== undefined ||
      safeOnbBody.contract_start !== undefined ||
      safeOnbBody.contract_end !== undefined
    ) {
      const contractCheck = validateContractDateRange(
        safeOnbBody.employment_status,
        safeOnbBody.contract_start,
        safeOnbBody.contract_end
      );
      if (!contractCheck.ok) {
        return res.status(400).json({ detail: contractCheck.detail });
      }
      safeOnbBody.contract_start = contractCheck.contract_start;
      safeOnbBody.contract_end = contractCheck.contract_end;
    }
    const wasFirstTime = !actor.onboarded;
    Object.assign(actor, safeOnbBody, { onboarded: true });
    const u = db.users.find((x: any) => x.user_id === actor.user_id);
    if (u) {
      Object.assign(u, safeOnbBody, { onboarded: true });
      syncUserOrgAndDepartment(u, safeOnbBody);
    }
    try {
      evaluateContractReminders({ db, createNotification, saveDbToFile } as any);
    } catch {}

      if (wasFirstTime) {
        const botId = "user_circle_assistant";
        const userId = actor.user_id;
        let conv = db.conversations.find((c: any) =>
          c.type === "dm" &&
          (c.member_ids || []).includes(botId) &&
          (c.member_ids || []).includes(userId)
        );
        if (!conv) {
          conv = {
            id: `conv_circle_${userId}`,
            type: "dm",
            name: "Asli (Workspace Assistant)",
            admin_ids: [],
            members: [botId, userId],
            member_ids: [botId, userId],
            unread: 1,
            last_message_preview: `Selamat datang di ASLI Workspace!`,
            last_message_at: new Date().toISOString()
          };
          db.conversations.unshift(conv);
        }
        const firstName = String((u || actor).name || "Rekan").split(' ')[0];
        const deptName = (u || actor).department || req.body.department || 'General';
        const welcomeMsg = {
          id: `msg_welcome_${Date.now()}`,
          conversation_id: conv.id,
          sender_id: botId,
          user_id: botId,
          text: `Halo ${firstName}! Selamat datang di ASLI Workspace 🎉\n\nProfil dan divisimu (${deptName}) telah berhasil diatur. Kamu sekarang dapat:\n- Melihat tugas dan board di divisimu\n- Berkolaborasi dengan rekan kerja\n- Bertanya atau membuat tugas otomatis padaku kapan saja!\n\nSemoga harimu produktif!`,
          type: "text",
          created_at: new Date().toISOString()
        };
        db.messages.push(welcomeMsg);
        conv.last_message_preview = welcomeMsg.text;
        conv.last_message_at = welcomeMsg.created_at;
        broadcast({ type: "message:new", data: welcomeMsg });
        broadcast({ type: "conversations:changed" });
      }

      if (u || actor) {
        ensureProfileCompletionReminder(u || actor, true);
      }

      saveDbToFile(true);
      broadcast({ type: "users:changed", user: sanitizeUser(u || actor) });
      return res.json(sanitizeUser(u || actor));
  });

  app.get("/api/labels", (req, res) => {
    res.json(db.labels);
  });

  app.post("/api/labels", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const { name, color, description, department } = req.body || {};
    const cleanName = String(name || "").trim();
    if (!cleanName) return res.status(400).json({ detail: "Nama label tidak boleh kosong" });
    const cleanDept = String(department || "").trim();
    const lbl: any = {
      id: `lbl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      color: color || "#3B82F6",
      description: description || "",
    };
    if (cleanDept) lbl.department = cleanDept;
    db.labels.push(lbl);
    saveDbToFile();
    broadcast({ type: "labels:changed" });
    res.json(lbl);
  });

  app.patch("/api/labels/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const l = db.labels.find((x: any) => x.id === req.params.id);
    if (l) Object.assign(l, req.body);
    saveDbToFile();
    broadcast({ type: "labels:changed" });
    res.json(l || { success: true });
  });

  app.delete("/api/labels/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const deptParam = String(req.query?.department || req.body?.department || "").trim().toLowerCase();
    const target = db.labels.find((l: any) => l.id === req.params.id);
    if (target && !target.department && deptParam) {
      // Legacy global label: hide only for this division so other divisions remain unaffected
      const hidden = Array.isArray(target.hidden_departments) ? target.hidden_departments : [];
      if (!hidden.includes(deptParam)) hidden.push(deptParam);
      target.hidden_departments = hidden;
      saveDbToFile();
      broadcast({ type: "labels:changed" });
      return res.json({ success: true, hidden_for_department: deptParam });
    }
    db.labels = db.labels.filter((l: any) => l.id !== req.params.id);
    recordServerDeletedIds([req.params.id]);
    saveDbToFile();
    broadcast({ type: "labels:changed" });
    res.json({ success: true });
  });

  app.get("/api/notifications", (req, res) => {
    const user = getReqUser(req);
    if (!user?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const list = db.notifications || [];
    const myNotifs = list.filter((n: any) => n.user_id === user.user_id);
    res.json({
      items: myNotifs,
      unread: myNotifs.filter((n: any) => !n.read).length
    });
  });

  app.post("/api/notifications/:id/read", (req, res) => {
    const user = getReqUser(req);
    if (!user?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const n = (db.notifications || []).find((x: any) => x.id === req.params.id && x.user_id === user.user_id);
    if (n) n.read = true;
    saveDbToFile();
    res.json({ success: true });
  });

  app.post("/api/notifications/read-all", (req, res) => {
    const user = getReqUser(req);
    if (!user?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    (db.notifications || []).forEach((n: any) => {
      if (n.user_id === user.user_id) n.read = true;
    });
    saveDbToFile();
    res.json({ success: true });
  });

  app.get("/api/notifications/push/public-key", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser) return res.status(401).json({ detail: "Silakan login terlebih dahulu." });
    const keys = ensureVapidKeys();
    res.json({ publicKey: keys.publicKey });
  });

  app.post("/api/notifications/push/subscribe", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser) return res.status(401).json({ detail: "Silakan login terlebih dahulu." });
    const sub = req.body?.subscription;
    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
      return res.status(400).json({ detail: "Push subscription tidak valid." });
    }
    if (!db.push_subscriptions || typeof db.push_subscriptions !== "object") {
      db.push_subscriptions = {};
    }
    const existing = Array.isArray(db.push_subscriptions[reqUser.user_id])
      ? db.push_subscriptions[reqUser.user_id]
      : [];
    const filtered = existing.filter((x: any) => x?.endpoint !== sub.endpoint);
    filtered.push(sub);
    db.push_subscriptions[reqUser.user_id] = filtered.slice(-5);
    saveDbToFile();
    res.json({ success: true, count: db.push_subscriptions[reqUser.user_id].length });
  });

  app.post("/api/notifications/push/unsubscribe", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser) return res.status(401).json({ detail: "Silakan login terlebih dahulu." });
    const endpoint = req.body?.endpoint;
    if (db.push_subscriptions?.[reqUser.user_id]) {
      db.push_subscriptions[reqUser.user_id] = endpoint
        ? db.push_subscriptions[reqUser.user_id].filter((x: any) => x?.endpoint !== endpoint)
        : [];
      saveDbToFile();
    }
    res.json({ success: true });
  });

  app.post("/api/notifications/test", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const userId = reqUser.user_id;
    const mode = req.body?.mode || "access_request"; // access_request, message, task

    let notif: any;
    if (mode === "access_request") {
      const demoReq = {
        id: `req_test_${Date.now()}`,
        name: "Jessica Iskandar",
        email: "jessica@asliri.id",
        department: "Marketing",
        job_title: "Brand Specialist",
        note: "Permohonan akses internal divisi Marketing untuk monitoring campaign.",
        status: "pending",
        created_at: new Date().toISOString()
      };
      if (!Array.isArray(db.access_requests)) db.access_requests = [];
      db.access_requests.unshift(demoReq);

      notif = createNotification({
        user_id: userId,
        title: "Permintaan Akses Masuk Baru",
        body: `${demoReq.name} (${demoReq.department}) mengajukan permohonan akses masuk`,
        type: "access_request",
        category: "system",
        access_request: demoReq
      });
    } else if (mode === "message") {
      notif = createNotification({
        user_id: userId,
        title: "Pesan Baru dari Saeful",
        body: "Halo! Apakah dokumen spesifikasi proyek sudah siap di-review?",
        type: "dm",
        category: "messages",
        conversation_id: "conv_circle_user_admin1",
        actor_id: "user_superadmin_saeful"
      });
    } else {
      notif = createNotification({
        user_id: userId,
        title: "Tugas Baru Ditugaskan",
        body: "Saeful menugaskan 'Review Dokumen Desain UI/UX' kepadamu.",
        type: "task_assigned",
        category: "tasks",
        task_id: "",
        actor_id: "user_superadmin_saeful"
      });
    }

    saveDbToFile();
    res.json({
      success: true,
      notif,
      push_subscriptions_count: Array.isArray(db.push_subscriptions?.[userId])
        ? db.push_subscriptions[userId].length
        : 0
    });
  });

  // Auto-Archive Function: Kartu yang berstatus 'done' langsung di-auto-archive tiap minggu jam 23.00 WIB
  // Throttled to at most once every 60 seconds so GET /api/tasks and /api/bootstrap stay O(1) fast.
  let lastAutoArchiveCheckAt = 0;
  function autoArchiveCheck(force = false) {
    const nowMs = Date.now();
    if (!force && nowMs - lastAutoArchiveCheckAt < 60000) return 0;
    lastAutoArchiveCheckAt = nowMs;
    const now = new Date(nowMs);
    // Convert to WIB (UTC+7)
    const utcMs = now.getTime() + (now.getTimezoneOffset() * 60000);
    const wibDate = new Date(utcMs + (7 * 3600000));
    const day = wibDate.getDay(); // 0 is Sunday
    const hour = wibDate.getHours();

    // Check done cards. If it's Sunday 23:00 WIB or card was completed prior to the last Sunday 23:00 WIB, archive it.
    let count = 0;
    db.tasks.forEach((t: any) => {
      if (t.status === "done" && !t.archived) {
        // If completed date exists and has passed the weekly archive cut-off
        const completedAt = t.completed_at ? new Date(t.completed_at) : (t.updated_at ? new Date(t.updated_at) : now);
        const compUtc = completedAt.getTime() + (completedAt.getTimezoneOffset() * 60000);
        const compWib = new Date(compUtc + (7 * 3600000));
        
        // Sunday 23:00 WIB trigger or older done task
        const isSundayPast23 = day === 0 && hour >= 23;
        const isPastWeek = (now.getTime() - completedAt.getTime()) > (86400000 * 3);

        if (isSundayPast23 || isPastWeek) {
          t.archived = true;
          t.archived_at = t.archived_at || now.toISOString();
          t.archived_month = t.archived_month || completedAt.toISOString().slice(0, 7);
          count++;
        }
      }
    });
    return count;
  }

  const resolveTaskReportYearMonth = (t: any): { year: string; month: string; ym: string } | null => {
    if (!t) return null;
    const extractYM = (raw: any): { year: string; month: string; ym: string } | null => {
      if (!raw) return null;
      const s = String(raw).trim();
      if (!s) return null;
      const dateOnly = s.match(/^(\d{4})-(\d{2})(?:-\d{2})?$/);
      if (dateOnly) return { year: dateOnly[1], month: dateOnly[2], ym: `${dateOnly[1]}-${dateOnly[2]}` };
      const d = new Date(s);
      if (!isNaN(d.getTime())) {
        const wib = new Date(d.getTime() + 7 * 3600000);
        const y = String(wib.getUTCFullYear());
        const m = String(wib.getUTCMonth() + 1).padStart(2, "0");
        return { year: y, month: m, ym: `${y}-${m}` };
      }
      const fallback = s.match(/^(\d{4})-(\d{2})/);
      if (fallback) return { year: fallback[1], month: fallback[2], ym: `${fallback[1]}-${fallback[2]}` };
      return null;
    };
    return (
      extractYM(t.deadline) ||
      extractYM(t.created_at) ||
      extractYM(t.archived_month) ||
      extractYM(t.archived_at) ||
      extractYM(t.completed_at) ||
      extractYM(t.updated_at) ||
      null
    );
  };

  app.get("/api/tasks", (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    const healedOnRead = normalizeDbTasksSaklek();
    if (autoArchiveCheck() > 0 || healedOnRead) saveDbToFile();
    const user = getReqUser(req);
    if (!user?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    let list = [...db.tasks];
    const { view, project_id, board_id, assignee_id, priority, label, department, item_type, q, month, archived, include_archived, report_year, report_month } = req.query;

    const isArchiveView = view === "archived" || archived === "true";
    const includeAllArchiveStates = String(include_archived || "") === "true";

    const isTaskAssignedToUser = (t: any, uid: string) => {
      if (!uid) return false;
      if (Array.isArray(t.assignee_ids) && t.assignee_ids.includes(uid)) return true;
      if (t.assignee_id === uid) return true;
      if (Array.isArray(t.collaborator_ids) && t.collaborator_ids.includes(uid)) return true;
      if (Array.isArray(t.checkpoints) && t.checkpoints.some((c: any) => c && c.assignee_id === uid)) return true;
      return false;
    };

    // Ensure any active reached checkpoint that hasn't notified its assigned PIC yet sends its notification (gated by db.revision)
    const cpRev = Number(db.revision || 0);
    const cpLen = Array.isArray(db.tasks) ? db.tasks.length : 0;
    if (cpRev !== lastCheckpointNotifyRev || cpLen !== lastCheckpointNotifyLen) {
      let checkpointSynced = false;
      (db.tasks || []).forEach((taskItem: any) => {
        if (!taskItem || taskItem.archived || !Array.isArray(taskItem.checkpoints) || taskItem.checkpoints.length === 0) return;
        const activeIdx = taskItem.checkpoints.findIndex((c: any) => !c.done);
        taskItem.checkpoints.forEach((c: any, idx: number) => {
          const isReached = !c.done && idx === activeIdx;
          if (!isReached) {
            if (c.notified_ready_for) {
              c.notified_ready_for = null;
              checkpointSynced = true;
            }
          } else if (c.assignee_id && c.notified_ready_for !== c.assignee_id) {
            c.notified_ready_for = c.assignee_id;
            checkpointSynced = true;
            const readyMsg = `Task "${taskItem.title}" sudah siap dikerjakan, Semangat ya..`;
            createNotification({
              user_id: c.assignee_id,
              title: `Checkpoint Siap Dikerjakan: ${c.title || taskItem.title}`,
              body: readyMsg,
              type: "checkpoint_ready",
              category: "tasks",
              actor_id: taskItem.created_by || CIRCLE_BOT_ID,
              link: `/tasks?task=${taskItem.id}`,
              task_id: taskItem.id
            });
          }
        });
      });
      if (checkpointSynced) {
        saveDbToFile();
      }
      lastCheckpointNotifyRev = Number(db.revision || 0);
      lastCheckpointNotifyLen = cpLen;
    }

    if (isArchiveView) {
      list = list.filter((t: any) => t.archived === true);
    } else {
      if (!includeAllArchiveStates) {
        list = list.filter((t: any) => !t.archived);
      }
      if (view === "active") list = list.filter((t: any) => !t.archived && t.status !== "done");
      if (view === "completed") list = list.filter((t: any) => t.status === "done" || t.archived === true);
      if (view === "my" || view === "assigned") list = list.filter((t: any) => isTaskAssignedToUser(t, user?.user_id));
      if (view === "requested") list = list.filter((t: any) => t.created_by === user?.user_id || (Array.isArray(t.requestor_ids) && t.requestor_ids.includes(user?.user_id)));
      if (view === "today") {
        const todayStr = new Date().toISOString().slice(0, 10);
        list = list.filter((t: any) => t.deadline && t.deadline.slice(0, 10) === todayStr);
      }
      if (view === "overdue") {
        const now = new Date();
        list = list.filter((t: any) => !t.archived && t.status !== "done" && t.deadline && new Date(t.deadline) < now);
      }
    }

    if (project_id) list = list.filter((t: any) => t.project_id === project_id);
    if (board_id) {
      const selectedBoard = db.boards?.find((b: any) => b.id === board_id);
      const userDept = String(user?.department || "").trim().toLowerCase();
      const selectedBoardDept = String(selectedBoard?.department || "").trim().toLowerCase();
      const isSuper = user?.role === "super_admin" || user?.role === "workspace_admin";
      const isOwnDivBoard = Boolean(userDept && selectedBoardDept && userDept === selectedBoardDept);
      list = list.filter((t: any) => {
        if (t.board_id === board_id) return true;
        // When non-admin views their own division board, always include tasks directly assigned to / requested by them from other boards
        if (!isSuper && isOwnDivBoard && user?.user_id) {
          if (isTaskAssignedToUser(t, user.user_id)) return true;
          if (t.created_by === user.user_id || (Array.isArray(t.requestor_ids) && t.requestor_ids.includes(user.user_id))) return true;
        }
        return false;
      });
    }
    if (assignee_id) list = list.filter((t: any) => isTaskAssignedToUser(t, String(assignee_id)));
    if (priority) list = list.filter((t: any) => (t.priority || "").toLowerCase() === String(priority).toLowerCase());
    if (label) list = list.filter((t: any) => (t.label_ids || []).includes(label));
    if (department) list = list.filter((t: any) => t.department === department);
    if (item_type) list = list.filter((t: any) => String(t.item_type || "").toLowerCase() === String(item_type).toLowerCase());
    if (month) list = list.filter((t: any) => (t.archived_month || (t.archived_at || t.completed_at || "").slice(0, 7)) === month);
    if ((report_year && String(report_year) !== "all") || (report_month && String(report_month) !== "all")) {
      const targetYear = report_year && String(report_year) !== "all" ? String(report_year) : "";
      const targetMonth = report_month && String(report_month) !== "all" ? String(report_month).padStart(2, "0") : "";
      list = list.filter((t: any) => {
        const ym = resolveTaskReportYearMonth(t);
        if (!ym) return false;
        if (targetYear && ym.year !== targetYear) return false;
        if (targetMonth && ym.month !== targetMonth) return false;
        return true;
      });
    }

    if (q) {
      const query = String(q).toLowerCase();
      list = list.filter((t: any) => 
        (t.title || "").toLowerCase().includes(query) ||
        (t.description || "").toLowerCase().includes(query) ||
        (t.item_type || "").toLowerCase().includes(query) ||
        (t.number_str || "").toLowerCase().includes(query)
      );
    }

    // Access control: Division-restricted access + invited board members + assigned users
    list = list.filter((t: any) => isTaskAccessible(t, user));

    // Always compute status compliance automatically (if Done after deadline -> Overdue) and normalize requestor & 2/2 approval fields
    list.forEach((t: any) => {
      const reqIds = Array.isArray(t.requestor_ids) && t.requestor_ids.length
        ? t.requestor_ids
        : (t.requestor_id ? [t.requestor_id] : (t.created_by ? [t.created_by] : []));
      t.requestor_ids = reqIds;
      t.requestor_id = reqIds[0] || t.created_by || null;

      const approvedArr = Array.isArray(t.approvals?.approved_by)
        ? t.approvals.approved_by.filter(Boolean)
        : Array.isArray(t.approval?.approved_by)
        ? t.approval.approved_by.filter(Boolean)
        : [];
      if (approvedArr.length >= 2 && t.status !== "done") {
        t.status = "done";
        t.progress = 100;
        t.completed_at = t.completed_at || t.updated_at || new Date().toISOString();
        t.approvals = {
          needed: 2,
          ...(t.approvals || t.approval || {}),
          approved_by: approvedArr,
          status: "approved",
        };
        t.approval = t.approvals;
      }

      const isDone = t.status === "done";
      if (isDone) {
        if (!t.completed_at) t.completed_at = t.updated_at || new Date().toISOString();
        if (t.deadline) {
          t.deadline_compliance = new Date(t.completed_at) > new Date(t.deadline) ? "Overdue" : "On time";
        } else {
          t.deadline_compliance = "On time";
        }
      } else {
        if (t.deadline && new Date() > new Date(t.deadline)) {
          t.deadline_compliance = "Overdue";
        } else {
          t.deadline_compliance = "In Progress";
        }
      }
    });

    res.json(list);
  });

  const isHumanWorkspaceUser = (uid: string | null | undefined) => {
    if (!uid || uid === CIRCLE_BOT_ID) return false;
    const u = (db.users || []).find((x: any) => x && x.user_id === uid);
    return Boolean(u && !u.is_bot && u.role !== "assistant" && u.status !== "suspended");
  };

  const ensureDirectDmConversation = (senderId: string, targetUid: string) => {
    const expectedPair = Array.from(new Set([senderId, targetUid].filter(Boolean))).sort();
    let conv = (db.conversations || []).find((x: any) => {
      if (!x || x.type !== "dm" || String(x.id || "").startsWith("conv_circle_")) return false;
      const rawMems = Array.isArray(x.member_ids) ? x.member_ids : (Array.isArray(x.members) ? x.members : []);
      const uniqueMems = Array.from(new Set(rawMems.filter(Boolean))).sort();
      if (uniqueMems.length !== expectedPair.length) return false;
      return uniqueMems.every((id, idx) => id === expectedPair[idx]);
    });
    if (!conv) {
      const mems = Array.from(new Set([senderId, targetUid].filter(Boolean)));
      conv = {
        id: `conv_dm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: "dm",
        name: "",
        admin_ids: [],
        members: mems,
        member_ids: mems,
        unread: 0,
        reads: {},
        last_message_preview: "",
        last_message_at: new Date().toISOString()
      };
      db.conversations.unshift(conv);
    }
    return conv;
  };

  const sendTaskAssignmentInvites = (task: any, rawTargetIds: string[], actor: any) => {
    if (!task || !actor?.user_id || !Array.isArray(rawTargetIds) || rawTargetIds.length === 0) {
      return [];
    }
    const actorId = actor.user_id;
    const actorName = actor.name || "Rekan Kerja";
    const actorSafe = sanitizeUser(actor);
    const activeSet = new Set(Array.isArray(task.assignee_ids) ? task.assignee_ids.filter(Boolean) : []);
    if (task.assignee_id) activeSet.add(task.assignee_id);

    task.pending_assignees = Array.isArray(task.pending_assignees) ? task.pending_assignees : [];
    const pendingSet = new Set(
      task.pending_assignees
        .filter((p: any) => p && p.status === "pending" && p.user_id)
        .map((p: any) => p.user_id)
    );

    const uniqueTargets = Array.from(new Set(rawTargetIds.filter(Boolean))).filter(
      (uid) => uid !== actorId && !activeSet.has(uid) && !pendingSet.has(uid) && isHumanWorkspaceUser(uid)
    );
    if (uniqueTargets.length === 0) return [];

    const boardObj = (db.boards || []).find((b: any) => b.id === task.board_id);
    const boardName = boardObj?.name || task.department || "Workspace";
    const cleanDesc = String(task.description || "")
      .replace(/<[^>]*>?/gm, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 200);
    const nowIso = new Date().toISOString();
    const sentInvites: Array<{ user_id: string; name: string; invite_id: string; conversation_id: string; message_id: string }> = [];

    uniqueTargets.forEach((targetUid) => {
      const targetUser = (db.users || []).find((u: any) => u.user_id === targetUid);
      const targetName = targetUser?.name || "Anggota Tim";
      const conv = ensureDirectDmConversation(actorId, targetUid);
      const mems = Array.isArray(conv.member_ids) ? conv.member_ids : (Array.isArray(conv.members) ? conv.members : [actorId, targetUid]);
      const inviteId = `tinv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const msgId = `msg_tassign_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      // Replace any previous non-pending invite for the same user on this task so state stays clean
      task.pending_assignees = task.pending_assignees.filter(
        (p: any) => !(p && p.user_id === targetUid && p.status !== "pending")
      );
      task.pending_assignees.push({
        id: inviteId,
        user_id: targetUid,
        name: targetName,
        invited_by: actorId,
        invited_by_name: actorName,
        status: "pending",
        invited_at: nowIso,
        responded_at: null,
        note: "",
        dm_conversation_id: conv.id,
        dm_message_id: msgId,
      });

      const assignmentPayload = {
        invite_id: inviteId,
        task_id: task.id,
        number_str: task.number_str || "",
        title: task.title || "Tanpa Judul",
        description: cleanDesc,
        priority: task.priority || "medium",
        deadline: task.deadline || null,
        board_id: task.board_id || null,
        board_name: boardName,
        department: task.department || "",
        item_type: task.item_type || null,
        invited_by: actorId,
        invited_by_name: actorName,
        assignee_id: targetUid,
        assignee_name: targetName,
        status: "pending",
        created_at: nowIso,
        responded_at: null,
        note: "",
      };

      const dmMsg = {
        id: msgId,
        conversation_id: conv.id,
        sender_id: actorId,
        user_id: actorId,
        type: "task_assignment_approval",
        task_id: task.id,
        text: `Konfirmasi penugasan ${task.number_str || ""}: ${task.title}`,
        task_assignment: assignmentPayload,
        attachments: [],
        mention_ids: [],
        created_at: nowIso,
      };
      db.messages.push(dmMsg);

      conv.last_message_preview = `📋 Konfirmasi Tugas: ${task.title}`;
      conv.last_message_at = nowIso;
      conv.reads = conv.reads || {};
      conv.reads[actorId] = Date.now();

      broadcast({
        type: "message:new",
        data: {
          ...dmMsg,
          member_ids: mems,
          conversation_type: "dm",
          conversation_name: "",
          notified_user_ids: [targetUid],
        },
      });
      broadcast({ type: "conversations:changed" });

      createNotification({
        user_id: targetUid,
        title: "Konfirmasi Penugasan Tugas",
        body: `${actorName} menugaskan "${task.title}" (${task.number_str || "Tugas"}) kepada Anda. Buka pesan langsung untuk menerima atau menolak.`,
        type: "task_assign_invite",
        category: "tasks",
        actor_id: actorId,
        sender: actorSafe,
        link: `/messages/${conv.id}`,
        conversation_id: conv.id,
        task_id: task.id,
      });

      sentInvites.push({
        user_id: targetUid,
        name: targetName,
        invite_id: inviteId,
        conversation_id: conv.id,
        message_id: msgId,
      });
    });

    return sentInvites;
  };

  app.post("/api/tasks", (req, res) => {
    const curUser = getReqUser(req);
    if (!curUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const creatorId = curUser.user_id;
    const creatorName = curUser.name || "Seseorang";
    const nextTaskNum = getNextTaskNumber(db.tasks);
    const taskNum = `TSK-${String(nextTaskNum).padStart(3, '0')}`;
    const targetCreateBoard = resolveTaskTargetBoard(
      req.body.board_id,
      req.body.project_id,
      req.body.department
    );
    const hasExplicitRequestors = Array.isArray(req.body.requestor_ids) && req.body.requestor_ids.length > 0;
    const reqIds = hasExplicitRequestors ? req.body.requestor_ids.filter(Boolean) : [creatorId];
    const rawCps = Array.isArray(req.body.checkpoints) ? req.body.checkpoints : [];
    const normalizedInputCps = rawCps.map((c: any, idx: number) =>
      typeof c === "string"
        ? { id: `cp_${Date.now()}_${idx}`, title: c, assignee_id: null, deadline: "", done: false }
        : { ...c }
    );
    const cpPics = normalizedInputCps.map((c: any) => c?.assignee_id).filter(Boolean);

    // Normalize requested assignee_ids and split self-assignment vs others requiring DM approval
    const hasExplicitAssignees =
      req.body.assignee_ids !== undefined || req.body.assignee_id !== undefined;
    let requestedAssigneeIds = Array.isArray(req.body.assignee_ids) ? [...req.body.assignee_ids] : [];
    if (req.body.assignee_id && !requestedAssigneeIds.includes(req.body.assignee_id)) {
      requestedAssigneeIds.unshift(req.body.assignee_id);
    }
    requestedAssigneeIds = Array.from(new Set(requestedAssigneeIds.filter(Boolean)));
    if (requestedAssigneeIds.length === 0 && cpPics.length > 0) {
      requestedAssigneeIds = Array.from(new Set(cpPics));
    } else if (
      requestedAssigneeIds.length === 0 &&
      !hasExplicitAssignees &&
      creatorId
    ) {
      if (!targetCreateBoard || getBoardAllowedMemberIds(targetCreateBoard).allowedIds.includes(creatorId)) {
        requestedAssigneeIds = [creatorId];
      }
    }

    if (targetCreateBoard) {
      const invalidReq = hasExplicitRequestors
        ? findDisallowedBoardParticipants(targetCreateBoard, reqIds)
        : [];
      const invalidAss = findDisallowedBoardParticipants(
        targetCreateBoard,
        [...requestedAssigneeIds, ...cpPics]
      );
      if (invalidReq.length > 0 || invalidAss.length > 0) {
        return res.status(400).json({
          detail: "Requestor dan Assignee hanya dapat dipilih dari anggota 1 grup yang sama atau orang yang di-invite ke board ini.",
        });
      }
    }

    const immediateAssigneeIds = requestedAssigneeIds.filter((uid: string) => uid === creatorId);
    const pendingTargetIds = Array.from(
      new Set([
        ...requestedAssigneeIds.filter((uid: string) => uid !== creatorId && isHumanWorkspaceUser(uid)),
        ...cpPics.filter((uid: string) => uid !== creatorId && isHumanWorkspaceUser(uid)),
      ])
    );
    const pendingTargetSet = new Set(pendingTargetIds);

    const primaryAssigneeId = immediateAssigneeIds[0] || null;
    const createNowIso = new Date().toISOString();
    const createFirstActiveIdx = normalizedInputCps.findIndex((c: any) => !c?.done);
    const cps = normalizedInputCps.map((c: any, idx: number) => {
      if (!c || typeof c !== "object") return c;
      let nextCp = { ...c };
      if (nextCp.assignee_id && pendingTargetSet.has(nextCp.assignee_id)) {
        nextCp.pending_assignee_id = nextCp.assignee_id;
        nextCp.assignee_id = null;
      } else if (!nextCp.assignee_id && !nextCp.unassigned && primaryAssigneeId) {
        nextCp.assignee_id = primaryAssigneeId;
      } else if (!nextCp.assignee_id && !nextCp.unassigned && !primaryAssigneeId && pendingTargetIds[0]) {
        nextCp.pending_assignee_id = pendingTargetIds[0];
      }
      if (idx === createFirstActiveIdx && !nextCp.started_at) {
        return { ...nextCp, started_at: createNowIso };
      }
      return nextCp;
    });
    const doneCount = cps.filter((c: any) => c.done).length;
    const progress = cps.length > 0 ? Math.round((doneCount / cps.length) * 100) : (req.body.progress ?? (req.body.status === "done" ? 100 : 0));

    const newTaskId = `tsk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const initAct = {
      id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      actor_id: creatorId,
      action: `membuat tugas baru "${req.body.title || taskNum}"`,
      detail: req.body.description ? `Brief awal: "${String(req.body.description).replace(/<[^>]*>?/gm, "").trim().slice(0, 120)}"` : undefined,
      task_id: newTaskId,
      task_title: req.body.title,
      created_at: new Date().toISOString()
    };

    const boardHintUserId = primaryAssigneeId || pendingTargetIds[0] || null;
    const primaryAssigneeUser = boardHintUserId
      ? (db.users || []).find((u: any) => u.user_id === boardHintUserId)
      : null;
    const assigneeDivBoard = primaryAssigneeUser?.department
      ? db.boards?.find((b: any) => b.department && b.department.toLowerCase() === String(primaryAssigneeUser.department).toLowerCase())
      : null;
    const userDept = curUser?.department || "Marketing";
    const userDivBoard = db.boards?.find((b: any) => b.department && b.department.toLowerCase() === userDept.toLowerCase());
    const explicitBoardId = req.body.board_id ? String(req.body.board_id).trim() : "";
    const explicitProjectId = req.body.project_id ? String(req.body.project_id).trim() : "";
    const projectLinkedBoard = explicitProjectId
      ? db.boards?.find((b: any) => b.project_id === explicitProjectId)
      : null;
    const resolvedBoardId = explicitBoardId || projectLinkedBoard?.id || assigneeDivBoard?.id || userDivBoard?.id || db.boards?.[0]?.id || "brd_div_marketing";
    const targetBoard = db.boards?.find((b: any) => b.id === resolvedBoardId);
    const resolvedProjectId = explicitProjectId || targetBoard?.project_id || null;
    const resolvedDept = (explicitBoardId && targetBoard?.department)
      ? targetBoard.department
      : (req.body.department || targetBoard?.department || primaryAssigneeUser?.department || userDept || "Marketing");

    const divStatusMap = db.workspace?.division_task_statuses && typeof db.workspace.division_task_statuses === "object"
      ? db.workspace.division_task_statuses
      : {};
    const matchedDivStatusKey = Object.keys(divStatusMap).find(
      (k) => String(k || "").trim().toLowerCase() === String(resolvedDept || "").trim().toLowerCase()
    );
    const effectiveDivisionStatuses = (matchedDivStatusKey && Array.isArray(divStatusMap[matchedDivStatusKey]) && divStatusMap[matchedDivStatusKey].length > 0)
      ? divStatusMap[matchedDivStatusKey]
      : (db.workspace?.task_statuses || []);
    const validStatuses = effectiveDivisionStatuses
      .map((s: any) => (typeof s === "string" ? s : s?.key))
      .filter(Boolean);
    const allDivValidKeys = new Set<string>(validStatuses);
    (db.workspace?.task_statuses || []).forEach((s: any) => {
      const k = typeof s === "string" ? s : s?.key;
      if (k) allDivValidKeys.add(k);
    });
    const rawCreateStatus = String(req.body.status || "").trim();
    const rawCreateStatusLower = rawCreateStatus.toLowerCase().replace(/\s+/g, "_");
    const exactMatch = effectiveDivisionStatuses.find((s: any) => {
      const k = typeof s === "string" ? s : s?.key;
      return k && (k === rawCreateStatus || k.toLowerCase() === rawCreateStatusLower);
    });
    const normalizedCreateStatus = exactMatch
      ? (typeof exactMatch === "string" ? exactMatch : exactMatch.key)
      : ["done", "selesai", "completed", "complete"].includes(rawCreateStatusLower) ? "done"
      : ["in_review", "review", "approval"].includes(rawCreateStatusLower) ? "in_review"
      : ["in_progress", "on_progress", "progress", "sedang_dikerjakan", "ongoing"].includes(rawCreateStatusLower) ? "in_progress"
      : ["todo", "to_do", "open", "pending"].includes(rawCreateStatusLower) ? "todo"
      : rawCreateStatusLower;
    const resolvedStatus = normalizedCreateStatus && (allDivValidKeys.size === 0 || allDivValidKeys.has(normalizedCreateStatus))
      ? normalizedCreateStatus
      : (validStatuses[0] || "todo");

    const t: any = {
      comments: [],
      subtasks: [],
      attachments: [],
      activity: [initAct],
      progress,
      archived: false,
      reviewer_ids: reqIds,
      approvals: {
        needed: 2,
        approved_by: [],
        status: "pending"
      },
      ...req.body,
      ...(typeof req.body.description === "string"
        ? { description: externalizeInlineImagesInHtml(req.body.description) }
        : {}),
      id: newTaskId,
      number: nextTaskNum,
      number_str: taskNum,
      created_by: creatorId,
      checkpoints: cps,
      status: resolvedStatus,
      priority: req.body.priority || "medium",
      board_id: resolvedBoardId,
      project_id: resolvedProjectId,
      department: resolvedDept,
      requestor_id: reqIds[0] || creatorId,
      requestor_ids: reqIds,
      assignee_id: primaryAssigneeId,
      assignee_ids: immediateAssigneeIds,
      pending_assignees: [],
      start_date: req.body.start_date || createNowIso.slice(0, 10),
      created_at: createNowIso,
      updated_at: createNowIso
    };
    if (t.status === "done") {
      if (!t.completed_at) t.completed_at = t.created_at;
      t.deadline_compliance = t.deadline ? (new Date(t.completed_at) > new Date(t.deadline) ? "Overdue" : "On time") : "On time";
    } else {
      t.deadline_compliance = (t.deadline && new Date() > new Date(t.deadline)) ? "Overdue" : "In Progress";
    }
    if (!Array.isArray(t.activity) || t.activity.length === 0) {
      t.activity = [initAct];
    }

    // Only activate checkpoint notification if the active checkpoint already has an accepted (non-pending) assignee
    let pendingCpNotification: { targetUid: string; cpTitle: string } | null = null;
    if (Array.isArray(t.checkpoints) && t.checkpoints.length > 0) {
      const activeIdx = t.checkpoints.findIndex((c: any) => !c.done);
      if (activeIdx !== -1) {
        const activeCp = t.checkpoints[activeIdx];
        if (activeCp && activeCp.assignee_id && !pendingTargetSet.has(activeCp.assignee_id)) {
          activeCp.notified_ready_for = activeCp.assignee_id;
          t.collaborator_ids = Array.isArray(t.collaborator_ids) ? t.collaborator_ids : [];
          if (!t.collaborator_ids.includes(activeCp.assignee_id)) {
            t.collaborator_ids.push(activeCp.assignee_id);
          }
          pendingCpNotification = { targetUid: activeCp.assignee_id, cpTitle: activeCp.title || t.title };
        }
      }
    }

    db.tasks.unshift(t);
    db.activity.unshift(initAct);
    db.audit_logs.unshift({
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      actor_id: creatorId,
      actor_name: creatorName,
      action: `membuat tugas baru "${t.title}" (${t.number_str})`,
      created_at: new Date().toISOString()
    });

    // Send DM approval boxes (Terima / Tolak) to all invited assignees (other than creator)
    const newlyInvited = sendTaskAssignmentInvites(t, pendingTargetIds, curUser);
    if (newlyInvited.length > 0) {
      const invitedNames = newlyInvited.map((x) => x.name).join(", ");
      const invAct = {
        id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        actor_id: creatorId,
        action: `mengirim konfirmasi penugasan melalui pesan langsung ke ${invitedNames} (menunggu persetujuan)`,
        task_id: t.id,
        task_title: t.title,
        created_at: new Date().toISOString(),
      };
      t.activity.unshift(invAct);
      db.activity.unshift(invAct);
    }

    saveDbToFile(true);
    broadcast({ type: "tasks:changed", task: t });

    if (pendingCpNotification) {
      const readyMsg = `Task "${t.title}" sudah siap dikerjakan, Semangat ya..`;
      createNotification({
        user_id: pendingCpNotification.targetUid,
        title: `Checkpoint Siap Dikerjakan: ${pendingCpNotification.cpTitle}`,
        body: readyMsg,
        type: "checkpoint_ready",
        category: "tasks",
        actor_id: creatorId || CIRCLE_BOT_ID,
        link: `/tasks?task=${t.id}`,
        task_id: t.id
      });
      saveDbToFile(true);
    }

    res.json({ ...t, newly_invited_assignees: newlyInvited });
  });

  // CSV & JSON Task Import Endpoint (Super Admin only)
  const handleTaskImport = (req: any, res: any) => {
    const reqUser = getReqUser(req);
    if (!reqUser || reqUser.role !== "super_admin") {
      return res.status(403).json({ detail: "Hanya Super Admin yang diizinkan mengimpor tugas." });
    }
    syncDivisionsToBoards();
    const actorId = reqUser.user_id;
    const actorName = reqUser.name || "Super Admin";

    let items = req.body;
    const bodyBoardId = req.body && !Array.isArray(req.body) ? String(req.body.board_id || "").trim() : "";
    const bodyDept = req.body && !Array.isArray(req.body) ? String(req.body.department || "").trim() : "";

    if (items && !Array.isArray(items) && Array.isArray(items.items)) {
      items = items.items;
    }
    if (items && !Array.isArray(items) && Array.isArray(items.tasks)) {
      items = items.tasks;
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ detail: "Tidak ada data task yang valid untuk diimport." });
    }

    const humanUsers = (db.users || []).filter((u: any) => u && !u.is_bot && u.role !== "assistant" && u.user_id !== CIRCLE_BOT_ID);
    const resolveUserIds = (raw: any): string[] => {
      const tokens = Array.isArray(raw)
        ? raw.flatMap((x) => String(x || "").split(/[;,]/))
        : String(raw || "").split(/[;,]/);
      const out: string[] = [];
      tokens.forEach((tok) => {
        const q = String(tok || "").trim().toLowerCase();
        if (!q) return;
        const matched = humanUsers.find(
          (u: any) =>
            String(u.user_id || "").toLowerCase() === q ||
            String(u.email || "").toLowerCase() === q ||
            String(u.name || "").toLowerCase() === q ||
            String(u.name || "").split(" ")[0]?.toLowerCase() === q
        );
        if (matched && !out.includes(matched.user_id)) out.push(matched.user_id);
      });
      return out;
    };

    const findBoardByHint = (hint: any) => {
      const q = String(hint || "").trim().toLowerCase();
      if (!q) return null;
      const slug = q.replace(/[^a-z0-9]+/g, "_");
      return (db.boards || []).find(
        (b: any) =>
          String(b.id || "").toLowerCase() === q ||
          String(b.id || "").toLowerCase() === `brd_div_${slug}` ||
          String(b.department || "").trim().toLowerCase() === q ||
          String(b.name || "").trim().toLowerCase() === q
      ) || null;
    };

    const resolveLabelIds = (item: any): string[] => {
      if (Array.isArray(item.label_ids) && item.label_ids.length > 0) {
        return item.label_ids
          .map((lid: any) => {
            const q = String(lid || "").trim().toLowerCase();
            const found = (db.labels || []).find((l: any) => l.id?.toLowerCase() === q || l.name?.toLowerCase() === q);
            return found?.id || (String(lid).startsWith("lbl_") ? lid : null);
          })
          .filter(Boolean);
      }
      const rawBrand = item.brand || item.label || item.ip;
      if (!rawBrand) return [];
      const parts = Array.isArray(rawBrand) ? rawBrand : String(rawBrand).split(/[;,]/);
      return parts
        .map((p: any) => {
          const q = String(p || "").trim().toLowerCase();
          if (!q) return null;
          const found = (db.labels || []).find((l: any) => l.id?.toLowerCase() === q || l.name?.toLowerCase() === q);
          return found?.id || null;
        })
        .filter(Boolean);
    };

    const defaultBodyBoard = findBoardByHint(bodyBoardId) || findBoardByHint(bodyDept);
    const userDivBoard = findBoardByHint(reqUser?.department);

    const overrideBoard = Boolean(req.body?.override_board && defaultBodyBoard);
    const createdList: any[] = [];
    items.forEach((item, idx) => {
      if (!item || !item.title || !String(item.title).trim()) return;

      const matchedBoard = overrideBoard
        ? defaultBodyBoard
        : (
            findBoardByHint(item.board_id) ||
            findBoardByHint(item.board) ||
            findBoardByHint(item.department || item.divisi) ||
            defaultBodyBoard ||
            userDivBoard ||
            db.boards?.[0] ||
            null
          );

      const resolvedBoardId = matchedBoard?.id || bodyBoardId || db.boards?.[0]?.id || "brd_div_marketing";
      const resolvedDept = matchedBoard?.department || (overrideBoard ? bodyDept : (item.department || item.divisi || bodyDept)) || reqUser?.department || "Marketing";

      let resolvedAssignees = resolveUserIds(
        Array.isArray(item.assignee_ids) && item.assignee_ids.length
          ? item.assignee_ids
          : (item.assignee_id || item.assignee || item.assignees || "")
      );

      const resolvedRequestors = resolveUserIds(
        Array.isArray(item.requestor_ids) && item.requestor_ids.length
          ? item.requestor_ids
          : (item.requestor_id || item.requestor || item.created_by || "")
      );
      const finalReqIds = resolvedRequestors.length > 0 ? resolvedRequestors : [actorId];

      const importDivMap = db.workspace?.division_task_statuses && typeof db.workspace.division_task_statuses === "object"
        ? db.workspace.division_task_statuses
        : {};
      const matchedImportDivKey = Object.keys(importDivMap).find(
        (k) => String(k || "").trim().toLowerCase() === String(resolvedDept || "").trim().toLowerCase()
      );
      const workspaceStatuses = (matchedImportDivKey && Array.isArray(importDivMap[matchedImportDivKey]) && importDivMap[matchedImportDivKey].length > 0)
        ? importDivMap[matchedImportDivKey]
        : (Array.isArray(db.workspace?.task_statuses) ? db.workspace.task_statuses : []);
      const validStatuses = workspaceStatuses
        .map((s: any) => (typeof s === "string" ? s : s?.key))
        .filter(Boolean);
      const rawStatusSource = item.status !== undefined && item.status !== null && String(item.status).trim() !== ""
        ? item.status
        : (item.progress !== undefined && Number(String(item.progress).replace(/%/g, "").trim()) >= 100 ? "done" : "");
      const rawStatus = String(rawStatusSource || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
      const matchedWorkspaceStatus = workspaceStatuses.find((s: any) => {
        if (!s) return false;
        const k = String(typeof s === "string" ? s : s.key || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
        const n = String(typeof s === "string" ? s : s.name || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
        return rawStatus && (k === rawStatus || n === rawStatus);
      });
      const matchedWsKey = matchedWorkspaceStatus
        ? (typeof matchedWorkspaceStatus === "string" ? matchedWorkspaceStatus : matchedWorkspaceStatus.key)
        : "";
      const normalizedImportStatus =
        ["done", "selesai", "completed", "complete", "finish", "finished", "approved", "on_time"].includes(rawStatus) ? "done"
        : ["in_review", "review", "approval", "waiting_review", "waiting_approval", "menunggu_review", "menunggu_approval", "need_review", "inreview"].includes(rawStatus) ? "in_review"
        : ["in_progress", "on_progress", "progress", "sedang_dikerjakan", "sedang_berjalan", "ongoing", "doing", "working", "wip", "inprogress"].includes(rawStatus) ? "in_progress"
        : ["todo", "to_do", "open", "pending", "backlog"].includes(rawStatus) ? "todo"
        : (matchedWsKey || rawStatus);
      const standardStatusSet = new Set(["todo", "in_progress", "in_review", "done"]);
      let resolvedStatus =
        normalizedImportStatus && (validStatuses.length === 0 || validStatuses.includes(normalizedImportStatus) || standardStatusSet.has(normalizedImportStatus))
          ? normalizedImportStatus
          : (validStatuses[0] || "todo");

      let rawCps: any[] = [];
      if (Array.isArray(item.checkpoints)) {
        rawCps = item.checkpoints;
      } else if (typeof item.checkpoints === "string" && item.checkpoints.trim()) {
        try {
          const parsedCps = JSON.parse(item.checkpoints);
          if (Array.isArray(parsedCps)) rawCps = parsedCps;
        } catch {
          rawCps = item.checkpoints.split(/[;\n]/).map((s: string) => s.trim()).filter(Boolean);
        }
      }
      const tempCps = rawCps.map((cp: any, cpIdx: number) => {
        if (typeof cp === "string") {
          return { id: `cp_imp_${Date.now()}_${idx}_${cpIdx}`, title: cp, assignee_id: null, deadline: "", done: false };
        }
        const cpPic = cp.assignee_id ? (resolveUserIds(cp.assignee_id)[0] || cp.assignee_id) : null;
        return {
          id: cp.id || `cp_imp_${Date.now()}_${idx}_${cpIdx}`,
          title: cp.title || `Checkpoint ${cpIdx + 1}`,
          assignee_id: cpPic,
          unassigned: !!cp.unassigned,
          deadline: cp.deadline || "",
          done: !!cp.done,
          done_at: cp.done_at || null,
          done_by: cp.done_by || null
        };
      });

      const cpPics = tempCps.map((c: any) => c.assignee_id).filter(Boolean);
      if (resolvedAssignees.length === 0 && cpPics.length > 0) {
        resolvedAssignees = Array.from(new Set(cpPics));
      }
      const primaryAssignee = resolvedAssignees[0] || null;
      const normalizedCps = tempCps.map((c: any) =>
        !c.assignee_id && !c.unassigned && primaryAssignee
          ? { ...c, assignee_id: primaryAssignee }
          : c
      );
      const collabs = Array.from(new Set([...(Array.isArray(item.collaborator_ids) ? item.collaborator_ids : []), ...cpPics]));

      const rawApprovedInput =
        (Array.isArray(item.approvals?.approved_by) && item.approvals.approved_by.length > 0 ? item.approvals.approved_by : null) ||
        (Array.isArray(item.approval?.approved_by) && item.approval.approved_by.length > 0 ? item.approval.approved_by : null) ||
        item.approved_by ||
        [];
      const resolvedApprovedBy = resolveUserIds(rawApprovedInput);
      if (resolvedApprovedBy.length >= 2) {
        resolvedStatus = "done";
      }

      const rawAppStatus = String(item.approvals?.status || item.approval?.status || item.approval_status || "").trim().toLowerCase();
      const resolvedApprovalStatus =
        resolvedApprovedBy.length >= 2 || resolvedStatus === "done"
          ? "approved"
          : resolvedApprovedBy.length === 1
          ? "partial"
          : (["pending", "partial", "approved", "revised"].includes(rawAppStatus) ? rawAppStatus : "pending");
      const resolvedApprovals = {
        needed: 2,
        approved_by: resolvedApprovedBy,
        status: resolvedApprovalStatus,
      };

      const rawProgressNum =
        item.progress !== undefined && item.progress !== null && String(item.progress).trim() !== ""
          ? Number(String(item.progress).replace(/%/g, "").trim())
          : NaN;
      const doneCp = normalizedCps.filter((c: any) => c.done).length;
      let computedProgress: number;
      if (resolvedApprovedBy.length >= 2 || resolvedStatus === "done") {
        computedProgress = 100;
      } else if (normalizedCps.length > 0) {
        const cpPct = Math.round((doneCp / normalizedCps.length) * 100);
        computedProgress = doneCp > 0 ? cpPct : (Number.isFinite(rawProgressNum) ? Math.max(0, Math.min(100, Math.round(rawProgressNum))) : 0);
      } else if (Number.isFinite(rawProgressNum)) {
        computedProgress = Math.max(0, Math.min(100, Math.round(rawProgressNum)));
      } else if (resolvedApprovedBy.length === 1) {
        computedProgress = 50;
      } else {
        computedProgress = 0;
      }

      const taskNum = item.number_str || `TSK-${String(getNextTaskNumber(db.tasks)).padStart(3, "0")}`;
      const nowIso = new Date().toISOString();

      const t: any = {
        id: `tsk_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        number_str: taskNum,
        title: String(item.title).trim(),
        description: item.description || "",
        status: resolvedStatus,
        priority: ["low", "medium", "high", "urgent"].includes(String(item.priority || "").toLowerCase())
          ? String(item.priority).toLowerCase()
          : "medium",
        assignee_id: primaryAssignee,
        assignee_ids: resolvedAssignees,
        collaborator_ids: collabs,
        board_id: resolvedBoardId,
        department: resolvedDept,
        project_id: item.project_id || null,
        label_ids: resolveLabelIds(item),
        item_type: item.item_type || null,
        link_url: item.link_url || "",
        start_date: item.start_date || nowIso.slice(0, 10),
        submit_date: item.submit_date || null,
        deadline: item.deadline || new Date(Date.now() + 86400000 * 3).toISOString(),
        created_by: finalReqIds[0] || actorId,
        requestor_id: finalReqIds[0] || actorId,
        requestor_ids: finalReqIds,
        reviewer_ids: finalReqIds,
        approvals: resolvedApprovals,
        approval: resolvedApprovals,
        checkpoints: normalizedCps,
        progress: computedProgress,
        archived: false,
        comments: [],
        subtasks: Array.isArray(item.subtasks) ? item.subtasks : [],
        attachments: [],
        activity: [{
          id: `act_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
          actor_id: actorId,
          action: `mengimpor tugas "${String(item.title).trim()}" ke divisi ${resolvedDept}`,
          created_at: nowIso
        }],
        created_at: item.created_at || nowIso,
        updated_at: item.updated_at || nowIso,
        ...(resolvedStatus === "done"
          ? {
              completed_at: item.completed_at || item.submit_date || item.updated_at || nowIso,
              ...(item.completed_by || resolvedApprovedBy.length > 0
                ? { completed_by: item.completed_by || resolvedApprovedBy[resolvedApprovedBy.length - 1] }
                : {})
            }
          : {})
      };
      const impDeadline = t.deadline ? new Date(t.deadline) : null;
      const impDlValid = impDeadline && !isNaN(impDeadline.getTime());
      if (t.status === "done") {
        const compTime = new Date(t.completed_at || nowIso);
        t.deadline_compliance = impDlValid && compTime > impDeadline! ? "Overdue" : "On time";
      } else {
        t.deadline_compliance = impDlValid && new Date() > impDeadline! ? "Overdue" : "In Progress";
      }
      enforceTaskSaklekDone(t);
      db.tasks.unshift(t);
      createdList.push(t);
    });

    db.audit_logs.unshift({
      id: `log_${Date.now()}`,
      actor_id: actorId,
      actor_name: actorName,
      action: `mengimpor ${createdList.length} kartu tugas`,
      created_at: new Date().toISOString()
    });

    saveDbToFile(true);
    broadcast({ type: "tasks:changed" });
    res.json({ success: true, count: createdList.length, tasks: createdList });
  };

  app.post("/api/tasks/import-csv", handleTaskImport);
  app.post("/api/tasks/import", handleTaskImport);

  // Manual Trigger or Periodic Auto-Archive endpoint
  app.post("/api/tasks/auto-archive", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    if (!["super_admin", "workspace_admin", "department_manager", "project_manager"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Manajer yang dapat menjalankan auto-archive." });
    }
    const now = new Date();
    let archivedCount = 0;
    db.tasks.forEach((t: any) => {
      if (t.status === "done" && !t.archived) {
        t.archived = true;
        t.archived_at = t.archived_at || now.toISOString();
        t.archived_month = t.archived_month || now.toISOString().slice(0, 7);
        archivedCount++;
      }
    });
    saveDbToFile(true);
    broadcast({ type: "tasks:changed" });
    res.json({
      success: true,
      message: `Auto-archive mingguan berhasil dijalankan. ${archivedCount} kartu done diarsipkan.`,
      archived_count: archivedCount,
      schedule: "Setiap Minggu pukul 23:00 WIB"
    });
  });

  const getTaskArchiveMonthKey = (t: any): string => {
    const raw = t?.archived_month || (t?.archived_at || t?.completed_at || t?.created_at || "").slice(0, 7);
    return raw && raw.length >= 7 ? raw.slice(0, 7) : "unknown";
  };

  const formatArchiveMonthLabel = (monthKey: string): string => {
    if (!monthKey || monthKey.length < 7 || monthKey === "unknown") return "Lainnya / Tanpa Tanggal";
    const [yr, mo] = monthKey.split("-");
    const names: Record<string, string> = {
      "01": "Januari", "02": "Februari", "03": "Maret", "04": "April",
      "05": "Mei", "06": "Juni", "07": "Juli", "08": "Agustus",
      "09": "September", "10": "Oktober", "11": "November", "12": "Desember"
    };
    return `${names[mo] || mo} ${yr}`;
  };

  const enrichArchiveDeleteRequest = (r: any) => {
    const approverIds = Array.isArray(r.approved_by) ? r.approved_by : [];
    const approvers = approverIds.map((uid: string) => {
      const u = (db.users || []).find((x: any) => x.user_id === uid);
      return { user_id: uid, name: u?.name || "Admin", avatar: u?.avatar || u?.picture || "" };
    });
    return {
      ...r,
      approved_count: approverIds.length,
      needed: Number(r.needed || 2),
      approvers,
    };
  };

  // Multiple-select delete of archived tasks (or single delete via /api/tasks/:id)
  app.post("/api/tasks/archive/bulk-delete", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const targetIds = new Set(rawIds.map((x: any) => String(x)).filter(Boolean));
    if (targetIds.size === 0) {
      return res.status(400).json({ detail: "Pilih minimal 1 tugas arsip untuk dihapus." });
    }

    const isRequestor = (task: any, uid: string) => {
      const reqIds = Array.isArray(task?.requestor_ids) && task.requestor_ids.length > 0
        ? task.requestor_ids.filter(Boolean)
        : (task?.requestor_id ? [task.requestor_id] : (task?.created_by ? [task.created_by] : []));
      return reqIds.includes(uid);
    };

    const deletedIds: string[] = [];
    db.tasks = (db.tasks || []).filter((t: any) => {
      if (!t || !t.archived || !targetIds.has(String(t.id))) return true;
      if (!isTaskAccessible(t, reqUser)) return true;
      if (!isRequestor(t, reqUser.user_id)) return true;
      deletedIds.push(t.id);
      return false;
    });

    if (deletedIds.length === 0) {
      return res.status(403).json({ detail: "Hanya requestor yang dapat menghapus tugas. Tidak ada tugas arsip yang memenuhi izin penghapusan Anda." });
    }

    db.deleted_task_ids = Array.from(
      new Set([...(Array.isArray(db.deleted_task_ids) ? db.deleted_task_ids : []), ...deletedIds.map(String)])
    );

    db.audit_logs = db.audit_logs || [];
    db.audit_logs.unshift({
      id: `log_${Date.now()}`,
      actor_id: reqUser.user_id,
      actor_name: reqUser.name || "User",
      action: `menghapus ${deletedIds.length} tugas dari Arsip Tugas`,
      created_at: new Date().toISOString(),
    });

    saveDbToFile(true);
    broadcast({ type: "tasks:changed", deleted_ids: deletedIds });
    res.json({ success: true, deleted_count: deletedIds.length, deleted_ids: deletedIds });
  });

  app.get("/api/tasks/archive/delete-requests", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const active = (db.archive_delete_requests || [])
      .filter((r: any) => r && (r.status === "pending" || r.status === "partial"))
      .map(enrichArchiveDeleteRequest);
    res.json(active);
  });

  // Request deleting an entire month folder of archived tasks (requires >= 2 distinct approvals)
  app.post("/api/tasks/archive/delete-month", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });

    const month = String(req.body?.month || "").trim();
    if (!month) {
      return res.status(400).json({ detail: "Pilih folder bulan yang ingin dihapus." });
    }

    const monthTasks = (db.tasks || []).filter(
      (t: any) => t && t.archived === true && getTaskArchiveMonthKey(t) === month && isTaskAccessible(t, reqUser)
    );
    if (monthTasks.length === 0) {
      return res.status(404).json({ detail: "Tidak ada tugas arsip pada folder bulan tersebut." });
    }

    db.archive_delete_requests = Array.isArray(db.archive_delete_requests) ? db.archive_delete_requests : [];
    const existingPending = db.archive_delete_requests.find(
      (r: any) => r && r.month === month && (r.status === "pending" || r.status === "partial")
    );
    if (existingPending) {
      return res.json({ existing: true, request: enrichArchiveDeleteRequest(existingPending) });
    }

    const nowIso = new Date().toISOString();
    const monthLabel = formatArchiveMonthLabel(month);
    const reqObj: any = {
      id: `adr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      month,
      month_label: monthLabel,
      task_ids: monthTasks.map((t: any) => t.id),
      task_count: monthTasks.length,
      requested_by: reqUser.user_id,
      requested_by_name: reqUser.name || "Pengguna",
      needed: 2,
      approved_by: [],
      status: "pending",
      created_at: nowIso,
    };
    db.archive_delete_requests.unshift(reqObj);

    const eligibleApprovers = (db.users || []).filter(
      (u: any) =>
        u &&
        !u.is_bot &&
        u.role !== "assistant" &&
        u.status === "active" &&
        ["super_admin", "workspace_admin", "manager", "department_manager", "project_manager"].includes(u.role)
    );
    const fallbackTargets = (db.users || []).filter(
      (u: any) => u && !u.is_bot && u.role !== "assistant" && u.status === "active"
    );
    const notifyPool = eligibleApprovers.length >= 2 ? eligibleApprovers : fallbackTargets;
    notifyPool.forEach((u: any) => {
      if (u.user_id === reqUser.user_id) return;
      createNotification({
        user_id: u.user_id,
        title: `Approval Hapus Arsip ${monthLabel}`,
        body: `${reqUser.name || "Rekan tim"} mengajukan penghapusan seluruh arsip bulan ${monthLabel} (${monthTasks.length} tugas). Butuh minimal 2 approval.`,
        type: "archive_month_delete",
        category: "tasks",
        actor_id: reqUser.user_id,
        archive_request_id: reqObj.id,
        month,
        link: `/tasks?view=archive`,
        sender: sanitizeUser(reqUser),
      });
    });

    db.audit_logs = db.audit_logs || [];
    db.audit_logs.unshift({
      id: `log_${Date.now()}`,
      actor_id: reqUser.user_id,
      actor_name: reqUser.name || "User",
      action: `mengajukan hapus arsip 1 bulan penuh (${monthLabel}, ${monthTasks.length} tugas) — menunggu 2 approval`,
      created_at: nowIso,
    });

    saveDbToFile(true);
    const enriched = enrichArchiveDeleteRequest(reqObj);
    broadcast({ type: "archive_delete:changed", request: enriched });
    res.json({ success: true, existing: false, request: enriched });
  });

  app.post("/api/tasks/archive/delete-requests/:id/decision", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });

    db.archive_delete_requests = Array.isArray(db.archive_delete_requests) ? db.archive_delete_requests : [];
    const reqObj = db.archive_delete_requests.find((r: any) => r && r.id === req.params.id);
    if (!reqObj || (reqObj.status !== "pending" && reqObj.status !== "partial")) {
      return res.status(404).json({ detail: "Permintaan hapus arsip bulan tidak ditemukan atau sudah selesai." });
    }

    const decision = String(req.body?.decision || "").toLowerCase();
    if (!["approve", "reject"].includes(decision)) {
      return res.status(400).json({ detail: "Keputusan harus 'approve' atau 'reject'." });
    }

    const adminApproversCount = (db.users || []).filter(
      (u: any) => u && !u.is_bot && u.status === "active" && ["super_admin", "workspace_admin", "manager", "department_manager", "project_manager"].includes(u.role)
    ).length;
    const isAuthorized =
      ["super_admin", "workspace_admin", "manager", "department_manager", "project_manager"].includes(reqUser.role) || adminApproversCount < 2;
    if (!isAuthorized) {
      return res.status(403).json({ detail: "Hanya Super Admin, Workspace Admin, atau Manajer yang dapat meng-approve penghapusan 1 bulan arsip." });
    }

    const nowIso = new Date().toISOString();

    if (decision === "reject") {
      reqObj.status = "rejected";
      reqObj.rejected_by = reqUser.user_id;
      reqObj.rejected_by_name = reqUser.name || "Admin";
      reqObj.completed_at = nowIso;

      if (reqObj.requested_by && reqObj.requested_by !== reqUser.user_id) {
        createNotification({
          user_id: reqObj.requested_by,
          title: `Hapus Arsip ${reqObj.month_label} Ditolak`,
          body: `${reqUser.name || "Admin"} menolak permintaan penghapusan seluruh arsip bulan ${reqObj.month_label}.`,
          type: "archive_month_rejected",
          category: "tasks",
          actor_id: reqUser.user_id,
          link: `/tasks?view=archive`,
        });
      }

      saveDbToFile(true);
      const enriched = enrichArchiveDeleteRequest(reqObj);
      broadcast({ type: "archive_delete:changed", request: enriched });
      return res.json({ success: true, status: "rejected", executed: false, deleted_count: 0, request: enriched });
    }

    reqObj.approved_by = Array.isArray(reqObj.approved_by) ? reqObj.approved_by : [];
    if (!reqObj.approved_by.includes(reqUser.user_id)) {
      reqObj.approved_by.push(reqUser.user_id);
    }
    const needed = Number(reqObj.needed || 2);
    const approvedCount = reqObj.approved_by.length;

    if (approvedCount >= needed) {
      let deletedCount = 0;
      const monthDeletedIds: string[] = [];
      db.tasks = (db.tasks || []).filter((t: any) => {
        if (t && t.archived === true && getTaskArchiveMonthKey(t) === reqObj.month) {
          deletedCount++;
          if (t.id) monthDeletedIds.push(String(t.id));
          return false;
        }
        return true;
      });
      if (monthDeletedIds.length > 0) {
        db.deleted_task_ids = Array.from(
          new Set([...(Array.isArray(db.deleted_task_ids) ? db.deleted_task_ids : []), ...monthDeletedIds])
        );
      }
      reqObj.status = "approved";
      reqObj.executed = true;
      reqObj.deleted_count = deletedCount;
      reqObj.completed_at = nowIso;

      db.audit_logs = db.audit_logs || [];
      db.audit_logs.unshift({
        id: `log_${Date.now()}`,
        actor_id: reqUser.user_id,
        actor_name: reqUser.name || "Admin",
        action: `meng-approve (${approvedCount}/${needed}) dan menghapus arsip bulan ${reqObj.month_label} (${deletedCount} tugas)`,
        created_at: nowIso,
      });

      const notifySet = new Set([reqObj.requested_by, ...reqObj.approved_by].filter(Boolean));
      notifySet.forEach((uid: string) => {
        if (uid === reqUser.user_id) return;
        createNotification({
          user_id: uid,
          title: `Arsip ${reqObj.month_label} Dihapus`,
          body: `Approval ${approvedCount}/${needed} terpenuhi. Sebanyak ${deletedCount} tugas arsip bulan ${reqObj.month_label} telah dihapus permanen.`,
          type: "archive_month_deleted",
          category: "tasks",
          actor_id: reqUser.user_id,
          link: `/tasks?view=archive`,
        });
      });

      saveDbToFile(true);
      const enriched = enrichArchiveDeleteRequest(reqObj);
      broadcast({ type: "tasks:changed", deleted_ids: monthDeletedIds });
      broadcast({ type: "archive_delete:changed", request: enriched });
      return res.json({
        success: true,
        status: "approved",
        executed: true,
        approved_count: approvedCount,
        needed,
        deleted_count: deletedCount,
        deleted_ids: monthDeletedIds,
        request: enriched,
      });
    }

    reqObj.status = "partial";
    saveDbToFile(true);
    const enriched = enrichArchiveDeleteRequest(reqObj);
    broadcast({ type: "archive_delete:changed", request: enriched });
    res.json({
      success: true,
      status: "partial",
      executed: false,
      approved_count: approvedCount,
      needed,
      deleted_count: 0,
      request: enriched,
    });
  });

  app.post("/api/tasks/bulk", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const { ids, patch } = req.body || {};
    let updated = 0;
    if (Array.isArray(ids) && patch && typeof patch === "object") {
      ids.forEach((id: string) => {
        const t = db.tasks.find((x: any) => x.id === id);
        if (t && isTaskAccessible(t, reqUser)) {
          enforceTaskSaklekDone(t);
          const isLocked = getTaskApprovedList(t).length >= 2;
          const safePatch: any = { ...patch };
          if (isLocked) {
            if (safePatch.status !== undefined && safePatch.status !== "done") {
              delete safePatch.status;
              delete safePatch.progress;
              delete safePatch.completed_at;
              delete safePatch.completed_by;
            }
          }
          let bulkPendingInvites: string[] = [];
          if (safePatch.assignee_id !== undefined || safePatch.assignee_ids !== undefined) {
            const curActive = Array.isArray(t.assignee_ids) && t.assignee_ids.length ? t.assignee_ids : (t.assignee_id ? [t.assignee_id] : []);
            const curActiveSet = new Set(curActive);
            const rawRequestedBulk = Array.isArray(safePatch.assignee_ids)
              ? safePatch.assignee_ids.filter(Boolean)
              : (safePatch.assignee_id ? [safePatch.assignee_id] : []);
            const bulkBoard = resolveTaskTargetBoard(t.board_id, t.project_id, t.department);
            const allowedBulkSet = bulkBoard
              ? new Set<string>([...getBoardAllowedMemberIds(bulkBoard).allowedIds, ...curActive])
              : null;
            const requestedBulk = allowedBulkSet
              ? rawRequestedBulk.filter((uid: string) => allowedBulkSet.has(String(uid)))
              : rawRequestedBulk;
            if (rawRequestedBulk.length > 0 && requestedBulk.length === 0) {
              return;
            }
            const immediateBulk = requestedBulk.filter((uid: string) => uid === reqUser.user_id || curActiveSet.has(uid));
            bulkPendingInvites = requestedBulk.filter((uid: string) => uid !== reqUser.user_id && !curActiveSet.has(uid) && isHumanWorkspaceUser(uid));
            safePatch.assignee_ids = immediateBulk;
            safePatch.assignee_id = immediateBulk[0] || null;
          }
          Object.assign(t, safePatch);
          if (safePatch.assignee_id && Array.isArray(t.checkpoints)) {
            t.checkpoints = t.checkpoints.map((c: any) =>
              c && !c.assignee_id && !c.unassigned ? { ...c, assignee_id: safePatch.assignee_id } : c
            );
          }
          if (bulkPendingInvites.length > 0) {
            sendTaskAssignmentInvites(t, bulkPendingInvites, reqUser);
          }
          if (safePatch.archived) {
            t.archived_at = t.archived_at || new Date().toISOString();
            t.archived_month = t.archived_month || new Date().toISOString().slice(0, 7);
          }
          enforceTaskSaklekDone(t);
          t.updated_at = new Date().toISOString();
          updated++;
        }
      });
    }
    saveDbToFile(true);
    broadcast({ type: "tasks:changed" });
    res.json({ updated });
  });

  app.get("/api/tasks/export", (req, res) => {
    const user = getReqUser(req);
    if (!user || user.role !== "super_admin") {
      return res.status(403).json({ detail: "Hanya Super Admin yang diizinkan mengekspor tugas." });
    }
    const {
      project_id,
      board_id,
      assignee_id,
      priority,
      label,
      department,
      item_type,
      q,
      ids,
      view,
      archived,
      include_archived,
      report_year,
      report_month
    } = req.query;
    const includeArchivedOnly = view === "archived" || archived === "true";
    const includeAllArchiveStates = String(include_archived || "") === "true";
    const isTaskAssignedExport = (t: any, uid: string) => {
      if (!uid) return false;
      if (t.assignee_id === uid) return true;
      if (Array.isArray(t.assignee_ids) && t.assignee_ids.includes(uid)) return true;
      if (Array.isArray(t.collaborator_ids) && t.collaborator_ids.includes(uid)) return true;
      if (Array.isArray(t.checkpoints) && t.checkpoints.some((c: any) => c && c.assignee_id === uid)) return true;
      return false;
    };
    let list = db.tasks.filter((t: any) => {
      if (!isTaskAccessible(t, user)) return false;
      if (includeArchivedOnly) return Boolean(t.archived);
      if (includeAllArchiveStates) return true;
      return !t.archived;
    });
    if (!includeArchivedOnly && view) {
      if (view === "active") list = list.filter((t: any) => !t.archived && t.status !== "done");
      if (view === "completed") list = list.filter((t: any) => t.status === "done" || t.archived === true);
      if (view === "my" || view === "assigned") list = list.filter((t: any) => isTaskAssignedExport(t, user.user_id));
      if (view === "requested") list = list.filter((t: any) => t.created_by === user.user_id || (Array.isArray(t.requestor_ids) && t.requestor_ids.includes(user.user_id)));
      if (view === "today") {
        const todayStr = new Date().toISOString().slice(0, 10);
        list = list.filter((t: any) => t.deadline && String(t.deadline).slice(0, 10) === todayStr);
      }
      if (view === "overdue") {
        const now = new Date();
        list = list.filter((t: any) => !t.archived && t.status !== "done" && t.deadline && new Date(t.deadline) < now);
      }
    }
    if (ids) {
      const idSet = new Set(String(ids).split(",").map((s) => s.trim()).filter(Boolean));
      list = list.filter((t: any) => idSet.has(t.id));
    }
    if (project_id) {
      const linkedBoard = db.boards?.find((b: any) => b.project_id === project_id);
      list = list.filter((t: any) => t.project_id === project_id || (linkedBoard && t.board_id === linkedBoard.id));
    }
    if (board_id) list = list.filter((t: any) => t.board_id === board_id);
    if (department) list = list.filter((t: any) => String(t.department || "").toLowerCase() === String(department).toLowerCase());
    if (priority) list = list.filter((t: any) => String(t.priority || "").toLowerCase() === String(priority).toLowerCase());
    if (label) list = list.filter((t: any) => (t.label_ids || []).includes(label));
    if (item_type) list = list.filter((t: any) => String(t.item_type || "").toLowerCase() === String(item_type).toLowerCase());
    if (assignee_id) list = list.filter((t: any) => isTaskAssignedExport(t, String(assignee_id)));
    if (q) {
      const ql = String(q).toLowerCase();
      list = list.filter((t: any) =>
        (t.title || "").toLowerCase().includes(ql) ||
        (t.description || "").toLowerCase().includes(ql) ||
        (t.item_type || "").toLowerCase().includes(ql) ||
        (t.number_str || "").toLowerCase().includes(ql)
      );
    }
    if ((report_year && String(report_year) !== "all") || (report_month && String(report_month) !== "all")) {
      const targetYear = report_year && String(report_year) !== "all" ? String(report_year) : "";
      const targetMonth = report_month && String(report_month) !== "all" ? String(report_month).padStart(2, "0") : "";
      list = list.filter((t: any) => {
        const ym = resolveTaskReportYearMonth(t);
        if (!ym) return false;
        if (targetYear && ym.year !== targetYear) return false;
        if (targetMonth && ym.month !== targetMonth) return false;
        return true;
      });
    }

    const periodSuffix =
      report_year && String(report_year) !== "all"
        ? report_month && String(report_month) !== "all"
          ? `-${String(report_year)}-${String(report_month).padStart(2, "0")}`
          : `-${String(report_year)}`
        : "";

    res.setHeader("X-Record-Count", list.length);
    if (req.query.format === "json") {
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Content-Disposition", `attachment; filename="asli-tasks${periodSuffix}.json"`);
      return res.send(JSON.stringify(list, null, 2));
    }
    const getUserNames = (uIds: any[]) => (uIds || []).map((uid) => db.users.find((u: any) => u.user_id === uid)?.name || uid).filter(Boolean).join("; ");
    const esc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const headers = "ID,Number,Department,Board,Requestor,Assignee,Brand,Item,Title,Priority,Link,Deadline,Status,Progress,ApprovedBy,ApprovalStatus,StartDate,CompletedAt,Description,Checkpoints\n";
    const rows = list.map((t: any) => {
      const b = db.boards?.find((x: any) => x.id === t.board_id);
      const reqIds = Array.isArray(t.requestor_ids) && t.requestor_ids.length ? t.requestor_ids : (t.requestor_id ? [t.requestor_id] : (t.created_by ? [t.created_by] : []));
      const assIds = Array.isArray(t.assignee_ids) && t.assignee_ids.length ? t.assignee_ids : (t.assignee_id ? [t.assignee_id] : []);
      const brandNames = (t.label_ids || []).map((lid: string) => db.labels?.find((l: any) => l.id === lid)?.name || lid).join("; ");
      const approvedIds = getTaskApprovedList(t);
      const effectiveProgress =
        approvedIds.length >= 2 || t.status === "done"
          ? 100
          : Number(t.progress ?? (approvedIds.length === 1 ? 50 : 0));
      const approvalStatus = t.approvals?.status || t.approval?.status || (approvedIds.length >= 2 || t.status === "done" ? "approved" : approvedIds.length === 1 ? "partial" : "pending");
      const checkpointsJson = Array.isArray(t.checkpoints) && t.checkpoints.length > 0 ? JSON.stringify(t.checkpoints) : "";
      return [
        t.id,
        t.number_str || "",
        t.department || b?.department || "",
        b?.name || t.board_id || "",
        getUserNames(reqIds),
        getUserNames(assIds),
        brandNames,
        t.item_type || "",
        t.title || "",
        t.priority || "medium",
        t.link_url || "",
        t.deadline || "",
        t.status || "todo",
        effectiveProgress,
        getUserNames(approvedIds),
        approvalStatus,
        t.start_date || "",
        t.completed_at || "",
        t.description || "",
        checkpointsJson
      ].map(esc).join(",");
    }).join("\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="asli-tasks${periodSuffix}.csv"`);
    res.send(headers + rows);
  });

  app.get("/api/tasks/:id", (req, res) => {
    const user = getReqUser(req);
    if (!user?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const t = db.tasks.find((x: any) => x.id === req.params.id);
    if (!t) return res.status(404).json({ detail: "Task not found" });
    if (!isTaskAccessible(t, user)) {
      return res.status(403).json({ detail: "Akses ditolak. Tugas ini hanya dapat diakses oleh divisi terkait atau anggota terundang." });
    }
    const rawBoard = db.boards?.find((b: any) => b.id === t.board_id) || db.boards?.[0] || null;
    const boardScopeInfo = rawBoard ? getBoardAllowedMemberIds(rawBoard) : null;
    const board = rawBoard && boardScopeInfo ? {
      ...rawBoard,
      all_workspace_members: false,
      allowed_member_ids: boardScopeInfo.allowedIds,
      linked_group_member_ids: boardScopeInfo.groupMemberIds,
      linked_group_name: boardScopeInfo.linkedGroupName,
      member_ids: boardScopeInfo.allowedIds,
    } : null;
    const reqIds = Array.isArray(t.requestor_ids) && t.requestor_ids.length
      ? t.requestor_ids
      : (t.requestor_id ? [t.requestor_id] : (t.created_by ? [t.created_by] : []));

    const healedDetail = enforceTaskSaklekDone(t);
    const mergedApproved = getTaskApprovedList(t);
    const syncedApprovals = t.approvals;
    if (mergedApproved.length === 1 && (!Array.isArray(t.checkpoints) || t.checkpoints.length === 0) && (Number(t.progress) || 0) < 50) {
      t.progress = 50;
    }
    if (healedDetail) saveDbToFile();

    res.json({
      ...t,
      approvals: syncedApprovals,
      approval: syncedApprovals,
      requestor_ids: reqIds,
      requestor_id: reqIds[0] || t.created_by || null,
      board,
    });
  });

  app.patch("/api/tasks/:id", (req, res) => {
    const user = getReqUser(req);
    if (!user?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const t = db.tasks.find((x: any) => x.id === req.params.id);
    if (!t) return res.status(404).json({ detail: "Task not found" });
    if (!isTaskAccessible(t, user)) {
      return res.status(403).json({ detail: "Akses ditolak. Anda tidak memiliki izin untuk mengedit tugas divisi lain." });
    }
    enforceTaskSaklekDone(t);
    const isLockedByApproval = getTaskApprovedList(t).length >= 2;
    const getTaskDivisionStatuses = () => {
      const divMap = db.workspace?.division_task_statuses && typeof db.workspace.division_task_statuses === "object"
        ? db.workspace.division_task_statuses
        : {};
      const tBoard = t.board_id ? db.boards?.find((b: any) => b.id === t.board_id) : null;
      const divName = String(t.department || tBoard?.department || "").trim().toLowerCase();
      const matchedKey = divName
        ? Object.keys(divMap).find((k) => String(k || "").trim().toLowerCase() === divName)
        : undefined;
      if (matchedKey && Array.isArray(divMap[matchedKey]) && divMap[matchedKey].length > 0) {
        return divMap[matchedKey];
      }
      return Array.isArray(db.workspace?.task_statuses) ? db.workspace.task_statuses : [];
    };
    const isTaskStatusDone = (key: string | null | undefined) => {
      if (!key) return false;
      if (key === "done") return true;
      const divSt = getTaskDivisionStatuses();
      const found = divSt.find((s: any) => (typeof s === "string" ? s : s?.key) === key);
      if (found && typeof found === "object" && found.is_done) return true;
      const wsSt = (db.workspace?.task_statuses || []).find((s: any) => (typeof s === "string" ? s : s?.key) === key);
      return Boolean(wsSt && typeof wsSt === "object" && wsSt.is_done);
    };
    if (isLockedByApproval && req.body?.status !== undefined && !isTaskStatusDone(req.body.status)) {
      return res.status(409).json({
        detail: "Tugas sudah mencapai 2/2 Approval (100%) dan terkunci saklek di Done."
      });
    }

    const actorId = user.user_id;
    const actorName = user.name || "Anggota Tim";
    const getUserName = (uid: string | null | undefined) => {
      if (!uid) return "Belum ditentukan";
      const found = db.users.find((u: any) => u.user_id === uid || u.email === uid);
      if (found?.name) return found.name;
      if (/^user_[a-z0-9_]+$/i.test(String(uid))) return "Anggota Tim";
      return String(uid);
    };
    const joinListNatural = (items: string[]) => {
      if (items.length === 0) return "";
      if (items.length === 1) return items[0];
      if (items.length === 2) return `${items[0]} & ${items[1]}`;
      return `${items.slice(0, -1).join(", ")}, & ${items[items.length - 1]}`;
    };
    const formatDateHuman = (isoOrDate: string | null | undefined) => {
      if (!isoOrDate) return "tanpa tenggat";
      const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
      const m = String(isoOrDate).match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
      if (!m) return String(isoOrDate);
      const mon = months[Number(m[2]) - 1] || m[2];
      return m[4] && m[5] ? `${Number(m[3])} ${mon} ${m[1]}, ${m[4]}:${m[5]}` : `${Number(m[3])} ${mon} ${m[1]}`;
    };
    const getStatusName = (key: string | null | undefined) => {
      if (!key) return "—";
      const divMatch = getTaskDivisionStatuses().find((s: any) => (typeof s === "string" ? s : s?.key) === key);
      if (divMatch) return typeof divMatch === "string" ? divMatch : (divMatch.name || key);
      const wsMatch = (db.workspace?.task_statuses || []).find((s: any) => (typeof s === "string" ? s : s?.key) === key);
      if (wsMatch) return typeof wsMatch === "string" ? wsMatch : (wsMatch.name || key);
      return db.statuses?.find((s: any) => s.key === key)?.name || key;
    };
    const getBoardName = (bid: string | null | undefined) => {
      if (!bid) return "—";
      return db.boards?.find((b: any) => b.id === bid)?.name || bid;
    };
    const getProjectName = (pid: string | null | undefined) => {
      if (!pid) return "Tanpa Proyek";
      return db.projects?.find((p: any) => p.id === pid)?.name || pid;
    };
    const getLabelNames = (lids: string[] | undefined) => {
      if (!Array.isArray(lids) || !lids.length) return "Kosong";
      return lids.map((id) => db.labels?.find((l: any) => l.id === id)?.name || id).join(", ");
    };
    const stripHtml = (html: string | undefined | null) => String(html || "").replace(/<[^>]*>?/gm, "").trim();

    const recordTaskActivity = (action: string, detail?: string, changes?: { field?: string; from?: any; to?: any }, auditActionOverride?: string) => {
      const nowIso = new Date().toISOString();
      const act = {
        id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        actor_id: actorId,
        action,
        detail,
        changes,
        task_id: t.id,
        task_title: t.title,
        created_at: nowIso
      };
      t.activity = Array.isArray(t.activity) ? t.activity : [];
      t.activity.unshift(act);
      db.activity.unshift(act);
      const taskRef = t.number_str || t.title;
      const auditText = auditActionOverride || `${action} pada ${taskRef}${detail ? ` — ${detail}` : ""}`;
      db.audit_logs.unshift({
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        actor_id: actorId,
        actor_name: actorName,
        action: auditText,
        created_at: nowIso
      });
    };

    // Enforce strict board-group / board-invited member scoping for newly added Requestor, Assignee, & Checkpoint PICs
    const targetPatchBoard = resolveTaskTargetBoard(
      req.body.board_id !== undefined ? req.body.board_id : t.board_id,
      req.body.project_id !== undefined ? req.body.project_id : t.project_id,
      req.body.department !== undefined ? req.body.department : t.department
    );
    if (targetPatchBoard) {
      const existingReqIds = Array.isArray(t.requestor_ids)
        ? t.requestor_ids
        : (t.requestor_id ? [t.requestor_id] : (t.created_by ? [t.created_by] : []));
      const existingAssIds = Array.isArray(t.assignee_ids)
        ? t.assignee_ids
        : (t.assignee_id ? [t.assignee_id] : []);
      const existingCpIds = Array.isArray(t.checkpoints)
        ? t.checkpoints.map((c: any) => c?.assignee_id).filter(Boolean)
        : [];
      const incomingReqIds = Array.isArray(req.body.requestor_ids)
        ? req.body.requestor_ids
        : (req.body.requestor_id ? [req.body.requestor_id] : []);
      const incomingAssIds = Array.isArray(req.body.assignee_ids)
        ? req.body.assignee_ids
        : (req.body.assignee_id ? [req.body.assignee_id] : []);
      const incomingCpIds = Array.isArray(req.body.checkpoints)
        ? req.body.checkpoints.map((c: any) => c?.assignee_id).filter(Boolean)
        : [];
      const badReq = findDisallowedBoardParticipants(targetPatchBoard, incomingReqIds, existingReqIds);
      const badAss = findDisallowedBoardParticipants(
        targetPatchBoard,
        [...incomingAssIds, ...incomingCpIds],
        [...existingAssIds, ...existingCpIds]
      );
      if (badReq.length > 0 || badAss.length > 0) {
        return res.status(400).json({
          detail: "Requestor dan Assignee hanya dapat dipilih dari anggota 1 grup yang sama atau orang yang di-invite ke board ini.",
        });
      }
    }

    // Reviewer otomatis sinkron dengan requestor + normalize requestor_id
    if (Array.isArray(req.body.requestor_ids)) {
      req.body.reviewer_ids = req.body.requestor_ids;
      req.body.requestor_id = req.body.requestor_ids[0] || t.created_by || null;
    }

    // 1. Title change
    if (req.body.title !== undefined && req.body.title !== t.title) {
      const taskRef = t.number_str || t.title;
      recordTaskActivity(
        `mengganti judul tugas menjadi "${req.body.title}"`,
        `Judul sebelumnya: "${t.title || "—"}"`,
        { field: "title", from: t.title, to: req.body.title },
        `mengganti judul ${taskRef} menjadi "${req.body.title}"`
      );
    }

    // 2. Brief / Description change
    if (req.body.description !== undefined && req.body.description !== t.description) {
      const oldBrief = stripHtml(t.description);
      const newBrief = stripHtml(req.body.description);
      if (oldBrief !== newBrief) {
        const taskRef = t.number_str || t.title;
        const summaryText = newBrief
          ? (oldBrief ? `"${newBrief.slice(0, 140)}${newBrief.length > 140 ? "…" : ""}"` : `"${newBrief.slice(0, 150)}${newBrief.length > 150 ? "…" : ""}"`)
          : "Deskripsi dikosongkan";
        recordTaskActivity(
          oldBrief ? `memperbarui brief tugas` : `menambahkan brief tugas`,
          summaryText,
          { field: "description", from: oldBrief || "Kosong", to: newBrief || "Kosong" },
          oldBrief ? `memperbarui brief tugas ${taskRef}` : `menambahkan brief pada ${taskRef}`
        );
      }
    }

    // 3. Status change
    if (req.body.status !== undefined && req.body.status !== t.status) {
      const taskRef = t.number_str || t.title;
      recordTaskActivity(
        `memindahkan status dari ${getStatusName(t.status)} ke ${getStatusName(req.body.status)}`,
        undefined,
        { field: "status", from: getStatusName(t.status), to: getStatusName(req.body.status) },
        `memindahkan status ${taskRef} dari ${getStatusName(t.status)} ke ${getStatusName(req.body.status)}`
      );
    }

    // 4. Priority change
    if (req.body.priority !== undefined && req.body.priority !== t.priority) {
      const pNames: Record<string, string> = { low: "Rendah", medium: "Sedang", high: "Tinggi", urgent: "Mendesak" };
      const newP = pNames[String(req.body.priority || "").toLowerCase()] || req.body.priority;
      const taskRef = t.number_str || t.title;
      recordTaskActivity(
        `mengubah prioritas menjadi ${newP}`,
        undefined,
        { field: "priority", from: t.priority, to: req.body.priority },
        `mengubah prioritas ${taskRef} menjadi ${newP}`
      );
    }

    // 5. Board change
    if (req.body.board_id !== undefined && req.body.board_id !== t.board_id) {
      const taskRef = t.number_str || t.title;
      recordTaskActivity(
        `memindahkan tugas ke board ${getBoardName(req.body.board_id)}`,
        undefined,
        { field: "board_id", from: getBoardName(t.board_id), to: getBoardName(req.body.board_id) },
        `memindahkan ${taskRef} ke board ${getBoardName(req.body.board_id)}`
      );
    }

    // 6. Project change
    if (req.body.project_id !== undefined && req.body.project_id !== t.project_id) {
      const taskRef = t.number_str || t.title;
      recordTaskActivity(
        `menautkan tugas ke proyek ${getProjectName(req.body.project_id)}`,
        undefined,
        { field: "project_id", from: getProjectName(t.project_id), to: getProjectName(req.body.project_id) },
        `menautkan ${taskRef} ke proyek ${getProjectName(req.body.project_id)}`
      );
    }

    // 7. Department change
    if (req.body.department !== undefined && req.body.department !== (t.department || "")) {
      const taskRef = t.number_str || t.title;
      recordTaskActivity(
        `memindahkan tugas ke divisi ${req.body.department || "Umum"}`,
        undefined,
        { field: "department", from: t.department || "Kosong", to: req.body.department || "Kosong" },
        `memindahkan ${taskRef} ke divisi ${req.body.department || "Umum"}`
      );
    }

    // 8. Item type change
    if (req.body.item_type !== undefined && req.body.item_type !== (t.item_type || "")) {
      const taskRef = t.number_str || t.title;
      recordTaskActivity(
        `mengubah jenis tugas menjadi ${req.body.item_type || "Standar"}`,
        undefined,
        { field: "item_type", from: t.item_type || "Kosong", to: req.body.item_type || "Kosong" },
        `mengubah jenis ${taskRef} menjadi ${req.body.item_type || "Standar"}`
      );
    }

    // 9. Link file/folder change
    if (req.body.link_url !== undefined && req.body.link_url !== (t.link_url || "")) {
      const taskRef = t.number_str || t.title;
      recordTaskActivity(
        req.body.link_url ? `melampirkan tautan baru` : `menghapus tautan file`,
        req.body.link_url ? `${req.body.link_url}` : undefined,
        { field: "link_url", from: t.link_url || "Kosong", to: req.body.link_url || "Kosong" },
        req.body.link_url ? `melampirkan tautan pada ${taskRef}` : `menghapus tautan dari ${taskRef}`
      );
    }

    // 10. Deadline change
    if (req.body.deadline !== undefined && req.body.deadline !== t.deadline) {
      const oldDl = formatDateHuman(t.deadline);
      const newDl = formatDateHuman(req.body.deadline);
      const taskRef = t.number_str || t.title;
      recordTaskActivity(
        newDl === "tanpa tenggat" ? `menghapus tenggat waktu` : `mengatur deadline ke ${newDl}`,
        undefined,
        { field: "deadline", from: oldDl, to: newDl },
        newDl === "tanpa tenggat" ? `menghapus tenggat waktu ${taskRef}` : `mengatur deadline ${taskRef} ke ${newDl}`
      );
    }

    // 11. Start date change
    if (req.body.start_date !== undefined && req.body.start_date !== (t.start_date || null)) {
      const newStart = formatDateHuman(req.body.start_date);
      const taskRef = t.number_str || t.title;
      recordTaskActivity(
        `mengatur tanggal mulai ke ${newStart}`,
        undefined,
        { field: "start_date", from: t.start_date || "Kosong", to: req.body.start_date || "Kosong" },
        `mengatur tanggal mulai ${taskRef} ke ${newStart}`
      );
    }

    // 12. Submit date change
    if (req.body.submit_date !== undefined && req.body.submit_date !== (t.submit_date || null)) {
      const newSub = formatDateHuman(req.body.submit_date);
      const taskRef = t.number_str || t.title;
      recordTaskActivity(
        `mengatur tanggal submit ke ${newSub}`,
        undefined,
        { field: "submit_date", from: t.submit_date || "Kosong", to: req.body.submit_date || "Kosong" },
        `mengatur tanggal submit ${taskRef} ke ${newSub}`
      );
    }

    // 13. IP / Brand labels change
    if (Array.isArray(req.body.label_ids)) {
      const oldL = JSON.stringify([...(t.label_ids || [])].sort());
      const newL = JSON.stringify([...req.body.label_ids].sort());
      if (oldL !== newL) {
        const taskRef = t.number_str || t.title;
        const newLabelsText = getLabelNames(req.body.label_ids);
        recordTaskActivity(
          newLabelsText === "Kosong" ? `menghapus semua label` : `memperbarui label menjadi ${newLabelsText}`,
          undefined,
          { field: "label_ids", from: getLabelNames(t.label_ids), to: newLabelsText },
          newLabelsText === "Kosong" ? `menghapus label dari ${taskRef}` : `memperbarui label ${taskRef} menjadi ${newLabelsText}`
        );
      }
    }

    // 14. Card color / style change
    if (req.body.card_color !== undefined && req.body.card_color !== t.card_color) {
      const taskRef = t.number_str || t.title;
      recordTaskActivity(
        req.body.card_color ? `mengganti warna kartu` : `mengembalikan warna kartu default`,
        undefined,
        { field: "card_color", from: t.card_color || "Default", to: req.body.card_color || "Default" },
        req.body.card_color ? `mengganti warna kartu ${taskRef}` : `mengembalikan warna kartu ${taskRef} ke standar`
      );
    }
    if (req.body.card_style !== undefined && req.body.card_style !== t.card_style) {
      const taskRef = t.number_str || t.title;
      recordTaskActivity(
        `mengganti gaya tampilan kartu`,
        undefined,
        { field: "card_style", from: t.card_style || "bar", to: req.body.card_style },
        `mengganti gaya tampilan kartu ${taskRef}`
      );
    }

    // 15. Requestor change
    if (Array.isArray(req.body.requestor_ids)) {
      const oldIds = Array.isArray(t.requestor_ids) ? t.requestor_ids : [];
      const newIds = req.body.requestor_ids.filter(Boolean);
      const oldSet = new Set(oldIds);
      const newSet = new Set(newIds);
      const addedNames = newIds.filter((id: string) => !oldSet.has(id)).map(getUserName);
      const removedNames = oldIds.filter((id: string) => !newSet.has(id)).map(getUserName);
      const oldReq = oldIds.map(getUserName).join(", ") || "Kosong";
      const newReq = newIds.map(getUserName).join(", ") || "Kosong";
      if (oldReq !== newReq) {
        const taskRef = t.number_str || t.title;
        let humanReqMsg = `mengubah pemohon menjadi ${newReq}`;
        if (newIds.length === 0) {
          humanReqMsg = `mengosongkan daftar pemohon`;
        } else if (addedNames.length > 0 && removedNames.length === 0) {
          humanReqMsg = `menambahkan ${joinListNatural(addedNames)} sebagai pemohon`;
        } else if (removedNames.length > 0 && addedNames.length === 0) {
          humanReqMsg = `menghapus ${joinListNatural(removedNames)} dari daftar pemohon`;
        } else if (oldIds.length === 0) {
          humanReqMsg = `menetapkan ${joinListNatural(newIds.map(getUserName))} sebagai pemohon`;
        }
        recordTaskActivity(
          humanReqMsg,
          undefined,
          { field: "requestor_ids", from: oldReq, to: newReq },
          `${humanReqMsg} pada ${taskRef}`
        );
      }
    }

    // 16. Attachments change
    if (Array.isArray(req.body.attachments)) {
      const oldAtt = t.attachments || [];
      const newAtt = req.body.attachments;
      if (newAtt.length > oldAtt.length) {
        const added = newAtt.filter((na: any) => !oldAtt.some((oa: any) => oa.id === na.id));
        const names = added.map((a: any) => a.name || "File").join(", ");
        recordTaskActivity(`menambahkan lampiran file "${names}"`, `Total lampiran: ${newAtt.length}`);
      } else if (newAtt.length < oldAtt.length) {
        const removed = oldAtt.filter((oa: any) => !newAtt.some((na: any) => na.id === oa.id));
        const names = removed.map((a: any) => a.name || "File").join(", ");
        recordTaskActivity(`menghapus lampiran file "${names}"`, `Total lampiran: ${newAtt.length}`);
      }
    }

    const cpAddedCollaborators: string[] = [];
    const oldAssigneesEarly: string[] = Array.isArray(t.assignee_ids) && t.assignee_ids.length ? t.assignee_ids : (t.assignee_id ? [t.assignee_id] : []);
    const oldAssigneeEarlySet = new Set(oldAssigneesEarly);
    const pendingAssignInviteIds: string[] = [];

    // Withhold any newly requested assignees (other than actorId & already-accepted assignees) until they accept via DM approval box
    if (req.body.assignee_ids !== undefined || req.body.assignee_id !== undefined) {
      const requestedList: string[] = Array.isArray(req.body.assignee_ids)
        ? req.body.assignee_ids.filter(Boolean)
        : (req.body.assignee_id ? [req.body.assignee_id] : []);
      const immediateList: string[] = [];
      requestedList.forEach((uid: string) => {
        if (uid === actorId || oldAssigneeEarlySet.has(uid)) {
          if (!immediateList.includes(uid)) immediateList.push(uid);
        } else if (isHumanWorkspaceUser(uid)) {
          if (!pendingAssignInviteIds.includes(uid)) pendingAssignInviteIds.push(uid);
        }
      });
      req.body.assignee_ids = immediateList;
      req.body.assignee_id = immediateList[0] || null;
    }

    const activeAfterPatchSet = new Set<string>(
      req.body.assignee_ids !== undefined
        ? (Array.isArray(req.body.assignee_ids) ? req.body.assignee_ids.filter(Boolean).map(String) : [])
        : oldAssigneesEarly
    );

    // 17. Checkpoint granular tracking (add, delete, rename, PIC change, deadline change, done/undone)
    if (Array.isArray(req.body.checkpoints)) {
      const oldCheckpoints = t.checkpoints || [];
      const effectiveTaskAssignees: string[] = Array.from(activeAfterPatchSet);
      const effectivePrimaryAssignee = effectiveTaskAssignees[0] || null;
      const patchNowIso = new Date().toISOString();
      const newCheckpoints = req.body.checkpoints.map((nc: any) => {
        if (!nc || typeof nc !== "object") return nc;
        const oldCp = oldCheckpoints.find((oc: any) => oc.id === nc.id);
        const isNewCp = !oldCp;
        let updated = { ...nc };
        // If checkpoint assigns a newly invited user who hasn't accepted yet, store as pending_assignee_id
        if (
          updated.assignee_id &&
          updated.assignee_id !== actorId &&
          !activeAfterPatchSet.has(updated.assignee_id) &&
          oldCp?.assignee_id !== updated.assignee_id &&
          isHumanWorkspaceUser(updated.assignee_id)
        ) {
          if (!pendingAssignInviteIds.includes(updated.assignee_id)) {
            pendingAssignInviteIds.push(updated.assignee_id);
          }
          updated.pending_assignee_id = updated.assignee_id;
          updated.assignee_id = null;
        }
        if (isNewCp && !updated.assignee_id && !updated.pending_assignee_id && !updated.unassigned && effectivePrimaryAssignee) {
          updated = { ...updated, assignee_id: effectivePrimaryAssignee };
        }
        if (updated.done && !oldCp?.done && !updated.done_at) {
          updated = { ...updated, done_at: patchNowIso };
        }
        return updated;
      });
      const nextActiveStageIdx = newCheckpoints.findIndex((c: any) => c && !c.done);
      if (nextActiveStageIdx !== -1 && !newCheckpoints[nextActiveStageIdx].started_at) {
        newCheckpoints[nextActiveStageIdx] = { ...newCheckpoints[nextActiveStageIdx], started_at: patchNowIso };
      }
      req.body.checkpoints = newCheckpoints;
      if (effectiveTaskAssignees.length === 0 && req.body.assignee_ids === undefined && req.body.assignee_id === undefined) {
        const cpPics = newCheckpoints.map((c: any) => c?.assignee_id).filter(Boolean);
        if (cpPics.length > 0) {
          const uniq = Array.from(new Set(cpPics));
          req.body.assignee_ids = uniq;
          req.body.assignee_id = uniq[0];
        }
      }

      // Added checkpoints
      const addedCps = newCheckpoints.filter((nc: any) => !oldCheckpoints.some((oc: any) => oc.id === nc.id));
      if (addedCps.length === 1) {
        const cpName = addedCps[0].title || 'Tahap Baru';
        const picName = addedCps[0].assignee_id ? getUserName(addedCps[0].assignee_id) : "";
        const taskRef = t.number_str || t.title;
        recordTaskActivity(
          `menambahkan tahap "${cpName}"`,
          picName ? `PIC: ${picName}` : undefined,
          undefined,
          picName ? `menambahkan tahap "${cpName}" di ${taskRef} untuk ${picName}` : `menambahkan tahap "${cpName}" di ${taskRef}`
        );
      } else if (addedCps.length > 1) {
        const taskRef = t.number_str || t.title;
        recordTaskActivity(
          `menambahkan ${addedCps.length} tahap baru`,
          addedCps.map((c: any) => c.title).join(", "),
          undefined,
          `menambahkan ${addedCps.length} tahap baru pada ${taskRef}`
        );
      }

      // Removed checkpoints
      const removedCps = oldCheckpoints.filter((oc: any) => !newCheckpoints.some((nc: any) => nc.id === oc.id));
      removedCps.forEach((rc: any) => {
        const taskRef = t.number_str || t.title;
        recordTaskActivity(
          `menghapus tahap "${rc.title || 'Tahap'}"`,
          undefined,
          undefined,
          `menghapus tahap "${rc.title || 'Tahap'}" dari ${taskRef}`
        );
      });

      // Modified existing checkpoints
      newCheckpoints.forEach((newCp: any) => {
        if (newCp.assignee_id && !cpAddedCollaborators.includes(newCp.assignee_id)) {
          cpAddedCollaborators.push(newCp.assignee_id);
        }
        const oldCp = oldCheckpoints.find((c: any) => c.id === newCp.id);
        if (!oldCp) return;
        const taskRef = t.number_str || t.title;

        if (newCp.done && !oldCp.done) {
          recordTaskActivity(
            `menyelesaikan tahap "${newCp.title || 'Tahap'}"`,
            undefined,
            undefined,
            `menyelesaikan tahap "${newCp.title || 'Tahap'}" di ${taskRef}`
          );
        } else if (!newCp.done && oldCp.done) {
          recordTaskActivity(
            `membuka kembali tahap "${newCp.title || 'Tahap'}"`,
            undefined,
            undefined,
            `membuka kembali tahap "${newCp.title || 'Tahap'}" di ${taskRef}`
          );
        }

        if (newCp.title !== oldCp.title) {
          recordTaskActivity(
            `mengubah nama tahap menjadi "${newCp.title}"`,
            `Sebelumnya: "${oldCp.title}"`,
            { field: "checkpoint_title", from: oldCp.title, to: newCp.title },
            `mengubah nama tahap menjadi "${newCp.title}" pada ${taskRef}`
          );
        }

        if ((newCp.assignee_id || null) !== (oldCp.assignee_id || null)) {
          const newPic = newCp.assignee_id ? getUserName(newCp.assignee_id) : "";
          recordTaskActivity(
            newPic ? `menunjuk ${newPic} sebagai PIC tahap "${newCp.title}"` : `melepas PIC pada tahap "${newCp.title}"`,
            undefined,
            { field: "checkpoint_pic", from: getUserName(oldCp.assignee_id), to: getUserName(newCp.assignee_id) },
            newPic ? `menunjuk ${newPic} sebagai PIC tahap "${newCp.title}" di ${taskRef}` : `melepas PIC tahap "${newCp.title}" di ${taskRef}`
          );
        }

        if ((newCp.deadline || "") !== (oldCp.deadline || "")) {
          const newCpDl = formatDateHuman(newCp.deadline);
          recordTaskActivity(
            newCpDl === "tanpa tenggat" ? `menghapus deadline tahap "${newCp.title}"` : `mengatur deadline tahap "${newCp.title}" ke ${newCpDl}`,
            undefined,
            { field: "checkpoint_deadline", from: oldCp.deadline || "Kosong", to: newCp.deadline || "Kosong" },
            newCpDl === "tanpa tenggat" ? `menghapus deadline tahap "${newCp.title}" di ${taskRef}` : `mengatur deadline tahap "${newCp.title}" ke ${newCpDl} di ${taskRef}`
          );
        }
      });

      // Recalculate progress percentage and auto-sync status when checkpoints complete
      const doneTotal = newCheckpoints.filter((c: any) => c.done).length;
      if (isLockedByApproval) {
        req.body.progress = 100;
        req.body.status = "done";
        req.body.completed_at = t.completed_at || patchNowIso;
      } else {
        req.body.progress = newCheckpoints.length > 0 ? Math.round((doneTotal / newCheckpoints.length) * 100) : (t.status === "done" ? 100 : 0);
        if (newCheckpoints.length > 0 && req.body.status === undefined) {
          if (doneTotal === newCheckpoints.length && t.status !== "done") {
            req.body.status = "done";
            req.body.completed_at = t.completed_at || patchNowIso;
          } else if (doneTotal < newCheckpoints.length && t.status === "done") {
            req.body.status = doneTotal > 0 ? "in_progress" : "todo";
            req.body.completed_at = null;
          } else if (doneTotal > 0 && t.status === "todo") {
            req.body.status = "in_progress";
          }
        }
      }

      // Detect if a checkpoint has reached its assigned PIC's turn (ready to work on)
      const newActiveIdx = newCheckpoints.findIndex((c: any) => !c.done);
      const oldActiveIdx = oldCheckpoints.findIndex((c: any) => !c.done);
      const notifiedInThisPatch = new Set<string>();

      newCheckpoints.forEach((newCp: any, idx: number) => {
        const oldCp = oldCheckpoints.find((c: any) => c.id === newCp.id);
        const isCurrentTurn = !newCp.done && idx === newActiveIdx;
        const prevCp = idx > 0 ? newCheckpoints[idx - 1] : null;
        const oldPrevCp = prevCp ? oldCheckpoints.find((c: any) => c.id === prevCp.id) : null;
        const immediatePrevJustCompleted = !newCp.done && Boolean(prevCp?.done) && !oldPrevCp?.done;

        const isReached = isCurrentTurn || immediatePrevJustCompleted;

        if (!isReached) {
          newCp.notified_ready_for = null;
          return;
        }

        if (!newCp.assignee_id) {
          newCp.notified_ready_for = null;
          return;
        }

        const turnJustReached =
          immediatePrevJustCompleted ||
          (isCurrentTurn && (oldActiveIdx !== newActiveIdx || oldCheckpoints[oldActiveIdx]?.id !== newCp.id)) ||
          (oldCp?.done && !newCp.done);
        const picJustAssignedOnReached = (newCp.assignee_id || null) !== (oldCp?.assignee_id || null);
        const notYetNotified = newCp.notified_ready_for !== newCp.assignee_id;

        if ((turnJustReached || picJustAssignedOnReached || notYetNotified) && !notifiedInThisPatch.has(`${newCp.id}_${newCp.assignee_id}`)) {
          notifiedInThisPatch.add(`${newCp.id}_${newCp.assignee_id}`);
          newCp.notified_ready_for = newCp.assignee_id;

          const targetUid = newCp.assignee_id;
          const taskTitle = req.body.title || t.title;
          const readyMsg = `Task "${taskTitle}" sudah siap dikerjakan, Semangat ya..`;

          // Ensure checkpoint PIC is in collaborator_ids so they can always access the task
          t.collaborator_ids = Array.isArray(t.collaborator_ids) ? t.collaborator_ids : [];
          if (!t.collaborator_ids.includes(targetUid)) {
            t.collaborator_ids.push(targetUid);
          }
          if (!cpAddedCollaborators.includes(targetUid)) {
            cpAddedCollaborators.push(targetUid);
          }

          // Also log to Circle Assistant DM (with silent_popup so the main task notification popup takes priority)
          let conv = db.conversations.find((c: any) => c.id === `conv_circle_${targetUid}`);
          if (!conv) {
            conv = {
              id: `conv_circle_${targetUid}`,
              type: "dm",
              name: db.workspace?.assistant_name || "Asli",
              admin_ids: [],
              members: [CIRCLE_BOT_ID, targetUid],
              member_ids: [CIRCLE_BOT_ID, targetUid],
              unread: 1,
              last_message_preview: readyMsg,
              last_message_at: new Date().toISOString()
            };
            db.conversations.unshift(conv);
          } else {
            conv.unread = (conv.unread || 0) + 1;
            conv.last_message_preview = readyMsg;
            conv.last_message_at = new Date().toISOString();
          }

          const botMsg = {
            id: `msg_cp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            conversation_id: conv.id,
            sender_id: CIRCLE_BOT_ID,
            user_id: CIRCLE_BOT_ID,
            member_ids: [CIRCLE_BOT_ID, targetUid],
            text: `${readyMsg}\n(Checkpoint: ${newCp.title || "Tahap Tugas"})`,
            task_id: t.id,
            silent_popup: true,
            created_at: new Date().toISOString()
          };
          db.messages.push(botMsg);
          broadcast({ type: "message:new", data: botMsg });
          broadcast({ type: "conversations:changed" });

          // Main notification to the assigned PIC
          createNotification({
            user_id: targetUid,
            title: `Checkpoint Siap Dikerjakan: ${newCp.title || taskTitle}`,
            body: readyMsg,
            type: "checkpoint_ready",
            category: "tasks",
            actor_id: actorId,
            link: `/tasks?task=${t.id}`,
            task_id: t.id
          });
        }
      });
    }
    
    // If status changed to done, mark completed_at and progress 100
    if (req.body.status === "done" && t.status !== "done") {
      req.body.completed_at = req.body.completed_at || new Date().toISOString();
      if (!req.body.checkpoints) {
        req.body.progress = 100;
        if (Array.isArray(t.checkpoints) && t.checkpoints.length > 0) {
          const doneNow = req.body.completed_at;
          req.body.checkpoints = t.checkpoints.map((cp: any) =>
            cp && !cp.done ? { ...cp, done: true, done_at: cp.done_at || doneNow, done_by: actorId } : cp
          );
        }
      }
    }
    // Archive / Unarchive tracking
    if (req.body.archived === false && t.archived === true) {
      const taskRef = t.number_str || t.title;
      t.archived = false;
      recordTaskActivity(`mengembalikan tugas ke board aktif`, undefined, undefined, `mengembalikan tugas ${taskRef} ke board aktif`);
    }
    if (req.body.archived === true && !t.archived) {
      const taskRef = t.number_str || t.title;
      t.archived = true;
      t.archived_at = t.archived_at || new Date().toISOString();
      t.archived_month = t.archived_month || new Date().toISOString().slice(0, 7);
      recordTaskActivity(`mengarsipkan tugas`, undefined, undefined, `mengarsipkan tugas ${taskRef} (${t.archived_month})`);
    }

    const oldAssignees: string[] = Array.isArray(t.assignee_ids) && t.assignee_ids.length ? t.assignee_ids : (t.assignee_id ? [t.assignee_id] : []);
    if (Array.isArray(req.body.assignee_ids)) {
      req.body.assignee_ids = req.body.assignee_ids.filter(Boolean);
      req.body.assignee_id = req.body.assignee_ids[0] || null;
    } else if (req.body.assignee_id !== undefined && !req.body.assignee_ids) {
      req.body.assignee_ids = req.body.assignee_id ? [req.body.assignee_id] : [];
    }

    if (req.body.assignee_ids !== undefined) {
      const newAssignees: string[] = Array.isArray(req.body.assignee_ids) ? req.body.assignee_ids.filter(Boolean) : [];
      const oldSet = new Set(oldAssignees);
      const newSet = new Set(newAssignees);
      const addedNames = newAssignees.filter((id) => !oldSet.has(id)).map(getUserName);
      const removedNames = oldAssignees.filter((id) => !newSet.has(id)).map(getUserName);
      const oldNames = oldAssignees.map(getUserName).join(", ") || "Kosong";
      const newNames = newAssignees.map(getUserName).join(", ") || "Kosong";
      if (oldNames !== newNames) {
        const taskRef = t.number_str || t.title;
        let humanAssMsg = `mengalihkan pelaksana tugas ke ${newNames}`;
        if (newAssignees.length === 0) {
          humanAssMsg = `mengosongkan pelaksana tugas`;
        } else if (addedNames.length > 0 && removedNames.length === 0) {
          humanAssMsg = `menugaskan ${joinListNatural(addedNames)}`;
        } else if (removedNames.length > 0 && addedNames.length === 0) {
          humanAssMsg = `melepas ${joinListNatural(removedNames)} dari tugas`;
        } else if (oldAssignees.length === 0) {
          humanAssMsg = `menugaskan ${joinListNatural(newAssignees.map(getUserName))}`;
        } else {
          humanAssMsg = `mengalihkan pelaksana dari ${joinListNatural(oldAssignees.map(getUserName))} ke ${joinListNatural(newAssignees.map(getUserName))}`;
        }
        recordTaskActivity(
          humanAssMsg,
          undefined,
          { field: "assignee_ids", from: oldNames, to: newNames },
          `${humanAssMsg} pada ${taskRef}`
        );
      }
    }

    const oldStatus = t.status;
    const oldLinkUrl = String(t.link_url || "").trim();

    // Strict automatic computation of status compliance:
    const effectiveDeadline = req.body.deadline !== undefined ? req.body.deadline : t.deadline;
    const effectiveStatus = req.body.status !== undefined ? req.body.status : t.status;

    if (effectiveStatus === "done") {
      if (!t.completed_at && !req.body.completed_at) {
        req.body.completed_at = new Date().toISOString();
      }
      const finishTime = new Date(req.body.completed_at || t.completed_at || Date.now());
      if (effectiveDeadline) {
        req.body.deadline_compliance = finishTime > new Date(effectiveDeadline) ? "Overdue" : "On time";
      } else {
        req.body.deadline_compliance = "On time";
      }
      if (req.body.progress === undefined) req.body.progress = 100;
    } else {
      if (t.status === "done" && effectiveStatus !== "done") {
        t.completed_at = null;
        t.completed_by = null;
        req.body.completed_at = null;
        const existingAppCount = Array.isArray(t.approvals?.approved_by)
          ? t.approvals.approved_by.length
          : Array.isArray(t.approval?.approved_by)
          ? t.approval.approved_by.length
          : 0;
        if (existingAppCount >= 2 || t.approvals?.status === "approved") {
          const resetApprovals = {
            needed: 2,
            approved_by: [],
            status: "pending",
            revised_by: actorId,
            revision_note: "",
          };
          t.approvals = resetApprovals;
          t.approval = resetApprovals;
          (db.messages || []).forEach((m: any) => {
            if (m.task_id === t.id && m.type === "approval_card") {
              m.task = slimEmbeddedTaskSnapshot({ ...t, status: effectiveStatus, approvals: resetApprovals, approval: resetApprovals });
              m.approvals = { ...resetApprovals };
              broadcast({ type: "message:update", data: m });
            }
          });
        }
      }
      if (effectiveDeadline && new Date() > new Date(effectiveDeadline)) {
        req.body.deadline_compliance = "Overdue";
      } else {
        req.body.deadline_compliance = "In Progress";
      }
    }

    // Never allow client PATCH payload to clobber 2/2 approvals
    if (isLockedByApproval) {
      delete req.body.approvals;
      delete req.body.approval;
    }

    if (typeof req.body.description === "string" && req.body.description.includes("data:image/")) {
      req.body.description = externalizeInlineImagesInHtml(req.body.description);
    }

    req.body.updated_at = new Date().toISOString();
    Object.assign(t, req.body);
    if (!Array.isArray(req.body.checkpoints) && req.body.assignee_id && Array.isArray(t.checkpoints) && t.checkpoints.length > 0) {
      t.checkpoints = t.checkpoints.map((c: any) =>
        c && !c.assignee_id && !c.unassigned ? { ...c, assignee_id: req.body.assignee_id } : c
      );
    }
    if (cpAddedCollaborators.length > 0) {
      t.collaborator_ids = Array.from(new Set([...(Array.isArray(t.collaborator_ids) ? t.collaborator_ids : []), ...cpAddedCollaborators]));
    }
    enforceTaskSaklekDone(t);

    // Send DM approval boxes for any newly invited assignees
    const newlyInvitedAssignees = pendingAssignInviteIds.length > 0
      ? sendTaskAssignmentInvites(t, pendingAssignInviteIds, user)
      : [];
    if (newlyInvitedAssignees.length > 0) {
      const invitedNames = newlyInvitedAssignees.map((x) => x.name);
      recordTaskActivity(
        `mengirim konfirmasi penugasan melalui pesan langsung ke ${joinListNatural(invitedNames)} (menunggu persetujuan)`,
        undefined,
        undefined,
        `mengirim konfirmasi penugasan ${t.number_str || t.title} melalui pesan langsung ke ${joinListNatural(invitedNames)}`
      );
    }

    // Notify requestors if status changed
    if (req.body.status && req.body.status !== oldStatus) {
      const requestors = Array.isArray(t.requestor_ids) ? t.requestor_ids : [t.created_by];
      requestors.forEach((userId: string) => {
        if (userId === actorId) return;
        createNotification({
          user_id: userId,
          title: "Update Status Tugas",
          body: `Status "${t.title}" berubah menjadi ${t.status}.`,
          type: "task_status",
          category: "tasks",
          actor_id: actorId,
          link: `/tasks?task=${t.id}`,
          task_id: t.id
        });
      });
    }

    if ((t.status === "done" && oldStatus !== "done") || (t.status !== "done" && oldStatus === "done")) {
      syncSalesDealOnTaskStatusChange(db, t, user, t.status === "done", broadcast);
    }
    const newLinkUrl = String(t.link_url || "").trim();
    if (newLinkUrl !== oldLinkUrl) {
      syncSalesDealOnTaskLinkChange(db, t, user, oldLinkUrl, broadcast);
    }
    if (req.body.assignee_ids !== undefined || req.body.assignee_id !== undefined) {
      syncSalesDealOnTaskAssignmentChange(db, t, user, "sync", broadcast);
    }

    saveDbToFile(true);
    broadcast({ type: "tasks:changed", task: t });
    if (t.sales_deal_id) {
      broadcast({ type: "sales:changed", deal_id: t.sales_deal_id });
    }
    const board = db.boards?.find((b: any) => b.id === t.board_id) || db.boards?.[0] || null;
    res.json({ ...t, board, newly_invited_assignees: newlyInvitedAssignees });
  });

  // Accept or reject a pending task assignment invitation from DM approval box
  app.post("/api/tasks/:id/assignment-response", (req, res) => {
    const curUser = getReqUser(req);
    if (!curUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const t = db.tasks.find((x: any) => x.id === req.params.id);
    if (!t) return res.status(404).json({ detail: "Tugas tidak ditemukan." });

    const decision = String(req.body?.decision || "").trim().toLowerCase();
    if (decision !== "accept" && decision !== "reject") {
      return res.status(400).json({ detail: "Keputusan tidak valid. Gunakan 'accept' atau 'reject'." });
    }
    const inviteId = typeof req.body?.invite_id === "string" ? req.body.invite_id.trim() : "";
    const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 300) : "";

    t.pending_assignees = Array.isArray(t.pending_assignees) ? t.pending_assignees : [];
    const invite = t.pending_assignees.find(
      (p: any) =>
        p &&
        p.user_id === curUser.user_id &&
        p.status === "pending" &&
        (!inviteId || p.id === inviteId)
    );
    if (!invite) {
      const existingSame = t.pending_assignees.find(
        (p: any) => p && p.user_id === curUser.user_id && (!inviteId || p.id === inviteId)
      );
      if (existingSame && existingSame.status !== "pending") {
        return res.status(409).json({
          detail:
            existingSame.status === "accepted"
              ? "Penugasan ini sudah kamu terima sebelumnya."
              : existingSame.status === "rejected"
              ? "Penugasan ini sudah kamu tolak sebelumnya."
              : "Undangan penugasan ini sudah dibatalkan."
        });
      }
      return res.status(403).json({ detail: "Hanya penerima penugasan yang dapat merespons undangan ini." });
    }

    const nowIso = new Date().toISOString();
    const actorName = curUser.name || "Anggota Tim";
    const actorSafe = sanitizeUser(curUser);
    const taskRef = t.number_str || t.title;

    const isExclusiveTeamTask = ["legal_nda", "legal_pks", "legal", "finance"].includes(
      String(t.sales_task_kind || "").trim().toLowerCase()
    );
    const autoRejectedInvites: any[] = [];

    if (decision === "accept") {
      if (isExclusiveTeamTask) {
        const existingAccepted = (Array.isArray(t.assignee_ids) ? t.assignee_ids : []).filter(
          (id: any) => id && String(id) !== String(curUser.user_id)
        );
        if (existingAccepted.length > 0) {
          const winnerUser = (db.users || []).find((u: any) => u && u.user_id === existingAccepted[0]);
          const winnerName = winnerUser?.name || "rekan tim lain";
          invite.status = "rejected";
          invite.responded_at = nowIso;
          invite.note = `Otomatis ditolak — tugas sudah diterima oleh ${winnerName}`;
          saveDbToFile(true);
          broadcast({ type: "tasks:changed", task: t });
          return res.status(409).json({
            detail: `Tugas ini sudah diterima oleh ${winnerName}.`,
          });
        }
      }

      invite.status = "accepted";
      invite.responded_at = nowIso;
      invite.note = note;

      if (isExclusiveTeamTask) {
        // Strictly 1 assignee for Legal/Finance team broadcast requests
        t.assignee_ids = [curUser.user_id];
        t.assignee_id = curUser.user_id;

        const autoRejectReason = `Otomatis ditolak — tugas sudah diterima oleh ${actorName}`;
        for (const otherInv of t.pending_assignees) {
          if (
            otherInv &&
            otherInv.status === "pending" &&
            otherInv.user_id &&
            String(otherInv.user_id) !== String(curUser.user_id)
          ) {
            otherInv.status = "rejected";
            otherInv.responded_at = nowIso;
            otherInv.note = autoRejectReason;
            autoRejectedInvites.push(otherInv);
          }
        }
      } else {
        const curAssignees = Array.isArray(t.assignee_ids) ? t.assignee_ids.filter(Boolean) : [];
        if (!curAssignees.includes(curUser.user_id)) {
          curAssignees.push(curUser.user_id);
        }
        t.assignee_ids = curAssignees;
        t.assignee_id = curAssignees[0] || curUser.user_id;
      }

      const autoRejectedUserIds = new Set(autoRejectedInvites.map((p: any) => String(p.user_id)));

      // Activate any checkpoints that were waiting for this assignee (and clear auto-rejected pending assignees)
      if (Array.isArray(t.checkpoints)) {
        const firstActiveIdx = t.checkpoints.findIndex((c: any) => c && !c.done);
        t.checkpoints = t.checkpoints.map((c: any, idx: number) => {
          if (!c || typeof c !== "object") return c;
          if (c.pending_assignee_id === curUser.user_id) {
            const nextCp = { ...c, assignee_id: curUser.user_id };
            delete nextCp.pending_assignee_id;
            if (idx === firstActiveIdx) {
              nextCp.notified_ready_for = curUser.user_id;
              t.collaborator_ids = Array.isArray(t.collaborator_ids) ? t.collaborator_ids : [];
              if (!t.collaborator_ids.includes(curUser.user_id)) {
                t.collaborator_ids.push(curUser.user_id);
              }
            }
            return nextCp;
          }
          if (c.pending_assignee_id && autoRejectedUserIds.has(String(c.pending_assignee_id))) {
            const nextCp = { ...c };
            delete nextCp.pending_assignee_id;
            return nextCp;
          }
          return c;
        });
      }

      t.updated_at = nowIso;
      const act = {
        id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        actor_id: curUser.user_id,
        action: `menerima penugasan tugas "${t.title}"`,
        task_id: t.id,
        task_title: t.title,
        created_at: nowIso,
      };
      t.activity = Array.isArray(t.activity) ? t.activity : [];
      t.activity.unshift(act);
      db.activity.unshift(act);
      db.audit_logs.unshift({
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        actor_id: curUser.user_id,
        actor_name: actorName,
        action: `menerima penugasan ${taskRef} ("${t.title}")`,
        created_at: nowIso,
      });

      if (invite.invited_by && invite.invited_by !== curUser.user_id) {
        createNotification({
          user_id: invite.invited_by,
          title: "Penugasan Diterima",
          body: `${actorName} menerima tugas "${t.title}" (${taskRef}). Tugas sekarang aktif atas nama ${actorName}.`,
          type: "task_assign_accepted",
          category: "tasks",
          actor_id: curUser.user_id,
          sender: actorSafe,
          link: `/tasks?task=${t.id}`,
          task_id: t.id,
        });
      }
    } else {
      invite.status = "rejected";
      invite.responded_at = nowIso;
      invite.note = note;

      // Clear any checkpoint pending_assignee_id for the declining user
      if (Array.isArray(t.checkpoints)) {
        t.checkpoints = t.checkpoints.map((c: any) => {
          if (c && c.pending_assignee_id === curUser.user_id) {
            const nextCp = { ...c };
            delete nextCp.pending_assignee_id;
            return nextCp;
          }
          return c;
        });
      }

      t.updated_at = nowIso;
      const act = {
        id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        actor_id: curUser.user_id,
        action: `menolak penugasan tugas "${t.title}"`,
        detail: note || undefined,
        task_id: t.id,
        task_title: t.title,
        created_at: nowIso,
      };
      t.activity = Array.isArray(t.activity) ? t.activity : [];
      t.activity.unshift(act);
      db.activity.unshift(act);
      db.audit_logs.unshift({
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        actor_id: curUser.user_id,
        actor_name: actorName,
        action: `menolak penugasan ${taskRef} ("${t.title}")${note ? ` — "${note}"` : ""}`,
        created_at: nowIso,
      });

      if (invite.invited_by && invite.invited_by !== curUser.user_id) {
        createNotification({
          user_id: invite.invited_by,
          title: "Penugasan Ditolak",
          body: `${actorName} menolak penugasan "${t.title}" (${taskRef})${note ? ` — "${note}"` : ""}.`,
          type: "task_assign_rejected",
          category: "tasks",
          actor_id: curUser.user_id,
          sender: actorSafe,
          link: `/tasks?task=${t.id}`,
          task_id: t.id,
        });
      }
    }

    // Sync DM approval card message(s) in real time (actor + auto-rejected teammates on exclusive Legal/Finance requests)
    const updatedMessages: any[] = [];
    const autoRejectedByUserId = new Map<string, any>(
      autoRejectedInvites.map((p: any) => [String(p.user_id), p])
    );
    const autoRejectedByMsgId = new Map<string, any>(
      autoRejectedInvites
        .filter((p: any) => p.dm_message_id)
        .map((p: any) => [String(p.dm_message_id), p])
    );
    const autoRejectedByInvId = new Map<string, any>(
      autoRejectedInvites
        .filter((p: any) => p.id)
        .map((p: any) => [String(p.id), p])
    );

    (db.messages || []).forEach((m: any) => {
      if (!m || m.type !== "task_assignment_approval" || !m.task_assignment) return;

      const isActorMsg =
        (invite.dm_message_id && m.id === invite.dm_message_id) ||
        m.task_assignment.invite_id === invite.id ||
        (m.task_id === t.id && m.task_assignment.assignee_id === curUser.user_id && m.task_assignment.status === "pending");

      if (isActorMsg) {
        m.task_assignment = {
          ...m.task_assignment,
          status: invite.status,
          responded_at: nowIso,
          note,
        };
        m.updated_at = nowIso;
        updatedMessages.push(m);

        const dmConv = (db.conversations || []).find((c: any) => c.id === m.conversation_id);
        if (dmConv) {
          dmConv.last_message_preview =
            decision === "accept"
              ? `✓ ${actorName} menerima tugas ${taskRef}`
              : `✕ ${actorName} menolak tugas ${taskRef}`;
          dmConv.last_message_at = nowIso;
        }
        broadcast({ type: "message:update", data: m });
        return;
      }

      if (autoRejectedInvites.length > 0) {
        const matchedAuto =
          autoRejectedByMsgId.get(String(m.id || "")) ||
          autoRejectedByInvId.get(String(m.task_assignment.invite_id || "")) ||
          (m.task_id === t.id && m.task_assignment.status === "pending"
            ? autoRejectedByUserId.get(String(m.task_assignment.assignee_id || ""))
            : null);

        if (matchedAuto) {
          m.task_assignment = {
            ...m.task_assignment,
            status: "rejected",
            responded_at: nowIso,
            note: matchedAuto.note || `Otomatis ditolak — tugas sudah diterima oleh ${actorName}`,
          };
          m.updated_at = nowIso;

          const dmConv = (db.conversations || []).find((c: any) => c.id === m.conversation_id);
          if (dmConv) {
            dmConv.last_message_preview = `✕ Tugas ${taskRef} sudah diambil oleh ${actorName}`;
            dmConv.last_message_at = nowIso;
          }
          broadcast({ type: "message:update", data: m });
        }
      }
    });

    syncSalesDealOnTaskAssignmentChange(db, t, curUser, decision as "accept" | "reject", broadcast);
    saveDbToFile(true);
    broadcast({ type: "tasks:changed", task: t });
    broadcast({ type: "conversations:changed" });

    res.json({
      ok: true,
      decision,
      task: t,
      invite,
      message: updatedMessages[0] || null,
    });
  });

  // Cancel a pending task assignment invite (by inviter, creator, requestor, or admin/manager)
  app.delete("/api/tasks/:id/pending-assignees/:userId", (req, res) => {
    const curUser = getReqUser(req);
    if (!curUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const t = db.tasks.find((x: any) => x.id === req.params.id);
    if (!t) return res.status(404).json({ detail: "Tugas tidak ditemukan." });
    if (!isTaskAccessible(t, curUser)) {
      return res.status(403).json({ detail: "Akses ditolak." });
    }

    const targetUid = String(req.params.userId || "").trim();
    t.pending_assignees = Array.isArray(t.pending_assignees) ? t.pending_assignees : [];
    const pendingInvites = t.pending_assignees.filter(
      (p: any) => p && p.user_id === targetUid && p.status === "pending"
    );
    if (pendingInvites.length === 0) {
      return res.status(404).json({ detail: "Undangan penugasan pending tidak ditemukan." });
    }

    const isAdminOrMgr = ["super_admin", "workspace_admin", "department_manager", "project_manager"].includes(String(curUser.role || ""));
    const isAllowed =
      isAdminOrMgr ||
      t.created_by === curUser.user_id ||
      (Array.isArray(t.requestor_ids) && t.requestor_ids.includes(curUser.user_id)) ||
      pendingInvites.some((p: any) => p.invited_by === curUser.user_id);
    if (!isAllowed) {
      return res.status(403).json({ detail: "Anda tidak memiliki izin membatalkan undangan penugasan ini." });
    }

    const nowIso = new Date().toISOString();
    pendingInvites.forEach((inv: any) => {
      inv.status = "cancelled";
      inv.responded_at = nowIso;
      (db.messages || []).forEach((m: any) => {
        if (
          m &&
          m.type === "task_assignment_approval" &&
          m.task_assignment &&
          (m.id === inv.dm_message_id || m.task_assignment.invite_id === inv.id)
        ) {
          m.task_assignment = {
            ...m.task_assignment,
            status: "cancelled",
            responded_at: nowIso,
          };
          m.updated_at = nowIso;
          broadcast({ type: "message:update", data: m });
        }
      });
    });

    if (Array.isArray(t.checkpoints)) {
      t.checkpoints = t.checkpoints.map((c: any) => {
        if (c && c.pending_assignee_id === targetUid) {
          const nextCp = { ...c };
          delete nextCp.pending_assignee_id;
          return nextCp;
        }
        return c;
      });
    }
    t.updated_at = nowIso;
    saveDbToFile(true);
    broadcast({ type: "tasks:changed", task: t });
    res.json({ ok: true, task: t });
  });

  app.post("/api/tasks/:id/checkpoints/:cpId/notify", (req, res) => {
    const actor = getReqUser(req);
    if (!actor?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const t = db.tasks.find((x: any) => x.id === req.params.id);
    if (!t) return res.status(404).json({ detail: "Task not found" });
    if (!isTaskAccessible(t, actor)) {
      return res.status(403).json({ detail: "Akses ditolak." });
    }
    const cp = (t.checkpoints || []).find((c: any) => c.id === req.params.cpId);
    if (!cp || !cp.assignee_id) return res.status(400).json({ detail: "Checkpoint belum memiliki PIC" });

    const actorId = actor.user_id;
    const readyMsg = `Task "${t.title}" sudah siap dikerjakan, Semangat ya..`;
    cp.notified_ready_for = cp.assignee_id;

    const notif = createNotification({
      user_id: cp.assignee_id,
      title: `Checkpoint Siap Dikerjakan: ${cp.title || t.title}`,
      body: readyMsg,
      type: "checkpoint_ready",
      category: "tasks",
      actor_id: actorId,
      link: `/tasks?task=${t.id}`,
      task_id: t.id
    });

    saveDbToFile(true);
    res.json({ success: true, notification: notif });
  });

  app.delete("/api/tasks/:id", (req, res) => {
    const user = getReqUser(req);
    if (!user?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const t = db.tasks.find((x: any) => x.id === req.params.id);
    if (!t) return res.status(404).json({ detail: "Task not found" });
    if (!isTaskAccessible(t, user)) {
      return res.status(403).json({ detail: "Akses ditolak. Anda tidak memiliki izin untuk menghapus tugas divisi lain." });
    }
    const taskRequestorIds = Array.isArray(t.requestor_ids) && t.requestor_ids.length > 0
      ? t.requestor_ids.filter(Boolean)
      : (t.requestor_id ? [t.requestor_id] : (t.created_by ? [t.created_by] : []));
    if (!taskRequestorIds.includes(user.user_id)) {
      return res.status(403).json({ detail: "Hanya requestor yang dapat menghapus tugas ini. Assignee tidak memiliki izin untuk menghapus tugas." });
    }
    const idx = db.tasks.findIndex((x: any) => x.id === req.params.id);
    const deleted = db.tasks.splice(idx, 1)[0];
    const delId = String(req.params.id || "").trim();
    if (delId) {
      db.deleted_task_ids = Array.from(
        new Set([...(Array.isArray(db.deleted_task_ids) ? db.deleted_task_ids : []), delId])
      );
      recordServerDeletedIds([delId]);
    }
    saveDbToFile(true);
    broadcast({ type: "tasks:changed", deleted_id: req.params.id });
    res.json({ success: true, task: deleted, deleted_id: req.params.id });
  });

  app.post("/api/tasks/:id/comments", (req, res) => {
    const actor = getReqUser(req);
    if (!actor?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const t = db.tasks.find((x: any) => x.id === req.params.id);
    if (!t) return res.status(404).json({ detail: "Task not found" });
    if (!isTaskAccessible(t, actor)) {
      return res.status(403).json({ detail: "Akses ditolak." });
    }
    t.comments = t.comments || [];
    const actorId = actor.user_id;

    const rawText = String(req.body?.text || "");
    const explicitMentions = Array.isArray(req.body?.mention_ids)
      ? req.body.mention_ids.filter(Boolean)
      : [];
    const detectedMentions = new Set<string>(explicitMentions);

    if (rawText.includes("@")) {
      const humanUsers = (db.users || []).filter(
        (u: any) => u && !u.is_bot && u.role !== "assistant" && u.user_id !== "user_circle_assistant"
      );
      const lowerText = rawText.toLowerCase();
      for (const u of humanUsers) {
        const fullName = String(u.name || "").trim();
        if (!fullName) continue;
        if (lowerText.includes(`@${fullName.toLowerCase()}`)) {
          detectedMentions.add(u.user_id);
          continue;
        }
        const firstName = fullName.split(/\s+/)[0];
        if (firstName && firstName.length >= 2) {
          const escaped = firstName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const rx = new RegExp(`@${escaped}(?![\\w])`, "i");
          if (rx.test(rawText)) {
            detectedMentions.add(u.user_id);
          }
        }
      }
    }

    const finalMentionIds = Array.from(detectedMentions);
    const rawAttachments = Array.isArray(req.body?.attachments) ? req.body.attachments : [];
    const sanitizedAttachments = rawAttachments
      .filter((a: any) => a && typeof a === "object" && (a.id || a.url))
      .slice(0, 10)
      .map((a: any) => {
        const cleanId = a.id ? path.basename(String(a.id)) : "";
        const rawUrl = String(a.url || "");
        const safeUrl =
          rawUrl.startsWith("/api/files/") || /^https?:\/\//i.test(rawUrl)
            ? rawUrl
            : cleanId
            ? `/api/files/${cleanId}`
            : "";
        return {
          id: cleanId || undefined,
          name: String(a.name || "gambar.png").slice(0, 180),
          url: safeUrl,
          content_type: String(a.content_type || a.mimetype || "image/png").slice(0, 100),
        };
      })
      .filter((a: any) => Boolean(a.url));

    if (!rawText.trim() && sanitizedAttachments.length === 0) {
      return res.status(400).json({ detail: "Komentar atau lampiran gambar tidak boleh kosong." });
    }

    const c = {
      id: `cmt_${Date.now()}`,
      user_id: actorId,
      author_id: actorId,
      ...req.body,
      text: rawText,
      attachments: sanitizedAttachments,
      mention_ids: finalMentionIds,
      created_at: new Date().toISOString()
    };
    t.comments.push(c);

    const cp = c.checkpoint_id ? (t.checkpoints || []).find((x: any) => x.id === c.checkpoint_id) : null;
    const isIssue = c.kind === "issue";
    const attCount = sanitizedAttachments.length;
    const attSummary = attCount > 0 ? `[${attCount} gambar]` : "";
    const detailText = c.text?.trim()
      ? `"${String(c.text).trim().slice(0, 140)}"${attSummary ? ` ${attSummary}` : ""}`
      : attSummary || undefined;
    const notifSnippet = c.text?.trim()
      ? `${c.text.trim().slice(0, 120)}${c.text.trim().length > 120 ? "..." : ""}${attSummary ? ` ${attSummary}` : ""}`
      : attCount > 0
      ? `melampirkan ${attCount} gambar`
      : "Pesan";

    const act = {
      id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      actor_id: actorId,
      action: isIssue
        ? `melaporkan kendala${cp ? ` pada checkpoint "${cp.title}"` : ""}`
        : `menambahkan komentar${cp ? ` pada checkpoint "${cp.title}"` : ""}`,
      detail: detailText,
      task_id: t.id,
      task_title: t.title,
      created_at: new Date().toISOString()
    };
    t.activity = Array.isArray(t.activity) ? t.activity : [];
    t.activity.unshift(act);
    db.activity.unshift(act);

    // 1. Notify every tagged/mentioned user (@Nama)
    finalMentionIds.forEach((mentionedUserId: string) => {
      createNotification({
        user_id: mentionedUserId,
        title: `${actor?.name || "Seseorang"} menyebut Anda di komentar tugas`,
        body: `Pada tugas "${t.title}"${cp ? ` (Checkpoint: ${cp.title})` : ""}: "${notifSnippet}"`,
        type: "task_mention",
        category: "mentions",
        actor_id: actorId,
        link: `/tasks?task=${t.id}`,
        task_id: t.id,
        sender: actor ? sanitizeUser(actor) : undefined
      });
    });

    // 2. Notify task creator, requestors, and assignees (excluding already-notified mentioned users)
    const usersToNotify = new Set(
      [
        t.created_by,
        t.assignee_id,
        ...(Array.isArray(t.assignee_ids) ? t.assignee_ids : []),
        ...(Array.isArray(t.requestor_ids) ? t.requestor_ids : []),
        ...(cp?.assignee_id ? [cp.assignee_id] : [])
      ].filter((id) => id && id !== actorId && !detectedMentions.has(id))
    );
    usersToNotify.forEach((userId) => {
      createNotification({
        user_id: userId as string,
        title: isIssue ? "Kendala Dilaporkan pada Tugas" : "Komentar Baru pada Tugas",
        body: `${actor?.name || "Seseorang"} berkomentar di "${t.title}": ${notifSnippet}`,
        type: "task_comment",
        category: "tasks",
        actor_id: actorId,
        link: `/tasks?task=${t.id}`,
        task_id: t.id,
        sender: actor ? sanitizeUser(actor) : undefined
      });
    });

    saveDbToFile();
    broadcast({ type: "tasks:changed", task: t });
    res.json(c);
  });

  app.patch("/api/tasks/:id/comments/:commentId", (req, res) => {
    const actor = getReqUser(req);
    if (!actor?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const t = db.tasks.find((x: any) => x.id === req.params.id);
    if (!t) return res.status(404).json({ detail: "Task not found" });
    if (!isTaskAccessible(t, actor)) return res.status(403).json({ detail: "Akses ditolak." });
    const c = (t.comments || []).find((x: any) => x.id === req.params.commentId);
    if (!c) return res.status(404).json({ detail: "Comment not found" });

    const actorId = actor.user_id;
    Object.assign(c, req.body);

    const cp = c.checkpoint_id ? (t.checkpoints || []).find((x: any) => x.id === c.checkpoint_id) : null;
    if (req.body.resolved !== undefined) {
      const act = {
        id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        actor_id: actorId,
        action: req.body.resolved
          ? `menandai kendala selesai${cp ? ` pada checkpoint "${cp.title}"` : ""}`
          : `membuka kembali kendala${cp ? ` pada checkpoint "${cp.title}"` : ""}`,
        detail: c.text ? `"${String(c.text).slice(0, 120)}"` : undefined,
        task_id: t.id,
        task_title: t.title,
        created_at: new Date().toISOString()
      };
      t.activity = Array.isArray(t.activity) ? t.activity : [];
      t.activity.unshift(act);
      db.activity.unshift(act);
    }

    saveDbToFile();
    broadcast({ type: "tasks:changed", task: t });
    res.json(c);
  });


  function isProtectedSalesPipelineBoard(b: any): boolean {
    if (!b) return false;
    return b.id === "board_sales_pipeline" || b.system_key === "sales_pipeline";
  }

  function isProtectedSalesPipelineProject(p: any): boolean {
    if (!p) return false;
    return (
      p.id === "prj_board_sales_pipeline" ||
      p.board_id === "board_sales_pipeline" ||
      p.system_key === "sales_pipeline"
    );
  }

  function canUserAccessProject(user: any, p: any, linkedBoard?: any): boolean {
    if (!user?.user_id || !p) return false;
    const board =
      linkedBoard !== undefined
        ? linkedBoard
        : (db.boards || []).find((b: any) => b && (b.project_id === p.id || (p.board_id && b.id === p.board_id)));
    const isSalesPrj = isProtectedSalesPipelineProject(p) || isProtectedSalesPipelineBoard(board);
    if (isSalesPrj) {
      return canAccessSalesPipelineServer(user);
    }
    const uid = String(user.user_id);
    if (String(p.owner_id || "") === uid) return true;
    if (board && String(board.created_by || "") === uid) return true;
    const memberSet = new Set<string>(
      [
        ...(Array.isArray(p.member_ids) ? p.member_ids : []),
        ...(Array.isArray(board?.member_ids) ? board.member_ids : []),
        ...(Array.isArray(board?.invited_member_ids) ? board.invited_member_ids : []),
        ...(Array.isArray(board?.chat_invited_member_ids) ? board.chat_invited_member_ids : []),
      ]
        .filter(Boolean)
        .map(String)
    );
    if (memberSet.has(uid)) return true;
    if (board) {
      const scopeInfo = getBoardAllowedMemberIds(board);
      if (scopeInfo.allowedIds.includes(uid)) return true;
    }
    return false;
  }

  function buildProjectsListForUser(user: any) {
    if (!user?.user_id) return [];
    const boards = Array.isArray(db.boards) ? db.boards : [];
    const tasksAll = Array.isArray(db.tasks) ? db.tasks : [];
    return (Array.isArray(db.projects) ? db.projects : [])
      .map((p: any) => {
        const linkedBoard = boards.find((b: any) => b && (b.project_id === p.id || (p.board_id && b.id === p.board_id)));
        if (!canUserAccessProject(user, p, linkedBoard)) return null;
        const boardId = p.board_id || linkedBoard?.id || null;
        const tasks = tasksAll.filter(
          (t: any) => !t.archived && (t.project_id === p.id || (boardId && t.board_id === boardId))
        );
        const task_done = tasks.filter((t: any) => t.status === "done").length;
        const task_total = tasks.length;
        const progress = task_total > 0 ? Math.round((task_done / task_total) * 100) : 0;
        const isProtected = isProtectedSalesPipelineProject(p) || isProtectedSalesPipelineBoard(linkedBoard);
        return {
          ...p,
          board_id: boardId,
          is_protected: isProtected,
          ...(isProtected ? { system_key: "sales_pipeline" } : {}),
          member_ids: p.member_ids || linkedBoard?.member_ids || [],
          label_ids: p.label_ids || [],
          status: p.status || "active",
          task_done,
          task_total,
          progress
        };
      })
      .filter(Boolean);
  }

  app.get("/api/projects", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    syncDivisionsToBoards();
    res.json(buildProjectsListForUser(reqUser));
  });

  app.get("/api/projects/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    syncDivisionsToBoards();
    const p = db.projects.find((x: any) => x.id === req.params.id);
    if (!p) return res.status(404).json({ detail: "Project not found" });
    const linkedBoard = (db.boards || []).find((b: any) => b.project_id === p.id || (p.board_id && b.id === p.board_id));
    if (!canUserAccessProject(reqUser, p, linkedBoard)) {
      return res.status(403).json({ detail: "Anda tidak memiliki akses ke proyek kolaborasi ini." });
    }
    const boardId = p.board_id || linkedBoard?.id || null;
    const tasks = (db.tasks || []).filter(
      (t: any) => !t.archived && (t.project_id === p.id || (boardId && t.board_id === boardId))
    );
    const task_done = tasks.filter((t: any) => t.status === "done").length;
    const task_total = tasks.length;
    const progress = task_total > 0 ? Math.round((task_done / task_total) * 100) : 0;
    const isProtected = isProtectedSalesPipelineProject(p) || isProtectedSalesPipelineBoard(linkedBoard);
    res.json({
      ...p,
      board_id: boardId,
      is_protected: isProtected,
      ...(isProtected ? { system_key: "sales_pipeline" } : {}),
      member_ids: p.member_ids || linkedBoard?.member_ids || [],
      label_ids: p.label_ids || [],
      status: p.status || "active",
      task_done,
      task_total,
      progress
    });
  });

  app.post("/api/projects", (req, res) => {
    const actor = getReqUser(req);
    if (!actor?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const actorUid = actor.user_id;
    const nowIso = new Date().toISOString();
    const resolvedOwnerId = String(req.body?.owner_id || actorUid).trim() || actorUid;
    const rawMembers = Array.isArray(req.body?.member_ids) ? req.body.member_ids.filter(Boolean) : (actorUid ? [actorUid] : []);
    const memberIds = Array.from(new Set([resolvedOwnerId, ...rawMembers].filter(Boolean)));
    const p: any = {
      id: `prj_${Date.now()}`,
      status: "active",
      progress: 0,
      label_ids: req.body.label_ids || [],
      ...req.body,
      owner_id: resolvedOwnerId,
      member_ids: memberIds,
      created_at: nowIso
    };
    const b: any = {
      id: `brd_${Date.now()}`,
      name: p.name,
      description: p.description || "",
      color: p.color || "#60A5FA",
      department: "Semua Divisi",
      board_type: "collaborative",
      is_collaborative: true,
      all_workspace_members: false,
      project_id: p.id,
      invited_member_ids: p.member_ids,
      member_ids: p.member_ids,
      created_by: resolvedOwnerId,
      created_at: nowIso
    };
    p.board_id = b.id;
    db.projects.push(p);
    db.boards.push(b);
    saveDbToFile();
    broadcast({ type: "boards:changed" });
    broadcast({ type: "projects:changed" });
    res.json(p);
  });

  app.patch("/api/projects/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const p = db.projects.find((x: any) => x.id === req.params.id);
    if (!p) return res.status(404).json({ detail: "Project not found" });
    const patch = { ...(req.body || {}) };
    delete patch.id;
    delete patch.system_key;
    delete patch.is_protected;
    if (patch.owner_id !== undefined) {
      const nextOwner = String(patch.owner_id || "").trim();
      if (nextOwner) {
        patch.owner_id = nextOwner;
      } else {
        delete patch.owner_id;
      }
    }
    Object.assign(p, patch);
    if (!Array.isArray(p.member_ids)) p.member_ids = [];
    if (p.owner_id && !p.member_ids.includes(p.owner_id)) {
      p.member_ids = [p.owner_id, ...p.member_ids];
    }
    if (!Array.isArray(p.label_ids)) p.label_ids = [];
    const linkedBoard = (db.boards || []).find((b: any) => b.project_id === p.id || (p.board_id && b.id === p.board_id));
    if (linkedBoard) {
      if (p.name) linkedBoard.name = p.name;
      if (p.description !== undefined) linkedBoard.description = p.description;
      if (p.color) linkedBoard.color = p.color;
      if (p.owner_id) linkedBoard.created_by = p.owner_id;
      if (Array.isArray(req.body.member_ids) || patch.owner_id) {
        linkedBoard.member_ids = p.member_ids;
        linkedBoard.invited_member_ids = p.member_ids;
      }
    }
    saveDbToFile();
    broadcast({ type: "boards:changed" });
    broadcast({ type: "projects:changed" });
    res.json({
      ...p,
      is_protected: isProtectedSalesPipelineProject(p) || isProtectedSalesPipelineBoard(linkedBoard),
    });
  });

  app.delete("/api/projects/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const target = db.projects.find((x: any) => x.id === req.params.id);
    if (!target) return res.status(404).json({ detail: "Proyek tidak ditemukan." });
    const linkedBoard = (db.boards || []).find((b: any) => b.project_id === target.id || (target.board_id && b.id === target.board_id));
    if (isProtectedSalesPipelineProject(target) || isProtectedSalesPipelineBoard(linkedBoard)) {
      return res.status(403).json({
        detail: "Proyek Sales Pipeline tidak dapat dihapus karena merupakan proyek bawaan fitur Sales Pipeline.",
      });
    }
    const isAdminOrMgr = ["super_admin", "workspace_admin", "department_manager", "project_manager"].includes(reqUser.role);
    if (!isAdminOrMgr && target.owner_id !== reqUser.user_id) {
      return res.status(403).json({
        detail: "Hanya pemilik proyek, Manajer, atau Admin yang dapat menghapus proyek ini.",
      });
    }
    db.projects = db.projects.filter((x: any) => x.id !== req.params.id);
    db.boards = (db.boards || []).filter(
      (b: any) =>
        String(b.id || "").startsWith("brd_div_") ||
        isProtectedSalesPipelineBoard(b) ||
        (b.project_id !== req.params.id && b.id !== target.board_id)
    );
    saveDbToFile();
    broadcast({ type: "boards:changed" });
    broadcast({ type: "projects:changed" });
    res.json({ success: true });
  });

  app.get("/api/boards", (req, res) => {
    syncDivisionsToBoards();
    const user = getReqUser(req);
    if (!user?.user_id) return res.status(401).json({ detail: "Unauthorized" });

    const activeTasks = (db.tasks || []).filter((t: any) => t && !t.archived);
    const countsByBoardId: Record<string, number> = {};
    const countsByDeptNoBoard: Record<string, number> = {};
    activeTasks.forEach((t: any) => {
      if (t.board_id) {
        countsByBoardId[t.board_id] = (countsByBoardId[t.board_id] || 0) + 1;
      } else {
        const td = String(t.department || "").trim().toLowerCase();
        if (td) countsByDeptNoBoard[td] = (countsByDeptNoBoard[td] || 0) + 1;
      }
    });

    const userDept = String(user.department || "").trim().toLowerCase();
    const isSuper = user.role === "super_admin" || user.role === "workspace_admin";
    const isAdminOrMgr = ["super_admin", "workspace_admin", "department_manager", "project_manager"].includes(user.role);
    const hasSalesFeature = canAccessSalesPipelineServer(user);

    const enriched = (db.boards || []).map((b: any) => {
      const boardDept = String(b.department || "").trim().toLowerCase();
      const scopeInfo = getBoardAllowedMemberIds(b);
      const isCollab = scopeInfo.isCollab;
      const isSalesBoard = isProtectedSalesPipelineBoard(b);
      const isDeptMember = Boolean(userDept && boardDept === userDept);
      const isInvited = Boolean(Array.isArray(b.invited_member_ids) && b.invited_member_ids.includes(user.user_id));
      const isAllowedMember = scopeInfo.allowedIds.includes(user.user_id);
      const isCreator = b.created_by === user.user_id;
      const isAccessible = isSalesBoard
        ? hasSalesFeature
        : isCollab
        ? isInvited || isAllowedMember || isCreator
        : isSuper || isDeptMember || isInvited || isAllowedMember || isCreator;

      const boardTaskCount =
        (countsByBoardId[b.id] || 0) +
        (!isCollab && boardDept ? countsByDeptNoBoard[boardDept] || 0 : 0);

      return {
        ...b,
        board_type: isCollab ? (b.board_type || "collaborative") : "department",
        is_collaborative: isCollab,
        all_workspace_members: false,
        task_count: boardTaskCount,
        dept_members_count: scopeInfo.deptMemberIds.length,
        invited_members_count: scopeInfo.invitedIds.length,
        linked_group_name: scopeInfo.linkedGroupName,
        linked_group_member_ids: scopeInfo.groupMemberIds,
        allowed_member_ids: scopeInfo.allowedIds,
        member_ids: scopeInfo.allowedIds,
        is_dept_member: isDeptMember,
        is_invited: isInvited,
        is_accessible: isAccessible
      };
    });

    if (isAdminOrMgr && (req.query.all === "1" || req.query.scope === "all")) {
      return res.json(enriched);
    }

    const accessible = enriched.filter((b: any) => b.is_accessible);
    res.json(accessible);
  });

  function findBoardLinkedGroup(b: any, createIfMissing = false, actorId?: string) {
    if (!b) return { group: null, conv: null };
    const cleanDept = String(b.department || "").trim();
    const cleanDeptLower = cleanDept.toLowerCase();
    const isSpecificDept =
      Boolean(cleanDeptLower) &&
      !["semua divisi", "all", "kolaborasi"].includes(cleanDeptLower);

    const slug = (isSpecificDept ? cleanDeptLower : String(b.name || "").trim().toLowerCase()).replace(
      /[^a-z0-9]+/g,
      "_"
    );
    const officialId = isSpecificDept ? `group_official_${slug}` : "";
    const targetNameLower = (isSpecificDept ? cleanDeptLower : String(b.name || "").trim().toLowerCase());

    let group = (db.groups || []).find(
      (g: any) =>
        g &&
        ((officialId && g.id === officialId) ||
          g.board_id === b.id ||
          String(g.name || "").trim().toLowerCase() === targetNameLower)
    );
    let conv = (db.conversations || []).find(
      (c: any) =>
        c &&
        c.type === "group" &&
        ((officialId && c.id === officialId) ||
          (group && c.id === group.id) ||
          c.board_id === b.id ||
          String(c.name || "").trim().toLowerCase() === targetNameLower)
    );

    if (!group && !conv && createIfMissing) {
      const newGroupId = officialId || `grp_board_${b.id}`;
      const groupName = isSpecificDept ? cleanDept : (b.name || "Grup Kolaborasi");
      const baseMembers = Array.from(
        new Set([
          ...(Array.isArray(b.member_ids) ? b.member_ids : []),
          ...(Array.isArray(b.invited_member_ids) ? b.invited_member_ids : []),
          ...(actorId ? [actorId] : []),
        ].filter((id) => Boolean(id) && id !== CIRCLE_BOT_ID))
      );
      group = {
        id: newGroupId,
        name: groupName,
        description: isSpecificDept
          ? `Official channel for ${groupName} department discussions`
          : `Grup diskusi kolaborasi untuk Board ${groupName}`,
        group_type: isSpecificDept ? "department" : "public",
        is_verified: isSpecificDept,
        board_id: b.id,
        type: "group",
        created_by: actorId || null,
        created_at: new Date().toISOString(),
        member_ids: baseMembers,
        members: baseMembers,
        manually_joined_ids: [],
        member_count: baseMembers.length,
      };
      db.groups = Array.isArray(db.groups) ? db.groups : [];
      db.groups.push(group);

      conv = { ...group };
      db.conversations = Array.isArray(db.conversations) ? db.conversations : [];
      db.conversations.push(conv);
    } else if (group && !conv) {
      conv = { ...group, type: "group" };
      db.conversations = Array.isArray(db.conversations) ? db.conversations : [];
      db.conversations.push(conv);
    } else if (conv && !group) {
      group = { ...conv, type: "group" };
      db.groups = Array.isArray(db.groups) ? db.groups : [];
      db.groups.push(group);
    }

    return { group, conv };
  }

  function isBoardCollaborativeServer(b: any): boolean {
    if (!b) return false;
    const bd = String(b.department || "").trim().toLowerCase();
    return Boolean(
      b.is_collaborative ||
      b.board_type === "collaborative" ||
      b.board_type === "project" ||
      b.project_id ||
      !bd ||
      bd === "semua divisi" ||
      bd === "all" ||
      bd === "kolaborasi"
    );
  }

  function getBoardAllowedMemberIds(b: any) {
    const humanUsers = (db.users || []).filter(
      (u: any) => u && !u.is_bot && u.role !== "assistant" && u.user_id !== CIRCLE_BOT_ID
    );
    const humanSet = new Set<string>(humanUsers.map((u: any) => String(u.user_id)));
    if (!b) {
      return {
        isCollab: false,
        allowedIds: [] as string[],
        groupMemberIds: [] as string[],
        deptMemberIds: [] as string[],
        invitedIds: [] as string[],
        linkedGroupName: "",
      };
    }

    const isCollab = isBoardCollaborativeServer(b);
    const cleanDept = String(b.department || "").trim();
    const deptLower = cleanDept.toLowerCase();
    const hasSpecificDept =
      !isCollab &&
      Boolean(deptLower) &&
      !["semua divisi", "all", "kolaborasi"].includes(deptLower);

    // 1. Members in the board's linked group (1 group yang sama)
    const { group, conv } = findBoardLinkedGroup(b, false);
    const groupMemberIds = Array.from(
      new Set(
        [
          ...(Array.isArray(group?.member_ids) ? group.member_ids : []),
          ...(Array.isArray(group?.members) ? group.members : []),
          ...(Array.isArray(conv?.member_ids) ? conv.member_ids : []),
          ...(Array.isArray(conv?.members) ? conv.members : []),
        ]
          .map(String)
          .filter((id) => humanSet.has(id))
      )
    );

    // 2. Department members for a division board
    const deptMemberIds = hasSpecificDept
      ? humanUsers
          .filter((u: any) => String(u.department || "").trim().toLowerCase() === deptLower)
          .map((u: any) => String(u.user_id))
      : [];

    // 3. Explicitly invited / assigned board members (+ linked project members)
    const linkedPrj = b.project_id
      ? (db.projects || []).find((p: any) => p && (p.id === b.project_id || p.board_id === b.id))
      : null;
    const invitedIds = Array.from(
      new Set(
        [
          ...(Array.isArray(b.invited_member_ids) ? b.invited_member_ids : []),
          ...(Array.isArray(b.chat_invited_member_ids) ? b.chat_invited_member_ids : []),
          ...(Array.isArray(b.member_ids) ? b.member_ids : []),
          ...(Array.isArray(linkedPrj?.member_ids) ? linkedPrj.member_ids : []),
          ...(isCollab && b.created_by ? [b.created_by] : []),
        ]
          .map(String)
          .filter((id) => humanSet.has(id))
      )
    );

    const allowedIds = Array.from(
      new Set([...groupMemberIds, ...deptMemberIds, ...invitedIds])
    );

    return {
      isCollab,
      allowedIds,
      groupMemberIds,
      deptMemberIds,
      invitedIds,
      linkedGroupName: String(group?.name || conv?.name || (hasSpecificDept ? cleanDept : b.name) || ""),
    };
  }

  function resolveTaskTargetBoard(boardId?: string, projectId?: string, department?: string) {
    const boards = Array.isArray(db.boards) ? db.boards : [];
    if (boardId) {
      const byId = boards.find((b: any) => b && b.id === boardId);
      if (byId) return byId;
    }
    if (projectId) {
      const byPrj = boards.find((b: any) => b && b.project_id === projectId);
      if (byPrj) return byPrj;
    }
    const cleanDept = String(department || "").trim().toLowerCase();
    if (cleanDept && !["semua divisi", "all", "kolaborasi"].includes(cleanDept)) {
      const byDept = boards.find(
        (b: any) => b && String(b.department || "").trim().toLowerCase() === cleanDept
      );
      if (byDept) return byDept;
    }
    return null;
  }

  function findDisallowedBoardParticipants(
    board: any,
    candidateIds: string[],
    existingAllowedIds: string[] = []
  ): string[] {
    if (!board) return [];
    const { allowedIds } = getBoardAllowedMemberIds(board);
    const allowedSet = new Set<string>([
      ...allowedIds,
      ...(existingAllowedIds || []).filter(Boolean).map(String),
    ]);
    return (candidateIds || [])
      .filter(Boolean)
      .map(String)
      .filter((uid) => isHumanWorkspaceUser(uid) && !allowedSet.has(uid));
  }

  app.get("/api/boards/:id/members", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const b = db.boards.find((x: any) => x.id === req.params.id);
    if (!b) return res.status(404).json({ detail: "Board not found" });

    const scopeInfo = getBoardAllowedMemberIds(b);
    const isCollab = scopeInfo.isCollab;

    const { group, conv } = findBoardLinkedGroup(b, false);
    const groupMemIds = new Set<string>([
      ...scopeInfo.groupMemberIds,
      ...(Array.isArray(b.chat_invited_member_ids) ? b.chat_invited_member_ids : []),
    ]);

    const humanList = (db.users || []).filter((u: any) => !u.is_bot && u.role !== "assistant" && u.user_id !== CIRCLE_BOT_ID);
    const primaryMemberSet = new Set<string>(
      isCollab ? scopeInfo.groupMemberIds : [...scopeInfo.deptMemberIds, ...scopeInfo.groupMemberIds]
    );
    const deptUsers = humanList
      .filter((u: any) => primaryMemberSet.has(u.user_id))
      .map((u: any) => sanitizeUser(u));

    const extraIds = scopeInfo.allowedIds.filter((uid) => !primaryMemberSet.has(uid));
    const invitedUsers = humanList
      .filter((u: any) => extraIds.includes(u.user_id))
      .map((u: any) => ({
        ...sanitizeUser(u),
        in_group_chat: groupMemIds.has(u.user_id),
        invite_scope: groupMemIds.has(u.user_id) ? "board_and_chat" : "board_only",
      }));

    res.json({
      board_id: b.id,
      board_name: b.name,
      department: b.department,
      linked_group_id: group?.id || conv?.id || null,
      linked_group_name: group?.name || conv?.name || b.department || b.name,
      board_type: isCollab ? (b.board_type || "collaborative") : "department",
      is_collaborative: isCollab,
      all_workspace_members: false,
      color: b.color,
      dept_users: deptUsers,
      invited_users: invitedUsers,
      allowed_member_ids: scopeInfo.allowedIds,
      total_count: deptUsers.length + invitedUsers.length
    });
  });

  app.post("/api/boards", (req, res) => {
    const user = getReqUser(req);
    if (!user?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const nowIso = new Date().toISOString();
    const memberIds = Array.isArray(req.body.member_ids) && req.body.member_ids.length > 0
      ? req.body.member_ids
      : [user.user_id];
    const b: any = {
      id: `brd_${Date.now()}`,
      ...req.body,
      department: "Semua Divisi",
      board_type: "collaborative",
      is_collaborative: true,
      all_workspace_members: false,
      invited_member_ids: req.body.invited_member_ids || memberIds,
      member_ids: memberIds,
      created_by: user.user_id,
      created_at: nowIso
    };

    // Always link or create a corresponding Project in db.projects
    if (!Array.isArray(db.projects)) db.projects = [];
    let linkedProject = b.project_id
      ? db.projects.find((p: any) => p.id === b.project_id)
      : null;
    if (!linkedProject) {
      linkedProject = {
        id: `prj_${Date.now()}`,
        board_id: b.id,
        name: b.name || "Proyek Kolaborasi",
        description: b.description || "",
        color: b.color || "#60A5FA",
        status: "active",
        progress: 0,
        owner_id: user.user_id,
        member_ids: memberIds,
        label_ids: [],
        department: "Semua Divisi",
        created_at: nowIso
      };
      db.projects.push(linkedProject);
    } else {
      linkedProject.board_id = b.id;
      linkedProject.name = b.name || linkedProject.name;
      if (b.description !== undefined) linkedProject.description = b.description;
      if (b.color) linkedProject.color = b.color;
      linkedProject.member_ids = Array.from(new Set([...(linkedProject.member_ids || []), ...memberIds]));
    }
    b.project_id = linkedProject.id;

    db.boards.push(b);
    saveDbToFile();
    broadcast({ type: "tasks:changed" });
    broadcast({ type: "boards:changed" });
    broadcast({ type: "projects:changed" });
    res.json(b);
  });

  app.patch("/api/boards/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const b = db.boards.find((x: any) => x.id === req.params.id);
    if (!b) return res.status(404).json({ detail: "Board not found" });
    const isOfficialDiv = String(b.id || "").startsWith("brd_div_");
    const isAdminOrMgr = ["super_admin", "workspace_admin", "department_manager", "project_manager"].includes(reqUser.role);
    const userLevel = String(reqUser.org_level || "").trim().toLowerCase();
    const isDeptLeader =
      ["c level", "direktur", "manager", "lead"].includes(userLevel) &&
      String(reqUser.department || "").trim().toLowerCase() === String(b.department || "").trim().toLowerCase();
    if (isOfficialDiv && !isAdminOrMgr && !isDeptLeader) {
      return res.status(403).json({ detail: "Hanya Admin, Manajer, atau Lead divisi yang dapat mengubah nama board divisi." });
    }
    const patch = { ...(req.body || {}) };
    delete patch.id;
    delete patch.system_key;
    delete patch.is_protected;

    if (isOfficialDiv) {
      if (patch.reset_name) {
        b.name = b.department || b.name;
        b.custom_name_set = false;
      } else if (patch.name !== undefined) {
        const cleanName = String(patch.name || "").trim();
        if (!cleanName) {
          return res.status(400).json({ detail: "Nama board tidak boleh kosong." });
        }
        b.name = cleanName;
        b.custom_name_set = cleanName !== String(b.department || "").trim();
      }
      if (patch.description !== undefined) b.description = String(patch.description || "");
      if (patch.color) b.color = patch.color;
    } else {
      if (patch.name !== undefined) {
        const cleanName = String(patch.name || "").trim();
        if (!cleanName) {
          return res.status(400).json({ detail: "Nama board tidak boleh kosong." });
        }
        patch.name = cleanName;
      }
      Object.assign(b, patch);
      b.is_collaborative = true;
      b.board_type = "collaborative";
      b.department = "Semua Divisi";
      b.all_workspace_members = false;
      if (Array.isArray(req.body.member_ids)) {
        b.invited_member_ids = [...req.body.member_ids];
      }
      const linkedPrj = (db.projects || []).find(
        (p: any) => p.id === b.project_id || p.board_id === b.id
      );
      if (linkedPrj) {
        if (b.name) linkedPrj.name = b.name;
        if (b.description !== undefined) linkedPrj.description = b.description;
        if (b.color) linkedPrj.color = b.color;
        if (Array.isArray(b.member_ids)) linkedPrj.member_ids = b.member_ids;
      }
    }
    saveDbToFile();
    broadcast({ type: "tasks:changed" });
    broadcast({ type: "boards:changed" });
    broadcast({ type: "projects:changed" });
    res.json(b);
  });

  app.post("/api/boards/:id/invite", (req, res) => {
    const actor = getReqUser(req);
    if (!actor?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const b = db.boards.find((x: any) => x.id === req.params.id);
    if (!b) return res.status(404).json({ detail: "Board not found" });

    const rawIds = req.body.user_ids || (req.body.user_id ? [req.body.user_id] : []);
    const userIdsToAdd = (Array.isArray(rawIds) ? rawIds : [rawIds]).filter((id: string) => Boolean(id) && id !== CIRCLE_BOT_ID);
    const alsoAddGroupChat = Boolean(
      req.body.include_group_chat === true ||
      req.body.invite_scope === "board_and_chat"
    );

    b.invited_member_ids = Array.isArray(b.invited_member_ids) ? b.invited_member_ids : [];
    const beforeCount = b.invited_member_ids.length;
    b.invited_member_ids = Array.from(new Set([...b.invited_member_ids, ...userIdsToAdd]));
    b.member_ids = Array.from(new Set([...(Array.isArray(b.member_ids) ? b.member_ids : []), ...b.invited_member_ids]));
    b.chat_invited_member_ids = Array.isArray(b.chat_invited_member_ids) ? b.chat_invited_member_ids : [];

    let joinedGroupName = "";

    if (alsoAddGroupChat) {
      b.chat_invited_member_ids = Array.from(new Set([...b.chat_invited_member_ids, ...userIdsToAdd]));
      const { group, conv } = findBoardLinkedGroup(b, true, actor?.user_id);
      joinedGroupName = group?.name || conv?.name || b.department || b.name;

      [group, conv].forEach((targetGrp: any) => {
        if (!targetGrp) return;
        const curMems = Array.isArray(targetGrp.member_ids)
          ? targetGrp.member_ids
          : Array.isArray(targetGrp.members)
          ? targetGrp.members
          : [];
        const nextMems = Array.from(new Set([...curMems, ...userIdsToAdd].filter((id) => Boolean(id) && id !== CIRCLE_BOT_ID)));
        targetGrp.member_ids = nextMems;
        targetGrp.members = nextMems;
        targetGrp.member_count = nextMems.length;
        const curManual = Array.isArray(targetGrp.manually_joined_ids) ? targetGrp.manually_joined_ids : [];
        targetGrp.manually_joined_ids = Array.from(new Set([...curManual, ...userIdsToAdd]));
        if (Array.isArray(targetGrp.left_member_ids)) {
          targetGrp.left_member_ids = targetGrp.left_member_ids.filter((id: string) => !userIdsToAdd.includes(id));
        }
      });
    } else {
      // Ensure board-only invite does NOT mark them in chat_invited_member_ids if they weren't already
      // (unless req.body.keep_existing_chat is set)
      if (req.body.invite_scope === "board_only") {
        b.chat_invited_member_ids = b.chat_invited_member_ids.filter((id: string) => !userIdsToAdd.includes(id));
      }
    }

    userIdsToAdd.forEach((uid: string) => {
      if (uid && uid !== actor?.user_id) {
        createNotification({
          user_id: uid,
          title: alsoAddGroupChat
            ? `Diundang ke Board & Group Chat ${b.name}`
            : `Diundang ke Board ${b.name}`,
          body: alsoAddGroupChat
            ? `${actor?.name || "Rekan kerja"} mengundang Anda untuk mengakses Board ${b.name} sekaligus bergabung ke Group Chat ${joinedGroupName}.`
            : `${actor?.name || "Rekan kerja"} mengundang Anda untuk mengakses Board ${b.name} (Akses Board Saja).`,
          type: "board_invite",
          category: "tasks",
          actor_id: actor?.user_id,
          link: `/tasks?board=${b.id}`
        });
      }
    });

    saveDbToFile(true);
    broadcast({ type: "tasks:changed" });
    broadcast({ type: "boards:changed" });
    if (alsoAddGroupChat) {
      broadcast({ type: "groups:changed" });
      broadcast({ type: "conversations:changed" });
    }
    res.json({
      success: true,
      board: b,
      include_group_chat: alsoAddGroupChat,
      joined_group_name: joinedGroupName || null,
      invited_member_ids: b.invited_member_ids,
      newly_invited: b.invited_member_ids.length - beforeCount
    });
  });

  app.post("/api/boards/:id/remove-member", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const b = db.boards.find((x: any) => x.id === req.params.id);
    if (!b) return res.status(404).json({ detail: "Board not found" });

    const targetUid = req.body.user_id;
    if (targetUid) {
      b.invited_member_ids = (b.invited_member_ids || []).filter((id: string) => id !== targetUid);
      b.member_ids = (b.member_ids || []).filter((id: string) => id !== targetUid);
      b.chat_invited_member_ids = (b.chat_invited_member_ids || []).filter((id: string) => id !== targetUid);

      const targetUser = (db.users || []).find((u: any) => u.user_id === targetUid);
      const { group, conv } = findBoardLinkedGroup(b, false);
      [group, conv].forEach((targetGrp: any) => {
        if (!targetGrp) return;
        const userDeptLower = String(targetUser?.department || "").trim().toLowerCase();
        const grpNameLower = String(targetGrp.name || "").trim().toLowerCase();
        const isNativeDeptMember = Boolean(userDeptLower && userDeptLower === grpNameLower);
        if (Array.isArray(targetGrp.manually_joined_ids)) {
          targetGrp.manually_joined_ids = targetGrp.manually_joined_ids.filter((id: string) => id !== targetUid);
        }
        if (!isNativeDeptMember) {
          if (Array.isArray(targetGrp.member_ids)) {
            targetGrp.member_ids = targetGrp.member_ids.filter((id: string) => id !== targetUid);
            targetGrp.member_count = targetGrp.member_ids.length;
          }
          if (Array.isArray(targetGrp.members)) {
            targetGrp.members = targetGrp.members.filter((id: string) => id !== targetUid);
          }
        }
      });

      saveDbToFile(true);
      broadcast({ type: "tasks:changed" });
      broadcast({ type: "boards:changed" });
      broadcast({ type: "groups:changed" });
      broadcast({ type: "conversations:changed" });
    }
    res.json({ success: true, board: b });
  });

  app.delete("/api/boards/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const target = db.boards.find((b: any) => b.id === req.params.id);
    if (!target) return res.status(404).json({ detail: "Board tidak ditemukan." });
    if (isProtectedSalesPipelineBoard(target)) {
      return res.status(403).json({
        detail: "Board Sales Pipeline tidak dapat dihapus karena merupakan board bawaan fitur Sales Pipeline.",
      });
    }
    if (String(target.id || "").startsWith("brd_div_")) {
      return res.status(403).json({
        detail: "Board resmi divisi tidak dapat dihapus.",
      });
    }
    db.boards = db.boards.filter((b: any) => b.id !== req.params.id);
    db.projects = (db.projects || []).filter(
      (p: any) =>
        isProtectedSalesPipelineProject(p) ||
        (p.id !== target.project_id && p.board_id !== target.id)
    );
    saveDbToFile();
    broadcast({ type: "tasks:changed" });
    broadcast({ type: "boards:changed" });
    broadcast({ type: "projects:changed" });
    res.json({ success: true });
  });

  // Groups & Channels Endpoints
  const isGroupAdmin = (g: any, user: any): boolean => {
    if (!g || !user?.user_id) return false;
    const rawMems = Array.isArray(g.member_ids)
      ? g.member_ids
      : (Array.isArray(g.members) ? g.members : []);
    // Enforce reasonable boundary: nobody (including Super Admin) can manage or force-enter a group they are not a member of.
    if (!rawMems.includes(user.user_id)) return false;
    if (g.created_by && g.created_by === user.user_id) return true;
    const admins = Array.isArray(g.admin_ids) ? g.admin_ids : [];
    if (admins.includes(user.user_id)) return true;
    const isDeptGroup = g.group_type === "department" || String(g.id || "").startsWith("group_official_");
    if (isDeptGroup && user.role === "super_admin") return true;
    if (
      isDeptGroup &&
      ["manager", "department_manager", "project_manager"].includes(user.role) &&
      user.department &&
      String(user.department).trim().toLowerCase() === String(g.name || "").trim().toLowerCase()
    ) {
      return true;
    }
    return false;
  };

  function buildGroupsBrowseList(reqUser: any) {
    const userId = reqUser?.user_id;
    const convById = new Map<string, any>();
    for (const c of db.conversations || []) {
      if (c?.id) convById.set(c.id, c);
    }
    return (db.groups || []).map((g: any) => {
      const conv = convById.get(g.id);
      const rawMems = conv?.member_ids || g.member_ids || [];
      const mems = Array.from(new Set(rawMems.filter((id: string) => Boolean(id) && id !== CIRCLE_BOT_ID)));
      const adminIds = Array.from(
        new Set([g.created_by || conv?.created_by, ...(Array.isArray(conv?.admin_ids) ? conv.admin_ids : (Array.isArray(g.admin_ids) ? g.admin_ids : []))].filter(Boolean))
      );
      const rawReqs = Array.isArray(conv?.join_requests) ? conv.join_requests : (Array.isArray(g.join_requests) ? g.join_requests : []);
      const pendingReqs = rawReqs.filter((r: any) => r && r.user_id && r.status === "pending");
      const rawInvs = Array.isArray(conv?.invitations) ? conv.invitations : (Array.isArray(g.invitations) ? g.invitations : []);
      const pendingInvs = rawInvs.filter((inv: any) => inv && inv.user_id && inv.status === "pending");
      const canManage = isGroupAdmin({ ...g, member_ids: mems, admin_ids: adminIds, created_by: g.created_by || conv?.created_by }, reqUser);
      const isMember = Boolean(userId && mems.includes(userId));
      const hasInvitation = Boolean(userId && pendingInvs.some((inv: any) => inv.user_id === userId));
      const resolvedGroupType = conv?.group_type || g.group_type || (String(g.id || "").startsWith("group_official_") ? "department" : "public");
      const isDeptGroup = resolvedGroupType === "department" || String(g.id || "").startsWith("group_official_");
      return {
        ...g,
        ...(conv ? { name: conv.name || g.name, description: conv.description ?? g.description, image: conv.image ?? g.image, archived: conv.archived ?? g.archived, location: conv.location ?? g.location } : {}),
        group_type: resolvedGroupType,
        is_verified: isDeptGroup,
        created_by: g.created_by || conv?.created_by || adminIds[0] || null,
        admin_ids: adminIds,
        member_ids: mems,
        is_member: isMember,
        has_pending_request: Boolean(userId && pendingReqs.some((r: any) => r.user_id === userId)),
        has_invitation: hasInvitation,
        can_manage: canManage,
        join_requests: canManage ? pendingReqs : [],
        invitations: canManage ? pendingInvs : [],
        member_count: mems.length
      };
    }).filter((g: any) => g.is_member || g.has_invitation);
  }

  app.get("/api/groups/browse", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    res.json(buildGroupsBrowseList(reqUser));
  });

  app.post("/api/groups", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) {
      return res.status(401).json({ detail: "Autentikasi diperlukan untuk membuat grup." });
    }
    const rawGroupType = String(req.body?.group_type || "public").trim().toLowerCase();
    if (rawGroupType === "department") {
      return res.status(403).json({
        detail: "Grup bertipe Divisi tidak dapat dibuat secara manual.",
      });
    }
    const groupType = ["public", "private", "project"].includes(rawGroupType) ? rawGroupType : "public";
    const groupName = String(req.body?.name || "").trim().slice(0, 120);
    if (!groupName) {
      return res.status(400).json({ detail: "Nama grup wajib diisi." });
    }
    const creatorId = reqUser.user_id;
    const rawMembers = Array.isArray(req.body?.member_ids) ? req.body.member_ids : [];
    const rawDeputies = Array.isArray(req.body?.deputy_admin_ids)
      ? req.body.deputy_admin_ids
      : (Array.isArray(req.body?.admin_ids) ? req.body.admin_ids : []);
    const cleanDeputies = rawDeputies.filter((id: any) => typeof id === "string" && id.trim() && id !== CIRCLE_BOT_ID);
    const adminIds = Array.from(new Set([creatorId, ...cleanDeputies]));
    const cleanMembers = Array.from(new Set([creatorId, ...adminIds, ...rawMembers])).filter((id: any) => typeof id === "string" && id.trim() && id !== CIRCLE_BOT_ID);
    const g = {
      id: `conv_${Date.now()}`,
      name: groupName,
      description: String(req.body?.description || "").trim().slice(0, 1000),
      location: String(req.body?.location || "").trim().slice(0, 120),
      image: typeof req.body?.image === "string" ? req.body.image.trim() : "",
      type: "group",
      group_type: groupType,
      is_member: true,
      is_verified: false,
      created_by: creatorId,
      admin_ids: adminIds,
      join_requests: [],
      member_ids: cleanMembers,
      members: cleanMembers,
      member_count: cleanMembers.length,
      unread: 0,
      last_message_preview: "",
      last_message_at: new Date().toISOString(),
    };
    db.groups.push(g);
    db.conversations.push({ ...g });

    saveDbToFile(true);
    broadcast({ type: "groups:changed", data: g });
    broadcast({ type: "conversation:upsert", data: g });
    broadcast({ type: "boards:changed" });
    res.json(g);
  });

  // Team Stats helper + Endpoint for MonthlyStats / TeamPerformance (scoped per division board)
  function computeTeamStatsForUser(
    reqUser: any,
    opts: { range?: string; anchor?: string; board_id?: string; department?: string; _skipPeerScopes?: boolean } = {}
  ): any {
    const isSuper = reqUser?.role === "super_admin" || reqUser?.role === "workspace_admin";
    const userDept = String(reqUser?.department || "").trim().toLowerCase();
    const range = opts.range || "7d";
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const anchor = opts.anchor || todayStr;

    const isCollabBoard = (b: any) => {
      if (!b) return false;
      const bd = String(b.department || "").trim().toLowerCase();
      return Boolean(
        b.is_collaborative ||
        b.board_type === "collaborative" ||
        b.board_type === "project" ||
        b.project_id ||
        !bd ||
        bd === "semua divisi" ||
        bd === "all" ||
        bd === "kolaborasi"
      );
    };

    const allBoards = Array.isArray(db.boards) ? db.boards : [];
    const allDbTasks = Array.isArray(db.tasks) ? db.tasks : [];
    const allDbUsers = Array.isArray(db.users) ? db.users : [];

    const taskMatchesBoard = (t: any, b: any) => {
      if (!t || !b) return false;
      if (t.board_id === b.id) return true;
      const bDept = String(b.department || "").trim().toLowerCase();
      const tDept = String(t.department || "").trim().toLowerCase();
      if (!t.board_id && bDept && tDept && tDept === bDept && !isCollabBoard(b)) return true;
      return false;
    };

    const accessibleBoards = allBoards.filter((b: any) => {
      if (isSuper) return true;
      const bDept = String(b.department || "").trim().toLowerCase();
      const isCollab = isCollabBoard(b);
      const isDeptMember = Boolean(userDept && bDept && bDept === userDept);
      const isInvited = Boolean(reqUser?.user_id && Array.isArray(b.invited_member_ids) && b.invited_member_ids.includes(reqUser.user_id));
      const isCollabMember = Boolean(
        isCollab &&
        (b.all_workspace_members !== false ||
          bDept === "semua divisi" ||
          (reqUser?.user_id && Array.isArray(b.member_ids) && b.member_ids.includes(reqUser.user_id)))
      );
      const isCreator = Boolean(reqUser?.user_id && b.created_by === reqUser.user_id);
      return isDeptMember || isInvited || isCollabMember || isCreator;
    });

    // Prioritize user's own division board first
    const orderedBoards = [...accessibleBoards].sort((a: any, b: any) => {
      const aOwn = userDept && String(a.department || "").trim().toLowerCase() === userDept && !isCollabBoard(a) ? 1 : 0;
      const bOwn = userDept && String(b.department || "").trim().toLowerCase() === userDept && !isCollabBoard(b) ? 1 : 0;
      if (bOwn !== aOwn) return bOwn - aOwn;
      const aCol = isCollabBoard(a) ? 1 : 0;
      const bCol = isCollabBoard(b) ? 1 : 0;
      if (aCol !== bCol) return aCol - bCol;
      return 0;
    });

    const requestedBoardId = String(opts.board_id || "").trim();
    const requestedDept = String(opts.department || "").trim().toLowerCase();

    let scopeMode: "board" | "all" = "board";
    let targetBoard: any = null;

    if (requestedBoardId === "all" && isSuper) {
      scopeMode = "all";
    } else if (requestedBoardId) {
      targetBoard = orderedBoards.find((b: any) => b.id === requestedBoardId) || null;
    } else if (requestedDept) {
      targetBoard = orderedBoards.find((b: any) => String(b.department || "").trim().toLowerCase() === requestedDept) || null;
    }

    if (scopeMode === "board" && !targetBoard) {
      const ownBoard = orderedBoards.find(
        (b: any) => userDept && String(b.department || "").trim().toLowerCase() === userDept && !isCollabBoard(b)
      );
      if (ownBoard) {
        const ownHasTasks = allDbTasks.some((t: any) => !t.archived && taskMatchesBoard(t, ownBoard));
        // For Super Admin in Management without active tasks, pick the first active division board so stats immediately show real division load
        if (isSuper && !ownHasTasks) {
          targetBoard =
            orderedBoards.find((b: any) => !isCollabBoard(b) && allDbTasks.some((t: any) => !t.archived && taskMatchesBoard(t, b))) ||
            ownBoard;
        } else {
          targetBoard = ownBoard;
        }
      } else {
        targetBoard =
          orderedBoards.find((b: any) => allDbTasks.some((t: any) => !t.archived && taskMatchesBoard(t, b))) ||
          orderedBoards[0] ||
          null;
      }
      if (!targetBoard && isSuper) scopeMode = "all";
    }

    let scopedTasks: any[];
    let scopedUsers: any[];

    if (scopeMode === "board" && targetBoard) {
      scopedTasks = allDbTasks.filter((t: any) => taskMatchesBoard(t, targetBoard));
      const bDept = String(targetBoard.department || "").trim().toLowerCase();
      const isCollab = isCollabBoard(targetBoard);
      const invitedSet = new Set<string>(Array.isArray(targetBoard.invited_member_ids) ? targetBoard.invited_member_ids : []);
      const explicitMemberSet = new Set<string>(Array.isArray(targetBoard.member_ids) ? targetBoard.member_ids : []);
      const assignedOnBoardSet = new Set<string>();
      scopedTasks.forEach((t: any) => {
        if (t.assignee_id) assignedOnBoardSet.add(t.assignee_id);
        if (Array.isArray(t.assignee_ids)) t.assignee_ids.forEach((id: string) => id && assignedOnBoardSet.add(id));
      });

      if (isCollab) {
        scopedUsers = allDbUsers.filter((u: any) => {
          if (!u || u.is_bot || u.role === "assistant" || u.user_id === CIRCLE_BOT_ID) return false;
          if (targetBoard.all_workspace_members !== false) {
            return assignedOnBoardSet.size > 0
              ? assignedOnBoardSet.has(u.user_id) || invitedSet.has(u.user_id) || explicitMemberSet.has(u.user_id)
              : true;
          }
          return explicitMemberSet.has(u.user_id) || invitedSet.has(u.user_id) || assignedOnBoardSet.has(u.user_id);
        });
      } else {
        scopedUsers = allDbUsers.filter((u: any) => {
          if (!u || u.is_bot || u.role === "assistant" || u.user_id === CIRCLE_BOT_ID) return false;
          const uDept = String(u.department || "").trim().toLowerCase();
          return (
            (bDept && uDept === bDept) ||
            invitedSet.has(u.user_id) ||
            assignedOnBoardSet.has(u.user_id)
          );
        });
      }
    } else if (isSuper) {
      scopeMode = "all";
      scopedTasks = allDbTasks;
      scopedUsers = allDbUsers;
    } else {
      // Non-admin fallback strictly to user's own department tasks/members
      scopedTasks = allDbTasks.filter((t: any) =>
        Boolean(userDept && String(t.department || "").trim().toLowerCase() === userDept)
      );
      scopedUsers = allDbUsers.filter(
        (u: any) => !u.is_bot && u.role !== "assistant" && u.user_id !== CIRCLE_BOT_ID &&
          (!userDept || String(u.department || "").trim().toLowerCase() === userDept)
      );
    }

    const WIB_OFFSET_MS = 7 * 3600000;
    const toWibDateStr = (val: any): string => {
      if (!val) return "";
      const str = String(val).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
      const d = new Date(str);
      if (isNaN(d.getTime())) return str.slice(0, 10);
      return new Date(d.getTime() + WIB_OFFSET_MS).toISOString().slice(0, 10);
    };
    const parseDeadlineEndMs = (val: any): number | null => {
      if (!val) return null;
      const str = String(val).trim();
      if (!str) return null;
      if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
        const d = new Date(`${str}T23:59:59.999+07:00`);
        return isNaN(d.getTime()) ? null : d.getTime();
      }
      const d = new Date(str);
      return isNaN(d.getTime()) ? null : d.getTime();
    };
    const parseTaskCompletedMs = (t: any, fallbackMs: number): number => {
      const raw = t?.completed_at || t?.submit_date || t?.archived_at || t?.updated_at || t?.created_at;
      if (!raw) return fallbackMs;
      const str = String(raw).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
        const d = new Date(`${str}T12:00:00.000+07:00`);
        return isNaN(d.getTime()) ? fallbackMs : d.getTime();
      }
      const d = new Date(str);
      return isNaN(d.getTime()) ? fallbackMs : d.getTime();
    };

    const nowMs = now.getTime();
    const wibNow = new Date(nowMs + WIB_OFFSET_MS);
    const wibTodayStr = wibNow.toISOString().slice(0, 10);

    let week: string[] = [];
    if (range === "4w") {
      week = Array.from({ length: 30 }, (_, i) => {
        const d = new Date(wibNow.getTime() - (29 - i) * 86400000);
        return d.toISOString().slice(0, 10);
      });
    } else {
      const dayOfWeek = (wibNow.getUTCDay() + 6) % 7; // 0 for Monday, 6 for Sunday in WIB
      const mondayMs = wibNow.getTime() - dayOfWeek * 86400000;
      week = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(mondayMs + i * 86400000);
        return d.toISOString().slice(0, 10);
      });
    }

    // Dynamic task stats scoped strictly to active division / board
    // Classify every task into 4 mutually exclusive buckets:
    // 1. doneOnTimeTasks: completed on or before deadline (or without deadline)
    // 2. doneLateTasks: completed AFTER deadline
    // 3. activeOverdueTasks: NOT completed yet and deadline has already passed
    // 4. activeOnTrackTasks: NOT completed yet and within deadline (or without deadline)
    const totalTasks = scopedTasks.length;
    const doneOnTimeTasks: any[] = [];
    const doneLateTasks: any[] = [];
    const activeOverdueTasks: any[] = [];
    const activeOnTrackTasks: any[] = [];

    scopedTasks.forEach((t: any) => {
      if (!t) return;
      const isDone = t.status === "done" || Boolean(t.archived);
      const dlMs = parseDeadlineEndMs(t.deadline);
      if (isDone) {
        const compMs = parseTaskCompletedMs(t, nowMs);
        if (dlMs !== null && compMs > dlMs) {
          doneLateTasks.push(t);
        } else {
          doneOnTimeTasks.push(t);
        }
      } else {
        if (dlMs !== null && nowMs > dlMs) {
          activeOverdueTasks.push(t);
        } else {
          activeOnTrackTasks.push(t);
        }
      }
    });

    const doneCount = doneOnTimeTasks.length + doneLateTasks.length;
    const activeOverdueCount = activeOverdueTasks.length;
    const activeOnTrackCount = activeOnTrackTasks.length;
    const activeCount = activeOverdueCount + activeOnTrackCount;

    // Ketepatan Waktu (On-Time SLA):
    // - Numerator (on_time): tasks actually completed on or before their deadline (doneOnTimeTasks)
    // - Denominator (due): all tasks that have been completed OR have already passed their deadline (doneCount + activeOverdueCount)
    // This ensures:
    //   1) Unfinished in-progress tasks are never falsely counted as "selesai tepat waktu"
    //   2) When 0 tasks are completed, on_time is 0 and on_time_rate is 0%
    //   3) Both active overdue tasks and tasks completed late reduce the on-time percentage
    //   4) Future in-progress tasks don't unfairly penalize teams that completed 100% of due/done tasks on time
    const evaluatedDueCount = doneCount + activeOverdueCount;
    const onTimeCount = doneOnTimeTasks.length;
    const onTimeRate = evaluatedDueCount > 0 ? Math.round((onTimeCount / evaluatedDueCount) * 100) : 0;

    const series = week.map((d) => {
      const matchedDone = scopedTasks.filter((t: any) => {
        const isDone = t.status === "done" || Boolean(t.archived);
        if (!isDone) return false;
        const compDate = toWibDateStr(t.completed_at || t.submit_date || t.archived_at || t.updated_at);
        return compDate === d;
      }).length;

      const matchedOverdue = scopedTasks.filter((t: any) => {
        const dlMs = parseDeadlineEndMs(t.deadline);
        if (dlMs === null) return false;
        const deadDate = toWibDateStr(t.deadline);
        if (deadDate !== d) return false;
        const isDone = t.status === "done" || Boolean(t.archived);
        if (!isDone) return nowMs > dlMs;
        const compMs = parseTaskCompletedMs(t, nowMs);
        return compMs > dlMs;
      }).length;

      return {
        start: d,
        name: d.slice(5),
        done: matchedDone,
        Selesai: matchedDone,
        overdue: matchedOverdue,
        Overdue: matchedOverdue
      };
    });

    const { people } = computeWorkspaceWorkload(db, now, anchor, { tasks: scopedTasks, users: scopedUsers });

    const availableScopes = orderedBoards.map((b: any) => ({
      board_id: b.id,
      name: b.name || b.department || "Board",
      department: b.department || "",
      color: b.color || "#3B82F6",
      is_collaborative: isCollabBoard(b),
      task_count: allDbTasks.filter((t: any) => !t.archived && taskMatchesBoard(t, b)).length
    }));

    const activeScopeBoardId = scopeMode === "all" ? "all" : (targetBoard?.id || "");
    const baseResult: any = {
      scope: {
        mode: scopeMode,
        board_id: activeScopeBoardId,
        board_name: scopeMode === "all" ? "Semua Divisi" : (targetBoard?.name || targetBoard?.department || reqUser?.department || "Divisi"),
        department: scopeMode === "all" ? null : (targetBoard?.department || reqUser?.department || null),
        color: scopeMode === "all" ? null : (targetBoard?.color || null),
        is_admin: isSuper,
        total_tasks: totalTasks
      },
      available_scopes: availableScopes,
      today: wibTodayStr,
      anchor,
      range,
      summary: {
        done: doneCount,
        done_on_time: doneOnTimeTasks.length,
        done_late: doneLateTasks.length,
        overdue: activeOverdueCount,
        active_on_track: activeOnTrackCount,
        active: activeCount,
        total: totalTasks,
        on_time_rate: onTimeRate,
        due: evaluatedDueCount,
        on_time: onTimeCount
      },
      week,
      series,
      people
    };

    if (!opts._skipPeerScopes) {
      const scopesStats: Record<string, any> = {};
      if (activeScopeBoardId) {
        scopesStats[activeScopeBoardId] = baseResult;
      }
      for (const b of orderedBoards) {
        if (!b?.id || b.id === activeScopeBoardId) continue;
        scopesStats[b.id] = computeTeamStatsForUser(reqUser, {
          range,
          anchor,
          board_id: b.id,
          _skipPeerScopes: true,
        });
      }
      if (isSuper && activeScopeBoardId !== "all") {
        scopesStats["all"] = computeTeamStatsForUser(reqUser, {
          range,
          anchor,
          board_id: "all",
          _skipPeerScopes: true,
        });
      }
      return {
        ...baseResult,
        scopes_stats: scopesStats,
      };
    }

    return baseResult;
  }

  app.get("/api/stats/team", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    res.json(
      computeTeamStatsForUser(reqUser, {
        range: (req.query.range as string) || "7d",
        anchor: req.query.anchor as string,
        board_id: req.query.board_id as string,
        department: req.query.department as string,
      })
    );
  });

  // Activity & Reminders Endpoints for Dashboard
  app.get("/api/activity", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    res.json(db.activity);
  });

  app.get("/api/reminders", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    res.json(db.reminders);
  });

  app.post("/api/reminders", (req, res) => {
    const actor = getReqUser(req);
    if (!actor?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const r = { id: `rem_${Date.now()}`, user_id: actor.user_id, done: false, ...req.body };
    db.reminders.push(r);
    saveDbToFile();
    res.json(r);
  });

  app.patch("/api/reminders/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const r = db.reminders.find((x: any) => x.id === req.params.id);
    if (r) Object.assign(r, req.body);
    saveDbToFile();
    res.json(r || { success: true });
  });

  app.delete("/api/reminders/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    db.reminders = db.reminders.filter((r: any) => r.id !== req.params.id);
    recordServerDeletedIds([req.params.id]);
    saveDbToFile();
    res.json({ success: true });
  });

  // Org Endpoints
  app.get("/api/org/units", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const sorted = [...(db.org_units || [])].sort((a: any, b: any) => (a.order ?? 999) - (b.order ?? 999));
    res.json(sorted);
  });

  app.post("/api/org/units", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    if (!["super_admin", "workspace_admin"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Super Admin / Workspace Admin yang dapat menambah unit organisasi." });
    }
    db.org_units = Array.isArray(db.org_units) ? db.org_units : [];
    const { member_ids, sync_division = true, ...rest } = req.body || {};
    const name = String(rest.name || "").trim();
    if (!name) return res.status(400).json({ detail: "Nama unit wajib diisi" });
    const divisionName = String(rest.division || name).trim();
    const u = {
      id: rest.id || `unit_${Date.now()}`,
      name,
      division: divisionName,
      description: rest.description || "",
      level: rest.level || (rest.parent_id ? "Division" : "Executive"),
      color: rest.color || "#FF5364",
      head_id: rest.head_id || null,
      parent_id: rest.parent_id || null,
      order: typeof rest.order === "number" ? rest.order : db.org_units.length
    };
    db.org_units.push(u);

    if (sync_division && divisionName) {
      db.workspace.divisions = Array.isArray(db.workspace.divisions) ? db.workspace.divisions : [];
      if (!db.workspace.divisions.some((d: string) => d.toLowerCase() === divisionName.toLowerCase())) {
        db.workspace.divisions.push(divisionName);
      }
      syncDivisionsToOrgUnits(db.workspace.divisions, { removeMissing: false });
    }

    if (Array.isArray(member_ids)) {
      (db.users || []).forEach((usr: any) => {
        if (usr.is_bot || usr.role === "assistant" || usr.user_id === CIRCLE_BOT_ID) return;
        if (member_ids.includes(usr.user_id)) {
          usr.org_unit_id = u.id;
          usr.department = u.division || u.name;
        }
      });
    }

    saveDbToFile();
    broadcast({ type: "org:changed", units: db.org_units });
    broadcast({ type: "workspace:changed" });
    broadcast({ type: "groups:changed" });
    broadcast({ type: "conversations:changed" });
    broadcast({ type: "users:changed" });
    res.json(u);
  });

  app.patch("/api/org/units/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    if (!["super_admin", "workspace_admin"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Super Admin / Workspace Admin yang dapat mengubah unit organisasi." });
    }
    const u = (db.org_units || []).find((x: any) => x.id === req.params.id);
    if (!u) return res.status(404).json({ detail: "Unit tidak ditemukan" });
    const oldDivision = u.division || u.name;
    const { member_ids, sync_division = true, ...patch } = req.body || {};

    if (patch.name && !patch.division && (!u.division || u.division === u.name)) {
      patch.division = patch.name;
    }
    Object.assign(u, patch);
    const newDivision = u.division || u.name;

    if (sync_division && newDivision && Array.isArray(db.workspace.divisions)) {
      const idx = db.workspace.divisions.findIndex((d: string) => d.toLowerCase() === String(oldDivision).toLowerCase());
      if (idx !== -1) {
        db.workspace.divisions[idx] = newDivision;
      } else if (!db.workspace.divisions.some((d: string) => d.toLowerCase() === String(newDivision).toLowerCase())) {
        db.workspace.divisions.push(newDivision);
      }
      // Also rename any matching department group
      if (oldDivision && oldDivision.toLowerCase() !== newDivision.toLowerCase()) {
        [db.groups, db.conversations].forEach((list) => {
          (list || []).forEach((grp: any) => {
            if (grp && String(grp.name || "").toLowerCase() === String(oldDivision).toLowerCase() && (grp.group_type === "department" || grp.is_verified)) {
              grp.name = newDivision;
              grp.description = `Official channel for ${newDivision} department discussions`;
            }
          });
        });
      }
      syncDivisionsToOrgUnits(db.workspace.divisions, { removeMissing: false });
    }

    // Update department for members assigned to this unit
    (db.users || []).forEach((usr: any) => {
      if (usr.is_bot || usr.role === "assistant" || usr.user_id === CIRCLE_BOT_ID) return;
      if (Array.isArray(member_ids)) {
        if (member_ids.includes(usr.user_id)) {
          usr.org_unit_id = u.id;
          usr.department = newDivision;
        } else if (usr.org_unit_id === u.id) {
          usr.org_unit_id = null;
        }
      } else if (usr.org_unit_id === u.id && newDivision) {
        usr.department = newDivision;
      }
    });

    saveDbToFile();
    broadcast({ type: "org:changed", units: db.org_units });
    broadcast({ type: "workspace:changed" });
    broadcast({ type: "groups:changed" });
    broadcast({ type: "conversations:changed" });
    broadcast({ type: "users:changed" });
    res.json(u);
  });

  app.post("/api/org/units/reorder", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    if (!["super_admin", "workspace_admin"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Super Admin / Workspace Admin yang dapat mengatur urutan unit." });
    }
    const { unit_id, direction, ordered_ids } = req.body || {};
    db.org_units = Array.isArray(db.org_units) ? db.org_units : [];

    if (Array.isArray(ordered_ids)) {
      ordered_ids.forEach((id: string, idx: number) => {
        const found = db.org_units.find((u: any) => u.id === id);
        if (found) found.order = idx;
      });
    } else if (unit_id && direction) {
      const target = db.org_units.find((u: any) => u.id === unit_id);
      if (target) {
        const siblings = db.org_units
          .filter((u: any) => (u.parent_id || null) === (target.parent_id || null))
          .sort((a: any, b: any) => (a.order ?? 999) - (b.order ?? 999));
        siblings.forEach((s: any, i: number) => { s.order = i; });
        const idx = siblings.findIndex((s: any) => s.id === unit_id);
        const swapIdx = direction === "up" ? idx - 1 : idx + 1;
        if (idx !== -1 && swapIdx >= 0 && swapIdx < siblings.length) {
          const tempOrder = siblings[idx].order;
          siblings[idx].order = siblings[swapIdx].order;
          siblings[swapIdx].order = tempOrder;
        }
      }
    }

    db.org_units.sort((a: any, b: any) => (a.order ?? 999) - (b.order ?? 999));
    saveDbToFile();
    broadcast({ type: "org:changed", units: db.org_units });
    res.json(db.org_units);
  });

  app.post("/api/org/sync-divisions", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    if (!["super_admin", "workspace_admin"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Super Admin / Workspace Admin yang dapat menyinkronkan divisi." });
    }
    const targetDivs = Array.isArray(req.body?.divisions)
      ? req.body.divisions
      : (db.workspace.divisions || DEFAULT_ALIGNED_DIVISIONS);
    syncDivisionsToOrgUnits(targetDivs, { removeMissing: true });

    // Sync users whose department matches an org_unit
    (db.users || []).forEach((usr: any) => {
      if (usr.is_bot || usr.role === "assistant" || usr.user_id === CIRCLE_BOT_ID) return;
      if (!usr.org_unit_id && usr.department) {
        const matched = db.org_units.find(
          (u: any) =>
            (u.division || "").toLowerCase() === usr.department.toLowerCase() ||
            (u.name || "").toLowerCase() === usr.department.toLowerCase()
        );
        if (matched) usr.org_unit_id = matched.id;
      } else if (usr.org_unit_id) {
        const matched = db.org_units.find((u: any) => u.id === usr.org_unit_id);
        if (matched) usr.department = matched.division || matched.name;
      }
    });

    saveDbToFile();
    broadcast({ type: "org:changed", units: db.org_units });
    broadcast({ type: "workspace:changed" });
    broadcast({ type: "groups:changed" });
    broadcast({ type: "conversations:changed" });
    broadcast({ type: "users:changed" });
    res.json({ units: db.org_units, divisions: db.workspace.divisions, groups: db.groups });
  });

  app.delete("/api/org/units/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    if (!["super_admin", "workspace_admin"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Super Admin / Workspace Admin yang dapat menghapus unit organisasi." });
    }
    const targetId = req.params.id;
    const reassignTo = req.query.reassign_to ? String(req.query.reassign_to) : null;
    const deletedUnit = (db.org_units || []).find((u: any) => u.id === targetId);
    const fallbackParent = reassignTo || deletedUnit?.parent_id || null;

    db.org_units = (db.org_units || []).filter((u: any) => u.id !== targetId);
    recordServerDeletedIds([targetId]);

    // Reassign child sub-units
    db.org_units.forEach((u: any) => {
      if (u.parent_id === targetId) {
        u.parent_id = fallbackParent === u.id ? null : fallbackParent;
      }
    });

    // Reassign members in deleted unit
    const targetReassignUnit = reassignTo ? db.org_units.find((u: any) => u.id === reassignTo) : null;
    (db.users || []).forEach((usr: any) => {
      if (usr.org_unit_id === targetId) {
        usr.org_unit_id = reassignTo || null;
        if (targetReassignUnit) {
          usr.department = targetReassignUnit.division || targetReassignUnit.name;
        }
      }
    });

    // Remove division from workspace.divisions and sync official department groups
    if (deletedUnit && Array.isArray(db.workspace.divisions)) {
      const divName = deletedUnit.division || deletedUnit.name;
      const stillUsed = db.org_units.some(
        (u: any) => (u.division || u.name || "").toLowerCase() === String(divName || "").toLowerCase()
      );
      if (!stillUsed && req.query.remove_division !== "false") {
        db.workspace.divisions = db.workspace.divisions.filter(
          (d: string) => d.toLowerCase() !== String(divName || "").toLowerCase()
        );
      }
      syncDivisionsToOrgUnits(db.workspace.divisions, { removeMissing: true });
    }

    saveDbToFile();
    broadcast({ type: "org:changed", units: db.org_units });
    broadcast({ type: "workspace:changed" });
    broadcast({ type: "groups:changed" });
    broadcast({ type: "conversations:changed" });
    broadcast({ type: "users:changed" });
    res.json({ success: true, units: db.org_units, divisions: db.workspace.divisions });
  });

  app.patch("/api/org/members/:uid", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    if (!["super_admin", "workspace_admin", "department_manager", "project_manager"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Manajer yang dapat mengubah struktur anggota." });
    }
    const m = db.users.find((u: any) => u.user_id === req.params.uid);
    if (!m) return res.status(404).json({ detail: "Anggota tidak ditemukan" });
    const rawPatch = { ...(req.body || {}) };
    delete rawPatch.role;
    delete rawPatch.status;
    delete rawPatch.password;
    delete rawPatch.password_hash;
    delete rawPatch.token_version;
    delete rawPatch.has_password;
    delete rawPatch.is_verified;
    delete rawPatch.verified_at;
    delete rawPatch.user_id;
    if (rawPatch.org_level !== undefined) {
      rawPatch.org_level = normalizeEmployeeOrgLevel(rawPatch.org_level) || null;
    }
    Object.assign(m, rawPatch);
    syncUserOrgAndDepartment(m, rawPatch);
    saveDbToFile();
    broadcast({ type: "users:changed", user: sanitizeUser(m) });
    broadcast({ type: "org:changed", units: db.org_units });
    res.json(sanitizeUser(m));
  });

  app.get("/api/org/export", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    if (!["super_admin", "workspace_admin", "department_manager", "project_manager"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Manajer yang dapat mengekspor struktur organisasi." });
    }
    const rows = [["Unit ID", "Unit Name", "Division", "Level", "Parent Unit ID", "Head Name", "Members Count"]];
    (db.org_units || []).forEach((u: any) => {
      const head = (db.users || []).find((x: any) => x.user_id === u.head_id);
      const memCount = (db.users || []).filter((x: any) => !x.is_bot && x.org_unit_id === u.id).length;
      rows.push([
        u.id || "",
        u.name || "",
        u.division || u.name || "",
        u.level || "Division",
        u.parent_id || "",
        head?.name || "",
        String(memCount)
      ]);
    });
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="organization.csv"');
    res.send(csv);
  });

  app.post("/api/org/import", uploadSingleFile, (req: any, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    if (!["super_admin", "workspace_admin"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Super Admin / Workspace Admin yang dapat mengimpor struktur organisasi." });
    }
    try {
      const raw = req.file ? req.file.buffer.toString("utf-8") : String(req.body?.csv || "");
      const lines = raw.split(/\r?\n/).map((l: string) => l.trim()).filter(Boolean);
      if (lines.length < 2) return res.json({ created: 0, updated: 0 });
      let created = 0;
      let updated = 0;
      const rootUnit = (db.org_units || []).find((u: any) => !u.parent_id);
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(",").map((c: string) => c.replace(/^"|"$/g, "").trim());
        const name = cols[1] || cols[0];
        const division = cols[2] || name;
        const level = cols[3] || "Division";
        if (!name) continue;
        const existing = (db.org_units || []).find((u: any) => u.name.toLowerCase() === name.toLowerCase());
        if (existing) {
          existing.division = division;
          existing.level = level;
          updated++;
        } else {
          db.org_units.push({
            id: `unit_${Date.now()}_${i}`,
            name,
            division,
            level,
            color: "#3B82F6",
            head_id: null,
            parent_id: rootUnit ? rootUnit.id : null,
            order: db.org_units.length
          });
          created++;
        }
      }
      saveDbToFile();
      broadcast({ type: "org:changed", units: db.org_units });
      res.json({ created, updated });
    } catch (e: any) {
      res.status(400).json({ detail: e?.message || "Gagal mengimpor CSV" });
    }
  });

  function computeTrendingTags() {
    const topicMap: Record<
      string,
      {
        tag: string;
        label: string;
        count: number;
        author_ids: string[];
        is_topic: boolean;
        latest_at: string;
      }
    > = {};

    const addEntry = (rawTag: string, isTopic: boolean, authorId?: string, createdAt?: string) => {
      const cleaned = String(rawTag || "").replace(/^#+/, "").trim();
      if (!cleaned) return;
      const key = cleaned.toLowerCase();
      if (!topicMap[key]) {
        topicMap[key] = {
          tag: isTopic ? cleaned : key,
          label: cleaned,
          count: 0,
          author_ids: [],
          is_topic: isTopic,
          latest_at: createdAt || new Date().toISOString()
        };
      } else if (isTopic && !topicMap[key].is_topic) {
        topicMap[key].is_topic = true;
        topicMap[key].tag = cleaned;
        topicMap[key].label = cleaned;
      }
      topicMap[key].count += 1;
      if (authorId && !topicMap[key].author_ids.includes(authorId) && topicMap[key].author_ids.length < 5) {
        topicMap[key].author_ids.push(authorId);
      }
      if (createdAt && new Date(createdAt) > new Date(topicMap[key].latest_at)) {
        topicMap[key].latest_at = createdAt;
      }
    };

    (db.posts || []).forEach((p: any) => {
      const seenInPost = new Set<string>();
      if (p.topic && String(p.topic).trim()) {
        const cleanTopic = String(p.topic).replace(/^#+/, "").trim();
        const k = cleanTopic.toLowerCase();
        seenInPost.add(k);
        addEntry(cleanTopic, true, p.author_id, p.created_at);
      }
      const matches = p.text?.match(/#([\p{L}\p{N}_]{1,40})/gu);
      if (matches) {
        matches.forEach((m: string) => {
          const t = m.slice(1);
          const k = t.toLowerCase();
          if (!seenInPost.has(k)) {
            seenInPost.add(k);
            addEntry(t, false, p.author_id, p.created_at);
          }
        });
      }
    });

    return Object.values(topicMap).sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      if (a.is_topic !== b.is_topic) return a.is_topic ? -1 : 1;
      return new Date(b.latest_at).getTime() - new Date(a.latest_at).getTime();
    });
  }

  function hydratePostForUser(p: any, uid: string, includePreview = true): any {
    if (!p) return p;
    const likes = Array.isArray(p.likes) ? p.likes : [];
    const pollId = p.poll_id || p.poll?.id || null;
    let pollObj = null;
    if (pollId) {
      const foundPoll = (db.polls || []).find((x: any) => x.id === pollId) || p.poll;
      if (foundPoll) {
        pollObj = formatPollForUser(foundPoll, uid);
      }
    }
    const allReplies = includePreview
      ? (db.posts || []).filter((r: any) => r.parent_id === p.id)
      : [];
    const repliesPreview = includePreview
      ? allReplies.slice(-3).map((r: any) => hydratePostForUser(r, uid, false))
      : undefined;

    return {
      ...p,
      likes,
      like_count: likes.length,
      liked: Boolean(uid && likes.includes(uid)),
      reactions: p.reactions || {},
      poll_id: pollId,
      poll: pollObj,
      ...(includePreview
        ? {
            reply_count: allReplies.length,
            replies_preview: repliesPreview
          }
        : {})
    };
  }

  // Post / Feed Endpoints
  app.get("/api/posts", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const uid = reqUser.user_id;
    let list = [...(db.posts || [])].filter((p: any) => !p.parent_id);
    const { tag, before } = req.query;
    if (tag) {
      const qRaw = String(tag).replace(/^#+/, "").trim().toLowerCase();
      const qCompact = qRaw.replace(/\s+/g, "");
      list = list.filter((p: any) => {
        const postTopic = String(p.topic || "").replace(/^#+/, "").trim().toLowerCase();
        if (postTopic && (postTopic === qRaw || postTopic.replace(/\s+/g, "") === qCompact)) {
          return true;
        }
        const txt = String(p.text || "").toLowerCase();
        return txt.includes(`#${qRaw}`) || (qCompact && txt.includes(`#${qCompact}`));
      });
    }
    if (before) {
      list = list.filter((p: any) => new Date(p.created_at) < new Date(String(before)));
    }
    list.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    res.json(list.slice(0, 30).map((p: any) => hydratePostForUser(p, uid, true)));
  });

  app.post("/api/posts", (req, res) => {
    const { text, topic, poll, parent_id, attachments, mention_ids } = req.body;
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const uid = reqUser.user_id;
    let createdPollObj: any = null;
    if (poll && poll.question) {
      db.polls = db.polls || [];
      const rawOpts = Array.isArray(poll.options) ? poll.options.filter((x: any) => String(x || "").trim()) : [];
      const pollId = `poll_${Date.now()}`;
      const newPoll = {
        id: pollId,
        question: String(poll.question).trim(),
        multiple: !!poll.multiple,
        anonymous: !!poll.anonymous,
        allow_change: poll.allow_change !== false,
        expires_at: poll.expires_at || null,
        status: "open",
        options: rawOpts.map((opt: any, idx: number) =>
          typeof opt === "string" ? { id: `opt_${idx + 1}`, text: opt } : opt
        ),
        votes_by_user: {},
        created_by: uid,
        created_at: new Date().toISOString()
      };
      db.polls.push(newPoll);
      createdPollObj = formatPollForUser(newPoll, uid);
    }
    const cleanedTopic = topic ? String(topic).replace(/^#+/, "").trim().slice(0, 50) : null;
    const isNotifiableHumanUser = (u: any) =>
      Boolean(
        u &&
        u.user_id &&
        u.user_id !== uid &&
        !u.is_bot &&
        u.role !== "assistant" &&
        u.user_id !== CIRCLE_BOT_ID &&
        u.status !== "suspended" &&
        u.status !== "pending"
      );
    const activeHumanUsers = (db.users || []).filter(isNotifiableHumanUser);
    const validUserIdSet = new Set(activeHumanUsers.map((u: any) => u.user_id));
    const rawMentionIds = Array.isArray(mention_ids) ? mention_ids : [];
    const hasAllMention =
      /(?<![\p{L}\p{N}._])@semua(?![\p{L}\p{N}_])/iu.test(String(text || "")) ||
      rawMentionIds.includes("semua") ||
      rawMentionIds.includes("__all__");
    const explicitMentionIds = Array.from(
      new Set(rawMentionIds.filter((id: any) => typeof id === "string" && validUserIdSet.has(id)))
    );
    const storedMentionIds = hasAllMention
      ? Array.from(new Set([...explicitMentionIds, "semua"]))
      : explicitMentionIds;

    const newPost = {
      id: `pst_${Date.now()}`,
      author_id: uid,
      topic: cleanedTopic || null,
      text: text || "",
      attachments: attachments || [],
      poll_id: createdPollObj?.id || poll?.id || null,
      poll: createdPollObj || null,
      mention_ids: storedMentionIds,
      parent_id: parent_id || null,
      likes: [],
      like_count: 0,
      liked: false,
      reactions: {},
      reply_count: 0,
      replies_preview: [],
      created_at: new Date().toISOString()
    };
    let updatedParent: any = null;
    if (parent_id) {
      const parent = db.posts.find((p: any) => p.id === parent_id);
      if (parent) {
        parent.reply_count = (parent.reply_count || 0) + 1;
        parent.replies_preview = parent.replies_preview || [];
        parent.replies_preview.push(newPost);
        updatedParent = parent;
      }
    }
    db.posts.unshift(newPost);

    const senderName = reqUser?.name || "Rekan Kerja";
    const senderSafe = reqUser ? sanitizeUser(reqUser) : undefined;
    const cleanedPostText = String(text || "").replace(/\s+/g, " ").trim();
    const rawSnippet =
      cleanedPostText ||
      (createdPollObj?.question ? `Polling: ${createdPollObj.question}` : "") ||
      (Array.isArray(attachments) && attachments.length > 0 ? `Mengirim ${attachments.length} foto di Beranda` : "Membuat postingan baru");
    const postSnippet = rawSnippet.length > 110 ? `${rawSnippet.slice(0, 110)}...` : rawSnippet;
    const targetPostId = parent_id || newPost.id;
    const berandaLink = `/beranda/${targetPostId}`;
    const notifiedUsers = new Set<string>([uid]);

    if (parent_id) {
      // Notify parent author if this is a reply
      if (updatedParent && updatedParent.author_id && !notifiedUsers.has(updatedParent.author_id)) {
        notifiedUsers.add(updatedParent.author_id);
        createNotification({
          user_id: updatedParent.author_id,
          title: "Balasan baru di Beranda",
          body: `${senderName}: ${postSnippet}`,
          type: "post_reply",
          category: "beranda",
          actor_id: uid,
          sender: senderSafe,
          post_id: parent_id,
          link: `/beranda/${parent_id}`
        });
      }
      // Notify mentioned users or @semua in reply
      const replyMentionTargets = hasAllMention
        ? activeHumanUsers.map((u: any) => u.user_id)
        : explicitMentionIds;
      replyMentionTargets.forEach((userId: string) => {
        if (notifiedUsers.has(userId)) return;
        notifiedUsers.add(userId);
        createNotification({
          user_id: userId,
          title: hasAllMention && !explicitMentionIds.includes(userId)
            ? `${senderName} menyebut @semua di balasan Beranda`
            : `${senderName} menyebut Anda di balasan Beranda`,
          body: `${senderName}: ${postSnippet}`,
          type: "post_mention",
          category: "beranda",
          actor_id: uid,
          sender: senderSafe,
          post_id: parent_id,
          link: `/beranda/${parent_id}`
        });
      });
    } else {
      // Notify explicitly mentioned users first
      explicitMentionIds.forEach((userId: string) => {
        if (notifiedUsers.has(userId)) return;
        notifiedUsers.add(userId);
        createNotification({
          user_id: userId,
          title: `${senderName} menyebut Anda di Beranda`,
          body: `${senderName}: ${postSnippet}`,
          type: "post_mention",
          category: "beranda",
          actor_id: uid,
          sender: senderSafe,
          post_id: newPost.id,
          link: berandaLink
        });
      });
      // Notify all remaining active human workspace members of the new Beranda post
      activeHumanUsers.forEach((u: any) => {
        if (notifiedUsers.has(u.user_id)) return;
        notifiedUsers.add(u.user_id);
        createNotification({
          user_id: u.user_id,
          title: hasAllMention
            ? `${senderName} menyebut @semua di Beranda`
            : "Postingan Baru di Beranda",
          body: `${senderName}: ${postSnippet}`,
          type: hasAllMention ? "post_mention" : "post_new",
          category: "beranda",
          actor_id: uid,
          sender: senderSafe,
          post_id: newPost.id,
          link: berandaLink
        });
      });
    }

    saveDbToFile();
    const hydratedNew = hydratePostForUser(newPost, uid, !parent_id);
    broadcast({
      type: "post:new",
      data: hydratedNew,
      parent: updatedParent ? hydratePostForUser(updatedParent, uid, true) : null,
      trending: computeTrendingTags()
    });
    res.json(hydratedNew);
  });

  app.get("/api/posts/trending", (req, res) => {
    res.json(computeTrendingTags());
  });

  app.get("/api/posts/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const uid = reqUser.user_id;
    const p = db.posts.find((x: any) => x.id === req.params.id);
    if (!p) return res.status(404).json({ detail: "Post not found" });
    const replies = db.posts
      .filter((x: any) => x.parent_id === p.id)
      .sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      .map((r: any) => hydratePostForUser(r, uid, false));
    res.json({ ...hydratePostForUser(p, uid, true), replies });
  });

  app.patch("/api/posts/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const uid = reqUser.user_id;
    const p = db.posts.find((x: any) => x.id === req.params.id);
    if (!p) return res.status(404).json({ detail: "Post not found" });

    if (p.author_id !== uid) {
      return res.status(403).json({ detail: "Hanya pembuat postingan yang dapat mengedit postingan ini." });
    }

    if (req.body.text !== undefined) {
      p.text = String(req.body.text);
    }
    if (req.body.topic !== undefined) {
      p.topic = req.body.topic ? String(req.body.topic).replace(/^#+/, "").trim().slice(0, 50) : null;
    }
    if (Array.isArray(req.body.attachments)) {
      p.attachments = req.body.attachments;
    }
    if (Array.isArray(req.body.mention_ids)) {
      p.mention_ids = req.body.mention_ids;
    }
    p.edited = true;
    p.updated_at = new Date().toISOString();

    let updatedParent: any = null;
    if (p.parent_id) {
      const parent = db.posts.find((x: any) => x.id === p.parent_id);
      if (parent) {
        const allReplies = db.posts.filter((r: any) => r.parent_id === parent.id);
        parent.reply_count = allReplies.length;
        parent.replies_preview = allReplies.slice(-3);
        updatedParent = hydratePostForUser(parent, uid, true);
      }
    }

    saveDbToFile();
    const hydrated = hydratePostForUser(p, uid, !p.parent_id);
    broadcast({
      type: "post:updated",
      data: hydrated,
      parent: updatedParent,
      trending: computeTrendingTags()
    });
    res.json(hydrated);
  });

  app.delete("/api/posts/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const uid = reqUser.user_id;
    const target = db.posts.find((p: any) => p.id === req.params.id);
    if (!target) return res.status(404).json({ detail: "Post not found" });
    const isAdminUser = ["super_admin", "workspace_admin"].includes(reqUser.role);
    if (target.author_id !== uid && !isAdminUser) {
      return res.status(403).json({ detail: "Anda tidak memiliki izin untuk menghapus postingan ini." });
    }
    const parentId = target.parent_id || null;
    const removedPostIds = (db.posts || [])
      .filter((p: any) => p && (p.id === req.params.id || p.parent_id === req.params.id))
      .map((p: any) => p.id)
      .filter(Boolean);
    db.posts = db.posts.filter((p: any) => p.id !== req.params.id && p.parent_id !== req.params.id);
    recordServerDeletedIds([req.params.id, ...removedPostIds], "deleted_post_ids");
    let updatedParent: any = null;
    if (parentId) {
      const parent = db.posts.find((p: any) => p.id === parentId);
      if (parent) {
        parent.replies_preview = (parent.replies_preview || []).filter((r: any) => r.id !== req.params.id);
        parent.reply_count = db.posts.filter((r: any) => r.parent_id === parentId).length;
        updatedParent = hydratePostForUser(parent, uid, true);
      }
    }
    saveDbToFile(true);
    broadcast({
      type: "post:deleted",
      id: req.params.id,
      deleted_ids: [req.params.id, ...removedPostIds],
      parent_id: parentId,
      parent: updatedParent,
      trending: computeTrendingTags()
    });
    res.json({ success: true });
  });

  app.post("/api/posts/:id/like", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const p = db.posts.find((x: any) => x.id === req.params.id);
    if (!p) return res.status(404).json({ detail: "Post not found" });
    const uid = reqUser.user_id;
    p.likes = p.likes || [];
    if (p.likes.includes(uid)) {
      p.likes = p.likes.filter((id: string) => id !== uid);
      p.liked = false;
    } else {
      p.likes.push(uid);
      p.liked = true;
    }
    p.like_count = p.likes.length;
    saveDbToFile();
    const hydrated = hydratePostForUser(p, uid, !p.parent_id);
    broadcast({ type: "post:updated", data: hydrated });
    res.json(hydrated);
  });

  app.post("/api/posts/:id/react", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const p = db.posts.find((x: any) => x.id === req.params.id);
    if (!p) return res.status(404).json({ detail: "Post not found" });
    const { emoji } = req.body;
    const uid = reqUser.user_id;
    p.reactions = p.reactions || {};
    p.reactions[emoji] = p.reactions[emoji] || [];
    if (p.reactions[emoji].includes(uid)) {
      p.reactions[emoji] = p.reactions[emoji].filter((id: string) => id !== uid);
      if (!p.reactions[emoji].length) delete p.reactions[emoji];
    } else {
      p.reactions[emoji].push(uid);
    }
    saveDbToFile();
    const hydrated = hydratePostForUser(p, uid, !p.parent_id);
    broadcast({ type: "post:updated", data: hydrated });
    res.json(hydrated);
  });

  // Bounded in-memory LRU cache for hot uploaded media (avatars, logos, chat photos)
  // Eliminates disk syscalls & serves repeat/profile image requests in <0.5ms on Hostinger.
  const HOT_FILE_CACHE_MAX_BYTES = 64 * 1024 * 1024;
  const HOT_FILE_CACHE_MAX_SINGLE = 2.5 * 1024 * 1024;
  const MISSING_FILE_CACHE_TTL_MS = 15_000;
  const hotFileCache = new Map<string, { buffer: Buffer; mimetype: string; etag: string; name: string }>();
  const missingFileCache = new Map<string, number>();
  let hotFileCacheBytes = 0;

  clearMissingFileCacheRef = () => {
    missingFileCache.clear();
  };

  function computeFileEtag(id: string, buf: Buffer): string {
    const hash = crypto.createHash("sha1").update(buf).digest("hex").slice(0, 16);
    return `"${id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24)}-${buf.length}-${hash}"`;
  }

  function putHotFileCache(id: string, buffer: Buffer, mimetype: string, name: string) {
    if (!id || !Buffer.isBuffer(buffer) || buffer.length === 0 || buffer.length > HOT_FILE_CACHE_MAX_SINGLE) {
      return;
    }
    missingFileCache.delete(id);
    const existing = hotFileCache.get(id);
    if (existing) {
      hotFileCacheBytes -= existing.buffer.length;
      hotFileCache.delete(id);
    }
    while (hotFileCacheBytes + buffer.length > HOT_FILE_CACHE_MAX_BYTES && hotFileCache.size > 0) {
      const oldestKey = hotFileCache.keys().next().value;
      if (!oldestKey) break;
      const oldest = hotFileCache.get(oldestKey);
      if (oldest) hotFileCacheBytes -= oldest.buffer.length;
      hotFileCache.delete(oldestKey);
    }
    const etag = computeFileEtag(id, buffer);
    hotFileCache.set(id, { buffer, mimetype, etag, name });
    hotFileCacheBytes += buffer.length;
  }

  function getHotFileCache(id: string) {
    const entry = hotFileCache.get(id);
    if (!entry) return null;
    // Refresh LRU order
    hotFileCache.delete(id);
    hotFileCache.set(id, entry);
    return entry;
  }

  function extractLocalFileId(raw: any): string | null {
    if (typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const m = /^\/api\/files\/([^/?#]+)/.exec(trimmed);
    if (m) return path.basename(m[1]);
    if (!trimmed.includes("/") && !trimmed.startsWith("http") && !trimmed.startsWith("data:")) {
      return path.basename(trimmed);
    }
    return null;
  }

  function isReferencedAvatarFileId(fileId: string): boolean {
    if (!fileId) return false;
    for (const u of db.users || []) {
      if (!u) continue;
      if (extractLocalFileId(u.avatar) === fileId || extractLocalFileId(u.picture) === fileId) {
        return true;
      }
    }
    for (const c of db.conversations || []) {
      if (c && extractLocalFileId(c.image) === fileId) return true;
    }
    for (const g of db.groups || []) {
      if (g && extractLocalFileId(g.image) === fileId) return true;
    }
    return false;
  }

  function sendCachedBufferResponse(
    req: any,
    res: any,
    entry: { buffer: Buffer; mimetype: string; etag: string; name: string },
    { isDownload = false, dlName = "", cacheControl = "public, max-age=31536000, immutable" } = {}
  ) {
    res.setHeader("ETag", entry.etag);
    if (!isDownload) {
      res.setHeader("Cache-Control", cacheControl);
      const ifNoneMatch = String(req.headers?.["if-none-match"] || "").trim();
      if (ifNoneMatch && (ifNoneMatch === entry.etag || ifNoneMatch === `W/${entry.etag}`)) {
        return res.status(304).end();
      }
    } else {
      const cleanDl = (dlName || entry.name || "file").replace(/["\r\n]/g, "");
      res.setHeader("Content-Disposition", `attachment; filename="${cleanDl}"`);
    }
    res.setHeader("Content-Type", entry.mimetype || "application/octet-stream");
    res.setHeader("Content-Length", String(entry.buffer.length));
    return res.end(entry.buffer);
  }

  async function resolveAndCacheFileBuffer(rawId: string, defaultMime = "application/octet-stream") {
    const safeId = path.basename(String(rawId || ""));
    if (!safeId || safeId.startsWith(".")) return null;

    const cached = getHotFileCache(safeId);
    if (cached) return cached;

    const missedAt = missingFileCache.get(safeId);
    if (missedAt && Date.now() - missedAt < MISSING_FILE_CACHE_TTL_MS) {
      return null;
    }

    const file = db.files[safeId] || db.files[rawId];
    const uploadsRoot = path.resolve(UPLOADS_DIR);
    const mimeFromExt = (fname: string) => {
      const ext = path.extname(fname).toLowerCase();
      if (ext === ".webp") return "image/webp";
      if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
      if (ext === ".png") return "image/png";
      if (ext === ".gif") return "image/gif";
      if (ext === ".svg") return "image/svg+xml";
      if (ext === ".pdf") return "application/pdf";
      if (ext === ".mp3") return "audio/mpeg";
      if (ext === ".wav") return "audio/wav";
      return defaultMime;
    };

    if (file?.filename) {
      const safeFilename = path.basename(String(file.filename));
      const diskPath = path.resolve(uploadsRoot, safeFilename);
      if (diskPath.startsWith(uploadsRoot + path.sep)) {
        try {
          const stat = await fs.promises.stat(diskPath);
          if (stat.isFile()) {
            const mimetype = file.mimetype || mimeFromExt(safeFilename);
            if (stat.size <= HOT_FILE_CACHE_MAX_SINGLE) {
              const buf = await fs.promises.readFile(diskPath);
              const name = file.name || safeFilename;
              putHotFileCache(safeId, buf, mimetype, name);
              return getHotFileCache(safeId) || { buffer: buf, mimetype, etag: computeFileEtag(safeId, buf), name };
            }
            return { diskPath, mimetype, name: file.name || safeFilename };
          }
        } catch {}
      }
    }

    if (file && Buffer.isBuffer(file.buffer)) {
      const mimetype = file.mimetype || defaultMime;
      const name = file.name || file.filename || `${safeId}.bin`;
      putHotFileCache(safeId, file.buffer, mimetype, name);
      return getHotFileCache(safeId) || { buffer: file.buffer, mimetype, etag: computeFileEtag(safeId, file.buffer), name };
    }

    // Async disk lookup by file id prefix (useful after backup restore if metadata was partial)
    try {
      const entries = await fs.promises.readdir(uploadsRoot);
      const diskMatch = entries.find((fname) => fname === safeId || fname.startsWith(`${safeId}.`));
      if (diskMatch) {
        const matchedPath = path.resolve(uploadsRoot, diskMatch);
        if (matchedPath.startsWith(uploadsRoot + path.sep)) {
          const stat = await fs.promises.stat(matchedPath);
          if (stat.isFile()) {
            const mimetype = mimeFromExt(diskMatch);
            if (stat.size <= HOT_FILE_CACHE_MAX_SINGLE) {
              const buf = await fs.promises.readFile(matchedPath);
              putHotFileCache(safeId, buf, mimetype, diskMatch);
              return getHotFileCache(safeId) || { buffer: buf, mimetype, etag: computeFileEtag(safeId, buf), name: diskMatch };
            }
            return { diskPath: matchedPath, mimetype, name: diskMatch };
          }
        }
      }
    } catch {}

    const pgFile = await getUploadedFileFromPostgres(safeId);
    if (pgFile?.contentBase64) {
      const buf = Buffer.from(pgFile.contentBase64, "base64");
      const pgSafeName = path.basename(pgFile.filename || `${safeId}.bin`);
      const pgDest = path.resolve(uploadsRoot, pgSafeName);
      if (pgDest.startsWith(uploadsRoot + path.sep)) {
        void fs.promises
          .mkdir(uploadsRoot, { recursive: true })
          .then(() => fs.promises.writeFile(pgDest, buf))
          .catch(() => {});
      }
      const mimetype = pgFile.mimetype || mimeFromExt(pgSafeName);
      const name = pgFile.originalName || pgSafeName;
      putHotFileCache(safeId, buf, mimetype, name);
      return getHotFileCache(safeId) || { buffer: buf, mimetype, etag: computeFileEtag(safeId, buf), name };
    }

    missingFileCache.set(safeId, Date.now());
    return null;
  }

  async function warmAvatarFilesInRam() {
    try {
      const ids = new Set<string>();
      for (const u of db.users || []) {
        if (!u) continue;
        const a = extractLocalFileId(u.avatar);
        const p = extractLocalFileId(u.picture);
        if (a) ids.add(a);
        if (p) ids.add(p);
      }
      for (const c of db.conversations || []) {
        const imgId = extractLocalFileId(c?.image);
        if (imgId) ids.add(imgId);
      }
      for (const g of db.groups || []) {
        const imgId = extractLocalFileId(g?.image);
        if (imgId) ids.add(imgId);
      }
      const logoId = extractLocalFileId(db.workspace?.logo_file_id);
      if (logoId && logoId !== "default_workspace_logo") ids.add(logoId);
      const asstId = extractLocalFileId(db.workspace?.assistant_avatar);
      if (asstId) ids.add(asstId);

      const list = Array.from(ids).filter((id) => !hotFileCache.has(id));
      const CONCURRENCY = 8;
      let cursor = 0;
      const workers = Array.from({ length: Math.min(CONCURRENCY, list.length) }, async () => {
        while (cursor < list.length) {
          const nextId = list[cursor++];
          await resolveAndCacheFileBuffer(nextId, "image/webp").catch(() => null);
        }
      });
      await Promise.all(workers);
    } catch {}
  }

  warmAvatarFilesInRamRef = warmAvatarFilesInRam;
  // Warm all user/group avatar files into RAM immediately on boot for <0.5ms serving
  void warmAvatarFilesInRam();

  app.post("/api/upload", uploadSingleFile, async (req: any, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    if (!req.file) {
      const fileId = `file_${Date.now()}`;
      return res.json({ id: fileId, name: "upload.png", url: `/api/files/${fileId}` });
    }
    const fileId = `file_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const ext = path.extname(req.file.originalname) || ".png";
    const filename = `${fileId}${ext}`;
    const diskPath = path.join(UPLOADS_DIR, filename);

    // Warm RAM LRU cache immediately so the uploaded avatar/photo loads in <0.5ms right away
    putHotFileCache(fileId, req.file.buffer, req.file.mimetype || "image/png", req.file.originalname);

    try {
      await fs.promises.writeFile(diskPath, req.file.buffer);
    } catch (e) {
      console.warn("Failed to write uploaded file to disk:", e);
    }

    db.files[fileId] = {
      id: fileId,
      name: req.file.originalname,
      filename,
      mimetype: req.file.mimetype || "image/png",
      size: req.file.size
    };
    invalidateUploadedFilesCache();
    // Persist binary to PostgreSQL in the background after fast local disk write so uploads return immediately
    void saveUploadedFileToPostgres({
      id: fileId,
      filename,
      originalName: req.file.originalname,
      mimetype: req.file.mimetype || "image/png",
      sizeBytes: req.file.size,
      buffer: req.file.buffer,
    }).catch((e) => {
      console.warn("Failed to persist uploaded file in PostgreSQL:", e);
    });
    saveDbToFile();
    res.json({
      id: fileId,
      name: req.file.originalname,
      url: `/api/files/${fileId}`,
      content_type: req.file.mimetype
    });
  });

  app.get("/api/files/:id", async (req, res) => {
    const safeId = path.basename(String(req.params.id || ""));
    const isDownload = req.query.download === "1" || req.query.download === "true";
    const resolved: any = await resolveAndCacheFileBuffer(safeId, "application/octet-stream");
    if (resolved?.buffer) {
      return sendCachedBufferResponse(req, res, resolved, {
        isDownload,
        dlName: resolved.name || `${safeId}.png`,
        cacheControl: "public, max-age=31536000, immutable",
      });
    }
    if (resolved?.diskPath) {
      if (!isDownload) {
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      } else {
        const cleanDl = String(resolved.name || `${safeId}.bin`).replace(/["\r\n]/g, "");
        res.setHeader("Content-Disposition", `attachment; filename="${cleanDl}"`);
      }
      res.setHeader("Content-Type", resolved.mimetype || "application/octet-stream");
      return res.sendFile(resolved.diskPath);
    }
    if (isReferencedAvatarFileId(safeId)) {
      res.setHeader("Cache-Control", "no-store");
      return res.status(404).end();
    }
    res.redirect("/assets/aistudio/SIGN_DEPAN_2_86dd649d.jpg");
  });

  app.get("/api/public/logo/:id", async (req, res) => {
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    if (req.params.id === "default_workspace_logo") {
      return res.redirect("/assets/aistudio/657343220_18309991366279811_6828424809008890253_n_c00cf220.png");
    }
    const resolved: any = await resolveAndCacheFileBuffer(req.params.id, "image/png");
    if (resolved?.buffer) {
      return sendCachedBufferResponse(req, res, resolved, {
        cacheControl: "public, max-age=31536000, immutable",
      });
    }
    if (resolved?.diskPath) {
      res.setHeader("Content-Type", resolved.mimetype || "image/png");
      return res.sendFile(resolved.diskPath);
    }
    res.redirect("/assets/aistudio/657343220_18309991366279811_6828424809008890253_n_c00cf220.png");
  });

  app.get("/api/public/login-image/:id", async (req, res) => {
    res.setHeader("Cache-Control", "public, max-age=604800, stale-while-revalidate=2592000");
    if (req.params.id === "default_login_bg") {
      return res.redirect("/assets/aistudio/SIGN_DEPAN_2_86dd649d.jpg");
    }
    const resolved: any = await resolveAndCacheFileBuffer(req.params.id, "image/png");
    if (resolved?.buffer) {
      return sendCachedBufferResponse(req, res, resolved, {
        cacheControl: "public, max-age=604800, stale-while-revalidate=2592000",
      });
    }
    if (resolved?.diskPath) {
      res.setHeader("Content-Type", resolved.mimetype || "image/png");
      return res.sendFile(resolved.diskPath);
    }
    res.redirect("/assets/aistudio/SIGN_DEPAN_2_86dd649d.jpg");
  });

  function sanitizeMeetingUrlServer(raw: any): string {
    let str = String(raw || "").trim().replace(/[.,;)>\]\\]+$/, "").trim();
    if (!str) return "";
    if (/^(meet\.google\.com|([a-z0-9-]+\.)?zoom\.us)\//i.test(str)) {
      str = `https://${str}`;
    }
    if (!/^https?:\/\//i.test(str)) return "";
    if (/^https?:\/\/meet\.google\.com\/asli-/i.test(str)) return "";
    try {
      const parsed = new URL(str);
      if (!["https:", "http:"].includes(parsed.protocol)) return "";
      return parsed.toString();
    } catch {
      return "";
    }
  }

  function extractMeetUrlFromTextServer(text: any): string {
    const raw = String(text || "");
    if (!raw) return "";
    const match = raw.match(
      /https?:\/\/(?:meet\.google\.com\/[a-zA-Z0-9_-]+|(?:[a-z0-9-]+\.)?zoom\.us\/j\/[^\s<>"')\\]+|teams\.microsoft\.com\/l\/meetup-join\/[^\s<>"')\\]+)/i
    );
    return match ? sanitizeMeetingUrlServer(match[0]) : "";
  }

  function buildEmailToUserIdMap() {
    const map = new Map<string, string>();
    (db.users || []).forEach((u: any) => {
      if (!u || !u.user_id) return;
      [u.email, u.google_email, u.work_email, u.alt_email].forEach((em: any) => {
        const clean = String(em || "").toLowerCase().trim();
        if (clean) map.set(clean, u.user_id);
      });
    });
    return map;
  }

  function resolveUserEmailsList(u: any): string[] {
    if (!u) return [];
    return Array.from(
      new Set(
        [u.email, u.google_email, u.work_email, u.alt_email]
          .map((e: any) => String(e || "").toLowerCase().trim())
          .filter(Boolean)
      )
    );
  }

  function makeMeetingKey(m: any) {
    return `${String(m?.title || "").trim().toLowerCase()}__${String(m?.date || "")}__${String(m?.start_time || "")}`;
  }

  function isMeetingVisibleToUser(m: any, targetUid: string, targetEmail: string | string[]): boolean {
    if (!m || !m.id) return false;
    if (!targetUid) return true;
    const emailList = (Array.isArray(targetEmail) ? targetEmail : [targetEmail])
      .map((e: any) => String(e || "").toLowerCase().trim())
      .filter(Boolean);
    const attendeeIds = Array.isArray(m.attendee_ids) ? m.attendee_ids : [];
    const attendeeEmails = Array.isArray(m.attendee_emails)
      ? m.attendee_emails.map((e: any) => String(e || "").toLowerCase().trim())
      : [];

    if (m.owner_user_id) {
      if (m.owner_user_id === targetUid) return true;
      if (attendeeIds.includes(targetUid)) return true;
      if (emailList.some((em) => attendeeEmails.includes(em))) return true;
      return false;
    }

    if (m.is_gcal) {
      if (m.created_by === targetUid) return true;
      if (attendeeIds.includes(targetUid)) return true;
      if (emailList.some((em) => attendeeEmails.includes(em))) return true;
      return false;
    }

    if (m.created_by === targetUid) return true;
    if (attendeeIds.includes(targetUid)) return true;
    if (emailList.some((em) => attendeeEmails.includes(em))) return true;
    if (attendeeIds.length === 0) return true;
    return false;
  }

  function getFilteredMeetingsForUser(targetUid: string, targetEmail: string | string[]) {
    const deletedIds = new Set([
      ...(Array.isArray(db.deleted_meeting_ids) ? db.deleted_meeting_ids : []),
      ...(Array.isArray(db.deleted_entity_ids) ? db.deleted_entity_ids : []),
    ]);
    const deletedGcal = new Set(Array.isArray(db.deleted_gcal_ids) ? db.deleted_gcal_ids : []);
    const deletedKeys = new Set(Array.isArray(db.deleted_meeting_keys) ? db.deleted_meeting_keys : []);
    const emailToUserId = buildEmailToUserIdMap();

    // First clean globally deleted meetings from db.meetings without dropping other users' events
    db.meetings = (db.meetings || []).filter((m: any) => {
      if (!m || !m.id) return false;
      const gcalId = String(
        m.gcal_event_id || (String(m.id).startsWith("gcal_") ? String(m.id).replace(/^gcal_/, "") : "")
      );
      const key = makeMeetingKey(m);
      return !deletedIds.has(m.id) && !(gcalId && deletedGcal.has(gcalId)) && !deletedKeys.has(key);
    });

    const seenKeys = new Set<string>();
    const userList = db.meetings
      .filter((m: any) => {
        if (!isMeetingVisibleToUser(m, targetUid, targetEmail)) return false;
        const key = makeMeetingKey(m);
        if (seenKeys.has(key)) return false;
        seenKeys.add(key);
        return true;
      })
      .map((m: any) => {
        const resolvedIds = new Set<string>(Array.isArray(m.attendee_ids) ? m.attendee_ids.filter(Boolean) : []);
        const rawEmails = Array.isArray(m.attendee_emails) ? m.attendee_emails : [];
        rawEmails.forEach((em: any) => {
          const clean = String(em || "").toLowerCase().trim();
          const matchedUid = clean ? emailToUserId.get(clean) : undefined;
          if (matchedUid) resolvedIds.add(matchedUid);
        });
        if (Array.isArray(m.attendees)) {
          m.attendees.forEach((att: any) => {
            const clean = String(att?.email || "").toLowerCase().trim();
            const matchedUid = clean ? emailToUserId.get(clean) : undefined;
            if (matchedUid) resolvedIds.add(matchedUid);
          });
        }
        return {
          ...m,
          meet_link: sanitizeMeetingUrlServer(m.meet_link) || "",
          attendee_ids: Array.from(resolvedIds),
        };
      });

    userList.sort(
      (a: any, b: any) =>
        new Date(`${a.date}T${a.start_time}`).getTime() - new Date(`${b.date}T${b.start_time}`).getTime()
    );
    return userList;
  }

  // Meetings & Schedule API (Integrated with Google Calendar, Isolated Per User Account)
  app.get("/api/meetings", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const rawRequestedUid = String(req.query.user_id || "").trim();
    const isAdminUser = ["super_admin", "workspace_admin"].includes(reqUser.role);
    const requestedUid = rawRequestedUid && isAdminUser ? rawRequestedUid : reqUser.user_id;
    const targetUserObj =
      (db.users || []).find((u: any) => u && u.user_id === requestedUid) || reqUser;
    const list = getFilteredMeetingsForUser(requestedUid, resolveUserEmailsList(targetUserObj));
    res.json(list);
  });

  app.post("/api/meetings/connect-gcal", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const uid = reqUser.user_id;
    const email = String(req.body?.email || reqUser.email || "").trim();
    db.meetings = Array.isArray(db.meetings) ? db.meetings : [];
    db.deleted_meeting_ids = Array.isArray(db.deleted_meeting_ids) ? db.deleted_meeting_ids : [];
    db.deleted_gcal_ids = Array.isArray(db.deleted_gcal_ids) ? db.deleted_gcal_ids : [];
    db.deleted_meeting_keys = Array.isArray(db.deleted_meeting_keys) ? db.deleted_meeting_keys : [];

    // Mark only this user's own meetings as gcal_synced
    let changed = false;
    db.meetings.forEach((m: any) => {
      if (m && !m.gcal_synced && isMeetingVisibleToUser(m, uid, resolveUserEmailsList(reqUser))) {
        m.gcal_synced = true;
        m.gcal_event_id = m.gcal_event_id || `gcal_sync_${uid}_${m.id}`;
        changed = true;
      }
    });

    const userList = getFilteredMeetingsForUser(uid, resolveUserEmailsList(reqUser));

    if (changed) {
      saveDbToFile();
      broadcast({ type: "meetings:synced", user_id: uid, data: userList });
    }
    res.json({ connected: true, email, events: userList });
  });

  app.post("/api/meetings/sync-gcal", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const uid = reqUser.user_id;
    const userEmails = resolveUserEmailsList(reqUser);
    const incoming = Array.isArray(req.body?.events) ? req.body.events : [];
    db.meetings = Array.isArray(db.meetings) ? db.meetings : [];
    db.deleted_meeting_ids = Array.isArray(db.deleted_meeting_ids) ? db.deleted_meeting_ids : [];
    db.deleted_gcal_ids = Array.isArray(db.deleted_gcal_ids) ? db.deleted_gcal_ids : [];
    db.deleted_meeting_keys = Array.isArray(db.deleted_meeting_keys) ? db.deleted_meeting_keys : [];

    const deletedIds = new Set([...db.deleted_meeting_ids, ...(db.deleted_entity_ids || [])]);
    const deletedSet = new Set(db.deleted_gcal_ids);
    const deletedKeys = new Set(db.deleted_meeting_keys);
    const emailToUserId = buildEmailToUserIdMap();

    let changed = false;
    incoming.forEach((ev: any) => {
      const rawGcalId = String(ev.gcal_event_id || ev.id || "").replace(/^gcal_/, "");
      if (!rawGcalId) return;
      const scopedId = `gcal_${uid}_${rawGcalId}`;
      const evKey = makeMeetingKey(ev);
      if (
        deletedSet.has(rawGcalId) ||
        deletedIds.has(scopedId) ||
        deletedIds.has(`gcal_${rawGcalId}`) ||
        deletedKeys.has(evKey)
      ) {
        return;
      }

      const mappedAttendees = new Set<string>([uid]);
      const attendeeEmailsSet = new Set<string>();
      const normalizedAttendees: Array<{ email: string; name: string; user_id: string | null; response_status?: string }> = [];
      const seenAttEmail = new Set<string>();

      const pushAttendee = (emRaw: any, nameRaw: any, uidRaw: any, statusRaw?: any) => {
        const cleanEm = String(emRaw || "").toLowerCase().trim();
        const foundUid = (uidRaw ? String(uidRaw).trim() : "") || (cleanEm ? emailToUserId.get(cleanEm) || "" : "");
        if (foundUid) mappedAttendees.add(foundUid);
        if (cleanEm) attendeeEmailsSet.add(cleanEm);
        if (cleanEm && !seenAttEmail.has(cleanEm)) {
          seenAttEmail.add(cleanEm);
          normalizedAttendees.push({
            email: cleanEm,
            name: String(nameRaw || "").trim() || cleanEm.split("@")[0] || "Peserta",
            user_id: foundUid || null,
            ...(statusRaw ? { response_status: String(statusRaw) } : {}),
          });
        }
      };

      if (Array.isArray(ev.attendees)) {
        ev.attendees.forEach((att: any) => {
          if (!att) return;
          pushAttendee(att.email, att.name || att.displayName, att.user_id, att.response_status || att.responseStatus);
        });
      }
      if (Array.isArray(ev.attendee_emails)) {
        ev.attendee_emails.forEach((em: string) => pushAttendee(em, "", null));
      }
      if (Array.isArray(ev.attendee_ids)) {
        ev.attendee_ids.forEach((id: string) => {
          if (id) mappedAttendees.add(String(id));
        });
      }

      const attendeeEmails = Array.from(attendeeEmailsSet);
      const nextMeetLink =
        sanitizeMeetingUrlServer(ev.meet_link) ||
        extractMeetUrlFromTextServer(`${ev.location || ""} ${ev.description || ""}`) ||
        "";

      const existing = db.meetings.find(
        (m: any) =>
          m.id === scopedId ||
          ((m.owner_user_id === uid || (!m.owner_user_id && m.created_by === uid)) &&
            (m.gcal_event_id === rawGcalId || m.id === `gcal_${rawGcalId}` || makeMeetingKey(m) === evKey))
      );

      if (existing) {
        const cleanedExistingMeet = sanitizeMeetingUrlServer(existing.meet_link);
        const resolvedMeet = nextMeetLink || cleanedExistingMeet || "";
        const mergedAttendeeIds = Array.from(mappedAttendees);
        const prevIdsStr = JSON.stringify(Array.isArray(existing.attendee_ids) ? existing.attendee_ids : []);
        const nextIdsStr = JSON.stringify(mergedAttendeeIds);
        const prevEmailsStr = JSON.stringify(Array.isArray(existing.attendee_emails) ? existing.attendee_emails : []);
        const nextEmailsStr = JSON.stringify(attendeeEmails);
        const prevAttStr = JSON.stringify(Array.isArray(existing.attendees) ? existing.attendees : []);
        const nextAttStr = JSON.stringify(normalizedAttendees);

        if (
          !existing.gcal_synced ||
          existing.owner_user_id !== uid ||
          existing.gcal_event_id !== rawGcalId ||
          existing.title !== (ev.title || existing.title) ||
          existing.description !== (ev.description ?? existing.description) ||
          existing.date !== (ev.date || existing.date) ||
          existing.start_time !== (ev.start_time || existing.start_time) ||
          existing.end_time !== (ev.end_time || existing.end_time) ||
          existing.location !== (ev.location || existing.location) ||
          existing.meet_link !== resolvedMeet ||
          existing.html_link !== (ev.html_link || existing.html_link || null) ||
          prevIdsStr !== nextIdsStr ||
          prevEmailsStr !== nextEmailsStr ||
          prevAttStr !== nextAttStr
        ) {
          existing.gcal_synced = true;
          existing.owner_user_id = existing.owner_user_id || uid;
          existing.gcal_event_id = rawGcalId;
          existing.title = ev.title || existing.title;
          existing.description = ev.description ?? existing.description;
          existing.date = ev.date || existing.date;
          existing.start_time = ev.start_time || existing.start_time;
          existing.end_time = ev.end_time || existing.end_time;
          existing.location = ev.location || existing.location;
          existing.meet_link = resolvedMeet;
          existing.html_link = ev.html_link || existing.html_link || null;
          existing.attendee_ids = mergedAttendeeIds;
          existing.attendee_emails = attendeeEmails;
          if (normalizedAttendees.length > 0) {
            existing.attendees = normalizedAttendees;
          }
          changed = true;
        }
      } else {
        db.meetings.push({
          id: scopedId,
          title: ev.title || "Google Calendar Event",
          description: ev.description || "",
          date: ev.date || new Date().toISOString().slice(0, 10),
          start_time: ev.start_time || "09:00",
          end_time: ev.end_time || "10:00",
          location: ev.location || "Google Calendar",
          meet_link: nextMeetLink,
          html_link: ev.html_link || null,
          attendee_ids: Array.from(mappedAttendees),
          attendee_emails: attendeeEmails,
          attendees: normalizedAttendees,
          owner_user_id: uid,
          is_gcal: true,
          gcal_synced: true,
          gcal_event_id: rawGcalId,
          created_by: uid,
          created_at: new Date().toISOString()
        });
        changed = true;
      }
    });

    const userList = getFilteredMeetingsForUser(uid, userEmails);
    if (changed) {
      saveDbToFile();
      broadcast({ type: "meetings:synced", user_id: uid, data: userList });
    }
    res.json(userList);
  });

  function parseIcsDateTimeToWib(rawProp: string, rawVal: string): { date: string; time: string } | null {
    const cleanVal = String(rawVal || "").trim();
    if (!cleanVal) return null;
    // All-day date: YYYYMMDD
    if (/^\d{8}$/.test(cleanVal)) {
      const y = cleanVal.slice(0, 4);
      const m = cleanVal.slice(4, 6);
      const d = cleanVal.slice(6, 8);
      return { date: `${y}-${m}-${d}`, time: "09:00" };
    }
    // Date-time: YYYYMMDDTHHMMSS(Z)?
    const match = cleanVal.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/i);
    if (!match) return null;
    const [, y, mo, da, hh, mm, ss = "00", isUtc] = match;
    if (isUtc) {
      const utcMs = Date.UTC(Number(y), Number(mo) - 1, Number(da), Number(hh), Number(mm), Number(ss));
      // Convert UTC to WIB (UTC+7 / Asia/Jakarta)
      const wibDate = new Date(utcMs + 7 * 3600 * 1000);
      const wy = wibDate.getUTCFullYear();
      const wmo = String(wibDate.getUTCMonth() + 1).padStart(2, "0");
      const wda = String(wibDate.getUTCDate()).padStart(2, "0");
      const whh = String(wibDate.getUTCHours()).padStart(2, "0");
      const wmm = String(wibDate.getUTCMinutes()).padStart(2, "0");
      return { date: `${wy}-${wmo}-${wda}`, time: `${whh}:${wmm}` };
    }
    return { date: `${y}-${mo}-${da}`, time: `${hh}:${mm}` };
  }

  function parseIcsCalendarEvents(icsRaw: string) {
    if (!icsRaw || typeof icsRaw !== "string") return [];
    // Unfold RFC 5545 folded lines
    const unfolded = icsRaw.replace(/\r?\n[ \t]/g, "");
    const lines = unfolded.split(/\r?\n/);
    const events: any[] = [];
    let current: Record<string, { prop: string; val: string; attendees?: Array<{ email: string; name: string }> }> | null = null;
    const cutoffDate = new Date(Date.now() - 90 * 86400 * 1000).toISOString().slice(0, 10);

    const unescapeIcsText = (s: string) =>
      String(s || "")
        .replace(/\\n/gi, "\n")
        .replace(/\\,/g, ",")
        .replace(/\\;/g, ";")
        .replace(/\\\\/g, "\\")
        .trim();

    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed === "BEGIN:VEVENT") {
        current = {};
        continue;
      }
      if (trimmed === "END:VEVENT") {
        if (current) {
          const status = (current.STATUS?.val || "").toUpperCase();
          if (status !== "CANCELLED") {
            const startInfo = parseIcsDateTimeToWib(current.DTSTART?.prop || "", current.DTSTART?.val || "");
            const endInfo = parseIcsDateTimeToWib(current.DTEND?.prop || "", current.DTEND?.val || "");
            if (startInfo && startInfo.date >= cutoffDate) {
              const summary = unescapeIcsText(current.SUMMARY?.val || "Agenda Google Calendar");
              const desc = unescapeIcsText(current.DESCRIPTION?.val || "");
              const loc = unescapeIcsText(current.LOCATION?.val || "");
              const conf = unescapeIcsText(current["X-GOOGLE-CONFERENCE"]?.val || current.CONFERENCE?.val || current.URL?.val || "");
              const uidVal = unescapeIcsText(current.UID?.val || `${summary}_${startInfo.date}_${startInfo.time}`).replace(/[^a-zA-Z0-9_-]/g, "_");
              const meetLink = extractMeetUrlFromTextServer(`${conf} ${loc} ${desc}`);
              const attendees = Array.isArray(current.ATTENDEE?.attendees) ? current.ATTENDEE.attendees : [];
              events.push({
                id: `gcal_${uidVal}`,
                gcal_event_id: uidVal,
                title: summary,
                description: desc,
                date: startInfo.date,
                start_time: startInfo.time,
                end_time: endInfo?.time && endInfo.time !== startInfo.time ? endInfo.time : "10:00",
                location: loc || (meetLink ? "Google Meet" : "Google Calendar"),
                meet_link: meetLink,
                attendee_emails: attendees.map((a) => a.email),
                attendees,
                is_gcal: true,
                gcal_synced: true
              });
            }
          }
        }
        current = null;
        continue;
      }
      if (current) {
        const colonIdx = line.indexOf(":");
        if (colonIdx > 0) {
          const rawProp = line.slice(0, colonIdx).trim();
          const rawVal = line.slice(colonIdx + 1);
          const baseKey = rawProp.split(";")[0].toUpperCase();
          if (baseKey === "ATTENDEE") {
            const mailMatch = rawVal.match(/mailto:([^\s;]+)/i);
            if (mailMatch) {
              const email = mailMatch[1].toLowerCase().trim();
              const cnMatch = rawProp.match(/;CN=("([^"]+)"|([^;]+))/i);
              const cnName = unescapeIcsText(cnMatch ? (cnMatch[2] || cnMatch[3] || "") : "");
              if (!current.ATTENDEE) current.ATTENDEE = { prop: rawProp, val: rawVal, attendees: [] };
              current.ATTENDEE.attendees!.push({
                email,
                name: cnName || email.split("@")[0] || "Peserta",
              });
            }
          } else {
            current[baseKey] = { prop: rawProp, val: rawVal };
          }
        }
      }
    }
    return events;
  }

  function isPrivateOrLocalIp(ip: string): boolean {
    const clean = String(ip || "").trim().toLowerCase();
    if (!clean) return true;
    if (clean.startsWith("::ffff:")) {
      return isPrivateOrLocalIp(clean.slice(7));
    }
    if (net.isIPv4(clean)) {
      const parts = clean.split(".").map(Number);
      if (parts.length !== 4 || parts.some((n) => isNaN(n))) return true;
      const [a, b] = parts;
      if (a === 0 || a === 10 || a === 127) return true;
      if (a === 169 && b === 254) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
      if (a === 100 && b >= 64 && b <= 127) return true;
      if (a >= 224) return true;
      return false;
    }
    if (net.isIPv6(clean)) {
      if (clean === "::" || clean === "::1") return true;
      if (clean.startsWith("fe80:") || clean.startsWith("fec0:")) return true;
      if (clean.startsWith("fc") || clean.startsWith("fd")) return true;
      return false;
    }
    return true;
  }

  async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new Error("URL tidak valid.");
    }
    if (!["https:", "http:"].includes(parsed.protocol)) {
      throw new Error("Hanya protokol HTTP/HTTPS yang diizinkan.");
    }
    if (parsed.username || parsed.password) {
      throw new Error("URL tidak boleh mengandung kredensial.");
    }
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host === "metadata.google.internal"
    ) {
      throw new Error("Host internal atau localhost tidak diizinkan.");
    }
    if (net.isIP(host)) {
      if (isPrivateOrLocalIp(host)) {
        throw new Error("Alamat IP lokal/privat tidak diizinkan.");
      }
      return parsed;
    }
    const resolved = await dns.promises.lookup(host, { all: true }).catch(() => []);
    if (!resolved.length || resolved.some((r) => isPrivateOrLocalIp(r.address))) {
      throw new Error("Tujuan URL mengarah ke jaringan privat/internal dan diblokir demi keamanan.");
    }
    return parsed;
  }

  app.get("/api/meetings/ics-config", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const uid = reqUser.user_id;
    const prefs = (db.user_preferences && db.user_preferences[uid]) || {};
    res.json({
      ics_url: prefs.gcal_ics_url || "",
      last_ics_sync_at: prefs.gcal_last_sync_at || null
    });
  });

  function resolveGoogleCalendarIcsUrl(rawInput: string): string | null {
    const trimmed = String(rawInput || "").trim().replace(/^webcal:\/\//i, "https://");
    if (!trimmed) return null;

    // 1. Direct email address (e.g. saeful.rohman@asliri.id)
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
      return `https://calendar.google.com/calendar/ical/${encodeURIComponent(trimmed)}/public/basic.ics`;
    }

    if (!/^https?:\/\//i.test(trimmed)) return null;

    try {
      const parsed = new URL(trimmed);
      // 2. Already an iCal / .ics URL
      if (parsed.pathname.includes("/calendar/ical/") || parsed.pathname.endsWith(".ics")) {
        return trimmed;
      }
      // 3. Google Calendar embed URL (?src=email)
      const srcParam = parsed.searchParams.get("src");
      if (srcParam) {
        return `https://calendar.google.com/calendar/ical/${encodeURIComponent(srcParam)}/public/basic.ics`;
      }
      // 4. Google Calendar shareable link (?cid=...)
      const cidParam = parsed.searchParams.get("cid");
      if (cidParam) {
        let calId = cidParam;
        try {
          const decoded = Buffer.from(cidParam, "base64").toString("utf8").trim();
          if (decoded && /^[\x20-\x7E]+$/.test(decoded) && (decoded.includes("@") || decoded.includes("."))) {
            calId = decoded;
          }
        } catch {}
        return `https://calendar.google.com/calendar/ical/${encodeURIComponent(calId)}/public/basic.ics`;
      }
    } catch {}

    return trimmed;
  }

  app.post("/api/meetings/import-ics", async (req, res) => {
    try {
      const reqUser = getReqUser(req);
      if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
      const uid = reqUser.user_id;
      let { ics_url, ics_text } = req.body || {};

      if (ics_url && typeof ics_url === "string") {
        const targetUrl = resolveGoogleCalendarIcsUrl(ics_url);
        if (!targetUrl) {
          return res.status(400).json({
            detail: "Format Link / Email tidak valid. Masukkan 'Secret address in iCal format' (https://calendar.google.com/calendar/ical/.../basic.ics) dari Google Calendar Settings."
          });
        }
        await assertSafeExternalUrl(targetUrl);
        const resp = await fetch(targetUrl, {
          redirect: "error",
          headers: { "User-Agent": "ASLI-Workspace-Calendar-Sync/1.0" }
        });
        if (!resp.ok) {
          const isPublicUrl = targetUrl.includes("/public/basic.ics");
          return res.status(400).json({
            detail: isPublicUrl
              ? "Kalender Google Anda masih berstatus Privat sehingga tidak bisa diakses hanya dengan Email/Link Publik. Gunakan 'Secret address in iCal format' (mengandung /private-.../basic.ics) dari menu Google Calendar Settings -> Integrate calendar, atau upload file .ics."
              : `Gagal mengambil data kalender dari URL (HTTP ${resp.status}). Pastikan Anda menyalin 'Secret address in iCal format' secara lengkap dari Google Calendar Settings.`
          });
        }
        ics_text = await resp.text();
        db.user_preferences = db.user_preferences || {};
        db.user_preferences[uid] = {
          ...(db.user_preferences[uid] || {}),
          gcal_ics_url: targetUrl,
          gcal_last_sync_at: new Date().toISOString()
        };
      }

      if (!ics_text || !String(ics_text).includes("BEGIN:VCALENDAR")) {
        return res.status(400).json({
          detail: "Data yang diterima bukan format iCalendar (.ics). Pastikan Anda menyalin 'Secret address in iCal format' (berakhiran /basic.ics) dari Google Calendar Settings -> Integrate calendar."
        });
      }

      const parsedEvents = parseIcsCalendarEvents(String(ics_text));
      db.meetings = Array.isArray(db.meetings) ? db.meetings : [];
      db.deleted_meeting_ids = Array.isArray(db.deleted_meeting_ids) ? db.deleted_meeting_ids : [];
      db.deleted_gcal_ids = Array.isArray(db.deleted_gcal_ids) ? db.deleted_gcal_ids : [];
      db.deleted_meeting_keys = Array.isArray(db.deleted_meeting_keys) ? db.deleted_meeting_keys : [];

      const deletedIds = new Set([...db.deleted_meeting_ids, ...(db.deleted_entity_ids || [])]);
      const deletedSet = new Set(db.deleted_gcal_ids);
      const deletedKeys = new Set(db.deleted_meeting_keys);
      const userEmails = resolveUserEmailsList(reqUser);
      const emailToUserId = buildEmailToUserIdMap();

      let importedCount = 0;
      parsedEvents.forEach((ev: any) => {
        const rawGcalId = String(ev.gcal_event_id || ev.id || "").replace(/^gcal_/, "");
        if (!rawGcalId) return;
        const scopedId = `gcal_${uid}_${rawGcalId}`;
        const evKey = makeMeetingKey(ev);
        if (
          deletedSet.has(rawGcalId) ||
          deletedIds.has(scopedId) ||
          deletedIds.has(`gcal_${rawGcalId}`) ||
          deletedKeys.has(evKey)
        ) {
          return;
        }

        const mappedAttendees = new Set<string>([uid]);
        const attendeeEmailsSet = new Set<string>();
        const normalizedAttendees: Array<{ email: string; name: string; user_id: string | null }> = [];
        const seenAttEmail = new Set<string>();

        const pushAtt = (emRaw: any, nameRaw: any) => {
          const cleanEm = String(emRaw || "").toLowerCase().trim();
          if (!cleanEm) return;
          attendeeEmailsSet.add(cleanEm);
          const foundUid = emailToUserId.get(cleanEm) || null;
          if (foundUid) mappedAttendees.add(foundUid);
          if (!seenAttEmail.has(cleanEm)) {
            seenAttEmail.add(cleanEm);
            normalizedAttendees.push({
              email: cleanEm,
              name: String(nameRaw || "").trim() || cleanEm.split("@")[0] || "Peserta",
              user_id: foundUid,
            });
          }
        };

        if (Array.isArray(ev.attendees)) {
          ev.attendees.forEach((att: any) => pushAtt(att?.email, att?.name));
        }
        if (Array.isArray(ev.attendee_emails)) {
          ev.attendee_emails.forEach((em: string) => pushAtt(em, ""));
        }

        const attendeeEmails = Array.from(attendeeEmailsSet);
        const nextMeetLink = sanitizeMeetingUrlServer(ev.meet_link) || "";

        const existing = db.meetings.find(
          (m: any) =>
            m.id === scopedId ||
            ((m.owner_user_id === uid || (!m.owner_user_id && m.created_by === uid)) &&
              (m.gcal_event_id === rawGcalId || m.id === `gcal_${rawGcalId}` || makeMeetingKey(m) === evKey))
        );
        if (existing) {
          existing.gcal_synced = true;
          existing.owner_user_id = existing.owner_user_id || uid;
          existing.gcal_event_id = rawGcalId;
          existing.title = ev.title || existing.title;
          existing.description = ev.description ?? existing.description;
          existing.date = ev.date || existing.date;
          existing.start_time = ev.start_time || existing.start_time;
          existing.end_time = ev.end_time || existing.end_time;
          existing.location = ev.location || existing.location;
          existing.meet_link = nextMeetLink || sanitizeMeetingUrlServer(existing.meet_link) || "";
          existing.attendee_ids = Array.from(new Set([...(existing.attendee_ids || []), ...Array.from(mappedAttendees)]));
          if (attendeeEmails.length > 0) {
            existing.attendee_emails = Array.from(new Set([...(existing.attendee_emails || []), ...attendeeEmails]));
          }
          if (normalizedAttendees.length > 0) {
            existing.attendees = normalizedAttendees;
          }
          importedCount++;
        } else {
          db.meetings.push({
            id: scopedId,
            title: ev.title,
            description: ev.description || "",
            date: ev.date,
            start_time: ev.start_time,
            end_time: ev.end_time,
            location: ev.location || "Google Calendar",
            meet_link: nextMeetLink,
            attendee_ids: Array.from(mappedAttendees),
            attendee_emails: attendeeEmails,
            attendees: normalizedAttendees,
            owner_user_id: uid,
            is_gcal: true,
            gcal_synced: true,
            gcal_event_id: rawGcalId,
            created_by: uid,
            created_at: new Date().toISOString()
          });
          importedCount++;
        }
      });

      const userList = getFilteredMeetingsForUser(uid, userEmails);

      saveDbToFile();
      broadcast({ type: "meetings:synced", user_id: uid, data: userList });
      res.json({ imported_count: importedCount, total_parsed: parsedEvents.length, events: userList });
    } catch (e: any) {
      res.status(400).json({ detail: e?.message || "Gagal mengimpor Google Calendar (.ics)" });
    }
  });

  app.post("/api/meetings", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const uid = reqUser.user_id;
    const { id: clientId, title, description, date, start_time, end_time, location, meet_link, html_link, attendee_ids, attendee_emails, attendees, gcal_synced, gcal_event_id } = req.body;
    const m = {
      id: clientId || `mtg_${Date.now()}`,
      title: title || "Internal Discussion",
      description: description || "",
      date: date || new Date().toISOString().slice(0, 10),
      start_time: start_time || "10:00",
      end_time: end_time || "11:00",
      location: location || "Google Meet",
      meet_link: sanitizeMeetingUrlServer(meet_link) || "",
      ...(sanitizeMeetingUrlServer(html_link) ? { html_link: sanitizeMeetingUrlServer(html_link) } : {}),
      attendee_ids: Array.isArray(attendee_ids) && attendee_ids.length > 0 ? attendee_ids : [uid],
      ...(Array.isArray(attendee_emails) ? { attendee_emails } : {}),
      ...(Array.isArray(attendees) ? { attendees } : {}),
      gcal_synced: !!gcal_synced,
      gcal_event_id: gcal_event_id || null,
      created_by: uid,
      created_at: new Date().toISOString()
    };

    const mKey = makeMeetingKey(m);
    if (Array.isArray(db.deleted_meeting_keys)) {
      db.deleted_meeting_keys = db.deleted_meeting_keys.filter((k: string) => k !== mKey);
    }
    if (Array.isArray(db.deleted_meeting_ids)) {
      db.deleted_meeting_ids = db.deleted_meeting_ids.filter((x: string) => x !== m.id);
    }
    if (m.gcal_event_id && Array.isArray(db.deleted_gcal_ids)) {
      db.deleted_gcal_ids = db.deleted_gcal_ids.filter((x: string) => x !== m.gcal_event_id);
    }

    const existingIdx = (db.meetings || []).findIndex(
      (x: any) => x.id === m.id || (m.gcal_event_id && x.gcal_event_id === m.gcal_event_id) || makeMeetingKey(x) === mKey
    );
    if (existingIdx !== -1) {
      db.meetings[existingIdx] = { ...db.meetings[existingIdx], ...m, id: m.id };
    } else {
      db.meetings.push(m);
    }

    db.activity.unshift({
      id: `act_${Date.now()}`,
      actor_id: uid,
      action: "scheduled a meeting",
      task_id: m.id,
      task_title: m.title,
      created_at: new Date().toISOString()
    });
    saveDbToFile();
    broadcast({ type: "meeting:new", data: m });
    res.json(m);
  });

  app.delete("/api/meetings/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const paramId = req.params.id;
    const qGcal = req.query.gcal_event_id ? String(req.query.gcal_event_id) : "";
    const qTitle = req.query.title ? String(req.query.title) : "";
    const qDate = req.query.date ? String(req.query.date) : "";
    const qStart = req.query.start_time ? String(req.query.start_time) : "";

    db.deleted_meeting_ids = Array.isArray(db.deleted_meeting_ids) ? db.deleted_meeting_ids : [];
    db.deleted_gcal_ids = Array.isArray(db.deleted_gcal_ids) ? db.deleted_gcal_ids : [];
    db.deleted_meeting_keys = Array.isArray(db.deleted_meeting_keys) ? db.deleted_meeting_keys : [];

    if (!db.deleted_meeting_ids.includes(paramId)) db.deleted_meeting_ids.push(paramId);
    const paramGcal = String(paramId).startsWith("gcal_") ? String(paramId).replace(/^gcal_/, "") : qGcal;
    if (paramGcal && !db.deleted_gcal_ids.includes(paramGcal)) {
      db.deleted_gcal_ids.push(paramGcal);
    }
    if (qTitle && qDate && qStart) {
      const qKey = makeMeetingKey({ title: qTitle, date: qDate, start_time: qStart });
      if (!db.deleted_meeting_keys.includes(qKey)) db.deleted_meeting_keys.push(qKey);
    }

    const targets = (db.meetings || []).filter(
      (m: any) =>
        m.id === paramId ||
        (paramGcal && (m.gcal_event_id === paramGcal || m.id === `gcal_${paramGcal}`)) ||
        (qTitle && qDate && qStart && makeMeetingKey(m) === makeMeetingKey({ title: qTitle, date: qDate, start_time: qStart }))
    );

    targets.forEach((target: any) => {
      if (target.id && !db.deleted_meeting_ids.includes(target.id)) {
        db.deleted_meeting_ids.push(target.id);
      }
      const gcalId = target.gcal_event_id || (String(target.id).startsWith("gcal_") ? String(target.id).replace(/^gcal_/, "") : null);
      if (gcalId && !db.deleted_gcal_ids.includes(gcalId)) {
        db.deleted_gcal_ids.push(gcalId);
      }
      const tKey = makeMeetingKey(target);
      if (tKey && !db.deleted_meeting_keys.includes(tKey)) {
        db.deleted_meeting_keys.push(tKey);
      }
    });

    const deletedIdSet = new Set<string>(db.deleted_meeting_ids || []);
    const deletedGcalSet = new Set<string>(db.deleted_gcal_ids || []);
    const deletedKeySet = new Set<string>(db.deleted_meeting_keys || []);
    recordServerDeletedIds([...Array.from(deletedIdSet), ...Array.from(deletedGcalSet)], "deleted_meeting_ids");

    db.meetings = (db.meetings || []).filter((m: any) => {
      const gId = m.gcal_event_id || (String(m.id).startsWith("gcal_") ? String(m.id).replace(/^gcal_/, "") : "");
      const mKey = makeMeetingKey(m);
      return !deletedIdSet.has(m.id) && !(gId && deletedGcalSet.has(gId)) && !deletedKeySet.has(mKey);
    });

    saveDbToFile(true);
    broadcast({ type: "meeting:delete", id: paramId, deleted_ids: Array.from(deletedIdSet), deleted_keys: Array.from(deletedKeySet) });
    res.json({ success: true });
  });

  app.patch("/api/meetings/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const m = (db.meetings || []).find((x: any) => x.id === req.params.id);
    if (!m) return res.status(404).json({ detail: "Meeting not found" });
    const isAdminUser = ["super_admin", "workspace_admin"].includes(String(reqUser.role || "").toLowerCase());
    if (!isAdminUser && !isMeetingVisibleToUser(m, reqUser.user_id, resolveUserEmailsList(reqUser))) {
      return res.status(403).json({ detail: "Forbidden" });
    }
    const body = req.body || {};
    if (body.title !== undefined) m.title = String(body.title || m.title);
    if (body.description !== undefined) m.description = String(body.description || "");
    if (body.date !== undefined) m.date = String(body.date || m.date);
    if (body.start_time !== undefined) m.start_time = String(body.start_time || m.start_time);
    if (body.end_time !== undefined) m.end_time = String(body.end_time || m.end_time);
    if (body.location !== undefined) m.location = String(body.location || "");
    if (body.meet_link !== undefined) m.meet_link = sanitizeMeetingUrlServer(body.meet_link) || "";
    if (body.html_link !== undefined) m.html_link = sanitizeMeetingUrlServer(body.html_link) || null;
    if (Array.isArray(body.attendee_ids)) m.attendee_ids = body.attendee_ids;
    if (Array.isArray(body.attendee_emails)) m.attendee_emails = body.attendee_emails;
    if (Array.isArray(body.attendees)) m.attendees = body.attendees;
    if (body.gcal_synced !== undefined) m.gcal_synced = Boolean(body.gcal_synced);
    if (body.gcal_event_id !== undefined) m.gcal_event_id = body.gcal_event_id ? String(body.gcal_event_id) : null;
    saveDbToFile();
    broadcast({ type: "meeting:update", data: m });
    res.json(m);
  });

  function ensureUserCircleConversation(userId: string) {
    if (!userId || userId === CIRCLE_BOT_ID) return null;
    const circleConvId = `conv_circle_${userId}`;
    let circleConv = db.conversations.find((c: any) => c.id === circleConvId);
    if (!circleConv) {
      circleConv = {
        id: circleConvId,
        type: "dm",
        name: db.workspace?.assistant_name || "Asli",
        admin_ids: [CIRCLE_BOT_ID],
        member_ids: [CIRCLE_BOT_ID, userId],
        members: [CIRCLE_BOT_ID, userId],
        unread: 0,
        is_member: true,
        last_message_preview: "Asisten Workspace & Notifikasi Approval",
        last_message_at: new Date().toISOString()
      };
      db.conversations.unshift(circleConv);
    } else {
      circleConv.member_ids = [CIRCLE_BOT_ID, userId];
      circleConv.members = [CIRCLE_BOT_ID, userId];
    }
    return circleConv;
  }

  const lastSyncedUserGroupSig = new Map<string, string>();

  function buildConversationsListForUser(reqUser: any, maxMsgsPerConv = 50) {
    const userId = reqUser?.user_id;
    if (!userId) return [];

    ensureUserCircleConversation(userId);
    const syncSig = `${Number(db.revision || 0)}|${String(reqUser.department || "")}|${String(reqUser.role || "")}`;
    if (lastSyncedUserGroupSig.get(userId) !== syncSig) {
      syncUserDivisionAndGroupMembership(reqUser);
      lastSyncedUserGroupSig.set(userId, syncSig);
    }

    // Ensure General group ('conv_1') includes user unless they explicitly left
    for (const c of db.conversations || []) {
      if (c && c.id === "conv_1" && c.type === "group") {
        const leftIds = Array.isArray(c.left_member_ids) ? c.left_member_ids : [];
        const mems = Array.isArray(c.member_ids) ? c.member_ids : (Array.isArray(c.members) ? c.members : []);
        if (!leftIds.includes(userId) && !mems.includes(userId)) {
          mems.push(userId);
        }
        const clean = Array.from(new Set(mems.filter((id: string) => Boolean(id) && id !== CIRCLE_BOT_ID && !leftIds.includes(id))));
        c.member_ids = clean;
        c.members = clean;
      }
    }

    const reqMap = new Map((db.access_requests || []).map((r: any) => [r.id, r]));
    const pollMap = new Map((db.polls || []).map((p: any) => [p.id, p]));

    // Pre-group messages by conversation_id in O(M) instead of O(C * M)
    const msgsByConv = new Map<string, any[]>();
    for (const m of db.messages || []) {
      if (!m?.conversation_id) continue;
      let bucket = msgsByConv.get(m.conversation_id);
      if (!bucket) {
        bucket = [];
        msgsByConv.set(m.conversation_id, bucket);
      }
      bucket.push(m);
    }

    return (db.conversations || [])
      .filter((c: any) => {
        if (!c || !c.id) return false;
        const mems = Array.isArray(c.member_ids) ? c.member_ids : (Array.isArray(c.members) ? c.members : []);

        // Circle Assistant DM: strictly only show conv_circle_<userId> for this user
        if (String(c.id).startsWith("conv_circle_")) {
          return c.id === `conv_circle_${userId}`;
        }

        // Human DM: strictly must include userId and only have 2 members (or 1 if self-DM)
        if (c.type === "dm") {
          const uniqueMems = Array.from(new Set(mems.filter(Boolean)));
          return uniqueMems.includes(userId) && uniqueMems.length <= 2;
        }

        // Group chat
        return mems.includes(userId);
      })
      .map((c: any) => {
        const rawMems = Array.isArray(c.member_ids) ? c.member_ids : (Array.isArray(c.members) ? c.members : []);
        const cleanMems = c.type === "group" ? rawMems.filter((id: string) => id !== CIRCLE_BOT_ID) : rawMems;
        const rawBucket = msgsByConv.get(c.id) || [];
        const convMsgs = rawBucket
          .slice(-maxMsgsPerConv)
          .map((m: any) => {
            const pollId = m.poll_id || m.poll?.id;
            const foundPoll = pollId ? pollMap.get(pollId) || m.poll : null;
            return {
              ...m,
              type: foundPoll || m.poll_id ? "poll" : (m.type || "text"),
              sender_id: m.sender_id || m.user_id,
              ...(foundPoll ? { poll_id: foundPoll.id, poll: formatPollForUser(foundPoll, userId) } : {}),
              access_request: m.access_request?.id && reqMap.has(m.access_request.id)
                ? reqMap.get(m.access_request.id)
                : m.access_request
            };
          });
        const lastMsg = convMsgs.length > 0 ? convMsgs[convMsgs.length - 1] : null;
        const lastReadTs = c.reads?.[userId] || 0;
        const unreadCount = convMsgs.filter(
          (m: any) => m.sender_id !== userId && new Date(m.created_at).getTime() > lastReadTs
        ).length;
        const effectiveAt = lastMsg?.created_at || (c.type === "dm" ? c.last_message_at : null) || null;

        const isDeptConv = c.type === "group" && (c.group_type === "department" || String(c.id || "").startsWith("group_official_"));
        return {
          ...c,
          ...(c.type === "group" ? { is_verified: isDeptConv } : {}),
          name: c.type === "dm" && !String(c.id).startsWith("conv_circle_") ? "" : c.name,
          member_ids: cleanMems,
          members: cleanMems,
          unread: lastReadTs ? unreadCount : (c.unread || 0),
          last_message_preview: lastMsg
            ? (lastMsg.type === "sticker"
                ? "[Stiker]"
                : lastMsg.type === "poll"
                ? (lastMsg.text || `📊 Polling: ${lastMsg.poll?.question || ""}`)
                : lastMsg.type === "sticky_note"
                ? `📌 ${lastMsg.sticky_note?.title || "Sticky Note"} (${lastMsg.sticky_note?.progress ?? 0}%)`
                : (lastMsg.text || "Mengirim lampiran"))
            : (String(c.id).startsWith("conv_circle_") ? "Asisten Workspace & Notifikasi Approval" : ""),
          last_message_at: effectiveAt,
          messages: convMsgs
        };
      })
      .sort((a: any, b: any) => {
        const aHas = Boolean((a.messages && a.messages.length > 0) || a.last_message_at);
        const bHas = Boolean((b.messages && b.messages.length > 0) || b.last_message_at);
        if (aHas !== bHas) return aHas ? -1 : 1;
        const aTs = a.last_message_at ? new Date(a.last_message_at).getTime() : 0;
        const bTs = b.last_message_at ? new Date(b.last_message_at).getTime() : 0;
        if (bTs !== aTs) return bTs - aTs;
        return String(a.name || "").localeCompare(String(b.name || ""));
      });
  }

  app.get("/api/conversations", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    res.json(buildConversationsListForUser(reqUser, 30));
  });

  let lastBootstrapMaintenanceAt = 0;
  let bootstrapCacheRev = -1;
  const bootstrapResponseCache = new Map<string, string>();

  // Unified high-speed bootstrap endpoint: replaces 11+ parallel HTTP requests on boot/reload
  // with 1 single compressed roundtrip + weak ETag (304 Not Modified) + revision-keyed RAM cache.
  app.get("/api/bootstrap", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) {
      const token = extractAuthToken(req);
      const tokenPayload = verifySessionToken(token, MASTER_KEY);
      const headerProfile = decodeUserProfileHeader(req);
      const candUid = tokenPayload?.uid || headerProfile?.user_id;
      const candEmail = tokenPayload?.email || headerProfile?.email;
      const wasRemoved = Boolean(
        (candUid || candEmail) && isUserExplicitlyDeleted(candUid, candEmail)
      );
      return res.status(401).json({
        detail: "Unauthorized",
        ...(wasRemoved ? { was_removed: true, revoked: true } : {}),
      });
    }
    const uid = reqUser.user_id;

    setUserOnlineStatus(uid, true);

    const nowMs = Date.now();
    if (nowMs - lastBootstrapMaintenanceAt > 60_000) {
      lastBootstrapMaintenanceAt = nowMs;
      if (normalizeDbTasksSaklek() || autoArchiveCheck() > 0) saveDbToFile();
    }

    const stageRaw = String(req.query?.stage || "full").toLowerCase();
    const stage = stageRaw === "core" ? "core" : stageRaw === "secondary" ? "secondary" : "full";

    const rev = Number(db.revision || 0);
    const etag = `W/"boot-${stage}-${uid}-${rev}"`;
    res.setHeader("ETag", etag);
    res.setHeader("Cache-Control", "private, no-cache");
    if (req.headers["if-none-match"] === etag) {
      return res.status(304).end();
    }

    if (bootstrapCacheRev !== rev) {
      bootstrapResponseCache.clear();
      bootstrapCacheRev = rev;
    }
    const cacheKey = `${stage}:${uid}:${reqUser.role || ""}:${reqUser.department || ""}`;
    const cachedJson = bootstrapResponseCache.get(cacheKey);
    if (cachedJson) {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      return res.send(cachedJson);
    }

    const myNotifs = (db.notifications || []).filter((n: any) => n.user_id === uid);
    const unreadNotifs = myNotifs.filter((n: any) => !n.read).length;

    const mapAccessibleTasks = (slimForCore: boolean) =>
      (db.tasks || [])
        .filter((t: any) => !t.archived && isTaskAccessible(t, reqUser))
        .map((t: any) => {
          const reqIds = Array.isArray(t.requestor_ids) && t.requestor_ids.length
            ? t.requestor_ids
            : (t.requestor_id ? [t.requestor_id] : (t.created_by ? [t.created_by] : []));
          const approvedArr = Array.isArray(t.approvals?.approved_by)
            ? t.approvals.approved_by.filter(Boolean)
            : Array.isArray(t.approval?.approved_by)
            ? t.approval.approved_by.filter(Boolean)
            : [];
          const isDone = t.status === "done" || approvedArr.length >= 2;
          const completedAt = isDone ? (t.completed_at || t.updated_at || new Date(nowMs).toISOString()) : t.completed_at;
          let compliance = "In Progress";
          if (isDone) {
            compliance = t.deadline && new Date(completedAt).getTime() > new Date(t.deadline).getTime() ? "Overdue" : "On time";
          } else if (t.deadline && nowMs > new Date(t.deadline).getTime()) {
            compliance = "Overdue";
          }
          const baseTask = slimForCore
            ? {
                ...t,
                description:
                  typeof t.description === "string" && t.description.length > 240
                    ? `${t.description.slice(0, 240)}…`
                    : t.description,
                activity: [],
                comments: [],
              }
            : {
                ...t,
                activity: Array.isArray(t.activity) ? t.activity.slice(0, 12) : [],
              };
          return {
            ...baseTask,
            ...(approvedArr.length >= 2 && t.status !== "done"
              ? {
                  status: "done",
                  progress: 100,
                  approvals: {
                    needed: 2,
                    ...(t.approvals || t.approval || {}),
                    approved_by: approvedArr,
                    status: "approved",
                  },
                }
              : {}),
            requestor_ids: reqIds,
            requestor_id: reqIds[0] || t.created_by || null,
            ...(isDone && completedAt ? { completed_at: completedAt } : {}),
            deadline_compliance: compliance,
          };
        });

    if (!Array.isArray(db.drive_shortcuts)) db.drive_shortcuts = [...INITIAL_DRIVE_SHORTCUTS];

    const buildActiveMeetings = (daysBack: number, limit: number) => {
      const deletedMeetingIds = new Set(Array.isArray(db.deleted_meeting_ids) ? db.deleted_meeting_ids : []);
      const deletedGcalIds = new Set(Array.isArray(db.deleted_gcal_ids) ? db.deleted_gcal_ids : []);
      const deletedMeetingKeys = new Set(Array.isArray(db.deleted_meeting_keys) ? db.deleted_meeting_keys : []);
      const seenMeetingKeys = new Set<string>();
      const meetingCutoffIso = new Date(nowMs - daysBack * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      return (db.meetings || [])
        .filter((m: any) => {
          if (!m || !m.id) return false;
          if (m.date && String(m.date) < meetingCutoffIso) return false;
          const gcalId = String(m.gcal_event_id || (String(m.id).startsWith("gcal_") ? String(m.id).replace(/^gcal_/, "") : ""));
          const key = makeMeetingKey(m);
          if (deletedMeetingIds.has(m.id) || (gcalId && deletedGcalIds.has(gcalId)) || deletedMeetingKeys.has(key)) {
            return false;
          }
          if (seenMeetingKeys.has(key)) return false;
          seenMeetingKeys.add(key);
          return true;
        })
        .sort((a: any, b: any) => new Date(`${a.date}T${a.start_time}`).getTime() - new Date(`${b.date}T${b.start_time}`).getTime())
        .slice(0, limit);
    };

    syncDivisionsToBoards();
    const boardCounts: Record<string, number> = {};
    const deptNoBoardCounts: Record<string, number> = {};
    (db.tasks || []).forEach((t: any) => {
      if (!t || t.archived) return;
      if (t.board_id) {
        boardCounts[t.board_id] = (boardCounts[t.board_id] || 0) + 1;
      } else {
        const td = String(t.department || "").trim().toLowerCase();
        if (td) deptNoBoardCounts[td] = (deptNoBoardCounts[td] || 0) + 1;
      }
    });

    const userDept = String(reqUser.department || "").trim().toLowerCase();
    const isSuper = reqUser.role === "super_admin" || reqUser.role === "workspace_admin";
    const isManagerOrAdmin = ["super_admin", "workspace_admin", "department_manager", "project_manager"].includes(reqUser.role);
    const hasSalesFeature = canAccessSalesPipelineServer(reqUser);
    const enrichedBoards = (db.boards || []).map((b: any) => {
      const boardDept = String(b.department || "").trim().toLowerCase();
      const scopeInfo = getBoardAllowedMemberIds(b);
      const isCollab = scopeInfo.isCollab;
      const isSalesBoard = isProtectedSalesPipelineBoard(b);
      const isDeptMember = Boolean(userDept && boardDept === userDept);
      const isInvited = Boolean(Array.isArray(b.invited_member_ids) && b.invited_member_ids.includes(uid));
      const isAllowedMember = scopeInfo.allowedIds.includes(uid);
      const isCreator = b.created_by === uid;
      const isAccessible = isSalesBoard
        ? hasSalesFeature
        : isCollab
        ? isInvited || isAllowedMember || isCreator
        : isSuper || isDeptMember || isInvited || isAllowedMember || isCreator;
      const bootTaskCount =
        (boardCounts[b.id] || 0) +
        (!isCollab && boardDept ? deptNoBoardCounts[boardDept] || 0 : 0);
      return {
        ...b,
        board_type: isCollab ? (b.board_type || "collaborative") : "department",
        is_collaborative: isCollab,
        all_workspace_members: false,
        task_count: bootTaskCount,
        dept_members_count: scopeInfo.deptMemberIds.length,
        invited_members_count: scopeInfo.invitedIds.length,
        linked_group_name: scopeInfo.linkedGroupName,
        linked_group_member_ids: scopeInfo.groupMemberIds,
        allowed_member_ids: scopeInfo.allowedIds,
        member_ids: scopeInfo.allowedIds,
        is_dept_member: isDeptMember,
        is_invited: isInvited,
        is_accessible: isAccessible,
      };
    });
    const visibleBoards = enrichedBoards.filter((b: any) => b.is_accessible);

    let payloadObj: Record<string, any>;

    if (stage === "core") {
      const userNotes = (Array.isArray(db.circle_notes) ? db.circle_notes : [])
        .filter((n: any) => n && n.user_id === uid)
        .map(normalizeStickyNote)
        .sort((a: any, b: any) => {
          if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
          return String(b.updated_at || b.created_at || "").localeCompare(String(a.updated_at || a.created_at || ""));
        });
      const sortedOrgUnits = [...(db.org_units || [])].sort((a: any, b: any) => (a.order ?? 999) - (b.order ?? 999));
      payloadObj = {
        rev,
        stage: "core",
        workspace: db.workspace,
        prefs: db.prefs?.[uid] || { theme_mode: "light" },
        users: sanitizeUsersList(db.users),
        labels: db.labels || [],
        notifications: {
          items: myNotifs.slice(0, 25),
          unread: unreadNotifs,
        },
        tasks: mapAccessibleTasks(true),
        boards: visibleBoards,
        org_units: sortedOrgUnits,
        drive_shortcuts: db.drive_shortcuts,
        meetings: buildActiveMeetings(3, 40),
        notes: userNotes,
        sales_overview: hasSalesFeature ? buildSalesOverviewForUser(db, reqUser, sanitizeUser) : null,
        stats_team: computeTeamStatsForUser(reqUser, { range: "7d" }),
        can_access_archives: getEmployeeArchiveAccess(reqUser).allowed,
      };
    } else {
      const topPosts = (db.posts || [])
        .filter((p: any) => !p.parent_id)
        .sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, 25)
        .map((p: any) => hydratePostForUser(p, uid, true));

      const stickersPayload = {
        recent: db.recent_stickers || [],
        frequent: [],
        packs: db.sticker_packs && db.sticker_packs.length ? db.sticker_packs : DEFAULT_PACKS,
        stickers: db.stickers && db.stickers.length ? db.stickers : DEFAULT_STICKERS,
      };

      const adminPayload = isManagerOrAdmin
        ? {
            admin_stats: {
              total_employees: db.users.length,
              active_employees: db.users.filter((u: any) => u.status === "active").length,
              pending_employees: db.users.filter((u: any) => u.status === "pending").length,
              departments: db.workspace.divisions?.length || 4,
              groups: db.conversations.filter((c: any) => c.type === "group").length,
              active_projects: db.projects.filter((p: any) => p.status === "active").length,
              open_tasks: db.tasks.filter((t: any) => t.status !== "done" && !t.archived).length,
              overdue_tasks: db.tasks.filter(
                (t: any) => t.status !== "done" && !t.archived && t.deadline && new Date(t.deadline).getTime() < nowMs
              ).length,
            },
            audit_logs: (db.audit_logs || []).slice(0, 100).map((log: any) => ({
              ...log,
              actor_name: resolveActorName(log?.actor_id, log?.actor_name, db.users),
              action: humanizeLogAction(log?.action || "", db.users),
            })),
            invitations: db.invitations || [],
            access_requests: db.access_requests || [],
            ...(isSuper ? { recovery_key: getDecryptedRecoveryKey() } : {}),
          }
        : {};

      if (stage === "secondary") {
        payloadObj = {
          rev,
          stage: "secondary",
          notifications: {
            items: myNotifs.slice(0, 60),
            unread: unreadNotifs,
          },
          conversations: buildConversationsListForUser(reqUser, 30),
          tasks: mapAccessibleTasks(false),
          all_boards: isSuper ? enrichedBoards : undefined,
          stickers: stickersPayload,
          posts: topPosts,
          trending: computeTrendingTags(),
          groups: buildGroupsBrowseList(reqUser),
          meetings: buildActiveMeetings(14, 120),
          projects: buildProjectsListForUser(reqUser),
          ...adminPayload,
        };
      } else {
        const userNotes = (Array.isArray(db.circle_notes) ? db.circle_notes : [])
          .filter((n: any) => n && n.user_id === uid)
          .map(normalizeStickyNote)
          .sort((a: any, b: any) => {
            if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
            return String(b.updated_at || b.created_at || "").localeCompare(String(a.updated_at || a.created_at || ""));
          });
        const sortedOrgUnits = [...(db.org_units || [])].sort((a: any, b: any) => (a.order ?? 999) - (b.order ?? 999));
        payloadObj = {
          rev,
          workspace: db.workspace,
          prefs: db.prefs?.[uid] || { theme_mode: "light" },
          users: sanitizeUsersList(db.users),
          labels: db.labels || [],
          notifications: {
            items: myNotifs.slice(0, 60),
            unread: unreadNotifs,
          },
          conversations: buildConversationsListForUser(reqUser, 30),
          tasks: mapAccessibleTasks(false),
          boards: visibleBoards,
          all_boards: isSuper ? enrichedBoards : undefined,
          org_units: sortedOrgUnits,
          stickers: stickersPayload,
          drive_shortcuts: db.drive_shortcuts,
          posts: topPosts,
          trending: computeTrendingTags(),
          groups: buildGroupsBrowseList(reqUser),
          meetings: buildActiveMeetings(14, 120),
          notes: userNotes,
          projects: buildProjectsListForUser(reqUser),
          sales_overview: hasSalesFeature ? buildSalesOverviewForUser(db, reqUser, sanitizeUser) : null,
          stats_team: computeTeamStatsForUser(reqUser, { range: "7d" }),
          can_access_archives: getEmployeeArchiveAccess(reqUser).allowed,
          ...adminPayload,
        };
      }
    }

    const payloadJson = JSON.stringify(payloadObj);

    if (bootstrapResponseCache.size >= 96) {
      const oldestKey = bootstrapResponseCache.keys().next().value;
      if (oldestKey) bootstrapResponseCache.delete(oldestKey);
    }
    bootstrapResponseCache.set(cacheKey, payloadJson);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.send(payloadJson);
  });

  app.post("/api/conversations/dm", (req, res) => {
    const { user_id } = req.body || {};
    const reqUser = getReqUser(req);
    const myId = reqUser?.user_id;
    if (!myId) return res.status(401).json({ detail: "Unauthorized" });
    if (!user_id) return res.status(400).json({ detail: "Target user_id is required" });

    // Special case: DM with Circle Assistant
    if (user_id === CIRCLE_BOT_ID) {
      const circleConv = ensureUserCircleConversation(myId);
      return res.json(circleConv);
    }

    const expectedPair = Array.from(new Set([myId, user_id])).sort();

    let c = db.conversations.find((x: any) => {
      if (!x || x.type !== "dm" || String(x.id || "").startsWith("conv_circle_")) return false;
      const rawMems = Array.isArray(x.member_ids) ? x.member_ids : (Array.isArray(x.members) ? x.members : []);
      const uniqueMems = Array.from(new Set(rawMems.filter(Boolean))).sort();
      if (uniqueMems.length !== expectedPair.length) return false;
      return uniqueMems.every((id, idx) => id === expectedPair[idx]);
    });

    if (!c) {
      const mems = Array.from(new Set([myId, user_id].filter(Boolean)));
      c = {
        id: `conv_dm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: "dm",
        name: "",
        admin_ids: [],
        members: mems,
        member_ids: mems,
        unread: 0,
        last_message_preview: "",
        last_message_at: new Date().toISOString()
      };
      db.conversations.push(c);
      saveDbToFile();
    }

    res.json({
      ...c,
      name: "",
      member_ids: c.member_ids || c.members || [],
      members: c.members || c.member_ids || []
    });
  });

  app.get("/api/conversations/:id", (req, res) => {
    const reqUser = getReqUser(req);
    const userId = reqUser?.user_id;
    if (!userId) return res.status(401).json({ detail: "Unauthorized" });

    if (req.params.id === `conv_circle_${userId}`) {
      ensureUserCircleConversation(userId);
    }

    let c = db.conversations.find((x: any) => x.id === req.params.id);
    if (!c) {
      const grp = (db.groups || []).find((g: any) => g.id === req.params.id);
      if (grp) {
        c = {
          ...grp,
          type: "group",
          member_ids: Array.isArray(grp.member_ids) ? grp.member_ids : [],
          members: Array.isArray(grp.member_ids) ? grp.member_ids : [],
          unread: 0
        };
        db.conversations.push(c);
      } else if (req.params.id === 'conv_1') {
        c = {
          id: 'conv_1',
          type: "group",
          name: "General",
          member_ids: db.users
            .filter((u: any) => !u.is_bot && u.role !== "assistant" && u.user_id !== CIRCLE_BOT_ID)
            .map((u: any) => u.user_id),
          admin_ids: ["user_admin1"],
          unread: 0,
          is_member: true
        };
        db.conversations.push(c);
      } else {
        return res.status(404).json({ detail: "Conversation not found" });
      }
    }

    if (String(c.id).startsWith("conv_circle_") && c.id !== `conv_circle_${userId}`) {
      return res.status(403).json({ detail: "Conversation ini milik akun lain" });
    }

    const rawMems = c.member_ids || c.members || [];
    const mems = c.type === "group" ? rawMems.filter((id: string) => id !== CIRCLE_BOT_ID) : rawMems;
    const isMember = mems.includes(userId);
    if (!isMember && c.type === "dm") {
      return res.status(403).json({ detail: "You are not a member of this conversation" });
    }

    const grpRecord = (db.groups || []).find((g: any) => g.id === c.id);
    const groupType = c.group_type || grpRecord?.group_type || (String(c.id).startsWith("group_official_") ? "department" : undefined);
    const isRestrictedNonMember = c.type === "group" && !isMember;
    const rawReqs = Array.isArray(c.join_requests) ? c.join_requests : (Array.isArray(grpRecord?.join_requests) ? grpRecord.join_requests : []);
    const pendingReqs = rawReqs.filter((r: any) => r && r.user_id && r.status === "pending");
    const rawInvs = Array.isArray(c.invitations) ? c.invitations : (Array.isArray(grpRecord?.invitations) ? grpRecord.invitations : []);
    const pendingInvs = rawInvs.filter((inv: any) => inv && inv.user_id && inv.status === "pending");
    const adminIds = Array.from(
      new Set([c.created_by || grpRecord?.created_by, ...(Array.isArray(c.admin_ids) ? c.admin_ids : (Array.isArray(grpRecord?.admin_ids) ? grpRecord.admin_ids : []))].filter(Boolean))
    );
    const canManageGroup = isGroupAdmin({ ...c, member_ids: mems, group_type: groupType, created_by: c.created_by || grpRecord?.created_by, admin_ids: adminIds }, reqUser);

    const convFiles = isRestrictedNonMember
      ? []
      : (db.messages || [])
          .filter((m: any) => m.conversation_id === c.id && !m.deleted && Array.isArray(m.attachments) && m.attachments.length > 0)
          .flatMap((m: any) => m.attachments);

    const isDeptGroup = c.type === "group" && (groupType === "department" || String(c.id || "").startsWith("group_official_"));
    res.json({
      ...c,
      group_type: groupType,
      ...(c.type === "group" ? { is_verified: isDeptGroup } : {}),
      created_by: c.created_by || grpRecord?.created_by || adminIds[0] || null,
      admin_ids: adminIds,
      name: c.type === "dm" && !String(c.id).startsWith("conv_circle_") ? "" : c.name,
      member_ids: mems,
      members: mems,
      is_member: isMember,
      has_pending_request: Boolean(pendingReqs.some((r: any) => r.user_id === userId)),
      has_invitation: Boolean(pendingInvs.some((inv: any) => inv.user_id === userId)),
      can_manage: canManageGroup,
      join_requests: canManageGroup ? pendingReqs : [],
      invitations: canManageGroup ? pendingInvs : [],
      pinned: isRestrictedNonMember ? [] : (db.messages || []).filter((m: any) => m.conversation_id === c.id && m.pinned),
      files: convFiles,
      tasks: []
    });
  });

  app.get("/api/conversations/:id/messages", (req, res) => {
    const { id } = req.params;
    const reqUser = getReqUser(req);
    const userId = reqUser?.user_id;
    if (!userId) return res.status(401).json({ detail: "Unauthorized" });

    if (String(id).startsWith("conv_circle_") && id !== `conv_circle_${userId}`) {
      return res.status(403).json({ detail: "Conversation ini milik akun lain" });
    }

    const c = db.conversations.find((x: any) => x.id === id);
    const grp = (db.groups || []).find((g: any) => g.id === id);
    if (c) {
      const mems = c.member_ids || c.members || [];
      const gType = c.group_type || grp?.group_type || (String(id).startsWith("group_official_") ? "department" : undefined);
      if (c.type === "dm" && !mems.includes(userId)) {
        return res.status(403).json({ detail: "You are not a member of this conversation" });
      }
      if (c.type === "group" && !mems.includes(userId)) {
        return res.status(403).json({
          detail: gType === "department"
            ? "Grup divisi hanya dapat diakses oleh anggota divisi atau rekan tim yang telah diundang."
            : gType === "private" || gType === "project"
            ? "Anda belum menjadi anggota grup ini. Minta izin admin grup atau tunggu undangan untuk mengakses pesan."
            : "Anda harus bergabung ke grup terlebih dahulu untuk membaca pesan."
        });
      }
    }

    const { q, before, limit } = req.query;
    let list = (db.messages || []).filter((m: any) => m.conversation_id === id);
    if (q) {
      const query = String(q).toLowerCase();
      list = list.filter((m: any) => (m.text || "").toLowerCase().includes(query));
    }
    if (before) {
      const beforeTs = new Date(String(before)).getTime();
      list = list.filter((m: any) => new Date(m.created_at).getTime() < beforeTs);
    }
    // Paginate by default (latest 50 messages) so opening busy conversations never transfers/renders hundreds of old messages at once
    if (!q) {
      const parsedLimit = Number(limit);
      const effectiveLimit = Number.isFinite(parsedLimit) && parsedLimit > 0
        ? Math.min(200, Math.floor(parsedLimit))
        : 50;
      if (list.length > effectiveLimit) {
        list = list.slice(-effectiveLimit);
      }
    }
    const reqMap = new Map((db.access_requests || []).map((r: any) => [r.id, r]));
    const pollMap = new Map((db.polls || []).map((p: any) => [p.id, p]));
    list = list.map((m: any) => {
      const pollId = m.poll_id || m.poll?.id;
      const foundPoll = pollId ? pollMap.get(pollId) || m.poll : null;
      return {
        ...m,
        type: foundPoll || m.poll_id ? "poll" : (m.type || "text"),
        sender_id: m.sender_id || m.user_id,
        ...(foundPoll ? { poll_id: foundPoll.id, poll: formatPollForUser(foundPoll, userId) } : {}),
        access_request: m.access_request?.id && reqMap.has(m.access_request.id)
          ? reqMap.get(m.access_request.id)
          : m.access_request
      };
    });
    res.json(list);
  });

  app.post("/api/conversations/:id/messages", (req, res) => {
    const { id } = req.params;
    const senderUser = getReqUser(req);
    const sender_id = senderUser?.user_id;
    if (!sender_id) return res.status(401).json({ detail: "Unauthorized" });

    if (id === `conv_circle_${sender_id}`) {
      ensureUserCircleConversation(sender_id);
    }

    const conv = db.conversations.find((x: any) => x.id === id);
    if (!conv) return res.status(404).json({ detail: "Conversation not found" });

    if (String(conv.id).startsWith("conv_circle_") && conv.id !== `conv_circle_${sender_id}`) {
      return res.status(403).json({ detail: "Tidak dapat mengirim pesan ke Asisten ASLI milik akun lain" });
    }

    const grpMeta = (db.groups || []).find((g: any) => g.id === id);
    const msgGroupType = conv.group_type || grpMeta?.group_type || (String(id).startsWith("group_official_") ? "department" : undefined);
    const mems = Array.isArray(conv.member_ids) ? conv.member_ids : (Array.isArray(conv.members) ? conv.members : []);
    if (!mems.includes(sender_id)) {
      return res.status(403).json({
        detail: msgGroupType === "department"
          ? "Grup divisi hanya dapat diikuti melalui undangan."
          : msgGroupType === "private" || msgGroupType === "project"
          ? "Grup ini memerlukan approval bergabung atau undangan sebelum mengirim pesan."
          : "Anda bukan anggota percakapan ini."
      });
    }

    const stickerObj = req.body.sticker || (req.body.sticker_id && (db.stickers || []).find((s: any) => s.id === req.body.sticker_id));

    const rawMsgMentionIds = Array.isArray(req.body.mention_ids) ? req.body.mention_ids : [];
    const hasMsgAllMention =
      /(?<![\p{L}\p{N}._])@semua(?![\p{L}\p{N}_])/iu.test(String(req.body.text || "")) ||
      rawMsgMentionIds.includes("semua") ||
      rawMsgMentionIds.includes("__all__");
    const validMemberHumanIds = mems.filter((targetUid: string) => {
      if (!targetUid || targetUid === sender_id || targetUid === CIRCLE_BOT_ID) return false;
      const targetU = (db.users || []).find((u: any) => u.user_id === targetUid);
      return Boolean(
        targetU &&
        !targetU.is_bot &&
        targetU.role !== "assistant" &&
        targetU.status !== "suspended" &&
        targetU.status !== "pending"
      );
    });
    const validMemberHumanSet = new Set(validMemberHumanIds);
    // Strictly scope mentions in chats/groups to active members of that conversation
    const explicitMsgMentionIds = Array.from(
      new Set(rawMsgMentionIds.filter((uidCandidate: any) => typeof uidCandidate === "string" && validMemberHumanSet.has(uidCandidate)))
    );
    const storedMsgMentionIds = hasMsgAllMention
      ? Array.from(new Set([...explicitMsgMentionIds, "semua"]))
      : explicitMsgMentionIds;
    const notifyMentionTargets = Array.from(
      new Set([...explicitMsgMentionIds, ...(hasMsgAllMention ? validMemberHumanIds : [])])
    );

    const msg = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      conversation_id: id,
      sender_id,
      user_id: sender_id,
      text: req.body.text || "",
      type: req.body.type || "text",
      sticker_id: req.body.sticker_id || stickerObj?.id || null,
      sticker: stickerObj || null,
      attachments: req.body.attachments || [],
      reply_to: req.body.reply_to ? db.messages.find((x: any) => x.id === req.body.reply_to) : null,
      mention_ids: storedMsgMentionIds,
      created_at: new Date().toISOString()
    };
    db.messages.push(msg);

    if (conv) {
      conv.last_message_preview = msg.type === "sticker" ? `[Stiker] ${stickerObj?.name || 'Stiker'}` : (msg.text || "Sent an attachment");
      conv.last_message_at = msg.created_at;
      conv.reads = conv.reads || {};
      conv.reads[sender_id] = Date.now();
    }
    saveDbToFile(true);

    const notifiedUserIds =
      conv.type === "dm"
        ? mems.filter((targetUid: string) => Boolean(targetUid) && targetUid !== sender_id && targetUid !== CIRCLE_BOT_ID)
        : conv.type === "group"
        ? notifyMentionTargets.filter((uid: string) => uid && uid !== sender_id)
        : [];

    broadcast({
      type: "message:new",
      data: {
        ...msg,
        member_ids: mems,
        conversation_type: conv.type,
        conversation_name: conv.name,
        notified_user_ids: notifiedUserIds,
      },
    });

    const senderSafe = senderUser ? sanitizeUser(senderUser) : undefined;
    const msgPreview =
      msg.type === "sticker"
        ? `[Stiker] ${stickerObj?.name || ""}`
        : (String(msg.text || "").replace(/\s+/g, " ").trim().slice(0, 90) || "Mengirim lampiran");
    const mentionTargetSet = new Set(notifyMentionTargets);

    // Notify other DM participant(s)
    if (conv.type === "dm") {
      mems.forEach((targetUid: string) => {
        if (!targetUid || targetUid === sender_id || targetUid === CIRCLE_BOT_ID) return;
        const isMentioned = mentionTargetSet.has(targetUid);
        createNotification({
          user_id: targetUid,
          title: isMentioned && hasMsgAllMention
            ? `${senderUser?.name || "Rekan Kerja"} men-tag @semua`
            : `Pesan baru dari ${senderUser?.name || "Rekan Kerja"}`,
          body: msgPreview,
          type: isMentioned ? "message_mention" : "dm",
          category: "dm",
          actor_id: sender_id,
          sender: senderSafe,
          link: `/messages/${id}`,
          conversation_id: id
        });
      });
    } else if (conv.type === "group") {
      mems.forEach((targetUid: string) => {
        if (!targetUid || targetUid === sender_id || targetUid === CIRCLE_BOT_ID || mentionTargetSet.has(targetUid)) return;
        sendWebPushToUser(targetUid, {
          id: msg.id,
          title: `${senderUser?.name || "Rekan Kerja"} di ${conv.name || "Grup"}`,
          body: msgPreview,
          type: "message",
          category: "dm",
          url: `/messages/${id}`,
          conversation_id: id,
          tag: id,
        });
      });
      notifyMentionTargets.forEach((userId: string) => {
        if (userId === sender_id) return;
        const isDirectExplicit = explicitMsgMentionIds.includes(userId);
        createNotification({
          user_id: userId,
          title: hasMsgAllMention && !isDirectExplicit
            ? `${senderUser?.name || "Seseorang"} men-tag @semua di ${conv.name || "Grup"}`
            : `${senderUser?.name || "Seseorang"} menyebut Anda di ${conv.name || "Grup"}`,
          body: `${senderUser?.name || "Seseorang"}: ${msgPreview}`,
          type: "message_mention",
          category: "dm",
          actor_id: sender_id,
          sender: senderSafe,
          link: `/messages/${id}`,
          conversation_id: id
        });
      });
    }

    const applyCircleBotEffects = (result: any) => {
      const fx = result?.effects || {};
      if (fx.pendingAssignmentInvite?.task && Array.isArray(fx.pendingAssignmentInvite.userIds) && fx.pendingAssignmentInvite.userIds.length > 0) {
        sendTaskAssignmentInvites(fx.pendingAssignmentInvite.task, fx.pendingAssignmentInvite.userIds, senderUser);
      }
      if (result?.createdTask || fx.createdTask) {
        broadcast({ type: "tasks:changed", task: result?.createdTask || fx.createdTask });
      } else if (fx.updatedTask) {
        broadcast({ type: "tasks:changed", task: fx.updatedTask });
      } else if (fx.tasksChanged) {
        broadcast({ type: "tasks:changed" });
      }
      if (fx.projectsChanged) broadcast({ type: "projects:changed" });
      if (fx.remindersChanged) broadcast({ type: "reminders:changed" });
      if (fx.meetingNew) broadcast({ type: "meeting:new", data: fx.meetingNew });
      if (fx.meetingsChanged) broadcast({ type: "meetings:synced", data: db.meetings || [] });
      if (fx.postNew) broadcast({ type: "post:new", data: fx.postNew });
      if (fx.postsChanged) broadcast({ type: "posts:changed" });
      if (fx.pollsChanged) broadcast({ type: "polls:changed" });
      if (fx.notificationsChanged) broadcast({ type: "notifications:changed" });
      return Boolean(result?.createdTask || fx.needsSave || fx.tasksChanged || fx.projectsChanged || fx.remindersChanged || fx.meetingsChanged || fx.postsChanged || fx.pollsChanged || fx.notificationsChanged || fx.pendingAssignmentInvite);
    };

    // Instant AI Workspace Copilot auto-reply for Circle Assistant
    const isCircleDM = conv && conv.type === "dm" && (conv.member_ids?.includes("user_circle_assistant") || conv.members?.includes("user_circle_assistant"));
    if (isCircleDM && sender_id !== "user_circle_assistant") {
      broadcast({ type: "typing", data: { conversation_id: id, user_id: CIRCLE_BOT_ID } });
      setImmediate(async () => {
        try {
          const historyMessages = (db.messages || []).filter((m: any) => m.conversation_id === id && m.id !== msg.id).slice(-8);
          const result = await generateCircleBotReply({
            db,
            senderUser,
            question: msg.text || (msg.type === "sticker" ? "halo" : ""),
            historyMessages
          });
          const replyText = result.text;

          applyCircleBotEffects(result);

          const botMsg: Record<string, any> = {
            id: `msg_bot_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            conversation_id: id,
            sender_id: "user_circle_assistant",
            user_id: "user_circle_assistant",
            text: replyText,
            type: result.report ? "assistant_report" : "text",
            ...(result.report ? { assistant_report: result.report } : {}),
            created_at: new Date().toISOString()
          };
          db.messages.push(botMsg);
          const reportPct = result.report
            ? (result.report.kind === "task_report"
                ? result.report.summary?.progress_percent
                : result.report.progress_percent)
            : null;
          const cleanPreview = result.report
            ? `${result.report.title}${typeof reportPct === "number" ? ` (${reportPct}%)` : ""}`
            : replyText.replace(/\*\*/g, "").replace(/\s+/g, " ").trim().slice(0, 120);
          conv.last_message_preview = cleanPreview || replyText;
          conv.last_message_at = botMsg.created_at;
          broadcast({ type: "message:new", data: { ...botMsg, member_ids: mems } });
          broadcast({ type: "conversations:changed" });
          saveDbToFile(true);
        } catch (botErr) {
          console.error("[CircleBot] Reply error:", botErr);
        }
      });
    }

    res.json(msg);
  });

  app.get("/api/assistant/catalog", (req, res) => {
    const reqUser = getReqUser(req);
    const isSuper = String(reqUser?.role || "").toLowerCase() === "super_admin";
    const commands = isSuper
      ? CIRCLE_FEATURE_CATALOG
      : CIRCLE_FEATURE_CATALOG.filter((f) => f.command !== "/audit" && f.command !== "/access-pending");
    res.json({
      categories: CIRCLE_FEATURE_CATEGORIES,
      total_features: commands.length,
      commands
    });
  });

  app.post("/api/assistant/ask", async (req, res) => {
    const senderUser = getReqUser(req);
    if (!senderUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const question = String(req.body?.question || req.body?.text || "").trim();
    const result = await generateCircleBotReply({ db, senderUser, question });
    const fx = result?.effects || {};
    if (fx.pendingAssignmentInvite?.task && Array.isArray(fx.pendingAssignmentInvite.userIds) && fx.pendingAssignmentInvite.userIds.length > 0) {
      sendTaskAssignmentInvites(fx.pendingAssignmentInvite.task, fx.pendingAssignmentInvite.userIds, senderUser);
    }
    if (result.createdTask || fx.createdTask) {
      broadcast({ type: "tasks:changed", task: result.createdTask || fx.createdTask });
    } else if (fx.updatedTask) {
      broadcast({ type: "tasks:changed", task: fx.updatedTask });
    } else if (fx.tasksChanged) {
      broadcast({ type: "tasks:changed" });
    }
    if (fx.projectsChanged) broadcast({ type: "projects:changed" });
    if (fx.remindersChanged) broadcast({ type: "reminders:changed" });
    if (fx.meetingNew) broadcast({ type: "meeting:new", data: fx.meetingNew });
    if (fx.meetingsChanged) broadcast({ type: "meetings:synced", data: db.meetings || [] });
    if (fx.postNew) broadcast({ type: "post:new", data: fx.postNew });
    if (fx.postsChanged) broadcast({ type: "posts:changed" });
    if (fx.pollsChanged) broadcast({ type: "polls:changed" });
    if (fx.notificationsChanged) broadcast({ type: "notifications:changed" });
    if (result.createdTask || fx.needsSave || fx.tasksChanged || fx.projectsChanged || fx.remindersChanged || fx.meetingsChanged || fx.postsChanged || fx.pollsChanged || fx.notificationsChanged || fx.pendingAssignmentInvite) {
      saveDbToFile();
    }
    res.json({ answer: result.text, report: result.report || null, created_task: result.createdTask || null, effects: fx });
  });

  app.post("/api/conversations/:id/read", (req, res) => {
    const reqUser = getReqUser(req);
    const userId = reqUser?.user_id;
    if (!userId) return res.status(401).json({ detail: "Unauthorized" });
    const conv = db.conversations.find((x: any) => x.id === req.params.id);
    if (conv) {
      conv.reads = conv.reads || {};
      conv.reads[userId] = Date.now();
      if (conv.type === "dm") conv.unread = 0;
      saveDbToFile();
    }
    broadcast({ type: "read", data: { conversation_id: req.params.id, user_id: userId, at: Date.now() } });
    res.json({ success: true });
  });

  app.post("/api/conversations/:id/mute", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    res.json({ success: true });
  });

  app.post("/api/messages/:id/react", (req, res) => {
    const reqUser = getReqUser(req);
    const userId = reqUser?.user_id;
    if (!userId) return res.status(401).json({ detail: "Unauthorized" });
    const msg = db.messages.find((m: any) => m.id === req.params.id);
    if (!msg) return res.status(404).json({ detail: "Message not found" });
    const { emoji } = req.body;
    msg.reactions = msg.reactions || {};
    msg.reactions[emoji] = msg.reactions[emoji] || [];
    if (msg.reactions[emoji].includes(userId)) {
      msg.reactions[emoji] = msg.reactions[emoji].filter((u: any) => u !== userId);
      if (!msg.reactions[emoji].length) delete msg.reactions[emoji];
    } else {
      msg.reactions[emoji].push(userId);
    }
    saveDbToFile();
    broadcast({ type: "message:update", data: msg });
    res.json(msg);
  });

  app.post("/api/messages/:id/pin", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const msg = db.messages.find((m: any) => m.id === req.params.id);
    if (!msg) return res.status(404).json({ detail: "Message not found" });
    msg.pinned = !msg.pinned;
    saveDbToFile();
    broadcast({ type: "message:update", data: msg });
    res.json(msg);
  });

  app.patch("/api/messages/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const msg = db.messages.find((m: any) => m.id === req.params.id);
    if (!msg) return res.status(404).json({ detail: "Message not found" });
    const ownerId = msg.sender_id || msg.user_id;
    if (ownerId !== reqUser.user_id) {
      return res.status(403).json({ detail: "Anda hanya dapat mengedit pesan milik Anda sendiri." });
    }
    if (req.body.text !== undefined) {
      msg.text = req.body.text;
      msg.edited = true;
      saveDbToFile();
    }
    broadcast({ type: "message:update", data: msg });
    res.json(msg);
  });

  app.delete("/api/messages/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const msg = db.messages.find((m: any) => m.id === req.params.id);
    if (!msg) return res.status(404).json({ detail: "Message not found" });
    const ownerId = msg.sender_id || msg.user_id;
    const msgConv = (db.conversations || []).find((c: any) => c.id === msg.conversation_id);
    const msgConvMems = Array.isArray(msgConv?.member_ids) ? msgConv.member_ids : (Array.isArray(msgConv?.members) ? msgConv.members : []);
    const isAdminMember = ["super_admin", "workspace_admin"].includes(reqUser.role) && msgConvMems.includes(reqUser.user_id);
    if (ownerId !== reqUser.user_id && !isAdminMember) {
      return res.status(403).json({ detail: "Anda tidak memiliki izin untuk menghapus pesan ini." });
    }
    msg.deleted = true;
    msg.text = "";
    saveDbToFile();
    broadcast({ type: "message:update", data: msg });
    res.json({ success: true });
  });

  app.delete("/api/conversations/:id", (req, res) => {
    const reqUser = getReqUser(req);
    const userId = reqUser?.user_id;
    if (!userId) return res.status(401).json({ detail: "Unauthorized" });

    const { id } = req.params;
    const convIdx = (db.conversations || []).findIndex((c: any) => c && c.id === id);
    const grp = (db.groups || []).find((g: any) => g && g.id === id);
    if (convIdx === -1 && !grp) {
      return res.status(404).json({ detail: "Percakapan tidak ditemukan." });
    }

    const conv = convIdx !== -1 ? db.conversations[convIdx] : grp;
    const isCircleOwn = id === `conv_circle_${userId}`;
    if (String(id).startsWith("conv_circle_") && !isCircleOwn) {
      return res.status(403).json({ detail: "Percakapan ini milik akun lain." });
    }

    const rawMems = Array.isArray(conv.member_ids)
      ? conv.member_ids
      : (Array.isArray(conv.members) ? conv.members : []);
    const mems = Array.from(new Set(rawMems.filter(Boolean)));
    const isSuperAdmin = ["super_admin", "workspace_admin"].includes(reqUser?.role);

    if (conv.type === "dm") {
      if (!isCircleOwn && !mems.includes(userId)) {
        return res.status(403).json({ detail: "Anda tidak memiliki izin menghapus percakapan ini." });
      }
    } else {
      if (conv.is_default && !isSuperAdmin) {
        return res.status(403).json({ detail: "Grup utama tidak dapat dihapus." });
      }
      if (!isGroupAdmin({ ...grp, ...conv }, reqUser)) {
        return res.status(403).json({ detail: "Hanya pembuat atau admin grup yang dapat menghapus grup." });
      }
      const isOfficialDept = String(id).startsWith("group_official_") || Boolean(conv.is_verified);
      if (isOfficialDept && !isSuperAdmin) {
        return res.status(403).json({ detail: "Hanya Super Admin yang dapat menghapus grup divisi resmi." });
      }
    }

    const removedMsgIds = (db.messages || [])
      .filter((m: any) => m && m.conversation_id === id)
      .map((m: any) => m.id)
      .filter(Boolean);
    db.messages = (db.messages || []).filter((m: any) => m.conversation_id !== id);

    if (isCircleOwn) {
      recordServerDeletedIds(removedMsgIds);
      if (convIdx !== -1) {
        db.conversations[convIdx].last_message_preview = "Asisten Workspace & Notifikasi Approval";
        db.conversations[convIdx].unread = 0;
        db.conversations[convIdx].reads = { ...(db.conversations[convIdx].reads || {}), [userId]: Date.now() };
      }
      saveDbToFile(true);
      broadcast({
        type: "conversation:deleted",
        id,
        deleted_message_ids: removedMsgIds,
        member_ids: mems.length ? mems : [CIRCLE_BOT_ID, userId],
        conv_type: "dm",
        is_circle_clear: true,
      });
      broadcast({ type: "conversations:changed" });
      return res.json({ success: true, id, is_circle_clear: true });
    }

    recordServerDeletedIds([id, ...removedMsgIds]);
    db.conversations = (db.conversations || []).filter((c: any) => c && c.id !== id);
    if (conv.type === "group") {
      db.groups = (db.groups || []).filter((g: any) => g && g.id !== id);
      if (conv.group_type === "department" || String(id).startsWith("group_official_")) {
        const gName = String(conv.name || "").trim().toLowerCase();
        if (gName && Array.isArray(db.workspace?.divisions)) {
          db.workspace.divisions = db.workspace.divisions.filter((d: string) => d.toLowerCase() !== gName);
          syncDivisionsToOrgUnits(db.workspace.divisions, { removeMissing: true });
        }
      }
    }

    saveDbToFile(true);
    broadcast({
      type: "conversation:deleted",
      id,
      deleted_message_ids: removedMsgIds,
      member_ids: mems,
      conv_type: conv.type || "dm",
      is_circle_clear: false,
    });
    if (conv.type === "group") {
      broadcast({ type: "group:deleted", id });
      broadcast({ type: "groups:changed" });
      broadcast({ type: "workspace:changed" });
      broadcast({ type: "org:changed", units: db.org_units });
    } else {
      broadcast({ type: "conversations:changed" });
    }
    res.json({ success: true, id, is_circle_clear: false });
  });

  app.post("/api/groups/:id/join", (req, res) => {
    const reqUser = getReqUser(req);
    const userId = reqUser?.user_id;
    if (!userId) return res.status(401).json({ detail: "Unauthorized" });

    const targets = [db.groups, db.conversations]
      .map((list) => list.find((x: any) => x.id === req.params.id))
      .filter(Boolean);
    if (targets.length === 0) {
      return res.status(404).json({ detail: "Grup tidak ditemukan." });
    }

    const primary = targets[0];
    const primaryType = primary.group_type || (String(primary.id || "").startsWith("group_official_") ? "department" : "public");
    const currentMems = Array.from(new Set((primary.member_ids || primary.members || []).filter((id: any) => Boolean(id) && id !== CIRCLE_BOT_ID)));
    if (currentMems.includes(userId)) {
      return res.json({ ...primary, member_ids: currentMems, members: currentMems, member_count: currentMems.length, is_member: true });
    }

    // Department / Division group: invitation-only (cannot arbitrarily join)
    if (primaryType === "department") {
      const pendingInvites = Array.isArray(primary.invitations) ? primary.invitations : [];
      const hasInvite = pendingInvites.some((inv: any) => inv && inv.user_id === userId && inv.status === "pending");
      if (!hasInvite) {
        return res.status(403).json({
          detail: `Grup divisi "${primary.name}" tidak dapat dimasuki sembarangan. Anda hanya dapat bergabung melalui undangan resmi.`
        });
      }

      let joinedGroup: any = null;
      [db.groups, db.conversations].forEach((list) => {
        const g = list.find((x: any) => x.id === req.params.id);
        if (g) {
          const cleanMems = Array.from(new Set([...(g.member_ids || g.members || []), userId])).filter((id: any) => Boolean(id) && id !== CIRCLE_BOT_ID);
          g.member_ids = cleanMems;
          g.members = cleanMems;
          g.member_count = cleanMems.length;
          g.manually_joined_ids = Array.from(new Set([...(g.manually_joined_ids || []), userId]));
          if (Array.isArray(g.left_member_ids)) {
            g.left_member_ids = g.left_member_ids.filter((id: any) => id !== userId);
          }
          if (Array.isArray(g.invitations)) {
            g.invitations = g.invitations.filter((inv: any) => inv?.user_id !== userId);
          }
          joinedGroup = g;
        }
      });
      if (joinedGroup && !db.conversations.some((c: any) => c.id === joinedGroup.id)) {
        db.conversations.push({ ...joinedGroup, type: "group" });
      }
      saveDbToFile(true);
      if (joinedGroup) {
        broadcast({ type: "group:updated", data: { ...joinedGroup, is_member: true, has_invitation: false } });
        broadcast({ type: "conversation:upsert", data: { ...joinedGroup, type: "group", is_member: true, has_invitation: false } });
      }
      broadcast({ type: "groups:changed" });
      return res.json(joinedGroup ? { ...joinedGroup, is_member: true, has_invitation: false } : { success: true, is_member: true });
    }

    // Private & Project groups: accept pending invitation if invited, otherwise require creator/admin approval
    if (primaryType === "private" || primaryType === "project") {
      const pendingInvites = Array.isArray(primary.invitations) ? primary.invitations : [];
      const hasInvite = pendingInvites.some((inv: any) => inv && inv.user_id === userId && inv.status === "pending");
      if (hasInvite) {
        let joinedGroup: any = null;
        [db.groups, db.conversations].forEach((list) => {
          const g = list.find((x: any) => x.id === req.params.id);
          if (g) {
            const cleanMems = Array.from(new Set([...(g.member_ids || g.members || []), userId])).filter((id: any) => Boolean(id) && id !== CIRCLE_BOT_ID);
            g.member_ids = cleanMems;
            g.members = cleanMems;
            g.member_count = cleanMems.length;
            g.manually_joined_ids = Array.from(new Set([...(g.manually_joined_ids || []), userId]));
            if (Array.isArray(g.left_member_ids)) {
              g.left_member_ids = g.left_member_ids.filter((id: any) => id !== userId);
            }
            if (Array.isArray(g.invitations)) {
              g.invitations = g.invitations.filter((inv: any) => inv?.user_id !== userId);
            }
            if (Array.isArray(g.join_requests)) {
              g.join_requests = g.join_requests.filter((r: any) => r?.user_id !== userId);
            }
            joinedGroup = g;
          }
        });
        if (joinedGroup && !db.conversations.some((c: any) => c.id === joinedGroup.id)) {
          db.conversations.push({ ...joinedGroup, type: "group" });
        }
        saveDbToFile(true);
        if (joinedGroup) {
          broadcast({ type: "group:updated", data: { ...joinedGroup, is_member: true, has_invitation: false } });
          broadcast({ type: "conversation:upsert", data: { ...joinedGroup, type: "group", is_member: true, has_invitation: false } });
        }
        broadcast({ type: "groups:changed" });
        return res.json(joinedGroup ? { ...joinedGroup, is_member: true, has_invitation: false } : { success: true, is_member: true });
      }

      const pendingEntry = {
        user_id: userId,
        name: reqUser.name || "Pengguna",
        avatar: reqUser.avatar || reqUser.picture || "",
        department: reqUser.department || "",
        job_title: reqUser.job_title || "",
        status: "pending",
        requested_at: new Date().toISOString(),
      };
      let updatedGroup: any = null;
      [db.groups, db.conversations].forEach((list) => {
        const g = list.find((x: any) => x.id === req.params.id);
        if (g) {
          g.join_requests = Array.isArray(g.join_requests) ? g.join_requests.filter((r: any) => r && r.user_id !== userId) : [];
          g.join_requests.push({ ...pendingEntry });
          updatedGroup = g;
        }
      });

      const groupAdmins = Array.from(
        new Set([primary.created_by, ...(Array.isArray(primary.admin_ids) ? primary.admin_ids : [])].filter(Boolean))
      ).filter((uid) => currentMems.includes(uid));
      const notifyTargets = groupAdmins.length > 0 ? groupAdmins : currentMems;
      const groupKindLabel = primaryType === "project" ? "Grup Proyek" : "Grup Privat";

      notifyTargets.forEach((adminUid: string) => {
        if (!adminUid || adminUid === userId) return;
        createNotification({
          user_id: adminUid,
          title: `Permintaan Gabung ${groupKindLabel} "${primary.name}"`,
          body: `${reqUser.name || "Seseorang"} meminta izin untuk bergabung ke ${groupKindLabel.toLowerCase()} "${primary.name}".`,
          type: "group_join_request",
          category: "system",
          actor_id: userId,
          group_id: primary.id,
          requester_id: userId,
          link: `/messages/${primary.id}`,
          sender: sanitizeUser(reqUser),
        });
      });

      saveDbToFile(true);
      broadcast({ type: "groups:changed" });
      if (updatedGroup) {
        broadcast({ type: "group:updated", data: updatedGroup });
      }
      return res.json({
        pending: true,
        request_status: "pending",
        has_pending_request: true,
        is_member: false,
        group: updatedGroup || primary,
        detail: `Permintaan bergabung ke "${primary.name}" telah dikirim ke admin grup untuk approval.`,
      });
    }

    // Public / non-private group: join directly without approval
    let joinedGroup: any = null;
    [db.groups, db.conversations].forEach((list) => {
      const g = list.find((x: any) => x.id === req.params.id);
      if (g) {
        const cleanMems = Array.from(new Set([...(g.member_ids || g.members || []), userId])).filter((id: any) => Boolean(id) && id !== CIRCLE_BOT_ID);
        g.member_ids = cleanMems;
        g.members = cleanMems;
        g.member_count = cleanMems.length;
        g.manually_joined_ids = Array.from(new Set([...(g.manually_joined_ids || []), userId]));
        if (Array.isArray(g.left_member_ids)) {
          g.left_member_ids = g.left_member_ids.filter((id: any) => id !== userId);
        }
        if (Array.isArray(g.join_requests)) {
          g.join_requests = g.join_requests.filter((r: any) => r?.user_id !== userId);
        }
        joinedGroup = g;
      }
    });
    if (joinedGroup && !db.conversations.some((c: any) => c.id === joinedGroup.id)) {
      db.conversations.push({ ...joinedGroup, type: "group" });
    }
    saveDbToFile(true);
    if (joinedGroup) {
      broadcast({ type: "group:updated", data: { ...joinedGroup, is_member: true } });
      broadcast({ type: "conversation:upsert", data: { ...joinedGroup, type: "group", is_member: true } });
    }
    res.json(joinedGroup ? { ...joinedGroup, is_member: true } : { success: true });
  });

  // Group Invitations (required for Division/Department groups, also usable for Private/Project groups)
  app.post("/api/groups/:id/invite", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });

    const primary = (db.groups || []).find((x: any) => x.id === req.params.id) || (db.conversations || []).find((x: any) => x.id === req.params.id);
    if (!primary) return res.status(404).json({ detail: "Grup tidak ditemukan." });
    if (!isGroupAdmin(primary, reqUser)) {
      return res.status(403).json({ detail: "Hanya Admin, Manajer divisi, atau Pembuat grup yang dapat mengirim undangan." });
    }

    const rawIds = Array.isArray(req.body?.user_ids)
      ? req.body.user_ids
      : (req.body?.user_id ? [req.body.user_id] : []);
    const currentMems = new Set((primary.member_ids || primary.members || []).filter(Boolean));
    const targetIds: string[] = Array.from(
      new Set(
        rawIds
          .filter((id: any) => Boolean(id) && id !== CIRCLE_BOT_ID && !currentMems.has(id))
          .map((id: any) => String(id))
      )
    );

    if (targetIds.length === 0) {
      return res.status(400).json({ detail: "Pilih rekan tim yang belum tergabung untuk diundang." });
    }

    const nowIso = new Date().toISOString();
    let updatedGroup: any = null;
    targetIds.forEach((targetUid: string) => {
      const targetUser = (db.users || []).find((u: any) => u.user_id === targetUid);
      if (!targetUser || targetUser.is_bot || targetUser.role === "assistant") return;

      const invEntry = {
        user_id: targetUid,
        name: targetUser.name || "Employee",
        avatar: targetUser.avatar || targetUser.picture || "",
        department: targetUser.department || "",
        job_title: targetUser.job_title || "",
        invited_by: reqUser.user_id,
        invited_by_name: reqUser.name || "Admin",
        status: "pending",
        invited_at: nowIso,
      };

      [db.groups, db.conversations].forEach((list) => {
        const g = list.find((x: any) => x.id === req.params.id);
        if (g) {
          g.invitations = Array.isArray(g.invitations) ? g.invitations.filter((inv: any) => inv?.user_id !== targetUid) : [];
          g.invitations.push({ ...invEntry });
          updatedGroup = g;
        }
      });

      createNotification({
        user_id: targetUid,
        title: `Undangan Masuk Grup "${primary.name}"`,
        body: `${reqUser.name || "Admin"} mengundang Anda untuk bergabung ke grup ${primary.group_type === "department" ? "divisi " : ""}"${primary.name}".`,
        type: "group_invitation",
        category: "groups",
        actor_id: reqUser.user_id,
        group_id: primary.id,
        requester_id: reqUser.user_id,
        link: `/groups`,
        sender: sanitizeUser(reqUser),
      });
    });

    saveDbToFile(true);
    if (updatedGroup) {
      broadcast({ type: "group:updated", data: updatedGroup });
      broadcast({ type: "conversation:upsert", data: { ...updatedGroup, type: "group" } });
    }
    broadcast({ type: "groups:changed" });
    res.json({ success: true, invited_count: targetIds.length, group: updatedGroup || primary });
  });

  app.post("/api/groups/:id/accept-invite", (req, res) => {
    const reqUser = getReqUser(req);
    const userId = reqUser?.user_id;
    if (!userId) return res.status(401).json({ detail: "Unauthorized" });

    const primary = (db.groups || []).find((x: any) => x.id === req.params.id) || (db.conversations || []).find((x: any) => x.id === req.params.id);
    if (!primary) return res.status(404).json({ detail: "Grup tidak ditemukan." });

    const currentMems = Array.from(new Set((primary.member_ids || primary.members || []).filter((id: any) => Boolean(id) && id !== CIRCLE_BOT_ID)));
    if (currentMems.includes(userId)) {
      return res.json({ ...primary, member_ids: currentMems, members: currentMems, member_count: currentMems.length, is_member: true, has_invitation: false });
    }

    const pendingInv = (Array.isArray(primary.invitations) ? primary.invitations : []).find(
      (inv: any) => inv && inv.user_id === userId && inv.status === "pending"
    );
    if (!pendingInv) {
      return res.status(403).json({ detail: "Undangan grup tidak ditemukan atau sudah kedaluwarsa." });
    }

    let joinedGroup: any = null;
    [db.groups, db.conversations].forEach((list) => {
      const g = list.find((x: any) => x.id === req.params.id);
      if (g) {
        const cleanMems = Array.from(new Set([...(g.member_ids || g.members || []), userId])).filter((id: any) => Boolean(id) && id !== CIRCLE_BOT_ID);
        g.member_ids = cleanMems;
        g.members = cleanMems;
        g.member_count = cleanMems.length;
        g.manually_joined_ids = Array.from(new Set([...(g.manually_joined_ids || []), userId]));
        if (Array.isArray(g.left_member_ids)) {
          g.left_member_ids = g.left_member_ids.filter((id: any) => id !== userId);
        }
        if (Array.isArray(g.invitations)) {
          g.invitations = g.invitations.filter((inv: any) => inv?.user_id !== userId);
        }
        joinedGroup = g;
      }
    });
    if (joinedGroup && !db.conversations.some((c: any) => c.id === joinedGroup.id)) {
      db.conversations.push({ ...joinedGroup, type: "group" });
    }

    if (pendingInv.invited_by && pendingInv.invited_by !== userId) {
      createNotification({
        user_id: pendingInv.invited_by,
        title: `Undangan Grup "${primary.name}" Diterima`,
        body: `${reqUser.name || "Rekan tim"} menerima undangan dan bergabung ke grup "${primary.name}".`,
        type: "group_invite_accepted",
        category: "groups",
        actor_id: userId,
        conversation_id: primary.id,
        link: `/messages/${primary.id}`,
      });
    }

    saveDbToFile(true);
    if (joinedGroup) {
      broadcast({ type: "group:updated", data: joinedGroup });
      broadcast({ type: "conversation:upsert", data: { ...joinedGroup, type: "group" } });
    }
    broadcast({ type: "groups:changed" });
    res.json(joinedGroup ? { ...joinedGroup, is_member: true, has_invitation: false } : { success: true, is_member: true });
  });

  app.post("/api/groups/:id/decline-invite", (req, res) => {
    const reqUser = getReqUser(req);
    const userId = reqUser?.user_id;
    if (!userId) return res.status(401).json({ detail: "Unauthorized" });

    let updatedGroup: any = null;
    [db.groups, db.conversations].forEach((list) => {
      const g = list.find((x: any) => x.id === req.params.id);
      if (g) {
        g.invitations = (Array.isArray(g.invitations) ? g.invitations : []).filter((inv: any) => inv?.user_id !== userId);
        updatedGroup = g;
      }
    });
    saveDbToFile(true);
    if (updatedGroup) {
      broadcast({ type: "group:updated", data: updatedGroup });
    }
    broadcast({ type: "groups:changed" });
    res.json({ success: true, group: updatedGroup });
  });

  app.delete("/api/groups/:id/invitations/:userId", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const primary = (db.groups || []).find((x: any) => x.id === req.params.id) || (db.conversations || []).find((x: any) => x.id === req.params.id);
    if (!primary) return res.status(404).json({ detail: "Grup tidak ditemukan." });
    if (!isGroupAdmin(primary, reqUser)) {
      return res.status(403).json({ detail: "Hanya admin grup yang dapat membatalkan undangan." });
    }
    let updatedGroup: any = null;
    [db.groups, db.conversations].forEach((list) => {
      const g = list.find((x: any) => x.id === req.params.id);
      if (g) {
        g.invitations = (Array.isArray(g.invitations) ? g.invitations : []).filter((inv: any) => inv?.user_id !== req.params.userId);
        updatedGroup = g;
      }
    });
    saveDbToFile(true);
    if (updatedGroup) {
      broadcast({ type: "group:updated", data: updatedGroup });
    }
    broadcast({ type: "groups:changed" });
    res.json({ success: true, group: updatedGroup });
  });

  app.post("/api/groups/:id/join-requests/:userId/approve", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });

    const targetUid = req.params.userId;
    const primary = (db.groups || []).find((x: any) => x.id === req.params.id) || (db.conversations || []).find((x: any) => x.id === req.params.id);
    if (!primary) return res.status(404).json({ detail: "Grup tidak ditemukan." });
    if (!isGroupAdmin(primary, reqUser)) {
      return res.status(403).json({ detail: "Hanya pembuat atau admin grup yang dapat meng-approve permintaan bergabung." });
    }

    let updatedGroup: any = null;
    [db.groups, db.conversations].forEach((list) => {
      const g = list.find((x: any) => x.id === req.params.id);
      if (g) {
        g.join_requests = (Array.isArray(g.join_requests) ? g.join_requests : []).filter((r: any) => r?.user_id !== targetUid);
        const cleanMems = Array.from(new Set([...(g.member_ids || g.members || []), targetUid])).filter((id: any) => Boolean(id) && id !== CIRCLE_BOT_ID);
        g.member_ids = cleanMems;
        g.members = cleanMems;
        g.member_count = cleanMems.length;
        g.manually_joined_ids = Array.from(new Set([...(g.manually_joined_ids || []), targetUid]));
        if (Array.isArray(g.left_member_ids)) {
          g.left_member_ids = g.left_member_ids.filter((id: any) => id !== targetUid);
        }
        updatedGroup = g;
      }
    });
    if (updatedGroup && !db.conversations.some((c: any) => c.id === updatedGroup.id)) {
      db.conversations.push({ ...updatedGroup, type: "group" });
    }

    createNotification({
      user_id: targetUid,
      title: `Approved Masuk Grup "${primary.name}"`,
      body: `${reqUser.name || "Admin Grup"} meng-approve permintaan Anda untuk bergabung ke "${primary.name}".`,
      type: "group_join_approved",
      category: "system",
      actor_id: reqUser.user_id,
      conversation_id: primary.id,
      link: `/messages/${primary.id}`,
    });

    saveDbToFile(true);
    if (updatedGroup) {
      broadcast({ type: "group:updated", data: updatedGroup });
      broadcast({ type: "conversation:upsert", data: { ...updatedGroup, type: "group" } });
    }
    broadcast({ type: "groups:changed" });
    res.json({ success: true, group: updatedGroup });
  });

  app.post("/api/groups/:id/join-requests/:userId/reject", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });

    const targetUid = req.params.userId;
    const primary = (db.groups || []).find((x: any) => x.id === req.params.id) || (db.conversations || []).find((x: any) => x.id === req.params.id);
    if (!primary) return res.status(404).json({ detail: "Grup tidak ditemukan." });
    if (!isGroupAdmin(primary, reqUser)) {
      return res.status(403).json({ detail: "Hanya pembuat atau admin grup yang dapat menolak permintaan bergabung." });
    }

    let updatedGroup: any = null;
    [db.groups, db.conversations].forEach((list) => {
      const g = list.find((x: any) => x.id === req.params.id);
      if (g) {
        g.join_requests = (Array.isArray(g.join_requests) ? g.join_requests : []).filter((r: any) => r?.user_id !== targetUid);
        updatedGroup = g;
      }
    });

    createNotification({
      user_id: targetUid,
      title: `Permintaan Masuk "${primary.name}" Ditolak`,
      body: `Permintaan Anda untuk bergabung ke grup privat "${primary.name}" tidak di-approve.`,
      type: "group_join_rejected",
      category: "system",
      actor_id: reqUser.user_id,
      link: `/groups`,
    });

    saveDbToFile(true);
    if (updatedGroup) {
      broadcast({ type: "group:updated", data: updatedGroup });
    }
    broadcast({ type: "groups:changed" });
    res.json({ success: true, group: updatedGroup });
  });

  app.post("/api/groups/:id/members", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const primary = (db.groups || []).find((x: any) => x.id === req.params.id) || (db.conversations || []).find((x: any) => x.id === req.params.id);
    if (!primary) return res.status(404).json({ detail: "Grup tidak ditemukan." });
    if (!isGroupAdmin(primary, reqUser)) {
      return res.status(403).json({ detail: "Hanya pembuat atau Co-Admin grup yang dapat mengelola anggota dan Co-Admin." });
    }

    const isDeptGroup = primary.group_type === "department" || String(primary.id || "").startsWith("group_official_");
    if (req.body.add && isDeptGroup) {
      return res.status(403).json({ detail: "Untuk grup divisi, rekan tim harus diundang terlebih dahulu melalui undangan resmi." });
    }

    const creatorId = primary.created_by;
    let updatedGroup: any = null;
    [db.groups, db.conversations].forEach((list) => {
      const g = list.find((x: any) => x.id === req.params.id);
      if (g) {
        g.member_ids = (g.member_ids || []).filter((id: string) => id !== CIRCLE_BOT_ID);
        if (req.body.add) {
          const validAdd = (Array.isArray(req.body.add) ? req.body.add : []).filter((id: string) => id !== CIRCLE_BOT_ID);
          g.member_ids = Array.from(new Set([...g.member_ids, ...validAdd]));
          g.manually_joined_ids = Array.from(new Set([...(g.manually_joined_ids || []), ...validAdd]));
          if (Array.isArray(g.left_member_ids)) {
            g.left_member_ids = g.left_member_ids.filter((x: any) => !validAdd.includes(x));
          }
          if (Array.isArray(g.join_requests)) {
            g.join_requests = g.join_requests.filter((r: any) => !validAdd.includes(r?.user_id));
          }
        }
        if (req.body.remove) {
          const removeList = (Array.isArray(req.body.remove) ? req.body.remove : []).filter((id: string) => id !== creatorId);
          g.member_ids = g.member_ids.filter((x: any) => !removeList.includes(x));
          if (Array.isArray(g.manually_joined_ids)) {
            g.manually_joined_ids = g.manually_joined_ids.filter((x: any) => !removeList.includes(x));
          }
          g.left_member_ids = Array.from(new Set([...(Array.isArray(g.left_member_ids) ? g.left_member_ids : []), ...removeList]));
          if (Array.isArray(g.admin_ids)) {
            g.admin_ids = g.admin_ids.filter((x: any) => !removeList.includes(x) || x === creatorId);
          }
        }
        g.members = g.member_ids;
        g.member_count = g.member_ids.length;
        if (req.body.admin_id && req.body.admin_id !== CIRCLE_BOT_ID) {
          g.admin_ids = Array.isArray(g.admin_ids) ? g.admin_ids : (creatorId ? [creatorId] : []);
          if (req.body.make_admin) {
            if (!g.admin_ids.includes(req.body.admin_id)) g.admin_ids.push(req.body.admin_id);
          } else if (req.body.admin_id !== creatorId) {
            g.admin_ids = g.admin_ids.filter((x: any) => x !== req.body.admin_id);
          }
          if (creatorId && !g.admin_ids.includes(creatorId)) g.admin_ids.unshift(creatorId);
        }
        updatedGroup = g;
      }
    });
    saveDbToFile(true);
    if (updatedGroup) {
      broadcast({ type: "group:updated", data: updatedGroup });
      broadcast({ type: "conversation:upsert", data: { ...updatedGroup, type: "group" } });
    }
    broadcast({ type: "groups:changed" });
    res.json(updatedGroup || { success: true });
  });

  app.post("/api/groups/:id/leave", (req, res) => {
    const reqUser = getReqUser(req);
    const userId = reqUser?.user_id;
    if (!userId) return res.status(401).json({ detail: "Unauthorized" });

    let leftGroup: any = null;
    [db.groups, db.conversations].forEach((list) => {
      const g = (list || []).find((x: any) => x.id === req.params.id);
      if (g) {
        const rawMems = Array.isArray(g.member_ids) ? g.member_ids : (Array.isArray(g.members) ? g.members : []);
        g.member_ids = rawMems.filter((x: any) => x && x !== userId && x !== CIRCLE_BOT_ID);
        g.members = g.member_ids;
        g.member_count = g.member_ids.length;
        if (Array.isArray(g.manually_joined_ids)) {
          g.manually_joined_ids = g.manually_joined_ids.filter((x: any) => x !== userId);
        }
        if (Array.isArray(g.admin_ids) && g.created_by !== userId) {
          g.admin_ids = g.admin_ids.filter((x: any) => x !== userId);
        }
        if (Array.isArray(g.join_requests)) {
          g.join_requests = g.join_requests.filter((r: any) => r?.user_id !== userId);
        }
        g.left_member_ids = Array.from(new Set([...(Array.isArray(g.left_member_ids) ? g.left_member_ids : []), userId]));
        leftGroup = g;
      }
    });

    if (!leftGroup) {
      return res.status(404).json({ detail: "Grup tidak ditemukan." });
    }

    saveDbToFile(true);
    broadcast({ type: "group:updated", data: { ...leftGroup, left_user_id: userId }, left_user_id: userId });
    broadcast({ type: "conversations:changed" });
    broadcast({ type: "groups:changed" });
    res.json({ success: true, id: req.params.id, left_user_id: userId });
  });

  app.patch("/api/groups/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const primary = (db.groups || []).find((x: any) => x.id === req.params.id) || (db.conversations || []).find((x: any) => x.id === req.params.id);
    if (!primary) return res.status(404).json({ detail: "Grup tidak ditemukan." });
    if (!isGroupAdmin(primary, reqUser)) {
      return res.status(403).json({ detail: "Hanya pembuat atau admin grup yang dapat mengubah pengaturan grup." });
    }

    const isExistingDept = primary.group_type === "department" || String(primary.id || "").startsWith("group_official_");
    const rawPatch = req.body && typeof req.body === "object" ? req.body : {};
    if (!isExistingDept && String(rawPatch.group_type || "").trim().toLowerCase() === "department") {
      return res.status(403).json({ detail: "Tipe grup tidak dapat diubah menjadi Divisi." });
    }

    const safePatch: Record<string, any> = {};
    if (typeof rawPatch.name === "string" && rawPatch.name.trim()) {
      safePatch.name = rawPatch.name.trim().slice(0, 120);
    }
    if (typeof rawPatch.description === "string") {
      safePatch.description = rawPatch.description.trim().slice(0, 1000);
    }
    if (typeof rawPatch.location === "string") {
      safePatch.location = rawPatch.location.trim().slice(0, 120);
    }
    if (typeof rawPatch.image === "string") {
      safePatch.image = rawPatch.image.trim();
    }
    if (typeof rawPatch.archived === "boolean") {
      safePatch.archived = rawPatch.archived;
    }
    if (isExistingDept) {
      safePatch.group_type = "department";
    } else if (typeof rawPatch.group_type === "string") {
      const normalizedType = rawPatch.group_type.trim().toLowerCase();
      if (["public", "private", "project"].includes(normalizedType)) {
        safePatch.group_type = normalizedType;
      }
    }

    const creatorId = primary.created_by;
    const requestedAdmins = Array.isArray(rawPatch.deputy_admin_ids)
      ? rawPatch.deputy_admin_ids
      : Array.isArray(rawPatch.admin_ids)
      ? rawPatch.admin_ids
      : null;

    let updated: any = null;
    [db.groups, db.conversations].forEach((list) => {
      const g = list.find((x: any) => x.id === req.params.id);
      if (g) {
        Object.assign(g, safePatch);
        g.is_verified = Boolean(g.group_type === "department" || String(g.id || "").startsWith("group_official_"));
        if (requestedAdmins) {
          const nextAdmins = Array.from(
            new Set([creatorId, ...requestedAdmins].filter((id: any) => typeof id === "string" && id.trim() && id !== CIRCLE_BOT_ID))
          );
          g.admin_ids = nextAdmins;
          g.member_ids = Array.from(new Set([...(g.member_ids || []), ...nextAdmins]));
          g.members = g.member_ids;
          g.member_count = g.member_ids.length;
        }
        delete g.deputy_admin_ids;
        updated = g;
      }
    });
    saveDbToFile(true);
    if (updated) {
      broadcast({ type: "group:updated", data: updated });
      broadcast({ type: "conversation:upsert", data: { ...updated, type: "group" } });
    }
    broadcast({ type: "groups:changed" });
    res.json(updated || { success: true });
  });

  app.delete("/api/groups/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const targetGroup = (db.groups || []).find((x: any) => x.id === req.params.id) || (db.conversations || []).find((x: any) => x.id === req.params.id);
    if (targetGroup) {
      const isOfficialDept = String(targetGroup.id || "").startsWith("group_official_") || Boolean(targetGroup.is_verified);
      if (isOfficialDept && !["super_admin", "workspace_admin"].includes(reqUser?.role)) {
        return res.status(403).json({ detail: "Hanya Super Admin yang dapat menghapus grup divisi resmi." });
      }
      if (!isGroupAdmin(targetGroup, reqUser)) {
        return res.status(403).json({ detail: "Hanya pembuat atau admin grup yang dapat menghapus grup." });
      }
    }
    const removedGroupMsgs = (db.messages || [])
      .filter((m: any) => m && m.conversation_id === req.params.id)
      .map((m: any) => m.id)
      .filter(Boolean);
    db.messages = (db.messages || []).filter((m: any) => m.conversation_id !== req.params.id);
    db.groups = (db.groups || []).filter((x: any) => x.id !== req.params.id);
    db.conversations = (db.conversations || []).filter((x: any) => x.id !== req.params.id);
    recordServerDeletedIds([req.params.id, ...removedGroupMsgs]);

    if (targetGroup && (targetGroup.group_type === "department" || String(targetGroup.id || "").startsWith("group_official_"))) {
      const gName = String(targetGroup.name || "").trim().toLowerCase();
      if (gName && Array.isArray(db.workspace.divisions)) {
        db.workspace.divisions = db.workspace.divisions.filter((d: string) => d.toLowerCase() !== gName);
        syncDivisionsToOrgUnits(db.workspace.divisions, { removeMissing: true });
      }
    }

    saveDbToFile(true);
    broadcast({ type: "group:deleted", id: req.params.id, deleted_message_ids: removedGroupMsgs });
    broadcast({ type: "groups:changed" });
    broadcast({ type: "workspace:changed" });
    broadcast({ type: "org:changed", units: db.org_units });
    res.json({ success: true });
  });

  const DEFAULT_PACKS = [
    { id: "pk_work", name: "Kerja & Memes", category: "Kerja & Memes", workspace_id: "global" },
    { id: "pk_reactions", name: "Reactions & Memoji", category: "Reactions", workspace_id: "global" },
    { id: "pk_creative", name: "Design & Creative", category: "Design", workspace_id: "global" },
    { id: "pk_dev", name: "Tech & Engineering", category: "Dev", workspace_id: "global" },
    { id: "pk_custom", name: "Custom Stickers", category: "Custom", workspace_id: "user" }
  ];

  const DEFAULT_STICKERS = [
    // Kerja & Memes (Office & Indonesian Memes)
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

    // Reactions & Memoji
    { id: "stk_r1", pack_id: "pk_reactions", name: "GREAT JOB", emoji: "🎉", bg: "#FEF3C7", category: "Reactions" },
    { id: "stk_r2", pack_id: "pk_reactions", name: "BRAVO", emoji: "👏", bg: "#DCFCE7", category: "Reactions" },
    { id: "stk_r3", pack_id: "pk_reactions", name: "LOVE IT", emoji: "❤️", bg: "#FCE7F3", category: "Reactions" },
    { id: "stk_r4", pack_id: "pk_reactions", name: "BRILLIANT", emoji: "💡", bg: "#FEF3C7", category: "Reactions" },
    { id: "stk_r5", pack_id: "pk_reactions", name: "SUPER!", emoji: "⭐", bg: "#FFEDD5", category: "Reactions" },
    { id: "stk_r6", pack_id: "pk_reactions", name: "MIND BLOWN", emoji: "🤯", bg: "#E0E7FF", category: "Reactions" },
    { id: "stk_r7", pack_id: "pk_reactions", name: "FIGHTING!", emoji: "💪", bg: "#DCFCE7", category: "Reactions" },
    { id: "stk_r8", pack_id: "pk_reactions", name: "TARGET!", emoji: "🎯", bg: "#FEE2E2", category: "Reactions" },

    // Design & Creative
    { id: "stk_c1", pack_id: "pk_creative", name: "PIXEL PERFECT", emoji: "📐", bg: "#E0F2FE", category: "Design" },
    { id: "stk_c2", pack_id: "pk_creative", name: "DRAFT READY", emoji: "🎨", bg: "#F3E8FF", category: "Design" },
    { id: "stk_c3", pack_id: "pk_creative", name: "ASSET LOADED", emoji: "📸", bg: "#DCFCE7", category: "Design" },
    { id: "stk_c4", pack_id: "pk_creative", name: "MAGIC VIBES", emoji: "✨", bg: "#FEF3C7", category: "Design" },
    { id: "stk_c5", pack_id: "pk_creative", name: "STORYBOARD", emoji: "🎬", bg: "#FFEDD5", category: "Design" },
    { id: "stk_c6", pack_id: "pk_creative", name: "FEEDBACK?", emoji: "💬", bg: "#E0E7FF", category: "Design" },

    // Tech & Engineering
    { id: "stk_d1", pack_id: "pk_dev", name: "SHIP IT!", emoji: "🚢", bg: "#E0F2FE", category: "Dev" },
    { id: "stk_d2", pack_id: "pk_dev", name: "NO BUG", emoji: "🐛", bg: "#DCFCE7", category: "Dev" },
    { id: "stk_d3", pack_id: "pk_dev", name: "PASSING QA", emoji: "🧪", bg: "#F3E8FF", category: "Dev" },
    { id: "stk_d4", pack_id: "pk_dev", name: "BUILD OK", emoji: "🟢", bg: "#DCFCE7", category: "Dev" },
    { id: "stk_d5", pack_id: "pk_dev", name: "MERGE PR", emoji: "🔀", bg: "#E0E7FF", category: "Dev" },
    { id: "stk_d6", pack_id: "pk_dev", name: "DEPLOYED!", emoji: "🚀", bg: "#FEF3C7", category: "Dev" }
  ];

  // Initialize DB sticker arrays and normalize any legacy "Kustom" category to "Custom"
  if (!Array.isArray(db.sticker_packs) || db.sticker_packs.length === 0) {
    db.sticker_packs = [...DEFAULT_PACKS];
  } else {
    DEFAULT_PACKS.forEach((dp) => {
      if (!db.sticker_packs.some((p: any) => p?.id === dp.id || p?.category === dp.category)) {
        db.sticker_packs.push(dp);
      }
    });
  }
  if (!Array.isArray(db.stickers) || db.stickers.length === 0) {
    db.stickers = [...DEFAULT_STICKERS];
  } else {
    db.stickers.forEach((s: any) => {
      if (s && (s.category === "Kustom" || s.category === "custom")) {
        s.category = "Custom";
        if (!s.pack_id) s.pack_id = "pk_custom";
      }
    });
  }

  app.get("/api/stickers", (req, res) => {
    const packs = db.sticker_packs && db.sticker_packs.length ? db.sticker_packs : DEFAULT_PACKS;
    const stickers = db.stickers && db.stickers.length ? db.stickers : DEFAULT_STICKERS;
    res.json({
      recent: db.recent_stickers || [],
      frequent: [],
      packs,
      stickers
    });
  });

  app.get("/api/sticker-packs", (req, res) => {
    res.json(db.sticker_packs || DEFAULT_PACKS);
  });

  app.post("/api/stickers", (req, res) => {
    const { name, emoji, bg, file_id, category, pack_id } = req.body || {};
    const rawCat = String(category || "").trim();
    const resolvedCategory = (!rawCat || rawCat.toLowerCase() === "kustom" || rawCat.toLowerCase() === "custom") ? "Custom" : rawCat;
    const reqUser = getReqUser(req);
    const newSticker = {
      id: `stk_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      pack_id: pack_id || (resolvedCategory === "Custom" ? "pk_custom" : "pk_work"),
      name: name || "Custom Sticker",
      emoji: emoji || "✨",
      bg: bg || "#E0F2FE",
      file_id: file_id || null,
      category: resolvedCategory,
      created_by: reqUser?.user_id || null,
      created_at: new Date().toISOString()
    };
    db.stickers = db.stickers || [];
    db.stickers.unshift(newSticker);
    if (!Array.isArray(db.sticker_packs)) db.sticker_packs = [...DEFAULT_PACKS];
    if (!db.sticker_packs.some((p: any) => p.id === newSticker.pack_id || p.category === resolvedCategory)) {
      db.sticker_packs.push({ id: newSticker.pack_id, name: resolvedCategory, category: resolvedCategory, workspace_id: "user" });
    }
    saveDbToFile(true);
    broadcast({ type: "stickers:changed", sticker: newSticker });
    res.json(newSticker);
  });

  app.delete("/api/stickers/:id", (req, res) => {
    db.stickers = (db.stickers || []).filter((s: any) => s.id !== req.params.id);
    recordServerDeletedIds([req.params.id]);
    saveDbToFile(true);
    broadcast({ type: "stickers:changed", id: req.params.id });
    res.json({ success: true });
  });

  app.post("/api/sticker-packs", (req, res) => {
    const newPack = {
      id: `pk_${Date.now()}`,
      name: req.body.name || "Sticker Pack",
      category: req.body.category || req.body.name || "Custom",
      workspace_id: "user"
    };
    db.sticker_packs = db.sticker_packs || [];
    db.sticker_packs.push(newPack);
    saveDbToFile(true);
    broadcast({ type: "stickers:changed", pack: newPack });
    res.json(newPack);
  });

  function formatPollForUser(poll: any, uid: string) {
    if (!poll) return null;
    const options = Array.isArray(poll.options)
      ? poll.options.map((o: any, idx: number) =>
          typeof o === "string" ? { id: `opt_${idx + 1}`, text: o } : o
        )
      : [];
    const votesByUser: Record<string, string[]> = poll.votes_by_user || {};
    const counts: Record<string, number> = {};
    const voters: Record<string, string[]> = {};
    options.forEach((o: any) => {
      counts[o.id] = 0;
      voters[o.id] = [];
    });
    let totalVotes = 0;
    Object.entries(votesByUser).forEach(([voterId, chosenIds]) => {
      if (Array.isArray(chosenIds)) {
        chosenIds.forEach((oid) => {
          if (counts[oid] !== undefined) {
            counts[oid] += 1;
            voters[oid].push(voterId);
            totalVotes += 1;
          }
        });
      }
    });
    return {
      ...poll,
      status: poll.status || "open",
      options,
      counts,
      voters,
      my_vote: votesByUser[uid] || [],
      total_votes: totalVotes
    };
  }

  app.get("/api/polls/:id", (req, res) => {
    db.polls = db.polls || [];
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const uid = reqUser.user_id;
    const found = db.polls.find((p: any) => p.id === req.params.id);
    if (!found) {
      return res.status(404).json({ detail: "Poll tidak ditemukan" });
    }
    res.json(formatPollForUser(found, uid));
  });

  app.post("/api/polls/:id/vote", (req, res) => {
    db.polls = db.polls || [];
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const uid = reqUser.user_id;
    const found = db.polls.find((p: any) => p.id === req.params.id);
    if (!found) return res.status(404).json({ detail: "Poll tidak ditemukan" });
    found.votes_by_user = found.votes_by_user || {};
    const optionIds = Array.isArray(req.body?.option_ids) ? req.body.option_ids : [];
    found.votes_by_user[uid] = optionIds;
    const formatted = formatPollForUser(found, uid);
    (db.messages || []).forEach((m: any) => {
      if (m.poll_id === found.id || m.poll?.id === found.id) {
        m.poll = formatted;
        m.type = "poll";
      }
    });
    (db.posts || []).forEach((p: any) => {
      if (p.poll_id === found.id || p.poll?.id === found.id) {
        p.poll = formatted;
      }
    });
    saveDbToFile();
    broadcast({ type: "poll:update", data: { poll_id: found.id, poll: formatted } });
    res.json(formatted);
  });

  app.post("/api/conversations/:id/polls", (req, res) => {
    db.polls = db.polls || [];
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const uid = reqUser.user_id;
    const body = req.body || {};
    const rawOpts = Array.isArray(body.options) ? body.options.filter((x: any) => String(x || "").trim()) : [];
    let conv = db.conversations.find((c: any) => c.id === req.params.id);
    if (!conv) {
      const grp = (db.groups || []).find((g: any) => g.id === req.params.id);
      if (grp) {
        conv = { ...grp, type: "group" };
        db.conversations.push(conv);
      }
    }
    if (!conv) return res.status(404).json({ detail: "Percakapan tidak ditemukan" });
    const mems = Array.isArray(conv?.member_ids) ? conv.member_ids : (Array.isArray(conv?.members) ? conv.members : []);
    const isAdmin = ["super_admin", "workspace_admin"].includes(reqUser.role);
    if (!isAdmin && mems.length > 0 && !mems.includes(uid)) {
      return res.status(403).json({ detail: "Anda bukan anggota percakapan ini." });
    }
    const newPoll = {
      id: `poll_${Date.now()}`,
      conversation_id: req.params.id,
      question: String(body.question || "Polling").trim(),
      multiple: !!body.multiple,
      anonymous: !!body.anonymous,
      allow_change: body.allow_change !== false,
      expires_at: body.expires_at || null,
      status: "open",
      options: (rawOpts.length > 0 ? rawOpts : ["Ya", "Tidak"]).map((opt: any, idx: number) =>
        typeof opt === "string" ? { id: `opt_${idx + 1}`, text: opt } : opt
      ),
      votes_by_user: {},
      created_by: uid,
      created_at: new Date().toISOString()
    };
    db.polls.push(newPoll);
    const formatted = formatPollForUser(newPoll, uid);
    const targetMems = mems.length > 0 ? mems : [uid];
    const msg = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      conversation_id: req.params.id,
      sender_id: uid,
      user_id: uid,
      type: "poll",
      text: `📊 Polling: ${newPoll.question}`,
      poll_id: newPoll.id,
      poll: formatted,
      reactions: {},
      created_at: new Date().toISOString()
    };
    db.messages.push(msg);
    conv.last_message_preview = msg.text;
    conv.last_message_at = msg.created_at;
    conv.reads = conv.reads || {};
    conv.reads[uid] = Date.now();
    saveDbToFile();
    broadcast({ type: "message:new", data: { ...msg, member_ids: targetMems } });
    res.json({ ...formatted, poll: formatted, message: msg });
  });

  app.post("/api/tasks/:id/share", (req, res) => {
    const actor = getReqUser(req);
    if (!actor?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const task = db.tasks.find((t: any) => t.id === req.params.id);
    if (!task) return res.status(404).json({ detail: "Task not found" });
    if (!isTaskAccessible(task, actor)) return res.status(403).json({ detail: "Anda tidak memiliki akses ke tugas ini." });
    const { conversation_id } = req.body;
    const actorId = actor.user_id;
    const actorName = actor.name || "User";
    
    enforceTaskSaklekDone(task);
    const existingApproved = getTaskApprovedList(task);
    // Preserve Done if 2 approvals already collected; otherwise transition to In Review for 2-person approval
    if (existingApproved.length >= 2) {
      task.status = "done";
      task.progress = 100;
      task.completed_at = task.completed_at || new Date().toISOString();
      task.deadline_compliance = task.deadline
        ? (new Date(task.completed_at) > new Date(task.deadline) ? "Overdue" : "On time")
        : "On time";
    } else {
      task.status = "in_review";
      task.deadline_compliance = task.deadline && new Date() > new Date(task.deadline) ? "Overdue" : "In Progress";
    }
    task.approvals = {
      needed: 2,
      approved_by: existingApproved,
      status: existingApproved.length >= 2 ? "approved" : existingApproved.length === 1 ? "partial" : "pending",
      revised_by: task.approvals?.revised_by || null,
      revision_note: task.approvals?.revision_note || ""
    };
    task.approval = task.approvals;
    task.updated_at = new Date().toISOString();

    if (conversation_id) {
      const msg = {
        id: `msg_${Date.now()}`,
        conversation_id,
        sender_id: actorId,
        user_id: actorId,
        text: `${task.title} (${task.number_str})`,
        type: "approval_card",
        task_id: task.id,
        task: slimEmbeddedTaskSnapshot(task),
        approvals: { ...task.approvals },
        created_at: new Date().toISOString()
      };
      db.messages.push(msg);
      broadcast({ type: "message:new", data: msg });
    }

    const shareAct = {
      id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      actor_id: actorId,
      action:
        task.status === "done"
          ? `mengirimkan preview tugas yang sudah Done (2/2 Approved) ke grup`
          : `mengirimkan preview tugas ke grup untuk review & approval (status: In Review)`,
      task_id: task.id,
      task_title: task.title,
      created_at: new Date().toISOString()
    };
    task.activity = Array.isArray(task.activity) ? task.activity : [];
    task.activity.unshift(shareAct);
    db.activity.unshift(shareAct);

    db.audit_logs.unshift({
      id: `log_${Date.now()}`,
      actor_id: actorId,
      actor_name: actorName,
      action: `mengirimkan tugas ${task.number_str} - "${task.title}" ke grup untuk approval`,
      created_at: new Date().toISOString()
    });

    saveDbToFile();
    broadcast({ type: "tasks:changed", task });
    res.json({ success: true, task });
  });

  // Approval endpoint: Requires 2 distinct approvals to reach 100% and move to done
  app.post("/api/tasks/:id/approval", (req, res) => {
    const actor = getReqUser(req);
    if (!actor?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const task = db.tasks.find((t: any) => t.id === req.params.id);
    if (!task) return res.status(404).json({ detail: "Task not found" });
    if (!isTaskAccessible(task, actor)) return res.status(403).json({ detail: "Anda tidak memiliki akses ke tugas ini." });
    const { decision, note } = req.body;
    const userId = actor.user_id;
    const actorName = actor.name || "User";

    enforceTaskSaklekDone(task);
    const prevApproved = getTaskApprovedList(task);

    task.approvals = {
      needed: 2,
      approved_by: [...prevApproved],
      status: task.approvals?.status || task.approval?.status || "pending",
      revised_by: task.approvals?.revised_by || null,
      revision_note: task.approvals?.revision_note || ""
    };

    task.activity = Array.isArray(task.activity) ? task.activity : [];

    if (decision === "approve") {
      if (!task.approvals.approved_by.includes(userId)) {
        task.approvals.approved_by.push(userId);
      }
      const count = task.approvals.approved_by.length;

      if (count >= 2) {
        const nowIso = new Date().toISOString();
        const wasAlreadyDone = task.status === "done";
        task.status = "done";
        if (!wasAlreadyDone || !task.completed_at) {
          task.completed_at = nowIso;
        }
        if (!wasAlreadyDone || !task.completed_by) {
          task.completed_by = userId;
        }
        task.progress = 100;
        task.approvals.status = "approved";
        task.deadline_compliance = task.deadline
          ? (new Date(task.completed_at) > new Date(task.deadline) ? "Overdue" : "On time")
          : "On time";
        if (Array.isArray(task.checkpoints) && task.checkpoints.length > 0) {
          task.checkpoints = task.checkpoints.map((cp: any) =>
            cp && !cp.done
              ? { ...cp, done: true, done_at: cp.done_at || nowIso, done_by: userId }
              : cp
          );
        }

        const finalAct = {
          id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          actor_id: userId,
          action: count === 2
            ? `memberikan approval (2/2) untuk tugas. Tugas otomatis selesai (Done)!`
            : `memberikan approval tambahan (${count} orang) untuk tugas.`,
          task_id: task.id,
          task_title: task.title,
          created_at: nowIso
        };
        task.activity.unshift(finalAct);
        db.activity.unshift(finalAct);

        db.audit_logs.unshift({
          id: `log_${Date.now()}`,
          actor_id: userId,
          actor_name: actorName,
          action: count === 2
            ? `meng-approve (2/2) tugas ${task.number_str} (status otomatis Done)`
            : `meng-approve tambahan (${count} orang) tugas ${task.number_str}`,
          created_at: nowIso
        });

        if (!wasAlreadyDone) {
          syncSalesDealOnTaskStatusChange(db, task, actor, true, broadcast);
        }
      } else {
        task.approvals.status = "partial";
        if (!Array.isArray(task.checkpoints) || task.checkpoints.length === 0) {
          task.progress = Math.max(Number(task.progress) || 0, 50);
        }
        const partAct = {
          id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          actor_id: userId,
          action: `meng-approve tugas (1/2 approval terkumpul - 50%)`,
          task_id: task.id,
          task_title: task.title,
          created_at: new Date().toISOString()
        };
        task.activity.unshift(partAct);
        db.activity.unshift(partAct);
      }
    } else if (decision === "revise") {
      if (prevApproved.length >= 2) {
        return res.status(409).json({
          detail: "Tugas ini sudah mencapai 2/2 Approval (100%) dan terkunci saklek di Done."
        });
      }
      const reviseNowIso = new Date().toISOString();
      task.status = "in_progress";
      task.completed_at = null;
      task.completed_by = null;
      task.deadline_compliance = task.deadline && new Date() > new Date(task.deadline) ? "Overdue" : "In Progress";
      task.approvals.approved_by = [];
      task.approvals.status = "revised";
      task.approvals.revised_by = userId;
      task.approvals.revised_at = reviseNowIso;
      task.approvals.revision_note = note ? String(note) : "";
      if (!Array.isArray(task.checkpoints) || task.checkpoints.length === 0) {
        task.progress = 0;
      }

      const revAct = {
        id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        actor_id: userId,
        action: `meminta revisi pada tugas (status kembali In Progress)`,
        detail: note ? `Catatan revisi: "${note}"` : `Diskusi revisi dilanjutkan melalui chat`,
        task_id: task.id,
        task_title: task.title,
        created_at: new Date().toISOString()
      };
      task.activity.unshift(revAct);
      db.activity.unshift(revAct);

      db.audit_logs.unshift({
        id: `log_${Date.now()}`,
        actor_id: userId,
        actor_name: actorName,
        action: `meminta revisi tugas ${task.number_str}${note ? `: "${note}"` : ""}`,
        created_at: new Date().toISOString()
      });
    }

    task.approval = task.approvals;
    task.updated_at = new Date().toISOString();

    // Sync any message cards in db.messages
    db.messages.forEach((m: any) => {
      if (m.task_id === task.id && m.type === "approval_card") {
        m.task = slimEmbeddedTaskSnapshot(task);
        m.approvals = { ...task.approvals };
        broadcast({ type: "message:update", data: m });
      }
    });

    saveDbToFile();
    broadcast({ type: "tasks:changed", task });
    res.json({ ...task, success: true, task, approvals: task.approvals, approval: task.approvals });
  });

  // Task Automations CRUD & Run
  app.get("/api/task-automations", (req, res) => {
    const actor = getReqUser(req);
    if (!actor?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    res.json(db.task_automations || []);
  });

  app.post("/api/task-automations", (req, res) => {
    const actor = getReqUser(req);
    if (!actor?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    if (!["super_admin", "workspace_admin", "department_manager", "project_manager"].includes(actor.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Manajer yang dapat mengelola otomatisasi tugas." });
    }
    const {
      name,
      day,
      schedule_day,
      time,
      schedule_time,
      brand_label_id,
      brand_name,
      brand,
      prefix,
      count,
      board_id,
      assignee_id,
      priority,
      checkpoints
    } = req.body || {};
    const resolvedBrand = String(brand || brand_name || "ASLI RI").trim();
    const matchedLabel = (db.labels || []).find(
      (l: any) =>
        (brand_label_id && l.id === brand_label_id) ||
        String(l.name || "").trim().toLowerCase() === resolvedBrand.toLowerCase()
    );
    const resolvedLabelId = brand_label_id || matchedLabel?.id || db.labels?.[0]?.id || "lbl_asliri";
    const resolvedDay = schedule_day || day || "monday";
    const resolvedTime = schedule_time || time || "09:00";
    const resolvedBoardId =
      (board_id && board_id !== "brd_1" ? board_id : null) ||
      db.boards?.[0]?.id ||
      "brd_div_marketing";
    const resolvedPrefix = String(prefix || "Regular").trim() || "Regular";
    const normalizedCheckpoints = Array.isArray(checkpoints)
      ? checkpoints
          .map((c: any) => (typeof c === "string" ? c.trim() : String(c?.title || "").trim()))
          .filter(Boolean)
      : [];

    const rule = {
      id: req.body.id || `auto_${Date.now()}`,
      name: name || `${resolvedBrand} ${resolvedPrefix}`,
      day: resolvedDay,
      schedule_day: resolvedDay,
      time: resolvedTime,
      schedule_time: resolvedTime,
      brand_label_id: resolvedLabelId,
      brand: resolvedBrand,
      brand_name: resolvedBrand,
      prefix: resolvedPrefix,
      count: Math.max(1, Number(count) || 3),
      board_id: resolvedBoardId,
      assignee_id: assignee_id || actor.user_id,
      priority: priority || "medium",
      checkpoints: normalizedCheckpoints,
      active: req.body.active !== false,
      created_at: new Date().toISOString()
    };
    db.task_automations = (db.task_automations || []).filter((a: any) => a.id !== rule.id);
    db.task_automations.push(rule);
    saveDbToFile();
    res.json(rule);
  });

  app.delete("/api/task-automations/:id", (req, res) => {
    const actor = getReqUser(req);
    if (!actor?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    if (!["super_admin", "workspace_admin", "department_manager", "project_manager"].includes(actor.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Manajer yang dapat menghapus otomatisasi tugas." });
    }
    db.task_automations = (db.task_automations || []).filter((a: any) => a.id !== req.params.id);
    recordServerDeletedIds([req.params.id]);
    saveDbToFile();
    res.json({ success: true });
  });

  app.post("/api/task-automations/:id/run", (req, res) => {
    const actor = getReqUser(req);
    if (!actor?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const rule = (db.task_automations || []).find((a: any) => a.id === req.params.id);
    if (!rule) return res.status(404).json({ detail: "Aturan otomatisasi tidak ditemukan" });

    const numCards = Math.max(1, Number(rule.count) || 3);
    const createdList: any[] = [];
    const prefixName = rule.prefix?.trim() || "Regular";
    const brandDisplay = rule.brand || rule.brand_name || "";
    const resolvedBoardId =
      (rule.board_id && rule.board_id !== "brd_1" ? rule.board_id : null) ||
      db.boards?.[0]?.id ||
      "brd_div_marketing";
    const matchedLabel = (db.labels || []).find(
      (l: any) =>
        (rule.brand_label_id && l.id === rule.brand_label_id) ||
        (brandDisplay && String(l.name || "").trim().toLowerCase() === brandDisplay.toLowerCase())
    );
    const resolvedLabelId = matchedLabel?.id || rule.brand_label_id || db.labels?.[0]?.id || "lbl_asliri";
    const resolvedAssignee = rule.assignee_id || actor.user_id;
    const checkpointTitles =
      Array.isArray(rule.checkpoints) && rule.checkpoints.length > 0
        ? rule.checkpoints
        : ["Drafting & Persiapan", "Review Internal"];

    for (let i = 1; i <= numCards; i++) {
      const taskNum = `TSK-${String(getNextTaskNumber(db.tasks)).padStart(3, '0')}`;
      const title = `${brandDisplay ? `[${brandDisplay}] ` : ""}${prefixName} ${i}`;
      const nowIso = new Date().toISOString();
      const t = {
        id: `tsk_${Date.now()}_${i}_auto_${Math.random().toString(36).slice(2, 5)}`,
        number_str: taskNum,
        title,
        description: `Kartu template ${title} yang dibuat secara otomatis oleh sistem penjadwalan.`,
        status: "todo",
        priority: rule.priority || "medium",
        assignee_id: resolvedAssignee,
        assignee_ids: [resolvedAssignee],
        board_id: resolvedBoardId,
        project_id: db.projects?.[0]?.id || null,
        label_ids: [resolvedLabelId].filter(Boolean),
        deadline: new Date(Date.now() + 86400000 * 4).toISOString(),
        requestor_ids: [actor.user_id],
        reviewer_ids: [actor.user_id],
        approvals: { needed: 2, approved_by: [], status: "pending" },
        checkpoints: checkpointTitles.map((cpTitle: any, cpIdx: number) => ({
          id: `cp_${Date.now()}_${i}_${cpIdx + 1}`,
          title: typeof cpTitle === "string" ? cpTitle : String(cpTitle?.title || `Tahap ${cpIdx + 1}`),
          done: false
        })),
        progress: 0,
        archived: false,
        comments: [],
        subtasks: [],
        attachments: [],
        created_at: nowIso,
        updated_at: nowIso
      };
      db.tasks.unshift(t);
      createdList.push(t);
    }

    rule.last_run = new Date().toISOString();

    db.audit_logs.unshift({
      id: `log_${Date.now()}`,
      actor_id: actor.user_id,
      actor_name: actor.name || "User",
      action: `menjalankan otomatisasi kartu: membuat ${createdList.length} kartu template "${rule.name}"`,
      created_at: new Date().toISOString()
    });

    saveDbToFile();
    broadcast({ type: "tasks:changed" });
    res.json({
      success: true,
      message: `Berhasil membuat ${createdList.length} kartu template (${rule.name})`,
      created_count: createdList.length,
      created: createdList,
      tasks: createdList
    });
  });

  // Admin Overview Stats: 100% data riil terintegrasi
  app.get("/api/admin/stats", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin", "department_manager", "project_manager"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Manajer yang dapat melihat statistik admin." });
    }
    const totalEmployees = db.users.length;
    const activeEmployees = db.users.filter((u: any) => u.status === "active").length;
    const pendingEmployees = db.users.filter((u: any) => u.status === "pending").length;
    const departmentsCount = db.workspace.divisions?.length || 4;
    const groupsCount = db.conversations.filter((c: any) => c.type === "group").length;
    const activeProjectsCount = db.projects.filter((p: any) => p.status === "active").length;
    const openTasksCount = db.tasks.filter((t: any) => t.status !== "done" && !t.archived).length;
    const overdueTasksCount = db.tasks.filter((t: any) => t.status !== "done" && !t.archived && t.deadline && new Date(t.deadline) < new Date()).length;

    res.json({
      total_employees: totalEmployees,
      active_employees: activeEmployees,
      pending_employees: pendingEmployees,
      departments: departmentsCount,
      groups: groupsCount,
      active_projects: activeProjectsCount,
      open_tasks: openTasksCount,
      overdue_tasks: overdueTasksCount
    });
  });

  app.get("/api/admin/audit", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin", "department_manager", "project_manager"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Manajer yang dapat melihat log audit." });
    }
    const cleanLogs = (db.audit_logs || []).map((log: any) => ({
      ...log,
      actor_name: resolveActorName(log?.actor_id, log?.actor_name, db.users),
      action: humanizeLogAction(log?.action || "", db.users),
    }));
    res.json(cleanLogs);
  });

  app.get("/api/admin/users", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin", "department_manager", "project_manager"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Manajer yang dapat mengakses manajemen akun." });
    }
    res.json(sanitizeUsersList(db.users));
  });

  app.get("/api/admin/room-invite-code", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin", "department_manager"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Manajer yang dapat melihat kode undangan room." });
    }
    const activeSlug = roomAls.getStore()?.slug || DEFAULT_ROOM_SLUG;
    const meta = saas.getRoomMeta(activeSlug);
    res.json({
      slug: activeSlug,
      room_name: db.workspace?.name || meta?.name || "ASLI WORKSPACE",
      invite_code: meta?.invite_code || "",
    });
  });

  app.post("/api/admin/room-invite-code/regenerate", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Super Admin / Workspace Admin yang dapat memperbarui kode undangan room." });
    }
    const activeSlug = roomAls.getStore()?.slug || DEFAULT_ROOM_SLUG;
    const nextCode = saas.regenerateRoomInviteCode(activeSlug);
    if (!nextCode) {
      return res.status(404).json({ detail: "Room tidak ditemukan." });
    }
    res.json({ slug: activeSlug, invite_code: nextCode });
  });

  app.put("/api/admin/room-invite-code", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Super Admin / Workspace Admin yang dapat mengubah kode undangan room." });
    }
    const activeSlug = roomAls.getStore()?.slug || DEFAULT_ROOM_SLUG;
    const result = saas.setCustomRoomInviteCode(activeSlug, String(req.body?.invite_code || ""));
    if (!result.ok) {
      return res.status(400).json({ detail: result.error || "Kode undangan room tidak valid." });
    }
    res.json({ slug: activeSlug, invite_code: result.invite_code });
  });

  app.get("/api/admin/invitations", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin", "department_manager"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Manajer yang dapat melihat undangan." });
    }
    res.json(db.invitations);
  });

  app.post("/api/admin/invitations", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin", "department_manager"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Manajer yang dapat membuat undangan." });
    }
    const activeSlug = roomAls.getStore()?.slug || DEFAULT_ROOM_SLUG;
    const cleanInvEmail = String(req.body?.email || "").toLowerCase().trim();
    if (!cleanInvEmail || !cleanInvEmail.includes("@")) {
      return res.status(400).json({ detail: "Masukkan alamat Email Google yang valid." });
    }
    const existingBinding = saas.findAccountExistingRoom(cleanInvEmail, activeSlug);
    if (existingBinding) {
      return res.status(409).json({
        code: "ACCOUNT_ALREADY_IN_WORKSPACE",
        detail: `Akun ${cleanInvEmail} sudah terdaftar di workspace "${existingBinding.meta.name}". 1 akun Google hanya dapat masuk ke 1 workspace.`,
      });
    }
    const qCheck = saas.checkRoomMemberQuota(activeSlug);
    if (qCheck.exceeded) {
      return res.status(402).json({
        code: "QUOTA_EXCEEDED",
        detail: `Kuota anggota paket ${qCheck.plan.name} (maks. ${qCheck.max} anggota aktif) sudah penuh (${qCheck.current}/${qCheck.max}). Upgrade paket di Pengaturan -> Langganan & Kuota terlebih dahulu.`,
        quota: qCheck,
      });
    }
    const inv = { id: `inv_${Date.now()}`, ...req.body, email: cleanInvEmail, used: false };
    db.invitations.push(inv);
    saveDbToFile();
    res.json(inv);
  });

  app.delete("/api/admin/invitations/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || !["super_admin", "workspace_admin", "department_manager"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Manajer yang dapat menghapus undangan." });
    }
    db.invitations = db.invitations.filter((i: any) => i.id !== req.params.id);
    recordServerDeletedIds([req.params.id]);
    saveDbToFile();
    res.json({ success: true });
  });

  const sanitizeTaskStatuses = (rawList: any) => {
    if (!Array.isArray(rawList)) return [];
    const seen = new Set<string>();
    const cleaned: any[] = [];
    rawList.forEach((s: any, idx: number) => {
      if (!s) return;
      const isStr = typeof s === "string";
      const rawName = isStr ? s.replace(/_/g, " ") : String(s.name || "").trim();
      const rawKey = isStr ? s.trim() : String(s.key || "").trim();
      const key = rawKey || (rawName ? rawName.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") : `st_${idx + 1}`);
      if (!key || seen.has(key)) return;
      seen.add(key);
      cleaned.push({
        key,
        name: rawName || key.replace(/_/g, " "),
        color: (!isStr && typeof s.color === "string" && s.color.trim()) ? s.color.trim() : "#F0F4FA",
        is_done: Boolean((!isStr && s.is_done) || key === "done"),
      });
    });
    return cleaned;
  };

  const handleTaskConfig = (req: any, res: any) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const isSuperAdmin = reqUser.role === "super_admin";
    const isAdminUser = ["super_admin", "workspace_admin"].includes(reqUser.role);

    if (req.body?.task_fields !== undefined) {
      if (!isAdminUser) {
        return res.status(403).json({ detail: "Hanya Super Admin / Workspace Admin yang dapat mengubah kolom kustom tugas." });
      }
      db.workspace.task_fields = req.body.task_fields;
    }

    const rawDivision = typeof req.body?.division === "string" ? req.body.division.trim() : "";
    const isDefaultTarget = !rawDivision || rawDivision === "__default__";
    const isReset = Boolean(req.body?.reset_to_default);

    if (req.body?.task_statuses !== undefined || isReset) {
      if (isDefaultTarget) {
        if (!isSuperAdmin) {
          return res.status(403).json({
            detail: "Hanya Super Admin yang dapat mengubah status default untuk semua divisi."
          });
        }
        const cleaned = sanitizeTaskStatuses(req.body?.task_statuses);
        if (cleaned.length === 0) {
          return res.status(400).json({ detail: "Minimal harus ada 1 status tugas." });
        }
        db.workspace.task_statuses = cleaned;
      } else {
        const userDept = String(reqUser.department || "").trim();
        if (!isSuperAdmin) {
          if (!userDept || userDept.toLowerCase() !== rawDivision.toLowerCase()) {
            return res.status(403).json({
              detail: "Anda hanya dapat mengubah status tugas untuk divisi Anda sendiri."
            });
          }
        }
        if (!db.workspace.division_task_statuses || typeof db.workspace.division_task_statuses !== "object") {
          db.workspace.division_task_statuses = {};
        }
        // Remove any case-variant keys for this division
        const targetLow = rawDivision.toLowerCase();
        for (const existingKey of Object.keys(db.workspace.division_task_statuses)) {
          if (String(existingKey || "").trim().toLowerCase() === targetLow) {
            delete db.workspace.division_task_statuses[existingKey];
          }
        }
        if (!isReset) {
          const cleaned = sanitizeTaskStatuses(req.body?.task_statuses);
          if (cleaned.length === 0) {
            return res.status(400).json({ detail: "Minimal harus ada 1 status tugas." });
          }
          // Prefer canonical division name from workspace divisions / user department
          const canonicalDiv =
            (Array.isArray(db.workspace?.divisions)
              ? db.workspace.divisions
                  .map((d: any) => (typeof d === "string" ? d : d?.name))
                  .find((n: any) => String(n || "").trim().toLowerCase() === targetLow)
              : null) || rawDivision;
          db.workspace.division_task_statuses[canonicalDiv] = cleaned;
        }
      }
    }

    saveDbToFile(true);
    broadcast({ type: "workspace:changed" });
    res.json(db.workspace);
  };
  app.put("/api/settings/task-config", handleTaskConfig);
  app.patch("/api/settings/task-config", handleTaskConfig);

  const handleProfileFields = (req: any, res: any) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    if (!["super_admin", "workspace_admin"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Super Admin / Workspace Admin yang dapat mengubah konfigurasi profil." });
    }
    if (req.body.fields) db.workspace.profile_fields = req.body.fields;
    if (req.body.field_visibility) db.workspace.field_visibility = req.body.field_visibility;
    saveDbToFile();
    broadcast({ type: "workspace:changed" });
    res.json(db.workspace);
  };
  app.put("/api/settings/profile-fields", handleProfileFields);
  app.patch("/api/settings/profile-fields", handleProfileFields);

  app.post("/api/reports/weekly/test", async (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    if (!["super_admin", "workspace_admin", "department_manager", "project_manager"].includes(reqUser.role)) {
      return res.status(403).json({ detail: "Hanya Admin / Manajer yang dapat mengirim laporan mingguan." });
    }
    const {
      recipient_ids,
      recipient_roles,
      custom_emails,
      gmail_access_token,
    } = req.body || {};

    if (Array.isArray(recipient_ids)) db.workspace.report_recipient_ids = recipient_ids;
    if (Array.isArray(recipient_roles)) db.workspace.report_recipient_roles = recipient_roles;
    if (Array.isArray(custom_emails)) db.workspace.report_custom_emails = custom_emails;

    const rolesToMatch: string[] = Array.isArray(db.workspace.report_recipient_roles)
      ? db.workspace.report_recipient_roles
      : ["super_admin", "workspace_admin", "department_manager", "project_manager"];
    const explicitUserIds = new Set<string>(
      Array.isArray(db.workspace.report_recipient_ids) ? db.workspace.report_recipient_ids : []
    );
    const extraEmails: string[] = Array.isArray(db.workspace.report_custom_emails)
      ? db.workspace.report_custom_emails.filter(Boolean)
      : [];

    const matchedUsers = (db.users || []).filter((u: any) => {
      if (!u || u.is_bot || u.role === "assistant" || u.user_id === CIRCLE_BOT_ID) return false;
      if (u.status && u.status !== "active") return false;
      const uRoleNorm = u.role === "super_admin" ? "super_admin" : "employee";
      if (explicitUserIds.size > 0) {
        return explicitUserIds.has(u.user_id) || rolesToMatch.includes(u.role) || rolesToMatch.includes(uRoleNorm);
      }
      return rolesToMatch.includes(u.role) || rolesToMatch.includes(uRoleNorm);
    });

    if (matchedUsers.length === 0 && reqUser) {
      matchedUsers.push(reqUser);
    }

    const activeTasks = (db.tasks || []).filter((t: any) => t && !t.archived);
    const totalTasks = activeTasks.length;
    const doneTasks = activeTasks.filter((t: any) => t.status === "done").length;
    const inProgressTasks = activeTasks.filter((t: any) => t.status === "in_progress" || t.status === "in_review" || t.status === "review").length;
    const todoTasks = Math.max(0, totalTasks - doneTasks - inProgressTasks);
    const completionPct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;
    const boardsCount = (db.boards || []).length;
    const brandName = db.workspace?.brand_name || db.workspace?.name || "ASLI Workspace";
    const dateStr = new Date().toLocaleDateString("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Jakarta",
    });

    const reportText = `📊 **Laporan Progres Mingguan ${brandName}** (${dateStr})\n- Total Tugas Aktif: ${totalTasks}\n- Selesai: ${doneTasks} (${completionPct}%)\n- Sedang Dikerjakan / Review: ${inProgressTasks}\n- Belum Dikerjakan (To Do): ${todoTasks}\n- Total Board Aktif: ${boardsCount}`;

    matchedUsers.forEach((targetUser: any) => {
      if (!targetUser?.user_id) return;
      const convId = `conv_circle_${targetUser.user_id}`;
      let conv = db.conversations.find((c: any) => c.id === convId);
      if (!conv) {
        conv = {
          id: convId,
          type: "dm",
          name: db.workspace?.assistant_name || "Asli",
          admin_ids: [CIRCLE_BOT_ID],
          members: [CIRCLE_BOT_ID, targetUser.user_id],
          member_ids: [CIRCLE_BOT_ID, targetUser.user_id],
          unread: 1,
          last_message_preview: "Laporan Progres Mingguan Workspace",
          last_message_at: new Date().toISOString(),
        };
        db.conversations.unshift(conv);
      } else {
        conv.unread = (conv.unread || 0) + 1;
        conv.last_message_preview = "Laporan Progres Mingguan Workspace";
        conv.last_message_at = new Date().toISOString();
      }

      const msg = {
        id: `msg_rep_${Date.now()}_${targetUser.user_id}`,
        conversation_id: conv.id,
        sender_id: CIRCLE_BOT_ID,
        user_id: CIRCLE_BOT_ID,
        text: reportText,
        type: "text",
        created_at: new Date().toISOString(),
      };
      db.messages.push(msg);
      broadcast({ type: "message:new", data: { ...msg, member_ids: [CIRCLE_BOT_ID, targetUser.user_id] } });

      createNotification({
        user_id: targetUser.user_id,
        title: "Laporan Progres Mingguan",
        body: `Ringkasan progres mingguan (${doneTasks}/${totalTasks} task selesai) telah dikirim ke Anda.`,
        type: "system",
        category: "tasks",
        link: "/tasks",
      });
    });

    saveDbToFile();
    broadcast({ type: "workspace:changed" });

    const allRecipients = Array.from(
      new Set([
        ...matchedUsers
          .map((u: any) => String(u.email || "").trim())
          .filter((em: string) => em && em.includes("@")),
        ...extraEmails.map((em: string) => String(em || "").trim()).filter((em: string) => em && em.includes("@")),
      ])
    );
    const realEmailTargets = allRecipients.filter((em) => !em.endsWith(".local"));
    const fallbackEmail = reqUser.email || "be.creativestudio21@gmail.com";
    const finalEmailRecipients = realEmailTargets.length > 0 ? realEmailTargets : [fallbackEmail];

    const boardRowsHtml = (db.boards || [])
      .map((b: any) => {
        const bTasks = activeTasks.filter((t: any) => t.board_id === b.id || t.department === b.department);
        const bDone = bTasks.filter((t: any) => t.status === "done").length;
        return `<tr>
          <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f172a;">${b.name || b.department || "Board"}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:center;color:#475569;">${bTasks.length}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:center;color:#10b981;font-weight:700;">${bDone}</td>
        </tr>`;
      })
      .join("");

    const emailSubject = `[${brandName}] Laporan Progres Mingguan — ${dateStr}`;
    const emailHtml = `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;padding:28px;border:1px solid #e2e8f0;border-radius:16px;background:#ffffff;color:#0f172a;">
        <div style="border-bottom:2px solid #f1f5f9;padding-bottom:16px;margin-bottom:20px;">
          <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:#ffe4e6;color:#e11d48;font-size:11px;font-weight:700;letter-spacing:0.5px;">LAPORAN PROGRES MINGGUAN</span>
          <h2 style="margin:10px 0 4px 0;font-size:22px;color:#0f172a;">${brandName}</h2>
          <p style="margin:0;font-size:13px;color:#64748b;">${dateStr}</p>
        </div>

        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:22px;">
          <div style="padding:14px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;text-align:center;">
            <div style="font-size:24px;font-weight:800;color:#0f172a;">${totalTasks}</div>
            <div style="font-size:11px;color:#64748b;margin-top:2px;">Total Tugas</div>
          </div>
          <div style="padding:14px;border-radius:12px;background:#ecfdf5;border:1px solid #a7f3d0;text-align:center;">
            <div style="font-size:24px;font-weight:800;color:#059669;">${doneTasks} (${completionPct}%)</div>
            <div style="font-size:11px;color:#047857;margin-top:2px;">Tugas Selesai</div>
          </div>
          <div style="padding:14px;border-radius:12px;background:#eff6ff;border:1px solid #bfdbfe;text-align:center;">
            <div style="font-size:24px;font-weight:800;color:#2563eb;">${inProgressTasks}</div>
            <div style="font-size:11px;color:#1d4ed8;margin-top:2px;">Dikerjakan / Review</div>
          </div>
        </div>

        ${boardRowsHtml ? `
        <h3 style="font-size:14px;font-weight:700;margin:0 0 10px 0;color:#0f172a;">Ringkasan per Divisi / Board</h3>
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:20px;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
          <thead>
            <tr style="background:#f8fafc;color:#475569;text-align:left;">
              <th style="padding:8px 12px;border-bottom:1px solid #e2e8f0;">Board / Divisi</th>
              <th style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:center;">Total</th>
              <th style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:center;">Selesai</th>
            </tr>
          </thead>
          <tbody>${boardRowsHtml}</tbody>
        </table>` : ""}

        <p style="margin:18px 0 0 0;font-size:12px;color:#64748b;line-height:1.5;">
          Laporan ini dikirim otomatis dari sistem <b>${brandName}</b>. Buka dashboard di <a href="https://asliworkspace.tech" style="color:#e11d48;text-decoration:none;font-weight:600;">asliworkspace.tech</a> untuk melihat detail setiap tugas dan checkpoint.
        </p>
      </div>
    `;

    let emailDelivered = false;
    let deliveryMethod = "in_app";
    let emailErrorDetail = "";

    // 1. Send via Gmail API using user's OAuth token if provided
    if (typeof gmail_access_token === "string" && gmail_access_token.trim()) {
      try {
        const toHeader = finalEmailRecipients.join(", ");
        const encodedSubject = `=?UTF-8?B?${Buffer.from(emailSubject, "utf-8").toString("base64")}?=`;
        const mimeMessage = [
          `To: ${toHeader}`,
          `Subject: ${encodedSubject}`,
          "MIME-Version: 1.0",
          'Content-Type: text/html; charset="UTF-8"',
          "",
          emailHtml,
        ].join("\r\n");

        const rawBase64Url = Buffer.from(mimeMessage, "utf-8")
          .toString("base64")
          .replace(/\+/g, "-")
          .replace(/\//g, "_")
          .replace(/=+$/, "");

        const gRes = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${gmail_access_token.trim()}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ raw: rawBase64Url }),
        });

        if (gRes.ok) {
          emailDelivered = true;
          deliveryMethod = "gmail_api";
        } else {
          const errJson: any = await gRes.json().catch(() => ({}));
          emailErrorDetail = errJson?.error?.message || `Gmail API HTTP ${gRes.status}`;
        }
      } catch (gErr: any) {
        emailErrorDetail = gErr?.message || "Gagal menghubungi Gmail API";
      }
    }

    // 2. Fallback to Resend API or SMTP if configured on server
    if (!emailDelivered) {
      const resendKey = String(process.env.RESEND_API_KEY || "").trim();
      const smtpUser = String(process.env.SMTP_USER || "").trim();
      const smtpPass = String(process.env.SMTP_PASS || "").trim();

      if (resendKey) {
        try {
          const fromAddr = String(process.env.SMTP_FROM || `${brandName} <onboarding@resend.dev>`).trim();
          const r = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${resendKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from: fromAddr,
              to: finalEmailRecipients,
              subject: emailSubject,
              html: emailHtml,
            }),
          });
          if (r.ok) {
            emailDelivered = true;
            deliveryMethod = "resend";
          }
        } catch {}
      } else if (smtpUser && smtpPass) {
        try {
          const smtpHost = String(process.env.SMTP_HOST || "smtp.gmail.com").trim();
          const smtpPort = Number(process.env.SMTP_PORT || 465);
          const smtpSecure = String(process.env.SMTP_SECURE || "true").toLowerCase() !== "false" && smtpPort === 465;
          const transporter = nodemailer.createTransport({
            host: smtpHost,
            port: smtpPort,
            secure: smtpSecure,
            auth: { user: smtpUser, pass: smtpPass },
          });
          await transporter.sendMail({
            from: String(process.env.SMTP_FROM || `"${brandName}" <${smtpUser}>`),
            to: finalEmailRecipients.join(", "),
            subject: emailSubject,
            html: emailHtml,
          });
          emailDelivered = true;
          deliveryMethod = "smtp";
        } catch {}
      }
    }

    res.json({
      success: true,
      email_delivered: emailDelivered,
      delivery_method: deliveryMethod,
      email_error: emailErrorDetail || null,
      sent_to: finalEmailRecipients.join(", "),
      recipients: finalEmailRecipients,
      count: finalEmailRecipients.length || 1,
    });
  });

  // =========================================================================
  // STICKY NOTES CHECKLIST API (DB-backed, Archive, Progress %, Send to Group)
  // =========================================================================
  function normalizeStickyNote(n: any) {
    const nowIso = new Date().toISOString();
    const validColors = ["amber", "emerald", "sky", "rose", "violet"];
    let items = Array.isArray(n?.items)
      ? n.items
          .map((it: any, idx: number) => ({
            id: String(it?.id || `ni_${idx}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`),
            text: String(it?.text ?? it?.title ?? "").trim(),
            done: Boolean(it?.done),
          }))
          .filter((it: any) => it.text.length > 0)
      : [];
    if (items.length === 0 && typeof n?.content === "string" && n.content.trim()) {
      items = n.content
        .split(/\r?\n|;/)
        .map((s: string) => s.trim())
        .filter(Boolean)
        .map((line: string, idx: number) => ({
          id: `ni_${idx}_${n?.id || Date.now()}`,
          text: line,
          done: false,
        }));
    }
    const total = items.length;
    const doneCount = items.filter((i: any) => i.done).length;
    const progress = total > 0 ? Math.round((doneCount / total) * 100) : (n?.completed ? 100 : 0);
    return {
      id: String(n?.id || `note_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`),
      user_id: String(n?.user_id || ""),
      created_by_name: String(n?.created_by_name || ""),
      title: String(n?.title || "Catatan").trim() || "Catatan",
      content: typeof n?.content === "string" ? n.content : items.map((i: any) => i.text).join("\n"),
      color: validColors.includes(n?.color) ? n.color : "amber",
      items,
      progress,
      done_count: doneCount,
      total_count: total,
      completed: total > 0 ? doneCount === total : Boolean(n?.completed),
      archived: Boolean(n?.archived),
      archived_at: n?.archived ? (n.archived_at || nowIso) : null,
      sent_groups: Array.isArray(n?.sent_groups) ? n.sent_groups : [],
      pinned: Boolean(n?.pinned),
      created_at: n?.created_at || nowIso,
      updated_at: n?.updated_at || n?.created_at || nowIso,
    };
  }

  app.get("/api/notes", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser) return res.status(401).json({ detail: "Unauthorized" });
    if (!Array.isArray(db.circle_notes)) db.circle_notes = [];
    const delNoteSet = new Set([
      ...(Array.isArray(db.deleted_note_ids) ? db.deleted_note_ids : []),
      ...(Array.isArray(db.deleted_entity_ids) ? db.deleted_entity_ids : []),
    ]);
    db.circle_notes = db.circle_notes.filter((n: any) => n && n.id && !delNoteSet.has(String(n.id)));
    const list = db.circle_notes
      .filter((n: any) => n && n.user_id === reqUser.user_id)
      .map(normalizeStickyNote)
      .sort((a: any, b: any) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return String(b.updated_at || b.created_at || "").localeCompare(String(a.updated_at || a.created_at || ""));
      });
    res.json(list);
  });

  app.post("/api/notes", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser) return res.status(401).json({ detail: "Unauthorized" });
    if (!Array.isArray(db.circle_notes)) db.circle_notes = [];
    const b = req.body || {};
    const nowIso = new Date().toISOString();
    const rawTitle = String(b.title || "").trim();
    const rawItems = Array.isArray(b.items) ? b.items : [];
    const rawContent = String(b.content || "").trim();
    if (!rawTitle && rawItems.length === 0 && !rawContent) {
      return res.status(400).json({ detail: "Judul atau minimal satu poin checklist wajib diisi." });
    }
    const created = normalizeStickyNote({
      id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      user_id: reqUser.user_id,
      created_by_name: reqUser.name || "Anggota Tim",
      title: rawTitle || "Catatan Cepat",
      color: b.color || "amber",
      items: rawItems,
      content: rawContent,
      archived: Boolean(b.archived),
      pinned: Boolean(b.pinned),
      sent_groups: [],
      created_at: nowIso,
      updated_at: nowIso,
    });
    db.circle_notes.unshift(created);
    saveDbToFile(true);
    broadcast({ type: "notes:changed", action: "upsert", user_id: reqUser.user_id, note: created });
    res.json(created);
  });

  const handleUpdateStickyNote = (req: any, res: any) => {
    const reqUser = getReqUser(req);
    if (!reqUser) return res.status(401).json({ detail: "Unauthorized" });
    if (!Array.isArray(db.circle_notes)) db.circle_notes = [];
    const idx = db.circle_notes.findIndex((n: any) => n && n.id === req.params.id);
    if (idx === -1) return res.status(404).json({ detail: "Sticky note tidak ditemukan." });
    const prev = db.circle_notes[idx];
    if (prev.user_id !== reqUser.user_id && reqUser.role !== "super_admin") {
      return res.status(403).json({ detail: "Anda tidak memiliki izin mengubah catatan ini." });
    }
    const b = req.body || {};
    const nowIso = new Date().toISOString();
    const merged = normalizeStickyNote({
      ...prev,
      ...(b.title !== undefined ? { title: b.title } : {}),
      ...(b.color !== undefined ? { color: b.color } : {}),
      ...(b.items !== undefined ? { items: b.items } : {}),
      ...(b.content !== undefined ? { content: b.content } : {}),
      ...(b.archived !== undefined ? { archived: Boolean(b.archived), archived_at: b.archived ? nowIso : null } : {}),
      ...(b.pinned !== undefined ? { pinned: Boolean(b.pinned) } : {}),
      ...(b.completed !== undefined ? { completed: Boolean(b.completed) } : {}),
      updated_at: nowIso,
    });
    db.circle_notes[idx] = merged;
    saveDbToFile(true);
    broadcast({ type: "notes:changed", action: "upsert", user_id: merged.user_id, note: merged });
    res.json(merged);
  };
  app.patch("/api/notes/:id", handleUpdateStickyNote);
  app.put("/api/notes/:id", handleUpdateStickyNote);

  app.delete("/api/notes/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser) return res.status(401).json({ detail: "Unauthorized" });
    if (!Array.isArray(db.circle_notes)) db.circle_notes = [];
    const target = db.circle_notes.find((n: any) => n && n.id === req.params.id);
    if (!target) return res.status(404).json({ detail: "Sticky note tidak ditemukan." });
    if (target.user_id !== reqUser.user_id && reqUser.role !== "super_admin") {
      return res.status(403).json({ detail: "Anda tidak memiliki izin menghapus catatan ini." });
    }
    db.circle_notes = db.circle_notes.filter((n: any) => n && n.id !== req.params.id);
    recordServerDeletedIds([req.params.id], "deleted_note_ids");
    saveDbToFile(true);
    broadcast({ type: "notes:changed", action: "delete", user_id: target.user_id, deleted_id: req.params.id });
    res.json({ success: true, id: req.params.id, deleted_id: req.params.id });
  });

  app.post("/api/notes/:id/send-to-group", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser) return res.status(401).json({ detail: "Unauthorized" });
    if (!Array.isArray(db.circle_notes)) db.circle_notes = [];
    const noteIdx = db.circle_notes.findIndex((n: any) => n && n.id === req.params.id);
    if (noteIdx === -1) return res.status(404).json({ detail: "Sticky note tidak ditemukan." });
    const rawNote = db.circle_notes[noteIdx];
    if (rawNote.user_id !== reqUser.user_id && reqUser.role !== "super_admin") {
      return res.status(403).json({ detail: "Anda tidak memiliki izin membagikan catatan ini." });
    }
    const note = normalizeStickyNote(rawNote);
    const { conversation_id, extra_note = "" } = req.body || {};
    if (!conversation_id) {
      return res.status(400).json({ detail: "Pilih grup tujuan terlebih dahulu." });
    }
    const conv = (db.conversations || []).find((c: any) => c.id === conversation_id && c.type === "group");
    if (!conv) {
      return res.status(404).json({ detail: "Grup tujuan tidak ditemukan." });
    }
    const mems = Array.isArray(conv.member_ids) ? conv.member_ids : (Array.isArray(conv.members) ? conv.members : []);
    if (!mems.includes(reqUser.user_id)) {
      return res.status(403).json({ detail: "Anda belum menjadi anggota grup ini." });
    }

    const ownerUser = (db.users || []).find((u: any) => u.user_id === note.user_id);
    const ownerName = ownerUser?.name || reqUser.name || "Anggota";
    const total = note.items.length;
    const doneCount = note.items.filter((i: any) => i.done).length;
    const pct = note.progress;
    const cleanExtra = String(extra_note || "").trim();
    const statusLabel = total > 0 && pct === 100 ? "Terlaksana 100%" : `Progres ${pct}% (${doneCount}/${total} poin)`;

    const nowIso = new Date().toISOString();
    const msg = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      conversation_id: conv.id,
      sender_id: reqUser.user_id,
      user_id: reqUser.user_id,
      text: `📌 Sticky Note: ${note.title} — ${statusLabel}${cleanExtra ? ` · ${cleanExtra}` : ""}`,
      type: "sticky_note",
      sticky_note: {
        note_id: note.id,
        owner_id: note.user_id,
        owner_name: ownerName,
        title: note.title,
        color: note.color || "amber",
        items: note.items.map((it: any) => ({
          id: it.id,
          text: it.text,
          done: Boolean(it.done),
          ...(it.checked_by_name ? { checked_by_name: it.checked_by_name } : {}),
        })),
        content: note.content || "",
        progress: pct,
        done_count: doneCount,
        total_count: total,
        completed: Boolean(note.completed),
        extra_note: cleanExtra,
      },
      sticky_note_meta: {
        note_id: note.id,
        title: note.title,
        color: note.color,
        progress: pct,
        done_count: doneCount,
        total_count: total,
      },
      attachments: [],
      reply_to: null,
      mention_ids: [],
      created_at: nowIso,
    };
    if (!Array.isArray(db.messages)) db.messages = [];
    db.messages.push(msg);

    conv.last_message_preview = `📌 ${note.title} (${pct}%)`;
    conv.last_message_at = nowIso;
    conv.reads = conv.reads || {};
    conv.reads[reqUser.user_id] = Date.now();

    const sentEntry = {
      conversation_id: conv.id,
      group_name: conv.name || "Grup",
      sent_at: nowIso,
      pct,
    };
    note.sent_groups = [sentEntry, ...(note.sent_groups || [])].slice(0, 15);
    note.updated_at = nowIso;
    db.circle_notes[noteIdx] = note;

    saveDbToFile(true);
    broadcast({ type: "message:new", data: { ...msg, member_ids: mems, conversation_type: conv.type, conversation_name: conv.name } });
    broadcast({ type: "notes:changed", action: "upsert", user_id: note.user_id, note });

    mems.forEach((targetUid: string) => {
      if (!targetUid || targetUid === reqUser.user_id || targetUid === CIRCLE_BOT_ID) return;
      sendWebPushToUser(targetUid, {
        id: msg.id,
        title: `${reqUser.name || "Rekan Kerja"} di ${conv.name || "Grup"}`,
        body: `📌 Sticky Note: ${note.title} (${pct}%)`,
        type: "message",
        category: "dm",
        url: `/messages/${conv.id}`,
        conversation_id: conv.id,
        tag: conv.id,
      });
    });

    res.json({ success: true, note, message: msg, group_name: conv.name });
  });

  app.post("/api/messages/:id/sticky-toggle", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });

    const msgIdx = (db.messages || []).findIndex((m: any) => m && m.id === req.params.id);
    if (msgIdx === -1) return res.status(404).json({ detail: "Pesan tidak ditemukan." });

    const msg = db.messages[msgIdx];
    if (!msg.sticky_note) return res.status(400).json({ detail: "Pesan ini bukan Sticky Note." });

    const conv = (db.conversations || []).find((c: any) => c.id === msg.conversation_id);
    const mems = conv ? (Array.isArray(conv.member_ids) ? conv.member_ids : (Array.isArray(conv.members) ? conv.members : [])) : [];
    const isSuperAdmin = ["super_admin", "workspace_admin"].includes(reqUser.role);
    if (conv && !mems.includes(reqUser.user_id) && !isSuperAdmin) {
      return res.status(403).json({ detail: "Anda bukan anggota percakapan ini." });
    }

    const { item_id } = req.body || {};
    if (!item_id) return res.status(400).json({ detail: "item_id wajib diisi." });

    const items = Array.isArray(msg.sticky_note.items) ? msg.sticky_note.items : [];
    let found = false;
    const nextItems = items.map((it: any) => {
      if (it.id !== item_id) return it;
      found = true;
      const nextDone = !Boolean(it.done);
      return {
        ...it,
        done: nextDone,
        checked_by_name: nextDone ? (reqUser.name || "Anggota").split(" ")[0] : undefined,
      };
    });
    if (!found) return res.status(404).json({ detail: "Poin checklist tidak ditemukan." });

    const totalCount = nextItems.length;
    const doneCount = nextItems.filter((it: any) => it.done).length;
    const progress = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
    const completed = totalCount > 0 && doneCount === totalCount;
    const cleanExtra = String(msg.sticky_note.extra_note || "").trim();
    const statusLabel = completed ? "Terlaksana 100%" : `Progres ${progress}% (${doneCount}/${totalCount} poin)`;

    msg.sticky_note = {
      ...msg.sticky_note,
      items: nextItems,
      progress,
      done_count: doneCount,
      total_count: totalCount,
      completed,
    };
    msg.sticky_note_meta = {
      ...(msg.sticky_note_meta || {}),
      note_id: msg.sticky_note.note_id,
      title: msg.sticky_note.title,
      color: msg.sticky_note.color,
      progress,
      done_count: doneCount,
      total_count: totalCount,
    };
    msg.text = `📌 Sticky Note: ${msg.sticky_note.title} — ${statusLabel}${cleanExtra ? ` · ${cleanExtra}` : ""}`;
    db.messages[msgIdx] = msg;

    // Sync back to creator's Dashboard Sticky Note if still present
    let syncedNote: any = null;
    if (msg.sticky_note.note_id && Array.isArray(db.circle_notes)) {
      const noteIdx = db.circle_notes.findIndex((n: any) => n && n.id === msg.sticky_note.note_id);
      if (noteIdx !== -1) {
        const curNote = db.circle_notes[noteIdx];
        const doneMap = new Map<string, any>(nextItems.map((it: any) => [String(it.id), it]));
        const updatedNoteItems = (Array.isArray(curNote.items) ? curNote.items : []).map((it: any) =>
          doneMap.has(String(it.id)) ? { ...it, done: Boolean(doneMap.get(String(it.id))?.done) } : it
        );
        const nowIso = new Date().toISOString();
        const updatedSentGroups = Array.isArray(curNote.sent_groups)
          ? curNote.sent_groups.map((sg: any) =>
              sg.conversation_id === msg.conversation_id ? { ...sg, pct: progress } : sg
            )
          : [];
        syncedNote = normalizeStickyNote({
          ...curNote,
          items: updatedNoteItems,
          sent_groups: updatedSentGroups,
          updated_at: nowIso,
        });
        db.circle_notes[noteIdx] = syncedNote;
      }
    }

    if (conv) {
      const convMsgs = (db.messages || []).filter((m: any) => m.conversation_id === conv.id && !m.deleted);
      const lastConvMsg = convMsgs[convMsgs.length - 1];
      if (lastConvMsg && lastConvMsg.id === msg.id) {
        conv.last_message_preview = `📌 ${msg.sticky_note.title} (${progress}%)`;
      }
    }

    saveDbToFile(true);
    broadcast({ type: "message:update", data: msg });
    if (syncedNote) {
      broadcast({ type: "notes:changed", action: "upsert", user_id: syncedNote.user_id, note: syncedNote });
    }
    res.json({ success: true, message: msg, note: syncedNote });
  });

  app.post("/api/conversations/:id/form-approvals", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });

    const { id } = req.params;
    const conv = (db.conversations || []).find((c: any) => c.id === id);
    if (!conv) return res.status(404).json({ detail: "Conversation not found" });

    const mems = Array.isArray(conv.member_ids)
      ? conv.member_ids
      : Array.isArray(conv.members)
      ? conv.members
      : [];
    const isSuperAdmin = ["super_admin", "workspace_admin"].includes(reqUser.role);
    if (!mems.includes(reqUser.user_id) && !isSuperAdmin) {
      return res.status(403).json({ detail: "Anda bukan anggota percakapan ini." });
    }

    const { form_type, form_label, title, fields, approver_ids, attachments } = req.body || {};
    const cleanApproverIds = Array.from(
      new Set(
        (Array.isArray(approver_ids) ? approver_ids : []).filter(
          (uid: any) => typeof uid === "string" && uid.trim().length > 0
        )
      )
    ) as string[];

    if (cleanApproverIds.length === 0) {
      return res.status(400).json({ detail: "Pilih minimal 1 orang tujuan approval." });
    }

    const cleanFormType = ["leave", "item_request", "reimbursement"].includes(form_type)
      ? form_type
      : "leave";
    const defaultLabel =
      cleanFormType === "item_request"
        ? "Form Request Barang"
        : cleanFormType === "reimbursement"
        ? "Form Reimbursement & Dana"
        : "Form Izin Cuti";
    const cleanLabel = String(form_label || defaultLabel).trim();
    const cleanTitle = String(title || cleanLabel).trim();
    const nowIso = new Date().toISOString();

    const rawAttachments = Array.isArray(attachments)
      ? attachments
      : Array.isArray(fields?.attachments)
      ? fields.attachments
      : [];
    const cleanAttachments = rawAttachments
      .filter((a: any) => a && typeof a.id === "string" && a.id.trim().length > 0)
      .slice(0, 10)
      .map((a: any) => ({
        id: String(a.id).trim(),
        name: String(a.name || "Lampiran").trim(),
        content_type: String(a.content_type || ""),
        size: Number(a.size) || 0,
      }));
    const cleanFields = fields && typeof fields === "object" ? { ...fields } : {};
    if (cleanFormType === "leave") {
      const resolvedLeaveCat = String(cleanFields.leave_category || cleanFields.category || "Cuti Tahunan").trim();
      const sStr = String(cleanFields.start_date || cleanFields.date_start || nowIso.slice(0, 10)).slice(0, 10);
      const eStr = String(cleanFields.end_date || cleanFields.date_end || sStr).slice(0, 10);
      let resolvedDays = Number(cleanFields.duration_days ?? cleanFields.days);
      if (!Number.isFinite(resolvedDays) || resolvedDays <= 0) {
        const sMs = new Date(`${sStr}T00:00:00`).getTime();
        const eMs = new Date(`${eStr}T00:00:00`).getTime();
        resolvedDays = !Number.isNaN(sMs) && !Number.isNaN(eMs) ? Math.max(1, Math.round((eMs - sMs) / 86400000) + 1) : 1;
      } else {
        resolvedDays = Math.max(1, Math.min(365, Math.round(resolvedDays)));
      }
      cleanFields.category = resolvedLeaveCat;
      cleanFields.leave_category = resolvedLeaveCat;
      cleanFields.start_date = sStr;
      cleanFields.end_date = eStr;
      cleanFields.duration_days = resolvedDays;
      cleanFields.days = resolvedDays;
    }
    if (cleanAttachments.length > 0) {
      cleanFields.attachments = cleanAttachments;
    }

    const formApprovalObj = {
      id: `fappr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      form_type: cleanFormType,
      form_label: cleanLabel,
      title: cleanTitle,
      fields: cleanFields,
      attachments: cleanAttachments,
      requester_id: reqUser.user_id,
      requester_name: reqUser.name || "Anggota",
      requester_department: reqUser.department || "Umum",
      requester_job_title: reqUser.job_title || "Employee",
      approver_ids: cleanApproverIds,
      approvals: [],
      rejections: [],
      status: "pending",
      progress: 0,
      created_at: nowIso,
    };

    const msg = {
      id: `msg_appr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      conversation_id: id,
      sender_id: reqUser.user_id,
      user_id: reqUser.user_id,
      type: "form_approval",
      form_approval: formApprovalObj,
      mention_ids: cleanApproverIds,
      text: `📋 ${cleanLabel}: ${cleanTitle}`,
      attachments: [],
      created_at: nowIso,
    };

    db.messages = db.messages || [];
    db.messages.push(msg);

    conv.last_message_preview = `📋 ${cleanLabel}: ${cleanTitle}`;
    conv.last_message_at = nowIso;
    conv.reads = conv.reads || {};
    conv.reads[reqUser.user_id] = Date.now();

    saveDbToFile(true);

    const notifiedUserIds = cleanApproverIds.filter((uid) => uid && uid !== reqUser.user_id);
    broadcast({
      type: "message:new",
      data: {
        ...msg,
        member_ids: mems,
        conversation_type: conv.type,
        conversation_name: conv.name,
        notified_user_ids: notifiedUserIds,
      },
    });
    broadcast({ type: "conversations:changed" });

    const senderSafe = sanitizeUser(reqUser);
    notifiedUserIds.forEach((uid) => {
      createNotification({
        user_id: uid,
        title: `Pengajuan ${cleanLabel} dari ${reqUser.name || "Rekan Kerja"}`,
        body: cleanTitle,
        type: "approval_request",
        category: "messages",
        actor_id: reqUser.user_id,
        sender: senderSafe,
        link: `/messages/${id}`,
        conversation_id: id,
      });
    });

    res.json({ success: true, message: msg, form_approval: formApprovalObj });
  });

  app.post("/api/messages/:id/form-approval-decide", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });

    const msgIdx = (db.messages || []).findIndex((m: any) => m && m.id === req.params.id);
    if (msgIdx === -1) return res.status(404).json({ detail: "Pesan tidak ditemukan." });

    const msg = db.messages[msgIdx];
    if (!msg.form_approval) {
      return res.status(400).json({ detail: "Pesan ini bukan Approval Card." });
    }

    const appr = msg.form_approval;
    const approverIds: string[] = Array.isArray(appr.approver_ids) ? appr.approver_ids : [];
    const conv = (db.conversations || []).find((c: any) => c.id === msg.conversation_id);
    const convMembers: string[] = Array.isArray(conv?.member_ids)
      ? conv.member_ids
      : Array.isArray(conv?.members)
      ? conv.members
      : [];
    const isAdminOrSuper = ["super_admin", "workspace_admin"].includes(reqUser.role);
    const isAuthorizedApprover =
      isAdminOrSuper ||
      (approverIds.length > 0
        ? approverIds.includes(reqUser.user_id)
        : convMembers.includes(reqUser.user_id));
    if (!isAuthorizedApprover) {
      return res.status(403).json({
        detail: "Hanya pihak approver yang ditunjuk atau Admin yang dapat memberikan keputusan.",
      });
    }

    const rawDecision = req.body?.decision;
    const decision =
      rawDecision === "reject"
        ? "reject"
        : rawDecision === "unapprove"
        ? "unapprove"
        : "approve";
    const note = String(req.body?.note || "").trim().slice(0, 500);
    const nowIso = new Date().toISOString();

    const prevApprovals = Array.isArray(appr.approvals) ? appr.approvals : [];
    const prevRejections = Array.isArray(appr.rejections) ? appr.rejections : [];

    const nextApprovals = prevApprovals.filter(
      (a: any) => (typeof a === "string" ? a : a?.user_id) !== reqUser.user_id
    );
    const nextRejections = prevRejections.filter(
      (r: any) => (typeof r === "string" ? r : r?.user_id) !== reqUser.user_id
    );

    if (decision === "approve") {
      nextApprovals.push({
        user_id: reqUser.user_id,
        name: reqUser.name || "Approver",
        note,
        at: nowIso,
      });
    } else if (decision === "reject") {
      nextRejections.push({
        user_id: reqUser.user_id,
        name: reqUser.name || "Approver",
        note,
        at: nowIso,
      });
    }

    const totalNeeded = Math.max(1, approverIds.length || 1);
    const uniqueApprovedIds = Array.from(
      new Set(
        nextApprovals
          .map((a: any) => (typeof a === "string" ? a : a?.user_id))
          .filter((uid: any) => typeof uid === "string" && uid.length > 0)
      )
    );
    const approvedCount = Math.min(totalNeeded, uniqueApprovedIds.length);
    const progress = Math.min(100, Math.round((approvedCount / totalNeeded) * 100));
    const status =
      nextRejections.length > 0
        ? "rejected"
        : approvedCount >= totalNeeded
        ? "approved"
        : approvedCount > 0
        ? "partial"
        : "pending";

    msg.form_approval = {
      ...appr,
      approvals: nextApprovals,
      rejections: nextRejections,
      progress,
      status,
      updated_at: nowIso,
    };
    msg.updated_at = nowIso;
    db.messages[msgIdx] = msg;

    if (conv) {
      const convMsgs = (db.messages || []).filter((m: any) => m.conversation_id === conv.id && !m.deleted);
      const lastConvMsg = convMsgs[convMsgs.length - 1];
      if (lastConvMsg && lastConvMsg.id === msg.id) {
        conv.last_message_preview =
          status === "approved"
            ? `✓ ${appr.form_label}: ${appr.title} (100%)`
            : status === "rejected"
            ? `✕ ${appr.form_label}: ${appr.title} (Ditolak)`
            : `📋 ${appr.form_label}: ${appr.title} (${progress}%)`;
      }
    }

    saveDbToFile(true);
    broadcast({ type: "message:update", data: msg });
    broadcast({ type: "employee_archives:changed", data: { message_id: msg.id, status } });
    if (appr.form_type === "leave") {
      broadcast({ type: "hr:changed", user_id: appr.requester_id || msg.sender_id });
    }

    if (decision !== "unapprove" && appr.requester_id && appr.requester_id !== reqUser.user_id) {
      createNotification({
        user_id: appr.requester_id,
        title:
          decision === "approve"
            ? `${reqUser.name || "Approver"} menyetujui ${appr.form_label} (${progress}%)`
            : `${reqUser.name || "Approver"} menolak / minta revisi ${appr.form_label}`,
        body: note ? `${appr.title} · Catatan: "${note}"` : appr.title,
        type: "approval_decision",
        category: "messages",
        actor_id: reqUser.user_id,
        sender: sanitizeUser(reqUser),
        link: `/messages/${msg.conversation_id}`,
        conversation_id: msg.conversation_id,
      });
    }

    res.json({ success: true, message: msg, form_approval: msg.form_approval });
  });

  // ---------------------------------------------------------------------------
  // Arsip Dokumen Karyawan per Divisi (Lead+ & Approver Access)
  // Auto-syncs chat Form Approval cards + supports manual document archiving
  // ---------------------------------------------------------------------------
  const ARCHIVE_APPROVER_DEPT_OR_TITLE_RE =
    /\b(hr|hrd|human resource|people ops|finance|accounting|ga|general affair|procurement|legal|office manager|admin)\b/i;

  function inferServerUserOrgLevel(user: any): { level: string; rank: number } {
    const rankMap: Record<string, number> = {
      "C Level": 1,
      Direktur: 2,
      Manager: 3,
      Lead: 4,
      Staff: 5,
    };
    const explicit = normalizeEmployeeOrgLevel(user?.org_level);
    if (explicit && rankMap[explicit]) {
      return { level: explicit, rank: rankMap[explicit] };
    }
    const title = String(user?.job_title || "").toLowerCase();
    const role = String(user?.role || "").toLowerCase();
    if (/\b(ceo|cto|cfo|coo|cmo|cio|cpo|chro|chief|c-level|c level|founder|co-founder|president|komisaris|commissioner)\b/i.test(title)) {
      return { level: "C Level", rank: 1 };
    }
    if (/\b(direktur|director|vp|vice president|svp|evp|general manager|gm|head of)\b/i.test(title)) {
      return { level: "Direktur", rank: 2 };
    }
    if (/\b(manager|manajer|pm)\b/i.test(title) || role === "department_manager" || role === "project_manager") {
      return { level: "Manager", rank: 3 };
    }
    if (/\b(lead|leader|supervisor|spv|koordinator|coordinator|principal|head|senior)\b/i.test(title) || role === "workspace_admin") {
      return { level: "Lead", rank: 4 };
    }
    return { level: "Staff", rank: 5 };
  }

  function getEmployeeArchiveAccess(reqUser: any) {
    if (!reqUser?.user_id || reqUser.is_bot || reqUser.role === "assistant") {
      return { allowed: false, canViewAllDivisions: false, level: "Staff", rank: 5, department: "" };
    }
    const role = String(reqUser.role || "").toLowerCase();
    const isAdminRole = role === "super_admin" || role === "workspace_admin";
    const isHrSpecialRole = role === "hr";
    const isManagerRole = ["department_manager", "project_manager", "manager"].includes(role);
    const { level, rank } = inferServerUserOrgLevel(reqUser);
    const dept = String(reqUser.department || "").trim();
    const title = String(reqUser.job_title || "").trim();
    const isHrOrFinance = ARCHIVE_APPROVER_DEPT_OR_TITLE_RE.test(dept) || ARCHIVE_APPROVER_DEPT_OR_TITLE_RE.test(title);
    const isDirectManager = (db.users || []).some((u: any) => u && u.manager_id === reqUser.user_id);
    const isDesignatedApprover =
      Boolean(reqUser.can_approve || reqUser.archive_access) ||
      (db.messages || []).some(
        (m: any) =>
          m &&
          !m.deleted &&
          m.type === "form_approval" &&
          Array.isArray(m.form_approval?.approver_ids) &&
          m.form_approval.approver_ids.includes(reqUser.user_id)
      ) ||
      (db.employee_archives || []).some(
        (a: any) => a && Array.isArray(a.approver_ids) && a.approver_ids.includes(reqUser.user_id)
      );

    const allowed = isAdminRole || isHrSpecialRole || isManagerRole || rank <= 4 || isHrOrFinance || isDirectManager || isDesignatedApprover;
    const canViewAllDivisions = isAdminRole || isHrSpecialRole || rank <= 2 || isHrOrFinance;
    return {
      allowed,
      canViewAllDivisions,
      level,
      rank,
      department: dept || "Umum",
      isAdmin: isAdminRole,
      isHr: isHrSpecialRole,
      isDesignatedApprover,
    };
  }

  function parseRupiahNumeric(raw: any): number {
    if (typeof raw === "number" && Number.isFinite(raw)) return Math.max(0, raw);
    const s = String(raw || "").trim();
    if (!s) return 0;
    // Strip currency text & thousand separators (dots/commas before 3 digits)
    const cleaned = s.replace(/[^0-9.,]/g, "");
    if (!cleaned) return 0;
    const normalized = cleaned.replace(/\.(?=\d{3}(\D|$))/g, "").replace(/,(?=\d{3}(\D|$))/g, "").replace(",", ".");
    const num = Number(normalized);
    return Number.isFinite(num) && num > 0 ? Math.round(num) : 0;
  }

  function buildArchiveRefPrefix(category: string): string {
    if (category === "leave") return "IZN";
    if (category === "item_request") return "BRG";
    if (category === "reimbursement") return "RMB";
    return "ADM";
  }

  function buildUnifiedEmployeeArchives(reqUser: any) {
    const access = getEmployeeArchiveAccess(reqUser);
    const usersById = new Map<string, any>();
    for (const u of db.users || []) {
      if (u?.user_id) usersById.set(u.user_id, u);
    }

    const items: any[] = [];

    // 1. Auto-archived chat Form Approval cards
    const formMsgs = (db.messages || [])
      .filter((m: any) => m && !m.deleted && m.type === "form_approval" && m.form_approval)
      .sort((a: any, b: any) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime());

    const autoSeq: Record<string, number> = { leave: 0, item_request: 0, reimbursement: 0, other: 0 };
    for (const m of formMsgs) {
      const fa = m.form_approval;
      const cat = ["leave", "item_request", "reimbursement"].includes(fa.form_type) ? fa.form_type : "other";
      autoSeq[cat] = (autoSeq[cat] || 0) + 1;
      const refCode = `ARS-${buildArchiveRefPrefix(cat)}-${String(autoSeq[cat]).padStart(3, "0")}`;
      const empId = fa.requester_id || m.sender_id || "";
      const liveEmp = empId ? usersById.get(empId) : null;
      const division = String(liveEmp?.department || fa.requester_department || "Umum").trim() || "Umum";
      const fields = fa.fields && typeof fa.fields === "object" ? fa.fields : {};
      const attachments = Array.isArray(fa.attachments) && fa.attachments.length > 0
        ? fa.attachments
        : Array.isArray(fields.attachments)
        ? fields.attachments
        : [];
      const amountLabel = cat === "reimbursement"
        ? String(fields.amount || "").trim()
        : cat === "item_request"
        ? String(fields.estimated_price || "").trim()
        : "";
      const amountNumeric = parseRupiahNumeric(amountLabel);

      items.push({
        id: `appr_${m.id}`,
        source: "form_approval",
        message_id: m.id,
        conversation_id: m.conversation_id,
        ref_code: refCode,
        category: cat,
        sub_category: String(fields.category || fa.form_label || "").trim(),
        title: String(fa.title || fa.form_label || "Pengajuan").trim(),
        employee_id: empId,
        employee_name: liveEmp?.name || fa.requester_name || "Karyawan",
        employee_job_title: liveEmp?.job_title || fa.requester_job_title || "",
        division,
        status: fa.status || "pending",
        progress: Number(fa.progress || 0),
        approver_ids: Array.isArray(fa.approver_ids) ? fa.approver_ids : [],
        approvals: Array.isArray(fa.approvals) ? fa.approvals : [],
        rejections: Array.isArray(fa.rejections) ? fa.rejections : [],
        fields,
        attachments,
        amount_label: amountLabel,
        amount_numeric: amountNumeric,
        date_start: fields.start_date || fields.transaction_date || String(m.created_at || "").slice(0, 10),
        date_end: fields.end_date || fields.start_date || fields.transaction_date || String(m.created_at || "").slice(0, 10),
        duration_days: cat === "leave" ? Number(fields.duration_days || 1) : null,
        reason: String(fields.reason || "").trim(),
        archive_note: String(fa.archive_note || "").trim(),
        created_by: empId,
        created_at: fa.created_at || m.created_at,
        updated_at: fa.updated_at || m.updated_at || m.created_at,
      });
    }

    // 2. Manual Employee Archive entries
    if (!Array.isArray(db.employee_archives)) db.employee_archives = [];
    const manualList = [...db.employee_archives].sort(
      (a: any, b: any) => new Date(a?.created_at || 0).getTime() - new Date(b?.created_at || 0).getTime()
    );
    const manualSeq: Record<string, number> = { leave: 0, item_request: 0, reimbursement: 0, other: 0 };
    for (const rec of manualList) {
      if (!rec || !rec.id) continue;
      const cat = ["leave", "item_request", "reimbursement", "other"].includes(rec.category) ? rec.category : "other";
      manualSeq[cat] = (manualSeq[cat] || 0) + 1;
      const liveEmp = rec.employee_id ? usersById.get(rec.employee_id) : null;
      const division = String(rec.division || liveEmp?.department || "Umum").trim() || "Umum";
      const amountLabel = String(rec.amount_label || rec.fields?.amount || rec.fields?.estimated_price || "").trim();
      const amountNumeric = parseRupiahNumeric(rec.amount_numeric ?? amountLabel);

      items.push({
        ...rec,
        source: "manual",
        ref_code: rec.ref_code || `ARS-${buildArchiveRefPrefix(cat)}-M${String(manualSeq[cat]).padStart(2, "0")}`,
        category: cat,
        employee_name: liveEmp?.name || rec.employee_name || "Karyawan",
        employee_job_title: liveEmp?.job_title || rec.employee_job_title || "",
        division,
        status: rec.status || "approved",
        progress: rec.status === "approved" ? 100 : Number(rec.progress || 0),
        approver_ids: Array.isArray(rec.approver_ids) ? rec.approver_ids : [],
        approvals: Array.isArray(rec.approvals) ? rec.approvals : [],
        rejections: Array.isArray(rec.rejections) ? rec.rejections : [],
        fields: rec.fields && typeof rec.fields === "object" ? rec.fields : {},
        attachments: Array.isArray(rec.attachments) ? rec.attachments : [],
        amount_label: amountLabel,
        amount_numeric: amountNumeric,
      });
    }

    // Scope by access level
    const userDeptLower = String(access.department || "").toLowerCase();
    const visibleItems = access.canViewAllDivisions
      ? items
      : items.filter((it) => {
          const sameDiv = userDeptLower && String(it.division || "").toLowerCase() === userDeptLower;
          const isAppr = Array.isArray(it.approver_ids) && it.approver_ids.includes(reqUser.user_id);
          const isCreator = it.created_by === reqUser.user_id || it.employee_id === reqUser.user_id;
          return sameDiv || isAppr || isCreator;
        });

    // Sort newest first
    visibleItems.sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );

    // Build known divisions list (from workspace users + visible archive items)
    const divisionSet = new Set<string>();
    if (access.canViewAllDivisions) {
      for (const u of db.users || []) {
        if (!u || u.is_bot || u.role === "assistant") continue;
        const d = String(u.department || "").trim();
        if (d) divisionSet.add(d);
      }
      for (const b of db.boards || []) {
        const d = String(b?.department || "").trim();
        if (d && !/^(semua divisi|all|kolaborasi)$/i.test(d)) divisionSet.add(d);
      }
    } else if (access.department) {
      divisionSet.add(access.department);
    }
    for (const it of visibleItems) {
      if (it.division) divisionSet.add(it.division);
    }
    const divisions = Array.from(divisionSet).sort((a, b) => a.localeCompare(b));

    return { access, divisions, items: visibleItems };
  }

  app.get("/api/employee-archives", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const access = getEmployeeArchiveAccess(reqUser);
    if (!access.allowed) {
      return res.status(403).json({
        detail: "Akses Arsip Dokumen khusus untuk level Lead ke atas atau pihak approver.",
      });
    }
    const result = buildUnifiedEmployeeArchives(reqUser);
    res.json(result);
  });

  app.post("/api/employee-archives", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const access = getEmployeeArchiveAccess(reqUser);
    if (!access.allowed) {
      return res.status(403).json({
        detail: "Hanya level Lead ke atas atau pihak approver yang dapat mengarsipkan dokumen.",
      });
    }

    const body = req.body || {};
    const category = ["leave", "item_request", "reimbursement", "other"].includes(body.category)
      ? body.category
      : "other";
    const title = String(body.title || "").trim();
    if (!title) {
      return res.status(400).json({ detail: "Judul / perihal dokumen wajib diisi." });
    }

    const empUser = body.employee_id
      ? (db.users || []).find((u: any) => u && u.user_id === body.employee_id)
      : null;
    const division = String(body.division || empUser?.department || reqUser.department || "Umum").trim() || "Umum";
    if (!access.canViewAllDivisions && division.toLowerCase() !== String(access.department || "").toLowerCase()) {
      return res.status(403).json({
        detail: `Anda hanya dapat mengarsipkan dokumen untuk divisi ${access.department}.`,
      });
    }

    const status = ["approved", "pending", "rejected"].includes(body.status) ? body.status : "approved";
    const nowIso = new Date().toISOString();
    const rawApprovers = Array.isArray(body.approver_ids) ? body.approver_ids : [];
    const approverIds = Array.from(
      new Set(
        (rawApprovers.length > 0 ? rawApprovers : [reqUser.user_id])
          .map((x: any) => String(x || "").trim())
          .filter(Boolean)
      )
    );

    const approvals = status === "approved"
      ? [{ user_id: reqUser.user_id, name: reqUser.name || "Approver", note: String(body.archive_note || "Diarsipkan & disetujui").trim(), at: nowIso }]
      : [];
    const rejections = status === "rejected"
      ? [{ user_id: reqUser.user_id, name: reqUser.name || "Approver", note: String(body.archive_note || "Ditolak").trim(), at: nowIso }]
      : [];

    const rawAttachments = Array.isArray(body.attachments) ? body.attachments : [];
    const cleanAttachments = rawAttachments
      .filter((a: any) => a && typeof a.id === "string" && a.id.trim().length > 0)
      .slice(0, 12)
      .map((a: any) => ({
        id: String(a.id).trim(),
        name: String(a.name || "Lampiran").trim(),
        content_type: String(a.content_type || ""),
        size: Number(a.size) || 0,
      }));

    if (!Array.isArray(db.employee_archives)) db.employee_archives = [];
    const sameCatCount = db.employee_archives.filter((x: any) => x && x.category === category).length + 1;
    const refCode = String(body.ref_code || "").trim() || `ARS-${buildArchiveRefPrefix(category)}-M${String(sameCatCount).padStart(3, "0")}`;

    const amountLabel = String(body.amount_label || body.amount || "").trim();
    const amountNumeric = parseRupiahNumeric(amountLabel);
    const dateStart = String(body.date_start || nowIso.slice(0, 10)).slice(0, 10);
    const dateEnd = String(body.date_end || dateStart).slice(0, 10);
    let durationDays: number | null = null;
    if (category === "leave") {
      const sMs = new Date(dateStart).getTime();
      const eMs = new Date(dateEnd).getTime();
      durationDays = !Number.isNaN(sMs) && !Number.isNaN(eMs) ? Math.max(1, Math.round((eMs - sMs) / 86400000) + 1) : 1;
    }

    const baseFields = body.fields && typeof body.fields === "object" ? { ...body.fields } : {};
    if (category === "leave") {
      const leaveCat = String(body.sub_category || baseFields.leave_category || baseFields.category || title || "Cuti Tahunan").trim();
      baseFields.leave_category = leaveCat;
      baseFields.category = leaveCat;
      baseFields.start_date = dateStart;
      baseFields.end_date = dateEnd;
      baseFields.duration_days = durationDays || 1;
      baseFields.days = durationDays || 1;
    }

    const record = {
      id: `arch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      source: "manual",
      ref_code: refCode,
      category,
      sub_category: String(body.sub_category || "").trim(),
      title,
      employee_id: empUser?.user_id || String(body.employee_id || "").trim() || reqUser.user_id,
      employee_name: empUser?.name || String(body.employee_name || "").trim() || reqUser.name || "Karyawan",
      employee_job_title: empUser?.job_title || "",
      division,
      status,
      progress: status === "approved" ? 100 : 0,
      approver_ids: approverIds,
      approvals,
      rejections,
      fields: baseFields,
      attachments: cleanAttachments,
      amount_label: amountLabel,
      amount_numeric: amountNumeric,
      date_start: dateStart,
      date_end: dateEnd,
      duration_days: durationDays,
      reason: String(body.reason || "").trim().slice(0, 1500),
      archive_note: String(body.archive_note || "").trim().slice(0, 500),
      created_by: reqUser.user_id,
      created_by_name: reqUser.name || "Approver",
      created_at: nowIso,
      updated_at: nowIso,
    };

    db.employee_archives.unshift(record);
    saveDbToFile(true);
    broadcast({ type: "employee_archives:changed", data: record });
    if (category === "leave") {
      broadcast({ type: "hr:changed", user_id: record.employee_id });
    }
    res.status(201).json(record);
  });

  app.post("/api/employee-archives/:id/decide", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const access = getEmployeeArchiveAccess(reqUser);
    if (!access.allowed) {
      return res.status(403).json({ detail: "Akses ditolak." });
    }

    if (!Array.isArray(db.employee_archives)) db.employee_archives = [];
    const idx = db.employee_archives.findIndex((x: any) => x && x.id === req.params.id);
    if (idx === -1) return res.status(404).json({ detail: "Arsip dokumen tidak ditemukan." });

    const rec = db.employee_archives[idx];
    const approverIds: string[] = Array.isArray(rec.approver_ids) ? rec.approver_ids : [];
    const isAuthorized = access.isAdmin || access.canViewAllDivisions || approverIds.includes(reqUser.user_id);
    if (!isAuthorized) {
      return res.status(403).json({ detail: "Hanya approver yang ditunjuk atau pimpinan terkait yang dapat memutuskan." });
    }

    const decision = req.body?.decision === "reject" ? "reject" : "approve";
    const note = String(req.body?.note || "").trim().slice(0, 500);
    const nowIso = new Date().toISOString();

    const nextApprovals = (Array.isArray(rec.approvals) ? rec.approvals : []).filter((a: any) => a?.user_id !== reqUser.user_id);
    const nextRejections = (Array.isArray(rec.rejections) ? rec.rejections : []).filter((r: any) => r?.user_id !== reqUser.user_id);

    if (decision === "approve") {
      nextApprovals.push({ user_id: reqUser.user_id, name: reqUser.name || "Approver", note, at: nowIso });
    } else {
      nextRejections.push({ user_id: reqUser.user_id, name: reqUser.name || "Approver", note, at: nowIso });
    }

    const totalNeeded = Math.max(1, approverIds.length || 1);
    const approvedCount = Math.min(totalNeeded, nextApprovals.length);
    const progress = Math.min(100, Math.round((approvedCount / totalNeeded) * 100));
    const status = nextRejections.length > 0 ? "rejected" : approvedCount >= totalNeeded ? "approved" : approvedCount > 0 ? "partial" : "pending";

    db.employee_archives[idx] = {
      ...rec,
      approvals: nextApprovals,
      rejections: nextRejections,
      progress,
      status,
      updated_at: nowIso,
    };
    saveDbToFile(true);
    broadcast({ type: "employee_archives:changed", data: db.employee_archives[idx] });
    if (rec.category === "leave") {
      broadcast({ type: "hr:changed", user_id: rec.employee_id });
    }

    if (rec.employee_id && rec.employee_id !== reqUser.user_id) {
      createNotification({
        user_id: rec.employee_id,
        title: decision === "approve"
          ? `${reqUser.name || "Approver"} menyetujui arsip ${rec.title}`
          : `${reqUser.name || "Approver"} menolak arsip ${rec.title}`,
        body: note ? `Catatan: "${note}"` : `Status: ${status === "approved" ? "Disetujui" : "Ditolak"}`,
        type: "approval_decision",
        category: "system",
        actor_id: reqUser.user_id,
        sender: sanitizeUser(reqUser),
        link: "/archives",
      });
    }

    res.json({ success: true, item: db.employee_archives[idx] });
  });

  app.delete("/api/employee-archives/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const access = getEmployeeArchiveAccess(reqUser);
    if (!access.allowed) return res.status(403).json({ detail: "Akses ditolak." });

    if (!Array.isArray(db.employee_archives)) db.employee_archives = [];
    const idx = db.employee_archives.findIndex((x: any) => x && x.id === req.params.id);
    if (idx === -1) return res.status(404).json({ detail: "Dokumen arsip manual tidak ditemukan." });

    const rec = db.employee_archives[idx];
    if (!access.isAdmin && rec.created_by !== reqUser.user_id) {
      return res.status(403).json({ detail: "Hanya pengarsip dokumen ini atau Admin yang dapat menghapusnya." });
    }

    db.employee_archives.splice(idx, 1);
    saveDbToFile(true);
    broadcast({ type: "employee_archives:changed", deleted_id: req.params.id });
    if (rec.category === "leave") {
      broadcast({ type: "hr:changed", user_id: rec.employee_id });
    }
    res.json({ success: true });
  });

  app.get("/api/workspace", (req, res) => {
    ensureWorkspaceCheckpointTemplates();
    res.json(db.workspace);
  });

  const handleWorkspaceUpdate = (req: any, res: any) => {
    const reqUser = getReqUser(req);
    if (!reqUser) {
      return res.status(401).json({ detail: "Autentikasi diperlukan untuk mengubah pengaturan workspace." });
    }
    const touchesSuperAdminOnly =
      req.body?.marketplace_enabled !== undefined ||
      req.body?.marketplace_config !== undefined ||
      req.body?.notification_sound_config !== undefined ||
      req.body?.sidebar_order !== undefined;
    if (touchesSuperAdminOnly && reqUser.role !== "super_admin") {
      return res.status(403).json({
        detail: "Hanya Super Admin yang dapat mengubah suara notifikasi kustom, urutan menu sidebar, dan pengaturan Marketplace.",
      });
    }
    const touchesAdminCopywriting = req.body?.custom_copywriting !== undefined;
    if (touchesAdminCopywriting && !["super_admin", "workspace_admin"].includes(reqUser.role)) {
      return res.status(403).json({
        detail: "Hanya Super Admin atau Workspace Admin yang dapat mengubah copywriting aplikasi.",
      });
    }
    const touchesAccessPolicy =
      req.body?.allowed_domains !== undefined ||
      req.body?.auto_join_domain !== undefined ||
      req.body?.require_approval !== undefined;
    if (touchesAccessPolicy && !["super_admin", "workspace_admin"].includes(reqUser.role)) {
      return res.status(403).json({
        detail: "Hanya Super Admin atau Workspace Admin yang dapat mengubah kebijakan domain & approval masuk.",
      });
    }

    const oldMarketplaceEnabled = db.workspace?.marketplace_enabled !== false;
    const oldDivisions = Array.isArray(db.workspace.divisions) ? [...db.workspace.divisions] : [];
    const nextPayload = { ...req.body };
    if (nextPayload.allowed_domains !== undefined) {
      const rawDomList = Array.isArray(nextPayload.allowed_domains)
        ? nextPayload.allowed_domains
        : String(nextPayload.allowed_domains || "").split(",");
      nextPayload.allowed_domains = Array.from(
        new Set(
          rawDomList
            .flatMap((d: any) => String(d || "").split(","))
            .map((d: string) => d.trim().toLowerCase().replace(/^@+/, ""))
            .filter(Boolean)
        )
      );
    }
    if (nextPayload.marketplace_config && typeof nextPayload.marketplace_config === "object") {
      nextPayload.marketplace_config = {
        ...(db.workspace?.marketplace_config || {}),
        ...nextPayload.marketplace_config,
      };
    }
    if (nextPayload.marketplace_enabled !== undefined) {
      nextPayload.marketplace_enabled = Boolean(nextPayload.marketplace_enabled);
    }
    if (nextPayload.sidebar_order !== undefined) {
      if (nextPayload.sidebar_order === null) {
        nextPayload.sidebar_order = [];
      } else if (Array.isArray(nextPayload.sidebar_order)) {
        nextPayload.sidebar_order = Array.from(
          new Set(
            nextPayload.sidebar_order
              .map((id: any) => String(id || "").trim())
              .filter((id: string) => /^[a-z0-9_-]{1,40}$/i.test(id))
          )
        ).slice(0, 30);
      } else {
        delete nextPayload.sidebar_order;
      }
    }

    db.workspace = { ...db.workspace, ...nextPayload };
    if (req.body.name && !req.body.brand_name) db.workspace.brand_name = req.body.name;
    if (req.body.brand_name && !req.body.name) db.workspace.name = req.body.brand_name;

    // Auto-approve any pending accounts whose domain matches allowed_domains when auto_join_domain is enabled
    let autoApprovedAnyRequest = false;
    if (db.workspace?.auto_join_domain !== false) {
      (db.users || []).forEach((u: any) => {
        if (u && u.status === "pending" && u.email) {
          const cleanMail = String(u.email).toLowerCase().trim();
          const dom = cleanMail.split("@")[1] || "";
          if (dom && isAllowedCompanyDomain(dom)) {
            u.status = "active";
            if (autoApprovePendingAccessRequestsForEmail(cleanMail)) {
              autoApprovedAnyRequest = true;
            }
          }
        }
      });
    }
    if (autoApprovedAnyRequest) {
      broadcast({ type: "access_requests:changed" });
    }

    if (nextPayload.marketplace_enabled !== undefined && nextPayload.marketplace_enabled !== oldMarketplaceEnabled && reqUser) {
      db.audit_logs = db.audit_logs || [];
      db.audit_logs.unshift({
        id: `log_mkt_${Date.now()}`,
        actor_id: reqUser.user_id,
        actor_name: reqUser.name || "Super Admin",
        action: nextPayload.marketplace_enabled
          ? "mengaktifkan fitur Marketplace Employee"
          : "menonaktifkan fitur Marketplace Employee",
        created_at: new Date().toISOString(),
      });
    }
    if (req.body?.sidebar_order !== undefined && reqUser) {
      db.audit_logs = db.audit_logs || [];
      db.audit_logs.unshift({
        id: `log_nav_${Date.now()}`,
        actor_id: reqUser.user_id,
        actor_name: reqUser.name || "Super Admin",
        action: "memperbarui urutan menu sidebar workspace",
        created_at: new Date().toISOString(),
      });
    }

    // If divisions were updated in Settings, sync them with Organization Units and Official Department Groups
    if (Array.isArray(req.body.divisions)) {
      const nextDivs = Array.from(
        new Set(req.body.divisions.map((d: any) => String(d || "").trim()).filter(Boolean))
      ) as string[];
      db.workspace.divisions = nextDivs;

      // Handle renamed division if count is identical and 1 item changed
      if (oldDivisions.length === nextDivs.length) {
        oldDivisions.forEach((oldD, i) => {
          const newD = nextDivs[i];
          if (oldD && newD && oldD !== newD) {
            (db.org_units || []).forEach((u: any) => {
              if ((u.division || u.name || "").toLowerCase() === oldD.toLowerCase()) {
                if (u.name === u.division || u.name === oldD) u.name = newD;
                u.division = newD;
              }
            });
            (db.users || []).forEach((usr: any) => {
              if ((usr.department || "").toLowerCase() === oldD.toLowerCase()) {
                usr.department = newD;
              }
            });
            [db.groups, db.conversations].forEach((list) => {
              (list || []).forEach((grp: any) => {
                if (grp && String(grp.name || "").toLowerCase() === oldD.toLowerCase() && (grp.group_type === "department" || grp.is_verified)) {
                  grp.name = newD;
                  grp.description = `Official channel for ${newD} department discussions`;
                }
              });
            });
          }
        });
      }

      syncDivisionsToOrgUnits(nextDivs, { removeMissing: true });
    }

    const circleBot = db.users.find((u: any) => u.user_id === "user_circle_assistant");
    if (circleBot) {
      if (db.workspace.assistant_name) circleBot.name = db.workspace.assistant_name;
      if (req.body.assistant_avatar !== undefined) {
        const botAvatar = db.workspace.assistant_avatar || "https://api.dicebear.com/7.x/bottts/svg?seed=AsliWorkspace&backgroundColor=FF5364";
        circleBot.avatar = botAvatar;
        circleBot.picture = botAvatar;
      }
    }
    db.workspace.app_name = "ASLIWORKSPACE";
    const activeSlug = roomAls.getStore()?.slug || DEFAULT_ROOM_SLUG;
    const activeMeta = saas.roomsMeta[activeSlug];
    if (activeMeta) {
      activeMeta.name = String(db.workspace.name || activeMeta.name);
      activeMeta.brand_name = String(db.workspace.brand_name || db.workspace.name || activeMeta.brand_name);
      if (req.body?.custom_domain !== undefined) {
        activeMeta.custom_domain = String(req.body.custom_domain || "").trim();
      }
      saas.savePlatformState();
    }
    saveDbToFile(true);
    broadcast({ type: "workspace:changed", data: db.workspace });
    broadcast({ type: "workspace:updated", data: db.workspace });
    if (req.body?.marketplace_enabled !== undefined || req.body?.marketplace_config !== undefined) {
      broadcast({
        type: "marketplace:changed",
        enabled: db.workspace?.marketplace_enabled !== false,
      });
    }
    broadcast({ type: "org:changed", units: db.org_units });
    broadcast({ type: "groups:changed" });
    broadcast({ type: "conversations:changed" });
    broadcast({ type: "users:changed" });
    res.json(db.workspace);
  };
  app.patch("/api/workspace", handleWorkspaceUpdate);
  app.put("/api/workspace", handleWorkspaceUpdate);

  // Shared Checkpoint Preset Templates (per-division & Board Project scopes; creator-only edit/delete in Board Project)
  app.get("/api/workspace/checkpoint-templates", (req, res) => {
    const reqUser = getReqUser(req);
    const allTemplates = ensureWorkspaceCheckpointTemplates();
    if (!reqUser) {
      return res.json({
        templates: [],
        deleted_ids: db.workspace.deleted_checkpoint_template_ids || [],
      });
    }
    const ctx = resolveCheckpointTemplateContext(reqUser, {
      department: req.query?.department,
      board_id: req.query?.board_id,
      project_id: req.query?.project_id,
      is_project_board: req.query?.is_project_board,
    });
    const scopedTemplates = filterCheckpointTemplatesForContext(allTemplates, ctx);
    res.json({
      department: ctx.effectiveDept,
      is_project_board: ctx.isProjectBoard,
      board_id: ctx.boardId || null,
      project_id: ctx.projectId || null,
      templates: scopedTemplates,
      deleted_ids: db.workspace.deleted_checkpoint_template_ids || [],
    });
  });

  app.post("/api/workspace/checkpoint-templates", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser) {
      return res.status(401).json({ detail: "Autentikasi diperlukan." });
    }
    ensureWorkspaceCheckpointTemplates();
    const cleanLabel = String(req.body?.label || "").trim();
    const cleanItems = (Array.isArray(req.body?.items) ? req.body.items : [])
      .map((x: any) => String(x || "").trim())
      .filter(Boolean);
    if (!cleanLabel) {
      return res.status(400).json({ detail: "Nama template wajib diisi." });
    }
    if (cleanItems.length === 0) {
      return res.status(400).json({ detail: "Tambahkan minimal 1 tahap checkpoint untuk template." });
    }

    const ctx = resolveCheckpointTemplateContext(reqUser, req.body || {});
    const reqScope = normalizeCheckpointTplScope(req.body?.scope);
    if (reqScope === "project") {
      if (!ctx.isProjectBoard || (!ctx.boardId && !ctx.projectId)) {
        return res.status(400).json({
          detail: "Template khusus Board Project hanya dapat dibuat di dalam Board Project.",
        });
      }
      if (!ctx.hasBoardAccess) {
        return res.status(403).json({
          detail: "Anda tidak memiliki akses untuk membuat template di Board Project ini.",
        });
      }
    }

    const nowIso = new Date().toISOString();
    const tplId = String(req.body?.id || `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`).trim();
    const creatorName = String(reqUser.name || "").trim();
    const newTpl: any = {
      id: tplId,
      label: cleanLabel,
      items: cleanItems,
      scope: reqScope,
      department: reqScope === "project" ? ctx.userDept : ctx.effectiveDept,
      ...(reqScope === "project" && ctx.boardId ? { board_id: ctx.boardId } : {}),
      ...(reqScope === "project" && ctx.projectId ? { project_id: ctx.projectId } : {}),
      ...(reqScope === "project" && ctx.boardName ? { board_name: ctx.boardName } : {}),
      created_by: reqUser.user_id,
      ...(creatorName ? { created_by_name: creatorName } : {}),
      updated_by: reqUser.user_id,
      updated_at: nowIso,
    };

    const list = Array.isArray(db.workspace.checkpoint_templates)
      ? [...db.workspace.checkpoint_templates]
      : [];
    const existingIdx = list.findIndex((t: any) => t && t.id === tplId);
    if (existingIdx >= 0) {
      const existing = list[existingIdx];
      const existingOwner = String(existing?.created_by || "").trim();
      const existingScope = normalizeCheckpointTplScope(existing?.scope);
      const existingDept = normalizeCheckpointTplDept(existing?.department || "Umum").toLowerCase();
      if (existingScope !== reqScope) {
        return res.status(403).json({
          detail: "Scope template tidak dapat ditimpa.",
        });
      }
      if (existingScope === "division" && existingDept && existingDept !== ctx.effectiveDept.toLowerCase()) {
        return res.status(403).json({
          detail: "Template ini milik divisi lain dan tidak dapat ditimpa.",
        });
      }
      if (existingOwner && existingOwner !== String(reqUser.user_id || "").trim()) {
        return res.status(403).json({
          detail: "Template ini dibuat oleh user lain dan tidak dapat ditimpa.",
        });
      }
      list[existingIdx] = {
        ...existing,
        ...newTpl,
        department: existing?.department || newTpl.department,
        created_by: existingOwner || reqUser.user_id,
        created_by_name: existing?.created_by_name || creatorName,
      };
    } else {
      list.push(newTpl);
    }

    // Un-tombstone if previously deleted
    db.deleted_checkpoint_template_ids = (db.deleted_checkpoint_template_ids || []).filter(
      (id: string) => id !== tplId
    );
    db.workspace.deleted_checkpoint_template_ids = db.deleted_checkpoint_template_ids;
    db.workspace.checkpoint_templates = list;
    db.workspace.checkpoint_templates_initialized = true;

    saveDbToFile(true);
    broadcast({
      type: "checkpoint_templates:changed",
      templates: db.workspace.checkpoint_templates,
      deleted_ids: db.workspace.deleted_checkpoint_template_ids,
    });
    broadcast({ type: "workspace:updated", data: db.workspace });
    broadcast({ type: "workspace:changed", data: db.workspace });

    const scopedTemplates = filterCheckpointTemplatesForContext(db.workspace.checkpoint_templates, ctx);
    res.json({
      department: ctx.effectiveDept,
      is_project_board: ctx.isProjectBoard,
      template: newTpl,
      templates: scopedTemplates,
      deleted_ids: db.workspace.deleted_checkpoint_template_ids,
    });
  });

  const handleUpdateCheckpointTemplate = (req: any, res: any) => {
    const reqUser = getReqUser(req);
    if (!reqUser) {
      return res.status(401).json({ detail: "Autentikasi diperlukan." });
    }
    ensureWorkspaceCheckpointTemplates();
    const targetId = String(req.params.id || "").trim();
    const oldLabel = String(req.body?.old_label || "").trim().toLowerCase();
    const cleanLabel = String(req.body?.label || "").trim();
    const cleanItems = (Array.isArray(req.body?.items) ? req.body.items : [])
      .map((x: any) => String(x || "").trim())
      .filter(Boolean);
    if (!cleanLabel) {
      return res.status(400).json({ detail: "Nama template wajib diisi." });
    }
    if (cleanItems.length === 0) {
      return res.status(400).json({ detail: "Tambahkan minimal 1 tahap checkpoint untuk template." });
    }

    const ctx = resolveCheckpointTemplateContext(reqUser, req.body || {});
    const deptKey = ctx.effectiveDept.toLowerCase();
    const reqUserId = String(reqUser.user_id || "").trim();

    const list = Array.isArray(db.workspace.checkpoint_templates)
      ? [...db.workspace.checkpoint_templates]
      : [];
    let idx = list.findIndex((t: any) => t && String(t.id) === targetId);
    if (idx < 0) {
      idx = list.findIndex(
        (t: any) =>
          t &&
          normalizeCheckpointTplScope(t.scope) === "division" &&
          normalizeCheckpointTplDept(t.department || "Umum").toLowerCase() === deptKey &&
          ((oldLabel && String(t.label || "").trim().toLowerCase() === oldLabel) ||
            String(t.label || "").trim().toLowerCase() === targetId.toLowerCase())
      );
    }
    if (idx < 0) {
      idx = list.findIndex(
        (t: any) =>
          t &&
          ((oldLabel && String(t.label || "").trim().toLowerCase() === oldLabel) ||
            String(t.label || "").trim().toLowerCase() === targetId.toLowerCase())
      );
    }

    const nowIso = new Date().toISOString();
    let updatedTpl: any;
    if (idx >= 0) {
      const existing = list[idx];
      const existingScope = normalizeCheckpointTplScope(existing?.scope);
      const tplDept = normalizeCheckpointTplDept(existing?.department || "Umum");
      const existingOwner = String(existing?.created_by || "").trim();

      if (existingScope === "project" || ctx.isProjectBoard) {
        if (!existingOwner || existingOwner !== reqUserId) {
          const ownerUser = existingOwner ? (db.users || []).find((u: any) => u.user_id === existingOwner) : null;
          const ownerName = String(existing?.created_by_name || ownerUser?.name || "").trim();
          return res.status(403).json({
            detail: existingOwner
              ? `Tidak dapat mengubah. Hanya pembuat template (${ownerName || "user terkait"}) yang dapat mengedit template ini.`
              : "Template bersama/bawaan ini hanya dapat digunakan di Board Project dan tidak dapat diubah.",
          });
        }
      } else if (!ctx.isAdminRole && tplDept && tplDept.toLowerCase() !== deptKey) {
        return res.status(403).json({
          detail: `Template ini milik divisi ${tplDept} dan tidak dapat diubah dari divisi Anda.`,
        });
      }

      const nextScope = req.body?.scope
        ? normalizeCheckpointTplScope(req.body.scope)
        : existingScope;
      if (nextScope === "project" && (!ctx.isProjectBoard || (!ctx.boardId && !ctx.projectId && !existing?.board_id && !existing?.project_id))) {
        return res.status(400).json({
          detail: "Scope Board Project hanya berlaku di dalam Board Project.",
        });
      }

      const nextBoardId =
        nextScope === "project" ? ctx.boardId || existing?.board_id || null : null;
      const nextProjectId =
        nextScope === "project" ? ctx.projectId || existing?.project_id || null : null;
      const nextBoardName =
        nextScope === "project" ? ctx.boardName || existing?.board_name || null : null;

      updatedTpl = {
        ...existing,
        label: cleanLabel,
        items: cleanItems,
        scope: nextScope,
        department: nextScope === "project" ? (ctx.userDept || tplDept || "Umum") : (tplDept || ctx.effectiveDept),
        ...(nextBoardId ? { board_id: nextBoardId } : {}),
        ...(nextProjectId ? { project_id: nextProjectId } : {}),
        ...(nextBoardName ? { board_name: nextBoardName } : {}),
        updated_by: reqUser.user_id,
        updated_at: nowIso,
      };
      if (nextScope === "division") {
        delete updatedTpl.board_id;
        delete updatedTpl.project_id;
        delete updatedTpl.board_name;
      }
      list[idx] = updatedTpl;
    } else {
      const nextScope = normalizeCheckpointTplScope(req.body?.scope);
      if (nextScope === "project" && (!ctx.isProjectBoard || !ctx.hasBoardAccess)) {
        return res.status(403).json({
          detail: "Anda tidak memiliki akses ke Board Project ini.",
        });
      }
      updatedTpl = {
        id: targetId || `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label: cleanLabel,
        items: cleanItems,
        scope: nextScope,
        department: nextScope === "project" ? ctx.userDept : ctx.effectiveDept,
        ...(nextScope === "project" && ctx.boardId ? { board_id: ctx.boardId } : {}),
        ...(nextScope === "project" && ctx.projectId ? { project_id: ctx.projectId } : {}),
        ...(nextScope === "project" && ctx.boardName ? { board_name: ctx.boardName } : {}),
        created_by: reqUser.user_id,
        ...(reqUser.name ? { created_by_name: String(reqUser.name).trim() } : {}),
        updated_by: reqUser.user_id,
        updated_at: nowIso,
      };
      list.push(updatedTpl);
    }
    db.workspace.checkpoint_templates = list;
    db.workspace.checkpoint_templates_initialized = true;

    saveDbToFile(true);
    broadcast({
      type: "checkpoint_templates:changed",
      templates: db.workspace.checkpoint_templates,
      deleted_ids: db.workspace.deleted_checkpoint_template_ids,
    });
    broadcast({ type: "workspace:updated", data: db.workspace });
    broadcast({ type: "workspace:changed", data: db.workspace });

    const scopedTemplates = filterCheckpointTemplatesForContext(db.workspace.checkpoint_templates, ctx);
    res.json({
      department: ctx.effectiveDept,
      is_project_board: ctx.isProjectBoard,
      template: updatedTpl,
      templates: scopedTemplates,
      deleted_ids: db.workspace.deleted_checkpoint_template_ids,
    });
  };
  app.put("/api/workspace/checkpoint-templates/:id", handleUpdateCheckpointTemplate);
  app.patch("/api/workspace/checkpoint-templates/:id", handleUpdateCheckpointTemplate);

  app.delete("/api/workspace/checkpoint-templates/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser) {
      return res.status(401).json({ detail: "Autentikasi diperlukan." });
    }
    ensureWorkspaceCheckpointTemplates();
    const targetId = String(req.params.id || "").trim();
    const queryLabel = String(req.query?.label || "").trim().toLowerCase();
    const ctx = resolveCheckpointTemplateContext(reqUser, {
      department: req.query?.department,
      board_id: req.query?.board_id,
      project_id: req.query?.project_id,
      is_project_board: req.query?.is_project_board,
    });
    const deptKey = ctx.effectiveDept.toLowerCase();

    const list = Array.isArray(db.workspace.checkpoint_templates)
      ? db.workspace.checkpoint_templates
      : [];
    const matchesTemplate = (t: any) => {
      if (!t) return false;
      const tid = String(t.id || "").trim();
      if (targetId && tid === targetId) return true;
      const tScope = normalizeCheckpointTplScope(t.scope);
      if (tScope === "project") {
        if (!ctx.isProjectBoard) return false;
        const sameBoard =
          (ctx.boardId && t.board_id === ctx.boardId) ||
          (ctx.projectId && t.project_id === ctx.projectId);
        if (!sameBoard) return false;
      } else {
        const tDept = normalizeCheckpointTplDept(t.department || "Umum").toLowerCase();
        if (tDept !== deptKey) return false;
      }
      const tlabel = String(t.label || "").trim().toLowerCase();
      return Boolean(
        (targetId && tlabel === targetId.toLowerCase()) ||
          (queryLabel && tlabel === queryLabel)
      );
    };

    const matchedTemplates = list.filter(matchesTemplate);
    if (matchedTemplates.length === 0) {
      return res.status(404).json({ detail: "Template checkpoint tidak ditemukan." });
    }

    const reqUserId = String(reqUser.user_id || "").trim();
    const unauthorizedScopeTpl = matchedTemplates.find((t: any) => {
      const tScope = normalizeCheckpointTplScope(t?.scope);
      if (tScope === "project") {
        return !ctx.hasBoardAccess;
      }
      const tDept = normalizeCheckpointTplDept(t?.department || "Umum").toLowerCase();
      return !ctx.isAdminRole && Boolean(tDept && tDept !== deptKey);
    });
    if (unauthorizedScopeTpl) {
      return res.status(403).json({
        detail:
          normalizeCheckpointTplScope(unauthorizedScopeTpl?.scope) === "project"
            ? "Anda tidak memiliki akses ke Board Project ini."
            : `Template ini milik divisi ${unauthorizedScopeTpl.department || "lain"} dan tidak dapat dihapus dari divisi Anda.`,
      });
    }

    const unauthorizedTpl = matchedTemplates.find((t: any) => {
      const ownerId = String(t?.created_by || "").trim();
      return !ownerId || ownerId !== reqUserId;
    });
    if (unauthorizedTpl) {
      const ownerId = String(unauthorizedTpl?.created_by || "").trim();
      const ownerUser = ownerId ? (db.users || []).find((u: any) => u.user_id === ownerId) : null;
      const ownerName = String(unauthorizedTpl?.created_by_name || ownerUser?.name || "").trim();
      return res.status(403).json({
        detail: ownerId
          ? `Tidak dapat menghapus. Hanya pembuat template (${ownerName || "user terkait"}) yang dapat menghapus template ini.`
          : "Template bawaan/bersama ini tidak dapat dihapus.",
      });
    }

    const removedIds: string[] = [];
    if (targetId) removedIds.push(targetId);

    const remaining = list.filter((t: any) => {
      if (!t) return false;
      const isMatch = matchesTemplate(t);
      const tid = String(t.id || "").trim();
      if (isMatch && tid) {
        removedIds.push(tid);
      }
      return !isMatch;
    });

    const nextDel = Array.from(
      new Set([
        ...(db.deleted_checkpoint_template_ids || []),
        ...(db.workspace.deleted_checkpoint_template_ids || []),
        ...removedIds,
      ].filter(Boolean))
    );
    db.deleted_checkpoint_template_ids = nextDel;
    db.workspace.deleted_checkpoint_template_ids = nextDel;
    db.workspace.checkpoint_templates = remaining;
    db.workspace.checkpoint_templates_initialized = true;

    // Also prune from any legacy per-user prefs so stale per-user lists can't resurface
    if (db.prefs && typeof db.prefs === "object") {
      const delSet = new Set(nextDel);
      for (const prefObj of Object.values(db.prefs)) {
        if (!prefObj || typeof prefObj !== "object") continue;
        const p = prefObj as any;
        if (Array.isArray(p.user_checkpoint_templates)) {
          p.user_checkpoint_templates = p.user_checkpoint_templates.filter(
            (ut: any) => ut && !delSet.has(String(ut.id || "")) && (!queryLabel || String(ut.label || "").trim().toLowerCase() !== queryLabel)
          );
        }
        if (Array.isArray(p.checkpoint_templates)) {
          p.checkpoint_templates = p.checkpoint_templates.filter(
            (ut: any) => ut && !delSet.has(String(ut.id || "")) && (!queryLabel || String(ut.label || "").trim().toLowerCase() !== queryLabel)
          );
        }
      }
    }

    saveDbToFile(true);
    broadcast({
      type: "checkpoint_templates:changed",
      templates: db.workspace.checkpoint_templates,
      deleted_ids: db.workspace.deleted_checkpoint_template_ids,
    });
    broadcast({ type: "workspace:updated", data: db.workspace });
    broadcast({ type: "workspace:changed", data: db.workspace });

    const scopedTemplates = filterCheckpointTemplatesForContext(db.workspace.checkpoint_templates, ctx);
    res.json({
      success: true,
      deleted_ids: nextDel,
      templates: scopedTemplates,
    });
  });

  registerMarketplaceRoutes(app, { db, getReqUser, saveDbToFile, broadcast, createNotification });

  registerHrHubRoutes(app, {
    db,
    getReqUser,
    sanitizeUser,
    saveDbToFile,
    broadcast,
    createNotification,
    syncUserOrgAndDepartment,
    normalizeEmployeeOrgLevel,
    computeProfileCompletion,
  });

  registerSalesPipelineRoutes(app, {
    db,
    getReqUser,
    sanitizeUser,
    saveDbToFile,
    broadcast,
    createNotification,
    normalizeEmployeeOrgLevel,
    sendTaskAssignmentInvites,
  });

  // Periodic HR contract/probation expiry & Sales pipeline reminder sweep
  setTimeout(() => {
    try {
      evaluateContractReminders({ db, createNotification, saveDbToFile } as any);
    } catch {}
    try {
      evaluateSalesPipelineReminders({ db, createNotification, saveDbToFile, broadcast } as any);
    } catch {}
  }, 15000);
  setInterval(() => {
    try {
      evaluateContractReminders({ db, createNotification, saveDbToFile } as any);
    } catch {}
    try {
      evaluateSalesPipelineReminders({ db, createNotification, saveDbToFile, broadcast } as any);
    } catch {}
  }, 6 * 60 * 60 * 1000);

  app.get("/api/item-types", (req, res) => {
    const deptKey = String(req.query?.department || "").trim().toLowerCase();
    const byDiv = db.workspace.item_types_by_division && typeof db.workspace.item_types_by_division === "object"
      ? db.workspace.item_types_by_division
      : {};
    if (deptKey && Array.isArray(byDiv[deptKey])) {
      return res.json(byDiv[deptKey]);
    }
    res.json(db.workspace.item_types || DEFAULT_WORKSPACE_ITEM_TYPES);
  });

  app.post("/api/item-types", (req, res) => {
    const actor = getReqUser(req);
    if (!actor?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const name = String(req.body?.name || "").trim();
    if (!name) return res.status(400).json({ error: "Nama item tidak boleh kosong" });

    const color = req.body?.color || "#E2E8F0";
    const text_color = req.body?.text_color || (isDarkColor(color) ? "#FFFFFF" : "#1E293B");
    const border_color = req.body?.border_color || (isDarkColor(color) ? color : undefined);
    const deptKey = String(req.body?.department || "").trim().toLowerCase();

    const baseGlobal = Array.isArray(db.workspace.item_types)
      ? db.workspace.item_types
      : [...DEFAULT_WORKSPACE_ITEM_TYPES];

    if (deptKey) {
      if (!db.workspace.item_types_by_division || typeof db.workspace.item_types_by_division !== "object") {
        db.workspace.item_types_by_division = {};
      }
      if (!Array.isArray(db.workspace.item_types_by_division[deptKey])) {
        db.workspace.item_types_by_division[deptKey] = baseGlobal.map((x: any) => ({ ...x }));
      }
      const divList = db.workspace.item_types_by_division[deptKey];
      let existing = divList.find((x: any) => String(x?.name || "").toLowerCase() === name.toLowerCase());
      if (existing) {
        existing.color = color;
        if (text_color) existing.text_color = text_color;
        if (border_color) existing.border_color = border_color;
      } else {
        existing = { name, color, text_color, border_color };
        divList.push(existing);
      }
      saveDbToFile(true);
      broadcast({ type: "workspace:changed" });
      return res.json({
        ...existing,
        department: deptKey,
        item_types: divList,
        item_types_by_division: db.workspace.item_types_by_division,
      });
    }

    db.workspace.item_types = baseGlobal;
    let existing = db.workspace.item_types.find((x: any) => x.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      existing.color = color;
      if (text_color) existing.text_color = text_color;
      if (border_color) existing.border_color = border_color;
    } else {
      existing = { name, color, text_color, border_color };
      db.workspace.item_types.push(existing);
    }
    db.workspace.item_types_configured = true;
    db.workspace.item_types_version = 2;
    saveDbToFile(true);
    broadcast({ type: "workspace:changed" });
    res.json(existing);
  });

  app.delete("/api/item-types/:name", (req, res) => {
    const actor = getReqUser(req);
    if (!actor?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const rawName = decodeURIComponent(String(req.params.name || "")).trim();
    if (!rawName) return res.status(400).json({ detail: "Nama jenis item tidak valid" });

    const deptKey = String(req.query?.department || req.body?.department || "").trim().toLowerCase();
    const targetLower = rawName.toLowerCase();

    if (deptKey) {
      if (!db.workspace.item_types_by_division || typeof db.workspace.item_types_by_division !== "object") {
        db.workspace.item_types_by_division = {};
      }
      const baseGlobal = Array.isArray(db.workspace.item_types)
        ? db.workspace.item_types
        : [...DEFAULT_WORKSPACE_ITEM_TYPES];
      const currentDivList = Array.isArray(db.workspace.item_types_by_division[deptKey])
        ? db.workspace.item_types_by_division[deptKey]
        : baseGlobal.map((x: any) => ({ ...x }));
      const nextDivList = currentDivList.filter(
        (x: any) => String(x?.name || "").trim().toLowerCase() !== targetLower
      );
      if (nextDivList.length === currentDivList.length) {
        return res.status(404).json({ detail: "Jenis item tidak ditemukan" });
      }
      db.workspace.item_types_by_division[deptKey] = nextDivList;
      saveDbToFile(true);
      broadcast({ type: "workspace:changed" });
      return res.json({
        deleted: rawName,
        department: deptKey,
        item_types: nextDivList,
        item_types_by_division: db.workspace.item_types_by_division,
      });
    }

    const currentList = Array.isArray(db.workspace.item_types)
      ? db.workspace.item_types
      : [...DEFAULT_WORKSPACE_ITEM_TYPES];
    const nextList = currentList.filter(
      (x: any) => String(x?.name || "").trim().toLowerCase() !== targetLower
    );
    if (nextList.length === currentList.length) {
      return res.status(404).json({ detail: "Jenis item tidak ditemukan" });
    }
    db.workspace.item_types = nextList;
    db.workspace.item_types_configured = true;
    db.workspace.item_types_version = 2;
    saveDbToFile(true);
    broadcast({ type: "workspace:changed" });
    res.json({ deleted: rawName, item_types: nextList });
  });

  const handlePrefsUpdate = (req: any, res: any) => {
    const actor = getReqUser(req);
    if (!actor?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const uid = actor.user_id;
    const canEditCopywriting = ["super_admin", "workspace_admin"].includes(actor.role);
    if (req.body?.custom_copywriting !== undefined && !canEditCopywriting) {
      return res.status(403).json({
        detail: "Hanya Super Admin atau Workspace Admin yang dapat mengubah copywriting aplikasi.",
      });
    }
    db.prefs[uid] = { ...(db.prefs[uid] || {}), ...req.body };
    if (req.body?.custom_copywriting !== undefined && canEditCopywriting) {
      db.workspace.custom_copywriting = req.body.custom_copywriting;
      broadcast({ type: "workspace:changed" });
    }
    saveDbToFile(true);
    res.json(db.prefs[uid]);
  };
  app.put("/api/prefs", handlePrefsUpdate);
  app.patch("/api/prefs", handlePrefsUpdate);

  app.get("/api/public/branding", (req, res) => {
    const activeSlug = roomAls.getStore()?.slug || DEFAULT_ROOM_SLUG;
    const meta = saas.getRoomMeta(activeSlug);
    res.json({
      slug: activeSlug,
      app_name: "ASLIWORKSPACE",
      brand_name: db.workspace.name,
      tagline: db.workspace.tagline,
      logo_file_id: db.workspace.logo_file_id,
      favicon_file_id: db.workspace.favicon_file_id,
      login_image_file_id: db.workspace.login_image_file_id,
      divisions: db.workspace.divisions || DEFAULT_ALIGNED_DIVISIONS,
      custom_copywriting: db.workspace.custom_copywriting || {},
      allowed_domains: getNormalizedAllowedDomains(),
      auto_join_domain: db.workspace?.auto_join_domain !== false,
      require_approval: db.workspace?.require_approval !== false,
      custom_domain: meta?.custom_domain || "",
    });
  });

  // Google Drive Folder Shortcuts Directory CRUD
  app.get("/api/drive-shortcuts", (req, res) => {
    const actor = getReqUser(req);
    if (!actor?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    if (!Array.isArray(db.drive_shortcuts)) db.drive_shortcuts = [...INITIAL_DRIVE_SHORTCUTS];
    res.json(db.drive_shortcuts);
  });

  app.post("/api/drive-shortcuts", (req, res) => {
    const actor = getReqUser(req);
    if (!actor?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    if (!Array.isArray(db.drive_shortcuts)) db.drive_shortcuts = [...INITIAL_DRIVE_SHORTCUTS];
    const actorId = actor.user_id;
    const body = req.body || {};
    const now = new Date().toISOString();
    const item = {
      id: body.id || `drv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: (body.name || "Untitled Folder").trim(),
      drive_folder_id: body.drive_folder_id || "",
      drive_url: body.drive_url || "https://drive.google.com/drive/my-drive",
      description: body.description || "",
      category: body.category || "General",
      badge: body.badge || "Google Drive",
      color: body.color || "#FF5364",
      icon: body.icon || "Folder",
      pinned: body.pinned !== undefined ? !!body.pinned : true,
      show_on_dashboard: body.show_on_dashboard !== undefined ? !!body.show_on_dashboard : true,
      access_type: body.access_type || "custom",
      allowed_departments: Array.isArray(body.allowed_departments) ? body.allowed_departments : [],
      allowed_user_ids: Array.isArray(body.allowed_user_ids)
        ? body.allowed_user_ids
        : [actorId],
      created_by: actorId,
      created_at: body.created_at || now,
      updated_at: now
    };
    const existingIdx = db.drive_shortcuts.findIndex((s: any) => s.id === item.id);
    if (existingIdx >= 0) {
      db.drive_shortcuts[existingIdx] = item;
    } else {
      db.drive_shortcuts.unshift(item);
    }
    db.activity.unshift({
      id: `act_${Date.now()}`,
      user_id: actorId,
      action: `menambahkan shortcut folder Google Drive "${item.name}" ke Direktori`,
      created_at: now
    });
    saveDbToFile();
    broadcast({ type: "drive_shortcuts:changed", data: db.drive_shortcuts });
    res.json(item);
  });

  app.patch("/api/drive-shortcuts/:id", (req, res) => {
    const actor = getReqUser(req);
    if (!actor?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    if (!Array.isArray(db.drive_shortcuts)) db.drive_shortcuts = [...INITIAL_DRIVE_SHORTCUTS];
    const actorId = actor.user_id;
    const idx = db.drive_shortcuts.findIndex((s: any) => s.id === req.params.id);
    if (idx === -1) return res.status(404).json({ detail: "Shortcut tidak ditemukan" });
    const prev = db.drive_shortcuts[idx];
    const updated = {
      ...prev,
      ...req.body,
      id: prev.id,
      updated_at: new Date().toISOString()
    };
    db.drive_shortcuts[idx] = updated;
    db.activity.unshift({
      id: `act_${Date.now()}`,
      user_id: actorId,
      action: `memperbarui shortcut folder Google Drive "${updated.name}"`,
      created_at: updated.updated_at
    });
    saveDbToFile();
    broadcast({ type: "drive_shortcuts:changed", data: db.drive_shortcuts });
    res.json(updated);
  });

  app.delete("/api/drive-shortcuts/:id", (req, res) => {
    const actor = getReqUser(req);
    if (!actor?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    if (!Array.isArray(db.drive_shortcuts)) db.drive_shortcuts = [...INITIAL_DRIVE_SHORTCUTS];
    const actorId = actor.user_id;
    const target = db.drive_shortcuts.find((s: any) => s.id === req.params.id);
    db.drive_shortcuts = db.drive_shortcuts.filter((s: any) => s.id !== req.params.id);
    recordServerDeletedIds([req.params.id]);
    if (target) {
      db.activity.unshift({
        id: `act_${Date.now()}`,
        user_id: actorId,
        action: `menghapus shortcut folder Google Drive "${target.name}" dari Direktori`,
        created_at: new Date().toISOString()
      });
    }
    saveDbToFile(true);
    broadcast({ type: "drive_shortcuts:changed", data: db.drive_shortcuts, deleted_id: req.params.id });
    res.json({ success: true });
  });

  // ============================================================================
  // Instagram Latest Post Tracker API (Real-Time Content Live Monitor)
  // ============================================================================
  function parseInstagramInput(rawInput: string) {
    const raw = String(rawInput || "").trim();
    let username = "";
    let shortcode = "";
    let postUrl = "";

    const postMatch = raw.match(/instagram\.com\/(?:[^/]+\/)?(?:p|reel|tv)\/([A-Za-z0-9_-]+)/i);
    if (postMatch) {
      shortcode = postMatch[1];
      postUrl = `https://www.instagram.com/p/${shortcode}/`;
    }

    const userUrlMatch = raw.match(/instagram\.com\/([A-Za-z0-9._]+)/i);
    if (userUrlMatch && !["p", "reel", "tv", "stories", "explore"].includes(userUrlMatch[1].toLowerCase())) {
      username = userUrlMatch[1].replace(/^@/, "").toLowerCase();
    } else if (!postMatch) {
      username = raw.replace(/^@/, "").split(/[/?#]/)[0].trim().toLowerCase();
    }

    return { username, shortcode, postUrl };
  }

  function decodeHtmlEntities(input: string) {
    return String(input || "")
      .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
      .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&apos;|&#039;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&nbsp;/g, " ");
  }

  function cleanRssHtmlCaption(html: string, fallbackTitle = "") {
    const rawHtml = String(html || "");
    if (!rawHtml) return decodeHtmlEntities(fallbackTitle).trim();
    const strippedMedia = rawHtml
      .replace(/<video[\s\S]*?<\/video>/gi, " ")
      .replace(/<a[^>]*>\s*<img[^>]*>\s*<\/a>/gi, " ")
      .replace(/<img[^>]*>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>/gi, "\n")
      .replace(/<[^>]+>/g, " ");
    const decoded = decodeHtmlEntities(strippedMedia)
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    if (decoded) return decoded.slice(0, 320);
    return decodeHtmlEntities(String(fallbackTitle || "").replace(/^▶\s*/, "")).trim().slice(0, 320);
  }

  const IG_AVATARS_DIR = path.join(UPLOADS_DIR, "ig_avatars");
  try {
    if (!fs.existsSync(IG_AVATARS_DIR)) {
      fs.mkdirSync(IG_AVATARS_DIR, { recursive: true });
    }
  } catch {}

  function sanitizeIgUsername(raw: string): string {
    const clean = String(raw || "")
      .trim()
      .replace(/^@/, "")
      .toLowerCase()
      .replace(/[^a-z0-9._]/g, "");
    if (!clean || clean.length > 64 || clean.includes("..")) return "";
    return clean;
  }

  function isAllowedInstagramMediaUrl(rawUrl: string): boolean {
    try {
      const u = new URL(rawUrl);
      if (u.protocol !== "https:") return false;
      if (u.username || u.password) return false;
      if (u.port && u.port !== "443") return false;
      const host = u.hostname.toLowerCase();
      if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(":")) return false;
      if (host.endsWith(".cdninstagram.com") || host.endsWith(".fbcdn.net")) {
        return true;
      }
      if ((host === "www.instagram.com" || host === "instagram.com") && /^\/(?:p|reel|tv)\/[A-Za-z0-9_-]+\/media\/?$/i.test(u.pathname)) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  function getIgAvatarCachePaths(username: string) {
    const safe = sanitizeIgUsername(username);
    if (!safe) return null;
    const dataPath = path.join(IG_AVATARS_DIR, `${safe}.bin`);
    const metaPath = path.join(IG_AVATARS_DIR, `${safe}.json`);
    if (!dataPath.startsWith(IG_AVATARS_DIR) || !metaPath.startsWith(IG_AVATARS_DIR)) return null;
    return { safe, dataPath, metaPath };
  }

  function readCachedIgAvatarMeta(username: string): {
    exists: boolean;
    cachedAt: number;
    contentType: string;
    dataPath: string;
  } | null {
    const paths = getIgAvatarCachePaths(username);
    if (!paths) return null;
    try {
      if (!fs.existsSync(paths.dataPath)) return null;
      const stat = fs.statSync(paths.dataPath);
      if (!stat.isFile() || stat.size < 100) return null;
      let contentType = "image/jpeg";
      let cachedAt = stat.mtimeMs;
      if (fs.existsSync(paths.metaPath)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(paths.metaPath, "utf8"));
          if (parsed?.contentType && String(parsed.contentType).startsWith("image/")) {
            contentType = String(parsed.contentType);
          }
          if (Number.isFinite(Number(parsed?.cachedAt))) {
            cachedAt = Number(parsed.cachedAt);
          }
        } catch {}
      }
      return { exists: true, cachedAt, contentType, dataPath: paths.dataPath };
    } catch {
      return null;
    }
  }

  async function cacheIgAvatarToDisk(
    username: string,
    imageUrl: string
  ): Promise<{ contentType: string; buf: Buffer; cachedAt: number } | null> {
    const paths = getIgAvatarCachePaths(username);
    if (!paths || !imageUrl || !isAllowedInstagramMediaUrl(imageUrl)) return null;
    try {
      if (!fs.existsSync(IG_AVATARS_DIR)) {
        fs.mkdirSync(IG_AVATARS_DIR, { recursive: true });
      }
      const upstream = await fetch(imageUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        },
        redirect: "follow",
        signal: AbortSignal.timeout(7000),
      });
      const contentType = upstream.headers.get("content-type") || "";
      if (!upstream.ok || !contentType.startsWith("image/")) return null;
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length < 150 || buf.length > 5 * 1024 * 1024) return null;
      const cachedAt = Date.now();
      await fs.promises.writeFile(paths.dataPath, buf);
      await fs.promises.writeFile(
        paths.metaPath,
        JSON.stringify({ contentType, cachedAt, sourceUrl: imageUrl }),
        "utf8"
      );
      return { contentType, buf, cachedAt };
    } catch {
      return null;
    }
  }

  let igHtmlQueuePromise: Promise<void> = Promise.resolve();
  let lastIgHtmlFetchAt = 0;

  function enqueueIgHtmlFetch<T>(fn: () => Promise<T>, minGapMs = 850): Promise<T> {
    const run = igHtmlQueuePromise.then(async () => {
      const wait = Math.max(0, lastIgHtmlFetchAt + minGapMs - Date.now());
      if (wait > 0) {
        await new Promise((r) => setTimeout(r, wait));
      }
      lastIgHtmlFetchAt = Date.now();
      return fn();
    });
    igHtmlQueuePromise = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  function extractOgMetaFromHtml(html: string) {
    const extractMeta = (prop: string) => {
      const m =
        html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, "i")) ||
        html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, "i"));
      return m ? decodeHtmlEntities(m[1]) : "";
    };
    return {
      ogTitle: extractMeta("og:title"),
      twTitle: extractMeta("twitter:title"),
      ogDesc: extractMeta("og:description") || extractMeta("description"),
      ogImage: extractMeta("og:image"),
    };
  }

  function isValidProfileAvatarUrl(url: string): boolean {
    if (!url || !isAllowedInstagramMediaUrl(url)) return false;
    const lower = url.toLowerCase();
    if (lower.includes("static.cdninstagram.com/rsrc.php")) return false;
    if (lower.includes("static.cdninstagram.com")) return false;
    if (lower.includes("threads_logo")) return false;
    return true;
  }

  async function fetchInstagramPublicMeta(
    username: string,
    postUrl?: string,
    shortcode?: string,
    options?: { forceAvatar?: boolean }
  ) {
    const result: {
      display_name?: string;
      avatar_url?: string;
      latest_post_url?: string;
      latest_shortcode?: string;
      latest_caption?: string;
      latest_thumb?: string;
      latest_posted_at?: string;
      latest_media_count?: number;
      latest_is_video?: boolean;
      followers_text?: string;
      has_cached_avatar?: boolean;
      avatar_cached_at?: number;
    } = {};

    const browserHeaders = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      Accept: "application/json,text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
      "Cache-Control": "no-cache",
      Pragma: "no-cache",
    };

    const existingAvatarCache = username ? readCachedIgAvatarMeta(username) : null;
    if (existingAvatarCache?.exists) {
      result.has_cached_avatar = true;
      result.avatar_cached_at = existingAvatarCache.cachedAt;
    }

    // 1. Parallel Latest-Post Resolver across all RSS-Bridge mirrors (never break on first cached bridge!)
    if (username && !shortcode) {
      const bridgeBases = [
        "https://wtf.roflcopter.fr/rss-bridge/",
        "https://rss-bridge.org/bridge01/",
      ];
      const bridgeResponses = await Promise.allSettled(
        bridgeBases.map(async (base) => {
          const bridgeUrl = `${base}?action=display&bridge=InstagramBridge&context=Username&u=${encodeURIComponent(username)}&media_type=all&format=Json`;
          const resp = await fetch(bridgeUrl, {
            headers: browserHeaders,
            signal: AbortSignal.timeout(8000),
          });
          if (!resp.ok) return [];
          const json: any = await resp.json();
          return Array.isArray(json?.items) ? json.items : [];
        })
      );

      const allItems: Array<{ item: any; ts: number; sc: string; url: string }> = [];
      for (const settled of bridgeResponses) {
        if (settled.status !== "fulfilled" || !Array.isArray(settled.value)) continue;
        for (const item of settled.value) {
          const itemUrl = String(item?.url || item?.id || "").trim();
          const scMatch = itemUrl.match(/instagram\.com\/(?:[^/]+\/)?(?:p|reel|tv)\/([A-Za-z0-9_-]+)/i);
          if (!scMatch?.[1]) continue;
          const rawDate = String(item?.date_modified || item?.date_published || "");
          const parsedTs = rawDate ? Date.parse(rawDate) : 0;
          allItems.push({
            item,
            ts: Number.isFinite(parsedTs) ? parsedTs : 0,
            sc: scMatch[1],
            url: itemUrl.includes("instagram.com/")
              ? itemUrl
              : `https://www.instagram.com/p/${scMatch[1]}/`,
          });
        }
      }

      if (allItems.length > 0) {
        // Sort strictly newest-first by post publish/modified timestamp
        allItems.sort((a, b) => {
          if (b.ts !== a.ts) return b.ts - a.ts;
          const aScore = (Array.isArray(a.item?.attachments) ? a.item.attachments.length : 0) + (a.item?.content_html ? 1 : 0);
          const bScore = (Array.isArray(b.item?.attachments) ? b.item.attachments.length : 0) + (b.item?.content_html ? 1 : 0);
          return bScore - aScore;
        });

        const picked = allItems[0];
        const latest = picked.item;
        result.latest_shortcode = picked.sc;
        result.latest_post_url = picked.url;

        const attachments = Array.isArray(latest?.attachments) ? latest.attachments : [];
        const imageAtt = attachments.find(
          (a: any) =>
            a?.url &&
            (String(a?.mime_type || "").startsWith("image/") ||
              String(a.url).includes("cdninstagram") ||
              String(a.url).includes("/media"))
        );
        const htmlImgMatch = String(latest?.content_html || "").match(/<img[^>]+src="([^"]+)"/i);
        const thumbCandidate =
          latest?._rssbridge?.thumbnail ||
          latest?.image ||
          imageAtt?.url ||
          (htmlImgMatch ? decodeHtmlEntities(htmlImgMatch[1]) : "");
        if (thumbCandidate && isAllowedInstagramMediaUrl(String(thumbCandidate))) {
          result.latest_thumb = String(thumbCandidate);
        }
        const isVideo = Boolean(
          String(latest?.content_html || "").includes("<video") ||
            String(latest?.title || "").trim().startsWith("▶") ||
            picked.url.includes("/reel/")
        );
        result.latest_is_video = isVideo;
        result.latest_media_count = Math.max(1, attachments.length || 1);
        const cleanedCaption = cleanRssHtmlCaption(latest?.content_html || "", latest?.title || "");
        if (cleanedCaption) {
          result.latest_caption = cleanedCaption;
        }
        if (latest?.date_modified || latest?.date_published) {
          result.latest_posted_at = String(latest.date_modified || latest.date_published);
        }
        if (latest?.author?.name && !result.display_name) {
          const authName = String(latest.author.name).trim();
          if (authName && authName.toLowerCase() !== username.toLowerCase()) {
            result.display_name = authName;
          }
        }
      }
    }

    const finalShortcode = shortcode || result.latest_shortcode || "";

    // 2. Profile Avatar + Name via Threads (.com first to avoid redirect latency)
    const avatarIsFreshOnDisk = Boolean(
      existingAvatarCache?.exists &&
        !options?.forceAvatar &&
        Date.now() - existingAvatarCache.cachedAt < 12 * 60 * 60_000
    );

    if (username && (!result.display_name || !result.avatar_url)) {
      for (const threadsHost of ["www.threads.com", "www.threads.net"]) {
        if (result.avatar_url && result.display_name) break;
        try {
          const trResp = await fetch(`https://${threadsHost}/@${encodeURIComponent(username)}`, {
            headers: {
              "User-Agent": "Twitterbot/1.0",
              Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            },
            redirect: "follow",
            signal: AbortSignal.timeout(6500),
          });
          if (!trResp.ok) continue;
          const html = await trResp.text();
          const { ogTitle, twTitle, ogImage } = extractOgMetaFromHtml(html);
          const candidateTitle = ogTitle || twTitle;
          if (candidateTitle && !result.display_name) {
            const cleanName = candidateTitle.split("(@")[0]?.replace(/•.*$/, "")?.trim();
            if (
              cleanName &&
              cleanName.replace(/^@/, "").toLowerCase() !== username.toLowerCase() &&
              !cleanName.toLowerCase().includes("instagram") &&
              !cleanName.toLowerCase().includes("threads")
            ) {
              result.display_name = cleanName;
            }
          }
          if (ogImage && !result.avatar_url && isValidProfileAvatarUrl(ogImage)) {
            result.avatar_url = ogImage;
            break;
          }
        } catch {}
      }
    }

    // 3. Serialized Instagram Profile SSR (for accounts without Threads like @asliriid)
    // Skip redundant Pinterestbot calls when avatar is already freshly cached unless forceAvatar is requested
    const needIgProfileFetch =
      Boolean(username) &&
      (!result.avatar_url && (!avatarIsFreshOnDisk || options?.forceAvatar));

    if (needIgProfileFetch) {
      const igProfileAttempts = [
        {
          url: `https://www.instagram.com/${encodeURIComponent(username)}/?hl=en`,
          ua: "Mozilla/5.0 (compatible; Pinterestbot/1.0; +http://www.pinterest.com/bot.html)",
        },
        {
          url: `https://www.instagram.com/${encodeURIComponent(username)}/?hl=en`,
          ua: "Pinterestbot/1.0 (+http://www.pinterest.com/bot.html)",
        },
        {
          url: `https://www.instagram.com/${encodeURIComponent(username)}/`,
          ua: "Pinterestbot/1.0",
        },
      ];

      for (const attempt of igProfileAttempts) {
        if (result.avatar_url) break;
        try {
          const profHtml = await enqueueIgHtmlFetch(async () => {
            const profResp = await fetch(attempt.url, {
              headers: {
                "User-Agent": attempt.ua,
                Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
              },
              signal: AbortSignal.timeout(6000),
            });
            if (!profResp.ok) return "";
            return await profResp.text();
          });
          if (!profHtml) continue;
          const { ogTitle, twTitle, ogDesc, ogImage } = extractOgMetaFromHtml(profHtml);
          const candidateTitle = ogTitle || twTitle;
          if (candidateTitle && !result.display_name) {
            const cleanName = candidateTitle.split("(@")[0]?.replace(/•.*$/, "")?.trim();
            if (
              cleanName &&
              cleanName.replace(/^@/, "").toLowerCase() !== username.toLowerCase() &&
              !cleanName.toLowerCase().includes("instagram") &&
              !cleanName.toLowerCase().includes("threads")
            ) {
              result.display_name = cleanName;
            }
          }
          if (ogImage && !result.avatar_url && isValidProfileAvatarUrl(ogImage)) {
            result.avatar_url = ogImage;
          }
          if (ogDesc && !result.followers_text) {
            const fMatch = ogDesc.match(/^([^-]+Followers[^-]*)/i);
            if (fMatch) result.followers_text = fMatch[1].trim();
          }
        } catch {}
      }
    }

    // Persist avatar bytes locally so CDN token expiration or future rate-limits never drop the avatar
    if (username && result.avatar_url) {
      const saved = await cacheIgAvatarToDisk(username, result.avatar_url);
      if (saved) {
        result.has_cached_avatar = true;
        result.avatar_cached_at = saved.cachedAt;
      }
    }

    // 4. Post-level OG metadata (fills missing display_name, caption, or date for direct post overrides)
    if (finalShortcode && (!result.display_name || !result.latest_caption || !result.latest_posted_at)) {
      try {
        const postTargetUrl =
          postUrl && /\/(?:p|reel|tv)\//i.test(postUrl)
            ? postUrl
            : `https://www.instagram.com/p/${finalShortcode}/`;
        const postResp = await fetch(postTargetUrl, {
          headers: {
            "User-Agent": "Twitterbot/1.0",
            Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          },
          signal: AbortSignal.timeout(5000),
        });
        if (postResp.ok) {
          const html = await postResp.text();
          const { ogTitle, twTitle, ogDesc, ogImage } = extractOgMetaFromHtml(html);

          if (!result.display_name) {
            const fromTw = twTitle ? twTitle.split("(@")[0]?.replace(/•.*$/, "")?.trim() : "";
            const fromOg =
              ogTitle && ogTitle.includes(" on Instagram:")
                ? ogTitle.split(" on Instagram:")[0]?.trim()
                : "";
            const picked = fromTw || fromOg;
            if (picked && !picked.toLowerCase().includes("instagram")) {
              result.display_name = picked;
            }
          }
          if (ogImage && !result.latest_thumb && !ogImage.includes("static.cdninstagram.com/rsrc.php")) {
            result.latest_thumb = ogImage;
          }
          if (ogDesc) {
            if (!result.latest_posted_at) {
              const dateMatch = ogDesc.match(/\son\s([A-Z][a-z]+\s+\d{1,2},\s+\d{4}):/i);
              if (dateMatch && dateMatch[1]) {
                const parsedDate = new Date(dateMatch[1]);
                if (!Number.isNaN(parsedDate.getTime())) {
                  result.latest_posted_at = parsedDate.toISOString();
                }
              }
            }
            if (!result.latest_caption) {
              const quoteMatch = ogDesc.match(/:\s*"([\s\S]+)"\.?\s*$/);
              result.latest_caption = (quoteMatch ? quoteMatch[1] : ogDesc).trim().slice(0, 320);
            }
          }
        }
      } catch {}
    }

    if (finalShortcode && !result.latest_thumb) {
      result.latest_thumb = `https://www.instagram.com/p/${finalShortcode}/media/?size=l`;
    }

    return result;
  }

  function hydrateIgAccountsWithCacheMeta(list: any[]) {
    return (Array.isArray(list) ? list : []).map((acc: any) => {
      const cache = acc?.username ? readCachedIgAvatarMeta(acc.username) : null;
      return {
        ...acc,
        has_cached_avatar: Boolean(cache?.exists || acc?.has_cached_avatar),
        avatar_cached_at: cache?.cachedAt || acc?.avatar_cached_at || 0,
      };
    });
  }

  function ensureInstagramTrackedAccounts() {
    db.workspace = db.workspace || {};
    db.workspace.deleted_instagram_account_ids = Array.isArray(db.workspace.deleted_instagram_account_ids)
      ? db.workspace.deleted_instagram_account_ids
      : [];
    const delSet = new Set([
      ...db.workspace.deleted_instagram_account_ids,
      ...(Array.isArray(db.deleted_entity_ids) ? db.deleted_entity_ids : []),
    ]);

    if (!Array.isArray(db.workspace.instagram_accounts)) {
      db.workspace.instagram_accounts = [
        {
          id: "ig_acc_bankabdi",
          username: "bank.abdi",
          display_name: "Bank Abdi",
          profile_url: "https://www.instagram.com/bank.abdi/",
          latest_post_url: "",
          latest_shortcode: "",
          latest_caption: "",
          latest_thumb: "",
          latest_posted_at: "",
          last_checked_at: "",
        },
        {
          id: "ig_acc_asliri",
          username: "asliriid",
          display_name: "ASLI RI Official",
          profile_url: "https://www.instagram.com/asliriid/",
          latest_post_url: "",
          latest_shortcode: "",
          latest_caption: "",
          latest_thumb: "",
          latest_posted_at: "",
          last_checked_at: "",
        },
        {
          id: "ig_acc_tixfly",
          username: "tixfly.id",
          display_name: "tixfly.id",
          profile_url: "https://www.instagram.com/tixfly.id/",
          latest_post_url: "",
          latest_shortcode: "",
          latest_caption: "",
          latest_thumb: "",
          latest_posted_at: "",
          last_checked_at: "",
        },
      ].filter((a) => !delSet.has(a.id));
    } else {
      const cleaned = db.workspace.instagram_accounts
        .filter((a: any) => a && a.id && !delSet.has(String(a.id)))
        .map((a: any) => {
          if (a.id === "ig_acc_bankabdi" && a.username === "bankabdi" && !a.latest_shortcode) {
            return {
              ...a,
              username: "bank.abdi",
              profile_url: "https://www.instagram.com/bank.abdi/",
              last_checked_at: "",
            };
          }
          return a;
        });

      // Deduplicate accounts that have identical lowercase usernames (keeping richest/newest row)
      const byUsername = new Map<string, any>();
      const deduped: any[] = [];
      for (const item of cleaned) {
        const key = sanitizeIgUsername(item.username || "");
        if (!key || key === "instagram_post") {
          deduped.push(item);
          continue;
        }
        const existing = byUsername.get(key);
        if (!existing) {
          byUsername.set(key, item);
          deduped.push(item);
        } else {
          const exTs = Date.parse(existing.latest_posted_at || "") || 0;
          const itTs = Date.parse(item.latest_posted_at || "") || 0;
          if (!existing.avatar_url && item.avatar_url) {
            existing.avatar_url = item.avatar_url;
          }
          if ((!existing.display_name || existing.display_name.startsWith("@")) && item.display_name && !item.display_name.startsWith("@")) {
            existing.display_name = item.display_name;
          }
          if (itTs > exTs && item.latest_shortcode) {
            existing.latest_shortcode = item.latest_shortcode;
            existing.latest_post_url = item.latest_post_url || existing.latest_post_url;
            existing.latest_caption = item.latest_caption || existing.latest_caption;
            existing.latest_thumb = item.latest_thumb || existing.latest_thumb;
            existing.latest_posted_at = item.latest_posted_at;
          }
          if (item.id && !db.workspace.deleted_instagram_account_ids.includes(item.id)) {
            db.workspace.deleted_instagram_account_ids.push(String(item.id));
          }
        }
      }
      db.workspace.instagram_accounts = deduped;
    }
    return db.workspace.instagram_accounts;
  }

  function applyInstagramMetaToAccount(
    target: any,
    meta: Awaited<ReturnType<typeof fetchInstagramPublicMeta>>,
    nowIso: string,
    opts?: { forcePostUpdate?: boolean }
  ) {
    if (meta.display_name) {
      target.display_name = meta.display_name;
    }
    if (meta.avatar_url) {
      target.avatar_url = meta.avatar_url;
    }
    if (meta.has_cached_avatar) {
      target.has_cached_avatar = true;
      if (meta.avatar_cached_at) target.avatar_cached_at = meta.avatar_cached_at;
    }
    if (meta.followers_text) target.followers_text = meta.followers_text;

    if (meta.latest_shortcode) {
      const isNewShortcode = target.latest_shortcode !== meta.latest_shortcode;
      const oldTs = target.latest_posted_at ? Date.parse(target.latest_posted_at) : NaN;
      const newTs = meta.latest_posted_at ? Date.parse(meta.latest_posted_at) : NaN;
      const wouldDowngrade =
        !opts?.forcePostUpdate &&
        Boolean(target.latest_shortcode) &&
        isNewShortcode &&
        Number.isFinite(oldTs) &&
        Number.isFinite(newTs) &&
        newTs < oldTs;

      if (!wouldDowngrade) {
        target.latest_shortcode = meta.latest_shortcode;
        target.latest_post_url =
          meta.latest_post_url || `https://www.instagram.com/p/${meta.latest_shortcode}/`;
        if (isNewShortcode) {
          target.is_live_today = true;
          target.latest_caption = meta.latest_caption || "";
          target.latest_thumb =
            meta.latest_thumb || `https://www.instagram.com/p/${meta.latest_shortcode}/media/?size=l`;
          target.latest_posted_at = meta.latest_posted_at || "";
        } else {
          if (meta.latest_caption) target.latest_caption = meta.latest_caption;
          if (meta.latest_thumb) target.latest_thumb = meta.latest_thumb;
          if (meta.latest_posted_at && (!Number.isFinite(oldTs) || (Number.isFinite(newTs) && newTs > oldTs))) {
            target.latest_posted_at = meta.latest_posted_at;
          }
        }
        if (typeof meta.latest_media_count === "number") target.latest_media_count = meta.latest_media_count;
        if (typeof meta.latest_is_video === "boolean") target.latest_is_video = meta.latest_is_video;
      }
    } else if (target.latest_post_url && !/\/(?:p|reel|tv)\//i.test(target.latest_post_url)) {
      target.latest_post_url = "";
    }
    target.last_checked_at = nowIso;
  }

  const igHydrationAttempts = new Map<string, number>();

  // Domain-allowlisted Instagram media proxy + persistent profile avatar disk cache
  app.get("/api/instagram-tracker/media", async (req, res) => {
    const shortcode = String(req.query.shortcode || "").replace(/[^A-Za-z0-9_-]/g, "");
    const username = sanitizeIgUsername(String(req.query.username || ""));
    const rawUrl = String(req.query.url || "").trim();
    const wantFresh = req.query.fresh === "1";

    const sendCachedAvatar = () => {
      if (!username) return false;
      const cache = readCachedIgAvatarMeta(username);
      if (!cache?.exists) return false;
      res.setHeader("Content-Type", cache.contentType);
      res.setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=86400");
      res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      res.sendFile(cache.dataPath);
      return true;
    };

    // Fast path: serve freshly cached profile avatar from disk (< 12h old) unless ?fresh=1
    if (username && !shortcode && !wantFresh) {
      const cache = readCachedIgAvatarMeta(username);
      if (cache?.exists && Date.now() - cache.cachedAt < 12 * 60 * 60_000) {
        return sendCachedAvatar();
      }
    }

    const targetUrl =
      rawUrl && isAllowedInstagramMediaUrl(rawUrl)
        ? rawUrl
        : shortcode
        ? `https://www.instagram.com/p/${shortcode}/media/?size=l`
        : "";

    if (!targetUrl) {
      if (sendCachedAvatar()) return;
      return res.status(404).end();
    }

    try {
      if (username && !shortcode) {
        const saved = await cacheIgAvatarToDisk(username, targetUrl);
        if (saved) {
          res.setHeader("Content-Type", saved.contentType);
          res.setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=86400");
          res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
          return res.send(saved.buf);
        }
        if (sendCachedAvatar()) return;
        return res.status(404).end();
      }

      const upstream = await fetch(targetUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        },
        redirect: "follow",
        signal: AbortSignal.timeout(8000),
      });
      const contentType = upstream.headers.get("content-type") || "";
      if (!upstream.ok || !contentType.startsWith("image/")) {
        if (sendCachedAvatar()) return;
        return res.status(404).end();
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "public, max-age=1800, stale-while-revalidate=86400");
      res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      return res.send(buf);
    } catch {
      if (sendCachedAvatar()) return;
      return res.status(502).end();
    }
  });

  app.get("/api/instagram-tracker", async (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const accounts = ensureInstagramTrackedAccounts();
    const forceRefresh = req.query.refresh === "1" || req.query.force === "1";
    const now = Date.now();

    const candidates = accounts
      .filter((acc: any) => {
        if (!acc?.username) return false;
        if (forceRefresh) return true;
        const lastTry = igHydrationAttempts.get(acc.id) || 0;
        const diskAvatar = readCachedIgAvatarMeta(acc.username);
        const missingAvatar = !acc.avatar_url && !diskAvatar?.exists;
        if (now - lastTry < (missingAvatar ? 10_000 : 15_000)) return false;
        const lastCheckedMs = acc.last_checked_at ? new Date(acc.last_checked_at).getTime() : 0;
        const missingNameOrAvatar =
          !acc.display_name ||
          acc.display_name.startsWith("@") ||
          acc.display_name.toLowerCase() === String(acc.username).toLowerCase() ||
          missingAvatar;
        // Refresh automatically on reload/mount whenever data is older than 30s or metadata is incomplete
        return !acc.latest_shortcode || missingNameOrAvatar || now - lastCheckedMs > 30_000;
      })
      .slice(0, 8);

    if (candidates.length > 0) {
      const nowIso = new Date().toISOString();
      candidates.forEach((acc: any) => igHydrationAttempts.set(acc.id, now));
      await Promise.allSettled(
        candidates.map(async (acc: any) => {
          const meta = await fetchInstagramPublicMeta(
            acc.username,
            acc.latest_post_url,
            acc.latest_shortcode,
            { forceAvatar: forceRefresh && !acc.avatar_url && !readCachedIgAvatarMeta(acc.username)?.exists }
          );
          applyInstagramMetaToAccount(acc, meta, nowIso);
        })
      );
      saveDbToFile(true);
    }

    res.json({ accounts: hydrateIgAccountsWithCacheMeta(accounts) });
  });

  app.post("/api/instagram-tracker/refresh-all", async (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const accounts = ensureInstagramTrackedAccounts();
    const now = Date.now();
    const nowIso = new Date().toISOString();

    await Promise.allSettled(
      accounts.map(async (acc: any) => {
        if (!acc?.username) return;
        igHydrationAttempts.set(acc.id, now);
        const diskAvatar = readCachedIgAvatarMeta(acc.username);
        const meta = await fetchInstagramPublicMeta(acc.username, "", "", {
          forceAvatar: !diskAvatar?.exists,
        });
        applyInstagramMetaToAccount(acc, meta, nowIso, { forcePostUpdate: false });
      })
    );

    const hydrated = hydrateIgAccountsWithCacheMeta(accounts);
    db.workspace.instagram_accounts = accounts;
    saveDbToFile(true);
    broadcast({ type: "instagram_tracker:changed", accounts: hydrated });
    res.json({ accounts: hydrated });
  });

  // ── Smart Link Metadata Resolver (Tab-to-Chip title fetcher) ──────────────
  const linkResolveCache = new Map<
    string,
    {
      url: string;
      title: string;
      displayTitle: string;
      provider: string;
      providerLabel: string;
      isPrivateFallback: boolean;
      cachedAt: number;
    }
  >();
  const LINK_RESOLVE_TTL_MS = 30 * 60 * 1000;

  function isPrivateOrBlockedHostname(hostname: string): boolean {
    const h = String(hostname || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
    if (!h) return true;
    if (
      h === "localhost" ||
      h === "0.0.0.0" ||
      h === "::1" ||
      h.endsWith(".local") ||
      h.endsWith(".internal") ||
      h.endsWith(".localhost")
    ) {
      return true;
    }
    const ipv4Match = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4Match) {
      const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
      if (a === 10 || a === 127 || a === 0) return true;
      if (a === 169 && b === 254) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
    }
    if (h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80:")) return true;
    return false;
  }

  function detectServerLinkProvider(rawUrl: string) {
    try {
      const u = new URL(rawUrl);
      const host = u.hostname.toLowerCase().replace(/^www\./, "");
      const pathLower = (u.pathname || "").toLowerCase();

      if (host === "docs.google.com") {
        if (pathLower.includes("/presentation")) return { provider: "google_slides", providerLabel: "Google Slides" };
        if (pathLower.includes("/spreadsheets")) return { provider: "google_sheets", providerLabel: "Google Sheets" };
        if (pathLower.includes("/document")) return { provider: "google_docs", providerLabel: "Google Docs" };
        if (pathLower.includes("/forms")) return { provider: "google_forms", providerLabel: "Google Forms" };
        return { provider: "google_docs", providerLabel: "Google Docs" };
      }
      if (host === "drive.google.com") {
        if (pathLower.includes("/folders/")) return { provider: "google_drive", providerLabel: "Folder Google Drive" };
        return { provider: "google_drive", providerLabel: "Google Drive" };
      }
      if (host.endsWith("figma.com")) return { provider: "figma", providerLabel: "Figma" };
      if (host.endsWith("notion.so") || host.endsWith("notion.site")) return { provider: "notion", providerLabel: "Notion" };
      if (host.endsWith("github.com")) return { provider: "github", providerLabel: "GitHub" };
      if (host.endsWith("youtube.com") || host === "youtu.be") return { provider: "youtube", providerLabel: "YouTube" };
      if (host.endsWith("loom.com")) return { provider: "loom", providerLabel: "Loom" };
      if (host.endsWith("canva.com")) return { provider: "canva", providerLabel: "Canva" };
      if (host.endsWith("miro.com")) return { provider: "miro", providerLabel: "Miro" };
      if (host.endsWith("trello.com")) return { provider: "trello", providerLabel: "Trello" };

      const lastSeg = (u.pathname || "").split("/").filter(Boolean).pop() || "";
      const decodedSeg = decodeURIComponent(lastSeg).trim();
      if (/\.(pdf|docx?|xlsx?|pptx?|csv|zip|rar|png|jpe?g|webp|svg|mp4)$/i.test(decodedSeg)) {
        const ext = decodedSeg.split(".").pop()?.toLowerCase() || "file";
        return {
          provider: ext === "pdf" ? "pdf" : "file",
          providerLabel: decodedSeg,
        };
      }

      return { provider: "web", providerLabel: host || "Link" };
    } catch {
      return { provider: "web", providerLabel: "Link" };
    }
  }

  function cleanFetchedPageTitle(rawTitle: string, provider: string): { title: string; isGenericOrPrivate: boolean } {
    const cleaned = decodeHtmlEntities(String(rawTitle || "").replace(/\s+/g, " ").trim());
    if (!cleaned) return { title: "", isGenericOrPrivate: true };

    const lower = cleaned.toLowerCase();
    const blockedOrGeneric = [
      "sign in",
      "google accounts",
      "accounts.google.com",
      "you need access",
      "request access",
      "access denied",
      "403 forbidden",
      "404 not found",
      "page not found",
      "just a moment",
      "attention required",
      "google docs",
      "google slides",
      "google sheets",
      "google forms",
      "google drive",
      "google drive: sign-in",
      "google docs: sign-in",
      "google slides: sign-in",
      "google sheets: sign-in",
    ];
    if (blockedOrGeneric.some((b) => lower === b || lower.startsWith(`${b} -`) || lower.startsWith(`${b}:`))) {
      return { title: "", isGenericOrPrivate: true };
    }

    let stripped = cleaned;
    if (provider.startsWith("google_")) {
      stripped = stripped
        .replace(/\s*[-–|]\s*Google\s+(Slides|Docs|Sheets|Forms|Drive)\s*$/i, "")
        .trim();
    } else if (provider === "figma") {
      stripped = stripped.replace(/\s*[–-]\s*Figma\s*$/i, "").trim();
    } else if (provider === "youtube") {
      stripped = stripped.replace(/\s*-\s*YouTube\s*$/i, "").trim();
    }

    if (!stripped) return { title: "", isGenericOrPrivate: true };
    return {
      title: stripped.slice(0, 120),
      isGenericOrPrivate: false,
    };
  }

  app.post("/api/links/resolve", async (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });

    const rawUrl = String(req.body?.url || "").trim();
    if (!rawUrl || rawUrl.length > 2048) {
      return res.status(400).json({ detail: "URL tidak valid" });
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return res.status(400).json({ detail: "Format URL tidak valid" });
    }
    if (!["http:", "https:"].includes(parsed.protocol) || isPrivateOrBlockedHostname(parsed.hostname)) {
      return res.status(400).json({ detail: "URL tidak diizinkan" });
    }

    const normalizedUrl = parsed.toString();
    const cached = linkResolveCache.get(normalizedUrl);
    if (cached && Date.now() - cached.cachedAt < LINK_RESOLVE_TTL_MS) {
      return res.json(cached);
    }

    const { provider, providerLabel } = detectServerLinkProvider(normalizedUrl);
    let title = "";
    let isPrivateFallback = false;

    try {
      const upstream = await fetch(normalizedUrl, {
        method: "GET",
        redirect: "follow",
        signal: AbortSignal.timeout(3500),
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
        },
      });

      const finalUrl = upstream.url || normalizedUrl;
      const finalHost = (() => {
        try {
          return new URL(finalUrl).hostname.toLowerCase();
        } catch {
          return "";
        }
      })();

      if (finalHost.includes("accounts.google.com") || upstream.status === 401 || upstream.status === 403) {
        isPrivateFallback = true;
      } else {
        const contentDisp = upstream.headers.get("content-disposition") || "";
        const cdMatch = contentDisp.match(/filename\*?=(?:UTF-8''|")?([^";\r\n]+)/i);
        if (cdMatch && cdMatch[1]) {
          try {
            title = decodeURIComponent(cdMatch[1].replace(/["']/g, "").trim()).slice(0, 120);
          } catch {
            title = cdMatch[1].replace(/["']/g, "").trim().slice(0, 120);
          }
        }

        const ct = (upstream.headers.get("content-type") || "").toLowerCase();
        if (!title && (ct.includes("text/html") || ct.includes("application/xhtml"))) {
          const reader = upstream.body?.getReader?.();
          let htmlChunk = "";
          if (reader) {
            const decoder = new TextDecoder("utf-8", { fatal: false });
            let totalBytes = 0;
            while (totalBytes < 96 * 1024) {
              const { value, done } = await reader.read();
              if (done || !value) break;
              totalBytes += value.byteLength;
              htmlChunk += decoder.decode(value, { stream: true });
              if (/<\/head>/i.test(htmlChunk)) break;
            }
            try { await reader.cancel(); } catch {}
          } else {
            htmlChunk = (await upstream.text()).slice(0, 96 * 1024);
          }

          const meta = extractOgMetaFromHtml(htmlChunk);
          const titleTagMatch = htmlChunk.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
          const candidateTitle = meta.ogTitle || meta.twTitle || (titleTagMatch ? titleTagMatch[1] : "");
          const cleanedResult = cleanFetchedPageTitle(candidateTitle, provider);
          title = cleanedResult.title;
          isPrivateFallback = cleanedResult.isGenericOrPrivate;
        }
      }
    } catch {
      isPrivateFallback = provider.startsWith("google_") || provider === "notion" || provider === "figma";
    }

    const displayTitle = title || providerLabel;
    const payload = {
      url: normalizedUrl,
      title,
      displayTitle,
      provider,
      providerLabel,
      isPrivateFallback: !title && (isPrivateFallback || provider.startsWith("google_")),
      cachedAt: Date.now(),
    };

    if (linkResolveCache.size > 500) {
      const oldestKey = linkResolveCache.keys().next().value;
      if (oldestKey) linkResolveCache.delete(oldestKey);
    }
    linkResolveCache.set(normalizedUrl, payload);
    return res.json(payload);
  });

  app.post("/api/instagram-tracker", async (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const accounts = ensureInstagramTrackedAccounts();
    const {
      username: rawUser,
      display_name,
      category,
      latest_post_url,
      latest_caption,
      is_live_today,
      notes,
    } = req.body || {};

    const parsed = parseInstagramInput(rawUser || latest_post_url || "");
    const postParsed = latest_post_url ? parseInstagramInput(latest_post_url) : { username: "", shortcode: "", postUrl: "" };
    const cleanUsername = sanitizeIgUsername(
      parsed.username || postParsed.username || String(rawUser || "").replace(/^@/, "").trim().toLowerCase()
    );
    const shortcode = postParsed.shortcode || parsed.shortcode || "";
    const resolvedPostUrl = postParsed.postUrl || parsed.postUrl || (shortcode ? `https://www.instagram.com/p/${shortcode}/` : "");

    if (!cleanUsername && !shortcode) {
      return res.status(400).json({ detail: "Tempel link profil Instagram (contoh: https://www.instagram.com/bank.abdi/) atau username." });
    }

    const meta = await fetchInstagramPublicMeta(cleanUsername, resolvedPostUrl, shortcode, { forceAvatar: true });
    const nowIso = new Date().toISOString();
    const finalUsername = cleanUsername || "instagram_post";
    const finalShortcode = shortcode || meta.latest_shortcode || "";
    const finalPostUrl = resolvedPostUrl || meta.latest_post_url || (finalShortcode ? `https://www.instagram.com/p/${finalShortcode}/` : "");
    const finalPostedAt = meta.latest_posted_at || "";

    // If same username already exists (and no manual post link override), refresh it in place
    const existing = !shortcode
      ? accounts.find((a: any) => a && String(a.username || "").toLowerCase() === finalUsername.toLowerCase())
      : null;

    if (existing) {
      applyInstagramMetaToAccount(existing, meta, nowIso, { forcePostUpdate: Boolean(shortcode) });
      if (display_name) existing.display_name = String(display_name).trim();
      existing.updated_by_name = reqUser?.name || existing.updated_by_name || "Member";
      igHydrationAttempts.set(existing.id, Date.now());
      saveDbToFile(true);
      const hydrated = hydrateIgAccountsWithCacheMeta(accounts);
      const hydratedExisting = hydrated.find((a: any) => a.id === existing.id) || existing;
      broadcast({ type: "instagram_tracker:changed", accounts: hydrated });
      return res.json({ account: hydratedExisting, accounts: hydrated, updated: true });
    }

    const newAcc = {
      id: `ig_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      username: finalUsername,
      display_name: String(display_name || meta.display_name || `@${finalUsername}`).trim(),
      category: String(category || "").trim(),
      avatar_url: meta.avatar_url || "",
      has_cached_avatar: Boolean(meta.has_cached_avatar),
      avatar_cached_at: meta.avatar_cached_at || 0,
      followers_text: meta.followers_text || "",
      profile_url: `https://www.instagram.com/${finalUsername}/`,
      latest_post_url: finalPostUrl,
      latest_shortcode: finalShortcode,
      latest_caption: String(latest_caption || meta.latest_caption || "").trim(),
      latest_thumb: meta.latest_thumb || "",
      latest_media_count: meta.latest_media_count || 1,
      latest_is_video: Boolean(meta.latest_is_video),
      latest_posted_at: finalPostedAt,
      is_live_today:
        typeof is_live_today === "boolean"
          ? is_live_today
          : Boolean(finalShortcode || (meta.latest_posted_at && finalPostedAt.slice(0, 10) === nowIso.slice(0, 10))),
      last_checked_at: nowIso,
      updated_by_name: reqUser?.name || "Member",
      notes: String(notes || "").trim(),
    };

    igHydrationAttempts.set(newAcc.id, Date.now());
    accounts.unshift(newAcc);
    db.workspace.instagram_accounts = accounts;
    saveDbToFile(true);
    const hydrated = hydrateIgAccountsWithCacheMeta(accounts);
    broadcast({ type: "instagram_tracker:changed", accounts: hydrated });
    res.json({ account: hydrated[0] || newAcc, accounts: hydrated });
  });

  app.patch("/api/instagram-tracker/reorder", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const accounts = ensureInstagramTrackedAccounts();
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [];
    if (ids.length === 0) {
      return res.json({ accounts: hydrateIgAccountsWithCacheMeta(accounts) });
    }
    const byId = new Map(accounts.map((a: any) => [String(a.id), a]));
    const ordered: any[] = [];
    for (const id of ids) {
      const item = byId.get(id);
      if (item) {
        ordered.push(item);
        byId.delete(id);
      }
    }
    for (const rest of byId.values()) {
      ordered.push(rest);
    }
    db.workspace.instagram_accounts = ordered;
    saveDbToFile(true);
    const hydrated = hydrateIgAccountsWithCacheMeta(ordered);
    broadcast({ type: "instagram_tracker:changed", accounts: hydrated });
    res.json({ accounts: hydrated });
  });

  app.patch("/api/instagram-tracker/:id", async (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const accounts = ensureInstagramTrackedAccounts();
    const {
      username,
      display_name,
      category,
      latest_post_url,
      latest_caption,
      is_live_today,
      notes,
      latest_posted_at,
    } = req.body || {};

    const parsedInput = username ? parseInstagramInput(username) : { username: "", shortcode: "", postUrl: "" };
    const cleanInputUser = sanitizeIgUsername(
      parsedInput.username || String(username || "").replace(/^@/, "").trim().toLowerCase()
    );

    let target =
      accounts.find((a: any) => a && a.id === req.params.id) ||
      (cleanInputUser
        ? accounts.find((a: any) => a && String(a.username || "").toLowerCase() === cleanInputUser)
        : null);

    if (!target) {
      if (!cleanInputUser && !parsedInput.shortcode) {
        return res.status(400).json({ detail: "Tempel link profil Instagram (contoh: https://www.instagram.com/bank.abdi/)." });
      }
      const finalUsername = cleanInputUser || "instagram_post";
      const nowIso = new Date().toISOString();
      const postParsed = latest_post_url ? parseInstagramInput(latest_post_url) : { username: "", shortcode: "", postUrl: "" };
      const initShortcode = postParsed.shortcode || parsedInput.shortcode || "";
      const initPostUrl = postParsed.postUrl || parsedInput.postUrl || "";
      const meta = await fetchInstagramPublicMeta(finalUsername, initPostUrl, initShortcode, { forceAvatar: true });

      target = {
        id: String(req.params.id || `ig_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
        username: finalUsername,
        display_name: String(display_name || meta.display_name || `@${finalUsername}`).trim(),
        category: String(category || "").trim(),
        avatar_url: meta.avatar_url || "",
        has_cached_avatar: Boolean(meta.has_cached_avatar),
        avatar_cached_at: meta.avatar_cached_at || 0,
        followers_text: meta.followers_text || "",
        profile_url: `https://www.instagram.com/${finalUsername}/`,
        latest_post_url: initPostUrl || meta.latest_post_url || "",
        latest_shortcode: initShortcode || meta.latest_shortcode || "",
        latest_caption: String(latest_caption || meta.latest_caption || "").trim(),
        latest_thumb: meta.latest_thumb || "",
        latest_media_count: meta.latest_media_count || 1,
        latest_is_video: Boolean(meta.latest_is_video),
        latest_posted_at: meta.latest_posted_at || "",
        is_live_today: Boolean(initShortcode || meta.latest_shortcode),
        last_checked_at: nowIso,
        updated_by_name: reqUser?.name || "Member",
        notes: String(notes || "").trim(),
      };
      db.workspace.deleted_instagram_account_ids = (db.workspace.deleted_instagram_account_ids || []).filter(
        (d: any) => String(d) !== target.id
      );
      accounts.unshift(target);
      db.workspace.instagram_accounts = accounts;
      igHydrationAttempts.set(target.id, Date.now());
      saveDbToFile(true);
      const hydrated = hydrateIgAccountsWithCacheMeta(accounts);
      broadcast({ type: "instagram_tracker:changed", accounts: hydrated });
      return res.json({ account: hydrated[0] || target, accounts: hydrated });
    }

    let usernameChanged = false;
    if (username !== undefined && cleanInputUser && cleanInputUser !== target.username) {
      usernameChanged = true;
      target.username = cleanInputUser;
      target.profile_url = `https://www.instagram.com/${cleanInputUser}/`;
      target.display_name = `@${cleanInputUser}`;
      target.avatar_url = "";
      target.has_cached_avatar = false;
      target.avatar_cached_at = 0;
      target.latest_thumb = "";
      target.latest_caption = "";
      target.latest_posted_at = "";
      target.latest_post_url = parsedInput.postUrl || "";
      target.latest_shortcode = parsedInput.shortcode || "";
    }
    if (display_name !== undefined && String(display_name).trim()) {
      target.display_name = String(display_name).trim();
    }
    if (category !== undefined) target.category = String(category).trim();
    if (notes !== undefined) target.notes = String(notes).trim();
    if (latest_caption !== undefined) target.latest_caption = String(latest_caption).trim();
    if (typeof is_live_today === "boolean") {
      target.is_live_today = is_live_today;
      if (is_live_today) {
        target.latest_posted_at = new Date().toISOString();
      }
    }
    if (latest_posted_at !== undefined) target.latest_posted_at = latest_posted_at;

    const nowIso = new Date().toISOString();
    const rawPostOverride = latest_post_url !== undefined ? String(latest_post_url || "").trim() : undefined;
    const parsedOverride = rawPostOverride ? parseInstagramInput(rawPostOverride) : { username: "", shortcode: "", postUrl: "" };

    if (rawPostOverride !== undefined && parsedOverride.shortcode) {
      target.latest_shortcode = parsedOverride.shortcode;
      target.latest_post_url = parsedOverride.postUrl;
      target.is_live_today = true;
      const meta = await fetchInstagramPublicMeta(target.username, parsedOverride.postUrl, parsedOverride.shortcode, {
        forceAvatar: !target.avatar_url,
      });
      applyInstagramMetaToAccount(target, meta, nowIso, { forcePostUpdate: true });
    } else if (usernameChanged || (rawPostOverride !== undefined && !parsedOverride.shortcode)) {
      if (rawPostOverride !== undefined && !parsedOverride.shortcode) {
        target.latest_post_url = "";
        target.latest_shortcode = "";
        target.latest_thumb = "";
      }
      const meta = await fetchInstagramPublicMeta(target.username, target.latest_post_url, target.latest_shortcode, {
        forceAvatar: usernameChanged || !target.avatar_url,
      });
      applyInstagramMetaToAccount(target, meta, nowIso, { forcePostUpdate: Boolean(rawPostOverride !== undefined && !parsedOverride.shortcode) });
    }

    if (display_name !== undefined && String(display_name).trim()) {
      target.display_name = String(display_name).trim();
    }
    if (latest_caption !== undefined && String(latest_caption).trim()) {
      target.latest_caption = String(latest_caption).trim();
    }

    target.last_checked_at = nowIso;
    target.updated_by_name = reqUser?.name || target.updated_by_name || "Member";
    igHydrationAttempts.set(target.id, Date.now());

    saveDbToFile(true);
    const hydrated = hydrateIgAccountsWithCacheMeta(accounts);
    const hydratedTarget = hydrated.find((a: any) => a.id === target.id) || target;
    broadcast({ type: "instagram_tracker:changed", accounts: hydrated });
    res.json({ account: hydratedTarget, accounts: hydrated });
  });

  app.post("/api/instagram-tracker/:id/refresh", async (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const accounts = ensureInstagramTrackedAccounts();
    const rawUser = String(req.body?.username || req.body?.profile_url || "").trim();
    const parsed = rawUser ? parseInstagramInput(rawUser) : { username: "", shortcode: "", postUrl: "" };
    const cleanUser = sanitizeIgUsername(
      parsed.username || rawUser.replace(/^@/, "").trim().toLowerCase()
    );

    let target =
      accounts.find((a: any) => a && a.id === req.params.id) ||
      (cleanUser ? accounts.find((a: any) => a && String(a.username || "").toLowerCase() === cleanUser) : null);

    if (!target) {
      if (!cleanUser) {
        return res.status(404).json({ detail: "Akun Instagram tidak ditemukan." });
      }
      const nowIso = new Date().toISOString();
      const meta = await fetchInstagramPublicMeta(cleanUser, "", "", { forceAvatar: true });
      target = {
        id: String(req.params.id || `ig_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
        username: cleanUser,
        display_name: meta.display_name || `@${cleanUser}`,
        category: "",
        avatar_url: meta.avatar_url || "",
        has_cached_avatar: Boolean(meta.has_cached_avatar),
        avatar_cached_at: meta.avatar_cached_at || 0,
        followers_text: meta.followers_text || "",
        profile_url: `https://www.instagram.com/${cleanUser}/`,
        latest_post_url: meta.latest_post_url || "",
        latest_shortcode: meta.latest_shortcode || "",
        latest_caption: meta.latest_caption || "",
        latest_thumb: meta.latest_thumb || "",
        latest_media_count: meta.latest_media_count || 1,
        latest_is_video: Boolean(meta.latest_is_video),
        latest_posted_at: meta.latest_posted_at || "",
        is_live_today: Boolean(meta.latest_shortcode),
        last_checked_at: nowIso,
        updated_by_name: reqUser.name || "Member",
        notes: "",
      };
      db.workspace.deleted_instagram_account_ids = (db.workspace.deleted_instagram_account_ids || []).filter(
        (d: any) => String(d) !== target.id
      );
      accounts.unshift(target);
      db.workspace.instagram_accounts = accounts;
      igHydrationAttempts.set(target.id, Date.now());
      saveDbToFile(true);
      const hydrated = hydrateIgAccountsWithCacheMeta(accounts);
      broadcast({ type: "instagram_tracker:changed", accounts: hydrated });
      return res.json({ account: hydrated[0] || target, accounts: hydrated });
    }

    const diskAvatar = readCachedIgAvatarMeta(target.username);
    const meta = await fetchInstagramPublicMeta(target.username, "", "", {
      forceAvatar: !diskAvatar?.exists || Boolean(req.body?.forceAvatar),
    });
    const nowIso = new Date().toISOString();
    applyInstagramMetaToAccount(target, meta, nowIso, { forcePostUpdate: false });
    target.updated_by_name = reqUser.name || target.updated_by_name || "Member";
    igHydrationAttempts.set(target.id, Date.now());

    saveDbToFile(true);
    const hydrated = hydrateIgAccountsWithCacheMeta(accounts);
    const hydratedTarget = hydrated.find((a: any) => a.id === target.id) || target;
    broadcast({ type: "instagram_tracker:changed", accounts: hydrated });
    res.json({ account: hydratedTarget, accounts: hydrated });
  });

  app.delete("/api/instagram-tracker/:id", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const accounts = ensureInstagramTrackedAccounts();
    const delId = String(req.params.id || "").trim();
    db.workspace.instagram_accounts = accounts.filter((a: any) => a && a.id !== delId);
    db.workspace.deleted_instagram_account_ids = Array.from(
      new Set([...(db.workspace.deleted_instagram_account_ids || []), delId])
    );
    recordServerDeletedIds([delId]);
    saveDbToFile(true);
    const hydrated = hydrateIgAccountsWithCacheMeta(db.workspace.instagram_accounts);
    broadcast({
      type: "instagram_tracker:changed",
      accounts: hydrated,
      deleted_id: delId,
    });
    res.json({ success: true, accounts: hydrated, deleted_id: delId });
  });

  // Global Workspace Search Endpoint
  app.get("/api/search", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    const uid = reqUser.user_id;
    const isAdmin = ["super_admin", "workspace_admin"].includes(reqUser.role);
    const q = String(req.query.q || "").trim().toLowerCase();
    if (!q) {
      return res.json({
        drive_shortcuts: [],
        employees: [],
        tasks: [],
        groups: [],
        messages: [],
        projects: [],
        polls: [],
        marketplace_listings: []
      });
    }

    const canSeeConv = (c: any) => {
      if (!c || !c.id) return false;
      const cid = String(c.id);
      if (cid.startsWith("conv_circle_")) return cid === `conv_circle_${uid}`;
      const mems = Array.isArray(c.member_ids) ? c.member_ids : (Array.isArray(c.members) ? c.members : []);
      if (c.type === "dm") return mems.includes(uid);
      if (c.type === "group") {
        const gType = String(c.group_type || c.visibility || "public").toLowerCase();
        if (gType === "private" || gType === "department") {
          return isAdmin || mems.includes(uid);
        }
        return true;
      }
      return isAdmin || mems.includes(uid);
    };

    const visibleConvIds = new Set(
      (db.conversations || []).filter(canSeeConv).map((c: any) => String(c.id))
    );

    res.json({
      drive_shortcuts: (db.drive_shortcuts || [])
        .filter((d: any) => `${d.name} ${d.description || ""} ${d.category || ""}`.toLowerCase().includes(q))
        .slice(0, 6),
      employees: (db.users || [])
        .filter((u: any) => !u.is_bot && u.role !== "assistant" && `${u.name} ${u.job_title || ""} ${u.department || ""}`.toLowerCase().includes(q))
        .slice(0, 6)
        .map((u: any) => sanitizeUser(u)),
      tasks: (db.tasks || [])
        .filter((t: any) => isTaskAccessible(t, reqUser) && `${t.title} ${t.number_str || ""}`.toLowerCase().includes(q))
        .slice(0, 6),
      groups: (db.conversations || [])
        .filter((c: any) => c.type === "group" && canSeeConv(c) && (c.name || "").toLowerCase().includes(q))
        .slice(0, 6),
      messages: (db.messages || [])
        .filter((m: any) => !m.deleted && visibleConvIds.has(String(m.conversation_id || "")) && (m.text || "").toLowerCase().includes(q))
        .slice(0, 6),
      projects: (db.projects || [])
        .filter((p: any) => canUserAccessProject(reqUser, p) && (p.name || "").toLowerCase().includes(q))
        .slice(0, 6),
      polls: (db.polls || [])
        .filter((p: any) => (!p.conversation_id || visibleConvIds.has(String(p.conversation_id))) && (p.question || "").toLowerCase().includes(q))
        .slice(0, 6),
      marketplace_listings:
        db.workspace?.marketplace_enabled !== false
          ? (db.marketplace_listings || [])
              .filter((l: any) => `${l.title} ${l.category || ""} ${l.seller_name || ""}`.toLowerCase().includes(q))
              .slice(0, 6)
          : []
    });
  });

  // ==================== SAAS MULTI-ROOM, BILLING & PLATFORM OWNER APIs ====================

  const activateRoomSubscription = (slug: string, planId: string, billingCycle: "monthly" | "annual") => {
    const cleanSlug = saas.resolveRoomSlug(slug);
    const roomDb = saas.getRoomDb(cleanSlug);
    const plan = saas.getPlanById(planId);
    const nowIso = new Date().toISOString();
    const expiresDate = new Date();
    expiresDate.setDate(expiresDate.getDate() + (billingCycle === "annual" ? 365 : 30));
    const expiresIso = expiresDate.toISOString();

    if (!roomDb.workspace || typeof roomDb.workspace !== "object") roomDb.workspace = {};
    roomDb.workspace.subscription = {
      plan_id: plan.id,
      plan: plan.id,
      plan_name: plan.name,
      billing_cycle: billingCycle,
      max_members: plan.max_members,
      storage_mb: plan.storage_mb,
      updated_at: nowIso,
      expires_at: plan.monthly_price > 0 ? expiresIso : undefined,
    };

    const meta = saas.roomsMeta[cleanSlug];
    if (meta) {
      meta.plan_id = plan.id;
      meta.billing_cycle = billingCycle;
      meta.expires_at = plan.monthly_price > 0 ? expiresIso : undefined;
    }

    if (cleanSlug === DEFAULT_ROOM_SLUG) {
      saveDbToFile(true);
    } else {
      saas.scheduleSaveRoomDb(cleanSlug, true);
    }
    saas.savePlatformState();

    roomAls.run({ slug: cleanSlug, db: roomDb }, () => {
      broadcast({ type: "workspace:changed", data: roomDb.workspace });
    });
  };

  app.post("/api/saas/upload-branding", uploadSingleFile, async (req: any, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ detail: "File gambar wajib dipilih." });
      }
      const mime = String(req.file.mimetype || "").toLowerCase();
      if (!mime.startsWith("image/")) {
        return res.status(400).json({ detail: "Hanya file gambar (PNG, JPG, WebP, SVG) yang diperbolehkan." });
      }
      const fileId = `brand_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const ext = path.extname(path.basename(req.file.originalname || "logo.png")) || ".png";
      const filename = `${fileId}${ext}`;
      const diskPath = path.resolve(UPLOADS_DIR, filename);
      if (!diskPath.startsWith(path.resolve(UPLOADS_DIR) + path.sep)) {
        return res.status(400).json({ detail: "Nama file tidak valid." });
      }
      putHotFileCache(fileId, req.file.buffer, req.file.mimetype || "image/png", req.file.originalname);
      await fs.promises.writeFile(diskPath, req.file.buffer);
      defaultDb.files[fileId] = {
        id: fileId,
        name: req.file.originalname,
        filename,
        mimetype: req.file.mimetype || "image/png",
        size: req.file.size,
      };
      invalidateUploadedFilesCache();
      void saveUploadedFileToPostgres({
        id: fileId,
        filename,
        originalName: req.file.originalname,
        mimetype: req.file.mimetype || "image/png",
        sizeBytes: req.file.size,
        buffer: req.file.buffer,
      }).catch((e) => {
        console.warn("Failed to persist branding upload in PostgreSQL:", e);
      });
      saveDbToFile(true);
      return res.json({
        id: fileId,
        name: req.file.originalname,
        url: `/api/public/logo/${fileId}`,
      });
    } catch (e: any) {
      return res.status(500).json({ detail: e?.message || "Gagal mengunggah aset branding." });
    }
  });

  app.post("/api/saas/auth/google-lookup", async (req, res) => {
    const { email, name, picture, idToken, auto_enter, target_room_slug } = req.body || {};
    const verifiedFirebase = idToken ? await verifyFirebaseIdTokenSafe(idToken) : null;
    const rawEmail = verifiedFirebase?.email || email;
    const cleanEmail = String(rawEmail || "").toLowerCase().trim();
    if (!cleanEmail || !cleanEmail.includes("@") || !cleanEmail.includes(".")) {
      return res.status(400).json({ detail: "Masukkan alamat Email Google yang valid." });
    }
    const cleanName = String(verifiedFirebase?.name || name || cleanEmail.split("@")[0]).trim();
    const cleanPic = String(verifiedFirebase?.picture || picture || "").trim();

    const rooms = saas.findRoomsForGoogleAccount(cleanEmail);
    const isPlatformOwner = saas.isPlatformOwnerEmail(cleanEmail);
    const lookupToken = signSessionToken(
      `google_lookup_${cleanEmail}`,
      1,
      MASTER_KEY,
      30 * 60 * 1000,
      cleanEmail
    );

    let enteredSession: Record<string, any> | null = null;
    if (auto_enter && rooms.length > 0) {
      const boundRoom = rooms[0];
      const requestedSlug = target_room_slug ? slugifyRoom(target_room_slug) : "";
      const meta = saas.roomsMeta[boundRoom.slug];
      if (meta && meta.status !== "suspended" && (!requestedSlug || requestedSlug === boundRoom.slug)) {
        const roomDb = saas.getRoomDb(boundRoom.slug);
        roomAls.run({ slug: boundRoom.slug, db: roomDb }, () => {
          if (!Array.isArray(roomDb.users)) roomDb.users = [];
          const wasExplicitlyDeleted = isUserExplicitlyDeleted(undefined, cleanEmail);
          const user = roomDb.users.find((u: any) => String(u?.email || "").toLowerCase().trim() === cleanEmail);
          const hasExistingProfileData = Boolean(
            user &&
              !wasExplicitlyDeleted &&
              String(user.name || "").trim() &&
              String(user.department || "").trim() &&
              user.onboarding_completed !== false &&
              user.status === "active"
          );
          if (hasExistingProfileData && user) {
            let userMutated = false;
            const isDefaultSuperAdmin =
              boundRoom.slug === DEFAULT_ROOM_SLUG &&
              ["admin@asliri.local", "saeful@asliri.id", "saeful.rohman@asliri.id"].includes(cleanEmail);
            if (isDefaultSuperAdmin && user.role !== "super_admin") {
              user.role = "super_admin";
              userMutated = true;
            }
            if (!user.auth_provider) {
              user.auth_provider = "google";
              userMutated = true;
            }
            const hasPlaceholderAvatar = !user.avatar || String(user.avatar).includes("dicebear.com");
            if (cleanPic && hasPlaceholderAvatar && user.avatar !== cleanPic) {
              user.avatar = cleanPic;
              user.picture = cleanPic;
              userMutated = true;
            }
            const onlineChanged = setUserOnlineStatus(user.user_id, true);
            const token = issueUserSession(req, res, user);
            if (userMutated) {
              saveDbToFile(false);
            } else if (onlineChanged) {
              saas.scheduleSaveRoomDb(boundRoom.slug, false);
            }
            enteredSession = {
              slug: boundRoom.slug,
              token,
              user: sanitizeUser(user),
              account_vault_entry: buildAccountVaultEntry(user),
              workspace: roomDb.workspace,
              prefs: roomDb.prefs?.[user.user_id] || { theme_mode: "light" },
            };
          }
        });
      }
    }

    res.json({
      email: cleanEmail,
      name: cleanName,
      picture: cleanPic,
      verified_oauth: Boolean(verifiedFirebase),
      rooms,
      is_platform_owner: isPlatformOwner,
      lookup_token: lookupToken,
      entered_session: enteredSession,
    });
  });

  app.get("/api/saas/rooms/:slug/public-branding", (req, res) => {
    const cleanSlug = slugifyRoom(req.params.slug);
    const meta = saas.roomsMeta[cleanSlug];
    if (!meta) {
      return res.status(404).json({ detail: `Workspace room "/w/${cleanSlug}" tidak ditemukan.` });
    }
    const rdb = saas.getRoomDb(cleanSlug);
    res.json({
      slug: cleanSlug,
      app_name: "ASLIWORKSPACE",
      name: String(rdb.workspace?.name || meta.name),
      brand_name: String(rdb.workspace?.brand_name || rdb.workspace?.name || meta.brand_name),
      tagline: rdb.workspace?.tagline || "Enterprise Collaboration & Management",
      description: rdb.workspace?.description || "",
      logo_file_id: rdb.workspace?.logo_file_id || "default_workspace_logo",
      favicon_file_id: rdb.workspace?.favicon_file_id || rdb.workspace?.logo_file_id || "default_workspace_logo",
      login_image_file_id: rdb.workspace?.login_image_file_id || "default_login_bg",
      divisions: rdb.workspace?.divisions || DEFAULT_ALIGNED_DIVISIONS,
      allowed_domains: rdb.workspace?.allowed_domains || [],
      auto_join_domain: rdb.workspace?.auto_join_domain !== false,
      require_approval: rdb.workspace?.require_approval !== false,
      custom_domain: meta.custom_domain || "",
      status: meta.status,
    });
  });

  app.post("/api/saas/rooms", async (req, res) => {
    const body = req.body || {};
    const verifiedFirebase = body.idToken ? await verifyFirebaseIdTokenSafe(body.idToken) : null;
    const superAdminEmail = String(verifiedFirebase?.email || body.super_admin_email || "").toLowerCase().trim();
    const superAdminName = String(body.super_admin_name || verifiedFirebase?.name || "").trim();
    const superAdminPicture = String(body.super_admin_picture || verifiedFirebase?.picture || "").trim();

    const existingBinding = saas.findAccountExistingRoom(superAdminEmail);
    if (existingBinding) {
      return res.status(409).json({
        code: "ACCOUNT_ALREADY_IN_WORKSPACE",
        detail: `Akun Google ${superAdminEmail} sudah terhubung ke workspace "${existingBinding.meta.name}". 1 akun Google hanya dapat masuk ke 1 workspace.`,
        existing_room: { slug: existingBinding.slug, name: existingBinding.meta.name },
      });
    }

    const created = saas.createRoom({
      workspace_name: body.workspace_name,
      slug: body.slug,
      tagline: body.tagline,
      description: body.description,
      org_levels: body.org_levels,
      divisions: body.divisions,
      logo_file_id: body.logo_file_id,
      favicon_file_id: body.favicon_file_id,
      login_image_file_id: body.login_image_file_id,
      custom_domain: body.custom_domain,
      allowed_domains: body.allowed_domains,
      auto_join_domain: body.auto_join_domain,
      require_approval: body.require_approval,
      super_admin_name: superAdminName,
      super_admin_email: superAdminEmail,
      super_admin_picture: superAdminPicture,
    });

    if (!created.ok || !created.slug || !created.db) {
      return res.status(400).json({ detail: created.error || "Gagal membuat room workspace baru." });
    }

    const slug = created.slug;
    const roomDb = created.db;
    const adminUser = (roomDb.users || []).find((u: any) => u.email?.toLowerCase() === superAdminEmail);
    if (!adminUser) {
      return res.status(500).json({ detail: "Gagal inisialisasi akun Super Admin room." });
    }

    let token = "";
    roomAls.run({ slug, db: roomDb }, () => {
      syncUserDivisionAndGroupMembership(adminUser);
      token = issueUserSession(req, res, adminUser);
      saas.scheduleSaveRoomDb(slug, true);
    });

    return res.json({
      slug,
      meta: created.meta,
      token,
      user: sanitizeUser(adminUser),
      account_vault_entry: buildAccountVaultEntry(adminUser),
      workspace: roomDb.workspace,
      prefs: roomDb.prefs?.[adminUser.user_id] || { theme_mode: "light" },
    });
  });

  app.post("/api/saas/rooms/:slug/enter", async (req, res) => {
    const cleanSlug = slugifyRoom(req.params.slug);
    const meta = saas.roomsMeta[cleanSlug];
    if (!meta) {
      return res.status(404).json({ detail: `Workspace room "/w/${cleanSlug}" tidak ditemukan.` });
    }
    if (meta.status === "suspended") {
      return res.status(403).json({
        code: "ROOM_SUSPENDED",
        detail: `Workspace room "${meta.name}" sedang dinonaktifkan sementara.`,
      });
    }

    const {
      email,
      name,
      picture,
      idToken,
      department,
      job_title,
      phone,
      work_mode,
      note,
      profile_submitted,
    } = req.body || {};
    const verifiedFirebase = idToken ? await verifyFirebaseIdTokenSafe(idToken) : null;
    const cleanEmail = String(verifiedFirebase?.email || email || "").toLowerCase().trim();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      return res.status(400).json({ detail: "Email Google wajib diisi." });
    }

    const existingBinding = saas.findAccountExistingRoom(cleanEmail, cleanSlug);
    if (existingBinding) {
      return res.status(409).json({
        code: "ACCOUNT_ALREADY_IN_WORKSPACE",
        detail: `Akun ${cleanEmail} sudah terhubung ke workspace "${existingBinding.meta.name}" (/w/${existingBinding.slug}). 1 akun Google hanya dapat masuk ke 1 workspace.`,
        existing_room: { slug: existingBinding.slug, name: existingBinding.meta.name },
      });
    }

    const roomDb = saas.getRoomDb(cleanSlug);
    return roomAls.run({ slug: cleanSlug, db: roomDb }, () => {
      if (!Array.isArray(roomDb.users)) roomDb.users = [];
      const wasExplicitlyDeleted = isUserExplicitlyDeleted(undefined, cleanEmail);
      let user = roomDb.users.find((u: any) => String(u?.email || "").toLowerCase().trim() === cleanEmail);

      if (user && !wasExplicitlyDeleted && (user.status === "inactive" || user.status === "rejected")) {
        return res.status(403).json({
          status: "inactive",
          detail: "Akun Anda dinonaktifkan atau ditolak di workspace ini.",
        });
      }

      const invitation = (Array.isArray(roomDb.invitations) ? roomDb.invitations : []).find(
        (inv: any) => !inv?.used && String(inv?.email || "").toLowerCase().trim() === cleanEmail
      );
      const emailDomain = cleanEmail.split("@")[1] || "";
      const isAsliDomain = emailDomain === "asliri.id";
      const allowedDomains = Array.isArray(roomDb.workspace?.allowed_domains) ? roomDb.workspace.allowed_domains : [];
      const canAutoJoinDomain =
        isAsliDomain ||
        (roomDb.workspace?.auto_join_domain !== false &&
          Boolean(emailDomain) &&
          allowedDomains.some((d: string) => String(d || "").toLowerCase().replace(/^@+/, "").trim() === emailDomain));
      const isDefaultSuperAdmin =
        cleanSlug === DEFAULT_ROOM_SLUG &&
        ["admin@asliri.local", "saeful@asliri.id", "saeful.rohman@asliri.id"].includes(cleanEmail);
      const isRoomOwner =
        !wasExplicitlyDeleted && String(meta.owner_email || "").toLowerCase().trim() === cleanEmail;

      const hasExistingProfileData = Boolean(
        user &&
          !wasExplicitlyDeleted &&
          String(user.name || "").trim() &&
          String(user.department || "").trim() &&
          user.onboarding_completed !== false &&
          user.status === "active"
      );
      const existingActiveMember = hasExistingProfileData;

      // @asliri.id, domain perusahaan terotorisasi, undangan resmi (unused), owner aktif, atau akun yang sudah aktif + onboarding dapat langsung aktif;
      // semua akun di luar @asliri.id yang belum di-approve wajib isi data dan menunggu approval Super Admin.
      const isAutoApproveEligible = Boolean(
        existingActiveMember || isAsliDomain || canAutoJoinDomain || invitation || isRoomOwner || isDefaultSuperAdmin
      );

      if (user && !wasExplicitlyDeleted && user.status === "pending" && !isAutoApproveEligible) {
        return res.status(403).json({
          status: "pending",
          detail: "Data diri Anda sudah dikirim dan sedang menunggu approval Super Admin room. Anda dapat masuk setelah disetujui.",
        });
      }

      const needsOnboarding = !user || wasExplicitlyDeleted || user.onboarding_completed === false || (!existingActiveMember && !hasExistingProfileData);

      const googleNameFallback = String(verifiedFirebase?.name || name || cleanEmail.split("@")[0]).trim();
      const googlePic = String(verifiedFirebase?.picture || picture || "").trim();
      const roomDivisions =
        Array.isArray(roomDb.workspace?.divisions) && roomDb.workspace.divisions.length > 0
          ? roomDb.workspace.divisions
          : DEFAULT_ALIGNED_DIVISIONS;

      if (needsOnboarding && profile_submitted !== true) {
        const existingTitle = wasExplicitlyDeleted ? "" : String(user?.job_title || "").trim();
        const sanitizeTitle = ["Staff Member", "Anggota Tim", "Workspace Administrator"].includes(existingTitle)
          ? ""
          : existingTitle;
        const existingName = wasExplicitlyDeleted ? "" : String(user?.name || "").trim();
        const sanitizeName = existingName && existingName !== "Super Admin" ? existingName : "";
        return res.json({
          status: "needs_onboarding",
          requires_profile_data: true,
          was_removed: wasExplicitlyDeleted,
          auto_approve_eligible: isAutoApproveEligible,
          flow: "enter",
          room: {
            slug: cleanSlug,
            name: String(roomDb.workspace?.name || meta.name),
            brand_name: String(roomDb.workspace?.brand_name || meta.brand_name || meta.name),
            divisions: roomDivisions,
          },
          google_profile: {
            email: cleanEmail,
            name: sanitizeName || googleNameFallback,
            picture: (wasExplicitlyDeleted ? googlePic : user?.avatar || googlePic) || "",
            department: wasExplicitlyDeleted ? "" : (user?.department || ""),
            job_title: sanitizeTitle,
            phone: wasExplicitlyDeleted ? "" : (user?.phone || ""),
            work_mode: wasExplicitlyDeleted ? "On-site" : (user?.work_mode || "On-site"),
            bio: wasExplicitlyDeleted ? "" : (user?.bio || ""),
          },
        });
      }

      if (needsOnboarding && profile_submitted === true) {
        const cleanName = String(verifiedFirebase?.name || name || "").trim();
        const cleanDept = String(department || "").trim();
        const cleanTitle = String(job_title || "").trim();
        const cleanPhone = String(phone || "").trim();
        if (!cleanName || !cleanDept || !cleanTitle || !cleanPhone) {
          return res.status(400).json({
            detail: "Nama lengkap, divisi, jabatan/posisi, dan nomor WhatsApp/telepon wajib diisi terlebih dahulu.",
          });
        }
      }

      if ((!user || user.status !== "active") && isAutoApproveEligible) {
        const qCheck = saas.checkRoomMemberQuota(cleanSlug);
        if (qCheck.exceeded) {
          return res.status(402).json({
            code: "QUOTA_EXCEEDED",
            detail: `Kuota anggota paket ${qCheck.plan.name} di room "${meta.name}" (maks. ${qCheck.max} anggota) sudah penuh. Hubungi Super Admin room untuk upgrade paket.`,
            quota: qCheck,
          });
        }
      }

      const nowIso = new Date().toISOString();
      const resolvedName = String(verifiedFirebase?.name || name || user?.name || cleanEmail.split("@")[0]).trim();
      const resolvedPic = String(
        googlePic || user?.avatar || user?.picture || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(resolvedName)}`
      ).trim();
      const cleanDept = String(department || user?.department || roomDivisions[0] || "Management").trim();
      const cleanTitle = String(job_title || user?.job_title || "Anggota Tim").trim();
      const cleanPhone = String(phone || user?.phone || "").trim();
      const cleanWorkMode = String(work_mode || user?.work_mode || "On-site").trim() || "On-site";
      const cleanNote = String(note || "").trim();

      let userMutated = false;
      if (!user) {
        user = {
          user_id: `user_g_${crypto.createHash("sha1").update(`${cleanSlug}:${cleanEmail}`).digest("hex").slice(0, 10)}`,
          email: cleanEmail,
          name: resolvedName,
          role: invitation?.role || (isRoomOwner || isDefaultSuperAdmin ? "super_admin" : "employee"),
          job_title: cleanTitle,
          department: cleanDept,
          phone: cleanPhone,
          work_mode: cleanWorkMode,
          bio: cleanNote,
          join_date: nowIso.slice(0, 10),
          token_version: 1,
          onboarding_completed: true,
          auth_provider: "google",
          online: isAutoApproveEligible,
          is_demo: false,
          status: isAutoApproveEligible ? "active" : "pending",
          can_access_hr: isRoomOwner || isDefaultSuperAdmin,
          can_access_sales: isRoomOwner || isDefaultSuperAdmin,
          avatar: resolvedPic,
          picture: resolvedPic,
        };
        roomDb.users.push(user);
        userMutated = true;
      } else {
        if (needsOnboarding && profile_submitted === true) {
          user.name = resolvedName;
          user.department = cleanDept;
          user.job_title = cleanTitle;
          user.phone = cleanPhone;
          user.work_mode = cleanWorkMode;
          if (cleanNote) user.bio = cleanNote;
          userMutated = true;
        }
        if (isDefaultSuperAdmin && user.role !== "super_admin") {
          user.role = "super_admin";
          userMutated = true;
        }
        if (isAutoApproveEligible && user.status === "pending") {
          user.status = "active";
          userMutated = true;
        }
        if (!user.auth_provider) {
          user.auth_provider = "google";
          userMutated = true;
        }
        const hasPlaceholderAvatar = !user.avatar || String(user.avatar).includes("dicebear.com");
        if (googlePic && hasPlaceholderAvatar && user.avatar !== googlePic) {
          user.avatar = googlePic;
          user.picture = googlePic;
          userMutated = true;
        } else if (resolvedPic && !user.avatar) {
          user.avatar = resolvedPic;
          user.picture = resolvedPic;
          userMutated = true;
        }
        if (user.onboarding_completed !== true) {
          user.onboarding_completed = true;
          userMutated = true;
        }
      }

      if (invitation && !invitation.used) {
        invitation.used = true;
        userMutated = true;
      }
      if (wasExplicitlyDeleted) {
        unmarkUserDeleted(user.user_id, cleanEmail);
        userMutated = true;
      }
      if (userMutated) {
        syncUserDivisionAndGroupMembership(user);
      }

      if (!isAutoApproveEligible) {
        user.online = false;
        user.status = "pending";
        if (!Array.isArray(roomDb.access_requests)) roomDb.access_requests = [];
        const existingReq = roomDb.access_requests.find(
          (r: any) => String(r?.email || "").toLowerCase().trim() === cleanEmail && r?.status === "pending"
        );
        const reqId = existingReq?.id || `req_${Date.now()}`;
        const accessReq = existingReq || {
          id: reqId,
          name: resolvedName,
          email: cleanEmail,
          department: cleanDept,
          job_title: cleanTitle,
          phone: cleanPhone,
          note: cleanNote || `Pendaftaran masuk room ${meta.name}`,
          status: "pending",
          created_at: nowIso,
        };
        if (!existingReq) {
          roomDb.access_requests.unshift(accessReq);
          const approvers = roomDb.users.filter((u: any) =>
            u && !u.is_bot && (u.role === "super_admin" || u.role === "workspace_admin")
          );
          const targetApprovers = approvers.length > 0 ? approvers : roomDb.users.slice(0, 1);
          targetApprovers.forEach((admin: any) => {
            if (!admin?.user_id) return;
            const convId = `conv_circle_${admin.user_id}`;
            let conv = (roomDb.conversations || []).find((c: any) => c.id === convId);
            if (!conv) {
              conv = {
                id: convId,
                type: "dm",
                name: roomDb.workspace?.assistant_name || "Asli",
                admin_ids: [CIRCLE_BOT_ID],
                members: [CIRCLE_BOT_ID, admin.user_id],
                member_ids: [CIRCLE_BOT_ID, admin.user_id],
                unread: 1,
                last_message_preview: `Permohonan akses room dari ${resolvedName}`,
                last_message_at: nowIso,
              };
              roomDb.conversations.unshift(conv);
            } else {
              conv.unread = (conv.unread || 0) + 1;
              conv.last_message_preview = `Permohonan akses room dari ${resolvedName}`;
              conv.last_message_at = nowIso;
            }
            const msg = {
              id: `msg_req_${reqId}_${admin.user_id}`,
              conversation_id: conv.id,
              sender_id: CIRCLE_BOT_ID,
              user_id: CIRCLE_BOT_ID,
              text: `Halo ${String(admin.name || "Admin").split(" ")[0]}! Ada pendaftar baru di luar @asliri.id (${cleanEmail}) untuk divisi ${cleanDept}. Silakan tinjau approval di bawah ini:`,
              type: "access_request_card",
              access_request: accessReq,
              created_at: nowIso,
            };
            roomDb.messages.push(msg);
            broadcast({ type: "message:new", data: { ...msg, member_ids: [CIRCLE_BOT_ID, admin.user_id] } });

            createNotification({
              user_id: admin.user_id,
              title: "Permohonan Masuk Room Baru",
              body: `${resolvedName} (${cleanEmail}) mengisi data profil dan menunggu approval Super Admin.`,
              type: "access_request",
              category: "system",
              access_request: accessReq,
            });
          });
        }
        saveDbToFile(true);
        saas.savePlatformState();
        broadcast({ type: "access_requests:changed" });
        broadcast({ type: "conversations:changed" });
        return res.status(202).json({
          status: "registered_pending",
          detail: "Data diri berhasil disimpan! Akun Anda (di luar @asliri.id) sedang menunggu approval Super Admin sebelum dapat masuk ke workspace.",
          user: sanitizeUser(user),
          access_request: accessReq,
        });
      }

      const onlineChanged = setUserOnlineStatus(user.user_id, true);
      const token = issueUserSession(req, res, user);
      if (userMutated) {
        saveDbToFile(true);
        saas.savePlatformState();
      } else if (onlineChanged) {
        saas.scheduleSaveRoomDb(cleanSlug, false);
      }

      return res.json({
        slug: cleanSlug,
        token,
        user: sanitizeUser(user),
        account_vault_entry: buildAccountVaultEntry(user),
        workspace: roomDb.workspace,
        prefs: roomDb.prefs?.[user.user_id] || { theme_mode: "light" },
      });
    });
  });

  app.post("/api/saas/rooms/join-by-code", async (req, res) => {
    const {
      invite_code,
      email,
      name,
      picture,
      idToken,
      department,
      job_title,
      phone,
      work_mode,
      note,
      profile_submitted,
    } = req.body || {};
    const verifiedFirebase = idToken ? await verifyFirebaseIdTokenSafe(idToken) : null;
    const cleanEmail = String(verifiedFirebase?.email || email || "").toLowerCase().trim();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      return res.status(400).json({ detail: "Email Google wajib diisi sebelum bergabung dengan kode." });
    }
    const cleanCode = String(invite_code || "").trim().toUpperCase();
    const found = saas.findRoomByInviteCode(cleanCode);
    if (!found) {
      return res.status(404).json({ detail: "Kode undangan room tidak valid atau tidak ditemukan." });
    }
    if (found.meta.status === "suspended") {
      return res.status(403).json({ detail: `Workspace "${found.meta.name}" sedang disuspend sementara.` });
    }

    const existingBinding = saas.findAccountExistingRoom(cleanEmail, found.slug);
    if (existingBinding) {
      return res.status(409).json({
        code: "ACCOUNT_ALREADY_IN_WORKSPACE",
        detail: `Akun ${cleanEmail} sudah terhubung ke workspace "${existingBinding.meta.name}" (/w/${existingBinding.slug}). 1 akun Google hanya dapat masuk ke 1 workspace.`,
        existing_room: { slug: existingBinding.slug, name: existingBinding.meta.name },
      });
    }

    const { slug: cleanSlug, db: roomDb } = found;
    return roomAls.run({ slug: cleanSlug, db: roomDb }, () => {
      if (!Array.isArray(roomDb.users)) roomDb.users = [];
      const wasExplicitlyDeleted = isUserExplicitlyDeleted(undefined, cleanEmail);
      let user = roomDb.users.find((u: any) => String(u?.email || "").toLowerCase().trim() === cleanEmail);

      if (user && !wasExplicitlyDeleted && (user.status === "inactive" || user.status === "rejected")) {
        return res.status(403).json({
          status: "inactive",
          detail: "Akun Anda dinonaktifkan atau ditolak di workspace ini.",
        });
      }

      const invitation = (Array.isArray(roomDb.invitations) ? roomDb.invitations : []).find(
        (inv: any) => !inv?.used && String(inv?.email || "").toLowerCase().trim() === cleanEmail
      );
      const emailDomain = cleanEmail.split("@")[1] || "";
      const isAsliDomain = emailDomain === "asliri.id";
      const allowedDomains = Array.isArray(roomDb.workspace?.allowed_domains) ? roomDb.workspace.allowed_domains : [];
      const canAutoJoinDomain =
        isAsliDomain ||
        (roomDb.workspace?.auto_join_domain !== false &&
          Boolean(emailDomain) &&
          allowedDomains.some((d: string) => String(d || "").toLowerCase().replace(/^@+/, "").trim() === emailDomain));
      const isRoomOwner =
        !wasExplicitlyDeleted && String(found.meta.owner_email || "").toLowerCase().trim() === cleanEmail;
      const isDefaultSuperAdmin =
        cleanSlug === DEFAULT_ROOM_SLUG &&
        ["admin@asliri.local", "saeful@asliri.id", "saeful.rohman@asliri.id"].includes(cleanEmail);

      const hasExistingProfileData = Boolean(
        user &&
          !wasExplicitlyDeleted &&
          String(user.name || "").trim() &&
          String(user.department || "").trim() &&
          user.onboarding_completed !== false &&
          user.status === "active"
      );
      const existingActiveMember = hasExistingProfileData;

      // Semua akun kecuali @asliri.id (atau undangan resmi unused/owner/sudah aktif) wajib isi data dan menunggu approval Super Admin sebelum dapat masuk
      const isAutoApproveEligible = Boolean(
        existingActiveMember ||
          isAsliDomain ||
          canAutoJoinDomain ||
          invitation ||
          isRoomOwner ||
          isDefaultSuperAdmin
      );

      if (user && !wasExplicitlyDeleted && user.status === "pending" && !isAutoApproveEligible) {
        return res.status(403).json({
          status: "pending",
          detail: "Data diri Anda sudah dikirim dan sedang menunggu approval Super Admin room ini. Anda dapat masuk setelah disetujui.",
        });
      }

      const roomDivisions =
        Array.isArray(roomDb.workspace?.divisions) && roomDb.workspace.divisions.length > 0
          ? roomDb.workspace.divisions
          : DEFAULT_ALIGNED_DIVISIONS;

      const needsOnboarding = !user || wasExplicitlyDeleted || user.onboarding_completed === false || (!existingActiveMember && !hasExistingProfileData);
      const googlePic = String(verifiedFirebase?.picture || picture || "").trim();
      const googleNameFallback = String(verifiedFirebase?.name || name || cleanEmail.split("@")[0]).trim();

      if (needsOnboarding && profile_submitted !== true) {
        const existingTitle = wasExplicitlyDeleted ? "" : String(user?.job_title || "").trim();
        const sanitizeTitle = ["Staff Member", "Anggota Tim", "Workspace Administrator"].includes(existingTitle)
          ? ""
          : existingTitle;
        const existingName = wasExplicitlyDeleted ? "" : String(user?.name || "").trim();
        const sanitizeName = existingName && existingName !== "Super Admin" ? existingName : "";
        return res.json({
          status: "needs_onboarding",
          requires_profile_data: true,
          was_removed: wasExplicitlyDeleted,
          auto_approve_eligible: isAutoApproveEligible,
          flow: "join_by_code",
          invite_code: cleanCode,
          room: {
            slug: cleanSlug,
            name: String(roomDb.workspace?.name || found.meta.name),
            brand_name: String(roomDb.workspace?.brand_name || found.meta.brand_name || found.meta.name),
            divisions: roomDivisions,
          },
          google_profile: {
            email: cleanEmail,
            name: sanitizeName || googleNameFallback,
            picture: (wasExplicitlyDeleted ? googlePic : user?.avatar || googlePic) || "",
            department: wasExplicitlyDeleted ? "" : (user?.department || ""),
            job_title: sanitizeTitle,
            phone: wasExplicitlyDeleted ? "" : (user?.phone || ""),
            work_mode: wasExplicitlyDeleted ? "On-site" : (user?.work_mode || "On-site"),
            bio: wasExplicitlyDeleted ? "" : (user?.bio || ""),
          },
        });
      }

      if (needsOnboarding && profile_submitted === true) {
        const cleanName = String(verifiedFirebase?.name || name || "").trim();
        const cleanDept = String(department || "").trim();
        const cleanTitle = String(job_title || "").trim();
        const cleanPhone = String(phone || "").trim();
        if (!cleanName || !cleanDept || !cleanTitle || !cleanPhone) {
          return res.status(400).json({
            detail: "Nama lengkap, divisi, jabatan/posisi, dan nomor WhatsApp/telepon wajib diisi terlebih dahulu.",
          });
        }
      }

      if ((!user || user.status !== "active") && isAutoApproveEligible) {
        const qCheck = saas.checkRoomMemberQuota(cleanSlug);
        if (qCheck.exceeded) {
          return res.status(402).json({
            code: "QUOTA_EXCEEDED",
            detail: `Kuota anggota paket ${qCheck.plan.name} pada room "${found.meta.name}" (maks. ${qCheck.max} anggota) sudah penuh. Hubungi Super Admin room untuk upgrade paket.`,
            quota: qCheck,
          });
        }
      }

      const nowIso = new Date().toISOString();
      const resolvedName = String(verifiedFirebase?.name || name || user?.name || cleanEmail.split("@")[0]).trim();
      const resolvedPic = String(
        googlePic || user?.avatar || user?.picture || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(resolvedName)}`
      ).trim();
      const cleanDept = String(department || user?.department || roomDivisions[0] || "Management").trim();
      const cleanTitle = String(job_title || user?.job_title || "Anggota Tim").trim();
      const cleanPhone = String(phone || user?.phone || "").trim();
      const cleanWorkMode = String(work_mode || user?.work_mode || "On-site").trim() || "On-site";
      const cleanNote = String(note || "").trim();

      if (!user) {
        user = {
          user_id: `user_g_${crypto.createHash("sha1").update(`${cleanSlug}:${cleanEmail}`).digest("hex").slice(0, 10)}`,
          email: cleanEmail,
          name: resolvedName,
          role: invitation?.role || (isRoomOwner || isDefaultSuperAdmin ? "super_admin" : "employee"),
          job_title: cleanTitle,
          department: cleanDept,
          phone: cleanPhone,
          work_mode: cleanWorkMode,
          bio: cleanNote,
          join_date: nowIso.slice(0, 10),
          token_version: 1,
          onboarding_completed: true,
          auth_provider: "google",
          online: isAutoApproveEligible,
          is_demo: false,
          status: isAutoApproveEligible ? "active" : "pending",
          can_access_hr: isRoomOwner || isDefaultSuperAdmin,
          can_access_sales: isRoomOwner || isDefaultSuperAdmin,
          avatar: resolvedPic,
          picture: resolvedPic,
        };
        roomDb.users.push(user);
      } else {
        if (needsOnboarding && profile_submitted === true) {
          user.name = resolvedName;
          user.department = cleanDept;
          user.job_title = cleanTitle;
          user.phone = cleanPhone;
          user.work_mode = cleanWorkMode;
          if (cleanNote) user.bio = cleanNote;
        }
        if (isDefaultSuperAdmin) user.role = "super_admin";
        user.status = isAutoApproveEligible ? "active" : "pending";
        user.onboarding_completed = true;
      }

      if (invitation) invitation.used = true;
      unmarkUserDeleted(user.user_id, cleanEmail);
      syncUserDivisionAndGroupMembership(user);

      if (!isAutoApproveEligible) {
        user.online = false;
        if (!Array.isArray(roomDb.access_requests)) roomDb.access_requests = [];
        const existingReq = roomDb.access_requests.find(
          (r: any) => String(r?.email || "").toLowerCase().trim() === cleanEmail && r?.status === "pending"
        );
        const reqId = existingReq?.id || `req_${Date.now()}`;
        const accessReq = existingReq || {
          id: reqId,
          name: resolvedName,
          email: cleanEmail,
          department: cleanDept,
          job_title: cleanTitle,
          phone: cleanPhone,
          note: cleanNote || `Bergabung menggunakan kode undangan ${cleanCode}`,
          status: "pending",
          created_at: nowIso,
        };
        if (!existingReq) {
          roomDb.access_requests.unshift(accessReq);
          const approvers = roomDb.users.filter((u: any) =>
            u && !u.is_bot && (u.role === "super_admin" || u.role === "workspace_admin")
          );
          const targetApprovers = approvers.length > 0 ? approvers : roomDb.users.slice(0, 1);
          targetApprovers.forEach((admin: any) => {
            if (!admin?.user_id) return;
            const convId = `conv_circle_${admin.user_id}`;
            let conv = (roomDb.conversations || []).find((c: any) => c.id === convId);
            if (!conv) {
              conv = {
                id: convId,
                type: "dm",
                name: roomDb.workspace?.assistant_name || "Asli",
                admin_ids: [CIRCLE_BOT_ID],
                members: [CIRCLE_BOT_ID, admin.user_id],
                member_ids: [CIRCLE_BOT_ID, admin.user_id],
                unread: 1,
                last_message_preview: `Permohonan bergabung room dari ${resolvedName}`,
                last_message_at: nowIso,
              };
              roomDb.conversations.unshift(conv);
            } else {
              conv.unread = (conv.unread || 0) + 1;
              conv.last_message_preview = `Permohonan bergabung room dari ${resolvedName}`;
              conv.last_message_at = nowIso;
            }
            const msg = {
              id: `msg_req_${reqId}_${admin.user_id}`,
              conversation_id: conv.id,
              sender_id: CIRCLE_BOT_ID,
              user_id: CIRCLE_BOT_ID,
              text: `Halo ${String(admin.name || "Admin").split(" ")[0]}! Ada pendaftar baru di luar @asliri.id (${cleanEmail}) menggunakan kode undangan untuk divisi ${cleanDept}. Silakan tinjau approval di bawah ini:`,
              type: "access_request_card",
              access_request: accessReq,
              created_at: nowIso,
            };
            roomDb.messages.push(msg);
            broadcast({ type: "message:new", data: { ...msg, member_ids: [CIRCLE_BOT_ID, admin.user_id] } });

            createNotification({
              user_id: admin.user_id,
              title: "Permintaan Bergabung Room Baru",
              body: `${resolvedName} (${cleanEmail}) mengajukan bergabung ke room melalui kode undangan dan menunggu approval Super Admin.`,
              type: "access_request",
              category: "system",
              access_request: accessReq,
            });
          });
        }
        saveDbToFile(true);
        saas.savePlatformState();
        broadcast({ type: "access_requests:changed" });
        broadcast({ type: "conversations:changed" });
        return res.status(202).json({
          status: "registered_pending",
          detail: "Data diri berhasil disimpan! Permintaan bergabung Anda sedang menunggu approval Super Admin room ini.",
          user: sanitizeUser(user),
          access_request: accessReq,
        });
      }

      setUserOnlineStatus(user.user_id, true);
      const token = issueUserSession(req, res, user);
      saveDbToFile(true);
      saas.savePlatformState();

      return res.json({
        slug: cleanSlug,
        token,
        user: sanitizeUser(user),
        account_vault_entry: buildAccountVaultEntry(user),
        workspace: roomDb.workspace,
        prefs: roomDb.prefs?.[user.user_id] || { theme_mode: "light" },
      });
    });
  });

  // ---- Workspace Billing & Quota Endpoints (Hanya untuk Super Admin) ----
  app.get("/api/billing/overview", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    if (reqUser.role !== "super_admin") {
      return res.status(403).json({ detail: "Menu Langganan & Kuota hanya berlaku untuk Super Admin." });
    }
    const activeSlug = roomAls.getStore()?.slug || DEFAULT_ROOM_SLUG;
    const meta = saas.getRoomMeta(activeSlug);
    const quota = saas.checkRoomMemberQuota(activeSlug);
    const storageUsedMb = saas.getRoomStorageUsedMb(activeSlug);
    const activePlans = saas.plans.filter((p) => p.is_active);
    const roomTxs = saas.transactions.filter((t) => t.room_slug === activeSlug);

    res.json({
      room_slug: activeSlug,
      room_name: db.workspace?.name || meta?.name,
      invite_code: meta?.invite_code || "",
      active_plan: quota.plan,
      billing_cycle: db.workspace?.subscription?.billing_cycle || meta?.billing_cycle || "monthly",
      expires_at: db.workspace?.subscription?.expires_at || meta?.expires_at || null,
      quota: {
        current_members: quota.current,
        max_members: quota.max,
        exceeded: quota.exceeded,
        remaining: Math.max(0, quota.max - quota.current),
      },
      storage: {
        used_mb: storageUsedMb,
        limit_mb: quota.plan.storage_mb,
      },
      plans: activePlans,
      gateway: saas.getGatewayStatusInfo(),
      transactions: roomTxs,
    });
  });

  app.post("/api/billing/checkout", async (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || reqUser.role !== "super_admin") {
      return res.status(403).json({ detail: "Menu Langganan & Kuota hanya berlaku untuk Super Admin." });
    }
    const activeSlug = roomAls.getStore()?.slug || DEFAULT_ROOM_SLUG;
    const meta = saas.getRoomMeta(activeSlug);
    const { plan_id, billing_cycle = "monthly", method = "qris" } = req.body || {};
    const targetPlan = saas.plans.find((p) => p.id === plan_id && p.is_active);
    if (!targetPlan) {
      return res.status(404).json({ detail: "Paket langganan tidak ditemukan atau sedang nonaktif." });
    }
    const cycle: "monthly" | "annual" = billing_cycle === "annual" ? "annual" : "monthly";
    const amount = cycle === "annual" ? Number(targetPlan.annual_price || 0) : Number(targetPlan.monthly_price || 0);
    const nowIso = new Date().toISOString();
    const txId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const invoiceNo = `INV-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(1000 + Math.random() * 9000)}`;

    // Free plan or zero-price activation immediately
    if (amount <= 0) {
      const tx = {
        id: txId,
        invoice_no: invoiceNo,
        room_slug: activeSlug,
        room_name: String(db.workspace?.name || meta.name),
        plan_id: targetPlan.id,
        plan_name: targetPlan.name,
        billing_cycle: cycle,
        amount: 0,
        method: "free_tier",
        gateway_mode: saas.gatewayConfig.mode,
        gateway_provider: "internal",
        payer_email: reqUser.email,
        status: "paid" as const,
        created_at: nowIso,
        paid_at: nowIso,
      };
      saas.transactions.unshift(tx);
      activateRoomSubscription(activeSlug, targetPlan.id, cycle);
      return res.json({ transaction: tx, instant_activated: true, workspace: db.workspace });
    }

    const gatewayInfo = saas.getGatewayStatusInfo();

    // Live Production Payment Gateway integration (Midtrans Snap or Xendit Invoice via server env secrets)
    if (gatewayInfo.mode === "live") {
      if (gatewayInfo.live_provider === "midtrans") {
        const serverKey = process.env.MIDTRANS_SERVER_KEY;
        if (!serverKey) {
          return res.status(400).json({
            code: "GATEWAY_NOT_CONFIGURED",
            detail: "MIDTRANS_SERVER_KEY belum diisi di environment server. Silakan lengkapi Secrets atau alihkan ke Mode Sandbox Lokal di Platform Owner Console.",
          });
        }
        try {
          const snapBase = saas.gatewayConfig.midtrans_is_production
            ? "https://app.midtrans.com/snap/v1/transactions"
            : "https://app.sandbox.midtrans.com/snap/v1/transactions";
          const authBasic = Buffer.from(`${serverKey}:`).toString("base64");
          const resp = await fetch(snapBase, {
            method: "POST",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Basic ${authBasic}`,
            },
            body: JSON.stringify({
              transaction_details: { order_id: invoiceNo, gross_amount: amount },
              item_details: [
                {
                  id: targetPlan.id,
                  price: amount,
                  quantity: 1,
                  name: `ASLIWORKSPACE ${targetPlan.name} (${cycle})`.slice(0, 50),
                },
              ],
              customer_details: {
                first_name: reqUser.name || "Admin",
                email: reqUser.email,
              },
            }),
          });
          const data: any = await resp.json();
          if (!resp.ok || !data?.redirect_url) {
            return res.status(400).json({
              detail: data?.error_messages?.join(", ") || "Gagal membuat transaksi Midtrans Snap.",
            });
          }
          const tx = {
            id: txId,
            invoice_no: invoiceNo,
            room_slug: activeSlug,
            room_name: String(db.workspace?.name || meta.name),
            plan_id: targetPlan.id,
            plan_name: targetPlan.name,
            billing_cycle: cycle,
            amount,
            method: String(method || "midtrans_snap"),
            gateway_mode: "live" as const,
            gateway_provider: "midtrans",
            payer_email: reqUser.email,
            status: "pending" as const,
            created_at: nowIso,
            snap_url: data.redirect_url,
          };
          saas.transactions.unshift(tx);
          saas.savePlatformState();
          return res.json({ transaction: tx, mode: "live", provider: "midtrans", snap_url: data.redirect_url, snap_token: data.token });
        } catch (err: any) {
          return res.status(502).json({ detail: `Koneksi Midtrans gagal: ${err?.message || "network error"}` });
        }
      } else {
        const xenditKey = process.env.XENDIT_SECRET_KEY;
        if (!xenditKey) {
          return res.status(400).json({
            code: "GATEWAY_NOT_CONFIGURED",
            detail: "XENDIT_SECRET_KEY belum diisi di environment server. Lengkapi Secrets atau ubah gateway ke Sandbox Lokal di Platform Owner Console.",
          });
        }
        try {
          const authBasic = Buffer.from(`${xenditKey}:`).toString("base64");
          const resp = await fetch("https://api.xendit.co/v2/invoices", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Basic ${authBasic}`,
            },
            body: JSON.stringify({
              external_id: invoiceNo,
              amount,
              payer_email: reqUser.email,
              description: `Langganan ASLIWORKSPACE ${targetPlan.name} (${cycle}) - ${meta.name}`,
              currency: "IDR",
            }),
          });
          const data: any = await resp.json();
          if (!resp.ok || !data?.invoice_url) {
            return res.status(400).json({ detail: data?.message || "Gagal membuat Xendit Invoice." });
          }
          const tx = {
            id: txId,
            invoice_no: invoiceNo,
            room_slug: activeSlug,
            room_name: String(db.workspace?.name || meta.name),
            plan_id: targetPlan.id,
            plan_name: targetPlan.name,
            billing_cycle: cycle,
            amount,
            method: String(method || "xendit_invoice"),
            gateway_mode: "live" as const,
            gateway_provider: "xendit",
            payer_email: reqUser.email,
            status: "pending" as const,
            created_at: nowIso,
            snap_url: data.invoice_url,
          };
          saas.transactions.unshift(tx);
          saas.savePlatformState();
          return res.json({ transaction: tx, mode: "live", provider: "xendit", snap_url: data.invoice_url });
        } catch (err: any) {
          return res.status(502).json({ detail: `Koneksi Xendit gagal: ${err?.message || "network error"}` });
        }
      }
    }

    // Local Sandbox Simulator (QRIS / Virtual Account / E-Wallet)
    const cleanMethod = String(method || "qris").toLowerCase();
    const vaMap: Record<string, string> = {
      va_bca: `88081${Math.floor(1000000000 + Math.random() * 8999999999)}`,
      va_mandiri: `89508${Math.floor(1000000000 + Math.random() * 8999999999)}`,
      va_bni: `82410${Math.floor(1000000000 + Math.random() * 8999999999)}`,
      va_bri: `88810${Math.floor(1000000000 + Math.random() * 8999999999)}`,
    };
    const vaNumber = vaMap[cleanMethod] || `ASLI-${Math.floor(10000000 + Math.random() * 89999999)}`;

    const tx = {
      id: txId,
      invoice_no: invoiceNo,
      room_slug: activeSlug,
      room_name: String(db.workspace?.name || meta.name),
      plan_id: targetPlan.id,
      plan_name: targetPlan.name,
      billing_cycle: cycle,
      amount,
      method: cleanMethod,
      gateway_mode: "sandbox" as const,
      gateway_provider: "local_sandbox",
      payer_email: reqUser.email,
      status: "pending" as const,
      created_at: nowIso,
      va_number: vaNumber,
    };
    saas.transactions.unshift(tx);
    saas.savePlatformState();

    res.json({
      transaction: tx,
      mode: "sandbox",
      provider: "local_sandbox",
      va_number: vaNumber,
      qris_code: `ASLIWORKSPACE|${invoiceNo}|${amount}|${activeSlug}`,
    });
  });

  app.post("/api/billing/confirm", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser || reqUser.role !== "super_admin") {
      return res.status(403).json({ detail: "Menu Langganan & Kuota hanya berlaku untuk Super Admin." });
    }
    const activeSlug = roomAls.getStore()?.slug || DEFAULT_ROOM_SLUG;
    const { transaction_id } = req.body || {};
    const tx = saas.transactions.find((t) => t.id === transaction_id && t.room_slug === activeSlug);
    if (!tx) {
      return res.status(404).json({ detail: "Transaksi tidak ditemukan." });
    }
    if (tx.gateway_mode !== "sandbox") {
      return res.status(400).json({ detail: "Transaksi Live Gateway dikonfirmasi otomatis melalui webhook pembayaran." });
    }
    tx.status = "paid";
    tx.paid_at = new Date().toISOString();
    activateRoomSubscription(activeSlug, tx.plan_id, tx.billing_cycle);

    res.json({
      success: true,
      transaction: tx,
      workspace: db.workspace,
    });
  });

  app.post("/api/billing/webhook/midtrans", (req, res) => {
    const { order_id, status_code, gross_amount, signature_key, transaction_status, fraud_status } = req.body || {};
    const serverKey = process.env.MIDTRANS_SERVER_KEY || "";
    if (!serverKey) return res.status(503).json({ detail: "Midtrans webhook belum dikonfigurasi." });
    const expectedSig = crypto
      .createHash("sha512")
      .update(`${order_id}${status_code}${gross_amount}${serverKey}`)
      .digest("hex");
    if (String(signature_key || "") !== expectedSig) {
      return res.status(403).json({ detail: "Invalid Midtrans signature" });
    }
    const tx = saas.transactions.find((t) => t.invoice_no === order_id);
    if (tx) {
      const isSettled =
        transaction_status === "settlement" ||
        (transaction_status === "capture" && fraud_status === "accept");
      if (isSettled) {
        tx.status = "paid";
        tx.paid_at = new Date().toISOString();
        activateRoomSubscription(tx.room_slug, tx.plan_id, tx.billing_cycle);
      } else if (["deny", "cancel", "expire"].includes(String(transaction_status))) {
        tx.status = "failed";
        saas.savePlatformState();
      }
    }
    res.json({ ok: true });
  });

  app.post("/api/billing/webhook/xendit", (req, res) => {
    const expectedTok = process.env.XENDIT_WEBHOOK_TOKEN || "";
    const providedTok = String(req.headers?.["x-callback-token"] || "");
    if (!expectedTok || providedTok !== expectedTok) {
      return res.status(403).json({ detail: "Invalid Xendit callback token" });
    }
    const { external_id, status } = req.body || {};
    const tx = saas.transactions.find((t) => t.invoice_no === external_id);
    if (tx) {
      if (String(status).toUpperCase() === "PAID" || String(status).toUpperCase() === "SETTLED") {
        tx.status = "paid";
        tx.paid_at = new Date().toISOString();
        activateRoomSubscription(tx.room_slug, tx.plan_id, tx.billing_cycle);
      } else if (String(status).toUpperCase() === "EXPIRED") {
        tx.status = "failed";
        saas.savePlatformState();
      }
    }
    res.json({ ok: true });
  });

  // ---- Platform Owner Console (Superpower Admin) ----
  app.post("/api/platform-owner/auth", async (req, res) => {
    const { mode, email, password, idToken } = req.body || {};
    if (mode === "google") {
      const verifiedFirebase = idToken ? await verifyFirebaseIdTokenSafe(idToken) : null;
      const cleanEmail = String(verifiedFirebase?.email || email || "").toLowerCase().trim();
      if (!saas.isPlatformOwnerEmail(cleanEmail)) {
        return res.status(403).json({
          detail: `Akun Google ${cleanEmail || "(kosong)"} tidak terdaftar sebagai Platform Owner. Gunakan akun owner resmi atau login dengan kredensial Superpower Admin.`,
        });
      }
      const ownerRec = saas.getOwnerRecord(cleanEmail);
      const token = saas.signOwnerToken(cleanEmail, ownerRec?.name || "Platform Owner");
      return res.json({
        token,
        owner: ownerRec
          ? saas.sanitizeOwnerProfile(ownerRec)
          : { email: cleanEmail, name: "Platform Owner", role: "superpower_admin" },
      });
    }

    const check = saas.verifyOwnerCredentials(email, password);
    if (!check.ok || !check.owner) {
      return res.status(401).json({ detail: "Email atau passkey Superpower Admin tidak valid." });
    }
    const token = saas.signOwnerToken(check.owner.email, check.owner.name);
    res.json({
      token,
      owner: check.owner,
    });
  });

  app.get("/api/platform-owner/dashboard", (req, res) => {
    const owner = saas.verifyOwnerToken(req);
    if (!owner) {
      return res.status(401).json({ detail: "Sesi Platform Owner tidak valid atau telah berakhir." });
    }
    saas.syncDefaultRoomFromDb();
    res.json({
      owner: { ...owner, role: "superpower_admin" },
      ...saas.buildDashboardPayload(),
    });
  });

  app.put("/api/platform-owner/plans", (req, res) => {
    const owner = saas.verifyOwnerToken(req);
    if (!owner) return res.status(401).json({ detail: "Unauthorized" });
    const incomingPlans = req.body?.plans;
    if (!Array.isArray(incomingPlans) || incomingPlans.length === 0) {
      return res.status(400).json({ detail: "Daftar paket tidak boleh kosong." });
    }
    saas.plans = incomingPlans.map((p: any, idx: number) => ({
      id: String(p.id || `plan_${idx + 1}`).trim(),
      name: String(p.name || `Paket ${idx + 1}`).trim(),
      badge: String(p.badge || "").trim(),
      description: String(p.description || "").trim(),
      monthly_price: Math.max(0, Number(p.monthly_price || 0)),
      annual_price: Math.max(0, Number(p.annual_price || 0)),
      max_members: Math.max(1, Number(p.max_members || 5)),
      storage_mb: Math.max(64, Number(p.storage_mb || 512)),
      highlight: Boolean(p.highlight),
      is_active: p.is_active !== false,
      features: Array.isArray(p.features)
        ? p.features.map((f: any) => String(f || "").trim()).filter(Boolean)
        : [],
    }));
    saas.savePlatformState();
    res.json({ plans: saas.plans });
  });

  app.put("/api/platform-owner/gateway", (req, res) => {
    const owner = saas.verifyOwnerToken(req);
    if (!owner) return res.status(401).json({ detail: "Unauthorized" });
    const { mode, live_provider, midtrans_is_production, enabled_channels } = req.body || {};
    if (mode === "sandbox" || mode === "live") {
      saas.gatewayConfig.mode = mode;
    }
    if (live_provider === "midtrans" || live_provider === "xendit") {
      saas.gatewayConfig.live_provider = live_provider;
    }
    if (typeof midtrans_is_production === "boolean") {
      saas.gatewayConfig.midtrans_is_production = midtrans_is_production;
    }
    if (Array.isArray(enabled_channels)) {
      saas.gatewayConfig.enabled_channels = enabled_channels.map((c: any) => String(c));
    }
    saas.gatewayConfig.updated_at = new Date().toISOString();
    saas.savePlatformState();
    res.json({ gateway: saas.getGatewayStatusInfo() });
  });

  app.put("/api/platform-owner/governance", (req, res) => {
    const owner = saas.verifyOwnerToken(req);
    if (!owner) return res.status(401).json({ detail: "Unauthorized" });
    saas.governance = {
      ...saas.governance,
      ...(req.body || {}),
    };
    saas.savePlatformState();
    res.json({ governance: saas.governance });
  });

  app.patch("/api/platform-owner/rooms/:slug", (req, res) => {
    const owner = saas.verifyOwnerToken(req);
    if (!owner) return res.status(401).json({ detail: "Unauthorized" });
    const cleanSlug = slugifyRoom(req.params.slug);
    const meta = saas.roomsMeta[cleanSlug];
    if (!meta) return res.status(404).json({ detail: "Room tidak ditemukan." });
    const { status, plan_id, custom_domain, regenerate_invite } = req.body || {};
    if (status === "active" || status === "suspended") {
      if (cleanSlug === DEFAULT_ROOM_SLUG && status === "suspended") {
        return res.status(400).json({ detail: "Room utama ASLI WORKSPACE tidak dapat disuspend." });
      }
      meta.status = status;
    }
    if (typeof custom_domain === "string") {
      meta.custom_domain = custom_domain.trim();
    }
    if (regenerate_invite) {
      meta.invite_code = generateInviteCode(cleanSlug, saas.getAllInviteCodes(cleanSlug));
    }
    if (plan_id) {
      activateRoomSubscription(cleanSlug, String(plan_id), meta.billing_cycle || "monthly");
    } else {
      saas.savePlatformState();
    }
    res.json({ meta });
  });

  app.delete("/api/platform-owner/rooms/:slug", (req, res) => {
    const owner = saas.verifyOwnerToken(req);
    if (!owner) return res.status(401).json({ detail: "Unauthorized" });
    const cleanSlug = slugifyRoom(req.params.slug);
    if (cleanSlug === DEFAULT_ROOM_SLUG) {
      return res.status(400).json({ detail: "Room utama ASLI WORKSPACE tidak boleh dihapus." });
    }
    if (!saas.roomsMeta[cleanSlug]) {
      return res.status(404).json({ detail: "Room tidak ditemukan." });
    }
    saas.deleteRoom(cleanSlug);
    res.json({ success: true });
  });

  app.post("/api/platform-owner/transactions/:id/mark-paid", (req, res) => {
    const owner = saas.verifyOwnerToken(req);
    if (!owner) return res.status(401).json({ detail: "Unauthorized" });
    const tx = saas.transactions.find((t) => t.id === req.params.id);
    if (!tx) return res.status(404).json({ detail: "Transaksi tidak ditemukan." });
    tx.status = "paid";
    tx.paid_at = new Date().toISOString();
    activateRoomSubscription(tx.room_slug, tx.plan_id, tx.billing_cycle);
    res.json({ success: true, transaction: tx });
  });

  app.post("/api/platform-owner/backup-all", (req, res) => {
    const owner = saas.verifyOwnerToken(req);
    if (!owner) return res.status(401).json({ detail: "Unauthorized" });
    const dashboard = saas.buildDashboardPayload();
    const snapId = `snap_${Date.now()}`;
    const snapDir = path.join(__dirname, ".platform_backups");
    const bundle: Record<string, any> = {
      snapshot_id: snapId,
      created_at: new Date().toISOString(),
      created_by: owner.email,
      rooms: {},
    };
    for (const r of dashboard.rooms) {
      bundle.rooms[r.slug] = { meta: r, db: saas.getRoomDb(r.slug) };
    }
    try {
      fs.mkdirSync(snapDir, { recursive: true });
      fs.writeFileSync(path.join(snapDir, `${snapId}.json`), JSON.stringify(bundle), "utf-8");
    } catch (e) {
      console.warn("[PlatformOwner] Snapshot disk write failed:", e);
    }
    const snap = {
      id: snapId,
      created_at: new Date().toISOString(),
      created_by: owner.email,
      rooms_count: dashboard.rooms.length,
      total_size_kb: dashboard.kpis.storage_kb,
      note: `Snapshot penuh ${dashboard.rooms.length} room`,
    };
    saas.snapshots.unshift(snap);
    if (saas.snapshots.length > 30) saas.snapshots = saas.snapshots.slice(0, 30);
    saas.savePlatformState();
    void saveWorkspaceSnapshotToPostgres({
      snapshotId: snapId,
      label: snap.note,
      source: "platform_backup",
      revision: saas.platformRevision,
      summary: {
        rooms_count: snap.rooms_count,
        total_size_kb: snap.total_size_kb,
        created_by: snap.created_by,
      },
      payload: cloneJsonSafe(bundle),
    }).catch(() => {});
    res.json({ snapshot: snap, snapshots: saas.snapshots });
  });

  app.get("/api/platform-owner/rooms/:slug/export", (req, res) => {
    const owner = saas.verifyOwnerToken(req);
    if (!owner) return res.status(401).json({ detail: "Unauthorized" });
    const cleanSlug = slugifyRoom(req.params.slug);
    const meta = saas.roomsMeta[cleanSlug];
    if (!meta) return res.status(404).json({ detail: "Room tidak ditemukan." });
    const payload = {
      exported_at: new Date().toISOString(),
      room_slug: cleanSlug,
      meta,
      data: saas.getRoomDb(cleanSlug),
    };
    res.setHeader("Content-Disposition", `attachment; filename="asliworkspace-${cleanSlug}-backup.json"`);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.send(JSON.stringify(payload, null, 2));
  });

  app.patch("/api/platform-owner/account/profile", (req, res) => {
    const owner = saas.verifyOwnerToken(req);
    if (!owner) return res.status(401).json({ detail: "Unauthorized" });
    const { name, job_title, phone } = req.body || {};
    const out = saas.updateOwnerProfile(owner.email, { name, job_title, phone });
    if (!out.ok) return res.status(400).json({ detail: out.error });
    res.json({ owner: out.owner });
  });

  app.put("/api/platform-owner/account/password", (req, res) => {
    const owner = saas.verifyOwnerToken(req);
    if (!owner) return res.status(401).json({ detail: "Unauthorized" });
    const { current_password, new_password, revoke_other_sessions } = req.body || {};
    const out = saas.changeOwnerPassword(owner.email, {
      current_password,
      new_password,
      revoke_other_sessions,
    });
    if (!out.ok) return res.status(400).json({ detail: out.error });
    res.json({ token: out.token, owner: out.owner });
  });

  app.post("/api/platform-owner/account/reset-passkey", (req, res) => {
    const owner = saas.verifyOwnerToken(req);
    if (!owner) return res.status(401).json({ detail: "Unauthorized" });
    const out = saas.resetOwnerPasskey(owner.email);
    if (!out.ok) return res.status(400).json({ detail: out.error });
    res.json({
      generated_passkey: out.generated_passkey,
      token: out.token,
      owner: out.owner,
    });
  });

  app.post("/api/platform-owner/account/revoke-sessions", (req, res) => {
    const owner = saas.verifyOwnerToken(req);
    if (!owner) return res.status(401).json({ detail: "Unauthorized" });
    const out = saas.revokeOwnerSessions(owner.email);
    if (!out.ok) return res.status(400).json({ detail: out.error });
    res.json({ token: out.token, owner: out.owner });
  });

  app.post("/api/platform-owner/account/reset", (req, res) => {
    const owner = saas.verifyOwnerToken(req);
    if (!owner) return res.status(401).json({ detail: "Unauthorized" });
    const mode = req.body?.mode === "telemetry_only" ? "telemetry_only" : "profile_and_governance";
    const out = saas.resetOwnerDefaults(owner.email, mode);
    if (!out.ok) return res.status(400).json({ detail: out.error });
    res.json(out);
  });

  app.post("/api/platform-owner/account/owners", (req, res) => {
    const owner = saas.verifyOwnerToken(req);
    if (!owner) return res.status(401).json({ detail: "Unauthorized" });
    const { email: targetEmail, name: targetName } = req.body || {};
    const out = saas.addPlatformOwnerAccount(targetEmail, targetName);
    if (!out.ok) return res.status(400).json({ detail: out.error });
    res.json({ platform_owners: out.platform_owners });
  });

  app.delete("/api/platform-owner/account/owners", (req, res) => {
    const owner = saas.verifyOwnerToken(req);
    if (!owner) return res.status(401).json({ detail: "Unauthorized" });
    const targetEmail = String(req.body?.email || req.query?.email || "");
    const out = saas.removePlatformOwnerAccount(targetEmail, owner.email);
    if (!out.ok) return res.status(400).json({ detail: out.error });
    res.json({ platform_owners: out.platform_owners });
  });

  // WebSocket handling with cryptographic token verification, presence tracking, and multi-room isolation
  wss.on('connection', (ws: WebSocket, request: any) => {
    let wsSlug = DEFAULT_ROOM_SLUG;
    try {
      const reqUrl = new URL(request?.url || '', `http://${request?.headers?.host || 'localhost'}`);
      wsSlug = saas.resolveRoomSlug(reqUrl.searchParams.get('room'));
      (ws as any)._roomSlug = wsSlug;
      const queryToken = reqUrl.searchParams.get('token');
      const cookies = parseCookies(request?.headers?.cookie);
      roomAls.run({ slug: wsSlug, db: saas.getRoomDb(wsSlug) }, () => {
        const verified = verifyAuthenticatedUserFromToken(queryToken || cookies.circle_session || null);
        if (verified) {
          (ws as any).userId = verified.user_id;
          setUserOnlineStatus(verified.user_id, true);
        }
      });
    } catch {
      (ws as any)._roomSlug = wsSlug;
    }

    ws.on('message', (message: string) => {
      try {
        const data = JSON.parse(message);
        const roomSlug = (ws as any)._roomSlug || DEFAULT_ROOM_SLUG;
        if (data.token) {
          roomAls.run({ slug: roomSlug, db: saas.getRoomDb(roomSlug) }, () => {
            const verified = verifyAuthenticatedUserFromToken(data.token);
            if (verified) {
              (ws as any).userId = verified.user_id;
              setUserOnlineStatus(verified.user_id, true);
            }
          });
        }
        if (data.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong' }));
        }
      } catch {}
    });

    ws.on('close', () => {
      const uid = (ws as any).userId;
      const roomSlug = (ws as any)._roomSlug || DEFAULT_ROOM_SLUG;
      if (!uid) return;
      setTimeout(() => {
        let stillConnected = false;
        wss.clients.forEach((client: any) => {
          if (
            client !== ws &&
            client.readyState === WebSocket.OPEN &&
            client.userId === uid &&
            (client._roomSlug || DEFAULT_ROOM_SLUG) === roomSlug
          ) {
            stillConnected = true;
          }
        });
        if (!stillConnected) {
          roomAls.run({ slug: roomSlug, db: saas.getRoomDb(roomSlug) }, () => {
            setUserOnlineStatus(uid, false);
          });
        }
      }, 4000);
    });
  });

  // Setup Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist'), {
      maxAge: '1y',
      immutable: true,
      setHeaders: (res, filePath) => {
        const base = path.basename(filePath);
        if (filePath.endsWith('.webmanifest')) {
          res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        } else if (base === 'sw.js' || base === 'registerSW.js') {
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        } else if (base === 'index.html') {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        }
      }
    }));
    app.get('*', (req, res, next) => {
      if (req.path.endsWith('.webmanifest') || req.path === '/sw.js' || req.path === '/registerSW.js') {
        return res.status(404).end();
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      return res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  // Keep persistent HTTP connections warm behind Cloudflare / Cloud Run / Nginx reverse proxies (asliworkspace.tech)
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`ASLI Workspace server running on port ${PORT}`);
    void ensurePostgresHydrated();
  });

  const handleShutdown = async (signal: string) => {
    try {
      flushDbToFileSync();
      if (pgHydrated && !isServerBootstrapping) {
        await enqueuePostgresSave();
        await flushPendingSaasPostgresSaves();
      }
      console.log(`[Persistence] Flushed workspace & SaaS DB on ${signal}.`);
    } catch {}
  };
  process.on('SIGINT', () => { void handleShutdown('SIGINT').finally(() => process.exit(0)); });
  process.on('SIGTERM', () => { void handleShutdown('SIGTERM').finally(() => process.exit(0)); });
  process.on('beforeExit', () => { void handleShutdown('beforeExit'); });
}

startServer().catch(console.error);
