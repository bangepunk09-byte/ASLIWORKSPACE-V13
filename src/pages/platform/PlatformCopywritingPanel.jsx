import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Download,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  RotateCcw,
  Type,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "../../lib/api";
import { RichCopyField, SearchBar } from "../../components/common";
import HoldToConfirmButton from "../../components/ui/HoldToConfirmButton";
import {
  DEFAULT_COPYWRITING,
  COPYWRITING_GROUPS,
  cleanCopywritingMap,
  generateCopywritingCsv,
  parseCopywritingCsv,
} from "../../lib/i18n";

let cachedPlatformCopywriting = null;
let prefetchCopywritingPromise = null;

export function prefetchPlatformCopywriting(headers) {
  if (cachedPlatformCopywriting) return Promise.resolve(cachedPlatformCopywriting);
  if (prefetchCopywritingPromise) return prefetchCopywritingPromise;
  prefetchCopywritingPromise = api
    .get("/platform-owner/copywriting", { headers })
    .then((res) => {
      const cleaned = cleanCopywritingMap(res.data?.copywriting || {});
      cachedPlatformCopywriting = cleaned;
      return cleaned;
    })
    .catch(() => null)
    .finally(() => {
      prefetchCopywritingPromise = null;
    });
  return prefetchCopywritingPromise;
}

const INITIAL_VISIBLE_LIMIT = 40;

const CopywritingRow = memo(function CopywritingRow({
  itemKey,
  currentVal,
  groupLabel,
  onUpdate,
  onReset,
}) {
  const hasDefault = itemKey in DEFAULT_COPYWRITING;
  const defVal = DEFAULT_COPYWRITING[itemKey];
  const isCustomized = Boolean(String(currentVal || "").trim());

  return (
    <div className="p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 hover:bg-surface2/45 transition-colors">
      <div className="sm:w-[34%] min-w-0 pt-0.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-[11px] font-semibold text-brand truncate">
            {itemKey}
          </span>
          {groupLabel && (
            <span className="shrink-0 text-[10px] font-medium text-sub border border-border/80 rounded px-1.5 py-0.5">
              {groupLabel}
            </span>
          )}
        </div>
        {hasDefault ? (
          <p
            className="text-sub text-[11px] mt-1 line-clamp-2 leading-relaxed"
            title={defVal}
          >
            Default: &ldquo;{defVal}&rdquo;
          </p>
        ) : (
          <span className="inline-block mt-1 text-[10px] font-semibold text-brand">
            Key Kustom
          </span>
        )}
      </div>

      <div className="sm:w-[66%] flex items-start gap-2 min-w-0">
        <RichCopyField
          compact
          className="flex-1 min-w-0"
          value={currentVal}
          onChange={(val) => onUpdate(itemKey, val)}
          placeholder={hasDefault ? defVal : "Masukkan teks kustom..."}
          inputClassName={
            isCustomized
              ? "border-brand/60 bg-brand/5 text-ink font-semibold"
              : "bg-surface2/70 text-ink"
          }
          testid={`platform-copywriting-field-${itemKey}`}
        />
        {isCustomized && (
          <button
            type="button"
            title="Kembalikan key ini ke default"
            onClick={() => onReset(itemKey)}
            className="h-9 w-9 shrink-0 inline-flex items-center justify-center rounded-xl border border-border bg-surface text-sub hover:text-rose-600 hover:border-rose-300 dark:hover:border-rose-900 transition-colors cursor-pointer"
          >
            <RotateCcw size={13} />
          </button>
        )}
      </div>
    </div>
  );
});

export default function PlatformCopywritingPanel({ ownerHeaders }) {
  const [loading, setLoading] = useState(() => cachedPlatformCopywriting === null);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [serverMap, setServerMap] = useState(() => cachedPlatformCopywriting || {});
  const [draft, setDraft] = useState(() => cachedPlatformCopywriting || {});
  const [searchTerm, setSearchTerm] = useState("");
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const [category, setCategory] = useState("all");
  const [onlyModified, setOnlyModified] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_VISIBLE_LIMIT);
  const [showAddKey, setShowAddKey] = useState(false);
  const [newKey, setNewKey] = useState("");
  const [newVal, setNewVal] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const dirtyRef = useRef(false);

  const loadCopywriting = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      try {
        const res = await api.get("/platform-owner/copywriting", {
          headers: ownerHeaders(),
        });
        const cleaned = cleanCopywritingMap(res.data?.copywriting || {});
        cachedPlatformCopywriting = cleaned;
        setServerMap(cleaned);
        if (!silent || !dirtyRef.current) {
          setDraft(cleaned);
        }
      } catch (err) {
        if (!silent) {
          toast.error(errMsg(err, "Gagal memuat konfigurasi copywriting platform."));
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [ownerHeaders]
  );

  useEffect(() => {
    loadCopywriting({ silent: cachedPlatformCopywriting !== null });
  }, [loadCopywriting]);

  useEffect(() => {
    setVisibleLimit(INITIAL_VISIBLE_LIMIT);
  }, [category, deferredSearchTerm, onlyModified]);

  const handleRowUpdate = useCallback((key, val) => {
    setDraft((prev) => ({ ...prev, [key]: val }));
  }, []);

  const handleRowReset = useCallback((key) => {
    setDraft((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const allKeys = useMemo(
    () =>
      Array.from(
        new Set([...Object.keys(DEFAULT_COPYWRITING), ...Object.keys(draft)])
      ),
    [draft]
  );

  const keyGroupMap = useMemo(() => {
    const map = {};
    const specificGroups = COPYWRITING_GROUPS.filter(
      (g) => g.id !== "all" && g.match
    );
    allKeys.forEach((k) => {
      const matched = specificGroups.find((g) => g.match(k));
      if (matched) map[k] = matched.label;
    });
    return map;
  }, [allKeys]);

  const groupCounts = useMemo(
    () =>
      COPYWRITING_GROUPS.map((g) => ({
        ...g,
        count: g.match ? allKeys.filter(g.match).length : allKeys.length,
      })),
    [allKeys]
  );

  const filteredKeys = useMemo(() => {
    const activeGroup = COPYWRITING_GROUPS.find((g) => g.id === category);
    const q = deferredSearchTerm.trim().toLowerCase();
    return allKeys.filter((k) => {
      if (activeGroup?.match && !activeGroup.match(k)) return false;
      if (onlyModified && !String(draft[k] || "").trim()) return false;
      if (!q) return true;
      return (
        k.toLowerCase().includes(q) ||
        (DEFAULT_COPYWRITING[k] || "").toLowerCase().includes(q) ||
        (draft[k] || "").toLowerCase().includes(q) ||
        (keyGroupMap[k] || "").toLowerCase().includes(q)
      );
    });
  }, [allKeys, category, deferredSearchTerm, onlyModified, draft, keyGroupMap]);

  const customCount = useMemo(
    () => Object.keys(draft).filter((k) => String(draft[k] || "").trim()).length,
    [draft]
  );

  const hasUnsavedChanges = useMemo(() => {
    const cleanDraft = cleanCopywritingMap(draft);
    const aKeys = Object.keys(cleanDraft);
    const bKeys = Object.keys(serverMap);
    if (aKeys.length !== bKeys.length) return true;
    return aKeys.some((k) => cleanDraft[k] !== serverMap[k]);
  }, [draft, serverMap]);

  useEffect(() => {
    dirtyRef.current = hasUnsavedChanges;
  }, [hasUnsavedChanges]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const cleaned = cleanCopywritingMap(draft);
      const res = await api.put(
        "/platform-owner/copywriting",
        { copywriting: cleaned },
        { headers: ownerHeaders() }
      );
      const saved = cleanCopywritingMap(res.data?.copywriting || cleaned);
      cachedPlatformCopywriting = saved;
      setServerMap(saved);
      setDraft(saved);
      toast.success(
        `Copywriting berhasil disimpan & disinkronkan ke seluruh workspace (${Object.keys(saved).length} teks kustom).`
      );
    } catch (err) {
      toast.error(errMsg(err, "Gagal menyimpan copywriting platform."));
    } finally {
      setSaving(false);
    }
  };

  const handleResetToDefault = async () => {
    setResetting(true);
    try {
      await api.post(
        "/platform-owner/copywriting/reset",
        {},
        { headers: ownerHeaders() }
      );
      cachedPlatformCopywriting = {};
      setServerMap({});
      setDraft({});
      setConfirmReset(false);
      toast.success("Seluruh copywriting aplikasi berhasil dikembalikan ke default!");
    } catch (err) {
      toast.error(errMsg(err, "Gagal mereset copywriting ke default."));
    } finally {
      setResetting(false);
    }
  };

  const handleDownloadCsv = () => {
    const csvContent = generateCopywritingCsv(draft);
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "aslispace-platform-copywriting.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success("Template CSV copywriting berhasil diunduh.");
  };

  const handleUploadCsv = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseCopywritingCsv(text);
      const keysCount = Object.keys(parsed).length;
      if (keysCount === 0) {
        toast.error("File CSV kosong atau format tidak sesuai.");
        return;
      }
      const merged = cleanCopywritingMap({ ...draft, ...parsed });
      setDraft(merged);
      toast.success(
        `${keysCount} copywriting dimuat ke draft. Klik Simpan Copywriting untuk menerapkan.`
      );
    } catch {
      toast.error(
        "Gagal membaca file CSV. Pastikan kolom: Key, Default_Text, Custom_Text"
      );
    } finally {
      e.target.value = "";
    }
  };

  const handleAddNewKey = () => {
    const k = newKey
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "_");
    if (!k) return toast.error("Key copywriting tidak boleh kosong.");
    if (!newVal.trim()) return toast.error("Teks copywriting tidak boleh kosong.");
    setDraft((prev) => ({ ...prev, [k]: newVal.trim() }));
    setNewKey("");
    setNewVal("");
    setShowAddKey(false);
    toast.success(`Key '${k}' ditambahkan ke draft. Klik Simpan Copywriting.`);
  };

  return (
    <div className="space-y-5" data-testid="owner-copywriting-section">
      <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface p-5 sm:p-6 shadow-2xs space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/70 pb-4">
          <div className="flex items-start gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
              <Type size={18} />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-ink">
                Kustomisasi Seluruh Teks &amp; Copywriting
              </h2>
              <p className="text-xs text-sub mt-0.5 max-w-2xl">
                Ubah seluruh teks navigasi, halaman masuk, dashboard, tugas, sales pipeline, marketing hub, HR, marketplace, hingga pengaturan dari satu pusat kendali. Perubahan langsung tersinkronisasi ke semua workspace.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-sub tabular-nums">
            <span className="font-semibold text-ink">
              {allKeys.length.toLocaleString("id-ID")}
            </span>
            <span>total teks</span>
            <span className="text-border">•</span>
            <span className="font-semibold text-brand">
              {customCount.toLocaleString("id-ID")}
            </span>
            <span>dikustomisasi</span>
          </div>
        </div>

        {/* Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex h-9 items-center gap-1.5 cursor-pointer rounded-xl border border-border bg-surface hover:bg-surface2 px-3.5 text-xs font-semibold text-ink transition-colors">
              <Upload size={13} className="text-brand" />
              <span>Impor CSV</span>
              <input
                type="file"
                accept=".csv,text/csv"
                hidden
                onChange={handleUploadCsv}
                data-testid="platform-upload-copywriting-csv"
              />
            </label>
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface hover:bg-surface2 px-3.5 text-xs font-semibold text-ink transition-colors cursor-pointer"
              data-testid="platform-download-copywriting-csv"
            >
              <Download size={13} />
              <span>Unduh Template CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAddKey((prev) => !prev)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface hover:bg-surface2 px-3.5 text-xs font-semibold text-ink transition-colors cursor-pointer"
              data-testid="platform-add-copywriting-key-btn"
            >
              <Plus size={13} />
              <span>Tambah Key Baru</span>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => loadCopywriting()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface hover:bg-surface2 px-3 text-xs font-semibold text-sub hover:text-ink transition-colors cursor-pointer disabled:opacity-50"
              title="Muat ulang data terbaru"
            >
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
              <span className="hidden sm:inline">Muat Ulang</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!confirmReset ? (
              <button
                type="button"
                disabled={resetting || saving}
                onClick={() => setConfirmReset(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 px-3.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/50 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                data-testid="platform-reset-default-copywriting-btn"
              >
                <RotateCcw size={13} />
                <span>Reset ke Default Copywriting</span>
              </button>
            ) : (
              <div className="inline-flex items-center gap-2 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-3 py-1.5">
                <span className="text-xs font-semibold text-rose-700 dark:text-rose-200">
                  Reset semua teks ke default?
                </span>
                <HoldToConfirmButton
                  tone="danger"
                  holdDurationMs={900}
                  busy={resetting}
                  disabled={resetting}
                  onConfirm={handleResetToDefault}
                  holdLabel="Tahan..."
                  title="Reset semua copywriting ke default"
                  className="rounded-lg bg-rose-600 hover:bg-rose-700 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer disabled:opacity-50"
                  data-testid="platform-confirm-reset-copywriting-btn"
                >
                  {resetting ? "Mereset..." : "Ya, Reset Default"}
                </HoldToConfirmButton>
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => setConfirmReset(false)}
                  className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-sub hover:text-ink cursor-pointer"
                >
                  Batal
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={saving || resetting}
              onClick={handleSave}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand hover:bg-brand-hover px-4 text-xs font-bold text-white shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              data-testid="platform-save-copywriting-btn"
            >
              <Check size={14} />
              <span>
                {saving
                  ? "Menyimpan..."
                  : hasUnsavedChanges
                  ? "Simpan Perubahan"
                  : "Simpan Copywriting"}
              </span>
            </button>
          </div>
        </div>

        {/* Add New Key Form */}
        {showAddKey && (
          <div className="rounded-xl border border-brand/30 bg-surface2/45 p-3.5 space-y-2.5">
            <div className="text-xs font-bold text-ink">
              Tambah Key Copywriting Kustom
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-start">
              <input
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                placeholder="Nama key, misal: nav_marketing atau promo_title"
                className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-mono text-ink outline-none focus:border-brand"
              />
              <RichCopyField
                compact
                value={newVal}
                onChange={setNewVal}
                placeholder="Teks yang ingin ditampilkan..."
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowAddKey(false);
                  setNewKey("");
                  setNewVal("");
                }}
                className="h-8 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleAddNewKey}
                className="h-8 rounded-lg bg-brand px-3.5 text-xs font-semibold text-white hover:bg-brand-hover cursor-pointer"
              >
                Tambahkan ke Draft
              </button>
            </div>
          </div>
        )}

        {/* Category Tabs */}
        <div className="flex flex-wrap items-center gap-1.5">
          {groupCounts.map((g) => {
            if (g.id === "custom" && g.count === 0) return null;
            const active = category === g.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => setCategory(g.id)}
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
                  active
                    ? "bg-brand text-white"
                    : "border border-border bg-surface text-sub hover:bg-surface2 hover:text-ink"
                }`}
                data-testid={`platform-copywriting-cat-${g.id}`}
              >
                <span>{g.label}</span>
                <span
                  className={`text-[10px] ${
                    active ? "text-white/80" : "text-sub/70"
                  }`}
                >
                  {g.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search & Filter Row */}
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchBar
            value={searchTerm}
            onChange={setSearchTerm}
            variant="subtle"
            placeholder={`Cari dari ${allKeys.length.toLocaleString("id-ID")} teks/copywriting (misal: Sales Pipeline, Marketing Hub, Login, Tugas, Pengaturan)...`}
            className="flex-1 min-w-[240px]"
            data-testid="platform-search-copywriting"
          />
          <button
            type="button"
            onClick={() => setOnlyModified((v) => !v)}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
              onlyModified
                ? "border-brand bg-brand/10 text-brand"
                : "border-border bg-surface text-sub hover:bg-surface2 hover:text-ink"
            }`}
            data-testid="platform-copywriting-only-modified-btn"
          >
            <span>Hanya yang Diubah</span>
            <span className="font-bold">({customCount})</span>
          </button>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sub whitespace-nowrap tabular-nums">
            <FileSpreadsheet size={13} className="text-brand" />
            {filteredKeys.length.toLocaleString("id-ID")} teks cocok
          </span>
        </div>

        {/* Copywriting List */}
        <div className="rounded-xl border border-border divide-y divide-border/70 max-h-[560px] overflow-y-auto bg-surface">
          {loading ? (
            <div className="p-10 text-center text-xs text-sub">
              Memuat katalog copywriting platform...
            </div>
          ) : filteredKeys.length === 0 ? (
            <div className="p-10 text-center text-xs text-sub">
              Tidak ada teks copywriting yang cocok dengan pencarian Anda.
            </div>
          ) : (
            <>
              {filteredKeys.slice(0, visibleLimit).map((key) => (
                <CopywritingRow
                  key={key}
                  itemKey={key}
                  currentVal={draft[key] || ""}
                  groupLabel={category === "all" ? keyGroupMap[key] : ""}
                  onUpdate={handleRowUpdate}
                  onReset={handleRowReset}
                />
              ))}
              {filteredKeys.length > visibleLimit && (
                <div className="p-3.5 flex flex-wrap items-center justify-center gap-2 bg-surface2/30">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((n) => n + 60)}
                    className="h-8 rounded-lg border border-border bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer tabular-nums"
                  >
                    Tampilkan 60 lagi (
                    {(filteredKeys.length - visibleLimit).toLocaleString(
                      "id-ID"
                    )}{" "}
                    tersisa)
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibleLimit(filteredKeys.length)}
                    className="h-8 rounded-lg border border-brand/30 bg-brand/5 px-3.5 text-xs font-semibold text-brand hover:bg-brand/10 cursor-pointer tabular-nums"
                  >
                    Tampilkan semua ({filteredKeys.length.toLocaleString("id-ID")}
                    )
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
