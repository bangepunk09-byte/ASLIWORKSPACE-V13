import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Plus,
  Send,
  TrendingUp,
  Users,
  Wallet,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../../lib/api";
import { AppSelect } from "../../components/ui/select";
import { IdrCurrencyInput } from "../../components/ui/idr-currency-input";
import MarketingTrendChart from "./MarketingTrendChart";
import {
  AD_CHANNEL_META,
  LEAD_QUALITY_META,
  LEAD_QUALITY_OPTIONS,
  SOURCE_CHANNEL_LABEL,
  formatCompactNumber,
  formatDateId,
  formatIdrCompact,
} from "./marketingUtils";

export default function MarketingOverviewTab({ data, salesPipelines = [], onRefresh, onOpenSales }) {
  const [chartMetric, setChartMetric] = useState("revenue_spend");
  const [leadQualityFilter, setLeadQualityFilter] = useState("all");
  const [targetPipelineId, setTargetPipelineId] = useState(
    () => (Array.isArray(salesPipelines) && salesPipelines[0]?.id) || "default"
  );
  const [pushingLeadId, setPushingLeadId] = useState(null);
  const [showAddLead, setShowAddLead] = useState(false);
  const [leadForm, setLeadForm] = useState({
    company_name: "",
    pic_name: "",
    phone: "",
    email: "",
    brand: data?.brands?.[0] || "ASLI e-KYC",
    source_channel: "google_ads",
    utm_campaign: "",
    estimated_value: "",
    quality: "qualified",
    notes: "",
  });

  const k = data?.kpis || {};
  const funnel = data?.funnel || [];
  const channels = data?.channel_breakdown || [];
  const anomalies = data?.anomalies || [];
  const leads = (data?.leads || []).filter((l) =>
    leadQualityFilter === "all" ? true : l.quality === leadQualityFilter
  );

  const handleQualityChange = async (leadId, quality) => {
    try {
      await api.patch(`/marketing/leads/${leadId}/quality`, { quality });
      toast.success("Kualitas lead diperbarui");
      onRefresh?.();
    } catch {
      toast.error("Gagal memperbarui kualitas lead");
    }
  };

  const resolvedTargetPipelineId =
    Array.isArray(salesPipelines) && salesPipelines.some((p) => p.id === targetPipelineId)
      ? targetPipelineId
      : salesPipelines?.[0]?.id || "default";

  const handlePushToSales = async (lead) => {
    setPushingLeadId(lead.id);
    try {
      const res = await api.post(`/marketing/leads/${lead.id}/push-to-sales`, {
        pipeline_id: resolvedTargetPipelineId,
      });
      if (res?.data?.already_pushed) {
        toast.info("Lead ini sudah terdaftar di Sales Pipeline");
      } else {
        const pipeName =
          salesPipelines.find((p) => p.id === resolvedTargetPipelineId)?.name || "Sales Pipeline";
        toast.success(
          salesPipelines.length >= 2
            ? `${lead.company_name} berhasil dikirim ke ${pipeName}`
            : `${lead.company_name} berhasil dikirim ke Sales Pipeline`
        );
      }
      onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Gagal mengirim lead ke Sales Pipeline");
    } finally {
      setPushingLeadId(null);
    }
  };

  const handleCreateLead = async (e) => {
    e.preventDefault();
    if (!leadForm.company_name.trim()) {
      toast.error("Nama perusahaan wajib diisi");
      return;
    }
    try {
      await api.post("/marketing/leads", {
        ...leadForm,
        estimated_value: Number(leadForm.estimated_value || 0),
      });
      toast.success("Lead marketing berhasil dicatat");
      setShowAddLead(false);
      setLeadForm({
        company_name: "",
        pic_name: "",
        phone: "",
        email: "",
        brand: data?.brands?.[0] || "ASLI e-KYC",
        source_channel: "google_ads",
        utm_campaign: "",
        estimated_value: "",
        quality: "qualified",
        notes: "",
      });
      onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Gagal menambahkan lead");
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip — Clean Single-Elevation Executive Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="card rounded-2xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between text-xs font-medium text-sub">
            <span>Total Ad Spend</span>
            <Wallet size={15} className="text-sub" />
          </div>
          <div className="mt-2 text-2xl font-extrabold tracking-tight text-ink tabular-nums">
            {formatIdrCompact(k.total_spend)}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-sub tabular-nums">
            <span>Budget Pacing {k.budget_pacing_pct || 0}%</span>
            <span className={k.budget_pacing_pct >= 88 ? "font-semibold text-rose-600 dark:text-rose-400" : "font-semibold text-emerald-600 dark:text-emerald-400"}>
              {formatIdrCompact(k.budget_allocated)}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full rounded-full bg-surface2 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${k.budget_pacing_pct >= 88 ? "bg-rose-500" : "bg-brand"}`}
              style={{ width: `${Math.min(100, k.budget_pacing_pct || 0)}%` }}
            />
          </div>
        </div>

        <div className="card rounded-2xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between text-xs font-medium text-sub">
            <span>Revenue & Blended ROAS</span>
            <TrendingUp size={15} className="text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold tracking-tight text-ink tabular-nums">
              {formatIdrCompact(k.combined_revenue)}
            </span>
            <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {k.blended_roas || 0}x ROAS
            </span>
          </div>
          <p className="mt-2 text-xs text-sub tabular-nums">
            Pipeline Sales aktif {formatIdrCompact(k.live_pipeline_value)} · {k.live_deals_count || 0} deal
          </p>
        </div>

        <div className="card rounded-2xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between text-xs font-medium text-sub">
            <span>Total Leads (MQL) & CPL</span>
            <Users size={15} className="text-blue-600 dark:text-blue-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold tracking-tight text-ink tabular-nums">
              {Number(k.total_leads || 0).toLocaleString("id-ID")}
            </span>
            <span className="text-xs font-semibold text-sub tabular-nums">
              Avg CPL {formatIdrCompact(k.avg_cpl)}
            </span>
          </div>
          <p className="mt-2 text-xs text-sub tabular-nums">
            CTR rata-rata {k.avg_ctr || 0}% · {formatCompactNumber(k.total_clicks)} klik iklan
          </p>
        </div>

        <div className="card rounded-2xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between text-xs font-medium text-sub">
            <span>Social Reach & Engagement</span>
            <Sparkles size={15} className="text-brand" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold tracking-tight text-ink tabular-nums">
              {formatCompactNumber(k.total_social_reach)}
            </span>
            <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {k.avg_er || 0}% ER
            </span>
          </div>
          <p className="mt-2 text-xs text-sub tabular-nums">
            {formatCompactNumber(k.total_followers)} total followers lintas platform
          </p>
        </div>
      </div>

      {/* Main Chart + Anomaly Watch */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 card rounded-2xl border border-border bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-ink">Tren Performa Marketing</h2>
              <p className="text-xs text-sub mt-0.5">
                {chartMetric === "leads"
                  ? "Pertumbuhan leads (MQL) & klik berdasarkan periode terpilih"
                  : "Perbandingan Revenue teratribusi (garis solid) vs Ad Spend (garis putus)"}
              </p>
            </div>
            <AppSelect
              value={chartMetric}
              onValueChange={setChartMetric}
              className="w-52 h-9 text-xs shrink-0"
              options={[
                { value: "revenue_spend", label: "Revenue vs Ad Spend" },
                { value: "leads", label: "Pertumbuhan Leads" },
              ]}
            />
          </div>

          <MarketingTrendChart series={data?.trend_series || []} metricMode={chartMetric} />

          <div className="mt-3 flex flex-wrap items-center gap-5 border-t border-border/70 pt-3 text-xs text-sub">
            {chartMetric === "leads" ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
                Total Leads (MQL)
              </span>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#FF5364]" />
                  Revenue Teratribusi
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
                  Ad Spend
                </span>
              </>
            )}
          </div>
        </div>

        {/* Anomaly & Health Alerts */}
        <div className="xl:col-span-4 card rounded-2xl border border-border bg-surface p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-base font-bold text-ink">Deteksi Anomali & Peringatan</h2>
              <p className="text-xs text-sub mt-0.5">Monitoring otomatis CPL, fatigue & SLA</p>
            </div>
            <span className="text-xs font-bold text-brand tabular-nums">
              {anomalies.length} alert
            </span>
          </div>

          {anomalies.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <CheckCircle2 size={28} className="text-emerald-500 mb-2" />
              <p className="text-sm font-semibold text-ink">Semua Metrik Sehat</p>
              <p className="text-xs text-sub mt-1">Tidak ada lonjakan CPL atau ad fatigue terdeteksi.</p>
            </div>
          ) : (
            <div className="divide-y divide-border/70 flex-1 overflow-y-auto max-h-[280px] pr-1">
              {anomalies.map((a) => (
                <div key={a.id} className="py-3 first:pt-1 last:pb-0">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      size={15}
                      className={`mt-0.5 shrink-0 ${
                        a.severity === "high" ? "text-rose-500" : "text-amber-500"
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-ink leading-snug">{a.title}</div>
                      <p className="text-xs text-sub mt-0.5 leading-relaxed">{a.detail}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Full-Funnel Attribution & Channel Comparison */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 card rounded-2xl border border-border bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-bold text-ink">Full-Funnel Marketing ke Sales Pipeline</h2>
              <p className="text-xs text-sub mt-0.5">
                Tersinkron langsung dengan data deal & Closed Won di Sales Pipeline
              </p>
            </div>
            {onOpenSales && (
              <button
                type="button"
                onClick={onOpenSales}
                className="btn-ghost h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                Buka Sales Pipeline
                <ArrowUpRight size={13} />
              </button>
            )}
          </div>

          <div className="space-y-3">
            {funnel.map((step, idx) => {
              const countNum = Number(step.count || 0);
              const widthPct = countNum > 0 ? Math.max(14, 100 - idx * 17) : 0;
              return (
                <div key={step.stage} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-ink">
                      {idx + 1}. {step.label}
                    </span>
                    <span className="font-bold text-ink tabular-nums">
                      {Number(step.count || 0).toLocaleString("id-ID")}
                      {step.value ? ` · ${formatIdrCompact(step.value)}` : ""}
                      {idx > 0 ? (
                        <span className="ml-2 font-medium text-sub">({step.rate_from_prev}% konv.)</span>
                      ) : null}
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-surface2 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${widthPct}%`,
                        backgroundColor: idx === funnel.length - 1 ? "#10B981" : "#FF5364",
                        opacity: 1 - idx * 0.12,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Channel Efficiency Breakdown */}
        <div className="xl:col-span-5 card rounded-2xl border border-border bg-surface p-5">
          <h2 className="text-base font-bold text-ink mb-1">Performa per Channel Iklan</h2>
          <p className="text-xs text-sub mb-4">Ringkasan Spend, Leads, CPL & ROAS lintas platform</p>
          <div className="divide-y divide-border/70">
            {channels.map((ch) => {
              const meta = AD_CHANNEL_META[ch.id] || { label: ch.label, dot: "#FF5364" };
              return (
                <div key={ch.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: meta.dot }} />
                      <span className="text-sm font-bold text-ink truncate">{ch.label}</span>
                    </div>
                    <div className="text-xs text-sub mt-0.5 tabular-nums">
                      Spend {formatIdrCompact(ch.spend)} · {ch.leads} leads · CTR {ch.ctr}%
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <div className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                      {ch.roas}x ROAS
                    </div>
                    <div className="text-xs text-sub">CPL {formatIdrCompact(ch.cpl)}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Marketing Leads -> 1-Click Push to Sales Pipeline */}
      <div className="card rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-bold text-ink">Antrean Lead Marketing & Handover ke Sales</h2>
            <p className="text-xs text-sub mt-0.5">
              Tandai kualitas MQL dan kirim 1-klik langsung menjadi deal baru di Sales Pipeline
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {Array.isArray(salesPipelines) && salesPipelines.length >= 2 && (
              <AppSelect
                value={resolvedTargetPipelineId}
                onValueChange={setTargetPipelineId}
                className="w-44 h-9 text-xs"
                options={salesPipelines.map((p) => ({
                  value: p.id,
                  label: `Tujuan: ${p.name}`,
                }))}
              />
            )}
            <AppSelect
              value={leadQualityFilter}
              onValueChange={setLeadQualityFilter}
              className="w-44 h-9 text-xs"
              options={[
                { value: "all", label: "Semua Kualitas Lead" },
                ...LEAD_QUALITY_OPTIONS,
              ]}
            />
            <button
              type="button"
              onClick={() => setShowAddLead(true)}
              className="btn-accent h-9 px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus size={14} />
              Catat Lead Baru
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-wide text-sub">
                <th className="py-2.5 pr-4">Perusahaan & PIC</th>
                <th className="py-2.5 px-3">Sumber / UTM</th>
                <th className="py-2.5 px-3 text-right">Estimasi Nilai</th>
                <th className="py-2.5 px-3">Kualitas Lead</th>
                <th className="py-2.5 pl-3 text-right">Integrasi Sales</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {leads.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sub">
                    Belum ada lead marketing pada filter ini.
                  </td>
                </tr>
              ) : (
                leads.map((lead) => {
                  const qMeta = LEAD_QUALITY_META[lead.quality] || LEAD_QUALITY_META.pending;
                  return (
                    <tr key={lead.id} className="hover:bg-surface2/50 transition-colors">
                      <td className="py-3 pr-4">
                        <div className="font-bold text-ink text-sm">{lead.company_name}</div>
                        <div className="text-sub mt-0.5">
                          {lead.pic_name || "-"} · {formatDateId(lead.created_at)}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-ink">
                          {SOURCE_CHANNEL_LABEL[lead.source_channel] || lead.source_channel}
                        </div>
                        <div className="text-sub truncate max-w-[180px]">
                          {lead.brand} · {lead.utm_campaign || "direct"}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-ink tabular-nums whitespace-nowrap">
                        {lead.estimated_value > 0 ? formatIdrCompact(lead.estimated_value) : "-"}
                      </td>
                      <td className="py-3 px-3">
                        <AppSelect
                          value={lead.quality}
                          onValueChange={(val) => handleQualityChange(lead.id, val)}
                          className={`w-36 h-8 text-xs ${qMeta.cls}`}
                          options={LEAD_QUALITY_OPTIONS}
                        />
                      </td>
                      <td className="py-3 pl-3 text-right whitespace-nowrap">
                        {lead.linked_deal_id ? (
                          <button
                            type="button"
                            onClick={() => onOpenSales?.(lead.linked_deal_pipeline_id)}
                            className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap"
                          >
                            <CheckCircle2 size={13} />
                            Sudah di Pipeline
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={pushingLeadId === lead.id}
                            onClick={() => handlePushToSales(lead)}
                            className="btn-ghost h-8 px-3 rounded-full border border-border text-xs font-semibold text-ink hover:border-brand hover:text-brand inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                          >
                            <Send size={12} />
                            {pushingLeadId === lead.id ? "Mengirim..." : "Kirim ke Sales"}
                            <ArrowRight size={12} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Lead Modal */}
      {showAddLead && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-surface p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-ink">Catat Lead Marketing Baru</h3>
              <button
                type="button"
                onClick={() => setShowAddLead(false)}
                className="btn-ghost h-8 px-2.5 rounded-full text-xs text-sub"
              >
                Tutup
              </button>
            </div>
            <form onSubmit={handleCreateLead} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Nama Perusahaan *</label>
                  <input
                    value={leadForm.company_name}
                    onChange={(e) => setLeadForm((f) => ({ ...f, company_name: e.target.value }))}
                    placeholder="Contoh: PT FinTech Nusantara"
                    className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Nama PIC Klien</label>
                  <input
                    value={leadForm.pic_name}
                    onChange={(e) => setLeadForm((f) => ({ ...f, pic_name: e.target.value }))}
                    placeholder="Nama & jabatan PIC"
                    className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Channel Sumber</label>
                  <AppSelect
                    value={leadForm.source_channel}
                    onValueChange={(v) => setLeadForm((f) => ({ ...f, source_channel: v }))}
                    className="w-full"
                    options={Object.entries(SOURCE_CHANNEL_LABEL).map(([value, label]) => ({ value, label }))}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Brand / Produk</label>
                  <AppSelect
                    value={leadForm.brand}
                    onValueChange={(v) => setLeadForm((f) => ({ ...f, brand: v }))}
                    className="w-full"
                    options={(data?.brands || []).map((b) => ({ value: b, label: b }))}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Estimasi Nilai Deal (Rp)</label>
                  <IdrCurrencyInput
                    value={leadForm.estimated_value}
                    onValueChange={(v) => setLeadForm((f) => ({ ...f, estimated_value: v }))}
                    placeholder="50.000.000"
                    className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">UTM Campaign</label>
                  <input
                    value={leadForm.utm_campaign}
                    onChange={(e) => setLeadForm((f) => ({ ...f, utm_campaign: e.target.value }))}
                    placeholder="q4_search_ekyc"
                    className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">No. HP / WhatsApp</label>
                  <input
                    value={leadForm.phone}
                    onChange={(e) => setLeadForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="0812..."
                    className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Email Klien</label>
                  <input
                    value={leadForm.email}
                    onChange={(e) => setLeadForm((f) => ({ ...f, email: e.target.value }))}
                    placeholder="nama@perusahaan.co.id"
                    className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-sub mb-1">Catatan Kualifikasi</label>
                <textarea
                  rows={2}
                  value={leadForm.notes}
                  onChange={(e) => setLeadForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="Kebutuhan klien, jumlah seat, atau permintaan demo..."
                  className="w-full rounded-xl border border-border bg-surface2 p-3 text-sm text-ink outline-none focus:border-brand"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddLead(false)}
                  className="btn-ghost h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="btn-accent h-9 px-4 rounded-full text-xs font-bold whitespace-nowrap shrink-0"
                >
                  Simpan Lead
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
