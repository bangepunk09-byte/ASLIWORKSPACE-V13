import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  HardDrive,
  Loader2,
  Search,
  Sparkles,
  Star,
  Trash2,
  Type,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import HoldToConfirmButton from "../../../components/ui/HoldToConfirmButton";
import {
  STUDIO_FONT_LIBRARY,
  discoverLocalDeviceFonts,
  ensureStudioFontLoaded,
  getCachedLocalDeviceFonts,
  isLocalFontAccessSupported,
  loadFavoriteFonts,
  toggleFavoriteFont,
  type StudioFontCategory,
  type StudioFontEntry,
  type StudioFontSource,
} from "../fontLibrary";
import {
  installCustomFontFile,
  loadInstalledCustomFonts,
  removeCustomFont,
  type InstalledCustomFont,
} from "../customFontsStore";

export interface FontLibraryModalProps {
  open: boolean;
  onClose: () => void;
  selectedFont?: string;
  onSelectFont: (family: string) => void;
  actionLabel?: string;
}

type SourceFilter =
  | "all"
  | "fontshare"
  | "open_foundry"
  | "google"
  | "system"
  | "local_device"
  | "custom"
  | "favorites";

type CategoryFilter = "all" | StudioFontCategory;

const SOURCE_TABS: Array<{ id: SourceFilter; label: string }> = [
  { id: "all", label: "Semua Sumber" },
  { id: "fontshare", label: "Fontshare" },
  { id: "open_foundry", label: "Open Foundry" },
  { id: "google", label: "Google Fonts" },
  { id: "system", label: "Sistem" },
  { id: "local_device", label: "Komputer Saya" },
  { id: "custom", label: "Custom" },
  { id: "favorites", label: "Favorit" },
];

const CATEGORY_TABS: Array<{ id: CategoryFilter; label: string }> = [
  { id: "all", label: "Semua Gaya" },
  { id: "display", label: "Display" },
  { id: "sans", label: "Sans" },
  { id: "serif", label: "Serif" },
  { id: "script", label: "Script" },
  { id: "mono", label: "Mono" },
];

const CATEGORY_LABELS: Record<StudioFontCategory, string> = {
  sans: "Sans",
  display: "Display",
  serif: "Serif",
  script: "Script",
  mono: "Mono",
};

interface DisplayFontItem {
  key: string;
  family: string;
  source: StudioFontSource;
  sourceLabel: string;
  category: StudioFontCategory;
  note: string;
  customId?: string;
}

export default function FontLibraryModal({
  open,
  onClose,
  selectedFont,
  onSelectFont,
  actionLabel = "Terapkan Font",
}: FontLibraryModalProps) {
  const [query, setQuery] = useState("");
  const [specimenText, setSpecimenText] = useState("Desain Kreatif · 1234");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [customFonts, setCustomFonts] = useState<InstalledCustomFont[]>([]);
  const [localDeviceFonts, setLocalDeviceFonts] = useState<string[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [installing, setInstalling] = useState(false);
  const [scanningLocal, setScanningLocal] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const sync = () => {
      void loadInstalledCustomFonts().then((list) => {
        if (active) setCustomFonts(list);
      });
      setFavorites(loadFavoriteFonts());
      setLocalDeviceFonts(getCachedLocalDeviceFonts());
    };
    sync();
    window.addEventListener("aslistudio:fonts-changed", sync);
    const focusTimer = setTimeout(() => searchRef.current?.focus(), 60);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      active = false;
      clearTimeout(focusTimer);
      window.removeEventListener("aslistudio:fonts-changed", sync);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  const allItems = useMemo<DisplayFontItem[]>(() => {
    const customItems: DisplayFontItem[] = customFonts.map((f) => ({
      key: `custom:${f.id}`,
      family: f.family,
      source: "custom",
      sourceLabel: "Custom Upload",
      category: "sans",
      note: f.fileName,
      customId: f.id,
    }));
    const builtinItems: DisplayFontItem[] = STUDIO_FONT_LIBRARY.map((entry: StudioFontEntry) => ({
      key: `${entry.source}:${entry.family}`,
      family: entry.family,
      source: entry.source,
      sourceLabel: entry.sourceLabel,
      category: entry.category,
      note: entry.note,
    }));
    const localItems: DisplayFontItem[] = localDeviceFonts.map((fam) => ({
      key: `local:${fam}`,
      family: fam,
      source: "local_device",
      sourceLabel: "Komputer Saya",
      category: "sans",
      note: "Font terinstal langsung di sistem komputer Anda",
    }));
    return [...customItems, ...builtinItems, ...localItems];
  }, [customFonts, localDeviceFonts]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const favSet = new Set(favorites.map((x) => x.toLowerCase()));
    return allItems.filter((item) => {
      if (sourceFilter === "favorites") {
        if (!favSet.has(item.family.toLowerCase())) return false;
      } else if (sourceFilter !== "all" && item.source !== sourceFilter) {
        return false;
      }
      if (categoryFilter !== "all" && item.category !== categoryFilter) {
        return false;
      }
      if (q) {
        const matchFamily = item.family.toLowerCase().includes(q);
        const matchSource = item.sourceLabel.toLowerCase().includes(q);
        const matchNote = item.note.toLowerCase().includes(q);
        if (!matchFamily && !matchSource && !matchNote) return false;
      }
      return true;
    });
  }, [allItems, sourceFilter, categoryFilter, query, favorites]);

  // Lazy-load stylesheets for the visible slice so cards render in their actual typeface
  useEffect(() => {
    if (!open) return;
    filteredItems.slice(0, 28).forEach((item) => {
      if (item.source === "fontshare" || item.source === "open_foundry" || item.source === "google") {
        ensureStudioFontLoaded(item.family);
      }
    });
  }, [open, filteredItems]);

  const handleInstallFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setInstalling(true);
    try {
      let lastFamily = "";
      let count = 0;
      for (const file of Array.from(files)) {
        const installed = await installCustomFontFile(file);
        lastFamily = installed.family;
        count += 1;
      }
      const nextList = await loadInstalledCustomFonts();
      setCustomFonts(nextList);
      if (lastFamily) {
        toast.success(
          count > 1
            ? `${count} font berhasil diinstal ke ASLI Studio`
            : `Font "${lastFamily}" berhasil diinstal`
        );
      }
    } catch (err: any) {
      toast.error(err?.message || "Gagal menginstal font.");
    } finally {
      setInstalling(false);
    }
  };

  const handleScanLocalFonts = async () => {
    if (!isLocalFontAccessSupported()) {
      toast.info(
        "Browser ini belum mendukung akses font komputer langsung. Gunakan tombol Instal Font (.ttf/.otf/.woff2) untuk mengunggah font lokal Anda."
      );
      return;
    }
    setScanningLocal(true);
    try {
      const res = await discoverLocalDeviceFonts();
      setLocalDeviceFonts(res.families);
      if (res.status === "granted") {
        setSourceFilter("local_device");
        toast.success(`${res.families.length} font komputer berhasil dimuat`);
      } else if (res.status === "denied") {
        toast.error("Izin membaca font lokal ditolak browser.");
      }
    } finally {
      setScanningLocal(false);
    }
  };

  const handleDeleteCustom = async (item: DisplayFontItem) => {
    if (!item.customId) return;
    await removeCustomFont(item.customId);
    setCustomFonts((prev) => prev.filter((f) => f.id !== item.customId));
    toast.success(`Font "${item.family}" dihapus dari pustaka`);
  };

  const favSet = useMemo(() => new Set(favorites.map((f) => f.toLowerCase())), [favorites]);
  const sample = specimenText.trim() || "Desain Kreatif · 1234";

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="asli-font-library-backdrop"
          role="dialog"
          aria-modal="true"
          data-motion-dialog="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] } }}
          exit={{ opacity: 0, pointerEvents: "none", transition: { duration: 0.14, ease: [0.32, 0.72, 0, 1] } }}
          className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-3 sm:p-5 backdrop-blur-[2px]"
          onClick={onClose}
        >
          <motion.div
            key="asli-font-library-panel"
            initial={{ opacity: 0, y: 10, scale: 0.975 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] } }}
            exit={{ opacity: 0, y: 8, scale: 0.975, transition: { duration: 0.14, ease: [0.32, 0.72, 0, 1] } }}
            onClick={(e) => e.stopPropagation()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              void handleInstallFiles(e.dataTransfer?.files || null);
            }}
            className={`relative flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border bg-surface shadow-2xl ${
              dragActive ? "border-brand ring-2 ring-brand/30" : "border-border"
            }`}
          >
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-5 py-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
                  <Type size={18} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-ink">Font Library ASLI Studio</h2>
                  <p className="text-xs text-sub">
                    Fontshare, Open Foundry, Google Fonts, font komputer Anda, hingga unggah .ttf / .otf / .woff2
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={scanningLocal}
                  onClick={() => void handleScanLocalFonts()}
                  className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-surface2 px-3.5 text-xs font-semibold text-ink transition-colors hover:border-brand/50 disabled:opacity-50 cursor-pointer"
                >
                  {scanningLocal ? <Loader2 size={13} className="animate-spin" /> : <HardDrive size={13} />}
                  <span>Muat Font Komputer</span>
                </button>
                <button
                  type="button"
                  disabled={installing}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-brand px-4 text-xs font-semibold text-white transition-colors hover:bg-brand/90 disabled:opacity-50 cursor-pointer"
                >
                  {installing ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                  <span>{installing ? "Menginstal..." : "Instal Font (.ttf/.otf/.woff2)"}</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup Font Library"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-border text-sub transition-colors hover:bg-surface2 hover:text-ink cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".ttf,.otf,.woff,.woff2"
              multiple
              data-no-crop="1"
              className="hidden"
              onChange={(e) => {
                void handleInstallFiles(e.target.files);
                e.target.value = "";
              }}
            />

            {/* Controls & Filter Strip */}
            <div className="space-y-3 border-b border-border bg-surface2/40 px-5 py-3.5">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="relative">
                  <Search size={14} className="pointer-events-none absolute left-3.5 top-3 text-sub" />
                  <input
                    ref={searchRef}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Cari nama font, gaya, atau sumber (cth. Clash, Satoshi, Mona)..."
                    className="h-9 w-full rounded-full border border-border bg-surface pl-9 pr-4 text-xs text-ink placeholder:text-sub outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                  />
                </div>
                <div className="relative">
                  <Sparkles size={14} className="pointer-events-none absolute left-3.5 top-3 text-sub" />
                  <input
                    value={specimenText}
                    onChange={(e) => setSpecimenText(e.target.value)}
                    placeholder="Ketik teks pratinjau langsung..."
                    className="h-9 w-full rounded-full border border-border bg-surface pl-9 pr-4 text-xs text-ink placeholder:text-sub outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* Source Filter Bar */}
                <div className="flex flex-wrap items-center gap-1 rounded-full border border-border bg-surface p-1">
                  {SOURCE_TABS.map((tab) => {
                    const active = sourceFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setSourceFilter(tab.id)}
                        className={`h-7 whitespace-nowrap rounded-full px-3 text-[11px] font-semibold transition-colors cursor-pointer ${
                          active ? "bg-ink text-surface" : "text-sub hover:text-ink"
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {/* Category Filter Bar */}
                <div className="flex flex-wrap items-center gap-1 rounded-full border border-border bg-surface p-1">
                  {CATEGORY_TABS.map((cat) => {
                    const active = categoryFilter === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategoryFilter(cat.id)}
                        className={`h-7 whitespace-nowrap rounded-full px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                          active ? "bg-brand text-white" : "text-sub hover:text-ink"
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Font Cards Grid */}
            <div className="flex-1 overflow-y-auto p-5">
              <div className="mb-3 flex items-center justify-between text-xs text-sub">
                <span className="tabular-nums">
                  Menampilkan <strong className="text-ink">{filteredItems.length}</strong> font
                </span>
                <span>Tarik &amp; lepas file .ttf / .otf / .woff2 ke jendela ini kapan saja</span>
              </div>

              {filteredItems.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-surface2/30 py-14 text-center">
                  <p className="text-sm font-semibold text-ink">Tidak ada font yang cocok</p>
                  <p className="mt-1 text-xs text-sub">
                    Coba ubah filter sumber/gaya, atau instal file font Anda sendiri.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredItems.map((item) => {
                    const isActive =
                      Boolean(selectedFont) &&
                      selectedFont!.toLowerCase() === item.family.toLowerCase();
                    const isFav = favSet.has(item.family.toLowerCase());
                    return (
                      <div
                        key={item.key}
                        onMouseEnter={() => ensureStudioFontLoaded(item.family)}
                        className={`group flex flex-col justify-between rounded-2xl border p-4 transition-colors ${
                          isActive
                            ? "border-brand bg-brand/5"
                            : "border-border bg-surface hover:border-brand/40"
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="truncate text-[13px] font-bold text-ink">
                                {item.family}
                              </div>
                              <div className="mt-0.5 truncate text-[11px] text-sub">
                                {item.sourceLabel} · {CATEGORY_LABELS[item.category]}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setFavorites(toggleFavoriteFont(item.family))}
                                title={isFav ? "Hapus dari Favorit" : "Simpan ke Favorit"}
                                aria-label={isFav ? "Hapus dari Favorit" : "Simpan ke Favorit"}
                                className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors cursor-pointer ${
                                  isFav
                                    ? "text-amber-500"
                                    : "text-sub hover:bg-surface2 hover:text-amber-500"
                                }`}
                              >
                                <Star size={14} fill={isFav ? "currentColor" : "none"} />
                              </button>
                              {item.customId && (
                                <HoldToConfirmButton
                                  variant="icon"
                                  tone="danger"
                                  holdDurationMs={750}
                                  ringSize={26}
                                  title="Tahan untuk menghapus font custom"
                                  ariaLabel={`Hapus font ${item.family}`}
                                  onConfirm={() => handleDeleteCustom(item)}
                                  className="text-sub hover:text-rose-500"
                                >
                                  <Trash2 size={13} />
                                </HoldToConfirmButton>
                              )}
                            </div>
                          </div>

                          <div
                            className="my-3 truncate py-1 text-[22px] leading-snug text-ink"
                            style={{ fontFamily: `"${item.family}", sans-serif` }}
                          >
                            {sample}
                          </div>

                          <p className="line-clamp-2 text-[11px] leading-relaxed text-sub">
                            {item.note}
                          </p>
                        </div>

                        <div className="mt-3.5 flex items-center justify-between border-t border-border/70 pt-3">
                          <span
                            className="text-xs text-sub"
                            style={{ fontFamily: `"${item.family}", sans-serif` }}
                          >
                            Aa Bb Cc 123
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              ensureStudioFontLoaded(item.family);
                              onSelectFont(item.family);
                              onClose();
                            }}
                            className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                              isActive
                                ? "bg-brand text-white"
                                : "border border-border bg-surface2 text-ink hover:border-brand hover:bg-brand hover:text-white"
                            }`}
                          >
                            {isActive && <Check size={13} />}
                            <span>{isActive ? "Sedang Dipakai" : actionLabel}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
