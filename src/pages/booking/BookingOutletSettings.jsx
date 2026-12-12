import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Plus,
  Save,
  Store,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, uploadFile } from "../../lib/api";
import { AppSelect } from "../../components/ui/select";
import { IdrCurrencyInput } from "../../components/ui/idr-currency-input";
import { buildPublicBookingPath, buildPublicBookingUrl, resolveBookingMediaUrl } from "./bookingAssets";

export default function BookingOutletSettings({
  outlet,
  teamMembers = [],
  roomSlug = "",
  onOutletSaved,
  onOutletCreated,
}) {
  const location = useLocation();
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [uploadingKey, setUploadingKey] = useState("");
  const [newOutletOpen, setNewOutletOpen] = useState(false);
  const [newOutletName, setNewOutletName] = useState("");
  const [creatingOutlet, setCreatingOutlet] = useState(false);

  useEffect(() => {
    if (!outlet || typeof outlet !== "object") return;
    const cloned = JSON.parse(JSON.stringify(outlet));
    cloned.terms = Array.isArray(cloned.terms)
      ? cloned.terms.map((t) => (typeof t === "string" ? t : String(t ?? "")))
      : typeof cloned.terms === "string" && cloned.terms.trim()
        ? cloned.terms.split("\n").map((s) => s.trim()).filter(Boolean)
        : [];
    cloned.rooms = Array.isArray(cloned.rooms) ? cloned.rooms.filter(Boolean) : [];
    setDraft(cloned);
  }, [outlet]);

  if (!draft) return null;

  const liveTarget = outlet && typeof outlet === "object" ? outlet : draft;
  const returnToPath = `${location.pathname}${location.search || ""}`;
  const publicUrl = buildPublicBookingUrl(draft, roomSlug);
  const livePublicUrl = buildPublicBookingUrl(liveTarget, roomSlug);
  const liveAppPath = buildPublicBookingPath(liveTarget, roomSlug, {
    extraQuery: { from: returnToPath },
  });
  const previewUrl = buildPublicBookingUrl(liveTarget, roomSlug, { forceCurrentOrigin: true });
  const hasUnsavedUrlChange =
    String(draft.slug || "") !== String(liveTarget.slug || "") ||
    String(draft.public_path || "") !== String(liveTarget.public_path || "");

  const handleUploadMedia = async (key, file, onUrl) => {
    if (!file) return;
    setUploadingKey(key);
    try {
      const uploaded = await uploadFile(file, { maxDim: 1600 });
      onUrl(uploaded.url);
      toast.success("Gambar berhasil diunggah. Klik Simpan Pengaturan Outlet untuk menerapkan.");
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengunggah gambar."));
    } finally {
      setUploadingKey("");
    }
  };

  const handleSaveOutlet = async () => {
    setSaving(true);
    try {
      const { data } = await api.patch(`/bookings/outlets/${draft.id}`, draft);
      onOutletSaved?.(data.outlet);
      toast.success(`Pengaturan ${data.outlet.name} & Form Publik disimpan.`);
    } catch (err) {
      toast.error(errMsg(err, "Gagal menyimpan pengaturan outlet."));
    } finally {
      setSaving(false);
    }
  };

  const handleCreateOutlet = async (e) => {
    e.preventDefault();
    if (!newOutletName.trim()) return;
    setCreatingOutlet(true);
    try {
      const { data } = await api.post("/bookings/outlets", { name: newOutletName.trim() });
      toast.success(`Outlet F&B "${data.outlet.name}" berhasil dibuat beserta link form publiknya.`);
      setNewOutletName("");
      setNewOutletOpen(false);
      onOutletCreated?.(data.outlet);
    } catch (err) {
      toast.error(errMsg(err, "Gagal menambahkan outlet."));
    } finally {
      setCreatingOutlet(false);
    }
  };

  const addRoom = () => {
    setDraft((p) => ({
      ...p,
      rooms: [
        ...(p.rooms || []),
        {
          id: `room_${Date.now()}`,
          name: "Ruangan Baru",
          capacity_label: "up to 30 people",
          max_pax: 30,
          description: "Deskripsi singkat suasana dan kegunaan ruangan.",
          image_url: "preset:beezy_regular",
          color: "#0EA5E9",
          base_price: 2000000,
          min_spend: 1500000,
          dp_default: 750000,
          active: true,
        },
      ],
    }));
  };

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-ink">
            Pengaturan Outlet, Ruangan & Form Publik · {draft.name}
          </h2>
          <p className="mt-0.5 truncate text-xs text-sub">
            URL Form Publik:{" "}
            <Link
              to={liveAppPath}
              className="font-mono font-semibold text-brand underline"
            >
              {publicUrl}
            </Link>
            {hasUnsavedUrlChange && (
              <span className="ml-2 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                (Simpan untuk menerapkan perubahan URL)
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(livePublicUrl);
              toast.success("Link form publik disalin.");
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface2 px-3 py-2 text-xs font-bold text-ink hover:bg-surface whitespace-nowrap cursor-pointer"
          >
            <Copy size={13} />
            Salin Link
          </button>
          <Link
            to={liveAppPath}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface2 px-3 py-2 text-xs font-bold text-ink hover:bg-surface whitespace-nowrap"
          >
            <ExternalLink size={13} />
            Buka Form Publik
          </Link>
          <a
            href={previewUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Buka Form Publik di tab baru"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-border bg-surface2 text-sub hover:bg-surface hover:text-ink"
          >
            <ExternalLink size={13} />
          </a>
          <button
            type="button"
            onClick={() => setNewOutletOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface2 px-3 py-2 text-xs font-bold text-ink hover:bg-surface whitespace-nowrap"
          >
            <Store size={13} />
            + Tambah Outlet F&B
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveOutlet}
            className="btn-accent inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50 whitespace-nowrap"
          >
            <Save size={14} />
            {saving ? "Menyimpan..." : "Simpan Pengaturan"}
          </button>
        </div>
      </div>

      {/* Quick Add New Outlet Form */}
      {newOutletOpen && (
        <form
          onSubmit={handleCreateOutlet}
          className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface p-4"
        >
          <input
            type="text"
            required
            value={newOutletName}
            onChange={(e) => setNewOutletName(e.target.value)}
            placeholder="Nama outlet F&B baru (mis. Beezy Kemang / Resto ASLI Group)"
            className="flex-1 min-w-[240px] rounded-xl border border-border bg-surface2 px-3.5 py-2 text-sm text-ink outline-none focus:border-brand"
          />
          <button
            type="submit"
            disabled={creatingOutlet}
            className="btn-accent rounded-xl px-4 py-2 text-xs font-bold whitespace-nowrap"
          >
            {creatingOutlet ? "Membuat..." : "Buat Outlet & Form Publik"}
          </button>
        </form>
      )}

      {/* Brand, Public Form Copy & PIC Defaults */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-border bg-surface p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-ink">Profil Brand & Form Publik</h3>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink">
              <input
                type="checkbox"
                checked={draft.public_form_enabled !== false}
                onChange={(e) => setDraft((p) => ({ ...p, public_form_enabled: e.target.checked }))}
                className="h-4 w-4 accent-brand"
              />
              Form Publik Aktif
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-sub">Nama Outlet</label>
              <input
                type="text"
                value={draft.name || ""}
                onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs font-semibold text-ink outline-none focus:border-brand"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-sub">Slug Outlet</label>
              <input
                type="text"
                value={draft.slug || ""}
                onChange={(e) => setDraft((p) => ({ ...p, slug: e.target.value }))}
                className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 font-mono text-xs text-ink outline-none focus:border-brand"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-sub">Path URL Form Publik</label>
              <input
                type="text"
                value={draft.public_path ?? "formbooking"}
                onChange={(e) => setDraft((p) => ({ ...p, public_path: e.target.value }))}
                placeholder="formbooking"
                className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 font-mono text-xs text-ink outline-none focus:border-brand"
              />
              <p className="mt-1 text-[10px] text-sub">
                Gunakan <span className="font-mono font-semibold">formbooking</span> atau{" "}
                <span className="font-mono font-semibold">formbooking/nama-outlet</span>.
              </p>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-sub">Domain Form Publik (Opsional)</label>
              <input
                type="text"
                value={draft.public_domain || ""}
                onChange={(e) => setDraft((p) => ({ ...p, public_domain: e.target.value }))}
                placeholder="Otomatis ikut domain aktif (mis. aslispace.id)"
                className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 font-mono text-xs text-ink outline-none focus:border-brand"
              />
              <p className="mt-1 text-[10px] text-sub">
                Kosongkan untuk otomatis mengikuti domain aktif aplikasi.
              </p>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-sub">Tagline Form</label>
            <input
              type="text"
              value={draft.tagline || ""}
              onChange={(e) => setDraft((p) => ({ ...p, tagline: e.target.value }))}
              className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs text-ink"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-sub">Teks Sambutan Form Publik</label>
            <textarea
              rows={3}
              value={draft.intro_copy || ""}
              onChange={(e) => setDraft((p) => ({ ...p, intro_copy: e.target.value }))}
              className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs text-ink"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-sub">Link Menu (Check Our Menu)</label>
              <input
                type="url"
                value={draft.menu_url || ""}
                onChange={(e) => setDraft((p) => ({ ...p, menu_url: e.target.value }))}
                placeholder="https://..."
                className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs text-ink"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-sub">Warna Aksen Brand</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={draft.accent_color || "#DC2626"}
                  onChange={(e) => setDraft((p) => ({ ...p, accent_color: e.target.value }))}
                  className="h-9 w-12 cursor-pointer rounded-xl border border-border bg-surface2 p-1"
                />
                <input
                  type="text"
                  value={draft.accent_color || "#DC2626"}
                  onChange={(e) => setDraft((p) => ({ ...p, accent_color: e.target.value }))}
                  className="flex-1 rounded-xl border border-border bg-surface2 px-3 py-2 font-mono text-xs text-ink"
                />
              </div>
            </div>
          </div>

          {/* Cover & Logo Upload */}
          <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 sm:grid-cols-2">
            <div>
              <p className="mb-1.5 text-[11px] font-semibold text-sub">Cover Banner Form</p>
              <div className="relative h-24 overflow-hidden rounded-xl border border-border bg-surface2">
                {draft.cover_image && (
                  <img
                    src={resolveBookingMediaUrl(draft.cover_image, roomSlug)}
                    alt="Cover"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                )}
              </div>
              <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-surface2 px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface">
                <Upload size={12} />
                {uploadingKey === "cover" ? "Mengunggah..." : "Ganti Banner"}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) =>
                    handleUploadMedia("cover", e.target.files?.[0], (url) =>
                      setDraft((p) => ({ ...p, cover_image: url }))
                    )
                  }
                />
              </label>
            </div>
            <div>
              <p className="mb-1.5 text-[11px] font-semibold text-sub">Logo Outlet (Form & Invoice)</p>
              <div className="flex h-24 items-center justify-center overflow-hidden rounded-xl border border-border bg-surface2 p-2">
                {draft.logo_url ? (
                  <img
                    src={resolveBookingMediaUrl(draft.logo_url, roomSlug)}
                    alt="Logo"
                    referrerPolicy="no-referrer"
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <span className="text-xs text-sub">Belum ada logo custom</span>
                )}
              </div>
              <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-surface2 px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface">
                <Upload size={12} />
                {uploadingKey === "logo" ? "Mengunggah..." : "Upload Logo"}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) =>
                    handleUploadMedia("logo", e.target.files?.[0], (url) =>
                      setDraft((p) => ({ ...p, logo_url: url }))
                    )
                  }
                />
              </label>
            </div>
          </div>
        </div>

        {/* PIC Default, Bank Info & Public Terms */}
        <div className="rounded-2xl border border-border bg-surface p-5 space-y-4">
          <h3 className="text-sm font-bold text-ink">PIC Default, Rekening DP & S&K Form</h3>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-sub">
                PIC Penerima Lead Form Publik (mis. Shellvy)
              </label>
              <AppSelect
                value={draft.default_pic_id || ""}
                onValueChange={(val) => setDraft((p) => ({ ...p, default_pic_id: val }))}
                options={[
                  { value: "", label: "-- Notifikasi ke Admin --" },
                  ...(Array.isArray(teamMembers) ? teamMembers : [])
                    .filter((u) => u && u.user_id)
                    .map((u) => ({ value: String(u.user_id), label: String(u.name || u.email || u.user_id) })),
                ]}
                className="h-9 w-full"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-sub">
                Nomor WhatsApp PIC (Tombol Konfirmasi Client)
              </label>
              <input
                type="tel"
                value={draft.whatsapp_pic || ""}
                onChange={(e) => setDraft((p) => ({ ...p, whatsapp_pic: e.target.value }))}
                placeholder="0812-xxxx-xxxx"
                className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs text-ink tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-sub">Alamat Outlet</label>
            <input
              type="text"
              value={draft.address || ""}
              onChange={(e) => setDraft((p) => ({ ...p, address: e.target.value }))}
              className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs text-ink"
            />
          </div>

          <div className="rounded-xl border border-border bg-surface2/50 p-3.5 space-y-2.5">
            <p className="text-xs font-bold text-ink">Rekening Booking Fee (Tampil di Form & Invoice)</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="text"
                value={draft.bank_info?.bank_name || ""}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, bank_info: { ...(p.bank_info || {}), bank_name: e.target.value } }))
                }
                placeholder="Bank (BCA)"
                className="rounded-xl border border-border bg-surface px-3 py-1.5 text-xs text-ink"
              />
              <input
                type="text"
                value={draft.bank_info?.account_number || ""}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    bank_info: { ...(p.bank_info || {}), account_number: e.target.value },
                  }))
                }
                placeholder="No. Rekening"
                className="rounded-xl border border-border bg-surface px-3 py-1.5 font-mono text-xs text-ink tabular-nums"
              />
              <input
                type="text"
                value={draft.bank_info?.account_holder || ""}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    bank_info: { ...(p.bank_info || {}), account_holder: e.target.value },
                  }))
                }
                placeholder="Atas Nama"
                className="rounded-xl border border-border bg-surface px-3 py-1.5 text-xs text-ink"
              />
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold text-ink">Checkbox Konfirmasi Wajib di Form Publik</p>
            {(Array.isArray(draft.terms) ? draft.terms : []).map((term, idx) => (
              <div key={idx} className="flex gap-2">
                <input
                  type="text"
                  value={typeof term === "string" ? term : String(term ?? "")}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDraft((p) => ({
                      ...p,
                      terms: (Array.isArray(p.terms) ? p.terms : []).map((t, i) => (i === idx ? val : t)),
                    }));
                  }}
                  className="flex-1 rounded-xl border border-border bg-surface2 px-3 py-1.5 text-xs text-ink"
                />
                {(Array.isArray(draft.terms) ? draft.terms : []).length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        terms: (Array.isArray(p.terms) ? p.terms : []).filter((_, i) => i !== idx),
                      }))
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-xl border border-border bg-surface2 text-sub hover:text-red-600"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                setDraft((p) => ({ ...p, terms: [...(Array.isArray(p.terms) ? p.terms : []), ""] }))
              }
              className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline"
            >
              <Plus size={12} />
              Tambah Poin Konfirmasi
            </button>
          </div>
        </div>
      </div>

      {/* Rooms Master Editor */}
      <div className="rounded-2xl border border-border bg-surface p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-ink">Daftar Ruangan ({(draft.rooms || []).length})</h3>
            <p className="text-xs text-sub">
              Ruangan di bawah ini tampil di Kalender Jadwal dan kartu pilihan Form Publik.
            </p>
          </div>
          <button
            type="button"
            onClick={addRoom}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface2 px-3.5 py-2 text-xs font-bold text-ink hover:bg-surface whitespace-nowrap"
          >
            <Plus size={14} />
            Tambah Ruangan
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {(draft.rooms || []).map((room, idx) => {
            const imgUrl = resolveBookingMediaUrl(room.image_url, roomSlug);
            return (
              <div
                key={room.id || idx}
                className="flex flex-col overflow-hidden rounded-2xl border border-border bg-surface2/40"
              >
                <div className="relative aspect-[4/3] w-full bg-surface2">
                  {imgUrl ? (
                    <img
                      src={imgUrl}
                      alt={room.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-sub">
                      <ImageIcon size={24} />
                    </div>
                  )}
                  <label className="absolute bottom-2.5 right-2.5 inline-flex cursor-pointer items-center gap-1 rounded-lg bg-surface px-2.5 py-1.5 text-[11px] font-bold text-ink shadow">
                    <Upload size={11} />
                    {uploadingKey === `room_${idx}` ? "..." : "Ganti Foto"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        handleUploadMedia(`room_${idx}`, e.target.files?.[0], (url) =>
                          setDraft((p) => ({
                            ...p,
                            rooms: p.rooms.map((r, i) => (i === idx ? { ...r, image_url: url } : r)),
                          }))
                        )
                      }
                    />
                  </label>
                </div>

                <div className="flex-1 p-4 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={room.color || "#0EA5E9"}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraft((p) => ({
                          ...p,
                          rooms: p.rooms.map((r, i) => (i === idx ? { ...r, color: val } : r)),
                        }));
                      }}
                      className="h-8 w-8 shrink-0 cursor-pointer rounded-lg border border-border bg-surface p-0.5"
                    />
                    <input
                      type="text"
                      value={room.name || ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraft((p) => ({
                          ...p,
                          rooms: (Array.isArray(p.rooms) ? p.rooms : []).map((r, i) => (i === idx ? { ...r, name: val } : r)),
                        }));
                      }}
                      placeholder="Nama Ruangan"
                      className="flex-1 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-bold text-ink"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={room.capacity_label || ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraft((p) => ({
                          ...p,
                          rooms: p.rooms.map((r, i) => (i === idx ? { ...r, capacity_label: val } : r)),
                        }));
                      }}
                      placeholder="up to 36 people"
                      className="rounded-xl border border-border bg-surface px-2.5 py-1.5 text-[11px] text-ink"
                    />
                    <input
                      type="number"
                      min={1}
                      value={room.max_pax || 30}
                      onChange={(e) => {
                        const val = Number(e.target.value) || 1;
                        setDraft((p) => ({
                          ...p,
                          rooms: p.rooms.map((r, i) => (i === idx ? { ...r, max_pax: val } : r)),
                        }));
                      }}
                      placeholder="Max pax"
                      className="rounded-xl border border-border bg-surface px-2.5 py-1.5 text-[11px] text-ink tabular-nums"
                    />
                  </div>

                  <textarea
                    rows={2}
                    value={room.description || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((p) => ({
                        ...p,
                        rooms: p.rooms.map((r, i) => (i === idx ? { ...r, description: val } : r)),
                      }));
                    }}
                    placeholder="Deskripsi singkat ruangan..."
                    className="w-full rounded-xl border border-border bg-surface px-2.5 py-1.5 text-[11px] text-ink"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] font-semibold text-sub">Harga / Min Spend</label>
                      <IdrCurrencyInput
                        value={room.base_price || 0}
                        onValueChange={(digits) => {
                          const val = Number(digits || 0);
                          setDraft((p) => ({
                            ...p,
                            rooms: p.rooms.map((r, i) => (i === idx ? { ...r, base_price: val } : r)),
                          }));
                        }}
                        className="mt-0.5 w-full rounded-xl border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink tabular-nums outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-sub">DP Standar</label>
                      <IdrCurrencyInput
                        value={room.dp_default || 0}
                        onValueChange={(digits) => {
                          const val = Number(digits || 0);
                          setDraft((p) => ({
                            ...p,
                            rooms: p.rooms.map((r, i) => (i === idx ? { ...r, dp_default: val } : r)),
                          }));
                        }}
                        className="mt-0.5 w-full rounded-xl border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink tabular-nums outline-none focus:border-brand"
                      />
                    </div>
                  </div>

                  {(draft.rooms || []).length > 1 && (
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({ ...p, rooms: p.rooms.filter((_, i) => i !== idx) }))
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 hover:underline"
                      >
                        <Trash2 size={11} />
                        Hapus Ruangan
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
