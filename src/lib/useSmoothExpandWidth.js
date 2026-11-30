import { useCallback, useEffect, useRef, useState } from "react";

const COLLAPSED_MAX_PX = 1152; // 72rem (max-w-6xl)
const EXPAND_DURATION_MS = 380;

export function useSmoothExpandWidth(storageKey) {
  const containerRef = useRef(null);
  const timerRef = useRef(null);
  const [wideLayout, setWideLayout] = useState(() => {
    try {
      return localStorage.getItem(storageKey) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const toggleWideLayout = useCallback(() => {
    const el = containerRef.current;
    const nextWide = !wideLayout;

    try {
      localStorage.setItem(storageKey, nextWide ? "1" : "0");
    } catch {}

    if (!el) {
      setWideLayout(nextWide);
      return;
    }

    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const parentW = Math.round(el.parentElement?.clientWidth || window.innerWidth || COLLAPSED_MAX_PX);
    const currentW = Math.round(el.getBoundingClientRect().width || Math.min(COLLAPSED_MAX_PX, parentW));

    if (nextWide) {
      el.style.maxWidth = `${currentW}px`;
      void el.offsetWidth;
      setWideLayout(true);
      requestAnimationFrame(() => {
        if (!containerRef.current) return;
        containerRef.current.style.maxWidth = `${Math.max(currentW, parentW)}px`;
      });
    } else {
      el.style.maxWidth = `${currentW}px`;
      void el.offsetWidth;
      setWideLayout(false);
      requestAnimationFrame(() => {
        if (!containerRef.current) return;
        containerRef.current.style.maxWidth = `${Math.min(COLLAPSED_MAX_PX, parentW)}px`;
      });
    }

    const cleanup = () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (containerRef.current) {
        containerRef.current.style.maxWidth = "";
      }
    };

    const onEnd = (ev) => {
      if (ev.target === el && ev.propertyName === "max-width") {
        el.removeEventListener("transitionend", onEnd);
        cleanup();
      }
    };
    el.addEventListener("transitionend", onEnd);
    timerRef.current = setTimeout(() => {
      el.removeEventListener("transitionend", onEnd);
      cleanup();
    }, EXPAND_DURATION_MS + 60);
  }, [storageKey, wideLayout]);

  return { containerRef, wideLayout, toggleWideLayout };
}
