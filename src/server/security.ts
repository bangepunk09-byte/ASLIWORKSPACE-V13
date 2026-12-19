import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

let cachedMasterKey: Buffer | null = null;

/**
 * Loads or initializes a persistent 32-byte master key for AES-256-GCM and HMAC-SHA256.
 * Uses APP_ENCRYPTION_SECRET when configured, or persists a CSPRNG key in `.circle_key` (0600).
 */
export function getMasterKey(baseDir: string): Buffer {
  if (cachedMasterKey) return cachedMasterKey;

  const envSecret = process.env.APP_ENCRYPTION_SECRET || process.env.SESSION_SECRET;
  if (envSecret && envSecret.trim().length >= 16) {
    cachedMasterKey = crypto.scryptSync(envSecret.trim(), 'circle-workspace-master-v1', 32);
    return cachedMasterKey;
  }

  const keyFile = path.join(baseDir, '.circle_key');
  try {
    if (fs.existsSync(keyFile)) {
      const hex = fs.readFileSync(keyFile, 'utf-8').trim();
      if (/^[0-9a-fA-F]{64}$/.test(hex)) {
        cachedMasterKey = Buffer.from(hex, 'hex');
        return cachedMasterKey;
      }
    }
  } catch (err) {
    console.warn('Warning reading .circle_key:', err);
  }

  // Generate a cryptographically strong random 32-byte key if neither env secret nor .circle_key exists.
  // Production deployments should always set APP_ENCRYPTION_SECRET via environment variables.
  if (process.env.NODE_ENV === 'production') {
    console.warn(
      '[security] APP_ENCRYPTION_SECRET is not set. Generating a random local .circle_key — configure APP_ENCRYPTION_SECRET in your environment for persistent cross-deploy sessions.'
    );
  }
  const persistentKey = crypto.randomBytes(32);

  try {
    fs.writeFileSync(keyFile, persistentKey.toString('hex'), { mode: 0o600 });
  } catch (err) {
    console.warn('Warning writing .circle_key:', err);
  }
  cachedMasterKey = persistentKey;
  return cachedMasterKey;
}

const derivedSubKeyCache = new WeakMap<Buffer, Map<string, Buffer>>();

function deriveSubKey(masterKey: Buffer, info: string): Buffer {
  let map = derivedSubKeyCache.get(masterKey);
  if (!map) {
    map = new Map<string, Buffer>();
    derivedSubKeyCache.set(masterKey, map);
  }
  let sub = map.get(info);
  if (!sub) {
    sub = crypto.createHmac('sha256', masterKey).update(info).digest();
    map.set(info, sub);
  }
  return sub;
}

/**
 * Salted scrypt password hashing (`scrypt$<saltHex>$<hashHex>`).
 */
export function hashPassword(plainPassword: string): string {
  const password = String(plainPassword || '');
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export function isPasswordHashed(value: unknown): boolean {
  return typeof value === 'string' && value.startsWith('scrypt$') && value.split('$').length === 3;
}

/**
 * Constant-time password verification supporting scrypt hashes and legacy plaintext during migration.
 */
export function verifyPassword(
  plainPassword: string,
  user: { password_hash?: string; password?: string } | null | undefined
): { valid: boolean; needsMigration: boolean } {
  if (!user || typeof plainPassword !== 'string' || plainPassword.length === 0) {
    return { valid: false, needsMigration: false };
  }

  const storedHash = user.password_hash;
  if (typeof storedHash === 'string' && storedHash.startsWith('scrypt$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return { valid: false, needsMigration: false };
    const [, salt, hexDigest] = parts;
    try {
      const expected = Buffer.from(hexDigest, 'hex');
      const actual = crypto.scryptSync(plainPassword, salt, expected.length, {
        N: SCRYPT_N,
        r: SCRYPT_R,
        p: SCRYPT_P,
      });
      if (expected.length !== actual.length) {
        return { valid: false, needsMigration: false };
      }
      return { valid: crypto.timingSafeEqual(expected, actual), needsMigration: false };
    } catch {
      return { valid: false, needsMigration: false };
    }
  }

  // Legacy plaintext migration fallback
  if (typeof user.password === 'string' && user.password.length > 0) {
    const a = Buffer.from(plainPassword, 'utf-8');
    const b = Buffer.from(user.password, 'utf-8');
    if (a.length !== b.length) return { valid: false, needsMigration: false };
    const valid = crypto.timingSafeEqual(a, b);
    return { valid, needsMigration: valid };
  }

  return { valid: false, needsMigration: false };
}

/**
 * Authenticated AES-256-GCM encryption (`aes256gcm$<ivHex>$<tagHex>$<cipherHex>`).
 */
export function encryptSecret(plaintext: string, masterKey: Buffer): string {
  const encKey = deriveSubKey(masterKey, 'circle-aes256gcm-v1');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encKey, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `aes256gcm$${iv.toString('hex')}$${tag.toString('hex')}$${encrypted.toString('hex')}`;
}

export function decryptSecret(payload: string, masterKey: Buffer): string | null {
  if (!payload || typeof payload !== 'string') return null;
  const parts = payload.split('$');
  if (parts.length !== 4 || parts[0] !== 'aes256gcm') return null;
  try {
    const encKey = deriveSubKey(masterKey, 'circle-aes256gcm-v1');
    const iv = Buffer.from(parts[1], 'hex');
    const tag = Buffer.from(parts[2], 'hex');
    const data = Buffer.from(parts[3], 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', encKey, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export const CHAT_ENC_PREFIX = 'chat_enc_v1$';

export function isEncryptedChatText(value: unknown): boolean {
  return typeof value === 'string' && value.startsWith(CHAT_ENC_PREFIX) && value.split('$').length === 4;
}

/**
 * Authenticated AES-256-GCM encryption for chat messages, cryptographically bound
 * to the exact `conversationId` via Additional Authenticated Data (AAD) so ciphertext
 * cannot be forged or transplanted across conversations.
 */
export function encryptChatText(plaintext: string, masterKey: Buffer, conversationId: string): string {
  if (typeof plaintext !== 'string' || plaintext.length === 0) return plaintext || '';
  if (isEncryptedChatText(plaintext)) return plaintext;
  const chatKey = deriveSubKey(masterKey, 'circle-chat-aes256gcm-v1');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', chatKey, iv);
  cipher.setAAD(Buffer.from(`conv:${String(conversationId || 'global')}`, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${CHAT_ENC_PREFIX}${iv.toString('base64url')}$${tag.toString('base64url')}$${encrypted.toString('base64url')}`;
}

/**
 * Strictly decrypts a chat ciphertext bound to `conversationId`.
 * Returns `null` if tampered or if `conversationId` does not match AAD.
 */
export function decryptChatTextStrict(payload: string, masterKey: Buffer, conversationId: string): string | null {
  if (typeof payload !== 'string') return null;
  if (!payload.startsWith(CHAT_ENC_PREFIX)) return payload;
  const parts = payload.split('$');
  if (parts.length !== 4) return null;
  try {
    const chatKey = deriveSubKey(masterKey, 'circle-chat-aes256gcm-v1');
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const data = Buffer.from(parts[3], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', chatKey, iv);
    decipher.setAAD(Buffer.from(`conv:${String(conversationId || 'global')}`, 'utf8'));
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function decryptChatText(payload: string, masterKey: Buffer, conversationId: string): string {
  if (typeof payload !== 'string' || payload.length === 0) return '';
  if (!payload.startsWith(CHAT_ENC_PREFIX)) return payload;
  const res = decryptChatTextStrict(payload, masterKey, conversationId);
  return res !== null ? res : '[Pesan terenkripsi tidak dapat diverifikasi]';
}

export const SALES_ENC_PREFIX = 'sales_enc_v1$';

export function isEncryptedSalesRecord(record: unknown): boolean {
  return Boolean(
    record &&
      typeof record === 'object' &&
      typeof (record as Record<string, any>)._sales_enc_v1 === 'string' &&
      String((record as Record<string, any>)._sales_enc_v1).startsWith(SALES_ENC_PREFIX) &&
      String((record as Record<string, any>)._sales_enc_v1).split('$').length === 4
  );
}

/**
 * Encrypts an entire Sales Pipeline record (deal, daily task, or weekly recap)
 * into a single authenticated AES-256-GCM envelope bound to `scope:id` via AAD.
 * Preserves only non-sensitive structural metadata (id, pipeline_id, timestamps)
 * so ID-based merging and counts work without exposing client PII or deal values.
 */
export function encryptSalesRecord(
  record: Record<string, any>,
  masterKey: Buffer,
  scope: 'deal' | 'daily_task' | 'weekly_recap' = 'deal'
): Record<string, any> {
  if (!record || typeof record !== 'object') return record;
  if (isEncryptedSalesRecord(record)) return record;

  const recordId = String(record.id || 'unknown');
  const salesKey = deriveSubKey(masterKey, 'circle-sales-aes256gcm-v1');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', salesKey, iv);
  cipher.setAAD(Buffer.from(`sales:${scope}:${recordId}`, 'utf8'));
  const plaintext = JSON.stringify(record);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  const envelope: Record<string, any> = {
    id: record.id,
    _sales_enc_v1: `${SALES_ENC_PREFIX}${iv.toString('base64url')}$${tag.toString('base64url')}$${encrypted.toString('base64url')}`,
  };
  if (record.pipeline_id !== undefined) envelope.pipeline_id = record.pipeline_id;
  if (record.created_at !== undefined) envelope.created_at = record.created_at;
  if (record.updated_at !== undefined) envelope.updated_at = record.updated_at;
  return envelope;
}

/**
 * Transparently decrypts an encrypted Sales Pipeline record envelope.
 * Legacy plaintext records pass through untouched for zero-downtime migration.
 */
export function decryptSalesRecord(
  record: Record<string, any>,
  masterKey: Buffer,
  scope: 'deal' | 'daily_task' | 'weekly_recap' = 'deal'
): Record<string, any> {
  if (!isEncryptedSalesRecord(record)) return record;
  const payload = String(record._sales_enc_v1 || '');
  const parts = payload.split('$');
  if (parts.length !== 4) return record;

  const recordId = String(record.id || 'unknown');
  try {
    const salesKey = deriveSubKey(masterKey, 'circle-sales-aes256gcm-v1');
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const data = Buffer.from(parts[3], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', salesKey, iv);
    decipher.setAAD(Buffer.from(`sales:${scope}:${recordId}`, 'utf8'));
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted);
    if (parsed && typeof parsed === 'object') {
      return parsed;
    }
    return record;
  } catch {
    return record;
  }
}

/**
 * Returns a persistence-safe clone of a workspace DB object where all chat messages,
 * reply previews, conversation previews, personal Google Calendar secret iCal URLs,
 * and Sales Pipeline records are encrypted with AES-256-GCM at rest.
 */
export function encryptDbSensitiveSnapshot(rawDb: Record<string, any>, masterKey: Buffer): Record<string, any> {
  if (!rawDb || typeof rawDb !== 'object') return rawDb;
  let clone: Record<string, any>;
  try {
    clone = typeof structuredClone === 'function'
      ? structuredClone(rawDb)
      : JSON.parse(JSON.stringify(rawDb));
  } catch {
    clone = JSON.parse(JSON.stringify(rawDb));
  }

  if (Array.isArray(clone.messages)) {
    clone.messages = clone.messages.map((m: any) => {
      if (!m || typeof m !== 'object') return m;
      const cid = String(m.conversation_id || 'global');
      const next: any = { ...m };
      if (typeof next.text === 'string' && next.text.length > 0) {
        next.text = encryptChatText(next.text, masterKey, cid);
      }
      if (next.reply_to && typeof next.reply_to === 'object' && typeof next.reply_to.text === 'string' && next.reply_to.text.length > 0) {
        next.reply_to = {
          ...next.reply_to,
          text: encryptChatText(next.reply_to.text, masterKey, cid),
        };
      }
      return next;
    });
  }

  if (Array.isArray(clone.conversations)) {
    clone.conversations = clone.conversations.map((c: any) => {
      if (!c || typeof c !== 'object') return c;
      const cid = String(c.id || 'global');
      const next: any = { ...c };
      if (typeof next.last_message_preview === 'string' && next.last_message_preview.length > 0) {
        next.last_message_preview = encryptChatText(next.last_message_preview, masterKey, cid);
      }
      return next;
    });
  }

  if (clone.user_preferences && typeof clone.user_preferences === 'object') {
    const nextPrefs: Record<string, any> = {};
    for (const [uid, pref] of Object.entries<any>(clone.user_preferences)) {
      if (!pref || typeof pref !== 'object') {
        nextPrefs[uid] = pref;
        continue;
      }
      const copy = { ...pref };
      if (typeof copy.gcal_ics_url === 'string' && copy.gcal_ics_url.trim()) {
        copy.gcal_ics_url_enc = encryptSecret(copy.gcal_ics_url.trim(), masterKey);
        delete copy.gcal_ics_url;
      }
      nextPrefs[uid] = copy;
    }
    clone.user_preferences = nextPrefs;
  }

  if (Array.isArray(clone.sales_deals)) {
    clone.sales_deals = clone.sales_deals.map((deal: any) =>
      encryptSalesRecord(deal, masterKey, 'deal')
    );
  }
  if (Array.isArray(clone.sales_daily_tasks)) {
    clone.sales_daily_tasks = clone.sales_daily_tasks.map((task: any) =>
      encryptSalesRecord(task, masterKey, 'daily_task')
    );
  }
  if (Array.isArray(clone.sales_daily_weekly_recaps)) {
    clone.sales_daily_weekly_recaps = clone.sales_daily_weekly_recaps.map((recap: any) =>
      encryptSalesRecord(recap, masterKey, 'weekly_recap')
    );
  }

  return clone;
}

/**
 * Transparently decrypts encrypted chat messages, conversation previews,
 * and Sales Pipeline records in-place after loading from disk, PostgreSQL, or backup restore.
 */
export function decryptDbSensitiveInPlace(targetDb: Record<string, any>, masterKey: Buffer): void {
  if (!targetDb || typeof targetDb !== 'object') return;
  if (Array.isArray(targetDb.messages)) {
    for (const m of targetDb.messages) {
      if (!m || typeof m !== 'object') continue;
      const cid = String(m.conversation_id || 'global');
      if (typeof m.text === 'string' && isEncryptedChatText(m.text)) {
        m.text = decryptChatText(m.text, masterKey, cid);
      }
      if (m.reply_to && typeof m.reply_to === 'object' && typeof m.reply_to.text === 'string' && isEncryptedChatText(m.reply_to.text)) {
        m.reply_to.text = decryptChatText(m.reply_to.text, masterKey, cid);
      }
    }
  }
  if (Array.isArray(targetDb.conversations)) {
    for (const c of targetDb.conversations) {
      if (!c || typeof c !== 'object') continue;
      const cid = String(c.id || 'global');
      if (typeof c.last_message_preview === 'string' && isEncryptedChatText(c.last_message_preview)) {
        c.last_message_preview = decryptChatText(c.last_message_preview, masterKey, cid);
      }
    }
  }

  let undecryptableSalesCount = 0;
  if (Array.isArray(targetDb.sales_deals)) {
    targetDb.sales_deals = targetDb.sales_deals.map((deal: any) => {
      if (!isEncryptedSalesRecord(deal)) return deal;
      const dec = decryptSalesRecord(deal, masterKey, 'deal');
      if (isEncryptedSalesRecord(dec)) undecryptableSalesCount += 1;
      return dec;
    });
  }
  if (Array.isArray(targetDb.sales_daily_tasks)) {
    targetDb.sales_daily_tasks = targetDb.sales_daily_tasks.map((task: any) => {
      if (!isEncryptedSalesRecord(task)) return task;
      const dec = decryptSalesRecord(task, masterKey, 'daily_task');
      if (isEncryptedSalesRecord(dec)) undecryptableSalesCount += 1;
      return dec;
    });
  }
  if (Array.isArray(targetDb.sales_daily_weekly_recaps)) {
    targetDb.sales_daily_weekly_recaps = targetDb.sales_daily_weekly_recaps.map((recap: any) => {
      if (!isEncryptedSalesRecord(recap)) return recap;
      const dec = decryptSalesRecord(recap, masterKey, 'weekly_recap');
      if (isEncryptedSalesRecord(dec)) undecryptableSalesCount += 1;
      return dec;
    });
  }
  if (undecryptableSalesCount > 0) {
    console.warn(
      `[security] ${undecryptableSalesCount} encrypted Sales Pipeline record(s) could not be decrypted. Verify APP_ENCRYPTION_SECRET matches the key used when they were saved.`
    );
  }
}

export function digestSecret(value: string, masterKey: Buffer): string {
  const hmacKey = deriveSubKey(masterKey, 'circle-digest-v1');
  return crypto.createHmac('sha256', hmacKey).update(value).digest('hex');
}

export function verifySecretDigest(candidate: string, expectedHex: string, masterKey: Buffer): boolean {
  if (!candidate || !expectedHex) return false;
  try {
    const actual = Buffer.from(digestSecret(candidate, masterKey), 'hex');
    const expected = Buffer.from(expectedHex, 'hex');
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/**
 * Signed HMAC-SHA256 session tokens (`base64url(payload).base64url(sig)`).
 */
export interface SessionTokenPayload {
  uid: string;
  email?: string;
  tv: number;
  iat: number;
  exp: number;
}

export function signSessionToken(
  userId: string,
  tokenVersion: number,
  masterKey: Buffer,
  ttlMs: number = SESSION_TTL_MS,
  email?: string
): string {
  const now = Date.now();
  const cleanEmail = email ? String(email).toLowerCase().trim() : undefined;
  const payload: SessionTokenPayload = {
    uid: userId,
    ...(cleanEmail ? { email: cleanEmail } : {}),
    tv: Number(tokenVersion || 1),
    iat: now,
    exp: now + ttlMs,
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const hmacKey = deriveSubKey(masterKey, 'circle-session-hmac-v1');
  const sig = crypto.createHmac('sha256', hmacKey).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null, masterKey: Buffer): SessionTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  try {
    const hmacKey = deriveSubKey(masterKey, 'circle-session-hmac-v1');
    const expectedSig = crypto.createHmac('sha256', hmacKey).update(body).digest();
    const actualSig = Buffer.from(sig, 'base64url');
    if (expectedSig.length !== actualSig.length || !crypto.timingSafeEqual(expectedSig, actualSig)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionTokenPayload;
    if (!decoded || !decoded.uid || typeof decoded.exp !== 'number' || Date.now() > decoded.exp) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  cookieHeader.split(';').forEach((pair) => {
    const idx = pair.indexOf('=');
    if (idx <= 0) return;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  });
  return out;
}

/**
 * Per-account + IP brute-force login / recovery lockout guard.
 */
interface AttemptRecord {
  count: number;
  firstAttemptAt: number;
  lockedUntil: number;
}

const MAX_FAILED_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const LOCKOUT_DURATION_MS = 5 * 60 * 1000; // 5 minutes
const failedAttempts = new Map<string, AttemptRecord>();

export function getAuthThrottleStatus(key: string): { blocked: boolean; retryAfterSec: number } {
  const rec = failedAttempts.get(key);
  if (!rec) return { blocked: false, retryAfterSec: 0 };
  const now = Date.now();
  if (rec.lockedUntil > now) {
    return { blocked: true, retryAfterSec: Math.ceil((rec.lockedUntil - now) / 1000) };
  }
  if (now - rec.firstAttemptAt > ATTEMPT_WINDOW_MS) {
    failedAttempts.delete(key);
    return { blocked: false, retryAfterSec: 0 };
  }
  return { blocked: false, retryAfterSec: 0 };
}

export function recordFailedAuthAttempt(key: string): { locked: boolean; remainingAttempts: number; retryAfterSec: number } {
  const now = Date.now();
  const prev = failedAttempts.get(key);
  let rec: AttemptRecord;
  if (!prev || now - prev.firstAttemptAt > ATTEMPT_WINDOW_MS) {
    rec = { count: 1, firstAttemptAt: now, lockedUntil: 0 };
  } else {
    rec = { ...prev, count: prev.count + 1 };
  }
  if (rec.count >= MAX_FAILED_ATTEMPTS) {
    rec.lockedUntil = now + LOCKOUT_DURATION_MS;
    failedAttempts.set(key, rec);
    return { locked: true, remainingAttempts: 0, retryAfterSec: Math.ceil(LOCKOUT_DURATION_MS / 1000) };
  }
  failedAttempts.set(key, rec);
  return { locked: false, remainingAttempts: MAX_FAILED_ATTEMPTS - rec.count, retryAfterSec: 0 };
}

export function clearAuthAttempts(key: string): void {
  failedAttempts.delete(key);
}

/**
 * Evaluates password strength for validation and diagnostics.
 */
export function validatePasswordPolicy(password: string): { ok: boolean; detail?: string } {
  if (!password || typeof password !== 'string') {
    return { ok: false, detail: 'Password wajib diisi.' };
  }
  if (password.length < 6) {
    return { ok: false, detail: 'Password minimal 6 karakter untuk menjaga keamanan akun.' };
  }
  if (password.length > 128) {
    return { ok: false, detail: 'Password maksimal 128 karakter.' };
  }
  return { ok: true };
}
