import { deduplicateUsersList, isPurgedTesterUser } from './snapshotMerge';
import { getActiveRoomSlug, roomStorageKey } from './roomContext';

export const VAULT_STORAGE_KEY = 'circle_account_vault_v1';

function getActiveVaultStorageKey(): string {
  return roomStorageKey(VAULT_STORAGE_KEY);
}

export interface VaultAccountRecord {
  user_id: string;
  email: string;
  name: string;
  role?: string;
  job_title?: string;
  department?: string;
  org_unit_id?: string | null;
  status?: string;
  avatar?: string;
  picture?: string;
  phone?: string;
  employee_id?: string;
  employment_status?: string;
  contract_start?: string | null;
  contract_end?: string | null;
  annual_leave_quota?: number;
  annual_leave_adjustment?: number;
  hr_notes?: string;
  join_date?: string;
  bio?: string;
  skills?: string[];
  work_mode?: string;
  custom_location?: string;
  city?: string;
  office?: string;
  location_status?: string;
  share_location?: boolean;
  timezone?: string;
  team?: string;
  division?: string;
  manager_id?: string | null;
  cover_bg?: string;
  cover_image?: string;
  cover_position?: string;
  is_verified?: boolean;
  verified_at?: string | null;
  profile_completion?: number;
  onboarded?: boolean;
  onboarding_completed?: boolean;
  auth_provider?: string;
  firebase_uid?: string;
  custom?: Record<string, any>;
  custom_fields?: Record<string, any>;
  nickname?: string;
  company?: string;
  password_hash?: string;
  password_updated_at?: string;
  token_version?: number;
  updated_at?: string;
}

export const VAULT_PROFILE_KEYS = [
  'phone',
  'employee_id',
  'employment_status',
  'contract_start',
  'contract_end',
  'annual_leave_quota',
  'annual_leave_adjustment',
  'hr_notes',
  'join_date',
  'bio',
  'skills',
  'work_mode',
  'custom_location',
  'city',
  'office',
  'location_status',
  'share_location',
  'timezone',
  'team',
  'division',
  'manager_id',
  'cover_bg',
  'cover_image',
  'cover_position',
  'is_verified',
  'verified_at',
  'profile_completion',
  'onboarded',
  'onboarding_completed',
  'auth_provider',
  'firebase_uid',
  'custom',
  'custom_fields',
  'nickname',
  'company',
] as const;

let initialHydrateCompleted = false;
let vaultMemoryCache: VaultAccountRecord[] | null = null;
let vaultMemoryRoom: string | null = null;
let vaultWriteTimer: ReturnType<typeof setTimeout> | null = null;
let vaultWriteRoomKey: string | null = null;

export function hasCompletedInitialHydrate(): boolean {
  return initialHydrateCompleted;
}

export function setInitialHydrateCompleted(val: boolean): void {
  initialHydrateCompleted = Boolean(val);
}

function syncVaultRoom(): void {
  const rid = getActiveRoomSlug();
  if (vaultMemoryRoom !== rid) {
    vaultMemoryRoom = rid;
    vaultMemoryCache = null;
    if (vaultWriteTimer) {
      clearTimeout(vaultWriteTimer);
      vaultWriteTimer = null;
    }
    vaultWriteRoomKey = null;
  }
}

export function readVaultRaw(): VaultAccountRecord[] {
  syncVaultRoom();
  if (vaultMemoryCache !== null) return vaultMemoryCache;
  try {
    const key = getActiveVaultStorageKey();
    const raw = localStorage.getItem(key);
    if (!raw) {
      vaultMemoryCache = [];
      return vaultMemoryCache;
    }
    const parsed = JSON.parse(raw);
    const cleaned = Array.isArray(parsed)
      ? deduplicateUsersList(
          parsed.filter((u) => u && u.email && u.user_id && !isPurgedTesterUser(u))
        )
      : [];
    vaultMemoryCache = cleaned;
    if (Array.isArray(parsed) && cleaned.length !== parsed.length) {
      try {
        localStorage.setItem(key, JSON.stringify(cleaned));
      } catch {}
    }
    return vaultMemoryCache;
  } catch {
    vaultMemoryCache = [];
    return vaultMemoryCache;
  }
}

export function setVaultMemoryCache(list: VaultAccountRecord[] | null): void {
  vaultMemoryRoom = getActiveRoomSlug();
  vaultMemoryCache = list;
  if (vaultWriteTimer) {
    clearTimeout(vaultWriteTimer);
    vaultWriteTimer = null;
  }
  vaultWriteRoomKey = null;
}

export function scheduleVaultFlush(): void {
  if (vaultWriteTimer) return;
  const targetKey = getActiveVaultStorageKey();
  const snapshotRoom = getActiveRoomSlug();
  vaultWriteRoomKey = targetKey;
  vaultWriteTimer = setTimeout(() => {
    vaultWriteTimer = null;
    try {
      if (vaultMemoryCache && vaultMemoryRoom === snapshotRoom && vaultWriteRoomKey) {
        localStorage.setItem(vaultWriteRoomKey, JSON.stringify(vaultMemoryCache));
      }
    } catch {}
  }, 40);
}

export function getKnownAccountsFromVault(): VaultAccountRecord[] {
  return [...readVaultRaw()];
}

export function mergeAccountIntoVaultList(list: VaultAccountRecord[], account: any): boolean {
  if (!account || typeof account !== 'object' || !account.email || !account.user_id) return false;
  if (
    account.is_bot ||
    account.role === 'assistant' ||
    account.user_id === 'user_circle_assistant' ||
    isPurgedTesterUser(account)
  ) {
    return false;
  }
  const cleanEmail = String(account.email).toLowerCase().trim();
  const idx = list.findIndex(
    (u) =>
      u.user_id === account.user_id ||
      String(u.email || '').toLowerCase().trim() === cleanEmail
  );
  const prev: Partial<VaultAccountRecord> = idx >= 0 ? list[idx] : {};
  const merged: VaultAccountRecord = {
    ...prev,
    user_id: account.user_id || prev.user_id!,
    email: cleanEmail,
    name: account.name || prev.name || cleanEmail.split('@')[0],
    role: account.role || prev.role || 'employee',
    job_title:
      account.job_title !== undefined
        ? account.job_title
        : prev.job_title || 'Staff Member',
    department:
      account.department !== undefined
        ? account.department
        : prev.department || '',
    org_unit_id:
      account.org_unit_id !== undefined ? account.org_unit_id : prev.org_unit_id ?? null,
    status:
      account.status === 'active' || (prev.status === 'active' && account.status === 'pending')
        ? 'active'
        : account.status || prev.status || 'active',
    avatar: account.avatar || account.picture || prev.avatar || '',
    picture: account.picture || account.avatar || prev.picture || '',
    password_hash: account.password_hash || prev.password_hash || undefined,
    password_updated_at: account.password_updated_at || prev.password_updated_at || undefined,
    token_version: Number(account.token_version || prev.token_version || 1),
    updated_at: account.updated_at || new Date().toISOString(),
  };
  for (const k of VAULT_PROFILE_KEYS) {
    if (account[k] !== undefined) {
      (merged as any)[k] = account[k];
    }
  }
  if (idx >= 0) {
    list[idx] = merged;
  } else {
    list.push(merged);
  }
  return true;
}

export function upsertAccountInVault(account: any): void {
  try {
    const list = readVaultRaw();
    if (mergeAccountIntoVaultList(list, account)) {
      scheduleVaultFlush();
    }
  } catch {}
}

export function upsertAccountsListInVault(accounts: any[]): void {
  if (!Array.isArray(accounts) || accounts.length === 0) return;
  try {
    const list = readVaultRaw();
    let changed = false;
    for (const acc of accounts) {
      if (mergeAccountIntoVaultList(list, acc)) changed = true;
    }
    if (changed) scheduleVaultFlush();
  } catch {}
}

export function removeAccountFromVault(
  userIdOrEmail: string | { user_id?: string; email?: string }
): void {
  try {
    const targetUid =
      typeof userIdOrEmail === 'string'
        ? userIdOrEmail.trim()
        : String(userIdOrEmail?.user_id || '').trim();
    const targetEmail =
      typeof userIdOrEmail === 'string'
        ? userIdOrEmail.toLowerCase().trim()
        : String(userIdOrEmail?.email || '').toLowerCase().trim();
    if (!targetUid && !targetEmail) return;
    const list = readVaultRaw();
    const before = list.length;
    const filtered = list.filter((a) => {
      const uid = String(a?.user_id || '').trim();
      const em = String(a?.email || '').toLowerCase().trim();
      if (targetUid && uid === targetUid) return false;
      if (targetEmail && em === targetEmail) return false;
      return true;
    });
    if (filtered.length !== before) {
      setVaultMemoryCache(filtered);
      try {
        localStorage.setItem(getActiveVaultStorageKey(), JSON.stringify(filtered));
      } catch {}
    }
    try {
      const usersCacheKey = roomStorageKey('circle_users_cache');
      const rawUsers = localStorage.getItem(usersCacheKey);
      if (rawUsers) {
        const parsed = JSON.parse(rawUsers);
        if (Array.isArray(parsed)) {
          const nextUsers = parsed.filter((u: any) => {
            const uid = String(u?.user_id || '').trim();
            const em = String(u?.email || '').toLowerCase().trim();
            if (targetUid && uid === targetUid) return false;
            if (targetEmail && em === targetEmail) return false;
            return true;
          });
          if (nextUsers.length !== parsed.length) {
            localStorage.setItem(usersCacheKey, JSON.stringify(nextUsers));
          }
        }
      }
    } catch {}
  } catch {}
}
