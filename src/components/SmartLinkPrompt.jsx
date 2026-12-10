import { useCallback, useEffect, useRef, useState } from "react";
import { Pencil, Check, X, RotateCcw } from "lucide-react";
import { getSmartLinkProviderMeta } from "./SmartLinkChip";
import { useApp } from "../context/AppContext";
import {
  detectSmartLinkMeta,
  extractPlainUrlInfo,
  extractSmartLinksFromText,
  renameSmartLinkInText,
  replaceLastRawUrlWithChip,
  resolveSmartLinkMeta,
  revertSmartLinkInText,
  sanitizeChipLabel,
} from "../lib/smartLinks";

/**
 * Google Sheets-style Tab prompt bar shown when a URL is pasted/detected.
 */
export function SmartLinkTabPrompt({
  pending,
  onConvert,
  onDismiss,
  onRenamePending,
  className = "",
}) {
  const { t: tr } = useApp();
  const [editing, setEditing] = useState(false);
  const [draftLabel, setDraftLabel] = useState("");

  useEffect(() => {
    setEditing(false);
    setDraftLabel(pending?.displayTitle || pending?.providerLabel || "");
  }, [pending?.url]);

  if (!pending?.url) return null;

  const { Icon, iconCls } = getSmartLinkProviderMeta(pending.provider);
  const activeLabel = pending.customLabel || pending.displayTitle || pending.providerLabel || "Link";

  return (
    <div
      onMouseDown={(e) => {
        if (e.target?.tagName !== "INPUT") e.preventDefault();
      }}
      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-surface px-2.5 py-1.5 text-xs shadow-sm ${className}`}
      data-testid="smart-link-tab-prompt"
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-medium text-sub whitespace-nowrap">
          {tr("common_smartlink_press", "Tekan")}{" "}
          <kbd className="rounded border border-slate-300 dark:border-slate-600 bg-surface2 px-1 py-0.5 font-mono text-[10px] font-bold text-ink">
            Tab
          </kbd>{" "}
          {tr("common_smartlink_to_chip", "untuk ganti jadi chip:")}
        </span>

        {editing ? (
          <span className="inline-flex items-center gap-1 rounded-lg border border-brand/50 bg-surface2 px-1.5 py-0.5">
            <Icon size={12} className={`shrink-0 ${iconCls}`} />
            <input
              type="text"
              value={draftLabel}
              autoFocus
              onChange={(e) => setDraftLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  const next = sanitizeChipLabel(draftLabel, activeLabel);
                  setEditing(false);
                  onRenamePending?.(next);
                  onConvert?.(next);
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  setEditing(false);
                }
              }}
              placeholder={tr("common_smartlink_name_ph", "Nama file / dokumen...")}
              className="h-5 w-40 bg-transparent text-xs font-semibold text-ink outline-none"
            />
            <button
              type="button"
              onClick={() => {
                const next = sanitizeChipLabel(draftLabel, activeLabel);
                setEditing(false);
                onRenamePending?.(next);
                onConvert?.(next);
              }}
              className="flex h-5 w-5 items-center justify-center rounded text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40 cursor-pointer"
              title={tr("common_smartlink_save_convert", "Simpan & Ubah ke Chip")}
            >
              <Check size={12} />
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => onConvert?.(activeLabel)}
            title={`${tr("common_smartlink_convert_hint", "Klik atau tekan Tab untuk ubah link jadi")} "${activeLabel}"`}
            className="inline-flex max-w-[230px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-surface2 px-2 py-0.5 text-[11px] font-bold text-ink hover:border-brand/50 hover:text-brand transition-colors cursor-pointer"
            data-testid="smart-link-tab-convert-btn"
          >
            <Icon size={12} className={`shrink-0 ${iconCls}`} />
            <span className="truncate">{activeLabel}</span>
          </button>
        )}

        {pending.resolving ? (
          <span className="text-[10px] text-sub italic">{tr("common_smartlink_reading_title", "Membaca judul…")}</span>
        ) : pending.isPrivateFallback ? (
          <span className="text-[10px] text-sub">
            {tr("common_smartlink_private_hint", "(Akses terbatas · bisa edit nama)")}
          </span>
        ) : null}
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {!editing && (
          <button
            type="button"
            onClick={() => {
              setDraftLabel(activeLabel);
              setEditing(true);
            }}
            className="inline-flex h-6 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-sub hover:bg-surface2 hover:text-ink transition-colors cursor-pointer"
            title={tr("common_smartlink_edit_before", "Edit nama chip sebelum diubah")}
          >
            <Pencil size={11} />
            <span className="hidden sm:inline">{tr("common_smartlink_edit_name", "Edit Nama")}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => onConvert?.(activeLabel)}
          className="inline-flex h-6 items-center rounded-lg bg-brand/10 px-2 text-[11px] font-bold text-brand hover:bg-brand/15 transition-colors cursor-pointer whitespace-nowrap"
        >
          {tr("common_smartlink_convert_tab", "Ubah (Tab)")}
        </button>
        <button
          type="button"
          onClick={() => onDismiss?.()}
          title={tr("common_smartlink_dismiss_title", "Abaikan (Esc)")}
          aria-label={tr("common_smartlink_dismiss_aria", "Abaikan")}
          className="flex h-6 w-6 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-ink transition-colors cursor-pointer"
        >
          <X size={12} />
        </button>
      </div>
    </div>
  );
}

/**
 * Editable strip of smart chips already present in a plain-text textarea draft,
 * allowing 1-click rename or revert to raw URL without manually editing markdown brackets.
 */
export function DraftSmartChipsBar({ text, onChangeText, className = "" }) {
  const { t: tr } = useApp();
  const chips = extractSmartLinksFromText(text);
  const [editingIdx, setEditingIdx] = useState(null);
  const [draft, setDraft] = useState("");

  if (chips.length === 0) return null;

  return (
    <div
      className={`flex flex-wrap items-center gap-1.5 text-[11px] ${className}`}
      data-testid="draft-smart-chips-bar"
    >
      <span className="font-semibold text-sub">{tr("common_smartlink_chip_prefix", "Link chip:")}</span>
      {chips.map((c, idx) => {
        const { Icon, iconCls } = getSmartLinkProviderMeta(c.provider);
        const isEditing = editingIdx === idx;
        if (isEditing) {
          const save = () => {
            const nextText = renameSmartLinkInText(text, c.raw, draft || c.label);
            setEditingIdx(null);
            onChangeText?.(nextText);
          };
          return (
            <span
              key={`${c.href}-${idx}`}
              className="inline-flex items-center gap-1 rounded-lg border border-brand/50 bg-surface px-1.5 py-0.5"
            >
              <Icon size={11} className={`shrink-0 ${iconCls}`} />
              <input
                type="text"
                value={draft}
                autoFocus
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    save();
                  }
                  if (e.key === "Escape") {
                    e.preventDefault();
                    setEditingIdx(null);
                  }
                }}
                className="h-5 w-36 bg-transparent text-[11px] font-semibold text-ink outline-none"
              />
              <button
                type="button"
                onClick={save}
                className="flex h-4 w-4 items-center justify-center rounded text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40 cursor-pointer"
                title={tr("common_smartlink_save_name", "Simpan nama")}
              >
                <Check size={11} />
              </button>
              <button
                type="button"
                onClick={() => setEditingIdx(null)}
                className="flex h-4 w-4 items-center justify-center rounded text-sub hover:bg-surface2 cursor-pointer"
                title={tr("common_cancel", "Batal")}
              >
                <X size={11} />
              </button>
            </span>
          );
        }
        return (
          <span
            key={`${c.href}-${idx}`}
            className="inline-flex max-w-[230px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-surface2 px-2 py-0.5 font-semibold text-ink"
          >
            <Icon size={11} className={`shrink-0 ${iconCls}`} />
            <span className="truncate">{c.label}</span>
            <button
              type="button"
              onClick={() => {
                setDraft(c.label);
                setEditingIdx(idx);
              }}
              title={tr("common_smartlink_edit_chip", "Edit nama chip")}
              className="ml-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded text-sub hover:bg-surface hover:text-brand cursor-pointer"
            >
              <Pencil size={10} />
            </button>
            <button
              type="button"
              onClick={() => onChangeText?.(revertSmartLinkInText(text, c.raw))}
              title={tr("common_smartlink_revert_url", "Kembalikan ke URL penuh")}
              className="flex h-4 w-4 shrink-0 items-center justify-center rounded text-sub hover:bg-surface hover:text-rose-600 cursor-pointer"
            >
              <RotateCcw size={10} />
            </button>
          </span>
        );
      })}
    </div>
  );
}

/**
 * Hook managing Google Sheets-like Tab-to-Chip state for plain-text inputs/composers.
 */
export function useSmartLinkPrompt(text, setText) {
  const [pending, setPending] = useState(null);
  const seenInTextRef = useRef(false);
  const dismissedUrlsRef = useRef(new Set());

  const startPendingForInfo = useCallback((info, force = false) => {
    if (!info?.href) return;
    if (!force && dismissedUrlsRef.current.has(info.href)) return;
    if (force) dismissedUrlsRef.current.delete(info.href);

    const syncMeta = detectSmartLinkMeta(info.href);
    seenInTextRef.current = false;
    setPending((prev) => {
      if (prev && prev.url === info.href) return prev;
      return {
        url: info.href,
        rawMatch: info.raw || info.href,
        provider: syncMeta.provider,
        providerLabel: syncMeta.providerLabel,
        displayTitle: syncMeta.displayTitle,
        isPrivateFallback: syncMeta.isPrivateFallback,
        resolving: true,
        customLabel: "",
      };
    });
    resolveSmartLinkMeta(info.href).then((resolved) => {
      setPending((prev) => {
        if (!prev || prev.url !== info.href) return prev;
        return {
          ...prev,
          provider: resolved.provider,
          providerLabel: resolved.providerLabel,
          displayTitle: resolved.displayTitle,
          isPrivateFallback: resolved.isPrivateFallback,
          resolving: false,
        };
      });
    });
  }, []);

  const triggerUrlDetect = useCallback(
    (rawText) => {
      const info = extractPlainUrlInfo(rawText);
      if (!info) return;
      startPendingForInfo(info, true);
    },
    [startPendingForInfo]
  );

  // Watch text updates: detect typed/pasted URLs AND only clear pending after it was seen in text & later deleted
  useEffect(() => {
    const str = String(text || "");
    if (pending?.url) {
      const stillPresent =
        (pending.rawMatch && str.includes(pending.rawMatch)) || str.includes(pending.url);
      if (stillPresent) {
        seenInTextRef.current = true;
        return;
      }
      if (seenInTextRef.current) {
        setPending(null);
      }
      return;
    }

    // Fallback: detect raw URL present in draft (e.g. typed, right-click pasted, or mobile paste)
    const info = extractPlainUrlInfo(str);
    if (info && !dismissedUrlsRef.current.has(info.href)) {
      startPendingForInfo(info, false);
    }
  }, [text, pending?.url, pending?.rawMatch, startPendingForInfo]);

  const handlePasteText = useCallback(
    (e) => {
      const plain = e?.clipboardData?.getData?.("text/plain") || "";
      if (plain && /https?:\/\/\S+/i.test(plain)) {
        triggerUrlDetect(plain);
      }
    },
    [triggerUrlDetect]
  );

  const convertPending = useCallback(
    (overrideLabel) => {
      if (!pending?.url) return false;
      const chosenLabel =
        overrideLabel || pending.customLabel || pending.displayTitle || pending.providerLabel;
      const nextText = replaceLastRawUrlWithChip(
        text,
        pending.url,
        chosenLabel,
        pending.rawMatch
      );
      seenInTextRef.current = false;
      setText(nextText);
      setPending(null);
      return true;
    },
    [pending, text, setText]
  );

  const dismissPending = useCallback(() => {
    if (pending?.url) {
      dismissedUrlsRef.current.add(pending.url);
    }
    seenInTextRef.current = false;
    setPending(null);
  }, [pending?.url]);

  const renamePending = useCallback((customLabel) => {
    setPending((prev) => (prev ? { ...prev, customLabel } : prev));
  }, []);

  const handleSmartKeyDown = useCallback(
    (e, { dropdownOpen = false } = {}) => {
      if (!pending?.url || dropdownOpen) return false;
      if (e.key === "Tab" && !e.shiftKey) {
        e.preventDefault();
        convertPending();
        return true;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        dismissPending();
        return true;
      }
      return false;
    },
    [pending?.url, convertPending, dismissPending]
  );

  return {
    pending,
    triggerUrlDetect,
    handlePasteText,
    convertPending,
    dismissPending,
    renamePending,
    handleSmartKeyDown,
  };
}

export function SmartTextarea({ value, onChangeText, onKeyDown, onPaste, ...props }) {
  const smartLinkPrompt = useSmartLinkPrompt(value || "", onChangeText);

  return (
    <div className="space-y-1.5">
      <textarea
        {...props}
        value={value}
        onChange={(e) => onChangeText?.(e.target.value)}
        onPaste={(e) => {
          smartLinkPrompt.handlePasteText(e);
          onPaste?.(e);
        }}
        onKeyDown={(e) => {
          if (smartLinkPrompt.handleSmartKeyDown(e)) return;
          onKeyDown?.(e);
        }}
      />
      <SmartLinkTabPrompt
        pending={smartLinkPrompt.pending}
        onConvert={(lbl) => smartLinkPrompt.convertPending(lbl)}
        onDismiss={smartLinkPrompt.dismissPending}
        onRenamePending={smartLinkPrompt.renamePending}
      />
      <DraftSmartChipsBar text={value || ""} onChangeText={onChangeText} />
    </div>
  );
}

