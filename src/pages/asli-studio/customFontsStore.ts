export interface InstalledCustomFont {
  id: string;
  family: string;
  fileName: string;
  dataUrl: string;
  addedAt: number;
}

const DB_NAME = "aslistudio_custom_fonts_db";
const STORE_NAME = "fonts";
const DB_VERSION = 1;
const REGISTERED_SET = new Set<string>();

function openFontsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB tidak tersedia di browser ini"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Gagal membuka penyimpanan font"));
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Gagal membaca file font"));
    reader.readAsDataURL(file);
  });
}

export function cleanFontFamilyName(fileName: string): string {
  const base = fileName
    .replace(/\.(ttf|otf|woff2?|eot)$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return base || `Custom Font ${Date.now().toString().slice(-4)}`;
}

export async function registerFontFace(font: InstalledCustomFont): Promise<void> {
  if (typeof document === "undefined" || typeof FontFace === "undefined") return;
  const key = `${font.id}:${font.family}`;
  if (REGISTERED_SET.has(key)) return;
  try {
    const face = new FontFace(font.family, `url("${font.dataUrl}")`);
    const loaded = await face.load();
    document.fonts.add(loaded);
    REGISTERED_SET.add(key);
  } catch {
    // Ignore malformed font gracefully
  }
}

export async function loadInstalledCustomFonts(): Promise<InstalledCustomFont[]> {
  try {
    const db = await openFontsDb();
    const list = await new Promise<InstalledCustomFont[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as InstalledCustomFont[]) || []);
      req.onerror = () => reject(req.error);
    });
    const sorted = list.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    await Promise.all(sorted.map((f) => registerFontFace(f)));
    return sorted;
  } catch {
    return [];
  }
}

export async function installCustomFontFile(file: File): Promise<InstalledCustomFont> {
  const validExt = /\.(ttf|otf|woff2?)$/i.test(file.name);
  if (!validExt) {
    throw new Error("Format font harus .ttf, .otf, .woff, atau .woff2");
  }
  const dataUrl = await readFileAsDataUrl(file);
  const family = cleanFontFamilyName(file.name);
  const entry: InstalledCustomFont = {
    id: `cfont_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    family,
    fileName: file.name,
    dataUrl,
    addedAt: Date.now(),
  };

  await registerFontFace(entry);

  try {
    const db = await openFontsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Font still works for the current session even if IndexedDB is restricted
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("aslistudio:fonts-changed"));
  }
  return entry;
}

export async function removeCustomFont(id: string): Promise<void> {
  try {
    const db = await openFontsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // noop
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("aslistudio:fonts-changed"));
  }
}
