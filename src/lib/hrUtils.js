import { EXCEL_COLORS, exportStyledExcelWorkbook } from "./styledExcelExport";

export const EMPLOYMENT_OPTIONS = [
  ["Full-time", "Penuh Waktu"],
  ["Part-time", "Paruh Waktu"],
  ["Contract", "Kontrak"],
  ["Probation", "Probation"],
  ["Intern", "Magang"],
];

export const EMPLOYMENT_LABELS = Object.fromEntries(EMPLOYMENT_OPTIONS);

export const WORK_MODE_OPTIONS = ["Office", "On-site", "Hybrid", "Remote", "Kustom"];

export const HR_ROLE_LABELS = {
  super_admin: "Super Admin",
  hr: "Human Resource (HR)",
  workspace_admin: "Admin Workspace",
  department_manager: "Manajer Divisi",
  project_manager: "Manajer Project",
  employee: "Anggota",
  guest: "Tamu",
};

export function getHrRoleLabel(role, t = null) {
  const key = String(role || "employee");
  const fb = HR_ROLE_LABELS[key] || "Anggota";
  return typeof t === "function" ? t(`hr_role_${key}`, fb) : fb;
}

export function getLocalizedEmploymentOptions(t = null) {
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  const keyMap = {
    "Full-time": "hr_emp_full_time",
    "Part-time": "hr_emp_part_time",
    "Contract": "hr_emp_contract",
    "Probation": "hr_emp_probation",
    "Intern": "hr_emp_intern",
  };
  return EMPLOYMENT_OPTIONS.map(([val, fb]) => [val, tr(keyMap[val] || val, fb)]);
}

export function getLocalizedEmploymentLabel(val, t = null) {
  const keyMap = {
    "Full-time": "hr_emp_full_time",
    "Part-time": "hr_emp_part_time",
    "Contract": "hr_emp_contract",
    "Probation": "hr_emp_probation",
    "Intern": "hr_emp_intern",
  };
  const fb = EMPLOYMENT_LABELS[val] || val || "-";
  const copyKey = keyMap[val];
  if (copyKey && typeof t === "function") return t(copyKey, fb);
  return fb;
}

export const LEAVE_CATEGORIES = [
  "Cuti Tahunan",
  "Izin Sakit",
  "Izin Keperluan Keluarga / Mendesak",
  "Cuti Menikah / Melahirkan",
  "Work From Home (WFH) / Dinas Luar",
];

export function getLocalizedLeaveCategories(t = null) {
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  const keys = [
    "hr_leave_cat_annual",
    "hr_leave_cat_sick",
    "hr_leave_cat_urgent",
    "hr_leave_cat_special",
    "hr_leave_cat_wfh",
  ];
  return LEAVE_CATEGORIES.map((val, idx) => ({
    value: val,
    label: tr(keys[idx], val),
  }));
}

export const RECRUITMENT_STAGES = [
  { id: "screening", label: "Screening", tone: "text-slate-700 dark:text-slate-300" },
  { id: "interview", label: "Interview", tone: "text-sky-700 dark:text-sky-300" },
  { id: "offering", label: "Offering", tone: "text-amber-700 dark:text-amber-300" },
  { id: "hired", label: "Hired", tone: "text-emerald-700 dark:text-emerald-300" },
  { id: "rejected", label: "Ditolak / Hold", tone: "text-rose-700 dark:text-rose-300" },
];

export function getLocalizedRecruitmentStages(t = null) {
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  return RECRUITMENT_STAGES.map((st) => ({
    ...st,
    label: tr(`hr_recruit_stage_${st.id}`, st.label),
  }));
}

export function isContractOrProbation(status) {
  const s = String(status || "").trim().toLowerCase();
  return (
    s === "contract" ||
    s === "kontrak" ||
    s === "probation" ||
    s === "intern" ||
    s === "magang"
  );
}

export function getContractPeriodLabel(status, t = null) {
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  const s = String(status || "").trim().toLowerCase();
  if (s === "probation") return tr("hr_period_probation", "Probation");
  if (s === "intern" || s === "magang") return tr("hr_period_intern", "Magang");
  return tr("hr_period_contract", "Kontrak");
}

export function validateContractDatesClient(status, start, end, t = null) {
  if (!isContractOrProbation(status)) return null;
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  const s = String(start || "").trim();
  const e = String(end || "").trim();
  const label = getContractPeriodLabel(status, t);
  if (!s || !e) {
    return `${tr("hr_contract_status_prefix", "Status")} ${label} ${tr("hr_err_contract_dates_required", "wajib mengisi Tanggal Mulai dan Tanggal Berakhir.")}`;
  }
  if (e < s) {
    return `${tr("hr_err_contract_end_prefix", "Tanggal berakhir")} ${label} ${tr("hr_err_contract_end_after", "harus sama atau setelah tanggal mulai.")}`;
  }
  return null;
}

export function formatRupiah(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return "Rp 0";
  const sign = n < 0 ? "-" : "";
  const abs = Math.round(Math.abs(n));
  return `${sign}Rp ${abs.toLocaleString("id-ID")}`;
}

export function parseCurrencyInput(raw) {
  if (typeof raw === "number" && Number.isFinite(raw)) return Math.max(0, Math.round(raw));
  const cleaned = String(raw || "").replace(/[^0-9]/g, "");
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
}

export function formatShortDateId(isoStr) {
  if (!isoStr) return "—";
  const str = String(isoStr).slice(0, 10);
  const d = new Date(`${str}T00:00:00`);
  if (Number.isNaN(d.getTime())) return str;
  return d.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}

const BIRTH_MONTH_NAMES_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

export function formatBirthDateId(raw) {
  if (!raw) return "";
  const s = String(raw).trim();
  let m = 0;
  let d = 0;
  if (/^\d{2}-\d{2}$/.test(s)) {
    [m, d] = s.split("-").map(Number);
  } else if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const parts = s.slice(0, 10).split("-").map(Number);
    m = parts[1];
    d = parts[2];
  } else {
    return s;
  }
  if (m < 1 || m > 12 || d < 1 || d > 31) return s;
  return `${d} ${BIRTH_MONTH_NAMES_ID[m - 1]}`;
}

export function computeContractDaysRemaining(endDate) {
  if (!endDate) return null;
  const str = String(endDate).slice(0, 10);
  const end = new Date(`${str}T23:59:59`);
  if (Number.isNaN(end.getTime())) return null;
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endStart = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  return Math.round((endStart.getTime() - todayStart.getTime()) / 86400000);
}

export function formatContractCountdown(endDateOrDays, t = null) {
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  const days =
    typeof endDateOrDays === "number" && Number.isFinite(endDateOrDays)
      ? Math.round(endDateOrDays)
      : computeContractDaysRemaining(endDateOrDays);
  if (days === null) return null;
  const dayWord = tr("common_day_unit", "hari");
  const remainPrefix = tr("hr_countdown_remain_prefix", "Sisa");
  if (days < 0) {
    return {
      days,
      label: `${tr("hr_countdown_overdue_prefix", "Lewat")} ${Math.abs(days)} ${dayWord}`,
      severity: "critical",
      tone: "danger",
    };
  }
  if (days === 0) {
    return { days: 0, label: tr("hr_countdown_today", "Berakhir hari ini"), severity: "critical", tone: "danger" };
  }
  if (days <= 7) {
    return { days, label: `${remainPrefix} ${days} ${dayWord} (H-7)`, severity: "critical", tone: "danger" };
  }
  if (days <= 14) {
    return { days, label: `${remainPrefix} ${days} ${dayWord} (H-14)`, severity: "warning", tone: "warn" };
  }
  if (days <= 30) {
    return { days, label: `${remainPrefix} ${days} ${dayWord} (H-30)`, severity: "notice", tone: "warn" };
  }
  return { days, label: `${remainPrefix} ${days} ${dayWord}`, severity: "normal", tone: "normal" };
}

function sanitizeSpreadsheetCell(val) {
  if (val === null || val === undefined) return "";
  const str = String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function buildEmployeeExportRows(employees = []) {
  return employees.map((emp) => {
    const leave = emp.leave_stats || {};
    const breakdown = leave.breakdown || {};
    const loc =
      emp.live_location?.label ||
      [emp.office, emp.city, emp.work_mode].filter(Boolean).join(" · ") ||
      "-";
    return {
      "ID Karyawan": sanitizeSpreadsheetCell(emp.employee_id || "-"),
      "Nama Lengkap": sanitizeSpreadsheetCell(emp.name || ""),
      "Email": sanitizeSpreadsheetCell(emp.email || ""),
      "Telepon": sanitizeSpreadsheetCell(emp.phone || "-"),
      "Role Akun": sanitizeSpreadsheetCell(getHrRoleLabel(emp.role)),
      "Divisi": sanitizeSpreadsheetCell(emp.department || emp.division || "-"),
      "Tim": sanitizeSpreadsheetCell(emp.team || "-"),
      "Jabatan": sanitizeSpreadsheetCell(emp.job_title || "-"),
      "Level": sanitizeSpreadsheetCell(emp.org_level || "Staff"),
      "Status Kepegawaian": sanitizeSpreadsheetCell(
        EMPLOYMENT_LABELS[emp.employment_status] || emp.employment_status || "-"
      ),
      "Mulai Kontrak/Probation": sanitizeSpreadsheetCell(emp.contract_start || "-"),
      "Akhir Kontrak/Probation": sanitizeSpreadsheetCell(emp.contract_end || "-"),
      "Sisa Hari Kontrak": emp.contract_days_remaining ?? "-",
      "Tanggal Bergabung": sanitizeSpreadsheetCell(emp.join_date || "-"),
      "Mode Kerja": sanitizeSpreadsheetCell(emp.work_mode || "-"),
      "Kantor": sanitizeSpreadsheetCell(emp.office || "-"),
      "Kota": sanitizeSpreadsheetCell(emp.city || "-"),
      "Lokasi Live / Ringkasan": sanitizeSpreadsheetCell(loc),
      "Jatah Cuti Tahunan": Number(leave.annual_leave_quota ?? 12),
      "Cuti Tahunan Terpakai": Number(leave.annual_leave_used ?? 0),
      "Sisa Cuti Tahunan": Number(leave.annual_leave_remaining ?? 12),
      "Total Izin Setahun (Kali)": Number(leave.yearly_permission_count ?? 0),
      "Total Izin Setahun (Hari)": Number(leave.yearly_permission_days ?? 0),
      "Izin Sakit (Kali)": Number(breakdown.sick_count ?? 0),
      "Izin Mendesak (Kali)": Number(breakdown.urgent_count ?? 0),
      "Cuti Khusus (Kali)": Number(breakdown.special_leave_count ?? 0),
      "WFH / Dinas Luar (Kali)": Number(breakdown.wfh_count ?? 0),
    };
  });
}

export function exportEmployeesToCsv(employees = [], filenamePrefix = "daftar-karyawan") {
  const rows = buildEmployeeExportRows(employees);
  if (rows.length === 0) return false;
  const headers = Object.keys(rows[0]);
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csvLines = [
    headers.map(esc).join(","),
    ...rows.map((r) => headers.map((h) => esc(r[h])).join(",")),
  ];
  const blob = new Blob(["\uFEFF" + csvLines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return true;
}

export async function exportEmployeesToExcel(employees = [], filenamePrefix = "daftar-karyawan") {
  if (!Array.isArray(employees) || employees.length === 0) return false;
  const fullTimeCount = employees.filter((e) => e.employment_status === "Full-time").length;
  const contractCount = employees.filter((e) =>
    ["Contract", "Probation"].includes(e.employment_status)
  ).length;
  const totalLeaveUsed = employees.reduce(
    (acc, e) => acc + Number(e.leave_stats?.annual_leave_used ?? 0),
    0
  );

  const empStatusPills = {
    "Penuh Waktu": { bg: "FFD1FAE5", fg: "FF065F46" },
    "Kontrak": { bg: "FFFEF3C7", fg: "FF92400E" },
    "Probation": { bg: "FFEEF2FF", fg: "FF3730A3" },
    "Paruh Waktu": { bg: "FFE0F2FE", fg: "FF075985" },
    "Magang": { bg: "FFF3E8FF", fg: "FF6B21A8" },
  };

  const rows = employees.map((emp) => {
    const leave = emp.leave_stats || {};
    const breakdown = leave.breakdown || {};
    const loc =
      emp.live_location?.label ||
      [emp.office, emp.city, emp.work_mode].filter(Boolean).join(" · ") ||
      "-";
    return {
      employee_id: sanitizeSpreadsheetCell(emp.employee_id || "-"),
      name: sanitizeSpreadsheetCell(emp.name || ""),
      email: sanitizeSpreadsheetCell(emp.email || ""),
      phone: sanitizeSpreadsheetCell(emp.phone || "-"),
      role: sanitizeSpreadsheetCell(getHrRoleLabel(emp.role)),
      department: sanitizeSpreadsheetCell(emp.department || emp.division || "-"),
      team: sanitizeSpreadsheetCell(emp.team || "-"),
      job_title: sanitizeSpreadsheetCell(emp.job_title || "-"),
      org_level: sanitizeSpreadsheetCell(emp.org_level || "Staff"),
      employment_status: sanitizeSpreadsheetCell(
        EMPLOYMENT_LABELS[emp.employment_status] || emp.employment_status || "-"
      ),
      contract_start: emp.contract_start || "",
      contract_end: emp.contract_end || "",
      contract_days_remaining:
        emp.contract_days_remaining === null ||
        emp.contract_days_remaining === undefined ||
        emp.contract_days_remaining === ""
          ? ""
          : Number(emp.contract_days_remaining),
      join_date: emp.join_date || "",
      work_mode: sanitizeSpreadsheetCell(emp.work_mode || "-"),
      office: sanitizeSpreadsheetCell(emp.office || "-"),
      city: sanitizeSpreadsheetCell(emp.city || "-"),
      location: sanitizeSpreadsheetCell(loc),
      annual_leave_quota: Number(leave.annual_leave_quota ?? 12),
      annual_leave_used: Number(leave.annual_leave_used ?? 0),
      annual_leave_remaining: Number(leave.annual_leave_remaining ?? 12),
      yearly_permission_count: Number(leave.yearly_permission_count ?? 0),
      yearly_permission_days: Number(leave.yearly_permission_days ?? 0),
      sick_count: Number(breakdown.sick_count ?? 0),
      urgent_count: Number(breakdown.urgent_count ?? 0),
      special_leave_count: Number(breakdown.special_leave_count ?? 0),
      wfh_count: Number(breakdown.wfh_count ?? 0),
    };
  });

  await exportStyledExcelWorkbook({
    fileName: `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.xlsx`,
    sheets: [
      {
        name: "Data Karyawan",
        title: "Laporan Data Karyawan & Cuti — HR Hub",
        metaParts: ["Sumber: HR Hub (ASLISPACE)"],
        showIndex: true,
        totalLabel: `Total (${employees.length} karyawan)`,
        kpis: [
          {
            label: "Total Karyawan",
            value: employees.length,
            fmt: "#,##0",
            bg: EXCEL_COLORS.kpiSlateBg,
            accent: EXCEL_COLORS.navy,
            fg: EXCEL_COLORS.navy,
          },
          {
            label: "Penuh Waktu",
            value: fullTimeCount,
            fmt: "#,##0",
            bg: EXCEL_COLORS.kpiEmeraldBg,
            accent: EXCEL_COLORS.emerald,
            fg: EXCEL_COLORS.emerald,
          },
          {
            label: "Kontrak / Probation",
            value: contractCount,
            fmt: "#,##0",
            bg: EXCEL_COLORS.kpiAmberBg,
            accent: EXCEL_COLORS.amber,
            fg: EXCEL_COLORS.amber,
          },
          {
            label: "Total Cuti Terpakai",
            value: totalLeaveUsed,
            fmt: "#,##0",
            bg: EXCEL_COLORS.kpiIndigoBg,
            accent: EXCEL_COLORS.indigo,
            fg: EXCEL_COLORS.indigo,
          },
        ],
        columns: [
          { header: "ID Karyawan", key: "employee_id", width: 14, align: "center" },
          { header: "Nama Lengkap", key: "name", width: 24, bold: true },
          { header: "Email", key: "email", width: 26 },
          { header: "Telepon", key: "phone", width: 16 },
          { header: "Role Akun", key: "role", width: 18 },
          { header: "Divisi", key: "department", width: 18 },
          { header: "Tim", key: "team", width: 16 },
          { header: "Jabatan", key: "job_title", width: 20 },
          { header: "Level", key: "org_level", width: 13, align: "center" },
          { header: "Status", key: "employment_status", width: 15, align: "center", pillMap: empStatusPills },
          { header: "Mulai Kontrak", key: "contract_start", width: 14, type: "date" },
          { header: "Akhir Kontrak", key: "contract_end", width: 14, type: "date" },
          { header: "Sisa Hari", key: "contract_days_remaining", width: 10, type: "number", align: "center" },
          { header: "Tgl Bergabung", key: "join_date", width: 14, type: "date" },
          { header: "Mode Kerja", key: "work_mode", width: 12, align: "center" },
          { header: "Kantor", key: "office", width: 16 },
          { header: "Kota", key: "city", width: 15 },
          { header: "Lokasi Ringkas", key: "location", width: 24, wrap: true },
          { header: "Jatah Cuti", key: "annual_leave_quota", width: 11, type: "number", align: "center", sum: true },
          { header: "Cuti Terpakai", key: "annual_leave_used", width: 12, type: "number", align: "center", sum: true },
          { header: "Sisa Cuti", key: "annual_leave_remaining", width: 11, type: "number", align: "center", sum: true },
          { header: "Izin (Kali)", key: "yearly_permission_count", width: 11, type: "number", align: "center", sum: true },
          { header: "Izin (Hari)", key: "yearly_permission_days", width: 11, type: "number", align: "center", sum: true },
          { header: "Sakit", key: "sick_count", width: 9, type: "number", align: "center", sum: true },
          { header: "Mendesak", key: "urgent_count", width: 10, type: "number", align: "center", sum: true },
          { header: "Cuti Khusus", key: "special_leave_count", width: 12, type: "number", align: "center", sum: true },
          { header: "WFH / Dinas", key: "wfh_count", width: 12, type: "number", align: "center", sum: true },
        ],
        rows,
      },
    ],
  });
  return true;
}

function escapeHtmlClient(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeWaPhone(rawPhone) {
  const digits = String(rawPhone || "").replace(/[^0-9]/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

export function buildOfferingShareMessage({
  candidate,
  form,
  workspaceName = "aslispace",
  t = null,
}) {
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  const candName = String(candidate?.name || "Kandidat").trim();
  const pos = String(form?.position || candidate?.position || "Posisi Baru").trim();
  const dept = String(form?.department || candidate?.department || "Umum").trim();
  const empStatus = form?.employment_status || "Probation";
  const empLabel = getLocalizedEmploymentLabel(empStatus, t);
  const needsPeriod = isContractOrProbation(empStatus);
  const periodLabel = getContractPeriodLabel(empStatus, t);

  const baseSalary = Math.max(0, Number(form?.offered_base_salary) || 0);
  const allowances = Array.isArray(form?.allowances)
    ? form.allowances.filter((a) => String(a?.label || "").trim() && Number(a?.amount) > 0)
    : [];
  const totalAllowances = allowances.reduce((sum, a) => sum + (Number(a.amount) || 0), 0);
  const totalMonthly = baseSalary + totalAllowances;

  const lines = [
    `${tr("hr_offering_msg_greeting", "Halo")} ${candName},`,
    "",
    tr("hr_offering_msg_intro", "Terima kasih telah mengikuti seluruh rangkaian proses rekrutmen bersama *{workspace}*. Dengan senang hati kami menyampaikan penawaran kerja (Offering Letter) resmi untuk bergabung bersama tim kami:").replace(/\{workspace\}/g, workspaceName),
    "",
    `*${tr("hr_offering_field_position", "Posisi")}:* ${pos} (${tr("hr_division_prefix", "Divisi")} ${dept})`,
    `*${tr("hr_offering_field_emp_status", "Status Kepegawaian")}:* ${empLabel}`,
  ];

  if (needsPeriod && (form?.contract_start || form?.contract_end)) {
    lines.push(
      `*${tr("hr_offering_field_period_prefix", "Periode")} ${periodLabel}:* ${formatShortDateId(form.contract_start)} – ${formatShortDateId(form.contract_end)}`
    );
  }
  if (form?.start_date) {
    lines.push(`*${tr("hr_offering_field_start_date", "Rencana Mulai Kerja")}:* ${formatShortDateId(form.start_date)}`);
  }

  lines.push("");
  lines.push(`*${tr("hr_offering_msg_comp_title", "Rincian Kompensasi (Bulanan):")}:*`.replace("::*", ":*"));
  lines.push(`- ${tr("hr_offering_field_base_salary", "Gaji Pokok")}: ${formatRupiah(baseSalary)}`);
  for (const a of allowances) {
    lines.push(`- ${String(a.label).trim()}: ${formatRupiah(a.amount)}`);
  }
  lines.push(`- *${tr("hr_offering_msg_total_monthly", "Total Paket Bulanan")}:* ${formatRupiah(totalMonthly)}`);
  lines.push(`- ${tr("hr_offering_msg_annual_est", "Estimasi Tahunan (13x)")}: ${formatRupiah(totalMonthly * 13)}`);

  const cleanNotes = String(form?.notes || "").trim();
  if (cleanNotes) {
    lines.push("");
    lines.push(`*${tr("hr_offering_field_notes", "Catatan & Benefit Tambahan")}:*`);
    lines.push(cleanNotes);
  }

  if (form?.expires_at) {
    lines.push("");
    lines.push(
      tr("hr_offering_msg_valid_until", "Penawaran ini berlaku hingga *{date}*.").replace(/\{date\}/g, formatShortDateId(form.expires_at))
    );
  }

  lines.push("");
  lines.push(
    tr("hr_offering_msg_closing_body", "Dokumen lengkap Offering Letter turut kami lampirkan/kirimkan. Mohon konfirmasi apabila penawaran ini sudah sesuai atau jika ada hal yang ingin didiskusikan lebih lanjut.")
  );
  lines.push("");
  lines.push(`${tr("hr_offering_msg_regards", "Salam hangat,")}\n${tr("hr_offering_msg_sign_team", "Tim HR")} ${workspaceName}`);

  return lines.join("\n");
}

export function buildOfferingWhatsAppUrl(phone, message) {
  const digits = normalizeWaPhone(phone);
  const encoded = encodeURIComponent(String(message || ""));
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildOfferingDocumentHtml({
  candidate,
  form,
  workspaceName = "aslispace",
  docRef = "",
  t = null,
}) {
  const tr = (key, fallback) => (typeof t === "function" ? t(key, fallback) : fallback);
  const candName = String(candidate?.name || tr("hr_default_candidate_name", "Kandidat")).trim();
  const candEmail = String(candidate?.email || "").trim();
  const candPhone = String(candidate?.phone || "").trim();
  const pos = String(form?.position || candidate?.position || tr("hr_default_new_position", "Posisi Baru")).trim();
  const dept = String(form?.department || candidate?.department || tr("hr_default_general_dept", "Umum")).trim();
  const empStatus = form?.employment_status || "Probation";
  const empLabel = getLocalizedEmploymentLabel(empStatus, t);
  const needsPeriod = isContractOrProbation(empStatus);
  const periodLabel = getContractPeriodLabel(empStatus, t);

  const prevSalary = Math.max(0, Number(form?.previous_salary) || 0);
  const expectedSalary = Math.max(0, Number(form?.expected_salary) || 0);
  const baseSalary = Math.max(0, Number(form?.offered_base_salary) || 0);
  const allowances = Array.isArray(form?.allowances)
    ? form.allowances.filter((a) => String(a?.label || "").trim() && Number(a?.amount) > 0)
    : [];
  const totalAllowances = allowances.reduce((sum, a) => sum + (Number(a.amount) || 0), 0);
  const totalMonthly = baseSalary + totalAllowances;
  const maxBar = Math.max(prevSalary, expectedSalary, totalMonthly, 1);

  const issuedDate = formatShortDateId(new Date().toISOString().slice(0, 10));
  const refNo = docRef || `OL/${new Date().getFullYear()}/${String(candidate?.id || "001").slice(-4).toUpperCase()}`;
  const cleanNotes = String(form?.notes || "").trim();

  const labelModePrefix = tr("hr_offering_doc_mode_label", "Mode Tampilan Kompensasi:");
  const labelMonthly1x = tr("hr_offering_period_monthly_1x", "Bulanan (1x)");
  const labelAnnual13x = tr("hr_offering_period_annual_13x", "Tahunan (13x)");
  const labelPrintPdf = tr("hr_offering_doc_print_pdf", "Cetak / Simpan PDF");
  const labelOfficialEyebrow = tr("hr_offering_doc_eyebrow", "Official Offering Letter");
  const labelJobOfferPrefix = tr("hr_offering_doc_offer_prefix", "Penawaran Kerja");
  const labelDivisionPrefix = tr("hr_division_prefix", "Divisi");
  const labelRefNo = tr("hr_offering_doc_ref_no", "No. Ref:");
  const labelDate = tr("hr_offering_doc_date", "Tanggal:");
  const labelDear = tr("hr_offering_doc_dear", "Kepada Yth.");
  const labelDocIntro = tr("hr_offering_doc_intro", "Terima kasih atas partisipasi Anda dalam proses seleksi di <strong>{workspace}</strong>. Dengan senang hati kami mengajukan penawaran resmi untuk bergabung bersama tim kami dengan rincian sebagai berikut:").replace(/\{workspace\}/g, escapeHtmlClient(workspaceName));
  const labelPosDiv = tr("hr_offering_doc_pos_div", "Posisi &amp; Divisi");
  const labelEmpStatus = tr("hr_offering_field_emp_status", "Status Kepegawaian");
  const labelPeriodPrefix = tr("hr_offering_field_period_prefix", "Periode");
  const labelStartPlan = tr("hr_offering_field_start_date", "Rencana Mulai Kerja");
  const labelAgreedTogether = tr("hr_offering_val_agreed", "Disepakati bersama");
  const labelRespDeadline = tr("hr_offering_field_expires_at", "Batas Waktu Respon");
  const labelSevenWorkDays = tr("hr_offering_val_7days", "7 hari kerja");
  const labelCompBreakdown = tr("hr_offering_doc_comp_title", "Rincian Paket Kompensasi");
  const labelMonthlyParen = tr("hr_offering_paren_monthly", "(Bulanan)");
  const labelAnnualParen = tr("hr_offering_paren_annual", "(Tahunan 13x)");
  const labelComponentCol = tr("hr_offering_doc_col_component", "Komponen Kompensasi");
  const labelNominalCol = tr("hr_offering_doc_col_amount", "Nominal");
  const labelBaseSalary = tr("hr_offering_field_base_salary", "Gaji Pokok");
  const labelTotalTakeHome = tr("hr_offering_doc_total_takehome", "Total Paket Take-Home");
  const labelPerMonth = tr("hr_offering_doc_per_month", "per Bulan");
  const labelPerYear13 = tr("hr_offering_doc_per_year_13x", "per Tahun (13x)");
  const labelPrevSalary = tr("hr_offering_field_prev_salary", "Gaji Sebelumnya");
  const labelCandExpected = tr("hr_offering_field_expected_salary", "Ekspektasi Kandidat");
  const labelOurOffer = tr("hr_offering_doc_our_offer", "Penawaran Kami");
  const labelNotesTitle = tr("hr_offering_field_notes", "Catatan &amp; Benefit Tambahan");
  const labelDocClosing = tr("hr_offering_doc_closing", "Mohon meninjau rincian penawaran di atas dan menyampaikan konfirmasi persetujuan atau diskusi lanjutan kepada tim HR <strong>{workspace}</strong> sebelum batas waktu respon.").replace(/\{workspace\}/g, escapeHtmlClient(workspaceName));
  const labelSincerely = tr("hr_offering_doc_sincerely", "Hormat kami,");
  const labelHrDept = tr("hr_offering_doc_hr_sign", "Human Resource");
  const labelApprovedBy = tr("hr_offering_doc_approved_by", "Disetujui oleh Kandidat,");

  const allowanceRowsHtml = allowances
    .map(
      (a) => `
      <tr>
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#334155;">${escapeHtmlClient(a.label)}</td>
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:600;font-variant-numeric:tabular-nums;" data-money="${Number(a.amount) || 0}">${escapeHtmlClient(formatRupiah(a.amount))}</td>
      </tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Offering Letter — ${escapeHtmlClient(candName)} (${escapeHtmlClient(pos)})</title>
  <style>
    :root { --brand:#FF5364; --ink:#0f172a; --sub:#475569; --line:#e2e8f0; --bg:#f8fafc; }
    * { box-sizing:border-box; }
    body { margin:0; padding:24px 16px; background:var(--bg); color:var(--ink); font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif; line-height:1.6; }
    .toolbar { max-width:820px; margin:0 auto 16px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; background:#fff; border:1px solid var(--line); border-radius:12px; padding:10px 14px; }
    .toggle-group { display:inline-flex; background:#f1f5f9; padding:3px; border-radius:8px; gap:4px; }
    .toggle-btn { border:0; background:transparent; padding:6px 12px; font-size:12px; font-weight:700; border-radius:6px; cursor:pointer; color:var(--sub); }
    .toggle-btn.active { background:var(--brand); color:#fff; }
    .print-btn { border:1px solid var(--line); background:#fff; color:var(--ink); padding:7px 14px; border-radius:8px; font-size:12px; font-weight:700; cursor:pointer; }
    .print-btn:hover { background:#f8fafc; }
    .sheet { max-width:820px; margin:0 auto; background:#fff; border:1px solid var(--line); border-radius:16px; overflow:hidden; box-shadow:0 6px 24px rgba(15,23,42,.05); }
    .hdr { padding:28px 36px; border-bottom:2px solid #f1f5f9; display:flex; justify-content:space-between; align-items:flex-start; gap:16px; }
    .eyebrow { font-size:11px; font-weight:800; letter-spacing:.08em; text-transform:uppercase; color:var(--brand); }
    h1 { margin:6px 0 4px; font-size:22px; line-height:1.25; }
    .meta { font-size:12px; color:var(--sub); }
    .body { padding:28px 36px; }
    .grid2 { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; margin:18px 0; }
    .box { background:#f8fafc; border:1px solid var(--line); border-radius:10px; padding:12px 14px; }
    .lbl { font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:.04em; color:#64748b; }
    .val { font-size:13.5px; font-weight:700; color:var(--ink); margin-top:2px; }
    table { width:100%; border-collapse:collapse; margin:14px 0 18px; border:1px solid var(--line); border-radius:10px; overflow:hidden; font-size:13px; }
    th { background:#f8fafc; text-align:left; padding:10px 14px; font-size:11px; text-transform:uppercase; letter-spacing:.05em; color:#64748b; border-bottom:1px solid var(--line); }
    .total-row td { background:#fff1f2; font-weight:800; color:var(--ink); padding:12px 14px; font-size:14px; }
    .bar-wrap { margin-top:6px; height:6px; background:#e2e8f0; border-radius:999px; overflow:hidden; }
    .bar-fill { height:100%; border-radius:999px; }
    .sig { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:28px; margin-top:32px; padding-top:20px; border-top:1px dashed var(--line); }
    .sig-line { margin-top:52px; border-top:1px solid #94a3b8; padding-top:6px; font-size:12px; font-weight:700; }
    @media print {
      body { background:#fff; padding:0; }
      .toolbar { display:none !important; }
      .sheet { box-shadow:none; border:0; border-radius:0; max-width:none; }
    }
    @media (max-width:640px) {
      .hdr, .body { padding:20px; }
      .grid2, .sig { grid-template-columns:1fr; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div style="display:flex;align-items:center;gap:10px;">
      <span style="font-size:12px;font-weight:700;color:#475569;">${escapeHtmlClient(labelModePrefix)}</span>
      <div class="toggle-group">
        <button type="button" class="toggle-btn active" id="btn-monthly" onclick="setMode('monthly')">${escapeHtmlClient(labelMonthly1x)}</button>
        <button type="button" class="toggle-btn" id="btn-annual" onclick="setMode('annual')">${escapeHtmlClient(labelAnnual13x)}</button>
      </div>
    </div>
    <button type="button" class="print-btn" onclick="window.print()">${escapeHtmlClient(labelPrintPdf)}</button>
  </div>

  <article class="sheet">
    <header class="hdr">
      <div>
        <div class="eyebrow">${escapeHtmlClient(labelOfficialEyebrow)}</div>
        <h1>${escapeHtmlClient(labelJobOfferPrefix)} — ${escapeHtmlClient(pos)}</h1>
        <div class="meta">${escapeHtmlClient(workspaceName)} · ${escapeHtmlClient(labelDivisionPrefix)} ${escapeHtmlClient(dept)}</div>
      </div>
      <div style="text-align:right;font-size:12px;color:#475569;">
        <div><strong>${escapeHtmlClient(labelRefNo)}</strong> ${escapeHtmlClient(refNo)}</div>
        <div><strong>${escapeHtmlClient(labelDate)}</strong> ${escapeHtmlClient(issuedDate)}</div>
      </div>
    </header>

    <section class="body">
      <p style="margin-top:0;">${escapeHtmlClient(labelDear)} <strong>${escapeHtmlClient(candName)}</strong>${candEmail ? ` (${escapeHtmlClient(candEmail)})` : ""}${candPhone ? ` · ${escapeHtmlClient(candPhone)}` : ""},</p>
      <p>${labelDocIntro}</p>

      <div class="grid2">
        <div class="box">
          <div class="lbl">${labelPosDiv}</div>
          <div class="val">${escapeHtmlClient(pos)} · ${escapeHtmlClient(dept)}</div>
        </div>
        <div class="box">
          <div class="lbl">${escapeHtmlClient(labelEmpStatus)}</div>
          <div class="val">${escapeHtmlClient(empLabel)}</div>
        </div>
        ${needsPeriod ? `
        <div class="box">
          <div class="lbl">${escapeHtmlClient(labelPeriodPrefix)} ${escapeHtmlClient(periodLabel)}</div>
          <div class="val">${escapeHtmlClient(formatShortDateId(form?.contract_start))} – ${escapeHtmlClient(formatShortDateId(form?.contract_end))}</div>
        </div>` : ""}
        <div class="box">
          <div class="lbl">${escapeHtmlClient(labelStartPlan)}</div>
          <div class="val">${escapeHtmlClient(form?.start_date ? formatShortDateId(form.start_date) : labelAgreedTogether)}</div>
        </div>
        <div class="box">
          <div class="lbl">${escapeHtmlClient(labelRespDeadline)}</div>
          <div class="val">${escapeHtmlClient(form?.expires_at ? formatShortDateId(form.expires_at) : labelSevenWorkDays)}</div>
        </div>
      </div>

      <h3 style="margin:20px 0 6px;font-size:14px;">${escapeHtmlClient(labelCompBreakdown)} <span id="mode-label">${escapeHtmlClient(labelMonthlyParen)}</span></h3>
      <table>
        <thead>
          <tr>
            <th>${escapeHtmlClient(labelComponentCol)}</th>
            <th style="text-align:right;">${escapeHtmlClient(labelNominalCol)}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#334155;">${escapeHtmlClient(labelBaseSalary)}</td>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;font-variant-numeric:tabular-nums;" data-money="${baseSalary}">${escapeHtmlClient(formatRupiah(baseSalary))}</td>
          </tr>
          ${allowanceRowsHtml}
          <tr class="total-row">
            <td>${escapeHtmlClient(labelTotalTakeHome)} <span id="total-suffix">${escapeHtmlClient(labelPerMonth)}</span></td>
            <td style="text-align:right;color:var(--brand);font-variant-numeric:tabular-nums;" data-money="${totalMonthly}">${escapeHtmlClient(formatRupiah(totalMonthly))}</td>
          </tr>
        </tbody>
      </table>

      <div class="grid2" style="grid-template-columns:repeat(3,minmax(0,1fr));">
        <div class="box">
          <div class="lbl">${escapeHtmlClient(labelPrevSalary)}</div>
          <div class="val" style="font-variant-numeric:tabular-nums;" data-money="${prevSalary}">${escapeHtmlClient(formatRupiah(prevSalary))}</div>
          <div class="bar-wrap"><div class="bar-fill" style="background:#94a3b8;width:${Math.min(100, Math.round((prevSalary / maxBar) * 100))}%;"></div></div>
        </div>
        <div class="box">
          <div class="lbl">${escapeHtmlClient(labelCandExpected)}</div>
          <div class="val" style="font-variant-numeric:tabular-nums;" data-money="${expectedSalary}">${escapeHtmlClient(formatRupiah(expectedSalary))}</div>
          <div class="bar-wrap"><div class="bar-fill" style="background:#f59e0b;width:${Math.min(100, Math.round((expectedSalary / maxBar) * 100))}%;"></div></div>
        </div>
        <div class="box" style="border-color:#fecdd3;background:#fff1f2;">
          <div class="lbl" style="color:var(--brand);">${escapeHtmlClient(labelOurOffer)}</div>
          <div class="val" style="color:var(--brand);font-variant-numeric:tabular-nums;" data-money="${totalMonthly}">${escapeHtmlClient(formatRupiah(totalMonthly))}</div>
          <div class="bar-wrap"><div class="bar-fill" style="background:var(--brand);width:${Math.min(100, Math.round((totalMonthly / maxBar) * 100))}%;"></div></div>
        </div>
      </div>

      ${cleanNotes ? `
      <div class="box" style="margin-top:16px;">
        <div class="lbl">${labelNotesTitle}</div>
        <div style="margin-top:6px;font-size:13px;white-space:pre-wrap;color:#1e293b;">${escapeHtmlClient(cleanNotes)}</div>
      </div>` : ""}

      <p style="margin-top:20px;font-size:13px;color:#334155;">${labelDocClosing}</p>

      <div class="sig">
        <div>
          <div style="font-size:12px;color:#64748b;">${escapeHtmlClient(labelSincerely)}</div>
          <div class="sig-line">${escapeHtmlClient(labelHrDept)} · ${escapeHtmlClient(workspaceName)}</div>
        </div>
        <div>
          <div style="font-size:12px;color:#64748b;">${escapeHtmlClient(labelApprovedBy)}</div>
          <div class="sig-line">${escapeHtmlClient(candName)}</div>
        </div>
      </div>
    </section>
  </article>

  <script>
    function fmtRp(n) { return 'Rp ' + Math.round(n).toLocaleString('id-ID'); }
    function setMode(mode) {
      var mult = mode === 'annual' ? 13 : 1;
      document.getElementById('btn-monthly').classList.toggle('active', mode === 'monthly');
      document.getElementById('btn-annual').classList.toggle('active', mode === 'annual');
      document.getElementById('mode-label').textContent = mode === 'annual' ? ${JSON.stringify(labelAnnualParen)} : ${JSON.stringify(labelMonthlyParen)};
      document.getElementById('total-suffix').textContent = mode === 'annual' ? ${JSON.stringify(labelPerYear13)} : ${JSON.stringify(labelPerMonth)};
      var els = document.querySelectorAll('[data-money]');
      for (var i = 0; i < els.length; i++) {
        var base = Number(els[i].getAttribute('data-money') || 0);
        els[i].textContent = fmtRp(base * mult);
      }
    }
  </script>
</body>
</html>`;
}

