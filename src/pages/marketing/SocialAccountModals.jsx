import { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileSpreadsheet,
  Image as ImageIcon,
  Link2,
  Loader2,
  Search,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../../lib/api";
import { AppSelect } from "../../components/ui/select";
import {
  SOCIAL_PLATFORM_META,
  detectSocialPlatformFromLink,
  formatNullableCompactNumber,
  formatNullablePercent,
  getSafeExternalHref,
} from "./marketingUtils";
import { requestImageCrop } from "../../components/GlobalImageCropper";

export function AddSocialAccountModal({ onClose, onSaved }) {
  const [linkInput, setLinkInput] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lookupResult, setLookupResult] = useState(null);
  const [lookupError, setLookupError] = useState("");
  const [showManualFields, setShowManualFields] = useState(false);

  const [form, setForm] = useState({
    name: "",
    followers: "",
    posts_count: "",
    engagement_rate: "",
    bio: "",
    auto_sync_daily: true,
  });

  const detected = useMemo(() => detectSocialPlatformFromLink(linkInput), [linkInput]);
  const activePlatform = lookupResult?.platform || detected?.platform || null;
  const meta = activePlatform ? SOCIAL_PLATFORM_META[activePlatform] : null;

  const handleLookup = async () => {
    const clean = linkInput.trim();
    if (!clean) {
      toast.error("Tempelkan tautan profil media sosial terlebih dahulu");
      return;
    }
    if (!detected?.platform) {
      setLookupError(
        "Tautan tidak dikenali. Gunakan tautan profil resmi Instagram, TikTok, YouTube, LinkedIn, atau Facebook Page."
      );
      return;
    }
    setLookingUp(true);
    setLookupError("");
    try {
      const res = await api.post("/marketing/social/accounts/lookup", {
        url: clean,
      });
      const r = res.data;
      setLookupResult(r);
      setForm((prev) => ({
        ...prev,
        name: r.name || "",
        followers: r.followers !== null && r.followers !== undefined ? String(r.followers) : "",
        posts_count: r.posts_count !== null && r.posts_count !== undefined ? String(r.posts_count) : "",
        engagement_rate:
          r.engagement_rate !== null && r.engagement_rate !== undefined ? String(r.engagement_rate) : "",
        bio: r.bio || "",
      }));
      if (r.followers === null) {
        setShowManualFields(true);
      }
    } catch (err) {
      const msg = err?.response?.data?.detail || "Gagal mengambil profil publik. Anda tetap bisa mengisi manual.";
      setLookupError(msg);
      setShowManualFields(true);
    } finally {
      setLookingUp(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanLink = linkInput.trim();
    if (!cleanLink) {
      toast.error("Tautan profil media sosial wajib diisi");
      return;
    }
    if (!activePlatform) {
      toast.error("Tempelkan tautan profil resmi Instagram, TikTok, YouTube, LinkedIn, atau Facebook Page");
      return;
    }
    setSaving(true);
    try {
      await api.post("/marketing/social/accounts", {
        url: cleanLink,
        platform: activePlatform,
        brand: lookupResult?.detected_brand || "",
        handle: lookupResult?.handle || cleanLink,
        name: form.name.trim() || lookupResult?.name || detected?.handle || cleanLink,
        profile_url: lookupResult?.profile_url || "",
        bio: form.bio.trim() || lookupResult?.bio || "",
        followers: form.followers === "" ? null : Number(form.followers),
        following: lookupResult?.following ?? null,
        posts_count: form.posts_count === "" ? null : Number(form.posts_count),
        engagement_rate: form.engagement_rate === "" ? null : Number(form.engagement_rate),
        reach: null,
        impressions: null,
        saves: null,
        website_clicks: null,
        auto_sync_daily: form.auto_sync_daily,
        last_synced_at: lookupResult?.fetched_at || new Date().toISOString(),
        sync_status: lookupResult?.sync_status || "ok",
        sync_note: lookupResult?.sync_note || "",
        data_sources: lookupResult?.data_sources || [],
      });
      toast.success(`Akun ${lookupResult?.handle || detected?.handle || ""} berhasil ditambahkan`);
      onSaved?.();
      onClose?.();
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Gagal menyimpan akun sosial media");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-bold text-ink">Tambah Akun Sosial Media</h3>
            <p className="text-xs text-sub mt-0.5">
              Cukup tempelkan tautan profil tanpa login — platform & data publik terdeteksi otomatis.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-ghost h-8 w-8 rounded-full inline-flex items-center justify-center text-sub shrink-0"
            aria-label="Tutup"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-sub mb-1">
              Tautan Profil Media Sosial *
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Link2
                  size={14}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sub"
                />
                <input
                  value={linkInput}
                  onChange={(e) => {
                    setLinkInput(e.target.value);
                    if (lookupResult) setLookupResult(null);
                    if (lookupError) setLookupError("");
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !lookupResult) {
                      e.preventDefault();
                      handleLookup();
                    }
                  }}
                  placeholder="https://instagram.com/namaakun atau tiktok.com/@namaakun"
                  className="h-10 w-full rounded-xl border border-border bg-surface2 pl-9 pr-3 text-sm text-ink outline-none focus:border-brand"
                  autoFocus
                />
              </div>
              <button
                type="button"
                onClick={handleLookup}
                disabled={lookingUp || !linkInput.trim()}
                className="btn-accent h-10 px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {lookingUp ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Mencari...
                  </>
                ) : (
                  <>
                    <Search size={14} />
                    Ambil Data Publik
                  </>
                )}
              </button>
            </div>

            {/* Instant auto-detection feedback */}
            <div className="mt-1.5 text-[11px] flex items-center gap-1.5">
              {detected && meta ? (
                <>
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: meta.color }}
                  />
                  <span className="text-ink font-medium">
                    Terdeteksi otomatis: {meta.label}
                    {detected.handle ? ` · ${detected.handle}` : ""}
                  </span>
                </>
              ) : (
                <span className="text-sub">
                  Mendukung tautan Instagram, TikTok, YouTube, LinkedIn, dan Facebook Page
                </span>
              )}
            </div>
          </div>

          {lookupError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-400 flex items-start gap-2">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{lookupError}</span>
            </div>
          )}

          {lookupResult && meta && (
            <div className="rounded-xl border border-border bg-surface2/50 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span className="text-sm font-bold text-ink truncate">
                      {form.name || lookupResult.name}
                    </span>
                  </div>
                  <div className="text-xs text-sub mt-0.5 truncate">
                    {[lookupResult.handle, meta.label, lookupResult.detected_brand]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </div>
                {getSafeExternalHref(lookupResult.profile_url) && (
                  <a
                    href={getSafeExternalHref(lookupResult.profile_url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold text-brand hover:underline inline-flex items-center gap-1 shrink-0"
                  >
                    Buka Profil
                    <ExternalLink size={12} />
                  </a>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3 pt-2 border-t border-border/70 tabular-nums">
                <div>
                  <div className="text-[11px] text-sub">{meta.followerLabel}</div>
                  <div className="text-lg font-extrabold text-ink">
                    {formatNullableCompactNumber(form.followers === "" ? null : Number(form.followers))}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-sub">Postingan / Video</div>
                  <div className="text-lg font-extrabold text-ink">
                    {formatNullableCompactNumber(form.posts_count === "" ? null : Number(form.posts_count))}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-sub">Eng. Rate Publik</div>
                  <div className="text-lg font-extrabold text-brand">
                    {formatNullablePercent(form.engagement_rate === "" ? null : Number(form.engagement_rate))}
                  </div>
                </div>
              </div>

              {lookupResult.bio && (
                <p className="text-xs text-sub line-clamp-2 leading-relaxed">{lookupResult.bio}</p>
              )}

              <div className="flex items-start gap-2 text-xs text-sub pt-1">
                {lookupResult.sync_status === "ok" ? (
                  <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle size={14} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                )}
                <span>{lookupResult.sync_note}</span>
              </div>

              {Array.isArray(lookupResult.data_sources) && lookupResult.data_sources.length > 0 && (
                <div className="pt-2 border-t border-border/60 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-sub">
                  <span className="font-semibold">Sumber publik:</span>
                  {lookupResult.data_sources.slice(0, 3).map((src, idx) => {
                    const href = getSafeExternalHref(src.uri);
                    if (!href) return null;
                    return (
                      <a
                        key={idx}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-ink hover:text-brand underline decoration-border underline-offset-2 truncate max-w-[180px]"
                      >
                        {src.title}
                      </a>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Optional manual override */}
          <div className="border-t border-border/70 pt-3">
            <button
              type="button"
              onClick={() => setShowManualFields((v) => !v)}
              className="text-xs font-semibold text-sub hover:text-ink inline-flex items-center gap-1"
            >
              {showManualFields ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              Sesuaikan detail profil atau isi angka manual (opsional)
            </button>

            {showManualFields && (
              <div className="mt-3 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Nama Tampilan Akun</label>
                    <input
                      value={form.name}
                      onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                      placeholder="Nama brand / channel"
                      className="h-9 w-full rounded-xl border border-border bg-surface2 px-3 text-xs text-ink outline-none focus:border-brand"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">
                      {meta?.followerLabel || "Followers"}
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={form.followers}
                      onChange={(e) => setForm((f) => ({ ...f, followers: e.target.value }))}
                      placeholder="Kosongkan jika belum diketahui"
                      className="h-9 w-full rounded-xl border border-border bg-surface2 px-3 text-xs text-ink tabular-nums outline-none focus:border-brand"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Jumlah Postingan / Video</label>
                    <input
                      type="number"
                      min="0"
                      value={form.posts_count}
                      onChange={(e) => setForm((f) => ({ ...f, posts_count: e.target.value }))}
                      placeholder="Opsional"
                      className="h-9 w-full rounded-xl border border-border bg-surface2 px-3 text-xs text-ink tabular-nums outline-none focus:border-brand"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Engagement Rate (%)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={form.engagement_rate}
                      onChange={(e) => setForm((f) => ({ ...f, engagement_rate: e.target.value }))}
                      placeholder="Opsional"
                      className="h-9 w-full rounded-xl border border-border bg-surface2 px-3 text-xs text-ink tabular-nums outline-none focus:border-brand"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface2/40 px-3.5 py-2.5 cursor-pointer">
            <div>
              <div className="text-xs font-semibold text-ink">Perbarui data publik otomatis setiap hari</div>
              <div className="text-[11px] text-sub">
                Mencatat snapshot harian untuk menghitung tren pertumbuhan followers.
              </div>
            </div>
            <input
              type="checkbox"
              checked={form.auto_sync_daily}
              onChange={(e) => setForm((f) => ({ ...f, auto_sync_daily: e.target.checked }))}
              className="h-4 w-4 accent-brand rounded shrink-0"
            />
          </label>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/70">
            <span className="text-[11px] text-sub">
              Reach, Saves & Klik Link bisa dilengkapi nanti via upload CSV / screenshot.
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="btn-ghost h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving || !activePlatform}
                className="btn-accent h-9 px-4 rounded-full text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {saving && <Loader2 size={13} className="animate-spin" />}
                Simpan Akun
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export function InsightImportModal({ account, onClose, onApplied }) {
  const fileInputRef = useRef(null);
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fileName, setFileName] = useState("");
  const [extracted, setExtracted] = useState(null);
  const [includePosts, setIncludePosts] = useState(true);
  const [metrics, setMetrics] = useState({
    followers: account?.followers ?? "",
    reach: account?.reach ?? "",
    impressions: account?.impressions ?? "",
    saves: account?.saves ?? "",
    website_clicks: account?.website_clicks ?? "",
    profile_visits: account?.profile_visits ?? "",
    shares: account?.shares ?? "",
    engagement_rate: account?.engagement_rate ?? "",
  });

  const meta = SOCIAL_PLATFORM_META[account?.platform] || SOCIAL_PLATFORM_META.instagram;

  const processFile = async (file) => {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      toast.error("Ukuran file maksimal 8 MB");
      return;
    }
    setFileName(file.name);
    setExtracting(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api.post(`/marketing/social/accounts/${account.id}/extract-insight`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const r = res.data;
      setExtracted(r);
      setMetrics((prev) => ({
        followers: r.followers !== null && r.followers !== undefined ? String(r.followers) : prev.followers,
        reach: r.reach !== null && r.reach !== undefined ? String(r.reach) : prev.reach,
        impressions: r.impressions !== null && r.impressions !== undefined ? String(r.impressions) : prev.impressions,
        saves: r.saves !== null && r.saves !== undefined ? String(r.saves) : prev.saves,
        website_clicks:
          r.website_clicks !== null && r.website_clicks !== undefined ? String(r.website_clicks) : prev.website_clicks,
        profile_visits:
          r.profile_visits !== null && r.profile_visits !== undefined ? String(r.profile_visits) : prev.profile_visits,
        shares: r.shares !== null && r.shares !== undefined ? String(r.shares) : prev.shares,
        engagement_rate:
          r.engagement_rate !== null && r.engagement_rate !== undefined
            ? String(r.engagement_rate)
            : prev.engagement_rate,
      }));
      toast.success("Data Insight berhasil dibaca. Periksa angka sebelum menerapkan.");
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Gagal membaca file Insights");
    } finally {
      setExtracting(false);
    }
  };

  const handleApply = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        followers: metrics.followers === "" ? null : Number(metrics.followers),
        reach: metrics.reach === "" ? null : Number(metrics.reach),
        impressions: metrics.impressions === "" ? null : Number(metrics.impressions),
        saves: metrics.saves === "" ? null : Number(metrics.saves),
        website_clicks: metrics.website_clicks === "" ? null : Number(metrics.website_clicks),
        profile_visits: metrics.profile_visits === "" ? null : Number(metrics.profile_visits),
        shares: metrics.shares === "" ? null : Number(metrics.shares),
        engagement_rate: metrics.engagement_rate === "" ? null : Number(metrics.engagement_rate),
        private_metrics_source: extracted?.source_type || "manual",
      };
      if (includePosts && Array.isArray(extracted?.extracted_posts) && extracted.extracted_posts.length > 0) {
        payload.import_posts = extracted.extracted_posts;
      }
      const res = await api.patch(`/marketing/social/accounts/${account.id}`, payload);
      const importedPosts = res.data?.imported_posts_count || 0;
      toast.success(
        importedPosts > 0
          ? `Metrik privat diperbarui & ${importedPosts} postingan CSV ditambahkan`
          : "Metrik Insight akun berhasil diperbarui"
      );
      onApplied?.();
      onClose?.();
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Gagal menyimpan data Insight");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-bold text-ink">Lengkapi Insight Akun</h3>
            <p className="text-xs text-sub mt-0.5">
              {account.handle} · {meta.label} — Unggah CSV export atau screenshot Insights, lalu tinjau hasilnya.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-ghost h-8 w-8 rounded-full inline-flex items-center justify-center text-sub shrink-0"
            aria-label="Tutup"
          >
            <X size={16} />
          </button>
        </div>

        {/* File upload dropzone */}
        <div
          onClick={() => !extracting && fileInputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={async (e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (!f) return;
            const processed = await requestImageCrop([f]);
            if (processed?.[0]) processFile(processed[0]);
          }}
          className="rounded-xl border border-dashed border-border hover:border-brand bg-surface2/40 p-4 text-center cursor-pointer transition-colors"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv,image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) processFile(f);
              e.target.value = "";
            }}
          />
          {extracting ? (
            <div className="py-3 flex flex-col items-center gap-2">
              <Loader2 size={20} className="text-brand animate-spin" />
              <div className="text-xs font-semibold text-ink">Mengekstrak metrik dari {fileName}...</div>
              <div className="text-[11px] text-sub">Hanya angka yang benar-benar terlihat akan diambil.</div>
            </div>
          ) : (
            <div className="py-2 flex flex-col items-center gap-1.5">
              <div className="flex items-center gap-2 text-brand">
                <FileSpreadsheet size={18} />
                <Upload size={18} />
                <ImageIcon size={18} />
              </div>
              <div className="text-xs font-bold text-ink">
                {fileName ? `File dipilih: ${fileName} (klik untuk ganti)` : "Klik atau tarik file CSV / Screenshot Insights ke sini"}
              </div>
              <div className="text-[11px] text-sub">
                Mendukung CSV (Meta, TikTok, YouTube, LinkedIn) & gambar PNG/JPG/WebP (maks 8 MB)
              </div>
            </div>
          )}
        </div>

        {extracted?.summary_note && (
          <div className="mt-3 rounded-xl border border-border bg-surface2/60 px-3.5 py-2.5 text-xs text-ink flex items-start gap-2">
            <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>{extracted.summary_note}</span>
          </div>
        )}

        <form onSubmit={handleApply} className="mt-4 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-sub mb-1">Reach</label>
              <input
                type="number"
                min="0"
                value={metrics.reach}
                onChange={(e) => setMetrics((m) => ({ ...m, reach: e.target.value }))}
                placeholder="—"
                className="h-9 w-full rounded-xl border border-border bg-surface2 px-3 text-xs text-ink tabular-nums outline-none focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-sub mb-1">Impressions / Views</label>
              <input
                type="number"
                min="0"
                value={metrics.impressions}
                onChange={(e) => setMetrics((m) => ({ ...m, impressions: e.target.value }))}
                placeholder="—"
                className="h-9 w-full rounded-xl border border-border bg-surface2 px-3 text-xs text-ink tabular-nums outline-none focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-sub mb-1">Saves / Bookmarks</label>
              <input
                type="number"
                min="0"
                value={metrics.saves}
                onChange={(e) => setMetrics((m) => ({ ...m, saves: e.target.value }))}
                placeholder="—"
                className="h-9 w-full rounded-xl border border-border bg-surface2 px-3 text-xs text-ink tabular-nums outline-none focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-sub mb-1">Klik Link / Website</label>
              <input
                type="number"
                min="0"
                value={metrics.website_clicks}
                onChange={(e) => setMetrics((m) => ({ ...m, website_clicks: e.target.value }))}
                placeholder="—"
                className="h-9 w-full rounded-xl border border-border bg-surface2 px-3 text-xs text-ink tabular-nums outline-none focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-sub mb-1">Kunjungan Profil</label>
              <input
                type="number"
                min="0"
                value={metrics.profile_visits}
                onChange={(e) => setMetrics((m) => ({ ...m, profile_visits: e.target.value }))}
                placeholder="—"
                className="h-9 w-full rounded-xl border border-border bg-surface2 px-3 text-xs text-ink tabular-nums outline-none focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-sub mb-1">Eng. Rate (%)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                value={metrics.engagement_rate}
                onChange={(e) => setMetrics((m) => ({ ...m, engagement_rate: e.target.value }))}
                placeholder="—"
                className="h-9 w-full rounded-xl border border-border bg-surface2 px-3 text-xs text-ink tabular-nums outline-none focus:border-brand"
              />
            </div>
          </div>

          {Array.isArray(extracted?.extracted_posts) && extracted.extracted_posts.length > 0 && (
            <label className="flex items-center gap-2.5 rounded-xl border border-border bg-surface2/40 px-3 py-2.5 cursor-pointer text-xs text-ink">
              <input
                type="checkbox"
                checked={includePosts}
                onChange={(e) => setIncludePosts(e.target.checked)}
                className="h-4 w-4 accent-brand rounded shrink-0"
              />
              <span>
                Impor juga <strong>{extracted.extracted_posts.length} baris postingan</strong> dari CSV ke tabel Top Performing Posts
              </span>
            </label>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-border/70">
            <button
              type="button"
              onClick={onClose}
              className="btn-ghost h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || extracting}
              className="btn-accent h-9 px-4 rounded-full text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {saving && <Loader2 size={13} className="animate-spin" />}
              Terapkan ke Akun
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function EditSocialAccountModal({ account, brands = [], onClose, onSaved }) {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: account?.name || "",
    handle: account?.handle || "",
    brand: account?.brand || brands[0] || "ASLI RI Korporat",
    followers: account?.followers ?? "",
    posts_count: account?.posts_count ?? "",
    engagement_rate: account?.engagement_rate ?? "",
    auto_sync_daily: account?.auto_sync_daily !== false,
  });

  const meta = SOCIAL_PLATFORM_META[account?.platform] || SOCIAL_PLATFORM_META.instagram;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.handle.trim()) {
      toast.error("Handle akun wajib diisi");
      return;
    }
    setSaving(true);
    try {
      await api.patch(`/marketing/social/accounts/${account.id}`, {
        name: form.name.trim(),
        handle: form.handle.trim(),
        brand: form.brand,
        followers: form.followers === "" ? null : Number(form.followers),
        posts_count: form.posts_count === "" ? null : Number(form.posts_count),
        engagement_rate: form.engagement_rate === "" ? null : Number(form.engagement_rate),
        auto_sync_daily: form.auto_sync_daily,
      });
      toast.success("Data akun berhasil diperbarui");
      onSaved?.();
      onClose?.();
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Gagal memperbarui akun");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-5 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-ink">Edit Akun · {meta.label}</h3>
          <button
            type="button"
            onClick={onClose}
            className="btn-ghost h-8 w-8 rounded-full inline-flex items-center justify-center text-sub"
          >
            <X size={16} />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-sub mb-1">Nama Akun</label>
              <input
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                className="h-9 w-full rounded-xl border border-border bg-surface2 px-3 text-xs text-ink outline-none focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-sub mb-1">Brand</label>
              <AppSelect
                value={form.brand}
                onValueChange={(v) => setForm((f) => ({ ...f, brand: v }))}
                className="w-full"
                options={(brands.length > 0 ? brands : [form.brand]).map((b) => ({ value: b, label: b }))}
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-sub mb-1">Username / Handle</label>
            <input
              value={form.handle}
              onChange={(e) => setForm((f) => ({ ...f, handle: e.target.value }))}
              className="h-9 w-full rounded-xl border border-border bg-surface2 px-3 text-xs text-ink outline-none focus:border-brand"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-sub mb-1">{meta.followerLabel}</label>
              <input
                type="number"
                min="0"
                value={form.followers}
                onChange={(e) => setForm((f) => ({ ...f, followers: e.target.value }))}
                placeholder="—"
                className="h-9 w-full rounded-xl border border-border bg-surface2 px-3 text-xs text-ink tabular-nums outline-none focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-sub mb-1">Postingan</label>
              <input
                type="number"
                min="0"
                value={form.posts_count}
                onChange={(e) => setForm((f) => ({ ...f, posts_count: e.target.value }))}
                placeholder="—"
                className="h-9 w-full rounded-xl border border-border bg-surface2 px-3 text-xs text-ink tabular-nums outline-none focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-sub mb-1">Eng. Rate %</label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                value={form.engagement_rate}
                onChange={(e) => setForm((f) => ({ ...f, engagement_rate: e.target.value }))}
                placeholder="—"
                className="h-9 w-full rounded-xl border border-border bg-surface2 px-3 text-xs text-ink tabular-nums outline-none focus:border-brand"
              />
            </div>
          </div>
          <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface2/40 px-3 py-2.5 cursor-pointer">
            <span className="text-xs font-semibold text-ink">Auto-sync publik harian (24 jam)</span>
            <input
              type="checkbox"
              checked={form.auto_sync_daily}
              onChange={(e) => setForm((f) => ({ ...f, auto_sync_daily: e.target.checked }))}
              className="h-4 w-4 accent-brand rounded shrink-0"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-ghost h-9 px-4 rounded-full text-xs font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-accent h-9 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {saving && <Loader2 size={13} className="animate-spin" />}
              Simpan Perubahan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
