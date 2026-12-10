import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BarChart3 } from "lucide-react";
import { formatIdrCompact } from "./marketingUtils";

function resampleArray(arr, count = 48) {
  if (!arr || arr.length === 0) return Array(count).fill(0);
  if (arr.length === 1) return Array(count).fill(arr[0]);
  const out = new Array(count);
  const last = arr.length - 1;
  for (let i = 0; i < count; i++) {
    const t = (i / (count - 1)) * last;
    const idx = Math.floor(t);
    const frac = t - idx;
    const a = arr[idx];
    const b = arr[Math.min(last, idx + 1)];
    out[i] = a + (b - a) * frac;
  }
  return out;
}

function buildMonotonePath(points) {
  if (!points || points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  const n = points.length;
  const dx = [];
  const dy = [];
  const m = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = points[i + 1].x - points[i].x;
    dy[i] = points[i + 1].y - points[i].y;
    m[i] = dx[i] === 0 ? 0 : dy[i] / dx[i];
  }
  const tangents = new Array(n);
  tangents[0] = m[0];
  tangents[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) tangents[i] = 0;
    else tangents[i] = (m[i - 1] + m[i]) / 2;
  }
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / m[i];
      const b = tangents[i + 1] / m[i];
      const s = a * a + b * b;
      if (s > 9) {
        const t = 3 / Math.sqrt(s);
        tangents[i] = t * a * m[i];
        tangents[i + 1] = t * b * m[i];
      }
    }
  }
  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const seg = dx[i] / 3;
    const cp1x = points[i].x + seg;
    const cp1y = points[i].y + tangents[i] * seg;
    const cp2x = points[i + 1].x - seg;
    const cp2y = points[i + 1].y - tangents[i + 1] * seg;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${points[i + 1].x.toFixed(2)} ${points[i + 1].y.toFixed(2)}`;
  }
  return d;
}

const SAMPLE_COUNT = 48;
const H = 236;
const PAD_L = 44;
const PAD_R = 16;
const PAD_T = 14;
const PAD_B = 30;

export default function MarketingTrendChart({ series = [], metricMode = "revenue_spend" }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const containerRef = useRef(null);
  const [chartW, setChartW] = useState(760);

  // Measure real container width so the SVG fills 100% edge-to-edge without side letterboxing
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateWidth = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 120) {
        setChartW(Math.max(320, Math.round(w)));
      }
    };
    updateWidth();
    if (typeof ResizeObserver === "function") {
      const ro = new ResizeObserver(updateWidth);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", updateWidth);
    return () => window.removeEventListener("resize", updateWidth);
  }, []);

  const normalized = useMemo(() => {
    const safe = Array.isArray(series) && series.length > 0 ? series : [];
    const primaryRaw = safe.map((p) => (metricMode === "leads" ? Number(p.leads || 0) : Number(p.revenue || 0)));
    const secondaryRaw = safe.map((p) => (metricMode === "leads" ? Number(p.clicks || 0) / 50 : Number(p.spend || 0)));
    const hasAnyValue =
      safe.length > 0 &&
      (primaryRaw.some((v) => v > 0) || (metricMode === "revenue_spend" && secondaryRaw.some((v) => v > 0)));
    const maxVal = Math.max(1, ...primaryRaw, ...(metricMode === "revenue_spend" ? secondaryRaw : [0])) * 1.12;
    return {
      safe,
      hasAnyValue,
      maxVal,
      primaryResampled: resampleArray(primaryRaw.map((v) => v / maxVal), SAMPLE_COUNT),
      secondaryResampled: resampleArray(secondaryRaw.map((v) => v / maxVal), SAMPLE_COUNT),
    };
  }, [series, metricMode]);

  const animRef = useRef({
    p: normalized.primaryResampled,
    s: normalized.secondaryResampled,
  });
  const [rendered, setRendered] = useState(() => ({
    p: normalized.primaryResampled,
    s: normalized.secondaryResampled,
  }));

  useLayoutEffect(() => {
    const fromP = animRef.current.p.slice();
    const fromS = animRef.current.s.slice();
    const toP = normalized.primaryResampled;
    const toS = normalized.secondaryResampled;
    const start = performance.now();
    const duration = 320;
    let rafId = 0;

    const tick = (now) => {
      const raw = Math.min(1, (now - start) / duration);
      const ease = 1 - Math.pow(1 - raw, 3);
      const nextP = new Array(SAMPLE_COUNT);
      const nextS = new Array(SAMPLE_COUNT);
      for (let i = 0; i < SAMPLE_COUNT; i++) {
        nextP[i] = fromP[i] + (toP[i] - fromP[i]) * ease;
        nextS[i] = fromS[i] + (toS[i] - fromS[i]) * ease;
      }
      animRef.current = { p: nextP, s: nextS };
      setRendered({ p: nextP, s: nextS });
      if (raw < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [normalized.primaryResampled, normalized.secondaryResampled]);

  useEffect(() => {
    setHoverIdx(null);
  }, [series, metricMode]);

  if (!normalized.hasAnyValue) {
    return (
      <div
        ref={containerRef}
        className="flex h-[220px] sm:h-[236px] w-full flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface2/35 px-4 text-center"
      >
        <BarChart3 size={24} className="text-sub/70 mb-2" />
        <p className="text-sm font-semibold text-ink">Belum ada data tren performa marketing</p>
        <p className="mt-1 text-xs text-sub max-w-sm">
          Tambahkan kampanye iklan di tab Paid Ads atau catat lead marketing baru untuk mulai memantau grafik tren.
        </p>
      </div>
    );
  }

  const plotW = Math.max(120, chartW - PAD_L - PAD_R);
  const plotH = H - PAD_T - PAD_B;
  const baseY = PAD_T + plotH;

  const toPoints = (ratios) =>
    ratios.map((r, i) => ({
      x: PAD_L + (i / (SAMPLE_COUNT - 1)) * plotW,
      y: baseY - Math.max(0, Math.min(1, r)) * plotH,
    }));

  const pPts = toPoints(rendered.p);
  const sPts = toPoints(rendered.s);
  const pLine = buildMonotonePath(pPts);
  const pArea = pLine ? `${pLine} L ${pPts[pPts.length - 1].x.toFixed(2)} ${baseY} L ${pPts[0].x.toFixed(2)} ${baseY} Z` : "";
  const sLine = metricMode === "revenue_spend" ? buildMonotonePath(sPts) : "";

  const ticks = [0, 0.33, 0.66, 1];
  const nPoints = normalized.safe.length;
  const activePoint = hoverIdx !== null && normalized.safe[hoverIdx] ? normalized.safe[hoverIdx] : null;
  const activeX =
    hoverIdx !== null && nPoints > 1
      ? PAD_L + (hoverIdx / (nPoints - 1)) * plotW
      : PAD_L + plotW / 2;

  const formatYAxis = (v) => {
    if (metricMode === "leads") return Math.round(v).toLocaleString("id-ID");
    if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1)}M`;
    if (v >= 1_000_000) return `${Math.round(v / 1_000_000)}Jt`;
    if (v >= 1_000) return `${Math.round(v / 1_000)}rb`;
    return String(Math.round(v));
  };

  return (
    <div ref={containerRef} className="relative w-full select-none">
      <svg
        viewBox={`0 0 ${chartW} ${H}`}
        width="100%"
        height={H}
        className="block w-full overflow-visible"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="mktPrimaryFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={metricMode === "leads" ? "#2563EB" : "#FF5364"} stopOpacity="0.22" />
            <stop offset="100%" stopColor={metricMode === "leads" ? "#2563EB" : "#FF5364"} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {ticks.map((t) => {
          const y = baseY - t * plotH;
          return (
            <g key={t}>
              <line
                x1={PAD_L}
                x2={chartW - PAD_R}
                y1={y}
                y2={y}
                stroke="currentColor"
                className="text-border"
                strokeDasharray={t === 0 ? undefined : "3 4"}
                strokeWidth="1"
              />
              <text
                x={PAD_L - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-sub text-[11px] font-medium tabular-nums"
              >
                {formatYAxis(normalized.maxVal * t)}
              </text>
            </g>
          );
        })}

        {pArea && <path d={pArea} fill="url(#mktPrimaryFill)" />}
        {pLine && (
          <path
            d={pLine}
            fill="none"
            stroke={metricMode === "leads" ? "#2563EB" : "#FF5364"}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        )}
        {sLine && (
          <path
            d={sLine}
            fill="none"
            stroke="#0EA5E9"
            strokeWidth="2"
            strokeDasharray="5 4"
            strokeLinecap="round"
          />
        )}

        {/* X-Axis Labels + Interactive Hover Columns */}
        {normalized.safe.map((pt, idx) => {
          const x = nPoints > 1 ? PAD_L + (idx / (nPoints - 1)) * plotW : PAD_L + plotW / 2;
          const colW = nPoints > 1 ? plotW / nPoints : plotW;
          const maxLabels = chartW < 460 ? 5 : 8;
          const showLabel = nPoints <= maxLabels || idx % 2 === 0 || idx === nPoints - 1;
          const anchor = idx === 0 ? "start" : idx === nPoints - 1 ? "end" : "middle";
          const pVal = metricMode === "leads" ? Number(pt.leads || 0) : Number(pt.revenue || 0);
          const py = baseY - (pVal / normalized.maxVal) * plotH;
          const sy = baseY - (Number(pt.spend || 0) / normalized.maxVal) * plotH;
          const isHovered = hoverIdx === idx;

          return (
            <g key={`${pt.label}_${idx}`}>
              {isHovered && (
                <>
                  <line
                    x1={x}
                    x2={x}
                    y1={PAD_T}
                    y2={baseY}
                    stroke="currentColor"
                    className="text-brand/40"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <circle
                    cx={x}
                    cy={py}
                    r="4.5"
                    fill={metricMode === "leads" ? "#2563EB" : "#FF5364"}
                    stroke="var(--c-surface)"
                    strokeWidth="2"
                  />
                  {metricMode === "revenue_spend" && (
                    <circle
                      cx={x}
                      cy={sy}
                      r="4"
                      fill="#0EA5E9"
                      stroke="var(--c-surface)"
                      strokeWidth="2"
                    />
                  )}
                </>
              )}
              {showLabel && (
                <text
                  x={x}
                  y={H - 8}
                  textAnchor={anchor}
                  className="fill-sub text-[11px] font-medium tabular-nums"
                >
                  {pt.label}
                </text>
              )}
              <rect
                x={x - colW / 2}
                y={PAD_T}
                width={Math.max(14, colW)}
                height={plotH + PAD_B}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoverIdx(idx)}
              />
            </g>
          );
        })}
      </svg>

      {activePoint && (
        <div
          className="pointer-events-none absolute top-2 z-20 rounded-xl border border-border bg-surface px-3 py-2 shadow-lg text-xs tabular-nums"
          style={{
            left: activeX > chartW * 0.65 ? undefined : `${Math.min(72, Math.max(6, (activeX / chartW) * 100))}%`,
            right: activeX > chartW * 0.65 ? `${Math.max(4, ((chartW - activeX) / chartW) * 100)}%` : undefined,
          }}
        >
          <div className="font-bold text-ink mb-1">{activePoint.label}</div>
          {metricMode === "leads" ? (
            <div className="space-y-0.5">
              <div className="flex items-center justify-between gap-4">
                <span className="text-sub">Total Leads (MQL)</span>
                <span className="font-bold text-blue-600 dark:text-blue-400">
                  {Number(activePoint.leads || 0).toLocaleString("id-ID")}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-sub">Total Klik</span>
                <span className="font-semibold text-ink">
                  {Number(activePoint.clicks || 0).toLocaleString("id-ID")}
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-0.5">
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-1.5 text-sub">
                  <span className="h-2 w-2 rounded-full bg-[#FF5364]" />
                  Revenue Teratribusi
                </span>
                <span className="font-bold text-ink">{formatIdrCompact(activePoint.revenue)}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-1.5 text-sub">
                  <span className="h-2 w-2 rounded-full bg-[#0EA5E9]" />
                  Ad Spend
                </span>
                <span className="font-semibold text-ink">{formatIdrCompact(activePoint.spend)}</span>
              </div>
              <div className="flex items-center justify-between gap-4 border-t border-border/60 pt-1 mt-1">
                <span className="text-sub">Leads Masuk</span>
                <span className="font-semibold text-ink">{Number(activePoint.leads || 0).toLocaleString("id-ID")}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
