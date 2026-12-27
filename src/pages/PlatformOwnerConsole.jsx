import { Suspense, lazy, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { id as localeId } from "date-fns/locale/id";
import { ProgressLoader } from "../components/ProgressLoader";
import { WrappedBannerBackground } from "./dashboard/WrappedRedPatterns";
import {
  Activity,
  AlertTriangle,
  ArchiveRestore,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  CreditCard,
  Database,
  Download,
  ExternalLink,
  HardDrive,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Lock,
  LogOut,
  Megaphone,
  Package,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Server,
  Shield,
  ShieldCheck,
  Sliders,
  Smartphone,
  Trash2,
  TrendingUp,
  Type,
  Upload,
  UserCog,
  UserPlus,
  UserX,
  Users,
  Volume2,
  Wallet,
  Wifi,
  Wrench,
  X,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { toast } from "sonner";
import { useApp } from "../context/AppContext";
import { api, errMsg } from "../lib/api";
import { googleBasicSignIn, waitForFirebaseCurrentUser } from "../lib/auth";
import { getPlatformOwnerCachedUser, getPlatformOwnerToken, setPlatformOwnerSession } from "../lib/roomContext";
import {
  THEME_TRANSITION_OPTIONS,
  THEME_TRANSITION_DURATION_OPTIONS,
  DEFAULT_THEME_TRANSITION_MODE,
  DEFAULT_THEME_TRANSITION_DURATION,
  DEFAULT_THEME_TRANSITION_DURATION_MS,
  THEME_TRANSITION_DURATION_MIN_MS,
  THEME_TRANSITION_DURATION_MAX_MS,
  sanitizeThemeTransitionMode,
  sanitizeThemeTransitionDuration,
  sanitizeThemeTransitionDurationMs,
  resolveThemeTransitionDurationMs,
  runThemeTransition,
  applyTheme,
  buildTheme,
} from "../lib/theme";
import { useSeasonalTheme } from "../hooks/useSeasonalTheme";
import { DEFAULT_SIDEBAR_NAV, DEFAULT_SIDEBAR_ORDER, normalizeSidebarOrder } from "../lib/sidebarNav";
import { DEFAULT_WS_SOUND_CONFIG, NOTIFICATION_SOUND_PRESETS, playSoundPreview } from "../lib/sound";
import { IdrCurrencyInput } from "../components/ui/idr-currency-input";
import { Switch } from "../components/ui/switch";
import { AppSelect } from "../components/ui/select";
import { ExpandWidthButton, SearchBar } from "../components/common";
import { SidebarAdCard, resolveAdImageSrc } from "../components/SidebarAdPlacement";
import { DEFAULT_BG, bgLayer } from "../lib/theme";
import { useSmoothExpandWidth } from "../lib/useSmoothExpandWidth";
import { lazyWithRetry } from "../lib/lazyWithRetry";

const loadPlatformCopywritingPanelModule = () => import("./platform/PlatformCopywritingPanel");
const PlatformCopywritingPanel = lazyWithRetry(loadPlatformCopywritingPanelModule, "platform_copywriting");

const SIDEBAR_GROUPS = [
  {
    groupLabel: "Operasional Tenant",
    items: [
      { id: "rooms", key: "admin_owner_tab_rooms", label: "Overview & Rooms", icon: Layers },
      { id: "users", key: "admin_owner_tab_users", label: "Direktori Pengguna", icon: Users },
      { id: "branding", key: "admin_owner_tab_branding", label: "Branding Login & Icon", icon: Sliders },
      { id: "copywriting", key: "admin_owner_tab_copywriting", label: "Copywriting & Teks", icon: Type },
      { id: "broadcast", key: "admin_owner_tab_broadcast", label: "Siaran & Maintenance", icon: Megaphone },
    ],
  },
  {
    groupLabel: "Komersial & Billing",
    items: [
      { id: "ads", key: "admin_owner_tab_ads", label: "Placement Ads (4:5)", icon: ImageIcon },
      { id: "plans", key: "admin_owner_tab_plans", label: "Paket & Harga SaaS", icon: Package },
      { id: "gateway", key: "admin_owner_tab_gateway", label: "Payment Gateway & Transaksi", icon: CreditCard },
    ],
  },
  {
    groupLabel: "Sistem & Keamanan",
    items: [
      { id: "telemetry", key: "admin_owner_tab_telemetry", label: "Trafik & Infrastruktur", icon: Activity },
      { id: "backup", key: "admin_owner_tab_backup", label: "Backup & Recovery", icon: ArchiveRestore },
      { id: "security", key: "admin_owner_tab_security", label: "Keamanan & Audit Log", icon: Shield },
      { id: "governance", key: "admin_owner_tab_governance", label: "Tata Kelola SaaS", icon: ShieldCheck },
      { id: "account", key: "admin_owner_tab_account", label: "Pengaturan Akun", icon: UserCog },
    ],
  },
];

const ALL_PAYMENT_CHANNELS = [
  { id: "qris", key: "admin_owner_ch_qris", label: "QRIS Dinamis" },
  { id: "va_bca", key: "admin_owner_ch_va_bca", label: "Virtual Account BCA" },
  { id: "va_mandiri", key: "admin_owner_ch_va_mandiri", label: "Virtual Account Mandiri" },
  { id: "va_bni", key: "admin_owner_ch_va_bni", label: "Virtual Account BNI" },
  { id: "va_bri", key: "admin_owner_ch_va_bri", label: "Virtual Account BRI" },
  { id: "gopay", key: "admin_owner_ch_gopay", label: "E-Wallet GoPay" },
  { id: "ovo", key: "admin_owner_ch_ovo", label: "E-Wallet OVO" },
  { id: "dana", key: "admin_owner_ch_dana", label: "E-Wallet DANA" },
];

const GOVERNANCE_CARDS = [
  {
    key: "enforce_free_quota",
    priorityKey: "admin_owner_gov_prio_active",
    priority: "Aktif",
    statusOnKey: "admin_owner_gov_quota_on",
    statusOn: "Aktif di Backend & Undangan",
    statusOffKey: "admin_owner_gov_quota_off",
    statusOff: "Bypass Kuota Free Aktif",
    titleKey: "admin_owner_gov_quota_title",
    title: "Enforce Kuota 5 Anggota Gratis & Paket Dinamis",
    descKey: "admin_owner_gov_quota_desc",
    desc: "Setiap workspace gratis otomatis dibatasi maksimal 5 anggota aktif. Tambahan anggota di atas batas ditolak otomatis (HTTP 402) dengan ajakan upgrade paket.",
  },
  {
    key: "local_gateway_enabled",
    priorityKey: "admin_owner_gov_prio_active",
    priority: "Aktif",
    statusOnKey: "admin_owner_gov_gw_on",
    statusOn: "Webhook & Sandbox Siap",
    statusOffKey: "admin_owner_gov_gw_off",
    statusOff: "Checkout Dinonaktifkan",
    titleKey: "admin_owner_gov_gw_title",
    title: "Payment Gateway Lokal (QRIS, Virtual Account, E-Wallet)",
    descKey: "admin_owner_gov_gw_desc",
    desc: "Checkout paket langganan mendukung QRIS dinamis, VA BCA/Mandiri/BNI/BRI, GoPay/OVO/DANA, serta integrasi webhook Midtrans Snap & Xendit Invoice.",
  },
  {
    key: "custom_domain_cname",
    priorityKey: "admin_owner_gov_prio_high",
    priority: "Tinggi",
    statusOnKey: "admin_owner_gov_cname_on",
    statusOn: "Path /w/slug + CNAME Siap",
    statusOffKey: "admin_owner_gov_cname_off",
    statusOff: "Hanya Path /w/slug",
    titleKey: "admin_owner_gov_cname_title",
    title: "Verifikasi DNS CNAME & Auto-SSL Custom Domain",
    descKey: "admin_owner_gov_cname_desc",
    desc: "Mendukung pemetaan domain perusahaan khusus (*.domain.com) dan resolusi otomatis portal klien berdasar Host Header.",
  },
  {
    key: "firestore_backup_sync",
    priorityKey: "admin_owner_gov_prio_high",
    priority: "Tinggi",
    statusOnKey: "admin_owner_gov_backup_on",
    statusOn: "Snapshot Lokal & Cloud Aktif",
    statusOffKey: "admin_owner_gov_backup_off",
    statusOff: "Snapshot Manual Saja",
    titleKey: "admin_owner_gov_backup_title",
    title: "Replikasi Backup Cloud Firestore & Ekspor JSON",
    descKey: "admin_owner_gov_backup_desc",
    desc: "Snapshot JSON tersimpan terisolasi per workspace serta siap diekspor untuk pemulihan cepat lintas perangkat secara aman.",
  },
  {
    key: "security_anomaly_alert",
    priorityKey: "admin_owner_gov_prio_high",
    priority: "Tinggi",
    statusOnKey: "admin_owner_gov_sec_on",
    statusOn: "Metrik 4xx/5xx Real-Time",
    statusOffKey: "admin_owner_gov_sec_off",
    statusOff: "Monitoring Standar",
    titleKey: "admin_owner_gov_sec_title",
    title: "Alert Anomali Keamanan & Pemantauan Error 5xx",
    descKey: "admin_owner_gov_sec_desc",
    desc: "Pantau percobaan login gagal berulang, token invalid, serta trafik 4xx/5xx per room agar owner proaktif menjaga stabilitas.",
  },
  {
    key: "soft_delete_grace",
    priorityKey: "admin_owner_gov_prio_med",
    priority: "Menengah",
    statusOnKey: "admin_owner_gov_del_on",
    statusOn: "Download Backup + Suspend Aktif",
    statusOffKey: "admin_owner_gov_del_off",
    statusOff: "Hapus Langsung Tersedia",
    titleKey: "admin_owner_gov_del_title",
    title: "Soft-Delete Grace Period & Export Final Sebelum Hapus Room",
    descKey: "admin_owner_gov_del_desc",
    desc: "Suspend workspace terlebih dahulu dan unduh JSON backup final sebelum penghapusan permanen data klien.",
  },
];

const AUDIT_CATEGORY_OPTIONS = [
  { value: "all", label: "Semua Kategori" },
  { value: "security", label: "Keamanan & Auth" },
  { value: "room", label: "Manajemen Room" },
  { value: "user", label: "Sesi Pengguna" },
  { value: "billing", label: "Billing & Paket" },
  { value: "broadcast", label: "Siaran Pengumuman" },
  { value: "ads", label: "Placement Ads" },
  { value: "system", label: "Sistem & Backup" },
];

const ROLE_OPTIONS = [
  { value: "", label: "Semua Peran" },
  { value: "super_admin", label: "Super Admin" },
  { value: "workspace_admin", label: "Workspace Admin" },
  { value: "department_manager", label: "Department Manager" },
  { value: "project_manager", label: "Project Manager" },
  { value: "employee", label: "Anggota Tim" },
];

function formatIdr(num) {
  return `Rp ${Number(num || 0).toLocaleString("id-ID")}`;
}

function formatUptime(totalSec) {
  const sec = Math.max(0, Math.floor(Number(totalSec || 0)));
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (d > 0) return `${d}h ${h}j ${m}m`;
  if (h > 0) return `${h}j ${m}m ${s}d`;
  if (m > 0) return `${m}m ${s}d`;
  return `${s}d`;
}

function getIndoGreeting(tr = (_k, fb) => fb) {
  const hr = new Date().getHours();
  if (hr < 11) return tr("dash_greet_morning", "Selamat Pagi");
  if (hr < 15) return tr("dash_greet_afternoon", "Selamat Siang");
  if (hr < 18) return tr("dash_greet_evening", "Selamat Sore");
  return tr("dash_greet_night", "Selamat Malam");
}

const RealtimeAnalyticsCard = memo(function RealtimeAnalyticsCard({
  activitySeries = [],
  revenueSeries = [],
  rooms = [],
  kpis = {},
  lastUpdatedAt,
  chartRange,
  onChangeRange,
  compact = false,
  tr = (_k, fb) => fb,
}) {
  const roomChartData = useMemo(
    () =>
      rooms.map((r) => ({
        name: r.name?.length > 14 ? `${r.name.slice(0, 14)}…` : r.name || r.slug,
        members: Number(r.active_members || 0),
        tasks: Number(r.tasks_count || 0),
        posts: Number(r.posts_count || 0),
      })),
    [rooms]
  );

  const totalWork7d = activitySeries.reduce((s, p) => s + Number(p.work_actions || 0), 0);
  const totalCollab7d = activitySeries.reduce((s, p) => s + Number(p.collaboration || 0), 0);
  const totalRev6m = revenueSeries.reduce((s, p) => s + Number(p.revenue || 0), 0);
  const totalPaid6m = revenueSeries.reduce((s, p) => s + Number(p.paid_count || 0), 0);
  const totalTasksAll = rooms.reduce((s, r) => s + Number(r.tasks_count || 0), 0);
  const activeRoomsCount = Number(kpis?.active_rooms ?? rooms.filter((r) => r.status === "active").length);
  const totalUsersAll = Number(kpis?.total_users ?? rooms.reduce((s, r) => s + Number(r.active_members || 0), 0));
  const onlineUsersNow = Number(kpis?.online_users ?? 0);

  const formatCompactIdr = (v) => {
    const n = Number(v || 0);
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}jt`;
    if (n >= 1_000) return `${Math.round(n / 1_000)}rb`;
    return String(n);
  };

  return (
    <section
      className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 sm:p-6 shadow-2xs space-y-5"
      data-testid="owner-realtime-analytics"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rose-50 text-brand dark:bg-rose-950/40">
            <TrendingUp size={18} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-ink">
                {tr("admin_owner_chart_title_v2", "Analitik Aktivitas & Pertumbuhan Platform")}
              </h2>
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                · {tr("admin_owner_chart_live", "Live")}{lastUpdatedAt ? ` · ${lastUpdatedAt}` : ""}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-sub">
              {tr(
                "admin_owner_chart_sub_v2",
                "Pantau aktivitas kerja harian (tugas, postingan & pesan), adopsi anggota tiap workspace room, dan tren pendapatan langganan."
              )}
            </p>
          </div>
        </div>

        <div className="inline-flex rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/70 p-1">
          {[
            { id: "activity", label: tr("admin_owner_chart_range_activity", "Aktivitas (7 Hari)") },
            { id: "rooms", label: tr("admin_owner_chart_range_rooms_v2", "Adopsi per Room") },
            { id: "revenue", label: tr("admin_owner_chart_range_revenue", "Pendapatan (6 Bln)") },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeRange(tab.id)}
              data-testid={`analytics-range-${tab.id}`}
              className={`h-8 rounded-xl px-3 text-xs font-bold whitespace-nowrap shrink-0 transition-colors duration-75 ease-out cursor-pointer ${
                chartRange === tab.id
                  ? "bg-surface text-ink shadow-2xs"
                  : "text-sub hover:text-ink hover:bg-surface/50"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {chartRange === "revenue" ? (
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-surface2/40 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold text-sub">Pendapatan (6 Bulan)</p>
            <p className="mt-0.5 text-lg font-extrabold text-emerald-600 dark:text-emerald-400 font-sans tabular-nums">
              {formatIdr(totalRev6m)}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-surface2/40 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold text-sub">Transaksi Lunas</p>
            <p className="mt-0.5 text-lg font-extrabold text-ink font-sans tabular-nums">
              {totalPaid6m} transaksi
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-surface2/40 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold text-sub">Workspace Aktif</p>
            <p className="mt-0.5 text-lg font-extrabold text-blue-600 dark:text-blue-400 font-sans tabular-nums">
              {activeRoomsCount} / {rooms.length} room
            </p>
          </div>
        </div>
      ) : chartRange === "rooms" ? (
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-surface2/40 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold text-sub">Total Anggota Aktif</p>
            <p className="mt-0.5 text-lg font-extrabold text-blue-600 dark:text-blue-400 font-sans tabular-nums">
              {totalUsersAll} user
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-surface2/40 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold text-sub">Total Tugas Lintas Room</p>
            <p className="mt-0.5 text-lg font-extrabold text-ink font-sans tabular-nums">
              {totalTasksAll} tugas
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-surface2/40 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold text-sub">Workspace Aktif</p>
            <p className="mt-0.5 text-lg font-extrabold text-emerald-600 dark:text-emerald-400 font-sans tabular-nums">
              {activeRoomsCount} / {rooms.length} room
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-surface2/40 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold text-sub">Tugas &amp; Postingan (7 Hari)</p>
            <p className="mt-0.5 text-lg font-extrabold text-ink font-sans tabular-nums">
              {totalWork7d} aktivitas
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-surface2/40 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold text-sub">Pesan &amp; Kolaborasi (7 Hari)</p>
            <p className="mt-0.5 text-lg font-extrabold text-blue-600 dark:text-blue-400 font-sans tabular-nums">
              {totalCollab7d} pesan
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-surface2/40 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold text-sub">Pengguna Online Saat Ini</p>
            <p className="mt-0.5 text-lg font-extrabold text-emerald-600 dark:text-emerald-400 font-sans tabular-nums">
              {onlineUsersNow} / {totalUsersAll} user
            </p>
          </div>
        </div>
      )}

      <div className={compact ? "h-[240px] w-full" : "h-[290px] w-full"}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={compact ? 220 : 260} debounce={0}>
          {chartRange === "rooms" ? (
            <BarChart data={roomChartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 11, fill: "#64748B", fontWeight: 600, fontFamily: '"Plus Jakarta Sans", sans-serif' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "#64748B", fontFamily: '"Plus Jakarta Sans", sans-serif' }}
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: "16px",
                  border: "1px solid #E2E8F0",
                  boxShadow: "0 10px 25px rgba(15,23,42,0.08)",
                  fontSize: "12px",
                  fontFamily: '"Plus Jakarta Sans", sans-serif',
                }}
              />
              <Bar dataKey="members" name="Anggota Aktif" fill="#3B82F6" radius={[8, 8, 0, 0]} maxBarSize={42} isAnimationActive={false} />
              <Bar dataKey="tasks" name="Total Tugas" fill="#FF5364" radius={[8, 8, 0, 0]} maxBarSize={42} isAnimationActive={false} />
            </BarChart>
          ) : chartRange === "revenue" ? (
            <AreaChart data={revenueSeries} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="gradOwnerRevenue" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: "#64748B", fontWeight: 600, fontFamily: '"Plus Jakarta Sans", sans-serif' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "#64748B", fontFamily: '"Plus Jakarta Sans", sans-serif' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={formatCompactIdr}
              />
              <Tooltip
                formatter={(value) => [formatIdr(value), "Pendapatan Langganan"]}
                contentStyle={{
                  borderRadius: "16px",
                  border: "1px solid #E2E8F0",
                  boxShadow: "0 10px 25px rgba(15,23,42,0.08)",
                  fontSize: "12px",
                  fontFamily: '"Plus Jakarta Sans", sans-serif',
                }}
              />
              <Area
                type="monotone"
                dataKey="revenue"
                name="Pendapatan Langganan"
                stroke="#10B981"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#gradOwnerRevenue)"
                isAnimationActive={false}
              />
            </AreaChart>
          ) : (
            <AreaChart data={activitySeries} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="gradOwnerWork" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#FF5364" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#FF5364" stopOpacity={0.0} />
                </linearGradient>
                <linearGradient id="gradOwnerCollab" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="#3B82F6" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: "#64748B", fontWeight: 600, fontFamily: '"Plus Jakarta Sans", sans-serif' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "#64748B", fontFamily: '"Plus Jakarta Sans", sans-serif' }}
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: "16px",
                  border: "1px solid #E2E8F0",
                  boxShadow: "0 10px 25px rgba(15,23,42,0.08)",
                  fontSize: "12px",
                  fontFamily: '"Plus Jakarta Sans", sans-serif',
                }}
              />
              <Area
                type="monotone"
                dataKey="work_actions"
                name="Tugas & Postingan"
                stroke="#FF5364"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#gradOwnerWork)"
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="collaboration"
                name="Pesan Tim"
                stroke="#3B82F6"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#gradOwnerCollab)"
                isAnimationActive={false}
              />
            </AreaChart>
          )}
        </ResponsiveContainer>
      </div>
    </section>
  );
});

export default function PlatformOwnerConsole() {
  const navigate = useNavigate();
  const { t: tr, me, session } = useApp();
  const seasonalTheme = useSeasonalTheme();
  const [ownerToken, setOwnerToken] = useState(() => getPlatformOwnerToken());
  const [ownerUser, setOwnerUser] = useState(() => getPlatformOwnerCachedUser());
  const [authState, setAuthState] = useState(() => (getPlatformOwnerToken() ? "authorized" : "checking"));
  const [authErrorMsg, setAuthErrorMsg] = useState("");
  const [busyAuth, setBusyAuth] = useState(false);

  // Dashboard state
  const [activeTab, setActiveTab] = useState("rooms");
  const [copywritingMounted, setCopywritingMounted] = useState(false);
  const activeTabRef = useRef("rooms");
  const usersLoadedRef = useRef(false);
  const auditLoadedRef = useRef(false);
  const sysHealthLoadedRef = useRef(false);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [plansDraft, setPlansDraft] = useState([]);
  const [gatewayDraft, setGatewayDraft] = useState({
    mode: "sandbox",
    live_provider: "midtrans",
    midtrans_is_production: false,
    enabled_channels: ["qris", "va_bca", "va_mandiri", "va_bni", "gopay", "ovo", "dana"],
  });
  const [busyAction, setBusyAction] = useState("");
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [chartRange, setChartRange] = useState("activity");
  const [lastUpdatedAt, setLastUpdatedAt] = useState("");

  // Rooms tab filters & inline delete confirmation
  const [roomSearch, setRoomSearch] = useState("");
  const [roomStatusFilter, setRoomStatusFilter] = useState("all");
  const [confirmDeleteRoomSlug, setConfirmDeleteRoomSlug] = useState("");

  // Deep Room Inspector Drawer state
  const [inspectSlug, setInspectSlug] = useState("");
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectData, setInspectData] = useState(null);
  const [inspectDraft, setInspectDraft] = useState({
    platform_handle: "@aslispace",
    brand_name: "",
    tagline: "",
    description: "",
    org_levels: "",
    logo_file_id: null,
    login_image_file_id: null,
    max_members_override: "",
    storage_mb_override: "",
    expires_at: "",
    custom_domain: "",
    sales_enabled: true,
    hr_enabled: true,
    marketing_enabled: true,
    studio_enabled: true,
    games_enabled: true,
    marketplace_enabled: true,
    asli_assistant_enabled: true,
    sidebar_order: [...DEFAULT_SIDEBAR_ORDER],
    notification_sound_config: { ...DEFAULT_WS_SOUND_CONFIG },
    maintenance_mode: false,
    maintenance_message: "",
  });
  const [roomBrandingUploadingSlot, setRoomBrandingUploadingSlot] = useState("");
  const roomLogoInputRef = useRef(null);
  const roomLoginImgInputRef = useRef(null);

  useEffect(() => {
    if (!inspectSlug) return undefined;
    const onKeyDown = (e) => {
      if (e.key !== "Escape" && e.key !== "Esc") return;
      if (document.querySelector('[data-radix-popper-content-wrapper], [role="alertdialog"]')) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation?.();
      setInspectSlug("");
      setInspectData(null);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [inspectSlug]);

  // Cross-room Users Directory state
  const [userSearch, setUserSearch] = useState("");
  const [userRoomFilter, setUserRoomFilter] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState("");
  const [usersDirectory, setUsersDirectory] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);

  // Broadcast & Maintenance state
  const [globalMaintEnabled, setGlobalMaintEnabled] = useState(false);
  const [globalMaintMessage, setGlobalMaintMessage] = useState("");
  const [annTitle, setAnnTitle] = useState("");
  const [annMessage, setAnnMessage] = useState("");
  const [annSeverity, setAnnSeverity] = useState("info");
  const [annScope, setAnnScope] = useState("all");
  const [annSelectedSlugs, setAnnSelectedSlugs] = useState([]);
  const [annExpiresAt, setAnnExpiresAt] = useState("");

  // Placement Ads (4:5 vertical sidebar — Superpower Admin only)
  const [adEditingId, setAdEditingId] = useState("");
  const [adTitle, setAdTitle] = useState("");
  const [adCaption, setAdCaption] = useState("");
  const [adSponsorLabel, setAdSponsorLabel] = useState("Sorotan");
  const [adCtaLabel, setAdCtaLabel] = useState("Pelajari Selengkapnya");
  const [adCtaUrl, setAdCtaUrl] = useState("");
  const [adImageUrl, setAdImageUrl] = useState("__default_mockup__");
  const [adScope, setAdScope] = useState("all");
  const [adSelectedSlugs, setAdSelectedSlugs] = useState([]);
  const [adPriority, setAdPriority] = useState("10");
  const [adExpiresAt, setAdExpiresAt] = useState("");
  const [adIsActive, setAdIsActive] = useState(true);
  const [adUploading, setAdUploading] = useState(false);
  const adFileInputRef = useRef(null);

  // Platform Login Branding & Global Browser Icon (Superpower Admin only)
  const DEFAULT_PLATFORM_LOGIN_LOGO = "/assets/aistudio/Asset_1_2x_7df3eec2.png";
  const DEFAULT_PLATFORM_FAVICON = "/assets/aistudio/657343220_18309991366279811_6828424809008890253_n_c00cf220.png";
  const DEFAULT_PLATFORM_LOGIN_HERO_IMAGE = "/assets/aistudio/SIGN_DEPAN_2_86dd649d.jpg";
  const [loginLogoUrl, setLoginLogoUrl] = useState(DEFAULT_PLATFORM_LOGIN_LOGO);
  const [loginLogoFileId, setLoginLogoFileId] = useState(null);
  const [globalFaviconUrl, setGlobalFaviconUrl] = useState(DEFAULT_PLATFORM_FAVICON);
  const [globalFaviconFileId, setGlobalFaviconFileId] = useState(null);
  const [loginHeroImageUrl, setLoginHeroImageUrl] = useState(DEFAULT_PLATFORM_LOGIN_HERO_IMAGE);
  const [loginHeroImageFileId, setLoginHeroImageFileId] = useState(null);
  const [wrappedBannerUrl, setWrappedBannerUrl] = useState("");
  const [wrappedBannerFileId, setWrappedBannerFileId] = useState(null);
  const DEFAULT_ASLI_STUDIO_EYEBROW = "Mulai Membuat";
  const DEFAULT_ASLI_STUDIO_TITLE = "Desain, Edit Foto, dalam Satu Editor";
  const DEFAULT_ASLI_STUDIO_SUBTITLE =
    "Buat desain visual, edit dan retouch foto, atur compositing, hingga export—semua dalam satu workspace.";
  const [asliStudioBannerEyebrow, setAsliStudioBannerEyebrow] = useState(DEFAULT_ASLI_STUDIO_EYEBROW);
  const [asliStudioBannerTitle, setAsliStudioBannerTitle] = useState(DEFAULT_ASLI_STUDIO_TITLE);
  const [asliStudioBannerSubtitle, setAsliStudioBannerSubtitle] = useState(DEFAULT_ASLI_STUDIO_SUBTITLE);
  const [asliStudioBannerUrl, setAsliStudioBannerUrl] = useState("");
  const [asliStudioBannerFileId, setAsliStudioBannerFileId] = useState(null);
  const DEFAULT_GAME_DESCRIPTION =
    "Pilih kuis siap pakai atau buat baru, buka radar lobi QR Code (peserta HP langsung masuk tanpa login & pilih avatar), lalu bagikan gambar podium pemenang ke Beranda.";
  const [gameHubTitle, setGameHubTitle] = useState("Game");
  const [gameName, setGameName] = useState("ASLISPACE LIVE QUIZ");
  const [gameBrandPrefix, setGameBrandPrefix] = useState("ASLISPACE");
  const [gameBrandAccent, setGameBrandAccent] = useState("LIVE QUIZ");
  const [gameDescription, setGameDescription] = useState(DEFAULT_GAME_DESCRIPTION);
  const [gameCoverUrl, setGameCoverUrl] = useState("");
  const [gameCoverFileId, setGameCoverFileId] = useState(null);
  const [gameLogoUrl, setGameLogoUrl] = useState("");
  const [gameLogoFileId, setGameLogoFileId] = useState(null);
  const [gameMascotUrl, setGameMascotUrl] = useState("");
  const [gameMascotFileId, setGameMascotFileId] = useState(null);
  const [gamePlanetUrl, setGamePlanetUrl] = useState("");
  const [gamePlanetFileId, setGamePlanetFileId] = useState(null);
  const [gameJoinBaseUrl, setGameJoinBaseUrl] = useState("");
  const [gameJoinPath, setGameJoinPath] = useState("/play");
  const [loginHeading, setLoginHeading] = useState("Selamat Datang Kembali");
  const [loginSubtitle, setLoginSubtitle] = useState("");
  const [loginFooterNote, setLoginFooterNote] = useState("Autentikasi Google terisolasi aman per workspace room.");
  const [themeTransitionMode, setThemeTransitionMode] = useState(DEFAULT_THEME_TRANSITION_MODE);
  const [themeTransitionDuration, setThemeTransitionDuration] = useState(DEFAULT_THEME_TRANSITION_DURATION);
  const [themeTransitionDurationMs, setThemeTransitionDurationMs] = useState(DEFAULT_THEME_TRANSITION_DURATION_MS);
  const [brandingUploadingSlot, setBrandingUploadingSlot] = useState("");
  const [loginPreviewTheme, setLoginPreviewTheme] = useState("dark");
  const loginLogoInputRef = useRef(null);
  const globalFaviconInputRef = useRef(null);
  const loginHeroInputRef = useRef(null);
  const wrappedBannerInputRef = useRef(null);
  const asliStudioBannerInputRef = useRef(null);
  const gameCoverInputRef = useRef(null);
  const gameLogoInputRef = useRef(null);
  const gameMascotInputRef = useRef(null);
  const gamePlanetInputRef = useRef(null);

  // Security & Audit Logs state
  const [auditCatFilter, setAuditCatFilter] = useState("all");
  const [auditSearch, setAuditSearch] = useState("");
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);

  // System Health & Runtime state
  const [sysHealth, setSysHealth] = useState(null);
  const [sysHealthLoading, setSysHealthLoading] = useState(false);

  // Backup snapshot inline delete confirm
  const [confirmDeleteSnapId, setConfirmDeleteSnapId] = useState("");

  // Account Settings state (Google OAuth only — no password/passkey)
  const [accountName, setAccountName] = useState(() => ownerUser?.name || "");
  const [accountJobTitle, setAccountJobTitle] = useState(
    () => ownerUser?.job_title || tr("admin_owner_default_job_title", "Superpower Platform Owner")
  );
  const [accountPhone, setAccountPhone] = useState(() => ownerUser?.phone || "");
  const [confirmResetAction, setConfirmResetAction] = useState(null);
  const [newOwnerEmail, setNewOwnerEmail] = useState("");
  const [newOwnerName, setNewOwnerName] = useState("");

  const mainScrollRef = useRef(null);
  const { containerRef, wideLayout, toggleWideLayout } = useSmoothExpandWidth("circle_platform_owner_wide_layout");

  const sidebarTabGroups = useMemo(
    () =>
      SIDEBAR_GROUPS.map((g) => ({
        label: g.groupLabel,
        options: g.items.map((t) => ({ value: t.id, label: tr(t.key, t.label) })),
      })),
    [tr]
  );

  const roomPlanOptions = useMemo(
    () =>
      (data?.plans || []).map((p) => ({
        value: p.id,
        label: `${p.name} (${p.max_members} m)`,
      })),
    [data?.plans]
  );

  const workspaceIsOwner = Boolean(me?.is_platform_owner || session?.user?.is_platform_owner);

  // Silent Google OAuth auto-verify on /asli-console; never show 404 here (stealth 404 applies to /platform-owner)
  useEffect(() => {
    if (ownerToken) {
      setAuthState("authorized");
      setAuthErrorMsg("");
      return;
    }
    let cancelled = false;
    setAuthState("checking");

    (async () => {
      try {
        const fb = await waitForFirebaseCurrentUser(1600);
        if (cancelled) return;
        if (fb?.idToken) {
          const res = await api.post("/platform-owner/auth", {
            mode: "google",
            idToken: fb.idToken,
          });
          if (cancelled) return;
          setPlatformOwnerSession(res.data.token, res.data.owner);
          setOwnerToken(res.data.token);
          setOwnerUser(res.data.owner);
          setAuthErrorMsg("");
          setAuthState("authorized");
          return;
        }
      } catch {
        // Fall through to Google OAuth account chooser so owner can verify with registered Google account
      }

      if (cancelled) return;
      setAuthState("needs_google_verify");
    })();

    return () => {
      cancelled = true;
    };
  }, [ownerToken]);

  const handleGoogleOwnerSignIn = async () => {
    setBusyAuth(true);
    setAuthErrorMsg("");
    try {
      const authRes = await googleBasicSignIn();
      const fbUser = authRes?.user || authRes;
      const tokenVal = authRes?.idToken || (await fbUser?.getIdToken?.().catch(() => "")) || "";
      if (!tokenVal) {
        throw new Error("Token verifikasi Google OAuth tidak ditemukan.");
      }
      const res = await api.post("/platform-owner/auth", {
        mode: "google",
        idToken: tokenVal,
      });
      setPlatformOwnerSession(res.data.token, res.data.owner);
      setOwnerToken(res.data.token);
      setOwnerUser(res.data.owner);
      setAuthErrorMsg("");
      setAuthState("authorized");
      toast.success(tr("admin_owner_google_auth_ok", "Terautentikasi sebagai Platform Owner!"));
    } catch (err) {
      const msg =
        err?.response?.status === 403
          ? errMsg(
              err,
              tr(
                "admin_owner_google_no_access",
                "Akun Google yang dipilih tidak terdaftar sebagai Platform Owner. Silakan pilih akun Google Platform Owner yang terdaftar."
              )
            )
          : errMsg(err, tr("admin_owner_google_no_access", "Akun Google tidak memiliki akses Platform Owner."));
      setAuthErrorMsg(msg);
      toast.error(msg);
    } finally {
      setBusyAuth(false);
    }
  };

  const handleTabChange = useCallback((nextTab) => {
    if (!nextTab || nextTab === activeTabRef.current) return;
    activeTabRef.current = nextTab;
    if (nextTab === "copywriting") {
      setCopywritingMounted(true);
    }
    setActiveTab(nextTab);
    setConfirmResetAction(null);
    setConfirmDeleteRoomSlug("");
    setConfirmDeleteSnapId("");
  }, []);

  useLayoutEffect(() => {
    activeTabRef.current = activeTab;
    const scroller = mainScrollRef.current;
    if (scroller && scroller.scrollTop > 0) {
      scroller.scrollTop = 0;
    }
  }, [activeTab]);

  const ownerHeaders = useCallback(
    (tok = ownerToken) => ({ "X-Platform-Owner-Token": tok }),
    [ownerToken]
  );

  const handleUnauthorized = useCallback(() => {
    setPlatformOwnerSession(null, null);
    setOwnerToken(null);
    setOwnerUser(null);
    setData(null);
    setAuthState("needs_google_verify");
    toast.error(tr("admin_owner_session_expired", "Sesi Platform Owner berakhir. Silakan verifikasi ulang akun Google."));
  }, [tr]);

  const loadDashboard = useCallback(
    async (tok = ownerToken, { silent = false } = {}) => {
      if (!tok) return;
      if (!silent) setLoading(true);
      try {
        const res = await api.get("/platform-owner/dashboard", { headers: ownerHeaders(tok), noCache: true });
        setData(res.data);
        setLastUpdatedAt(format(new Date(), "HH:mm:ss"));
        if (res.data?.owner) {
          if (!silent) {
            setOwnerUser(res.data.owner);
            setPlatformOwnerSession(tok, res.data.owner);
            setAccountName(res.data.owner.name || "");
            setAccountJobTitle(
              res.data.owner.job_title || tr("admin_owner_default_job_title", "Superpower Platform Owner")
            );
            setAccountPhone(res.data.owner.phone || "");
          } else {
            setOwnerUser((prev) => {
              const nextStr = JSON.stringify(res.data.owner);
              const prevStr = prev ? JSON.stringify(prev) : "";
              if (nextStr === prevStr) return prev;
              setPlatformOwnerSession(tok, res.data.owner);
              return res.data.owner;
            });
          }
        }
        if (!silent) {
          if (Array.isArray(res.data?.plans)) {
            setPlansDraft(res.data.plans);
          }
          if (res.data?.gateway) {
            setGatewayDraft({
              mode: res.data.gateway.mode || "sandbox",
              live_provider: res.data.gateway.live_provider || "midtrans",
              midtrans_is_production: Boolean(res.data.gateway.midtrans_is_production),
              enabled_channels: Array.isArray(res.data.gateway.enabled_channels)
                ? res.data.gateway.enabled_channels
                : ["qris", "va_bca", "va_mandiri", "va_bni", "gopay", "ovo", "dana"],
            });
          }
          if (res.data?.maintenance) {
            setGlobalMaintEnabled(Boolean(res.data.maintenance.enabled));
            setGlobalMaintMessage(res.data.maintenance.message || "");
          }
          if (res.data?.login_branding) {
            setLoginLogoUrl(res.data.login_branding.logo_url || DEFAULT_PLATFORM_LOGIN_LOGO);
            setLoginLogoFileId(res.data.login_branding.logo_file_id || null);
            setGlobalFaviconUrl(res.data.login_branding.favicon_url || DEFAULT_PLATFORM_FAVICON);
            setGlobalFaviconFileId(res.data.login_branding.favicon_file_id || null);
            setLoginHeroImageUrl(res.data.login_branding.hero_image_url || DEFAULT_PLATFORM_LOGIN_HERO_IMAGE);
            setLoginHeroImageFileId(res.data.login_branding.hero_image_file_id || null);
            setWrappedBannerUrl(res.data.login_branding.wrapped_banner_url || "");
            setWrappedBannerFileId(res.data.login_branding.wrapped_banner_file_id || null);
            setAsliStudioBannerEyebrow(
              res.data.login_branding.asli_studio_banner_eyebrow || DEFAULT_ASLI_STUDIO_EYEBROW
            );
            setAsliStudioBannerTitle(
              res.data.login_branding.asli_studio_banner_title || DEFAULT_ASLI_STUDIO_TITLE
            );
            setAsliStudioBannerSubtitle(
              res.data.login_branding.asli_studio_banner_subtitle || DEFAULT_ASLI_STUDIO_SUBTITLE
            );
            setAsliStudioBannerUrl(res.data.login_branding.asli_studio_banner_url || "");
            setAsliStudioBannerFileId(res.data.login_branding.asli_studio_banner_file_id || null);
            setGameHubTitle(res.data.login_branding.game_hub_title || "Game");
            setGameName(res.data.login_branding.game_name || "ASLISPACE LIVE QUIZ");
            setGameBrandPrefix(res.data.login_branding.game_brand_prefix || "ASLISPACE");
            setGameBrandAccent(res.data.login_branding.game_brand_accent || "LIVE QUIZ");
            setGameDescription(res.data.login_branding.game_description || DEFAULT_GAME_DESCRIPTION);
            setGameCoverUrl(res.data.login_branding.game_cover_url || "");
            setGameCoverFileId(res.data.login_branding.game_cover_file_id || null);
            setGameLogoUrl(res.data.login_branding.game_logo_url || "");
            setGameLogoFileId(res.data.login_branding.game_logo_file_id || null);
            setGameMascotUrl(res.data.login_branding.game_mascot_url || "");
            setGameMascotFileId(res.data.login_branding.game_mascot_file_id || null);
            setGamePlanetUrl(res.data.login_branding.game_planet_url || "");
            setGamePlanetFileId(res.data.login_branding.game_planet_file_id || null);
            setGameJoinBaseUrl(res.data.login_branding.game_join_base_url || "");
            setGameJoinPath(res.data.login_branding.game_join_path || "/play");
            setLoginHeading(res.data.login_branding.heading || "Selamat Datang Kembali");
            setLoginSubtitle(res.data.login_branding.subtitle || "");
            setLoginFooterNote(
              res.data.login_branding.footer_note || "Autentikasi Google terisolasi aman per workspace room."
            );
            setThemeTransitionMode(
              sanitizeThemeTransitionMode(res.data.login_branding.theme_transition_mode)
            );
            const loadedDur = sanitizeThemeTransitionDuration(
              res.data.login_branding.theme_transition_duration
            );
            setThemeTransitionDuration(loadedDur);
            setThemeTransitionDurationMs(
              sanitizeThemeTransitionDurationMs(
                res.data.login_branding.theme_transition_duration_ms,
                loadedDur
              )
            );
          }
          if (Array.isArray(res.data?.audit_logs)) {
            setAuditLogs(res.data.audit_logs);
          }
        }
      } catch (err) {
        if (err?.response?.status === 401) {
          handleUnauthorized();
        } else if (!silent) {
          toast.error(errMsg(err, tr("admin_owner_load_err", "Gagal memuat data Platform Owner Console.")));
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [ownerHeaders, ownerToken, tr, handleUnauthorized]
  );

  useEffect(() => {
    if (!ownerToken) return;
    loadDashboard(ownerToken);
    let tick = 0;
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      tick += 1;
      const tab = activeTabRef.current;
      // Poll every 5s on live telemetry tabs; every 30s on static config tabs to avoid unnecessary full-tree re-renders
      if (tab === "rooms" || tab === "telemetry" || tick % 6 === 0) {
        loadDashboard(ownerToken, { silent: true });
      }
    }, 5000);
    return () => clearInterval(id);
  }, [ownerToken, loadDashboard]);

  // Fetch cross-room users directory when on users tab (stale-while-revalidate to avoid skeleton flashes)
  const loadUsersDirectory = useCallback(
    async ({ silent = false } = {}) => {
      if (!ownerToken) return;
      if (!silent) setUsersLoading(true);
      try {
        const params = new URLSearchParams();
        if (userSearch.trim()) params.set("q", userSearch.trim());
        if (userRoomFilter) params.set("room", userRoomFilter);
        if (userRoleFilter) params.set("role", userRoleFilter);
        const res = await api.get(`/platform-owner/users?${params.toString()}`, {
          headers: ownerHeaders(),
          noCache: true,
        });
        setUsersDirectory(Array.isArray(res.data?.users) ? res.data.users : []);
        usersLoadedRef.current = true;
      } catch (err) {
        if (err?.response?.status === 401) handleUnauthorized();
        else if (!silent) toast.error(errMsg(err, "Gagal memuat direktori pengguna lintas room."));
      } finally {
        if (!silent) setUsersLoading(false);
      }
    },
    [ownerToken, userSearch, userRoomFilter, userRoleFilter, ownerHeaders, handleUnauthorized]
  );

  const prevUserSearchRef = useRef(userSearch);
  useEffect(() => {
    if (activeTab !== "users" || !ownerToken) return;
    const searchChanged = prevUserSearchRef.current !== userSearch;
    prevUserSearchRef.current = userSearch;
    const silent = usersLoadedRef.current && !searchChanged;
    if (!searchChanged) {
      loadUsersDirectory({ silent });
      return undefined;
    }
    const t = setTimeout(() => {
      loadUsersDirectory({ silent: usersLoadedRef.current });
    }, 180);
    return () => clearTimeout(t);
  }, [activeTab, ownerToken, userSearch, loadUsersDirectory]);

  // Fetch audit logs when on security tab (stale-while-revalidate)
  const loadAuditLogs = useCallback(
    async ({ silent = false } = {}) => {
      if (!ownerToken) return;
      if (!silent) setAuditLoading(true);
      try {
        const params = new URLSearchParams();
        if (auditCatFilter && auditCatFilter !== "all") params.set("category", auditCatFilter);
        if (auditSearch.trim()) params.set("q", auditSearch.trim());
        const res = await api.get(`/platform-owner/audit-logs?${params.toString()}`, {
          headers: ownerHeaders(),
          noCache: true,
        });
        setAuditLogs(Array.isArray(res.data?.logs) ? res.data.logs : []);
        auditLoadedRef.current = true;
      } catch (err) {
        if (err?.response?.status === 401) handleUnauthorized();
        else if (!silent) toast.error(errMsg(err, "Gagal memuat log audit platform."));
      } finally {
        if (!silent) setAuditLoading(false);
      }
    },
    [ownerToken, auditCatFilter, auditSearch, ownerHeaders, handleUnauthorized]
  );

  const prevAuditSearchRef = useRef(auditSearch);
  useEffect(() => {
    if (activeTab !== "security" || !ownerToken) return;
    const searchChanged = prevAuditSearchRef.current !== auditSearch;
    prevAuditSearchRef.current = auditSearch;
    const silent = (auditLoadedRef.current || auditLogs.length > 0) && !searchChanged;
    if (!searchChanged) {
      loadAuditLogs({ silent });
      return undefined;
    }
    const t = setTimeout(() => {
      loadAuditLogs({ silent: auditLoadedRef.current });
    }, 160);
    return () => clearTimeout(t);
  }, [activeTab, ownerToken, auditSearch, loadAuditLogs]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch system health when on telemetry tab (stale-while-revalidate)
  const loadSystemHealth = useCallback(
    async ({ silent = false } = {}) => {
      if (!ownerToken) return;
      if (!silent) setSysHealthLoading(true);
      try {
        const res = await api.get("/platform-owner/system-health", {
          headers: ownerHeaders(),
          noCache: true,
        });
        setSysHealth(res.data);
        sysHealthLoadedRef.current = true;
      } catch (err) {
        if (err?.response?.status === 401) handleUnauthorized();
        else if (!silent) toast.error(errMsg(err, "Gagal memuat status kesehatan server."));
      } finally {
        if (!silent) setSysHealthLoading(false);
      }
    },
    [ownerToken, ownerHeaders, handleUnauthorized]
  );

  useEffect(() => {
    if (activeTab !== "telemetry" || !ownerToken) return;
    loadSystemHealth({ silent: sysHealthLoadedRef.current });
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      loadSystemHealth({ silent: true });
    }, 5000);
    return () => clearInterval(id);
  }, [activeTab, ownerToken, loadSystemHealth]);

  // Prefetch tab bundles & data on sidebar hover/focus or idle so menu switches feel instant
  const prefetchTab = useCallback(
    (tabId) => {
      if (!ownerToken) return;
      if (tabId === "copywriting") {
        loadPlatformCopywritingPanelModule()
          .then((mod) => mod?.prefetchPlatformCopywriting?.(ownerHeaders()))
          .catch(() => {});
      } else if (tabId === "users" && !usersLoadedRef.current) {
        loadUsersDirectory({ silent: true });
      } else if (tabId === "telemetry" && !sysHealthLoadedRef.current) {
        loadSystemHealth({ silent: true });
      } else if (tabId === "security" && !auditLoadedRef.current) {
        loadAuditLogs({ silent: true });
      }
    },
    [ownerToken, ownerHeaders, loadUsersDirectory, loadSystemHealth, loadAuditLogs]
  );

  useEffect(() => {
    if (!ownerToken) return undefined;
    const warmUp = () => {
      loadPlatformCopywritingPanelModule()
        .then((mod) => mod?.prefetchPlatformCopywriting?.(ownerHeaders()))
        .catch(() => {});
      if (!usersLoadedRef.current) loadUsersDirectory({ silent: true });
      if (!sysHealthLoadedRef.current) loadSystemHealth({ silent: true });
    };
    const timer = setTimeout(warmUp, 700);
    return () => clearTimeout(timer);
  }, [ownerToken]); // eslint-disable-line react-hooks/exhaustive-deps

  // Deep Room Inspector open/refresh
  const openRoomInspector = useCallback(
    async (slug) => {
      if (!ownerToken || !slug) return;
      setInspectSlug(slug);
      setInspectLoading(true);
      try {
        const res = await api.get(`/platform-owner/rooms/${encodeURIComponent(slug)}/inspect`, {
          headers: ownerHeaders(),
          noCache: true,
        });
        setInspectData(res.data);
        const m = res.data?.meta || {};
        const mods = res.data?.modules || {};
        setInspectDraft({
          platform_handle: m.platform_handle || "@aslispace",
          brand_name: m.brand_name || m.name || "",
          tagline: m.tagline || "",
          description: m.description || "",
          org_levels: Array.isArray(m.org_levels) ? m.org_levels.join(", ") : String(m.org_levels || ""),
          logo_file_id: m.logo_file_id || null,
          login_image_file_id: m.login_image_file_id || null,
          max_members_override: m.max_members_override ? String(m.max_members_override) : "",
          storage_mb_override: m.storage_mb_override ? String(m.storage_mb_override) : "",
          expires_at: m.expires_at ? String(m.expires_at).slice(0, 10) : "",
          custom_domain: m.custom_domain || "",
          sales_enabled: mods.sales_enabled !== false,
          hr_enabled: mods.hr_enabled !== false,
          marketing_enabled: mods.marketing_enabled !== false,
          studio_enabled: mods.studio_enabled !== false,
          games_enabled: mods.games_enabled !== false,
          marketplace_enabled: mods.marketplace_enabled !== false,
          asli_assistant_enabled: mods.asli_assistant_enabled !== false,
          sidebar_order: normalizeSidebarOrder(res.data?.sidebar_order),
          notification_sound_config: {
            ...DEFAULT_WS_SOUND_CONFIG,
            ...(res.data?.notification_sound_config || {}),
          },
          maintenance_mode: Boolean(m.maintenance_mode),
          maintenance_message: m.maintenance_message || "",
        });
      } catch (err) {
        if (err?.response?.status === 401) handleUnauthorized();
        else toast.error(errMsg(err, "Gagal membuka inspektor room."));
        setInspectSlug("");
      } finally {
        setInspectLoading(false);
      }
    },
    [ownerToken, ownerHeaders, handleUnauthorized]
  );

  const handleUploadRoomBrandingAsset = async (slot, e) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = "";
    if (!file || !inspectSlug) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Ukuran file maksimal 5 MB.");
      return;
    }
    setRoomBrandingUploadingSlot(slot);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api.post(
        `/platform-owner/rooms/${encodeURIComponent(inspectSlug)}/branding-upload?slot=${encodeURIComponent(slot)}`,
        fd,
        { headers: { ...ownerHeaders(), "Content-Type": "multipart/form-data" } }
      );
      if (res.data?.id) {
        setInspectDraft((prev) => ({
          ...prev,
          ...(slot === "login_image"
            ? { login_image_file_id: res.data.id }
            : { logo_file_id: res.data.id }),
        }));
        toast.success(
          slot === "login_image"
            ? "Gambar halaman login room berhasil diunggah. Klik Simpan Perubahan Room untuk menerapkan."
            : "Foto profil / logo workspace room berhasil diunggah. Klik Simpan Perubahan Room untuk menerapkan."
        );
      }
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengunggah aset branding room."));
    } finally {
      setRoomBrandingUploadingSlot("");
    }
  };

  const handleSaveInspectSettings = async (e) => {
    e.preventDefault();
    if (!inspectSlug) return;
    const cleanBrandName = inspectDraft.brand_name.trim();
    if (!cleanBrandName) {
      toast.error("Nama Workspace tidak boleh kosong.");
      return;
    }
    setBusyAction(`inspect_save_${inspectSlug}`);
    try {
      const payload = {
        ...(isSuperpowerAdmin
          ? { platform_handle: inspectDraft.platform_handle.trim() || "@aslispace" }
          : {}),
        brand_name: cleanBrandName,
        name: cleanBrandName,
        tagline: inspectDraft.tagline.trim(),
        description: inspectDraft.description.trim(),
        org_levels: String(inspectDraft.org_levels || "")
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
        logo_file_id: inspectDraft.logo_file_id || null,
        login_image_file_id: inspectDraft.login_image_file_id || null,
        max_members_override: inspectDraft.max_members_override.trim()
          ? Number(inspectDraft.max_members_override)
          : null,
        storage_mb_override: inspectDraft.storage_mb_override.trim()
          ? Number(inspectDraft.storage_mb_override)
          : null,
        expires_at: inspectDraft.expires_at ? `${inspectDraft.expires_at}T23:59:59.000Z` : "",
        custom_domain: inspectDraft.custom_domain.trim(),
        modules: {
          sales_enabled: Boolean(inspectDraft.sales_enabled),
          hr_enabled: Boolean(inspectDraft.hr_enabled),
          marketing_enabled: Boolean(inspectDraft.marketing_enabled),
          studio_enabled: Boolean(inspectDraft.studio_enabled),
          games_enabled: Boolean(inspectDraft.games_enabled),
          marketplace_enabled: Boolean(inspectDraft.marketplace_enabled),
          asli_assistant_enabled: Boolean(inspectDraft.asli_assistant_enabled),
        },
        sidebar_order: normalizeSidebarOrder(inspectDraft.sidebar_order),
        notification_sound_config: {
          ...DEFAULT_WS_SOUND_CONFIG,
          ...(inspectDraft.notification_sound_config || {}),
        },
        maintenance_mode: Boolean(inspectDraft.maintenance_mode),
        maintenance_message: inspectDraft.maintenance_message.trim(),
      };
      const res = await api.patch(`/platform-owner/rooms/${encodeURIComponent(inspectSlug)}`, payload, {
        headers: ownerHeaders(),
      });
      if (res.data?.inspected) {
        const nextMeta = res.data.inspected?.meta || {};
        setInspectData(res.data.inspected);
        setInspectDraft((prev) => ({
          ...prev,
          platform_handle: nextMeta.platform_handle || prev.platform_handle,
          brand_name: nextMeta.brand_name || nextMeta.name || prev.brand_name,
          tagline: nextMeta.tagline ?? prev.tagline,
          description: nextMeta.description ?? prev.description,
          org_levels: Array.isArray(nextMeta.org_levels)
            ? nextMeta.org_levels.join(", ")
            : prev.org_levels,
          logo_file_id: nextMeta.logo_file_id ?? prev.logo_file_id,
          login_image_file_id: nextMeta.login_image_file_id ?? prev.login_image_file_id,
        }));
      }
      toast.success(`Konfigurasi room "${inspectSlug}" berhasil disimpan!`);
      await loadDashboard(ownerToken, { silent: true });
    } catch (err) {
      toast.error(errMsg(err, "Gagal menyimpan konfigurasi inspektor room."));
    } finally {
      setBusyAction("");
    }
  };

  const handleRegenerateInvite = async () => {
    if (!inspectSlug) return;
    setBusyAction(`regen_${inspectSlug}`);
    try {
      const res = await api.patch(
        `/platform-owner/rooms/${encodeURIComponent(inspectSlug)}`,
        { regenerate_invite: true },
        { headers: ownerHeaders() }
      );
      if (res.data?.inspected) setInspectData(res.data.inspected);
      toast.success("Kode undangan baru berhasil digenerate!");
      await loadDashboard(ownerToken, { silent: true });
    } catch (err) {
      toast.error(errMsg(err, "Gagal regenerasi kode undangan."));
    } finally {
      setBusyAction("");
    }
  };

  const handleForceLogoutUser = async (slug, userId, labelName) => {
    setBusyAction(`kick_${slug}_${userId}`);
    try {
      await api.post(
        `/platform-owner/users/${encodeURIComponent(slug)}/${encodeURIComponent(userId)}/revoke-session`,
        {},
        { headers: ownerHeaders() }
      );
      toast.success(`Sesi aktif "${labelName || userId}" di /w/${slug} telah dicabut.`);
      if (inspectSlug === slug) {
        await openRoomInspector(slug);
      }
      if (activeTab === "users") {
        await loadUsersDirectory();
      }
      await loadDashboard(ownerToken, { silent: true });
    } catch (err) {
      toast.error(errMsg(err, "Gagal mencabut sesi pengguna."));
    } finally {
      setBusyAction("");
    }
  };

  const handleSaveGlobalMaintenance = async (e) => {
    e.preventDefault();
    setBusyAction("save_maint");
    try {
      const res = await api.put(
        "/platform-owner/maintenance",
        {
          enabled: Boolean(globalMaintEnabled),
          message: globalMaintMessage.trim(),
        },
        { headers: ownerHeaders() }
      );
      if (res.data?.maintenance) {
        setGlobalMaintEnabled(Boolean(res.data.maintenance.enabled));
        setGlobalMaintMessage(res.data.maintenance.message || "");
      }
      toast.success(
        globalMaintEnabled
          ? "Mode Maintenance Global AKTIF di seluruh workspace."
          : "Mode Maintenance Global dinonaktifkan."
      );
      await loadDashboard(ownerToken, { silent: true });
    } catch (err) {
      toast.error(errMsg(err, "Gagal menyimpan pengaturan maintenance global."));
    } finally {
      setBusyAction("");
    }
  };

  const handlePublishAnnouncement = async (e) => {
    e.preventDefault();
    if (!annTitle.trim() || !annMessage.trim()) {
      toast.error("Judul dan pesan pengumuman wajib diisi.");
      return;
    }
    if (annScope === "selected" && annSelectedSlugs.length === 0) {
      toast.error("Pilih minimal satu workspace room target.");
      return;
    }
    setBusyAction("publish_ann");
    try {
      const res = await api.post(
        "/platform-owner/announcements",
        {
          title: annTitle.trim(),
          message: annMessage.trim(),
          severity: annSeverity,
          target_scope: annScope,
          target_slugs: annScope === "selected" ? annSelectedSlugs : [],
          expires_at: annExpiresAt ? `${annExpiresAt}T23:59:59.000Z` : null,
        },
        { headers: ownerHeaders() }
      );
      setData((prev) => (prev ? { ...prev, announcements: res.data.announcements } : prev));
      setAnnTitle("");
      setAnnMessage("");
      setAnnExpiresAt("");
      setAnnSelectedSlugs([]);
      toast.success("Pengumuman platform berhasil disiarkan secara real-time!");
      await loadDashboard(ownerToken, { silent: true });
    } catch (err) {
      toast.error(errMsg(err, "Gagal menerbitkan pengumuman platform."));
    } finally {
      setBusyAction("");
    }
  };

  const handleToggleAnnouncement = async (id, nextActive) => {
    setBusyAction(`ann_tog_${id}`);
    try {
      const res = await api.patch(
        `/platform-owner/announcements/${encodeURIComponent(id)}`,
        { is_active: nextActive },
        { headers: ownerHeaders() }
      );
      setData((prev) => (prev ? { ...prev, announcements: res.data.announcements } : prev));
      toast.success(nextActive ? "Pengumuman diaktifkan kembali." : "Pengumuman dinonaktifkan.");
    } catch (err) {
      toast.error(errMsg(err, "Gagal memperbarui status pengumuman."));
    } finally {
      setBusyAction("");
    }
  };

  const handleDeleteAnnouncement = async (id) => {
    setBusyAction(`ann_del_${id}`);
    try {
      const res = await api.delete(`/platform-owner/announcements/${encodeURIComponent(id)}`, {
        headers: ownerHeaders(),
      });
      setData((prev) => (prev ? { ...prev, announcements: res.data.announcements } : prev));
      toast.success("Pengumuman dihapus.");
    } catch (err) {
      toast.error(errMsg(err, "Gagal menghapus pengumuman."));
    } finally {
      setBusyAction("");
    }
  };

  const handleUploadPlatformBrandingAsset = async (slot, e) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = "";
    if (!file) return;
    const maxBytes =
      slot === "wrapped_banner" || slot === "asli_studio_banner" || slot === "game_cover"
        ? 8 * 1024 * 1024
        : 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      toast.error(
        maxBytes === 8 * 1024 * 1024
          ? "Ukuran file maksimal 8 MB."
          : "Ukuran file maksimal 5 MB."
      );
      return;
    }
    setBrandingUploadingSlot(slot);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api.post(`/platform-owner/login-branding/upload?slot=${encodeURIComponent(slot)}`, fd, {
        headers: { ...ownerHeaders(), "Content-Type": "multipart/form-data" },
      });
      if (res.data?.url) {
        if (slot === "favicon") {
          setGlobalFaviconUrl(res.data.url);
          setGlobalFaviconFileId(res.data.id || null);
          toast.success("Icon browser global berhasil diunggah. Klik Simpan untuk menerapkan.");
        } else if (slot === "hero_image") {
          setLoginHeroImageUrl(res.data.url);
          setLoginHeroImageFileId(res.data.id || null);
          toast.success("Gambar halaman login berhasil diunggah. Klik Simpan untuk menerapkan.");
        } else if (slot === "wrapped_banner") {
          setWrappedBannerUrl(res.data.url);
          setWrappedBannerFileId(res.data.id || null);
          toast.success("Pattern banner Q-Recap berhasil diunggah. Klik Simpan untuk menerapkan.");
        } else if (slot === "asli_studio_banner") {
          setAsliStudioBannerUrl(res.data.url);
          setAsliStudioBannerFileId(res.data.id || null);
          toast.success("Gambar banner ASLI Studio berhasil diunggah. Klik Simpan untuk menerapkan.");
        } else if (slot === "game_cover") {
          setGameCoverUrl(res.data.url);
          setGameCoverFileId(res.data.id || null);
          toast.success("Cover game berhasil diunggah. Klik Simpan untuk menerapkan.");
        } else if (slot === "game_logo") {
          setGameLogoUrl(res.data.url);
          setGameLogoFileId(res.data.id || null);
          toast.success("Logo game berhasil diunggah. Klik Simpan untuk menerapkan.");
        } else if (slot === "game_mascot") {
          setGameMascotUrl(res.data.url);
          setGameMascotFileId(res.data.id || null);
          toast.success("Maskot radar game berhasil diunggah. Klik Simpan untuk menerapkan.");
        } else if (slot === "game_planet") {
          setGamePlanetUrl(res.data.url);
          setGamePlanetFileId(res.data.id || null);
          toast.success("Ilustrasi planet radar berhasil diunggah. Klik Simpan untuk menerapkan.");
        } else {
          setLoginLogoUrl(res.data.url);
          setLoginLogoFileId(res.data.id || null);
          toast.success("Logo halaman login berhasil diunggah. Klik Simpan untuk menerapkan.");
        }
      }
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengunggah aset branding platform."));
    } finally {
      setBrandingUploadingSlot("");
    }
  };

  const handleSavePlatformLoginBranding = async (e) => {
    e.preventDefault();
    if (!loginHeading.trim()) {
      toast.error("Judul halaman login wajib diisi.");
      return;
    }
    if (!loginFooterNote.trim()) {
      toast.error("Catatan footer login wajib diisi.");
      return;
    }
    setBusyAction("save_login_branding");
    try {
      const res = await api.put(
        "/platform-owner/login-branding",
        {
          logo_url: loginLogoUrl.trim() || DEFAULT_PLATFORM_LOGIN_LOGO,
          logo_file_id: loginLogoFileId || null,
          favicon_url: globalFaviconUrl.trim() || DEFAULT_PLATFORM_FAVICON,
          favicon_file_id: globalFaviconFileId || null,
          hero_image_url: loginHeroImageUrl.trim() || DEFAULT_PLATFORM_LOGIN_HERO_IMAGE,
          hero_image_file_id: loginHeroImageFileId || null,
          wrapped_banner_url: wrappedBannerUrl.trim(),
          wrapped_banner_file_id: wrappedBannerFileId || null,
          asli_studio_banner_eyebrow: asliStudioBannerEyebrow.trim() || DEFAULT_ASLI_STUDIO_EYEBROW,
          asli_studio_banner_title: asliStudioBannerTitle.trim() || DEFAULT_ASLI_STUDIO_TITLE,
          asli_studio_banner_subtitle: asliStudioBannerSubtitle.trim() || DEFAULT_ASLI_STUDIO_SUBTITLE,
          asli_studio_banner_url: asliStudioBannerUrl.trim(),
          asli_studio_banner_file_id: asliStudioBannerFileId || null,
          game_hub_title: gameHubTitle.trim() || "Game",
          game_name: gameName.trim() || "ASLISPACE LIVE QUIZ",
          game_brand_prefix: gameBrandPrefix.trim() || "ASLISPACE",
          game_brand_accent: gameBrandAccent.trim() || "LIVE QUIZ",
          game_description: gameDescription.trim() || DEFAULT_GAME_DESCRIPTION,
          game_cover_url: gameCoverUrl.trim(),
          game_cover_file_id: gameCoverFileId || null,
          game_logo_url: gameLogoUrl.trim(),
          game_logo_file_id: gameLogoFileId || null,
          game_mascot_url: gameMascotUrl.trim(),
          game_mascot_file_id: gameMascotFileId || null,
          game_planet_url: gamePlanetUrl.trim(),
          game_planet_file_id: gamePlanetFileId || null,
          game_join_base_url: gameJoinBaseUrl.trim(),
          game_join_path: gameJoinPath || "/play",
          heading: loginHeading.trim(),
          subtitle: loginSubtitle.trim(),
          footer_note: loginFooterNote.trim(),
          theme_transition_mode: sanitizeThemeTransitionMode(themeTransitionMode),
          theme_transition_duration: sanitizeThemeTransitionDuration(themeTransitionDuration),
          theme_transition_duration_ms: resolveThemeTransitionDurationMs(
            themeTransitionDuration,
            themeTransitionDurationMs
          ),
        },
        { headers: ownerHeaders() }
      );
      if (res.data?.login_branding) {
        const b = res.data.login_branding;
        setLoginLogoUrl(b.logo_url || DEFAULT_PLATFORM_LOGIN_LOGO);
        setLoginLogoFileId(b.logo_file_id || null);
        setGlobalFaviconUrl(b.favicon_url || DEFAULT_PLATFORM_FAVICON);
        setGlobalFaviconFileId(b.favicon_file_id || null);
        setLoginHeroImageUrl(b.hero_image_url || DEFAULT_PLATFORM_LOGIN_HERO_IMAGE);
        setLoginHeroImageFileId(b.hero_image_file_id || null);
        setWrappedBannerUrl(b.wrapped_banner_url || "");
        setWrappedBannerFileId(b.wrapped_banner_file_id || null);
        setAsliStudioBannerEyebrow(b.asli_studio_banner_eyebrow || DEFAULT_ASLI_STUDIO_EYEBROW);
        setAsliStudioBannerTitle(b.asli_studio_banner_title || DEFAULT_ASLI_STUDIO_TITLE);
        setAsliStudioBannerSubtitle(b.asli_studio_banner_subtitle || DEFAULT_ASLI_STUDIO_SUBTITLE);
        setAsliStudioBannerUrl(b.asli_studio_banner_url || "");
        setAsliStudioBannerFileId(b.asli_studio_banner_file_id || null);
        setGameHubTitle(b.game_hub_title || "Game");
        setGameName(b.game_name || "ASLISPACE LIVE QUIZ");
        setGameBrandPrefix(b.game_brand_prefix || "ASLISPACE");
        setGameBrandAccent(b.game_brand_accent || "LIVE QUIZ");
        setGameDescription(b.game_description || DEFAULT_GAME_DESCRIPTION);
        setGameCoverUrl(b.game_cover_url || "");
        setGameCoverFileId(b.game_cover_file_id || null);
        setGameLogoUrl(b.game_logo_url || "");
        setGameLogoFileId(b.game_logo_file_id || null);
        setGameMascotUrl(b.game_mascot_url || "");
        setGameMascotFileId(b.game_mascot_file_id || null);
        setGamePlanetUrl(b.game_planet_url || "");
        setGamePlanetFileId(b.game_planet_file_id || null);
        setGameJoinBaseUrl(b.game_join_base_url || "");
        setGameJoinPath(b.game_join_path || "/play");
        setLoginHeading(b.heading || "Selamat Datang Kembali");
        setLoginSubtitle(b.subtitle || "");
        setLoginFooterNote(b.footer_note || "Autentikasi Google terisolasi aman per workspace room.");
        setThemeTransitionMode(sanitizeThemeTransitionMode(b.theme_transition_mode));
        const savedDur = sanitizeThemeTransitionDuration(b.theme_transition_duration);
        setThemeTransitionDuration(savedDur);
        setThemeTransitionDurationMs(
          sanitizeThemeTransitionDurationMs(b.theme_transition_duration_ms, savedDur)
        );
        setData((prev) => (prev ? { ...prev, login_branding: b } : prev));
        if (typeof document !== "undefined" && b.favicon_url) {
          ["icon", "shortcut icon", "apple-touch-icon"].forEach((rel) => {
            let link = document.querySelector(`link[rel='${rel}']`);
            if (!link) {
              link = document.createElement("link");
              link.rel = rel;
              document.head.appendChild(link);
            }
            link.href = b.favicon_url;
          });
        }
      }
      toast.success("Branding platform, Q-Recap & aset Game berhasil disimpan!");
      await loadDashboard(ownerToken, { silent: true });
    } catch (err) {
      toast.error(errMsg(err, "Gagal menyimpan branding login & icon browser."));
    } finally {
      setBusyAction("");
    }
  };

  const resetAdForm = () => {
    setAdEditingId("");
    setAdTitle("");
    setAdCaption("");
    setAdSponsorLabel("Sorotan");
    setAdCtaLabel("Pelajari Selengkapnya");
    setAdCtaUrl("");
    setAdImageUrl("__default_mockup__");
    setAdScope("all");
    setAdSelectedSlugs([]);
    setAdPriority("10");
    setAdExpiresAt("");
    setAdIsActive(true);
  };

  const handleEditAdPlacement = (ad) => {
    if (!ad) return;
    setAdEditingId(ad.id);
    setAdTitle(ad.title || "");
    setAdCaption(ad.caption || "");
    setAdSponsorLabel(ad.sponsor_label || "Sorotan");
    setAdCtaLabel(ad.cta_label || "");
    setAdCtaUrl(ad.cta_url || "");
    setAdImageUrl(ad.image_url || "__default_mockup__");
    setAdScope(ad.target_scope === "selected" ? "selected" : "all");
    setAdSelectedSlugs(Array.isArray(ad.target_slugs) ? ad.target_slugs : []);
    setAdPriority(String(ad.priority ?? 10));
    setAdExpiresAt(ad.expires_at ? String(ad.expires_at).slice(0, 10) : "");
    setAdIsActive(ad.is_active !== false);
  };

  const handleUploadAdImage = async (e) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = "";
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error("Ukuran gambar/GIF maksimal 10 MB.");
      return;
    }
    setAdUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api.post("/platform-owner/ads/upload", fd, {
        headers: { ...ownerHeaders(), "Content-Type": "multipart/form-data" },
      });
      if (res.data?.url) {
        setAdImageUrl(res.data.url);
        toast.success("Gambar 4:5 berhasil diunggah.");
      }
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengunggah gambar iklan."));
    } finally {
      setAdUploading(false);
    }
  };

  const handleSaveAdPlacement = async (e) => {
    e.preventDefault();
    if (!adCaption.trim() && !adTitle.trim()) {
      toast.error("Caption atau judul placement ads wajib diisi.");
      return;
    }
    if (adScope === "selected" && adSelectedSlugs.length === 0) {
      toast.error("Pilih minimal satu workspace room target.");
      return;
    }
    setBusyAction("save_ad");
    try {
      const payload = {
        title: adTitle.trim(),
        caption: adCaption.trim(),
        sponsor_label: adSponsorLabel.trim() || "Sorotan",
        cta_label: adCtaLabel.trim(),
        cta_url: adCtaUrl.trim(),
        image_url: adImageUrl.trim() || "__default_mockup__",
        target_scope: adScope,
        target_slugs: adScope === "selected" ? adSelectedSlugs : [],
        priority: Number(adPriority) || 0,
        expires_at: adExpiresAt ? `${adExpiresAt}T23:59:59.000Z` : null,
        is_active: adIsActive,
      };
      const res = adEditingId
        ? await api.patch(`/platform-owner/ads/${encodeURIComponent(adEditingId)}`, payload, {
            headers: ownerHeaders(),
          })
        : await api.post("/platform-owner/ads", payload, { headers: ownerHeaders() });

      setData((prev) => (prev ? { ...prev, ad_placements: res.data.ads } : prev));
      toast.success(
        adEditingId
          ? "Placement ads berhasil diperbarui dan langsung tayang!"
          : "Placement ads 4:5 baru berhasil disimpan!"
      );
      resetAdForm();
      await loadDashboard(ownerToken, { silent: true });
    } catch (err) {
      toast.error(errMsg(err, "Gagal menyimpan placement ads."));
    } finally {
      setBusyAction("");
    }
  };

  const handleToggleAdPlacement = async (id, nextActive) => {
    setBusyAction(`ad_tog_${id}`);
    try {
      const res = await api.patch(
        `/platform-owner/ads/${encodeURIComponent(id)}`,
        { is_active: nextActive },
        { headers: ownerHeaders() }
      );
      setData((prev) => (prev ? { ...prev, ad_placements: res.data.ads } : prev));
      toast.success(nextActive ? "Placement ads diaktifkan." : "Placement ads dijeda.");
    } catch (err) {
      toast.error(errMsg(err, "Gagal memperbarui status placement ads."));
    } finally {
      setBusyAction("");
    }
  };

  const handleDeleteAdPlacement = async (id) => {
    setBusyAction(`ad_del_${id}`);
    try {
      const res = await api.delete(`/platform-owner/ads/${encodeURIComponent(id)}`, {
        headers: ownerHeaders(),
      });
      setData((prev) => (prev ? { ...prev, ad_placements: res.data.ads } : prev));
      if (adEditingId === id) resetAdForm();
      toast.success("Placement ads dihapus.");
    } catch (err) {
      toast.error(errMsg(err, "Gagal menghapus placement ads."));
    } finally {
      setBusyAction("");
    }
  };

  const handleDeleteSnapshot = async (snapId) => {
    setBusyAction(`del_snap_${snapId}`);
    try {
      const res = await api.delete(`/platform-owner/snapshots/${encodeURIComponent(snapId)}`, {
        headers: ownerHeaders(),
      });
      setData((prev) => (prev ? { ...prev, snapshots: res.data.snapshots } : prev));
      setConfirmDeleteSnapId("");
      toast.success("Snapshot cadangan dihapus.");
    } catch (err) {
      toast.error(errMsg(err, "Gagal menghapus snapshot."));
    } finally {
      setBusyAction("");
    }
  };

  const handleRevokeSpecificOwnerSessions = async (targetEmail) => {
    setBusyAction(`rev_owner_${targetEmail}`);
    try {
      const res = await api.post(
        "/platform-owner/account/revoke-sessions",
        { email: targetEmail },
        { headers: ownerHeaders() }
      );
      if (res.data?.token && targetEmail.toLowerCase() === ownerUser?.email?.toLowerCase()) {
        setPlatformOwnerSession(res.data.token, res.data.owner);
        setOwnerToken(res.data.token);
        if (res.data?.owner) setOwnerUser(res.data.owner);
      }
      toast.success(`Seluruh token sesi untuk ${targetEmail} telah dicabut.`);
      if (activeTab === "security") await loadAuditLogs();
      await loadDashboard(ownerToken, { silent: true });
    } catch (err) {
      toast.error(errMsg(err, "Gagal mencabut sesi owner."));
    } finally {
      setBusyAction("");
    }
  };

  const handleDownloadAuditJson = () => {
    try {
      const blob = new Blob([JSON.stringify(auditLogs, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `aslispace-platform-audit-${format(new Date(), "yyyyMMdd-HHmm")}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success("Log audit platform berhasil diunduh.");
    } catch {
      toast.error("Gagal mengunduh file log audit.");
    }
  };

  const handleOwnerLogout = () => {
    setPlatformOwnerSession(null, null);
    setOwnerToken(null);
    setOwnerUser(null);
    setData(null);
    setAuthState("needs_google_verify");
    toast.info(tr("admin_owner_logout_toast", "Keluar dari Platform Owner Console."));
    navigate("/login", { replace: true });
  };

  const handleBackupAll = async () => {
    setBusyAction("backup_all");
    try {
      const res = await api.post("/platform-owner/backup-all", {}, { headers: ownerHeaders() });
      setData((prev) => (prev ? { ...prev, snapshots: res.data.snapshots } : prev));
      toast.success(tr("admin_owner_backup_all_ok", "Snapshot penuh seluruh room berhasil dibuat!"));
      loadDashboard();
    } catch (err) {
      toast.error(errMsg(err, tr("admin_owner_backup_all_err", "Gagal membuat snapshot seluruh room.")));
    } finally {
      setBusyAction("");
    }
  };

  const handleExportRoom = async (slug) => {
    setBusyAction(`export_${slug}`);
    try {
      const res = await api.get(`/platform-owner/rooms/${encodeURIComponent(slug)}/export`, {
        headers: ownerHeaders(),
        responseType: "blob",
      });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = `aslispace-${slug}-backup.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`${tr("admin_owner_export_room_ok", "Backup JSON room diunduh:")} "${slug}"`);
    } catch (err) {
      toast.error(errMsg(err, tr("admin_owner_export_room_err", "Gagal mengekspor data room.")));
    } finally {
      setBusyAction("");
    }
  };

  const handleUpdateRoom = async (slug, patch) => {
    setBusyAction(`room_${slug}`);
    try {
      await api.patch(`/platform-owner/rooms/${encodeURIComponent(slug)}`, patch, {
        headers: ownerHeaders(),
      });
      toast.success(`${tr("admin_owner_update_room_ok", "Room diperbarui:")} "${slug}"`);
      await loadDashboard();
    } catch (err) {
      toast.error(errMsg(err, tr("admin_owner_update_room_err", "Gagal memperbarui konfigurasi room.")));
    } finally {
      setBusyAction("");
    }
  };

  const handleDeleteRoom = async (slug) => {
    setBusyAction(`delete_${slug}`);
    try {
      await api.delete(`/platform-owner/rooms/${encodeURIComponent(slug)}`, {
        headers: ownerHeaders(),
      });
      setConfirmDeleteRoomSlug("");
      if (inspectSlug === slug) {
        setInspectSlug("");
        setInspectData(null);
      }
      toast.success(`${tr("admin_owner_delete_room_ok", "Room dihapus permanen:")} "${slug}"`);
      await loadDashboard();
    } catch (err) {
      toast.error(errMsg(err, tr("admin_owner_delete_room_err", "Gagal menghapus room.")));
    } finally {
      setBusyAction("");
    }
  };

  const handleSavePlans = async () => {
    setBusyAction("save_plans");
    try {
      await api.put("/platform-owner/plans", { plans: plansDraft }, { headers: ownerHeaders() });
      toast.success(tr("admin_owner_save_plans_ok", "Konfigurasi paket & harga SaaS diperbarui!"));
      await loadDashboard();
    } catch (err) {
      toast.error(errMsg(err, tr("admin_owner_save_plans_err", "Gagal menyimpan paket SaaS.")));
    } finally {
      setBusyAction("");
    }
  };

  const handleSaveGateway = async (overrideDraft = null) => {
    const payload = overrideDraft || gatewayDraft;
    setBusyAction("save_gateway");
    try {
      await api.put("/platform-owner/gateway", payload, { headers: ownerHeaders() });
      toast.success(
        `${tr("admin_owner_save_gw_ok_prefix", "Mode gateway berhasil dialihkan ke")} ${
          payload.mode === "sandbox"
            ? tr("admin_owner_gw_sandbox_label", "Sandbox Lokal")
            : `Live (${payload.live_provider.toUpperCase()})`
        }!`
      );
      await loadDashboard();
    } catch (err) {
      toast.error(errMsg(err, tr("admin_owner_save_gw_err", "Gagal menyimpan pengaturan Payment Gateway.")));
    } finally {
      setBusyAction("");
    }
  };

  const handleMarkTxPaid = async (txId) => {
    setBusyAction(`tx_${txId}`);
    try {
      await api.post(
        `/platform-owner/transactions/${encodeURIComponent(txId)}/mark-paid`,
        {},
        { headers: ownerHeaders() }
      );
      toast.success(tr("admin_owner_mark_tx_ok", "Transaksi ditandai lunas & kuota room aktif!"));
      await loadDashboard();
    } catch (err) {
      toast.error(errMsg(err, tr("admin_owner_mark_tx_err", "Gagal menandai transaksi lunas.")));
    } finally {
      setBusyAction("");
    }
  };

  const handleToggleGovernance = async (key, value) => {
    setBusyAction(`gov_${key}`);
    try {
      const res = await api.put(
        "/platform-owner/governance",
        { [key]: value },
        { headers: ownerHeaders() }
      );
      setData((prev) => (prev ? { ...prev, governance: res.data.governance } : prev));
      toast.success(tr("admin_owner_gov_ok", "Kebijakan tata kelola SaaS diperbarui."));
    } catch (err) {
      toast.error(errMsg(err, tr("admin_owner_gov_err", "Gagal memperbarui kebijakan tata kelola.")));
    } finally {
      setBusyAction("");
    }
  };

  const handleSaveAccountProfile = async (e) => {
    e.preventDefault();
    setBusyAction("save_profile");
    try {
      const res = await api.patch(
        "/platform-owner/account/profile",
        {
          name: accountName.trim(),
          job_title: accountJobTitle.trim(),
          phone: accountPhone.trim(),
        },
        { headers: ownerHeaders() }
      );
      setOwnerUser(res.data.owner);
      setPlatformOwnerSession(ownerToken, res.data.owner);
      setAccountName(res.data.owner.name || "");
      setAccountJobTitle(res.data.owner.job_title || "");
      setAccountPhone(res.data.owner.phone || "");
      toast.success(tr("admin_owner_profile_ok", "Profil akun Platform Owner diperbarui!"));
      await loadDashboard(ownerToken, { silent: true });
    } catch (err) {
      toast.error(errMsg(err, tr("admin_owner_profile_err", "Gagal memperbarui profil akun.")));
    } finally {
      setBusyAction("");
    }
  };

  const handleConfirmResetAction = async () => {
    if (!confirmResetAction) return;
    const action = confirmResetAction;
    setBusyAction(`reset_${action}`);
    try {
      if (action === "sessions") {
        const res = await api.post("/platform-owner/account/revoke-sessions", {}, { headers: ownerHeaders() });
        if (res.data?.token) {
          setPlatformOwnerSession(res.data.token, res.data.owner);
          setOwnerToken(res.data.token);
        }
        if (res.data?.owner) setOwnerUser(res.data.owner);
        toast.success(tr("admin_owner_reset_sessions_ok", "Seluruh sesi di perangkat lain telah dicabut."));
      } else if (action === "telemetry") {
        await api.post(
          "/platform-owner/account/reset",
          { mode: "telemetry_only" },
          { headers: ownerHeaders() }
        );
        toast.success(tr("admin_owner_reset_telemetry_ok", "Statistik grafik & counter telemetri berhasil direset."));
        await loadDashboard(ownerToken);
      } else if (action === "defaults") {
        const res = await api.post(
          "/platform-owner/account/reset",
          { mode: "profile_and_governance" },
          { headers: ownerHeaders() }
        );
        if (res.data?.owner) {
          setOwnerUser(res.data.owner);
          setPlatformOwnerSession(ownerToken, res.data.owner);
          setAccountName(res.data.owner.name || "");
          setAccountJobTitle(res.data.owner.job_title || "");
          setAccountPhone(res.data.owner.phone || "");
        }
        toast.success(tr("admin_owner_reset_defaults_ok", "Preferensi profil & kebijakan tata kelola dikembalikan ke bawaan."));
        await loadDashboard(ownerToken);
      }
      setConfirmResetAction(null);
    } catch (err) {
      toast.error(errMsg(err, tr("admin_owner_reset_err", "Gagal menjalankan aksi reset akun.")));
    } finally {
      setBusyAction("");
    }
  };

  const handleAddOwnerAccount = async (e) => {
    e.preventDefault();
    if (!newOwnerEmail.trim()) return;
    setBusyAction("add_owner");
    try {
      const res = await api.post(
        "/platform-owner/account/owners",
        { email: newOwnerEmail.trim(), name: newOwnerName.trim() },
        { headers: ownerHeaders() }
      );
      setData((prev) => (prev ? { ...prev, platform_owners: res.data.platform_owners } : prev));
      setNewOwnerEmail("");
      setNewOwnerName("");
      toast.success(tr("admin_owner_add_owner_ok", "Email Platform Owner baru ditambahkan!"));
    } catch (err) {
      toast.error(errMsg(err, tr("admin_owner_add_owner_err", "Gagal menambahkan akses Platform Owner.")));
    } finally {
      setBusyAction("");
    }
  };

  const handleRemoveOwnerAccount = async (targetEmail) => {
    setBusyAction(`rm_owner_${targetEmail}`);
    try {
      const res = await api.delete("/platform-owner/account/owners", {
        headers: ownerHeaders(),
        data: { email: targetEmail },
      });
      setData((prev) => (prev ? { ...prev, platform_owners: res.data.platform_owners } : prev));
      toast.success(`${tr("admin_owner_rm_owner_ok", "Akses Platform Owner dicabut untuk:")} ${targetEmail}`);
    } catch (err) {
      toast.error(errMsg(err, tr("admin_owner_rm_owner_err", "Gagal mencabut akses Platform Owner.")));
    } finally {
      setBusyAction("");
    }
  };

  const filteredRooms = useMemo(() => {
    const list = data?.rooms || [];
    const q = roomSearch.trim().toLowerCase();
    return list.filter((room) => {
      if (roomStatusFilter === "active" && room.status !== "active") return false;
      if (roomStatusFilter === "suspended" && room.status === "active") return false;
      if (q) {
        const hay = `${room.name || ""} ${room.slug || ""} ${room.owner_email || ""} ${room.custom_domain || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data?.rooms, roomSearch, roomStatusFilter]);

  const roomSelectOptions = useMemo(
    () => [
      { value: "", label: "Semua Workspace Room" },
      ...(data?.rooms || []).map((r) => ({ value: r.slug, label: `${r.name} (/w/${r.slug})` })),
    ],
    [data?.rooms]
  );

  const indoDate = useMemo(() => format(new Date(), "EEEE, d MMMM yyyy", { locale: localeId }), []);
  const consoleBgStyle = useMemo(
    () =>
      bgLayer(
        DEFAULT_BG,
        null,
        typeof document !== "undefined" && document.documentElement.classList.contains("dark")
          ? "dark"
          : "light"
      ).base,
    []
  );

  // Neutral minimal loading screen (never leaks admin copy while checking)
  if (!ownerToken && authState === "checking") {
    return (
      <div data-testid="owner-auth-checking">
        <ProgressLoader label="aslispace" inheritBoot fullScreen />
      </div>
    );
  }

  // Google OAuth verification gate (strictly enforced server-side via Firebase ID token + owner allowlist)
  if (!ownerToken) {
    return (
      <div
        className="flex min-h-screen items-center justify-center bg-background p-4 font-sans tabular-nums animate-owner-enter"
        style={{ fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif' }}
        data-testid="platform-owner-google-verify"
      >
        <div className="w-full max-w-md rounded-[28px] border border-slate-200 dark:border-slate-800 bg-surface p-6 sm:p-8 shadow-xl space-y-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand/10 text-brand">
                <ShieldCheck size={22} />
              </div>
              <div>
                <p className="text-sm font-extrabold tracking-tight text-ink">aslispace</p>
                <p className="text-xs font-medium text-sub">Verifikasi Google Platform Owner</p>
              </div>
            </div>
            <Link
              to="/"
              className="inline-flex h-8 items-center gap-1 rounded-full border px-3 text-xs font-semibold text-sub hover:text-ink whitespace-nowrap shrink-0"
            >
              <ArrowLeft size={13} /> Kembali
            </Link>
          </div>

          <div className="space-y-1.5">
            <h1 className="text-xl font-extrabold tracking-tight text-ink">
              Verifikasi Identitas Google
            </h1>
            <p className="text-xs leading-relaxed text-sub">
              {workspaceIsOwner && me?.email
                ? `Konfirmasikan akun Google terdaftar (${me.email}) melalui Google OAuth untuk membuka sesi Control Plane SaaS.`
                : "Masuk dengan akun Google Platform Owner terdaftar melalui Google OAuth untuk membuka sesi Control Plane SaaS."}
            </p>
          </div>

          {authErrorMsg && (
            <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/80 dark:bg-rose-950/30 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300">
              {authErrorMsg}
            </div>
          )}

          <button
            type="button"
            disabled={busyAuth}
            onClick={handleGoogleOwnerSignIn}
            data-testid="owner-google-signin-btn"
            className="flex h-11 w-full items-center justify-center gap-2.5 rounded-full bg-brand px-5 text-xs font-bold text-white shadow-sm hover:bg-brand-hover transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <KeyRound size={15} />
            <span>{busyAuth ? "Memverifikasi..." : "Verifikasi dengan Google OAuth"}</span>
          </button>
        </div>
      </div>
    );
  }

  const kpis = data?.kpis || {
    total_rooms: 1,
    active_rooms: 1,
    suspended_rooms: 0,
    total_users: 0,
    online_users: 0,
    pending_approvals: 0,
    total_revenue: 0,
    paid_tx_count: 0,
    total_tx_count: 0,
    storage_kb: 0,
    req_24h: 0,
    snapshot_count: 0,
    active_announcements_count: 0,
  };
  const rooms = data?.rooms || [];
  const activitySeries = data?.activity_series || [];
  const revenueSeries = data?.revenue_series || [];
  const transactions = data?.transactions || [];
  const governance = data?.governance || {};
  const snapshots = data?.snapshots || [];
  const announcements = data?.announcements || [];
  const adPlacements = data?.ad_placements || [];
  const isSuperpowerAdmin = ownerUser?.role === "superpower_admin";
  const platformOwners = data?.platform_owners || [];
  const ownerDisplayName = ownerUser?.name?.split(" ")?.[0] || tr("admin_owner_default_name", "Owner");

  return (
    <div
      className="fixed inset-0 flex h-[100dvh] max-h-[100dvh] w-full max-w-[100vw] overflow-hidden overscroll-none bg-background text-ink font-sans tabular-nums animate-owner-enter"
      style={{ fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif' }}
      data-testid="platform-owner-console"
    >
      {/* Left Fixed White Sidebar */}
      <aside
        data-testid="owner-fixed-sidebar"
        className="hidden md:flex fixed inset-y-0 left-0 z-30 w-[260px] h-[100dvh] max-h-[100dvh] shrink-0 flex-col justify-between overflow-hidden overscroll-none border-r border-slate-200/80 dark:border-slate-800 bg-surface p-4 select-none"
      >
        <div className="flex min-h-0 flex-1 flex-col space-y-4">
          <div className="flex items-center gap-3 px-2 pt-1 shrink-0">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand/10 text-brand shrink-0">
              <Layers size={20} />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold tracking-tight text-ink">aslispace</p>
              <p className="truncate text-[11px] font-medium text-sub">
                {tr("admin_owner_sidebar_sub", "Control Plane · Owner")}
              </p>
            </div>
          </div>

          <nav className="min-h-0 flex-1 overflow-y-auto owner-scroll-stable space-y-4 pr-0.5">
            {SIDEBAR_GROUPS.map((group) => (
              <div key={group.groupLabel} className="space-y-1">
                <p className="px-3 text-[11px] font-semibold text-sub">{group.groupLabel}</p>
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleTabChange(item.id)}
                        onMouseEnter={() => prefetchTab(item.id)}
                        onFocus={() => prefetchTab(item.id)}
                        data-testid={`owner-nav-${item.id}`}
                        className={`flex w-full items-center gap-2.5 rounded-2xl border border-transparent px-3 py-2 text-left text-xs font-bold transition-colors duration-100 ease-out cursor-pointer ${
                          isActive
                            ? "bg-brand text-white"
                            : "text-sub hover:bg-surface2 hover:text-ink"
                        }`}
                      >
                        <Icon size={15} className={`shrink-0 ${isActive ? "text-white" : ""}`} />
                        <span className="truncate">{tr(item.key, item.label)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>

        {/* Bottom Owner Info */}
        <div className="space-y-2 border-t border-slate-200/80 dark:border-slate-800 pt-3 shrink-0">
          <button
            type="button"
            onClick={() => handleTabChange("account")}
            className={`w-full rounded-2xl border px-3 py-2 text-left transition-colors duration-100 ease-out cursor-pointer ${
              activeTab === "account"
                ? "border-brand/30 bg-brand/5"
                : "border-transparent bg-surface2/70 hover:bg-surface2"
            }`}
            title={tr("admin_owner_account_btn_title", "Buka Pengaturan Akun Owner")}
          >
            <p className="truncate text-[11px] font-bold text-sub">
              {ownerUser?.name || tr("admin_owner_account_fallback_name", "Akun Platform Owner")}
            </p>
            <p className="mt-0.5 truncate text-xs font-bold text-ink">{ownerUser?.email || "-"}</p>
          </button>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => navigate("/login")}
              className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 dark:border-slate-700 bg-surface px-2.5 text-xs font-semibold text-sub hover:bg-surface2 hover:text-ink transition-colors duration-100 ease-out whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft size={13} /> {tr("admin_owner_nav_workspace", "Workspace")}
            </button>
            <button
              type="button"
              onClick={handleOwnerLogout}
              data-testid="owner-logout-btn"
              className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-600 hover:bg-rose-100 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-950/70 transition-colors duration-100 ease-out whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut size={13} /> {tr("nav_logout", "Keluar")}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="relative flex h-full max-h-full min-w-0 flex-1 flex-col overflow-hidden md:ml-[260px]">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute inset-0" style={consoleBgStyle} />
        </div>
        <main
          ref={mainScrollRef}
          className="relative z-10 min-h-0 flex-1 overflow-y-auto overflow-x-clip overscroll-y-contain owner-scroll-stable"
        >
          <div
            ref={containerRef}
            data-wide={wideLayout ? "true" : "false"}
            className="expandable-page-container mx-auto w-full min-w-0 space-y-6 p-4 sm:p-8"
          >
            {/* Hero + KPI Stagger Container */}
            <div className="space-y-6 animate-owner-stagger">
              {/* Hero Header */}
              <div
                className="flex flex-col gap-3.5 sm:flex-row sm:items-end sm:justify-between"
                data-testid="owner-hero-header"
              >
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-semibold text-sub" data-testid="owner-hero-date">
                    {indoDate}
                    {globalMaintEnabled && (
                      <span className="ml-2 font-bold text-amber-600 dark:text-amber-400">· Mode Maintenance Global Aktif</span>
                    )}
                  </p>
                  <h1 className="mt-0.5 text-2xl sm:text-4xl font-extrabold tracking-tight text-ink leading-[1.3] pb-0.5 break-words">
                    {getIndoGreeting(tr)}, {ownerDisplayName}{" "}
                    <span aria-hidden="true" title={seasonalTheme?.name || undefined}>
                      {seasonalTheme?.emoji || "👋"}
                    </span>
                  </h1>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-3 w-full sm:w-auto min-w-0">
                  <div className="col-span-2 flex md:hidden">
                    <AppSelect
                      value={activeTab}
                      onValueChange={handleTabChange}
                      groups={sidebarTabGroups}
                      placeholder={tr("admin_owner_mobile_menu_ph", "Pilih Menu")}
                      data-testid="owner-mobile-tab-select"
                      className="h-10 w-full rounded-full border-slate-200 dark:border-slate-700 bg-surface px-4 text-xs font-bold text-ink shadow-xs hover:bg-surface2"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={busyAction === "backup_all"}
                    onClick={handleBackupAll}
                    data-testid="owner-backup-all-btn"
                    className="inline-flex h-10 w-full sm:w-auto items-center justify-center gap-2 rounded-full bg-brand px-4 sm:px-5 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-brand-hover transition-colors duration-100 ease-out disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ArchiveRestore size={15} className="shrink-0" />
                    <span className="truncate">
                      {busyAction === "backup_all"
                        ? tr("admin_owner_backing_up", "Membackup...")
                        : tr("admin_owner_backup_all_btn", "Backup Semua Room")}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => loadDashboard()}
                    data-testid="owner-refresh-btn"
                    className="inline-flex h-10 w-full sm:w-auto items-center justify-center gap-2 rounded-full border border-slate-200 dark:border-slate-700 bg-surface px-4 text-xs sm:text-sm font-bold text-ink shadow-xs hover:bg-surface2 hover:border-slate-300 dark:hover:border-slate-600 transition-colors duration-100 ease-out whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RefreshCw size={14} className={`shrink-0 ${loading ? "animate-spin" : ""}`} />
                    <span className="truncate">{tr("admin_owner_refresh_btn", "Refresh Data")}</span>
                  </button>

                  <ExpandWidthButton
                    wideLayout={wideLayout}
                    onToggle={toggleWideLayout}
                    testid="owner-expand-width-btn"
                  />
                </div>
              </div>

              {/* Top 4 KPI Cards */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-sub">
                      {tr("admin_owner_kpi_rooms_title", "Total Workspace Rooms")}
                    </p>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-50 text-brand dark:bg-rose-950/40">
                      <Layers size={15} />
                    </span>
                  </div>
                  <p className="mt-3 text-2xl font-extrabold text-ink font-sans tabular-nums">{kpis.total_rooms}</p>
                  <p className="mt-1 text-xs text-sub font-sans tabular-nums">
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      {kpis.active_rooms} {tr("admin_owner_status_active_lower", "aktif")}
                    </span>{" "}
                    · {kpis.suspended_rooms} {tr("admin_owner_status_suspended_lower", "suspended")}
                  </p>
                </div>

                <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-sub">
                      {tr("admin_owner_kpi_users_title", "Pengguna Lintas Room")}
                    </p>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-blue-950/40">
                      <Users size={15} />
                    </span>
                  </div>
                  <p className="mt-3 text-2xl font-extrabold text-ink font-sans tabular-nums">{kpis.total_users}</p>
                  <p className="mt-1 text-xs text-sub font-sans tabular-nums">
                    {kpis.online_users} {tr("admin_owner_kpi_online", "online")} · {kpis.pending_approvals}{" "}
                    {tr("admin_owner_kpi_pending_approval", "menunggu approval")}
                  </p>
                </div>

                <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-sub">
                      {tr("admin_owner_kpi_rev_title", "Pendapatan Langganan")}
                    </p>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40">
                      <Wallet size={15} />
                    </span>
                  </div>
                  <p className="mt-3 text-2xl font-extrabold text-ink font-sans tabular-nums">
                    {formatIdr(kpis.total_revenue)}
                  </p>
                  <p className="mt-1 text-xs text-sub font-sans tabular-nums">
                    {kpis.paid_tx_count} {tr("admin_owner_kpi_paid_tx", "transaksi lunas")} · {kpis.total_tx_count}{" "}
                    {tr("admin_owner_kpi_total_tx", "total")}
                  </p>
                </div>

                <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-sub">
                      {tr("admin_owner_kpi_traffic_title", "Trafik & Penyimpanan")}
                    </p>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-950/40">
                      <HardDrive size={15} />
                    </span>
                  </div>
                  <p className="mt-3 text-2xl font-extrabold text-ink font-sans tabular-nums">
                    {Number(kpis.storage_kb || 0).toFixed(1)} KB
                  </p>
                  <p className="mt-1 text-xs text-sub font-sans tabular-nums">
                    {kpis.req_24h} {tr("admin_owner_kpi_req24h", "req 24j")} · {kpis.snapshot_count}{" "}
                    {tr("admin_owner_kpi_snapshot", "snapshot")}
                  </p>
                </div>
              </div>
            </div>

            {/* Active Tab Slot */}
            <div>
              {activeTab !== "copywriting" && (
                <div key={activeTab} className="animate-owner-tab">
                  {/* TAB 1: Overview & Rooms */}
                  {activeTab === "rooms" && (
                    <div className="space-y-6">
                  <RealtimeAnalyticsCard
                    activitySeries={activitySeries}
                    revenueSeries={revenueSeries}
                    rooms={rooms}
                    kpis={kpis}
                    lastUpdatedAt={lastUpdatedAt}
                    chartRange={chartRange}
                    onChangeRange={setChartRange}
                    compact
                    tr={tr}
                  />

                  <section
                    className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 sm:p-6 shadow-2xs space-y-4"
                    data-testid="owner-rooms-section"
                  >
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                      <div>
                        <h2 className="text-base font-extrabold text-ink">
                          {tr("admin_owner_rooms_title", "Daftar Workspace Rooms Terisolasi")}
                        </h2>
                        <p className="text-xs text-sub">
                          {tr(
                            "admin_owner_rooms_sub",
                            "Setiap room berjalan dengan route /w/<slug>, database mandiri, kuota dinamis, dan kontrol modul tersendiri."
                          )}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <SearchBar
                          value={roomSearch}
                          onChange={setRoomSearch}
                          placeholder="Cari nama, slug, owner..."
                          className="flex-1 sm:flex-initial sm:w-56 rounded-full px-3.5"
                          data-testid="owner-rooms-search"
                        />

                        <div className="inline-flex rounded-full border border-slate-200/80 dark:border-slate-800 bg-surface2/70 p-0.5">
                          {[
                            { id: "all", label: "Semua" },
                            { id: "active", label: "Aktif" },
                            { id: "suspended", label: "Suspended" },
                          ].map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => setRoomStatusFilter(f.id)}
                              className={`h-8 rounded-full px-3 text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                                roomStatusFilter === f.id
                                  ? "bg-surface text-ink shadow-2xs"
                                  : "text-sub hover:text-ink"
                              }`}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {filteredRooms.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
                        <p className="text-sm font-bold text-ink">Tidak ada workspace room yang cocok</p>
                        <p className="text-xs text-sub">Coba ubah kata kunci pencarian atau pilih filter status lainnya.</p>
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-200/80 dark:divide-slate-800 rounded-2xl border border-slate-200/80 dark:border-slate-800">
                        {filteredRooms.map((room) => (
                          <div
                            key={room.slug}
                            data-testid={`owner-room-row-${room.slug}`}
                            className="flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between hover:bg-surface2/30 transition-colors"
                          >
                            <div className="min-w-0 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2.5">
                                <span className="text-sm font-extrabold text-ink">{room.brand_name || room.name}</span>
                                <span className="rounded-full bg-surface2 px-2 py-0.5 text-[11px] font-bold text-sub">
                                  {room.platform_handle || "@aslispace"}
                                </span>
                                <span className="text-xs font-medium text-sub font-mono">/w/{room.slug}</span>
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                    room.status === "active"
                                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                                      : "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                                  }`}
                                >
                                  {room.status === "active"
                                    ? tr("admin_owner_status_active", "Aktif")
                                    : tr("admin_owner_status_suspended", "Suspended")}
                                </span>
                                {room.maintenance_mode && (
                                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                                    Maintenance
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-sub font-sans tabular-nums">
                                <span>
                                  {tr("admin_owner_room_owner_label", "Owner:")}{" "}
                                  <b className="text-ink">{room.owner_email}</b>
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {tr("admin_owner_room_members_label", "Anggota:")}{" "}
                                  <b className="text-ink">
                                    {room.active_members} / {room.max_members}
                                  </b>
                                  {room.max_members_override ? " (override)" : ""}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {tr("admin_owner_room_storage_label", "Storage:")}{" "}
                                  <b className="text-ink">{room.storage_kb} KB</b>
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1">
                                  {tr("admin_owner_room_code_label", "Kode:")}{" "}
                                  <b className="text-brand">{room.invite_code}</b>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard?.writeText(room.invite_code);
                                      toast.success(tr("admin_owner_invite_copied", "Kode undangan disalin."));
                                    }}
                                    className="text-sub hover:text-ink cursor-pointer"
                                    title={tr("admin_owner_copy_invite_title", "Salin kode undangan")}
                                  >
                                    <Copy size={11} />
                                  </button>
                                </span>
                                {room.custom_domain && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-medium text-indigo-600 dark:text-indigo-400">
                                      {room.custom_domain}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <AppSelect
                                value={room.plan_id}
                                disabled={busyAction === `room_${room.slug}`}
                                onValueChange={(val) => handleUpdateRoom(room.slug, { plan_id: val })}
                                options={roomPlanOptions}
                                placeholder={tr("admin_owner_room_plan_ph", "Pilih Paket")}
                                data-testid={`owner-room-plan-${room.slug}`}
                                className="h-9 min-w-[168px] rounded-full border-slate-200 dark:border-slate-700 bg-surface px-3.5 text-xs font-bold text-ink shadow-2xs hover:bg-surface2"
                              />

                              <button
                                type="button"
                                onClick={() => openRoomInspector(room.slug)}
                                data-testid={`owner-room-inspect-${room.slug}`}
                                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-surface px-3.5 text-xs font-bold text-ink hover:bg-surface2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <Sliders size={13} /> Inspeksi
                              </button>

                              {room.slug !== "asli-workspace" && (
                                <button
                                  type="button"
                                  disabled={busyAction === `room_${room.slug}`}
                                  onClick={() =>
                                    handleUpdateRoom(room.slug, {
                                      status: room.status === "active" ? "suspended" : "active",
                                    })
                                  }
                                  className={`h-9 rounded-full border px-3 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                    room.status === "active"
                                      ? "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/70"
                                      : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-700/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
                                  }`}
                                >
                                  {room.status === "active"
                                    ? tr("admin_owner_btn_suspend", "Suspend")
                                    : tr("admin_owner_btn_activate", "Aktifkan")}
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => handleExportRoom(room.slug)}
                                disabled={busyAction === `export_${room.slug}`}
                                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <Download size={13} /> JSON
                              </button>

                              <Link
                                to={`/w/${room.slug}/login`}
                                className="inline-flex h-9 items-center gap-1 rounded-full bg-ink px-3.5 text-xs font-bold text-surface hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
                              >
                                {tr("admin_owner_btn_open", "Buka")} <ExternalLink size={12} />
                              </Link>

                              {room.slug !== "asli-workspace" &&
                                (confirmDeleteRoomSlug === room.slug ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteRoomSlug("")}
                                      className="h-9 rounded-full border border-slate-200 dark:border-slate-700 bg-surface px-2.5 text-[11px] font-bold text-sub hover:text-ink cursor-pointer"
                                    >
                                      Batal
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busyAction === `delete_${room.slug}`}
                                      onClick={() => handleDeleteRoom(room.slug)}
                                      className="h-9 rounded-full bg-rose-600 px-3 text-[11px] font-bold text-white hover:bg-rose-700 cursor-pointer"
                                    >
                                      Hapus
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteRoomSlug(room.slug)}
                                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-950/70 transition-colors shrink-0 cursor-pointer"
                                    title={tr("admin_owner_btn_delete_room_title", "Hapus Room Permanen")}
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* TAB 2: Direktori Pengguna Lintas Room */}
              {activeTab === "users" && (
                <section
                  className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 sm:p-6 shadow-2xs space-y-5"
                  data-testid="owner-users-section"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-extrabold text-ink">
                        Direktori Pengguna Lintas Room
                      </h2>
                      <p className="text-xs text-sub">
                        Cari anggota di seluruh workspace room, pantau status koneksi aktif, dan cabut sesi login secara instan bila dibutuhkan.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => loadUsersDirectory()}
                      disabled={usersLoading}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-surface px-3.5 text-xs font-bold text-ink hover:bg-surface2 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RefreshCw size={13} className={usersLoading ? "animate-spin" : ""} /> Muat Ulang
                    </button>
                  </div>

                  <div className="grid gap-3 md:grid-cols-[1fr_240px_200px]">
                    <SearchBar
                      size="md"
                      value={userSearch}
                      onChange={setUserSearch}
                      placeholder="Cari nama, email, divisi, atau slug room..."
                      data-testid="owner-users-search-input"
                    />
                    <AppSelect
                      value={userRoomFilter}
                      onValueChange={setUserRoomFilter}
                      options={roomSelectOptions}
                      placeholder="Semua Room"
                      className="h-10 w-full rounded-full"
                    />
                    <AppSelect
                      value={userRoleFilter}
                      onValueChange={setUserRoleFilter}
                      options={ROLE_OPTIONS}
                      placeholder="Semua Peran"
                      className="h-10 w-full rounded-full"
                    />
                  </div>

                  {usersLoading && usersDirectory.length === 0 ? (
                    <div className="space-y-2">
                      {[1, 2, 3, 4].map((i) => (
                        <div key={i} className="h-14 rounded-2xl bg-surface2/60 animate-pulse" />
                      ))}
                    </div>
                  ) : usersDirectory.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
                      <p className="text-sm font-bold text-ink">Tidak ada pengguna ditemukan</p>
                      <p className="text-xs text-sub">Ubah filter pencarian atau pilih workspace room lain.</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200/80 dark:divide-slate-800 rounded-2xl border border-slate-200/80 dark:border-slate-800">
                      {usersDirectory.map((u) => (
                        <div
                          key={`${u.room_slug}_${u.user_id}`}
                          className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between hover:bg-surface2/30 transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full bg-surface2 flex items-center justify-center text-xs font-extrabold text-brand">
                              {u.avatar ? (
                                <img
                                  src={u.avatar}
                                  alt={u.name}
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                String(u.name || "U").slice(0, 2).toUpperCase()
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="truncate text-xs font-extrabold text-ink">{u.name}</span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    u.online
                                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                                      : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                  }`}
                                >
                                  {u.online ? "Online" : "Offline"}
                                </span>
                              </div>
                              <p className="mt-0.5 truncate text-[11px] text-sub font-sans tabular-nums">
                                {u.email || "-"} · /w/{u.room_slug} · {u.role} · {u.department} · Sesi v{u.token_version}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => openRoomInspector(u.room_slug)}
                              className="inline-flex h-8 items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 bg-surface px-3 text-[11px] font-bold text-ink hover:bg-surface2 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Sliders size={12} /> Room
                            </button>
                            <button
                              type="button"
                              disabled={busyAction === `kick_${u.room_slug}_${u.user_id}`}
                              onClick={() => handleForceLogoutUser(u.room_slug, u.user_id, u.name)}
                              data-testid={`owner-force-logout-${u.user_id}`}
                              className="inline-flex h-8 items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-3 text-[11px] font-bold text-rose-600 hover:bg-rose-100 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-950/70 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <UserX size={12} /> Cabut Sesi
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* TAB 2B: Branding Halaman Login & Icon Browser Global (Superpower Admin Only) */}
              {activeTab === "branding" && (
                <div className="space-y-6" data-testid="owner-branding-section">
                  {!isSuperpowerAdmin ? (
                    <section className="rounded-3xl border border-rose-200 bg-rose-50/70 dark:border-rose-800/60 dark:bg-rose-950/30 p-6 text-center space-y-2">
                      <Lock size={20} className="mx-auto text-rose-600 dark:text-rose-400" />
                      <h2 className="text-sm font-extrabold text-rose-900 dark:text-rose-100">Akses Khusus Superpower Admin</h2>
                      <p className="text-xs text-rose-700 dark:text-rose-300">
                        Pengaturan logo halaman login, teks sambutan login, dan icon tab browser (favicon) global hanya dapat diatur oleh Superpower Admin.
                      </p>
                    </section>
                  ) : (
                    <form onSubmit={handleSavePlatformLoginBranding} className="space-y-6">
                      <section className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 sm:p-6 shadow-2xs space-y-5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rose-50 text-brand dark:bg-rose-950/40">
                              <Sliders size={18} />
                            </span>
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <h2 className="text-base font-extrabold text-ink">
                                  Branding Halaman Login & Icon Browser Global
                                </h2>
                                <span className="rounded-full bg-rose-100 dark:bg-rose-950/60 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-brand">
                                  Superpower Admin Only
                                </span>
                              </div>
                              <p className="text-xs text-sub mt-0.5">
                                Atur logo utama & teks pada kartu login seluruh workspace, serta icon tab browser (favicon) global yang dikunci dari pengaturan per-room.
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="grid gap-5 lg:grid-cols-12 items-start">
                          {/* Left Column: Controls */}
                          <div className="lg:col-span-7 space-y-4">
                            {/* 1. Logo Halaman Login */}
                            <div className="rounded-2xl border border-border bg-surface2/40 p-4 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                  <p className="text-xs font-extrabold text-ink">1. Logo Header Halaman Login</p>
                                  <p className="text-[11px] text-sub">
                                    Tampil di bagian atas kartu login (menggantikan blok logo bulat workspace).
                                  </p>
                                </div>
                                <div className="flex items-center gap-2">
                                  <input
                                    ref={loginLogoInputRef}
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp,image/gif"
                                    onChange={(e) => handleUploadPlatformBrandingAsset("logo", e)}
                                    className="hidden"
                                    data-testid="owner-login-logo-file-input"
                                  />
                                  <button
                                    type="button"
                                    disabled={brandingUploadingSlot === "logo"}
                                    onClick={() => loginLogoInputRef.current?.click()}
                                    data-testid="owner-login-logo-upload-btn"
                                    className="inline-flex h-8 items-center gap-1.5 rounded-full bg-brand px-3.5 text-[11px] font-bold text-white hover:bg-brand-hover cursor-pointer"
                                  >
                                    <Upload size={12} />
                                    {brandingUploadingSlot === "logo" ? "Mengunggah..." : "Unggah Logo Login"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setLoginLogoUrl(DEFAULT_PLATFORM_LOGIN_LOGO);
                                      setLoginLogoFileId(null);
                                    }}
                                    data-testid="owner-login-logo-reset-btn"
                                    className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-surface px-3 text-[11px] font-semibold text-sub hover:text-ink cursor-pointer"
                                  >
                                    <RotateCcw size={12} /> Default Aslispace
                                  </button>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-sub">
                                <span className="font-mono font-bold text-ink">420 × 88 px</span>
                                <span>·</span>
                                <span>Rasio ~5:1 (lanskap)</span>
                                <span>·</span>
                                <span>PNG / WebP transparan</span>
                                <span>·</span>
                                <span>Maks 5 MB</span>
                              </div>
                              <div className="flex items-center gap-3">
                                <div className="flex h-12 w-36 shrink-0 items-center justify-center rounded-xl border border-slate-700/70 bg-[repeating-conic-gradient(#1e293b_0%_25%,#334155_0%_50%)] bg-[length:12px_12px] px-3 py-1.5 shadow-2xs">
                                  <img
                                    src={loginLogoUrl || DEFAULT_PLATFORM_LOGIN_LOGO}
                                    alt="Preview Logo Login"
                                    onError={(e) => {
                                      e.currentTarget.src = DEFAULT_PLATFORM_LOGIN_LOGO;
                                    }}
                                    className="max-h-8 w-auto object-contain"
                                  />
                                </div>
                                <input
                                  type="text"
                                  value={loginLogoUrl}
                                  onChange={(e) => setLoginLogoUrl(e.target.value)}
                                  placeholder="/assets/aistudio/Asset_1_2x_7df3eec2.png"
                                  data-testid="owner-login-logo-input"
                                  className="h-9 min-w-0 flex-1 rounded-full border border-border bg-surface px-3.5 text-xs font-medium text-ink focus:border-brand"
                                />
                              </div>
                            </div>

                            {/* 2. Icon Browser / Favicon Global */}
                            <div className="rounded-2xl border border-border bg-surface2/40 p-4 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                  <div className="flex items-center gap-2">
                                    <p className="text-xs font-extrabold text-ink">
                                      2. Icon Browser / Favicon Global (Tab Browser)
                                    </p>
                                    <span className="rounded-full bg-amber-100 dark:bg-amber-950/50 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                                      Dikunci untuk Room Admin
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-sub">
                                    Walaupun masing-masing room bisa custom logo room, icon tab browser hanya dapat diatur oleh Superpower Admin di sini.
                                  </p>
                                </div>
                                <div className="flex items-center gap-2">
                                  <input
                                    ref={globalFaviconInputRef}
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp,image/gif,image/x-icon,.ico"
                                    onChange={(e) => handleUploadPlatformBrandingAsset("favicon", e)}
                                    className="hidden"
                                    data-testid="owner-favicon-file-input"
                                  />
                                  <button
                                    type="button"
                                    disabled={brandingUploadingSlot === "favicon"}
                                    onClick={() => globalFaviconInputRef.current?.click()}
                                    data-testid="owner-favicon-upload-btn"
                                    className="inline-flex h-8 items-center gap-1.5 rounded-full bg-brand px-3.5 text-[11px] font-bold text-white hover:bg-brand-hover cursor-pointer"
                                  >
                                    <Upload size={12} />
                                    {brandingUploadingSlot === "favicon" ? "Mengunggah..." : "Unggah Icon Browser"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setGlobalFaviconUrl(DEFAULT_PLATFORM_FAVICON);
                                      setGlobalFaviconFileId(null);
                                    }}
                                    data-testid="owner-favicon-reset-btn"
                                    className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-surface px-3 text-[11px] font-semibold text-sub hover:text-ink cursor-pointer"
                                  >
                                    <RotateCcw size={12} /> Default Icon
                                  </button>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-sub">
                                <span className="font-mono font-bold text-ink">512 × 512 px</span>
                                <span>·</span>
                                <span>Rasio 1:1 (persegi)</span>
                                <span>·</span>
                                <span>PNG / ICO / WebP</span>
                                <span>·</span>
                                <span>Maks 5 MB</span>
                              </div>
                              <div className="flex items-center gap-3">
                                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-border bg-white p-2 shadow-2xs">
                                  <img
                                    src={globalFaviconUrl || DEFAULT_PLATFORM_FAVICON}
                                    alt="Preview Favicon Global"
                                    onError={(e) => {
                                      e.currentTarget.src = DEFAULT_PLATFORM_FAVICON;
                                    }}
                                    className="h-8 w-8 rounded-md object-contain"
                                  />
                                </div>
                                <input
                                  type="text"
                                  value={globalFaviconUrl}
                                  onChange={(e) => setGlobalFaviconUrl(e.target.value)}
                                  placeholder="/assets/aistudio/657343220_18309991366279811_6828424809008890253_n_c00cf220.png"
                                  data-testid="owner-favicon-input"
                                  className="h-9 min-w-0 flex-1 rounded-full border border-border bg-surface px-3.5 text-xs font-medium text-ink focus:border-brand"
                                />
                              </div>
                            </div>

                            {/* 3. Gambar Utama Halaman Login (Panel Showcase Kiri) */}
                            <div className="rounded-2xl border border-border bg-surface2/40 p-4 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                  <p className="text-xs font-extrabold text-ink">
                                    3. Gambar Halaman Login (Banner Panel Kiri)
                                  </p>
                                  <p className="text-[11px] text-sub">
                                    Gambar latar besar di sisi kiri halaman login utama (area fokus utama di tengah).
                                  </p>
                                </div>
                                <div className="flex items-center gap-2">
                                  <input
                                    ref={loginHeroInputRef}
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
                                    onChange={(e) => handleUploadPlatformBrandingAsset("hero_image", e)}
                                    className="hidden"
                                    data-testid="owner-login-hero-file-input"
                                  />
                                  <button
                                    type="button"
                                    disabled={brandingUploadingSlot === "hero_image"}
                                    onClick={() => loginHeroInputRef.current?.click()}
                                    data-testid="owner-login-hero-upload-btn"
                                    className="inline-flex h-8 items-center gap-1.5 rounded-full bg-brand px-3.5 text-[11px] font-bold text-white hover:bg-brand-hover cursor-pointer"
                                  >
                                    <Upload size={12} />
                                    {brandingUploadingSlot === "hero_image" ? "Mengunggah..." : "Unggah Gambar Login"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setLoginHeroImageUrl(DEFAULT_PLATFORM_LOGIN_HERO_IMAGE);
                                      setLoginHeroImageFileId(null);
                                    }}
                                    data-testid="owner-login-hero-reset-btn"
                                    className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-surface px-3 text-[11px] font-semibold text-sub hover:text-ink cursor-pointer"
                                  >
                                    <RotateCcw size={12} /> Default Gambar
                                  </button>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-sub">
                                <span className="font-mono font-bold text-ink">1200 × 1500 px</span>
                                <span>·</span>
                                <span>Rasio 4:5 (potret)</span>
                                <span>·</span>
                                <span>JPG / WebP / PNG</span>
                                <span>·</span>
                                <span>Maks 5 MB</span>
                              </div>
                              <div className="flex items-center gap-3">
                                <div className="h-16 w-[52px] shrink-0 overflow-hidden rounded-xl border border-border bg-slate-900 shadow-2xs">
                                  <img
                                    src={loginHeroImageUrl || DEFAULT_PLATFORM_LOGIN_HERO_IMAGE}
                                    alt="Preview Gambar Halaman Login"
                                    onError={(e) => {
                                      e.currentTarget.src = DEFAULT_PLATFORM_LOGIN_HERO_IMAGE;
                                    }}
                                    className="h-full w-full object-cover"
                                  />
                                </div>
                                <input
                                  type="text"
                                  value={loginHeroImageUrl}
                                  onChange={(e) => setLoginHeroImageUrl(e.target.value)}
                                  placeholder="/assets/aistudio/SIGN_DEPAN_2_86dd649d.jpg"
                                  data-testid="owner-login-hero-input"
                                  className="h-9 min-w-0 flex-1 rounded-full border border-border bg-surface px-3.5 text-xs font-medium text-ink focus:border-brand"
                                />
                              </div>
                            </div>

                            {/* 4. Teks & Tulisan Halaman Login */}
                            <div className="rounded-2xl border border-border bg-surface2/40 p-4 space-y-3">
                              <p className="text-xs font-extrabold text-ink">4. Teks Kartu Halaman Login</p>
                              <div className="grid gap-3 sm:grid-cols-2">
                                <label className="block text-xs font-semibold text-sub">
                                  Judul Sambutan Login *
                                  <input
                                    type="text"
                                    required
                                    value={loginHeading}
                                    onChange={(e) => setLoginHeading(e.target.value)}
                                    placeholder="Selamat Datang Kembali"
                                    data-testid="owner-login-heading-input"
                                    className="mt-1 h-10 w-full rounded-full border border-border bg-surface px-4 text-xs font-semibold text-ink focus:border-brand"
                                  />
                                </label>
                                <label className="block text-xs font-semibold text-sub">
                                  Subjudul Login (Opsional)
                                  <input
                                    type="text"
                                    value={loginSubtitle}
                                    onChange={(e) => setLoginSubtitle(e.target.value)}
                                    placeholder="Kosongkan jika tidak diperlukan"
                                    data-testid="owner-login-subtitle-input"
                                    className="mt-1 h-10 w-full rounded-full border border-border bg-surface px-4 text-xs font-medium text-ink focus:border-brand"
                                  />
                                </label>
                              </div>
                              <label className="block text-xs font-semibold text-sub">
                                Catatan Footer Kartu Login *
                                <input
                                  type="text"
                                  required
                                  value={loginFooterNote}
                                  onChange={(e) => setLoginFooterNote(e.target.value)}
                                  placeholder="Autentikasi Google terisolasi aman per workspace room."
                                  data-testid="owner-login-footer-input"
                                  className="mt-1 h-10 w-full rounded-full border border-border bg-surface px-4 text-xs font-medium text-ink focus:border-brand"
                                />
                              </label>
                            </div>

                            {/* 5. Pattern Banner Q-Recap (Mendukung GIF) */}
                            <div className="rounded-2xl border border-border bg-surface2/40 p-4 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                  <p className="text-xs font-extrabold text-ink">
                                    5. Pattern Banner Q-Recap (GIF / Gambar)
                                  </p>
                                  <p className="text-[11px] text-sub">
                                    Latar belakang hero banner Q-Recap seluruh workspace. Kosongkan untuk memakai pola orbital merah default.
                                  </p>
                                </div>
                                <div className="flex items-center gap-2">
                                  <input
                                    ref={wrappedBannerInputRef}
                                    type="file"
                                    accept="image/gif,image/png,image/jpeg,image/webp,image/avif"
                                    onChange={(e) => handleUploadPlatformBrandingAsset("wrapped_banner", e)}
                                    className="hidden"
                                    data-testid="owner-wrapped-banner-file-input"
                                  />
                                  <button
                                    type="button"
                                    disabled={brandingUploadingSlot === "wrapped_banner"}
                                    onClick={() => wrappedBannerInputRef.current?.click()}
                                    data-testid="owner-wrapped-banner-upload-btn"
                                    className="inline-flex h-8 items-center gap-1.5 rounded-full bg-brand px-3.5 text-[11px] font-bold text-white hover:bg-brand-hover cursor-pointer whitespace-nowrap"
                                  >
                                    <Upload size={12} />
                                    {brandingUploadingSlot === "wrapped_banner" ? "Mengunggah..." : "Unggah Pattern / GIF"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setWrappedBannerUrl("");
                                      setWrappedBannerFileId(null);
                                    }}
                                    data-testid="owner-wrapped-banner-reset-btn"
                                    className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-surface px-3 text-[11px] font-semibold text-sub hover:text-ink cursor-pointer whitespace-nowrap"
                                  >
                                    <RotateCcw size={12} /> Default Pola Merah
                                  </button>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-sub">
                                <span className="font-mono font-bold text-ink">1200 × 480 px</span>
                                <span>·</span>
                                <span>Rasio 5:2 (lanskap lebar)</span>
                                <span>·</span>
                                <span>GIF / PNG / JPG / WebP</span>
                                <span>·</span>
                                <span>Maks 8 MB</span>
                              </div>
                              <div className="flex items-center gap-3">
                                <div className="relative h-12 w-28 shrink-0 overflow-hidden rounded-xl border border-rose-500/30 bg-[#12141B] shadow-2xs">
                                  <WrappedBannerBackground
                                    customUrl={wrappedBannerUrl}
                                    className="absolute inset-0 h-full w-full"
                                  />
                                </div>
                                <input
                                  type="text"
                                  value={wrappedBannerUrl}
                                  onChange={(e) => setWrappedBannerUrl(e.target.value)}
                                  placeholder="Kosong = Pola Orbital Merah Default (atau tempel URL .gif / gambar)"
                                  data-testid="owner-wrapped-banner-input"
                                  className="h-9 min-w-0 flex-1 rounded-full border border-border bg-surface px-3.5 text-xs font-medium text-ink focus:border-brand"
                                />
                              </div>
                            </div>

                            {/* 5b. Banner Hero ASLI Studio (Khusus Superpower Admin) */}
                            {isSuperpowerAdmin && (
                              <div className="rounded-2xl border border-border bg-surface2/40 p-4 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                  <div>
                                    <p className="text-xs font-extrabold text-ink">
                                      5b. Banner Hero aslistudio (Global Semua Workspace)
                                    </p>
                                    <p className="text-[11px] text-sub">
                                      Hanya dapat diubah oleh Superpower Admin. Mengatur teks dan gambar latar banner utama di beranda aslistudio seluruh workspace.
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <input
                                      ref={asliStudioBannerInputRef}
                                      type="file"
                                      accept="image/gif,image/png,image/jpeg,image/webp,image/avif"
                                      onChange={(e) => handleUploadPlatformBrandingAsset("asli_studio_banner", e)}
                                      className="hidden"
                                      data-testid="owner-asli-studio-banner-file-input"
                                    />
                                    <button
                                      type="button"
                                      disabled={brandingUploadingSlot === "asli_studio_banner"}
                                      onClick={() => asliStudioBannerInputRef.current?.click()}
                                      data-testid="owner-asli-studio-banner-upload-btn"
                                      className="inline-flex h-8 items-center gap-1.5 rounded-full bg-brand px-3.5 text-[11px] font-bold text-white hover:bg-brand-hover cursor-pointer whitespace-nowrap"
                                    >
                                      <Upload size={12} />
                                      {brandingUploadingSlot === "asli_studio_banner" ? "Mengunggah..." : "Unggah Banner"}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setAsliStudioBannerUrl("");
                                        setAsliStudioBannerFileId(null);
                                        setAsliStudioBannerEyebrow(DEFAULT_ASLI_STUDIO_EYEBROW);
                                        setAsliStudioBannerTitle(DEFAULT_ASLI_STUDIO_TITLE);
                                        setAsliStudioBannerSubtitle(DEFAULT_ASLI_STUDIO_SUBTITLE);
                                      }}
                                      data-testid="owner-asli-studio-banner-reset-btn"
                                      className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-surface px-3 text-[11px] font-semibold text-sub hover:text-ink cursor-pointer whitespace-nowrap"
                                    >
                                      <RotateCcw size={12} /> Reset Default
                                    </button>
                                  </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <label className="block text-[11px] font-semibold text-sub">
                                    Label Atas (Eyebrow)
                                    <input
                                      type="text"
                                      maxLength={60}
                                      value={asliStudioBannerEyebrow}
                                      onChange={(e) => setAsliStudioBannerEyebrow(e.target.value)}
                                      placeholder="Mulai Membuat"
                                      data-testid="owner-asli-studio-eyebrow-input"
                                      className="mt-1 h-9 w-full rounded-full border border-border bg-surface px-3.5 text-xs font-medium text-ink focus:border-brand"
                                    />
                                  </label>
                                  <label className="block text-[11px] font-semibold text-sub">
                                    Judul Utama Banner
                                    <input
                                      type="text"
                                      maxLength={140}
                                      value={asliStudioBannerTitle}
                                      onChange={(e) => setAsliStudioBannerTitle(e.target.value)}
                                      placeholder="Desain, Edit Foto, dalam Satu Editor"
                                      data-testid="owner-asli-studio-title-input"
                                      className="mt-1 h-9 w-full rounded-full border border-border bg-surface px-3.5 text-xs font-medium text-ink focus:border-brand"
                                    />
                                  </label>
                                </div>
                                <label className="block text-[11px] font-semibold text-sub">
                                  Deskripsi Banner
                                  <textarea
                                    rows={2}
                                    maxLength={280}
                                    value={asliStudioBannerSubtitle}
                                    onChange={(e) => setAsliStudioBannerSubtitle(e.target.value)}
                                    placeholder={DEFAULT_ASLI_STUDIO_SUBTITLE}
                                    data-testid="owner-asli-studio-subtitle-input"
                                    className="mt-1 w-full resize-none rounded-2xl border border-border bg-surface px-3.5 py-2 text-xs font-medium text-ink focus:border-brand"
                                  />
                                </label>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-sub">
                                  <span className="font-mono font-bold text-ink">1600 × 420 px</span>
                                  <span>·</span>
                                  <span>Rasio ~4:1 (panoramik)</span>
                                  <span>·</span>
                                  <span>PNG / JPG / WebP / GIF</span>
                                  <span>·</span>
                                  <span>Maks 8 MB</span>
                                </div>
                                <div className="flex items-center gap-3">
                                  <div
                                    className="h-10 w-36 shrink-0 overflow-hidden rounded-xl border border-border bg-surface shadow-2xs"
                                    style={
                                      asliStudioBannerUrl
                                        ? {
                                            backgroundImage: `linear-gradient(95deg, rgba(16,21,34,0.65), rgba(16,21,34,0.2)), url(${asliStudioBannerUrl})`,
                                            backgroundSize: "cover",
                                            backgroundPosition: "center",
                                          }
                                        : {
                                            backgroundImage:
                                              "radial-gradient(circle at 90% 20%, rgba(255,83,100,0.22), transparent 55%), radial-gradient(circle at 72% 92%, rgba(108,140,255,0.18), transparent 55%)",
                                          }
                                    }
                                  />
                                  <input
                                    type="text"
                                    value={asliStudioBannerUrl}
                                    onChange={(e) => setAsliStudioBannerUrl(e.target.value)}
                                    placeholder="Kosong = Gradien Default (atau tempel URL gambar banner)"
                                    data-testid="owner-asli-studio-banner-input"
                                    className="h-9 min-w-0 flex-1 rounded-full border border-border bg-surface px-3.5 text-xs font-medium text-ink focus:border-brand"
                                  />
                                </div>
                              </div>
                            )}

                            {/* 6. Nama & Aset Modul Game / Live Quiz */}
                            <div className="rounded-2xl border border-border bg-surface2/40 p-4 space-y-4">
                              <div>
                                <p className="text-xs font-extrabold text-ink">
                                  6. Nama &amp; Aset Modul Game / Live Quiz
                                </p>
                                <p className="text-[11px] text-sub">
                                  Ubah nama menu, judul game, deskripsi, cover arena, logo, maskot astronot, dan ilustrasi planet radar secara global untuk semua workspace. Kosongkan URL gambar untuk memakai aset bawaan.
                                </p>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                <label className="block text-[11px] font-semibold text-sub">
                                  Judul Halaman Game
                                  <input
                                    type="text"
                                    value={gameHubTitle}
                                    onChange={(e) => setGameHubTitle(e.target.value)}
                                    placeholder="Game"
                                    data-testid="owner-game-hub-title-input"
                                    className="mt-1 h-9 w-full rounded-full border border-border bg-surface px-3.5 text-xs font-medium text-ink focus:border-brand"
                                  />
                                </label>
                                <label className="block text-[11px] font-semibold text-sub">
                                  Nama Game Utama
                                  <input
                                    type="text"
                                    value={gameName}
                                    onChange={(e) => setGameName(e.target.value)}
                                    placeholder="ASLISPACE LIVE QUIZ"
                                    data-testid="owner-game-name-input"
                                    className="mt-1 h-9 w-full rounded-full border border-border bg-surface px-3.5 text-xs font-medium text-ink focus:border-brand"
                                  />
                                </label>
                                <label className="block text-[11px] font-semibold text-sub">
                                  Prefix Brand Header
                                  <input
                                    type="text"
                                    value={gameBrandPrefix}
                                    onChange={(e) => setGameBrandPrefix(e.target.value)}
                                    placeholder="ASLISPACE"
                                    data-testid="owner-game-brand-prefix-input"
                                    className="mt-1 h-9 w-full rounded-full border border-border bg-surface px-3.5 text-xs font-medium text-ink focus:border-brand"
                                  />
                                </label>
                                <label className="block text-[11px] font-semibold text-sub">
                                  Aksen Brand Header
                                  <input
                                    type="text"
                                    value={gameBrandAccent}
                                    onChange={(e) => setGameBrandAccent(e.target.value)}
                                    placeholder="LIVE QUIZ"
                                    data-testid="owner-game-brand-accent-input"
                                    className="mt-1 h-9 w-full rounded-full border border-border bg-surface px-3.5 text-xs font-medium text-ink focus:border-brand"
                                  />
                                </label>
                              </div>

                              <label className="block text-[11px] font-semibold text-sub">
                                Deskripsi Singkat Cover Game
                                <textarea
                                  rows={2}
                                  value={gameDescription}
                                  onChange={(e) => setGameDescription(e.target.value)}
                                  placeholder={DEFAULT_GAME_DESCRIPTION}
                                  data-testid="owner-game-description-input"
                                  className="mt-1 w-full rounded-2xl border border-border bg-surface px-3.5 py-2 text-xs font-medium text-ink focus:border-brand outline-none"
                                />
                              </label>

                              <div className="rounded-xl border border-border/80 bg-surface p-3 space-y-2.5">
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                  <label className="block text-[11px] font-semibold text-sub sm:col-span-2">
                                    Domain Kustom Link Join Game (Opsional)
                                    <input
                                      type="text"
                                      value={gameJoinBaseUrl}
                                      onChange={(e) => setGameJoinBaseUrl(e.target.value)}
                                      placeholder="Kosong = otomatis domain aktif (contoh: https://quiz.domainkamu.com)"
                                      data-testid="owner-game-join-base-url-input"
                                      className="mt-1 h-9 w-full rounded-full border border-border bg-surface2/50 px-3.5 text-xs font-medium text-ink focus:border-brand"
                                    />
                                  </label>
                                  <label className="block text-[11px] font-semibold text-sub">
                                    Format Link Singkat
                                    <AppSelect
                                      value={gameJoinPath}
                                      onValueChange={(val) => setGameJoinPath(val)}
                                      data-testid="owner-game-join-path-select"
                                      className="mt-1 h-9 w-full text-xs font-medium"
                                    >
                                      <option value="/play">/play/PIN (Singkat)</option>
                                      <option value="/j">/j/PIN (Ultra Singkat)</option>
                                      <option value="/quiz/join">/quiz/join/PIN (Bawaan)</option>
                                    </AppSelect>
                                  </label>
                                </div>
                                <p className="text-[11px] text-sub">
                                  Pratinjau link &amp; QR Code:{" "}
                                  <span className="font-mono font-semibold text-ink break-all">
                                    {`${(gameJoinBaseUrl.trim()
                                      ? gameJoinBaseUrl.trim().replace(/\/+$/, "").replace(/^(?!https?:\/\/)/i, "https://")
                                      : typeof window !== "undefined"
                                      ? window.location.origin
                                      : "https://domainkamu.com")}${gameJoinPath || "/play"}/235287`}
                                  </span>
                                  . Kosongkan domain agar otomatis mengikuti domain hosting aktif. Semua format link tetap kompatibel.
                                </p>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {[
                                  {
                                    slot: "game_cover",
                                    label: "Cover Arena Game",
                                    spec: "1280 × 520 px · ~12:5 · JPG/WebP/PNG · Maks 8 MB",
                                    url: gameCoverUrl,
                                    setUrl: setGameCoverUrl,
                                    setFileId: setGameCoverFileId,
                                    refObj: gameCoverInputRef,
                                    placeholder: "Kosong = Cover Arena bawaan",
                                    boxCls: "h-10 w-24",
                                    previewCls: "h-full w-full object-cover",
                                  },
                                  {
                                    slot: "game_logo",
                                    label: "Logo Game (opsional)",
                                    spec: "512 × 512 px · 1:1 · PNG/WebP transparan · Maks 5 MB",
                                    url: gameLogoUrl,
                                    setUrl: setGameLogoUrl,
                                    setFileId: setGameLogoFileId,
                                    refObj: gameLogoInputRef,
                                    placeholder: "Kosong = Tanpa logo ikon",
                                    boxCls: "h-12 w-12",
                                    previewCls: "h-10 w-10 object-contain",
                                  },
                                  {
                                    slot: "game_mascot",
                                    label: "Maskot Radar",
                                    spec: "600 × 600 px · 1:1 · PNG/WebP transparan · Maks 5 MB",
                                    url: gameMascotUrl,
                                    setUrl: setGameMascotUrl,
                                    setFileId: setGameMascotFileId,
                                    refObj: gameMascotInputRef,
                                    placeholder: "Kosong = Astronot bawaan",
                                    boxCls: "h-12 w-12",
                                    previewCls: "h-10 w-10 object-contain",
                                  },
                                  {
                                    slot: "game_planet",
                                    label: "Ilustrasi Planet Radar (opsional)",
                                    spec: "600 × 600 px · 1:1 · PNG/WebP transparan · Maks 5 MB",
                                    url: gamePlanetUrl,
                                    setUrl: setGamePlanetUrl,
                                    setFileId: setGamePlanetFileId,
                                    refObj: gamePlanetInputRef,
                                    placeholder: "Kosong = Planet Saturnus bawaan",
                                    boxCls: "h-12 w-12",
                                    previewCls: "h-10 w-10 object-contain",
                                  },
                                ].map((asset) => (
                                  <div
                                    key={asset.slot}
                                    className="rounded-xl border border-border/80 bg-surface p-3 space-y-2"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="text-[11px] font-bold text-ink">{asset.label}</span>
                                      <div className="flex items-center gap-1.5">
                                        <input
                                          ref={asset.refObj}
                                          type="file"
                                          accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                                          onChange={(e) => handleUploadPlatformBrandingAsset(asset.slot, e)}
                                          className="hidden"
                                          data-testid={`owner-${asset.slot}-file-input`}
                                        />
                                        <button
                                          type="button"
                                          disabled={brandingUploadingSlot === asset.slot}
                                          onClick={() => asset.refObj.current?.click()}
                                          data-testid={`owner-${asset.slot}-upload-btn`}
                                          className="inline-flex h-7 items-center gap-1 rounded-full bg-brand px-3 text-[10px] font-bold text-white hover:bg-brand-hover cursor-pointer whitespace-nowrap disabled:opacity-60"
                                        >
                                          <Upload size={11} />
                                          {brandingUploadingSlot === asset.slot ? "Unggah..." : "Unggah"}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            asset.setUrl("");
                                            asset.setFileId(null);
                                          }}
                                          data-testid={`owner-${asset.slot}-reset-btn`}
                                          className="inline-flex h-7 items-center gap-1 rounded-full border border-border bg-surface2 px-2.5 text-[10px] font-semibold text-sub hover:text-ink cursor-pointer whitespace-nowrap"
                                        >
                                          <RotateCcw size={10} /> Default
                                        </button>
                                      </div>
                                    </div>
                                    <p className="text-[10px] font-mono text-sub leading-tight">{asset.spec}</p>
                                    <div className="flex items-center gap-2.5">
                                      <div className={`flex ${asset.boxCls} shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-[#0F1B4C]/90`}>
                                        {asset.url ? (
                                          <img
                                            src={asset.url}
                                            alt={asset.label}
                                            referrerPolicy="no-referrer"
                                            className={asset.previewCls}
                                          />
                                        ) : (
                                          <span className="text-[9px] font-bold text-sky-200/70">Default</span>
                                        )}
                                      </div>
                                      <input
                                        type="text"
                                        value={asset.url}
                                        onChange={(e) => asset.setUrl(e.target.value)}
                                        placeholder={asset.placeholder}
                                        data-testid={`owner-${asset.slot}-input`}
                                        className="h-8 min-w-0 flex-1 rounded-full border border-border bg-surface2 px-3 text-[11px] font-medium text-ink focus:border-brand"
                                      />
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* 6-Mode Dark / Light Theme Transition Selector */}
                            <div className="rounded-2xl border border-border/80 bg-surface2/45 p-3.5 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <span className="text-xs font-bold text-ink">
                                    Animasi Transisi Dark ↔ Light Mode (Global)
                                  </span>
                                  <p className="text-[11px] text-sub">
                                    Pilih gaya animasi perpindahan tema untuk seluruh room aslispace. Default: Circular Reveal.
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    const nextDark = !document.documentElement.classList.contains("dark");
                                    runThemeTransition(
                                      () => {
                                        applyTheme(buildTheme(null, { theme_mode: nextDark ? "dark" : "light" }, null));
                                      },
                                      {
                                        mode: themeTransitionMode,
                                        duration: themeTransitionDuration,
                                        durationMs: themeTransitionDurationMs,
                                        x: rect.left + rect.width / 2,
                                        y: rect.top + rect.height / 2,
                                      }
                                    );
                                  }}
                                  data-testid="owner-preview-theme-transition-btn"
                                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-brand/35 bg-surface px-3.5 text-[11px] font-bold text-brand hover:bg-brand/10 cursor-pointer whitespace-nowrap transition-colors"
                                >
                                  <Play size={11} /> Coba Preview
                                </button>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" data-testid="owner-theme-transition-grid">
                                {THEME_TRANSITION_OPTIONS.map((opt) => {
                                  const active = themeTransitionMode === opt.id;
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      onClick={() => setThemeTransitionMode(opt.id)}
                                      data-testid={`owner-theme-transition-${opt.id}`}
                                      className={`flex flex-col items-start gap-1 rounded-2xl border p-3 text-left transition-all cursor-pointer ${
                                        active
                                          ? "border-brand bg-brand/8 ring-1 ring-brand/20 shadow-2xs"
                                          : "border-border bg-surface hover:bg-surface2/70"
                                      }`}
                                    >
                                      <div className="flex w-full items-center justify-between gap-2">
                                        <span className={`text-xs font-bold ${active ? "text-brand" : "text-ink"}`}>
                                          {opt.label}
                                        </span>
                                        <span
                                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                                            active
                                              ? "bg-brand text-white"
                                              : "bg-surface2 text-sub"
                                          }`}
                                        >
                                          {active && <Check size={10} />}
                                          {opt.badge}
                                        </span>
                                      </div>
                                      <span className="text-[11px] leading-snug text-sub">
                                        {opt.description}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>

                              {/* Transition Speed / Duration Selector */}
                              <div className="border-t border-border/70 pt-3 space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div>
                                    <span className="text-xs font-bold text-ink">
                                      Durasi / Kecepatan Transisi
                                    </span>
                                    <p className="text-[11px] text-sub">
                                      Atur tempo animasi perpindahan tema: cepat, sedang, lambat, atau custom milidetik.
                                    </p>
                                  </div>
                                  <span className="inline-flex items-center rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-bold text-ink border border-border tabular-nums">
                                    {resolveThemeTransitionDurationMs(
                                      themeTransitionDuration,
                                      themeTransitionDurationMs
                                    )}
                                    ms
                                  </span>
                                </div>

                                <div
                                  className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                                  data-testid="owner-theme-duration-grid"
                                >
                                  {THEME_TRANSITION_DURATION_OPTIONS.map((opt) => {
                                    const active = themeTransitionDuration === opt.id;
                                    const badgeText =
                                      opt.id === "custom"
                                        ? active
                                          ? `${themeTransitionDurationMs}ms`
                                          : opt.badge
                                        : opt.badge;
                                    return (
                                      <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => {
                                          setThemeTransitionDuration(opt.id);
                                          if (opt.id !== "custom") {
                                            setThemeTransitionDurationMs(opt.ms);
                                          }
                                        }}
                                        data-testid={`owner-theme-duration-${opt.id}`}
                                        className={`flex flex-col items-start gap-0.5 rounded-2xl border px-3 py-2 text-left transition-all cursor-pointer ${
                                          active
                                            ? "border-brand bg-brand/8 ring-1 ring-brand/20 shadow-2xs"
                                            : "border-border bg-surface hover:bg-surface2/70"
                                        }`}
                                      >
                                        <div className="flex w-full items-center justify-between gap-1.5">
                                          <span className={`text-xs font-bold ${active ? "text-brand" : "text-ink"}`}>
                                            {opt.label}
                                          </span>
                                          <span
                                            className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-bold tabular-nums ${
                                              active ? "bg-brand text-white" : "bg-surface2 text-sub"
                                            }`}
                                          >
                                            {badgeText}
                                          </span>
                                        </div>
                                        <span className="text-[10.5px] leading-snug text-sub">
                                          {opt.description}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>

                                {themeTransitionDuration === "custom" && (
                                  <div className="rounded-2xl border border-border/80 bg-surface p-3 space-y-2">
                                    <div className="flex items-center justify-between gap-3">
                                      <label
                                        htmlFor="owner-theme-duration-slider"
                                        className="text-[11px] font-semibold text-sub"
                                      >
                                        Durasi Custom ({THEME_TRANSITION_DURATION_MIN_MS}ms – {THEME_TRANSITION_DURATION_MAX_MS}ms)
                                      </label>
                                      <div className="flex items-center gap-1.5">
                                        <input
                                          type="number"
                                          min={THEME_TRANSITION_DURATION_MIN_MS}
                                          max={THEME_TRANSITION_DURATION_MAX_MS}
                                          step={50}
                                          value={themeTransitionDurationMs}
                                          onChange={(e) => {
                                            const raw = Number(e.target.value);
                                            if (Number.isFinite(raw)) {
                                              setThemeTransitionDurationMs(
                                                Math.max(
                                                  THEME_TRANSITION_DURATION_MIN_MS,
                                                  Math.min(THEME_TRANSITION_DURATION_MAX_MS, Math.round(raw))
                                                )
                                              );
                                            }
                                          }}
                                          data-testid="owner-theme-duration-custom-input"
                                          className="h-8 w-20 rounded-xl border border-border bg-surface2 px-2 text-center text-xs font-bold text-ink tabular-nums focus:border-brand"
                                        />
                                        <span className="text-[11px] font-semibold text-sub">ms</span>
                                      </div>
                                    </div>
                                    <input
                                      id="owner-theme-duration-slider"
                                      type="range"
                                      min={THEME_TRANSITION_DURATION_MIN_MS}
                                      max={THEME_TRANSITION_DURATION_MAX_MS}
                                      step={50}
                                      value={themeTransitionDurationMs}
                                      onChange={(e) => setThemeTransitionDurationMs(Number(e.target.value))}
                                      data-testid="owner-theme-duration-custom-slider"
                                      className="w-full accent-[var(--c-accent)] cursor-pointer"
                                    />
                                    <div className="flex justify-between text-[10px] font-medium text-sub">
                                      <span>Cepat ({THEME_TRANSITION_DURATION_MIN_MS}ms)</span>
                                      <span>Sedang (520ms)</span>
                                      <span>Lambat (920ms)</span>
                                      <span>Ekstra Lambat ({THEME_TRANSITION_DURATION_MAX_MS}ms)</span>
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                              <button
                                type="submit"
                                disabled={busyAction === "save_login_branding"}
                                data-testid="owner-save-login-branding-btn"
                                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-brand px-6 text-xs font-bold text-white hover:bg-brand-hover cursor-pointer shadow-xs"
                              >
                                <Check size={14} />
                                {busyAction === "save_login_branding"
                                  ? "Menyimpan..."
                                  : "Simpan Branding, Pattern & Transisi Tema"}
                              </button>
                            </div>
                          </div>

                          {/* Right Column: Sticky Compact Live Preview */}
                          <div className="lg:col-span-5 lg:sticky lg:top-6 self-start flex flex-col gap-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface2/60 p-4 sm:p-5 shadow-2xs">
                            {/* Header + Browser Tab Mockup */}
                            <div className="space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-extrabold uppercase tracking-wider text-ink">
                                  Live Preview
                                </span>
                                <span className="text-[10.5px] font-medium text-sub">
                                  Menyesuaikan saat di-scroll
                                </span>
                              </div>
                              <div className="rounded-2xl bg-slate-900 p-2 text-white shadow-sm">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="inline-flex items-center gap-2 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold">
                                    <img
                                      src={globalFaviconUrl || DEFAULT_PLATFORM_FAVICON}
                                      alt="Tab Icon"
                                      onError={(e) => {
                                        e.currentTarget.src = DEFAULT_PLATFORM_FAVICON;
                                      }}
                                      className="h-4 w-4 rounded-xs object-contain"
                                    />
                                    <span className="truncate max-w-[130px]">aslispace</span>
                                    <X size={11} className="text-slate-400 ml-0.5" />
                                  </div>
                                  <span className="pr-2 font-mono text-[9.5px] text-slate-400">
                                    Favicon 1:1
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Split Login Page Mockup (Hero Image 4:5 + Card) */}
                            <div className="space-y-2 border-t border-border/70 pt-3.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-sub">
                                  Halaman Login <span className="font-mono font-semibold text-sub/80">· 4:5</span>
                                </span>
                                <div className="inline-flex rounded-full border border-border bg-surface p-0.5 text-[10px] font-bold">
                                  <button
                                    type="button"
                                    onClick={() => setLoginPreviewTheme("light")}
                                    className={`rounded-full px-2.5 py-0.5 transition-colors cursor-pointer ${
                                      loginPreviewTheme === "light"
                                        ? "bg-brand text-white"
                                        : "text-sub hover:text-ink"
                                    }`}
                                  >
                                    Terang
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setLoginPreviewTheme("dark")}
                                    className={`rounded-full px-2.5 py-0.5 transition-colors cursor-pointer ${
                                      loginPreviewTheme === "dark"
                                        ? "bg-brand text-white"
                                        : "text-sub hover:text-ink"
                                    }`}
                                  >
                                    Gelap
                                  </button>
                                </div>
                              </div>
                              <div
                                className={`grid grid-cols-12 gap-2.5 rounded-2xl border p-2.5 shadow-sm transition-colors ${
                                  loginPreviewTheme === "dark"
                                    ? "border-slate-800 bg-[#0E1320]"
                                    : "border-slate-200 bg-slate-50"
                                }`}
                              >
                                <div className="relative col-span-5 aspect-[4/5] overflow-hidden rounded-xl bg-[#20283B]">
                                  <img
                                    src={loginHeroImageUrl || DEFAULT_PLATFORM_LOGIN_HERO_IMAGE}
                                    alt="Hero Login Preview"
                                    onError={(e) => {
                                      e.currentTarget.src = DEFAULT_PLATFORM_LOGIN_HERO_IMAGE;
                                    }}
                                    className="absolute inset-0 h-full w-full object-cover"
                                  />
                                  <div className="absolute inset-0 bg-gradient-to-t from-[#20283B]/85 via-[#20283B]/20 to-transparent" />
                                  <div className="relative z-10 flex h-full flex-col justify-end p-2.5 text-left text-white">
                                    <p className="text-[10px] font-extrabold leading-tight">
                                      Satukan Tim, Percepat Eksekusi.
                                    </p>
                                  </div>
                                </div>
                                <div
                                  className={`col-span-7 flex flex-col justify-center rounded-xl p-3.5 text-center space-y-2.5 transition-colors ${
                                    loginPreviewTheme === "dark" ? "bg-[#151C2C]" : "bg-white"
                                  }`}
                                >
                                  <div className="flex justify-center">
                                    <img
                                      src={loginLogoUrl || DEFAULT_PLATFORM_LOGIN_LOGO}
                                      alt="Logo Login Preview"
                                      onError={(e) => {
                                        e.currentTarget.src = DEFAULT_PLATFORM_LOGIN_LOGO;
                                      }}
                                      className="h-6 w-auto max-w-[140px] object-contain"
                                    />
                                  </div>
                                  <div>
                                    <h3
                                      className={`text-[13px] font-extrabold leading-snug ${
                                        loginPreviewTheme === "dark" ? "text-white" : "text-slate-900"
                                      }`}
                                    >
                                      {loginHeading || "Selamat Datang Kembali"}
                                    </h3>
                                    {loginSubtitle && (
                                      <p
                                        className={`mt-0.5 text-[10px] line-clamp-2 ${
                                          loginPreviewTheme === "dark" ? "text-slate-400" : "text-slate-500"
                                        }`}
                                      >
                                        {loginSubtitle}
                                      </p>
                                    )}
                                  </div>
                                  <div
                                    className={`mx-auto flex h-7 w-full items-center justify-center gap-1.5 rounded-full border px-2.5 text-[10px] font-bold shadow-2xs ${
                                      loginPreviewTheme === "dark"
                                        ? "border-slate-700 bg-slate-800/80 text-slate-100"
                                        : "border-slate-200 bg-white text-slate-800"
                                    }`}
                                  >
                                    <span className="h-2 w-2 rounded-full bg-brand/70 inline-block shrink-0" />
                                    <span className="truncate">Masuk dengan Google</span>
                                  </div>
                                  <div
                                    className={`border-t pt-2 ${
                                      loginPreviewTheme === "dark" ? "border-slate-800" : "border-slate-100"
                                    }`}
                                  >
                                    <p
                                      className={`text-[9px] font-medium line-clamp-2 ${
                                        loginPreviewTheme === "dark" ? "text-slate-400" : "text-slate-400"
                                      }`}
                                    >
                                      {loginFooterNote || "Autentikasi Google terisolasi aman per workspace room."}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* Live Preview: Q-Recap Banner Pattern */}
                            <div className="space-y-2 border-t border-border/70 pt-3.5">
                              <div className="flex items-center justify-between text-[10.5px]">
                                <span className="font-extrabold uppercase tracking-wider text-sub">
                                  Banner Q-Recap <span className="font-mono font-semibold text-sub/80">· 5:2</span>
                                </span>
                                <span className="font-semibold text-brand">
                                  {wrappedBannerUrl ? "Custom / GIF" : "Default"}
                                </span>
                              </div>
                              <div className="relative aspect-[5/2] w-full overflow-hidden rounded-2xl border border-rose-500/30 bg-[#12141B] p-3.5 text-white shadow-sm">
                                <WrappedBannerBackground
                                  customUrl={wrappedBannerUrl}
                                  className="absolute inset-0 h-full w-full"
                                />
                                <div className="relative z-10 flex h-full flex-col justify-between">
                                  <p className="text-[10px] font-semibold text-rose-200">
                                    Q-Recap Personal · Q4 2026
                                  </p>
                                  <div>
                                    <p className="text-sm font-extrabold leading-tight">
                                      Jejak Kerjamu Kuartal Ini
                                    </p>
                                    <p className="text-[10px] text-white/75 mt-0.5 line-clamp-1">
                                      {wrappedBannerUrl
                                        ? "Menggunakan aset pattern kustom (GIF/Gambar)"
                                        : "Pola orbital merah default · otomatis siap pakai"}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* Live Preview: ASLI Studio Hero Banner */}
                            <div className="space-y-2 border-t border-border/70 pt-3.5">
                              <div className="flex items-center justify-between text-[10.5px]">
                                <span className="font-extrabold uppercase tracking-wider text-sub">
                                  Banner aslistudio <span className="font-mono font-semibold text-sub/80">· ~4:1</span>
                                </span>
                                <span className="font-semibold text-brand">
                                  {asliStudioBannerUrl ? "Custom Image" : "Gradien Default"}
                                </span>
                              </div>
                              <div
                                className="relative flex min-h-[96px] flex-col justify-center overflow-hidden rounded-2xl border border-border bg-surface p-3.5 shadow-sm"
                                style={
                                  asliStudioBannerUrl
                                    ? {
                                        backgroundImage: `linear-gradient(95deg, rgba(16,21,34,0.88) 0%, rgba(16,21,34,0.68) 58%, rgba(16,21,34,0.3) 100%), url(${asliStudioBannerUrl})`,
                                        backgroundSize: "cover",
                                        backgroundPosition: "center",
                                      }
                                    : {
                                        backgroundImage:
                                          "radial-gradient(circle at 90% 20%, rgba(255,83,100,0.14), transparent 45%), radial-gradient(circle at 72% 92%, rgba(108,140,255,0.12), transparent 44%)",
                                      }
                                }
                              >
                                <p
                                  className={`text-[10px] font-bold ${
                                    asliStudioBannerUrl ? "text-[#FF8A96]" : "text-brand"
                                  }`}
                                >
                                  {asliStudioBannerEyebrow || DEFAULT_ASLI_STUDIO_EYEBROW}
                                </p>
                                <p
                                  className={`mt-0.5 text-sm font-extrabold leading-tight ${
                                    asliStudioBannerUrl ? "text-white" : "text-ink"
                                  }`}
                                >
                                  {asliStudioBannerTitle || DEFAULT_ASLI_STUDIO_TITLE}
                                </p>
                                <p
                                  className={`mt-1 line-clamp-2 text-[10.5px] leading-relaxed ${
                                    asliStudioBannerUrl ? "text-white/80" : "text-sub"
                                  }`}
                                >
                                  {asliStudioBannerSubtitle || DEFAULT_ASLI_STUDIO_SUBTITLE}
                                </p>
                              </div>
                            </div>
                          </div>
                        </div>
                      </section>
                    </form>
                  )}
                </div>
              )}

              {/* TAB 2B: Copywriting & Teks Global (rendered warm outside key={activeTab} below for zero remount stutter) */}

              {/* TAB 3: Siaran Pengumuman & Mode Maintenance Global */}
              {activeTab === "broadcast" && (
                <div className="space-y-6" data-testid="owner-broadcast-section">
                  {/* Global Maintenance Mode */}
                  <section className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 sm:p-6 shadow-2xs space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-950/40">
                          <Wrench size={18} />
                        </span>
                        <div>
                          <h2 className="text-base font-extrabold text-ink">Mode Maintenance Global</h2>
                          <p className="text-xs text-sub">
                            Saat aktif, seluruh workspace klien beralih ke mode baca-saja sementara dan menampilkan banner pemeliharaan di atas layar.
                          </p>
                        </div>
                      </div>
                      <label className="flex items-center gap-2.5 text-xs font-bold cursor-pointer">
                        <span className={globalMaintEnabled ? "text-amber-600 dark:text-amber-400" : "text-sub"}>
                          {globalMaintEnabled ? "Maintenance Aktif" : "Operasional Normal"}
                        </span>
                        <Switch
                          checked={globalMaintEnabled}
                          onCheckedChange={setGlobalMaintEnabled}
                          data-testid="owner-global-maintenance-switch"
                        />
                      </label>
                    </div>

                    <form onSubmit={handleSaveGlobalMaintenance} className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        value={globalMaintMessage}
                        onChange={(e) => setGlobalMaintMessage(e.target.value)}
                        placeholder="Pesan pemeliharaan yang tampil ke pengguna workspace..."
                        className="h-10 flex-1 rounded-full border border-border bg-surface px-4 text-xs font-medium text-ink focus:border-brand"
                      />
                      <button
                        type="submit"
                        disabled={busyAction === "save_maint"}
                        data-testid="owner-save-maintenance-btn"
                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-brand px-5 text-xs font-bold text-white hover:bg-brand-hover whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Check size={14} /> Simpan Status Maintenance
                      </button>
                    </form>
                  </section>

                  {/* Publish New Announcement */}
                  <section className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 sm:p-6 shadow-2xs space-y-4">
                    <div className="flex items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rose-50 text-brand dark:bg-rose-950/40">
                        <Megaphone size={18} />
                      </span>
                      <div>
                        <h2 className="text-base font-extrabold text-ink">Siarkan Pengumuman Lintas Room</h2>
                        <p className="text-xs text-sub">
                          Kirim banner pengumuman real-time ke seluruh pengguna di semua workspace atau hanya room tertentu.
                        </p>
                      </div>
                    </div>

                    <form onSubmit={handlePublishAnnouncement} className="space-y-3.5">
                      <div className="grid gap-3 md:grid-cols-3">
                        <label className="md:col-span-2 block text-xs font-semibold text-sub">
                          Judul Pengumuman *
                          <input
                            type="text"
                            required
                            value={annTitle}
                            onChange={(e) => setAnnTitle(e.target.value)}
                            placeholder="Contoh: Pembaruan Fitur & Pemeliharaan Terjadwal"
                            data-testid="owner-ann-title-input"
                            className="mt-1 h-10 w-full rounded-full border border-border bg-surface px-4 text-xs font-semibold text-ink focus:border-brand"
                          />
                        </label>
                        <label className="block text-xs font-semibold text-sub">
                          Tingkat Prioritas
                          <div className="mt-1">
                            <AppSelect
                              value={annSeverity}
                              onValueChange={setAnnSeverity}
                              options={[
                                { value: "info", label: "Informasi (Biru)" },
                                { value: "warning", label: "Peringatan (Kuning)" },
                                { value: "maintenance", label: "Pemeliharaan (Merah)" },
                              ]}
                              className="h-10 w-full rounded-full"
                            />
                          </div>
                        </label>
                      </div>

                      <label className="block text-xs font-semibold text-sub">
                        Isi Pesan Pengumuman *
                        <textarea
                          rows={3}
                          required
                          value={annMessage}
                          onChange={(e) => setAnnMessage(e.target.value)}
                          placeholder="Tulis informasi penting untuk seluruh pengguna workspace..."
                          data-testid="owner-ann-message-input"
                          className="mt-1 w-full rounded-2xl border border-border bg-surface p-3.5 text-xs text-ink resize-none focus:border-brand"
                        />
                      </label>

                      <div className="grid gap-3 md:grid-cols-2">
                        <div className="space-y-1.5">
                          <p className="text-xs font-semibold text-sub">Target Workspace</p>
                          <div className="inline-flex rounded-full border border-slate-200 dark:border-slate-800 bg-surface2/60 p-0.5">
                            <button
                              type="button"
                              onClick={() => setAnnScope("all")}
                              className={`h-8 rounded-full px-3.5 text-xs font-bold cursor-pointer ${
                                annScope === "all" ? "bg-surface text-ink shadow-2xs" : "text-sub"
                              }`}
                            >
                              Semua Room
                            </button>
                            <button
                              type="button"
                              onClick={() => setAnnScope("selected")}
                              className={`h-8 rounded-full px-3.5 text-xs font-bold cursor-pointer ${
                                annScope === "selected" ? "bg-surface text-ink shadow-2xs" : "text-sub"
                              }`}
                            >
                              Room Tertentu
                            </button>
                          </div>
                        </div>

                        <label className="block text-xs font-semibold text-sub">
                          Berakhir Pada (Opsional)
                          <input
                            type="date"
                            value={annExpiresAt}
                            onChange={(e) => setAnnExpiresAt(e.target.value)}
                            className="mt-1 h-10 w-full rounded-full border border-border bg-surface px-4 text-xs text-ink font-sans tabular-nums"
                          />
                        </label>
                      </div>

                      {annScope === "selected" && (
                        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/30 p-3.5 space-y-2">
                          <p className="text-xs font-bold text-ink">Pilih Workspace Target:</p>
                          <div className="flex flex-wrap gap-2">
                            {rooms.map((r) => {
                              const checked = annSelectedSlugs.includes(r.slug);
                              return (
                                <button
                                  key={r.slug}
                                  type="button"
                                  onClick={() =>
                                    setAnnSelectedSlugs((prev) =>
                                      checked ? prev.filter((x) => x !== r.slug) : [...prev, r.slug]
                                    )
                                  }
                                  className={`h-8 rounded-full border px-3 text-xs font-semibold cursor-pointer transition-colors ${
                                    checked
                                      ? "border-brand bg-brand/10 text-brand"
                                      : "border-slate-200 dark:border-slate-700 bg-surface text-sub hover:text-ink"
                                  }`}
                                >
                                  {r.name}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={busyAction === "publish_ann"}
                          data-testid="owner-publish-ann-btn"
                          className="inline-flex h-10 items-center gap-2 rounded-full bg-brand px-5 text-xs font-bold text-white shadow-sm hover:bg-brand-hover whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Megaphone size={14} /> Siarkan Pengumuman
                        </button>
                      </div>
                    </form>
                  </section>

                  {/* Announcements History */}
                  <section className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 sm:p-6 shadow-2xs space-y-4">
                    <h3 className="text-sm font-extrabold text-ink">
                      Daftar Siaran Pengumuman ({announcements.length})
                    </h3>
                    {announcements.length === 0 ? (
                      <p className="rounded-2xl border border-dashed p-6 text-center text-xs text-sub">
                        Belum ada pengumuman yang disiarkan ke workspace.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-200/80 dark:divide-slate-800 rounded-2xl border border-slate-200/80 dark:border-slate-800">
                        {announcements.map((ann) => (
                          <div
                            key={ann.id}
                            className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-extrabold text-ink">{ann.title}</span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    ann.severity === "maintenance"
                                      ? "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                                      : ann.severity === "warning"
                                      ? "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                                      : "bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                                  }`}
                                >
                                  {ann.severity}
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    ann.is_active
                                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                                      : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                  }`}
                                >
                                  {ann.is_active ? "Aktif" : "Nonaktif"}
                                </span>
                              </div>
                              <p className="text-xs text-sub">{ann.message}</p>
                              <p className="text-[11px] text-sub font-sans tabular-nums">
                                Target:{" "}
                                {ann.target_scope === "all"
                                  ? "Semua Room"
                                  : (ann.target_slugs || []).map((s) => `/w/${s}`).join(", ")}
                                {" · "}
                                {new Date(ann.created_at).toLocaleString("id-ID")}
                              </p>
                            </div>

                            <div className="flex items-center gap-2.5 shrink-0">
                              <Switch
                                checked={Boolean(ann.is_active)}
                                disabled={busyAction === `ann_tog_${ann.id}`}
                                onCheckedChange={(v) => handleToggleAnnouncement(ann.id, v)}
                              />
                              <button
                                type="button"
                                disabled={busyAction === `ann_del_${ann.id}`}
                                onClick={() => handleDeleteAnnouncement(ann.id)}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-950/70 cursor-pointer"
                                title="Hapus pengumuman"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* TAB 3B: Placement Ads (4:5 Vertikal di bawah Topik & Diskusi Hangat — Superpower Admin Only) */}
              {activeTab === "ads" && (
                <div className="space-y-6" data-testid="owner-ads-section">
                  {!isSuperpowerAdmin ? (
                    <section className="rounded-3xl border border-rose-200 bg-rose-50/70 dark:border-rose-800/60 dark:bg-rose-950/30 p-6 text-center space-y-2">
                      <Lock size={20} className="mx-auto text-rose-600 dark:text-rose-400" />
                      <h2 className="text-sm font-extrabold text-rose-900 dark:text-rose-100">Akses Khusus Superpower Admin</h2>
                      <p className="text-xs text-rose-700 dark:text-rose-300">
                        Pengaturan Placement Ads hanya dapat diakses oleh akun dengan peran Superpower Admin.
                      </p>
                    </section>
                  ) : (
                    <>
                      <section className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 sm:p-6 shadow-2xs space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <h2 className="text-base font-extrabold text-ink">
                              {adEditingId ? "Edit Placement Ads (4:5)" : "Placement Ads Sidebar Beranda (4:5)"}
                            </h2>
                            <p className="text-xs text-sub">
                              Tampil tepat di bawah kotak Topik &amp; Diskusi Hangat dengan rasio vertikal 4:5 dan caption di bawah gambar · Khusus Superpower Admin.
                            </p>
                          </div>
                          {adEditingId && (
                            <button
                              type="button"
                              onClick={resetAdForm}
                              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-surface px-4 text-xs font-bold text-ink hover:bg-surface2 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Plus size={13} /> Buat Placement Baru
                            </button>
                          )}
                        </div>

                        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px] items-start">
                          {/* Left: Editor Form */}
                          <form onSubmit={handleSaveAdPlacement} className="space-y-4">
                            {/* Image Upload / URL */}
                            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/30 p-4 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <p className="text-xs font-bold text-ink">Gambar / GIF Vertikal (Rasio 4:5)</p>
                                  <p className="text-[11px] text-sub">
                                    Rekomendasi 1080×1350 px · Mendukung JPG, PNG, WebP, GIF animasi, AVIF (maks 10 MB)
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <input
                                    ref={adFileInputRef}
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp,image/gif,image/avif,.gif"
                                    onChange={handleUploadAdImage}
                                    className="hidden"
                                  />
                                  <button
                                    type="button"
                                    disabled={adUploading}
                                    onClick={() => adFileInputRef.current?.click()}
                                    data-testid="owner-ad-upload-btn"
                                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand px-4 text-xs font-bold text-white hover:bg-brand-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    <Upload size={13} />
                                    <span>{adUploading ? "Mengunggah..." : "Unggah Gambar / GIF"}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setAdImageUrl("__default_mockup__")}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-surface px-3.5 text-xs font-semibold text-sub hover:text-ink whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    Pakai Mockup Default
                                  </button>
                                </div>
                              </div>

                              <label className="block text-[11px] font-semibold text-sub">
                                Atau Tempel URL Gambar (https://...)
                                <input
                                  type="text"
                                  value={adImageUrl === "__default_mockup__" ? "" : adImageUrl}
                                  onChange={(e) => setAdImageUrl(e.target.value || "__default_mockup__")}
                                  placeholder="Kosongkan untuk memakai mockup vertikal bawaan, atau tempel URL gambar..."
                                  className="mt-1 h-9 w-full rounded-full border border-border bg-surface px-3.5 text-xs text-ink"
                                />
                              </label>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2">
                              <div className="space-y-1.5">
                                <label className="block text-xs font-semibold text-sub">
                                  Label Header (Natural)
                                  <input
                                    type="text"
                                    value={adSponsorLabel}
                                    onChange={(e) => setAdSponsorLabel(e.target.value)}
                                    placeholder="Sorotan"
                                    maxLength={50}
                                    className="mt-1 h-10 w-full rounded-full border border-border bg-surface px-4 text-xs text-ink"
                                  />
                                </label>
                                <div className="flex flex-wrap gap-1.5">
                                  {["Sorotan", "Rekomendasi", "Info Menarik", "Pilihan Tim", "Partner"].map((preset) => (
                                    <button
                                      key={preset}
                                      type="button"
                                      onClick={() => setAdSponsorLabel(preset)}
                                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                                        adSponsorLabel === preset
                                          ? "bg-brand/10 text-brand font-semibold"
                                          : "bg-surface2 text-sub hover:text-ink"
                                      }`}
                                    >
                                      {preset}
                                    </button>
                                  ))}
                                </div>
                              </div>
                              <label className="block text-xs font-semibold text-sub">
                                Judul Singkat (Opsional)
                                <input
                                  type="text"
                                  value={adTitle}
                                  onChange={(e) => setAdTitle(e.target.value)}
                                  placeholder="Contoh: Promo Upgrade Growth Team"
                                  maxLength={120}
                                  data-testid="owner-ad-title-input"
                                  className="mt-1 h-10 w-full rounded-full border border-border bg-surface px-4 text-xs text-ink"
                                />
                              </label>
                            </div>

                            <label className="block text-xs font-semibold text-sub">
                              <span className="flex items-center justify-between">
                                <span>Caption di Bawah Gambar</span>
                                <span className="text-[11px] font-normal tabular-nums">{adCaption.length}/500</span>
                              </span>
                              <textarea
                                rows={3}
                                value={adCaption}
                                onChange={(e) => setAdCaption(e.target.value)}
                                maxLength={500}
                                placeholder="Tulis caption promosi atau informasi yang tampil di bawah gambar vertikal 4:5..."
                                data-testid="owner-ad-caption-input"
                                className="mt-1 w-full rounded-2xl border border-border bg-surface p-3.5 text-xs text-ink"
                              />
                            </label>

                            <div className="grid gap-3 sm:grid-cols-2">
                              <label className="block text-xs font-semibold text-sub">
                                Teks Tombol CTA (Merah)
                                <input
                                  type="text"
                                  value={adCtaLabel}
                                  onChange={(e) => setAdCtaLabel(e.target.value)}
                                  placeholder="Contoh: Pelajari Selengkapnya"
                                  maxLength={50}
                                  data-testid="owner-ad-cta-label-input"
                                  className="mt-1 h-10 w-full rounded-full border border-border bg-surface px-4 text-xs text-ink"
                                />
                              </label>
                              <label className="block text-xs font-semibold text-sub">
                                Link Tujuan Tombol CTA (https://...)
                                <input
                                  type="url"
                                  value={adCtaUrl}
                                  onChange={(e) => setAdCtaUrl(e.target.value)}
                                  placeholder="https://contoh.id/promo (kosongkan untuk sembunyikan tombol)"
                                  data-testid="owner-ad-cta-url-input"
                                  className="mt-1 h-10 w-full rounded-full border border-border bg-surface px-4 text-xs text-ink"
                                />
                              </label>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-3">
                              <div className="space-y-1.5">
                                <span className="block text-xs font-semibold text-sub">Target Workspace</span>
                                <div className="inline-flex rounded-full bg-surface2 p-1">
                                  <button
                                    type="button"
                                    onClick={() => setAdScope("all")}
                                    className={`h-8 rounded-full px-3 text-xs font-bold whitespace-nowrap cursor-pointer ${
                                      adScope === "all" ? "bg-surface text-ink shadow-2xs" : "text-sub"
                                    }`}
                                  >
                                    Semua Room
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setAdScope("selected")}
                                    className={`h-8 rounded-full px-3 text-xs font-bold whitespace-nowrap cursor-pointer ${
                                      adScope === "selected" ? "bg-surface text-ink shadow-2xs" : "text-sub"
                                    }`}
                                  >
                                    Room Tertentu
                                  </button>
                                </div>
                              </div>

                              <label className="block text-xs font-semibold text-sub">
                                Prioritas Urutan
                                <input
                                  type="number"
                                  min={0}
                                  max={999}
                                  value={adPriority}
                                  onChange={(e) => setAdPriority(e.target.value)}
                                  className="mt-1 h-10 w-full rounded-full border border-border bg-surface px-4 text-xs text-ink tabular-nums"
                                />
                              </label>

                              <label className="block text-xs font-semibold text-sub">
                                Berakhir Pada (Opsional)
                                <input
                                  type="date"
                                  value={adExpiresAt}
                                  onChange={(e) => setAdExpiresAt(e.target.value)}
                                  className="mt-1 h-10 w-full rounded-full border border-border bg-surface px-4 text-xs text-ink tabular-nums"
                                />
                              </label>
                            </div>

                            {adScope === "selected" && (
                              <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/30 p-3.5 space-y-2">
                                <p className="text-xs font-bold text-ink">Pilih Workspace Room Target:</p>
                                <div className="flex flex-wrap gap-2">
                                  {rooms.map((r) => {
                                    const checked = adSelectedSlugs.includes(r.slug);
                                    return (
                                      <button
                                        key={r.slug}
                                        type="button"
                                        onClick={() =>
                                          setAdSelectedSlugs((prev) =>
                                            checked ? prev.filter((x) => x !== r.slug) : [...prev, r.slug]
                                          )
                                        }
                                        className={`h-8 rounded-full border px-3 text-xs font-semibold cursor-pointer transition-colors ${
                                          checked
                                            ? "border-brand bg-brand/10 text-brand"
                                            : "border-slate-200 dark:border-slate-700 bg-surface text-sub hover:text-ink"
                                        }`}
                                      >
                                        {r.name}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                              <div className="flex items-center gap-2.5">
                                <Switch checked={adIsActive} onCheckedChange={setAdIsActive} />
                                <span className="text-xs font-semibold text-ink">
                                  {adIsActive ? "Langsung Tayang di Sidebar Beranda" : "Simpan sebagai Draf (Nonaktif)"}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                {adEditingId && (
                                  <button
                                    type="button"
                                    onClick={resetAdForm}
                                    className="inline-flex h-10 items-center rounded-full border border-slate-200 dark:border-slate-700 bg-surface px-4 text-xs font-bold text-sub hover:text-ink whitespace-nowrap cursor-pointer"
                                  >
                                    Batal Edit
                                  </button>
                                )}
                                <button
                                  type="submit"
                                  disabled={busyAction === "save_ad"}
                                  data-testid="owner-save-ad-btn"
                                  className="inline-flex h-10 items-center gap-2 rounded-full bg-brand px-5 text-xs font-bold text-white shadow-sm hover:bg-brand-hover whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  <Check size={14} />
                                  <span>
                                    {busyAction === "save_ad"
                                      ? "Menyimpan..."
                                      : adEditingId
                                      ? "Simpan Perubahan"
                                      : "Terbitkan Placement Ads"}
                                  </span>
                                </button>
                              </div>
                            </div>
                          </form>

                          {/* Right: 1:1 Sidebar Preview (280px wide) */}
                          <div className="w-full max-w-[280px] mx-auto xl:mx-0 space-y-3">
                            <p className="text-[11px] font-semibold text-sub">
                              Pratinjau Langsung · Lebar Sidebar 280px
                            </p>
                            {/* Miniature anchor showing exact placement below Topik & Diskusi Hangat */}
                            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/40 px-3.5 py-3 space-y-1">
                              <p className="flex items-center gap-1.5 text-xs font-bold text-ink">
                                <TrendingUp size={14} className="text-brand" />
                                Topik &amp; Diskusi Hangat
                              </p>
                              <p className="text-[11px] text-sub">
                                Widget placement ads 4:5 tampil persis di bawah kotak ini.
                              </p>
                            </div>

                            <SidebarAdCard
                              previewMode
                              ad={{
                                id: adEditingId || "preview",
                                sponsor_label: adSponsorLabel || "Sorotan",
                                title: adTitle || "Judul Placement Ads",
                                caption:
                                  adCaption ||
                                  "Caption iklan akan tampil tepat di bawah gambar vertikal 4:5 secara rapi.",
                                cta_label: adCtaLabel,
                                cta_url: adCtaUrl,
                                image_url: adImageUrl || "__default_mockup__",
                              }}
                            />
                          </div>
                        </div>
                      </section>

                      {/* Existing Ad Placements List */}
                      <section className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 sm:p-6 shadow-2xs space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-sm font-extrabold text-ink">
                            Daftar Placement Ads Terkonfigurasi ({adPlacements.length})
                          </h3>
                          <p className="text-xs text-sub">
                            Aktif:{" "}
                            <span className="font-bold text-ink tabular-nums">
                              {adPlacements.filter((a) => a.is_active).length}
                            </span>{" "}
                            · Perubahan langsung tersinkronisasi real-time ke seluruh workspace.
                          </p>
                        </div>

                        {adPlacements.length === 0 ? (
                          <p className="rounded-2xl border border-dashed p-6 text-center text-xs text-sub">
                            Belum ada placement ads. Tambahkan iklan 4:5 pertama melalui formulir di atas.
                          </p>
                        ) : (
                          <div className="divide-y divide-slate-200/80 dark:divide-slate-800 rounded-2xl border border-slate-200/80 dark:border-slate-800">
                            {adPlacements.map((ad) => (
                              <div
                                key={ad.id}
                                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                              >
                                <div className="flex items-start gap-3.5 min-w-0">
                                  <div className="w-14 shrink-0 aspect-[4/5] overflow-hidden rounded-xl border border-slate-200/80 dark:border-slate-800 bg-surface2">
                                    <img
                                      src={resolveAdImageSrc(ad.image_url)}
                                      alt={ad.title || "Thumbnail ads 4:5"}
                                      referrerPolicy="no-referrer"
                                      className="h-full w-full object-cover"
                                    />
                                  </div>
                                  <div className="min-w-0 space-y-1">
                                    <div className="flex flex-wrap items-center gap-2 text-xs">
                                      <span className="font-extrabold text-ink truncate">
                                        {ad.title || "(Tanpa Judul)"}
                                      </span>
                                      <span aria-hidden="true" className="text-sub">·</span>
                                      <span
                                        className={`font-bold ${
                                          ad.is_active ? "text-emerald-600 dark:text-emerald-400" : "text-sub"
                                        }`}
                                      >
                                        {ad.is_active ? "Aktif" : "Dijeda"}
                                      </span>
                                      <span aria-hidden="true" className="text-sub">·</span>
                                      <span className="text-sub">{ad.sponsor_label || "Sorotan"}</span>
                                    </div>
                                    <p className="text-xs text-sub line-clamp-2">{ad.caption}</p>
                                    <p className="text-[11px] text-sub tabular-nums">
                                      Target:{" "}
                                      {ad.target_scope === "all"
                                        ? "Semua Room"
                                        : (ad.target_slugs || []).map((s) => `/w/${s}`).join(", ")}
                                      {" · "}Prioritas: {ad.priority ?? 0}
                                      {" · "}Klik: {ad.clicks ?? 0}
                                      {ad.expires_at ? ` · Exp: ${String(ad.expires_at).slice(0, 10)}` : ""}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleEditAdPlacement(ad)}
                                    className="inline-flex h-8 items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 bg-surface px-3 text-[11px] font-bold text-ink hover:bg-surface2 whitespace-nowrap cursor-pointer"
                                  >
                                    <Pencil size={12} /> Edit
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyAction === `ad_tog_${ad.id}`}
                                    onClick={() => handleToggleAdPlacement(ad.id, !ad.is_active)}
                                    className="inline-flex h-8 items-center rounded-full border border-slate-200 dark:border-slate-700 bg-surface px-3 text-[11px] font-bold text-ink hover:bg-surface2 whitespace-nowrap cursor-pointer"
                                  >
                                    {ad.is_active ? "Jeda" : "Aktifkan"}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyAction === `ad_del_${ad.id}`}
                                    onClick={() => handleDeleteAdPlacement(ad.id)}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-950/70 cursor-pointer"
                                    title="Hapus placement ads"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </section>
                    </>
                  )}
                </div>
              )}

              {/* TAB 4: Paket & Harga SaaS */}
              {activeTab === "plans" && (
                <section
                  className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 sm:p-6 shadow-2xs space-y-5"
                  data-testid="owner-plans-section"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-extrabold text-ink">
                        {tr("admin_owner_plans_title", "Manajemen Paket & Harga Langganan SaaS")}
                      </h2>
                      <p className="text-xs text-sub">
                        {tr(
                          "admin_owner_plans_sub",
                          'Perubahan harga, batas kuota member, dan fitur langsung disinkronkan ke tab "Langganan & Kuota" setiap room.'
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyAction === "save_plans"}
                      onClick={handleSavePlans}
                      data-testid="owner-save-plans-btn"
                      className="inline-flex h-10 items-center gap-2 rounded-full bg-brand px-5 text-xs font-bold text-white shadow-sm hover:bg-brand-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Check size={14} />
                      <span>
                        {busyAction === "save_plans"
                          ? tr("common_saving", "Menyimpan...")
                          : tr("admin_owner_save_plans_btn", "Simpan Semua Paket")}
                      </span>
                    </button>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    {plansDraft.map((plan, idx) => (
                      <div
                        key={plan.id}
                        className={`rounded-3xl border p-5 space-y-3 ${
                          plan.highlight
                            ? "border-brand bg-brand/[0.02]"
                            : "border-slate-200 dark:border-slate-800 bg-surface2/30"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-sub font-mono">ID: {plan.id}</span>
                          <div className="flex items-center gap-3 text-xs font-semibold">
                            <label className="flex items-center gap-1.5 cursor-pointer">
                              <span>{tr("admin_owner_plan_highlight", "Highlight")}</span>
                              <Switch
                                checked={Boolean(plan.highlight)}
                                onCheckedChange={(v) =>
                                  setPlansDraft((prev) =>
                                    prev.map((p, i) => (i === idx ? { ...p, highlight: v } : p))
                                  )
                                }
                              />
                            </label>
                            <label className="flex items-center gap-1.5 cursor-pointer">
                              <span>{tr("admin_owner_status_active", "Aktif")}</span>
                              <Switch
                                checked={plan.is_active !== false}
                                onCheckedChange={(v) =>
                                  setPlansDraft((prev) =>
                                    prev.map((p, i) => (i === idx ? { ...p, is_active: v } : p))
                                  )
                                }
                              />
                            </label>
                          </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="text-xs font-semibold text-sub">
                            {tr("admin_owner_plan_name", "Nama Paket")}
                            <input
                              value={plan.name || ""}
                              onChange={(e) =>
                                setPlansDraft((prev) =>
                                  prev.map((p, i) => (i === idx ? { ...p, name: e.target.value } : p))
                                )
                              }
                              className="mt-1 h-9 w-full rounded-full border border-border bg-surface px-3 text-xs font-bold text-ink"
                            />
                          </label>
                          <label className="text-xs font-semibold text-sub">
                            {tr("admin_owner_plan_badge", "Badge Label")}
                            <input
                              value={plan.badge || ""}
                              onChange={(e) =>
                                setPlansDraft((prev) =>
                                  prev.map((p, i) => (i === idx ? { ...p, badge: e.target.value } : p))
                                )
                              }
                              className="mt-1 h-9 w-full rounded-full border border-border bg-surface px-3 text-xs text-ink"
                            />
                          </label>
                          <label className="text-xs font-semibold text-sub">
                            {tr("admin_owner_plan_monthly", "Harga Bulanan (IDR)")}
                            <IdrCurrencyInput
                              value={plan.monthly_price ?? 0}
                              onValueChange={(val) =>
                                setPlansDraft((prev) =>
                                  prev.map((p, i) =>
                                    i === idx ? { ...p, monthly_price: Number(val || 0) } : p
                                  )
                                )
                              }
                              className="mt-1 h-9 w-full rounded-full border border-border bg-surface px-3 text-xs font-bold text-ink font-sans tabular-nums"
                            />
                          </label>
                          <label className="text-xs font-semibold text-sub">
                            {tr("admin_owner_plan_annual", "Harga Tahunan (IDR)")}
                            <IdrCurrencyInput
                              value={plan.annual_price ?? 0}
                              onValueChange={(val) =>
                                setPlansDraft((prev) =>
                                  prev.map((p, i) =>
                                    i === idx ? { ...p, annual_price: Number(val || 0) } : p
                                  )
                                )
                              }
                              className="mt-1 h-9 w-full rounded-full border border-border bg-surface px-3 text-xs font-bold text-ink font-sans tabular-nums"
                            />
                          </label>
                          <label className="text-xs font-semibold text-sub">
                            {tr("admin_owner_plan_max_members", "Maksimal Anggota Aktif")}
                            <input
                              type="number"
                              min={1}
                              value={plan.max_members ?? 5}
                              onChange={(e) =>
                                setPlansDraft((prev) =>
                                  prev.map((p, i) =>
                                    i === idx ? { ...p, max_members: Number(e.target.value || 1) } : p
                                  )
                                )
                              }
                              className="mt-1 h-9 w-full rounded-full border border-border bg-surface px-3 text-xs font-bold text-ink font-sans tabular-nums"
                            />
                          </label>
                          <label className="text-xs font-semibold text-sub">
                            {tr("admin_owner_plan_storage", "Kuota Storage (MB)")}
                            <input
                              type="number"
                              min={64}
                              value={plan.storage_mb ?? 512}
                              onChange={(e) =>
                                setPlansDraft((prev) =>
                                  prev.map((p, i) =>
                                    i === idx ? { ...p, storage_mb: Number(e.target.value || 64) } : p
                                  )
                                )
                              }
                              className="mt-1 h-9 w-full rounded-full border border-border bg-surface px-3 text-xs font-bold text-ink font-sans tabular-nums"
                            />
                          </label>
                        </div>

                        <label className="block text-xs font-semibold text-sub">
                          {tr("admin_owner_plan_desc", "Deskripsi Singkat")}
                          <input
                            value={plan.description || ""}
                            onChange={(e) =>
                              setPlansDraft((prev) =>
                                prev.map((p, i) => (i === idx ? { ...p, description: e.target.value } : p))
                              )
                            }
                            className="mt-1 h-9 w-full rounded-full border border-border bg-surface px-3 text-xs text-ink"
                          />
                        </label>

                        <label className="block text-xs font-semibold text-sub">
                          {tr("admin_owner_plan_features", "Daftar Fitur (1 baris = 1 poin)")}
                          <textarea
                            rows={4}
                            value={(plan.features || []).join("\n")}
                            onChange={(e) =>
                              setPlansDraft((prev) =>
                                prev.map((p, i) =>
                                  i === idx ? { ...p, features: e.target.value.split("\n") } : p
                                )
                              )
                            }
                            className="mt-1 w-full rounded-2xl border border-border bg-surface p-3 text-xs text-ink resize-none"
                          />
                        </label>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* TAB 5: Payment Gateway & Transaksi */}
              {activeTab === "gateway" && (
                <div className="space-y-6" data-testid="owner-gateway-section">
                  <section className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 sm:p-6 shadow-2xs space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-extrabold text-ink">
                          {tr("admin_owner_gw_title", "Switch Mode Payment Gateway (Sandbox Lokal vs Live Production)")}
                        </h2>
                        <p className="text-xs text-sub">
                          {tr(
                            "admin_owner_gw_sub",
                            "Beralih instan antara simulasi pembayaran lokal atau payment gateway produksi Midtrans Snap / Xendit Invoice."
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busyAction === "save_gateway"}
                        onClick={() => handleSaveGateway()}
                        data-testid="owner-save-gateway-btn"
                        className="inline-flex h-10 items-center gap-2 rounded-full bg-brand px-5 text-xs font-bold text-white shadow-sm hover:bg-brand-hover whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Check size={14} />
                        <span>{tr("admin_owner_save_gw_btn", "Simpan Pengaturan Gateway")}</span>
                      </button>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => {
                          const next = { ...gatewayDraft, mode: "sandbox" };
                          setGatewayDraft(next);
                          handleSaveGateway(next);
                        }}
                        data-testid="gateway-mode-sandbox-btn"
                        className={`rounded-3xl border p-5 text-left transition-colors cursor-pointer ${
                          gatewayDraft.mode === "sandbox"
                            ? "border-brand bg-brand/[0.04]"
                            : "border-slate-200 dark:border-slate-800 hover:bg-surface2/50"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-extrabold text-ink">
                            {tr("admin_owner_gw_sandbox_title", "Mode Sandbox Lokal")}
                          </span>
                          {gatewayDraft.mode === "sandbox" && (
                            <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                              {tr("admin_owner_gw_active_badge", "Aktif Saat Ini")}
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 text-xs text-sub leading-relaxed">
                          {tr(
                            "admin_owner_gw_sandbox_desc",
                            "Menyediakan simulasi QRIS Dinamis, Virtual Account (BCA, Mandiri, BNI, BRI), dan E-Wallet dengan konfirmasi pelunasan instan."
                          )}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const next = { ...gatewayDraft, mode: "live" };
                          setGatewayDraft(next);
                          handleSaveGateway(next);
                        }}
                        data-testid="gateway-mode-live-btn"
                        className={`rounded-3xl border p-5 text-left transition-colors cursor-pointer ${
                          gatewayDraft.mode === "live"
                            ? "border-brand bg-brand/[0.04]"
                            : "border-slate-200 dark:border-slate-800 hover:bg-surface2/50"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-extrabold text-ink">
                            {tr("admin_owner_gw_live_title", "Mode Live Gateway (Production)")}
                          </span>
                          {gatewayDraft.mode === "live" && (
                            <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                              {tr("admin_owner_gw_active_badge", "Aktif Saat Ini")}
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 text-xs text-sub leading-relaxed">
                          {tr(
                            "admin_owner_gw_live_desc",
                            "Membuat link transaksi nyata melalui Midtrans Snap atau Xendit Invoice dengan verifikasi webhook otomatis dari server."
                          )}
                        </p>
                      </button>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/40 p-4">
                      <div className="space-y-2.5">
                        <p className="text-xs font-extrabold text-ink">
                          {tr("admin_owner_gw_provider_label", "Penyedia Live Gateway")}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {[
                            { id: "midtrans", label: "Midtrans Snap" },
                            { id: "xendit", label: "Xendit Invoice" },
                          ].map((prov) => (
                            <button
                              key={prov.id}
                              type="button"
                              onClick={() =>
                                setGatewayDraft((prev) => ({ ...prev, live_provider: prov.id }))
                              }
                              className={`h-9 rounded-full border px-4 text-xs font-bold cursor-pointer ${
                                gatewayDraft.live_provider === prov.id
                                  ? "border-brand bg-brand text-white"
                                  : "bg-surface text-ink"
                              }`}
                            >
                              {prov.label}
                            </button>
                          ))}
                        </div>
                        {gatewayDraft.live_provider === "midtrans" && (
                          <label className="flex items-center justify-between rounded-xl border bg-surface px-3 py-2 text-xs font-semibold">
                            <span>
                              {tr(
                                "admin_owner_gw_midtrans_prod",
                                "Gunakan Endpoint Midtrans Production (app.midtrans.com)"
                              )}
                            </span>
                            <Switch
                              checked={gatewayDraft.midtrans_is_production}
                              onCheckedChange={(v) =>
                                setGatewayDraft((prev) => ({ ...prev, midtrans_is_production: v }))
                              }
                            />
                          </label>
                        )}
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs font-extrabold text-ink flex items-center gap-1.5">
                          <Lock size={13} className="text-emerald-600 dark:text-emerald-400" />
                          {tr("admin_owner_gw_env_title", "Status Kesiapan Environment Server")}
                        </p>
                        <div className="space-y-1.5 text-xs">
                          <div className="flex items-center justify-between rounded-xl border bg-surface px-3 py-2">
                            <span className="font-semibold">
                              {tr("admin_owner_gw_midtrans_keys", "Midtrans Server & Client Key")}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                data?.gateway?.env_ready?.midtrans
                                  ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                                  : "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                              }`}
                            >
                              {data?.gateway?.env_ready?.midtrans
                                ? tr("admin_owner_gw_env_installed", "Terpasang di Server")
                                : tr("admin_owner_gw_env_unset", "Belum Diset di Env")}
                            </span>
                          </div>
                          <div className="flex items-center justify-between rounded-xl border bg-surface px-3 py-2">
                            <span className="font-semibold">
                              {tr("admin_owner_gw_xendit_keys", "Xendit Secret & Webhook Token")}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                data?.gateway?.env_ready?.xendit
                                  ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                                  : "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                              }`}
                            >
                              {data?.gateway?.env_ready?.xendit
                                ? data?.gateway?.env_ready?.xendit_webhook
                                  ? tr("admin_owner_gw_env_ready", "Siap di Server")
                                  : tr("admin_owner_gw_env_partial", "Key Ada · Token Belum")
                                : tr("admin_owner_gw_env_unset", "Belum Diset di Env")}
                            </span>
                          </div>
                        </div>

                        <div className="pt-1.5">
                          <p className="mb-1 text-[11px] font-bold text-sub">
                            {tr("admin_owner_gw_webhook_label", "1 URL Webhook Gabungan (SaaS + Marketplace Lintas Room)")}
                          </p>
                          <div className="flex items-center gap-2 rounded-xl border bg-surface px-3 py-2">
                            <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink select-all">
                              {typeof window !== "undefined"
                                ? `${window.location.origin}/api/payments/webhook`
                                : "/api/payments/webhook"}
                            </code>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const url =
                                    typeof window !== "undefined"
                                      ? `${window.location.origin}/api/payments/webhook`
                                      : "/api/payments/webhook";
                                  await navigator.clipboard.writeText(url);
                                  setCopiedWebhook(true);
                                  toast.success(tr("admin_owner_gw_webhook_copied", "URL Webhook Gabungan disalin!"));
                                  setTimeout(() => setCopiedWebhook(false), 1800);
                                } catch {}
                              }}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border bg-surface2 px-2.5 text-[11px] font-bold text-ink hover:bg-surface whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              {copiedWebhook ? <Check size={12} className="text-emerald-600 dark:text-emerald-400" /> : <Copy size={12} />}
                              <span>{copiedWebhook ? tr("admin_owner_copied", "Disalin") : tr("admin_owner_copy_url", "Salin URL")}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div>
                      <p className="mb-2 text-xs font-extrabold text-ink">
                        {tr("admin_owner_gw_channels_title", "Kanal Pembayaran Lokal Aktif")}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {ALL_PAYMENT_CHANNELS.map((ch) => {
                          const active = gatewayDraft.enabled_channels.includes(ch.id);
                          return (
                            <button
                              key={ch.id}
                              type="button"
                              onClick={() =>
                                setGatewayDraft((prev) => ({
                                  ...prev,
                                  enabled_channels: active
                                    ? prev.enabled_channels.filter((x) => x !== ch.id)
                                    : [...prev.enabled_channels, ch.id],
                                }))
                              }
                              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                                active ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700/60 dark:bg-emerald-950/45 dark:text-emerald-300" : "bg-surface text-sub"
                              }`}
                            >
                              {active && <CheckCircle2 size={12} />}
                              <span>{tr(ch.key, ch.label)}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </section>

                  <section className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 sm:p-6 shadow-2xs space-y-4">
                    <h3 className="text-sm font-extrabold text-ink">
                      {tr("admin_owner_tx_title", "Riwayat Transaksi Lintas Room")}
                    </h3>
                    {transactions.length === 0 ? (
                      <p className="py-6 text-center text-xs text-sub">
                        {tr("admin_owner_tx_empty", "Belum ada transaksi langganan yang tercatat.")}
                      </p>
                    ) : (
                      <div className="divide-y">
                        {transactions.map((tx) => (
                          <div
                            key={tx.id}
                            className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                          >
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-extrabold text-ink">{tx.invoice_no}</span>
                                <span className="text-xs font-medium text-sub font-mono">
                                  · /w/{tx.room_slug}
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    tx.status === "paid"
                                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                                      : "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                                  }`}
                                >
                                  {tx.status === "paid"
                                    ? tr("admin_owner_tx_paid", "Lunas")
                                    : tr("admin_owner_tx_pending", "Menunggu")}
                                </span>
                              </div>
                              <p className="mt-0.5 text-sub">
                                {tx.plan_name} ({tx.billing_cycle}) · {tx.method?.toUpperCase()} · {tx.payer_email}
                              </p>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="font-extrabold text-ink font-sans tabular-nums">
                                {formatIdr(tx.amount)}
                              </span>
                              {tx.status !== "paid" && (
                                <button
                                  type="button"
                                  disabled={busyAction === `tx_${tx.id}`}
                                  onClick={() => handleMarkTxPaid(tx.id)}
                                  className="h-8 rounded-full bg-emerald-600 px-3 text-[11px] font-bold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  {tr("admin_owner_tx_mark_paid", "Tandai Lunas")}
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* TAB 6: Trafik & Infrastruktur Runtime */}
              {activeTab === "telemetry" && (
                <div className="space-y-6" data-testid="owner-telemetry-tab">
                  {/* Server Runtime & Health Diagnostics */}
                  <section className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 sm:p-6 shadow-2xs space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-950/40">
                          <Server size={18} />
                        </span>
                        <div>
                          <h2 className="text-base font-extrabold text-ink">Kesehatan Server & Diagnostik Runtime</h2>
                          <p className="text-xs text-sub">
                            Metrik real-time Node.js, alokasi memori, koneksi WebSocket terisolasi, dan latensi PostgreSQL.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => loadSystemHealth()}
                        disabled={sysHealthLoading}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-surface px-3.5 text-xs font-bold text-ink hover:bg-surface2 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RefreshCw size={13} className={sysHealthLoading ? "animate-spin" : ""} /> Segarkan Metrik
                      </button>
                    </div>

                    {sysHealth ? (
                      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/40 p-4 space-y-1">
                          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-sub">
                            <Cpu size={13} /> Uptime Runtime
                          </p>
                          <p className="text-lg font-extrabold text-ink tabular-nums">
                            {formatUptime(sysHealth.uptime_seconds)}
                          </p>
                          <p className="text-[11px] text-sub font-mono">
                            {sysHealth.node_version} · {sysHealth.platform_arch}
                          </p>
                        </div>

                        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/40 p-4 space-y-1">
                          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-sub">
                            <Server size={13} /> Memori Proses
                          </p>
                          <p className="text-lg font-extrabold text-ink tabular-nums">
                            {sysHealth.memory?.rss_mb ?? 0} MB RSS
                          </p>
                          <p className="text-[11px] text-sub tabular-nums">
                            Heap: {sysHealth.memory?.heap_used_mb ?? 0} / {sysHealth.memory?.heap_total_mb ?? 0} MB
                          </p>
                        </div>

                        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/40 p-4 space-y-1">
                          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-sub">
                            <Wifi size={13} /> WebSocket Terbuka
                          </p>
                          <p className="text-lg font-extrabold text-ink tabular-nums">
                            {sysHealth.websocket?.open_connections ?? 0} soket
                          </p>
                          <p className="text-[11px] text-sub tabular-nums">
                            Terautentikasi: {sysHealth.websocket?.authenticated_connections ?? 0} ·{" "}
                            {Object.keys(sysHealth.websocket?.per_room || {}).length} room
                          </p>
                        </div>

                        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/40 p-4 space-y-1">
                          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-sub">
                            <Database size={13} /> PostgreSQL & Disk
                          </p>
                          <p className="text-lg font-extrabold tabular-nums">
                            <span
                              className={
                                sysHealth.postgres?.connected || sysHealth.postgres?.ok
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-amber-600 dark:text-amber-400"
                              }
                            >
                              {sysHealth.postgres?.connected || sysHealth.postgres?.ok
                                ? `Terhubung (${sysHealth.postgres?.latency_ms ?? 0} ms)`
                                : sysHealth.postgres?.configured
                                  ? "PostgreSQL Terputus"
                                  : "Fallback Lokal"}
                            </span>
                          </p>
                          <p className="text-[11px] text-sub tabular-nums" title={sysHealth.postgres?.detail || ""}>
                            Backup: {sysHealth.disk?.backups_files ?? 0} file ({sysHealth.disk?.backups_kb ?? 0} KB) · Uploads:{" "}
                            {sysHealth.disk?.uploads_mb ?? 0} MB
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                        {[1, 2, 3, 4].map((i) => (
                          <div key={i} className="h-24 rounded-2xl bg-surface2/60 animate-pulse" />
                        ))}
                      </div>
                    )}
                  </section>

                  <RealtimeAnalyticsCard
                    activitySeries={activitySeries}
                    revenueSeries={revenueSeries}
                    rooms={rooms}
                    kpis={kpis}
                    lastUpdatedAt={lastUpdatedAt}
                    chartRange={chartRange}
                    onChangeRange={setChartRange}
                    tr={tr}
                  />

                  <section
                    className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 sm:p-6 shadow-2xs space-y-4"
                    data-testid="owner-telemetry-section"
                  >
                    <div>
                      <h2 className="text-base font-extrabold text-ink">
                        {tr("admin_owner_telemetry_title", "Trafik Request, Penyimpanan & Pengguna per Room")}
                      </h2>
                      <p className="text-xs text-sub">
                        {tr(
                          "admin_owner_telemetry_sub",
                          "Pantau beban trafik API, error 4xx/5xx, dan pemakaian database terisolasi setiap workspace room."
                        )}
                      </p>
                    </div>
                    <div className="divide-y">
                      {rooms.map((r) => (
                        <div key={r.slug} className="grid gap-3 py-3.5 sm:grid-cols-5 sm:items-center text-xs">
                          <div className="sm:col-span-2">
                            <p className="font-extrabold text-ink">{r.name}</p>
                            <p className="text-sub font-mono">/w/{r.slug}</p>
                          </div>
                          <div>
                            <p className="text-sub">{tr("admin_owner_telemetry_req24h", "Request 24 Jam")}</p>
                            <p className="font-extrabold text-ink font-sans tabular-nums">
                              {r.telemetry?.req_24h || 0} {tr("admin_owner_unit_req", "req")}
                            </p>
                          </div>
                          <div>
                            <p className="text-sub">{tr("admin_owner_telemetry_err", "Error 4xx / 5xx")}</p>
                            <p className="font-extrabold text-ink font-sans tabular-nums">
                              {r.telemetry?.errors_4xx || 0} / {r.telemetry?.errors_5xx || 0}
                            </p>
                          </div>
                          <div>
                            <p className="text-sub">{tr("admin_owner_telemetry_db", "Database Size")}</p>
                            <p className="font-extrabold text-ink font-sans tabular-nums">
                              {r.storage_kb} KB ({r.tasks_count} {tr("tasks_tasks_unit", "tugas")})
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              )}

              {/* TAB 7: Backup & Recovery */}
              {activeTab === "backup" && (
                <section
                  className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 sm:p-6 shadow-2xs space-y-5"
                  data-testid="owner-backup-section"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-extrabold text-ink">
                        {tr("admin_owner_backup_title", "Snapshot & Recovery Multi-Room")}
                      </h2>
                      <p className="text-xs text-sub">
                        {tr(
                          "admin_owner_backup_sub",
                          "Buat cadangan penuh seluruh workspace atau ekspor JSON masing-masing room kapan saja."
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyAction === "backup_all"}
                      onClick={handleBackupAll}
                      className="inline-flex h-10 items-center gap-2 rounded-full bg-brand px-5 text-xs font-bold text-white hover:bg-brand-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ArchiveRestore size={14} />
                      <span>{tr("admin_owner_backup_now_btn", "Buat Snapshot Sekarang")}</span>
                    </button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    {rooms.map((r) => (
                      <div
                        key={r.slug}
                        className="flex items-center justify-between gap-3 rounded-2xl border bg-surface2/40 p-3.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-extrabold text-ink">{r.name}</p>
                          <p className="text-sub font-sans tabular-nums">
                            /w/{r.slug} · {r.storage_kb} KB
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleExportRoom(r.slug)}
                          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border bg-surface px-3 font-bold text-ink hover:bg-surface2 whitespace-nowrap cursor-pointer"
                        >
                          <Download size={13} /> {tr("admin_owner_download_json", "Unduh JSON")}
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-xs font-extrabold text-sub">
                      {tr("admin_owner_snapshot_history", "Riwayat Snapshot Platform")} ({snapshots.length})
                    </h3>
                    {snapshots.length === 0 ? (
                      <p className="rounded-2xl border border-dashed p-5 text-center text-xs text-sub">
                        {tr(
                          "admin_owner_snapshot_empty",
                          'Belum ada snapshot penuh. Klik "Backup Semua Room" di kanan atas untuk membuat snapshot pertama.'
                        )}
                      </p>
                    ) : (
                      <div className="divide-y rounded-2xl border">
                        {snapshots.map((snap) => (
                          <div
                            key={snap.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                          >
                            <div>
                              <p className="font-bold text-ink">{snap.note || snap.id}</p>
                              <p className="text-sub font-sans tabular-nums">
                                {tr("admin_owner_snapshot_by", "Oleh")} {snap.created_by} ·{" "}
                                {new Date(snap.created_at).toLocaleString("id-ID")} · {snap.rooms_count}{" "}
                                {tr("admin_owner_unit_room", "room")} · {snap.total_size_kb} KB
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              {confirmDeleteSnapId === snap.id ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteSnapId("")}
                                    className="h-8 rounded-full border border-slate-200 dark:border-slate-700 bg-surface px-3 text-[11px] font-bold text-sub cursor-pointer"
                                  >
                                    Batal
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyAction === `del_snap_${snap.id}`}
                                    onClick={() => handleDeleteSnapshot(snap.id)}
                                    className="h-8 rounded-full bg-rose-600 px-3 text-[11px] font-bold text-white hover:bg-rose-700 cursor-pointer"
                                  >
                                    Hapus
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteSnapId(snap.id)}
                                  className="inline-flex h-8 items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-3 text-[11px] font-bold text-rose-600 hover:bg-rose-100 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-950/70 whitespace-nowrap shrink-0 cursor-pointer"
                                  title="Hapus snapshot cadangan"
                                >
                                  <Trash2 size={12} /> Hapus
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* TAB 8: Pusat Keamanan & Audit Log Platform */}
              {activeTab === "security" && (
                <div className="space-y-6" data-testid="owner-security-section">
                  {/* Security Posture Summary */}
                  <section className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 sm:p-6 shadow-2xs space-y-4">
                    <div className="flex items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40">
                        <Shield size={18} />
                      </span>
                      <div>
                        <h2 className="text-base font-extrabold text-ink">Postur Keamanan Control Plane & Enkripsi</h2>
                        <p className="text-xs text-sub">
                          Seluruh percakapan pengguna terenkripsi penuh (AES-256-GCM) dan terisolasi per room tanpa akses baca oleh Console.
                        </p>
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/40 p-4">
                        <p className="text-[11px] font-semibold text-sub">Enkripsi Chat & Pesan</p>
                        <p className="mt-1 text-sm font-extrabold text-emerald-600 dark:text-emerald-400">AES-256-GCM Aktif</p>
                        <p className="mt-0.5 text-[11px] text-sub">Terfuneling ketat per user</p>
                      </div>
                      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/40 p-4">
                        <p className="text-[11px] font-semibold text-sub">Autentikasi Owner Console</p>
                        <p className="mt-1 text-sm font-extrabold text-ink">Google OAuth Only</p>
                        <p className="mt-0.5 text-[11px] text-sub">Password & passkey dinonaktifkan</p>
                      </div>
                      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/40 p-4">
                        <p className="text-[11px] font-semibold text-sub">Proteksi Rute Publik</p>
                        <p className="mt-1 text-sm font-extrabold text-ink">Stealth 404 Aktif</p>
                        <p className="mt-0.5 text-[11px] text-sub">/platform-owner selalu 404</p>
                      </div>
                      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/40 p-4">
                        <p className="text-[11px] font-semibold text-sub">Daftar Owner Terverifikasi</p>
                        <p className="mt-1 text-sm font-extrabold text-ink tabular-nums">
                          {platformOwners.length} Akun Google
                        </p>
                        <p className="mt-0.5 text-[11px] text-sub">Dikelola di menu Pengaturan Akun</p>
                      </div>
                    </div>

                    {/* Quick Session Revoke for Registered Owners */}
                    <div className="space-y-2 pt-1">
                      <p className="text-xs font-extrabold text-ink">Pencabutan Cepat Sesi Platform Owner</p>
                      <div className="divide-y rounded-2xl border border-slate-200/80 dark:border-slate-800">
                        {platformOwners.map((po) => (
                          <div
                            key={po.email}
                            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-bold text-ink">{po.name}</span>
                              <span className="ml-2 text-sub font-sans tabular-nums">
                                {po.email} · Sesi v{po.token_version || 1}
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={busyAction === `rev_owner_${po.email}`}
                              onClick={() => handleRevokeSpecificOwnerSessions(po.email)}
                              className="inline-flex h-8 items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 bg-surface px-3 text-[11px] font-bold text-ink hover:bg-surface2 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Smartphone size={12} /> Cabut Sesi Aktif
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </section>

                  {/* Audit Log Viewer */}
                  <section className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 sm:p-6 shadow-2xs space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-ink dark:bg-slate-800">
                          <ScrollText size={18} />
                        </span>
                        <div>
                          <h3 className="text-base font-extrabold text-ink">Audit Log Control Plane</h3>
                          <p className="text-xs text-sub">
                            Catatan kronologis seluruh aktivitas administratif owner, percabutan sesi, dan pemblokiran login non-OAuth.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleDownloadAuditJson}
                          disabled={auditLogs.length === 0}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-surface px-3.5 text-xs font-bold text-ink hover:bg-surface2 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Download size={13} /> Unduh JSON
                        </button>
                        <button
                          type="button"
                          onClick={() => loadAuditLogs()}
                          disabled={auditLoading}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-surface px-3.5 text-xs font-bold text-ink hover:bg-surface2 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <RefreshCw size={13} className={auditLoading ? "animate-spin" : ""} /> Segarkan
                        </button>
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
                      <SearchBar
                        size="md"
                        value={auditSearch}
                        onChange={setAuditSearch}
                        placeholder="Cari aktor, aksi, target, atau detail kejadian..."
                      />
                      <AppSelect
                        value={auditCatFilter}
                        onValueChange={setAuditCatFilter}
                        options={AUDIT_CATEGORY_OPTIONS}
                        className="h-10 w-full rounded-full"
                      />
                    </div>

                    {auditLogs.length === 0 ? (
                      <p className="rounded-2xl border border-dashed p-6 text-center text-xs text-sub">
                        Belum ada catatan log audit yang cocok dengan filter saat ini.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-200/80 dark:divide-slate-800 rounded-2xl border border-slate-200/80 dark:border-slate-800">
                        {auditLogs.map((log) => (
                          <div key={log.id} className="p-3.5 text-xs space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-extrabold text-ink">{log.action}</span>
                                <span className="text-[11px] text-sub">
                                  · {log.category} · {log.actor_email} → {log.target}
                                </span>
                              </div>
                              <span className="text-[11px] text-sub tabular-nums">
                                {new Date(log.timestamp).toLocaleString("id-ID")}
                              </span>
                            </div>
                            <p className="text-sub">{log.detail}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* TAB 9: Tata Kelola SaaS */}
              {activeTab === "governance" && (
                <section
                  className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 sm:p-6 shadow-2xs space-y-5"
                  data-testid="owner-governance-section"
                >
                  <div>
                    <h2 className="text-base font-extrabold text-ink">
                      {tr("admin_owner_gov_title", "Arsitektur & Tata Kelola SaaS Multi-Room aslispace")}
                    </h2>
                    <p className="mt-1 text-xs text-sub">
                      {tr(
                        "admin_owner_gov_sub",
                        "Ringkasan kapabilitas monetisasi, batas kuota gratis 5 anggota, integrasi domain, serta keamanan platform saat menjual aslispace sebagai layanan SaaS."
                      )}
                    </p>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    {GOVERNANCE_CARDS.map((card) => {
                      const enabled = governance[card.key] !== false;
                      return (
                        <div
                          key={card.key}
                          className="flex flex-col justify-between rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-surface p-4 sm:p-5 space-y-3"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-sub">
                                {tr("admin_owner_gov_prio_label", "Prioritas:")} {tr(card.priorityKey, card.priority)}
                              </span>
                              <div className="flex items-center gap-2">
                                <span
                                  className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                                    enabled ? "text-emerald-600 dark:text-emerald-400" : "text-sub"
                                  }`}
                                >
                                  <CheckCircle2 size={12} />
                                  {enabled ? tr(card.statusOnKey, card.statusOn) : tr(card.statusOffKey, card.statusOff)}
                                </span>
                                <Switch
                                  checked={enabled}
                                  disabled={busyAction === `gov_${card.key}`}
                                  onCheckedChange={(v) => handleToggleGovernance(card.key, v)}
                                />
                              </div>
                            </div>
                            <h3 className="text-sm font-extrabold text-ink">{tr(card.titleKey, card.title)}</h3>
                            <p className="text-xs leading-relaxed text-sub">{tr(card.descKey, card.desc)}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* TAB 10: Pengaturan Akun Owner (Google OAuth Only) */}
              {activeTab === "account" && (
                <div className="space-y-6" data-testid="owner-account-section">
                  {/* Profil & Identitas Akun */}
                  <section className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 sm:p-6 shadow-2xs space-y-5">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rose-50 text-brand dark:bg-rose-950/40">
                        <UserCog size={18} />
                      </span>
                      <div>
                        <h2 className="text-base font-extrabold text-ink">
                          {tr("admin_owner_prof_title", "Profil & Identitas Owner")}
                        </h2>
                        <p className="text-xs text-sub">
                          {tr("admin_owner_prof_sub", "Ubah nama tampilan konsol, jabatan, dan kontak darurat Platform Owner.")}
                        </p>
                      </div>
                    </div>

                    <form onSubmit={handleSaveAccountProfile} className="space-y-3.5">
                      <div className="grid gap-3.5 md:grid-cols-2">
                        <label className="block text-xs font-semibold text-sub">
                          {tr("admin_owner_prof_email", "Email Akun Google Platform Owner")}
                          <input
                            type="email"
                            readOnly
                            value={ownerUser?.email || ""}
                            className="mt-1 h-10 w-full rounded-full border border-border bg-surface2/60 px-4 text-xs font-bold text-sub cursor-not-allowed"
                          />
                        </label>

                        <label className="block text-xs font-semibold text-sub">
                          {tr("admin_owner_prof_name", "Nama Lengkap *")}
                          <input
                            type="text"
                            required
                            minLength={2}
                            value={accountName}
                            onChange={(e) => setAccountName(e.target.value)}
                            placeholder={tr("admin_owner_prof_name_ph", "Contoh: Saeful Rohman")}
                            data-testid="owner-account-name-input"
                            className="mt-1 h-10 w-full rounded-full border border-border bg-surface px-4 text-xs font-bold text-ink focus:border-brand"
                          />
                        </label>

                        <label className="block text-xs font-semibold text-sub">
                          {tr("admin_owner_prof_job", "Jabatan / Label Peran")}
                          <input
                            type="text"
                            value={accountJobTitle}
                            onChange={(e) => setAccountJobTitle(e.target.value)}
                            placeholder={tr("admin_owner_default_job_title", "Superpower Platform Owner")}
                            data-testid="owner-account-job-input"
                            className="mt-1 h-10 w-full rounded-full border border-border bg-surface px-4 text-xs font-semibold text-ink focus:border-brand"
                          />
                        </label>

                        <label className="block text-xs font-semibold text-sub">
                          {tr("admin_owner_prof_phone", "No. Telepon / WhatsApp Darurat")}
                          <input
                            type="tel"
                            value={accountPhone}
                            onChange={(e) => setAccountPhone(e.target.value)}
                            placeholder="08xxxxxxxxxx"
                            data-testid="owner-account-phone-input"
                            className="mt-1 h-10 w-full rounded-full border border-border bg-surface px-4 text-xs font-semibold text-ink font-sans tabular-nums focus:border-brand"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/40 p-3 text-[11px]">
                        <div>
                          <p className="text-sub font-medium">{tr("admin_owner_prof_last_login", "Login Terakhir")}</p>
                          <p className="mt-0.5 font-bold text-ink tabular-nums">
                            {ownerUser?.last_login_at
                              ? new Date(ownerUser.last_login_at).toLocaleString("id-ID")
                              : tr("admin_owner_prof_active_session", "Sesi aktif saat ini")}
                          </p>
                        </div>
                        <div>
                          <p className="text-sub font-medium">
                            {tr("admin_owner_prof_sec_ver", "Versi Sesi & Metode Autentikasi")}
                          </p>
                          <p className="mt-0.5 font-bold text-ink tabular-nums">
                            {tr("admin_owner_prof_session_prefix", "Sesi")} v{ownerUser?.token_version || 1} · Google OAuth Only
                          </p>
                        </div>
                      </div>

                      <div className="pt-1 flex justify-end">
                        <button
                          type="submit"
                          disabled={busyAction === "save_profile"}
                          data-testid="owner-save-profile-btn"
                          className="inline-flex h-10 items-center gap-2 rounded-full bg-brand px-5 text-xs font-bold text-white shadow-sm hover:bg-brand-hover transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Check size={14} />
                          <span>
                            {busyAction === "save_profile"
                              ? tr("common_saving", "Menyimpan...")
                              : tr("admin_owner_prof_save_btn", "Simpan Profil Akun")}
                          </span>
                        </button>
                      </div>
                    </form>
                  </section>

                  {/* Reset Sesi & Telemetri */}
                  <section className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 sm:p-6 shadow-2xs space-y-4">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-950/40">
                        <RotateCcw size={18} />
                      </span>
                      <div>
                        <h2 className="text-base font-extrabold text-ink">
                          {tr("admin_owner_reset_title", "Pusat Reset Sesi, Telemetri & Default")}
                        </h2>
                        <p className="text-xs text-sub">
                          Cabut token sesi owner di perangkat lain, reset grafik telemetri sementara, atau pulihkan pengaturan default konsol.
                        </p>
                      </div>
                    </div>

                    {confirmResetAction && (
                      <div
                        className="rounded-2xl border border-rose-200 bg-rose-50/80 dark:bg-rose-950/30 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                        data-testid="owner-reset-confirm-box"
                      >
                        <div className="flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200">
                          <AlertTriangle size={16} className="shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                          <div>
                            <p className="font-extrabold">
                              {confirmResetAction === "sessions" &&
                                tr("admin_owner_confirm_sessions_title", "Konfirmasi Cabut Semua Sesi Aktif")}
                              {confirmResetAction === "telemetry" &&
                                tr("admin_owner_confirm_telemetry_title", "Konfirmasi Reset Grafik & Counter Telemetri")}
                              {confirmResetAction === "defaults" &&
                                tr("admin_owner_confirm_defaults_title", "Konfirmasi Reset Profil & Kebijakan Tata Kelola")}
                            </p>
                            <p className="mt-0.5 opacity-90">
                              {confirmResetAction === "sessions" &&
                                tr(
                                  "admin_owner_confirm_sessions_desc",
                                  "Semua token login Platform Owner di browser atau perangkat lain akan langsung dikeluarkan."
                                )}
                              {confirmResetAction === "telemetry" &&
                                tr(
                                  "admin_owner_confirm_telemetry_desc",
                                  "Counter request API dan grafik realtime akan direset ke 0 tanpa menghapus data workspace room."
                                )}
                              {confirmResetAction === "defaults" &&
                                tr(
                                  "admin_owner_confirm_defaults_desc",
                                  "Nama tampilan, jabatan, nomor darurat, dan toggle tata kelola SaaS dikembalikan ke standar awal."
                                )}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setConfirmResetAction(null)}
                            className="h-9 rounded-full border border-slate-300 dark:border-slate-700 bg-surface px-4 text-xs font-bold text-ink hover:bg-surface2 cursor-pointer"
                          >
                            {tr("common_cancel", "Batal")}
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={handleConfirmResetAction}
                            data-testid="owner-confirm-reset-execute-btn"
                            className="h-9 rounded-full bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
                          >
                            {busyAction
                              ? tr("admin_owner_processing", "Memproses...")
                              : tr("admin_owner_confirm_execute", "Ya, Jalankan")}
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="grid gap-3.5 sm:grid-cols-3">
                      <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/40 p-4 space-y-3">
                        <div>
                          <p className="text-xs font-extrabold text-ink flex items-center gap-1.5">
                            <Smartphone size={14} className="text-blue-600 dark:text-blue-400" />{" "}
                            {tr("admin_owner_reset_card_sessions_title", "Cabut Semua Sesi")}
                          </p>
                          <p className="mt-1 text-[11px] leading-relaxed text-sub">
                            {tr(
                              "admin_owner_reset_card_sessions_desc",
                              "Putuskan seluruh token sesi Platform Owner di perangkat lain (perbarui token sesi saat ini)."
                            )}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setConfirmResetAction("sessions")}
                          data-testid="owner-trigger-revoke-sessions"
                          className="h-9 w-full rounded-full border border-slate-200 dark:border-slate-700 bg-surface px-3 text-xs font-bold text-ink hover:bg-surface2 whitespace-nowrap cursor-pointer"
                        >
                          {tr("admin_owner_reset_card_sessions_btn", "Logout Perangkat Lain")}
                        </button>
                      </div>

                      <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/40 p-4 space-y-3">
                        <div>
                          <p className="text-xs font-extrabold text-ink flex items-center gap-1.5">
                            <Activity size={14} className="text-amber-600 dark:text-amber-400" />{" "}
                            {tr("admin_owner_reset_card_telemetry_title", "Reset Telemetri Trafik")}
                          </p>
                          <p className="mt-1 text-[11px] leading-relaxed text-sub">
                            {tr(
                              "admin_owner_reset_card_telemetry_desc",
                              "Bersihkan metrik grafik realtime dan hitungan error 4xx/5xx sementara tanpa mengubah data room."
                            )}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setConfirmResetAction("telemetry")}
                          data-testid="owner-trigger-reset-telemetry"
                          className="h-9 w-full rounded-full border border-slate-200 dark:border-slate-700 bg-surface px-3 text-xs font-bold text-ink hover:bg-surface2 whitespace-nowrap cursor-pointer"
                        >
                          {tr("admin_owner_reset_card_telemetry_btn", "Reset Statistik Trafik")}
                        </button>
                      </div>

                      <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/40 p-4 space-y-3">
                        <div>
                          <p className="text-xs font-extrabold text-ink flex items-center gap-1.5">
                            <RotateCcw size={14} className="text-emerald-600 dark:text-emerald-400" />{" "}
                            {tr("admin_owner_reset_card_defaults_title", "Reset Pengaturan Awal")}
                          </p>
                          <p className="mt-1 text-[11px] leading-relaxed text-sub">
                            {tr(
                              "admin_owner_reset_card_defaults_desc",
                              "Kembalikan profil tampilan owner dan kebijakan tata kelola SaaS ke pengaturan standar bawaan."
                            )}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setConfirmResetAction("defaults")}
                          data-testid="owner-trigger-reset-defaults"
                          className="h-9 w-full rounded-full border border-slate-200 dark:border-slate-700 bg-surface px-3 text-xs font-bold text-ink hover:bg-surface2 whitespace-nowrap cursor-pointer"
                        >
                          {tr("admin_owner_reset_card_defaults_btn", "Pulihkan Default Konsol")}
                        </button>
                      </div>
                    </div>
                  </section>

                  {/* Manajemen Daftar Email Google Platform Owner */}
                  <section className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 sm:p-6 shadow-2xs space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40">
                          <Users size={18} />
                        </span>
                        <div>
                          <h2 className="text-base font-extrabold text-ink">
                            {tr("admin_owner_admins_title", "Daftar Akses Google Platform Owner")}
                          </h2>
                          <p className="text-xs text-sub">
                            Tambah atau cabut email Google mana pun yang berhak mengakses Control Plane ini (minimal 1 owner tersisa).
                          </p>
                        </div>
                      </div>
                    </div>

                    <form onSubmit={handleAddOwnerAccount} className="grid gap-2.5 sm:grid-cols-[1fr_1fr_auto]">
                      <input
                        type="email"
                        required
                        value={newOwnerEmail}
                        onChange={(e) => setNewOwnerEmail(e.target.value)}
                        placeholder={tr("admin_owner_add_email_ph", "Email Google Owner baru (mis. nama@asliri.id)")}
                        data-testid="owner-add-email-input"
                        className="h-10 w-full rounded-full border border-border bg-surface px-4 text-xs font-semibold text-ink focus:border-brand"
                      />
                      <input
                        type="text"
                        value={newOwnerName}
                        onChange={(e) => setNewOwnerName(e.target.value)}
                        placeholder={tr("admin_owner_add_name_ph", "Nama Lengkap (opsional)")}
                        data-testid="owner-add-name-input"
                        className="h-10 w-full rounded-full border border-border bg-surface px-4 text-xs font-semibold text-ink focus:border-brand"
                      />
                      <button
                        type="submit"
                        disabled={busyAction === "add_owner"}
                        data-testid="owner-add-submit-btn"
                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-brand px-5 text-xs font-bold text-white hover:bg-brand-hover transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <UserPlus size={14} /> {tr("admin_owner_add_btn", "Tambah Owner")}
                      </button>
                    </form>

                    <div className="divide-y rounded-2xl border border-slate-200/80 dark:border-slate-800">
                      {platformOwners.map((acc) => {
                        const isSelf = acc.email?.toLowerCase() === ownerUser?.email?.toLowerCase();
                        const canRemove = !isSelf && platformOwners.length > 1;
                        return (
                          <div
                            key={acc.email}
                            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-extrabold text-ink">{acc.name}</span>
                                {isSelf && (
                                  <span className="rounded-full bg-brand/10 px-2.5 py-0.5 text-[10px] font-bold text-brand">
                                    {tr("admin_owner_admins_active_badge", "Sedang Aktif")}
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 text-sub">
                                {acc.email} · {acc.job_title || tr("admin_owner_default_job_title", "Superpower Platform Owner")} · Google OAuth Only
                              </p>
                            </div>

                            {canRemove && (
                              <button
                                type="button"
                                disabled={busyAction === `rm_owner_${acc.email}`}
                                onClick={() => handleRemoveOwnerAccount(acc.email)}
                                data-testid={`owner-remove-btn-${acc.email}`}
                                className="inline-flex h-8 items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-3 text-[11px] font-bold text-rose-600 hover:bg-rose-100 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-950/70 whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <Trash2 size={12} /> {tr("admin_owner_admins_revoke_btn", "Cabut Akses")}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                </div>
              )}
                </div>
              )}

              {/* Warm-mounted Copywriting tab (stays mounted once visited to prevent remount freeze & preserve draft) */}
              {(copywritingMounted || activeTab === "copywriting") && (
                <div
                  className={activeTab === "copywriting" ? "animate-owner-tab" : "hidden"}
                  aria-hidden={activeTab !== "copywriting"}
                >
                  <Suspense
                    fallback={
                      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface p-8 text-center text-xs text-sub">
                        Memuat editor Copywriting &amp; Teks...
                      </div>
                    }
                  >
                    <PlatformCopywritingPanel ownerHeaders={ownerHeaders} />
                  </Suspense>
                </div>
              )}
            </div>
          </div>
        </main>
      </div>

      {/* Deep Room Inspector Slide-Over Drawer */}
      {inspectSlug && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex justify-end"
          data-testid="owner-room-inspector-drawer"
        >
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px] animate-owner-backdrop"
            onClick={() => {
              setInspectSlug("");
              setInspectData(null);
            }}
          />
          <aside className="relative z-10 flex h-full w-full max-w-2xl flex-col bg-surface border-l border-slate-200 dark:border-slate-800 shadow-2xl animate-owner-drawer">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800 px-6 py-4 shrink-0">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-sub font-mono">
                  /w/{inspectSlug} · {inspectData?.meta?.platform_handle || "@aslispace"}
                </p>
                <h2 className="truncate text-lg font-extrabold text-ink">
                  {inspectData?.meta?.brand_name || inspectData?.meta?.name || inspectSlug}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setInspectSlug("");
                  setInspectData(null);
                }}
                aria-label="Tutup inspektor"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 dark:border-slate-700 bg-surface2/60 text-sub hover:text-ink cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {inspectLoading || !inspectData ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    {[1, 2, 3, 4, 5, 6].map((i) => (
                      <div key={i} className="h-16 rounded-2xl bg-surface2/70 animate-pulse" />
                    ))}
                  </div>
                  <div className="h-52 rounded-2xl bg-surface2/70 animate-pulse" />
                </div>
              ) : (
                <>
                  {/* Stats strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/30 p-3">
                      <p className="text-[11px] font-semibold text-sub">Anggota Aktif</p>
                      <p className="mt-0.5 text-base font-extrabold text-ink tabular-nums">
                        {inspectData.stats?.active_members ?? 0} / {inspectData.meta?.max_members ?? 5}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/30 p-3">
                      <p className="text-[11px] font-semibold text-sub">Storage Terpakai</p>
                      <p className="mt-0.5 text-base font-extrabold text-ink tabular-nums">
                        {inspectData.meta?.storage_mb ?? 0} / {inspectData.meta?.storage_quota_mb ?? 512} MB
                      </p>
                    </div>
                    <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/30 p-3">
                      <p className="text-[11px] font-semibold text-sub">Board & Tugas</p>
                      <p className="mt-0.5 text-base font-extrabold text-ink tabular-nums">
                        {inspectData.stats?.boards_count ?? 0} board · {inspectData.stats?.tasks_count ?? 0} tugas
                      </p>
                    </div>
                    <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/30 p-3">
                      <p className="text-[11px] font-semibold text-sub">Project & File</p>
                      <p className="mt-0.5 text-base font-extrabold text-ink tabular-nums">
                        {inspectData.stats?.projects_count ?? 0} project · {inspectData.stats?.files_count ?? 0} file
                      </p>
                    </div>
                    <div className="col-span-2 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface2/30 p-3 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-semibold text-sub">Kode Undangan Room</p>
                        <p className="mt-0.5 text-sm font-extrabold text-brand tabular-nums">
                          {inspectData.meta?.invite_code || "-"}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(inspectData.meta?.invite_code || "");
                            toast.success("Kode undangan disalin.");
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded-full border bg-surface px-2.5 text-[11px] font-bold text-ink hover:bg-surface2 cursor-pointer"
                        >
                          <Copy size={11} /> Salin
                        </button>
                        <button
                          type="button"
                          disabled={busyAction === `regen_${inspectSlug}`}
                          onClick={handleRegenerateInvite}
                          className="inline-flex h-8 items-center gap-1 rounded-full border bg-surface px-2.5 text-[11px] font-bold text-ink hover:bg-surface2 cursor-pointer"
                        >
                          <RefreshCw size={11} /> Buat Ulang
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Quota Overrides, Identity & Branding, Expiry, Modules & Maintenance Form */}
                  <form onSubmit={handleSaveInspectSettings} className="space-y-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4">
                    {/* Identitas & Branding Workspace Room */}
                    <div className="space-y-3" data-testid="owner-inspect-branding-section">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xs font-extrabold text-ink">Identitas & Branding Workspace</h3>
                        <span className="text-[10.5px] font-semibold text-brand">
                          Eksklusif Platform Console
                        </span>
                      </div>

                      {/* Foto Profil / Logo Workspace */}
                      <div className="flex flex-wrap items-center gap-3.5 rounded-2xl border border-border bg-surface2/40 p-3.5">
                        <img
                          src={
                            inspectDraft.logo_file_id && inspectDraft.logo_file_id !== "default_workspace_logo"
                              ? `/api/public/logo/${encodeURIComponent(inspectDraft.logo_file_id)}`
                              : DEFAULT_PLATFORM_FAVICON
                          }
                          alt="Logo Workspace"
                          onError={(e) => {
                            e.currentTarget.src = DEFAULT_PLATFORM_FAVICON;
                          }}
                          className="h-12 w-12 shrink-0 rounded-xl border border-border bg-surface object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-ink">Foto Profil / Logo Workspace</p>
                          <p className="text-[11px] text-sub">
                            Tampil di header sidebar dan identitas room workspace ini.
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <input
                              ref={roomLogoInputRef}
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/gif"
                              onChange={(e) => handleUploadRoomBrandingAsset("logo", e)}
                              className="hidden"
                              data-testid="owner-inspect-logo-input"
                            />
                            <button
                              type="button"
                              disabled={roomBrandingUploadingSlot === "logo"}
                              onClick={() => roomLogoInputRef.current?.click()}
                              className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-brand px-3 text-[11px] font-semibold text-white hover:bg-brand-hover cursor-pointer"
                            >
                              <Upload size={12} />
                              {roomBrandingUploadingSlot === "logo" ? "Mengunggah..." : "Ubah Foto Profil Workspace"}
                            </button>
                            {inspectDraft.logo_file_id && inspectDraft.logo_file_id !== "default_workspace_logo" && (
                              <button
                                type="button"
                                onClick={() => setInspectDraft((prev) => ({ ...prev, logo_file_id: null }))}
                                className="text-[11px] font-semibold text-rose-600 hover:underline dark:text-rose-400 cursor-pointer"
                              >
                                Hapus Logo Kustom
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Icon Website (Browser Tab) Global */}
                      <div className="flex flex-wrap items-center gap-3.5 rounded-2xl border border-border bg-surface2/40 p-3.5">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-border bg-surface p-2">
                          <img
                            src={globalFaviconUrl || DEFAULT_PLATFORM_FAVICON}
                            alt="Global Favicon"
                            onError={(e) => {
                              e.currentTarget.src = DEFAULT_PLATFORM_FAVICON;
                            }}
                            className="h-8 w-8 rounded-md object-contain"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-xs font-bold text-ink">Icon Website (Browser Tab)</p>
                            <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                              Global Platform
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-sub">
                            Icon tab browser bersifat global platform. Atur di menu Branding Login & Icon Browser.
                          </p>
                        </div>
                        {isSuperpowerAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              setInspectSlug("");
                              setInspectData(null);
                              setActiveTab("branding");
                            }}
                            className="inline-flex h-8 items-center gap-1 rounded-xl border border-border bg-surface px-3 text-[11px] font-semibold text-ink hover:bg-surface2 cursor-pointer"
                          >
                            <Sliders size={12} /> Atur Icon Browser
                          </button>
                        )}
                      </div>

                      {/* Gambar Halaman Login */}
                      <div className="flex flex-wrap items-center gap-3.5 rounded-2xl border border-border bg-surface2/40 p-3.5">
                        <img
                          src={
                            inspectDraft.login_image_file_id && inspectDraft.login_image_file_id !== "default_login_bg"
                              ? `/api/public/login-image/${encodeURIComponent(inspectDraft.login_image_file_id)}`
                              : "/assets/aistudio/SIGN_DEPAN_2_86dd649d.jpg"
                          }
                          alt="Gambar Halaman Login"
                          onError={(e) => {
                            e.currentTarget.src = "/assets/aistudio/SIGN_DEPAN_2_86dd649d.jpg";
                          }}
                          className="h-14 w-24 shrink-0 rounded-xl border border-border object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-ink">Gambar Halaman Login</p>
                          <p className="text-[11px] text-sub">
                            Background ilustrasi sisi kiri halaman masuk khusus untuk room ini.
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <input
                              ref={roomLoginImgInputRef}
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/gif"
                              onChange={(e) => handleUploadRoomBrandingAsset("login_image", e)}
                              className="hidden"
                              data-testid="owner-inspect-login-img-input"
                            />
                            <button
                              type="button"
                              disabled={roomBrandingUploadingSlot === "login_image"}
                              onClick={() => roomLoginImgInputRef.current?.click()}
                              className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-brand px-3 text-[11px] font-semibold text-white hover:bg-brand-hover cursor-pointer"
                            >
                              <Upload size={12} />
                              {roomBrandingUploadingSlot === "login_image" ? "Mengunggah..." : "Ubah Gambar Login"}
                            </button>
                            {inspectDraft.login_image_file_id && inspectDraft.login_image_file_id !== "default_login_bg" && (
                              <button
                                type="button"
                                onClick={() => setInspectDraft((prev) => ({ ...prev, login_image_file_id: null }))}
                                className="text-[11px] font-semibold text-sub hover:text-ink hover:underline cursor-pointer"
                              >
                                Pakai Default
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block text-xs font-semibold text-sub">
                          <span>Nama Workspace *</span>
                          <input
                            type="text"
                            required
                            value={inspectDraft.brand_name}
                            onChange={(e) => setInspectDraft((prev) => ({ ...prev, brand_name: e.target.value }))}
                            placeholder="Contoh: ASLI GROUP"
                            data-testid="owner-inspect-brand-name-input"
                            className="mt-1 h-9 w-full rounded-xl border border-border bg-surface px-3.5 text-xs font-bold text-ink focus:border-brand"
                          />
                        </label>
                        <label className="block text-xs font-semibold text-sub">
                          <span className="flex items-center justify-between gap-2">
                            <span>Sub-identitas / Handle Sidebar</span>
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-brand">
                              {isSuperpowerAdmin ? "Superpower Admin" : "Terkunci"}
                            </span>
                          </span>
                          <input
                            type="text"
                            value={inspectDraft.platform_handle}
                            disabled={!isSuperpowerAdmin}
                            onChange={(e) =>
                              setInspectDraft((prev) => ({
                                ...prev,
                                platform_handle: e.target.value.replace(/\s+/g, ""),
                              }))
                            }
                            placeholder="@aslispace"
                            data-testid="owner-inspect-platform-handle-input"
                            className="mt-1 h-9 w-full rounded-xl border border-border bg-surface px-3.5 text-xs font-bold text-ink disabled:opacity-60 disabled:cursor-not-allowed"
                          />
                        </label>
                        <label className="block text-xs font-semibold text-sub">
                          Tagline
                          <input
                            type="text"
                            value={inspectDraft.tagline}
                            onChange={(e) => setInspectDraft((prev) => ({ ...prev, tagline: e.target.value }))}
                            placeholder="Enterprise Collaboration & Management"
                            className="mt-1 h-9 w-full rounded-xl border border-border bg-surface px-3.5 text-xs text-ink focus:border-brand"
                          />
                        </label>
                        <label className="block text-xs font-semibold text-sub">
                          Level Organisasi (pisahkan koma)
                          <input
                            type="text"
                            value={inspectDraft.org_levels}
                            onChange={(e) => setInspectDraft((prev) => ({ ...prev, org_levels: e.target.value }))}
                            placeholder="Board, VP, Director, Manager, Lead, Member"
                            className="mt-1 h-9 w-full rounded-xl border border-border bg-surface px-3.5 text-xs text-ink focus:border-brand"
                          />
                        </label>
                        <label className="block text-xs font-semibold text-sub sm:col-span-2">
                          Deskripsi Workspace
                          <input
                            type="text"
                            value={inspectDraft.description}
                            onChange={(e) => setInspectDraft((prev) => ({ ...prev, description: e.target.value }))}
                            placeholder="Deskripsi singkat workspace..."
                            className="mt-1 h-9 w-full rounded-xl border border-border bg-surface px-3.5 text-xs text-ink focus:border-brand"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="border-t border-border/70 pt-4 space-y-3">
                      <h3 className="text-xs font-extrabold text-ink">Kuota Khusus, Modul & Mode Pemeliharaan Room</h3>
                      <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block text-xs font-semibold text-sub">
                        Override Maks. Anggota (kosong = ikut paket)
                        <input
                          type="number"
                          min={1}
                          value={inspectDraft.max_members_override}
                          onChange={(e) =>
                            setInspectDraft((prev) => ({ ...prev, max_members_override: e.target.value }))
                          }
                          placeholder={`Default paket: ${inspectData.meta?.plan_max_members || 5}`}
                          className="mt-1 h-9 w-full rounded-full border border-border bg-surface px-3.5 text-xs font-bold text-ink tabular-nums"
                        />
                      </label>
                      <label className="block text-xs font-semibold text-sub">
                        Override Kuota Storage MB (kosong = ikut paket)
                        <input
                          type="number"
                          min={64}
                          value={inspectDraft.storage_mb_override}
                          onChange={(e) =>
                            setInspectDraft((prev) => ({ ...prev, storage_mb_override: e.target.value }))
                          }
                          placeholder={`Default paket: ${inspectData.meta?.plan_storage_mb || 512} MB`}
                          className="mt-1 h-9 w-full rounded-full border border-border bg-surface px-3.5 text-xs font-bold text-ink tabular-nums"
                        />
                      </label>
                      <label className="block text-xs font-semibold text-sub">
                        Masa Berlaku Paket (Opsional)
                        <input
                          type="date"
                          value={inspectDraft.expires_at}
                          onChange={(e) =>
                            setInspectDraft((prev) => ({ ...prev, expires_at: e.target.value }))
                          }
                          className="mt-1 h-9 w-full rounded-full border border-border bg-surface px-3.5 text-xs text-ink tabular-nums"
                        />
                      </label>
                      <label className="block text-xs font-semibold text-sub">
                        Custom Domain (CNAME)
                        <input
                          type="text"
                          value={inspectDraft.custom_domain}
                          onChange={(e) =>
                            setInspectDraft((prev) => ({ ...prev, custom_domain: e.target.value }))
                          }
                          placeholder="workspace.perusahaan.co.id"
                          className="mt-1 h-9 w-full rounded-full border border-border bg-surface px-3.5 text-xs text-ink"
                        />
                      </label>
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-2 pt-1">
                      {[
                        { key: "sales_enabled", label: "Sales Pipeline & Library" },
                        { key: "hr_enabled", label: "HR & Karyawan" },
                        { key: "marketing_enabled", label: "Marketing Hub" },
                        { key: "studio_enabled", label: "Mini Studio" },
                        { key: "games_enabled", label: "Game" },
                        { key: "marketplace_enabled", label: "Marketplace Internal" },
                        { key: "asli_assistant_enabled", label: "Asli Assistant Bot" },
                      ].map((mod) => (
                        <label
                          key={mod.key}
                          className="flex items-center justify-between rounded-xl border border-slate-200/80 dark:border-slate-800 bg-surface2/40 px-3 py-2 text-xs font-semibold cursor-pointer"
                        >
                          <span className="text-ink">{mod.label}</span>
                          <Switch
                            checked={Boolean(inspectDraft[mod.key])}
                            onCheckedChange={(v) => setInspectDraft((prev) => ({ ...prev, [mod.key]: v }))}
                          />
                        </label>
                      ))}
                    </div>

                      <div className="space-y-2 rounded-xl border border-amber-200/80 dark:border-amber-900/40 bg-amber-50/40 dark:bg-amber-950/20 p-3">
                        <label className="flex items-center justify-between text-xs font-bold text-ink cursor-pointer">
                          <span>Mode Maintenance Khusus Room Ini</span>
                          <Switch
                            checked={Boolean(inspectDraft.maintenance_mode)}
                            onCheckedChange={(v) =>
                              setInspectDraft((prev) => ({ ...prev, maintenance_mode: v }))
                            }
                          />
                        </label>
                        <input
                          type="text"
                          value={inspectDraft.maintenance_message}
                          onChange={(e) =>
                            setInspectDraft((prev) => ({ ...prev, maintenance_message: e.target.value }))
                          }
                          placeholder="Pesan maintenance khusus room (opsional)"
                          className="h-9 w-full rounded-full border border-border bg-surface px-3.5 text-xs text-ink"
                        />
                      </div>

                      {/* Urutan Menu Sidebar Room (Khusus Platform Console) */}
                      <div className="space-y-2 rounded-xl border border-border/80 bg-surface2/35 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <h4 className="text-xs font-bold text-ink">Urutan Menu Sidebar Room</h4>
                            <p className="text-[11px] text-sub">Atur urutan navigasi sidebar untuk seluruh anggota di room ini.</p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setInspectDraft((prev) => ({
                                ...prev,
                                sidebar_order: [...DEFAULT_SIDEBAR_ORDER],
                              }))
                            }
                            className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-[11px] font-semibold text-sub hover:text-ink whitespace-nowrap cursor-pointer"
                          >
                            <RotateCcw size={11} /> Default
                          </button>
                        </div>
                        <div className="max-h-48 divide-y divide-border/60 overflow-y-auto rounded-xl border border-border/70 bg-surface">
                          {normalizeSidebarOrder(inspectDraft.sidebar_order).map((navId, idx, arr) => {
                            const navMeta = DEFAULT_SIDEBAR_NAV.find((n) => n.id === navId);
                            if (!navMeta) return null;
                            const moveBy = (delta) => {
                              const target = idx + delta;
                              if (target < 0 || target >= arr.length) return;
                              const next = [...arr];
                              const [moved] = next.splice(idx, 1);
                              next.splice(target, 0, moved);
                              setInspectDraft((prev) => ({ ...prev, sidebar_order: next }));
                            };
                            return (
                              <div key={navId} className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs">
                                <span className="flex items-center gap-2 min-w-0">
                                  <span className="w-5 text-[11px] font-mono tabular-nums text-sub">{idx + 1}.</span>
                                  <span className="truncate font-semibold text-ink">{navMeta.label}</span>
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => moveBy(-1)}
                                    className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-border bg-surface2/60 text-sub hover:text-ink disabled:opacity-35 cursor-pointer"
                                    aria-label={`Pindah ${navMeta.label} ke atas`}
                                  >
                                    <ArrowUp size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === arr.length - 1}
                                    onClick={() => moveBy(1)}
                                    className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-border bg-surface2/60 text-sub hover:text-ink disabled:opacity-35 cursor-pointer"
                                    aria-label={`Pindah ${navMeta.label} ke bawah`}
                                  >
                                    <ArrowDown size={12} />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Custom Suara Notifikasi Room (Khusus Platform Console) */}
                      <div className="space-y-2.5 rounded-xl border border-border/80 bg-surface2/35 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Volume2 size={14} className="text-brand shrink-0" />
                            <div>
                              <h4 className="text-xs font-bold text-ink">Suara Notifikasi Room</h4>
                              <p className="text-[11px] text-sub">Atur nada pesan masuk, notifikasi umum, dan volume default room.</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setInspectDraft((prev) => ({
                                ...prev,
                                notification_sound_config: { ...DEFAULT_WS_SOUND_CONFIG },
                              }))
                            }
                            className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-[11px] font-semibold text-sub hover:text-ink whitespace-nowrap cursor-pointer"
                          >
                            <RotateCcw size={11} /> Default
                          </button>
                        </div>
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          <div className="space-y-1">
                            <label className="block text-[11px] font-semibold text-sub">Suara Pesan Masuk</label>
                            <div className="flex items-center gap-1.5">
                              <AppSelect
                                value={inspectDraft.notification_sound_config?.message_preset || "bbm"}
                                onValueChange={(val) => {
                                  setInspectDraft((prev) => ({
                                    ...prev,
                                    notification_sound_config: {
                                      ...(prev.notification_sound_config || DEFAULT_WS_SOUND_CONFIG),
                                      message_preset: val,
                                    },
                                  }));
                                  playSoundPreview(val, {
                                    customFileId: inspectDraft.notification_sound_config?.message_custom_file_id,
                                    volume: inspectDraft.notification_sound_config?.volume ?? 0.85,
                                  });
                                }}
                                options={NOTIFICATION_SOUND_PRESETS.map((p) => ({
                                  value: p.id,
                                  label: p.label,
                                }))}
                                className="h-8 flex-1 rounded-lg border border-border bg-surface px-2.5 text-xs font-semibold text-ink"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  playSoundPreview(inspectDraft.notification_sound_config?.message_preset || "bbm", {
                                    customFileId: inspectDraft.notification_sound_config?.message_custom_file_id,
                                    volume: inspectDraft.notification_sound_config?.volume ?? 0.85,
                                  })
                                }
                                title="Uji suara pesan"
                                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-brand hover:bg-surface2 cursor-pointer"
                              >
                                <Play size={12} className="fill-current" />
                              </button>
                            </div>
                          </div>
                          <div className="space-y-1">
                            <label className="block text-[11px] font-semibold text-sub">Suara Notifikasi Umum</label>
                            <div className="flex items-center gap-1.5">
                              <AppSelect
                                value={inspectDraft.notification_sound_config?.notif_preset || "chime"}
                                onValueChange={(val) => {
                                  setInspectDraft((prev) => ({
                                    ...prev,
                                    notification_sound_config: {
                                      ...(prev.notification_sound_config || DEFAULT_WS_SOUND_CONFIG),
                                      notif_preset: val,
                                    },
                                  }));
                                  playSoundPreview(val, {
                                    customFileId: inspectDraft.notification_sound_config?.notif_custom_file_id,
                                    volume: inspectDraft.notification_sound_config?.volume ?? 0.85,
                                  });
                                }}
                                options={NOTIFICATION_SOUND_PRESETS.map((p) => ({
                                  value: p.id,
                                  label: p.label,
                                }))}
                                className="h-8 flex-1 rounded-lg border border-border bg-surface px-2.5 text-xs font-semibold text-ink"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  playSoundPreview(inspectDraft.notification_sound_config?.notif_preset || "chime", {
                                    customFileId: inspectDraft.notification_sound_config?.notif_custom_file_id,
                                    volume: inspectDraft.notification_sound_config?.volume ?? 0.85,
                                  })
                                }
                                title="Uji suara notifikasi"
                                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-brand hover:bg-surface2 cursor-pointer"
                              >
                                <Play size={12} className="fill-current" />
                              </button>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-3 pt-1">
                          <span className="text-[11px] font-semibold text-sub">Volume Default</span>
                          <input
                            type="range"
                            min={0.1}
                            max={1}
                            step={0.05}
                            value={Number(inspectDraft.notification_sound_config?.volume ?? 0.85)}
                            onChange={(e) =>
                              setInspectDraft((prev) => ({
                                ...prev,
                                notification_sound_config: {
                                  ...(prev.notification_sound_config || DEFAULT_WS_SOUND_CONFIG),
                                  volume: Number(e.target.value),
                                },
                              }))
                            }
                            className="flex-1 accent-[var(--c-accent)]"
                          />
                          <span className="w-9 text-right font-mono text-[11px] font-bold tabular-nums text-ink">
                            {Math.round(Number(inspectDraft.notification_sound_config?.volume ?? 0.85) * 100)}%
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleExportRoom(inspectSlug)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-surface px-4 text-xs font-bold text-ink hover:bg-surface2 whitespace-nowrap cursor-pointer"
                      >
                        <Download size={13} /> Unduh Backup JSON
                      </button>
                      <button
                        type="submit"
                        disabled={busyAction === `inspect_save_${inspectSlug}`}
                        data-testid="owner-inspect-save-btn"
                        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand px-5 text-xs font-bold text-white hover:bg-brand-hover whitespace-nowrap cursor-pointer"
                      >
                        <Check size={14} /> Simpan Perubahan Room
                      </button>
                    </div>
                  </form>

                  {/* Room Members List */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-extrabold text-ink">
                      Anggota di /w/{inspectSlug} ({(inspectData.members || []).length})
                    </h3>
                    {(inspectData.members || []).length === 0 ? (
                      <p className="rounded-2xl border border-dashed p-5 text-center text-xs text-sub">
                        Belum ada anggota terdaftar di room ini.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-200/80 dark:divide-slate-800 rounded-2xl border border-slate-200/80 dark:border-slate-800">
                        {(inspectData.members || []).map((m) => (
                          <div
                            key={m.user_id}
                            className="flex items-center justify-between gap-2 p-3 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="truncate font-bold text-ink">{m.name}</span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    m.online
                                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                                      : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                  }`}
                                >
                                  {m.online ? "Online" : "Offline"}
                                </span>
                              </div>
                              <p className="truncate text-[11px] text-sub tabular-nums">
                                {m.email} · {m.role} · {m.department} · Sesi v{m.token_version}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={busyAction === `kick_${inspectSlug}_${m.user_id}`}
                              onClick={() => handleForceLogoutUser(inspectSlug, m.user_id, m.name)}
                              className="inline-flex h-8 items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-3 text-[11px] font-bold text-rose-600 hover:bg-rose-100 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-950/70 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <UserX size={12} /> Cabut Sesi
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
