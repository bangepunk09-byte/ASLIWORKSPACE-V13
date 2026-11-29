import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import axios from "axios";
import {
  CheckCircle2,
  XCircle,
  MessageSquare,
  Calendar,
  Briefcase,
  Building2,
  Calculator,
  Loader2,
  AlertCircle,
  ArrowUpRight,
  ArrowDownRight,
  SlidersHorizontal,
} from "lucide-react";
import { toast } from "sonner";
import {
  EMPLOYMENT_LABELS,
  formatRupiah,
  parseCurrencyInput,
  formatShortDateId,
} from "../../lib/hrUtils";

function pctDiff(target, base) {
  if (!base || base <= 0) return null;
  return ((target - base) / base) * 100;
}

function fmtSignedPct(val) {
  if (val === null || !Number.isFinite(val)) return "—";
  const rounded = Math.round(val * 10) / 10;
  return `${rounded >= 0 ? "+" : ""}${rounded}%`;
}

function fmtSignedRp(diff) {
  if (!Number.isFinite(diff) || diff === 0) return "Rp 0";
  const abs = formatRupiah(Math.abs(diff));
  return diff > 0 ? `+${abs}` : `-${abs}`;
}

export default function PublicOfferingPage() {
  const { token } = useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [offering, setOffering] = useState(null);
  const [workspace, setWorkspace] = useState(null);

  const [periodMode, setPeriodMode] = useState("monthly"); // "monthly" | "annual"
  const [simAmount, setSimAmount] = useState(0);
  const [actionMode, setActionMode] = useState(null); // "accept" | "negotiate" | "decline"
  const [feedback, setFeedback] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!token) {
      setError("Tautan offering tidak valid.");
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    axios
      .get(`/api/public/offerings/${encodeURIComponent(token)}`)
      .then((res) => {
        if (cancelled) return;
        const off = res.data?.offering;
        setOffering(off);
        setWorkspace(res.data?.workspace || { name: "ASLI Workspace" });
        setSimAmount(Number(off?.offered_total_salary || off?.offered_base_salary || 0));
        setError("");
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err?.response?.data?.detail || "Offering tidak ditemukan atau sudah tidak berlaku.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const multiplier = periodMode === "annual" ? 13 : 1;

  const prevSalary = Number(offering?.previous_salary || 0);
  const expectedSalary = Number(offering?.expected_salary || 0);
  const baseSalary = Number(offering?.offered_base_salary || 0);
  const allowances = Array.isArray(offering?.allowances) ? offering.allowances : [];
  const totalAllowances = allowances.reduce((sum, a) => sum + (Number(a.amount) || 0), 0);
  const offeredTotal = Number(offering?.offered_total_salary || baseSalary + totalAllowances);

  const dispPrev = prevSalary * multiplier;
  const dispExp = expectedSalary * multiplier;
  const dispOffered = offeredTotal * multiplier;
  const maxBar = Math.max(dispPrev, dispExp, dispOffered, simAmount * multiplier, 1);

  const diffVsPrev = offeredTotal - prevSalary;
  const pctVsPrev = pctDiff(offeredTotal, prevSalary);
  const diffVsExp = offeredTotal - expectedSalary;
  const pctVsExp = pctDiff(offeredTotal, expectedSalary);

  const simMin = useMemo(() => {
    const floor = Math.min(prevSalary || offeredTotal, offeredTotal) * 0.8;
    return Math.max(1000000, Math.round(floor / 100000) * 100000);
  }, [prevSalary, offeredTotal]);

  const simMax = useMemo(() => {
    const ceil = Math.max(expectedSalary || offeredTotal, offeredTotal) * 1.4;
    return Math.max(simMin + 5000000, Math.round(ceil / 100000) * 100000);
  }, [expectedSalary, offeredTotal, simMin]);

  const handleRespond = async (action) => {
    if (!token || submitting) return;
    if (action === "negotiate" && (!simAmount || simAmount <= 0)) {
      toast.error("Masukkan nominal counter-offer bulanan yang diharapkan.");
      return;
    }
    setSubmitting(true);
    try {
      const { data } = await axios.post(`/api/public/offerings/${encodeURIComponent(token)}/respond`, {
        action,
        counter_offer_amount: action === "negotiate" ? Number(simAmount) : undefined,
        feedback: feedback.trim(),
      });
      if (data?.offering) {
        setOffering(data.offering);
      }
      setActionMode(null);
      toast.success(
        action === "accept"
          ? "Terima kasih! Konfirmasi penerimaan offering Anda telah dikirim ke tim HR."
          : action === "negotiate"
          ? "Pengajuan negosiasi Anda telah dikirim ke tim HR."
          : "Respon penolakan Anda telah dicatat."
      );
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Gagal mengirim respon. Silakan coba lagi.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
        <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-600 dark:text-slate-300">
          <Loader2 size={18} className="animate-spin text-rose-500" />
          <span>Memuat Offering Letter...</span>
        </div>
      </div>
    );
  }

  if (error || !offering) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-rose-500/10 text-rose-600">
            <AlertCircle size={24} />
          </div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Offering Tidak Tersedia</h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{error}</p>
        </div>
      </div>
    );
  }

  const isFinalized = offering.status === "accepted" || offering.status === "declined";

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-8 px-4 sm:px-6 lg:py-12" data-testid="public-offering-page">
      <div className="mx-auto max-w-3xl space-y-5">
        {/* Top Letterhead */}
        <header className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-rose-600">
                {workspace?.brand_name || workspace?.name || "ASLI Workspace"} · Offering Letter
              </p>
              <h1 className="mt-1.5 text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                Halo, {offering.candidate_name}
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Kami dengan senang hati mengajukan penawaran kerja resmi untuk posisi{" "}
                <strong className="text-slate-900 dark:text-white">{offering.position}</strong>.
              </p>
            </div>
            <div className="text-left sm:text-right text-xs text-slate-500 dark:text-slate-400 space-y-1 tabular-nums">
              {offering.expires_at && (
                <p>
                  Berlaku s/d <strong className="text-slate-800 dark:text-slate-200">{formatShortDateId(offering.expires_at)}</strong>
                </p>
              )}
              <p className="font-semibold text-slate-700 dark:text-slate-300">
                Status:{" "}
                {offering.status === "accepted"
                  ? "Diterima"
                  : offering.status === "negotiating"
                  ? "Dalam Negosiasi"
                  : offering.status === "declined"
                  ? "Ditolak"
                  : "Menunggu Respon Anda"}
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="flex items-start gap-2.5">
              <Briefcase size={15} className="mt-0.5 text-slate-400 shrink-0" />
              <div>
                <p className="text-slate-500 dark:text-slate-400">Posisi & Status</p>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {offering.position} · {EMPLOYMENT_LABELS[offering.employment_status] || offering.employment_status}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Building2 size={15} className="mt-0.5 text-slate-400 shrink-0" />
              <div>
                <p className="text-slate-500 dark:text-slate-400">Divisi</p>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5">{offering.department || "Umum"}</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Calendar size={15} className="mt-0.5 text-slate-400 shrink-0" />
              <div>
                <p className="text-slate-500 dark:text-slate-400">Rencana Mulai Kerja</p>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {offering.start_date ? formatShortDateId(offering.start_date) : "Disepakati bersama"}
                </p>
              </div>
            </div>
          </div>
        </header>

        {/* Interactive Salary Comparison Box */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Calculator size={17} className="text-rose-600" />
                <span>Perbandingan Kompensasi Interaktif</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Bandingkan gaji sebelumnya, ekspektasi Anda, dan paket penawaran kami secara transparan.
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setPeriodMode("monthly")}
                className={`rounded-lg px-3 py-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  periodMode === "monthly"
                    ? "bg-rose-600 text-white"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
                }`}
              >
                Bulanan
              </button>
              <button
                type="button"
                onClick={() => setPeriodMode("annual")}
                className={`rounded-lg px-3 py-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  periodMode === "annual"
                    ? "bg-rose-600 text-white"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
                }`}
              >
                Tahunan + THR (13x)
              </button>
            </div>
          </div>

          {/* 3-Column Comparison Bars */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Gaji Sebelumnya</p>
              <p className="mt-1.5 text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {formatRupiah(dispPrev)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {periodMode === "annual" ? "Estimasi 13 bulan" : "Per bulan"}
              </p>
              <div className="mt-3 h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-slate-400 transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.round((dispPrev / maxBar) * 100))}%` }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Ekspektasi Anda</p>
              <p className="mt-1.5 text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {formatRupiah(dispExp)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {periodMode === "annual" ? "Estimasi 13 bulan" : "Per bulan"}
              </p>
              <div className="mt-3 h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-amber-500 transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.round((dispExp / maxBar) * 100))}%` }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/25 p-4">
              <p className="text-xs font-bold text-rose-600 dark:text-rose-400">Penawaran Kami</p>
              <p className="mt-1.5 text-xl font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">
                {formatRupiah(dispOffered)}
              </p>
              <p className="mt-0.5 text-[11px] text-rose-700/70 dark:text-rose-300/70">
                {periodMode === "annual" ? "Termasuk 1x THR (13 bulan)" : "Total Take-Home Gross / bulan"}
              </p>
              <div className="mt-3 h-2 w-full rounded-full bg-rose-200/70 dark:bg-rose-900/50 overflow-hidden">
                <div
                  className="h-full rounded-full bg-rose-600 transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.round((dispOffered / maxBar) * 100))}%` }}
                />
              </div>
            </div>
          </div>

          {/* Delta Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-4 py-3">
              <span className="text-slate-600 dark:text-slate-300">Selisih vs Gaji Sebelumnya</span>
              <span
                className={`inline-flex items-center gap-1 font-bold tabular-nums ${
                  diffVsPrev >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                }`}
              >
                {diffVsPrev >= 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                {fmtSignedRp(diffVsPrev * multiplier)} ({fmtSignedPct(pctVsPrev)})
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-4 py-3">
              <span className="text-slate-600 dark:text-slate-300">Selisih vs Ekspektasi Anda</span>
              <span
                className={`inline-flex items-center gap-1 font-bold tabular-nums ${
                  diffVsExp >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"
                }`}
              >
                {diffVsExp >= 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                {fmtSignedRp(diffVsExp * multiplier)} ({fmtSignedPct(pctVsExp)})
              </span>
            </div>
          </div>

          {/* Itemized Breakdown */}
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-2 text-sm">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Rincian Paket Penawaran ({periodMode === "annual" ? "Tahunan 13x" : "Bulanan"})
            </p>
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800/70">
              <span className="text-slate-600 dark:text-slate-300">Gaji Pokok</span>
              <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                {formatRupiah(baseSalary * multiplier)}
              </span>
            </div>
            {allowances.map((a, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800/70"
              >
                <span className="text-slate-600 dark:text-slate-300">{a.label}</span>
                <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                  {formatRupiah((Number(a.amount) || 0) * multiplier)}
                </span>
              </div>
            ))}
            <div className="flex items-center justify-between pt-2 text-base font-extrabold">
              <span className="text-slate-900 dark:text-white">Total Kompensasi</span>
              <span className="text-rose-600 dark:text-rose-400 tabular-nums">{formatRupiah(dispOffered)}</span>
            </div>
          </div>

          {offering.notes && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
              <p className="font-bold text-slate-900 dark:text-white mb-1">Catatan & Benefit Tambahan</p>
              {offering.notes}
            </div>
          )}
        </section>

        {/* Interactive Counter-Offer Simulator + Response Box */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-2">
            <SlidersHorizontal size={16} className="text-rose-600" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Simulasi & Respon Penawaran
            </h2>
          </div>

          {isFinalized ? (
            <div
              className={`rounded-xl border p-4 text-sm ${
                offering.status === "accepted"
                  ? "border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200"
                  : "border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200"
              }`}
            >
              <p className="font-bold flex items-center gap-2">
                {offering.status === "accepted" ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                <span>
                  {offering.status === "accepted"
                    ? "Anda telah menyetujui penawaran kerja ini."
                    : "Anda telah menolak penawaran kerja ini."}
                </span>
              </p>
              {offering.candidate_feedback && (
                <p className="mt-1.5 text-xs opacity-90">Catatan Anda: {offering.candidate_feedback}</p>
              )}
              <p className="mt-2 text-xs opacity-75">
                Tim HR {workspace?.name || ""} telah menerima notifikasi respon Anda.
              </p>
            </div>
          ) : (
            <>
              {offering.status === "negotiating" && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 text-xs text-amber-900 dark:text-amber-200">
                  <strong>Pengajuan negosiasi tercatat:</strong> Anda mengajukan{" "}
                  <span className="font-bold tabular-nums">{formatRupiah(offering.counter_offer_amount)}</span> / bulan.
                  Tim HR sedang meninjau; Anda masih bisa memperbarui simulasi atau menyetujui penawaran awal di bawah ini.
                </div>
              )}

              {/* Counter-Offer Interactive Calculator */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Simulasi Nominal Take-Home Bulanan Anda
                  </label>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-400">Rp</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={simAmount ? simAmount.toLocaleString("id-ID") : ""}
                      onChange={(e) => setSimAmount(parseCurrencyInput(e.target.value))}
                      className="h-9 w-40 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-right text-sm font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:border-rose-500"
                      data-testid="public-offer-sim-input"
                    />
                  </div>
                </div>

                <input
                  type="range"
                  min={simMin}
                  max={simMax}
                  step={100000}
                  value={Math.min(simMax, Math.max(simMin, simAmount || offeredTotal))}
                  onChange={(e) => setSimAmount(Number(e.target.value))}
                  className="w-full accent-rose-600 cursor-pointer"
                />

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] tabular-nums">
                  <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2">
                    <span className="block text-slate-500">vs Penawaran Kami</span>
                    <strong className="text-slate-900 dark:text-white">
                      {fmtSignedRp(simAmount - offeredTotal)} ({fmtSignedPct(pctDiff(simAmount, offeredTotal))})
                    </strong>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2">
                    <span className="block text-slate-500">vs Gaji Sebelumnya</span>
                    <strong className="text-slate-900 dark:text-white">
                      {fmtSignedRp(simAmount - prevSalary)} ({fmtSignedPct(pctDiff(simAmount, prevSalary))})
                    </strong>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2">
                    <span className="block text-slate-500">Estimasi Tahunan (13x)</span>
                    <strong className="text-rose-600 dark:text-rose-400">
                      {formatRupiah(simAmount * 13)}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setActionMode("accept")}
                  className={`inline-flex h-11 flex-1 min-w-[160px] items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    actionMode === "accept"
                      ? "bg-emerald-600 text-white"
                      : "bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 hover:bg-emerald-600 hover:text-white"
                  }`}
                  data-testid="public-offer-accept-btn"
                >
                  <CheckCircle2 size={15} />
                  <span>Terima Offering</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setActionMode("negotiate")}
                  className={`inline-flex h-11 flex-1 min-w-[160px] items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    actionMode === "negotiate"
                      ? "bg-amber-600 text-white"
                      : "bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 hover:bg-amber-600 hover:text-white"
                  }`}
                  data-testid="public-offer-negotiate-btn"
                >
                  <MessageSquare size={15} />
                  <span>Ajukan Negosiasi</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setActionMode("decline")}
                  className={`inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    actionMode === "decline"
                      ? "bg-rose-600 text-white"
                      : "border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-rose-300 hover:text-rose-600"
                  }`}
                  data-testid="public-offer-decline-btn"
                >
                  <XCircle size={15} />
                  <span>Tolak</span>
                </button>
              </div>

              {actionMode && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    {actionMode === "accept"
                      ? `Konfirmasi Terima Penawaran (${formatRupiah(offeredTotal)} / bulan)`
                      : actionMode === "negotiate"
                      ? `Kirim Counter-Offer Sebesar ${formatRupiah(simAmount)} / bulan`
                      : "Konfirmasi Penolakan Offering"}
                  </p>
                  <textarea
                    rows={3}
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                    placeholder={
                      actionMode === "accept"
                        ? "Tambahkan pesan atau konfirmasi tanggal mulai kerja (opsional)..."
                        : actionMode === "negotiate"
                        ? "Jelaskan pertimbangan atau komponen yang ingin didiskusikan dengan tim HR..."
                        : "Alasan penolakan (opsional)..."
                    }
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-xs text-slate-900 dark:text-white outline-none focus:border-rose-500 resize-none"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setActionMode(null)}
                      className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleRespond(actionMode)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      data-testid="public-offer-submit-response-btn"
                    >
                      {submitting && <Loader2 size={13} className="animate-spin" />}
                      <span>Kirim Respon Sekarang</span>
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
