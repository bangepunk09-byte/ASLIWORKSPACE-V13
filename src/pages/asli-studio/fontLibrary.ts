export type StudioFontSource =
  | "fontshare"
  | "open_foundry"
  | "google"
  | "system"
  | "local_device"
  | "custom";

export type StudioFontCategory = "sans" | "display" | "serif" | "script" | "mono";

export interface StudioFontEntry {
  family: string;
  source: StudioFontSource;
  sourceLabel: string;
  category: StudioFontCategory;
  note: string;
  stylesheetUrl?: string;
}

const FONTSHARE_CSS = (slug: string, weights = "400,500,600,700") =>
  `https://api.fontshare.com/v2/css?f%5B%5D=${slug}@${weights}&display=swap`;

const CDNFONTS_CSS = (slug: string) => `https://fonts.cdnfonts.com/css/${slug}`;

export const STUDIO_FONT_LIBRARY: StudioFontEntry[] = [
  // ---------------------------------------------------------------------------
  // 1. FONTSHARE (Indian Type Foundry — Free Commercial Indie Typefaces)
  // ---------------------------------------------------------------------------
  {
    family: "Clash Display",
    source: "fontshare",
    sourceLabel: "Fontshare",
    category: "display",
    note: "Geometric neo-grotesk tegas untuk headline poster & kampanye",
    stylesheetUrl: FONTSHARE_CSS("clash-display", "400,500,600,700"),
  },
  {
    family: "Satoshi",
    source: "fontshare",
    sourceLabel: "Fontshare",
    category: "sans",
    note: "Modernist sans serbaguna untuk UI, pitch deck & brand visual",
    stylesheetUrl: FONTSHARE_CSS("satoshi", "400,500,700,900"),
  },
  {
    family: "Cabinet Grotesk",
    source: "fontshare",
    sourceLabel: "Fontshare",
    category: "display",
    note: "Grotesque kontemporer berkarakter kuat untuk judul berkelas",
    stylesheetUrl: FONTSHARE_CSS("cabinet-grotesk", "400,500,700,800"),
  },
  {
    family: "General Sans",
    source: "fontshare",
    sourceLabel: "Fontshare",
    category: "sans",
    note: "Compact humanist sans yang sangat rapi untuk body & tabel",
    stylesheetUrl: FONTSHARE_CSS("general-sans", "400,500,600,700"),
  },
  {
    family: "Switzer",
    source: "fontshare",
    sourceLabel: "Fontshare",
    category: "sans",
    note: "Neo-grotesk Swiss klasik dengan proporsi tajam",
    stylesheetUrl: FONTSHARE_CSS("switzer", "400,500,600,700"),
  },
  {
    family: "Chillax",
    source: "fontshare",
    sourceLabel: "Fontshare",
    category: "display",
    note: "Rounded display santai untuk konten sosial & lifestyle",
    stylesheetUrl: FONTSHARE_CSS("chillax", "400,500,600,700"),
  },
  {
    family: "Clash Grotesk",
    source: "fontshare",
    sourceLabel: "Fontshare",
    category: "sans",
    note: "Pasangan body yang selaras dengan Clash Display",
    stylesheetUrl: FONTSHARE_CSS("clash-grotesk", "400,500,600,700"),
  },
  {
    family: "Boska",
    source: "fontshare",
    sourceLabel: "Fontshare",
    category: "serif",
    note: "Editorial serif kontras tinggi untuk tampilan luxury",
    stylesheetUrl: FONTSHARE_CSS("boska", "400,500,700"),
  },
  {
    family: "Zodiak",
    source: "fontshare",
    sourceLabel: "Fontshare",
    category: "serif",
    note: "Serif klasik dengan aksen tajam untuk majalah & artikel",
    stylesheetUrl: FONTSHARE_CSS("zodiak", "400,700"),
  },
  {
    family: "Panchang",
    source: "fontshare",
    sourceLabel: "Fontshare",
    category: "display",
    note: "Extended wide display berenergi tinggi untuk cover",
    stylesheetUrl: FONTSHARE_CSS("panchang", "500,600,700"),
  },
  {
    family: "Melodrama",
    source: "fontshare",
    sourceLabel: "Fontshare",
    category: "serif",
    note: "Display serif ekspresif untuk fashion & editorial",
    stylesheetUrl: FONTSHARE_CSS("melodrama", "400,500,700"),
  },
  {
    family: "Sentient",
    source: "fontshare",
    sourceLabel: "Fontshare",
    category: "serif",
    note: "Serif hangat untuk narasi panjang & presentasi",
    stylesheetUrl: FONTSHARE_CSS("sentient", "400,500,700"),
  },
  {
    family: "Stardom",
    source: "fontshare",
    sourceLabel: "Fontshare",
    category: "serif",
    note: "Headline serif elegan berkarakter poster",
    stylesheetUrl: FONTSHARE_CSS("stardom", "400"),
  },
  {
    family: "Erode",
    source: "fontshare",
    sourceLabel: "Fontshare",
    category: "serif",
    note: "Readable editorial serif untuk dokumen & kutipan",
    stylesheetUrl: FONTSHARE_CSS("erode", "400,600,700"),
  },
  {
    family: "Ranade",
    source: "fontshare",
    sourceLabel: "Fontshare",
    category: "sans",
    note: "Humanist geometric sans ringan & modern",
    stylesheetUrl: FONTSHARE_CSS("ranade", "400,500,700"),
  },
  {
    family: "Supreme",
    source: "fontshare",
    sourceLabel: "Fontshare",
    category: "sans",
    note: "Futura-inspired geometric sans dengan ritme bersih",
    stylesheetUrl: FONTSHARE_CSS("supreme", "400,500,700"),
  },
  {
    family: "Telma",
    source: "fontshare",
    sourceLabel: "Fontshare",
    category: "script",
    note: "Brush script modern untuk aksen tanda tangan & promo",
    stylesheetUrl: FONTSHARE_CSS("telma", "400,500,700"),
  },
  {
    family: "Array",
    source: "fontshare",
    sourceLabel: "Fontshare",
    category: "display",
    note: "Modular dot-grid display untuk tema retro-tech",
    stylesheetUrl: FONTSHARE_CSS("array", "400,700"),
  },

  // ---------------------------------------------------------------------------
  // 2. OPEN FOUNDRY & STUDIO CLASSICS (GitHub / Vercel / Modern Web Foundries)
  // ---------------------------------------------------------------------------
  {
    family: "Mona-Sans",
    source: "open_foundry",
    sourceLabel: "Open Foundry",
    category: "sans",
    note: "Variable grotesque modern dari GitHub dengan karakter kuat",
    stylesheetUrl: CDNFONTS_CSS("mona-sans"),
  },
  {
    family: "Hubot-Sans",
    source: "open_foundry",
    sourceLabel: "Open Foundry",
    category: "display",
    note: "Geometric teknis bersudut tegas dari GitHub",
    stylesheetUrl: CDNFONTS_CSS("hubot-sans"),
  },
  {
    family: "Geist",
    source: "open_foundry",
    sourceLabel: "Open Foundry",
    category: "sans",
    note: "Swiss neo-grotesque presisi tinggi untuk produk digital",
    stylesheetUrl: CDNFONTS_CSS("geist"),
  },
  {
    family: "Futura PT",
    source: "open_foundry",
    sourceLabel: "Open Foundry",
    category: "display",
    note: "Geometric Bauhaus klasik untuk branding ikonik",
    stylesheetUrl: CDNFONTS_CSS("futura-pt"),
  },
  {
    family: "Helvetica Neue",
    source: "open_foundry",
    sourceLabel: "Open Foundry",
    category: "sans",
    note: "Standar Swiss typography untuk poster & korporat",
    stylesheetUrl: CDNFONTS_CSS("helvetica-neue-55"),
  },
  {
    family: "SF Pro Display",
    source: "open_foundry",
    sourceLabel: "Open Foundry",
    category: "sans",
    note: "Clean UI display khas ekosistem Apple",
    stylesheetUrl: CDNFONTS_CSS("sf-pro-display"),
  },

  // ---------------------------------------------------------------------------
  // 3. GOOGLE FONTS CURATED
  // ---------------------------------------------------------------------------
  { family: "DM Sans", source: "google", sourceLabel: "Google Fonts", category: "sans", note: "Low-contrast geometric sans default ASLI Studio" },
  { family: "Plus Jakarta Sans", source: "google", sourceLabel: "Google Fonts", category: "sans", note: "Modern friendly Indonesian-crafted sans" },
  { family: "Montserrat", source: "google", sourceLabel: "Google Fonts", category: "sans", note: "Geometric urban sans serbaguna" },
  { family: "Poppins", source: "google", sourceLabel: "Google Fonts", category: "sans", note: "Geometric ramah dengan huruf bulat bersih" },
  { family: "Outfit", source: "google", sourceLabel: "Google Fonts", category: "sans", note: "Clean geometric brand font modern" },
  { family: "Manrope", source: "google", sourceLabel: "Google Fonts", category: "sans", note: "Semi-condensed modern sans untuk dashboard" },
  { family: "Syne", source: "google", sourceLabel: "Google Fonts", category: "display", note: "Avant-garde art-house wide display" },
  { family: "Space Grotesk", source: "google", sourceLabel: "Google Fonts", category: "display", note: "Proportional geometric tech grotesque" },
  { family: "Unbounded", source: "google", sourceLabel: "Google Fonts", category: "display", note: "Bold rounded display untuk visual standout" },
  { family: "Anton", source: "google", sourceLabel: "Google Fonts", category: "display", note: "Ultra-bold condensed poster impact" },
  { family: "Bebas Neue", source: "google", sourceLabel: "Google Fonts", category: "display", note: "Tall all-caps display populer untuk thumbnail" },
  { family: "Oswald", source: "google", sourceLabel: "Google Fonts", category: "display", note: "Condensed headline klasik untuk berita & banner" },
  { family: "Barlow Condensed", source: "google", sourceLabel: "Google Fonts", category: "display", note: "Slightly rounded condensed athletic sans" },
  { family: "Big Shoulders Display", source: "google", sourceLabel: "Google Fonts", category: "display", note: "Condensed stencil-spirit display tegas" },
  { family: "Archivo Black", source: "google", sourceLabel: "Google Fonts", category: "display", note: "Heavy grotesque display berdampak tinggi" },
  { family: "Playfair Display", source: "google", sourceLabel: "Google Fonts", category: "serif", note: "Editorial high-contrast serif klasik" },
  { family: "Cormorant Garamond", source: "google", sourceLabel: "Google Fonts", category: "serif", note: "Garalde serif elegan untuk undangan & brand mewah" },
  { family: "Bodoni Moda", source: "google", sourceLabel: "Google Fonts", category: "serif", note: "Didone serif tajam bergaya majalah mode" },
  { family: "Fraunces", source: "google", sourceLabel: "Google Fonts", category: "serif", note: "Soft-serif modern berkarakter hangat" },
  { family: "Cinzel", source: "google", sourceLabel: "Google Fonts", category: "serif", note: "Classical Roman capitals untuk sertifikat & luxury" },
  { family: "DM Serif Display", source: "google", sourceLabel: "Google Fonts", category: "serif", note: "Headline serif kontras tinggi yang rapi" },
  { family: "Instrument Serif", source: "google", sourceLabel: "Google Fonts", category: "serif", note: "Condensed editorial serif kontemporer" },
  { family: "Libre Baskerville", source: "google", sourceLabel: "Google Fonts", category: "serif", note: "Serif buku klasik yang nyaman dibaca" },
  { family: "Lora", source: "google", sourceLabel: "Google Fonts", category: "serif", note: "Calligraphic-rooted body & headline serif" },
  { family: "Dancing Script", source: "google", sourceLabel: "Google Fonts", category: "script", note: "Handwriting script ceria & mengalir" },
  { family: "Pacifico", source: "google", sourceLabel: "Google Fonts", category: "script", note: "Retro brush script tebal untuk promo" },
  { family: "Sacramento", source: "google", sourceLabel: "Google Fonts", category: "script", note: "Monoline cursive tipis bergaya tanda tangan" },
  { family: "Caveat", source: "google", sourceLabel: "Google Fonts", category: "script", note: "Tulisan tangan natural untuk catatan & highlight" },
  { family: "Space Mono", source: "google", sourceLabel: "Google Fonts", category: "mono", note: "Geometric monospace retro-editorial" },
  { family: "JetBrains Mono", source: "google", sourceLabel: "Google Fonts", category: "mono", note: "Monospace modern dengan keterbacaan kode tinggi" },

  // ---------------------------------------------------------------------------
  // 4. BUILT-IN OS / SYSTEM STACKS (Zero-network instant fonts)
  // ---------------------------------------------------------------------------
  { family: "Georgia", source: "system", sourceLabel: "Sistem", category: "serif", note: "Serif bawaan sistem yang tajam & selalu tersedia" },
  { family: "Palatino", source: "system", sourceLabel: "Sistem", category: "serif", note: "Renaissance serif klasik bawaan OS" },
  { family: "Impact", source: "system", sourceLabel: "Sistem", category: "display", note: "Heavy condensed bawaan sistem untuk meme & poster" },
  { family: "Courier New", source: "system", sourceLabel: "Sistem", category: "mono", note: "Typewriter monospace bawaan OS" },
  { family: "system-ui", source: "system", sourceLabel: "Sistem", category: "sans", note: "Font native OS perangkat pengguna" },
];

export const STUDIO_FONT_FAMILY_NAMES: string[] = STUDIO_FONT_LIBRARY.map((f) => f.family);

const FONT_ENTRY_MAP = new Map<string, StudioFontEntry>(
  STUDIO_FONT_LIBRARY.map((entry) => [entry.family.toLowerCase(), entry])
);

const LOADED_STYLESHEETS = new Set<string>();
const FAVORITE_FONTS_KEY = "aslistudio_favorite_fonts_v1";
const LOCAL_DEVICE_FONTS_CACHE_KEY = "aslistudio_local_device_fonts_v1";

export function getStudioFontEntry(family: string): StudioFontEntry | undefined {
  return FONT_ENTRY_MAP.get(String(family || "").trim().toLowerCase());
}

export function loadFavoriteFonts(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(FAVORITE_FONTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function toggleFavoriteFont(family: string): string[] {
  const clean = String(family || "").trim();
  if (!clean || typeof window === "undefined") return loadFavoriteFonts();
  const current = loadFavoriteFonts();
  const exists = current.includes(clean);
  const next = exists ? current.filter((f) => f !== clean) : [clean, ...current];
  try {
    localStorage.setItem(FAVORITE_FONTS_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent("aslistudio:fonts-changed"));
  } catch {
    // noop
  }
  return next;
}

export function getCachedLocalDeviceFonts(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(LOCAL_DEVICE_FONTS_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function isLocalFontAccessSupported(): boolean {
  return typeof window !== "undefined" && typeof (window as any).queryLocalFonts === "function";
}

export async function discoverLocalDeviceFonts(): Promise<{
  status: "granted" | "unsupported" | "denied";
  families: string[];
}> {
  if (!isLocalFontAccessSupported()) {
    return { status: "unsupported", families: getCachedLocalDeviceFonts() };
  }
  try {
    const fonts: Array<{ family?: string }> = await (window as any).queryLocalFonts();
    const seen = new Set<string>();
    const families: string[] = [];
    for (const f of fonts || []) {
      const name = String(f?.family || "").trim();
      if (!name || name.startsWith(".")) continue;
      const low = name.toLowerCase();
      if (FONT_ENTRY_MAP.has(low) || seen.has(low)) continue;
      seen.add(low);
      families.push(name);
    }
    families.sort((a, b) => a.localeCompare(b, "id"));
    try {
      localStorage.setItem(LOCAL_DEVICE_FONTS_CACHE_KEY, JSON.stringify(families));
      window.dispatchEvent(new CustomEvent("aslistudio:fonts-changed"));
    } catch {
      // noop
    }
    return { status: "granted", families };
  } catch {
    return { status: "denied", families: getCachedLocalDeviceFonts() };
  }
}

export function ensureStudioFontLoaded(family: string): void {
  if (typeof document === "undefined" || !family) return;
  const entry = getStudioFontEntry(family);
  const url = entry?.stylesheetUrl;
  if (!url || LOADED_STYLESHEETS.has(url)) return;
  const existing = document.querySelector(`link[data-studio-font-url="${url}"]`);
  if (existing) {
    LOADED_STYLESHEETS.add(url);
    return;
  }
  LOADED_STYLESHEETS.add(url);
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = url;
  link.setAttribute("data-studio-font-url", url);
  document.head.appendChild(link);
}

export function preloadFontLibraryShowcase(): void {
  if (typeof document === "undefined") return;

  // 1. Extended Google Fonts bundle
  if (!document.getElementById("aslistudio-extended-fonts-v3")) {
    const gLink = document.createElement("link");
    gLink.id = "aslistudio-extended-fonts-v3";
    gLink.rel = "stylesheet";
    gLink.href =
      "https://fonts.googleapis.com/css2?family=Alex+Brush&family=Anton&family=Archivo+Black&family=Barlow+Condensed:wght@600;700;800&family=Bebas+Neue&family=Big+Shoulders+Display:wght@700;800&family=Bodoni+Moda:ital,wght@0,500;0,700;1,500;1,700&family=Caveat:wght@600;700&family=Cinzel:wght@600;700&family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500;1,700&family=DM+Sans:ital,wght@0,400;0,500;0,600;0,700;1,400&family=DM+Serif+Display:ital@0;1&family=Dancing+Script:wght@600;700&family=Fraunces:ital,wght@0,600;0,700;1,600;1,700&family=Great+Vibes&family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@400;600;700&family=Libre+Baskerville:ital,wght@0,400;0,700;1,400&family=Lora:ital,wght@0,400;0,600;0,700;1,400;1,600&family=Manrope:wght@500;600;700;800&family=Montserrat:wght@400;500;600;700;800&family=Oswald:wght@500;600;700&family=Outfit:wght@500;600;700;800&family=Pacifico&family=Playfair+Display:ital,wght@0,500;0,700;1,500;1,700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Poppins:wght@400;500;600;700;800&family=Sacramento&family=Space+Grotesk:wght@500;600;700&family=Space+Mono:wght@400;700&family=Syne:wght@600;700;800&family=Unbounded:wght@500;700;800&display=swap";
    document.head.appendChild(gLink);
  }

  // 2. Primary Fontshare & Open Foundry showcase batch (non-Google pro fonts)
  const coreNonGoogle = [
    "Clash Display",
    "Satoshi",
    "Cabinet Grotesk",
    "General Sans",
    "Switzer",
    "Boska",
    "Panchang",
    "Mona-Sans",
    "Geist",
  ];
  for (const fam of coreNonGoogle) {
    ensureStudioFontLoaded(fam);
  }
}

export async function waitForStudioFontReady(family: string): Promise<void> {
  ensureStudioFontLoaded(family);
  if (typeof document === "undefined" || !document.fonts?.load) return;
  try {
    await Promise.race([
      document.fonts.load(`600 18px "${family}"`),
      new Promise((resolve) => setTimeout(resolve, 900)),
    ]);
  } catch {
    // ignore
  }
}
