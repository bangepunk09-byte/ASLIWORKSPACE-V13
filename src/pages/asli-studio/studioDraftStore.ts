// =============================================================================
// ASLI STUDIO — PERSISTENT AUTOSAVE DRAFT & SESSION STORE
// Uses IndexedDB for full project drafts (safe for high-res photo dataURLs)
// + localStorage for instant active tab / hub section / studio mode restore.
// Strictly scoped per workspace room & authenticated user_id to guarantee
// cross-room and cross-account isolation on shared browsers.
// =============================================================================

import { getActiveRoomSlug, roomStorageKey } from "../../lib/roomContext";
import type { StudioProject } from "./studioTypes";

const DB_NAME = "aslistudio_drafts_v2";
const STORE_NAME = "project_drafts";
const SESSION_KEY_PREFIX = "aslistudio_session_v2";

export interface StudioSessionSnapshot {
  activeTabId: string | null;
  openTabIds: string[];
  hubSection: string;
  updatedAt: number;
}

export interface StoredStudioDraft {
  storageKey: string;
  roomSlug: string;
  userId: string;
  id: string;
  project: StudioProject;
  savedAt: number;
}

function buildDraftStorageKey(projectId: string, userId = "anon", roomSlug = getActiveRoomSlug()): string {
  return `${roomSlug || "asli-workspace"}::${userId || "anon"}::${projectId}`;
}

function getSessionStorageKey(userId = "anon"): string {
  return roomStorageKey(`${SESSION_KEY_PREFIX}__${userId || "anon"}`);
}

function openDraftDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "storageKey" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB open failed"));
  });
}

export async function saveStudioDraftLocal(project: StudioProject, userId = "anon"): Promise<void> {
  try {
    const roomSlug = getActiveRoomSlug();
    const uid = userId || "anon";
    const storageKey = buildDraftStorageKey(project.id, uid, roomSlug);
    const db = await openDraftDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put({
        storageKey,
        roomSlug,
        userId: uid,
        id: project.id,
        project,
        savedAt: Date.now(),
      } satisfies StoredStudioDraft);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Fallback silently if storage quota or private mode blocks IDB
  }
}

export async function loadAllStudioDraftsLocal(userId = "anon"): Promise<StoredStudioDraft[]> {
  try {
    const roomSlug = getActiveRoomSlug();
    const uid = userId || "anon";
    const db = await openDraftDb();
    return await new Promise<StoredStudioDraft[]>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const all = (req.result as StoredStudioDraft[]) || [];
        resolve(all.filter((item) => item && item.roomSlug === roomSlug && item.userId === uid));
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function deleteStudioDraftLocal(projectId: string, userId = "anon"): Promise<void> {
  try {
    const roomSlug = getActiveRoomSlug();
    const uid = userId || "anon";
    const storageKey = buildDraftStorageKey(projectId, uid, roomSlug);
    const db = await openDraftDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(storageKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export function saveStudioSession(snapshot: Omit<StudioSessionSnapshot, "updatedAt">, userId = "anon"): void {
  try {
    localStorage.setItem(
      getSessionStorageKey(userId),
      JSON.stringify({
        ...snapshot,
        updatedAt: Date.now(),
      } satisfies StudioSessionSnapshot)
    );
  } catch {
    // ignore
  }
}

export function loadStudioSession(userId = "anon"): StudioSessionSnapshot | null {
  try {
    const raw = localStorage.getItem(getSessionStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StudioSessionSnapshot;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}
