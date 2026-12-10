import { GoogleGenAI, Type } from "@google/genai";

export type SocialPlatform = "instagram" | "tiktok" | "youtube" | "linkedin" | "facebook";

export const SUPPORTED_SOCIAL_PLATFORMS: readonly SocialPlatform[] = [
  "instagram",
  "tiktok",
  "youtube",
  "linkedin",
  "facebook",
] as const;

export const PLATFORM_DISPLAY_LABELS: Record<SocialPlatform, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
  linkedin: "LinkedIn",
  facebook: "Facebook Page",
};

const PLATFORM_ALLOWED_HOSTS: Record<SocialPlatform, string[]> = {
  instagram: ["instagram.com", "www.instagram.com", "m.instagram.com"],
  tiktok: ["tiktok.com", "www.tiktok.com", "m.tiktok.com"],
  youtube: ["youtube.com", "www.youtube.com", "m.youtube.com"],
  linkedin: ["linkedin.com", "www.linkedin.com", "id.linkedin.com"],
  facebook: ["facebook.com", "www.facebook.com", "m.facebook.com", "web.facebook.com", "fb.com", "www.fb.com"],
};

export interface DataSourceRef {
  title: string;
  uri: string;
}

export interface PublicProfileLookupResult {
  platform: SocialPlatform;
  handle: string;
  slug: string;
  name: string;
  profile_url: string;
  bio: string;
  followers: number | null;
  following: number | null;
  posts_count: number | null;
  engagement_rate: number | null;
  sync_status: "ok" | "partial" | "error";
  sync_note: string;
  data_sources: DataSourceRef[];
  fetched_at: string;
}

export interface ExtractedPostCandidate {
  title: string;
  published_at: string;
  format: string;
  reach: number;
  impressions: number;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
  clicks: number;
  er_pct: number;
}

export interface InsightExtractionResult {
  source_type: "csv" | "screenshot";
  detected_platform: string | null;
  detected_handle: string | null;
  period_label: string | null;
  followers: number | null;
  reach: number | null;
  impressions: number | null;
  profile_visits: number | null;
  website_clicks: number | null;
  saves: number | null;
  shares: number | null;
  engagement_rate: number | null;
  posts_count: number | null;
  extracted_posts: ExtractedPostCandidate[];
  summary_note: string;
}

export function normalizeSocialPlatform(raw: any): SocialPlatform {
  const clean = String(raw || "").trim().toLowerCase();
  if (clean === "instagram" || clean === "ig") return "instagram";
  if (clean === "tiktok" || clean === "tt") return "tiktok";
  if (clean === "youtube" || clean === "yt") return "youtube";
  if (clean === "linkedin" || clean === "li") return "linkedin";
  if (clean === "facebook" || clean === "fb" || clean === "facebook_page") return "facebook";
  return "instagram";
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) return null;
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function isAllowedHostForPlatform(platform: SocialPlatform, hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return PLATFORM_ALLOWED_HOSTS[platform].some(
    (allowed) => lower === allowed || lower.endsWith(`.${allowed}`)
  );
}

export function detectPlatformFromUrl(rawInput: string): SocialPlatform | null {
  const trimmed = String(rawInput || "").trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^(www\.|m\.|web\.|id\.)?(instagram\.com|tiktok\.com|youtube\.com|linkedin\.com|facebook\.com|fb\.com)\//i.test(trimmed)
    ? `https://${trimmed}`
    : "";
  if (!candidate) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    for (const platform of SUPPORTED_SOCIAL_PLATFORMS) {
      if (isAllowedHostForPlatform(platform, parsed.hostname)) {
        return platform;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function classifyBrandFromProfile(
  brands: string[],
  slug: string,
  name: string,
  bio: string
): string {
  const haystack = `${slug} ${name} ${bio}`.toLowerCase().replace(/[^a-z0-9\s]/g, " ");
  const compactHaystack = haystack.replace(/\s+/g, "");
  for (const rawBrand of Array.isArray(brands) ? brands : []) {
    const b = String(rawBrand || "").trim();
    if (!b) continue;
    const normBrand = b.toLowerCase().replace(/[^a-z0-9\s]/g, " ").trim();
    const compactBrand = normBrand.replace(/\s+/g, "");
    if (compactBrand.length >= 3 && compactHaystack.includes(compactBrand)) {
      return b;
    }
    const tokens = normBrand.split(/\s+/).filter((t) => t.length >= 3 && t !== "pt" && t !== "korporat");
    if (tokens.length > 0 && tokens.every((t) => haystack.includes(t))) {
      return b;
    }
  }
  return "";
}

export function sanitizeHandleAndBuildUrl(
  platform: SocialPlatform,
  rawInput: string
): { handle: string; slug: string; profileUrl: string } | null {
  let working = String(rawInput || "").trim();
  if (!working) return null;

  // If user pasted a full URL or domain path, extract only from allowlisted platform domains
  if (
    /^https?:\/\//i.test(working) ||
    /^(www\.|m\.|web\.|id\.)?(instagram|tiktok|youtube|linkedin|facebook|fb)\.com\//i.test(working)
  ) {
    const withProto = /^https?:\/\//i.test(working) ? working : `https://${working}`;
    try {
      const parsed = new URL(withProto);
      if (!isAllowedHostForPlatform(platform, parsed.hostname)) {
        return null;
      }
      const segments = parsed.pathname
        .split("/")
        .map((s) => s.trim())
        .filter(Boolean);
      if (segments.length === 0) return null;
      if (platform === "linkedin") {
        if ((segments[0] === "company" || segments[0] === "in" || segments[0] === "school") && segments[1]) {
          working = `${segments[0]}/${segments[1]}`;
        } else {
          working = segments[0];
        }
      } else if (platform === "youtube") {
        if (segments[0].startsWith("@")) {
          working = segments[0];
        } else if ((segments[0] === "c" || segments[0] === "user" || segments[0] === "channel") && segments[1]) {
          working = segments[1];
        } else {
          working = segments[0];
        }
      } else {
        working = segments[0];
      }
    } catch {
      return null;
    }
  }

  // Strip query/hash fragments if any remained
  working = working.split(/[?#]/)[0].trim();

  if (platform === "linkedin") {
    const cleanedPath = working
      .replace(/^@+/, "")
      .replace(/^\/+|\/+$/g, "")
      .replace(/[^a-zA-Z0-9._\-/]/g, "")
      .slice(0, 100);
    if (!cleanedPath) return null;

    const parts = cleanedPath.split("/").filter(Boolean);
    let prefix = "company";
    let slug = parts[0] || "";
    if (parts.length >= 2 && (parts[0] === "company" || parts[0] === "in" || parts[0] === "school")) {
      prefix = parts[0];
      slug = parts[1];
    }
    slug = slug.replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 80);
    if (!slug) return null;
    const handle = `${prefix}/${slug}`;
    const profileUrl = `https://www.linkedin.com/${prefix}/${encodeURIComponent(slug)}/`;
    return { handle, slug, profileUrl };
  }

  const slug = working
    .replace(/^@+/, "")
    .replace(/^\/+|\/+$/g, "")
    .replace(/[^a-zA-Z0-9._-]/g, "")
    .slice(0, 80);

  if (!slug) return null;

  if (platform === "instagram") {
    return {
      handle: `@${slug}`,
      slug,
      profileUrl: `https://www.instagram.com/${encodeURIComponent(slug)}/`,
    };
  }
  if (platform === "tiktok") {
    return {
      handle: `@${slug}`,
      slug,
      profileUrl: `https://www.tiktok.com/@${encodeURIComponent(slug)}`,
    };
  }
  if (platform === "youtube") {
    return {
      handle: `@${slug}`,
      slug,
      profileUrl: `https://www.youtube.com/@${encodeURIComponent(slug)}`,
    };
  }
  // facebook
  return {
    handle: slug,
    slug,
    profileUrl: `https://www.facebook.com/${encodeURIComponent(slug)}`,
  };
}

export function parseCompactSocialNumber(raw: any): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : null;
  }
  const text = String(raw).trim().toLowerCase();
  if (!text) return null;

  // Match compact formats like "12.5k", "1,2 jt", "3.4m", "45 rb", "1.2b"
  const compactMatch = text.match(/([\d.,]+)\s*(rb|ribu|k|jt|juta|m|miliar|b)\b/i);
  if (compactMatch) {
    let numStr = compactMatch[1];
    // Handle comma as decimal when followed by 1-2 digits (e.g., "1,2 jt" or "12,5k")
    if (/^\d+,\d{1,2}$/.test(numStr)) {
      numStr = numStr.replace(",", ".");
    } else {
      numStr = numStr.replace(/,/g, "");
    }
    const base = Number(numStr);
    if (!Number.isFinite(base)) return null;
    const unit = compactMatch[2].toLowerCase();
    if (unit === "k" || unit === "rb" || unit === "ribu") return Math.round(base * 1_000);
    if (unit === "m" || unit === "jt" || unit === "juta") return Math.round(base * 1_000_000);
    if (unit === "b" || unit === "miliar") return Math.round(base * 1_000_000_000);
  }

  // Plain integer/formatted number like "12,450" or "12.450"
  const cleaned = text.replace(/[^\d.,]/g, "");
  if (!cleaned) return null;
  // If formatted with thousand separators (e.g., 12,450 or 12.450.000)
  if (/^\d{1,3}([.,]\d{3})+$/.test(cleaned)) {
    const val = Number(cleaned.replace(/[.,]/g, ""));
    return Number.isFinite(val) ? Math.round(val) : null;
  }
  const normalized = cleaned.replace(/,/g, "");
  const val = Number(normalized);
  return Number.isFinite(val) && val >= 0 ? Math.round(val) : null;
}

function parseNullableFloat(raw: any): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? Number(raw.toFixed(2)) : null;
  }
  const cleaned = String(raw).replace("%", "").replace(",", ".").trim();
  const n = Number(cleaned);
  return Number.isFinite(n) ? Number(n.toFixed(2)) : null;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function extractMetaContent(html: string, attrName: string, attrVal: string): string {
  const escaped = attrVal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re1 = new RegExp(
    `<meta[^>]+${attrName}=["']${escaped}["'][^>]+content=["']([^"']{1,600})["']`,
    "i"
  );
  const m1 = html.match(re1);
  if (m1?.[1]) return decodeHtmlEntities(m1[1]);
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']{1,600})["'][^>]+${attrName}=["']${escaped}["']`,
    "i"
  );
  const m2 = html.match(re2);
  return m2?.[1] ? decodeHtmlEntities(m2[1]) : "";
}

interface DirectFetchData {
  name: string | null;
  bio: string | null;
  followers: number | null;
  following: number | null;
  posts_count: number | null;
  source: DataSourceRef | null;
}

async function tryDirectPublicFetch(
  platform: SocialPlatform,
  canonicalUrl: string
): Promise<DirectFetchData> {
  const empty: DirectFetchData = {
    name: null,
    bio: null,
    followers: null,
    following: null,
    posts_count: null,
    source: null,
  };

  // Double-check allowlisted domain before outbound fetch
  try {
    const parsed = new URL(canonicalUrl);
    if (parsed.protocol !== "https:" || !isAllowedHostForPlatform(platform, parsed.hostname)) {
      return empty;
    }
  } catch {
    return empty;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    const resp = await fetch(canonicalUrl, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9,id;q=0.8",
        Accept: "text/html,application/xhtml+xml",
      },
    });
    if (!resp.ok) return empty;

    // Ensure final redirected URL is still on an allowed official host
    try {
      const finalUrl = new URL(resp.url || canonicalUrl);
      if (!isAllowedHostForPlatform(platform, finalUrl.hostname)) {
        return empty;
      }
    } catch {
      return empty;
    }

    const html = (await resp.text()).slice(0, 350_000);
    const ogTitle = extractMetaContent(html, "property", "og:title");
    const ogDesc =
      extractMetaContent(html, "property", "og:description") ||
      extractMetaContent(html, "name", "description");

    let name: string | null = null;
    if (ogTitle) {
      const cleanedTitle = ogTitle
        .replace(/\s*\(@[^)]+\)\s*•?\s*Instagram.*$/i, "")
        .replace(/\s*\|\s*TikTok.*$/i, "")
        .replace(/\s*-\s*YouTube$/i, "")
        .replace(/\s*\|\s*LinkedIn$/i, "")
        .replace(/\s*\|\s*Facebook$/i, "")
        .trim();
      if (
        cleanedTitle &&
        !/^(login|log in|sign in|instagram|tiktok|facebook|linkedin|youtube)$/i.test(cleanedTitle)
      ) {
        name = cleanedTitle.slice(0, 120);
      }
    }

    let followers: number | null = null;
    let following: number | null = null;
    let postsCount: number | null = null;
    let bio: string | null = ogDesc ? ogDesc.slice(0, 260) : null;

    if (ogDesc) {
      const fMatch = ogDesc.match(/([\d.,]+\s*(?:[kmb]|rb|ribu|jt|juta)?)\s+(?:followers|pengikut|subscribers|pelanggan|likes)/i);
      if (fMatch) followers = parseCompactSocialNumber(fMatch[1]);

      const flgMatch = ogDesc.match(/([\d.,]+\s*(?:[kmb]|rb|ribu|jt|juta)?)\s+(?:following|mengikuti)/i);
      if (flgMatch) following = parseCompactSocialNumber(flgMatch[1]);

      const pMatch = ogDesc.match(/([\d.,]+\s*(?:[kmb]|rb|ribu|jt|juta)?)\s+(?:posts|postingan|videos|video)/i);
      if (pMatch) postsCount = parseCompactSocialNumber(pMatch[1]);
    }

    // YouTube public channel page embeds subscriberCountText & videosCountText in initial data JSON
    if (platform === "youtube") {
      if (followers === null) {
        const subMatch = html.match(/"subscriberCountText":\s*\{[^}]*"simpleText":\s*"([^"]{1,60})"/);
        if (subMatch?.[1]) {
          followers = parseCompactSocialNumber(subMatch[1]);
        } else {
          const altSub = html.match(/([\d.,]+\s*[KMB]?)\s+subscribers/i);
          if (altSub?.[1]) followers = parseCompactSocialNumber(altSub[1]);
        }
      }
      if (postsCount === null) {
        const vidMatch = html.match(/"videosCountText":\s*\{[^}]*"runs":\s*\[\s*\{\s*"text":\s*"([^"]{1,40})"/);
        if (vidMatch?.[1]) {
          postsCount = parseCompactSocialNumber(vidMatch[1]);
        } else {
          const altVid = html.match(/([\d.,]+\s*[KMB]?)\s+videos/i);
          if (altVid?.[1]) postsCount = parseCompactSocialNumber(altVid[1]);
        }
      }
    }

    const foundAnything = Boolean(name || followers !== null || postsCount !== null);
    return {
      name,
      bio,
      followers,
      following,
      posts_count: postsCount,
      source: foundAnything
        ? {
            title: `${PLATFORM_DISPLAY_LABELS[platform]} Public Profile`,
            uri: canonicalUrl,
          }
        : null,
    };
  } catch {
    return empty;
  } finally {
    clearTimeout(timer);
  }
}

function extractFirstJsonObject(text: string): any | null {
  const raw = String(text || "").trim();
  if (!raw) return null;
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function sanitizeSourceUrl(rawUri: any): string {
  const s = String(rawUri || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    if (u.protocol === "http:" || u.protocol === "https:") {
      return u.toString();
    }
  } catch {
    return "";
  }
  return "";
}

async function tryGeminiSearchLookup(
  platform: SocialPlatform,
  handle: string,
  canonicalUrl: string
): Promise<{
  found: boolean;
  name: string | null;
  bio: string | null;
  followers: number | null;
  following: number | null;
  posts_count: number | null;
  engagement_rate: number | null;
  profile_url: string | null;
  note: string;
  sources: DataSourceRef[];
}> {
  const fallback = {
    found: false,
    name: null,
    bio: null,
    followers: null,
    following: null,
    posts_count: null,
    engagement_rate: null,
    profile_url: null,
    note: "",
    sources: [] as DataSourceRef[],
  };

  const ai = getGeminiClient();
  if (!ai) {
    return {
      ...fallback,
      note: "Pencarian publik otomatis memerlukan konfigurasi GEMINI_API_KEY di server.",
    };
  }

  const platformLabel = PLATFORM_DISPLAY_LABELS[platform];
  const prompt = [
    `Cari data profil PUBLIK terbaru untuk akun ${platformLabel} dengan handle "${handle}" (URL profil: ${canonicalUrl}) menggunakan Google Search.`,
    `Aturan ketat:`,
    `1. Hanya laporkan angka yang BENAR-BENAR ditemukan di hasil pencarian publik. JANGAN PERNAH mengarang, menebak, atau mengestimasi angka.`,
    `2. Jika metrik tidak ditemukan secara publik, isi dengan null.`,
    `3. Konversi singkatan seperti 12.5K menjadi 12500 atau 1.2M menjadi 1200000 (bilangan bulat).`,
    `4. Kembalikan HANYA objek JSON valid tanpa teks tambahan dengan kunci persis berikut:`,
    `{`,
    `  "found": boolean,`,
    `  "display_name": string | null,`,
    `  "followers": number | null,`,
    `  "following": number | null,`,
    `  "posts_count": number | null,`,
    `  "public_engagement_rate": number | null,`,
    `  "bio": string | null,`,
    `  "profile_url": string | null,`,
    `  "note": string (1 kalimat singkat Bahasa Indonesia tentang data publik yang ditemukan atau kendala visibilitas)`,
    `}`,
  ].join("\n");

  try {
    const response: any = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const text = typeof response?.text === "string" ? response.text : "";
    const parsed = extractFirstJsonObject(text) || {};

    const chunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const sources: DataSourceRef[] = [];
    const seen = new Set<string>();
    for (const chunk of chunks) {
      const uri = sanitizeSourceUrl(chunk?.web?.uri);
      if (!uri || seen.has(uri)) continue;
      seen.add(uri);
      sources.push({
        title: String(chunk?.web?.title || new URL(uri).hostname).trim().slice(0, 100),
        uri,
      });
      if (sources.length >= 5) break;
    }

    let safeProfileUrl: string | null = null;
    if (typeof parsed.profile_url === "string" && parsed.profile_url.trim()) {
      try {
        const u = new URL(parsed.profile_url.trim());
        if (u.protocol === "https:" && isAllowedHostForPlatform(platform, u.hostname)) {
          safeProfileUrl = u.toString();
        }
      } catch {
        safeProfileUrl = null;
      }
    }

    const followers = parseCompactSocialNumber(parsed.followers);
    const following = parseCompactSocialNumber(parsed.following);
    const postsCount = parseCompactSocialNumber(parsed.posts_count);
    const er = parseNullableFloat(parsed.public_engagement_rate);

    return {
      found: Boolean(parsed.found || parsed.display_name || followers !== null),
      name: typeof parsed.display_name === "string" && parsed.display_name.trim()
        ? parsed.display_name.trim().slice(0, 120)
        : null,
      bio: typeof parsed.bio === "string" && parsed.bio.trim()
        ? parsed.bio.trim().slice(0, 260)
        : null,
      followers,
      following,
      posts_count: postsCount,
      engagement_rate: er !== null && er >= 0 && er <= 100 ? er : null,
      profile_url: safeProfileUrl,
      note: typeof parsed.note === "string" ? parsed.note.trim().slice(0, 240) : "",
      sources,
    };
  } catch (err: any) {
    console.warn("[socialPublicSync] Gemini search lookup failed:", err?.message || err);
    return {
      ...fallback,
      note: "Pencarian publik sementara tidak dapat diakses; silakan coba lagi atau isi manual.",
    };
  }
}

export async function lookupPublicSocialProfile(
  rawPlatform: any,
  rawHandle: string
): Promise<PublicProfileLookupResult> {
  const detectedFromLink = detectPlatformFromUrl(rawHandle);
  const hasExplicitPlatform = Boolean(rawPlatform && String(rawPlatform).trim());
  if (!detectedFromLink && !hasExplicitPlatform) {
    throw new Error(
      "Tautan tidak dikenali. Gunakan tautan profil resmi Instagram, TikTok, YouTube, LinkedIn, atau Facebook Page."
    );
  }
  const platform = detectedFromLink || normalizeSocialPlatform(rawPlatform);
  const sanitized = sanitizeHandleAndBuildUrl(platform, rawHandle);
  if (!sanitized) {
    throw new Error(
      "Format tautan profil tidak valid. Pastikan menempelkan tautan profil lengkap dari Instagram, TikTok, YouTube, LinkedIn, atau Facebook Page."
    );
  }

  const { handle, slug, profileUrl } = sanitized;

  // Run Layer 1 (direct public fetch) first; if incomplete, run Layer 2 (Gemini Search Grounding)
  const direct = await tryDirectPublicFetch(platform, profileUrl);
  const needsEnrichment =
    direct.followers === null || !direct.name || direct.posts_count === null;

  const searchRes = needsEnrichment
    ? await tryGeminiSearchLookup(platform, handle, profileUrl)
    : null;

  const name = direct.name || searchRes?.name || handle.replace(/^@/, "");
  const bio = direct.bio || searchRes?.bio || "";
  const followers = direct.followers !== null ? direct.followers : (searchRes?.followers ?? null);
  const following = direct.following !== null ? direct.following : (searchRes?.following ?? null);
  const postsCount = direct.posts_count !== null ? direct.posts_count : (searchRes?.posts_count ?? null);
  const engagementRate = searchRes?.engagement_rate ?? null;
  const finalProfileUrl = searchRes?.profile_url || profileUrl;

  const sources: DataSourceRef[] = [];
  const seenUris = new Set<string>();
  if (direct.source) {
    seenUris.add(direct.source.uri);
    sources.push(direct.source);
  }
  for (const s of searchRes?.sources || []) {
    if (!seenUris.has(s.uri)) {
      seenUris.add(s.uri);
      sources.push(s);
    }
  }

  let syncStatus: "ok" | "partial" | "error" = "partial";
  let syncNote = "";

  if (followers !== null) {
    syncStatus = "ok";
    syncNote =
      searchRes?.note ||
      `Data publik ${PLATFORM_DISPLAY_LABELS[platform]} berhasil ditemukan. Metrik privat (Reach, Saves, Klik Link) dikosongkan hingga Insight diunggah.`;
  } else if (direct.name || searchRes?.found) {
    syncStatus = "partial";
    syncNote =
      searchRes?.note ||
      `Profil ditemukan, namun angka followers publik tidak terbuka di indeks pencarian. Anda dapat melengkapinya manual atau lewat upload Insight.`;
  } else {
    syncStatus = "partial";
    syncNote =
      searchRes?.note ||
      `Platform membatasi akses publik untuk akun ini tanpa login. Anda tetap dapat menyimpan akun lalu mengunggah CSV/screenshot Insights kapan saja.`;
  }

  return {
    platform,
    handle,
    slug,
    name,
    profile_url: finalProfileUrl,
    bio,
    followers,
    following,
    posts_count: postsCount,
    engagement_rate: engagementRate,
    sync_status: syncStatus,
    sync_note: syncNote,
    data_sources: sources.slice(0, 5),
    fetched_at: new Date().toISOString(),
  };
}

// --- CSV & SCREENSHOT INSIGHT EXTRACTORS ---

function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function detectCsvDelimiter(sampleLines: string[]): string {
  const joined = sampleLines.join("\n");
  const commas = (joined.match(/,/g) || []).length;
  const semis = (joined.match(/;/g) || []).length;
  const tabs = (joined.match(/\t/g) || []).length;
  if (tabs > commas && tabs > semis) return "\t";
  if (semis > commas) return ";";
  return ",";
}

export function extractInsightsFromCsv(
  csvRaw: string,
  platformHint?: string
): InsightExtractionResult {
  const cleanText = String(csvRaw || "").replace(/^\uFEFF/, "").trim();
  const lines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    throw new Error("File CSV kosong atau tidak memiliki baris data.");
  }

  const delimiter = detectCsvDelimiter(lines.slice(0, 8));

  // Find the most likely header row within the first 5 lines (Meta Business Suite adds metadata rows at top)
  const metricHeaderHints = [
    "reach", "jangkauan", "impression", "tayangan", "view", "penayangan",
    "save", "simpan", "like", "suka", "comment", "komentar", "share", "bagikan",
    "click", "klik", "follower", "pengikut", "subscriber", "profile", "engagement",
    "date", "tanggal", "title", "caption", "description", "permalink",
  ];

  let headerRowIdx = 0;
  let bestScore = -1;
  for (let i = 0; i < Math.min(5, lines.length - 1); i++) {
    const cells = splitCsvLine(lines[i], delimiter).map((c) => c.toLowerCase());
    if (cells.length < 2) continue;
    let score = 0;
    for (const c of cells) {
      if (metricHeaderHints.some((h) => c.includes(h))) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      headerRowIdx = i;
    }
  }

  const headers = splitCsvLine(lines[headerRowIdx], delimiter).map((h) =>
    h.toLowerCase().replace(/[^a-z0-9\s%/_-]/g, " ").replace(/\s+/g, " ").trim()
  );

  const findCol = (patterns: RegExp[]): number => {
    for (const p of patterns) {
      const idx = headers.findIndex((h) => p.test(h));
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const colReach = findCol([/\breach\b/, /jangkauan/, /accounts reached/, /akun yang dijangkau/]);
  const colImpressions = findCol([/\bimpressions?\b/, /tayangan/, /\bviews?\b/, /penayangan/]);
  const colSaves = findCol([/\bsaves?\b/, /simpan/, /bookmark/]);
  const colShares = findCol([/\bshares?\b/, /bagikan/, /dibagikan/]);
  const colClicks = findCol([/website click/, /link click/, /klik tautan/, /klik situs/, /profile link/, /\bclicks?\b/]);
  const colProfileVisits = findCol([/profile visit/, /profile view/, /kunjungan profil/]);
  const colFollowers = findCol([/\bfollowers?\b/, /pengikut/, /subscribers?/, /pelanggan/]);
  const colLikes = findCol([/\blikes?\b/, /\bsuka\b/, /reactions?/]);
  const colComments = findCol([/\bcomments?\b/, /komentar/]);
  const colEr = findCol([/engagement rate/, /\ber\b/, /tingkat interaksi/]);
  const colTitle = findCol([/\btitle\b/, /\bcaption\b/, /description/, /judul/, /post/]);
  const colDate = findCol([/\bdate\b/, /tanggal/, /publish/, /time/, /waktu/]);
  const colFormat = findCol([/post type/, /content type/, /format/, /media type/]);

  let reachSum = 0;
  let reachHasVal = false;
  let impSum = 0;
  let impHasVal = false;
  let savesSum = 0;
  let savesHasVal = false;
  let sharesSum = 0;
  let sharesHasVal = false;
  let clicksSum = 0;
  let clicksHasVal = false;
  let profileVisitsSum = 0;
  let profileVisitsHasVal = false;
  let followersMax: number | null = null;
  let likesSum = 0;
  let commentsSum = 0;
  let erSum = 0;
  let erCount = 0;

  const extractedPosts: ExtractedPostCandidate[] = [];
  const dataRowCount = Math.min(lines.length - headerRowIdx - 1, 500);

  for (let i = headerRowIdx + 1; i < headerRowIdx + 1 + dataRowCount; i++) {
    const cells = splitCsvLine(lines[i], delimiter);
    if (cells.length === 0 || cells.every((c) => !c)) continue;

    const r = colReach >= 0 ? parseCompactSocialNumber(cells[colReach]) : null;
    const imp = colImpressions >= 0 ? parseCompactSocialNumber(cells[colImpressions]) : null;
    const sv = colSaves >= 0 ? parseCompactSocialNumber(cells[colSaves]) : null;
    const sh = colShares >= 0 ? parseCompactSocialNumber(cells[colShares]) : null;
    const cl = colClicks >= 0 ? parseCompactSocialNumber(cells[colClicks]) : null;
    const pv = colProfileVisits >= 0 ? parseCompactSocialNumber(cells[colProfileVisits]) : null;
    const fl = colFollowers >= 0 ? parseCompactSocialNumber(cells[colFollowers]) : null;
    const lk = colLikes >= 0 ? parseCompactSocialNumber(cells[colLikes]) : null;
    const cm = colComments >= 0 ? parseCompactSocialNumber(cells[colComments]) : null;
    const er = colEr >= 0 ? parseNullableFloat(cells[colEr]) : null;

    if (r !== null) {
      reachSum += r;
      reachHasVal = true;
    }
    if (imp !== null) {
      impSum += imp;
      impHasVal = true;
    }
    if (sv !== null) {
      savesSum += sv;
      savesHasVal = true;
    }
    if (sh !== null) {
      sharesSum += sh;
      sharesHasVal = true;
    }
    if (cl !== null) {
      clicksSum += cl;
      clicksHasVal = true;
    }
    if (pv !== null) {
      profileVisitsSum += pv;
      profileVisitsHasVal = true;
    }
    if (fl !== null) {
      followersMax = followersMax === null ? fl : Math.max(followersMax, fl);
    }
    if (lk !== null) likesSum += lk;
    if (cm !== null) commentsSum += cm;
    if (er !== null && er >= 0 && er <= 100) {
      erSum += er;
      erCount += 1;
    }

    // Collect post-level rows if title/caption column exists
    if (colTitle >= 0 && extractedPosts.length < 20) {
      const rawTitle = String(cells[colTitle] || "").trim();
      if (rawTitle && rawTitle.length >= 3 && (r !== null || imp !== null || lk !== null)) {
        const postReach = r ?? imp ?? 0;
        const postLikes = lk ?? 0;
        const postComments = cm ?? 0;
        const postSaves = sv ?? 0;
        const postShares = sh ?? 0;
        const postEr =
          er !== null
            ? er
            : postReach > 0
            ? Number((((postLikes + postComments + postSaves + postShares) / postReach) * 100).toFixed(2))
            : 0;
        const rawDate = colDate >= 0 ? String(cells[colDate] || "").trim() : "";
        const dateMatch = rawDate.match(/(\d{4}-\d{2}-\d{2})/);
        const rawFmt = colFormat >= 0 ? String(cells[colFormat] || "").toLowerCase() : "";
        let fmt = "single";
        if (rawFmt.includes("reel") || rawFmt.includes("video") || rawFmt.includes("short")) fmt = "reels";
        else if (rawFmt.includes("carousel") || rawFmt.includes("album")) fmt = "carousel";
        else if (rawFmt.includes("story")) fmt = "story";

        extractedPosts.push({
          title: rawTitle.slice(0, 140),
          published_at: dateMatch ? dateMatch[1] : new Date().toISOString().slice(0, 10),
          format: fmt,
          reach: postReach,
          impressions: imp ?? postReach,
          likes: postLikes,
          comments: postComments,
          saves: postSaves,
          shares: postShares,
          clicks: cl ?? 0,
          er_pct: postEr,
        });
      }
    }
  }

  let computedEr: number | null = null;
  if (erCount > 0) {
    computedEr = Number((erSum / erCount).toFixed(2));
  } else {
    const denom = reachHasVal && reachSum > 0 ? reachSum : impHasVal && impSum > 0 ? impSum : 0;
    const interactions = likesSum + commentsSum + (savesHasVal ? savesSum : 0) + (sharesHasVal ? sharesSum : 0);
    if (denom > 0 && interactions > 0) {
      computedEr = Number(((interactions / denom) * 100).toFixed(2));
    }
  }

  const foundMetricsCount = [
    reachHasVal,
    impHasVal,
    savesHasVal,
    sharesHasVal,
    clicksHasVal,
    profileVisitsHasVal,
    followersMax !== null,
    computedEr !== null,
  ].filter(Boolean).length;

  return {
    source_type: "csv",
    detected_platform: platformHint || null,
    detected_handle: null,
    period_label: `CSV (${dataRowCount} baris)`,
    followers: followersMax,
    reach: reachHasVal ? reachSum : null,
    impressions: impHasVal ? impSum : null,
    profile_visits: profileVisitsHasVal ? profileVisitsSum : null,
    website_clicks: clicksHasVal ? clicksSum : null,
    saves: savesHasVal ? savesSum : null,
    shares: sharesHasVal ? sharesSum : null,
    engagement_rate: computedEr,
    posts_count: extractedPosts.length > 0 ? extractedPosts.length : null,
    extracted_posts: extractedPosts,
    summary_note:
      foundMetricsCount > 0
        ? `Berhasil membaca ${foundMetricsCount} metrik dari ${dataRowCount} baris CSV${
            extractedPosts.length > 0 ? ` dan ${extractedPosts.length} data postingan` : ""
          }. Periksa angka di bawah sebelum menerapkan.`
        : "Kolom metrik standar tidak terdeteksi otomatis di CSV ini. Anda dapat mengisi angkanya secara manual di bawah.",
  };
}

export async function extractInsightsFromScreenshot(
  imageBuffer: Buffer,
  mimeType: string,
  platformHint?: string
): Promise<InsightExtractionResult> {
  const allowedMimes = ["image/png", "image/jpeg", "image/webp"];
  if (!allowedMimes.includes(mimeType)) {
    throw new Error("Format gambar harus PNG, JPG, atau WebP.");
  }

  const ai = getGeminiClient();
  if (!ai) {
    throw new Error("Ekstraksi screenshot memerlukan konfigurasi GEMINI_API_KEY di server.");
  }

  const prompt = [
    `Anda adalah asisten analitik media sosial. Baca tangkapan layar (screenshot) halaman Insights / Analytics berikut${
      platformHint ? ` (perkiraan platform: ${platformHint})` : ""
    }.`,
    `Aturan ketat:`,
    `1. Ekstrak HANYA angka yang benar-benar terlihat jelas di gambar.`,
    `2. Konversi angka ringkas (misal 12,4 rb / 12.4K -> 12400, 1,2 jt / 1.2M -> 1200000) menjadi bilangan bulat.`,
    `3. Jika suatu metrik tidak ada di screenshot, WAJIB kembalikan null (JANGAN menebak atau mengestimasi).`,
    `4. Tulis summary_note singkat 1 kalimat dalam Bahasa Indonesia menjelaskan metrik apa saja yang terbaca.`,
  ].join("\n");

  const response: any = await ai.models.generateContent({
    model: "gemini-4-hydrogen",
    contents: [
      {
        inlineData: {
          mimeType,
          data: imageBuffer.toString("base64"),
        },
      },
      prompt,
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          detected_platform: { type: Type.STRING, nullable: true },
          detected_handle: { type: Type.STRING, nullable: true },
          period_label: { type: Type.STRING, nullable: true },
          followers: { type: Type.NUMBER, nullable: true },
          reach: { type: Type.NUMBER, nullable: true },
          impressions: { type: Type.NUMBER, nullable: true },
          profile_visits: { type: Type.NUMBER, nullable: true },
          website_clicks: { type: Type.NUMBER, nullable: true },
          saves: { type: Type.NUMBER, nullable: true },
          shares: { type: Type.NUMBER, nullable: true },
          engagement_rate: { type: Type.NUMBER, nullable: true },
          posts_count: { type: Type.NUMBER, nullable: true },
          summary_note: { type: Type.STRING },
        },
        required: ["summary_note"],
      },
    },
  });

  const text = typeof response?.text === "string" ? response.text : "";
  const parsed = extractFirstJsonObject(text);
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Gagal membaca angka dari screenshot. Pastikan gambar cukup tajam dan menampilkan metrik Insights.");
  }

  return {
    source_type: "screenshot",
    detected_platform: typeof parsed.detected_platform === "string" ? parsed.detected_platform : (platformHint || null),
    detected_handle: typeof parsed.detected_handle === "string" ? parsed.detected_handle : null,
    period_label: typeof parsed.period_label === "string" ? parsed.period_label : null,
    followers: parseCompactSocialNumber(parsed.followers),
    reach: parseCompactSocialNumber(parsed.reach),
    impressions: parseCompactSocialNumber(parsed.impressions),
    profile_visits: parseCompactSocialNumber(parsed.profile_visits),
    website_clicks: parseCompactSocialNumber(parsed.website_clicks),
    saves: parseCompactSocialNumber(parsed.saves),
    shares: parseCompactSocialNumber(parsed.shares),
    engagement_rate: parseNullableFloat(parsed.engagement_rate),
    posts_count: parseCompactSocialNumber(parsed.posts_count),
    extracted_posts: [],
    summary_note:
      typeof parsed.summary_note === "string" && parsed.summary_note.trim()
        ? parsed.summary_note.trim().slice(0, 260)
        : "Ekstraksi screenshot selesai. Silakan periksa angka sebelum disimpan.",
  };
}

// --- DAILY SNAPSHOT & GROWTH TRACKING ---

export function todayJakartaYmd(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value || "2026";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const d = parts.find((p) => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

export function upsertDailySnapshotAndGrowth(account: any): void {
  const today = todayJakartaYmd();
  if (!Array.isArray(account.history)) {
    account.history = [];
  }

  const followersVal =
    account.followers !== null && account.followers !== undefined && Number.isFinite(Number(account.followers))
      ? Math.round(Number(account.followers))
      : null;
  const postsVal =
    account.posts_count !== null && account.posts_count !== undefined && Number.isFinite(Number(account.posts_count))
      ? Math.round(Number(account.posts_count))
      : null;
  const erVal =
    account.engagement_rate !== null && account.engagement_rate !== undefined && Number.isFinite(Number(account.engagement_rate))
      ? Number(Number(account.engagement_rate).toFixed(2))
      : null;

  if (followersVal !== null || postsVal !== null || erVal !== null) {
    const existingIdx = account.history.findIndex((h: any) => h && h.date === today);
    const snap = {
      date: today,
      followers: followersVal,
      posts_count: postsVal,
      engagement_rate: erVal,
    };
    if (existingIdx >= 0) {
      account.history[existingIdx] = snap;
    } else {
      account.history.push(snap);
    }
    account.history.sort((a: any, b: any) => String(a.date || "").localeCompare(String(b.date || "")));
    if (account.history.length > 90) {
      account.history = account.history.slice(-90);
    }
  }

  // Compute genuine follower growth % from daily snapshots (up to 30-day lookback)
  const validSnaps = account.history.filter(
    (h: any) => h && h.followers !== null && h.followers !== undefined && Number(h.followers) > 0
  );
  if (validSnaps.length >= 2) {
    const latest = validSnaps[validSnaps.length - 1];
    const baseline = validSnaps[Math.max(0, validSnaps.length - 30)];
    const diffPct = ((Number(latest.followers) - Number(baseline.followers)) / Number(baseline.followers)) * 100;
    account.follower_growth_pct = Number(diffPct.toFixed(2));
  }
}

export function applyLookupResultToAccount(account: any, lookup: PublicProfileLookupResult): void {
  if (lookup.name) account.name = lookup.name;
  if (lookup.profile_url) account.profile_url = lookup.profile_url;
  if (lookup.bio) account.bio = lookup.bio;
  if (lookup.followers !== null) account.followers = lookup.followers;
  if (lookup.following !== null) account.following = lookup.following;
  if (lookup.posts_count !== null) account.posts_count = lookup.posts_count;
  if (lookup.engagement_rate !== null && (account.private_metrics_source === null || account.engagement_rate === null)) {
    account.engagement_rate = lookup.engagement_rate;
  }
  account.last_synced_at = lookup.fetched_at;
  account.sync_status = lookup.sync_status;
  account.sync_note = lookup.sync_note;
  account.data_sources = lookup.data_sources;
  account.updated_at = lookup.fetched_at;
  upsertDailySnapshotAndGrowth(account);
}
