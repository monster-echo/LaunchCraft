import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth, signInWithPopup, signOut } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { ListingProject, StoreTemplate } from '../types/storeListing';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export async function signInWithGoogle() {
  const cred = await signInWithPopup(auth, googleProvider);
  if (cred.user) {
    const { ensureUserProfile } = await import('./cloudWorkspace');
    await ensureUserProfile(cred.user);
  }
  return cred.user;
}

export async function signOutUser() {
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
