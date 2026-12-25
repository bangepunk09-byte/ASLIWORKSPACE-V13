export const DEFAULTS = {
  light: {
    bg: "#F5F7FB",
    surface: "#FFFFFF",
    surface2: "#F0F4FA",
    sidebar: "#FFFFFF",
    text: "#20283B",
    muted: "#778198",
    border: "#E6EAF1",
    accent: "#FF5364",
    accentHover: "#F04456",
    accent2: "#6C8CFF",
    chatBubbleMine: "#0B7F52",
    chatBubbleOther: "#FFFFFF",
  },
  dark: {
    bg: "#101522",
    surface: "#171E2E",
    surface2: "#202A3D",
    sidebar: "#141B2A",
    text: "#F4F6FC",
    muted: "#A4AEC2",
    border: "#2B3549",
    accent: "#FF5364",
    accentHover: "#F04456",
    accent2: "#7C9BFF",
    chatBubbleMine: "#0B7F52",
    chatBubbleOther: "#132E25",
  },
};
const SOFT = {
  light: { red: "#FFF0F2", blue: "#DDEEFF", purple: "#EEE6FF", green: "#DFF7E8", yellow: "#FFF3C4" },
  dark: { red: "#3A2230", blue: "#1E2F4A", purple: "#2C2546", green: "#1B3A2E", yellow: "#3A3420" },
};
export const CHAT_BUBBLE_PRESETS = [
  { id: "emerald", name: "Emerald Mint", isDefault: true, mine: "#0B7F52", otherLight: "#FFFFFF", otherDark: "#132E25" },
  { id: "coral", name: "Coral Brand", mine: "#FF5364", otherLight: "#FFFFFF", otherDark: "#171E2E" },
  { id: "rose_tint", name: "Soft Rose", mine: "#FF5364", otherLight: "#FFF0F2", otherDark: "#2A1822" },
  { id: "ocean", name: "Ocean Blue", mine: "#2563EB", otherLight: "#EFF6FF", otherDark: "#172544" },
  { id: "violet", name: "Royal Violet", mine: "#7C3AED", otherLight: "#F5F3FF", otherDark: "#251B42" },
  { id: "indigo", name: "Deep Indigo", mine: "#4F46E5", otherLight: "#EEF2FF", otherDark: "#1E1B4B" },
  { id: "amber", name: "Warm Amber", mine: "#D97706", otherLight: "#FFFBEB", otherDark: "#2E2212" },
  { id: "slate", name: "Minimal Slate", mine: "#334155", otherLight: "#F1F5F9", otherDark: "#1E293B" },
];
export const TOKEN_LABELS = {
  accent: "Aksen Utama",
  accentHover: "Aksen Hover",
  accent2: "Aksen Sekunder",
  chatBubbleMine: "Chat Bubble Anda (Pesan Keluar)",
  chatBubbleOther: "Chat Bubble Masuk (Lawan Bicara)",
  bg: "Latar Utama",
  surface: "Kartu & Permukaan",
  surface2: "Permukaan Sekunder",
  sidebar: "Latar Sidebar",
  text: "Teks Utama",
  muted: "Teks Sekunder",
  border: "Garis Tepi",
};
const VAR = {
  bg: "--c-bg",
  surface: "--c-surface",
  surface2: "--c-surface2",
  sidebar: "--c-sidebar",
  text: "--c-text",
  muted: "--c-muted",
  border: "--c-border",
  accent: "--c-accent",
  accentHover: "--c-accent-hover",
  accent2: "--c-accent2",
  chatBubbleMine: "--c-chat-mine",
  chatBubbleOther: "--c-chat-other",
};

export function resolveMode(mode) {
  if (mode === "dark") return "dark";
  if (mode === "system") return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  return "light";
}

function lum(hex) {
  const raw = typeof hex === "string" ? hex.trim() : "";
  const h = (isHex(raw) ? raw : "#000000").replace("#", "");
  const n = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
  const rgb = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
export function contrast(a, b) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
export const isHex = (v) => typeof v === "string" && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim());

export function getReadableTextColor(bgHex, fallback = "#FFFFFF") {
  if (!isHex(bgHex)) return fallback;
  return lum(bgHex) > 0.42 ? "#20283B" : "#FFFFFF";
}

function parseHexRgb(hex) {
  const raw = typeof hex === "string" ? hex.trim() : "";
  const h = (isHex(raw) ? raw : "#000000").replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
}

function toRgbTriplet(val, fallbackHex) {
  const raw = typeof val === "string" ? val.trim() : "";
  if (isHex(raw)) return parseHexRgb(raw).join(" ");
  const rgbMatch = raw.match(/^rgba?\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})/i);
  if (rgbMatch) return `${rgbMatch[1]} ${rgbMatch[2]} ${rgbMatch[3]}`;
  return parseHexRgb(fallbackHex).join(" ");
}

function mixHex(hexA, hexB, ratioB) {
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  const t = Math.max(0, Math.min(1, ratioB));
  const toHex = (n) => Math.round(n).toString(16).padStart(2, "0");
  return `#${toHex(r1 + (r2 - r1) * t)}${toHex(g1 + (g2 - g1) * t)}${toHex(b1 + (b2 - b1) * t)}`;
}

export function getReadableBubbleLinkColor(bubbleBg, sourceColor, fallbackText) {
  if (!isHex(bubbleBg) || !isHex(sourceColor)) return fallbackText;
  if (contrast(bubbleBg, sourceColor) >= 4.5) return sourceColor;
  const target = lum(bubbleBg) > 0.42 ? "#0F172A" : "#FFFFFF";
  for (let step = 1; step <= 10; step += 1) {
    const candidate = mixHex(sourceColor, target, step / 10);
    if (contrast(bubbleBg, candidate) >= 4.5) return candidate;
  }
  return fallbackText;
}

export function buildTheme(wsTheme, prefs, draft) {
  const safeWsTheme = wsTheme && typeof wsTheme === "object" ? wsTheme : {};
  const safePrefs = prefs && typeof prefs === "object" ? prefs : {};
  const personal =
    draft && typeof draft === "object"
      ? draft
      : safePrefs.theme && typeof safePrefs.theme === "object"
      ? safePrefs.theme
      : {};
  const mode = resolveMode(safePrefs.theme_mode || safeWsTheme.default_mode || "light");
  const wsMode = safeWsTheme[mode] && typeof safeWsTheme[mode] === "object" ? safeWsTheme[mode] : {};
  const pMode = personal[mode] && typeof personal[mode] === "object" ? personal[mode] : {};
  const merged = { ...DEFAULTS[mode], ...wsMode, ...pMode };
  const hasExplicitMine = isHex(pMode.chatBubbleMine) || isHex(wsMode.chatBubbleMine);
  const hasExplicitOther = isHex(pMode.chatBubbleOther) || isHex(wsMode.chatBubbleOther);
  const tokens = {
    ...merged,
    chatBubbleMine: hasExplicitMine && isHex(merged.chatBubbleMine) ? merged.chatBubbleMine : DEFAULTS[mode].chatBubbleMine,
    chatBubbleOther: hasExplicitOther && isHex(merged.chatBubbleOther) ? merged.chatBubbleOther : DEFAULTS[mode].chatBubbleOther,
  };
  return {
    mode,
    tokens,
    radius: Number(personal.radius ?? safeWsTheme.radius ?? 14),
    button: personal.button || safeWsTheme.button || "pill",
  };
}

export function applyTheme(t) {
  if (!t || typeof t !== "object") return;
  const mode = t.mode === "dark" ? "dark" : "light";
  const safeTokens = { ...DEFAULTS[mode], ...(t.tokens && typeof t.tokens === "object" ? t.tokens : {}) };
  const root = document.documentElement;
  const shape = t.button || "pill";
  const baseRadius = Number.isFinite(Number(t.radius)) ? Number(t.radius) : 14;
  root.classList.toggle("dark", mode === "dark");
  root.setAttribute("data-shape", shape);
  Object.entries(VAR).forEach(([k, v]) => {
    const val = typeof safeTokens[k] === "string" && safeTokens[k].trim() ? safeTokens[k] : DEFAULTS[mode][k];
    root.style.setProperty(v, val);
    root.style.setProperty(`${v}-rgb`, toRgbTriplet(val, DEFAULTS[mode][k]));
  });
  Object.entries(SOFT[mode]).forEach(([k, v]) => {
    root.style.setProperty(`--s-${k}`, v);
    root.style.setProperty(`--s-${k}-rgb`, toRgbTriplet(v, SOFT[mode][k]));
  });

  const mineBg = isHex(safeTokens.chatBubbleMine) ? safeTokens.chatBubbleMine : DEFAULTS[mode].chatBubbleMine;
  const otherBg = isHex(safeTokens.chatBubbleOther) ? safeTokens.chatBubbleOther : DEFAULTS[mode].chatBubbleOther;
  const mineText = getReadableTextColor(mineBg, "#FFFFFF");
  const otherText = getReadableTextColor(otherBg, mode === "dark" ? "#F4F6FC" : "#20283B");
  const otherLink = getReadableBubbleLinkColor(otherBg, mineBg, otherText);
  root.style.setProperty("--c-chat-mine", mineBg);
  root.style.setProperty("--c-chat-mine-text", mineText);
  root.style.setProperty("--c-chat-mine-link", mineText);
  root.style.setProperty("--c-chat-other", otherBg);
  root.style.setProperty("--c-chat-other-text", otherText);
  root.style.setProperty("--c-chat-other-link", otherLink);

  if (shape === "pill") {
    root.style.setProperty("--radius", `${Math.max(14, baseRadius)}px`);
    root.style.setProperty("--btn-radius", "9999px");
    root.style.setProperty("--input-radius", "9999px");
    root.style.setProperty("--chip-radius", "9999px");
    root.style.setProperty("--card-radius", `${Math.max(20, baseRadius + 6)}px`);
  } else if (shape === "sharp") {
    const sharpRadius = Math.min(6, Math.max(2, Math.round(baseRadius * 0.35)));
    root.style.setProperty("--radius", `${sharpRadius}px`);
    root.style.setProperty("--btn-radius", `${sharpRadius}px`);
    root.style.setProperty("--input-radius", `${sharpRadius}px`);
    root.style.setProperty("--chip-radius", `${Math.max(2, sharpRadius - 1)}px`);
    root.style.setProperty("--card-radius", `${sharpRadius + 2}px`);
  } else {
    root.style.setProperty("--radius", `${baseRadius}px`);
    root.style.setProperty("--btn-radius", `${baseRadius}px`);
    root.style.setProperty("--input-radius", `${baseRadius}px`);
    root.style.setProperty("--chip-radius", `${Math.max(6, baseRadius - 4)}px`);
    root.style.setProperty("--card-radius", `${baseRadius + 6}px`);
  }

  const headerColor = t.tokens?.surface || (t.mode === "dark" ? "#171E2E" : "#FFFFFF");
  const themeMetaTags = document.querySelectorAll('meta[name="theme-color"]');
  themeMetaTags.forEach((tag) => tag.setAttribute("content", headerColor));
}

export const DEFAULT_THEME_TRANSITION_MODE = "circular";
export const DEFAULT_THEME_TRANSITION_DURATION = "medium";
export const DEFAULT_THEME_TRANSITION_DURATION_MS = 520;
export const THEME_TRANSITION_DURATION_MIN_MS = 150;
export const THEME_TRANSITION_DURATION_MAX_MS = 2000;

export const THEME_TRANSITION_DURATION_OPTIONS = [
  {
    id: "fast",
    label: "Cepat",
    ms: 260,
    badge: "260ms",
    description: "Responsif & instan",
  },
  {
    id: "medium",
    label: "Sedang",
    ms: 520,
    badge: "520ms",
    description: "Seimbang & mulus",
  },
  {
    id: "slow",
    label: "Lambat",
    ms: 920,
    badge: "920ms",
    description: "Sinematik & lembut",
  },
  {
    id: "custom",
    label: "Custom",
    ms: 520,
    badge: "Atur ms",
    description: "Durasi bebas (150–2000ms)",
  },
];

export const THEME_TRANSITION_OPTIONS = [
  {
    id: "circular",
    label: "Circular Reveal",
    badge: "Default",
    description: "Lingkaran menyebar halus dari titik klik tombol ke seluruh layar (ala Telegram / Linear).",
  },
  {
    id: "curtain_down",
    label: "Curtain Wipe (Atas → Bawah)",
    badge: "Tirai Lembut",
    description: "Tema baru menyapu lembut dari atas ke bawah layar dengan pinggiran gradasi halus.",
  },
  {
    id: "curtain_right",
    label: "Horizontal Sweep (Kiri → Kanan)",
    badge: "Sapuan Lateral",
    description: "Gelombang lembut mengalir melintang dari sisi kiri ke kanan layar.",
  },
  {
    id: "diagonal",
    label: "Diagonal Wave",
    badge: "Sinematik",
    description: "Tirai diagonal menyapu mulus dari sudut kiri-atas menuju kanan-bawah.",
  },
  {
    id: "crossfade",
    label: "Soft Crossfade",
    badge: "Minimalis",
    description: "Seluruh tampilan melebur serempak secara tenang tanpa efek gerak arah.",
  },
  {
    id: "blur_bloom",
    label: "Blur Bloom",
    badge: "Halus & Modern",
    description: "Peleburan lembut dengan efek focus-blur ringan dan skala mikro yang elegan.",
  },
];

export function sanitizeThemeTransitionMode(raw) {
  const val = String(raw || "").trim().toLowerCase();
  return THEME_TRANSITION_OPTIONS.some((opt) => opt.id === val) ? val : DEFAULT_THEME_TRANSITION_MODE;
}

export function sanitizeThemeTransitionDuration(raw) {
  const val = String(raw || "").trim().toLowerCase();
  return THEME_TRANSITION_DURATION_OPTIONS.some((opt) => opt.id === val)
    ? val
    : DEFAULT_THEME_TRANSITION_DURATION;
}

export function sanitizeThemeTransitionDurationMs(raw, preset = DEFAULT_THEME_TRANSITION_DURATION) {
  const safePreset = sanitizeThemeTransitionDuration(preset);
  const presetOpt = THEME_TRANSITION_DURATION_OPTIONS.find((o) => o.id === safePreset);
  const fallbackMs = presetOpt?.ms || DEFAULT_THEME_TRANSITION_DURATION_MS;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return fallbackMs;
  return Math.max(
    THEME_TRANSITION_DURATION_MIN_MS,
    Math.min(THEME_TRANSITION_DURATION_MAX_MS, Math.round(num))
  );
}

export function resolveThemeTransitionDurationMs(durationPreset, customMs) {
  const preset = sanitizeThemeTransitionDuration(durationPreset);
  if (preset === "custom") {
    return sanitizeThemeTransitionDurationMs(customMs, "medium");
  }
  const presetOpt = THEME_TRANSITION_DURATION_OPTIONS.find((o) => o.id === preset);
  return presetOpt?.ms || DEFAULT_THEME_TRANSITION_DURATION_MS;
}

let fallbackThemeTimer = null;
let activeThemeTransitionId = 0;
let lastPointerOrigin = { x: null, y: null, ts: 0 };

if (typeof window !== "undefined") {
  const captureOrigin = (e) => {
    if (typeof e?.clientX === "number" && typeof e?.clientY === "number") {
      lastPointerOrigin = { x: e.clientX, y: e.clientY, ts: Date.now() };
    }
  };
  window.addEventListener("pointerdown", captureOrigin, { capture: true, passive: true });
}

/**
 * Smooth GPU-composited Dark <-> Light theme transition engine supporting 6 modes + custom duration.
 * Default mode is "circular" expanding from the user's click point at "medium" speed (520ms).
 */
export function runThemeTransition(applyFn, options = {}) {
  if (typeof applyFn !== "function") return;
  if (typeof document === "undefined" || typeof window === "undefined") {
    applyFn();
    return;
  }

  const prefersReduced =
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;

  if (prefersReduced) {
    applyFn();
    return;
  }

  const mode = sanitizeThemeTransitionMode(options?.mode);
  const durationMs = resolveThemeTransitionDurationMs(options?.duration, options?.durationMs);
  const root = document.documentElement;
  root.style.setProperty("--theme-tx-duration", `${durationMs}ms`);

  if (typeof document.startViewTransition === "function") {
    const token = ++activeThemeTransitionId;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const hasRecentPointer =
      lastPointerOrigin.x !== null &&
      lastPointerOrigin.y !== null &&
      Date.now() - lastPointerOrigin.ts < 2200;
    const originX =
      typeof options?.x === "number"
        ? options.x
        : hasRecentPointer
        ? lastPointerOrigin.x
        : vw / 2;
    const originY =
      typeof options?.y === "number"
        ? options.y
        : hasRecentPointer
        ? lastPointerOrigin.y
        : vh / 2;
    const maxRadius = Math.hypot(Math.max(originX, vw - originX), Math.max(originY, vh - originY));

    root.style.setProperty("--theme-tx-x", `${Math.round(originX)}px`);
    root.style.setProperty("--theme-tx-y", `${Math.round(originY)}px`);
    root.style.setProperty("--theme-tx-r", `${Math.ceil(maxRadius)}px`);
    root.setAttribute("data-theme-transition", mode);
    root.classList.add("theme-vt-active");

    try {
      const vt = document.startViewTransition(() => {
        applyFn();
      });
      Promise.resolve(vt?.finished)
        .catch(() => {})
        .finally(() => {
          if (activeThemeTransitionId === token) {
            root.classList.remove("theme-vt-active");
            root.removeAttribute("data-theme-transition");
          }
        });
      return;
    } catch {
      root.classList.remove("theme-vt-active");
      root.removeAttribute("data-theme-transition");
    }
  }

  // Graceful fallback for browsers without View Transitions API
  if (fallbackThemeTimer) clearTimeout(fallbackThemeTimer);
  root.classList.add("theme-fallback-fade");
  applyFn();
  fallbackThemeTimer = setTimeout(() => {
    root.classList.remove("theme-fallback-fade");
    fallbackThemeTimer = null;
  }, durationMs + 50);
}

export function runThemeCurtainTransition(applyFn, options = {}) {
  return runThemeTransition(applyFn, options);
}

export const BG_PRESETS = {
  solid: ["#F5F7FB", "#FFF0F2", "#DDEEFF", "#EEE6FF", "#DFF7E8", "#FFF3C4", "#101522", "#1E2F4A"],
  gradient: [
    { id: "g1", name: "Blush", css: "linear-gradient(135deg,#FFF0F2 0%,#EEE6FF 50%,#DDEEFF 100%)" },
    { id: "g2", name: "Mint", css: "linear-gradient(135deg,#DFF7E8 0%,#DDEEFF 100%)" },
    { id: "g3", name: "Sunrise", css: "linear-gradient(160deg,#FFF3C4 0%,#FFE1E5 55%,#EEE6FF 100%)" },
    { id: "g4", name: "Night", css: "linear-gradient(160deg,#101522 0%,#202A3D 60%,#3A2230 100%)" },
  ],
  abstract: [
    { id: "a1", name: "Bubbles", css: "radial-gradient(circle at 15% 20%,#FFB3BC 0,transparent 28%),radial-gradient(circle at 85% 15%,#C9B6FF 0,transparent 30%),radial-gradient(circle at 70% 85%,#A9D6FF 0,transparent 32%),#F5F7FB" },
    { id: "a2", name: "Shapes", url: "/bg/abstract-1.jpg" },
    { id: "a3", name: "Dunes", url: "/bg/abstract-2.jpg" },
  ],
  nature: [
    { id: "n1", name: "Forest lake", url: "/bg/nature-1.jpg" },
    { id: "n2", name: "Misty valley", url: "/bg/nature-2.jpg" },
    { id: "n3", name: "Alpine", url: "/bg/nature-3.jpg" },
  ],
  pattern: [
    { id: "p1", name: "Dots", css: "radial-gradient(var(--c-border) 1.2px, transparent 1.2px) 0 0/18px 18px, var(--c-bg)" },
    { id: "p2", name: "Grid", css: "linear-gradient(var(--c-border) 1px,transparent 1px) 0 0/28px 28px, linear-gradient(90deg,var(--c-border) 1px,transparent 1px) 0 0/28px 28px, var(--c-bg)" },
    { id: "p3", name: "Waves", css: "repeating-radial-gradient(circle at 0 100%, transparent 0 22px, var(--s-red) 22px 24px), var(--c-bg)" },
  ],
};
export const DEFAULT_BG = { type: "pattern", value: "p1", position: "center", brightness: 100, blur: 0, overlay: 0, tint: "#FFFFFF" };

export function bgLayer(bg, imgUrl, mode) {
  const b = { ...DEFAULT_BG, ...(bg || {}) };
  let background = "var(--c-bg)";
  if (b.type === "solid") background = b.value;
  else if (b.type === "image" && imgUrl) background = `url(${imgUrl}) ${b.position}/cover no-repeat`;
  else {
    const resolvedVal =
      mode === "dark" && b.type === "gradient" && b.value === "g1" ? "g4" : b.value;
    const p = (BG_PRESETS[b.type] || []).find((x) => x.id === resolvedVal);
    if (p) background = p.url ? `url(${p.url}) ${b.position}/cover no-repeat` : p.css;
  }
  return {
    base: { background, filter: `brightness(${b.brightness}%) blur(${b.blur}px)`, transform: b.blur ? "scale(1.05)" : undefined },
    overlay: { background: b.tint, opacity: b.overlay / 100 },
  };
}
