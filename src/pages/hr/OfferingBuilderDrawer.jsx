import { useEffect, useMemo, useState } from "react";
import {
  Send,
  Copy,
  Check,
  Plus,
  Trash2,
  ExternalLink,
  Mail,
  Calculator,
  Calendar,
  AlertTriangle,
  Loader2,
  Sparkles,
  CheckCircle2,
  Clock,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "../../lib/api";
import { getGmailAccessToken, googleGmailOAuthSignIn, clearGmailAuth } from "../../lib/auth";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "../../components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "../../components/ui/dialog";
import { AppSelect } from "../../components/ui/select";
import { DatePicker } from "../../components/ui/date-picker";
import {
  EMPLOYMENT_OPTIONS,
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

export default function OfferingBuilderDrawer({
  open,
  onOpenChange,
  candidate,
  divisions = [],
  existingOfferings = [],
  onOfferingUpdated,
}) {
  const latestOffer = useMemo(() => {
    if (!Array.isArray(existingOfferings) || !existingOfferings.length) return null;
    return existingOfferings[0];
  }, [existingOfferings]);

  const [form, setForm] = useState({
    position: "",
    department: "",
    employment_status: "Probation",
    previous_salary: "",
    expected_salary: "",
    offered_base_salary: "",
    allowances: [],
    start_date: "",
    expires_at: "",
    notes: "",
  });
  const [periodMode, setPeriodMode] = useState("monthly"); // "monthly" | "annual"
  const [saving, setSaving] = useState(false);
  const [activeOffering, setActiveOffering] = useState(null);
  const [copiedToken, setCopiedToken] = useState(false);

  // Explicit Gmail send confirmation modal state
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [customSubject, setCustomSubject] = useState("");

  useEffect(() => {
    if (!open || !candidate) return;
    const baseOffer = latestOffer;
    const defaultExpiry = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    setActiveOffering(baseOffer || null);
    setForm({
      position: baseOffer?.position || candidate.position || "",
      department: baseOffer?.department || candidate.department || divisions[0] || "General",
      employment_status: baseOffer?.employment_status || "Probation",
      previous_salary: baseOffer?.previous_salary ?? candidate.previous_salary ?? 0,
      expected_salary: baseOffer?.expected_salary ?? candidate.expected_salary ?? 0,
      offered_base_salary:
        baseOffer?.offered_base_salary ??
        (candidate.expected_salary ? Math.round(Number(candidate.expected_salary)) : 0),
      allowances: Array.isArray(baseOffer?.allowances)
        ? baseOffer.allowances.map((a) => ({ label: a.label || "", amount: Number(a.amount) || 0 }))
        : [
            { label: "Tunjangan Transport", amount: 0 },
            { label: "Tunjangan Makan", amount: 0 },
          ],
      start_date: baseOffer?.start_date || "",
      expires_at: baseOffer?.expires_at || defaultExpiry,
      notes: baseOffer?.notes || "",
    });
    setCustomSubject(`Penawaran Kerja (Offering Letter) — ${baseOffer?.position || candidate.position || "Posisi Baru"}`);
  }, [open, candidate, latestOffer, divisions]);

  const prevSalary = Number(form.previous_salary) || 0;
  const expectedSalary = Number(form.expected_salary) || 0;
  const baseSalary = Number(form.offered_base_salary) || 0;
  const totalAllowances = useMemo(
    () => (form.allowances || []).reduce((acc, a) => acc + (Number(a.amount) || 0), 0),
    [form.allowances]
  );
  const offeredTotal = baseSalary + totalAllowances;

  const multiplier = periodMode === "annual" ? 13 : 1;
  const dispPrev = prevSalary * multiplier;
  const dispExpected = expectedSalary * multiplier;
  const dispOffered = offeredTotal * multiplier;

  const diffVsPrev = offeredTotal - prevSalary;
  const pctVsPrev = pctDiff(offeredTotal, prevSalary);
  const diffVsExp = offeredTotal - expectedSalary;
  const pctVsExp = pctDiff(offeredTotal, expectedSalary);

  const maxBar = Math.max(dispPrev, dispExpected, dispOffered, 1);

  const offerUrl = useMemo(() => {
    if (!activeOffering?.token || typeof window === "undefined") return "";
    return `${window.location.origin}/offer/${activeOffering.token}`;
  }, [activeOffering?.token]);

  const addAllowance = () => {
    setForm((prev) => ({
      ...prev,
      allowances: [...(prev.allowances || []), { label: "", amount: 0 }],
    }));
  };

  const updateAllowance = (idx, field, val) => {
    setForm((prev) => ({
      ...prev,
      allowances: (prev.allowances || []).map((item, i) =>
        i === idx
          ? { ...item, [field]: field === "amount" ? parseCurrencyInput(val) : val }
          : item
      ),
    }));
  };

  const removeAllowance = (idx) => {
    setForm((prev) => ({
      ...prev,
      allowances: (prev.allowances || []).filter((_, i) => i !== idx),
    }));
  };

  const handleSaveDraft = async ({ openConfirmAfter = false } = {}) => {
    if (!candidate?.id) return null;
    if (baseSalary <= 0) {
      toast.error("Masukkan nominal gaji pokok yang ditawarkan terlebih dahulu.");
      return null;
    }
    setSaving(true);
    try {
      const payload = {
        position: form.position.trim() || candidate.position,
        department: form.department || candidate.department,
        employment_status: form.employment_status,
        previous_salary: prevSalary,
        expected_salary: expectedSalary,
        offered_base_salary: baseSalary,
        allowances: (form.allowances || [])
          .filter((a) => String(a.label || "").trim() && Number(a.amount) > 0)
          .map((a) => ({ label: String(a.label).trim(), amount: Number(a.amount) })),
        start_date: form.start_date || null,
        expires_at: form.expires_at || null,
        notes: form.notes || "",
      };
      const { data } = await api.post(`/hr/candidates/${candidate.id}/offerings`, payload);
      const created = data?.offering;
      if (created) {
        setActiveOffering(created);
        onOfferingUpdated?.();
        if (!openConfirmAfter) {
          toast.success("Paket offering disimpan & tautan interaktif siap digunakan.");
        } else {
          setCustomSubject(`Penawaran Kerja (Offering Letter) — ${created.position || candidate.position}`);
          setConfirmSendOpen(true);
        }
        return created;
      }
      return null;
    } catch (err) {
      toast.error(errMsg(err, "Gagal menyimpan offering"));
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleCopyLink = async () => {
    let targetOffer = activeOffering;
    if (!targetOffer?.token) {
      targetOffer = await handleSaveDraft({ openConfirmAfter: false });
    }
    if (!targetOffer?.token) return;
    const url = `${window.location.origin}/offer/${targetOffer.token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(true);
      toast.success("Tautan Offering interaktif disalin ke clipboard.");
      setTimeout(() => setCopiedToken(false), 2000);
    } catch {
      toast.error("Gagal menyalin tautan.");
    }
  };

  const handleOpenSendConfirmation = async () => {
    if (!candidate?.email || !String(candidate.email).includes("@")) {
      toast.error("Kandidat belum memiliki alamat email yang valid. Lengkapi email kandidat terlebih dahulu.");
      return;
    }
    // Always save latest edits as a fresh offering snapshot before confirming send
    await handleSaveDraft({ openConfirmAfter: true });
  };

  const handleConfirmSendGmail = async () => {
    if (!activeOffering?.id || sendingEmail) return;
    setSendingEmail(true);
    try {
      let gmailToken = getGmailAccessToken();
      if (!gmailToken) {
        toast.info("Menghubungkan akun Gmail Anda untuk mengirim email offering...");
        const authRes = await googleGmailOAuthSignIn();
        gmailToken = authRes?.accessToken || getGmailAccessToken();
      }
      if (!gmailToken) {
        toast.error("Izin Gmail diperlukan untuk mengirim email offering.");
        setSendingEmail(false);
        return;
      }

      const sendWithToken = async (token) => {
        return api.post(`/hr/offerings/${activeOffering.id}/send-email`, {
          gmail_access_token: token,
          offer_url: `${window.location.origin}/offer/${activeOffering.token}`,
          custom_subject: customSubject.trim() || undefined,
        });
      };

      try {
        const { data } = await sendWithToken(gmailToken);
        if (data?.offering) setActiveOffering(data.offering);
        toast.success(`Email Offering berhasil dikirim ke ${candidate.email}`);
        setConfirmSendOpen(false);
        onOfferingUpdated?.();
      } catch (firstErr) {
        const status = firstErr?.response?.status;
        if (status === 401 || status === 403 || firstErr?.response?.data?.gmail_auth_expired) {
          clearGmailAuth();
          toast.info("Sesi Gmail berakhir, silakan autentikasi ulang...");
          const reAuth = await googleGmailOAuthSignIn();
          const freshToken = reAuth?.accessToken || getGmailAccessToken();
          if (!freshToken) throw firstErr;
          const { data } = await sendWithToken(freshToken);
          if (data?.offering) setActiveOffering(data.offering);
          toast.success(`Email Offering berhasil dikirim ke ${candidate.email}`);
          setConfirmSendOpen(false);
          onOfferingUpdated?.();
        } else {
          throw firstErr;
        }
      }
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengirim email offering melalui Gmail."));
    } finally {
      setSendingEmail(false);
    }
  };

  if (!candidate) return null;

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-2xl overflow-y-auto bg-surface p-0 flex flex-col"
          data-testid="offering-builder-drawer"
        >
          <SheetHeader className="border-b border-border px-6 py-4 text-left shrink-0">
            <div className="flex items-start justify-between gap-3 pr-8">
              <div className="min-w-0">
                <SheetTitle className="text-base font-bold text-ink flex items-center gap-2">
                  <Calculator size={17} className="text-brand shrink-0" />
                  <span>Offering Gaji Interaktif</span>
                </SheetTitle>
                <SheetDescription className="text-xs text-sub mt-0.5 truncate">
                  {candidate.name} · {candidate.email || "Email belum diisi"} · {candidate.position}
                </SheetDescription>
              </div>
              {activeOffering?.status && (
                <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-sub border border-border rounded-md px-2 py-0.5 tabular-nums">
                  {activeOffering.status === "sent"
                    ? "Terkirim"
                    : activeOffering.status === "accepted"
                    ? "Diterima"
                    : activeOffering.status === "negotiating"
                    ? "Negosiasi"
                    : activeOffering.status === "declined"
                    ? "Ditolak"
                    : "Draft"}
                </span>
              )}
            </div>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
            {/* Existing Candidate Response Banner if any */}
            {latestOffer?.status && ["accepted", "negotiating", "declined"].includes(latestOffer.status) && (
              <div
                className={`rounded-xl border p-3.5 text-xs ${
                  latestOffer.status === "accepted"
                    ? "border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200"
                    : latestOffer.status === "negotiating"
                    ? "border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200"
                    : "border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200"
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold">
                  {latestOffer.status === "accepted" ? (
                    <CheckCircle2 size={14} />
                  ) : latestOffer.status === "negotiating" ? (
                    <Clock size={14} />
                  ) : (
                    <XCircle size={14} />
                  )}
                  <span>
                    Respon Kandidat Terakhir:{" "}
                    {latestOffer.status === "accepted"
                      ? "Offering Diterima"
                      : latestOffer.status === "negotiating"
                      ? `Mengajukan Counter-Offer ${formatRupiah(latestOffer.counter_offer_amount)}`
                      : "Offering Ditolak"}
                  </span>
                </div>
                {latestOffer.candidate_feedback && (
                  <p className="mt-1 opacity-90 whitespace-pre-wrap">{latestOffer.candidate_feedback}</p>
                )}
              </div>
            )}

            {/* Live Interactive Salary Comparison Preview */}
            <section className="rounded-xl border border-border bg-surface2/40 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-sub">
                    Preview Box Komparasi Gaji
                  </p>
                  <p className="text-xs text-sub mt-0.5">
                    Perhitungan otomatis gaji sebelumnya vs ekspektasi vs penawaran
                  </p>
                </div>
                <div className="inline-flex rounded-lg border border-border bg-surface p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setPeriodMode("monthly")}
                    className={`rounded-md px-2.5 py-1 transition-colors cursor-pointer whitespace-nowrap ${
                      periodMode === "monthly" ? "bg-brand text-white" : "text-sub hover:text-ink"
                    }`}
                  >
                    Bulanan
                  </button>
                  <button
                    type="button"
                    onClick={() => setPeriodMode("annual")}
                    className={`rounded-md px-2.5 py-1 transition-colors cursor-pointer whitespace-nowrap ${
                      periodMode === "annual" ? "bg-brand text-white" : "text-sub hover:text-ink"
                    }`}
                  >
                    Tahunan (13x)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-lg border border-border bg-surface p-3">
                  <p className="text-[11px] font-medium text-sub">Gaji Sebelumnya</p>
                  <p className="mt-1 text-base font-extrabold text-ink tabular-nums">
                    {formatRupiah(dispPrev)}
                  </p>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-surface2 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-slate-400"
                      style={{ width: `${Math.min(100, Math.round((dispPrev / maxBar) * 100))}%` }}
                    />
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-surface p-3">
                  <p className="text-[11px] font-medium text-sub">Ekspektasi Kandidat</p>
                  <p className="mt-1 text-base font-extrabold text-ink tabular-nums">
                    {formatRupiah(dispExpected)}
                  </p>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-surface2 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-amber-500"
                      style={{ width: `${Math.min(100, Math.round((dispExpected / maxBar) * 100))}%` }}
                    />
                  </div>
                </div>

                <div className="rounded-lg border border-brand/40 bg-brand/[0.04] p-3">
                  <p className="text-[11px] font-semibold text-brand">Penawaran Perusahaan</p>
                  <p className="mt-1 text-base font-extrabold text-brand tabular-nums">
                    {formatRupiah(dispOffered)}
                  </p>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-brand/15 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-brand"
                      style={{ width: `${Math.min(100, Math.round((dispOffered / maxBar) * 100))}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs">
                <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-2">
                  <span className="text-sub">vs Gaji Sebelumnya</span>
                  <span
                    className={`font-bold tabular-nums ${
                      diffVsPrev >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    {fmtSignedRp(diffVsPrev * multiplier)} ({fmtSignedPct(pctVsPrev)})
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-2">
                  <span className="text-sub">vs Ekspektasi</span>
                  <span
                    className={`font-bold tabular-nums ${
                      diffVsExp >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"
                    }`}
                  >
                    {fmtSignedRp(diffVsExp * multiplier)} ({fmtSignedPct(pctVsExp)})
                  </span>
                </div>
              </div>
            </section>

            {/* Position & Contract Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">Posisi Ditawarkan</label>
                <input
                  value={form.position}
                  onChange={(e) => setForm((p) => ({ ...p, position: e.target.value }))}
                  placeholder="mis. Senior Product Designer"
                  className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-sm text-ink outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">Divisi</label>
                <AppSelect
                  value={form.department}
                  onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))}
                  className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-sm text-ink"
                >
                  {Array.from(new Set([...divisions, form.department].filter(Boolean))).map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </AppSelect>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">Status Kepegawaian</label>
                <AppSelect
                  value={form.employment_status}
                  onChange={(e) => setForm((p) => ({ ...p, employment_status: e.target.value }))}
                  className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-sm text-ink"
                >
                  {EMPLOYMENT_OPTIONS.map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </AppSelect>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">Rencana Mulai Kerja</label>
                <DatePicker
                  showQuickPresets={false}
                  value={form.start_date}
                  onChange={(val) => setForm((p) => ({ ...p, start_date: val }))}
                  placeholder="Pilih tanggal mulai"
                  className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-sm"
                />
              </div>
            </div>

            {/* Salary Inputs */}
            <div className="space-y-3 border-t border-border pt-4">
              <p className="text-xs font-bold uppercase tracking-wider text-sub">Komponen Kompensasi (Bulanan)</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Gaji Sebelumnya</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={prevSalary ? prevSalary.toLocaleString("id-ID") : ""}
                    onChange={(e) => setForm((p) => ({ ...p, previous_salary: parseCurrencyInput(e.target.value) }))}
                    placeholder="0"
                    className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-sm font-semibold tabular-nums text-ink outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Ekspektasi Kandidat</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={expectedSalary ? expectedSalary.toLocaleString("id-ID") : ""}
                    onChange={(e) => setForm((p) => ({ ...p, expected_salary: parseCurrencyInput(e.target.value) }))}
                    placeholder="0"
                    className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-sm font-semibold tabular-nums text-ink outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-brand">Gaji Pokok Ditawarkan *</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={baseSalary ? baseSalary.toLocaleString("id-ID") : ""}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, offered_base_salary: parseCurrencyInput(e.target.value) }))
                    }
                    placeholder="0"
                    className="h-10 w-full rounded-xl border border-brand/50 bg-surface px-3 text-sm font-bold tabular-nums text-ink outline-none focus:border-brand"
                    data-testid="offering-base-salary-input"
                  />
                </div>
              </div>

              {/* Allowances */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-sub">Tunjangan Tetap (Opsional)</label>
                  <button
                    type="button"
                    onClick={addAllowance}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline cursor-pointer whitespace-nowrap"
                  >
                    <Plus size={13} />
                    <span>Tambah Tunjangan</span>
                  </button>
                </div>
                {(form.allowances || []).map((a, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      value={a.label}
                      onChange={(e) => updateAllowance(idx, "label", e.target.value)}
                      placeholder="Nama tunjangan (mis. BPJS / Transport)"
                      className="h-9 flex-1 rounded-lg border border-border bg-surface2/70 px-3 text-xs text-ink outline-none focus:border-brand"
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      value={a.amount ? Number(a.amount).toLocaleString("id-ID") : ""}
                      onChange={(e) => updateAllowance(idx, "amount", e.target.value)}
                      placeholder="Nominal Rp"
                      className="h-9 w-36 rounded-lg border border-border bg-surface2/70 px-3 text-xs font-semibold tabular-nums text-ink outline-none focus:border-brand"
                    />
                    <button
                      type="button"
                      onClick={() => removeAllowance(idx)}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border text-sub hover:text-rose-600 hover:border-rose-300 cursor-pointer"
                      aria-label="Hapus tunjangan"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Expiry & Notes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 border-t border-border pt-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">Batas Waktu Respon</label>
                <DatePicker
                  showQuickPresets={false}
                  value={form.expires_at}
                  onChange={(val) => setForm((p) => ({ ...p, expires_at: val }))}
                  placeholder="Pilih batas berlaku"
                  className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-sm"
                />
              </div>
              <div className="flex flex-col justify-end">
                <div className="rounded-xl border border-border bg-surface2/50 px-3 py-2 text-xs">
                  <span className="text-sub">Total Paket Bulanan: </span>
                  <strong className="text-ink tabular-nums">{formatRupiah(offeredTotal)}</strong>
                </div>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-sub">Catatan / Benefit Tambahan untuk Kandidat</label>
              <textarea
                rows={3}
                value={form.notes}
                onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                placeholder="mis. Termasuk BPJS Kesehatan & Ketenagakerjaan, THR 1x gaji, bonus performa tahunan..."
                className="w-full rounded-xl border border-border bg-surface2/70 p-3 text-xs text-ink outline-none focus:border-brand resize-none"
              />
            </div>

            {/* Active Public Offer Link Bar */}
            {offerUrl && (
              <div className="rounded-xl border border-border bg-surface2/50 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-sub">
                    Tautan Box Offering Interaktif
                  </span>
                  <a
                    href={offerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline whitespace-nowrap"
                  >
                    <span>Buka Preview</span>
                    <ExternalLink size={12} />
                  </a>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={offerUrl}
                    className="h-8 flex-1 rounded-lg border border-border bg-surface px-2.5 text-[11px] font-mono text-sub outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer whitespace-nowrap"
                  >
                    {copiedToken ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                    <span>{copiedToken ? "Disalin" : "Salin Link"}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Sticky Footer */}
          <div className="border-t border-border bg-surface px-6 py-3.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveDraft({ openConfirmAfter: false })}
              className="h-10 rounded-xl border border-border bg-surface px-4 text-xs font-semibold text-ink hover:bg-surface2 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              {saving ? "Menyimpan..." : "Simpan & Buat Link"}
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleCopyLink}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Copy size={14} />
                <span>Salin Link</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleOpenSendConfirmation}
                className="btn-accent inline-flex h-10 items-center gap-1.5 px-4 text-xs font-bold whitespace-nowrap shrink-0"
                data-testid="offering-open-send-gmail-btn"
              >
                <Mail size={14} />
                <span>Kirim via Gmail</span>
              </button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Explicit Confirmation Dialog before sending email via Gmail */}
      <Dialog open={confirmSendOpen} onOpenChange={setConfirmSendOpen}>
        <DialogContent className="bg-surface rounded-2xl max-w-lg p-5 sm:p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-ink">
              <Mail size={18} className="text-brand" />
              <span>Konfirmasi Kirim Email Offering</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-sub">
              Periksa rincian penerima dan isi penawaran sebelum email dikirim melalui akun Gmail Anda.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-border bg-surface2/50 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sub">Kepada</span>
                <span className="font-semibold text-ink">{candidate.name} ({candidate.email})</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sub">Posisi · Status</span>
                <span className="font-semibold text-ink">
                  {form.position || candidate.position} · {EMPLOYMENT_LABELS[form.employment_status] || form.employment_status}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sub">Total Penawaran / Bulan</span>
                <span className="font-extrabold text-brand tabular-nums">{formatRupiah(offeredTotal)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sub">Batas Respon</span>
                <span className="font-medium text-ink tabular-nums">{formatShortDateId(form.expires_at)}</span>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-sub">Subjek Email</label>
              <input
                value={customSubject}
                onChange={(e) => setCustomSubject(e.target.value)}
                className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-xs text-ink outline-none focus:border-brand"
              />
            </div>

            <div className="flex items-start gap-2 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-[11px] text-amber-900 dark:text-amber-200">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <span>
                Email akan dikirim dari akun Gmail Anda dengan ringkasan komparasi gaji dan tombol menuju Box Offering Interaktif khusus kandidat ini.
              </span>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={sendingEmail}
              onClick={() => setConfirmSendOpen(false)}
              className="h-10 rounded-xl border border-border bg-surface px-4 text-xs font-semibold text-sub hover:text-ink cursor-pointer whitespace-nowrap"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={sendingEmail}
              onClick={handleConfirmSendGmail}
              className="btn-accent inline-flex h-10 items-center gap-1.5 px-4 text-xs font-bold whitespace-nowrap"
              data-testid="offering-confirm-send-gmail-btn"
            >
              {sendingEmail ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              <span>{sendingEmail ? "Mengirim..." : "Konfirmasi & Kirim via Gmail"}</span>
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
