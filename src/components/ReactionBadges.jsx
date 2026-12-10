import { memo, useMemo } from "react";
import { useApp } from "../context/AppContext";
import { Avatar, VerifiedBadge } from "./common";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "./ui/hover-card";
import { cn } from "../lib/utils";

function ReactionBadgeItem({
  emoji,
  userIds,
  size = "md",
  popoverAlign = "center",
  onToggle,
  testId,
}) {
  const { me, userMap, users, t } = useApp() || {};
  const tr = t || ((_k, fb) => fb || _k);
  const myId = me?.user_id || null;

  const { uniqueIds, meReacted, reactors } = useMemo(() => {
    const seen = new Set();
    const clean = [];
    for (const rawId of Array.isArray(userIds) ? userIds : []) {
      const uid = typeof rawId === "string" ? rawId : rawId?.user_id;
      if (!uid || seen.has(uid)) continue;
      seen.add(uid);
      clean.push(uid);
    }

    const ordered = myId && seen.has(myId)
      ? [myId, ...clean.filter((id) => id !== myId)]
      : clean;

    const resolved = ordered.map((uid) => {
      const isMe = Boolean(myId && uid === myId);
      const found =
        userMap?.[uid] ||
        (Array.isArray(users) ? users.find((u) => u.user_id === uid) : null) ||
        (isMe ? me : null);

      const userObj = found || {
        user_id: uid,
        name: tr("chat_msg_member_fallback", "Anggota"),
      };
      const displayName = userObj?.name || tr("chat_msg_member_fallback", "Anggota");
      const roleLabel = userObj?.job_title || userObj?.department || "";

      return {
        uid,
        isMe,
        user: userObj,
        displayName,
        roleLabel,
      };
    });

    return {
      uniqueIds: ordered,
      meReacted: Boolean(myId && seen.has(myId)),
      reactors: resolved,
    };
  }, [userIds, myId, userMap, users, me, tr]);

  if (!uniqueIds.length) return null;

  const summaryNames = reactors
    .slice(0, 3)
    .map((r) => (r.isMe ? tr("beranda_you_label", "Anda") : r.displayName))
    .join(", ");
  const extraCount = reactors.length > 3 ? ` +${reactors.length - 3}` : "";
  const ariaLabel = `${emoji} ${uniqueIds.length} ${tr("reaction_hover_title", "reaksi")} (${summaryNames}${extraCount})`;

  const sizeClasses =
    size === "sm"
      ? "h-7 px-2 text-xs gap-1"
      : "h-8 px-2.5 text-xs gap-1.5";

  return (
    <HoverCard openDelay={100} closeDelay={120}>
      <HoverCardTrigger asChild>
        <button
          type="button"
          onClick={(evt) => onToggle?.(emoji, evt)}
          aria-label={ariaLabel}
          data-testid={testId}
          className={cn(
            "inline-flex items-center rounded-full border font-semibold tabular-nums transition-colors duration-150 cursor-pointer select-none",
            sizeClasses,
            meReacted
              ? "border-[var(--c-accent)] tint-accent"
              : "border-subtle bg-surface text-sub hover:bg-surface2/70 hover:text-ink"
          )}
        >
          <span className="leading-none text-[13.5px]" aria-hidden="true">
            {emoji}
          </span>
          <span className="leading-none">{uniqueIds.length}</span>
        </button>
      </HoverCardTrigger>

      <HoverCardContent
        side="top"
        align={popoverAlign}
        sideOffset={6}
        collisionPadding={12}
        className="w-64 max-w-[calc(100vw-24px)] overflow-hidden rounded-2xl border border-subtle bg-surface p-0 text-ink shadow-xl"
        data-testid={testId ? `${testId}-hover-card` : undefined}
      >
        <div className="flex items-center justify-between gap-2 border-b border-subtle bg-surface2/60 px-3 py-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="text-base leading-none shrink-0" aria-hidden="true">
              {emoji}
            </span>
            <span className="truncate text-xs font-bold text-ink">
              {tr("reaction_hover_title", "Reaksi")}
            </span>
          </div>
          <span
            className={cn(
              "shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-bold tabular-nums",
              meReacted
                ? "border-[var(--c-accent)]/35 tint-accent"
                : "border-subtle bg-surface text-sub"
            )}
          >
            {uniqueIds.length} {tr("reaction_people_unit", "orang")}
          </span>
        </div>

        <div className="max-h-56 divide-y divide-subtle/45 overflow-y-auto scroll-thin p-1.5">
          {reactors.map((item) => (
            <div
              key={item.uid}
              className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 transition-colors hover:bg-surface2/60"
            >
              <Avatar
                user={item.user}
                size={24}
                showStatus={false}
                ringDeadline={false}
              />
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-1">
                  <span className="truncate text-xs font-semibold text-ink">
                    {item.displayName}
                  </span>
                  <VerifiedBadge user={item.user} size={11} />
                  {item.isMe && (
                    <span className="shrink-0 text-[10.5px] font-semibold text-brand">
                      ({tr("beranda_you_label", "Anda")})
                    </span>
                  )}
                </div>
                {item.roleLabel && (
                  <p className="truncate text-[10px] text-sub leading-tight">
                    {item.roleLabel}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}

const ReactionBadges = memo(function ReactionBadges({
  reactions,
  onToggle,
  size = "md",
  align = "start",
  className = "",
  getTestId,
}) {
  const entries = useMemo(() => {
    if (!reactions || typeof reactions !== "object") return [];
    return Object.entries(reactions).filter(
      ([emoji, ids]) => Boolean(emoji) && Array.isArray(ids) && ids.length > 0
    );
  }, [reactions]);

  if (!entries.length) return null;

  const popoverAlign = align === "end" ? "end" : align === "center" ? "center" : "start";

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-1.5",
        align === "end" && "justify-end",
        className
      )}
    >
      {entries.map(([emoji, ids]) => (
        <ReactionBadgeItem
          key={emoji}
          emoji={emoji}
          userIds={ids}
          size={size}
          popoverAlign={popoverAlign}
          onToggle={onToggle}
          testId={getTestId ? getTestId(emoji) : undefined}
        />
      ))}
    </div>
  );
});

export default ReactionBadges;
