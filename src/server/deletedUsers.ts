export interface DeletedUserProfile {
  user_id: string;
  name: string;
  email?: string;
  avatar?: string;
  picture?: string;
  department?: string;
  job_title?: string;
  role?: string;
  deleted_at?: string;
  status: "deleted";
  is_deleted: true;
}

const GENERIC_PLACEHOLDER_NAMES = new Set([
  "?",
  "-",
  "—",
  "system",
  "system (akun dihapus)",
  "admin",
  "user",
  "employee",
  "member",
  "tim",
  "tim sales",
  "tim legal",
  "tim finance",
  "anggota",
  "anggota tim",
  "rekan kerja",
  "rekan lintas divisi",
  "pengguna",
  "pengguna dihapus",
  "akun dihapus",
  "belum ditentukan",
  "belum ditugaskan",
  "unknown",
  "menunggu tim legal",
  "menunggu tim finance",
]);

export function isUsableHistoricalName(rawName: unknown, uid?: string): boolean {
  const s = String(rawName || "").trim();
  if (!s || s.length < 2) return false;
  const lower = s.toLowerCase();
  if (GENERIC_PLACEHOLDER_NAMES.has(lower)) return false;
  if (uid && lower === String(uid).trim().toLowerCase()) return false;
  // Reject raw generated user IDs like usr_123456, user_abc123, or pure UUIDs
  if (/^(usr|user|u)_[a-z0-9_-]{4,}$/i.test(s)) return false;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return false;
  return true;
}

export function deriveFallbackNameFromEmail(email?: string): string {
  const clean = String(email || "").trim().toLowerCase();
  if (!clean || !clean.includes("@")) return "";
  const local = clean.split("@")[0] || "";
  const words = local
    .replace(/[._-]+/g, " ")
    .replace(/\d+$/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "";
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

export function sanitizeDeletedUserProfile(
  raw: Record<string, any> | null | undefined,
  fallbackUid?: string
): DeletedUserProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const uid = String(raw.user_id || raw.id || fallbackUid || "").trim();
  if (!uid || uid === "user_circle_assistant" || uid === "system" || uid === "system_scheduler") {
    return null;
  }
  const cleanEmail = String(raw.email || "").toLowerCase().trim();
  let cleanName = String(raw.name || "").trim();
  if (!isUsableHistoricalName(cleanName, uid)) {
    const emailDerived = deriveFallbackNameFromEmail(cleanEmail);
    cleanName = isUsableHistoricalName(emailDerived, uid) ? emailDerived : "";
  }
  if (!cleanName) return null;

  const avatar = String(raw.avatar || raw.picture || "").trim();
  const picture = String(raw.picture || raw.avatar || "").trim();
  return {
    user_id: uid,
    name: cleanName,
    ...(cleanEmail ? { email: cleanEmail } : {}),
    ...(avatar ? { avatar } : {}),
    ...(picture ? { picture } : {}),
    ...(raw.department ? { department: String(raw.department).trim() } : {}),
    ...(raw.job_title || raw.title ? { job_title: String(raw.job_title || raw.title).trim() } : {}),
    ...(raw.role ? { role: String(raw.role).trim() } : {}),
    deleted_at: String(raw.deleted_at || new Date().toISOString()),
    status: "deleted",
    is_deleted: true,
  };
}

export function ensureDeletedUserProfilesMap(db: Record<string, any>): Record<string, DeletedUserProfile> {
  if (!db.deleted_user_profiles || typeof db.deleted_user_profiles !== "object" || Array.isArray(db.deleted_user_profiles)) {
    db.deleted_user_profiles = {};
  }
  return db.deleted_user_profiles as Record<string, DeletedUserProfile>;
}

export function recordDeletedUserProfile(
  db: Record<string, any>,
  raw: Record<string, any> | null | undefined,
  options?: { deletedAt?: string }
): DeletedUserProfile | null {
  const sanitized = sanitizeDeletedUserProfile(raw);
  if (!sanitized) return null;
  const map = ensureDeletedUserProfilesMap(db);
  const existing = map[sanitized.user_id];
  const merged: DeletedUserProfile = {
    user_id: sanitized.user_id,
    name: isUsableHistoricalName(sanitized.name, sanitized.user_id)
      ? sanitized.name
      : existing?.name || sanitized.name,
    email: sanitized.email || existing?.email,
    avatar: sanitized.avatar || existing?.avatar,
    picture: sanitized.picture || existing?.picture || sanitized.avatar || existing?.avatar,
    department: sanitized.department || existing?.department,
    job_title: sanitized.job_title || existing?.job_title,
    role: sanitized.role || existing?.role,
    deleted_at: options?.deletedAt || existing?.deleted_at || sanitized.deleted_at || new Date().toISOString(),
    status: "deleted",
    is_deleted: true,
  };
  map[sanitized.user_id] = merged;
  return merged;
}

export function removeDeletedUserProfile(
  db: Record<string, any>,
  userId?: string | null,
  email?: string | null
): boolean {
  const map = db?.deleted_user_profiles;
  if (!map || typeof map !== "object") return false;
  const cleanUid = String(userId || "").trim();
  const cleanEmail = String(email || "").toLowerCase().trim();
  let removed = false;
  if (cleanUid && map[cleanUid]) {
    delete map[cleanUid];
    removed = true;
  }
  if (cleanEmail) {
    for (const [k, v] of Object.entries<any>(map)) {
      if (v && String(v.email || "").toLowerCase().trim() === cleanEmail) {
        delete map[k];
        removed = true;
      }
    }
  }
  return removed;
}

export function mergeDeletedUserProfilesMap(
  primaryMap: unknown,
  secondaryMap: unknown,
  activeUserIdSet?: Set<string>
): Record<string, DeletedUserProfile> {
  const out: Record<string, DeletedUserProfile> = {};
  const ingest = (src: unknown, preferIncoming: boolean) => {
    if (!src || typeof src !== "object" || Array.isArray(src)) return;
    for (const [key, val] of Object.entries(src as Record<string, any>)) {
      const sanitized = sanitizeDeletedUserProfile(val, key);
      if (!sanitized) continue;
      if (activeUserIdSet?.has(sanitized.user_id)) continue;
      const cur = out[sanitized.user_id];
      if (!cur) {
        out[sanitized.user_id] = sanitized;
      } else {
        out[sanitized.user_id] = {
          user_id: sanitized.user_id,
          name: preferIncoming ? (sanitized.name || cur.name) : (cur.name || sanitized.name),
          email: preferIncoming ? (sanitized.email || cur.email) : (cur.email || sanitized.email),
          avatar: preferIncoming ? (sanitized.avatar || cur.avatar) : (cur.avatar || sanitized.avatar),
          picture: preferIncoming ? (sanitized.picture || cur.picture) : (cur.picture || sanitized.picture),
          department: preferIncoming ? (sanitized.department || cur.department) : (cur.department || sanitized.department),
          job_title: preferIncoming ? (sanitized.job_title || cur.job_title) : (cur.job_title || sanitized.job_title),
          role: preferIncoming ? (sanitized.role || cur.role) : (cur.role || sanitized.role),
          deleted_at: cur.deleted_at || sanitized.deleted_at,
          status: "deleted",
          is_deleted: true,
        };
      }
    }
  };
  ingest(secondaryMap, false);
  ingest(primaryMap, true);
  return out;
}

export function getDeletedUsersList(db: Record<string, any>): DeletedUserProfile[] {
  const map = db?.deleted_user_profiles;
  if (!map || typeof map !== "object" || Array.isArray(map)) return [];
  const activeIds = new Set<string>(
    (Array.isArray(db?.users) ? db.users : [])
      .map((u: any) => String(u?.user_id || "").trim())
      .filter(Boolean)
  );
  const list: DeletedUserProfile[] = [];
  for (const [key, val] of Object.entries<any>(map)) {
    const sanitized = sanitizeDeletedUserProfile(val, key);
    if (!sanitized) continue;
    if (activeIds.has(sanitized.user_id)) continue;
    list.push(sanitized);
  }
  return list;
}

export function resolveUserFromDb(db: Record<string, any>, uid: unknown): any | null {
  const cleanUid = String(uid || "").trim();
  if (!cleanUid) return null;
  const active = (Array.isArray(db?.users) ? db.users : []).find(
    (u: any) => u && String(u.user_id || "").trim() === cleanUid
  );
  if (active) return active;
  const map = db?.deleted_user_profiles;
  if (map && typeof map === "object" && map[cleanUid]) {
    return sanitizeDeletedUserProfile(map[cleanUid], cleanUid);
  }
  return null;
}

export function getAllKnownUsersForLookup(db: Record<string, any>): any[] {
  const active = Array.isArray(db?.users) ? db.users.filter((u: any) => u && u.user_id) : [];
  const deleted = getDeletedUsersList(db);
  return [...deleted, ...active];
}

/**
 * Automatically recovers names/metadata of previously deleted accounts from
 * existing historical records (access_requests, messages, audit_logs, tasks,
 * sales_deals, posts, HR records, meetings, notifications, projects, etc.)
 * so ownership & history never fall back to "?".
 */
export function backfillDeletedUserProfiles(db: Record<string, any>): boolean {
  if (!db || typeof db !== "object") return false;
  const map = ensureDeletedUserProfilesMap(db);
  const activeIds = new Set<string>(
    (Array.isArray(db.users) ? db.users : [])
      .map((u: any) => String(u?.user_id || "").trim())
      .filter(Boolean)
  );

  let changed = false;

  const tryRecord = (
    rawUid: unknown,
    rawName: unknown,
    extra?: { email?: unknown; avatar?: unknown; department?: unknown; job_title?: unknown; role?: unknown; deleted_at?: unknown }
  ) => {
    const uid = String(rawUid || "").trim();
    if (!uid || activeIds.has(uid) || uid === "user_circle_assistant" || uid === "system" || uid === "system_scheduler") {
      return;
    }
    const email = String(extra?.email || "").toLowerCase().trim();
    const candidateName = String(rawName || "").trim();
    const usableName = isUsableHistoricalName(candidateName, uid)
      ? candidateName
      : deriveFallbackNameFromEmail(email);
    if (!isUsableHistoricalName(usableName, uid)) return;

    const existing = map[uid];
    const avatar = String(extra?.avatar || "").trim();
    const dept = String(extra?.department || "").trim();
    const jobTitle = String(extra?.job_title || "").trim();
    const role = String(extra?.role || "").trim();
    const deletedAt = String(extra?.deleted_at || "").trim();

    if (!existing) {
      map[uid] = {
        user_id: uid,
        name: usableName,
        ...(email ? { email } : {}),
        ...(avatar ? { avatar, picture: avatar } : {}),
        ...(dept ? { department: dept } : {}),
        ...(jobTitle ? { job_title: jobTitle } : {}),
        ...(role ? { role } : {}),
        deleted_at: deletedAt || new Date().toISOString(),
        status: "deleted",
        is_deleted: true,
      };
      changed = true;
      return;
    }

    let updated = false;
    if (!existing.email && email) { existing.email = email; updated = true; }
    if (!existing.avatar && avatar) { existing.avatar = avatar; existing.picture = avatar; updated = true; }
    if (!existing.department && dept) { existing.department = dept; updated = true; }
    if (!existing.job_title && jobTitle) { existing.job_title = jobTitle; updated = true; }
    if (!existing.role && role) { existing.role = role; updated = true; }
    if (updated) changed = true;
  };

  // 1. Access requests (delete_user / password_reset / join requests store exact target_user_id + name + email + department)
  for (const r of Array.isArray(db.access_requests) ? db.access_requests : []) {
    if (!r || typeof r !== "object") continue;
    tryRecord(r.target_user_id || r.user_id, r.name, {
      email: r.email,
      department: r.department,
      deleted_at: r.type === "delete_user" ? (r.approved_at || r.created_at) : undefined,
    });
  }

  // 2. Messages (sender_id + sender_name, and embedded access_request cards)
  for (const m of Array.isArray(db.messages) ? db.messages : []) {
    if (!m || typeof m !== "object") continue;
    tryRecord(m.sender_id || m.user_id, m.sender_name, { avatar: m.sender_avatar });
    if (m.access_request && typeof m.access_request === "object") {
      const ar = m.access_request;
      tryRecord(ar.target_user_id || ar.user_id, ar.name, {
        email: ar.email,
        department: ar.department,
        deleted_at: ar.type === "delete_user" ? (ar.approved_at || ar.created_at) : undefined,
      });
    }
  }

  // 3. Audit logs
  for (const log of Array.isArray(db.audit_logs) ? db.audit_logs : []) {
    if (!log || typeof log !== "object") continue;
    tryRecord(log.actor_id, log.actor_name);
    tryRecord(log.target_user_id, log.target_user_name);
  }

  // 4. Tasks (creator, requestor, assignee, comments, activity, pending_assignees, sales approval slots)
  for (const t of Array.isArray(db.tasks) ? db.tasks : []) {
    if (!t || typeof t !== "object") continue;
    tryRecord(t.created_by, t.created_by_name);
    tryRecord(t.requestor_id, t.requestor_name);
    tryRecord(t.assignee_id, t.assignee_name);
    for (const c of Array.isArray(t.comments) ? t.comments : []) {
      if (!c) continue;
      tryRecord(c.user_id || c.author_id, c.author_name || c.user_name, { avatar: c.author_avatar });
    }
    for (const a of Array.isArray(t.activity) ? t.activity : []) {
      if (!a) continue;
      tryRecord(a.actor_id || a.user_id, a.actor_name || a.user_name);
    }
    for (const pa of Array.isArray(t.pending_assignees) ? t.pending_assignees : []) {
      if (!pa) continue;
      tryRecord(pa.user_id, pa.name || pa.user_name, { email: pa.email, department: pa.department });
    }
    const slots = t.approvals?.sales_slots || t.approval?.sales_slots;
    if (slots && typeof slots === "object") {
      if (slots.dept_manager) tryRecord(slots.dept_manager.user_id, slots.dept_manager.name || slots.dept_manager.user_name);
      if (slots.sales_pic) tryRecord(slots.sales_pic.user_id, slots.sales_pic.name || slots.sales_pic.user_name);
    }
  }

  // 5. Sales deals & daily tasks
  for (const d of Array.isArray(db.sales_deals) ? db.sales_deals : []) {
    if (!d || typeof d !== "object") continue;
    tryRecord(d.sales_owner_id, d.sales_owner_name, { avatar: d.sales_owner_avatar, department: "Sales" });
    tryRecord(d.created_by, d.created_by_name);
    tryRecord(d.legal_pic_id, d.legal_pic_name, { department: "Legal" });
    tryRecord(d.finance_pic_id, d.finance_pic_name, { department: "Finance" });
    for (const a of Array.isArray(d.activities) ? d.activities : []) {
      if (!a) continue;
      tryRecord(a.actor_id || a.author_id, a.actor_name || a.author_name, { avatar: a.author_avatar });
    }
    const docFeedbackLists = [
      d.legal_tracker?.nda?.feedback_log,
      d.legal_tracker?.pks?.feedback_log,
      d.invoice_tracker?.feedback_log,
      ...(Array.isArray(d.custom_docs) ? d.custom_docs.map((cd: any) => cd?.feedback_log) : []),
    ];
    for (const list of docFeedbackLists) {
      for (const fb of Array.isArray(list) ? list : []) {
        if (!fb) continue;
        tryRecord(fb.author_id, fb.author_name, { avatar: fb.author_avatar });
      }
    }
  }
  for (const st of Array.isArray(db.sales_daily_tasks) ? db.sales_daily_tasks : []) {
    if (!st || typeof st !== "object") continue;
    tryRecord(st.user_id || st.sales_owner_id, st.user_name || st.sales_owner_name, { department: "Sales" });
  }

  // 6. Posts
  for (const p of Array.isArray(db.posts) ? db.posts : []) {
    if (!p || typeof p !== "object") continue;
    tryRecord(p.author_id, p.author_name || p.author?.name, { avatar: p.author_avatar || p.author?.avatar });
  }

  // 7. Meetings
  for (const m of Array.isArray(db.meetings) ? db.meetings : []) {
    if (!m || typeof m !== "object") continue;
    tryRecord(m.created_by || m.organizer_id, m.organizer_name || m.created_by_name);
    for (const att of Array.isArray(m.attendees) ? m.attendees : []) {
      if (att && typeof att === "object") {
        tryRecord(att.user_id, att.name, { email: att.email, avatar: att.avatar });
      }
    }
  }

  // 8. Notifications
  for (const n of Array.isArray(db.notifications) ? db.notifications : []) {
    if (!n || typeof n !== "object") continue;
    tryRecord(n.actor_id, n.actor_name);
  }

  // 9. HR records & Employee Archives
  for (const rec of Array.isArray(db.hr_leave_records) ? db.hr_leave_records : []) {
    if (!rec || typeof rec !== "object") continue;
    tryRecord(rec.user_id, rec.user_name || rec.employee_name || rec.name, { department: rec.department });
    tryRecord(rec.delegate_id, rec.delegate_name);
    tryRecord(rec.approver_id, rec.approver_name);
  }
  for (const arc of Array.isArray(db.employee_archives) ? db.employee_archives : []) {
    if (!arc || typeof arc !== "object") continue;
    tryRecord(arc.user_id || arc.employee_id, arc.employee_name || arc.user_name, { department: arc.division || arc.department });
    tryRecord(arc.created_by, arc.created_by_name);
  }
  for (const proj of Array.isArray(db.projects) ? db.projects : []) {
    if (!proj || typeof proj !== "object") continue;
    tryRecord(proj.owner_id, proj.owner_name);
    tryRecord(proj.created_by, proj.created_by_name);
  }
  for (const item of Array.isArray(db.marketplace_listings) ? db.marketplace_listings : []) {
    if (!item || typeof item !== "object") continue;
    tryRecord(item.seller_id, item.seller_name, { avatar: item.seller_avatar });
  }
  for (const ord of Array.isArray(db.marketplace_orders) ? db.marketplace_orders : []) {
    if (!ord || typeof ord !== "object") continue;
    tryRecord(ord.buyer_id, ord.buyer_name);
    tryRecord(ord.seller_id, ord.seller_name);
  }

  // Clean out any entry that is currently an active user
  for (const uid of Object.keys(map)) {
    if (activeIds.has(uid)) {
      delete map[uid];
      changed = true;
    }
  }

  return changed;
}
