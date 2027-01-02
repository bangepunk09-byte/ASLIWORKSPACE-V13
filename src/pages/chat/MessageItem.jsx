import { memo, useMemo, useState, useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Reply, Smile, Pencil, Trash2, Pin, CheckSquare, FileText, MoreHorizontal, Check, CheckCheck, StickyNote, CheckCircle2, Clock, Eye, Paperclip, Download } from "lucide-react";
import { toast } from "sonner";
import { api, downloadAttachment, errMsg, fileUrl } from "../../lib/api";
import { playSound } from "../../lib/sound";
import { triggerReactionEffect } from "../../lib/reactionBurst";
import { updateMessageInCache } from "../../lib/workspaceCaches";
import { useApp } from "../../context/AppContext";
import { Avatar, StatusBadge, PriorityBadge, fmtTime, ImageLightbox, VerifiedBadge, buildMentionMatcher } from "../../components/common";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../../components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "../../components/ui/popover";
import { AppSelect } from "../../components/ui/select";
import HoldToConfirmButton from "../../components/ui/HoldToConfirmButton";
import PollCard from "./PollCard";
import ApprovalRequestCard from "./ApprovalRequestCard";
import AssistantReportCard, { detectAssistantReport } from "./AssistantReportCard";
import TaskAssignmentApprovalCard from "./TaskAssignmentApprovalCard";
import {
  SalesDailyTaskCard,
  SalesDailyTaskSummaryCard,
  SalesWeeklyRecapCard,
  SalesWeeklyRecapReportCard,
} from "./SalesDailyTaskCards";
import { StickerTile } from "./Composer";
import SmartLinkChip from "../../components/SmartLinkChip";
import { SMART_LINK_OR_URL_RX_SRC, parseSmartLinkToken, normalizeExplicitLinkInput } from "../../lib/smartLinks";
import { useDraftText } from "../../hooks/useDraft";
import { formatDocSize, getDocBadgeMeta, isImageFile, openDocumentPreview } from "../../lib/docPreview";
import ReactionBadges from "../../components/ReactionBadges";

const STICKY_THEMES = {
  amber: {
    card: "bg-amber-50/95 border-amber-200/90 dark:bg-amber-950/35 dark:border-amber-800/70",
    topBar: "#F59E0B",
    badge: "bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200",
    barFill: "bg-amber-500",
    checkBg: "bg-amber-500 border-amber-500 text-white",
  },
  emerald: {
    card: "bg-emerald-50/90 border-emerald-200/90 dark:bg-emerald-950/35 dark:border-emerald-800/70",
    topBar: "#10B981",
    badge: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200",
    barFill: "bg-emerald-500",
    checkBg: "bg-emerald-500 border-emerald-500 text-white",
  },
  sky: {
    card: "bg-sky-50/95 border-sky-200/90 dark:bg-sky-950/35 dark:border-sky-800/70",
    topBar: "#0EA5E9",
    badge: "bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-200",
    barFill: "bg-sky-500",
    checkBg: "bg-sky-500 border-sky-500 text-white",
  },
  rose: {
    card: "bg-rose-50/90 border-rose-200/90 dark:bg-rose-950/35 dark:border-rose-800/70",
    topBar: "#FF5364",
    badge: "bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-200",
    barFill: "bg-rose-500",
    checkBg: "bg-rose-500 border-rose-500 text-white",
  },
  violet: {
    card: "bg-violet-50/90 border-violet-200/90 dark:bg-violet-950/35 dark:border-violet-800/70",
    topBar: "#8B5CF6",
    badge: "bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-200",
    barFill: "bg-violet-500",
    checkBg: "bg-violet-500 border-violet-500 text-white",
  },
};

const StickyNoteMessageCard = memo(function StickyNoteMessageCard({ m }) {
  const { me, t: tr } = useApp();
  const [noteState, setNoteState] = useState(() => m.sticky_note || {});
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    if (m.sticky_note) setNoteState(m.sticky_note);
  }, [m.sticky_note]);

  const theme = STICKY_THEMES[noteState.color] || STICKY_THEMES.amber;
  const items = Array.isArray(noteState.items) ? noteState.items : [];
  const total = items.length;
  const doneCount = items.filter((it) => it?.done).length;
  const progress = total > 0 ? Math.round((doneCount / total) * 100) : noteState.completed ? 100 : (noteState.progress || 0);
  const isExecuted = total > 0 ? doneCount === total : Boolean(noteState.completed);

  const handleToggleItem = async (itemId) => {
    if (busyId === itemId) return;
    const prevState = noteState;
    const targetItem = items.find((it) => it.id === itemId);
    const nextDone = targetItem ? !targetItem.done : true;
    const myFirstName = (me?.name || "Anggota").split(" ")[0];
    const nextItems = items.map((it) =>
      it.id === itemId
        ? { ...it, done: nextDone, checked_by_name: nextDone ? myFirstName : undefined }
        : it
    );
    const nextDoneCount = nextItems.filter((it) => it.done).length;
    const nextProgress = total > 0 ? Math.round((nextDoneCount / total) * 100) : 0;
    const nextExecuted = total > 0 && nextDoneCount === total;

    const optimisticNote = {
      ...noteState,
      items: nextItems,
      done_count: nextDoneCount,
      total_count: total,
      progress: nextProgress,
      completed: nextExecuted,
    };
    setNoteState(optimisticNote);
    updateMessageInCache({ ...m, sticky_note: optimisticNote });

    if (nextExecuted && progress < 100) {
      playSound("task_done");
    } else {
      playSound(nextDone ? "check" : "uncheck");
    }

    setBusyId(itemId);
    try {
      const { data } = await api.post(`/messages/${m.id}/sticky-toggle`, { item_id: itemId });
      if (data?.message) {
        if (data.message.sticky_note) setNoteState(data.message.sticky_note);
        updateMessageInCache(data.message);
      }
    } catch (err) {
      setNoteState(prevState);
      updateMessageInCache({ ...m, sticky_note: prevState });
      toast.error(errMsg(err, tr("notes_sticky_toggle_err", "Gagal memperbarui checklist sticky note")));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className={`w-[min(22rem,calc(100vw-5.5rem))] sm:w-[360px] max-w-full rounded-2xl border border-t-[3px] p-3.5 sm:p-4 text-left text-ink shadow-sm ${theme.card}`}
      style={{ borderTopColor: theme.topBar }}
      data-testid={`message-sticky-note-${m.id}`}
    >
      {/* Header Badge & Progress */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${theme.badge}`}>
            <StickyNote size={10} />
            {tr("notes_group_card_badge", "Sticky Note")}
          </span>
          <h4 className="mt-1.5 text-sm font-extrabold text-ink break-words leading-snug">
            {noteState.title || tr("notes_default_title", "Catatan Checklist")}
          </h4>
        </div>

        <div
          className={`inline-flex shrink-0 items-center gap-1 font-mono text-xs font-extrabold tabular-nums ${
            isExecuted ? "text-emerald-700 dark:text-emerald-300" : "text-slate-700 dark:text-slate-200"
          }`}
        >
          {isExecuted && <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />}
          <span>
            {progress}%{isExecuted ? ` · ${tr("notes_status_done", "Terlaksana")}` : ""}
          </span>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="mt-2 flex items-center gap-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
          <div
            className={`h-full rounded-full transition-[width] duration-200 ${
              isExecuted ? "bg-emerald-500" : theme.barFill
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
        <span className="text-[10.5px] font-semibold text-sub tabular-nums shrink-0">
          {doneCount}/{total}
        </span>
      </div>

      {/* Interactive Checklist */}
      {items.length > 0 ? (
        <ul className="mt-2.5 space-y-1.5">
          {items.map((it) => (
            <li key={it.id}>
              <button
                type="button"
                onClick={() => handleToggleItem(it.id)}
                disabled={busyId === it.id}
                className="group/item flex w-full items-start gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-white/75 dark:hover:bg-slate-900/50 transition-colors cursor-pointer"
                data-testid={`group-sticky-check-${it.id}`}
              >
                <span
                  className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                    it.done
                      ? theme.checkBg
                      : "border-slate-400/70 bg-white/90 dark:border-slate-600 dark:bg-slate-900/70 group-hover/item:border-slate-600"
                  }`}
                >
                  {it.done && <Check size={11} strokeWidth={3} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={`block text-xs leading-relaxed break-words [overflow-wrap:anywhere] ${
                      it.done
                        ? "line-through text-slate-400 dark:text-slate-500"
                        : "text-slate-800 dark:text-slate-100 font-medium"
                    }`}
                  >
                    {renderInline(it.text, {}, false, [])}
                  </span>
                  {it.done && it.checked_by_name && (
                    <span className="block text-[10px] font-medium text-emerald-700/80 dark:text-emerald-300/80">
                      ✓ {tr("notes_group_checked_by_prefix", "Dicentang")} {it.checked_by_name}
                    </span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : noteState.content ? (
        <p className="mt-2 text-xs text-slate-700 dark:text-slate-200 whitespace-pre-line break-words">
          {renderInline(noteState.content, {}, false, [])}
        </p>
      ) : (
        <p className="mt-2 text-[11px] italic text-sub">
          {tr("notes_group_empty_points", "Belum ada poin checklist.")}
        </p>
      )}

      {noteState.extra_note && (
        <div className="mt-2.5 rounded-xl border border-black/10 dark:border-white/10 bg-white/60 dark:bg-slate-900/40 px-2.5 py-1.5 text-xs text-ink break-words">
          💬 {renderInline(noteState.extra_note, {}, false, [])}
        </div>
      )}

      {noteState.owner_name && (
        <p className="mt-2.5 pt-2 border-t border-black/8 dark:border-white/10 text-[10.5px] font-semibold text-sub">
          {tr("notes_group_owner_prefix", "Dari Sticky Note")} {noteState.owner_name}
        </p>
      )}
    </div>
  );
});

function parseSalesVersionScore(ver) {
  const m = String(ver || "").trim().match(/^v?(\d+)(?:\.(\d+))?/i);
  if (!m) return -1;
  return Number(m[1] || 0) * 1000 + Number(m[2] || 0);
}

function pickLatestVersionAttachments(list) {
  if (!Array.isArray(list) || list.length === 0) return [];
  let maxScore = -1;
  for (const a of list) {
    const score = parseSalesVersionScore(a?.sales_version);
    if (score > maxScore) maxScore = score;
  }
  if (maxScore >= 0) {
    return list.filter((a) => parseSalesVersionScore(a?.sales_version) === maxScore);
  }
  return list;
}

const prefetchedDealIds = new Set();
let salesDrawerPreloaded = false;
function prefetchSalesDealCard(dealId) {
  if (!salesDrawerPreloaded) {
    salesDrawerPreloaded = true;
    import("../sales/SalesDealDrawer").catch(() => {
      salesDrawerPreloaded = false;
    });
  }
  if (dealId && !prefetchedDealIds.has(dealId)) {
    prefetchedDealIds.add(dealId);
    api.get(`/sales/deals/${encodeURIComponent(dealId)}`).catch(() => {
      prefetchedDealIds.delete(dealId);
    });
  }
}

const TaskPreview = memo(function TaskPreview({ m }) {
  const { userMap, me, tasks: ctxTasks = [], subscribe, t: tr } = useApp();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [task, setTask] = useState(m.task || {});
  const [lightboxImg, setLightboxImg] = useState(null);

  useEffect(() => {
    if (m.task) setTask(m.task);
  }, [m.task]);

  useEffect(() => {
    return subscribe((e) => {
      if (e.type === "tasks:changed" && e.task?.id === task.id) {
        setTask((prev) => {
          const keepFrozenAtts =
            m.type === "approval_card" &&
            (Array.isArray(m.shared_attachments) || (Array.isArray(prev?.attachments) && prev.attachments.length > 0));
          return {
            ...(prev || {}),
            ...e.task,
            ...(keepFrozenAtts ? { attachments: m.shared_attachments || prev?.attachments } : {}),
            ...(m.shared_link_url ? { link_url: m.shared_link_url } : {}),
          };
        });
      } else if (e.type === "message:update" && e.data?.id === m.id) {
        if (e.data.task || e.data.approvals) {
          setTask((prev) => ({
            ...(prev || {}),
            ...(e.data.task || {}),
            ...(e.data.approvals ? { approvals: e.data.approvals, approval: e.data.approvals } : {})
          }));
        }
      }
    });
  }, [subscribe, task.id, m.id, m.type, m.shared_attachments, m.shared_link_url]);

  const liveTask = useMemo(
    () => (Array.isArray(ctxTasks) ? ctxTasks.find((x) => x && x.id === (task?.id || m.task_id)) : null),
    [ctxTasks, task?.id, m.task_id]
  );
  const t = liveTask ? { ...(task || {}), ...liveTask } : (task || {});
  const previewHref = normalizeExplicitLinkInput(
    (m.type === "approval_card" ? (m.shared_link_url || task?.link_url) : "") || t.link_url || task?.link_url || ""
  );
  const taskAttachments = useMemo(() => {
    const frozenAtts = Array.isArray(m.shared_attachments) ? m.shared_attachments : null;
    const embeddedAtts = Array.isArray(task?.attachments) ? task.attachments : [];
    const liveAtts = Array.isArray(t.attachments) ? t.attachments : [];
    const msgAtts = Array.isArray(m.attachments) ? m.attachments : [];
    const raw =
      frozenAtts !== null
        ? frozenAtts
        : m.type === "approval_card" && embeddedAtts.length > 0
        ? embeddedAtts
        : liveAtts.length > 0
        ? liveAtts
        : embeddedAtts.length > 0
        ? embeddedAtts
        : msgAtts;
    const valid = raw.filter((a) => a && (a.id || a.url || a.name));
    return pickLatestVersionAttachments(valid);
  }, [m.shared_attachments, m.type, t.attachments, task?.attachments, m.attachments]);
  // Handle approvals on both t.approvals, t.approval, and m.approvals
  const approval = t.approvals || t.approval || m.approvals || {
    needed: 2,
    approved_by: [],
    status: t.status === "done" ? "approved" : "pending"
  };
  const approvedList = Array.isArray(approval.approved_by) ? approval.approved_by : [];
  const salesSlots = approval.sales_slots && typeof approval.sales_slots === "object" ? approval.sales_slots : null;
  const isSalesDocApproval =
    Boolean(salesSlots) ||
    ["legal_nda", "legal_pks", "legal", "legal_custom", "finance", "finance_custom"].includes(t.sales_task_kind);
  const isLegalCard =
    ["legal_nda", "legal_pks", "legal", "legal_custom"].includes(String(t?.sales_task_kind || "").toLowerCase()) ||
    t?.board_id === "brd_div_legal" ||
    String(t?.department || t?.board?.department || "").trim().toLowerCase() === "legal";
  const slot1Label = String(t.sales_task_kind || "").startsWith("finance") ? "Manager Finance" : "Manager Legal";
  const slot2Label = "PIC Sales";
  const slot1Done = Boolean(salesSlots?.dept_manager?.user_id);
  const slot2Done = Boolean(salesSlots?.sales_pic?.user_id);
  const slot1Name = salesSlots?.dept_manager?.user_name || (slot1Done ? slot1Label : "");
  const slot2Name = salesSlots?.sales_pic?.user_name || (slot2Done ? slot2Label : "");

  const approvedCount = salesSlots
    ? (slot1Done ? 1 : 0) + (slot2Done ? 1 : 0)
    : approvedList.length;
  const isApprovedFull = salesSlots
    ? Boolean(slot1Done && slot2Done) || approval.status === "approved"
    : approvedCount >= 2 || approval.status === "approved" || t.status === "signing" || t.status === "done";

  // 1 approval = 50%, 2 or more = 100%
  const progressPercent = isApprovedFull ? 100 : approvedCount === 1 ? 50 : 0;

  const alreadyApproved = approvedList.includes(me?.user_id) ||
    (salesSlots && (salesSlots.dept_manager?.user_id === me?.user_id || salesSlots.sales_pic?.user_id === me?.user_id));
  const can = true; // Backend enforces exact role eligibility for Sales Legal/Finance approvals

  const decide = async (decision) => {
    if (busy || !t?.id) return;
    setBusy(true);
    try {
      const res = await api.post(`/tasks/${t.id}/approval`, {
        decision,
        note: "",
        message_id: m.id
      });
      const updatedTask = res.data?.task || (res.data?.id ? res.data : null);
      if (updatedTask) {
        setTask((prev) => ({ ...(prev || {}), ...updatedTask }));
      }
      if (decision === "approve") {
        const nextApproved =
          res.data?.approvals?.approved_by ||
          updatedTask?.approvals?.approved_by ||
          [];
        const nextSlots = res.data?.approvals?.sales_slots || updatedTask?.approvals?.sales_slots;
        const nextStatus = updatedTask?.status;
        const doneNow = nextSlots
          ? Boolean(nextSlots.dept_manager?.user_id && nextSlots.sales_pic?.user_id)
          : nextStatus === "done" || nextStatus === "signing" || nextApproved.length >= 2;
        if (doneNow) {
          playSound("task_done");
          if (nextStatus === "signing" || (isLegalCard && nextStatus !== "done")) {
            toast.success(tr("chat_task_approved_signing_toast", "Approval tercapai 2/2 (100%)! Tugas otomatis pindah ke Signing."));
          } else {
            toast.success(tr("chat_task_approved_done_toast", "Approval tercapai 2/2 (100%)! Tugas otomatis pindah ke Done."));
          }
        } else {
          playSound("click");
          toast.success(tr("chat_task_approved_one_toast", "Approval 1/2 tercatat. Menunggu 1 orang lagi."));
        }
      } else {
        playSound("click");
        const prefillText = `Revisi ${t.number_str || `T-${t.number || ""}`} — ${t.title || ""}: `;
        window.dispatchEvent(
          new CustomEvent("circle:composer-prefill", {
            detail: {
              conversationId: m.conversation_id,
              text: prefillText,
              replyMsg: m
            }
          })
        );
        toast.info(tr("chat_task_revise_hint_toast", "Silakan ketik catatan revisi langsung di kolom chat"));
      }
    } catch (e) {
      toast.error(errMsg(e));
    }
    setBusy(false);
  };

  const openInPlaceTaskDetail = () => {
    if (t?.id || t?.number_str) {
      window.dispatchEvent(
        new CustomEvent("circle:open-task-detail", {
          detail: {
            id: t.id || "",
            code: t.number_str || (t.number ? `T-${t.number}` : ""),
            initialTask: t.id ? t : null,
          },
        })
      );
    } else {
      navigate("/tasks");
    }
  };

  const salesDealId = t?.sales_deal_id || task?.sales_deal_id || m?.sales_deal_id || "";
  const salesTaskKind = String(t?.sales_task_kind || task?.sales_task_kind || "").toLowerCase();
  const salesDealTab =
    salesTaskKind === "legal_nda" || salesTaskKind === "legal_pks" || salesTaskKind === "legal"
      ? "legal"
      : salesTaskKind === "finance"
      ? "invoice"
      : "utama";

  const openDealSidebarOrTask = () => {
    if (salesDealId) {
      window.dispatchEvent(
        new CustomEvent("circle:open-sales-deal", {
          detail: {
            dealId: salesDealId,
            tab: salesDealTab,
            fallbackTask: t?.id ? t : null,
          },
        })
      );
      return;
    }
    openInPlaceTaskDetail();
  };

  const warmDealIfApplicable = () => {
    if (salesDealId) prefetchSalesDealCard(salesDealId);
  };

  return (
    <div className="w-[min(20rem,calc(100vw-5.5rem))] sm:w-80 max-w-full rounded-2xl border border-slate-200/80 bg-surface p-3.5 sm:p-4 text-left text-ink shadow-sm" data-testid={`message-task-card-${t.id}`}>
      <button
        type="button"
        onClick={openDealSidebarOrTask}
        onMouseEnter={warmDealIfApplicable}
        onPointerDown={warmDealIfApplicable}
        onFocus={warmDealIfApplicable}
        className="block w-full text-left group cursor-pointer"
      >
        <div className="flex items-center justify-end text-sub mb-1">
          <span className="text-xs font-semibold text-sub">{t.number_str || `T-${t.number}`}</span>
        </div>
        <p className="font-bold text-sm text-ink group-hover:text-brand transition-colors line-clamp-2">{t.title}</p>
        <div className="mt-2 flex flex-wrap gap-1.5 items-center">
          <StatusBadge status={t.status} />
          <PriorityBadge value={t.priority} />
        </div>
      </button>

      {previewHref || taskAttachments.length > 0 ? (
        <div
          className="mt-3 pt-2.5 border-t border-border/60 space-y-1.5"
          data-testid={`task-preview-link-chip-${t.id}`}
        >
          {previewHref && (
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="shrink-0 text-xs font-medium text-sub">
                {tr("task_field_link_url", "Preview")}
              </span>
              <div className="min-w-0 flex-1 flex justify-end">
                <SmartLinkChip href={previewHref} autoResolve className="min-w-0 max-w-full" />
              </div>
            </div>
          )}
          {taskAttachments.length > 0 && (
            <div className="space-y-1">
              {taskAttachments.slice(0, 4).map((att, idx) => {
                const badge = getDocBadgeMeta(att);
                const sizeText = formatDocSize(att.size);
                return (
                  <div
                    key={att.id || att.url || `${att.name}-${idx}`}
                    className="flex w-full items-center gap-1 rounded-lg border border-border/80 bg-surface2/50 pl-2.5 pr-1 py-1 text-xs text-ink transition hover:border-brand/50 hover:bg-surface2"
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isImageFile(att)) {
                          setLightboxImg({
                            id: att.id,
                            url: att.url,
                            src: att.id ? fileUrl(att.id) : att.url,
                            name: att.name || "Lampiran",
                          });
                        } else {
                          openDocumentPreview(att);
                        }
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer py-0.5"
                      title={tr("chat_doc_preview_tip", "Klik untuk pratinjau dokumen")}
                      data-testid={`task-preview-attachment-${t.id}-${idx}`}
                    >
                      <span
                        className={`inline-flex items-center justify-center rounded border px-1.5 py-0.5 text-[9.5px] font-extrabold shrink-0 ${badge.badgeClass}`}
                      >
                        {badge.label}
                      </span>
                      {(att.sales_version || m.shared_version) && (
                        <span className="shrink-0 text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                          {att.sales_version || m.shared_version}
                        </span>
                      )}
                      <span className="min-w-0 flex-1 truncate font-semibold">
                        {att.name || "Dokumen"}
                      </span>
                      {sizeText && (
                        <span className="shrink-0 text-[10.5px] text-sub tabular-nums">
                          {sizeText}
                        </span>
                      )}
                      <Eye className="h-3.5 w-3.5 shrink-0 text-brand" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void downloadAttachment(att).catch((err) =>
                          toast.error(err?.message || "Gagal mengunduh lampiran.")
                        );
                      }}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-sub transition hover:bg-surface hover:text-brand cursor-pointer"
                      title="Unduh file"
                      aria-label="Unduh file"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
              {taskAttachments.length > 4 && (
                <button
                  type="button"
                  onClick={openDealSidebarOrTask}
                  className="text-[11px] font-semibold text-brand hover:underline cursor-pointer"
                >
                  +{taskAttachments.length - 4} dokumen lainnya di detail
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="mt-3 pt-2.5 border-t border-border/60 flex items-center justify-between gap-2 text-xs">
          <span className="font-medium text-sub">{tr("task_field_link_url", "Preview")}</span>
          <button
            type="button"
            onClick={openDealSidebarOrTask}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface2/50 px-2.5 py-1 text-[11px] font-semibold text-ink transition hover:border-brand/50 hover:text-brand cursor-pointer"
          >
            <Paperclip className="h-3 w-3 text-brand" />
            <span>Preview Dokumen</span>
          </button>
        </div>
      )}

      {/* 2-Person Approval Progress */}
      <div className="mt-3 pt-3 border-t">
        <div className="flex items-center justify-between gap-2 text-xs font-semibold mb-1.5">
          <span className="text-sub truncate">{tr("chat_task_approval_progress", "Progres Approval")}</span>
          <span className={`font-bold shrink-0 whitespace-nowrap ${isApprovedFull ? "text-emerald-600 dark:text-emerald-400" : approvedCount === 1 ? "text-amber-600 dark:text-amber-400" : "text-sub"}`}>
            {isApprovedFull
              ? `${approvedCount >= 2 ? `${approvedCount}/2` : "2/2"} ${tr("chat_task_approved_suffix", "Approved")}`
              : approvedCount === 1
              ? `1/2 ${tr("chat_task_approved_suffix", "Approved")}`
              : `0/2 ${tr("chat_task_approved_suffix", "Approved")}`}
          </span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className={`h-full transition-[width] duration-300 ${isApprovedFull ? "bg-emerald-500" : "bg-amber-500"}`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {isSalesDocApproval ? (
          <div className="mt-2 space-y-1">
            {[
              { key: "dept_manager", label: slot1Label, done: slot1Done, byName: slot1Name },
              { key: "sales_pic", label: slot2Label, done: slot2Done, byName: slot2Name },
            ].map((slot) => (
              <div
                key={slot.key}
                className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1 text-[10.5px] ${
                  slot.done
                    ? "border-emerald-200 bg-emerald-50/70 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                    : "border-dashed border-border bg-surface2/50 text-sub"
                }`}
              >
                <span className="inline-flex items-center gap-1 font-bold truncate">
                  {slot.done ? (
                    <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Clock className="h-3 w-3 shrink-0 opacity-70" />
                  )}
                  <span className="truncate">{slot.label}</span>
                </span>
                <span className="truncate font-semibold max-w-[110px]">
                  {slot.done ? slot.byName?.split(" ")[0] || "Approved" : "Menunggu"}
                </span>
              </div>
            ))}
          </div>
        ) : (
          approvedList.length > 0 && (
            <p className="mt-2 text-[11px] text-sub">
              {tr("chat_task_approved_suffix", "Approved")}: <b className="text-ink">{approvedList.map((uid) => userMap[uid]?.name?.split(" ")[0] || uid).join(", ")}</b>
            </p>
          )
        )}
      </div>

      {/* Action buttons */}
      {!isApprovedFull ? (
        can ? (
          <div className="mt-3.5 grid grid-cols-2 gap-2">
            <button
              disabled={busy || alreadyApproved}
              onClick={() => decide("approve")}
              className="h-9 rounded-xl bg-emerald-500 text-xs font-bold text-white shadow-sm hover:bg-emerald-600 disabled:opacity-50 transition-colors"
              data-testid={`task-preview-approve-${m.id}`}
            >
              {alreadyApproved ? tr("chat_task_already_approved_btn", "Sudah Approve ✓") : tr("chat_task_approve_btn", "Approve")}
            </button>
            <button
              disabled={busy}
              onClick={() => decide("revise")}
              className="h-9 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 text-xs font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-100 disabled:opacity-50 transition-colors"
              data-testid={`task-preview-revise-${m.id}`}
            >
              {tr("chat_task_revise_btn", "Revisi")}
            </button>
          </div>
        ) : (
          <p className="mt-3 text-center text-xs text-sub">{tr("chat_task_waiting_approval", "Menunggu approval.")}</p>
        )
      ) : (
        <div className="mt-3 space-y-2">
          <div
            className={`rounded-xl border p-2 text-center text-xs font-bold ${
              t.status === "signing" || (isLegalCard && t.status !== "done")
                ? "bg-indigo-50 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300"
                : "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300"
            }`}
          >
            {t.status === "signing" || (isLegalCard && t.status !== "done")
              ? tr("chat_task_approved_signing_banner", "✓ Approved 100% · Status: Signing")
              : tr("chat_task_approved_done_banner", "✓ Approved 100% · Status: Done")}
          </div>
          {/* Allow additional approvals beyond 2 people */}
          {!alreadyApproved ? (
            <button
              disabled={busy}
              onClick={() => decide("approve")}
              className="w-full h-8 rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 disabled:opacity-50 transition-colors"
              data-testid={`task-preview-approve-more-${m.id}`}
            >
              {tr("chat_task_approve_more_prefix", "+ Approve Juga")} ({approvedCount} {tr("chat_task_approve_more_suffix", "sudah approve")})
            </button>
          ) : (
            <p className="text-center text-[11px] text-emerald-600 font-medium">
              {tr("chat_task_you_approved", "Anda telah meng-approve tugas ini ✓")}
            </p>
          )}
        </div>
      )}
      <ImageLightbox image={lightboxImg} onClose={() => setLightboxImg(null)} />
    </div>
  );
});

const AccessRequestCard = memo(function AccessRequestCard({ m }) {
  const { me, isManager, isAdmin, subscribe, t: tr } = useApp();
  const [busy, setBusy] = useState(false);
  const [req, setReq] = useState(m.access_request || {});
  const [assignedRole, setAssignedRole] = useState(req.assigned_role || req.job_title || "employee");

  useEffect(() => {
    if (m.access_request) setReq(m.access_request);
  }, [m.access_request]);

  useEffect(() => {
    return subscribe((e) => {
      if (e.type === "access_requests:changed") {
        api.get("/admin/access-requests").then((res) => {
          const found = (res.data || []).find((x) => x.id === req.id);
          if (found) setReq(found);
        }).catch(() => {});
      }
    });
  }, [subscribe, req.id]);

  const canApprove = isAdmin || isManager;
  const isPending = req.status === "pending";
  const isApproved = req.status === "approved";
  const isRejected = req.status === "rejected";

  const isDeleteReq = req.type === "delete_user";
  const isPasswordReset = req.type === "password_reset";

  const handleApprove = async () => {
    const prevReq = req;
    const optimistic = {
      ...req,
      status: "approved",
      approved_by: me?.name || "Manager",
      approved_at: new Date().toISOString(),
      assigned_role: assignedRole
    };
    setReq(optimistic);
    setBusy(true);
    try {
      await api.post(`/admin/access-requests/${req.id}/approve`, isPasswordReset || isDeleteReq ? {} : {
        role: assignedRole,
        department: req.department
      });
      if (isDeleteReq) {
        toast.success(`${tr("chat_access_toast_del_prefix", "Employee")} ${req.name} ${tr("chat_access_toast_del_suffix", "berhasil dihapus.")}`);
      } else if (isPasswordReset) {
        toast.success(`${tr("chat_access_toast_pw_prefix", "Reset password untuk")} ${req.name} ${tr("chat_access_toast_pw_suffix", "telah di-approve!")}`);
      } else {
        toast.success(`${tr("chat_access_toast_login_prefix", "Akses untuk")} ${req.name} ${tr("chat_access_toast_login_suffix", "berhasil di-approve!")}`);
      }
    } catch (e) {
      setReq(prevReq);
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    const prevReq = req;
    const optimistic = {
      ...req,
      status: "rejected",
      rejected_by: me?.name || "Manager",
      rejected_at: new Date().toISOString()
    };
    setReq(optimistic);
    setBusy(true);
    try {
      await api.post(`/admin/access-requests/${req.id}/reject`);
      if (isDeleteReq) {
        toast.info(`${tr("chat_access_toast_rej_del", "Permohonan hapus")} ${req.name} ${tr("chat_join_rejected_suffix", "ditolak")}.`);
      } else if (isPasswordReset) {
        toast.info(`${tr("chat_access_toast_rej_pw", "Permintaan reset password")} ${req.name} ${tr("chat_join_rejected_suffix", "ditolak")}.`);
      } else {
        toast.info(`${tr("chat_access_toast_rej_login", "Permintaan akses")} ${req.name} ${tr("chat_join_rejected_suffix", "ditolak")}.`);
      }
    } catch (e) {
      setReq(prevReq);
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-[min(22rem,calc(100vw-5.5rem))] sm:w-88 max-w-full rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-surface p-3.5 sm:p-4 text-left text-ink shadow-md" data-testid={`access-request-card-${req.id}`}>
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white font-bold text-xs shadow-xs ${
            isDeleteReq ? "bg-rose-600" : isPasswordReset ? "bg-indigo-600" : "bg-gradient-to-tr from-brand to-rose-400"
          }`}>
            {isDeleteReq ? "🗑️" : isPasswordReset ? "🔑" : "🤖"}
          </div>
          <div className="min-w-0 flex-1">
            <h4 className="text-xs font-bold text-ink leading-tight truncate">
              {isDeleteReq ? tr("chat_access_del_title", "Approval Hapus Employee") : isPasswordReset ? tr("chat_access_pw_title", "Permintaan Reset Password") : tr("chat_access_login_title", "Permintaan Akses Masuk")}
            </h4>
            <p className="text-[10px] text-sub font-medium truncate">{tr("chat_access_subtitle", "Asisten Workspace: Asli")}</p>
          </div>
        </div>
        <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${
          isApproved
            ? (isDeleteReq ? "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300")
            : isRejected
            ? "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300"
            : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
        }`}>
          {isApproved ? (isDeleteReq ? tr("chat_access_status_deleted", "✓ Dihapus") : isPasswordReset ? tr("chat_access_status_reset", "✓ Direset") : tr("chat_access_status_approved", "✓ Approved")) : isRejected ? tr("chat_access_status_rejected", "✕ Ditolak") : tr("chat_access_status_waiting", "⏳ Menunggu")}
        </span>
      </div>

      {/* Requester Info */}
      <div className="mt-3 space-y-2 text-xs">
        <div className="flex items-start gap-2.5 rounded-xl bg-surface2/60 p-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand font-bold text-sm">
            {req.name ? req.name.charAt(0).toUpperCase() : "U"}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-bold text-ink text-sm truncate">{req.name}</p>
            <p className="text-sub truncate text-[11px]">{req.email}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11.5px]">
          <div className="rounded-lg border bg-surface2/40 px-2.5 py-1.5">
            <span className="block text-[10px] uppercase font-bold text-sub tracking-wider">{tr("chat_access_div_label", "Divisi")}</span>
            <span className="font-semibold text-ink">{req.department || tr("dash_tasks_general_label", "Umum")}</span>
          </div>
          <div className="rounded-lg border bg-surface2/40 px-2.5 py-1.5">
            <span className="block text-[10px] uppercase font-bold text-sub tracking-wider">{tr("chat_access_job_label", "Jabatan / Posisi")}</span>
            <span className="font-semibold text-ink truncate block">{req.job_title || tr("common_role_employee", "Employee")}</span>
          </div>
        </div>

        {req.requested_by && (
          <div className="rounded-lg border bg-surface2/30 p-2 text-[11.5px]">
            <span className="block text-[10px] uppercase font-bold text-sub tracking-wider mb-0.5">{tr("chat_access_req_by", "Diajukan oleh:")}</span>
            <p className="text-ink font-semibold">{req.requested_by}</p>
          </div>
        )}

        {req.note && req.note !== "-" && (
          <div className="rounded-lg border bg-surface2/30 p-2 text-[11.5px]">
            <span className="block text-[10px] uppercase font-bold text-sub tracking-wider mb-0.5">{tr("chat_access_note", "Alasan / Catatan:")}</span>
            <p className="text-ink/80 italic font-medium">"{req.note}"</p>
          </div>
        )}

        <p className="text-[10px] text-sub text-right pt-1">
          {tr("chat_access_submitted_prefix", "Diajukan:")} {fmtTime(req.created_at)}
        </p>
      </div>

      {/* Status or Action Buttons */}
      <div className="mt-3.5 pt-3 border-t">
        {isPending ? (
          canApprove ? (
            <div className="space-y-2">
              {!isDeleteReq && !isPasswordReset && (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-[11px] text-sub font-medium">{tr("chat_access_assign_role", "Tetapkan Role:")}</span>
                  <AppSelect
                    value={assignedRole}
                    onChange={(e) => setAssignedRole(e.target.value)}
                    className="h-8 flex-1 rounded-xl border bg-surface px-2.5 text-xs font-semibold text-ink"
                    data-testid="access-role-select"
                  >
                    <option value="employee">{tr("common_member", "Anggota")}</option>
                    {me?.role === "super_admin" && <option value="super_admin">{tr("common_role_super_admin", "Super Admin")}</option>}
                  </AppSelect>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                {isDeleteReq ? (
                  <HoldToConfirmButton
                    tone="danger"
                    holdDurationMs={900}
                    busy={busy}
                    disabled={busy}
                    onConfirm={handleApprove}
                    holdLabel="Tahan..."
                    title="Setujui penghapusan employee"
                    className="flex h-9 items-center justify-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 font-bold text-xs text-white shadow-xs disabled:opacity-50 transition-colors cursor-pointer"
                    data-testid={`approve-access-btn-${req.id}`}
                  >
                    {tr("chat_access_approve_del", "Approve Hapus")}
                  </HoldToConfirmButton>
                ) : (
                  <button
                    disabled={busy}
                    onClick={handleApprove}
                    className={`flex h-9 items-center justify-center gap-1.5 rounded-xl font-bold text-xs text-white shadow-xs disabled:opacity-50 transition-colors ${isPasswordReset ? "bg-indigo-600 hover:bg-indigo-700" : "bg-emerald-600 hover:bg-emerald-700"}`}
                    data-testid={`approve-access-btn-${req.id}`}
                  >
                    {isPasswordReset ? tr("chat_access_approve_pw", "Approve Reset") : tr("chat_access_approve_login", "Approve Akses")}
                  </button>
                )}
                <button
                  disabled={busy}
                  onClick={handleReject}
                  className="flex h-9 items-center justify-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-surface hover:bg-surface2 font-bold text-xs text-ink disabled:opacity-50 transition-colors"
                  data-testid={`reject-access-btn-${req.id}`}
                >
                  {tr("chat_reject_btn", "Tolak")}
                </button>
              </div>
            </div>
          ) : (
            <p className="text-center text-xs text-sub italic">
              {tr("chat_access_waiting_mgr", "Menunggu approval dari Manajer Divisi / Super Admin.")}
            </p>
          )
        ) : isApproved ? (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-2 text-center text-xs font-bold text-emerald-700 dark:text-emerald-300">
            {isDeleteReq ? `${tr("chat_access_done_deleted_by", "✓ Dihapus · Approved oleh")} ${req.approved_by || tr("common_role_manager", "Manajer")}` : isPasswordReset ? `${tr("chat_access_done_pw_by", "✓ Reset Password Approved oleh")} ${req.approved_by || tr("common_admin", "Admin")}` : `${tr("chat_access_done_login_by", "✓ Akses Approved oleh")} ${req.approved_by || tr("common_admin", "Admin")}`}
          </div>
        ) : (
          <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-2 text-center text-xs font-bold text-rose-700 dark:text-rose-300">
            {tr("chat_access_done_rejected_by", "✕ Permintaan Ditolak oleh")} {req.rejected_by || tr("common_admin", "Admin")}
          </div>
        )}
      </div>
    </div>
  );
});

const QUICK = ["👍", "❤️", "😂", "🎉", "🙏", "👀"];

function renderInline(text, userMap, isMine = false, mentionIds = []) {
  const normalized = String(text || "").replace(/^#{1,4}\s+(.+)$/gm, "**$1**");
  const { pattern: mentionPattern, resolve } = buildMentionMatcher(userMap, mentionIds);
  const allMentionPattern = "(?<![\\p{L}\\p{N}._])@semua(?![\\p{L}\\p{N}_])";
  const combinedMention = mentionPattern ? `${allMentionPattern}|${mentionPattern}` : allMentionPattern;
  const rx = new RegExp(
    `(\\*\\*[^*\\n]+\\*\\*|\`[^\`\\n]+\`|_[^_\\n]+_|${SMART_LINK_OR_URL_RX_SRC}|${combinedMention})`,
    "giu"
  );
  const parts = normalized.split(rx);
  return parts.map((p, i) => {
    if (!p) return null;
    if (p.startsWith("**") && p.endsWith("**") && p.length > 4) {
      return <strong key={i} className="font-bold">{p.slice(2, -2)}</strong>;
    }
    if (p.startsWith("`") && p.endsWith("`") && p.length > 2) {
      return <code key={i} className="rounded bg-black/10 dark:bg-white/10 px-1 py-0.5 text-[0.9em] font-mono">{p.slice(1, -1)}</code>;
    }
    if (p.startsWith("_") && p.endsWith("_") && p.length > 2 && !p.includes(" ")) {
      return p;
    }
    if (p.startsWith("_") && p.endsWith("_") && p.length > 3) {
      return <em key={i} className="italic opacity-90">{p.slice(1, -1)}</em>;
    }
    const smartLink = p.startsWith("[") ? parseSmartLinkToken(p) : null;
    if (smartLink) {
      return (
        <SmartLinkChip
          key={i}
          href={smartLink.href}
          label={smartLink.label}
          provider={smartLink.provider}
          variant={isMine ? "mine" : "default"}
          className="mx-0.5"
        />
      );
    }
    if (/^(?:https?:\/\/|www\.)/i.test(p)) {
      const mUrl = p.match(/^(.*?)([.,;:!?)\]]*)$/);
      const rawUrl = mUrl?.[1] || p;
      const trailing = mUrl?.[2] || "";
      const href = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
      return (
        <span key={i}>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="chat-msg-link font-medium break-all"
          >
            {rawUrl}
          </a>
          {trailing}
        </span>
      );
    }
    if (p.startsWith("@")) {
      if (p.toLowerCase() === "@semua") {
        return (
          <span
            key={i}
            className={
              isMine
                ? "chat-mention-mine rounded px-1 font-bold"
                : "rounded bg-soft-blue px-1 font-bold text-brand"
            }
            data-testid="mention-all"
          >
            {p}
          </span>
        );
      }
      const mentionedUser = resolve(p);
      if (mentionedUser?.user_id) {
        return (
          <Link
            key={i}
            to={`/people/${mentionedUser.user_id}`}
            onClick={(e) => e.stopPropagation()}
            className={
              isMine
                ? "chat-mention-mine rounded px-1 font-semibold hover:underline cursor-pointer"
                : "rounded bg-soft-blue px-1 font-semibold text-brand hover:underline cursor-pointer"
            }
            title={`Lihat profil ${mentionedUser.name}`}
            data-testid={`mention-link-${mentionedUser.user_id}`}
          >
            {p}
          </Link>
        );
      }
    }
    return p;
  });
}

function renderText(text, userMap, isMine = false, mentionIds = []) {
  const str = String(text || "");
  if (!/\n\|[^\n]+\|\n\|[-:\s|]+\|/.test(str)) {
    return renderInline(str, userMap, isMine, mentionIds);
  }
  const lines = str.split("\n");
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    if (
      lines[i].trim().startsWith("|") &&
      i + 1 < lines.length &&
      /^\|[\s:-]+\|/.test(lines[i + 1].trim())
    ) {
      const parseRow = (ln) => ln.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
      const headers = parseRow(lines[i]);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(parseRow(lines[i]));
        i++;
      }
      blocks.push(
        <div key={`tbl_${i}`} className="my-2 overflow-x-auto rounded-xl border border-subtle bg-surface2/50">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-subtle bg-surface2 font-bold text-ink">
                {headers.map((h, hi) => <th key={hi} className="px-2.5 py-1.5 whitespace-nowrap">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className="border-b border-subtle/50 last:border-0">
                  {r.map((cell, ci) => <td key={ci} className="px-2.5 py-1.5 whitespace-nowrap">{renderInline(cell, userMap, isMine, mentionIds)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }
    const textChunk = [];
    while (
      i < lines.length &&
      !(lines[i].trim().startsWith("|") && i + 1 < lines.length && /^\|[\s:-]+\|/.test(lines[i + 1].trim()))
    ) {
      textChunk.push(lines[i]);
      i++;
    }
    blocks.push(<span key={`txt_${i}`}>{renderInline(textChunk.join("\n"), userMap, isMine, mentionIds)}{i < lines.length ? "\n" : ""}</span>);
  }
  return blocks;
}

function MessageEmojiPicker({ onReact, messageId, isMine }) {
  const { t: tr } = useApp();
  const [open, setOpen] = useState(false);
  const timerRef = useRef(null);

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const handleMouseEnter = () => {
    clearTimer();
    setOpen(true);
  };

  const handleMouseLeave = () => {
    clearTimer();
    timerRef.current = setTimeout(() => {
      setOpen(false);
    }, 280);
  };

  useEffect(() => {
    return () => clearTimer();
  }, []);

  return (
    <div
      className="relative inline-flex items-center"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-8 w-8 items-center justify-center rounded-full text-sub hover:bg-surface2 hover:text-ink transition-colors"
        aria-label={tr("chat_msg_react_aria", "Pilih emoji reaksi")}
        data-testid={`message-react-btn-${messageId}`}
      >
        <Smile size={15} />
      </button>

      {open && (
        <div
          role="menu"
          aria-label={tr("chat_msg_emoji_menu_aria", "Pilihan emoji")}
          className={`absolute bottom-full mb-1.5 z-40 flex items-center gap-1 rounded-full border border-subtle bg-surface p-1 shadow-xl animate-in fade-in zoom-in-95 duration-120 ${
            isMine ? "right-0" : "left-0"
          }`}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
        >
          {QUICK.map((e) => (
            <button
              key={e}
              type="button"
              onClick={(evt) => {
                onReact(e, evt);
                setOpen(false);
              }}
              className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full text-base sm:text-lg transition-transform duration-150 hover:scale-125 hover:bg-surface2 active:scale-95"
              title={`${tr("chat_msg_react_prefix", "Reaksi")} ${e}`}
              data-testid={`react-hover-${e}`}
            >
              {e}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ReadReceiptStatus({ readBy, readByUsers, conv, userMap, tr }) {
  const [open, setOpen] = useState(false);
  const closeTimerRef = useRef(null);

  useEffect(() => () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
  }, []);

  const clearCloseTimer = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const handleMouseEnter = () => {
    clearCloseTimer();
    setOpen(true);
  };

  const handleMouseLeave = () => {
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => {
      setOpen(false);
    }, 180);
  };

  const resolvedReaders = useMemo(() => {
    const raw = Array.isArray(readByUsers) ? readByUsers : [];
    return raw.map((item) => {
      const uid = typeof item === "string" ? item : item?.user_id;
      const readAt = typeof item === "object" ? item?.read_at : null;
      const u = uid ? userMap?.[uid] : null;
      return {
        user_id: uid || "reader",
        read_at: readAt,
        user: u || {
          user_id: uid,
          name: tr("chat_msg_member_fallback", "Anggota"),
        },
      };
    });
  }, [readByUsers, userMap, tr]);

  if (!(readBy > 0)) {
    return (
      <span
        className="mt-0.5 flex items-center gap-0.5 text-[10px] text-sub transition-colors"
        data-testid="read-receipt"
      >
        <Check size={12} />
        {tr("chat_msg_sent_label", "Terkirim")}
      </span>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          onClick={() => setOpen((v) => !v)}
          className="mt-0.5 inline-flex cursor-pointer items-center gap-0.5 rounded-md px-1 py-0.5 -mx-1 text-[10px] font-semibold text-emerald-600 transition-colors hover:bg-emerald-500/10 focus:outline-none dark:text-emerald-400"
          data-testid="read-receipt"
        >
          <CheckCheck size={12} className="text-emerald-500 dark:text-emerald-400" />
          <span>
            {tr("chat_msg_sent_label", "Terkirim")} ·{" "}
            <span className="underline decoration-emerald-500/40 decoration-dotted underline-offset-2">
              {tr("chat_msg_read_label", "Dibaca")}
              {conv?.type === "group" ? ` ${tr("chat_msg_read_by_prefix", "oleh")} ${readBy}` : ""}
            </span>
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={6}
        collisionPadding={12}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-72 overflow-hidden rounded-2xl border border-subtle bg-surface p-0 shadow-xl"
        data-testid="read-receipt-popover"
      >
        <div className="flex items-center justify-between border-b border-subtle bg-surface2/60 px-3.5 py-2.5">
          <div className="flex items-center gap-1.5">
            <span className="flex h-5 w-5 items-center justify-center rounded-md bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
              <CheckCheck size={13} />
            </span>
            <span className="text-xs font-bold text-ink">
              {tr("chat_msg_read_by_header", "Dibaca oleh")}
            </span>
          </div>
          <span className="rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
            {resolvedReaders.length || readBy} {tr("chat_members_unit", "anggota")}
          </span>
        </div>
        <div className="max-h-56 divide-y divide-subtle/60 overflow-y-auto scroll-thin p-1.5">
          {resolvedReaders.length > 0 ? (
            resolvedReaders.map((item) => {
              const readerUser = item.user;
              const roleLabel =
                readerUser?.job_title ||
                readerUser?.department ||
                tr("chat_msg_member_fallback", "Anggota");
              return (
                <div
                  key={item.user_id}
                  className="flex items-center justify-between gap-2.5 rounded-xl px-2 py-1.5 transition-colors hover:bg-surface2/70"
                  data-testid={`read-receipt-user-${item.user_id}`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar
                      user={readerUser}
                      size={28}
                      showStatus={false}
                      ringDeadline={false}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="truncate text-xs font-semibold text-ink">
                          {readerUser?.name || tr("chat_msg_member_fallback", "Anggota")}
                        </span>
                        <VerifiedBadge user={readerUser} size={12} />
                      </div>
                      <p className="truncate text-[10px] text-sub">{roleLabel}</p>
                    </div>
                  </div>
                  {item.read_at && (
                    <span className="shrink-0 rounded-md bg-surface2 px-1.5 py-0.5 text-[10px] font-medium text-sub tabular-nums">
                      {fmtTime(item.read_at)}
                    </span>
                  )}
                </div>
              );
            })
          ) : (
            <div className="px-3 py-4 text-center text-xs text-sub">
              {tr("chat_msg_read_label", "Dibaca")} {tr("chat_msg_read_by_prefix", "oleh")} {readBy}{" "}
              {tr("chat_members_unit", "anggota")}
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

const EMOJI_GRAPHEME_SEGMENTER =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("en", { granularity: "grapheme" })
    : null;

const EXTENDED_PICTOGRAPHIC_RE = /\p{Extended_Pictographic}/u;
const HEART_EMOJI_RE = /[❤️🩷🧡💛💚💙💜🖤🤍💖💘💝💕💓💗💞💟💔🫶😍🥰😘]/u;
const WOBBLE_EMOJI_RE = /[😂🤣🥳🎉🎊👋👏🙌🔥🤩😎💀🤡🤪😜💃🕺]/u;

function extractStandaloneEmojis(rawText) {
  const trimmed = String(rawText || "").trim();
  if (!trimmed || trimmed.length > 36) return [];
  const compact = trimmed.replace(/\s+/g, "");
  if (!compact) return [];
  const segments = EMOJI_GRAPHEME_SEGMENTER
    ? Array.from(EMOJI_GRAPHEME_SEGMENTER.segment(compact), (s) => s.segment)
    : Array.from(compact);
  if (segments.length < 1 || segments.length > 3) return [];
  for (const seg of segments) {
    // Reject plain digits/ASCII/text characters; require actual emoji pictograph
    if (!EXTENDED_PICTOGRAPHIC_RE.test(seg)) return [];
  }
  return segments;
}

function emojiToNotoCodepoint(em) {
  const cps = [];
  for (const ch of em) {
    const cp = ch.codePointAt(0);
    if (cp && cp !== 0xfe0f) cps.push(cp.toString(16));
  }
  return cps.join("_");
}

function getFallbackEmojiAnimClass(em) {
  if (HEART_EMOJI_RE.test(em)) return "jumbo-emoji-heartbeat";
  if (WOBBLE_EMOJI_RE.test(em)) return "jumbo-emoji-wobble";
  return "jumbo-emoji-bounce";
}

function AnimatedJumboEmoji({ emoji, sizePx = 74, delayMs = 0 }) {
  const [notoFailed, setNotoFailed] = useState(false);
  const [notoLoaded, setNotoLoaded] = useState(false);
  const codepoint = useMemo(() => emojiToNotoCodepoint(emoji), [emoji]);
  const animUrl = codepoint
    ? `https://fonts.gstatic.com/s/e/notoemoji/latest/${codepoint}/512.webp`
    : "";
  const fallbackAnim = getFallbackEmojiAnimClass(emoji);

  if (!animUrl || notoFailed) {
    return (
      <span
        className={`${fallbackAnim} select-none leading-none transition-transform duration-150 hover:scale-110`}
        style={{ fontSize: `${Math.round(sizePx * 0.84)}px`, animationDelay: delayMs ? `${delayMs}ms` : undefined }}
        role="img"
        aria-label={emoji}
      >
        {emoji}
      </span>
    );
  }

  return (
    <span
      className="jumbo-emoji-pop relative inline-flex items-center justify-center select-none transition-transform duration-150 hover:scale-110"
      style={{ width: sizePx, height: sizePx, animationDelay: delayMs ? `${delayMs}ms` : undefined }}
    >
      {!notoLoaded && (
        <span
          className={`${fallbackAnim} absolute inset-0 flex items-center justify-center leading-none`}
          style={{ fontSize: `${Math.round(sizePx * 0.8)}px` }}
          aria-hidden="true"
        >
          {emoji}
        </span>
      )}
      <img
        src={animUrl}
        alt={emoji}
        width={sizePx}
        height={sizePx}
        loading="lazy"
        decoding="async"
        onLoad={() => setNotoLoaded(true)}
        onError={() => setNotoFailed(true)}
        className={`h-full w-full object-contain drop-shadow-[0_3px_8px_rgba(0,0,0,0.14)] transition-opacity duration-150 ${
          notoLoaded ? "opacity-100" : "opacity-0"
        }`}
      />
    </span>
  );
}

function MessageItem({ m, mine, grouped, prevIsCard = false, conv, onReply, onCreateTask, onJumpToMessage, highlighted = false, readBy, readByUsers }) {
  const { userMap, me, t: tr } = useApp();
  const [editing, setEditing] = useState(false);
  const [val, setVal, clearEditDraft] = useDraftText(`chat-edit:${m.id}`, m.text || "", {
    userId: me?.user_id,
    enabled: editing,
    baselineValue: m.text || "",
  });
  const [lightboxImg, setLightboxImg] = useState(null);
  const [localReactions, setLocalReactions] = useState(m.reactions || {});
  const focusComposerOnCloseRef = useRef(false);
  useEffect(() => {
    setLocalReactions(m.reactions || {});
  }, [m.reactions]);
  const senderId = m.sender_id || m.user_id;
  const isMine = Boolean(mine || (me?.user_id && senderId === me.user_id));
  const sender = userMap[senderId] || (isMine ? me : null);
  const act = (fn, sfx) => async () => {
    try {
      await fn();
      if (sfx) playSound(sfx);
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  const react = async (emoji, evt) => {
    const uid = me?.user_id;
    const prev = localReactions;
    const existingArr = Array.isArray(prev?.[emoji]) ? prev[emoji] : [];
    const hasReacted = Boolean(uid && existingArr.includes(uid));
    triggerReactionEffect(emoji, evt, { added: !hasReacted });
    if (uid) {
      setLocalReactions((curr) => {
        const next = { ...(curr || {}) };
        const arr = Array.isArray(next[emoji]) ? next[emoji] : [];
        if (arr.includes(uid)) {
          const filtered = arr.filter((id) => id !== uid);
          if (filtered.length > 0) next[emoji] = filtered;
          else delete next[emoji];
        } else {
          next[emoji] = [...arr, uid];
        }
        return next;
      });
    }
    try {
      const { data } = await api.post(`/messages/${m.id}/react`, { emoji });
      if (data?.reactions) setLocalReactions(data.reactions);
    } catch (e) {
      setLocalReactions(prev);
      toast.error(errMsg(e));
    }
  };
  const save = act(async () => { await api.patch(`/messages/${m.id}`, { text: val }); clearEditDraft(); setEditing(false); }, "success");

  const bubble = isMine
    ? "chat-bubble-mine rounded-br-md shadow-xs"
    : "chat-bubble-other border border-slate-200/80 dark:border-slate-700 rounded-bl-md shadow-xs";
  const images = (m.attachments || []).filter((a) => a.content_type?.startsWith("image/") || (!a.content_type && /\.(png|jpe?g|gif|webp|svg)$/i.test(a.name || "")));
  const docs = (m.attachments || []).filter((a) => !images.includes(a));
  const isPoll = m.type === "poll" || Boolean(m.poll_id || m.poll);
  const isStickyNote = m.type === "sticky_note" || Boolean(m.sticky_note);
  const isFormApproval = m.type === "form_approval" || Boolean(m.form_approval);
  const isTaskAssignApproval = m.type === "task_assignment_approval" || Boolean(m.task_assignment);
  const isSalesDailyTask = m.type === "sales_daily_task" || Boolean(m.sales_daily_task);
  const isSalesDailyTaskSummary = m.type === "sales_daily_task_summary" || Boolean(m.sales_daily_task_summary);
  const isSalesWeeklyRecap = m.type === "sales_weekly_recap" || Boolean(m.sales_weekly_recap);
  const isSalesWeeklyRecapReport = m.type === "sales_weekly_recap_report" || Boolean(m.sales_weekly_recap_report);
  const isAnySalesCard = isSalesDailyTask || isSalesDailyTaskSummary || isSalesWeeklyRecap || isSalesWeeklyRecapReport;
  const isAssistantReport = useMemo(
    () => !isAnySalesCard && detectAssistantReport(m),
    [m, isAnySalesCard]
  );
  const isTaskPreviewCard = (m.type === "task" || m.type === "approval_card") && Boolean(m.task);
  const isCardMessage = isPoll || isStickyNote || isFormApproval || isTaskAssignApproval || isAnySalesCard || isAssistantReport || isTaskPreviewCard || m.type === "access_request_card";
  const standaloneEmojis = useMemo(
    () =>
      !isCardMessage && m.type !== "sticker" && images.length === 0 && docs.length === 0
        ? extractStandaloneEmojis(m.text)
        : [],
    [m.text, m.type, isCardMessage, images.length, docs.length]
  );
  const isJumboEmoji = standaloneEmojis.length > 0;
  const plain = m.type === "sticker" || isCardMessage || isJumboEmoji;
  const renderedBody = useMemo(
    () => (m.text && !isPoll && !isStickyNote && !isFormApproval && !isTaskAssignApproval && !isAnySalesCard && !isAssistantReport && !isTaskPreviewCard && m.type !== "access_request_card" && !isJumboEmoji
      ? renderText(m.text, userMap, isMine && !plain, m.mention_ids)
      : null),
    [m.text, m.type, isPoll, isStickyNote, isFormApproval, isTaskAssignApproval, isAnySalesCard, isAssistantReport, isTaskPreviewCard, isJumboEmoji, userMap, isMine, plain, m.mention_ids]
  );
  const topSpacingClass = (isCardMessage || prevIsCard)
    ? "mt-4 sm:mt-5"
    : grouped
    ? "mt-0.5"
    : "mt-3.5 sm:mt-4";
  const replyTargetId =
    typeof m.reply_to === "object" && m.reply_to
      ? (m.reply_to.id || m.reply_to.message_id || null)
      : typeof m.reply_to === "string" && m.reply_to.startsWith("msg_")
      ? m.reply_to
      : null;
  const replyPreviewText =
    typeof m.reply_to === "object" && m.reply_to
      ? `${userMap[m.reply_to.sender_id]?.name || tr("chat_msg_member_fallback", "Anggota")}: ${String(m.reply_to.text || "")}`
      : String(m.reply_to || "");
  return (
    <div
      className={`group flex w-full gap-2 sm:gap-2.5 rounded-2xl transition-colors duration-500 ${
        highlighted ? "bg-brand/12 ring-1 ring-brand/30 px-2 py-1.5 -mx-2" : ""
      } ${isMine ? "flex-row-reverse justify-start" : "flex-row justify-start"} ${topSpacingClass}`}
      data-testid={`message-${m.id}`}
      data-message-id={m.id}
    >
      {!isMine && (
        <div className="flex w-9 shrink-0 justify-center pt-0.5">
          {!grouped && senderId && <Link to={`/people/${senderId}`} className="block w-fit rounded-full"><Avatar user={sender} size={28} /></Link>}
        </div>
      )}
      <div className={`flex min-w-0 ${isFormApproval || isAssistantReport || isTaskAssignApproval || isAnySalesCard ? "max-w-[92%] sm:max-w-[84%] lg:max-w-[78%]" : "max-w-[86%] sm:max-w-[70%]"} flex-col ${isMine ? "items-end" : "items-start"}`}>
        {!grouped && (
          <p className={`mb-1 px-1 text-[11px] text-sub ${isMine ? "text-right" : "text-left"}`}>
            {isMine ? (
              <b className="inline-flex items-center gap-1 font-semibold text-ink">
                <span>{tr("beranda_you_label", "Anda")}</span>
              </b>
            ) : (
              <Link to={`/people/${senderId}`} className="inline-flex items-center gap-1 font-semibold text-ink hover:underline">
                <span>{sender?.name || tr("chat_msg_member_fallback", "Anggota")}</span>
                <VerifiedBadge user={sender} size={12} />
              </Link>
            )} · {fmtTime(m.created_at)}
            {m.pinned && <Pin size={10} className="ml-1 inline text-brand" />}
          </p>
        )}
        {m.reply_to && (
          replyTargetId && onJumpToMessage ? (
            <button
              type="button"
              onClick={() => onJumpToMessage(replyTargetId)}
              title={tr("chat_jump_to_reply", "Lihat pesan asli")}
              className="mb-1 block max-w-full truncate rounded-xl border-l-4 border-[var(--c-accent)] bg-surface2 px-2.5 py-1 text-left text-xs text-sub transition-colors hover:bg-surface2/80 hover:text-ink cursor-pointer"
              data-testid={`reply-quote-${m.id}`}
            >
              {replyPreviewText}
            </button>
          ) : (
            <div className="mb-1 max-w-full truncate rounded-xl border-l-4 border-[var(--c-accent)] bg-surface2 px-2.5 py-1 text-xs text-sub">
              {replyPreviewText}
            </div>
          )
        )}
        <div className="flex items-center gap-1">
          <div className={`min-w-0 ${isMine ? "order-2" : ""}`}>
            {m.deleted ? <div className="rounded-2xl border border-dashed px-3 py-2 text-sm italic text-sub">{tr("chat_msg_deleted", "Pesan telah dihapus")}</div> : (<>
              {m.type === "sticker" && m.sticker && <StickerTile s={m.sticker} size={120} />}
              {isPoll && <PollCard pollId={m.poll_id || m.poll?.id} poll={m.poll} />}
              {isStickyNote && m.sticky_note && <StickyNoteMessageCard m={m} />}
              {isFormApproval && m.form_approval && <ApprovalRequestCard m={m} />}
              {isTaskAssignApproval && m.task_assignment && <TaskAssignmentApprovalCard m={m} />}
              {isSalesDailyTask && m.sales_daily_task && <SalesDailyTaskCard m={m} />}
              {isSalesDailyTaskSummary && m.sales_daily_task_summary && <SalesDailyTaskSummaryCard m={m} />}
              {isSalesWeeklyRecap && m.sales_weekly_recap && <SalesWeeklyRecapCard m={m} />}
              {isSalesWeeklyRecapReport && m.sales_weekly_recap_report && <SalesWeeklyRecapReportCard m={m} />}
              {isAssistantReport && <AssistantReportCard m={m} />}
              {isTaskPreviewCard && <TaskPreview m={m} />}
              {m.type === "access_request_card" && (m.access_request || m.data) && <AccessRequestCard m={m} />}
              {(m.text && !isPoll && !isStickyNote && !isFormApproval && !isTaskAssignApproval && !isAnySalesCard && !isAssistantReport && !isTaskPreviewCard && m.type !== "access_request_card") && (editing ? (
                <div className="flex flex-col gap-1"><textarea value={val} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); clearEditDraft(); setVal(m.text || ""); setEditing(false); } }} className="w-72 max-w-full rounded-xl border bg-surface p-2 text-sm text-ink" data-testid="edit-message-input" />
                  <div className="flex gap-2 text-xs"><button onClick={save} className="font-semibold text-brand" data-testid="save-edit-btn">{tr("chat_msg_save_edit", "Simpan")}</button><button onClick={() => { clearEditDraft(); setVal(m.text || ""); setEditing(false); }} className="text-sub">{tr("chat_msg_cancel_edit", "Batal")}</button></div></div>
              ) : isJumboEmoji ? (
                <div
                  className={`flex items-center gap-1.5 py-0.5 ${isMine ? "justify-end" : "justify-start"}`}
                  data-testid="jumbo-emoji-message"
                >
                  {standaloneEmojis.map((em, idx) => (
                    <AnimatedJumboEmoji
                      key={`${em}-${idx}`}
                      emoji={em}
                      sizePx={standaloneEmojis.length === 1 ? 74 : standaloneEmojis.length === 2 ? 52 : 42}
                      delayMs={idx * 90}
                    />
                  ))}
                  {m.edited && <span className="ml-1 self-end text-[10px] text-sub opacity-75">{tr("chat_msg_edited", "· diedit")}</span>}
                </div>
              ) : <div className={`${plain ? "mt-1 text-sm" : `rounded-2xl px-3.5 py-2 text-[14.5px] leading-relaxed ${bubble}`} whitespace-pre-wrap break-words`}>{renderedBody}{m.edited && <span className="ml-1 text-[10px] opacity-70">{tr("chat_msg_edited", "· diedit")}</span>}</div>)}
              {images.length > 0 && (
                <div
                  className={`mt-1 ${
                    images.length > 1
                      ? "grid w-fit max-w-full grid-cols-2 gap-1.5"
                      : "flex w-fit max-w-full flex-col"
                  } ${isMine ? "ml-auto" : ""}`}
                >
                  {images.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setLightboxImg(a)}
                      className="group/img relative block w-fit max-w-full overflow-hidden rounded-xl border bg-surface text-left leading-none focus:outline-none cursor-zoom-in"
                      data-testid={`message-image-${a.id}`}
                    >
                      <img
                        src={fileUrl(a.id)}
                        alt={a.name || "Photo"}
                        loading="lazy"
                        decoding="async"
                        className={`${
                          images.length > 1
                            ? "block h-32 w-32 sm:h-44 sm:w-44 object-cover"
                            : "block h-auto w-auto max-h-72 max-w-[min(260px,calc(100vw-7rem))] sm:max-w-[360px] object-contain"
                        } transition-transform duration-200 group-hover/img:scale-[1.02]`}
                      />
                    </button>
                  ))}
                </div>
              )}
              {docs.map((a) => {
                const badge = getDocBadgeMeta(a);
                const sizeText = formatDocSize(a.size) || `${Math.ceil((a.size || 1024) / 1024)} KB`;
                return (
                  <div
                    key={a.id}
                    className="mt-1 flex items-center gap-1 rounded-xl border bg-surface pl-3 pr-1.5 py-1.5 text-sm text-ink max-w-full hover:bg-surface2 hover:border-brand/40 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => openDocumentPreview(a)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer py-0.5"
                      title={tr("chat_doc_preview_tip", "Klik untuk pratinjau dokumen")}
                      data-testid={`message-file-${a.id}`}
                    >
                      <span className={`inline-flex items-center justify-center rounded-md border px-1.5 py-0.5 text-[9.5px] font-extrabold shrink-0 ${badge.badgeClass}`}>
                        {badge.label}
                      </span>
                      <span className="max-w-[160px] sm:max-w-[200px] truncate font-medium">{a.name}</span>
                      <span className="text-[10px] text-sub shrink-0">{sizeText}</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void downloadAttachment(a).catch((err) =>
                          toast.error(err?.message || "Gagal mengunduh file.")
                        );
                      }}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sub transition hover:bg-surface2 hover:text-brand cursor-pointer"
                      title="Unduh file"
                      aria-label="Unduh file"
                    >
                      <Download size={14} />
                    </button>
                  </div>
                );
              })}
            </>)}
          </div>
          {!m.deleted && !editing && (
            <div className={`flex flex-col sm:flex-row items-center gap-0.5 opacity-100 md:opacity-0 transition-opacity group-hover:opacity-100 ${isMine ? "order-1" : ""}`}>
              <DropdownMenu>
                <DropdownMenuTrigger asChild><button className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full text-sub hover:bg-surface2" aria-label={tr("chat_msg_actions_aria", "Opsi pesan")} data-testid={`message-actions-${m.id}`}><MoreHorizontal size={15} /></button></DropdownMenuTrigger>
                <DropdownMenuContent
                  align={isMine ? "end" : "start"}
                  className="bg-surface"
                  onCloseAutoFocus={(e) => {
                    if (focusComposerOnCloseRef.current) {
                      e.preventDefault();
                      focusComposerOnCloseRef.current = false;
                      window.dispatchEvent(
                        new CustomEvent("circle:composer-focus", {
                          detail: { conversationId: conv?.id || m?.conversation_id },
                        })
                      );
                    }
                  }}
                >
                  <div className="flex gap-0.5 p-1">{QUICK.map((e) => <DropdownMenuItem key={e} onClick={(evt) => react(e, evt)} className="h-8 w-8 justify-center rounded-lg p-0 text-lg" data-testid={`react-${e}`}>{e}</DropdownMenuItem>)}</div>
                  <DropdownMenuItem
                    onClick={() => {
                      focusComposerOnCloseRef.current = true;
                      onReply(m);
                    }}
                    data-testid="action-reply"
                  >
                    <Reply size={14} className="mr-2" />{tr("chat_msg_action_reply", "Balas")}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={act(() => api.post(`/messages/${m.id}/pin`), "pop")} data-testid="action-pin"><Pin size={14} className="mr-2" />{m.pinned ? tr("chat_msg_action_unpin", "Lepas Sematan") : tr("chat_msg_action_pin", "Sematkan")}</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => onCreateTask(m)} data-testid="action-create-task"><CheckSquare size={14} className="mr-2" />{tr("chat_msg_action_task", "Buat Tugas")}</DropdownMenuItem>
                  {isMine && m.type === "text" && <DropdownMenuItem onClick={() => setEditing(true)} data-testid="action-edit"><Pencil size={14} className="mr-2" />{tr("chat_msg_action_edit", "Ubah")}</DropdownMenuItem>}
                  {(isMine || conv?.admin_ids?.includes(me?.user_id) || conv?.type === "dm" || conv?.type === "group_message") && <DropdownMenuItem onClick={act(() => api.delete(`/messages/${m.id}`), "trash")} className="text-rose-600" data-testid="action-delete"><Trash2 size={14} className="mr-2" />{tr("chat_msg_action_delete", "Hapus")}</DropdownMenuItem>}
                </DropdownMenuContent>
              </DropdownMenu>
              <MessageEmojiPicker onReact={react} messageId={m.id} isMine={isMine} />
            </div>
          )}
        </div>
        <ReactionBadges
          reactions={localReactions}
          onToggle={react}
          size="sm"
          align={isMine ? "end" : "start"}
          className="mt-1.5"
          getTestId={(e) => `reaction-${e}`}
        />
        {isMine && readBy !== undefined && (
          <ReadReceiptStatus
            readBy={readBy}
            readByUsers={readByUsers}
            conv={conv}
            userMap={userMap}
            tr={tr}
          />
        )}
      </div>
      <ImageLightbox image={lightboxImg} onClose={() => setLightboxImg(null)} />
    </div>
  );
}

export default memo(MessageItem);
