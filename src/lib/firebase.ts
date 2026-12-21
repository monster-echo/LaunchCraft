import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { ListingProject, StoreTemplate } from '../types/storeListing';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
            use_fedcm_for_prompt?: boolean;
            context?: 'signin' | 'signup' | 'use';
          }) => void;
          prompt: () => void;
          cancel: () => void;
          disableAutoSelect: () => void;
        };
      };
    };
  }
}

let gsiLoader: Promise<boolean> | null = null;

function loadGoogleIdentityScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.google?.accounts?.id) return Promise.resolve(true);
  if (gsiLoader) return gsiLoader;
  gsiLoader = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.google?.accounts?.id)), {
        once: true,
      });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(Boolean(window.google?.accounts?.id));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
  return gsiLoader;
}

export async function signInWithGoogle() {
  const cred = await signInWithPopup(auth, googleProvider);
  if (cred.user) {
    const { ensureUserProfile } = await import('./cloudWorkspace');
    await ensureUserProfile(cred.user);
  }
  return cred.user;
}

export async function signInWithGoogleIdToken(idToken: string): Promise<User> {
  const credential = GoogleAuthProvider.credential(idToken);
  const cred = await signInWithCredential(auth, credential);
  if (cred.user) {
    const { ensureUserProfile } = await import('./cloudWorkspace');
    await ensureUserProfile(cred.user);
  }
  return cred.user;
}

export async function promptGoogleOneTap(handlers?: {
  onSuccess?: (user: User) => void;
  onError?: (err: unknown) => void;
}): Promise<boolean> {
  const clientId = firebaseConfig.oAuthClientId;
  if (!clientId || auth.currentUser) return false;
  const loaded = await loadGoogleIdentityScript();
  const idApi = window.google?.accounts?.id;
  if (!loaded || !idApi || auth.currentUser) return false;
  try {
    idApi.initialize({
      client_id: clientId,
      auto_select: false,
      cancel_on_tap_outside: true,
      use_fedcm_for_prompt: true,
      context: 'signin',
      callback: ({ credential }) => {
        if (!credential) return;
        void signInWithGoogleIdToken(credential).then(
          (user) => handlers?.onSuccess?.(user),
          (err) => handlers?.onError?.(err)
        );
      },
    });
    idApi.prompt();
    return true;
  } catch {
    return false;
  }
}

export function cancelGoogleOneTap() {
  try {
    window.google?.accounts?.id?.cancel();
  } catch {
    /* ignore */
  }
}

export async function signOutUser() {
  try {
    window.google?.accounts?.id?.disableAutoSelect();
    window.google?.accounts?.id?.cancel();
  } catch {
    /* ignore */
  }
  await signOut(auth);
}

// Only same-origin application endpoints may receive the user's Firebase token.
export async function accountFetch(path: `/api/${string}`, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  const user = auth.currentUser;
  if (user) headers.set('Authorization', 'Bearer ' + (await user.getIdToken()));
  return fetch(path, { ...init, headers, redirect: 'error' });
}

// Loading the marketing page or working as a guest needs no Firestore SDK.
export async function fetchUserProjects(uid: string) {
  return (await import('./cloudWorkspace')).fetchUserProjects(uid);
}
export async function fetchUserTemplates(uid: string) {
  return (await import('./cloudWorkspace')).fetchUserTemplates(uid);
}
export async function saveProjectToCloud(project: ListingProject, uid: string) {
  return (await import('./cloudWorkspace')).saveProjectToCloud(project, uid);
}
export async function deleteProjectFromCloud(id: string) {
  return (await import('./cloudWorkspace')).deleteProjectFromCloud(id);
}
export async function saveCustomTemplateToCloud(template: StoreTemplate, uid: string) {
  return (await import('./cloudWorkspace')).saveCustomTemplateToCloud(template, uid);
}
