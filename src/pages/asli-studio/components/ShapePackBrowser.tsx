import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, Search, X } from "lucide-react";
import {
  fetchIconVectorsBatch,
  fetchJsonWithFailover,
  getCachedVectorsForIds,
  searchResultCache,
  type ResolvedVectorIcon,
} from "./IconPackBrowser";

interface ShapePackMeta {
  id: "all" | "geo" | "badge" | "organic" | "callout" | "frame";
  label: string;
  countHint: string;
  prefixes: string;
  defaultQuery: string;
  defaults: string[];
}

const SHAPE_PACKS: ShapePackMeta[] = [
  {
    id: "all",
    label: "Semua",
    countHint: "Ribuan bentuk",
    prefixes: "mdi,bxs,ph,solar,fa6-solid,fluent,octicon",
    defaultQuery: "",
    defaults: [
      "mdi:hexagon",
      "mdi:pentagon",
      "mdi:octagon",
      "mdi:triangle",
      "mdi:rhombus",
      "mdi:star-four-points",
      "mdi:decagram",
      "mdi:shield",
      "mdi:heart",
      "mdi:cloud",
      "mdi:seal",
      "mdi:label",
      "mdi:ticket",
      "mdi:message",
      "mdi:crown",
      "mdi:lightning-bolt",
      "mdi:leaf",
      "mdi:water",
      "mdi:flower",
      "mdi:fire",
      "mdi:diamond-stone",
      "mdi:bookmark",
      "mdi:flag",
      "mdi:tag",
      "ph:seal-fill",
      "ph:star-four-fill",
      "ph:shield-fill",
      "ph:hexagon-fill",
      "ph:chat-teardrop-fill",
      "ph:sparkle-fill",
    ],
  },
  {
    id: "geo",
    label: "Geometri",
    countHint: "Poligon & 3D",
    prefixes: "mdi,bxs,ph,tabler",
    defaultQuery: "hexagon",
    defaults: [
      "mdi:square",
      "mdi:square-rounded",
      "mdi:circle",
      "mdi:triangle",
      "mdi:rhombus",
      "mdi:pentagon",
      "mdi:hexagon",
      "mdi:heptagon",
      "mdi:octagon",
      "mdi:decagram",
      "mdi:star",
      "mdi:star-four-points",
      "mdi:star-three-points",
      "mdi:star-circle",
      "mdi:cube",
      "mdi:cylinder",
      "mdi:pyramid",
      "mdi:cone",
      "mdi:shape",
      "mdi:shape-plus",
      "mdi:vector-square",
      "mdi:vector-triangle",
      "mdi:vector-polygon",
      "mdi:diamond",
    ],
  },
  {
    id: "badge",
    label: "Badge",
    countHint: "Segel & pita",
    prefixes: "mdi,ph,solar,fa6-solid,bxs",
    defaultQuery: "badge",
    defaults: [
      "mdi:decagram",
      "mdi:decagram-outline",
      "mdi:seal",
      "mdi:seal-variant",
      "mdi:check-decagram",
      "mdi:certificate",
      "mdi:medal",
      "mdi:ribbon",
      "mdi:bookmark",
      "mdi:tag",
      "mdi:label",
      "mdi:crown",
      "mdi:trophy",
      "mdi:shield",
      "mdi:shield-star",
      "mdi:ticket",
      "mdi:ticket-percent",
      "mdi:sticker",
      "mdi:new-box",
      "ph:seal-fill",
      "ph:seal-check-fill",
      "ph:certificate-fill",
      "ph:rosette-fill",
      "bxs:badge",
    ],
  },
  {
    id: "organic",
    label: "Organik",
    countHint: "Awan, hati & daun",
    prefixes: "mdi,ph,fa6-solid,solar,bxs",
    defaultQuery: "cloud",
    defaults: [
      "mdi:cloud",
      "mdi:heart",
      "mdi:water",
      "mdi:leaf",
      "mdi:flower",
      "mdi:flower-tulip",
      "mdi:fire",
      "mdi:lightning-bolt",
      "mdi:weather-sunny",
      "mdi:moon-waning-crescent",
      "mdi:star-four-points",
      "mdi:creation",
      "mdi:clover",
      "mdi:sprout",
      "mdi:waves",
      "mdi:grain",
      "mdi:blur",
      "ph:sparkle-fill",
      "ph:drop-fill",
      "ph:leaf-fill",
      "ph:cloud-fill",
      "ph:flame-fill",
      "ph:planet-fill",
      "fa6-solid:burst",
    ],
  },
  {
    id: "callout",
    label: "Bubble",
    countHint: "Chat & panah",
    prefixes: "mdi,ph,fa6-solid,bxs",
    defaultQuery: "arrow",
    defaults: [
      "mdi:message",
      "mdi:message-outline",
      "mdi:chat",
      "mdi:comment",
      "mdi:thought-bubble",
      "mdi:forum",
      "mdi:format-quote-open",
      "mdi:format-quote-close",
      "mdi:arrow-right-bold",
      "mdi:arrow-left-bold",
      "mdi:arrow-up-bold",
      "mdi:arrow-down-bold",
      "mdi:arrow-top-right-bold-outline",
      "mdi:chevron-right-circle",
      "mdi:cursor-default",
      "mdi:navigation",
      "mdi:flag",
      "mdi:flag-variant",
      "mdi:bullhorn",
      "mdi:pin",
      "ph:chat-teardrop-fill",
      "ph:chat-circle-dots-fill",
      "ph:arrow-fat-right-fill",
      "ph:cursor-fill",
    ],
  },
  {
    id: "frame",
    label: "Frame",
    countHint: "Bingkai & dekor",
    prefixes: "mdi,ph,tabler,fluent",
    defaultQuery: "frame",
    defaults: [
      "mdi:square-outline",
      "mdi:square-rounded-outline",
      "mdi:circle-outline",
      "mdi:hexagon-outline",
      "mdi:octagon-outline",
      "mdi:rhombus-outline",
      "mdi:triangle-outline",
      "mdi:heart-outline",
      "mdi:shield-outline",
      "mdi:ticket-outline",
      "mdi:card-outline",
      "mdi:crop-free",
      "mdi:scan-helper",
      "mdi:border-all-variant",
      "mdi:border-outside",
      "mdi:code-brackets",
      "mdi:code-braces",
      "mdi:minus",
      "mdi:dots-horizontal",
      "mdi:dots-grid",
      "mdi:view-grid-outline",
      "mdi:checkerboard",
      "ph:frame-corners-bold",
      "ph:bounding-box-bold",
    ],
  },
];

const QUICK_SHAPE_TOPICS: Array<{ label: string; query: string }> = [
  { label: "Populer", query: "" },
  { label: "Bintang", query: "star" },
  { label: "Segitiga", query: "triangle" },
  { label: "Segel", query: "seal" },
  { label: "Perisai", query: "shield" },
  { label: "Hati", query: "heart" },
  { label: "Awan", query: "cloud" },
  { label: "Pita", query: "ribbon" },
  { label: "Panah", query: "arrow" },
  { label: "Sparkle", query: "sparkle" },
  { label: "Bubble", query: "bubble" },
];

const ID_TO_EN_SHAPE_MAP: Record<string, string> = {
  segitiga: "triangle",
  kotak: "square",
  persegi: "square",
  lingkaran: "circle",
  bulat: "circle",
  oval: "ellipse",
  bintang: "star",
  hati: "heart",
  awan: "cloud",
  pita: "ribbon",
  perisai: "shield",
  tameng: "shield",
  berlian: "diamond",
  ketupat: "rhombus",
  panah: "arrow",
  gelembung: "bubble",
  mahkota: "crown",
  daun: "leaf",
  bunga: "flower",
  api: "fire",
  petir: "lightning",
  tetes: "drop",
  air: "water",
  label: "tag",
  segel: "seal",
  bingkai: "frame",
  tiket: "ticket",
  bendera: "flag",
  medali: "medal",
  piala: "trophy",
  kutip: "quote",
  kilau: "sparkle",
  bulan: "moon",
  matahari: "sun",
  kubus: "cube",
  piramida: "pyramid",
  silinder: "cylinder",
  "segi lima": "pentagon",
  "segi enam": "hexagon",
  "segi delapan": "octagon",
  poligon: "polygon",
};

const OFFLINE_FALLBACK_SHAPES: ResolvedVectorIcon[] = [
  {
    id: "mdi:hexagon",
    prefix: "mdi",
    name: "hexagon",
    viewBox: "0 0 24 24",
    body: '<path fill="currentColor" d="M21 16.5c0 .38-.21.71-.53.88l-7.9 4.44c-.16.12-.36.18-.57.18s-.41-.06-.57-.18l-7.9-4.44A.99.99 0 0 1 3 16.5v-9c0-.38.21-.71.53-.88l7.9-4.44c.16-.12.36-.18.57-.18s.41.06.57.18l7.9 4.44c.32.17.53.5.53.88z"/>',
  },
  {
    id: "mdi:triangle",
    prefix: "mdi",
    name: "triangle",
    viewBox: "0 0 24 24",
    body: '<path fill="currentColor" d="M1 21h22L12 2"/>',
  },
  {
    id: "mdi:rhombus",
    prefix: "mdi",
    name: "rhombus",
    viewBox: "0 0 24 24",
    body: '<path fill="currentColor" d="m21.5 10.8l-8.3-8.3c-.7-.7-1.7-.7-2.4 0l-8.3 8.3c-.7.7-.7 1.7 0 2.4l8.3 8.3c.7.7 1.7.7 2.4 0l8.3-8.3c.6-.7.6-1.7 0-2.4"/>',
  },
  {
    id: "mdi:star-four-points",
    prefix: "mdi",
    name: "star-four-points",
    viewBox: "0 0 24 24",
    body: '<path fill="currentColor" d="M12 1L9 9l-8 3l8 3l3 8l3-8l8-3l-8-3z"/>',
  },
  {
    id: "mdi:shield",
    prefix: "mdi",
    name: "shield",
    viewBox: "0 0 24 24",
    body: '<path fill="currentColor" d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12c5.16-1.26 9-6.45 9-12V5z"/>',
  },
  {
    id: "mdi:heart",
    prefix: "mdi",
    name: "heart",
    viewBox: "0 0 24 24",
    body: '<path fill="currentColor" d="m12 21.35l-1.45-1.32C5.4 15.36 2 12.27 2 8.5C2 5.41 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.08C13.09 3.81 14.76 3 16.5 3C19.58 3 22 5.41 22 8.5c0 3.77-3.4 6.86-8.55 11.53z"/>',
  },
  {
    id: "mdi:cloud",
    prefix: "mdi",
    name: "cloud",
    viewBox: "0 0 24 24",
    body: '<path fill="currentColor" d="M6.5 20Q4.22 20 2.61 18.43T1 14.5q0-1.95 1.17-3.48t3.08-1.95q.63-2.3 2.5-3.69T12 4q2.93 0 4.96 2.04T19 11q1.73.2 2.86 1.5t1.14 3q0 1.88-1.31 3.19T18.5 20z"/>',
  },
  {
    id: "mdi:decagram",
    prefix: "mdi",
    name: "decagram",
    viewBox: "0 0 24 24",
    body: '<path fill="currentColor" d="M23 12l-2.44-2.78l.34-3.68l-3.61-.82l-1.89-3.18L12 3L8.6 1.54L6.71 4.72l-3.61.81l.34 3.68L1 12l2.44 2.78l-.34 3.69l3.61.82l1.89 3.18L12 21l3.4 1.46l1.89-3.18l3.61-.82l-.34-3.68z"/>',
  },
];

function normalizeShapeQuery(raw: string): string {
  const clean = raw.trim().toLowerCase();
  if (!clean) return "";
  if (ID_TO_EN_SHAPE_MAP[clean]) return ID_TO_EN_SHAPE_MAP[clean];
  for (const [idWord, enWord] of Object.entries(ID_TO_EN_SHAPE_MAP)) {
    if (clean === idWord || clean.startsWith(`${idWord} `)) {
      return clean.replace(idWord, enWord);
    }
  }
  return clean;
}

export interface ShapePackBrowserProps {
  onInsertShape: (payload: { body: string; viewBox: string; name: string }) => void;
}

export default function ShapePackBrowser({ onInsertShape }: ShapePackBrowserProps) {
  const [selectedPack, setSelectedPack] = useState<ShapePackMeta["id"]>("all");
  const [query, setQuery] = useState("");
  const [shapes, setShapes] = useState<ResolvedVectorIcon[]>(() => {
    const { cached } = getCachedVectorsForIds(SHAPE_PACKS[0].defaults);
    return cached.length > 0 ? cached : OFFLINE_FALLBACK_SHAPES;
  });
  const [loading, setLoading] = useState(false);
  const [usingFallback, setUsingFallback] = useState(false);
  const [gridKey, setGridKey] = useState("shape::all::init");
  const abortRef = useRef<AbortController | null>(null);

  const activePack = useMemo(
    () => SHAPE_PACKS.find((p) => p.id === selectedPack) || SHAPE_PACKS[0],
    [selectedPack]
  );

  const loadShapes = useCallback(async (rawSearch: string, pack: ShapePackMeta) => {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const mapped = normalizeShapeQuery(rawSearch);
    const nextGridKey = `shape::${pack.id}::${mapped}`;
    setUsingFallback(false);

    if (!mapped) {
      const { cached, missingCount } = getCachedVectorsForIds(pack.defaults);
      if (cached.length > 0) {
        setShapes(cached);
        setGridKey(nextGridKey);
      }
      if (missingCount === 0 && cached.length > 0) {
        setLoading(false);
        return;
      }
    } else {
      const cacheKey = `shape::${pack.id}::${mapped}`;
      if (searchResultCache.has(cacheKey)) {
        const cachedIds = searchResultCache.get(cacheKey)!;
        const { cached, missingCount } = getCachedVectorsForIds(cachedIds);
        if (cached.length > 0 || cachedIds.length === 0) {
          setShapes(cached);
          setGridKey(nextGridKey);
        }
        if (missingCount === 0) {
          setLoading(false);
          return;
        }
      }
    }

    setLoading(true);
    try {
      let shapeIds: string[] = pack.defaults;
      if (mapped) {
        const cacheKey = `shape::${pack.id}::${mapped}`;
        if (searchResultCache.has(cacheKey)) {
          shapeIds = searchResultCache.get(cacheKey)!;
        } else {
          const json = await fetchJsonWithFailover(
            `/search?query=${encodeURIComponent(mapped)}&prefixes=${encodeURIComponent(pack.prefixes)}&limit=64`,
            controller.signal
          );
          shapeIds = Array.isArray(json?.icons) ? json.icons : [];
          searchResultCache.set(cacheKey, shapeIds);
        }
      }

      if (shapeIds.length === 0) {
        setShapes([]);
        setGridKey(nextGridKey);
        setLoading(false);
        return;
      }

      const vectors = await fetchIconVectorsBatch(shapeIds, controller.signal);
      if (controller.signal.aborted) return;

      if (vectors.length > 0) {
        setShapes(vectors);
        setGridKey(nextGridKey);
      } else {
        const local = mapped
          ? OFFLINE_FALLBACK_SHAPES.filter((s) => s.name.toLowerCase().includes(mapped))
          : OFFLINE_FALLBACK_SHAPES;
        setShapes(local);
        setGridKey(nextGridKey);
        setUsingFallback(true);
      }
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      const local = mapped
        ? OFFLINE_FALLBACK_SHAPES.filter((s) => s.name.toLowerCase().includes(mapped))
        : OFFLINE_FALLBACK_SHAPES;
      setShapes(local);
      setGridKey(nextGridKey);
      setUsingFallback(true);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const mapped = normalizeShapeQuery(query);
    if (!mapped) {
      loadShapes(query, activePack);
      return;
    }
    const timer = window.setTimeout(() => loadShapes(query, activePack), 160);
    return () => window.clearTimeout(timer);
  }, [query, activePack, loadShapes]);

  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  return (
    <div className="space-y-3 border-t border-border pt-3.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold text-sub">Bentuk Vektor API</p>
        <span className="text-[10.5px] text-sub tabular-nums">{shapes.length} bentuk</span>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search size={14} className="pointer-events-none absolute left-3 top-2.5 text-sub" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari bentuk (bintang, segitiga, segel, awan...)"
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

      {/* Pack Filter Buttons */}
      <div className="flex flex-wrap gap-1.5">
        {SHAPE_PACKS.map((pack) => {
          const active = selectedPack === pack.id;
          return (
            <button
              key={pack.id}
              type="button"
              onClick={() => setSelectedPack(pack.id)}
              className={`h-8 rounded-lg px-2.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                active ? "bg-brand text-white" : "bg-surface2 text-sub hover:text-ink"
              }`}
              title={`${pack.label} · ${pack.countHint}`}
            >
              {pack.label}
            </button>
          );
        })}
      </div>

      {/* Quick Topics */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_SHAPE_TOPICS.map((topic) => {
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

      {usingFallback && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface2/70 px-3 py-2 text-[11px] text-sub">
          <span>Menampilkan bentuk lokal.</span>
          <button
            type="button"
            onClick={() => loadShapes(query, activePack)}
            className="flex items-center gap-1 font-semibold text-brand hover:underline cursor-pointer"
          >
            <RefreshCw size={11} /> Muat Ulang
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && shapes.length === 0 && (
        <div className="grid grid-cols-4 gap-2 animate-fadeIn">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="h-14 animate-pulse rounded-xl border border-border bg-surface2/80" />
          ))}
        </div>
      )}

      {/* Empty Result */}
      {!loading && shapes.length === 0 && (
        <div className="rounded-xl border border-border bg-surface2/50 p-4 text-center animate-fadeIn">
          <p className="text-xs font-semibold text-ink">Bentuk tidak ditemukan</p>
          <p className="mt-1 text-[11px] text-sub">
            Coba kata kunci lain seperti "star", "ribbon", "shield", atau pilih "Semua".
          </p>
        </div>
      )}

      {/* Grid with Staggered Fade-In */}
      {shapes.length > 0 && (
        <>
          <div
            key={gridKey}
            className={`grid grid-cols-4 gap-2 transition-opacity duration-200 ${
              loading ? "opacity-55 pointer-events-none" : "opacity-100"
            }`}
          >
            {shapes.map((shape, idx) => (
              <button
                key={shape.id}
                type="button"
                onClick={() =>
                  onInsertShape({
                    body: shape.body,
                    viewBox: shape.viewBox,
                    name: `${shape.name.replace(/-/g, " ")} (${shape.prefix})`,
                  })
                }
                style={{ animationDelay: `${Math.min(idx, 15) * 14}ms` }}
                className="animate-icon-tile group flex h-14 flex-col items-center justify-center gap-1 rounded-xl border border-border bg-surface2/60 p-2 text-ink transition-colors hover:border-brand hover:bg-surface2 cursor-pointer"
                title={`${shape.name} (${shape.prefix}) — klik untuk menambahkan ke artboard`}
              >
                <svg
                  viewBox={shape.viewBox}
                  preserveAspectRatio="xMidYMid meet"
                  shapeRendering="geometricPrecision"
                  className="h-6 w-6 shrink-0 transition-transform group-hover:scale-110"
                  fill="currentColor"
                  dangerouslySetInnerHTML={{ __html: shape.body }}
                />
                <span className="max-w-full truncate text-[9px] text-sub group-hover:text-ink">
                  {shape.name.split("-").slice(0, 2).join(" ")}
                </span>
              </button>
            ))}
          </div>
          <p className="pb-1 text-center text-[10px] text-sub">
            {loading ? "Memuat bentuk terbaru..." : "Klik bentuk untuk masuk ke artboard, lalu atur warna solid/gradasi di kanan."}
          </p>
        </>
      )}
    </div>
  );
}
