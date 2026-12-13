import { createElement, lazy } from "react";

export function isChunkLoadError(err) {
  const msg = String(err?.message || err || "");
  return (
    err?.name === "ChunkLoadError" ||
    /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|Expected a JavaScript|is not a valid JavaScript MIME type|text\/html|Unexpected token '<'|Loading (?:CSS )?chunk .* failed/i.test(
      msg
    )
  );
}

function canTriggerChunkReload(key) {
  if (typeof window === "undefined") return false;
  const now = Date.now();
  try {
    const retryKey = `chunk_retry_${key}`;
    if (sessionStorage.getItem(retryKey) === "1") return false;
    const lastTs = Number(sessionStorage.getItem("circle_chunk_reload_ts") || "0");
    if (now - lastTs < 4000) return false;
    sessionStorage.setItem(retryKey, "1");
    sessionStorage.setItem("circle_chunk_reload_ts", String(now));
    return true;
  } catch {
    const marker = `__chunk_reload_${key}__`;
    if (String(window.name || "").includes(marker)) return false;
    try {
      window.name = `${window.name || ""}${marker}`;
    } catch {}
    return true;
  }
}

export function clearChunkRetryFlags() {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem("circle_chunk_reload_ts");
    const keysToRemove = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith("chunk_retry_")) keysToRemove.push(k);
    }
    keysToRemove.forEach((k) => {
      try {
        sessionStorage.removeItem(k);
      } catch {}
    });
  } catch {}
}

export async function purgeStaleAppCaches() {
  try {
    if (typeof caches !== "undefined" && typeof caches.keys === "function") {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => /html-nav-cache|workbox-precache|vite-immutable-chunks/i.test(k))
          .map((k) => caches.delete(k).catch(() => false))
      );
    }
  } catch {}
  try {
    if (typeof navigator !== "undefined" && navigator.serviceWorker?.getRegistrations) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
    }
  } catch {}
}

export async function recoverFromChunkError(key = "chunk") {
  const isOnline = typeof navigator === "undefined" || navigator.onLine !== false;
  if (!isOnline || !canTriggerChunkReload(key)) return false;
  await purgeStaleAppCaches();
  if (typeof window !== "undefined") {
    if (typeof window.__asliHardReload === "function") {
      window.__asliHardReload(true);
    } else {
      window.location.reload();
    }
  }
  return true;
}

export function lazyWithRetry(loader, key = "chunk") {
  let currentLazy = null;

  const createLazy = () =>
    lazy(async () => {
      try {
        const mod = await loader();
        try {
          sessionStorage.removeItem(`chunk_retry_${key}`);
        } catch {}
        return mod;
      } catch (firstErr) {
        let lastErr = firstErr;
        // Retry twice with short backoff in case dev server or network briefly hiccuped
        for (const delayMs of [350, 850]) {
          await new Promise((r) => setTimeout(r, delayMs));
          try {
            const retryMod = await loader();
            try {
              sessionStorage.removeItem(`chunk_retry_${key}`);
            } catch {}
            return retryMod;
          } catch (retryErr) {
            lastErr = retryErr;
          }
        }
        // Reset lazy wrapper so future navigations retry freshly instead of hitting a permanently rejected React.lazy cache
        currentLazy = null;
        if (isChunkLoadError(lastErr) || isChunkLoadError(firstErr)) {
          const reloading = await recoverFromChunkError(key);
          if (reloading) {
            // Keep Suspense pending while browser completes the reload so ErrorBoundary never flashes
            return new Promise((_, reject) => {
              setTimeout(() => reject(lastErr), 8000);
            });
          }
        }
        throw lastErr;
      }
    });

  function RetryableLazy(props) {
    if (!currentLazy) {
      currentLazy = createLazy();
    }
    return createElement(currentLazy, props);
  }
  RetryableLazy.displayName = `LazyRetry(${key})`;
  return RetryableLazy;
}
