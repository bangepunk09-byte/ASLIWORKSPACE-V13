import { useMemo, useRef } from "react";
import { ArrowUpRight, Download, FileText, RotateCcw, Send } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { useApp } from "../../context/AppContext";
import { downloadAttachment } from "../../lib/api";
import { Avatar } from "../../components/common";
import { isPreviewableDocument, openDocumentPreview } from "../../lib/docPreview";
import { useDraftText } from "../../hooks/useDraft";
import { formatShortDateId } from "../../lib/salesUtils";

export function formatFeedbackTimestamp(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return formatShortDateId(iso);
  const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${d.getDate()} ${months[d.getMonth()]} · ${hh}:${mm}`;
}

export function ReviewFeedbackComposer({
  label,
  placeholder,
  teamLabel,
  docLabel,
  taskId,
  taskKey,
  isCreate = false,
  createValue = "",
  onCreateChange,
  feedbackLog = [],
  legacyNote = "",
  legacyAuthor = null,
  me = null,
  sending = false,
  approving = false,
  onSend,
  onCloseDrawer,
  draftScopeKey = null,
}) {
  const { t: tr } = useApp();
  const [draft, setDraft, clearFeedbackDraft] = useDraftText(draftScopeKey, "", {
    enabled: Boolean(draftScopeKey && !isCreate),
  });
  const textareaRef = useRef(null);
  const listEndRef = useRef(null);

  const items = Array.isArray(feedbackLog) ? feedbackLog : [];
  const hasLegacyOnly = !isCreate && items.length === 0 && Boolean(String(legacyNote || "").trim());

  const renderedItems = useMemo(() => {
    if (items.length > 0) return items;
    if (!hasLegacyOnly) return [];
    return [
      {
        id: "legacy-note",
        author_name: legacyAuthor?.name || tr("sales_team_sales", "PIC Sales"),
        author_avatar: legacyAuthor?.avatar || "",
        author_role_label: legacyAuthor?.roleLabel || "PIC Sales",
        mode: "comment",
        text: String(legacyNote || "").trim(),
        created_at: legacyAuthor?.createdAt || "",
        attachments: [],
      },
    ];
  }, [items, hasLegacyOnly, legacyAuthor, legacyNote, tr]);

  const adjustHeight = (el, val) => {
    if (!el) return;
    if (!val) {
      el.style.height = "56px";
      return;
    }
    const maxAutoHeight = 200;
    if (el.scrollHeight > el.clientHeight && el.clientHeight < maxAutoHeight) {
      el.style.height = `${Math.min(el.scrollHeight, maxAutoHeight)}px`;
    }
  };

  const handleSubmit = async (mode = "comment") => {
    const clean = draft.trim();
    if (!clean || sending || approving || isCreate) return;
    const ok = await onSend?.(clean, mode);
    if (ok) {
      clearFeedbackDraft();
      setDraft("");
      if (textareaRef.current) {
        textareaRef.current.style.height = "56px";
      }
      setTimeout(() => {
        listEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 60);
    }
  };

  const roleColorCls = (roleLabel = "") => {
    const low = String(roleLabel || "").toLowerCase();
    if (low.includes("sales")) return "text-sky-600 dark:text-sky-400";
    if (low.includes("legal")) return "text-indigo-600 dark:text-indigo-400";
    if (low.includes("finance")) return "text-emerald-600 dark:text-emerald-400";
    return "text-sub";
  };

  const modeLabelMeta = (mode, version) => {
    if (mode === "approve") return { label: "Approved", cls: "text-emerald-600 dark:text-emerald-400" };
    if (mode === "version") return { label: version ? `Versi ${version}` : "Upload Versi", cls: "text-indigo-600 dark:text-indigo-400" };
    if (mode === "revision") return { label: "Minta Revisi", cls: "text-amber-600 dark:text-amber-400" };
    return null;
  };

  return (
    <div className="space-y-3">
      {label && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-semibold text-sub">{label}</label>
          {!isCreate && renderedItems.length > 0 && (
            <span className="text-[11px] font-medium text-sub tabular-nums">
              {renderedItems.length} komentar
            </span>
          )}
        </div>
      )}

      {/* Beranda-style 2-Way Comment Thread */}
      {!isCreate && (
        renderedItems.length > 0 ? (
          <div className="max-h-72 overflow-y-auto pr-1">
            <div className="divide-y divide-border/60">
              {renderedItems.map((item) => {
                const modeInfo = modeLabelMeta(item.mode, item.version);
                const atts = Array.isArray(item.attachments) ? item.attachments : [];
                const ts = formatFeedbackTimestamp(item.created_at);
                return (
                  <div
                    key={item.id || `${item.created_at}-${item.text?.slice(0, 12)}`}
                    className="flex items-start gap-2.5 py-2.5 first:pt-0.5 last:pb-0.5"
                  >
                    <Avatar
                      user={{ name: item.author_name, avatar: item.author_avatar }}
                      size={28}
                      showStatus={false}
                      className="mt-0.5 shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 leading-snug">
                        <span className="text-[12.5px] font-bold text-ink truncate max-w-[180px]">
                          {item.author_name || tr("sales_team_sales", "Tim Sales")}
                        </span>
                        {item.author_role_label && (
                          <span className={`text-[11px] font-semibold ${roleColorCls(item.author_role_label)}`}>
                            {item.author_role_label}
                          </span>
                        )}
                        {modeInfo && (
                          <span className={`text-[11px] font-semibold ${modeInfo.cls}`}>
                            · {modeInfo.label}
                          </span>
                        )}
                        {ts && (
                          <span className="text-[11px] text-sub tabular-nums">
                            · {ts}
                          </span>
                        )}
                        {item.task_id && item.task_key && (
                          <Link
                            to={`/tasks?task=${item.task_id}`}
                            onClick={() => onCloseDrawer?.()}
                            className="ml-auto inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold text-brand hover:underline"
                            title={tr("sales_drawer_feedback_sent_comment", "Tersinkron ke komentar {key}").replace(
                              "{key}",
                              item.task_key
                            )}
                          >
                            <span>{item.task_key}</span>
                            <ArrowUpRight className="h-3 w-3" />
                          </Link>
                        )}
                      </div>
                      {(item.text || atts.length > 0) && (
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          {item.text && (
                            <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-ink">
                              {item.text}
                            </p>
                          )}
                          {atts.map((a, idx) => {
                            const canPreview = isPreviewableDocument(a) && Boolean(a?.id || a?.file_id || a?.url || typeof a === "string");
                            const fileName = (typeof a === "object" && a ? a.name : "") || "Lampiran";
                            const triggerDownload = (e) => {
                              e?.stopPropagation?.();
                              void downloadAttachment(a).catch((err) =>
                                toast.error(err?.message || "Gagal mengunduh lampiran.")
                              );
                            };
                            if (canPreview) {
                              return (
                                <div
                                  key={(typeof a === "object" && a?.id) || `${item.id}-att-${idx}`}
                                  className="inline-flex items-center overflow-hidden rounded-md border border-border/80 bg-surface2/40 text-xs font-medium text-ink"
                                >
                                  <button
                                    type="button"
                                    onClick={() => openDocumentPreview(a)}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 hover:text-brand cursor-pointer"
                                    title="Klik untuk pratinjau dokumen"
                                  >
                                    <FileText className="h-3.5 w-3.5 shrink-0 text-sub" />
                                    <span className="max-w-[180px] truncate">{fileName}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={triggerDownload}
                                    className="inline-flex items-center justify-center border-l border-border/70 px-1.5 py-1 text-sub hover:bg-brand/10 hover:text-brand cursor-pointer"
                                    title={`Download ${fileName}`}
                                    aria-label={`Download ${fileName}`}
                                  >
                                    <Download className="h-3 w-3" />
                                  </button>
                                </div>
                              );
                            }
                            return (
                              <button
                                key={(typeof a === "object" && a?.id) || `${item.id}-att-${idx}`}
                                type="button"
                                onClick={triggerDownload}
                                className="inline-flex items-center gap-1 rounded-md border border-border/80 bg-surface2/40 px-2 py-0.5 text-xs font-medium text-ink hover:border-brand hover:text-brand cursor-pointer"
                                title={`Download ${fileName}`}
                              >
                                <FileText className="h-3.5 w-3.5 shrink-0 text-sub" />
                                <span className="max-w-[180px] truncate">{fileName}</span>
                                <Download className="h-3 w-3 shrink-0 text-sub" />
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div ref={listEndRef} />
          </div>
        ) : (
          <p className="py-1.5 text-xs text-sub">
            Belum ada diskusi. Tulis pesan untuk {teamLabel} atau PIC Sales di bawah.
          </p>
        )
      )}

      {/* Beranda-style Compact Avatar-Left Composer */}
      <div className={`flex items-start gap-2.5 ${!isCreate ? "border-t border-border/70 pt-3" : ""}`}>
        {!isCreate && (
          <Avatar user={me} size={28} showStatus={false} className="mt-1 shrink-0" />
        )}
        <div className="min-w-0 flex-1 rounded-xl border border-border bg-surface px-3 py-2 transition focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15">
          <textarea
            ref={textareaRef}
            rows={2}
            value={isCreate ? createValue : draft}
            onChange={(e) => {
              const nextVal = e.target.value;
              if (isCreate) {
                onCreateChange?.(nextVal);
              } else {
                setDraft(nextVal);
              }
              adjustHeight(e.target, nextVal);
            }}
            onKeyDown={(e) => {
              if (!isCreate && (e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                handleSubmit("comment");
              }
            }}
            placeholder={placeholder}
            className="block min-h-[56px] w-full resize-y bg-transparent text-[13px] leading-relaxed text-ink placeholder:text-sub/70 outline-none"
          />
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-sub">
              {isCreate ? (
                tr(
                  "sales_drawer_feedback_create_hint",
                  "Setelah deal disimpan, pesan bisa langsung dikirim ke komentar card & notifikasi {team}"
                ).replace("{team}", teamLabel)
              ) : taskKey ? (
                <>
                  Sinkron ke{" "}
                  {taskId ? (
                    <Link
                      to={`/tasks?task=${taskId}`}
                      onClick={() => onCloseDrawer?.()}
                      className="font-semibold text-brand hover:underline"
                    >
                      {taskKey}
                    </Link>
                  ) : (
                    <span className="font-semibold text-ink">{taskKey}</span>
                  )}{" "}
                  ({teamLabel}) · Ctrl+Enter kirim
                </>
              ) : (
                `Diskusi 2-arah ke ${teamLabel} · Ctrl+Enter kirim`
              )}
            </span>
            {!isCreate && (
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={!draft.trim() || sending || approving}
                  onClick={() => handleSubmit("revision")}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 text-[11px] font-bold text-amber-800 transition hover:bg-amber-100 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-900/60 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                  title="Kirim sebagai permintaan revisi (mereset approval ke pending)"
                >
                  <RotateCcw className="h-3 w-3 shrink-0" />
                  <span>{tr("sales_drawer_btn_revision", "Revisi")}</span>
                </button>
                <button
                  type="button"
                  disabled={!draft.trim() || sending || approving}
                  onClick={() => handleSubmit("comment")}
                  className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg bg-brand px-3 text-[11px] font-bold text-white shadow-2xs transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                  title="Kirim komentar tektokan tanpa mereset status approval"
                >
                  <Send className="h-3 w-3 shrink-0" />
                  <span>{sending ? tr("sales_drawer_sending", "Mengirim...") : "Kirim"}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
