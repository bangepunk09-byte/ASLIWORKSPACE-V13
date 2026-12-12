import { startTransition, useCallback, useEffect, useRef, useState } from "react";

const COLLAPSED_MAX_PX = 1344; // 84rem (+16.7% wider than previous 72rem)
const EXPAND_DURATION_MS = 240;

export function readStoredWideLayout(storageKey, defaultWide = true) {
  try {
    const v = localStorage.getItem(storageKey);
    return v === null ? defaultWide : v === "1";
  } catch {
    return defaultWide;
  }
}

export function runSmoothExpandTransition({ el, storageKey, nextWide, timerRef }) {
  try {
    localStorage.setItem(storageKey, nextWide ? "1" : "0");
  } catch {}

  if (!el) return;

  if (timerRef?.current) {
    clearTimeout(timerRef.current);
    timerRef.current = null;
  }

  const parentW = Math.round(el.parentElement?.clientWidth || window.innerWidth || COLLAPSED_MAX_PX);
  const currentW = Math.round(el.getBoundingClientRect().width || Math.min(COLLAPSED_MAX_PX, parentW));
  const targetW = nextWide ? Math.max(currentW, parentW) : Math.min(COLLAPSED_MAX_PX, parentW);

  if (Math.abs(targetW - currentW) < 2) {
    el.dataset.wide = nextWide ? "true" : "false";
    el.style.maxWidth = "";
    delete el.dataset.resizing;
    return;
  }

  el.dataset.resizing = "true";
  el.style.maxWidth = `${currentW}px`;
  void el.offsetWidth;

  requestAnimationFrame(() => {
    if (!el.isConnected) return;
    el.dataset.wide = nextWide ? "true" : "false";
    el.style.maxWidth = `${targetW}px`;
  });

  const cleanup = () => {
    if (timerRef?.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (el.isConnected) {
      el.style.maxWidth = "";
      delete el.dataset.resizing;
    }
  };

  const onEnd = (ev) => {
    if (ev.target === el && ev.propertyName === "max-width") {
      el.removeEventListener("transitionend", onEnd);
      cleanup();
    }
  };
  el.addEventListener("transitionend", onEnd);
  if (timerRef) {
    timerRef.current = setTimeout(() => {
      el.removeEventListener("transitionend", onEnd);
      cleanup();
    }, EXPAND_DURATION_MS + 60);
  }
}

export function useSmoothExpandWidth(storageKey, defaultWide = true) {
  const containerRef = useRef(null);
  const timerRef = useRef(null);
  const [wideLayout, setWideLayout] = useState(() => readStoredWideLayout(storageKey, defaultWide));

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const toggleWideLayout = useCallback(() => {
    const nextWide = !wideLayout;
    runSmoothExpandTransition({
      el: containerRef.current,
      storageKey,
      nextWide,
      timerRef,
    });
    startTransition(() => {
      setWideLayout(nextWide);
    });
  }, [storageKey, wideLayout]);

  return { containerRef, wideLayout, toggleWideLayout };
}
