import { useState } from "react";
import {
  AlertTriangle,
  FlaskConical,
  Pause,
  Play,
  Plus,
  Search,
  Trash2,
  Trophy,
  Pencil,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../../lib/api";
import { AppSelect } from "../../components/ui/select";
import { DatePicker } from "../../components/ui/date-picker";
import { IdrCurrencyInput } from "../../components/ui/idr-currency-input";
import {
  AD_CHANNEL_META,
  AD_CHANNEL_OPTIONS,
  AD_STATUS_META,
  AD_STATUS_OPTIONS,
  formatCompactNumber,
  formatIdrCompact,
} from "./marketingUtils";

export default function MarketingPaidAdsTab({ data, onRefresh }) {
  const [channelFilter, setChannelFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [editingAd, setEditingAd] = useState(null);
  const [showAdModal, setShowAdModal] = useState(false);
  const [showAbModal, setShowAbModal] = useState(false);

  const emptyAdForm = {
    name: "",
    channel: "google_ads",
    subchannel: "Search",
    brand: data?.brands?.[0] || "ASLI e-KYC",
    campaign_group: "",
    status: "active",
    budget: "20000000",
    spent: "0",
    impressions: "0",
    clicks: "0",
    conversions: "0",
    revenue_attributed: "0",
    cpl_target: "200000",
    frequency: "1.5",
    hook_rate: "0",
    hold_rate: "0",
    start_date: new Date().toISOString().slice(0, 10),
    end_date: "",
    notes: "",
  };
  const [adForm, setAdForm] = useState(emptyAdForm);
  const [abForm, setAbForm] = useState({
    title: "",
    channel: "meta_ads",
    brand: data?.brands?.[0] || "ASLI e-KYC",
    variant_a_label: "Variant A",
    variant_a_ctr: "2.4",
    variant_a_cpl: "160000",
    variant_a_hook: "42",
    variant_b_label: "Variant B",
    variant_b_ctr: "1.8",
    variant_b_cpl: "210000",
    variant_b_hook: "31",
    conclusion: "",
  });

  const ads = (data?.ads_campaigns || []).filter((c) => {
    if (channelFilter !== "all" && c.channel !== channelFilter) return false;
    if (statusFilter !== "all" && c.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        String(c.name || "").toLowerCase().includes(q) ||
        String(c.subchannel || "").toLowerCase().includes(q) ||
        String(c.brand || "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  const abTests = data?.ab_tests || [];
  const channels = data?.channel_breakdown || [];

  const openCreateModal = () => {
    setEditingAd(null);
    setAdForm(emptyAdForm);
    setShowAdModal(true);
  };

  const openEditModal = (ad) => {
    setEditingAd(ad);
    setAdForm({
      name: ad.name || "",
      channel: ad.channel || "google_ads",
      subchannel: ad.subchannel || "",
      brand: ad.brand || data?.brands?.[0] || "",
      campaign_group: ad.campaign_group || "",
      status: ad.status || "active",
      budget: String(ad.budget || 0),
      spent: String(ad.spent || 0),
      impressions: String(ad.impressions || 0),
      clicks: String(ad.clicks || 0),
      conversions: String(ad.conversions || 0),
      revenue_attributed: String(ad.revenue_attributed || 0),
      cpl_target: String(ad.cpl_target || 200000),
      frequency: String(ad.frequency || 1.5),
      hook_rate: String(ad.hook_rate || 0),
      hold_rate: String(ad.hold_rate || 0),
      start_date: ad.start_date || "",
      end_date: ad.end_date || "",
      notes: ad.notes || "",
    });
    setShowAdModal(true);
  };

  const handleSaveAd = async (e) => {
    e.preventDefault();
    if (!adForm.name.trim()) {
      toast.error("Nama campaign iklan wajib diisi");
      return;
    }
    try {
      const payload = {
        ...adForm,
        budget: Number(adForm.budget || 0),
        spent: Number(adForm.spent || 0),
        impressions: Number(adForm.impressions || 0),
        clicks: Number(adForm.clicks || 0),
        conversions: Number(adForm.conversions || 0),
        revenue_attributed: Number(adForm.revenue_attributed || 0),
        cpl_target: Number(adForm.cpl_target || 0),
        frequency: Number(adForm.frequency || 0),
        hook_rate: Number(adForm.hook_rate || 0),
        hold_rate: Number(adForm.hold_rate || 0),
      };
      if (editingAd) {
        await api.patch(`/marketing/ads/${editingAd.id}`, payload);
        toast.success("Campaign iklan diperbarui");
      } else {
        await api.post("/marketing/ads", payload);
        toast.success("Campaign iklan baru ditambahkan");
      }
      setShowAdModal(false);
      onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Gagal menyimpan campaign");
    }
  };

  const handleToggleStatus = async (ad) => {
    const next = ad.status === "paused" ? "active" : "paused";
    try {
      await api.patch(`/marketing/ads/${ad.id}`, { status: next });
      toast.success(next === "active" ? "Campaign diaktifkan" : "Campaign dijeda");
      onRefresh?.();
    } catch {
      toast.error("Gagal mengubah status campaign");
    }
  };

  const handleDeleteAd = async (id) => {
    try {
      await api.delete(`/marketing/ads/${id}`);
      toast.success("Campaign dihapus");
      onRefresh?.();
    } catch {
      toast.error("Gagal menghapus campaign");
    }
  };

  const handleCreateAb = async (e) => {
    e.preventDefault();
    if (!abForm.title.trim()) {
      toast.error("Judul eksperimen wajib diisi");
      return;
    }
    try {
      await api.post("/marketing/ab-tests", abForm);
      toast.success("Eksperimen A/B kreatif ditambahkan");
      setShowAbModal(false);
      onRefresh?.();
    } catch {
      toast.error("Gagal menambahkan eksperimen A/B");
    }
  };

  const handlePickWinner = async (testId, winner) => {
    try {
      await api.patch(`/marketing/ab-tests/${testId}`, { winner, status: "completed" });
      toast.success(`Variant ${winner} ditetapkan sebagai Winner`);
      onRefresh?.();
    } catch {
      toast.error("Gagal menyimpan winner");
    }
  };

  return (
    <div className="space-y-6">
      {/* Channel Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {channels.map((ch) => {
          const meta = AD_CHANNEL_META[ch.id] || { label: ch.label, dot: "#FF5364" };
          const pacing = ch.budget > 0 ? Math.round((ch.spend / ch.budget) * 100) : 0;
          const active = channelFilter === ch.id;
          return (
            <button
              key={ch.id}
              type="button"
              onClick={() => setChannelFilter(active ? "all" : ch.id)}
              className={`card rounded-2xl border text-left p-4 transition-all cursor-pointer ${
                active ? "border-brand bg-brand/5" : "border-border bg-surface hover:border-brand/40"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-bold text-ink">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: meta.dot }} />
                  {ch.label}
                </span>
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {ch.roas}x ROAS
                </span>
              </div>
              <div className="mt-2 text-xl font-extrabold text-ink tabular-nums">
                {formatIdrCompact(ch.spend)}
              </div>
              <div className="mt-1 text-xs text-sub tabular-nums">
                {ch.leads} leads · CPL {formatIdrCompact(ch.cpl)} · CTR {ch.ctr}%
              </div>
              <div className="mt-2.5 flex items-center gap-2">
                <div className="h-1.5 flex-1 rounded-full bg-surface2 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${pacing >= 90 ? "bg-rose-500" : "bg-brand"}`}
                    style={{ width: `${Math.min(100, pacing)}%` }}
                  />
                </div>
                <span className="text-[11px] font-semibold text-sub tabular-nums">{pacing}%</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Paid Ads Campaign Table */}
      <div className="card rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-bold text-ink">Campaign Iklan Multi-Channel</h2>
            <p className="text-xs text-sub mt-0.5">
              Pantau Google Ads, Meta Ads, TikTok Ads & LinkedIn Ads beserta CPL, ROAS, dan Ad Fatigue
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-sub pointer-events-none" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari campaign..."
                className="h-9 w-44 sm:w-52 rounded-full border border-border bg-surface2 pl-8 pr-3 text-xs text-ink outline-none focus:border-brand"
              />
            </div>
            <AppSelect
              value={channelFilter}
              onValueChange={setChannelFilter}
              className="w-44 h-9 text-xs"
              options={AD_CHANNEL_OPTIONS}
            />
            <AppSelect
              value={statusFilter}
              onValueChange={setStatusFilter}
              className="w-36 h-9 text-xs"
              options={[{ value: "all", label: "Semua Status" }, ...AD_STATUS_OPTIONS]}
            />
            <button
              type="button"
              onClick={openCreateModal}
              className="btn-accent h-9 px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus size={14} />
              Tambah Campaign
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-wide text-sub">
                <th className="py-2.5 pr-4">Campaign & Channel</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Spend / Budget</th>
                <th className="py-2.5 px-3 text-right">Impr. / CTR</th>
                <th className="py-2.5 px-3 text-right">Leads / CPL</th>
                <th className="py-2.5 px-3 text-right">ROAS</th>
                <th className="py-2.5 px-3 text-right">Freq / Hook</th>
                <th className="py-2.5 pl-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {ads.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-sub">
                    Belum ada campaign iklan yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                ads.map((ad) => {
                  const chMeta = AD_CHANNEL_META[ad.channel] || { label: ad.channel, dot: "#FF5364" };
                  const stMeta = AD_STATUS_META[ad.status] || AD_STATUS_META.active;
                  const ctr = ad.impressions > 0 ? ((ad.clicks / ad.impressions) * 100).toFixed(2) : "0.00";
                  const cpl = ad.conversions > 0 ? Math.round(ad.spent / ad.conversions) : 0;
                  const roas = ad.spent > 0 ? (ad.revenue_attributed / ad.spent).toFixed(2) : "0.00";
                  const pctBudget = ad.budget > 0 ? Math.round((ad.spent / ad.budget) * 100) : 0;
                  const isFatigue = Number(ad.frequency || 0) >= 3.2;
                  const cplHigh = ad.cpl_target > 0 && cpl > ad.cpl_target * 1.15;

                  return (
                    <tr key={ad.id} className="hover:bg-surface2/50 transition-colors">
                      <td className="py-3 pr-4 min-w-[230px]">
                        <div className="font-bold text-ink text-sm leading-snug">{ad.name}</div>
                        <div className="flex items-center gap-1.5 text-sub mt-0.5">
                          <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: chMeta.dot }} />
                          <span>{chMeta.short} · {ad.subchannel} · {ad.brand}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={`font-bold ${stMeta.cls}`}>{stMeta.label}</span>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                        <div className="font-bold text-ink">{formatIdrCompact(ad.spent)}</div>
                        <div className="text-[11px] text-sub">
                          dari {formatIdrCompact(ad.budget)} ({pctBudget}%)
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-ink">{formatCompactNumber(ad.impressions)}</div>
                        <div className="text-[11px] text-sub">CTR {ctr}%</div>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                        <div className="font-bold text-ink">{ad.conversions} leads</div>
                        <div className={`text-[11px] ${cplHigh ? "font-bold text-rose-600 dark:text-rose-400" : "text-sub"}`}>
                          CPL {formatIdrCompact(cpl)}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                        <span className="font-extrabold text-emerald-600 dark:text-emerald-400">
                          {roas}x
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                        <div className={`inline-flex items-center gap-1 font-semibold ${isFatigue ? "text-amber-600 dark:text-amber-400" : "text-ink"}`}>
                          {isFatigue && <AlertTriangle size={12} />}
                          {ad.frequency || 0}x
                        </div>
                        <div className="text-[11px] text-sub">
                          {ad.hook_rate > 0 ? `Hook ${ad.hook_rate}%` : "Search / Lead"}
                        </div>
                      </td>
                      <td className="py-3 pl-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(ad)}
                            title={ad.status === "paused" ? "Aktifkan" : "Jeda"}
                            className="btn-ghost h-7 w-7 rounded-full inline-flex items-center justify-center text-sub hover:text-ink"
                          >
                            {ad.status === "paused" ? <Play size={13} /> : <Pause size={13} />}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(ad)}
                            title="Edit metrik"
                            className="btn-ghost h-7 w-7 rounded-full inline-flex items-center justify-center text-sub hover:text-ink"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAd(ad.id)}
                            title="Hapus"
                            className="btn-ghost h-7 w-7 rounded-full inline-flex items-center justify-center text-sub hover:text-rose-600"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* A/B Creative Testing & Winner Comparison */}
      <div className="card rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <FlaskConical size={18} className="text-brand" />
            <div>
              <h2 className="text-base font-bold text-ink">A/B Creative Testing & Winner</h2>
              <p className="text-xs text-sub">Bandingkan variasi hook, visual, atau landing page untuk menurunkan CPL</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowAbModal(true)}
            className="btn-ghost h-9 px-3.5 rounded-full border border-border text-xs font-semibold text-ink inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus size={14} />
            Tambah Eksperimen A/B
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {abTests.map((t) => (
            <div key={t.id} className="rounded-xl border border-border bg-surface2/40 p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-sub">
                  <span>{AD_CHANNEL_META[t.channel]?.short || t.channel} · {t.brand}</span>
                  <span className={t.status === "completed" ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}>
                    {t.status === "completed" ? "Selesai" : "Berjalan"}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-ink mt-1 leading-snug">{t.title}</h3>

                <div className="mt-3 space-y-2 text-xs tabular-nums">
                  {["A", "B"].map((letter) => {
                    const v = letter === "A" ? t.variant_a : t.variant_b;
                    const isWin = t.winner === letter;
                    return (
                      <div
                        key={letter}
                        className={`rounded-lg px-3 py-2 flex items-center justify-between gap-2 ${
                          isWin ? "bg-emerald-500/10 text-ink" : "bg-surface"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-ink truncate flex items-center gap-1.5">
                            {isWin && <Trophy size={12} className="text-emerald-600 dark:text-emerald-400 shrink-0" />}
                            <span className="truncate">{v?.label || `Variant ${letter}`}</span>
                          </div>
                          <div className="text-[11px] text-sub">
                            CTR {v?.ctr}%{v?.hook_rate > 0 ? ` · Hook ${v.hook_rate}%` : ""}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-bold text-ink">{formatIdrCompact(v?.cpl)}</div>
                          <div className="text-[10px] text-sub">CPL</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-border/60 pt-2.5 flex items-center justify-between gap-2">
                <p className="text-[11px] text-sub line-clamp-2">{t.conclusion || "Bandingkan performa sebelum tetapkan winner."}</p>
                {!t.winner && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handlePickWinner(t.id, "A")}
                      className="btn-ghost h-7 px-2 rounded-full border border-border text-[11px] font-bold whitespace-nowrap"
                    >
                      Pilih A
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePickWinner(t.id, "B")}
                      className="btn-ghost h-7 px-2 rounded-full border border-border text-[11px] font-bold whitespace-nowrap"
                    >
                      Pilih B
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Add/Edit Campaign Modal */}
      {showAdModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-ink">
                {editingAd ? "Edit Campaign Iklan" : "Tambah Campaign Iklan"}
              </h3>
              <button type="button" onClick={() => setShowAdModal(false)} className="btn-ghost h-8 px-2.5 rounded-full text-xs text-sub">
                Tutup
              </button>
            </div>
            <form onSubmit={handleSaveAd} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-sub mb-1">Nama Campaign *</label>
                <input
                  value={adForm.name}
                  onChange={(e) => setAdForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Contoh: Google Search — e-KYC Q4"
                  className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Channel</label>
                  <AppSelect
                    value={adForm.channel}
                    onValueChange={(v) => setAdForm((f) => ({ ...f, channel: v }))}
                    className="w-full"
                    options={AD_CHANNEL_OPTIONS.filter((o) => o.value !== "all")}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Placement / Tipe</label>
                  <input
                    value={adForm.subchannel}
                    onChange={(e) => setAdForm((f) => ({ ...f, subchannel: e.target.value }))}
                    placeholder="Search / Reels / Spark"
                    className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Status</label>
                  <AppSelect
                    value={adForm.status}
                    onValueChange={(v) => setAdForm((f) => ({ ...f, status: v }))}
                    className="w-full"
                    options={AD_STATUS_OPTIONS}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Brand</label>
                  <AppSelect
                    value={adForm.brand}
                    onValueChange={(v) => setAdForm((f) => ({ ...f, brand: v }))}
                    className="w-full"
                    options={(data?.brands || []).map((b) => ({ value: b, label: b }))}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Target CPL (Rp)</label>
                  <IdrCurrencyInput
                    value={adForm.cpl_target}
                    onValueChange={(v) => setAdForm((f) => ({ ...f, cpl_target: v }))}
                    className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand tabular-nums"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Budget (Rp)</label>
                  <IdrCurrencyInput
                    value={adForm.budget}
                    onValueChange={(v) => setAdForm((f) => ({ ...f, budget: v }))}
                    className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Spend Aktual (Rp)</label>
                  <IdrCurrencyInput
                    value={adForm.spent}
                    onValueChange={(v) => setAdForm((f) => ({ ...f, spent: v }))}
                    className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Revenue Teratribusi (Rp)</label>
                  <IdrCurrencyInput
                    value={adForm.revenue_attributed}
                    onValueChange={(v) => setAdForm((f) => ({ ...f, revenue_attributed: v }))}
                    className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand tabular-nums"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Impressions</label>
                  <input
                    type="number"
                    value={adForm.impressions}
                    onChange={(e) => setAdForm((f) => ({ ...f, impressions: e.target.value }))}
                    className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Clicks</label>
                  <input
                    type="number"
                    value={adForm.clicks}
                    onChange={(e) => setAdForm((f) => ({ ...f, clicks: e.target.value }))}
                    className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Leads / Konv.</label>
                  <input
                    type="number"
                    value={adForm.conversions}
                    onChange={(e) => setAdForm((f) => ({ ...f, conversions: e.target.value }))}
                    className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Frequency</label>
                  <input
                    type="number"
                    step="0.1"
                    value={adForm.frequency}
                    onChange={(e) => setAdForm((f) => ({ ...f, frequency: e.target.value }))}
                    className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Tanggal Mulai</label>
                  <DatePicker value={adForm.start_date} onChange={(v) => setAdForm((f) => ({ ...f, start_date: v }))} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Tanggal Selesai</label>
                  <DatePicker value={adForm.end_date} onChange={(v) => setAdForm((f) => ({ ...f, end_date: v }))} />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAdModal(false)} className="btn-ghost h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0">
                  Batal
                </button>
                <button type="submit" className="btn-accent h-9 px-4 rounded-full text-xs font-bold whitespace-nowrap shrink-0">
                  {editingAd ? "Simpan Perubahan" : "Simpan Campaign"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add A/B Test Modal */}
      {showAbModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-surface p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-ink">Tambah Eksperimen A/B Kreatif</h3>
              <button type="button" onClick={() => setShowAbModal(false)} className="btn-ghost h-8 px-2.5 rounded-full text-xs text-sub">
                Tutup
              </button>
            </div>
            <form onSubmit={handleCreateAb} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-sub mb-1">Judul Eksperimen *</label>
                <input
                  value={abForm.title}
                  onChange={(e) => setAbForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Contoh: Hook Video Demo vs Testimoni Klien"
                  className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Channel</label>
                  <AppSelect
                    value={abForm.channel}
                    onValueChange={(v) => setAbForm((f) => ({ ...f, channel: v }))}
                    className="w-full"
                    options={AD_CHANNEL_OPTIONS.filter((o) => o.value !== "all")}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Brand</label>
                  <AppSelect
                    value={abForm.brand}
                    onValueChange={(v) => setAbForm((f) => ({ ...f, brand: v }))}
                    className="w-full"
                    options={(data?.brands || []).map((b) => ({ value: b, label: b }))}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Label Variant A</label>
                  <input
                    value={abForm.variant_a_label}
                    onChange={(e) => setAbForm((f) => ({ ...f, variant_a_label: e.target.value }))}
                    className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Label Variant B</label>
                  <input
                    value={abForm.variant_b_label}
                    onChange={(e) => setAbForm((f) => ({ ...f, variant_b_label: e.target.value }))}
                    className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">CPL Variant A (Rp)</label>
                  <IdrCurrencyInput
                    value={abForm.variant_a_cpl}
                    onValueChange={(v) => setAbForm((f) => ({ ...f, variant_a_cpl: v }))}
                    className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">CPL Variant B (Rp)</label>
                  <IdrCurrencyInput
                    value={abForm.variant_b_cpl}
                    onValueChange={(v) => setAbForm((f) => ({ ...f, variant_b_cpl: v }))}
                    className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAbModal(false)} className="btn-ghost h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0">
                  Batal
                </button>
                <button type="submit" className="btn-accent h-9 px-4 rounded-full text-xs font-bold whitespace-nowrap shrink-0">
                  Simpan Eksperimen
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
