import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Briefcase,
  Building2,
  CalendarDays,
  FileText,
  Lock,
  Paperclip,
  Save,
  Store,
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
import { AppSelect } from "../../components/ui/select";
import { DatePicker, TimePicker } from "../../components/ui/date-picker";
import { IdrCurrencyInput } from "../../components/ui/idr-currency-input";
import {
  BOOKING_STAGES,
  BOOKING_TYPE_OPTIONS,
  EVENT_ACCESS_OPTIONS,
  EXPECTED_PAX_OPTIONS,
  FACILITY_OPTIONS,
  LOCKING_STAGE_SET,
  STAGE_MAP,
  checkTimeOverlap,
  computeEndTime,
  formatRupiah,
  toIsoDateStr,
} from "./bookingAssets";

const inpCls =
  "h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink outline-none transition focus:border-brand";
const selCls =
  "h-9 w-full rounded-full border border-border bg-surface px-3.5 text-xs font-medium text-ink outline-none transition focus:border-brand";
const dateCls =
  "h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink";
const areaCls =
  "w-full rounded-xl border border-border bg-surface p-2.5 text-xs font-medium text-ink outline-none transition focus:border-brand";

export default function BookingCreateModal({
  open,
  onClose,
  outlets = [],
  bookings = [],
  teamMembers = [],
  currentUserId = "",
  initialPreset = null,
  onCreated,
}) {
  const defaultOutlet =
    outlets.find((o) => o.id === initialPreset?.outlet_id) || outlets[0] || null;

  const [form, setForm] = useState({
    outlet_id: "",
    room_id: "",
    full_name: "",
    phone: "",
    email: "",
    booking_type: "Individual",
    organization_name: "",
    client_address: "",
    event_description: "",
    expected_pax: "10–20 people",
    event_access: "Not decided yet",
    event_date: toIsoDateStr(new Date()),
    start_time: "10:00",
    end_time: "12:00",
    duration_label: "1–2 hours",
    facilities: ["Tables and chairs"],
    stage: "lead_in",
    pic_user_id: "",
    referred_by_id: "",
    total_amount: 0,
    dp_amount: 0,
    attachments: [],
    notes: "",
    source: "internal_referral",
  });
  const [saving, setSaving] = useState(false);
  const [uploadingAtt, setUploadingAtt] = useState(false);
  const attInputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const out = outlets.find((o) => o.id === initialPreset?.outlet_id) || outlets[0];
    const room =
      (out?.rooms || []).find((r) => r.id === initialPreset?.room_id) || out?.rooms?.[0];
    const startT = initialPreset?.start_time || "10:00";
    const endT = computeEndTime(startT, "1–2 hours");
    const fromCalendar = Boolean(initialPreset?.fromCalendar);

    setForm({
      outlet_id: out?.id || "",
      room_id: room?.id || "",
      full_name: "",
      phone: "",
      email: "",
      booking_type: "Individual",
      organization_name: "",
      client_address: "",
      event_description: "",
      expected_pax: "10–20 people",
      event_access: "Not decided yet",
      event_date: initialPreset?.event_date || toIsoDateStr(new Date()),
      start_time: startT,
      end_time: endT,
      duration_label: "1–2 hours",
      facilities: ["Tables and chairs"],
      stage: fromCalendar ? "hold_slot" : "lead_in",
      pic_user_id: out?.default_pic_id || currentUserId || "",
      referred_by_id: currentUserId || "",
      total_amount: Number(room?.base_price || room?.min_spend || 0),
      dp_amount: Number(room?.dp_default || 0),
      attachments: [],
      notes: "",
      source: fromCalendar ? "calendar_direct" : "internal_referral",
    });
  }, [open, initialPreset, outlets, currentUserId]);

  const activeOutlet = useMemo(
    () => outlets.find((o) => o.id === form.outlet_id) || defaultOutlet,
    [outlets, form.outlet_id, defaultOutlet]
  );

  const activeRooms = useMemo(
    () => (activeOutlet?.rooms || []).filter((r) => r && r.active !== false),
    [activeOutlet]
  );

  const selectedRoomObj = useMemo(
    () => activeRooms.find((r) => r.id === form.room_id) || activeRooms[0] || null,
    [activeRooms, form.room_id]
  );

  const liveConflict = useMemo(() => {
    if (!LOCKING_STAGE_SET.has(form.stage)) return null;
    if (!form.outlet_id || !form.room_id || !form.event_date || !form.start_time || !form.end_time) {
      return null;
    }
    return (
      bookings.find((b) => {
        if (!b || b.deleted) return false;
        if (!LOCKING_STAGE_SET.has(b.stage)) return false;
        if (b.outlet_id !== form.outlet_id || b.room_id !== form.room_id || b.event_date !== form.event_date) {
          return false;
        }
        const bEnd = computeEndTime(b.start_time, b.duration_label, b.end_time);
        return checkTimeOverlap(form.start_time, form.end_time, b.start_time, bEnd);
      }) || null
    );
  }, [bookings, form.stage, form.outlet_id, form.room_id, form.event_date, form.start_time, form.end_time]);

  const handleOutletChange = (outletId) => {
    const nextOut = outlets.find((o) => o.id === outletId);
    const firstRoom = nextOut?.rooms?.[0];
    setForm((p) => ({
      ...p,
      outlet_id: outletId,
      room_id: firstRoom?.id || "",
      pic_user_id: nextOut?.default_pic_id || p.pic_user_id,
      total_amount: Number(firstRoom?.base_price || firstRoom?.min_spend || 0),
      dp_amount: Number(firstRoom?.dp_default || 0),
    }));
  };

  const handleRoomChange = (roomId) => {
    const r = activeRooms.find((x) => x.id === roomId);
    setForm((p) => ({
      ...p,
      room_id: roomId,
      total_amount: r ? Number(r.base_price || r.min_spend || 0) : p.total_amount,
      dp_amount: r ? Number(r.dp_default || 0) : p.dp_amount,
    }));
  };

  const toggleFacility = (item) => {
    setForm((prev) => {
      const exists = prev.facilities.includes(item);
      if (item === "No additional setup needed") {
        return { ...prev, facilities: exists ? [] : [item] };
      }
      const filtered = prev.facilities.filter((f) => f !== "No additional setup needed");
      return {
        ...prev,
        facilities: exists ? filtered.filter((f) => f !== item) : [...filtered, item],
      };
    });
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
            id: `att_crt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            kind: "invoice_proof",
            name: res.name || file.name,
            url: res.url,
          });
        }
      }
      if (uploaded.length > 0) {
        setForm((p) => ({ ...p, attachments: [...(p.attachments || []), ...uploaded] }));
        toast.success(`${uploaded.length} lampiran bukti diunggah.`);
      }
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengunggah lampiran."));
    } finally {
      setUploadingAtt(false);
      if (attInputRef.current) attInputRef.current.value = "";
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.full_name.trim()) {
      toast.error("Nama client / pemesan wajib diisi.");
      return;
    }
    if (liveConflict) {
      toast.error("Jadwal bentrok dengan booking lain yang sudah terkunci.");
      return;
    }
    setSaving(true);
    try {
      const dpAtt = (form.attachments || []).find((a) => a.kind === "dp_receipt" || a.kind === "invoice_proof");
      const { data } = await api.post("/bookings", {
        ...form,
        dp_receipt_url: dpAtt?.url || "",
        dp_receipt_name: dpAtt?.name || "",
      });
      toast.success(
        data.invoice?.invoice_number
          ? `Booking disimpan & Invoice ${data.invoice.invoice_number} otomatis dibuat.`
          : form.source === "calendar_direct"
            ? "Jadwal berhasil ditambahkan ke kalender."
            : "Lead booking berhasil dibuat dan notifikasi dikirim ke PIC."
      );
      onCreated?.(data.booking, data.invoice);
      onClose?.();
    } catch (err) {
      toast.error(errMsg(err, "Gagal menyimpan booking."));
    } finally {
      setSaving(false);
    }
  };

  const outletOptions = outlets.map((o) => ({ value: o.id, label: o.name }));
  const roomOptions = activeRooms.map((r) => ({
    value: r.id,
    label: `${r.name} (${r.capacity_label || `up to ${r.max_pax} pax`})`,
    color: r.color || "#6366F1",
  }));
  const stageOptions = BOOKING_STAGES.filter((s) => s.key !== "cancelled").map((s) => ({
    value: s.key,
    label: `${s.order}. ${s.shortLabel}${s.locksSlot ? " (Kunci)" : ""}`,
    color: s.columnColor || s.color,
  }));
  const referrerOptions = [
    { value: "", label: "-- Pilih Pengirim Lead --" },
    ...teamMembers.map((u) => ({ value: u.user_id, label: u.name })),
  ];
  const picOptions = [
    { value: "", label: "-- Pilih PIC Follow-up --" },
    ...teamMembers.map((u) => ({ value: u.user_id, label: u.name })),
  ];

  const stageMeta = STAGE_MAP[form.stage] || BOOKING_STAGES[0];
  const isSlotLocked = LOCKING_STAGE_SET.has(form.stage);

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose?.()}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 overflow-hidden bg-surface p-0 sm:max-w-[770px]"
      >
        <SheetHeader className="shrink-0 space-y-3 border-b border-border bg-surface px-4 py-4 pr-12 text-left sm:px-6 sm:py-5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${stageMeta.badgeClass}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${stageMeta.dotClass}`} />
              {stageMeta.shortLabel}
            </span>
            {isSlotLocked && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300">
                <Lock className="h-3 w-3 shrink-0" />
                Kunci Slot Ruangan
              </span>
            )}
            {liveConflict && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/55 dark:text-rose-300">
                <AlertTriangle className="h-3 w-3 shrink-0" />
                Bentrok Jadwal
              </span>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <SheetTitle className="truncate text-[18px] font-extrabold leading-snug tracking-tight text-ink">
              {form.full_name.trim()
                ? form.full_name.trim()
                : initialPreset?.fromCalendar
                ? "Buat Jadwal Langsung di Kalender"
                : "Tambah Lead / Booking F&B Baru"}
            </SheetTitle>
            <SheetDescription className="truncate text-[13px] leading-relaxed text-sub">
              {initialPreset?.fromCalendar
                ? `${activeOutlet?.name || "Outlet"} · ${selectedRoomObj?.name || "Ruangan"} · Slot kalender terisi otomatis`
                : `${activeOutlet?.name || "Outlet"} · ${selectedRoomObj?.name || "Ruangan"} · Estimasi ${formatRupiah(form.total_amount)}`}
            </SheetDescription>
          </div>
        </SheetHeader>

        <form onSubmit={handleSubmit} noValidate className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
            {/* Section 1: Informasi Client & Pemesan */}
            <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-3.5">
              <div className="flex items-center gap-2 text-xs font-extrabold tracking-wider text-sub uppercase">
                <Building2 className="h-3.5 w-3.5 text-brand" />
                1. Informasi Client &amp; Pemesan
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    Nama Client / Pemesan <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.full_name}
                    onChange={(e) => setForm((p) => ({ ...p, full_name: e.target.value }))}
                    placeholder="Nama lengkap client atau nama acara"
                    className={inpCls}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    No. WhatsApp Client
                  </label>
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="0812-xxxx-xxxx"
                    className={`${inpCls} tabular-nums`}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    Email Client <span className="font-normal text-sub">(Invoice Bill To)</span>
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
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
                    value={form.organization_name}
                    onChange={(e) => setForm((p) => ({ ...p, organization_name: e.target.value }))}
                    placeholder="Opsional (mis. Komunitas Lari, PT ...)"
                    className={inpCls}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    Alamat Client / Domisili <span className="font-normal text-sub">(Tampil di Invoice)</span>
                  </label>
                  <input
                    type="text"
                    value={form.client_address}
                    onChange={(e) => setForm((p) => ({ ...p, client_address: e.target.value }))}
                    placeholder="Contoh: Jl. Kemang Raya No. 12, Jakarta Selatan"
                    className={inpCls}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    Tipe Pemesan
                  </label>
                  <AppSelect
                    value={form.booking_type}
                    onValueChange={(v) => setForm((p) => ({ ...p, booking_type: v }))}
                    options={BOOKING_TYPE_OPTIONS}
                    className={selCls}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    Estimasi Peserta
                  </label>
                  <AppSelect
                    value={form.expected_pax}
                    onValueChange={(v) => setForm((p) => ({ ...p, expected_pax: v }))}
                    options={EXPECTED_PAX_OPTIONS}
                    className={selCls}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    Akses Acara
                  </label>
                  <AppSelect
                    value={form.event_access}
                    onValueChange={(v) => setForm((p) => ({ ...p, event_access: v }))}
                    options={EVENT_ACCESS_OPTIONS}
                    className={selCls}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-semibold text-sub">
                    Fasilitas &amp; Setup Dibutuhkan
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {FACILITY_OPTIONS.map((item) => {
                      const active = form.facilities.includes(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => toggleFacility(item)}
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
                    Kebutuhan &amp; Deskripsi Acara
                  </label>
                  <textarea
                    rows={3}
                    value={form.event_description}
                    onChange={(e) => setForm((p) => ({ ...p, event_description: e.target.value }))}
                    placeholder="Contoh: Gathering 25 orang, butuh projector, wireless mic, dan paket coffee break..."
                    className={`${areaCls} min-h-[76px] resize-y leading-relaxed`}
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Outlet F&B, Ruangan & Jadwal Acara */}
            <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-3.5">
              <div className="flex items-center gap-2 text-xs font-extrabold tracking-wider text-sub uppercase">
                <CalendarDays className="h-3.5 w-3.5 text-brand" />
                2. Outlet F&amp;B, Ruangan &amp; Jadwal Acara
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    <span className="inline-flex items-center gap-1">
                      <Store className="h-3 w-3 text-sub" />
                      Outlet F&amp;B
                    </span>
                  </label>
                  <AppSelect
                    value={form.outlet_id}
                    onValueChange={handleOutletChange}
                    options={outletOptions}
                    placeholder="Pilih outlet"
                    className={selCls}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    Ruangan / Area
                  </label>
                  <AppSelect
                    value={form.room_id}
                    onValueChange={handleRoomChange}
                    options={roomOptions}
                    placeholder="Pilih ruangan"
                    className={selCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="min-w-0">
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    Tanggal Acara
                  </label>
                  <DatePicker
                    value={form.event_date}
                    onChange={(val) => setForm((p) => ({ ...p, event_date: val }))}
                    clearable={false}
                    className={dateCls}
                  />
                </div>
                <div className="min-w-0">
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    Jam Mulai
                  </label>
                  <TimePicker
                    value={form.start_time}
                    onChange={(st) =>
                      setForm((p) => ({
                        ...p,
                        start_time: st,
                        end_time: computeEndTime(st, p.duration_label),
                      }))
                    }
                    className={dateCls}
                  />
                </div>
                <div className="min-w-0">
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    Jam Selesai
                  </label>
                  <TimePicker
                    value={form.end_time}
                    onChange={(et) => setForm((p) => ({ ...p, end_time: et }))}
                    className={dateCls}
                  />
                </div>
                <div className="min-w-0">
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    Status Awal
                  </label>
                  <AppSelect
                    value={form.stage}
                    onValueChange={(v) => setForm((p) => ({ ...p, stage: v }))}
                    options={stageOptions}
                    className={selCls}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-border bg-surface px-3 py-2 text-[11px] text-sub">
                {isSlotLocked ? (
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    Status ini langsung mengunci slot ruangan di kalender internal &amp; form publik agar tidak terbooking pihak lain.
                  </span>
                ) : (
                  <span>
                    Slot kalender belum dikunci (masih tahap Lead/Follow Up). Pilih{" "}
                    <strong className="text-ink">Hold Slot</strong> atau{" "}
                    <strong className="text-ink">DP Terverifikasi</strong> untuk mengunci jadwal ruangan.
                  </span>
                )}
              </div>

              {liveConflict && (
                <div className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-100">
                  <AlertTriangle size={15} className="mt-0.5 shrink-0 text-rose-600" />
                  <div>
                    <p className="font-bold">Jadwal Ruangan Bentrok!</p>
                    <p>
                      Ruangan ini sudah terkunci oleh <strong>{liveConflict.full_name}</strong> ({liveConflict.booking_code}) pukul{" "}
                      <span className="font-mono font-bold tabular-nums">
                        {liveConflict.start_time}–{computeEndTime(liveConflict.start_time, liveConflict.duration_label, liveConflict.end_time)}
                      </span>
                      . Ubah jam/ruangan atau pilih status Lead / Follow Up terlebih dahulu.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Section 3: Handoff Tim & Nilai Booking */}
            <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-3.5">
              <div className="flex items-center gap-2 text-xs font-extrabold tracking-wider text-sub uppercase">
                <Briefcase className="h-3.5 w-3.5 text-brand" />
                3. Handoff Tim &amp; Estimasi Nilai Booking
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    Lead Dari (Referrer, mis. Kak Lia)
                  </label>
                  <AppSelect
                    value={form.referred_by_id || ""}
                    onValueChange={(v) => setForm((p) => ({ ...p, referred_by_id: v }))}
                    options={referrerOptions}
                    className={selCls}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    PIC Follow-Up (mis. Shellvy)
                  </label>
                  <AppSelect
                    value={form.pic_user_id || ""}
                    onValueChange={(v) => setForm((p) => ({ ...p, pic_user_id: v }))}
                    options={picOptions}
                    className={selCls}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    Estimasi Total Tagihan (Rp)
                  </label>
                  <IdrCurrencyInput
                    value={form.total_amount}
                    onValueChange={(digits) =>
                      setForm((p) => ({ ...p, total_amount: Number(digits || 0) }))
                    }
                    className={`${inpCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    Booking Fee / DP (Rp)
                  </label>
                  <IdrCurrencyInput
                    value={form.dp_amount}
                    onValueChange={(digits) =>
                      setForm((p) => ({ ...p, dp_amount: Number(digits || 0) }))
                    }
                    className={`${inpCls} tabular-nums`}
                  />
                </div>
              </div>
            </div>

            {/* Section 4: Lampiran / Bukti Pembayaran & Invoice */}
            <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold tracking-wider text-sub uppercase">
                  <Paperclip className="h-3.5 w-3.5 text-brand" />
                  4. Lampiran (Bukti Transfer / Invoice)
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
                  className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-[11px] font-bold text-ink hover:bg-surface2 whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <Upload size={12} />
                  {uploadingAtt ? "Mengunggah..." : "Upload Lampiran"}
                </button>
              </div>

              {form.attachments.length === 0 ? (
                <p className="text-[11px] text-sub">
                  Opsional: unggah bukti DP, screenshot transfer, atau bukti invoice. Invoice otomatis dibuat saat booking disimpan.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {form.attachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-xs"
                    >
                      <a
                        href={fileUrl(att.url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-w-0 items-center gap-2 font-semibold text-ink hover:text-brand"
                      >
                        <FileText size={13} className="shrink-0 text-brand" />
                        <span className="truncate">{att.name}</span>
                      </a>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            attachments: p.attachments.filter((x) => x.id !== att.id),
                          }))
                        }
                        className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-rose-600 cursor-pointer"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-border bg-surface px-4 py-3.5 sm:px-6">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center justify-center rounded-xl border border-border bg-surface2 px-4 text-xs font-bold text-ink hover:bg-surface whitespace-nowrap cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || Boolean(liveConflict)}
              className="btn-accent inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-5 text-xs font-bold disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Save className="h-3.5 w-3.5 shrink-0" />
              <span>
                {saving
                  ? "Menyimpan..."
                  : initialPreset?.fromCalendar
                  ? "Simpan ke Kalender"
                  : "Simpan Booking"}
              </span>
            </button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
