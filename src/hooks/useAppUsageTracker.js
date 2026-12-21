import { useEffect, useRef } from "react";
import { api, getAuthToken } from "../lib/api";
import { getActiveRoomSlug, roomStorageKey } from "../lib/roomContext";

const IDLE_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes without interaction pauses active timer
const NEW_OPEN_GAP_MS = 30 * 60 * 1000; // 30 minutes gap counts as a new app visit
const TICK_INTERVAL_MS = 5 * 1000;
const FLUSH_INTERVAL_SEC = 45;
const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;

function getJakartaMeta(nowMs = Date.now()) {
  const shifted = new Date(nowMs + JAKARTA_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const q = Math.floor((month - 1) / 3) + 1;
  const quarterKey = `${year}-Q${q}`;
  const ymd = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const weekdayIdx = (shifted.getUTCDay() + 6) % 7; // 0=Mon..6=Sun
  return { quarterKey, ymd, hour, weekdayIdx };
}

export function readLocalUsageStats(userId, quarterKey) {
  if (!userId || !quarterKey || typeof localStorage === "undefined") return null;
  try {
    const key = roomStorageKey(`wrapped_local_usage_v1_${String(userId).trim()}`);
    const parsed = JSON.parse(localStorage.getItem(key) || "{}");
    return parsed && typeof parsed === "object" ? parsed[quarterKey] || null : null;
  } catch {
    return null;
  }
}

function recordLocalUsageStats(userId, deltaSeconds, isNewOpen) {
  if (!userId || typeof localStorage === "undefined") return;
  try {
    const { quarterKey, ymd, hour, weekdayIdx } = getJakartaMeta();
    const key = roomStorageKey(`wrapped_local_usage_v1_${String(userId).trim()}`);
    const root = JSON.parse(localStorage.getItem(key) || "{}");
    const safeRoot = root && typeof root === "object" ? root : {};
    const cur = safeRoot[quarterKey] || {
      opens: 0,
      active_seconds: 0,
      active_days: [],
      hourly_buckets: new Array(24).fill(0),
      weekday_buckets: new Array(7).fill(0),
    };
    if (!Array.isArray(cur.hourly_buckets) || cur.hourly_buckets.length !== 24) {
      cur.hourly_buckets = new Array(24).fill(0);
    }
    if (!Array.isArray(cur.weekday_buckets) || cur.weekday_buckets.length !== 7) {
      cur.weekday_buckets = new Array(7).fill(0);
    }
    if (!Array.isArray(cur.active_days)) cur.active_days = [];

    if (isNewOpen) cur.opens = Number(cur.opens || 0) + 1;
    else if (Number(cur.opens || 0) === 0 && deltaSeconds > 0) cur.opens = 1;

    cur.active_seconds = Number(cur.active_seconds || 0) + deltaSeconds;
    if (!cur.active_days.includes(ymd)) {
      cur.active_days.push(ymd);
      if (cur.active_days.length > 120) cur.active_days = cur.active_days.slice(-120);
    }
    if (deltaSeconds > 0) {
      cur.hourly_buckets[hour] = (Number(cur.hourly_buckets[hour]) || 0) + deltaSeconds;
      cur.weekday_buckets[weekdayIdx] = (Number(cur.weekday_buckets[weekdayIdx]) || 0) + deltaSeconds;
    }
    cur.last_ping_at = new Date().toISOString();
    safeRoot[quarterKey] = cur;
    localStorage.setItem(key, JSON.stringify(safeRoot));
  } catch {}
}

/**
 * Silently tracks per-user app opens and active workspace seconds
 * while the browser tab is visible and the user is genuinely active.
 */
export function useAppUsageTracker(userId) {
  const pendingSecRef = useRef(0);
  const lastInteractionRef = useRef(Date.now());
  const lastTrackedUserRef = useRef(null);

  useEffect(() => {
    const uid = String(userId || "").trim();
    if (!uid) {
      pendingSecRef.current = 0;
      lastTrackedUserRef.current = null;
      return;
    }

    lastInteractionRef.current = Date.now();
    const room = getActiveRoomSlug() || "asli-workspace";
    const openKey = roomStorageKey(`wrapped_last_open_ts_${uid}`, room);

    const flushPing = ({ isNewOpen = false, useKeepalive = false } = {}) => {
      const delta = Math.max(0, Math.min(300, Math.round(pendingSecRef.current)));
      if (!isNewOpen && delta <= 0) return;
      pendingSecRef.current = 0;

      // Always persist compact local per-user mirror so Wrapped works seamlessly even offline
      recordLocalUsageStats(uid, delta, isNewOpen);

      const payload = {
        delta_seconds: delta,
        is_new_open: isNewOpen,
      };

      if (useKeepalive && typeof fetch === "function") {
        try {
          const token = getAuthToken();
          const headers = {
            "Content-Type": "application/json",
            "x-user-id": uid,
            "X-Workspace-Room": room,
          };
          if (token) headers.Authorization = `Bearer ${token}`;
          void fetch("/api/wrapped/usage-ping", {
            method: "POST",
            headers,
            body: JSON.stringify(payload),
            keepalive: true,
          }).catch(() => {});
        } catch {}
        return;
      }

      api.post("/wrapped/usage-ping", payload).catch(() => {});
    };

    // Record a new app open once per visit (30-min dedupe window per user)
    let shouldCountOpen = false;
    try {
      const prevTs = Number(sessionStorage.getItem(openKey) || 0);
      if (!prevTs || Date.now() - prevTs >= NEW_OPEN_GAP_MS) {
        shouldCountOpen = true;
        sessionStorage.setItem(openKey, String(Date.now()));
      }
    } catch {
      if (lastTrackedUserRef.current !== uid) {
        shouldCountOpen = true;
      }
    }
    lastTrackedUserRef.current = uid;

    if (shouldCountOpen) {
      flushPing({ isNewOpen: true });
    }

    let lastMoveStamp = 0;
    const markInteraction = () => {
      lastInteractionRef.current = Date.now();
    };
    const markMouseMove = () => {
      const now = Date.now();
      if (now - lastMoveStamp >= 3000) {
        lastMoveStamp = now;
        lastInteractionRef.current = now;
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flushPing({ useKeepalive: true });
      } else {
        lastInteractionRef.current = Date.now();
        try {
          const prevTs = Number(sessionStorage.getItem(openKey) || 0);
          if (!prevTs || Date.now() - prevTs >= NEW_OPEN_GAP_MS) {
            sessionStorage.setItem(openKey, String(Date.now()));
            flushPing({ isNewOpen: true });
          }
        } catch {}
      }
    };

    const onPageHide = () => {
      flushPing({ useKeepalive: true });
    };

    window.addEventListener("pointerdown", markInteraction, { passive: true });
    window.addEventListener("mousemove", markMouseMove, { passive: true });
    window.addEventListener("keydown", markInteraction, { passive: true });
    window.addEventListener("scroll", markInteraction, { passive: true });
    window.addEventListener("touchstart", markInteraction, { passive: true });
    window.addEventListener("focus", markInteraction, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);

    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastInteractionRef.current > IDLE_TIMEOUT_MS) return;
      pendingSecRef.current += TICK_INTERVAL_MS / 1000;
      if (pendingSecRef.current >= FLUSH_INTERVAL_SEC) {
        flushPing();
      }
    }, TICK_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pointerdown", markInteraction);
      window.removeEventListener("mousemove", markMouseMove);
      window.removeEventListener("keydown", markInteraction);
      window.removeEventListener("scroll", markInteraction);
      window.removeEventListener("touchstart", markInteraction);
      window.removeEventListener("focus", markInteraction);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
      flushPing({ useKeepalive: true });
    };
  }, [userId]);
}
