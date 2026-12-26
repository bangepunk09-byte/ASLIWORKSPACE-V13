import { uid, type Artboard, type GraphicNode } from "./studioTypes";

export type TypographyPairingCategory =
  | "Kinetic & Sosial"
  | "Editorial & Old Money"
  | "Modern & Brand"
  | "Script & Estetik"
  | "Poster & Promo"
  | "Quote & Minimal";

export const TYPOGRAPHY_PAIRING_CATEGORIES: Array<"Semua" | TypographyPairingCategory> = [
  "Semua",
  "Kinetic & Sosial",
  "Editorial & Old Money",
  "Modern & Brand",
  "Script & Estetik",
  "Poster & Promo",
  "Quote & Minimal",
];

export interface PairingLayerSpec {
  kind?: "text" | "rect";
  name: string;
  text?: string;
  /** X offset within nominal 720px lockup box */
  dx: number;
  /** Y offset within nominal 380px lockup box */
  dy: number;
  width: number;
  height: number;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
  fontStyle?: "normal" | "italic";
  letterSpacing?: number;
  lineHeight?: number;
  textAlign?: "left" | "center" | "right";
  textTransform?: "none" | "uppercase" | "lowercase" | "capitalize";
  color: string;
  textBgColor?: string;
  textOutlineColor?: string;
  textOutlineWidth?: number;
  rotation?: number;
  opacity?: number;
  cornerRadius?: number;
}

export interface TypographyPairingTemplate {
  id: string;
  name: string;
  category: TypographyPairingCategory;
  headingFont: string;
  bodyFont: string;
  fontsLabel: string;
  previewBg: string;
  darkPreview?: boolean;
  boxWidth: number;
  boxHeight: number;
  layers: PairingLayerSpec[];
}

function hexLuminance(hex: string): number {
  const clean = (hex || "#FFFFFF").replace("#", "");
  if (clean.length !== 6) return 1;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

interface RawSpec {
  name: string;
  category: TypographyPairingCategory;
  layout: "kinetic-badge" | "echo-stack" | "editorial-serif" | "modern-split" | "script-combo" | "promo-poster" | "quote-minimal";
  hFont: string;
  bFont: string;
  hText: string;
  subText: string;
  kicker?: string;
  accent?: string;
  previewBg?: string;
  dark?: boolean;
  hItalic?: boolean;
  bItalic?: boolean;
  align?: "left" | "center";
}

function buildSpecTemplate(idx: number, s: RawSpec): TypographyPairingTemplate {
  const dark = Boolean(s.dark);
  const previewBg = s.previewBg || (dark ? "#0B0E14" : "#FAF8F4");
  const fg = dark ? "#F8FAFC" : "#0F172A";
  const subFg = dark ? "#CBD5E1" : "#475569";
  const accent = s.accent || "#FF5364";
  const kicker = s.kicker || "EDITION 2026";
  const align = s.align || (s.layout === "kinetic-badge" || s.layout === "editorial-serif" || s.layout === "script-combo" || s.layout === "quote-minimal" ? "center" : "left");

  const layers: PairingLayerSpec[] = [];
  let boxW = 720;
  let boxH = 340;

  if (s.layout === "kinetic-badge") {
    boxW = 740;
    boxH = 320;
    layers.push({
      kind: "text",
      name: "Kicker Label",
      text: kicker,
      dx: 120,
      dy: 24,
      width: 500,
      height: 36,
      fontFamily: "Space Mono",
      fontSize: 18,
      fontWeight: 700,
      letterSpacing: 3,
      textTransform: "uppercase",
      textAlign: "center",
      color: accent,
    });
    layers.push({
      kind: "text",
      name: "Kinetic Highlight",
      text: s.hText,
      dx: 40,
      dy: 74,
      width: 660,
      height: 112,
      fontFamily: s.hFont,
      fontSize: 74,
      fontWeight: 800,
      fontStyle: s.hItalic ? "italic" : "normal",
      letterSpacing: -1,
      lineHeight: 1.05,
      textAlign: "center",
      textTransform: "uppercase",
      color: "#FFFFFF",
      textBgColor: accent,
    });
    layers.push({
      kind: "text",
      name: "Supporting Copy",
      text: s.subText,
      dx: 70,
      dy: 212,
      width: 600,
      height: 82,
      fontFamily: s.bFont,
      fontSize: 28,
      fontWeight: 600,
      fontStyle: s.bItalic ? "italic" : "normal",
      letterSpacing: 0.5,
      lineHeight: 1.3,
      textAlign: "center",
      color: fg,
    });
  } else if (s.layout === "echo-stack") {
    boxW = 720;
    boxH = 360;
    layers.push({
      kind: "text",
      name: "Main Echo Headline",
      text: s.hText,
      dx: 30,
      dy: 20,
      width: 660,
      height: 94,
      fontFamily: s.hFont,
      fontSize: 82,
      fontWeight: 800,
      lineHeight: 1,
      letterSpacing: -1.5,
      textAlign: "center",
      textTransform: "uppercase",
      color: fg,
    });
    layers.push({
      kind: "text",
      name: "Outline Echo 1",
      text: s.hText,
      dx: 30,
      dy: 108,
      width: 660,
      height: 94,
      fontFamily: s.hFont,
      fontSize: 82,
      fontWeight: 800,
      lineHeight: 1,
      letterSpacing: -1.5,
      textAlign: "center",
      textTransform: "uppercase",
      color: "transparent",
      textOutlineColor: accent,
      textOutlineWidth: 2,
    });
    layers.push({
      kind: "text",
      name: "Outline Echo 2",
      text: s.hText,
      dx: 30,
      dy: 196,
      width: 660,
      height: 94,
      fontFamily: s.hFont,
      fontSize: 82,
      fontWeight: 800,
      lineHeight: 1,
      letterSpacing: -1.5,
      textAlign: "center",
      textTransform: "uppercase",
      color: "transparent",
      textOutlineColor: dark ? "#64748B" : "#94A3B8",
      textOutlineWidth: 1.5,
      opacity: 0.72,
    });
    layers.push({
      kind: "text",
      name: "Echo Tagline",
      text: s.subText,
      dx: 120,
      dy: 302,
      width: 480,
      height: 40,
      fontFamily: s.bFont,
      fontSize: 22,
      fontWeight: 700,
      letterSpacing: 3,
      textTransform: "uppercase",
      textAlign: "center",
      color: "#FFFFFF",
      textBgColor: accent,
    });
  } else if (s.layout === "editorial-serif") {
    boxW = 740;
    boxH = 350;
    layers.push({
      kind: "text",
      name: "Editorial Eyebrow",
      text: kicker,
      dx: 90,
      dy: 20,
      width: 560,
      height: 36,
      fontFamily: s.bFont,
      fontSize: 20,
      fontWeight: 600,
      letterSpacing: 5,
      textTransform: "uppercase",
      textAlign: "center",
      color: accent,
    });
    layers.push({
      kind: "text",
      name: "Editorial Title",
      text: s.hText,
      dx: 20,
      dy: 68,
      width: 700,
      height: 150,
      fontFamily: s.hFont,
      fontSize: 86,
      fontWeight: 700,
      fontStyle: s.hItalic ? "italic" : "normal",
      letterSpacing: -1.5,
      lineHeight: 1.02,
      textAlign: "center",
      color: fg,
    });
    layers.push({
      kind: "rect",
      name: "Hairline Rule",
      dx: 290,
      dy: 234,
      width: 160,
      height: 3,
      color: accent,
      cornerRadius: 2,
    });
    layers.push({
      kind: "text",
      name: "Editorial Subhead",
      text: s.subText,
      dx: 70,
      dy: 254,
      width: 600,
      height: 76,
      fontFamily: s.bFont,
      fontSize: 24,
      fontWeight: 500,
      fontStyle: s.bItalic ? "italic" : "normal",
      letterSpacing: 1.5,
      lineHeight: 1.35,
      textAlign: "center",
      color: subFg,
    });
  } else if (s.layout === "modern-split") {
    boxW = 740;
    boxH = 320;
    layers.push({
      kind: "rect",
      name: "Accent Bar",
      dx: 24,
      dy: 26,
      width: 76,
      height: 8,
      color: accent,
      cornerRadius: 4,
    });
    layers.push({
      kind: "text",
      name: "Modern Kicker",
      text: kicker,
      dx: 116,
      dy: 16,
      width: 500,
      height: 34,
      fontFamily: s.bFont,
      fontSize: 20,
      fontWeight: 700,
      letterSpacing: 2.5,
      textTransform: "uppercase",
      textAlign: "left",
      color: accent,
    });
    layers.push({
      kind: "text",
      name: "Modern Display",
      text: s.hText,
      dx: 24,
      dy: 64,
      width: 690,
      height: 150,
      fontFamily: s.hFont,
      fontSize: 78,
      fontWeight: 800,
      fontStyle: s.hItalic ? "italic" : "normal",
      letterSpacing: -1.5,
      lineHeight: 1.04,
      textAlign: align,
      color: fg,
    });
    layers.push({
      kind: "text",
      name: "Modern Body",
      text: s.subText,
      dx: 24,
      dy: 226,
      width: 660,
      height: 76,
      fontFamily: s.bFont,
      fontSize: 26,
      fontWeight: 500,
      lineHeight: 1.4,
      textAlign: align,
      color: subFg,
    });
  } else if (s.layout === "script-combo") {
    boxW = 740;
    boxH = 340;
    layers.push({
      kind: "text",
      name: "Script Accent",
      text: s.hText,
      dx: 30,
      dy: 20,
      width: 680,
      height: 132,
      fontFamily: s.hFont,
      fontSize: 92,
      fontWeight: 700,
      lineHeight: 1.05,
      textAlign: "center",
      color: accent,
      rotation: -2,
    });
    layers.push({
      kind: "text",
      name: "Primary Pairing Word",
      text: s.subText,
      dx: 40,
      dy: 158,
      width: 660,
      height: 92,
      fontFamily: s.bFont,
      fontSize: 56,
      fontWeight: 700,
      fontStyle: s.bItalic ? "italic" : "normal",
      letterSpacing: 3,
      textTransform: "uppercase",
      lineHeight: 1.1,
      textAlign: "center",
      color: fg,
    });
    layers.push({
      kind: "text",
      name: "Signature Stamp",
      text: kicker,
      dx: 170,
      dy: 264,
      width: 400,
      height: 44,
      fontFamily: "Space Mono",
      fontSize: 18,
      fontWeight: 700,
      letterSpacing: 3,
      textTransform: "uppercase",
      textAlign: "center",
      color: subFg,
    });
  } else if (s.layout === "promo-poster") {
    boxW = 740;
    boxH = 360;
    layers.push({
      kind: "text",
      name: "Promo Badge",
      text: kicker,
      dx: 40,
      dy: 18,
      width: 320,
      height: 44,
      fontFamily: s.bFont,
      fontSize: 22,
      fontWeight: 700,
      letterSpacing: 2,
      textTransform: "uppercase",
      textAlign: "center",
      color: "#FFFFFF",
      textBgColor: accent,
      rotation: -2,
    });
    layers.push({
      kind: "text",
      name: "Promo Giant Display",
      text: s.hText,
      dx: 30,
      dy: 78,
      width: 680,
      height: 165,
      fontFamily: s.hFont,
      fontSize: 94,
      fontWeight: 800,
      lineHeight: 0.96,
      letterSpacing: -1,
      textTransform: "uppercase",
      textAlign: "left",
      color: fg,
    });
    layers.push({
      kind: "text",
      name: "Promo Details",
      text: s.subText,
      dx: 34,
      dy: 260,
      width: 660,
      height: 76,
      fontFamily: s.bFont,
      fontSize: 28,
      fontWeight: 600,
      lineHeight: 1.35,
      textAlign: "left",
      color: subFg,
    });
  } else {
    // quote-minimal
    boxW = 740;
    boxH = 330;
    layers.push({
      kind: "text",
      name: "Quote Mark",
      text: "“",
      dx: 310,
      dy: 4,
      width: 120,
      height: 70,
      fontFamily: s.hFont,
      fontSize: 82,
      fontWeight: 700,
      textAlign: "center",
      color: accent,
    });
    layers.push({
      kind: "text",
      name: "Quote Headline",
      text: s.hText,
      dx: 40,
      dy: 68,
      width: 660,
      height: 155,
      fontFamily: s.hFont,
      fontSize: 52,
      fontWeight: 700,
      fontStyle: s.hItalic ? "italic" : "normal",
      lineHeight: 1.18,
      textAlign: "center",
      color: fg,
    });
    layers.push({
      kind: "text",
      name: "Quote Attribution",
      text: `— ${s.subText}`,
      dx: 120,
      dy: 244,
      width: 500,
      height: 44,
      fontFamily: s.bFont,
      fontSize: 22,
      fontWeight: 600,
      letterSpacing: 2,
      textTransform: "uppercase",
      textAlign: "center",
      color: subFg,
    });
  }

  return {
    id: `tp_${String(idx + 1).padStart(3, "0")}`,
    name: s.name,
    category: s.category,
    headingFont: s.hFont,
    bodyFont: s.bFont,
    fontsLabel: `${s.hFont} + ${s.bFont}`,
    previewBg,
    darkPreview: dark,
    boxWidth: boxW,
    boxHeight: boxH,
    layers,
  };
}

const RAW_SPECS: RawSpec[] = [
  // ================= 1. KINETIC & SOSIAL (28) =================
  { name: "Digital Romantic", category: "Kinetic & Sosial", layout: "kinetic-badge", hFont: "Anton", bFont: "DM Sans", hText: "DIGITAL ROMANTIC", subText: "Modern storytelling untuk konten visual harian", kicker: "SOCIAL PACK · 01", accent: "#2563EB", dark: true },
  { name: "Gravity Why Not", category: "Kinetic & Sosial", layout: "echo-stack", hFont: "Archivo Black", bFont: "Space Mono", hText: "WHY NOT", subText: "BREAK THE RULES · 2026", accent: "#2563EB", dark: true },
  { name: "Big Sales Pop", category: "Kinetic & Sosial", layout: "kinetic-badge", hFont: "Bebas Neue", bFont: "Plus Jakarta Sans", hText: "BIG SALES NOW", subText: "Diskon terbatas hingga 70% di semua katalog", kicker: "LIVE CAMPAIGN", accent: "#FF5364", dark: true },
  { name: "Urban Style Fashion", category: "Kinetic & Sosial", layout: "kinetic-badge", hFont: "Unbounded", bFont: "DM Sans", hText: "URBAN STYLE", subText: "Streetwear lookbook & koleksi kapsul terbaru", kicker: "NEW SEASON", accent: "#2563EB", dark: false, previewBg: "#FFFFFF" },
  { name: "Easy Go Kinetic", category: "Kinetic & Sosial", layout: "echo-stack", hFont: "Oswald", bFont: "Space Grotesk", hText: "EASY GO", subText: "FAST DELIVERY · ANYWHERE", accent: "#FF5364", dark: false, previewBg: "#F8FAFC" },
  { name: "Streaming Live", category: "Kinetic & Sosial", layout: "kinetic-badge", hFont: "Barlow Condensed", bFont: "Space Mono", hText: "LIVE STREAMING", subText: "Tayang eksklusif malam ini pukul 20.00 WIB", kicker: "ON AIR · 4K", accent: "#DC2626", dark: true },
  { name: "Open Account CTA", category: "Kinetic & Sosial", layout: "kinetic-badge", hFont: "Big Shoulders Display", bFont: "Plus Jakarta Sans", hText: "OPEN ONLINE", subText: "Daftar cepat dalam 2 menit tanpa biaya admin", kicker: "FINTECH BRIEF", accent: "#CA8A04", dark: true },
  { name: "Well Done Echo", category: "Kinetic & Sosial", layout: "echo-stack", hFont: "Syne", bFont: "DM Sans", hText: "WELL DONE!", subText: "MILESTONE ACHIEVED", accent: "#10B981", dark: true },
  { name: "Zoom Conference", category: "Kinetic & Sosial", layout: "kinetic-badge", hFont: "Anton", bFont: "Manrope", hText: "LIVE WEBINAR", subText: "Strategi kreatif & growth digital bersama tim", kicker: "SPEAKER SERIES", accent: "#4F46E5", dark: false, previewBg: "#F5F7FB" },
  { name: "Digital Airlines", category: "Kinetic & Sosial", layout: "kinetic-badge", hFont: "Barlow Condensed", bFont: "DM Sans", hText: "DIGITAL FLIGHT", subText: "Jelajahi destinasi kreatif tanpa batas", kicker: "BOARDING PASS", accent: "#0EA5E9", dark: true },
  { name: "Orly Stacked", category: "Kinetic & Sosial", layout: "echo-stack", hFont: "Montserrat", bFont: "Space Mono", hText: "ORLY?!", subText: "TRENDING TOPIC OF THE WEEK", accent: "#EC4899", dark: true },
  { name: "Activism Home", category: "Kinetic & Sosial", layout: "kinetic-badge", hFont: "Archivo Black", bFont: "Outfit", hText: "CREATE AT HOME", subText: "Bangun karya berdampak langsung dari studio Anda", kicker: "CREATOR LAB", accent: "#0F172A", dark: false, previewBg: "#FFFFFF" },
  { name: "Food Delivery Rush", category: "Kinetic & Sosial", layout: "kinetic-badge", hFont: "Bebas Neue", bFont: "Poppins", hText: "FOOD DELIVERY", subText: "Gratis ongkir setiap pemesanan siang ini", kicker: "EXPRESS 20 MIN", accent: "#EA580C", dark: false, previewBg: "#FFF7ED" },
  { name: "Nanny Services Pro", category: "Kinetic & Sosial", layout: "kinetic-badge", hFont: "Unbounded", bFont: "Plus Jakarta Sans", hText: "TRUSTED CARE", subText: "Layanan profesional terverifikasi setiap hari", kicker: "FAMILY CARE", accent: "#059669", dark: true },
  { name: "Motion Media Group", category: "Kinetic & Sosial", layout: "echo-stack", hFont: "Oswald", bFont: "DM Sans", hText: "MOTION LAB", subText: "VISUAL PRODUCTION HOUSE", accent: "#FF5364", dark: true },
  { name: "Night Shift Drop", category: "Kinetic & Sosial", layout: "kinetic-badge", hFont: "Big Shoulders Display", bFont: "Space Mono", hText: "NIGHT SHIFT", subText: "Koleksi edisi malam rilis terbatas 100 unit", kicker: "DROP 04 · MIDNIGHT", accent: "#6366F1", dark: true },
  { name: "Reels Hook Bold", category: "Kinetic & Sosial", layout: "kinetic-badge", hFont: "Anton", bFont: "Plus Jakarta Sans", hText: "STOP SCROLLING", subText: "3 rahasia desain feed yang langsung dilirik", kicker: "REELS HOOK", accent: "#FF5364", dark: true },
  { name: "Podcast Mic On", category: "Kinetic & Sosial", layout: "echo-stack", hFont: "Barlow Condensed", bFont: "Space Mono", hText: "EPISODE 42", subText: "DEEP CONVERSATION · AUDIO", accent: "#F59E0B", dark: true },
  { name: "Yellow Fever Studio", category: "Kinetic & Sosial", layout: "kinetic-badge", hFont: "Archivo Black", bFont: "DM Sans", hText: "BOLD YELLOW", subText: "Kontras tinggi untuk iklan performa maksimal", kicker: "HIGH CTR AD", accent: "#D97706", dark: false, previewBg: "#FEF9C3" },
  { name: "Mask Dress Editorial", category: "Kinetic & Sosial", layout: "kinetic-badge", hFont: "Syne", bFont: "Space Grotesk", hText: "DRESS CODE", subText: "Eksplorasi siluet modern dalam warna monokrom", kicker: "LOOKBOOK", accent: "#7C3AED", dark: true },
  { name: "National Tour 26", category: "Kinetic & Sosial", layout: "echo-stack", hFont: "Bebas Neue", bFont: "Montserrat", hText: "JAKARTA LIVE", subText: "FESTIVAL MUSIK & KREATIF", accent: "#2563EB", dark: true },
  { name: "Cyber Pulse Promo", category: "Kinetic & Sosial", layout: "kinetic-badge", hFont: "Space Grotesk", bFont: "Space Mono", hText: "FUTURE READY", subText: "Otomatisasi alur kerja desain dengan presisi", kicker: "SYSTEM UPDATE", accent: "#0891B2", dark: true },
  { name: "Creator Spotlight", category: "Kinetic & Sosial", layout: "kinetic-badge", hFont: "Oswald", bFont: "Poppins", hText: "CREATOR PICK", subText: "Pilihan kurator minggu ini di ASLISPACE", kicker: "FEATURED", accent: "#E11D48", dark: false, previewBg: "#FFF1F2" },
  { name: "Taxi Express Headline", category: "Kinetic & Sosial", layout: "echo-stack", hFont: "Anton", bFont: "DM Sans", hText: "GO FASTER", subText: "SOLUSI MOBILITAS HARIAN", accent: "#F59E0B", dark: true },
  { name: "Social Club Stamp", category: "Kinetic & Sosial", layout: "kinetic-badge", hFont: "Big Shoulders Display", bFont: "Space Mono", hText: "SOCIAL CLUB", subText: "Komunitas desainer, fotografer & kreator video", kicker: "MEMBER PASS", accent: "#FF5364", dark: false, previewBg: "#FFFFFF" },
  { name: "Viral Story Opener", category: "Kinetic & Sosial", layout: "kinetic-badge", hFont: "Unbounded", bFont: "Manrope", hText: "NEW UPDATE", subText: "Swipe ke atas untuk melihat fitur terbarunya", kicker: "STORY PACK", accent: "#2563EB", dark: true },
  { name: "Brutal Grid Tag", category: "Kinetic & Sosial", layout: "echo-stack", hFont: "Archivo Black", bFont: "JetBrains Mono", hText: "RAW TYPE", subText: "MODULAR SWISS LAYOUT", accent: "#0F172A", dark: false, previewBg: "#F1F5F9" },
  { name: "Midnight Radio", category: "Kinetic & Sosial", layout: "kinetic-badge", hFont: "Montserrat", bFont: "Space Mono", hText: "FM 104.2 LIVE", subText: "Putar playlist pilihan studio sepanjang hari", kicker: "SOUND SESSION", accent: "#9333EA", dark: true },

  // ================= 2. EDITORIAL & OLD MONEY (28) =================
  { name: "Old Money Classic", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Playfair Display", bFont: "Plus Jakarta Sans", hText: "Old Money", subText: "Elegansi klasik dengan tipografi serif kontras tinggi", kicker: "HERITAGE EDITION", accent: "#92400E", previewBg: "#FAF7F2", hItalic: true },
  { name: "Bodoni Luxe Atelier", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Bodoni Moda", bFont: "DM Sans", hText: "ATELIER NOIR", subText: "Koleksi eksklusif busana & aksesori musim gugur", kicker: "AUTUMN ARCHIVE", accent: "#1E293B", previewBg: "#F5F2EB" },
  { name: "Cormorant Heritage", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Cormorant Garamond", bFont: "Montserrat", hText: "Eternal Elegance", subText: "Kesempurnaan detail dalam setiap garis huruf", kicker: "MAISON SERIES", accent: "#9F1239", previewBg: "#FFF8F6", hItalic: true },
  { name: "Cinzel Royal Title", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Cinzel", bFont: "Lora", hText: "THE MONOGRAPH", subText: "Arsip sejarah arsitektur dan seni rupa modern", kicker: "CHAPTER 01", accent: "#B45309", previewBg: "#FEFCE8" },
  { name: "Instrument Editorial", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Instrument Serif", bFont: "DM Sans", hText: "Quiet Luxury", subText: "Estetika tenang yang berbicara lewat kualitas bahan", kicker: "VOGUE JOURNAL", accent: "#334155", previewBg: "#F8FAFC", hItalic: true },
  { name: "DM Serif Broadsheet", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "DM Serif Display", bFont: "Plus Jakarta Sans", hText: "Sunday Times", subText: "Liputan mendalam gaya hidup dan budaya urban", kicker: "SUNDAY ISSUE", accent: "#DC2626", previewBg: "#FFFFFF" },
  { name: "Fraunces Artisan", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Fraunces", bFont: "Manrope", hText: "Fine Craft", subText: "Kopi single origin dipanggang perlahan tiap pagi", kicker: "ROASTERY CO.", accent: "#78350F", previewBg: "#FAF5EE", hItalic: true },
  { name: "Libre Classic Press", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Libre Baskerville", bFont: "Poppins", hText: "London Studio", subText: "Publikasi desain editorial & fotografi dokumenter", kicker: "EST. 1998", accent: "#1E3A8A", previewBg: "#F8FAFC" },
  { name: "Lora Poetic Cover", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Lora", bFont: "Outfit", hText: "Slow Living", subText: "Menemukan ketenangan di tengah ritme kota cepat", kicker: "MINDFUL ISSUE", accent: "#15803D", previewBg: "#F0FDF4", hItalic: true },
  { name: "Playfair Opposites", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Playfair Display", bFont: "Space Grotesk", hText: "FONT PAIRINGS", subText: "Perpaduan serif ikonik dan sans geometris rapi", kicker: "DESIGN GUIDE", accent: "#FF5364", previewBg: "#FFFFFF" },
  { name: "Velvet Evening", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Cormorant Garamond", bFont: "Plus Jakarta Sans", hText: "Velvet Gala", subText: "Malam apresiasi seni & jamuan makan malam privat", kicker: "INVITATION ONLY", accent: "#F59E0B", previewBg: "#0F172A", dark: true, hItalic: true },
  { name: "Milan Runway", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Bodoni Moda", bFont: "Montserrat", hText: "MILANO 2026", subText: "Koleksi siap pakai dengan siluet arsitektural", kicker: "FASHION WEEK", accent: "#E11D48", previewBg: "#FFFFFF" },
  { name: "Parisian Cafe", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Playfair Display", bFont: "Lora", hText: "Café Lumière", subText: "Croissant hangat, espresso klasik & musik akustik", kicker: "RUE SAINT-HONORÉ", accent: "#B45309", previewBg: "#FFFBEB", hItalic: true },
  { name: "Architectural Digest", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Cinzel", bFont: "DM Sans", hText: "PAVILION HOUSE", subText: "Hunian tropis minimalis dengan pencahayaan alami", kicker: "RESIDENCE 08", accent: "#0F172A", previewBg: "#F8FAFC" },
  { name: "Museum Exhibition", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "DM Serif Display", bFont: "Space Mono", hText: "FORM & LIGHT", subText: "Pameran retrospektif fotografi monokrom", kicker: "GALERI NASIONAL", accent: "#FF5364", previewBg: "#FFFFFF" },
  { name: "Bespoke Tailoring", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Fraunces", bFont: "Plus Jakarta Sans", hText: "Savile Cut", subText: "Jas jahitan tangan dengan wol premium pilihan", kicker: "BESPOKE SUITS", accent: "#1E293B", previewBg: "#F1F5F9" },
  { name: "Vintage Winery", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Instrument Serif", bFont: "Manrope", hText: "Reserve 1984", subText: "Aroma oak klasik dengan rasa buah yang seimbang", kicker: "ESTATE BOTTLED", accent: "#7F1D1D", previewBg: "#FEF2F2", hItalic: true },
  { name: "Sovereign Watch", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Cinzel", bFont: "Outfit", hText: "CHRONOGRAPH", subText: "Presisi mekanik Swiss dalam balutan titanium", kicker: "LIMITED 50 PCS", accent: "#D97706", previewBg: "#0B0E14", dark: true },
  { name: "Editorial Book Review", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Libre Baskerville", bFont: "DM Sans", hText: "The Art of Type", subText: "Ulasan mendalam tentang proporsi dan ritme baca", kicker: "LITERARY ESSAY", accent: "#4338CA", previewBg: "#EEF2FF", hItalic: true },
  { name: "Botanical Journal", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Cormorant Garamond", bFont: "Poppins", hText: "Flora Botanica", subText: "Ekstrak tumbuhan alami untuk perawatan kulit harian", kicker: "ORGANIC SERIES", accent: "#166534", previewBg: "#F0FDF4" },
  { name: "Grand Hotel Lobby", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Bodoni Moda", bFont: "Plus Jakarta Sans", hText: "THE IMPERIAL", subText: "Kemewahan abadi di jantung pusat kota", kicker: "FIVE STAR STAY", accent: "#B45309", previewBg: "#1E1B18", dark: true },
  { name: "Opera House Night", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Playfair Display", bFont: "Space Mono", hText: "SYMPHONY NO. 9", subText: "Pertunjukan orkestra klasik akhir pekan", kicker: "CONCERT HALL", accent: "#FB7185", previewBg: "#0F172A", dark: true, hItalic: true },
  { name: "Nordic Ceramic", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Lora", bFont: "Manrope", hText: "Stoneware Atelier", subText: "Keramik buatan tangan dengan glasir matte alami", kicker: "CRAFT COLLECTION", accent: "#57534E", previewBg: "#FAF9F6" },
  { name: "Private Library", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "DM Serif Display", bFont: "Lora", hText: "Rare Editions", subText: "Katalog buku seni dan fotografi langka", kicker: "ARCHIVE ROOM", accent: "#92400E", previewBg: "#FFFDF7", hItalic: true },
  { name: "Signature Fragrance", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Instrument Serif", bFont: "Outfit", hText: "Eau de Cèdre", subText: "Keharuman kayu cedar, bergamot, dan amber lembut", kicker: "PARFUM EXTRAIT", accent: "#0F172A", previewBg: "#F8FAFC" },
  { name: "Gallery Vernissage", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Fraunces", bFont: "DM Sans", hText: "OPENING NIGHT", subText: "Karya instalasi cahaya & patung kontemporer", kicker: "PRIVATE PREVIEW", accent: "#E11D48", previewBg: "#FFFFFF" },
  { name: "Timeless Portrait", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Playfair Display", bFont: "Montserrat", hText: "Monochrome Soul", subText: "Potret studio dengan pencahayaan dramatis klasik", kicker: "PORTRAITURE", accent: "#334155", previewBg: "#F8FAFC", hItalic: true },
  { name: "Heirloom Jewelry", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Cinzel", bFont: "Plus Jakarta Sans", hText: "AURUM FINE GOLD", subText: "Perhiasan emas 18K dengan berlian bersertifikat", kicker: "FINE JEWELRY", accent: "#CA8A04", previewBg: "#111827", dark: true },

  // ================= 3. MODERN & BRAND (28) =================
  { name: "Net Revenue Sync", category: "Modern & Brand", layout: "modern-split", hFont: "Syne", bFont: "DM Sans", hText: "TEAM SYNC 2026", subText: "Laporan pertumbuhan kuartal pertama & target baru", kicker: "EXECUTIVE BRIEF", accent: "#FF5364", previewBg: "#FFFFFF" },
  { name: "Pivot Strategy Pro", category: "Modern & Brand", layout: "modern-split", hFont: "Outfit", bFont: "Plus Jakarta Sans", hText: "PIVOT STRATEGY", subText: "Menyelaraskan visi produk dengan kebutuhan pasar", kicker: "BRAND DECK", accent: "#2563EB", previewBg: "#F8FAFC" },
  { name: "Social Haus Agency", category: "Modern & Brand", layout: "modern-split", hFont: "Plus Jakarta Sans", bFont: "Space Mono", hText: "SOCIAL HAUS", subText: "Marketing kreatif & manajemen kampanye digital", kicker: "AGENCY STUDIO", accent: "#0F172A", previewBg: "#F1F5F9" },
  { name: "2X Revenue Growth", category: "Modern & Brand", layout: "modern-split", hFont: "Archivo Black", bFont: "Manrope", hText: "2X GROWTH RATE", subText: "Skalabilitas bisnis berbasis data dan desain presisi", kicker: "Q4 PERFORMANCE", accent: "#10B981", previewBg: "#ECFDF5" },
  { name: "Next Gen SaaS", category: "Modern & Brand", layout: "modern-split", hFont: "Unbounded", bFont: "DM Sans", hText: "NEXT GEN TOOLS", subText: "Platform kolaborasi modern untuk tim kreatif cepat", kicker: "PRODUCT LAUNCH", accent: "#6366F1", previewBg: "#0F172A", dark: true },
  { name: "Clean System UI", category: "Modern & Brand", layout: "modern-split", hFont: "Space Grotesk", bFont: "Plus Jakarta Sans", hText: "DESIGN SYSTEM", subText: "Komponen konsisten untuk skala aplikasi enterprise", kicker: "UI FOUNDATION", accent: "#FF5364", previewBg: "#FFFFFF" },
  { name: "Manrope Fintech", category: "Modern & Brand", layout: "modern-split", hFont: "Manrope", bFont: "JetBrains Mono", hText: "SMART TREASURY", subText: "Kelola arus kas perusahaan secara otomatis & aman", kicker: "FINANCE SUITE", accent: "#0284C7", previewBg: "#F0F9FF" },
  { name: "Montserrat Startup", category: "Modern & Brand", layout: "modern-split", hFont: "Montserrat", bFont: "Poppins", hText: "SERIES A PITCH", subText: "Membangun infrastruktur logistik masa depan", kicker: "INVESTOR DECK", accent: "#EA580C", previewBg: "#FFFFFF" },
  { name: "Poppins Friendly Brand", category: "Modern & Brand", layout: "modern-split", hFont: "Poppins", bFont: "DM Sans", hText: "HELLO CREATOR", subText: "Ruang kerja digital yang ramah dan produktif", kicker: "WELCOME KIT", accent: "#EC4899", previewBg: "#FDF2F8" },
  { name: "DM Sans Minimal", category: "Modern & Brand", layout: "modern-split", hFont: "DM Sans", bFont: "Space Mono", hText: "STUDIO ARCHIVE", subText: "Dokumentasi proyek pilihan tahun 2025–2026", kicker: "CASE STUDY", accent: "#0F172A", previewBg: "#F8FAFC" },
  { name: "Brand Guideline Hero", category: "Modern & Brand", layout: "modern-split", hFont: "Syne", bFont: "Plus Jakarta Sans", hText: "IDENTITY GUIDE", subText: "Aturan warna, logo, dan jarak tipografi resmi", kicker: "BRAND BOOK V2", accent: "#FF5364", previewBg: "#151C2C", dark: true },
  { name: "AI Cloud Engine", category: "Modern & Brand", layout: "modern-split", hFont: "Outfit", bFont: "JetBrains Mono", hText: "SMART WORKFLOW", subText: "Otomatisasi tugas berulang dengan keandalan tinggi", kicker: "CLOUD NATIVE", accent: "#14B8A6", previewBg: "#0F172A", dark: true },
  { name: "Architecture Firm", category: "Modern & Brand", layout: "modern-split", hFont: "Space Grotesk", bFont: "DM Sans", hText: "STUDIO KINETIK", subText: "Desain ruang komersial dan hunian berkelanjutan", kicker: "EST. 2019 · ID", accent: "#475569", previewBg: "#F8FAFC" },
  { name: "Wellness Tech App", category: "Modern & Brand", layout: "modern-split", hFont: "Plus Jakarta Sans", bFont: "Lora", hText: "BALANCE DAILY", subText: "Pantau fokus, tidur, dan energi dalam satu layar", kicker: "HEALTH TECH", accent: "#059669", previewBg: "#ECFDF5" },
  { name: "Coffee Roaster Brand", category: "Modern & Brand", layout: "modern-split", hFont: "Bebas Neue", bFont: "Manrope", hText: "BATCH NO. 14", subText: "Biji arabika Gayo proses natural panen terbaik", kicker: "ORIGIN SERIES", accent: "#B45309", previewBg: "#FFFBEB" },
  { name: "Podcast Visual Brand", category: "Modern & Brand", layout: "modern-split", hFont: "Unbounded", bFont: "Poppins", hText: "FOUNDER TALKS", subText: "Cerita di balik layar membangun produk digital", kicker: "WEEKLY AUDIO", accent: "#7C3AED", previewBg: "#FFFFFF" },
  { name: "E-Commerce Header", category: "Modern & Brand", layout: "modern-split", hFont: "Montserrat", bFont: "DM Sans", hText: "EVERYDAY WEAR", subText: "Bahan katun organik lembut untuk aktivitas harian", kicker: "ESSENTIALS", accent: "#0F172A", previewBg: "#F1F5F9" },
  { name: "Agency Credentials", category: "Modern & Brand", layout: "modern-split", hFont: "Outfit", bFont: "Space Mono", hText: "CREATIVE LABS", subText: "45+ kampanye merek sukses di Asia Tenggara", kicker: "PORTFOLIO 2026", accent: "#FF5364", previewBg: "#FFFFFF" },
  { name: "Developer Keynote", category: "Modern & Brand", layout: "modern-split", hFont: "JetBrains Mono", bFont: "Plus Jakarta Sans", hText: "BUILD FASTER", subText: "Konferensi tahunan pengembang dan desainer produk", kicker: "KEYNOTE 09:00", accent: "#22C55E", previewBg: "#0B0E14", dark: true },
  { name: "Cosmetics Clean Brand", category: "Modern & Brand", layout: "modern-split", hFont: "Manrope", bFont: "Cormorant Garamond", hText: "PURE GLOW LAB", subText: "Formula lembut teruji klinis untuk kulit sehat", kicker: "DERMA CARE", accent: "#E11D48", previewBg: "#FFF1F2" },
  { name: "Real Estate Modern", category: "Modern & Brand", layout: "modern-split", hFont: "Barlow Condensed", bFont: "Plus Jakarta Sans", hText: "THE HORIZON LOFT", subText: "Apartemen modern dengan akses taman kota langsung", kicker: "NEW TOWER", accent: "#1D4ED8", previewBg: "#EFF6FF" },
  { name: "Logistics Network", category: "Modern & Brand", layout: "modern-split", hFont: "Oswald", bFont: "DM Sans", hText: "CARGO EXPRESS", subText: "Pengiriman tepat waktu ke seluruh kepulauan", kicker: "FLEET TRACKING", accent: "#DC2626", previewBg: "#FFFFFF" },
  { name: "Education Platform", category: "Modern & Brand", layout: "modern-split", hFont: "Poppins", bFont: "Plus Jakarta Sans", hText: "BELAJAR DESAIN", subText: "Kurikulum praktik langsung bersama mentor industri", kicker: "COHORT BATCH 8", accent: "#4F46E5", previewBg: "#EEF2FF" },
  { name: "Music Label Identity", category: "Modern & Brand", layout: "modern-split", hFont: "Syne", bFont: "Space Mono", hText: "SONIC COLLECTIVE", subText: "Rilisan vinyl & tur konser independen", kicker: "CATALOG 09", accent: "#F59E0B", previewBg: "#0F172A", dark: true },
  { name: "Sustainability Report", category: "Modern & Brand", layout: "modern-split", hFont: "DM Sans", bFont: "Manrope", hText: "ZERO WASTE 2030", subText: "Komitmen energi terbarukan dan kemasan daur ulang", kicker: "IMPACT REPORT", accent: "#16A34A", previewBg: "#F0FDF4" },
  { name: "Hospitality Lounge", category: "Modern & Brand", layout: "modern-split", hFont: "Outfit", bFont: "Playfair Display", hText: "THE LOUNGE BAR", subText: "Menu minuman kurasi spesial setiap akhir pekan", kicker: "ROOFTOP VIEW", accent: "#D97706", previewBg: "#1E293B", dark: true },
  { name: "Motion Brand Kit", category: "Modern & Brand", layout: "modern-split", hFont: "Space Grotesk", bFont: "Montserrat", hText: "KINETIC BRAND", subText: "Bahasa gerak dan identitas visual terpadu", kicker: "MOTION SYSTEM", accent: "#FF5364", previewBg: "#FFFFFF" },
  { name: "Retail Flagship", category: "Modern & Brand", layout: "modern-split", hFont: "Big Shoulders Display", bFont: "Plus Jakarta Sans", hText: "FLAGSHIP STORE", subText: "Kunjungi gerai terbaru kami di pusat kota", kicker: "OPENING WEEK", accent: "#0F172A", previewBg: "#F8FAFC" },

  // ================= 4. SCRIPT & ESTETIK (26) =================
  { name: "The Social Club", category: "Script & Estetik", layout: "script-combo", hFont: "Dancing Script", bFont: "Playfair Display", hText: "The Social", subText: "CLUB ARCHIVE", kicker: "EST · 2026", accent: "#DC2626", previewBg: "#F5F2EB" },
  { name: "Sacramento Grace", category: "Script & Estetik", layout: "script-combo", hFont: "Sacramento", bFont: "Montserrat", hText: "Pure Grace", subText: "MODERN WEDDING", kicker: "SAVE THE DATE", accent: "#9F1239", previewBg: "#FFF1F2" },
  { name: "Pacifico Summer", category: "Script & Estetik", layout: "script-combo", hFont: "Pacifico", bFont: "DM Sans", hText: "Summer Glow", subText: "BEACH COLLECTION", kicker: "TROPICAL MOOD", accent: "#EA580C", previewBg: "#FFF7ED" },
  { name: "Caveat Handcrafted", category: "Script & Estetik", layout: "script-combo", hFont: "Caveat", bFont: "Plus Jakarta Sans", hText: "Made with Love", subText: "ARTISAN BAKERY", kicker: "FRESH DAILY", accent: "#B45309", previewBg: "#FFFBEB" },
  { name: "Wedding Invitation", category: "Script & Estetik", layout: "script-combo", hFont: "Dancing Script", bFont: "Cormorant Garamond", hText: "Forever Yours", subText: "RINA & DIMAS", kicker: "24 OKTOBER 2026", accent: "#78350F", previewBg: "#FAF7F2" },
  { name: "Beauty Journal", category: "Script & Estetik", layout: "script-combo", hFont: "Sacramento", bFont: "Bodoni Moda", hText: "Beauty Edit", subText: "SKIN RITUALS", kicker: "GLOW SERIES", accent: "#E11D48", previewBg: "#FFF5F7" },
  { name: "Holiday Wishes", category: "Script & Estetik", layout: "script-combo", hFont: "Pacifico", bFont: "Poppins", hText: "Happy Holiday", subText: "SEASON GREETINGS", kicker: "SPECIAL GIFT", accent: "#16A34A", previewBg: "#F0FDF4" },
  { name: "Coffee Handwritten", category: "Script & Estetik", layout: "script-combo", hFont: "Caveat", bFont: "Space Mono", hText: "Morning Brew", subText: "SLOW ROASTED", kicker: "TABLE NO. 05", accent: "#57534E", previewBg: "#FAF9F6" },
  { name: "Boutique Signature", category: "Script & Estetik", layout: "script-combo", hFont: "Dancing Script", bFont: "Outfit", hText: "Atelier Belle", subText: "SILK & LINEN", kicker: "HANDPICKED", accent: "#9333EA", previewBg: "#FAF5FF" },
  { name: "Golden Hour Vibe", category: "Script & Estetik", layout: "script-combo", hFont: "Sacramento", bFont: "DM Sans", hText: "Golden Hour", subText: "SUNSET SESSIONS", kicker: "VOLUME 03", accent: "#F59E0B", previewBg: "#0F172A", dark: true },
  { name: "Retro Diner Script", category: "Script & Estetik", layout: "script-combo", hFont: "Pacifico", bFont: "Bebas Neue", hText: "Sweet Treat", subText: "ICE CREAM BAR", kicker: "OPEN TILL LATE", accent: "#FF5364", previewBg: "#FFF1F2" },
  { name: "Studio Notes", category: "Script & Estetik", layout: "script-combo", hFont: "Caveat", bFont: "Manrope", hText: "Quick Reminder", subText: "STAY CREATIVE", kicker: "WEEKLY NOTE", accent: "#2563EB", previewBg: "#EFF6FF" },
  { name: "Bridal Florals", category: "Script & Estetik", layout: "script-combo", hFont: "Dancing Script", bFont: "Libre Baskerville", hText: "Bloom Studio", subText: "FLORAL DESIGN", kicker: "BOTANICAL ART", accent: "#15803D", previewBg: "#F0FDF4" },
  { name: "Calligraphy Luxe", category: "Script & Estetik", layout: "script-combo", hFont: "Sacramento", bFont: "Cinzel", hText: "Velvet Rose", subText: "PERFUME HOUSE", kicker: "PARIS · JAKARTA", accent: "#FB7185", previewBg: "#1E1B18", dark: true },
  { name: "Weekend Picnic", category: "Script & Estetik", layout: "script-combo", hFont: "Pacifico", bFont: "Plus Jakarta Sans", hText: "Good Vibes", subText: "SUNDAY MARKET", kicker: "10:00 — 18:00", accent: "#059669", previewBg: "#ECFDF5" },
  { name: "Sketchbook Cover", category: "Script & Estetik", layout: "script-combo", hFont: "Caveat", bFont: "Space Grotesk", hText: "Rough Ideas", subText: "CONCEPT ART", kicker: "DRAFT EDITION", accent: "#FF5364", previewBg: "#FFFFFF" },
  { name: "Romantic Dinner", category: "Script & Estetik", layout: "script-combo", hFont: "Dancing Script", bFont: "Fraunces", hText: "La Dolce Vita", subText: "ITALIAN BISTRO", kicker: "CHEF SPECIAL", accent: "#B91C1C", previewBg: "#FEF2F2" },
  { name: "Minimalist Sign-off", category: "Script & Estetik", layout: "script-combo", hFont: "Sacramento", bFont: "DM Sans", hText: "Warm Regards", subText: "THANK YOU", kicker: "FROM OUR TEAM", accent: "#0F172A", previewBg: "#F8FAFC" },
  { name: "Surf Club Retro", category: "Script & Estetik", layout: "script-combo", hFont: "Pacifico", bFont: "Oswald", hText: "Endless Wave", subText: "BALI SURF CLUB", kicker: "COASTAL LIFE", accent: "#0284C7", previewBg: "#F0F9FF" },
  { name: "Organic Tea House", category: "Script & Estetik", layout: "script-combo", hFont: "Caveat", bFont: "Cormorant Garamond", hText: "Pure Matcha", subText: "CEREMONIAL GRADE", kicker: "KYOTO HARVEST", accent: "#166534", previewBg: "#F7FEE7" },
  { name: "Gala Dinner Menu", category: "Script & Estetik", layout: "script-combo", hFont: "Dancing Script", bFont: "Montserrat", hText: "Tasting Menu", subText: "FIVE COURSES", kicker: "WINTER SEASON", accent: "#D97706", previewBg: "#0F172A", dark: true },
  { name: "Love Letter Note", category: "Script & Estetik", layout: "script-combo", hFont: "Sacramento", bFont: "Lora", hText: "Dear Friend", subText: "DAILY GRATITUDE", kicker: "MINDFULNESS", accent: "#DB2777", previewBg: "#FDF2F8" },
  { name: "Artisan Gelato", category: "Script & Estetik", layout: "script-combo", hFont: "Pacifico", bFont: "Poppins", hText: "Gelato Fresco", subText: "PISTACHIO & VANILLA", kicker: "HANDMADE", accent: "#65A30D", previewBg: "#FEFCE8" },
  { name: "Creator Diary", category: "Script & Estetik", layout: "script-combo", hFont: "Caveat", bFont: "Outfit", hText: "Behind Scenes", subText: "STUDIO LOG 24", kicker: "DOCUMENTARY", accent: "#7C3AED", previewBg: "#F5F3FF" },
  { name: "Champagne Brunch", category: "Script & Estetik", layout: "script-combo", hFont: "Dancing Script", bFont: "Bodoni Moda", hText: "Sunday Brunch", subText: "SPARKLING HOUR", kicker: "LOUNGE TERRACE", accent: "#B45309", previewBg: "#FFFBEB" },
  { name: "Soft Aesthetic", category: "Script & Estetik", layout: "script-combo", hFont: "Sacramento", bFont: "Plus Jakarta Sans", hText: "Dreamy Mood", subText: "VISUAL MOODBOARD", kicker: "CURATED SET", accent: "#6366F1", previewBg: "#EEF2FF" },

  // ================= 5. POSTER & PROMO (26) =================
  { name: "Flash Drop 50%", category: "Poster & Promo", layout: "promo-poster", hFont: "Anton", bFont: "DM Sans", hText: "FLASH SALE\n50% OFF", subText: "Berlaku hanya 24 jam · Gunakan kode: ASLI50", kicker: "TERBATAS HARI INI", accent: "#FF5364", previewBg: "#FFFFFF" },
  { name: "Grand Opening Mega", category: "Poster & Promo", layout: "promo-poster", hFont: "Bebas Neue", bFont: "Plus Jakarta Sans", hText: "GRAND\nOPENING", subText: "Dapatkan merchandise gratis untuk 100 pengunjung pertama", kicker: "SABTU · 10.00 WIB", accent: "#2563EB", previewBg: "#EFF6FF" },
  { name: "Summer Music Fest", category: "Poster & Promo", layout: "promo-poster", hFont: "Big Shoulders Display", bFont: "Space Grotesk", hText: "SUMMER\nFEST 2026", subText: "3 Panggung · 18 Musisi · Taman Kota Jakarta", kicker: "EARLY BIRD TICKETS", accent: "#F59E0B", previewBg: "#0F172A", dark: true },
  { name: "Black Friday Vault", category: "Poster & Promo", layout: "promo-poster", hFont: "Archivo Black", bFont: "Montserrat", hText: "BLACK\nFRIDAY", subText: "Diskon terbesar sepanjang tahun hingga 80%", kicker: "VIP EARLY ACCESS", accent: "#EF4444", previewBg: "#0B0E14", dark: true },
  { name: "New Arrival Drop", category: "Poster & Promo", layout: "promo-poster", hFont: "Oswald", bFont: "Manrope", hText: "NEW\nARRIVALS", subText: "Koleksi kapsul terbaru sudah tersedia secara online", kicker: "SERIES 07", accent: "#0F172A", previewBg: "#F8FAFC" },
  { name: "Workshop Design", category: "Poster & Promo", layout: "promo-poster", hFont: "Syne", bFont: "Plus Jakarta Sans", hText: "DESIGN\nWORKSHOP", subText: "Belajar layout poster, warna & retouching foto", kicker: "KUOTA 30 PESERTA", accent: "#7C3AED", previewBg: "#F5F3FF" },
  { name: "Midnight Sneaker", category: "Poster & Promo", layout: "promo-poster", hFont: "Unbounded", bFont: "Space Mono", hText: "LIMITED\nRUN 01", subText: "Rilis eksklusif pukul 00.00 WIB hanya di aplikasi", kicker: "RAFFLE OPEN", accent: "#10B981", previewBg: "#0F172A", dark: true },
  { name: "Clearance Deal", category: "Poster & Promo", layout: "promo-poster", hFont: "Barlow Condensed", bFont: "DM Sans", hText: "FINAL\nCLEARANCE", subText: "Stok terakhir dengan potongan harga spesial", kicker: "LAST CHANCE", accent: "#DC2626", previewBg: "#FEF2F2" },
  { name: "Payday Promo", category: "Poster & Promo", layout: "promo-poster", hFont: "Montserrat", bFont: "Poppins", hText: "PAYDAY\nTREATS!", subText: "Beli 1 Gratis 1 untuk seluruh menu favorit", kicker: "25–30 BULAN INI", accent: "#EA580C", previewBg: "#FFF7ED" },
  { name: "VIP Member Offer", category: "Poster & Promo", layout: "promo-poster", hFont: "Cinzel", bFont: "Plus Jakarta Sans", hText: "PRIVATE\nACCESS", subText: "Penawaran khusus anggota prioritas akhir pekan ini", kicker: "MEMBERS ONLY", accent: "#D97706", previewBg: "#1E1B18", dark: true },
  { name: "Bundle Hemat", category: "Poster & Promo", layout: "promo-poster", hFont: "Anton", bFont: "Outfit", hText: "PACK\nHEMAT!", subText: "Lebih hemat Rp150.000 dengan paket bundling lengkap", kicker: "BEST SELLER", accent: "#059669", previewBg: "#ECFDF5" },
  { name: "Art Fair Poster", category: "Poster & Promo", layout: "promo-poster", hFont: "Playfair Display", bFont: "Space Mono", hText: "JAKARTA\nART FAIR", subText: "120 seniman kontemporer & pameran instalasi", kicker: "14–17 MEI 2026", accent: "#FF5364", previewBg: "#FFFFFF" },
  { name: "Cyber Monday Deal", category: "Poster & Promo", layout: "promo-poster", hFont: "Space Grotesk", bFont: "JetBrains Mono", hText: "CYBER\nMONDAY", subText: "Lisensi pro & aset kreatif diskon 60% hari ini", kicker: "ONLINE EXCLUSIVE", accent: "#06B6D4", previewBg: "#0B0E14", dark: true },
  { name: "Food Pop-Up Event", category: "Poster & Promo", layout: "promo-poster", hFont: "Bebas Neue", bFont: "Lora", hText: "STREET\nFOOD FEST", subText: "30 tenant kuliner terbaik di akhir pekan", kicker: "FREE ENTRY", accent: "#E11D48", previewBg: "#FFF1F2" },
  { name: "Sport Marathon", category: "Poster & Promo", layout: "promo-poster", hFont: "Big Shoulders Display", bFont: "Manrope", hText: "CITY RUN\n10K 2026", subText: "Pendaftaran dibuka · Termasuk jersey & medali finisher", kicker: "START 05.30 WIB", accent: "#2563EB", previewBg: "#FFFFFF" },
  { name: "Film Screening", category: "Poster & Promo", layout: "promo-poster", hFont: "Barlow Condensed", bFont: "Space Mono", hText: "INDIE\nCINEMA", subText: "Pemutaran film pendek + sesi tanya jawab sutradara", kicker: "STUDIO 02 · FREE", accent: "#F59E0B", previewBg: "#111827", dark: true },
  { name: "Ramadan & Eid Pack", category: "Poster & Promo", layout: "promo-poster", hFont: "Fraunces", bFont: "Plus Jakarta Sans", hText: "HAMPERS\nSPESIAL", subText: "Bingkisan eksklusif siap kirim ke seluruh kota", kicker: "PRE-ORDER DIBUKA", accent: "#15803D", previewBg: "#F0FDF4" },
  { name: "Flash Voucher 100K", category: "Poster & Promo", layout: "promo-poster", hFont: "Archivo Black", bFont: "DM Sans", hText: "CASHBACK\nRP 100RB", subText: "Tanpa minimum transaksi untuk pengguna baru", kicker: "KODE: STUDIOWIN", accent: "#FF5364", previewBg: "#FFF1F2" },
  { name: "Coffee Happy Hour", category: "Poster & Promo", layout: "promo-poster", hFont: "Oswald", bFont: "Poppins", hText: "HAPPY\nHOUR 2PM", subText: "Semua menu kopi susu hanya Rp18.000", kicker: "SENIN – JUMAT", accent: "#92400E", previewBg: "#FEF3C7" },
  { name: "Tech Expo Banner", category: "Poster & Promo", layout: "promo-poster", hFont: "Outfit", bFont: "JetBrains Mono", hText: "INNOVATE\nSUMMIT", subText: "Pameran AI, desain produk & startup teknologi", kicker: "HALL B · EXPO", accent: "#4F46E5", previewBg: "#0F172A", dark: true },
  { name: "Pop-Up Market", category: "Poster & Promo", layout: "promo-poster", hFont: "Syne", bFont: "DM Sans", hText: "CURATED\nMARKET", subText: "Merek lokal pilihan: fesyen, kerajinan & kopi", kicker: "WEEKEND POP-UP", accent: "#EA580C", previewBg: "#FFFFFF" },
  { name: "Podcast Live Show", category: "Poster & Promo", layout: "promo-poster", hFont: "Anton", bFont: "Space Mono", hText: "LIVE\nON STAGE", subText: "Rekaman spesial bersama tamu kejutan", kicker: "TIKET TERBATAS", accent: "#EC4899", previewBg: "#0B0E14", dark: true },
  { name: "Clear Sky Travel", category: "Poster & Promo", layout: "promo-poster", hFont: "Montserrat", bFont: "Manrope", hText: "ESCAPE\nTO BALI", subText: "Paket 4H3M termasuk vila privat & tur alam", kicker: "PROMO LIBURAN", accent: "#0284C7", previewBg: "#F0F9FF" },
  { name: "Fitness Challenge", category: "Poster & Promo", layout: "promo-poster", hFont: "Big Shoulders Display", bFont: "Plus Jakarta Sans", hText: "30 DAYS\nSTRONGER", subText: "Program latihan terpandu untuk semua level", kicker: "MULAI SENIN INI", accent: "#16A34A", previewBg: "#0F172A", dark: true },
  { name: "Design Contest", category: "Poster & Promo", layout: "promo-poster", hFont: "Unbounded", bFont: "DM Sans", hText: "DESIGN\nAWARDS", subText: "Kirimkan karya terbaik Anda dan menangkan hadiah total", kicker: "CALL FOR ENTRIES", accent: "#FF5364", previewBg: "#FFFFFF" },
  { name: "Year End Clearance", category: "Poster & Promo", layout: "promo-poster", hFont: "Bebas Neue", bFont: "Poppins", hText: "YEAR END\nARCHIVE", subText: "Semua koleksi 2026 dengan harga khusus penutupan", kicker: "FINAL WEEK", accent: "#DC2626", previewBg: "#FEF2F2" },

  // ================= 6. QUOTE & MINIMAL (24) =================
  { name: "Stay Curious", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Playfair Display", bFont: "DM Sans", hText: "Stay curious, stay hungry, and never stop crafting.", subText: "Studio Manifesto", accent: "#FF5364", previewBg: "#FFFFFF", hItalic: true },
  { name: "Less Is More", category: "Quote & Minimal", layout: "quote-minimal", hFont: "DM Sans", bFont: "Space Mono", hText: "Simplicity is about subtracting the obvious and adding the meaningful.", subText: "John Maeda", accent: "#0F172A", previewBg: "#F8FAFC" },
  { name: "Good Things Wait", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Fraunces", bFont: "Plus Jakarta Sans", hText: "Good things come to those who design with patience.", subText: "Daily Reminder", accent: "#B45309", previewBg: "#FFFBEB", hItalic: true },
  { name: "Visual Clarity", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Cormorant Garamond", bFont: "Manrope", hText: "Detail makes the difference between good and unforgettable.", subText: "Creative Note", accent: "#1E3A8A", previewBg: "#F0F9FF" },
  { name: "Form Follows Story", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Space Grotesk", bFont: "JetBrains Mono", hText: "Typography is what language looks like when it breathes.", subText: "Ellen Lupton", accent: "#2563EB", previewBg: "#0F172A", dark: true },
  { name: "Quiet Confidence", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Instrument Serif", bFont: "Outfit", hText: "Let the work speak softly but leave a lasting echo.", subText: "Editorial Note", accent: "#E11D48", previewBg: "#FFF1F2", hItalic: true },
  { name: "Make It Matter", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Bodoni Moda", bFont: "Montserrat", hText: "Create things that feel timeless even ten years from now.", subText: "Design Principle", accent: "#0F172A", previewBg: "#FAF8F4" },
  { name: "Rhythm & Space", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Lora", bFont: "DM Sans", hText: "Whitespace is not empty space; it is active breathing room.", subText: "Layout 101", accent: "#059669", previewBg: "#ECFDF5", hItalic: true },
  { name: "Bold Moves Only", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Syne", bFont: "Space Mono", hText: "Start before you feel ready and refine along the way.", subText: "Maker Mindset", accent: "#F59E0B", previewBg: "#0B0E14", dark: true },
  { name: "Opposites Attract", category: "Quote & Minimal", layout: "quote-minimal", hFont: "DM Serif Display", bFont: "Plus Jakarta Sans", hText: "Serif warmth paired with clean sans creates instant harmony.", subText: "Pairing Rule #1", accent: "#FF5364", previewBg: "#FFFFFF", hItalic: true },
  { name: "Work Hard Stay Humble", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Libre Baskerville", bFont: "Poppins", hText: "Consistency in small habits builds extraordinary craft.", subText: "Morning Thought", accent: "#4338CA", previewBg: "#EEF2FF" },
  { name: "Creative Discipline", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Outfit", bFont: "Space Mono", hText: "Constraint is the quiet spark behind every original idea.", subText: "Studio Notes", accent: "#0EA5E9", previewBg: "#0F172A", dark: true },
  { name: "Focus on Signal", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Manrope", bFont: "DM Sans", hText: "Remove noise until only the essential message remains.", subText: "Minimalist Brief", accent: "#0F172A", previewBg: "#F1F5F9" },
  { name: "Light & Shadow", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Playfair Display", bFont: "Lora", hText: "Every strong photograph begins with noticing natural light.", subText: "Photo Journal", accent: "#D97706", previewBg: "#FFFBEB", hItalic: true },
  { name: "Craft Over Speed", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Fraunces", bFont: "Manrope", hText: "Slow down enough to notice every pixel and curve.", subText: "Artisan Ethos", accent: "#15803D", previewBg: "#F0FDF4" },
  { name: "Think In Systems", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Plus Jakarta Sans", bFont: "JetBrains Mono", hText: "Great interfaces feel effortless because every edge was tested.", subText: "Product Team", accent: "#FF5364", previewBg: "#FFFFFF" },
  { name: "Midnight Reflection", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Cormorant Garamond", bFont: "DM Sans", hText: "Rest well tonight; tomorrow brings a fresh blank artboard.", subText: "Studio Sign-off", accent: "#FB7185", previewBg: "#151C2C", dark: true, hItalic: true },
  { name: "Contrast Creates Life", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Montserrat", bFont: "Lora", hText: "Scale, weight, and spacing guide the reader’s eye naturally.", subText: "Typography Guide", accent: "#7C3AED", previewBg: "#F5F3FF" },
  { name: "Honest Materials", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Cinzel", bFont: "Plus Jakarta Sans", hText: "Authenticity ages far better than any passing trend.", subText: "Brand Charter", accent: "#92400E", previewBg: "#FAF7F2" },
  { name: "Every Frame Counts", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Barlow Condensed", bFont: "Space Mono", hText: "Twenty-four frames per second, zero wasted motion.", subText: "Video Studio", accent: "#EF4444", previewBg: "#0B0E14", dark: true },
  { name: "Clarity Is Kindness", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Poppins", bFont: "DM Sans", hText: "Clear words respect your audience’s time and attention.", subText: "Copywriting Note", accent: "#0284C7", previewBg: "#F0F9FF" },
  { name: "Build With Joy", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Caveat", bFont: "Plus Jakarta Sans", hText: "Enjoy the messy drafts; that is where magic hides.", subText: "Sketchbook", accent: "#EA580C", previewBg: "#FFF7ED" },
  { name: "Timeless Balance", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Bodoni Moda", bFont: "Outfit", hText: "Precision and warmth can live side by side on one page.", subText: "ASLISPACE", accent: "#FF5364", previewBg: "#FFFFFF", hItalic: true },
  { name: "One Step Forward", category: "Quote & Minimal", layout: "quote-minimal", hFont: "DM Serif Display", bFont: "Manrope", hText: "Progress compounds silently when you show up daily.", subText: "Creator Habit", accent: "#10B981", previewBg: "#ECFDF5" },
];

// Generate additional curated variations cleanly so total exceeds 150 (168 total!)
const EXTRA_VARIATIONS: RawSpec[] = [
  { name: "Neon Promo Pop", category: "Kinetic & Sosial", layout: "kinetic-badge", hFont: "Bebas Neue", bFont: "Space Mono", hText: "NEW DROP LIVE", subText: "Edisi terbatas tersedia sekarang", kicker: "ALERT 2026", accent: "#06B6D4", dark: true },
  { name: "Brutal Contrast Stack", category: "Kinetic & Sosial", layout: "echo-stack", hFont: "Anton", bFont: "DM Sans", hText: "STAND OUT", subText: "VISUAL IMPACT PACK", accent: "#FF5364", dark: false, previewBg: "#FFFFFF" },
  { name: "Vogue Serif Pair", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Bodoni Moda", bFont: "Plus Jakarta Sans", hText: "L’Atelier", subText: "Minimalist luxury aesthetic", kicker: "NO. 18", accent: "#0F172A", previewBg: "#FAF8F4", hItalic: true },
  { name: "Heritage Monogram", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Cinzel", bFont: "Cormorant Garamond", hText: "MAISON VERA", subText: "Crafted with timeless precision", kicker: "PARIS · 1924", accent: "#B45309", previewBg: "#1E1B18", dark: true },
  { name: "Product SaaS Hero", category: "Modern & Brand", layout: "modern-split", hFont: "Outfit", bFont: "DM Sans", hText: "SHIP FASTER", subText: "Alat desain modern untuk tim produk", kicker: "V3 RELEASE", accent: "#4F46E5", previewBg: "#EEF2FF" },
  { name: "Clean Fintech Lockup", category: "Modern & Brand", layout: "modern-split", hFont: "Plus Jakarta Sans", bFont: "JetBrains Mono", hText: "SMART PAY", subText: "Transaksi instan tanpa batas wilayah", kicker: "PAYMENTS", accent: "#10B981", previewBg: "#ECFDF5" },
  { name: "Script Coffee Tag", category: "Script & Estetik", layout: "script-combo", hFont: "Dancing Script", bFont: "Plus Jakarta Sans", hText: "Daily Espresso", subText: "ROASTERS CO.", kicker: "SINGLE ORIGIN", accent: "#92400E", previewBg: "#FFFBEB" },
  { name: "Summer Breeze Script", category: "Script & Estetik", layout: "script-combo", hFont: "Pacifico", bFont: "Montserrat", hText: "Island Days", subText: "RESORT WEAR", kicker: "NEW COLLECTION", accent: "#0284C7", previewBg: "#F0F9FF" },
  { name: "Mega Countdown Deal", category: "Poster & Promo", layout: "promo-poster", hFont: "Archivo Black", bFont: "Space Grotesk", hText: "LAST\n12 HOURS", subText: "Promo penutup bulan berakhir tengah malam ini", kicker: "HURRY UP", accent: "#DC2626", previewBg: "#0F172A", dark: true },
  { name: "Boutique Weekend Sale", category: "Poster & Promo", layout: "promo-poster", hFont: "Playfair Display", bFont: "DM Sans", hText: "WEEKEND\nEDIT 30%", subText: "Koleksi pilihan kurator dengan harga spesial", kicker: "JUMAT – MINGGU", accent: "#E11D48", previewBg: "#FFF1F2" },
  { name: "Editorial Calm Quote", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Instrument Serif", bFont: "Plus Jakarta Sans", hText: "Clarity turns complex ideas into effortless experiences.", subText: "Design Principle", accent: "#2563EB", previewBg: "#FFFFFF", hItalic: true },
  { name: "Studio Night Wisdom", category: "Quote & Minimal", layout: "quote-minimal", hFont: "Fraunces", bFont: "Space Mono", hText: "Great brands are built on consistent visual discipline.", subText: "ASLISPACE Lab", accent: "#FF5364", previewBg: "#0F172A", dark: true },
  { name: "Motion Title Card", category: "Kinetic & Sosial", layout: "kinetic-badge", hFont: "Syne", bFont: "Outfit", hText: "FRAME BY FRAME", subText: "Kontrol penuh untuk cerita visual Anda", kicker: "REEL TEMPLATE", accent: "#7C3AED", dark: true },
  { name: "Streetwear Echo", category: "Kinetic & Sosial", layout: "echo-stack", hFont: "Big Shoulders Display", bFont: "Space Mono", hText: "NO LIMITS", subText: "CAPSULE 2026 DROP", accent: "#2563EB", dark: true },
  { name: "Classic Essay Title", category: "Editorial & Old Money", layout: "editorial-serif", hFont: "Libre Baskerville", bFont: "DM Sans", hText: "Modern Letters", subText: "Mengenal harmoni huruf klasik dan kontemporer", kicker: "ESSAY SERIES", accent: "#0F172A", previewBg: "#FFFFFF", hItalic: true },
  { name: "Minimal Brand Studio", category: "Modern & Brand", layout: "modern-split", hFont: "Space Grotesk", bFont: "Manrope", hText: "STUDIO NINE", subText: "Identitas merek, kemasan, dan desain digital", kicker: "JAKARTA · BALI", accent: "#FF5364", previewBg: "#F8FAFC" },
  { name: "Artisan Florist Note", category: "Script & Estetik", layout: "script-combo", hFont: "Sacramento", bFont: "Playfair Display", hText: "Wild Blooms", subText: "FLOWER BAR", kicker: "FRESH BOUQUET", accent: "#16A34A", previewBg: "#F0FDF4" },
  { name: "Opening Soon Poster", category: "Poster & Promo", layout: "promo-poster", hFont: "Barlow Condensed", bFont: "Plus Jakarta Sans", hText: "COMING\nSOON!", subText: "Pengalaman belanja baru hadir bulan depan", kicker: "STAY TUNED", accent: "#F59E0B", previewBg: "#0B0E14", dark: true },
];

export const TYPOGRAPHY_PAIRINGS: TypographyPairingTemplate[] = [...RAW_SPECS, ...EXTRA_VARIATIONS].map((spec, idx) =>
  buildSpecTemplate(idx, spec)
);

/**
 * Instantiates a TypographyPairingTemplate into real grouped GraphicNode[] centered on the active artboard.
 * Automatically adapts unboxed light/dark text colors if they match the active artboard background too closely.
 */
export function buildPairingNodes(tpl: TypographyPairingTemplate, artboard: Artboard): GraphicNode[] {
  const groupId = uid("grp");
  const artLum = hexLuminance(artboard.background?.color || "#FFFFFF");
  const isLightArtboard = artLum > 0.6;
  const scale = Math.min(1.18, Math.max(0.75, (artboard.width * 0.78) / tpl.boxWidth));
  const totalW = tpl.boxWidth * scale;
  const totalH = tpl.boxHeight * scale;
  const startX = Math.round((artboard.width - totalW) / 2);
  const startY = Math.round((artboard.height - totalH) / 2);

  return tpl.layers.map((layer, index) => {
    let resolvedColor = layer.color;
    const hasBg = Boolean(layer.textBgColor && layer.textBgColor !== "transparent");
    if (!hasBg && resolvedColor !== "transparent") {
      const colLum = hexLuminance(resolvedColor);
      if (isLightArtboard && colLum > 0.78) {
        resolvedColor = "#0F172A";
      } else if (!isLightArtboard && colLum < 0.2) {
        resolvedColor = "#F8FAFC";
      }
    }

    if (layer.kind === "rect") {
      return {
        id: uid("nd"),
        artboardId: artboard.id,
        groupId,
        type: "rect",
        name: `${tpl.name} · ${layer.name}`,
        x: Math.round(startX + layer.dx * scale),
        y: Math.round(startY + layer.dy * scale),
        width: Math.max(12, Math.round(layer.width * scale)),
        height: Math.max(3, Math.round(layer.height * scale)),
        rotation: layer.rotation || 0,
        opacity: layer.opacity ?? 1,
        fill: { type: "solid", color: resolvedColor },
        cornerRadius: layer.cornerRadius ?? 2,
      };
    }

    return {
      id: uid("nd"),
      artboardId: artboard.id,
      groupId,
      type: "text",
      name: `${tpl.name} · ${layer.name || index + 1}`,
      x: Math.round(startX + layer.dx * scale),
      y: Math.round(startY + layer.dy * scale),
      width: Math.max(60, Math.round(layer.width * scale)),
      height: Math.max(24, Math.round(layer.height * scale)),
      rotation: layer.rotation || 0,
      opacity: layer.opacity ?? 1,
      fill: { type: "solid", color: resolvedColor === "transparent" ? "rgba(0,0,0,0)" : resolvedColor },
      text: layer.text || "",
      fontFamily: layer.fontFamily || "DM Sans",
      fontSize: Math.max(14, Math.round((layer.fontSize || 36) * scale)),
      fontWeight: layer.fontWeight || 700,
      fontStyle: layer.fontStyle || "normal",
      letterSpacing: layer.letterSpacing ?? 0,
      lineHeight: layer.lineHeight ?? 1.2,
      textAlign: layer.textAlign || "center",
      textTransform: layer.textTransform || "none",
      textBgColor: layer.textBgColor,
      textOutlineColor: layer.textOutlineColor,
      textOutlineWidth: layer.textOutlineWidth,
    };
  });
}
