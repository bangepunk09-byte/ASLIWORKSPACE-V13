import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Search, PanelRight, BellOff, Bell, X, Pin, FileText, CheckSquare, UserPlus, MailPlus, Lock, LogOut, Archive, Trash2, Shield, MapPin, ShieldCheck, Sparkles, Check, Upload } from "lucide-react";
import { format, isToday, isYesterday, isThisYear } from "date-fns";
import { id as localeId } from "date-fns/locale/id";
import { toast } from "sonner";
import { api, errMsg, fileUrl } from "../../lib/api";
import { getActiveRoomSlug, roomStorageKey } from "../../lib/roomContext";
import { useApp } from "../../context/AppContext";
import { hasCompletedInitialHydrate, rehydrateIfServerRestarted } from "../../lib/persistentMirror";
import { Avatar, Spinner, fmtDate, GroupIcon, ImageLightbox } from "../../components/common";
import { getDocBadgeMeta, openDocumentPreview } from "../../lib/docPreview";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "../../components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "../../components/ui/dialog";
import { DivisionDeleteDialog } from "../../components/DivisionDeleteDialog";
import MessageItem from "./MessageItem";
import Composer from "./Composer";
import { requestImageCrop } from "../../components/GlobalImageCropper";
import {
  CHAT_CACHE,
  clearChatCache,
  getInitialMsgs,
  hydrateConversationsCache,
  upsertConversationInCache,
  removeConversationFromCache,
  clearConversationMessagesCache,
  removeGroupFromCache,
  appendMessageToCache,
  updateMessageInCache,
  seedPollCache,
  scheduleJsonStorageWrite,
} from "../../lib/workspaceCaches";
import { playSound } from "../../lib/sound";
import { lazyWithRetry } from "../../lib/lazyWithRetry";

const CreatePollDialog = lazyWithRetry(() => import("./CreatePollDialog"), "chat_poll");
const CreateApprovalDialog = lazyWithRetry(() => import("./CreateApprovalDialog"), "chat_approval");
const TaskCreate = lazyWithRetry(() => import("../tasks/TaskCreate"), "task_create");
const GroupDialog = lazyWithRetry(() => import("./GroupDialog").then((m) => ({ default: m.GroupDialog })), "chat_group");
const MemberPicker = lazyWithRetry(() => import("./GroupDialog").then((m) => ({ default: m.MemberPicker })), "chat_members");
const CircleFeatureHub = lazyWithRetry(() => import("./CircleFeatureHub"), "chat_hub");

export {
  CHAT_CACHE,
  clearChatCache,
  getInitialMsgs,
  hydrateConversationsCache,
  upsertConversationInCache,
  appendMessageToCache,
  updateMessageInCache,
};

const PREFETCH_TIMESTAMPS = new Map();
const PREFETCH_INFLIGHT = new Map();

function fetchMessagesDeduped(cid) {
  if (!cid) return Promise.resolve([]);
  const rid = getActiveRoomSlug();
  const dedupKey = `${rid}:${cid}`;
  const inflight = PREFETCH_INFLIGHT.get(dedupKey);
  if (inflight) return inflight;
  const p = api
    .get(`/conversations/${cid}/messages`, { params: { limit: 50 } })
    .then((r) => {
      const arr = Array.isArray(r.data) ? r.data : [];
      arr.forEach((m) => { if (m?.poll) seedPollCache(m.poll); });
      CHAT_CACHE[`msgs_${rid}_${cid}`] = arr;
      scheduleJsonStorageWrite(roomStorageKey(`circle_msgs_cache_${cid}`, rid), arr);
      return arr;
    })
    .finally(() => {
      PREFETCH_INFLIGHT.delete(dedupKey);
    });
  PREFETCH_INFLIGHT.set(dedupKey, p);
  return p;
}

export function prefetchConversation(cid) {
  if (!cid) return;
  const rid = getActiveRoomSlug();
  const stampKey = `${rid}:${cid}`;
  const now = Date.now();
  const lastAt = PREFETCH_TIMESTAMPS.get(stampKey) || 0;
  if (now - lastAt < 8000) return;
  if (CHAT_CACHE[`msgs_${rid}_${cid}`] && CHAT_CACHE[`conv_${rid}_${cid}`] && now - lastAt < 25000) return;
  PREFETCH_TIMESTAMPS.set(stampKey, now);
  if (!CHAT_CACHE[`msgs_${rid}_${cid}`]) {
    fetchMessagesDeduped(cid).catch(() => {});
  }
}

function writeMsgsCacheDeferred(cid, arr) {
  if (!cid || !Array.isArray(arr)) return;
  const rid = getActiveRoomSlug();
  CHAT_CACHE[`msgs_${rid}_${cid}`] = arr;
  scheduleJsonStorageWrite(roomStorageKey(`circle_msgs_cache_${cid}`, rid), arr);
}

function areMessagesEquivalent(a, b) {
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  if (a.length !== b.length) return false;
  if (a.length === 0) return true;
  const step = a.length > 20 ? Math.max(1, Math.floor(a.length / 20)) : 1;
  for (let i = 0; i < a.length; i += step) {
    const x = a[i];
    const y = b[i];
    if (!x || !y) return false;
    if (
      x.id !== y.id ||
      x.text !== y.text ||
      x.edited !== y.edited ||
      x.deleted !== y.deleted ||
      x.pinned !== y.pinned ||
      x.updated_at !== y.updated_at ||
      x.sticky_note?.progress !== y.sticky_note?.progress ||
      x.form_approval?.progress !== y.form_approval?.progress ||
      x.form_approval?.status !== y.form_approval?.status ||
      x.task_assignment?.status !== y.task_assignment?.status ||
      x.poll?.total_votes !== y.poll?.total_votes ||
      JSON.stringify(x.reactions || null) !== JSON.stringify(y.reactions || null)
    ) {
      return false;
    }
  }
  const lastA = a[a.length - 1];
  const lastB = b[b.length - 1];
  return (
    lastA?.id === lastB?.id &&
    lastA?.text === lastB?.text &&
    lastA?.edited === lastB?.edited &&
    lastA?.deleted === lastB?.deleted &&
    lastA?.pinned === lastB?.pinned &&
    lastA?.sticky_note?.progress === lastB?.sticky_note?.progress &&
    lastA?.form_approval?.progress === lastB?.form_approval?.progress &&
    lastA?.form_approval?.status === lastB?.form_approval?.status &&
    lastA?.task_assignment?.status === lastB?.task_assignment?.status
  );
}

function getMessageDateObj(msg) {
  if (!msg?.created_at) return null;
  const d = new Date(msg.created_at);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatChatDateDivider(dateObj, tr) {
  if (!dateObj) return "";
  if (isToday(dateObj)) return tr("chat_date_today", "Hari Ini");
  if (isYesterday(dateObj)) return tr("chat_date_yesterday", "Kemarin");
  if (isThisYear(dateObj)) return format(dateObj, "EEEE, d MMMM", { locale: localeId });
  return format(dateObj, "d MMMM yyyy", { locale: localeId });
}

function isCardChatMessage(msg) {
  return Boolean(
    msg && (
      msg.type === "poll" || msg.poll_id || msg.poll ||
      msg.type === "sticky_note" || msg.sticky_note ||
      msg.type === "form_approval" || msg.form_approval ||
      msg.type === "task_assignment_approval" || msg.task_assignment ||
      msg.type === "task" || msg.type === "approval_card" ||
      msg.type === "access_request_card" || msg.assistant_report
    )
  );
}

const CIRCLE_QUICK_PROMPTS = [
  { labelKey: "chat_qp_tugas_hari_ini", label: "Tugas Hari Ini", prompt: "Tugas hari ini" },
  { labelKey: "chat_qp_cuti", label: "Sisa Cuti Saya", prompt: "/cuti" },
  { labelKey: "chat_qp_morning", label: "Morning Brief", prompt: "/morning-brief" },
  { labelKey: "chat_qp_kpi", label: "KPI & Scorecard", prompt: "/kpi" },
  { labelKey: "chat_qp_rebalance", label: "Rebalance Beban", prompt: "/rebalance" },
  { labelKey: "chat_qp_blockers", label: "Kendala & Bottleneck", prompt: "/blockers" },
  { labelKey: "chat_qp_focus", label: "Mode Fokus Top 3", prompt: "/focus" },
  { labelKey: "chat_qp_standup", label: "Daily Standup", prompt: "/standup" },
  { labelKey: "chat_qp_project_health", label: "Kesehatan Proyek", prompt: "/project-health" },
  { labelKey: "chat_qp_schedule_today", label: "Agenda Hari Ini", prompt: "/schedule-today" },
  { labelKey: "chat_qp_risk", label: "Risiko Deadline", prompt: "/risk" },
  { labelKey: "chat_qp_sla", label: "Kepatuhan SLA", prompt: "/sla" },
  { labelKey: "chat_qp_leaderboard", label: "Leaderboard Tim", prompt: "/leaderboard" },
  { labelKey: "chat_qp_summary", label: "Ringkasan Workspace", prompt: "Ringkasan semua data workspace" }
];

function Panel({ conv, reload, onClose, onLeft }) {
  const { me, ws, userMap, prefs, savePrefs, isAdmin, online, t: tr } = useApp();
  const [tab, setTab] = useState("members");
  const [edit, setEdit] = useState(false);
  const [add, setAdd] = useState(false);
  const [lightboxImg, setLightboxImg] = useState(null);
  const [confirmDeleteGroup, setConfirmDeleteGroup] = useState(false);
  const [confirmDeleteDm, setConfirmDeleteDm] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const navigate = useNavigate();
  const { slug } = useParams();
  const messagesBasePath = slug ? `/w/${slug}/messages` : "/messages";
  const isOfficialOrDept = conv.group_type === "department" || String(conv.id || "").startsWith("group_official_");
  const isMyDeptManager = isOfficialOrDept && ["manager", "department_manager", "project_manager"].includes(me?.role) && me?.department && String(me.department).trim().toLowerCase() === String(conv.name || "").trim().toLowerCase();
  const isMember = Boolean(conv.is_member);
  const amAdmin = Boolean(
    isMember && (
      conv.can_manage ||
      (conv.created_by && conv.created_by === me?.user_id) ||
      conv.admin_ids?.includes(me?.user_id) ||
      isMyDeptManager ||
      (isOfficialOrDept && me?.role === "super_admin")
    )
  );
  const canDeleteOfficial = !isOfficialOrDept ? amAdmin : Boolean(isMember && isAdmin);
  const muted = (prefs.muted_conversations || []).includes(conv.id);
  const run = (fn, msg, sfx) => async () => {
    if (busyAction) return;
    setBusyAction(true);
    try { await fn(); if (sfx) playSound(sfx); msg && toast.success(msg); reload(); } catch (e) { toast.error(errMsg(e)); } finally { setBusyAction(false); }
  };
  const leaveGroup = async () => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      await api.post(`/groups/${conv.id}/leave`);
      playSound("trash");
      removeConversationFromCache(conv.id, me?.user_id);
      removeGroupFromCache(conv.id, me?.user_id);
      onClose?.();
      onLeft?.(conv.id);
      toast.success(tr("groups_left_toast", "Keluar dari grup"));
      navigate(messagesBasePath, { replace: true });
    } catch (e) {
      toast.error(errMsg(e, tr("chat_leave_group_err", "Gagal keluar dari grup")));
    } finally {
      setBusyAction(false);
    }
  };
  const toggleMute = async () => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      await api.post(`/conversations/${conv.id}/mute`, { muted: !muted });
      playSound("pop");
      savePrefs({ muted_conversations: muted ? (prefs.muted_conversations || []).filter((x) => x !== conv.id) : [...(prefs.muted_conversations || []), conv.id] });
    } catch (e) {
      toast.error(errMsg(e, tr("chat_mute_err", "Gagal mengubah pengaturan notifikasi")));
    } finally {
      setBusyAction(false);
    }
  };
  return (
    <div className="flex h-full flex-col" data-testid="chat-context-panel">
      <div className="flex h-14 sm:h-16 shrink-0 items-center justify-between border-b bg-surface px-4 pt-safe">
        <p className="font-bold">{tr("chat_detail_title", "Detail")}</p>
        <button onClick={onClose} aria-label={tr("chat_close_panel_aria", "Tutup panel")} className="btn-ghost flex h-9 w-9 items-center justify-center text-sub hover:text-ink"><X size={18} /></button>
      </div>
      <div className="p-4">
        {conv.type === "group" && <p className="text-sm text-sub">{conv.description}</p>}
        {conv.location && <p className="mt-2 flex items-center gap-1 text-xs text-sub"><MapPin size={12} />{conv.location}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={toggleMute} className="btn-ghost flex h-9 items-center gap-1.5 border px-3 text-xs font-semibold" data-testid="mute-conversation-btn">{muted ? <Bell size={14} /> : <BellOff size={14} />}{muted ? tr("chat_mute_on", "Aktifkan Notif") : tr("chat_mute_off", "Bisukan")}</button>
          {conv.type === "group" && amAdmin && <button onClick={() => setEdit(true)} className="btn-ghost h-9 border px-3 text-xs font-semibold" data-testid="edit-group-btn">{tr("chat_edit_group_btn", "Ubah Grup")}</button>}
          {conv.type === "group" && !conv.is_default && <button type="button" disabled={busyAction} onClick={leaveGroup} className="btn-ghost flex h-9 items-center gap-1 border px-3 text-xs font-semibold disabled:opacity-50" data-testid="leave-group-btn"><LogOut size={13} />{tr("chat_leave_group_btn", "Keluar")}</button>}
        </div>
      </div>
      <div className="flex items-center gap-1 border-b px-4 text-xs font-semibold">
        {[["members", tr("chat_panel_tab_members", "Anggota")], ["pinned", tr("chat_panel_tab_pinned", "Disematkan")], ["files", tr("chat_panel_tab_files", "File")], ["tasks", tr("chat_panel_tab_tasks", "Tugas")]].map(([tKey, tLabel]) => (
          <button
            key={tKey}
            type="button"
            onClick={() => { if (tab !== tKey) playSound("tab"); setTab(tKey); }}
            className={`-mb-px rounded-none border-b-2 px-2.5 py-2.5 transition-colors cursor-pointer ${
              tab === tKey
                ? "border-[var(--c-accent)] text-ink"
                : "border-transparent text-sub hover:text-ink hover:border-slate-300 dark:hover:border-slate-700"
            }`}
            data-testid={`panel-tab-${tKey}`}
          >
            {tLabel}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto p-3 scroll-thin">
        {tab === "members" && (<>
          {conv.type === "group" && amAdmin && conv.group_type === "private" && Array.isArray(conv.join_requests) && conv.join_requests.length > 0 && (
            <div className="mb-3 rounded-2xl border border-amber-200/80 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-2.5 space-y-2" data-testid="group-join-requests-box">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                {tr("chat_join_requests_title", "Permintaan Bergabung")} ({conv.join_requests.length})
              </p>
              {conv.join_requests.map((req) => {
                const ru = userMap[req.user_id] || { user_id: req.user_id, name: req.name || "Employee" };
                return (
                  <div key={req.user_id} className="flex items-center justify-between gap-2 rounded-xl bg-surface p-2 border border-amber-100 dark:border-amber-900/50">
                    <button type="button" onClick={() => navigate(`/people/${req.user_id}`)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                      <Avatar user={ru} size={28} showStatus={false} />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-ink">{ru.name}</p>
                        <p className="truncate text-[10px] text-sub">{ru.department || ru.job_title || tr("chat_wants_to_join", "Ingin bergabung")}</p>
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={run(() => api.post(`/groups/${conv.id}/join-requests/${req.user_id}/approve`), `${ru.name} ${tr("chat_join_approved_suffix", "di-approve masuk grup")}`)}
                        className="rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2 py-1 text-[10px] font-bold text-white cursor-pointer"
                        data-testid={`approve-join-${req.user_id}`}
                      >
                        {tr("chat_approve_btn", "Approve")}
                      </button>
                      <button
                        type="button"
                        onClick={run(() => api.post(`/groups/${conv.id}/join-requests/${req.user_id}/reject`), `${tr("chat_join_rejected_prefix", "Permintaan")} ${ru.name} ${tr("chat_join_rejected_suffix", "ditolak")}`)}
                        className="rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-950/30 px-2 py-1 text-[10px] font-bold text-rose-600 hover:bg-rose-100 cursor-pointer"
                        data-testid={`reject-join-${req.user_id}`}
                      >
                        {tr("chat_reject_btn", "Tolak")}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {conv.type === "group" && amAdmin && isOfficialOrDept && Array.isArray(conv.invitations) && conv.invitations.length > 0 && (
            <div className="mb-3 rounded-2xl border border-sky-200/80 dark:border-sky-800/70 bg-sky-50/70 dark:bg-sky-950/30 p-2.5 space-y-2" data-testid="group-invitations-box">
              <p className="text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                {tr("chat_sent_invitations_title", "Undangan Terkirim")} ({conv.invitations.length})
              </p>
              {conv.invitations.map((inv) => {
                const iu = userMap[inv.user_id] || { user_id: inv.user_id, name: inv.name || "Employee" };
                return (
                  <div key={inv.user_id} className="flex items-center justify-between gap-2 rounded-xl bg-surface p-2 border border-sky-100 dark:border-sky-900/50">
                    <button type="button" onClick={() => navigate(`/people/${inv.user_id}`)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                      <Avatar user={iu} size={28} showStatus={false} />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-ink">{iu.name}</p>
                        <p className="truncate text-[10px] text-sub">{iu.department || iu.job_title || tr("chat_waiting_confirm", "Menunggu konfirmasi")}</p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={run(() => api.delete(`/groups/${conv.id}/invitations/${inv.user_id}`), `${tr("chat_invite_cancelled_prefix", "Undangan untuk")} ${iu.name} ${tr("chat_invite_cancelled_suffix", "dibatalkan")}`)}
                      className="rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-950/30 px-2 py-1 text-[10px] font-bold text-rose-600 hover:bg-rose-100 cursor-pointer shrink-0"
                      data-testid={`cancel-invite-${inv.user_id}`}
                    >
                      {tr("chat_cancel_invite_btn", "Batalkan")}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          {conv.type === "group" && amAdmin && (
            <button onClick={() => setAdd(true)} className="mb-2 flex w-full items-center gap-2 rounded-xl p-2 text-sm font-semibold text-brand hover:bg-surface2 cursor-pointer" data-testid="add-members-btn">
              {isOfficialOrDept ? <MailPlus size={16} /> : <UserPlus size={16} />}
              {isOfficialOrDept ? tr("chat_invite_member_btn", "Undang anggota") : tr("chat_add_member_btn", "Tambah anggota")}
            </button>
          )}
          {(conv.member_ids || [])
            .filter((id) => conv.type !== "group" || id !== "user_circle_assistant")
            .map((id, i) => {
              const u = userMap[id];
              if (!u || (conv.type === "group" && (u.is_bot || u.role === "assistant"))) return null;
              const isCreator = conv.created_by === id;
              const adm = isCreator || conv.admin_ids?.includes(id);
              const canActOnMember = conv.type === "group" && amAdmin && id !== me?.user_id && !isCreator;
              return (
            <div key={`${id}-${i}`} className="group flex items-center gap-2.5 rounded-xl p-2 hover:bg-surface2">
              <button onClick={() => navigate(`/people/${id}`)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
                <Avatar user={u} size={32} />
                <span className="min-w-0">
                  <span className="flex items-center gap-1 truncate text-sm font-medium">
                    <span className="truncate">{u.name}</span>
                    {adm && <Shield size={11} className="shrink-0 text-brand" />}
                    {isCreator && <span className="shrink-0 rounded-full bg-brand/10 px-1.5 py-0.2 text-[9px] font-bold text-brand">{tr("groups_creator_badge", "Pembuat")}</span>}
                    {!isCreator && adm && <span className="shrink-0 rounded-full bg-amber-100 dark:bg-amber-900/40 px-1.5 py-0.2 text-[9px] font-bold text-amber-700 dark:text-amber-300">{tr("groups_co_admin_badge", "Co-Admin")}</span>}
                  </span>
                  <span className="block text-[11px] text-sub">{online.has(id) ? tr("nav_status_online", "Online") : u.job_title}</span>
                </span>
              </button>
              {canActOnMember && (
                <span className="hidden gap-1 group-hover:flex shrink-0">
                  <button onClick={run(() => api.post(`/groups/${conv.id}/members`, { admin_id: id, make_admin: !adm }))} className="text-[10px] font-semibold text-sub hover:text-ink cursor-pointer" data-testid={`toggle-admin-${id}`}>{adm ? tr("groups_revoke_co_admin", "Cabut Co-Admin") : tr("groups_make_co_admin", "Jadikan Co-Admin")}</button>
                  <button onClick={run(() => api.post(`/groups/${conv.id}/members`, { remove: [id] }), tr("chat_member_removed_toast", "Dikeluarkan"))} className="text-[10px] font-semibold text-rose-500 cursor-pointer" data-testid={`remove-member-${id}`}>{tr("chat_remove_member_btn", "Keluarkan")}</button>
                </span>
              )}
            </div>); })}
        </>)}
        {tab === "pinned" && (conv.pinned?.length ? conv.pinned.map((m) => <div key={m.id} className="mb-2 rounded-xl bg-surface2 p-2.5 text-sm"><p className="text-[11px] text-sub"><Pin size={10} className="inline" /> {userMap[m.sender_id]?.name} · {fmtDate(m.created_at, "d MMM")}</p><p className="mt-0.5 line-clamp-3">{m.text || tr("messages_attachment_preview", "Lampiran")}</p></div>) : <p className="p-2 text-sm text-sub">{tr("chat_pinned_empty", "Belum ada pesan disematkan.")}</p>)}
        {tab === "files" && (conv.files?.length ? <div className="grid grid-cols-3 gap-2">{conv.files.map((f) => {
          if (f.content_type?.startsWith("image/")) {
            return <button key={f.id} type="button" onClick={() => setLightboxImg(f)} className="overflow-hidden rounded-xl border focus:outline-none cursor-zoom-in"><img src={fileUrl(f.id)} alt={f.name} loading="lazy" decoding="async" className="aspect-square w-full object-cover transition-transform hover:scale-105" /></button>;
          }
          const badge = getDocBadgeMeta(f);
          return (
            <button key={f.id} type="button" onClick={() => openDocumentPreview(f)} className="col-span-3 flex items-center gap-2 rounded-xl bg-surface2 hover:bg-surface2/80 border border-transparent hover:border-brand/30 p-2 text-left text-xs transition-colors cursor-pointer">
              <span className={`inline-flex items-center justify-center rounded-md border px-1.5 py-0.5 text-[9px] font-extrabold shrink-0 ${badge.badgeClass}`}>{badge.label}</span>
              <span className="min-w-0 flex-1 truncate font-medium text-ink">{f.name}</span>
            </button>
          );
        })}</div> : <p className="p-2 text-sm text-sub">{tr("chat_files_empty", "Belum ada file yang dibagikan.")}</p>)}
        {tab === "tasks" && (conv.tasks?.length ? conv.tasks.map((t) => <button key={t.id} onClick={() => window.dispatchEvent(new CustomEvent("circle:open-task-detail", { detail: { id: t.id, code: t.number_str || (t.number ? `T-${t.number}` : ""), initialTask: t } }))} className="mb-1 flex w-full items-center gap-2 rounded-xl p-2 text-left text-sm hover:bg-surface2 cursor-pointer"><CheckSquare size={14} className="text-brand" /><span className="text-xs text-sub">T-{t.number}</span>{t.title}</button>) : <p className="p-2 text-sm text-sub">{tr("chat_tasks_empty", "Tugas yang dibuat dari obrolan ini akan muncul di sini.")}</p>)}
      </div>
      {conv.type === "dm" && (
        <div className="border-t bg-surface px-3 pt-2 pb-[max(env(safe-area-inset-bottom),0.5rem)] sm:px-4">
          <div className="flex h-[54px] items-center gap-2">
            <button
              type="button"
              onClick={() => { playSound("click"); setConfirmDeleteDm(true); }}
              className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full border border-rose-200 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
              data-testid="delete-dm-btn"
            >
              <Trash2 size={13} />
              {String(conv.id || "").startsWith("conv_circle_")
                ? tr("messages_ctx_clear_chat", "Bersihkan Riwayat Chat")
                : tr("chat_delete_dm_btn", "Hapus Chat")}
            </button>
          </div>
        </div>
      )}
      {conv.type === "group" && amAdmin && !conv.is_default && canDeleteOfficial && (
        <div className="border-t bg-surface px-3 pt-2 pb-[max(env(safe-area-inset-bottom),0.5rem)] sm:px-4">
          <div className="flex h-[54px] items-center gap-2">
            <button onClick={run(() => api.patch(`/groups/${conv.id}`, { archived: !conv.archived }), conv.archived ? tr("chat_group_restored_toast", "Dipulihkan") : tr("chat_group_archived_toast", "Diarsipkan"), "archive")} className="btn-ghost flex h-10 flex-1 items-center justify-center gap-1 border text-xs font-semibold" data-testid="archive-group-btn"><Archive size={13} />{conv.archived ? tr("chat_restore_btn", "Pulihkan") : tr("chat_archive_btn", "Arsipkan")}</button>
            <button onClick={() => { playSound("click"); setConfirmDeleteGroup(true); }} className="flex h-10 flex-1 items-center justify-center gap-1 rounded-full border border-rose-200 text-xs font-semibold text-rose-600" data-testid="delete-group-btn"><Trash2 size={13} />{tr("chat_delete_group_btn", "Hapus")}</button>
          </div>
        </div>
      )}
      <Dialog open={confirmDeleteDm} onOpenChange={setConfirmDeleteDm}>
        <DialogContent className="bg-surface rounded-3xl max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {String(conv.id || "").startsWith("conv_circle_")
                ? tr("messages_clear_chat_title", "Bersihkan Riwayat Chat?")
                : tr("messages_delete_chat_title", "Hapus Semua Chat Ini?")}
            </DialogTitle>
            <DialogDescription>
              {String(conv.id || "").startsWith("conv_circle_")
                ? tr("messages_clear_chat_desc", "Seluruh riwayat pesan dengan Asli akan dihapus, namun obrolan tetap tersedia.")
                : tr("messages_delete_chat_desc", "Seluruh isi pesan dan percakapan ini akan dihapus secara permanen.")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2">
            <button type="button" onClick={() => setConfirmDeleteDm(false)} className="btn-ghost h-9 border px-4 text-xs font-semibold">{tr("common_cancel", "Batal")}</button>
            <button
              type="button"
              onClick={async () => {
                setConfirmDeleteDm(false);
                try {
                  const { data } = await api.delete(`/conversations/${conv.id}`);
                  playSound("trash");
                  if (data?.is_circle_clear) {
                    clearConversationMessagesCache(conv.id, me?.user_id);
                    toast.success(tr("messages_clear_chat_success", "Riwayat pesan berhasil dibersihkan"));
                    reload();
                  } else {
                    removeConversationFromCache(conv.id, me?.user_id);
                    toast.success(tr("messages_delete_chat_success", "Percakapan berhasil dihapus"));
                    onClose?.();
                    navigate(messagesBasePath, { replace: true });
                  }
                } catch (e) {
                  toast.error(errMsg(e));
                }
              }}
              className="h-9 rounded-full bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700"
              data-testid="confirm-delete-dm-btn"
            >
              {String(conv.id || "").startsWith("conv_circle_")
                ? tr("messages_clear_chat_confirm", "Ya, Bersihkan Chat")
                : tr("messages_delete_chat_confirm", "Ya, Hapus Semua Chat")}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {isOfficialOrDept ? (
        <DivisionDeleteDialog
          open={confirmDeleteGroup}
          onOpenChange={setConfirmDeleteGroup}
          divisions={conv?.name ? [conv.name] : []}
          groupId={conv?.id || null}
          allDivisions={Array.isArray(ws?.divisions) ? ws.divisions : []}
          title={`${tr("div_del_group_title", "Hapus Grup Divisi Resmi")} “${conv?.name || ""}”?`}
          description={tr(
            "div_del_group_desc",
            "Menghapus grup resmi divisi ini juga menghapus divisi beserta seluruh data operasionalnya secara permanen."
          )}
          onConfirm={async (reassignTo) => {
            try {
              await api.delete(`/groups/${conv.id}`, {
                params: reassignTo ? { reassign_to: reassignTo } : undefined,
              });
              playSound("trash");
              removeConversationFromCache(conv.id, me?.user_id);
              removeGroupFromCache(conv.id, me?.user_id);
              toast.success(tr("chat_group_deleted_toast", "Grup dihapus"));
              navigate(messagesBasePath);
            } catch (e) {
              toast.error(errMsg(e));
            }
          }}
        />
      ) : (
        <Dialog open={confirmDeleteGroup} onOpenChange={setConfirmDeleteGroup}>
          <DialogContent className="bg-surface rounded-3xl max-w-sm">
            <DialogHeader>
              <DialogTitle>{tr("chat_delete_group_title", "Hapus Grup Ini?")}</DialogTitle>
              <DialogDescription>{tr("chat_delete_group_desc", "Anggota tidak lagi dapat mengakses obrolan grup ini setelah dihapus.")}</DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2 sm:gap-2">
              <button type="button" onClick={() => setConfirmDeleteGroup(false)} className="btn-ghost h-9 border px-4 text-xs font-semibold">{tr("common_cancel", "Batal")}</button>
              <button
                type="button"
                onClick={async () => {
                  setConfirmDeleteGroup(false);
                  try {
                    await api.delete(`/groups/${conv.id}`);
                    playSound("trash");
                    toast.success(tr("chat_group_deleted_toast", "Grup dihapus"));
                    navigate(messagesBasePath);
                  } catch (e) {
                    toast.error(errMsg(e));
                  }
                }}
                className="h-9 rounded-full bg-[#FF5364] px-4 text-xs font-semibold text-white hover:bg-[#e64454]"
              >
                {tr("chat_delete_group_confirm", "Ya, Hapus Grup")}
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {edit && (
        <Suspense fallback={null}>
          <GroupDialog open={edit} onOpenChange={setEdit} group={conv} onSaved={reload} />
        </Suspense>
      )}
      {add && (
        <Suspense fallback={null}>
          <MemberPicker
            open={add}
            onOpenChange={setAdd}
            exclude={Array.from(new Set([...(conv.member_ids || []), ...(isOfficialOrDept ? (conv.invitations || []).map((i) => i.user_id) : [])]))}
            title={isOfficialOrDept ? `${tr("groups_invite_modal_prefix", "Undang ke")} ${conv.name || tr("groups_filter_dept", "Grup Divisi")}` : tr("groups_member_picker_default_title", "Tambah Anggota")}
            submitLabel={isOfficialOrDept ? tr("groups_invite_submit", "Kirim Undangan") : tr("groups_member_picker_default_submit", "Tambah")}
            onPick={(ids) =>
              isOfficialOrDept
                ? run(() => api.post(`/groups/${conv.id}/invite`, { user_ids: ids }), tr("chat_invite_sent_toast", "Undangan terkirim ke rekan tim"))()
                : run(() => api.post(`/groups/${conv.id}/members`, { add: ids }), tr("chat_members_added_toast", "Anggota ditambahkan"))()
            }
          />
        </Suspense>
      )}
      <ImageLightbox image={lightboxImg} onClose={() => setLightboxImg(null)} />
    </div>
  );
}



const getInitialConv = (cid, me, hint = null) => {
  const rid = getActiveRoomSlug();
  const convKey = `conv_${rid}_${cid}`;
  if (hint && hint.id === cid) {
    const merged = { ...(CHAT_CACHE[convKey] || {}), ...hint };
    CHAT_CACHE[convKey] = merged;
    return merged;
  }
  if (CHAT_CACHE[convKey]) return CHAT_CACHE[convKey];
  try {
    const uid = me?.user_id;
    const saved =
      (uid && localStorage.getItem(roomStorageKey(`circle_convs_cache_${uid}`, rid))) ||
      localStorage.getItem(roomStorageKey("circle_convs_cache", rid));
    if (saved) {
      const arr = JSON.parse(saved);
      if (Array.isArray(arr)) {
        const found = arr.find((x) => x && x.id === cid);
        if (found) {
          CHAT_CACHE[convKey] = found;
          if (Array.isArray(found.messages) && !CHAT_CACHE[`msgs_${rid}_${cid}`]) {
            CHAT_CACHE[`msgs_${rid}_${cid}`] = found.messages;
          }
          return found;
        }
      }
    }
  } catch {}

  const isOfficial = String(cid || "").startsWith("group_official_");
  const isCircleId = String(cid || "").startsWith("conv_circle_");
  let name = isCircleId ? "Asli" : "";
  if (isOfficial) {
    name = cid.replace("group_official_", "");
    name = name.charAt(0).toUpperCase() + name.slice(1);
  }

  return {
    id: cid,
    type: isOfficial ? "group" : "dm",
    group_type: isOfficial ? "department" : undefined,
    name,
    member_ids: isCircleId ? ["user_circle_assistant", me?.user_id].filter(Boolean) : [],
    admin_ids: [],
    unread: 0,
    is_verified: isOfficial,
    ...(isOfficial ? { is_member: false } : {})
  };
};




export default function ChatView({ cid, initialConv = null, onChange, onRead, onLeft }) {
  const { me, ws, userMap, subscribe, online, t: tr } = useApp();
  const [conv, setConv] = useState(() => getInitialConv(cid, me, initialConv));
  const [msgs, setMsgs] = useState(() => getInitialMsgs(cid));
  const [loadingMsgs, setLoadingMsgs] = useState(() => {
    const initM = getInitialMsgs(cid);
    const initC = getInitialConv(cid, me, initialConv);
    return initM.length === 0 && Boolean(initC?.last_message_preview || initC?.last_message_at);
  });
  const [more, setMore] = useState(() => getInitialMsgs(cid).length >= 50);
  const [renderTailCount, setRenderTailCount] = useState(100);
  const [reply, setReply] = useState(null);
  const [typing, setTyping] = useState({});
  const [panel, setPanel] = useState(false);
  const [mobilePanel, setMobilePanel] = useState(false);
  const [poll, setPoll] = useState(false);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [taskFrom, setTaskFrom] = useState(null);
  const [featureHubOpen, setFeatureHubOpen] = useState(false);
  const [search, setSearch] = useState(null);
  const [results, setResults] = useState([]);
  const activeCidRef = useRef(cid);
  activeCidRef.current = cid;
  const onReadRef = useRef(onRead);
  onReadRef.current = onRead;
  const onLeftRef = useRef(onLeft);
  onLeftRef.current = onLeft;
  const bottom = useRef(null);
  const scroller = useRef(null);
  const messagesContentRef = useRef(null);
  const shouldPinBottomRef = useRef(true);
  const openedAtRef = useRef(Date.now());
  const composerRef = useRef(null);
  const dragDepthRef = useRef(0);
  const [dragActive, setDragActive] = useState(false);
  const navigate = useNavigate();
  const { slug } = useParams();
  const messagesBasePath = slug ? `/w/${slug}/messages` : "/messages";
  const [searchParams] = useSearchParams();

  const scrollToBottomInstant = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, []);

  useEffect(() => {
    dragDepthRef.current = 0;
    setDragActive(false);
    setPanel(false);
    setMobilePanel(false);
    setReply(null);
    setSearch(null);
    setResults([]);
    setTyping({});
    setRenderTailCount(100);
  }, [cid]);

  useEffect(() => {
    if (!cid) return undefined;
    const onKeyDown = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) {
        return;
      }
      if (poll || approvalOpen || Boolean(taskFrom) || featureHubOpen || mobilePanel) {
        return;
      }
      const hasBlockingOverlay = Boolean(
        document.querySelector(
          '[role="dialog"], [role="alertdialog"], [role="menu"], [data-radix-popper-content-wrapper], [data-testid="image-lightbox-modal"], [data-testid="doc-preview-modal"], [data-testid="sales-reminder-modal"], [data-testid="automation-dialog"], [data-testid="conversation-context-menu"], [data-testid="notification-rail-btn"][aria-expanded="true"]'
        )
      );
      if (hasBlockingOverlay) {
        return;
      }
      if (search !== null) {
        e.preventDefault();
        setSearch(null);
        return;
      }
      if (panel) {
        e.preventDefault();
        setPanel(false);
        return;
      }
      if (reply) {
        e.preventDefault();
        setReply(null);
        return;
      }
      e.preventDefault();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      navigate(messagesBasePath);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cid, poll, approvalOpen, taskFrom, featureHubOpen, mobilePanel, search, panel, reply, navigate, messagesBasePath]);

  useEffect(() => {
    if (!dragActive) return undefined;
    const resetDrag = () => {
      dragDepthRef.current = 0;
      setDragActive(false);
    };
    window.addEventListener("dragend", resetDrag);
    window.addEventListener("drop", resetDrag);
    return () => {
      window.removeEventListener("dragend", resetDrag);
      window.removeEventListener("drop", resetDrag);
    };
  }, [dragActive]);

  const loadConv = useCallback((signal) => {
    const targetCid = cid;
    const rid = getActiveRoomSlug();
    return api.get(`/conversations/${targetCid}`, signal ? { signal } : undefined).then((r) => {
      if (activeCidRef.current !== targetCid) return;
      if (r.data) {
        setConv(r.data);
        CHAT_CACHE[`conv_${rid}_${targetCid}`] = r.data;
      }
    }).catch((err) => {
      if (err?.code === "ERR_CANCELED" || err?.name === "CanceledError" || err?.name === "AbortError") return;
      if (activeCidRef.current !== targetCid) return;
      if (err?.response?.status === 404 || (err?.response?.status === 403 && CHAT_CACHE[`conv_${rid}_${targetCid}`]?.type === "dm")) {
        removeConversationFromCache(targetCid, me?.user_id);
        onLeftRef.current?.(targetCid);
        navigate(messagesBasePath, { replace: true });
      }
    });
  }, [cid, navigate, messagesBasePath, me?.user_id]);

  const markRead = useCallback(() => {
    const targetCid = cid;
    const rid = getActiveRoomSlug();
    if (CHAT_CACHE[`conv_${rid}_${targetCid}`]) {
      CHAT_CACHE[`conv_${rid}_${targetCid}`].unread = 0;
    }
    onReadRef.current?.(targetCid);
    api.post(`/conversations/${targetCid}/read`).catch(() => {});
  }, [cid]);

  const acceptInvite = async () => {
    try {
      const { data } = await api.post(`/groups/${cid}/accept-invite`);
      const next = { ...(conv || {}), ...(data || {}), is_member: true, has_invitation: false };
      setConv(next);
      upsertConversationInCache(next, me?.user_id);
      toast.success(`${tr("chat_invite_accepted_prefix", "Undangan diterima! Bergabung dengan")} ${conv?.name || tr("common_group", "grup")}`);
      api.get(`/conversations/${cid}/messages`).then((r) => {
        const arr = Array.isArray(r.data) ? r.data : [];
        setMsgs(arr);
      }).catch(() => {});
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const declineInvite = async () => {
    try {
      await api.post(`/groups/${cid}/decline-invite`);
      setConv((prev) => ({ ...(prev || {}), has_invitation: false }));
      toast.info(`${tr("chat_invite_declined_prefix", "Undangan ke grup")} "${conv?.name || tr("common_group", "grup")}" ${tr("chat_invite_declined_suffix", "ditolak.")}`);
      navigate(slug ? `/w/${slug}/groups` : "/groups");
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const join = async () => {
    const isDeptGroup = conv?.group_type === "department" || String(cid || "").startsWith("group_official_");
    if (isDeptGroup) {
      if (conv?.has_invitation) return acceptInvite();
      toast.error(`${tr("chat_dept_invite_only_err_1", "Grup divisi")} "${conv?.name || tr("common_group", "grup")}" ${tr("chat_dept_invite_only_err_2", "hanya dapat dimasuki melalui undangan resmi.")}`);
      return;
    }

    if (conv?.group_type === "private" || conv?.group_type === "project") {
      if (conv?.has_invitation) return acceptInvite();
      try {
        const { data } = await api.post(`/groups/${cid}/join`);
        if (data?.pending || data?.request_status === "pending") {
          setConv((prev) => ({ ...(prev || {}), has_pending_request: true, is_member: false }));
          toast.success(`${tr("chat_join_req_sent_1", "Permintaan izin bergabung ke")} "${conv?.name || tr("common_group", "grup")}" ${tr("chat_join_req_sent_2", "telah dikirim ke pembuat/admin grup")}`);
        } else if (data?.id) {
          setConv((prev) => ({ ...prev, ...data, is_member: true, has_pending_request: false }));
          upsertConversationInCache({ ...conv, ...data, is_member: true }, me?.user_id);
          toast.success(`${tr("chat_joined_group_prefix", "Bergabung dengan")} ${conv?.name || tr("common_group", "grup")}`);
          api.get(`/conversations/${cid}/messages`).then((r) => {
            const arr = Array.isArray(r.data) ? r.data : [];
            setMsgs(arr);
          }).catch(() => {});
        }
      } catch (e) {
        toast.error(errMsg(e));
      }
      return;
    }

    const nextMems = Array.from(new Set([...(conv?.member_ids || []), me?.user_id].filter(Boolean)));
    const optimistic = { ...conv, is_member: true, member_ids: nextMems, members: nextMems };
    setConv(optimistic);
    upsertConversationInCache(optimistic, me?.user_id);
    toast.success(`${tr("chat_joined_group_prefix", "Bergabung dengan")} ${conv?.name || tr("common_group", "grup")}`);
    try {
      const { data } = await api.post(`/groups/${cid}/join`);
      if (data && data.id) {
        setConv((prev) => ({ ...prev, ...data, is_member: true }));
        upsertConversationInCache({ ...optimistic, ...data, is_member: true }, me?.user_id);
      }
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  // Pin to bottom immediately on conversation switch, message count changes, and loading completion
  const msgCount = Array.isArray(msgs) ? msgs.length : 0;
  const lastMsgId = msgCount > 0 ? msgs[msgCount - 1]?.id : "";

  useLayoutEffect(() => {
    shouldPinBottomRef.current = true;
    openedAtRef.current = Date.now();
    scrollToBottomInstant();
  }, [cid, scrollToBottomInstant]);

  useLayoutEffect(() => {
    if (!shouldPinBottomRef.current) return;
    scrollToBottomInstant();
    const raf1 = requestAnimationFrame(() => {
      if (shouldPinBottomRef.current) scrollToBottomInstant();
    });
    return () => cancelAnimationFrame(raf1);
  }, [cid, msgCount, lastMsgId, loadingMsgs, scrollToBottomInstant]);

  // Keep pinned to bottom as async images, stickers, or approval cards settle, or when mobile keyboard resizes the viewport
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return undefined;
    const scrollerEl = scroller.current;
    const contentEl = messagesContentRef.current;
    if (!scrollerEl && !contentEl) return undefined;
    const ro = new ResizeObserver(() => {
      if (shouldPinBottomRef.current) {
        scrollToBottomInstant();
      }
    });
    if (scrollerEl) ro.observe(scrollerEl);
    if (contentEl) ro.observe(contentEl);
    return () => ro.disconnect();
  }, [cid, scrollToBottomInstant]);

  const handleScrollerScroll = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    // Do not unpin during initial settle right after opening a conversation
    if (Date.now() - openedAtRef.current < 450) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    shouldPinBottomRef.current = distFromBottom <= 100;
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    const targetCid = cid;
    shouldPinBottomRef.current = true;
    openedAtRef.current = Date.now();
    const initialConvData = getInitialConv(targetCid, me, initialConv);
    const initialMsgs = getInitialMsgs(targetCid);
    setConv((prev) => (prev?.id === targetCid ? prev : initialConvData));
    setMsgs((prev) => (areMessagesEquivalent(prev, initialMsgs) ? prev : initialMsgs));
    setMore(initialMsgs.length >= 50);
    setLoadingMsgs(initialMsgs.length === 0 && Boolean(initialConvData?.last_message_preview || initialConvData?.last_message_at));
    markRead();

    // Only eagerly fetch /conversations/:cid when metadata is incomplete (e.g. direct deep link or restricted group check).
    // When clicking from sidebar, initialConvData already has members/type/name/reads — full files/pinned load when Detail Panel opens!
    const hasBasicMeta = Boolean(
      initialConvData?.id === targetCid &&
      Array.isArray(initialConvData?.member_ids) &&
      initialConvData.member_ids.length > 0 &&
      initialConvData?.is_member !== false
    );
    if (!hasBasicMeta) {
      loadConv(controller.signal);
    }

    fetchMessagesDeduped(targetCid).then((arr) => {
      if (cancelled || activeCidRef.current !== targetCid) return;
      setLoadingMsgs(false);
      if (arr.length === 0 && initialMsgs.length > 0 && !hasCompletedInitialHydrate()) {
        rehydrateIfServerRestarted(api).catch(() => {});
        return;
      }
      setMore(arr.length >= 50);
      setMsgs((prev) => (areMessagesEquivalent(prev, arr) ? prev : arr));
      if (shouldPinBottomRef.current) {
        requestAnimationFrame(() => {
          if (!cancelled && shouldPinBottomRef.current) {
            scrollToBottomInstant();
            requestAnimationFrame(() => {
              if (!cancelled && shouldPinBottomRef.current) scrollToBottomInstant();
            });
          }
        });
      }
    }).catch((err) => {
      if (cancelled || err?.code === "ERR_CANCELED" || err?.name === "CanceledError" || err?.name === "AbortError") return;
      setLoadingMsgs(false);
      if (err?.response?.status === 403 && activeCidRef.current === targetCid) {
        setMsgs([]);
        loadConv();
      }
    });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [cid, me?.user_id]); // eslint-disable-line

  useEffect(() => {
    const onPrefill = (ev) => {
      const detail = ev?.detail || {};
      if (detail.conversationId && detail.conversationId !== cid) return;
      if (detail.replyMsg) setReply(detail.replyMsg);
    };
    window.addEventListener("circle:composer-prefill", onPrefill);
    return () => window.removeEventListener("circle:composer-prefill", onPrefill);
  }, [cid]);

  useEffect(() => subscribe((e) => {
    const d = e.data;
    if ((e.type === "group:updated" || e.type === "conversation:upsert") && d?.id === cid) {
      let becameMember = false;
      let wasRemoved = false;
      setConv((prev) => {
        const wasMember = prev?.is_member === true;
        const mems = Array.isArray(d.member_ids) ? d.member_ids : null;
        const nowMember = mems ? Boolean(me?.user_id && mems.includes(me.user_id)) : (d.is_member ?? prev?.is_member);
        if (!wasMember && nowMember) becameMember = true;
        const leftTarget = (e.left_user_id && e.left_user_id === me?.user_id) || (d.left_user_id && d.left_user_id === me?.user_id);
        if (leftTarget || (wasMember && mems && me?.user_id && !mems.includes(me.user_id))) {
          wasRemoved = true;
        }
        const next = {
          ...(prev || {}),
          ...d,
          ...(mems ? { is_member: nowMember } : {}),
          ...(Array.isArray(d.invitations) ? {
            has_invitation: Boolean(me?.user_id && d.invitations.some((inv) => inv?.user_id === me.user_id && inv?.status === "pending")),
          } : {}),
        };
        CHAT_CACHE[`conv_${getActiveRoomSlug()}_${cid}`] = next;
        return next;
      });
      if (wasRemoved) {
        removeConversationFromCache(cid, me?.user_id);
        removeGroupFromCache(cid, me?.user_id);
        setPanel(false);
        setMobilePanel(false);
        onLeftRef.current?.(cid);
        navigate(messagesBasePath, { replace: true });
        return;
      }
      if (becameMember) {
        loadConv();
        api.get(`/conversations/${cid}/messages`).then((r) => {
          const arr = Array.isArray(r.data) ? r.data : [];
          setMsgs(arr);
        }).catch(() => {});
      }
    }
    if (e.type === "group:deleted" && e.id === cid) {
      removeConversationFromCache(cid, me?.user_id);
      removeGroupFromCache(cid, me?.user_id);
      navigate(messagesBasePath, { replace: true });
    }
    if (e.type === "conversation:deleted" && e.id === cid) {
      if (e.is_circle_clear) {
        clearConversationMessagesCache(cid, me?.user_id);
        setMsgs([]);
      } else {
        removeConversationFromCache(cid, me?.user_id);
        if (e.conv_type === "group") removeGroupFromCache(cid, me?.user_id);
        navigate(messagesBasePath, { replace: true });
      }
    }
    if (e.type === "user:removed" && e.user_id) {
      const remUid = String(e.user_id).trim();
      const cachedConv = CHAT_CACHE[`conv_${getActiveRoomSlug()}_${cid}`];
      const curMems = Array.isArray(cachedConv?.member_ids)
        ? cachedConv.member_ids
        : (Array.isArray(cachedConv?.members) ? cachedConv.members : []);
      if (cid === `conv_circle_${remUid}` || (cachedConv?.type === "dm" && curMems.includes(remUid))) {
        removeConversationFromCache(cid, me?.user_id);
        onLeftRef.current?.(cid);
        navigate(messagesBasePath, { replace: true });
      }
    }
    if (e.type === "message:new" && d?.conversation_id === cid) {
      if (d.poll) seedPollCache(d.poll);
      setMsgs((x) => {
        const arr = Array.isArray(x) ? x : [];
        // Replace optimistic message if matching id, poll question, or text/sender
        const optIdx = arr.findIndex((y) => y.id === d.id || (y._optimistic && y.sender_id === d.sender_id && (y.text === d.text || (y.type === "poll" && d.type === "poll"))));
        const next = optIdx !== -1
          ? arr.map((y, idx) => (idx === optIdx ? d : y))
          : [...arr, d];
        writeMsgsCacheDeferred(cid, next);
        return next;
      });
      setTyping((t) => ({ ...t, [d.sender_id]: 0 }));
      requestAnimationFrame(() => bottom.current?.scrollIntoView({ behavior: "smooth" }));
      if (d.sender_id !== me?.user_id) {
        markRead();
        playSound("message_notif");
      }
    }
    if (e.type === "message:update" && d?.conversation_id === cid) {
      setMsgs((x) => {
        const arr = (Array.isArray(x) ? x : []).map((y) => (y.id === d.id ? d : y));
        writeMsgsCacheDeferred(cid, arr);
        return arr;
      });
      if (d?.pinned !== undefined) loadConv();
    }
    if (e.type === "read" && d?.conversation_id === cid) {
      setConv((c) => {
        if (!c) return c;
        const next = { ...c, reads: { ...(c.reads || {}), [d.user_id]: d.at } };
        CHAT_CACHE[`conv_${getActiveRoomSlug()}_${cid}`] = next;
        return next;
      });
    }
    if (e.type === "typing" && d?.conversation_id === cid) setTyping((t) => ({ ...t, [d.user_id]: Date.now() }));
  }), [subscribe, cid, me?.user_id]); // eslint-disable-line

  const hasActiveTyper = Object.values(typing).some((ts) => ts > 0);
  useEffect(() => {
    if (!hasActiveTyper) return undefined;
    const t = setInterval(() => {
      const now = Date.now();
      setTyping((prev) => {
        let changed = false;
        const next = {};
        for (const [k, v] of Object.entries(prev)) {
          if (v > 0 && now - v >= 4000) {
            changed = true;
          } else if (v > 0) {
            next[k] = v;
          }
        }
        return changed ? next : prev;
      });
    }, 1500);
    return () => clearInterval(t);
  }, [hasActiveTyper]);
  useEffect(() => {
    if (!search) { setResults([]); return undefined; }
    const qLower = search.toLowerCase();
    // Instant client-side search first
    const localMatches = (Array.isArray(msgs) ? msgs : []).filter((m) => (m.text || "").toLowerCase().includes(qLower));
    setResults(localMatches);
    const t = setTimeout(() => api.get(`/conversations/${cid}/messages`, { params: { q: search } }).then((r) => setResults(Array.isArray(r.data) ? r.data : [])), 220);
    return () => clearTimeout(t);
  }, [search, cid]);

  const older = async () => {
    shouldPinBottomRef.current = false;
    const h = scroller.current?.scrollHeight || 0;
    try {
      const { data } = await api.get(`/conversations/${cid}/messages`, { params: { before: msgs[0]?.created_at } });
      const arr = Array.isArray(data) ? data : [];
      setMore(arr.length >= 50);
      if (arr.length > 0) {
        setRenderTailCount((c) => c + arr.length + 20);
      }
      setMsgs((x) => [...arr, ...(Array.isArray(x) ? x : [])]);
      requestAnimationFrame(() => {
        if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight - h;
      });
    } catch {}
  };

  const [highlightedMsgId, setHighlightedMsgId] = useState(null);
  const highlightTimerRef = useRef(null);
  const msgsRef = useRef(msgs);
  msgsRef.current = msgs;
  const moreRef = useRef(more);
  moreRef.current = more;

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    };
  }, []);

  const jumpToMessage = useCallback(async (targetId) => {
    const cleanId = String(targetId || "").trim();
    if (!cleanId) return;

    const findMessageElement = (id) => {
      const container = scroller.current;
      if (!container) return null;
      const nodes = container.querySelectorAll("[data-message-id]");
      for (let i = 0; i < nodes.length; i += 1) {
        if (nodes[i].getAttribute("data-message-id") === id) return nodes[i];
      }
      return null;
    };

    const focusAndHighlight = (el, id) => {
      shouldPinBottomRef.current = false;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
      setHighlightedMsgId(null);
      requestAnimationFrame(() => {
        setHighlightedMsgId(id);
        highlightTimerRef.current = setTimeout(() => {
          setHighlightedMsgId((cur) => (cur === id ? null : cur));
        }, 1800);
      });
    };

    const existingEl = findMessageElement(cleanId);
    if (existingEl) {
      focusAndHighlight(existingEl, cleanId);
      return;
    }

    // Check if the target message is already loaded in memory but outside the rendered tail window
    const curMsgsInMem = Array.isArray(msgsRef.current) ? msgsRef.current : [];
    const loadedIdx = curMsgsInMem.findIndex((item) => item && item.id === cleanId);
    if (loadedIdx !== -1) {
      setRenderTailCount((c) => Math.max(c, curMsgsInMem.length - loadedIdx + 25));
      setTimeout(() => {
        const targetEl = findMessageElement(cleanId);
        if (targetEl) focusAndHighlight(targetEl, cleanId);
      }, 60);
      return;
    }

    // Target message may be in older history — fetch older pages until found
    let curList = [...curMsgsInMem];
    let hasMore = Boolean(moreRef.current);
    let found = false;
    const fetchedChunks = [];
    let pages = 0;

    while (!found && hasMore && pages < 8 && curList.length > 0) {
      pages += 1;
      const oldestCreatedAt = curList[0]?.created_at;
      if (!oldestCreatedAt) break;
      try {
        const { data } = await api.get(`/conversations/${cid}/messages`, {
          params: { before: oldestCreatedAt },
        });
        const arr = Array.isArray(data) ? data : [];
        if (!arr.length) {
          hasMore = false;
          break;
        }
        fetchedChunks.unshift(arr);
        curList = [...arr, ...curList];
        hasMore = arr.length >= 50;
        if (arr.some((item) => item && item.id === cleanId)) {
          found = true;
          break;
        }
      } catch {
        break;
      }
    }

    if (fetchedChunks.length > 0) {
      shouldPinBottomRef.current = false;
      const prepended = fetchedChunks.flat();
      setMore(hasMore);
      setRenderTailCount((prev) => Math.max(prev, curMsgsInMem.length + prepended.length + 25));
      setMsgs((prev) => {
        const base = Array.isArray(prev) ? prev : [];
        const seen = new Set(base.map((x) => x?.id).filter(Boolean));
        const uniqueOlder = prepended.filter((x) => x && (!x.id || !seen.has(x.id)));
        return [...uniqueOlder, ...base];
      });
    }

    if (found) {
      // Wait for React to commit the newly prepended messages to the DOM
      setTimeout(() => {
        const targetEl = findMessageElement(cleanId);
        if (targetEl) focusAndHighlight(targetEl, cleanId);
      }, 60);
    } else {
      toast.info(tr("chat_reply_not_found", "Pesan asli tidak ditemukan di riwayat obrolan ini"));
    }
  }, [cid, tr]);

  const activeConv = useMemo(() => conv || getInitialConv(cid, me), [conv, cid, me]);

  useEffect(() => {
    const reviseTask = searchParams.get("reviseTask");
    const draftText = searchParams.get("draft");
    if ((!reviseTask && !draftText) || !cid) return;
    if (activeConv?.id !== cid || activeConv?.is_member === false) return;

    let prefillText = "";
    if (reviseTask) {
      const taskNum = searchParams.get("taskNum") || "";
      const taskTitle = searchParams.get("taskTitle") || "";
      const label = [taskNum, taskTitle ? `(${taskTitle})` : ""].filter(Boolean).join(" ");
      prefillText = `Revisi ${label}: `.replace(/\s+/g, " ");
    } else if (draftText) {
      prefillText = draftText;
    }
    if (!prefillText) return;

    const t = setTimeout(() => {
      window.dispatchEvent(
        new CustomEvent("circle:composer-prefill", {
          detail: { conversationId: cid, text: prefillText },
        })
      );
      navigate(`${messagesBasePath}/${cid}`, { replace: true });
    }, 80);
    return () => clearTimeout(t);
  }, [searchParams, cid, activeConv?.id, activeConv?.is_member, navigate, messagesBasePath]);

  const memList = useMemo(
    () => (Array.isArray(activeConv.member_ids) ? activeConv.member_ids : (Array.isArray(activeConv.members) ? activeConv.members : [])),
    [activeConv.member_ids, activeConv.members]
  );
  const otherMemberId = useMemo(
    () => memList.find((x) => x && x !== me?.user_id) || (activeConv?.is_self_dm ? me?.user_id : null),
    [memList, me?.user_id, activeConv?.is_self_dm]
  );
  const isCircleAssistantConv = activeConv.type === "dm" && (otherMemberId === "user_circle_assistant" || activeConv.id?.startsWith("conv_circle_"));
  const other = useMemo(() => (
    activeConv.type === "dm" ? (
      isCircleAssistantConv ? {
        user_id: "user_circle_assistant",
        name: ws?.assistant_name || "Asli",
        job_title: tr("messages_assistant_role", "Asisten AI Workspace"),
        avatar: ws?.assistant_avatar || "https://api.dicebear.com/7.x/bottts/svg?seed=aslispace&backgroundColor=FF5364"
      } : (userMap?.[otherMemberId] || null)
    ) : null
  ), [activeConv.type, isCircleAssistantConv, ws?.assistant_name, ws?.assistant_avatar, userMap, otherMemberId, tr]);

  const title = activeConv.type === "dm"
    ? (other?.name || (activeConv.name && activeConv.name !== "Direct Message" ? activeConv.name : tr("messages_default_dm_title", "Pesan Langsung")))
    : (activeConv.name || tr("messages_default_group_title", "Grup Chat"));
  const typers = useMemo(() => {
    const entries = Object.entries(typing);
    if (!entries.length) return [];
    const now = Date.now();
    return entries.filter(([, ts]) => now - ts < 4000).map(([id]) => userMap[id]?.name?.split(" ")[0]).filter(Boolean);
  }, [typing, userMap]);

  const safeMsgs = useMemo(() => (Array.isArray(msgs) ? msgs : []), [msgs]);
  const hiddenOlderCount = Math.max(0, safeMsgs.length - renderTailCount);
  const visibleMsgs = useMemo(
    () => (hiddenOlderCount > 0 ? safeMsgs.slice(hiddenOlderCount) : safeMsgs),
    [safeMsgs, hiddenOlderCount]
  );
  const messageDayGroups = useMemo(() => {
    const groups = [];
    const groupMap = new Map();
    for (let i = 0; i < visibleMsgs.length; i += 1) {
      const m = visibleMsgs[i];
      if (!m) continue;
      const d = getMessageDateObj(m);
      const dayKey = d ? format(d, "yyyy-MM-dd") : (groups[groups.length - 1]?.key || "undated");
      let targetGroup = groupMap.get(dayKey);
      if (!targetGroup) {
        targetGroup = { key: dayKey, dateObj: d, items: [m] };
        groupMap.set(dayKey, targetGroup);
        groups.push(targetGroup);
      } else {
        if (!targetGroup.dateObj && d) targetGroup.dateObj = d;
        targetGroup.items.push(m);
      }
    }
    return groups;
  }, [visibleMsgs]);
  const myUserId = me?.user_id;
  const lastMineMsg = useMemo(() => {
    if (!myUserId) return null;
    for (let i = safeMsgs.length - 1; i >= 0; i -= 1) {
      const m = safeMsgs[i];
      if (m && (m.sender_id === myUserId || m.user_id === myUserId)) return m;
    }
    return null;
  }, [safeMsgs, myUserId]);
  const lastMine = lastMineMsg?.id;

  const lastMineReadInfo = useMemo(() => {
    if (!lastMineMsg) return undefined;
    const toEpochMs = (v) => {
      if (!v) return 0;
      if (typeof v === "number") return v;
      const n = Number(v);
      if (!Number.isNaN(n) && n > 0) return n;
      const parsed = new Date(v).getTime();
      return Number.isNaN(parsed) ? 0 : parsed;
    };
    const msgMs = toEpochMs(lastMineMsg.created_at);
    if (!msgMs) return { count: 0, readers: [] };
    const readerMap = new Map();
    for (const [id, at] of Object.entries(activeConv.reads || {})) {
      const readMs = toEpochMs(at);
      if (id && id !== myUserId && readMs >= msgMs) {
        readerMap.set(id, {
          user_id: id,
          read_at: at,
          read_ms: readMs,
        });
      }
    }
    for (let i = safeMsgs.length - 1; i >= 0; i -= 1) {
      const m = safeMsgs[i];
      const mMs = toEpochMs(m?.created_at);
      if (mMs < msgMs) break;
      const sid = m?.sender_id || m?.user_id;
      if (sid && sid !== myUserId) {
        const existing = readerMap.get(sid);
        if (!existing || mMs > existing.read_ms) {
          readerMap.set(sid, {
            user_id: sid,
            read_at: m?.created_at,
            read_ms: mMs,
          });
        }
      }
    }
    const readers = Array.from(readerMap.values()).sort((a, b) => (b.read_ms || 0) - (a.read_ms || 0));
    return { count: readers.length, readers };
  }, [lastMineMsg, activeConv.reads, safeMsgs, myUserId]);
  const lastMineReadBy = lastMineReadInfo?.count;
  const lastMineReaders = lastMineReadInfo?.readers;

  const openPanel = useCallback(() => {
    if (window.innerWidth >= 1280) {
      setPanel((p) => {
        const next = !p;
        if (next) loadConv();
        return next;
      });
    } else {
      setMobilePanel(true);
      loadConv();
    }
  }, [loadConv]);

  const handleReply = useCallback((msg) => {
    setReply(msg);
    composerRef.current?.focus?.();
  }, []);

  const handleSent = (m, replaceId) => {
    setMsgs((x) => {
      const arr = Array.isArray(x) ? x : [];
      let next;
      if (m === null && replaceId) {
        next = arr.filter((y) => y.id !== replaceId);
      } else if (replaceId) {
        const idx = arr.findIndex((y) => y.id === replaceId || y.id === m.id);
        next = idx !== -1 ? arr.map((y, i) => (i === idx ? m : y)) : [...arr, m];
      } else {
        next = arr.some((y) => y.id === m.id) ? arr : [...arr, m];
      }
      writeMsgsCacheDeferred(cid, next);
      return next;
    });
    if (m !== null) {
      shouldPinBottomRef.current = true;
      requestAnimationFrame(() => bottom.current?.scrollIntoView({ behavior: "smooth" }));
    }
  };

  const askCircleQuick = async (promptText) => {
    if (!promptText || !cid) return;
    const tempId = `msg_opt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const optimisticMsg = {
      id: tempId,
      conversation_id: cid,
      sender_id: me?.user_id || "user_admin1",
      user_id: me?.user_id || "user_admin1",
      text: promptText,
      type: "text",
      attachments: [],
      created_at: new Date().toISOString(),
      _optimistic: true
    };
    playSound("message");
    handleSent(optimisticMsg);
    try {
      const { data } = await api.post(`/conversations/${cid}/messages`, { text: promptText });
      handleSent(data, tempId);
    } catch (e) {
      handleSent(null, tempId);
      toast.error(errMsg(e));
    }
  };

  const canDropFiles = activeConv.is_member !== false && !activeConv.archived;

  const hasDraggedFiles = (e) => {
    const dt = e?.dataTransfer;
    if (!dt) return false;
    if (dt.types && Array.from(dt.types).includes("Files")) return true;
    if (dt.items && Array.from(dt.items).some((it) => it.kind === "file")) return true;
    return Boolean(dt.files && dt.files.length > 0);
  };

  const extractDroppedFiles = (dt) => {
    if (!dt) return [];
    const direct = Array.from(dt.files || []).filter(Boolean);
    if (direct.length > 0) return direct;
    return Array.from(dt.items || [])
      .filter((it) => it.kind === "file")
      .map((it) => it.getAsFile())
      .filter(Boolean);
  };

  const handleChatDragEnter = (e) => {
    if (!canDropFiles || !hasDraggedFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    if (!dragActive) setDragActive(true);
  };

  const handleChatDragOver = (e) => {
    if (!canDropFiles || !hasDraggedFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    if (!dragActive) setDragActive(true);
  };

  const handleChatDragLeave = (e) => {
    if (!canDropFiles) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0 || e.relatedTarget === null) {
      dragDepthRef.current = 0;
      setDragActive(false);
    }
  };

  const handleChatDrop = async (e) => {
    dragDepthRef.current = 0;
    setDragActive(false);
    if (!canDropFiles) return;
    const dropped = extractDroppedFiles(e.dataTransfer);
    if (dropped.length === 0) return;
    e.preventDefault();
    e.stopPropagation();
    const processed = await requestImageCrop(dropped);
    if (processed && processed.length > 0) {
      composerRef.current?.addFiles(processed);
      composerRef.current?.focus();
    }
  };

  return (
    <div className="flex h-full max-h-full w-full max-w-full min-w-0 flex-1 overflow-hidden overscroll-none" data-testid="chat-view">
      <div
        onDragEnter={handleChatDragEnter}
        onDragOver={handleChatDragOver}
        onDragLeave={handleChatDragLeave}
        onDrop={handleChatDrop}
        className="relative flex h-full max-h-full w-full max-w-full min-w-0 flex-1 flex-col overflow-hidden bg-background"
      >
        {dragActive && canDropFiles && (
          <div
            className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-background/85 p-6"
            data-testid="chat-drop-overlay"
          >
            <div className="flex w-full max-w-md flex-col items-center justify-center rounded-3xl border-2 border-dashed border-brand bg-surface/95 px-6 py-10 text-center shadow-xl">
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand/10 text-brand">
                <Upload size={26} />
              </div>
              <p className="text-base font-bold text-ink">
                {tr("chat_drop_title", "Lepaskan gambar atau file di sini")}
              </p>
              <p className="mt-1 text-xs text-sub">
                {tr("chat_drop_desc", "Otomatis dilampirkan ke kolom pesan obrolan ini")}
              </p>
            </div>
          </div>
        )}
        <header className="flex h-14 sm:h-16 shrink-0 items-center gap-1.5 sm:gap-2 border-b bg-surface px-2.5 sm:px-5 pt-safe select-none">
          <button onClick={() => navigate(messagesBasePath)} className="btn-ghost flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center lg:hidden" aria-label={tr("common_back", "Kembali")} data-testid="chat-back-btn"><ArrowLeft size={20} /></button>
          <button onClick={openPanel} className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3 py-1 text-left cursor-pointer">
            {other ? <Avatar user={other} size={36} /> : <GroupIcon c={activeConv} size={36} />}
            <span className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="truncate text-sm sm:text-base font-bold leading-snug py-0.5" data-testid="chat-title">{title}</span>
                {(activeConv.group_type === "department" || String(activeConv.id || "").startsWith("group_official_")) && <ShieldCheck size={14} className="shrink-0 text-blue-500 fill-blue-500/10" />}
              </div>
              <span className="block truncate text-[11px] sm:text-xs text-sub leading-snug">{typers.length ? <span className="text-brand" data-testid="typing-indicator">{typers.join(", ")} {tr("chat_typing_suffix", "sedang mengetik…")}</span> : other ? (online.has(other.user_id) ? tr("nav_status_online", "Online") : other.job_title) : `${(activeConv.member_ids || []).filter((id) => id !== "user_circle_assistant").length} ${tr("chat_members_unit", "anggota")}${activeConv.archived ? ` ${tr("chat_archived_badge", "· Diarsipkan")}` : ""}`}</span>
            </span>
          </button>
          {isCircleAssistantConv && (
            <button
              type="button"
              onClick={() => setFeatureHubOpen(true)}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-brand/30 bg-brand/10 px-2.5 sm:px-3 text-xs font-bold text-brand hover:bg-brand/15 transition-colors"
              data-testid="circle-hub-header-btn"
            >
              <Sparkles size={14} />
              <span className="hidden sm:inline">{tr("chat_ai_features_desktop", "60+ Fitur AI")}</span>
              <span className="sm:hidden">{tr("chat_ai_features_mobile", "Fitur AI")}</span>
            </button>
          )}
          <button onClick={() => setSearch(search === null ? "" : null)} className={`btn-ghost flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center ${search !== null ? "text-brand bg-brand/10" : "text-sub"}`} aria-label={tr("common_search", "Cari")} data-testid="chat-search-toggle"><Search size={18} /></button>
          <button onClick={openPanel} className="btn-ghost flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center text-sub" aria-label={tr("chat_detail_title", "Detail")} data-testid="chat-details-toggle"><PanelRight size={18} /></button>
        </header>

        {search !== null && (
          <div className="shrink-0 border-b border-border bg-surface p-2.5 sm:p-3">
            <div className="flex items-center gap-2 rounded-xl border border-border bg-surface2 px-3 transition-colors focus-within:border-brand">
              <Search size={15} className="shrink-0 text-sub" />
              <input
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); setSearch(null); } }}
                placeholder={tr("chat_search_input_ph", "Cari pesan di obrolan ini…")}
                className="h-10 flex-1 min-w-0 bg-transparent text-sm text-ink placeholder:text-sub outline-none"
                data-testid="chat-search-input"
              />
              {Boolean(search) && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label={tr("common_clear_search", "Hapus pencarian")}
                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-sub transition-colors hover:bg-surface hover:text-ink cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>
            {results.length > 0 && <div className="mt-2 max-h-48 overflow-y-auto">{results.map((m, i) => <button type="button" key={m.id || i} onClick={() => { if (m.id) { jumpToMessage(m.id); setSearch(null); } }} className="block w-full rounded-lg p-2 text-left text-sm hover:bg-surface2 cursor-pointer"><b>{userMap[m.sender_id]?.name}</b> <span className="text-xs text-sub">{fmtDate(m.created_at, "d MMM HH:mm")}</span><p className="truncate">{m.text}</p></button>)}</div>}
          </div>
        )}
        <div
          ref={scroller}
          onScroll={handleScrollerScroll}
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain px-3.5 py-3 sm:px-6 sm:py-4 scroll-thin"
          data-testid="message-list"
        >
          <div ref={messagesContentRef}>
          {more && safeMsgs.length > 0 && hiddenOlderCount === 0 && <div className="mb-2 text-center"><button onClick={older} className="rounded-full bg-surface2 px-3 py-1 text-xs font-semibold text-sub" data-testid="load-older-btn">{tr("chat_load_older_btn", "Muat pesan sebelumnya")}</button></div>}
          {hiddenOlderCount > 0 && (
            <div className="mb-2 text-center">
              <button
                type="button"
                onClick={() => setRenderTailCount((c) => c + 100)}
                className="rounded-full bg-surface2 px-3.5 py-1 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
                data-testid="expand-loaded-older-btn"
              >
                Tampilkan +{Math.min(100, hiddenOlderCount)} pesan lebih lama ({hiddenOlderCount} tersisa)
              </button>
            </div>
          )}
          {messageDayGroups.map((group) => {
            const dateLabel = formatChatDateDivider(group.dateObj, tr);
            return (
              <div key={group.key} data-testid={`chat-day-group-${group.key}`}>
                {dateLabel && (
                  <div
                    className="my-3 flex justify-center"
                    data-testid={`chat-date-divider-${group.key}`}
                  >
                    <span className="inline-flex items-center rounded-full border border-slate-200/80 bg-surface px-3.5 py-1 text-[11px] font-semibold text-slate-600 shadow-xs dark:border-slate-700/80 dark:bg-slate-800 dark:text-slate-200 select-none">
                      {dateLabel}
                    </span>
                  </div>
                )}
                {group.items.map((m, i) => {
                  const prev = group.items[i - 1];
                  const prevIsCard = isCardChatMessage(prev);
                  const grouped = Boolean(
                    prev &&
                    prev.sender_id === m.sender_id &&
                    prev.type !== "call" &&
                    new Date(m.created_at) - new Date(prev.created_at) < 300000
                  );
                  const mine = Boolean(myUserId && (m.sender_id === myUserId || m.user_id === myUserId));
                  return (
                    <MessageItem
                      key={m.id || `${group.key}-${i}`}
                      m={m}
                      mine={mine}
                      grouped={grouped}
                      prevIsCard={prevIsCard}
                      conv={activeConv}
                      onReply={handleReply}
                      onCreateTask={setTaskFrom}
                      onJumpToMessage={jumpToMessage}
                      highlighted={Boolean(highlightedMsgId && m.id === highlightedMsgId)}
                      readBy={m.id === lastMine ? lastMineReadBy : undefined}
                      readByUsers={m.id === lastMine ? lastMineReaders : undefined}
                    />
                  );
                })}
              </div>
            );
          })}
          {!safeMsgs.length && loadingMsgs && (
            <div className="space-y-4 py-6" aria-busy="true">
              <div className="flex items-start gap-2.5">
                <div className="h-8 w-8 shrink-0 rounded-full bg-surface2 animate-pulse" />
                <div className="space-y-2 max-w-[65%] w-64">
                  <div className="h-3 w-24 rounded-full bg-surface2 animate-pulse" />
                  <div className="h-12 w-full rounded-2xl bg-surface2 animate-pulse" />
                </div>
              </div>
              <div className="flex justify-end">
                <div className="h-11 w-52 rounded-2xl bg-brand/15 animate-pulse" />
              </div>
              <div className="flex items-start gap-2.5">
                <div className="h-8 w-8 shrink-0 rounded-full bg-surface2 animate-pulse" />
                <div className="h-10 w-44 rounded-2xl bg-surface2 animate-pulse" />
              </div>
            </div>
          )}
          {!safeMsgs.length && !loadingMsgs && (() => {
            const isDeptLocked = (activeConv.group_type === "department" || String(activeConv.id || "").startsWith("group_official_")) && activeConv.is_member === false;
            return (
              <div className="mx-auto max-w-md py-16 text-center">
                <p className="text-sm font-semibold text-ink">
                  {isDeptLocked
                    ? tr("chat_dept_locked_title", "Grup Divisi Khusus Undangan")
                    : (activeConv.group_type === "private" || activeConv.group_type === "project") && activeConv.is_member === false
                    ? (activeConv.group_type === "project" ? tr("chat_project_locked_title", "Grup Proyek Memerlukan Izin") : tr("chat_private_locked_title", "Grup Privat Terkunci"))
                    : isCircleAssistantConv
                    ? tr("chat_circle_welcome_title", "Halo! Saya Asli, Asisten Analitik Workspace Anda.")
                    : `${tr("chat_start_greeting_prefix", "Mulai sapa")} ${title}.`}
                </p>
                {isDeptLocked ? (
                  <p className="mt-1.5 text-xs text-sub leading-relaxed">
                    {activeConv.has_invitation
                      ? `${tr("chat_dept_has_invite_1", "Anda memiliki undangan resmi untuk bergabung ke grup divisi")} ${activeConv.name}. ${tr("chat_dept_has_invite_2", "Klik Terima Undangan di bawah untuk masuk.")}`
                      : `${tr("chat_dept_no_invite_1", "Hanya anggota divisi")} ${activeConv.name} ${tr("chat_dept_no_invite_2", "atau rekan tim yang menerima undangan resmi yang dapat mengakses obrolan di sini.")}`}
                  </p>
                ) : (activeConv.group_type === "private" || activeConv.group_type === "project") && activeConv.is_member === false ? (
                  <p className="mt-1.5 text-xs text-sub leading-relaxed">
                    {tr("groups_private_lock_desc", "Grup ini memerlukan undangan atau approval dari Pembuat atau Co-Admin Grup untuk melihat dan mengirim pesan di sini.")}
                  </p>
                ) : isCircleAssistantConv && (
                  <p className="mt-1.5 text-xs text-sub leading-relaxed">
                    {tr("chat_circle_welcome_desc", "Tanyakan apa saja soal data live workspace: jumlah employee, load tim, tugas telat per divisi, proyek, feed Beranda, polling, atau ketik")} <code className="rounded bg-surface2 px-1 py-0.5">/task judul</code>.
                  </p>
                )}
              </div>
            );
          })()}
          <div ref={bottom} />
          </div>
        </div>
        {isCircleAssistantConv && activeConv.is_member !== false && (
          <div className="border-t bg-surface/80 px-2.5 py-1.5 sm:px-4 sm:py-2" data-testid="circle-quick-prompts">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setFeatureHubOpen(true)}
                className="hidden sm:inline-flex shrink-0 items-center gap-1 rounded-xl bg-brand px-2.5 py-1 text-xs font-bold text-white shadow-xs hover:opacity-90 transition-opacity"
                data-testid="circle-quick-hub-btn"
              >
                <Sparkles size={12} /> {tr("chat_ai_all_features", "Semua 60+ Fitur")}
              </button>
              {CIRCLE_QUICK_PROMPTS.map((q) => (
                <button
                  key={q.prompt}
                  type="button"
                  onClick={() => askCircleQuick(q.prompt)}
                  className="shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-surface2/70 px-2.5 py-1 text-xs font-medium text-ink hover:border-brand hover:text-brand transition-colors"
                >
                  {tr(q.labelKey, q.label)}
                </button>
              ))}
            </div>
          </div>
        )}
        {activeConv.is_member === false ? (
          <div className="border-t bg-surface p-4 text-center">
            {activeConv.has_invitation ? (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button type="button" onClick={declineInvite} className="inline-flex h-11 items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 dark:bg-rose-950/30 px-5 text-sm font-semibold text-rose-600 hover:bg-rose-100 cursor-pointer" data-testid="decline-group-invite-btn">
                  <X size={15} /> {tr("chat_decline_invite_btn", "Tolak Undangan")}
                </button>
                <button type="button" onClick={acceptInvite} className="inline-flex h-11 items-center gap-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 px-6 text-sm font-bold text-white shadow-xs cursor-pointer" data-testid="accept-group-invite-btn">
                  <Check size={15} /> {tr("chat_accept_invite_btn", "Terima Undangan")}
                </button>
              </div>
            ) : (activeConv.group_type === "department" || String(activeConv.id || "").startsWith("group_official_")) ? (
              <span className="inline-flex h-11 items-center gap-2 rounded-full border bg-surface2 px-6 text-sm font-semibold text-sub" data-testid="invite-only-group-footer">
                <Lock size={15} /> {tr("chat_invite_only_footer", "Khusus Anggota & Undangan")}
              </span>
            ) : activeConv.has_pending_request ? (
              <button type="button" disabled className="inline-flex h-11 items-center rounded-full border bg-surface2 px-6 text-sm font-semibold text-sub opacity-85 cursor-not-allowed" data-testid="pending-group-join-btn">
                {tr("chat_pending_approval_btn", "Menunggu Approval Pembuat / Admin Grup…")}
              </button>
            ) : (
              <button onClick={join} className="btn-accent h-11 px-6 font-semibold" data-testid="join-group-btn">
                {(activeConv.group_type === "private" || activeConv.group_type === "project") ? `${tr("chat_request_join_prefix", "Minta Izin Gabung ke")} ${activeConv.name}` : `${tr("chat_join_group_prefix", "Gabung ke")} ${activeConv.name}`}
              </button>
            )}
          </div>
        ) : <Composer ref={composerRef} conv={activeConv} reply={reply} onCancelReply={() => setReply(null)} onRestoreReply={(r) => setReply(r || null)} onPoll={() => setPoll(true)} onApproval={() => setApprovalOpen(true)} onSent={handleSent} isCircleConv={isCircleAssistantConv} onOpenFeatureHub={() => setFeatureHubOpen(true)} />}
      </div>
      {panel && <aside className="hidden w-[320px] shrink-0 border-l bg-surface xl:block"><Panel conv={activeConv} reload={() => { loadConv(); onChange(); }} onClose={() => setPanel(false)} onLeft={onLeft} /></aside>}
      <Sheet open={mobilePanel} onOpenChange={setMobilePanel}><SheetContent className="w-full bg-surface p-0 sm:max-w-sm"><SheetHeader className="sr-only"><SheetTitle>{tr("chat_detail_title", "Detail")}</SheetTitle></SheetHeader><Panel conv={activeConv} reload={() => { loadConv(); onChange(); }} onClose={() => setMobilePanel(false)} onLeft={onLeft} /></SheetContent></Sheet>
      {poll && (
        <Suspense fallback={null}>
          <CreatePollDialog open={poll} onOpenChange={setPoll} conversationId={cid} onCreated={handleSent} />
        </Suspense>
      )}
      {approvalOpen && (
        <Suspense fallback={null}>
          <CreateApprovalDialog open={approvalOpen} onOpenChange={setApprovalOpen} conv={activeConv} onCreated={handleSent} />
        </Suspense>
      )}
      {Boolean(taskFrom) && (
        <Suspense fallback={null}>
          <TaskCreate open={!!taskFrom} onOpenChange={(v) => !v && setTaskFrom(null)} preset={taskFrom ? { title: (taskFrom.text || tr("chat_task_from_msg_default", "Tugas dari pesan")).slice(0, 120), description: `<p>${(taskFrom.text || "").replace(/</g, "&lt;")}</p><p><i>${tr("chat_task_from_conv_prefix", "Dari obrolan:")} ${title}</i></p>`, conversation_id: cid, message_id: taskFrom.id } : null} onCreated={(t) => { setTaskFrom(null); api.post(`/tasks/${t.id}/share`, { conversation_id: cid }).catch(() => {}); loadConv(); }} />
        </Suspense>
      )}
      {featureHubOpen && (
        <Suspense fallback={null}>
          <CircleFeatureHub
            open={featureHubOpen}
            onOpenChange={setFeatureHubOpen}
            onRunCommand={(cmd) => {
              setFeatureHubOpen(false);
              askCircleQuick(cmd);
            }}
            onFillTemplate={(tpl) => {
              setFeatureHubOpen(false);
              window.dispatchEvent(new CustomEvent("circle:composer-prefill", { detail: { conversationId: cid, text: tpl } }));
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
