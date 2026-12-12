import { useState } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, Pencil, Trash2, X, Check } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../lib/api";
import { DatePicker } from "../../components/ui/date-picker";
import { AppSelect } from "../../components/ui/select";
import {
  FORMAT_NAMES,
  fmtDec,
  fmtInt,
  fmtLongDate,
  fmtRate,
  safeExternalUrl,
  sourceLabel,
} from "./socialAnalyticsUtils";

export default function SocialPostDetailModal({ post, brandColor, onClose, onUpdated }) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [form, setForm] = useState(() => ({
    caption: post?.caption || "",
    account: post?.account || "",
    date: post?.date || "",
    format: post?.format || "Carousel",
    url: post?.url || "",
    views: post?.views ?? 0,
    reach: post?.reach ?? "",
    likes: post?.likes ?? 0,
    comments: post?.comments ?? 0,
    shares: post?.shares ?? 0,
    saves: post?.saves ?? 0,
    follows: post?.follows ?? "",
  }));

  if (!post) return null;

  const safeHref = safeExternalUrl(post.url);
  const metrics = [
    { label: "Engagement rate", value: fmtRate(post.er) },
    { label: "Views", value: fmtInt(post.views) },
    { label: "Reach", value: fmtInt(post.reach) },
    { label: "Total interaksi", value: fmtInt(post.engagement) },
    { label: "Likes", value: fmtInt(post.likes) },
    { label: "Komentar", value: fmtInt(post.comments) },
    { label: "Shares", value: `${fmtInt(post.shares)} (${fmtDec(post.sharesRate)}/1rb)` },
    { label: "Saves", value: `${fmtInt(post.saves)} (${fmtDec(post.savesRate)}/1rb)` },
    { label: "Follows", value: `${fmtInt(post.follows)} (${fmtDec(post.followsRate)}/1rb)` },
  ];

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.patch(`/marketing/posts/${post.id}`, {
        caption: form.caption,
        account: form.account,
        date: form.date,
        format: form.format,
        url: form.url,
        views: Number(form.views || 0),
        reach: form.reach === "" ? null : Number(form.reach),
        likes: Number(form.likes || 0),
        comments: Number(form.comments || 0),
        shares: Number(form.shares || 0),
        saves: Number(form.saves || 0),
        follows: form.follows === "" ? null : Number(form.follows),
      });
      toast.success("Data postingan diperbarui");
      setEditing(false);
      onUpdated?.();
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.error || "Gagal menyimpan perubahan postingan");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await api.delete(`/marketing/posts/${post.id}`);
      toast.success("Postingan dihapus");
      onUpdated?.();
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.error || "Gagal menghapus postingan");
    } finally {
      setDeleting(false);
    }
  };

  const modalNode = (
    <div
      className="fixed inset-0 z-[130] !m-0 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-sub">
              <span className="inline-flex items-center gap-1.5 font-bold text-ink">
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: brandColor || "#6747c7" }}
                />
                {post.brand}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-medium">@{post.account || "instagram"}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{fmtLongDate(post.date)}</span>
              <span aria-hidden="true">·</span>
              <span>{post.format}</span>
              <span aria-hidden="true">·</span>
              <span>{sourceLabel(post.source)}</span>
            </div>
            <h3 className="mt-1 text-base font-extrabold text-ink">Detail Konten</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-ghost h-8 w-8 rounded-full inline-flex items-center justify-center text-sub hover:text-ink shrink-0 cursor-pointer"
            aria-label="Tutup dialog"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        {editing ? (
          <form onSubmit={handleSave} className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-sub mb-1">Tanggal Publikasi</label>
                <DatePicker
                  value={form.date}
                  onChange={(v) => setForm((f) => ({ ...f, date: v }))}
                  clearable={false}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-sub mb-1">Format</label>
                <AppSelect
                  value={form.format}
                  onValueChange={(v) => setForm((f) => ({ ...f, format: v }))}
                  options={FORMAT_NAMES.map((name) => ({ value: name, label: name }))}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-sub mb-1">Akun Asal (@handle)</label>
                <input
                  type="text"
                  value={form.account}
                  onChange={(e) => setForm((f) => ({ ...f, account: e.target.value }))}
                  className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-sub mb-1">URL Postingan Instagram</label>
              <input
                type="url"
                value={form.url}
                onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
                placeholder="https://www.instagram.com/p/..."
                className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-sub mb-1">Caption</label>
              <textarea
                rows={4}
                value={form.caption}
                onChange={(e) => setForm((f) => ({ ...f, caption: e.target.value }))}
                className="w-full rounded-xl border border-border bg-surface2 p-3 text-sm text-ink"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { key: "views", label: "Views" },
                { key: "reach", label: "Reach" },
                { key: "likes", label: "Likes" },
                { key: "comments", label: "Komentar" },
                { key: "shares", label: "Shares" },
                { key: "saves", label: "Saves" },
                { key: "follows", label: "Follows" },
              ].map((field) => (
                <div key={field.key}>
                  <label className="block text-xs font-semibold text-sub mb-1">{field.label}</label>
                  <input
                    type="number"
                    min="0"
                    value={form[field.key]}
                    onChange={(e) => setForm((f) => ({ ...f, [field.key]: e.target.value }))}
                    className="h-9 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink tabular-nums"
                  />
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="btn-ghost h-9 px-4 rounded-full border border-border text-xs font-semibold text-ink cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="btn-accent h-9 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check size={14} />
                {saving ? "Menyimpan..." : "Simpan Perubahan"}
              </button>
            </div>
          </form>
        ) : (
          <div className="p-5 space-y-5">
            {/* Full Caption */}
            <div className="rounded-xl bg-surface2/70 p-4 text-sm leading-relaxed text-ink whitespace-pre-wrap break-words">
              {post.caption?.trim() || "Postingan tanpa caption."}
            </div>

            {/* 9-Metric Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-5 gap-y-4 border-t border-border pt-4">
              {metrics.map((m) => (
                <div key={m.label}>
                  <div className="text-[11px] font-semibold text-sub">{m.label}</div>
                  <div className="mt-0.5 text-base font-extrabold text-ink tabular-nums">
                    {m.value}
                  </div>
                </div>
              ))}
            </div>

            {/* Footer actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="btn-ghost h-9 px-3.5 rounded-full border border-border text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Pencil size={13} />
                  Edit Metrik
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={deleting}
                  className="btn-ghost h-9 px-3.5 rounded-full border border-border text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 size={13} />
                  {deleting ? "Menghapus..." : "Hapus"}
                </button>
              </div>
              {safeHref ? (
                <a
                  href={safeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-accent h-9 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ExternalLink size={13} />
                  Buka di Instagram
                </a>
              ) : (
                <span className="text-xs text-sub">Tautan Instagram tidak tersedia</span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalNode, document.body) : modalNode;
}
