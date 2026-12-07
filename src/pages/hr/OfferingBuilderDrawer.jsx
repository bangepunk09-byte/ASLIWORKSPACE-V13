import { useEffect, useMemo, useState } from "react";
import {
  Send,
  Plus,
  Trash2,
  Mail,
  Calculator,
  AlertTriangle,
  Loader2,
  CheckCircle2,
  Clock,
  XCircle,
  Eye,
  Download,
  Printer,
  MessageCircle,
  FileText,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../context/AppContext";
import { api, errMsg } from "../../lib/api";
import { getGmailAccessToken, googleGmailOAuthSignIn, clearGmailAuth } from "../../lib/auth";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "../../components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "../../components/ui/dialog";
import { AppSelect } from "../../components/ui/select";
import { DatePicker } from "../../components/ui/date-picker";
import { IdrCurrencyInput } from "../../components/ui/idr-currency-input";
import {
  getLocalizedEmploymentOptions,
  getLocalizedEmploymentLabel,
  formatRupiah,
  parseCurrencyInput,
  formatShortDateId,
  isContractOrProbation,
  getContractPeriodLabel,
  validateContractDatesClient,
  buildOfferingShareMessage,
  buildOfferingWhatsAppUrl,
  buildOfferingDocumentHtml,
} from "../../lib/hrUtils";
import { useDraftPersistence, mergeRestoredForm } from "../../hooks/useDraft";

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
  const { ws, me, t } = useApp();
  const workspaceName = String(ws?.name || "aslispace").trim();
  const employmentOptions = useMemo(() => getLocalizedEmploymentOptions(t), [t]);

  const latestOffer = useMemo(() => {
    if (!Array.isArray(existingOfferings) || !existingOfferings.length) return null;
    return existingOfferings[0];
  }, [existingOfferings]);

  const [form, setForm] = useState({
    position: "",
    department: "",
    employment_status: "Probation",
    contract_start: "",
    contract_end: "",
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

  // Interactive document preview modal
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewMode, setPreviewMode] = useState("monthly"); // "monthly" | "annual"

  // Explicit Gmail send confirmation modal state
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [customSubject, setCustomSubject] = useState("");
  const [customMessage, setCustomMessage] = useState("");

  const offeringBaseline = useMemo(() => {
    if (!candidate) return null;
    const baseOffer = latestOffer;
    const defaultExpiry = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const defaultStatus = baseOffer?.employment_status || "Probation";
    const defaultStart = baseOffer?.start_date || "";
    const defaultContractStart =
      baseOffer?.contract_start || candidate.contract_start || defaultStart || "";
    const defaultContractEnd = baseOffer?.contract_end || candidate.contract_end || "";
    const initialForm = {
      position: baseOffer?.position || candidate.position || "",
      department: baseOffer?.department || candidate.department || divisions[0] || "General",
      employment_status: defaultStatus,
      contract_start: defaultContractStart,
      contract_end: defaultContractEnd,
      previous_salary: baseOffer?.previous_salary ?? candidate.previous_salary ?? 0,
      expected_salary: baseOffer?.expected_salary ?? candidate.expected_salary ?? 0,
      offered_base_salary:
        baseOffer?.offered_base_salary ??
        (candidate.expected_salary ? Math.round(Number(candidate.expected_salary)) : 0),
      allowances: Array.isArray(baseOffer?.allowances)
        ? baseOffer.allowances.map((a) => ({ label: a.label || "", amount: Number(a.amount) || 0 }))
        : [
            { label: t("hr_offering_default_transport", "Tunjangan Transport"), amount: 0 },
            { label: t("hr_offering_default_meal", "Tunjangan Makan"), amount: 0 },
          ],
      start_date: defaultStart,
      expires_at: baseOffer?.valid_until || baseOffer?.expires_at || defaultExpiry,
      notes: baseOffer?.benefits_note ?? baseOffer?.notes ?? "",
    };
    const posLabel = initialForm.position || t("hr_default_new_position", "Posisi Baru");
    return {
      form: initialForm,
      customSubject: t("hr_offering_email_subject", "Penawaran Kerja (Offering Letter) — {position} di {workspace}")
        .replace(/\{position\}/g, posLabel)
        .replace(/\{workspace\}/g, workspaceName),
      customMessage:
        baseOffer?.message_to_candidate ||
        buildOfferingShareMessage({ candidate, form: initialForm, workspaceName, t }),
    };
  }, [candidate, latestOffer, divisions, workspaceName, t]);

  const offeringDraftValue = useMemo(
    () => ({ form, customSubject, customMessage }),
    [form, customSubject, customMessage]
  );

  const { clearDraft: clearOfferingDraft } = useDraftPersistence({
    scopeKey: open && candidate?.id ? `hr:offering:${candidate.id}` : null,
    userId: me?.user_id,
    enabled: Boolean(open && candidate?.id && me?.user_id && offeringBaseline),
    value: offeringDraftValue,
    baselineValue: offeringBaseline || undefined,
    onRestore: (saved) => {
      if (saved?.value && typeof saved.value === "object" && offeringBaseline) {
        setForm(mergeRestoredForm(offeringBaseline.form, saved.value.form));
        setCustomSubject(
          typeof saved.value.customSubject === "string"
            ? saved.value.customSubject
            : offeringBaseline.customSubject
        );
        setCustomMessage(
          typeof saved.value.customMessage === "string"
            ? saved.value.customMessage
            : offeringBaseline.customMessage
        );
      } else if (offeringBaseline) {
        setForm(offeringBaseline.form);
        setCustomSubject(offeringBaseline.customSubject);
        setCustomMessage(offeringBaseline.customMessage);
      }
      setActiveOffering(latestOffer || null);
    },
  });

  const needsContractPeriod = isContractOrProbation(form.employment_status);
  const periodLabel = getContractPeriodLabel(form.employment_status, t);
  const contractErr = validateContractDatesClient(
    form.employment_status,
    form.contract_start,
    form.contract_end,
    t
  );

  const prevSalary = Number(form.previous_salary) || 0;
  const expectedSalary = Number(form.expected_salary) || 0;
  const baseSalary = Number(form.offered_base_salary) || 0;
  const activeAllowances = useMemo(
    () => (form.allowances || []).filter((a) => String(a?.label || "").trim() && Number(a?.amount) > 0),
    [form.allowances]
  );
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

  const previewMult = previewMode === "annual" ? 13 : 1;
  const previewMaxBar = Math.max(
    prevSalary * previewMult,
    expectedSalary * previewMult,
    offeredTotal * previewMult,
    1
  );

  const autoShareMessage = useMemo(
    () => buildOfferingShareMessage({ candidate, form, workspaceName, t }),
    [candidate, form, workspaceName, t]
  );

  const waOfferUrl = useMemo(
    () => buildOfferingWhatsAppUrl(candidate?.phone, autoShareMessage),
    [candidate?.phone, autoShareMessage]
  );

  const docRefNo = useMemo(() => {
    const year = new Date().getFullYear();
    const suffix = String(activeOffering?.id || candidate?.id || "001")
      .slice(-4)
      .toUpperCase();
    return `OL/${year}/${suffix}`;
  }, [activeOffering?.id, candidate?.id]);

  const handleEmploymentStatusChange = (nextStatus) => {
    setForm((prev) => {
      const next = { ...prev, employment_status: nextStatus };
      if (isContractOrProbation(nextStatus) && !prev.contract_start) {
        next.contract_start = prev.start_date || new Date().toISOString().slice(0, 10);
      }
      return next;
    });
  };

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

  const validateOfferingForm = () => {
    if (baseSalary <= 0) {
      toast.error(t("hr_offering_err_base_salary", "Masukkan nominal gaji pokok yang ditawarkan terlebih dahulu."));
      return false;
    }
    if (contractErr) {
      toast.error(contractErr);
      return false;
    }
    return true;
  };

  const saveOfferingSnapshot = async ({ silent = true } = {}) => {
    if (!candidate?.id) return null;
    if (!validateOfferingForm()) return null;
    setSaving(true);
    try {
      const payload = {
        id: activeOffering?.id || undefined,
        position: form.position.trim() || candidate.position,
        department: form.department || candidate.department,
        employment_status: form.employment_status,
        contract_start: needsContractPeriod ? form.contract_start : null,
        contract_end: needsContractPeriod ? form.contract_end : null,
        previous_salary: prevSalary,
        expected_salary: expectedSalary,
        offered_base_salary: baseSalary,
        allowances: activeAllowances.map((a) => ({
          label: String(a.label).trim(),
          amount: Number(a.amount),
        })),
        start_date: form.start_date || null,
        valid_until: form.expires_at || null,
        expires_at: form.expires_at || null,
        benefits_note: form.notes || "",
        notes: form.notes || "",
        message_to_candidate: customMessage.trim() || autoShareMessage,
      };
      const { data } = await api.post(`/hr/candidates/${candidate.id}/offerings`, payload);
      const created = data?.offering || (data?.id ? data : null);
      if (created) {
        clearOfferingDraft();
        setActiveOffering(created);
        onOfferingUpdated?.();
        if (!silent) {
          toast.success(t("hr_offering_toast_draft_saved", "Draft Offering Letter disimpan."));
        }
        return created;
      }
      return null;
    } catch (err) {
      toast.error(errMsg(err, t("hr_offering_err_save", "Gagal menyimpan dokumen offering")));
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleOpenPreview = async () => {
    if (!validateOfferingForm()) return;
    setPreviewMode(periodMode);
    setPreviewOpen(true);
    await saveOfferingSnapshot({ silent: true });
  };

  const handleDownloadDocument = async () => {
    if (!validateOfferingForm()) return;
    const html = buildOfferingDocumentHtml({
      candidate,
      form,
      workspaceName,
      docRef: docRefNo,
      t,
    });
    const safeSlug = String(candidate?.name || t("hr_default_candidate_name", "Kandidat"))
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "");
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Offering_Letter_${safeSlug || "Kandidat"}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(t("hr_offering_toast_downloaded", "Dokumen Offering Letter interaktif berhasil diunduh."));
    await saveOfferingSnapshot({ silent: true });
  };

  const handlePrintPdf = () => {
    if (typeof window === "undefined") return;
    document.body.classList.add("printing-offering-doc");
    const cleanup = () => {
      document.body.classList.remove("printing-offering-doc");
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    setTimeout(() => {
      window.print();
      setTimeout(cleanup, 1200);
    }, 60);
  };

  const handleWhatsAppClick = (e) => {
    if (!validateOfferingForm()) {
      e.preventDefault();
      return;
    }
    toast.success(t("hr_offering_toast_wa_opening", "Membuka WhatsApp dengan pesan penawaran otomatis."));
    saveOfferingSnapshot({ silent: true }).then((saved) => {
      if (saved?.id) {
        api
          .post(`/hr/offerings/${saved.id}/mark-sent`, { delivery_method: "whatsapp" })
          .then(({ data }) => {
            if (data?.offering) setActiveOffering(data.offering);
            onOfferingUpdated?.();
          })
          .catch(() => {});
      }
    });
  };

  const handleOpenSendConfirmation = async () => {
    if (!candidate?.email || !String(candidate.email).includes("@")) {
      toast.error(t("hr_offering_err_no_email", "Kandidat belum memiliki alamat email yang valid. Lengkapi email kandidat terlebih dahulu."));
      return;
    }
    const saved = await saveOfferingSnapshot({ silent: true });
    if (!saved) return;
    const posLabel = saved.position || form.position || candidate.position;
    setCustomSubject(
      t("hr_offering_email_subject", "Penawaran Kerja (Offering Letter) — {position} di {workspace}")
        .replace(/\{position\}/g, posLabel)
        .replace(/\{workspace\}/g, workspaceName)
    );
    setCustomMessage(autoShareMessage);
    setPreviewOpen(false);
    setConfirmSendOpen(true);
  };

  const handleConfirmSendGmail = async () => {
    if (!activeOffering?.id || sendingEmail) return;
    setSendingEmail(true);
    try {
      let gmailToken = getGmailAccessToken();
      if (!gmailToken) {
        toast.info(t("hr_offering_toast_gmail_connecting", "Menghubungkan akun Gmail Anda untuk mengirim dokumen offering..."));
        const authRes = await googleGmailOAuthSignIn();
        gmailToken = authRes?.accessToken || getGmailAccessToken();
      }
      if (!gmailToken) {
        toast.error(t("hr_offering_err_gmail_perm", "Izin Gmail diperlukan untuk mengirim email offering."));
        setSendingEmail(false);
        return;
      }

      const sendWithToken = async (token) => {
        return api.post(`/hr/offerings/${activeOffering.id}/send-email`, {
          gmail_access_token: token,
          custom_subject: customSubject.trim() || undefined,
          custom_message: customMessage.trim() || undefined,
        });
      };

      try {
        const { data } = await sendWithToken(gmailToken);
        if (data?.offering) setActiveOffering(data.offering);
        toast.success(
          t("hr_offering_toast_gmail_sent", "Dokumen Offering berhasil dikirim via Gmail ke {email}")
            .replace(/\{email\}/g, candidate.email)
        );
        setConfirmSendOpen(false);
        onOfferingUpdated?.();
      } catch (firstErr) {
        const status = firstErr?.response?.status;
        if (status === 401 || status === 403 || firstErr?.response?.data?.gmail_auth_expired) {
          clearGmailAuth();
          toast.info(t("hr_offering_toast_gmail_reauth", "Sesi Gmail berakhir, silakan autentikasi ulang..."));
          const reAuth = await googleGmailOAuthSignIn();
          const freshToken = reAuth?.accessToken || getGmailAccessToken();
          if (!freshToken) throw firstErr;
          const { data } = await sendWithToken(freshToken);
          if (data?.offering) setActiveOffering(data.offering);
          toast.success(
            t("hr_offering_toast_gmail_sent", "Dokumen Offering berhasil dikirim via Gmail ke {email}")
              .replace(/\{email\}/g, candidate.email)
          );
          setConfirmSendOpen(false);
          onOfferingUpdated?.();
        } else {
          throw firstErr;
        }
      }
    } catch (err) {
      toast.error(errMsg(err, t("hr_offering_err_gmail_send", "Gagal mengirim email offering melalui Gmail.")));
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
          onEscapeKeyDown={(e) => {
            if (previewOpen || confirmSendOpen) e.preventDefault();
          }}
          className="w-full sm:max-w-2xl overflow-y-auto bg-surface p-0 flex flex-col"
          data-testid="offering-builder-drawer"
        >
          <SheetHeader className="border-b border-border px-6 py-4 text-left shrink-0">
            <div className="flex items-start justify-between gap-3 pr-8">
              <div className="min-w-0">
                <SheetTitle className="text-base font-bold text-ink flex items-center gap-2">
                  <Calculator size={17} className="text-brand shrink-0" />
                  <span>{t("hr_offering_drawer_title", "Offering Letter & Paket Kompensasi")}</span>
                </SheetTitle>
                <SheetDescription className="text-xs text-sub mt-0.5 truncate">
                  {candidate.name} · {candidate.email || t("hr_email_unset", "Email belum diisi")} · {candidate.position}
                </SheetDescription>
              </div>
              {activeOffering?.status && (
                <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-sub border border-border rounded-md px-2 py-0.5 tabular-nums">
                  {activeOffering.status === "sent"
                    ? t("hr_offer_status_sent", "Terkirim")
                    : activeOffering.status === "accepted"
                    ? t("hr_offer_status_accepted", "Diterima")
                    : activeOffering.status === "negotiating"
                    ? t("hr_offer_status_negotiating", "Negosiasi")
                    : activeOffering.status === "declined"
                    ? t("hr_offer_status_declined", "Ditolak")
                    : t("hr_offer_status_draft", "Draft")}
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
                    {t("hr_offering_last_resp_label", "Respon Kandidat Terakhir:")}{" "}
                    {latestOffer.status === "accepted"
                      ? t("hr_offering_resp_accepted", "Offering Diterima")
                      : latestOffer.status === "negotiating"
                      ? `${t("hr_offering_resp_counter", "Mengajukan Counter-Offer")} ${formatRupiah(
                          latestOffer.counter_offer_salary || latestOffer.counter_offer_amount
                        )}`
                      : t("hr_offering_resp_declined", "Offering Ditolak")}
                  </span>
                </div>
                {(latestOffer.candidate_response_note || latestOffer.candidate_feedback) && (
                  <p className="mt-1 opacity-90 whitespace-pre-wrap">
                    {latestOffer.candidate_response_note || latestOffer.candidate_feedback}
                  </p>
                )}
              </div>
            )}

            {/* Live Interactive Salary Comparison Preview */}
            <section className="rounded-xl border border-border bg-surface2/40 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-sub">
                    {t("hr_offering_comp_box_title", "Preview Box Komparasi Gaji")}
                  </p>
                  <p className="text-xs text-sub mt-0.5">
                    {t("hr_offering_comp_box_sub", "Perhitungan otomatis gaji sebelumnya vs ekspektasi vs penawaran")}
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
                    {t("hr_offering_period_monthly", "Bulanan")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPeriodMode("annual")}
                    className={`rounded-md px-2.5 py-1 transition-colors cursor-pointer whitespace-nowrap ${
                      periodMode === "annual" ? "bg-brand text-white" : "text-sub hover:text-ink"
                    }`}
                  >
                    {t("hr_offering_period_annual_13x", "Tahunan (13x)")}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-lg border border-border bg-surface p-3">
                  <p className="text-[11px] font-medium text-sub">{t("hr_offering_field_prev_salary", "Gaji Sebelumnya")}</p>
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
                  <p className="text-[11px] font-medium text-sub">{t("hr_offering_field_expected_salary", "Ekspektasi Kandidat")}</p>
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
                  <p className="text-[11px] font-semibold text-brand">{t("hr_offering_company_offer", "Penawaran Perusahaan")}</p>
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
                  <span className="text-sub">{t("hr_offering_vs_prev_salary", "vs Gaji Sebelumnya")}</span>
                  <span
                    className={`font-bold tabular-nums ${
                      diffVsPrev >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    {fmtSignedRp(diffVsPrev * multiplier)} ({fmtSignedPct(pctVsPrev)})
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-2">
                  <span className="text-sub">{t("hr_offering_vs_expected", "vs Ekspektasi")}</span>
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
                <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_offering_label_position", "Posisi Ditawarkan")}</label>
                <input
                  value={form.position}
                  onChange={(e) => setForm((p) => ({ ...p, position: e.target.value }))}
                  placeholder={t("hr_offering_ph_position", "mis. Senior Product Designer")}
                  className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-sm text-ink outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_offering_field_division", "Divisi")}</label>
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
                <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_offering_field_emp_status", "Status Kepegawaian")}</label>
                <AppSelect
                  value={form.employment_status}
                  onChange={(e) => handleEmploymentStatusChange(e.target.value)}
                  className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-sm text-ink"
                  data-testid="offering-employment-status-select"
                >
                  {employmentOptions.map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </AppSelect>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_offering_field_start_date", "Rencana Mulai Kerja")}</label>
                <DatePicker
                  showQuickPresets={false}
                  value={form.start_date}
                  onChange={(val) => setForm((p) => ({ ...p, start_date: val }))}
                  placeholder={t("hr_offering_ph_start_date", "Pilih tanggal mulai")}
                  className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-sm"
                />
              </div>

              {needsContractPeriod && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {t("hr_offering_label_contract_start", "Tanggal Mulai")} {periodLabel} <span className="text-rose-500">*</span>
                    </label>
                    <DatePicker
                      showQuickPresets={false}
                      value={form.contract_start}
                      onChange={(val) => setForm((p) => ({ ...p, contract_start: val }))}
                      placeholder={`${t("hr_offering_ph_contract_start", "Mulai")} ${periodLabel.toLowerCase()}`}
                      className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-sm"
                      data-testid="offering-contract-start-input"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {t("hr_offering_label_contract_end", "Tanggal Akhir")} {periodLabel} <span className="text-rose-500">*</span>
                    </label>
                    <DatePicker
                      showQuickPresets={false}
                      value={form.contract_end}
                      onChange={(val) => setForm((p) => ({ ...p, contract_end: val }))}
                      placeholder={`${t("hr_offering_ph_contract_end", "Akhir")} ${periodLabel.toLowerCase()}`}
                      className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-sm"
                      data-testid="offering-contract-end-input"
                    />
                  </div>
                </>
              )}
            </div>

            {needsContractPeriod && contractErr && (
              <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                {contractErr}
              </p>
            )}

            {/* Salary Inputs */}
            <div className="space-y-3 border-t border-border pt-4">
              <p className="text-xs font-bold uppercase tracking-wider text-sub">
                {t("hr_offering_section_salary_comp", "Komponen Kompensasi (Bulanan)")}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_offering_field_prev_salary", "Gaji Sebelumnya")}</label>
                  <IdrCurrencyInput
                    value={prevSalary || ""}
                    onValueChange={(val) => setForm((p) => ({ ...p, previous_salary: Number(val || 0) }))}
                    placeholder="0"
                    className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-sm font-semibold tabular-nums text-ink outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_offering_field_expected_salary", "Ekspektasi Kandidat")}</label>
                  <IdrCurrencyInput
                    value={expectedSalary || ""}
                    onValueChange={(val) => setForm((p) => ({ ...p, expected_salary: Number(val || 0) }))}
                    placeholder="0"
                    className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-sm font-semibold tabular-nums text-ink outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-brand">{t("hr_offering_label_offered_base", "Gaji Pokok Ditawarkan *")}</label>
                  <IdrCurrencyInput
                    value={baseSalary || ""}
                    onValueChange={(val) =>
                      setForm((p) => ({ ...p, offered_base_salary: Number(val || 0) }))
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
                  <label className="text-xs font-semibold text-sub">{t("hr_offering_label_allowances", "Tunjangan Tetap (Opsional)")}</label>
                  <button
                    type="button"
                    onClick={addAllowance}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline cursor-pointer whitespace-nowrap"
                  >
                    <Plus size={13} />
                    <span>{t("hr_offering_btn_add_allowance", "Tambah Tunjangan")}</span>
                  </button>
                </div>
                {(form.allowances || []).map((a, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      value={a.label}
                      onChange={(e) => updateAllowance(idx, "label", e.target.value)}
                      placeholder={t("hr_offering_ph_allowance_name", "Nama tunjangan (mis. BPJS / Transport)")}
                      className="h-9 flex-1 rounded-lg border border-border bg-surface2/70 px-3 text-xs text-ink outline-none focus:border-brand"
                    />
                    <IdrCurrencyInput
                      value={a.amount || ""}
                      onValueChange={(val) => updateAllowance(idx, "amount", val)}
                      placeholder={t("hr_offering_ph_allowance_amount", "Nominal Rp")}
                      className="h-9 w-36 rounded-lg border border-border bg-surface2/70 px-3 text-xs font-semibold tabular-nums text-ink outline-none focus:border-brand"
                    />
                    <button
                      type="button"
                      onClick={() => removeAllowance(idx)}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border text-sub hover:text-rose-600 hover:border-rose-300 cursor-pointer"
                      aria-label={t("hr_offering_aria_delete_allowance", "Hapus tunjangan")}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Expiry & Total Package (matched box height & alignment) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 border-t border-border pt-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_offering_field_expires_at", "Batas Waktu Respon")}</label>
                <DatePicker
                  showQuickPresets={false}
                  value={form.expires_at}
                  onChange={(val) => setForm((p) => ({ ...p, expires_at: val }))}
                  placeholder={t("hr_offering_ph_expires_at", "Pilih batas berlaku")}
                  className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_offering_msg_total_monthly", "Total Paket Bulanan")}</label>
                <div
                  className="flex h-10 w-full items-center justify-between rounded-xl border border-border bg-surface2/70 px-3 text-sm"
                  data-testid="offering-total-monthly-box"
                >
                  <span className="text-xs text-sub">{t("hr_offering_takehome_per_mo", "Take-Home / bln")}</span>
                  <strong className="font-bold text-ink tabular-nums">{formatRupiah(offeredTotal)}</strong>
                </div>
              </div>
            </div>

            {/* Vertically adjustable Notes / Benefits */}
            <div>
              <label className="mb-1 block text-xs font-semibold text-sub">
                {t("hr_offering_label_notes", "Catatan / Benefit Tambahan untuk Kandidat")}
              </label>
              <textarea
                rows={4}
                value={form.notes}
                onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                placeholder={t("hr_offering_ph_notes", "mis. Termasuk BPJS Kesehatan & Ketenagakerjaan, THR 1x gaji, bonus performa tahunan...")}
                className="w-full min-h-[104px] rounded-xl border border-border bg-surface2/70 p-3 text-xs leading-relaxed text-ink outline-none focus:border-brand resize-y"
                data-testid="offering-notes-textarea"
              />
            </div>
          </div>

          {/* Sticky Footer: Preview + WhatsApp + Kirim via Gmail */}
          <div className="border-t border-border bg-surface px-6 py-3.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              disabled={saving}
              onClick={handleOpenPreview}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-surface px-4 text-xs font-semibold text-ink hover:bg-surface2 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              data-testid="offering-preview-doc-btn"
            >
              <Eye size={14} />
              <span>{t("hr_offering_btn_preview", "Preview")}</span>
            </button>

            <div className="flex items-center gap-2">
              <a
                href={waOfferUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleWhatsAppClick}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white transition-colors whitespace-nowrap shrink-0"
                data-testid="offering-send-wa-btn"
              >
                <MessageCircle size={14} />
                <span>{t("hr_offering_btn_whatsapp", "WhatsApp")}</span>
              </a>

              <button
                type="button"
                disabled={saving}
                onClick={handleOpenSendConfirmation}
                className="btn-accent inline-flex h-10 items-center gap-1.5 px-4 text-xs font-bold whitespace-nowrap shrink-0"
                data-testid="offering-open-send-gmail-btn"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />}
                <span>{t("hr_offering_btn_send_gmail", "Kirim via Gmail")}</span>
              </button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Interactive Document Preview Modal */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="bg-surface2 rounded-2xl max-w-4xl max-h-[92vh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader className="no-print">
            <div className="flex flex-wrap items-center justify-between gap-3 pr-6">
              <div>
                <DialogTitle className="flex items-center gap-2 text-base font-bold text-ink">
                  <FileText size={17} className="text-brand" />
                  <span>{t("hr_offering_preview_modal_title", "Preview Dokumen Offering Letter Interaktif")}</span>
                </DialogTitle>
                <DialogDescription className="text-xs text-sub">
                  {t("hr_offering_preview_modal_desc", "Tinjau dokumen rapi sebelum mencetak PDF, mengunduh file HTML interaktif, atau mengirim ke kandidat.")}
                </DialogDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-border bg-surface p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setPreviewMode("monthly")}
                    className={`rounded-md px-2.5 py-1 transition-colors cursor-pointer whitespace-nowrap ${
                      previewMode === "monthly" ? "bg-brand text-white" : "text-sub hover:text-ink"
                    }`}
                  >
                    {t("hr_offering_period_monthly_1x", "Bulanan (1x)")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode("annual")}
                    className={`rounded-md px-2.5 py-1 transition-colors cursor-pointer whitespace-nowrap ${
                      previewMode === "annual" ? "bg-brand text-white" : "text-sub hover:text-ink"
                    }`}
                  >
                    {t("hr_offering_period_annual_13x", "Tahunan (13x)")}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadDocument}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer whitespace-nowrap"
                  data-testid="offering-download-html-btn"
                >
                  <Download size={13} />
                  <span>{t("hr_offering_btn_download_html", "Unduh Dokumen (.html)")}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintPdf}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer whitespace-nowrap"
                  data-testid="offering-print-pdf-btn"
                >
                  <Printer size={13} />
                  <span>{t("hr_offering_btn_export_pdf", "Export PDF / Cetak")}</span>
                </button>
              </div>
            </div>
          </DialogHeader>

          {/* Printable Formal Interactive Document Sheet */}
          <article
            data-offering-print-sheet="true"
            className="mt-3 rounded-2xl border border-border bg-white text-slate-900 shadow-sm overflow-hidden"
          >
            <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 px-6 py-6 sm:px-8">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-rose-600">
                  {t("hr_offering_doc_eyebrow", "Official Offering Letter")}
                </p>
                <h2 className="mt-1 text-xl font-extrabold text-slate-900">
                  {t("hr_offering_doc_offer_prefix", "Penawaran Kerja")} — {form.position || candidate.position || t("hr_default_new_position", "Posisi Baru")}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  {workspaceName} · {t("hr_division_prefix", "Divisi")} {form.department || candidate.department || t("hr_default_general_dept", "Umum")}
                </p>
              </div>
              <div className="text-left sm:text-right text-xs text-slate-600 space-y-0.5">
                <p>
                  <strong className="text-slate-900">{t("hr_offering_doc_ref_no", "No. Ref:")}</strong> {docRefNo}
                </p>
                <p>
                  <strong className="text-slate-900">{t("hr_offering_doc_date", "Tanggal:")}</strong>{" "}
                  {formatShortDateId(new Date().toISOString().slice(0, 10))}
                </p>
              </div>
            </header>

            <div className="px-6 py-6 sm:px-8 space-y-5 text-[13px] leading-relaxed text-slate-700">
              <p>
                {t("hr_offering_doc_dear", "Kepada Yth.")} <strong className="text-slate-900">{candidate.name}</strong>
                {candidate.email ? ` (${candidate.email})` : ""}
                {candidate.phone ? ` · ${candidate.phone}` : ""},
              </p>
              <p>
                {t("hr_offering_preview_intro_1", "Terima kasih telah mengikuti seluruh tahapan seleksi bersama")}{" "}
                <strong className="text-slate-900">{workspaceName}</strong>.{" "}
                {t("hr_offering_preview_intro_2", "Dengan senang hati kami mengajukan penawaran resmi untuk bergabung bersama tim kami dengan rincian sebagai berikut:")}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                    {t("hr_offering_preview_pos_div", "Posisi & Divisi")}
                  </p>
                  <p className="mt-0.5 text-xs font-bold text-slate-900">
                    {form.position || candidate.position || t("hr_default_new_position", "Posisi Baru")} · {form.department || t("hr_default_general_dept", "Umum")}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                    {t("hr_offering_field_emp_status", "Status Kepegawaian")}
                  </p>
                  <p className="mt-0.5 text-xs font-bold text-slate-900">
                    {getLocalizedEmploymentLabel(form.employment_status, t)}
                  </p>
                </div>
                {needsContractPeriod && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                      {t("hr_offering_field_period_prefix", "Periode")} {periodLabel}
                    </p>
                    <p className="mt-0.5 text-xs font-bold text-slate-900 tabular-nums">
                      {formatShortDateId(form.contract_start)} – {formatShortDateId(form.contract_end)}
                    </p>
                  </div>
                )}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                    {t("hr_offering_field_start_date", "Rencana Mulai Kerja")}
                  </p>
                  <p className="mt-0.5 text-xs font-bold text-slate-900 tabular-nums">
                    {form.start_date ? formatShortDateId(form.start_date) : t("hr_offering_val_agreed", "Disepakati bersama")}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                    {t("hr_offering_field_expires_at", "Batas Waktu Respon")}
                  </p>
                  <p className="mt-0.5 text-xs font-bold text-rose-600 tabular-nums">
                    {form.expires_at ? formatShortDateId(form.expires_at) : t("hr_offering_val_7days", "7 hari kerja")}
                  </p>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 mb-2">
                  {t("hr_offering_doc_comp_title", "Rincian Paket Kompensasi")}{" "}
                  {previewMode === "annual" ? t("hr_offering_paren_annual", "(Tahunan 13x)") : t("hr_offering_paren_monthly", "(Bulanan)")}
                </h3>
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                        <th className="px-4 py-2.5 text-left font-bold uppercase tracking-wider">
                          {t("hr_offering_preview_col_comp", "Komponen")}
                        </th>
                        <th className="px-4 py-2.5 text-right font-bold uppercase tracking-wider">
                          {t("hr_offering_doc_col_amount", "Nominal")}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      <tr>
                        <td className="px-4 py-2.5 text-slate-700">{t("hr_offering_field_base_salary", "Gaji Pokok")}</td>
                        <td className="px-4 py-2.5 text-right font-bold text-slate-900 tabular-nums">
                          {formatRupiah(baseSalary * previewMult)}
                        </td>
                      </tr>
                      {activeAllowances.map((a, i) => (
                        <tr key={i}>
                          <td className="px-4 py-2.5 text-slate-700">{a.label}</td>
                          <td className="px-4 py-2.5 text-right font-semibold text-slate-900 tabular-nums">
                            {formatRupiah(Number(a.amount || 0) * previewMult)}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-rose-50/70">
                        <td className="px-4 py-3 font-extrabold text-slate-900">
                          {t("hr_offering_doc_total_takehome", "Total Paket Take-Home")}{" "}
                          {previewMode === "annual" ? t("hr_offering_doc_per_year_13x", "per Tahun (13x)") : t("hr_offering_doc_per_month", "per Bulan")}
                        </td>
                        <td className="px-4 py-3 text-right font-extrabold text-rose-600 tabular-nums text-sm">
                          {formatRupiah(offeredTotal * previewMult)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[11px] font-semibold text-slate-500">{t("hr_offering_field_prev_salary", "Gaji Sebelumnya")}</p>
                  <p className="mt-0.5 text-sm font-extrabold text-slate-900 tabular-nums">
                    {formatRupiah(prevSalary * previewMult)}
                  </p>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-slate-400"
                      style={{
                        width: `${Math.min(100, Math.round(((prevSalary * previewMult) / previewMaxBar) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[11px] font-semibold text-slate-500">{t("hr_offering_field_expected_salary", "Ekspektasi Kandidat")}</p>
                  <p className="mt-0.5 text-sm font-extrabold text-slate-900 tabular-nums">
                    {formatRupiah(expectedSalary * previewMult)}
                  </p>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-amber-500"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(((expectedSalary * previewMult) / previewMaxBar) * 100)
                        )}%`,
                      }}
                    />
                  </div>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3">
                  <p className="text-[11px] font-bold text-rose-600">{t("hr_offering_company_offer", "Penawaran Perusahaan")}</p>
                  <p className="mt-0.5 text-sm font-extrabold text-rose-600 tabular-nums">
                    {formatRupiah(offeredTotal * previewMult)}
                  </p>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-rose-200/70 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-rose-600"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(((offeredTotal * previewMult) / previewMaxBar) * 100)
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              {String(form.notes || "").trim() && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                    {t("hr_pub_offer_notes_title", "Catatan & Benefit Tambahan")}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-xs text-slate-800">{form.notes.trim()}</p>
                </div>
              )}

              <p className="text-xs text-slate-600">
                {t("hr_offering_preview_closing_1", "Mohon meninjau rincian penawaran di atas dan menyampaikan konfirmasi persetujuan atau jadwal diskusi lanjutan kepada tim HR")}{" "}
                <strong className="text-slate-900">{workspaceName}</strong>{" "}
                {t("hr_offering_preview_closing_2", "sebelum batas waktu respon.")}
              </p>

              <div className="grid grid-cols-2 gap-6 pt-4 border-t border-dashed border-slate-200 text-xs">
                <div>
                  <p className="text-slate-500">{t("hr_offering_doc_sincerely", "Hormat kami,")}</p>
                  <div className="mt-12 border-t border-slate-400 pt-1.5 font-bold text-slate-900">
                    {t("hr_offering_doc_hr_sign", "Human Resource")} · {workspaceName}
                  </div>
                </div>
                <div>
                  <p className="text-slate-500">{t("hr_offering_doc_approved_by", "Disetujui oleh Kandidat,")}</p>
                  <div className="mt-12 border-t border-slate-400 pt-1.5 font-bold text-slate-900">
                    {candidate.name}
                  </div>
                </div>
              </div>
            </div>
          </article>

          <div className="no-print mt-3 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setPreviewOpen(false)}
              className="h-9 rounded-xl border border-border bg-surface px-4 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
            >
              {t("hr_offering_btn_close_preview", "Tutup Preview")}
            </button>
            <div className="flex items-center gap-2">
              <a
                href={waOfferUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleWhatsAppClick}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white transition-colors whitespace-nowrap"
              >
                <MessageCircle size={14} />
                <span>{t("hr_offering_btn_send_wa", "Kirim via WhatsApp")}</span>
              </a>
              <button
                type="button"
                onClick={handleOpenSendConfirmation}
                className="btn-accent inline-flex h-9 items-center gap-1.5 px-4 text-xs font-bold whitespace-nowrap"
              >
                <Mail size={14} />
                <span>{t("hr_offering_btn_send_gmail", "Kirim via Gmail")}</span>
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Explicit Confirmation Dialog before sending document email via Gmail */}
      <Dialog open={confirmSendOpen} onOpenChange={setConfirmSendOpen}>
        <DialogContent className="bg-surface rounded-2xl max-w-xl max-h-[90vh] overflow-y-auto p-5 sm:p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-ink">
              <Mail size={18} className="text-brand" />
              <span>{t("hr_offering_gmail_dialog_title", "Kirim Dokumen Offering via Gmail")}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-sub">
              {t("hr_offering_gmail_dialog_desc", "Pesan penawaran otomatis sudah disiapkan bersama rincian lengkap Offering Letter untuk dikirim via Gmail.")}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-border bg-surface2/50 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sub">{t("hr_offering_gmail_to", "Kepada")}</span>
                <span className="font-semibold text-ink">{candidate.name} ({candidate.email})</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sub">{t("hr_offering_gmail_pos_status", "Posisi · Status")}</span>
                <span className="font-semibold text-ink">
                  {form.position || candidate.position} · {getLocalizedEmploymentLabel(form.employment_status, t)}
                </span>
              </div>
              {needsContractPeriod && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sub">{t("hr_offering_field_period_prefix", "Periode")} {periodLabel}</span>
                  <span className="font-medium text-ink tabular-nums">
                    {formatShortDateId(form.contract_start)} – {formatShortDateId(form.contract_end)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-sub">{t("hr_offering_gmail_total_offer", "Total Penawaran / Bulan")}</span>
                <span className="font-extrabold text-brand tabular-nums">{formatRupiah(offeredTotal)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sub">{t("hr_offering_gmail_deadline", "Batas Respon")}</span>
                <span className="font-medium text-ink tabular-nums">{formatShortDateId(form.expires_at)}</span>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_offering_gmail_subject_label", "Subjek Email")}</label>
              <input
                value={customSubject}
                onChange={(e) => setCustomSubject(e.target.value)}
                className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-xs text-ink outline-none focus:border-brand"
                data-testid="offering-gmail-subject-input"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-sub">
                {t("hr_offering_gmail_message_label", "Pesan Otomatis Email (Dapat Disesuaikan)")}
              </label>
              <textarea
                rows={6}
                value={customMessage}
                onChange={(e) => setCustomMessage(e.target.value)}
                className="w-full min-h-[140px] rounded-xl border border-border bg-surface2/70 p-3 text-xs leading-relaxed text-ink outline-none focus:border-brand resize-y"
                data-testid="offering-gmail-message-textarea"
              />
            </div>

            <div className="flex items-start gap-2 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-[11px] text-amber-900 dark:text-amber-200">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <span>
                {t("hr_offering_gmail_notice", "Email akan dikirim dari akun Gmail Anda berisi pesan di atas beserta tabel lengkap Offering Letter (gaji pokok, tunjangan, benefit, dan periode kontrak/probation/magang).")}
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
              {t("common_cancel", "Batal")}
            </button>
            <button
              type="button"
              disabled={sendingEmail}
              onClick={handleConfirmSendGmail}
              className="btn-accent inline-flex h-10 items-center gap-1.5 px-4 text-xs font-bold whitespace-nowrap"
              data-testid="offering-confirm-send-gmail-btn"
            >
              {sendingEmail ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              <span>
                {sendingEmail
                  ? t("hr_offering_gmail_sending", "Mengirim...")
                  : t("hr_offering_gmail_confirm_btn", "Konfirmasi & Kirim via Gmail")}
              </span>
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
