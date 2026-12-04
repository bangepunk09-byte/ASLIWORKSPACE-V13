import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, GripVertical, RotateCcw, Save, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../context/AppContext";
import { api, errMsg } from "../lib/api";
import {
  DEFAULT_SIDEBAR_NAV,
  DEFAULT_SIDEBAR_ORDER,
  normalizeSidebarOrder,
} from "../lib/sidebarNav";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./ui/dialog";

const NAV_BY_ID = new Map(DEFAULT_SIDEBAR_NAV.map((item) => [item.id, item]));

const ACCESS_HINT_KEYS = {
  hr: ["nav_order_hint_hr", "Khusus akses HR"],
  sales: ["nav_order_hint_sales", "Khusus akses Sales"],
  archives: ["nav_order_hint_archives", "Khusus akses Arsip"],
  marketplace: ["nav_order_hint_marketplace", "Saat Marketplace aktif"],
};

export function SidebarOrderListEditor({ onSaved, compact = false }) {
  const { me, ws, setSession, reloadWs, t } = useApp();
  const isSuperAdmin = me?.role === "super_admin";

  const persistedOrder = useMemo(
    () => normalizeSidebarOrder(ws?.sidebar_order),
    [ws?.sidebar_order]
  );

  const [order, setOrder] = useState(persistedOrder);
  const [dragId, setDragId] = useState(null);
  const [dragOverId, setDragOverId] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setOrder(persistedOrder);
  }, [persistedOrder]);

  if (!isSuperAdmin) return null;

  const isDirty = order.join(",") !== persistedOrder.join(",");
  const isDefault = order.join(",") === DEFAULT_SIDEBAR_ORDER.join(",");

  const moveItem = (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= order.length) return;
    setOrder((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleDropOn = (targetId) => {
    if (!dragId || dragId === targetId) {
      setDragId(null);
      setDragOverId(null);
      return;
    }
    setOrder((prev) => {
      const fromIdx = prev.indexOf(dragId);
      const toIdx = prev.indexOf(targetId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
    setDragId(null);
    setDragOverId(null);
  };

  const saveOrder = async (nextOrder, successMsg) => {
    setSaving(true);
    try {
      const cleanOrder = normalizeSidebarOrder(nextOrder);
      const { data } = await api.patch("/workspace", { sidebar_order: cleanOrder });
      if (data && typeof data === "object") {
        setSession((s) => (s ? { ...s, workspace: data } : s));
      } else {
        await reloadWs();
      }
      toast.success(successMsg);
      onSaved?.(cleanOrder);
    } catch (err) {
      toast.error(errMsg(err, t("nav_order_err_save", "Gagal menyimpan urutan menu sidebar")));
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setOrder([...DEFAULT_SIDEBAR_ORDER]);
    saveOrder(DEFAULT_SIDEBAR_ORDER, t("nav_order_reset_ok", "Urutan menu sidebar dikembalikan ke default!"));
  };

  return (
    <div className="space-y-3" data-testid="sidebar-order-editor">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand/20 bg-brand/5 px-3 py-2 text-xs text-sub">
        <span className="flex items-center gap-2 text-ink font-medium">
          <ShieldCheck size={15} className="text-brand shrink-0" />
          <span>{t("nav_order_drag_hint", "Seret baris menu atau gunakan tombol panah untuk mengatur urutan menu sidebar bagi seluruh anggota workspace.")}</span>
        </span>
      </div>

      <div
        className={`divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface overflow-y-auto scroll-thin ${
          compact ? "max-h-[55vh]" : "max-h-[460px]"
        }`}
      >
        {order.map((id, idx) => {
          const item = NAV_BY_ID.get(id);
          if (!item) return null;
          const Icon = item.icon;
          const label = t(`nav_${item.id}`, item.label);
          const hintDef = ACCESS_HINT_KEYS[item.id];
          const hint = hintDef ? t(hintDef[0], hintDef[1]) : null;
          const isDragging = dragId === id;
          const isOver = dragOverId === id && dragId !== id;

          return (
            <div
              key={id}
              draggable
              onDragStart={(e) => {
                setDragId(id);
                try {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", id);
                } catch {}
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverId !== id) setDragOverId(id);
              }}
              onDragLeave={() => {
                if (dragOverId === id) setDragOverId(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                handleDropOn(id);
              }}
              onDragEnd={() => {
                setDragId(null);
                setDragOverId(null);
              }}
              data-testid={`sidebar-order-row-${id}`}
              className={`flex items-center justify-between gap-2.5 px-3 py-2.5 transition-colors select-none ${
                isDragging
                  ? "opacity-45 bg-surface2"
                  : isOver
                  ? "bg-brand/10 ring-1 ring-inset ring-brand/40"
                  : "hover:bg-surface2/60"
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span
                  className="cursor-grab active:cursor-grabbing text-sub/70 hover:text-ink shrink-0 p-0.5"
                  title={t("nav_order_drag_title", "Seret untuk memindahkan posisi")}
                >
                  <GripVertical size={15} />
                </span>
                <span className="w-5 text-center text-[11px] font-bold text-sub tabular-nums shrink-0">
                  {idx + 1}
                </span>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface2 text-ink">
                  <Icon size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs sm:text-sm font-semibold text-ink">{label}</p>
                  {hint && <p className="truncate text-[11px] text-sub">{hint}</p>}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={idx === 0 || saving}
                  onClick={() => moveItem(idx, -1)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200/80 dark:border-slate-700 bg-surface text-sub hover:bg-surface2 hover:text-ink disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  title={t("nav_order_move_up", "Naikkan posisi")}
                  data-testid={`sidebar-order-up-${id}`}
                >
                  <ArrowUp size={14} />
                </button>
                <button
                  type="button"
                  disabled={idx === order.length - 1 || saving}
                  onClick={() => moveItem(idx, 1)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200/80 dark:border-slate-700 bg-surface text-sub hover:bg-surface2 hover:text-ink disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  title={t("nav_order_move_down", "Turunkan posisi")}
                  data-testid={`sidebar-order-down-${id}`}
                >
                  <ArrowDown size={14} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          disabled={saving || (isDefault && !isDirty)}
          onClick={handleReset}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200/80 dark:border-slate-700 bg-surface px-3.5 text-xs font-semibold text-sub hover:bg-surface2 hover:text-ink disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
          data-testid="sidebar-order-reset-btn"
        >
          <RotateCcw size={13} />
          <span>{t("nav_order_reset_btn", "Reset Default")}</span>
        </button>

        <button
          type="button"
          disabled={saving || !isDirty}
          onClick={() => saveOrder(order, t("nav_order_save_ok", "Urutan menu sidebar berhasil diperbarui untuk seluruh workspace!"))}
          className="btn-accent inline-flex h-9 items-center gap-1.5 px-4 text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          data-testid="sidebar-order-save-btn"
        >
          <Save size={13} />
          <span>{saving ? t("common_saving", "Menyimpan...") : t("nav_order_save_btn", "Simpan Urutan")}</span>
        </button>
      </div>
    </div>
  );
}

export function SidebarOrderDialog({ open, onOpenChange }) {
  const { t } = useApp();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg rounded-3xl p-5 sm:p-6">
        <DialogHeader className="mb-2 text-left">
          <DialogTitle className="text-base sm:text-lg font-extrabold text-ink">
            {t("nav_order_dialog_title", "Atur Urutan Menu Sidebar")}
          </DialogTitle>
        </DialogHeader>
        <SidebarOrderListEditor compact onSaved={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
