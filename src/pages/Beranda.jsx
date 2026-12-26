import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  Newspaper,
  MessageCircle,
  SmilePlus,
  ImagePlus,
  X,
  Trash2,
  ArrowLeft,
  BarChart3,
  TrendingUp,
  Hash,
  Pencil,
  Check,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Loader2,
  Plus,
  Pin,
  Sparkles,
  Search,
  Users
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../context/AppContext";
import { api, errMsg, fileUrl, uploadFile } from "../lib/api";
import { roomStorageKey } from "../lib/roomContext";
import { useSmoothExpandWidth } from "../lib/useSmoothExpandWidth";
import { Avatar, PageHeader, ExpandWidthButton, rel, ImageLightbox, VerifiedBadge, buildMentionMatcher } from "../components/common";
import { playSound } from "../lib/sound";
import { triggerReactionEffect } from "../lib/reactionBurst";
import SharedReactionBadges from "../components/ReactionBadges";
import PollCard from "./chat/PollCard";
import CreatePollDialog from "./chat/CreatePollDialog";
import SmartLinkChip from "../components/SmartLinkChip";
import { DraftSmartChipsBar, SmartLinkTabPrompt, SmartTextarea, useSmartLinkPrompt } from "../components/SmartLinkPrompt";
import { SMART_LINK_OR_URL_RX_SRC, parseSmartLinkToken } from "../lib/smartLinks";
import {
  getPostsCache,
  setPostsCache,
  getTrendingCache,
  setTrendingCache,
  hydratePostsCache,
  seedPollCache,
} from "../lib/workspaceCaches";
import { isImageLoaded, markImageLoaded, prewarmImages } from "../lib/imagePreloader";
import { useDraftPersistence } from "../hooks/useDraft";
import SidebarAdPlacement from "../components/SidebarAdPlacement";
import { requestImageCrop } from "../components/GlobalImageCropper";

const POST_IMAGE_RATIO_CACHE = new Map();

export { hydratePostsCache };

const EMOJIS = ["👍", "❤️", "😂", "🎉", "😮", "🙏"];

export const DEFAULT_WORKSPACE_TOPICS = [];

const DEFAULT_PINNED_TOPICS = [];

function loadPinnedTopics(uid) {
  try {
    const key = roomStorageKey(`circle_user_pinned_topics_${uid || "default"}`);
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return DEFAULT_PINNED_TOPICS;
}

function savePinnedTopics(uid, list) {
  try {
    const key = roomStorageKey(`circle_user_pinned_topics_${uid || "default"}`);
    localStorage.setItem(key, JSON.stringify(list));
    window.dispatchEvent(new CustomEvent("circle:pinned-topics-changed", { detail: list }));
  } catch {}
}

export function postMatchesTopic(p, rawFilter) {
  if (!rawFilter) return true;
  if (!p) return false;
  const qRaw = String(rawFilter).replace(/^#+/, "").trim().toLowerCase();
  if (!qRaw) return true;
  const qCompact = qRaw.replace(/\s+/g, "");
  const postTopic = String(p.topic || "").replace(/^#+/, "").trim().toLowerCase();
  if (postTopic && (postTopic === qRaw || postTopic.replace(/\s+/g, "") === qCompact)) {
    return true;
  }
  const txt = String(p.text || "").toLowerCase();
  return txt.includes(`#${qRaw}`) || (qCompact.length > 0 && txt.includes(`#${qCompact}`));
}

const RichText = memo(function RichText({ text, mentionIds }) {
  const { userMap } = useApp();
  const mentionKey = Array.isArray(mentionIds) ? mentionIds.join(",") : "";
  const { rx, resolve } = useMemo(() => {
    const ids = mentionKey ? mentionKey.split(",") : undefined;
    const { pattern: mentionPattern, resolve: resolveFn } = buildMentionMatcher(userMap, ids);
    const allMentionPattern = "(?<![\\p{L}\\p{N}._])@semua(?![\\p{L}\\p{N}_])";
    const combinedMention = mentionPattern ? `${allMentionPattern}|${mentionPattern}` : allMentionPattern;
    const tag = "(?<![\\p{L}\\p{N}_#])#[\\p{L}\\p{N}_]{1,40}";
    return {
      rx: new RegExp(`(${combinedMention}|${tag}|${SMART_LINK_OR_URL_RX_SRC})`, "giu"),
      resolve: resolveFn,
    };
  }, [userMap, mentionKey]);
  return String(text || "").split(rx).map((part, i) => {
    if (!part) return null;
    if (part.startsWith("#")) return <Link key={i} to={`/beranda?tag=${encodeURIComponent(part.slice(1).toLowerCase())}`} onClick={(e) => e.stopPropagation()} className="font-semibold text-sky-600 hover:underline dark:text-sky-400" data-testid={`hashtag-${part.slice(1).toLowerCase()}`}>{part}</Link>;
    const smartLink = part.startsWith("[") ? parseSmartLinkToken(part) : null;
    if (smartLink) {
      return (
        <SmartLinkChip
          key={i}
          href={smartLink.href}
          label={smartLink.label}
          provider={smartLink.provider}
          className="mx-0.5"
        />
      );
    }
    if (/^(?:https?:\/\/|www\.)/i.test(part)) {
      const mUrl = part.match(/^(.*?)([.,;:!?)\]]*)$/);
      const rawUrl = mUrl?.[1] || part;
      const trailing = mUrl?.[2] || "";
      const href = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
      return (
        <span key={i}>
          <a href={href} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="font-medium text-[#FF5364] underline hover:opacity-80 break-all">
            {rawUrl}
          </a>
          {trailing}
        </span>
      );
    }
    if (part.startsWith("@")) {
      if (part.toLowerCase() === "@semua") {
        return (
          <span
            key={i}
            className="rounded bg-brand/12 px-1 py-0.5 font-bold text-brand"
            data-testid="mention-all"
          >
            {part}
          </span>
        );
      }
      const mentionedUser = resolve(part);
      if (mentionedUser?.user_id) {
        return (
          <Link
            key={i}
            to={`/people/${mentionedUser.user_id}`}
            onClick={(e) => e.stopPropagation()}
            className="font-semibold text-brand hover:underline cursor-pointer"
            title={`Lihat profil ${mentionedUser.name}`}
            data-testid={`mention-link-${mentionedUser.user_id}`}
          >
            {part}
          </Link>
        );
      }
      return <span key={i} className="font-semibold text-brand">{part}</span>;
    }
    return part;
  });
});

function TopicPickerPopover({ value, onSelect, onClose, trendingItems = [] }) {
  const { t } = useApp();
  const [query, setQuery] = useState("");
  const inputRef = useRef(null);
  const popRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (popRef.current && !popRef.current.contains(e.target)) {
        onClose?.();
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [onClose]);

  const cleanedQuery = query.replace(/^#+/, "").trim().slice(0, 50);

  const mergedTopics = useMemo(() => {
    const map = new Map();
    (trendingItems || []).forEach((item) => {
      const label = String(item.label || item.tag || "").replace(/^#+/, "").trim();
      if (!label) return;
      const key = label.toLowerCase();
      map.set(key, {
        label,
        count: item.count || 0,
        is_topic: Boolean(item.is_topic),
        desc: item.is_topic ? t("beranda_topic_active_desc", "Topik aktif di Beranda") : t("beranda_hashtag_active_desc", "Tagar aktif di Beranda")
      });
    });
    DEFAULT_WORKSPACE_TOPICS.forEach((wt) => {
      const key = wt.label.toLowerCase();
      if (map.has(key)) {
        const existing = map.get(key);
        map.set(key, { ...existing, label: wt.label, desc: wt.desc, is_topic: true });
      } else {
        map.set(key, { label: wt.label, count: 0, is_topic: true, desc: wt.desc });
      }
    });
    return Array.from(map.values());
  }, [trendingItems]);

  const filteredTopics = useMemo(() => {
    if (!cleanedQuery) return mergedTopics;
    const q = cleanedQuery.toLowerCase();
    return mergedTopics.filter(
      (item) => item.label.toLowerCase().includes(q) || (item.desc || "").toLowerCase().includes(q)
    );
  }, [mergedTopics, cleanedQuery]);

  const exactMatchExists = useMemo(() => {
    if (!cleanedQuery) return true;
    return mergedTopics.some((item) => item.label.toLowerCase() === cleanedQuery.toLowerCase());
  }, [mergedTopics, cleanedQuery]);

  return (
    <div
      ref={popRef}
      className="absolute left-0 top-full mt-1.5 z-30 w-72 sm:w-80 rounded-2xl border bg-surface p-2.5 shadow-xl animate-in fade-in zoom-in-95 duration-150"
      data-testid="topic-picker-popover"
    >
      <div className="relative flex items-center">
        <Search size={14} className="absolute left-3 text-sub pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          maxLength={50}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && cleanedQuery) {
              e.preventDefault();
              onSelect(cleanedQuery);
              onClose?.();
            } else if (e.key === "Escape") {
              onClose?.();
            }
          }}
          placeholder={t("beranda_topic_placeholder", "Cari atau tulis topik baru…")}
          className="h-9 w-full rounded-xl border bg-surface2/80 pl-8 pr-7 text-xs text-ink outline-none focus:border-brand"
          data-testid="topic-picker-input"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="absolute right-2.5 text-sub hover:text-ink"
            aria-label="Bersihkan"
          >
            <X size={13} />
          </button>
        )}
      </div>

      <div className="mt-2 max-h-60 overflow-y-auto space-y-1 pr-0.5">
        {value && (
          <button
            type="button"
            onClick={() => {
              onSelect("");
              onClose?.();
            }}
            className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
            data-testid="topic-picker-clear"
          >
            <span>{t("beranda_topic_clear", "Hapus topik")} "{value}"</span>
            <X size={13} />
          </button>
        )}

        {cleanedQuery && !exactMatchExists && (
          <button
            type="button"
            onClick={() => {
              onSelect(cleanedQuery);
              onClose?.();
            }}
            className="flex w-full items-center gap-2.5 rounded-xl bg-brand/10 hover:bg-brand/15 px-2.5 py-2 text-left transition-colors"
            data-testid="topic-picker-create-custom"
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand text-white">
              <Plus size={14} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-brand">
                {t("beranda_topic_create_prefix", "Buat topik baru")} "{cleanedQuery}"
              </p>
              <p className="text-[11px] text-sub">{t("beranda_topic_create_hint", "Tekan Enter atau klik untuk menyematkan topik ini")}</p>
            </div>
          </button>
        )}

        {filteredTopics.length > 0 ? (
          <>
            <div className="px-2 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-sub/80 flex items-center gap-1">
              <Sparkles size={11} className="text-brand" />
              <span>{t("beranda_topic_recommended", "Topik yang Dibuat Pengguna")}</span>
            </div>

            {filteredTopics.map((item) => {
              const isSelected = value && value.toLowerCase() === item.label.toLowerCase();
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    onSelect(item.label);
                    onClose?.();
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                    isSelected ? "bg-brand/10 text-brand" : "hover:bg-surface2 text-ink"
                  }`}
                  data-testid={`topic-option-${item.label}`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-semibold">{item.label}</span>
                      {item.count > 0 && (
                        <span className="shrink-0 rounded-full bg-surface2 px-1.5 py-0.2 text-[10px] font-medium text-sub">
                          {item.count} {t("beranda_topic_threads_unit", "utas")}
                        </span>
                      )}
                    </div>
                    {item.desc && <p className="truncate text-[11px] text-sub">{item.desc}</p>}
                  </div>
                  {isSelected && <Check size={14} className="text-brand shrink-0" />}
                </button>
              );
            })}
          </>
        ) : (
          !cleanedQuery && (
            <div className="px-3 py-4 text-center" data-testid="topic-picker-empty">
              <p className="text-xs font-semibold text-ink">{t("beranda_topic_empty_picker_title", "Belum ada pilihan topik")}</p>
              <p className="mt-0.5 text-[11px] text-sub leading-relaxed">
                {t("beranda_topic_empty_picker_desc", "Ketik nama topik di kolom atas lalu tekan Enter untuk membuat topik baru.")}
              </p>
            </div>
          )
        )}
      </div>
    </div>
  );
}

function Composer({ parentId, onPosted, placeholder, compact = false, defaultTopic = "" }) {
  const { me, users, userMap, t } = useApp();
  const [text, setText] = useState("");
  const [topic, setTopic] = useState(defaultTopic ? String(defaultTopic).replace(/^#+/, "").trim() : "");
  const [topicPickerOpen, setTopicPickerOpen] = useState(false);
  const [files, setFiles] = useState([]);
  const [mentions, setMentions] = useState([]);
  const [mq, setMq] = useState(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [pollOpen, setPollOpen] = useState(false);
  const fileRef = useRef(null);
  const smartLinkPrompt = useSmartLinkPrompt(text, setText);
  const composerScopeKey = parentId
    ? `beranda:reply:${parentId}`
    : defaultTopic
    ? `beranda:topic:${String(defaultTopic).replace(/^#+/, "").trim().toLowerCase()}`
    : "beranda:post";

  const composerMeta = useMemo(() => {
    const cleanFiles = files
      .filter((f) => f && f.id)
      .map((f) => ({ id: f.id, name: f.name || "gambar.png" }));
    const cleanTopic = !parentId ? String(topic || "").replace(/^#+/, "").trim() : "";
    const defaultClean = !parentId ? String(defaultTopic || "").replace(/^#+/, "").trim() : "";
    const hasCustomTopic = Boolean(cleanTopic && cleanTopic !== defaultClean);
    if (!hasCustomTopic && mentions.length === 0 && cleanFiles.length === 0) return null;
    return {
      ...(hasCustomTopic ? { topic: cleanTopic } : {}),
      ...(mentions.length > 0 ? { mentions } : {}),
      ...(cleanFiles.length > 0 ? { files: cleanFiles } : {}),
    };
  }, [parentId, topic, defaultTopic, mentions, files]);

  const handleRestoreComposer = useCallback(
    (saved) => {
      if (!saved) {
        setText("");
        setFiles([]);
        setMentions([]);
        setMq(null);
        setTopic(defaultTopic ? String(defaultTopic).replace(/^#+/, "").trim() : "");
        return;
      }
      setText(typeof saved.value === "string" ? saved.value : "");
      setFiles(Array.isArray(saved.meta?.files) ? saved.meta.files.filter((f) => f && f.id) : []);
      setMentions(Array.isArray(saved.meta?.mentions) ? saved.meta.mentions : []);
      setMq(null);
      if (!parentId && typeof saved.meta?.topic === "string") {
        setTopic(saved.meta.topic);
      } else if (!parentId) {
        setTopic(defaultTopic ? String(defaultTopic).replace(/^#+/, "").trim() : "");
      }
    },
    [defaultTopic, parentId]
  );

  const { clearDraft: clearComposerDraft } = useDraftPersistence({
    scopeKey: composerScopeKey,
    userId: me?.user_id,
    value: text,
    meta: composerMeta,
    enabled: Boolean(me?.user_id),
    isDirty: (v) => Boolean(String(v || "").trim() || files.length > 0),
    onRestore: handleRestoreComposer,
  });

  const activeMentionUsers = (users || []).filter(
    (u) => u && u.user_id !== me?.user_id && !u.is_bot && u.role !== "assistant" && u.status !== "suspended" && u.status !== "pending"
  );
  const matchingUsers = mq === null
    ? []
    : activeMentionUsers.filter((u) => (u.name || "").toLowerCase().includes(mq)).slice(0, 6);
  const sugg = mq !== null && "semua".includes(mq)
    ? [{ user_id: "__all__", name: "semua", isAll: true, count: activeMentionUsers.length }, ...matchingUsers].slice(0, 6)
    : matchingUsers;
  const onChange = (e) => {
    setText(e.target.value);
    const m = e.target.value.slice(0, e.target.selectionStart).match(/@([\w]*)$/);
    setMq(m ? m[1].toLowerCase() : null);
    setMentionIndex(0);
  };
  const pick = (u) => {
    if (!u) return;
    const pos = ta.current ? ta.current.selectionStart : text.length;
    const tagText = u.isAll ? "@semua " : `@${u.name} `;
    const before = text.slice(0, pos).replace(/@[\w]*$/, tagText);
    const nextText = before + text.slice(pos);
    const nextCursor = before.length;
    setText(nextText);
    setMentions((prev) => Array.from(new Set([...prev, u.isAll ? "semua" : u.user_id])));
    setMq(null);
    setMentionIndex(0);
    requestAnimationFrame(() => {
      if (ta.current) {
        ta.current.focus();
        try { ta.current.setSelectionRange(nextCursor, nextCursor); } catch {}
      }
    });
  };
  const addFiles = async (list) => {
    for (const f of Array.from(list).slice(0, 6 - files.length)) {
      if (!f.type.startsWith("image/")) {
        toast.error(`${f.name} bukan gambar`);
        continue;
      }
      try {
        const up = await uploadFile(f);
        setFiles((x) => [...x, up]);
      } catch (er) {
        toast.error(errMsg(er));
      }
    }
  };

  // Detect first inline hashtag in text if user hasn't picked a header topic yet
  const detectedInlineHashtag = useMemo(() => {
    if (parentId || topic) return null;
    const match = text.match(/#([\p{L}\p{N}_]{2,35})/u);
    return match ? match[1] : null;
  }, [text, topic, parentId]);

  const submit = async (poll) => {
    if (busy || (!poll && !text.trim() && !files.length)) return;
    setBusy(true);
    const currentText = text;
    const currentTopic = !parentId && topic ? topic.replace(/^#+/, "").trim().slice(0, 50) : null;
    const currentFiles = [...files];
    const currentMentions = [...mentions];
    const tempId = `pst_opt_${Date.now()}`;
    let optimisticPoll = null;
    if (poll && poll.question) {
      const opts = (poll.options || [])
        .filter((x) => String(x || "").trim())
        .map((opt, idx) => (typeof opt === "string" ? { id: `opt_${idx + 1}`, text: opt } : opt));
      optimisticPoll = {
        id: `poll_opt_${Date.now()}`,
        question: poll.question,
        multiple: !!poll.multiple,
        anonymous: !!poll.anonymous,
        allow_change: poll.allow_change !== false,
        expires_at: poll.expires_at || null,
        status: "open",
        options: opts,
        counts: Object.fromEntries(opts.map((o) => [o.id, 0])),
        voters: Object.fromEntries(opts.map((o) => [o.id, []])),
        my_vote: [],
        total_votes: 0
      };
      seedPollCache(optimisticPoll);
    }
    const hasAllToken = /(?<![\p{L}\p{N}._])@semua(?![\p{L}\p{N}_])/iu.test(currentText);
    const resolvedMentionIds = Array.from(
      new Set([
        ...currentMentions.filter((m) => m !== "__all__" && m !== "semua" && currentText.includes(`@${userMap[m]?.name}`)),
        ...(hasAllToken ? ["semua"] : [])
      ])
    );

    const optimisticPost = {
      id: tempId,
      _clientKey: tempId,
      _justPosted: true,
      author_id: me?.user_id || "user_admin1",
      topic: currentTopic,
      text: currentText,
      poll_id: optimisticPoll?.id || poll?.id || null,
      poll: optimisticPoll || null,
      parent_id: parentId || null,
      attachments: currentFiles.map((f) => ({ id: f.id, name: f.name })),
      mention_ids: resolvedMentionIds,
      likes: [],
      like_count: 0,
      liked: false,
      reactions: {},
      reply_count: 0,
      replies_preview: [],
      created_at: new Date().toISOString()
    };

    // Play sound & optimistically update UI immediately on post click
    playSound(parentId ? "message" : "post");
    clearComposerDraft();
    setText("");
    if (!defaultTopic) setTopic("");
    setFiles([]);
    setMentions([]);
    onPosted?.(optimisticPost);

    try {
      const { data } = await api.post("/posts", {
        text: currentText,
        topic: currentTopic,
        poll: poll || undefined,
        parent_id: parentId || null,
        attachments: currentFiles.map((f) => ({ id: f.id })),
        mention_ids: resolvedMentionIds
      });
      if (data) {
        if (data.poll) seedPollCache(data.poll);
        onPosted?.(data, tempId);
      }
    } catch (er) {
      toast.error(errMsg(er));
    } finally {
      setBusy(false);
    }
  };
  const send = () => submit().catch((er) => toast.error(errMsg(er)));
  const ta = useRef(null);
  const activePlaceholder = placeholder || (parentId ? t("beranda_reply_btn") : t("beranda_composer_placeholder"));
  const handleComposerPaste = async (e) => {
    const dt = e.clipboardData;
    const directFiles = Array.from(dt?.files || []).filter((f) => f?.type?.startsWith("image/"));
    const itemFiles =
      directFiles.length > 0
        ? directFiles
        : Array.from(dt?.items || [])
            .filter((it) => it.kind === "file" && it.type?.startsWith("image/"))
            .map((it) => it.getAsFile())
            .filter(Boolean);
    if (itemFiles.length > 0) {
      e.preventDefault();
      const cropped = await requestImageCrop(itemFiles);
      if (cropped && cropped.length > 0) {
        addFiles(cropped);
      }
      return;
    }
    smartLinkPrompt.handlePasteText(e);
  };

  const handleComposerDrop = async (e) => {
    const dropped = Array.from(e.dataTransfer?.files || []).filter((f) => f?.type?.startsWith("image/"));
    if (dropped.length === 0) return;
    e.preventDefault();
    e.stopPropagation();
    const cropped = await requestImageCrop(dropped);
    if (cropped && cropped.length > 0) {
      addFiles(cropped);
    }
  };

  return (
    <div
      className={compact ? "relative rounded-2xl border bg-surface p-3 shadow-xs" : "card relative p-4"}
      data-testid={parentId ? "reply-composer" : "post-composer"}
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes?.("Files")) e.preventDefault();
      }}
      onDrop={handleComposerDrop}
    >
      <div className="flex gap-2.5 sm:gap-3">
        <Avatar user={me} size={compact ? 32 : 38} showStatus={false} />
        <div className="min-w-0 flex-1">
          {/* Threads-style Author › Topic Header */}
          {!parentId && (
            <div className="relative mb-1.5 flex flex-wrap items-center gap-1.5 text-sm">
              <span className="font-bold text-ink leading-snug">{me?.name || t("beranda_you_label", "Anda")}</span>
              <ChevronRight size={14} className="text-sub/70 shrink-0" />
              {topic ? (
                <div className="inline-flex items-center gap-1 rounded-full bg-brand/10 dark:bg-brand/20 pl-2.5 pr-1.5 py-0.5 text-xs font-semibold text-brand">
                  <button
                    type="button"
                    onClick={() => setTopicPickerOpen((v) => !v)}
                    className="hover:underline cursor-pointer"
                    data-testid="composer-active-topic-btn"
                  >
                    {topic}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTopic("")}
                    className="rounded-full p-0.5 hover:bg-brand/20 text-brand cursor-pointer"
                    title={t("beranda_topic_clear", "Hapus topik")}
                    data-testid="composer-clear-topic-btn"
                  >
                    <X size={11} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setTopicPickerOpen((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium text-sub hover:bg-surface2 hover:text-brand transition-colors cursor-pointer"
                  data-testid="composer-add-topic-trigger"
                >
                  <span>{t("beranda_add_topic", "Tambahkan topik")}</span>
                </button>
              )}

              {topicPickerOpen && (
                <TopicPickerPopover
                  value={topic}
                  onSelect={(nextTopic) => setTopic(nextTopic)}
                  onClose={() => setTopicPickerOpen(false)}
                  trendingItems={getTrendingCache()}
                />
              )}
            </div>
          )}

          <textarea
            ref={ta}
            value={text}
            onChange={onChange}
            onPaste={handleComposerPaste}
            onKeyDown={(e) => {
              if (sugg.length > 0) {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setMentionIndex((i) => (i + 1) % sugg.length);
                  return;
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setMentionIndex((i) => (i - 1 + sugg.length) % sugg.length);
                  return;
                }
                if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.nativeEvent.isComposing)) {
                  e.preventDefault();
                  pick(sugg[mentionIndex % sugg.length] || sugg[0]);
                  return;
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  setMq(null);
                  return;
                }
              }
              if (smartLinkPrompt.handleSmartKeyDown(e, { dropdownOpen: sugg.length > 0 })) {
                return;
              }
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
            }}
            rows={parentId ? 2 : 3}
            placeholder={activePlaceholder}
            className={`w-full resize-none bg-transparent outline-none placeholder:text-sub ${compact ? "text-[14px]" : "text-[15px]"}`}
            data-testid="post-text-input"
          />

          <SmartLinkTabPrompt
            pending={smartLinkPrompt.pending}
            onConvert={(lbl) => smartLinkPrompt.convertPending(lbl)}
            onDismiss={smartLinkPrompt.dismissPending}
            onRenamePending={smartLinkPrompt.renamePending}
            className="mt-1.5"
          />
          <DraftSmartChipsBar text={text} onChangeText={setText} className="mt-1.5" />

          {detectedInlineHashtag && !topic && (
            <div className="mt-1 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTopic(detectedInlineHashtag)}
                className="inline-flex items-center gap-1 rounded-full border border-brand/30 bg-brand/5 px-2.5 py-0.5 text-[11px] font-semibold text-brand hover:bg-brand/10 transition-colors cursor-pointer"
                data-testid="composer-promote-hashtag-topic"
              >
                <Hash size={11} />
                <span>{t("beranda_promote_hashtag_prefix", "Sematkan")} "{detectedInlineHashtag}" {t("beranda_promote_hashtag_suffix", "sebagai Topik Utas")}</span>
              </button>
            </div>
          )}

          {sugg.length > 0 && (
            <div className="absolute left-14 z-20 w-64 rounded-xl border bg-surface p-1 shadow-lg" data-testid="post-mention-suggestions">
              {sugg.map((u, idx) => {
                const isSelected = idx === (mentionIndex % sugg.length);
                return (
                  <button
                    key={u.user_id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pick(u);
                    }}
                    onMouseEnter={() => setMentionIndex(idx)}
                    className={`flex w-full items-center gap-2 rounded-lg p-1.5 text-sm transition-colors cursor-pointer ${
                      isSelected ? "bg-brand/10 text-brand font-semibold" : "hover:bg-surface2 text-ink"
                    }`}
                    data-testid={`post-mention-${u.user_id}`}
                  >
                    {u.isAll ? (
                      <>
                        <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-brand/15 text-brand">
                          <Users size={12} />
                        </span>
                        <span className="font-semibold text-brand">@semua</span>
                        <span className="ml-auto text-[11px] text-sub">Semua anggota</span>
                      </>
                    ) : (
                      <>
                        <Avatar user={u} size={22} showStatus={false} />
                        <span className="truncate">{u.name}</span>
                        {isSelected && (
                          <span className="ml-auto shrink-0 rounded-md bg-brand/15 px-1.5 py-0.5 text-[10px] font-bold text-brand">
                            Tab ↹
                          </span>
                        )}
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          )}
          {files.length > 0 && (
            <div className={`mt-2 ${files.length === 1 && !compact ? "w-full" : "flex flex-wrap gap-2"}`}>
              {files.map((f) => (
                <div
                  key={f.id}
                  className={`relative overflow-hidden rounded-2xl border border-border/70 bg-surface2/50 ${
                    files.length === 1 && !compact
                      ? "w-full max-h-72"
                      : compact
                        ? "h-16 w-16 rounded-xl"
                        : "h-24 w-24 rounded-xl"
                  }`}
                >
                  <img
                    src={fileUrl(f.id)}
                    alt={f.name}
                    className={
                      files.length === 1 && !compact
                        ? "block w-full h-auto max-h-72 object-cover"
                        : "h-full w-full object-cover"
                    }
                  />
                  <button
                    type="button"
                    onClick={() => setFiles(files.filter((x) => x.id !== f.id))}
                    className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-slate-900/75 text-white shadow-xs backdrop-blur-[2px] transition hover:bg-rose-600 cursor-pointer"
                    aria-label="Hapus foto"
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="mt-2 flex items-center justify-between border-t pt-2">
            <div className="flex items-center gap-1 flex-wrap">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className={`btn-ghost flex items-center gap-1.5 px-2 text-sub ${compact ? "h-8 text-xs font-semibold" : "h-9 text-sm"}`}
                data-testid="post-add-photo-btn"
              >
                <ImagePlus size={compact ? 15 : 17} />{t("beranda_photo_btn", "Foto")}
              </button>
              {!parentId && (
                <>
                  <button
                    type="button"
                    onClick={() => setPollOpen(true)}
                    className="btn-ghost flex h-9 items-center gap-1.5 px-2 text-sm text-sub"
                    data-testid="post-add-poll-btn"
                  >
                    <BarChart3 size={17} />{t("beranda_poll_btn", "Polling")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTopicPickerOpen((v) => !v)}
                    className={`btn-ghost flex h-9 items-center gap-1.5 px-2 text-sm ${
                      topic ? "text-brand font-semibold" : "text-sub"
                    }`}
                    data-testid="post-add-topic-btn"
                  >
                    <Hash size={16} />
                    <span>{topic ? topic : t("beranda_topic_btn", "Topik")}</span>
                  </button>
                </>
              )}
            </div>
            {!parentId && (
              <CreatePollDialog
                open={pollOpen}
                onOpenChange={setPollOpen}
                onSubmitPoll={(poll) => submit(poll).then(() => toast.success(t("beranda_poll_posted_toast", "Polling diposting")))}
              />
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              data-enable-crop="1"
              onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }}
              data-testid="post-photo-input"
            />
            <button
              type="button"
              onClick={send}
              disabled={busy || (!text.trim() && !files.length)}
              className={`btn-accent rounded-full font-semibold disabled:opacity-40 ${compact ? "h-8 px-4 text-xs" : "h-9 px-5 text-sm"}`}
              data-testid="post-submit-btn"
            >
              {parentId ? t("beranda_reply_btn", "Balas") : t("beranda_post_btn", "Posting")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ReactionPicker({ p, onChange }) {
  const { me, t: tr } = useApp();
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
    }, 250);
  };

  useEffect(() => {
    return () => clearTimer();
  }, []);

  const react = (emoji, evt) => {
    setOpen(false);
    clearTimer();
    // 100% Optimistic reaction toggle (0ms latency)
    const currentList = p.reactions?.[emoji] || [];
    const uid = me?.user_id;
    const hasReacted = uid ? currentList.includes(uid) : false;
    triggerReactionEffect(emoji, evt, { added: !hasReacted });
    const nextList = uid ? (hasReacted ? currentList.filter((id) => id !== uid) : [...currentList, uid]) : currentList;
    const nextReactions = { ...(p.reactions || {}) };
    if (nextList.length) {
      nextReactions[emoji] = nextList;
    } else {
      delete nextReactions[emoji];
    }
    const nextP = { ...p, reactions: nextReactions };
    onChange(nextP);

    if (String(p.id).startsWith("pst_opt_")) return;
    api.post(`/posts/${p.id}/react`, { emoji }).then((r) => {
      if (r.data) onChange(r.data);
    }).catch((e) => {
      onChange(p);
      toast.error(errMsg(e));
    });
  };

  return (
    <div
      className="relative inline-flex items-center"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-8 items-center gap-1.5 rounded-full px-2.5 text-sm text-sub hover:bg-surface2/60 hover:text-ink transition-colors"
        aria-label={tr("beranda_react_btn", "Reaksi")}
        data-testid={`post-react-btn-${p.id}`}
      >
        <SmilePlus size={16} />
        <span className="font-medium">{tr("beranda_react_btn", "Reaksi")}</span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Pilihan reaksi emoji"
          className="absolute bottom-full left-0 mb-1.5 z-30 flex items-center gap-1 rounded-full border border-subtle bg-surface p-1.5 shadow-xl animate-in fade-in zoom-in-95 duration-120"
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
        >
          {EMOJIS.map((e) => {
            const isSelected = Boolean(me?.user_id && (p.reactions?.[e] || []).includes(me.user_id));
            return (
              <button
                key={e}
                type="button"
                onClick={(evt) => react(e, evt)}
                className={`flex h-8 w-8 items-center justify-center rounded-full text-lg transition-transform duration-150 hover:scale-125 hover:bg-surface2 active:scale-95 ${
                  isSelected ? "bg-accent/15 scale-110" : ""
                }`}
                title={`Reaksi ${e}`}
                data-testid={`post-react-option-${e}`}
              >
                {e}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ReactionBadges({ p, onChange }) {
  const { me } = useApp();
  const react = (emoji, evt) => {
    const currentList = p.reactions?.[emoji] || [];
    const uid = me?.user_id;
    const hasReacted = uid ? currentList.includes(uid) : false;
    triggerReactionEffect(emoji, evt, { added: !hasReacted });
    const nextList = uid ? (hasReacted ? currentList.filter((id) => id !== uid) : [...currentList, uid]) : currentList;
    const nextReactions = { ...(p.reactions || {}) };
    if (nextList.length) {
      nextReactions[emoji] = nextList;
    } else {
      delete nextReactions[emoji];
    }
    const nextP = { ...p, reactions: nextReactions };
    onChange(nextP);

    if (String(p.id).startsWith("pst_opt_")) return;
    api.post(`/posts/${p.id}/react`, { emoji }).then((r) => {
      if (r.data) onChange(r.data);
    }).catch((e) => {
      onChange(p);
      toast.error(errMsg(e));
    });
  };

  return (
    <SharedReactionBadges
      reactions={p.reactions}
      onToggle={react}
      size="md"
      align="start"
      getTestId={(e) => `post-reaction-${p.id}-${e}`}
    />
  );
}

function PostAttachmentImage({ attachment, isMulti, priority = false, onOpen }) {
  const src = fileUrl(attachment?.id);
  const imgRef = useRef(null);
  const [loaded, setLoaded] = useState(() => isImageLoaded(src));
  const [ratio, setRatio] = useState(() => POST_IMAGE_RATIO_CACHE.get(src) || null);

  useLayoutEffect(() => {
    if (!src) return;
    const cachedRatio = POST_IMAGE_RATIO_CACHE.get(src);
    if (cachedRatio) setRatio(cachedRatio);
    if (isImageLoaded(src)) {
      setLoaded(true);
      const el = imgRef.current;
      if (!cachedRatio && el && el.naturalWidth > 0 && el.naturalHeight > 0) {
        const nextR = el.naturalWidth / el.naturalHeight;
        POST_IMAGE_RATIO_CACHE.set(src, nextR);
        setRatio(nextR);
      }
      return;
    }
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      markImageLoaded(src);
      if (el.naturalHeight > 0) {
        const nextR = el.naturalWidth / el.naturalHeight;
        POST_IMAGE_RATIO_CACHE.set(src, nextR);
        setRatio(nextR);
      }
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [src]);

  const handleLoad = (e) => {
    const el = e?.currentTarget || imgRef.current;
    if (el && el.naturalWidth > 0 && el.naturalHeight > 0) {
      const nextR = el.naturalWidth / el.naturalHeight;
      POST_IMAGE_RATIO_CACHE.set(src, nextR);
      setRatio(nextR);
    }
    markImageLoaded(src);
    setLoaded(true);
  };

  // Single image sizing:
  // - Landscape (4:3, 16:9, 3:2, etc.) & near-square (ratio >= 0.95): full width (100%) edge-to-edge of post column
  // - Moderate portrait (4:5, 3:4): wide clean framing capped to avoid overly tall scroll
  // - Tall portrait (9:16): tidy height-constrained framing
  const isLandscapeOrSquare = !isMulti && (ratio === null || ratio >= 0.95);
  const isModeratePortrait = !isMulti && ratio !== null && ratio >= 0.72 && ratio < 0.95;

  const buttonClass = isMulti
    ? "aspect-square w-full min-w-0"
    : !loaded
      ? "w-full aspect-[16/10]"
      : isLandscapeOrSquare
        ? "w-full"
        : isModeratePortrait
          ? "w-full max-w-[440px]"
          : "w-fit max-w-full";

  const imgClass = isMulti
    ? "h-full w-full object-cover"
    : isLandscapeOrSquare
      ? "w-full h-auto max-h-[640px] object-cover"
      : isModeratePortrait
        ? "w-full h-auto max-h-[540px] object-cover"
        : "h-auto max-h-[520px] w-auto max-w-full object-contain";

  return (
    <button
      type="button"
      onClick={() => onOpen?.(attachment)}
      className={`group/post-img isolate relative block overflow-hidden rounded-2xl border border-border/70 bg-surface2/60 text-left leading-none focus:outline-none cursor-zoom-in ${buttonClass}`}
      data-testid={`post-image-${attachment.id}`}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 bg-gradient-to-br from-surface2 via-surface2/70 to-surface2 transition-opacity duration-200 ease-out ${
          loaded ? "opacity-0" : "opacity-100 animate-pulse"
        }`}
      />
      <img
        ref={imgRef}
        src={src}
        alt={attachment?.name || "Lampiran foto"}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding="async"
        onLoad={handleLoad}
        onError={() => setLoaded(true)}
        className={`block transition-[transform,opacity] duration-300 ease-out will-change-transform group-hover/post-img:scale-[1.015] motion-reduce:transition-opacity motion-reduce:group-hover/post-img:scale-100 ${imgClass} ${
          loaded ? "opacity-100" : "opacity-0"
        }`}
      />
    </button>
  );
}

const PostCard = memo(function PostCard({ p, onChange, onDelete, reply, priority = false }) {
  const { me, userMap, isAdmin, t } = useApp();
  const author = userMap[p.author_id];
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(p.text || "");
  const [editTopic, setEditTopic] = useState(p.topic || "");
  const [editTopicPickerOpen, setEditTopicPickerOpen] = useState(false);
  const [editFiles, setEditFiles] = useState(p.attachments || []);
  const [savingEdit, setSavingEdit] = useState(false);
  const [lightboxImg, setLightboxImg] = useState(null);
  const editFileRef = useRef(null);

  // Inline comment dropdown state
  const [showComments, setShowComments] = useState(false);
  const [replies, setReplies] = useState(p.replies_preview || []);
  const [loadingReplies, setLoadingReplies] = useState(false);
  const [hasLoadedFull, setHasLoadedFull] = useState(false);

  useEffect(() => {
    if (!editing) {
      setEditText(p.text || "");
      setEditTopic(p.topic || "");
      setEditFiles(p.attachments || []);
    }
  }, [p.text, p.topic, p.attachments, editing]);

  const { clearDraft: clearEditPostDraft } = useDraftPersistence({
    scopeKey: editing && p?.id ? `beranda:edit:${p.id}` : null,
    userId: me?.user_id,
    value: editText,
    enabled: Boolean(editing && p?.id && me?.user_id),
    baselineValue: p.text || "",
    isDirty: (v) => String(v || "") !== String(p.text || ""),
    onRestore: (saved) => {
      if (saved && typeof saved.value === "string") {
        setEditText(saved.value);
      } else {
        setEditText(p.text || "");
      }
    },
  });

  useEffect(() => {
    if (!hasLoadedFull && Array.isArray(p.replies_preview)) {
      setReplies((prev) => {
        if (!prev.length) return p.replies_preview;
        const prevIds = new Set(prev.map((r) => r.id));
        const missing = p.replies_preview.filter((r) => !prevIds.has(r.id));
        return missing.length ? [...prev, ...missing] : prev;
      });
    }
  }, [p.replies_preview, hasLoadedFull]);

  const toggleComments = async (e) => {
    e?.stopPropagation?.();
    playSound("click");
    const nextState = !showComments;
    setShowComments(nextState);

    if (nextState && !hasLoadedFull && !String(p.id).startsWith("pst_opt_")) {
      setLoadingReplies(true);
      try {
        const { data } = await api.get(`/posts/${p.id}`);
        if (data && Array.isArray(data.replies)) {
          setReplies(data.replies);
          setHasLoadedFull(true);
        }
      } catch (err) {
        setReplies(p.replies_preview || []);
      } finally {
        setLoadingReplies(false);
      }
    }
  };

  const handleReplyPosted = useCallback((newReply, replaceId) => {
    setReplies((prevReplies) => {
      let nextReplies;
      if (replaceId) {
        const idx = prevReplies.findIndex((r) => r.id === replaceId || r.id === newReply.id);
        if (idx !== -1) {
          nextReplies = prevReplies.map((r, i) =>
            i === idx ? { ...newReply, _clientKey: r._clientKey || replaceId, _justPosted: r._justPosted } : r
          );
        } else {
          nextReplies = [...prevReplies.filter((r) => r.id !== newReply.id && r.id !== replaceId), newReply];
        }
      } else {
        const exists = prevReplies.some((r) => r.id === newReply.id);
        nextReplies = exists
          ? prevReplies.map((r) => (r.id === newReply.id ? { ...newReply, _clientKey: r._clientKey, _justPosted: r._justPosted } : r))
          : [...prevReplies.filter((r) => r.id !== newReply.id), newReply];
      }

      if (!reply && onChange) {
        const nextCount = Math.max(p.reply_count || 0, nextReplies.length);
        const nextPreview = nextReplies.slice(-3);
        setTimeout(() => {
          onChange({
            ...p,
            reply_count: nextCount,
            replies_preview: nextPreview,
          });
        }, 0);
      }

      return nextReplies;
    });
    setHasLoadedFull(true);
  }, [reply, onChange, p]);

  const handleReplyChange = useCallback((updatedReply) => {
    setReplies((prev) => {
      const nextReplies = prev.map((r) => (r.id === updatedReply.id ? { ...r, ...updatedReply } : r));
      if (!reply && onChange) {
        setTimeout(() => {
          onChange({
            ...p,
            replies_preview: nextReplies.slice(-3),
          });
        }, 0);
      }
      return nextReplies;
    });
  }, [reply, onChange, p]);

  const handleReplyDelete = useCallback((deletedId) => {
    setReplies((prev) => {
      const nextReplies = prev.filter((r) => r.id !== deletedId);
      if (!reply && onChange) {
        setTimeout(() => {
          onChange({
            ...p,
            reply_count: Math.max(0, (p.reply_count || 1) - 1),
            replies_preview: nextReplies.slice(-3),
          });
        }, 0);
      }
      return nextReplies;
    });
  }, [reply, onChange, p]);

  const del = (e) => {
    e?.stopPropagation?.();
    playSound("trash");
    onDelete(p.id);
    toast.success(t("beranda_post_deleted_toast", "Postingan dihapus"));
    if (!String(p.id).startsWith("pst_opt_")) {
      api.delete(`/posts/${p.id}`).catch((err) => toast.error(errMsg(err)));
    }
  };

  const startEdit = (e) => {
    e?.stopPropagation?.();
    setEditText(p.text || "");
    setEditTopic(p.topic || "");
    setEditFiles(p.attachments || []);
    setEditing(true);
  };

  const addEditFiles = async (list) => {
    for (const f of Array.from(list).slice(0, 6 - editFiles.length)) {
      if (!f.type.startsWith("image/")) {
        toast.error(`${f.name} bukan gambar`);
        continue;
      }
      try {
        const up = await uploadFile(f);
        setEditFiles((prev) => [...prev, up]);
      } catch (er) {
        toast.error(errMsg(er));
      }
    }
  };

  const saveEdit = async () => {
    if (!editText.trim() && editFiles.length === 0 && !p.poll_id && !p.poll) {
      toast.error(t("beranda_post_empty_toast", "Postingan tidak boleh kosong"));
      return;
    }
    const cleanedTopic = !reply && editTopic ? editTopic.replace(/^#+/, "").trim().slice(0, 50) : null;
    const prevPost = p;
    const nextPost = {
      ...p,
      text: editText,
      topic: cleanedTopic,
      attachments: editFiles,
      edited: true,
      updated_at: new Date().toISOString()
    };
    onChange(nextPost);
    clearEditPostDraft();
    setEditing(false);
    playSound("success");
    toast.success(t("beranda_post_updated_toast", "Postingan berhasil diperbarui"));

    if (String(p.id).startsWith("pst_opt_")) return;
    setSavingEdit(true);
    try {
      const { data } = await api.patch(`/posts/${p.id}`, {
        text: editText,
        topic: cleanedTopic,
        attachments: editFiles.map((f) => ({ id: f.id, name: f.name }))
      });
      if (data) onChange(data);
    } catch (er) {
      onChange(prevPost);
      toast.error(errMsg(er, "Gagal menyimpan perubahan"));
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <article
      className={`flex gap-2.5 sm:gap-3 ${reply ? "py-3.5 sm:py-4" : "card p-3.5 sm:p-4"} ${p._justPosted ? "animate-post-popup" : ""}`}
      data-testid={`post-${p.id}`}
    >
      <Link to={`/people/${p.author_id}`} className="shrink-0"><Avatar user={author} size={reply ? 32 : 40} /></Link>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <Link to={`/people/${p.author_id}`} className="inline-flex items-center gap-1 truncate font-bold text-ink hover:underline max-w-full leading-snug py-0.5">
                <span className="truncate">{author?.name || "—"}</span>
                <VerifiedBadge user={author} size={14} />
              </Link>
              {!reply && p.topic && (
                <>
                  <ChevronRight size={13} className="text-sub/70 shrink-0" />
                  <Link
                    to={`/beranda?tag=${encodeURIComponent(p.topic)}`}
                    className="inline-flex items-center gap-1 rounded-full bg-brand/10 hover:bg-brand/15 dark:bg-brand/20 dark:hover:bg-brand/30 px-2.5 py-0.5 text-xs font-semibold text-brand transition-colors"
                    data-testid={`post-topic-badge-${p.id}`}
                  >
                    <span>{p.topic}</span>
                  </Link>
                </>
              )}
              <span className="text-xs text-sub leading-snug">
                {author?.job_title ? `${author.job_title} · ` : ""}{rel(p.created_at)}
                {p.edited && <span className="ml-1 italic text-sub/80" data-testid={`post-edited-badge-${p.id}`}>{t("beranda_edited_badge", "· diedit")}</span>}
              </span>
            </div>
          </div>
          {(p.author_id === me?.user_id || isAdmin) && (
            <div className="ml-auto flex items-center gap-1.5">
              {p.author_id === me?.user_id && (
                <button
                  type="button"
                  onClick={startEdit}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-ink transition-colors"
                  title={t("beranda_edit_post_title", "Ubah postingan")}
                  aria-label={t("beranda_edit_post_title", "Ubah postingan")}
                  data-testid={`post-edit-${p.id}`}
                >
                  <Pencil size={13.5} />
                </button>
              )}
              <button
                type="button"
                onClick={del}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-sub hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:text-rose-500 transition-colors"
                title={t("beranda_delete_post_title", "Hapus postingan")}
                aria-label={t("common_delete", "Hapus")}
                data-testid={`post-delete-${p.id}`}
              >
                <Trash2 size={14} />
              </button>
            </div>
          )}
        </div>

        {editing ? (
          <div className="mt-2 rounded-2xl border bg-surface2/70 p-3 space-y-2.5" data-testid={`post-edit-form-${p.id}`}>
            {!reply && (
              <div className="relative flex items-center gap-1.5 text-xs">
                <span className="font-semibold text-sub">{t("beranda_edit_topic_label", "Topik Utas:")}</span>
                {editTopic ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2.5 py-0.5 font-semibold text-brand">
                    <button type="button" onClick={() => setEditTopicPickerOpen((v) => !v)} className="hover:underline">
                      {editTopic}
                    </button>
                    <button type="button" onClick={() => setEditTopic("")} className="hover:text-rose-600">
                      <X size={11} />
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditTopicPickerOpen((v) => !v)}
                    className="rounded-full border bg-surface px-2.5 py-0.5 font-semibold text-sub hover:text-brand"
                  >
                    + {t("beranda_add_topic", "Tambahkan topik")}
                  </button>
                )}
                {editTopicPickerOpen && (
                  <TopicPickerPopover
                    value={editTopic}
                    onSelect={(nextT) => setEditTopic(nextT)}
                    onClose={() => setEditTopicPickerOpen(false)}
                    trendingItems={getTrendingCache()}
                  />
                )}
              </div>
            )}
            <SmartTextarea
              value={editText}
              onChangeText={setEditText}
              rows={reply ? 2 : 3}
              placeholder={t("beranda_edit_placeholder", "Ubah isi postingan...")}
              className="w-full resize-none rounded-xl border bg-surface p-2.5 text-[14.5px] text-ink outline-none focus:border-brand"
              data-testid={`post-edit-input-${p.id}`}
            />
            {editFiles.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {editFiles.map((f) => (
                  <div key={f.id} className="relative h-16 w-16 overflow-hidden rounded-xl border">
                    <img src={fileUrl(f.id)} alt={f.name} className="h-full w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setEditFiles(editFiles.filter((x) => x.id !== f.id))}
                      className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900/75 text-white shadow-xs backdrop-blur-[2px] transition hover:bg-rose-600 cursor-pointer"
                      aria-label="Hapus lampiran"
                    >
                      <X size={11} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex items-center justify-between gap-2 pt-1">
              <div>
                <button
                  type="button"
                  onClick={() => editFileRef.current?.click()}
                  className="btn-ghost inline-flex h-8 items-center gap-1.5 px-2.5 text-xs font-semibold text-sub hover:text-ink"
                >
                  <ImagePlus size={14} /> {t("beranda_add_photo_btn", "Tambah Foto")}
                </button>
                <input
                  ref={editFileRef}
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  data-enable-crop="1"
                  onChange={(e) => {
                    addEditFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="h-8 rounded-full border bg-surface px-3.5 text-xs font-semibold text-sub hover:text-ink"
                  data-testid={`post-edit-cancel-${p.id}`}
                >
                  {t("common_cancel", "Batal")}
                </button>
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={saveEdit}
                  className="btn-accent inline-flex h-8 items-center gap-1 rounded-full px-4 text-xs font-semibold text-white disabled:opacity-50"
                  data-testid={`post-edit-save-${p.id}`}
                >
                  <Check size={13} /> {t("beranda_save_changes_btn", "Simpan Perubahan")}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {p.text && <p className="mt-1 whitespace-pre-wrap break-words text-[15px] leading-relaxed" data-testid={`post-text-${p.id}`}><RichText text={p.text} mentionIds={p.mention_ids} /></p>}
            {p.attachments?.length > 0 && (
              <div className={`mt-2.5 grid w-full min-w-0 gap-1.5 ${p.attachments.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
                {p.attachments.map((a) => (
                  <PostAttachmentImage
                    key={a.id}
                    attachment={a}
                    isMulti={p.attachments.length > 1}
                    priority={priority}
                    onOpen={setLightboxImg}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {(p.poll_id || p.poll) && <div className="mt-2.5"><PollCard pollId={p.poll_id || p.poll?.id} poll={p.poll} compact /></div>}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <ReactionPicker p={p} onChange={onChange} />
          {!reply && (
            <button
              type="button"
              onClick={toggleComments}
              className={`flex h-8 items-center gap-1.5 rounded-full px-2.5 text-sm transition-all duration-150 ${
                showComments
                  ? "bg-brand/10 text-brand font-semibold border border-brand/30"
                  : "border border-transparent text-sub hover:bg-surface2/60 hover:text-ink"
              }`}
              data-testid={`post-reply-btn-${p.id}`}
              title={showComments ? "Tutup kolom balasan" : "Balas postingan"}
            >
              <MessageCircle size={16} />
              <span>{p.reply_count > 0 ? `${p.reply_count} ${t("beranda_reply_btn", "Balas")}` : t("beranda_reply_btn", "Balas")}</span>
              {showComments && <ChevronUp size={13} className="ml-0.5 opacity-70" />}
            </button>
          )}
          <ReactionBadges p={p} onChange={onChange} />
        </div>

        {/* Collapsed comments indicator */}
        {!reply && !showComments && p.reply_count > 0 && (
          <div className="mt-2.5">
            <button
              type="button"
              onClick={toggleComments}
              className="group inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline"
              data-testid={`post-expand-comments-${p.id}`}
            >
              <MessageCircle size={13} />
              <span>Lihat {p.reply_count} {t("beranda_replies_suffix", "balasan")}</span>
              <ChevronDown size={13} className="transition-transform group-hover:translate-y-0.5" />
            </button>
          </div>
        )}

        {/* Inline comments & reply dropdown */}
        {!reply && (
          <div
            className={`grid transition-[grid-template-rows,opacity] duration-300 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] ${
              showComments
                ? "grid-rows-[1fr] opacity-100 mt-3"
                : "grid-rows-[0fr] opacity-0 mt-0 pointer-events-none"
            }`}
            data-testid={`post-comments-dropdown-${p.id}`}
          >
            <div className="overflow-hidden">
              <div className="space-y-3 rounded-2xl bg-surface2/35 p-3 sm:p-3.5">
                <div className="flex items-center justify-between text-xs font-semibold text-sub px-0.5">
                  <span>{replies.length > 0 ? `${replies.length} ${t("beranda_replies_suffix", "balasan")}` : `0 ${t("beranda_replies_suffix", "balasan")}`}</span>
                  <button
                    type="button"
                    onClick={() => setShowComments(false)}
                    className="flex items-center gap-1 text-xs text-sub hover:text-ink rounded-lg px-2 py-0.5 hover:bg-surface2 transition-colors"
                    title="Tutup kolom balasan"
                  >
                    <span>{t("beranda_reply_close", "Tutup")}</span>
                    <ChevronUp size={13} />
                  </button>
                </div>

                {loadingReplies ? (
                  <div className="flex items-center justify-center py-6 text-xs text-sub gap-2">
                    <Loader2 size={16} className="animate-spin text-brand" />
                    <span>{t("beranda_replies_loading", "Memuat balasan...")}</span>
                  </div>
                ) : replies.length > 0 ? (
                  <div className="divide-y divide-subtle/60 rounded-xl bg-surface px-3 border border-subtle/50">
                    {replies.map((r) => (
                      <PostCard
                        key={r._clientKey || r.id}
                        p={r}
                        reply
                        onChange={handleReplyChange}
                        onDelete={handleReplyDelete}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="py-2.5 text-center text-xs text-sub">
                    {t("beranda_replies_empty", "Belum ada balasan. Tulis balasan pertama di bawah!")}
                  </div>
                )}

                <Composer
                  parentId={p.id}
                  compact
                  placeholder={t("beranda_reply_placeholder", "Balas postingan ini...")}
                  onPosted={handleReplyPosted}
                />
              </div>
            </div>
          </div>
        )}
      </div>
      <ImageLightbox image={lightboxImg} onClose={() => setLightboxImg(null)} />
    </article>
  );
});

const THREAD_CACHE = {};

function Trending({ compact }) {
  const { me, subscribe, t } = useApp();
  const [items, setItems] = useState(() => getTrendingCache());
  const [pinnedTopics, setPinnedTopics] = useState(() => loadPinnedTopics(me?.user_id));
  const [params] = useSearchParams();
  const active = params.get("tag") || "";

  useEffect(() => {
    setPinnedTopics(loadPinnedTopics(me?.user_id));
    const onPinnedChanged = (ev) => {
      if (Array.isArray(ev.detail)) setPinnedTopics(ev.detail);
    };
    window.addEventListener("circle:pinned-topics-changed", onPinnedChanged);
    return () => window.removeEventListener("circle:pinned-topics-changed", onPinnedChanged);
  }, [me?.user_id]);

  const load = useCallback(() => {
    api.get("/posts/trending")
      .then((r) => {
        if (Array.isArray(r.data)) {
          setItems(r.data);
          setTrendingCache(r.data);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => subscribe((e) => {
    if (e.type === "bootstrap:beranda" && Array.isArray(e.trending)) {
      setItems(e.trending);
    } else if (Array.isArray(e.trending)) {
      setTrendingCache(e.trending);
      setItems(e.trending);
    } else if (e.type === "posts:changed") {
      load();
    }
  }), [subscribe, load]);

  const togglePin = (e, topicLabel) => {
    e.preventDefault();
    e.stopPropagation();
    const cleaned = String(topicLabel || "").replace(/^#+/, "").trim();
    if (!cleaned) return;
    const isPinned = pinnedTopics.some((x) => x.toLowerCase() === cleaned.toLowerCase());
    const next = isPinned
      ? pinnedTopics.filter((x) => x.toLowerCase() !== cleaned.toLowerCase())
      : [...pinnedTopics, cleaned];
    setPinnedTopics(next);
    savePinnedTopics(me?.user_id, next);
    toast.success(isPinned ? `Topik "${cleaned}" dilepas dari Beranda` : `Topik "${cleaned}" disematkan ke Beranda`);
  };

  const displayItems = useMemo(() => {
    return (items || []).slice(0, 10);
  }, [items]);

  if (compact) {
    if (!displayItems.length) return null;
    return (
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5" data-testid="trending-compact">
        <TrendingUp size={15} className="text-brand shrink-0" />
        {displayItems.slice(0, 7).map((item) => {
          const label = item.label || item.tag;
          const isActive = active.toLowerCase() === String(item.tag).toLowerCase();
          return (
            <Link
              key={item.tag}
              to={`/beranda?tag=${encodeURIComponent(item.tag)}`}
              className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                isActive ? "border-brand bg-brand text-white shadow-xs" : "bg-surface hover:bg-surface2"
              }`}
            >
              {item.is_topic ? label : `#${item.tag}`}
            </Link>
          );
        })}
      </div>
    );
  }

  return (
    <div className="card p-4" data-testid="trending-panel">
      <h3 className="flex items-center gap-2 font-bold text-ink">
        <TrendingUp size={17} className="text-brand" />
        {t("beranda_trending_title", "Topik & Diskusi Hangat")}
      </h3>
      <p className="mb-3 text-xs text-sub">{t("beranda_trending_subtitle", "Topik dan tagar paling aktif di workspace")}</p>

      {!displayItems.length ? (
        <p className="text-xs text-sub leading-relaxed" data-testid="trending-empty">
          {t("beranda_trending_empty", "Belum ada topik aktif. Klik Tambahkan topik saat menulis postingan untuk membuat topik pertamamu.")}
        </p>
      ) : (
        <ol className="space-y-1">
          {displayItems.map((item, i) => {
            const label = item.label || item.tag;
            const isActive = active.toLowerCase() === String(item.tag).toLowerCase();
            const isPinned = pinnedTopics.some((x) => x.toLowerCase() === String(label).toLowerCase());
            return (
              <li key={item.tag}>
                <div
                  className={`group flex items-center gap-2.5 rounded-xl px-2.5 py-2 transition-colors hover:bg-surface2 ${
                    isActive ? "bg-brand/10" : ""
                  }`}
                >
                  <span className="w-4 text-xs font-bold text-sub">{i + 1}</span>
                  <Link
                    to={`/beranda?tag=${encodeURIComponent(item.tag)}`}
                    className="min-w-0 flex-1"
                    data-testid={`trending-tag-${item.tag}`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-ink group-hover:text-brand transition-colors">
                        {item.is_topic ? label : `#${item.tag}`}
                      </span>
                    </div>
                    <span className="text-[11px] text-sub">
                      {item.count > 0 ? `${item.count} ${t("beranda_trending_threads_suffix", "utas diskusi")}` : t("beranda_trending_new_topic", "Topik baru")}
                    </span>
                  </Link>
                  <button
                    type="button"
                    onClick={(e) => togglePin(e, label)}
                    title={isPinned ? "Lepas sematan dari Beranda" : "Sematkan ke tab Beranda"}
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                      isPinned
                        ? "text-brand bg-brand/10 hover:bg-brand/20"
                        : "text-sub/60 opacity-0 group-hover:opacity-100 hover:bg-surface hover:text-ink"
                    }`}
                    data-testid={`pin-topic-sidebar-${item.tag}`}
                  >
                    <Pin size={13} className={isPinned ? "fill-current" : ""} />
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

const BERANDA_PAGE_SIZE = 15;

function Feed({ wideLayout, toggleWideLayout }) {
  const { me, userMap, subscribe, t } = useApp();
  const [params, setParams] = useSearchParams();
  const tag = params.get("tag") || "";
  const [pinnedTopics, setPinnedTopics] = useState(() => loadPinnedTopics(me?.user_id));
  const [posts, setPosts] = useState(() => {
    const cached = getPostsCache();
    return tag ? cached.filter((p) => postMatchesTopic(p, tag)) : cached;
  });
  const [visibleCount, setVisibleCount] = useState(BERANDA_PAGE_SIZE);
  const [loadingPosts, setLoadingPosts] = useState(() => {
    const cached = getPostsCache();
    const initial = tag ? cached.filter((p) => postMatchesTopic(p, tag)) : cached;
    return initial.length === 0;
  });
  const [loadingMore, setLoadingMore] = useState(false);
  const [more, setMore] = useState(() => getPostsCache().length > BERANDA_PAGE_SIZE);

  useEffect(() => {
    setPinnedTopics(loadPinnedTopics(me?.user_id));
    const onPinnedChanged = (ev) => {
      if (Array.isArray(ev.detail)) setPinnedTopics(ev.detail);
    };
    window.addEventListener("circle:pinned-topics-changed", onPinnedChanged);
    return () => window.removeEventListener("circle:pinned-topics-changed", onPinnedChanged);
  }, [me?.user_id]);

  const togglePinActiveTopic = (topicName) => {
    const cleaned = String(topicName || "").replace(/^#+/, "").trim();
    if (!cleaned) return;
    const isPinned = pinnedTopics.some((x) => x.toLowerCase() === cleaned.toLowerCase());
    const next = isPinned
      ? pinnedTopics.filter((x) => x.toLowerCase() !== cleaned.toLowerCase())
      : [...pinnedTopics, cleaned];
    setPinnedTopics(next);
    savePinnedTopics(me?.user_id, next);
    toast.success(isPinned ? `Topik "${cleaned}" dilepas dari Beranda` : `Topik "${cleaned}" disematkan ke Beranda`);
  };

  const load = useCallback(() => {
    api.get("/posts", { params: { limit: BERANDA_PAGE_SIZE + 1, ...(tag ? { tag } : {}) } })
      .then((r) => {
        if (Array.isArray(r.data)) {
          const hasExtra = r.data.length > BERANDA_PAGE_SIZE;
          const pageItems = hasExtra ? r.data.slice(0, BERANDA_PAGE_SIZE) : r.data;
          pageItems.forEach((p) => { if (p?.poll) seedPollCache(p.poll); });
          setPosts(pageItems);
          setMore(hasExtra);
          if (!tag) {
            setPostsCache(pageItems);
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        setLoadingPosts(false);
      });
  }, [tag]);

  const didMountTagRef = useRef(tag);
  useEffect(() => {
    if (didMountTagRef.current !== tag) {
      didMountTagRef.current = tag;
      setVisibleCount(BERANDA_PAGE_SIZE);
      const cached = getPostsCache();
      const nextCached = tag ? cached.filter((p) => postMatchesTopic(p, tag)) : cached;
      setPosts(nextCached);
      setLoadingPosts(nextCached.length === 0);
    }
    load();
  }, [tag, load]);

  useEffect(() => {
    if (!Array.isArray(posts) || posts.length === 0) return;
    const urls = [];
    for (const p of posts.slice(0, 20)) {
      for (const att of p?.attachments || []) {
        if (att?.id) urls.push(fileUrl(att.id));
      }
    }
    if (urls.length > 0) {
      prewarmImages(urls, { concurrency: 8, maxCount: 36, optimizeAsAvatar: false });
    }
  }, [posts]);

  useEffect(() => subscribe((e) => {
    if (e.type === "bootstrap:beranda" && Array.isArray(e.posts)) {
      const nextList = tag ? e.posts.filter((p) => postMatchesTopic(p, tag)) : e.posts;
      setPosts((prev) => (prev.length > 0 ? prev : nextList));
      setLoadingPosts(false);
      return;
    }
    if (e.type === "post:new" && e.data) {
      const d = e.data;
      if (d.poll) seedPollCache(d.poll);
      if (!d.parent_id) {
        if (tag && !postMatchesTopic(d, tag)) return;
        setPosts((ps) => {
          const existing = Array.isArray(ps) ? ps : [];
          if (existing.some((x) => x.id === d.id)) return existing;
          const optIdx = existing.findIndex((x) => String(x.id).startsWith("pst_opt_") && x.author_id === d.author_id && x.text === d.text);
          const next = optIdx !== -1
            ? existing.map((x, idx) => (idx === optIdx ? { ...d, _clientKey: x._clientKey || x.id, _justPosted: x._justPosted } : x))
            : [d, ...existing];
          if (!tag) {
            const cleanForCache = next.map(({ _clientKey, _justPosted, ...rest }) => rest);
            setPostsCache(cleanForCache);
          }
          return next;
        });
      } else if (d.parent_id) {
        setPosts((ps) => {
          const next = (Array.isArray(ps) ? ps : []).map((x) => {
            if (x.id === d.parent_id) {
              const prevReplies = x.replies_preview || [];
              const exists = prevReplies.some((r) => r.id === d.id);
              const nextReplies = exists ? prevReplies.map((r) => (r.id === d.id ? d : r)) : [...prevReplies, d];
              return {
                ...x,
                reply_count: Math.max(x.reply_count || 0, nextReplies.length),
                replies_preview: nextReplies.slice(-3)
              };
            }
            return x;
          });
          if (!tag) {
            setPostsCache(next);
          }
          return next;
        });
      } else if (e.parent) {
        setPosts((ps) => {
          const next = (Array.isArray(ps) ? ps : []).map((x) => (x.id === e.parent.id ? { ...x, ...e.parent } : x));
          if (!tag) {
            setPostsCache(next);
          }
          return next;
        });
      }
    } else if (e.type === "post:updated" && e.data) {
      const d = e.data;
      const withMyLike = {
        ...d,
        liked: Boolean(me?.user_id && Array.isArray(d.likes) && d.likes.includes(me.user_id))
      };
      setPosts((ps) => {
        const next = (Array.isArray(ps) ? ps : []).map((x) => {
          if (x.id === withMyLike.id) return { ...x, ...withMyLike };
          if (Array.isArray(x.replies_preview) && x.replies_preview.some((r) => r.id === withMyLike.id)) {
            return {
              ...x,
              replies_preview: x.replies_preview.map((r) => (r.id === withMyLike.id ? { ...r, ...withMyLike } : r))
            };
          }
          return x;
        });
        if (!tag) {
          setPostsCache(next);
        }
        return next;
      });
    } else if (e.type === "post:deleted" && e.id) {
      setPosts((ps) => {
        let next = (Array.isArray(ps) ? ps : []).filter((x) => x.id !== e.id);
        if (e.parent) {
          next = next.map((x) => (x.id === e.parent.id ? { ...x, ...e.parent } : x));
        }
        if (!tag) {
          setPostsCache(next);
        }
        return next;
      });
    } else if (e.type === "posts:changed") {
      load();
    }
  }), [subscribe, load, tag, me?.user_id]);

  const visiblePosts = useMemo(
    () => (Array.isArray(posts) ? posts.slice(0, visibleCount) : []),
    [posts, visibleCount]
  );
  const hasMorePosts = (Array.isArray(posts) && posts.length > visibleCount) || more;

  const older = async () => {
    if (loadingMore) return;
    if (Array.isArray(posts) && posts.length > visibleCount) {
      setVisibleCount((prev) => prev + BERANDA_PAGE_SIZE);
      return;
    }
    const lastPost = posts[posts.length - 1];
    if (!lastPost?.created_at) {
      setMore(false);
      return;
    }
    setLoadingMore(true);
    try {
      const r = await api.get("/posts", {
        params: {
          limit: BERANDA_PAGE_SIZE + 1,
          before: lastPost.created_at,
          ...(tag ? { tag } : {}),
        },
      });
      const incoming = Array.isArray(r.data) ? r.data : [];
      const hasExtra = incoming.length > BERANDA_PAGE_SIZE;
      const batch = hasExtra ? incoming.slice(0, BERANDA_PAGE_SIZE) : incoming;
      batch.forEach((p) => { if (p?.poll) seedPollCache(p.poll); });
      setPosts((prev) => {
        const seen = new Set((prev || []).map((x) => x.id));
        const unique = batch.filter((x) => x && !seen.has(x.id));
        return [...(prev || []), ...unique];
      });
      setVisibleCount((prev) => prev + BERANDA_PAGE_SIZE);
      setMore(hasExtra);
    } catch {
      // ignore load more error
    } finally {
      setLoadingMore(false);
    }
  };

  const persistFeedCache = useCallback((next) => {
    if (tag) return;
    const clean = (next || []).map(({ _clientKey, _justPosted, ...rest }) => rest);
    setPostsCache(clean);
  }, [tag]);

  const upd = useCallback((np) => {
    setPosts((ps) => {
      const next = ps.map((x) => (x.id === np.id ? { ...x, ...np } : x));
      persistFeedCache(next);
      return next;
    });
  }, [persistFeedCache]);

  const handleDelete = useCallback((id) => {
    setPosts((ps) => {
      const next = ps.filter((x) => x.id !== id);
      persistFeedCache(next);
      return next;
    });
  }, [persistFeedCache]);

  const handlePosted = (newPost, replaceId) => {
    setPosts((ps) => {
      const existing = ps || [];
      let next;
      if (replaceId) {
        const hasReplace = existing.some((x) => x.id === replaceId);
        next = hasReplace
          ? existing.map((x) =>
              x.id === replaceId
                ? { ...newPost, _clientKey: x._clientKey || replaceId, _justPosted: x._justPosted }
                : x
            )
          : existing.map((x) =>
              x.id === newPost.id
                ? { ...newPost, _clientKey: x._clientKey || x.id, _justPosted: x._justPosted }
                : x
            );
      } else {
        next = [newPost, ...existing.filter((x) => x.id !== newPost.id)];
      }
      persistFeedCache(next);
      return next;
    });
  };

  // Unique contributor avatars for the active topic stream
  const topicContributors = useMemo(() => {
    const ids = [];
    (posts || []).forEach((p) => {
      if (p?.author_id && !ids.includes(p.author_id) && ids.length < 5) {
        ids.push(p.author_id);
      }
    });
    return ids.map((id) => userMap[id]).filter(Boolean);
  }, [posts, userMap]);

  const isCurrentTopicPinned = useMemo(() => {
    if (!tag) return false;
    const clean = String(tag).replace(/^#+/, "").trim().toLowerCase();
    return pinnedTopics.some((x) => x.toLowerCase() === clean);
  }, [tag, pinnedTopics]);

  // Combined feed switcher tabs: "Untuk Anda" + user-pinned topics + active user-created topics
  const feedTabs = useMemo(() => {
    const list = [...pinnedTopics];
    if (tag) {
      const cleanTag = String(tag).replace(/^#+/, "").trim();
      if (cleanTag && !list.some((x) => x.toLowerCase() === cleanTag.toLowerCase())) {
        list.unshift(cleanTag);
      }
    }
    (getTrendingCache() || []).forEach((item) => {
      const label = String(item.label || item.tag || "").replace(/^#+/, "").trim();
      if (label && !list.some((x) => x.toLowerCase() === label.toLowerCase()) && list.length < 7) {
        list.push(label);
      }
    });
    return list;
  }, [pinnedTopics, tag, posts]);

  return (
    <>
      <PageHeader
        icon={Newspaper}
        title={t("beranda_title", "Beranda")}
        subtitle={t("beranda_subtitle", "Tempat berbagi kabar, ide, dan obrolan santai bareng semua orang di Internal.")}
        actions={<ExpandWidthButton wideLayout={wideLayout} onToggle={toggleWideLayout} />}
      />
      <div className="space-y-4">
        {/* Threads-Style Custom Topic Feeds Bar */}
        <div
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b pb-2.5"
          data-testid="beranda-topic-feeds-bar"
        >
          <button
            type="button"
            onClick={() => {
              if (tag) playSound("tab");
              params.delete("tag");
              setParams(params);
            }}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
              !tag
                ? "bg-ink text-[var(--c-surface)] shadow-xs"
                : "bg-surface text-sub hover:bg-surface2 hover:text-ink border"
            }`}
            data-testid="feed-tab-all"
          >
            {t("beranda_all_threads", "Untuk Anda")}
          </button>

          {feedTabs.map((topicLabel) => {
            const isActive = tag && String(tag).replace(/^#+/, "").trim().toLowerCase() === topicLabel.toLowerCase();
            const isPinned = pinnedTopics.some((x) => x.toLowerCase() === topicLabel.toLowerCase());
            return (
              <button
                key={topicLabel}
                type="button"
                onClick={() => {
                  playSound("tab");
                  if (isActive) {
                    params.delete("tag");
                    setParams(params);
                  } else {
                    setParams({ tag: topicLabel });
                  }
                }}
                className={`group shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  isActive
                    ? "bg-brand text-white shadow-xs"
                    : "bg-surface text-sub hover:bg-surface2 hover:text-ink border"
                }`}
                data-testid={`feed-tab-topic-${topicLabel}`}
              >
                {isPinned && <Pin size={11} className={isActive ? "text-white fill-current" : "text-brand fill-current"} />}
                <span>{topicLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Active Topic Stream Header (Threads Style) */}
        {tag && (
          <div
            className="card relative overflow-hidden border-brand/20 bg-gradient-to-br from-brand/8 via-surface to-surface p-4 sm:p-5"
            data-testid="active-tag-filter"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-brand">
                  <Hash size={13} />
                  <span>{t("beranda_topic_stream_kicker", "TOPIK DISKUSI")}</span>
                  <span>·</span>
                  <span>{posts.length} {t("beranda_topic_threads_unit", "utas")}</span>
                </div>
                <h2 className="mt-0.5 text-lg sm:text-xl font-extrabold text-ink tracking-tight truncate">
                  {String(tag).replace(/^#+/, "")}
                </h2>
                <p className="mt-1 text-xs text-sub leading-relaxed">
                  {t(
                    "beranda_topic_stream_subtitle",
                    "Menampilkan seluruh utas dan diskusi tim dalam topik ini. Utas baru yang Anda tulis otomatis ditandai dengan topik ini."
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0 w-full lg:w-auto">
                {topicContributors.length > 0 && (
                  <div className="hidden sm:flex -space-x-2 mr-1">
                    {topicContributors.map((u) => (
                      <div key={u.user_id} className="rounded-full ring-2 ring-surface">
                        <Avatar user={u} size={26} showStatus={false} />
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    playSound("pop");
                    togglePinActiveTopic(tag);
                  }}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors cursor-pointer ${
                    isCurrentTopicPinned
                      ? "bg-brand/15 text-brand border border-brand/30"
                      : "bg-surface hover:bg-surface2 text-ink border"
                  }`}
                  data-testid="toggle-pin-topic-btn"
                >
                  <Pin size={12} className={isCurrentTopicPinned ? "fill-current" : ""} />
                  <span>
                    {isCurrentTopicPinned
                      ? t("beranda_unpin_topic", "Tersemat di Beranda")
                      : t("beranda_pin_topic", "Sematkan ke Beranda")}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    params.delete("tag");
                    setParams(params);
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-full border bg-surface px-3 text-xs font-semibold text-sub hover:text-ink hover:bg-surface2 cursor-pointer"
                  data-testid="clear-tag-filter"
                >
                  <X size={13} />
                  <span>{t("beranda_all_posts_btn", "Semua Utas")}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        <Composer onPosted={handlePosted} defaultTopic={tag} />

        {!posts.length ? (
          loadingPosts ? (
            <div className="space-y-3.5" data-testid="feed-loading-skeleton">
              {[0, 1].map((idx) => (
                <div key={idx} className="card p-4 sm:p-5 space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-surface2 animate-pulse" />
                    <div className="space-y-1.5 flex-1">
                      <div className="h-3.5 w-36 rounded-full bg-surface2 animate-pulse" />
                      <div className="h-2.5 w-24 rounded-full bg-surface2 animate-pulse" />
                    </div>
                  </div>
                  <div className="space-y-2 pt-1">
                    <div className="h-3 w-full rounded-full bg-surface2 animate-pulse" />
                    <div className="h-3 w-4/5 rounded-full bg-surface2 animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="card py-12 px-4 text-center" data-testid="feed-empty">
              <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl bg-brand/10 text-brand">
                <Hash size={20} />
              </div>
              <p className="text-sm font-bold text-ink">
                {tag
                  ? t("beranda_topic_empty_title", "Belum ada utas di topik ini")
                  : t("beranda_feed_empty", "Belum ada postingan. Jadilah yang pertama!")}
              </p>
              {tag && (
                <p className="mt-1 text-xs text-sub max-w-md mx-auto">
                  {t("beranda_topic_empty_subtitle", "Mulai percakapan pertama untuk topik ini menggunakan kotak tulis di atas.")}
                </p>
              )}
            </div>
          )
        ) : (
          visiblePosts.map((p, idx) => (
            <PostCard
              key={p._clientKey || p.id}
              p={p}
              priority={idx < 8}
              onChange={upd}
              onDelete={handleDelete}
            />
          ))
        )}
        {visiblePosts.length > 0 && hasMorePosts && (
          <div className="pt-1 flex justify-center">
            <button
              type="button"
              onClick={older}
              disabled={loadingMore}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-2xl border border-border bg-surface px-4 text-sm font-semibold text-brand shadow-2xs transition hover:bg-surface2 disabled:opacity-60 cursor-pointer"
              data-testid="feed-load-more"
            >
              {loadingMore ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>Memuat utas...</span>
                </>
              ) : (
                <>
                  <ChevronDown size={16} />
                  <span>{t("beranda_load_more", "Muat lebih banyak")}</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </>
  );
}

function Thread({ pid, wideLayout, toggleWideLayout }) {
  const { me, subscribe, t: tr } = useApp();
  const navigate = useNavigate();
  const getInitialThread = (id) => {
    if (THREAD_CACHE[id]) return THREAD_CACHE[id];
    const cached = getPostsCache().find((x) => x.id === id);
    if (cached) {
      return {
        ...cached,
        replies: Array.isArray(cached.replies) ? cached.replies : (cached.replies_preview || [])
      };
    }
    return null;
  };
  const [t, setT] = useState(() => getInitialThread(pid));
  const load = useCallback(() =>
    api.get(`/posts/${pid}`).then((r) => {
      if (r.data) {
        if (r.data.poll) seedPollCache(r.data.poll);
        THREAD_CACHE[pid] = r.data;
        setT(r.data);
      }
    }).catch(() => setT((prev) => prev || false)),
  [pid]);

  useEffect(() => {
    const cached = getInitialThread(pid);
    if (cached) setT(cached);
    load();
  }, [pid, load]);

  useEffect(() => subscribe((e) => {
    if (e.type === "post:new" && e.data?.parent_id === pid) {
      setT((prev) => {
        if (!prev) return prev;
        const existing = Array.isArray(prev.replies) ? prev.replies : [];
        if (existing.some((r) => r.id === e.data.id)) return prev;
        const optIdx = existing.findIndex((r) => String(r.id).startsWith("pst_opt_") && r.author_id === e.data.author_id && r.text === e.data.text);
        const nextReplies = optIdx !== -1
          ? existing.map((r, i) => (i === optIdx ? e.data : r))
          : [...existing, e.data];
        const next = { ...prev, reply_count: nextReplies.length, replies: nextReplies };
        THREAD_CACHE[pid] = next;
        return next;
      });
    } else if (e.type === "post:updated" && e.data) {
      const d = {
        ...e.data,
        liked: Boolean(me?.user_id && Array.isArray(e.data.likes) && e.data.likes.includes(me.user_id))
      };
      setT((prev) => {
        if (!prev) return prev;
        if (prev.id === d.id) {
          const next = { ...prev, ...d };
          THREAD_CACHE[pid] = next;
          return next;
        }
        const nextReplies = (prev.replies || []).map((r) => (r.id === d.id ? { ...r, ...d } : r));
        const next = { ...prev, replies: nextReplies };
        THREAD_CACHE[pid] = next;
        return next;
      });
    } else if (e.type === "post:deleted") {
      if (e.id === pid) {
        navigate("/beranda");
      } else if (e.parent_id === pid) {
        setT((prev) => {
          if (!prev) return prev;
          const nextReplies = (prev.replies || []).filter((r) => r.id !== e.id);
          const next = { ...prev, reply_count: nextReplies.length, replies: nextReplies };
          THREAD_CACHE[pid] = next;
          return next;
        });
      }
    } else if (e.type === "posts:changed") {
      load();
    }
  }), [subscribe, load, pid, me?.user_id, navigate]);

  if (!t) return <p className="py-10 text-center text-sm text-sub">{tr("beranda_thread_not_found", "Postingan tidak ditemukan.")}</p>;
  const replies = t.replies || [];
  const updReply = (np) => setT((prev) => {
    const next = { ...prev, replies: (prev.replies || []).map((r) => (r.id === np.id ? { ...r, ...np } : r)) };
    THREAD_CACHE[pid] = next;
    return next;
  });
  return (
    <div className="space-y-4" data-testid="post-thread">
      <div className="flex items-center justify-between gap-2">
        <button onClick={() => navigate("/beranda")} className="flex items-center gap-1.5 text-sm font-semibold text-sub hover:text-ink" data-testid="thread-back-btn"><ArrowLeft size={16} />{tr("beranda_thread_back", "Beranda")}</button>
        <ExpandWidthButton wideLayout={wideLayout} onToggle={toggleWideLayout} />
      </div>
      <PostCard p={t} priority onChange={(np) => setT((prev) => { const next = { ...prev, ...np }; THREAD_CACHE[pid] = next; return next; })} onDelete={() => navigate("/beranda")} />
      <div className="card px-4" data-testid="thread-replies">
        <p className="border-b py-3 text-sm font-bold">{replies.length} {tr("beranda_replies_suffix", "balasan")}</p>
        <div className="divide-y">{replies.map((r) => <PostCard key={r.id} p={r} reply onChange={updReply} onDelete={(id) => setT((prev) => { const nextReplies = (prev.replies || []).filter((x) => x.id !== id); const next = { ...prev, reply_count: nextReplies.length, replies: nextReplies }; THREAD_CACHE[pid] = next; return next; })} />)}</div>
        {!replies.length && <p className="py-6 text-center text-sm text-sub">{tr("beranda_thread_no_replies", "Belum ada balasan.")}</p>}
      </div>
      <Composer
        parentId={t.id}
        placeholder={tr("beranda_reply_placeholder", "Balas postingan ini...")}
        onPosted={(r, replaceId) => {
          setT((x) => {
            const existing = x.replies || [];
            const nextReplies = replaceId
              ? existing.map((y) => (y.id === replaceId ? r : y))
              : [...existing.filter((y) => y.id !== r.id), r];
            const next = { ...x, reply_count: nextReplies.length, replies: nextReplies, replies_preview: nextReplies.slice(-3) };
            THREAD_CACHE[pid] = next;
            const updatedPosts = getPostsCache().map((p) => (p.id === pid ? { ...p, reply_count: nextReplies.length, replies_preview: nextReplies.slice(-3) } : p));
            setPostsCache(updatedPosts);
            return next;
          });
        }}
      />
    </div>
  );
}

let berandaInitialFadeConsumed = false;

export default function Beranda() {
  const { pid } = useParams();
  const { platformNotices } = useApp();
  const { containerRef, wideLayout, toggleWideLayout } = useSmoothExpandWidth("circle_beranda_wide_layout_v2", false);
  const [playInitialFade, setPlayInitialFade] = useState(() => !berandaInitialFadeConsumed);

  useEffect(() => {
    berandaInitialFadeConsumed = true;
  }, []);

  return (
    <div
      ref={containerRef}
      data-wide={wideLayout ? "true" : "false"}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && e.animationName === "beranda-fade-in") {
          setPlayInitialFade(false);
        }
      }}
      className={`expandable-page-container mx-auto w-full min-w-0 overflow-x-clip px-3.5 py-4 sm:px-6 sm:py-6 lg:px-10 lg:py-10 ${
        playInitialFade ? "animate-beranda-enter" : ""
      }`}
      data-testid="beranda-page"
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px] min-w-0">
        <div className="min-w-0">
          {pid ? (
            <Thread pid={pid} wideLayout={wideLayout} toggleWideLayout={toggleWideLayout} />
          ) : (
            <Feed wideLayout={wideLayout} toggleWideLayout={toggleWideLayout} />
          )}
        </div>
        <aside className="hidden lg:block">
          <div className="sticky top-6 space-y-4 max-h-[calc(100dvh-3rem)] overflow-y-auto no-scrollbar -mx-1.5 px-1.5 pb-3">
            <Trending />
            <SidebarAdPlacement ads={platformNotices?.ads || []} />
          </div>
        </aside>
      </div>
    </div>
  );
}
