import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  Coffee,
  Download,
  ExternalLink,
  FilePlus2,
  FileText,
  Globe,
  Mail,
  MapPin,
  Paperclip,
  Phone,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, fileUrl, uploadFile } from "../../lib/api";
import { AppSelect } from "../../components/ui/select";
import { DatePicker } from "../../components/ui/date-picker";
import { IdrCurrencyInput } from "../../components/ui/idr-currency-input";
import { formatDateLongId, formatRupiah, resolveBookingMediaUrl, toIsoDateStr } from "./bookingAssets";
import { exportBookingInvoicePdf } from "./invoicePdfExport";

const ACCENT_PRESETS = [
  { hex: "#DC2626", label: "Crimson Red" },
  { hex: "#B45309", label: "Beezy Amber" },
  { hex: "#111827", label: "Obsidian" },
  { hex: "#FF5364", label: "ASLI Coral" },
  { hex: "#0F766E", label: "Forest Teal" },
  { hex: "#4338CA", label: "Royal Indigo" },
];

function cloneInvoiceDraft(inv, fallbackAttachments = null) {
  if (!inv) return null;
  const atts =
    Array.isArray(inv.attachments) && inv.attachments.length > 0
      ? inv.attachments.map((a) => ({ ...a }))
      : Array.isArray(fallbackAttachments)
        ? fallbackAttachments.map((a) => ({ ...a }))
        : [];
  return {
    ...inv,
    branding: inv.branding ? { ...inv.branding } : {},
    bill_to: inv.bill_to ? { ...inv.bill_to } : {},
    items: Array.isArray(inv.items) ? inv.items.map((it) => ({ ...it })) : [],
    attachments: atts,
  };
}

function createDraftFromBooking(booking, outlet, invoiceType = "dp", currentUserName = "") {
  const defaults = outlet?.invoice_defaults || {};
  const today = toIsoDateStr(new Date());
  const due = new Date();
  due.setDate(due.getDate() + 3);
  const dueStr = toIsoDateStr(due);

  const totalAmt = Number(booking?.total_amount || 0);
  const dpAmt = Number(booking?.dp_amount || 0);

  const facilitiesStr =
    Array.isArray(booking?.facilities) && booking.facilities.length > 0
      ? ` · Fasilitas: ${booking.facilities.join(", ")}`
      : "";
  const scheduleDetail = booking
    ? `Acara tgl ${formatDateLongId(booking.event_date)} (${booking.start_time || "10:00"}–${booking.end_time || "12:00"} WIB)${
        booking.expected_pax ? ` · ${booking.expected_pax}` : ""
      }${facilitiesStr}`
    : "";

  let items = [];
  if (!booking) {
    items = [
      {
        id: "item_1",
        description: "",
        details: "",
        qty: 1,
        unit_price: 0,
      },
    ];
  } else if (invoiceType === "dp") {
    items = [
      {
        id: "item_1",
        description: `Booking Fee (DP) · ${booking.room_name || "Event Space"}`,
        details: scheduleDetail,
        qty: 1,
        unit_price: dpAmt,
      },
    ];
  } else {
    items = [
      {
        id: "item_1",
        description: `Sewa & Paket Event Space · ${booking.room_name || "Event Space"}`,
        details: scheduleDetail,
        qty: 1,
        unit_price: totalAmt,
      },
    ];
  }

  return {
    id: null,
    invoice_number: "",
    booking_id: booking?.id || "",
    booking_code: booking?.booking_code || "",
    outlet_id: outlet?.id || booking?.outlet_id || "",
    invoice_type: invoiceType,
    status: booking?.settlement_verified
      ? "paid"
      : booking?.dp_verified || booking?.dp_receipt_url
        ? "dp_paid"
        : "unpaid",
    issue_date: today,
    due_date: dueStr,
    branding: {
      logo_url: outlet?.logo_url || "",
      company_name: defaults.company_name || outlet?.name || "Beezy Coffee Space",
      company_subtitle: defaults.company_subtitle || "Event Space & Specialty Coffee · ASLI Group",
      address: defaults.address || outlet?.address || "",
      phone: defaults.phone || outlet?.phone || "",
      email: defaults.email || "",
      website: defaults.website || "aslispace.id",
      accent_color: defaults.accent_color || "#DC2626",
      bank_name: outlet?.bank_info?.bank_name || "",
      account_number: outlet?.bank_info?.account_number || "",
      account_holder: outlet?.bank_info?.account_holder || "",
      qris_note: outlet?.bank_info?.qris_note || "",
    },
    bill_to: {
      name: booking?.full_name || "",
      organization: booking?.organization_name || "",
      phone: booking?.phone || "",
      email: booking?.email || "",
      address: booking?.client_address || "",
      event_summary: booking
        ? `${booking.room_name || ""} · ${formatDateLongId(booking.event_date)} (${booking.start_time}–${booking.end_time} WIB)`
        : "",
    },
    items,
    discount_amount: 0,
    service_percent: Number(defaults.service_percent || 0),
    tax_percent: Number(defaults.tax_percent || 0),
    dp_deduction: invoiceType === "settlement" ? dpAmt : 0,
    notes: defaults.payment_notes || "",
    terms: defaults.terms || "",
    thank_you_note: defaults.thank_you_note ?? "Thanks for your Business!",
    signer_name: defaults.signer_name || currentUserName || "",
    signer_role: defaults.signer_role || "Event & Booking Coordinator",
    attachments: Array.isArray(booking?.attachments)
      ? booking.attachments.map((a) => ({ ...a }))
      : [],
  };
}

export default function BookingInvoiceStudio({
  outlet,
  outlets = [],
  bookings = [],
  invoices = [],
  roomSlug = "",
  currentUserName = "",
  initialIntent = null, // { booking, invoiceType } OR { invoice }
  onSaved,
  onDeleted,
  onClearIntent,
}) {
  const [selectedId, setSelectedId] = useState(null);
  const [draft, setDraft] = useState(() => createDraftFromBooking(null, outlet, "dp", currentUserName));
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingAtt, setUploadingAtt] = useState(false);
  const logoInputRef = useRef(null);
  const attInputRef = useRef(null);
  const userClearedNewRef = useRef(false);

  const bookingsById = useMemo(() => {
    const map = new Map();
    for (let i = 0; i < bookings.length; i += 1) {
      const b = bookings[i];
      if (b?.id && !b.deleted) map.set(b.id, b);
    }
    return map;
  }, [bookings]);

  const outletInvoices = useMemo(
    () => (outlet ? invoices.filter((i) => !i.deleted && i.outlet_id === outlet.id) : invoices.filter((i) => !i.deleted)),
    [invoices, outlet]
  );

  const invoiceById = useMemo(() => {
    const map = new Map();
    for (let i = 0; i < outletInvoices.length; i += 1) {
      map.set(outletInvoices[i].id, outletInvoices[i]);
    }
    return map;
  }, [outletInvoices]);

  const invoiceByBookingId = useMemo(() => {
    const map = new Map();
    for (let i = 0; i < outletInvoices.length; i += 1) {
      const inv = outletInvoices[i];
      if (inv.booking_id && !map.has(inv.booking_id)) {
        map.set(inv.booking_id, inv);
      }
    }
    return map;
  }, [outletInvoices]);

  const bookingSelectOptions = useMemo(() => {
    const opts = [{ value: "", label: "Isi otomatis dari Booking..." }];
    const MAX_DROPDOWN = 120;
    let count = 0;
    let includedSelected = !draft.booking_id;
    for (let i = 0; i < bookings.length; i += 1) {
      const b = bookings[i];
      if (!b || b.deleted) continue;
      if (outlet && b.outlet_id !== outlet.id) continue;
      if (count < MAX_DROPDOWN) {
        opts.push({
          value: b.id,
          label: `${b.booking_code} · ${b.full_name} (${b.room_name})`,
        });
        if (b.id === draft.booking_id) includedSelected = true;
        count += 1;
      } else if (!includedSelected && b.id === draft.booking_id) {
        opts.push({
          value: b.id,
          label: `${b.booking_code} · ${b.full_name} (${b.room_name})`,
        });
        includedSelected = true;
        break;
      }
    }
    return opts;
  }, [bookings, outlet, draft.booking_id]);

  const invoiceSelectOptions = useMemo(() => {
    const opts = [{ value: "", label: `Riwayat Invoice (${outletInvoices.length})` }];
    const slice = outletInvoices.slice(0, 120);
    let includedSelected = !selectedId;
    for (let i = 0; i < slice.length; i += 1) {
      const inv = slice[i];
      if (inv.id === selectedId) includedSelected = true;
      opts.push({
        value: inv.id,
        label: `${inv.invoice_number} · ${inv.bill_to?.name || "-"} (${formatRupiah(inv.amount_due)})`,
      });
    }
    if (!includedSelected && selectedId) {
      const activeInv = invoiceById.get(selectedId);
      if (activeInv) {
        opts.push({
          value: activeInv.id,
          label: `${activeInv.invoice_number} · ${activeInv.bill_to?.name || "-"} (${formatRupiah(activeInv.amount_due)})`,
        });
      }
    }
    return opts;
  }, [outletInvoices, selectedId, invoiceById]);

  // Sync when launched from Booking Detail Drawer or Table Row
  useEffect(() => {
    if (!initialIntent) return;
    userClearedNewRef.current = false;
    if (initialIntent.invoice) {
      setSelectedId(initialIntent.invoice.id);
      const linkedBk = bookingsById.get(initialIntent.invoice.booking_id);
      setDraft(cloneInvoiceDraft(initialIntent.invoice, linkedBk?.attachments));
    } else if (initialIntent.booking) {
      const targetOutlet = outlets.find((o) => o.id === initialIntent.booking.outlet_id) || outlet;
      setSelectedId(null);
      setDraft(
        createDraftFromBooking(
          initialIntent.booking,
          targetOutlet,
          initialIntent.invoiceType || "dp",
          currentUserName
        )
      );
    }
    onClearIntent?.();
  }, [initialIntent, outlets, outlet, bookingsById, currentUserName, onClearIntent]);

  // Auto-load the latest generated invoice when opening Invoice Studio directly without intent
  useEffect(() => {
    if (initialIntent || selectedId || userClearedNewRef.current) return;
    if (draft.booking_id || draft.bill_to?.name) return;
    if (outletInvoices.length > 0) {
      const latest = outletInvoices[0];
      setSelectedId(latest.id);
      const linkedBk = bookingsById.get(latest.booking_id);
      setDraft(cloneInvoiceDraft(latest, linkedBk?.attachments));
    }
  }, [outletInvoices, initialIntent, selectedId, draft.booking_id, draft.bill_to?.name, bookingsById]);

  // Computed live invoice totals
  const computed = useMemo(() => {
    const items = (draft.items || []).map((it) => ({
      ...it,
      amount: Math.round((Number(it.qty) || 0) * (Number(it.unit_price) || 0)),
    }));
    const subtotal = items.reduce((s, it) => s + it.amount, 0);
    const discount_amount = Math.max(0, Math.min(subtotal, Math.round(Number(draft.discount_amount) || 0)));
    const afterDiscount = Math.max(0, subtotal - discount_amount);
    const service_percent = Math.max(0, Math.min(50, Number(draft.service_percent) || 0));
    const tax_percent = Math.max(0, Math.min(50, Number(draft.tax_percent) || 0));
    const service_amount = Math.round((afterDiscount * service_percent) / 100);
    const tax_amount = Math.round(((afterDiscount + service_amount) * tax_percent) / 100);
    const grand_total = afterDiscount + service_amount + tax_amount;
    const dp_deduction =
      draft.invoice_type === "settlement"
        ? Math.max(0, Math.min(grand_total, Math.round(Number(draft.dp_deduction) || 0)))
        : 0;
    const amount_due = Math.max(0, grand_total - dp_deduction);
    return {
      ...draft,
      items,
      subtotal,
      discount_amount,
      service_percent,
      service_amount,
      tax_percent,
      tax_amount,
      grand_total,
      dp_deduction,
      amount_due,
    };
  }, [draft]);

  const handleUploadLogo = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const uploaded = await uploadFile(file, { maxDim: 900 });
      setDraft((p) => ({
        ...p,
        branding: { ...(p.branding || {}), logo_url: uploaded.url },
      }));
      toast.success("Logo invoice berhasil diunggah.");
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengunggah logo."));
    } finally {
      setUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = "";
    }
  };

  const handleUploadAttachments = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploadingAtt(true);
    try {
      const uploaded = [];
      for (const file of files) {
        const res = await uploadFile(file, { skipCompress: file.type === "application/pdf" });
        if (res?.url) {
          uploaded.push({
            id: `att_inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            kind: "invoice_proof",
            name: res.name || file.name,
            url: res.url,
            uploaded_by: currentUserName || "Admin",
          });
        }
      }
      if (uploaded.length > 0) {
        const nextAttachments = [...(draft.attachments || []), ...uploaded];
        setDraft((p) => ({ ...p, attachments: nextAttachments }));
        if (selectedId) {
          const { data } = await api.patch(`/bookings/invoices/${selectedId}`, {
            attachments: nextAttachments,
          });
          setDraft(data.invoice);
          onSaved?.(data.invoice, data.booking);
          if (data?.auto_stage_transition?.changed) {
            toast.success(`${uploaded.length} lampiran diunggah · tahap booking otomatis diperbarui.`);
          } else {
            toast.success(`${uploaded.length} lampiran bukti diunggah & disinkronkan ke booking.`);
          }
        } else {
          toast.success(`${uploaded.length} lampiran bukti ditambahkan ke draf invoice.`);
        }
      }
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengunggah lampiran bukti invoice."));
    } finally {
      setUploadingAtt(false);
      if (attInputRef.current) attInputRef.current.value = "";
    }
  };

  const handleRemoveAttachment = async (attId) => {
    const nextAttachments = (draft.attachments || []).filter((x) => x.id !== attId);
    setDraft((p) => ({ ...p, attachments: nextAttachments }));
    if (selectedId) {
      try {
        const { data } = await api.patch(`/bookings/invoices/${selectedId}`, {
          attachments: nextAttachments,
        });
        setDraft(data.invoice);
        onSaved?.(data.invoice, data.booking);
        toast.success("Lampiran dihapus & disinkronkan.");
      } catch (err) {
        toast.error(errMsg(err, "Gagal menghapus lampiran."));
      }
    }
  };

  const handleSave = async () => {
    if (!draft.bill_to?.name?.trim()) {
      toast.error("Nama client (BILL TO) wajib diisi.");
      return;
    }
    setSaving(true);
    try {
      if (selectedId) {
        const { data } = await api.patch(`/bookings/invoices/${selectedId}`, computed);
        setDraft(data.invoice);
        onSaved?.(data.invoice, data.booking);
        if (data?.auto_stage_transition?.changed) {
          toast.success(`Invoice ${data.invoice.invoice_number} diperbarui · tahap booking otomatis disesuaikan.`);
        } else {
          toast.success(`Invoice ${data.invoice.invoice_number} diperbarui.`);
        }
      } else {
        const { data } = await api.post("/bookings/invoices", computed);
        setSelectedId(data.invoice.id);
        setDraft(data.invoice);
        onSaved?.(data.invoice, data.booking);
        if (data?.auto_stage_transition?.changed) {
          toast.success(`Invoice ${data.invoice.invoice_number} dibuat · tahap booking otomatis disesuaikan.`);
        } else {
          toast.success(`Invoice ${data.invoice.invoice_number} berhasil dibuat.`);
        }
      }
    } catch (err) {
      toast.error(errMsg(err, "Gagal menyimpan invoice."));
    } finally {
      setSaving(false);
    }
  };

  const handleExportPdf = async () => {
    setExporting(true);
    try {
      let targetInvoice = computed;
      if (!targetInvoice.invoice_number) {
        targetInvoice = {
          ...computed,
          invoice_number: `INV-${(outlet?.name || "BZY").replace(/[^a-zA-Z]/g, "").toUpperCase().slice(0, 3) || "BZY"}-${new Date().getFullYear()}-DRAFT`,
        };
      }
      await exportBookingInvoicePdf(targetInvoice, roomSlug);
      toast.success("Invoice PDF berhasil diunduh.");
    } catch (err) {
      toast.error("Gagal mengekspor PDF. Coba lagi.");
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteInvoice = async (id) => {
    try {
      await api.delete(`/bookings/invoices/${id}`);
      if (selectedId === id) {
        userClearedNewRef.current = true;
        setSelectedId(null);
        setDraft(createDraftFromBooking(null, outlet, "dp", currentUserName));
      }
      onDeleted?.(id);
      toast.success("Invoice dihapus.");
    } catch (err) {
      toast.error(errMsg(err, "Gagal menghapus invoice."));
    }
  };

  const accent = computed.branding?.accent_color || "#DC2626";
  const previewLogoUrl = resolveBookingMediaUrl(computed.branding?.logo_url, roomSlug);
  const taxAndServiceTotal = (computed.tax_amount || 0) + (computed.service_amount || 0);
  const bankTransferText = [
    String(computed.branding?.bank_name || "").trim(),
    String(computed.branding?.account_number || "").trim(),
    String(computed.branding?.account_holder || "").trim()
      ? `a.n. ${String(computed.branding.account_holder).trim()}`
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const previewInfoLabel = String(computed.branding?.qris_note || "").trim()
    ? "QRIS / Info :"
    : String(computed.branding?.email || "").trim()
      ? "Email :"
      : "";
  const previewInfoValue =
    String(computed.branding?.qris_note || "").trim() ||
    String(computed.branding?.email || "").trim() ||
    "";

  return (
    <div className="space-y-4">
      {/* Top Action Strip + Saved Invoices Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              userClearedNewRef.current = true;
              setSelectedId(null);
              setDraft(createDraftFromBooking(null, outlet, "dp", currentUserName));
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface2 px-3.5 text-xs font-bold text-ink hover:bg-surface whitespace-nowrap cursor-pointer"
          >
            <FilePlus2 size={14} />
            Invoice Baru
          </button>

          <AppSelect
            value={draft.booking_id || ""}
            onValueChange={(val) => {
              const bk = bookingsById.get(val);
              if (bk) {
                userClearedNewRef.current = false;
                const targetOut = outlets.find((o) => o.id === bk.outlet_id) || outlet;
                const existing = invoiceByBookingId.get(bk.id);
                if (existing) {
                  setSelectedId(existing.id);
                  setDraft(cloneInvoiceDraft(existing, bk.attachments));
                } else {
                  setSelectedId(null);
                  setDraft(createDraftFromBooking(bk, targetOut, draft.invoice_type || "dp", currentUserName));
                }
              }
            }}
            options={bookingSelectOptions}
            className="h-9 w-64 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-ink"
          />

          {outletInvoices.length > 0 && (
            <AppSelect
              value={selectedId || ""}
              onValueChange={(val) => {
                const inv = invoiceById.get(val);
                if (inv) {
                  userClearedNewRef.current = false;
                  setSelectedId(inv.id);
                  const linkedBk = bookingsById.get(inv.booking_id);
                  setDraft(cloneInvoiceDraft(inv, linkedBk?.attachments));
                }
              }}
              options={invoiceSelectOptions}
              className="h-9 w-60 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-ink"
            />
          )}
        </div>

        <div className="flex items-center gap-2">
          {selectedId && (
            <button
              type="button"
              onClick={() => handleDeleteInvoice(selectedId)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-red-300 bg-surface2 text-red-600 hover:bg-red-50 dark:border-red-900 cursor-pointer"
              title="Hapus invoice"
            >
              <Trash2 size={14} />
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface2 px-4 text-xs font-bold text-ink hover:bg-surface whitespace-nowrap disabled:opacity-50 cursor-pointer"
          >
            <Save size={14} />
            {saving ? "Menyimpan..." : selectedId ? "Simpan Perubahan" : "Simpan Invoice"}
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportPdf}
            className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-bold whitespace-nowrap disabled:opacity-50 cursor-pointer"
          >
            <Download size={14} />
            {exporting ? "Membuat PDF..." : "Export PDF"}
          </button>
        </div>
      </div>

      {/* Split-Screen Editor (Left) + Live A4 Paper Preview (Right) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* LEFT EDITOR (1:1 synced with PDF layout) */}
        <div className="space-y-4 xl:col-span-5">
          {/* 1. Brand, Logo, Warna & Kontak Footer */}
          <div className="rounded-2xl border border-border bg-surface p-4 space-y-3.5">
            <h3 className="text-xs font-bold text-ink">1. Header Brand, Warna &amp; Kontak Footer</h3>

            <div className="flex items-center gap-3">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-surface2">
                {previewLogoUrl ? (
                  <img
                    src={previewLogoUrl}
                    alt="Logo"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain p-1"
                  />
                ) : (
                  <Coffee size={20} style={{ color: accent }} />
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadLogo}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingLogo}
                  onClick={() => logoInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface2 px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface whitespace-nowrap cursor-pointer"
                >
                  <Upload size={13} />
                  {uploadingLogo ? "Mengunggah..." : "Upload Logo"}
                </button>
                {draft.branding?.logo_url && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({ ...p, branding: { ...(p.branding || {}), logo_url: "" } }))
                    }
                    className="inline-flex items-center gap-1 rounded-xl border border-border bg-surface2 px-2.5 py-1.5 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
                  >
                    <X size={12} />
                    Hapus
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-semibold text-sub">Warna Aksen Bar &amp; Total</label>
              <div className="flex flex-wrap items-center gap-2">
                {ACCENT_PRESETS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({ ...p, branding: { ...(p.branding || {}), accent_color: c.hex } }))
                    }
                    title={c.label}
                    className={`h-7 w-7 rounded-lg border-2 transition-transform cursor-pointer ${
                      accent.toLowerCase() === c.hex.toLowerCase()
                        ? "scale-110 border-ink"
                        : "border-transparent"
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
                <input
                  type="color"
                  value={accent}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      branding: { ...(p.branding || {}), accent_color: e.target.value },
                    }))
                  }
                  className="h-7 w-9 cursor-pointer rounded-lg border border-border bg-surface2 p-0.5"
                  title="Pilih warna kustom"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                type="text"
                value={draft.branding?.company_name || ""}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, branding: { ...(p.branding || {}), company_name: e.target.value } }))
                }
                placeholder="Nama Brand / Outlet"
                className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs font-semibold text-ink"
              />
              <input
                type="text"
                value={draft.branding?.company_subtitle || ""}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    branding: { ...(p.branding || {}), company_subtitle: e.target.value },
                  }))
                }
                placeholder="Subjudul (opsional)"
                className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs text-ink"
              />
              <input
                type="text"
                value={draft.branding?.address || ""}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, branding: { ...(p.branding || {}), address: e.target.value } }))
                }
                placeholder="Alamat Usaha (Footer Kiri)"
                className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs text-ink sm:col-span-2"
              />
              <input
                type="text"
                value={draft.branding?.phone || ""}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, branding: { ...(p.branding || {}), phone: e.target.value } }))
                }
                placeholder="Telepon Outlet (Footer Tengah)"
                className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs text-ink tabular-nums"
              />
              <input
                type="text"
                value={draft.branding?.email || ""}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, branding: { ...(p.branding || {}), email: e.target.value } }))
                }
                placeholder="Email Outlet (Footer Kanan)"
                className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs text-ink"
              />
              <input
                type="text"
                value={draft.branding?.website || ""}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, branding: { ...(p.branding || {}), website: e.target.value } }))
                }
                placeholder="Website (mis. aslispace.id)"
                className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs text-ink sm:col-span-2"
              />
            </div>
          </div>

          {/* 2. Detail Invoice & BILL TO */}
          <div className="rounded-2xl border border-border bg-surface p-4 space-y-3">
            <h3 className="text-xs font-bold text-ink">2. Detail Invoice &amp; BILL TO Client</h3>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="min-w-0">
                <label className="mb-1 block text-[11px] font-semibold text-sub">Tipe Invoice</label>
                <AppSelect
                  value={draft.invoice_type}
                  onValueChange={(val) => setDraft((p) => ({ ...p, invoice_type: val }))}
                  options={[
                    { value: "dp", label: "Invoice DP (Booking Fee)" },
                    { value: "settlement", label: "Invoice Pelunasan (Potong DP)" },
                    { value: "full", label: "Invoice Penuh" },
                  ]}
                  className="h-9 w-full rounded-full border border-border bg-surface px-3 text-xs"
                />
              </div>
              <div className="min-w-0">
                <label className="mb-1 block text-[11px] font-semibold text-sub">Status Pembayaran</label>
                <AppSelect
                  value={draft.status}
                  onValueChange={(val) => setDraft((p) => ({ ...p, status: val }))}
                  options={[
                    { value: "unpaid", label: "Unpaid (Menunggu)" },
                    { value: "dp_paid", label: "DP Terbayar" },
                    { value: "paid", label: "Lunas (Paid)" },
                    { value: "void", label: "Void / Batal" },
                  ]}
                  className="h-9 w-full rounded-full border border-border bg-surface px-3 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="min-w-0">
                <label className="mb-1 block text-[11px] font-semibold text-sub">No. Invoice</label>
                <input
                  type="text"
                  value={draft.invoice_number || ""}
                  onChange={(e) => setDraft((p) => ({ ...p, invoice_number: e.target.value }))}
                  placeholder="Otomatis"
                  className="h-9 w-full rounded-xl border border-border bg-surface2 px-2.5 py-2 font-mono text-xs text-ink outline-none focus:border-brand"
                />
              </div>
              <div className="min-w-0">
                <label className="mb-1 block text-[11px] font-semibold text-sub">Invoice Date</label>
                <DatePicker
                  value={draft.issue_date || ""}
                  onChange={(val) => setDraft((p) => ({ ...p, issue_date: val }))}
                  clearable={false}
                  className="h-9 w-full rounded-xl border-border bg-surface2 px-2 text-xs"
                />
              </div>
              <div className="min-w-0">
                <label className="mb-1 block text-[11px] font-semibold text-sub">Due Date</label>
                <DatePicker
                  value={draft.due_date || ""}
                  onChange={(val) => setDraft((p) => ({ ...p, due_date: val }))}
                  clearable={false}
                  className="h-9 w-full rounded-xl border-border bg-surface2 px-2 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={draft.bill_to?.name || ""}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, bill_to: { ...(p.bill_to || {}), name: e.target.value } }))
                }
                placeholder="Nama Client (BILL TO) *"
                className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs font-semibold text-ink"
              />
              <input
                type="text"
                value={draft.bill_to?.organization || ""}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, bill_to: { ...(p.bill_to || {}), organization: e.target.value } }))
                }
                placeholder="Perusahaan / Komunitas"
                className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs text-ink"
              />
              <input
                type="text"
                value={draft.bill_to?.phone || ""}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, bill_to: { ...(p.bill_to || {}), phone: e.target.value } }))
                }
                placeholder="No. Telepon / WhatsApp"
                className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs text-ink tabular-nums"
              />
              <input
                type="email"
                value={draft.bill_to?.email || ""}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, bill_to: { ...(p.bill_to || {}), email: e.target.value } }))
                }
                placeholder="Email Client"
                className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs text-ink"
              />
              <input
                type="text"
                value={draft.bill_to?.address || ""}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, bill_to: { ...(p.bill_to || {}), address: e.target.value } }))
                }
                placeholder="Alamat Client / Domisili"
                className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs text-ink sm:col-span-2"
              />
              <input
                type="text"
                value={draft.bill_to?.event_summary || ""}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, bill_to: { ...(p.bill_to || {}), event_summary: e.target.value } }))
                }
                placeholder="Ringkasan Ruangan & Jadwal Acara"
                className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs text-ink sm:col-span-2"
              />
            </div>
          </div>

          {/* 3. Line Items & Taxes */}
          <div className="rounded-2xl border border-border bg-surface p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-ink">3. Rincian Item (Description, QTY, Unit Price)</h3>
              <button
                type="button"
                onClick={() =>
                  setDraft((p) => ({
                    ...p,
                    items: [
                      ...(p.items || []),
                      { id: `item_${Date.now()}`, description: "", details: "", qty: 1, unit_price: 0 },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface2 px-2.5 py-1 text-[11px] font-bold text-ink hover:bg-surface cursor-pointer"
              >
                <Plus size={12} />
                Tambah Item
              </button>
            </div>

            <div className="space-y-2.5">
              {(draft.items || []).map((item, idx) => (
                <div key={item.id || idx} className="rounded-xl border border-border bg-surface2/50 p-2.5 space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={item.description}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraft((p) => ({
                          ...p,
                          items: p.items.map((x, i) => (i === idx ? { ...x, description: val } : x)),
                        }));
                      }}
                      placeholder="Deskripsi item (mis. VIP Room Package / F&B Min. Spend)"
                      className="flex-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink"
                    />
                    {draft.items.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({ ...p, items: p.items.filter((_, i) => i !== idx) }))
                        }
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-sub hover:text-red-600 cursor-pointer"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={item.details || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((p) => ({
                        ...p,
                        items: p.items.map((x, i) => (i === idx ? { ...x, details: val } : x)),
                      }));
                    }}
                    placeholder="Keterangan jadwal / pax (opsional)"
                    className="w-full rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] text-sub"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={1}
                      value={item.qty}
                      onChange={(e) => {
                        const val = Number(e.target.value) || 0;
                        setDraft((p) => ({
                          ...p,
                          items: p.items.map((x, i) => (i === idx ? { ...x, qty: val } : x)),
                        }));
                      }}
                      placeholder="QTY"
                      className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-ink tabular-nums"
                    />
                    <IdrCurrencyInput
                      value={item.unit_price}
                      onValueChange={(digits) => {
                        const val = Number(digits || 0);
                        setDraft((p) => ({
                          ...p,
                          items: p.items.map((x, i) => (i === idx ? { ...x, unit_price: val } : x)),
                        }));
                      }}
                      placeholder="Unit Price (Rp)"
                      className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink tabular-nums outline-none focus:border-brand"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-sub">Diskon (Rp)</label>
                <IdrCurrencyInput
                  value={draft.discount_amount}
                  onValueChange={(digits) =>
                    setDraft((p) => ({ ...p, discount_amount: Number(digits || 0) }))
                  }
                  className="w-full rounded-xl border border-border bg-surface2 px-2.5 py-1.5 text-xs text-ink tabular-nums outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-sub">Service (%)</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={draft.service_percent}
                  onChange={(e) => setDraft((p) => ({ ...p, service_percent: Number(e.target.value) || 0 }))}
                  className="w-full rounded-xl border border-border bg-surface2 px-2.5 py-1.5 text-xs text-ink tabular-nums outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-sub">Taxes / PPN (%)</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={draft.tax_percent}
                  onChange={(e) => setDraft((p) => ({ ...p, tax_percent: Number(e.target.value) || 0 }))}
                  className="w-full rounded-xl border border-border bg-surface2 px-2.5 py-1.5 text-xs text-ink tabular-nums outline-none focus:border-brand"
                />
              </div>
            </div>

            {draft.invoice_type === "settlement" && (
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-sub">
                  Potongan DP (Booking Fee) yang Sudah Dibayar (Rp)
                </label>
                <IdrCurrencyInput
                  value={draft.dp_deduction}
                  onValueChange={(digits) =>
                    setDraft((p) => ({ ...p, dp_deduction: Number(digits || 0) }))
                  }
                  className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs font-bold text-ink tabular-nums outline-none focus:border-brand"
                />
              </div>
            )}
          </div>

          {/* 4. Bank Transfer, Terms & Conditions & Penutup */}
          <div className="rounded-2xl border border-border bg-surface p-4 space-y-2.5">
            <h3 className="text-xs font-bold text-ink">4. Bank Transfer, Terms &amp; Conditions</h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="text"
                value={draft.branding?.bank_name || ""}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, branding: { ...(p.branding || {}), bank_name: e.target.value } }))
                }
                placeholder="Nama Bank (BCA)"
                className="rounded-xl border border-border bg-surface2 px-3 py-2 text-xs text-ink"
              />
              <input
                type="text"
                value={draft.branding?.account_number || ""}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    branding: { ...(p.branding || {}), account_number: e.target.value },
                  }))
                }
                placeholder="No. Rekening"
                className="rounded-xl border border-border bg-surface2 px-3 py-2 font-mono text-xs text-ink tabular-nums"
              />
              <input
                type="text"
                value={draft.branding?.account_holder || ""}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    branding: { ...(p.branding || {}), account_holder: e.target.value },
                  }))
                }
                placeholder="Atas Nama"
                className="rounded-xl border border-border bg-surface2 px-3 py-2 text-xs text-ink"
              />
            </div>
            <input
              type="text"
              value={draft.branding?.qris_note || ""}
              onChange={(e) =>
                setDraft((p) => ({ ...p, branding: { ...(p.branding || {}), qris_note: e.target.value } }))
              }
              placeholder="Info QRIS / Email Konfirmasi Pembayaran"
              className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs text-ink"
            />
            <textarea
              rows={2}
              value={draft.terms || ""}
              onChange={(e) => setDraft((p) => ({ ...p, terms: e.target.value }))}
              placeholder="Terms & Conditions (mis. Payment is due within 3 days...)"
              className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs text-ink"
            />
            <textarea
              rows={2}
              value={draft.notes || ""}
              onChange={(e) => setDraft((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Catatan tambahan (opsional)"
              className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs text-ink"
            />
            <input
              type="text"
              value={draft.thank_you_note || ""}
              onChange={(e) => setDraft((p) => ({ ...p, thank_you_note: e.target.value }))}
              placeholder="Kalimat Penutup (Thanks for your Business!)"
              className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs italic text-ink"
            />
          </div>

          {/* 5. Lampiran / Bukti Invoice & Transfer (Synced ke Booking Attachments) */}
          <div className="rounded-2xl border border-border bg-surface p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Paperclip size={14} className="text-brand" />
                <h3 className="text-xs font-bold text-ink">
                  5. Lampiran Bukti Pembayaran &amp; Invoice ({(draft.attachments || []).length})
                </h3>
              </div>
              <input
                ref={attInputRef}
                type="file"
                multiple
                accept="image/*,application/pdf"
                onChange={handleUploadAttachments}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingAtt}
                onClick={() => attInputRef.current?.click()}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-border bg-surface2 px-3 text-[11px] font-bold text-ink hover:bg-surface whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <Upload size={12} />
                {uploadingAtt ? "Mengunggah..." : "+ Upload Bukti"}
              </button>
            </div>

            {(!draft.attachments || draft.attachments.length === 0) ? (
              <p className="rounded-xl border border-dashed border-border bg-surface2/40 px-3 py-3 text-[11px] text-sub">
                Bukti transfer dari Form Publik Client atau file bukti invoice yang Anda upload di sini otomatis tersinkron ke tab <strong>DP &amp; Lampiran</strong> pada booking terkait.
              </p>
            ) : (
              <div className="space-y-1.5">
                {draft.attachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface2/60 px-3 py-2 text-xs"
                  >
                    <a
                      href={fileUrl(att.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-w-0 flex-1 items-center gap-2 font-semibold text-ink hover:text-brand"
                    >
                      <FileText size={13} className="shrink-0 text-brand" />
                      <span className="truncate">{att.name || "Lampiran"}</span>
                    </a>
                    <div className="flex items-center gap-1 shrink-0">
                      <a
                        href={fileUrl(att.url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-sub hover:bg-surface hover:text-brand"
                        title="Buka lampiran"
                      >
                        <ExternalLink size={12} />
                      </a>
                      <button
                        type="button"
                        onClick={() => handleRemoveAttachment(att.id)}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-sub hover:bg-surface hover:text-rose-600 cursor-pointer"
                        title="Hapus lampiran"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT LIVE A4 PAPER PREVIEW (Redesigned matching reference template) */}
        <div className="xl:col-span-7">
          <div className="sticky top-4 flex flex-col overflow-hidden rounded-2xl border border-border bg-white text-zinc-800 shadow-lg">
            {/* Top Full-Bleed Accent Bar */}
            <div className="h-3 w-full" style={{ backgroundColor: accent }} />

            {/* Paper Body */}
            <div className="flex flex-1 flex-col px-7 pt-7 pb-6 sm:px-10 sm:pt-8">
              {/* Centered Logo & Brand Wordmark */}
              <div className="flex flex-col items-center justify-center text-center">
                {previewLogoUrl ? (
                  <div className="flex flex-col items-center gap-1.5">
                    <img
                      src={previewLogoUrl}
                      alt={computed.branding?.company_name}
                      referrerPolicy="no-referrer"
                      className="h-12 max-w-[160px] object-contain"
                    />
                    <span className="text-sm font-extrabold tracking-widest uppercase text-zinc-900">
                      {computed.branding?.company_name || "BEEZY COFFEE SPACE"}
                    </span>
                  </div>
                ) : (
                  <h2 className="text-2xl font-black tracking-tight uppercase text-zinc-900">
                    {computed.branding?.company_name || "BEEZY COFFEE SPACE"}
                  </h2>
                )}
              </div>

              {/* BILL TO (Left) & Invoice Meta + Large INVOICE (Right) */}
              <div className="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-12 sm:items-end">
                <div className="sm:col-span-7 space-y-1.5">
                  <p className="text-xl font-black tracking-tight uppercase text-zinc-900">
                    BILL TO
                  </p>
                  <p className="text-sm font-bold text-zinc-900">
                    {computed.bill_to?.name || "Nama Client"}
                    {computed.bill_to?.organization ? ` — ${computed.bill_to.organization}` : ""}
                  </p>

                  <div className="mt-2 space-y-1.5 text-[11.5px] text-zinc-600">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-white">
                        <Phone size={9} />
                      </span>
                      <span className="tabular-nums">{computed.bill_to?.phone || "-"}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-white">
                        <Mail size={9} />
                      </span>
                      <span>{computed.bill_to?.email || "-"}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-white">
                        <MapPin size={9} />
                      </span>
                      <span>{computed.bill_to?.address || "-"}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-white">
                        <CalendarDays size={9} />
                      </span>
                      <span>{computed.bill_to?.event_summary || "-"}</span>
                    </div>
                  </div>
                </div>

                <div className="sm:col-span-5 flex flex-col items-start sm:items-end justify-between">
                  <div className="w-full max-w-[235px] space-y-1 text-[11.5px]">
                    <div className="flex items-center justify-between gap-4">
                      <span className="font-semibold text-zinc-700">Invoice</span>
                      <span className="font-mono font-bold text-zinc-900 tabular-nums">
                        {computed.invoice_number ? `#${computed.invoice_number}` : "#AUTO"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="font-semibold text-zinc-700">Invoice Date</span>
                      <span className="font-medium text-zinc-700 tabular-nums">
                        {formatDateLongId(computed.issue_date)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="font-semibold text-zinc-700">Due Date</span>
                      <span className="font-medium text-zinc-700 tabular-nums">
                        {formatDateLongId(computed.due_date)}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 text-left sm:text-right">
                    <p className="text-[40px] font-black leading-none tracking-tight text-zinc-800">
                      INVOICE
                    </p>
                    <p className="mt-1 text-[10px] font-bold tracking-wider uppercase text-zinc-500">
                      {computed.invoice_type === "dp"
                        ? "BOOKING FEE (DP)"
                        : computed.invoice_type === "settlement"
                          ? "PELUNASAN"
                          : "FULL PAYMENT"}{" "}
                      ·{" "}
                      <span
                        style={{
                          color:
                            computed.status === "paid"
                              ? "#16A34A"
                              : computed.status === "dp_paid"
                                ? "#D97706"
                                : accent,
                        }}
                      >
                        {computed.status === "paid"
                          ? "PAID"
                          : computed.status === "dp_paid"
                            ? "DP PAID"
                            : computed.status === "void"
                              ? "VOID"
                              : "UNPAID"}
                      </span>
                    </p>
                  </div>
                </div>
              </div>

              {/* Crimson Horizontal Divider */}
              <div className="mt-5 border-t-[1.5px]" style={{ borderColor: accent }} />

              {/* Borderless Crimson Column Headers + Individual Boxed Item Rows */}
              <div className="mt-2">
                <div
                  className="grid grid-cols-12 items-center px-3 py-2 text-[11.5px] font-bold"
                  style={{ color: accent }}
                >
                  <div className="col-span-1 text-center">NO</div>
                  <div className="col-span-5">Description</div>
                  <div className="col-span-1 text-center">QTY</div>
                  <div className="col-span-2 text-right">Unit Price</div>
                  <div className="col-span-3 text-right">Amount</div>
                </div>

                <div className="space-y-1.5">
                  {computed.items.map((item, idx) => (
                    <div
                      key={item.id || idx}
                      className="grid grid-cols-12 items-center border border-zinc-300 bg-zinc-50/75 px-3 py-2.5 text-[11.5px]"
                    >
                      <div className="col-span-1 text-center font-medium text-zinc-700 tabular-nums">
                        {idx + 1}
                      </div>
                      <div className="col-span-5 pr-2">
                        <p className="font-semibold text-zinc-800">{item.description || "-"}</p>
                        {item.details && (
                          <p className="mt-0.5 text-[10px] leading-snug text-zinc-500">{item.details}</p>
                        )}
                      </div>
                      <div className="col-span-1 text-center font-medium text-zinc-700 tabular-nums">
                        {item.qty}
                      </div>
                      <div className="col-span-2 text-right font-medium text-zinc-700 tabular-nums">
                        {formatRupiah(item.unit_price)}
                      </div>
                      <div className="col-span-3 text-right font-bold text-zinc-900 tabular-nums">
                        {formatRupiah(item.amount)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Terms & Conditions (Left) + Totals & Solid Red TOTAL Bar (Right) */}
              <div className="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-12">
                <div className="sm:col-span-7 space-y-2.5 text-[11.5px] text-zinc-700">
                  {String(computed.terms || "").trim() && (
                    <div>
                      <p className="text-base font-bold italic text-zinc-900">Terms &amp; Conditions</p>
                      <p className="mt-1 whitespace-pre-line leading-relaxed text-zinc-600">
                        {computed.terms}
                      </p>
                    </div>
                  )}
                  {String(computed.notes || "").trim() && (
                    <p className="whitespace-pre-line text-[11px] leading-relaxed text-zinc-500">
                      {computed.notes}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-5 space-y-2 text-[11.5px]">
                  <div className="flex items-center justify-between text-zinc-700">
                    <span>Sub Total</span>
                    <span className="font-semibold text-zinc-900 tabular-nums">
                      {formatRupiah(computed.subtotal)}
                    </span>
                  </div>
                  {computed.discount_amount > 0 && (
                    <div className="flex items-center justify-between text-emerald-700">
                      <span>Discount</span>
                      <span className="font-semibold tabular-nums">
                        - {formatRupiah(computed.discount_amount)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-zinc-700">
                    <span>
                      Taxes
                      {computed.tax_percent > 0 || computed.service_percent > 0
                        ? ` (${[
                            computed.service_percent > 0 ? `Svc ${computed.service_percent}%` : "",
                            computed.tax_percent > 0 ? `PPN ${computed.tax_percent}%` : "",
                          ]
                            .filter(Boolean)
                            .join(" + ")})`
                        : ""}
                    </span>
                    <span className="font-semibold text-zinc-900 tabular-nums">
                      {formatRupiah(taxAndServiceTotal)}
                    </span>
                  </div>
                  {computed.invoice_type === "settlement" && computed.dp_deduction > 0 && (
                    <div className="flex items-center justify-between text-emerald-700">
                      <span>DP Paid</span>
                      <span className="font-semibold tabular-nums">
                        - {formatRupiah(computed.dp_deduction)}
                      </span>
                    </div>
                  )}

                  {/* Solid Red TOTAL Bar + Dark Underline */}
                  <div className="pt-1">
                    <div
                      className="flex items-center justify-between px-4 py-2 text-white"
                      style={{ backgroundColor: accent }}
                    >
                      <span className="text-sm font-extrabold tracking-wide uppercase">TOTAL</span>
                      <span className="text-sm font-extrabold tabular-nums">
                        {formatRupiah(computed.amount_due)}
                      </span>
                    </div>
                    <div className="mt-1 h-[2px] w-full bg-zinc-800" />
                  </div>
                </div>
              </div>

              {/* Full-Width Light Gray Bank Transfer Bar */}
              {(bankTransferText || previewInfoValue) && (
                <div className="mt-7 grid grid-cols-1 gap-x-6 gap-y-2 bg-zinc-200/85 px-5 py-3 text-[11px] leading-relaxed text-zinc-800 sm:grid-cols-2">
                  {bankTransferText && (
                    <div className="min-w-0 break-words">
                      <span className="font-bold text-zinc-900">Bank Transfer : </span>
                      <span>{bankTransferText}</span>
                    </div>
                  )}
                  {previewInfoValue && (
                    <div className={`min-w-0 break-words ${bankTransferText ? "sm:text-right" : ""}`}>
                      <span className="font-bold text-zinc-900">{previewInfoLabel} </span>
                      <span>{previewInfoValue}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Centered Thank You Note Between Hairline Rules */}
              {String(computed.thank_you_note || "").trim() && (
                <div className="mt-6 border-y border-zinc-300 py-3.5 text-center">
                  <p className="text-lg font-medium italic text-zinc-800">
                    {computed.thank_you_note}
                  </p>
                </div>
              )}
            </div>

            {/* Full-Bleed Solid Accent Bottom Footer */}
            <div
              className="grid grid-cols-1 gap-3 px-7 py-4 text-[10.5px] text-white sm:grid-cols-3 sm:items-center sm:px-10"
              style={{ backgroundColor: accent }}
            >
              <div className="flex items-start gap-2">
                <MapPin size={14} className="mt-0.5 shrink-0" />
                <span className="leading-snug">{computed.branding?.address || "-"}</span>
              </div>
              <div className="flex items-center gap-2 sm:justify-center">
                <Phone size={14} className="shrink-0" />
                <span className="tabular-nums">P: {computed.branding?.phone || "-"}</span>
              </div>
              <div className="flex items-center gap-2 sm:justify-end">
                {computed.branding?.email ? <Mail size={14} className="shrink-0" /> : <Globe size={14} className="shrink-0" />}
                <span className="truncate">
                  {computed.branding?.email || computed.branding?.website || "-"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
