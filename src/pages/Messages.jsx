import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Plus, Search, MessageCircle, ShieldCheck, Trash2, LogOut, ExternalLink, X } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../context/AppContext";
import { api, errMsg } from "../lib/api";
import { getActiveRoomSlug } from "../lib/roomContext";
import { playSound } from "../lib/sound";
import { Avatar, Empty, fmtTime, GroupIcon } from "../components/common";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "../components/ui/dialog";
import ChatView, { CHAT_CACHE, hydrateConversationsCache, upsertConversationInCache, appendMessageToCache, updateMessageInCache, prefetchConversation } from "./chat/ChatView";
import { removeConversationFromCache, purgeDeletedUserConversationsFromCache, clearConversationMessagesCache, removeGroupFromCache, saveConversationListCache, getCachedConversationList, getLastConvsHydratedAt } from "../lib/workspaceCaches";
import { useChatDraftMap } from "../hooks/useDraft";
import { clearDraft } from "../lib/draftStorage";
import { DivisionDeleteDialog } from "../components/DivisionDeleteDialog";

const ConversationRow = memo(function ConversationRow({ c, active, onSelect, onContextMenu, emptyLabel, draft, draftPrefix }) {
  return (
    <button
      onClick={() => onSelect(c)}
      onPointerDown={() => prefetchConversation(c.id)}
      onMouseEnter={() => prefetchConversation(c.id)}
      onFocus={() => prefetchConversation(c.id)}
      onContextMenu={(e) => onContextMenu(e, c)}
      data-testid={`conversation-item-${c.id}`}
      className={`flex w-full items-center gap-3 rounded-2xl p-2.5 text-left transition-colors cursor-pointer ${active ? "bg-soft-red" : "hover:bg-surface2"}`}
    >
      {c.other ? <Avatar user={c.other} size={42} /> : <GroupIcon c={c} size={42} />}
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1 min-w-0">
            <span className="truncate text-sm font-semibold leading-snug">{c.title}</span>
            {(c.group_type === "department" || String(c.id || "").startsWith("group_official_")) && <ShieldCheck size={13} className="shrink-0 text-blue-500 fill-blue-500/10" />}
          </span>
          <span className="shrink-0 text-[10px] text-sub">{fmtTime(c.last_message_at)}</span>
        </span>
        <span className="flex items-center justify-between gap-2">
          {draft?.previewText ? (
            <span className="truncate text-xs leading-snug" data-testid={`conversation-draft-${c.id}`}>
              <span className="font-semibold text-rose-600 dark:text-rose-400">{draftPrefix}: </span>
              <span className="text-ink/85">{draft.previewText}</span>
            </span>
          ) : (
            <span className="truncate text-xs text-sub leading-snug">{c.last_message_preview || emptyLabel}</span>
          )}
          {c.unread > 0 && <span className="rounded-full bg-brand px-1.5 text-[10px] font-bold text-white" data-testid="conversation-unread">{c.unread}</span>}
        </span>
      </span>
    </button>
  );
});

function NewDM({ open, onOpenChange, convs, onCreated }) {
  const { users, me, t: tr } = useApp();
  const { slug } = useParams();
  const messagesBasePath = slug ? `/w/${slug}/messages` : "/messages";
  const [q, setQ] = useState("");
  const [starting, setStarting] = useState(false);
  const pickedRef = useRef(false);
  const navigate = useNavigate();
  const start = async (uid) => {
    if (starting) return;
    pickedRef.current = true;
    onOpenChange(false);
    // Check if DM with uid already exists in memory for 0ms navigation
    const existing = (convs || []).find((c) => {
      if (!c || c.type !== "dm" || String(c.id).startsWith("conv_circle_")) return false;
      const mems = c.member_ids || c.members || [];
      return mems.includes(uid) && mems.includes(me?.user_id);
    });
    if (existing) {
      navigate(`${messagesBasePath}/${existing.id}`);
      return;
    }
    setStarting(true);
    try {
      const { data } = await api.post("/conversations/dm", { user_id: uid });
      if (data && data.id) {
        upsertConversationInCache(data, me?.user_id);
        onCreated?.(data);
        navigate(`${messagesBasePath}/${data.id}`);
      }
    } catch (e) {
      toast.error(errMsg(e, tr("messages_new_dm_err", "Gagal memulai pesan langsung")));
    } finally {
      setStarting(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(v) => { if (v) pickedRef.current = false; onOpenChange(v); }}>
      <DialogContent
        className="bg-surface rounded-3xl max-w-md"
        onCloseAutoFocus={(e) => {
          if (pickedRef.current) {
            e.preventDefault();
            pickedRef.current = false;
            window.dispatchEvent(new CustomEvent("circle:composer-focus"));
          }
        }}
      >
        <DialogHeader><DialogTitle>{tr("messages_new_dm_title", "Pesan Baru")}</DialogTitle></DialogHeader>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("messages_new_dm_search_ph", "Cari rekan kerja…")} className="h-11 rounded-xl border border-border bg-surface2 px-3 text-sm text-ink placeholder:text-sub outline-none focus:border-brand" data-testid="new-dm-search" />
        <div className="max-h-80 overflow-y-auto px-1.5 py-1 scroll-thin">
          {(users || [])
            .filter(
              (u) =>
                u &&
                u.user_id &&
                u.user_id !== me?.user_id &&
                !u.is_bot &&
                u.role !== "assistant" &&
                u.status !== "deleted" &&
                u.status !== "rejected" &&
                (u.name || "").toLowerCase().includes(q.toLowerCase())
            )
            .map((u) => (
            <button key={u.user_id} disabled={starting} onClick={() => start(u.user_id)} className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-surface2 disabled:opacity-50" data-testid={`new-dm-user-${u.user_id}`}>
              <Avatar user={u} size={34} /><span><span className="block text-sm font-semibold">{u.name}</span><span className="block text-xs text-sub">{u.job_title}</span></span>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function getDefaultConvsForUser(user) {
  const userId = user?.user_id || "user_admin1";
  return [
    {
      id: `conv_circle_${userId}`,
      type: "dm",
      name: "Asli",
      member_ids: ["user_circle_assistant", userId],
      unread: 0,
      last_message_preview: "Halo! Saya Asli, asisten workspace Anda.",
      last_message_at: new Date().toISOString()
    }
  ];
}

export default function Messages() {
  const { cid, slug } = useParams();
  const messagesBasePath = slug ? `/w/${slug}/messages` : "/messages";
  const { me, userMap, subscribe, ws, isAdmin, t } = useApp();
  const [convs, setConvs] = useState(() => {
    const cached = getCachedConversationList(me?.user_id);
    if (Array.isArray(cached) && cached.length > 0) return cached;
    return getDefaultConvsForUser(me);
  });
  const [q, setQ] = useState("");
  const deferredQ = useDeferredValue(q);
  const [tab, setTab] = useState("all");
  const [convVisibleLimit, setConvVisibleLimit] = useState(60);
  const [dm, setDm] = useState(false);
  const [ctxMenu, setCtxMenu] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingChat, setDeletingChat] = useState(false);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const chatDrafts = useChatDraftMap(me?.user_id);

  const load = useCallback(() => {
    if (!me?.user_id) return Promise.resolve();
    return api.get("/conversations").then((r) => {
      const arr = Array.isArray(r.data) ? r.data : (Array.isArray(r.data?.conversations) ? r.data.conversations : null);
      if (Array.isArray(arr)) {
        setConvs(arr);
        hydrateConversationsCache(arr, me.user_id);
      }
    }).catch(() => {});
  }, [me?.user_id]);

  // Load conversations once per logged-in user (NOT on every cid click, and skip duplicate fetch right after bootstrap)
  const lastBootUidRef = useRef(me?.user_id || null);
  useEffect(() => {
    if (!me?.user_id) return;
    const cached = getCachedConversationList(me.user_id);
    if (lastBootUidRef.current !== me.user_id) {
      lastBootUidRef.current = me.user_id;
      if (Array.isArray(cached) && cached.length > 0) {
        setConvs(cached);
      } else {
        setConvs(getDefaultConvsForUser(me));
      }
    }
    const hydratedAt = getLastConvsHydratedAt(me.user_id);
    if (hydratedAt && Date.now() - hydratedAt < 5000 && Array.isArray(cached) && cached.length > 0) {
      return;
    }
    load();
  }, [me?.user_id, me?.department, load]);

  const cidRef = useRef(cid);
  cidRef.current = cid;
  const loadRef = useRef(load);
  loadRef.current = load;
  const convsRef = useRef(convs);
  convsRef.current = convs;

  // Clear unread badge in 0ms when opening a conversation
  const handleRead = useCallback((readCid) => {
    if (!readCid) return;
    setConvs((prev) => {
      const list = Array.isArray(prev) ? prev : [];
      const target = list.find((c) => c && c.id === readCid);
      if (!target || !target.unread) return list;
      const next = list.map((c) => (c && c.id === readCid ? { ...c, unread: 0 } : c));
      saveConversationListCache(next, me?.user_id);
      return next;
    });
  }, [me?.user_id]);

  useEffect(() => {
    if (cid) handleRead(cid);
  }, [cid, handleRead]);

  const handleLeftGroup = useCallback((leftCid) => {
    if (!leftCid) return;
    removeConversationFromCache(leftCid, me?.user_id);
    removeGroupFromCache(leftCid, me?.user_id);
    setConvs((prev) => {
      const next = (Array.isArray(prev) ? prev : []).filter((c) => c && c.id !== leftCid);
      saveConversationListCache(next, me?.user_id);
      return next;
    });
    loadRef.current();
  }, [me?.user_id]);

  useEffect(() => subscribe((e) => {
    const activeCid = cidRef.current;
    if (e.type === "message:new" && e.data) {
      const d = e.data;
      if (Array.isArray(d?.member_ids) && me?.user_id && !d.member_ids.includes(me.user_id)) {
        return;
      }
      if (String(d?.conversation_id || "").startsWith("conv_circle_") && me?.user_id && d.conversation_id !== `conv_circle_${me.user_id}`) {
        return;
      }
      if (!Array.isArray(d?.member_ids) && d?.conversation_type === "group" && me?.user_id) {
        const knownConv = (convsRef.current || []).find((c) => c && c.id === d.conversation_id);
        if (!knownConv || (Array.isArray(knownConv.member_ids) && !knownConv.member_ids.includes(me.user_id))) {
          return;
        }
      }
      appendMessageToCache(d);
      let foundInList = false;
      setConvs((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        const idx = list.findIndex((c) => c && c.id === d.conversation_id);
        if (idx !== -1) {
          foundInList = true;
          const previewVal = d.type === "sticker"
            ? t("messages_sticker_preview", "[Stiker]")
            : d.type === "sticky_note"
            ? `📌 ${d.sticky_note?.title || "Sticky Note"} (${d.sticky_note?.progress ?? 0}%)`
            : (d.text || t("messages_new_msg_preview", "Pesan baru"));
          const updated = {
            ...list[idx],
            last_message_preview: previewVal,
            last_message_at: d.created_at || new Date().toISOString(),
            unread: d.sender_id !== me?.user_id && activeCid !== d.conversation_id ? (list[idx].unread || 0) + 1 : 0
          };
          const next = [updated, ...list.filter((c) => c && c.id !== d.conversation_id)];
          saveConversationListCache(next, me?.user_id);
          return next;
        }
        return list;
      });
      if (!foundInList) {
        loadRef.current();
      }
    } else if (e.type === "message:update") {
      updateMessageInCache(e.data);
    } else if (e.type === "read" && e.data) {
      if (e.data.user_id === me?.user_id) {
        handleRead(e.data.conversation_id);
      }
    } else if ((e.type === "conversation:upsert" || e.type === "group:updated") && e.data) {
      const d = e.data;
      const mems = Array.isArray(d.member_ids) ? d.member_ids : (Array.isArray(d.members) ? d.members : null);
      const isLeft =
        (e.left_user_id && e.left_user_id === me?.user_id) ||
        (d.left_user_id && d.left_user_id === me?.user_id) ||
        (me?.user_id && mems && !mems.includes(me.user_id) && !String(d.id || "").startsWith("conv_circle_")) ||
        d.is_member === false;
      if (isLeft) {
        removeConversationFromCache(d.id, me?.user_id);
        setConvs((prev) => {
          const next = (Array.isArray(prev) ? prev : []).filter((c) => c && c.id !== d.id);
          saveConversationListCache(next, me?.user_id);
          return next;
        });
        return;
      }
      upsertConversationInCache(d, me?.user_id);
      setConvs((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        const idx = list.findIndex((c) => c && c.id === d.id);
        const next = idx !== -1
          ? list.map((c, i) => (i === idx ? { ...c, ...d } : c))
          : [d, ...list];
        saveConversationListCache(next, me?.user_id);
        return next;
      });
    } else if (e.type === "group:deleted" && e.id) {
      removeConversationFromCache(e.id, me?.user_id);
      setConvs((prev) => {
        const next = (Array.isArray(prev) ? prev : []).filter((c) => c && c.id !== e.id);
        saveConversationListCache(next, me?.user_id);
        return next;
      });
    } else if (e.type === "conversation:deleted" && e.id) {
      clearDraft(`chat:${e.id}`, { userId: me?.user_id });
      if (e.is_circle_clear) {
        clearConversationMessagesCache(e.id, me?.user_id);
        setConvs((prev) =>
          (Array.isArray(prev) ? prev : []).map((c) =>
            c && c.id === e.id ? { ...c, messages: [], unread: 0, last_message_preview: "Asisten Workspace & Notifikasi Approval" } : c
          )
        );
      } else {
        removeConversationFromCache(e.id, me?.user_id);
        if (e.conv_type === "group") removeGroupFromCache(e.id, me?.user_id);
        setConvs((prev) => {
          const next = (Array.isArray(prev) ? prev : []).filter((c) => c && c.id !== e.id);
          saveConversationListCache(next, me?.user_id);
          return next;
        });
        if (activeCid === e.id) navigate(messagesBasePath, { replace: true });
      }
    } else if (e.type === "user:removed" && e.user_id) {
      const remUid = String(e.user_id).trim();
      purgeDeletedUserConversationsFromCache(remUid, me?.user_id);
      const removedActive = (convsRef.current || []).some((c) => {
        if (!c || c.id !== activeCid) return false;
        if (c.id === `conv_circle_${remUid}`) return true;
        if (c.type === "dm") {
          const rawMems = Array.isArray(c.member_ids) ? c.member_ids : (Array.isArray(c.members) ? c.members : []);
          return rawMems.includes(remUid);
        }
        return false;
      });
      setConvs((prev) => {
        const next = (Array.isArray(prev) ? prev : []).filter((c) => {
          if (!c || !c.id) return false;
          if (c.id === `conv_circle_${remUid}`) return false;
          if (c.type === "dm") {
            const rawMems = Array.isArray(c.member_ids) ? c.member_ids : (Array.isArray(c.members) ? c.members : []);
            const cleanMems = Array.from(new Set(rawMems.map((x) => String(x || "").trim()).filter((x) => Boolean(x) && x !== "user_circle_assistant")));
            if (cleanMems.includes(remUid) || (cleanMems.length < 2 && !c.is_self_dm)) return false;
          }
          return true;
        });
        saveConversationListCache(next, me?.user_id);
        return next;
      });
      if (removedActive) {
        navigate(messagesBasePath, { replace: true });
      }
      loadRef.current();
    } else if (["conversation:new", "conversations:changed", "access_requests:changed"].includes(e.type)) {
      loadRef.current();
    } else if (e.type === "bootstrap:dashboard" || e.type === "bootstrap:messages") {
      const cached = getCachedConversationList(me?.user_id);
      if (Array.isArray(cached) && cached.length > 0) setConvs(cached);
    }
  }), [subscribe, me?.user_id, handleRead, navigate, messagesBasePath, t]);

  const safeConvs = Array.isArray(convs) ? convs : [];
  const named = useMemo(() => safeConvs
    .filter((c) => {
      if (!c) return false;
      if (c.is_member === false) return false;
      const mems = Array.isArray(c.member_ids) ? c.member_ids : (Array.isArray(c.members) ? c.members : null);
      if (me?.user_id && !String(c.id || "").startsWith("conv_circle_") && mems && !mems.includes(me.user_id)) {
        return false;
      }
      return true;
    })
    .map((c) => {
      const rawMems = Array.isArray(c.member_ids) ? c.member_ids : (Array.isArray(c.members) ? c.members : []);
      const cleanMems = Array.from(new Set(rawMems.map((x) => String(x || "").trim()).filter(Boolean)));
      const isBotDM = c.type === "dm" && (cleanMems.includes("user_circle_assistant") || String(c.id || "").startsWith("conv_circle_"));

      if (c.type === "dm" && !isBotDM) {
        if (cleanMems.length < 2 && !c.is_self_dm) return null;
        const candidateOtherId = cleanMems.find((x) => x !== me?.user_id) || (c.is_self_dm ? me?.user_id : null);
        if (!candidateOtherId) return null;
        const peer = userMap ? userMap[candidateOtherId] : null;
        const usersLoaded = userMap && Object.keys(userMap).length > 1;
        if (peer?.status === "deleted") return null;
        if (candidateOtherId !== me?.user_id && usersLoaded && !peer) return null;
      }

      const otherId = isBotDM
        ? "user_circle_assistant"
        : (cleanMems.find((x) => x !== me?.user_id) || (c.is_self_dm ? me?.user_id : null));
      const botAvatar = ws?.assistant_avatar || "https://api.dicebear.com/7.x/bottts/svg?seed=aslispace&backgroundColor=FF5364";
      const botName = ws?.assistant_name || "Asli";

      const rawOther = otherId && userMap ? userMap[otherId] : null;
      const other = c.type === "dm" ? (
        isBotDM ? {
          ...(rawOther || {}),
          user_id: "user_circle_assistant",
          name: botName,
          job_title: t("messages_assistant_role", "Asisten AI Workspace"),
          avatar: botAvatar,
          picture: botAvatar
        } : rawOther
      ) : null;

      let title = c.name || t("messages_default_group_title", "Grup Chat");
      if (c.type === "dm") title = other?.name || (isBotDM ? botName : (c.name && c.name !== "Direct Message" ? c.name : t("messages_default_dm_title", "Pesan Langsung")));

      const msgs = Array.isArray(c.messages) ? c.messages : [];
      const lastMsg = msgs.length > 0 ? msgs[msgs.length - 1] : null;
      const previewText = c.last_message_preview && c.last_message_preview !== "No messages yet" && c.last_message_preview !== "Belum ada pesan"
        ? c.last_message_preview
        : (lastMsg
            ? (lastMsg.type === "sticker"
                ? t("messages_sticker_preview", "[Stiker]")
                : lastMsg.type === "sticky_note"
                ? `📌 ${lastMsg.sticky_note?.title || "Sticky Note"} (${lastMsg.sticky_note?.progress ?? 0}%)`
                : (lastMsg.text || t("messages_attachment_preview", "Lampiran")))
            : "");
      const hasActivity = Boolean(previewText) || msgs.length > 0 || (c.type === "dm" && Boolean(c.last_message_at));
      const effectiveTime = lastMsg?.created_at || (hasActivity ? c.last_message_at : null);
      const sortTs = effectiveTime ? new Date(effectiveTime).getTime() : 0;

      return {
        ...c,
        other,
        title,
        last_message_preview: previewText,
        last_message_at: effectiveTime,
        _hasActivity: hasActivity,
        _sortTs: Number.isNaN(sortTs) ? 0 : sortTs
      };
    })
    .filter(Boolean)
    .sort((a, b) => {
      if (a._hasActivity !== b._hasActivity) {
        return a._hasActivity ? -1 : 1;
      }
      if (b._sortTs !== a._sortTs) {
        return b._sortTs - a._sortTs;
      }
      return (a.title || "").localeCompare(b.title || "");
    }), [safeConvs, userMap, me, ws?.assistant_name, ws?.assistant_avatar, t]);

  const list = useMemo(() => {
    const qNorm = deferredQ.trim().toLowerCase();
    return named.filter((c) => (tab === "all" || (tab === "dm" ? c.type === "dm" : c.type === "group")) && (!qNorm || (c.title || "").toLowerCase().includes(qNorm)));
  }, [named, tab, deferredQ]);

  useEffect(() => {
    setConvVisibleLimit(60);
  }, [tab, deferredQ]);

  const visibleList = useMemo(
    () => (list.length > convVisibleLimit ? list.slice(0, convVisibleLimit) : list),
    [list, convVisibleLimit]
  );

  const activeConvHint = useMemo(() => (cid ? named.find((c) => c.id === cid) || null : null), [cid, named]);

  // Proactively warm top 3 active conversations with room-scoped cache key so clicking recent chats renders in 0ms without request storm
  useEffect(() => {
    if (!Array.isArray(list) || list.length === 0) return;
    const rid = getActiveRoomSlug();
    const topIds = list
      .filter((c) => c?.id && (c._hasActivity || String(c.id).startsWith("conv_circle_")))
      .slice(0, 3)
      .map((c) => c.id);
    for (const id of topIds) {
      if (!CHAT_CACHE[`msgs_${rid}_${id}`]) {
        prefetchConversation(id);
      }
    }
  }, [list]);

  const handleSelectConv = useCallback((c) => {
    if (!c?.id) return;
    if (c.id === cidRef.current) {
      window.dispatchEvent(new CustomEvent("circle:composer-focus", { detail: { conversationId: c.id } }));
      return;
    }
    playSound("click");
    // Fast RAM-only cache handoff (avoid sync localStorage JSON.parse/stringify on click critical path)
    const rid = getActiveRoomSlug();
    const convKey = `conv_${rid}_${c.id}`;
    CHAT_CACHE[convKey] = { ...(CHAT_CACHE[convKey] || {}), ...c };
    prefetchConversation(c.id);
    navigate(`${messagesBasePath}/${c.id}`);
  }, [navigate, messagesBasePath]);

  useEffect(() => {
    if (!cid && searchParams.get("reviseTask") && named.length > 0) {
      const target = named.find((c) => c.type === "group") || named[0];
      if (target?.id) {
        navigate(`${messagesBasePath}/${target.id}?${searchParams.toString()}`, { replace: true });
      }
    }
  }, [cid, searchParams, named, navigate, messagesBasePath]);

  const canDeleteConversation = useCallback((c) => {
    if (!c) return false;
    if (c.type === "dm") return true;
    if (c.is_default) return false;
    const isOfficialDept = c.group_type === "department" || String(c.id || "").startsWith("group_official_");
    if (isOfficialDept) return isAdmin;
    return Boolean(
      isAdmin ||
      c.can_manage ||
      (c.created_by && c.created_by === me?.user_id) ||
      (Array.isArray(c.admin_ids) && c.admin_ids.includes(me?.user_id))
    );
  }, [isAdmin, me?.user_id]);

  useEffect(() => {
    if (!ctxMenu) return undefined;
    const close = () => setCtxMenu(null);
    const onKey = (ev) => {
      if (ev.key === "Escape" || ev.key === "Esc") {
        ev.preventDefault();
        ev.stopPropagation();
        ev.stopImmediatePropagation?.();
        close();
      }
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [ctxMenu]);

  const openContextMenu = useCallback((e, c) => {
    e.preventDefault();
    e.stopPropagation();
    playSound("pop");
    const menuW = 216;
    const menuH = 160;
    const x = Math.min(Math.max(8, e.clientX), Math.max(8, window.innerWidth - menuW - 8));
    const y = Math.min(Math.max(8, e.clientY), Math.max(8, window.innerHeight - menuH - 8));
    setCtxMenu({ x, y, conv: c });
  }, []);

  const confirmDeleteConversation = async (reassignToDivision = "") => {
    if (!deleteTarget || deletingChat) return;
    const target = deleteTarget;
    const isCircle = String(target.id || "").startsWith("conv_circle_");
    setDeletingChat(true);
    try {
      const { data } = await api.delete(`/conversations/${target.id}`, {
        params: reassignToDivision ? { reassign_to: reassignToDivision } : undefined,
      });
      playSound("trash");
      clearDraft(`chat:${target.id}`, { userId: me?.user_id });
      if (isCircle || data?.is_circle_clear) {
        clearConversationMessagesCache(target.id, me?.user_id);
        setConvs((prev) =>
          (Array.isArray(prev) ? prev : []).map((c) =>
            c && c.id === target.id
              ? { ...c, messages: [], unread: 0, last_message_preview: "Asisten Workspace & Notifikasi Approval" }
              : c
          )
        );
        toast.success(t("messages_clear_chat_success", "Riwayat pesan berhasil dibersihkan"));
      } else {
        removeConversationFromCache(target.id, me?.user_id);
        if (target.type === "group") removeGroupFromCache(target.id, me?.user_id);
        setConvs((prev) => {
          const next = (Array.isArray(prev) ? prev : []).filter((c) => c && c.id !== target.id);
          saveConversationListCache(next, me?.user_id);
          return next;
        });
        toast.success(t("messages_delete_chat_success", "Percakapan berhasil dihapus"));
        if (cid === target.id) {
          navigate(messagesBasePath, { replace: true });
        }
      }
      setDeleteTarget(null);
    } catch (err) {
      toast.error(errMsg(err, "Gagal menghapus percakapan"));
    } finally {
      setDeletingChat(false);
    }
  };

  const handleLeaveFromCtx = async (target) => {
    if (!target) return;
    try {
      await api.post(`/groups/${target.id}/leave`);
      playSound("trash");
      handleLeftGroup(target.id);
      toast.success(t("groups_left_toast", "Keluar dari grup"));
      if (cid === target.id) navigate(messagesBasePath, { replace: true });
    } catch (err) {
      toast.error(errMsg(err, "Gagal keluar dari grup"));
    }
  };

  const isDeleteTargetCircle = Boolean(deleteTarget && String(deleteTarget.id || "").startsWith("conv_circle_"));
  const isDeleteTargetOfficialDiv = Boolean(
    deleteTarget &&
      deleteTarget.type === "group" &&
      (deleteTarget.group_type === "department" || String(deleteTarget.id || "").startsWith("group_official_"))
  );

  const emptyMsgLabel = t("messages_no_messages_yet", "Belum ada pesan");

  return (
    <div className={`flex w-full max-w-full min-w-0 overflow-hidden overscroll-none ${cid ? "h-full max-h-full" : "h-full max-h-full pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0"} md:h-[100dvh] md:max-h-[100dvh]`} data-testid="messages-page">
      <aside className={`${cid ? "hidden lg:flex" : "flex"} h-full max-h-full w-full max-w-full min-w-0 lg:w-[320px] shrink-0 flex-col overflow-hidden border-r bg-surface`}>
        <div className="shrink-0 p-3 sm:p-4 pb-2">
          <div className="flex items-center justify-between"><h1 className="text-xl sm:text-2xl font-bold tracking-tight">{t("messages_title", "Pesan")}</h1>
            <button onClick={() => { playSound("pop"); setDm(true); }} className="btn-accent flex h-10 w-10 items-center justify-center" aria-label={t("messages_new_dm_btn_aria", "Pesan baru")} data-testid="new-message-btn"><Plus size={18} /></button></div>
          <div className="mt-2.5 sm:mt-3 flex items-center gap-2 rounded-xl border border-border bg-surface2 px-3 transition-colors focus-within:border-brand">
            <Search size={15} className="shrink-0 text-sub" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape" && q) { e.preventDefault(); setQ(""); } }}
              placeholder={t("messages_search_placeholder", "Cari obrolan…")}
              className="h-10 flex-1 min-w-0 bg-transparent text-sm text-ink placeholder:text-sub outline-none"
              data-testid="conversation-filter-input"
            />
            {Boolean(q) && (
              <button
                type="button"
                onClick={() => setQ("")}
                aria-label={t("common_clear_search", "Hapus pencarian")}
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-sub transition-colors hover:bg-surface hover:text-ink cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>
          <div className="mt-2.5 sm:mt-3 flex gap-1 rounded-xl bg-surface2 p-1 text-xs font-semibold">
            {[["all", t("messages_tab_all", "Semua")], ["dm", t("messages_tab_dm", "Langsung")], ["group", t("messages_tab_groups", "Grup")]].map(([k, l]) => <button key={k} onClick={() => { if (tab !== k) playSound("tab"); setTab(k); }} className={`flex-1 rounded-lg py-1.5 transition-colors cursor-pointer ${tab === k ? "bg-surface text-ink shadow-sm font-bold" : "text-sub hover:text-ink"}`} data-testid={`conv-tab-${k}`}>{l}</button>)}
          </div>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain px-2.5 py-1 pb-2 scroll-thin">
          {visibleList.map((c) => (
            <ConversationRow
              key={c.id}
              c={c}
              active={cid === c.id}
              onSelect={handleSelectConv}
              onContextMenu={openContextMenu}
              emptyLabel={emptyMsgLabel}
              draft={chatDrafts.get(c.id)}
              draftPrefix={t("messages_draft_prefix", "Draf")}
            />
          ))}
          {list.length > visibleList.length && (
            <div className="py-2 text-center">
              <button
                type="button"
                onClick={() => setConvVisibleLimit((n) => n + 60)}
                className="rounded-full border border-border bg-surface2/70 px-3.5 py-1.5 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
                data-testid="messages-load-more-convs"
              >
                Tampilkan +{Math.min(60, list.length - visibleList.length)} obrolan lainnya ({list.length - visibleList.length} tersisa)
              </button>
            </div>
          )}
          {!list.length && <Empty icon={MessageCircle} title={t("messages_empty_list_title", "Belum ada obrolan")} text={t("messages_empty_list_desc", "Mulai pesan langsung atau gabung ke grup.")} />}
        </div>
      </aside>
      <section className={`${cid ? "flex" : "hidden lg:flex"} h-full max-h-full min-w-0 flex-1 overflow-hidden`}>
        {cid ? <ChatView cid={cid} initialConv={activeConvHint} onChange={load} onRead={handleRead} onLeft={handleLeftGroup} /> : <div className="flex flex-1 items-center justify-center px-6"><Empty icon={MessageCircle} title={t("messages_empty_title", "Pilih obrolan")} text={t("messages_empty_desc", "Pesan Anda bersifat privat untuk anggota dalam obrolan terkait.")} textClassName="max-w-none sm:whitespace-nowrap" /></div>}
      </section>
      <NewDM open={dm} onOpenChange={setDm} convs={convs} onCreated={(newConv) => setConvs((prev) => [newConv, ...(prev || []).filter((c) => c.id !== newConv.id)])} />

      {/* Right-Click Conversation Context Menu */}
      {ctxMenu && (
        <div
          style={{ top: ctxMenu.y, left: ctxMenu.x }}
          onMouseDown={(e) => e.stopPropagation()}
          className="fixed z-50 w-52 rounded-2xl border border-slate-200 dark:border-slate-800 bg-surface p-1.5 shadow-xl animate-in fade-in zoom-in-95 duration-100"
          data-testid="conversation-context-menu"
        >
          <button
            type="button"
            onClick={() => {
              const target = ctxMenu.conv;
              setCtxMenu(null);
              playSound("click");
              navigate(`${messagesBasePath}/${target.id}`);
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
            data-testid="ctx-open-chat"
          >
            <ExternalLink size={14} className="text-sub" />
            <span>{t("messages_ctx_open", "Buka Obrolan")}</span>
          </button>

          {ctxMenu.conv?.type === "group" && !ctxMenu.conv?.is_default && (
            <button
              type="button"
              onClick={() => {
                const target = ctxMenu.conv;
                setCtxMenu(null);
                handleLeaveFromCtx(target);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
              data-testid="ctx-leave-group"
            >
              <LogOut size={14} className="text-sub" />
              <span>{t("messages_ctx_leave_group", "Keluar dari Grup")}</span>
            </button>
          )}

          {canDeleteConversation(ctxMenu.conv) && (
            <button
              type="button"
              onClick={() => {
                const target = ctxMenu.conv;
                setCtxMenu(null);
                playSound("click");
                setDeleteTarget(target);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
              data-testid="ctx-delete-chat"
            >
              <Trash2 size={14} />
              <span>
                {String(ctxMenu.conv?.id || "").startsWith("conv_circle_")
                  ? t("messages_ctx_clear_chat", "Bersihkan Riwayat Chat")
                  : t("messages_ctx_delete_chat", "Hapus Semua Chat")}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Delete Official Division Group Confirmation Dialog */}
      {isDeleteTargetOfficialDiv ? (
        <DivisionDeleteDialog
          open={Boolean(deleteTarget)}
          onOpenChange={(open) => !open && !deletingChat && setDeleteTarget(null)}
          divisions={deleteTarget?.title || deleteTarget?.name ? [deleteTarget.title || deleteTarget.name] : []}
          groupId={deleteTarget?.id || null}
          allDivisions={Array.isArray(ws?.divisions) ? ws.divisions : []}
          title={`${t("div_del_group_title", "Hapus Grup Divisi Resmi")} “${deleteTarget?.title || deleteTarget?.name || ""}”?`}
          description={t(
            "div_del_group_desc",
            "Menghapus grup resmi divisi ini juga menghapus divisi beserta seluruh data operasionalnya secara permanen."
          )}
          onConfirm={(reassignTo) => confirmDeleteConversation(reassignTo)}
        />
      ) : (
        <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && !deletingChat && setDeleteTarget(null)}>
          <DialogContent className="bg-surface rounded-3xl max-w-sm">
            <DialogHeader>
              <DialogTitle>
                {isDeleteTargetCircle
                  ? t("messages_clear_chat_title", "Bersihkan Riwayat Chat?")
                  : `${t("messages_delete_chat_title", "Hapus Semua Chat Ini?")}${deleteTarget?.title ? ` (${deleteTarget.title})` : ""}`}
              </DialogTitle>
              <DialogDescription>
                {isDeleteTargetCircle
                  ? t("messages_clear_chat_desc", "Seluruh riwayat pesan dengan Asli akan dihapus, namun obrolan tetap tersedia.")
                  : t("messages_delete_chat_desc", "Seluruh isi pesan dan percakapan ini akan dihapus secara permanen.")}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2 sm:gap-2">
              <button
                type="button"
                disabled={deletingChat}
                onClick={() => setDeleteTarget(null)}
                className="btn-ghost h-9 border px-4 text-xs font-semibold cursor-pointer"
              >
                {t("common_cancel", "Batal")}
              </button>
              <button
                type="button"
                disabled={deletingChat}
                onClick={() => confirmDeleteConversation("")}
                className="h-9 rounded-full bg-[#FF5364] px-4 text-xs font-semibold text-white hover:bg-[#e64454] disabled:opacity-50 cursor-pointer"
                data-testid="confirm-delete-chat-btn"
              >
                {deletingChat
                  ? t("messages_deleting_chat", "Menghapus…")
                  : isDeleteTargetCircle
                  ? t("messages_clear_chat_confirm", "Ya, Bersihkan Chat")
                  : t("messages_delete_chat_confirm", "Ya, Hapus Semua Chat")}
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

