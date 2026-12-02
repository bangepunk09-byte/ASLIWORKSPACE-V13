import { sanitizeMeetUrl } from './meetUrl.js';

export function normalizeMeetingTitle(title: any): string {
  return String(title || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function makeMeetingKey(m: any): string {
  if (!m) return '';
  return `${normalizeMeetingTitle(m.title)}__${String(m.date || '').slice(0, 10)}__${String(m.start_time || '').slice(0, 5)}`;
}

export function normalizeMeetLinkKey(rawUrl: any): string {
  const safe = sanitizeMeetUrl(rawUrl);
  if (!safe) return '';
  try {
    const parsed = new URL(safe);
    return `${parsed.origin.toLowerCase()}${parsed.pathname.replace(/\/+$/, '').toLowerCase()}`;
  } catch {
    return safe.toLowerCase();
  }
}

export function extractCanonicalGcalId(m: any): string {
  if (!m || typeof m !== 'object') return '';
  const rawGcal = String(m.gcal_event_id || '').trim();
  const rawId = String(m.id || '').trim();
  let candidate = '';

  if (rawGcal && !rawGcal.startsWith('gcal_sync_')) {
    candidate = rawGcal;
  } else if (rawId.startsWith('gcal_') && !rawId.startsWith('gcal_sync_')) {
    candidate = rawId.slice(5);
  }

  if (!candidate) return '';
  if (candidate.startsWith('gcal_sync_')) return '';
  if (candidate.startsWith('gcal_')) candidate = candidate.slice(5);

  const ownerUid = String(m.owner_user_id || '').trim();
  if (ownerUid && candidate.startsWith(`${ownerUid}_`)) {
    candidate = candidate.slice(ownerUid.length + 1);
  } else if (!rawGcal && rawId.startsWith('gcal_') && candidate.startsWith('user_')) {
    // Fallback strip for legacy `gcal_user_<id>_<eventId>` when owner_user_id was missing
    const match = candidate.match(/^user_(?:g_|superadmin_|admin\d*_)?[a-zA-Z0-9]+_(.+)$/);
    if (match?.[1]) {
      candidate = match[1];
    }
  }

  // Legacy `.ics` UID sanitization converted `@google.com` into `_google_com`
  if (candidate.endsWith('_google_com') && !m.recurrence_id) {
    candidate = candidate.slice(0, -11);
  }

  return candidate.trim();
}

export function extractCanonicalIcalUid(m: any): string {
  if (!m || typeof m !== 'object') return '';
  const direct = String(m.ical_uid || '').trim().toLowerCase();
  if (direct) return direct;
  const rawGcal = String(m.gcal_event_id || '').trim();
  if (rawGcal.endsWith('_google_com')) {
    return `${rawGcal.slice(0, -11).toLowerCase()}@google.com`;
  }
  const canonical = extractCanonicalGcalId(m);
  if (canonical && /^[a-z0-9]+$/i.test(canonical) && m.is_gcal) {
    return `${canonical.toLowerCase()}@google.com`;
  }
  return '';
}

function hasExplicitOccurrenceSuffix(gcalId: string): boolean {
  return /_\d{8}(?:T\d{6}Z?)?$/i.test(String(gcalId || '').trim());
}

export function areMeetingsDuplicate(a: any, b: any): boolean {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;

  if (a.id && b.id && String(a.id) === String(b.id)) return true;

  const ka = makeMeetingKey(a);
  const kb = makeMeetingKey(b);
  if (ka && kb && !ka.startsWith('__') && ka === kb) return true;

  const ga = extractCanonicalGcalId(a);
  const gb = extractCanonicalGcalId(b);
  if (ga && gb && ga === gb) return true;

  // Two distinct recurring occurrence IDs (e.g. Tuesday instance moved onto Wednesday alongside Wednesday instance)
  const bothDistinctOccurrences =
    Boolean(ga && gb && ga !== gb) &&
    hasExplicitOccurrenceSuffix(ga) &&
    hasExplicitOccurrenceSuffix(gb);
  if (bothDistinctOccurrences) return false;

  const ia = extractCanonicalIcalUid(a);
  const ib = extractCanonicalIcalUid(b);
  const da = String(a.date || '').slice(0, 10);
  const db = String(b.date || '').slice(0, 10);
  const sameDate = Boolean(da && db && da === db);

  if (ia && ib && ia === ib) {
    const isRecurringA = Boolean(a.recurring_event_id || a.recurrence_id || hasExplicitOccurrenceSuffix(ga));
    const isRecurringB = Boolean(b.recurring_event_id || b.recurrence_id || hasExplicitOccurrenceSuffix(gb));
    if (sameDate || (!isRecurringA && !isRecurringB)) return true;
  }

  const ta = normalizeMeetingTitle(a.title);
  const tb = normalizeMeetingTitle(b.title);
  const ma = normalizeMeetLinkKey(a.meet_link);
  const mb = normalizeMeetLinkKey(b.meet_link);
  if (sameDate && ta && ta === tb && ma && mb && ma === mb) return true;

  return false;
}

function parseTimestampMs(val: any): number {
  if (!val) return 0;
  const ms = new Date(val).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

function getMeetingFreshnessMs(m: any): number {
  return Math.max(
    parseTimestampMs(m?.synced_at),
    parseTimestampMs(m?.gcal_updated_at),
    parseTimestampMs(m?.updated_at),
    parseTimestampMs(m?.created_at),
    0
  );
}

function getMeetingAuthorityScore(m: any, currentUid?: string | null): number {
  let score = 0;
  if (currentUid && m?.owner_user_id === currentUid) score += 8;
  if (m?.sync_source === 'gcal_oauth') score += 4;
  else if (m?.gcal_synced) score += 2;
  if (m?.id && !String(m.id).startsWith('gcal_')) score += 1;
  if (sanitizeMeetUrl(m?.meet_link)) score += 1;
  return score;
}

export function mergeDuplicateMeetings(a: any, b: any, currentUid?: string | null): any {
  const freshA = getMeetingFreshnessMs(a);
  const freshB = getMeetingFreshnessMs(b);
  const scoreA = getMeetingAuthorityScore(a, currentUid);
  const scoreB = getMeetingAuthorityScore(b, currentUid);

  // If current user's own OAuth sync is newer (or within 2s and higher authority), it cleanly overrides stale teammate copies
  let bWins = false;
  if (currentUid && (a?.owner_user_id === currentUid) !== (b?.owner_user_id === currentUid)) {
    const ownerItem = b?.owner_user_id === currentUid ? b : a;
    const otherItem = ownerItem === b ? a : b;
    const ownerMs = getMeetingFreshnessMs(ownerItem);
    const otherMs = getMeetingFreshnessMs(otherItem);
    // Current user's own record wins unless the other record is strictly newer by > 5 seconds (e.g. a brand-new PATCH/POST update)
    const winnerIsOwner = ownerMs >= otherMs - 5000;
    bWins = (winnerIsOwner && ownerItem === b) || (!winnerIsOwner && otherItem === b);
  } else if (freshB !== freshA) {
    bWins = freshB > freshA;
  } else {
    bWins = scoreB >= scoreA;
  }

  const winner = bWins ? b : a;
  const loser = bWins ? a : b;

  const winnerMeet = sanitizeMeetUrl(winner?.meet_link);
  const loserMeet = sanitizeMeetUrl(loser?.meet_link);
  const winnerAttIds = Array.isArray(winner?.attendee_ids) ? winner.attendee_ids : [];
  const loserAttIds = Array.isArray(loser?.attendee_ids) ? loser.attendee_ids : [];
  const winnerAttEmails = Array.isArray(winner?.attendee_emails) ? winner.attendee_emails : [];
  const loserAttEmails = Array.isArray(loser?.attendee_emails) ? loser.attendee_emails : [];
  const winnerAttObjs = Array.isArray(winner?.attendees) ? winner.attendees : [];
  const loserAttObjs = Array.isArray(loser?.attendees) ? loser.attendees : [];

  // Preserve workspace-native ID (mtg_*) when merging a workspace meeting with a synced GCal copy
  const preservedId =
    a?.id && !String(a.id).startsWith('gcal_')
      ? a.id
      : b?.id && !String(b.id).startsWith('gcal_')
        ? b.id
        : winner?.id || loser?.id;

  return {
    ...loser,
    ...winner,
    id: preservedId,
    gcal_event_id: extractCanonicalGcalId(winner) || extractCanonicalGcalId(loser) || winner?.gcal_event_id || loser?.gcal_event_id || null,
    ical_uid: extractCanonicalIcalUid(winner) || extractCanonicalIcalUid(loser) || undefined,
    recurring_event_id: winner?.recurring_event_id || loser?.recurring_event_id || undefined,
    recurrence_id: winner?.recurrence_id || loser?.recurrence_id || undefined,
    gcal_synced: Boolean(winner?.gcal_synced || loser?.gcal_synced),
    meet_link: winnerMeet || loserMeet || '',
    html_link: winner?.html_link || loser?.html_link || '',
    sales_deal_id: winner?.sales_deal_id || loser?.sales_deal_id || undefined,
    attendee_ids: winnerAttIds.length > 0 ? winnerAttIds : loserAttIds,
    attendee_emails: winnerAttEmails.length > 0 ? winnerAttEmails : loserAttEmails,
    attendees: winnerAttObjs.length > 0 ? winnerAttObjs : loserAttObjs,
  };
}

export function dedupeMeetingsList(
  list: any[] = [],
  options: { currentUid?: string | null; isDeletedFn?: (m: any) => boolean } = {}
): any[] {
  if (!Array.isArray(list)) return [];
  const { currentUid = null, isDeletedFn } = options;
  const out: any[] = [];

  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    if (isDeletedFn && isDeletedFn(raw)) continue;

    const cleanItem = {
      ...raw,
      meet_link: sanitizeMeetUrl(raw.meet_link) || '',
    };

    const existingIdx = out.findIndex((item) => areMeetingsDuplicate(item, cleanItem));
    if (existingIdx !== -1) {
      out[existingIdx] = mergeDuplicateMeetings(out[existingIdx], cleanItem, currentUid);
    } else {
      out.push(cleanItem);
    }
  }

  out.sort((a, b) => {
    const ta = new Date(`${String(a?.date || '').slice(0, 10)}T${String(a?.start_time || '00:00').slice(0, 5)}`).getTime();
    const tb = new Date(`${String(b?.date || '').slice(0, 10)}T${String(b?.start_time || '00:00').slice(0, 5)}`).getTime();
    return (Number.isFinite(ta) ? ta : 0) - (Number.isFinite(tb) ? tb : 0);
  });

  return out;
}
