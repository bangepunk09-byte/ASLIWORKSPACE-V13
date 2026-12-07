import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  clearDraft,
  flushDraft,
  getDraftActiveUserId,
  listDraftsByPrefix,
  readDraft,
  scheduleDraftWrite,
  subscribeDraftChanges,
  writeDraftNow,
} from "../lib/draftStorage";
import { getActiveRoomSlug } from "../lib/roomContext";

function stableSerialize(val) {
  try {
    return JSON.stringify(val ?? null);
  } catch {
    return String(val ?? "");
  }
}

function formatChatDraftSummary(record) {
  if (!record) return null;
  const rawText = typeof record.value === "string" ? record.value : String(record.value?.text || "");
  const cleanText = rawText.replace(/\s+/g, " ").trim();
  const fileCount = Array.isArray(record.meta?.files)
    ? record.meta.files.filter((f) => f && f.id && !f.uploading).length
    : 0;
  let previewText = cleanText;
  if (!previewText && fileCount > 0) {
    previewText = fileCount > 1 ? `[${fileCount} Lampiran]` : `[Lampiran]`;
  }
  if (!previewText) return null;
  return {
    text: rawText,
    previewText,
    fileCount,
    hasReply: Boolean(record.meta?.reply?.id),
    updatedAt: record.updatedAt || Date.now(),
  };
}

/**
 * Subscribe to live chat drafts map (convId -> summary) for the current room & account.
 */
export function useChatDraftMap(userId, roomSlug) {
  const effectiveRoom = roomSlug || getActiveRoomSlug();
  const effectiveUserId = userId || getDraftActiveUserId();

  const buildMap = useCallback(() => {
    const out = new Map();
    if (!effectiveUserId) return out;
    const raw = listDraftsByPrefix("chat:", { userId: effectiveUserId, roomSlug: effectiveRoom });
    for (const [scopeKey, record] of raw.entries()) {
      const convId = scopeKey.slice("chat:".length);
      if (!convId) continue;
      const summary = formatChatDraftSummary(record);
      if (summary) out.set(convId, summary);
    }
    return out;
  }, [effectiveUserId, effectiveRoom]);

  const [draftMap, setDraftMap] = useState(() => buildMap());

  useEffect(() => {
    setDraftMap(buildMap());
  }, [buildMap]);

  useEffect(() => {
    return subscribeDraftChanges((detail) => {
      if (!detail) return;
      if (detail.type === "user-changed") {
        setDraftMap(buildMap());
        return;
      }
      if (detail.roomSlug && detail.roomSlug !== effectiveRoom) return;
      if (detail.userId && effectiveUserId && detail.userId !== effectiveUserId) return;
      if (!String(detail.scopeKey || "").startsWith("chat:")) return;
      const convId = String(detail.scopeKey).slice("chat:".length);
      if (!convId) return;
      setDraftMap((prev) => {
        const next = new Map(prev);
        const summary = formatChatDraftSummary(detail.record);
        if (summary) next.set(convId, summary);
        else next.delete(convId);
        return next;
      });
    });
  }, [effectiveRoom, effectiveUserId, buildMap]);

  return draftMap;
}

/**
 * Declarative auto-draft persistence for controlled state (composers, rich editors, multi-field forms).
 * Handles scope switches cleanly without leaking the previous scope's state into the new scope.
 */
export function useDraftPersistence({
  scopeKey,
  userId,
  value,
  meta = null,
  enabled = true,
  delayMs = 280,
  onRestore,
  baselineValue,
  isDirty,
}) {
  const effectiveUserId = userId || getDraftActiveUserId();
  const compositeId = enabled && scopeKey && effectiveUserId ? `${effectiveUserId}::${scopeKey}` : null;

  const latestRef = useRef({ scopeKey, userId: effectiveUserId, value, meta, enabled, dirty: true });
  const onRestoreRef = useRef(onRestore);
  onRestoreRef.current = onRestore;

  const activeCompositeRef = useRef(null);
  const lastSaveCompositeRef = useRef(null);
  const lastSavedDigestRef = useRef("");
  const lastBaselineDigestRef = useRef(baselineValue !== undefined ? stableSerialize(baselineValue) : "");
  const suppressedDigestRef = useRef(null);

  const computedDirty = typeof isDirty === "function"
    ? Boolean(isDirty(value, baselineValue))
    : baselineValue !== undefined
    ? stableSerialize(value) !== stableSerialize(baselineValue)
    : true;

  latestRef.current = {
    scopeKey,
    userId: effectiveUserId,
    value,
    meta,
    enabled,
    dirty: computedDirty,
  };

  // On scope switch or mount: flush previous scope, then read & restore new scope synchronously before paint.
  useLayoutEffect(() => {
    const prevComposite = activeCompositeRef.current;
    if (prevComposite && prevComposite !== compositeId) {
      const idx = prevComposite.indexOf("::");
      if (idx > 0) {
        const prevUid = prevComposite.slice(0, idx);
        const prevScope = prevComposite.slice(idx + 2);
        flushDraft(prevScope, { userId: prevUid });
      }
    }

    activeCompositeRef.current = compositeId;
    suppressedDigestRef.current = null;
    lastBaselineDigestRef.current = baselineValue !== undefined ? stableSerialize(baselineValue) : "";
    if (!compositeId) {
      lastSaveCompositeRef.current = null;
      lastSavedDigestRef.current = "";
      return;
    }

    const saved = readDraft(scopeKey, { userId: effectiveUserId });
    if (saved) {
      lastSavedDigestRef.current = stableSerialize({ value: saved.value, meta: saved.meta || null });
      onRestoreRef.current?.(saved);
    } else {
      lastSavedDigestRef.current = "";
      onRestoreRef.current?.(null);
    }
  }, [compositeId, scopeKey, effectiveUserId]); // eslint-disable-line

  // Flush on unmount
  useEffect(() => {
    return () => {
      const cur = latestRef.current;
      if (cur.enabled && cur.scopeKey && cur.userId && cur.dirty) {
        const curDigest = stableSerialize({ value: cur.value, meta: cur.meta || null });
        if (suppressedDigestRef.current !== curDigest) {
          flushDraft(cur.scopeKey, { userId: cur.userId });
        }
      }
    };
  }, []);

  // Persist changes only after scope hydration has settled
  useEffect(() => {
    if (!compositeId) {
      lastSaveCompositeRef.current = null;
      lastBaselineDigestRef.current = "";
      lastSavedDigestRef.current = "";
      return;
    }
    if (lastSaveCompositeRef.current !== compositeId) {
      lastSaveCompositeRef.current = compositeId;
      lastBaselineDigestRef.current = baselineValue !== undefined ? stableSerialize(baselineValue) : "";
      return;
    }
    const nextBaseDigest = baselineValue !== undefined ? stableSerialize(baselineValue) : "";
    if (baselineValue !== undefined && nextBaseDigest !== lastBaselineDigestRef.current) {
      lastBaselineDigestRef.current = nextBaseDigest;
      return;
    }
    if (!computedDirty) {
      suppressedDigestRef.current = null;
      clearDraft(scopeKey, { userId: effectiveUserId });
      lastSavedDigestRef.current = "";
      return;
    }
    const digest = stableSerialize({ value, meta: meta || null });
    if (suppressedDigestRef.current !== null) {
      if (digest === suppressedDigestRef.current) return;
      suppressedDigestRef.current = null;
    }
    if (digest === lastSavedDigestRef.current) return;
    lastSavedDigestRef.current = digest;
    scheduleDraftWrite(scopeKey, { value, meta }, { userId: effectiveUserId, delayMs });
  }, [compositeId, scopeKey, effectiveUserId, value, meta, baselineValue, computedDirty, delayMs]);

  const clearCurrentDraft = useCallback(() => {
    const cur = latestRef.current;
    suppressedDigestRef.current = cur?.dirty
      ? stableSerialize({ value: cur.value, meta: cur.meta || null })
      : null;
    lastSavedDigestRef.current = "";
    if (scopeKey && effectiveUserId) {
      clearDraft(scopeKey, { userId: effectiveUserId });
    }
  }, [scopeKey, effectiveUserId]);

  const saveCurrentDraftNow = useCallback(() => {
    if (!enabled || !scopeKey || !effectiveUserId) return;
    const cur = latestRef.current;
    if (!cur.dirty) {
      clearDraft(scopeKey, { userId: effectiveUserId });
      return;
    }
    suppressedDigestRef.current = null;
    writeDraftNow(scopeKey, { value: cur.value, meta: cur.meta }, { userId: effectiveUserId });
  }, [enabled, scopeKey, effectiveUserId]);

  return {
    clearDraft: clearCurrentDraft,
    saveDraftNow: saveCurrentDraftNow,
    hasRestoredDraft: Boolean(compositeId && readDraft(scopeKey, { userId: effectiveUserId })),
  };
}

/**
 * Simple drop-in state hook replacing `useState(initialValue)` for standalone text inputs/textareas.
 */
export function useDraftText(scopeKey, initialValue = "", { userId, enabled = true, baselineValue, delayMs = 280 } = {}) {
  const effectiveUserId = userId || getDraftActiveUserId();
  const [val, setVal] = useState(() => {
    if (!enabled || !scopeKey || !effectiveUserId) return initialValue;
    const saved = readDraft(scopeKey, { userId: effectiveUserId });
    return typeof saved?.value === "string" ? saved.value : initialValue;
  });

  const baselineRef = useRef(baselineValue);
  const prevBaselineRef = useRef(baselineValue);
  baselineRef.current = baselineValue;

  // Keep val synced with async server hydration if user hasn't diverged from previous baseline and no draft exists
  useLayoutEffect(() => {
    if (baselineValue === undefined || prevBaselineRef.current === baselineValue) return;
    const prevBase = prevBaselineRef.current;
    prevBaselineRef.current = baselineValue;
    const saved = enabled && scopeKey && effectiveUserId ? readDraft(scopeKey, { userId: effectiveUserId }) : null;
    if (!saved && (val === prevBase || val === initialValue)) {
      setVal(baselineValue);
    }
  }, [baselineValue, enabled, scopeKey, effectiveUserId, val, initialValue]);

  const { clearDraft: clearSaved, saveDraftNow } = useDraftPersistence({
    scopeKey,
    userId: effectiveUserId,
    value: val,
    enabled,
    delayMs,
    baselineValue,
    isDirty: baselineValue !== undefined ? (v) => String(v || "") !== String(baselineRef.current || "") : (v) => String(v || "").trim().length > 0,
    onRestore: (saved) => {
      prevBaselineRef.current = baselineRef.current;
      if (saved && typeof saved.value === "string") {
        setVal(saved.value);
      } else {
        setVal(baselineRef.current !== undefined ? baselineRef.current : initialValue);
      }
    },
  });

  return [val, setVal, clearSaved, saveDraftNow];
}

/**
 * Helper for restoring a form object cleanly without losing defaults/newly added keys.
 */
export function mergeRestoredForm(defaults, restoredValue) {
  if (!restoredValue || typeof restoredValue !== "object" || Array.isArray(restoredValue)) {
    return defaults;
  }
  return { ...defaults, ...restoredValue };
}
