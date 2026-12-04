// Seasonal & Holiday Thematic Engine (H-5 to H+5 window, automatic fallback to general)

export const WINDOW_DAYS_BEFORE = 5;
export const WINDOW_DAYS_AFTER = 5;

// Accurate Indonesian Lunar / Hijri / Saka / Vesak dates (2025 - 2030)
const VARIABLE_HOLIDAY_DATES = {
  awal_ramadhan: {
    2025: [3, 1],
    2026: [2, 19],
    2027: [2, 8],
    2028: [1, 28],
    2029: [1, 16],
    2030: [1, 5],
  },
  imlek: {
    2025: [1, 29],
    2026: [2, 17],
    2027: [2, 6],
    2028: [1, 26],
    2029: [2, 13],
    2030: [2, 3],
  },
  nyepi: {
    2025: [3, 29],
    2026: [3, 19],
    2027: [3, 9],
    2028: [3, 26],
    2029: [3, 15],
    2030: [3, 5],
  },
  idulfitri: {
    2025: [3, 31],
    2026: [3, 20],
    2027: [3, 10],
    2028: [2, 27],
    2029: [2, 15],
    2030: [2, 5],
  },
  waisak: {
    2025: [5, 12],
    2026: [5, 31],
    2027: [5, 20],
    2028: [5, 9],
    2029: [5, 27],
    2030: [5, 17],
  },
  iduladha: {
    2025: [6, 6],
    2026: [5, 27],
    2027: [5, 17],
    2028: [5, 5],
    2029: [4, 24],
    2030: [4, 14],
  },
};

// Standard Gregorian Computus (Meeus/Jones/Butcher) for Easter Sunday (any year)
function getEasterDateTuple(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return [year, month, day];
}

function parseJoinDateParts(joinDateStr) {
  if (!joinDateStr) return null;
  const match = String(joinDateStr).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function daysInMonth(year, month1To12) {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
}

export const WORK_ANNIVERSARY_THEME = {
  id: "work_anniversary",
  name: "Work Anniversary",
  emoji: "🥳",
  particleType: "confetti",
  paletteLight: ["#FF5364", "#F59E0B", "#10B981", "#3B82F6"],
  paletteDark: ["#FB7185", "#FBBF24", "#34D399", "#60A5FA"],
  priority: 5,
};

export const SEASONAL_THEMES = [
  {
    id: "tahun_baru",
    name: "Tahun Baru Masehi",
    emoji: "🥳",
    particleType: "confetti",
    paletteLight: ["#F59E0B", "#FF5364", "#3B82F6", "#10B981"],
    paletteDark: ["#FBBF24", "#FB7185", "#60A5FA", "#34D399"],
    getDateForYear: (year) => [year, 1, 1],
    priority: 2,
  },
  {
    id: "imlek",
    name: "Tahun Baru Imlek",
    emoji: "🧧",
    particleType: "petals",
    paletteLight: ["#E11D48", "#F43F5E", "#F59E0B"],
    paletteDark: ["#FB7185", "#FDA4AF", "#FBBF24"],
    getDateForYear: (year) => {
      const pair = VARIABLE_HOLIDAY_DATES.imlek[year];
      return pair ? [year, pair[0], pair[1]] : null;
    },
    priority: 2,
  },
  {
    id: "awal_ramadhan",
    name: "Awal Ramadan",
    emoji: "🌙",
    particleType: "crescent",
    paletteLight: ["#D97706", "#059669", "#F59E0B"],
    paletteDark: ["#FBBF24", "#34D399", "#FCD34D"],
    getDateForYear: (year) => {
      const pair = VARIABLE_HOLIDAY_DATES.awal_ramadhan[year];
      return pair ? [year, pair[0], pair[1]] : null;
    },
    priority: 2,
  },
  {
    id: "nyepi",
    name: "Hari Suci Nyepi",
    emoji: "🪷",
    particleType: "lantern",
    paletteLight: ["#D97706", "#F59E0B", "#B45309"],
    paletteDark: ["#FBBF24", "#FDE68A", "#F59E0B"],
    getDateForYear: (year) => {
      const pair = VARIABLE_HOLIDAY_DATES.nyepi[year];
      return pair ? [year, pair[0], pair[1]] : null;
    },
    priority: 1,
  },
  {
    id: "idulfitri",
    name: "Hari Raya Idulfitri",
    emoji: "🌙",
    particleType: "crescent",
    paletteLight: ["#059669", "#D97706", "#10B981"],
    paletteDark: ["#34D399", "#FBBF24", "#6EE7B7"],
    getDateForYear: (year) => {
      const pair = VARIABLE_HOLIDAY_DATES.idulfitri[year];
      return pair ? [year, pair[0], pair[1]] : null;
    },
    priority: 3,
  },
  {
    id: "paskah",
    name: "Hari Paskah",
    emoji: "🐣",
    particleType: "petals",
    paletteLight: ["#F472B6", "#34D399", "#FBBF24", "#A78BFA"],
    paletteDark: ["#F9A8D4", "#6EE7B7", "#FDE68A", "#C4B5FD"],
    getDateForYear: (year) => getEasterDateTuple(year),
    priority: 2,
  },
  {
    id: "waisak",
    name: "Hari Raya Waisak",
    emoji: "🪷",
    particleType: "petals",
    paletteLight: ["#EC4899", "#F59E0B", "#F472B6"],
    paletteDark: ["#F9A8D4", "#FCD34D", "#F472B6"],
    getDateForYear: (year) => {
      const pair = VARIABLE_HOLIDAY_DATES.waisak[year];
      return pair ? [year, pair[0], pair[1]] : null;
    },
    priority: 2,
  },
  {
    id: "iduladha",
    name: "Hari Raya Iduladha",
    emoji: "🕌",
    particleType: "crescent",
    paletteLight: ["#0D9488", "#D97706", "#10B981"],
    paletteDark: ["#2DD4BF", "#FBBF24", "#34D399"],
    getDateForYear: (year) => {
      const pair = VARIABLE_HOLIDAY_DATES.iduladha[year];
      return pair ? [year, pair[0], pair[1]] : null;
    },
    priority: 2,
  },
  {
    id: "kemerdekaan",
    name: "Hari Kemerdekaan RI",
    emoji: "🇮🇩",
    particleType: "confetti",
    paletteLight: ["#DC2626", "#EF4444", "#FFFFFF", "#FCA5A5"],
    paletteDark: ["#EF4444", "#F87171", "#FFFFFF", "#FECACA"],
    getDateForYear: (year) => [year, 8, 17],
    priority: 3,
  },
  {
    id: "halloween",
    name: "Halloween",
    emoji: "🎃",
    particleType: "leaves",
    paletteLight: ["#EA580C", "#D97706", "#B45309", "#F59E0B"],
    paletteDark: ["#FB923C", "#FBBF24", "#F97316", "#FDE68A"],
    getDateForYear: (year) => [year, 10, 31],
    priority: 2,
  },
  {
    id: "natal",
    name: "Hari Raya Natal",
    emoji: "🎅",
    particleType: "snow",
    paletteLight: ["#7CB3E8", "#9CC5F0", "#FFFFFF"],
    paletteDark: ["#E2F0FF", "#BFDBFE", "#FFFFFF"],
    getDateForYear: (year) => [year, 12, 25],
    windowDaysBefore: 18, // Mulai 7 Desember
    windowDaysAfter: 0,   // Aktif hingga selesai Hari Natal (25 Desember)
    priority: 3,
  },
];

const MS_PER_DAY = 86400000;

function toUtcDayStamp(year, month1To12, day) {
  return Date.UTC(year, month1To12 - 1, day);
}

export function getSeasonalThemeById(id) {
  if (!id) return null;
  const clean = String(id).trim().toLowerCase();
  if (!clean || clean === "general" || clean === "none") return null;
  if (clean === "work_anniversary") return WORK_ANNIVERSARY_THEME;
  return SEASONAL_THEMES.find((t) => t.id === clean) || null;
}

export function getSeasonalThemeOverride() {
  if (typeof window === "undefined") return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const q = params.get("holiday");
    if (q) return q;
  } catch {}
  return null;
}

/**
 * Returns the active seasonal theme if `now` falls within [Hari-H - 5 days, Hari-H + 5 days].
 * Supports personal Work Anniversary based on `joinDate` (after >= 1 year).
 * Returns `null` outside any holiday window (general theme).
 */
export function getActiveSeasonalTheme(
  now = new Date(),
  overrideId = getSeasonalThemeOverride(),
  joinDate = null
) {
  if (overrideId) {
    const cleanOverride = String(overrideId).trim().toLowerCase();
    if (cleanOverride === "general" || cleanOverride === "none") return null;
    const matched = getSeasonalThemeById(cleanOverride);
    if (matched) return { ...matched, diffDays: 0 };
  }

  const currentYear = now.getFullYear();
  const todayStamp = toUtcDayStamp(currentYear, now.getMonth() + 1, now.getDate());
  const candidates = [];

  for (const theme of SEASONAL_THEMES) {
    const beforeDays = Number.isFinite(theme.windowDaysBefore) ? theme.windowDaysBefore : WINDOW_DAYS_BEFORE;
    const afterDays = Number.isFinite(theme.windowDaysAfter) ? theme.windowDaysAfter : WINDOW_DAYS_AFTER;
    for (const checkYear of [currentYear - 1, currentYear, currentYear + 1]) {
      const tuple = theme.getDateForYear(checkYear);
      if (!tuple) continue;
      const [y, m, d] = tuple;
      const targetStamp = toUtcDayStamp(y, m, d);
      const diffDays = Math.round((todayStamp - targetStamp) / MS_PER_DAY);
      if (diffDays >= -beforeDays && diffDays <= afterDays) {
        candidates.push({
          ...theme,
          diffDays,
          targetYear: y,
        });
      }
    }
  }

  // Personal Work Anniversary (H-5 to H+5 around annual join_date after 1+ year)
  const joinParts = parseJoinDateParts(joinDate);
  if (joinParts) {
    for (const checkYear of [currentYear - 1, currentYear, currentYear + 1]) {
      if (checkYear <= joinParts.year) continue;
      const clampedDay = Math.min(joinParts.day, daysInMonth(checkYear, joinParts.month));
      const targetStamp = toUtcDayStamp(checkYear, joinParts.month, clampedDay);
      const diffDays = Math.round((todayStamp - targetStamp) / MS_PER_DAY);
      if (diffDays >= -WINDOW_DAYS_BEFORE && diffDays <= WINDOW_DAYS_AFTER) {
        candidates.push({
          ...WORK_ANNIVERSARY_THEME,
          diffDays,
          targetYear: checkYear,
          yearsCompleted: checkYear - joinParts.year,
        });
      }
    }
  }

  if (candidates.length === 0) return null;

  // Closest distance to Hari-H wins when windows overlap;
  // on ties, prioritize higher theme priority (e.g. personal work_anniversary), then upcoming holiday.
  candidates.sort((a, b) => {
    const distDiff = Math.abs(a.diffDays) - Math.abs(b.diffDays);
    if (distDiff !== 0) return distDiff;
    const prioDiff = (b.priority || 0) - (a.priority || 0);
    if (prioDiff !== 0) return prioDiff;
    return a.diffDays - b.diffDays;
  });

  return candidates[0];
}
