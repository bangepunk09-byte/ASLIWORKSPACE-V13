import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Copy,
  KeyRound,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Unlink,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../../lib/api";
import { AppSelect } from "../../components/ui/select";
import {
  BRAND_COLOR_SWATCHES,
  fmtInt,
  fmtJakartaTimestamp,
} from "./socialAnalyticsUtils";

export default function SocialBrandManagerModal({
  open,
  brands = [],
  metaOAuthConfigured = false,
  metaRedirectUri = "",
  onClose,
  onChanged,
}) {
  const [tab, setTab] = useState("brands"); // "brands" | "meta" | "dataset"
  const [editingId, setEditingId] = useState(null);
  const [savingBrand, setSavingBrand] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [brandForm, setBrandForm] = useState({
    name: "",
    handle: "",
    color: BRAND_COLOR_SWATCHES[0],
    baseline_followers: "",
  });

  // Meta OAuth + Direct Token discovery state
  const [oauthConnecting, setOauthConnecting] = useState(false);
  const [directToken, setDirectToken] = useState("");
  const [inspectingToken, setInspectingToken] = useState(false);
  const [discoveryId, setDiscoveryId] = useState("");
  const [discoveredAccounts, setDiscoveredAccounts] = useState([]);
  const [targetBrandByIgId, setTargetBrandByIgId] = useState({});
  const [bindingIgId, setBindingIgId] = useState(null);
  const [resettingDataset, setResettingDataset] = useState(false);

  const popupRef = useRef(null);
  const pollTimerRef = useRef(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) return undefined;
    const handleMessage = async (event) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      if (event.data?.type === "META_OAUTH_SUCCESS" && event.data?.discovery_id) {
        stopPolling();
        popupRef.current = null;
        setOauthConnecting(false);
        const dId = String(event.data.discovery_id);
        try {
          const res = await api.get(`/marketing/meta/discoveries/${encodeURIComponent(dId)}`);
          const list = Array.isArray(res.data?.accounts) ? res.data.accounts : [];
          setDiscoveryId(dId);
          setDiscoveredAccounts(list);
          // Auto-match discovered IG handles to existing workspace brands
          const autoMap = {};
          for (const acc of list) {
            const match = brands.find(
              (b) =>
                b.handle &&
                acc.username &&
                b.handle.toLowerCase() === acc.username.toLowerCase()
            );
            autoMap[acc.ig_account_id] = match ? match.id : "__new__";
          }
          setTargetBrandByIgId(autoMap);
          toast.success(`${list.length} akun Instagram Business ditemukan dari Meta`);
        } catch (err) {
          toast.error(err?.response?.data?.error || "Gagal membaca daftar akun Meta");
        }
      } else if (event.data?.type === "META_OAUTH_ERROR") {
        stopPolling();
        popupRef.current = null;
        setOauthConnecting(false);
        toast.error(event.data.error || "Autentikasi Meta gagal");
      }
    };
    window.addEventListener("message", handleMessage);
    return () => {
      window.removeEventListener("message", handleMessage);
      stopPolling();
    };
  }, [open, brands]);

  if (!open) return null;

  const resetForm = () => {
    setEditingId(null);
    setBrandForm({
      name: "",
      handle: "",
      color: BRAND_COLOR_SWATCHES[brands.length % BRAND_COLOR_SWATCHES.length],
      baseline_followers: "",
    });
  };

  const startEditBrand = (b) => {
    setEditingId(b.id);
    setBrandForm({
      name: b.name || "",
      handle: b.handle || "",
      color: b.color || BRAND_COLOR_SWATCHES[0],
      baseline_followers: b.baseline_followers ?? "",
    });
  };

  const handleSaveBrand = async (e) => {
    e.preventDefault();
    if (!brandForm.name.trim()) {
      toast.error("Nama brand wajib diisi");
      return;
    }
    setSavingBrand(true);
    try {
      const payload = {
        name: brandForm.name.trim(),
        handle: brandForm.handle.trim(),
        color: brandForm.color,
        baseline_followers:
          brandForm.baseline_followers === "" ? null : Number(brandForm.baseline_followers),
      };
      if (editingId) {
        await api.patch(`/marketing/brands/${editingId}`, payload);
        toast.success("Brand diperbarui");
      } else {
        await api.post("/marketing/brands", payload);
        toast.success("Brand baru ditambahkan ke workspace");
      }
      resetForm();
      onChanged?.();
    } catch (err) {
      toast.error(err?.response?.data?.error || "Gagal menyimpan brand");
    } finally {
      setSavingBrand(false);
    }
  };

  const handleDeleteBrand = async (brand) => {
    setDeletingId(brand.id);
    try {
      await api.delete(`/marketing/brands/${brand.id}`);
      toast.success(`Brand "${brand.name}" dihapus`);
      if (editingId === brand.id) resetForm();
      onChanged?.();
    } catch (err) {
      toast.error(err?.response?.data?.error || "Gagal menghapus brand");
    } finally {
      setDeletingId(null);
    }
  };

  const handleDisconnectMeta = async (brand) => {
    try {
      await api.patch(`/marketing/brands/${brand.id}`, { disconnect_meta: true });
      toast.success(`Koneksi Meta untuk ${brand.name} diputus`);
      onChanged?.();
    } catch (err) {
      toast.error(err?.response?.data?.error || "Gagal memutus koneksi Meta");
    }
  };

  const handleStartMetaOAuth = async () => {
    setOauthConnecting(true);
    try {
      const res = await api.get("/marketing/meta/oauth-url");
      const url = res.data?.url;
      if (!url) throw new Error("URL otorisasi Meta tidak tersedia");
      const popup = window.open(url, "meta_ig_oauth_popup", "width=620,height=720");
      if (!popup) {
        setOauthConnecting(false);
        toast.error("Popup diblokir browser. Izinkan popup untuk menghubungkan Meta.");
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(() => {
        if (popup.closed) {
          stopPolling();
          popupRef.current = null;
          setOauthConnecting(false);
        }
      }, 500);
    } catch (err) {
      setOauthConnecting(false);
      toast.error(
        err?.response?.data?.error ||
          err?.message ||
          "Gagal membuka login Meta OAuth"
      );
    }
  };

  const handleInspectDirectToken = async (e) => {
    e.preventDefault();
    if (!directToken.trim()) {
      toast.error("Tempelkan Access Token Meta terlebih dahulu");
      return;
    }
    setInspectingToken(true);
    try {
      const res = await api.post("/marketing/meta/inspect-token", {
        access_token: directToken.trim(),
      });
      const list = Array.isArray(res.data?.accounts) ? res.data.accounts : [];
      setDiscoveryId(res.data?.discovery_id || "");
      setDiscoveredAccounts(list);
      const autoMap = {};
      for (const acc of list) {
        const match = brands.find(
          (b) =>
            b.handle &&
            acc.username &&
            b.handle.toLowerCase() === acc.username.toLowerCase()
        );
        autoMap[acc.ig_account_id] = match ? match.id : "__new__";
      }
      setTargetBrandByIgId(autoMap);
      setDirectToken("");
      toast.success(`${list.length} akun Instagram Business ditemukan`);
    } catch (err) {
      toast.error(err?.response?.data?.error || "Token Meta gagal diverifikasi");
    } finally {
      setInspectingToken(false);
    }
  };

  const handleConnectDiscovered = async (acc) => {
    const choice = targetBrandByIgId[acc.ig_account_id] || "__new__";
    setBindingIgId(acc.ig_account_id);
    try {
      const payload = {
        discovery_id: discoveryId,
        ig_account_id: acc.ig_account_id,
        ...(choice === "__new__"
          ? {
              new_brand_name: acc.name || acc.username,
              new_brand_color:
                BRAND_COLOR_SWATCHES[brands.length % BRAND_COLOR_SWATCHES.length],
            }
          : { brand_id: choice }),
      };
      const res = await api.post("/marketing/meta/connect-discovered", payload);
      const syncRes = res.data?.sync_result;
      const detail =
        syncRes && syncRes.mode === "meta_api"
          ? ` (${syncRes.inserted} baru, ${syncRes.updated} diperbarui)`
          : "";
      toast.success(`@${acc.username} terhubung ke Meta Graph API${detail}`);
      onChanged?.();
    } catch (err) {
      toast.error(err?.response?.data?.error || "Gagal menghubungkan akun Instagram");
    } finally {
      setBindingIgId(null);
    }
  };

  const handleDatasetReset = async (mode) => {
    setResettingDataset(true);
    try {
      await api.post("/marketing/dataset/reset", { mode });
      toast.success(
        mode === "clear_seeded"
          ? "Data bawaan 2026 berhasil dibersihkan"
          : "Data historis 2026 berhasil dimuat ulang"
      );
      onChanged?.();
    } catch (err) {
      toast.error(err?.response?.data?.error || "Gagal memperbarui dataset");
    } finally {
      setResettingDataset(false);
    }
  };

  const displayRedirectUri =
    metaRedirectUri || `${window.location.origin}/auth/meta/callback`;

  const modalNode = (
    <div
      className="fixed inset-0 z-[130] !m-0 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4 shrink-0">
          <div>
            <h3 className="text-base font-extrabold text-ink">
              Kelola Brand & Koneksi Meta Graph API
            </h3>
            <p className="text-xs text-sub mt-0.5">
              Daftar brand dan token koneksi terisolasi khusus untuk workspace ini.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-ghost h-8 w-8 rounded-full inline-flex items-center justify-center text-sub hover:text-ink cursor-pointer"
            aria-label="Tutup"
          >
            <X size={16} />
          </button>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="flex items-center gap-1 border-b border-border px-5 py-2.5 bg-surface2/40 shrink-0 overflow-x-auto">
          {[
            { id: "brands", label: `Daftar Brand (${brands.length})` },
            { id: "meta", label: "Koneksi Live Meta API" },
            { id: "dataset", label: "Data Awal 2026" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`h-8 px-3.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === t.id
                  ? "bg-surface text-ink shadow-xs border border-border"
                  : "text-sub hover:text-ink"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div key={tab} className="flex-1 overflow-y-auto p-5 space-y-5 animate-tab-in">
          {tab === "brands" && (
            <>
              {/* Add / Edit Form */}
              <form
                onSubmit={handleSaveBrand}
                className="rounded-xl border border-border bg-surface2/40 p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-ink">
                    {editingId ? "Edit Brand" : "Tambah Brand Baru"}
                  </span>
                  {editingId && (
                    <button
                      type="button"
                      onClick={resetForm}
                      className="text-xs font-semibold text-sub hover:text-ink cursor-pointer"
                    >
                      Batal edit
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-sub mb-1">
                      Nama Brand *
                    </label>
                    <input
                      type="text"
                      value={brandForm.name}
                      onChange={(e) =>
                        setBrandForm((f) => ({ ...f, name: e.target.value }))
                      }
                      placeholder="Contoh: ASLI RI"
                      className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-sm text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-sub mb-1">
                      Username Instagram
                    </label>
                    <input
                      type="text"
                      value={brandForm.handle}
                      onChange={(e) =>
                        setBrandForm((f) => ({ ...f, handle: e.target.value }))
                      }
                      placeholder="asliriid"
                      className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-sm text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-sub mb-1">
                      Baseline Followers
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={brandForm.baseline_followers}
                      onChange={(e) =>
                        setBrandForm((f) => ({
                          ...f,
                          baseline_followers: e.target.value,
                        }))
                      }
                      placeholder="Opsional"
                      className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-sm text-ink tabular-nums"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-sub mr-1">
                      Warna Grafik:
                    </span>
                    {BRAND_COLOR_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setBrandForm((f) => ({ ...f, color: hex }))}
                        className={`h-5 w-5 rounded-full transition-transform cursor-pointer ${
                          brandForm.color === hex
                            ? "ring-2 ring-offset-2 ring-offset-surface ring-ink scale-110"
                            : "hover:scale-105"
                        }`}
                        style={{ backgroundColor: hex }}
                        aria-label={`Pilih warna ${hex}`}
                      />
                    ))}
                  </div>
                  <button
                    type="submit"
                    disabled={savingBrand}
                    className="btn-accent h-9 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    {editingId ? <Check size={14} /> : <Plus size={14} />}
                    {savingBrand
                      ? "Menyimpan..."
                      : editingId
                      ? "Simpan Perubahan"
                      : "Tambah Brand"}
                  </button>
                </div>
              </form>

              {/* Brand List */}
              <div className="divide-y divide-border rounded-xl border border-border bg-surface overflow-hidden">
                {brands.length === 0 ? (
                  <div className="p-6 text-center text-xs text-sub">
                    Belum ada brand di workspace ini. Tambahkan brand baru di atas.
                  </div>
                ) : (
                  brands.map((b) => (
                    <div
                      key={b.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-surface2/40 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-3 w-3 rounded-full shrink-0"
                            style={{ backgroundColor: b.color }}
                          />
                          <span className="text-sm font-bold text-ink truncate">
                            {b.name}
                          </span>
                          {b.handle && (
                            <span className="text-xs text-sub truncate">
                              @{b.handle}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-sub tabular-nums">
                          <span>
                            {b.has_meta_token
                              ? `Meta Graph API aktif${b.meta_page_name ? ` (${b.meta_page_name})` : ""}`
                              : "Mode Publik / Impor"}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            Followers: {fmtInt(b.current_followers)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            Terakhir dicek: {fmtJakartaTimestamp(b.followers_checked_at)}
                          </span>
                        </div>
                        {b.last_sync_error && (
                          <div className="mt-1 text-[11px] text-amber-600 dark:text-amber-400">
                            Catatan sync: {b.last_sync_error}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {b.has_meta_token ? (
                          <button
                            type="button"
                            onClick={() => handleDisconnectMeta(b)}
                            className="btn-ghost h-8 px-2.5 rounded-lg border border-border text-[11px] font-semibold text-sub hover:text-amber-600 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            title="Putuskan token Meta Graph API"
                          >
                            <Unlink size={12} />
                            Putus Meta
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setTab("meta")}
                            className="btn-ghost h-8 px-2.5 rounded-lg border border-border text-[11px] font-semibold text-ink hover:border-brand inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Link2 size={12} />
                            Hubungkan API
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => startEditBrand(b)}
                          className="btn-ghost h-8 w-8 rounded-lg border border-border inline-flex items-center justify-center text-sub hover:text-ink cursor-pointer"
                          title="Edit brand"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === b.id}
                          onClick={() => handleDeleteBrand(b)}
                          className="btn-ghost h-8 w-8 rounded-lg border border-border inline-flex items-center justify-center text-sub hover:text-rose-600 cursor-pointer"
                          title="Hapus brand"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {tab === "meta" && (
            <div className="space-y-5">
              {/* Method 1: Meta OAuth 2.0 Popup */}
              <div className="rounded-xl border border-border bg-surface2/35 p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-ink">
                      Opsi 1 — Hubungkan via Login Meta (OAuth)
                    </div>
                    <p className="text-xs text-sub mt-0.5 max-w-xl">
                      Menarik daftar akun Instagram Business/Creator yang terhubung ke Facebook Page secara otomatis untuk sinkronisasi live followers, postingan, views, reach, shares, saves, dan follows.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={oauthConnecting || !metaOAuthConfigured}
                    onClick={handleStartMetaOAuth}
                    className="btn-accent h-9 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    <Link2 size={14} />
                    {oauthConnecting ? "Menunggu Meta..." : "Hubungkan via Meta"}
                  </button>
                </div>

                {!metaOAuthConfigured && (
                  <div className="rounded-lg border border-border bg-surface p-3 text-xs text-sub space-y-1.5">
                    <div className="font-semibold text-ink">
                      Agar tombol OAuth 1 klik aktif, tambahkan Secrets berikut di Pengaturan AI Studio:
                    </div>
                    <div className="font-mono text-[11px] text-sub">
                      META_APP_ID &amp; META_APP_SECRET (dari Meta for Developers)
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <span className="text-[11px] font-semibold text-ink shrink-0">
                        Redirect URI:
                      </span>
                      <code className="flex-1 truncate rounded bg-surface2 px-2 py-1 text-[11px] text-ink">
                        {displayRedirectUri}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(displayRedirectUri);
                          toast.success("Redirect URI disalin");
                        }}
                        className="btn-ghost h-7 px-2 rounded-lg border border-border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Copy size={11} />
                        Salin
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Method 2: Direct Meta System User / Page Token */}
              <form
                onSubmit={handleInspectDirectToken}
                className="rounded-xl border border-border bg-surface2/35 p-4 space-y-3"
              >
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-bold text-ink">
                    <KeyRound size={14} className="text-brand" />
                    Opsi 2 — Tempel Access Token Meta Langsung (Cepat)
                  </div>
                  <p className="text-xs text-sub mt-0.5">
                    Cocok jika tim sudah memiliki System User Token atau Page Access Token dari Meta Business Manager / Graph API Explorer. Token langsung dienkripsi di server dan tidak pernah dikirim ulang ke browser.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="password"
                    value={directToken}
                    onChange={(e) => setDirectToken(e.target.value)}
                    placeholder="EAAG..."
                    autoComplete="off"
                    className="h-9 flex-1 rounded-xl border border-border bg-surface px-3 text-sm text-ink font-mono"
                  />
                  <button
                    type="submit"
                    disabled={inspectingToken}
                    className="btn-accent h-9 px-4 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <ShieldCheck size={14} />
                    {inspectingToken ? "Memeriksa..." : "Cek & Temukan Akun IG"}
                  </button>
                </div>
              </form>

              {/* Discovered Accounts Binding Table */}
              {discoveredAccounts.length > 0 && (
                <div className="rounded-xl border border-border bg-surface overflow-hidden">
                  <div className="border-b border-border bg-surface2/40 px-4 py-2.5 text-xs font-bold text-ink">
                    Akun Instagram Business Ditemukan ({discoveredAccounts.length}) — Pilih Brand Tujuan
                  </div>
                  <div className="divide-y divide-border">
                    {discoveredAccounts.map((acc) => (
                      <div
                        key={acc.ig_account_id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-ink">
                            @{acc.username || acc.name}
                          </div>
                          <div className="text-[11px] text-sub tabular-nums">
                            {acc.page_name ? `Page: ${acc.page_name} · ` : ""}
                            {fmtInt(acc.followers_count)} followers · {fmtInt(acc.media_count)} post
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <AppSelect
                            value={targetBrandByIgId[acc.ig_account_id] || "__new__"}
                            onValueChange={(val) =>
                              setTargetBrandByIgId((prev) => ({
                                ...prev,
                                [acc.ig_account_id]: val,
                              }))
                            }
                            className="w-48 h-8 text-xs"
                            options={[
                              { value: "__new__", label: "+ Buat sebagai brand baru" },
                              ...brands.map((b) => ({
                                value: b.id,
                                label: `Hubungkan ke ${b.name}`,
                              })),
                            ]}
                          />
                          <button
                            type="button"
                            disabled={bindingIgId === acc.ig_account_id}
                            onClick={() => handleConnectDiscovered(acc)}
                            className="btn-accent h-8 px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <RefreshCw
                              size={12}
                              className={bindingIgId === acc.ig_account_id ? "animate-spin" : ""}
                            />
                            {bindingIgId === acc.ig_account_id ? "Menyambung..." : "Simpan & Sync"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "dataset" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-border bg-surface2/35 p-4 space-y-3">
                <div className="text-sm font-bold text-ink">
                  Kontrol Data Awal Historis 2026
                </div>
                <p className="text-xs text-sub leading-relaxed">
                  Secara bawaan, workspace ini memuat 612 postingan historis Instagram 2026 (1 Jan – 7 Des 2026) untuk 6 brand awal agar grafik, matriks format, dan ranking konten langsung dapat digunakan. Anda bisa membersihkan data bawaan tersebut jika ingin hanya menampilkan data dari sinkronisasi live / impor Anda sendiri, atau memuatnya kembali kapan saja.
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={resettingDataset}
                    onClick={() => handleDatasetReset("seed_2026")}
                    className="btn-ghost h-9 px-4 rounded-full border border-border text-xs font-bold text-ink inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw size={13} />
                    Muat Ulang Data Awal 2026
                  </button>
                  <button
                    type="button"
                    disabled={resettingDataset}
                    onClick={() => handleDatasetReset("clear_seeded")}
                    className="btn-ghost h-9 px-4 rounded-full border border-border text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 size={13} />
                    Bersihkan Postingan Bawaan 2026
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalNode, document.body) : modalNode;
}
