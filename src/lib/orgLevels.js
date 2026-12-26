export const DEFAULT_ORG_LEVELS = [
  "C Level",
  "Direktur",
  "Manager",
  "Lead",
  "Staff",
];

export const LEGACY_ORG_LEVEL_MAP = {
  executive: "C Level",
  "c-level": "C Level",
  "c level": "C Level",
  clevel: "C Level",
  division: "Direktur",
  director: "Direktur",
  direktur: "Direktur",
  department: "Manager",
  manager: "Manager",
  manajer: "Manager",
  team: "Lead",
  lead: "Lead",
  leader: "Lead",
  supervisor: "Lead",
  staff: "Staff",
  staf: "Staff",
  employee: "Staff",
};

export const ORG_LEVEL_META = {
  "C Level": {
    rank: 1,
    short: "L1",
    subtitle: "CEO, CTO, CFO, COO, CMO, Founder & Komisaris",
    accent: "#FF5364",
    badge: "bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60",
    dot: "bg-rose-500",
    ring: "border-l-rose-500",
  },
  Direktur: {
    rank: 2,
    short: "L2",
    subtitle: "Direktur, VP, Head of Division & General Manager",
    accent: "#6366F1",
    badge: "bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800/60",
    dot: "bg-indigo-500",
    ring: "border-l-indigo-500",
  },
  Manager: {
    rank: 3,
    short: "L3",
    subtitle: "Department Manager, Project Manager & Manajer",
    accent: "#D97706",
    badge: "bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60",
    dot: "bg-amber-500",
    ring: "border-l-amber-500",
  },
  Lead: {
    rank: 4,
    short: "L4",
    subtitle: "Team Lead, Creative/Tech Lead, Supervisor & Koordinator",
    accent: "#0284C7",
    badge: "bg-sky-50 text-sky-700 border-sky-200/80 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60",
    dot: "bg-sky-500",
    ring: "border-l-sky-500",
  },
  Staff: {
    rank: 5,
    short: "L5",
    subtitle: "Staff, Specialist, Officer, Designer, Engineer & Associate",
    accent: "#059669",
    badge: "bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60",
    dot: "bg-emerald-500",
    ring: "border-l-emerald-500",
  },
};

export function normalizeOrgLevel(raw) {
  const s = String(raw || "").replace(/^\s*\d+\.\s*/, "").trim();
  if (!s) return "";
  const lower = s.toLowerCase();
  if (LEGACY_ORG_LEVEL_MAP[lower]) return LEGACY_ORG_LEVEL_MAP[lower];
  return s;
}

export function resolveWorkspaceOrgLevels(wsLevels) {
  if (!Array.isArray(wsLevels) || wsLevels.length === 0) {
    return [...DEFAULT_ORG_LEVELS];
  }
  const lower = wsLevels.map((x) => String(x || "").trim().toLowerCase());
  const isLegacyDefault =
    lower.length === 4 &&
    lower[0] === "executive" &&
    lower[1] === "division" &&
    lower[2] === "department" &&
    lower[3] === "team";
  if (isLegacyDefault) return [...DEFAULT_ORG_LEVELS];
  const cleaned = wsLevels.map((x) => normalizeOrgLevel(x)).filter(Boolean);
  return cleaned.length > 0 ? Array.from(new Set(cleaned)) : [...DEFAULT_ORG_LEVELS];
}

export function inferUserOrgLevel(user, levels = DEFAULT_ORG_LEVELS) {
  const validLevels = Array.isArray(levels) && levels.length > 0 ? levels : DEFAULT_ORG_LEVELS;
  if (user?.org_level) {
    const normalized = normalizeOrgLevel(user.org_level);
    if (normalized) return normalized;
  }

  const title = String(user?.job_title || "").toLowerCase();
  const role = String(user?.role || "").toLowerCase();

  // 1. C Level
  if (
    /\b(ceo|cto|cfo|coo|cmo|cio|cpo|chro|chief|c-level|c level|founder|co-founder|president|komisaris|commissioner)\b/i.test(title)
  ) {
    return validLevels[0] || "C Level";
  }

  // 2. Direktur
  if (
    /\b(direktur|director|vp|vice president|svp|evp|general manager|gm|head of)\b/i.test(title)
  ) {
    return validLevels[1] || "Direktur";
  }

  // 3. Manager
  if (
    /\b(manager|manajer|pm)\b/i.test(title) ||
    role === "department_manager" ||
    role === "project_manager"
  ) {
    return validLevels[2] || "Manager";
  }

  // 4. Lead
  if (
    /\b(lead|leader|supervisor|spv|koordinator|coordinator|principal|head|senior)\b/i.test(title) ||
    role === "workspace_admin"
  ) {
    return validLevels[3] || "Lead";
  }

  // 5. Staff (default)
  return validLevels[4] || validLevels[validLevels.length - 1] || "Staff";
}

export function getOrgLevelRank(level, levels = DEFAULT_ORG_LEVELS) {
  const normalized = normalizeOrgLevel(level);
  const list = Array.isArray(levels) && levels.length > 0 ? levels : DEFAULT_ORG_LEVELS;
  const idx = list.findIndex((l) => String(l).toLowerCase() === normalized.toLowerCase());
  if (idx !== -1) return idx + 1;
  return ORG_LEVEL_META[normalized]?.rank || list.length + 1;
}

export function getOrgLevelMeta(level, levels = DEFAULT_ORG_LEVELS) {
  const normalized = normalizeOrgLevel(level) || "Staff";
  const rank = getOrgLevelRank(normalized, levels);
  const preset = ORG_LEVEL_META[normalized];
  if (preset) return { ...preset, rank, label: normalized };
  return {
    rank,
    short: `L${rank}`,
    label: normalized,
    subtitle: "Level organisasi",
    accent: "#64748B",
    badge: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
    dot: "bg-slate-500",
    ring: "border-l-slate-400",
  };
}

const ARCHIVE_APPROVER_DEPT_OR_TITLE_RE =
  /\b(hr|hrd|human resource|people ops|finance|accounting|ga|general affair|procurement|legal|office manager|admin)\b/i;

export function isHrRole(user) {
  if (!user || user.is_bot || user.role === "assistant") return false;
  return String(user.role || "").toLowerCase() === "hr";
}

export function getDefaultHrAccess(user) {
  if (!user || user.is_bot || user.role === "assistant" || user.status === "deleted") return false;
  return String(user.role || "").toLowerCase() === "super_admin";
}

export function canAccessHrHub(user) {
  if (!user || user.is_bot || user.role === "assistant" || user.status === "deleted") return false;
  const role = String(user.role || "").toLowerCase();
  if (role === "super_admin") return true;
  return user.can_access_hr === true;
}

export function getDefaultMarketingAccess(user) {
  if (!user || user.is_bot || user.role === "assistant" || user.status === "deleted") return false;
  return String(user.role || "").toLowerCase() === "super_admin";
}

export function canAccessMarketingHub(user) {
  if (!user || user.is_bot || user.role === "assistant" || user.status === "deleted") return false;
  const role = String(user.role || "").toLowerCase();
  if (role === "super_admin") return true;
  return user.can_access_marketing === true;
}

export function canAccessMiniStudio(user) {
  if (!user || user.is_bot || user.role === "assistant" || user.status === "deleted") return false;
  const role = String(user.role || "").toLowerCase();
  if (role === "super_admin") return true;
  return user.can_access_mini_studio === true;
}

export function canViewAllArchiveDivisions(user) {
  if (!user || user.is_bot || user.role === "assistant") return false;
  const role = String(user.role || "").toLowerCase();
  if (role === "super_admin" || role === "workspace_admin" || role === "hr") return true;
  const level = inferUserOrgLevel(user);
  const rank = getOrgLevelRank(level);
  if (rank <= 2) return true; // C Level & Direktur
  const dept = String(user.department || "");
  const title = String(user.job_title || "");
  if (ARCHIVE_APPROVER_DEPT_OR_TITLE_RE.test(dept) || ARCHIVE_APPROVER_DEPT_OR_TITLE_RE.test(title)) {
    return true;
  }
  return false;
}

export function canAccessEmployeeArchives(user, { users = [], serverFlag = false } = {}) {
  if (!user || user.is_bot || user.role === "assistant") return false;
  if (serverFlag || user.can_access_archives || user.can_approve || user.archive_access) return true;
  const role = String(user.role || "").toLowerCase();
  if (["super_admin", "workspace_admin", "hr", "department_manager", "project_manager", "manager"].includes(role)) {
    return true;
  }
  const level = inferUserOrgLevel(user);
  const rank = getOrgLevelRank(level);
  // Rank 1..4 = C Level, Direktur, Manager, Lead
  if (rank <= 4) return true;
  const dept = String(user.department || "");
  const title = String(user.job_title || "");
  if (ARCHIVE_APPROVER_DEPT_OR_TITLE_RE.test(dept) || ARCHIVE_APPROVER_DEPT_OR_TITLE_RE.test(title)) {
    return true;
  }
  if (Array.isArray(users) && user.user_id && users.some((u) => u && u.manager_id === user.user_id)) {
    return true;
  }
  return false;
}

export function canAccessLocationTracking(user) {
  if (!user || user.is_bot || user.role === "assistant") return false;
  const role = String(user.role || "").toLowerCase();
  if (["super_admin", "workspace_admin", "hr", "department_manager", "project_manager", "manager"].includes(role)) {
    return true;
  }
  const level = inferUserOrgLevel(user);
  const rank = getOrgLevelRank(level);
  // Rank 1..4 = C Level, Direktur, Manager, Lead. Level Staff (rank >= 5) tidak dapat mengakses fitur lacak.
  return rank <= 4;
}

export const SALES_TEAM_ROLE_OPTIONS = [
  { value: "auto", label: "Sesuai Profil" },
  { value: "sales", label: "PIC Sales" },
  { value: "legal", label: "Tim Legal" },
  { value: "finance", label: "Tim Finance" },
  { value: "atasan_sales", label: "Pimpinan Sales" },
  { value: "atasan", label: "Pimpinan / Manajemen" },
];

const VALID_MANUAL_SALES_ROLES = new Set(["sales", "legal", "finance", "atasan_sales", "atasan"]);

function inferAssignedSalesPersona(user) {
  const role = String(user?.role || "").toLowerCase();
  const dept = String(user?.department || user?.division || "").toLowerCase();
  const title = String(user?.job_title || "").toLowerCase();
  const combined = `${dept} ${title}`;

  if (role === "super_admin" || role === "workspace_admin") return "admin";

  const level = inferUserOrgLevel(user);
  const rank = getOrgLevelRank(level);
  const isAtasan =
    rank <= 4 ||
    ["department_manager", "project_manager", "manager"].includes(role);

  const isSales = /\b(sales|commercial|business development|bizdev|bd|account executive|account manager|key account|b2b|partnership|penjualan)\b/i.test(combined);
  const isLegal = /\b(legal|hukum|compliance|contract|kontrak|corporate secretary)\b/i.test(combined);
  const isFinance = /\b(finance|accounting|akuntansi|keuangan|billing|invoic|ap\/ar|ar|treasury|tax)\b/i.test(combined);

  if (isAtasan && isSales) return "atasan_sales";
  if (isLegal) return "legal";
  if (isFinance) return "finance";
  if (isSales) return "sales";
  if (isAtasan) return "atasan";
  return "sales";
}

export function getDefaultSalesPersona(user) {
  if (!user || user.is_bot || user.role === "assistant" || user.status === "deleted") return "none";
  return String(user.role || "").toLowerCase() === "super_admin" ? "admin" : "none";
}

export function getUserSalesPersona(user) {
  if (!user || user.is_bot || user.role === "assistant" || user.status === "deleted") return "none";
  const role = String(user.role || "").toLowerCase();
  if (role === "super_admin") return "admin";
  if (user.can_access_sales !== true) return "none";
  const manualRole = String(user.sales_team_role || "").toLowerCase();
  const hasManualRole = VALID_MANUAL_SALES_ROLES.has(manualRole);
  if (hasManualRole) return manualRole;
  return inferAssignedSalesPersona(user);
}

export function getWorkspaceSalesPipelines(ws) {
  const raw = Array.isArray(ws?.sales_pipelines) ? ws.sales_pipelines : [];
  const list = [];
  const seen = new Set();
  raw.forEach((p, idx) => {
    if (!p || typeof p !== "object") return;
    const id = String(p.id || "").trim();
    if (!id || seen.has(id)) return;
    seen.add(id);
    const isDefault = id === "default" || (Boolean(p.is_default) && !list.some((x) => x.is_default));
    const pipelineMode = isDefault
      ? "b2b"
      : p.pipeline_mode === "b2c"
      ? "b2c"
      : "b2b";
    list.push({
      id: isDefault ? "default" : id,
      name: String(p.name || (isDefault ? "Sales Pipeline" : "Pipeline Baru")).trim() || "Sales Pipeline",
      company_label: String(p.company_label || "").trim(),
      pipeline_mode: pipelineMode,
      booking_outlet_id: String(p.booking_outlet_id || "").trim(),
      is_default: isDefault,
      restrict_members: true,
      member_ids: Array.isArray(p.member_ids) ? p.member_ids.map(String) : [],
      order: Number.isFinite(Number(p.order)) ? Number(p.order) : idx,
    });
  });
  if (!list.some((p) => p.is_default || p.id === "default")) {
    list.unshift({
      id: "default",
      name: "Sales Pipeline",
      company_label: "",
      pipeline_mode: "b2b",
      booking_outlet_id: "",
      is_default: true,
      restrict_members: true,
      member_ids: [],
      order: 0,
    });
  }
  return list.sort((a, b) => {
    if (a.is_default !== b.is_default) return a.is_default ? -1 : 1;
    return (a.order ?? 0) - (b.order ?? 0);
  });
}

export function getAccessibleSalesPipelines(ws, user) {
  if (!user?.user_id || user.is_bot || user.role === "assistant" || user.status === "deleted") {
    return [];
  }
  const all = getWorkspaceSalesPipelines(ws);
  const role = String(user.role || "").toLowerCase();
  if (role === "super_admin") return all;
  if (user.can_access_sales === false) return [];
  const uid = String(user.user_id);
  return all.filter((p) => {
    const members = Array.isArray(p.member_ids) ? p.member_ids : [];
    return members.includes(uid);
  });
}

export function canAccessSalesPipeline(user, ws = null) {
  if (getUserSalesPersona(user) === "none") return false;
  if (!ws) return true;
  return getAccessibleSalesPipelines(ws, user).length > 0;
}

export function getUserSalesTeamBucket(user) {
  if (!user || user.is_bot || user.role === "assistant" || user.status === "deleted") return "other";
  const manualRole = String(user.sales_team_role || "").toLowerCase();
  if (manualRole === "legal") return "legal";
  if (manualRole === "finance") return "finance";
  if (manualRole === "sales" || manualRole === "atasan_sales") return "sales";

  const dept = String(user.department || user.division || "").toLowerCase();
  const title = String(user.job_title || "").toLowerCase();
  const combined = `${dept} ${title}`;

  if (/\b(legal|hukum|compliance|contract|kontrak|corporate secretary)\b/i.test(combined)) {
    return "legal";
  }
  if (/\b(finance|accounting|akuntansi|keuangan|billing|invoic|ap\/ar|treasury|tax)\b/i.test(combined)) {
    return "finance";
  }
  if (/\b(sales|commercial|business development|bizdev|bd|account executive|account manager|key account|b2b|partnership|penjualan)\b/i.test(combined)) {
    return "sales";
  }
  return "other";
}

export function partitionSalesDirectory(users = []) {
  const allHumans = (Array.isArray(users) ? users : []).filter(
    (u) => u && u.user_id && !u.is_bot && u.role !== "assistant" && u.status !== "deleted" && u.user_id !== "user_circle_assistant"
  );
  const salesTeam = [];
  const legalTeam = [];
  const financeTeam = [];
  const otherMembers = [];

  for (const u of allHumans) {
    const bucket = u.sales_team_bucket || getUserSalesTeamBucket(u);
    if (bucket === "legal") legalTeam.push(u);
    else if (bucket === "finance") financeTeam.push(u);
    else if (bucket === "sales") salesTeam.push(u);
    else otherMembers.push(u);
  }

  return {
    allHumans,
    salesTeam,
    legalTeam,
    financeTeam,
    otherMembers,
  };
}
