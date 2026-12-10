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

const MORPH_SAMPLES = 56;
const MORPH_DURATION_MS = 380;

function sampleSeriesValues(values, sampleCount = MORPH_SAMPLES) {
  const n = values.length;
  const valid = [];
  for (let i = 0; i < n; i += 1) {
    const v = values[i];
    if (typeof v === "number" && Number.isFinite(v)) {
      valid.push({ u: n <= 1 ? 0 : i / (n - 1), v: Math.max(0, v) });
    }
  }
  if (valid.length === 0) {
    return { samples: new Array(sampleCount).fill(0), minU: 0, maxU: 0, hasData: false };
  }
  if (valid.length === 1) {
    return {
      samples: new Array(sampleCount).fill(valid[0].v),
      minU: valid[0].u,
      maxU: valid[0].u,
      hasData: true,
    };
  }
  const minU = valid[0].u;
  const maxU = valid[valid.length - 1].u;
  const spanU = Math.max(1e-6, maxU - minU);
  const samples = new Array(sampleCount);
  let segIdx = 0;
  for (let k = 0; k < sampleCount; k += 1) {
    const u = minU + (spanU * k) / (sampleCount - 1);
    while (segIdx < valid.length - 2 && valid[segIdx + 1].u < u) {
      segIdx += 1;
    }
    const a = valid[segIdx];
    const b = valid[segIdx + 1];
    const dU = b.u - a.u;
    const localT = dU > 1e-6 ? Math.min(1, Math.max(0, (u - a.u) / dU)) : 0;
    // Smoothstep blend within segment for organic wave continuity during morph
    const sT = localT * localT * (3 - 2 * localT);
    samples[k] = a.v + (b.v - a.v) * sT;
  }
  return { samples, minU, maxU, hasData: true };
}

function interpolateCurveSnap(fromC, toC, ease) {
  if (!fromC.hasData && !toC.hasData) return toC;
  const effectiveFrom = fromC.hasData
    ? fromC
    : { samples: new Array(toC.samples.length).fill(0), minU: toC.minU, maxU: toC.maxU, hasData: true };
  const effectiveTo = toC.hasData
    ? toC
    : { samples: new Array(fromC.samples.length).fill(0), minU: fromC.minU, maxU: fromC.maxU, hasData: true };
  const len = effectiveTo.samples.length;
  const samples = new Array(len);
  for (let i = 0; i < len; i += 1) {
    samples[i] = effectiveFrom.samples[i] + (effectiveTo.samples[i] - effectiveFrom.samples[i]) * ease;
  }
  return {
    samples,
    minU: effectiveFrom.minU + (effectiveTo.minU - effectiveFrom.minU) * ease,
    maxU: effectiveFrom.maxU + (effectiveTo.maxU - effectiveFrom.maxU) * ease,
    hasData: true,
  };
}

function buildPolylinePath(points) {
  if (!points || points.length === 0) return "";
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length; i += 1) {
    d += ` L ${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)}`;
  }
  return d;
}

function buildPolylineAreaPath(points, baselineY) {
  if (!points || points.length < 2) return "";
  const hasElevation = points.some((p) => baselineY - p.y > 0.5);
  if (!hasElevation) return "";
  const first = points[0];
  const last = points[points.length - 1];
  return `${buildPolylinePath(points)} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
}

const TeamChart = memo(function TeamChart({ data }) {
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
        const dEnd = s.end ? new Date(`${s.end}T00:00:00`) : d;
        const future = s.start > safeData.today;
        const fmtDayMon = (dt) => `${dt.getDate()} ${monLabels[dt.getMonth()]}`;

        let name;
        let shortName;
        let tooltipName;

        if (safeData.range === "1y") {
          const mon = monLabels[d.getMonth()] || "";
          const yrShort = String(d.getFullYear()).slice(-2);
          name = i === 0 || d.getMonth() === 0 ? `${mon} '${yrShort}` : mon;
          shortName = mon;
          tooltipName = `${mon} ${d.getFullYear()}`;
        } else if (safeData.range === "3m") {
          name = fmtDayMon(d);
          shortName = name;
          tooltipName =
            s.end && s.end !== s.start
              ? `${fmtDayMon(d)} – ${fmtDayMon(dEnd)}`
              : name;
        } else if (safeData.range === "4w") {
          name = fmtDayMon(d);
          shortName = name;
          tooltipName = name;
        } else {
          name = wdFull[i] || s.name || s.start;
          shortName = name.slice(0, 3);
          tooltipName = name;
        }

        return {
          name,
          shortName,
          tooltipName,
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
  const isDense = safeData.range === "4w" || safeData.range === "3m" || (safeData.range === "1y" && W < 620) || count > 12;
  const isCompact = W < 520;

  // Edge-to-edge wave alignment for smooth area/line graph
  const lineEdgePad = isCompact ? 14 : isDense ? 18 : 26;
  const lineSpanW = Math.max(40, plotW - lineEdgePad * 2);
  const yPos = (val) => baselineY - (Math.max(0, val) / maxVal) * plotH;
  const xCenter = (i) => {
    if (count <= 1) return padL + plotW / 2;
    return padL + lineEdgePad + (lineSpanW * i) / (count - 1);
  };

  const donePoints = useMemo(
    () =>
      rows.map((r, i) =>
        r.Selesai == null
          ? null
          : { x: xCenter(i), y: baselineY - (Math.max(0, r.Selesai) / maxVal) * plotH }
      ),
    [rows, maxVal, padL, baselineY, plotH, lineEdgePad, lineSpanW, count]
  );
  const overduePoints = useMemo(
    () =>
      rows.map((r, i) =>
        r.Overdue == null
          ? null
          : { x: xCenter(i), y: baselineY - (Math.max(0, r.Overdue) / maxVal) * plotH }
      ),
    [rows, maxVal, padL, baselineY, plotH, lineEdgePad, lineSpanW, count]
  );

  const doneSegments = useMemo(() => splitContinuousSegments(donePoints), [donePoints]);
  const overdueSegments = useMemo(() => splitContinuousSegments(overduePoints), [overduePoints]);

  const seriesSig = useMemo(() => {
    const pts = rows.map((r) => `${r.Selesai ?? "x"}:${r.Overdue ?? "x"}`).join(",");
    return `${safeData.range || "7d"}|${maxVal}|${pts}`;
  }, [rows, safeData.range, maxVal]);

  const targetMorphSnap = useMemo(
    () => ({
      done: sampleSeriesValues(rows.map((r) => r.Selesai)),
      overdue: sampleSeriesValues(rows.map((r) => r.Overdue)),
      maxVal,
    }),
    [rows, maxVal]
  );

  const animRef = useRef({ current: null, sig: null, rafId: null });
  const [morphFrame, setMorphFrame] = useState(null);

  useLayoutEffect(() => {
    if (animRef.current.sig === seriesSig) return undefined;

    setHoverIdx(null);

    const prevSnap = animRef.current.current;
    animRef.current.sig = seriesSig;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!prevSnap || prefersReducedMotion) {
      animRef.current.current = targetMorphSnap;
      setMorphFrame(null);
      return undefined;
    }

    if (animRef.current.rafId) {
      cancelAnimationFrame(animRef.current.rafId);
      animRef.current.rafId = null;
    }

    const fromSnap = prevSnap;
    const toSnap = targetMorphSnap;
    const startTs = performance.now();

    // Paint exact starting curve on frame 0 before browser paint to eliminate any 1-frame snap
    setMorphFrame({ ...fromSnap, progress: 0 });

    const step = (nowTs) => {
      const rawT = Math.min(1, Math.max(0, (nowTs - startTs) / MORPH_DURATION_MS));
      // Cubic ease-out for silky deceleration into the final curve
      const ease = 1 - Math.pow(1 - rawT, 3);
      const curSnap = {
        done: interpolateCurveSnap(fromSnap.done, toSnap.done, ease),
        overdue: interpolateCurveSnap(fromSnap.overdue, toSnap.overdue, ease),
        maxVal: fromSnap.maxVal + (toSnap.maxVal - fromSnap.maxVal) * ease,
      };
      animRef.current.current = curSnap;
      if (rawT < 1) {
        setMorphFrame({ ...curSnap, progress: ease });
        animRef.current.rafId = requestAnimationFrame(step);
      } else {
        animRef.current.current = toSnap;
        animRef.current.rafId = null;
        setMorphFrame(null);
      }
    };

    animRef.current.rafId = requestAnimationFrame(step);

    return () => {
      if (animRef.current.rafId) {
        cancelAnimationFrame(animRef.current.rafId);
        animRef.current.rafId = null;
      }
    };
  }, [seriesSig, targetMorphSnap]);

  const morphRendered = useMemo(() => {
    if (!morphFrame) return null;
    const curMax = Math.max(1, morphFrame.maxVal || maxVal);
    const toPts = (curve) => {
      if (!curve?.hasData) return [];
      const len = curve.samples.length;
      const spanU = curve.maxU - curve.minU;
      if (spanU <= 1e-5) {
        const x = padL + lineEdgePad + lineSpanW * curve.minU;
        const y = baselineY - (Math.max(0, curve.samples[0] || 0) / curMax) * plotH;
        return [{ x, y }];
      }
      const pts = new Array(len);
      for (let i = 0; i < len; i += 1) {
        const u = curve.minU + (spanU * i) / (len - 1);
        pts[i] = {
          x: padL + lineEdgePad + lineSpanW * u,
          y: baselineY - (Math.max(0, curve.samples[i]) / curMax) * plotH,
        };
      }
      return pts;
    };
    return {
      donePts: toPts(morphFrame.done),
      overduePts: toPts(morphFrame.overdue),
      progress: morphFrame.progress,
    };
  }, [morphFrame, maxVal, padL, lineEdgePad, lineSpanW, baselineY, plotH]);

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

        {/* Crisp hover crosshair line */}
        {hoverIdx !== null && rows[hoverIdx] && (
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
        )}

        {/* Soft translucent area fills & smooth strokes (morphed during range transition, exact monotone splines at rest) */}
        {morphRendered ? (
          <>
            {morphRendered.donePts.length >= 2 && (() => {
              const areaD = buildPolylineAreaPath(morphRendered.donePts, baselineY);
              return areaD ? <path d={areaD} fill={`url(#${doneGradId})`} stroke="none" /> : null;
            })()}
            {morphRendered.overduePts.length >= 2 && (() => {
              const areaD = buildPolylineAreaPath(morphRendered.overduePts, baselineY);
              return areaD ? <path d={areaD} fill={`url(#${overdueGradId})`} stroke="none" /> : null;
            })()}
            {morphRendered.donePts.length === 1 ? (
              <circle cx={morphRendered.donePts[0].x} cy={morphRendered.donePts[0].y} r={3.5} fill={GREEN} stroke="#fff" strokeWidth={1.5} />
            ) : morphRendered.donePts.length > 1 ? (
              <path
                d={buildPolylinePath(morphRendered.donePts)}
                fill="none"
                stroke={GREEN}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}
            {morphRendered.overduePts.length === 1 ? (
              <circle cx={morphRendered.overduePts[0].x} cy={morphRendered.overduePts[0].y} r={3.5} fill={RED} stroke="#fff" strokeWidth={1.5} />
            ) : morphRendered.overduePts.length > 1 ? (
              <path
                d={buildPolylinePath(morphRendered.overduePts)}
                fill="none"
                stroke={RED}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}
          </>
        ) : (
          <>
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
          </>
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

        {/* X-Axis Labels */}
        <g style={{ opacity: morphRendered ? 0.3 + morphRendered.progress * 0.7 : 1 }}>
          {rows.map((r, i) => {
            const maxLabels = isCompact ? 5 : safeData.range === "1y" ? 12 : 8;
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
        </g>

        {/* Invisible interactive hit zones */}
        {rows.map((r, i) => {
          let hitX = padL;
          let hitW = plotW;
          if (count > 1) {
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

      {/* Crisp floating tooltip */}
      {hoveredRow && (
        <div
          className="pointer-events-none absolute top-2 z-20 min-w-[132px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 px-3 py-2 text-xs shadow-lg backdrop-blur-sm transition-transform duration-75"
          style={{
            left: `${Math.min(82, Math.max(18, tooltipLeftPct))}%`,
            transform: "translateX(-50%)",
          }}
        >
          <p className="font-bold text-ink mb-1 whitespace-nowrap">{hoveredRow.tooltipName || hoveredRow.name}</p>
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
