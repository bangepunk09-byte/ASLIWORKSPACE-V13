import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Express, Request, Response } from "express";
import { decryptSecret, encryptSecret, getMasterKey } from "./security";
import { lookupPublicSocialProfile } from "./socialPublicSync";
import {
  META_CALLBACK_PATH,
  META_STATE_COOKIE_NAME,
  buildMetaAuthorizeUrl,
  consumeMetaOAuthState,
  createMetaOAuthState,
  discoverInstagramAccountsWithToken,
  exchangeMetaCodeForAccounts,
  fetchMetaFollowersOnly,
  getMetaRedirectUri,
  getPendingDiscovery,
  isMetaOAuthConfigured,
  parseRawCookies,
  renderMetaOAuthCallbackHtml,
  sanitizeDiscoveredAccountsForClient,
  savePendingDiscovery,
  syncBrandFromMetaGraph,
} from "./marketingMetaGraph";

export interface MarketingHubDeps {
  db: any;
  getReqUser: (req: Request) => any;
  sanitizeUser: (u: any) => any;
  saveDbToFile: (immediate?: boolean) => void;
  broadcast: (payload: any, targetUserIds?: string[]) => void;
  createNotification?: (...args: any[]) => any;
  ensureDirectDmConversation?: (...args: any[]) => any;
  isHumanWorkspaceUser?: (uid: string) => boolean;
}

export interface SocialBrandRecord {
  id: string;
  name: string;
  handle: string;
  color: string;
  baseline_followers: number | null;
  current_followers: number | null;
  followers_checked_at: string | null;
  followers_source: "meta_api" | "public" | "baseline";
  connection_mode: "meta_oauth" | "meta_token" | "public_only";
  ig_business_account_id: string | null;
  meta_page_name: string | null;
  encrypted_access_token: string | null;
  last_synced_at: string | null;
  last_sync_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface SocialPostRecord {
  id: string;
  ig_media_id: string | null;
  brand_id: string;
  brand: string;
  account: string;
  caption: string;
  date: string; // YYYY-MM-DD
  format: "Carousel" | "Reel" | "Foto";
  url: string;
  views: number;
  reach: number | null;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  follows: number | null;
  source: "meta_api" | "csv_import" | "seed_2026" | "manual";
  updated_at: string;
}

interface SeedDataset2026 {
  first: string;
  last: string;
  brands: Array<{
    id: string;
    name: string;
    handle: string;
    color: string;
    baseline_followers: number;
    current_followers: number;
    followers_checked_at: string;
  }>;
  posts: Array<{
    brand: string;
    account: string;
    caption: string;
    date: string;
    format: string;
    url: string;
    views: number;
    reach: number | null;
    likes: number;
    comments: number;
    shares: number;
    saves: number;
    follows: number | null;
  }>;
}

const DAILY_META_SYNC_INTERVAL_MS = 12 * 60 * 60 * 1000;
const DAILY_PUBLIC_SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;
const DAILY_SYNC_COOLDOWN_MS = 5 * 60 * 1000;
const syncRunningDbs = new WeakSet<object>();
const syncLastCheckedDbs = new WeakMap<object, number>();

const BRAND_PALETTE = [
  "#6747c7",
  "#087f78",
  "#ad4e1c",
  "#a02b68",
  "#3e6a14",
  "#245c9d",
  "#d94862",
  "#0f766e",
  "#b45309",
  "#4f46e5",
];

let cachedSeed2026: SeedDataset2026 | null = null;

function loadSeed2026(): SeedDataset2026 {
  if (cachedSeed2026) return cachedSeed2026;
  const candidatePaths = [
    path.resolve(process.cwd(), "src/server/marketingSeed2026.json"),
    path.resolve(process.cwd(), "dist/server/marketingSeed2026.json"),
  ];
  for (const p of candidatePaths) {
    if (fs.existsSync(p)) {
      const raw = fs.readFileSync(p, "utf8");
      cachedSeed2026 = JSON.parse(raw) as SeedDataset2026;
      return cachedSeed2026;
    }
  }
  cachedSeed2026 = { first: "2026-01-01", last: "2026-12-07", brands: [], posts: [] };
  return cachedSeed2026;
}

function nowIso(): string {
  return new Date().toISOString();
}

function cleanStr(val: any, maxLen = 4000): string {
  if (val === null || val === undefined) return "";
  return String(val).trim().slice(0, maxLen);
}

function cleanHandle(val: any): string {
  return cleanStr(val, 100)
    .replace(/^https?:\/\/(www\.|m\.)?instagram\.com\//i, "")
    .replace(/^@+/, "")
    .replace(/\/.*$/, "")
    .replace(/\?.*$/, "")
    .trim()
    .toLowerCase();
}

function cleanHexColor(val: any, fallbackIndex = 0): string {
  const s = cleanStr(val, 20);
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s;
  return BRAND_PALETTE[fallbackIndex % BRAND_PALETTE.length];
}

function cleanFormat(val: any): "Carousel" | "Reel" | "Foto" {
  const raw = cleanStr(val, 40).toLowerCase();
  if (raw.includes("reel") || raw.includes("video")) return "Reel";
  if (raw.includes("carousel") || raw.includes("album") || raw.includes("slide")) return "Carousel";
  return "Foto";
}

function cleanDateYmd(val: any): string {
  const s = cleanStr(val, 40);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

function cleanInt(val: any, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.round(n);
}

function cleanNullableInt(val: any): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n);
}

function sanitizeInstagramUrl(val: any): string {
  const s = cleanStr(val, 1000);
  if (!s) return "";
  try {
    const u = new URL(s);
    if (u.protocol === "https:" || u.protocol === "http:") {
      return u.toString();
    }
  } catch {
    return "";
  }
  return "";
}

function normalizePermalinkKey(url: string): string {
  if (!url) return "";
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, "").toLowerCase()}${u.pathname.replace(/\/+$/, "").toLowerCase()}`;
  } catch {
    return url.trim().toLowerCase().replace(/\/+$/, "");
  }
}

function makeFallbackPostSignature(brandName: string, account: string, date: string, caption: string): string {
  const normCaption = cleanStr(caption, 120).toLowerCase().replace(/\s+/g, " ");
  return `${brandName.toLowerCase()}::${account.toLowerCase()}::${date}::${normCaption}`;
}

function createSeededSocialPerfStore(): any {
  const seed = loadSeed2026();
  const ts = nowIso();
  const brandByName = new Map<string, SocialBrandRecord>();

  const brands: SocialBrandRecord[] = seed.brands.map((b, idx) => {
    const rec: SocialBrandRecord = {
      id: b.id,
      name: b.name,
      handle: cleanHandle(b.handle),
      color: cleanHexColor(b.color, idx),
      baseline_followers: b.baseline_followers,
      current_followers: b.current_followers,
      followers_checked_at: b.followers_checked_at || ts,
      followers_source: "baseline",
      connection_mode: "public_only",
      ig_business_account_id: null,
      meta_page_name: null,
      encrypted_access_token: null,
      last_synced_at: null,
      last_sync_error: null,
      created_at: ts,
      updated_at: ts,
    };
    brandByName.set(b.name.toLowerCase(), rec);
    return rec;
  });

  const posts: SocialPostRecord[] = seed.posts.map((p, idx) => {
    const matched = brandByName.get(String(p.brand || "").toLowerCase());
    return {
      id: `igp_2026_${idx + 1}`,
      ig_media_id: null,
      brand_id: matched?.id || `brand_${idx}`,
      brand: matched?.name || cleanStr(p.brand, 80) || "Lainnya",
      account: cleanHandle(p.account) || matched?.handle || "",
      caption: String(p.caption || ""),
      date: cleanDateYmd(p.date),
      format: cleanFormat(p.format),
      url: sanitizeInstagramUrl(p.url),
      views: cleanInt(p.views, 0),
      reach: cleanNullableInt(p.reach),
      likes: cleanInt(p.likes, 0),
      comments: cleanInt(p.comments, 0),
      shares: cleanInt(p.shares, 0),
      saves: cleanInt(p.saves, 0),
      follows: cleanNullableInt(p.follows),
      source: "seed_2026",
      updated_at: ts,
    };
  });

  return {
    version: "social_perf_v3",
    seeded_at: ts,
    last_synced_at: null,
    brands,
    posts,
  };
}

export function ensureMarketingSocialStore(db: any): {
  version: string;
  seeded_at: string | null;
  last_synced_at: string | null;
  brands: SocialBrandRecord[];
  posts: SocialPostRecord[];
} {
  if (!db.marketing_hub || db.marketing_hub.version !== "social_perf_v3") {
    db.marketing_hub = createSeededSocialPerfStore();
  }
  const store = db.marketing_hub;
  if (!Array.isArray(store.brands)) store.brands = [];
  if (!Array.isArray(store.posts)) store.posts = [];
  return store;
}

function sanitizeBrandForClient(b: SocialBrandRecord) {
  return {
    id: b.id,
    name: b.name,
    handle: b.handle,
    color: b.color,
    baseline_followers: b.baseline_followers,
    current_followers: b.current_followers,
    followers_checked_at: b.followers_checked_at,
    followers_source: b.followers_source,
    connection_mode: b.connection_mode,
    ig_business_account_id: b.ig_business_account_id,
    meta_page_name: b.meta_page_name,
    has_meta_token: Boolean(b.encrypted_access_token),
    last_synced_at: b.last_synced_at,
    last_sync_error: b.last_sync_error,
    created_at: b.created_at,
    updated_at: b.updated_at,
  };
}

function canUserAccessMarketingHub(db: any, user: any): boolean {
  if (!user) return false;
  if (db?.workspace?.marketing_enabled === false) return false;
  const role = String(user.role || "").toLowerCase();
  if (role === "super_admin" || role === "workspace_admin" || role === "admin") return true;
  if (user.can_access_marketing === true) return true;
  return false;
}

function upsertPostsIntoStore(
  store: ReturnType<typeof ensureMarketingSocialStore>,
  incoming: Array<Omit<SocialPostRecord, "id" | "updated_at">>
): { inserted: number; updated: number; skipped: number } {
  const byMediaId = new Map<string, number>();
  const byUrl = new Map<string, number>();
  const bySig = new Map<string, number>();

  store.posts.forEach((p, idx) => {
    if (p.ig_media_id) byMediaId.set(p.ig_media_id, idx);
    const urlKey = normalizePermalinkKey(p.url);
    if (urlKey) byUrl.set(urlKey, idx);
    bySig.set(makeFallbackPostSignature(p.brand, p.account, p.date, p.caption), idx);
  });

  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  const ts = nowIso();

  for (const item of incoming) {
    if (!item.brand || !item.date) {
      skipped += 1;
      continue;
    }
    const urlKey = normalizePermalinkKey(item.url);
    const sig = makeFallbackPostSignature(item.brand, item.account, item.date, item.caption);

    let existingIdx: number | undefined;
    if (item.ig_media_id && byMediaId.has(item.ig_media_id)) {
      existingIdx = byMediaId.get(item.ig_media_id);
    } else if (urlKey && byUrl.has(urlKey)) {
      existingIdx = byUrl.get(urlKey);
    } else if (bySig.has(sig)) {
      existingIdx = bySig.get(sig);
    }

    if (existingIdx !== undefined) {
      const prev = store.posts[existingIdx];
      store.posts[existingIdx] = {
        ...prev,
        ...item,
        id: prev.id,
        ig_media_id: item.ig_media_id || prev.ig_media_id,
        reach: item.reach !== null ? item.reach : prev.reach,
        follows: item.follows !== null ? item.follows : prev.follows,
        views: item.views > 0 ? item.views : prev.views,
        updated_at: ts,
      };
      updated += 1;
    } else {
      const nextIdx = store.posts.length;
      const rec: SocialPostRecord = {
        ...item,
        id: `igp_${crypto.randomBytes(6).toString("hex")}`,
        updated_at: ts,
      };
      store.posts.push(rec);
      if (rec.ig_media_id) byMediaId.set(rec.ig_media_id, nextIdx);
      if (urlKey) byUrl.set(urlKey, nextIdx);
      bySig.set(sig, nextIdx);
      inserted += 1;
    }
  }

  return { inserted, updated, skipped };
}

function getDecryptedBrandToken(brand: SocialBrandRecord): string | null {
  if (!brand.encrypted_access_token) return null;
  try {
    return decryptSecret(brand.encrypted_access_token, getMasterKey(process.cwd()));
  } catch {
    return null;
  }
}

async function syncSingleBrandLive(
  store: ReturnType<typeof ensureMarketingSocialStore>,
  brand: SocialBrandRecord,
  followersOnly = false
): Promise<{
  brand_id: string;
  brand_name: string;
  mode: "meta_api" | "public" | "error";
  followers: number | null;
  inserted: number;
  updated: number;
  error?: string;
}> {
  const token = getDecryptedBrandToken(brand);
  const ts = nowIso();

  if (token && brand.ig_business_account_id) {
    try {
      if (followersOnly) {
        const res = await fetchMetaFollowersOnly(brand.ig_business_account_id, token);
        if (res.followers_count !== null) {
          if (brand.baseline_followers === null) {
            brand.baseline_followers = res.followers_count;
          }
          brand.current_followers = res.followers_count;
          brand.followers_source = "meta_api";
        }
        brand.followers_checked_at = res.checked_at;
        brand.last_sync_error = null;
        brand.updated_at = ts;
        return {
          brand_id: brand.id,
          brand_name: brand.name,
          mode: "meta_api",
          followers: brand.current_followers,
          inserted: 0,
          updated: 0,
        };
      }

      const res = await syncBrandFromMetaGraph(
        brand.ig_business_account_id,
        token,
        brand.handle,
        35
      );
      if (res.followers_count !== null) {
        if (brand.baseline_followers === null) {
          brand.baseline_followers = res.followers_count;
        }
        brand.current_followers = res.followers_count;
        brand.followers_source = "meta_api";
      }
      if (res.username && !brand.handle) {
        brand.handle = cleanHandle(res.username);
      }
      brand.followers_checked_at = res.checked_at;
      brand.last_synced_at = res.checked_at;
      brand.last_sync_error = null;
      brand.updated_at = ts;

      const stats = upsertPostsIntoStore(
        store,
        res.posts.map((p) => ({
          ig_media_id: p.ig_media_id,
          brand_id: brand.id,
          brand: brand.name,
          account: cleanHandle(p.account) || brand.handle,
          caption: p.caption,
          date: p.date,
          format: p.format,
          url: p.url,
          views: p.views,
          reach: p.reach,
          likes: p.likes,
          comments: p.comments,
          shares: p.shares,
          saves: p.saves,
          follows: p.follows,
          source: "meta_api" as const,
        }))
      );
      store.last_synced_at = ts;
      return {
        brand_id: brand.id,
        brand_name: brand.name,
        mode: "meta_api",
        followers: brand.current_followers,
        inserted: stats.inserted,
        updated: stats.updated,
      };
    } catch (err: any) {
      const msg = String(err?.message || "Gagal sinkronisasi Meta Graph API");
      brand.last_sync_error = msg;
      brand.updated_at = ts;
      return {
        brand_id: brand.id,
        brand_name: brand.name,
        mode: "error",
        followers: brand.current_followers,
        inserted: 0,
        updated: 0,
        error: msg,
      };
    }
  }

  // Fallback: Public Instagram follower lookup
  if (!brand.handle) {
    return {
      brand_id: brand.id,
      brand_name: brand.name,
      mode: "error",
      followers: brand.current_followers,
      inserted: 0,
      updated: 0,
      error: "Handle Instagram belum diatur",
    };
  }

  try {
    const pub = await lookupPublicSocialProfile("instagram", brand.handle);
    if (typeof pub?.followers === "number" && pub.followers >= 0) {
      if (brand.baseline_followers === null) {
        brand.baseline_followers = pub.followers;
      }
      brand.current_followers = pub.followers;
      brand.followers_source = "public";
      brand.followers_checked_at = pub.fetched_at || ts;
      brand.last_sync_error = null;
      brand.updated_at = ts;
      return {
        brand_id: brand.id,
        brand_name: brand.name,
        mode: "public",
        followers: brand.current_followers,
        inserted: 0,
        updated: 0,
      };
    }
    brand.followers_checked_at = ts;
    brand.last_sync_error = pub?.sync_note || "Profil publik tidak mengembalikan jumlah followers terbaru";
    brand.updated_at = ts;
    return {
      brand_id: brand.id,
      brand_name: brand.name,
      mode: "error",
      followers: brand.current_followers,
      inserted: 0,
      updated: 0,
      error: brand.last_sync_error || undefined,
    };
  } catch (err: any) {
    const msg = String(err?.message || "Gagal cek followers publik");
    brand.last_sync_error = msg;
    brand.updated_at = ts;
    return {
      brand_id: brand.id,
      brand_name: brand.name,
      mode: "error",
      followers: brand.current_followers,
      inserted: 0,
      updated: 0,
      error: msg,
    };
  }
}

export async function evaluateDailySocialAccountSync(args: {
  db: any;
  saveDbToFile: (immediate?: boolean) => void;
  broadcast: (payload: any, targetUserIds?: string[]) => void;
}): Promise<{ synced: number }> {
  const { db, saveDbToFile, broadcast } = args;
  if (!db || db.workspace?.marketing_enabled === false) return { synced: 0 };
  if (!db.marketing_hub || db.marketing_hub.version !== "social_perf_v3") return { synced: 0 };

  const now = Date.now();
  const lastCheck = syncLastCheckedDbs.get(db) || 0;
  if (now - lastCheck < DAILY_SYNC_COOLDOWN_MS || syncRunningDbs.has(db)) {
    return { synced: 0 };
  }
  syncLastCheckedDbs.set(db, now);
  syncRunningDbs.add(db);

  let synced = 0;
  try {
    const store = ensureMarketingSocialStore(db);
    for (const brand of store.brands) {
      const hasMeta = Boolean(brand.encrypted_access_token && brand.ig_business_account_id);
      const lastTs = brand.last_synced_at
        ? new Date(brand.last_synced_at).getTime()
        : brand.followers_checked_at
        ? new Date(brand.followers_checked_at).getTime()
        : 0;
      const interval = hasMeta ? DAILY_META_SYNC_INTERVAL_MS : DAILY_PUBLIC_SYNC_INTERVAL_MS;
      if (hasMeta && (!lastTs || now - lastTs >= interval)) {
        const res = await syncSingleBrandLive(store, brand, false);
        if (res.mode !== "error") synced += 1;
      }
    }
    if (synced > 0) {
      saveDbToFile(false);
      broadcast({ type: "marketing:changed", reason: "daily_sync" });
    }
  } finally {
    syncRunningDbs.delete(db);
  }
  return { synced };
}

export function registerMarketingHubRoutes(app: Express, deps: MarketingHubDeps) {
  const { db, getReqUser, saveDbToFile, broadcast } = deps;

  const requireMarketing = (req: Request, res: Response): any | null => {
    const user = getReqUser(req);
    if (!user) {
      res.status(401).json({ error: "Silakan masuk terlebih dahulu" });
      return null;
    }
    if (!canUserAccessMarketingHub(db, user)) {
      res.status(403).json({ error: "Akses Marketing Hub tidak diizinkan" });
      return null;
    }
    return user;
  };

  const getRoomSlug = (req: Request): string => {
    return cleanStr(req.headers["x-room-slug"] || db?.workspace?.slug || "default", 80) || "default";
  };

  // 1. Main dashboard payload (brands + posts + Meta OAuth configuration status)
  app.get("/api/marketing/social-dashboard", (req, res) => {
    const user = requireMarketing(req, res);
    if (!user) return;
    const store = ensureMarketingSocialStore(db);
    res.json({
      brands: store.brands.map(sanitizeBrandForClient),
      posts: store.posts,
      seeded_at: store.seeded_at,
      last_synced_at: store.last_synced_at,
      meta_oauth_configured: isMetaOAuthConfigured(),
      meta_redirect_uri: getMetaRedirectUri(),
    });
  });

  // Legacy alias so any stale hover-prefetch never 404s
  app.get("/api/marketing/overview", (req, res) => {
    const user = requireMarketing(req, res);
    if (!user) return;
    const store = ensureMarketingSocialStore(db);
    res.json({
      brands: store.brands.map(sanitizeBrandForClient),
      posts: store.posts,
      seeded_at: store.seeded_at,
      last_synced_at: store.last_synced_at,
      meta_oauth_configured: isMetaOAuthConfigured(),
      meta_redirect_uri: getMetaRedirectUri(),
    });
  });

  // 2. Dynamic Brand CRUD per workspace
  app.post("/api/marketing/brands", (req, res) => {
    const user = requireMarketing(req, res);
    if (!user) return;
    const store = ensureMarketingSocialStore(db);
    const name = cleanStr(req.body?.name, 80);
    const handle = cleanHandle(req.body?.handle);
    if (!name) {
      res.status(400).json({ error: "Nama brand wajib diisi" });
      return;
    }
    if (store.brands.some((b) => b.name.toLowerCase() === name.toLowerCase())) {
      res.status(409).json({ error: "Brand dengan nama tersebut sudah ada di workspace ini" });
      return;
    }

    const baseline = cleanNullableInt(req.body?.baseline_followers);
    const current = cleanNullableInt(req.body?.current_followers) ?? baseline;
    const ts = nowIso();
    const brand: SocialBrandRecord = {
      id: `brand_${crypto.randomBytes(6).toString("hex")}`,
      name,
      handle,
      color: cleanHexColor(req.body?.color, store.brands.length),
      baseline_followers: baseline,
      current_followers: current,
      followers_checked_at: current !== null ? ts : null,
      followers_source: "baseline",
      connection_mode: "public_only",
      ig_business_account_id: null,
      meta_page_name: null,
      encrypted_access_token: null,
      last_synced_at: null,
      last_sync_error: null,
      created_at: ts,
      updated_at: ts,
    };
    store.brands.push(brand);
    saveDbToFile(true);
    broadcast({ type: "marketing:changed", reason: "brand_created" });
    res.status(201).json({ brand: sanitizeBrandForClient(brand) });
  });

  app.patch("/api/marketing/brands/:id", (req, res) => {
    const user = requireMarketing(req, res);
    if (!user) return;
    const store = ensureMarketingSocialStore(db);
    const brand = store.brands.find((b) => b.id === req.params.id);
    if (!brand) {
      res.status(404).json({ error: "Brand tidak ditemukan" });
      return;
    }

    const prevName = brand.name;
    if (req.body?.name !== undefined) {
      const nextName = cleanStr(req.body.name, 80);
      if (!nextName) {
        res.status(400).json({ error: "Nama brand tidak boleh kosong" });
        return;
      }
      if (
        store.brands.some(
          (b) => b.id !== brand.id && b.name.toLowerCase() === nextName.toLowerCase()
        )
      ) {
        res.status(409).json({ error: "Nama brand sudah dipakai di workspace ini" });
        return;
      }
      brand.name = nextName;
      if (nextName !== prevName) {
        for (const p of store.posts) {
          if (p.brand_id === brand.id || p.brand === prevName) {
            p.brand_id = brand.id;
            p.brand = nextName;
          }
        }
      }
    }
    if (req.body?.handle !== undefined) {
      brand.handle = cleanHandle(req.body.handle);
    }
    if (req.body?.color !== undefined) {
      brand.color = cleanHexColor(req.body.color, 0);
    }
    if (req.body?.baseline_followers !== undefined) {
      brand.baseline_followers = cleanNullableInt(req.body.baseline_followers);
    }
    if (req.body?.current_followers !== undefined) {
      brand.current_followers = cleanNullableInt(req.body.current_followers);
      brand.followers_checked_at = nowIso();
    }
    if (req.body?.disconnect_meta === true) {
      brand.encrypted_access_token = null;
      brand.ig_business_account_id = null;
      brand.meta_page_name = null;
      brand.connection_mode = "public_only";
      brand.last_sync_error = null;
    }

    brand.updated_at = nowIso();
    saveDbToFile(true);
    broadcast({ type: "marketing:changed", reason: "brand_updated" });
    res.json({ brand: sanitizeBrandForClient(brand) });
  });

  app.delete("/api/marketing/brands/:id", (req, res) => {
    const user = requireMarketing(req, res);
    if (!user) return;
    const store = ensureMarketingSocialStore(db);
    const idx = store.brands.findIndex((b) => b.id === req.params.id);
    if (idx < 0) {
      res.status(404).json({ error: "Brand tidak ditemukan" });
      return;
    }
    const [removed] = store.brands.splice(idx, 1);
    const removePosts = req.query?.keep_posts !== "true";
    if (removePosts) {
      store.posts = store.posts.filter(
        (p) => p.brand_id !== removed.id && p.brand.toLowerCase() !== removed.name.toLowerCase()
      );
    }
    saveDbToFile(true);
    broadcast({ type: "marketing:changed", reason: "brand_deleted" });
    res.json({ ok: true, deleted_brand_id: removed.id });
  });

  // 3. Followers refresh (Meta API first, fallback to public Instagram check)
  app.post("/api/marketing/followers/refresh", async (req, res) => {
    const user = requireMarketing(req, res);
    if (!user) return;
    const store = ensureMarketingSocialStore(db);
    const targetBrandId = cleanStr(req.body?.brand_id, 80);
    const targets = targetBrandId
      ? store.brands.filter((b) => b.id === targetBrandId)
      : store.brands;

    if (targets.length === 0) {
      res.status(404).json({ error: "Brand tidak ditemukan" });
      return;
    }

    const results = [];
    for (const brand of targets) {
      const r = await syncSingleBrandLive(store, brand, true);
      results.push(r);
    }
    saveDbToFile(true);
    broadcast({ type: "marketing:changed", reason: "followers_refreshed" });
    res.json({
      results,
      brands: store.brands.map(sanitizeBrandForClient),
    });
  });

  // 4. Full Live Sync (Meta Graph API posts + insights + followers, fallback public followers)
  app.post("/api/marketing/sync", async (req, res) => {
    const user = requireMarketing(req, res);
    if (!user) return;
    const store = ensureMarketingSocialStore(db);
    const targetBrandId = cleanStr(req.body?.brand_id, 80);
    const targets = targetBrandId
      ? store.brands.filter((b) => b.id === targetBrandId)
      : store.brands;

    if (targets.length === 0) {
      res.status(404).json({ error: "Tidak ada brand untuk disinkronkan" });
      return;
    }

    const results = [];
    for (const brand of targets) {
      const r = await syncSingleBrandLive(store, brand, false);
      results.push(r);
    }
    store.last_synced_at = nowIso();
    saveDbToFile(true);
    broadcast({ type: "marketing:changed", reason: "live_sync" });
    res.json({
      results,
      brands: store.brands.map(sanitizeBrandForClient),
      posts: store.posts,
      last_synced_at: store.last_synced_at,
    });
  });

  // 5. Meta OAuth 2.0 Popup Flow (iframe-safe, APP_URL redirect_uri, browser-bound state nonce)
  app.get("/api/marketing/meta/oauth-url", (req, res) => {
    const user = requireMarketing(req, res);
    if (!user) return;
    if (!isMetaOAuthConfigured()) {
      res.status(400).json({
        error:
          "META_APP_ID dan META_APP_SECRET belum diatur di Settings > Secrets. Anda tetap bisa menghubungkan akun via Access Token langsung.",
        meta_redirect_uri: getMetaRedirectUri(),
      });
      return;
    }
    const roomSlug = getRoomSlug(req);
    const { state, nonce } = createMetaOAuthState(String(user.user_id), roomSlug);
    res.cookie(META_STATE_COOKIE_NAME, nonce, {
      httpOnly: true,
      secure: true,
      sameSite: "none",
      path: META_CALLBACK_PATH,
      maxAge: 10 * 60 * 1000,
    });
    res.json({
      url: buildMetaAuthorizeUrl(state),
      redirect_uri: getMetaRedirectUri(),
    });
  });

  app.get([META_CALLBACK_PATH, `${META_CALLBACK_PATH}/`], async (req, res) => {
    const error = typeof req.query["error_message"] === "string"
      ? req.query["error_message"]
      : typeof req.query["error"] === "string"
      ? req.query["error"]
      : undefined;
    const code = typeof req.query["code"] === "string" ? req.query["code"] : undefined;
    const state = typeof req.query["state"] === "string" ? req.query["state"] : undefined;
    const cookies = parseRawCookies(req.headers?.cookie);
    const stateNonce = cookies[META_STATE_COOKIE_NAME];

    res.clearCookie(META_STATE_COOKIE_NAME, {
      httpOnly: true,
      secure: true,
      sameSite: "none",
      path: META_CALLBACK_PATH,
    });

    const verified = consumeMetaOAuthState(state, stateNonce);
    if (error || !code || !verified) {
      res
        .status(400)
        .type("html")
        .send(
          renderMetaOAuthCallbackHtml(false, {
            error: error || "Sesi OAuth Meta tidak valid atau sudah kedaluwarsa.",
          })
        );
      return;
    }

    try {
      const accounts = await exchangeMetaCodeForAccounts(code);
      const discoveryId = savePendingDiscovery(
        verified.userId,
        verified.roomSlug,
        "oauth",
        accounts
      );
      res.type("html").send(
        renderMetaOAuthCallbackHtml(true, {
          discovery_id: discoveryId,
          count: accounts.length,
        })
      );
    } catch (err: any) {
      res
        .status(500)
        .type("html")
        .send(
          renderMetaOAuthCallbackHtml(false, {
            error: String(err?.message || "Gagal menukar token Meta Graph API"),
          })
        );
    }
  });

  // Direct Meta System User / Page Token inspection (zero Meta App Review wait!)
  app.post("/api/marketing/meta/inspect-token", async (req, res) => {
    const user = requireMarketing(req, res);
    if (!user) return;
    const rawToken = cleanStr(req.body?.access_token, 2000);
    if (!rawToken || rawToken.length < 20) {
      res.status(400).json({ error: "Access token Meta tidak valid" });
      return;
    }
    try {
      const accounts = await discoverInstagramAccountsWithToken(rawToken);
      const discoveryId = savePendingDiscovery(
        String(user.user_id),
        getRoomSlug(req),
        "direct_token",
        accounts
      );
      res.json({
        discovery_id: discoveryId,
        accounts: sanitizeDiscoveredAccountsForClient(accounts),
      });
    } catch (err: any) {
      res.status(400).json({
        error: String(err?.message || "Token Meta gagal diverifikasi ke Graph API"),
      });
    }
  });

  app.get("/api/marketing/meta/discoveries/:discoveryId", (req, res) => {
    const user = requireMarketing(req, res);
    if (!user) return;
    const entry = getPendingDiscovery(
      String(req.params.discoveryId || ""),
      String(user.user_id),
      getRoomSlug(req)
    );
    if (!entry) {
      res.status(404).json({ error: "Sesi penemuan akun Meta tidak ditemukan atau kedaluwarsa" });
      return;
    }
    res.json({
      source: entry.source,
      accounts: sanitizeDiscoveredAccountsForClient(entry.accounts),
    });
  });

  app.post("/api/marketing/meta/connect-discovered", async (req, res) => {
    const user = requireMarketing(req, res);
    if (!user) return;
    const store = ensureMarketingSocialStore(db);
    const discoveryId = cleanStr(req.body?.discovery_id, 120);
    const igAccountId = cleanStr(req.body?.ig_account_id, 120);
    const brandId = cleanStr(req.body?.brand_id, 120);
    const newBrandName = cleanStr(req.body?.new_brand_name, 80);
    const newBrandColor = cleanHexColor(req.body?.new_brand_color, store.brands.length);

    const entry = getPendingDiscovery(discoveryId, String(user.user_id), getRoomSlug(req));
    if (!entry) {
      res.status(404).json({ error: "Sesi penemuan akun Meta sudah kedaluwarsa, silakan ulangi." });
      return;
    }
    const found = entry.accounts.find((a) => a.ig_account_id === igAccountId);
    if (!found) {
      res.status(404).json({ error: "Akun Instagram pilihan tidak ditemukan" });
      return;
    }

    let brand: SocialBrandRecord | undefined;
    const ts = nowIso();
    if (brandId) {
      brand = store.brands.find((b) => b.id === brandId);
      if (!brand) {
        res.status(404).json({ error: "Brand target tidak ditemukan" });
        return;
      }
    } else {
      const nameToUse = newBrandName || found.name || `@${found.username}`;
      brand = {
        id: `brand_${crypto.randomBytes(6).toString("hex")}`,
        name: nameToUse,
        handle: cleanHandle(found.username),
        color: newBrandColor,
        baseline_followers: found.followers_count,
        current_followers: found.followers_count,
        followers_checked_at: ts,
        followers_source: "meta_api",
        connection_mode: entry.source === "oauth" ? "meta_oauth" : "meta_token",
        ig_business_account_id: found.ig_account_id,
        meta_page_name: found.page_name || null,
        encrypted_access_token: null,
        last_synced_at: null,
        last_sync_error: null,
        created_at: ts,
        updated_at: ts,
      };
      store.brands.push(brand);
    }

    brand.ig_business_account_id = found.ig_account_id;
    brand.meta_page_name = found.page_name || brand.meta_page_name;
    brand.connection_mode = entry.source === "oauth" ? "meta_oauth" : "meta_token";
    brand.encrypted_access_token = encryptSecret(found.access_token, getMasterKey(process.cwd()));
    if (found.username) brand.handle = cleanHandle(found.username);
    if (found.followers_count !== null) {
      if (brand.baseline_followers === null) brand.baseline_followers = found.followers_count;
      brand.current_followers = found.followers_count;
      brand.followers_source = "meta_api";
      brand.followers_checked_at = ts;
    }
    brand.last_sync_error = null;
    brand.updated_at = ts;

    // Immediately pull initial live posts & insights
    const syncResult = await syncSingleBrandLive(store, brand, false);
    saveDbToFile(true);
    broadcast({ type: "marketing:changed", reason: "meta_connected" });
    res.json({
      brand: sanitizeBrandForClient(brand),
      sync_result: syncResult,
      brands: store.brands.map(sanitizeBrandForClient),
      posts: store.posts,
    });
  });

  // 6. Post CRUD & Fast Import (CSV / Excel parsed on client or JSON payload)
  app.post("/api/marketing/posts", (req, res) => {
    const user = requireMarketing(req, res);
    if (!user) return;
    const store = ensureMarketingSocialStore(db);
    const brandId = cleanStr(req.body?.brand_id, 80);
    const brandObj =
      store.brands.find((b) => b.id === brandId) ||
      store.brands.find(
        (b) => b.name.toLowerCase() === cleanStr(req.body?.brand, 80).toLowerCase()
      );
    if (!brandObj) {
      res.status(400).json({ error: "Pilih brand yang valid terlebih dahulu" });
      return;
    }

    const post: SocialPostRecord = {
      id: `igp_${crypto.randomBytes(6).toString("hex")}`,
      ig_media_id: null,
      brand_id: brandObj.id,
      brand: brandObj.name,
      account: cleanHandle(req.body?.account) || brandObj.handle,
      caption: cleanStr(req.body?.caption, 3000),
      date: cleanDateYmd(req.body?.date),
      format: cleanFormat(req.body?.format),
      url: sanitizeInstagramUrl(req.body?.url),
      views: cleanInt(req.body?.views, 0),
      reach: cleanNullableInt(req.body?.reach),
      likes: cleanInt(req.body?.likes, 0),
      comments: cleanInt(req.body?.comments, 0),
      shares: cleanInt(req.body?.shares, 0),
      saves: cleanInt(req.body?.saves, 0),
      follows: cleanNullableInt(req.body?.follows),
      source: "manual",
      updated_at: nowIso(),
    };
    store.posts.unshift(post);
    saveDbToFile(true);
    broadcast({ type: "marketing:changed", reason: "post_created" });
    res.status(201).json({ post });
  });

  app.patch("/api/marketing/posts/:id", (req, res) => {
    const user = requireMarketing(req, res);
    if (!user) return;
    const store = ensureMarketingSocialStore(db);
    const post = store.posts.find((p) => p.id === req.params.id);
    if (!post) {
      res.status(404).json({ error: "Postingan tidak ditemukan" });
      return;
    }
    if (req.body?.caption !== undefined) post.caption = cleanStr(req.body.caption, 3000);
    if (req.body?.account !== undefined) post.account = cleanHandle(req.body.account) || post.account;
    if (req.body?.date !== undefined) post.date = cleanDateYmd(req.body.date);
    if (req.body?.format !== undefined) post.format = cleanFormat(req.body.format);
    if (req.body?.url !== undefined) post.url = sanitizeInstagramUrl(req.body.url);
    if (req.body?.views !== undefined) post.views = cleanInt(req.body.views, 0);
    if (req.body?.reach !== undefined) post.reach = cleanNullableInt(req.body.reach);
    if (req.body?.likes !== undefined) post.likes = cleanInt(req.body.likes, 0);
    if (req.body?.comments !== undefined) post.comments = cleanInt(req.body.comments, 0);
    if (req.body?.shares !== undefined) post.shares = cleanInt(req.body.shares, 0);
    if (req.body?.saves !== undefined) post.saves = cleanInt(req.body.saves, 0);
    if (req.body?.follows !== undefined) post.follows = cleanNullableInt(req.body.follows);
    post.updated_at = nowIso();
    saveDbToFile(true);
    broadcast({ type: "marketing:changed", reason: "post_updated" });
    res.json({ post });
  });

  app.delete("/api/marketing/posts/:id", (req, res) => {
    const user = requireMarketing(req, res);
    if (!user) return;
    const store = ensureMarketingSocialStore(db);
    const idx = store.posts.findIndex((p) => p.id === req.params.id);
    if (idx < 0) {
      res.status(404).json({ error: "Postingan tidak ditemukan" });
      return;
    }
    store.posts.splice(idx, 1);
    saveDbToFile(true);
    broadcast({ type: "marketing:changed", reason: "post_deleted" });
    res.json({ ok: true });
  });

  app.post("/api/marketing/posts/import", (req, res) => {
    const user = requireMarketing(req, res);
    if (!user) return;
    const store = ensureMarketingSocialStore(db);
    const rows = Array.isArray(req.body?.rows) ? req.body.rows.slice(0, 3000) : [];
    const defaultBrandId = cleanStr(req.body?.default_brand_id, 80);

    if (rows.length === 0) {
      res.status(400).json({ error: "Tidak ada baris data yang dikirim untuk diimpor" });
      return;
    }

    const brandById = new Map(store.brands.map((b) => [b.id, b]));
    const brandByName = new Map(store.brands.map((b) => [b.name.toLowerCase(), b]));
    const brandByHandle = new Map(
      store.brands.filter((b) => b.handle).map((b) => [b.handle.toLowerCase(), b])
    );
    const fallbackBrand = brandById.get(defaultBrandId) || store.brands[0] || null;

    const prepared: Array<Omit<SocialPostRecord, "id" | "updated_at">> = [];
    for (const r of rows) {
      const acc = cleanHandle(r?.account);
      const bName = cleanStr(r?.brand, 80).toLowerCase();
      const matched =
        (r?.brand_id && brandById.get(String(r.brand_id))) ||
        (bName && brandByName.get(bName)) ||
        (acc && brandByHandle.get(acc)) ||
        fallbackBrand;
      if (!matched) continue;

      prepared.push({
        ig_media_id: cleanStr(r?.ig_media_id, 100) || null,
        brand_id: matched.id,
        brand: matched.name,
        account: acc || matched.handle,
        caption: cleanStr(r?.caption, 3000),
        date: cleanDateYmd(r?.date),
        format: cleanFormat(r?.format),
        url: sanitizeInstagramUrl(r?.url),
        views: cleanInt(r?.views, 0),
        reach: cleanNullableInt(r?.reach),
        likes: cleanInt(r?.likes, 0),
        comments: cleanInt(r?.comments, 0),
        shares: cleanInt(r?.shares, 0),
        saves: cleanInt(r?.saves, 0),
        follows: cleanNullableInt(r?.follows),
        source: "csv_import",
      });
    }

    const stats = upsertPostsIntoStore(store, prepared);
    saveDbToFile(true);
    broadcast({ type: "marketing:changed", reason: "posts_imported" });
    res.json({
      ...stats,
      brands: store.brands.map(sanitizeBrandForClient),
      posts: store.posts,
    });
  });

  // 7. Workspace dataset controls (reset 2026 baseline or clear seeded posts)
  app.post("/api/marketing/dataset/reset", (req, res) => {
    const user = requireMarketing(req, res);
    if (!user) return;
    const mode = cleanStr(req.body?.mode, 40);
    if (mode === "clear_seeded") {
      const store = ensureMarketingSocialStore(db);
      store.posts = store.posts.filter((p) => p.source !== "seed_2026");
      saveDbToFile(true);
      broadcast({ type: "marketing:changed", reason: "dataset_cleared" });
      res.json({
        brands: store.brands.map(sanitizeBrandForClient),
        posts: store.posts,
      });
      return;
    }
    // Default: reload 2026 historical baseline (preserving any connected Meta tokens on matching brands)
    const prevStore = db.marketing_hub?.version === "social_perf_v3" ? db.marketing_hub : null;
    const fresh = createSeededSocialPerfStore();
    if (prevStore && Array.isArray(prevStore.brands)) {
      for (const b of fresh.brands) {
        const old = prevStore.brands.find(
          (x: SocialBrandRecord) =>
            x.id === b.id || x.name.toLowerCase() === b.name.toLowerCase()
        );
        if (old?.encrypted_access_token) {
          b.encrypted_access_token = old.encrypted_access_token;
          b.ig_business_account_id = old.ig_business_account_id;
          b.meta_page_name = old.meta_page_name;
          b.connection_mode = old.connection_mode;
        }
      }
    }
    db.marketing_hub = fresh;
    saveDbToFile(true);
    broadcast({ type: "marketing:changed", reason: "dataset_reset" });
    res.json({
      brands: fresh.brands.map(sanitizeBrandForClient),
      posts: fresh.posts,
      seeded_at: fresh.seeded_at,
    });
  });
}
