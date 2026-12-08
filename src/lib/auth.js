import { initializeApp, getApps } from 'firebase/app';
import { getAuth, signInWithPopup, GoogleAuthProvider, onAuthStateChanged } from 'firebase/auth';

import firebaseConfig from '../../firebase-applet-config.json';
import { roomStorageKey } from './roomContext';

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

export const SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.readonly',
];

const loginProvider = new GoogleAuthProvider();
loginProvider.addScope('email');
loginProvider.addScope('profile');
loginProvider.setCustomParameters({ prompt: 'select_account' });

const provider = new GoogleAuthProvider();
provider.addScope('email');
provider.addScope('profile');
provider.addScope('https://www.googleapis.com/auth/calendar.events');
provider.setCustomParameters({ prompt: 'consent select_account' });

const gmailProvider = new GoogleAuthProvider();
gmailProvider.addScope('email');
gmailProvider.addScope('profile');
gmailProvider.addScope('https://www.googleapis.com/auth/gmail.send');
gmailProvider.addScope('https://www.googleapis.com/auth/gmail.readonly');
gmailProvider.setCustomParameters({ prompt: 'consent select_account' });

let isSigningIn = false;
const calendarAuthByUid = new Map();
let cachedGmailAccessToken = null;
let cachedGmailEmail = '';
let hasGmailScope = false;

function getActiveWorkspaceUserId() {
  try {
    const raw =
      sessionStorage.getItem(roomStorageKey('circle_tab_session_cache')) ||
      localStorage.getItem(roomStorageKey('circle_session_cache'));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.user?.user_id) return String(parsed.user.user_id);
    }
  } catch {}
  return 'default';
}

// Scrub any legacy persisted Google OAuth tokens from browser storage on startup
try {
  if (typeof window !== 'undefined') {
    for (const store of [window.localStorage, window.sessionStorage]) {
      if (!store) continue;
      const keysToRemove = [];
      for (let i = 0; i < store.length; i += 1) {
        const k = store.key(i);
        if (k && (k.startsWith('circle_gcal_auth_') || k === 'circle_google_access_token' || k === 'circle_google_user')) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => {
        try { store.removeItem(k); } catch {}
      });
    }
  }
} catch {}

function getScopedCalendarRecord(uid = getActiveWorkspaceUserId()) {
  if (calendarAuthByUid.has(uid)) {
    return calendarAuthByUid.get(uid);
  }
  return null;
}

function setScopedCalendarRecord(uid, record) {
  if (!uid) return;
  if (!record) {
    calendarAuthByUid.delete(uid);
    try {
      sessionStorage.removeItem(`circle_gcal_auth_${uid}`);
      localStorage.removeItem(`circle_gcal_auth_${uid}`);
    } catch {}
    return;
  }
  // Keep OAuth access tokens strictly in volatile JS memory (never localStorage/sessionStorage)
  calendarAuthByUid.set(uid, record);
}

export const initAuth = (onAuthSuccess, onAuthFailure) => {
  return onAuthStateChanged(auth, async (user) => {
    const rec = getScopedCalendarRecord();
    if (rec?.accessToken) {
      if (onAuthSuccess) onAuthSuccess({ email: rec.email || user?.email || '' }, rec.accessToken);
    } else if (!isSigningIn) {
      if (onAuthFailure) onAuthFailure();
    }
  });
};

export const setManualGoogleAuth = (userObj = {}, token = null) => {
  const uid = userObj.user_id || getActiveWorkspaceUserId();
  const realToken =
    typeof token === 'string' && token.trim() && !token.startsWith('gcal_workspace_sync_')
      ? token.trim()
      : null;
  const userRecord = {
    email: userObj.email || '',
    displayName: userObj.name || userObj.displayName || 'Workspace User',
    photoURL: userObj.picture || userObj.avatar || '',
    accessToken: realToken,
  };
  if (realToken) {
    setScopedCalendarRecord(uid, userRecord);
  }
  return { user: userRecord, accessToken: realToken };
};

export const clearCalendarAuth = (uid = getActiveWorkspaceUserId()) => {
  setScopedCalendarRecord(uid, null);
  try {
    localStorage.removeItem('circle_google_access_token');
    localStorage.removeItem('circle_google_user');
    sessionStorage.removeItem('circle_google_access_token');
  } catch {}
};

async function runPopupSignIn(targetProvider, { withCalendarScope = false, withGmailScope = false } = {}) {
  try {
    isSigningIn = true;
    const uid = getActiveWorkspaceUserId();
    const result = await signInWithPopup(auth, targetProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const realToken = credential?.accessToken || null;
    if (withCalendarScope) {
      if (!realToken) {
        throw new Error('Token akses Google Calendar tidak diterima dari popup OAuth.');
      }
      setScopedCalendarRecord(uid, {
        accessToken: realToken,
        email: result.user?.email || '',
        displayName: result.user?.displayName || '',
        photoURL: result.user?.photoURL || '',
        connectedAt: new Date().toISOString(),
      });
    }
    if (withGmailScope) {
      if (!realToken) {
        throw new Error('Token akses Gmail tidak diterima dari popup OAuth.');
      }
      cachedGmailAccessToken = realToken;
      cachedGmailEmail = result.user?.email || '';
      hasGmailScope = true;
    }
    const fbUser = result.user;
    const idToken = (await fbUser?.getIdToken?.().catch(() => '')) || '';
    const resolvedEmail = fbUser?.email || '';
    const resolvedName = fbUser?.displayName || (resolvedEmail ? resolvedEmail.split('@')[0] : '');
    const resolvedPic = fbUser?.photoURL || '';
    return {
      user: fbUser,
      email: resolvedEmail,
      name: resolvedName,
      picture: resolvedPic,
      idToken,
      accessToken: realToken,
      isRealOAuth: Boolean(realToken),
    };
  } catch (error) {
    console.warn('Google popup sign-in note:', error?.code || error?.message);
    throw error;
  } finally {
    isSigningIn = false;
  }
}

export const googleBasicSignIn = () => runPopupSignIn(loginProvider);

export const googleSignIn = () => runPopupSignIn(loginProvider);

export const googleCalendarOAuthSignIn = () => runPopupSignIn(provider, { withCalendarScope: true });

export const googleGmailOAuthSignIn = () => runPopupSignIn(gmailProvider, { withGmailScope: true });

export const getAccessToken = async (uid = getActiveWorkspaceUserId()) => {
  const rec = getScopedCalendarRecord(uid);
  return rec?.accessToken || null;
};

export const getGmailAccessToken = async () => {
  if (cachedGmailAccessToken && hasGmailScope) return cachedGmailAccessToken;
  return null;
};

export const getConnectedGmailEmail = () => {
  return hasGmailScope ? cachedGmailEmail || '' : '';
};

export const clearGmailAuth = () => {
  cachedGmailAccessToken = null;
  cachedGmailEmail = '';
  hasGmailScope = false;
};

export const hasAccessToken = (uid = getActiveWorkspaceUserId()) => {
  const rec = getScopedCalendarRecord(uid);
  return Boolean(rec?.accessToken);
};

export const getConnectedCalendarEmail = (uid = getActiveWorkspaceUserId()) => {
  const rec = getScopedCalendarRecord(uid);
  return rec?.email || '';
};

export const logout = async () => {
  const uid = getActiveWorkspaceUserId();
  cachedGmailAccessToken = null;
  cachedGmailEmail = '';
  hasGmailScope = false;
  clearCalendarAuth(uid);
};

export const getCurrentFirebaseUser = () => auth.currentUser || null;

export const subscribeFirebaseAuthLight = (cb) => onAuthStateChanged(auth, cb);

export const waitForFirebaseCurrentUser = async (timeoutMs = 1500) => {
  try {
    if (typeof auth.authStateReady === 'function') {
      await Promise.race([
        auth.authStateReady(),
        new Promise((resolve) => setTimeout(resolve, timeoutMs)),
      ]);
    }
    const fbUser = auth.currentUser;
    if (!fbUser) return null;
    const idToken = (await fbUser.getIdToken?.().catch(() => '')) || '';
    if (!fbUser.email || !idToken) return null;
    return {
      email: String(fbUser.email).toLowerCase().trim(),
      name: fbUser.displayName || '',
      picture: fbUser.photoURL || '',
      idToken,
    };
  } catch {
    return null;
  }
};


