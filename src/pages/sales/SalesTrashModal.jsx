import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Trash2,
  RotateCcw,
  AlertTriangle,
  ListTodo,
  Clock,
  Loader2,
  CheckCircle2,
} from "lucide-react";
import { toast } from "sonner";
import { api, invalidateApiGetCache } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "../../components/ui/dialog";
import HoldToConfirmButton from "../../components/ui/HoldToConfirmButton";
import {
  formatIdrCurrency,
  formatShortDateId,
  clearCachedSalesOverview,
  getLocalizedStageLabel,
} from "../../lib/salesUtils";

const TASK_STATUS_BADGE = {
  todo: { label: "To Do", cls: "border-brand/25 bg-brand/10 text-brand" },
  in_progress: { label: "In Progress", cls: "border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-800/70 dark:bg-sky-950/55 dark:text-sky-300" },
  in_review: { label: "In Review", cls: "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800/70 dark:bg-amber-950/55 dark:text-amber-300" },
  signing: { label: "Signing", cls: "border-violet-300 bg-violet-50 text-violet-700 dark:border-violet-800/70 dark:bg-violet-950/55 dark:text-violet-300" },
  done: { label: "Selesai", cls: "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300" },
};

function formatTrashedDateTime(iso) {
  if (!iso) return "-";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return formatShortDateId(iso);
    const datePart = formatShortDateId(iso);
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${datePart} · ${hh}:${mm}`;
  } catch {
    return formatShortDateId(iso);
  }
}

export default function SalesTrashModal({
  open,
  onClose,
  me,
  pipelineId = null,
  refreshNonce = 0,
  onTrashCountChange,
  onRestored,
  onPermanentlyDeleted,
}) {
  const { t } = useApp();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyActionKey, setBusyActionKey] = useState(null);
  const [confirmState, setConfirmState] = useState(null); // { mode: "single", item } | { mode: "empty", items }

  const onTrashCountChangeRef = useRef(onTrashCountChange);
  onTrashCountChangeRef.current = onTrashCountChange;
  const requestSeqRef = useRef(0);
  const wasOpenRef = useRef(false);

  const loadTrash = useCallback(async ({ silent = false } = {}) => {
    const seq = ++requestSeqRef.current;
    if (!silent) setLoading(true);
    try {
      invalidateApiGetCache("/sales/trash");
      const { data } = await api.get("/sales/trash", {
        params: pipelineId ? { pipeline_id: pipelineId } : undefined,
      });
      if (seq !== requestSeqRef.current) return;
      const nextItems = Array.isArray(data?.items) ? data.items : [];
      setItems(nextItems);
      onTrashCountChangeRef.current?.(nextItems.length);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      if (!silent) {
        toast.error(err?.response?.data?.detail || err?.message || t("sales_trash_err_load", "Gagal memuat data Trash"));
      }
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [t, pipelineId]);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      requestSeqRef.current += 1;
      setLoading(false);
      setConfirmState(null);
      return;
    }
    const isInitialOpen = !wasOpenRef.current;
    wasOpenRef.current = true;
    loadTrash({ silent: !isInitialOpen });
  }, [open, refreshNonce, loadTrash]);

  const deletableItems = useMemo(
    () => items.filter((it) => Boolean(it?.can_permanent_delete)),
    [items]
  );

  const handleRestore = async (item) => {
    if (!item?.id || busyActionKey) return;
    setBusyActionKey(`restore:${item.id}`);
    try {
      const { data } = await api.post(`/sales/trash/${item.id}/restore`);
      invalidateApiGetCache("/sales");
      invalidateApiGetCache("/tasks");
      clearCachedSalesOverview(me?.user_id, pipelineId || "default");

      const nextItems = items.filter((x) => x.id !== item.id);
      setItems(nextItems);
      onTrashCountChangeRef.current?.(nextItems.length);

      const restoredTasksCount = Number(
        data?.restored_tasks_count ?? item?.packaged_tasks_count ?? 0
      );
      toast.success(
        restoredTasksCount > 0
          ? `Deal ${item.company_name} & ${restoredTasksCount} ${t("sales_trash_toast_restored_tasks", "tugas terkait berhasil dipulihkan")}`
          : `Deal ${item.company_name} ${t("sales_trash_toast_restored", "berhasil dipulihkan")}`
      );
      onRestored?.(data);
    } catch (err) {
      toast.error(err?.response?.data?.detail || err?.message || t("sales_trash_err_restore", "Gagal memulihkan deal dari Trash"));
    } finally {
      setBusyActionKey(null);
    }
  };

  const handleConfirmPermanentDelete = async () => {
    if (!confirmState || busyActionKey) return;
    if (confirmState.mode === "single" && confirmState.item?.id) {
      const target = confirmState.item;
      setBusyActionKey(`perm:${target.id}`);
      try {
        const { data } = await api.delete(`/sales/trash/${target.id}`);
        invalidateApiGetCache("/sales");
        invalidateApiGetCache("/tasks");
        clearCachedSalesOverview(me?.user_id, pipelineId || "default");

        const nextItems = items.filter((x) => x.id !== target.id);
        setItems(nextItems);
        onTrashCountChangeRef.current?.(nextItems.length);

        const deletedTasksCount = Number(
          data?.deleted_tasks_count ?? target?.packaged_tasks_count ?? 0
        );
        toast.success(
          deletedTasksCount > 0
            ? `Deal ${target.company_name} & ${deletedTasksCount} ${t("sales_trash_toast_deleted_tasks", "tugas terkait dihapus permanen")}`
            : `Deal ${target.company_name} ${t("sales_trash_toast_deleted", "dihapus permanen")}`
        );
        setConfirmState(null);
        onPermanentlyDeleted?.(data);
      } catch (err) {
        toast.error(
          err?.response?.data?.detail || err?.message || t("sales_trash_err_delete", "Gagal menghapus permanen dari Trash")
        );
      } finally {
        setBusyActionKey(null);
      }
      return;
    }

    if (confirmState.mode === "empty") {
      setBusyActionKey("empty_all");
      try {
        const { data } = await api.delete("/sales/trash", {
          params: pipelineId ? { pipeline_id: pipelineId } : undefined,
        });
        invalidateApiGetCache("/sales");
        invalidateApiGetCache("/tasks");
        clearCachedSalesOverview(me?.user_id, pipelineId || "default");

        setConfirmState(null);
        await loadTrash({ silent: true });

        const dealsCount = Number(data?.deleted_deals_count ?? 0);
        const tasksCount = Number(data?.deleted_tasks_count ?? 0);
        toast.success(
          tasksCount > 0
            ? `${t("sales_trash_toast_emptied", "Trash dikosongkan")}: ${dealsCount} deal & ${tasksCount} tugas terkait`
            : `${t("sales_trash_toast_emptied", "Trash dikosongkan")} (${dealsCount} deal)`
        );
        onPermanentlyDeleted?.(data);
      } catch (err) {
        toast.error(err?.response?.data?.detail || err?.message || t("sales_trash_err_empty", "Gagal mengosongkan Trash"));
      } finally {
        setBusyActionKey(null);
      }
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onClose?.()}>
        <DialogContent className="flex max-h-[88dvh] w-[calc(100vw-1.5rem)] max-w-3xl flex-col gap-0 overflow-hidden rounded-2xl border border-border bg-[var(--c-surface)] p-0 sm:p-0 shadow-2xl">
          <DialogHeader className="shrink-0 border-b border-border bg-[var(--c-surface)] px-5 py-4 text-left">
            <div className="flex flex-wrap items-start justify-between gap-3 pr-9">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-800/70 dark:bg-rose-950/55 dark:text-rose-400">
                    <Trash2 className="h-4 w-4" />
                  </span>
                  <DialogTitle className="text-base font-extrabold text-ink">
                    {t("sales_trash_title", "Trash Sales Pipeline")}
                  </DialogTitle>
                  <span className="inline-flex h-5 items-center rounded-md border border-border bg-[var(--c-surface)] px-2 text-[11px] font-bold text-sub tabular-nums">
                    {items.length} {t("sales_trash_package_unit", "Paket Deal")}
                  </span>
                </div>
                <DialogDescription className="text-xs text-sub">
                  {t("sales_trash_desc", "Deal yang dihapus beserta seluruh tugas terkait disimpan sebagai 1 paket di Trash. Data baru hilang total setelah dihapus permanen.")}
                </DialogDescription>
              </div>

              {deletableItems.length > 0 && (
                <button
                  type="button"
                  disabled={Boolean(busyActionKey)}
                  onClick={() => setConfirmState({ mode: "empty", items: deletableItems })}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-700 transition hover:bg-rose-100 dark:border-rose-800/70 dark:bg-rose-950/55 dark:text-rose-300 dark:hover:bg-rose-900/60 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                  <span>{t("sales_trash_btn_empty", "Kosongkan Trash")}</span>
                </button>
              )}
            </div>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--c-surface)] px-5 py-4 space-y-3">
            {loading ? (
              <div className="flex flex-col items-center justify-center gap-2 py-12 text-sub">
                <Loader2 className="h-6 w-6 animate-spin text-brand" />
                <span className="text-xs font-medium">{t("sales_trash_loading", "Memuat paket deal di Trash...")}</span>
              </div>
            ) : items.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-[var(--c-surface)] px-6 py-12 text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-[var(--c-surface)] text-sub">
                  <Trash2 className="h-5 w-5" />
                </div>
                <p className="text-sm font-bold text-ink">{t("sales_trash_empty_title", "Trash masih kosong")}</p>
                <p className="max-w-md text-xs text-sub">
                  {t("sales_trash_empty_desc", "Deal yang dihapus dari Sales Pipeline akan masuk ke sini bersama seluruh tugas terkaitnya agar bisa dipulihkan atau dihapus permanen.")}
                </p>
              </div>
            ) : (
              items.map((item) => {
                const packagedTasks = Array.isArray(item.packaged_tasks) ? item.packaged_tasks : [];
                const isRestoring = busyActionKey === `restore:${item.id}`;
                const isDeletingPerm = busyActionKey === `perm:${item.id}`;

                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-border bg-[var(--c-surface)] p-4 shadow-xs space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-extrabold text-ink">
                            {item.company_name || t("sales_trash_unnamed_deal", "Deal Tanpa Nama")}
                          </span>
                          {(item.stage || item.stage_label) && (
                            <span className="inline-flex h-5 items-center rounded-md border border-border bg-[var(--c-surface)] px-2 text-[11px] font-semibold text-sub">
                              {getLocalizedStageLabel(item.stage, t, item.stage_label)}
                            </span>
                          )}
                          <span className="inline-flex h-5 items-center rounded-md border border-brand/20 bg-brand/10 px-2 text-[11px] font-bold text-brand tabular-nums">
                            {formatIdrCurrency(item.deal_value || 0)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-sub">
                          {item.client_pic_name && <span>{t("sales_col_client_pic", "PIC Klien")}: {item.client_pic_name}</span>}
                          {item.product_interest && <span>{t("sales_col_product", "Produk")}: {item.product_interest}</span>}
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock className="h-3 w-3 shrink-0" />
                            {t("sales_trash_deleted_by", "Dihapus oleh")} <strong className="text-ink">{item.trashed_by_name || "Tim Sales"}</strong> · {formatTrashedDateTime(item.trashed_at)}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {item.can_restore && (
                          <button
                            type="button"
                            disabled={Boolean(busyActionKey)}
                            onClick={() => handleRestore(item)}
                            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300 dark:hover:bg-emerald-900/60 disabled:opacity-50 cursor-pointer"
                          >
                            {isRestoring ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                            ) : (
                              <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                            )}
                            <span>{isRestoring ? t("sales_trash_restoring", "Memulihkan...") : t("sales_trash_btn_restore", "Pulihkan")}</span>
                          </button>
                        )}
                        {item.can_permanent_delete && (
                          <button
                            type="button"
                            disabled={Boolean(busyActionKey)}
                            onClick={() => setConfirmState({ mode: "single", item })}
                            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-700 transition hover:bg-rose-100 dark:border-rose-800/70 dark:bg-rose-950/55 dark:text-rose-300 dark:hover:bg-rose-900/60 disabled:opacity-50 cursor-pointer"
                          >
                            {isDeletingPerm ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5 shrink-0" />
                            )}
                            <span>{t("sales_trash_btn_perm_delete", "Hapus Permanen")}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="border-t border-border/70 pt-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-sub">
                          <ListTodo className="h-3.5 w-3.5 text-brand shrink-0" />
                          <span>{t("sales_trash_tasks_pkg", "Paket Tugas Terkait")}</span>
                        </span>
                        <span className="text-[11px] font-bold text-ink tabular-nums">
                          {packagedTasks.length} {t("sales_trash_task_unit", "tugas")}
                        </span>
                      </div>

                      {packagedTasks.length === 0 ? (
                        <p className="text-[11px] text-sub">
                          {t("sales_trash_no_tasks", "Tidak ada card tugas terhubung yang ikut dipindahkan untuk deal ini.")}
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {packagedTasks.map((pt) => {
                            const statusMeta = TASK_STATUS_BADGE[pt.status] || {
                              label: pt.status || "Aktif",
                              cls: "border-border bg-[var(--c-surface)] text-sub",
                            };
                            return (
                              <div
                                key={pt.id || pt.key}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 bg-slate-50/70 dark:bg-slate-800/35 px-3 py-2"
                              >
                                <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5">
                                  <span className="inline-flex h-5 shrink-0 items-center rounded border border-brand/25 bg-brand/10 px-1.5 text-[10px] font-bold text-brand tabular-nums">
                                    {pt.key || "Task"}
                                  </span>
                                  {pt.kind_label && (
                                    <span className="inline-flex h-5 shrink-0 items-center rounded border border-border bg-[var(--c-surface)] px-1.5 text-[10px] font-semibold text-sub">
                                      {pt.kind_label}
                                    </span>
                                  )}
                                  <span className="truncate text-xs font-semibold text-ink">
                                    {pt.title || "Tugas Sales Pipeline"}
                                  </span>
                                </div>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  {pt.board_name && (
                                    <span className="text-[10px] font-medium text-sub">
                                      {pt.board_name}
                                    </span>
                                  )}
                                  <span
                                    className={`inline-flex h-5 items-center rounded border px-1.5 text-[10px] font-bold ${statusMeta.cls}`}
                                  >
                                    {statusMeta.label}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-[var(--c-surface)] px-5 py-3">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-sub">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              {t("sales_trash_footer_note", "Memulihkan deal akan langsung mengembalikan seluruh tugas paketnya ke board aktif.")}
            </span>
            <button
              type="button"
              onClick={() => onClose?.()}
              className="inline-flex h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-border bg-[var(--c-surface)] px-3.5 text-xs font-bold text-ink transition hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {t("common_close", "Tutup")}
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Permanent Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(confirmState)}
        onOpenChange={(nextOpen) => !nextOpen && !busyActionKey && setConfirmState(null)}
      >
        <DialogContent className="flex max-w-md flex-col gap-0 overflow-hidden rounded-2xl border border-border bg-[var(--c-surface)] p-0 sm:p-0 shadow-2xl">
          <DialogHeader className="border-b border-border bg-rose-50 dark:bg-rose-950/40 px-5 py-4 text-left">
            <div className="flex items-center gap-2 pr-6">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 bg-rose-100 text-rose-700 dark:border-rose-800/70 dark:bg-rose-900/60 dark:text-rose-300">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <DialogTitle className="text-sm font-extrabold text-ink">
                {confirmState?.mode === "empty"
                  ? t("sales_trash_confirm_empty_title", "Kosongkan Seluruh Trash?")
                  : t("sales_trash_confirm_single_title", "Hapus Permanen Deal & Paket Tugas?")}
              </DialogTitle>
            </div>
            <DialogDescription className="pt-1 text-xs leading-relaxed text-sub">
              {confirmState?.mode === "empty" ? (
                <>
                  {t("sales_trash_confirm_empty_prefix", "Sebanyak")} <strong className="text-ink tabular-nums">{confirmState.items.length} deal</strong> {t("sales_trash_confirm_empty_desc", "beserta seluruh tugas terkait di dalamnya akan dihapus permanen dan tidak dapat dipulihkan kembali.")}
                </>
              ) : (
                <>
                  Deal <strong className="text-ink">{confirmState?.item?.company_name}</strong> &{" "}
                  <strong className="text-ink tabular-nums">
                    {Number(confirmState?.item?.packaged_tasks_count || 0)} {t("sales_trash_task_unit", "tugas")}
                  </strong>{" "}
                  {t("sales_trash_confirm_single_desc", "akan dihapus total dari workspace (Board, Task List, Pipeline, dan Laporan) dan tidak dapat dikembalikan.")}
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center justify-end gap-2 bg-[var(--c-surface)] px-5 py-3.5">
            <button
              type="button"
              disabled={Boolean(busyActionKey)}
              onClick={() => setConfirmState(null)}
              className="inline-flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-border bg-[var(--c-surface)] px-4 text-xs font-bold text-sub transition hover:bg-[var(--c-surface2)] hover:text-ink disabled:opacity-50 cursor-pointer"
            >
              {t("common_cancel", "Batal")}
            </button>
            <HoldToConfirmButton
              tone="danger"
              holdDurationMs={950}
              busy={Boolean(busyActionKey)}
              disabled={Boolean(busyActionKey)}
              onConfirm={handleConfirmPermanentDelete}
              holdLabel="Tahan untuk hapus..."
              title="Hapus permanen"
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-rose-600 px-4 text-xs font-bold text-white shadow-xs transition hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
            >
              {busyActionKey ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
              ) : (
                <Trash2 className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>
                {busyActionKey
                  ? t("sales_trash_deleting", "Menghapus...")
                  : confirmState?.mode === "empty"
                    ? t("sales_trash_btn_confirm_empty", "Ya, Kosongkan Trash")
                    : t("sales_trash_btn_confirm_perm", "Ya, Hapus Permanen")}
              </span>
            </HoldToConfirmButton>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
