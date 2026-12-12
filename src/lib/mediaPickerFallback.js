// Resilient client-side fallback for deployed/cloud environments where server outbound
// requests to 7TV or GitHub Pages may be rate-limited or blocked by datacenter WAFs.
// All image URLs are strictly validated against official HTTPS CDNs (fonts.gstatic.com, cdn.7tv.app).

const ALLOWED_CLIENT_MEDIA_HOSTS = new Set([
  "fonts.gstatic.com",
  "cdn.7tv.app",
  "cdn.frankerfacez.com",
]);

function isSafeFallbackUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    if (u.protocol !== "https:") return "";
    if (!ALLOWED_CLIENT_MEDIA_HOSTS.has(u.hostname.toLowerCase())) return "";
    return u.toString();
  } catch {
    return "";
  }
}

const UNSAFE_NAME_RE =
  /(nsfw|boob|tits|ass|butt|porn|sex|cum|dick|cock|pussy|fuck|shit|bitch|hentai|lewd|nude|naked|ahegao|milf|slut|whore|horny|jerk|fap|ecchi|gore|kill|suicide|nazi|hitler|pepega_nsfw|coomer|gachi|cumming|thicc|gyatt)/i;

const ID_TO_EN = {
  halo: "hello",
  hai: "hi",
  dadah: "bye",
  selamat: "congrats",
  terima: "thank you",
  makasih: "thanks",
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
  tepuk: "clap",
  kaget: "shock",
  bingung: "confused",
  tidur: "sleep",
  makan: "food",
  uang: "money",
  cuan: "money",
};

function expandQuery(rawQ) {
  const q = String(rawQ || "").trim().toLowerCase().slice(0, 60);
  if (!q) return "";
  return q
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => ID_TO_EN[t] || t)
    .join(" ");
}

const CATEGORY_7TV_QUERY = {
  trending: "",
  love: "love",
  greetings: "hello",
  happy: "happy",
  sad: "sad",
  angry: "angry",
  party: "party",
  work: "cat",
};

// Curated built-in Google Noto Animated Emoji catalog (100% verified on fonts.gstatic.com)
// Guarantees instant animated stickers & GIFs even if every upstream API is unreachable.
const BUILTIN_NOTO_ENTRIES = [
  // Greetings & Reactions
  { cp: "1f44b", name: "Halo Wave", cats: ["greetings", "trending"], kw: "halo hai wave hi hello dadah sapa" },
  { cp: "1fae1", name: "Siap Salute", cats: ["greetings", "trending", "work"], kw: "siap hormat salute ok yes" },
  { cp: "1f600", name: "Senyum Cerah", cats: ["greetings", "happy", "trending"], kw: "senyum smile halo happy" },
  { cp: "1f603", name: "Senyum Lebar", cats: ["greetings", "happy"], kw: "senyum happy grin halo" },
  { cp: "1f60a", name: "Senyum Hangat", cats: ["greetings", "happy", "love"], kw: "senyum blush warm happy" },
  { cp: "1f609", name: "Kedip Wink", cats: ["greetings", "happy"], kw: "kedip wink ok sip" },
  { cp: "1f64f", name: "Terima Kasih", cats: ["greetings", "trending", "work"], kw: "terima kasih makasih thanks pray mohon maaf" },
  { cp: "1f917", name: "Peluk Hangat", cats: ["greetings", "love"], kw: "peluk hug welcome sayang" },
  { cp: "1f91d", name: "Deal Sepakat", cats: ["greetings", "work"], kw: "deal handshake salam sepakat" },
  { cp: "1f44c", name: "Oke Sip", cats: ["greetings", "work", "trending"], kw: "oke ok sip mantap perfect" },
  { cp: "1f919", name: "Santuy", cats: ["greetings", "happy"], kw: "santuy call me cool halo" },
  { cp: "1f607", name: "Malaikat Baik", cats: ["greetings", "happy"], kw: "angel baik halo innocent" },
  { cp: "1f642", name: "Senyum Tipis", cats: ["greetings"], kw: "smile ok tipis" },
  { cp: "1f31e", name: "Selamat Pagi", cats: ["greetings"], kw: "pagi sun morning halo" },

  // Trending & Happy / Funny
  { cp: "1f602", name: "Ngakak Joy", cats: ["trending", "happy"], kw: "ketawa ngakak laugh lol funny lucu" },
  { cp: "1f923", name: "Ketawa Guling", cats: ["trending", "happy"], kw: "ngakak rofl ketawa laugh lucu" },
  { cp: "1f525", name: "Api Semangat", cats: ["trending", "work", "party"], kw: "api fire lit semangat keren panas" },
  { cp: "1f44d", name: "Jempol Mantap", cats: ["trending", "work", "greetings"], kw: "jempol thumbs up bagus mantap ok sip" },
  { cp: "1f44f", name: "Tepuk Tangan", cats: ["trending", "party", "happy"], kw: "tepuk tangan clap bravo selamat" },
  { cp: "1f60e", name: "Keren Cool", cats: ["trending", "happy", "work"], kw: "keren cool sunglasses mantap" },
  { cp: "1f929", name: "Kagum Bintang", cats: ["happy", "party"], kw: "kagum star struck wow keren" },
  { cp: "1f601", name: "Nyengir Grin", cats: ["happy"], kw: "nyengir grin happy senyum" },
  { cp: "1f606", name: "Haha Laugh", cats: ["happy"], kw: "haha laugh ketawa senang" },
  { cp: "1f60b", name: "Enak Yummy", cats: ["happy"], kw: "enak yummy makan food" },
  { cp: "1f61c", name: "Becanda Silly", cats: ["happy"], kw: "becanda silly wink lucu" },
  { cp: "1f92a", name: "Kocak Zany", cats: ["happy"], kw: "kocak zany lucu ngakak" },
  { cp: "1f60f", name: "Smirk", cats: ["happy"], kw: "smirk keren santuy" },
  { cp: "1f483", name: "Joget Dance", cats: ["happy", "party"], kw: "joget dance tari party" },
  { cp: "1f64c", name: "Hore Yeay", cats: ["happy", "party", "trending"], kw: "hore yeay celebrate mantap" },
  { cp: "1f914", name: "Mikir Think", cats: ["trending", "work"], kw: "mikir think bingung hmm" },
  { cp: "1f631", name: "Kaget Syok", cats: ["trending", "sad"], kw: "kaget syok shock panic wow" },

  // Love & Hearts
  { cp: "2764", name: "Hati Merah", cats: ["love", "trending"], kw: "hati cinta merah love heart sayang" },
  { cp: "2764_200d_1f525", name: "Cinta Membara", cats: ["love", "trending"], kw: "cinta membara fire heart love" },
  { cp: "1f60d", name: "Mata Hati", cats: ["love", "trending", "happy"], kw: "cinta love heart eyes suka" },
  { cp: "1f970", name: "Penuh Cinta", cats: ["love", "happy"], kw: "sayang love hearts bahagia" },
  { cp: "1f618", name: "Cium Kiss", cats: ["love"], kw: "cium kiss love sayang" },
  { cp: "1f496", name: "Hati Berkilau", cats: ["love"], kw: "hati berkilau sparkling heart love" },
  { cp: "1f495", name: "Dua Hati", cats: ["love"], kw: "dua hati two hearts love" },
  { cp: "1f497", name: "Hati Tumbuh", cats: ["love"], kw: "hati tumbuh growing heart love" },
  { cp: "1f498", name: "Panah Cinta", cats: ["love"], kw: "panah cinta cupid love" },
  { cp: "1f49d", name: "Hadiah Hati", cats: ["love", "party"], kw: "hadiah hati gift heart love" },
  { cp: "1f493", name: "Berdebar", cats: ["love"], kw: "berdebar beating heart love" },
  { cp: "1f49e", name: "Hati Berputar", cats: ["love"], kw: "revolving hearts love cinta" },
  { cp: "1f339", name: "Bunga Mawar", cats: ["love"], kw: "mawar bunga rose love" },
  { cp: "1f490", name: "Buket Bunga", cats: ["love", "party"], kw: "buket bunga bouquet selamat" },
  { cp: "1f979", name: "Terharu Cute", cats: ["love", "sad", "trending"], kw: "terharu cute mohon haru" },

  // Sad & Sorry
  { cp: "1f62d", name: "Nangis Banget", cats: ["sad", "trending"], kw: "nangis sedih sob cry" },
  { cp: "1f622", name: "Sedih Cry", cats: ["sad"], kw: "sedih nangis cry tear" },
  { cp: "1f97a", name: "Mohon Please", cats: ["sad"], kw: "mohon please sedih maaf" },
  { cp: "1f614", name: "Murung Pensive", cats: ["sad"], kw: "murung pensive sedih maaf" },
  { cp: "1f61e", name: "Kecewa", cats: ["sad"], kw: "kecewa disappointed sad" },
  { cp: "1f494", name: "Patah Hati", cats: ["sad"], kw: "patah hati broken heart sedih" },
  { cp: "1f629", name: "Lelah Weary", cats: ["sad", "work"], kw: "lelah capek weary tired" },
  { cp: "1f62b", name: "Capek Banget", cats: ["sad", "work"], kw: "capek tired lelah" },
  { cp: "1f61f", name: "Khawatir", cats: ["sad"], kw: "khawatir worried cemas" },
  { cp: "1f625", name: "Sedih Lega", cats: ["sad"], kw: "sedih sad sweat" },
  { cp: "1f613", name: "Keringat Dingin", cats: ["sad"], kw: "keringat gugup sweat" },
  { cp: "1f628", name: "Takut Fear", cats: ["sad"], kw: "takut fear kaget" },
  { cp: "1f630", name: "Cemas Anxious", cats: ["sad"], kw: "cemas anxious panic" },
  { cp: "1f616", name: "Pusing Confounded", cats: ["sad"], kw: "pusing stress" },
  { cp: "1f615", name: "Bingung Confused", cats: ["sad"], kw: "bingung confused" },
  { cp: "1f63f", name: "Kucing Nangis", cats: ["sad"], kw: "kucing nangis crying cat" },

  // Angry & Frustrated
  { cp: "1f621", name: "Marah Merah", cats: ["angry"], kw: "marah angry kesal rage" },
  { cp: "1f620", name: "Kesal Angry", cats: ["angry"], kw: "kesal marah angry mad" },
  { cp: "1f92c", name: "Kesal Banget", cats: ["angry"], kw: "marah kesal rage cursing" },
  { cp: "1f624", name: "Kesal Mendengus", cats: ["angry"], kw: "kesal triumph hmph steam" },
  { cp: "1f92f", name: "Meledak Mindblown", cats: ["angry", "trending"], kw: "meledak pusing mindblown shock" },
  { cp: "1f480", name: "Tengkorak Dead", cats: ["angry", "happy"], kw: "tengkorak skull dead ngakak" },
  { cp: "1f612", name: "Bete Unamused", cats: ["angry"], kw: "bete unamused bosan" },
  { cp: "1f644", name: "Roll Eyes", cats: ["angry"], kw: "roll eyes malas kesal" },
  { cp: "1f62c", name: "Canggung Grimace", cats: ["angry"], kw: "canggung grimace awkward" },
  { cp: "1f47f", name: "Iblis Marah", cats: ["angry"], kw: "marah angry devil" },
  { cp: "1f4a5", name: "Ledakan Boom", cats: ["angry", "party"], kw: "boom ledakan collision" },
  { cp: "1f92e", name: "Mual", cats: ["angry"], kw: "mual vomit" },
  { cp: "1f922", name: "Eneg", cats: ["angry"], kw: "eneg nauseated" },
  { cp: "1f635_200d_1f4ab", name: "Pusing Pingsan", cats: ["angry", "work"], kw: "pusing dizzy lelah" },
  { cp: "1f62e_200d_1f4a8", name: "Hela Napas", cats: ["angry", "sad", "work"], kw: "hela napas sigh capek" },

  // Party & Celebration
  { cp: "1f389", name: "Pesta Confetti", cats: ["party", "trending"], kw: "pesta selamat confetti party tada congrats" },
  { cp: "1f973", name: "Selamat Ultah", cats: ["party", "trending", "happy"], kw: "pesta ultah birthday party congrats" },
  { cp: "1f38a", name: "Confetti Ball", cats: ["party"], kw: "pesta confetti celebrate" },
  { cp: "1f382", name: "Kue Ultah", cats: ["party"], kw: "kue ultah birthday cake" },
  { cp: "1f388", name: "Balon Pesta", cats: ["party"], kw: "balon balloon party" },
  { cp: "1f381", name: "Kado Hadiah", cats: ["party"], kw: "kado hadiah gift" },
  { cp: "1f3c6", name: "Piala Juara", cats: ["party", "work"], kw: "piala juara trophy win menang" },
  { cp: "1f947", name: "Medali Emas", cats: ["party", "work"], kw: "emas gold medal juara" },
  { cp: "1f37e", name: "Champagne", cats: ["party"], kw: "champagne cheers pesta" },
  { cp: "1f942", name: "Cheers Toast", cats: ["party"], kw: "cheers toast selamat" },
  { cp: "1f386", name: "Kembang Api", cats: ["party"], kw: "kembang api fireworks celebrate" },
  { cp: "1f451", name: "Mahkota Crown", cats: ["party", "work"], kw: "mahkota crown boss king" },
  { cp: "1f3b6", name: "Musik Party", cats: ["party"], kw: "musik music lagu" },
  { cp: "2728", name: "Kilau Sparkles", cats: ["party", "trending", "love"], kw: "kilau sparkles keren magic" },
  { cp: "1f31f", name: "Bintang Bersinar", cats: ["party", "work"], kw: "bintang star keren" },

  // Work & Office
  { cp: "2615", name: "Ngopi Dulu", cats: ["work", "greetings"], kw: "kopi ngopi coffee kerja pagi" },
  { cp: "1f4bb", name: "Kerja Laptop", cats: ["work"], kw: "laptop kerja work coding" },
  { cp: "1f680", name: "Roket Gaspol", cats: ["work", "trending"], kw: "roket rocket launch gas cepat" },
  { cp: "1f4af", name: "Seratus Mantap", cats: ["work", "trending"], kw: "seratus 100 mantap sempurna" },
  { cp: "1f4aa", name: "Semangat Kuat", cats: ["work", "trending"], kw: "semangat kuat muscle strong" },
  { cp: "1f9e0", name: "Ide Brilian", cats: ["work"], kw: "otak ide brain pintar" },
  { cp: "1f4a1", name: "Lampu Ide", cats: ["work"], kw: "ide lampu idea bulb" },
  { cp: "1f4b8", name: "Cuan Terbang", cats: ["work"], kw: "uang cuan bayar money" },
  { cp: "1f4c8", name: "Grafik Naik", cats: ["work"], kw: "grafik naik profit growth chart" },
  { cp: "1f3af", name: "Target Tepat", cats: ["work"], kw: "target fokus goal bullseye" },
  { cp: "1f514", name: "Pengingat Bell", cats: ["work"], kw: "bel notifikasi pengingat bell" },
  { cp: "23f0", name: "Alarm Deadline", cats: ["work"], kw: "jam alarm deadline waktu" },
  { cp: "1f4da", name: "Dokumen Buku", cats: ["work"], kw: "buku dokumen belajar" },
];

export function queryBuiltinAnimatedMedia({ q = "", category = "trending", kind = "sticker", limit = 20 }) {
  const cleanQ = String(q || "").trim().toLowerCase();
  const enQ = expandQuery(cleanQ);
  const terms = Array.from(new Set([...cleanQ.split(/\s+/), ...enQ.split(/\s+/)])).filter(Boolean);

  let matched = [];
  if (terms.length > 0) {
    matched = BUILTIN_NOTO_ENTRIES.filter((entry) => {
      const hay = `${entry.name} ${entry.kw} ${entry.cats.join(" ")}`.toLowerCase();
      return terms.some((t) => hay.includes(t));
    });
  } else {
    matched = BUILTIN_NOTO_ENTRIES.filter((entry) => entry.cats.includes(category));
    if (matched.length < 8) {
      matched = [...matched, ...BUILTIN_NOTO_ENTRIES.filter((e) => !matched.includes(e))];
    }
  }

  return matched.slice(0, limit).map((entry) => ({
    id: `noto_${kind}_${entry.cp}`,
    name: entry.name,
    image_url: `https://fonts.gstatic.com/s/e/notoemoji/latest/${entry.cp}/${kind === "gif" ? "512.gif" : "512.webp"}`,
    preview_url:
      kind === "gif"
        ? `https://fonts.gstatic.com/s/e/notoemoji/latest/${entry.cp}/512.webp`
        : `https://fonts.gstatic.com/s/e/notoemoji/latest/${entry.cp}/emoji.svg`,
    animated: true,
    kind,
    source: "noto",
    width: 512,
    height: 512,
    category,
  }));
}

async function fetchDirect7Tv({ q = "", category = "trending", kind = "sticker", page = 1, limit = 16 }) {
  const searchTerm = q ? expandQuery(q) : CATEGORY_7TV_QUERY[category] ?? "";
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch("https://7tv.io/v3/gql", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: `query($q:String!,$p:Int,$l:Int,$f:EmoteSearchFilter){emotes(query:$q,page:$p,limit:$l,sort:{value:"popularity",order:DESCENDING},filter:$f){items{id name animated host{url files{name format width height}}}}}`,
        variables: {
          q: searchTerm,
          p: page,
          l: Math.min(36, limit + 12),
          f: { animated: true },
        },
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const json = await res.json();
    const items = Array.isArray(json?.data?.emotes?.items) ? json.data.emotes.items : [];
    const out = [];
    for (const item of items) {
      if (!item?.id || !item?.host?.url) continue;
      const name = String(item.name || "Sticker").trim();
      if (!name || UNSAFE_NAME_RE.test(name)) continue;
      const hostUrl = String(item.host.url).startsWith("//")
        ? `https:${item.host.url}`
        : String(item.host.url);
      if (!hostUrl.startsWith("https://cdn.7tv.app/")) continue;
      const files = Array.isArray(item.host.files) ? item.host.files : [];
      const webp4x = files.find((f) => f?.name === "4x.webp") || files.find((f) => f?.format === "WEBP");
      const webpPreview =
        kind === "sticker"
          ? files.find((f) => f?.name === "1x.webp") || files.find((f) => f?.name === "2x.webp") || webp4x
          : files.find((f) => f?.name === "2x.webp") || files.find((f) => f?.name === "1x.webp") || webp4x;
      const fullUrl = isSafeFallbackUrl(`${hostUrl}/${webp4x?.name || "4x.webp"}`);
      const previewUrl = isSafeFallbackUrl(`${hostUrl}/${webpPreview?.name || "2x.webp"}`) || fullUrl;
      if (!fullUrl) continue;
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

export async function fetchClientFallbackMedia({
  q = "",
  category = "trending",
  kind = "sticker",
  page = 1,
  limit = 20,
}) {
  const sevenTvItems = await fetchDirect7Tv({
    q,
    category,
    kind,
    page,
    limit: kind === "gif" ? limit : Math.ceil(limit * 0.6),
  });
  const builtinNoto =
    page === 1
      ? queryBuiltinAnimatedMedia({
          q,
          category,
          kind,
          limit: kind === "sticker" ? Math.ceil(limit * 0.6) : 10,
        })
      : [];

  const combined = [];
  const seen = new Set();
  const pushUnique = (item) => {
    if (!item?.image_url || seen.has(item.image_url)) return;
    seen.add(item.image_url);
    combined.push(item);
  };

  if (kind === "sticker") {
    const maxLen = Math.max(builtinNoto.length, sevenTvItems.length);
    for (let i = 0; i < maxLen && combined.length < limit; i++) {
      pushUnique(builtinNoto[i]);
      pushUnique(sevenTvItems[i]);
    }
  } else {
    const maxLen = Math.max(sevenTvItems.length, builtinNoto.length);
    for (let i = 0; i < maxLen && combined.length < limit; i++) {
      pushUnique(sevenTvItems[i]);
      if (i % 3 === 2) pushUnique(builtinNoto[Math.floor(i / 3)]);
    }
    for (const n of builtinNoto) {
      if (combined.length >= limit) break;
      pushUnique(n);
    }
  }

  return combined.slice(0, limit);
}
