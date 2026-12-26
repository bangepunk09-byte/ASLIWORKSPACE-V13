// =============================================================================
// ASLI STUDIO — PERSISTENT AUTOSAVE DRAFT & SESSION STORE
// Uses IndexedDB for full project drafts (safe for high-res photo dataURLs)
// + localStorage for instant active tab / hub section / studio mode restore.
// =============================================================================

import type { StudioProject } from "./studioTypes";

const DB_NAME = "aslistudio_drafts_v1";
const STORE_NAME = "project_drafts";
const SESSION_KEY = "aslistudio_session_v1";

export interface StudioSessionSnapshot {
  activeTabId: string | null;
  openTabIds: string[];
  hubSection: string;
  updatedAt: number;
}

export interface StoredStudioDraft {
  id: string;
  project: StudioProject;
  savedAt: number;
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
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB open failed"));
  });
}

export async function saveStudioDraftLocal(project: StudioProject): Promise<void> {
  try {
    const db = await openDraftDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put({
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

export async function loadAllStudioDraftsLocal(): Promise<StoredStudioDraft[]> {
  try {
    const db = await openDraftDb();
    return await new Promise<StoredStudioDraft[]>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredStudioDraft[]) || []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function deleteStudioDraftLocal(projectId: string): Promise<void> {
  try {
    const db = await openDraftDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(projectId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export function saveStudioSession(snapshot: Omit<StudioSessionSnapshot, "updatedAt">): void {
  try {
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        ...snapshot,
        updatedAt: Date.now(),
      } satisfies StudioSessionSnapshot)
    );
  } catch {
    // ignore
  }
}

export function loadStudioSession(): StudioSessionSnapshot | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StudioSessionSnapshot;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}
