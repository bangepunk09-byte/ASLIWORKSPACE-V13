/**
 * Lightweight runtime i18n core (< 2 kB).
 * Keeps the 312 kB full copywriting catalog (`./i18n.js`) strictly lazy-loaded
 * inside the Platform Console Copywriting Editor so initial app startup stays fast.
 */

export const CORE_DEFAULT_COPYWRITING = {
  nav_search: "Cari…",
  schedule_title: "Jadwal & Rapat",
  schedule_subtitle:
    "Kelola agenda rapat tim yang tersinkron langsung dengan Google Calendar dan Google Meet.",
  schedule_new_meeting: "Jadwal Baru",
  beranda_composer_placeholder: "Bagikan update, ide, atau pengumuman untuk tim…",
  beranda_reply_btn: "Balas",
};

export function cleanCopywritingMap(obj) {
  if (!obj || typeof obj !== "object") return {};
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "string" && v.trim().length > 0) {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Merges copywriting overrides with Platform Console global copywriting taking highest precedence.
 */
export function getEffectiveCopywriting(wsCopywriting, prefsCopywriting, platformCopywriting) {
  const fromPrefs = cleanCopywritingMap(prefsCopywriting);
  const fromWs = cleanCopywritingMap(wsCopywriting);
  const fromPlatform = cleanCopywritingMap(platformCopywriting);
  return {
    ...fromPrefs,
    ...fromWs,
    ...fromPlatform,
  };
}

export function getTranslation(key, customCopywriting = {}, fallback = "") {
  if (customCopywriting && typeof customCopywriting === "object") {
    const direct = customCopywriting[key];
    if (typeof direct === "string" && direct.trim().length > 0) {
      return direct;
    }
    const baseText = fallback || CORE_DEFAULT_COPYWRITING[key];
    if (
      baseText &&
      typeof customCopywriting[baseText] === "string" &&
      customCopywriting[baseText].trim().length > 0
    ) {
      return customCopywriting[baseText];
    }
  }
  return fallback || CORE_DEFAULT_COPYWRITING[key] || key;
}
