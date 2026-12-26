import { uid, type Artboard, type FillStyle, type GraphicNode } from "./studioTypes";

export type UiUxCategory =
  | "Biometrik & e-KYC"
  | "Ticketing & Booking"
  | "Notifikasi & Status"
  | "Button & Pill"
  | "Widget & App UI";

export type UiUxComplexity = "Simple" | "Medium" | "Advance";

export const UI_UX_CATEGORIES: Array<"Semua" | UiUxCategory> = [
  "Semua",
  "Biometrik & e-KYC",
  "Ticketing & Booking",
  "Notifikasi & Status",
  "Button & Pill",
  "Widget & App UI",
];

export const UI_UX_COMPLEXITY_FILTERS: Array<"Semua" | UiUxComplexity> = [
  "Semua",
  "Simple",
  "Medium",
  "Advance",
];

export interface UiUxLayerSpec {
  kind: "rect" | "circle" | "text" | "line" | "image";
  name: string;
  dx: number;
  dy: number;
  width: number;
  height: number;
  fill?: string | FillStyle;
  strokeColor?: string;
  strokeWidth?: number;
  strokeStyle?: "solid" | "dashed" | "dotted";
  cornerRadius?: number;
  opacity?: number;
  rotation?: number;
  shadowEnabled?: boolean;
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  // Text
  text?: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
  fontStyle?: "normal" | "italic";
  textAlign?: "left" | "center" | "right";
  lineHeight?: number;
  letterSpacing?: number;
  textTransform?: "none" | "uppercase" | "lowercase" | "capitalize";
  // Image (embedded SVG data URI)
  src?: string;
  imageFit?: "cover" | "contain";
}

export interface UiUxTemplate {
  id: string;
  name: string;
  category: UiUxCategory;
  level: UiUxComplexity;
  description: string;
  tags: string[];
  previewBg: string;
  boxWidth: number;
  boxHeight: number;
  layers: UiUxLayerSpec[];
}

// ======================================================
// CRISP VECTOR DATA-URI HELPERS (Zero External Hotlinks)
// ======================================================
function svgUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

export const UI_SVG_PORTRAIT_SELFIE = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="240" height="300" viewBox="0 0 240 300">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#9BE3F0"/>
      <stop offset="100%" stop-color="#76D2E6"/>
    </linearGradient>
    <linearGradient id="skin" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#F8D5BD"/>
      <stop offset="100%" stop-color="#E7B799"/>
    </linearGradient>
  </defs>
  <rect width="240" height="300" rx="22" fill="url(#bg)"/>
  <path d="M52 205 C52 108 74 52 120 52 C166 52 188 108 188 205 L194 300 L46 300 Z" fill="#1E1B1A"/>
  <path d="M62 300 C66 246 92 224 120 224 C148 224 174 246 178 300 Z" fill="#F1F5F9"/>
  <rect x="103" y="196" width="34" height="40" rx="14" fill="#E3B193"/>
  <ellipse cx="120" cy="144" rx="46" ry="56" fill="url(#skin)"/>
  <path d="M74 134 C82 96 106 78 134 86 C152 91 162 108 166 132 C156 106 136 96 116 98 C96 100 84 114 74 134 Z" fill="#1E1B1A"/>
  <circle cx="102" cy="142" r="4.5" fill="#1E1B1A"/>
  <circle cx="138" cy="142" r="4.5" fill="#1E1B1A"/>
  <path d="M94 132 Q102 128 110 132" stroke="#2D2522" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  <path d="M130 132 Q138 128 146 132" stroke="#2D2522" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  <path d="M107 167 Q120 177 133 167" stroke="#C56E5E" stroke-width="3.2" fill="none" stroke-linecap="round"/>
</svg>
`);

export const UI_SVG_FACE_MESH = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300">
  <circle cx="150" cy="150" r="132" fill="none" stroke="#FFFFFF" stroke-width="4" opacity="0.95"/>
  <circle cx="150" cy="150" r="118" fill="none" stroke="#FFFFFF" stroke-width="1.5" stroke-dasharray="6 6" opacity="0.55"/>
  <g stroke="#FFFFFF" stroke-width="1.2" opacity="0.72" fill="none">
    <polygon points="150,58 100,96 86,154 108,214 150,242 192,214 214,154 200,96"/>
    <polyline points="100,96 150,118 200,96"/>
    <polyline points="86,154 124,142 150,118 176,142 214,154"/>
    <polyline points="124,142 150,168 176,142"/>
    <polyline points="86,154 118,186 150,168 182,186 214,154"/>
    <polyline points="108,214 150,198 192,214"/>
    <line x1="150" y1="58" x2="150" y2="242"/>
    <line x1="118" y1="186" x2="150" y2="242"/>
    <line x1="182" y1="186" x2="150" y2="242"/>
  </g>
  <g fill="#FFFFFF">
    <circle cx="150" cy="58" r="3.5"/><circle cx="100" cy="96" r="3.5"/><circle cx="200" cy="96" r="3.5"/>
    <circle cx="86" cy="154" r="3.5"/><circle cx="214" cy="154" r="3.5"/><circle cx="124" cy="142" r="3.5"/>
    <circle cx="176" cy="142" r="3.5"/><circle cx="150" cy="118" r="3.5"/><circle cx="150" cy="168" r="4"/>
    <circle cx="118" cy="186" r="3.5"/><circle cx="182" cy="186" r="3.5"/><circle cx="150" cy="198" r="3.5"/>
    <circle cx="108" cy="214" r="3.5"/><circle cx="192" cy="214" r="3.5"/><circle cx="150" cy="242" r="3.5"/>
  </g>
</svg>
`);

export const UI_SVG_FACE_HEX_SCAN = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="260" height="260" viewBox="0 0 260 260">
  <g stroke="#94A3B8" stroke-width="2.5" fill="none" stroke-linecap="round">
    <path d="M22 52 L22 28 Q22 22 28 22 L52 22"/>
    <path d="M208 22 L232 22 Q238 22 238 28 L238 52"/>
    <path d="M22 208 L22 232 Q22 238 28 238 L52 238"/>
    <path d="M208 238 L232 238 Q238 238 238 232 L238 208"/>
  </g>
  <polygon points="130,36 210,82 210,178 130,224 50,178 50,82" fill="none" stroke="#CBD5E1" stroke-width="2"/>
  <circle cx="130" cy="112" r="34" fill="none" stroke="#94A3B8" stroke-width="2.2"/>
  <path d="M76 192 C86 164 106 154 130 154 C154 154 174 164 184 192" fill="none" stroke="#94A3B8" stroke-width="2.2"/>
  <defs>
    <linearGradient id="beam" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#F97316" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#F97316" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <path d="M30 136 Q130 112 230 136 L230 154 Q130 130 30 154 Z" fill="url(#beam)"/>
  <path d="M30 136 Q130 112 230 136" fill="none" stroke="#F97316" stroke-width="2.5"/>
</svg>
`);

export const UI_SVG_BARCODE = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="360" height="72" viewBox="0 0 360 72">
  <g fill="#0F172A">
    <rect x="8" y="4" width="4" height="64"/><rect x="16" y="4" width="2" height="64"/><rect x="22" y="4" width="6" height="64"/>
    <rect x="33" y="4" width="3" height="64"/><rect x="40" y="4" width="2" height="64"/><rect x="47" y="4" width="7" height="64"/>
    <rect x="59" y="4" width="2" height="64"/><rect x="66" y="4" width="4" height="64"/><rect x="75" y="4" width="5" height="64"/>
    <rect x="84" y="4" width="2" height="64"/><rect x="91" y="4" width="6" height="64"/><rect x="102" y="4" width="3" height="64"/>
    <rect x="109" y="4" width="2" height="64"/><rect x="116" y="4" width="7" height="64"/><rect x="128" y="4" width="3" height="64"/>
    <rect x="136" y="4" width="5" height="64"/><rect x="145" y="4" width="2" height="64"/><rect x="152" y="4" width="4" height="64"/>
    <rect x="161" y="4" width="7" height="64"/><rect x="172" y="4" width="2" height="64"/><rect x="179" y="4" width="5" height="64"/>
    <rect x="189" y="4" width="3" height="64"/><rect x="197" y="4" width="2" height="64"/><rect x="204" y="4" width="6" height="64"/>
    <rect x="215" y="4" width="4" height="64"/><rect x="223" y="4" width="2" height="64"/><rect x="230" y="4" width="7" height="64"/>
    <rect x="242" y="4" width="3" height="64"/><rect x="250" y="4" width="5" height="64"/><rect x="259" y="4" width="2" height="64"/>
    <rect x="266" y="4" width="6" height="64"/><rect x="277" y="4" width="3" height="64"/><rect x="285" y="4" width="2" height="64"/>
    <rect x="292" y="4" width="7" height="64"/><rect x="304" y="4" width="4" height="64"/><rect x="313" y="4" width="2" height="64"/>
    <rect x="320" y="4" width="6" height="64"/><rect x="331" y="4" width="3" height="64"/><rect x="339" y="4" width="5" height="64"/>
    <rect x="348" y="4" width="4" height="64"/>
  </g>
</svg>
`);

export function createQrSvgUri(fg = "#0F172A", bg = "#FFFFFF"): string {
  return svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
  <rect width="120" height="120" rx="8" fill="${bg}"/>
  <g fill="${fg}">
    <rect x="10" y="10" width="30" height="30" rx="3"/><rect x="15" y="15" width="20" height="20" fill="${bg}"/><rect x="19" y="19" width="12" height="12"/>
    <rect x="80" y="10" width="30" height="30" rx="3"/><rect x="85" y="15" width="20" height="20" fill="${bg}"/><rect x="89" y="19" width="12" height="12"/>
    <rect x="10" y="80" width="30" height="30" rx="3"/><rect x="15" y="85" width="20" height="20" fill="${bg}"/><rect x="19" y="89" width="12" height="12"/>
    <rect x="48" y="12" width="8" height="8"/><rect x="62" y="12" width="10" height="8"/><rect x="48" y="26" width="14" height="8"/><rect x="66" y="26" width="8" height="14"/>
    <rect x="12" y="48" width="10" height="8"/><rect x="28" y="48" width="14" height="8"/><rect x="48" y="46" width="10" height="16"/><rect x="64" y="48" width="12" height="10"/>
    <rect x="84" y="48" width="10" height="12"/><rect x="100" y="48" width="10" height="10"/><rect x="12" y="64" width="18" height="8"/><rect x="36" y="64" width="10" height="10"/>
    <rect x="52" y="68" width="16" height="8"/><rect x="74" y="64" width="10" height="16"/><rect x="92" y="66" width="18" height="8"/>
    <rect x="48" y="84" width="10" height="10"/><rect x="64" y="84" width="12" height="8"/><rect x="82" y="86" width="12" height="10"/><rect x="98" y="82" width="12" height="14"/>
    <rect x="48" y="100" width="18" height="10"/><rect x="72" y="98" width="10" height="12"/><rect x="88" y="102" width="22" height="8"/>
  </g>
</svg>
`);
}

export const UI_SVG_QR_DARK = createQrSvgUri("#0F172A", "#FFFFFF");
export const UI_SVG_QR_LIGHT = createQrSvgUri("#FFFFFF", "#0F172A");

const UI_SVG_VENUE_THUMB = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="140" height="140" viewBox="0 0 140 140">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#38BDF8"/><stop offset="100%" stop-color="#1D4ED8"/>
    </linearGradient>
  </defs>
  <rect width="140" height="140" rx="18" fill="url(#sky)"/>
  <circle cx="105" cy="34" r="14" fill="#FEF08A"/>
  <rect x="18" y="54" width="44" height="86" rx="6" fill="#0F172A"/>
  <rect x="56" y="38" width="66" height="102" rx="6" fill="#1E293B"/>
  <g fill="#E2E8F0" opacity="0.6">
    <rect x="26" y="66" width="28" height="6" rx="2"/><rect x="26" y="80" width="28" height="6" rx="2"/><rect x="26" y="94" width="28" height="6" rx="2"/>
    <rect x="68" y="52" width="42" height="7" rx="2"/><rect x="68" y="68" width="42" height="7" rx="2"/><rect x="68" y="84" width="42" height="7" rx="2"/><rect x="68" y="100" width="42" height="7" rx="2"/>
  </g>
</svg>
`);

const UI_SVG_FINGERPRINT = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 24 24" fill="none" stroke="#FF5364" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
  <path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"/>
  <path d="M14 13.12c0 2.38 0 6.38-1 8.88"/>
  <path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"/>
  <path d="M2 12a10 10 0 0 1 18-6"/>
  <path d="M2 16h.01"/>
  <path d="M21.8 16c.2-2 .131-5.354 0-6"/>
  <path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2"/>
  <path d="M8.65 22c.21-.66.45-1.32.57-2"/>
  <path d="M9 6.8a6 6 0 0 1 9 5.2v2"/>
</svg>
`);

function createScallopedSealSvg(bg: string, tick = "#FFFFFF"): string {
  return svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <path fill="${bg}" d="M48 6l7.5 6.8 10.1-1.3 4.2 9.3 9.7 3.1.2 10.2 7.8 6.5-3.6 9.5 4.6 9.1-6.9 7.4 1 10.2-9.5 3.8-3.3 9.6-10.2.3L48 90l-7.5-6.8-10.1 1.3-4.2-9.3-9.7-3.1-.2-10.2-7.8-6.5 3.6-9.5-4.6-9.1 6.9-7.4-1-10.2 9.5-3.8 3.3-9.6 10.2-.3z"/>
  <path d="M33 49l10 10 21-22" fill="none" stroke="${tick}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
`);
}

export const UI_SVG_SEAL_BLUE = createScallopedSealSvg("#2563EB");
export const UI_SVG_SEAL_GREEN = createScallopedSealSvg("#10B981");
export const UI_SVG_SEAL_GOLD = createScallopedSealSvg("#D97706");

export const UI_SVG_SHIELD_CHECK = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <path fill="#059669" d="M48 8L16 20v25c0 21 13.7 38.6 32 43 18.3-4.4 32-22 32-43V20L48 8z"/>
  <path fill="#10B981" d="M48 15L23 24.5V45c0 16.8 10.7 31 25 35V15z"/>
  <path d="M34 49l9.5 9.5L63 39" fill="none" stroke="#FFFFFF" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
`);

export const UI_SVG_SIGNATURE = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="260" height="72" viewBox="0 0 260 72">
  <path d="M18 52 C32 14, 48 10, 44 36 C41 56, 62 18, 72 30 C78 38, 66 56, 86 44 C102 34, 114 24, 118 38 C122 52, 134 28, 146 38 C156 46, 174 18, 182 32 C188 42, 176 54, 198 40 C216 28, 228 34, 242 30" fill="none" stroke="#0F172A" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M24 58 Q128 46 236 56" fill="none" stroke="#2563EB" stroke-width="1.8" stroke-linecap="round" opacity="0.65"/>
</svg>
`);

export const UI_SVG_PORTRAIT_KTP = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="240" height="300" viewBox="0 0 240 300">
  <defs>
    <linearGradient id="kbg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#2563EB"/>
      <stop offset="100%" stop-color="#1D4ED8"/>
    </linearGradient>
    <linearGradient id="kskin" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#F6D0B6"/>
      <stop offset="100%" stop-color="#E4B191"/>
    </linearGradient>
  </defs>
  <rect width="240" height="300" rx="22" fill="url(#kbg)"/>
  <path d="M52 205 C52 108 74 52 120 52 C166 52 188 108 188 205 L194 300 L46 300 Z" fill="#1E1B1A"/>
  <path d="M62 300 C66 246 92 224 120 224 C148 224 174 246 178 300 Z" fill="#FFFFFF"/>
  <rect x="103" y="196" width="34" height="40" rx="14" fill="#E0AE8E"/>
  <ellipse cx="120" cy="144" rx="46" ry="56" fill="url(#kskin)"/>
  <path d="M74 134 C82 96 106 78 134 86 C152 91 162 108 166 132 C156 106 136 96 116 98 C96 100 84 114 74 134 Z" fill="#1E1B1A"/>
  <circle cx="102" cy="142" r="4.5" fill="#1E1B1A"/>
  <circle cx="138" cy="142" r="4.5" fill="#1E1B1A"/>
  <path d="M94 132 Q102 128 110 132" stroke="#2D2522" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  <path d="M130 132 Q138 128 146 132" stroke="#2D2522" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  <path d="M108 168 Q120 174 132 168" stroke="#BE6A5B" stroke-width="3" fill="none" stroke-linecap="round"/>
</svg>
`);

export const UI_SVG_EMETERAI = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
  <rect x="4" y="4" width="112" height="112" rx="14" fill="#EFF6FF" stroke="#1D4ED8" stroke-width="2.5"/>
  <rect x="12" y="12" width="96" height="96" rx="10" fill="none" stroke="#93C5FD" stroke-width="1.5" stroke-dasharray="4 3"/>
  <circle cx="60" cy="40" r="16" fill="#1D4ED8" opacity="0.14"/>
  <path d="M60 28 L69 40 L60 52 L51 40 Z" fill="#1D4ED8"/>
  <text x="60" y="74" font-family="Plus Jakarta Sans, sans-serif" font-size="13" font-weight="800" fill="#1E3A8A" text-anchor="middle">SEPULUH RIBU</text>
  <text x="60" y="92" font-family="JetBrains Mono, monospace" font-size="15" font-weight="800" fill="#1D4ED8" text-anchor="middle">Rp 10.000</text>
</svg>
`);

// ======================================================
// HELPER BUILDERS FOR CLEAN, CONSISTENT UI COMPONENTS
// ======================================================
function vy(boxTop: number, boxH: number, fontSize: number, lineHeight = 1.2): number {
  return Math.round(boxTop + (boxH - fontSize * lineHeight) / 2);
}

function makeStatusBadgeLayers(
  x: number,
  y: number,
  w: number,
  h: number,
  bg: string,
  border: string,
  dotColor: string,
  label: string,
  textColor: string,
  symbol = "●"
): UiUxLayerSpec[] {
  return [
    {
      kind: "rect",
      name: `Pill ${label}`,
      dx: x,
      dy: y,
      width: w,
      height: h,
      fill: bg,
      strokeColor: border,
      strokeWidth: 1.5,
      cornerRadius: Math.round(h / 2),
    },
    {
      kind: "text",
      name: `Icon ${label}`,
      dx: x + 12,
      dy: vy(y, h, 14, 1.15),
      width: 20,
      height: 18,
      text: symbol,
      fontFamily: "DM Sans",
      fontSize: 14,
      fontWeight: 700,
      fill: dotColor,
      textAlign: "center",
      lineHeight: 1.15,
    },
    {
      kind: "text",
      name: `Label ${label}`,
      dx: x + 34,
      dy: vy(y, h, 14, 1.2),
      width: w - 46,
      height: 18,
      text: label,
      fontFamily: "DM Sans",
      fontSize: 14,
      fontWeight: 600,
      fill: textColor,
      textAlign: "left",
      lineHeight: 1.2,
    },
  ];
}

function buildSeatMapLayers(): UiUxLayerSpec[] {
  const layers: UiUxLayerSpec[] = [
    {
      kind: "rect",
      name: "Seat Map Card",
      dx: 0,
      dy: 0,
      width: 680,
      height: 440,
      fill: "#FFFFFF",
      strokeColor: "#E2E8F0",
      strokeWidth: 1.5,
      cornerRadius: 24,
      shadowEnabled: true,
      shadowColor: "rgba(15,23,42,0.10)",
      shadowBlur: 24,
      shadowOffsetY: 10,
    },
    {
      kind: "text",
      name: "Header Time",
      dx: 28,
      dy: 22,
      width: 260,
      height: 24,
      text: "19:45 · Studio Hall A",
      fontFamily: "Plus Jakarta Sans",
      fontSize: 17,
      fontWeight: 700,
      fill: "#0F172A",
    },
    {
      kind: "text",
      name: "Header Sub",
      dx: 28,
      dy: 46,
      width: 220,
      height: 18,
      text: "Pilih kursi favorit Anda",
      fontFamily: "DM Sans",
      fontSize: 12,
      fontWeight: 500,
      fill: "#64748B",
    },
    {
      kind: "text",
      name: "Date Right",
      dx: 430,
      dy: 24,
      width: 220,
      height: 22,
      text: "Sabtu, 23 Okt 2026",
      fontFamily: "Plus Jakarta Sans",
      fontSize: 14,
      fontWeight: 600,
      fill: "#0F172A",
      textAlign: "right",
    },
  ];

  // Date selector pills
  const days = [
    { d: "21", w: "Kam", active: false },
    { d: "22", w: "Jum", active: false },
    { d: "23", w: "Sab", active: true },
    { d: "24", w: "Min", active: false },
    { d: "25", w: "Sen", active: false },
    { d: "26", w: "Sel", active: false },
  ];
  days.forEach((item, i) => {
    const px = 28 + i * 68;
    layers.push({
      kind: "rect",
      name: `Date ${item.d}`,
      dx: px,
      dy: 76,
      width: 56,
      height: 54,
      fill: item.active ? "#38BDF8" : "#F8FAFC",
      strokeColor: item.active ? "#0284C7" : "#E2E8F0",
      strokeWidth: 1,
      cornerRadius: 12,
    });
    layers.push({
      kind: "text",
      name: `Day Num ${item.d}`,
      dx: px,
      dy: 84,
      width: 56,
      height: 22,
      text: item.d,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 16,
      fontWeight: 700,
      fill: item.active ? "#FFFFFF" : "#0F172A",
      textAlign: "center",
    });
    layers.push({
      kind: "text",
      name: `Day Label ${item.d}`,
      dx: px,
      dy: 108,
      width: 56,
      height: 16,
      text: item.w,
      fontFamily: "DM Sans",
      fontSize: 11,
      fontWeight: 500,
      fill: item.active ? "#E0F2FE" : "#64748B",
      textAlign: "center",
    });
  });

  // Curved screen bar
  layers.push({
    kind: "rect",
    name: "Screen Bar",
    dx: 92,
    dy: 148,
    width: 316,
    height: 12,
    fill: "#E2E8F0",
    cornerRadius: 6,
  });
  layers.push({
    kind: "text",
    name: "Screen Label",
    dx: 92,
    dy: 162,
    width: 316,
    height: 16,
    text: "LAYAR UTAMA / STAGE",
    fontFamily: "DM Sans",
    fontSize: 10,
    fontWeight: 700,
    letterSpacing: 2,
    fill: "#94A3B8",
    textAlign: "center",
  });

  // Seat grid (5 rows x 10 cols with aisle)
  const seatPattern = [
    ["a", "a", "a", "b", "b", "r", "r", "a", "a", "a"],
    ["a", "a", "r", "b", "b", "r", "a", "a", "a", "a"],
    ["a", "b", "b", "r", "r", "b", "b", "r", "a", "a"],
    ["a", "b", "b", "b", "r", "b", "b", "b", "a", "a"],
    ["v", "v", "b", "s", "s", "b", "v", "v", "a", "a"],
  ];
  const seatColorMap: Record<string, string> = {
    a: "#E2E8F0", // Available
    r: "#334155", // Reserved
    b: "#38BDF8", // Buyout / Blue
    s: "#EF4444", // Selected Coral-Red
    v: "#F59E0B", // VIP Gold
  };
  seatPattern.forEach((row, rIdx) => {
    layers.push({
      kind: "text",
      name: `Row R${rIdx + 1}`,
      dx: 28,
      dy: 192 + rIdx * 34,
      width: 24,
      height: 20,
      text: rIdx === 4 ? "VIP" : `R${rIdx + 1}`,
      fontFamily: "JetBrains Mono",
      fontSize: 10,
      fontWeight: 700,
      fill: "#94A3B8",
    });
    row.forEach((code, cIdx) => {
      const aisle = cIdx >= 5 ? 24 : 0;
      layers.push({
        kind: "rect",
        name: `Seat R${rIdx + 1}-${cIdx + 1}`,
        dx: 62 + cIdx * 34 + aisle,
        dy: 188 + rIdx * 34,
        width: 26,
        height: 22,
        fill: seatColorMap[code] || "#E2E8F0",
        cornerRadius: 6,
      });
    });
  });

  // Right Event Summary Sidebar
  layers.push({
    kind: "rect",
    name: "Checkout Panel",
    dx: 452,
    dy: 76,
    width: 204,
    height: 336,
    fill: "#F8FAFC",
    strokeColor: "#E2E8F0",
    strokeWidth: 1,
    cornerRadius: 18,
  });
  layers.push({
    kind: "rect",
    name: "Event Cover",
    dx: 466,
    dy: 90,
    width: 176,
    height: 92,
    fill: { type: "linear", color: "#0F172A", gradientFrom: "#0F172A", gradientTo: "#1E3A8A", gradientAngle: 135 },
    cornerRadius: 12,
  });
  layers.push({
    kind: "text",
    name: "Event Tag",
    dx: 478,
    dy: 104,
    width: 152,
    height: 18,
    text: "LIVE PREMIERE · 122 MIN",
    fontFamily: "DM Sans",
    fontSize: 10,
    fontWeight: 700,
    fill: "#38BDF8",
  });
  layers.push({
    kind: "text",
    name: "Event Name",
    dx: 478,
    dy: 128,
    width: 152,
    height: 44,
    text: "Grand Summit\nVIP Keynote",
    fontFamily: "Plus Jakarta Sans",
    fontSize: 16,
    fontWeight: 800,
    fill: "#FFFFFF",
    lineHeight: 1.18,
  });
  layers.push({
    kind: "text",
    name: "Seats Picked Label",
    dx: 468,
    dy: 198,
    width: 172,
    height: 16,
    text: "Kursi Dipilih",
    fontFamily: "DM Sans",
    fontSize: 11,
    fontWeight: 600,
    fill: "#64748B",
  });
  layers.push({
    kind: "text",
    name: "Seats Picked Value",
    dx: 468,
    dy: 218,
    width: 172,
    height: 22,
    text: "VIP · R5-S4, R5-S5",
    fontFamily: "Plus Jakarta Sans",
    fontSize: 14,
    fontWeight: 700,
    fill: "#0F172A",
  });
  layers.push({
    kind: "line",
    name: "Checkout Divider",
    dx: 468,
    dy: 258,
    width: 172,
    height: 2,
    strokeColor: "#CBD5E1",
    strokeWidth: 1,
    strokeStyle: "dashed",
  });
  layers.push({
    kind: "text",
    name: "Total Label",
    dx: 468,
    dy: 274,
    width: 172,
    height: 16,
    text: "Total Pembayaran",
    fontFamily: "DM Sans",
    fontSize: 11,
    fontWeight: 600,
    fill: "#64748B",
  });
  layers.push({
    kind: "text",
    name: "Total Amount",
    dx: 468,
    dy: 294,
    width: 172,
    height: 28,
    text: "Rp 360.000",
    fontFamily: "Plus Jakarta Sans",
    fontSize: 22,
    fontWeight: 800,
    fill: "#0F172A",
  });
  layers.push({
    kind: "rect",
    name: "Checkout CTA",
    dx: 466,
    dy: 344,
    width: 176,
    height: 48,
    fill: "#EF4444",
    cornerRadius: 12,
  });
  layers.push({
    kind: "text",
    name: "Checkout CTA Text",
    dx: 466,
    dy: 358,
    width: 176,
    height: 22,
    text: "Checkout Sekarang",
    fontFamily: "Plus Jakarta Sans",
    fontSize: 13,
    fontWeight: 700,
    fill: "#FFFFFF",
    textAlign: "center",
  });

  // Legend row bottom left
  const legends = [
    { color: "#E2E8F0", label: "Tersedia", x: 28 },
    { color: "#334155", label: "Terisi", x: 120 },
    { color: "#38BDF8", label: "Dibooking", x: 200 },
    { color: "#EF4444", label: "Dipilih", x: 300 },
    { color: "#F59E0B", label: "VIP", x: 382 },
  ];
  legends.forEach((lg) => {
    layers.push({
      kind: "rect",
      name: `Legend ${lg.label}`,
      dx: lg.x,
      dy: 392,
      width: 14,
      height: 14,
      fill: lg.color,
      cornerRadius: 4,
    });
    layers.push({
      kind: "text",
      name: `Legend Label ${lg.label}`,
      dx: lg.x + 20,
      dy: 391,
      width: 72,
      height: 16,
      text: lg.label,
      fontFamily: "DM Sans",
      fontSize: 11,
      fontWeight: 600,
      fill: "#475569",
    });
  });

  return layers;
}

// ======================================================
// FULL CATALOG OF 54 UI/UX TEMPLATES (SIMPLE -> ADVANCE)
// ======================================================
export const UI_UX_TEMPLATES: UiUxTemplate[] = [
  // ====================================================
  // 1. BIOMETRIK & e-KYC (25 TEMPLATES)
  // ====================================================
  {
    id: "ui_bio_verify_plus",
    name: "Dukcapil Biometric Verification",
    category: "Biometrik & e-KYC",
    level: "Advance",
    description: "Hasil verifikasi biometrik Dukcapil lengkap: NIK, nama, TTL, alamat termasking, skor selfie & nama ibu kandung.",
    tags: ["biometrik", "biometric", "verification", "kyc", "ekyc", "dukcapil", "nik", "ktp", "selfie", "match", "masking"],
    previewBg: "#94A3B8",
    boxWidth: 680,
    boxHeight: 404,
    layers: [
      { kind: "rect", name: "Card Frame", dx: 0, dy: 0, width: 680, height: 404, fill: "#FFFFFF", cornerRadius: 22, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.12)", shadowBlur: 24, shadowOffsetY: 10 },
      { kind: "text", name: "Title", dx: 24, dy: 24, width: 390, height: 26, text: "Dukcapil Biometric Verification", fontFamily: "Plus Jakarta Sans", fontSize: 19, fontWeight: 700, fill: "#0F172A", lineHeight: 1.2 },
      { kind: "rect", name: "Status Badge", dx: 528, dy: 22, width: 128, height: 28, fill: "#ECFDF5", strokeColor: "#A7F3D0", strokeWidth: 1, cornerRadius: 14 },
      { kind: "text", name: "Status Txt", dx: 528, dy: vy(22, 28, 11, 1.15), width: 128, height: 16, text: "✓  VERIFIED", fontFamily: "JetBrains Mono", fontSize: 11, fontWeight: 700, fill: "#059669", textAlign: "center", lineHeight: 1.15 },
      { kind: "text", name: "Col Selfie", dx: 24, dy: 64, width: 124, height: 16, text: "Selfie Photo", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#94A3B8" },
      { kind: "text", name: "Col Data", dx: 172, dy: 64, width: 180, height: 16, text: "Data Input", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#94A3B8" },
      { kind: "text", name: "Col Result", dx: 496, dy: 64, width: 160, height: 16, text: "Verification Result", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#94A3B8", textAlign: "right" },
      { kind: "image", name: "Selfie Portrait", dx: 24, dy: 90, width: 124, height: 162, src: UI_SVG_PORTRAIT_SELFIE, imageFit: "cover", cornerRadius: 16 },
      { kind: "line", name: "D0", dx: 172, dy: 88, width: 484, height: 1, strokeColor: "#E2E8F0", strokeWidth: 1 },
      { kind: "text", name: "NIK Lbl", dx: 172, dy: 100, width: 120, height: 18, text: "NIK / ID", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#475569" },
      { kind: "text", name: "NIK Val", dx: 300, dy: 100, width: 220, height: 18, text: "3174092007920004", fontFamily: "JetBrains Mono", fontSize: 12, fontWeight: 600, fill: "#0F172A" },
      { kind: "circle", name: "C0", dx: 634, dy: 98, width: 22, height: 22, fill: "#10B981" },
      { kind: "text", name: "T0", dx: 634, dy: vy(98, 22, 12, 1.1), width: 22, height: 16, text: "✓", fontFamily: "DM Sans", fontSize: 12, fontWeight: 800, fill: "#FFFFFF", textAlign: "center", lineHeight: 1.1 },
      { kind: "line", name: "D1", dx: 172, dy: 130, width: 484, height: 1, strokeColor: "#F1F5F9", strokeWidth: 1 },
      { kind: "text", name: "Name Lbl", dx: 172, dy: 142, width: 120, height: 18, text: "Full Name", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#475569" },
      { kind: "text", name: "Name Val", dx: 300, dy: 142, width: 220, height: 18, text: "Amalia Putri", fontFamily: "DM Sans", fontSize: 13, fontWeight: 600, fill: "#0F172A" },
      { kind: "circle", name: "C1", dx: 634, dy: 140, width: 22, height: 22, fill: "#10B981" },
      { kind: "text", name: "T1", dx: 634, dy: vy(140, 22, 12, 1.1), width: 22, height: 16, text: "✓", fontFamily: "DM Sans", fontSize: 12, fontWeight: 800, fill: "#FFFFFF", textAlign: "center", lineHeight: 1.1 },
      { kind: "line", name: "D2", dx: 172, dy: 172, width: 484, height: 1, strokeColor: "#F1F5F9", strokeWidth: 1 },
      { kind: "text", name: "DOB Lbl", dx: 172, dy: 184, width: 120, height: 18, text: "Place & DOB", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#475569" },
      { kind: "text", name: "DOB Val", dx: 300, dy: 184, width: 220, height: 18, text: "Jakarta, 07 Jul 1992", fontFamily: "DM Sans", fontSize: 13, fontWeight: 500, fill: "#0F172A" },
      { kind: "circle", name: "C2", dx: 634, dy: 182, width: 22, height: 22, fill: "#10B981" },
      { kind: "text", name: "T2", dx: 634, dy: vy(182, 22, 12, 1.1), width: 22, height: 16, text: "✓", fontFamily: "DM Sans", fontSize: 12, fontWeight: 800, fill: "#FFFFFF", textAlign: "center", lineHeight: 1.1 },
      { kind: "line", name: "D3", dx: 172, dy: 214, width: 484, height: 1, strokeColor: "#F1F5F9", strokeWidth: 1 },
      { kind: "text", name: "Addr Lbl", dx: 172, dy: 226, width: 120, height: 18, text: "Address", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#475569" },
      { kind: "text", name: "Addr Val", dx: 300, dy: 226, width: 184, height: 18, text: "JL. MALAKA III NO.1", fontFamily: "DM Sans", fontSize: 12, fontWeight: 500, fill: "#0F172A" },
      { kind: "text", name: "Addr Mask", dx: 492, dy: 226, width: 164, height: 18, text: "J*. M*L*K* **I N*.*", fontFamily: "JetBrains Mono", fontSize: 11, fontWeight: 600, fill: "#64748B", textAlign: "right" },
      { kind: "line", name: "D4", dx: 172, dy: 256, width: 484, height: 1, strokeColor: "#F1F5F9", strokeWidth: 1 },
      { kind: "text", name: "Selfie Lbl", dx: 172, dy: 268, width: 120, height: 18, text: "Selfie Match", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#475569" },
      { kind: "text", name: "Selfie Score", dx: 516, dy: 268, width: 140, height: 18, text: "97,4%", fontFamily: "JetBrains Mono", fontSize: 14, fontWeight: 700, fill: "#059669", textAlign: "right" },
      { kind: "line", name: "D5", dx: 172, dy: 298, width: 484, height: 1, strokeColor: "#F1F5F9", strokeWidth: 1 },
      { kind: "text", name: "Mother Lbl", dx: 172, dy: 310, width: 124, height: 18, text: "Mother's Name", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#475569" },
      { kind: "text", name: "Mother Val", dx: 300, dy: 310, width: 220, height: 18, text: "Shelvy Natalia", fontFamily: "DM Sans", fontSize: 13, fontWeight: 500, fill: "#0F172A" },
      { kind: "circle", name: "C3", dx: 634, dy: 308, width: 22, height: 22, fill: "#10B981" },
      { kind: "text", name: "T3", dx: 634, dy: vy(308, 22, 12, 1.1), width: 22, height: 16, text: "✓", fontFamily: "DM Sans", fontSize: 12, fontWeight: 800, fill: "#FFFFFF", textAlign: "center", lineHeight: 1.1 },
      { kind: "line", name: "D Bottom", dx: 24, dy: 344, width: 632, height: 1, strokeColor: "#E2E8F0", strokeWidth: 1 },
      { kind: "circle", name: "LM Dot", dx: 24, dy: 361, width: 18, height: 18, fill: "#10B981" },
      { kind: "text", name: "LM Tick", dx: 24, dy: vy(361, 18, 10, 1.1), width: 18, height: 12, text: "✓", fontFamily: "DM Sans", fontSize: 10, fontWeight: 800, fill: "#FFFFFF", textAlign: "center", lineHeight: 1.1 },
      { kind: "text", name: "LM Text", dx: 48, dy: vy(361, 18, 12, 1.2), width: 64, height: 16, text: "Match", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#475569" },
      { kind: "circle", name: "LF Dot", dx: 118, dy: 361, width: 18, height: 18, fill: "#EF4444" },
      { kind: "text", name: "LF Cross", dx: 118, dy: vy(361, 18, 10, 1.1), width: 18, height: 12, text: "✕", fontFamily: "DM Sans", fontSize: 10, fontWeight: 800, fill: "#FFFFFF", textAlign: "center", lineHeight: 1.1 },
      { kind: "text", name: "LF Text", dx: 142, dy: vy(361, 18, 12, 1.2), width: 84, height: 16, text: "Not match", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#475569" },
      { kind: "text", name: "Ref ID", dx: 440, dy: vy(361, 18, 11, 1.2), width: 216, height: 16, text: "REF #DKC-2026-88412", fontFamily: "JetBrains Mono", fontSize: 11, fontWeight: 600, fill: "#94A3B8", textAlign: "right" },
    ],
  },
  {
    id: "ui_bio_faceid_setup",
    name: "Setup Face ID Mobile Screen",
    category: "Biometrik & e-KYC",
    level: "Advance",
    description: "Layar onboarding Face ID mobile dengan bingkai heksagon & tombol Scan My Face.",
    tags: ["face id", "mobile", "screen", "biometrik", "scan", "onboarding", "setup"],
    previewBg: "#FEF3C7",
    boxWidth: 320,
    boxHeight: 560,
    layers: [
      { kind: "rect", name: "Phone Frame", dx: 0, dy: 0, width: 320, height: 560, fill: "#FFFFFF", cornerRadius: 34, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.14)", shadowBlur: 28, shadowOffsetY: 14 },
      { kind: "circle", name: "Back Btn", dx: 22, dy: 28, width: 34, height: 34, fill: "#F8FAFC", strokeColor: "#E2E8F0", strokeWidth: 1 },
      { kind: "text", name: "Back Arrow", dx: 22, dy: 34, width: 34, height: 22, text: "‹", fontFamily: "DM Sans", fontSize: 20, fontWeight: 700, fill: "#0F172A", textAlign: "center" },
      { kind: "text", name: "Header Title", dx: 64, dy: 35, width: 192, height: 24, text: "Set up Face ID", fontFamily: "Plus Jakarta Sans", fontSize: 16, fontWeight: 700, fill: "#0F172A", textAlign: "center" },
      { kind: "text", name: "Subtitle", dx: 34, dy: 84, width: 252, height: 42, text: "Buka akses akun Anda lebih cepat\ndan aman dengan biometrik wajah.", fontFamily: "DM Sans", fontSize: 13, fontWeight: 500, fill: "#64748B", textAlign: "center", lineHeight: 1.45 },
      { kind: "image", name: "Hex Scanner Graphic", dx: 40, dy: 158, width: 240, height: 240, src: UI_SVG_FACE_HEX_SCAN, imageFit: "contain" },
      { kind: "rect", name: "CTA Pill", dx: 30, dy: 458, width: 260, height: 54, fill: "#FACC15", cornerRadius: 27, shadowEnabled: true, shadowColor: "rgba(250,204,21,0.35)", shadowBlur: 18, shadowOffsetY: 8 },
      { kind: "text", name: "CTA Text", dx: 30, dy: 475, width: 260, height: 22, text: "Scan My Face", fontFamily: "Plus Jakarta Sans", fontSize: 15, fontWeight: 700, fill: "#0F172A", textAlign: "center" },
      { kind: "rect", name: "Home Indicator", dx: 110, dy: 540, width: 100, height: 4, fill: "#CBD5E1", cornerRadius: 2 },
    ],
  },
  {
    id: "ui_bio_face_scanning",
    name: "Face Liveness Scanning Screen",
    category: "Biometrik & e-KYC",
    level: "Advance",
    description: "Layar pemindaian liveness wajah aktif dengan facial landmark mesh & progres 100%.",
    tags: ["liveness", "face scanning", "mesh", "biometrik", "mobile", "verifying", "kyc"],
    previewBg: "#FEF3C7",
    boxWidth: 320,
    boxHeight: 560,
    layers: [
      { kind: "rect", name: "Scan Backdrop", dx: 0, dy: 0, width: 320, height: 560, fill: { type: "linear", color: "#EAB308", gradientFrom: "#F5C84C", gradientTo: "#D9A436", gradientAngle: 180 }, cornerRadius: 34, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.18)", shadowBlur: 28, shadowOffsetY: 14 },
      { kind: "circle", name: "Back Circle", dx: 22, dy: 28, width: 34, height: 34, fill: "rgba(255,255,255,0.22)", strokeColor: "rgba(15,23,42,0.18)", strokeWidth: 1 },
      { kind: "text", name: "Back Icon", dx: 22, dy: 34, width: 34, height: 22, text: "‹", fontFamily: "DM Sans", fontSize: 20, fontWeight: 700, fill: "#0F172A", textAlign: "center" },
      { kind: "text", name: "Screen Title", dx: 64, dy: 35, width: 192, height: 24, text: "Face Scanning", fontFamily: "Plus Jakarta Sans", fontSize: 16, fontWeight: 700, fill: "#0F172A", textAlign: "center" },
      { kind: "image", name: "Subject Portrait", dx: 55, dy: 112, width: 210, height: 262, src: UI_SVG_PORTRAIT_SELFIE, imageFit: "cover", cornerRadius: 105 },
      { kind: "image", name: "Face Mesh Overlay", dx: 30, dy: 108, width: 260, height: 260, src: UI_SVG_FACE_MESH, imageFit: "contain" },
      { kind: "text", name: "Percent", dx: 40, dy: 416, width: 240, height: 54, text: "100%", fontFamily: "Plus Jakarta Sans", fontSize: 44, fontWeight: 800, fill: "#0F172A", textAlign: "center" },
      { kind: "text", name: "Status", dx: 40, dy: 474, width: 240, height: 24, text: "Verifying your face...", fontFamily: "DM Sans", fontSize: 14, fontWeight: 600, fill: "#1E293B", textAlign: "center" },
      { kind: "rect", name: "Home Bar", dx: 110, dy: 538, width: 100, height: 4, fill: "rgba(15,23,42,0.3)", cornerRadius: 2 },
    ],
  },
  {
    id: "ui_bio_welcome_verified",
    name: "e-KYC Verified Success Screen",
    category: "Biometrik & e-KYC",
    level: "Medium",
    description: "Layar konfirmasi akun biometrik berhasil dibuat lengkap dengan tombol Get Started.",
    tags: ["verified", "welcome", "success", "biometrik", "mobile", "account", "ekyc"],
    previewBg: "#FEF3C7",
    boxWidth: 320,
    boxHeight: 520,
    layers: [
      { kind: "rect", name: "Phone Card", dx: 0, dy: 0, width: 320, height: 520, fill: "#FFFFFF", cornerRadius: 34, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.12)", shadowBlur: 24, shadowOffsetY: 12 },
      { kind: "circle", name: "Success Halo", dx: 96, dy: 72, width: 128, height: 128, fill: "#ECFDF5" },
      { kind: "circle", name: "Success Core", dx: 118, dy: 94, width: 84, height: 84, fill: "#10B981" },
      { kind: "text", name: "Checkmark", dx: 118, dy: 114, width: 84, height: 48, text: "✓", fontFamily: "Plus Jakarta Sans", fontSize: 42, fontWeight: 800, fill: "#FFFFFF", textAlign: "center" },
      { kind: "text", name: "Headline", dx: 28, dy: 238, width: 264, height: 68, text: "Identity Verified\nASLI ID", fontFamily: "Plus Jakarta Sans", fontSize: 28, fontWeight: 800, fill: "#0F172A", textAlign: "center", lineHeight: 1.18 },
      { kind: "text", name: "Subcopy", dx: 36, dy: 320, width: 248, height: 44, text: "Biometrik wajah Anda terverifikasi\ndengan skor kecocokan 99,2%.", fontFamily: "DM Sans", fontSize: 13, fontWeight: 500, fill: "#64748B", textAlign: "center", lineHeight: 1.5 },
      { kind: "rect", name: "CTA Button", dx: 30, dy: 418, width: 260, height: 54, fill: "#FACC15", cornerRadius: 27 },
      { kind: "text", name: "CTA Text", dx: 30, dy: 435, width: 260, height: 22, text: "Get Started", fontFamily: "Plus Jakarta Sans", fontSize: 15, fontWeight: 700, fill: "#0F172A", textAlign: "center" },
    ],
  },
  {
    id: "ui_bio_ktp_ocr",
    name: "e-KTP OCR Scanner Card",
    category: "Biometrik & e-KYC",
    level: "Medium",
    description: "Overlay pemindai e-KTP OCR otomatis dengan hasil ekstraksi NIK & nama.",
    tags: ["ktp", "ocr", "scan", "id card", "biometrik", "kyc", "nik"],
    previewBg: "#0F172A",
    boxWidth: 428,
    boxHeight: 280,
    layers: [
      { kind: "rect", name: "Scanner Shell", dx: 0, dy: 0, width: 428, height: 280, fill: "#0F172A", strokeColor: "#334155", strokeWidth: 1.5, cornerRadius: 22 },
      { kind: "text", name: "Top Label", dx: 24, dy: vy(22, 26, 12, 1.2), width: 250, height: 18, text: "OCR E-KTP SCANNER", fontFamily: "Plus Jakarta Sans", fontSize: 12, fontWeight: 700, letterSpacing: 1.6, fill: "#38BDF8" },
      { kind: "rect", name: "Live Badge", dx: 318, dy: 22, width: 86, height: 26, fill: "#064E3B", cornerRadius: 13 },
      { kind: "text", name: "Live Text", dx: 318, dy: vy(22, 26, 10, 1.15), width: 86, height: 14, text: "OCR READY", fontFamily: "JetBrains Mono", fontSize: 10, fontWeight: 700, fill: "#34D399", textAlign: "center", lineHeight: 1.15 },
      { kind: "rect", name: "Card Frame", dx: 24, dy: 62, width: 380, height: 156, fill: "#1E293B", strokeColor: "#38BDF8", strokeWidth: 2, strokeStyle: "dashed", cornerRadius: 16 },
      { kind: "image", name: "KTP Photo", dx: 42, dy: 82, width: 82, height: 106, src: UI_SVG_PORTRAIT_KTP, imageFit: "cover", cornerRadius: 10 },
      { kind: "text", name: "KTP NIK", dx: 140, dy: 88, width: 246, height: 20, text: "NIK : 3174 0920 0792 0004", fontFamily: "JetBrains Mono", fontSize: 13, fontWeight: 700, fill: "#F8FAFC" },
      { kind: "text", name: "KTP Name", dx: 140, dy: 118, width: 246, height: 18, text: "NAMA : AMALIA PUTRI", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#CBD5E1" },
      { kind: "text", name: "KTP TTL", dx: 140, dy: 142, width: 246, height: 18, text: "TTL : JAKARTA, 07-07-1992", fontFamily: "DM Sans", fontSize: 12, fontWeight: 500, fill: "#94A3B8" },
      { kind: "text", name: "KTP Alamat", dx: 140, dy: 166, width: 246, height: 18, text: "ALAMAT : JL. MALAKA III NO.1", fontFamily: "DM Sans", fontSize: 12, fontWeight: 500, fill: "#94A3B8" },
      { kind: "text", name: "Hint", dx: 24, dy: 236, width: 380, height: 20, text: "Posisikan seluruh sudut e-KTP di dalam bingkai biru", fontFamily: "DM Sans", fontSize: 12, fontWeight: 500, fill: "#94A3B8", textAlign: "center" },
    ],
  },
  {
    id: "ui_bio_antispoof_widget",
    name: "Anti-Spoofing Risk Score",
    category: "Biometrik & e-KYC",
    level: "Medium",
    description: "Widget metrik liveness detection, face similarity, dan skor risiko anti-spoofing.",
    tags: ["liveness", "spoofing", "risk", "score", "biometrik", "security", "dashboard"],
    previewBg: "#F1F5F9",
    boxWidth: 388,
    boxHeight: 240,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 388, height: 240, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1.5, cornerRadius: 20, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.08)", shadowBlur: 18, shadowOffsetY: 8 },
      { kind: "text", name: "Heading", dx: 24, dy: vy(22, 26, 16, 1.2), width: 230, height: 22, text: "Liveness & Anti-Spoof", fontFamily: "Plus Jakarta Sans", fontSize: 16, fontWeight: 700, fill: "#0F172A" },
      { kind: "rect", name: "Risk Pill", dx: 278, dy: 22, width: 86, height: 26, fill: "#ECFDF5", cornerRadius: 13 },
      { kind: "text", name: "Risk Txt", dx: 278, dy: vy(22, 26, 10, 1.15), width: 86, height: 14, text: "LOW RISK", fontFamily: "JetBrains Mono", fontSize: 10, fontWeight: 700, fill: "#059669", textAlign: "center", lineHeight: 1.15 },
      { kind: "text", name: "M1 Label", dx: 24, dy: 68, width: 210, height: 18, text: "Passive Liveness", fontFamily: "DM Sans", fontSize: 13, fontWeight: 600, fill: "#334155" },
      { kind: "text", name: "M1 Val", dx: 270, dy: 68, width: 94, height: 18, text: "99.4%", fontFamily: "JetBrains Mono", fontSize: 13, fontWeight: 700, fill: "#10B981", textAlign: "right" },
      { kind: "rect", name: "Bar1 Track", dx: 24, dy: 94, width: 340, height: 8, fill: "#F1F5F9", cornerRadius: 4 },
      { kind: "rect", name: "Bar1 Fill", dx: 24, dy: 94, width: 334, height: 8, fill: "#10B981", cornerRadius: 4 },
      { kind: "text", name: "M2 Label", dx: 24, dy: 124, width: 210, height: 18, text: "Face Similarity (1:1)", fontFamily: "DM Sans", fontSize: 13, fontWeight: 600, fill: "#334155" },
      { kind: "text", name: "M2 Val", dx: 270, dy: 124, width: 94, height: 18, text: "96.8%", fontFamily: "JetBrains Mono", fontSize: 13, fontWeight: 700, fill: "#2563EB", textAlign: "right" },
      { kind: "rect", name: "Bar2 Track", dx: 24, dy: 150, width: 340, height: 8, fill: "#F1F5F9", cornerRadius: 4 },
      { kind: "rect", name: "Bar2 Fill", dx: 24, dy: 150, width: 322, height: 8, fill: "#2563EB", cornerRadius: 4 },
      { kind: "text", name: "M3 Label", dx: 24, dy: 180, width: 210, height: 18, text: "Deepfake Spoof Index", fontFamily: "DM Sans", fontSize: 13, fontWeight: 600, fill: "#334155" },
      { kind: "text", name: "M3 Val", dx: 270, dy: 180, width: 94, height: 18, text: "0.4%", fontFamily: "JetBrains Mono", fontSize: 13, fontWeight: 700, fill: "#0F172A", textAlign: "right" },
      { kind: "rect", name: "Bar3 Track", dx: 24, dy: 206, width: 340, height: 8, fill: "#F1F5F9", cornerRadius: 4 },
      { kind: "rect", name: "Bar3 Fill", dx: 24, dy: 206, width: 16, height: 8, fill: "#F59E0B", cornerRadius: 4 },
    ],
  },
  {
    id: "ui_bio_fingerprint_modal",
    name: "Biometric Auth Modal",
    category: "Biometrik & e-KYC",
    level: "Simple",
    description: "Dialog otentikasi sidik jari / biometrik untuk konfirmasi transaksi cepat.",
    tags: ["fingerprint", "biometrik", "modal", "dialog", "auth", "login", "security"],
    previewBg: "#0F172A",
    boxWidth: 348,
    boxHeight: 280,
    layers: [
      { kind: "rect", name: "Modal Bg", dx: 0, dy: 0, width: 348, height: 280, fill: "#FFFFFF", cornerRadius: 24, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.22)", shadowBlur: 32, shadowOffsetY: 14 },
      { kind: "circle", name: "Icon Ring", dx: 138, dy: 24, width: 72, height: 72, fill: "#FFF1F2" },
      { kind: "image", name: "Fingerprint SVG", dx: 152, dy: 38, width: 44, height: 44, src: UI_SVG_FINGERPRINT, imageFit: "contain" },
      { kind: "text", name: "Modal Title", dx: 24, dy: 112, width: 300, height: 24, text: "Konfirmasi Biometrik", fontFamily: "Plus Jakarta Sans", fontSize: 18, fontWeight: 700, fill: "#0F172A", textAlign: "center" },
      { kind: "text", name: "Modal Desc", dx: 24, dy: 144, width: 300, height: 40, text: "Sentuh sensor sidik jari atau pindai\nwajah untuk menyetujui akses ini.", fontFamily: "DM Sans", fontSize: 13, fontWeight: 500, fill: "#64748B", textAlign: "center", lineHeight: 1.45 },
      { kind: "rect", name: "Cancel Btn", dx: 24, dy: 212, width: 142, height: 44, fill: "#F1F5F9", cornerRadius: 12 },
      { kind: "text", name: "Cancel Txt", dx: 24, dy: vy(212, 44, 13, 1.2), width: 142, height: 18, text: "Batal", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 700, fill: "#334155", textAlign: "center" },
      { kind: "rect", name: "Confirm Btn", dx: 182, dy: 212, width: 142, height: 44, fill: "#FF5364", cornerRadius: 12 },
      { kind: "text", name: "Confirm Txt", dx: 182, dy: vy(212, 44, 13, 1.2), width: 142, height: 18, text: "Verifikasi", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 700, fill: "#FFFFFF", textAlign: "center" },
    ],
  },
  {
    id: "ui_bio_kyc_stepper",
    name: "e-KYC 3-Step Progress Bar",
    category: "Biometrik & e-KYC",
    level: "Simple",
    description: "Indikator alur verifikasi 3 langkah: Upload ID → Selfie Liveness → Terverifikasi.",
    tags: ["stepper", "progress", "kyc", "biometrik", "steps", "wizard"],
    previewBg: "#F8FAFC",
    boxWidth: 520,
    boxHeight: 100,
    layers: [
      { kind: "rect", name: "Container", dx: 0, dy: 0, width: 520, height: 100, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1.5, cornerRadius: 20 },
      { kind: "line", name: "Line Done", dx: 92, dy: 38, width: 152, height: 3, strokeColor: "#10B981", strokeWidth: 3 },
      { kind: "line", name: "Line Pending", dx: 276, dy: 38, width: 152, height: 3, strokeColor: "#E2E8F0", strokeWidth: 3 },
      { kind: "circle", name: "S1 Circle", dx: 60, dy: 22, width: 32, height: 32, fill: "#10B981" },
      { kind: "text", name: "S1 Num", dx: 60, dy: vy(22, 32, 14, 1.1), width: 32, height: 18, text: "✓", fontFamily: "DM Sans", fontSize: 14, fontWeight: 800, fill: "#FFFFFF", textAlign: "center", lineHeight: 1.1 },
      { kind: "text", name: "S1 Label", dx: 20, dy: 62, width: 112, height: 18, text: "Upload e-KTP", fontFamily: "DM Sans", fontSize: 12, fontWeight: 700, fill: "#0F172A", textAlign: "center" },
      { kind: "circle", name: "S2 Circle", dx: 244, dy: 22, width: 32, height: 32, fill: "#2563EB" },
      { kind: "text", name: "S2 Num", dx: 244, dy: vy(22, 32, 14, 1.15), width: 32, height: 18, text: "2", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 800, fill: "#FFFFFF", textAlign: "center", lineHeight: 1.15 },
      { kind: "text", name: "S2 Label", dx: 196, dy: 62, width: 128, height: 18, text: "Selfie Liveness", fontFamily: "DM Sans", fontSize: 12, fontWeight: 700, fill: "#2563EB", textAlign: "center" },
      { kind: "circle", name: "S3 Circle", dx: 428, dy: 22, width: 32, height: 32, fill: "#F1F5F9", strokeColor: "#CBD5E1", strokeWidth: 1.5 },
      { kind: "text", name: "S3 Num", dx: 428, dy: vy(22, 32, 14, 1.15), width: 32, height: 18, text: "3", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 700, fill: "#64748B", textAlign: "center", lineHeight: 1.15 },
      { kind: "text", name: "S3 Label", dx: 388, dy: 62, width: 112, height: 18, text: "Terverifikasi", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#64748B", textAlign: "center" },
    ],
  },
  {
    id: "ui_bio_access_pass",
    name: "Biometric Gate Access Pass",
    category: "Biometrik & e-KYC",
    level: "Medium",
    description: "Kartu akses gerbang biometrik korporat dengan foto, status granted & QR verifikasi.",
    tags: ["gate", "access", "pass", "biometrik", "id", "qr", "employee", "security"],
    previewBg: "#0F172A",
    boxWidth: 448,
    boxHeight: 208,
    layers: [
      { kind: "rect", name: "Pass Body", dx: 0, dy: 0, width: 448, height: 208, fill: "#0F172A", strokeColor: "#334155", strokeWidth: 1.5, cornerRadius: 22 },
      { kind: "rect", name: "Top Accent", dx: 0, dy: 0, width: 448, height: 8, fill: "#10B981", cornerRadius: 4 },
      { kind: "image", name: "Avatar", dx: 24, dy: 30, width: 84, height: 106, src: UI_SVG_PORTRAIT_SELFIE, imageFit: "cover", cornerRadius: 14 },
      { kind: "rect", name: "Granted Pill", dx: 124, dy: 30, width: 150, height: 26, fill: "#064E3B", cornerRadius: 13 },
      { kind: "text", name: "Granted Txt", dx: 124, dy: vy(30, 26, 10, 1.15), width: 150, height: 14, text: "✓ ACCESS GRANTED", fontFamily: "JetBrains Mono", fontSize: 10, fontWeight: 700, fill: "#34D399", textAlign: "center", lineHeight: 1.15 },
      { kind: "text", name: "Person Name", dx: 124, dy: 68, width: 192, height: 26, text: "Amalia Putri", fontFamily: "Plus Jakarta Sans", fontSize: 20, fontWeight: 700, fill: "#FFFFFF" },
      { kind: "text", name: "Person Role", dx: 124, dy: 96, width: 192, height: 18, text: "Product Security · HQ Gate A", fontFamily: "DM Sans", fontSize: 12, fontWeight: 500, fill: "#94A3B8" },
      { kind: "text", name: "Timestamp", dx: 124, dy: 120, width: 192, height: 16, text: "Face Match 98.7% · 08:42 WIB", fontFamily: "JetBrains Mono", fontSize: 11, fontWeight: 600, fill: "#38BDF8" },
      { kind: "image", name: "Pass QR", dx: 332, dy: 38, width: 92, height: 92, src: UI_SVG_QR_DARK, imageFit: "contain", cornerRadius: 10 },
      { kind: "line", name: "Footer Line", dx: 24, dy: 158, width: 400, height: 1, strokeColor: "#1E293B", strokeWidth: 1 },
      { kind: "text", name: "Footer ID", dx: 24, dy: 170, width: 400, height: 16, text: "ASLI BIOMETRIC PASS  ·  ID #BIO-2026-0842", fontFamily: "JetBrains Mono", fontSize: 10, fontWeight: 600, fill: "#64748B" },
    ],
  },
  {
    id: "ui_bio_retry_alert",
    name: "Biometric Failed Retry Card",
    category: "Biometrik & e-KYC",
    level: "Simple",
    description: "Kartu gagal verifikasi wajah dengan saran pencahayaan dan tombol ulangi scan.",
    tags: ["failed", "error", "retry", "biometrik", "face", "kyc", "notifikasi"],
    previewBg: "#F8FAFC",
    boxWidth: 388,
    boxHeight: 164,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 388, height: 164, fill: "#FFF5F5", strokeColor: "#FECACA", strokeWidth: 1.5, cornerRadius: 20 },
      { kind: "circle", name: "Icon Circle", dx: 24, dy: 24, width: 42, height: 42, fill: "#EF4444" },
      { kind: "text", name: "Icon Cross", dx: 24, dy: vy(24, 42, 18, 1.1), width: 42, height: 22, text: "✕", fontFamily: "Plus Jakarta Sans", fontSize: 18, fontWeight: 800, fill: "#FFFFFF", textAlign: "center", lineHeight: 1.1 },
      { kind: "text", name: "Title", dx: 82, dy: 24, width: 282, height: 22, text: "Wajah Tidak Cocok (41,2%)", fontFamily: "Plus Jakarta Sans", fontSize: 16, fontWeight: 700, fill: "#991B1B" },
      { kind: "text", name: "Body", dx: 82, dy: 50, width: 282, height: 38, text: "Pastikan pencahayaan cukup terang dan lepas kacamata atau masker saat pemindaian.", fontFamily: "DM Sans", fontSize: 12, fontWeight: 500, fill: "#B91C1C", lineHeight: 1.45 },
      { kind: "rect", name: "Retry Btn", dx: 82, dy: 102, width: 176, height: 38, fill: "#DC2626", cornerRadius: 10 },
      { kind: "text", name: "Retry Txt", dx: 82, dy: vy(102, 38, 12, 1.2), width: 176, height: 16, text: "Ulangi Pemindaian", fontFamily: "Plus Jakarta Sans", fontSize: 12, fontWeight: 700, fill: "#FFFFFF", textAlign: "center" },
    ],
  },
  {
    id: "ui_bio_badge_verified",
    name: "Biometric Verified Chip",
    category: "Biometrik & e-KYC",
    level: "Simple",
    description: "Chip kepercayaan ringkas untuk status identitas terverifikasi biometrik.",
    tags: ["badge", "verified", "chip", "biometrik", "kyc", "trust"],
    previewBg: "#FFFFFF",
    boxWidth: 268,
    boxHeight: 58,
    layers: [
      { kind: "rect", name: "Chip", dx: 0, dy: 0, width: 268, height: 58, fill: "#ECFDF5", strokeColor: "#A7F3D0", strokeWidth: 1.5, cornerRadius: 29 },
      { kind: "circle", name: "Tick Circle", dx: 12, dy: 11, width: 36, height: 36, fill: "#10B981" },
      { kind: "text", name: "Tick", dx: 12, dy: vy(11, 36, 18, 1.1), width: 36, height: 22, text: "✓", fontFamily: "Plus Jakarta Sans", fontSize: 18, fontWeight: 800, fill: "#FFFFFF", textAlign: "center", lineHeight: 1.1 },
      { kind: "text", name: "Chip Title", dx: 58, dy: 11, width: 194, height: 18, text: "Biometric Verified", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 700, fill: "#065F46" },
      { kind: "text", name: "Chip Sub", dx: 58, dy: 30, width: 194, height: 16, text: "Liveness 99.2% · Dukcapil", fontFamily: "DM Sans", fontSize: 11, fontWeight: 500, fill: "#047857" },
    ],
  },
  {
    id: "ui_bio_check_pack_minimal",
    name: "Verified Checkmark Set (6 Styles)",
    category: "Biometrik & e-KYC",
    level: "Simple",
    description: "6 variasi gaya centang terverifikasi: Blue Seal, Emerald Circle, Gold PSrE, Shield Check, Outline & Dark Badge.",
    tags: ["verified", "checkmark", "centang", "seal", "badge", "biometrik", "trust", "psre", "dukcapil"],
    previewBg: "#F1F5F9",
    boxWidth: 420,
    boxHeight: 236,
    layers: [
      { kind: "rect", name: "Board", dx: 0, dy: 0, width: 420, height: 236, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1.5, cornerRadius: 22 },
      // Row 1
      { kind: "rect", name: "Tile 1", dx: 24, dy: 24, width: 114, height: 86, fill: "#F8FAFC", strokeColor: "#E2E8F0", strokeWidth: 1, cornerRadius: 14 },
      { kind: "image", name: "Blue Seal", dx: 59, dy: 36, width: 44, height: 44, src: UI_SVG_SEAL_BLUE, imageFit: "contain" },
      { kind: "text", name: "L1", dx: 24, dy: 86, width: 114, height: 16, text: "Blue Seal", fontFamily: "DM Sans", fontSize: 11, fontWeight: 600, fill: "#334155", textAlign: "center" },
      { kind: "rect", name: "Tile 2", dx: 153, dy: 24, width: 114, height: 86, fill: "#F8FAFC", strokeColor: "#E2E8F0", strokeWidth: 1, cornerRadius: 14 },
      { kind: "image", name: "Green Seal", dx: 188, dy: 36, width: 44, height: 44, src: UI_SVG_SEAL_GREEN, imageFit: "contain" },
      { kind: "text", name: "L2", dx: 153, dy: 86, width: 114, height: 16, text: "Emerald Seal", fontFamily: "DM Sans", fontSize: 11, fontWeight: 600, fill: "#334155", textAlign: "center" },
      { kind: "rect", name: "Tile 3", dx: 282, dy: 24, width: 114, height: 86, fill: "#F8FAFC", strokeColor: "#E2E8F0", strokeWidth: 1, cornerRadius: 14 },
      { kind: "image", name: "Gold Seal", dx: 317, dy: 36, width: 44, height: 44, src: UI_SVG_SEAL_GOLD, imageFit: "contain" },
      { kind: "text", name: "L3", dx: 282, dy: 86, width: 114, height: 16, text: "Gold PSrE", fontFamily: "DM Sans", fontSize: 11, fontWeight: 600, fill: "#334155", textAlign: "center" },
      // Row 2
      { kind: "rect", name: "Tile 4", dx: 24, dy: 126, width: 114, height: 86, fill: "#F8FAFC", strokeColor: "#E2E8F0", strokeWidth: 1, cornerRadius: 14 },
      { kind: "image", name: "Shield Check", dx: 59, dy: 138, width: 44, height: 44, src: UI_SVG_SHIELD_CHECK, imageFit: "contain" },
      { kind: "text", name: "L4", dx: 24, dy: 188, width: 114, height: 16, text: "Shield Guard", fontFamily: "DM Sans", fontSize: 11, fontWeight: 600, fill: "#334155", textAlign: "center" },
      { kind: "rect", name: "Tile 5", dx: 153, dy: 126, width: 114, height: 86, fill: "#F8FAFC", strokeColor: "#E2E8F0", strokeWidth: 1, cornerRadius: 14 },
      { kind: "circle", name: "Outline Ring", dx: 188, dy: 138, width: 44, height: 44, fill: "#ECFDF5", strokeColor: "#10B981", strokeWidth: 2.5 },
      { kind: "text", name: "Ring Tick", dx: 188, dy: vy(138, 44, 22, 1.1), width: 44, height: 24, text: "✓", fontFamily: "Plus Jakarta Sans", fontSize: 22, fontWeight: 800, fill: "#059669", textAlign: "center", lineHeight: 1.1 },
      { kind: "text", name: "L5", dx: 153, dy: 188, width: 114, height: 16, text: "Soft Ring", fontFamily: "DM Sans", fontSize: 11, fontWeight: 600, fill: "#334155", textAlign: "center" },
      { kind: "rect", name: "Tile 6", dx: 282, dy: 126, width: 114, height: 86, fill: "#0F172A", cornerRadius: 14 },
      { kind: "circle", name: "Dark Check", dx: 317, dy: 138, width: 44, height: 44, fill: "#10B981" },
      { kind: "text", name: "Dark Tick", dx: 317, dy: vy(138, 44, 22, 1.1), width: 44, height: 24, text: "✓", fontFamily: "Plus Jakarta Sans", fontSize: 22, fontWeight: 800, fill: "#FFFFFF", textAlign: "center", lineHeight: 1.1 },
      { kind: "text", name: "L6", dx: 282, dy: 188, width: 114, height: 16, text: "Dark Verified", fontFamily: "DM Sans", fontSize: 11, fontWeight: 600, fill: "#E2E8F0", textAlign: "center" },
    ],
  },
  {
    id: "ui_bio_seal_dukcapil",
    name: "Verified by Dukcapil Seal",
    category: "Biometrik & e-KYC",
    level: "Simple",
    description: "Lencana kepercayaan resmi gaya verifikasi NIK Dukcapil dengan timestamp & kode referensi.",
    tags: ["verified", "dukcapil", "seal", "centang", "nik", "biometrik", "trust"],
    previewBg: "#EFF6FF",
    boxWidth: 332,
    boxHeight: 96,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 332, height: 96, fill: "#FFFFFF", strokeColor: "#BFDBFE", strokeWidth: 1.5, cornerRadius: 20, shadowEnabled: true, shadowColor: "rgba(37,99,235,0.10)", shadowBlur: 18, shadowOffsetY: 6 },
      { kind: "image", name: "Seal", dx: 24, dy: 24, width: 48, height: 48, src: UI_SVG_SEAL_BLUE, imageFit: "contain" },
      { kind: "text", name: "Title", dx: 86, dy: 24, width: 222, height: 20, text: "Terverifikasi Dukcapil", fontFamily: "Plus Jakarta Sans", fontSize: 15, fontWeight: 800, fill: "#1E3A8A" },
      { kind: "text", name: "Sub", dx: 86, dy: 46, width: 222, height: 16, text: "NIK & Biometrik Wajah Cocok 99,1%", fontFamily: "DM Sans", fontSize: 12, fontWeight: 500, fill: "#475569" },
      { kind: "text", name: "Meta", dx: 86, dy: 64, width: 222, height: 14, text: "26 Des 2026 · 08:15 WIB", fontFamily: "JetBrains Mono", fontSize: 10, fontWeight: 600, fill: "#2563EB" },
    ],
  },
  {
    id: "ui_bio_seal_psre",
    name: "PSrE Certified Trust Badge",
    category: "Biometrik & e-KYC",
    level: "Simple",
    description: "Badge sertifikasi elektronik PSrE tema gelap & emas bergaya VIDA / Privy.",
    tags: ["psre", "certified", "iso", "vida", "privy", "seal", "verified", "trust"],
    previewBg: "#0F172A",
    boxWidth: 332,
    boxHeight: 96,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 332, height: 96, fill: "#111827", strokeColor: "#D97706", strokeWidth: 1.5, cornerRadius: 20 },
      { kind: "image", name: "Gold Seal", dx: 24, dy: 24, width: 48, height: 48, src: UI_SVG_SEAL_GOLD, imageFit: "contain" },
      { kind: "text", name: "Kicker", dx: 86, dy: 22, width: 222, height: 14, text: "CERTIFIED ELECTRONIC ID", fontFamily: "JetBrains Mono", fontSize: 10, fontWeight: 700, letterSpacing: 1.2, fill: "#FBBF24" },
      { kind: "text", name: "Title", dx: 86, dy: 39, width: 222, height: 20, text: "PSrE Berinduk · ISO 27001", fontFamily: "Plus Jakarta Sans", fontSize: 15, fontWeight: 700, fill: "#FFFFFF" },
      { kind: "text", name: "Sub", dx: 86, dy: 62, width: 222, height: 14, text: "Tanda Tangan Sah Secara Hukum", fontFamily: "DM Sans", fontSize: 11, fontWeight: 500, fill: "#94A3B8" },
    ],
  },
  {
    id: "ui_bio_verified_inline_card",
    name: "Verified User Profile Header",
    category: "Biometrik & e-KYC",
    level: "Medium",
    description: "Header profil pengguna terverifikasi lengkap dengan centang biru, ID akun & chip status.",
    tags: ["profile", "verified", "avatar", "centang", "privyid", "biometrik", "header"],
    previewBg: "#F1F5F9",
    boxWidth: 388,
    boxHeight: 108,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 388, height: 108, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1.5, cornerRadius: 20, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.06)", shadowBlur: 16, shadowOffsetY: 6 },
      { kind: "image", name: "Avatar", dx: 24, dy: 24, width: 60, height: 60, src: UI_SVG_PORTRAIT_SELFIE, imageFit: "cover", cornerRadius: 30 },
      { kind: "image", name: "Mini Seal", dx: 64, dy: 64, width: 22, height: 22, src: UI_SVG_SEAL_BLUE, imageFit: "contain" },
      { kind: "text", name: "Name", dx: 100, dy: 28, width: 150, height: 22, text: "Amalia Putri", fontFamily: "Plus Jakarta Sans", fontSize: 17, fontWeight: 800, fill: "#0F172A" },
      { kind: "text", name: "Handle", dx: 100, dy: 52, width: 168, height: 16, text: "ASLI ID: @amalia.8841", fontFamily: "JetBrains Mono", fontSize: 11, fontWeight: 600, fill: "#64748B" },
      { kind: "text", name: "Sub", dx: 100, dy: 70, width: 168, height: 14, text: "Liveness Passed · 2026", fontFamily: "DM Sans", fontSize: 11, fontWeight: 500, fill: "#059669" },
      { kind: "rect", name: "Pill", dx: 272, dy: 39, width: 92, height: 30, fill: "#EFF6FF", strokeColor: "#BFDBFE", strokeWidth: 1, cornerRadius: 15 },
      { kind: "text", name: "Pill Txt", dx: 272, dy: vy(39, 30, 11, 1.15), width: 92, height: 16, text: "✓ Verified", fontFamily: "Plus Jakarta Sans", fontSize: 11, fontWeight: 700, fill: "#2563EB", textAlign: "center", lineHeight: 1.15 },
    ],
  },
  {
    id: "ui_bio_face_compare_1v1",
    name: "1:1 Face Match Comparison",
    category: "Biometrik & e-KYC",
    level: "Advance",
    description: "Perbandingan foto e-KTP vs Live Selfie berdampingan dengan lencana skor 97.4% MATCH di tengah.",
    tags: ["1:1", "compare", "face", "match", "ktp", "selfie", "biometrik", "asliri", "similarity"],
    previewBg: "#F1F5F9",
    boxWidth: 460,
    boxHeight: 296,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 460, height: 296, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1.5, cornerRadius: 22, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.08)", shadowBlur: 20, shadowOffsetY: 8 },
      { kind: "text", name: "Title", dx: 24, dy: 24, width: 290, height: 22, text: "1:1 Face Match Comparison", fontFamily: "Plus Jakarta Sans", fontSize: 17, fontWeight: 700, fill: "#0F172A" },
      { kind: "rect", name: "Badge", dx: 332, dy: 22, width: 104, height: 26, fill: "#ECFDF5", cornerRadius: 13 },
      { kind: "text", name: "Badge Txt", dx: 332, dy: vy(22, 26, 10, 1.15), width: 104, height: 14, text: "SAME PERSON", fontFamily: "JetBrains Mono", fontSize: 10, fontWeight: 700, fill: "#059669", textAlign: "center", lineHeight: 1.15 },
      { kind: "image", name: "KTP Photo", dx: 24, dy: 64, width: 162, height: 184, src: UI_SVG_PORTRAIT_KTP, imageFit: "cover", cornerRadius: 16 },
      { kind: "image", name: "Live Selfie", dx: 274, dy: 64, width: 162, height: 184, src: UI_SVG_PORTRAIT_SELFIE, imageFit: "cover", cornerRadius: 16 },
      { kind: "rect", name: "Bridge Pill", dx: 166, dy: 132, width: 128, height: 48, fill: "#10B981", strokeColor: "#FFFFFF", strokeWidth: 4, cornerRadius: 24, shadowEnabled: true, shadowColor: "rgba(16,185,129,0.28)", shadowBlur: 14, shadowOffsetY: 4 },
      { kind: "text", name: "Bridge Score", dx: 166, dy: 141, width: 128, height: 18, text: "97.4%", fontFamily: "Plus Jakarta Sans", fontSize: 16, fontWeight: 800, fill: "#FFFFFF", textAlign: "center", lineHeight: 1.1 },
      { kind: "text", name: "Bridge Sub", dx: 166, dy: 159, width: 128, height: 12, text: "MATCH", fontFamily: "JetBrains Mono", fontSize: 9, fontWeight: 700, letterSpacing: 1.2, fill: "#D1FAE5", textAlign: "center" },
      { kind: "text", name: "Cap L", dx: 24, dy: 256, width: 162, height: 16, text: "Foto Referensi e-KTP", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#475569", textAlign: "center" },
      { kind: "text", name: "Cap R", dx: 274, dy: 256, width: 162, height: 16, text: "Live Selfie Camera", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#475569", textAlign: "center" },
    ],
  },
  {
    id: "ui_bio_esign_box",
    name: "Digital Signature Block (TTD)",
    category: "Biometrik & e-KYC",
    level: "Medium",
    description: "Blok tanda tangan elektronik resmi bergaya VIDA / Privy lengkap dengan tanda tangan vektor & cert ID.",
    tags: ["ttd", "signature", "esign", "privy", "vida", "dokumen", "verified", "selfie"],
    previewBg: "#F1F5F9",
    boxWidth: 388,
    boxHeight: 204,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 388, height: 204, fill: "#FFFFFF", strokeColor: "#93C5FD", strokeWidth: 2, strokeStyle: "dashed", cornerRadius: 20 },
      { kind: "image", name: "Seal", dx: 24, dy: 22, width: 28, height: 28, src: UI_SVG_SEAL_BLUE, imageFit: "contain" },
      { kind: "text", name: "Hdr", dx: 60, dy: vy(22, 28, 12, 1.2), width: 200, height: 16, text: "SIGNED WITH SELFIE", fontFamily: "JetBrains Mono", fontSize: 11, fontWeight: 700, fill: "#1D4ED8" },
      { kind: "rect", name: "Cert Pill", dx: 268, dy: 24, width: 96, height: 24, fill: "#ECFDF5", cornerRadius: 12 },
      { kind: "text", name: "Cert Txt", dx: 268, dy: vy(24, 24, 10, 1.15), width: 96, height: 14, text: "VALID CERT", fontFamily: "JetBrains Mono", fontSize: 10, fontWeight: 700, fill: "#059669", textAlign: "center", lineHeight: 1.15 },
      { kind: "image", name: "Signature", dx: 24, dy: 60, width: 220, height: 60, src: UI_SVG_SIGNATURE, imageFit: "contain" },
      { kind: "line", name: "Line", dx: 24, dy: 128, width: 340, height: 1, strokeColor: "#E2E8F0", strokeWidth: 1.5 },
      { kind: "text", name: "Signer", dx: 24, dy: 140, width: 220, height: 20, text: "Amalia Putri, S.Kom.", fontFamily: "Plus Jakarta Sans", fontSize: 15, fontWeight: 700, fill: "#0F172A" },
      { kind: "text", name: "Role", dx: 24, dy: 162, width: 220, height: 16, text: "VP Product · 26 Des 2026 08:12 WIB", fontFamily: "DM Sans", fontSize: 11, fontWeight: 500, fill: "#64748B" },
      { kind: "text", name: "Serial", dx: 246, dy: 162, width: 118, height: 16, text: "ID: PRV-88412A", fontFamily: "JetBrains Mono", fontSize: 10, fontWeight: 600, fill: "#94A3B8", textAlign: "right" },
    ],
  },
  {
    id: "ui_bio_emeterai_stamp",
    name: "e-Meterai & QR Seal Card",
    category: "Biometrik & e-KYC",
    level: "Simple",
    description: "Kartu prangko digital e-Meterai Rp 10.000 dengan QR verifikasi dan nomor seri unik.",
    tags: ["emeterai", "meterai", "stamp", "privy", "qr", "dokumen", "pajak", "verified"],
    previewBg: "#F1F5F9",
    boxWidth: 340,
    boxHeight: 156,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 340, height: 156, fill: "#FFFFFF", strokeColor: "#BFDBFE", strokeWidth: 1.5, cornerRadius: 20, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.06)", shadowBlur: 16, shadowOffsetY: 6 },
      { kind: "image", name: "eMeterai", dx: 24, dy: 24, width: 108, height: 108, src: UI_SVG_EMETERAI, imageFit: "contain" },
      { kind: "image", name: "QR", dx: 148, dy: 24, width: 64, height: 64, src: UI_SVG_QR_DARK, imageFit: "contain" },
      { kind: "text", name: "Hdr", dx: 222, dy: 28, width: 96, height: 18, text: "e-METERAI", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 800, fill: "#1E3A8A" },
      { kind: "rect", name: "St", dx: 222, dy: 52, width: 88, height: 22, fill: "#ECFDF5", cornerRadius: 11 },
      { kind: "text", name: "St Txt", dx: 222, dy: vy(52, 22, 10, 1.15), width: 88, height: 14, text: "✓ TERPASANG", fontFamily: "JetBrains Mono", fontSize: 9, fontWeight: 700, fill: "#059669", textAlign: "center", lineHeight: 1.15 },
      { kind: "text", name: "SerLbl", dx: 148, dy: 100, width: 168, height: 14, text: "SERIAL NUMBER", fontFamily: "DM Sans", fontSize: 10, fontWeight: 700, letterSpacing: 1, fill: "#94A3B8" },
      { kind: "text", name: "SerVal", dx: 148, dy: 116, width: 168, height: 16, text: "SN-EM26-9942-81A", fontFamily: "JetBrains Mono", fontSize: 12, fontWeight: 700, fill: "#0F172A" },
    ],
  },
  {
    id: "ui_bio_sign_audit_trail",
    name: "Document Audit Trail Card",
    category: "Biometrik & e-KYC",
    level: "Advance",
    description: "Timeline audit trail legal lengkap dengan status tanda tangan, IP address, timestamp & hash SHA-256.",
    tags: ["audit", "trail", "timeline", "privy", "vida", "dokumen", "log", "sha256", "legal"],
    previewBg: "#F1F5F9",
    boxWidth: 420,
    boxHeight: 284,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 420, height: 284, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1.5, cornerRadius: 22, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.08)", shadowBlur: 18, shadowOffsetY: 8 },
      { kind: "text", name: "Title", dx: 24, dy: 24, width: 250, height: 22, text: "Certificate Audit Trail", fontFamily: "Plus Jakarta Sans", fontSize: 17, fontWeight: 700, fill: "#0F172A" },
      { kind: "rect", name: "Pill", dx: 300, dy: 22, width: 96, height: 24, fill: "#EFF6FF", cornerRadius: 12 },
      { kind: "text", name: "Pill Txt", dx: 300, dy: vy(22, 24, 10, 1.15), width: 96, height: 14, text: "VERIFIED LOG", fontFamily: "JetBrains Mono", fontSize: 10, fontWeight: 700, fill: "#2563EB", textAlign: "center", lineHeight: 1.15 },
      { kind: "line", name: "Track", dx: 34, dy: 74, width: 2, height: 130, strokeColor: "#E2E8F0", strokeWidth: 2 },
      // Step 1
      { kind: "circle", name: "D1", dx: 26, dy: 66, width: 18, height: 18, fill: "#10B981" },
      { kind: "text", name: "D1T", dx: 26, dy: vy(66, 18, 10, 1.1), width: 18, height: 12, text: "✓", fontFamily: "DM Sans", fontSize: 10, fontWeight: 800, fill: "#FFFFFF", textAlign: "center", lineHeight: 1.1 },
      { kind: "text", name: "S1", dx: 56, dy: 64, width: 220, height: 18, text: "Dokumen Diunggah", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 700, fill: "#0F172A" },
      { kind: "text", name: "T1", dx: 280, dy: 65, width: 116, height: 16, text: "08:05 WIB", fontFamily: "JetBrains Mono", fontSize: 10, fontWeight: 600, fill: "#64748B", textAlign: "right" },
      { kind: "text", name: "M1", dx: 56, dy: 83, width: 320, height: 14, text: "IP 103.42.19.8 · Kontrak_Kerja_2026.pdf", fontFamily: "DM Sans", fontSize: 11, fontWeight: 500, fill: "#64748B" },
      // Step 2
      { kind: "circle", name: "D2", dx: 26, dy: 112, width: 18, height: 18, fill: "#10B981" },
      { kind: "text", name: "D2T", dx: 26, dy: vy(112, 18, 10, 1.1), width: 18, height: 12, text: "✓", fontFamily: "DM Sans", fontSize: 10, fontWeight: 800, fill: "#FFFFFF", textAlign: "center", lineHeight: 1.1 },
      { kind: "text", name: "S2", dx: 56, dy: 110, width: 220, height: 18, text: "Biometric Selfie Match (98.4%)", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 700, fill: "#0F172A" },
      { kind: "text", name: "T2", dx: 280, dy: 111, width: 116, height: 16, text: "08:11 WIB", fontFamily: "JetBrains Mono", fontSize: 10, fontWeight: 600, fill: "#64748B", textAlign: "right" },
      { kind: "text", name: "M2", dx: 56, dy: 129, width: 320, height: 14, text: "Amalia Putri · Liveness Check Passed", fontFamily: "DM Sans", fontSize: 11, fontWeight: 500, fill: "#64748B" },
      // Step 3
      { kind: "circle", name: "D3", dx: 26, dy: 158, width: 18, height: 18, fill: "#2563EB" },
      { kind: "text", name: "D3T", dx: 26, dy: vy(158, 18, 10, 1.1), width: 18, height: 12, text: "✓", fontFamily: "DM Sans", fontSize: 10, fontWeight: 800, fill: "#FFFFFF", textAlign: "center", lineHeight: 1.1 },
      { kind: "text", name: "S3", dx: 56, dy: 156, width: 220, height: 18, text: "Ditandatangani & e-Meterai", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 700, fill: "#0F172A" },
      { kind: "text", name: "T3", dx: 280, dy: 157, width: 116, height: 16, text: "08:12 WIB", fontFamily: "JetBrains Mono", fontSize: 10, fontWeight: 600, fill: "#2563EB", textAlign: "right" },
      { kind: "text", name: "M3", dx: 56, dy: 175, width: 320, height: 14, text: "PSrE Certified · Legally Binding", fontFamily: "DM Sans", fontSize: 11, fontWeight: 500, fill: "#64748B" },
      // Hash footer
      { kind: "rect", name: "Hash Box", dx: 24, dy: 214, width: 372, height: 46, fill: "#F8FAFC", strokeColor: "#E2E8F0", strokeWidth: 1, cornerRadius: 12 },
      { kind: "text", name: "Hash Lbl", dx: 38, dy: 222, width: 344, height: 12, text: "SHA-256 DOCUMENT FINGERPRINT", fontFamily: "DM Sans", fontSize: 9, fontWeight: 700, letterSpacing: 1, fill: "#94A3B8" },
      { kind: "text", name: "Hash Val", dx: 38, dy: 237, width: 344, height: 16, text: "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b", fontFamily: "JetBrains Mono", fontSize: 11, fontWeight: 600, fill: "#334155" },
    ],
  },
  {
    id: "ui_bio_fido2_passkey",
    name: "FIDO2 Passkey Login Card",
    category: "Biometrik & e-KYC",
    level: "Medium",
    description: "Kartu masuk tanpa password (passwordless) bergaya AsliLoginID / VIDA Auth.",
    tags: ["fido2", "passkey", "login", "passwordless", "biometrik", "asliri", "vida", "auth"],
    previewBg: "#0F172A",
    boxWidth: 360,
    boxHeight: 268,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 360, height: 268, fill: "#FFFFFF", cornerRadius: 24, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.22)", shadowBlur: 28, shadowOffsetY: 12 },
      { kind: "circle", name: "Halo", dx: 146, dy: 24, width: 68, height: 68, fill: "#EFF6FF" },
      { kind: "image", name: "Shield", dx: 160, dy: 38, width: 40, height: 40, src: UI_SVG_SHIELD_CHECK, imageFit: "contain" },
      { kind: "text", name: "Title", dx: 24, dy: 106, width: 312, height: 24, text: "Masuk Tanpa Password", fontFamily: "Plus Jakarta Sans", fontSize: 18, fontWeight: 800, fill: "#0F172A", textAlign: "center" },
      { kind: "text", name: "Sub", dx: 24, dy: 134, width: 312, height: 34, text: "Gunakan Passkey FIDO2 yang tersimpan aman\ndi perangkat Anda untuk login instan.", fontFamily: "DM Sans", fontSize: 12, fontWeight: 500, fill: "#64748B", textAlign: "center", lineHeight: 1.45 },
      { kind: "rect", name: "Primary CTA", dx: 24, dy: 186, width: 312, height: 44, fill: "#2563EB", cornerRadius: 14 },
      { kind: "text", name: "Primary Txt", dx: 24, dy: vy(186, 44, 13, 1.2), width: 312, height: 18, text: "Lanjutkan dengan Passkey  →", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 700, fill: "#FFFFFF", textAlign: "center" },
      { kind: "text", name: "Foot", dx: 24, dy: 238, width: 312, height: 14, text: "Dilindungi enkripsi WebAuthn / FIDO2", fontFamily: "DM Sans", fontSize: 11, fontWeight: 500, fill: "#94A3B8", textAlign: "center" },
    ],
  },
  {
    id: "ui_bio_doc_tamper_check",
    name: "ID Tampering & Forgery Check",
    category: "Biometrik & e-KYC",
    level: "Medium",
    description: "Laporan keaslian dokumen e-KTP: cek hologram, integritas font, foto tempelan & screen recapture.",
    tags: ["tamper", "forgery", "fake", "ktp", "advance", "fraud", "biometrik", "document"],
    previewBg: "#F1F5F9",
    boxWidth: 388,
    boxHeight: 236,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 388, height: 236, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1.5, cornerRadius: 20, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.06)", shadowBlur: 18, shadowOffsetY: 6 },
      { kind: "text", name: "Title", dx: 24, dy: vy(22, 26, 16, 1.2), width: 244, height: 22, text: "ID Authenticity Check", fontFamily: "Plus Jakarta Sans", fontSize: 16, fontWeight: 700, fill: "#0F172A" },
      { kind: "rect", name: "Badge", dx: 280, dy: 22, width: 84, height: 26, fill: "#ECFDF5", cornerRadius: 13 },
      { kind: "text", name: "Badge Txt", dx: 280, dy: vy(22, 26, 10, 1.15), width: 84, height: 14, text: "GENUINE", fontFamily: "JetBrains Mono", fontSize: 10, fontWeight: 700, fill: "#059669", textAlign: "center", lineHeight: 1.15 },
      { kind: "line", name: "D1", dx: 24, dy: 60, width: 340, height: 1, strokeColor: "#F1F5F9", strokeWidth: 1 },
      { kind: "text", name: "R1L", dx: 24, dy: 72, width: 220, height: 18, text: "Hologram & Watermark", fontFamily: "DM Sans", fontSize: 13, fontWeight: 600, fill: "#334155" },
      { kind: "text", name: "R1V", dx: 260, dy: 72, width: 104, height: 18, text: "✓  ASLI", fontFamily: "JetBrains Mono", fontSize: 11, fontWeight: 700, fill: "#059669", textAlign: "right" },
      { kind: "line", name: "D2", dx: 24, dy: 102, width: 340, height: 1, strokeColor: "#F1F5F9", strokeWidth: 1 },
      { kind: "text", name: "R2L", dx: 24, dy: 114, width: 220, height: 18, text: "Font & Layout Integrity", fontFamily: "DM Sans", fontSize: 13, fontWeight: 600, fill: "#334155" },
      { kind: "text", name: "R2V", dx: 260, dy: 114, width: 104, height: 18, text: "✓  VALID", fontFamily: "JetBrains Mono", fontSize: 11, fontWeight: 700, fill: "#059669", textAlign: "right" },
      { kind: "line", name: "D3", dx: 24, dy: 144, width: 340, height: 1, strokeColor: "#F1F5F9", strokeWidth: 1 },
      { kind: "text", name: "R3L", dx: 24, dy: 156, width: 220, height: 18, text: "Photo Splice / Tampering", fontFamily: "DM Sans", fontSize: 13, fontWeight: 600, fill: "#334155" },
      { kind: "text", name: "R3V", dx: 260, dy: 156, width: 104, height: 18, text: "0.2% RISK", fontFamily: "JetBrains Mono", fontSize: 11, fontWeight: 700, fill: "#2563EB", textAlign: "right" },
      { kind: "line", name: "D4", dx: 24, dy: 186, width: 340, height: 1, strokeColor: "#F1F5F9", strokeWidth: 1 },
      { kind: "text", name: "R4L", dx: 24, dy: 198, width: 220, height: 18, text: "Screen Recapture Detect", fontFamily: "DM Sans", fontSize: 13, fontWeight: 600, fill: "#334155" },
      { kind: "text", name: "R4V", dx: 260, dy: 198, width: 104, height: 18, text: "NEGATIVE", fontFamily: "JetBrains Mono", fontSize: 11, fontWeight: 700, fill: "#059669", textAlign: "right" },
    ],
  },
  {
    id: "ui_bio_otp_wa_verify",
    name: "OTP & WhatsApp Verification",
    category: "Biometrik & e-KYC",
    level: "Simple",
    description: "Kartu input kode OTP 6 digit dengan timer hitung mundur & opsi verifikasi via WhatsApp.",
    tags: ["otp", "whatsapp", "sms", "verify", "code", "biometrik", "login", "2fa"],
    previewBg: "#F1F5F9",
    boxWidth: 368,
    boxHeight: 212,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 368, height: 212, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1.5, cornerRadius: 22, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.08)", shadowBlur: 18, shadowOffsetY: 8 },
      { kind: "text", name: "Title", dx: 24, dy: 24, width: 210, height: 22, text: "Verifikasi Kode OTP", fontFamily: "Plus Jakarta Sans", fontSize: 16, fontWeight: 700, fill: "#0F172A" },
      { kind: "rect", name: "WA Pill", dx: 248, dy: 22, width: 96, height: 24, fill: "#ECFDF5", cornerRadius: 12 },
      { kind: "text", name: "WA Txt", dx: 248, dy: vy(22, 24, 10, 1.15), width: 96, height: 14, text: "WHATSAPP", fontFamily: "JetBrains Mono", fontSize: 10, fontWeight: 700, fill: "#059669", textAlign: "center", lineHeight: 1.15 },
      { kind: "text", name: "Sub", dx: 24, dy: 50, width: 320, height: 16, text: "Kode 6 digit dikirim ke +62 812-****-8841", fontFamily: "DM Sans", fontSize: 12, fontWeight: 500, fill: "#64748B" },
      ...["4", "8", "2", "9", "•", "•"].flatMap((digit, i) => {
        const bx = 24 + i * 55;
        const filled = digit !== "•";
        return [
          { kind: "rect" as const, name: `Box ${i + 1}`, dx: bx, dy: 82, width: 45, height: 52, fill: filled ? "#F8FAFC" : "#FFFFFF", strokeColor: i === 4 ? "#2563EB" : filled ? "#CBD5E1" : "#E2E8F0", strokeWidth: i === 4 ? 2 : 1.5, cornerRadius: 12 },
          { kind: "text" as const, name: `Dig ${i + 1}`, dx: bx, dy: vy(82, 52, 22, 1.15), width: 45, height: 26, text: digit, fontFamily: "JetBrains Mono", fontSize: 22, fontWeight: 800, fill: filled ? "#0F172A" : "#CBD5E1", textAlign: "center" as const, lineHeight: 1.15 },
        ];
      }),
      { kind: "text", name: "Timer", dx: 24, dy: 158, width: 170, height: 16, text: "Berlaku 01:42 lagi", fontFamily: "JetBrains Mono", fontSize: 11, fontWeight: 600, fill: "#64748B" },
      { kind: "text", name: "Resend", dx: 204, dy: 158, width: 140, height: 16, text: "Kirim Ulang Kode", fontFamily: "Plus Jakarta Sans", fontSize: 12, fontWeight: 700, fill: "#2563EB", textAlign: "right" },
    ],
  },
  {
    id: "ui_bio_data_consent",
    name: "UU PDP Biometric Consent",
    category: "Biometrik & e-KYC",
    level: "Medium",
    description: "Dialog persetujuan pemrosesan data pribadi biometrik sesuai regulasi UU PDP Indonesia.",
    tags: ["consent", "privacy", "pdp", "uu pdp", "biometrik", "legal", "modal", "checklist"],
    previewBg: "#0F172A",
    boxWidth: 388,
    boxHeight: 264,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 388, height: 264, fill: "#FFFFFF", cornerRadius: 24, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.22)", shadowBlur: 28, shadowOffsetY: 12 },
      { kind: "text", name: "Title", dx: 24, dy: 24, width: 340, height: 24, text: "Persetujuan Data Biometrik", fontFamily: "Plus Jakarta Sans", fontSize: 18, fontWeight: 800, fill: "#0F172A" },
      { kind: "text", name: "Sub", dx: 24, dy: 52, width: 340, height: 34, text: "Sesuai UU PDP No. 27/2022, data wajah & KTP hanya digunakan untuk verifikasi identitas Anda.", fontFamily: "DM Sans", fontSize: 12, fontWeight: 500, fill: "#64748B", lineHeight: 1.45 },
      { kind: "rect", name: "C1", dx: 24, dy: 102, width: 20, height: 20, fill: "#10B981", cornerRadius: 6 },
      { kind: "text", name: "C1T", dx: 24, dy: vy(102, 20, 12, 1.1), width: 20, height: 14, text: "✓", fontFamily: "DM Sans", fontSize: 12, fontWeight: 800, fill: "#FFFFFF", textAlign: "center", lineHeight: 1.1 },
      { kind: "text", name: "L1", dx: 54, dy: 103, width: 310, height: 18, text: "Saya menyetujui pencocokan wajah & NIK", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#1E293B" },
      { kind: "rect", name: "C2", dx: 24, dy: 136, width: 20, height: 20, fill: "#10B981", cornerRadius: 6 },
      { kind: "text", name: "C2T", dx: 24, dy: vy(136, 20, 12, 1.1), width: 20, height: 14, text: "✓", fontFamily: "DM Sans", fontSize: 12, fontWeight: 800, fill: "#FFFFFF", textAlign: "center", lineHeight: 1.1 },
      { kind: "text", name: "L2", dx: 54, dy: 137, width: 310, height: 18, text: "Data dienkripsi end-to-end (AES-256)", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#1E293B" },
      { kind: "rect", name: "Agree CTA", dx: 24, dy: 196, width: 340, height: 44, fill: "#0F172A", cornerRadius: 14 },
      { kind: "text", name: "Agree Txt", dx: 24, dy: vy(196, 44, 13, 1.2), width: 340, height: 18, text: "Setuju & Lanjutkan Scan  →", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 700, fill: "#FFFFFF", textAlign: "center" },
    ],
  },
  {
    id: "ui_bio_deepfake_radar",
    name: "Deepfake & Spoof Alert",
    category: "Biometrik & e-KYC",
    level: "Simple",
    description: "Peringatan keamanan dark mode saat terdeteksi serangan spoofing, topeng, atau screen replay.",
    tags: ["deepfake", "spoof", "fraud", "alert", "security", "advance", "warning", "dark"],
    previewBg: "#020617",
    boxWidth: 400,
    boxHeight: 144,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 400, height: 144, fill: "#1C1014", strokeColor: "#991B1B", strokeWidth: 1.5, cornerRadius: 20 },
      { kind: "circle", name: "Icon Bg", dx: 24, dy: 24, width: 44, height: 44, fill: "#7F1D1D" },
      { kind: "text", name: "Icon", dx: 24, dy: vy(24, 44, 20, 1.1), width: 44, height: 22, text: "▲", fontFamily: "DM Sans", fontSize: 18, fontWeight: 800, fill: "#FDA4AF", textAlign: "center", lineHeight: 1.1 },
      { kind: "text", name: "Title", dx: 84, dy: 24, width: 204, height: 20, text: "Screen Replay Terdeteksi", fontFamily: "Plus Jakarta Sans", fontSize: 15, fontWeight: 700, fill: "#FEE2E2" },
      { kind: "rect", name: "Conf Pill", dx: 296, dy: 22, width: 80, height: 24, fill: "#991B1B", cornerRadius: 12 },
      { kind: "text", name: "Conf Txt", dx: 296, dy: vy(22, 24, 10, 1.15), width: 80, height: 14, text: "94% RISK", fontFamily: "JetBrains Mono", fontSize: 10, fontWeight: 700, fill: "#FECACA", textAlign: "center", lineHeight: 1.15 },
      { kind: "text", name: "Desc", dx: 84, dy: 48, width: 292, height: 34, text: "Terindikasi foto dari layar perangkat lain / deepfake injection. Akses ditahan untuk review manual.", fontFamily: "DM Sans", fontSize: 11, fontWeight: 500, fill: "#FCA5A5", lineHeight: 1.4 },
      { kind: "rect", name: "Btn", dx: 84, dy: 94, width: 148, height: 28, fill: "#DC2626", cornerRadius: 10 },
      { kind: "text", name: "Btn Txt", dx: 84, dy: vy(94, 28, 11, 1.15), width: 148, height: 16, text: "Review Manual →", fontFamily: "Plus Jakarta Sans", fontSize: 11, fontWeight: 700, fill: "#FFFFFF", textAlign: "center", lineHeight: 1.15 },
    ],
  },
  {
    id: "ui_bio_aml_watchlist",
    name: "AML & PEP Screening Summary",
    category: "Biometrik & e-KYC",
    level: "Medium",
    description: "Ringkasan kepatuhan AML, sanksi internasional, dan PEP watchlist bergaya ADVANCE.AI.",
    tags: ["aml", "pep", "watchlist", "sanctions", "compliance", "advance", "kyb", "risk"],
    previewBg: "#F1F5F9",
    boxWidth: 388,
    boxHeight: 196,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 388, height: 196, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1.5, cornerRadius: 20, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.06)", shadowBlur: 18, shadowOffsetY: 6 },
      { kind: "text", name: "Title", dx: 24, dy: vy(22, 26, 16, 1.2), width: 224, height: 22, text: "AML & Watchlist Screen", fontFamily: "Plus Jakarta Sans", fontSize: 16, fontWeight: 700, fill: "#0F172A" },
      { kind: "rect", name: "Pill", dx: 266, dy: 22, width: 98, height: 26, fill: "#ECFDF5", cornerRadius: 13 },
      { kind: "text", name: "Pill Txt", dx: 266, dy: vy(22, 26, 10, 1.15), width: 98, height: 14, text: "ALL CLEAR", fontFamily: "JetBrains Mono", fontSize: 10, fontWeight: 700, fill: "#059669", textAlign: "center", lineHeight: 1.15 },
      { kind: "rect", name: "G1", dx: 24, dy: 64, width: 162, height: 50, fill: "#F8FAFC", strokeColor: "#E2E8F0", strokeWidth: 1, cornerRadius: 12 },
      { kind: "text", name: "G1K", dx: 38, dy: 73, width: 134, height: 14, text: "Global Sanctions", fontFamily: "DM Sans", fontSize: 11, fontWeight: 500, fill: "#64748B" },
      { kind: "text", name: "G1V", dx: 38, dy: 90, width: 134, height: 16, text: "✓ Clear (0 hits)", fontFamily: "Plus Jakarta Sans", fontSize: 12, fontWeight: 700, fill: "#059669" },
      { kind: "rect", name: "G2", dx: 202, dy: 64, width: 162, height: 50, fill: "#F8FAFC", strokeColor: "#E2E8F0", strokeWidth: 1, cornerRadius: 12 },
      { kind: "text", name: "G2K", dx: 216, dy: 73, width: 134, height: 14, text: "PEP Status", fontFamily: "DM Sans", fontSize: 11, fontWeight: 500, fill: "#64748B" },
      { kind: "text", name: "G2V", dx: 216, dy: 90, width: 134, height: 16, text: "✓ Not Listed", fontFamily: "Plus Jakarta Sans", fontSize: 12, fontWeight: 700, fill: "#059669" },
      { kind: "rect", name: "G3", dx: 24, dy: 124, width: 162, height: 48, fill: "#F8FAFC", strokeColor: "#E2E8F0", strokeWidth: 1, cornerRadius: 12 },
      { kind: "text", name: "G3K", dx: 38, dy: 132, width: 134, height: 14, text: "Adverse Media", fontFamily: "DM Sans", fontSize: 11, fontWeight: 500, fill: "#64748B" },
      { kind: "text", name: "G3V", dx: 38, dy: 149, width: 134, height: 16, text: "✓ Low Exposure", fontFamily: "Plus Jakarta Sans", fontSize: 12, fontWeight: 700, fill: "#059669" },
      { kind: "rect", name: "G4", dx: 202, dy: 124, width: 162, height: 48, fill: "#EFF6FF", strokeColor: "#BFDBFE", strokeWidth: 1, cornerRadius: 12 },
      { kind: "text", name: "G4K", dx: 216, dy: 132, width: 134, height: 14, text: "Overall Risk Score", fontFamily: "DM Sans", fontSize: 11, fontWeight: 500, fill: "#1D4ED8" },
      { kind: "text", name: "G4V", dx: 216, dy: 149, width: 134, height: 16, text: "12 / 100 · LOW", fontFamily: "JetBrains Mono", fontSize: 12, fontWeight: 700, fill: "#1E3A8A" },
    ],
  },

  // ====================================================
  // 2. TICKETING & BOOKING (12 TEMPLATES)
  // ====================================================
  {
    id: "ui_tkt_issued_receipt",
    name: "E-Ticket Issued Receipt",
    category: "Ticketing & Booking",
    level: "Advance",
    description: "Kartu e-ticket sukses terbit lengkap dengan garis sobek, detail transaksi & barcode.",
    tags: ["ticket", "tiket", "receipt", "eticket", "barcode", "issued", "payment", "booking"],
    previewBg: "#E2E8F0",
    boxWidth: 360,
    boxHeight: 540,
    layers: [
      { kind: "rect", name: "Ticket Card", dx: 0, dy: 0, width: 360, height: 540, fill: "#FFFFFF", cornerRadius: 24, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.12)", shadowBlur: 26, shadowOffsetY: 12 },
      { kind: "circle", name: "Success Ring", dx: 148, dy: 28, width: 64, height: 64, fill: "#ECFDF5" },
      { kind: "circle", name: "Success Core", dx: 158, dy: 38, width: 44, height: 44, fill: "#10B981" },
      { kind: "text", name: "Success Tick", dx: 158, dy: 47, width: 44, height: 26, text: "✓", fontFamily: "Plus Jakarta Sans", fontSize: 22, fontWeight: 800, fill: "#FFFFFF", textAlign: "center" },
      { kind: "text", name: "Thank You", dx: 24, dy: 108, width: 312, height: 28, text: "Thank you!", fontFamily: "Plus Jakarta Sans", fontSize: 24, fontWeight: 800, fill: "#0F172A", textAlign: "center" },
      { kind: "text", name: "Issued Msg", dx: 24, dy: 140, width: 312, height: 20, text: "Your ticket has been issued successfully", fontFamily: "DM Sans", fontSize: 13, fontWeight: 500, fill: "#64748B", textAlign: "center" },
      { kind: "line", name: "Tear Line", dx: 22, dy: 184, width: 316, height: 2, strokeColor: "#CBD5E1", strokeWidth: 2, strokeStyle: "dashed" },
      { kind: "circle", name: "Notch Left", dx: -14, dy: 170, width: 28, height: 28, fill: "#E2E8F0" },
      { kind: "circle", name: "Notch Right", dx: 346, dy: 170, width: 28, height: 28, fill: "#E2E8F0" },
      { kind: "text", name: "Lbl ID", dx: 28, dy: 208, width: 150, height: 16, text: "TICKET ID", fontFamily: "DM Sans", fontSize: 10, fontWeight: 700, letterSpacing: 1.2, fill: "#94A3B8" },
      { kind: "text", name: "Val ID", dx: 28, dy: 226, width: 170, height: 20, text: "0120034399434", fontFamily: "JetBrains Mono", fontSize: 13, fontWeight: 700, fill: "#0F172A" },
      { kind: "text", name: "Lbl Amt", dx: 210, dy: 208, width: 122, height: 16, text: "AMOUNT", fontFamily: "DM Sans", fontSize: 10, fontWeight: 700, letterSpacing: 1.2, fill: "#94A3B8", textAlign: "right" },
      { kind: "text", name: "Val Amt", dx: 210, dy: 226, width: 122, height: 20, text: "Rp 350.000", fontFamily: "Plus Jakarta Sans", fontSize: 15, fontWeight: 800, fill: "#0F172A", textAlign: "right" },
      { kind: "text", name: "Lbl Date", dx: 28, dy: 266, width: 260, height: 16, text: "DATE & TIME", fontFamily: "DM Sans", fontSize: 10, fontWeight: 700, letterSpacing: 1.2, fill: "#94A3B8" },
      { kind: "text", name: "Val Date", dx: 28, dy: 284, width: 304, height: 20, text: "19 Jun 2026  ·  10:15 WIB", fontFamily: "DM Sans", fontSize: 14, fontWeight: 600, fill: "#0F172A" },
      { kind: "rect", name: "Payment Box", dx: 28, dy: 326, width: 304, height: 64, fill: "#F8FAFC", strokeColor: "#E2E8F0", strokeWidth: 1, cornerRadius: 14 },
      { kind: "circle", name: "MC Red", dx: 44, dy: 346, width: 24, height: 24, fill: "#EB001B" },
      { kind: "circle", name: "MC Amber", dx: 58, dy: 346, width: 24, height: 24, fill: "#F79E1B", opacity: 0.9 },
      { kind: "text", name: "Card Name", dx: 94, dy: 339, width: 200, height: 18, text: "Mastercard Corporate", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 700, fill: "#0F172A" },
      { kind: "text", name: "Card Last4", dx: 94, dy: 360, width: 200, height: 18, text: "••••  ••••  ••••  8237", fontFamily: "JetBrains Mono", fontSize: 12, fontWeight: 500, fill: "#64748B" },
      { kind: "line", name: "Bottom Tear", dx: 22, dy: 416, width: 316, height: 2, strokeColor: "#CBD5E1", strokeWidth: 2, strokeStyle: "dashed" },
      { kind: "image", name: "Barcode", dx: 28, dy: 438, width: 304, height: 62, src: UI_SVG_BARCODE, imageFit: "contain" },
      { kind: "text", name: "Barcode Num", dx: 28, dy: 506, width: 304, height: 16, text: "0120 0343 9943 4823", fontFamily: "JetBrains Mono", fontSize: 11, fontWeight: 600, letterSpacing: 2, fill: "#64748B", textAlign: "center" },
    ],
  },
  {
    id: "ui_tkt_boarding_pass",
    name: "Flight Boarding Pass",
    category: "Ticketing & Booking",
    level: "Advance",
    description: "Boarding pass penerbangan modern dengan header coral, rute CGK→KIX, gate, seat & QR code.",
    tags: ["boarding pass", "flight", "pesawat", "tiket", "ticket", "qr", "travel", "airport"],
    previewBg: "#F1F5F9",
    boxWidth: 370,
    boxHeight: 420,
    layers: [
      { kind: "rect", name: "Top Coral Shell", dx: 0, dy: 0, width: 370, height: 218, fill: { type: "linear", color: "#F45B3C", gradientFrom: "#F96846", gradientTo: "#E64628", gradientAngle: 145 }, cornerRadius: 24 },
      { kind: "rect", name: "Bottom White Stub", dx: 0, dy: 204, width: 370, height: 216, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1, cornerRadius: 24, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.12)", shadowBlur: 24, shadowOffsetY: 12 },
      { kind: "text", name: "Flight Code", dx: 24, dy: 22, width: 150, height: 20, text: "Flight GA 884", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 700, fill: "#FFFFFF" },
      { kind: "rect", name: "Checked Pill", dx: 244, dy: 18, width: 102, height: 26, fill: "#FFFFFF", cornerRadius: 13 },
      { kind: "text", name: "Checked Txt", dx: 244, dy: vy(18, 26, 11), width: 102, height: 14, text: "✓ Checked in", fontFamily: "DM Sans", fontSize: 11, fontWeight: 700, fill: "#10B981", textAlign: "center" },
      { kind: "text", name: "Subtitle", dx: 24, dy: 46, width: 200, height: 16, text: "BOARDING PASS · ECONOMY", fontFamily: "DM Sans", fontSize: 10, fontWeight: 700, letterSpacing: 1.5, fill: "rgba(255,255,255,0.8)" },
      { kind: "text", name: "Origin Code", dx: 24, dy: 82, width: 110, height: 48, text: "CGK", fontFamily: "Plus Jakarta Sans", fontSize: 40, fontWeight: 800, fill: "#FFFFFF" },
      { kind: "text", name: "Plane Icon", dx: 144, dy: 92, width: 82, height: 30, text: "— ✈ —", fontFamily: "DM Sans", fontSize: 20, fontWeight: 700, fill: "#FFFFFF", textAlign: "center" },
      { kind: "text", name: "Dest Code", dx: 236, dy: 82, width: 110, height: 48, text: "KIX", fontFamily: "Plus Jakarta Sans", fontSize: 40, fontWeight: 800, fill: "#FFFFFF", textAlign: "right" },
      { kind: "text", name: "Dep Time", dx: 24, dy: 138, width: 130, height: 22, text: "00:35 WIB", fontFamily: "JetBrains Mono", fontSize: 14, fontWeight: 700, fill: "#FFFFFF" },
      { kind: "text", name: "Duration", dx: 130, dy: 140, width: 110, height: 18, text: "7j 15m · Direct", fontFamily: "DM Sans", fontSize: 11, fontWeight: 600, fill: "rgba(255,255,255,0.85)", textAlign: "center" },
      { kind: "text", name: "Arr Time", dx: 226, dy: 138, width: 120, height: 22, text: "07:50 JST", fontFamily: "JetBrains Mono", fontSize: 14, fontWeight: 700, fill: "#FFFFFF", textAlign: "right" },
      { kind: "line", name: "Perforation", dx: 24, dy: 204, width: 322, height: 2, strokeColor: "#E2E8F0", strokeWidth: 2, strokeStyle: "dashed" },
      { kind: "text", name: "Pax Lbl", dx: 24, dy: 226, width: 180, height: 14, text: "PASSENGER", fontFamily: "DM Sans", fontSize: 10, fontWeight: 700, letterSpacing: 1.2, fill: "#94A3B8" },
      { kind: "text", name: "Pax Val", dx: 24, dy: 244, width: 200, height: 22, text: "Raka Pratama", fontFamily: "Plus Jakarta Sans", fontSize: 16, fontWeight: 700, fill: "#0F172A" },
      { kind: "text", name: "Seat Lbl", dx: 24, dy: 288, width: 64, height: 14, text: "SEAT", fontFamily: "DM Sans", fontSize: 10, fontWeight: 700, letterSpacing: 1.2, fill: "#94A3B8" },
      { kind: "text", name: "Seat Val", dx: 24, dy: 306, width: 64, height: 26, text: "23A", fontFamily: "Plus Jakarta Sans", fontSize: 20, fontWeight: 800, fill: "#0F172A" },
      { kind: "text", name: "Gate Lbl", dx: 100, dy: 288, width: 64, height: 14, text: "GATE", fontFamily: "DM Sans", fontSize: 10, fontWeight: 700, letterSpacing: 1.2, fill: "#94A3B8" },
      { kind: "text", name: "Gate Val", dx: 100, dy: 306, width: 64, height: 26, text: "14", fontFamily: "Plus Jakarta Sans", fontSize: 20, fontWeight: 800, fill: "#0F172A" },
      { kind: "text", name: "Board Lbl", dx: 170, dy: 288, width: 84, height: 14, text: "BOARDING", fontFamily: "DM Sans", fontSize: 10, fontWeight: 700, letterSpacing: 1.2, fill: "#94A3B8" },
      { kind: "text", name: "Board Val", dx: 170, dy: 306, width: 84, height: 26, text: "23:55", fontFamily: "JetBrains Mono", fontSize: 18, fontWeight: 800, fill: "#F45B3C" },
      { kind: "image", name: "Boarding QR", dx: 256, dy: 230, width: 92, height: 92, src: UI_SVG_QR_DARK, imageFit: "contain" },
      { kind: "text", name: "Gate Note", dx: 24, dy: 374, width: 322, height: 22, text: "Tunjukkan QR & Face ID pada gerbang keberangkatan", fontFamily: "DM Sans", fontSize: 11, fontWeight: 500, fill: "#64748B", textAlign: "center" },
    ],
  },
  {
    id: "ui_tkt_seat_selector",
    name: "Cinema & Event Seat Selector",
    category: "Ticketing & Booking",
    level: "Advance",
    description: "UI pemilihan kursi event/bioskop dengan strip tanggal, status kursi & ringkasan checkout.",
    tags: ["seat", "kursi", "cinema", "bioskop", "event", "ticketing", "checkout", "booking"],
    previewBg: "#E2E8F0",
    boxWidth: 680,
    boxHeight: 440,
    layers: buildSeatMapLayers(),
  },
  {
    id: "ui_tkt_vip_concert",
    name: "Concert VIP Pass Ticket",
    category: "Ticketing & Booking",
    level: "Advance",
    description: "Tiket VIP konser/festival tema gelap dengan aksen coral, info gate/row/seat & QR.",
    tags: ["concert", "konser", "vip", "event", "ticket", "tiket", "pass", "dark", "qr"],
    previewBg: "#020617",
    boxWidth: 540,
    boxHeight: 220,
    layers: [
      { kind: "rect", name: "Pass Base", dx: 0, dy: 0, width: 540, height: 220, fill: "#0F172A", strokeColor: "#334155", strokeWidth: 1.5, cornerRadius: 24 },
      { kind: "rect", name: "Left Accent", dx: 0, dy: 0, width: 16, height: 220, fill: "#FF5364", cornerRadius: 8 },
      { kind: "rect", name: "VIP Badge", dx: 36, dy: 24, width: 112, height: 26, fill: "#FF5364", cornerRadius: 13 },
      { kind: "text", name: "VIP Text", dx: 36, dy: vy(24, 26, 10), width: 112, height: 14, text: "VIP ALL ACCESS", fontFamily: "JetBrains Mono", fontSize: 10, fontWeight: 800, fill: "#FFFFFF", textAlign: "center" },
      { kind: "text", name: "Event Title", dx: 36, dy: 64, width: 310, height: 48, text: "JAKARTA SOUND FEST", fontFamily: "Plus Jakarta Sans", fontSize: 26, fontWeight: 800, fill: "#FFFFFF" },
      { kind: "text", name: "Venue", dx: 36, dy: 104, width: 310, height: 20, text: "GBK Main Stadium  ·  28 Nov 2026 · 19:00", fontFamily: "DM Sans", fontSize: 12, fontWeight: 500, fill: "#94A3B8" },
      { kind: "text", name: "Gate Lbl", dx: 36, dy: 146, width: 76, height: 14, text: "GATE", fontFamily: "DM Sans", fontSize: 10, fontWeight: 700, fill: "#64748B" },
      { kind: "text", name: "Gate Val", dx: 36, dy: 164, width: 76, height: 24, text: "B2", fontFamily: "Plus Jakarta Sans", fontSize: 18, fontWeight: 800, fill: "#FFFFFF" },
      { kind: "text", name: "Row Lbl", dx: 126, dy: 146, width: 76, height: 14, text: "ROW", fontFamily: "DM Sans", fontSize: 10, fontWeight: 700, fill: "#64748B" },
      { kind: "text", name: "Row Val", dx: 126, dy: 164, width: 76, height: 24, text: "A", fontFamily: "Plus Jakarta Sans", fontSize: 18, fontWeight: 800, fill: "#FFFFFF" },
      { kind: "text", name: "Seat Lbl", dx: 214, dy: 146, width: 96, height: 14, text: "SEAT", fontFamily: "DM Sans", fontSize: 10, fontWeight: 700, fill: "#64748B" },
      { kind: "text", name: "Seat Val", dx: 214, dy: 164, width: 96, height: 24, text: "12 VIP", fontFamily: "Plus Jakarta Sans", fontSize: 18, fontWeight: 800, fill: "#FACC15" },
      { kind: "line", name: "Stub Divider", dx: 368, dy: 20, width: 2, height: 180, strokeColor: "#334155", strokeWidth: 2, strokeStyle: "dashed" },
      { kind: "image", name: "Ticket QR", dx: 394, dy: 34, width: 118, height: 118, src: UI_SVG_QR_DARK, imageFit: "contain", cornerRadius: 12 },
      { kind: "text", name: "Serial", dx: 386, dy: 166, width: 134, height: 18, text: "#JSF-2026-8821", fontFamily: "JetBrains Mono", fontSize: 11, fontWeight: 700, fill: "#94A3B8", textAlign: "center" },
    ],
  },
  {
    id: "ui_tkt_hotel_confirmed",
    name: "Booking Confirmed Card",
    category: "Ticketing & Booking",
    level: "Medium",
    description: "Kartu konfirmasi reservasi hotel/venue lengkap dengan status Confirmed & tombol detail.",
    tags: ["hotel", "venue", "booking", "confirmed", "tiket", "reservation", "travel"],
    previewBg: "#F1F5F9",
    boxWidth: 380,
    boxHeight: 180,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 380, height: 180, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1.5, cornerRadius: 22, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.08)", shadowBlur: 18, shadowOffsetY: 8 },
      { kind: "image", name: "Venue Thumb", dx: 20, dy: 20, width: 82, height: 82, src: UI_SVG_VENUE_THUMB, imageFit: "cover", cornerRadius: 14 },
      { kind: "text", name: "Title", dx: 116, dy: 22, width: 162, height: 22, text: "Grand Hyatt Resort", fontFamily: "Plus Jakarta Sans", fontSize: 15, fontWeight: 700, fill: "#0F172A" },
      { kind: "rect", name: "Conf Pill", dx: 282, dy: 20, width: 78, height: 24, fill: "#ECFDF5", cornerRadius: 12 },
      { kind: "text", name: "Conf Txt", dx: 282, dy: vy(20, 24, 10), width: 78, height: 14, text: "Confirmed", fontFamily: "DM Sans", fontSize: 10, fontWeight: 700, fill: "#059669", textAlign: "center" },
      { kind: "text", name: "Sub", dx: 116, dy: 48, width: 244, height: 18, text: "Nusa Dua · Deluxe Suite", fontFamily: "DM Sans", fontSize: 12, fontWeight: 500, fill: "#64748B" },
      { kind: "text", name: "Dates", dx: 116, dy: 74, width: 244, height: 20, text: "16 Mei – 23 Mei  ·  7 Malam", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 600, fill: "#334155" },
      { kind: "rect", name: "Detail CTA", dx: 20, dy: 118, width: 340, height: 42, fill: "#0F172A", cornerRadius: 12 },
      { kind: "text", name: "Detail Txt", dx: 20, dy: vy(118, 42, 13), width: 340, height: 18, text: "Lihat Detail Reservasi", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 700, fill: "#FFFFFF", textAlign: "center" },
    ],
  },
  {
    id: "ui_tkt_countdown",
    name: "Event Countdown Card",
    category: "Ticketing & Booking",
    level: "Simple",
    description: "Kartu hitung mundur keberangkatan atau acara dengan progress bar tersegmentasi.",
    tags: ["countdown", "days", "event", "travel", "ticketing", "widget"],
    previewBg: "#F1F5F9",
    boxWidth: 320,
    boxHeight: 134,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 320, height: 134, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1.5, cornerRadius: 20 },
      { kind: "text", name: "Days", dx: 22, dy: 18, width: 220, height: 34, text: "10 hari lagi", fontFamily: "Plus Jakarta Sans", fontSize: 26, fontWeight: 800, fill: "#0F172A" },
      { kind: "text", name: "Sub", dx: 22, dy: 56, width: 260, height: 18, text: "ASLI Tech Summit · Jakarta", fontFamily: "DM Sans", fontSize: 13, fontWeight: 500, fill: "#64748B" },
      { kind: "rect", name: "Seg1", dx: 22, dy: 94, width: 50, height: 10, fill: "#F45B3C", cornerRadius: 5 },
      { kind: "rect", name: "Seg2", dx: 78, dy: 94, width: 50, height: 10, fill: "#F45B3C", cornerRadius: 5 },
      { kind: "rect", name: "Seg3", dx: 134, dy: 94, width: 50, height: 10, fill: "#F45B3C", cornerRadius: 5 },
      { kind: "rect", name: "Seg4", dx: 190, dy: 94, width: 50, height: 10, fill: "#FED7AA", cornerRadius: 5 },
      { kind: "rect", name: "Seg5", dx: 246, dy: 94, width: 50, height: 10, fill: "#E2E8F0", cornerRadius: 5 },
    ],
  },
  {
    id: "ui_tkt_checkout_bar",
    name: "Order & Promo Checkout Bar",
    category: "Ticketing & Booking",
    level: "Medium",
    description: "Bar checkout transaksi cepat dengan metode pembayaran, voucher promo & total harga.",
    tags: ["checkout", "order", "promo", "payment", "tiket", "cart", "button"],
    previewBg: "#E2E8F0",
    boxWidth: 380,
    boxHeight: 146,
    layers: [
      { kind: "rect", name: "Bar Frame", dx: 0, dy: 0, width: 380, height: 146, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1.5, cornerRadius: 22, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.10)", shadowBlur: 20, shadowOffsetY: 8 },
      { kind: "circle", name: "Pay Icon", dx: 20, dy: 20, width: 32, height: 32, fill: "#EFF6FF" },
      { kind: "text", name: "Pay Sym", dx: 20, dy: vy(20, 32, 12), width: 32, height: 16, text: "Rp", fontFamily: "Plus Jakarta Sans", fontSize: 12, fontWeight: 800, fill: "#2563EB", textAlign: "center" },
      { kind: "text", name: "Pay Name", dx: 62, dy: 19, width: 150, height: 18, text: "ASLI Pay", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 700, fill: "#0F172A" },
      { kind: "text", name: "Pay Bal", dx: 62, dy: 37, width: 150, height: 16, text: "Saldo Rp 1.500.000", fontFamily: "DM Sans", fontSize: 11, fontWeight: 500, fill: "#64748B" },
      { kind: "rect", name: "Promo Pill", dx: 244, dy: 20, width: 116, height: 32, fill: "#FEF3C7", strokeColor: "#FDE68A", strokeWidth: 1, cornerRadius: 16 },
      { kind: "text", name: "Promo Txt", dx: 244, dy: vy(20, 32, 11), width: 116, height: 16, text: "Pakai Promo %", fontFamily: "DM Sans", fontSize: 11, fontWeight: 700, fill: "#B45309", textAlign: "center" },
      { kind: "rect", name: "Order CTA", dx: 20, dy: 76, width: 340, height: 50, fill: "#16A34A", cornerRadius: 25 },
      { kind: "text", name: "Order Left", dx: 42, dy: vy(76, 50, 15), width: 160, height: 20, text: "Pesan Tiket", fontFamily: "Plus Jakarta Sans", fontSize: 15, fontWeight: 700, fill: "#FFFFFF" },
      { kind: "text", name: "Order Price", dx: 200, dy: vy(76, 50, 15), width: 138, height: 20, text: "Rp 125.000 →", fontFamily: "Plus Jakarta Sans", fontSize: 15, fontWeight: 800, fill: "#FFFFFF", textAlign: "right" },
    ],
  },
  {
    id: "ui_tkt_queue_number",
    name: "Queue / Nomor Antrean Card",
    category: "Ticketing & Booking",
    level: "Simple",
    description: "Kartu tiket nomor antrean digital lengkap dengan loket dan estimasi waktu tunggu.",
    tags: ["antrean", "queue", "nomor", "loket", "tiket", "ticket", "kiosk"],
    previewBg: "#F1F5F9",
    boxWidth: 300,
    boxHeight: 228,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 300, height: 228, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1.5, cornerRadius: 22 },
      { kind: "text", name: "Kicker", dx: 20, dy: 20, width: 260, height: 16, text: "NOMOR ANTREAN DIGITAL", fontFamily: "DM Sans", fontSize: 11, fontWeight: 700, letterSpacing: 1.5, fill: "#64748B", textAlign: "center" },
      { kind: "text", name: "Big Number", dx: 20, dy: 48, width: 260, height: 74, text: "A-042", fontFamily: "Plus Jakarta Sans", fontSize: 62, fontWeight: 800, fill: "#0F172A", textAlign: "center" },
      { kind: "rect", name: "Status Pill", dx: 84, dy: 132, width: 132, height: 28, fill: "#EFF6FF", cornerRadius: 14 },
      { kind: "text", name: "Status Txt", dx: 84, dy: vy(132, 28, 11), width: 132, height: 14, text: "LOKET 3 · AKTIF", fontFamily: "JetBrains Mono", fontSize: 11, fontWeight: 700, fill: "#2563EB", textAlign: "center" },
      { kind: "line", name: "Divider", dx: 24, dy: 178, width: 252, height: 1, strokeColor: "#E2E8F0", strokeWidth: 1, strokeStyle: "dashed" },
      { kind: "text", name: "Est", dx: 20, dy: 192, width: 260, height: 18, text: "Estimasi tunggu: ~4 menit", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#64748B", textAlign: "center" },
    ],
  },
  {
    id: "ui_tkt_gate_validated",
    name: "Gate Check-In Validated",
    category: "Ticketing & Booking",
    level: "Medium",
    description: "Layar validasi pemindaian tiket di gerbang masuk dengan status hijau jelas.",
    tags: ["checkin", "check-in", "gate", "scanner", "valid", "tiket", "ticket", "event"],
    previewBg: "#064E3B",
    boxWidth: 340,
    boxHeight: 250,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 340, height: 250, fill: "#10B981", cornerRadius: 24 },
      { kind: "circle", name: "White Circle", dx: 132, dy: 24, width: 76, height: 76, fill: "#FFFFFF" },
      { kind: "text", name: "Check", dx: 132, dy: vy(24, 76, 38), width: 76, height: 44, text: "✓", fontFamily: "Plus Jakarta Sans", fontSize: 38, fontWeight: 800, fill: "#10B981", textAlign: "center" },
      { kind: "text", name: "Title", dx: 20, dy: 116, width: 300, height: 28, text: "TIKET VALID", fontFamily: "Plus Jakarta Sans", fontSize: 24, fontWeight: 800, letterSpacing: 1.5, fill: "#FFFFFF", textAlign: "center" },
      { kind: "text", name: "Sub", dx: 20, dy: 148, width: 300, height: 20, text: "Silakan masuk melalui Gate B2", fontFamily: "DM Sans", fontSize: 13, fontWeight: 600, fill: "#D1FAE5", textAlign: "center" },
      { kind: "rect", name: "Info Pill", dx: 24, dy: 184, width: 292, height: 42, fill: "rgba(15,23,42,0.22)", cornerRadius: 12 },
      { kind: "text", name: "Info Txt", dx: 24, dy: vy(184, 42, 12), width: 292, height: 16, text: "#TK-8821  ·  VIP Row A  ·  Seat 14", fontFamily: "JetBrains Mono", fontSize: 12, fontWeight: 700, fill: "#FFFFFF", textAlign: "center" },
    ],
  },
  {
    id: "ui_tkt_policy_protection",
    name: "Ticket Protection Summary",
    category: "Ticketing & Booking",
    level: "Advance",
    description: "Kartu ringkasan proteksi tiket / asuransi perjalanan dengan grid 2×2 dan daftar add-on.",
    tags: ["protection", "policy", "insurance", "asuransi", "tiket", "summary", "addons"],
    previewBg: "#F1F5F9",
    boxWidth: 400,
    boxHeight: 376,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 400, height: 376, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1.5, cornerRadius: 22, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.08)", shadowBlur: 18, shadowOffsetY: 8 },
      { kind: "rect", name: "Badge Icon", dx: 24, dy: 24, width: 44, height: 44, fill: "#EFF6FF", cornerRadius: 12 },
      { kind: "image", name: "Shield Icon", dx: 34, dy: 34, width: 24, height: 24, src: UI_SVG_SHIELD_CHECK, imageFit: "contain" },
      { kind: "text", name: "Title", dx: 80, dy: 24, width: 296, height: 22, text: "Ticket Protection Plus", fontFamily: "Plus Jakarta Sans", fontSize: 17, fontWeight: 700, fill: "#0F172A" },
      { kind: "text", name: "App No", dx: 80, dy: 48, width: 296, height: 18, text: "App.no: #12345678921", fontFamily: "JetBrains Mono", fontSize: 12, fontWeight: 500, fill: "#64748B" },
      { kind: "line", name: "Div1", dx: 24, dy: 84, width: 352, height: 1, strokeColor: "#F1F5F9", strokeWidth: 1 },
      { kind: "text", name: "K1", dx: 24, dy: 98, width: 168, height: 16, text: "Nilai Pertanggungan", fontFamily: "DM Sans", fontSize: 11, fontWeight: 500, fill: "#64748B" },
      { kind: "text", name: "V1", dx: 24, dy: 118, width: 168, height: 22, text: "Rp 25.000.000", fontFamily: "Plus Jakarta Sans", fontSize: 15, fontWeight: 700, fill: "#0F172A" },
      { kind: "text", name: "K2", dx: 212, dy: 98, width: 164, height: 16, text: "Tipe Proteksi", fontFamily: "DM Sans", fontSize: 11, fontWeight: 500, fill: "#64748B" },
      { kind: "text", name: "V2", dx: 212, dy: 118, width: 164, height: 22, text: "Multi-Event & Flight", fontFamily: "Plus Jakarta Sans", fontSize: 15, fontWeight: 700, fill: "#0F172A" },
      { kind: "text", name: "K3", dx: 24, dy: 156, width: 168, height: 16, text: "Berlaku Hingga", fontFamily: "DM Sans", fontSize: 11, fontWeight: 500, fill: "#64748B" },
      { kind: "text", name: "V3", dx: 24, dy: 176, width: 168, height: 22, text: "31 Des 2026", fontFamily: "Plus Jakarta Sans", fontSize: 15, fontWeight: 700, fill: "#0F172A" },
      { kind: "text", name: "K4", dx: 212, dy: 156, width: 164, height: 16, text: "Pemegang Polis", fontFamily: "DM Sans", fontSize: 11, fontWeight: 500, fill: "#64748B" },
      { kind: "text", name: "V4", dx: 212, dy: 176, width: 164, height: 22, text: "Amalia Putri", fontFamily: "Plus Jakarta Sans", fontSize: 15, fontWeight: 700, fill: "#0F172A" },
      { kind: "rect", name: "Addon Pill", dx: 24, dy: 218, width: 82, height: 24, fill: "#F1F5F9", cornerRadius: 12 },
      { kind: "text", name: "Addon Txt", dx: 24, dy: vy(218, 24, 10), width: 82, height: 14, text: "ADD-ONS", fontFamily: "JetBrains Mono", fontSize: 10, fontWeight: 700, fill: "#475569", textAlign: "center" },
      { kind: "circle", name: "N1", dx: 24, dy: 256, width: 22, height: 22, fill: "#EFF6FF" },
      { kind: "text", name: "N1T", dx: 24, dy: vy(256, 22, 11), width: 22, height: 14, text: "1", fontFamily: "Plus Jakarta Sans", fontSize: 11, fontWeight: 800, fill: "#2563EB", textAlign: "center" },
      { kind: "text", name: "A1", dx: 56, dy: vy(256, 22, 13), width: 320, height: 18, text: "Refund 100% pembatalan jadwal mendadak", fontFamily: "DM Sans", fontSize: 13, fontWeight: 600, fill: "#1E293B" },
      { kind: "circle", name: "N2", dx: 24, dy: 292, width: 22, height: 22, fill: "#EFF6FF" },
      { kind: "text", name: "N2T", dx: 24, dy: vy(292, 22, 11), width: 22, height: 14, text: "2", fontFamily: "Plus Jakarta Sans", fontSize: 11, fontWeight: 800, fill: "#2563EB", textAlign: "center" },
      { kind: "text", name: "A2", dx: 56, dy: vy(292, 22, 13), width: 320, height: 18, text: "Kompensasi keterlambatan gerbang & penerbangan", fontFamily: "DM Sans", fontSize: 13, fontWeight: 600, fill: "#1E293B" },
      { kind: "circle", name: "N3", dx: 24, dy: 328, width: 22, height: 22, fill: "#EFF6FF" },
      { kind: "text", name: "N3T", dx: 24, dy: vy(328, 22, 11), width: 22, height: 14, text: "3", fontFamily: "Plus Jakarta Sans", fontSize: 11, fontWeight: 800, fill: "#2563EB", textAlign: "center" },
      { kind: "text", name: "A3", dx: 56, dy: vy(328, 22, 13), width: 320, height: 18, text: "Prioritas Fast-Track Biometric Check-In", fontFamily: "DM Sans", fontSize: 13, fontWeight: 600, fill: "#1E293B" },
    ],
  },
  {
    id: "ui_tkt_split_bill",
    name: "Split Group Ticket Bill",
    category: "Ticketing & Booking",
    level: "Medium",
    description: "Kartu patungan tiket grup lengkap dengan progres pembayaran anggota & tombol Settle up.",
    tags: ["split", "bill", "group", "ticket", "tiket", "payment", "patungan"],
    previewBg: "#F1F5F9",
    boxWidth: 360,
    boxHeight: 230,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 360, height: 230, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1.5, cornerRadius: 22 },
      { kind: "text", name: "Title", dx: 22, dy: 20, width: 160, height: 22, text: "Split Tiket Grup", fontFamily: "Plus Jakarta Sans", fontSize: 16, fontWeight: 700, fill: "#0F172A" },
      { kind: "text", name: "Total", dx: 190, dy: 20, width: 148, height: 22, text: "Rp 1.200.000", fontFamily: "JetBrains Mono", fontSize: 14, fontWeight: 700, fill: "#0F172A", textAlign: "right" },
      { kind: "text", name: "P1", dx: 22, dy: 60, width: 120, height: 18, text: "Amalia (Lunas)", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#334155" },
      { kind: "rect", name: "B1Bg", dx: 22, dy: 82, width: 316, height: 8, fill: "#F1F5F9", cornerRadius: 4 },
      { kind: "rect", name: "B1Fill", dx: 22, dy: 82, width: 316, height: 8, fill: "#10B981", cornerRadius: 4 },
      { kind: "text", name: "P2", dx: 22, dy: 108, width: 160, height: 18, text: "Raka (Rp 200rb lagi)", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#334155" },
      { kind: "rect", name: "B2Bg", dx: 22, dy: 130, width: 316, height: 8, fill: "#F1F5F9", cornerRadius: 4 },
      { kind: "rect", name: "B2Fill", dx: 22, dy: 130, width: 184, height: 8, fill: "#F45B3C", cornerRadius: 4 },
      { kind: "rect", name: "Settle CTA", dx: 22, dy: 164, width: 316, height: 44, fill: "#0F172A", cornerRadius: 22 },
      { kind: "text", name: "Settle Txt", dx: 22, dy: vy(164, 44, 13), width: 316, height: 18, text: "Selesaikan Tagihan  →", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 700, fill: "#FFFFFF", textAlign: "center" },
    ],
  },
  {
    id: "ui_tkt_train_pass",
    name: "Fast Train Transit Pass",
    category: "Ticketing & Booking",
    level: "Simple",
    description: "Kartu tiket kereta cepat ringkas dengan nomor gerbong, kursi dan waktu keberangkatan.",
    tags: ["kereta", "train", "transit", "pass", "tiket", "ticket", "whoosh"],
    previewBg: "#F1F5F9",
    boxWidth: 380,
    boxHeight: 136,
    layers: [
      { kind: "rect", name: "Pass", dx: 0, dy: 0, width: 380, height: 136, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1.5, cornerRadius: 20 },
      { kind: "rect", name: "Pill", dx: 20, dy: 18, width: 118, height: 24, fill: "#FFF1F2", cornerRadius: 12 },
      { kind: "text", name: "Pill Txt", dx: 20, dy: vy(18, 24, 10), width: 118, height: 14, text: "EXPRESS G104", fontFamily: "JetBrains Mono", fontSize: 10, fontWeight: 700, fill: "#E11D48", textAlign: "center" },
      { kind: "text", name: "Date", dx: 220, dy: 22, width: 140, height: 18, text: "09:15 · Halim", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#64748B", textAlign: "right" },
      { kind: "text", name: "Route", dx: 20, dy: 54, width: 340, height: 32, text: "JAKARTA  →  BANDUNG", fontFamily: "Plus Jakarta Sans", fontSize: 22, fontWeight: 800, fill: "#0F172A" },
      { kind: "text", name: "Meta", dx: 20, dy: 96, width: 340, height: 20, text: "Car 03  ·  Seat 12B  ·  Platform 2  ·  E-Ticket Ready", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#475569" },
    ],
  },

  // ====================================================
  // 3. NOTIFIKASI & STATUS ALERTS (11 TEMPLATES)
  // ====================================================
  {
    id: "ui_notif_dark_pills_outline",
    name: "Dark Status Pills Pack",
    category: "Notifikasi & Status",
    level: "Simple",
    description: "Paket 7 status pill tema gelap siap pakai: Pending, In progress, Submitted, In review, Success, Failed, Expired.",
    tags: ["status", "pill", "badge", "notifikasi", "dark", "pending", "success", "failed"],
    previewBg: "#090B10",
    boxWidth: 468,
    boxHeight: 196,
    layers: [
      ...makeStatusBadgeLayers(20, 20, 128, 42, "#261B0D", "#593B12", "#F59E0B", "Pending", "#FBBF24", "◷"),
      ...makeStatusBadgeLayers(160, 20, 148, 42, "#0E1D38", "#1E3A6D", "#60A5FA", "In progress", "#93C5FD", "↻"),
      ...makeStatusBadgeLayers(320, 20, 128, 42, "#221336", "#452470", "#C084FC", "Submitted", "#D8B4FE", "↗"),
      ...makeStatusBadgeLayers(20, 77, 136, 42, "#28220B", "#5C4D14", "#FACC15", "In review", "#FDE047", "◉"),
      ...makeStatusBadgeLayers(168, 77, 132, 42, "#0B261C", "#16543D", "#34D399", "Success", "#6EE7B7", "✓"),
      ...makeStatusBadgeLayers(312, 77, 136, 42, "#2C1014", "#66202A", "#FB7185", "Failed", "#FDA4AF", "✕"),
      ...makeStatusBadgeLayers(20, 134, 128, 42, "#191C22", "#353B47", "#94A3B8", "Expired", "#CBD5E1", "○"),
    ],
  },
  {
    id: "ui_notif_toast_success",
    name: "Toast Success (Soft Green)",
    category: "Notifikasi & Status",
    level: "Simple",
    description: "Notifikasi toast sukses bergaya soft-tinted dengan ikon ramah & pesan status.",
    tags: ["toast", "notifikasi", "notification", "success", "green", "berhasil", "alert"],
    previewBg: "#FFFFFF",
    boxWidth: 388,
    boxHeight: 88,
    layers: [
      { kind: "rect", name: "Toast Bg", dx: 0, dy: 0, width: 388, height: 88, fill: "#E7F8EE", strokeColor: "#BBF7D0", strokeWidth: 1.5, cornerRadius: 20 },
      { kind: "circle", name: "Icon Circle", dx: 20, dy: 20, width: 48, height: 48, fill: "#16A34A" },
      { kind: "text", name: "Icon", dx: 20, dy: vy(20, 48, 24), width: 48, height: 28, text: "✓", fontFamily: "Plus Jakarta Sans", fontSize: 24, fontWeight: 800, fill: "#FFFFFF", textAlign: "center" },
      { kind: "text", name: "Title", dx: 84, dy: 20, width: 284, height: 22, text: "Verifikasi Berhasil!", fontFamily: "Plus Jakarta Sans", fontSize: 16, fontWeight: 800, fill: "#0F172A" },
      { kind: "text", name: "Sub", dx: 84, dy: 47, width: 284, height: 20, text: "Data biometrik cocok 98.4% · Siap dilanjutkan", fontFamily: "DM Sans", fontSize: 13, fontWeight: 600, fill: "#15803D" },
    ],
  },
  {
    id: "ui_notif_toast_info",
    name: "Toast Info (Soft Blue)",
    category: "Notifikasi & Status",
    level: "Simple",
    description: "Notifikasi toast informasi biru lembut untuk proses penerbitan tiket atau sinkronisasi.",
    tags: ["toast", "notifikasi", "info", "blue", "proses", "tiket", "alert"],
    previewBg: "#FFFFFF",
    boxWidth: 388,
    boxHeight: 88,
    layers: [
      { kind: "rect", name: "Toast Bg", dx: 0, dy: 0, width: 388, height: 88, fill: "#E8F3FF", strokeColor: "#BFDBFE", strokeWidth: 1.5, cornerRadius: 20 },
      { kind: "circle", name: "Icon Circle", dx: 20, dy: 20, width: 48, height: 48, fill: "#2563EB" },
      { kind: "text", name: "Icon", dx: 20, dy: vy(20, 48, 24), width: 48, height: 28, text: "i", fontFamily: "Plus Jakarta Sans", fontSize: 24, fontWeight: 800, fill: "#FFFFFF", textAlign: "center" },
      { kind: "text", name: "Title", dx: 84, dy: 20, width: 284, height: 22, text: "Sedang Diproses", fontFamily: "Plus Jakarta Sans", fontSize: 16, fontWeight: 800, fill: "#0F172A" },
      { kind: "text", name: "Sub", dx: 84, dy: 47, width: 284, height: 20, text: "E-ticket sedang dikirim ke email terdaftar", fontFamily: "DM Sans", fontSize: 13, fontWeight: 600, fill: "#1D4ED8" },
    ],
  },
  {
    id: "ui_notif_toast_danger",
    name: "Toast Pay Attention (Soft Red)",
    category: "Notifikasi & Status",
    level: "Simple",
    description: "Notifikasi peringatan kritis merah lembut untuk gagal scan atau tiket kadaluarsa.",
    tags: ["toast", "notifikasi", "error", "danger", "red", "attention", "alert"],
    previewBg: "#FFFFFF",
    boxWidth: 388,
    boxHeight: 88,
    layers: [
      { kind: "rect", name: "Toast Bg", dx: 0, dy: 0, width: 388, height: 88, fill: "#FDECEC", strokeColor: "#FECACA", strokeWidth: 1.5, cornerRadius: 20 },
      { kind: "circle", name: "Icon Circle", dx: 20, dy: 20, width: 48, height: 48, fill: "#DC2626" },
      { kind: "text", name: "Icon", dx: 20, dy: vy(20, 48, 24), width: 48, height: 28, text: "!", fontFamily: "Plus Jakarta Sans", fontSize: 24, fontWeight: 800, fill: "#FFFFFF", textAlign: "center" },
      { kind: "text", name: "Title", dx: 84, dy: 20, width: 284, height: 22, text: "Perlu Perhatian!", fontFamily: "Plus Jakarta Sans", fontSize: 16, fontWeight: 800, fill: "#0F172A" },
      { kind: "text", name: "Sub", dx: 84, dy: 47, width: 284, height: 20, text: "Tiket sudah digunakan atau melewati batas waktu", fontFamily: "DM Sans", fontSize: 13, fontWeight: 600, fill: "#DC2626" },
    ],
  },
  {
    id: "ui_notif_toast_warning",
    name: "Toast Warning (Soft Amber)",
    category: "Notifikasi & Status",
    level: "Simple",
    description: "Notifikasi peringatan batas waktu pembayaran kursi atau sesi verifikasi.",
    tags: ["toast", "warning", "amber", "timer", "notifikasi", "alert"],
    previewBg: "#FFFFFF",
    boxWidth: 388,
    boxHeight: 88,
    layers: [
      { kind: "rect", name: "Toast Bg", dx: 0, dy: 0, width: 388, height: 88, fill: "#FEF5E6", strokeColor: "#FDE68A", strokeWidth: 1.5, cornerRadius: 20 },
      { kind: "circle", name: "Icon Circle", dx: 20, dy: 20, width: 48, height: 48, fill: "#D97706" },
      { kind: "text", name: "Icon", dx: 20, dy: vy(20, 48, 22), width: 48, height: 26, text: "◷", fontFamily: "Plus Jakarta Sans", fontSize: 22, fontWeight: 800, fill: "#FFFFFF", textAlign: "center" },
      { kind: "text", name: "Title", dx: 84, dy: 20, width: 284, height: 22, text: "Batas Waktu Hampir Habis", fontFamily: "Plus Jakarta Sans", fontSize: 16, fontWeight: 800, fill: "#0F172A" },
      { kind: "text", name: "Sub", dx: 84, dy: 47, width: 284, height: 20, text: "Selesaikan pembayaran kursi dalam 04:59", fontFamily: "DM Sans", fontSize: 13, fontWeight: 600, fill: "#B45309" },
    ],
  },
  {
    id: "ui_notif_push_banner",
    name: "Mobile Push Notification",
    category: "Notifikasi & Status",
    level: "Simple",
    description: "Notifikasi push bergaya iOS/Android dengan ikon aplikasi, judul, pesan & waktu.",
    tags: ["push", "mobile", "ios", "android", "notifikasi", "notification", "banner"],
    previewBg: "#0F172A",
    boxWidth: 388,
    boxHeight: 96,
    layers: [
      { kind: "rect", name: "Push Card", dx: 0, dy: 0, width: 388, height: 96, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1, cornerRadius: 22, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.18)", shadowBlur: 24, shadowOffsetY: 10 },
      { kind: "rect", name: "App Icon", dx: 20, dy: 24, width: 48, height: 48, fill: "#FF5364", cornerRadius: 14 },
      { kind: "text", name: "App Mark", dx: 20, dy: vy(24, 48, 20), width: 48, height: 24, text: "as", fontFamily: "Plus Jakarta Sans", fontSize: 20, fontWeight: 800, fill: "#FFFFFF", textAlign: "center" },
      { kind: "text", name: "Title", dx: 82, dy: 20, width: 212, height: 20, text: "ASLI Biometric Auth", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 700, fill: "#0F172A" },
      { kind: "text", name: "Time", dx: 300, dy: 21, width: 68, height: 18, text: "Baru saja", fontFamily: "DM Sans", fontSize: 11, fontWeight: 500, fill: "#94A3B8", textAlign: "right" },
      { kind: "text", name: "Msg", dx: 82, dy: 44, width: 286, height: 34, text: "Verifikasi wajah berhasil untuk akses Gate B2 · Jakarta Summit.", fontFamily: "DM Sans", fontSize: 12, fontWeight: 500, fill: "#475569", lineHeight: 1.4 },
    ],
  },
  {
    id: "ui_notif_live_eta_banner",
    name: "Live Gate / ETA Banner",
    category: "Notifikasi & Status",
    level: "Medium",
    description: "Banner live status bergaya super-app dengan strip hijau di atas & kartu detail di bawah.",
    tags: ["eta", "live", "gate", "boarding", "driver", "notifikasi", "banner", "tiket"],
    previewBg: "#F1F5F9",
    boxWidth: 388,
    boxHeight: 132,
    layers: [
      { kind: "rect", name: "Green Strip", dx: 0, dy: 0, width: 388, height: 56, fill: "#16A34A", cornerRadius: 20 },
      { kind: "rect", name: "White Lower", dx: 0, dy: 42, width: 388, height: 90, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1, cornerRadius: 20, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.08)", shadowBlur: 18, shadowOffsetY: 8 },
      { kind: "text", name: "Strip Txt", dx: 20, dy: vy(0, 42, 13), width: 348, height: 18, text: "Gate 14 dibuka dalam 5 menit · Siapkan E-Ticket", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 700, fill: "#FFFFFF" },
      { kind: "circle", name: "Avatar", dx: 20, dy: 63, width: 48, height: 48, fill: "#FEF3C7" },
      { kind: "text", name: "Av Txt", dx: 20, dy: vy(63, 48, 15), width: 48, height: 20, text: "G14", fontFamily: "Plus Jakarta Sans", fontSize: 15, fontWeight: 800, fill: "#D97706", textAlign: "center" },
      { kind: "text", name: "Main", dx: 82, dy: 67, width: 184, height: 20, text: "Flight GA 884 · CGK → KIX", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 700, fill: "#0F172A" },
      { kind: "text", name: "Sub", dx: 82, dy: 90, width: 184, height: 18, text: "Kursi 23A · Prioritas Boarding", fontFamily: "DM Sans", fontSize: 12, fontWeight: 500, fill: "#64748B" },
      { kind: "rect", name: "Action Pill", dx: 282, dy: 70, width: 86, height: 34, fill: "#ECFDF5", cornerRadius: 17 },
      { kind: "text", name: "Action Txt", dx: 282, dy: vy(70, 34, 12), width: 86, height: 16, text: "Buka QR", fontFamily: "Plus Jakarta Sans", fontSize: 12, fontWeight: 700, fill: "#16A34A", textAlign: "center" },
    ],
  },
  {
    id: "ui_notif_security_dark",
    name: "Security Login Alert (Dark)",
    category: "Notifikasi & Status",
    level: "Medium",
    description: "Peringatan keamanan login baru via Face ID dengan dua tombol konfirmasi cepat.",
    tags: ["security", "keamanan", "login", "alert", "notifikasi", "biometrik", "dark"],
    previewBg: "#020617",
    boxWidth: 404,
    boxHeight: 156,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 404, height: 156, fill: "#111827", strokeColor: "#374151", strokeWidth: 1.5, cornerRadius: 20 },
      { kind: "rect", name: "Shield Box", dx: 20, dy: 20, width: 44, height: 44, fill: "#1E3A8A", cornerRadius: 12 },
      { kind: "image", name: "Shield Icon", dx: 30, dy: 30, width: 24, height: 24, src: UI_SVG_SHIELD_CHECK, imageFit: "contain" },
      { kind: "text", name: "Title", dx: 78, dy: 20, width: 306, height: 22, text: "Login Baru Terdeteksi · Jakarta", fontFamily: "Plus Jakarta Sans", fontSize: 15, fontWeight: 700, fill: "#F8FAFC" },
      { kind: "text", name: "Desc", dx: 78, dy: 46, width: 306, height: 34, text: "Perangkat MacBook Pro meminta akses lewat Face ID.", fontFamily: "DM Sans", fontSize: 12, fontWeight: 500, fill: "#94A3B8", lineHeight: 1.4 },
      { kind: "rect", name: "Deny Btn", dx: 78, dy: 96, width: 146, height: 38, fill: "#1F2937", strokeColor: "#374151", strokeWidth: 1, cornerRadius: 10 },
      { kind: "text", name: "Deny Txt", dx: 78, dy: vy(96, 38, 12), width: 146, height: 16, text: "Tolak Akses", fontFamily: "Plus Jakarta Sans", fontSize: 12, fontWeight: 700, fill: "#FDA4AF", textAlign: "center" },
      { kind: "rect", name: "Allow Btn", dx: 236, dy: 96, width: 148, height: 38, fill: "#2563EB", cornerRadius: 10 },
      { kind: "text", name: "Allow Txt", dx: 236, dy: vy(96, 38, 12), width: 148, height: 16, text: "Ya, Ini Saya", fontFamily: "Plus Jakarta Sans", fontSize: 12, fontWeight: 700, fill: "#FFFFFF", textAlign: "center" },
    ],
  },
  {
    id: "ui_notif_dark_checkin_toast",
    name: "Floating Dark Check-In Toast",
    category: "Notifikasi & Status",
    level: "Simple",
    description: "Toast mengambang gelap super ringkas untuk konfirmasi check-in atau simpan data.",
    tags: ["toast", "floating", "dark", "checkin", "notifikasi", "success"],
    previewBg: "#F1F5F9",
    boxWidth: 344,
    boxHeight: 58,
    layers: [
      { kind: "rect", name: "Pill", dx: 0, dy: 0, width: 344, height: 58, fill: "#0F172A", cornerRadius: 29, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.22)", shadowBlur: 20, shadowOffsetY: 8 },
      { kind: "circle", name: "Dot", dx: 12, dy: 12, width: 34, height: 34, fill: "#10B981" },
      { kind: "text", name: "Tick", dx: 12, dy: vy(12, 34, 17), width: 34, height: 20, text: "✓", fontFamily: "Plus Jakarta Sans", fontSize: 17, fontWeight: 800, fill: "#FFFFFF", textAlign: "center" },
      { kind: "text", name: "Label", dx: 60, dy: vy(0, 58, 14), width: 264, height: 18, text: "Check-In Berhasil · Kursi 23A", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 600, fill: "#FFFFFF" },
    ],
  },
  {
    id: "ui_notif_confirm_dialog",
    name: "Confirm Cancel Ticket Dialog",
    category: "Notifikasi & Status",
    level: "Medium",
    description: "Modal konfirmasi pembatalan tiket dengan tombol aksi sekunder dan destruktif.",
    tags: ["dialog", "modal", "confirm", "cancel", "tiket", "notifikasi", "alert"],
    previewBg: "#0F172A",
    boxWidth: 368,
    boxHeight: 204,
    layers: [
      { kind: "rect", name: "Modal", dx: 0, dy: 0, width: 368, height: 204, fill: "#FFFFFF", cornerRadius: 22, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.22)", shadowBlur: 28, shadowOffsetY: 14 },
      { kind: "text", name: "Title", dx: 24, dy: 24, width: 320, height: 24, text: "Batalkan Pemesanan Tiket?", fontFamily: "Plus Jakarta Sans", fontSize: 18, fontWeight: 700, fill: "#0F172A" },
      { kind: "text", name: "Desc", dx: 24, dy: 58, width: 320, height: 54, text: "Kursi VIP R5-S4 akan dilepaskan kembali ke publik dan dana dikembalikan dalam 1×24 jam.", fontFamily: "DM Sans", fontSize: 13, fontWeight: 500, fill: "#64748B", lineHeight: 1.5 },
      { kind: "rect", name: "Back Btn", dx: 24, dy: 136, width: 152, height: 44, fill: "#F1F5F9", cornerRadius: 12 },
      { kind: "text", name: "Back Txt", dx: 24, dy: vy(136, 44, 13), width: 152, height: 18, text: "Kembali", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 700, fill: "#334155", textAlign: "center" },
      { kind: "rect", name: "Del Btn", dx: 192, dy: 136, width: 152, height: 44, fill: "#EF4444", cornerRadius: 12 },
      { kind: "text", name: "Del Txt", dx: 192, dy: vy(136, 44, 13), width: 152, height: 18, text: "Ya, Batalkan", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 700, fill: "#FFFFFF", textAlign: "center" },
    ],
  },
  {
    id: "ui_notif_maintenance_strip",
    name: "System Notice Banner Strip",
    category: "Notifikasi & Status",
    level: "Simple",
    description: "Banner pemberitahuan pemeliharaan sistem atau antrean padat bergaya enterprise.",
    tags: ["maintenance", "system", "banner", "strip", "notifikasi", "warning"],
    previewBg: "#FFFFFF",
    boxWidth: 484,
    boxHeight: 54,
    layers: [
      { kind: "rect", name: "Strip", dx: 0, dy: 0, width: 484, height: 54, fill: "#FFFBEB", strokeColor: "#FDE68A", strokeWidth: 1.5, cornerRadius: 14 },
      { kind: "circle", name: "Icon", dx: 16, dy: 14, width: 26, height: 26, fill: "#F59E0B" },
      { kind: "text", name: "Bang", dx: 16, dy: vy(14, 26, 14), width: 26, height: 18, text: "!", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 800, fill: "#FFFFFF", textAlign: "center" },
      { kind: "text", name: "Msg", dx: 54, dy: vy(0, 54, 13), width: 326, height: 18, text: "Pemeliharaan server e-KYC pukul 02:00–03:00 WIB", fontFamily: "DM Sans", fontSize: 13, fontWeight: 600, fill: "#92400E" },
      { kind: "text", name: "Action", dx: 386, dy: vy(0, 54, 12), width: 80, height: 16, text: "Detail →", fontFamily: "Plus Jakarta Sans", fontSize: 12, fontWeight: 700, fill: "#B45309", textAlign: "right" },
    ],
  },

  // ====================================================
  // 4. BUTTON & PILL — SINGLE DISTINCT STYLES (13 TEMPLATES)
  // ====================================================
  {
    id: "ui_btn_biometric_cta",
    name: "Coral Pill + Arrow CTA",
    category: "Button & Pill",
    level: "Simple",
    description: "Tombol CTA utama coral berbentuk pill dengan lingkaran panah di kanan.",
    tags: ["button", "cta", "biometrik", "scan", "coral", "primary", "pill"],
    previewBg: "#F8FAFC",
    boxWidth: 276,
    boxHeight: 56,
    layers: [
      { kind: "rect", name: "Button", dx: 0, dy: 0, width: 276, height: 56, fill: "#FF5364", cornerRadius: 28, shadowEnabled: true, shadowColor: "rgba(255,83,100,0.32)", shadowBlur: 18, shadowOffsetY: 8 },
      { kind: "text", name: "Label", dx: 24, dy: vy(0, 56, 15), width: 194, height: 20, text: "Mulai Scan Wajah", fontFamily: "Plus Jakarta Sans", fontSize: 15, fontWeight: 700, fill: "#FFFFFF", textAlign: "left" },
      { kind: "circle", name: "Arrow Circle", dx: 226, dy: 9, width: 38, height: 38, fill: "rgba(255,255,255,0.22)" },
      { kind: "text", name: "Arrow", dx: 226, dy: vy(9, 38, 17), width: 38, height: 20, text: "→", fontFamily: "Plus Jakarta Sans", fontSize: 17, fontWeight: 800, fill: "#FFFFFF", textAlign: "center" },
    ],
  },
  {
    id: "ui_btn_gradient_hero",
    name: "Gradient Rounded CTA",
    category: "Button & Pill",
    level: "Simple",
    description: "Tombol gradasi coral-oranye dengan sudut membulat untuk hero banner e-KYC.",
    tags: ["button", "gradient", "cta", "hero", "kyc"],
    previewBg: "#0F172A",
    boxWidth: 280,
    boxHeight: 54,
    layers: [
      { kind: "rect", name: "Grad Btn", dx: 0, dy: 0, width: 280, height: 54, fill: { type: "linear", color: "#FF5364", gradientFrom: "#FF5364", gradientTo: "#F97316", gradientAngle: 120 }, cornerRadius: 16 },
      { kind: "text", name: "Label", dx: 20, dy: vy(0, 54, 15), width: 240, height: 20, text: "Verifikasi e-KYC Sekarang", fontFamily: "Plus Jakarta Sans", fontSize: 15, fontWeight: 700, fill: "#FFFFFF", textAlign: "center" },
    ],
  },
  {
    id: "ui_btn_ticket_buy",
    name: "Dark Split Price CTA",
    category: "Button & Pill",
    level: "Simple",
    description: "Tombol checkout tiket gelap dengan label aksi di kiri dan harga monospace di kanan.",
    tags: ["button", "beli", "tiket", "checkout", "price", "cta", "dark"],
    previewBg: "#F8FAFC",
    boxWidth: 320,
    boxHeight: 56,
    layers: [
      { kind: "rect", name: "Btn Bg", dx: 0, dy: 0, width: 320, height: 56, fill: "#0F172A", cornerRadius: 16 },
      { kind: "text", name: "Left", dx: 22, dy: vy(0, 56, 15), width: 156, height: 20, text: "Beli Tiket VIP", fontFamily: "Plus Jakarta Sans", fontSize: 15, fontWeight: 700, fill: "#FFFFFF" },
      { kind: "text", name: "Right", dx: 182, dy: vy(0, 56, 14), width: 116, height: 18, text: "Rp 250.000", fontFamily: "JetBrains Mono", fontSize: 14, fontWeight: 700, fill: "#34D399", textAlign: "right" },
    ],
  },
  {
    id: "ui_btn_secondary_outline",
    name: "Neutral Outline Action",
    category: "Button & Pill",
    level: "Simple",
    description: "Tombol sekunder bergaris halus untuk aksi unduh dokumen atau e-ticket PDF.",
    tags: ["button", "outline", "secondary", "download", "pdf", "tiket"],
    previewBg: "#FFFFFF",
    boxWidth: 248,
    boxHeight: 50,
    layers: [
      { kind: "rect", name: "Outline Btn", dx: 0, dy: 0, width: 248, height: 50, fill: "#FFFFFF", strokeColor: "#CBD5E1", strokeWidth: 2, cornerRadius: 14 },
      { kind: "text", name: "Label", dx: 18, dy: vy(0, 50, 14), width: 212, height: 18, text: "↓  Unduh E-Ticket PDF", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 700, fill: "#0F172A", textAlign: "center" },
    ],
  },
  {
    id: "ui_btn_outline_accent",
    name: "Blue Outline Pill Button",
    category: "Button & Pill",
    level: "Simple",
    description: "Tombol pill outline biru beraksen untuk aksi pemindaian ulang atau sinkronisasi.",
    tags: ["button", "pill", "outline", "blue", "scan", "refresh"],
    previewBg: "#FFFFFF",
    boxWidth: 236,
    boxHeight: 50,
    layers: [
      { kind: "rect", name: "Pill", dx: 0, dy: 0, width: 236, height: 50, fill: "#FFFFFF", strokeColor: "#2563EB", strokeWidth: 2, cornerRadius: 25 },
      { kind: "text", name: "Label", dx: 18, dy: vy(0, 50, 14), width: 200, height: 18, text: "◎  Pindai Ulang Wajah", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 700, fill: "#2563EB", textAlign: "center" },
    ],
  },
  {
    id: "ui_btn_emerald_soft",
    name: "Soft Tinted Verified Pill",
    category: "Button & Pill",
    level: "Simple",
    description: "Tombol status soft-tinted hijau emerald untuk penanda identitas terverifikasi.",
    tags: ["button", "pill", "verified", "green", "soft", "emerald", "status"],
    previewBg: "#FFFFFF",
    boxWidth: 244,
    boxHeight: 50,
    layers: [
      { kind: "rect", name: "Pill", dx: 0, dy: 0, width: 244, height: 50, fill: "#ECFDF5", strokeColor: "#6EE7B7", strokeWidth: 1.5, cornerRadius: 25 },
      { kind: "text", name: "Label", dx: 18, dy: vy(0, 50, 14), width: 208, height: 18, text: "✓  Identitas Terverifikasi", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 700, fill: "#047857", textAlign: "center" },
    ],
  },
  {
    id: "ui_btn_dark_elevated",
    name: "Solid Dark Forest Pill",
    category: "Button & Pill",
    level: "Simple",
    description: "Tombol pill hijau tua pekat bergaya enterprise untuk konfirmasi gate atau checkout.",
    tags: ["button", "pill", "dark", "forest", "confirm", "gate"],
    previewBg: "#F8FAFC",
    boxWidth: 238,
    boxHeight: 52,
    layers: [
      { kind: "rect", name: "Pill", dx: 0, dy: 0, width: 238, height: 52, fill: "#064E3B", cornerRadius: 26, shadowEnabled: true, shadowColor: "rgba(6,78,59,0.22)", shadowBlur: 16, shadowOffsetY: 6 },
      { kind: "text", name: "Label", dx: 20, dy: vy(0, 52, 14), width: 198, height: 18, text: "Lanjutkan ke Gate  →", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 700, fill: "#ECFDF5", textAlign: "center" },
    ],
  },
  {
    id: "ui_btn_gold_highlight",
    name: "High-Contrast Amber Pill",
    category: "Button & Pill",
    level: "Simple",
    description: "Tombol kuning cerah kontras tinggi bergaya mobile onboarding untuk aksi utama.",
    tags: ["button", "pill", "amber", "yellow", "passkey", "onboarding", "cta"],
    previewBg: "#FFFFFF",
    boxWidth: 228,
    boxHeight: 52,
    layers: [
      { kind: "rect", name: "Pill", dx: 0, dy: 0, width: 228, height: 52, fill: "#FACC15", cornerRadius: 26 },
      { kind: "text", name: "Label", dx: 18, dy: vy(0, 52, 14), width: 192, height: 18, text: "✦  Aktifkan Passkey", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 800, fill: "#0F172A", textAlign: "center" },
    ],
  },
  {
    id: "ui_btn_badge_counter",
    name: "Pill Button + Counter Badge",
    category: "Button & Pill",
    level: "Simple",
    description: "Tombol notifikasi gelap dengan lencana angka merah 9+ di sudut kanan atas.",
    tags: ["button", "badge", "counter", "notifikasi", "pill"],
    previewBg: "#F8FAFC",
    boxWidth: 212,
    boxHeight: 54,
    layers: [
      { kind: "rect", name: "Pill", dx: 0, dy: 6, width: 196, height: 48, fill: "#0F172A", cornerRadius: 24 },
      { kind: "text", name: "Label", dx: 22, dy: vy(6, 48, 14), width: 132, height: 18, text: "Antrean Masuk", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 700, fill: "#FFFFFF" },
      { kind: "rect", name: "Badge", dx: 162, dy: 0, width: 42, height: 24, fill: "#EF4444", cornerRadius: 12 },
      { kind: "text", name: "Badge Num", dx: 162, dy: vy(0, 24, 11), width: 42, height: 14, text: "9+", fontFamily: "JetBrains Mono", fontSize: 11, fontWeight: 800, fill: "#FFFFFF", textAlign: "center" },
    ],
  },
  {
    id: "ui_btn_pair_actions",
    name: "Dual Action Button Pair",
    category: "Button & Pill",
    level: "Simple",
    description: "Pasangan tombol Batal + Lanjutkan siap pakai untuk footer form atau modal.",
    tags: ["button", "pair", "cancel", "confirm", "form"],
    previewBg: "#FFFFFF",
    boxWidth: 320,
    boxHeight: 48,
    layers: [
      { kind: "rect", name: "Btn Left", dx: 0, dy: 0, width: 152, height: 48, fill: "#F1F5F9", strokeColor: "#E2E8F0", strokeWidth: 1, cornerRadius: 12 },
      { kind: "text", name: "Txt Left", dx: 0, dy: vy(0, 48, 14), width: 152, height: 18, text: "Batal", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 700, fill: "#334155", textAlign: "center" },
      { kind: "rect", name: "Btn Right", dx: 168, dy: 0, width: 152, height: 48, fill: "#2563EB", cornerRadius: 12 },
      { kind: "text", name: "Txt Right", dx: 168, dy: vy(0, 48, 14), width: 152, height: 18, text: "Lanjutkan →", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 700, fill: "#FFFFFF", textAlign: "center" },
    ],
  },
  {
    id: "ui_btn_segmented_toggle",
    name: "Segmented Mode Switcher",
    category: "Button & Pill",
    level: "Simple",
    description: "Toggle pilihan mode Face ID vs Fingerprint dalam kapsul solid.",
    tags: ["toggle", "switcher", "segmented", "tabs", "button", "biometrik"],
    previewBg: "#FFFFFF",
    boxWidth: 280,
    boxHeight: 48,
    layers: [
      { kind: "rect", name: "Track", dx: 0, dy: 0, width: 280, height: 48, fill: "#F1F5F9", strokeColor: "#E2E8F0", strokeWidth: 1, cornerRadius: 24 },
      { kind: "rect", name: "Active", dx: 4, dy: 4, width: 136, height: 40, fill: "#0F172A", cornerRadius: 20 },
      { kind: "text", name: "Left", dx: 4, dy: vy(4, 40, 13), width: 136, height: 18, text: "Face ID", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 700, fill: "#FFFFFF", textAlign: "center" },
      { kind: "text", name: "Right", dx: 140, dy: vy(4, 40, 13), width: 136, height: 18, text: "Fingerprint", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 600, fill: "#64748B", textAlign: "center" },
    ],
  },
  {
    id: "ui_btn_bottom_nav",
    name: "Floating Bottom Nav Bar",
    category: "Button & Pill",
    level: "Medium",
    description: "Navigation bar bawah mengambang dengan tab aktif & badge angka notifikasi.",
    tags: ["navbar", "navigation", "mobile", "bottom", "menu", "tabs"],
    previewBg: "#E2E8F0",
    boxWidth: 380,
    boxHeight: 72,
    layers: [
      { kind: "rect", name: "Nav Shell", dx: 0, dy: 0, width: 380, height: 72, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1, cornerRadius: 36, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.12)", shadowBlur: 22, shadowOffsetY: 8 },
      { kind: "rect", name: "Active Tab", dx: 10, dy: 10, width: 114, height: 52, fill: "#ECFDF5", cornerRadius: 26 },
      { kind: "text", name: "Tab1", dx: 10, dy: vy(10, 52, 13), width: 114, height: 18, text: "● Beranda", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 700, fill: "#16A34A", textAlign: "center" },
      { kind: "text", name: "Tab2", dx: 134, dy: vy(10, 52, 13), width: 112, height: 18, text: "Tiket Saya", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 600, fill: "#64748B", textAlign: "center" },
      { kind: "rect", name: "Tab2 Badge", dx: 224, dy: 12, width: 24, height: 18, fill: "#EF4444", cornerRadius: 9 },
      { kind: "text", name: "Tab2 Num", dx: 224, dy: vy(12, 18, 10), width: 24, height: 12, text: "3", fontFamily: "JetBrains Mono", fontSize: 10, fontWeight: 800, fill: "#FFFFFF", textAlign: "center" },
      { kind: "text", name: "Tab3", dx: 256, dy: vy(10, 52, 13), width: 114, height: 18, text: "Verifikasi", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 600, fill: "#64748B", textAlign: "center" },
    ],
  },
  {
    id: "ui_btn_search_filter",
    name: "Search Bar & Filter Chips",
    category: "Button & Pill",
    level: "Medium",
    description: "Kolom pencarian instan lengkap dengan deretan tombol filter kategori.",
    tags: ["search", "filter", "chips", "input", "button", "bar"],
    previewBg: "#F8FAFC",
    boxWidth: 420,
    boxHeight: 98,
    layers: [
      { kind: "rect", name: "Search Box", dx: 0, dy: 0, width: 420, height: 48, fill: "#FFFFFF", strokeColor: "#CBD5E1", strokeWidth: 1.5, cornerRadius: 14 },
      { kind: "text", name: "Search Icon", dx: 16, dy: vy(0, 48, 18), width: 24, height: 22, text: "⌕", fontFamily: "DM Sans", fontSize: 18, fontWeight: 700, fill: "#64748B" },
      { kind: "text", name: "Placeholder", dx: 44, dy: vy(0, 48, 13), width: 356, height: 18, text: "Cari tiket, event, atau ID verifikasi...", fontFamily: "DM Sans", fontSize: 13, fontWeight: 500, fill: "#94A3B8" },
      { kind: "rect", name: "Chip1", dx: 0, dy: 64, width: 88, height: 34, fill: "#0F172A", cornerRadius: 17 },
      { kind: "text", name: "CT1", dx: 0, dy: vy(64, 34, 12), width: 88, height: 16, text: "Semua", fontFamily: "Plus Jakarta Sans", fontSize: 12, fontWeight: 700, fill: "#FFFFFF", textAlign: "center" },
      { kind: "rect", name: "Chip2", dx: 98, dy: 64, width: 102, height: 34, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1.5, cornerRadius: 17 },
      { kind: "text", name: "CT2", dx: 98, dy: vy(64, 34, 12), width: 102, height: 16, text: "Biometrik", fontFamily: "Plus Jakarta Sans", fontSize: 12, fontWeight: 600, fill: "#475569", textAlign: "center" },
      { kind: "rect", name: "Chip3", dx: 210, dy: 64, width: 102, height: 34, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1.5, cornerRadius: 17 },
      { kind: "text", name: "CT3", dx: 210, dy: vy(64, 34, 12), width: 102, height: 16, text: "Ticketing", fontFamily: "Plus Jakarta Sans", fontSize: 12, fontWeight: 600, fill: "#475569", textAlign: "center" },
      { kind: "rect", name: "Chip4", dx: 322, dy: 64, width: 98, height: 34, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1.5, cornerRadius: 17 },
      { kind: "text", name: "CT4", dx: 322, dy: vy(64, 34, 12), width: 98, height: 16, text: "VIP Pass", fontFamily: "Plus Jakarta Sans", fontSize: 12, fontWeight: 600, fill: "#475569", textAlign: "center" },
    ],
  },

  // ====================================================
  // 5. WIDGET & APP UI (6 TEMPLATES)
  // ====================================================
  {
    id: "ui_wdg_bento_kpi",
    name: "Bento KPI Metric Card",
    category: "Widget & App UI",
    level: "Simple",
    description: "Kartu statistik Bento ringkas untuk jumlah verifikasi atau tiket terjual hari ini.",
    tags: ["bento", "kpi", "metric", "stat", "widget", "dashboard"],
    previewBg: "#F1F5F9",
    boxWidth: 210,
    boxHeight: 196,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 210, height: 196, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1, cornerRadius: 24, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.06)", shadowBlur: 18, shadowOffsetY: 8 },
      { kind: "circle", name: "Top Badge", dx: 142, dy: 20, width: 46, height: 46, fill: "#EFF6FF" },
      { kind: "text", name: "Badge Sym", dx: 142, dy: vy(20, 46, 20), width: 46, height: 24, text: "✓", fontFamily: "Plus Jakarta Sans", fontSize: 20, fontWeight: 800, fill: "#2563EB", textAlign: "center" },
      { kind: "text", name: "Big Stat", dx: 22, dy: 92, width: 166, height: 50, text: "1,284", fontFamily: "Plus Jakarta Sans", fontSize: 42, fontWeight: 800, fill: "#0F172A" },
      { kind: "text", name: "Label", dx: 22, dy: 150, width: 166, height: 22, text: "Verifikasi Hari Ini", fontFamily: "DM Sans", fontSize: 14, fontWeight: 600, fill: "#64748B" },
    ],
  },
  {
    id: "ui_wdg_user_queue_list",
    name: "User Queue & Badge List",
    category: "Widget & App UI",
    level: "Medium",
    description: "Daftar pengguna/antrean dengan avatar bulat, lencana angka merah & tombol detail.",
    tags: ["list", "queue", "users", "bento", "badge", "widget", "dashboard"],
    previewBg: "#F1F5F9",
    boxWidth: 340,
    boxHeight: 192,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 340, height: 192, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1, cornerRadius: 24, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.06)", shadowBlur: 18, shadowOffsetY: 8 },
      // Row 1
      { kind: "circle", name: "A1", dx: 20, dy: 21, width: 38, height: 38, fill: "#FEF3C7" },
      { kind: "text", name: "A1T", dx: 20, dy: vy(21, 38, 13), width: 38, height: 18, text: "JC", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 800, fill: "#B45309", textAlign: "center" },
      { kind: "text", name: "N1", dx: 70, dy: vy(21, 38, 14), width: 150, height: 18, text: "Amalia Putri", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 600, fill: "#0F172A" },
      { kind: "rect", name: "B1", dx: 246, dy: 28, width: 34, height: 24, fill: "#EF4444", cornerRadius: 12 },
      { kind: "text", name: "B1T", dx: 246, dy: vy(28, 24, 11), width: 34, height: 14, text: "5", fontFamily: "JetBrains Mono", fontSize: 11, fontWeight: 800, fill: "#FFFFFF", textAlign: "center" },
      { kind: "text", name: "Ch1", dx: 298, dy: vy(21, 38, 20), width: 22, height: 22, text: "›", fontFamily: "DM Sans", fontSize: 20, fontWeight: 700, fill: "#94A3B8", textAlign: "center" },
      // Row 2
      { kind: "circle", name: "A2", dx: 20, dy: 77, width: 38, height: 38, fill: "#DBEAFE" },
      { kind: "text", name: "A2T", dx: 20, dy: vy(77, 38, 13), width: 38, height: 18, text: "RP", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 800, fill: "#1D4ED8", textAlign: "center" },
      { kind: "text", name: "N2", dx: 70, dy: vy(77, 38, 14), width: 150, height: 18, text: "Raka Pratama", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 600, fill: "#0F172A" },
      { kind: "rect", name: "B2", dx: 246, dy: 84, width: 34, height: 24, fill: "#EF4444", cornerRadius: 12 },
      { kind: "text", name: "B2T", dx: 246, dy: vy(84, 24, 11), width: 34, height: 14, text: "11", fontFamily: "JetBrains Mono", fontSize: 11, fontWeight: 800, fill: "#FFFFFF", textAlign: "center" },
      { kind: "text", name: "Ch2", dx: 298, dy: vy(77, 38, 20), width: 22, height: 22, text: "›", fontFamily: "DM Sans", fontSize: 20, fontWeight: 700, fill: "#94A3B8", textAlign: "center" },
      // Row 3
      { kind: "circle", name: "A3", dx: 20, dy: 133, width: 38, height: 38, fill: "#DCFCE7" },
      { kind: "text", name: "A3T", dx: 20, dy: vy(133, 38, 13), width: 38, height: 18, text: "SN", fontFamily: "Plus Jakarta Sans", fontSize: 13, fontWeight: 800, fill: "#15803D", textAlign: "center" },
      { kind: "text", name: "N3", dx: 70, dy: vy(133, 38, 14), width: 150, height: 18, text: "Shelvy Natalia", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 600, fill: "#0F172A" },
      { kind: "rect", name: "B3", dx: 246, dy: 140, width: 34, height: 24, fill: "#EF4444", cornerRadius: 12 },
      { kind: "text", name: "B3T", dx: 246, dy: vy(140, 24, 11), width: 34, height: 14, text: "27", fontFamily: "JetBrains Mono", fontSize: 11, fontWeight: 800, fill: "#FFFFFF", textAlign: "center" },
      { kind: "text", name: "Ch3", dx: 298, dy: vy(133, 38, 20), width: 22, height: 22, text: "›", fontFamily: "DM Sans", fontSize: 20, fontWeight: 700, fill: "#94A3B8", textAlign: "center" },
    ],
  },
  {
    id: "ui_wdg_session_join",
    name: "Live Verification Call Card",
    category: "Widget & App UI",
    level: "Medium",
    description: "Kartu sesi video verifikasi KYC langsung dengan tombol hijau Join.",
    tags: ["video", "call", "join", "bento", "kyc", "meeting", "widget"],
    previewBg: "#F1F5F9",
    boxWidth: 340,
    boxHeight: 226,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 340, height: 226, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1, cornerRadius: 24, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.06)", shadowBlur: 18, shadowOffsetY: 8 },
      { kind: "rect", name: "Stage", dx: 14, dy: 14, width: 312, height: 134, fill: "#F8FAFC", cornerRadius: 18 },
      { kind: "circle", name: "Av Left", dx: 64, dy: 52, width: 58, height: 58, fill: "#BAE6FD" },
      { kind: "circle", name: "Av Right", dx: 218, dy: 52, width: 58, height: 58, fill: "#FDE68A" },
      { kind: "circle", name: "Av Center", dx: 124, dy: 34, width: 92, height: 92, fill: "#DDD6FE", strokeColor: "#FFFFFF", strokeWidth: 4 },
      { kind: "text", name: "Center Txt", dx: 124, dy: vy(34, 92, 22), width: 92, height: 28, text: "KYC", fontFamily: "Plus Jakarta Sans", fontSize: 22, fontWeight: 800, fill: "#4C1D95", textAlign: "center" },
      { kind: "text", name: "Host", dx: 20, dy: 164, width: 180, height: 20, text: "Agen Verifikasi Live", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 700, fill: "#0F172A" },
      { kind: "text", name: "Time", dx: 20, dy: 187, width: 180, height: 18, text: "Dimulai 2 menit lalu", fontFamily: "DM Sans", fontSize: 12, fontWeight: 500, fill: "#64748B" },
      { kind: "rect", name: "Join Pill", dx: 222, dy: 166, width: 98, height: 40, fill: "#22C55E", cornerRadius: 20 },
      { kind: "text", name: "Join Txt", dx: 222, dy: vy(166, 40, 14), width: 98, height: 18, text: "Join →", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 700, fill: "#FFFFFF", textAlign: "center" },
    ],
  },
  {
    id: "ui_wdg_weekly_strip",
    name: "Weekly Calendar Strip Card",
    category: "Widget & App UI",
    level: "Medium",
    description: "Widget kalender mingguan Bento dengan hari aktif tersorot biru.",
    tags: ["calendar", "kalender", "week", "schedule", "bento", "widget"],
    previewBg: "#F1F5F9",
    boxWidth: 340,
    boxHeight: 186,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 340, height: 186, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1, cornerRadius: 24 },
      { kind: "text", name: "Title", dx: 20, dy: 20, width: 180, height: 22, text: "Jadwal Event", fontFamily: "Plus Jakarta Sans", fontSize: 16, fontWeight: 700, fill: "#0F172A" },
      { kind: "text", name: "Link", dx: 212, dy: 22, width: 108, height: 18, text: "Berikutnya »", fontFamily: "DM Sans", fontSize: 12, fontWeight: 600, fill: "#64748B", textAlign: "right" },
      ...[15, 16, 17, 18, 19, 20].flatMap((day, idx) => {
        const active = day === 16;
        const x = 20 + idx * 52;
        return [
          {
            kind: "rect" as const,
            name: `Col ${day}`,
            dx: x,
            dy: 64,
            width: 40,
            height: 98,
            fill: active ? "#EFF6FF" : "#F8FAFC",
            cornerRadius: 20,
          },
          {
            kind: "circle" as const,
            name: `Dot ${day}`,
            dx: x + 17,
            dy: 76,
            width: 6,
            height: 6,
            fill: active ? "#0F172A" : "#CBD5E1",
          },
          {
            kind: "circle" as const,
            name: `NumBg ${day}`,
            dx: x + 4,
            dy: 124,
            width: 32,
            height: 32,
            fill: active ? "#3B82F6" : "transparent",
          },
          {
            kind: "text" as const,
            name: `Num ${day}`,
            dx: x,
            dy: vy(124, 32, 13),
            width: 40,
            height: 18,
            text: String(day),
            fontFamily: "Plus Jakarta Sans",
            fontSize: 13,
            fontWeight: 700,
            fill: active ? "#FFFFFF" : "#334155",
            textAlign: "center" as const,
          },
        ];
      }),
    ],
  },
  {
    id: "ui_wdg_wallet_bar",
    name: "Wallet Balance & Quick Actions",
    category: "Widget & App UI",
    level: "Medium",
    description: "Kartu saldo dompet digital dengan 3 tombol cepat Pay, Top up & Explore.",
    tags: ["wallet", "saldo", "gopay", "payment", "superapp", "widget"],
    previewBg: "#0F172A",
    boxWidth: 380,
    boxHeight: 112,
    layers: [
      { kind: "rect", name: "Shell", dx: 0, dy: 0, width: 380, height: 112, fill: "#0284C7", cornerRadius: 22 },
      { kind: "rect", name: "Bal Card", dx: 14, dy: 14, width: 164, height: 84, fill: "#FFFFFF", cornerRadius: 16 },
      { kind: "text", name: "Lbl", dx: 26, dy: 24, width: 140, height: 16, text: "ASLI Pay Saldo", fontFamily: "DM Sans", fontSize: 11, fontWeight: 700, fill: "#0284C7" },
      { kind: "text", name: "Amt", dx: 26, dy: 46, width: 140, height: 24, text: "Rp 500.000", fontFamily: "Plus Jakarta Sans", fontSize: 18, fontWeight: 800, fill: "#0F172A" },
      { kind: "text", name: "Sub", dx: 26, dy: 72, width: 140, height: 16, text: "1.250 Poin Aktif", fontFamily: "DM Sans", fontSize: 11, fontWeight: 600, fill: "#16A34A" },
      { kind: "rect", name: "A1", dx: 192, dy: 22, width: 50, height: 50, fill: "rgba(255,255,255,0.2)", cornerRadius: 14 },
      { kind: "text", name: "A1I", dx: 192, dy: vy(22, 50, 18), width: 50, height: 22, text: "↑", fontFamily: "Plus Jakarta Sans", fontSize: 18, fontWeight: 800, fill: "#FFFFFF", textAlign: "center" },
      { kind: "text", name: "A1L", dx: 188, dy: 78, width: 58, height: 16, text: "Bayar", fontFamily: "DM Sans", fontSize: 11, fontWeight: 700, fill: "#FFFFFF", textAlign: "center" },
      { kind: "rect", name: "A2", dx: 254, dy: 22, width: 50, height: 50, fill: "rgba(255,255,255,0.2)", cornerRadius: 14 },
      { kind: "text", name: "A2I", dx: 254, dy: vy(22, 50, 20), width: 50, height: 22, text: "+", fontFamily: "Plus Jakarta Sans", fontSize: 20, fontWeight: 800, fill: "#FFFFFF", textAlign: "center" },
      { kind: "text", name: "A2L", dx: 250, dy: 78, width: 58, height: 16, text: "Top up", fontFamily: "DM Sans", fontSize: 11, fontWeight: 700, fill: "#FFFFFF", textAlign: "center" },
      { kind: "rect", name: "A3", dx: 316, dy: 22, width: 50, height: 50, fill: "rgba(255,255,255,0.2)", cornerRadius: 14 },
      { kind: "text", name: "A3I", dx: 316, dy: vy(22, 50, 18), width: 50, height: 22, text: "◎", fontFamily: "Plus Jakarta Sans", fontSize: 18, fontWeight: 800, fill: "#FFFFFF", textAlign: "center" },
      { kind: "text", name: "A3L", dx: 312, dy: 78, width: 58, height: 16, text: "Tiket", fontFamily: "DM Sans", fontSize: 11, fontWeight: 700, fill: "#FFFFFF", textAlign: "center" },
    ],
  },
  {
    id: "ui_wdg_route_card",
    name: "Pickup & Destination Route",
    category: "Widget & App UI",
    level: "Medium",
    description: "Kartu input titik jemput dan tujuan dengan pin warna serta tombol pilih peta.",
    tags: ["route", "pickup", "destination", "map", "travel", "superapp", "widget"],
    previewBg: "#F1F5F9",
    boxWidth: 380,
    boxHeight: 158,
    layers: [
      { kind: "rect", name: "Card", dx: 0, dy: 0, width: 380, height: 158, fill: "#FFFFFF", strokeColor: "#E2E8F0", strokeWidth: 1.5, cornerRadius: 22 },
      { kind: "circle", name: "Pin Start", dx: 22, dy: 28, width: 16, height: 16, fill: "#16A34A" },
      { kind: "line", name: "Connector", dx: 29, dy: 48, width: 2, height: 28, strokeColor: "#CBD5E1", strokeWidth: 2, strokeStyle: "dotted" },
      { kind: "circle", name: "Pin End", dx: 22, dy: 82, width: 16, height: 16, fill: "#F97316" },
      { kind: "text", name: "Start", dx: 52, dy: 25, width: 304, height: 22, text: "Terminal 3 · Bandara Soekarno-Hatta", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 700, fill: "#0F172A" },
      { kind: "line", name: "Div", dx: 52, dy: 62, width: 304, height: 1, strokeColor: "#F1F5F9", strokeWidth: 1 },
      { kind: "text", name: "End", dx: 52, dy: 79, width: 304, height: 22, text: "ASLI Tower · SCBD Jakarta Selatan", fontFamily: "Plus Jakarta Sans", fontSize: 14, fontWeight: 700, fill: "#0F172A" },
      { kind: "rect", name: "Map Pill", dx: 22, dy: 112, width: 146, height: 28, fill: "#F1F5F9", cornerRadius: 14 },
      { kind: "text", name: "Map Txt", dx: 22, dy: vy(112, 28, 11), width: 146, height: 14, text: "◎  Pilih lewat peta", fontFamily: "DM Sans", fontSize: 11, fontWeight: 700, fill: "#334155", textAlign: "center" },
    ],
  },
];

// ======================================================
// BUILDER: CONVERT UI/UX TEMPLATE -> GROUPED GraphicNode[]
// ======================================================
export function buildUiUxNodes(tpl: UiUxTemplate, artboard: Artboard): GraphicNode[] {
  const bw = Math.max(120, tpl.boxWidth);
  const bh = Math.max(40, tpl.boxHeight);

  // Scale gracefully if component is wider/taller than 86% of artboard
  const maxW = artboard.width * 0.86;
  const maxH = artboard.height * 0.84;
  const scale = Math.min(1, maxW / bw, maxH / bh);

  const scaledW = bw * scale;
  const scaledH = bh * scale;
  const startX = Math.round((artboard.width - scaledW) / 2);
  const startY = Math.round((artboard.height - scaledH) / 2);
  const groupId = uid("grp");

  return tpl.layers.map((layer): GraphicNode => {
    const fillStyle: FillStyle =
      typeof layer.fill === "object" && layer.fill
        ? { ...layer.fill }
        : { type: "solid", color: layer.fill || (layer.kind === "text" ? "#0F172A" : "transparent") };

    const base: GraphicNode = {
      id: uid("nd"),
      artboardId: artboard.id,
      groupId,
      type: layer.kind,
      name: layer.name,
      x: Math.round(startX + layer.dx * scale),
      y: Math.round(startY + layer.dy * scale),
      width: Math.max(2, Math.round(layer.width * scale)),
      height: Math.max(2, Math.round(layer.height * scale)),
      rotation: layer.rotation ?? 0,
      opacity: layer.opacity ?? 1,
      fill: fillStyle,
      strokeColor: layer.strokeColor,
      strokeWidth: layer.strokeWidth !== undefined ? Math.max(1, Math.round(layer.strokeWidth * scale * 10) / 10) : undefined,
      strokeStyle: layer.strokeStyle,
      cornerRadius: layer.cornerRadius !== undefined ? Math.round(layer.cornerRadius * scale) : undefined,
      lockRadius: layer.cornerRadius && layer.cornerRadius > 0 ? true : undefined,
      shadowEnabled: layer.shadowEnabled,
      shadowColor: layer.shadowColor,
      shadowBlur: layer.shadowBlur !== undefined ? Math.round(layer.shadowBlur * scale) : undefined,
      shadowOffsetX: layer.shadowOffsetX !== undefined ? Math.round(layer.shadowOffsetX * scale) : undefined,
      shadowOffsetY: layer.shadowOffsetY !== undefined ? Math.round(layer.shadowOffsetY * scale) : undefined,
    };

    if (layer.kind === "text") {
      base.text = layer.text || "";
      base.fontFamily = layer.fontFamily || "Plus Jakarta Sans";
      base.fontSize = Math.max(8, Math.round((layer.fontSize || 14) * scale));
      base.fontWeight = layer.fontWeight ?? 600;
      base.fontStyle = layer.fontStyle ?? "normal";
      base.textAlign = layer.textAlign ?? "left";
      base.lineHeight = layer.lineHeight ?? 1.25;
      base.letterSpacing = layer.letterSpacing ? Math.round(layer.letterSpacing * scale * 10) / 10 : 0;
      base.textTransform = layer.textTransform ?? "none";
    } else if (layer.kind === "image") {
      base.src = layer.src;
      base.originalSrc = layer.src;
      base.imageFit = layer.imageFit ?? "contain";
    }

    return base;
  });
}
