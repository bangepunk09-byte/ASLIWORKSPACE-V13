import { useEffect, useState } from "react";
import {
  FileText,
  Table2,
  Presentation,
  HardDrive,
  ClipboardList,
  Figma,
  Play,
  Code2,
  File,
  Link2,
  Pencil,
  Check,
  X,
  ExternalLink,
} from "lucide-react";
import { detectSmartLinkMeta, normalizeSafeHttpUrl, resolveSmartLinkMeta, sanitizeChipLabel } from "../lib/smartLinks";
import { useApp } from "../context/AppContext";

const PROVIDER_UI = {
  google_docs: { Icon: FileText, iconCls: "text-sky-600 dark:text-sky-400" },
  google_sheets: { Icon: Table2, iconCls: "text-emerald-600 dark:text-emerald-400" },
  google_slides: { Icon: Presentation, iconCls: "text-amber-600 dark:text-amber-400" },
  google_forms: { Icon: ClipboardList, iconCls: "text-violet-600 dark:text-violet-400" },
  google_drive: { Icon: HardDrive, iconCls: "text-blue-600 dark:text-blue-400" },
  figma: { Icon: Figma, iconCls: "text-pink-600 dark:text-pink-400" },
  notion: { Icon: FileText, iconCls: "text-slate-700 dark:text-slate-300" },
  github: { Icon: Code2, iconCls: "text-slate-800 dark:text-slate-200" },
  youtube: { Icon: Play, iconCls: "text-rose-600 dark:text-rose-400" },
  loom: { Icon: Play, iconCls: "text-indigo-600 dark:text-indigo-400" },
  canva: { Icon: Presentation, iconCls: "text-cyan-600 dark:text-cyan-400" },
  miro: { Icon: FileText, iconCls: "text-amber-600 dark:text-amber-400" },
  trello: { Icon: ClipboardList, iconCls: "text-sky-600 dark:text-sky-400" },
  pdf: { Icon: File, iconCls: "text-rose-600 dark:text-rose-400" },
  file: { Icon: File, iconCls: "text-slate-600 dark:text-slate-300" },
  web: { Icon: Link2, iconCls: "text-brand" },
};

export function getSmartLinkProviderMeta(provider) {
  return PROVIDER_UI[provider] || PROVIDER_UI.web;
}

export default function SmartLinkChip({
  href,
  label,
  provider,
  variant = "default", // "default" | "mine" | "compact"
  editable = false,
  autoResolve = false,
  onRename,
  onRemove,
  onClick,
  className = "",
}) {
  const { t: tr } = useApp();
  const safeHref = normalizeSafeHttpUrl(href);
  const meta = detectSmartLinkMeta(safeHref || href);
  const [resolvedMeta, setResolvedMeta] = useState(null);

  useEffect(() => {
    let active = true;
    setResolvedMeta(null);
    if (!autoResolve || label || !safeHref) return () => { active = false; };
    resolveSmartLinkMeta(safeHref).then((res) => {
      if (active && res) setResolvedMeta(res);
    });
    return () => { active = false; };
  }, [autoResolve, label, safeHref]);

  const effectiveMeta = resolvedMeta || meta;
  const resolvedProvider = provider || effectiveMeta.provider;
  const { Icon, iconCls } = getSmartLinkProviderMeta(resolvedProvider);
  const displayLabel = sanitizeChipLabel(label || effectiveMeta.displayTitle, effectiveMeta.providerLabel);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(displayLabel);

  if (!safeHref) return <span>{displayLabel}</span>;

  if (editing && editable) {
    const commitRename = () => {
      const next = sanitizeChipLabel(draft, displayLabel);
      setEditing(false);
      if (next && next !== displayLabel) {
        onRename?.(next);
      }
    };
    return (
      <span
        className="inline-flex items-center gap-1 rounded-lg border border-brand/50 bg-surface px-1.5 py-0.5 text-xs shadow-xs"
        onClick={(e) => e.stopPropagation()}
      >
        <Icon size={12} className={`shrink-0 ${iconCls}`} />
        <input
          type="text"
          value={draft}
          autoFocus
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commitRename();
            }
            if (e.key === "Escape") {
              e.preventDefault();
              setDraft(displayLabel);
              setEditing(false);
            }
          }}
          className="h-5 w-36 sm:w-44 bg-transparent text-xs font-semibold text-ink outline-none"
          placeholder={tr("common_smartlink_name_ph", "Nama file / dokumen...")}
        />
        <button
          type="button"
          onClick={commitRename}
          title={tr("common_smartlink_save_name", "Simpan nama")}
          className="flex h-5 w-5 items-center justify-center rounded text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40 cursor-pointer"
        >
          <Check size={12} />
        </button>
        <button
          type="button"
          onClick={() => {
            setDraft(displayLabel);
            setEditing(false);
          }}
          title={tr("common_cancel", "Batal")}
          className="flex h-5 w-5 items-center justify-center rounded text-sub hover:bg-surface2 cursor-pointer"
        >
          <X size={12} />
        </button>
      </span>
    );
  }

  const chipStyle =
    variant === "mine"
      ? "chat-smart-link-mine shadow-2xs"
      : "border-slate-200/90 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/90 text-ink hover:border-brand/50 hover:bg-brand/5 dark:hover:border-brand/50";

  return (
    <span className={`inline-flex items-center gap-0.5 align-baseline max-w-full ${className}`}>
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        title={safeHref}
        onClick={(e) => {
          e.stopPropagation();
          onClick?.(e);
        }}
        className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[12px] font-semibold leading-snug transition-colors no-underline max-w-full truncate ${chipStyle}`}
      >
        <Icon size={13} className={`shrink-0 ${variant === "mine" ? "text-current opacity-90" : iconCls}`} />
        <span className="truncate">{displayLabel}</span>
        <ExternalLink size={10} className="shrink-0 opacity-60" />
      </a>
      {editable && onRename && (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDraft(displayLabel);
            setEditing(true);
          }}
          title={tr("common_smartlink_rename_title", "Ubah nama tampilan link")}
          aria-label={tr("common_smartlink_rename_title", "Ubah nama tampilan link")}
          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-sub hover:bg-surface2 hover:text-ink transition-colors cursor-pointer"
        >
          <Pencil size={11} />
        </button>
      )}
      {editable && onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onRemove();
          }}
          title={tr("common_smartlink_remove_title", "Hapus link")}
          aria-label={tr("common_smartlink_remove_title", "Hapus link")}
          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-sub hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 transition-colors cursor-pointer"
        >
          <X size={12} />
        </button>
      )}
    </span>
  );
}
