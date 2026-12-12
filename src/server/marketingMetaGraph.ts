import crypto from "node:crypto";

const GRAPH_VERSION = "v21.0";
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;
const META_OAUTH_BASE = `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`;

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 500;
const DISCOVERY_TTL_MS = 15 * 60 * 1000;
const MAX_DISCOVERIES = 200;

export const META_STATE_COOKIE_NAME = "meta_oauth_state_nonce";
export const META_CALLBACK_PATH = "/auth/meta/callback";

export interface DiscoveredIgAccount {
  ig_account_id: string;
  username: string;
  name: string;
  followers_count: number | null;
  media_count: number | null;
  page_id: string;
  page_name: string;
  access_token: string; // server-only, never sent to client
}

interface PendingMetaState {
  nonceHash: string;
  userId: string;
  roomSlug: string;
  expiresAt: number;
}

interface PendingMetaDiscovery {
  userId: string;
  roomSlug: string;
  source: "oauth" | "direct_token";
  accounts: DiscoveredIgAccount[];
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __metaOAuthStates?: Map<string, PendingMetaState>;
  __metaOAuthDiscoveries?: Map<string, PendingMetaDiscovery>;
};

const pendingStates = (globalStore.__metaOAuthStates ??= new Map());
const pendingDiscoveries = (globalStore.__metaOAuthDiscoveries ??= new Map());

export function getMetaAppUrl(): string {
  const raw = process.env["APP_URL"] || "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

export function getMetaRedirectUri(): string {
  return `${getMetaAppUrl()}${META_CALLBACK_PATH}`;
}

export function isMetaOAuthConfigured(): boolean {
  return Boolean(process.env["META_APP_ID"]?.trim() && process.env["META_APP_SECRET"]?.trim());
}

export function parseRawCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

export function createMetaOAuthState(userId: string, roomSlug: string): { state: string; nonce: string } {
  const now = Date.now();
  for (const [k, v] of pendingStates.entries()) {
    if (v.expiresAt <= now) pendingStates.delete(k);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }
  const state = crypto.randomBytes(32).toString("hex");
  const nonce = crypto.randomBytes(32).toString("hex");
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    userId,
    roomSlug,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeMetaOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): { userId: string; roomSlug: string } | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return null;

  const expected = Buffer.from(entry.nonceHash, "utf8");
  const actual = Buffer.from(sha256Hex(cookieNonce), "utf8");
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return null;
  }
  return { userId: entry.userId, roomSlug: entry.roomSlug };
}

export function savePendingDiscovery(
  userId: string,
  roomSlug: string,
  source: "oauth" | "direct_token",
  accounts: DiscoveredIgAccount[]
): string {
  const now = Date.now();
  for (const [k, v] of pendingDiscoveries.entries()) {
    if (v.expiresAt <= now) pendingDiscoveries.delete(k);
  }
  while (pendingDiscoveries.size >= MAX_DISCOVERIES) {
    const oldest = pendingDiscoveries.keys().next().value;
    if (!oldest) break;
    pendingDiscoveries.delete(oldest);
  }
  const id = `disc_${crypto.randomBytes(16).toString("hex")}`;
  pendingDiscoveries.set(id, {
    userId,
    roomSlug,
    source,
    accounts,
    expiresAt: now + DISCOVERY_TTL_MS,
  });
  return id;
}

export function getPendingDiscovery(
  discoveryId: string,
  userId: string,
  roomSlug: string
): PendingMetaDiscovery | null {
  const entry = pendingDiscoveries.get(discoveryId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    pendingDiscoveries.delete(discoveryId);
    return null;
  }
  if (entry.userId !== userId || entry.roomSlug !== roomSlug) {
    return null;
  }
  return entry;
}

export function sanitizeDiscoveredAccountsForClient(accounts: DiscoveredIgAccount[]) {
  return accounts.map((a) => ({
    ig_account_id: a.ig_account_id,
    username: a.username,
    name: a.name,
    followers_count: a.followers_count,
    media_count: a.media_count,
    page_id: a.page_id,
    page_name: a.page_name,
  }));
}

export function buildMetaAuthorizeUrl(state: string): string {
  const appId = process.env["META_APP_ID"]?.trim() || "";
  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: getMetaRedirectUri(),
    response_type: "code",
    state,
    scope: [
      "instagram_basic",
      "instagram_manage_insights",
      "pages_show_list",
      "pages_read_engagement",
      "business_management",
    ].join(","),
  });
  return `${META_OAUTH_BASE}?${params.toString()}`;
}

export function renderMetaOAuthCallbackHtml(
  success: boolean,
  payload: { discovery_id?: string; count?: number; error?: string }
): string {
  const msg = success
    ? {
        type: "META_OAUTH_SUCCESS",
        discovery_id: payload.discovery_id || "",
        count: payload.count ?? 0,
      }
    : {
        type: "META_OAUTH_ERROR",
        error: payload.error || "Autentikasi Meta gagal",
      };
  const safeJson = JSON.stringify(msg).replace(/</g, "\\u003c");
  const statusText = success
    ? "Koneksi Meta berhasil. Jendela ini akan tertutup otomatis."
    : "Koneksi Meta gagal. Anda dapat menutup jendela ini dan mencoba lagi.";

  return `<!doctype html>
<html lang="id">
  <head><meta charset="utf-8" /><title>Meta OAuth Callback</title></head>
  <body style="font-family:system-ui,sans-serif;padding:24px;color:#1e293b;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}

async function graphFetchJson<T = any>(pathWithQuery: string): Promise<T> {
  const url = `${GRAPH_BASE}${pathWithQuery.startsWith("/") ? pathWithQuery : `/${pathWithQuery}`}`;
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.hostname !== "graph.facebook.com") {
    throw new Error("URL Graph API tidak valid");
  }
  const resp = await fetch(parsed.toString(), {
    method: "GET",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  const text = await resp.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Respon Graph API tidak valid (HTTP ${resp.status})`);
  }
  if (!resp.ok || json?.error) {
    const apiMsg = json?.error?.message || `Meta Graph API error (HTTP ${resp.status})`;
    throw new Error(apiMsg);
  }
  return json as T;
}

export async function discoverInstagramAccountsWithToken(
  userOrPageToken: string
): Promise<DiscoveredIgAccount[]> {
  const cleanToken = String(userOrPageToken || "").trim();
  if (!cleanToken) throw new Error("Access token kosong");

  const discovered: DiscoveredIgAccount[] = [];
  const seenIds = new Set<string>();

  // 1. Standard Facebook User / System User token -> list Pages with connected IG Business accounts
  try {
    const q = new URLSearchParams({
      fields:
        "id,name,access_token,instagram_business_account{id,username,name,followers_count,media_count}",
      limit: "50",
      access_token: cleanToken,
    });
    const pagesRes = await graphFetchJson<{ data?: any[] }>(`/me/accounts?${q.toString()}`);
    for (const page of pagesRes?.data || []) {
      const ig = page?.instagram_business_account;
      if (ig?.id && !seenIds.has(String(ig.id))) {
        seenIds.add(String(ig.id));
        discovered.push({
          ig_account_id: String(ig.id),
          username: String(ig.username || "").replace(/^@/, ""),
          name: String(ig.name || page.name || ig.username || "Instagram Account"),
          followers_count:
            typeof ig.followers_count === "number" ? ig.followers_count : null,
          media_count: typeof ig.media_count === "number" ? ig.media_count : null,
          page_id: String(page.id || ""),
          page_name: String(page.name || ""),
          access_token: String(page.access_token || cleanToken),
        });
      }
    }
  } catch {
    // Fallback below if token is a direct Page token or direct IG User token
  }

  // 2. Fallback: Direct Facebook Page Token -> check /me?fields=id,name,instagram_business_account{...}
  if (discovered.length === 0) {
    try {
      const q = new URLSearchParams({
        fields:
          "id,name,instagram_business_account{id,username,name,followers_count,media_count}",
        access_token: cleanToken,
      });
      const mePage = await graphFetchJson<any>(`/me?${q.toString()}`);
      const ig = mePage?.instagram_business_account;
      if (ig?.id && !seenIds.has(String(ig.id))) {
        seenIds.add(String(ig.id));
        discovered.push({
          ig_account_id: String(ig.id),
          username: String(ig.username || "").replace(/^@/, ""),
          name: String(ig.name || mePage.name || ig.username || "Instagram Account"),
          followers_count:
            typeof ig.followers_count === "number" ? ig.followers_count : null,
          media_count: typeof ig.media_count === "number" ? ig.media_count : null,
          page_id: String(mePage.id || ""),
          page_name: String(mePage.name || ""),
          access_token: cleanToken,
        });
      }
    } catch {
      // Fallback below
    }
  }

  // 3. Fallback: Direct Instagram User Token
  if (discovered.length === 0) {
    const q = new URLSearchParams({
      fields: "id,username,name,followers_count,media_count",
      access_token: cleanToken,
    });
    const meIg = await graphFetchJson<any>(`/me?${q.toString()}`);
    if (meIg?.id && meIg?.username) {
      discovered.push({
        ig_account_id: String(meIg.id),
        username: String(meIg.username || "").replace(/^@/, ""),
        name: String(meIg.name || meIg.username),
        followers_count:
          typeof meIg.followers_count === "number" ? meIg.followers_count : null,
        media_count: typeof meIg.media_count === "number" ? meIg.media_count : null,
        page_id: "",
        page_name: "Instagram Direct",
        access_token: cleanToken,
      });
    }
  }

  if (discovered.length === 0) {
    throw new Error(
      "Tidak ditemukan akun Instagram Business/Creator yang terhubung ke Facebook Page pada token ini."
    );
  }
  return discovered;
}

export async function exchangeMetaCodeForAccounts(code: string): Promise<DiscoveredIgAccount[]> {
  const appId = process.env["META_APP_ID"]?.trim() || "";
  const appSecret = process.env["META_APP_SECRET"]?.trim() || "";
  if (!appId || !appSecret) {
    throw new Error("META_APP_ID atau META_APP_SECRET belum dikonfigurasi di Settings > Secrets.");
  }

  const tokenParams = new URLSearchParams({
    client_id: appId,
    client_secret: appSecret,
    redirect_uri: getMetaRedirectUri(),
    code,
  });
  const shortRes = await graphFetchJson<{ access_token?: string }>(
    `/oauth/access_token?${tokenParams.toString()}`
  );
  if (!shortRes?.access_token) {
    throw new Error("Gagal menukar kode OAuth menjadi access token Meta.");
  }

  // Upgrade to long-lived (~60-day) token when possible
  let usableToken = shortRes.access_token;
  try {
    const llParams = new URLSearchParams({
      grant_type: "fb_exchange_token",
      client_id: appId,
      client_secret: appSecret,
      fb_exchange_token: shortRes.access_token,
    });
    const longRes = await graphFetchJson<{ access_token?: string }>(
      `/oauth/access_token?${llParams.toString()}`
    );
    if (longRes?.access_token) usableToken = longRes.access_token;
  } catch {
    // Keep short-lived token if long-lived exchange isn't permitted
  }

  return discoverInstagramAccountsWithToken(usableToken);
}

export interface MetaSyncedPost {
  ig_media_id: string;
  account: string;
  caption: string;
  date: string;
  format: "Carousel" | "Reel" | "Foto";
  url: string;
  views: number;
  reach: number | null;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  follows: number | null;
}

export interface MetaBrandSyncResult {
  followers_count: number | null;
  username: string | null;
  media_count: number | null;
  posts: MetaSyncedPost[];
  checked_at: string;
}

function mapIgMediaFormat(mediaType?: string, productType?: string): "Carousel" | "Reel" | "Foto" {
  const pt = String(productType || "").toUpperCase();
  const mt = String(mediaType || "").toUpperCase();
  if (pt === "REELS" || mt === "VIDEO") return "Reel";
  if (mt === "CAROUSEL_ALBUM") return "Carousel";
  return "Foto";
}

async function fetchMediaInsights(
  mediaId: string,
  accessToken: string,
  format: "Carousel" | "Reel" | "Foto"
): Promise<{
  views: number;
  reach: number | null;
  shares: number;
  saves: number;
  follows: number | null;
}> {
  const metricGroups =
    format === "Reel"
      ? ["views,reach,saved,shares,follows", "plays,reach,saved,shares", "reach,saved,shares"]
      : ["views,reach,saved,shares,follows", "impressions,reach,saved,shares", "reach,saved,shares"];

  for (const metricList of metricGroups) {
    try {
      const q = new URLSearchParams({
        metric: metricList,
        access_token: accessToken,
      });
      const res = await graphFetchJson<{ data?: Array<{ name: string; values?: Array<{ value: number }> }> }>(
        `/${encodeURIComponent(mediaId)}/insights?${q.toString()}`
      );
      const map: Record<string, number> = {};
      for (const item of res?.data || []) {
        const val = Number(item?.values?.[0]?.value);
        if (Number.isFinite(val)) map[item.name] = val;
      }
      return {
        views: map.views ?? map.plays ?? map.impressions ?? 0,
        reach: map.reach !== undefined ? map.reach : null,
        shares: map.shares ?? 0,
        saves: map.saved ?? 0,
        follows: map.follows !== undefined ? map.follows : null,
      };
    } catch {
      // Try next fallback metric combination
    }
  }
  return { views: 0, reach: null, shares: 0, saves: 0, follows: null };
}

export async function fetchMetaFollowersOnly(
  igAccountId: string,
  accessToken: string
): Promise<{ followers_count: number | null; username: string | null; checked_at: string }> {
  const q = new URLSearchParams({
    fields: "id,username,followers_count,media_count",
    access_token: accessToken,
  });
  const profile = await graphFetchJson<any>(`/${encodeURIComponent(igAccountId)}?${q.toString()}`);
  return {
    followers_count:
      typeof profile?.followers_count === "number" ? profile.followers_count : null,
    username: profile?.username ? String(profile.username).replace(/^@/, "") : null,
    checked_at: new Date().toISOString(),
  };
}

export async function syncBrandFromMetaGraph(
  igAccountId: string,
  accessToken: string,
  fallbackHandle: string,
  maxPosts = 35
): Promise<MetaBrandSyncResult> {
  const profileQ = new URLSearchParams({
    fields: "id,username,followers_count,media_count",
    access_token: accessToken,
  });
  const profile = await graphFetchJson<any>(
    `/${encodeURIComponent(igAccountId)}?${profileQ.toString()}`
  );
  const username = String(profile?.username || fallbackHandle || "").replace(/^@/, "");

  const mediaQ = new URLSearchParams({
    fields:
      "id,caption,media_type,media_product_type,timestamp,permalink,like_count,comments_count",
    limit: String(Math.min(Math.max(maxPosts, 1), 50)),
    access_token: accessToken,
  });
  const mediaRes = await graphFetchJson<{ data?: any[] }>(
    `/${encodeURIComponent(igAccountId)}/media?${mediaQ.toString()}`
  );

  const items = Array.isArray(mediaRes?.data) ? mediaRes.data : [];
  const posts: MetaSyncedPost[] = [];

  // Process in small batches of 5 to stay friendly with Meta rate limits
  for (let i = 0; i < items.length; i += 5) {
    const slice = items.slice(i, i + 5);
    const batchResults = await Promise.all(
      slice.map(async (item) => {
        const mediaId = String(item?.id || "");
        if (!mediaId) return null;
        const format = mapIgMediaFormat(item?.media_type, item?.media_product_type);
        const insights = await fetchMediaInsights(mediaId, accessToken, format);
        const rawTs = String(item?.timestamp || "");
        const dateYmd = /^\d{4}-\d{2}-\d{2}/.test(rawTs)
          ? rawTs.slice(0, 10)
          : new Date().toISOString().slice(0, 10);
        const permalink =
          typeof item?.permalink === "string" && /^https:\/\/(www\.)?instagram\.com\//i.test(item.permalink)
            ? item.permalink
            : "";
        return {
          ig_media_id: mediaId,
          account: username || fallbackHandle,
          caption: String(item?.caption || ""),
          date: dateYmd,
          format,
          url: permalink,
          views: insights.views,
          reach: insights.reach,
          likes: Number(item?.like_count || 0),
          comments: Number(item?.comments_count || 0),
          shares: insights.shares,
          saves: insights.saves,
          follows: insights.follows,
        } as MetaSyncedPost;
      })
    );
    for (const r of batchResults) {
      if (r) posts.push(r);
    }
  }

  return {
    followers_count:
      typeof profile?.followers_count === "number" ? profile.followers_count : null,
    username: username || null,
    media_count: typeof profile?.media_count === "number" ? profile.media_count : null,
    posts,
    checked_at: new Date().toISOString(),
  };
}
