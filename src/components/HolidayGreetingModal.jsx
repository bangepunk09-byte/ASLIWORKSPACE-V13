import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { motion, useReducedMotion } from "framer-motion";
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
const EASE_SILK = [0.32, 0.72, 0, 1];

const CARD_ENTER_SPRING = {
  type: "spring",
  stiffness: 320,
  damping: 26,
  mass: 0.85,
};

/**
 * Lightweight 60fps Canvas fireworks + farewell confetti sparkle overlay.
 * - On mount: launches staggered fireworks shells around the greeting card for ~2 seconds.
 * - On exitBurstToken change: fires a joyful confetti & gold sparkle burst from exitOrigin.
 */
function GreetingFireworks({ palette = [], exitBurstToken = 0, exitOrigin = null }) {
  const canvasRef = useRef(null);
  const stateRef = useRef({
    rockets: [],
    sparks: [],
    confetti: [],
    flashes: [],
    rafId: 0,
    lastTs: 0,
    timers: [],
    colors: [],
  });

  const colors = useMemo(() => {
    const base = Array.isArray(palette) ? palette.filter(Boolean) : [];
    const safe = base.length > 0 ? base : ["#FF5364", "#F59E0B", "#3B82F6", "#10B981"];
    return [...new Set([...safe, "#FDE68A", "#FFFFFF"])];
  }, [palette]);

  useEffect(() => {
    stateRef.current.colors = colors;
  }, [colors]);

  const ensureLoop = useCallback(() => {
    const st = stateRef.current;
    if (st.rafId) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const spawnBurst = (cx, cy, mainColor, scale = 1) => {
      const activeColors = stateRef.current.colors;
      const secondaryColor = activeColors[Math.floor(Math.random() * activeColors.length)] || "#FDE68A";
      // Soft glowing flash ring at detonation center
      st.flashes.push({
        x: cx,
        y: cy,
        radius: 6 * scale,
        maxRadius: 68 * scale,
        life: 0,
        maxLife: 0.28,
        color: mainColor,
      });

      const count = Math.round((30 + Math.random() * 10) * scale);
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.14;
        const speed = (105 + Math.random() * 135) * scale;
        st.sparks.push({
          x: cx,
          y: cy,
          prevX: cx,
          prevY: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          color: i % 5 === 0 ? "#FFFFFF" : i % 3 === 0 ? secondaryColor : mainColor,
          size: (1.8 + Math.random() * 1.9) * scale,
          life: 0,
          maxLife: 0.58 + Math.random() * 0.34,
          drag: 0.945,
          gravity: 120,
        });
      }

      // Inner shimmer ring for layered firework depth
      const innerCount = Math.round(12 * scale);
      for (let i = 0; i < innerCount; i++) {
        const angle = (Math.PI * 2 * i) / innerCount + Math.random() * 0.25;
        const speed = (46 + Math.random() * 44) * scale;
        st.sparks.push({
          x: cx,
          y: cy,
          prevX: cx,
          prevY: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          color: "#FDE68A",
          size: (1.4 + Math.random() * 1.2) * scale,
          life: 0,
          maxLife: 0.42 + Math.random() * 0.24,
          drag: 0.93,
          gravity: 85,
        });
      }
    };

    st.spawnBurst = spawnBurst;

    const tick = (ts) => {
      resize();
      const w = window.innerWidth;
      const h = window.innerHeight;
      const dt = st.lastTs ? Math.min(0.05, (ts - st.lastTs) / 1000) : 0.016;
      st.lastTs = ts;

      ctx.clearRect(0, 0, w, h);

      // Rockets rising to target detonation height
      for (let i = st.rockets.length - 1; i >= 0; i--) {
        const r = st.rockets[i];
        r.prevX = r.x;
        r.prevY = r.y;
        r.life += dt;
        const t = Math.min(1, r.life / r.duration);
        const eased = 1 - Math.pow(1 - t, 2.4);
        r.x = r.startX + (r.targetX - r.startX) * eased;
        r.y = r.startY + (r.targetY - r.startY) * eased;

        ctx.save();
        ctx.strokeStyle = r.color;
        ctx.globalAlpha = Math.max(0.2, 1 - t * 0.35);
        ctx.lineWidth = 2.6;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(r.prevX, r.prevY);
        ctx.lineTo(r.x, r.y);
        ctx.stroke();

        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(r.x, r.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (t >= 1) {
          spawnBurst(r.targetX, r.targetY, r.color, r.scale);
          st.rockets.splice(i, 1);
        }
      }

      // Soft radial burst flash halos
      for (let i = st.flashes.length - 1; i >= 0; i--) {
        const f = st.flashes[i];
        f.life += dt;
        const p = f.life / f.maxLife;
        if (p >= 1) {
          st.flashes.splice(i, 1);
          continue;
        }
        const rad = f.radius + (f.maxRadius - f.radius) * (1 - Math.pow(1 - p, 2));
        const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, rad);
        grad.addColorStop(0, f.color);
        grad.addColorStop(1, "rgba(255,255,255,0)");
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.38;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(f.x, f.y, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Firework spark trails
      for (let i = st.sparks.length - 1; i >= 0; i--) {
        const s = st.sparks[i];
        s.life += dt;
        const p = s.life / s.maxLife;
        if (p >= 1) {
          st.sparks.splice(i, 1);
          continue;
        }
        s.prevX = s.x;
        s.prevY = s.y;
        const dragStep = Math.pow(s.drag, dt * 60);
        s.vx *= dragStep;
        s.vy = s.vy * dragStep + s.gravity * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;

        const twinkle = p > 0.65 ? 0.65 + 0.35 * Math.sin(ts * 0.045 + i * 2.1) : 1;
        const alpha = Math.max(0, (1 - Math.pow(p, 1.55)) * twinkle);

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = Math.max(0.8, s.size * (1 - p * 0.55));
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(s.prevX, s.prevY);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();

        ctx.fillStyle = "#FFFFFF";
        ctx.globalAlpha = alpha * 0.85;
        ctx.beginPath();
        ctx.arc(s.x, s.y, Math.max(0.7, s.size * 0.42 * (1 - p * 0.5)), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Farewell confetti & sparkle ribbons (triggered on CTA dismiss)
      for (let i = st.confetti.length - 1; i >= 0; i--) {
        const c = st.confetti[i];
        c.life += dt;
        const p = c.life / c.maxLife;
        if (p >= 1) {
          st.confetti.splice(i, 1);
          continue;
        }
        const dragStep = Math.pow(c.drag, dt * 60);
        c.vx *= dragStep;
        c.vy = c.vy * dragStep + c.gravity * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.rot += c.vRot * dt;

        const alpha = p < 0.7 ? 1 : Math.max(0, 1 - (p - 0.7) / 0.3);
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = c.color;
        if (c.shape === "dot") {
          ctx.beginPath();
          ctx.arc(0, 0, c.w * 0.5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h * Math.cos(c.rot * 2.2));
        }
        ctx.restore();
      }

      if (
        st.rockets.length > 0 ||
        st.sparks.length > 0 ||
        st.confetti.length > 0 ||
        st.flashes.length > 0
      ) {
        st.rafId = requestAnimationFrame(tick);
      } else {
        st.rafId = 0;
        st.lastTs = 0;
      }
    };

    st.rafId = requestAnimationFrame(tick);
  }, []);

  // Entrance fireworks show (~2 seconds total)
  useEffect(() => {
    const st = stateRef.current;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cardHalfW = Math.min(230, w * 0.38);

    // 6 balanced celebratory shells framing the popup edges (left, right, upper corners)
    const schedule = [
      { delay: 40, x: Math.max(60, w * 0.5 - cardHalfW - Math.min(110, w * 0.12)), y: Math.max(95, h * 0.25), scale: 1.08, rise: 150 },
      { delay: 190, x: Math.min(w - 60, w * 0.5 + cardHalfW + Math.min(115, w * 0.12)), y: Math.max(90, h * 0.22), scale: 1.12, rise: 160 },
      { delay: 460, x: Math.max(70, w * 0.5 - cardHalfW * 0.72), y: Math.max(75, h * 0.14), scale: 0.92, rise: 110 },
      { delay: 690, x: Math.min(w - 70, w * 0.5 + cardHalfW * 0.78), y: Math.max(80, h * 0.16), scale: 0.96, rise: 115 },
      { delay: 930, x: Math.max(55, w * 0.5 - cardHalfW - Math.min(90, w * 0.08)), y: Math.min(h - 140, h * 0.48), scale: 0.95, rise: 130 },
      { delay: 1120, x: Math.min(w - 55, w * 0.5 + cardHalfW + Math.min(90, w * 0.08)), y: Math.min(h - 150, h * 0.45), scale: 1.0, rise: 135 },
    ];

    const timers = schedule.map((shot, idx) =>
      window.setTimeout(() => {
        const activeColors = stateRef.current.colors;
        const color = activeColors[idx % Math.max(1, activeColors.length - 1)] || "#FDE68A";
        st.rockets.push({
          startX: shot.x + (Math.random() - 0.5) * 32,
          startY: shot.y + shot.rise,
          prevX: shot.x,
          prevY: shot.y + shot.rise,
          x: shot.x,
          y: shot.y + shot.rise,
          targetX: shot.x,
          targetY: shot.y,
          life: 0,
          duration: 0.24,
          color,
          scale: shot.scale,
        });
        ensureLoop();
      }, shot.delay)
    );

    st.timers = timers;
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      if (st.rafId) {
        cancelAnimationFrame(st.rafId);
        st.rafId = 0;
        st.lastTs = 0;
      }
      st.rockets = [];
      st.sparks = [];
      st.confetti = [];
      st.flashes = [];
    };
  }, [ensureLoop]);

  // Joyful farewell sparkle & confetti fountain when clicking CTA button
  useEffect(() => {
    if (!exitBurstToken) return;
    const st = stateRef.current;
    const ox = exitOrigin?.x ?? window.innerWidth * 0.5;
    const oy = exitOrigin?.y ?? window.innerHeight * 0.58;
    const activeColors = st.colors;

    for (let i = 0; i < 42; i++) {
      const spreadAngle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.45;
      const speed = 150 + Math.random() * 290;
      st.confetti.push({
        x: ox + (Math.random() - 0.5) * 34,
        y: oy + (Math.random() - 0.5) * 10,
        vx: Math.cos(spreadAngle) * speed,
        vy: Math.sin(spreadAngle) * speed - 40,
        color: activeColors[i % activeColors.length] || "#FDE68A",
        w: 5 + Math.random() * 5,
        h: 7 + Math.random() * 5,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 11,
        drag: 0.96,
        gravity: 340,
        life: 0,
        maxLife: 0.72 + Math.random() * 0.36,
        shape: i % 4 === 0 ? "dot" : "rect",
      });
    }

    // Subtle soft gold sparkle ring right from the button
    for (let i = 0; i < 18; i++) {
      const angle = (Math.PI * 2 * i) / 18 + Math.random() * 0.2;
      const speed = 75 + Math.random() * 115;
      st.sparks.push({
        x: ox,
        y: oy,
        prevX: ox,
        prevY: oy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        color: i % 2 === 0 ? "#FDE68A" : "#FFFFFF",
        size: 2.1,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.22,
        drag: 0.94,
        gravity: 65,
      });
    }

    ensureLoop();
  }, [exitBurstToken, exitOrigin, ensureLoop]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[53]"
    />
  );
}

export default function HolidayGreetingModal({ mode = "light" }) {
  const { me, users, ws } = useApp();
  const prefersReducedMotion = useReducedMotion();
  const [greeting, setGreeting] = useState(null);
  const [open, setOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [exitMode, setExitMode] = useState("close");
  const [exitBurstToken, setExitBurstToken] = useState(0);
  const [exitOrigin, setExitOrigin] = useState(null);
  const closeTimerRef = useRef(0);
  const ctaBtnRef = useRef(null);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = 0;
    }
  }, []);

  const dismiss = useCallback(
    (reason = "close", event = null) => {
      if (isClosing) return;
      clearCloseTimer();
      setExitMode(reason);
      setIsClosing(true);

      if (reason === "portal" && !prefersReducedMotion) {
        const target = event?.currentTarget || ctaBtnRef.current;
        if (target && typeof target.getBoundingClientRect === "function") {
          const rect = target.getBoundingClientRect();
          setExitOrigin({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
        } else {
          setExitOrigin({ x: window.innerWidth / 2, y: window.innerHeight * 0.58 });
        }
        setExitBurstToken((t) => t + 1);
      }

      // Let the modal glide out smoothly (and for CTA, allow the farewell confetti shower to finish drifting)
      const waitMs = prefersReducedMotion ? 180 : reason === "portal" ? 1050 : 540;
      closeTimerRef.current = window.setTimeout(() => {
        setOpen(false);
        setIsClosing(false);
        setGreeting(null);
        setExitBurstToken(0);
      }, waitMs);
    },
    [isClosing, clearCloseTimer, prefersReducedMotion]
  );

  useEffect(() => () => clearCloseTimer(), [clearCloseTimer]);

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
      clearCloseTimer();
      setOpen(false);
      setIsClosing(false);
      setGreeting(null);
      return;
    }

    const active = getActiveHolidayGreeting(me);
    if (!active) return;

    // Slight smooth delay on laptop open so workspace paints before greeting appears
    const timer = window.setTimeout(() => {
      const recheck = getActiveHolidayGreeting(me);
      if (!recheck) return;

      clearCloseTimer();
      setExitMode("close");
      setIsClosing(false);
      setExitBurstToken(0);
      setGreeting(recheck);
      setOpen(true);

      // Persist one-time view immediately (unless URL ?holiday= preview override)
      // and defer ProfileCompletionReminderModal by 6 hours so popups never collide.
      if (!recheck.isOverridePreview) {
        markHolidayGreetingSeen(me.user_id, recheck.theme.id, recheck.targetYear);
      }
      setProfileReminderDefer(me.user_id);
    }, 650);

    return () => window.clearTimeout(timer);
  }, [me?.user_id, me?.join_date, me?.is_bot, me?.role, me?.is_demo, me?.status, clearCloseTimer]);

  if (!open || !greeting) return null;

  const workspaceLabel = String(ws?.name || "Workspace").trim();
  const fireworksPalette =
    mode === "dark" ? greeting.theme?.paletteDark : greeting.theme?.paletteLight;

  return (
    <DialogPrimitive.Root
      open={open && !isClosing}
      onOpenChange={(next) => {
        if (!next) dismiss("close");
      }}
    >
      <DialogPrimitive.Portal forceMount>
        {/* Backdrop: static backdrop-blur + pure GPU opacity fade so exit is silky smooth */}
        <DialogPrimitive.Overlay forceMount asChild>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{
              opacity: isClosing ? 0 : 1,
              transition: isClosing
                ? {
                    duration: exitMode === "portal" ? 0.52 : 0.42,
                    delay: exitMode === "portal" ? 0.06 : 0.02,
                    ease: EASE_SILK,
                  }
                : { duration: 0.36, ease: EASE_OUT_EXPO },
            }}
            className={`fixed inset-0 z-50 bg-black/48 backdrop-blur-[5px] overscroll-none touch-none ${
              isClosing ? "pointer-events-none" : ""
            }`}
          />
        </DialogPrimitive.Overlay>

        {/* Celebratory 2s Fireworks on open + farewell sparkle fountain on CTA dismiss */}
        {!prefersReducedMotion && (
          <GreetingFireworks
            palette={fireworksPalette}
            exitBurstToken={exitBurstToken}
            exitOrigin={exitOrigin}
          />
        )}

        {/* Centered modal wrapper kept separate from animated transform */}
        <DialogPrimitive.Content
          forceMount
          asChild
          onEscapeKeyDown={(e) => {
            e.preventDefault();
            dismiss("close");
          }}
          onPointerDownOutside={(e) => {
            e.preventDefault();
            dismiss("close");
          }}
        >
          <div className="pointer-events-none fixed inset-0 z-[52] flex items-center justify-center p-4 outline-none">
            <motion.div
              data-testid="holiday-greeting-modal"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: 18 }}
              animate={
                isClosing
                  ? prefersReducedMotion
                    ? { opacity: 0, transition: { duration: 0.16 } }
                    : exitMode === "portal"
                      ? {
                          opacity: 0,
                          scale: 0.955,
                          y: -18,
                          transition: { duration: 0.46, delay: 0.08, ease: EASE_SILK },
                        }
                      : {
                          opacity: 0,
                          scale: 0.96,
                          y: 16,
                          transition: { duration: 0.38, ease: EASE_SILK },
                        }
                  : { opacity: 1, scale: 1, y: 0, transition: CARD_ENTER_SPRING }
              }
              className={`relative w-full max-w-[460px] max-h-[90dvh] overflow-y-auto overflow-x-hidden overscroll-contain rounded-3xl border border-border bg-surface shadow-2xl outline-none ${
                isClosing ? "pointer-events-none" : "pointer-events-auto"
              }`}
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
                    opacity: isClosing ? 0 : 0.6,
                    transition: isClosing
                      ? { duration: 0.28, ease: "easeOut" }
                      : { duration: 0.6, delay: 0.24, ease: "easeOut" },
                  }}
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
                      const enterDelay = 0.09 + dist * 0.0023 + (idx % 3) * 0.012;
                      const exitDelay = (dist / 160) * 0.09;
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
                              : { opacity: 0, scale: 0.22, x: -x * 0.26, y: -y * 0.26 }
                          }
                          animate={
                            isClosing
                              ? prefersReducedMotion
                                ? { opacity: 0, transition: { duration: 0.16 } }
                                : exitMode === "portal"
                                  ? {
                                      opacity: 0,
                                      scale: 0.88,
                                      x: x * 0.08,
                                      y: y * 0.08 - 10,
                                      transition: {
                                        duration: 0.34,
                                        delay: exitDelay,
                                        ease: EASE_SILK,
                                      },
                                    }
                                  : {
                                      opacity: 0,
                                      scale: 0.9,
                                      y: 8,
                                      transition: {
                                        duration: 0.28,
                                        delay: exitDelay * 0.7,
                                        ease: EASE_SILK,
                                      },
                                    }
                              : prefersReducedMotion
                                ? { opacity: 1, transition: { duration: 0.2 } }
                                : {
                                    opacity: 1,
                                    scale: 1,
                                    x: 0,
                                    y: 0,
                                    transition: {
                                      type: "spring",
                                      stiffness: 350,
                                      damping: 21,
                                      mass: 0.74,
                                      delay: enterDelay,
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

                {/* Centered greeting title & warm copy with staggered silky enter/exit */}
                <div className="relative z-10 space-y-2.5">
                  <motion.div
                    initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
                    animate={
                      isClosing
                        ? { opacity: 0, y: exitMode === "portal" ? -8 : 8, transition: { duration: 0.24, ease: EASE_SILK } }
                        : { opacity: 1, y: 0, transition: { duration: 0.42, delay: 0.28, ease: EASE_OUT_EXPO } }
                    }
                  >
                    <DialogPrimitive.Title className="text-[22px] sm:text-2xl font-extrabold tracking-tight text-ink leading-tight">
                      {greeting.title}
                    </DialogPrimitive.Title>
                  </motion.div>

                  <motion.div
                    initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
                    animate={
                      isClosing
                        ? { opacity: 0, y: exitMode === "portal" ? -6 : 8, transition: { duration: 0.22, delay: 0.02, ease: EASE_SILK } }
                        : { opacity: 1, y: 0, transition: { duration: 0.42, delay: 0.36, ease: EASE_OUT_EXPO } }
                    }
                  >
                    <DialogPrimitive.Description className="mx-auto max-w-[340px] text-[13px] sm:text-sm leading-relaxed text-sub">
                      {greeting.message}
                      {workspaceLabel ? ` — Salam hangat dari keluarga ${workspaceLabel}.` : ""}
                    </DialogPrimitive.Description>
                  </motion.div>
                </div>

                {/* Single crisp minimal pill CTA with tactile press feedback */}
                <motion.button
                  ref={ctaBtnRef}
                  type="button"
                  onClick={(e) => dismiss("portal", e)}
                  data-testid="holiday-greeting-dismiss-btn"
                  initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
                  animate={
                    isClosing
                      ? {
                          opacity: 0,
                          scale: exitMode === "portal" ? 0.94 : 0.97,
                          y: exitMode === "portal" ? -4 : 6,
                          transition: { duration: 0.22, ease: EASE_SILK },
                        }
                      : {
                          opacity: 1,
                          scale: 1,
                          y: 0,
                          transition: { duration: 0.42, delay: 0.44, ease: EASE_OUT_EXPO },
                        }
                  }
                  whileHover={prefersReducedMotion || isClosing ? undefined : { scale: 1.035 }}
                  whileTap={prefersReducedMotion || isClosing ? undefined : { scale: 0.95 }}
                  className="relative z-10 mt-6 inline-flex h-10 items-center justify-center rounded-full bg-ink px-7 text-xs sm:text-[13px] font-semibold text-surface shadow-sm transition-shadow hover:shadow-md cursor-pointer"
                >
                  {greeting.cta}
                </motion.button>
              </div>
            </motion.div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
