import { lazy } from "react";

export function isChunkLoadError(err) {
  const msg = String(err?.message || err || "");
  return (
    err?.name === "ChunkLoadError" ||
    /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i.test(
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
    if (now - lastTs < 30000) return false;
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
}

export function lazyWithRetry(loader, key = "chunk") {
  return lazy(async () => {
    try {
      const mod = await loader();
      try {
        sessionStorage.removeItem(`chunk_retry_${key}`);
      } catch {}
      return mod;
    } catch (firstErr) {
      if (isChunkLoadError(firstErr)) {
        await new Promise((r) => setTimeout(r, 250));
        try {
          const retryMod = await loader();
          try {
            sessionStorage.removeItem(`chunk_retry_${key}`);
          } catch {}
          return retryMod;
        } catch (secondErr) {
          const isOnline = typeof navigator === "undefined" || navigator.onLine !== false;
          if (isOnline && canTriggerChunkReload(key)) {
            await purgeStaleAppCaches();
            if (typeof window !== "undefined" && typeof window.__asliHardReload === "function") {
              window.__asliHardReload(true);
            } else {
              window.location.reload();
            }
            return new Promise((_, reject) => {
              setTimeout(() => reject(secondErr), 1200);
            });
          }
          throw secondErr;
        }
      }
      throw firstErr;
    }
  });
}
