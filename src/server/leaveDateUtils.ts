const ISO_DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDateServer(raw: any): boolean {
  const s = String(raw || "").trim().slice(0, 10);
  if (!ISO_DATE_ONLY_RE.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === s;
}

export function isWeekdayIsoServer(raw: any): boolean {
  const s = String(raw || "").trim().slice(0, 10);
  if (!isValidIsoDateServer(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow >= 1 && dow <= 5;
}

export function normalizeWeekdayDatesServer(rawDates: any): string[] {
  if (!Array.isArray(rawDates)) return [];
  const seen = new Set<string>();
  for (const item of rawDates) {
    const s = String(item || "").trim().slice(0, 10);
    if (isWeekdayIsoServer(s)) {
      seen.add(s);
    }
  }
  return Array.from(seen).sort();
}

export function expandWeekdayRangeServer(startRaw: any, endRaw: any): string[] {
  const s = String(startRaw || "").trim().slice(0, 10);
  const e = String(endRaw || s || "").trim().slice(0, 10);
  if (!isValidIsoDateServer(s) || !isValidIsoDateServer(e) || e < s) return [];
  const [sy, sm, sd] = s.split("-").map(Number);
  const [ey, em, ed] = e.split("-").map(Number);
  const cur = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));
  const out: string[] = [];
  let guard = 0;
  while (cur <= end && guard < 366) {
    const dow = cur.getUTCDay();
    if (dow >= 1 && dow <= 5) {
      out.push(cur.toISOString().slice(0, 10));
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
    guard += 1;
  }
  return out;
}

export function resolveLeaveDatesSubmissionServer(opts: {
  rawSelectedDates?: any;
  startDate?: any;
  endDate?: any;
}):
  | { ok: true; dates: string[]; startDate: string; endDate: string; durationDays: number }
  | { ok: false; error: string } {
  const { rawSelectedDates, startDate, endDate } = opts;

  if (Array.isArray(rawSelectedDates) && rawSelectedDates.length > 0) {
    const validWeekdays: string[] = [];
    for (const item of rawSelectedDates) {
      const s = String(item || "").trim().slice(0, 10);
      if (!isValidIsoDateServer(s)) {
        return { ok: false, error: "Format tanggal izin/cuti tidak valid." };
      }
      if (!isWeekdayIsoServer(s)) {
        return {
          ok: false,
          error: "Pengajuan izin/cuti hanya dapat dilakukan pada hari kerja (Senin–Jumat).",
        };
      }
      if (!validWeekdays.includes(s)) validWeekdays.push(s);
    }
    validWeekdays.sort();
    if (validWeekdays.length === 0) {
      return {
        ok: false,
        error: "Pilih minimal 1 tanggal hari kerja (Senin–Jumat).",
      };
    }
    return {
      ok: true,
      dates: validWeekdays,
      startDate: validWeekdays[0],
      endDate: validWeekdays[validWeekdays.length - 1],
      durationDays: validWeekdays.length,
    };
  }

  const sClean = String(startDate || "").trim().slice(0, 10);
  const eClean = String(endDate || sClean || "").trim().slice(0, 10);
  if (!isValidIsoDateServer(sClean) || !isValidIsoDateServer(eClean) || eClean < sClean) {
    return { ok: false, error: "Tanggal mulai dan selesai izin/cuti harus valid." };
  }
  const expanded = expandWeekdayRangeServer(sClean, eClean);
  if (expanded.length === 0) {
    return {
      ok: false,
      error: "Pengajuan izin/cuti hanya dapat dilakukan pada hari kerja (Senin–Jumat).",
    };
  }
  return {
    ok: true,
    dates: expanded,
    startDate: expanded[0],
    endDate: expanded[expanded.length - 1],
    durationDays: expanded.length,
  };
}

export function formatLeavePeriodLabelServer(
  selectedDates?: any,
  startDate?: string,
  endDate?: string
): string {
  const normalized = normalizeWeekdayDatesServer(selectedDates);
  if (normalized.length > 0) {
    if (normalized.length === 1) return normalized[0];
    if (normalized.length <= 3) return normalized.join(", ");
    return `${normalized.length} hari kerja (${normalized[0]} s/d ${normalized[normalized.length - 1]})`;
  }
  const s = String(startDate || "").slice(0, 10);
  const e = String(endDate || s).slice(0, 10);
  return s && e && s !== e ? `${s} s/d ${e}` : s || "-";
}
