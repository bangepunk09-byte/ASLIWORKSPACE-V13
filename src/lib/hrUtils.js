export const EMPLOYMENT_OPTIONS = [
  ["Full-time", "Penuh Waktu"],
  ["Part-time", "Paruh Waktu"],
  ["Contract", "Kontrak"],
  ["Probation", "Probation"],
  ["Intern", "Magang"],
  ["On leave", "Sedang Cuti"],
];

export const EMPLOYMENT_LABELS = Object.fromEntries(EMPLOYMENT_OPTIONS);

export const WORK_MODE_OPTIONS = ["Office", "On-site", "Hybrid", "Remote", "Kustom"];

export const HR_ROLE_LABELS = {
  super_admin: "Super Admin",
  hr: "Human Resource (HR)",
  workspace_admin: "Admin Workspace",
  department_manager: "Manajer Divisi",
  project_manager: "Manajer Proyek",
  employee: "Anggota",
  guest: "Tamu",
};

export function getHrRoleLabel(role) {
  return HR_ROLE_LABELS[String(role || "employee")] || "Anggota";
}

export const LEAVE_CATEGORIES = [
  "Cuti Tahunan",
  "Izin Sakit",
  "Izin Keperluan Keluarga / Mendesak",
  "Cuti Menikah / Melahirkan",
  "Work From Home (WFH) / Dinas Luar",
];

export const RECRUITMENT_STAGES = [
  { id: "screening", label: "Screening", tone: "text-slate-700 dark:text-slate-300" },
  { id: "interview", label: "Interview", tone: "text-sky-700 dark:text-sky-300" },
  { id: "offering", label: "Offering", tone: "text-amber-700 dark:text-amber-300" },
  { id: "hired", label: "Hired", tone: "text-emerald-700 dark:text-emerald-300" },
  { id: "rejected", label: "Ditolak / Hold", tone: "text-rose-700 dark:text-rose-300" },
];

export function isContractOrProbation(status) {
  const s = String(status || "").trim().toLowerCase();
  return s === "contract" || s === "kontrak" || s === "probation";
}

export function validateContractDatesClient(status, start, end) {
  if (!isContractOrProbation(status)) return null;
  const s = String(start || "").trim();
  const e = String(end || "").trim();
  const label = String(status || "").toLowerCase() === "probation" ? "Probation" : "Kontrak";
  if (!s || !e) {
    return `Status ${label} wajib mengisi Tanggal Mulai dan Tanggal Berakhir.`;
  }
  if (e < s) {
    return `Tanggal berakhir ${label} harus sama atau setelah tanggal mulai.`;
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

export function formatContractCountdown(endDateOrDays) {
  const days =
    typeof endDateOrDays === "number" && Number.isFinite(endDateOrDays)
      ? Math.round(endDateOrDays)
      : computeContractDaysRemaining(endDateOrDays);
  if (days === null) return null;
  if (days < 0) {
    return { days, label: `Lewat ${Math.abs(days)} hari`, severity: "critical", tone: "danger" };
  }
  if (days === 0) {
    return { days: 0, label: "Berakhir hari ini", severity: "critical", tone: "danger" };
  }
  if (days <= 7) {
    return { days, label: `Sisa ${days} hari (H-7)`, severity: "critical", tone: "danger" };
  }
  if (days <= 14) {
    return { days, label: `Sisa ${days} hari (H-14)`, severity: "warning", tone: "warn" };
  }
  if (days <= 30) {
    return { days, label: `Sisa ${days} hari (H-30)`, severity: "notice", tone: "warn" };
  }
  return { days, label: `Sisa ${days} hari`, severity: "normal", tone: "normal" };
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
  const rows = buildEmployeeExportRows(employees);
  if (rows.length === 0) return false;
  const XLSX = await import("xlsx");
  const ws = XLSX.utils.json_to_sheet(rows);
  const headers = Object.keys(rows[0]);
  ws["!cols"] = headers.map((h) => ({
    wch: Math.min(36, Math.max(h.length + 2, 14)),
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Karyawan");
  XLSX.writeFile(wb, `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.xlsx`);
  return true;
}
