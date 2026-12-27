import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext";
import { Avatar } from "./common";
import SeasonalAmbientOverlay from "./SeasonalAmbientOverlay";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import {
  getActiveHolidayGreeting,
  markHolidayGreetingSeen,
  setProfileReminderDefer,
} from "../lib/holidayGreeting";

// 27 organic concentric circular slots (larger outer ring, medium middle, smaller core)
// Coordinates are centered at (0, 0) within a 312x312 cluster canvas.
const AVATAR_CLUSTER_SLOTS = [
  // Center core (1)
  { x: 0, y: 0, size: 28 },
  // Inner ring (5) — small-medium circles with organic slight wobble
  { x: 0, y: -39, size: 26 },
  { x: 38, y: -12, size: 27 },
  { x: 24, y: 33, size: 25 },
  { x: -24, y: 32, size: 27 },
  { x: -38, y: -13, size: 26 },
  // Middle ring (9) — medium circles
  { x: 0, y: -81, size: 39 },
  { x: 52, y: -62, size: 38 },
  { x: 80, y: -13, size: 40 },
  { x: 70, y: 41, size: 37 },
  { x: 29, y: 76, size: 39 },
  { x: -29, y: 76, size: 38 },
  { x: -70, y: 40, size: 40 },
  { x: -80, y: -14, size: 37 },
  { x: -51, y: -62, size: 39 },
  // Outer ring (14) — complete balanced ring framing the sphere
  { x: -24, y: -126, size: 44 },
  { x: 29, y: -125, size: 45 },
  { x: 82, y: -99, size: 42 },
  { x: 117, y: -53, size: 44 },
  { x: 128, y: 5, size: 43 },
  { x: 111, y: 63, size: 45 },
  { x: 73, y: 106, size: 43 },
  { x: 20, y: 127, size: 45 },
  { x: -36, y: 123, size: 42 },
  { x: -86, y: 95, size: 44 },
  { x: -119, y: 47, size: 43 },
  { x: -127, y: -12, size: 45 },
  { x: -113, y: -62, size: 43 },
  { x: -75, y: -103, size: 43 },
];

export default function HolidayGreetingModal({ mode = "light" }) {
  const { me, users, ws } = useApp();
  const [greeting, setGreeting] = useState(null);
  const [open, setOpen] = useState(false);

  const memberPool = useMemo(() => {
    const raw = Array.isArray(users) ? users : [];
    const active = raw.filter(
      (u) => u && u.user_id && !u.is_bot && u.role !== "assistant" && u.status !== "deleted"
    );
    if (me?.user_id && !active.some((u) => u.user_id === me.user_id)) {
      active.unshift(me);
    }
    if (active.length === 0) return [];

    // Prioritize members with profile photos so the cluster looks rich and lively
    const withPhoto = active.filter((u) => Boolean(u.avatar || u.picture));
    const withoutPhoto = active.filter((u) => !(u.avatar || u.picture));
    return [...withPhoto, ...withoutPhoto];
  }, [users, me]);

  const clusterMembers = useMemo(() => {
    if (memberPool.length === 0) return [];
    // Cycle cleanly when workspace has fewer members than slots
    return AVATAR_CLUSTER_SLOTS.map((slot, idx) => ({
      ...slot,
      user: memberPool[idx % memberPool.length],
      idx,
    }));
  }, [memberPool]);

  useEffect(() => {
    if (!me?.user_id) {
      setOpen(false);
      setGreeting(null);
      return;
    }

    const active = getActiveHolidayGreeting(me);
    if (!active) return;

    // Slight smooth delay on laptop open so workspace paints before greeting appears
    const timer = setTimeout(() => {
      const recheck = getActiveHolidayGreeting(me);
      if (!recheck) return;

      setGreeting(recheck);
      setOpen(true);

      // Persist one-time view immediately (unless URL ?holiday= preview override)
      // and defer ProfileCompletionReminderModal by 6 hours so popups never collide.
      if (!recheck.isOverridePreview) {
        markHolidayGreetingSeen(me.user_id, recheck.theme.id, recheck.targetYear);
      }
      setProfileReminderDefer(me.user_id);
    }, 650);

    return () => clearTimeout(timer);
  }, [me?.user_id, me?.join_date, me?.is_bot, me?.role, me?.is_demo, me?.status]);

  if (!open || !greeting) return null;

  const workspaceLabel = String(ws?.name || "Workspace").trim();

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setOpen(false);
      }}
    >
      <DialogContent
        className="max-w-[460px] rounded-3xl border border-border bg-surface p-0 overflow-hidden shadow-2xl"
        data-testid="holiday-greeting-modal"
      >
        <div className="relative flex flex-col items-center px-6 pt-8 pb-7 text-center sm:px-8 sm:pt-9 sm:pb-8">
          {/* Subtle seasonal particle backdrop behind the avatar sphere */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[310px] overflow-hidden opacity-60"
            style={{
              maskImage: "linear-gradient(to bottom, black 45%, transparent 100%)",
              WebkitMaskImage: "linear-gradient(to bottom, black 45%, transparent 100%)",
            }}
          >
            <SeasonalAmbientOverlay
              theme={greeting.theme}
              mode={mode === "dark" ? "dark" : "light"}
              subdued
            />
          </div>

          {/* Organic concentric circular workspace member avatar cluster */}
          <div
            className="relative z-10 mx-auto mb-5 flex items-center justify-center"
            style={{ width: 312, height: 304 }}
          >
            <div className="relative h-full w-full scale-[0.86] sm:scale-100">
              {clusterMembers.map(({ x, y, size, user, idx }) => {
                const breatheDuration = 3.2 + ((idx * 7) % 11) * 0.16;
                const breatheDelay = -((idx * 0.43) % breatheDuration);
                return (
                  <div
                    key={`${user.user_id}_${idx}`}
                    className="animate-in fade-in zoom-in-75 duration-500 fill-mode-both"
                    style={{
                      position: "absolute",
                      left: `calc(50% + ${x}px - ${size / 2}px)`,
                      top: `calc(50% + ${y}px - ${size / 2}px)`,
                      width: size,
                      height: size,
                      animationDelay: `${Math.min(idx * 22, 460)}ms`,
                    }}
                  >
                    <div
                      className="animate-holiday-avatar-breathe h-full w-full"
                      style={{
                        animationDuration: `${breatheDuration.toFixed(2)}s`,
                        animationDelay: `${breatheDelay.toFixed(2)}s`,
                      }}
                    >
                      <Avatar
                        user={user}
                        size={size}
                        showStatus={false}
                        ringDeadline={false}
                        className="shadow-sm ring-2 ring-surface"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Centered greeting title & warm copy */}
          <div className="relative z-10 space-y-2.5">
            <DialogTitle className="text-[22px] sm:text-2xl font-extrabold tracking-tight text-ink leading-tight">
              {greeting.title}
            </DialogTitle>
            <DialogDescription className="mx-auto max-w-[340px] text-[13px] sm:text-sm leading-relaxed text-sub">
              {greeting.message}
              {workspaceLabel ? ` — Salam hangat dari keluarga ${workspaceLabel}.` : ""}
            </DialogDescription>
          </div>

          {/* Single crisp minimal pill CTA matching reference */}
          <button
            type="button"
            onClick={() => setOpen(false)}
            data-testid="holiday-greeting-dismiss-btn"
            className="relative z-10 mt-6 inline-flex h-10 items-center justify-center rounded-full bg-ink px-7 text-xs sm:text-[13px] font-semibold text-surface shadow-sm transition-opacity hover:opacity-90 cursor-pointer"
          >
            {greeting.cta}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
