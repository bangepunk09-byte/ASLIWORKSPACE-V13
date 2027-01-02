import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Loader2, MessageSquare, Send, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { api, fileUrl, errMsg } from "../../../lib/api";
import { type StudioComment, type StudioRole } from "../studioTypes";

export interface StudioCommentsDrawerProps {
  open: boolean;
  projectId: string;
  comments: StudioComment[];
  myRole: StudioRole;
  myUserId?: string;
  allowComments?: boolean;
  shareToken?: string | null;
  onCommentsChange: (next: StudioComment[]) => void;
  onClose: () => void;
}

function formatCommentTime(iso?: string) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString("id-ID", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function CommentAvatar({ name, avatarUrl }: { name?: string; avatarUrl?: string | null }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [avatarUrl]);
  const av = avatarUrl ? fileUrl(avatarUrl) : "";
  return (
    <div className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand/10 text-[10px] font-bold text-brand select-none">
      {av && !failed ? (
        <img
          src={av}
          alt={name || ""}
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        (name || "U").trim().charAt(0).toUpperCase()
      )}
    </div>
  );
}

export default function StudioCommentsDrawer({
  open,
  projectId,
  comments,
  myRole,
  myUserId,
  allowComments = true,
  shareToken,
  onCommentsChange,
  onClose,
}: StudioCommentsDrawerProps) {
  const [text, setText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const canComment =
    myRole === "owner" || ((myRole === "editor" || myRole === "commenter") && allowComments !== false);

  const reqHeaders = shareToken ? { "X-Studio-Share-Token": shareToken } : undefined;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean || !canComment) return;
    setSubmitting(true);
    try {
      const { data } = await api.post(
        `/asli-studio/projects/${projectId}/comments`,
        { text: clean },
        { headers: reqHeaders }
      );
      if (Array.isArray(data?.comments)) {
        onCommentsChange(data.comments);
      }
      setText("");
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengirim komentar."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleResolve = async (comment: StudioComment) => {
    try {
      const { data } = await api.patch(
        `/asli-studio/projects/${projectId}/comments/${comment.id}`,
        { resolved: !comment.resolved },
        { headers: reqHeaders }
      );
      if (Array.isArray(data?.comments)) {
        onCommentsChange(data.comments);
      }
    } catch (err) {
      toast.error(errMsg(err, "Gagal memperbarui komentar."));
    }
  };

  const handleDelete = async (comment: StudioComment) => {
    try {
      const { data } = await api.delete(
        `/asli-studio/projects/${projectId}/comments/${comment.id}`,
        { headers: reqHeaders }
      );
      if (Array.isArray(data?.comments)) {
        onCommentsChange(data.comments);
      }
    } catch (err) {
      toast.error(errMsg(err, "Gagal menghapus komentar."));
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          key="studio-comments-drawer"
          initial={{ opacity: 0, x: 18, scale: 0.985 }}
          animate={{
            opacity: 1,
            x: 0,
            scale: 1,
            transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
          }}
          exit={{
            opacity: 0,
            x: 14,
            scale: 0.988,
            pointerEvents: "none",
            transition: { duration: 0.16, ease: [0.32, 0.72, 0, 1] },
          }}
          className="fixed bottom-4 right-4 top-16 z-40 flex w-80 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-border bg-surface/95 shadow-2xl backdrop-blur-md will-change-transform"
        >
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <MessageSquare size={15} className="text-brand" />
          <h4 className="text-xs font-bold text-ink">Komentar ({comments.length})</h4>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex h-7 w-7 items-center justify-center rounded-full text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
        >
          <X size={14} />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3">
        {comments.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center text-xs text-sub">
            <MessageSquare size={22} className="mb-2 opacity-40" />
            <p className="font-semibold text-ink">Belum ada komentar</p>
            <p className="mt-0.5 text-[11px]">
              {canComment ? "Tulis catatan review untuk tim di bawah." : "Diskusi komentar akan muncul di sini."}
            </p>
          </div>
        ) : (
          comments.map((c) => {
            const canDelete = myRole === "owner" || (myUserId && c.author_id === myUserId);
            const canResolve = myRole !== "viewer";
            return (
              <div
                key={c.id}
                className={`rounded-xl border p-3 text-xs transition-opacity ${
                  c.resolved
                    ? "border-border/60 bg-surface2/40 opacity-65"
                    : "border-border bg-surface"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <CommentAvatar name={c.author_name} avatarUrl={c.author_avatar} />
                    <div className="min-w-0">
                      <div className="truncate text-[11.5px] font-semibold text-ink">{c.author_name}</div>
                      <div className="text-[10px] text-sub">{formatCommentTime(c.created_at)}</div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    {canResolve && (
                      <button
                        type="button"
                        onClick={() => handleToggleResolve(c)}
                        className={`flex h-6 w-6 items-center justify-center rounded-md cursor-pointer ${
                          c.resolved
                            ? "text-emerald-500 hover:bg-emerald-500/10"
                            : "text-sub hover:bg-surface2 hover:text-emerald-600"
                        }`}
                        title={c.resolved ? "Buka kembali" : "Tandai selesai"}
                      >
                        <CheckCircle2 size={13} />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDelete(c)}
                        className="flex h-6 w-6 items-center justify-center rounded-md text-sub hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                        title="Hapus komentar"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>
                <p className={`mt-2 whitespace-pre-wrap break-words text-[12px] leading-relaxed text-ink ${c.resolved ? "line-through" : ""}`}>
                  {c.text}
                </p>
              </div>
            );
          })
        )}
      </div>

      {canComment ? (
        <form onSubmit={handleSubmit} className="border-t border-border p-3">
          <div className="flex items-end gap-2">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={2}
              placeholder="Tulis komentar..."
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmit(e);
                }
              }}
              className="min-h-[42px] max-h-28 flex-1 resize-none rounded-xl border border-border bg-surface2/60 px-3 py-2 text-xs text-ink outline-none focus:border-brand"
            />
            <button
              type="submit"
              disabled={submitting || !text.trim()}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand text-white hover:bg-brand/90 disabled:opacity-40 cursor-pointer"
              title="Kirim komentar"
            >
              {submitting ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            </button>
          </div>
        </form>
      ) : (
        <div className="border-t border-border px-4 py-2.5 text-center text-[11px] text-sub">
          {myRole === "viewer"
            ? "Mode Hanya Lihat — komentar tidak dapat ditambahkan."
            : "Komentar dinonaktifkan oleh pemilik desain."}
        </div>
      )}
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
