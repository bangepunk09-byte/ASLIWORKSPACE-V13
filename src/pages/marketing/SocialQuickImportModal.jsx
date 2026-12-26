import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, FileSpreadsheet, Plus, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../lib/api";
import { AppSelect } from "../../components/ui/select";
import { DatePicker } from "../../components/ui/date-picker";
import {
  FORMAT_NAMES,
  fmtInt,
  parseSpreadsheetPosts,
} from "./socialAnalyticsUtils";

export default function SocialQuickImportModal({ open, brands = [], onClose, onImported }) {
  const [tab, setTab] = useState("import"); // "import" | "manual"
  const [defaultBrandId, setDefaultBrandId] = useState(() => brands[0]?.id || "");
  const [parsedRows, setParsedRows] = useState([]);
  const [fileName, setFileName] = useState("");
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef(null);

  const todayYmd = new Date().toISOString().slice(0, 10);
  const [manual, setManual] = useState(() => ({
    brand_id: brands[0]?.id || "",
    account: brands[0]?.handle || "",
    date: todayYmd,
    format: "Reel",
    caption: "",
    url: "",
    views: "",
    reach: "",
    likes: "",
    comments: "",
    shares: "",
    saves: "",
    follows: "",
  }));
  const [savingManual, setSavingManual] = useState(false);

  if (!open) return null;

  const brandOptions = brands.map((b) => ({
    value: b.id,
    label: b.handle ? `${b.name} (@${b.handle})` : b.name,
  }));

  const handleFilePick = async (file) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error("Ukuran file maksimal 10 MB");
      return;
    }
    try {
      const rows = await parseSpreadsheetPosts(file);
      if (rows.length === 0) {
        toast.error("Tidak ditemukan baris postingan yang valid di file tersebut");
        return;
      }
      setFileName(file.name);
      setParsedRows(rows);
      toast.success(`${rows.length} baris berhasil dibaca dari ${file.name}`);
    } catch {
      toast.error("Gagal membaca file CSV/Excel. Pastikan format file valid.");
    }
  };

  const handleConfirmImport = async () => {
    if (!parsedRows.length) return;
    setImporting(true);
    try {
      const res = await api.post("/marketing/posts/import", {
        default_brand_id: defaultBrandId || brands[0]?.id || "",
        rows: parsedRows,
      });
      const { inserted = 0, updated = 0, skipped = 0 } = res.data || {};
      toast.success(
        `Impor selesai: ${inserted} baru, ${updated} diperbarui${skipped ? `, ${skipped} dilewati` : ""}`
      );
      setParsedRows([]);
      setFileName("");
      onImported?.();
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.error || "Gagal mengimpor data");
    } finally {
      setImporting(false);
    }
  };

  const handleSaveManual = async (e) => {
    e.preventDefault();
    const targetBrandId = manual.brand_id || brands[0]?.id;
    if (!targetBrandId) {
      toast.error("Tambahkan brand terlebih dahulu");
      return;
    }
    setSavingManual(true);
    try {
      await api.post("/marketing/posts", {
        brand_id: targetBrandId,
        account: manual.account.trim(),
        date: manual.date || todayYmd,
        format: manual.format,
        caption: manual.caption,
        url: manual.url,
        views: Number(manual.views || 0),
        reach: manual.reach === "" ? null : Number(manual.reach),
        likes: Number(manual.likes || 0),
        comments: Number(manual.comments || 0),
        shares: Number(manual.shares || 0),
        saves: Number(manual.saves || 0),
        follows: manual.follows === "" ? null : Number(manual.follows),
      });
      toast.success("Postingan berhasil ditambahkan");
      onImported?.();
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.error || "Gagal menyimpan postingan");
    } finally {
      setSavingManual(false);
    }
  };

  const modalNode = (
    <div
      className="fixed inset-0 z-[130] !m-0 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4 shrink-0">
          <div>
            <h3 className="text-base font-extrabold text-ink">
              Impor Cepat & Tambah Postingan
            </h3>
            <p className="text-xs text-sub mt-0.5">
              Jalur cadangan anti-duplikat untuk ekspor Meta Business Suite atau konten kolaborasi akun eksternal.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-ghost h-8 w-8 rounded-full inline-flex items-center justify-center text-sub hover:text-ink cursor-pointer"
            aria-label="Tutup"
          >
            <X size={16} />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex items-center gap-1 border-b border-border px-5 py-2.5 bg-surface2/40 shrink-0">
          <button
            type="button"
            onClick={() => setTab("import")}
            className={`h-8 px-3.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              tab === "import"
                ? "bg-surface text-ink shadow-xs border border-border"
                : "text-sub hover:text-ink"
            }`}
          >
            Impor CSV / Excel
          </button>
          <button
            type="button"
            onClick={() => setTab("manual")}
            className={`h-8 px-3.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              tab === "manual"
                ? "bg-surface text-ink shadow-xs border border-border"
                : "text-sub hover:text-ink"
            }`}
          >
            Input 1 Postingan Manual
          </button>
        </div>

        <div key={tab} className="flex-1 overflow-y-auto p-5 space-y-4 animate-tab-in">
          {tab === "import" ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">
                    Brand Default (jika file tidak memiliki kolom Brand)
                  </label>
                  <AppSelect
                    value={defaultBrandId || brands[0]?.id || "__none__"}
                    onValueChange={(v) => setDefaultBrandId(v === "__none__" ? "" : v)}
                    options={
                      brandOptions.length
                        ? brandOptions
                        : [{ value: "__none__", label: "Belum ada brand" }]
                    }
                  />
                </div>
                <div className="text-[11px] text-sub">
                  Kolom otomatis dikenali: Permalink/URL, Caption/Description, Publish Time/Date, Post Type/Format, Views, Reach, Likes, Comments, Shares, Saves, Follows.
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFilePick(file);
                  e.target.value = "";
                }}
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full rounded-xl border border-dashed border-border bg-surface2/35 hover:bg-surface2/70 p-7 text-center transition-colors cursor-pointer"
              >
                <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand">
                  {fileName ? <FileSpreadsheet size={20} /> : <Upload size={20} />}
                </div>
                <div className="text-sm font-bold text-ink">
                  {fileName || "Pilih file CSV atau Excel (.xlsx)"}
                </div>
                <div className="mt-1 text-xs text-sub">
                  Baris yang memiliki URL atau signature sama akan otomatis diperbarui (tanpa duplikasi).
                </div>
              </button>

              {parsedRows.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-ink tabular-nums">
                      Pratinjau {Math.min(5, parsedRows.length)} dari {parsedRows.length} baris siap diimpor
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setParsedRows([]);
                        setFileName("");
                      }}
                      className="text-sub hover:text-rose-600 font-semibold cursor-pointer"
                    >
                      Batalkan file
                    </button>
                  </div>
                  <div className="overflow-x-auto rounded-xl border border-border">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-surface2/60 text-sub">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Tanggal</th>
                          <th className="px-3 py-2 font-semibold">Format</th>
                          <th className="px-3 py-2 font-semibold">Caption</th>
                          <th className="px-3 py-2 font-semibold text-right">Reach</th>
                          <th className="px-3 py-2 font-semibold text-right">Likes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {parsedRows.slice(0, 5).map((r, idx) => (
                          <tr key={idx}>
                            <td className="px-3 py-2 tabular-nums whitespace-nowrap text-sub">
                              {r.date}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap font-semibold text-ink">
                              {r.format}
                            </td>
                            <td className="px-3 py-2 max-w-[240px] truncate text-ink">
                              {r.caption || "(tanpa caption)"}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums text-ink">
                              {fmtInt(r.reach)}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums text-ink">
                              {fmtInt(r.likes)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-ghost h-9 px-4 rounded-full border border-border text-xs font-semibold text-ink cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  disabled={!parsedRows.length || importing}
                  onClick={handleConfirmImport}
                  className="btn-accent h-9 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Check size={14} />
                  {importing
                    ? "Mengimpor..."
                    : `Impor ${parsedRows.length} Baris`}
                </button>
              </div>
            </>
          ) : (
            <form onSubmit={handleSaveManual} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Brand *</label>
                  <AppSelect
                    value={manual.brand_id || brands[0]?.id || "__none__"}
                    onValueChange={(val) => {
                      if (val === "__none__") return;
                      const found = brands.find((b) => b.id === val);
                      setManual((f) => ({
                        ...f,
                        brand_id: val,
                        account: f.account || found?.handle || "",
                      }));
                    }}
                    options={
                      brandOptions.length
                        ? brandOptions
                        : [{ value: "__none__", label: "Belum ada brand" }]
                    }
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">
                    Akun Asal (@handle, bisa akun kolaborator)
                  </label>
                  <input
                    type="text"
                    value={manual.account}
                    onChange={(e) =>
                      setManual((f) => ({ ...f, account: e.target.value }))
                    }
                    placeholder="Contoh: infosahabatolahraga"
                    className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">
                    Tanggal Publikasi
                  </label>
                  <DatePicker
                    value={manual.date}
                    onChange={(v) => setManual((f) => ({ ...f, date: v }))}
                    clearable={false}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">
                    Format Konten
                  </label>
                  <AppSelect
                    value={manual.format}
                    onValueChange={(v) => setManual((f) => ({ ...f, format: v }))}
                    options={FORMAT_NAMES.map((name) => ({ value: name, label: name }))}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-sub mb-1">
                  URL Postingan Instagram
                </label>
                <input
                  type="url"
                  value={manual.url}
                  onChange={(e) => setManual((f) => ({ ...f, url: e.target.value }))}
                  placeholder="https://www.instagram.com/reel/..."
                  className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-sub mb-1">
                  Caption
                </label>
                <textarea
                  rows={3}
                  value={manual.caption}
                  onChange={(e) => setManual((f) => ({ ...f, caption: e.target.value }))}
                  placeholder="Ringkasan atau teks caption postingan..."
                  className="w-full rounded-xl border border-border bg-surface2 p-3 text-sm text-ink"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { key: "views", label: "Views" },
                  { key: "reach", label: "Reach" },
                  { key: "likes", label: "Likes" },
                  { key: "comments", label: "Komentar" },
                  { key: "shares", label: "Shares" },
                  { key: "saves", label: "Saves" },
                  { key: "follows", label: "Follows" },
                ].map((field) => (
                  <div key={field.key}>
                    <label className="block text-xs font-semibold text-sub mb-1">
                      {field.label}
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={manual[field.key]}
                      onChange={(e) =>
                        setManual((f) => ({ ...f, [field.key]: e.target.value }))
                      }
                      className="h-9 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums"
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-ghost h-9 px-4 rounded-full border border-border text-xs font-semibold text-ink cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingManual}
                  className="btn-accent h-9 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus size={14} />
                  {savingManual ? "Menyimpan..." : "Simpan Postingan"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalNode, document.body) : modalNode;
}
