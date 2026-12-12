export const DEFAULT_SEED_USER_IDS = new Set([
  'user_admin1',
  'user_superadmin_saeful',
  'user_circle_assistant',
]);

export const PURGED_TESTER_USER_IDS = new Set([
  'user_g_e232f75102',
  'user_g_6136358215',
  'user_g_9187e6f0d2',
  'user_1795703796220',
  'user_g_d45ca9e11d',
  'user_test_mkt',
  'user_g_9bbc314397',
  'user_g_ba2b982a77',
]);

export const PURGED_TESTER_USER_EMAILS = new Set([
  'test.bypass@gmail.com',
  'test.asli@asliri.id',
  'smoke.ext@gmail.com',
  'verify_1795703796213@asliri.id',
  'smoke.asli@asliri.id',
  'delext_1795882470821@gmail.com',
  'deltest_1795882470790@asliri.id',
  'jessica@asliri.id',
]);

export function isPurgedTesterUser(user: any): boolean {
  if (!user || typeof user !== 'object') return false;
  const uid = String(user.user_id || user.id || '').trim();
  const email = String(user.email || '').toLowerCase().trim();
  if (uid && PURGED_TESTER_USER_IDS.has(uid)) return true;
  if (email && PURGED_TESTER_USER_EMAILS.has(email)) return true;
  return false;
}

export function getItemId(item: any, altKey?: string): string {
  if (!item || typeof item !== 'object') return '';
  const raw =
    item.id ??
    (altKey ? item[altKey] : undefined) ??
    item.task_id ??
    item.board_id ??
    item.post_id ??
    item.note_id ??
    item.user_id;
  return raw ? String(raw).trim() : '';
}

export function getTaskApprovedBy(task: any): string[] {
  if (!task || typeof task !== 'object') return [];
  const rawA = Array.isArray(task?.approvals?.approved_by) ? task.approvals.approved_by : [];
  const rawB = Array.isArray(task?.approval?.approved_by) ? task.approval.approved_by : [];
  return Array.from(
    new Set(
      [...rawA, ...rawB]
        .map((id: any) => String(id || '').trim())
        .filter(Boolean)
    )
  );
}

export function hasTwoOrMoreApprovals(task: any): boolean {
  return getTaskApprovedBy(task).length >= 2;
}

export function enforceTaskApprovalInvariant(task: any, extraApproved: string[] = []): any {
  if (!task || typeof task !== 'object') return task;
  const approvedBy = Array.from(
    new Set([
      ...getTaskApprovedBy(task),
      ...(Array.isArray(extraApproved) ? extraApproved.map((x) => String(x || '').trim()).filter(Boolean) : []),
    ])
  );
  const existingApprovals =
    (task.approvals && typeof task.approvals === 'object' ? task.approvals : null) ||
    (task.approval && typeof task.approval === 'object' ? task.approval : null) ||
    {};

  if (approvedBy.length >= 2) {
    const completedAt = task.completed_at || task.updated_at || new Date().toISOString();
    let compliance = 'On time';
    if (task.deadline) {
      const dlMs = new Date(task.deadline).getTime();
      const compMs = new Date(completedAt).getTime();
      if (!Number.isNaN(dlMs) && !Number.isNaN(compMs) && compMs > dlMs) {
        compliance = 'Overdue';
      }
    }
    const syncedApprovals = {
      needed: 2,
      ...existingApprovals,
      approved_by: approvedBy,
      status: 'approved',
    };
    return {
      ...task,
      status: 'done',
      progress: 100,
      completed_at: completedAt,
      completed_by: task.completed_by || approvedBy[approvedBy.length - 1],
      deadline_compliance: compliance,
      approvals: syncedApprovals,
      approval: syncedApprovals,
    };
  }

  const nextStatus =
    task.status === 'done'
      ? 'approved'
      : approvedBy.length === 1
        ? 'partial'
        : existingApprovals.status || 'pending';
  const syncedApprovals = {
    needed: 2,
    ...existingApprovals,
    approved_by: approvedBy,
    status: nextStatus,
  };
  const nextProgress =
    approvedBy.length === 1 && (!Array.isArray(task.checkpoints) || task.checkpoints.length === 0)
      ? Math.max(Number(task.progress) || 0, 50)
      : task.progress;

  return {
    ...task,
    ...(nextProgress !== undefined ? { progress: nextProgress } : {}),
    approvals: syncedApprovals,
    approval: syncedApprovals,
  };
}

function isFallbackAvatarUrl(url: any): boolean {
  const s = String(url || '').trim();
  return !s || s.includes('api.dicebear.com') || s.startsWith('data:image/svg+xml');
}

function mergeTwoUserRecords(existing: any, incoming: any): any {
  const curTime = new Date(existing?.updated_at || existing?.created_at || 0).getTime() || 0;
  const incTime = new Date(incoming?.updated_at || incoming?.created_at || 0).getTime() || 0;
  const curKeys = Object.keys(existing || {}).length;
  const incKeys = Object.keys(incoming || {}).length;
  const incomingWins = incTime > curTime || (incTime === curTime && incKeys > curKeys);

  const primary = incomingWins ? incoming : existing;
  const secondary = incomingWins ? existing : incoming;
  const merged: any = { ...secondary, ...primary };

  // Fill any empty/missing fields in primary from secondary
  for (const [k, v] of Object.entries(secondary || {})) {
    const pv = merged[k];
    const isEmptyPrimary =
      pv === undefined || pv === null || pv === '' || (Array.isArray(pv) && pv.length === 0);
    const hasSecondary =
      v !== undefined && v !== null && v !== '' && (!Array.isArray(v) || v.length > 0);
    if (isEmptyPrimary && hasSecondary) {
      merged[k] = v;
    }
  }

  // Prefer real uploaded/Google avatar over Dicebear or inline SVG fallback
  if (isFallbackAvatarUrl(merged.avatar) && !isFallbackAvatarUrl(secondary?.avatar)) {
    merged.avatar = secondary.avatar;
  }
  if (isFallbackAvatarUrl(merged.picture) && !isFallbackAvatarUrl(secondary?.picture)) {
    merged.picture = secondary.picture;
  }
  if (isFallbackAvatarUrl(merged.avatar) && !isFallbackAvatarUrl(merged.picture)) {
    merged.avatar = merged.picture;
  }
  if (isFallbackAvatarUrl(merged.picture) && !isFallbackAvatarUrl(merged.avatar)) {
    merged.picture = merged.avatar;
  }

  // Keep active status if either copy is active
  if (existing?.status === 'active' || incoming?.status === 'active') {
    merged.status = 'active';
  }
  // Keep highest token_version
  merged.token_version = Math.max(
    Number(existing?.token_version || 1),
    Number(incoming?.token_version || 1)
  );
  // Keep canonical user_id (prefer existing if present)
  if (existing?.user_id) {
    merged.user_id = String(existing.user_id).trim();
  }
  if (merged.email) {
    merged.email = String(merged.email).trim();
  }
  return merged;
}

export function deduplicateUsersList(
  existingList: any[],
  incomingList: any[] = [],
  deletedIds?: Set<string>,
  deletedEmails?: Set<string>
): any[] {
  const out: any[] = [];
  const idxById = new Map<string, number>();
  const idxByEmail = new Map<string, number>();

  const combined = [
    ...(Array.isArray(existingList) ? existingList : []),
    ...(Array.isArray(incomingList) ? incomingList : []),
  ];

  for (const raw of combined) {
    if (!raw || typeof raw !== 'object') continue;
    const uid = String(raw.user_id || raw.id || '').trim();
    const email = String(raw.email || '').toLowerCase().trim();
    if (!uid && !email) continue;

    if (isPurgedTesterUser(raw)) continue;
    if (deletedIds && uid && deletedIds.has(uid)) continue;
    if (deletedEmails && email && deletedEmails.has(email)) continue;

    const existingIdx =
      (uid ? idxById.get(uid) : undefined) ??
      (email ? idxByEmail.get(email) : undefined);

    if (existingIdx === undefined) {
      const nextIdx = out.length;
      const copy = { ...raw, ...(uid ? { user_id: uid } : {}) };
      out.push(copy);
      if (uid) idxById.set(uid, nextIdx);
      if (email) idxByEmail.set(email, nextIdx);
    } else {
      const merged = mergeTwoUserRecords(out[existingIdx], raw);
      out[existingIdx] = merged;
      const mergedUid = String(merged.user_id || '').trim();
      const mergedEmail = String(merged.email || '').toLowerCase().trim();
      if (mergedUid) idxById.set(mergedUid, existingIdx);
      if (uid) idxById.set(uid, existingIdx);
      if (mergedEmail) idxByEmail.set(mergedEmail, existingIdx);
      if (email) idxByEmail.set(email, existingIdx);
    }
  }

  return out;
}

export function mergeItemsById(existingList: any[], incomingList: any[], altKey?: string): any[] {
  if (altKey === 'user_id') {
    return deduplicateUsersList(existingList, incomingList);
  }
  const out: any[] = [];
  const idxMap = new Map<string, number>();

  const pushOrMerge = (rawItem: any) => {
    if (!rawItem || typeof rawItem !== 'object') return;
    const id = getItemId(rawItem, altKey);
    if (!id) return;
    const normalized = !rawItem.id ? { ...rawItem, id } : rawItem;
    const existingIdx = idxMap.get(id);
    if (existingIdx === undefined) {
      idxMap.set(id, out.length);
      out.push(normalized);
    } else {
      const cur = out[existingIdx];
      const curTime = new Date(cur?.updated_at || cur?.created_at || 0).getTime();
      const incTime = new Date(normalized?.updated_at || normalized?.created_at || 0).getTime();
      if (incTime > curTime) {
        out[existingIdx] = { ...cur, ...normalized };
      } else {
        // Fill any missing non-empty sub-arrays (comments/attachments) if current has fewer
        if (
          altKey === 'task_id' &&
          Array.isArray(normalized?.comments) &&
          normalized.comments.length > (Array.isArray(cur?.comments) ? cur.comments.length : 0)
        ) {
          out[existingIdx] = {
            ...out[existingIdx],
            comments: mergeItemsById(cur?.comments || [], normalized.comments),
          };
        }
      }
    }
  };

  for (const ex of Array.isArray(existingList) ? existingList : []) {
    pushOrMerge(ex);
  }
  for (const inc of Array.isArray(incomingList) ? incomingList : []) {
    pushOrMerge(inc);
  }
  return out;
}

export function mergeTasksArrayNonDestructive(existingList: any[], incomingList: any[]): any[] {
  const out = (Array.isArray(existingList) ? existingList : [])
    .filter((t) => t && typeof t === 'object')
    .map((t) => enforceTaskApprovalInvariant(t));
  const idxMap = new Map<string, number>();
  out.forEach((it, idx) => {
    const id = getItemId(it, 'task_id');
    if (id) idxMap.set(id, idx);
  });

  for (const rawInc of Array.isArray(incomingList) ? incomingList : []) {
    const id = getItemId(rawInc, 'task_id');
    if (!id) continue;
    const normalized = enforceTaskApprovalInvariant(!rawInc.id ? { ...rawInc, id } : rawInc);
    const existingIdx = idxMap.get(id);
    if (existingIdx === undefined) {
      idxMap.set(id, out.length);
      out.push(normalized);
      continue;
    }

    const cur = out[existingIdx];
    const curTime = new Date(cur?.updated_at || cur?.created_at || 0).getTime();
    const incTime = new Date(normalized?.updated_at || normalized?.created_at || 0).getTime();

    const curApproved = getTaskApprovedBy(cur);
    const incApproved = getTaskApprovedBy(normalized);
    const incWasExplicitlyRevised =
      normalized?.approvals?.status === 'revised' &&
      incApproved.length === 0 &&
      curApproved.length < 2 &&
      incTime > curTime;

    // 2+ approvals is strictly monotonic ("saklek"): always union approvals unless <2 and explicitly revised
    const mergedApproved = incWasExplicitlyRevised
      ? []
      : Array.from(new Set([...curApproved, ...incApproved].filter(Boolean)));

    const isSaklekApprovedDone = mergedApproved.length >= 2;
    const curCompleted100Done =
      cur?.status === 'done' && Number(cur?.progress ?? 0) >= 100 && normalized?.approvals?.status !== 'revised';
    const incCompleted100Done =
      normalized?.status === 'done' && Number(normalized?.progress ?? 0) >= 100 && cur?.approvals?.status !== 'revised';

    const curComments = Array.isArray(cur?.comments) ? cur.comments : [];
    const incComments = Array.isArray(normalized?.comments) ? normalized.comments : [];
    const mergedComments =
      incComments.length > 0 ? mergeItemsById(curComments, incComments) : curComments;

    const curCps = Array.isArray(cur?.checkpoints) ? cur.checkpoints : [];
    const incCps = Array.isArray(normalized?.checkpoints) ? normalized.checkpoints : [];
    const mergedCps = incCps.length > curCps.length || incTime > curTime ? incCps : curCps;

    const base = incTime > curTime ? { ...cur, ...normalized } : { ...normalized, ...cur };

    // Prevent stale/older non-done status from reverting a 2/2-approved or 100%-done task
    let merged: any = {
      ...base,
      comments: mergedComments,
      checkpoints: mergedCps,
    };

    if (isSaklekApprovedDone) {
      merged = {
        ...merged,
        status: 'done',
        progress: 100,
        completed_at: cur?.completed_at || normalized?.completed_at || base.updated_at || new Date().toISOString(),
        completed_by: cur?.completed_by || normalized?.completed_by || mergedApproved[mergedApproved.length - 1],
      };
    } else if ((curCompleted100Done && incTime > curTime && normalized.status !== 'done') || incCompleted100Done) {
      const doneSource = curCompleted100Done ? cur : normalized;
      merged = {
        ...merged,
        status: 'done',
        progress: 100,
        completed_at: doneSource.completed_at || doneSource.updated_at || merged.completed_at,
        completed_by: doneSource.completed_by || merged.completed_by,
        deadline_compliance: doneSource.deadline_compliance || merged.deadline_compliance,
      };
    }

    out[existingIdx] = enforceTaskApprovalInvariant(merged, mergedApproved);
  }

  return out;
}

export function computePayloadSummary(payload: any): Record<string, number> {
  const d = payload?.data && typeof payload.data === 'object' ? payload.data : payload || {};
  const uploads = payload?.uploaded_files_base64 || {};
  return {
    users: Array.isArray(d.users)
      ? d.users.filter((u: any) => !u?.is_bot && u?.role !== 'assistant').length
      : 0,
    tasks: Array.isArray(d.tasks) ? d.tasks.length : 0,
    projects: Array.isArray(d.projects) ? d.projects.length : 0,
    boards: Array.isArray(d.boards) ? d.boards.length : 0,
    conversations: Array.isArray(d.conversations) ? d.conversations.length : 0,
    groups: Array.isArray(d.groups) ? d.groups.length : 0,
    messages: Array.isArray(d.messages) ? d.messages.length : 0,
    posts: Array.isArray(d.posts) ? d.posts.length : 0,
    org_units: Array.isArray(d.org_units) ? d.org_units.length : 0,
    polls: Array.isArray(d.polls) ? d.polls.length : 0,
    circle_notes: Array.isArray(d.circle_notes) ? d.circle_notes.length : 0,
    stickers: Array.isArray(d.stickers) ? d.stickers.length : 0,
    upload_files: uploads && typeof uploads === 'object' ? Object.keys(uploads).length : 0,
  };
}

export function hasMeaningfulWorkspaceData(payload: any): boolean {
  if (!payload || typeof payload !== 'object') return false;
  const d = payload.data && typeof payload.data === 'object' ? payload.data : payload;
  const humanUsers = Array.isArray(d.users)
    ? d.users.filter((u: any) => !u?.is_bot && u?.role !== 'assistant')
    : [];
  const hasCustomUser = humanUsers.some((u: any) => u?.user_id && !DEFAULT_SEED_USER_IDS.has(u.user_id));
  const usersCount = humanUsers.length;
  const tasksCount = Array.isArray(d.tasks) ? d.tasks.length : 0;
  const msgsCount = Array.isArray(d.messages) ? d.messages.length : 0;
  const postsCount = Array.isArray(d.posts) ? d.posts.length : 0;
  const notesCount = Array.isArray(d.circle_notes) ? d.circle_notes.length : 0;
  const ordersCount = Array.isArray(d.marketplace_orders) ? d.marketplace_orders.length : 0;
  const listingsCount = Array.isArray(d.marketplace_listings) ? d.marketplace_listings.length : 0;
  const accessReqCount = Array.isArray(d.access_requests) ? d.access_requests.length : 0;
  const templatesCount = Array.isArray(d.workspace?.checkpoint_templates)
    ? d.workspace.checkpoint_templates.length
    : 0;
  return (
    hasCustomUser ||
    usersCount > 2 ||
    tasksCount > 0 ||
    msgsCount > 0 ||
    postsCount > 1 ||
    notesCount > 0 ||
    ordersCount > 0 ||
    listingsCount > 4 ||
    accessReqCount > 0 ||
    templatesCount > 0
  );
}

export function mergeTwoSnapshotsNonDestructive(primarySnap: any, secondarySnap: any): any {
  if (!primarySnap) return secondarySnap;
  if (!secondarySnap) return primarySnap;
  const clone = JSON.parse(JSON.stringify(primarySnap));
  const pRoot = clone.data && typeof clone.data === 'object' ? clone.data : clone;
  const sRoot =
    secondarySnap.data && typeof secondarySnap.data === 'object'
      ? secondarySnap.data
      : secondarySnap;

  const pDelTaskIds = Array.isArray(pRoot.deleted_task_ids) ? pRoot.deleted_task_ids : [];
  const sDelTaskIds = Array.isArray(sRoot.deleted_task_ids) ? sRoot.deleted_task_ids : [];
  pRoot.deleted_task_ids = Array.from(
    new Set([...pDelTaskIds, ...sDelTaskIds].map((id: any) => String(id || '').trim()).filter(Boolean))
  );

  const pDelNoteIds = Array.isArray(pRoot.deleted_note_ids) ? pRoot.deleted_note_ids : [];
  const sDelNoteIds = Array.isArray(sRoot.deleted_note_ids) ? sRoot.deleted_note_ids : [];
  pRoot.deleted_note_ids = Array.from(
    new Set([...pDelNoteIds, ...sDelNoteIds].map((id: any) => String(id || '').trim()).filter(Boolean))
  );

  const pDelMeetingIds = Array.isArray(pRoot.deleted_meeting_ids) ? pRoot.deleted_meeting_ids : [];
  const sDelMeetingIds = Array.isArray(sRoot.deleted_meeting_ids) ? sRoot.deleted_meeting_ids : [];
  pRoot.deleted_meeting_ids = Array.from(
    new Set([...pDelMeetingIds, ...sDelMeetingIds].map((id: any) => String(id || '').trim()).filter(Boolean))
  );

  const pDelGcalIds = Array.isArray(pRoot.deleted_gcal_ids) ? pRoot.deleted_gcal_ids : [];
  const sDelGcalIds = Array.isArray(sRoot.deleted_gcal_ids) ? sRoot.deleted_gcal_ids : [];
  pRoot.deleted_gcal_ids = Array.from(
    new Set([...pDelGcalIds, ...sDelGcalIds].map((id: any) => String(id || '').trim()).filter(Boolean))
  );

  const pDelDealIds = Array.isArray(pRoot.deleted_sales_deal_ids) ? pRoot.deleted_sales_deal_ids : [];
  const sDelDealIds = Array.isArray(sRoot.deleted_sales_deal_ids) ? sRoot.deleted_sales_deal_ids : [];
  pRoot.deleted_sales_deal_ids = Array.from(
    new Set([...pDelDealIds, ...sDelDealIds].map((id: any) => String(id || '').trim()).filter(Boolean))
  );

  const pDelEntityIds = Array.isArray(pRoot.deleted_entity_ids) ? pRoot.deleted_entity_ids : [];
  const sDelEntityIds = Array.isArray(sRoot.deleted_entity_ids) ? sRoot.deleted_entity_ids : [];
  pRoot.deleted_entity_ids = Array.from(
    new Set(
      [
        ...pDelEntityIds,
        ...sDelEntityIds,
        ...pRoot.deleted_task_ids,
        ...pRoot.deleted_sales_deal_ids,
        ...pRoot.deleted_note_ids,
        ...pRoot.deleted_meeting_ids,
      ]
        .map((id: any) => String(id || '').trim())
        .filter(Boolean)
    )
  );

  const deletedEntityIdSet = new Set<string>(pRoot.deleted_entity_ids);
  const deletedGcalIdSet = new Set<string>(pRoot.deleted_gcal_ids);

  const notDeleted = (altKey?: string) => (item: any) => {
    const id = getItemId(item, altKey);
    if (!id) return false;
    return !deletedEntityIdSet.has(id);
  };

  // Compute deleted user tombstones BEFORE merging users so deleted/tester accounts in secondarySnap are never resurrected
  const primaryActiveUserIdSet = new Set<string>();
  const primaryActiveUserEmailSet = new Set<string>();
  for (const u of Array.isArray(pRoot.users) ? pRoot.users : []) {
    if (u && !u.is_bot && u.status === 'active' && !isPurgedTesterUser(u)) {
      if (u.user_id) primaryActiveUserIdSet.add(String(u.user_id).trim());
      if (u.email) primaryActiveUserEmailSet.add(String(u.email).toLowerCase().trim());
    }
  }
  const pDelUserIds = Array.isArray(pRoot.deleted_user_ids) ? pRoot.deleted_user_ids : [];
  const sDelUserIds = Array.isArray(sRoot.deleted_user_ids) ? sRoot.deleted_user_ids : [];
  pRoot.deleted_user_ids = Array.from(
    new Set(
      [...pDelUserIds, ...sDelUserIds, ...Array.from(PURGED_TESTER_USER_IDS)]
        .map((id: any) => String(id || '').trim())
        .filter(
          (id: string) =>
            Boolean(id) && (PURGED_TESTER_USER_IDS.has(id) || !primaryActiveUserIdSet.has(id))
        )
    )
  );
  const pDelUserEmails = Array.isArray(pRoot.deleted_user_emails) ? pRoot.deleted_user_emails : [];
  const sDelUserEmails = Array.isArray(sRoot.deleted_user_emails) ? sRoot.deleted_user_emails : [];
  pRoot.deleted_user_emails = Array.from(
    new Set(
      [...pDelUserEmails, ...sDelUserEmails, ...Array.from(PURGED_TESTER_USER_EMAILS)]
        .map((e: any) => String(e || '').toLowerCase().trim())
        .filter(
          (e: string) =>
            Boolean(e) && (PURGED_TESTER_USER_EMAILS.has(e) || !primaryActiveUserEmailSet.has(e))
        )
    )
  );

  const deletedUserIdSet = new Set<string>(pRoot.deleted_user_ids);
  const deletedUserEmailSet = new Set<string>(pRoot.deleted_user_emails);
  const mergedDelProfiles: Record<string, any> = {};
  const ingestDelProfiles = (src: any) => {
    if (!src || typeof src !== 'object' || Array.isArray(src)) return;
    for (const [k, v] of Object.entries<any>(src)) {
      if (!v || typeof v !== 'object') continue;
      const uid = String(v.user_id || k || '').trim();
      if (!uid || primaryActiveUserIdSet.has(uid)) continue;
      const prev = mergedDelProfiles[uid];
      mergedDelProfiles[uid] = prev
        ? {
            ...prev,
            ...v,
            user_id: uid,
            name: v.name || prev.name,
            avatar: v.avatar || prev.avatar,
            picture: v.picture || prev.picture,
            status: 'deleted',
            is_deleted: true,
          }
        : { ...v, user_id: uid, status: 'deleted', is_deleted: true };
    }
  };
  ingestDelProfiles(sRoot.deleted_user_profiles);
  ingestDelProfiles(pRoot.deleted_user_profiles);
  pRoot.deleted_user_profiles = mergedDelProfiles;
  pRoot.users = deduplicateUsersList(
    pRoot.users || [],
    sRoot.users || [],
    deletedUserIdSet,
    deletedUserEmailSet
  ).filter((u: any) => u && u.status !== 'deleted');

  const isInvalidOrDeletedConv = (c: any): boolean => {
    if (!c || typeof c !== 'object') return true;
    const cid = String(c.id || '').trim();
    if (!cid || deletedEntityIdSet.has(cid)) return true;
    if (cid.startsWith('conv_circle_')) {
      const ownerUid = cid.slice('conv_circle_'.length).trim();
      return !ownerUid || deletedUserIdSet.has(ownerUid);
    }
    if (c.type === 'dm') {
      const rawMems = Array.isArray(c.member_ids)
        ? c.member_ids
        : Array.isArray(c.members)
          ? c.members
          : [];
      const uniqueMems: string[] = Array.from(
        new Set<string>(
          rawMems
            .map((id: any) => String(id || '').trim())
            .filter((id: string) => Boolean(id) && id !== 'user_circle_assistant')
        )
      );
      if (uniqueMems.some((id: string) => deletedUserIdSet.has(id))) return true;
      if (uniqueMems.length < 2 && !c.is_self_dm) return true;
    }
    return false;
  };

  const mergedConvsRaw = mergeItemsById(pRoot.conversations || [], sRoot.conversations || []);
  const prunedConvIds = new Set<string>();
  pRoot.conversations = mergedConvsRaw.filter((c: any) => {
    if (isInvalidOrDeletedConv(c)) {
      if (c?.id) prunedConvIds.add(String(c.id).trim());
      return false;
    }
    return true;
  });
  if (prunedConvIds.size > 0) {
    prunedConvIds.forEach((cid) => deletedEntityIdSet.add(cid));
    pRoot.deleted_entity_ids = Array.from(deletedEntityIdSet);
  }

  pRoot.messages = mergeItemsById(pRoot.messages || [], sRoot.messages || []).filter((m: any) => {
    if (!notDeleted()(m)) return false;
    const mCid = String(m?.conversation_id || '').trim();
    if (mCid && deletedEntityIdSet.has(mCid)) return false;
    const mSender = String(m?.sender_id || m?.user_id || '').trim();
    if (mCid.startsWith('conv_circle_') && deletedUserIdSet.has(mCid.slice('conv_circle_'.length).trim())) {
      return false;
    }
    if (mSender && deletedUserIdSet.has(mSender) && mCid && !String(mCid).startsWith('group_') && mCid !== 'conv_1') {
      // Only strip deleted user's private/DM messages; group history stays intact unless conv deleted
      const matchingConv = (pRoot.conversations || []).find((c: any) => c?.id === mCid);
      if (!matchingConv || matchingConv.type === 'dm') return false;
    }
    return true;
  });

  const msgApprovalsByTaskId = new Map<string, string[]>();
  for (const m of pRoot.messages || []) {
    if (m && m.type === 'approval_card' && m.task_id) {
      const cardApproved = [
        ...(Array.isArray(m.approvals?.approved_by) ? m.approvals.approved_by : []),
        ...(Array.isArray(m.task?.approvals?.approved_by) ? m.task.approvals.approved_by : []),
      ]
        .map((uid: any) => String(uid || '').trim())
        .filter(Boolean);
      if (cardApproved.length > 0) {
        const prev = msgApprovalsByTaskId.get(String(m.task_id)) || [];
        msgApprovalsByTaskId.set(String(m.task_id), Array.from(new Set([...prev, ...cardApproved])));
      }
    }
  }

  pRoot.tasks = mergeTasksArrayNonDestructive(pRoot.tasks || [], sRoot.tasks || [])
    .filter(notDeleted('task_id'))
    .map((t: any) => {
      const tid = getItemId(t, 'task_id');
      const cardApproved = tid ? msgApprovalsByTaskId.get(tid) || [] : [];
      return enforceTaskApprovalInvariant(t, cardApproved);
    });

  pRoot.boards = mergeItemsById(pRoot.boards || [], sRoot.boards || [], 'board_id').filter(
    notDeleted('board_id')
  );
  pRoot.groups = mergeItemsById(pRoot.groups || [], sRoot.groups || []).filter(notDeleted());
  pRoot.posts = mergeItemsById(pRoot.posts || [], sRoot.posts || [], 'post_id').filter(
    notDeleted('post_id')
  );
  pRoot.circle_notes = mergeItemsById(
    pRoot.circle_notes || [],
    sRoot.circle_notes || [],
    'note_id'
  ).filter(notDeleted('note_id'));
  pRoot.meetings = mergeItemsById(pRoot.meetings || [], sRoot.meetings || []).filter((m: any) => {
    const id = getItemId(m);
    if (!id || deletedEntityIdSet.has(id)) return false;
    const gcalId = String(m?.gcal_event_id || '').trim();
    if (gcalId && (deletedGcalIdSet.has(gcalId) || deletedEntityIdSet.has(`gcal_${gcalId}`))) {
      return false;
    }
    return true;
  });
  pRoot.projects = mergeItemsById(pRoot.projects || [], sRoot.projects || []).filter(notDeleted());
  pRoot.org_units = mergeItemsById(pRoot.org_units || [], sRoot.org_units || []).filter(
    notDeleted()
  );
  pRoot.drive_shortcuts = mergeItemsById(
    pRoot.drive_shortcuts || [],
    sRoot.drive_shortcuts || []
  ).filter(notDeleted());
  pRoot.labels = mergeItemsById(pRoot.labels || [], sRoot.labels || []).filter(notDeleted());
  pRoot.notifications = mergeItemsById(pRoot.notifications || [], sRoot.notifications || []);
  pRoot.activity = mergeItemsById(pRoot.activity || [], sRoot.activity || []);
  pRoot.reminders = mergeItemsById(pRoot.reminders || [], sRoot.reminders || []).filter(
    notDeleted()
  );
  pRoot.polls = mergeItemsById(pRoot.polls || [], sRoot.polls || []).filter(notDeleted());
  pRoot.task_automations = mergeItemsById(
    pRoot.task_automations || [],
    sRoot.task_automations || []
  ).filter(notDeleted());
  pRoot.invitations = mergeItemsById(pRoot.invitations || [], sRoot.invitations || []).filter(
    notDeleted()
  );
  pRoot.access_requests = mergeItemsById(
    pRoot.access_requests || [],
    sRoot.access_requests || []
  ).filter(notDeleted());
  pRoot.sticker_packs = mergeItemsById(
    pRoot.sticker_packs || [],
    sRoot.sticker_packs || []
  ).filter(notDeleted());
  pRoot.stickers = mergeItemsById(pRoot.stickers || [], sRoot.stickers || []).filter(notDeleted());
  pRoot.sales_deals = mergeItemsById(pRoot.sales_deals || [], sRoot.sales_deals || []).filter(
    notDeleted()
  );
  pRoot.booking_outlets = mergeItemsById(
    pRoot.booking_outlets || [],
    sRoot.booking_outlets || []
  ).filter(notDeleted());
  pRoot.bookings = mergeItemsById(pRoot.bookings || [], sRoot.bookings || []).filter(notDeleted());
  pRoot.booking_invoices = mergeItemsById(
    pRoot.booking_invoices || [],
    sRoot.booking_invoices || []
  ).filter(notDeleted());
  if (sRoot.sales_settings || pRoot.sales_settings) {
    const pTime = new Date(pRoot.sales_settings?.updated_at || 0).getTime() || 0;
    const sTime = new Date(sRoot.sales_settings?.updated_at || 0).getTime() || 0;
    pRoot.sales_settings =
      sTime > pTime
        ? { ...(pRoot.sales_settings || {}), ...(sRoot.sales_settings || {}) }
        : { ...(sRoot.sales_settings || {}), ...(pRoot.sales_settings || {}) };
  }
  if (sRoot.sales_pipeline_settings || pRoot.sales_pipeline_settings) {
    const pPipeMap =
      pRoot.sales_pipeline_settings && typeof pRoot.sales_pipeline_settings === "object"
        ? pRoot.sales_pipeline_settings
        : {};
    const sPipeMap =
      sRoot.sales_pipeline_settings && typeof sRoot.sales_pipeline_settings === "object"
        ? sRoot.sales_pipeline_settings
        : {};
    const mergedPipeSettings: Record<string, any> = { ...pPipeMap };
    for (const pid of new Set([...Object.keys(pPipeMap), ...Object.keys(sPipeMap)])) {
      const pEntry = pPipeMap[pid];
      const sEntry = sPipeMap[pid];
      if (!pEntry) {
        mergedPipeSettings[pid] = sEntry;
      } else if (!sEntry) {
        mergedPipeSettings[pid] = pEntry;
      } else {
        const pt = new Date(pEntry?.updated_at || 0).getTime() || 0;
        const st = new Date(sEntry?.updated_at || 0).getTime() || 0;
        mergedPipeSettings[pid] = st > pt ? { ...pEntry, ...sEntry } : { ...sEntry, ...pEntry };
      }
    }
    pRoot.sales_pipeline_settings = mergedPipeSettings;
  }
  pRoot.hr_candidates = mergeItemsById(
    pRoot.hr_candidates || [],
    sRoot.hr_candidates || []
  ).filter(notDeleted());
  pRoot.hr_offerings = mergeItemsById(
    pRoot.hr_offerings || [],
    sRoot.hr_offerings || []
  ).filter(notDeleted());
  pRoot.hr_leave_records = mergeItemsById(
    pRoot.hr_leave_records || [],
    sRoot.hr_leave_records || []
  ).filter(notDeleted());

  const pDelTplIds = [
    ...(Array.isArray(pRoot.deleted_checkpoint_template_ids) ? pRoot.deleted_checkpoint_template_ids : []),
    ...(Array.isArray(pRoot.workspace?.deleted_checkpoint_template_ids)
      ? pRoot.workspace.deleted_checkpoint_template_ids
      : []),
  ];
  const sDelTplIds = [
    ...(Array.isArray(sRoot.deleted_checkpoint_template_ids) ? sRoot.deleted_checkpoint_template_ids : []),
    ...(Array.isArray(sRoot.workspace?.deleted_checkpoint_template_ids)
      ? sRoot.workspace.deleted_checkpoint_template_ids
      : []),
  ];
  const mergedDelTplIds = Array.from(
    new Set([...pDelTplIds, ...sDelTplIds].map((id: any) => String(id || '').trim()).filter(Boolean))
  );
  pRoot.deleted_checkpoint_template_ids = mergedDelTplIds;
  const deletedTplIdSet = new Set<string>(mergedDelTplIds);

  if (
    sRoot.workspace?.checkpoint_templates ||
    pRoot.workspace?.checkpoint_templates ||
    mergedDelTplIds.length > 0
  ) {
    pRoot.workspace = pRoot.workspace && typeof pRoot.workspace === 'object' ? pRoot.workspace : {};
    pRoot.workspace.deleted_checkpoint_template_ids = mergedDelTplIds;
    pRoot.workspace.checkpoint_templates = mergeItemsById(
      pRoot.workspace.checkpoint_templates || [],
      sRoot.workspace?.checkpoint_templates || []
    ).filter((tpl: any) => !deletedTplIdSet.has(getItemId(tpl)));
    if (sRoot.workspace?.checkpoint_templates_initialized || pRoot.workspace?.checkpoint_templates_initialized) {
      pRoot.workspace.checkpoint_templates_initialized = true;
    }
  }

  const pDelIgIds = [
    ...(Array.isArray(pRoot.workspace?.deleted_instagram_account_ids)
      ? pRoot.workspace.deleted_instagram_account_ids
      : []),
  ];
  const sDelIgIds = [
    ...(Array.isArray(sRoot.workspace?.deleted_instagram_account_ids)
      ? sRoot.workspace.deleted_instagram_account_ids
      : []),
  ];
  const mergedDelIgIds = Array.from(
    new Set([...pDelIgIds, ...sDelIgIds].map((id: any) => String(id || '').trim()).filter(Boolean))
  );
  const deletedIgIdSet = new Set<string>([...mergedDelIgIds, ...pRoot.deleted_entity_ids]);
  if (
    sRoot.workspace?.instagram_accounts ||
    pRoot.workspace?.instagram_accounts ||
    mergedDelIgIds.length > 0
  ) {
    pRoot.workspace = pRoot.workspace && typeof pRoot.workspace === 'object' ? pRoot.workspace : {};
    pRoot.workspace.deleted_instagram_account_ids = mergedDelIgIds;
    pRoot.workspace.instagram_accounts = mergeItemsById(
      pRoot.workspace.instagram_accounts || [],
      sRoot.workspace?.instagram_accounts || []
    ).filter((ig: any) => !deletedIgIdSet.has(getItemId(ig)));
  }
  if (Array.isArray(sRoot.workspace?.divisions) && sRoot.workspace.divisions.length > 0) {
    pRoot.workspace = pRoot.workspace && typeof pRoot.workspace === 'object' ? pRoot.workspace : {};
    const existingDivs = Array.isArray(pRoot.workspace.divisions) ? pRoot.workspace.divisions : [];
    pRoot.workspace.divisions = Array.from(new Set([...existingDivs, ...sRoot.workspace.divisions]));
  }

  if (secondarySnap.uploaded_files_base64 && typeof secondarySnap.uploaded_files_base64 === 'object') {
    clone.uploaded_files_base64 = {
      ...secondarySnap.uploaded_files_base64,
      ...(clone.uploaded_files_base64 || {}),
    };
  }

  const pRev = Number(clone.revision ?? pRoot.revision ?? 0);
  const sRev = Number(secondarySnap.revision ?? sRoot.revision ?? 0);
  clone.revision = Math.max(pRev, sRev);
  clone.summary = computePayloadSummary(clone);
  return clone;
}
