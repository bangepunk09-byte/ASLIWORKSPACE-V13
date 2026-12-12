import type { Express, Request, Response } from "express";

export interface MediaPickerItem {
  id: string;
  name: string;
  image_url: string;
  preview_url: string;
  animated: boolean;
  kind: "sticker" | "gif";
  source: "giphy" | "klipy" | "noto" | "7tv";
  width?: number;
  height?: number;
  category?: string;
}

const ALLOWED_MEDIA_HOSTS = new Set([
  "fonts.gstatic.com",
  "cdn.7tv.app",
  "cdn.frankerfacez.com",
  "media.giphy.com",
  "media0.giphy.com",
  "media1.giphy.com",
  "media2.giphy.com",
  "media3.giphy.com",
  "media4.giphy.com",
  "i.giphy.com",
  "static.klipy.com",
  "media.klipy.com",
]);

export function isAllowedStickerMediaUrl(raw: unknown): string {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (s.startsWith("/api/files/") || s.startsWith("/uploads/")) {
    return s.includes("..") ? "" : s;
  }
  try {
    const parsed = new URL(s);
    if (parsed.protocol !== "https:") return "";
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_MEDIA_HOSTS.has(host)) return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

// Workspace-safe filter for community sticker/GIF libraries (blocks NSFW/explicit titles)
const UNSAFE_NAME_RE =
  /(nsfw|boob|tits|ass|butt|porn|sex|cum|dick|cock|pussy|fuck|shit|bitch|hentai|lewd|nude|naked|ahegao|milf|slut|whore|horny|jerk|fap|ecchi|gore|kill|suicide|nazi|hitler|pepega_nsfw|coomer|gachi|cumming|thicc|gyatt)/i;

function isSafeTitle(name: string): boolean {
  const clean = String(name || "").trim();
  if (!clean) return false;
  return !UNSAFE_NAME_RE.test(clean);
}

// Indonesian -> English search keyword expansion so Indonesian queries return rich results
const ID_TO_EN_SYNONYMS: Record<string, string> = {
  halo: "hello",
  hai: "hi",
  dadah: "bye",
  selamat: "congrats",
  terima: "thank you",
  makasih: "thanks",
  thanks: "thanks",
  cinta: "love",
  sayang: "love",
  hati: "heart",
  ketawa: "laugh",
  ngakak: "laugh",
  lucu: "funny",
  senang: "happy",
  bahagia: "happy",
  sedih: "sad",
  nangis: "cry",
  marah: "angry",
  kesal: "angry",
  pesta: "party",
  ultah: "birthday",
  ulang: "birthday",
  kerja: "work",
  kopi: "coffee",
  semangat: "fire",
  mantap: "thumbs up",
  oke: "ok",
  sip: "ok",
  siap: "salute",
  kucing: "cat",
  anjing: "dog",
  joget: "dance",
  menari: "dance",
  tepuk: "clap",
  kaget: "shock",
  bingung: "confused",
  tidur: "sleep",
  lapar: "hungry",
  makan: "food",
  uang: "money",
  cuan: "money",
};

function expandQueryToEnglish(rawQ: string): string {
  const q = String(rawQ || "").trim().toLowerCase().slice(0, 60);
  if (!q) return "";
  const tokens = q.split(/\s+/).filter(Boolean);
  const mapped = tokens.map((tok) => ID_TO_EN_SYNONYMS[tok] || tok);
  return mapped.join(" ");
}

// Category mapping matching WhatsApp's top icon bar
const CATEGORY_QUERY_MAP: Record<string, { sevenTv: string; giphy: string; notoKeywords: string[] }> = {
  trending: {
    sevenTv: "",
    giphy: "trending",
    notoKeywords: ["smile", "laugh", "heart", "fire", "party", "clap", "wave", "thumbs", "star", "rocket", "cool", "wink", "hug"],
  },
  love: {
    sevenTv: "love",
    giphy: "love heart cute",
    notoKeywords: ["heart", "love", "kiss", "blush", "hug", "rose", "sparkling", "cupid", "affection", "smile_hearts", "heart_eyes"],
  },
  greetings: {
    sevenTv: "hello",
    giphy: "hello hi wave greetings",
    notoKeywords: ["wave", "hi", "hello", "salute", "handshake", "pray", "bow", "peace", "wink", "smile", "grin", "sun"],
  },
  happy: {
    sevenTv: "happy",
    giphy: "happy laugh funny lol",
    notoKeywords: ["joy", "laugh", "rofl", "smile", "grin", "happy", "wink", "star_struck", "sunglasses", "cool", "blush", "yay", "clap"],
  },
  sad: {
    sevenTv: "sad",
    giphy: "sad cry sorry",
    notoKeywords: ["cry", "sob", "sad", "pensive", "pleading", "disappointed", "broken_heart", "rain", "tear", "weary", "worried", "sigh"],
  },
  angry: {
    sevenTv: "angry",
    giphy: "angry mad rage",
    notoKeywords: ["angry", "rage", "triumph", "cursing", "exploding", "fire", "skull", "unamused", "eye_roll", "grimace", "steam", "frustrated"],
  },
  party: {
    sevenTv: "party",
    giphy: "party celebrate birthday congrats",
    notoKeywords: ["party", "tada", "confetti", "cake", "birthday", "balloon", "trophy", "medal", "sparkles", "fireworks", "clinking", "crown", "champagne"],
  },
  work: {
    sevenTv: "cat",
    giphy: "ok thumbs up coffee work yes",
    notoKeywords: ["coffee", "laptop", "rocket", "100", "check", "thumbs", "muscle", "brain", "bulb", "clock", "money", "chart", "memo", "salute"],
  },
};

interface NotoEntry {
  codepoint: string;
  name: string;
  tags: string[];
  categories: string[];
  popularity: number;
}

let notoCache: { fetchedAt: number; items: NotoEntry[] } = { fetchedAt: 0, items: [] };
const queryCache = new Map<string, { expiresAt: number; items: MediaPickerItem[] }>();
const CACHE_MAX_ENTRIES = 160;

function getCached(key: string): MediaPickerItem[] | null {
  const hit = queryCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    queryCache.delete(key);
    return null;
  }
  return hit.items;
}

function setCached(key: string, items: MediaPickerItem[], ttlMs = 5 * 60 * 1000) {
  if (queryCache.size >= CACHE_MAX_ENTRIES) {
    const firstKey = queryCache.keys().next().value;
    if (firstKey) queryCache.delete(firstKey);
  }
  queryCache.set(key, { expiresAt: Date.now() + ttlMs, items });
}

async function fetchNotoCatalog(): Promise<NotoEntry[]> {
  if (notoCache.items.length > 0 && Date.now() - notoCache.fetchedAt < 30 * 60 * 1000) {
    return notoCache.items;
  }
  try {
    const res = await fetch("https://googlefonts.github.io/noto-emoji-animation/data/api.json", {
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return notoCache.items;
    const json: any = await res.json();
    const icons = Array.isArray(json?.icons) ? json.icons : [];
    const parsed: NotoEntry[] = icons
      .filter((ic: any) => ic && typeof ic.codepoint === "string" && /^[0-9a-f_-]+$/i.test(ic.codepoint))
      .map((ic: any) => {
        const cleanTags = (Array.isArray(ic.tags) ? ic.tags : [])
          .map((t: any) => String(t || "").replace(/^:|:$/g, "").replace(/_/g, " ").trim())
          .filter(Boolean);
        return {
          codepoint: String(ic.codepoint).toLowerCase(),
          name: cleanTags[0] || String(ic.name || ic.codepoint).replace(/^emoji_u/i, ""),
          tags: cleanTags,
          categories: Array.isArray(ic.categories) ? ic.categories.map((c: any) => String(c || "")) : [],
          popularity: Number(ic.popularity) || 0,
        };
      })
      .sort((a: NotoEntry, b: NotoEntry) => b.popularity - a.popularity);
    if (parsed.length > 0) {
      notoCache = { fetchedAt: Date.now(), items: parsed };
    }
    return parsed;
  } catch {
    return notoCache.items;
  }
}

function queryNotoItems(
  catalog: NotoEntry[],
  opts: { q: string; category: string; kind: "sticker" | "gif"; limit: number }
): MediaPickerItem[] {
  const { q, category, kind, limit } = opts;
  const formatExt = kind === "gif" ? "512.gif" : "512.webp";
  let matched: NotoEntry[] = [];

  if (q) {
    const enQ = expandQueryToEnglish(q);
    const terms = Array.from(new Set([...q.toLowerCase().split(/\s+/), ...enQ.split(/\s+/)])).filter(Boolean);
    matched = catalog.filter((entry) => {
      const hay = `${entry.name} ${entry.tags.join(" ")} ${entry.categories.join(" ")}`.toLowerCase();
      return terms.some((term) => hay.includes(term));
    });
  } else {
    const preset = CATEGORY_QUERY_MAP[category] || CATEGORY_QUERY_MAP.trending;
    if (category === "trending") {
      matched = catalog.slice(0, limit * 2);
    } else {
      matched = catalog.filter((entry) => {
        const hay = `${entry.name} ${entry.tags.join(" ")}`.toLowerCase();
        return preset.notoKeywords.some((kw) => hay.includes(kw));
      });
    }
  }

  return matched.slice(0, limit).map((entry) => {
    const url = `https://fonts.gstatic.com/s/e/notoemoji/latest/${entry.codepoint}/${formatExt}`;
    return {
      id: `noto_${kind}_${entry.codepoint}`,
      name: entry.name.replace(/\b\w/g, (ch) => ch.toUpperCase()),
      image_url: url,
      // Lightweight ~1-3KB static vector preview for fast grid browsing; full 512.webp animates on hover & in chat
      preview_url: `https://fonts.gstatic.com/s/e/notoemoji/latest/${entry.codepoint}/emoji.svg`,
      animated: true,
      kind,
      source: "noto",
      width: 512,
      height: 512,
      category,
    };
  });
}

async function fetchSevenTvItems(opts: {
  q: string;
  category: string;
  kind: "sticker" | "gif";
  page: number;
  limit: number;
}): Promise<MediaPickerItem[]> {
  const { q, category, kind, page, limit } = opts;
  const preset = CATEGORY_QUERY_MAP[category] || CATEGORY_QUERY_MAP.trending;
  const searchTerm = q ? expandQueryToEnglish(q) : preset.sevenTv;

  try {
    const res = await fetch("https://7tv.io/v3/gql", {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "aslispace-sticker-proxy/1.0" },
      body: JSON.stringify({
        query: `query($q:String!,$p:Int,$l:Int,$f:EmoteSearchFilter){emotes(query:$q,page:$p,limit:$l,sort:{value:"popularity",order:DESCENDING},filter:$f){items{id name animated host{url files{name format width height}}}}}`,
        variables: {
          q: searchTerm,
          p: page,
          l: Math.min(48, limit + 16),
          f: { animated: true },
        },
      }),
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return [];
    const json: any = await res.json();
    const items = Array.isArray(json?.data?.emotes?.items) ? json.data.emotes.items : [];
    const out: MediaPickerItem[] = [];
    for (const item of items) {
      if (!item?.id || !item?.host?.url) continue;
      const name = String(item.name || "Sticker").trim();
      if (!isSafeTitle(name)) continue;
      const hostUrl = String(item.host.url).startsWith("//")
        ? `https:${item.host.url}`
        : String(item.host.url);
      if (!hostUrl.startsWith("https://cdn.7tv.app/")) continue;

      const files: any[] = Array.isArray(item.host.files) ? item.host.files : [];
      const webp4x = files.find((f) => f?.name === "4x.webp") || files.find((f) => f?.format === "WEBP");
      const webpPreview =
        kind === "sticker"
          ? files.find((f) => f?.name === "1x.webp") || files.find((f) => f?.name === "2x.webp") || webp4x
          : files.find((f) => f?.name === "2x.webp") || files.find((f) => f?.name === "1x.webp") || webp4x;
      const fullUrl = `${hostUrl}/${webp4x?.name || "4x.webp"}`;
      const previewUrl = `${hostUrl}/${webpPreview?.name || "2x.webp"}`;
      if (!isAllowedStickerMediaUrl(fullUrl)) continue;

      out.push({
        id: `7tv_${kind}_${item.id}`,
        name,
        image_url: fullUrl,
        preview_url: previewUrl,
        animated: Boolean(item.animated),
        kind,
        source: "7tv",
        width: Number(webp4x?.width) || 128,
        height: Number(webp4x?.height) || 128,
        category,
      });
      if (out.length >= limit) break;
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchGiphyItems(opts: {
  q: string;
  category: string;
  kind: "sticker" | "gif";
  page: number;
  limit: number;
}): Promise<MediaPickerItem[]> {
  const apiKey = String(process.env.GIPHY_API_KEY || "").trim();
  if (!apiKey) return [];
  const { q, category, kind, page, limit } = opts;
  const preset = CATEGORY_QUERY_MAP[category] || CATEGORY_QUERY_MAP.trending;
  const searchTerm = q ? expandQueryToEnglish(q) : category === "trending" ? "" : preset.giphy;
  const typeSeg = kind === "sticker" ? "stickers" : "gifs";
  const offset = Math.max(0, (page - 1) * limit);

  const url = new URL(`https://api.giphy.com/v1/${typeSeg}/${searchTerm ? "search" : "trending"}`);
  url.searchParams.set("api_key", apiKey);
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("offset", String(offset));
  url.searchParams.set("rating", "g");
  if (searchTerm) url.searchParams.set("q", searchTerm);

  try {
    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return [];
    const json: any = await res.json();
    const list = Array.isArray(json?.data) ? json.data : [];
    const out: MediaPickerItem[] = [];
    for (const item of list) {
      const fixedH = item?.images?.fixed_height || item?.images?.fixed_width || item?.images?.original;
      const preview = item?.images?.fixed_height_small || item?.images?.fixed_width_small || fixedH;
      const imgUrl = isAllowedStickerMediaUrl(fixedH?.webp || fixedH?.url);
      const prevUrl = isAllowedStickerMediaUrl(preview?.webp || preview?.url) || imgUrl;
      if (!imgUrl) continue;
      out.push({
        id: `giphy_${kind}_${item.id}`,
        name: String(item.title || (kind === "gif" ? "GIF" : "Sticker")).slice(0, 80),
        image_url: imgUrl,
        preview_url: prevUrl,
        animated: true,
        kind,
        source: "giphy",
        width: Number(fixedH?.width) || 200,
        height: Number(fixedH?.height) || 200,
        category,
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchKlipyItems(opts: {
  q: string;
  category: string;
  kind: "sticker" | "gif";
  page: number;
  limit: number;
}): Promise<MediaPickerItem[]> {
  const apiKey = String(process.env.KLIPY_API_KEY || "").trim();
  if (!apiKey) return [];
  const { q, category, kind, page, limit } = opts;
  const preset = CATEGORY_QUERY_MAP[category] || CATEGORY_QUERY_MAP.trending;
  const searchTerm = q ? expandQueryToEnglish(q) : category === "trending" ? "" : preset.giphy;
  const typeSeg = kind === "sticker" ? "stickers" : "gifs";
  const endpoint = searchTerm ? "search" : "trending";

  const url = new URL(`https://api.klipy.com/api/v1/${encodeURIComponent(apiKey)}/${typeSeg}/${endpoint}`);
  url.searchParams.set("per_page", String(limit));
  url.searchParams.set("page", String(page));
  if (searchTerm) url.searchParams.set("q", searchTerm);

  try {
    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return [];
    const json: any = await res.json();
    const list = Array.isArray(json?.data?.data) ? json.data.data : Array.isArray(json?.data) ? json.data : [];
    const out: MediaPickerItem[] = [];
    for (const item of list) {
      const md = item?.file?.md || item?.file?.hd || item?.file?.sm || {};
      const sm = item?.file?.sm || item?.file?.xs || md;
      const imgUrl = isAllowedStickerMediaUrl(md?.webp?.url || md?.gif?.url || item?.url);
      const prevUrl = isAllowedStickerMediaUrl(sm?.webp?.url || sm?.gif?.url) || imgUrl;
      if (!imgUrl) continue;
      out.push({
        id: `klipy_${kind}_${item.id || item.slug}`,
        name: String(item.title || (kind === "gif" ? "GIF" : "Sticker")).slice(0, 80),
        image_url: imgUrl,
        preview_url: prevUrl,
        animated: true,
        kind,
        source: "klipy",
        width: Number(md?.webp?.width || md?.gif?.width) || 200,
        height: Number(md?.webp?.height || md?.gif?.height) || 200,
        category,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function registerMediaPickerRoutes(
  app: Express,
  deps: { getReqUser: (req: Request) => any }
) {
  const { getReqUser } = deps;

  const handleMediaQuery = async (req: Request, res: Response, kind: "sticker" | "gif") => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) {
      return res.status(401).json({ detail: "Unauthorized" });
    }

    const q = String(req.query.q || "").trim().slice(0, 60);
    const rawCategory = String(req.query.category || "trending").trim().toLowerCase();
    const category = CATEGORY_QUERY_MAP[rawCategory] ? rawCategory : "trending";
    const page = Math.min(8, Math.max(1, Number(req.query.page) || 1));
    const limit = Math.min(36, Math.max(8, Number(req.query.limit) || (kind === "gif" ? 15 : 20)));

    const cacheKey = `${kind}|${category}|${q.toLowerCase()}|p${page}|l${limit}`;
    const cached = getCached(cacheKey);
    if (cached) {
      return res.json({
        items: cached,
        kind,
        category,
        q,
        page,
        providers: {
          giphy: Boolean(process.env.GIPHY_API_KEY),
          klipy: Boolean(process.env.KLIPY_API_KEY),
          noto: true,
          seven_tv: true,
        },
      });
    }

    const [giphyItems, klipyItems, sevenTvItems, notoCatalog] = await Promise.all([
      fetchGiphyItems({ q, category, kind, page, limit: Math.ceil(limit * 0.7) }),
      fetchKlipyItems({ q, category, kind, page, limit: Math.ceil(limit * 0.7) }),
      fetchSevenTvItems({ q, category, kind, page, limit: kind === "gif" ? limit : Math.ceil(limit * 0.6) }),
      fetchNotoCatalog(),
    ]);

    const notoItems =
      page === 1
        ? queryNotoItems(notoCatalog, {
            q,
            category,
            kind,
            limit: kind === "sticker" ? Math.ceil(limit * 0.5) : 10,
          })
        : [];

    // Interleave results so the grid looks rich and varied like WhatsApp (animated characters + reaction memes)
    const combined: MediaPickerItem[] = [];
    const seen = new Set<string>();
    const pushUnique = (item?: MediaPickerItem) => {
      if (!item || !item.image_url || seen.has(item.image_url)) return;
      seen.add(item.image_url);
      combined.push(item);
    };

    const primaryExternal = [...giphyItems, ...klipyItems];
    if (primaryExternal.length > 0) {
      const maxLen = Math.max(primaryExternal.length, notoItems.length, sevenTvItems.length);
      for (let i = 0; i < maxLen && combined.length < limit; i++) {
        pushUnique(primaryExternal[i]);
        if (kind === "sticker") pushUnique(notoItems[i]);
        pushUnique(sevenTvItems[i]);
      }
    } else if (kind === "sticker") {
      // Interleave Google Noto animated stickers & 7TV animated reaction stickers for a vibrant WhatsApp-style grid
      const maxLen = Math.max(notoItems.length, sevenTvItems.length);
      for (let i = 0; i < maxLen && combined.length < limit; i++) {
        pushUnique(notoItems[i]);
        pushUnique(sevenTvItems[i]);
      }
    } else {
      // GIF tab: prioritize lively 7TV reaction animations, blended with Noto animated GIFs
      const maxLen = Math.max(sevenTvItems.length, notoItems.length);
      for (let i = 0; i < maxLen && combined.length < limit; i++) {
        pushUnique(sevenTvItems[i]);
        if (i % 3 === 2) pushUnique(notoItems[Math.floor(i / 3)]);
      }
      for (const n of notoItems) {
        if (combined.length >= limit) break;
        pushUnique(n);
      }
    }

    const finalItems = combined.slice(0, limit);
    setCached(cacheKey, finalItems, q ? 3 * 60 * 1000 : 10 * 60 * 1000);

    return res.json({
      items: finalItems,
      kind,
      category,
      q,
      page,
      providers: {
        giphy: Boolean(process.env.GIPHY_API_KEY),
        klipy: Boolean(process.env.KLIPY_API_KEY),
        noto: true,
        seven_tv: true,
      },
    });
  };

  app.get("/api/media-picker/stickers", (req, res) => {
    void handleMediaQuery(req, res, "sticker");
  });

  app.get("/api/media-picker/gifs", (req, res) => {
    void handleMediaQuery(req, res, "gif");
  });
}
