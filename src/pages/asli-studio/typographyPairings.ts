import { uid, type Artboard, type GraphicNode } from "./studioTypes";

export type TypographyPairingCategory =
  | "Headline & Title"
  | "List & Poin"
  | "Body & Paragraf";

export const TYPOGRAPHY_PAIRING_CATEGORIES: Array<"Semua" | TypographyPairingCategory> = [
  "Semua",
  "Headline & Title",
  "List & Poin",
  "Body & Paragraf",
];

export interface PairingLayerSpec {
  kind?: "text" | "rect";
  name: string;
  text?: string;
  /** X offset within nominal lockup box */
  dx: number;
  /** Y offset within nominal lockup box */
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

type LayoutArchetype =
  | "gravity-blue"
  | "gravity-coral"
  | "gravity-paper"
  | "gravity-echo"
  | "gravity-stack-rule"
  | "opposites-serif-sans"
  | "opposites-script-condensed"
  | "opposites-pivot-badge"
  | "opposites-mega-stack"
  | "old-money-script"
  | "old-money-monogram"
  | "calligraphy-overlay"
  | "poster-swiss"
  | "editorial-quote"
  | "list-numbered"
  | "list-bullets"
  | "list-checklist"
  | "list-steps"
  | "list-two-col"
  | "list-tags"
  | "list-timeline"
  | "list-swiss-index"
  | "body-lead"
  | "body-accent-bar"
  | "body-callout"
  | "body-two-col"
  | "body-stat-story"
  | "body-bio"
  | "body-manifesto";

interface RawSpec {
  name: string;
  category: TypographyPairingCategory;
  layout: LayoutArchetype;
  hFont: string;
  bFont: string;
  hText: string;
  subText: string;
  kicker?: string;
  items?: string[];
  bodyText?: string;
  accent?: string;
  previewBg?: string;
  dark?: boolean;
  hItalic?: boolean;
  bItalic?: boolean;
}

function buildSpecTemplate(idx: number, s: RawSpec): TypographyPairingTemplate {
  const dark = Boolean(s.dark);
  const previewBg = s.previewBg || (dark ? "#090A0E" : "#F6F4EF");
  const fg = dark ? "#F8FAFC" : "#11131A";
  const subFg = dark ? "#A8B0C2" : "#525B6E";
  const accent = s.accent || "#2563EB";
  const kicker = s.kicker || "GRAVITY EDITION";

  const layers: PairingLayerSpec[] = [];
  let boxW = 640;
  let boxH = 340;

  if (s.layout === "gravity-blue") {
    // Reference: image_cd118dbd.png — DIGITAL ROMANTIC, DIGITAL AIRLINES, URBAN STYLE FASHION, STREAMING
    boxW = 640;
    boxH = 320;
    const isMultiLine = s.hText.includes("\n");
    layers.push({
      kind: "text",
      name: "Kinetic Highlight Block",
      text: s.hText,
      dx: 40,
      dy: isMultiLine ? 56 : 92,
      width: 560,
      height: isMultiLine ? 168 : 112,
      fontFamily: s.hFont,
      fontSize: isMultiLine ? 62 : 76,
      fontWeight: 800,
      letterSpacing: -0.5,
      lineHeight: 1.02,
      textAlign: "center",
      textTransform: "uppercase",
      color: "#FFFFFF",
      textBgColor: accent,
    });
    if (s.subText) {
      layers.push({
        kind: "text",
        name: "Micro Caption",
        text: s.subText,
        dx: 80,
        dy: isMultiLine ? 242 : 226,
        width: 480,
        height: 44,
        fontFamily: s.bFont,
        fontSize: 20,
        fontWeight: 600,
        letterSpacing: 3.5,
        textTransform: "uppercase",
        textAlign: "center",
        color: subFg,
      });
    }
  } else if (s.layout === "gravity-coral") {
    // Reference: image_cd118dbd.png — DIGITAL + magenta bar, BIG SALES, Spend more time with your family
    boxW = 640;
    boxH = 320;
    layers.push({
      kind: "text",
      name: "Bold Condensed Display",
      text: s.hText,
      dx: 36,
      dy: 58,
      width: 568,
      height: 120,
      fontFamily: s.hFont,
      fontSize: 92,
      fontWeight: 800,
      letterSpacing: -1,
      lineHeight: 0.96,
      textAlign: "center",
      textTransform: "uppercase",
      color: fg,
    });
    layers.push({
      kind: "text",
      name: "Accent Tag Strip",
      text: s.subText,
      dx: 110,
      dy: 196,
      width: 420,
      height: 52,
      fontFamily: s.bFont,
      fontSize: 24,
      fontWeight: 700,
      letterSpacing: 2.5,
      textTransform: "uppercase",
      textAlign: "center",
      color: "#FFFFFF",
      textBgColor: accent,
    });
  } else if (s.layout === "gravity-paper") {
    // Reference: image_cd118dbd.png — Inverted Crisp White Card (THERE'S NO TIME LIKE THE PRESENT / WHAT DOES IT MEAN...)
    boxW = 640;
    boxH = 340;
    layers.push({
      kind: "rect",
      name: "Inverted Paper Block",
      dx: 28,
      dy: 28,
      width: 584,
      height: 284,
      color: "#FFFFFF",
      cornerRadius: 6,
    });
    layers.push({
      kind: "text",
      name: "Micro Index",
      text: kicker,
      dx: 64,
      dy: 56,
      width: 512,
      height: 30,
      fontFamily: "Space Mono",
      fontSize: 16,
      fontWeight: 700,
      letterSpacing: 3,
      textTransform: "uppercase",
      textAlign: "left",
      color: accent,
    });
    layers.push({
      kind: "text",
      name: "Inverted Headline",
      text: s.hText,
      dx: 64,
      dy: 94,
      width: 512,
      height: 144,
      fontFamily: s.hFont,
      fontSize: 56,
      fontWeight: 800,
      letterSpacing: -1,
      lineHeight: 0.98,
      textAlign: "left",
      textTransform: "uppercase",
      color: "#0D1017",
    });
    layers.push({
      kind: "text",
      name: "Footer Note",
      text: s.subText,
      dx: 64,
      dy: 254,
      width: 512,
      height: 34,
      fontFamily: s.bFont,
      fontSize: 18,
      fontWeight: 600,
      letterSpacing: 1.5,
      textTransform: "uppercase",
      textAlign: "left",
      color: "#475569",
    });
  } else if (s.layout === "gravity-echo") {
    // Reference: image_cd118dbd.png — WHY NOT / WELL DONE! / GRAVITY / ORLY? stacked hollow outline echo
    boxW = 640;
    boxH = 360;
    layers.push({
      kind: "text",
      name: "Top Solid Headline",
      text: s.hText,
      dx: 30,
      dy: 28,
      width: 580,
      height: 88,
      fontFamily: s.hFont,
      fontSize: 82,
      fontWeight: 800,
      lineHeight: 0.95,
      letterSpacing: -1,
      textAlign: "center",
      textTransform: "uppercase",
      color: fg,
    });
    layers.push({
      kind: "text",
      name: "Outline Echo 1",
      text: s.hText,
      dx: 30,
      dy: 112,
      width: 580,
      height: 88,
      fontFamily: s.hFont,
      fontSize: 82,
      fontWeight: 800,
      lineHeight: 0.95,
      letterSpacing: -1,
      textAlign: "center",
      textTransform: "uppercase",
      color: "transparent",
      textOutlineColor: dark ? "#E2E8F0" : "#1E293B",
      textOutlineWidth: 2,
      opacity: 0.85,
    });
    layers.push({
      kind: "text",
      name: "Outline Echo 2",
      text: s.hText,
      dx: 30,
      dy: 196,
      width: 580,
      height: 88,
      fontFamily: s.hFont,
      fontSize: 82,
      fontWeight: 800,
      lineHeight: 0.95,
      letterSpacing: -1,
      textAlign: "center",
      textTransform: "uppercase",
      color: "transparent",
      textOutlineColor: accent,
      textOutlineWidth: 1.8,
      opacity: 0.65,
    });
    layers.push({
      kind: "rect",
      name: "Accent Underline",
      dx: 200,
      dy: 298,
      width: 240,
      height: 5,
      color: accent,
      cornerRadius: 3,
    });
    if (s.subText) {
      layers.push({
        kind: "text",
        name: "Echo Subtext",
        text: s.subText,
        dx: 80,
        dy: 314,
        width: 480,
        height: 30,
        fontFamily: s.bFont,
        fontSize: 17,
        fontWeight: 700,
        letterSpacing: 3.5,
        textTransform: "uppercase",
        textAlign: "center",
        color: subFg,
      });
    }
  } else if (s.layout === "gravity-stack-rule") {
    // Reference: image_cd118dbd.png — ORLY? / ORLY? / ORLY? with thin horizontal divider rules
    boxW = 640;
    boxH = 350;
    layers.push({
      kind: "rect",
      name: "Top Coral Rule",
      dx: 160,
      dy: 42,
      width: 320,
      height: 5,
      color: accent,
      cornerRadius: 3,
    });
    layers.push({
      kind: "text",
      name: "Line 1",
      text: s.hText,
      dx: 40,
      dy: 60,
      width: 560,
      height: 76,
      fontFamily: s.hFont,
      fontSize: 70,
      fontWeight: 800,
      lineHeight: 1,
      letterSpacing: 1,
      textAlign: "center",
      textTransform: "uppercase",
      color: fg,
    });
    layers.push({
      kind: "rect",
      name: "Mid Rule",
      dx: 160,
      dy: 142,
      width: 320,
      height: 2,
      color: dark ? "#334155" : "#CBD5E1",
      cornerRadius: 1,
    });
    layers.push({
      kind: "text",
      name: "Line 2",
      text: s.subText,
      dx: 40,
      dy: 154,
      width: 560,
      height: 76,
      fontFamily: s.hFont,
      fontSize: 70,
      fontWeight: 800,
      lineHeight: 1,
      letterSpacing: 1,
      textAlign: "center",
      textTransform: "uppercase",
      color: fg,
    });
    layers.push({
      kind: "rect",
      name: "Bottom Coral Rule",
      dx: 160,
      dy: 244,
      width: 320,
      height: 5,
      color: accent,
      cornerRadius: 3,
    });
    layers.push({
      kind: "text",
      name: "Footer Label",
      text: kicker,
      dx: 80,
      dy: 266,
      width: 480,
      height: 36,
      fontFamily: s.bFont,
      fontSize: 18,
      fontWeight: 700,
      letterSpacing: 4,
      textTransform: "uppercase",
      textAlign: "center",
      color: subFg,
    });
  } else if (s.layout === "opposites-serif-sans") {
    // Reference: image_ac32bef7.png — "team SYNC", "NEXT gen" (italic serif overlapping wide heavy sans)
    boxW = 640;
    boxH = 340;
    layers.push({
      kind: "text",
      name: "Italic Serif Top",
      text: s.hText,
      dx: 60,
      dy: 58,
      width: 520,
      height: 86,
      fontFamily: s.hFont,
      fontSize: 66,
      fontWeight: 600,
      fontStyle: "italic",
      letterSpacing: -1,
      lineHeight: 1,
      textAlign: "center",
      color: fg,
    });
    layers.push({
      kind: "text",
      name: "Bold Geometric Bottom",
      text: s.subText,
      dx: 40,
      dy: 126,
      width: 560,
      height: 112,
      fontFamily: s.bFont,
      fontSize: 88,
      fontWeight: 800,
      fontStyle: s.bItalic ? "italic" : "normal",
      letterSpacing: -2.5,
      lineHeight: 0.96,
      textAlign: "center",
      textTransform: "uppercase",
      color: fg,
    });
    layers.push({
      kind: "text",
      name: "Pairing Footnote",
      text: kicker,
      dx: 90,
      dy: 256,
      width: 460,
      height: 34,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 18,
      fontWeight: 500,
      letterSpacing: 0.8,
      textAlign: "center",
      color: subFg,
    });
  } else if (s.layout === "opposites-script-condensed") {
    // Reference: image_ac32bef7.png — "Net REVENUE", "Business MODEL", "Own Destiny"
    boxW = 640;
    boxH = 350;
    layers.push({
      kind: "text",
      name: "Calligraphy Accent Word",
      text: s.hText,
      dx: 40,
      dy: 32,
      width: 560,
      height: 102,
      fontFamily: s.hFont,
      fontSize: 78,
      fontWeight: 600,
      fontStyle: "normal",
      letterSpacing: 0,
      lineHeight: 1,
      textAlign: "center",
      color: accent,
    });
    layers.push({
      kind: "text",
      name: "Ultra Condensed Display",
      text: s.subText,
      dx: 30,
      dy: 112,
      width: 580,
      height: 146,
      fontFamily: s.bFont,
      fontSize: 112,
      fontWeight: 800,
      letterSpacing: 1,
      lineHeight: 0.95,
      textAlign: "center",
      textTransform: "uppercase",
      color: fg,
    });
    layers.push({
      kind: "text",
      name: "Meta Label",
      text: kicker,
      dx: 80,
      dy: 274,
      width: 480,
      height: 34,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 17,
      fontWeight: 600,
      letterSpacing: 2.5,
      textTransform: "uppercase",
      textAlign: "center",
      color: subFg,
    });
  } else if (s.layout === "opposites-pivot-badge") {
    // Reference: image_ac32bef7.png — "PIVOT [STRATEGY]" editorial italic serif crossed by crisp pill tag
    boxW = 640;
    boxH = 340;
    layers.push({
      kind: "text",
      name: "Editorial Serif Main",
      text: s.hText,
      dx: 30,
      dy: 84,
      width: 580,
      height: 132,
      fontFamily: s.hFont,
      fontSize: 108,
      fontWeight: 700,
      fontStyle: "italic",
      letterSpacing: -2,
      lineHeight: 1,
      textAlign: "center",
      textTransform: "uppercase",
      color: fg,
    });
    layers.push({
      kind: "text",
      name: "Crossing Badge Label",
      text: s.subText,
      dx: 280,
      dy: 138,
      width: 220,
      height: 44,
      fontFamily: s.bFont,
      fontSize: 20,
      fontWeight: 800,
      letterSpacing: 2.5,
      textTransform: "uppercase",
      textAlign: "center",
      color: "#FFFFFF",
      textBgColor: accent,
    });
    layers.push({
      kind: "text",
      name: "Editorial Credit",
      text: kicker,
      dx: 80,
      dy: 244,
      width: 480,
      height: 34,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 17,
      fontWeight: 500,
      letterSpacing: 1.5,
      textAlign: "center",
      color: subFg,
    });
  } else if (s.layout === "opposites-mega-stack") {
    // Reference: image_ac32bef7.png — "2X REVENUE GROWTH" ultra-black focal + crisp boxed subtitle
    boxW = 640;
    boxH = 340;
    layers.push({
      kind: "text",
      name: "Mega Impact Headline",
      text: s.hText,
      dx: 40,
      dy: 42,
      width: 560,
      height: 130,
      fontFamily: s.hFont,
      fontSize: 118,
      fontWeight: 800,
      letterSpacing: -4,
      lineHeight: 0.92,
      textAlign: "center",
      textTransform: "uppercase",
      color: fg,
    });
    layers.push({
      kind: "text",
      name: "Stacked Condensed Sub",
      text: s.subText,
      dx: 80,
      dy: 178,
      width: 480,
      height: 62,
      fontFamily: s.bFont,
      fontSize: 40,
      fontWeight: 800,
      letterSpacing: 3,
      lineHeight: 1.05,
      textAlign: "center",
      textTransform: "uppercase",
      color: "#FFFFFF",
      textBgColor: accent,
    });
    layers.push({
      kind: "text",
      name: "Bottom Caption",
      text: kicker,
      dx: 90,
      dy: 262,
      width: 460,
      height: 34,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 17,
      fontWeight: 600,
      letterSpacing: 1.5,
      textAlign: "center",
      color: subFg,
    });
  } else if (s.layout === "old-money-script") {
    // Reference: image_ac32bef7.png & image_2646a64d.png — "Old Money", "The Seasons", "THE Social CLUB"
    boxW = 640;
    boxH = 350;
    layers.push({
      kind: "text",
      name: "Editorial Kicker",
      text: kicker,
      dx: 100,
      dy: 32,
      width: 440,
      height: 28,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 15,
      fontWeight: 600,
      letterSpacing: 5,
      textTransform: "uppercase",
      textAlign: "center",
      color: subFg,
    });
    layers.push({
      kind: "text",
      name: "Luxury Script Top",
      text: s.hText,
      dx: 40,
      dy: 66,
      width: 560,
      height: 112,
      fontFamily: s.hFont,
      fontSize: 88,
      fontWeight: 600,
      fontStyle: s.hItalic ? "italic" : "normal",
      letterSpacing: -0.5,
      lineHeight: 0.96,
      textAlign: "center",
      color: accent,
    });
    layers.push({
      kind: "text",
      name: "High-Contrast Serif Base",
      text: s.subText,
      dx: 40,
      dy: 162,
      width: 560,
      height: 110,
      fontFamily: s.bFont,
      fontSize: 82,
      fontWeight: 700,
      fontStyle: s.bItalic ? "italic" : "normal",
      letterSpacing: -1.5,
      lineHeight: 1,
      textAlign: "center",
      color: fg,
    });
    layers.push({
      kind: "rect",
      name: "Luxury Hairline",
      dx: 240,
      dy: 292,
      width: 160,
      height: 2,
      color: accent,
      cornerRadius: 1,
    });
  } else if (s.layout === "old-money-monogram") {
    // Reference: image_ac32bef7.png — "Bodoni FIF", "PLAYFAIR DISPLAY SC", "HOLY SPIRIT", "SAFIRA MARCH"
    boxW = 640;
    boxH = 340;
    layers.push({
      kind: "text",
      name: "High-Contrast Display",
      text: s.hText,
      dx: 30,
      dy: 62,
      width: 580,
      height: 118,
      fontFamily: s.hFont,
      fontSize: 84,
      fontWeight: 700,
      fontStyle: s.hItalic ? "italic" : "normal",
      letterSpacing: 2,
      lineHeight: 0.98,
      textAlign: "center",
      textTransform: "uppercase",
      color: fg,
    });
    layers.push({
      kind: "rect",
      name: "Center Hairline",
      dx: 210,
      dy: 194,
      width: 220,
      height: 2,
      color: accent,
      cornerRadius: 1,
    });
    layers.push({
      kind: "text",
      name: "Refined Sub-Serif",
      text: s.subText,
      dx: 60,
      dy: 212,
      width: 520,
      height: 56,
      fontFamily: s.bFont,
      fontSize: 28,
      fontWeight: 500,
      fontStyle: s.bItalic ? "italic" : "normal",
      letterSpacing: 4,
      textTransform: "uppercase",
      textAlign: "center",
      color: subFg,
    });
    layers.push({
      kind: "text",
      name: "Fine Print",
      text: kicker,
      dx: 120,
      dy: 274,
      width: 400,
      height: 28,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 15,
      fontWeight: 600,
      letterSpacing: 4,
      textTransform: "uppercase",
      textAlign: "center",
      color: accent,
    });
  } else if (s.layout === "calligraphy-overlay") {
    // Reference: image_ac32bef7.png & image_2646a64d.png — "DESIGN Success", "BEAUTY DESIGN", "Holiday Retro", "Mono. DESIGN"
    boxW = 640;
    boxH = 340;
    layers.push({
      kind: "text",
      name: "Bold Serif / Sans Backdrop",
      text: s.hText,
      dx: 30,
      dy: 68,
      width: 580,
      height: 112,
      fontFamily: s.hFont,
      fontSize: 84,
      fontWeight: 800,
      fontStyle: s.hItalic ? "italic" : "normal",
      letterSpacing: 1,
      lineHeight: 0.98,
      textAlign: "center",
      textTransform: "uppercase",
      color: fg,
    });
    layers.push({
      kind: "text",
      name: "Overlapping Script Flourish",
      text: s.subText,
      dx: 60,
      dy: 138,
      width: 520,
      height: 110,
      fontFamily: s.bFont,
      fontSize: 80,
      fontWeight: 600,
      fontStyle: "normal",
      letterSpacing: 0,
      lineHeight: 1,
      textAlign: "center",
      color: accent,
      rotation: -5,
    });
    layers.push({
      kind: "text",
      name: "Caption Line",
      text: kicker,
      dx: 100,
      dy: 266,
      width: 440,
      height: 30,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 16,
      fontWeight: 600,
      letterSpacing: 4,
      textTransform: "uppercase",
      textAlign: "center",
      color: subFg,
    });
  } else if (s.layout === "poster-swiss") {
    // Reference: image_2646a64d.png — "STUDIO (CREATIVE PRACTISE) SYNONYME 24", "STUDIO ARCHIVE", "Slow Living"
    boxW = 640;
    boxH = 360;
    layers.push({
      kind: "text",
      name: "Top Swiss Header",
      text: s.hText,
      dx: 40,
      dy: 40,
      width: 560,
      height: 82,
      fontFamily: s.hFont,
      fontSize: 64,
      fontWeight: 800,
      letterSpacing: 6,
      lineHeight: 1,
      textAlign: "center",
      textTransform: "uppercase",
      color: fg,
    });
    layers.push({
      kind: "text",
      name: "Parenthetical Kicker",
      text: `(${kicker})`,
      dx: 80,
      dy: 126,
      width: 480,
      height: 34,
      fontFamily: "JetBrains Mono",
      fontSize: 18,
      fontWeight: 600,
      letterSpacing: 3,
      textTransform: "uppercase",
      textAlign: "center",
      color: accent,
    });
    layers.push({
      kind: "rect",
      name: "Swiss Divider",
      dx: 60,
      dy: 174,
      width: 520,
      height: 2,
      color: dark ? "#334155" : "#CBD5E1",
      cornerRadius: 1,
    });
    layers.push({
      kind: "text",
      name: "Condensed Poster Title",
      text: s.subText,
      dx: 40,
      dy: 194,
      width: 560,
      height: 112,
      fontFamily: s.bFont,
      fontSize: 82,
      fontWeight: 700,
      letterSpacing: -1,
      lineHeight: 0.96,
      textAlign: "center",
      textTransform: "uppercase",
      color: fg,
    });
  } else if (s.layout === "list-numbered") {
    boxW = 640;
    boxH = 380;
    const rows = s.items && s.items.length >= 3 ? s.items : ["Tentukan fokus visual utama", "Gunakan kontras tipografi tegas", "Sisakan ruang bernapas di tepi"];
    layers.push({
      kind: "text",
      name: "List Eyebrow",
      text: kicker,
      dx: 40,
      dy: 26,
      width: 560,
      height: 26,
      fontFamily: "Space Mono",
      fontSize: 15,
      fontWeight: 700,
      letterSpacing: 3,
      textTransform: "uppercase",
      textAlign: "left",
      color: accent,
    });
    layers.push({
      kind: "text",
      name: "List Title",
      text: s.hText,
      dx: 40,
      dy: 54,
      width: 560,
      height: 54,
      fontFamily: s.hFont,
      fontSize: 40,
      fontWeight: 800,
      fontStyle: s.hItalic ? "italic" : "normal",
      letterSpacing: -0.5,
      lineHeight: 1.08,
      textAlign: "left",
      color: fg,
    });
    rows.slice(0, 3).forEach((item, i) => {
      const y = 130 + i * 78;
      layers.push({
        kind: "text",
        name: `Number 0${i + 1}`,
        text: `0${i + 1}`,
        dx: 40,
        dy: y,
        width: 56,
        height: 44,
        fontFamily: "Space Mono",
        fontSize: 22,
        fontWeight: 700,
        textAlign: "center",
        color: "#FFFFFF",
        textBgColor: accent,
      });
      layers.push({
        kind: "text",
        name: `Point ${i + 1}`,
        text: item,
        dx: 114,
        dy: y + 4,
        width: 486,
        height: 44,
        fontFamily: s.bFont,
        fontSize: 24,
        fontWeight: 600,
        lineHeight: 1.25,
        textAlign: "left",
        color: fg,
      });
      if (i < 2) {
        layers.push({
          kind: "rect",
          name: `Divider ${i + 1}`,
          dx: 40,
          dy: y + 60,
          width: 560,
          height: 2,
          color: dark ? "#242A38" : "#E2E8F0",
          cornerRadius: 1,
        });
      }
    });
  } else if (s.layout === "list-bullets") {
    boxW = 640;
    boxH = 380;
    const rows = s.items && s.items.length >= 3 ? s.items : ["Desain cepat tanpa distraksi", "Warna akurat siap publikasi", "Ekspor resolusi tinggi 2x"];
    layers.push({
      kind: "text",
      name: "Section Title",
      text: s.hText,
      dx: 44,
      dy: 32,
      width: 552,
      height: 58,
      fontFamily: s.hFont,
      fontSize: 44,
      fontWeight: 800,
      fontStyle: s.hItalic ? "italic" : "normal",
      letterSpacing: -0.6,
      lineHeight: 1.05,
      textAlign: "left",
      color: fg,
    });
    layers.push({
      kind: "rect",
      name: "Accent Underline",
      dx: 44,
      dy: 98,
      width: 96,
      height: 5,
      color: accent,
      cornerRadius: 3,
    });
    rows.slice(0, 3).forEach((item, i) => {
      const y = 132 + i * 74;
      layers.push({
        kind: "rect",
        name: `Bullet Marker ${i + 1}`,
        dx: 44,
        dy: y + 14,
        width: 14,
        height: 14,
        color: accent,
        cornerRadius: 7,
      });
      layers.push({
        kind: "text",
        name: `Bullet Text ${i + 1}`,
        text: item,
        dx: 76,
        dy: y,
        width: 520,
        height: 52,
        fontFamily: s.bFont,
        fontSize: 25,
        fontWeight: 500,
        lineHeight: 1.3,
        textAlign: "left",
        color: fg,
      });
    });
  } else if (s.layout === "list-checklist") {
    boxW = 640;
    boxH = 380;
    const rows = s.items && s.items.length >= 3 ? s.items : ["Semua aset bebas lisensi", "Template siap pakai 1 klik", "Kualitas cetak & sosial media"];
    layers.push({
      kind: "text",
      name: "Checklist Header",
      text: s.hText,
      dx: 44,
      dy: 30,
      width: 552,
      height: 52,
      fontFamily: s.hFont,
      fontSize: 40,
      fontWeight: 800,
      letterSpacing: -0.4,
      lineHeight: 1.08,
      textAlign: "left",
      color: fg,
    });
    layers.push({
      kind: "text",
      name: "Checklist Subtitle",
      text: s.subText,
      dx: 44,
      dy: 84,
      width: 552,
      height: 30,
      fontFamily: s.bFont,
      fontSize: 18,
      fontWeight: 600,
      letterSpacing: 1.5,
      textTransform: "uppercase",
      textAlign: "left",
      color: subFg,
    });
    rows.slice(0, 3).forEach((item, i) => {
      const y = 134 + i * 74;
      layers.push({
        kind: "text",
        name: `Check Icon ${i + 1}`,
        text: "✓",
        dx: 44,
        dy: y,
        width: 40,
        height: 40,
        fontFamily: "Plus Jakarta Sans",
        fontSize: 24,
        fontWeight: 800,
        textAlign: "center",
        color: "#FFFFFF",
        textBgColor: accent,
      });
      layers.push({
        kind: "text",
        name: `Check Item ${i + 1}`,
        text: item,
        dx: 102,
        dy: y + 4,
        width: 494,
        height: 44,
        fontFamily: s.bFont,
        fontSize: 24,
        fontWeight: 600,
        lineHeight: 1.25,
        textAlign: "left",
        color: fg,
      });
    });
  } else if (s.layout === "list-steps") {
    boxW = 640;
    boxH = 396;
    const rows = s.items && s.items.length >= 3 ? s.items : ["Riset ide & referensi", "Susun layout & tipografi", "Review akhir lalu ekspor"];
    layers.push({
      kind: "text",
      name: "Steps Eyebrow",
      text: kicker,
      dx: 40,
      dy: 24,
      width: 560,
      height: 26,
      fontFamily: "JetBrains Mono",
      fontSize: 15,
      fontWeight: 700,
      letterSpacing: 3,
      textTransform: "uppercase",
      textAlign: "center",
      color: accent,
    });
    layers.push({
      kind: "text",
      name: "Steps Heading",
      text: s.hText,
      dx: 40,
      dy: 54,
      width: 560,
      height: 52,
      fontFamily: s.hFont,
      fontSize: 40,
      fontWeight: 800,
      textAlign: "center",
      color: fg,
    });
    rows.slice(0, 3).forEach((item, i) => {
      const y = 128 + i * 80;
      layers.push({
        kind: "text",
        name: `Step Badge ${i + 1}`,
        text: `STEP 0${i + 1}`,
        dx: 36,
        dy: y + 2,
        width: 126,
        height: 38,
        fontFamily: "Space Mono",
        fontSize: 15,
        fontWeight: 700,
        letterSpacing: 1.4,
        textAlign: "center",
        color: "#FFFFFF",
        textBgColor: accent,
      });
      layers.push({
        kind: "text",
        name: `Step Label ${i + 1}`,
        text: `→  ${item}`,
        dx: 176,
        dy: y + 4,
        width: 432,
        height: 52,
        fontFamily: s.bFont,
        fontSize: 20,
        fontWeight: 600,
        lineHeight: 1.28,
        textAlign: "left",
        color: fg,
      });
    });
  } else if (s.layout === "list-two-col") {
    boxW = 640;
    boxH = 380;
    const rows = s.items && s.items.length >= 4 ? s.items : ["Grid konsisten", "Kontras jelas", "Terlalu ramai", "Font tak selaras"];
    layers.push({
      kind: "text",
      name: "Comparison Title",
      text: s.hText,
      dx: 40,
      dy: 28,
      width: 560,
      height: 54,
      fontFamily: s.hFont,
      fontSize: 40,
      fontWeight: 800,
      textAlign: "center",
      color: fg,
    });
    layers.push({
      kind: "rect",
      name: "Center Split Line",
      dx: 319,
      dy: 108,
      width: 2,
      height: 232,
      color: dark ? "#2A3142" : "#CBD5E1",
      cornerRadius: 1,
    });
    layers.push({
      kind: "text",
      name: "Left Column Label",
      text: kicker || "LAKUKAN",
      dx: 40,
      dy: 108,
      width: 256,
      height: 36,
      fontFamily: "Space Mono",
      fontSize: 17,
      fontWeight: 700,
      letterSpacing: 2,
      textTransform: "uppercase",
      textAlign: "left",
      color: "#FFFFFF",
      textBgColor: accent,
    });
    layers.push({
      kind: "text",
      name: "Right Column Label",
      text: s.subText || "HINDARI",
      dx: 344,
      dy: 108,
      width: 256,
      height: 36,
      fontFamily: "Space Mono",
      fontSize: 17,
      fontWeight: 700,
      letterSpacing: 2,
      textTransform: "uppercase",
      textAlign: "left",
      color: dark ? "#E2E8F0" : "#1E293B",
      textBgColor: dark ? "#1E2433" : "#E2E8F0",
    });
    layers.push({
      kind: "text",
      name: "Left Items",
      text: `• ${rows[0]}\n\n• ${rows[1]}`,
      dx: 40,
      dy: 164,
      width: 256,
      height: 170,
      fontFamily: s.bFont,
      fontSize: 22,
      fontWeight: 600,
      lineHeight: 1.35,
      textAlign: "left",
      color: fg,
    });
    layers.push({
      kind: "text",
      name: "Right Items",
      text: `• ${rows[2]}\n\n• ${rows[3]}`,
      dx: 344,
      dy: 164,
      width: 256,
      height: 170,
      fontFamily: s.bFont,
      fontSize: 22,
      fontWeight: 500,
      lineHeight: 1.35,
      textAlign: "left",
      color: subFg,
    });
  } else if (s.layout === "list-tags") {
    boxW = 640;
    boxH = 380;
    const rows = s.items && s.items.length >= 4 ? s.items : ["01 STRATEGI", "02 VISUAL", "03 DISTRIBUSI", "04 EVALUASI"];
    layers.push({
      kind: "text",
      name: "Tag Grid Heading",
      text: s.hText,
      dx: 40,
      dy: 32,
      width: 560,
      height: 54,
      fontFamily: s.hFont,
      fontSize: 42,
      fontWeight: 800,
      textAlign: "center",
      color: fg,
    });
    layers.push({
      kind: "text",
      name: "Tag Grid Sub",
      text: s.subText,
      dx: 80,
      dy: 90,
      width: 480,
      height: 30,
      fontFamily: s.bFont,
      fontSize: 18,
      fontWeight: 600,
      letterSpacing: 2.5,
      textTransform: "uppercase",
      textAlign: "center",
      color: subFg,
    });
    const positions = [
      { dx: 44, dy: 146 },
      { dx: 332, dy: 146 },
      { dx: 44, dy: 244 },
      { dx: 332, dy: 244 },
    ];
    rows.slice(0, 4).forEach((item, i) => {
      const pos = positions[i];
      layers.push({
        kind: "text",
        name: `Highlight Pill ${i + 1}`,
        text: item,
        dx: pos.dx,
        dy: pos.dy,
        width: 264,
        height: 74,
        fontFamily: s.bFont,
        fontSize: 22,
        fontWeight: 700,
        letterSpacing: 1,
        textAlign: "center",
        color: i === 0 ? "#FFFFFF" : fg,
        textBgColor: i === 0 ? accent : dark ? "#1C2130" : "#E8ECF3",
      });
    });
  } else if (s.layout === "list-timeline") {
    boxW = 640;
    boxH = 380;
    const rows = s.items && s.items.length >= 3 ? s.items : ["09:00 · Registrasi & Kopi", "10:30 · Sesi Keynote Utama", "13:00 · Workshop Praktik"];
    layers.push({
      kind: "text",
      name: "Timeline Heading",
      text: s.hText,
      dx: 44,
      dy: 28,
      width: 552,
      height: 54,
      fontFamily: s.hFont,
      fontSize: 42,
      fontWeight: 800,
      textAlign: "left",
      color: fg,
    });
    layers.push({
      kind: "rect",
      name: "Timeline Vertical Rail",
      dx: 62,
      dy: 134,
      width: 3,
      height: 164,
      color: accent,
      cornerRadius: 2,
    });
    rows.slice(0, 3).forEach((item, i) => {
      const y = 114 + i * 82;
      layers.push({
        kind: "rect",
        name: `Timeline Node ${i + 1}`,
        dx: 55,
        dy: y + 11,
        width: 17,
        height: 17,
        color: accent,
        cornerRadius: 9,
      });
      layers.push({
        kind: "text",
        name: `Timeline Row ${i + 1}`,
        text: item,
        dx: 96,
        dy: y,
        width: 504,
        height: 52,
        fontFamily: s.bFont,
        fontSize: 23,
        fontWeight: 600,
        lineHeight: 1.28,
        textAlign: "left",
        color: fg,
      });
    });
  } else if (s.layout === "list-swiss-index") {
    boxW = 640;
    boxH = 380;
    const rows = s.items && s.items.length >= 3 ? s.items : ["IDENTITAS VISUAL", "SISTEM TIPOGRAFI", "PANDUAN KONTEN"];
    layers.push({
      kind: "text",
      name: "Index Header",
      text: s.hText,
      dx: 40,
      dy: 26,
      width: 380,
      height: 50,
      fontFamily: s.hFont,
      fontSize: 38,
      fontWeight: 800,
      letterSpacing: 2,
      textTransform: "uppercase",
      textAlign: "left",
      color: fg,
    });
    layers.push({
      kind: "text",
      name: "Index Code",
      text: kicker || "IDX · 2026",
      dx: 430,
      dy: 38,
      width: 170,
      height: 30,
      fontFamily: "JetBrains Mono",
      fontSize: 16,
      fontWeight: 700,
      letterSpacing: 2,
      textTransform: "uppercase",
      textAlign: "right",
      color: accent,
    });
    layers.push({
      kind: "rect",
      name: "Header Thick Rule",
      dx: 40,
      dy: 92,
      width: 560,
      height: 4,
      color: fg,
      cornerRadius: 1,
    });
    rows.slice(0, 3).forEach((item, i) => {
      const y = 116 + i * 82;
      layers.push({
        kind: "text",
        name: `Swiss Row ${i + 1}`,
        text: item,
        dx: 40,
        dy: y,
        width: 440,
        height: 48,
        fontFamily: s.bFont,
        fontSize: 26,
        fontWeight: 700,
        letterSpacing: 0.5,
        textAlign: "left",
        color: fg,
      });
      layers.push({
        kind: "text",
        name: `Swiss Page ${i + 1}`,
        text: `P.0${i + 1}`,
        dx: 490,
        dy: y + 4,
        width: 110,
        height: 40,
        fontFamily: "Space Mono",
        fontSize: 20,
        fontWeight: 700,
        textAlign: "right",
        color: accent,
      });
      layers.push({
        kind: "rect",
        name: `Swiss Hairline ${i + 1}`,
        dx: 40,
        dy: y + 60,
        width: 560,
        height: 2,
        color: dark ? "#252B3A" : "#CBD5E1",
        cornerRadius: 1,
      });
    });
  } else if (s.layout === "body-lead") {
    boxW = 640;
    boxH = 380;
    layers.push({
      kind: "text",
      name: "Body Eyebrow",
      text: kicker || "CATATAN EDITORIAL",
      dx: 44,
      dy: 32,
      width: 552,
      height: 26,
      fontFamily: "Space Mono",
      fontSize: 15,
      fontWeight: 700,
      letterSpacing: 3,
      textTransform: "uppercase",
      textAlign: "left",
      color: accent,
    });
    layers.push({
      kind: "text",
      name: "Lead Subheading",
      text: s.hText,
      dx: 44,
      dy: 66,
      width: 552,
      height: 62,
      fontFamily: s.hFont,
      fontSize: 40,
      fontWeight: 800,
      fontStyle: s.hItalic ? "italic" : "normal",
      letterSpacing: -0.5,
      lineHeight: 1.1,
      textAlign: "left",
      color: fg,
    });
    layers.push({
      kind: "text",
      name: "Body Paragraph",
      text: s.bodyText || s.subText,
      dx: 44,
      dy: 146,
      width: 552,
      height: 154,
      fontFamily: s.bFont,
      fontSize: 22,
      fontWeight: 400,
      lineHeight: 1.55,
      textAlign: "left",
      color: subFg,
    });
    layers.push({
      kind: "text",
      name: "Reading Footer",
      text: s.subText,
      dx: 44,
      dy: 320,
      width: 552,
      height: 28,
      fontFamily: "Space Mono",
      fontSize: 14,
      fontWeight: 700,
      letterSpacing: 2.5,
      textTransform: "uppercase",
      textAlign: "left",
      color: accent,
    });
  } else if (s.layout === "body-accent-bar") {
    boxW = 640;
    boxH = 380;
    layers.push({
      kind: "rect",
      name: "Left Accent Rail",
      dx: 44,
      dy: 44,
      width: 8,
      height: 292,
      color: accent,
      cornerRadius: 4,
    });
    layers.push({
      kind: "text",
      name: "Note Heading",
      text: s.hText,
      dx: 76,
      dy: 44,
      width: 520,
      height: 58,
      fontFamily: s.hFont,
      fontSize: 38,
      fontWeight: 800,
      fontStyle: s.hItalic ? "italic" : "normal",
      lineHeight: 1.12,
      textAlign: "left",
      color: fg,
    });
    layers.push({
      kind: "text",
      name: "Note Paragraph",
      text: s.bodyText || s.subText,
      dx: 76,
      dy: 118,
      width: 520,
      height: 164,
      fontFamily: s.bFont,
      fontSize: 23,
      fontWeight: 400,
      lineHeight: 1.52,
      textAlign: "left",
      color: subFg,
    });
    layers.push({
      kind: "text",
      name: "Meta Signature",
      text: kicker || s.subText,
      dx: 76,
      dy: 304,
      width: 520,
      height: 30,
      fontFamily: "JetBrains Mono",
      fontSize: 15,
      fontWeight: 700,
      letterSpacing: 2,
      textTransform: "uppercase",
      textAlign: "left",
      color: accent,
    });
  } else if (s.layout === "body-callout") {
    boxW = 640;
    boxH = 380;
    layers.push({
      kind: "rect",
      name: "Callout Surface",
      dx: 28,
      dy: 28,
      width: 584,
      height: 324,
      color: dark ? "#161B26" : "#FFFFFF",
      cornerRadius: 16,
    });
    layers.push({
      kind: "text",
      name: "Callout Badge",
      text: kicker || "HIGHLIGHT",
      dx: 60,
      dy: 58,
      width: 210,
      height: 34,
      fontFamily: "Space Mono",
      fontSize: 15,
      fontWeight: 700,
      letterSpacing: 2,
      textTransform: "uppercase",
      textAlign: "center",
      color: "#FFFFFF",
      textBgColor: accent,
    });
    layers.push({
      kind: "text",
      name: "Callout Title",
      text: s.hText,
      dx: 60,
      dy: 108,
      width: 520,
      height: 52,
      fontFamily: s.hFont,
      fontSize: 34,
      fontWeight: 800,
      lineHeight: 1.12,
      textAlign: "left",
      color: dark ? "#F8FAFC" : "#0F172A",
    });
    layers.push({
      kind: "text",
      name: "Callout Body",
      text: s.bodyText || s.subText,
      dx: 60,
      dy: 170,
      width: 520,
      height: 152,
      fontFamily: s.bFont,
      fontSize: 21,
      fontWeight: 400,
      lineHeight: 1.5,
      textAlign: "left",
      color: dark ? "#CBD5E1" : "#475569",
    });
  } else if (s.layout === "body-two-col") {
    boxW = 640;
    boxH = 380;
    const parts = (s.bodyText || `${s.subText}|${s.subText}`).split("|");
    layers.push({
      kind: "text",
      name: "Magazine Title",
      text: s.hText,
      dx: 40,
      dy: 28,
      width: 560,
      height: 54,
      fontFamily: s.hFont,
      fontSize: 40,
      fontWeight: 800,
      fontStyle: s.hItalic ? "italic" : "normal",
      textAlign: "left",
      color: fg,
    });
    layers.push({
      kind: "rect",
      name: "Top Rule",
      dx: 40,
      dy: 94,
      width: 560,
      height: 3,
      color: accent,
      cornerRadius: 2,
    });
    layers.push({
      kind: "text",
      name: "Column 1 Copy",
      text: parts[0]?.trim() || s.subText,
      dx: 40,
      dy: 118,
      width: 266,
      height: 226,
      fontFamily: s.bFont,
      fontSize: 20,
      fontWeight: 400,
      lineHeight: 1.5,
      textAlign: "left",
      color: subFg,
    });
    layers.push({
      kind: "text",
      name: "Column 2 Copy",
      text: parts[1]?.trim() || s.subText,
      dx: 334,
      dy: 118,
      width: 266,
      height: 226,
      fontFamily: s.bFont,
      fontSize: 20,
      fontWeight: 400,
      lineHeight: 1.5,
      textAlign: "left",
      color: subFg,
    });
  } else if (s.layout === "body-stat-story") {
    boxW = 640;
    boxH = 380;
    layers.push({
      kind: "text",
      name: "Hero Metric",
      text: s.hText,
      dx: 44,
      dy: 32,
      width: 552,
      height: 110,
      fontFamily: s.hFont,
      fontSize: 96,
      fontWeight: 800,
      letterSpacing: -2,
      lineHeight: 0.95,
      textAlign: "left",
      color: accent,
    });
    layers.push({
      kind: "text",
      name: "Metric Label",
      text: kicker || "INSIGHT DATA",
      dx: 44,
      dy: 146,
      width: 552,
      height: 32,
      fontFamily: "Space Mono",
      fontSize: 17,
      fontWeight: 700,
      letterSpacing: 2.5,
      textTransform: "uppercase",
      textAlign: "left",
      color: fg,
    });
    layers.push({
      kind: "rect",
      name: "Metric Divider",
      dx: 44,
      dy: 190,
      width: 120,
      height: 3,
      color: accent,
      cornerRadius: 2,
    });
    layers.push({
      kind: "text",
      name: "Story Paragraph",
      text: s.bodyText || s.subText,
      dx: 44,
      dy: 210,
      width: 552,
      height: 136,
      fontFamily: s.bFont,
      fontSize: 22,
      fontWeight: 400,
      lineHeight: 1.5,
      textAlign: "left",
      color: subFg,
    });
  } else if (s.layout === "body-bio") {
    boxW = 640;
    boxH = 380;
    layers.push({
      kind: "text",
      name: "Role Tag",
      text: kicker || "PROFIL KREATOR",
      dx: 44,
      dy: 34,
      width: 552,
      height: 28,
      fontFamily: "JetBrains Mono",
      fontSize: 15,
      fontWeight: 700,
      letterSpacing: 3,
      textTransform: "uppercase",
      textAlign: "left",
      color: accent,
    });
    layers.push({
      kind: "text",
      name: "Name / Subject",
      text: s.hText,
      dx: 44,
      dy: 68,
      width: 552,
      height: 60,
      fontFamily: s.hFont,
      fontSize: 44,
      fontWeight: 700,
      fontStyle: s.hItalic ? "italic" : "normal",
      lineHeight: 1.08,
      textAlign: "left",
      color: fg,
    });
    layers.push({
      kind: "rect",
      name: "Bio Rule",
      dx: 44,
      dy: 138,
      width: 552,
      height: 2,
      color: dark ? "#252B3A" : "#CBD5E1",
      cornerRadius: 1,
    });
    layers.push({
      kind: "text",
      name: "Bio Description",
      text: s.bodyText || s.subText,
      dx: 44,
      dy: 158,
      width: 552,
      height: 138,
      fontFamily: s.bFont,
      fontSize: 22,
      fontWeight: 400,
      lineHeight: 1.52,
      textAlign: "left",
      color: subFg,
    });
    layers.push({
      kind: "text",
      name: "Handle Footer",
      text: s.subText,
      dx: 44,
      dy: 314,
      width: 552,
      height: 28,
      fontFamily: "Space Mono",
      fontSize: 15,
      fontWeight: 700,
      letterSpacing: 2,
      textAlign: "left",
      color: fg,
    });
  } else if (s.layout === "body-manifesto") {
    boxW = 640;
    boxH = 380;
    layers.push({
      kind: "text",
      name: "Manifesto Kicker",
      text: kicker || "MANIFESTO",
      dx: 80,
      dy: 36,
      width: 480,
      height: 28,
      fontFamily: "Space Mono",
      fontSize: 16,
      fontWeight: 700,
      letterSpacing: 4,
      textTransform: "uppercase",
      textAlign: "center",
      color: accent,
    });
    layers.push({
      kind: "text",
      name: "Manifesto Title",
      text: s.hText,
      dx: 48,
      dy: 74,
      width: 544,
      height: 54,
      fontFamily: s.hFont,
      fontSize: 40,
      fontWeight: 700,
      fontStyle: s.hItalic ? "italic" : "normal",
      textAlign: "center",
      color: fg,
    });
    layers.push({
      kind: "text",
      name: "Manifesto Body",
      text: s.bodyText || s.subText,
      dx: 56,
      dy: 142,
      width: 528,
      height: 150,
      fontFamily: s.bFont,
      fontSize: 22,
      fontWeight: 400,
      lineHeight: 1.56,
      textAlign: "center",
      color: subFg,
    });
    layers.push({
      kind: "rect",
      name: "Bottom Accent Rule",
      dx: 260,
      dy: 308,
      width: 120,
      height: 3,
      color: accent,
      cornerRadius: 2,
    });
    layers.push({
      kind: "text",
      name: "Manifesto Footnote",
      text: s.subText,
      dx: 80,
      dy: 326,
      width: 480,
      height: 26,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 15,
      fontWeight: 600,
      letterSpacing: 3,
      textTransform: "uppercase",
      textAlign: "center",
      color: subFg,
    });
  } else {
    // editorial-quote
    boxW = 640;
    boxH = 340;
    layers.push({
      kind: "text",
      name: "Quote Mark",
      text: "“",
      dx: 270,
      dy: 14,
      width: 100,
      height: 70,
      fontFamily: "Playfair Display",
      fontSize: 86,
      fontWeight: 700,
      lineHeight: 1,
      textAlign: "center",
      color: accent,
    });
    layers.push({
      kind: "text",
      name: "Editorial Quote",
      text: s.hText,
      dx: 44,
      dy: 76,
      width: 552,
      height: 152,
      fontFamily: s.hFont,
      fontSize: 42,
      fontWeight: 600,
      fontStyle: s.hItalic ? "italic" : "normal",
      letterSpacing: -0.5,
      lineHeight: 1.24,
      textAlign: "center",
      color: fg,
    });
    layers.push({
      kind: "rect",
      name: "Quote Rule",
      dx: 260,
      dy: 244,
      width: 120,
      height: 2,
      color: accent,
      cornerRadius: 1,
    });
    layers.push({
      kind: "text",
      name: "Attribution",
      text: s.subText,
      dx: 80,
      dy: 264,
      width: 480,
      height: 36,
      fontFamily: s.bFont,
      fontSize: 19,
      fontWeight: 600,
      letterSpacing: 3,
      textTransform: "uppercase",
      textAlign: "center",
      color: subFg,
    });
  }

  return {
    id: `typo_pair_${String(idx + 1).padStart(3, "0")}`,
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
  // =========================================================================
  // 1. HEADLINE & TITLE (80 templates — Kinetic, Opposites Attract, Editorial, Script, Swiss Poster)
  // =========================================================================
  { name: "Digital Romantic", category: "Headline & Title", layout: "gravity-blue", hFont: "Anton", bFont: "Space Mono", hText: "DIGITAL ROMANTIC", subText: "SOCIAL MEDIA PACK", accent: "#2563EB", previewBg: "#090A0E", dark: true },
  { name: "Digital Airlines", category: "Headline & Title", layout: "gravity-blue", hFont: "Big Shoulders Display", bFont: "DM Sans", hText: "DIGITAL AIRLINES", subText: "EXPRESS VISUAL EDITION", accent: "#1D4ED8", previewBg: "#090A0E", dark: true },
  { name: "Urban Style Fashion", category: "Headline & Title", layout: "gravity-blue", hFont: "Archivo Black", bFont: "Plus Jakarta Sans", hText: "URBAN\nSTYLE FASHION", subText: "STREETWEAR DROP", accent: "#2563EB", previewBg: "#090A0E", dark: true },
  { name: "No Time Like Present", category: "Headline & Title", layout: "gravity-paper", hFont: "Anton", bFont: "Space Mono", hText: "THERE'S NO TIME\nLIKE THE PRESENT", subText: "GRAVITY V2 · EDITORIAL", kicker: "ISSUE 01", accent: "#2563EB", previewBg: "#090A0E", dark: true },
  { name: "Why Not Echo", category: "Headline & Title", layout: "gravity-echo", hFont: "Archivo Black", bFont: "JetBrains Mono", hText: "WHY NOT", subText: "KINETIC OUTLINE STACK", accent: "#FF2E63", previewBg: "#090A0E", dark: true },
  { name: "Orly Triple Rule", category: "Headline & Title", layout: "gravity-stack-rule", hFont: "Bebas Neue", bFont: "Space Mono", hText: "ORLY? ORLY?", subText: "ORLY? NOW!", kicker: "KINETIC MOTION", accent: "#FF2E63", previewBg: "#090A0E", dark: true },
  { name: "Digital Coral Tag", category: "Headline & Title", layout: "gravity-coral", hFont: "Anton", bFont: "Plus Jakarta Sans", hText: "DIGITAL", subText: "CREATIVE DROP 2026", accent: "#FF2E63", previewBg: "#090A0E", dark: true },
  { name: "Well Done Outline", category: "Headline & Title", layout: "gravity-echo", hFont: "Syne", bFont: "Space Mono", hText: "WELL DONE!", subText: "MILESTONE EDITION", accent: "#38BDF8", previewBg: "#090A0E", dark: true },
  { name: "Gravity Triple Stack", category: "Headline & Title", layout: "gravity-echo", hFont: "Unbounded", bFont: "JetBrains Mono", hText: "GRAVITY", subText: "SOCIAL MOTION PACK", accent: "#6366F1", previewBg: "#090A0E", dark: true },
  { name: "What Does It Mean", category: "Headline & Title", layout: "gravity-paper", hFont: "DM Sans", bFont: "Space Mono", hText: "WHAT DOES IT MEAN\nWHEN YOU KNOW?", subText: "THOUGHT LEADERSHIP CARD", kicker: "EDITORIAL NOTE", accent: "#FF5364", previewBg: "#090A0E", dark: true },
  { name: "Big Sales Coral", category: "Headline & Title", layout: "gravity-coral", hFont: "Archivo Black", bFont: "DM Sans", hText: "BIG SALES", subText: "LIMITED FLASH PROMO", accent: "#FF2E63", previewBg: "#090A0E", dark: true },
  { name: "Streaming Live Blue", category: "Headline & Title", layout: "gravity-blue", hFont: "Oswald", bFont: "JetBrains Mono", hText: "STREAMING", subText: "LIVE NOW · 20:00 WIB", accent: "#2563EB", previewBg: "#090A0E", dark: true },
  { name: "Digital Delivery", category: "Headline & Title", layout: "gravity-blue", hFont: "Archivo Black", bFont: "DM Sans", hText: "DIGITAL\nDELIVERY", subText: "INSTANT SERVICE", accent: "#1D4ED8", previewBg: "#090A0E", dark: true },
  { name: "Spend More Time", category: "Headline & Title", layout: "gravity-coral", hFont: "Big Shoulders Display", bFont: "DM Sans", hText: "SPEND MORE TIME", subText: "WITH YOUR FAMILY", accent: "#FF2E63", previewBg: "#090A0E", dark: true },
  { name: "Impressions Blue", category: "Headline & Title", layout: "gravity-blue", hFont: "Bebas Neue", bFont: "Plus Jakarta Sans", hText: "IMPRESSIONS\nNEVER FELT BEFORE", subText: "BRAND CAMPAIGN", accent: "#2563EB", previewBg: "#090A0E", dark: true },
  { name: "Easy Go Condensed", category: "Headline & Title", layout: "gravity-coral", hFont: "Anton", bFont: "Space Mono", hText: "EASY GO", subText: "FAST TRACK WORKFLOW", accent: "#10B981", previewBg: "#090A0E", dark: true },
  { name: "Activism At Home", category: "Headline & Title", layout: "gravity-stack-rule", hFont: "Big Shoulders Display", bFont: "DM Sans", hText: "ACTIVISM", subText: "AT HOME", kicker: "COMMUNITY VOICE", accent: "#F59E0B", previewBg: "#090A0E", dark: true },
  { name: "Zoom Conference", category: "Headline & Title", layout: "gravity-blue", hFont: "Oswald", bFont: "Space Mono", hText: "ZOOM\nCONFERENCE", subText: "KEYNOTE WEBINAR", accent: "#0EA5E9", previewBg: "#090A0E", dark: true },
  { name: "Strategy Execution", category: "Headline & Title", layout: "gravity-stack-rule", hFont: "Archivo Black", bFont: "DM Sans", hText: "STRATEGY", subText: "EXECUTION", kicker: "GROWTH PLAYBOOK", accent: "#2563EB", previewBg: "#090A0E", dark: true },
  { name: "Urban Tribe Reel", category: "Headline & Title", layout: "gravity-echo", hFont: "Bebas Neue", bFont: "Plus Jakarta Sans", hText: "URBAN TRIBE", subText: "COLLECTIVE LOOKBOOK", accent: "#10B981", previewBg: "#090A0E", dark: true },

  // Opposites Attract Headlines
  { name: "Team Sync", category: "Headline & Title", layout: "opposites-serif-sans", hFont: "Playfair Display", bFont: "Archivo Black", hText: "team", subText: "SYNC", kicker: "Playfair Italic + Archivo Black", accent: "#11131A", previewBg: "#F7F6F2", dark: false },
  { name: "Net Revenue", category: "Headline & Title", layout: "opposites-script-condensed", hFont: "Alex Brush", bFont: "Anton", hText: "Net", subText: "REVENUE", kicker: "Alex Brush + Anton Condensed", accent: "#1E293B", previewBg: "#F7F6F2", dark: false },
  { name: "Pivot Strategy", category: "Headline & Title", layout: "opposites-pivot-badge", hFont: "Cormorant Garamond", bFont: "Plus Jakarta Sans", hText: "PIVOT", subText: "STRATEGY", kicker: "Cormorant Italic + Jakarta Bold", accent: "#0F172A", previewBg: "#F7F6F2", dark: false },
  { name: "2X Revenue Growth", category: "Headline & Title", layout: "opposites-mega-stack", hFont: "Unbounded", bFont: "Oswald", hText: "2X", subText: "REVENUE GROWTH", kicker: "Unbounded Black + Oswald", accent: "#11131A", previewBg: "#F7F6F2", dark: false },
  { name: "Next Gen", category: "Headline & Title", layout: "opposites-serif-sans", hFont: "DM Serif Display", bFont: "Syne", hText: "gen", subText: "NEXT", kicker: "DM Serif Italic + Syne ExtraBold", accent: "#FF5364", previewBg: "#F7F6F2", dark: false, bItalic: true },
  { name: "Business Model", category: "Headline & Title", layout: "opposites-script-condensed", hFont: "Great Vibes", bFont: "Big Shoulders Display", hText: "Business", subText: "MODEL", kicker: "Great Vibes + Big Shoulders", accent: "#11131A", previewBg: "#F7F6F2", dark: false },
  { name: "Active Carbon", category: "Headline & Title", layout: "opposites-serif-sans", hFont: "Playfair Display", bFont: "Oswald", hText: "Active", subText: "CARBON", kicker: "Playfair Italic + Oswald", accent: "#1D4ED8", previewBg: "#DCEAF7", dark: false },
  { name: "Eternal Glory", category: "Headline & Title", layout: "opposites-script-condensed", hFont: "Dancing Script", bFont: "Archivo Black", hText: "Eternal", subText: "GLORY", kicker: "Dancing Script + Archivo Black", accent: "#0F172A", previewBg: "#E6ECEF", dark: false },
  { name: "Sacred Design", category: "Headline & Title", layout: "opposites-serif-sans", hFont: "Bodoni Moda", bFont: "Bebas Neue", hText: "Sacred", subText: "DESIGN", kicker: "Bodoni Italic + Bebas Neue", accent: "#15803D", previewBg: "#E3F2C9", dark: false },
  { name: "Form Function", category: "Headline & Title", layout: "opposites-script-condensed", hFont: "Sacramento", bFont: "DM Sans", hText: "Form", subText: "FUNCTION", kicker: "Sacramento + DM Sans Bold", accent: "#1E293B", previewBg: "#F6F1B8", dark: false },
  { name: "Visual Chaos", category: "Headline & Title", layout: "opposites-pivot-badge", hFont: "Fraunces", bFont: "JetBrains Mono", hText: "CHAOS", subText: "VISUAL", kicker: "Fraunces + JetBrains Mono", accent: "#4338CA", previewBg: "#E0E7FF", dark: false },
  { name: "Aesthetics Pure", category: "Headline & Title", layout: "opposites-serif-sans", hFont: "Instrument Serif", bFont: "Syne", hText: "Aesthetics", subText: "PURE", kicker: "Instrument Serif + Syne", accent: "#0F172A", previewBg: "#F1F5F9", dark: false },
  { name: "Brand Launch", category: "Headline & Title", layout: "opposites-pivot-badge", hFont: "Playfair Display", bFont: "Plus Jakarta Sans", hText: "BRAND", subText: "LAUNCH 2026", kicker: "Playfair Italic + Jakarta", accent: "#FF5364", previewBg: "#FFF5F6", dark: false },
  { name: "Smart Scale", category: "Headline & Title", layout: "opposites-mega-stack", hFont: "Archivo Black", bFont: "Oswald", hText: "10X", subText: "SMART SCALE", kicker: "Archivo Black + Oswald", accent: "#2563EB", previewBg: "#F8FAFC", dark: false },
  { name: "Pure Motion", category: "Headline & Title", layout: "opposites-script-condensed", hFont: "Alex Brush", bFont: "Bebas Neue", hText: "Pure", subText: "MOTION", kicker: "Alex Brush + Bebas Neue", accent: "#FF5722", previewBg: "#11131A", dark: true },
  { name: "Bold Future", category: "Headline & Title", layout: "opposites-serif-sans", hFont: "Cormorant Garamond", bFont: "Unbounded", hText: "bold", subText: "FUTURE", kicker: "Cormorant + Unbounded", accent: "#FF5364", previewBg: "#11131A", dark: true },

  // Editorial & Old Money Headlines
  { name: "Old Money Classic", category: "Headline & Title", layout: "old-money-script", hFont: "Great Vibes", bFont: "Cormorant Garamond", hText: "Old", subText: "Money", kicker: "HERITAGE FONT PAIRING", accent: "#1E1B18", previewBg: "#F5F1E9", dark: false },
  { name: "The Seasons", category: "Headline & Title", layout: "old-money-script", hFont: "Playfair Display", bFont: "Cormorant Garamond", hText: "The", subText: "Seasons", kicker: "BEAUTIFULLY DELICIOUS", accent: "#1C1917", previewBg: "#F5F1E9", dark: false, hItalic: true },
  { name: "Bodoni FIF", category: "Headline & Title", layout: "old-money-monogram", hFont: "Bodoni Moda", bFont: "Cinzel", hText: "Bodoni", subText: "FIF · DIDACT", kicker: "MILAN EDITORIAL", accent: "#1C1917", previewBg: "#F5F1E9", dark: false, hItalic: true },
  { name: "Playfair Display SC", category: "Headline & Title", layout: "old-money-monogram", hFont: "Playfair Display", bFont: "Libre Baskerville", hText: "PLAYFAIR", subText: "DISPLAY SC", kicker: "LIBRE BASKERVILLE", accent: "#334155", previewBg: "#F8F6F1", dark: false },
  { name: "Safira March", category: "Headline & Title", layout: "old-money-monogram", hFont: "Cinzel", bFont: "Plus Jakarta Sans", hText: "SAFIRA", subText: "MARCH · ATELIER", kicker: "FINE LUXURY", accent: "#78716C", previewBg: "#F5F1E9", dark: false },
  { name: "The Social Club", category: "Headline & Title", layout: "old-money-script", hFont: "Alex Brush", bFont: "Bodoni Moda", hText: "Social", subText: "THE CLUB", kicker: "MEMBERS EDITION", accent: "#B91C1C", previewBg: "#EDE9E3", dark: false },
  { name: "Holy Spirit Serif", category: "Headline & Title", layout: "old-money-monogram", hFont: "Cinzel", bFont: "Cormorant Garamond", hText: "HOLY", subText: "SPIRIT", kicker: "MONUMENTAL SERIF", accent: "#E2E8F0", previewBg: "#0B0C0E", dark: true },
  { name: "Own Destiny", category: "Headline & Title", layout: "old-money-script", hFont: "Great Vibes", bFont: "Playfair Display", hText: "Own", subText: "Destiny", kicker: "EDITORIAL LOOKBOOK", accent: "#F8FAFC", previewBg: "#0B0C0E", dark: true, bItalic: true },
  { name: "Maison Perandory", category: "Headline & Title", layout: "old-money-monogram", hFont: "DM Serif Display", bFont: "Plus Jakarta Sans", hText: "PERANDORY", subText: "BLOOM SOCIETY", kicker: "PARIS ARCHIVE", accent: "#1E293B", previewBg: "#F6F3EC", dark: false },
  { name: "Quiet Luxury", category: "Headline & Title", layout: "old-money-monogram", hFont: "Lora", bFont: "Manrope", hText: "Quiet Luxury", subText: "TIMELESS FORM", kicker: "NO. 02 · EDITORIAL", accent: "#78716C", previewBg: "#FAF8F4", dark: false, hItalic: true },
  { name: "Slow Living", category: "Headline & Title", layout: "old-money-monogram", hFont: "Instrument Serif", bFont: "Plus Jakarta Sans", hText: "Slow Living", subText: "MINDFUL RITUALS", kicker: "EDITORIAL GUIDE", accent: "#57534E", previewBg: "#F3EFE8", dark: false },
  { name: "Atelier Noir", category: "Headline & Title", layout: "old-money-monogram", hFont: "Bodoni Moda", bFont: "DM Sans", hText: "ATELIER", subText: "NOIR COLLECTION", kicker: "AUTUMN / WINTER", accent: "#F59E0B", previewBg: "#111216", dark: true },
  { name: "Vogue Monolith", category: "Headline & Title", layout: "old-money-monogram", hFont: "Playfair Display", bFont: "Plus Jakarta Sans", hText: "MONOLITH", subText: "FASHION ISSUE", kicker: "VOLUME XIV", accent: "#FF5364", previewBg: "#FAF8F5", dark: false },
  { name: "Sovereign Gold", category: "Headline & Title", layout: "old-money-monogram", hFont: "Cinzel", bFont: "Lora", hText: "SOVEREIGN", subText: "PRIVATE RESERVE", kicker: "EST. 1998", accent: "#D97706", previewBg: "#141210", dark: true },

  // Script & Calligraphy Overlay Headlines
  { name: "Design Success", category: "Headline & Title", layout: "calligraphy-overlay", hFont: "Cormorant Garamond", bFont: "Alex Brush", hText: "DESIGN", subText: "Success", kicker: "CREATIVE DIRECTION", accent: "#15803D", previewBg: "#EEF2ED", dark: false, hItalic: true },
  { name: "Pairing Styles", category: "Headline & Title", layout: "calligraphy-overlay", hFont: "Playfair Display", bFont: "Great Vibes", hText: "PAIRING", subText: "Styles", kicker: "CURATED COMBO", accent: "#0F766E", previewBg: "#EEF2ED", dark: false },
  { name: "Beauty Design", category: "Headline & Title", layout: "calligraphy-overlay", hFont: "Bodoni Moda", bFont: "Sacramento", hText: "BEAUTY", subText: "Design", kicker: "SKINCARE EDITORIAL", accent: "#9D174D", previewBg: "#F6ECEF", dark: false },
  { name: "Stroke Beauty", category: "Headline & Title", layout: "calligraphy-overlay", hFont: "Cinzel", bFont: "Dancing Script", hText: "STROKE", subText: "Beauty", kicker: "SIGNATURE LOOK", accent: "#15803D", previewBg: "#EEF2ED", dark: false },
  { name: "Holiday Retro", category: "Headline & Title", layout: "calligraphy-overlay", hFont: "Fraunces", bFont: "Pacifico", hText: "Holiday", subText: "Retro Style", kicker: "SEASONAL POSTCARD", accent: "#0F766E", previewBg: "#EAF3F1", dark: false, hItalic: true },
  { name: "Mono Design", category: "Headline & Title", layout: "calligraphy-overlay", hFont: "DM Serif Display", bFont: "Caveat", hText: "Mono.", subText: "Design", kicker: "MINIMAL STUDIO", accent: "#047857", previewBg: "#EEF2ED", dark: false, hItalic: true },
  { name: "Beauty Crimson", category: "Headline & Title", layout: "calligraphy-overlay", hFont: "Bodoni Moda", bFont: "Great Vibes", hText: "BEAUTY", subText: "Editorial", kicker: "VELVET EDITION", accent: "#FDE68A", previewBg: "#9F1239", dark: true },
  { name: "Slowly Falling", category: "Headline & Title", layout: "calligraphy-overlay", hFont: "Fraunces", bFont: "Dancing Script", hText: "SLOWLY", subText: "Falling in Love", kicker: "ROMANTIC SERIES", accent: "#FF5722", previewBg: "#111216", dark: true },
  { name: "Golden Hour", category: "Headline & Title", layout: "calligraphy-overlay", hFont: "Cormorant Garamond", bFont: "Alex Brush", hText: "GOLDEN", subText: "Hour Light", kicker: "PHOTO JOURNAL", accent: "#EA580C", previewBg: "#FFF7ED", dark: false },
  { name: "Bloom Florist", category: "Headline & Title", layout: "calligraphy-overlay", hFont: "Playfair Display", bFont: "Sacramento", hText: "BLOOM", subText: "Atelier", kicker: "FRESH BOUQUET", accent: "#BE185D", previewBg: "#FDF2F8", dark: false },
  { name: "Velvet Cafe", category: "Headline & Title", layout: "calligraphy-overlay", hFont: "Libre Baskerville", bFont: "Alex Brush", hText: "ESPRESSO", subText: "Signature", kicker: "ROASTERY HOUSE", accent: "#F59E0B", previewBg: "#181310", dark: true },
  { name: "Wedding Save Date", category: "Headline & Title", layout: "old-money-script", hFont: "Great Vibes", bFont: "Cormorant Garamond", hText: "Save the Date", subText: "26 · 12 · 2026", kicker: "CELEBRATION OF LOVE", accent: "#78716C", previewBg: "#FAF8F4", dark: false },
  { name: "Celestial Glow", category: "Headline & Title", layout: "calligraphy-overlay", hFont: "Cinzel", bFont: "Sacramento", hText: "CELESTIAL", subText: "Glow", kicker: "MOONLIGHT SERIES", accent: "#A78BFA", previewBg: "#12101C", dark: true },
  { name: "Meraki Studio", category: "Headline & Title", layout: "calligraphy-overlay", hFont: "Playfair Display", bFont: "Dancing Script", hText: "MERAKI", subText: "Crafted Soul", kicker: "HANDMADE GOODS", accent: "#C2410C", previewBg: "#FAF4EE", dark: false },

  // Swiss Poster & Campaign Headlines
  { name: "Studio Synonyme 24", category: "Headline & Title", layout: "poster-swiss", hFont: "Unbounded", bFont: "Big Shoulders Display", hText: "STUDIO", subText: "SYNONYME 24", kicker: "CREATIVE PRACTISE", accent: "#11131A", previewBg: "#E8E9EC", dark: false },
  { name: "Studio Archive", category: "Headline & Title", layout: "poster-swiss", hFont: "Archivo Black", bFont: "Anton", hText: "STUDIO", subText: "ARCHIVE", kicker: "ISSUE 08 · 2026", accent: "#11131A", previewBg: "#F3EFE8", dark: false },
  { name: "Region Worldwide", category: "Headline & Title", layout: "poster-swiss", hFont: "Syne", bFont: "Bebas Neue", hText: "REGION", subText: "WORLDWIDE", kicker: "ATHLETIC CLUB · EST 26", accent: "#F8FAFC", previewBg: "#0D0E12", dark: true },
  { name: "Super Promo Flash", category: "Headline & Title", layout: "opposites-mega-stack", hFont: "Archivo Black", bFont: "Oswald", hText: "50% OFF", subText: "SUPER FLASH SALE", kicker: "HANYA HARI INI · LIMITED", accent: "#FF5364", previewBg: "#11131A", dark: true },
  { name: "Grand Opening", category: "Headline & Title", layout: "poster-swiss", hFont: "Unbounded", bFont: "Anton", hText: "GRAND", subText: "OPENING", kicker: "FLAGSHIP STORE JAKARTA", accent: "#FF5722", previewBg: "#FAF8F4", dark: false },
  { name: "New Drop 2026", category: "Headline & Title", layout: "gravity-blue", hFont: "Big Shoulders Display", bFont: "Space Mono", hText: "NEW DROP\nSEASON 04", subText: "LIMITED RUN · 200 PCS", accent: "#2563EB", previewBg: "#090A0E", dark: true },
  { name: "Festival Sound", category: "Headline & Title", layout: "gravity-echo", hFont: "Anton", bFont: "Plus Jakarta Sans", hText: "LIVE FEST", subText: "JAKARTA ARENA · 2026", accent: "#FF5364", previewBg: "#0C0D12", dark: true },
  { name: "Design Summit", category: "Headline & Title", layout: "poster-swiss", hFont: "Syne", bFont: "Oswald", hText: "SUMMIT", subText: "DESIGN 2026", kicker: "KEYNOTE & WORKSHOP", accent: "#2563EB", previewBg: "#F8FAFC", dark: false },
  { name: "Midnight Sale", category: "Headline & Title", layout: "gravity-coral", hFont: "Bebas Neue", bFont: "Space Mono", hText: "MIDNIGHT SALE", subText: "EXTRA VOUCHER 30%", accent: "#FF2E63", previewBg: "#090A0E", dark: true },
  { name: "Payday Deals", category: "Headline & Title", layout: "opposites-mega-stack", hFont: "Anton", bFont: "Plus Jakarta Sans", hText: "PAYDAY", subText: "DEALS UP TO 70%", kicker: "25–31 DESEMBER", accent: "#FF5364", previewBg: "#FFF5F6", dark: false },
  { name: "Product Keynote", category: "Headline & Title", layout: "gravity-paper", hFont: "Unbounded", bFont: "JetBrains Mono", hText: "KEYNOTE\nRELEASE V4", subText: "LIVE STREAMING EVENT", kicker: "SAVE THE DATE", accent: "#FF5364", previewBg: "#0B0D13", dark: true },
  { name: "Workshop Lab", category: "Headline & Title", layout: "poster-swiss", hFont: "Archivo Black", bFont: "Bebas Neue", hText: "CREATIVE", subText: "WORKSHOP", kicker: "HANDS-ON MASTERCLASS", accent: "#7C3AED", previewBg: "#F5F3FF", dark: false },
  { name: "Hiring Notice", category: "Headline & Title", layout: "opposites-pivot-badge", hFont: "Playfair Display", bFont: "Plus Jakarta Sans", hText: "WE ARE", subText: "HIRING NOW", kicker: "JOIN OUR DESIGN TEAM", accent: "#2563EB", previewBg: "#F8FAFC", dark: false },
  { name: "Ramadan Special", category: "Headline & Title", layout: "old-money-script", hFont: "Great Vibes", bFont: "Cinzel", hText: "Ramadan", subText: "COLLECTION", kicker: "EXCLUSIVE HAMPERS", accent: "#D97706", previewBg: "#0F1A17", dark: true },
  { name: "Podcast Episode", category: "Headline & Title", layout: "gravity-coral", hFont: "Big Shoulders Display", bFont: "Space Mono", hText: "NEW EPISODE", subText: "LISTEN ON ALL PLATFORMS", accent: "#FF5364", previewBg: "#0D0E12", dark: true },
  { name: "Special Menu", category: "Headline & Title", layout: "opposites-serif-sans", hFont: "Playfair Display", bFont: "Oswald", hText: "chef's", subText: "SPECIAL", kicker: "SEASONAL TASTING MENU", accent: "#B45309", previewBg: "#FBF7F0", dark: false },

  // =========================================================================
  // 2. LIST & POIN (42 templates — Numbered, Bullets, Checklist, Steps, Two-Col, Tags, Timeline, Swiss Index)
  // =========================================================================
  { name: "3 Pilar Desain", category: "List & Poin", layout: "list-numbered", hFont: "Plus Jakarta Sans", bFont: "DM Sans", hText: "3 Pilar Visual Kuat", subText: "", kicker: "DESIGN GUIDE", items: ["Hierarki headline yang langsung terbaca", "Kontras warna terang & gelap seimbang", "Margin lega agar elemen tidak sesak"], accent: "#FF5364", previewBg: "#FAF8F5", dark: false },
  { name: "Langkah Launching", category: "List & Poin", layout: "list-numbered", hFont: "Syne", bFont: "Plus Jakarta Sans", hText: "Roadmap Launch Produk", subText: "", kicker: "PLAYBOOK 2026", items: ["Validasi konsep bersama 20 audiens awal", "Siapkan visual teaser & halaman pre-order", "Rilis serentak di Instagram & Newsletter"], accent: "#2563EB", previewBg: "#0D1017", dark: true },
  { name: "Tips Foto Produk", category: "List & Poin", layout: "list-numbered", hFont: "Playfair Display", bFont: "Manrope", hText: "Rahasia Foto Katalog", subText: "", kicker: "STUDIO TIPS", items: ["Gunakan cahaya samping lembut dari jendela", "Jaga latar tetap bersih agar produk menonjol", "Koreksi temperatur warna sebelum ekspor"], accent: "#B45309", previewBg: "#F8F5EE", dark: false, hItalic: true },
  { name: "Alur Kerja Tim", category: "List & Poin", layout: "list-numbered", hFont: "Outfit", bFont: "DM Sans", hText: "Sprint Mingguan Kreatif", subText: "", kicker: "WORKFLOW", items: ["Senin: Brief project & moodboard visual", "Rabu: Review layout & koreksi warna", "Jumat: Finalisasi ekspor & jadwal tayang"], accent: "#10B981", previewBg: "#0F1419", dark: true },
  { name: "Fokus Konten IG", category: "List & Poin", layout: "list-numbered", hFont: "Archivo Black", bFont: "Plus Jakarta Sans", hText: "Formula Carousel Viral", subText: "", kicker: "SOCIAL MEDIA", items: ["Slide 1: Hook kuat max 6 kata", "Slide 2–6: Poin ringkas dengan ruang kosong", "Slide akhir: Ajakan simpan & bagikan"], accent: "#FF2E63", previewBg: "#111218", dark: true },
  { name: "Prioritas Brand", category: "List & Poin", layout: "list-numbered", hFont: "Fraunces", bFont: "Plus Jakarta Sans", hText: "Fondasi Identitas Brand", subText: "", kicker: "BRANDING 101", items: ["Suara pesan yang konsisten di tiap kanal", "Palet warna khas mudah dikenali 1 detik", "Tipografi karakter kuat untuk headline"], accent: "#0F766E", previewBg: "#F3FAF8", dark: false },

  { name: "Keunggulan Layanan", category: "List & Poin", layout: "list-bullets", hFont: "Plus Jakarta Sans", bFont: "DM Sans", hText: "Kenapa Pilih Studio Kami", subText: "", items: ["Revisi cepat dengan komunikasi transparan", "File master rapi siap cetak & digital", "Tim kreatif berpengalaman lintas industri"], accent: "#FF5364", previewBg: "#FFFFFF", dark: false },
  { name: "Menu Kopi Favorit", category: "List & Poin", layout: "list-bullets", hFont: "Playfair Display", bFont: "Lora", hText: "Signature Pour Over", subText: "", items: ["Gayo Honey — aroma karamel & jeruk manis", "Kintamani Natural — rasa beri segar lembut", "Toraja Sapan — cokelat hitam & rempah"], accent: "#92400E", previewBg: "#FAF6F0", dark: false, hItalic: true },
  { name: "Benefit Member VIP", category: "List & Poin", layout: "list-bullets", hFont: "Syne", bFont: "Manrope", hText: "Akses Member Eksklusif", subText: "", items: ["Diskon 25% untuk seluruh koleksi rilis baru", "Undangan private preview setiap musim", "Bebas ongkir prioritas ke seluruh Indonesia"], accent: "#F59E0B", previewBg: "#101218", dark: true },
  { name: "Skincare Routine", category: "List & Poin", layout: "list-bullets", hFont: "Cormorant Garamond", bFont: "Plus Jakarta Sans", hText: "Ritual Pagi Minimalis", subText: "", items: ["Gentle cleanser pH seimbang tanpa sulfat", "Serum vitamin C untuk kilau sehat alami", "Tabir surya SPF 50 ringan tanpa whitecast"], accent: "#BE185D", previewBg: "#FDF2F8", dark: false },
  { name: "Highlight Event", category: "List & Poin", layout: "list-bullets", hFont: "Unbounded", bFont: "DM Sans", hText: "Yang Akan Kamu Dapat", subText: "", items: ["Sesi praktik langsung bersama praktisi", "Template kerja eksklusif siap pakai", "Sertifikat digital & jejaring komunitas"], accent: "#2563EB", previewBg: "#0B0E17", dark: true },
  { name: "Poin Presentasi", category: "List & Poin", layout: "list-bullets", hFont: "DM Serif Display", bFont: "Plus Jakarta Sans", hText: "Ringkasan Kuartal III", subText: "", items: ["Pertumbuhan pelanggan aktif naik 42%", "Retensi pengguna premium mencapai 89%", "Peluncuran 3 fitur otomasi baru tepat waktu"], accent: "#059669", previewBg: "#F4FAF7", dark: false },

  { name: "Checklist Siap Tayang", category: "List & Poin", layout: "list-checklist", hFont: "Plus Jakarta Sans", bFont: "DM Sans", hText: "Checklist Sebelum Post", subText: "PASTIKAN SEMUA LENGKAP", items: ["Rasio 4:5 (1080×1350) aman di feed", "Teks utama bebas dari area potong margin", "Metadata EXIF sudah dibersihkan total"], accent: "#10B981", previewBg: "#F8FAFC", dark: false },
  { name: "Paket Pro Inklusi", category: "List & Poin", layout: "list-checklist", hFont: "Outfit", bFont: "Plus Jakarta Sans", hText: "Termasuk di Paket Pro", subText: "SEMUA FITUR TERBUKA", items: ["Ekspor PNG & JPG 2x tanpa watermark", "160+ kombinasi tipografi bebas lisensi", "Retouch foto lengkap + curve real-time"], accent: "#FF5364", previewBg: "#0E1016", dark: true },
  { name: "Syarat Pendaftaran", category: "List & Poin", layout: "list-checklist", hFont: "Syne", bFont: "DM Sans", hText: "Persiapan Workshop", subText: "WAJIB DIBAWA PESERTA", items: ["Laptop dengan browser versi terbaru", "3 foto mentah untuk sesi praktik retouch", "Ide kampanye singkat maksimal 1 paragraf"], accent: "#2563EB", previewBg: "#EFF6FF", dark: false },
  { name: "Kualitas Produk", category: "List & Poin", layout: "list-checklist", hFont: "Fraunces", bFont: "Manrope", hText: "Standar Bahan Alami", subText: "BERSERTIFIKAT & AMAN", items: ["100% katun organik ramah kulit sensitif", "Pewarna alami bebas residu bahan kimia", "Jahitan ganda tahan pakai bertahun-tahun"], accent: "#15803D", previewBg: "#F0FDF4", dark: false },
  { name: "Audit Landing Page", category: "List & Poin", layout: "list-checklist", hFont: "Archivo Black", bFont: "DM Sans", hText: "Audit Konversi Web", subText: "PERIKSA 3 HAL INI", items: ["Headline jelas di layar pertama (above fold)", "Tombol CTA kontras & mudah dijangkau", "Testimoni nyata tampil sebelum form daftar"], accent: "#7C3AED", previewBg: "#11121A", dark: true },

  { name: "Alur Pemesanan", category: "List & Poin", layout: "list-steps", hFont: "Plus Jakarta Sans", bFont: "DM Sans", hText: "Cara Order Mudah", subText: "", kicker: "3 LANGKAH CEPAT", items: ["Pilih katalog & tentukan ukuran", "Konfirmasi alamat & pembayaran instan", "Pesanan dikirim dengan pelacakan live"], accent: "#FF5364", previewBg: "#FAF8F5", dark: false },
  { name: "Proses Desain Logo", category: "List & Poin", layout: "list-steps", hFont: "Syne", bFont: "Plus Jakarta Sans", hText: "Proses Kreatif Studio", subText: "", kicker: "DESIGN PROCESS", items: ["Discovery & riset karakter kompetitor", "Eksplorasi sketsa dan sistem tipografi", "Penyerahan brand guideline lengkap"], accent: "#2563EB", previewBg: "#0C0E14", dark: true },
  { name: "Onboarding Klien", category: "List & Poin", layout: "list-steps", hFont: "Outfit", bFont: "Manrope", hText: "Mulai Kolaborasi", subText: "", kicker: "ONBOARDING", items: ["Isi formulir brief dalam 5 menit", "Kick-off call menyepakati timeline", "Terima draf pertama dalam 48 jam kerja"], accent: "#0F766E", previewBg: "#F0FDFA", dark: false },
  { name: "Alur Retouch Foto", category: "List & Poin", layout: "list-steps", hFont: "Unbounded", bFont: "DM Sans", hText: "Retouch Cepat 3 Tahap", subText: "", kicker: "PHOTO WORKFLOW", items: ["Atur exposure, kontras & temperatur", "Haluskan tone dengan kurva RGB", "Hapus metadata lalu ekspor resolusi penuh"], accent: "#F97316", previewBg: "#111216", dark: true },
  { name: "Tahapan Belajar", category: "List & Poin", layout: "list-steps", hFont: "Playfair Display", bFont: "Plus Jakarta Sans", hText: "Kuasai Layouting", subText: "", kicker: "MINI COURSE", items: ["Pahami grid 8pt dan proporsi margin", "Padukan 2 font kontras secara harmonis", "Latihan membuat 10 poster dalam 7 hari"], accent: "#4338CA", previewBg: "#EEF2FF", dark: false },

  { name: "Do vs Don't Layout", category: "List & Poin", layout: "list-two-col", hFont: "Plus Jakarta Sans", bFont: "DM Sans", hText: "Do & Don't Tipografi", subText: "HINDARI", kicker: "LAKUKAN", items: ["Batasi maksimal 2 jenis font", "Jaga kontras teks & latar tinggi", "Memakai 5 font dalam satu frame", "Menumpuk teks di area terlalu ramai"], accent: "#10B981", previewBg: "#FFFFFF", dark: false },
  { name: "Free vs Pro Plan", category: "List & Poin", layout: "list-two-col", hFont: "Syne", bFont: "Plus Jakarta Sans", hText: "Perbandingan Paket", subText: "STARTER", kicker: "PRO STUDIO", items: ["Ekspor 4K + semua preset AI", "Brand kit & font kustom tak terbatas", "Ekspor standar HD 1080p", "Maksimal 5 project tersimpan"], accent: "#FF5364", previewBg: "#0E1016", dark: true },
  { name: "Before vs After", category: "List & Poin", layout: "list-two-col", hFont: "Outfit", bFont: "Manrope", hText: "Dampak Rebranding", subText: "SEBELUM", kicker: "SESUDAH", items: ["Identitas seragam di semua kanal", "CTR iklan naik 2.4x dalam 30 hari", "Visual berubah-ubah tiap kampanye", "Audiens sulit mengingat nama brand"], accent: "#2563EB", previewBg: "#F8FAFC", dark: false },
  { name: "Organic vs Paid", category: "List & Poin", layout: "list-two-col", hFont: "Archivo Black", bFont: "DM Sans", hText: "Strategi Distribusi", subText: "PAID ADS", kicker: "ORGANIK", items: ["Bangun kepercayaan jangka panjang", "Biaya akuisisi makin hemat", "Jangkauan cepat untuk promo terbatas", "Targeting demografi super spesifik"], accent: "#7C3AED", previewBg: "#12131B", dark: true },
  { name: "Pagi vs Malam", category: "List & Poin", layout: "list-two-col", hFont: "Playfair Display", bFont: "Plus Jakarta Sans", hText: "Jadwal Produktif", subText: "SORE / MALAM", kicker: "PAGI HARI", items: ["Deep work tanpa notifikasi", "Kerjakan project prioritas utama", "Review tim & balas pesan klien", "Rencanakan target hari esok"], accent: "#D97706", previewBg: "#FFFBEB", dark: false },

  { name: "4 Pilar Kampanye", category: "List & Poin", layout: "list-tags", hFont: "Unbounded", bFont: "Plus Jakarta Sans", hText: "4 Pilar Kampanye", subText: "KERANGKA KREATIF 2026", items: ["01 · STORYTELLING", "02 · VISUAL GRID", "03 · KOMUNITAS", "04 · KONVERSI"], accent: "#FF5364", previewBg: "#0D0F15", dark: true },
  { name: "Layanan Agensi", category: "List & Poin", layout: "list-tags", hFont: "Syne", bFont: "DM Sans", hText: "Layanan Kami", subText: "FULL-STACK CREATIVE", items: ["BRAND IDENTITY", "SOCIAL MEDIA", "PHOTO RETOUCH", "WEB DESIGN"], accent: "#2563EB", previewBg: "#F8FAFC", dark: false },
  { name: "Kategori Produk", category: "List & Poin", layout: "list-tags", hFont: "Playfair Display", bFont: "Manrope", hText: "Koleksi Musim Ini", subText: "PILIHAN KURASI", items: ["OUTERWEAR", "ESSENTIALS", "FOOTWEAR", "AKSESORI"], accent: "#1E293B", previewBg: "#F6F3EC", dark: false },
  { name: "Fitur Unggulan", category: "List & Poin", layout: "list-tags", hFont: "Outfit", bFont: "Space Mono", hText: "Keunggulan Utama", subText: "SERBA CEPAT & RAPI", items: ["MULTI SELECT", "AUTO LAYOUT", "CLEAN EXIF", "HD EXPORT"], accent: "#10B981", previewBg: "#0B0E14", dark: true },
  { name: "Nilai Perusahaan", category: "List & Poin", layout: "list-tags", hFont: "Fraunces", bFont: "Plus Jakarta Sans", hText: "Budaya Kerja", subText: "PRINSIP INTI TIM", items: ["KEJUJURAN", "PRESISI", "EMPATI", "KECEPATAN"], accent: "#EA580C", previewBg: "#FFF7ED", dark: false },

  { name: "Rundown Acara", category: "List & Poin", layout: "list-timeline", hFont: "Plus Jakarta Sans", bFont: "DM Sans", hText: "Jadwal Acara Hari Ini", subText: "", items: ["09:00 · Registrasi & Morning Coffee", "10:30 · Keynote: Masa Depan Visual", "13:30 · Live Demo & Sesi Tanya Jawab"], accent: "#FF5364", previewBg: "#FFFFFF", dark: false },
  { name: "Milestone Brand", category: "List & Poin", layout: "list-timeline", hFont: "Syne", bFont: "Plus Jakarta Sans", hText: "Perjalanan Kami", subText: "", items: ["2024 · Studio berdiri dengan 4 kreator", "2025 · 120+ kampanye brand nasional", "2026 · Meluncurkan platform desain internal"], accent: "#2563EB", previewBg: "#0C0F18", dark: true },
  { name: "Timeline Project", category: "List & Poin", layout: "list-timeline", hFont: "Outfit", bFont: "Manrope", hText: "Linimasa Produksi", subText: "", items: ["Minggu 1 · Riset audiens & arah seni", "Minggu 2 · Desain sistem & aset utama", "Minggu 3 · Uji coba & peluncuran penuh"], accent: "#0F766E", previewBg: "#F2FAF8", dark: false },
  { name: "Agenda Webinar", category: "List & Poin", layout: "list-timeline", hFont: "DM Serif Display", bFont: "Plus Jakarta Sans", hText: "Agenda Sesi Live", subText: "", items: ["19:00 · Pembukaan & Studi Kasus", "19:30 · Bedah Layout & Tipografi", "20:15 · Review Karya Peserta Langsung"], accent: "#F59E0B", previewBg: "#121318", dark: true },
  { name: "Jadwal Rilis", category: "List & Poin", layout: "list-timeline", hFont: "Archivo Black", bFont: "DM Sans", hText: "Drop Schedule Q4", subText: "", items: ["10 Nov · Teaser & Early Access VIP", "15 Nov · Rilis Online Jam 12:00 WIB", "20 Nov · Pop-up Store Jakarta Selatan"], accent: "#DC2626", previewBg: "#FAF8F5", dark: false },

  { name: "Daftar Isi Majalah", category: "List & Poin", layout: "list-swiss-index", hFont: "Unbounded", bFont: "Plus Jakarta Sans", hText: "DAFTAR ISI", subText: "", kicker: "EDISI 08", items: ["ARAH VISUAL 2026", "WAWANCARA KREATOR", "ARSIP TIPOGRAFI"], accent: "#FF5364", previewBg: "#F6F5F1", dark: false },
  { name: "Agenda Meeting", category: "List & Poin", layout: "list-swiss-index", hFont: "Archivo Black", bFont: "DM Sans", hText: "AGENDA RAPAT", subText: "", kicker: "Q4 SYNC", items: ["EVALUASI KAMPANYE", "ANGGARAN PRODUKSI", "RENCANA LAUNCH"], accent: "#2563EB", previewBg: "#0D0F16", dark: true },
  { name: "Menu Layanan", category: "List & Poin", layout: "list-swiss-index", hFont: "Syne", bFont: "Manrope", hText: "KATALOG JASA", subText: "", kicker: "RATE CARD", items: ["BRANDING & LOGO", "KONTEN SOSIAL MEDIA", "PRODUKSI FOTO PRODUK"], accent: "#0F172A", previewBg: "#EEF0F4", dark: false },
  { name: "Indeks Portofolio", category: "List & Poin", layout: "list-swiss-index", hFont: "Oswald", bFont: "Plus Jakarta Sans", hText: "SELECTED WORKS", subText: "", kicker: "2024—2026", items: ["ASLISPACE PLATFORM", "KOPI NUSANTARA", "ATELIER JAKARTA"], accent: "#10B981", previewBg: "#0B0D12", dark: true },
  { name: "Modul Kursus", category: "List & Poin", layout: "list-swiss-index", hFont: "DM Sans", bFont: "Plus Jakarta Sans", hText: "SILABUS KELAS", subText: "", kicker: "3 MODUL", items: ["DASAR GRID & RUANG", "HIRARKI TIPOGRAFI", "SISTEM WARNA MODERN"], accent: "#7C3AED", previewBg: "#F5F3FF", dark: false },

  // =========================================================================
  // 3. BODY & PARAGRAF (42 templates — Editorial Lead, Accent Bar, Callout, Two-Col, Stat Story, Bio, Manifesto, Quote)
  // =========================================================================
  { name: "Lead Editorial Bersih", category: "Body & Paragraf", layout: "body-lead", hFont: "Playfair Display", bFont: "Plus Jakarta Sans", hText: "Mengapa Ruang Kosong Itu Penting", subText: "ASLISPACE JOURNAL · 3 MIN READ", kicker: "CATATAN DESAIN", bodyText: "Desain yang terasa mahal bukan soal seberapa banyak elemen di dalam kanvas, melainkan keberanian memberi jarak agar pesan utama bernapas lega.", accent: "#FF5364", previewBg: "#FAF8F4", dark: false },
  { name: "Pengantar Produk", category: "Body & Paragraf", layout: "body-lead", hFont: "Syne", bFont: "DM Sans", hText: "Dirancang Untuk Alur Cepat", subText: "PRODUCT BRIEF · V2.4", kicker: "OVERVIEW", bodyText: "Setiap tombol, jarak antar panel, dan pintasan papan ketik disusun ulang agar tim kreatif bisa menyelesaikan layout kampanye dalam hitungan menit.", accent: "#2563EB", previewBg: "#0D1017", dark: true },
  { name: "Cerita Brand Kopi", category: "Body & Paragraf", layout: "body-lead", hFont: "Fraunces", bFont: "Lora", hText: "Dari Lereng Gayo ke Cangkir Anda", subText: "SINGLE ORIGIN · PANEN 2026", kicker: "OUR STORY", bodyText: "Kami bermitra langsung dengan petani lokal untuk menjaga kualitas petik merah, proses pasca panen presisi, dan profil sangrai yang bersih.", accent: "#92400E", previewBg: "#FAF6EE", dark: false, hItalic: true },
  { name: "Deskripsi Koleksi", category: "Body & Paragraf", layout: "body-lead", hFont: "Cormorant Garamond", bFont: "Manrope", hText: "Siluet Tenang Sepanjang Hari", subText: "CAPSULE EDITION · LIMITED", kicker: "LOOKBOOK NOTE", bodyText: "Menggabungkan potongan longgar berbahan linen bernapas dengan palet warna bumi yang mudah dipadukan dari pagi hingga malam.", accent: "#57534E", previewBg: "#F5F2EC", dark: false },
  { name: "Brief Kampanye Dark", category: "Body & Paragraf", layout: "body-lead", hFont: "Outfit", bFont: "Plus Jakarta Sans", hText: "Fokus Pada Satu Pesan Inti", subText: "CREATIVE DIRECTION · 2026", kicker: "CAMPAIGN BRIEF", bodyText: "Audiens hanya butuh kurang dari dua detik untuk memutuskan berhenti scroll. Pastikan judul tegas dan paragraf pendukung langsung ke inti manfaat.", accent: "#10B981", previewBg: "#0B0E14", dark: true },
  { name: "Catatan Founder", category: "Body & Paragraf", layout: "body-lead", hFont: "DM Serif Display", bFont: "DM Sans", hText: "Membangun Produk yang Konsisten", subText: "FOUNDER LETTER · DES 2026", kicker: "EDITORIAL", bodyText: "Kualitas selalu terlihat pada detail kecil: garis sejajar, warna konsisten di mode terang maupun gelap, serta kenyamanan saat dipakai setiap hari.", accent: "#4338CA", previewBg: "#F5F7FF", dark: false },

  { name: "Catatan Samping Coral", category: "Body & Paragraf", layout: "body-accent-bar", hFont: "Plus Jakarta Sans", bFont: "DM Sans", hText: "Tips Cepat Konsistensi Feed", subText: "", kicker: "CATATAN PRAKTIS", bodyText: "Gunakan ukuran rasio 4:5 (1080×1350) secara konsisten agar tampilan profil Instagram terlihat penuh, rapi, dan memiliki ritme visual yang menyatu.", accent: "#FF5364", previewBg: "#FFFFFF", dark: false },
  { name: "Highlight Riset", category: "Body & Paragraf", layout: "body-accent-bar", hFont: "Syne", bFont: "Plus Jakarta Sans", hText: "Temuan Utama Pengguna", subText: "", kicker: "UX INSIGHT · 04", bodyText: "Sebanyak 78% kreator memilih panel properti yang solid tanpa efek buram karena angka dan teks terasa jauh lebih jelas dibaca di layar terang.", accent: "#2563EB", previewBg: "#0E1118", dark: true },
  { name: "Ringkasan Buku", category: "Body & Paragraf", layout: "body-accent-bar", hFont: "Playfair Display", bFont: "Lora", hText: "Inti dari Minimalisme Visual", subText: "", kicker: "BOOK NOTE", bodyText: "Kurangi dekorasi yang tidak membantu pemahaman pembaca. Ketika struktur grid sudah kuat, tipografi sederhana pun mampu tampil sangat berkelas.", accent: "#0F766E", previewBg: "#F3FAF8", dark: false, hItalic: true },
  { name: "Pengumuman Penting", category: "Body & Paragraf", layout: "body-accent-bar", hFont: "Outfit", bFont: "Manrope", hText: "Pembaruan Jadwal Operasional", subText: "", kicker: "INFO LAYANAN", bodyText: "Selama libur akhir tahun, pemesanan tetap dibuka 24 jam melalui website dan pengiriman ekspres akan mulai diproses kembali pada 2 Januari.", accent: "#F59E0B", previewBg: "#121318", dark: true },
  { name: "Catatan Fotografer", category: "Body & Paragraf", layout: "body-accent-bar", hFont: "Libre Baskerville", bFont: "DM Sans", hText: "Mengatur Mood Warna Foto", subText: "", kicker: "COLOR GRADING", bodyText: "Mulailah dari exposure dan kontras dasar terlebih dahulu, baru sentuh temperatur dan kurva agar warna kulit tetap natural tanpa berlebihan.", accent: "#EA580C", previewBg: "#FFF7ED", dark: false },
  { name: "Pesan Komunitas", category: "Body & Paragraf", layout: "body-accent-bar", hFont: "Fraunces", bFont: "Plus Jakarta Sans", hText: "Terima Kasih Atas Dukungannya", subText: "", kicker: "COMMUNITY NOTE", bodyText: "Setiap masukan dari pengguna membantu kami menyempurnakan fitur demi fitur agar pengalaman berkarya menjadi semakin ringan dan menyenangkan.", accent: "#BE185D", previewBg: "#FDF2F8", dark: false },

  { name: "Kartu Callout Promo", category: "Body & Paragraf", layout: "body-callout", hFont: "Plus Jakarta Sans", bFont: "DM Sans", hText: "Penawaran Khusus Bulan Ini", subText: "", kicker: "PROMO RESMI", bodyText: "Dapatkan sesi konsultasi arah visual gratis untuk setiap pemesanan paket kampanye kuartal pertama sebelum tanggal 30 bulan ini.", accent: "#FF5364", previewBg: "#F1F5F9", dark: false },
  { name: "Kartu FAQ Jawaban", category: "Body & Paragraf", layout: "body-callout", hFont: "Outfit", bFont: "Plus Jakarta Sans", hText: "Apakah File Bisa Diedit Ulang?", subText: "", kicker: "FAQ · 01", bodyText: "Ya, seluruh teks, warna, bentuk, hingga susunan layer tetap bisa diubah kapan saja langsung di kanvas tanpa kehilangan ketajaman grafis.", accent: "#2563EB", previewBg: "#0B0D14", dark: true },
  { name: "Kotak Pro Tip", category: "Body & Paragraf", layout: "body-callout", hFont: "Syne", bFont: "DM Sans", hText: "Gunakan Shift + Drag di Kanvas", subText: "", kicker: "PRO TIP", bodyText: "Tarik kotak seleksi di area kosong untuk memilih banyak elemen sekaligus, lalu tekan Ctrl+G untuk mengelompokkan dan menggeser bersama.", accent: "#10B981", previewBg: "#ECFDF5", dark: false },
  { name: "Kartu Testimoni", category: "Body & Paragraf", layout: "body-callout", hFont: "Playfair Display", bFont: "Plus Jakarta Sans", hText: "“Kerja tim kami jauh lebih cepat.”", subText: "", kicker: "REVIEW KLIEN ★ 5.0", bodyText: "Sejak berpindah ke satu alur desain terpadu, produksi materi kampanye mingguan kami selesai dua kali lebih cepat dengan hasil super konsisten.", accent: "#F59E0B", previewBg: "#0E1016", dark: true },
  { name: "Kartu Privasi Foto", category: "Body & Paragraf", layout: "body-callout", hFont: "DM Sans", bFont: "Plus Jakarta Sans", hText: "Jaga Privasi Sebelum Berbagi", subText: "", kicker: "PRIVACY CHECK", bodyText: "Foto langsung dari kamera menyimpan koordinat GPS dan info perangkat. Gunakan fitur Hapus Metadata agar gambar bersih sebelum diunggah ke publik.", accent: "#7C3AED", previewBg: "#F5F3FF", dark: false },

  { name: "Kolom Majalah Klasik", category: "Body & Paragraf", layout: "body-two-col", hFont: "Playfair Display", bFont: "Lora", hText: "Arsitektur & Cahaya Alami", subText: "", bodyText: "Cahaya pagi yang masuk melalui celah kisi kayu menciptakan bayangan lembut yang berubah setiap jam.|Proporsi ruang yang tenang menghadirkan rasa hangat tanpa memerlukan ornamen yang berlebihan.", accent: "#1E293B", previewBg: "#F8F6F1", dark: false },
  { name: "Dua Kolom Laporan", category: "Body & Paragraf", layout: "body-two-col", hFont: "Plus Jakarta Sans", bFont: "DM Sans", hText: "Ringkasan Kinerja Tahunan", subText: "", bodyText: "Sepanjang tahun ini fokus utama kami adalah mempercepat performa antarmuka serta menyederhanakan alur ekspor.|Hasilnya, kepuasan tim desain meningkat drastis dan waktu pengerjaan project turun hingga 40%.", accent: "#2563EB", previewBg: "#FFFFFF", dark: false },
  { name: "Editorial Gelap 2 Kolom", category: "Body & Paragraf", layout: "body-two-col", hFont: "Syne", bFont: "Manrope", hText: "Estetika Visual Modern", subText: "", bodyText: "Kontras yang terukur antara headline tebal dan paragraf ringan membuat mata pembaca mengalir tanpa lelah.|Struktur dua kolom sangat efektif untuk cerita editorial di slide presentasi maupun poster.", accent: "#FF5364", previewBg: "#0D0F16", dark: true },
  { name: "Sinopsis Pameran", category: "Body & Paragraf", layout: "body-two-col", hFont: "Cormorant Garamond", bFont: "Plus Jakarta Sans", hText: "Pameran Fotografi Kota", subText: "", bodyText: "Menampilkan 48 karya dokumenter yang merekam keseharian ruang publik di lima kota besar Nusantara.|Dibuka untuk umum setiap hari pukul 10.00 hingga 20.00 WIB dengan registrasi gratis.", accent: "#B45309", previewBg: "#FAF7F2", dark: false, hItalic: true },

  { name: "Statistik Pertumbuhan", category: "Body & Paragraf", layout: "body-stat-story", hFont: "Unbounded", bFont: "Plus Jakarta Sans", hText: "94%", subText: "", kicker: "TINGKAT KEPUASAN KLIEN", bodyText: "Sembilan dari sepuluh tim kreatif melaporkan peningkatan kecepatan produksi konten setelah menerapkan template tipografi yang terstandar.", accent: "#FF5364", previewBg: "#0D0F16", dark: true },
  { name: "Metrik Konversi", category: "Body & Paragraf", layout: "body-stat-story", hFont: "Archivo Black", bFont: "DM Sans", hText: "3.2x", subText: "", kicker: "KENAIKAN ENGAGEMENT", bodyText: "Carousel dengan struktur headline tegas, poin bernomor, dan paragraf pendek meraih simpanan tiga kali lebih tinggi dibanding teks padat.", accent: "#2563EB", previewBg: "#F8FAFC", dark: false },
  { name: "Angka Komunitas", category: "Body & Paragraf", layout: "body-stat-story", hFont: "Syne", bFont: "Manrope", hText: "12K+", subText: "", kicker: "KREATOR AKTIF BULANAN", bodyText: "Bergabung bersama ribuan desainer, fotografer, dan pemilik brand yang membangun materi kampanye berkualitas setiap harinya.", accent: "#10B981", previewBg: "#0B1115", dark: true },
  { name: "Skor Kualitas", category: "Body & Paragraf", layout: "body-stat-story", hFont: "Playfair Display", bFont: "Plus Jakarta Sans", hText: "4.9★", subText: "", kicker: "RATING ULASAN PRODUK", bodyText: "Dipercaya karena detail pengerjaan yang rapi, bahan tahan lama, dan layanan purna jual yang selalu siap membantu.", accent: "#D97706", previewBg: "#FFFBEB", dark: false },
  { name: "Efisiensi Waktu", category: "Body & Paragraf", layout: "body-stat-story", hFont: "Outfit", bFont: "DM Sans", hText: "60%", subText: "", kicker: "LEBIH HEMAT WAKTU", bodyText: "Dengan preset retouch dan pasangan font siap pakai, proses dari draf awal hingga file siap unggah kini jauh lebih ringkas.", accent: "#7C3AED", previewBg: "#F5F3FF", dark: false },

  { name: "Profil Pembicara", category: "Body & Paragraf", layout: "body-bio", hFont: "Playfair Display", bFont: "Plus Jakarta Sans", hText: "Nadia Prameswari", subText: "@NADIAPRAMESWARI · JAKARTA", kicker: "CREATIVE DIRECTOR", bodyText: "Memimpin arah visual untuk berbagai brand gaya hidup selama 10 tahun. Fokus pada sistem editorial modern dan fotografi cerita.", accent: "#FF5364", previewBg: "#FAF8F4", dark: false },
  { name: "Bio Fotografer Dark", category: "Body & Paragraf", layout: "body-bio", hFont: "Syne", bFont: "DM Sans", hText: "Raka Mahendra", subText: "RAKAMAHENDRA.STUDIO", kicker: "VISUAL PHOTOGRAPHER", bodyText: "Spesialis potret editorial dan arsitektur kontemporer. Karyanya banyak mengeksplorasi permainan cahaya alami dan warna tegas.", accent: "#38BDF8", previewBg: "#0C0F16", dark: true },
  { name: "Profil Brand Studio", category: "Body & Paragraf", layout: "body-bio", hFont: "Cormorant Garamond", bFont: "Manrope", hText: "Atelier Nusantara", subText: "EST. 2021 · BANDUNG", kicker: "DESIGN HOUSE", bodyText: "Studio desain independen yang merancang identitas visual, kemasan produk, dan publikasi cetak dengan sentuhan kontemporer.", accent: "#0F766E", previewBg: "#F2FAF8", dark: false, hItalic: true },
  { name: "Intro Penulis", category: "Body & Paragraf", layout: "body-bio", hFont: "Fraunces", bFont: "Plus Jakarta Sans", hText: "Dimas Pratama", subText: "NEWSLETTER · MINGGUAN", kicker: "PRODUCT DESIGNER", bodyText: "Menulis catatan mingguan seputar tipografi antarmuka, tata letak responsif, dan kebiasaan kerja tim produk yang sehat.", accent: "#4338CA", previewBg: "#F5F7FF", dark: false },

  { name: "Manifesto Tenang", category: "Body & Paragraf", layout: "body-manifesto", hFont: "Playfair Display", bFont: "Lora", hText: "Karya yang Bertahan Lama", subText: "STUDIO MANIFESTO · 01", kicker: "FILOSOFI", bodyText: "Kami percaya desain terbaik tidak berteriak untuk mencuri perhatian. Ia hadir dengan proporsi jujur, ruang lapang, dan pesan yang langsung menyentuh hati.", accent: "#1E293B", previewBg: "#F7F5EF", dark: false, hItalic: true },
  { name: "Manifesto Gelap", category: "Body & Paragraf", layout: "body-manifesto", hFont: "Syne", bFont: "Plus Jakarta Sans", hText: "Kurangi Bising, Tajamkan Pesan", subText: "ASLISPACE DESIGN SYSTEM", kicker: "PRINSIP KAMI", bodyText: "Setiap piksel punya alasan untuk ada. Ketika semua elemen yang tak perlu disingkirkan, yang tersisa hanyalah kejelasan dan karakter.", accent: "#FF5364", previewBg: "#0D0E14", dark: true },
  { name: "Caption Puitis", category: "Body & Paragraf", layout: "body-manifesto", hFont: "Cormorant Garamond", bFont: "Manrope", hText: "Ritme Cahaya & Ruang", subText: "PHOTO ESSAY · VOL. 04", kicker: "JOURNAL", bodyText: "Di antara langkah yang terburu-buru, selalu ada satu bingkai sunyi yang layak direkam dan dikenang lebih lama.", accent: "#B45309", previewBg: "#FAF6EE", dark: false },
  { name: "Pernyataan Misi", category: "Body & Paragraf", layout: "body-manifesto", hFont: "DM Serif Display", bFont: "DM Sans", hText: "Memberdayakan Kreator Lokal", subText: "IMPACT REPORT 2026", kicker: "MISI KAMI", bodyText: "Menghadirkan alat desain profesional yang ringan, intuitif, dan siap dipakai siapa saja untuk mengubah gagasan menjadi karya nyata.", accent: "#2563EB", previewBg: "#F8FAFC", dark: false },

  // Editorial Quotes in Body & Paragraf
  { name: "Simplicity Quote", category: "Body & Paragraf", layout: "editorial-quote", hFont: "Playfair Display", bFont: "Plus Jakarta Sans", hText: "Simplicity is the ultimate sophistication.", subText: "DESIGN PRINCIPLE", accent: "#FF5364", previewBg: "#FAF8F4", dark: false, hItalic: true },
  { name: "Form Follows Clarity", category: "Body & Paragraf", layout: "editorial-quote", hFont: "Cormorant Garamond", bFont: "DM Sans", hText: "Good design is as little design as possible.", subText: "DIETER RAMS · ARCHIVE", accent: "#0F172A", previewBg: "#F5F4F0", dark: false },
  { name: "Dark Reflection", category: "Body & Paragraf", layout: "editorial-quote", hFont: "Instrument Serif", bFont: "Space Mono", hText: "Less noise, sharper signal, deeper craft.", subText: "CREATIVE NOTE · 01", accent: "#FF5364", previewBg: "#0E1015", dark: true, hItalic: true },
  { name: "Typography Voice", category: "Body & Paragraf", layout: "editorial-quote", hFont: "Bodoni Moda", bFont: "Plus Jakarta Sans", hText: "Typography is what language looks like.", subText: "ELLEN LUPTON", accent: "#1E293B", previewBg: "#FAF8F4", dark: false, hItalic: true },
  { name: "Craft Matters", category: "Body & Paragraf", layout: "editorial-quote", hFont: "DM Serif Display", bFont: "Plus Jakarta Sans", hText: "Details are not details. They make the design.", subText: "CHARLES EAMES", accent: "#FF5364", previewBg: "#FFF8F8", dark: false },
  { name: "Space To Breathe", category: "Body & Paragraf", layout: "editorial-quote", hFont: "Cormorant Garamond", bFont: "Manrope", hText: "Whitespace is like air: it is necessary for design to breathe.", subText: "LAYOUT THEORY", accent: "#0F172A", previewBg: "#F5F7FA", dark: false, hItalic: true },
  { name: "Vision Note", category: "Body & Paragraf", layout: "editorial-quote", hFont: "Fraunces", bFont: "Space Mono", hText: "Build with taste, ship with discipline.", subText: "FOUNDER NOTE", accent: "#10B981", previewBg: "#0D1117", dark: true },
  { name: "Silent Luxury", category: "Body & Paragraf", layout: "editorial-quote", hFont: "Cormorant Garamond", bFont: "Plus Jakarta Sans", hText: "True quality speaks softly and leaves a mark.", subText: "HERITAGE NOTE", accent: "#F59E0B", previewBg: "#12110F", dark: true, hItalic: true },
];

export const TYPOGRAPHY_PAIRINGS: TypographyPairingTemplate[] = RAW_SPECS.map((spec, idx) =>
  buildSpecTemplate(idx, spec)
);

/**
 * Converts a TypographyPairingTemplate into positioned, editable GraphicNodes
 * centered nicely on the active artboard, preserving exact template colors 1:1.
 */
export function buildPairingNodes(tpl: TypographyPairingTemplate, artboard: Artboard): GraphicNode[] {
  const groupId = uid("grp");
  const scale = Math.min(1.22, Math.max(0.75, (artboard.width * 0.78) / tpl.boxWidth));
  const totalW = tpl.boxWidth * scale;
  const totalH = tpl.boxHeight * scale;
  const startX = Math.round((artboard.width - totalW) / 2);
  const startY = Math.round((artboard.height - totalH) / 2);

  return tpl.layers.map((layer, index) => {
    const exactColor = layer.color;
    const exactOutline = layer.textOutlineColor;

    if (layer.kind === "rect") {
      return {
        id: uid("nd"),
        artboardId: artboard.id,
        groupId,
        type: "rect",
        name: `${tpl.name} · ${layer.name}`,
        x: Math.round(startX + layer.dx * scale),
        y: Math.round(startY + layer.dy * scale),
        width: Math.max(1, Math.round(layer.width * scale)),
        height: Math.max(1, Math.round(layer.height * scale)),
        rotation: layer.rotation || 0,
        opacity: layer.opacity ?? 1,
        fill: { type: "solid", color: exactColor },
        strokeColor: exactOutline,
        strokeWidth: layer.textOutlineWidth ? Math.max(1, Math.round(layer.textOutlineWidth * scale)) : undefined,
        strokePosition: "inside",
        cornerRadius: layer.cornerRadius ? Math.max(0, Math.round(layer.cornerRadius * scale)) : 0,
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
      width: Math.max(20, Math.round(layer.width * scale)),
      height: Math.max(14, Math.round(layer.height * scale)),
      rotation: layer.rotation || 0,
      opacity: layer.opacity ?? 1,
      fill: { type: "solid", color: exactColor === "transparent" ? "transparent" : exactColor },
      text: layer.text || "",
      fontFamily: layer.fontFamily || "DM Sans",
      fontSize: Math.max(10, Math.round((layer.fontSize || 36) * scale)),
      fontWeight: layer.fontWeight || 700,
      fontStyle: layer.fontStyle || "normal",
      letterSpacing: layer.letterSpacing ?? 0,
      lineHeight: layer.lineHeight ?? 1.15,
      textAlign: layer.textAlign || "center",
      textTransform: layer.textTransform || "none",
      textBgColor: layer.textBgColor,
      textOutlineColor: exactOutline,
      textOutlineWidth: layer.textOutlineWidth,
      textOutlinePosition: "outside",
    };
  });
}
