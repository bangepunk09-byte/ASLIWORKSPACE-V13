import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { api, errMsg } from "../lib/api";
import { useApp } from "../context/AppContext";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "./ui/dialog";
import { AppSelect } from "./ui/select";

export function DivisionImpactBreakdown({ counts, loading, error, extraRows = [] }) {
  const { t: tr } = useApp();

  if (loading) {
    return (
      <div className="rounded-xl border border-border bg-surface2/40 px-3.5 py-3 space-y-2" data-testid="division-impact-loading">
        <div className="flex items-center gap-2 text-xs font-semibold text-sub">
          <Loader2 size={14} className="animate-spin text-[#FF5364]" />
          <span>{tr("div_del_calculating", "Menghitung rincian data terdampak...")}</span>
        </div>
        <div className="space-y-1.5 animate-pulse">
          <div className="h-3.5 w-3/4 rounded bg-border/60" />
          <div className="h-3.5 w-2/3 rounded bg-border/60" />
          <div className="h-3.5 w-1/2 rounded bg-border/60" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-[#FF5364]/30 bg-[#FF5364]/5 px-3.5 py-2.5 text-xs text-[#FF5364]">
        {error}
      </div>
    );
  }

  if (!counts) return null;

  const pendingInvTotal = Number(counts.invitations || 0) + Number(counts.access_requests || 0);
  const rows = [
    ...extraRows,
    {
      label: tr("div_del_row_boards_tasks", "Board & Tugas Divisi"),
      detail: `${counts.boards || 0} board · ${counts.tasks || 0} tugas`,
      total: Number(counts.boards || 0) + Number(counts.tasks || 0),
    },
    {
      label: tr("div_del_row_status_auto", "Status & Otomasi"),
      detail: `${counts.division_statuses || 0} status · ${counts.automations || 0} otomasi`,
      total: Number(counts.division_statuses || 0) + Number(counts.automations || 0),
    },
    {
      label: tr("div_del_row_groups_msgs", "Grup Resmi & Riwayat Pesan"),
      detail: `${counts.groups || 0} grup · ${counts.messages || 0} pesan`,
      total: Number(counts.groups || 0) + Number(counts.messages || 0),
    },
    {
      label: tr("div_del_row_drive", "Shortcut Direktori Drive"),
      detail:
        Number(counts.drive_shortcuts_updated || 0) > 0
          ? `${counts.drive_shortcuts || 0} dihapus · ${counts.drive_shortcuts_updated} dilepas`
          : `${counts.drive_shortcuts || 0} shortcut`,
      total: Number(counts.drive_shortcuts || 0),
    },
    {
      label: tr("div_del_row_inv_meetings", "Undangan Pending & Meeting"),
      detail: `${pendingInvTotal} undangan · ${counts.meetings || 0} meeting`,
      total: pendingInvTotal + Number(counts.meetings || 0),
    },
    {
      label: tr("div_del_row_labels_tpl", "Label & Template Checkpoint"),
      detail: `${counts.labels || 0} label · ${counts.checkpoint_templates || 0} template`,
      total: Number(counts.labels || 0) + Number(counts.checkpoint_templates || 0),
    },
  ];

  const hrCount = Number(counts.hr_records_detached || 0);
  const archiveCount = Number(counts.archive_records_detached || 0);

  return (
    <div className="space-y-3" data-testid="division-impact-breakdown">
      <div className="rounded-xl border border-border bg-surface2/35 overflow-hidden">
        <div className="flex items-center justify-between border-b border-border px-3.5 py-2 bg-surface2/60">
          <span className="text-xs font-semibold text-ink">
            {tr("div_del_permanent_header", "Data operasional dihapus permanen")}
          </span>
          <span className="font-mono text-xs font-bold tabular-nums text-[#FF5364]" data-testid="impact-total-permanent">
            {Number(counts.total_permanent_items || 0)} item
          </span>
        </div>
        <div className="divide-y divide-border/70">
          {rows.map((r, idx) => (
            <div key={idx} className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs">
              <span className="text-sub">{r.label}</span>
              <span
                className={`font-mono tabular-nums font-semibold ${
                  r.total > 0 ? "text-ink" : "text-sub/70"
                }`}
              >
                {r.detail}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-border px-3.5 py-2.5 text-xs text-sub leading-relaxed">
        <span className="font-semibold text-ink">
          {tr("div_del_preserved_title", "Data historis tetap aman:")}{" "}
        </span>
        <span className="font-mono tabular-nums font-semibold text-ink">{hrCount}</span>{" "}
        {tr("div_del_preserved_hr", "catatan HR (kandidat, offering, cuti/kontrak)")} ·{" "}
        <span className="font-mono tabular-nums font-semibold text-ink">{archiveCount}</span>{" "}
        {tr("div_del_preserved_arch", "arsip dokumen tetap disimpan tanpa label divisi.")}
      </div>
    </div>
  );
}

export function DivisionDeleteDialog({
  open,
  onOpenChange,
  divisions = [],
  allDivisions = [],
  groupId = null,
  title,
  description,
  confirmLabel,
  onConfirm,
}) {
  const { t: tr } = useApp();
  const [impact, setImpact] = useState(null);
  const [loading, setLoading] = useState(false);
  const [impactErr, setImpactErr] = useState("");
  const [reassignTo, setReassignTo] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const cleanDivs = useMemo(
    () => Array.from(new Set((divisions || []).map((d) => String(d || "").trim()).filter(Boolean))),
    [divisions]
  );

  const deletedLower = useMemo(
    () => new Set(cleanDivs.map((d) => d.toLowerCase())),
    [cleanDivs]
  );

  const targetOptions = useMemo(
    () =>
      Array.from(new Set((allDivisions || []).map((d) => String(d || "").trim()).filter(Boolean)))
        .filter((d) => !deletedLower.has(d.toLowerCase())),
    [allDivisions, deletedLower]
  );

  const divsKey = cleanDivs.join("|");

  useEffect(() => {
    if (!open || (!cleanDivs.length && !groupId)) {
      setImpact(null);
      setImpactErr("");
      setReassignTo("");
      return;
    }
    let cancelled = false;
    setLoading(true);
    setImpactErr("");
    setReassignTo("");
    api
      .post("/workspace/divisions/delete-impact", {
        divisions: cleanDivs,
        ...(groupId ? { group_id: groupId } : {}),
      })
      .then((r) => {
        if (!cancelled) setImpact(r.data);
      })
      .catch((e) => {
        if (!cancelled) setImpactErr(errMsg(e, "Gagal memuat rincian dampak penghapusan divisi."));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, divsKey, groupId]);

  const counts = impact?.counts || null;
  const affectedEmployees = Number(counts?.employees || 0);

  const handleConfirm = async () => {
    if (submitting || loading) return;
    setSubmitting(true);
    try {
      await onConfirm(reassignTo);
      onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  const displayTitle =
    title ||
    (cleanDivs.length === 1
      ? `${tr("div_del_title_single", "Hapus Divisi")} “${cleanDivs[0]}”?`
      : `${tr("div_del_title_multi", "Hapus")} ${cleanDivs.length} ${tr("div_del_title_suffix", "Divisi")}?`);

  return (
    <Dialog open={open} onOpenChange={(v) => !submitting && onOpenChange(v)}>
      <DialogContent className="bg-surface rounded-3xl max-w-lg" data-testid="division-delete-dialog">
        <DialogHeader>
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FF5364]/10 text-[#FF5364]">
              <AlertTriangle size={20} />
            </span>
            <div className="min-w-0 text-left">
              <DialogTitle className="text-base font-bold text-ink leading-snug">{displayTitle}</DialogTitle>
              <DialogDescription className="mt-1 text-xs text-sub leading-relaxed">
                {description ||
                  tr(
                    "div_del_desc",
                    "Seluruh data operasional yang terhubung ke divisi ini akan dihapus secara permanen dan tidak dapat dipulihkan."
                  )}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <DivisionImpactBreakdown counts={counts} loading={loading} error={impactErr} />

        {!loading && counts && (
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-ink">
              {tr("div_del_employees_label", "Akun Karyawan Terdampak")}{" "}
              <span className="font-mono tabular-nums text-sub font-normal">({affectedEmployees})</span>
            </label>
            <p className="text-xs text-sub leading-relaxed">
              {affectedEmployees > 0
                ? tr(
                    "div_del_employees_desc",
                    "Akun tetap aktif. Pilih divisi tujuan pemindahan atau kosongkan agar berstatus tanpa divisi:"
                  )
                : tr(
                    "div_del_employees_empty",
                    "Tidak ada karyawan aktif di divisi ini. Jika ada, akun tetap aktif."
                  )}
            </p>
            {affectedEmployees > 0 && (
              <AppSelect
                value={reassignTo}
                onChange={(e) => setReassignTo(e.target.value)}
                className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm font-medium"
                data-testid="division-reassign-select"
              >
                <option value="">
                  {tr("div_del_leave_empty_opt", "Kosongkan / Tanpa Divisi (akun tetap aktif)")}
                </option>
                {targetOptions.map((d) => (
                  <option key={d} value={d}>
                    {tr("div_del_move_prefix", "Pindahkan ke divisi:")} {d}
                  </option>
                ))}
              </AppSelect>
            )}
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-2 pt-1">
          <button
            type="button"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
            className="btn-ghost h-10 border px-4 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {tr("common_cancel", "Batal")}
          </button>
          <button
            type="button"
            disabled={loading || submitting}
            onClick={handleConfirm}
            className="h-10 rounded-full bg-[#FF5364] hover:bg-[#e64454] px-5 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-50"
            data-testid="confirm-division-delete-btn"
          >
            {submitting
              ? tr("div_del_deleting", "Menghapus…")
              : confirmLabel || tr("div_del_confirm_btn", "Ya, Hapus Permanen")}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
