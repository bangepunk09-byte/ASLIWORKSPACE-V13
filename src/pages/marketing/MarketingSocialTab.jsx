import { useState } from "react";
import {
  Bookmark,
  Clock,
  ExternalLink,
  Heart,
  Pencil,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
  TrendingUp,
  Upload,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../../lib/api";
import { AppSelect } from "../../components/ui/select";
import { DatePicker } from "../../components/ui/date-picker";
import {
  FORMAT_OPTIONS,
  PILLAR_OPTIONS,
  SOCIAL_PLATFORM_META,
  SOCIAL_PLATFORM_OPTIONS,
  formatCompactNumber,
  formatDateId,
  formatNullableCompactNumber,
  formatNullablePercent,
  formatRelativeSyncId,
  getSafeExternalHref,
} from "./marketingUtils";
import {
  AddSocialAccountModal,
  EditSocialAccountModal,
  InsightImportModal,
} from "./SocialAccountModals";

export default function MarketingSocialTab({ data, onRefresh }) {
  const [platformFilter, setPlatformFilter] = useState("all");
  const [pillarFilter, setPillarFilter] = useState("all");
  const [showAddPost, setShowAddPost] = useState(false);
  const [showAddComp, setShowAddComp] = useState(false);
  const [showAddAccount, setShowAddAccount] = useState(false);
  const [insightAccount, setInsightAccount] = useState(null);
  const [editingAccount, setEditingAccount] = useState(null);
  const [syncingAccountId, setSyncingAccountId] = useState(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const [postForm, setPostForm] = useState({
    platform: "instagram",
    handle: "",
    brand: data?.brands?.[0] || "ASLI RI Korporat",
    title: "",
    format: "reels",
    pillar: "Edukasi",
    reach: "",
    likes: "",
    comments: "",
    saves: "",
    shares: "",
    clicks: "",
    published_at: new Date().toISOString().slice(0, 10),
    insight: "",
  });

  const [compForm, setCompForm] = useState({
    name: "",
    platform: "instagram",
    handle: "",
    followers: "",
    growth_pct: "4.0",
    posts_per_week: "5",
    est_er_pct: "3.5",
    top_format: "Reels",
    notes: "",
  });

  const accounts = (data?.social_accounts || []).filter((a) =>
    platformFilter === "all" ? true : a.platform === platformFilter
  );
  const posts = (data?.social_posts || [])
    .filter((p) => (platformFilter === "all" ? true : p.platform === platformFilter))
    .filter((p) => (pillarFilter === "all" ? true : p.pillar === pillarFilter))
    .sort((a, b) => Number(b.er_pct || 0) - Number(a.er_pct || 0));

  const pillarStats = data?.pillar_stats || [];
  const formatStats = data?.format_stats || [];
  const heatmap = data?.best_time_heatmap || { days: [], slots: [], matrix: [] };
  const competitors = data?.competitors || [];

  const handleAddPost = async (e) => {
    e.preventDefault();
    if (!postForm.title.trim()) {
      toast.error("Judul postingan wajib diisi");
      return;
    }
    try {
      await api.post("/marketing/social/posts", {
        ...postForm,
        reach: Number(postForm.reach || 0),
        likes: Number(postForm.likes || 0),
        comments: Number(postForm.comments || 0),
        saves: Number(postForm.saves || 0),
        shares: Number(postForm.shares || 0),
        clicks: Number(postForm.clicks || 0),
      });
      toast.success("Performa konten berhasil dicatat");
      setShowAddPost(false);
      setPostForm((f) => ({ ...f, title: "", reach: "", likes: "", comments: "", saves: "", shares: "", clicks: "", insight: "" }));
      onRefresh?.();
    } catch {
      toast.error("Gagal mencatat postingan");
    }
  };

  const handleDeletePost = async (id) => {
    try {
      await api.delete(`/marketing/social/posts/${id}`);
      toast.success("Data postingan dihapus");
      onRefresh?.();
    } catch {
      toast.error("Gagal menghapus postingan");
    }
  };

  const handleAddComp = async (e) => {
    e.preventDefault();
    if (!compForm.name.trim()) {
      toast.error("Nama kompetitor wajib diisi");
      return;
    }
    try {
      await api.post("/marketing/social/competitors", {
        ...compForm,
        followers: Number(compForm.followers || 0),
        growth_pct: Number(compForm.growth_pct || 0),
        posts_per_week: Number(compForm.posts_per_week || 0),
        est_er_pct: Number(compForm.est_er_pct || 0),
      });
      toast.success("Kompetitor ditambahkan");
      setShowAddComp(false);
      setCompForm({ name: "", platform: "instagram", handle: "", followers: "", growth_pct: "4.0", posts_per_week: "5", est_er_pct: "3.5", top_format: "Reels", notes: "" });
      onRefresh?.();
    } catch {
      toast.error("Gagal menambahkan kompetitor");
    }
  };

  const handleDeleteComp = async (id) => {
    try {
      await api.delete(`/marketing/social/competitors/${id}`);
      toast.success("Kompetitor dihapus");
      onRefresh?.();
    } catch {
      toast.error("Gagal menghapus kompetitor");
    }
  };

  const handleSyncAccount = async (acc) => {
    setSyncingAccountId(acc.id);
    try {
      const res = await api.post(`/marketing/social/accounts/${acc.id}/sync`);
      const status = res.data?.account?.sync_status;
      if (status === "ok") {
        toast.success(`Data publik ${acc.handle} berhasil diperbarui`);
      } else {
        toast.info(res.data?.account?.sync_note || `Sinkronisasi ${acc.handle} selesai dengan data parsial`);
      }
      onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.detail || `Gagal memperbarui ${acc.handle}`);
    } finally {
      setSyncingAccountId(null);
    }
  };

  const handleSyncAll = async () => {
    if ((data?.social_accounts || []).length === 0) return;
    setSyncingAll(true);
    try {
      const res = await api.post("/marketing/social/accounts/sync-all");
      const synced = res.data?.synced_count || 0;
      const failed = res.data?.failed_count || 0;
      toast.success(
        failed > 0
          ? `${synced} akun diperbarui, ${failed} akun perlu dicek ulang`
          : `${synced} akun sosial media berhasil diperbarui`
      );
      onRefresh?.();
    } catch {
      toast.error("Gagal menyinkronkan semua akun");
    } finally {
      setSyncingAll(false);
    }
  };

  const handleDeleteAccount = async (id) => {
    try {
      await api.delete(`/marketing/social/accounts/${id}`);
      toast.success("Akun sosial media dihapus");
      setConfirmDeleteId(null);
      onRefresh?.();
    } catch {
      toast.error("Gagal menghapus akun sosial media");
    }
  };

  const totalAccountsCount = (data?.social_accounts || []).length;

  return (
    <div className="space-y-6">
      {/* Multi-Platform Account Cards */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-ink">Akun Sosial Media</h2>
          <p className="text-xs text-sub mt-0.5">
            Cukup tempelkan tautan profil Instagram, TikTok, YouTube, LinkedIn, atau Facebook Page — platform terdeteksi otomatis dan diperbarui setiap hari
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AppSelect
            value={platformFilter}
            onValueChange={setPlatformFilter}
            className="w-44 h-9 text-xs"
            options={[{ value: "all", label: "Semua Platform" }, ...SOCIAL_PLATFORM_OPTIONS]}
          />
          {totalAccountsCount > 0 && (
            <button
              type="button"
              onClick={handleSyncAll}
              disabled={syncingAll}
              className="btn-ghost h-9 px-3.5 rounded-full border border-border text-xs font-semibold text-ink inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RefreshCw size={13} className={syncingAll ? "animate-spin" : ""} />
              {syncingAll ? "Menyinkronkan..." : "Sync Semua"}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddAccount(true)}
            className="btn-accent h-9 px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus size={14} />
            Tambah Akun
          </button>
        </div>
      </div>

      {accounts.length === 0 ? (
        <div className="card rounded-2xl border border-border bg-surface p-8 text-center">
          <div className="mx-auto max-w-md space-y-2">
            <h3 className="text-sm font-bold text-ink">
              {totalAccountsCount === 0
                ? "Belum ada akun sosial media yang dipantau"
                : "Tidak ada akun pada filter platform ini"}
            </h3>
            <p className="text-xs text-sub leading-relaxed">
              {totalAccountsCount === 0
                ? "Tempelkan tautan profil Instagram, TikTok, YouTube, LinkedIn, atau Facebook Page tanpa perlu login. Platform dan data publik ditarik otomatis, lalu metrik privat (Reach, Saves, Klik Link) dapat dilengkapi kapan saja lewat upload CSV atau screenshot Insights."
                : "Ubah filter platform di atas atau tambahkan akun baru untuk platform yang dipilih."}
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setShowAddAccount(true)}
                className="btn-accent h-9 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Plus size={14} />
                Tambah Akun via Tautan
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {accounts.map((acc) => {
            const meta = SOCIAL_PLATFORM_META[acc.platform] || {
              label: acc.platform,
              color: "#FF5364",
              followerLabel: "Followers",
            };
            const isSyncing = syncingAccountId === acc.id;
            const safeProfileHref = getSafeExternalHref(acc.profile_url);
            const growthNum = Number(acc.follower_growth_pct || 0);
            const growthCls =
              growthNum > 0
                ? "text-emerald-600 dark:text-emerald-400"
                : growthNum < 0
                ? "text-rose-600 dark:text-rose-400"
                : "text-sub";
            const hasPrivateMetrics =
              acc.reach !== null && acc.reach !== undefined ||
              acc.saves !== null && acc.saves !== undefined ||
              acc.website_clicks !== null && acc.website_clicks !== undefined;
            const privateSourceLabel =
              acc.private_metrics_source === "csv"
                ? "Insight CSV"
                : acc.private_metrics_source === "screenshot"
                ? "Insight Screenshot"
                : acc.private_metrics_source === "manual"
                ? "Insight Manual"
                : null;
            const firstSource = Array.isArray(acc.data_sources) && acc.data_sources.length > 0
              ? acc.data_sources.find((s) => getSafeExternalHref(s?.uri))
              : null;

            return (
              <div
                key={acc.id}
                className="card rounded-2xl border border-border bg-surface p-4 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: meta.color }}
                        />
                        {safeProfileHref ? (
                          <a
                            href={safeProfileHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sm font-bold text-ink hover:text-brand truncate inline-flex items-center gap-1"
                            title={`Buka profil ${acc.handle}`}
                          >
                            <span className="truncate">{acc.handle}</span>
                            <ExternalLink size={11} className="shrink-0 opacity-60" />
                          </a>
                        ) : (
                          <span className="text-sm font-bold text-ink truncate">{acc.handle}</span>
                        )}
                      </div>
                      <div className="text-[11px] text-sub mt-0.5 truncate">
                        {[
                          meta.label,
                          acc.brand,
                          acc.name &&
                          acc.name.toLowerCase() !== String(acc.handle || "").replace(/^@/, "").toLowerCase() &&
                          acc.name.toLowerCase() !== String(acc.brand || "").toLowerCase()
                            ? acc.name
                            : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    </div>
                    <span className={`text-xs font-bold tabular-nums shrink-0 ${growthCls}`}>
                      {growthNum > 0 ? `+${growthNum}%` : `${growthNum}%`}
                    </span>
                  </div>

                  <div className="mt-3.5 flex items-baseline justify-between gap-2 tabular-nums">
                    <div>
                      <div className="text-2xl font-extrabold text-ink leading-none">
                        {formatNullableCompactNumber(acc.followers)}
                      </div>
                      <div className="text-[11px] text-sub mt-1">
                        {meta.followerLabel || "Followers"}
                        {acc.posts_count !== null && acc.posts_count !== undefined
                          ? ` · ${formatCompactNumber(acc.posts_count)} konten`
                          : ""}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-base font-extrabold text-brand leading-none">
                        {formatNullablePercent(acc.engagement_rate)}
                      </div>
                      <div className="text-[11px] text-sub mt-1">Eng. Rate</div>
                    </div>
                  </div>

                  <div className="mt-3.5 pt-3 border-t border-border/70 grid grid-cols-3 gap-2 text-[11px] tabular-nums">
                    <div>
                      <div className="text-sub">Reach</div>
                      <div className="font-bold text-ink mt-0.5">
                        {formatNullableCompactNumber(acc.reach)}
                      </div>
                    </div>
                    <div>
                      <div className="text-sub">Saves</div>
                      <div className="font-bold text-ink mt-0.5">
                        {formatNullableCompactNumber(acc.saves)}
                      </div>
                    </div>
                    <div>
                      <div className="text-sub">Klik Link</div>
                      <div className="font-bold text-ink mt-0.5">
                        {formatNullableCompactNumber(acc.website_clicks)}
                      </div>
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] text-sub">
                    <span className="truncate">
                      {formatRelativeSyncId(acc.last_synced_at)}
                      {acc.auto_sync_daily !== false ? " · Auto-sync harian" : ""}
                    </span>
                    {privateSourceLabel ? (
                      <span className="text-ink/80 font-medium">{privateSourceLabel}</span>
                    ) : !hasPrivateMetrics ? (
                      <span>Insight privat belum diunggah</span>
                    ) : null}
                  </div>

                  {(acc.sync_status === "partial" || acc.sync_status === "error") && acc.sync_note && (
                    <p className="mt-1.5 text-[11px] text-amber-600 dark:text-amber-400 line-clamp-2 leading-snug">
                      {acc.sync_note}
                    </p>
                  )}

                  {firstSource && (
                    <div className="mt-1.5 text-[11px] text-sub truncate">
                      Sumber:{" "}
                      <a
                        href={getSafeExternalHref(firstSource.uri)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-brand underline decoration-border underline-offset-2"
                      >
                        {firstSource.title}
                      </a>
                    </div>
                  )}
                </div>

                {/* Card Footer Actions */}
                <div className="mt-3.5 pt-2.5 border-t border-border/70 flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSyncAccount(acc)}
                      disabled={isSyncing || syncingAll}
                      className="btn-ghost h-7 px-2.5 rounded-lg border border-border/80 text-[11px] font-semibold text-ink inline-flex items-center gap-1 disabled:opacity-50"
                      title="Perbarui data publik sekarang"
                    >
                      <RefreshCw size={11} className={isSyncing ? "animate-spin" : ""} />
                      {isSyncing ? "Sync..." : "Sync"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setInsightAccount(acc)}
                      className="btn-ghost h-7 px-2.5 rounded-lg border border-border/80 text-[11px] font-semibold text-ink inline-flex items-center gap-1"
                      title="Unggah CSV atau screenshot Insights untuk melengkapi Reach, Saves & Klik Link"
                    >
                      <Upload size={11} />
                      Lengkapi Insight
                    </button>
                  </div>

                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => setEditingAccount(acc)}
                      className="btn-ghost h-7 w-7 rounded-lg inline-flex items-center justify-center text-sub hover:text-ink"
                      title="Edit akun"
                    >
                      <Pencil size={12} />
                    </button>
                    {confirmDeleteId === acc.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteAccount(acc.id)}
                          className="h-7 px-2 rounded-lg bg-rose-600 text-white text-[11px] font-bold"
                        >
                          Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="btn-ghost h-7 px-1.5 rounded-lg text-[11px] text-sub"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(acc.id)}
                        className="btn-ghost h-7 w-7 rounded-lg inline-flex items-center justify-center text-sub hover:text-rose-600"
                        title="Hapus akun"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Format Breakdown, Content Pillar & Best Time to Post Heatmap */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Content Pillar + Format */}
        <div className="xl:col-span-5 card rounded-2xl border border-border bg-surface p-5 space-y-5">
          <div>
            <h3 className="text-sm font-bold text-ink">Performa per Pilar Konten</h3>
            <p className="text-xs text-sub mt-0.5">Bandingkan rata-rata Engagement Rate & Reach tiap pilar</p>
            <div className="mt-3 space-y-2.5">
              {pillarStats.map((p) => (
                <div key={p.pillar} className="space-y-1">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="font-semibold text-ink">{p.pillar}</span>
                    <span className="text-sub">
                      <strong className="text-ink">{p.avg_er}% ER</strong> · Avg Reach {formatCompactNumber(p.avg_reach)} ({p.posts} post)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-surface2 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-brand"
                      style={{ width: `${Math.min(100, (p.avg_er / 10) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-border/70 pt-4">
            <h3 className="text-sm font-bold text-ink mb-2.5">Perbandingan Format (Reels vs Carousel vs Post)</h3>
            <div className="grid grid-cols-2 gap-2.5">
              {formatStats.map((f) => (
                <div key={f.format} className="rounded-xl bg-surface2/60 px-3 py-2.5 tabular-nums">
                  <div className="text-xs font-bold text-ink capitalize">{f.format}</div>
                  <div className="text-lg font-extrabold text-brand mt-0.5">{f.avg_er}%</div>
                  <div className="text-[11px] text-sub">
                    Avg Reach {formatCompactNumber(f.avg_reach)} · {f.posts} post
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Best Time to Post Heatmap */}
        <div className="xl:col-span-7 card rounded-2xl border border-border bg-surface p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Clock size={16} className="text-brand" />
              <div>
                <h3 className="text-sm font-bold text-ink">Best Time to Post Heatmap (WIB)</h3>
                <p className="text-xs text-sub">Skor interaksi audiens tertinggi (puncak: Selasa–Kamis 17:00–19:30 WIB)</p>
              </div>
            </div>
            <span className="text-[11px] font-semibold text-sub hidden sm:inline">Semakin pekat = ER lebih tinggi</span>
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[420px]">
              <div className="grid grid-cols-7 gap-1.5 mb-1.5 text-[11px] font-semibold text-sub text-center">
                <div className="text-left">Hari</div>
                {heatmap.slots.map((slot) => (
                  <div key={slot} className="tabular-nums">{slot}</div>
                ))}
              </div>
              <div className="space-y-1.5">
                {heatmap.days.map((day, dIdx) => (
                  <div key={day} className="grid grid-cols-7 gap-1.5 items-center">
                    <div className="text-xs font-bold text-ink">{day}</div>
                    {(heatmap.matrix[dIdx] || []).map((score, sIdx) => {
                      const alpha = Math.max(0.1, Math.min(0.95, (score - 20) / 80));
                      const isPeak = score >= 88;
                      return (
                        <div
                          key={`${day}_${sIdx}`}
                          title={`${day} ${heatmap.slots[sIdx]} WIB — Skor Interaksi ${score}/100`}
                          className={`h-8 rounded-lg flex items-center justify-center text-[11px] font-bold tabular-nums transition-transform hover:scale-[1.03] ${
                            isPeak ? "text-white" : "text-ink"
                          }`}
                          style={{
                            backgroundColor: `rgba(255, 83, 100, ${alpha.toFixed(2)})`,
                          }}
                        >
                          {score}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Top & Bottom Performing Posts */}
      <div className="card rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-bold text-ink">Top & Bottom Performing Posts</h3>
            <p className="text-xs text-sub mt-0.5">Analisis konten dengan Reach, Saves, Shares, dan ER tertinggi</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <AppSelect
              value={pillarFilter}
              onValueChange={setPillarFilter}
              className="w-40 h-9 text-xs"
              options={[{ value: "all", label: "Semua Pilar" }, ...PILLAR_OPTIONS]}
            />
            <button
              type="button"
              onClick={() => setShowAddPost(true)}
              className="btn-accent h-9 px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus size={14} />
              Catat Performa Post
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-wide text-sub">
                <th className="py-2.5 pr-4">Konten & Insight</th>
                <th className="py-2.5 px-3">Platform / Format</th>
                <th className="py-2.5 px-3 text-right">Reach</th>
                <th className="py-2.5 px-3 text-right">Interaksi (Like/Save/Share)</th>
                <th className="py-2.5 px-3 text-right">ER %</th>
                <th className="py-2.5 pl-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {posts.map((p) => {
                const plat = SOCIAL_PLATFORM_META[p.platform] || { label: p.platform, color: "#FF5364" };
                return (
                  <tr key={p.id} className="hover:bg-surface2/50 transition-colors">
                    <td className="py-3 pr-4 max-w-[320px]">
                      <div className="font-bold text-ink text-sm leading-snug">{p.title}</div>
                      {p.insight && <div className="text-sub mt-0.5 line-clamp-2">{p.insight}</div>}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5 font-semibold text-ink">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: plat.color }} />
                        {plat.label} · <span className="capitalize">{p.format}</span>
                      </div>
                      <div className="text-[11px] text-sub">
                        {p.pillar} · {formatDateId(p.published_at)}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-ink tabular-nums whitespace-nowrap">
                      {formatCompactNumber(p.reach)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap text-sub">
                      <span className="inline-flex items-center gap-1 mr-2 text-ink font-semibold">
                        <Heart size={11} className="text-rose-500" />
                        {formatCompactNumber(p.likes)}
                      </span>
                      <span className="inline-flex items-center gap-1 mr-2">
                        <Bookmark size={11} />
                        {formatCompactNumber(p.saves)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Share2 size={11} />
                        {formatCompactNumber(p.shares)}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                      <span className={`font-extrabold ${p.er_pct >= 5 ? "text-emerald-600 dark:text-emerald-400" : p.er_pct < 3.2 ? "text-rose-600 dark:text-rose-400" : "text-ink"}`}>
                        {p.er_pct}%
                      </span>
                    </td>
                    <td className="py-3 pl-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleDeletePost(p.id)}
                        className="btn-ghost h-7 w-7 rounded-full inline-flex items-center justify-center text-sub hover:text-rose-600"
                        title="Hapus"
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Competitor Benchmarking */}
      <div className="card rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <Users size={16} className="text-brand" />
            <div>
              <h3 className="text-base font-bold text-ink">Competitor Benchmarking</h3>
              <p className="text-xs text-sub">Pantau pertumbuhan followers, frekuensi posting, dan format andalan kompetitor</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowAddComp(true)}
            className="btn-ghost h-9 px-3.5 rounded-full border border-border text-xs font-semibold text-ink inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus size={14} />
            Tambah Kompetitor
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-wide text-sub">
                <th className="py-2.5 pr-4">Kompetitor</th>
                <th className="py-2.5 px-3">Platform</th>
                <th className="py-2.5 px-3 text-right">Followers & Growth</th>
                <th className="py-2.5 px-3 text-right">Freq / Minggu</th>
                <th className="py-2.5 px-3 text-right">Est. ER</th>
                <th className="py-2.5 px-3">Format Andalan & Catatan</th>
                <th className="py-2.5 pl-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {competitors.map((c) => (
                <tr key={c.id} className="hover:bg-surface2/50 transition-colors">
                  <td className="py-3 pr-4 whitespace-nowrap">
                    <div className="font-bold text-ink text-sm">{c.name}</div>
                    <div className="text-sub">{c.handle}</div>
                  </td>
                  <td className="py-3 px-3 capitalize font-semibold text-ink whitespace-nowrap">
                    {SOCIAL_PLATFORM_META[c.platform]?.label || c.platform}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                    <div className="font-bold text-ink">{formatCompactNumber(c.followers)}</div>
                    <div className="text-[11px] text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-0.5">
                      <TrendingUp size={10} />+{c.growth_pct}%
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right font-semibold text-ink tabular-nums whitespace-nowrap">
                    {c.posts_per_week}x / mgg
                  </td>
                  <td className="py-3 px-3 text-right font-bold text-ink tabular-nums whitespace-nowrap">
                    {c.est_er_pct}%
                  </td>
                  <td className="py-3 px-3 max-w-[260px]">
                    <div className="font-semibold text-ink">{c.top_format}</div>
                    <div className="text-sub line-clamp-1">{c.notes}</div>
                  </td>
                  <td className="py-3 pl-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleDeleteComp(c.id)}
                      className="btn-ghost h-7 w-7 rounded-full inline-flex items-center justify-center text-sub hover:text-rose-600"
                    >
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Post Modal */}
      {showAddPost && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-surface p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-ink">Catat Performa Postingan</h3>
              <button type="button" onClick={() => setShowAddPost(false)} className="btn-ghost h-8 px-2.5 rounded-full text-xs text-sub">Tutup</button>
            </div>
            <form onSubmit={handleAddPost} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-sub mb-1">Judul Konten *</label>
                <input
                  value={postForm.title}
                  onChange={(e) => setPostForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Reels: Demo Verifikasi Biometrik"
                  className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Platform</label>
                  <AppSelect
                    value={postForm.platform}
                    onValueChange={(v) => setPostForm((f) => ({ ...f, platform: v }))}
                    className="w-full"
                    options={SOCIAL_PLATFORM_OPTIONS}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Format</label>
                  <AppSelect value={postForm.format} onValueChange={(v) => setPostForm((f) => ({ ...f, format: v }))} className="w-full" options={FORMAT_OPTIONS} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Pilar</label>
                  <AppSelect value={postForm.pillar} onValueChange={(v) => setPostForm((f) => ({ ...f, pillar: v }))} className="w-full" options={PILLAR_OPTIONS} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Reach</label>
                  <input type="number" value={postForm.reach} onChange={(e) => setPostForm((f) => ({ ...f, reach: e.target.value }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Likes</label>
                  <input type="number" value={postForm.likes} onChange={(e) => setPostForm((f) => ({ ...f, likes: e.target.value }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Saves</label>
                  <input type="number" value={postForm.saves} onChange={(e) => setPostForm((f) => ({ ...f, saves: e.target.value }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Comments</label>
                  <input type="number" value={postForm.comments} onChange={(e) => setPostForm((f) => ({ ...f, comments: e.target.value }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Shares</label>
                  <input type="number" value={postForm.shares} onChange={(e) => setPostForm((f) => ({ ...f, shares: e.target.value }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Tanggal Tayang</label>
                  <DatePicker value={postForm.published_at} onChange={(v) => setPostForm((f) => ({ ...f, published_at: v }))} />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-sub mb-1">Insight / Pembelajaran</label>
                <textarea rows={2} value={postForm.insight} onChange={(e) => setPostForm((f) => ({ ...f, insight: e.target.value }))} placeholder="Mengapa konten ini bagus atau kurang perform?" className="w-full rounded-xl border border-border bg-surface2 p-3 text-sm text-ink outline-none focus:border-brand" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAddPost(false)} className="btn-ghost h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0">Batal</button>
                <button type="submit" className="btn-accent h-9 px-4 rounded-full text-xs font-bold whitespace-nowrap shrink-0">Simpan Post</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Competitor Modal */}
      {showAddComp && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-ink">Tambah Kompetitor Benchmark</h3>
              <button type="button" onClick={() => setShowAddComp(false)} className="btn-ghost h-8 px-2.5 rounded-full text-xs text-sub">Tutup</button>
            </div>
            <form onSubmit={handleAddComp} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Nama Brand *</label>
                  <input value={compForm.name} onChange={(e) => setCompForm((f) => ({ ...f, name: e.target.value }))} placeholder="Nama kompetitor" className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Handle</label>
                  <input value={compForm.handle} onChange={(e) => setCompForm((f) => ({ ...f, handle: e.target.value }))} placeholder="@kompetitor" className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Platform</label>
                  <AppSelect
                    value={compForm.platform}
                    onValueChange={(v) => setCompForm((f) => ({ ...f, platform: v }))}
                    className="w-full"
                    options={SOCIAL_PLATFORM_OPTIONS}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Followers</label>
                  <input type="number" value={compForm.followers} onChange={(e) => setCompForm((f) => ({ ...f, followers: e.target.value }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Growth %</label>
                  <input type="number" step="0.1" value={compForm.growth_pct} onChange={(e) => setCompForm((f) => ({ ...f, growth_pct: e.target.value }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Post / Mgg</label>
                  <input type="number" step="0.5" value={compForm.posts_per_week} onChange={(e) => setCompForm((f) => ({ ...f, posts_per_week: e.target.value }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Est. ER %</label>
                  <input type="number" step="0.1" value={compForm.est_er_pct} onChange={(e) => setCompForm((f) => ({ ...f, est_er_pct: e.target.value }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-sub mb-1">Format Andalan & Catatan</label>
                <input value={compForm.notes} onChange={(e) => setCompForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Strategi konten kompetitor..." className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAddComp(false)} className="btn-ghost h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0">Batal</button>
                <button type="submit" className="btn-accent h-9 px-4 rounded-full text-xs font-bold whitespace-nowrap shrink-0">Simpan</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick-Add Social Account Modal (Handle-Only Auto-Fetch) */}
      {showAddAccount && (
        <AddSocialAccountModal
          brands={data?.brands || []}
          onClose={() => setShowAddAccount(false)}
          onSaved={() => onRefresh?.()}
        />
      )}

      {/* Upload CSV / Screenshot Insight Modal */}
      {insightAccount && (
        <InsightImportModal
          account={insightAccount}
          onClose={() => setInsightAccount(null)}
          onApplied={() => onRefresh?.()}
        />
      )}

      {/* Edit Social Account Modal */}
      {editingAccount && (
        <EditSocialAccountModal
          account={editingAccount}
          brands={data?.brands || []}
          onClose={() => setEditingAccount(null)}
          onSaved={() => onRefresh?.()}
        />
      )}
    </div>
  );
}
