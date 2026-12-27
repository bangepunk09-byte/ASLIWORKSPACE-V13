import { useCallback, useEffect, useMemo, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";
import { useApp } from "../context/AppContext";
import { Avatar } from "./common";
import SeasonalAmbientOverlay from "./SeasonalAmbientOverlay";
import {
  getActiveHolidayGreeting,
  markHolidayGreetingSeen,
  setProfileReminderDefer,
} from "../lib/holidayGreeting";

// 29 organic concentric circular slots (larger outer ring, medium middle, smaller core)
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

const EASE_OUT_EXPO = [0.22, 1, 0.36, 1];

const cardVariants = {
  hidden: {
    opacity: 0,
    scale: 0.9,
    y: 18,
  },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: {
      type: "spring",
      stiffness: 340,
      damping: 27,
      mass: 0.85,
    },
  },
  exit: (mode) =>
    mode === "portal"
      ? {
          opacity: 0,
          scale: 1.045,
          transition: { duration: 0.28, ease: EASE_OUT_EXPO },
        }
      : {
          opacity: 0,
          scale: 0.96,
          y: 10,
          transition: { duration: 0.2, ease: [0.4, 0, 1, 1] },
        },
};

const copyItemVariants = {
  hidden: { opacity: 0, y: 12 },
  visible: (delay = 0) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.42, delay, ease: EASE_OUT_EXPO },
  }),
  exit: (mode) => ({
    opacity: 0,
    y: mode === "portal" ? -6 : 6,
    transition: { duration: 0.16, ease: "easeIn" },
  }),
};

export default function HolidayGreetingModal({ mode = "light" }) {
  const { me, users, ws } = useApp();
  const prefersReducedMotion = useReducedMotion();
  const [greeting, setGreeting] = useState(null);
  const [open, setOpen] = useState(false);
  const [exitMode, setExitMode] = useState("close");

  const dismiss = useCallback((reason = "close") => {
    setExitMode(reason);
    setOpen(false);
  }, []);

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
      dist: Math.hypot(slot.x, slot.y),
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

      setExitMode("close");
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

  if (!greeting) return null;

  const workspaceLabel = String(ws?.name || "Workspace").trim();

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) dismiss("close");
      }}
    >
      <AnimatePresence
        custom={exitMode}
        onExitComplete={() => {
          if (!open) setGreeting(null);
        }}
      >
        {open && (
          <DialogPrimitive.Portal key="holiday-greeting-portal" forceMount>
            {/* Backdrop: soft fade + blur in, smooth lift out */}
            <DialogPrimitive.Overlay forceMount asChild>
              <motion.div
                className="fixed inset-0 z-50 bg-black/50 overscroll-none touch-none"
                initial={{ opacity: 0, backdropFilter: "blur(0px)" }}
                animate={{
                  opacity: 1,
                  backdropFilter: prefersReducedMotion ? "blur(0px)" : "blur(4px)",
                  transition: { duration: 0.34, ease: EASE_OUT_EXPO },
                }}
                exit={{
                  opacity: 0,
                  backdropFilter: "blur(0px)",
                  transition: {
                    duration: exitMode === "portal" ? 0.3 : 0.22,
                    ease: EASE_OUT_EXPO,
                  },
                }}
              />
            </DialogPrimitive.Overlay>

            {/* Centered modal wrapper kept separate from animated transform */}
            <DialogPrimitive.Content
              forceMount
              asChild
              onEscapeKeyDown={() => setExitMode("close")}
              onPointerDownOutside={() => setExitMode("close")}
            >
              <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-4 outline-none">
                <motion.div
                  data-testid="holiday-greeting-modal"
                  custom={exitMode}
                  variants={prefersReducedMotion ? undefined : cardVariants}
                  initial={prefersReducedMotion ? { opacity: 0 } : "hidden"}
                  animate={prefersReducedMotion ? { opacity: 1 } : "visible"}
                  exit={prefersReducedMotion ? { opacity: 0 } : "exit"}
                  className="pointer-events-auto relative w-full max-w-[460px] max-h-[90dvh] overflow-y-auto overflow-x-hidden overscroll-contain rounded-3xl border border-border bg-surface shadow-2xl outline-none"
                >
                  {/* Close button */}
                  <button
                    type="button"
                    onClick={() => dismiss("close")}
                    aria-label="Tutup"
                    className="absolute right-3 top-3 z-20 flex h-9 w-9 items-center justify-center rounded-full text-sub opacity-75 transition-colors hover:bg-surface2 hover:text-ink hover:opacity-100 focus:outline-none cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>

                  <div className="relative flex flex-col items-center px-6 pt-8 pb-7 text-center sm:px-8 sm:pt-9 sm:pb-8">
                    {/* Subtle seasonal particle backdrop behind the avatar sphere */}
                    <motion.div
                      aria-hidden="true"
                      initial={{ opacity: 0 }}
                      animate={{
                        opacity: 0.6,
                        transition: { duration: 0.6, delay: 0.25, ease: "easeOut" },
                      }}
                      exit={{ opacity: 0, transition: { duration: 0.18 } }}
                      className="pointer-events-none absolute inset-x-0 top-0 h-[310px] overflow-hidden"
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
                    </motion.div>

                    {/* Organic concentric circular workspace member avatar cluster */}
                    <div
                      className="relative z-10 mx-auto mb-5 flex items-center justify-center"
                      style={{ width: 312, height: 304 }}
                    >
                      <div className="relative h-full w-full scale-[0.86] sm:scale-100">
                        {clusterMembers.map(({ x, y, size, dist, user, idx }) => {
                          const breatheDuration = 3.2 + ((idx * 7) % 11) * 0.16;
                          const breatheDelay = -((idx * 0.43) % breatheDuration);
                          // Radial ripple delay from center core outward (0.09s -> ~0.39s)
                          const enterDelay = 0.09 + dist * 0.0023 + (idx % 3) * 0.012;
                          return (
                            <motion.div
                              key={`${user.user_id}_${idx}`}
                              style={{
                                position: "absolute",
                                left: `calc(50% + ${x}px - ${size / 2}px)`,
                                top: `calc(50% + ${y}px - ${size / 2}px)`,
                                width: size,
                                height: size,
                              }}
                              initial={
                                prefersReducedMotion
                                  ? { opacity: 0 }
                                  : {
                                      opacity: 0,
                                      scale: 0.2,
                                      x: -x * 0.28,
                                      y: -y * 0.28,
                                    }
                              }
                              animate={
                                prefersReducedMotion
                                  ? { opacity: 1 }
                                  : {
                                      opacity: 1,
                                      scale: 1,
                                      x: 0,
                                      y: 0,
                                      transition: {
                                        type: "spring",
                                        stiffness: 360,
                                        damping: 20,
                                        mass: 0.72,
                                        delay: enterDelay,
                                      },
                                    }
                              }
                              exit={
                                prefersReducedMotion
                                  ? { opacity: 0 }
                                  : exitMode === "portal"
                                    ? {
                                        opacity: 0,
                                        scale: 1.12,
                                        x: x * 0.12,
                                        y: y * 0.12,
                                        transition: {
                                          duration: 0.24,
                                          ease: EASE_OUT_EXPO,
                                        },
                                      }
                                    : {
                                        opacity: 0,
                                        scale: 0.82,
                                        x: -x * 0.1,
                                        y: -y * 0.1,
                                        transition: {
                                          duration: 0.18,
                                          ease: [0.4, 0, 1, 1],
                                        },
                                      }
                              }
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
                            </motion.div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Centered greeting title & warm copy with staggered entrance */}
                    <div className="relative z-10 space-y-2.5">
                      <motion.div
                        variants={prefersReducedMotion ? undefined : copyItemVariants}
                        initial={prefersReducedMotion ? { opacity: 0 } : "hidden"}
                        animate={prefersReducedMotion ? { opacity: 1 } : "visible"}
                        exit={prefersReducedMotion ? { opacity: 0 } : "exit"}
                        custom={0.28}
                      >
                        <DialogPrimitive.Title className="text-[22px] sm:text-2xl font-extrabold tracking-tight text-ink leading-tight">
                          {greeting.title}
                        </DialogPrimitive.Title>
                      </motion.div>

                      <motion.div
                        variants={prefersReducedMotion ? undefined : copyItemVariants}
                        initial={prefersReducedMotion ? { opacity: 0 } : "hidden"}
                        animate={prefersReducedMotion ? { opacity: 1 } : "visible"}
                        exit={prefersReducedMotion ? { opacity: 0 } : "exit"}
                        custom={0.36}
                      >
                        <DialogPrimitive.Description className="mx-auto max-w-[340px] text-[13px] sm:text-sm leading-relaxed text-sub">
                          {greeting.message}
                          {workspaceLabel ? ` — Salam hangat dari keluarga ${workspaceLabel}.` : ""}
                        </DialogPrimitive.Description>
                      </motion.div>
                    </div>

                    {/* Single crisp minimal pill CTA with tactile press feedback */}
                    <motion.button
                      type="button"
                      onClick={() => dismiss("portal")}
                      data-testid="holiday-greeting-dismiss-btn"
                      variants={prefersReducedMotion ? undefined : copyItemVariants}
                      initial={prefersReducedMotion ? { opacity: 0 } : "hidden"}
                      animate={prefersReducedMotion ? { opacity: 1 } : "visible"}
                      exit={prefersReducedMotion ? { opacity: 0 } : "exit"}
                      custom={0.44}
                      whileHover={prefersReducedMotion ? undefined : { scale: 1.035 }}
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                      className="relative z-10 mt-6 inline-flex h-10 items-center justify-center rounded-full bg-ink px-7 text-xs sm:text-[13px] font-semibold text-surface shadow-sm transition-shadow hover:shadow-md cursor-pointer"
                    >
                      {greeting.cta}
                    </motion.button>
                  </div>
                </motion.div>
              </div>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        )}
      </AnimatePresence>
    </DialogPrimitive.Root>
  );
}
