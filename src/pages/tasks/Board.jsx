import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Paperclip, ListChecks, Plus, AlertTriangle, RotateCw, MoreHorizontal, Users, UserPlus, Archive, Trash2, ExternalLink, Copy, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { Avatar, AvatarStack, Labels, PriorityBadge, dueInfo, getTaskCompliance } from "../../components/common";
import { playSound } from "../../lib/sound";
import { ItemChip } from "./fields";
import { isBoardCollaborative } from "./boardScope";
import { recordDeletedTaskIds } from "../../lib/persistentMirror";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator
} from "../../components/ui/dropdown-menu";

function formatUpdatedAgo(iso, tr) {
  const justNow = tr ? tr("board_updated_just_now", "Baru saja diperbarui") : "Baru saja diperbarui";
  const prefix = tr ? tr("board_updated_prefix", "Diperbarui") : "Diperbarui";
  const minAgo = tr ? tr("board_unit_min_ago", "mnt lalu") : "mnt lalu";
  const hourAgo = tr ? tr("board_unit_hour_ago", "jam lalu") : "jam lalu";
  const dayAgo = tr ? tr("board_unit_day_ago", "hr lalu") : "hr lalu";
  if (!iso) return justNow;
  try {
    const d = new Date(iso);
    const now = new Date();
    const diffSec = Math.max(0, Math.floor((now.getTime() - d.getTime()) / 1000));
    if (diffSec < 60) return justNow;
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${prefix} ${diffMin} ${minAgo}`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `${prefix} ${diffHours} ${hourAgo}`;
    const diffDays = Math.floor(diffHours / 24);
    return `${prefix} ${diffDays} ${dayAgo}`;
  } catch {
    return justNow;
  }
}

function isLegalSigningTask(t, board) {
  return (
    ["legal_nda", "legal_pks", "legal", "legal_custom"].includes(String(t?.sales_task_kind || "").toLowerCase()) ||
    t?.board_id === "brd_div_legal" ||
    String(board?.department || t?.department || "").trim().toLowerCase() === "legal" ||
    String(board?.name || t?.board?.name || "").trim().toLowerCase() === "legal"
  );
}

export const TaskCard = memo(function TaskCard({ t, board, onOpen, done, draggable, onDragStart, onDragEnd, isDragging, justDropped = false, reload, onMoveTask }) {
  const { me, t: tr } = useApp();
  const [refreshing, setRefreshing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const canDeleteTask = useMemo(() => {
    const uid = me?.user_id;
    if (!uid || !t) return false;
    const reqIds = Array.isArray(t.requestor_ids) && t.requestor_ids.length > 0
      ? t.requestor_ids.filter(Boolean)
      : (t.requestor_id ? [t.requestor_id] : (t.created_by ? [t.created_by] : []));
    return reqIds.includes(uid);
  }, [me?.user_id, t]);

  const approvalCount = (t.approvals?.approved_by || t.approval?.approved_by || []).length;
  const isLegalCard = isLegalSigningTask(t, board);
  const isDoneStatus = Boolean(done || t.status === "done");
  const approvalPct = isDoneStatus || (approvalCount >= 2 && !isLegalCard) ? 100 : approvalCount >= 2 ? 85 : approvalCount === 1 ? 50 : 0;
  const progressVal = approvalCount >= 2 && (!isLegalCard || isDoneStatus)
    ? 100
    : Math.round(
        (t.checkpoints?.length || 0) > 0
          ? (t.progress ?? approvalPct)
          : Math.max(t.progress ?? 0, approvalPct)
      );
  const checkpointTotal = (t.checkpoints?.length || 0) + (t.checklist?.length || 0);
  const userIds = useMemo(
    () =>
      Array.from(new Set([
        ...(t.assignee_ids && t.assignee_ids.length ? t.assignee_ids : (t.assignee_id ? [t.assignee_id] : [])),
        ...(t.requestor_ids || (t.requestor_id ? [t.requestor_id] : [])),
        ...(t.collaborator_ids || [])
      ].filter(Boolean))),
    [t.assignee_ids, t.assignee_id, t.requestor_ids, t.requestor_id, t.collaborator_ids]
  );
  const userCount = Math.max(userIds.length, 1);

  const handleRefresh = async (e) => {
    e.stopPropagation();
    if (refreshing) return;
    setRefreshing(true);
    try {
      playSound("pop");
      const { data } = await api.get(`/tasks/${t.id}`);
      if (data && onMoveTask) {
        onMoveTask(t.id, data);
      } else if (reload) {
        await reload(true);
      }
      toast.success(`Tugas "${t.title}" berhasil disegarkan`);
    } catch (err) {
      toast.error(errMsg(err, "Gagal menyegarkan tugas"));
    } finally {
      setRefreshing(false);
    }
  };

  const handleArchive = async (e) => {
    e?.stopPropagation?.();
    setMenuOpen(false);
    try {
      playSound("pop");
      await api.patch(`/tasks/${t.id}`, { archived: true });
      toast.success(`Tugas "${t.title}" berhasil diarsipkan`);
      if (reload) await reload(true);
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengarsipkan tugas"));
    }
  };

  const handleDelete = async (e) => {
    e?.stopPropagation?.();
    setMenuOpen(false);
    if (!canDeleteTask) {
      toast.error("Hanya requestor yang dapat menghapus tugas ini.");
      return;
    }
    try {
      playSound("trash");
      await api.delete(`/tasks/${t.id}`);
      recordDeletedTaskIds([t.id]);
      toast.success(`Tugas "${t.title}" berhasil dihapus`);
      if (reload) await reload(true);
    } catch (err) {
      toast.error(errMsg(err, "Gagal menghapus tugas"));
    }
  };

  const handleCopyId = (e) => {
    e?.stopPropagation?.();
    setMenuOpen(false);
    const textToCopy = t.number_str || (t.number ? `#${t.number}` : t.id);
    navigator.clipboard.writeText(textToCopy);
    toast.success(`ID ${textToCopy} berhasil disalin`);
  };

  const isLockedDone = approvalCount >= 2 && (!isLegalCard || isDoneStatus);
  const canDrag = Boolean(draggable && !isLockedDone);

  return (
    <div
      draggable={canDrag}
      onDragStart={canDrag ? (e) => onDragStart?.(e, t.id) : undefined}
      onDragEnd={canDrag ? onDragEnd : undefined}
      onClick={() => onOpen(t.id)}
      data-testid={`task-card-${t.id}`}
      className={`cv-auto group relative w-full min-w-0 overflow-hidden ${canDrag ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"} rounded-2xl sm:rounded-[26px] border border-slate-100/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 text-left shadow-[0_4px_20px_rgba(0,0,0,0.03)] transition-[transform,box-shadow,opacity,border-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-0.5 hover:border-brand/20 hover:shadow-[0_10px_28px_-10px_rgba(15,23,42,0.14)] ${
        isDragging ? "opacity-35 scale-[0.96] -rotate-[1deg] shadow-none border-dashed border-brand" : "opacity-100 scale-100"
      } ${justDropped ? "animate-sales-card-settle ring-2 ring-brand/30" : ""}`}
      style={t.card_color ? { borderTop: `4px solid ${t.card_color}` } : undefined}
    >
      {/* Top Header: Updated X ago + icons */}
      <div className="flex items-center justify-between text-slate-400">
        <span className="text-[13px] font-medium tracking-tight text-[#64748B] dark:text-slate-400">
          {formatUpdatedAgo(t.updated_at || t.created_at, tr)}
        </span>
        <div className="flex items-center gap-1 text-slate-400" onClick={(e) => e.stopPropagation()}>
          {/* Panah melingkar: Refresh button */}
          <button
            type="button"
            onClick={handleRefresh}
            className={`rounded-full p-1.5 transition-colors duration-120 cursor-pointer ${
              refreshing
                ? "text-brand bg-brand/10 scale-105"
                : "text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            }`}
            aria-label={tr("board_refresh_task", "Segarkan tugas")}
            title={tr("board_refresh_task", "Segarkan tugas")}
            data-testid={`task-refresh-${t.id}`}
          >
            <RotateCw size={13} strokeWidth={2.2} className={refreshing ? "animate-spin text-brand" : ""} />
          </button>

          {/* Titik tiga: Dropdown menu for Delete / Archive */}
          <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                onClick={(e) => e.stopPropagation()}
                className={`rounded-full p-1.5 transition-colors cursor-pointer ${
                  menuOpen
                    ? "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    : "text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                }`}
                aria-label={tr("board_task_options", "Opsi tugas")}
                title={tr("board_task_options", "Opsi tugas")}
                data-testid={`task-menu-btn-${t.id}`}
              >
                <MoreHorizontal size={15} strokeWidth={2.2} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 p-1.5 shadow-xl rounded-2xl" onClick={(e) => e.stopPropagation()}>
              <DropdownMenuItem
                onClick={() => { setMenuOpen(false); onOpen(t.id); }}
                className="cursor-pointer gap-2.5 text-xs font-semibold py-2"
                data-testid={`task-menu-open-${t.id}`}
              >
                <ExternalLink size={14} className="text-sub" />
                <span>{tr("board_menu_open", "Buka Detail")}</span>
              </DropdownMenuItem>

              <DropdownMenuItem
                onClick={handleCopyId}
                className="cursor-pointer gap-2.5 text-xs font-semibold py-2"
                data-testid={`task-menu-copy-${t.id}`}
              >
                <Copy size={14} className="text-sub" />
                <span>{tr("board_menu_copy_id", "Salin ID Tugas")}</span>
              </DropdownMenuItem>

              <DropdownMenuSeparator className="my-1" />

              <DropdownMenuItem
                onClick={handleArchive}
                className="cursor-pointer gap-2.5 text-xs font-semibold py-2 text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                data-testid={`task-menu-archive-${t.id}`}
              >
                <Archive size={14} />
                <span>{tr("board_menu_archive", "Arsipkan Tugas")}</span>
              </DropdownMenuItem>

              {canDeleteTask && (
                <DropdownMenuItem
                  onClick={handleDelete}
                  className="cursor-pointer gap-2.5 text-xs font-semibold py-2 text-[#FF5364] hover:bg-[#FF5364]/10 focus:bg-[#FF5364]/10 focus:text-[#FF5364]"
                  data-testid={`task-menu-delete-${t.id}`}
                >
                  <Trash2 size={14} />
                  <span>{tr("board_menu_delete", "Hapus Tugas")}</span>
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Title */}
      <h3 className="mt-3.5 mb-2 text-[16px] font-bold leading-snug tracking-tight text-[#0F172A] dark:text-slate-100 line-clamp-2">
        <span className={done ? "line-through decoration-slate-400/80 text-slate-500 dark:text-slate-400 opacity-80" : ""}>
          {t.title}
        </span>
      </h3>

      {/* Item pill badge & Status compliance (On time / Overdue) */}
      <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
        {t.item_type && <ItemChip name={t.item_type} department={t.department || ""} small />}
        {(() => {
          const comp = getTaskCompliance(t);
          if (!comp) return null;
          const compLabel = comp === "On time"
            ? tr("compliance_on_time", "On time")
            : comp === "Overdue"
            ? tr("compliance_late", "Overdue")
            : tr("compliance_in_progress", "In Progress");
          return (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                comp === "On time"
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                  : comp === "Overdue"
                  ? "bg-[#FF5364]/12 text-[#FF5364] dark:bg-[#FF5364]/20 dark:text-[#FF7886]"
                  : "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  comp === "On time" ? "bg-emerald-500" : comp === "Overdue" ? "bg-[#FF5364]" : "bg-amber-500"
                }`}
              />
              {compLabel}
            </span>
          );
        })()}
        {t.delegation?.active && (
          <span
            className="inline-flex items-center gap-1 rounded-full bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300 px-2 py-0.5 text-[11px] font-bold"
            title={`Didelegasikan dari ${t.delegation.from_user_name || "rekan tim"} (${t.delegation.leave_category || "Cuti"})`}
            data-testid={`card-delegation-badge-${t.id}`}
          >
            Delegasi · {(t.delegation.from_user_name || "Tim").split(" ")[0]}
          </span>
        )}
      </div>

      {/* IP / Brand Labels */}
      {t.label_ids?.length > 0 && (
        <div className="mb-3">
          <Labels ids={t.label_ids} small />
        </div>
      )}

      {/* PROGRESS Section */}
      <div className="mb-4" data-testid={`card-progress-${t.id}`}>
        <p className="mb-2 text-[10px] font-black tracking-widest text-[#64748B] dark:text-slate-400 uppercase">
          {tr("board_progress_label", "PROGRES")}
        </p>
        <div className="flex items-center gap-3">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#E2E8F0] dark:bg-slate-800">
            <div
              className="h-full w-full origin-left rounded-full bg-[#10B981] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform"
              style={{ transform: `scaleX(${Math.min(100, Math.max(0, progressVal)) / 100})` }}
            />
          </div>
          <span className="text-[13px] font-extrabold tracking-tight text-[#0F172A] dark:text-slate-100 min-w-[34px] text-right">
            {progressVal}%
          </span>
        </div>
      </div>

      {/* Footer: Counters + Avatar Stack */}
      <div className="flex items-center justify-between pt-1">
        <div className="flex items-center gap-3.5 text-[13px] font-medium text-[#64748B] dark:text-slate-400">
          {/* Checkpoint / Checklist Icon & Count */}
          <span className="flex items-center gap-1.5" title={tr("board_checkpoints_title", "Checkpoint / Subtugas")}>
            <span className="flex h-4 w-4 items-center justify-center rounded-[4px] border-[1.75px] border-slate-400 dark:border-slate-500">
              <span className="h-1.5 w-1.5 rounded-[1px] bg-slate-400 dark:bg-slate-500" />
            </span>
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              {checkpointTotal || 1}
            </span>
          </span>

          {/* User / Team Icon & Count */}
          <span className="flex items-center gap-1.5" title={tr("board_collaborators_title", "Kolaborator & Assignee")}>
            <Users size={15} strokeWidth={2.2} className="text-slate-400 dark:text-slate-500" />
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              {userCount}
            </span>
          </span>

          {t.open_issues > 0 && (
            <span className="flex items-center gap-1 font-bold text-[#FF5364] text-xs" data-testid={`card-issue-indicator-${t.id}`}>
              <AlertTriangle size={13} />
              {t.open_issues}
            </span>
          )}
        </div>

        {/* Right Avatar Stack */}
        <div className="flex items-center">
          <AvatarStack ids={userIds} max={3} size={24} />
        </div>
      </div>
    </div>
  );
});

const BOARD_INITIAL_COL_LIMIT = 20;

const Board = memo(function Board({ tasks, onOpen, onNew, reload, onMoveTask, board, onInvite, statuses: propStatuses }) {
  const { statuses: wsStatuses, getStatusesForDivision, t: tr } = useApp();
  const statuses = Array.isArray(propStatuses) && propStatuses.length > 0
    ? propStatuses
    : (getStatusesForDivision ? getStatusesForDivision(board?.department) : wsStatuses);
  const [over, setOver] = useState(null);
  const [draggingId, setDraggingId] = useState(null);
  const [justDroppedId, setJustDroppedId] = useState(null);
  const [expandedCols, setExpandedCols] = useState({});
  const dark = document.documentElement.classList.contains("dark");

  // Activate horizontal slider mode ONLY when board has more than 4 statuses
  const useSlider = statuses.length > 4;
  const sliderRef = useRef(null);
  const autoScrollRafRef = useRef(null);
  const autoScrollVelRef = useRef(0);
  const trackRef = useRef(null);
  const [isThumbDragging, setIsThumbDragging] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [scrollState, setScrollState] = useState({
    left: 0,
    max: 0,
    clientWidth: 1,
    scrollWidth: 1,
    canLeft: false,
    canRight: false,
  });

  const syncSliderMetrics = useCallback(() => {
    const el = sliderRef.current;
    if (!el || !useSlider) return;
    const left = Math.max(0, Math.round(el.scrollLeft));
    const scrollWidth = Math.max(1, Math.round(el.scrollWidth));
    const clientWidth = Math.max(1, Math.round(el.clientWidth));
    const max = Math.max(0, scrollWidth - clientWidth);
    setScrollState((prev) => {
      if (
        prev.left === left &&
        prev.max === max &&
        prev.clientWidth === clientWidth &&
        prev.scrollWidth === scrollWidth
      ) {
        return prev;
      }
      return {
        left,
        max,
        clientWidth,
        scrollWidth,
        canLeft: left > 2,
        canRight: max - left > 2,
      };
    });
  }, [useSlider]);

  useEffect(() => {
    if (!useSlider) return;
    const el = sliderRef.current;
    if (!el) return;
    syncSliderMetrics();
    const onScroll = () => syncSliderMetrics();
    el.addEventListener("scroll", onScroll, { passive: true });
    let ro = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => syncSliderMetrics());
      ro.observe(el);
    }
    window.addEventListener("resize", syncSliderMetrics, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", syncSliderMetrics);
      if (ro) ro.disconnect();
    };
  }, [useSlider, syncSliderMetrics, board?.id, statuses.length]);

  useEffect(() => {
    if (useSlider && sliderRef.current) {
      sliderRef.current.scrollTo({ left: 0, behavior: "auto" });
      requestAnimationFrame(syncSliderMetrics);
    }
  }, [board?.id, useSlider, syncSliderMetrics]);

  const stopAutoScroll = useCallback(() => {
    autoScrollVelRef.current = 0;
    if (autoScrollRafRef.current) {
      cancelAnimationFrame(autoScrollRafRef.current);
      autoScrollRafRef.current = null;
    }
  }, []);

  useEffect(() => stopAutoScroll, [stopAutoScroll]);

  const handleSliderDragOver = useCallback(
    (e) => {
      if (!useSlider || !draggingId || !sliderRef.current) return;
      const rect = sliderRef.current.getBoundingClientRect();
      const edgeZone = 84;
      const distLeft = e.clientX - rect.left;
      const distRight = rect.right - e.clientX;
      let vel = 0;
      if (distLeft >= 0 && distLeft < edgeZone) {
        vel = -Math.round(((edgeZone - distLeft) / edgeZone) * 16) - 3;
      } else if (distRight >= 0 && distRight < edgeZone) {
        vel = Math.round(((edgeZone - distRight) / edgeZone) * 16) + 3;
      }
      autoScrollVelRef.current = vel;
      if (vel !== 0 && !autoScrollRafRef.current) {
        const step = () => {
          if (!sliderRef.current || autoScrollVelRef.current === 0) {
            autoScrollRafRef.current = null;
            return;
          }
          sliderRef.current.scrollLeft += autoScrollVelRef.current;
          autoScrollRafRef.current = requestAnimationFrame(step);
        };
        autoScrollRafRef.current = requestAnimationFrame(step);
      } else if (vel === 0) {
        stopAutoScroll();
      }
    },
    [useSlider, draggingId, stopAutoScroll]
  );

  const slideByColumns = useCallback(
    (dir) => {
      const el = sliderRef.current;
      if (!el || !useSlider) return;
      const step = Math.max(280, Math.round(el.scrollWidth / Math.max(1, statuses.length)));
      el.scrollBy({ left: dir * step, behavior: "smooth" });
      playSound("click");
    },
    [useSlider, statuses.length]
  );

  // Native-feeling horizontal scrollbar metrics (proportional grey thumb)
  const thumbWidthPct = useMemo(() => {
    if (!scrollState.scrollWidth || scrollState.max <= 0) return 100;
    return Math.min(100, Math.max(16, (scrollState.clientWidth / scrollState.scrollWidth) * 100));
  }, [scrollState.clientWidth, scrollState.scrollWidth, scrollState.max]);

  const thumbLeftPct = useMemo(() => {
    if (scrollState.max <= 0) return 0;
    const ratio = Math.min(1, Math.max(0, scrollState.left / scrollState.max));
    return ratio * (100 - thumbWidthPct);
  }, [scrollState.left, scrollState.max, thumbWidthPct]);

  const handleThumbPointerDown = useCallback((e) => {
    const el = sliderRef.current;
    const trackEl = trackRef.current;
    if (!el || !trackEl) return;
    e.preventDefault();
    e.stopPropagation();
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    if (maxScroll <= 0) return;

    const trackRect = trackEl.getBoundingClientRect();
    const thumbPx = (thumbWidthPct / 100) * trackRect.width;
    const usableTrack = Math.max(1, trackRect.width - thumbPx);
    const startX = e.clientX;
    const startScrollLeft = el.scrollLeft;

    setIsThumbDragging(true);
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";

    const onMove = (ev) => {
      const deltaX = ev.clientX - startX;
      const nextLeft = startScrollLeft + (deltaX / usableTrack) * maxScroll;
      el.scrollLeft = Math.min(maxScroll, Math.max(0, nextLeft));
    };

    const onUp = () => {
      setIsThumbDragging(false);
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }, [thumbWidthPct]);

  const handleTrackClick = useCallback((e) => {
    const el = sliderRef.current;
    const trackEl = trackRef.current;
    if (!el || !trackEl || e.target !== trackEl) return;
    const rect = trackEl.getBoundingClientRect();
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    if (maxScroll <= 0) return;
    const clickX = e.clientX - rect.left;
    const thumbPx = (thumbWidthPct / 100) * rect.width;
    const usableTrack = Math.max(1, rect.width - thumbPx);
    const ratio = Math.min(1, Math.max(0, (clickX - thumbPx / 2) / usableTrack));
    el.scrollTo({ left: ratio * maxScroll, behavior: "smooth" });
  }, [thumbWidthPct]);

  const handleBoardPanMouseDown = useCallback((e) => {
    if (!useSlider || e.button !== 0) return;
    const el = sliderRef.current;
    if (!el || el.scrollWidth <= el.clientWidth + 2) return;
    // Do not intercept card drags, clicks on buttons/inputs/links, or interactive controls
    if (
      e.target?.closest?.(
        '[draggable="true"], button, a, input, textarea, select, [role="button"], [role="menuitem"]'
      )
    ) {
      return;
    }
    const startX = e.clientX;
    const startScrollLeft = el.scrollLeft;
    let moved = false;
    const prevUserSelect = document.body.style.userSelect;

    const onMove = (ev) => {
      const dx = ev.clientX - startX;
      if (!moved && Math.abs(dx) > 4) {
        moved = true;
        setIsPanning(true);
        document.body.style.userSelect = "none";
      }
      if (moved) {
        el.scrollLeft = startScrollLeft - dx;
      }
    };

    const onUp = () => {
      if (moved) {
        setIsPanning(false);
        document.body.style.userSelect = prevUserSelect;
      }
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, [useSlider]);

  const { tasksByStatus, tasksById } = useMemo(() => {
    const buckets = new Map();
    for (const s of statuses) buckets.set(s.key, []);
    const firstKey = statuses[0]?.key;
    const idMap = new Map();
    for (const t of tasks) {
      idMap.set(t.id, t);
      const targetKey = t.status && buckets.has(t.status) ? t.status : firstKey;
      if (targetKey !== undefined) {
        buckets.get(targetKey).push(t);
      }
    }
    return { tasksByStatus: buckets, tasksById: idMap };
  }, [tasks, statuses]);

  const draggingBucketKey = useMemo(() => {
    if (!draggingId) return null;
    const dt = tasksById.get(draggingId);
    if (!dt) return null;
    return dt.status && tasksByStatus.has(dt.status) ? dt.status : (statuses[0]?.key || null);
  }, [draggingId, tasksById, tasksByStatus, statuses]);

  const moveTaskToStatus = useCallback(async (id, key) => {
    const t = tasksById.get(id);
    if (!t || t.status === key) return;

    const approvalCount = (t.approvals?.approved_by || t.approval?.approved_by || []).length;
    const prevStatus = t.status;
    const targetStatus = statuses.find((s) => s.key === key);
    const isDone = key === "done" || targetStatus?.is_done;
    const isLegalCard = isLegalSigningTask(t, board);
    const prevDone = prevStatus === "done" || Boolean(statuses.find((s) => s.key === prevStatus)?.is_done);
    if (approvalCount >= 2) {
      if (isLegalCard && !prevDone) {
        if (key !== "signing" && !isDone) {
          toast.error("Dokumen Legal sudah 2/2 Approved — hanya dapat berada di Signing atau dipindahkan ke Done.");
          return;
        }
      } else if (!isDone) {
        toast.error("Tugas sudah 2/2 Approved (100%) dan terkunci saklek di Done.");
        return;
      }
    }
    const nowIso = new Date().toISOString();

    let nextCompliance = t.deadline_compliance;
    if (isDone) {
      if (t.deadline) {
        nextCompliance = new Date(nowIso) <= new Date(t.deadline) ? "On time" : "Overdue";
      } else {
        nextCompliance = "On time";
      }
    } else if (prevStatus === "done") {
      if (t.deadline && new Date() > new Date(t.deadline)) {
        nextCompliance = "Overdue";
      } else {
        nextCompliance = "In Progress";
      }
    }

    if (onMoveTask) {
      onMoveTask(id, {
        status: key,
        completed_at: isDone ? nowIso : null,
        deadline_compliance: nextCompliance,
        updated_at: nowIso,
        progress: isDone ? 100 : key === "signing" ? Math.max(Number(t.progress) || 0, 90) : t.progress
      });
    }

    if (isDone) {
      playSound("task_done");
    } else {
      playSound("click");
    }

    try {
      const { data } = await api.patch(`/tasks/${id}`, { status: key, deadline_compliance: nextCompliance });
      if (data && onMoveTask) {
        onMoveTask(id, data);
      }
      toast.success(`Dipindahkan ke ${targetStatus?.name || key}`);
    } catch (er) {
      if (onMoveTask) {
        onMoveTask(id, { status: prevStatus });
      }
      toast.error(errMsg(er, tr("board_move_err", "Gagal memindahkan tugas")));
    }
  }, [tasksById, statuses, onMoveTask, tr]);

  const drop = async (e, key) => {
    e.preventDefault();
    e.stopPropagation();
    stopAutoScroll();
    const id = e.dataTransfer.getData("task") || draggingId;
    setOver(null);
    setDraggingId(null);
    if (id) {
      setJustDroppedId(id);
      setTimeout(() => {
        setJustDroppedId((cur) => (cur === id ? null : cur));
      }, 420);
    }
    await moveTaskToStatus(id, key);
  };

  const handleDragStart = useCallback((e, taskId) => {
    e.dataTransfer.setData("task", taskId);
    e.dataTransfer.effectAllowed = "move";
    setDraggingId(taskId);
  }, []);

  const handleDragEnd = useCallback(() => {
    stopAutoScroll();
    setDraggingId(null);
    setOver(null);
  }, [stopAutoScroll]);

  return (
    <div className="w-full min-w-0">
      {/* Mobile Status Quick-Jump Strip */}
      <div className="md:hidden mb-3 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {statuses.map((s) => {
          const count = (tasksByStatus.get(s.key) || []).length;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() =>
                document.getElementById(`kanban-col-${s.key}`)?.scrollIntoView({
                  behavior: "smooth",
                  inline: "center",
                  block: "nearest"
                })
              }
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border bg-surface px-3 text-xs font-semibold text-ink shadow-2xs active:scale-95"
            >
              <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
              <span className="capitalize">{s.name}</span>
              <span className="rounded-full bg-surface2 px-1.5 text-[10px] font-bold text-sub">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Desktop Horizontal Scrollbar Control — ONLY shown when statuses > 4 and scrollable */}
      {useSlider && scrollState.max > 2 && (
        <div
          onWheel={(e) => {
            const el = sliderRef.current;
            if (!el) return;
            const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
            if (delta !== 0) {
              e.preventDefault();
              el.scrollLeft += delta;
            }
          }}
          className="hidden md:flex items-center gap-3 mb-3 px-0.5 select-none"
          data-testid="board-slider-controls"
        >
          <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0">
            Geser kolom
          </span>

          {/* Proportional macOS-style horizontal scrollbar (neutral grey) */}
          <div
            ref={trackRef}
            onClick={handleTrackClick}
            role="scrollbar"
            aria-orientation="horizontal"
            aria-label="Geser kolom status tugas"
            aria-valuemin={0}
            aria-valuemax={scrollState.max}
            aria-valuenow={Math.min(scrollState.left, scrollState.max)}
            data-testid="board-slider-range"
            className="relative flex-1 h-2.5 rounded-full bg-slate-200/80 dark:bg-slate-800/80 cursor-pointer transition-colors hover:bg-slate-200 dark:hover:bg-slate-700/80"
          >
            <div
              onPointerDown={handleThumbPointerDown}
              className={`absolute top-0 bottom-0 rounded-full transition-colors ${
                isThumbDragging
                  ? "bg-slate-500/90 dark:bg-slate-400 cursor-grabbing"
                  : "bg-slate-400/75 hover:bg-slate-400 dark:bg-slate-600 dark:hover:bg-slate-500 cursor-grab"
              }`}
              style={{
                width: `${thumbWidthPct}%`,
                left: `${thumbLeftPct}%`,
              }}
              data-testid="board-slider-thumb"
            />
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => slideByColumns(-1)}
              disabled={!scrollState.canLeft}
              aria-label="Geser kolom ke kiri"
              data-testid="board-slider-prev"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200/90 dark:border-slate-700/80 bg-surface text-slate-500 dark:text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 active:scale-95 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
            >
              <ChevronLeft size={15} />
            </button>
            <button
              type="button"
              onClick={() => slideByColumns(1)}
              disabled={!scrollState.canRight}
              aria-label="Geser kolom ke kanan"
              data-testid="board-slider-next"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200/90 dark:border-slate-700/80 bg-surface text-slate-500 dark:text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 active:scale-95 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      )}

      <div className="relative">
        {/* Subtle edge scroll-hint gradients when slider is active */}
        {useSlider && scrollState.canLeft && (
          <div className="pointer-events-none hidden md:block absolute inset-y-0 left-0 z-10 w-6 rounded-l-3xl bg-gradient-to-r from-[var(--c-bg)]/70 to-transparent" />
        )}
        {useSlider && scrollState.canRight && (
          <div className="pointer-events-none hidden md:block absolute inset-y-0 right-0 z-10 w-6 rounded-r-3xl bg-gradient-to-l from-[var(--c-bg)]/70 to-transparent" />
        )}

        <div
          ref={useSlider ? sliderRef : null}
          onMouseDown={useSlider ? handleBoardPanMouseDown : undefined}
          onDragOver={useSlider ? handleSliderDragOver : undefined}
          onDragLeave={useSlider ? (e) => { if (!e.currentTarget.contains(e.relatedTarget)) stopAutoScroll(); } : undefined}
          className={
            useSlider
              ? `flex overflow-x-auto no-scrollbar max-md:snap-x max-md:snap-mandatory gap-3 md:gap-4 pb-2 -mx-3 px-3 sm:mx-0 sm:px-0 ${
                  isPanning ? "cursor-grabbing" : ""
                }`
              : "flex overflow-x-auto snap-x snap-mandatory gap-3 pb-2 -mx-3 px-3 sm:mx-0 sm:px-0 md:grid md:overflow-visible md:gap-4 md:[grid-template-columns:repeat(var(--cols),minmax(0,1fr))]"
          }
          style={!useSlider ? { "--cols": statuses.length } : undefined}
          data-testid="task-board"
          data-slider-mode={useSlider ? "true" : "false"}
        >
        {statuses.map((s) => {
          const col = tasksByStatus.get(s.key) || [];
          const colLimit = expandedCols[s.key] || BOARD_INITIAL_COL_LIMIT;
          const visibleCol = col.length > colLimit ? col.slice(0, colLimit) : col;
          const hiddenCount = col.length - visibleCol.length;
          const isColumnOver = over === s.key;
          return (
            <div
              key={s.key}
              id={`kanban-col-${s.key}`}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (over !== s.key) setOver(s.key);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) {
                  setOver(null);
                }
              }}
              onDrop={(e) => drop(e, s.key)}
              className={`flex shrink-0 flex-col rounded-2xl sm:rounded-3xl p-2.5 sm:p-3 border transition-[transform,box-shadow,border-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                useSlider
                  ? "w-[84vw] max-w-[330px] max-md:snap-center md:w-[calc((100%-32px)/3)] md:max-w-none md:min-w-[260px] lg:w-[calc((100%-48px)/4)] lg:min-w-[272px]"
                  : "w-[84vw] max-w-[330px] snap-center md:w-auto md:max-w-none min-w-0"
              } ${
                isColumnOver
                  ? "border-brand scale-[1.01] shadow-lg ring-2 ring-brand/15"
                  : "border-transparent scale-100 shadow-none"
              }`}
              style={{
                background: dark ? `${s.color}1A` : s.color
              }}
              data-testid={`kanban-column-${s.key}`}
            >
              {/* Column Header */}
              <div className="mb-3 flex items-center gap-2 px-1">
                <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-surface px-1.5 text-xs font-bold text-ink shadow-2xs">
                  {col.length}
                </span>
                <span className="flex-1 truncate font-bold text-ink text-sm sm:text-base capitalize">
                  {s.name}
                </span>
                <button
                  onClick={() => onNew(s.key)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sub hover:bg-surface hover:text-ink transition-colors cursor-pointer"
                  aria-label={`Tambah tugas ke ${s.name}`}
                  data-testid={`kanban-add-${s.key}`}
                >
                  <Plus size={16} />
                </button>
              </div>

              {/* Column Task List */}
              <div className="flex min-h-[120px] flex-1 flex-col gap-3">
                {visibleCol.map((t) => (
                  <TaskCard
                    key={t.id}
                    t={t}
                    board={board}
                    onOpen={onOpen}
                    done={s.is_done}
                    draggable
                    isDragging={draggingId === t.id}
                    justDropped={justDroppedId === t.id}
                    onDragStart={handleDragStart}
                    onDragEnd={handleDragEnd}
                    reload={reload}
                    onMoveTask={onMoveTask}
                  />
                ))}

                {hiddenCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedCols((prev) => ({
                        ...prev,
                        [s.key]: (prev[s.key] || BOARD_INITIAL_COL_LIMIT) + 30,
                      }))
                    }
                    className="flex h-9 items-center justify-center rounded-xl border bg-surface/80 text-xs font-bold text-ink hover:bg-surface transition-colors cursor-pointer"
                  >
                    Tampilkan +{Math.min(30, hiddenCount)} tugas lagi (tersisa {hiddenCount})
                  </button>
                )}

                {/* Drop Target Helper when dragging over empty column */}
                {isColumnOver && draggingId && draggingBucketKey !== s.key && (
                  <div className="pointer-events-none rounded-2xl border-2 border-dashed border-brand/60 bg-brand/5 p-4 text-center text-xs font-bold text-brand animate-pulse">
                    {tr("board_drop_move_prefix", "Lepas untuk pindahkan ke")} {s.name}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => onNew(s.key)}
                  className="btn-ghost mt-1 flex h-11 items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-[color:var(--c-border)] text-sm font-semibold text-sub hover:bg-surface hover:text-ink transition-colors cursor-pointer"
                >
                  {tr("board_add_task_btn", "+ Tugas Baru")}
                </button>
              </div>
            </div>
          );
        })}
        </div>
      </div>
    </div>
  );
});

export default Board;
