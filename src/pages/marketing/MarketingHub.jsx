import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BarChart3,
  CalendarDays,
  Globe,
  Instagram,
  Megaphone,
  Printer,
  Send,
  Sparkles,
  Target,
} from "lucide-react";
import { toast } from "sonner";
import { api, invalidateApiGetCache } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { useSmoothExpandWidth } from "../../lib/useSmoothExpandWidth";
import { ExpandWidthButton } from "../../components/common";
import { AppSelect } from "../../components/ui/select";
import MarketingOverviewTab from "./MarketingOverviewTab";
import {
  readCachedMarketingOverview,
  writeCachedMarketingOverview,
  clearCachedMarketingOverview,
} from "../../lib/marketingCache";
import { RANGE_OPTIONS, formatIdrCompact } from "./marketingUtils";

const MarketingPaidAdsTab = lazy(() => import("./MarketingPaidAdsTab"));
const MarketingSocialTab = lazy(() => import("./MarketingSocialTab"));
const MarketingContentTab = lazy(() => import("./MarketingContentTab"));
const MarketingGrowthOpsTab = lazy(() => import("./MarketingGrowthOpsTab"));

const SECTION_TABS = [
  { id: "overview", label: "Ringkasan & Funnel", icon: BarChart3 },
  { id: "paid_ads", label: "Paid Ads", icon: Target },
  { id: "social", label: "Social & IG", icon: Instagram },
  { id: "content", label: "Konten & Kalender", icon: CalendarDays },
  { id: "campaigns_kol", label: "Campaign & KOL", icon: Megaphone },
  { id: "seo_ops", label: "SEO, UTM & Operasional", icon: Globe },
];

function MarketingTabSkeleton() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 animate-skeleton-fade">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="h-32 rounded-2xl border border-border bg-surface animate-pulse" />
      ))}
    </div>
  );
}

export default function MarketingHub() {
  const { me, ws, canAccessMarketing, accessibleSalesPipelines = [], currentRoomSlug } = useApp();
  const navigate = useNavigate();
  const hasMarketingAccess = Boolean(canAccessMarketing);
  const currentUserId = me?.user_id || null;
  const { containerRef, wideLayout, toggleWideLayout } = useSmoothExpandWidth("circle_marketing_wide_layout");

  const [activeTab, setActiveTab] = useState("overview");
  const [range, setRange] = useState("4w");
  const [brand, setBrand] = useState("all");
  const [data, setData] = useState(() => readCachedMarketingOverview(currentUserId, "4w", "all"));
  const [loading, setLoading] = useState(() => !readCachedMarketingOverview(currentUserId, "4w", "all"));

  // Asli Assistant Pulse modal
  const [showPulseModal, setShowPulseModal] = useState(false);
  const [pulseRecipients, setPulseRecipients] = useState([]);
  const [pulseNote, setPulseNote] = useState("");
  const [pulseFreq, setPulseFreq] = useState("weekly");
  const [sendingPulse, setSendingPulse] = useState(false);

  const loadData = useCallback(
    async (silent = false, bypassCache = false) => {
      if (!hasMarketingAccess) {
        setLoading(false);
        return;
      }
      const cached = readCachedMarketingOverview(currentUserId, range, brand);
      if (cached && !silent) {
        setData(cached);
        setLoading(false);
      } else if (!silent && !cached) {
        setLoading(true);
      }
      if (bypassCache) {
        invalidateApiGetCache("/marketing");
      }
      try {
        const res = await api.get("/marketing/overview", {
          params: { range, brand },
        });
        if (res.data) {
          writeCachedMarketingOverview(res.data, currentUserId, range, brand);
          setData(res.data);
          if (res.data?.pulse_settings?.frequency) {
            setPulseFreq(res.data.pulse_settings.frequency);
          }
          if (Array.isArray(res.data?.pulse_settings?.recipient_ids) && res.data.pulse_settings.recipient_ids.length > 0) {
            setPulseRecipients(res.data.pulse_settings.recipient_ids);
          } else if (me?.user_id && pulseRecipients.length === 0) {
            setPulseRecipients([me.user_id]);
          }
        }
      } catch (err) {
        if (!silent && !cached && err?.response?.status !== 403) {
          toast.error("Gagal memuat data Marketing Hub");
        }
      } finally {
        setLoading(false);
      }
    },
      [range, brand, hasMarketingAccess, currentUserId] // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    const cached = readCachedMarketingOverview(currentUserId, range, brand);
    loadData(Boolean(cached), false);
  }, [loadData, currentUserId, range, brand]);

  // Idle-prewarm secondary tab chunks right after Marketing Hub opens so tab switching is 0ms
  useEffect(() => {
    if (!hasMarketingAccess) return undefined;
    const timer = setTimeout(() => {
      import("./MarketingPaidAdsTab").catch(() => {});
      import("./MarketingSocialTab").catch(() => {});
      import("./MarketingContentTab").catch(() => {});
      import("./MarketingGrowthOpsTab").catch(() => {});
    }, 300);
    return () => clearTimeout(timer);
  }, [hasMarketingAccess]);

  // Listen to live workspace websocket updates
  useEffect(() => {
    if (!hasMarketingAccess) return;
    const onWs = (e) => {
      const t = e?.detail?.type;
      if (t === "marketing:changed" || t === "sales:changed" || t === "tasks:changed") {
        clearCachedMarketingOverview(currentUserId);
        loadData(true, true);
      }
    };
    window.addEventListener("circle:ws", onWs);
    return () => window.removeEventListener("circle:ws", onWs);
  }, [loadData, hasMarketingAccess, currentUserId]);

  if (!hasMarketingAccess) {
    const dashPath = currentRoomSlug ? `/w/${currentRoomSlug}` : "/";
    const prefix = currentRoomSlug ? `/w/${currentRoomSlug}` : "";
    const moduleDisabled = ws?.marketing_enabled === false;
    const isAdminUser = me?.role === "super_admin" || me?.role === "workspace_admin";
    return (
      <div className="flex min-h-[65vh] items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 text-center shadow-sm">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-brand/10 text-brand">
            <Megaphone size={20} />
          </div>
          <h2 className="text-base font-bold text-ink">
            {moduleDisabled
              ? "Modul Marketing Hub Sedang Dinonaktifkan"
              : "Akses Khusus Marketing Hub"}
          </h2>
          <p className="mt-1.5 text-sm text-sub">
            {moduleDisabled
              ? "Modul Marketing Hub belum diaktifkan di workspace ini. Super Admin dapat mengaktifkannya kapan saja melalui Pengaturan Workspace."
              : "Fitur Marketing Hub hanya dapat diakses oleh anggota tim yang telah diberikan izin di Pengaturan → Akses Fitur Khusus."}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => navigate(dashPath, { replace: true })}
              className="btn-accent h-9 rounded-full px-5 text-xs font-bold"
            >
              Kembali ke Dashboard
            </button>
            {(moduleDisabled ? me?.role === "super_admin" : isAdminUser) && (
              <button
                type="button"
                onClick={() => navigate(`${prefix}/settings?tab=features`)}
                className="btn-ghost h-9 rounded-full border border-border px-4 text-xs font-bold text-ink"
              >
                Kelola Akses di Pengaturan
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const handleOpenSales = (targetPipelineId) => {
    const prefix = currentRoomSlug ? `/w/${currentRoomSlug}` : "";
    const qs =
      targetPipelineId && targetPipelineId !== "default"
        ? `?pipeline=${encodeURIComponent(targetPipelineId)}`
        : "";
    navigate(`${prefix}/sales${qs}`);
  };

  const togglePulseRecipient = (uid) => {
    setPulseRecipients((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSendPulse = async (e) => {
    e.preventDefault();
    if (pulseRecipients.length === 0) {
      toast.error("Pilih minimal 1 penerima laporan");
      return;
    }
    setSendingPulse(true);
    try {
      await api.patch("/marketing/pulse-settings", {
        frequency: pulseFreq,
        recipient_ids: pulseRecipients,
      });
      const res = await api.post("/marketing/pulse/send", {
        range,
        brand,
        recipient_ids: pulseRecipients,
        note: pulseNote,
      });
      toast.success(`Marketing Pulse terkirim via Asli Assistant ke ${res.data.sent_count} penerima`);
      setShowPulseModal(false);
      setPulseNote("");
      loadData(true, true);
    } catch {
      toast.error("Gagal mengirim Marketing Pulse");
    } finally {
      setSendingPulse(false);
    }
  };

  const handlePrintReport = () => {
    window.print();
  };

  const brandOptions = [
    { value: "all", label: "Semua Brand" },
    ...((data?.brands || []).map((b) => ({ value: b, label: b }))),
  ];

  const users = data?.workspace_users || [];

  return (
    <div
      ref={containerRef}
      data-wide={wideLayout ? "true" : "false"}
      className="expandable-page-container mx-auto w-full min-w-0 overflow-x-clip px-3.5 py-4 sm:px-6 sm:py-6 lg:px-10 lg:py-10 space-y-5 animate-crossfade"
      data-testid="marketing-hub-page"
    >
      {/* Unified Header Bar */}
      <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand/10 text-brand shrink-0">
              <Megaphone size={19} />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-ink truncate">
                Marketing Hub
              </h1>
              <p className="text-xs text-sub truncate">
                Analitik Paid Ads, Instagram & Sosmed, Kalender Konten, KOL CRM, SEO & Atribusi Sales dalam satu pusat kendali
              </p>
            </div>
          </div>
        </div>

        {/* Standardized Controls — Strictly Single-Line */}
        <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
          <AppSelect
            value={brand}
            onValueChange={setBrand}
            className="w-40 sm:w-44 h-9 text-xs"
            options={brandOptions}
          />
          <AppSelect
            value={range}
            onValueChange={setRange}
            className="w-40 sm:w-44 h-9 text-xs"
            options={RANGE_OPTIONS}
          />
          <ExpandWidthButton
            wideLayout={wideLayout}
            onToggle={toggleWideLayout}
            testid="marketing-expand-width-btn"
          />
          <button
            type="button"
            onClick={handlePrintReport}
            className="btn-ghost h-9 px-3.5 rounded-full border border-border text-xs font-semibold text-ink inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Printer size={14} />
            Cetak Laporan
          </button>
          <button
            type="button"
            onClick={() => setShowPulseModal(true)}
            className="btn-accent h-9 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Sparkles size={14} />
            Kirim Pulse ke Atasan
          </button>
        </div>
      </header>

      {/* Single-Line Section Navigation Tabs */}
      <nav
        aria-label="Navigasi Marketing Hub"
        className="flex items-center gap-1 overflow-x-auto border-b border-border pb-2.5 no-scrollbar print:hidden"
      >
        {SECTION_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`h-9 px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? "bg-brand text-white shadow-xs"
                  : "text-sub hover:bg-surface2 hover:text-ink"
              }`}
            >
              <Icon size={14} />
              <span>{tab.label}</span>
              {tab.id === "content" && Number(data?.kpis?.pending_approvals || 0) > 0 && (
                <span
                  className={`ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums leading-none ${
                    active ? "bg-white/25 text-white" : "bg-brand/15 text-brand"
                  }`}
                >
                  {data.kpis.pending_approvals}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Content Area */}
      {loading && !data ? (
        <MarketingTabSkeleton />
      ) : (
        <Suspense fallback={<MarketingTabSkeleton />}>
          {activeTab === "overview" && (
            <MarketingOverviewTab
              data={data}
              salesPipelines={accessibleSalesPipelines}
              onRefresh={() => loadData(true, true)}
              onOpenSales={handleOpenSales}
            />
          )}
          {activeTab === "paid_ads" && (
            <MarketingPaidAdsTab data={data} onRefresh={() => loadData(true, true)} />
          )}
          {activeTab === "social" && (
            <MarketingSocialTab data={data} onRefresh={() => loadData(true, true)} />
          )}
          {activeTab === "content" && (
            <MarketingContentTab data={data} onRefresh={() => loadData(true, true)} />
          )}
          {activeTab === "campaigns_kol" && (
            <MarketingGrowthOpsTab
              mode="campaigns_kol"
              data={data}
              onRefresh={() => loadData(true, true)}
            />
          )}
          {activeTab === "seo_ops" && (
            <MarketingGrowthOpsTab
              mode="seo_ops"
              data={data}
              onRefresh={() => loadData(true, true)}
            />
          )}
        </Suspense>
      )}

      {/* Asli Assistant Marketing Pulse Modal */}
      {showPulseModal && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-surface p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Sparkles size={17} className="text-brand" />
                <h3 className="text-base font-bold text-ink">Kirim Marketing Pulse via Asli Assistant</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPulseModal(false)}
                className="btn-ghost h-8 px-2.5 rounded-full text-xs text-sub"
              >
                Tutup
              </button>
            </div>

            <p className="text-xs text-sub mb-4">
              Ringkasan eksekutif (Spend {formatIdrCompact(data?.kpis?.total_spend)}, Blended ROAS{" "}
              {data?.kpis?.blended_roas || 0}x, {data?.kpis?.total_leads || 0} leads & alert anomali) akan dikirim langsung ke chat Asli Assistant penerima.
            </p>

            <form onSubmit={handleSendPulse} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-sub mb-1">Frekuensi Pengiriman Otomatis</label>
                <AppSelect
                  value={pulseFreq}
                  onValueChange={setPulseFreq}
                  className="w-full"
                  options={[
                    { value: "daily", label: "Harian (Setiap 09:00 WIB)" },
                    { value: "weekly", label: "Mingguan (Setiap Senin 09:00 WIB)" },
                    { value: "manual", label: "Manual Saja" },
                  ]}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-sub mb-1.5">
                  Pilih Penerima ({pulseRecipients.length} dipilih)
                </label>
                <div className="max-h-40 overflow-y-auto rounded-xl border border-border bg-surface2/50 divide-y divide-border/60">
                  {users.map((u) => {
                    const checked = pulseRecipients.includes(u.user_id);
                    return (
                      <label
                        key={u.user_id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs cursor-pointer hover:bg-surface2"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-ink truncate">{u.name}</div>
                          <div className="text-[11px] text-sub truncate">{u.department || u.role}</div>
                        </div>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePulseRecipient(u.user_id)}
                          className="h-4 w-4 accent-[#FF5364] rounded cursor-pointer"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-sub mb-1">Catatan Tambahan (Opsional)</label>
                <textarea
                  rows={2}
                  value={pulseNote}
                  onChange={(e) => setPulseNote(e.target.value)}
                  placeholder="Highlight rencana aksi atau kebutuhan approval budget..."
                  className="w-full rounded-xl border border-border bg-surface2 p-3 text-sm text-ink outline-none focus:border-brand"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowPulseModal(false)}
                  className="btn-ghost h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={sendingPulse}
                  className="btn-accent h-9 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Send size={13} />
                  {sendingPulse ? "Mengirim..." : "Kirim Pulse Sekarang"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
