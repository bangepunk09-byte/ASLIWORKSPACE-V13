import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Loader2, Search, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { STUDIO_FONTS } from "../studioTypes";
import {
  installCustomFontFile,
  loadInstalledCustomFonts,
  removeCustomFont,
  type InstalledCustomFont,
} from "../customFontsStore";

export interface FontPickerDropdownProps {
  value: string;
  onChange: (fontFamily: string) => void;
  className?: string;
  ariaLabel?: string;
}

export default function FontPickerDropdown({
  value,
  onChange,
  className = "",
  ariaLabel,
}: FontPickerDropdownProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [customFonts, setCustomFonts] = useState<InstalledCustomFont[]>([]);
  const [installing, setInstalling] = useState(false);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 260,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    const sync = () => {
      void loadInstalledCustomFonts().then((list) => {
        if (active) setCustomFonts(list);
      });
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
    const menuWidth = Math.max(256, rect.width);
    const menuHeight = 360;
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const top =
      spaceBelow >= menuHeight || spaceBelow >= 220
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

  const filteredCustom = useMemo(
    () => customFonts.filter((f) => !q || f.family.toLowerCase().includes(q)),
    [customFonts, q]
  );

  const filteredBuiltin = useMemo(
    () => STUDIO_FONTS.filter((f) => !q || f.toLowerCase().includes(q)),
    [q]
  );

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

  const handleDeleteCustom = async (e: React.MouseEvent, font: InstalledCustomFont) => {
    e.stopPropagation();
    await removeCustomFont(font.id);
    setCustomFonts((prev) => prev.filter((f) => f.id !== font.id));
    if (value === font.family) {
      onChange("DM Sans");
    }
    toast.success(`Font "${font.family}" dihapus`);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={ariaLabel || "Pilih Font Family"}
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
            className="animate-popover-enter flex max-h-[370px] flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl"
          >
            {/* Search & Install Font Header */}
            <div className="space-y-2 border-b border-border bg-surface p-2.5">
              <div className="relative">
                <Search size={13} className="pointer-events-none absolute left-3 top-2.5 text-sub" />
                <input
                  ref={searchRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Cari font..."
                  className="h-8 w-full rounded-full border border-border bg-surface2 pl-8 pr-3 text-xs text-ink placeholder:text-sub outline-none focus:border-brand"
                />
              </div>

              <button
                type="button"
                disabled={installing}
                onClick={() => fileInputRef.current?.click()}
                className="flex h-8 w-full items-center justify-center gap-1.5 rounded-full border border-dashed border-brand/50 bg-brand/8 px-3 text-[11px] font-semibold text-brand transition-colors hover:bg-brand hover:text-white disabled:opacity-50 cursor-pointer"
              >
                {installing ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                <span>{installing ? "Menginstal Font..." : "Instal Font (.ttf / .otf / .woff2)"}</span>
              </button>
            </div>

            {/* Font List with Live Typeface Preview */}
            <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
              {filteredCustom.length > 0 && (
                <div className="mb-1.5">
                  <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-sub">
                    Font Terinstal ({filteredCustom.length})
                  </div>
                  {filteredCustom.map((font) => {
                    const active = value === font.family;
                    return (
                      <div
                        key={font.id}
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          onChange(font.family);
                          setOpen(false);
                        }}
                        className={`group flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors cursor-pointer ${
                          active
                            ? "bg-brand/12 text-brand"
                            : "text-ink hover:bg-surface2"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div
                            className="truncate text-[14px] leading-snug"
                            style={{ fontFamily: `"${font.family}", sans-serif` }}
                          >
                            {font.family}
                          </div>
                          <div className="text-[10px] text-sub">Custom Font</div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {active && <Check size={14} className="text-brand" />}
                          <button
                            type="button"
                            onClick={(e) => void handleDeleteCustom(e, font)}
                            className="hidden h-6 w-6 items-center justify-center rounded-full text-sub hover:bg-surface hover:text-rose-500 group-hover:flex cursor-pointer"
                            title="Hapus font terinstal"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  <div className="my-1.5 h-px bg-border" />
                </div>
              )}

              {filteredBuiltin.length === 0 && filteredCustom.length === 0 ? (
                <div className="py-6 text-center text-xs text-sub">Font tidak ditemukan</div>
              ) : (
                filteredBuiltin.map((font) => {
                  const active = value === font;
                  return (
                    <button
                      key={font}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        onChange(font);
                        setOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors cursor-pointer ${
                        active
                          ? "bg-brand/12 text-brand"
                          : "text-ink hover:bg-surface2"
                      }`}
                    >
                      <span
                        className="min-w-0 flex-1 truncate text-[15px] leading-snug"
                        style={{ fontFamily: `"${font}", sans-serif` }}
                      >
                        {font}
                      </span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span
                          className="text-[11px] text-sub"
                          style={{ fontFamily: `"${font}", sans-serif` }}
                        >
                          Aa
                        </span>
                        {active && <Check size={14} className="text-brand" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
