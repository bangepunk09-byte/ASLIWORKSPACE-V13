function isIsoCalendarDate(raw) {
  const s = String(raw || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  if (y < 1920 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function getRequiredCoreProfileStatus(user) {
  if (!user || typeof user !== "object" || user.is_bot || user.role === "assistant" || user.is_demo || user.status === "deleted") {
    return { complete: true, missing: [], filledCount: 4, totalCount: 4 };
  }
  const hasJobTitle = Boolean(String(user.job_title || "").trim());
  const hasDepartment = Boolean(String(user.department || user.division || "").trim());
  const hasBirthDate = isIsoCalendarDate(user.birth_date);
  const hasJoinDate = isIsoCalendarDate(user.join_date);
  const items = [
    { key: "job_title", label: "Jabatan", ok: hasJobTitle },
    { key: "department", label: "Divisi", ok: hasDepartment },
    { key: "birth_date", label: "Tanggal Lahir", ok: hasBirthDate },
    { key: "join_date", label: "Tanggal Masuk", ok: hasJoinDate },
  ];
  const missing = items.filter((i) => !i.ok);
  const filledCount = items.length - missing.length;
  return {
    complete: missing.length === 0,
    missing,
    filledCount,
    totalCount: items.length,
  };
}

export function getProfileCompletion(user) {
  if (!user || typeof user !== "object") {
    return {
      percent: 0,
      filledCount: 0,
      totalCount: 12,
      missingFields: [],
      isVerified: false,
    };
  }

  const isAdminRole = ["super_admin", "workspace_admin"].includes(user.role);
  const isCustomMode = user.work_mode === "Custom" || user.work_mode === "Kustom";
  const hasSkills = Array.isArray(user.skills)
    ? user.skills.filter((s) => String(s || "").trim()).length > 0
    : typeof user.skillsText === "string"
    ? user.skillsText.split(",").some((s) => s.trim().length > 0)
    : false;

  const checks = [
    { key: "name", label: "Nama Lengkap", ok: Boolean(String(user.name || "").trim()) },
    { key: "phone", label: "No. Telepon", ok: Boolean(String(user.phone || "").trim()) },
    { key: "employee_id", label: "ID Employee", ok: Boolean(String(user.employee_id || "").trim()) },
    { key: "employment_status", label: "Status Kepegawaian", ok: Boolean(String(user.employment_status || "").trim()) },
    { key: "birth_date", label: "Tanggal Lahir", ok: isIsoCalendarDate(user.birth_date) },
    { key: "join_date", label: "Tanggal Masuk", ok: isIsoCalendarDate(user.join_date) },
    { key: "job_title", label: "Jabatan", ok: Boolean(String(user.job_title || "").trim()) },
    { key: "department", label: "Divisi", ok: Boolean(String(user.department || user.division || "").trim()) },
    ...(isAdminRole
      ? [{ key: "team", label: "Tim", ok: Boolean(String(user.team || "").trim()) }]
      : []),
    { key: "work_mode", label: "Mode Kerja", ok: Boolean(String(user.work_mode || "").trim()) },
    ...(isCustomMode
      ? [{ key: "custom_location", label: "Lokasi Kustom", ok: Boolean(String(user.custom_location || "").trim()) }]
      : []),
    { key: "city", label: "Kota", ok: Boolean(String(user.city || "").trim()) },
    { key: "office", label: "Kantor", ok: Boolean(String(user.office || "").trim()) },
    { key: "skills", label: "Keahlian", ok: hasSkills },
    { key: "bio", label: "Biodata", ok: Boolean(String(user.bio || "").trim()) },
  ];

  const totalCount = checks.length;
  const filledCount = checks.filter((c) => c.ok).length;
  const missingFields = checks.filter((c) => !c.ok).map((c) => c.label);
  const percent = totalCount > 0 ? Math.round((filledCount / totalCount) * 100) : 0;

  return {
    percent,
    filledCount,
    totalCount,
    missingFields,
    isVerified: filledCount === totalCount && totalCount > 0,
  };
}
