import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  AlertTriangle,
  Briefcase,
  Building2,
  CalendarDays,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  History,
  Lock,
  MessageCircle,
  Paperclip,
  Save,
  Send,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, fileUrl, uploadFile } from "../../lib/api";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "../../components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog";
import { AppSelect } from "../../components/ui/select";
import { DatePicker, TimePicker } from "../../components/ui/date-picker";
import { IdrCurrencyInput } from "../../components/ui/idr-currency-input";
import { RupiahReceiptIcon } from "../marketplace/catalogAssets";
import {
  BOOKING_STAGES,
  BOOKING_TYPE_OPTIONS,
  EVENT_ACCESS_OPTIONS,
  EXPECTED_PAX_OPTIONS,
  FACILITY_OPTIONS,
  LOCKING_STAGE_SET,
  STAGE_MAP,
  buildPublicBookingPath,
  buildPublicBookingUrl,
  buildWhatsAppLink,
  checkTimeOverlap,
  computeEndTime,
  formatDateLongId,
  formatRupiah,
} from "./bookingAssets";
import { exportBookingInvoicePdf } from "./invoicePdfExport";

const inpCls =
  "h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink outline-none transition focus:border-brand";
const selCls =
  "h-9 w-full rounded-full border border-border bg-surface px-3.5 text-xs font-medium text-ink outline-none transition focus:border-brand";
const dateCls =
  "h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink";
const areaCls =
  "w-full rounded-xl border border-border bg-surface p-2.5 text-xs font-medium text-ink outline-none transition focus:border-brand";

export default function BookingDetailDrawer({
  booking,
  outlets = [],
  allBookings = [],
  invoices = [],
  teamMembers = [],
  roomSlug = "",
  onClose,
  onUpdated,
  onDeleted,
  onCreateInvoice,
  onOpenInvoice,
}) {
  const location = useLocation();
  const [activeSubTab, setActiveSubTab] = useState("utama");
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [noteText, setNoteText] = useState("");
  const [addingNote, setAddingNote] = useState(false);
  const [uploadingField, setUploadingField] = useState("");
  const [exportingInvId, setExportingInvId] = useState("");
  const dpFileRef = useRef(null);
  const settFileRef = useRef(null);
  const attFileRef = useRef(null);

  useEffect(() => {
    if (!booking) {
      setDraft(null);
      setConfirmDeleteOpen(false);
      return;
    }
    setActiveSubTab("utama");
    setDraft({
      outlet_id: booking.outlet_id || "",
      room_id: booking.room_id || "",
      stage: booking.stage || "lead_in",
      full_name: booking.full_name || "",
      phone: booking.phone || "",
      email: booking.email || "",
      booking_type: booking.booking_type || "Individual",
      organization_name: booking.organization_name || "",
      client_address: booking.client_address || "",
      expected_pax: booking.expected_pax || "10–20 people",
      event_access: booking.event_access || "Not decided yet",
      event_description: booking.event_description || "",
      facilities: Array.isArray(booking.facilities) ? booking.facilities : [],
      event_date: booking.event_date || "",
      start_time: booking.start_time || "10:00",
      end_time: computeEndTime(booking.start_time, booking.duration_label, booking.end_time),
      duration_label: booking.duration_label || "1–2 hours",
      pic_user_id: booking.pic_user_id || "",
      referred_by_id: booking.referred_by_id || "",
      total_amount: Number(booking.total_amount || 0),
      dp_amount: Number(booking.dp_amount || 0),
      settlement_amount: Number(booking.settlement_amount || 0),
      notes: booking.notes || "",
    });
  }, [booking]);

  const activeOutlet = useMemo(
    () => outlets.find((o) => o.id === (draft?.outlet_id || booking?.outlet_id)) || outlets[0],
    [outlets, draft?.outlet_id, booking?.outlet_id]
  );

  const activeRooms = useMemo(
    () => (activeOutlet?.rooms || []).filter((r) => r && r.active !== false),
    [activeOutlet]
  );

  const relatedInvoices = useMemo(
    () => invoices.filter((inv) => inv && !inv.deleted && inv.booking_id === booking?.id),
    [invoices, booking?.id]
  );

  const sameSlotBookings = useMemo(() => {
    if (!booking?.id || !draft?.outlet_id || !draft?.room_id || !draft?.event_date) return [];
    return allBookings.filter(
      (b) =>
        b &&
        !b.deleted &&
        b.id !== booking.id &&
        LOCKING_STAGE_SET.has(b.stage) &&
        b.outlet_id === draft.outlet_id &&
        b.room_id === draft.room_id &&
        b.event_date === draft.event_date
    );
  }, [allBookings, booking?.id, draft?.outlet_id, draft?.room_id, draft?.event_date]);

  const conflictCheck = useMemo(() => {
    if (!draft || !booking || !LOCKING_STAGE_SET.has(draft.stage)) return null;
    if (!draft.event_date || !draft.start_time || !draft.end_time || sameSlotBookings.length === 0) {
      return null;
    }
    return (
      sameSlotBookings.find((b) => {
        const bEnd = computeEndTime(b.start_time, b.duration_label, b.end_time);
        return checkTimeOverlap(draft.start_time, draft.end_time, b.start_time, bEnd);
      }) || null
    );
  }, [sameSlotBookings, booking, draft?.stage, draft?.event_date, draft?.start_time, draft?.end_time]);

  const isOpen = Boolean(booking && draft);
  const stageMeta = STAGE_MAP[draft?.stage || booking?.stage] || BOOKING_STAGES[0];
  const selectedRoomObj = activeRooms.find((r) => r.id === draft?.room_id);
  const remainingBalance = draft
    ? Math.max(0, Number(draft.total_amount || 0) - (booking?.dp_verified ? Number(draft.dp_amount || 0) : 0))
    : 0;

  const waHref = booking && draft
    ? buildWhatsAppLink(
        draft.phone || booking.phone,
        `Halo Kak ${draft.full_name || booking.full_name}, saya dari tim ${activeOutlet?.name || "Beezy Coffee Space"} ingin follow-up pengajuan booking ${selectedRoomObj?.name || booking.room_name || "ruangan"} (${booking.booking_code}) untuk tanggal ${formatDateLongId(draft.event_date)} pukul ${draft.start_time}–${draft.end_time} WIB.`
      )
    : "";

  const returnToPath = `${location.pathname}${location.search || ""}`;
  const publicFormLink = activeOutlet ? buildPublicBookingUrl(activeOutlet, roomSlug) : "";
  const publicFormAppPath = activeOutlet
    ? buildPublicBookingPath(activeOutlet, roomSlug, { extraQuery: { from: returnToPath } })
    : "";

  const savePatch = async (patchPayload, successMsg = "Perubahan booking disimpan.") => {
    if (!booking?.id) return;
    setSaving(true);
    try {
      const { data } = await api.patch(`/bookings/${booking.id}`, patchPayload);
      onUpdated?.(data.booking, data.synced_invoices);
      if (data?.booking?.stage) {
        setDraft((prev) => (prev ? { ...prev, stage: data.booking.stage } : prev));
      }
      if (data?.auto_stage_transition?.changed) {
        const autoLabel = STAGE_MAP[data.auto_stage_transition.to]?.label || data.auto_stage_transition.to;
        toast.success(`${successMsg} Tahap otomatis disesuaikan ke "${autoLabel}".`);
      } else if (data?.auto_stage_transition?.blocked_reason) {
        toast.success(successMsg);
        toast.warning(data.auto_stage_transition.blocked_reason);
      } else {
        toast.success(successMsg);
      }
    } catch (err) {
      toast.error(errMsg(err, "Gagal memperbarui booking."));
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitSave = async (e) => {
    e?.preventDefault?.();
    if (!draft?.full_name?.trim()) {
      toast.error("Nama client / pemesan wajib diisi.");
      return;
    }
    if (conflictCheck) {
      toast.error("Slot ruangan bentrok dengan jadwal lain. Ubah jam/ruangan sebelum menyimpan.");
      return;
    }
    await savePatch(draft);
  };

  const handleUploadReceipt = async (kind, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingField(kind);
    try {
      const uploaded = await uploadFile(file, { skipCompress: file.type === "application/pdf" });
      const payload =
        kind === "dp"
          ? { dp_receipt_url: uploaded.url, dp_receipt_name: uploaded.name || file.name }
          : kind === "settlement"
            ? { settlement_receipt_url: uploaded.url, settlement_receipt_name: uploaded.name || file.name }
            : {
                add_attachment: {
                  kind: "invoice_proof",
                  name: uploaded.name || file.name,
                  url: uploaded.url,
                },
              };
      await savePatch(
        payload,
        kind === "dp"
          ? "Bukti transfer DP diunggah & masuk ke lampiran."
          : kind === "settlement"
            ? "Bukti pelunasan diunggah & masuk ke lampiran."
            : "Lampiran bukti invoice berhasil ditambahkan."
      );
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengunggah lampiran."));
    } finally {
      setUploadingField("");
      if (dpFileRef.current) dpFileRef.current.value = "";
      if (settFileRef.current) settFileRef.current.value = "";
      if (attFileRef.current) attFileRef.current.value = "";
    }
  };

  const handleRemoveAttachment = async (attId) => {
    await savePatch({ remove_attachment_id: attId }, "Lampiran dihapus & disinkronkan ke invoice.");
  };

  const toggleDraftFacility = (item) => {
    setDraft((prev) => {
      const list = Array.isArray(prev.facilities) ? prev.facilities : [];
      const exists = list.includes(item);
      if (item === "No additional setup needed") {
        return { ...prev, facilities: exists ? [] : [item] };
      }
      const filtered = list.filter((f) => f !== "No additional setup needed");
      return {
        ...prev,
        facilities: exists ? filtered.filter((f) => f !== item) : [...filtered, item],
      };
    });
  };

  const handleQuickExportPdf = async (inv, e) => {
    e?.stopPropagation?.();
    setExportingInvId(inv.id);
    try {
      await exportBookingInvoicePdf(inv, roomSlug);
      toast.success(`Invoice ${inv.invoice_number} diunduh sebagai PDF.`);
    } catch {
      toast.error("Gagal mengekspor PDF invoice.");
    } finally {
      setExportingInvId("");
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!noteText.trim() || !booking?.id) return;
    setAddingNote(true);
    try {
      const { data } = await api.post(`/bookings/${booking.id}/notes`, { text: noteText.trim() });
      onUpdated?.(data.booking);
      if (data?.booking?.stage) {
        setDraft((prev) => (prev ? { ...prev, stage: data.booking.stage } : prev));
      }
      setNoteText("");
      if (data?.auto_stage_transition?.changed) {
        const autoLabel = STAGE_MAP[data.auto_stage_transition.to]?.label || data.auto_stage_transition.to;
        toast.success(`Catatan ditambahkan · tahap otomatis ke "${autoLabel}".`);
      } else {
        toast.success("Catatan follow-up ditambahkan.");
      }
    } catch (err) {
      toast.error(errMsg(err, "Gagal menambah catatan."));
    } finally {
      setAddingNote(false);
    }
  };

  const handleDelete = async () => {
    if (!booking?.id) return;
    setDeleting(true);
    try {
      await api.delete(`/bookings/${booking.id}`);
      toast.success("Booking dihapus dan slot kalender dilepas.");
      setConfirmDeleteOpen(false);
      onDeleted?.(booking.id);
      onClose?.();
    } catch (err) {
      toast.error(errMsg(err, "Gagal menghapus booking."));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <Sheet open={isOpen} onOpenChange={(nextOpen) => !nextOpen && onClose?.()}>
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 overflow-hidden bg-surface p-0 sm:max-w-[770px]"
        >
          {isOpen && (
            <>
              {/* Header Matching SalesDealDrawer.jsx */}
              <SheetHeader className="shrink-0 space-y-4 border-b border-border bg-surface px-4 py-4 pr-12 text-left sm:px-6 sm:py-5">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${stageMeta.badgeClass}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${stageMeta.dotClass}`} />
                      {stageMeta.shortLabel}
                    </span>

                    <span className="inline-flex items-center rounded-lg border border-border bg-surface2 px-2.5 py-1 font-mono text-[11px] font-bold text-ink tabular-nums">
                      {booking.booking_code}
                    </span>

                    {LOCKING_STAGE_SET.has(draft.stage) && (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300">
                        <Lock className="h-3 w-3 shrink-0" />
                        Slot Terkunci
                      </span>
                    )}

                    {conflictCheck && (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/55 dark:text-rose-300">
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        Bentrok Jadwal
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col gap-1">
                    <SheetTitle className="truncate text-[18px] font-extrabold leading-snug tracking-tight text-ink">
                      {draft.full_name || booking.full_name}
                    </SheetTitle>
                    <SheetDescription className="truncate text-[13px] leading-relaxed text-sub">
                      {`${activeOutlet?.name || "Outlet"} · ${selectedRoomObj?.name || booking.room_name || "Ruangan"} · Nilai ${formatRupiah(draft.total_amount)}`}
                    </SheetDescription>
                  </div>
                </div>

                {/* Quick Action Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border/70 pt-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {waHref && (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
                      >
                        <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>WhatsApp Client</span>
                      </a>
                    )}
                    {publicFormLink && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(publicFormLink);
                            toast.success("Link form publik disalin.");
                          }}
                          className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-border bg-surface px-3 text-xs font-bold text-ink transition hover:bg-surface2 cursor-pointer"
                        >
                          <Copy className="h-3.5 w-3.5 shrink-0 text-sub" />
                          <span>Salin Link Form</span>
                        </button>
                        <Link
                          to={publicFormAppPath}
                          onClick={() => onClose?.()}
                          className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-border bg-surface px-3 text-xs font-bold text-ink transition hover:bg-surface2"
                        >
                          <ExternalLink className="h-3.5 w-3.5 shrink-0 text-brand" />
                          <span>Buka Form</span>
                        </Link>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onCreateInvoice?.(booking, booking.dp_verified ? "settlement" : "dp")}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-brand/25 bg-brand/10 px-3 text-xs font-bold text-brand transition hover:bg-brand/15 cursor-pointer"
                  >
                    <RupiahReceiptIcon className="h-3.5 w-3.5 shrink-0" />
                    <span>Buka Invoice Studio</span>
                  </button>
                </div>
              </SheetHeader>

              {/* 4 Symmetrical Segmented Sub-Tabs (Matching SalesDealDrawer.jsx) */}
              <div className="shrink-0 border-b border-border bg-surface px-3 py-2.5 sm:px-6 sm:py-3">
                <div className="flex items-center justify-start sm:justify-between gap-1 overflow-x-auto no-scrollbar rounded-xl bg-surface2/70 p-1">
                  {[
                    { id: "utama", label: "Info & Follow-Up", icon: Briefcase },
                    { id: "jadwal", label: "Jadwal & Ruangan", icon: CalendarDays },
                    { id: "pembayaran", label: `DP & Lampiran${(booking.attachments || []).length ? ` (${booking.attachments.length})` : ""}`, icon: CheckCircle2 },
                    { id: "invoice_studio", label: `Invoice (${relatedInvoices.length})`, icon: RupiahReceiptIcon },
                  ].map((tab) => {
                    const Icon = tab.icon;
                    const active = activeSubTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveSubTab(tab.id)}
                        className={`inline-flex h-8 shrink-0 sm:flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                          active ? "bg-surface text-brand shadow-2xs" : "text-sub hover:text-ink"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Scrollable Form Body + Sticky Bottom Bar */}
              <form onSubmit={handleSubmitSave} noValidate className="flex flex-1 flex-col overflow-hidden">
                <div className="flex-1 space-y-4 sm:space-y-5 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
                  {/* SUB-TAB 1: INFO & FOLLOW-UP */}
                  {activeSubTab === "utama" && (
                    <div className="space-y-4">
                      {/* Section 1: Informasi Client & Pemesan */}
                      <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-3.5">
                        <div className="flex items-center gap-2 text-xs font-extrabold tracking-wider text-sub uppercase">
                          <Building2 className="h-3.5 w-3.5 text-brand" />
                          1. Informasi Client & Pemesan
                        </div>

                        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-sub">
                              Nama Client / Pemesan <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="text"
                              value={draft.full_name}
                              onChange={(e) => setDraft((p) => ({ ...p, full_name: e.target.value }))}
                              className={inpCls}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-sub">
                              No. WhatsApp Client
                            </label>
                            <input
                              type="tel"
                              value={draft.phone}
                              onChange={(e) => setDraft((p) => ({ ...p, phone: e.target.value }))}
                              className={`${inpCls} tabular-nums`}
                            />
                          </div>

                          <div>
                            <label className="mb-1 block text-xs font-semibold text-sub">
                              Email Client <span className="font-normal text-sub">(Invoice Bill To)</span>
                            </label>
                            <input
                              type="email"
                              value={draft.email}
                              onChange={(e) => setDraft((p) => ({ ...p, email: e.target.value }))}
                              placeholder="client@email.com"
                              className={inpCls}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-sub">
                              Perusahaan / Komunitas
                            </label>
                            <input
                              type="text"
                              value={draft.organization_name}
                              onChange={(e) => setDraft((p) => ({ ...p, organization_name: e.target.value }))}
                              placeholder="Opsional"
                              className={inpCls}
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <label className="mb-1 block text-xs font-semibold text-sub">
                              Alamat Client / Domisili <span className="font-normal text-sub">(Tampil di Invoice)</span>
                            </label>
                            <input
                              type="text"
                              value={draft.client_address}
                              onChange={(e) => setDraft((p) => ({ ...p, client_address: e.target.value }))}
                              placeholder="Contoh: Jl. Kemang Raya No. 12, Jakarta Selatan"
                              className={inpCls}
                            />
                          </div>

                          <div className="min-w-0">
                            <label className="mb-1 block text-xs font-semibold text-sub">
                              Tipe Pemesan
                            </label>
                            <AppSelect
                              value={draft.booking_type}
                              onValueChange={(v) => setDraft((p) => ({ ...p, booking_type: v }))}
                              className={selCls}
                              options={BOOKING_TYPE_OPTIONS.map((t) => ({ value: t, label: t }))}
                            />
                          </div>

                          <div className="min-w-0">
                            <label className="mb-1 block text-xs font-semibold text-sub">
                              Estimasi Peserta
                            </label>
                            <AppSelect
                              value={draft.expected_pax}
                              onValueChange={(v) => setDraft((p) => ({ ...p, expected_pax: v }))}
                              className={selCls}
                              options={EXPECTED_PAX_OPTIONS.map((x) => ({ value: x, label: x }))}
                            />
                          </div>
                          <div className="min-w-0">
                            <label className="mb-1 block text-xs font-semibold text-sub">
                              Akses Acara
                            </label>
                            <AppSelect
                              value={draft.event_access}
                              onValueChange={(v) => setDraft((p) => ({ ...p, event_access: v }))}
                              className={selCls}
                              options={EVENT_ACCESS_OPTIONS.map((x) => ({ value: x, label: x }))}
                            />
                          </div>

                          <div className="min-w-0">
                            <label className="mb-1 block text-xs font-semibold text-sub">
                              Lead Dari (Referrer)
                            </label>
                            <AppSelect
                              value={draft.referred_by_id}
                              onValueChange={(v) => setDraft((p) => ({ ...p, referred_by_id: v }))}
                              placeholder="Form Publik / Referrer"
                              className={selCls}
                              options={[
                                { value: "", label: "Form Publik Client" },
                                ...teamMembers.map((u) => ({ value: u.user_id, label: u.name })),
                              ]}
                            />
                          </div>
                          <div className="min-w-0">
                            <label className="mb-1 block text-xs font-semibold text-sub">
                              PIC Follow-Up
                            </label>
                            <AppSelect
                              value={draft.pic_user_id}
                              onValueChange={(v) => setDraft((p) => ({ ...p, pic_user_id: v }))}
                              placeholder="-- Belum ditentukan --"
                              className={selCls}
                              options={[
                                { value: "", label: "-- Belum ditentukan --" },
                                ...teamMembers.map((u) => ({ value: u.user_id, label: u.name })),
                              ]}
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <label className="mb-1.5 block text-xs font-semibold text-sub">
                              Fasilitas &amp; Setup Dibutuhkan
                            </label>
                            <div className="flex flex-wrap gap-1.5">
                              {FACILITY_OPTIONS.map((item) => {
                                const active = (draft.facilities || []).includes(item);
                                return (
                                  <button
                                    key={item}
                                    type="button"
                                    onClick={() => toggleDraftFacility(item)}
                                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                                      active
                                        ? "border-brand bg-brand/10 text-brand"
                                        : "border-border bg-surface text-sub hover:text-ink"
                                    }`}
                                  >
                                    {item}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="sm:col-span-2">
                            <label className="mb-1 block text-xs font-semibold text-sub">
                              Kebutuhan & Deskripsi Acara
                            </label>
                            <textarea
                              rows={3}
                              value={draft.event_description}
                              onChange={(e) => setDraft((p) => ({ ...p, event_description: e.target.value }))}
                              className={`${areaCls} min-h-[80px] resize-y leading-relaxed`}
                            />
                          </div>
                        </div>

                        {(booking.hear_about || booking.use_tixfly) && (
                          <div className="grid grid-cols-1 gap-2 border-t border-border pt-3 text-xs sm:grid-cols-2">
                            <div>
                              <p className="text-[11px] text-sub">Sumber Info</p>
                              <p className="font-semibold text-ink">{booking.hear_about || "-"}</p>
                            </div>
                            <div>
                              <p className="text-[11px] text-sub">TixFly.id Ticketing</p>
                              <p className="font-semibold text-ink">{booking.use_tixfly || "-"}</p>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Section 2: Proses Pipeline Booking */}
                      <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-extrabold tracking-wider text-sub uppercase">
                            <CheckCircle2 className="h-3.5 w-3.5 text-brand" />
                            2. Proses Pipeline Booking
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-bold text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300">
                            Otomatis dari DP, Lampiran &amp; Invoice
                          </span>
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div className="min-w-0">
                            <label className="mb-1 block text-xs font-semibold text-sub">
                              Tahap Saat Ini <span className="font-normal text-sub">(bisa ubah manual)</span>
                            </label>
                            <AppSelect
                              value={draft.stage}
                              onValueChange={(v) => setDraft((p) => ({ ...p, stage: v }))}
                              className={selCls}
                              options={BOOKING_STAGES.map((s) => ({
                                value: s.key,
                                label: `${s.order}. ${s.label}`,
                                color: s.color,
                              }))}
                            />
                          </div>
                          <div className="min-w-0 rounded-xl border border-border bg-surface px-3 py-2 text-[11px] text-sub flex items-center">
                            {LOCKING_STAGE_SET.has(draft.stage) ? (
                              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                Tahap ini mengunci slot ruangan di kalender & form publik agar tidak terbooking orang lain.
                              </span>
                            ) : (
                              <span>
                                Slot kalender belum terkunci. Upload bukti DP atau verifikasi DP/Invoice agar tahap otomatis naik & mengunci ruangan.
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Live Auto-Stage Milestone Tracker */}
                        {(() => {
                          const hasFollowUp =
                            Boolean((booking.notes || "").trim()) ||
                            (booking.activities || []).some((a) => a && (a.type === "note" || a.type === "invoice")) ||
                            relatedInvoices.some((inv) => !inv.auto_generated);
                          const hasProof = Boolean(
                            booking.dp_receipt_url ||
                              booking.settlement_receipt_url ||
                              (booking.attachments || []).length > 0
                          );
                          const hasDp = Boolean(
                            booking.dp_verified ||
                              relatedInvoices.some((inv) => inv.status === "dp_paid" || inv.status === "paid")
                          );
                          const hasPaid = Boolean(
                            booking.settlement_verified ||
                              relatedInvoices.some((inv) => inv.status === "paid")
                          );
                          const milestones = [
                            { label: "Follow-Up", done: hasFollowUp },
                            { label: "Lampiran DP", done: hasProof },
                            { label: "DP Verified", done: hasDp },
                            { label: "Lunas / Invoice", done: hasPaid },
                          ];
                          return (
                            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 pt-0.5">
                              {milestones.map((m) => (
                                <div
                                  key={m.label}
                                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                                    m.done
                                      ? "border-emerald-200 bg-emerald-50/80 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300"
                                      : "border-border bg-surface text-sub"
                                  }`}
                                >
                                  <span
                                    className={`h-2 w-2 shrink-0 rounded-full ${
                                      m.done ? "bg-emerald-500" : "bg-border"
                                    }`}
                                  />
                                  <span className="truncate">{m.label}</span>
                                </div>
                              ))}
                            </div>
                          );
                        })()}
                      </div>

                      {/* Section 3: Catatan Follow-Up & Riwayat */}
                      <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-3">
                        <div className="flex items-center gap-2 text-xs font-extrabold tracking-wider text-sub uppercase">
                          <History className="h-3.5 w-3.5 text-brand" />
                          3. Catatan Follow-Up & Riwayat
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={noteText}
                            onChange={(e) => setNoteText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleAddNote(e);
                              }
                            }}
                            placeholder="Tulis update follow-up (mis. Sudah kirim penawaran ke client)..."
                            className={`flex-1 ${inpCls}`}
                          />
                          <button
                            type="button"
                            disabled={addingNote || !noteText.trim()}
                            onClick={handleAddNote}
                            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-bold text-white hover:opacity-95 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                          >
                            <Send size={13} />
                            <span>Catat</span>
                          </button>
                        </div>

                        <div className="max-h-52 space-y-2 overflow-y-auto pr-1 pt-1">
                          {(booking.activities || []).length === 0 ? (
                            <p className="text-xs text-sub">Belum ada catatan aktivitas.</p>
                          ) : (
                            (booking.activities || []).map((act) => (
                              <div
                                key={act.id}
                                className="rounded-xl border border-border bg-surface px-3 py-2 text-xs"
                              >
                                <p className="font-medium text-ink">{act.text}</p>
                                <p className="mt-0.5 text-[10.5px] text-sub tabular-nums">
                                  {act.actor_name || "Sistem"} ·{" "}
                                  {act.created_at
                                    ? new Date(act.created_at).toLocaleString("id-ID", {
                                        day: "numeric",
                                        month: "short",
                                        hour: "2-digit",
                                        minute: "2-digit",
                                      })
                                    : ""}
                                </p>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SUB-TAB 2: JADWAL & RUANGAN */}
                  {activeSubTab === "jadwal" && (
                    <div className="space-y-4">
                      <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-4">
                        <div className="flex items-center gap-2 text-xs font-extrabold tracking-wider text-sub uppercase">
                          <CalendarDays className="h-3.5 w-3.5 text-brand" />
                          1. Pilihan Ruangan & Jadwal Acara
                        </div>

                        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                          <div className="min-w-0">
                            <label className="mb-1 block text-xs font-semibold text-sub">Ruangan</label>
                            <AppSelect
                              value={draft.room_id}
                              onValueChange={(v) => setDraft((p) => ({ ...p, room_id: v }))}
                              className={selCls}
                              options={activeRooms.map((r) => ({
                                value: r.id,
                                label: `${r.name} (${r.capacity_label || `up to ${r.max_pax} pax`})`,
                                color: r.color,
                              }))}
                            />
                          </div>
                          <div className="min-w-0">
                            <label className="mb-1 block text-xs font-semibold text-sub">Tanggal Acara</label>
                            <DatePicker
                              value={draft.event_date}
                              onChange={(v) => setDraft((p) => ({ ...p, event_date: v }))}
                              className={dateCls}
                            />
                          </div>
                          <div className="min-w-0">
                            <label className="mb-1 block text-xs font-semibold text-sub">Jam Mulai (WIB)</label>
                            <TimePicker
                              value={draft.start_time}
                              onChange={(v) => setDraft((p) => ({ ...p, start_time: v }))}
                              className={dateCls}
                            />
                          </div>
                          <div className="min-w-0">
                            <label className="mb-1 block text-xs font-semibold text-sub">Jam Selesai (WIB)</label>
                            <TimePicker
                              value={draft.end_time}
                              onChange={(v) => setDraft((p) => ({ ...p, end_time: v }))}
                              className={dateCls}
                            />
                          </div>
                        </div>

                        {conflictCheck && (
                          <div className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900 dark:border-rose-800/70 dark:bg-rose-950/55 dark:text-rose-100">
                            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-rose-600" />
                            <div>
                              <p className="font-bold">Bentrok dengan jadwal lain!</p>
                              <p>
                                Ruangan sedang dipakai oleh <strong>{conflictCheck.full_name}</strong> (
                                {conflictCheck.booking_code}) pukul{" "}
                                <span className="font-mono font-bold tabular-nums">
                                  {conflictCheck.start_time}–
                                  {computeEndTime(
                                    conflictCheck.start_time,
                                    conflictCheck.duration_label,
                                    conflictCheck.end_time
                                  )}
                                </span>
                                .
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* SUB-TAB 3: DP & PELUNASAN */}
                  {activeSubTab === "pembayaran" && (
                    <div className="space-y-4">
                      <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-4">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-extrabold tracking-wider text-sub uppercase">
                            <CheckCircle2 className="h-3.5 w-3.5 text-brand" />
                            1. Nilai Booking & Verifikasi Pembayaran
                          </div>
                          <span className="text-xs font-semibold text-sub tabular-nums">
                            Sisa Tagihan: <strong className="text-ink">{formatRupiah(remainingBalance)}</strong>
                          </span>
                        </div>

                        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-sub">
                              Total Nilai Booking (Rp)
                            </label>
                            <IdrCurrencyInput
                              value={draft.total_amount}
                              onValueChange={(val) =>
                                setDraft((p) => ({ ...p, total_amount: Number(val) || 0 }))
                              }
                              className={`${inpCls} font-bold tabular-nums`}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-sub">
                              Nominal DP / Booking Fee (Rp)
                            </label>
                            <IdrCurrencyInput
                              value={draft.dp_amount}
                              onValueChange={(val) =>
                                setDraft((p) => ({ ...p, dp_amount: Number(val) || 0 }))
                              }
                              className={`${inpCls} font-bold tabular-nums`}
                            />
                          </div>
                        </div>

                        {/* DP Row */}
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3.5">
                          <div>
                            <p className="text-xs font-bold text-ink">
                              1. Booking Fee (DP) —{" "}
                              <span
                                className={
                                  booking.dp_verified
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-amber-600 dark:text-amber-400"
                                }
                              >
                                {booking.dp_verified ? "Terverifikasi" : "Menunggu Verifikasi"}
                              </span>
                            </p>
                            {booking.dp_receipt_url ? (
                              <a
                                href={fileUrl(booking.dp_receipt_url)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-brand underline"
                              >
                                <FileText size={12} />
                                Lihat Bukti DP ({booking.dp_receipt_name || "Lampiran"})
                              </a>
                            ) : (
                              <p className="mt-0.5 text-[11px] text-sub">Belum ada bukti transfer DP.</p>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              ref={dpFileRef}
                              type="file"
                              accept="image/*,application/pdf"
                              onChange={(e) => handleUploadReceipt("dp", e)}
                              className="hidden"
                            />
                            <button
                              type="button"
                              disabled={uploadingField === "dp"}
                              onClick={() => dpFileRef.current?.click()}
                              className="inline-flex h-8 items-center gap-1 rounded-xl border border-border bg-surface2 px-3 text-[11px] font-semibold text-ink hover:bg-surface whitespace-nowrap cursor-pointer"
                            >
                              <Upload size={12} />
                              {uploadingField === "dp" ? "Mengunggah..." : "Upload Bukti"}
                            </button>
                            {!booking.dp_verified && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                  savePatch(
                                    {
                                      ...draft,
                                      dp_verified: true,
                                      stage: ["lead_in", "follow_up", "hold_slot"].includes(draft.stage)
                                        ? "dp_verified"
                                        : draft.stage,
                                    },
                                    "DP terverifikasi! Ruangan resmi terkunci di kalender."
                                  )
                                }
                                className="inline-flex h-8 items-center gap-1 rounded-xl bg-emerald-600 px-3 text-[11px] font-bold text-white hover:bg-emerald-700 whitespace-nowrap cursor-pointer"
                              >
                                <CheckCircle2 size={12} />
                                Verifikasi DP
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Pelunasan Row */}
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3.5">
                          <div>
                            <p className="text-xs font-bold text-ink">
                              2. Pelunasan —{" "}
                              <span
                                className={
                                  booking.settlement_verified
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-sub"
                                }
                              >
                                {booking.settlement_verified ? "Lunas Terverifikasi" : "Belum Lunas"}
                              </span>
                            </p>
                            {booking.settlement_receipt_url ? (
                              <a
                                href={fileUrl(booking.settlement_receipt_url)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-brand underline"
                              >
                                <FileText size={12} />
                                Lihat Bukti Pelunasan ({booking.settlement_receipt_name || "Lampiran"})
                              </a>
                            ) : (
                              <p className="mt-0.5 text-[11px] text-sub">
                                Sisa yang perlu dilunasi: {formatRupiah(remainingBalance)}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              ref={settFileRef}
                              type="file"
                              accept="image/*,application/pdf"
                              onChange={(e) => handleUploadReceipt("settlement", e)}
                              className="hidden"
                            />
                            <button
                              type="button"
                              disabled={uploadingField === "settlement"}
                              onClick={() => settFileRef.current?.click()}
                              className="inline-flex h-8 items-center gap-1 rounded-xl border border-border bg-surface2 px-3 text-[11px] font-semibold text-ink hover:bg-surface whitespace-nowrap cursor-pointer"
                            >
                              <Upload size={12} />
                              {uploadingField === "settlement" ? "Mengunggah..." : "Upload Bukti"}
                            </button>
                            {!booking.settlement_verified && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                  savePatch(
                                    {
                                      ...draft,
                                      dp_verified: true,
                                      settlement_verified: true,
                                      settlement_amount: remainingBalance,
                                      stage: "paid",
                                    },
                                    "Pelunasan dikonfirmasi! Status booking diubah menjadi Lunas."
                                  )
                                }
                                className="inline-flex h-8 items-center gap-1 rounded-xl bg-teal-600 px-3 text-[11px] font-bold text-white hover:bg-teal-700 whitespace-nowrap cursor-pointer"
                              >
                                <CheckCircle2 size={12} />
                                Konfirmasi Lunas
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Unified Lampiran / Attachments Panel (Form Publik + Admin + Invoice) */}
                      <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-extrabold tracking-wider text-sub uppercase">
                            <Paperclip className="h-3.5 w-3.5 text-brand" />
                            2. Lampiran &amp; Bukti Invoice ({(booking.attachments || []).length})
                          </div>
                          <div>
                            <input
                              ref={attFileRef}
                              type="file"
                              accept="image/*,application/pdf"
                              onChange={(e) => handleUploadReceipt("attachment", e)}
                              className="hidden"
                            />
                            <button
                              type="button"
                              disabled={uploadingField === "attachment"}
                              onClick={() => attFileRef.current?.click()}
                              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-[11px] font-bold text-ink hover:bg-surface2 whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              <Upload size={12} />
                              {uploadingField === "attachment" ? "Mengunggah..." : "+ Tambah Bukti / Lampiran"}
                            </button>
                          </div>
                        </div>

                        {(!booking.attachments || booking.attachments.length === 0) ? (
                          <p className="rounded-xl border border-dashed border-border bg-surface px-3.5 py-4 text-center text-xs text-sub">
                            Belum ada file lampiran. Bukti transfer dari form publik, upload DP/pelunasan, atau bukti dari Invoice Studio akan otomatis tersimpan di sini.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {booking.attachments.map((att) => {
                              const kindLabel =
                                att.kind === "dp_receipt"
                                  ? "Bukti DP"
                                  : att.kind === "settlement_receipt"
                                    ? "Pelunasan"
                                    : att.kind === "invoice_proof"
                                      ? "Bukti Invoice"
                                      : "Lampiran";
                              return (
                                <div
                                  key={att.id}
                                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs"
                                >
                                  <a
                                    href={fileUrl(att.url)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex min-w-0 flex-1 items-center gap-2.5 hover:text-brand"
                                  >
                                    <FileText size={15} className="shrink-0 text-brand" />
                                    <div className="min-w-0">
                                      <p className="truncate font-bold text-ink">{att.name || "Lampiran"}</p>
                                      <p className="text-[10.5px] text-sub">
                                        {kindLabel}
                                        {att.uploaded_by ? ` · oleh ${att.uploaded_by}` : ""}
                                      </p>
                                    </div>
                                  </a>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <a
                                      href={fileUrl(att.url)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-surface2 px-2 text-[11px] font-semibold text-ink hover:bg-surface"
                                    >
                                      <ExternalLink size={11} />
                                      Buka
                                    </a>
                                    <button
                                      type="button"
                                      disabled={saving}
                                      onClick={() => handleRemoveAttachment(att.id)}
                                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface2 text-sub hover:border-rose-300 hover:text-rose-600 cursor-pointer"
                                      title="Hapus lampiran"
                                    >
                                      <X size={13} />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* SUB-TAB 4: INVOICE STUDIO */}
                  {activeSubTab === "invoice_studio" && (
                    <div className="space-y-4">
                      <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-extrabold tracking-wider text-sub uppercase">
                            <RupiahReceiptIcon className="h-3.5 w-3.5 text-brand" />
                            1. Dokumen Invoice Studio & Export PDF ({relatedInvoices.length})
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onCreateInvoice?.(booking, "dp")}
                              className="inline-flex h-8 items-center gap-1 rounded-xl border border-border bg-surface px-3 text-[11px] font-bold text-ink hover:bg-surface2 whitespace-nowrap cursor-pointer"
                            >
                              + Invoice DP
                            </button>
                            <button
                              type="button"
                              onClick={() => onCreateInvoice?.(booking, "settlement")}
                              className="inline-flex h-8 items-center gap-1 rounded-xl border border-border bg-surface px-3 text-[11px] font-bold text-ink hover:bg-surface2 whitespace-nowrap cursor-pointer"
                            >
                              + Invoice Pelunasan
                            </button>
                            <button
                              type="button"
                              onClick={() => onCreateInvoice?.(booking, "full")}
                              className="inline-flex h-8 items-center gap-1 rounded-xl bg-brand px-3 text-[11px] font-bold text-white hover:opacity-95 whitespace-nowrap cursor-pointer"
                            >
                              + Invoice Penuh
                            </button>
                          </div>
                        </div>

                        {relatedInvoices.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-border bg-surface px-4 py-6 text-center text-xs text-sub">
                            Belum ada invoice diterbitkan untuk booking ini. Pilih salah satu tombol di atas untuk membuka <strong>Invoice Studio</strong> (kustomisasi logo, warna, rincian item, & Export PDF).
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {relatedInvoices.map((inv) => (
                              <div
                                key={inv.id}
                                onClick={() => onOpenInvoice?.(inv)}
                                className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-left transition hover:border-brand/50 hover:bg-surface2/60 cursor-pointer"
                              >
                                <div className="min-w-0">
                                  <p className="font-mono text-xs font-bold text-ink">{inv.invoice_number}</p>
                                  <p className="text-[11px] text-sub">
                                    {inv.invoice_type === "dp"
                                      ? "Invoice DP (Booking Fee)"
                                      : inv.invoice_type === "settlement"
                                        ? "Invoice Pelunasan"
                                        : "Invoice Penuh"}{" "}
                                    · {String(inv.status || "unpaid").toUpperCase()}
                                  </p>
                                </div>
                                <div className="flex items-center gap-2.5 shrink-0">
                                  <div className="text-right">
                                    <span className="font-mono text-xs font-bold text-ink tabular-nums">
                                      {formatRupiah(inv.amount_due)}
                                    </span>
                                    <p className="text-[10px] font-semibold text-brand">Buka Studio →</p>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={exportingInvId === inv.id}
                                    onClick={(e) => handleQuickExportPdf(inv, e)}
                                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface2 px-2.5 text-[11px] font-bold text-ink hover:border-brand/50 hover:text-brand cursor-pointer"
                                    title="Download PDF Invoice"
                                  >
                                    <Download size={12} />
                                    <span>{exportingInvId === inv.id ? "..." : "PDF"}</span>
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Flush Bottom Action Bar Matching SalesDealDrawer.jsx */}
                <div className="shrink-0 flex items-center justify-between gap-2 sm:gap-3 border-t border-border bg-surface px-4 py-3 sm:px-5 sm:py-3.5">
                  <button
                    type="button"
                    disabled={deleting || saving}
                    onClick={() => setConfirmDeleteOpen(true)}
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-rose-200 bg-rose-50 px-2.5 sm:px-3 text-xs font-bold text-rose-700 transition hover:bg-rose-100 dark:border-rose-800/70 dark:bg-rose-950/55 dark:text-rose-300 dark:hover:bg-rose-900/60 disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5 shrink-0" />
                    <span>Hapus</span>
                  </button>

                  <div className="flex items-center gap-2 sm:gap-2.5">
                    <button
                      type="button"
                      onClick={onClose}
                      className="inline-flex h-9 items-center justify-center rounded-xl border border-border bg-surface px-3 sm:px-4 text-xs font-bold text-sub transition hover:bg-surface2 hover:text-ink cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={saving || Boolean(conflictCheck)}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-brand px-3.5 sm:px-4 text-xs font-bold text-white shadow-xs transition hover:bg-brand/90 disabled:opacity-50 cursor-pointer"
                    >
                      <Save className="h-3.5 w-3.5 shrink-0" />
                      <span>{saving ? "Menyimpan..." : "Simpan"}</span>
                    </button>
                  </div>
                </div>
              </form>
            </>
          )}
        </SheetContent>
      </Sheet>

      <Dialog
        open={confirmDeleteOpen}
        onOpenChange={(nextOpen) => !nextOpen && !deleting && setConfirmDeleteOpen(false)}
      >
        <DialogContent className="flex max-w-md flex-col gap-0 overflow-hidden rounded-2xl border border-border bg-[var(--c-surface)] p-0 sm:p-0 shadow-2xl">
          <DialogHeader className="border-b border-border bg-rose-50 dark:bg-rose-950/40 px-5 py-4 text-left">
            <div className="flex items-center gap-2 pr-6">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 bg-rose-100 text-rose-700 dark:border-rose-800/70 dark:bg-rose-900/60 dark:text-rose-300">
                <Trash2 className="h-4 w-4" />
              </span>
              <DialogTitle className="text-sm font-extrabold text-ink">
                Hapus Booking Ini?
              </DialogTitle>
            </div>
            <DialogDescription className="pt-1 text-xs text-sub">
              Booking <strong>{booking?.full_name}</strong> ({booking?.booking_code}) akan dihapus dan slot kalender akan dilepas kembali.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center justify-end gap-2 bg-surface px-5 py-3.5">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setConfirmDeleteOpen(false)}
              className="inline-flex h-9 items-center justify-center rounded-xl border border-border bg-surface px-4 text-xs font-bold text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleDelete}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{deleting ? "Menghapus..." : "Ya, Hapus"}</span>
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
