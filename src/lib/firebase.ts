import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithRedirect,
  signOut,
  type Auth,
  type UserCredential,
} from 'firebase/auth';

interface PublicFirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  measurementId?: string;
}

let cachedAuthPromise: Promise<Auth | null> | null = null;
let cachedRedirectPromise: Promise<UserCredential | null> | null = null;

const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

const PRODUCTION_AUTH_DOMAIN = 'twiggy-genie-t56t.onrender.com';

function applyRuntimeAuthDomain(config: PublicFirebaseConfig): PublicFirebaseConfig {
  if (typeof window !== 'undefined' && window.location.hostname === PRODUCTION_AUTH_DOMAIN) {
    return { ...config, authDomain: PRODUCTION_AUTH_DOMAIN };
  }
  return config;
}

function readViteFirebaseConfig(): PublicFirebaseConfig | null {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim();
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();
  const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim();
  const appId = import.meta.env.VITE_FIREBASE_APP_ID?.trim();

  if (!apiKey || !projectId || !authDomain || !appId) {
    return null;
  }

  return applyRuntimeAuthDomain({
    apiKey,
    projectId,
    authDomain,
    appId,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || undefined,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || undefined,
  });
}

async function resolvePublicFirebaseConfig(): Promise<PublicFirebaseConfig | null> {
  const fromVite = readViteFirebaseConfig();
  if (fromVite) return fromVite;

  try {
    const res = await fetch('/api/firebase-config');
    if (!res.ok) return null;
    const data = (await res.json()) as {
      configured?: boolean;
      config?: PublicFirebaseConfig | null;
    };
    if (data.configured && data.config?.apiKey && data.config?.projectId) {
      return applyRuntimeAuthDomain(data.config);
    }
    return null;
  } catch {
    return null;
  }
}

export async function getFirebaseAuth(): Promise<Auth | null> {
  if (!cachedAuthPromise) {
    cachedAuthPromise = (async () => {
      const config = await resolvePublicFirebaseConfig();
      if (!config) return null;
      const app = getApps().length ? getApp() : initializeApp(config);
      return getAuth(app);
    })();
  }
  return cachedAuthPromise;
}

const REDIRECT_PENDING_KEY = 'twiggy_google_redirect_pending';
let consumedRedirectPending: boolean | null = null;

function setRedirectPending(pending: boolean): void {
  try {
    if (pending) {
      sessionStorage.setItem(REDIRECT_PENDING_KEY, '1');
    } else {
      sessionStorage.removeItem(REDIRECT_PENDING_KEY);
    }
  } catch {
    // Ignore storage access errors in restricted browsing modes
  }
}

export function consumeGoogleRedirectPending(): boolean {
  if (consumedRedirectPending === null) {
    try {
      consumedRedirectPending = sessionStorage.getItem(REDIRECT_PENDING_KEY) === '1';
      sessionStorage.removeItem(REDIRECT_PENDING_KEY);
    } catch {
      consumedRedirectPending = false;
    }
  }
  return consumedRedirectPending;
}

export async function signInWithGoogle(): Promise<void> {
  const auth = await getFirebaseAuth();
  if (!auth) {
    throw new Error(
      'Google Sign-In is not configured for this environment. Please use email/password sign-in or configure Firebase env variables.'
    );
  }
  consumedRedirectPending = null;
  setRedirectPending(true);
  try {
    await signInWithRedirect(auth, googleAuthProvider);
  } catch (err) {
    setRedirectPending(false);
    throw err;
  }
}

/**
 * Processes the Google sign-in redirect result at most once per page load
 * so React StrictMode remounts or re-renders cannot trigger duplicate auth calls.
 */
export function resolveGoogleRedirectResult(): Promise<UserCredential | null> {
  if (!cachedRedirectPromise) {
    cachedRedirectPromise = (async () => {
      const auth = await getFirebaseAuth();
      if (!auth) return null;
      return getRedirectResult(auth);
    })();
  }
  return cachedRedirectPromise;
}

export async function firebaseSignOut() {
  const auth = await getFirebaseAuth();
  if (!auth) return;
  cachedRedirectPromise = null;
  consumedRedirectPending = false;
  setRedirectPending(false);
  return signOut(auth);
}
