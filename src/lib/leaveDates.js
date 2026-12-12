import { format } from "date-fns";
import { id as localeId } from "date-fns/locale/id";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function parseLocalIsoDate(ymd) {
  const clean = String(ymd || "").slice(0, 10);
  if (!ISO_DATE_RE.test(clean)) return null;
  const [y, m, d] = clean.split("-").map(Number);
  const dt = new Date(y, m - 1, d, 0, 0, 0, 0);
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getFullYear() !== y ||
    dt.getMonth() !== m - 1 ||
    dt.getDate() !== d
  ) {
    return null;
  }
  return dt;
}

export function isWeekdayIso(ymd) {
  const dt = parseLocalIsoDate(ymd);
  if (!dt) return false;
  const dow = dt.getDay();
  return dow !== 0 && dow !== 6;
}

export function getNearestWeekdayIso(baseDate = new Date()) {
  const dt = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate(), 0, 0, 0, 0);
  for (let i = 0; i < 7; i++) {
    const dow = dt.getDay();
    if (dow !== 0 && dow !== 6) {
      return format(dt, "yyyy-MM-dd");
    }
    dt.setDate(dt.getDate() + 1);
  }
  return format(dt, "yyyy-MM-dd");
}

export function normalizeWeekdayLeaveDates(dates) {
  if (!Array.isArray(dates)) return [];
  const unique = new Set();
  for (const raw of dates) {
    const clean = String(raw || "").slice(0, 10);
    if (ISO_DATE_RE.test(clean) && isWeekdayIso(clean)) {
      unique.add(clean);
    }
  }
  return Array.from(unique).sort();
}

export function expandWeekdayRange(startStr, endStr) {
  const s = parseLocalIsoDate(startStr);
  const e = parseLocalIsoDate(endStr || startStr);
  if (!s || !e || e < s) return [];
  const out = [];
  const cur = new Date(s.getTime());
  for (let i = 0; i < 366 && cur <= e; i++) {
    const dow = cur.getDay();
    if (dow !== 0 && dow !== 6) {
      out.push(format(cur, "yyyy-MM-dd"));
    }
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

export function formatWeekdayShortChip(ymd) {
  const dt = parseLocalIsoDate(ymd);
  if (!dt) return String(ymd || "");
  try {
    return format(dt, "EEE, d MMM", { locale: localeId });
  } catch {
    return ymd;
  }
}

export function formatLeaveDatesSummary(selectedDates, startDate, endDate) {
  const clean = normalizeWeekdayLeaveDates(selectedDates);
  if (clean.length === 1) {
    const dt = parseLocalIsoDate(clean[0]);
    return dt ? format(dt, "EEE, d MMM yyyy", { locale: localeId }) : clean[0];
  }
  if (clean.length > 1) {
    const formatted = clean.slice(0, 3).map((d) => {
      const dt = parseLocalIsoDate(d);
      return dt ? format(dt, "d MMM", { locale: localeId }) : d;
    });
    const lastYear = clean[clean.length - 1].slice(0, 4);
    if (clean.length <= 3) {
      return `${formatted.join(", ")} ${lastYear}`;
    }
    return `${formatted.join(", ")} (+${clean.length - 3} hari lagi)`;
  }
  if (startDate && endDate && startDate !== endDate) {
    const sDt = parseLocalIsoDate(startDate);
    const eDt = parseLocalIsoDate(endDate);
    if (sDt && eDt) {
      return `${format(sDt, "d MMM yyyy", { locale: localeId })} — ${format(eDt, "d MMM yyyy", { locale: localeId })}`;
    }
  }
  const sDt = parseLocalIsoDate(startDate);
  return sDt ? format(sDt, "d MMM yyyy", { locale: localeId }) : "-";
}
