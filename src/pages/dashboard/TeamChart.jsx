import { memo, useMemo } from "react";
import { ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";

const WD_FULL = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
const MON = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const GREEN = "#4CB782";
const RED = "#E5484D";

const CHART_MARGIN = { top: 10, right: 12, left: -18, bottom: 0 };
const CHART_AXES = [
  <CartesianGrid key="g" strokeDasharray="3 6" vertical={false} stroke="var(--c-border, #E5E7EB)" />,
  <XAxis key="x" dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--c-sub, #7A8194)" }} />,
  <YAxis key="y" allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--c-sub, #7A8194)" }} />,
  <Tooltip key="t" cursor={{ fill: "rgba(0,0,0,0.04)" }} contentStyle={{ borderRadius: 12, border: "1px solid #E5E7EB", fontSize: 12 }} />
];

const TeamChart = memo(function TeamChart({ data, type }) {
  const safeData = data || { series: [], today: "", range: "7d" };
  const rows = useMemo(
    () =>
      (safeData.series || []).map((s, i) => {
        const d = new Date(`${s.start}T00:00:00`);
        const future = s.start > safeData.today;
        return {
          name: safeData.range === "4w" ? `${d.getDate()} ${MON[d.getMonth()]}` : (WD_FULL[i] || s.name || s.start),
          Selesai: future ? null : (s.done ?? s.Selesai ?? 0),
          Overdue: future ? null : (s.overdue ?? s.Overdue ?? 0)
        };
      }),
    [safeData.series, safeData.today, safeData.range]
  );
  const dotCfg = useMemo(() => ({ r: safeData.range === "4w" ? 2 : 3 }), [safeData.range]);
  const maxBar = safeData.range === "4w" ? 14 : 28;
  return (
    <div className="h-64 sm:h-72 min-h-[260px] w-full" data-testid="team-chart">
      <ResponsiveContainer width="100%" height={260} debounce={50}>
        {type === "line" ? (
          <LineChart data={rows} margin={CHART_MARGIN}>
            {CHART_AXES}
            <Line type="monotone" dataKey="Selesai" stroke={GREEN} strokeWidth={3} dot={dotCfg} isAnimationActive={false} />
            <Line type="monotone" dataKey="Overdue" stroke={RED} strokeWidth={3} dot={dotCfg} isAnimationActive={false} />
          </LineChart>
        ) : (
          <BarChart data={rows} margin={CHART_MARGIN}>
            {CHART_AXES}
            <Bar dataKey="Selesai" fill={GREEN} radius={[6, 6, 0, 0]} maxBarSize={maxBar} isAnimationActive={false} />
            <Bar dataKey="Overdue" fill={RED} radius={[6, 6, 0, 0]} maxBarSize={maxBar} isAnimationActive={false} />
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
});

export default TeamChart;
