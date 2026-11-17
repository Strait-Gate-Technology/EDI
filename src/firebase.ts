import type { FirebaseApp } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';

/**
 * Optional Firebase connection (Google login + project sync). Without the env vars the app
 * stays local-only and the SDK is never downloaded.
 */
const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};

export const syncConfigured = !!(config.apiKey && config.authDomain && config.projectId && config.appId);

export interface Fb {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}

let fbP: Promise<Fb> | null = null;

export function getFirebase(): Promise<Fb> | null {
  if (!syncConfigured) return null;
  fbP ??= Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore')]).then(([a, au, fs]) => {
    const app = a.initializeApp(config as Required<typeof config>);
    const auth = au.getAuth(app);
    const db = fs.initializeFirestore(app, { ignoreUndefinedProperties: true });
    return { app, auth, db };
  });
  return fbP;
}

export async function signInWithGoogle() {
  const fb = await getFirebase();
  if (!fb) return;
  const { GoogleAuthProvider, signInWithPopup, signInWithRedirect } = await import('firebase/auth');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    await signInWithPopup(fb.auth, provider);
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return;
    // Popups blocked (some in-app browsers): go the long way round.
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(fb.auth, provider);
      return;
    }
    throw e;
  }
}

export async function signOut() {
  const fb = await getFirebase();
  if (!fb) return;
  const { signOut: out } = await import('firebase/auth');
  await out(fb.auth);
}
