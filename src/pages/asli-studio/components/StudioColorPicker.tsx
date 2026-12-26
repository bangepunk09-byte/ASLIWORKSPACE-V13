import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeftRight,
  Check,
  ChevronsUpDown,
  Pipette,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { FillStyle } from "../studioTypes";

// ======================================================
// COLOR CONVERSION & PARSING HELPERS
// ======================================================
interface RGBA {
  r: number; // 0..255
  g: number; // 0..255
  b: number; // 0..255
  a: number; // 0..1
}

interface HSV {
  h: number; // 0..360
  s: number; // 0..100
  v: number; // 0..100
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function parseColorToRgba(input?: string): RGBA {
  if (!input || input === "transparent") return { r: 255, g: 83, b: 100, a: 0 };
  const s = input.trim();

  // #RGB, #RGBA, #RRGGBB, #RRGGBBAA
  if (s.startsWith("#")) {
    const hex = s.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
        return { r, g, b, a: Number.isNaN(a) ? 1 : clamp(a, 0, 1) };
      }
    } else if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
        return { r, g, b, a: Number.isNaN(a) ? 1 : clamp(a, 0, 1) };
      }
    }
  }

  // rgba(r, g, b, a) or rgb(r, g, b)
  const rgbMatch = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (rgbMatch) {
    return {
      r: clamp(Math.round(Number(rgbMatch[1])), 0, 255),
      g: clamp(Math.round(Number(rgbMatch[2])), 0, 255),
      b: clamp(Math.round(Number(rgbMatch[3])), 0, 255),
      a: rgbMatch[4] !== undefined ? clamp(Number(rgbMatch[4]), 0, 1) : 1,
    };
  }

  return { r: 15, g: 23, b: 42, a: 1 };
}

function rgbaToHex({ r, g, b }: RGBA): string {
  const toH = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0");
  return `#${toH(r)}${toH(g)}${toH(b)}`.toUpperCase();
}

function rgbaToCss(c: RGBA): string {
  if (c.a >= 0.995) return rgbaToHex(c);
  if (c.a <= 0.005) return "transparent";
  return `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${Number(c.a.toFixed(2))})`;
}

function rgbToHsv(r: number, g: number, b: number): HSV {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : (d / max) * 100;
  const v = max * 100;
  return { h, s, v };
}

function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  const sn = clamp(s, 0, 100) / 100;
  const vn = clamp(v, 0, 100) / 100;
  const hh = ((h % 360) + 360) % 360;
  const c = vn * sn;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = vn - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255),
  };
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const hh = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 1) [r, g, b] = [c, x, 0];
  else if (hh < 2) [r, g, b] = [x, c, 0];
  else if (hh < 3) [r, g, b] = [0, c, x];
  else if (hh < 4) [r, g, b] = [0, x, c];
  else if (hh < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const m = ln - c / 2;
  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255),
  };
}

// ======================================================
// PERSISTENT RECENT COLORS & CUSTOM PALETTE TEMPLATES
// ======================================================
const RECENT_STORAGE_KEY = "aslistudio_recent_colors_v1";
const PALETTES_STORAGE_KEY = "aslistudio_custom_palettes_v1";
const COLOR_STORE_EVENT = "aslistudio:color-store-updated";

export interface SavedColorPalette {
  id: string;
  name: string;
  colors: string[];
  builtin?: boolean;
}

const DEFAULT_RECENT_COLORS = [
  "#2563EB", "#F97316", "#A855F7", "#8B5CF6", "#EF4444", "#22C55E", "#EAB308", "#EC4899",
  "#F59E0B", "#0EA5E9", "#14B8A6", "#84CC16", "#06B6D4", "#10B981", "#FF5364", "#D946EF",
];

const BUILTIN_PALETTES: SavedColorPalette[] = [
  {
    id: "tpl_aslispace",
    name: "Template: ASLISPACE Core",
    builtin: true,
    colors: ["#FF5364", "#0F172A", "#1E293B", "#FFFFFF", "#F8FAFC", "#1D4ED8", "#00AAFF", "#10B981"],
  },
  {
    id: "tpl_neon",
    name: "Template: Neon & Cyber",
    builtin: true,
    colors: ["#00F5D4", "#00BBF9", "#9B5DE5", "#F15BB5", "#FEE440", "#FF006E", "#8338EC", "#0B0D17"],
  },
  {
    id: "tpl_editorial",
    name: "Template: Editorial Mono",
    builtin: true,
    colors: ["#0A0A0A", "#1F2937", "#4B5563", "#9CA3AF", "#D1D5DB", "#F3F4F6", "#FAFAF9", "#B91C1C"],
  },
  {
    id: "tpl_sunset",
    name: "Template: Warm Sunset",
    builtin: true,
    colors: ["#FF5364", "#FF7A59", "#FFB703", "#FB8500", "#E63946", "#9D0208", "#FFF1E6", "#2B2D42"],
  },
  {
    id: "tpl_pastel",
    name: "Template: Soft Pastel",
    builtin: true,
    colors: ["#FBCFE8", "#DDD6FE", "#BFDBFE", "#A7F3D0", "#FEF08A", "#FED7AA", "#FECACA", "#E2E8F0"],
  },
];

const GRADIENT_PRESETS: Array<{ name: string; from: string; to: string; angle: number; type: "linear" | "radial" }> = [
  { name: "Coral Night", from: "#FF5364", to: "#1E1F24", angle: 135, type: "linear" },
  { name: "Electric Blue", from: "#1D4ED8", to: "#00D4FF", angle: 135, type: "linear" },
  { name: "Sunset Pop", from: "#FF5364", to: "#FFB703", angle: 120, type: "linear" },
  { name: "Neon Violet", from: "#7C3AED", to: "#EC4899", angle: 135, type: "linear" },
  { name: "Mint Fresh", from: "#059669", to: "#2DD4BF", angle: 135, type: "linear" },
  { name: "Dark Carbon", from: "#0F172A", to: "#334155", angle: 160, type: "linear" },
  { name: "Gold Glow", from: "#F59E0B", to: "#FEF08A", angle: 90, type: "linear" },
  { name: "Radial Pulse", from: "#FF5364", to: "#0F172A", angle: 135, type: "radial" },
];

function loadRecentColors(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return DEFAULT_RECENT_COLORS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed.slice(0, 16) : DEFAULT_RECENT_COLORS;
  } catch {
    return DEFAULT_RECENT_COLORS;
  }
}

function pushRecentColor(color: string) {
  if (!color || color === "transparent") return;
  try {
    const clean = color.trim();
    const list = loadRecentColors().filter((c) => c.toLowerCase() !== clean.toLowerCase());
    const next = [clean, ...list].slice(0, 16);
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(COLOR_STORE_EVENT));
  } catch {}
}

function loadCustomPalettes(): SavedColorPalette[] {
  try {
    const raw = localStorage.getItem(PALETTES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCustomPalettes(palettes: SavedColorPalette[]) {
  try {
    localStorage.setItem(PALETTES_STORAGE_KEY, JSON.stringify(palettes));
    window.dispatchEvent(new Event(COLOR_STORE_EVENT));
  } catch {}
}

function fillPreviewCss(fill?: FillStyle, fallbackColor?: string): string {
  if (fill) {
    if (fill.type === "linear") {
      return `linear-gradient(${fill.gradientAngle ?? 135}deg, ${fill.gradientFrom || fill.color || "#FF5364"}, ${fill.gradientTo || "#1E1F24"})`;
    }
    if (fill.type === "radial") {
      return `radial-gradient(circle, ${fill.gradientFrom || fill.color || "#FF5364"}, ${fill.gradientTo || "#1E1F24"})`;
    }
    return fill.color || fallbackColor || "#0F172A";
  }
  return fallbackColor || "#0F172A";
}

// ======================================================
// COMPONENT
// ======================================================
export interface StudioColorPickerProps {
  /** Solid color string mode */
  value?: string;
  onChange?: (color: string) => void;
  /** Full FillStyle mode (enables Solid + Linear/Radial Gradient) */
  fill?: FillStyle;
  onFillChange?: (fill: FillStyle) => void;
  allowGradient?: boolean;
  allowTransparent?: boolean;
  brandColors?: string[];
  size?: "sm" | "md";
  title?: string;
  className?: string;
}

const CHECKER_BG: React.CSSProperties = {
  backgroundImage:
    "linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)",
  backgroundSize: "8px 8px",
  backgroundPosition: "0 0, 0 4px, 4px -4px, -4px 0",
};

export default function StudioColorPicker({
  value,
  onChange,
  fill,
  onFillChange,
  allowGradient = false,
  allowTransparent = false,
  brandColors = [],
  size = "sm",
  title = "Pilih Warna",
  className = "",
}: StudioColorPickerProps) {
  const supportsGrad = Boolean(allowGradient && onFillChange);
  const isGradActive = supportsGrad && fill && fill.type !== "solid";

  const [open, setOpen] = useState(false);
  const [activeStop, setActiveStop] = useState<"from" | "to">("from");
  const [format, setFormat] = useState<"Hex" | "RGB" | "HSL">("Hex");
  const [formatMenuOpen, setFormatMenuOpen] = useState(false);
  const [paletteMenuOpen, setPaletteMenuOpen] = useState(false);
  const [activePaletteId, setActivePaletteId] = useState<string>("recent");
  const [creatingPalette, setCreatingPalette] = useState(false);
  const [newPaletteName, setNewPaletteName] = useState("");
  const [recentColors, setRecentColors] = useState<string[]>(() => loadRecentColors());
  const [customPalettes, setCustomPalettes] = useState<SavedColorPalette[]>(() => loadCustomPalettes());
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 100, left: 100 });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const svCanvasRef = useRef<HTMLDivElement>(null);
  const hueTrackRef = useRef<HTMLDivElement>(null);
  const alphaTrackRef = useRef<HTMLDivElement>(null);

  // Determine the currently edited single color string
  const activeColorString = useMemo(() => {
    if (fill) {
      if (fill.type !== "solid") {
        return activeStop === "from"
          ? fill.gradientFrom || fill.color || "#FF5364"
          : fill.gradientTo || "#1E1F24";
      }
      return fill.color || "#0F172A";
    }
    return value || "#0F172A";
  }, [fill, value, activeStop]);

  const parsedRgba = useMemo(() => parseColorToRgba(activeColorString), [activeColorString]);
  const [hsv, setHsv] = useState<HSV>(() => rgbToHsv(parsedRgba.r, parsedRgba.g, parsedRgba.b));
  const [alpha, setAlpha] = useState<number>(parsedRgba.a);
  const [textDraft, setTextDraft] = useState<string>("");
  const lastEmittedRef = useRef<string>("");

  // Keep HSV/Alpha synced when external value/stop changes
  useEffect(() => {
    if (activeColorString === lastEmittedRef.current) return;
    const rgba = parseColorToRgba(activeColorString);
    const nextHsv = rgbToHsv(rgba.r, rgba.g, rgba.b);
    setHsv((prev) => ({
      h: nextHsv.s < 1 && nextHsv.v > 0 ? prev.h : nextHsv.h,
      s: nextHsv.s,
      v: nextHsv.v,
    }));
    setAlpha(rgba.a);
  }, [activeColorString]);

  // Sync draft text input with current RGBA & Format
  useEffect(() => {
    const rgb = hsvToRgb(hsv.h, hsv.s, hsv.v);
    if (format === "Hex") {
      setTextDraft(rgbaToHex({ ...rgb, a: alpha }));
    } else if (format === "RGB") {
      setTextDraft(`${rgb.r}, ${rgb.g}, ${rgb.b}`);
    } else {
      const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
      setTextDraft(`${hsl.h}°, ${hsl.s}%, ${hsl.l}%`);
    }
  }, [hsv, alpha, format]);

  // Sync recent & custom palettes across instances
  useEffect(() => {
    const sync = () => {
      setRecentColors(loadRecentColors());
      setCustomPalettes(loadCustomPalettes());
    };
    window.addEventListener(COLOR_STORE_EVENT, sync);
    return () => window.removeEventListener(COLOR_STORE_EVENT, sync);
  }, []);

  const emitColor = useCallback(
    (nextColor: string, recordRecent = false) => {
      lastEmittedRef.current = nextColor;
      if (recordRecent) pushRecentColor(nextColor);
      if (fill && onFillChange) {
        if (fill.type !== "solid") {
          onFillChange({
            ...fill,
            ...(activeStop === "from" ? { gradientFrom: nextColor } : { gradientTo: nextColor }),
          });
        } else {
          onFillChange({ ...fill, type: "solid", color: nextColor });
        }
      } else if (onChange) {
        onChange(nextColor);
      }
    },
    [fill, onFillChange, onChange, activeStop]
  );

  const applyHsvAlpha = useCallback(
    (nextHsv: HSV, nextAlpha: number, recordRecent = false) => {
      setHsv(nextHsv);
      setAlpha(nextAlpha);
      const rgb = hsvToRgb(nextHsv.h, nextHsv.s, nextHsv.v);
      emitColor(rgbaToCss({ ...rgb, a: nextAlpha }), recordRecent);
    },
    [emitColor]
  );

  const selectDirectColor = useCallback(
    (col: string) => {
      const rgba = parseColorToRgba(col);
      const nextHsv = rgbToHsv(rgba.r, rgba.g, rgba.b);
      setHsv(nextHsv);
      setAlpha(rgba.a);
      emitColor(col, true);
    },
    [emitColor]
  );

  // Position popover cleanly inside viewport (preferring left of Right Inspector)
  const updatePopoverPosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const popW = 284;
    const popH = supportsGrad && isGradActive ? 540 : 445;
    const margin = 12;

    let left = rect.left - popW - 10;
    if (left < margin) {
      left = Math.min(window.innerWidth - popW - margin, rect.right + 10);
    }
    let top = rect.top - 24;
    if (top + popH > window.innerHeight - margin) {
      top = Math.max(margin, window.innerHeight - popH - margin);
    }
    if (top < margin) top = margin;

    setPos({ top, left });
  }, [supportsGrad, isGradActive]);

  useEffect(() => {
    if (!open) return;
    updatePopoverPosition();
    const onResize = () => updatePopoverPosition();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (popoverRef.current?.contains(t) || triggerRef.current?.contains(t)) return;
      // Record last selected color on close
      const rgb = hsvToRgb(hsv.h, hsv.s, hsv.v);
      pushRecentColor(rgbaToCss({ ...rgb, a: alpha }));
      setOpen(false);
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [open, updatePopoverPosition, hsv, alpha]);

  // Pointer drag helpers
  const startSvDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const el = svCanvasRef.current;
    if (!el) return;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {}
    const update = (clientX: number, clientY: number) => {
      const rect = el.getBoundingClientRect();
      const s = clamp(((clientX - rect.left) / Math.max(1, rect.width)) * 100, 0, 100);
      const v = clamp((1 - (clientY - rect.top) / Math.max(1, rect.height)) * 100, 0, 100);
      applyHsvAlpha({ ...hsv, s, v }, alpha === 0 ? 1 : alpha, false);
    };
    update(e.clientX, e.clientY);
    const onMove = (ev: PointerEvent) => update(ev.clientX, ev.clientY);
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      const rgb = hsvToRgb(hsv.h, hsv.s, hsv.v);
      pushRecentColor(rgbaToCss({ ...rgb, a: alpha === 0 ? 1 : alpha }));
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startHueDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const el = hueTrackRef.current;
    if (!el) return;
    const update = (clientX: number) => {
      const rect = el.getBoundingClientRect();
      const h = clamp(((clientX - rect.left) / Math.max(1, rect.width)) * 360, 0, 359.9);
      applyHsvAlpha({ ...hsv, h }, alpha === 0 ? 1 : alpha, false);
    };
    update(e.clientX);
    const onMove = (ev: PointerEvent) => update(ev.clientX);
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startAlphaDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const el = alphaTrackRef.current;
    if (!el) return;
    const update = (clientX: number) => {
      const rect = el.getBoundingClientRect();
      const a = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
      applyHsvAlpha(hsv, Number(a.toFixed(2)), false);
    };
    update(e.clientX);
    const onMove = (ev: PointerEvent) => update(ev.clientX);
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleEyedropper = async () => {
    const EyeDropperCtor = (window as any).EyeDropper;
    if (!EyeDropperCtor) {
      toast.info("Eyedropper didukung di Chrome, Edge, atau Opera versi terbaru.");
      return;
    }
    try {
      const ed = new EyeDropperCtor();
      const res = await ed.open();
      if (res?.sRGBHex) {
        selectDirectColor(res.sRGBHex.toUpperCase());
      }
    } catch {
      // User canceled eyedropper
    }
  };

  const commitTextDraft = () => {
    const raw = textDraft.trim();
    if (format === "Hex") {
      const normalized = raw.startsWith("#") ? raw : `#${raw}`;
      if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(normalized)) {
        const rgba = parseColorToRgba(normalized);
        const nextHsv = rgbToHsv(rgba.r, rgba.g, rgba.b);
        applyHsvAlpha(nextHsv, alpha === 0 ? 1 : alpha, true);
      }
    } else if (format === "RGB") {
      const parts = raw.split(/[,\s]+/).map((p) => Number(p));
      if (parts.length >= 3 && parts.every((n) => !Number.isNaN(n))) {
        const nextHsv = rgbToHsv(clamp(parts[0], 0, 255), clamp(parts[1], 0, 255), clamp(parts[2], 0, 255));
        applyHsvAlpha(nextHsv, alpha === 0 ? 1 : alpha, true);
      }
    } else {
      const parts = raw.replace(/[%°]/g, "").split(/[,\s]+/).map((p) => Number(p));
      if (parts.length >= 3 && parts.every((n) => !Number.isNaN(n))) {
        const rgb = hslToRgb(parts[0], parts[1], parts[2]);
        const nextHsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
        applyHsvAlpha(nextHsv, alpha === 0 ? 1 : alpha, true);
      }
    }
  };

  const currentRgb = hsvToRgb(hsv.h, hsv.s, hsv.v);
  const currentHex = rgbaToHex({ ...currentRgb, a: 1 });
  const pureHueHex = rgbaToHex({ ...hsvToRgb(hsv.h, 100, 100), a: 1 });

  // Palette list options
  const allPalettes = useMemo(() => {
    const list: SavedColorPalette[] = [
      { id: "recent", name: "Last Colors", colors: recentColors, builtin: true },
    ];
    if (brandColors.length > 0) {
      list.push({
        id: "brand",
        name: "Brand Kit",
        colors: brandColors,
        builtin: true,
      });
    }
    return [...list, ...customPalettes, ...BUILTIN_PALETTES];
  }, [recentColors, brandColors, customPalettes]);

  const activePalette = allPalettes.find((p) => p.id === activePaletteId) || allPalettes[0];

  const handleCreatePalette = () => {
    const name = newPaletteName.trim();
    if (!name) return;
    const id = `pal_${Date.now()}`;
    const created: SavedColorPalette = {
      id,
      name,
      colors: [currentHex],
    };
    const next = [created, ...customPalettes];
    saveCustomPalettes(next);
    setActivePaletteId(id);
    setNewPaletteName("");
    setCreatingPalette(false);
    toast.success(`Template palet "${name}" dibuat`);
  };

  const handleAddColorToCustomPalette = (palId: string) => {
    const next = customPalettes.map((p) => {
      if (p.id !== palId) return p;
      if (p.colors.some((c) => c.toLowerCase() === currentHex.toLowerCase())) return p;
      return { ...p, colors: [...p.colors, currentHex].slice(0, 24) };
    });
    saveCustomPalettes(next);
    toast.success(`${currentHex} ditambahkan ke palet`);
  };

  const handleRemoveColorFromCustomPalette = (palId: string, hex: string) => {
    const next = customPalettes.map((p) =>
      p.id === palId ? { ...p, colors: p.colors.filter((c) => c !== hex) } : p
    );
    saveCustomPalettes(next);
  };

  const handleDeleteCustomPalette = (palId: string) => {
    const next = customPalettes.filter((p) => p.id !== palId);
    saveCustomPalettes(next);
    if (activePaletteId === palId) setActivePaletteId("recent");
    toast.success("Palet dihapus");
  };

  const switchFillMode = (mode: "solid" | "gradient") => {
    if (!fill || !onFillChange) return;
    if (mode === "solid") {
      onFillChange({
        ...fill,
        type: "solid",
        color: fill.gradientFrom || fill.color || "#FF5364",
      });
    } else {
      onFillChange({
        ...fill,
        type: fill.type === "radial" ? "radial" : "linear",
        gradientFrom: fill.gradientFrom || (fill.color && fill.color !== "transparent" ? fill.color : "#FF5364"),
        gradientTo: fill.gradientTo || "#1D4ED8",
        gradientAngle: fill.gradientAngle ?? 135,
      });
    }
  };

  const previewBg = fillPreviewCss(fill, value);
  const isTransparentPreview = previewBg === "transparent";
  const btnSizeClass = size === "md" ? "h-8 w-8" : "h-7 w-7";

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        title={title}
        aria-label={title}
        className={`relative shrink-0 overflow-hidden rounded-full border border-border shadow-xs transition-transform hover:scale-105 cursor-pointer ${btnSizeClass} ${
          open ? "ring-2 ring-brand ring-offset-1 ring-offset-surface" : ""
        } ${className}`}
        style={CHECKER_BG}
      >
        <span
          className="absolute inset-0 rounded-full"
          style={{
            background: isTransparentPreview ? "transparent" : previewBg,
          }}
        />
        {isTransparentPreview && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="h-[1.5px] w-full -rotate-45 bg-[#FF5364]" />
          </span>
        )}
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            onPointerDown={(e) => e.stopPropagation()}
            style={{ top: pos.top, left: pos.left }}
            className="fixed z-[160] w-[284px] rounded-2xl border border-border bg-surface p-3.5 shadow-[0_24px_64px_rgba(0,0,0,0.45)] select-none"
          >
            {/* Solid vs Gradient Mode Switcher (when gradient supported) */}
            {supportsGrad && fill && (
              <div className="mb-3 space-y-2.5">
                <div className="grid grid-cols-2 gap-1 rounded-full border border-border bg-surface2 p-0.5">
                  <button
                    type="button"
                    onClick={() => switchFillMode("solid")}
                    className={`h-7 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                      !isGradActive ? "bg-surface text-ink shadow-xs" : "text-sub hover:text-ink"
                    }`}
                  >
                    Solid
                  </button>
                  <button
                    type="button"
                    onClick={() => switchFillMode("gradient")}
                    className={`h-7 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                      isGradActive ? "bg-surface text-ink shadow-xs" : "text-sub hover:text-ink"
                    }`}
                  >
                    Gradasi
                  </button>
                </div>

                {isGradActive && (
                  <div className="space-y-2 rounded-xl border border-border bg-surface2/60 p-2.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1 rounded-full bg-surface p-0.5">
                        {(["linear", "radial"] as const).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => onFillChange?.({ ...fill, type: t })}
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold capitalize cursor-pointer ${
                              fill.type === t ? "bg-brand text-white" : "text-sub hover:text-ink"
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onFillChange?.({
                            ...fill,
                            gradientFrom: fill.gradientTo || "#1E1F24",
                            gradientTo: fill.gradientFrom || "#FF5364",
                          })
                        }
                        className="flex h-6 w-6 items-center justify-center rounded-full border border-border bg-surface text-sub hover:text-ink cursor-pointer"
                        title="Tukar Warna Gradasi"
                      >
                        <ArrowLeftRight size={11} />
                      </button>
                    </div>

                    {/* Interactive Gradient Bar with Start & End Circular Stops */}
                    <div className="relative flex items-center py-1">
                      <div
                        className="h-3.5 w-full rounded-full border border-border"
                        style={{
                          background: `linear-gradient(90deg, ${fill.gradientFrom || "#FF5364"}, ${fill.gradientTo || "#1D4ED8"})`,
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => setActiveStop("from")}
                        className={`absolute left-0 h-5 w-5 rounded-full border-2 border-white shadow-md transition-transform cursor-pointer ${
                          activeStop === "from" ? "scale-110 ring-2 ring-brand" : ""
                        }`}
                        style={{ backgroundColor: fill.gradientFrom || "#FF5364" }}
                        title="Edit Warna Awal Gradasi"
                      />
                      <button
                        type="button"
                        onClick={() => setActiveStop("to")}
                        className={`absolute right-0 h-5 w-5 rounded-full border-2 border-white shadow-md transition-transform cursor-pointer ${
                          activeStop === "to" ? "scale-110 ring-2 ring-brand" : ""
                        }`}
                        style={{ backgroundColor: fill.gradientTo || "#1D4ED8" }}
                        title="Edit Warna Akhir Gradasi"
                      />
                    </div>

                    {fill.type === "linear" && (
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-medium text-sub">Sudut</span>
                        <input
                          type="range"
                          min={0}
                          max={360}
                          value={fill.gradientAngle ?? 135}
                          onChange={(e) => onFillChange?.({ ...fill, gradientAngle: Number(e.target.value) })}
                          className="h-1 flex-1 accent-[#FF5364]"
                        />
                        <span className="w-8 text-right font-mono text-[10px] text-ink tabular-nums">
                          {fill.gradientAngle ?? 135}°
                        </span>
                      </div>
                    )}

                    {/* Quick Gradient Presets (Circular) */}
                    <div className="flex items-center justify-between gap-1 pt-0.5">
                      {GRADIENT_PRESETS.map((gp) => (
                        <button
                          key={gp.name}
                          type="button"
                          onClick={() =>
                            onFillChange?.({
                              ...fill,
                              type: gp.type,
                              gradientFrom: gp.from,
                              gradientTo: gp.to,
                              gradientAngle: gp.angle,
                            })
                          }
                          className="h-5 w-5 rounded-full border border-border transition-transform hover:scale-110 cursor-pointer"
                          style={{
                            background:
                              gp.type === "radial"
                                ? `radial-gradient(circle, ${gp.from}, ${gp.to})`
                                : `linear-gradient(${gp.angle}deg, ${gp.from}, ${gp.to})`,
                          }}
                          title={gp.name}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 2D Saturation × Value Spectrum Area (matching image_76be7e34.png!) */}
            <div
              ref={svCanvasRef}
              onPointerDown={startSvDrag}
              className="relative h-36 w-full cursor-crosshair overflow-hidden rounded-xl border border-border"
              style={{
                backgroundColor: pureHueHex,
                backgroundImage:
                  "linear-gradient(to top, #000000, transparent), linear-gradient(to right, #FFFFFF, transparent)",
              }}
            >
              <div
                className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_1px_4px_rgba(0,0,0,0.55)]"
                style={{
                  left: `${hsv.s}%`,
                  top: `${100 - hsv.v}%`,
                  backgroundColor: currentHex,
                }}
              />
            </div>

            {/* Eyedropper + Hue & Alpha Sliders Row (matching image_76be7e34.png!) */}
            <div className="mt-3 flex items-center gap-3">
              <button
                type="button"
                onClick={handleEyedropper}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-surface2 text-sub transition-colors hover:border-brand hover:text-ink cursor-pointer"
                title="Eyedropper (Ambil Warna dari Layar)"
              >
                <Pipette size={14} />
              </button>

              <div className="flex flex-1 flex-col gap-2.5">
                {/* Hue Spectrum Track */}
                <div
                  ref={hueTrackRef}
                  onPointerDown={startHueDrag}
                  className="relative h-2.5 w-full cursor-pointer rounded-full"
                  style={{
                    background:
                      "linear-gradient(to right, #FF0000 0%, #FFFF00 17%, #00FF00 33%, #00FFFF 50%, #0000FF 67%, #FF00FF 83%, #FF0000 100%)",
                  }}
                >
                  <div
                    className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md"
                    style={{
                      left: `${(hsv.h / 360) * 100}%`,
                      backgroundColor: pureHueHex,
                    }}
                  />
                </div>

                {/* Alpha Opacity Track */}
                <div
                  ref={alphaTrackRef}
                  onPointerDown={startAlphaDrag}
                  className="relative h-2.5 w-full cursor-pointer overflow-visible rounded-full border border-border/60"
                  style={CHECKER_BG}
                >
                  <div
                    className="absolute inset-0 rounded-full"
                    style={{
                      background: `linear-gradient(to right, rgba(${currentRgb.r},${currentRgb.g},${currentRgb.b},0), ${currentHex})`,
                    }}
                  />
                  <div
                    className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md"
                    style={{
                      left: `${alpha * 100}%`,
                      backgroundColor: currentHex,
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Format / Value / Alpha % 3-Pill Row (exact reference!) */}
            <div className="mt-3 grid grid-cols-[72px_1fr_56px] items-center gap-1.5">
              {/* Format Dropdown Pill */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setFormatMenuOpen((v) => !v);
                    setPaletteMenuOpen(false);
                  }}
                  className="flex h-8 w-full items-center justify-between rounded-full border border-border bg-surface2 px-2.5 text-[11px] font-medium text-ink hover:border-brand/50 cursor-pointer"
                >
                  <span>{format}</span>
                  <ChevronsUpDown size={11} className="text-sub" />
                </button>
                {formatMenuOpen && (
                  <div className="absolute left-0 top-9 z-20 w-24 rounded-xl border border-border bg-surface p-1 shadow-xl">
                    {(["Hex", "RGB", "HSL"] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => {
                          setFormat(fmt);
                          setFormatMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] font-medium cursor-pointer ${
                          format === fmt ? "bg-brand/15 text-brand" : "text-ink hover:bg-surface2"
                        }`}
                      >
                        <span>{fmt}</span>
                        {format === fmt && <Check size={11} />}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Editable Color Value Pill */}
              <input
                type="text"
                value={textDraft}
                onChange={(e) => setTextDraft(e.target.value)}
                onBlur={commitTextDraft}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    commitTextDraft();
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                className="h-8 w-full rounded-full border border-border bg-surface2 px-2.5 text-center font-mono text-[11px] font-medium text-ink outline-none focus:border-brand"
                aria-label="Nilai Warna"
              />

              {/* Alpha % Pill */}
              <div className="relative flex h-8 items-center rounded-full border border-border bg-surface2 px-1.5 focus-within:border-brand">
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={Math.round(alpha * 100)}
                  onChange={(e) => {
                    const pct = clamp(Number(e.target.value) || 0, 0, 100);
                    applyHsvAlpha(hsv, Number((pct / 100).toFixed(2)), false);
                  }}
                  className="w-full bg-transparent text-center font-mono text-[11px] font-medium text-ink outline-none tabular-nums"
                  aria-label="Alpha Opacity"
                />
                <span className="pointer-events-none pr-0.5 text-[10px] text-sub">%</span>
              </div>
            </div>

            {/* Palette Selector Dropdown Pill ("Last Colors" / Templates / Custom Palettes) */}
            <div className="relative mt-2.5">
              <button
                type="button"
                onClick={() => {
                  setPaletteMenuOpen((v) => !v);
                  setFormatMenuOpen(false);
                }}
                className="flex h-8 w-full items-center justify-between rounded-full border border-border bg-surface2 px-3 text-[11px] font-medium text-ink hover:border-brand/50 cursor-pointer"
              >
                <span className="truncate">{activePalette.name}</span>
                <ChevronsUpDown size={12} className="shrink-0 text-sub" />
              </button>

              {paletteMenuOpen && (
                <div className="absolute left-0 top-9 z-20 max-h-52 w-full overflow-y-auto rounded-xl border border-border bg-surface p-1 shadow-xl">
                  {allPalettes.map((pal) => (
                    <div
                      key={pal.id}
                      className={`group flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
                        activePalette.id === pal.id ? "bg-brand/15 text-brand" : "text-ink hover:bg-surface2"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActivePaletteId(pal.id);
                          setPaletteMenuOpen(false);
                          setCreatingPalette(false);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-1.5 text-left cursor-pointer"
                      >
                        <span className="truncate">{pal.name}</span>
                      </button>
                      {!pal.builtin && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteCustomPalette(pal.id);
                          }}
                          className="ml-1 text-sub opacity-60 hover:text-brand hover:opacity-100 cursor-pointer"
                          title="Hapus Palet"
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                  ))}
                  <div className="mt-1 border-t border-border pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingPalette(true);
                        setPaletteMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-brand hover:bg-brand/10 cursor-pointer"
                    >
                      <Plus size={12} /> Buat Template Palet Baru
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Inline New Custom Palette Creator */}
            {creatingPalette && (
              <div className="mt-2 flex items-center gap-1.5 rounded-xl border border-border bg-surface2 p-1.5">
                <input
                  type="text"
                  autoFocus
                  value={newPaletteName}
                  onChange={(e) => setNewPaletteName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleCreatePalette();
                    if (e.key === "Escape") setCreatingPalette(false);
                  }}
                  placeholder="Nama palet (mis. Brand Klien)"
                  className="h-7 min-w-0 flex-1 rounded-lg bg-surface px-2 text-[11px] text-ink outline-none focus:ring-1 focus:ring-brand"
                />
                <button
                  type="button"
                  onClick={handleCreatePalette}
                  className="h-7 rounded-lg bg-brand px-2.5 text-[11px] font-semibold text-white hover:bg-[#F14254] cursor-pointer"
                >
                  Simpan
                </button>
                <button
                  type="button"
                  onClick={() => setCreatingPalette(false)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-sub hover:text-ink cursor-pointer"
                >
                  <X size={12} />
                </button>
              </div>
            )}

            {/* Circular Swatch Grid (8 columns — adheres to circular palette rule!) */}
            <div className="mt-3 grid grid-cols-8 gap-2">
              {allowTransparent && !isGradActive && (
                <button
                  type="button"
                  onClick={() => {
                    setAlpha(0);
                    emitColor("transparent", false);
                  }}
                  className="relative h-6 w-6 overflow-hidden rounded-full border border-border transition-transform hover:scale-110 cursor-pointer"
                  style={CHECKER_BG}
                  title="Transparan / Tanpa Warna"
                >
                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <span className="h-[1.5px] w-full -rotate-45 bg-[#FF5364]" />
                  </span>
                </button>
              )}

              {activePalette.colors.map((hex, i) => {
                const isSelected = hex.toLowerCase() === currentHex.toLowerCase() && alpha > 0.05;
                return (
                  <div key={`${hex}_${i}`} className="group relative flex items-center justify-center">
                    <button
                      type="button"
                      onClick={() => selectDirectColor(hex)}
                      className={`h-6 w-6 rounded-full border border-border/80 transition-transform hover:scale-110 cursor-pointer ${
                        isSelected ? "ring-2 ring-brand ring-offset-1 ring-offset-surface" : ""
                      }`}
                      style={{ backgroundColor: hex }}
                      title={hex}
                    />
                    {!activePalette.builtin && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveColorFromCustomPalette(activePalette.id, hex);
                        }}
                        className="absolute -right-1 -top-1 hidden h-3.5 w-3.5 items-center justify-center rounded-full bg-surface text-ink shadow-sm ring-1 ring-border group-hover:flex cursor-pointer"
                        title="Hapus warna ini"
                      >
                        <X size={8} />
                      </button>
                    )}
                  </div>
                );
              })}

              {/* Add current color to custom palette button */}
              {!activePalette.builtin && (
                <button
                  type="button"
                  onClick={() => handleAddColorToCustomPalette(activePalette.id)}
                  className="flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-border bg-surface2 text-sub transition-colors hover:border-brand hover:text-brand cursor-pointer"
                  title={`Simpan ${currentHex} ke "${activePalette.name}"`}
                >
                  <Plus size={12} />
                </button>
              )}

              {/* Quick "Save to Recent" button when in Last Colors */}
              {activePalette.id === "recent" && (
                <button
                  type="button"
                  onClick={() => {
                    pushRecentColor(currentHex);
                    toast.success(`${currentHex} disimpan ke Last Colors`);
                  }}
                  className="flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-border bg-surface2 text-sub transition-colors hover:border-brand hover:text-brand cursor-pointer"
                  title={`Simpan ${currentHex} ke Last Colors`}
                >
                  <Plus size={12} />
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
