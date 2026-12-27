import crypto from "crypto";
import type { Express, Request, Response } from "express";
import {
  normalizeWeekdayDatesServer,
  resolveLeaveDatesSubmissionServer,
} from "./leaveDateUtils.js";

export interface HrHubDeps {
  db: Record<string, any>;
  getReqUser: (req: Request) => any;
  sanitizeUser: (u: any) => any;
  saveDbToFile: (immediate?: boolean) => void;
  broadcast: (payload: any) => void;
  createNotification: (payload: any) => any;
  syncUserOrgAndDepartment: (user: any, patch?: any) => void;
  normalizeEmployeeOrgLevel: (lvl: any) => string | null;
  computeProfileCompletion: (user: any) => { isVerified: boolean; percent: number };
  createAuditLog?: (actorId: string, action: string, meta?: any) => void;
  getActiveRoomSlug?: () => string;
  findAccountExistingRoom?: (email: string, excludeSlug?: string) => any;
  checkRoomMemberQuota?: (slug: string) => any;
  unmarkUserDeleted?: (userId?: string, email?: string) => void;
  autoApprovePendingAccessRequestsForEmail?: (email: string) => boolean;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function validateBirthDateValue(raw: any): { ok: boolean; value: string } {
  const clean = String(raw || "").trim().slice(0, 10);
  if (!clean) return { ok: true, value: "" };
  if (/^\d{2}-\d{2}$/.test(clean)) {
    const [m, d] = clean.split("-").map(Number);
    if (m < 1 || m > 12 || d < 1 || d > 31) return { ok: false, value: "" };
    const dt = new Date(Date.UTC(2024, m - 1, d));
    if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return { ok: false, value: "" };
    return { ok: true, value: clean };
  }
  if (!ISO_DATE_RE.test(clean)) return { ok: false, value: "" };
  const [y, m, d] = clean.split("-").map(Number);
  if (y < 1920 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return { ok: false, value: "" };
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return { ok: false, value: "" };
  return { ok: true, value: clean };
}

export function isContractOrProbationStatus(status: any): boolean {
  const s = String(status || "").trim().toLowerCase();
  return (
    s === "contract" ||
    s === "kontrak" ||
    s === "probation" ||
    s === "intern" ||
    s === "magang"
  );
}

export function getContractPeriodLabelServer(status: any): string {
  const s = String(status || "").trim().toLowerCase();
  if (s === "probation") return "Probation";
  if (s === "intern" || s === "magang") return "Magang";
  return "Kontrak";
}

export function validateContractDateRange(
  employmentStatus: any,
  contractStart: any,
  contractEnd: any
): { ok: true; contract_start: string | null; contract_end: string | null } | { ok: false; detail: string } {
  const cleanStart = typeof contractStart === "string" ? contractStart.trim().slice(0, 10) : "";
  const cleanEnd = typeof contractEnd === "string" ? contractEnd.trim().slice(0, 10) : "";

  if (!isContractOrProbationStatus(employmentStatus)) {
    return {
      ok: true,
      contract_start: cleanStart && ISO_DATE_RE.test(cleanStart) ? cleanStart : null,
      contract_end: cleanEnd && ISO_DATE_RE.test(cleanEnd) ? cleanEnd : null,
    };
  }

  const label = getContractPeriodLabelServer(employmentStatus);
  if (!cleanStart || !cleanEnd) {
    return {
      ok: false,
      detail: `Untuk status kepegawaian ${label}, tanggal mulai dan tanggal berakhir wajib diisi.`,
    };
  }
  if (!ISO_DATE_RE.test(cleanStart) || !ISO_DATE_RE.test(cleanEnd)) {
    return {
      ok: false,
      detail: `Format tanggal ${label} tidak valid (gunakan YYYY-MM-DD).`,
    };
  }
  if (cleanEnd < cleanStart) {
    return {
      ok: false,
      detail: `Tanggal berakhir ${label} harus sama atau setelah tanggal mulai.`,
    };
  }
  return { ok: true, contract_start: cleanStart, contract_end: cleanEnd };
}

export function canAccessHrHubServer(user: any): boolean {
  if (!user?.user_id || user.is_bot || user.role === "assistant" || user.status === "deleted") return false;
  const role = String(user.role || "").toLowerCase();
  if (role === "super_admin") return true;
  return user.can_access_hr === true;
}

function ensureHrCollections(db: Record<string, any>) {
  if (!Array.isArray(db.hr_candidates)) db.hr_candidates = [];
  if (!Array.isArray(db.hr_offerings)) db.hr_offerings = [];
  if (!Array.isArray(db.hr_leave_records)) db.hr_leave_records = [];
  if (!Array.isArray(db.hr_contract_reminders)) db.hr_contract_reminders = [];
}

function computeDaysInclusive(startStr?: string, endStr?: string, explicitDays?: any): number {
  const n = Number(explicitDays);
  if (Number.isFinite(n) && n > 0) return Math.min(365, Math.round(n));
  if (startStr && endStr) {
    const s = new Date(`${String(startStr).slice(0, 10)}T00:00:00`);
    const e = new Date(`${String(endStr).slice(0, 10)}T00:00:00`);
    if (!Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime())) {
      const diff = Math.round((e.getTime() - s.getTime()) / 86400000) + 1;
      return Math.max(1, Math.min(365, diff));
    }
  }
  return 1;
}

function isAnnualLeaveCategory(rawCat: any): boolean {
  const s = String(rawCat || "").trim().toLowerCase();
  return s === "cuti tahunan" || s.includes("cuti tahunan") || s === "annual leave";
}

function classifyNonAnnualPermission(rawCat: any): "sick" | "urgent" | "special" | "wfh" | "other" {
  const s = String(rawCat || "").trim().toLowerCase();
  if (s.includes("sakit") || s.includes("sick")) return "sick";
  if (s.includes("keluarga") || s.includes("mendesak") || s.includes("urgent")) return "urgent";
  if (s.includes("menikah") || s.includes("melahirkan") || s.includes("maternity")) return "special";
  if (s.includes("wfh") || s.includes("dinas") || s.includes("remote")) return "wfh";
  return "other";
}

function getRecordYear(startDate?: string, createdAt?: string): number {
  const raw = startDate || createdAt || "";
  const m = String(raw).match(/^(\d{4})/);
  if (m) return Number(m[1]);
  const d = new Date(raw);
  if (!Number.isNaN(d.getTime())) return d.getFullYear();
  return new Date().getFullYear();
}

// Count how many days of a leave request fall within a specific calendar year (Jan 1 – Dec 31).
// Guarantees annual leave balances reset cleanly every January 1 back to the employee's base quota.
function countDaysInCalendarYear(
  startStr?: string,
  endStr?: string,
  explicitDays?: any,
  createdAt?: string,
  targetYear = new Date().getFullYear(),
  selectedDates?: any
): number {
  const normalizedSelected = normalizeWeekdayDatesServer(selectedDates);
  if (normalizedSelected.length > 0) {
    return normalizedSelected.filter((d) => Number(d.slice(0, 4)) === targetYear).length;
  }
  const sClean = String(startStr || "").slice(0, 10);
  const eClean = String(endStr || startStr || "").slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(sClean) && /^\d{4}-\d{2}-\d{2}$/.test(eClean)) {
    const s = new Date(`${sClean}T00:00:00Z`);
    const e = new Date(`${eClean}T00:00:00Z`);
    if (!Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime()) && e >= s) {
      const yStart = new Date(Date.UTC(targetYear, 0, 1));
      const yEnd = new Date(Date.UTC(targetYear, 11, 31));
      const overlapStart = s > yStart ? s : yStart;
      const overlapEnd = e < yEnd ? e : yEnd;
      if (overlapEnd < overlapStart) return 0;
      const overlapDays = Math.round((overlapEnd.getTime() - overlapStart.getTime()) / 86400000) + 1;
      const totalSpanDays = Math.round((e.getTime() - s.getTime()) / 86400000) + 1;
      const explicitNum = Number(explicitDays);
      if (
        s.getUTCFullYear() === targetYear &&
        e.getUTCFullYear() === targetYear &&
        Number.isFinite(explicitNum) &&
        explicitNum > 0
      ) {
        return Math.min(365, Math.round(explicitNum));
      }
      if (Number.isFinite(explicitNum) && explicitNum > 0 && explicitNum < totalSpanDays) {
        return Math.max(1, Math.min(overlapDays, Math.round((explicitNum * overlapDays) / totalSpanDays)));
      }
      return Math.max(1, Math.min(365, overlapDays));
    }
  }
  return getRecordYear(startStr, createdAt) === targetYear
    ? computeDaysInclusive(startStr, endStr, explicitDays)
    : 0;
}

// Annual leave resets every January 1 back to initial annual_leave_quota (no carry-over across years).
// Adjustments only apply to the specific calendar year they were set for.
function getAnnualLeaveAdjustmentForYear(user: any, year: number): number {
  const byYear =
    user?.annual_leave_adjustments_by_year && typeof user.annual_leave_adjustments_by_year === "object"
      ? user.annual_leave_adjustments_by_year
      : null;
  if (byYear && Object.prototype.hasOwnProperty.call(byYear, String(year))) {
    const val = Number(byYear[String(year)]);
    return Number.isFinite(val) ? Math.max(-30, Math.min(30, Math.round(val))) : 0;
  }
  const adjYear = Number(user?.annual_leave_adjustment_year);
  if (Number.isFinite(adjYear) && adjYear > 2000) {
    if (adjYear !== year) return 0;
    const adjRaw = Number(user?.annual_leave_adjustment);
    return Number.isFinite(adjRaw) ? Math.max(-30, Math.min(30, Math.round(adjRaw))) : 0;
  }
  // Legacy un-scoped adjustment only applies to the current calendar year and never carries over to new years
  if (year === new Date().getFullYear()) {
    const adjRaw = Number(user?.annual_leave_adjustment);
    return Number.isFinite(adjRaw) ? Math.max(-30, Math.min(30, Math.round(adjRaw))) : 0;
  }
  return 0;
}

export function computeEmployeeLeaveStats(db: Record<string, any>, user: any, year = new Date().getFullYear()) {
  ensureHrCollections(db);
  const uid = String(user?.user_id || "");
  const quotaRaw = Number(user?.annual_leave_quota);
  const annualLeaveQuota = Number.isFinite(quotaRaw) && quotaRaw >= 0 ? Math.min(60, Math.round(quotaRaw)) : 12;
  const annualLeaveAdjustment = getAnnualLeaveAdjustmentForYear(user, year);

  const seenKeys = new Set<string>();
  const approvedRecords: any[] = [];

  // 1. Approved leave requests from chat form_approval messages
  for (const m of db.messages || []) {
    if (!m || m.deleted || m.type !== "form_approval" || !m.form_approval) continue;
    const appr = m.form_approval;
    if (appr.form_type !== "leave") continue;
    if (String(appr.status || "").toLowerCase() !== "approved") continue;
    const empId = appr.requester_id || m.sender_id || m.user_id;
    if (empId !== uid) continue;
    const fields = appr.fields || {};
    const selectedDates = normalizeWeekdayDatesServer(fields.selected_dates || fields.leave_dates);
    const startDate = String(fields.start_date || fields.date_start || selectedDates[0] || "").slice(0, 10);
    const endDate = String(fields.end_date || fields.date_end || selectedDates[selectedDates.length - 1] || startDate || "").slice(0, 10);
    const days = countDaysInCalendarYear(startDate, endDate, fields.duration_days ?? fields.days, m.created_at, year, selectedDates);
    if (days <= 0) continue;
    const dedupKey = `msg:${m.id}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);
    const leaveCategory = String(fields.leave_category || fields.category || appr.title || "Cuti Tahunan").trim();
    approvedRecords.push({
      id: m.id,
      source: "form_approval",
      leave_category: leaveCategory,
      start_date: startDate || String(m.created_at || "").slice(0, 10),
      end_date: endDate || startDate || String(m.created_at || "").slice(0, 10),
      ...(selectedDates.length > 0 ? { selected_dates: selectedDates } : {}),
      days,
      reason: String(fields.reason || appr.title || "").trim(),
      created_at: m.created_at || new Date().toISOString(),
      deducts_annual_leave: isAnnualLeaveCategory(leaveCategory),
    });
  }

  // 2. Approved leave records archived manually in Employee Archives
  for (const rec of db.employee_archives || []) {
    if (!rec || rec.category !== "leave") continue;
    if (String(rec.status || "").toLowerCase() !== "approved") continue;
    if (rec.employee_id !== uid) continue;
    if (rec.message_id && seenKeys.has(`msg:${rec.message_id}`)) continue;
    const fields = rec.fields || {};
    const selectedDates = normalizeWeekdayDatesServer(fields.selected_dates || fields.leave_dates || rec.selected_dates);
    const startDate = String(rec.date_start || fields.start_date || fields.date_start || selectedDates[0] || "").slice(0, 10);
    const endDate = String(rec.date_end || fields.end_date || fields.date_end || selectedDates[selectedDates.length - 1] || startDate || "").slice(0, 10);
    const days = countDaysInCalendarYear(startDate, endDate, rec.duration_days ?? fields.duration_days ?? fields.days, rec.created_at, year, selectedDates);
    if (days <= 0) continue;
    const dedupKey = `arch:${rec.id}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);
    const leaveCategory = String(
      rec.sub_category || fields.leave_category || fields.category || rec.title || "Izin"
    ).trim();
    approvedRecords.push({
      id: rec.id,
      source: "employee_archive",
      leave_category: leaveCategory,
      start_date: startDate || String(rec.created_at || "").slice(0, 10),
      end_date: endDate || startDate || String(rec.created_at || "").slice(0, 10),
      ...(selectedDates.length > 0 ? { selected_dates: selectedDates } : {}),
      days,
      reason: String(rec.reason || fields.reason || rec.title || "").trim(),
      created_at: rec.created_at || new Date().toISOString(),
      deducts_annual_leave: isAnnualLeaveCategory(leaveCategory),
    });
  }

  // 3. Direct HR-logged leave/permission entries
  for (const hrRec of db.hr_leave_records || []) {
    if (!hrRec || hrRec.user_id !== uid) continue;
    const selectedDates = normalizeWeekdayDatesServer(hrRec.selected_dates);
    const startDate = String(hrRec.start_date || selectedDates[0] || "").slice(0, 10);
    const endDate = String(hrRec.end_date || selectedDates[selectedDates.length - 1] || startDate || "").slice(0, 10);
    const days = countDaysInCalendarYear(startDate, endDate, hrRec.days, hrRec.created_at, year, selectedDates);
    if (days <= 0) continue;
    const dedupKey = `hr:${hrRec.id}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);
    const leaveCategory = String(hrRec.leave_category || "Cuti Tahunan").trim();
    approvedRecords.push({
      id: hrRec.id,
      source: "hr_manual",
      leave_category: leaveCategory,
      start_date: startDate,
      end_date: endDate,
      ...(selectedDates.length > 0 ? { selected_dates: selectedDates } : {}),
      days,
      reason: String(hrRec.reason || "").trim(),
      created_at: hrRec.created_at || new Date().toISOString(),
      deducts_annual_leave: isAnnualLeaveCategory(leaveCategory),
    });
  }

  let annualLeaveUsed = 0;
  let annualLeaveCount = 0;
  let yearlyPermissionCount = 0;
  let yearlyPermissionDays = 0;
  const breakdown = {
    sick_count: 0,
    urgent_count: 0,
    special_leave_count: 0,
    wfh_count: 0,
    other_count: 0,
  };

  for (const r of approvedRecords) {
    if (r.deducts_annual_leave) {
      annualLeaveUsed += r.days;
      annualLeaveCount += 1;
    } else {
      yearlyPermissionCount += 1;
      yearlyPermissionDays += r.days;
      const bucket = classifyNonAnnualPermission(r.leave_category);
      if (bucket === "sick") breakdown.sick_count += 1;
      else if (bucket === "urgent") breakdown.urgent_count += 1;
      else if (bucket === "special") breakdown.special_leave_count += 1;
      else if (bucket === "wfh") breakdown.wfh_count += 1;
      else breakdown.other_count += 1;
    }
  }

  const effectiveQuota = Math.max(0, annualLeaveQuota + annualLeaveAdjustment);
  const annualLeaveRemaining = Math.max(0, effectiveQuota - annualLeaveUsed);

  approvedRecords.sort(
    (a, b) => new Date(b.start_date || b.created_at || 0).getTime() - new Date(a.start_date || a.created_at || 0).getTime()
  );

  return {
    year,
    reset_policy: "annual_jan_1",
    reset_date: `${year}-01-01`,
    next_reset_date: `${year + 1}-01-01`,
    annual_leave_quota: annualLeaveQuota,
    annual_leave_adjustment: annualLeaveAdjustment,
    annual_leave_effective_quota: effectiveQuota,
    annual_leave_used: annualLeaveUsed,
    annual_leave_count: annualLeaveCount,
    annual_leave_remaining: annualLeaveRemaining,
    yearly_permission_count: yearlyPermissionCount,
    yearly_permission_days: yearlyPermissionDays,
    total_absences_count: annualLeaveCount + yearlyPermissionCount,
    breakdown,
    records: approvedRecords,
  };
}

// Single-pass batch computation for GET /api/hr/overview: O(messages + archives + users) instead of O(users * messages)
function computeAllEmployeeLeaveStatsMap(db: Record<string, any>, users: any[], year = new Date().getFullYear()) {
  ensureHrCollections(db);
  const byUser = new Map<string, { seenKeys: Set<string>; records: any[] }>();
  const ensureBucket = (uid: string) => {
    let b = byUser.get(uid);
    if (!b) {
      b = { seenKeys: new Set<string>(), records: [] };
      byUser.set(uid, b);
    }
    return b;
  };

  for (const m of db.messages || []) {
    if (!m || m.deleted || m.type !== "form_approval" || !m.form_approval) continue;
    const appr = m.form_approval;
    if (appr.form_type !== "leave") continue;
    if (String(appr.status || "").toLowerCase() !== "approved") continue;
    const uid = String(appr.requester_id || m.sender_id || m.user_id || "");
    if (!uid) continue;
    const fields = appr.fields || {};
    const selectedDates = normalizeWeekdayDatesServer(fields.selected_dates || fields.leave_dates);
    const startDate = String(fields.start_date || fields.date_start || selectedDates[0] || "").slice(0, 10);
    const endDate = String(fields.end_date || fields.date_end || selectedDates[selectedDates.length - 1] || startDate || "").slice(0, 10);
    const days = countDaysInCalendarYear(startDate, endDate, fields.duration_days ?? fields.days, m.created_at, year, selectedDates);
    if (days <= 0) continue;
    const bucket = ensureBucket(uid);
    const dedupKey = `msg:${m.id}`;
    if (bucket.seenKeys.has(dedupKey)) continue;
    bucket.seenKeys.add(dedupKey);
    const leaveCategory = String(fields.leave_category || fields.category || appr.title || "Cuti Tahunan").trim();
    bucket.records.push({
      id: m.id,
      source: "form_approval",
      leave_category: leaveCategory,
      start_date: startDate || String(m.created_at || "").slice(0, 10),
      end_date: endDate || startDate || String(m.created_at || "").slice(0, 10),
      ...(selectedDates.length > 0 ? { selected_dates: selectedDates } : {}),
      days,
      reason: String(fields.reason || appr.title || "").trim(),
      created_at: m.created_at || new Date().toISOString(),
      deducts_annual_leave: isAnnualLeaveCategory(leaveCategory),
    });
  }

  for (const rec of db.employee_archives || []) {
    if (!rec || rec.category !== "leave") continue;
    if (String(rec.status || "").toLowerCase() !== "approved") continue;
    const uid = String(rec.employee_id || "");
    if (!uid) continue;
    const fields = rec.fields || {};
    const selectedDates = normalizeWeekdayDatesServer(fields.selected_dates || fields.leave_dates || rec.selected_dates);
    const startDate = String(rec.date_start || fields.start_date || fields.date_start || selectedDates[0] || "").slice(0, 10);
    const endDate = String(rec.date_end || fields.end_date || fields.date_end || selectedDates[selectedDates.length - 1] || startDate || "").slice(0, 10);
    const days = countDaysInCalendarYear(startDate, endDate, rec.duration_days ?? fields.duration_days ?? fields.days, rec.created_at, year, selectedDates);
    if (days <= 0) continue;
    const bucket = ensureBucket(uid);
    if (rec.message_id && bucket.seenKeys.has(`msg:${rec.message_id}`)) continue;
    const dedupKey = `arch:${rec.id}`;
    if (bucket.seenKeys.has(dedupKey)) continue;
    bucket.seenKeys.add(dedupKey);
    const leaveCategory = String(
      rec.sub_category || fields.leave_category || fields.category || rec.title || "Izin"
    ).trim();
    bucket.records.push({
      id: rec.id,
      source: "employee_archive",
      leave_category: leaveCategory,
      start_date: startDate || String(rec.created_at || "").slice(0, 10),
      end_date: endDate || startDate || String(rec.created_at || "").slice(0, 10),
      ...(selectedDates.length > 0 ? { selected_dates: selectedDates } : {}),
      days,
      reason: String(rec.reason || fields.reason || rec.title || "").trim(),
      created_at: rec.created_at || new Date().toISOString(),
      deducts_annual_leave: isAnnualLeaveCategory(leaveCategory),
    });
  }

  for (const hrRec of db.hr_leave_records || []) {
    if (!hrRec || !hrRec.user_id) continue;
    const uid = String(hrRec.user_id);
    const selectedDates = normalizeWeekdayDatesServer(hrRec.selected_dates);
    const startDate = String(hrRec.start_date || selectedDates[0] || "").slice(0, 10);
    const endDate = String(hrRec.end_date || selectedDates[selectedDates.length - 1] || startDate || "").slice(0, 10);
    const days = countDaysInCalendarYear(startDate, endDate, hrRec.days, hrRec.created_at, year, selectedDates);
    if (days <= 0) continue;
    const bucket = ensureBucket(uid);
    const dedupKey = `hr:${hrRec.id}`;
    if (bucket.seenKeys.has(dedupKey)) continue;
    bucket.seenKeys.add(dedupKey);
    const leaveCategory = String(hrRec.leave_category || "Cuti Tahunan").trim();
    bucket.records.push({
      id: hrRec.id,
      source: "hr_manual",
      leave_category: leaveCategory,
      start_date: startDate,
      end_date: endDate,
      ...(selectedDates.length > 0 ? { selected_dates: selectedDates } : {}),
      days,
      reason: String(hrRec.reason || "").trim(),
      created_at: hrRec.created_at || new Date().toISOString(),
      deducts_annual_leave: isAnnualLeaveCategory(leaveCategory),
    });
  }

  const result = new Map<string, any>();
  for (const user of users) {
    const uid = String(user?.user_id || "");
    const quotaRaw = Number(user?.annual_leave_quota);
    const annualLeaveQuota = Number.isFinite(quotaRaw) && quotaRaw >= 0 ? Math.min(60, Math.round(quotaRaw)) : 12;
    const annualLeaveAdjustment = getAnnualLeaveAdjustmentForYear(user, year);

    const approvedRecords = byUser.get(uid)?.records || [];
    let annualLeaveUsed = 0;
    let annualLeaveCount = 0;
    let yearlyPermissionCount = 0;
    let yearlyPermissionDays = 0;
    const breakdown = {
      sick_count: 0,
      urgent_count: 0,
      special_leave_count: 0,
      wfh_count: 0,
      other_count: 0,
    };

    for (const r of approvedRecords) {
      if (r.deducts_annual_leave) {
        annualLeaveUsed += r.days;
        annualLeaveCount += 1;
      } else {
        yearlyPermissionCount += 1;
        yearlyPermissionDays += r.days;
        const bucket = classifyNonAnnualPermission(r.leave_category);
        if (bucket === "sick") breakdown.sick_count += 1;
        else if (bucket === "urgent") breakdown.urgent_count += 1;
        else if (bucket === "special") breakdown.special_leave_count += 1;
        else if (bucket === "wfh") breakdown.wfh_count += 1;
        else breakdown.other_count += 1;
      }
    }

    const effectiveQuota = Math.max(0, annualLeaveQuota + annualLeaveAdjustment);
    const annualLeaveRemaining = Math.max(0, effectiveQuota - annualLeaveUsed);
    if (approvedRecords.length > 1) {
      approvedRecords.sort(
        (a, b) => new Date(b.start_date || b.created_at || 0).getTime() - new Date(a.start_date || a.created_at || 0).getTime()
      );
    }

    result.set(uid, {
      year,
      reset_policy: "annual_jan_1",
      reset_date: `${year}-01-01`,
      next_reset_date: `${year + 1}-01-01`,
      annual_leave_quota: annualLeaveQuota,
      annual_leave_adjustment: annualLeaveAdjustment,
      annual_leave_effective_quota: effectiveQuota,
      annual_leave_used: annualLeaveUsed,
      annual_leave_count: annualLeaveCount,
      annual_leave_remaining: annualLeaveRemaining,
      yearly_permission_count: yearlyPermissionCount,
      yearly_permission_days: yearlyPermissionDays,
      total_absences_count: annualLeaveCount + yearlyPermissionCount,
      breakdown,
      records: approvedRecords,
    });
  }
  return result;
}

function computeDaysRemaining(endDate?: string | null): number | null {
  if (!endDate || !ISO_DATE_RE.test(String(endDate).slice(0, 10))) return null;
  const str = String(endDate).slice(0, 10);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endStart = new Date(`${str}T00:00:00`);
  if (Number.isNaN(endStart.getTime())) return null;
  return Math.round((endStart.getTime() - todayStart.getTime()) / 86400000);
}

function getContractMilestone(daysRemaining: number | null): "expired" | "h7" | "h14" | "h30" | null {
  if (daysRemaining === null) return null;
  if (daysRemaining < 0) return "expired";
  if (daysRemaining <= 7) return "h7";
  if (daysRemaining <= 14) return "h14";
  if (daysRemaining <= 30) return "h30";
  return null;
}

function escapeHtml(raw: any): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatRupiahServer(amount: any): string {
  const n = Number(amount);
  if (!Number.isFinite(n)) return "Rp 0";
  const sign = n < 0 ? "-" : "";
  return `${sign}Rp ${Math.round(Math.abs(n)).toLocaleString("id-ID")}`;
}

export function evaluateContractReminders(deps: HrHubDeps) {
  const { db, createNotification, saveDbToFile } = deps;
  ensureHrCollections(db);

  const hrUsers = (db.users || []).filter(
    (u: any) =>
      u &&
      !u.is_bot &&
      u.role !== "assistant" &&
      u.status !== "suspended" &&
      (u.role === "hr" || u.role === "super_admin")
  );

  const alerts: any[] = [];
  let mutated = false;

  for (const u of db.users || []) {
    if (!u || u.is_bot || u.role === "assistant" || u.status === "suspended") continue;
    if (!isContractOrProbationStatus(u.employment_status)) continue;
    if (!u.contract_end) continue;

    const daysRemaining = computeDaysRemaining(u.contract_end);
    const milestone = getContractMilestone(daysRemaining);
    if (!milestone) continue;

    const statusLabel = getContractPeriodLabelServer(u.employment_status);
    const reminderKey = `${u.user_id}:${String(u.contract_end).slice(0, 10)}`;

    let tracking = (db.hr_contract_reminders || []).find((r: any) => r && r.key === reminderKey);
    if (!tracking) {
      tracking = {
        key: reminderKey,
        user_id: u.user_id,
        contract_end: String(u.contract_end).slice(0, 10),
        notified_milestones: [],
        task_id: null,
        task_key: null,
        created_at: new Date().toISOString(),
      };
      db.hr_contract_reminders.push(tracking);
      mutated = true;
    }

    // Verify linked task still exists
    if (tracking.task_id) {
      const stillExists = (db.tasks || []).some((t: any) => t && t.id === tracking.task_id);
      if (!stillExists) {
        tracking.task_id = null;
        tracking.task_key = null;
        mutated = true;
      }
    }

    if (!Array.isArray(tracking.notified_milestones)) tracking.notified_milestones = [];
    if (!tracking.notified_milestones.includes(milestone) && hrUsers.length > 0) {
      tracking.notified_milestones.push(milestone);
      mutated = true;

      const milestoneTitle =
        milestone === "expired"
          ? `Masa ${statusLabel} Lewat Tenggat: ${u.name}`
          : milestone === "h7"
          ? `Pengingat H-7 ${statusLabel}: ${u.name}`
          : milestone === "h14"
          ? `Pengingat H-14 ${statusLabel}: ${u.name}`
          : `Memasuki Bulan Akhir ${statusLabel} (H-30): ${u.name}`;

      const milestoneBody =
        daysRemaining !== null && daysRemaining < 0
          ? `${u.name} (${u.department || "Umum"}) telah melewati akhir masa ${statusLabel.toLowerCase()} pada ${u.contract_end}. Segera evaluasi atau jadikan Card Task.`
          : `${u.name} (${u.department || "Umum"}) memasuki sisa ${daysRemaining} hari masa ${statusLabel.toLowerCase()} (berakhir ${u.contract_end}). Klik untuk jadikan Card Task evaluasi.`;

      for (const hrU of hrUsers) {
        createNotification({
          user_id: hrU.user_id,
          title: milestoneTitle,
          body: milestoneBody,
          type: "hr_contract_reminder",
          category: "hr",
          contract_user_id: u.user_id,
          contract_employee_name: u.name,
          contract_end: String(u.contract_end).slice(0, 10),
          contract_status_label: statusLabel,
          milestone,
          link: `/hr?tab=employees&highlight=${u.user_id}`,
        });
      }
    }

    alerts.push({
      user_id: u.user_id,
      name: u.name,
      avatar: u.avatar || u.picture || "",
      department: u.department || "Umum",
      job_title: u.job_title || "",
      employment_status: u.employment_status,
      status_label: statusLabel,
      contract_start: u.contract_start || null,
      contract_end: String(u.contract_end).slice(0, 10),
      days_remaining: daysRemaining,
      milestone,
      task_id: tracking.task_id || null,
      task_key: tracking.task_key || null,
    });
  }

  alerts.sort((a, b) => (a.days_remaining ?? 999) - (b.days_remaining ?? 999));

  if (mutated) {
    saveDbToFile(false);
  }
  return alerts;
}

function formatShortDateServer(isoStr?: string | null): string {
  if (!isoStr) return "—";
  const str = String(isoStr).slice(0, 10);
  const d = new Date(`${str}T00:00:00`);
  if (Number.isNaN(d.getTime())) return str;
  return d.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}

function buildOfferingEmailHtml(opts: {
  workspaceName: string;
  candidateName: string;
  position: string;
  department: string;
  previousSalary: number;
  expectedSalary: number;
  offeredBase: number;
  allowances?: Array<{ label: string; amount: number }>;
  totalAllowances: number;
  totalMonthly: number;
  startDate: string;
  validUntil: string;
  contractStart?: string;
  contractEnd?: string;
  employmentStatus?: string;
  employmentLabel: string;
  benefitsNote?: string;
  message: string;
}) {
  const vsPrev = opts.previousSalary > 0 ? opts.totalMonthly - opts.previousSalary : null;
  const vsPrevPct =
    opts.previousSalary > 0 ? Math.round(((opts.totalMonthly - opts.previousSalary) / opts.previousSalary) * 100) : null;
  const needsPeriod = isContractOrProbationStatus(opts.employmentStatus || opts.employmentLabel);
  const periodLabel = getContractPeriodLabelServer(opts.employmentStatus || opts.employmentLabel);
  const allowancesList = Array.isArray(opts.allowances)
    ? opts.allowances.filter((a) => String(a?.label || "").trim() && Number(a?.amount) > 0)
    : [];
  const messageHtml = opts.message
    ? escapeHtml(opts.message).replace(/\r?\n/g, "<br/>")
    : `Terima kasih telah mengikuti proses rekrutmen bersama <strong>${escapeHtml(opts.workspaceName)}</strong>. Dengan senang hati kami mengirimkan dokumen resmi Offering Letter untuk posisi <strong>${escapeHtml(opts.position)}</strong>.`;
  const cleanBenefits = String(opts.benefitsNote || "").trim();

  const allowanceRows = allowancesList
    .map(
      (a) => `
        <tr>
          <td style="padding:5px 0;font-size:13px;color:#475569;">${escapeHtml(a.label)}</td>
          <td align="right" style="padding:5px 0;font-size:13px;font-weight:600;color:#0f172a;font-variant-numeric:tabular-nums;">${escapeHtml(formatRupiahServer(a.amount))}</td>
        </tr>`
    )
    .join("");

  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="620" cellspacing="0" cellpadding="0" style="max-width:620px;width:100%;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:26px 32px 18px;border-bottom:1px solid #f1f5f9;">
              <div style="font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#FF5364;">OFFICIAL OFFERING LETTER</div>
              <h1 style="margin:6px 0 4px;font-size:21px;line-height:1.3;color:#0f172a;">Penawaran Kerja — ${escapeHtml(opts.position)}</h1>
              <p style="margin:0;font-size:13px;color:#475569;">${escapeHtml(opts.workspaceName)} · Divisi ${escapeHtml(opts.department || "Umum")}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 32px;">
              <div style="margin:0 0 18px;font-size:13.5px;line-height:1.65;color:#334155;">${messageHtml}</div>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:16px;">
                <tr>
                  <td style="padding:14px 18px;">
                    <div style="font-size:11px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;color:#64748b;margin-bottom:8px;">DETAIL KEPEGAWAIAN</div>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                      <tr>
                        <td style="padding:3px 0;font-size:13px;color:#475569;">Nama Kandidat</td>
                        <td align="right" style="padding:3px 0;font-size:13px;font-weight:700;color:#0f172a;">${escapeHtml(opts.candidateName)}</td>
                      </tr>
                      <tr>
                        <td style="padding:3px 0;font-size:13px;color:#475569;">Posisi &amp; Divisi</td>
                        <td align="right" style="padding:3px 0;font-size:13px;font-weight:700;color:#0f172a;">${escapeHtml(opts.position)} · ${escapeHtml(opts.department || "Umum")}</td>
                      </tr>
                      <tr>
                        <td style="padding:3px 0;font-size:13px;color:#475569;">Status Kepegawaian</td>
                        <td align="right" style="padding:3px 0;font-size:13px;font-weight:700;color:#0f172a;">${escapeHtml(opts.employmentLabel)}</td>
                      </tr>
                      ${needsPeriod && (opts.contractStart || opts.contractEnd) ? `
                      <tr>
                        <td style="padding:3px 0;font-size:13px;color:#475569;">Periode ${escapeHtml(periodLabel)}</td>
                        <td align="right" style="padding:3px 0;font-size:13px;font-weight:700;color:#0f172a;">${escapeHtml(formatShortDateServer(opts.contractStart))} – ${escapeHtml(formatShortDateServer(opts.contractEnd))}</td>
                      </tr>` : ""}
                      ${opts.startDate ? `
                      <tr>
                        <td style="padding:3px 0;font-size:13px;color:#475569;">Rencana Mulai Kerja</td>
                        <td align="right" style="padding:3px 0;font-size:13px;font-weight:700;color:#0f172a;">${escapeHtml(formatShortDateServer(opts.startDate))}</td>
                      </tr>` : ""}
                      ${opts.validUntil ? `
                      <tr>
                        <td style="padding:3px 0;font-size:13px;color:#475569;">Batas Waktu Respon</td>
                        <td align="right" style="padding:3px 0;font-size:13px;font-weight:700;color:#FF5364;">${escapeHtml(formatShortDateServer(opts.validUntil))}</td>
                      </tr>` : ""}
                    </table>
                  </td>
                </tr>
              </table>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:16px;">
                <tr>
                  <td style="padding:16px 18px;">
                    <div style="font-size:11px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;color:#64748b;margin-bottom:8px;">RINCIAN KOMPENSASI BULANAN</div>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                      <tr>
                        <td style="padding:5px 0;font-size:13px;color:#475569;">Gaji Pokok</td>
                        <td align="right" style="padding:5px 0;font-size:14px;font-weight:700;color:#0f172a;font-variant-numeric:tabular-nums;">${escapeHtml(formatRupiahServer(opts.offeredBase))}</td>
                      </tr>
                      ${allowanceRows}
                      ${!allowanceRows && opts.totalAllowances > 0 ? `
                      <tr>
                        <td style="padding:5px 0;font-size:13px;color:#475569;">Total Tunjangan Tetap</td>
                        <td align="right" style="padding:5px 0;font-size:13px;font-weight:600;color:#0f172a;font-variant-numeric:tabular-nums;">${escapeHtml(formatRupiahServer(opts.totalAllowances))}</td>
                      </tr>` : ""}
                      <tr>
                        <td style="padding:10px 0 4px;border-top:1px solid #cbd5e1;font-size:14px;font-weight:700;color:#0f172a;">Total Paket Bulanan</td>
                        <td align="right" style="padding:10px 0 4px;border-top:1px solid #cbd5e1;font-size:17px;font-weight:800;color:#FF5364;font-variant-numeric:tabular-nums;">${escapeHtml(formatRupiahServer(opts.totalMonthly))}</td>
                      </tr>
                      <tr>
                        <td style="padding:2px 0 0;font-size:12px;color:#64748b;">Estimasi Tahunan (13x termasuk THR)</td>
                        <td align="right" style="padding:2px 0 0;font-size:12px;font-weight:700;color:#334155;font-variant-numeric:tabular-nums;">${escapeHtml(formatRupiahServer(opts.totalMonthly * 13))}</td>
                      </tr>
                    </table>
                    ${opts.previousSalary > 0 || opts.expectedSalary > 0 ? `
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:10px;padding-top:10px;border-top:1px dashed #cbd5e1;">
                      <tr>
                        <td style="font-size:12px;color:#64748b;">Gaji Sebelumnya: <strong style="color:#334155;">${escapeHtml(formatRupiahServer(opts.previousSalary))}</strong></td>
                        <td align="right" style="font-size:12px;color:#64748b;">Ekspektasi: <strong style="color:#334155;">${escapeHtml(formatRupiahServer(opts.expectedSalary))}</strong></td>
                      </tr>
                      ${vsPrev !== null && vsPrevPct !== null ? `
                      <tr>
                        <td colspan="2" style="padding-top:6px;font-size:12px;color:${vsPrev >= 0 ? "#15803d" : "#b45309"};font-weight:600;">
                          Perubahan dibanding gaji sebelumnya: ${vsPrev >= 0 ? "+" : ""}${escapeHtml(formatRupiahServer(vsPrev))} (${vsPrevPct >= 0 ? "+" : ""}${vsPrevPct}%)
                        </td>
                      </tr>` : ""}
                    </table>` : ""}
                  </td>
                </tr>
              </table>

              ${cleanBenefits ? `
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:16px;">
                <tr>
                  <td style="padding:14px 18px;">
                    <div style="font-size:11px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;color:#64748b;margin-bottom:6px;">CATATAN &amp; BENEFIT TAMBAHAN</div>
                    <div style="font-size:13px;line-height:1.6;color:#334155;">${escapeHtml(cleanBenefits).replace(/\r?\n/g, "<br/>")}</div>
                  </td>
                </tr>
              </table>` : ""}

              <p style="margin:0;font-size:12.5px;line-height:1.6;color:#475569;">
                Mohon meninjau dokumen penawaran di atas dan menyampaikan konfirmasi persetujuan atau jadwal diskusi lanjutan dengan membalas email ini sebelum batas waktu respon.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:14px 32px;background:#f8fafc;border-top:1px solid #f1f5f9;font-size:11px;color:#94a3b8;">
              Dikirim oleh Tim HR ${escapeHtml(opts.workspaceName)} · Dokumen Offering Letter resmi untuk ${escapeHtml(opts.candidateName)}.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.trim();
}

export function registerHrHubRoutes(app: Express, deps: HrHubDeps) {
  const {
    db,
    getReqUser,
    sanitizeUser,
    saveDbToFile,
    broadcast,
    createNotification,
    syncUserOrgAndDepartment,
    normalizeEmployeeOrgLevel,
    computeProfileCompletion,
    createAuditLog,
  } = deps;

  ensureHrCollections(db);

  const requireHr = (req: Request, res: Response): any | null => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) {
      res.status(401).json({ detail: "Silakan login terlebih dahulu." });
      return null;
    }
    if (db.workspace?.hr_enabled === false) {
      res.status(403).json({
        detail: "Modul HR Hub sedang dinonaktifkan di workspace ini.",
      });
      return null;
    }
    if (!canAccessHrHubServer(reqUser)) {
      res.status(403).json({
        detail: "Fitur HR Hub khusus untuk pengguna dengan role Human Resource (HR) yang ditetapkan Admin.",
      });
      return null;
    }
    return reqUser;
  };

  // GET /api/hr/my-leave-balance — Current user's own annual leave quota & usage (for Leave Approval form)
  app.get("/api/hr/my-leave-balance", (req, res) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) {
      return res.status(401).json({ detail: "Silakan login terlebih dahulu." });
    }
    ensureHrCollections(db);
    const yearParam = Number(req.query.year);
    const activeYear = Number.isFinite(yearParam) && yearParam >= 2020 && yearParam <= 2100
      ? yearParam
      : new Date().getFullYear();
    const liveUser = (db.users || []).find((u: any) => u && u.user_id === reqUser.user_id) || reqUser;
    const leaveStats = computeEmployeeLeaveStats(db, liveUser, activeYear);
    res.json({
      user_id: reqUser.user_id,
      ...leaveStats,
    });
  });

  // GET /api/hr/overview — Full HR Hub payload (Active Employees + Leave/Izin Stats + Contract Alerts + Recruitment)
  app.get("/api/hr/overview", (req, res) => {
    const reqUser = requireHr(req, res);
    if (!reqUser) return;
    ensureHrCollections(db);

    const yearParam = Number(req.query.year);
    const activeYear = Number.isFinite(yearParam) && yearParam >= 2020 && yearParam <= 2100
      ? yearParam
      : new Date().getFullYear();

    const contractAlerts = evaluateContractReminders(deps);
    const alertByUserId = new Map(contractAlerts.map((a: any) => [a.user_id, a]));

    const humanUsers = (db.users || []).filter(
      (u: any) => u && !u.is_bot && u.role !== "assistant" && u.status !== "deleted"
    );
    const leaveStatsMap = computeAllEmployeeLeaveStatsMap(db, humanUsers, activeYear);

    const employees = humanUsers.map((u: any) => {
      const safe = sanitizeUser(u);
      const leaveStats = leaveStatsMap.get(String(u.user_id || "")) || computeEmployeeLeaveStats(db, u, activeYear);
      const daysRemaining = isContractOrProbationStatus(u.employment_status)
        ? computeDaysRemaining(u.contract_end)
        : null;
      const alertInfo = alertByUserId.get(u.user_id) || null;
      const resolvedDept = u.department || u.division || "Umum";
      return {
        ...safe,
        role: u.role || "employee",
        department: resolvedDept,
        division: u.division || resolvedDept,
        team: u.team || "",
        work_mode: u.work_mode || "",
        office: u.office || "",
        city: u.city || "",
        custom_location: u.custom_location || "",
        phone: u.phone || "",
        manager_id: u.manager_id || null,
        employee_id: u.employee_id || "",
        employment_status: u.employment_status || "",
        join_date: u.join_date || "",
        contract_start: u.contract_start || null,
        contract_end: u.contract_end || null,
        contract_days_remaining: daysRemaining,
        contract_milestone: alertInfo?.milestone || null,
        contract_task_id: alertInfo?.task_id || null,
        contract_task_key: alertInfo?.task_key || null,
        annual_leave_quota: leaveStats.annual_leave_quota,
        annual_leave_adjustment: leaveStats.annual_leave_adjustment,
        hr_notes: u.hr_notes || "",
        leave_stats: leaveStats,
      };
    }).sort((a: any, b: any) => {
      const nameA = String(a?.name || a?.email || "").trim();
      const nameB = String(b?.name || b?.email || "").trim();
      return nameA.localeCompare(nameB, "id", { sensitivity: "base" });
    });

    const offeringsByCand = new Map<string, any[]>();
    for (const off of db.hr_offerings || []) {
      if (!off?.candidate_id) continue;
      const arr = offeringsByCand.get(off.candidate_id) || [];
      arr.push(off);
      offeringsByCand.set(off.candidate_id, arr);
    }

    const candidates = (db.hr_candidates || [])
      .map((c: any) => {
        const offs = (offeringsByCand.get(c.id) || []).sort(
          (a: any, b: any) => new Date(b.updated_at || b.created_at || 0).getTime() - new Date(a.updated_at || a.created_at || 0).getTime()
        );
        return {
          ...c,
          offerings: offs,
          latest_offering: offs[0] || null,
        };
      })
      .sort(
        (a: any, b: any) => new Date(b.updated_at || b.created_at || 0).getTime() - new Date(a.updated_at || a.created_at || 0).getTime()
      );

    const wsDivisions: string[] = Array.isArray(db.workspace?.divisions)
      ? db.workspace.divisions.map((d: any) => String(d || "").trim()).filter(Boolean)
      : [];
    const divisions = Array.from(
      new Set<string>(
        wsDivisions.length > 0
          ? wsDivisions
          : employees
              .map((e: any) => String(e.department || "").trim())
              .filter((d: string) => Boolean(d) && d.toLowerCase() !== "umum")
      )
    ).sort((a: string, b: string) => a.localeCompare(b, "id", { sensitivity: "base" }));

    const boards = (db.boards || []).map((b: any) => ({
      id: b.id,
      name: b.name,
      department: b.department || "",
      color: b.color || "#FF5364",
    }));

    res.json({
      year: activeYear,
      employees,
      contract_alerts: contractAlerts,
      candidates,
      divisions,
      boards,
    });
  });

  // POST /api/hr/employees — Add a new active employee directly from HR Sheet (also acts as automatic pre-filled workspace invite)
  app.post("/api/hr/employees", (req, res) => {
    const reqUser = requireHr(req, res);
    if (!reqUser) return;
    ensureHrCollections(db);

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    if (!name) return res.status(400).json({ detail: "Nama lengkap karyawan wajib diisi." });
    const emailParts = email.split("@");
    if (!email || emailParts.length !== 2 || !emailParts[0] || !emailParts[1].includes(".")) {
      return res.status(400).json({ detail: "Alamat email karyawan yang valid wajib diisi." });
    }

    const activeSlug = deps.getActiveRoomSlug ? deps.getActiveRoomSlug() : "asli-workspace";
    if (deps.findAccountExistingRoom) {
      const existingBinding = deps.findAccountExistingRoom(email, activeSlug);
      if (existingBinding) {
        return res.status(409).json({
          code: "ACCOUNT_ALREADY_IN_WORKSPACE",
          detail: `Email ${email} sudah terdaftar di workspace "${existingBinding.meta?.name || existingBinding.slug}". 1 akun Google hanya dapat masuk ke 1 workspace.`,
        });
      }
    }

    const existingSameRoom = (db.users || []).find(
      (u: any) => u && String(u.email || "").toLowerCase().trim() === email
    );
    if (existingSameRoom && existingSameRoom.status === "active") {
      return res.status(409).json({ detail: "Email tersebut sudah terdaftar sebagai karyawan aktif di workspace." });
    }
    if (existingSameRoom && (existingSameRoom.status === "inactive" || existingSameRoom.status === "rejected")) {
      return res.status(409).json({
        detail: "Email tersebut sudah ada di workspace dengan status nonaktif/ditolak. Aktifkan kembali dari daftar anggota jika ingin menggunakannya lagi.",
      });
    }

    if (deps.checkRoomMemberQuota) {
      const qCheck = deps.checkRoomMemberQuota(activeSlug);
      if (qCheck?.exceeded) {
        return res.status(402).json({
          code: "QUOTA_EXCEEDED",
          detail: `Kuota anggota paket ${qCheck.plan?.name || ""} (maks. ${qCheck.max} anggota aktif) sudah penuh (${qCheck.current}/${qCheck.max}). Upgrade paket di Pengaturan -> Langganan & Kuota terlebih dahulu.`,
          quota: qCheck,
        });
      }
    }

    const ALLOWED_HR_ROLES = new Set([
      "super_admin",
      "workspace_admin",
      "hr",
      "department_manager",
      "project_manager",
      "employee",
      "guest",
    ]);
    let assignedRole = "employee";
    if (body.role !== undefined && ALLOWED_HR_ROLES.has(String(body.role).trim())) {
      const requestedRole = String(body.role).trim();
      if (requestedRole === "super_admin") {
        if (reqUser.role === "super_admin") assignedRole = "super_admin";
      } else if (["super_admin", "workspace_admin"].includes(reqUser.role)) {
        assignedRole = requestedRole;
      }
    }

    const employmentStatus = String(body.employment_status || "").trim();
    const contractCheck = validateContractDateRange(employmentStatus, body.contract_start, body.contract_end);
    if (!contractCheck.ok) {
      return res.status(400).json({ detail: contractCheck.detail });
    }
    const birthCheck = validateBirthDateValue(body.birth_date);
    if (body.birth_date !== undefined && !birthCheck.ok) {
      return res.status(400).json({ detail: "Format tanggal lahir tidak valid (gunakan MM-DD)." });
    }

    const cleanLevel = normalizeEmployeeOrgLevel(body.org_level) || "Staff";
    const department = String(body.department || body.division || "General").trim() || "General";
    const quotaNum = Number(body.annual_leave_quota);
    const annualLeaveQuota = Number.isFinite(quotaNum) && quotaNum >= 0 ? Math.min(60, Math.round(quotaNum)) : 12;

    const nowIso = new Date().toISOString();
    const parsedSkills = Array.isArray(body.skills)
      ? body.skills.map((s: any) => String(s).trim()).filter(Boolean)
      : String(body.skills || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);

    let targetUser: any;
    if (existingSameRoom && existingSameRoom.status === "pending") {
      // Promote existing pending access-request account using HR's authoritative data
      Object.assign(existingSameRoom, {
        name,
        nickname: String(body.nickname || name.split(" ")[0] || name).trim(),
        role: assignedRole,
        status: "active",
        job_title: String(body.job_title || existingSameRoom.job_title || "Staff Member").trim(),
        department,
        division: department,
        team: String(body.team || "").trim(),
        org_level: cleanLevel,
        manager_id: body.manager_id ? String(body.manager_id).trim() : null,
        employee_id: String(body.employee_id || "").trim(),
        employment_status: employmentStatus,
        contract_start: contractCheck.contract_start,
        contract_end: contractCheck.contract_end,
        join_date: String(body.join_date || existingSameRoom.join_date || nowIso.slice(0, 10)).slice(0, 10),
        birth_date: body.birth_date !== undefined ? birthCheck.value : (existingSameRoom.birth_date || ""),
        portrait_photo_url: body.portrait_photo_url !== undefined ? String(body.portrait_photo_url || "").trim() : (existingSameRoom.portrait_photo_url || ""),
        portrait_photo_id: body.portrait_photo_id !== undefined ? String(body.portrait_photo_id || "").trim() : (existingSameRoom.portrait_photo_id || ""),
        phone: String(body.phone || existingSameRoom.phone || "").trim(),
        work_mode: String(body.work_mode || existingSameRoom.work_mode || "On-site").trim(),
        office: String(body.office || "").trim(),
        city: String(body.city || "").trim(),
        custom_location: String(body.custom_location || "").trim(),
        skills: parsedSkills,
        annual_leave_quota: annualLeaveQuota,
        annual_leave_adjustment: existingSameRoom.annual_leave_adjustment || 0,
        hr_notes: String(body.hr_notes || "").trim(),
        availability_status: existingSameRoom.availability_status || "online",
        token_version: existingSameRoom.token_version || 1,
        onboarded: true,
        onboarding_completed: true,
        personal_setup_pending: false,
        hr_pre_registered: true,
        room_code_verified: false,
        created_by_hr: reqUser.user_id,
        updated_at: nowIso,
      });
      targetUser = existingSameRoom;
    } else {
      const newUserId = `user_hr_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
      targetUser = {
        user_id: newUserId,
        email,
        name,
        nickname: String(body.nickname || name.split(" ")[0] || name).trim(),
        role: assignedRole,
        status: "active",
        job_title: String(body.job_title || "Staff Member").trim(),
        department,
        division: department,
        team: String(body.team || "").trim(),
        org_level: cleanLevel,
        manager_id: body.manager_id ? String(body.manager_id).trim() : null,
        employee_id: String(body.employee_id || "").trim(),
        employment_status: employmentStatus,
        contract_start: contractCheck.contract_start,
        contract_end: contractCheck.contract_end,
        join_date: String(body.join_date || nowIso.slice(0, 10)).slice(0, 10),
        birth_date: body.birth_date !== undefined ? birthCheck.value : "",
        portrait_photo_url: body.portrait_photo_url ? String(body.portrait_photo_url).trim() : "",
        portrait_photo_id: body.portrait_photo_id ? String(body.portrait_photo_id).trim() : "",
        phone: String(body.phone || "").trim(),
        work_mode: String(body.work_mode || "On-site").trim(),
        office: String(body.office || "").trim(),
        city: String(body.city || "").trim(),
        custom_location: String(body.custom_location || "").trim(),
        skills: parsedSkills,
        annual_leave_quota: annualLeaveQuota,
        annual_leave_adjustment: 0,
        hr_notes: String(body.hr_notes || "").trim(),
        availability_status: "online",
        online: false,
        token_version: 1,
        onboarded: true,
        onboarding_completed: true,
        personal_setup_pending: false,
        hr_pre_registered: true,
        room_code_verified: false,
        created_at: nowIso,
        updated_at: nowIso,
        created_by_hr: reqUser.user_id,
        can_access_hr: assignedRole === "super_admin" || assignedRole === "hr",
        can_access_sales: assignedRole === "super_admin",
        can_access_marketing: assignedRole === "super_admin",
        can_access_mini_studio: assignedRole === "super_admin",
      };
      db.users.push(targetUser);
    }

    const comp = computeProfileCompletion(targetUser);
    targetUser.is_verified = comp.isVerified;
    targetUser.profile_completion = comp.percent;

    // Clear any deleted-user tombstone so this HR-invited email never triggers re-onboarding
    deps.unmarkUserDeleted?.(targetUser.user_id, email);
    syncUserOrgAndDepartment(targetUser, { department });

    // Auto-approve any pending access requests for this email
    if (deps.autoApprovePendingAccessRequestsForEmail?.(email)) {
      broadcast({ type: "access_requests:changed" });
    }

    // Sync workspace invitation entry so HR creation acts identically to an invite (flips to used:true on first login)
    if (body.send_workspace_invite !== false) {
      if (!Array.isArray(db.invitations)) db.invitations = [];
      const existingInv = db.invitations.find(
        (inv: any) => inv && String(inv.email || "").toLowerCase().trim() === email
      );
      if (existingInv) {
        existingInv.role = assignedRole;
        existingInv.department = department;
        existingInv.invited_by = reqUser.user_id;
        existingInv.invited_by_name = reqUser.name || "HR";
        existingInv.source = "hr";
        existingInv.used = Boolean(targetUser.firebase_uid || targetUser.last_login_at);
        existingInv.status = existingInv.used ? "accepted" : "invited";
      } else {
        db.invitations.unshift({
          id: `inv_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
          email,
          role: assignedRole,
          department,
          invited_by: reqUser.user_id,
          invited_by_name: reqUser.name || "HR",
          source: "hr",
          used: false,
          status: "invited",
          created_at: nowIso,
        });
      }
    }

    createAuditLog?.(reqUser.user_id, `menambahkan & mengundang karyawan baru ${name} (${email} · ${department}) melalui HR Hub`);
    evaluateContractReminders(deps);
    saveDbToFile(true);
    broadcast({ type: "users:changed", user: sanitizeUser(targetUser) });
    broadcast({ type: "invitations:changed" });
    broadcast({ type: "org:changed", units: db.org_units });
    broadcast({ type: "groups:changed" });
    broadcast({ type: "conversations:changed" });
    broadcast({ type: "hr:changed", user_id: targetUser.user_id });

    res.status(201).json({
      ...sanitizeUser(targetUser),
      contract_start: targetUser.contract_start,
      contract_end: targetUser.contract_end,
      annual_leave_quota: targetUser.annual_leave_quota,
      leave_stats: computeEmployeeLeaveStats(db, targetUser),
    });
  });

  // PATCH /api/hr/employees/:id — Update HR & profile-synced employee fields (two-way sync with user profile)
  app.patch("/api/hr/employees/:id", (req, res) => {
    const reqUser = requireHr(req, res);
    if (!reqUser) return;
    ensureHrCollections(db);

    const target = (db.users || []).find((u: any) => u && u.user_id === req.params.id);
    if (!target) return res.status(404).json({ detail: "Karyawan tidak ditemukan." });

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const nextStatus =
      body.employment_status !== undefined
        ? String(body.employment_status || "").trim()
        : target.employment_status;
    const nextStart = body.contract_start !== undefined ? body.contract_start : target.contract_start;
    const nextEnd = body.contract_end !== undefined ? body.contract_end : target.contract_end;

    const contractCheck = validateContractDateRange(nextStatus, nextStart, nextEnd);
    if (!contractCheck.ok) {
      return res.status(400).json({ detail: contractCheck.detail });
    }

    // Role change RBAC: only Super Admin / Workspace Admin can change workspace role (and only Super Admin can touch super_admin)
    if (body.role !== undefined && String(body.role).trim() !== String(target.role || "employee")) {
      const requestedRole = String(body.role).trim();
      const ALLOWED_HR_ROLES = new Set([
        "super_admin",
        "workspace_admin",
        "hr",
        "department_manager",
        "project_manager",
        "employee",
        "guest",
      ]);
      if (!ALLOWED_HR_ROLES.has(requestedRole)) {
        return res.status(400).json({ detail: "Role tidak valid." });
      }
      if (!["super_admin", "workspace_admin"].includes(reqUser.role)) {
        return res.status(403).json({
          detail: "Hanya Super Admin atau Admin Workspace yang dapat mengubah Role akses akun.",
        });
      }
      if ((requestedRole === "super_admin" || target.role === "super_admin") && reqUser.role !== "super_admin") {
        return res.status(403).json({
          detail: "Hanya Super Admin yang dapat menetapkan atau mengubah role Super Admin.",
        });
      }
      target.role = requestedRole;
    }

    if (body.name !== undefined && String(body.name).trim()) {
      target.name = String(body.name).trim();
    }
    if (body.phone !== undefined) target.phone = String(body.phone || "").trim();
    if (body.employment_status !== undefined) target.employment_status = nextStatus;
    target.contract_start = contractCheck.contract_start;
    target.contract_end = contractCheck.contract_end;

    if (body.annual_leave_quota !== undefined) {
      const q = Number(body.annual_leave_quota);
      if (!Number.isFinite(q) || q < 0 || q > 60) {
        return res.status(400).json({ detail: "Jatah cuti tahunan harus antara 0 hingga 60 hari." });
      }
      target.annual_leave_quota = Math.round(q);
    }
    const targetYearRaw = Number(body.year);
    const targetLeaveYear = Number.isFinite(targetYearRaw) && targetYearRaw >= 2020 && targetYearRaw <= 2100
      ? Math.round(targetYearRaw)
      : new Date().getFullYear();
    if (body.annual_leave_adjustment !== undefined) {
      const adj = Number(body.annual_leave_adjustment);
      if (Number.isFinite(adj)) {
        const clampedAdj = Math.max(-30, Math.min(30, Math.round(adj)));
        if (!target.annual_leave_adjustments_by_year || typeof target.annual_leave_adjustments_by_year !== "object") {
          target.annual_leave_adjustments_by_year = {};
        }
        target.annual_leave_adjustments_by_year[String(targetLeaveYear)] = clampedAdj;
        target.annual_leave_adjustment_year = targetLeaveYear;
        if (targetLeaveYear === new Date().getFullYear()) {
          target.annual_leave_adjustment = clampedAdj;
        }
      }
    }
    if (body.employee_id !== undefined) target.employee_id = String(body.employee_id || "").trim();
    if (body.join_date !== undefined) target.join_date = String(body.join_date || "").slice(0, 10);
    if (body.birth_date !== undefined) {
      const birthCheck = validateBirthDateValue(body.birth_date);
      if (!birthCheck.ok) {
        return res.status(400).json({ detail: "Format tanggal lahir tidak valid (gunakan MM-DD)." });
      }
      target.birth_date = birthCheck.value;
    }
    if (body.portrait_photo_url !== undefined) {
      const rawPortrait = String(body.portrait_photo_url || "").trim();
      if (rawPortrait && !/^\/api\/files\/[a-zA-Z0-9_-]{3,120}(\?room=[a-z0-9-]+)?$/i.test(rawPortrait)) {
        return res.status(400).json({ detail: "URL foto potret 3:4 tidak valid." });
      }
      target.portrait_photo_url = rawPortrait;
      target.portrait_photo_id = rawPortrait
        ? String(body.portrait_photo_id || rawPortrait.split("/").pop()?.split("?")[0] || "").trim()
        : "";
    }
    if (body.job_title !== undefined) target.job_title = String(body.job_title || "").trim();
    const nextDeptRaw = body.department !== undefined ? body.department : body.division;
    if (nextDeptRaw !== undefined && String(nextDeptRaw).trim()) {
      const cleanDept = String(nextDeptRaw).trim();
      target.department = cleanDept;
      target.division = cleanDept;
    }
    if (body.team !== undefined) target.team = String(body.team || "").trim();
    if (body.manager_id !== undefined) {
      const cleanMgr = String(body.manager_id || "").trim();
      target.manager_id = cleanMgr && cleanMgr !== target.user_id ? cleanMgr : null;
    }
    if (body.org_level !== undefined) {
      target.org_level = normalizeEmployeeOrgLevel(body.org_level) || target.org_level || "Staff";
    }
    if (body.work_mode !== undefined) target.work_mode = String(body.work_mode || "").trim();
    if (body.office !== undefined) target.office = String(body.office || "").trim();
    if (body.city !== undefined) target.city = String(body.city || "").trim();
    if (body.custom_location !== undefined) target.custom_location = String(body.custom_location || "").trim();
    if (body.skills !== undefined) {
      target.skills = Array.isArray(body.skills)
        ? body.skills.map((s: any) => String(s).trim()).filter(Boolean)
        : String(body.skills || "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
    }
    if (body.hr_notes !== undefined) target.hr_notes = String(body.hr_notes || "").trim();
    target.updated_at = new Date().toISOString();

    syncUserOrgAndDepartment(target, { ...body, department: target.department, division: target.division });
    const comp = computeProfileCompletion(target);
    target.is_verified = comp.isVerified;
    target.profile_completion = comp.percent;

    evaluateContractReminders(deps);
    saveDbToFile(true);
    const safeUpdated = sanitizeUser(target);
    broadcast({ type: "users:changed", user: safeUpdated });
    broadcast({ type: "org:changed", units: db.org_units });
    broadcast({ type: "groups:changed" });
    broadcast({ type: "conversations:changed" });
    broadcast({ type: "hr:changed", user_id: target.user_id });
    broadcast({ type: "mini_studio:changed" });

    const daysRemaining = isContractOrProbationStatus(target.employment_status)
      ? computeDaysRemaining(target.contract_end)
      : null;

    const updatedLeaveStats = computeEmployeeLeaveStats(db, target, targetLeaveYear);
    res.json({
      ...safeUpdated,
      contract_start: target.contract_start,
      contract_end: target.contract_end,
      contract_days_remaining: daysRemaining,
      annual_leave_quota: target.annual_leave_quota,
      annual_leave_adjustment: updatedLeaveStats.annual_leave_adjustment,
      hr_notes: target.hr_notes || "",
      leave_stats: updatedLeaveStats,
    });
  });

  // POST /api/hr/employees/:id/leave-records — Log an approved leave/permission record manually from HR Sheet
  app.post("/api/hr/employees/:id/leave-records", (req, res) => {
    const reqUser = requireHr(req, res);
    if (!reqUser) return;
    ensureHrCollections(db);

    const target = (db.users || []).find((u: any) => u && u.user_id === req.params.id);
    if (!target) return res.status(404).json({ detail: "Karyawan tidak ditemukan." });

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const leaveCategory = String(body.leave_category || "Cuti Tahunan").trim();
    const resolved = resolveLeaveDatesSubmissionServer({
      rawSelectedDates: Array.isArray(body.selected_dates) ? body.selected_dates : undefined,
      startDate: body.start_date,
      endDate: body.end_date,
    });
    if (!resolved.ok) {
      return res.status(400).json({ detail: resolved.error });
    }
    const record = {
      id: `hrl_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      user_id: target.user_id,
      leave_category: leaveCategory,
      start_date: resolved.startDate,
      end_date: resolved.endDate,
      selected_dates: resolved.dates,
      days: resolved.durationDays,
      reason: String(body.reason || "").trim(),
      created_by: reqUser.user_id,
      created_at: new Date().toISOString(),
    };

    db.hr_leave_records.unshift(record);
    saveDbToFile(true);
    broadcast({ type: "hr:changed" });

    res.status(201).json({
      record,
      leave_stats: computeEmployeeLeaveStats(db, target),
    });
  });

  app.delete("/api/hr/leave-records/:recordId", (req, res) => {
    const reqUser = requireHr(req, res);
    if (!reqUser) return;
    ensureHrCollections(db);
    const idx = db.hr_leave_records.findIndex((r: any) => r && r.id === req.params.recordId);
    if (idx === -1) return res.status(404).json({ detail: "Catatan izin/cuti tidak ditemukan." });
    const [removed] = db.hr_leave_records.splice(idx, 1);
    saveDbToFile(true);
    broadcast({ type: "hr:changed" });
    const target = (db.users || []).find((u: any) => u && u.user_id === removed.user_id);
    res.json({
      success: true,
      leave_stats: target ? computeEmployeeLeaveStats(db, target) : null,
    });
  });

  // POST /api/hr/contracts/:userId/create-task — Quick Action: turn contract/probation expiry alert into a real Task Card
  app.post("/api/hr/contracts/:userId/create-task", (req, res) => {
    const reqUser = requireHr(req, res);
    if (!reqUser) return;
    ensureHrCollections(db);

    const target = (db.users || []).find((u: any) => u && u.user_id === req.params.userId);
    if (!target) return res.status(404).json({ detail: "Karyawan tidak ditemukan." });

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const statusLabel = getContractPeriodLabelServer(target.employment_status);
    const contractEnd = String(target.contract_end || "").slice(0, 10);
    const contractStart = String(target.contract_start || "").slice(0, 10);
    const daysRem = computeDaysRemaining(contractEnd);

    // Choose board: explicit board_id -> HRGA board -> target division board -> first board
    const allBoards = Array.isArray(db.boards) ? db.boards : [];
    const chosenBoard =
      (body.board_id && allBoards.find((b: any) => b.id === body.board_id)) ||
      allBoards.find((b: any) => /hr/i.test(String(b.name || b.department || ""))) ||
      allBoards.find((b: any) => String(b.department || "").toLowerCase() === String(target.department || "").toLowerCase()) ||
      allBoards[0] ||
      null;

    const existingNums = (db.tasks || [])
      .map((t: any) => {
        const m = String(t?.key || "").match(/TSK-(\d+)/i);
        return m ? Number(m[1]) : 0;
      })
      .filter((n: number) => Number.isFinite(n));
    const nextNum = (existingNums.length ? Math.max(...existingNums) : 0) + 1;
    const taskKey = `TSK-${String(nextNum).padStart(3, "0")}`;
    const taskId = `task_hr_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
    const nowIso = new Date().toISOString();

    const customTitle = String(body.title || "").trim();
    const title = customTitle || `Evaluasi ${statusLabel} — ${target.name}`;
    const customDeadline = String(body.deadline || "").slice(0, 10);
    const deadline = ISO_DATE_RE.test(customDeadline) ? customDeadline : (contractEnd || nowIso.slice(0, 10));
    const priority =
      body.priority ||
      (daysRem !== null && daysRem <= 7 ? "urgent" : daysRem !== null && daysRem <= 14 ? "high" : "medium");

    const assigneeIds = Array.isArray(body.assignee_ids) && body.assignee_ids.length > 0
      ? body.assignee_ids
      : [reqUser.user_id];

    const descHtml = [
      `<p><strong>Evaluasi Akhir Masa ${escapeHtml(statusLabel)}</strong></p>`,
      `<p>Karyawan: <strong>${escapeHtml(target.name)}</strong> (${escapeHtml(target.job_title || "Staff")} · Divisi ${escapeHtml(target.department || "Umum")})</p>`,
      contractStart || contractEnd
        ? `<p>Periode ${escapeHtml(statusLabel)}: <strong>${escapeHtml(contractStart || "-")}</strong> s/d <strong>${escapeHtml(contractEnd || "-")}</strong>${daysRem !== null ? ` (${daysRem < 0 ? `lewat ${Math.abs(daysRem)} hari` : `sisa ${daysRem} hari`})` : ""}</p>`
        : "",
      body.notes ? `<p>Catatan HR: ${escapeHtml(body.notes)}</p>` : "",
    ]
      .filter(Boolean)
      .join("");

    const task: any = {
      id: taskId,
      key: taskKey,
      title,
      description: descHtml,
      status: "todo",
      priority,
      board_id: chosenBoard?.id || null,
      department: chosenBoard?.department || target.department || "HRGA",
      item_type: "HR Evaluation",
      start_date: nowIso.slice(0, 10),
      deadline,
      due_date: deadline,
      assignee_ids: assigneeIds,
      requestor_ids: [reqUser.user_id],
      created_by: reqUser.user_id,
      creator_id: reqUser.user_id,
      checkpoints: [
        { id: `cp_${Date.now()}_1`, title: `Review performa ${target.name} bersama Reporting Line`, done: false },
        { id: `cp_${Date.now()}_2`, title: `Konfirmasi keputusan perpanjangan / pengangkatan ${statusLabel}`, done: false },
        { id: `cp_${Date.now()}_3`, title: "Siapkan dokumen kontrak / surat keputusan HR", done: false },
        { id: `cp_${Date.now()}_4`, title: "Komunikasikan keputusan akhir & update data HR Sheet", done: false },
      ],
      attachments: [],
      comments: [],
      archived: false,
      hr_contract_user_id: target.user_id,
      created_at: nowIso,
      updated_at: nowIso,
    };

    if (!Array.isArray(db.tasks)) db.tasks = [];
    db.tasks.unshift(task);

    const reminderKey = `${target.user_id}:${contractEnd}`;
    let tracking = (db.hr_contract_reminders || []).find((r: any) => r && r.key === reminderKey);
    if (!tracking) {
      tracking = {
        key: reminderKey,
        user_id: target.user_id,
        contract_end: contractEnd,
        notified_milestones: [],
        task_id: taskId,
        task_key: taskKey,
        created_at: nowIso,
      };
      db.hr_contract_reminders.push(tracking);
    } else {
      tracking.task_id = taskId;
      tracking.task_key = taskKey;
    }

    createAuditLog?.(reqUser.user_id, `membuat card task ${taskKey} untuk evaluasi ${statusLabel} ${target.name}`);
    saveDbToFile(true);
    broadcast({ type: "tasks:changed", task });
    broadcast({ type: "hr:changed" });

    res.status(201).json({ task, task_id: taskId, task_key: taskKey });
  });

  // -------------------------------------------------------------------------
  // RECRUITMENT PIPELINE & MOM INTERVIEW
  // -------------------------------------------------------------------------
  const ALLOWED_STAGES = new Set(["screening", "interview", "offering", "hired", "rejected"]);

  app.post("/api/hr/candidates", (req, res) => {
    const reqUser = requireHr(req, res);
    if (!reqUser) return;
    ensureHrCollections(db);

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const name = String(body.name || "").trim();
    if (!name) return res.status(400).json({ detail: "Nama calon karyawan wajib diisi." });

    const stage = ALLOWED_STAGES.has(String(body.stage || "").toLowerCase())
      ? String(body.stage).toLowerCase()
      : "screening";

    const rawScores = body.scores && typeof body.scores === "object" ? body.scores : {};
    const clampScore = (v: any) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 1 && n <= 5 ? Math.round(n * 10) / 10 : 0;
    };
    const scores = {
      technical: clampScore(rawScores.technical),
      communication: clampScore(rawScores.communication),
      culture_fit: clampScore(rawScores.culture_fit),
    };
    const nonZeroScores = Object.values(scores).filter((v) => v > 0);
    const avgScore = nonZeroScores.length
      ? Math.round((nonZeroScores.reduce((a, b) => a + b, 0) / nonZeroScores.length) * 10) / 10
      : 0;

    const rawMom = body.mom && typeof body.mom === "object" ? body.mom : {};
    const nowIso = new Date().toISOString();

    const candidate: any = {
      id: `cand_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      name,
      email: String(body.email || "").trim().toLowerCase(),
      phone: String(body.phone || "").trim(),
      position: String(body.position || "").trim(),
      department: String(body.department || "General").trim() || "General",
      stage,
      source: String(body.source || "").trim(),
      location: String(body.location || "").trim(),
      experience_years: Number(body.experience_years) || 0,
      skills: Array.isArray(body.skills)
        ? body.skills.map((s: any) => String(s).trim()).filter(Boolean)
        : String(body.skills || "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
      previous_salary: Math.max(0, Math.round(Number(body.previous_salary) || 0)),
      expected_salary: Math.max(0, Math.round(Number(body.expected_salary) || 0)),
      notice_period: String(body.notice_period || "").trim(),
      cv_attachment: body.cv_attachment && typeof body.cv_attachment === "object" ? body.cv_attachment : null,
      scores: { ...scores, average: avgScore },
      mom: {
        interview_date: String(rawMom.interview_date || "").slice(0, 10),
        interviewers: String(rawMom.interviewers || "").trim(),
        summary: String(rawMom.summary || "").trim(),
        strengths: String(rawMom.strengths || "").trim(),
        concerns: String(rawMom.concerns || "").trim(),
        recommendation: String(rawMom.recommendation || "").trim(),
        notes: String(rawMom.notes || "").trim(),
      },
      converted_user_id: null,
      created_by: reqUser.user_id,
      created_at: nowIso,
      updated_at: nowIso,
    };

    db.hr_candidates.unshift(candidate);
    saveDbToFile(true);
    broadcast({ type: "hr:changed" });
    res.status(201).json({ ...candidate, offerings: [], latest_offering: null });
  });

  app.patch("/api/hr/candidates/:id", (req, res) => {
    const reqUser = requireHr(req, res);
    if (!reqUser) return;
    ensureHrCollections(db);

    const cand = db.hr_candidates.find((c: any) => c && c.id === req.params.id);
    if (!cand) return res.status(404).json({ detail: "Data kandidat tidak ditemukan." });

    const body = req.body && typeof req.body === "object" ? req.body : {};
    if (body.name !== undefined && String(body.name).trim()) cand.name = String(body.name).trim();
    if (body.email !== undefined) cand.email = String(body.email || "").trim().toLowerCase();
    if (body.phone !== undefined) cand.phone = String(body.phone || "").trim();
    if (body.position !== undefined) cand.position = String(body.position || "").trim();
    if (body.department !== undefined) cand.department = String(body.department || "General").trim() || "General";
    if (body.stage !== undefined && ALLOWED_STAGES.has(String(body.stage).toLowerCase())) {
      cand.stage = String(body.stage).toLowerCase();
    }
    if (body.source !== undefined) cand.source = String(body.source || "").trim();
    if (body.location !== undefined) cand.location = String(body.location || "").trim();
    if (body.experience_years !== undefined) cand.experience_years = Math.max(0, Number(body.experience_years) || 0);
    if (body.notice_period !== undefined) cand.notice_period = String(body.notice_period || "").trim();
    if (body.skills !== undefined) {
      cand.skills = Array.isArray(body.skills)
        ? body.skills.map((s: any) => String(s).trim()).filter(Boolean)
        : String(body.skills || "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
    }
    if (body.previous_salary !== undefined) cand.previous_salary = Math.max(0, Math.round(Number(body.previous_salary) || 0));
    if (body.expected_salary !== undefined) cand.expected_salary = Math.max(0, Math.round(Number(body.expected_salary) || 0));
    if (body.cv_attachment !== undefined) cand.cv_attachment = body.cv_attachment || null;

    if (body.scores && typeof body.scores === "object") {
      const clampScore = (v: any) => {
        const n = Number(v);
        return Number.isFinite(n) && n >= 1 && n <= 5 ? Math.round(n * 10) / 10 : 0;
      };
      const merged = {
        technical: body.scores.technical !== undefined ? clampScore(body.scores.technical) : Number(cand.scores?.technical || 0),
        communication: body.scores.communication !== undefined ? clampScore(body.scores.communication) : Number(cand.scores?.communication || 0),
        culture_fit: body.scores.culture_fit !== undefined ? clampScore(body.scores.culture_fit) : Number(cand.scores?.culture_fit || 0),
      };
      const nz = Object.values(merged).filter((v) => v > 0);
      cand.scores = {
        ...merged,
        average: nz.length ? Math.round((nz.reduce((a, b) => a + b, 0) / nz.length) * 10) / 10 : 0,
      };
    }

    if (body.mom && typeof body.mom === "object") {
      cand.mom = {
        ...(cand.mom || {}),
        ...(body.mom.interview_date !== undefined ? { interview_date: String(body.mom.interview_date || "").slice(0, 10) } : {}),
        ...(body.mom.interviewers !== undefined ? { interviewers: String(body.mom.interviewers || "").trim() } : {}),
        ...(body.mom.summary !== undefined ? { summary: String(body.mom.summary || "").trim() } : {}),
        ...(body.mom.strengths !== undefined ? { strengths: String(body.mom.strengths || "").trim() } : {}),
        ...(body.mom.concerns !== undefined ? { concerns: String(body.mom.concerns || "").trim() } : {}),
        ...(body.mom.recommendation !== undefined ? { recommendation: String(body.mom.recommendation || "").trim() } : {}),
        ...(body.mom.notes !== undefined ? { notes: String(body.mom.notes || "").trim() } : {}),
      };
    }

    cand.updated_at = new Date().toISOString();
    saveDbToFile(true);
    broadcast({ type: "hr:changed" });

    const offs = (db.hr_offerings || []).filter((o: any) => o.candidate_id === cand.id);
    res.json({ ...cand, offerings: offs, latest_offering: offs[0] || null });
  });

  app.delete("/api/hr/candidates/:id", (req, res) => {
    const reqUser = requireHr(req, res);
    if (!reqUser) return;
    ensureHrCollections(db);
    const idx = db.hr_candidates.findIndex((c: any) => c && c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ detail: "Data kandidat tidak ditemukan." });
    db.hr_candidates.splice(idx, 1);
    db.hr_offerings = db.hr_offerings.filter((o: any) => o && o.candidate_id !== req.params.id);
    saveDbToFile(true);
    broadcast({ type: "hr:changed" });
    res.json({ success: true });
  });

  // POST /api/hr/candidates/:id/onboarding-task — Schedule onboarding date & auto-create HR PIC task card with 3 checkpoints
  app.post("/api/hr/candidates/:id/onboarding-task", (req, res) => {
    const reqUser = requireHr(req, res);
    if (!reqUser) return;
    ensureHrCollections(db);

    const cand = (db.hr_candidates || []).find((c: any) => c && c.id === req.params.id);
    if (!cand) return res.status(404).json({ detail: "Data kandidat tidak ditemukan." });

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const onboardingDate = String(body.onboarding_date || "").trim().slice(0, 10);
    if (!ISO_DATE_RE.test(onboardingDate)) {
      return res.status(400).json({ detail: "Tanggal onboarding wajib dipilih dengan format tanggal yang valid." });
    }

    const activeHumans = (db.users || []).filter(
      (u: any) => u && u.user_id && !u.is_bot && u.role !== "assistant" && u.status === "active"
    );
    const requestedPicId = String(body.pic_hr_id || "").trim();
    const matchedRequestedPic = requestedPicId
      ? activeHumans.find((u: any) => u.user_id === requestedPicId)
      : null;
    const defaultHrPic =
      activeHumans.find(
        (u: any) =>
          u.user_id === reqUser.user_id &&
          (u.role === "hr" || u.can_access_hr === true || /hr|human\s*resource/i.test(String(u.department || "")))
      ) ||
      activeHumans.find(
        (u: any) =>
          u.role === "hr" || u.can_access_hr === true || /hr|human\s*resource/i.test(String(u.department || ""))
      ) ||
      activeHumans.find((u: any) => u.user_id === reqUser.user_id) ||
      reqUser;
    const picHrUser = matchedRequestedPic || defaultHrPic;
    const picHrId = picHrUser?.user_id || reqUser.user_id;

    const allBoards = Array.isArray(db.boards) ? db.boards : [];
    const chosenBoard =
      (body.board_id && allBoards.find((b: any) => b.id === body.board_id)) ||
      allBoards.find((b: any) => /\b(hr|hrga|human\s*resource)\b/i.test(String(b.name || b.department || ""))) ||
      (picHrUser?.department
        ? allBoards.find((b: any) => String(b.department || "").toLowerCase() === String(picHrUser.department).toLowerCase())
        : null) ||
      (cand.department
        ? allBoards.find((b: any) => String(b.department || "").toLowerCase() === String(cand.department).toLowerCase())
        : null) ||
      allBoards[0] ||
      null;

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const resolvedDept = chosenBoard?.department || picHrUser?.department || cand.department || "HR";

    // Resolve initial non-done column status for target board
    const divStatusMap =
      db.workspace?.division_task_statuses && typeof db.workspace.division_task_statuses === "object"
        ? db.workspace.division_task_statuses
        : {};
    const matchedDivKey = Object.keys(divStatusMap).find(
      (k) => String(k || "").trim().toLowerCase() === String(resolvedDept || "").trim().toLowerCase()
    );
    const effectiveStatuses =
      matchedDivKey && Array.isArray(divStatusMap[matchedDivKey]) && divStatusMap[matchedDivKey].length > 0
        ? divStatusMap[matchedDivKey]
        : Array.isArray(db.workspace?.task_statuses) && db.workspace.task_statuses.length > 0
        ? db.workspace.task_statuses
        : [];
    const firstNonDone = effectiveStatuses.find((s: any) => {
      const k = typeof s === "string" ? s : s?.key;
      const isDone = typeof s === "object" && s?.is_done;
      return k && !isDone && String(k).toLowerCase() !== "done";
    });
    const initialStatus = firstNonDone ? (typeof firstNonDone === "string" ? firstNonDone : firstNonDone.key) : "todo";

    const buildDescriptionHtml = () => {
      const parts = [
        `<p><strong>Persiapan Onboarding Karyawan Baru</strong></p>`,
        `<p>Kandidat: <strong>${escapeHtml(cand.name)}</strong> — ${escapeHtml(cand.position || "Karyawan Baru")} (Divisi ${escapeHtml(cand.department || "Umum")})</p>`,
        `<p>Tanggal Onboarding: <strong>${escapeHtml(onboardingDate)}</strong></p>`,
        cand.email || cand.phone
          ? `<p>Kontak: ${escapeHtml([cand.email, cand.phone].filter(Boolean).join(" · "))}</p>`
          : "",
        cand.mom?.summary ? `<p>Ringkasan MOM Interview: ${escapeHtml(cand.mom.summary)}</p>` : "",
      ];
      return parts.filter(Boolean).join("");
    };

    if (!Array.isArray(db.tasks)) db.tasks = [];

    // Update existing active onboarding task if candidate already has one and caller did not request a duplicate
    const existingTask =
      cand.onboarding_task_id && body.force_new !== true
        ? db.tasks.find((t: any) => t && t.id === cand.onboarding_task_id && !t.archived)
        : null;

    let savedTask: any;
    let isUpdated = false;

    if (existingTask) {
      isUpdated = true;
      existingTask.title = `Onboarding Karyawan Baru — ${cand.name}${cand.position ? ` (${cand.position})` : ""}`;
      existingTask.description = buildDescriptionHtml();
      existingTask.deadline = onboardingDate;
      existingTask.due_date = onboardingDate;
      existingTask.hr_onboarding_date = onboardingDate;
      existingTask.assignee_id = picHrId;
      existingTask.assignee_ids = [picHrId];
      existingTask.collaborator_ids = Array.from(new Set([...(existingTask.collaborator_ids || []), picHrId]));
      if (Array.isArray(existingTask.checkpoints)) {
        existingTask.checkpoints = existingTask.checkpoints.map((cp: any) => ({
          ...cp,
          assignee_id: cp.assignee_id || picHrId,
          deadline: onboardingDate,
        }));
      }
      if (!Array.isArray(existingTask.activity)) existingTask.activity = [];
      existingTask.activity.unshift({
        id: `act_${nowMs}_${crypto.randomBytes(2).toString("hex")}`,
        actor_id: reqUser.user_id,
        action: `memperbarui jadwal onboarding ${cand.name} menjadi ${onboardingDate}`,
        task_id: existingTask.id,
        task_title: existingTask.title,
        created_at: nowIso,
      });
      existingTask.updated_at = nowIso;
      savedTask = existingTask;
    } else {
      const existingNums = db.tasks
        .map((t: any) => {
          const direct = Number(t?.number);
          const matchStr = String(t?.number_str || t?.key || "").match(/TSK-(\d+)/i);
          const parsed = matchStr ? Number(matchStr[1]) : 0;
          return Math.max(Number.isFinite(direct) ? direct : 0, Number.isFinite(parsed) ? parsed : 0);
        })
        .filter((n: number) => Number.isFinite(n));
      const nextNum = (existingNums.length ? Math.max(...existingNums) : 0) + 1;
      const taskKey = `TSK-${String(nextNum).padStart(3, "0")}`;
      const taskId = `tsk_hr_onb_${nowMs}_${crypto.randomBytes(2).toString("hex")}`;
      const title = `Onboarding Karyawan Baru — ${cand.name}${cand.position ? ` (${cand.position})` : ""}`;

      const checkpoints = [
        {
          id: `cp_${nowMs}_1`,
          title: "Onboarding",
          assignee_id: picHrId,
          deadline: onboardingDate,
          done: false,
          started_at: nowIso,
          notified_ready_for: picHrId,
        },
        {
          id: `cp_${nowMs}_2`,
          title: "Email Kantor",
          assignee_id: picHrId,
          deadline: onboardingDate,
          done: false,
        },
        {
          id: `cp_${nowMs}_3`,
          title: "Akses Gedung",
          assignee_id: picHrId,
          deadline: onboardingDate,
          done: false,
        },
      ];

      savedTask = {
        id: taskId,
        number: nextNum,
        number_str: taskKey,
        key: taskKey,
        title,
        description: buildDescriptionHtml(),
        status: initialStatus,
        priority: "high",
        board_id: chosenBoard?.id || null,
        project_id: chosenBoard?.project_id || null,
        department: resolvedDept,
        item_type: "HR Onboarding",
        start_date: nowIso.slice(0, 10),
        deadline: onboardingDate,
        due_date: onboardingDate,
        deadline_compliance: new Date() > new Date(`${onboardingDate}T23:59:59`) ? "Overdue" : "In Progress",
        assignee_id: picHrId,
        assignee_ids: [picHrId],
        pending_assignees: [],
        requestor_id: reqUser.user_id,
        requestor_ids: [reqUser.user_id],
        reviewer_ids: [reqUser.user_id],
        collaborator_ids: [picHrId],
        created_by: reqUser.user_id,
        creator_id: reqUser.user_id,
        checkpoints,
        progress: 0,
        approvals: { needed: 2, approved_by: [], status: "pending" },
        activity: [
          {
            id: `act_${nowMs}_${crypto.randomBytes(2).toString("hex")}`,
            actor_id: reqUser.user_id,
            action: `membuat tugas onboarding "${title}" untuk tanggal ${onboardingDate}`,
            task_id: taskId,
            task_title: title,
            created_at: nowIso,
          },
        ],
        subtasks: [],
        attachments: [],
        comments: [],
        archived: false,
        hr_onboarding_candidate_id: cand.id,
        hr_onboarding_date: onboardingDate,
        created_at: nowIso,
        updated_at: nowIso,
      };

      db.tasks.unshift(savedTask);
    }

    cand.onboarding_date = onboardingDate;
    cand.onboarding_task_id = savedTask.id;
    cand.onboarding_task_key = savedTask.number_str || savedTask.key || "";
    cand.onboarding_pic_id = picHrId;
    cand.updated_at = nowIso;

    createNotification?.({
      user_id: picHrId,
      type: "task_assigned",
      category: "tasks",
      title: isUpdated ? "Jadwal Onboarding Diperbarui" : "Tugas Onboarding Karyawan Baru",
      body: `${cand.name} (${cand.position || "Karyawan Baru"}) dijadwalkan onboarding pada ${onboardingDate} — Checkpoint: Onboarding, Email Kantor, Akses Gedung.`,
      link: `/tasks?task=${savedTask.id}`,
      task_id: savedTask.id,
      actor_id: reqUser.user_id,
    });

    createAuditLog?.(
      reqUser.user_id,
      `${isUpdated ? "memperbarui" : "membuat"} tugas onboarding ${savedTask.number_str || savedTask.key} untuk ${cand.name} (${onboardingDate})`
    );
    saveDbToFile(true);
    broadcast({ type: "tasks:changed", task: savedTask });
    broadcast({ type: "hr:changed" });

    res.status(isUpdated ? 200 : 201).json({
      task: savedTask,
      candidate: cand,
      updated: isUpdated,
    });
  });

  // POST /api/hr/candidates/:id/convert — 1-click conversion from Hired candidate to Active Employee
  app.post("/api/hr/candidates/:id/convert", (req, res) => {
    const reqUser = requireHr(req, res);
    if (!reqUser) return;
    ensureHrCollections(db);

    const cand = db.hr_candidates.find((c: any) => c && c.id === req.params.id);
    if (!cand) return res.status(404).json({ detail: "Data kandidat tidak ditemukan." });
    if (cand.converted_user_id) {
      const existing = (db.users || []).find((u: any) => u && u.user_id === cand.converted_user_id);
      if (existing) {
        return res.status(409).json({ detail: "Kandidat ini sudah dikonversi menjadi karyawan aktif." });
      }
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const email = String(body.email || cand.email || "").trim().toLowerCase();
    if (!email || !email.includes("@")) {
      return res.status(400).json({ detail: "Email kandidat harus diisi terlebih dahulu sebelum konversi ke karyawan." });
    }
    if ((db.users || []).some((u: any) => u && String(u.email || "").toLowerCase() === email)) {
      return res.status(409).json({ detail: "Email kandidat sudah digunakan oleh karyawan aktif lain." });
    }

    const latestOffer = (db.hr_offerings || [])
      .filter((o: any) => o && o.candidate_id === cand.id)
      .sort((a: any, b: any) => new Date(b.updated_at || b.created_at || 0).getTime() - new Date(a.updated_at || a.created_at || 0).getTime())[0];

    const employmentStatus = String(body.employment_status || latestOffer?.employment_status || "Probation").trim();
    const startDate = String(body.join_date || latestOffer?.start_date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    let contractStart = body.contract_start || latestOffer?.contract_start || (isContractOrProbationStatus(employmentStatus) ? startDate : null);
    let contractEnd = body.contract_end || latestOffer?.contract_end || null;
    if (isContractOrProbationStatus(employmentStatus) && !contractEnd && contractStart) {
      const d = new Date(`${contractStart}T00:00:00`);
      if (!Number.isNaN(d.getTime())) {
        d.setMonth(d.getMonth() + 3);
        contractEnd = d.toISOString().slice(0, 10);
      }
    }
    const contractCheck = validateContractDateRange(employmentStatus, contractStart, contractEnd);
    if (!contractCheck.ok) {
      return res.status(400).json({ detail: contractCheck.detail });
    }

    const quotaRaw = Number(body.annual_leave_quota);
    const annualLeaveQuota = Number.isFinite(quotaRaw) && quotaRaw >= 0 ? Math.min(60, Math.round(quotaRaw)) : 12;
    const nowIso = new Date().toISOString();
    const department = String(body.department || cand.department || "General").trim() || "General";

    const activeSlug = deps.getActiveRoomSlug ? deps.getActiveRoomSlug() : "asli-workspace";
    if (deps.findAccountExistingRoom) {
      const existingBinding = deps.findAccountExistingRoom(email, activeSlug);
      if (existingBinding) {
        return res.status(409).json({
          code: "ACCOUNT_ALREADY_IN_WORKSPACE",
          detail: `Email ${email} sudah terdaftar di workspace "${existingBinding.meta?.name || existingBinding.slug}". 1 akun Google hanya dapat masuk ke 1 workspace.`,
        });
      }
    }
    if (deps.checkRoomMemberQuota) {
      const qCheck = deps.checkRoomMemberQuota(activeSlug);
      if (qCheck?.exceeded) {
        return res.status(402).json({
          code: "QUOTA_EXCEEDED",
          detail: `Kuota anggota paket ${qCheck.plan?.name || ""} (maks. ${qCheck.max} anggota aktif) sudah penuh (${qCheck.current}/${qCheck.max}). Upgrade paket terlebih dahulu.`,
          quota: qCheck,
        });
      }
    }

    const newUserId = `user_hire_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
    const newUser: any = {
      user_id: newUserId,
      email,
      name: cand.name,
      nickname: cand.name.split(" ")[0] || cand.name,
      role: "employee",
      status: "active",
      job_title: String(body.job_title || cand.position || "Staff Member").trim(),
      department,
      division: department,
      org_level: normalizeEmployeeOrgLevel(body.org_level) || "Staff",
      employee_id: String(body.employee_id || "").trim(),
      employment_status: employmentStatus,
      contract_start: contractCheck.contract_start,
      contract_end: contractCheck.contract_end,
      join_date: startDate,
      phone: cand.phone || "",
      work_mode: String(body.work_mode || "On-site").trim(),
      office: String(body.office || "").trim(),
      city: cand.location || "",
      skills: Array.isArray(cand.skills) ? [...cand.skills] : [],
      annual_leave_quota: annualLeaveQuota,
      annual_leave_adjustment: 0,
      hr_notes: cand.mom?.summary ? `Hasil Rekrutmen: ${cand.mom.summary}` : "",
      availability_status: "online",
      online: false,
      token_version: 1,
      onboarded: true,
      onboarding_completed: true,
      personal_setup_pending: false,
      hr_pre_registered: true,
      room_code_verified: false,
      created_by_hr: reqUser.user_id,
      created_at: nowIso,
      updated_at: nowIso,
      converted_from_candidate_id: cand.id,
      can_access_hr: false,
      can_access_sales: false,
      can_access_marketing: false,
    };

    const comp = computeProfileCompletion(newUser);
    newUser.is_verified = comp.isVerified;
    newUser.profile_completion = comp.percent;

    db.users.push(newUser);
    deps.unmarkUserDeleted?.(newUser.user_id, email);
    syncUserOrgAndDepartment(newUser, { department });
    if (deps.autoApprovePendingAccessRequestsForEmail?.(email)) {
      broadcast({ type: "access_requests:changed" });
    }

    if (!Array.isArray(db.invitations)) db.invitations = [];
    if (!db.invitations.some((inv: any) => inv && String(inv.email || "").toLowerCase().trim() === email)) {
      db.invitations.unshift({
        id: `inv_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
        email,
        role: "employee",
        department,
        invited_by: reqUser.user_id,
        invited_by_name: reqUser.name || "HR",
        source: "hr",
        used: false,
        status: "invited",
        created_at: nowIso,
      });
    }

    cand.stage = "hired";
    cand.converted_user_id = newUserId;
    cand.converted_at = nowIso;
    cand.updated_at = nowIso;

    createAuditLog?.(reqUser.user_id, `mengonversi kandidat ${cand.name} (${email}) menjadi karyawan aktif (${department})`);
    evaluateContractReminders(deps);
    saveDbToFile(true);
    broadcast({ type: "users:changed", user: sanitizeUser(newUser) });
    broadcast({ type: "invitations:changed" });
    broadcast({ type: "hr:changed" });

    res.status(201).json({
      employee: {
        ...sanitizeUser(newUser),
        contract_start: newUser.contract_start,
        contract_end: newUser.contract_end,
        annual_leave_quota: newUser.annual_leave_quota,
        leave_stats: computeEmployeeLeaveStats(db, newUser),
      },
      candidate: cand,
    });
  });

  // -------------------------------------------------------------------------
  // INTERACTIVE SALARY OFFERING BOX (HR BUILDER + GMAIL SEND + PUBLIC TOKEN)
  // -------------------------------------------------------------------------
  app.post("/api/hr/candidates/:id/offerings", (req, res) => {
    const reqUser = requireHr(req, res);
    if (!reqUser) return;
    ensureHrCollections(db);

    const cand = db.hr_candidates.find((c: any) => c && c.id === req.params.id);
    if (!cand) return res.status(404).json({ detail: "Data kandidat tidak ditemukan." });

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const offeredBase = Math.max(0, Math.round(Number(body.offered_base_salary) || 0));
    if (offeredBase <= 0) {
      return res.status(400).json({ detail: "Nominal gaji pokok yang ditawarkan harus lebih dari 0." });
    }

    const previousSalary = Math.max(0, Math.round(Number(body.previous_salary ?? cand.previous_salary) || 0));
    const expectedSalary = Math.max(0, Math.round(Number(body.expected_salary ?? cand.expected_salary) || 0));
    const allowances = Array.isArray(body.allowances)
      ? body.allowances
          .map((a: any) => ({
            label: String(a?.label || "").trim().slice(0, 80),
            amount: Math.max(0, Math.round(Number(a?.amount) || 0)),
          }))
          .filter((a: any) => a.label && a.amount > 0)
      : [];
    const totalAllowances = allowances.reduce((sum: number, a: any) => sum + a.amount, 0);

    const employmentStatus = String(body.employment_status || "Probation").trim();
    const contractCheck = validateContractDateRange(employmentStatus, body.contract_start, body.contract_end);
    if (!contractCheck.ok) {
      return res.status(400).json({ detail: contractCheck.detail });
    }

    const pos = String(body.position || cand.position || "").trim();
    const dept = String(body.department || cand.department || "General").trim() || "General";
    const validUntil = String(body.valid_until || body.expires_at || "").slice(0, 10) || null;
    const benefitsNote = String(body.benefits_note ?? body.notes ?? "").trim();
    const totalMonthlySalary = offeredBase + totalAllowances;

    const nowIso = new Date().toISOString();
    const existingId = String(body.id || "").trim();
    let offering = existingId
      ? db.hr_offerings.find((o: any) => o && o.id === existingId && o.candidate_id === cand.id)
      : null;

    if (offering) {
      offering.position = pos;
      offering.department = dept;
      offering.previous_salary = previousSalary;
      offering.expected_salary = expectedSalary;
      offering.offered_base_salary = offeredBase;
      offering.allowances = allowances;
      offering.total_allowances = totalAllowances;
      offering.total_monthly_salary = totalMonthlySalary;
      offering.offered_total_salary = totalMonthlySalary;
      offering.thr_months = Math.max(0, Math.min(6, Number(body.thr_months ?? 1) || 0));
      offering.employment_status = employmentStatus;
      offering.contract_start = contractCheck.contract_start;
      offering.contract_end = contractCheck.contract_end;
      offering.start_date = String(body.start_date || "").slice(0, 10) || null;
      offering.valid_until = validUntil;
      offering.expires_at = validUntil;
      offering.benefits_note = benefitsNote;
      offering.notes = benefitsNote;
      offering.message_to_candidate = String(body.message_to_candidate || "").trim();
      offering.updated_at = nowIso;
    } else {
      const token = crypto.randomBytes(24).toString("hex");
      offering = {
        id: `off_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
        token,
        candidate_id: cand.id,
        candidate_name: cand.name,
        candidate_email: cand.email || "",
        position: pos,
        department: dept,
        previous_salary: previousSalary,
        expected_salary: expectedSalary,
        offered_base_salary: offeredBase,
        allowances,
        total_allowances: totalAllowances,
        total_monthly_salary: totalMonthlySalary,
        offered_total_salary: totalMonthlySalary,
        thr_months: Math.max(0, Math.min(6, Number(body.thr_months ?? 1) || 0)),
        employment_status: employmentStatus,
        contract_start: contractCheck.contract_start,
        contract_end: contractCheck.contract_end,
        start_date: String(body.start_date || "").slice(0, 10) || null,
        valid_until: validUntil,
        expires_at: validUntil,
        benefits_note: benefitsNote,
        notes: benefitsNote,
        message_to_candidate: String(body.message_to_candidate || "").trim(),
        status: "draft",
        sent_at: null,
        sent_by: null,
        viewed_at: null,
        responded_at: null,
        counter_offer_salary: null,
        candidate_response_note: "",
        created_by: reqUser.user_id,
        created_at: nowIso,
        updated_at: nowIso,
      };
      db.hr_offerings.unshift(offering);
    }

    cand.previous_salary = previousSalary;
    cand.expected_salary = expectedSalary;
    cand.updated_at = nowIso;

    saveDbToFile(true);
    broadcast({ type: "hr:changed" });
    res.status(existingId ? 200 : 201).json({ ...offering, offering });
  });

  app.post("/api/hr/offerings/:id/mark-sent", (req, res) => {
    const reqUser = requireHr(req, res);
    if (!reqUser) return;
    ensureHrCollections(db);

    const offering = db.hr_offerings.find((o: any) => o && o.id === req.params.id);
    if (!offering) return res.status(404).json({ detail: "Data offering tidak ditemukan." });

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const nowIso = new Date().toISOString();
    offering.sent_at = offering.sent_at || nowIso;
    offering.sent_by = reqUser.user_id;
    offering.status = offering.status === "accepted" ? "accepted" : "sent";
    offering.delivery_method = String(body.delivery_method || "whatsapp").trim() || "whatsapp";
    offering.updated_at = nowIso;

    const cand = db.hr_candidates.find((c: any) => c && c.id === offering.candidate_id);
    if (cand) {
      if (cand.stage === "screening" || cand.stage === "interview") {
        cand.stage = "offering";
      }
      cand.updated_at = nowIso;
    }

    createAuditLog?.(
      reqUser.user_id,
      `mengirim offering dokumen untuk ${offering.candidate_name} via ${offering.delivery_method}`
    );
    saveDbToFile(true);
    broadcast({ type: "hr:changed" });
    res.json({ success: true, offering });
  });

  app.post("/api/hr/offerings/:id/send-email", async (req, res) => {
    const reqUser = requireHr(req, res);
    if (!reqUser) return;
    ensureHrCollections(db);

    const offering = db.hr_offerings.find((o: any) => o && o.id === req.params.id);
    if (!offering) return res.status(404).json({ detail: "Data offering tidak ditemukan." });

    const cand = db.hr_candidates.find((c: any) => c && c.id === offering.candidate_id);
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const recipientEmail = String(body.recipient_email || cand?.email || offering.candidate_email || "").trim().toLowerCase();
    if (!recipientEmail || !recipientEmail.includes("@")) {
      return res.status(400).json({ detail: "Email calon karyawan belum valid atau kosong." });
    }

    const wsName = String(db.workspace?.name || "aslispace").trim();
    const empLabelMap: Record<string, string> = {
      "Full-time": "Penuh Waktu",
      "Part-time": "Paruh Waktu",
      Contract: "Kontrak",
      Probation: "Probation",
      Intern: "Magang",
    };
    const employmentLabel = empLabelMap[offering.employment_status] || offering.employment_status || "Probation";

    const customSubject = typeof body.custom_subject === "string" ? body.custom_subject.trim() : "";
    const emailSubject =
      customSubject || `Penawaran Kerja (Offering Letter) — ${offering.position || cand?.position || "Posisi Baru"} di ${wsName}`;

    const customMessage =
      typeof body.custom_message === "string" ? body.custom_message.trim() : "";
    const finalMessage = customMessage || offering.message_to_candidate || "";

    const emailHtml = buildOfferingEmailHtml({
      workspaceName: wsName,
      candidateName: cand?.name || offering.candidate_name || "Kandidat",
      position: offering.position || cand?.position || "Karyawan Baru",
      department: offering.department || cand?.department || "Umum",
      previousSalary: Number(offering.previous_salary || 0),
      expectedSalary: Number(offering.expected_salary || 0),
      offeredBase: Number(offering.offered_base_salary || 0),
      allowances: Array.isArray(offering.allowances) ? offering.allowances : [],
      totalAllowances: Number(offering.total_allowances || 0),
      totalMonthly: Number(offering.total_monthly_salary || offering.offered_base_salary || 0),
      startDate: offering.start_date || "",
      validUntil: offering.valid_until || offering.expires_at || "",
      contractStart: offering.contract_start || "",
      contractEnd: offering.contract_end || "",
      employmentStatus: offering.employment_status || "",
      employmentLabel,
      benefitsNote: offering.benefits_note || offering.notes || "",
      message: finalMessage,
    });

    const gmailAccessToken = typeof body.gmail_access_token === "string" ? body.gmail_access_token.trim() : "";
    let emailDelivered = false;
    let deliveryMethod = "document_ready";
    let emailError = "";

    if (gmailAccessToken) {
      try {
        const encodedSubject = `=?UTF-8?B?${Buffer.from(emailSubject, "utf-8").toString("base64")}?=`;
        const mimeMessage = [
          `To: ${recipientEmail}`,
          `Subject: ${encodedSubject}`,
          "MIME-Version: 1.0",
          'Content-Type: text/html; charset="UTF-8"',
          "",
          emailHtml,
        ].join("\r\n");

        const rawBase64Url = Buffer.from(mimeMessage, "utf-8")
          .toString("base64")
          .replace(/\+/g, "-")
          .replace(/\//g, "_")
          .replace(/=+$/, "");

        const gRes = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${gmailAccessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ raw: rawBase64Url }),
        });
        if (gRes.ok) {
          emailDelivered = true;
          deliveryMethod = "gmail_api";
        } else {
          const errJson: any = await gRes.json().catch(() => ({}));
          emailError = errJson?.error?.message || `Gmail API HTTP ${gRes.status}`;
          if (gRes.status === 401 || gRes.status === 403) {
            return res.status(gRes.status).json({
              detail: emailError,
              gmail_auth_expired: true,
            });
          }
          return res.status(502).json({ detail: emailError || "Gagal mengirim email melalui Gmail." });
        }
      } catch (err: any) {
        emailError = err?.message || "Gagal menghubungi Gmail API";
        return res.status(502).json({ detail: emailError });
      }
    }

    const nowIso = new Date().toISOString();
    offering.candidate_email = recipientEmail;
    if (customMessage) {
      offering.message_to_candidate = customMessage;
    }
    offering.sent_at = nowIso;
    offering.sent_by = reqUser.user_id;
    offering.status = offering.status === "accepted" ? "accepted" : "sent";
    offering.delivery_method = deliveryMethod;
    offering.updated_at = nowIso;

    if (cand) {
      cand.email = recipientEmail;
      if (cand.stage === "screening" || cand.stage === "interview") {
        cand.stage = "offering";
      }
      cand.updated_at = nowIso;
    }

    createAuditLog?.(
      reqUser.user_id,
      `mengirim dokumen offering gaji untuk ${offering.candidate_name} (${recipientEmail})`
    );
    saveDbToFile(true);
    broadcast({ type: "hr:changed" });

    res.json({
      success: true,
      offering,
      email_delivered: emailDelivered,
      delivery_method: deliveryMethod,
      email_error: emailError || null,
    });
  });

  // PUBLIC TOKEN-SCOPED ROUTES FOR CANDIDATE INTERACTIVE OFFERING PAGE
  app.get("/api/public/offerings/:token", (req, res) => {
    ensureHrCollections(db);
    const token = String(req.params.token || "").trim();
    if (!/^[a-f0-9]{24,96}$/i.test(token)) {
      return res.status(404).json({ detail: "Tautan offering tidak valid atau sudah kedaluwarsa." });
    }
    const offering = db.hr_offerings.find((o: any) => o && o.token === token);
    if (!offering) {
      return res.status(404).json({ detail: "Penawaran tidak ditemukan atau tautan sudah tidak aktif." });
    }

    if (!offering.viewed_at) {
      offering.viewed_at = new Date().toISOString();
      if (offering.status === "sent") offering.status = "viewed";
      saveDbToFile(false);
    }

    const isExpired = Boolean(
      offering.valid_until &&
        ISO_DATE_RE.test(offering.valid_until) &&
        offering.valid_until < new Date().toISOString().slice(0, 10)
    );

    res.json({
      workspace_name: db.workspace?.name || "aslispace",
      workspace_logo_file_id: db.workspace?.logo_file_id || null,
      custom_copywriting: db.workspace?.custom_copywriting || {},
      candidate_name: offering.candidate_name,
      position: offering.position,
      department: offering.department,
      previous_salary: Number(offering.previous_salary || 0),
      expected_salary: Number(offering.expected_salary || 0),
      offered_base_salary: Number(offering.offered_base_salary || 0),
      allowances: Array.isArray(offering.allowances) ? offering.allowances : [],
      total_allowances: Number(offering.total_allowances || 0),
      total_monthly_salary: Number(offering.total_monthly_salary || offering.offered_base_salary || 0),
      thr_months: Number(offering.thr_months ?? 1),
      employment_status: offering.employment_status || "Probation",
      contract_start: offering.contract_start || null,
      contract_end: offering.contract_end || null,
      start_date: offering.start_date || null,
      valid_until: offering.valid_until || null,
      benefits_note: offering.benefits_note || "",
      message_to_candidate: offering.message_to_candidate || "",
      status: offering.status,
      is_expired: isExpired,
      counter_offer_salary: offering.counter_offer_salary || null,
      candidate_response_note: offering.candidate_response_note || "",
      responded_at: offering.responded_at || null,
    });
  });

  app.post("/api/public/offerings/:token/respond", (req, res) => {
    ensureHrCollections(db);
    const token = String(req.params.token || "").trim();
    if (!/^[a-f0-9]{24,96}$/i.test(token)) {
      return res.status(404).json({ detail: "Tautan offering tidak valid." });
    }
    const offering = db.hr_offerings.find((o: any) => o && o.token === token);
    if (!offering) {
      return res.status(404).json({ detail: "Penawaran tidak ditemukan." });
    }
    const isExpired = Boolean(
      offering.valid_until &&
        ISO_DATE_RE.test(offering.valid_until) &&
        offering.valid_until < new Date().toISOString().slice(0, 10)
    );
    if (isExpired && offering.status !== "accepted") {
      return res.status(400).json({ detail: "Masa berlaku penawaran ini telah berakhir. Silakan hubungi tim HR." });
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const decision = String(body.decision || "").trim().toLowerCase();
    if (!["accepted", "negotiating", "declined"].includes(decision)) {
      return res.status(400).json({ detail: "Pilihan keputusan tidak valid." });
    }

    const counterSalary = decision === "negotiating" ? Math.max(0, Math.round(Number(body.counter_offer_salary) || 0)) : null;
    if (decision === "negotiating" && (!counterSalary || counterSalary <= 0)) {
      return res.status(400).json({ detail: "Masukkan angka usulan gaji untuk negosiasi." });
    }

    const note = String(body.note || "").trim().slice(0, 1000);
    const nowIso = new Date().toISOString();
    offering.status = decision;
    offering.counter_offer_salary = counterSalary;
    offering.candidate_response_note = note;
    offering.responded_at = nowIso;
    offering.updated_at = nowIso;

    const cand = db.hr_candidates.find((c: any) => c && c.id === offering.candidate_id);
    if (cand) {
      if (decision === "accepted") cand.stage = "hired";
      if (decision === "declined") cand.stage = "rejected";
      cand.updated_at = nowIso;
    }

    // Notify HR users & offering creator
    const notifyUserIds = Array.from(
      new Set([
        offering.created_by,
        offering.sent_by,
        ...(db.users || [])
          .filter((u: any) => u && !u.is_bot && (u.role === "hr" || u.role === "super_admin"))
          .map((u: any) => u.user_id),
      ].filter(Boolean))
    );

    const decisionTitle =
      decision === "accepted"
        ? `Offering Diterima: ${offering.candidate_name}`
        : decision === "negotiating"
        ? `Permintaan Negosiasi Gaji: ${offering.candidate_name}`
        : `Offering Ditolak: ${offering.candidate_name}`;

    const decisionBody =
      decision === "accepted"
        ? `${offering.candidate_name} menerima penawaran gaji untuk posisi ${offering.position}. Siap dikonversi 1-klik menjadi karyawan aktif.`
        : decision === "negotiating"
        ? `${offering.candidate_name} mengajukan negosiasi gaji sebesar ${formatRupiahServer(counterSalary)}${note ? ` · "${note}"` : ""}.`
        : `${offering.candidate_name} menolak penawaran posisi ${offering.position}${note ? ` · "${note}"` : ""}.`;

    for (const uid of notifyUserIds) {
      createNotification({
        user_id: uid,
        title: decisionTitle,
        body: decisionBody,
        type: "hr_offering_response",
        category: "hr",
        candidate_id: offering.candidate_id,
        offering_id: offering.id,
        link: `/hr?tab=recruitment&candidate=${offering.candidate_id}`,
      });
    }

    saveDbToFile(true);
    broadcast({ type: "hr:changed" });

    res.json({
      success: true,
      status: offering.status,
      counter_offer_salary: offering.counter_offer_salary,
      candidate_response_note: offering.candidate_response_note,
      responded_at: offering.responded_at,
    });
  });
}
