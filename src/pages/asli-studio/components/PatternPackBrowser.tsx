import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, Search, X } from "lucide-react";
import {
  fetchIconVectorsBatch,
  fetchJsonWithFailover,
  getCachedVectorsForIds,
  searchResultCache,
  type ResolvedVectorIcon,
} from "./IconPackBrowser";

type PatternCategoryId = "all" | "dots" | "lines" | "geo" | "api";
type PatternScaleId = "sm" | "md" | "lg";
type PatternLayoutId = "grid" | "stagger";

interface BuiltinPatternPreset {
  id: string;
  name: string;
  category: Exclude<PatternCategoryId, "all" | "api">;
  tags: string[];
  tileSize: number;
  buildTileContent: (size: number) => string;
}

const BUILTIN_PATTERNS: BuiltinPatternPreset[] = [
  {
    id: "dot-grid",
    name: "Dot Grid",
    category: "dots",
    tags: ["dot", "titik", "bintik", "polka", "minimal"],
    tileSize: 24,
    buildTileContent: (s) => `<circle cx="${s / 2}" cy="${s / 2}" r="${Math.max(1.5, s * 0.085).toFixed(2)}" fill="currentColor"/>`,
  },
  {
    id: "polka-stagger",
    name: "Polka Halftone",
    category: "dots",
    tags: ["dot", "polka", "titik", "bintik", "stagger"],
    tileSize: 28,
    buildTileContent: (s) => {
      const r = Math.max(2, s * 0.12).toFixed(2);
      return `<circle cx="${(s * 0.25).toFixed(1)}" cy="${(s * 0.25).toFixed(1)}" r="${r}" fill="currentColor"/><circle cx="${(s * 0.75).toFixed(1)}" cy="${(s * 0.75).toFixed(1)}" r="${r}" fill="currentColor"/>`;
    },
  },
  {
    id: "micro-dots",
    name: "Micro Dots",
    category: "dots",
    tags: ["dot", "titik", "micro", "halus", "noise"],
    tileSize: 16,
    buildTileContent: (s) =>
      `<circle cx="${(s * 0.25).toFixed(1)}" cy="${(s * 0.25).toFixed(1)}" r="${Math.max(0.9, s * 0.065).toFixed(2)}" fill="currentColor"/><circle cx="${(s * 0.75).toFixed(1)}" cy="${(s * 0.75).toFixed(1)}" r="${Math.max(0.9, s * 0.065).toFixed(2)}" fill="currentColor"/>`,
  },
  {
    id: "dot-ring",
    name: "Ring Dots",
    category: "dots",
    tags: ["dot", "ring", "lingkaran", "cincin", "bubble"],
    tileSize: 32,
    buildTileContent: (s) =>
      `<circle cx="${s / 2}" cy="${s / 2}" r="${(s * 0.22).toFixed(1)}" fill="none" stroke="currentColor" stroke-width="${Math.max(1.2, s * 0.055).toFixed(2)}"/>`,
  },
  {
    id: "square-grid",
    name: "Grid Kotak",
    category: "dots",
    tags: ["grid", "kotak", "graph", "blueprint", "kertas"],
    tileSize: 32,
    buildTileContent: (s) =>
      `<path d="M ${s} 0 L 0 0 0 ${s}" fill="none" stroke="currentColor" stroke-width="${Math.max(1, s * 0.035).toFixed(2)}"/>`,
  },
  {
    id: "dashed-grid",
    name: "Grid Putus",
    category: "dots",
    tags: ["grid", "dashed", "putus", "kotak", "wireframe"],
    tileSize: 36,
    buildTileContent: (s) => {
      const dash = `${(s * 0.14).toFixed(1)} ${(s * 0.11).toFixed(1)}`;
      return `<path d="M ${s} 0 L 0 0 0 ${s}" fill="none" stroke="currentColor" stroke-width="${Math.max(1, s * 0.032).toFixed(2)}" stroke-dasharray="${dash}"/>`;
    },
  },
  {
    id: "plus-grid",
    name: "Plus Grid",
    category: "dots",
    tags: ["plus", "tambah", "cross", "grid", "medis"],
    tileSize: 32,
    buildTileContent: (s) => {
      const c = s / 2;
      const arm = s * 0.16;
      const sw = Math.max(1.2, s * 0.05).toFixed(2);
      return `<path d="M ${c - arm} ${c} H ${c + arm} M ${c} ${c - arm} V ${c + arm}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round"/>`;
    },
  },
  {
    id: "cross-x",
    name: "X Cross",
    category: "dots",
    tags: ["cross", "x", "silang", "grid", "minimal"],
    tileSize: 30,
    buildTileContent: (s) => {
      const c = s / 2;
      const a = s * 0.13;
      const sw = Math.max(1.2, s * 0.048).toFixed(2);
      return `<path d="M ${c - a} ${c - a} L ${c + a} ${c + a} M ${c + a} ${c - a} L ${c - a} ${c + a}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round"/>`;
    },
  },
  {
    id: "diagonal-stripes",
    name: "Stripe Diagonal",
    category: "lines",
    tags: ["stripe", "garis", "miring", "diagonal", "slash"],
    tileSize: 24,
    buildTileContent: (s) => {
      const sw = Math.max(1.4, s * 0.08).toFixed(2);
      return `<path d="M-4 ${s + 4} L${s + 4} -4 M-${s * 0.5} ${s * 0.5} L${s * 0.5} -${s * 0.5} M${s * 0.5} ${s * 1.5} L${s * 1.5} ${s * 0.5}" fill="none" stroke="currentColor" stroke-width="${sw}"/>`;
    },
  },
  {
    id: "horizontal-lines",
    name: "Garis Horizontal",
    category: "lines",
    tags: ["line", "garis", "horizontal", "stripe", "buku"],
    tileSize: 22,
    buildTileContent: (s) =>
      `<line x1="0" y1="${s / 2}" x2="${s}" y2="${s / 2}" stroke="currentColor" stroke-width="${Math.max(1.2, s * 0.06).toFixed(2)}"/>`,
  },
  {
    id: "vertical-lines",
    name: "Garis Vertikal",
    category: "lines",
    tags: ["line", "garis", "vertikal", "stripe", "pinstripe"],
    tileSize: 22,
    buildTileContent: (s) =>
      `<line x1="${s / 2}" y1="0" x2="${s / 2}" y2="${s}" stroke="currentColor" stroke-width="${Math.max(1.2, s * 0.06).toFixed(2)}"/>`,
  },
  {
    id: "crosshatch",
    name: "Arsir Silang",
    category: "lines",
    tags: ["crosshatch", "arsir", "diagonal", "garis", "silang"],
    tileSize: 26,
    buildTileContent: (s) => {
      const sw = Math.max(1, s * 0.042).toFixed(2);
      return `<path d="M0 0 L${s} ${s} M${s} 0 L0 ${s}" fill="none" stroke="currentColor" stroke-width="${sw}"/>`;
    },
  },
  {
    id: "wave-lines",
    name: "Ombak Wave",
    category: "lines",
    tags: ["wave", "ombak", "gelombang", "laut", "curve"],
    tileSize: 40,
    buildTileContent: (s) => {
      const sw = Math.max(1.4, s * 0.045).toFixed(2);
      return `<path d="M0 ${s * 0.5} Q${s * 0.25} ${s * 0.15} ${s * 0.5} ${s * 0.5} T${s} ${s * 0.5}" fill="none" stroke="currentColor" stroke-width="${sw}"/>`;
    },
  },
  {
    id: "zigzag",
    name: "Zigzag Chevron",
    category: "lines",
    tags: ["zigzag", "chevron", "garis", "patah", "energy"],
    tileSize: 32,
    buildTileContent: (s) => {
      const sw = Math.max(1.4, s * 0.055).toFixed(2);
      return `<path d="M0 ${s * 0.72} L${s * 0.5} ${s * 0.28} L${s} ${s * 0.72}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="square" stroke-linejoin="miter"/>`;
    },
  },
  {
    id: "scallop-arcs",
    name: "Sisik / Arch",
    category: "lines",
    tags: ["arch", "scallop", "sisik", "ombak", "japanese", "wave"],
    tileSize: 36,
    buildTileContent: (s) => {
      const sw = Math.max(1.2, s * 0.042).toFixed(2);
      return `<path d="M0 ${s} A${s / 2} ${s / 2} 0 0 1 ${s} ${s} M-${s / 2} ${s / 2} A${s / 2} ${s / 2} 0 0 1 ${s / 2} ${s / 2} M${s / 2} ${s / 2} A${s / 2} ${s / 2} 0 0 1 ${s * 1.5} ${s / 2}" fill="none" stroke="currentColor" stroke-width="${sw}"/>`;
    },
  },
  {
    id: "concentric-corner",
    name: "Quarter Arc",
    category: "lines",
    tags: ["arc", "lingkaran", "corner", "retro", "bauhaus"],
    tileSize: 40,
    buildTileContent: (s) => {
      const sw = Math.max(1.2, s * 0.04).toFixed(2);
      return `<circle cx="0" cy="0" r="${s * 0.45}" fill="none" stroke="currentColor" stroke-width="${sw}"/><circle cx="0" cy="0" r="${s * 0.9}" fill="none" stroke="currentColor" stroke-width="${sw}"/>`;
    },
  },
  {
    id: "honeycomb",
    name: "Hexagon Honeycomb",
    category: "geo",
    tags: ["hex", "hexagon", "honeycomb", "sarang", "geometri", "tech"],
    tileSize: 40,
    buildTileContent: (s) => {
      const sw = Math.max(1.2, s * 0.036).toFixed(2);
      const w = s;
      const h = s * 0.866;
      return `<path d="M${(w * 0.25).toFixed(1)} 0 L${(w * 0.75).toFixed(1)} 0 L${w} ${(h * 0.5).toFixed(1)} L${(w * 0.75).toFixed(1)} ${h.toFixed(1)} L${(w * 0.25).toFixed(1)} ${h.toFixed(1)} L0 ${(h * 0.5).toFixed(1)} Z" fill="none" stroke="currentColor" stroke-width="${sw}"/>`;
    },
  },
  {
    id: "checkerboard",
    name: "Checkerboard",
    category: "geo",
    tags: ["checker", "catur", "kotak", "square", "balap"],
    tileSize: 32,
    buildTileContent: (s) => {
      const h = s / 2;
      return `<rect x="0" y="0" width="${h}" height="${h}" fill="currentColor"/><rect x="${h}" y="${h}" width="${h}" height="${h}" fill="currentColor"/>`;
    },
  },
  {
    id: "diamond-argyle",
    name: "Diamond Ketupat",
    category: "geo",
    tags: ["diamond", "berlian", "ketupat", "rhombus", "geometri"],
    tileSize: 34,
    buildTileContent: (s) => {
      const h = s / 2;
      const sw = Math.max(1.1, s * 0.04).toFixed(2);
      return `<polygon points="${h},2 ${s - 2},${h} ${h},${s - 2} 2,${h}" fill="none" stroke="currentColor" stroke-width="${sw}"/>`;
    },
  },
  {
    id: "triangles",
    name: "Segitiga Tile",
    category: "geo",
    tags: ["triangle", "segitiga", "prism", "geometri"],
    tileSize: 32,
    buildTileContent: (s) =>
      `<polygon points="${s * 0.5},${s * 0.16} ${s * 0.86},${s * 0.82} ${s * 0.14},${s * 0.82}" fill="currentColor"/>`,
  },
  {
    id: "iso-grid",
    name: "Isometric Grid",
    category: "geo",
    tags: ["isometric", "iso", "3d", "cube", "kubus", "tech"],
    tileSize: 40,
    buildTileContent: (s) => {
      const sw = Math.max(1, s * 0.03).toFixed(2);
      return `<path d="M0 ${s * 0.5} L${s * 0.5} 0 L${s} ${s * 0.5} L${s * 0.5} ${s} Z M${s * 0.5} 0 V${s}" fill="none" stroke="currentColor" stroke-width="${sw}"/>`;
    },
  },
  {
    id: "brick-wall",
    name: "Brick Bata",
    category: "geo",
    tags: ["brick", "bata", "dinding", "kotak", "arsitektur"],
    tileSize: 40,
    buildTileContent: (s) => {
      const sw = Math.max(1.1, s * 0.032).toFixed(2);
      return `<path d="M0 0 H${s} M0 ${s / 2} H${s} M0 0 V${s / 2} M${s / 2} ${s / 2} V${s}" fill="none" stroke="currentColor" stroke-width="${sw}"/>`;
    },
  },
  {
    id: "confetti",
    name: "Confetti Pesta",
    category: "geo",
    tags: ["confetti", "pesta", "party", "sparkle", "abstrak"],
    tileSize: 48,
    buildTileContent: (s) =>
      `<rect x="${s * 0.16}" y="${s * 0.18}" width="${s * 0.16}" height="${s * 0.06}" rx="1.5" transform="rotate(28 ${s * 0.24} ${s * 0.21})" fill="currentColor"/><circle cx="${s * 0.72}" cy="${s * 0.26}" r="${s * 0.055}" fill="currentColor"/><polygon points="${s * 0.34},${s * 0.68} ${s * 0.44},${s * 0.84} ${s * 0.24},${s * 0.84}" fill="currentColor"/><rect x="${s * 0.66}" y="${s * 0.64}" width="${s * 0.14}" height="${s * 0.055}" rx="1.5" transform="rotate(-32 ${s * 0.73} ${s * 0.67})" fill="currentColor"/>`,
  },
  {
    id: "star-scatter",
    name: "Sparkle Scatter",
    category: "geo",
    tags: ["star", "bintang", "sparkle", "kilau", "malam"],
    tileSize: 44,
    buildTileContent: (s) =>
      `<path d="M${s * 0.3} ${s * 0.12} L${s * 0.34} ${s * 0.24} L${s * 0.46} ${s * 0.28} L${s * 0.34} ${s * 0.32} L${s * 0.3} ${s * 0.44} L${s * 0.26} ${s * 0.32} L${s * 0.14} ${s * 0.28} L${s * 0.26} ${s * 0.24} Z" fill="currentColor"/><circle cx="${s * 0.76}" cy="${s * 0.72}" r="${s * 0.05}" fill="currentColor"/><circle cx="${s * 0.82}" cy="${s * 0.22}" r="${s * 0.032}" fill="currentColor"/>`,
  },
];

const API_PATTERN_DEFAULTS = [
  "mdi:star-four-points",
  "mdi:heart",
  "mdi:hexagon-outline",
  "mdi:flower",
  "mdi:leaf",
  "mdi:diamond-stone",
  "mdi:lightning-bolt",
  "mdi:crown",
  "mdi:ticket",
  "mdi:cloud",
  "mdi:shield-outline",
  "mdi:airplane",
  "mdi:rhombus",
  "mdi:clover",
  "mdi:plus",
  "mdi:circle-outline",
];

const API_PATTERN_PREFIXES = "mdi,ph,lucide,solar,tabler";

const QUICK_PATTERN_TOPICS: Array<{ label: string; query: string }> = [
  { label: "Semua", query: "" },
  { label: "Dot", query: "dot" },
  { label: "Grid", query: "grid" },
  { label: "Stripe", query: "stripe" },
  { label: "Wave", query: "wave" },
  { label: "Hex", query: "hex" },
  { label: "Star", query: "star" },
  { label: "Heart", query: "heart" },
  { label: "Leaf", query: "leaf" },
  { label: "Sparkle", query: "sparkle" },
  { label: "Ticket", query: "ticket" },
];

const ID_TO_EN_PATTERN_MAP: Record<string, string> = {
  titik: "dot",
  bintik: "dot",
  kotak: "grid",
  garis: "stripe",
  ombak: "wave",
  gelombang: "wave",
  bintang: "star",
  hati: "heart",
  daun: "leaf",
  bunga: "flower",
  berlian: "diamond",
  ketupat: "diamond",
  segitiga: "triangle",
  awan: "cloud",
  mahkota: "crown",
  tiket: "ticket",
  pesawat: "airplane",
  kilau: "sparkle",
  petir: "lightning",
  perisai: "shield",
  catur: "checker",
};

const SCALE_MULT: Record<PatternScaleId, number> = {
  sm: 0.72,
  md: 1,
  lg: 1.5,
};

const OPACITY_CHOICES = [0.15, 0.25, 0.4, 0.65, 1];

function normalizePatternQuery(raw: string): string {
  const clean = raw.trim().toLowerCase();
  if (!clean) return "";
  if (ID_TO_EN_PATTERN_MAP[clean]) return ID_TO_EN_PATTERN_MAP[clean];
  return clean;
}

function buildPatternMarkup(opts: {
  patternId: string;
  tileSize: number;
  tileContent: string;
  layout?: PatternLayoutId;
  iconViewBox?: string;
}): string {
  const patId = opts.patternId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const s = Math.max(10, Math.round(opts.tileSize));
  if (opts.iconViewBox) {
    // Seamless repeating tile built from a real Iconify API vector icon
    const iconSize = Math.max(8, Math.round(s * 0.56));
    const pad = (s - iconSize) / 2;
    const isStagger = opts.layout === "stagger";
    const w = isStagger ? s * 2 : s;
    const h = isStagger ? s * 2 : s;
    const secondTile = isStagger
      ? `<svg x="${(s + pad).toFixed(1)}" y="${(s + pad).toFixed(1)}" width="${iconSize}" height="${iconSize}" viewBox="${opts.iconViewBox}">${opts.tileContent}</svg>`
      : "";
    return `<defs><pattern id="${patId}" x="0" y="0" width="${w}" height="${h}" patternUnits="userSpaceOnUse"><svg x="${pad.toFixed(1)}" y="${pad.toFixed(1)}" width="${iconSize}" height="${iconSize}" viewBox="${opts.iconViewBox}">${opts.tileContent}</svg>${secondTile}</pattern></defs><rect width="100%" height="100%" fill="url(#${patId})"/>`;
  }
  return `<defs><pattern id="${patId}" x="0" y="0" width="${s}" height="${s}" patternUnits="userSpaceOnUse">${opts.tileContent}</pattern></defs><rect width="100%" height="100%" fill="url(#${patId})"/>`;
}

export interface PatternPackBrowserProps {
  artboardWidth: number;
  artboardHeight: number;
  onInsertPattern: (payload: {
    name: string;
    svgBody: string;
    svgViewBox: string;
    opacity: number;
  }) => void;
}

export default function PatternPackBrowser({
  artboardWidth,
  artboardHeight,
  onInsertPattern,
}: PatternPackBrowserProps) {
  const [category, setCategory] = useState<PatternCategoryId>("all");
  const [query, setQuery] = useState("");
  const [scaleId, setScaleId] = useState<PatternScaleId>("md");
  const [layout, setLayout] = useState<PatternLayoutId>("stagger");
  const [opacity, setOpacity] = useState<number>(0.25);

  const [apiIcons, setApiIcons] = useState<ResolvedVectorIcon[]>(() => {
    const { cached } = getCachedVectorsForIds(API_PATTERN_DEFAULTS);
    return cached;
  });
  const [loadingApi, setLoadingApi] = useState(false);
  const [apiError, setApiError] = useState(false);
  const [gridKey, setGridKey] = useState("pat::all::init");
  const abortRef = useRef<AbortController | null>(null);

  const mappedQuery = useMemo(() => normalizePatternQuery(query), [query]);

  const filteredBuiltins = useMemo(() => {
    const q = query.trim().toLowerCase();
    const mapped = mappedQuery;
    if (category === "api") return [];
    return BUILTIN_PATTERNS.filter((p) => {
      if (category !== "all" && p.category !== category) return false;
      if (!q) return true;
      const hay = `${p.name} ${p.category} ${p.tags.join(" ")}`.toLowerCase();
      return hay.includes(q) || (mapped && hay.includes(mapped));
    });
  }, [category, query, mappedQuery]);

  const loadApiMotifs = useCallback(async (searchWord: string) => {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setApiError(false);

    if (!searchWord) {
      const { cached, missingCount } = getCachedVectorsForIds(API_PATTERN_DEFAULTS);
      if (cached.length > 0) setApiIcons(cached);
      if (missingCount === 0 && cached.length > 0) {
        setLoadingApi(false);
        return;
      }
    } else {
      const cacheKey = `pattern_api::${searchWord}`;
      if (searchResultCache.has(cacheKey)) {
        const cachedIds = searchResultCache.get(cacheKey)!;
        const { cached, missingCount } = getCachedVectorsForIds(cachedIds);
        if (cached.length > 0 || cachedIds.length === 0) setApiIcons(cached);
        if (missingCount === 0) {
          setLoadingApi(false);
          return;
        }
      }
    }

    setLoadingApi(true);
    try {
      let ids = API_PATTERN_DEFAULTS;
      if (searchWord) {
        const cacheKey = `pattern_api::${searchWord}`;
        if (searchResultCache.has(cacheKey)) {
          ids = searchResultCache.get(cacheKey)!;
        } else {
          const json = await fetchJsonWithFailover(
            `/search?query=${encodeURIComponent(searchWord)}&prefixes=${encodeURIComponent(API_PATTERN_PREFIXES)}&limit=24`,
            controller.signal
          );
          ids = Array.isArray(json?.icons) ? json.icons : [];
          searchResultCache.set(cacheKey, ids);
        }
      }

      if (ids.length === 0) {
        setApiIcons([]);
        setLoadingApi(false);
        return;
      }

      const vectors = await fetchIconVectorsBatch(ids, controller.signal);
      if (controller.signal.aborted) return;
      setApiIcons(vectors);
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      setApiError(true);
    } finally {
      if (!controller.signal.aborted) {
        setLoadingApi(false);
      }
    }
  }, []);

  useEffect(() => {
    const shouldFetchApi = category === "all" || category === "api" || mappedQuery.length > 0;
    if (!shouldFetchApi) return;
    if (!mappedQuery) {
      loadApiMotifs("");
      setGridKey(`pat::${category}::default`);
      return;
    }
    const timer = window.setTimeout(() => {
      loadApiMotifs(mappedQuery);
      setGridKey(`pat::${category}::${mappedQuery}`);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [category, mappedQuery, loadApiMotifs]);

  useEffect(() => {
    if (category !== "api" && !mappedQuery) {
      setGridKey(`pat::${category}::${scaleId}`);
    }
  }, [category, scaleId, mappedQuery]);

  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  const showApiSection =
    category === "api" || category === "all" || (mappedQuery.length > 0 && filteredBuiltins.length < 4);

  const visibleApiIcons = useMemo(() => {
    if (!showApiSection) return [];
    return category === "api" ? apiIcons : apiIcons.slice(0, 12);
  }, [showApiSection, category, apiIcons]);

  const handleInsertBuiltin = (preset: BuiltinPatternPreset) => {
    const baseSize = Math.round(preset.tileSize * SCALE_MULT[scaleId] * Math.max(1, artboardWidth / 720));
    const uniqueId = `pat_${preset.id}_${Date.now().toString(36)}`;
    const svgBody = buildPatternMarkup({
      patternId: uniqueId,
      tileSize: baseSize,
      tileContent: preset.buildTileContent(baseSize),
    });
    onInsertPattern({
      name: `Pattern ${preset.name}`,
      svgBody,
      svgViewBox: `0 0 ${Math.max(1, Math.round(artboardWidth))} ${Math.max(1, Math.round(artboardHeight))}`,
      opacity,
    });
  };

  const handleInsertApiPattern = (icon: ResolvedVectorIcon) => {
    const baseSize = Math.round(44 * SCALE_MULT[scaleId] * Math.max(1, artboardWidth / 720));
    const uniqueId = `pat_${icon.prefix}_${icon.name.replace(/[^a-z0-9]/gi, "")}_${Date.now().toString(36)}`;
    const svgBody = buildPatternMarkup({
      patternId: uniqueId,
      tileSize: baseSize,
      tileContent: icon.body,
      layout,
      iconViewBox: icon.viewBox,
    });
    onInsertPattern({
      name: `Pattern ${icon.name.replace(/-/g, " ")}`,
      svgBody,
      svgViewBox: `0 0 ${Math.max(1, Math.round(artboardWidth))} ${Math.max(1, Math.round(artboardHeight))}`,
      opacity,
    });
  };

  const totalCount = filteredBuiltins.length + visibleApiIcons.length;

  return (
    <div className="space-y-3.5">
      {/* Search Bar */}
      <div className="relative">
        <Search size={14} className="pointer-events-none absolute left-3 top-2.5 text-sub" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari pattern (dot, grid, wave, star, daun...)"
          className="h-9 w-full rounded-lg border border-border bg-surface2/70 pl-9 pr-8 text-xs text-ink placeholder:text-sub/70 outline-none focus:border-brand"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
            title="Hapus pencarian"
          >
            <X size={13} />
          </button>
        )}
      </div>

      {/* Category Filter Buttons */}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { id: "all", label: "Semua" },
            { id: "dots", label: "Titik & Grid" },
            { id: "lines", label: "Garis & Ombak" },
            { id: "geo", label: "Geometris" },
            { id: "api", label: "Ikon API" },
          ] as const
        ).map((tab) => {
          const active = category === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`h-8 rounded-lg px-2.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                active ? "bg-brand text-white" : "bg-surface2 text-sub hover:text-ink"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Quick Pattern Topics */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_PATTERN_TOPICS.map((topic) => {
          const active = query.trim().toLowerCase() === topic.query;
          return (
            <button
              key={topic.label}
              type="button"
              onClick={() => setQuery(topic.query)}
              className={`h-7 rounded-lg border px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? "border-brand bg-brand/10 text-brand"
                  : "border-border bg-surface text-sub hover:border-sub hover:text-ink"
              }`}
            >
              {topic.label}
            </button>
          );
        })}
      </div>

      {/* Inline Pattern Controls (Ukuran / Opasitas / Susunan API) */}
      <div className="space-y-2 rounded-xl border border-border bg-surface2/45 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10.5px] font-semibold text-sub">Skala Tile</span>
          <div className="flex gap-1">
            {(
              [
                { id: "sm", label: "Kecil" },
                { id: "md", label: "Sedang" },
                { id: "lg", label: "Besar" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setScaleId(opt.id)}
                className={`h-6 rounded-md px-2 text-[10px] font-semibold transition-colors cursor-pointer ${
                  scaleId === opt.id ? "bg-ink text-surface" : "bg-surface text-sub hover:text-ink"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10.5px] font-semibold text-sub">Opasitas</span>
          <div className="flex gap-1">
            {OPACITY_CHOICES.map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setOpacity(val)}
                className={`h-6 rounded-md px-1.5 text-[10px] font-semibold tabular-nums transition-colors cursor-pointer ${
                  opacity === val ? "bg-ink text-surface" : "bg-surface text-sub hover:text-ink"
                }`}
              >
                {Math.round(val * 100)}%
              </button>
            ))}
          </div>
        </div>
        {showApiSection && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-semibold text-sub">Pola Ikon API</span>
            <div className="flex gap-1">
              {(
                [
                  { id: "grid", label: "Lurus" },
                  { id: "stagger", label: "Zigzag" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLayout(opt.id)}
                  className={`h-6 rounded-md px-2 text-[10px] font-semibold transition-colors cursor-pointer ${
                    layout === opt.id ? "bg-ink text-surface" : "bg-surface text-sub hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Header Count */}
      <div className="flex items-center justify-between text-[11px] text-sub">
        <span>Seamless Vector Pattern</span>
        <span className="tabular-nums">{totalCount} pola</span>
      </div>

      {/* Built-in Seamless Geometric Patterns */}
      {filteredBuiltins.length > 0 && (
        <div key={`geo-${gridKey}`} className="grid grid-cols-3 gap-2">
          {filteredBuiltins.map((preset, idx) => {
            const previewTile = Math.max(10, Math.round(preset.tileSize * SCALE_MULT[scaleId] * 0.7));
            const previewPatId = `prev_${preset.id}`;
            const markup = `<defs><pattern id="${previewPatId}" x="0" y="0" width="${previewTile}" height="${previewTile}" patternUnits="userSpaceOnUse">${preset.buildTileContent(previewTile)}</pattern></defs><rect width="100%" height="100%" fill="url(#${previewPatId})"/>`;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleInsertBuiltin(preset)}
                style={{ animationDelay: `${Math.min(idx, 14) * 14}ms` }}
                className="animate-icon-tile group flex flex-col overflow-hidden rounded-xl border border-border bg-surface text-left transition-colors hover:border-brand cursor-pointer"
                title={`Terapkan pattern "${preset.name}" ke seluruh artboard`}
              >
                <div className="relative h-14 w-full overflow-hidden bg-surface2/70 text-ink">
                  <svg
                    className="h-full w-full transition-transform duration-200 group-hover:scale-105"
                    style={{ opacity: Math.max(0.35, opacity) }}
                    dangerouslySetInnerHTML={{ __html: markup }}
                  />
                </div>
                <div className="border-t border-border px-2 py-1.5">
                  <span className="block truncate text-[10px] font-medium text-ink group-hover:text-brand">
                    {preset.name}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Iconify API Seamless Repeating Patterns */}
      {showApiSection && (
        <div className="space-y-2 border-t border-border pt-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-sub">
              Motif Pattern API {mappedQuery ? `("${mappedQuery}")` : "(Iconify)"}
            </span>
            {apiError && (
              <button
                type="button"
                onClick={() => loadApiMotifs(mappedQuery)}
                className="flex items-center gap-1 text-[10.5px] font-semibold text-brand hover:underline cursor-pointer"
              >
                <RefreshCw size={10} /> Muat Ulang
              </button>
            )}
          </div>

          {loadingApi && visibleApiIcons.length === 0 && (
            <div className="grid grid-cols-3 gap-2 animate-fadeIn">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-[78px] animate-pulse rounded-xl border border-border bg-surface2/80" />
              ))}
            </div>
          )}

          {visibleApiIcons.length > 0 && (
            <div
              key={`api-${gridKey}-${layout}-${scaleId}`}
              className={`grid grid-cols-3 gap-2 transition-opacity duration-200 ${
                loadingApi ? "opacity-55 pointer-events-none" : "opacity-100"
              }`}
            >
              {visibleApiIcons.map((icon, idx) => {
                const tileSize = Math.max(18, Math.round(24 * SCALE_MULT[scaleId]));
                const previewPatId = `prev_api_${icon.prefix}_${idx}`;
                const markup = buildPatternMarkup({
                  patternId: previewPatId,
                  tileSize,
                  tileContent: icon.body,
                  layout,
                  iconViewBox: icon.viewBox,
                });
                return (
                  <button
                    key={icon.id}
                    type="button"
                    onClick={() => handleInsertApiPattern(icon)}
                    style={{ animationDelay: `${Math.min(idx, 12) * 16}ms` }}
                    className="animate-icon-tile group flex flex-col overflow-hidden rounded-xl border border-border bg-surface text-left transition-colors hover:border-brand cursor-pointer"
                    title={`Buat wallpaper pattern dari "${icon.name}" (${icon.prefix})`}
                  >
                    <div className="relative h-14 w-full overflow-hidden bg-surface2/70 text-ink">
                      <svg
                        className="h-full w-full transition-transform duration-200 group-hover:scale-105"
                        style={{ opacity: Math.max(0.35, opacity) }}
                        dangerouslySetInnerHTML={{ __html: markup }}
                      />
                    </div>
                    <div className="border-t border-border px-2 py-1.5">
                      <span className="block truncate text-[10px] font-medium text-ink group-hover:text-brand">
                        {icon.name.replace(/-/g, " ")}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {!loadingApi && totalCount === 0 && (
        <div className="rounded-xl border border-border bg-surface2/50 p-5 text-center animate-fadeIn">
          <p className="text-xs font-semibold text-ink">Pattern tidak ditemukan</p>
          <p className="mt-1 text-[11px] text-sub">
            Coba kata kunci lain seperti "dot", "grid", "wave", "star", "ticket", atau "leaf".
          </p>
        </div>
      )}

      <p className="pb-2 text-center text-[10px] text-sub">
        {loadingApi
          ? "Memuat motif pattern dari API..."
          : "Klik pola untuk dipasang penuh ke artboard di belakang teks. Warna & opasitas bisa diubah kapan saja."}
      </p>
    </div>
  );
}
