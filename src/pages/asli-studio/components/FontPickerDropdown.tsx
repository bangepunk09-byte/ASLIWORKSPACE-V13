import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronDown,
  HardDrive,
  Library,
  Loader2,
  Search,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import HoldToConfirmButton from "../../../components/ui/HoldToConfirmButton";
import {
  STUDIO_FONT_LIBRARY,
  discoverLocalDeviceFonts,
  ensureStudioFontLoaded,
  getCachedLocalDeviceFonts,
  getStudioFontEntry,
  isLocalFontAccessSupported,
  loadFavoriteFonts,
  toggleFavoriteFont,
} from "../fontLibrary";
import {
  installCustomFontFile,
  loadInstalledCustomFonts,
  removeCustomFont,
  type InstalledCustomFont,
} from "../customFontsStore";
import FontLibraryModal from "./FontLibraryModal";

export interface FontPickerDropdownProps {
  value: string;
  onChange: (fontFamily: string) => void;
  className?: string;
  ariaLabel?: string;
}

type DropdownSourceFilter =
  | "all"
  | "fontshare"
  | "open_foundry"
  | "google"
  | "system"
  | "local_device"
  | "custom"
  | "favorites";

const FILTER_OPTIONS: Array<{ id: DropdownSourceFilter; label: string }> = [
  { id: "all", label: "Semua" },
  { id: "fontshare", label: "Fontshare" },
  { id: "open_foundry", label: "Foundry" },
  { id: "google", label: "Google" },
  { id: "system", label: "Sistem" },
  { id: "local_device", label: "Komputer" },
  { id: "custom", label: "Custom" },
  { id: "favorites", label: "Favorit" },
];

export default function FontPickerDropdown({
  value,
  onChange,
  className = "",
  ariaLabel,
}: FontPickerDropdownProps) {
  const [open, setOpen] = useState(false);
  const [libraryModalOpen, setLibraryModalOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<DropdownSourceFilter>("all");
  const [customFonts, setCustomFonts] = useState<InstalledCustomFont[]>([]);
  const [localFonts, setLocalFonts] = useState<string[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [installing, setInstalling] = useState(false);
  const [scanningLocal, setScanningLocal] = useState(false);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 288,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (value) ensureStudioFontLoaded(value);
  }, [value]);

  useEffect(() => {
    let active = true;
    const sync = () => {
      void loadInstalledCustomFonts().then((list) => {
        if (active) setCustomFonts(list);
      });
      if (active) {
        setFavorites(loadFavoriteFonts());
        setLocalFonts(getCachedLocalDeviceFonts());
      }
    };
    sync();
    window.addEventListener("aslistudio:fonts-changed", sync);
    return () => {
      active = false;
      window.removeEventListener("aslistudio:fonts-changed", sync);
    };
  }, []);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuWidth = Math.max(288, rect.width);
    const menuHeight = 420;
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const top =
      spaceBelow >= menuHeight || spaceBelow >= 230
        ? rect.bottom + 6
        : Math.max(12, rect.top - menuHeight - 6);
    const left = Math.max(12, Math.min(window.innerWidth - menuWidth - 12, rect.right - menuWidth));
    setPopoverPos({ top, left, width: menuWidth });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const timer = setTimeout(() => searchRef.current?.focus(), 30);

    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onResize = () => updatePosition();

    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onResize, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onResize, true);
    };
  }, [open]);

  const q = query.trim().toLowerCase();
  const favSet = useMemo(() => new Set(favorites.map((x) => x.toLowerCase())), [favorites]);

  const filteredCustom = useMemo(() => {
    if (
      sourceFilter !== "all" &&
      sourceFilter !== "custom" &&
      sourceFilter !== "favorites"
    ) {
      return [];
    }
    return customFonts.filter((f) => {
      if (sourceFilter === "favorites" && !favSet.has(f.family.toLowerCase())) return false;
      return !q || f.family.toLowerCase().includes(q);
    });
  }, [customFonts, sourceFilter, favSet, q]);

  const filteredBuiltin = useMemo(() => {
    if (sourceFilter === "custom" || sourceFilter === "local_device") return [];
    return STUDIO_FONT_LIBRARY.filter((entry) => {
      if (sourceFilter === "favorites") {
        if (!favSet.has(entry.family.toLowerCase())) return false;
      } else if (sourceFilter !== "all" && entry.source !== sourceFilter) {
        return false;
      }
      if (!q) return true;
      return (
        entry.family.toLowerCase().includes(q) ||
        entry.sourceLabel.toLowerCase().includes(q)
      );
    });
  }, [sourceFilter, favSet, q]);

  const filteredLocal = useMemo(() => {
    if (
      sourceFilter !== "all" &&
      sourceFilter !== "local_device" &&
      sourceFilter !== "favorites"
    ) {
      return [];
    }
    return localFonts.filter((fam) => {
      if (sourceFilter === "favorites" && !favSet.has(fam.toLowerCase())) return false;
      return !q || fam.toLowerCase().includes(q);
    });
  }, [localFonts, sourceFilter, favSet, q]);

  const selectFont = (family: string) => {
    ensureStudioFontLoaded(family);
    onChange(family);
    setOpen(false);
  };

  const handleInstallFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setInstalling(true);
    try {
      let lastFamily = "";
      for (const file of Array.from(files)) {
        const installed = await installCustomFontFile(file);
        lastFamily = installed.family;
      }
      const nextList = await loadInstalledCustomFonts();
      setCustomFonts(nextList);
      if (lastFamily) {
        onChange(lastFamily);
        toast.success(`Font "${lastFamily}" berhasil diinstal & diterapkan`);
      }
    } catch (err: any) {
      toast.error(err?.message || "Gagal menginstal font.");
    } finally {
      setInstalling(false);
    }
  };

  const handleLoadLocalDeviceFonts = async () => {
    if (!isLocalFontAccessSupported()) {
      toast.info("Browser belum mendukung akses font komputer. Gunakan Instal Font (.ttf/.otf/.woff2).");
      return;
    }
    setScanningLocal(true);
    try {
      const res = await discoverLocalDeviceFonts();
      setLocalFonts(res.families);
      if (res.status === "granted") {
        setSourceFilter("local_device");
        toast.success(`${res.families.length} font komputer dimuat`);
      } else if (res.status === "denied") {
        toast.error("Izin akses font lokal ditolak.");
      }
    } finally {
      setScanningLocal(false);
    }
  };

  const handleDeleteCustom = async (font: InstalledCustomFont) => {
    await removeCustomFont(font.id);
    setCustomFonts((prev) => prev.filter((f) => f.id !== font.id));
    if (value === font.family) {
      onChange("DM Sans");
    }
    toast.success(`Font "${font.family}" dihapus`);
  };

  const activeMeta = getStudioFontEntry(value || "DM Sans");
  const totalEmpty =
    filteredCustom.length === 0 && filteredBuiltin.length === 0 && filteredLocal.length === 0;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={ariaLabel || "Pilih Font Family"}
        title={activeMeta ? `${activeMeta.family} (${activeMeta.sourceLabel})` : value}
        className={`flex h-9 w-full items-center justify-between gap-2 rounded-full border border-border bg-surface px-3.5 text-left text-xs text-ink transition-colors hover:border-brand/50 cursor-pointer ${className}`}
      >
        <span
          className="min-w-0 flex-1 truncate text-[13px] font-medium"
          style={{ fontFamily: `"${value || "DM Sans"}", sans-serif` }}
        >
          {value || "DM Sans"}
        </span>
        <ChevronDown
          size={14}
          className={`shrink-0 text-sub transition-transform duration-150 ${open ? "rotate-180 text-brand" : ""}`}
        />
      </button>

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

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            style={{
              position: "fixed",
              top: popoverPos.top,
              left: popoverPos.left,
              width: popoverPos.width,
              zIndex: 9999,
            }}
            className="animate-popover-enter flex max-h-[430px] flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl"
          >
            {/* Search & Action Header */}
            <div className="space-y-2 border-b border-border bg-surface p-2.5">
              <div className="relative">
                <Search size={13} className="pointer-events-none absolute left-3 top-2.5 text-sub" />
                <input
                  ref={searchRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Cari font (Fontshare, Foundry, Google, Lokal)..."
                  className="h-8 w-full rounded-full border border-border bg-surface2 pl-8 pr-3 text-xs text-ink placeholder:text-sub outline-none focus:border-brand"
                />
              </div>

              {/* Source filter strip */}
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar">
                {FILTER_OPTIONS.map((opt) => {
                  const active = sourceFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSourceFilter(opt.id)}
                      className={`h-6 shrink-0 whitespace-nowrap rounded-full px-2.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                        active
                          ? "bg-ink text-surface"
                          : "bg-surface2 text-sub hover:text-ink"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={installing}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex h-8 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-dashed border-brand/50 bg-brand/8 px-2.5 text-[11px] font-semibold text-brand transition-colors hover:bg-brand hover:text-white disabled:opacity-50 cursor-pointer"
                >
                  {installing ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
                  <span>{installing ? "Menginstal..." : "Instal Font"}</span>
                </button>
                <button
                  type="button"
                  disabled={scanningLocal}
                  onClick={() => void handleLoadLocalDeviceFonts()}
                  title="Muat font dari komputer Anda"
                  className="flex h-8 items-center justify-center gap-1 whitespace-nowrap rounded-full border border-border bg-surface2 px-2.5 text-[11px] font-semibold text-ink transition-colors hover:border-brand/50 disabled:opacity-50 cursor-pointer"
                >
                  {scanningLocal ? <Loader2 size={12} className="animate-spin" /> : <HardDrive size={12} />}
                  <span>Komputer</span>
                </button>
              </div>
            </div>

            {/* Font List */}
            <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
              {filteredCustom.length > 0 && (
                <div className="mb-1.5">
                  <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-sub">
                    Font Terinstal ({filteredCustom.length})
                  </div>
                  {filteredCustom.map((font) => {
                    const active = value === font.family;
                    const isFav = favSet.has(font.family.toLowerCase());
                    return (
                      <div
                        key={font.id}
                        role="option"
                        aria-selected={active}
                        onClick={() => selectFont(font.family)}
                        className={`group flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors cursor-pointer ${
                          active ? "bg-brand/12 text-brand" : "text-ink hover:bg-surface2"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div
                            className="truncate text-[14px] leading-snug"
                            style={{ fontFamily: `"${font.family}", sans-serif` }}
                          >
                            {font.family}
                          </div>
                          <div className="text-[10px] text-sub">Custom Upload</div>
                        </div>
                        <div
                          className="flex shrink-0 items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {active && <Check size={14} className="text-brand" />}
                          <button
                            type="button"
                            onClick={() => setFavorites(toggleFavoriteFont(font.family))}
                            className={`flex h-6 w-6 items-center justify-center rounded-full cursor-pointer ${
                              isFav ? "text-amber-500" : "hidden text-sub hover:text-amber-500 group-hover:flex"
                            }`}
                            title={isFav ? "Hapus dari Favorit" : "Favorit"}
                          >
                            <Star size={12} fill={isFav ? "currentColor" : "none"} />
                          </button>
                          <HoldToConfirmButton
                            variant="icon"
                            tone="danger"
                            holdDurationMs={750}
                            ringSize={24}
                            title="Tahan untuk menghapus font"
                            ariaLabel={`Hapus font ${font.family}`}
                            onConfirm={() => handleDeleteCustom(font)}
                            className="text-sub hover:text-rose-500"
                          >
                            <Trash2 size={12} />
                          </HoldToConfirmButton>
                        </div>
                      </div>
                    );
                  })}
                  <div className="my-1.5 h-px bg-border" />
                </div>
              )}

              {totalEmpty ? (
                <div className="py-6 text-center text-xs text-sub">Font tidak ditemukan</div>
              ) : (
                <>
                  {filteredBuiltin.map((entry) => {
                    const active = value === entry.family;
                    const isFav = favSet.has(entry.family.toLowerCase());
                    return (
                      <div
                        key={`${entry.source}:${entry.family}`}
                        role="option"
                        aria-selected={active}
                        onMouseEnter={() => ensureStudioFontLoaded(entry.family)}
                        onClick={() => selectFont(entry.family)}
                        className={`group flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors cursor-pointer ${
                          active ? "bg-brand/12 text-brand" : "text-ink hover:bg-surface2"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div
                            className="truncate text-[14px] leading-snug"
                            style={{ fontFamily: `"${entry.family}", sans-serif` }}
                          >
                            {entry.family}
                          </div>
                          <div className="text-[10px] text-sub">{entry.sourceLabel}</div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFavorites(toggleFavoriteFont(entry.family));
                            }}
                            className={`flex h-6 w-6 items-center justify-center rounded-full cursor-pointer ${
                              isFav ? "text-amber-500" : "hidden text-sub hover:text-amber-500 group-hover:flex"
                            }`}
                            title={isFav ? "Hapus dari Favorit" : "Favorit"}
                          >
                            <Star size={12} fill={isFav ? "currentColor" : "none"} />
                          </button>
                          <span
                            className="text-[11px] text-sub"
                            style={{ fontFamily: `"${entry.family}", sans-serif` }}
                          >
                            Aa
                          </span>
                          {active && <Check size={14} className="text-brand" />}
                        </div>
                      </div>
                    );
                  })}

                  {filteredLocal.length > 0 && (
                    <div className="mt-1.5">
                      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-sub">
                        Font Komputer Anda ({filteredLocal.length})
                      </div>
                      {filteredLocal.map((fam) => {
                        const active = value === fam;
                        const isFav = favSet.has(fam.toLowerCase());
                        return (
                          <div
                            key={`local:${fam}`}
                            role="option"
                            aria-selected={active}
                            onClick={() => selectFont(fam)}
                            className={`group flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors cursor-pointer ${
                              active ? "bg-brand/12 text-brand" : "text-ink hover:bg-surface2"
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div
                                className="truncate text-[14px] leading-snug"
                                style={{ fontFamily: `"${fam}", sans-serif` }}
                              >
                                {fam}
                              </div>
                              <div className="text-[10px] text-sub">Komputer Saya</div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setFavorites(toggleFavoriteFont(fam));
                                }}
                                className={`flex h-6 w-6 items-center justify-center rounded-full cursor-pointer ${
                                  isFav ? "text-amber-500" : "hidden text-sub hover:text-amber-500 group-hover:flex"
                                }`}
                                title={isFav ? "Hapus dari Favorit" : "Favorit"}
                              >
                                <Star size={12} fill={isFav ? "currentColor" : "none"} />
                              </button>
                              {active && <Check size={14} className="text-brand" />}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Footer: Full Library Modal Launcher */}
            <div className="border-t border-border bg-surface p-2">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setLibraryModalOpen(true);
                }}
                className="flex h-8 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-surface2 text-xs font-semibold text-ink transition-colors hover:border-brand/50 hover:text-brand cursor-pointer"
              >
                <Library size={13} />
                <span>Buka Font Library Lengkap</span>
              </button>
            </div>
          </div>,
          document.body
        )}

      <FontLibraryModal
        open={libraryModalOpen}
        onClose={() => setLibraryModalOpen(false)}
        selectedFont={value}
        onSelectFont={(family) => {
          ensureStudioFontLoaded(family);
          onChange(family);
        }}
        actionLabel="Terapkan Font"
      />
    </>
  );
}
