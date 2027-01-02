import React, { useEffect, useMemo, useRef, useState } from "react";
import DOMPurify from "dompurify";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Download,
  FilePlus2,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Plus,
  Quote,
  Strikethrough,
  Table2,
  Trash2,
  Underline,
} from "lucide-react";
import { AppSelect } from "../../../components/ui/select";
import {
  isSafeLinkUrl,
  uid,
  type DocumentProjectData,
  type StudioAsset,
} from "../studioTypes";
import FontPickerDropdown from "../components/FontPickerDropdown";
import { ensureStudioFontLoaded } from "../fontLibrary";
import {
  exportDocumentToDocx,
  exportDocumentToHtml,
  exportDocumentToPdf,
} from "../studioExporters";

export interface DocumentEditorProps {
  data: DocumentProjectData;
  onChange: (next: DocumentProjectData) => void;
  onUploadAsset: (file: File) => Promise<StudioAsset | null>;
  projectName: string;
  onExportLogged: (format: string, detail: string) => void;
  exportModalOpen: boolean;
  onCloseExportModal: () => void;
}

const PAGE_DIMS: Record<DocumentProjectData["pageSize"], { w: number; h: number }> = {
  A4: { w: 794, h: 1123 },
  Letter: { w: 816, h: 1056 },
  A3: { w: 1123, h: 1587 },
};

function sanitizeDocHtml(raw: string): string {
  return DOMPurify.sanitize(raw || "", {
    ALLOWED_URI_REGEXP: /^(?:https?|mailto|\/api\/files\/|\/assets\/):?/i,
  });
}

export default function DocumentEditor({
  data,
  onChange,
  onUploadAsset,
  projectName,
  onExportLogged,
  exportModalOpen,
  onCloseExportModal,
}: DocumentEditorProps) {
  const [activePageId, setActivePageId] = useState<string>(data.pages[0]?.id || "pg_1");
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("https://");
  const [linkLabel, setLinkLabel] = useState("");
  const [linkError, setLinkError] = useState("");
  const [exporting, setExporting] = useState(false);

  const pageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const imgInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!data.pages.some((p) => p.id === activePageId) && data.pages[0]) {
      setActivePageId(data.pages[0].id);
    }
  }, [data.pages, activePageId]);

  useEffect(() => {
    if (data.defaultFont) {
      ensureStudioFontLoaded(data.defaultFont);
    }
  }, [data.defaultFont]);

  // Extract Document Outline (H1/H2/H3) & Word/Char Stats
  const { outline, wordCount, charCount } = useMemo(() => {
    const items: Array<{ pageId: string; pageNum: number; level: number; text: string }> = [];
    let words = 0;
    let chars = 0;
    data.pages.forEach((pg, idx) => {
      const div = document.createElement("div");
      div.innerHTML = sanitizeDocHtml(pg.html);
      const txt = (div.textContent || "").trim();
      chars += txt.length;
      words += txt ? txt.split(/\s+/).length : 0;
      div.querySelectorAll("h1, h2, h3").forEach((h) => {
        const t = (h.textContent || "").trim();
        if (t) {
          items.push({
            pageId: pg.id,
            pageNum: idx + 1,
            level: Number(h.tagName.slice(1)),
            text: t,
          });
        }
      });
    });
    return { outline: items, wordCount: words, charCount: chars };
  }, [data.pages]);

  const syncPageHtml = (pageId: string) => {
    const el = pageRefs.current[pageId];
    if (!el) return;
    const clean = sanitizeDocHtml(el.innerHTML);
    onChange({
      ...data,
      pages: data.pages.map((p) => (p.id === pageId ? { ...p, html: clean } : p)),
    });
  };

  const execCmd = (cmd: string, val?: string) => {
    const el = pageRefs.current[activePageId];
    if (el) el.focus();
    try {
      document.execCommand(cmd, false, val);
    } catch {}
    syncPageHtml(activePageId);
  };

  const insertHtmlAtCursor = (htmlSnippet: string) => {
    const clean = sanitizeDocHtml(htmlSnippet);
    execCmd("insertHTML", clean);
  };

  const handleInsertTable = () => {
    insertHtmlAtCursor(
      `<table style="width:100%;border-collapse:collapse;margin:12px 0;">
        <thead><tr style="background:#0F172A;color:#FFFFFF;"><th style="padding:8px;border:1px solid #CBD5E1;text-align:left;">Kolom 1</th><th style="padding:8px;border:1px solid #CBD5E1;text-align:left;">Kolom 2</th><th style="padding:8px;border:1px solid #CBD5E1;text-align:left;">Kolom 3</th></tr></thead>
        <tbody><tr><td style="padding:8px;border:1px solid #CBD5E1;">Isi data</td><td style="padding:8px;border:1px solid #CBD5E1;">Isi data</td><td style="padding:8px;border:1px solid #CBD5E1;">Isi data</td></tr></tbody>
      </table><p><br/></p>`
    );
  };

  const handleInsertCallout = () => {
    insertHtmlAtCursor(
      `<blockquote style="border-left:4px solid #FF5364;background:#F8FAFC;padding:12px 16px;margin:12px 0;border-radius:6px;color:#334155;"><strong>Catatan Penting:</strong> Tulis ringkasan atau highlight informasi di sini.</blockquote><p><br/></p>`
    );
  };

  const handleConfirmLink = () => {
    if (!isSafeLinkUrl(linkUrl)) {
      setLinkError("URL wajib diawali https://, http://, atau mailto:");
      return;
    }
    const label = (linkLabel || linkUrl).replace(/[<>]/g, "");
    insertHtmlAtCursor(
      `<a href="${linkUrl.trim()}" target="_blank" rel="noopener noreferrer" style="color:#FF5364;text-decoration:underline;">${label}</a>`
    );
    setLinkDialogOpen(false);
    setLinkUrl("https://");
    setLinkLabel("");
    setLinkError("");
  };

  const baseDims = PAGE_DIMS[data.pageSize] || PAGE_DIMS.A4;
  const pageW = data.orientation === "landscape" ? baseDims.h : baseDims.w;
  const pageH = data.orientation === "landscape" ? baseDims.w : baseDims.h;

  return (
    <div className="flex h-full min-h-0 flex-1 overflow-hidden bg-[#F5F7FB] dark:bg-[#0D121D]">
      {/* 1. LEFT DOCUMENT OUTLINE */}
      <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-[#151C2C]">
        <div className="flex h-10 items-center justify-between border-b border-slate-200 px-3 dark:border-slate-800">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Outline Dokumen</span>
          <button
            type="button"
            onClick={() => {
              const pg = { id: uid("pg"), html: "<h2>Halaman Baru</h2><p>Mulai menulis di sini...</p>" };
              onChange({ ...data, pages: [...data.pages, pg] });
              setActivePageId(pg.id);
            }}
            className="inline-flex h-6 items-center gap-1 rounded bg-[#0F172A] px-2 text-[10px] font-semibold text-white dark:bg-[#FF5364] cursor-pointer"
          >
            <Plus size={11} /> Halaman
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-1 text-xs">
          {outline.length === 0 ? (
            <p className="p-3 text-center text-[11px] text-slate-400">
              Tambahkan Heading (H1/H2/H3) agar daftar isi muncul otomatis.
            </p>
          ) : (
            outline.map((item, idx) => (
              <button
                key={`${item.pageId}_${idx}`}
                type="button"
                onClick={() => {
                  setActivePageId(item.pageId);
                  pageRefs.current[item.pageId]?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                style={{ paddingLeft: `${8 + (item.level - 1) * 12}px` }}
                className="flex w-full items-center justify-between rounded-lg py-1.5 pr-2 text-left text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              >
                <span className={`truncate ${item.level === 1 ? "font-bold" : "font-medium"}`}>{item.text}</span>
                <span className="ml-2 font-mono text-[10px] text-slate-400">p.{item.pageNum}</span>
              </button>
            ))
          )}
        </div>

        <div className="border-t border-slate-200 p-3 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <div className="flex justify-between font-mono tabular-nums">
            <span>Halaman:</span>
            <strong>{data.pages.length}</strong>
          </div>
          <div className="flex justify-between font-mono tabular-nums">
            <span>Kata:</span>
            <strong>{wordCount}</strong>
          </div>
          <div className="flex justify-between font-mono tabular-nums">
            <span>Karakter:</span>
            <strong>{charCount}</strong>
          </div>
        </div>
      </aside>

      {/* 2. CENTER RICH DOCUMENT CANVAS */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Rich Formatting Toolbar */}
        <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-[#151C2C]">
          <FontPickerDropdown
            value={data.defaultFont}
            onChange={(v) => {
              ensureStudioFontLoaded(v);
              onChange({ ...data, defaultFont: v });
              execCmd("fontName", v);
            }}
            className="!h-7 w-44 text-xs"
            ariaLabel="Font Dokumen"
          />
          <div className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-700" />
          <button type="button" onClick={() => execCmd("formatBlock", "H1")} className="flex h-7 w-7 items-center justify-center rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title="Heading 1"><Heading1 size={14} /></button>
          <button type="button" onClick={() => execCmd("formatBlock", "H2")} className="flex h-7 w-7 items-center justify-center rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title="Heading 2"><Heading2 size={14} /></button>
          <button type="button" onClick={() => execCmd("formatBlock", "H3")} className="flex h-7 w-7 items-center justify-center rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title="Heading 3"><Heading3 size={14} /></button>
          <div className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-700" />
          <button type="button" onClick={() => execCmd("bold")} className="flex h-7 w-7 items-center justify-center rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title="Bold"><Bold size={13} /></button>
          <button type="button" onClick={() => execCmd("italic")} className="flex h-7 w-7 items-center justify-center rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title="Italic"><Italic size={13} /></button>
          <button type="button" onClick={() => execCmd("underline")} className="flex h-7 w-7 items-center justify-center rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title="Underline"><Underline size={13} /></button>
          <button type="button" onClick={() => execCmd("strikeThrough")} className="flex h-7 w-7 items-center justify-center rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title="Strikethrough"><Strikethrough size={13} /></button>
          <input
            type="color"
            defaultValue="#0F172A"
            onChange={(e) => execCmd("foreColor", e.target.value)}
            className="h-6 w-6 cursor-pointer rounded border border-slate-200"
            title="Warna Teks"
          />
          <div className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-700" />
          <button type="button" onClick={() => execCmd("justifyLeft")} className="flex h-7 w-7 items-center justify-center rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title="Rata Kiri"><AlignLeft size={13} /></button>
          <button type="button" onClick={() => execCmd("justifyCenter")} className="flex h-7 w-7 items-center justify-center rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title="Rata Tengah"><AlignCenter size={13} /></button>
          <button type="button" onClick={() => execCmd("justifyRight")} className="flex h-7 w-7 items-center justify-center rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title="Rata Kanan"><AlignRight size={13} /></button>
          <button type="button" onClick={() => execCmd("justifyFull")} className="flex h-7 w-7 items-center justify-center rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title="Rata Kanan-Kiri"><AlignJustify size={13} /></button>
          <div className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-700" />
          <button type="button" onClick={() => execCmd("insertUnorderedList")} className="flex h-7 w-7 items-center justify-center rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title="Bullet List"><List size={13} /></button>
          <button type="button" onClick={() => execCmd("insertOrderedList")} className="flex h-7 w-7 items-center justify-center rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title="Numbered List"><ListOrdered size={13} /></button>
          <div className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-700" />
          <button type="button" onClick={handleInsertTable} className="inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><Table2 size={12} /> Tabel</button>
          <button type="button" onClick={handleInsertCallout} className="inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><Quote size={12} /> Callout</button>
          <button type="button" onClick={() => setLinkDialogOpen(true)} className="inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><Link2 size={12} /> Tautan</button>
          <button type="button" onClick={() => imgInputRef.current?.click()} className="inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><ImageIcon size={12} /> Gambar</button>
          <input
            ref={imgInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              const up = await onUploadAsset(f);
              if (up?.url) {
                insertHtmlAtCursor(`<p><img src="${up.url}" alt="${up.name}" style="max-width:100%;border-radius:8px;margin:10px 0;" /></p>`);
              }
            }}
          />
        </div>

        {/* Paginated Paper Viewport */}
        <div className="flex-1 overflow-y-auto bg-[#ECEFF5] px-6 py-8 dark:bg-[#0A0F1A]">
          <div className="mx-auto flex flex-col items-center gap-8">
            {data.pages.map((pg, idx) => (
              <div
                key={pg.id}
                onClick={() => setActivePageId(pg.id)}
                style={{
                  width: pageW,
                  minHeight: pageH,
                  padding: `${data.margins.top}px ${data.margins.right}px ${data.margins.bottom}px ${data.margins.left}px`,
                  fontFamily: `"${data.defaultFont}", "DM Sans", sans-serif`,
                  fontSize: `${data.defaultFontSize}px`,
                }}
                className={`relative flex flex-col rounded-md bg-white text-slate-900 shadow-lg ring-1 transition-shadow ${
                  activePageId === pg.id ? "ring-2 ring-[#FF5364]" : "ring-slate-300"
                }`}
              >
                {/* Header */}
                {data.headerText && (
                  <div className="mb-5 flex items-center justify-between border-b border-slate-200 pb-2 text-[11px] font-medium text-slate-400">
                    <span>{data.headerText}</span>
                    {data.pages.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onChange({ ...data, pages: data.pages.filter((p) => p.id !== pg.id) });
                        }}
                        className="text-rose-400 hover:text-rose-600 cursor-pointer"
                        title="Hapus Halaman Ini"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                )}

                {/* Editable Rich Body */}
                <div
                  ref={(el) => {
                    pageRefs.current[pg.id] = el;
                  }}
                  contentEditable
                  suppressContentEditableWarning
                  onFocus={() => setActivePageId(pg.id)}
                  onBlur={() => syncPageHtml(pg.id)}
                  dangerouslySetInnerHTML={{ __html: sanitizeDocHtml(pg.html) }}
                  className="flex-1 outline-none leading-relaxed [&_h1]:mb-3 [&_h1]:text-3xl [&_h1]:font-bold [&_h1]:text-slate-900 [&_h2]:mt-5 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-slate-900 [&_h3]:mt-4 [&_h3]:mb-1.5 [&_h3]:text-base [&_h3]:font-bold [&_p]:mb-3 [&_ul]:mb-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:mb-3 [&_ol]:list-decimal [&_ol]:pl-6"
                />

                {/* Footer & Auto Page Number */}
                {(data.footerText || data.showPageNumbers) && (
                  <div className="mt-8 flex items-center justify-between border-t border-slate-200 pt-2.5 text-[11px] text-slate-400">
                    <span>{data.footerText}</span>
                    {data.showPageNumbers && (
                      <span className="font-mono tabular-nums">
                        Halaman {idx + 1} dari {data.pages.length}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))}

            <button
              type="button"
              onClick={() => {
                const pg = { id: uid("pg"), html: "<h2>Bagian Lanjutan</h2><p>Ketik konten halaman baru di sini...</p>" };
                onChange({ ...data, pages: [...data.pages, pg] });
                setActivePageId(pg.id);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-400 bg-white/80 px-4 py-2 text-xs font-semibold text-slate-600 hover:border-[#FF5364] hover:text-[#FF5364] dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
            >
              <FilePlus2 size={14} /> Tambah Page Break / Halaman Baru
            </button>
          </div>
        </div>
      </div>

      {/* 3. RIGHT PAGE SETUP INSPECTOR */}
      <aside className="flex w-68 shrink-0 flex-col border-l border-slate-200 bg-white dark:border-slate-800 dark:bg-[#151C2C]">
        <div className="flex h-10 items-center border-b border-slate-200 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:border-slate-800">
          Pengaturan Halaman
        </div>
        <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-slate-500">Ukuran Kertas</label>
            <AppSelect
              value={data.pageSize}
              onValueChange={(v) => onChange({ ...data, pageSize: v as any })}
              options={[
                { value: "A4", label: "A4 (210 × 297 mm)" },
                { value: "Letter", label: "US Letter (8.5 × 11 in)" },
                { value: "A3", label: "A3 (297 × 420 mm)" },
              ]}
              className="h-8 w-full text-xs"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-slate-500">Orientasi</label>
            <div className="grid grid-cols-2 gap-1.5">
              {(["portrait", "landscape"] as const).map((ori) => (
                <button
                  key={ori}
                  type="button"
                  onClick={() => onChange({ ...data, orientation: ori })}
                  className={`h-8 rounded-lg border text-xs font-semibold capitalize cursor-pointer ${
                    data.orientation === ori
                      ? "border-[#FF5364] bg-[#FF5364]/10 text-[#FF5364]"
                      : "border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                  }`}
                >
                  {ori}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px] text-slate-500">
              <span>Margin Halaman</span>
              <span className="font-mono">{data.margins.top}px</span>
            </div>
            <input
              type="range"
              min={28}
              max={110}
              value={data.margins.top}
              onChange={(e) => {
                const m = Number(e.target.value);
                onChange({ ...data, margins: { top: m, right: m, bottom: m, left: m } });
              }}
              className="w-full accent-[#FF5364]"
            />
          </div>
          <div className="space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
            <label className="text-[11px] font-semibold text-slate-500">Header Halaman</label>
            <input
              value={data.headerText}
              onChange={(e) => onChange({ ...data, headerText: e.target.value })}
              className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <label className="mt-2 block text-[11px] font-semibold text-slate-500">Footer Halaman</label>
            <input
              value={data.footerText}
              onChange={(e) => onChange({ ...data, footerText: e.target.value })}
              className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <label className="mt-2 flex items-center justify-between pt-1 cursor-pointer">
              <span className="font-medium text-slate-600 dark:text-slate-300">Nomor Halaman Otomatis</span>
              <input
                type="checkbox"
                checked={data.showPageNumbers}
                onChange={(e) => onChange({ ...data, showPageNumbers: e.target.checked })}
                className="accent-[#FF5364]"
              />
            </label>
          </div>
        </div>
      </aside>

      {/* HYPERLINK DIALOG (VALIDATED URL) */}
      {linkDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-[#151C2C]">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Sisipkan Tautan</h3>
            <div className="mt-3 space-y-2.5 text-xs">
              <input
                value={linkLabel}
                onChange={(e) => setLinkLabel(e.target.value)}
                placeholder="Teks tautan (opsional)"
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 dark:border-slate-700 dark:bg-slate-900"
              />
              <input
                value={linkUrl}
                onChange={(e) => {
                  setLinkUrl(e.target.value);
                  setLinkError("");
                }}
                placeholder="https://example.com"
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono dark:border-slate-700 dark:bg-slate-900"
              />
              {linkError && <p className="text-[11px] font-semibold text-rose-500">{linkError}</p>}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setLinkDialogOpen(false)} className="h-8 rounded-lg border border-slate-200 px-3 text-xs font-semibold dark:border-slate-700 cursor-pointer">
                Batal
              </button>
              <button type="button" onClick={handleConfirmLink} className="h-8 rounded-lg bg-[#FF5364] px-3.5 text-xs font-bold text-white cursor-pointer">
                Sisipkan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EXPORT DOCUMENT MODAL */}
      {exportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-[#151C2C]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Ekspor Dokumen</h3>
              <button type="button" onClick={onCloseExportModal} className="text-xs text-slate-400 cursor-pointer">
                Tutup
              </button>
            </div>
            <div className="mt-4 space-y-2.5 text-xs">
              <button
                type="button"
                disabled={exporting}
                onClick={async () => {
                  setExporting(true);
                  try {
                    await exportDocumentToPdf(data, projectName);
                    onExportLogged("PDF", `${data.pages.length} halaman ${data.pageSize}`);
                    onCloseExportModal();
                  } finally {
                    setExporting(false);
                  }
                }}
                className="flex w-full items-center justify-between rounded-xl border border-slate-200 p-3 text-left hover:border-[#FF5364] dark:border-slate-700 cursor-pointer"
              >
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">PDF Dokumen ({data.pageSize})</div>
                  <div className="text-[11px] text-slate-400">Siap cetak lengkap dengan header &amp; nomor halaman</div>
                </div>
                <Download size={15} className="text-[#FF5364]" />
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={async () => {
                  setExporting(true);
                  try {
                    await exportDocumentToDocx(data, projectName);
                    onExportLogged("DOCX", `${data.pages.length} halaman Word`);
                    onCloseExportModal();
                  } finally {
                    setExporting(false);
                  }
                }}
                className="flex w-full items-center justify-between rounded-xl border border-slate-200 p-3 text-left hover:border-[#FF5364] dark:border-slate-700 cursor-pointer"
              >
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">Microsoft Word (.docx)</div>
                  <div className="text-[11px] text-slate-400">Format WordprocessingML dapat diedit kembali</div>
                </div>
                <Download size={15} className="text-[#FF5364]" />
              </button>
              <button
                type="button"
                onClick={() => {
                  exportDocumentToHtml(data, projectName);
                  onExportLogged("HTML", `${data.pages.length} halaman Web`);
                  onCloseExportModal();
                }}
                className="flex w-full items-center justify-between rounded-xl border border-slate-200 p-3 text-left hover:border-[#FF5364] dark:border-slate-700 cursor-pointer"
              >
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">HTML Standalone</div>
                  <div className="text-[11px] text-slate-400">Halaman web ter-sanitasi siap dibagikan</div>
                </div>
                <Download size={15} className="text-[#FF5364]" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
