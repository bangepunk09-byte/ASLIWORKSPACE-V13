import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { MessageCircle, AlertTriangle, X, Plus, CheckCircle2, RotateCcw, Flag, Layers, Sparkles, Bell, BookmarkPlus, AtSign, Pencil, ImagePlus, Loader2, Download, Eye } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, fileUrl, uploadFile, extractAttachmentFileId, resolveAttachmentSafeUrl, downloadAttachment } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { Avatar, rel, MentionText } from "../../components/common";
import { DatePicker } from "../../components/ui/date-picker";
import { UserSelect, getPendingAssigneeIdSet } from "./fields";
import { playSound } from "../../lib/sound";
import { DraftSmartChipsBar, SmartLinkTabPrompt, useSmartLinkPrompt } from "../../components/SmartLinkPrompt";
import { roomStorageKey } from "../../lib/roomContext";
import { syncWorkspaceMirror, getLocalDeletedCheckpointTemplateIds, recordDeletedCheckpointTemplateIds } from "../../lib/persistentMirror";
import { isBoardCollaborative } from "./boardScope";
import { formatDocSize, getDocBadgeMeta, openDocumentPreview } from "../../lib/docPreview";
import { requestImageCrop } from "../../components/GlobalImageCropper";

export function extractCommentMentions(text, explicitIds = [], users = []) {
  const raw = String(text || "");
  const lower = raw.toLowerCase();
  const humanUsers = (Array.isArray(users) ? users : []).filter(
    (u) => u && u.user_id && !u.is_bot && u.role !== "assistant" && u.user_id !== "user_circle_assistant"
  );
  const matched = new Set();

  for (const uid of Array.isArray(explicitIds) ? explicitIds : []) {
    const u = humanUsers.find((x) => x.user_id === uid);
    if (!u) continue;
    const fullName = String(u.name || "").trim().toLowerCase();
    const firstName = fullName.split(/\s+/)[0];
    if (
      (fullName && lower.includes(`@${fullName}`)) ||
      (firstName && lower.includes(`@${firstName}`))
    ) {
      matched.add(u.user_id);
    }
  }

  for (const u of humanUsers) {
    const fullName = String(u.name || "").trim();
    if (!fullName) continue;
    if (lower.includes(`@${fullName.toLowerCase()}`)) {
      matched.add(u.user_id);
      continue;
    }
    const firstName = fullName.split(/\s+/)[0];
    if (firstName && firstName.length >= 2) {
      const escaped = firstName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`@${escaped}(?![\\w])`, "i").test(raw)) {
        matched.add(u.user_id);
      }
    }
  }

  return Array.from(matched);
}

export function isImageFileCandidate(file) {
  if (!file) return false;
  const mime = String(file.type || file.content_type || file.mimetype || "").toLowerCase();
  if (mime.startsWith("image/")) return true;
  const name = String(file.name || file.filename || file.original_name || "").trim();
  return /\.(png|jpe?g|gif|webp|bmp|svg|heic|heif)$/i.test(name);
}

export function resolveCommentAttachmentUrl(att) {
  if (!att) return "";
  const resolved = resolveAttachmentSafeUrl(att);
  if (resolved) return resolved;
  const fid = extractAttachmentFileId(att);
  if (fid) return fileUrl(fid);
  return String(att.url || "");
}

export function CommentMentionInput({
  value,
  onChange,
  mentionIds = [],
  onMentionIdsChange,
  onSubmit,
  placeholder,
  testid = "task-comment-input",
  rightSlot = null,
  footerRightSlot = null,
  footerLeftExtra = null,
  attachments = [],
  onAddFiles = null,
  onRemoveAttachment = null,
  uploading = false,
  unified = false,
  textareaClassName = "min-h-[44px] flex-1 rounded-xl border bg-surface2 p-2.5 text-sm outline-none focus:border-brand",
}) {
  const { users, userMap, t: tr } = useApp();
  const resolvedPlaceholder = placeholder ?? tr("task_comment_ph", "Tulis komentar… ketik @Nama untuk menyebut rekan");
  const textareaRef = useRef(null);
  const containerRef = useRef(null);
  const fileInputRef = useRef(null);
  const dragDepthRef = useRef(0);
  const [isDragging, setIsDragging] = useState(false);
  const [mentionQuery, setMentionQuery] = useState(null);
  const [mentionStart, setMentionStart] = useState(-1);
  const [activeIndex, setActiveIndex] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const smartLinkPrompt = useSmartLinkPrompt(value, onChange);

  const canAttachImages = typeof onAddFiles === "function";

  const handleIncomingFiles = (fileList) => {
    if (!canAttachImages) return;
    const all = Array.from(fileList || []);
    if (all.length === 0) return;
    const images = all.filter(isImageFileCandidate);
    if (images.length === 0) {
      toast.error("Hanya file gambar (PNG, JPG, WebP, GIF) yang dapat dilampirkan di komentar.");
      return;
    }
    if (images.length < all.length) {
      toast.info("Hanya file gambar yang dilampirkan; file non-gambar dilewati.");
    }
    onAddFiles(images);
  };

  const handleDragEnter = (e) => {
    if (!canAttachImages) return;
    if (!e.dataTransfer?.types?.includes?.("Files")) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (e) => {
    if (!canAttachImages) return;
    if (!e.dataTransfer?.types?.includes?.("Files")) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    if (!canAttachImages) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = async (e) => {
    if (!canAttachImages) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (e.dataTransfer?.files?.length) {
      const processed = await requestImageCrop(e.dataTransfer.files);
      if (processed && processed.length > 0) {
        handleIncomingFiles(processed);
      }
    }
  };

  const handlePaste = async (e) => {
    if (canAttachImages && e.clipboardData?.items) {
      const pastedImages = [];
      for (const item of Array.from(e.clipboardData.items)) {
        if (item.kind === "file" && item.type.startsWith("image/")) {
          const f = item.getAsFile();
          if (f) pastedImages.push(f);
        }
      }
      if (pastedImages.length > 0) {
        e.preventDefault();
        const processed = await requestImageCrop(pastedImages);
        if (processed && processed.length > 0) {
          handleIncomingFiles(processed);
        }
        return;
      }
    }
    smartLinkPrompt.handlePasteText(e);
  };

  const humanUsers = (Array.isArray(users) ? users : []).filter(
    (u) => u && u.user_id && !u.is_bot && u.role !== "assistant" && u.user_id !== "user_circle_assistant"
  );

  const queryStr = mentionQuery !== null ? mentionQuery : pickerOpen ? "" : null;
  const candidates =
    queryStr === null
      ? []
      : humanUsers
          .filter((u) => {
            if (!queryStr) return true;
            const q = queryStr.toLowerCase();
            return (
              String(u.name || "").toLowerCase().includes(q) ||
              String(u.department || u.division || "").toLowerCase().includes(q) ||
              String(u.job_title || "").toLowerCase().includes(q)
            );
          })
          .slice(0, 8);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setMentionQuery(null);
        setPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const detectAtTrigger = (textVal, cursorPos) => {
    const uptoCursor = textVal.slice(0, cursorPos);
    const match = uptoCursor.match(/(?:^|\s)@([^\s@]*)$/);
    if (match) {
      const q = match[1] || "";
      const atIdx = uptoCursor.lastIndexOf("@" + q);
      setMentionStart(atIdx);
      setMentionQuery(q);
      setActiveIndex(0);
    } else {
      setMentionQuery(null);
      setMentionStart(-1);
    }
  };

  const handleTextChange = (e) => {
    const nextVal = e.target.value;
    onChange(nextVal);
    detectAtTrigger(nextVal, e.target.selectionStart ?? nextVal.length);
  };

  const insertUserMention = (u) => {
    if (!u?.name) return;
    const el = textareaRef.current;
    const currentText = String(value || "");
    let nextText = "";
    let nextCursor = 0;

    if (mentionQuery !== null && mentionStart >= 0) {
      const cursor = el?.selectionStart ?? (mentionStart + 1 + mentionQuery.length);
      const before = currentText.slice(0, mentionStart);
      const after = currentText.slice(cursor);
      const insertion = `@${u.name} `;
      nextText = `${before}${insertion}${after}`;
      nextCursor = before.length + insertion.length;
    } else {
      const cursor = el?.selectionStart ?? currentText.length;
      const before = currentText.slice(0, cursor);
      const after = currentText.slice(cursor);
      const needLeadingSpace = before.length > 0 && !/\s$/.test(before);
      const insertion = `${needLeadingSpace ? " " : ""}@${u.name} `;
      nextText = `${before}${insertion}${after}`;
      nextCursor = before.length + insertion.length;
    }

    onChange(nextText);
    const nextIds = Array.from(new Set([...(mentionIds || []), u.user_id]));
    onMentionIdsChange?.(nextIds);
    setMentionQuery(null);
    setMentionStart(-1);
    setPickerOpen(false);

    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const handleKeyDown = (e) => {
    if (candidates.length > 0 && (mentionQuery !== null || pickerOpen)) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % candidates.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) => (prev - 1 + candidates.length) % candidates.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        const chosen = candidates[activeIndex] || candidates[0];
        if (chosen) insertUserMention(chosen);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setMentionQuery(null);
        setPickerOpen(false);
        return;
      }
    }
    if (smartLinkPrompt.handleSmartKeyDown(e)) {
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && onSubmit) {
      e.preventDefault();
      onSubmit();
    }
  };

  const resolvedMentions = extractCommentMentions(value, mentionIds, humanUsers);

  return (
    <div ref={containerRef} className="relative w-full min-w-0">
      {/* Dropdown Autocomplete @Mention */}
      {candidates.length > 0 && (mentionQuery !== null || pickerOpen) && (
        <div
          className="mb-1.5 max-h-52 w-full overflow-y-auto rounded-2xl border border-slate-200 bg-surface p-1.5 shadow-lg dark:border-slate-700 z-30"
          data-testid={`${testid}-mention-dropdown`}
        >
          <div className="flex items-center justify-between px-2.5 py-1 text-[11px] font-bold text-sub">
            <span>{tr("cp_mention_hdr", "Pilih rekan untuk di-tag (otomatis kirim notifikasi)")}</span>
            <button
              type="button"
              onClick={() => {
                setMentionQuery(null);
                setPickerOpen(false);
              }}
              className="text-sub hover:text-ink cursor-pointer"
            >
              <X size={12} />
            </button>
          </div>
          {candidates.map((u, idx) => {
            const isSelected = idx === activeIndex;
            const isAlreadyTagged = resolvedMentions.includes(u.user_id);
            return (
              <button
                key={u.user_id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  insertUserMention(u);
                }}
                onMouseEnter={() => setActiveIndex(idx)}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                  isSelected ? "bg-brand/10 text-brand font-semibold" : "hover:bg-surface2 text-ink"
                }`}
                data-testid={`${testid}-mention-option-${u.user_id}`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Avatar user={u} size={22} showStatus={false} />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">{u.name}</p>
                    <p className="truncate text-[10px] text-sub">
                      {u.department || u.division || u.job_title || tr("cp_team_member_fallback", "Anggota Tim")}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-bold text-brand">
                  {isAlreadyTagged ? tr("cp_already_tagged", "Sudah di-tag") : `@${u.name.split(" ")[0]}`}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {canAttachImages && (
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            const files = Array.from(e.target.files || []);
            e.target.value = "";
            if (files.length > 0) handleIncomingFiles(files);
          }}
          data-testid={`${testid}-image-input`}
        />
      )}

      {unified ? (
        <div
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`relative overflow-hidden rounded-2xl border bg-surface transition-all ${
            isDragging
              ? "border-dashed border-brand ring-2 ring-brand/20 bg-brand/5"
              : "border-border focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15"
          }`}
        >
          {/* Drag & Drop Visual Overlay */}
          {isDragging && (
            <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-surface/92 backdrop-blur-[2px]">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand/10 text-brand">
                <ImagePlus size={20} />
              </div>
              <p className="text-xs font-bold text-brand">
                Lepaskan gambar di sini untuk melampirkan
              </p>
            </div>
          )}

          <textarea
            ref={textareaRef}
            rows={3}
            value={value}
            onChange={handleTextChange}
            onPaste={handlePaste}
            onKeyDown={handleKeyDown}
            placeholder={resolvedPlaceholder}
            className="block min-h-[86px] w-full resize-y bg-transparent px-4 pt-3.5 pb-2.5 text-sm leading-relaxed text-ink placeholder:text-sub/70 outline-none"
            data-testid={testid}
          />

          {/* Pending Image & Document Previews */}
          {(attachments.length > 0 || uploading) && (
            <div className="flex flex-wrap items-center gap-2.5 border-t border-border/50 bg-surface2/25 px-4 py-2.5">
              {attachments.map((att, idx) => {
                const src = resolveCommentAttachmentUrl(att);
                const isImg = isImageFileCandidate(att);
                if (!isImg) {
                  const badge = getDocBadgeMeta(att);
                  return (
                    <div
                      key={att.id || att.url || idx}
                      className="flex h-12 max-w-[260px] items-center gap-2 rounded-xl border border-border bg-surface px-2.5 text-xs shadow-xs"
                      title={att.name || "Dokumen"}
                    >
                      <button
                        type="button"
                        onClick={() => openDocumentPreview({ ...att, url: src })}
                        className="flex min-w-0 items-center gap-2 text-left cursor-pointer"
                      >
                        <span className={`inline-flex shrink-0 items-center justify-center rounded-md border px-1.5 py-0.5 text-[9.5px] font-extrabold ${badge.badgeClass}`}>
                          {badge.label}
                        </span>
                        <span className="truncate font-semibold text-ink">
                          {att.name || "Dokumen"}
                        </span>
                      </button>
                      {onRemoveAttachment && (
                        <button
                          type="button"
                          onClick={() => onRemoveAttachment(att, idx)}
                          className="ml-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900/10 text-ink transition hover:bg-rose-600 hover:text-white cursor-pointer"
                          aria-label="Hapus lampiran"
                          data-testid={`${testid}-remove-img-${idx}`}
                        >
                          <X size={11} />
                        </button>
                      )}
                    </div>
                  );
                }
                return (
                  <div
                    key={att.id || att.url || idx}
                    className="group relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-border bg-surface shadow-xs"
                    title={att.name || "Gambar"}
                  >
                    <img
                      src={src}
                      alt={att.name || "Lampiran gambar"}
                      className="h-full w-full object-cover"
                    />
                    {onRemoveAttachment && (
                      <button
                        type="button"
                        onClick={() => onRemoveAttachment(att, idx)}
                        className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900/75 text-white shadow-xs transition hover:bg-rose-600 cursor-pointer"
                        aria-label="Hapus gambar"
                        data-testid={`${testid}-remove-img-${idx}`}
                      >
                        <X size={11} />
                      </button>
                    )}
                  </div>
                );
              })}
              {uploading && (
                <div className="flex h-20 w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-brand/50 bg-brand/5 text-[10px] font-semibold text-brand">
                  <Loader2 size={16} className="animate-spin" />
                  <span>Mengunggah…</span>
                </div>
              )}
            </div>
          )}

          <SmartLinkTabPrompt
            pending={smartLinkPrompt.pending}
            onConvert={(lbl) => smartLinkPrompt.convertPending(lbl)}
            onDismiss={smartLinkPrompt.dismissPending}
            onRenamePending={smartLinkPrompt.renamePending}
            className="mx-3.5 mb-2"
          />
          <DraftSmartChipsBar text={value} onChangeText={onChange} className="mx-3.5 mb-2" />

          {/* Unified Composer Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border/70 bg-surface2/35 px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPickerOpen((prev) => !prev);
                  setActiveIndex(0);
                }}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                  pickerOpen
                    ? "border-brand bg-brand text-white"
                    : "border-border bg-surface text-sub hover:border-brand hover:text-brand"
                }`}
                title={tr("cp_tag_name_title", "Tag nama rekan agar menerima notifikasi")}
                data-testid={`${testid}-tag-btn`}
              >
                <AtSign size={13} />
                <span>{tr("cp_tag_name_btn", "Tag Nama")}</span>
              </button>

              {canAttachImages && (
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-xs font-semibold text-sub transition-colors hover:border-brand hover:text-brand disabled:opacity-50 cursor-pointer"
                  title="Lampirkan gambar atau seret & lepas langsung ke kotak komentar"
                  data-testid={`${testid}-attach-img-btn`}
                >
                  <ImagePlus size={13} />
                  <span>Gambar</span>
                </button>
              )}

              {footerLeftExtra}

              {canAttachImages && resolvedMentions.length === 0 && (
                <span className="hidden sm:inline text-[11px] text-sub/80">
                  Drag &amp; drop atau Ctrl+V gambar
                </span>
              )}

              {resolvedMentions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1" data-testid={`${testid}-tagged-list`}>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-sub">
                    <Bell size={11} className="text-brand" /> {tr("cp_notif_to_label", "Notif ke:")}
                  </span>
                  {resolvedMentions.map((uid) => {
                    const u = userMap?.[uid] || humanUsers.find((x) => x.user_id === uid);
                    if (!u) return null;
                    return (
                      <span
                        key={uid}
                        className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand"
                        data-testid={`${testid}-tagged-chip-${uid}`}
                      >
                        @{u.name}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            {footerRightSlot}
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-start gap-2">
            <textarea
              ref={textareaRef}
              value={value}
              onChange={handleTextChange}
              onPaste={handlePaste}
              onKeyDown={handleKeyDown}
              placeholder={resolvedPlaceholder}
              className={textareaClassName}
              data-testid={testid}
            />
            {rightSlot}
          </div>

          <SmartLinkTabPrompt
            pending={smartLinkPrompt.pending}
            onConvert={(lbl) => smartLinkPrompt.convertPending(lbl)}
            onDismiss={smartLinkPrompt.dismissPending}
            onRenamePending={smartLinkPrompt.renamePending}
            className="mt-1.5"
          />
          <DraftSmartChipsBar text={value} onChangeText={onChange} className="mt-1.5" />

          {/* Helper bar: @ Tag Nama button + tagged users notification preview */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setPickerOpen((prev) => !prev);
                  setActiveIndex(0);
                }}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  pickerOpen
                    ? "border-brand bg-brand text-white"
                    : "border-slate-200 bg-surface text-sub hover:border-brand hover:text-brand dark:border-slate-700"
                }`}
                title={tr("cp_tag_name_title", "Tag nama rekan agar menerima notifikasi")}
                data-testid={`${testid}-tag-btn`}
              >
                <AtSign size={11} />
                <span>{tr("cp_tag_name_btn", "Tag Nama")}</span>
              </button>

              {resolvedMentions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1" data-testid={`${testid}-tagged-list`}>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-sub">
                    <Bell size={11} className="text-brand" /> {tr("cp_notif_to_label", "Notif ke:")}
                  </span>
                  {resolvedMentions.map((uid) => {
                    const u = userMap?.[uid] || humanUsers.find((x) => x.user_id === uid);
                    if (!u) return null;
                    return (
                      <span
                        key={uid}
                        className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand"
                        data-testid={`${testid}-tagged-chip-${uid}`}
                      >
                        @{u.name}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export const DEFAULT_CHECKPOINT_PRESETS = [
  {
    id: "builtin_video",
    label: "🎬 Video Content",
    department: "Marketing",
    items: ["Pembuatan Script / Naskah", "Persiapan Aset Visual", "Shooting / Recording", "Editing & Post-Production"],
  },
  {
    id: "builtin_design",
    label: "🎨 Graphic & Design",
    department: "Marketing",
    items: ["Brief & Riset Konsep", "Draft Desain Awal", "Review & Revisi", "Final Export Asset"],
  },
  {
    id: "builtin_web",
    label: "💻 Web & Tech",
    department: "IT",
    items: ["Requirement & Wireframe", "UI/UX Design", "Frontend / Backend Dev", "QA & Final Testing"],
  },
  {
    id: "builtin_daily_content",
    label: "Daily Content",
    department: "Marketing",
    items: ["Ide & Brief Konten", "Copywriting & Caption", "Produksi Visual / Video", "Review & Approval", "Scheduling & Posting"],
  },
  {
    id: "builtin_seasonal_menu",
    label: "Seasonal Menu",
    department: "Marketing",
    items: [
      "Riset & Konsep Menu",
      "R&D Resep & Trial Produk",
      "Costing & HPP",
      "Approval Direksi",
      "Photoshoot & Key Visual",
      "Desain Materi Promosi",
      "Cetak & Distribusi POSM",
      "Training Tim Outlet",
      "Persiapan Bahan Baku",
      "Teaser & Kampanye Sosmed",
      "Launching & Evaluasi",
    ],
  },
];

const getSharedTemplatesStorageKey = () => roomStorageKey("circle_checkpoint_templates");

export function normalizeCheckpointTemplateDept(raw) {
  const clean = String(raw || "").trim();
  if (!clean) return "";
  if (["semua divisi", "all", "kolaborasi", "all divisions"].includes(clean.toLowerCase())) {
    return "";
  }
  return clean;
}

export function normalizeCheckpointTemplateScope(raw) {
  return String(raw || "").trim().toLowerCase() === "project" ? "project" : "division";
}

export function resolveEffectiveCheckpointDept(me, boardDepartment = "", isProjectBoard = false) {
  const roleLower = String(me?.role || "").toLowerCase();
  const isAdminRole = ["super_admin", "workspace_admin", "admin", "bod"].includes(roleLower);
  const myDept = normalizeCheckpointTemplateDept(me?.department || me?.division);
  const boardDept = normalizeCheckpointTemplateDept(boardDepartment);
  if (isProjectBoard) {
    return myDept || "Umum";
  }
  if (isAdminRole) {
    return boardDept || myDept || "Umum";
  }
  return myDept || boardDept || "Umum";
}

function resolveTemplateFilterContext(contextOrDept = "") {
  if (typeof contextOrDept === "string") {
    return {
      department: normalizeCheckpointTemplateDept(contextOrDept) || "",
      boardId: "",
      projectId: "",
      isProjectBoard: false,
    };
  }
  return {
    department: normalizeCheckpointTemplateDept(contextOrDept?.department) || "",
    boardId: String(contextOrDept?.boardId || "").trim(),
    projectId: String(contextOrDept?.projectId || "").trim(),
    isProjectBoard: Boolean(contextOrDept?.isProjectBoard),
  };
}

function matchesTemplateContext(t, contextOrDept = "") {
  if (!t || typeof t !== "object") return false;
  const ctx = resolveTemplateFilterContext(contextOrDept);
  const tScope = normalizeCheckpointTemplateScope(t.scope);
  if (tScope === "project") {
    if (!ctx.isProjectBoard) return false;
    const tBoardId = String(t.board_id || "").trim();
    const tProjectId = String(t.project_id || "").trim();
    return Boolean(
      (ctx.boardId && tBoardId && tBoardId === ctx.boardId) ||
        (ctx.projectId && tProjectId && tProjectId === ctx.projectId)
    );
  }
  const targetDeptKey = ctx.department.toLowerCase();
  if (!targetDeptKey) return true;
  const matchedBuiltin = DEFAULT_CHECKPOINT_PRESETS.find(
    (b) => b.id === t.id || b.label.trim().toLowerCase() === String(t.label || "").trim().toLowerCase()
  );
  const tDept =
    normalizeCheckpointTemplateDept(t.department || t.division) ||
    matchedBuiltin?.department ||
    "Umum";
  return tDept.toLowerCase() === targetDeptKey;
}

function buildTemplateContextKey(ctx) {
  const c = resolveTemplateFilterContext(ctx);
  return `${c.isProjectBoard ? "project" : "division"}::${(c.department || "Umum").toLowerCase()}::${c.boardId}::${c.projectId}`;
}

function normalizeTemplateList(rawList, deletedIds = [], contextOrDept = "") {
  const delSet = new Set(
    [
      ...(Array.isArray(deletedIds) ? deletedIds : []),
      ...getLocalDeletedCheckpointTemplateIds(),
    ]
      .map((x) => String(x || "").trim())
      .filter(Boolean)
  );
  const out = [];
  const seenIds = new Set();
  for (const t of Array.isArray(rawList) ? rawList : []) {
    if (!t || typeof t !== "object") continue;
    const label = String(t.label || "").trim();
    const items = (Array.isArray(t.items) ? t.items : [])
      .map((x) => String(x || "").trim())
      .filter(Boolean);
    if (!label || items.length === 0) continue;
    const matchedBuiltin = DEFAULT_CHECKPOINT_PRESETS.find(
      (b) => b.id === t.id || b.label.trim().toLowerCase() === label.toLowerCase()
    );
    const id = String(
      t.id || matchedBuiltin?.id || `tpl_${label.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`
    ).trim();
    if (!id || delSet.has(id) || seenIds.has(id)) continue;
    const scope = normalizeCheckpointTemplateScope(t.scope);
    const dept =
      normalizeCheckpointTemplateDept(t.department || t.division) ||
      matchedBuiltin?.department ||
      "Umum";
    const candidate = {
      id,
      label,
      items,
      scope,
      department: dept,
      board_id: scope === "project" && t.board_id ? String(t.board_id).trim() : null,
      project_id: scope === "project" && t.project_id ? String(t.project_id).trim() : null,
      board_name: scope === "project" && t.board_name ? String(t.board_name).trim() : null,
      created_by: t.created_by ? String(t.created_by).trim() : null,
      created_by_name: t.created_by_name ? String(t.created_by_name).trim() : null,
      updated_by: t.updated_by ? String(t.updated_by).trim() : null,
      updated_at: t.updated_at || null,
    };
    if (!matchesTemplateContext(candidate, contextOrDept)) continue;
    seenIds.add(id);
    out.push(candidate);
  }
  return out;
}

function readSharedTemplates(ws, contextOrDept = "") {
  const wsDel = Array.isArray(ws?.deleted_checkpoint_template_ids)
    ? ws.deleted_checkpoint_template_ids
    : [];
  if (ws?.checkpoint_templates_initialized && Array.isArray(ws?.checkpoint_templates)) {
    return normalizeTemplateList(ws.checkpoint_templates, wsDel, contextOrDept);
  }
  try {
    const raw =
      localStorage.getItem(getSharedTemplatesStorageKey()) ||
      localStorage.getItem("circle_checkpoint_templates");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return normalizeTemplateList(parsed, wsDel, contextOrDept);
      }
    }
  } catch {}
  if (Array.isArray(ws?.checkpoint_templates) && ws.checkpoint_templates.length > 0) {
    return normalizeTemplateList(
      [...DEFAULT_CHECKPOINT_PRESETS, ...ws.checkpoint_templates],
      wsDel,
      contextOrDept
    );
  }
  return normalizeTemplateList(DEFAULT_CHECKPOINT_PRESETS, wsDel, contextOrDept);
}

function mergeTemplatesToCache(ctx, scopedList) {
  const contextKey = buildTemplateContextKey(ctx);
  try {
    const key = getSharedTemplatesStorageKey();
    const raw = localStorage.getItem(key) || localStorage.getItem("circle_checkpoint_templates");
    const existing = raw ? JSON.parse(raw) : [];
    const others = (Array.isArray(existing) ? existing : []).filter(
      (t) => !matchesTemplateContext(t, ctx)
    );
    localStorage.setItem(key, JSON.stringify([...others, ...(Array.isArray(scopedList) ? scopedList : [])]));
  } catch {}
  try {
    window.dispatchEvent(
      new CustomEvent("circle:checkpoint-templates-updated", {
        detail: { contextKey, templates: scopedList },
      })
    );
  } catch {}
}

export function useCheckpointTemplates(targetDepartment = "", options = {}) {
  const { ws, subscribe, me, userMap, t: tr } = useApp();
  const boardId = String(options?.boardId || "").trim();
  const projectId = String(options?.projectId || "").trim();
  const boardName = String(options?.boardName || "").trim();
  const rawDeptCollab = ["semua divisi", "all", "kolaborasi", "all divisions"].includes(
    String(targetDepartment || "").trim().toLowerCase()
  );
  const isProjectBoard = Boolean(options?.isProjectBoard || projectId || rawDeptCollab);
  const effectiveDept = resolveEffectiveCheckpointDept(me, targetDepartment, isProjectBoard);
  const filterCtx = {
    department: effectiveDept,
    boardId,
    projectId,
    isProjectBoard,
  };
  const contextKey = buildTemplateContextKey(filterCtx);

  const [templates, setTemplates] = useState(() => readSharedTemplates(ws, filterCtx));

  useEffect(() => {
    setTemplates(readSharedTemplates(ws, filterCtx));
  }, [contextKey]);

  useEffect(() => {
    if (Array.isArray(ws?.deleted_checkpoint_template_ids) && ws.deleted_checkpoint_template_ids.length > 0) {
      recordDeletedCheckpointTemplateIds(ws.deleted_checkpoint_template_ids);
    }
    if (Array.isArray(ws?.checkpoint_templates)) {
      const normalized = normalizeTemplateList(
        ws.checkpoint_templates,
        ws.deleted_checkpoint_template_ids,
        filterCtx
      );
      setTemplates(normalized);
      mergeTemplatesToCache(filterCtx, normalized);
    }
  }, [ws?.checkpoint_templates, ws?.deleted_checkpoint_template_ids, contextKey]);

  useEffect(() => {
    let active = true;
    api
      .get("/workspace/checkpoint-templates", {
        params: {
          department: effectiveDept,
          ...(boardId ? { board_id: boardId } : {}),
          ...(projectId ? { project_id: projectId } : {}),
          ...(isProjectBoard ? { is_project_board: "1" } : {}),
        },
      })
      .then((res) => {
        if (!active) return;
        const delIds = Array.isArray(res.data?.deleted_ids) ? res.data.deleted_ids : [];
        if (delIds.length > 0) {
          recordDeletedCheckpointTemplateIds(delIds);
        }
        if (Array.isArray(res.data?.templates)) {
          const normalized = normalizeTemplateList(res.data.templates, delIds, filterCtx);
          setTemplates(normalized);
          mergeTemplatesToCache(filterCtx, normalized);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [contextKey]);

  useEffect(() => {
    if (!subscribe) return undefined;
    return subscribe((evt) => {
      if (!evt || typeof evt !== "object") return;
      if (evt.type === "checkpoint_templates:changed") {
        const delIds = Array.isArray(evt.deleted_ids) ? evt.deleted_ids : [];
        if (delIds.length > 0) {
          recordDeletedCheckpointTemplateIds(delIds);
        }
        if (Array.isArray(evt.templates)) {
          const normalized = normalizeTemplateList(evt.templates, delIds, filterCtx);
          setTemplates(normalized);
          mergeTemplatesToCache(filterCtx, normalized);
        }
      } else if (
        (evt.type === "workspace:updated" || evt.type === "workspace:changed") &&
        Array.isArray(evt.data?.checkpoint_templates)
      ) {
        const delIds = Array.isArray(evt.data?.deleted_checkpoint_template_ids)
          ? evt.data.deleted_checkpoint_template_ids
          : [];
        if (delIds.length > 0) {
          recordDeletedCheckpointTemplateIds(delIds);
        }
        const normalized = normalizeTemplateList(
          evt.data.checkpoint_templates,
          delIds,
          filterCtx
        );
        setTemplates(normalized);
        mergeTemplatesToCache(filterCtx, normalized);
      }
    });
  }, [subscribe, contextKey]);

  useEffect(() => {
    const onLocalSync = (e) => {
      if (e?.detail?.contextKey === contextKey && Array.isArray(e?.detail?.templates)) {
        setTemplates(e.detail.templates);
      }
    };
    window.addEventListener("circle:checkpoint-templates-updated", onLocalSync);
    return () => window.removeEventListener("circle:checkpoint-templates-updated", onLocalSync);
  }, [contextKey]);

  const addTemplate = async (label, items, targetScope = "division") => {
    const cleanLabel = String(label || "").trim();
    const cleanItems = (Array.isArray(items) ? items : [])
      .map((x) => String(x || "").trim())
      .filter(Boolean);
    if (!cleanLabel) {
      toast.error(tr("cp_tpl_name_required", "Nama template wajib diisi"));
      return false;
    }
    if (cleanItems.length === 0) {
      toast.error(tr("cp_tpl_stage_required", "Tambahkan minimal 1 tahap checkpoint untuk template"));
      return false;
    }
    const resolvedScope = isProjectBoard && targetScope === "project" ? "project" : "division";
    const newTpl = {
      id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: cleanLabel,
      items: cleanItems,
      scope: resolvedScope,
      department: effectiveDept,
      ...(resolvedScope === "project" && boardId ? { board_id: boardId } : {}),
      ...(resolvedScope === "project" && projectId ? { project_id: projectId } : {}),
      ...(resolvedScope === "project" && boardName ? { board_name: boardName } : {}),
      ...(isProjectBoard ? { is_project_board: true } : {}),
      created_by: me?.user_id || null,
      created_by_name: me?.name || null,
      updated_by: me?.user_id || null,
      updated_at: new Date().toISOString(),
    };
    const prevTemplates = templates;
    const optimistic = [...templates, newTpl];
    setTemplates(optimistic);
    mergeTemplatesToCache(filterCtx, optimistic);

    try {
      const res = await api.post("/workspace/checkpoint-templates", newTpl);
      if (Array.isArray(res.data?.templates)) {
        const normalized = normalizeTemplateList(res.data.templates, res.data?.deleted_ids, filterCtx);
        setTemplates(normalized);
        mergeTemplatesToCache(filterCtx, normalized);
      }
      void syncWorkspaceMirror(api, true);
      toast.success(
        `${tr("cp_tpl_saved_prefix", "Template")} "${cleanLabel}" ${tr("cp_tpl_saved_suffix", "berhasil disimpan!")}`
      );
      return res.data?.template || newTpl;
    } catch (e) {
      setTemplates(prevTemplates);
      mergeTemplatesToCache(filterCtx, prevTemplates);
      toast.error(errMsg(e));
      return false;
    }
  };

  const updateTemplate = async (id, label, items, oldLabel = "", targetScope = null) => {
    const cleanLabel = String(label || "").trim();
    const cleanItems = (Array.isArray(items) ? items : [])
      .map((x) => String(x || "").trim())
      .filter(Boolean);
    if (!cleanLabel) {
      toast.error(tr("cp_tpl_name_required", "Nama template wajib diisi"));
      return false;
    }
    if (cleanItems.length === 0) {
      toast.error(tr("cp_tpl_stage_required", "Tambahkan minimal 1 tahap checkpoint untuk template"));
      return false;
    }
    const existingTpl = templates.find((t) => (t.id && id ? t.id === id : t.label === (oldLabel || cleanLabel)));
    if (existingTpl && (isProjectBoard || existingTpl.scope === "project")) {
      const creatorId = String(existingTpl.created_by || "").trim();
      const myId = String(me?.user_id || "").trim();
      if (!creatorId || !myId || creatorId !== myId) {
        const creatorName =
          existingTpl.created_by_name || (creatorId ? userMap?.[creatorId]?.name : "") || "";
        toast.error(
          creatorName
            ? `Hanya ${creatorName} (pembuat template) yang dapat mengedit template ini`
            : tr("cp_edit_tpl_owner_only", "Hanya pembuat template yang dapat mengedit template ini")
        );
        return false;
      }
    }

    const nextScope =
      isProjectBoard && targetScope
        ? normalizeCheckpointTemplateScope(targetScope)
        : existingTpl?.scope || "division";
    const targetId = String(id || oldLabel || cleanLabel).trim();
    const nowIso = new Date().toISOString();
    const prevTemplates = templates;
    const optimistic = templates.map((t) =>
      (t.id && id ? t.id === id : t.label === (oldLabel || cleanLabel))
        ? {
            ...t,
            label: cleanLabel,
            items: cleanItems,
            scope: nextScope,
            department: nextScope === "project" ? effectiveDept : (t.department || effectiveDept),
            board_id: nextScope === "project" ? (boardId || t.board_id || null) : null,
            project_id: nextScope === "project" ? (projectId || t.project_id || null) : null,
            board_name: nextScope === "project" ? (boardName || t.board_name || null) : null,
            updated_by: me?.user_id || t.updated_by || null,
            updated_at: nowIso,
          }
        : t
    );
    setTemplates(optimistic);
    mergeTemplatesToCache(filterCtx, optimistic);

    try {
      const res = await api.put(
        `/workspace/checkpoint-templates/${encodeURIComponent(targetId)}`,
        {
          label: cleanLabel,
          items: cleanItems,
          old_label: oldLabel,
          department: effectiveDept,
          scope: nextScope,
          ...(boardId ? { board_id: boardId } : {}),
          ...(projectId ? { project_id: projectId } : {}),
          ...(boardName ? { board_name: boardName } : {}),
          ...(isProjectBoard ? { is_project_board: true } : {}),
        }
      );
      if (Array.isArray(res.data?.templates)) {
        const normalized = normalizeTemplateList(res.data.templates, res.data?.deleted_ids, filterCtx);
        setTemplates(normalized);
        mergeTemplatesToCache(filterCtx, normalized);
      }
      void syncWorkspaceMirror(api, true);
      toast.success(
        `${tr("cp_tpl_saved_prefix", "Template")} "${cleanLabel}" ${tr("cp_tpl_updated_suffix", "berhasil diperbarui!")}`
      );
      return res.data?.template || true;
    } catch (e) {
      setTemplates(prevTemplates);
      mergeTemplatesToCache(filterCtx, prevTemplates);
      toast.error(errMsg(e));
      return false;
    }
  };

  const removeTemplate = async (id, label) => {
    const target = templates.find((t) => (t.id && id ? t.id === id : t.label === label));
    if (!target) return false;
    const creatorId = String(target.created_by || "").trim();
    const myId = String(me?.user_id || "").trim();
    if (!creatorId || !myId || creatorId !== myId) {
      const creatorName =
        target.created_by_name || (creatorId ? userMap?.[creatorId]?.name : "") || "";
      toast.error(
        creatorName
          ? `Hanya ${creatorName} (pembuat template) yang dapat menghapus template ini`
          : tr("cp_delete_tpl_owner_only", "Hanya pembuat template yang dapat menghapus template ini")
      );
      return false;
    }

    const resolvedId = String(target.id || id || "").trim();
    try {
      const qs = new URLSearchParams({
        label: label || target.label || "",
        department: effectiveDept,
      });
      if (boardId) qs.set("board_id", boardId);
      if (projectId) qs.set("project_id", projectId);
      if (isProjectBoard) qs.set("is_project_board", "1");

      const res = await api.delete(
        `/workspace/checkpoint-templates/${encodeURIComponent(resolvedId || label || "unknown")}?${qs.toString()}`
      );
      if (resolvedId) {
        recordDeletedCheckpointTemplateIds([resolvedId]);
      }
      if (Array.isArray(res.data?.deleted_ids) && res.data.deleted_ids.length > 0) {
        recordDeletedCheckpointTemplateIds(res.data.deleted_ids);
      }
      if (Array.isArray(res.data?.templates)) {
        const normalized = normalizeTemplateList(res.data.templates, res.data?.deleted_ids, filterCtx);
        setTemplates(normalized);
        mergeTemplatesToCache(filterCtx, normalized);
      } else {
        const next = templates.filter((t) =>
          t.id && resolvedId ? t.id !== resolvedId : t.label !== label
        );
        setTemplates(next);
        mergeTemplatesToCache(filterCtx, next);
      }
      void syncWorkspaceMirror(api, true);
      toast.success(
        `${tr("cp_tpl_saved_prefix", "Template")} "${target.label}" ${tr("cp_tpl_deleted_suffix", "dihapus")}`
      );
      return true;
    } catch (e) {
      toast.error(errMsg(e));
      return false;
    }
  };

  return {
    department: effectiveDept,
    isProjectBoard,
    allPresets: templates,
    customTemplates: templates,
    addTemplate,
    updateTemplate,
    removeTemplate,
  };
}

export function CheckpointPresetBar({
  onApply,
  currentCheckpoints = [],
  department = "",
  boardId = "",
  projectId = "",
  boardName = "",
  isProjectBoard = false,
  testidPrefix = "preset-btn",
}) {
  const { me, userMap, t: tr } = useApp();
  const {
    department: activeDept,
    isProjectBoard: activeIsProject,
    allPresets,
    addTemplate,
    updateTemplate,
    removeTemplate,
  } = useCheckpointTemplates(department, { boardId, projectId, boardName, isProjectBoard });
  const [creating, setCreating] = useState(false);
  const [editingTpl, setEditingTpl] = useState(null);
  const [confirmDeleteTpl, setConfirmDeleteTpl] = useState(null);
  const [deletingTplId, setDeletingTplId] = useState(null);
  const [tplName, setTplName] = useState("");
  const [tplItems, setTplItems] = useState([""]);
  const [stageInput, setStageInput] = useState("");
  const [saveScope, setSaveScope] = useState("division");

  const openCreatorWithCurrent = () => {
    const existingTitles = (currentCheckpoints || [])
      .map((c) => (typeof c === "string" ? c : c?.title || "").trim())
      .filter(Boolean);
    setConfirmDeleteTpl(null);
    setEditingTpl(null);
    setSaveScope("division");
    setTplName("");
    setTplItems(
      existingTitles.length > 0
        ? existingTitles
        : [`${tr("cp_stage_num_prefix", "Tahap")} 1`, `${tr("cp_stage_num_prefix", "Tahap")} 2`]
    );
    setStageInput("");
    setCreating(true);
  };

  const openEditorForTemplate = (preset) => {
    if (!preset) return;
    const creatorId = String(preset.created_by || "").trim();
    const myId = String(me?.user_id || "").trim();
    const isOwner = Boolean(creatorId && myId && creatorId === myId);
    const creatorName =
      preset.created_by_name || (creatorId ? userMap?.[creatorId]?.name : "") || "";
    if ((activeIsProject || preset.scope === "project") && !isOwner) {
      toast.error(
        creatorName
          ? `Hanya ${creatorName} (pembuat template) yang dapat mengedit template ini`
          : tr("cp_edit_tpl_owner_only", "Hanya pembuat template yang dapat mengedit template ini")
      );
      return;
    }
    setConfirmDeleteTpl(null);
    setEditingTpl({
      id: preset.id,
      label: preset.label,
      scope: preset.scope || "division",
      created_by: creatorId || null,
      creatorName,
    });
    setSaveScope(preset.scope === "project" && activeIsProject ? "project" : "division");
    setTplName(preset.label || "");
    setTplItems(Array.isArray(preset.items) && preset.items.length > 0 ? [...preset.items] : [""]);
    setStageInput("");
    setCreating(true);
  };

  const closeBuilder = () => {
    setCreating(false);
    setEditingTpl(null);
    setSaveScope("division");
    setTplName("");
    setTplItems([""]);
    setStageInput("");
  };

  const addStageToDraft = () => {
    const val = stageInput.trim();
    if (!val) return;
    setTplItems((prev) => [...prev.filter((x) => x.trim()), val]);
    setStageInput("");
  };

  const handleSaveTemplate = async () => {
    const finalItems = [
      ...tplItems.map((x) => x.trim()).filter(Boolean),
      ...(stageInput.trim() ? [stageInput.trim()] : []),
    ];
    const targetScope = activeIsProject ? saveScope : "division";
    if (editingTpl) {
      const updated = await updateTemplate(
        editingTpl.id,
        tplName,
        finalItems,
        editingTpl.label,
        targetScope
      );
      if (updated) {
        closeBuilder();
      }
    } else {
      const created = await addTemplate(tplName, finalItems, targetScope);
      if (created) {
        closeBuilder();
      }
    }
  };

  return (
    <div className="w-full max-w-full min-w-0 overflow-hidden rounded-xl border border-dashed border-slate-300 bg-surface2/50 p-3 dark:border-slate-700" data-testid="checkpoint-preset-bar">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 min-w-0">
        <p className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-sub">
          <Sparkles size={13} className="text-brand shrink-0" />
          <span>{tr("cp_preset_hdr", "Tambah preset checkpoint instan:")}</span>
          {activeDept && (
            <span className="rounded-md border border-brand/25 bg-brand/8 px-1.5 py-0.5 text-[10px] font-bold text-brand">
              Divisi {activeDept}
            </span>
          )}
          {activeIsProject && (
            <span
              className="rounded-md border border-sky-300/70 bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300"
              title="Di Board Project, Anda hanya melihat template divisi Anda sendiri dan template khusus Board Project ini"
            >
              {boardName ? `Project: ${boardName}` : "Board Project"}
            </span>
          )}
        </p>
        <div className="flex items-center gap-1.5">
          {currentCheckpoints.length > 0 && !creating && (
            <button
              type="button"
              onClick={openCreatorWithCurrent}
              className="inline-flex items-center gap-1 rounded-xl border border-brand/30 bg-brand/5 px-2.5 py-1 text-[11px] font-semibold text-brand hover:bg-brand/10 transition-colors cursor-pointer"
              data-testid="save-current-as-template-btn"
            >
              <BookmarkPlus size={12} />
              <span>{tr("cp_save_as_tpl_btn", "Simpan jadi Template")}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (creating) {
                closeBuilder();
              } else {
                openCreatorWithCurrent();
              }
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-brand/30 bg-surface px-2.5 py-1 text-[11px] font-semibold text-brand hover:bg-brand/5 transition-colors cursor-pointer shadow-2xs"
            data-testid="create-checkpoint-template-btn"
          >
            <Plus size={12} />
            <span>{creating ? tr("cp_close_tpl_btn", "Tutup") : tr("cp_create_tpl_btn", "Buat Template")}</span>
          </button>
        </div>
      </div>

      {allPresets.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border/80 bg-surface/60 px-3 py-2 text-[11px] text-sub">
          {activeIsProject ? (
            <>
              Belum ada template divisi <b className="text-ink">{activeDept}</b> atau template khusus Board Project ini. Klik{" "}
              <span className="font-semibold text-brand">+ Buat Template</span> lalu pilih simpan ke Divisi atau Board Project.
            </>
          ) : (
            <>
              Belum ada template checkpoint untuk divisi <b className="text-ink">{activeDept}</b>. Klik{" "}
              <span className="font-semibold text-brand">+ Buat Template</span> untuk membuat dan membagikan ke sesama divisi.
            </>
          )}
        </p>
      ) : (
        <div className="flex flex-wrap gap-1.5 w-full min-w-0">
          {allPresets.map((p) => {
            const creatorId = String(p.created_by || "").trim();
            const isOwner = Boolean(creatorId && me?.user_id && creatorId === String(me.user_id).trim());
            const isProjectTpl = p.scope === "project";
            const canEdit = activeIsProject || isProjectTpl ? isOwner : true;
            const creatorName =
              p.created_by_name || (creatorId ? userMap?.[creatorId]?.name : "") || "";
            const isConfirming =
              confirmDeleteTpl &&
              (confirmDeleteTpl.id ? confirmDeleteTpl.id === p.id : confirmDeleteTpl.label === p.label);
            const scopeTitleLabel = isProjectTpl
              ? `template Board Project`
              : `template divisi ${activeDept}`;
            return (
              <div
                key={p.id || p.label}
                className={`inline-flex max-w-full items-center rounded-xl border bg-surface hover:border-brand transition-colors shadow-2xs ${
                  isConfirming
                    ? "border-rose-400 bg-rose-50/50 dark:bg-rose-950/20"
                    : editingTpl && (editingTpl.id === p.id || editingTpl.label === p.label)
                      ? "border-brand bg-brand/5"
                      : isProjectTpl
                        ? "border-sky-300/80 dark:border-sky-800"
                        : "border-slate-200 dark:border-slate-700"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onApply(p.items)}
                  title={
                    isOwner
                      ? `Terapkan ${scopeTitleLabel} (dibuat oleh Anda)`
                      : creatorName
                        ? `Terapkan ${scopeTitleLabel} (dibagikan oleh ${creatorName})`
                        : `Terapkan ${scopeTitleLabel}`
                  }
                  className={`inline-flex items-center gap-1.5 pl-2.5 ${canEdit || isOwner ? "pr-1.5" : "pr-2.5"} py-1 text-xs font-semibold hover:text-brand transition-colors cursor-pointer`}
                  data-testid={`${testidPrefix}-${String(p.label).toLowerCase().replace(/[^a-z0-9]/g, "-")}`}
                >
                  <span>{p.label}</span>
                  <span className="text-[10px] text-sub font-normal">+{p.items.length} {tr("cp_stage_unit", "tahap")}</span>
                  {isProjectTpl && (
                    <span className="rounded bg-sky-100 px-1 py-0.2 text-[9px] font-bold text-sky-700 dark:bg-sky-950 dark:text-sky-300">
                      Project
                    </span>
                  )}
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openEditorForTemplate(p);
                    }}
                    title={tr("cp_edit_tpl_title", "Ubah template")}
                    className={`${isOwner ? "px-1" : "pl-1 pr-2.5"} text-sub hover:text-brand transition-colors cursor-pointer`}
                    data-testid={`edit-template-${p.id || p.label}`}
                  >
                    <Pencil size={11} />
                  </button>
                )}
                {isOwner && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setCreating(false);
                      setEditingTpl(null);
                      setConfirmDeleteTpl((prev) =>
                        prev && (prev.id ? prev.id === p.id : prev.label === p.label)
                          ? null
                          : { id: p.id, label: p.label }
                      );
                    }}
                    title={tr("cp_delete_tpl_title", "Hapus template")}
                    className={`pr-2 pl-0.5 transition-colors cursor-pointer ${
                      isConfirming ? "text-[#FF5364]" : "text-sub hover:text-[#FF5364]"
                    }`}
                    data-testid={`delete-template-${p.id || p.label}`}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {confirmDeleteTpl && (
        <div
          className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FF5364]/35 bg-[#FF5364]/10 px-3 py-2 text-xs"
          data-testid="confirm-delete-template-bar"
        >
          <p className="font-medium text-ink">
            {tr("cp_delete_tpl_confirm_prefix", "Yakin hapus template")}{" "}
            <span className="font-bold">"{confirmDeleteTpl.label}"</span>?
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={Boolean(deletingTplId)}
              onClick={() => setConfirmDeleteTpl(null)}
              className="btn-ghost h-7 px-2.5 text-[11px] font-semibold whitespace-nowrap"
              data-testid="cancel-delete-template-btn"
            >
              {tr("cp_tpl_cancel_btn", "Batal")}
            </button>
            <button
              type="button"
              disabled={Boolean(deletingTplId)}
              onClick={async () => {
                const key = confirmDeleteTpl.id || confirmDeleteTpl.label;
                setDeletingTplId(key);
                await removeTemplate(confirmDeleteTpl.id, confirmDeleteTpl.label);
                setDeletingTplId(null);
                setConfirmDeleteTpl(null);
              }}
              className="btn-accent h-7 bg-[#FF5364] hover:bg-[#e64454] px-2.5 text-[11px] font-bold text-white disabled:opacity-60 whitespace-nowrap"
              data-testid="confirm-delete-template-btn"
            >
              {deletingTplId ? tr("cp_sending_btn", "Mengirim…") : tr("cp_delete_tpl_confirm_btn", "Ya, Hapus")}
            </button>
          </div>
        </div>
      )}

      {creating && (
        <div className="mt-3 space-y-2.5 rounded-xl border bg-surface p-3 shadow-xs" data-testid="checkpoint-template-builder">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-xs font-bold text-ink">
                {editingTpl
                  ? tr("cp_tpl_editor_title", "Ubah Template Checkpoint")
                  : tr("cp_tpl_builder_title", "Buat Template Checkpoint Sendiri")}
              </span>
              <p className="text-[11px] text-sub">
                {activeIsProject
                  ? saveScope === "project"
                    ? `Disimpan ke Board Project ${boardName || "ini"} · hanya Anda yang dapat mengedit & menghapus`
                    : `Disimpan ke Divisi ${activeDept} (tidak terlihat oleh divisi lain) · hanya Anda yang dapat mengedit & menghapus`
                  : editingTpl
                    ? editingTpl.created_by && editingTpl.created_by === me?.user_id
                      ? `Divisi ${activeDept} · dibuat oleh Anda · hanya Anda yang dapat menghapus`
                      : editingTpl.creatorName
                        ? `Divisi ${activeDept} · dibagikan oleh ${editingTpl.creatorName} · hanya pembuat yang dapat menghapus`
                        : `Divisi ${activeDept} · hanya pembuat yang dapat menghapus`
                    : `Dibagikan khusus sesama divisi ${activeDept} · hanya Anda yang dapat menghapus`}
              </p>
            </div>
            <button
              type="button"
              onClick={closeBuilder}
              className="text-sub hover:text-ink p-0.5 cursor-pointer"
            >
              <X size={13} />
            </button>
          </div>

          {activeIsProject && (
            <div className="rounded-lg border border-border bg-surface2/60 p-2" data-testid="template-scope-picker">
              <p className="mb-1.5 text-[11px] font-semibold text-sub">
                {tr("cp_tpl_save_target_label", "Simpan & bagikan ke:")}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setSaveScope("division")}
                  className={`flex flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                    saveScope === "division"
                      ? "border-brand bg-brand/10 text-ink"
                      : "border-border bg-surface text-sub hover:border-brand/40"
                  }`}
                  data-testid="template-scope-division-btn"
                >
                  <span className="text-[11px] font-bold text-ink">
                    {tr("cp_tpl_scope_division", "Divisi Saya")} ({activeDept})
                  </span>
                  <span className="text-[10px] text-sub">
                    Hanya terlihat oleh Anda & sesama divisi {activeDept}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setSaveScope("project")}
                  className={`flex flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                    saveScope === "project"
                      ? "border-sky-500 bg-sky-50 text-ink dark:bg-sky-950/40"
                      : "border-border bg-surface text-sub hover:border-sky-400/60"
                  }`}
                  data-testid="template-scope-project-btn"
                >
                  <span className="text-[11px] font-bold text-ink">
                    {tr("cp_tpl_scope_project", "Board Project ini")}
                  </span>
                  <span className="text-[10px] text-sub">
                    Terlihat oleh anggota {boardName || "project ini"} · edit & hapus khusus Anda
                  </span>
                </button>
              </div>
            </div>
          )}

          <input
            value={tplName}
            onChange={(e) => setTplName(e.target.value)}
            placeholder={tr("cp_tpl_name_ph", "Nama template, mis. 🚀 Kampanye Sosmed")}
            className="h-8 w-full rounded-lg border bg-surface2 px-2.5 text-xs font-semibold text-ink outline-none focus:border-brand"
            data-testid="template-name-input"
          />
          <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
            {tplItems.map((item, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand/10 text-[10px] font-bold text-brand">
                  {idx + 1}
                </span>
                <input
                  value={item}
                  onChange={(e) =>
                    setTplItems((prev) => prev.map((x, i) => (i === idx ? e.target.value : x)))
                  }
                  placeholder={`${tr("cp_tpl_stage_ph_prefix", "Nama tahap")} ${idx + 1}…`}
                  className="h-7 flex-1 rounded-lg border bg-surface2 px-3 text-xs text-ink outline-none focus:border-brand"
                  data-testid={`template-stage-input-${idx}`}
                />
                {tplItems.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setTplItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-sub hover:text-rose-500 p-1 cursor-pointer"
                    title={tr("cp_tpl_remove_stage_title", "Hapus tahap")}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <input
              value={stageInput}
              onChange={(e) => setStageInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addStageToDraft();
                }
              }}
              placeholder={tr("cp_tpl_new_stage_ph", "Ketik tahap baru lalu klik + Tahap…")}
              className="h-8 flex-1 rounded-lg border bg-surface2 px-2.5 text-xs text-ink outline-none focus:border-brand"
              data-testid="template-new-stage-input"
            />
            <button
              type="button"
              onClick={() => {
                if (stageInput.trim()) addStageToDraft();
                else setTplItems((prev) => [...prev, ""]);
              }}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border bg-surface2 px-2.5 text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
              data-testid="template-add-stage-btn"
            >
              <Plus size={12} /> {tr("cp_tpl_add_stage_btn", "Tahap")}
            </button>
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={closeBuilder}
              className="h-8 rounded-lg border px-3 text-xs font-semibold text-sub hover:bg-surface2 cursor-pointer"
            >
              {tr("cp_tpl_cancel_btn", "Batal")}
            </button>
            <button
              type="button"
              onClick={handleSaveTemplate}
              className="btn-accent h-8 rounded-lg px-3.5 text-xs font-semibold cursor-pointer"
              data-testid="template-save-btn"
            >
              {editingTpl
                ? tr("cp_tpl_update_btn", "Simpan Perubahan")
                : tr("cp_tpl_save_btn", "Simpan Template")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ProgressBar({ value, small }) {
  const v = value ?? 0;
  const color = v === 100 ? "bg-emerald-500" : v >= 50 ? "bg-sky-500" : "bg-amber-500";
  return (
    <span className={`block w-full overflow-hidden rounded-full bg-surface2 ${small ? "h-1.5" : "h-2.5"}`}>
      <span
        className={`block h-full rounded-full transition-all duration-500 ${color}`}
        style={{ width: `${v}%` }}
      />
    </span>
  );
}

export function CommentItem({ c, t, reload, showCheckpoint }) {
  const { userMap, t: tr } = useApp();
  const [previewImg, setPreviewImg] = useState(null);
  const cp = showCheckpoint && c.checkpoint_id && (t.checkpoints || []).find((x) => x.id === c.checkpoint_id);
  const issue = c.kind === "issue";
  const attachments = Array.isArray(c.attachments) ? c.attachments.filter((a) => a && (a.id || a.url)) : [];
  const toggle = () => api.patch(`/tasks/${t.id}/comments/${c.id}`, { resolved: !c.resolved }).then(reload).catch((e) => toast.error(errMsg(e)));

  useEffect(() => {
    if (!previewImg) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape" || e.key === "Esc") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation?.();
        setPreviewImg(null);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [previewImg]);

  return (
    <>
      <div className="flex items-start gap-3" data-testid={`comment-${c.id}`}>
        <Link to={`/people/${c.author_id}`} className="mt-0.5 shrink-0 h-fit rounded-full">
          <Avatar user={userMap[c.author_id]} size={32} showStatus={false} />
        </Link>
        <div
          className={`min-w-0 flex-1 rounded-2xl border px-4 py-3 ${
            issue && !c.resolved
              ? "border-rose-300 bg-rose-50/80 dark:border-rose-800 dark:bg-rose-500/10"
              : "border-border/60 bg-surface2/65"
          }`}
        >
          <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <Link to={`/people/${c.author_id}`} className="font-bold text-ink hover:underline">
              {userMap[c.author_id]?.name || tr("task_user_fallback", "Pengguna")}
            </Link>
            <span className="text-[11px] text-sub">· {rel(c.created_at)}</span>
            {cp && (
              <span className="rounded-md bg-surface px-2 py-0.5 text-[10px] font-semibold text-sub border border-border/60">
                ↳ {cp.title}
              </span>
            )}
            {issue && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  c.resolved
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                    : "bg-rose-500 text-white"
                }`}
                data-testid={`comment-issue-badge-${c.id}`}
              >
                <AlertTriangle size={10} />
                {c.resolved ? tr("cp_issue_resolved", "Kendala selesai") : tr("cp_issue_active", "Kendala")}
              </span>
            )}
          </div>

          {Boolean(String(c.text || "").trim()) && (
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">
              <MentionText text={c.text} mentionIds={c.mention_ids} />
            </p>
          )}

          {attachments.length > 0 && (
            <div className={`${String(c.text || "").trim() ? "mt-2.5" : "mt-1"} flex flex-wrap gap-2`}>
              {attachments.map((att, idx) => {
                const src = resolveCommentAttachmentUrl(att);
                if (!src) return null;
                const isImg = isImageFileCandidate(att);
                if (!isImg) {
                  const badge = getDocBadgeMeta(att);
                  const sizeStr = formatDocSize(att.size);
                  return (
                    <div
                      key={att.id || att.url || idx}
                      className="group inline-flex max-w-full items-center gap-1.5 rounded-xl border border-border/80 bg-surface pl-3 pr-1.5 py-1.5 text-xs shadow-2xs transition hover:border-brand/60 hover:bg-surface2/50"
                      title={att.name || "Pratinjau dokumen"}
                    >
                      <button
                        type="button"
                        onClick={() => openDocumentPreview({ ...att, url: src })}
                        className="inline-flex min-w-0 items-center gap-2 text-left cursor-pointer"
                        data-testid={`comment-doc-${c.id}-${idx}`}
                      >
                        <span className={`inline-flex shrink-0 items-center justify-center rounded-md border px-1.5 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wide ${badge.badgeClass}`}>
                          {badge.label}
                        </span>
                        {att.sales_version && (
                          <span className="shrink-0 text-[11px] font-extrabold text-indigo-600 dark:text-indigo-400">
                            {att.sales_version}
                          </span>
                        )}
                        <span className="max-w-[200px] truncate font-semibold text-ink group-hover:text-brand">
                          {att.name || "Dokumen"}
                        </span>
                        {sizeStr && (
                          <span className="shrink-0 text-[11px] text-sub tabular-nums">
                            {sizeStr}
                          </span>
                        )}
                        <Eye size={13} className="shrink-0 text-sub transition group-hover:text-brand" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void downloadAttachment({ ...att, url: src }).catch((err) =>
                            toast.error(err?.message || "Gagal mengunduh file lampiran.")
                          );
                        }}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-sub transition hover:bg-surface2 hover:text-brand cursor-pointer"
                        title="Unduh lampiran"
                        aria-label="Unduh lampiran"
                        data-testid={`comment-doc-download-${c.id}-${idx}`}
                      >
                        <Download size={13} />
                      </button>
                    </div>
                  );
                }
                return (
                  <button
                    key={att.id || att.url || idx}
                    type="button"
                    onClick={() => setPreviewImg({ src, name: att.name || "gambar.png" })}
                    className="group relative overflow-hidden rounded-xl border border-border/80 bg-surface shadow-xs transition hover:border-brand/60 cursor-zoom-in"
                    title={att.name || "Lihat gambar"}
                    data-testid={`comment-img-${c.id}-${idx}`}
                  >
                    <img
                      src={src}
                      alt={att.name || "Lampiran komentar"}
                      loading="lazy"
                      className="max-h-52 max-w-[240px] object-cover transition duration-200 group-hover:scale-[1.02]"
                    />
                  </button>
                );
              })}
            </div>
          )}

          {issue && (
            <button
              onClick={toggle}
              className="mt-2.5 flex items-center gap-1 text-xs font-semibold text-brand hover:underline cursor-pointer"
              data-testid={`comment-resolve-${c.id}`}
            >
              {c.resolved ? (
                <>
                  <RotateCcw size={11} />
                  {tr("cp_reopen_btn", "Buka lagi")}
                </>
              ) : (
                <>
                  <CheckCircle2 size={11} />
                  {tr("cp_mark_done_btn", "Tandai selesai")}
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {previewImg &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] !m-0 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs"
            onClick={() => setPreviewImg(null)}
            role="dialog"
            aria-modal="true"
          >
            <div
              className="relative flex max-h-[90vh] max-w-[90vw] flex-col items-center gap-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex w-full items-center justify-between gap-3 rounded-xl bg-slate-900/90 px-4 py-2 text-xs text-white">
                <span className="truncate font-semibold">{previewImg.name}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      void downloadAttachment({ url: previewImg.src, name: previewImg.name }, previewImg.name).catch((err) =>
                        toast.error(err?.message || "Gagal mengunduh gambar.")
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 font-semibold hover:bg-white/25 cursor-pointer"
                  >
                    <Download size={13} />
                    <span>Unduh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewImg(null)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
                    aria-label="Tutup pratinjau"
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>
              <img
                src={previewImg.src}
                alt={previewImg.name}
                className="max-h-[78vh] max-w-[88vw] rounded-2xl object-contain shadow-2xl"
              />
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

function Thread({ t, cp, reload }) {
  const { users, userMap, me, t: tr } = useApp();
  const [text, setText] = useState("");
  const [mentionIds, setMentionIds] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [issue, setIssue] = useState(false);
  const [busy, setBusy] = useState(false);
  const list = (t.comments || []).filter((c) => c.checkpoint_id === cp.id);

  const handleAddFiles = async (files) => {
    const remaining = Math.max(0, 10 - attachments.length);
    if (remaining <= 0) {
      toast.error("Maksimal 10 gambar per komentar.");
      return;
    }
    const batch = files.slice(0, remaining);
    setUploading(true);
    try {
      for (const f of batch) {
        if (f.size > 10 * 1024 * 1024) {
          toast.error(`Ukuran ${f.name} melebihi 10 MB.`);
          continue;
        }
        const up = await uploadFile(f);
        if (up?.id || up?.url) {
          setAttachments((prev) => [...prev, up]);
        }
      }
    } catch (e) {
      toast.error(errMsg(e, "Gagal mengunggah gambar"));
    } finally {
      setUploading(false);
    }
  };

  const send = async () => {
    if ((!text.trim() && attachments.length === 0) || busy || uploading) return;
    const ids = extractCommentMentions(text, mentionIds, users);
    setBusy(true);
    try {
      await api.post(`/tasks/${t.id}/comments`, {
        text: text.trim(),
        attachments,
        checkpoint_id: cp.id,
        kind: issue ? "issue" : "update",
        mention_ids: ids,
      });
      const notifiedNames = ids
        .filter((uid) => uid !== me?.user_id)
        .map((uid) => userMap?.[uid]?.name)
        .filter(Boolean);
      if (notifiedNames.length > 0) {
        toast.success(`${tr("task_comment_sent_notif_prefix", "Komentar terkirim · Notifikasi dikirim ke")} ${notifiedNames.join(", ")}`);
      }
      setText("");
      setMentionIds([]);
      setAttachments([]);
      setIssue(false);
      reload();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3.5 border-t bg-surface2/40 p-3.5" data-testid={`checkpoint-thread-${cp.id}`}>
      {list.length > 0 ? (
        <div className="space-y-3">
          {list.map((c) => <CommentItem key={c.id} c={c} t={t} reload={reload} />)}
        </div>
      ) : (
        <p className="text-xs text-sub">{tr("cp_thread_empty", "Belum ada laporan untuk checkpoint ini.")}</p>
      )}
      <CommentMentionInput
        unified
        value={text}
        onChange={setText}
        mentionIds={mentionIds}
        onMentionIdsChange={setMentionIds}
        attachments={attachments}
        onAddFiles={handleAddFiles}
        onRemoveAttachment={(att, idx) =>
          setAttachments((prev) => prev.filter((x, i) => (att.id ? x.id !== att.id : i !== idx)))
        }
        uploading={uploading}
        onSubmit={send}
        placeholder={issue ? tr("cp_thread_issue_ph", "Ceritakan kendalanya… ketik @Nama untuk tag rekan") : tr("cp_thread_normal_ph", "Tulis progres atau diskusi… ketik @Nama untuk tag rekan")}
        testid={`checkpoint-comment-input-${cp.id}`}
        footerLeftExtra={
          <button
            type="button"
            onClick={() => setIssue(!issue)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
              issue
                ? "border-rose-400 bg-rose-500 text-white"
                : "border-border bg-surface text-sub hover:border-rose-300 hover:text-rose-600"
            }`}
            data-testid={`checkpoint-issue-toggle-${cp.id}`}
          >
            <Flag size={12} />
            <span>{tr("cp_report_issue_btn", "Kendala")}</span>
          </button>
        }
        footerRightSlot={
          <button
            type="button"
            onClick={send}
            disabled={busy || uploading || (!text.trim() && attachments.length === 0)}
            className="btn-accent h-8 px-4 text-xs font-semibold disabled:opacity-40 cursor-pointer"
            data-testid={`checkpoint-comment-submit-${cp.id}`}
          >
            {busy ? tr("cp_sending_btn", "Mengirim…") : tr("cp_send_btn", "Kirim")}
          </button>
        }
      />
    </div>
  );
}

export default function Checkpoints({ t, ro, patch, reload, members, emptyMessage }) {
  const { userMap, me, boards = [], t: tr } = useApp();
  const taskBoard = boards.find((b) => b && b.id === t?.board_id) || (t?.project_id ? boards.find((b) => b && b.project_id === t.project_id) : null);
  const taskDivision = t?.department || taskBoard?.department || "";
  const isProjectBoard = Boolean(
    isBoardCollaborative(taskBoard) ||
      t?.project_id ||
      ["semua divisi", "all", "kolaborasi", "all divisions"].includes(
        String(taskDivision || "").trim().toLowerCase()
      )
  );
  const defaultTaskPic = t.assignee_id || t.assignee_ids?.[0] || null;
  const pendingSet = getPendingAssigneeIdSet(t);
  const pendingIds = Array.from(pendingSet);
  const rawCps = t.checkpoints || [];
  const cps = rawCps.map((c, i) => {
    if (typeof c === "string") return { id: `cp_${i}`, title: c, assignee_id: null, unassigned: false, deadline: "", done: false };
    return {
      id: c.id || `cp_${i}`,
      title: c.title || "",
      assignee_id: c.assignee_id || null,
      unassigned: !!c.unassigned,
      deadline: c.deadline || "",
      done: !!c.done,
      started_at: c.started_at || null,
      done_at: c.done_at,
      done_by: c.done_by,
      notified_ready_for: c.notified_ready_for || null
    };
  });

  const [title, setTitle] = useState("");
  const [pic, setPic] = useState(null);
  const [deadline, setDeadline] = useState("");
  const [open, setOpen] = useState(null);

  const save = (list, customToast) => {
    const doneTotal = list.filter((c) => c.done).length;
    const nextProgress = list.length > 0 ? Math.round((doneTotal / list.length) * 100) : (t.status === "done" ? 100 : 0);
    const taskHasAssignees = (Array.isArray(t.assignee_ids) && t.assignee_ids.length > 0) || Boolean(t.assignee_id);
    const cpPics = Array.from(new Set(list.map((c) => c?.assignee_id).filter(Boolean)));
    const payload = { checkpoints: list, progress: nextProgress };
    if (!taskHasAssignees && cpPics.length > 0) {
      payload.assignee_ids = cpPics;
      payload.assignee_id = cpPics[0];
    }
    patch(payload, customToast);
  };

  const edit = (id, ch) => {
    const prevActiveIdx = cps.findIndex((c) => !c.done);
    const nowIso = new Date().toISOString();
    let nextList = cps.map((c) => (c.id === id ? { ...c, ...ch } : c));
    const nextActiveIdx = nextList.findIndex((c) => !c.done);
    const targetIdx = nextList.findIndex((c) => c.id === id);

    if (nextActiveIdx !== -1 && !nextList[nextActiveIdx].started_at) {
      nextList = nextList.map((c, idx) => (idx === nextActiveIdx ? { ...c, started_at: nowIso } : c));
    }

    let notifToast = undefined;
    if (ch.done === true && nextActiveIdx !== -1 && nextActiveIdx !== prevActiveIdx) {
      const reachedCp = nextList[nextActiveIdx];
      if (reachedCp?.assignee_id) {
        const picName = userMap[reachedCp.assignee_id]?.name || "PIC";
        notifToast = `${tr("cp_ready_notif_prefix", "Notifikasi dikirim ke")} ${picName}: "${tr("cp_ready_notif_msg_prefix", "Tugas")} "${t.title}" ${tr("cp_ready_notif_msg_suffix", "sudah siap dikerjakan, semangat ya!")}"`;
      }
    }
    if (ch.assignee_id && targetIdx === nextActiveIdx && !nextList[targetIdx]?.done) {
      const taskAssignedSet = new Set([
        ...(Array.isArray(t.assignee_ids) ? t.assignee_ids : []),
        ...(t.assignee_id ? [t.assignee_id] : []),
        ...cps.map((x) => x.assignee_id),
      ].filter(Boolean).map(String));
      const isAlreadyConfirmedPic =
        ch.assignee_id === me?.user_id ||
        (taskAssignedSet.has(String(ch.assignee_id)) && !pendingSet.has(String(ch.assignee_id)));
      if (isAlreadyConfirmedPic) {
        const picName = userMap[ch.assignee_id]?.name || "PIC";
        notifToast = `${tr("cp_ready_notif_prefix", "Notifikasi dikirim ke")} ${picName}: "${tr("cp_ready_notif_msg_prefix", "Tugas")} "${t.title}" ${tr("cp_ready_notif_msg_suffix", "sudah siap dikerjakan, semangat ya!")}"`;
      }
    }

    save(nextList, notifToast);
  };

  const [pingingId, setPingingId] = useState(null);
  const pingPic = async (cp) => {
    if (!cp?.assignee_id || pingingId === cp.id) return;
    setPingingId(cp.id);
    try {
      await api.post(`/tasks/${t.id}/checkpoints/${cp.id}/notify`);
      const picName = userMap[cp.assignee_id]?.name || "PIC";
      toast.success(`${tr("cp_ready_notif_prefix", "Notifikasi dikirim ke")} ${picName}: "${tr("cp_ready_notif_msg_prefix", "Tugas")} "${t.title}" ${tr("cp_ready_notif_msg_suffix", "sudah siap dikerjakan, semangat ya!")}"`);
    } catch (e) {
      toast.error(errMsg(e, tr("cp_notify_err", "Gagal mengirim notifikasi")));
    } finally {
      setPingingId(null);
    }
  };

  const add = () => {
    if (!title.trim()) return;
    const isFirstUncompleted = cps.every((c) => c.done);
    const effectivePic = pic || defaultTaskPic || null;
    const newCp = {
      id: `cp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      title: title.trim(),
      assignee_id: effectivePic,
      unassigned: false,
      deadline: deadline || "",
      done: false
    };
    const notifToast =
      isFirstUncompleted && effectivePic
        ? `${tr("cp_ready_notif_prefix", "Notifikasi dikirim ke")} ${userMap[effectivePic]?.name || "PIC"}: "${tr("cp_ready_notif_msg_prefix", "Tugas")} "${t.title}" ${tr("cp_ready_notif_msg_suffix", "sudah siap dikerjakan, semangat ya!")}"`
        : undefined;
    save([...cps, newCp], notifToast);
    setTitle("");
    setPic(null);
    setDeadline("");
  };

  const applyPreset = (items) => {
    const newItems = items.map((itemTitle, idx) => ({
      id: `cp_preset_${Date.now()}_${idx}`,
      title: itemTitle,
      assignee_id: defaultTaskPic || null,
      unassigned: false,
      deadline: "",
      done: false
    }));
    save([...cps, ...newItems]);
  };

  const doneCount = cps.filter((c) => c.done).length;
  const activeIdx = cps.findIndex((c) => !c.done);
  const approvalCount = (t.approvals?.approved_by || t.approval?.approved_by || []).length;
  const isLegalCard =
    ["legal_nda", "legal_pks", "legal", "legal_custom"].includes(String(t?.sales_task_kind || "").toLowerCase()) ||
    t?.board_id === "brd_div_legal" ||
    String(t?.department || "").trim().toLowerCase() === "legal";
  const isFullyDone = t.status === "done" || (approvalCount >= 2 && !isLegalCard);
  const approvalPct = isFullyDone ? 100 : approvalCount >= 2 ? 85 : approvalCount === 1 ? 50 : 0;
  const computedProgress = isFullyDone
    ? 100
    : cps.length > 0
      ? Math.round((doneCount / cps.length) * 100)
      : Math.max(t.progress ?? 0, approvalPct);

  return (
    <section className="w-full max-w-full min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-surface p-4 dark:border-slate-800" data-testid="task-checkpoints">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2">
          <Layers size={16} className="text-brand" />
          <h4 className="text-sm font-bold">{tr("cp_section_title", "Checkpoints")}</h4>
        </div>
        <div className="flex items-center gap-2" data-testid="task-progress-label">
          <span className="rounded-full bg-brand/10 px-2.5 py-0.5 text-xs font-bold text-brand whitespace-nowrap shrink-0">
            {computedProgress}% {tr("cp_progress_done_suffix", "Selesai")}
          </span>
          <span className="text-xs font-semibold text-sub whitespace-nowrap shrink-0">
            {doneCount}/{cps.length} {tr("cp_stage_count_label", "Tahap")}
          </span>
        </div>
      </div>

      <ProgressBar value={computedProgress} />

      {/* Preset & Custom Template bar */}
      {!ro && (
        <div className="mt-3">
          <CheckpointPresetBar
            onApply={applyPreset}
            currentCheckpoints={cps}
            department={taskDivision}
            boardId={t?.board_id || taskBoard?.id || ""}
            projectId={t?.project_id || taskBoard?.project_id || ""}
            boardName={taskBoard?.name || ""}
            isProjectBoard={isProjectBoard}
            testidPrefix="preset-detail-btn"
          />
        </div>
      )}

      {/* List of Checkpoints — 1 clean line per checkpoint */}
      <div className="mt-3 space-y-1.5">
        {cps.map((c, i) => {
          const cm = (t.comments || []).filter((x) => x.checkpoint_id === c.id);
          const issues = cm.filter((x) => x.kind === "issue" && !x.resolved).length;
          const isCurrentTurn = !c.done && i === activeIdx;
          const effectivePicId = c.assignee_id || (!c.unassigned ? defaultTaskPic : null);
          const picUser = effectivePicId ? userMap[effectivePicId] : null;
          const isCpOverdue = !c.done && c.deadline && new Date(`${String(c.deadline).slice(0, 10)}T23:59:59`) < new Date();
          const doneTitle = c.done && c.done_at
            ? `${tr("cp_done_at_prefix", "Selesai")} ${rel(c.done_at)}${c.done_by && userMap[c.done_by] ? ` ${tr("cp_done_by_prefix", "oleh")} ${userMap[c.done_by].name}` : ""}`
            : tr("cp_mark_done_btn", "Tandai selesai");

          return (
            <div
              key={c.id}
              className={`overflow-hidden rounded-xl border transition-all ${
                c.done
                  ? "border-emerald-200 bg-emerald-50/40 dark:border-emerald-900/50 dark:bg-emerald-950/20"
                  : issues
                  ? "border-rose-300 bg-rose-50/40 dark:border-rose-900/50 dark:bg-rose-950/20"
                  : isCurrentTurn
                  ? "border-sky-300 bg-sky-50/35 dark:border-sky-800/70 dark:bg-sky-950/20"
                  : "border-slate-200 bg-surface dark:border-slate-800"
              }`}
              data-testid={`checkpoint-${c.id}`}
            >
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 px-2.5 py-1.5 min-w-0">
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-bold text-[10px] ${
                    c.done
                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-200"
                      : isCurrentTurn
                      ? "bg-sky-500 text-white"
                      : "bg-surface2 text-sub"
                  }`}
                  title={isCurrentTurn ? tr("cp_active_stage_title", "Tahap aktif saat ini") : `${tr("cp_stage_num_prefix", "Tahap")} ${i + 1}`}
                >
                  {i + 1}
                </span>

                <button
                  type="button"
                  disabled={ro}
                  onClick={() => {
                    const isNowDone = !c.done;
                    if (isNowDone) playSound("task_done");
                    else playSound("click");
                    edit(c.id, {
                      done: isNowDone,
                      done_at: isNowDone ? new Date().toISOString() : null,
                      done_by: isNowDone ? me?.user_id : null
                    });
                  }}
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-all cursor-pointer ${
                    c.done
                      ? "border-emerald-500 bg-emerald-500 text-white"
                      : isCurrentTurn
                      ? "border-sky-400 bg-surface hover:border-emerald-500 hover:bg-emerald-50 dark:border-sky-600"
                      : "border-slate-300 bg-surface hover:border-emerald-500 hover:bg-emerald-50 dark:border-slate-700"
                  }`}
                  title={doneTitle}
                  aria-label={tr("cp_done_checkbox_aria", "Conteng selesai checkpoint")}
                  data-testid={`checkpoint-done-${c.id}`}
                >
                  {c.done ? (
                    <CheckCircle2 size={13} className="stroke-[2.5]" />
                  ) : (
                    <span className={`h-1.5 w-1.5 rounded-full ${isCurrentTurn ? "bg-sky-500" : "bg-slate-300 dark:bg-slate-600"}`} />
                  )}
                </button>

                <input
                  defaultValue={c.title}
                  key={c.title}
                  disabled={ro}
                  onBlur={(e) => e.target.value.trim() && e.target.value !== c.title && edit(c.id, { title: e.target.value })}
                  className={`min-w-0 w-full flex-1 bg-transparent text-xs sm:text-[13px] font-semibold outline-none truncate ${
                    c.done ? "text-slate-400 dark:text-slate-500 line-through" : "text-slate-800 dark:text-slate-100"
                  }`}
                  data-testid={`checkpoint-title-${c.id}`}
                />

                {/* Checkpoint Deadline */}
                <DatePicker
                  compact
                  value={c.deadline ? String(c.deadline).slice(0, 10) : ""}
                  disabled={ro}
                  onChange={(val) => edit(c.id, { deadline: val || "" })}
                  placeholder={tr("cp_deadline_ph", "Deadline")}
                  title={tr("cp_deadline_title", "Deadline checkpoint")}
                  className={`h-7 w-[104px] shrink-0 rounded-lg border px-2 text-[11px] font-medium ${
                    isCpOverdue
                      ? "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300"
                      : "bg-surface2 text-ink"
                  }`}
                  data-testid={`checkpoint-deadline-${c.id}`}
                />

                {/* Checkpoint PIC */}
                <div className="w-[106px] sm:w-[116px] shrink-0">
                  {ro ? (
                    <span
                      className={`text-[11px] truncate block ${
                        effectivePicId && pendingSet.has(String(effectivePicId))
                          ? "text-amber-600 dark:text-amber-400 font-semibold"
                          : "text-ink font-medium"
                      }`}
                      title={effectivePicId && pendingSet.has(String(effectivePicId)) ? "Menunggu konfirmasi penugasan via DM" : picUser?.name}
                    >
                      {picUser?.name || tr("cp_no_pic", "Tanpa PIC")}
                      {effectivePicId && pendingSet.has(String(effectivePicId)) ? " · Menunggu" : ""}
                    </span>
                  ) : (
                    <UserSelect
                      value={effectivePicId}
                      ids={members}
                      pendingIds={pendingIds}
                      emptyMessage={emptyMessage}
                      onChange={(v) => edit(c.id, { assignee_id: v, unassigned: !v })}
                      placeholder={tr("cp_pic_ph", "PIC")}
                      className="h-7 w-full rounded-xl border border-border bg-surface2/75 px-2.5 text-[11px] font-semibold outline-none"
                      testid={`checkpoint-pic-${c.id}`}
                    />
                  )}
                </div>

                {isCurrentTurn && picUser && !ro && (
                  <button
                    type="button"
                    onClick={() => pingPic(c)}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-sky-600 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300 transition-colors cursor-pointer"
                    title={`${tr("cp_ping_pic_prefix", "Kirim notif siap kerja ke")} ${picUser.name}`}
                    data-testid={`checkpoint-notify-${c.id}`}
                  >
                    <Bell size={12} />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setOpen(open === c.id ? null : c.id)}
                  className={`flex h-7 shrink-0 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition-colors cursor-pointer ${
                    open === c.id ? "bg-ink text-[var(--c-surface)]" : "bg-surface text-sub hover:bg-surface2"
                  }`}
                  title={tr("cp_discuss_title", "Komentar & kendala checkpoint")}
                  data-testid={`checkpoint-discuss-${c.id}`}
                >
                  <MessageCircle size={11} />
                  {cm.length}
                  {issues > 0 && (
                    <span className="flex items-center gap-0.5 text-rose-500 font-bold">
                      <AlertTriangle size={11} />
                      {issues}
                    </span>
                  )}
                </button>

                {!ro && (
                  <button
                    type="button"
                    onClick={() => save(cps.filter((x) => x.id !== c.id))}
                    className="flex h-7 w-6 shrink-0 items-center justify-center rounded-lg text-sub hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                    aria-label={tr("cp_delete_cp_title", "Hapus checkpoint")}
                    title={tr("cp_delete_cp_title", "Hapus checkpoint")}
                    data-testid={`checkpoint-remove-${c.id}`}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {open === c.id && <Thread t={t} cp={c} reload={reload} />}
            </div>
          );
        })}
      </div>

      {/* Add new checkpoint — clean 1-line row */}
      {!ro && (
        <div className="mt-3 flex flex-wrap sm:flex-nowrap items-center gap-1.5 min-w-0">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
            placeholder={tr("cp_add_ph", "Tambah checkpoint baru…")}
            className="h-9 min-w-0 w-full flex-1 basis-full sm:basis-0 rounded-xl border bg-surface2 px-3 text-xs outline-none focus:border-brand"
            data-testid="checkpoint-new-title"
          />
          <DatePicker
            compact
            value={deadline}
            onChange={setDeadline}
            placeholder={tr("cp_deadline_ph", "Deadline")}
            title={tr("cp_deadline_title", "Deadline checkpoint")}
            className="h-9 flex-1 sm:flex-initial sm:w-[108px] shrink-0 rounded-xl border bg-surface2 px-2.5 text-[11px] font-medium"
            data-testid="checkpoint-new-deadline"
          />
          <div className="flex-1 sm:flex-initial sm:w-[112px] shrink-0">
            <UserSelect
              value={pic}
              ids={members}
              pendingIds={pendingIds}
              emptyMessage={emptyMessage}
              onChange={setPic}
              placeholder={tr("cp_pic_ph", "PIC")}
              className="h-9 w-full rounded-xl border border-border bg-surface2/75 px-3 text-xs font-semibold outline-none"
              testid="checkpoint-new-pic"
            />
          </div>
          <button
            type="button"
            onClick={add}
            disabled={!title.trim()}
            title={tr("cp_add_btn", "Tambah")}
            aria-label={tr("cp_add_btn", "Tambah")}
            className="btn-accent flex h-9 w-9 items-center justify-center p-0 text-xs font-semibold disabled:opacity-40 shrink-0 cursor-pointer"
            data-testid="checkpoint-add-btn"
          >
            <Plus size={16} />
          </button>
        </div>
      )}
    </section>
  );
}


