import { canAccessHrHubServer } from "./hrHub";

const CIRCLE_BOT_ID = "user_circle_assistant";

export interface AssistantAccessScope {
  isSuperAdmin: boolean;
  userId: string;
  divisionName: string;
  divisionKey: string;
  divisionFamily: string;
  canQuerySalesPipeline: boolean;
  salesAccessMode: "all" | "sales" | "legal" | "finance" | "none";
  scopeLabel: string;
}

export interface AssistantScopeCheckResult {
  allowed: boolean;
  reason?: string;
  replyText?: string;
}

// Strict synonym groups representing the SAME division (different spelling / abbreviation)
const DIVISION_SYNONYM_GROUPS: Record<string, string[]> = {
  marketing: ["marketing", "mkt", "pemasaran"],
  sales: ["sales", "penjualan", "business development", "bizdev", "bd"],
  it: ["it", "teknologi", "information technology", "tech"],
  finance: ["finance", "keuangan", "fin"],
  legal: ["legal", "hukum"],
  hr: ["hr", "hrga", "hc", "sdm", "human resource", "human resources"],
  management: ["management", "manajemen", "mgmt", "direksi", "eksekutif"],
  project: ["project", "proyek", "pmo"],
  operations: ["operations", "operation", "operasional", "ops"],
};

// Pure non-data utility/creative commands that do not read workspace division records
const NON_DATA_UTILITY_COMMANDS = new Set([
  "/help",
  "/guide",
  "/calc",
  "/translate",
  "/polish",
  "/summarize",
  "/caption",
  "/content-brief",
  "/checklist",
  "/mom",
  "/dm-draft",
  "/email",
  "/note",
  "/notes",
  "/remind",
  "/reminders",
  "/done-reminder",
  "/standup",
  "/focus",
  "/pomodoro",
  "/post",
  "/poll",
]);

const ADMIN_ONLY_COMMANDS = new Set(["/audit", "/access-pending"]);

// Ambiguous division words that also appear in ordinary non-division questions
const CONTEXT_REQUIRED_DIV_WORDS = new Set([
  "project",
  "proyek",
  "management",
  "manajemen",
  "general",
  "umum",
  "operations",
  "operation",
  "operasional",
  "product",
  "produk",
  "design",
  "desain",
  "creative",
  "kreatif",
  "content",
  "konten",
]);

// Short 2-letter acronyms that need either uppercase in raw query OR division/work context
const SHORT_ACRONYM_DIV_WORDS = new Set(["it", "hr", "ga", "bd", "cs", "qa", "pr", "hc"]);

// Common Indonesian & workspace words that must NEVER trigger false person-name matches
const PERSON_TOKEN_STOPWORDS = new Set([
  "ada", "apa", "aja", "saja", "yang", "dan", "atau", "untuk", "dari", "dengan",
  "pada", "oleh", "ini", "itu", "bisa", "boleh", "tidak", "tak", "gak", "ga",
  "sudah", "udah", "belum", "akan", "sedang", "lagi", "masih", "mau", "ingin",
  "tolong", "coba", "cek", "lihat", "liat", "kasih", "beri", "buat", "bikin",
  "tanya", "tampilkan", "tunjukkan", "jelaskan", "ringkas", "rekap", "analisa",
  "analisis", "cari", "hitung", "ubah", "ganti", "hapus", "tutup", "buka",
  "siapa", "kapan", "dimana", "mana", "berapa", "gimana", "bagaimana", "kenapa",
  "mengapa", "apakah", "semua", "seluruh", "setiap", "tiap", "lain", "lainnya",
  "saya", "aku", "gue", "gw", "kamu", "anda", "kita", "kami", "mereka", "dia",
  "admin", "super", "superadmin", "member", "anggota", "karyawan", "employee",
  "pegawai", "staff", "staf", "manager", "manajer", "lead", "leader", "head",
  "director", "direktur", "ceo", "cto", "cfo", "coo", "cmo", "pic", "owner",
  "tim", "team", "divisi", "departemen", "dept", "unit", "board", "papan",
  "tugas", "task", "pekerjaan", "kerjaan", "kerja", "proyek", "project",
  "deadline", "tenggat", "telat", "terlambat", "overdue", "urgent", "high",
  "medium", "low", "todo", "done", "selesai", "aktif", "status", "progres",
  "progress", "load", "beban", "optimal", "stabil", "pressure", "sibuk",
  "padat", "luang", "santai", "kosong", "kpi", "sla", "risk", "risiko",
  "kendala", "blocker", "review", "approval", "akses", "audit", "log",
  "hari", "besok", "lusa", "kemarin", "minggu", "bulan", "tahun", "pagi",
  "siang", "sore", "malam", "jam", "waktu", "jadwal", "agenda", "meeting",
  "rapat", "kalender", "pengingat", "reminder", "catatan", "note", "notes",
  "pesan", "chat", "grup", "group", "beranda", "feed", "post", "postingan",
  "poll", "polling", "drive", "file", "folder", "dokumen", "laporan", "report",
  "summary", "overview", "ringkasan", "brief", "briefing", "digest", "standup",
  "sales", "pipeline", "deal", "klien", "client", "prospek", "nda", "pks",
  "legal", "finance", "marketing", "human", "resource", "resources", "hrga",
  "management", "manajemen", "operasional", "operations", "invoice", "tagihan",
  "kontrak", "draft", "follow", "asli", "assistant", "bot", "halo", "hai",
  "hello", "help", "bantuan", "fitur", "perintah", "panduan", "menu", "info",
  "data", "daftar", "list", "top", "baru", "terbaru", "teratas", "paling",
  "punya", "milik", "soal", "tentang", "terkait", "perihal", "mengenai",
  "sama", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan",
  "putra", "putri", "jaya", "utama", "karya", "sentosa", "mandiri", "abadi",
  "nusantara", "indonesia", "global", "digital", "solusi", "teknologi",
  "cuti", "jatah", "sisa", "kuota", "saldo", "tahunan", "izin", "sakit",
  "libur", "off", "wfh", "leave", "annual", "balance", "remaining", "quota",
  "terpakai", "dipakai", "kepake", "pakai", "riwayat", "history", "histori",
  "tinggal", "punya", "ku", "gue", "gw", "aku", "saya",
]);

function normalizeText(s: string): string {
  return String(s || "")
    .toLowerCase()
    .replace(/[^\w\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const LEAVE_SLASH_COMMANDS = new Set(["/cuti", "/sisa-cuti", "/jatah-cuti", "/leave", "/my-leave"]);

export function isLeaveQuotaQueryText(rawQuestion: string): boolean {
  const trimmed = String(rawQuestion || "").trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/")) {
    const firstSpace = trimmed.search(/\s/);
    const cmd = (firstSpace === -1 ? trimmed : trimmed.slice(0, firstSpace)).toLowerCase();
    return LEAVE_SLASH_COMMANDS.has(cmd);
  }
  const norm = normalizeText(trimmed);
  if (!norm) return false;
  // Avoid hijacking drafting / writing / general how-to requests
  if (/\b(buatkan|bikin|tulis|susun|draf|draft|email|pesan|surat|caption|translate|terjemahkan|polish)\b/i.test(norm) && !/\b(sisa|jatah|kuota|saldo|berapa|terpakai|kepake)\b/i.test(norm)) {
    return false;
  }
  const hasLeaveWord = /\b(cuti|annual leave|leave balance|leave quota)\b/i.test(norm);
  if (!hasLeaveWord) return false;
  if (/\b(annual leave|leave balance|leave quota)\b/i.test(norm)) return true;
  if (/^(cuti|sisa cuti|jatah cuti|kuota cuti|saldo cuti|cek cuti|riwayat cuti)(\s+\d{4})?$/i.test(norm)) {
    return true;
  }
  return /\b(jatah|sisa|kuota|saldo|berapa|brp|brapa|cek|lihat|liat|info|informasi|terpakai|dipakai|kepake|pakai|tinggal|riwayat|histori|history|rekap|statistik|tahunan|tahun ini|tahun lalu|20\d{2})\b/i.test(norm);
}

export function isGroupOrOtherLeaveScopeQuery(rawQuestion: string): boolean {
  const norm = normalizeText(rawQuestion);
  return /\b(semua orang|semua karyawan|seluruh karyawan|semua anggota|seluruh anggota|semua pegawai|seluruh pegawai|semua tim|seluruh tim|semua divisi|seluruh divisi|orang lain|karyawan lain|anggota lain|rekan lain|teman lain|rekap cuti|daftar cuti|list cuti|cuti tim|cuti divisi|cuti departemen|cuti karyawan|cuti semua|siapa saja yang cuti|siapa aja yang cuti)\b/i.test(
    norm
  );
}

export function findOtherUserMentionForLeave(
  rawQuestion: string,
  rawDb: Record<string, any>,
  senderUserId: string
): any | null {
  const norm = normalizeText(rawQuestion);
  if (!norm) return null;
  const humans = (Array.isArray(rawDb.users) ? rawDb.users : []).filter(isHuman);
  const selfUser = humans.find((u: any) => u.user_id === senderUserId);
  const selfTokens = new Set<string>();
  if (selfUser) {
    const selfFull = normalizeText(selfUser.name || "");
    if (selfFull) selfTokens.add(selfFull);
    selfFull.split(" ").filter((t) => t.length >= 3).forEach((t) => selfTokens.add(t));
  }

  for (const u of humans) {
    if (!u || u.user_id === senderUserId) continue;
    const email = String(u.email || "").trim().toLowerCase();
    if (email && email.length >= 5 && norm.includes(normalizeText(email))) {
      return u;
    }
    const full = normalizeText(u.name || "");
    if (full && full.length >= 3 && !selfTokens.has(full) && new RegExp(`\\b${escapeRegExp(full)}\\b`, "i").test(norm)) {
      return u;
    }
    const tokens = full.split(" ").filter((t) => t.length >= 3 && !PERSON_TOKEN_STOPWORDS.has(t) && !selfTokens.has(t));
    for (const tok of tokens) {
      if (new RegExp(`\\b${escapeRegExp(tok)}\\b`, "i").test(norm)) {
        return u;
      }
    }
  }
  return null;
}

export function buildLeavePrivacyDeniedText(): string {
  return [
    `🔒 **Privasi Jatah Cuti Pribadi**`,
    ``,
    `Informasi jatah, sisa, dan riwayat cuti bersifat pribadi untuk masing-masing karyawan.`,
    `Anda hanya dapat menanyakan jatah cuti milik **Anda sendiri** — cukup ketik \`/cuti\` atau tanya *"sisa cuti saya berapa?"*.`,
    `Data cuti karyawan lain hanya dapat diakses oleh **HR** atau **Super Admin** melalui menu **HR & List Karyawan**.`,
  ].join("\n");
}

function isHuman(u: any): boolean {
  if (!u) return false;
  return !u.is_bot && u.role !== "assistant" && u.user_id !== CIRCLE_BOT_ID && u.status !== "deleted";
}

function isAssignedToTask(t: any, uid: string): boolean {
  if (!t || !uid) return false;
  return (Array.isArray(t.assignee_ids) && t.assignee_ids.includes(uid)) || t.assignee_id === uid;
}

export function isSuperAdminUser(user: any): boolean {
  if (!user || user.is_bot || user.role === "assistant" || user.status === "deleted") return false;
  return String(user.role || "").trim().toLowerCase() === "super_admin";
}

export function resolveDivisionFamily(raw?: string | null): string {
  const norm = normalizeText(String(raw || ""));
  if (!norm) return "";
  for (const [family, synonyms] of Object.entries(DIVISION_SYNONYM_GROUPS)) {
    if (synonyms.includes(norm)) return family;
  }
  if (/\b(human resources?|hrga|sdm)\b/i.test(norm)) return "hr";
  if (/\b(sales|business development|bizdev|penjualan)\b/i.test(norm)) return "sales";
  if (/\b(legal|hukum|compliance)\b/i.test(norm)) return "legal";
  if (/\b(finance|keuangan|accounting|akuntansi|billing)\b/i.test(norm)) return "finance";
  if (/\b(marketing|pemasaran)\b/i.test(norm)) return "marketing";
  if (/\b(information technology|teknologi)\b/i.test(norm)) return "it";
  if (/\b(management|manajemen)\b/i.test(norm)) return "management";
  if (/\b(operasional|operations?)\b/i.test(norm)) return "operations";
  return norm;
}

export function isSameDivision(a?: string | null, b?: string | null): boolean {
  const na = normalizeText(String(a || ""));
  const nb = normalizeText(String(b || ""));
  if (!na || !nb) return false;
  if (na === nb) return true;
  const fa = resolveDivisionFamily(na);
  const fb = resolveDivisionFamily(nb);
  if (fa && fb && fa === fb && Object.prototype.hasOwnProperty.call(DIVISION_SYNONYM_GROUPS, fa)) {
    return true;
  }
  return false;
}

export function resolveAssistantAccessScope(senderUser?: any): AssistantAccessScope {
  const isSuperAdmin = isSuperAdminUser(senderUser);
  const userId = String(senderUser?.user_id || "");
  const rawDept = String(senderUser?.department || senderUser?.division || "").trim();
  const divisionName = rawDept && rawDept !== "-" ? rawDept : "";
  const divisionKey = normalizeText(divisionName);
  const divisionFamily = resolveDivisionFamily(divisionName);

  let salesAccessMode: AssistantAccessScope["salesAccessMode"] = "none";
  if (isSuperAdmin) {
    salesAccessMode = "all";
  } else if (divisionFamily === "legal" || divisionFamily === "finance") {
    salesAccessMode = "none";
  } else if (divisionFamily === "sales" && senderUser?.can_access_sales !== false) {
    salesAccessMode = "sales";
  } else if (senderUser?.can_access_sales === true) {
    salesAccessMode = "sales";
  }

  const scopeLabel = isSuperAdmin
    ? "Seluruh Workspace"
    : divisionName
      ? `Divisi ${divisionName}`
      : "Tugas & Jadwal Pribadi";

  return {
    isSuperAdmin,
    userId,
    divisionName,
    divisionKey,
    divisionFamily,
    canQuerySalesPipeline: salesAccessMode !== "none",
    salesAccessMode,
    scopeLabel,
  };
}

export function isTaskInUserDivisionScope(
  task: any,
  rawDb: Record<string, any>,
  scope: AssistantAccessScope
): boolean {
  if (!task) return false;
  if (scope.isSuperAdmin) return true;
  if (scope.userId && isAssignedToTask(task, scope.userId)) return true;
  if (!scope.divisionKey) return false;

  const boards = Array.isArray(rawDb.boards) ? rawDb.boards : [];
  const board = task.board_id ? boards.find((b: any) => b && b.id === task.board_id) : null;
  if (board && (isSameDivision(board.department, scope.divisionName) || isSameDivision(board.name, scope.divisionName))) {
    return true;
  }
  if (scope.salesAccessMode === "sales" && board && (board.id === "board_sales_pipeline" || /sales pipeline/i.test(String(board.name || "")))) {
    return true;
  }
  if (task.department && isSameDivision(task.department, scope.divisionName)) {
    return true;
  }
  if (!board && !task.department) {
    const humans = (Array.isArray(rawDb.users) ? rawDb.users : []).filter(isHuman);
    const sameDivIds = new Set(
      humans
        .filter((u: any) => u.user_id === scope.userId || isSameDivision(u.department || u.division, scope.divisionName))
        .map((u: any) => u.user_id)
    );
    const assignees: string[] = Array.isArray(task.assignee_ids) ? [...task.assignee_ids] : [];
    if (task.assignee_id) assignees.push(task.assignee_id);
    if (assignees.some((id) => sameDivIds.has(id))) return true;
  }
  return false;
}

/**
 * Returns a strict read-scoped clone of `db` for non-Super Admin users.
 * Note: Individual task/meeting/reminder item references are preserved so in-place
 * mutations on authorized items still propagate to `rawDb`.
 */
export function createDivisionScopedDb(
  rawDb: Record<string, any>,
  senderUser?: any
): { scopedDb: Record<string, any>; scope: AssistantAccessScope } {
  const scope = resolveAssistantAccessScope(senderUser);
  if (scope.isSuperAdmin) {
    return {
      scopedDb: {
        ...rawDb,
        tasks: (Array.isArray(rawDb.tasks) ? rawDb.tasks : []).filter(
          (t: any) => t && !t.sales_trashed && !t.trashed
        ),
        sales_deals: (Array.isArray(rawDb.sales_deals) ? rawDb.sales_deals : []).filter(
          (d: any) => d && !d.trashed && !d.deleted
        ),
      },
      scope,
    };
  }

  const allUsers = Array.isArray(rawDb.users) ? rawDb.users : [];
  const scopedUsers = allUsers.filter((u: any) => {
    if (!u) return false;
    if (u.is_bot || u.role === "assistant" || u.user_id === CIRCLE_BOT_ID) return true;
    if (u.status === "deleted") return false;
    if (scope.userId && u.user_id === scope.userId) return true;
    if (!scope.divisionKey) return false;
    return isSameDivision(u.department || u.division, scope.divisionName);
  });

  const allowedUserIds = new Set<string>(
    scopedUsers.filter(isHuman).map((u: any) => String(u.user_id))
  );
  if (scope.userId) allowedUserIds.add(scope.userId);

  const allBoards = Array.isArray(rawDb.boards) ? rawDb.boards : [];
  const scopedBoards = allBoards.filter((b: any) => {
    if (!b || !scope.divisionKey) return false;
    if (isSameDivision(b.department, scope.divisionName) || isSameDivision(b.name, scope.divisionName)) {
      return true;
    }
    if (scope.salesAccessMode === "sales" && (b.id === "board_sales_pipeline" || /sales pipeline/i.test(String(b.name || "")))) {
      return true;
    }
    return false;
  });
  const allowedBoardIds = new Set<string>(scopedBoards.map((b: any) => String(b.id)));

  const allOrgUnits = Array.isArray(rawDb.org_units) ? rawDb.org_units : [];
  const scopedOrgUnits = allOrgUnits.filter((o: any) => {
    if (!o || !scope.divisionKey) return false;
    return (
      isSameDivision(o.name, scope.divisionName) ||
      (senderUser?.org_unit_id && o.id === senderUser.org_unit_id)
    );
  });

  const allTasks = Array.isArray(rawDb.tasks) ? rawDb.tasks : [];
  const scopedTasks = allTasks.filter((t: any) => {
    if (!t || t.sales_trashed || t.trashed) return false;
    if (scope.userId && isAssignedToTask(t, scope.userId)) return true;
    if (t.board_id && allowedBoardIds.has(String(t.board_id))) return true;
    if (scope.divisionKey && t.department && isSameDivision(t.department, scope.divisionName)) return true;
    if (!t.board_id && !t.department) {
      const assignees: string[] = Array.isArray(t.assignee_ids) ? [...t.assignee_ids] : [];
      if (t.assignee_id) assignees.push(t.assignee_id);
      if (assignees.some((uid) => allowedUserIds.has(String(uid)))) return true;
    }
    return false;
  });
  const allowedTaskIds = new Set<string>(scopedTasks.map((t: any) => String(t.id)));
  const allowedProjectIdsFromTasks = new Set<string>(
    scopedTasks.map((t: any) => t.project_id).filter(Boolean).map(String)
  );

  const allProjects = Array.isArray(rawDb.projects) ? rawDb.projects : [];
  const scopedProjects = allProjects.filter((p: any) => {
    if (!p) return false;
    if (scope.divisionKey && isSameDivision(p.department || p.division, scope.divisionName)) return true;
    if (p.created_by && allowedUserIds.has(String(p.created_by))) return true;
    if (Array.isArray(p.member_ids) && p.member_ids.some((id: any) => allowedUserIds.has(String(id)))) return true;
    if (allowedProjectIdsFromTasks.has(String(p.id))) return true;
    return false;
  });

  const allMeetings = Array.isArray(rawDb.meetings) ? rawDb.meetings : [];
  const scopedMeetings = allMeetings.filter((m: any) => {
    if (!m) return false;
    if (m.created_by && allowedUserIds.has(String(m.created_by))) return true;
    if (Array.isArray(m.attendee_ids) && m.attendee_ids.some((id: any) => allowedUserIds.has(String(id)))) return true;
    if (scope.divisionKey && isSameDivision(m.department || m.division, scope.divisionName)) return true;
    return false;
  });

  const allReminders = Array.isArray(rawDb.reminders) ? rawDb.reminders : [];
  const scopedReminders = allReminders.filter((r: any) => !r?.user_id || r.user_id === scope.userId);

  const allNotes = Array.isArray(rawDb.circle_notes) ? rawDb.circle_notes : [];
  const scopedNotes = allNotes.filter((n: any) => n?.user_id === scope.userId);

  const allDrive = Array.isArray(rawDb.drive_shortcuts) ? rawDb.drive_shortcuts : [];
  const scopedDrive = allDrive.filter((d: any) => {
    if (!d) return false;
    if (d.created_by && d.created_by === scope.userId) return true;
    const rawDiv = String(d.division || d.department || "").trim();
    const normDiv = normalizeText(rawDiv);
    if (!normDiv || ["umum", "general", "semua", "all"].includes(normDiv)) return true;
    return Boolean(scope.divisionKey && isSameDivision(rawDiv, scope.divisionName));
  });

  const allPosts = Array.isArray(rawDb.posts) ? rawDb.posts : [];
  const scopedPosts = allPosts.filter((p: any) => {
    if (!p) return false;
    const authorId = String(p.author_id || p.user_id || "");
    if (authorId && allowedUserIds.has(authorId)) return true;
    if (Array.isArray(p.mention_ids) && scope.userId && p.mention_ids.includes(scope.userId)) return true;
    return false;
  });

  const allPolls = Array.isArray(rawDb.polls) ? rawDb.polls : [];
  const scopedPolls = allPolls.filter((pl: any) => {
    if (!pl) return false;
    if (pl.created_by && allowedUserIds.has(String(pl.created_by))) return true;
    if (scope.userId && pl.votes_by_user && Object.prototype.hasOwnProperty.call(pl.votes_by_user, scope.userId)) {
      return true;
    }
    return false;
  });

  const allConvs = Array.isArray(rawDb.conversations) ? rawDb.conversations : [];
  const scopedConversations = allConvs.filter((c: any) => {
    if (!c || !scope.userId) return false;
    const mems = Array.isArray(c.member_ids) ? c.member_ids : Array.isArray(c.members) ? c.members : [];
    return mems.includes(scope.userId);
  });
  const allowedConvIds = new Set<string>(scopedConversations.map((c: any) => String(c.id)));

  const allGroups = Array.isArray(rawDb.groups) ? rawDb.groups : [];
  const scopedGroups = allGroups.filter((g: any) => {
    if (!g) return false;
    const mems = Array.isArray(g.member_ids) ? g.member_ids : Array.isArray(g.members) ? g.members : [];
    if (scope.userId && mems.includes(scope.userId)) return true;
    if (scope.divisionKey && isSameDivision(g.department || g.name, scope.divisionName)) return true;
    return false;
  });

  const allMessages = Array.isArray(rawDb.messages) ? rawDb.messages : [];
  const scopedMessages = allMessages.filter((m: any) => m?.conversation_id && allowedConvIds.has(String(m.conversation_id)));

  const allActivity = Array.isArray(rawDb.activity) ? rawDb.activity : [];
  const scopedActivity = allActivity.filter((a: any) => {
    if (!a) return false;
    if (a.actor_id && allowedUserIds.has(String(a.actor_id))) return true;
    if (a.task_id && allowedTaskIds.has(String(a.task_id))) return true;
    return false;
  });

  const allSalesDeals = (Array.isArray(rawDb.sales_deals) ? rawDb.sales_deals : []).filter(
    (d: any) => d && !d.trashed && !d.deleted
  );
  let scopedSalesDeals: any[] = [];
  if (scope.salesAccessMode === "sales") {
    scopedSalesDeals = allSalesDeals.filter(
      (d: any) => d && (!d.sales_owner_id || allowedUserIds.has(String(d.sales_owner_id)) || d.sales_owner_id === scope.userId)
    );
  }

  const scopedDb: Record<string, any> = {
    ...rawDb,
    users: scopedUsers,
    boards: scopedBoards,
    org_units: scopedOrgUnits,
    tasks: scopedTasks,
    projects: scopedProjects,
    meetings: scopedMeetings,
    reminders: scopedReminders,
    circle_notes: scopedNotes,
    drive_shortcuts: scopedDrive,
    posts: scopedPosts,
    polls: scopedPolls,
    conversations: scopedConversations,
    groups: scopedGroups,
    messages: scopedMessages,
    activity: scopedActivity,
    sales_deals: scopedSalesDeals,
    access_requests: [],
    invitations: [],
    audit_logs: [],
    hr_employees: [],
    hr_candidates: [],
  };

  return { scopedDb, scope };
}

function buildDivisionDeniedText(scope: AssistantAccessScope, detail: string): string {
  const allowedNote = scope.divisionName
    ? `Sebagai anggota **Divisi ${scope.divisionName}**, Anda hanya dapat menanyakan dan mengelola data terkait **Divisi ${scope.divisionName}** serta tugas/jadwal milik Anda sendiri.`
    : `Akun Anda belum terhubung ke divisi tertentu, sehingga saat ini Anda hanya dapat menanyakan tugas dan jadwal milik Anda sendiri.`;

  return [
    `🔒 **Akses Dibatasi (${scope.scopeLabel})**`,
    ``,
    detail,
    allowedNote,
    `Pertanyaan lintas divisi, data divisi lain, atau pekerjaan anggota dari divisi lain hanya dapat diakses oleh **Super Admin**.`,
  ].join("\n");
}

function findOtherDivisionMention(
  rawQuestion: string,
  norm: string,
  rawDb: Record<string, any>,
  scope: AssistantAccessScope,
  cmdToken: string
): string | null {
  const hasDivWorkContext =
    /\b(divisi|tim|team|departemen|dept|board|papan|anggota|karyawan|employee|staff|staf|orang|anak|load|beban|tugas|task|kerjaan|pekerjaan|kpi|sla|telat|overdue|siapa|progres|progress|laporan|rekap|data|performa|kondisi|target|posisi|member|personil)\b/i.test(
      norm
    );
  const isDirectDivCommand = ["/recommend", "/kpi", "/search", "/announce", "/drive"].includes(cmdToken);

  // Collect all actual divisions in workspace
  const workspaceDivisions = new Map<string, string>();
  const register = (raw?: string) => {
    const clean = String(raw || "").trim();
    if (!clean || clean.toLowerCase() === "system" || clean === "-") return;
    const key = normalizeText(clean);
    if (!key) return;
    if (!workspaceDivisions.has(key)) workspaceDivisions.set(key, clean);
  };
  (Array.isArray(rawDb.boards) ? rawDb.boards : []).forEach((b: any) => {
    if (b?.id === "board_sales_pipeline") return;
    register(b?.department || b?.name);
  });
  (Array.isArray(rawDb.org_units) ? rawDb.org_units : []).forEach((o: any) => register(o?.name));
  (Array.isArray(rawDb.users) ? rawDb.users : []).filter(isHuman).forEach((u: any) => register(u?.department || u?.division));

  // Add canonical known division synonyms
  const candidates: Array<{ term: string; displayName: string }> = [];
  for (const [key, displayName] of workspaceDivisions.entries()) {
    if (scope.divisionKey && isSameDivision(displayName, scope.divisionName)) continue;
    candidates.push({ term: key, displayName });
  }
  for (const [family, synonyms] of Object.entries(DIVISION_SYNONYM_GROUPS)) {
    if (scope.divisionFamily && scope.divisionFamily === family) continue;
    for (const syn of synonyms) {
      candidates.push({ term: syn, displayName: syn.toUpperCase() });
    }
  }

  for (const cand of candidates) {
    const term = cand.term;
    if (!term || term.length < 2) continue;

    // Allow Sales members to ask about NDA/PKS/Invoice status on their own deals
    // unless they explicitly ask about Legal/Finance division/team/members
    if (
      scope.salesAccessMode === "sales" &&
      (resolveDivisionFamily(term) === "legal" || resolveDivisionFamily(term) === "finance")
    ) {
      const explicitTeamRef = new RegExp(
        `\\b(divisi|tim|team|departemen|anggota|karyawan|employee|staff|staf|anak|orang|beban|load|kpi|kerjaan)\\s+${escapeRegExp(term)}\\b`,
        "i"
      );
      if (!explicitTeamRef.test(norm)) continue;
    }

    const wordRe = new RegExp(`\\b${escapeRegExp(term)}\\b`, "i");
    if (!wordRe.test(norm)) continue;

    if (SHORT_ACRONYM_DIV_WORDS.has(term)) {
      const upperRe = new RegExp(`\\b${escapeRegExp(term.toUpperCase())}\\b`);
      if (!upperRe.test(rawQuestion) && !hasDivWorkContext && !isDirectDivCommand) {
        continue;
      }
    }

    if (CONTEXT_REQUIRED_DIV_WORDS.has(term)) {
      const pairedRe = new RegExp(
        `\\b(divisi|tim|team|departemen|dept|board|papan|anggota|karyawan|employee|staff|staf|orang|anak|load|beban|kerjaan|kpi|sla|performa)\\s+${escapeRegExp(term)}\\b|\\b${escapeRegExp(term)}\\s+(divisi|tim|team|departemen|dept|board)\\b`,
        "i"
      );
      if (!pairedRe.test(norm) && !isDirectDivCommand) {
        continue;
      }
    }

    return cand.displayName;
  }

  return null;
}

function findOtherDivisionPersonMention(
  norm: string,
  rawDb: Record<string, any>,
  scope: AssistantAccessScope
): boolean {
  const humans = (Array.isArray(rawDb.users) ? rawDb.users : []).filter(isHuman);
  const inDivisionUsers = humans.filter(
    (u: any) =>
      u.user_id === scope.userId ||
      (scope.divisionKey && isSameDivision(u.department || u.division, scope.divisionName))
  );
  const outDivisionUsers = humans.filter(
    (u: any) =>
      u.user_id !== scope.userId &&
      (!scope.divisionKey || !isSameDivision(u.department || u.division, scope.divisionName))
  );

  // Collect tokens that belong to in-division colleagues so shared first names are not falsely blocked
  const inDivisionTokens = new Set<string>();
  for (const u of inDivisionUsers) {
    const full = normalizeText(u.name || "");
    if (full) inDivisionTokens.add(full);
    full
      .split(" ")
      .filter((t) => t.length >= 3)
      .forEach((t) => inDivisionTokens.add(t));
  }

  const wordCount = norm.split(" ").filter(Boolean).length;
  const hasPersonOrWorkContext =
    /\b(tugas|task|kerjaan|pekerjaan|load|beban|kapasitas|workload|progres|progress|kpi|sla|telat|terlambat|overdue|deadline|tenggat|status|profil|divisi|tim|team|karyawan|employee|anggota|staff|staf|siapa|ngapain|kerja|jadwal|meeting|rapat|cuti|izin|assign|handover|delegasi|rekap|laporan|performa|kinerja|target|kontak|nomor|email|hp|cek|pantau|sibuk|luang|optimal|stabil|pressure|punya|milik|handle|pegang|kerjain|selesai|proyek|project|deal|klien|client)\b/i.test(
      norm
    );

  for (const u of outDivisionUsers) {
    const full = normalizeText(u.name || "");
    const email = String(u.email || "").trim().toLowerCase();
    if (email && email.length >= 5 && norm.includes(normalizeText(email))) {
      return true;
    }
    if (full && full.length >= 3 && new RegExp(`\\b${escapeRegExp(full)}\\b`, "i").test(norm)) {
      if (!inDivisionTokens.has(full)) return true;
    }
    if (hasPersonOrWorkContext || wordCount <= 4) {
      const tokens = full.split(" ").filter((t) => t.length >= 3 && !PERSON_TOKEN_STOPWORDS.has(t));
      for (const tok of tokens) {
        if (inDivisionTokens.has(tok)) continue;
        if (new RegExp(`\\b${escapeRegExp(tok)}\\b`, "i").test(norm)) {
          return true;
        }
      }
    }
  }
  return false;
}

function mentionsSalesDealOrClient(norm: string, rawDb: Record<string, any>): boolean {
  const explicitSalesPhrase =
    /\b(sales pipeline|pipeline sales|deal klien|progres klien|progress klien|progres client|progress client|follow up klien|closed won|closed lost|daftar klien|tagihan klien|invoice klien|kontrak legal|status nda|status pks|\bnda\b|\bpks\b)\b/i;
  if (explicitSalesPhrase.test(norm)) return true;

  const deals = Array.isArray(rawDb.sales_deals) ? rawDb.sales_deals : [];
  const STOP_CLIENT_TOKENS = new Set([
    "pt", "cv", "tbk", "indonesia", "bpk", "ibu", "pak", "bu", "dr",
    "klien", "client", "perusahaan", "company", "deal", "progres", "progress",
    "status", "stage", "tahap", "proses", "sampe", "sampai", "mana", "gimana",
    "bagaimana", "sales", "pipeline", "pic", "global", "digital", "mandiri",
    "utama", "jaya", "karya", "sentosa", "abadi", "nusantara", "solusi", "teknologi",
    "group", "grup", "media", "studio", "creative", "kreatif", "agency", "system",
  ]);

  for (const d of deals) {
    if (!d || d.trashed || d.deleted) continue;
    const compNorm = normalizeText(d.company_name || "");
    const picNorm = normalizeText(d.client_pic_name || "");
    const compTokens = compNorm.split(" ").filter((t) => t.length >= 4 && !STOP_CLIENT_TOKENS.has(t));
    const picTokens = picNorm.split(" ").filter((t) => t.length >= 4 && !STOP_CLIENT_TOKENS.has(t));

    let score = 0;
    for (const tok of compTokens) {
      if (new RegExp(`\\b${escapeRegExp(tok)}\\b`, "i").test(norm)) score += 3;
    }
    for (const tok of picTokens) {
      if (new RegExp(`\\b${escapeRegExp(tok)}\\b`, "i").test(norm)) score += 2;
    }
    if (score >= 3) return true;
  }
  return false;
}

/**
 * Server-side guard evaluated BEFORE executing commands, deterministic answers,
 * Sales Pipeline queries, or Gemini LLM calls.
 */
export function detectAssistantScopeViolation(
  question: string,
  rawDb: Record<string, any>,
  senderUser?: any
): AssistantScopeCheckResult {
  const scope = resolveAssistantAccessScope(senderUser);
  if (scope.isSuperAdmin) {
    return { allowed: true };
  }

  const trimmed = String(question || "").trim();
  if (!trimmed) return { allowed: true };

  const isSlash = trimmed.startsWith("/");
  const firstSpace = trimmed.search(/\s/);
  const cmdToken = isSlash ? (firstSpace === -1 ? trimmed.toLowerCase() : trimmed.slice(0, firstSpace).toLowerCase()) : "";
  const argRaw = isSlash ? (firstSpace === -1 ? "" : trimmed.slice(firstSpace + 1).trim()) : trimmed;

  // Non-data utility commands do not read workspace division records
  if (isSlash && NON_DATA_UTILITY_COMMANDS.has(cmdToken)) {
    return { allowed: true };
  }

  // 1. Admin-only commands
  if (isSlash && ADMIN_ONLY_COMMANDS.has(cmdToken)) {
    return {
      allowed: false,
      reason: "admin_only_command",
      replyText: buildDivisionDeniedText(
        scope,
        `Perintah \`${cmdToken}\` berisi data audit dan manajemen akses seluruh workspace.`
      ),
    };
  }

  const norm = normalizeText(trimmed);

  // 1b. Strict self-only privacy for leave quota queries (even against same-division colleagues!)
  if (isLeaveQuotaQueryText(trimmed)) {
    const hasHrAccess = canAccessHrHubServer(senderUser);
    if (!hasHrAccess) {
      const mentionedOther = findOtherUserMentionForLeave(trimmed, rawDb, scope.userId);
      if (mentionedOther || isGroupOrOtherLeaveScopeQuery(trimmed)) {
        return {
          allowed: false,
          reason: "private_leave_balance",
          replyText: buildLeavePrivacyDeniedText(),
        };
      }
    }
    return { allowed: true };
  }

  // 2. Natural-language audit / access request queries
  if (
    /\b(log audit|audit log|audit keamanan|permintaan akses|access request|undangan pending|approval masuk|reset password pending|antrean approval akses)\b/i.test(
      norm
    )
  ) {
    return {
      allowed: false,
      reason: "admin_only_query",
      replyText: buildDivisionDeniedText(
        scope,
        `Informasi log audit dan permintaan akses workspace bersifat administratif.`
      ),
    };
  }

  // 3. /announce target must stay within user's own division
  if (cmdToken === "/announce") {
    const partsPipe = argRaw.split("|").map((s) => s.trim());
    const targetRaw = partsPipe.length > 1 ? partsPipe[0] : "Semua";
    const isAll = /^(semua|all)$/i.test(targetRaw);
    if (isAll || !scope.divisionName || !isSameDivision(targetRaw, scope.divisionName)) {
      return {
        allowed: false,
        reason: "cross_division_announce",
        replyText: buildDivisionDeniedText(
          scope,
          scope.divisionName
            ? `Pengumuman lintas divisi atau ke seluruh workspace dibatasi. Anda dapat mengirim pengumuman khusus ke divisi Anda dengan \`/announce ${scope.divisionName} | Isi pengumuman\`.`
            : `Anda belum memiliki divisi untuk mengirim pengumuman.`
        ),
      };
    }
    return { allowed: true };
  }

  // 4. Explicit Task ID references (TSK-xxx / T-xxx) outside user's division
  const taskRefMatches = [...trimmed.matchAll(/\b(?:tsk|t)[-_]?0*(\d+)\b/gi)];
  if (taskRefMatches.length > 0) {
    const allTasks = Array.isArray(rawDb.tasks) ? rawDb.tasks : [];
    for (const m of taskRefMatches) {
      const numVal = parseInt(m[1], 10);
      const foundTask = allTasks.find((t: any) => {
        if (!t) return false;
        if (Number(t.number) === numVal) return true;
        const sm = String(t.number_str || t.task_code || t.code || "").match(/0*(\d+)$/);
        return sm ? parseInt(sm[1], 10) === numVal : false;
      });
      if (foundTask && !isTaskInUserDivisionScope(foundTask, rawDb, scope)) {
        return {
          allowed: false,
          reason: "cross_division_task",
          replyText: buildDivisionDeniedText(
            scope,
            `Tugas yang Anda sebutkan berada di luar cakupan **${scope.scopeLabel}**.`
          ),
        };
      }
    }
  }

  // 5. Explicit [BoardName] or @mention in /task or /assign
  if (cmdToken === "/task" || /^(buat task|buatkan tugas)\b/i.test(norm)) {
    const brdMatch = trimmed.match(/\[([^\]]+)\]/);
    if (brdMatch) {
      const reqBoard = brdMatch[1].trim();
      const matchedBoard = (Array.isArray(rawDb.boards) ? rawDb.boards : []).find((b: any) =>
        String(b?.name || b?.department || "").toLowerCase().includes(reqBoard.toLowerCase())
      );
      if (
        matchedBoard &&
        (!scope.divisionKey ||
          (!isSameDivision(matchedBoard.department, scope.divisionName) &&
            !isSameDivision(matchedBoard.name, scope.divisionName)))
      ) {
        return {
          allowed: false,
          reason: "cross_division_board",
          replyText: buildDivisionDeniedText(
            scope,
            `Anda tidak dapat membuat tugas di board divisi lain.`
          ),
        };
      }
    }
    const mentionMatches = [...trimmed.matchAll(/@([^\s!#|]+)/g)];
    if (mentionMatches.length > 0) {
      const humans = (Array.isArray(rawDb.users) ? rawDb.users : []).filter(isHuman);
      for (const mm of mentionMatches) {
        const ref = mm[1].toLowerCase();
        const inDivMatch = humans.find(
          (u: any) =>
            (u.user_id === scope.userId || (scope.divisionKey && isSameDivision(u.department || u.division, scope.divisionName))) &&
            (String(u.name || "").toLowerCase().includes(ref) || String(u.email || "").toLowerCase().includes(ref))
        );
        if (inDivMatch) continue;
        const outDivMatch = humans.find(
          (u: any) =>
            u.user_id !== scope.userId &&
            (!scope.divisionKey || !isSameDivision(u.department || u.division, scope.divisionName)) &&
            (String(u.name || "").toLowerCase().includes(ref) || String(u.email || "").toLowerCase().includes(ref))
        );
        if (outDivMatch) {
          return {
            allowed: false,
            reason: "cross_division_assignee",
            replyText: buildDivisionDeniedText(
              scope,
              `Anda hanya dapat menugaskan anggota yang berada di **${scope.scopeLabel}**.`
            ),
          };
        }
      }
    }
  }

  if (cmdToken === "/assign") {
    const partsPipe = argRaw.split("|").map((s) => s.trim());
    const targetRef = partsPipe.slice(1).join(" | ").trim().replace(/^@/, "").toLowerCase();
    if (targetRef) {
      const humans = (Array.isArray(rawDb.users) ? rawDb.users : []).filter(isHuman);
      const inDiv = humans.find(
        (u: any) =>
          (u.user_id === scope.userId || (scope.divisionKey && isSameDivision(u.department || u.division, scope.divisionName))) &&
          (String(u.name || "").toLowerCase().includes(targetRef) || String(u.email || "").toLowerCase().includes(targetRef))
      );
      if (!inDiv) {
        const outDiv = humans.find(
          (u: any) =>
            String(u.name || "").toLowerCase().includes(targetRef) || String(u.email || "").toLowerCase().includes(targetRef)
        );
        if (outDiv) {
          return {
            allowed: false,
            reason: "cross_division_assign",
            replyText: buildDivisionDeniedText(
              scope,
              `Anda hanya dapat menetapkan PIC kepada anggota di dalam **${scope.scopeLabel}**.`
            ),
          };
        }
      }
    }
  }

  // 6. Explicit cross-division / all-company comparison phrasing
  if (
    /\b(semua divisi|seluruh divisi|tiap divisi|setiap divisi|antar divisi|lintas divisi|perbandingan divisi|bandingkan divisi|divisi mana|seluruh perusahaan|semua departemen|seluruh departemen|kerjaan siapapun|pekerjaan siapapun|kerjaan semua orang|semua anggota semua divisi|semua tim di workspace)\b/i.test(
      norm
    )
  ) {
    return {
      allowed: false,
      reason: "cross_division_summary",
      replyText: buildDivisionDeniedText(
        scope,
        `Permintaan untuk melihat atau membandingkan data seluruh divisi berada di luar hak akses anggota.`
      ),
    };
  }

  // 7. Mentioning another division
  const mentionedOtherDiv = findOtherDivisionMention(trimmed, norm, rawDb, scope, cmdToken);
  if (mentionedOtherDiv) {
    return {
      allowed: false,
      reason: "other_division_mentioned",
      replyText: buildDivisionDeniedText(
        scope,
        `Anda menanyakan informasi mengenai divisi lain di luar **${scope.scopeLabel}**.`
      ),
    };
  }

  // 8. Mentioning a colleague outside sender's division
  if (findOtherDivisionPersonMention(norm, rawDb, scope)) {
    return {
      allowed: false,
      reason: "other_division_person",
      replyText: buildDivisionDeniedText(
        scope,
        `Anda menanyakan informasi mengenai anggota yang berada di luar **${scope.scopeLabel}**.`
      ),
    };
  }

  // 9. Sales Pipeline / Client / Deal / NDA / PKS queries by unauthorized divisions
  // Allow Legal & Finance to ask about their OWN division's Task Cards (e.g., NDA/PKS tasks for Legal,
  // invoice tasks for Finance) without accessing Sales Pipeline deals, values, stages, or client tracker data.
  if (!scope.canQuerySalesPipeline && mentionsSalesDealOrClient(norm, rawDb)) {
    const hasOwnTaskContext =
      /\b(tugas|task|kerjaan|pekerjaan|card|board|papan|checklist|deadline|tenggat|overdue|telat|terlambat|beban|load|workload|kpi|sla|progres tim|divisi saya|tugasku|taskku)\b/i.test(
        norm
      ) || ["/task", "/overdue", "/load", "/kpi", "/morning-brief", "/search"].includes(cmdToken);
    const hasExplicitPipelineQuery =
      /\b(sales pipeline|pipeline sales|nilai deal|deal value|omzet|revenue|closed won|closed lost|follow up klien|progres klien|progress klien|progres client|progress client|progres deal|progress deal|tahap deal|stage deal|daftar klien|siklus klien|upsell|renewal)\b/i.test(
        norm
      );
    const isLegalOwnTaskQuery =
      scope.divisionFamily === "legal" &&
      hasOwnTaskContext &&
      !hasExplicitPipelineQuery &&
      !/\b(invoice|tagihan)\b/i.test(norm);
    const isFinanceOwnTaskQuery =
      scope.divisionFamily === "finance" &&
      hasOwnTaskContext &&
      !hasExplicitPipelineQuery &&
      !/\b(nda|pks|kontrak legal)\b/i.test(norm);

    if (!isLegalOwnTaskQuery && !isFinanceOwnTaskQuery) {
      const detail =
        scope.divisionFamily === "legal" || scope.divisionFamily === "finance"
          ? `Data Sales Pipeline (progres deal, nilai transaksi, dan daftar klien) tidak dapat diakses melalui divisi **${scope.divisionName || scope.divisionFamily}**. Anda dapat memantau pekerjaan yang masuk melalui **Card Tugas** di menu **Tugas** atau menanyakan daftar tugas divisi Anda di sini.`
          : `Informasi Sales Pipeline, progres klien, dokumen NDA/PKS, dan tagihan klien berada di luar cakupan **${scope.scopeLabel}**.`;
      return {
        allowed: false,
        reason: "sales_pipeline_out_of_scope",
        replyText: buildDivisionDeniedText(scope, detail),
      };
    }
  }

  return { allowed: true };
}
