import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";

const WD_FULL = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
const MON = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const GREEN = "#4CB782";
const RED = "#E5484D";

function buildMonotonePath(points) {
  if (!points || points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  const n = points.length;
  const dxs = [];
  const dys = [];
  const slopes = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = points[i + 1].x - points[i].x;
    const dy = points[i + 1].y - points[i].y;
    dxs.push(dx);
    dys.push(dy);
    slopes.push(dx !== 0 ? dy / dx : 0);
  }
  const tangents = new Array(n).fill(0);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (slopes[i - 1] + slopes[i]) / 2;
    }
  }
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const dx = dxs[i] / 3;
    const cp1x = points[i].x + dx;
    const cp1y = points[i].y + tangents[i] * dx;
    const cp2x = points[i + 1].x - dx;
    const cp2y = points[i + 1].y - tangents[i + 1] * dx;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${points[i + 1].x.toFixed(1)} ${points[i + 1].y.toFixed(1)}`;
  }
  return d;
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
  const safeData = data || { series: [], today: "", range: "7d" };
  const [hoverIdx, setHoverIdx] = useState(null);
  const containerRef = useRef(null);
  const [size, setSize] = useState({ w: 880, h: 320 });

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
              ? `${d.getDate()} ${MON[d.getMonth()]}`
              : WD_FULL[i] || s.name || s.start,
          shortName:
            safeData.range === "4w"
              ? `${d.getDate()} ${MON[d.getMonth()]}`
              : (WD_FULL[i] || s.name || s.start).slice(0, 3),
          Selesai: future ? null : (s.done ?? s.Selesai ?? 0),
          Overdue: future ? null : (s.overdue ?? s.Overdue ?? 0),
        };
      }),
    [safeData.series, safeData.today, safeData.range]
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

  const yPos = (val) => baselineY - (Math.max(0, val) / maxVal) * plotH;
  const xCenter = (i) => padL + slotW * i + slotW / 2;

  const donePoints = useMemo(
    () =>
      rows.map((r, i) =>
        r.Selesai == null
          ? null
          : { x: xCenter(i), y: baselineY - (Math.max(0, r.Selesai) / maxVal) * plotH }
      ),
    [rows, maxVal, slotW, padL, baselineY, plotH]
  );
  const overduePoints = useMemo(
    () =>
      rows.map((r, i) =>
        r.Overdue == null
          ? null
          : { x: xCenter(i), y: baselineY - (Math.max(0, r.Overdue) / maxVal) * plotH }
      ),
    [rows, maxVal, slotW, padL, baselineY, plotH]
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
        aria-label="Grafik Performa Tim"
      >
        {/* Horizontal dashed gridlines & Y-axis labels */}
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
                strokeDasharray="3 6"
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

        {/* Hover highlight column */}
        {hoverIdx !== null && rows[hoverIdx] && (
          <rect
            x={padL + slotW * hoverIdx + Math.min(4, slotW * 0.06)}
            y={padT}
            width={Math.max(4, slotW - Math.min(8, slotW * 0.12))}
            height={plotH}
            rx={8}
            fill="currentColor"
            className="text-slate-900/[0.04] dark:text-white/[0.05]"
          />
        )}

        {/* Data Series */}
        {type === "line" ? (
          <>
            {doneSegments.map((seg, idx) => (
              <path
                key={`done-line-${idx}`}
                d={buildMonotonePath(seg)}
                fill="none"
                stroke={GREEN}
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
            {overdueSegments.map((seg, idx) => (
              <path
                key={`overdue-line-${idx}`}
                d={buildMonotonePath(seg)}
                fill="none"
                stroke={RED}
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
            {donePoints.map(
              (pt, idx) =>
                pt && (
                  <circle
                    key={`done-pt-${idx}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={hoverIdx === idx ? 5.5 : isDense ? 3 : 4}
                    fill={GREEN}
                    stroke="#fff"
                    strokeWidth={hoverIdx === idx ? 2 : 1.5}
                  />
                )
            )}
            {overduePoints.map(
              (pt, idx) =>
                pt && (
                  <circle
                    key={`overdue-pt-${idx}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={hoverIdx === idx ? 5.5 : isDense ? 3 : 4}
                    fill={RED}
                    stroke="#fff"
                    strokeWidth={hoverIdx === idx ? 2 : 1.5}
                  />
                )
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
        {rows.map((r, i) => (
          <rect
            key={`hit-${i}`}
            x={padL + slotW * i}
            y={padT}
            width={slotW}
            height={plotH + padB}
            fill="transparent"
            onMouseEnter={() => setHoverIdx(i)}
            onTouchStart={() => setHoverIdx(i)}
            className="cursor-pointer"
          />
        ))}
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
              Selesai
            </span>
            <span className="font-bold tabular-nums text-ink">
              {hoveredRow.Selesai == null ? "—" : hoveredRow.Selesai}
            </span>
          </div>
          <div className="mt-0.5 flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-sub">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: RED }} />
              Overdue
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
