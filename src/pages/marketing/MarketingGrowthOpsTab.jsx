import { useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  CheckSquare,
  Copy,
  ExternalLink,
  FolderOpen,
  Globe,
  Link2,
  Mail,
  Megaphone,
  Plus,
  Receipt,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../../lib/api";
import { AppSelect } from "../../components/ui/select";
import { DatePicker } from "../../components/ui/date-picker";
import { IdrCurrencyInput } from "../../components/ui/idr-currency-input";
import {
  AD_CHANNEL_OPTIONS,
  KOL_STATUS_OPTIONS,
  formatCompactNumber,
  formatDateId,
  formatIdrCompact,
  getSafeExternalHref,
} from "./marketingUtils";

export default function MarketingGrowthOpsTab({ mode = "campaigns_kol", data, onRefresh }) {
  // Modals state
  const [modal, setModal] = useState(null); // "campaign" | "kol" | "event" | "broadcast" | "keyword" | "budget" | "sub" | "asset"

  // UTM Builder inline state
  const [utmForm, setUtmForm] = useState({
    label: "",
    base_url: "https://asliri.id/demo",
    utm_source: "instagram",
    utm_medium: "social",
    utm_campaign: "q4_launch",
    utm_content: "reels_v1",
  });

  // Generic modal forms
  const [campForm, setCampForm] = useState({
    name: "", brand: data?.brands?.[0] || "ASLI e-KYC", objective: "Lead Generation", budget: "30000000", target_leads: "150", start_date: new Date().toISOString().slice(0, 10), end_date: "", channels: "Google Ads, Meta Ads",
  });
  const [kolForm, setKolForm] = useState({
    name: "", handle: "", platform: "tiktok", tier: "micro", niche: "Tech & Bisnis", followers: "50000", rate_card: "5000000", promo_code: "", views: "0", conversions: "0", revenue: "0", status: "briefing", campaign_name: "",
  });
  const [evtForm, setEvtForm] = useState({
    name: "", type: "webinar", brand: data?.brands?.[0] || "ASLI RI Korporat", date: new Date().toISOString().slice(0, 10), registrants: "0", attendees: "0", cost: "5000000", leads_generated: "0",
  });
  const [brcForm, setBrcForm] = useState({
    title: "", channel: "email", brand: data?.brands?.[0] || "ASLI RI Korporat", segment: "Database B2B Aktif", sent_count: "1000", open_count: "420", click_count: "110", leads_count: "14", sent_at: new Date().toISOString().slice(0, 10),
  });
  const [kwForm, setKwForm] = useState({
    keyword: "", brand: data?.brands?.[0] || "ASLI e-KYC", position: "8", prev_position: "12", monthly_volume: "2400", organic_clicks: "180", ctr_pct: "4.2", target_url: "/ekyc",
  });
  const [budForm, setBudForm] = useState({
    title: "", channel: "google_ads", brand: data?.brands?.[0] || "ASLI e-KYC", allocated: "25000000", spent: "0", notes: "",
  });
  const [subForm, setSubForm] = useState({
    name: "", vendor: "", category: "Desain", monthly_cost: "1000000", renewal_date: new Date().toISOString().slice(0, 10), pic_name: "Tim Marketing",
  });
  const [assetForm, setAssetForm] = useState({
    title: "", brand: data?.brands?.[0] || "ASLI RI Korporat", category: "Guideline", format: "Google Drive", url: "https://drive.google.com", tags: "brand, logo",
  });

  const handleCopy = (text) => {
    navigator.clipboard?.writeText(text).then(() => toast.success("Link UTM disalin ke clipboard"));
  };

  const handleCreateUtm = async (e) => {
    e.preventDefault();
    if (!utmForm.base_url.trim()) {
      toast.error("Base URL wajib diisi");
      return;
    }
    try {
      const res = await api.post("/marketing/utm", utmForm);
      toast.success("Link UTM berhasil dibuat & disimpan");
      if (res?.data?.full_url) handleCopy(res.data.full_url);
      setUtmForm((f) => ({ ...f, label: "", utm_content: "" }));
      onRefresh?.();
    } catch {
      toast.error("Gagal membuat link UTM");
    }
  };

  const handleTrackUtmClick = async (id, fullUrl) => {
    try {
      await api.post(`/marketing/utm/${id}/click`, {});
      handleCopy(fullUrl);
      onRefresh?.();
    } catch {}
  };

  const handleRequestFinance = async (budgetItem) => {
    try {
      const res = await api.post(`/marketing/budgets/${budgetItem.id}/request-finance`, {});
      toast.success(`Pengajuan Finance dibuat (${res.data.task_key} di ${res.data.board_name})`);
      onRefresh?.();
    } catch {
      toast.error("Gagal membuat pengajuan ke Board Finance");
    }
  };

  const handleKolStatusChange = async (kolId, status) => {
    try {
      await api.patch(`/marketing/kols/${kolId}`, { status });
      toast.success("Status KOL diperbarui");
      onRefresh?.();
    } catch {
      toast.error("Gagal mengubah status KOL");
    }
  };

  const submitSimple = async (endpoint, payload, successMsg, closeModal = true) => {
    try {
      await api.post(endpoint, payload);
      toast.success(successMsg);
      if (closeModal) setModal(null);
      onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Gagal menyimpan data");
    }
  };

  const deleteSimple = async (endpoint, successMsg) => {
    try {
      await api.delete(endpoint);
      toast.success(successMsg);
      onRefresh?.();
    } catch {
      toast.error("Gagal menghapus data");
    }
  };

  if (mode === "campaigns_kol") {
    const campaigns = data?.master_campaigns || [];
    const kols = data?.kols || [];
    const events = data?.events || [];
    const broadcasts = data?.broadcasts || [];

    return (
      <div className="space-y-6">
        {/* Campaign Master Hub */}
        <div className="card rounded-2xl border border-border bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <Megaphone size={17} className="text-brand" />
              <div>
                <h2 className="text-base font-bold text-ink">Campaign Master Hub</h2>
                <p className="text-xs text-sub">Kelola target leads, budget terpadu, dan progres lintas channel dalam satu kampanye</p>
              </div>
            </div>
            <button type="button" onClick={() => setModal("campaign")} className="btn-accent h-9 px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
              <Plus size={14} />
              Buat Campaign
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {campaigns.map((c) => {
              const leadPct = c.target_leads > 0 ? Math.min(100, Math.round((c.actual_leads / c.target_leads) * 100)) : 0;
              const spendPct = c.budget > 0 ? Math.min(100, Math.round((c.spent / c.budget) * 100)) : 0;
              return (
                <div key={c.id} className="rounded-xl border border-border bg-surface2/40 p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-sub">{c.brand} · {c.pic_name}</span>
                      <button type="button" onClick={() => deleteSimple(`/marketing/campaigns/${c.id}`, "Campaign dihapus")} className="text-sub hover:text-rose-600 cursor-pointer">
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <h3 className="text-sm font-extrabold text-ink mt-1">{c.name}</h3>
                    <p className="text-xs text-sub mt-0.5">{c.objective}</p>
                    <div className="text-[11px] text-sub mt-2 tabular-nums">
                      {formatDateId(c.start_date)} – {formatDateId(c.end_date)} · {(c.channels || []).join(" · ")}
                    </div>
                  </div>
                  <div className="space-y-2 pt-2 border-t border-border/60 text-xs tabular-nums">
                    <div>
                      <div className="flex justify-between mb-1">
                        <span className="text-sub">Target Leads</span>
                        <span className="font-bold text-ink">{c.actual_leads} / {c.target_leads} ({leadPct}%)</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-surface overflow-hidden">
                        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${leadPct}%` }} />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between mb-1">
                        <span className="text-sub">Realisasi Budget</span>
                        <span className="font-bold text-ink">{formatIdrCompact(c.spent)} / {formatIdrCompact(c.budget)}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-surface overflow-hidden">
                        <div className="h-full rounded-full bg-brand" style={{ width: `${spendPct}%` }} />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* KOL / Influencer CRM */}
        <div className="card rounded-2xl border border-border bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <Sparkles size={17} className="text-brand" />
              <div>
                <h2 className="text-base font-bold text-ink">KOL & Influencer CRM</h2>
                <p className="text-xs text-sub">Rate card, kode promo unik, views, konversi, CPV & ROI kolaborasi creator</p>
              </div>
            </div>
            <button type="button" onClick={() => setModal("kol")} className="btn-ghost h-9 px-3.5 rounded-full border border-border text-xs font-semibold text-ink inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
              <Plus size={14} />
              Tambah KOL
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-wide text-sub">
                  <th className="py-2.5 pr-4">Creator / Niche</th>
                  <th className="py-2.5 px-3">Platform / Tier</th>
                  <th className="py-2.5 px-3 text-right">Rate Card</th>
                  <th className="py-2.5 px-3 text-right">Views / CPV</th>
                  <th className="py-2.5 px-3 text-right">Konv. / ROI</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 pl-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {kols.map((k) => {
                  const cpv = k.views > 0 ? Math.round(k.rate_card / k.views) : 0;
                  const roi = k.rate_card > 0 ? (k.revenue / k.rate_card).toFixed(1) : "0.0";
                  return (
                    <tr key={k.id} className="hover:bg-surface2/50 transition-colors">
                      <td className="py-3 pr-4">
                        <div className="font-bold text-ink text-sm">{k.name}</div>
                        <div className="text-sub">{k.handle} · {k.niche} · Kode: <strong className="text-ink">{k.promo_code || "-"}</strong></div>
                      </td>
                      <td className="py-3 px-3 capitalize whitespace-nowrap">
                        <div className="font-semibold text-ink">{k.platform}</div>
                        <div className="text-sub">{k.tier} · {formatCompactNumber(k.followers)}</div>
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-ink tabular-nums whitespace-nowrap">
                        {formatIdrCompact(k.rate_card)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-ink">{formatCompactNumber(k.views)}</div>
                        <div className="text-[11px] text-sub">Rp {cpv}/view</div>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                        <div className="font-bold text-emerald-600 dark:text-emerald-400">{roi}x ROI</div>
                        <div className="text-[11px] text-sub">{k.conversions} konv · {formatIdrCompact(k.revenue)}</div>
                      </td>
                      <td className="py-3 px-3">
                        <AppSelect value={k.status} onValueChange={(v) => handleKolStatusChange(k.id, v)} className="w-36 h-8 text-xs" options={KOL_STATUS_OPTIONS} />
                      </td>
                      <td className="py-3 pl-3 text-right whitespace-nowrap">
                        <button type="button" onClick={() => deleteSimple(`/marketing/kols/${k.id}`, "KOL dihapus")} className="btn-ghost h-7 w-7 rounded-full inline-flex items-center justify-center text-sub hover:text-rose-600">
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

        {/* Events & Email/WA Broadcasts */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <div className="card rounded-2xl border border-border bg-surface p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <Users size={16} className="text-brand" />
                <div>
                  <h3 className="text-sm font-bold text-ink">Event, Webinar & Booth Manager</h3>
                  <p className="text-xs text-sub">Registran, kehadiran & biaya per lead event</p>
                </div>
              </div>
              <button type="button" onClick={() => setModal("event")} className="btn-ghost h-8 px-3 rounded-full border border-border text-xs font-semibold whitespace-nowrap shrink-0">
                + Event
              </button>
            </div>
            <div className="divide-y divide-border/70">
              {events.map((ev) => {
                const attPct = ev.registrants > 0 ? Math.round((ev.attendees / ev.registrants) * 100) : 0;
                const cpl = ev.leads_generated > 0 ? Math.round(ev.cost / ev.leads_generated) : 0;
                return (
                  <div key={ev.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-ink truncate">{ev.name}</div>
                      <div className="text-xs text-sub mt-0.5 tabular-nums">
                        {formatDateId(ev.date)} · {ev.registrants} daftar · {ev.attendees} hadir ({attPct}%)
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">{ev.leads_generated} leads</div>
                      <div className="text-[11px] text-sub">CPL {formatIdrCompact(cpl)}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card rounded-2xl border border-border bg-surface p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <Mail size={16} className="text-brand" />
                <div>
                  <h3 className="text-sm font-bold text-ink">Email & WhatsApp Broadcast Tracker</h3>
                  <p className="text-xs text-sub">Open rate, CTR & konversi leads dari CRM blast</p>
                </div>
              </div>
              <button type="button" onClick={() => setModal("broadcast")} className="btn-ghost h-8 px-3 rounded-full border border-border text-xs font-semibold whitespace-nowrap shrink-0">
                + Broadcast
              </button>
            </div>
            <div className="divide-y divide-border/70">
              {broadcasts.map((br) => {
                const openPct = br.sent_count > 0 ? ((br.open_count / br.sent_count) * 100).toFixed(1) : "0.0";
                const ctrPct = br.sent_count > 0 ? ((br.click_count / br.sent_count) * 100).toFixed(1) : "0.0";
                return (
                  <div key={br.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-ink truncate">{br.title}</div>
                      <div className="text-xs text-sub mt-0.5 tabular-nums">
                        {br.channel === "whatsapp" ? "WhatsApp" : "Email"} · {formatCompactNumber(br.sent_count)} terkirim · Open {openPct}% · CTR {ctrPct}%
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-xs font-extrabold text-brand">{br.leads_count} leads</div>
                      <div className="text-[11px] text-sub">{formatDateId(br.sent_at)}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Modals for Campaigns / KOL / Event / Broadcast */}
        {modal === "campaign" && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="w-full max-w-lg rounded-2xl border border-border bg-surface p-5 shadow-2xl">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-bold text-ink">Buat Campaign Terpadu Baru</h3>
                <button type="button" onClick={() => setModal(null)} className="btn-ghost h-8 px-2.5 rounded-full text-xs text-sub">Tutup</button>
              </div>
              <form onSubmit={(e) => { e.preventDefault(); submitSimple("/marketing/campaigns", { ...campForm, budget: Number(campForm.budget || 0), target_leads: Number(campForm.target_leads || 0) }, "Campaign baru dibuat"); }} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Nama Campaign *</label>
                  <input value={campForm.name} onChange={(e) => setCampForm((f) => ({ ...f, name: e.target.value }))} placeholder="Contoh: Ramadhan Growth Campaign" className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Brand</label>
                    <AppSelect value={campForm.brand} onValueChange={(v) => setCampForm((f) => ({ ...f, brand: v }))} className="w-full" options={(data?.brands || []).map((b) => ({ value: b, label: b }))} />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Objektif</label>
                    <input value={campForm.objective} onChange={(e) => setCampForm((f) => ({ ...f, objective: e.target.value }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Total Budget (Rp)</label>
                    <IdrCurrencyInput value={campForm.budget} onValueChange={(v) => setCampForm((f) => ({ ...f, budget: v }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Target Leads</label>
                    <input type="number" value={campForm.target_leads} onChange={(e) => setCampForm((f) => ({ ...f, target_leads: e.target.value }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Tanggal Mulai</label>
                    <DatePicker value={campForm.start_date} onChange={(v) => setCampForm((f) => ({ ...f, start_date: v }))} />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Tanggal Selesai</label>
                    <DatePicker value={campForm.end_date} onChange={(v) => setCampForm((f) => ({ ...f, end_date: v }))} />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setModal(null)} className="btn-ghost h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0">Batal</button>
                  <button type="submit" className="btn-accent h-9 px-4 rounded-full text-xs font-bold whitespace-nowrap shrink-0">Simpan Campaign</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {modal === "kol" && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="w-full max-w-lg rounded-2xl border border-border bg-surface p-5 shadow-2xl">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-bold text-ink">Tambah KOL / Influencer</h3>
                <button type="button" onClick={() => setModal(null)} className="btn-ghost h-8 px-2.5 rounded-full text-xs text-sub">Tutup</button>
              </div>
              <form onSubmit={(e) => { e.preventDefault(); submitSimple("/marketing/kols", { ...kolForm, followers: Number(kolForm.followers || 0), rate_card: Number(kolForm.rate_card || 0), views: Number(kolForm.views || 0), conversions: Number(kolForm.conversions || 0), revenue: Number(kolForm.revenue || 0) }, "KOL berhasil ditambahkan"); }} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Nama Creator *</label>
                    <input value={kolForm.name} onChange={(e) => setKolForm((f) => ({ ...f, name: e.target.value }))} placeholder="Nama KOL" className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Handle</label>
                    <input value={kolForm.handle} onChange={(e) => setKolForm((f) => ({ ...f, handle: e.target.value }))} placeholder="@creator" className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand" />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Platform</label>
                    <AppSelect value={kolForm.platform} onValueChange={(v) => setKolForm((f) => ({ ...f, platform: v }))} className="w-full" options={[{ value: "tiktok", label: "TikTok" }, { value: "instagram", label: "Instagram" }, { value: "youtube", label: "YouTube" }, { value: "linkedin", label: "LinkedIn" }]} />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Tier</label>
                    <AppSelect value={kolForm.tier} onValueChange={(v) => setKolForm((f) => ({ ...f, tier: v }))} className="w-full" options={[{ value: "nano", label: "Nano" }, { value: "micro", label: "Micro" }, { value: "macro", label: "Macro" }, { value: "mega", label: "Mega" }]} />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Kode Promo</label>
                    <input value={kolForm.promo_code} onChange={(e) => setKolForm((f) => ({ ...f, promo_code: e.target.value }))} placeholder="ASLI-KOL" className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Rate Card (Rp)</label>
                    <IdrCurrencyInput value={kolForm.rate_card} onValueChange={(v) => setKolForm((f) => ({ ...f, rate_card: v }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Followers</label>
                    <input type="number" value={kolForm.followers} onChange={(e) => setKolForm((f) => ({ ...f, followers: e.target.value }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setModal(null)} className="btn-ghost h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0">Batal</button>
                  <button type="submit" className="btn-accent h-9 px-4 rounded-full text-xs font-bold whitespace-nowrap shrink-0">Simpan KOL</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {modal === "event" && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-5 shadow-2xl">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-bold text-ink">Catat Event / Webinar</h3>
                <button type="button" onClick={() => setModal(null)} className="btn-ghost h-8 px-2.5 rounded-full text-xs text-sub">Tutup</button>
              </div>
              <form onSubmit={(e) => { e.preventDefault(); submitSimple("/marketing/events", { ...evtForm, registrants: Number(evtForm.registrants || 0), attendees: Number(evtForm.attendees || 0), cost: Number(evtForm.cost || 0), leads_generated: Number(evtForm.leads_generated || 0) }, "Event dicatat"); }} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Nama Event *</label>
                  <input value={evtForm.name} onChange={(e) => setEvtForm((f) => ({ ...f, name: e.target.value }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Tipe</label>
                    <AppSelect value={evtForm.type} onValueChange={(v) => setEvtForm((f) => ({ ...f, type: v }))} className="w-full" options={[{ value: "webinar", label: "Webinar Online" }, { value: "offline_booth", label: "Booth / Konferensi" }, { value: "workshop", label: "Workshop Klien" }]} />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Tanggal</label>
                    <DatePicker value={evtForm.date} onChange={(v) => setEvtForm((f) => ({ ...f, date: v }))} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Biaya Event (Rp)</label>
                    <IdrCurrencyInput value={evtForm.cost} onValueChange={(v) => setEvtForm((f) => ({ ...f, cost: v }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Leads Dihasilkan</label>
                    <input type="number" value={evtForm.leads_generated} onChange={(e) => setEvtForm((f) => ({ ...f, leads_generated: e.target.value }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setModal(null)} className="btn-ghost h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0">Batal</button>
                  <button type="submit" className="btn-accent h-9 px-4 rounded-full text-xs font-bold whitespace-nowrap shrink-0">Simpan</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {modal === "broadcast" && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-5 shadow-2xl">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-bold text-ink">Catat Email / WA Broadcast</h3>
                <button type="button" onClick={() => setModal(null)} className="btn-ghost h-8 px-2.5 rounded-full text-xs text-sub">Tutup</button>
              </div>
              <form onSubmit={(e) => { e.preventDefault(); submitSimple("/marketing/broadcasts", { ...brcForm, sent_count: Number(brcForm.sent_count || 0), open_count: Number(brcForm.open_count || 0), click_count: Number(brcForm.click_count || 0), leads_count: Number(brcForm.leads_count || 0) }, "Broadcast dicatat"); }} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Judul Broadcast *</label>
                  <input value={brcForm.title} onChange={(e) => setBrcForm((f) => ({ ...f, title: e.target.value }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Channel</label>
                    <AppSelect value={brcForm.channel} onValueChange={(v) => setBrcForm((f) => ({ ...f, channel: v }))} className="w-full" options={[{ value: "email", label: "Email Newsletter" }, { value: "whatsapp", label: "WhatsApp Blast" }]} />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Tanggal Kirim</label>
                    <DatePicker value={brcForm.sent_at} onChange={(v) => setBrcForm((f) => ({ ...f, sent_at: v }))} />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Terkirim</label>
                    <input type="number" value={brcForm.sent_count} onChange={(e) => setBrcForm((f) => ({ ...f, sent_count: e.target.value }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-2.5 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Dibuka</label>
                    <input type="number" value={brcForm.open_count} onChange={(e) => setBrcForm((f) => ({ ...f, open_count: e.target.value }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-2.5 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">Leads</label>
                    <input type="number" value={brcForm.leads_count} onChange={(e) => setBrcForm((f) => ({ ...f, leads_count: e.target.value }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-2.5 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setModal(null)} className="btn-ghost h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0">Batal</button>
                  <button type="submit" className="btn-accent h-9 px-4 rounded-full text-xs font-bold whitespace-nowrap shrink-0">Simpan</button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // MODE 2: SEO, GA4, UTM BUILDER, BUDGET/FINANCE, SAAS SUBSCRIPTIONS & BRAND ASSETS
  const utmLinks = data?.utm_links || [];
  const keywords = data?.seo_keywords || [];
  const ga4Pages = data?.ga4_pages || [];
  const budgets = data?.budget_items || [];
  const subs = data?.subscriptions || [];
  const assets = data?.brand_assets || [];

  return (
    <div className="space-y-6">
      {/* UTM Link Builder & Click Tracker */}
      <div className="card rounded-2xl border border-border bg-surface p-5">
        <div className="flex items-center gap-2 mb-4">
          <Link2 size={17} className="text-brand" />
          <div>
            <h2 className="text-base font-bold text-ink">UTM Link Builder & Click Tracker</h2>
            <p className="text-xs text-sub">Standarisasi parameter tracking semua iklan, bio sosmed, dan KOL agar atribusi rapi</p>
          </div>
        </div>

        <form onSubmit={handleCreateUtm} className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-2.5 pb-4 border-b border-border/70">
          <input value={utmForm.base_url} onChange={(e) => setUtmForm((f) => ({ ...f, base_url: e.target.value }))} placeholder="https://asliri.id/demo" className="h-10 rounded-xl border border-border bg-surface2 px-3 text-xs text-ink outline-none focus:border-brand xl:col-span-2" />
          <AppSelect value={utmForm.utm_source} onValueChange={(v) => setUtmForm((f) => ({ ...f, utm_source: v }))} className="w-full" options={[{ value: "google", label: "source: google" }, { value: "instagram", label: "source: instagram" }, { value: "meta", label: "source: meta" }, { value: "tiktok", label: "source: tiktok" }, { value: "linkedin", label: "source: linkedin" }, { value: "whatsapp", label: "source: whatsapp" }]} />
          <AppSelect value={utmForm.utm_medium} onValueChange={(v) => setUtmForm((f) => ({ ...f, utm_medium: v }))} className="w-full" options={[{ value: "cpc", label: "medium: cpc" }, { value: "social", label: "medium: social" }, { value: "paid_social", label: "medium: paid_social" }, { value: "kol", label: "medium: kol" }, { value: "email", label: "medium: email" }]} />
          <input value={utmForm.utm_campaign} onChange={(e) => setUtmForm((f) => ({ ...f, utm_campaign: e.target.value }))} placeholder="utm_campaign" className="h-10 rounded-xl border border-border bg-surface2 px-3 text-xs text-ink outline-none focus:border-brand" />
          <button type="submit" className="btn-accent h-10 px-4 rounded-full text-xs font-bold whitespace-nowrap shrink-0">
            Generate & Salin
          </button>
        </form>

        <div className="mt-3 divide-y divide-border/60">
          {utmLinks.map((u) => (
            <div key={u.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0 flex-1">
                <div className="font-bold text-ink">{u.label}</div>
                <div className="text-sub truncate font-mono text-[11px]">{u.full_url}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0 tabular-nums">
                <span className="font-bold text-ink">{formatCompactNumber(u.clicks)} klik</span>
                <button type="button" onClick={() => handleTrackUtmClick(u.id, u.full_url)} className="btn-ghost h-8 px-3 rounded-full border border-border text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap">
                  <Copy size={12} />
                  Salin
                </button>
                <button type="button" onClick={() => deleteSimple(`/marketing/utm/${u.id}`, "Link UTM dihapus")} className="btn-ghost h-8 w-8 rounded-full inline-flex items-center justify-center text-sub hover:text-rose-600">
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* SEO Keyword Tracker + GA4 Top Landing Pages */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 card rounded-2xl border border-border bg-surface p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Globe size={16} className="text-brand" />
              <div>
                <h3 className="text-sm font-bold text-ink">SEO Keyword Ranking Tracker</h3>
                <p className="text-xs text-sub">Posisi Google Search, volume bulanan & organic clicks</p>
              </div>
            </div>
            <button type="button" onClick={() => setModal("keyword")} className="btn-ghost h-8 px-3 rounded-full border border-border text-xs font-semibold whitespace-nowrap shrink-0">
              + Keyword
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-wide text-sub">
                  <th className="py-2 pr-3">Keyword & URL</th>
                  <th className="py-2 px-2 text-right">Posisi</th>
                  <th className="py-2 px-2 text-right">Volume</th>
                  <th className="py-2 px-2 text-right">Klik / CTR</th>
                  <th className="py-2 pl-2 text-right">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {keywords.map((kw) => {
                  const delta = Number(kw.prev_position || kw.position) - Number(kw.position || 0);
                  return (
                    <tr key={kw.id} className="hover:bg-surface2/40">
                      <td className="py-2.5 pr-3">
                        <div className="font-bold text-ink">{kw.keyword}</div>
                        <div className="text-[11px] text-sub">{kw.brand} · {kw.target_url}</div>
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap">
                        <span className="font-extrabold text-ink">#{kw.position}</span>
                        {delta !== 0 && (
                          <span className={`ml-1.5 inline-flex items-center text-[11px] font-bold ${delta > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                            {delta > 0 ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />}
                            {Math.abs(delta)}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-sub">{formatCompactNumber(kw.monthly_volume)}</td>
                      <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap">
                        <span className="font-bold text-ink">{formatCompactNumber(kw.organic_clicks)}</span>
                        <span className="text-sub ml-1">({kw.ctr_pct}%)</span>
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        <button type="button" onClick={() => deleteSimple(`/marketing/seo/keywords/${kw.id}`, "Keyword dihapus")} className="btn-ghost h-7 w-7 rounded-full inline-flex items-center justify-center text-sub hover:text-rose-600">
                          <Trash2 size={12} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-5 card rounded-2xl border border-border bg-surface p-5">
          <h3 className="text-sm font-bold text-ink mb-1">GA4 Top Landing Pages</h3>
          <p className="text-xs text-sub mb-4">Sessions, engagement rate & konversi halaman web utama</p>
          <div className="divide-y divide-border/70">
            {ga4Pages.map((pg) => (
              <div key={pg.path} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs tabular-nums">
                <div className="min-w-0">
                  <div className="font-bold text-ink truncate font-mono">{pg.path}</div>
                  <div className="text-sub">
                    {formatCompactNumber(pg.sessions)} sessions · ER {pg.engagement_rate}% · Bounce {pg.bounce_rate}%
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-extrabold text-emerald-600 dark:text-emerald-400">{pg.conversions} konv.</div>
                  <div className="text-[11px] text-sub">{pg.avg_time_sec}d avg</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Marketing Budget & Finance Request + SaaS Subscriptions */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 card rounded-2xl border border-border bg-surface p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Receipt size={16} className="text-brand" />
              <div>
                <h3 className="text-sm font-bold text-ink">Budget Marketing & Pengajuan ke Finance</h3>
                <p className="text-xs text-sub">Ajukan top-up billing ads atau invoice vendor 1-klik ke Board Finance</p>
              </div>
            </div>
            <button type="button" onClick={() => setModal("budget")} className="btn-ghost h-8 px-3 rounded-full border border-border text-xs font-semibold whitespace-nowrap shrink-0">
              + Pos Budget
            </button>
          </div>

          <div className="divide-y divide-border/70">
            {budgets.map((b) => {
              const pct = b.allocated > 0 ? Math.round((b.spent / b.allocated) * 100) : 0;
              return (
                <div key={b.id} className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-ink text-sm">{b.title}</div>
                    <div className="text-sub tabular-nums mt-0.5">
                      Terpakai {formatIdrCompact(b.spent)} / {formatIdrCompact(b.allocated)} ({pct}%) · {b.brand}
                    </div>
                  </div>
                  <div className="shrink-0">
                    {b.finance_task_key ? (
                      <span className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400">
                        <CheckSquare size={12} />
                        Diajukan ({b.finance_task_key})
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleRequestFinance(b)}
                        className="btn-ghost h-8 px-3 rounded-full border border-border text-xs font-semibold text-ink hover:border-brand hover:text-brand whitespace-nowrap"
                      >
                        Ajukan ke Finance
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="xl:col-span-5 card rounded-2xl border border-border bg-surface p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-bold text-ink">Langganan Tools Marketing (SaaS)</h3>
              <p className="text-xs text-sub tabular-nums">
                Total biaya bulanan: <strong className="text-ink">{formatIdrCompact(data?.kpis?.monthly_saas_cost)}</strong>
              </p>
            </div>
            <button type="button" onClick={() => setModal("sub")} className="btn-ghost h-8 px-3 rounded-full border border-border text-xs font-semibold whitespace-nowrap shrink-0">
              + Tools
            </button>
          </div>
          <div className="divide-y divide-border/70">
            {subs.map((s) => (
              <div key={s.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-bold text-ink truncate">{s.name}</div>
                  <div className="text-sub">Perpanjang {formatDateId(s.renewal_date)} · {s.pic_name}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0 tabular-nums">
                  <span className="font-bold text-ink">{formatIdrCompact(s.monthly_cost)}</span>
                  <button type="button" onClick={() => deleteSimple(`/marketing/subscriptions/${s.id}`, "Langganan dihapus")} className="text-sub hover:text-rose-600 cursor-pointer">
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Brand Asset Library (with Google Drive Shortcuts Sync) */}
      <div className="card rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <FolderOpen size={17} className="text-brand" />
            <div>
              <h3 className="text-base font-bold text-ink">Brand Asset Library & Drive Marketing</h3>
              <p className="text-xs text-sub">Logo, guideline, template sosmed, deck sales & shortcut Google Drive workspace</p>
            </div>
          </div>
          <button type="button" onClick={() => setModal("asset")} className="btn-ghost h-9 px-3.5 rounded-full border border-border text-xs font-semibold text-ink inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
            <Plus size={14} />
            Tambah Aset
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {assets.map((a) => (
            <div key={a.id} className="rounded-xl border border-border bg-surface2/40 p-3.5 flex flex-col justify-between gap-2.5">
              <div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-sub">
                  <span className="font-semibold">{a.category} · {a.brand}</span>
                  {!a.is_drive_sync && (
                    <button type="button" onClick={() => deleteSimple(`/marketing/assets/${a.id}`, "Aset dihapus")} className="hover:text-rose-600 cursor-pointer">
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
                <div className="text-sm font-bold text-ink mt-1 leading-snug">{a.title}</div>
                <div className="text-[11px] text-sub mt-1">{a.format} · Update {formatDateId(a.updated_at)}</div>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-border/60">
                <span className="text-[11px] text-sub truncate">{(a.tags || []).map((t) => `#${t}`).join(" ")}</span>
                {getSafeExternalHref(a.url) && (
                  <a
                    href={getSafeExternalHref(a.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline whitespace-nowrap shrink-0"
                  >
                    Buka
                    <ExternalLink size={12} />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Modals for Keyword / Budget / Subscription / Asset */}
      {modal === "keyword" && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-ink">Tambah Keyword SEO</h3>
              <button type="button" onClick={() => setModal(null)} className="btn-ghost h-8 px-2.5 rounded-full text-xs text-sub">Tutup</button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); submitSimple("/marketing/seo/keywords", { ...kwForm, position: Number(kwForm.position || 10), prev_position: Number(kwForm.prev_position || 10), monthly_volume: Number(kwForm.monthly_volume || 0), organic_clicks: Number(kwForm.organic_clicks || 0), ctr_pct: Number(kwForm.ctr_pct || 0) }, "Keyword SEO ditambahkan"); }} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-sub mb-1">Keyword *</label>
                <input value={kwForm.keyword} onChange={(e) => setKwForm((f) => ({ ...f, keyword: e.target.value }))} placeholder="Contoh: api e-kyc ojk" className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Posisi</label>
                  <input type="number" value={kwForm.position} onChange={(e) => setKwForm((f) => ({ ...f, position: e.target.value }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Volume/Bln</label>
                  <input type="number" value={kwForm.monthly_volume} onChange={(e) => setKwForm((f) => ({ ...f, monthly_volume: e.target.value }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Organic Klik</label>
                  <input type="number" value={kwForm.organic_clicks} onChange={(e) => setKwForm((f) => ({ ...f, organic_clicks: e.target.value }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModal(null)} className="btn-ghost h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0">Batal</button>
                <button type="submit" className="btn-accent h-9 px-4 rounded-full text-xs font-bold whitespace-nowrap shrink-0">Simpan</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modal === "budget" && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-ink">Tambah Pos Budget Marketing</h3>
              <button type="button" onClick={() => setModal(null)} className="btn-ghost h-8 px-2.5 rounded-full text-xs text-sub">Tutup</button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); submitSimple("/marketing/budgets", { ...budForm, allocated: Number(budForm.allocated || 0), spent: Number(budForm.spent || 0) }, "Pos budget ditambahkan"); }} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-sub mb-1">Nama Pos Budget *</label>
                <input value={budForm.title} onChange={(e) => setBudForm((f) => ({ ...f, title: e.target.value }))} placeholder="Contoh: Top-Up Meta Ads Bulan Ini" className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Channel</label>
                  <AppSelect value={budForm.channel} onValueChange={(v) => setBudForm((f) => ({ ...f, channel: v }))} className="w-full" options={AD_CHANNEL_OPTIONS.filter((o) => o.value !== "all")} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Brand</label>
                  <AppSelect value={budForm.brand} onValueChange={(v) => setBudForm((f) => ({ ...f, brand: v }))} className="w-full" options={(data?.brands || []).map((b) => ({ value: b, label: b }))} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Alokasi (Rp)</label>
                  <IdrCurrencyInput value={budForm.allocated} onValueChange={(v) => setBudForm((f) => ({ ...f, allocated: v }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Terpakai (Rp)</label>
                  <IdrCurrencyInput value={budForm.spent} onValueChange={(v) => setBudForm((f) => ({ ...f, spent: v }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModal(null)} className="btn-ghost h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0">Batal</button>
                <button type="submit" className="btn-accent h-9 px-4 rounded-full text-xs font-bold whitespace-nowrap shrink-0">Simpan</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modal === "sub" && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-ink">Tambah Langganan Tools SaaS</h3>
              <button type="button" onClick={() => setModal(null)} className="btn-ghost h-8 px-2.5 rounded-full text-xs text-sub">Tutup</button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); submitSimple("/marketing/subscriptions", { ...subForm, monthly_cost: Number(subForm.monthly_cost || 0) }, "Langganan tools dicatat"); }} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-sub mb-1">Nama Tools *</label>
                <input value={subForm.name} onChange={(e) => setSubForm((f) => ({ ...f, name: e.target.value }))} placeholder="Contoh: Canva Teams / Ahrefs" className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Biaya / Bulan (Rp)</label>
                  <IdrCurrencyInput value={subForm.monthly_cost} onValueChange={(v) => setSubForm((f) => ({ ...f, monthly_cost: v }))} className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums outline-none focus:border-brand" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Tanggal Perpanjang</label>
                  <DatePicker value={subForm.renewal_date} onChange={(v) => setSubForm((f) => ({ ...f, renewal_date: v }))} />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModal(null)} className="btn-ghost h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0">Batal</button>
                <button type="submit" className="btn-accent h-9 px-4 rounded-full text-xs font-bold whitespace-nowrap shrink-0">Simpan</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modal === "asset" && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-ink">Tambah Brand Asset</h3>
              <button type="button" onClick={() => setModal(null)} className="btn-ghost h-8 px-2.5 rounded-full text-xs text-sub">Tutup</button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); submitSimple("/marketing/assets", assetForm, "Brand asset ditambahkan"); }} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-sub mb-1">Nama Aset *</label>
                <input value={assetForm.title} onChange={(e) => setAssetForm((f) => ({ ...f, title: e.target.value }))} placeholder="Contoh: Logo Pack 2026" className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Kategori</label>
                  <AppSelect value={assetForm.category} onValueChange={(v) => setAssetForm((f) => ({ ...f, category: v }))} className="w-full" options={[{ value: "Guideline", label: "Guideline" }, { value: "Logo", label: "Logo" }, { value: "Template Sosmed", label: "Template Sosmed" }, { value: "Sales Kit", label: "Sales Kit" }, { value: "Ad Creative", label: "Ad Creative" }]} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Brand</label>
                  <AppSelect value={assetForm.brand} onValueChange={(v) => setAssetForm((f) => ({ ...f, brand: v }))} className="w-full" options={(data?.brands || []).map((b) => ({ value: b, label: b }))} />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-sub mb-1">Link Google Drive / Figma</label>
                <input value={assetForm.url} onChange={(e) => setAssetForm((f) => ({ ...f, url: e.target.value }))} placeholder="https://drive.google.com/..." className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModal(null)} className="btn-ghost h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0">Batal</button>
                <button type="submit" className="btn-accent h-9 px-4 rounded-full text-xs font-bold whitespace-nowrap shrink-0">Simpan Aset</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
