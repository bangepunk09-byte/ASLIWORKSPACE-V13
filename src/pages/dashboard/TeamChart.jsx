import { memo, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../../context/AppContext";

const WD_FULL_KEYS = [
  ["dash_chart_day_mon", "Senin"],
  ["dash_chart_day_tue", "Selasa"],
  ["dash_chart_day_wed", "Rabu"],
  ["dash_chart_day_thu", "Kamis"],
  ["dash_chart_day_fri", "Jumat"],
  ["dash_chart_day_sat", "Sabtu"],
  ["dash_chart_day_sun", "Minggu"],
];
const MON_KEYS = [
  ["dash_chart_mon_jan", "Jan"],
  ["dash_chart_mon_feb", "Feb"],
  ["dash_chart_mon_mar", "Mar"],
  ["dash_chart_mon_apr", "Apr"],
  ["dash_chart_mon_may", "Mei"],
  ["dash_chart_mon_jun", "Jun"],
  ["dash_chart_mon_jul", "Jul"],
  ["dash_chart_mon_aug", "Agu"],
  ["dash_chart_mon_sep", "Sep"],
  ["dash_chart_mon_oct", "Okt"],
  ["dash_chart_mon_nov", "Nov"],
  ["dash_chart_mon_dec", "Des"],
];
const GREEN = "#4CB782";
const RED = "#FF5364";

/**
 * Fritsch-Carlson monotone cubic Hermite spline.
 * Guarantees smooth S-curves, flat plateaus, and zero overshoot below baseline.
 */
function buildMonotonePath(points) {
  if (!points || points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  const n = points.length;
  const dxs = [];
  const slopes = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = points[i + 1].x - points[i].x;
    const dy = points[i + 1].y - points[i].y;
    dxs.push(dx);
    slopes.push(dx !== 0 ? dy / dx : 0);
  }

  const tangents = new Array(n).fill(0);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];

  for (let i = 1; i < n - 1; i++) {
    const mPrev = slopes[i - 1];
    const mNext = slopes[i];
    if (mPrev === 0 || mNext === 0 || mPrev * mNext <= 0) {
      tangents[i] = 0;
    } else {
      const w1 = 2 * dxs[i] + dxs[i - 1];
      const w2 = dxs[i] + 2 * dxs[i - 1];
      tangents[i] = (w1 + w2) / (w1 / mPrev + w2 / mNext);
    }
  }

  // Clamp endpoint tangents so peaks/starts transition softly without overshoot
  if (n >= 2) {
    if (slopes[0] === 0) {
      tangents[0] = 0;
    } else if (n > 2 && Math.abs(tangents[0]) > 2 * Math.abs(slopes[0])) {
      tangents[0] = 2 * slopes[0];
    }
    if (slopes[n - 2] === 0) {
      tangents[n - 1] = 0;
    } else if (n > 2 && Math.abs(tangents[n - 1]) > 2 * Math.abs(slopes[n - 2])) {
      tangents[n - 1] = 2 * slopes[n - 2];
    }
  }

  // Fritsch-Carlson monotonicity filter
  for (let i = 0; i < n - 1; i++) {
    const m = slopes[i];
    if (m === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const alpha = tangents[i] / m;
      const beta = tangents[i + 1] / m;
      const normSq = alpha * alpha + beta * beta;
      if (normSq > 9) {
        const tau = 3 / Math.sqrt(normSq);
        tangents[i] = tau * alpha * m;
        tangents[i + 1] = tau * beta * m;
      }
    }
  }

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dxs[i] / 3;
    const cp1x = points[i].x + h;
    const cp1y = points[i].y + tangents[i] * h;
    const cp2x = points[i + 1].x - h;
    const cp2y = points[i + 1].y - tangents[i + 1] * h;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${points[i + 1].x.toFixed(1)} ${points[i + 1].y.toFixed(1)}`;
  }
  return d;
}

function buildMonotoneAreaPath(points, baselineY) {
  if (!points || points.length < 2) return "";
  const hasElevation = points.some((p) => baselineY - p.y > 0.5);
  if (!hasElevation) return "";
  const curve = buildMonotonePath(points);
  const first = points[0];
  const last = points[points.length - 1];
  return `${curve} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
}

function splitContinuousSegments(pts) {
  const segs = [];
  let cur = [];
  for (const p of pts) {
    if (p == null) {
      if (cur.length > 0) {
        segs.push(cur);
        cur = [];
      }
    } else {
      cur.push(p);
    }
  }
  if (cur.length > 0) segs.push(cur);
  return segs;
}

function niceYAxis(maxVal) {
  const safeMax = Math.max(1, Number(maxVal) || 0);
  if (safeMax <= 4) {
    const top = Math.max(4, Math.ceil(safeMax));
    return { max: top, ticks: Array.from({ length: top + 1 }, (_, i) => i) };
  }
  const rawStep = safeMax / 4;
  const pow = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / pow;
  const niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  const step = Math.max(1, Math.round(niceNorm * pow));
  const top = Math.ceil(safeMax / step) * step;
  const ticks = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  return { max: top, ticks };
}

function buildTopRoundedBarPath(x, baselineY, width, height, radius = 6) {
  const r = Math.max(0, Math.min(radius, width / 2, height));
  const topY = baselineY - height;
  if (r <= 0.5) {
    return `M ${x} ${baselineY} L ${x} ${topY} L ${x + width} ${topY} L ${x + width} ${baselineY} Z`;
  }
  return [
    `M ${x} ${baselineY}`,
    `L ${x} ${topY + r}`,
    `Q ${x} ${topY} ${x + r} ${topY}`,
    `L ${x + width - r} ${topY}`,
    `Q ${x + width} ${topY} ${x + width} ${topY + r}`,
    `L ${x + width} ${baselineY}`,
    "Z",
  ].join(" ");
}

const TeamChart = memo(function TeamChart({ data, type }) {
  const { t: tr } = useApp();
  const uid = useId().replace(/:/g, "");
  const doneGradId = `team-area-done-${uid}`;
  const overdueGradId = `team-area-overdue-${uid}`;
  const safeData = data || { series: [], today: "", range: "7d" };
  const [hoverIdx, setHoverIdx] = useState(null);
  const containerRef = useRef(null);
  const [size, setSize] = useState({ w: 880, h: 320 });

  const wdFull = useMemo(
    () => WD_FULL_KEYS.map(([k, fb]) => tr(k, fb)),
    [tr]
  );
  const monLabels = useMemo(
    () => MON_KEYS.map(([k, fb]) => tr(k, fb)),
    [tr]
  );

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      }
    };

    measure();

    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }

    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const rows = useMemo(
    () =>
      (safeData.series || []).map((s, i) => {
        const d = new Date(`${s.start}T00:00:00`);
        const future = s.start > safeData.today;
        return {
          name:
            safeData.range === "4w"
              ? `${d.getDate()} ${monLabels[d.getMonth()]}`
              : wdFull[i] || s.name || s.start,
          shortName:
            safeData.range === "4w"
              ? `${d.getDate()} ${monLabels[d.getMonth()]}`
              : (wdFull[i] || s.name || s.start).slice(0, 3),
          Selesai: future ? null : (s.done ?? s.Selesai ?? 0),
          Overdue: future ? null : (s.overdue ?? s.Overdue ?? 0),
        };
      }),
    [safeData.series, safeData.today, safeData.range, wdFull, monLabels]
  );

  const { maxVal, ticks } = useMemo(() => {
    let m = 0;
    for (const r of rows) {
      if (typeof r.Selesai === "number" && r.Selesai > m) m = r.Selesai;
      if (typeof r.Overdue === "number" && r.Overdue > m) m = r.Overdue;
    }
    const axis = niceYAxis(m);
    return { maxVal: axis.max, ticks: axis.ticks };
  }, [rows]);

  const W = Math.max(320, Math.round(size.w));
  const H = Math.max(260, Math.round(size.h));
  const maxTickDigits = String(maxVal).length;
  const padL = Math.max(36, 18 + maxTickDigits * 8);
  const padR = 16;
  const padT = 16;
  const padB = 34;
  const plotW = Math.max(120, W - padL - padR);
  const plotH = Math.max(120, H - padT - padB);
  const baselineY = padT + plotH;
  const count = Math.max(1, rows.length);
  const slotW = plotW / count;
  const isDense = safeData.range === "4w" || count > 10;
  const isCompact = W < 520;
  const isLine = type === "line";

  // Edge-to-edge wave alignment for line/area mode; centered slots for grouped bars
  const lineEdgePad = isCompact ? 14 : isDense ? 18 : 26;
  const lineSpanW = Math.max(40, plotW - lineEdgePad * 2);
  const yPos = (val) => baselineY - (Math.max(0, val) / maxVal) * plotH;
  const xCenter = (i) => {
    if (isLine) {
      if (count <= 1) return padL + plotW / 2;
      return padL + lineEdgePad + (lineSpanW * i) / (count - 1);
    }
    return padL + slotW * i + slotW / 2;
  };

  const donePoints = useMemo(
    () =>
      rows.map((r, i) =>
        r.Selesai == null
          ? null
          : { x: xCenter(i), y: baselineY - (Math.max(0, r.Selesai) / maxVal) * plotH }
      ),
    [rows, maxVal, slotW, padL, baselineY, plotH, isLine, lineEdgePad, lineSpanW, count]
  );
  const overduePoints = useMemo(
    () =>
      rows.map((r, i) =>
        r.Overdue == null
          ? null
          : { x: xCenter(i), y: baselineY - (Math.max(0, r.Overdue) / maxVal) * plotH }
      ),
    [rows, maxVal, slotW, padL, baselineY, plotH, isLine, lineEdgePad, lineSpanW, count]
  );

  const doneSegments = useMemo(() => splitContinuousSegments(donePoints), [donePoints]);
  const overdueSegments = useMemo(() => splitContinuousSegments(overduePoints), [overduePoints]);

  const barW = isDense
    ? Math.round(Math.min(12, Math.max(4, slotW * 0.34)))
    : Math.round(Math.min(26, Math.max(10, slotW * 0.22)));
  const barGap = isDense
    ? Math.max(2, Math.round(barW * 0.25))
    : Math.max(4, Math.round(barW * 0.25));
  const hoveredRow = hoverIdx !== null && rows[hoverIdx] ? rows[hoverIdx] : null;
  const tooltipLeftPct = hoverIdx !== null ? (xCenter(hoverIdx) / W) * 100 : 50;

  return (
    <div
      ref={containerRef}
      className="relative h-72 sm:h-80 min-h-[280px] w-full select-none"
      data-testid="team-chart"
      onMouseLeave={() => setHoverIdx(null)}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        height="100%"
        className="block h-full w-full overflow-visible"
        role="img"
        aria-label={tr("dash_chart_aria", "Grafik Performa Tim")}
      >
        <defs>
          <linearGradient id={doneGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={GREEN} stopOpacity="0.28" />
            <stop offset="60%" stopColor={GREEN} stopOpacity="0.09" />
            <stop offset="100%" stopColor={GREEN} stopOpacity="0" />
          </linearGradient>
          <linearGradient id={overdueGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={RED} stopOpacity="0.28" />
            <stop offset="60%" stopColor={RED} stopOpacity="0.09" />
            <stop offset="100%" stopColor={RED} stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Horizontal subtle dotted gridlines & Y-axis labels */}
        {ticks.map((tv) => {
          const y = yPos(tv);
          return (
            <g key={tv}>
              <line
                x1={padL}
                x2={W - padR}
                y1={y}
                y2={y}
                stroke="var(--c-border, #E5E7EB)"
                strokeOpacity="0.85"
                strokeDasharray="2 4"
                strokeWidth="1"
              />
              <text
                x={padL - 10}
                y={y + 4}
                textAnchor="end"
                fontSize="12"
                fill="var(--c-sub, #7A8194)"
              >
                {tv}
              </text>
            </g>
          );
        })}

        {/* Hover indicator: crisp crosshair line in wave/area mode, soft column in bar mode */}
        {hoverIdx !== null && rows[hoverIdx] && (
          isLine ? (
            <line
              x1={xCenter(hoverIdx)}
              x2={xCenter(hoverIdx)}
              y1={padT}
              y2={baselineY}
              stroke="var(--c-sub, #94A3B8)"
              strokeOpacity="0.38"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
          ) : (
            <rect
              x={padL + slotW * hoverIdx + Math.min(4, slotW * 0.06)}
              y={padT}
              width={Math.max(4, slotW - Math.min(8, slotW * 0.12))}
              height={plotH}
              rx={8}
              fill="currentColor"
              className="text-slate-900/[0.04] dark:text-white/[0.05]"
            />
          )
        )}

        {/* Data Series */}
        {isLine ? (
          <>
            {/* Soft translucent area fills under curves */}
            {doneSegments.map((seg, idx) => {
              const areaD = buildMonotoneAreaPath(seg, baselineY);
              return areaD ? (
                <path
                  key={`done-area-${idx}`}
                  d={areaD}
                  fill={`url(#${doneGradId})`}
                  stroke="none"
                />
              ) : null;
            })}
            {overdueSegments.map((seg, idx) => {
              const areaD = buildMonotoneAreaPath(seg, baselineY);
              return areaD ? (
                <path
                  key={`overdue-area-${idx}`}
                  d={areaD}
                  fill={`url(#${overdueGradId})`}
                  stroke="none"
                />
              ) : null;
            })}

            {/* Crisp smooth monotone strokes */}
            {doneSegments.map((seg, idx) =>
              seg.length === 1 ? (
                <circle
                  key={`done-solo-${idx}`}
                  cx={seg[0].x}
                  cy={seg[0].y}
                  r={3.5}
                  fill={GREEN}
                  stroke="#fff"
                  strokeWidth={1.5}
                />
              ) : (
                <path
                  key={`done-line-${idx}`}
                  d={buildMonotonePath(seg)}
                  fill="none"
                  stroke={GREEN}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )
            )}
            {overdueSegments.map((seg, idx) =>
              seg.length === 1 ? (
                <circle
                  key={`overdue-solo-${idx}`}
                  cx={seg[0].x}
                  cy={seg[0].y}
                  r={3.5}
                  fill={RED}
                  stroke="#fff"
                  strokeWidth={1.5}
                />
              ) : (
                <path
                  key={`overdue-line-${idx}`}
                  d={buildMonotonePath(seg)}
                  fill="none"
                  stroke={RED}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )
            )}

            {/* Hover-only focus markers (clean continuous waves when idle) */}
            {hoverIdx !== null && donePoints[hoverIdx] && (
              <g pointerEvents="none">
                <circle
                  cx={donePoints[hoverIdx].x}
                  cy={donePoints[hoverIdx].y}
                  r={8}
                  fill={GREEN}
                  fillOpacity="0.18"
                />
                <circle
                  cx={donePoints[hoverIdx].x}
                  cy={donePoints[hoverIdx].y}
                  r={4.5}
                  fill={GREEN}
                  stroke="#fff"
                  strokeWidth={2}
                />
              </g>
            )}
            {hoverIdx !== null && overduePoints[hoverIdx] && (
              <g pointerEvents="none">
                <circle
                  cx={overduePoints[hoverIdx].x}
                  cy={overduePoints[hoverIdx].y}
                  r={8}
                  fill={RED}
                  fillOpacity="0.18"
                />
                <circle
                  cx={overduePoints[hoverIdx].x}
                  cy={overduePoints[hoverIdx].y}
                  r={4.5}
                  fill={RED}
                  stroke="#fff"
                  strokeWidth={2}
                />
              </g>
            )}
          </>
        ) : (
          rows.map((r, i) => {
            const cx = xCenter(i);
            const rawDoneH =
              r.Selesai == null || r.Selesai <= 0 ? 0 : (r.Selesai / maxVal) * plotH;
            const rawOverH =
              r.Overdue == null || r.Overdue <= 0 ? 0 : (r.Overdue / maxVal) * plotH;
            const doneH = rawDoneH > 0 ? Math.min(plotH, Math.max(4, rawDoneH)) : 0;
            const overH = rawOverH > 0 ? Math.min(plotH, Math.max(4, rawOverH)) : 0;
            const doneX = cx - barW - barGap / 2;
            const overX = cx + barGap / 2;
            const rTop = Math.min(6, barW / 2);
            return (
              <g key={`bar-${i}`}>
                {doneH > 0 && (
                  <path
                    d={buildTopRoundedBarPath(doneX, baselineY, barW, doneH, rTop)}
                    fill={GREEN}
                    opacity={hoverIdx === null || hoverIdx === i ? 1 : 0.72}
                  />
                )}
                {overH > 0 && (
                  <path
                    d={buildTopRoundedBarPath(overX, baselineY, barW, overH, rTop)}
                    fill={RED}
                    opacity={hoverIdx === null || hoverIdx === i ? 1 : 0.72}
                  />
                )}
              </g>
            );
          })
        )}

        {/* X-Axis Labels */}
        {rows.map((r, i) => {
          const maxLabels = isCompact ? 5 : 8;
          const skipLabel =
            isDense && count > maxLabels && i % Math.ceil(count / maxLabels) !== 0 && i !== count - 1;
          if (skipLabel) return null;
          return (
            <text
              key={`xl-${i}`}
              x={xCenter(i)}
              y={H - 10}
              textAnchor="middle"
              fontSize="12"
              fill="var(--c-sub, #7A8194)"
            >
              {isCompact && !isDense ? r.shortName : r.name}
            </text>
          );
        })}

        {/* Invisible interactive hit zones */}
        {rows.map((r, i) => {
          let hitX = padL + slotW * i;
          let hitW = slotW;
          if (isLine && count > 1) {
            const cx = xCenter(i);
            const prevX = i > 0 ? xCenter(i - 1) : padL;
            const nextX = i < count - 1 ? xCenter(i + 1) : W - padR;
            hitX = i === 0 ? padL : (prevX + cx) / 2;
            const hitEnd = i === count - 1 ? W - padR : (cx + nextX) / 2;
            hitW = Math.max(8, hitEnd - hitX);
          }
          return (
            <rect
              key={`hit-${i}`}
              x={hitX}
              y={padT}
              width={hitW}
              height={plotH + padB}
              fill="transparent"
              onMouseEnter={() => setHoverIdx(i)}
              onTouchStart={() => setHoverIdx(i)}
              className="cursor-pointer"
            />
          );
        })}
      </svg>

      {/* Crisp floating tooltip matching previous Recharts tooltip */}
      {hoveredRow && (
        <div
          className="pointer-events-none absolute top-2 z-20 min-w-[126px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 px-3 py-2 text-xs shadow-lg backdrop-blur-sm transition-transform duration-75"
          style={{
            left: `${Math.min(82, Math.max(18, tooltipLeftPct))}%`,
            transform: "translateX(-50%)",
          }}
        >
          <p className="font-bold text-ink mb-1">{hoveredRow.name}</p>
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-sub">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: GREEN }} />
              {tr("dash_chart_done", "Selesai")}
            </span>
            <span className="font-bold tabular-nums text-ink">
              {hoveredRow.Selesai == null ? "—" : hoveredRow.Selesai}
            </span>
          </div>
          <div className="mt-0.5 flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-sub">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: RED }} />
              {tr("dash_chart_overdue", "Overdue")}
            </span>
            <span className="font-bold tabular-nums text-ink">
              {hoveredRow.Overdue == null ? "—" : hoveredRow.Overdue}
            </span>
          </div>
        </div>
      )}
    </div>
  );
});

export default TeamChart;
