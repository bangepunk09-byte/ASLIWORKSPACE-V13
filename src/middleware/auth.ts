import { Request, Response, NextFunction } from 'express';
import { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

const verifiedTokenCache = new Map<string, { decoded: DecodedIdToken; expiresAt: number }>();
const TOKEN_CACHE_TTL_MS = 5 * 60 * 1000;

export async function verifyFirebaseIdTokenSafe(token: string | null | undefined): Promise<DecodedIdToken | null> {
  if (!token || typeof token !== 'string') return null;
  const now = Date.now();
  const cached = verifiedTokenCache.get(token);
  if (cached && cached.expiresAt > now) {
    return cached.decoded;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const expMs = decoded?.exp ? decoded.exp * 1000 : now + TOKEN_CACHE_TTL_MS;
    verifiedTokenCache.set(token, {
      decoded,
      expiresAt: Math.min(expMs, now + TOKEN_CACHE_TTL_MS),
    });
    if (verifiedTokenCache.size > 500) {
      for (const [k, v] of verifiedTokenCache.entries()) {
        if (v.expiresAt <= now) verifiedTokenCache.delete(k);
      }
    }
    return decoded;
  } catch {
    return null;
  }
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing token' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};
