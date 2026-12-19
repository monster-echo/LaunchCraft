import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { ListingProject, StoreTemplate } from '../types/storeListing';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export async function signInWithGoogle() {
  const cred = await signInWithPopup(auth, googleProvider);
  if (cred.user) {
    await ensureUserProfile(cred.user);
  }
  return cred.user;
}

export async function signOutUser() {
  await signOut(auth);
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80);
  return cleaned || `id-${Date.now()}`;
}

function sanitizeSlug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 72);
  return cleaned || 'my-app';
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto === Object.prototype || proto === null) {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value)) {
        if (v !== undefined) {
          out[k] = stripUndefined(v);
        }
      }
      return out as T;
    }
  }
  return value;
}

export async function ensureUserProfile(user: User) {
  const userId = sanitizeId(user.uid);
  const path = `users/${userId}`;
  try {
    const ref = doc(db, 'users', userId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: userId,
        displayName: (user.displayName || 'Developer').slice(0, 120),
        email: (user.email || '').slice(0, 254),
        photoURL: (user.photoURL || '').slice(0, 500),
        defaultDeveloperName: (user.displayName || '').slice(0, 120),
        defaultSupportEmail: (user.email || '').slice(0, 254),
        defaultMarketingUrl: '',
        defaultPrivacyUrl: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUserProjects(uid: string): Promise<ListingProject[]> {
  const path = 'projects';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: data.ownerId,
        name: data.name,
        slug: data.slug,
        productType: data.productType,
        visualTrack: data.visualTrack,
        repoUrl: data.repoUrl || '',
        selectedTemplateId: data.selectedTemplateId || 'tpl_game_popout_vfx',
        mcpPackageId: data.mcpPackageId || `pkg-${d.id}`,
        sellingPoints: Array.isArray(data.apple?.sellingPoints)
          ? data.apple.sellingPoints
          : [],
        uploadedRawScreenshots: [],
        contact: data.contact,
        monetization: data.monetization,
        apple: data.apple,
        googlePlay: data.googlePlay,
        harmonyOs: data.harmonyOs,
        ...(data.brandIngredients &&
        typeof data.brandIngredients === 'object' &&
        !Array.isArray(data.brandIngredients)
          ? { brandIngredients: data.brandIngredients }
          : {}),
        ...(data.translations &&
        typeof data.translations === 'object' &&
        !Array.isArray(data.translations)
          ? { translations: data.translations }
          : {}),
        updatedAtIso:
          typeof data.updatedAt?.toDate === 'function'
            ? data.updatedAt.toDate().toISOString()
            : new Date().toISOString(),
      } as ListingProject;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveProjectToCloud(project: ListingProject, uid: string): Promise<string> {
  const docId = sanitizeId(project.id);
  const path = `projects/${docId}`;
  // Strip any oversized data URLs from screenshots/layers/brand refs before writing to Firestore (1MB doc cap)
  const compactUrl = (url?: string) =>
    url && url.startsWith('data:') ? '' : (url || '').slice(0, 500);

  const compactSlot = (s: ListingProject['apple']['screenshots'][number]) => ({
    ...s,
    imageUrl: compactUrl(s.imageUrl),
    ...(Array.isArray(s.decomposedLayers)
      ? {
          decomposedLayers: s.decomposedLayers.slice(0, 12).map((layer) => ({
            ...layer,
            imageUrl: compactUrl(layer.imageUrl),
          })),
        }
      : {}),
  });

  const compactApple = {
    ...project.apple,
    iconUrl: compactUrl(project.apple.iconUrl),
    headerUrl: compactUrl(project.apple.headerUrl),
    searchBannerUrl: compactUrl(project.apple.searchBannerUrl),
    screenshots: project.apple.screenshots.slice(0, 10).map(compactSlot),
  };

  const compactPlay = {
    ...project.googlePlay,
    iconUrl: compactUrl(project.googlePlay.iconUrl),
    featureGraphicUrl: compactUrl(project.googlePlay.featureGraphicUrl),
    screenshots: project.googlePlay.screenshots.slice(0, 8).map(compactSlot),
  };

  const compactHarmony = {
    ...project.harmonyOs,
    iconUrl: compactUrl(project.harmonyOs.iconUrl),
    screenshots: project.harmonyOs.screenshots.slice(0, 10).map(compactSlot),
  };

  const compactBrandIngredients = project.brandIngredients
    ? {
        enabled: Boolean(project.brandIngredients.enabled),
        appIconUrl: compactUrl(project.brandIngredients.appIconUrl),
        heroStyleRefUrl: compactUrl(project.brandIngredients.heroStyleRefUrl),
        extraRefUrls: Array.isArray(project.brandIngredients.extraRefUrls)
          ? project.brandIngredients.extraRefUrls
              .slice(0, 3)
              .map((u) => compactUrl(u))
              .filter(Boolean)
          : [],
        brandPalette: Array.isArray(project.brandIngredients.brandPalette)
          ? project.brandIngredients.brandPalette.slice(0, 5).map((c) => String(c).slice(0, 32))
          : [],
        ...(project.brandIngredients.styleDirective !== undefined
          ? { styleDirective: String(project.brandIngredients.styleDirective).slice(0, 500) }
          : {}),
      }
    : undefined;

  const compactTranslations = project.translations
    ? Object.fromEntries(
        Object.entries(project.translations)
          .filter(([, bundle]) => bundle && typeof bundle === 'object')
          .map(([localeKey, bundle]) => [
            localeKey,
            {
              ...bundle,
              locale: String(bundle.locale || localeKey).slice(0, 24),
              dir: bundle.dir === 'rtl' ? 'rtl' : 'ltr',
              slots: Array.isArray(bundle.slots) ? bundle.slots.slice(0, 10) : [],
            },
          ])
      )
    : undefined;

  const cleanPayload = stripUndefined({
    name: project.name.trim().slice(0, 80) || 'Untitled App',
    slug: sanitizeSlug(project.slug || project.name),
    productType: project.productType,
    visualTrack: project.visualTrack,
    repoUrl: (project.repoUrl || '').slice(0, 300),
    selectedTemplateId: (project.selectedTemplateId || 'tpl_game_popout_vfx').slice(0, 80),
    mcpPackageId: sanitizeId(project.mcpPackageId || `pkg-${sanitizeSlug(project.name)}`),
    contact: project.contact,
    monetization: project.monetization,
    apple: compactApple,
    googlePlay: compactPlay,
    harmonyOs: compactHarmony,
    ...(compactBrandIngredients ? { brandIngredients: compactBrandIngredients } : {}),
    ...(compactTranslations ? { translations: compactTranslations } : {}),
  });

  const payload = {
    ...cleanPayload,
    updatedAt: serverTimestamp(),
  };

  try {
    const ref = doc(db, 'projects', docId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteProjectFromCloud(projectId: string) {
  const docId = sanitizeId(projectId);
  const path = `projects/${docId}`;
  try {
    await deleteDoc(doc(db, 'projects', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchUserTemplates(uid: string): Promise<StoreTemplate[]> {
  const path = 'templates';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: data.name,
        sourceAppName: data.sourceAppName || '自定义吸图模板',
        category: '我的吸图模板',
        track: data.track,
        palette: Array.isArray(data.palette) ? data.palette : ['#0B0F19', '#2563EB'],
        typographyStyle: data.typographyStyle,
        layoutNotes: data.layoutNotes,
        promptRecipe: data.promptRecipe,
        previewUrl: data.previewUrl || '',
        isCustom: true,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCustomTemplateToCloud(
  tpl: StoreTemplate,
  uid: string
): Promise<string> {
  const docId = sanitizeId(tpl.id);
  const path = `templates/${docId}`;
  const cleanPalette = (tpl.palette.length > 0 ? tpl.palette : ['#0B0F19', '#2563EB'])
    .slice(0, 6)
    .map((c) => String(c).slice(0, 32));
  const preview = tpl.previewUrl.startsWith('data:') ? '' : tpl.previewUrl.slice(0, 500);

  try {
    const ref = doc(db, 'templates', docId);
    const snap = await getDoc(ref);
    const body = {
      name: tpl.name.trim().slice(0, 80) || 'Extracted Template',
      sourceAppName: (tpl.sourceAppName || '').slice(0, 80),
      track: tpl.track,
      palette: cleanPalette,
      typographyStyle: tpl.typographyStyle.slice(0, 200),
      layoutNotes: tpl.layoutNotes.slice(0, 600),
      promptRecipe: tpl.promptRecipe.slice(0, 1200),
      previewUrl: preview,
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, body);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...body,
        createdAt: serverTimestamp(),
      });
    }
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
