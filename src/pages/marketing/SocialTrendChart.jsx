import { useEffect, useMemo, useRef, useState } from "react";
import {
  fmtCompact,
  fmtInt,
  fmtRangeLabel,
  fmtRate,
  summarizePosts,
} from "./socialAnalyticsUtils";

export default function SocialTrendChart({
  buckets = [],
  brands = [],
  metric = "er",
  interval = "Bulanan",
  emptyMessage = "Tidak ada titik data pada rentang tanggal yang dipilih.",
}) {
  const [hoverIndex, setHoverIndex] = useState(null);
  const [pointerPos, setPointerPos] = useState(null);
  const [hiddenBrandIds, setHiddenBrandIds] = useState(() => new Set());
  const boxRef = useRef(null);
  const tooltipRef = useRef(null);
  const [dims, setDims] = useState({ w: 760, h: 380 });

  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const nextW = Math.max(300, Math.round(rect.width));
      const nextH = Math.max(280, Math.round(rect.height));
      setDims((prev) =>
        Math.abs(prev.w - nextW) > 2 || Math.abs(prev.h - nextH) > 2
          ? { w: nextW, h: nextH }
          : prev
      );
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const toggleBrandVisibility = (id) => {
    setHiddenBrandIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const series = useMemo(() => {
    return brands.map((brand) => {
      const values = buckets.map((bucket) => {
        const subset = bucket.rows.filter(
          (p) => p.brand_id === brand.id || p.brand === brand.name
        );
        if (!subset.length) return null;
        const sum = summarizePosts(subset);
        return sum[metric] ?? null;
      });
      return {
        id: brand.id,
        name: brand.name,
        color: brand.color || "#6747c7",
        values,
      };
    });
  }, [buckets, brands, metric]);

  const visibleSeries = useMemo(
    () => series.filter((s) => !hiddenBrandIds.has(s.id)),
    [series, hiddenBrandIds]
  );

  const hasAnyDataPoint = useMemo(
    () => visibleSeries.some((s) => s.values.some((v) => typeof v === "number" && Number.isFinite(v))),
    [visibleSeries]
  );

  const maxVal = useMemo(() => {
    let m = 0;
    for (const s of visibleSeries) {
      for (const v of s.values) {
        if (typeof v === "number" && Number.isFinite(v) && v > m) m = v;
      }
    }
    if (m <= 0) return metric === "er" ? 0.1 : 10;
    return m * 1.12;
  }, [visibleSeries, metric]);

  const width = dims.w;
  const height = dims.h;
  const pad = { top: 18, right: 16, bottom: 30, left: 54 };
  const plotW = Math.max(80, width - pad.left - pad.right);
  const plotH = Math.max(120, height - pad.top - pad.bottom);

  const xFor = (idx) => {
    if (buckets.length <= 1) return pad.left + plotW / 2;
    return pad.left + (idx / (buckets.length - 1)) * plotW;
  };
  const yFor = (val) => {
    const ratio = Math.min(1, Math.max(0, val / maxVal));
    return pad.top + plotH - ratio * plotH;
  };

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
    val: t * maxVal,
    y: pad.top + plotH - t * plotH,
  }));

  const labelStep = Math.max(1, Math.ceil(buckets.length / Math.max(4, Math.floor(plotW / 72))));
  const fmtMetricVal = (v) => {
    if (v === null || v === undefined) return "—";
    return metric === "er" ? fmtRate(v) : fmtInt(v);
  };
  const fmtAxisVal = (v) => (metric === "er" ? `${(v * 100).toFixed(1)}%` : fmtCompact(v));

  const activeBucket = hoverIndex !== null ? buckets[hoverIndex] : null;
  const activeRows = useMemo(() => {
    if (hoverIndex === null) return [];
    return visibleSeries
      .map((s) => ({
        id: s.id,
        name: s.name,
        color: s.color,
        value: s.values[hoverIndex],
      }))
      .filter((item) => item.value !== null && item.value !== undefined)
      .sort((a, b) => b.value - a.value);
  }, [hoverIndex, visibleSeries]);

  const handlePointerMove = (e) => {
    const el = boxRef.current;
    if (!el || !buckets.length) return;
    const rect = el.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;
    if (relX < pad.left - 12 || relX > width - pad.right + 12 || relY < 0 || relY > height) {
      return;
    }
    setPointerPos({ x: relX, y: relY });
    if (buckets.length === 1) {
      setHoverIndex(0);
    } else {
      const ratio = Math.min(1, Math.max(0, (relX - pad.left) / Math.max(1, plotW)));
      const nearestIdx = Math.round(ratio * (buckets.length - 1));
      setHoverIndex(nearestIdx);
    }
  };

  const tooltipCoords = useMemo(() => {
    if (hoverIndex === null || !activeBucket) return null;
    const tipW = tooltipRef.current?.offsetWidth || 216;
    const tipH = tooltipRef.current?.offsetHeight || Math.max(76, 48 + activeRows.length * 22);
    const gap = 14;

    const anchorX = pointerPos?.x ?? xFor(hoverIndex);
    const fallbackY = activeRows.length
      ? yFor(activeRows[0].value)
      : pad.top + plotH * 0.35;
    const anchorY = pointerPos?.y ?? fallbackY;

    // Prefer right side of cursor; flip to left side if it would overflow right edge
    let left = anchorX + gap;
    if (left + tipW > width - 8) {
      left = anchorX - tipW - gap;
    }
    left = Math.max(8, Math.min(width - tipW - 8, left));

    // Align vertically right near the cursor, clamped inside chart box
    let top = anchorY - Math.min(36, tipH * 0.25);
    top = Math.max(6, Math.min(Math.max(6, height - tipH - 6), top));

    return { left: Math.round(left), top: Math.round(top) };
  }, [hoverIndex, activeBucket, activeRows, pointerPos, width, height, plotW, plotH, pad.left, pad.top, buckets.length, maxVal]);

  return (
    <div className="flex flex-1 flex-col gap-3 min-h-0">
      {/* Interactive brand legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs shrink-0">
        {series.map((s) => {
          const hidden = hiddenBrandIds.has(s.id);
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => toggleBrandVisibility(s.id)}
              className={`inline-flex items-center gap-1.5 font-semibold transition-opacity cursor-pointer whitespace-nowrap ${
                hidden ? "opacity-35 line-through text-sub" : "text-ink hover:opacity-80"
              }`}
              title={hidden ? `Tampilkan ${s.name}` : `Sembunyikan ${s.name}`}
            >
              <span
                className="h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: s.color }}
              />
              <span>{s.name}</span>
            </button>
          );
        })}
        <span className="ml-auto text-[11px] text-sub tabular-nums">
          Interval: {interval}
        </span>
      </div>

      {/* Responsive full-height SVG Chart */}
      <div
        ref={boxRef}
        className="relative flex-1 min-h-[300px] lg:min-h-[360px] w-full select-none"
        onMouseMove={handlePointerMove}
        onMouseLeave={() => {
          setHoverIndex(null);
          setPointerPos(null);
        }}
      >
        {!buckets.length || !hasAnyDataPoint ? (
          <div className="flex h-full min-h-[300px] items-center justify-center rounded-xl border border-dashed border-border bg-surface2/40 px-4 text-center text-xs text-sub">
            {emptyMessage}
          </div>
        ) : (
          <svg
            width="100%"
            height="100%"
            viewBox={`0 0 ${width} ${height}`}
            className="block w-full h-full overflow-visible"
            role="img"
            aria-label="Grafik tren performa Instagram"
          >
            {/* Horizontal grid lines */}
            {yTicks.map((tick, idx) => (
              <g key={idx}>
                <line
                  x1={pad.left}
                  x2={width - pad.right}
                  y1={tick.y}
                  y2={tick.y}
                  stroke="var(--c-border)"
                  strokeDasharray={idx === 0 ? undefined : "3 4"}
                  strokeWidth={1}
                />
                <text
                  x={pad.left - 8}
                  y={tick.y + 4}
                  textAnchor="end"
                  fill="var(--c-muted)"
                  fontSize="11"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {fmtAxisVal(tick.val)}
                </text>
              </g>
            ))}

            {/* X-axis labels */}
            {buckets.map((b, idx) => {
              const show = idx % labelStep === 0 || idx === buckets.length - 1;
              if (!show) return null;
              return (
                <text
                  key={`${b.start}-${idx}`}
                  x={xFor(idx)}
                  y={height - 8}
                  textAnchor={
                    idx === 0 ? "start" : idx === buckets.length - 1 ? "end" : "middle"
                  }
                  fill="var(--c-muted)"
                  fontSize="11"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {b.label}
                </text>
              );
            })}

            {/* Hover vertical guideline */}
            {hoverIndex !== null && (
              <line
                x1={xFor(hoverIndex)}
                x2={xFor(hoverIndex)}
                y1={pad.top}
                y2={pad.top + plotH}
                stroke="var(--c-muted)"
                strokeOpacity={0.35}
                strokeDasharray="3 3"
                strokeWidth={1.25}
              />
            )}

            {/* Lines & Points per brand */}
            {visibleSeries.map((s) => {
              const segments = [];
              let cur = [];
              s.values.forEach((v, idx) => {
                if (typeof v === "number" && Number.isFinite(v)) {
                  cur.push({ idx, x: xFor(idx), y: yFor(v), v });
                } else if (cur.length) {
                  segments.push(cur);
                  cur = [];
                }
              });
              if (cur.length) segments.push(cur);

              const isSingleBrand = visibleSeries.length === 1;

              return (
                <g key={s.id}>
                  {segments.map((seg, sIdx) => {
                    const d = seg
                      .map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
                      .join(" ");
                    const areaD =
                      isSingleBrand && seg.length > 1
                        ? `${d} L${seg[seg.length - 1].x.toFixed(1)},${(pad.top + plotH).toFixed(1)} L${seg[0].x.toFixed(1)},${(pad.top + plotH).toFixed(1)} Z`
                        : null;

                    return (
                      <g key={sIdx}>
                        {areaD && (
                          <path
                            d={areaD}
                            fill={s.color}
                            fillOpacity={0.1}
                          />
                        )}
                        {seg.length > 1 && (
                          <path
                            d={d}
                            fill="none"
                            stroke={s.color}
                            strokeWidth={2.25}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        )}
                        {seg.map((pt) => {
                          const isHovered = hoverIndex === pt.idx;
                          const showDot = isHovered || seg.length === 1 || buckets.length <= 14;
                          if (!showDot) return null;
                          return (
                            <circle
                              key={pt.idx}
                              cx={pt.x}
                              cy={pt.y}
                              r={isHovered ? 4.5 : 3}
                              fill={s.color}
                              stroke="var(--c-surface)"
                              strokeWidth={1.75}
                            />
                          );
                        })}
                      </g>
                    );
                  })}
                </g>
              );
            })}

            {/* Invisible hover columns for crisp pointer interaction */}
            {buckets.map((b, idx) => {
              const xCenter = xFor(idx);
              const colW = buckets.length <= 1 ? plotW : plotW / (buckets.length - 1);
              const xStart = Math.max(pad.left, xCenter - colW / 2);
              const xEnd = Math.min(width - pad.right, xCenter + colW / 2);
              return (
                <rect
                  key={`hit-${idx}`}
                  x={xStart}
                  y={pad.top}
                  width={Math.max(8, xEnd - xStart)}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHoverIndex(idx)}
                  onClick={(e) => {
                    const el = boxRef.current;
                    if (el) {
                      const rect = el.getBoundingClientRect();
                      setPointerPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
                    }
                    setHoverIndex((prev) => (prev === idx ? null : idx));
                  }}
                  className="cursor-crosshair"
                />
              );
            })}
          </svg>
        )}

        {/* Floating Tooltip — follows cursor closely with auto-flip & edge clamping */}
        {activeBucket && hasAnyDataPoint && tooltipCoords && (
          <div
            ref={tooltipRef}
            className="pointer-events-none absolute z-30 min-w-[200px] max-w-[250px] rounded-xl border border-border bg-surface p-3.5 shadow-xl"
            style={{
              backgroundColor: "var(--c-surface)",
              left: `${tooltipCoords.left}px`,
              top: `${tooltipCoords.top}px`,
            }}
          >
            <div className="text-[11px] font-bold text-ink mb-1.5 tabular-nums">
              {fmtRangeLabel(activeBucket.start, activeBucket.end)}
            </div>
            {activeRows.length === 0 ? (
              <div className="text-[11px] text-sub">Belum ada postingan di periode ini</div>
            ) : (
              <div className="space-y-1">
                {activeRows.map((row) => (
                  <div
                    key={row.id}
                    className="flex items-center justify-between gap-3 text-[11px]"
                  >
                    <span className="inline-flex items-center gap-1.5 text-sub truncate">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: row.color }}
                      />
                      <span className="truncate">{row.name}</span>
                    </span>
                    <span className="font-bold text-ink tabular-nums shrink-0">
                      {fmtMetricVal(row.value)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
