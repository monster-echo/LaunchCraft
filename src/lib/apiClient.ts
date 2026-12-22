import type { ListingProject, StoreTemplate } from '../types/storeListing';

export interface AuthUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  balanceCents?: number;
  authProvider?: 'email' | 'google';
  hasPassword?: boolean;
}

export interface AuthConfigResponse {
  googleClientId?: string;
  googleEnabled: boolean;
  emailOtpEnabled: boolean;
  passwordEnabled?: boolean;
}

export interface SessionResponse {
  authenticated: boolean;
  user: AuthUser | null;
}

export interface SendOtpResponse {
  ok: boolean;
  resendAfterSeconds?: number;
  expiresInSeconds?: number;
  retryAfterSeconds?: number;
  error?: string;
}

export interface AuthSuccessResponse {
  ok: boolean;
  user?: AuthUser;
  token?: string;
  error?: string;
}

interface GsiPromptNotification {
  isNotDisplayed?: () => boolean;
  isSkippedMoment?: () => boolean;
  isDismissedMoment?: () => boolean;
}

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
          prompt: (momentListener?: (notification: GsiPromptNotification) => void) => void;
          cancel: () => void;
          disableAutoSelect: () => void;
        };
      };
    };
  }
}

let inMemorySessionToken: string | null = null;
let gsiLoader: Promise<boolean> | null = null;

export function setSessionToken(token: string | null | undefined) {
  inMemorySessionToken = token && token.trim() ? token.trim() : null;
}

export function getSessionToken(): string | null {
  return inMemorySessionToken;
}

// Only same-origin application endpoints may receive cookie / session credentials.
export async function accountFetch(path: `/api/${string}`, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (inMemorySessionToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemorySessionToken}`);
  }
  return fetch(path, {
    ...init,
    headers,
    credentials: 'include',
    redirect: 'error',
  });
}

export async function readJsonResponseSafe<T extends Record<string, unknown> = Record<string, unknown>>(
  resp: Response,
  locale: 'zh' | 'en' = 'zh'
): Promise<{ data: Partial<T>; rawText: string; isJson: boolean; fallbackError: string }> {
  const rawText = await resp.text().catch(() => '');
  const trimmed = rawText.trim();
  const isZh = locale === 'zh';
  const fallbackError =
    resp.status >= 502 && resp.status <= 504
      ? isZh
        ? `服务端暂时繁忙或响应超时（HTTP ${resp.status}），请稍后重试。`
        : `Service temporarily unavailable or timed out (HTTP ${resp.status}). Please retry shortly.`
      : isZh
        ? `请求失败（HTTP ${resp.status}），请稍后重试。`
        : `Request failed (HTTP ${resp.status}). Please try again.`;

  if (!trimmed) {
    return { data: {}, rawText, isJson: false, fallbackError };
  }
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object') {
      return { data: parsed as Partial<T>, rawText, isJson: true, fallbackError };
    }
  } catch {
    // Non-JSON error body (e.g., Cloudflare 502/504 HTML page)
  }
  return { data: {}, rawText, isJson: false, fallbackError };
}

export async function getAuthConfig(): Promise<AuthConfigResponse> {
  const resp = await accountFetch('/api/auth/config');
  if (!resp.ok) {
    return { googleEnabled: false, emailOtpEnabled: true, passwordEnabled: true };
  }
  const data = (await resp.json()) as Partial<AuthConfigResponse>;
  return {
    googleClientId: data.googleClientId || '',
    googleEnabled: Boolean(data.googleEnabled && data.googleClientId),
    emailOtpEnabled: data.emailOtpEnabled !== false,
    passwordEnabled: data.passwordEnabled !== false,
  };
}

export async function getSession(): Promise<SessionResponse> {
  const resp = await accountFetch('/api/auth/me');
  if (!resp.ok) {
    return { authenticated: false, user: null };
  }
  const data = (await resp.json()) as Partial<SessionResponse>;
  return {
    authenticated: Boolean(data.authenticated && data.user),
    user: data.authenticated && data.user ? data.user : null,
  };
}

export async function sendEmailOtp(email: string): Promise<SendOtpResponse> {
  const resp = await accountFetch('/api/auth/email/send-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  const data = (await resp.json().catch(() => ({}))) as Partial<SendOtpResponse>;
  if (!resp.ok) {
    return {
      ok: false,
      retryAfterSeconds: data.retryAfterSeconds,
      error: data.error || `Failed to send code (${resp.status})`,
    };
  }
  return {
    ok: true,
    resendAfterSeconds: data.resendAfterSeconds ?? 60,
    expiresInSeconds: data.expiresInSeconds ?? 600,
  };
}

export async function verifyEmailOtp(email: string, code: string): Promise<AuthSuccessResponse> {
  const resp = await accountFetch('/api/auth/email/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, code }),
  });
  const data = (await resp.json().catch(() => ({}))) as AuthSuccessResponse;
  if (!resp.ok || !data.ok || !data.user) {
    return {
      ok: false,
      error: data.error || `Verification failed (${resp.status})`,
    };
  }
  if (data.token) {
    setSessionToken(data.token);
  }
  return { ok: true, user: data.user, token: data.token };
}

export async function loginWithPassword(
  email: string,
  password: string
): Promise<AuthSuccessResponse> {
  const resp = await accountFetch('/api/auth/password/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = (await resp.json().catch(() => ({}))) as AuthSuccessResponse;
  if (!resp.ok || !data.ok || !data.user) {
    return {
      ok: false,
      error: data.error || `Sign-in failed (${resp.status})`,
    };
  }
  if (data.token) {
    setSessionToken(data.token);
  }
  return { ok: true, user: data.user, token: data.token };
}

export async function registerWithPassword(
  email: string,
  code: string,
  password: string,
  displayName?: string
): Promise<AuthSuccessResponse> {
  const resp = await accountFetch('/api/auth/password/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, code, password, displayName }),
  });
  const data = (await resp.json().catch(() => ({}))) as AuthSuccessResponse;
  if (!resp.ok || !data.ok || !data.user) {
    return {
      ok: false,
      error: data.error || `Registration failed (${resp.status})`,
    };
  }
  if (data.token) {
    setSessionToken(data.token);
  }
  return { ok: true, user: data.user, token: data.token };
}

export async function resetPasswordWithOtp(
  email: string,
  code: string,
  password: string
): Promise<AuthSuccessResponse> {
  const resp = await accountFetch('/api/auth/password/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, code, password }),
  });
  const data = (await resp.json().catch(() => ({}))) as AuthSuccessResponse;
  if (!resp.ok || !data.ok || !data.user) {
    return {
      ok: false,
      error: data.error || `Password reset failed (${resp.status})`,
    };
  }
  if (data.token) {
    setSessionToken(data.token);
  }
  return { ok: true, user: data.user, token: data.token };
}

export async function changePassword(
  newPassword: string,
  currentPassword?: string
): Promise<AuthSuccessResponse> {
  const resp = await accountFetch('/api/auth/password/change', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      newPassword,
      ...(currentPassword !== undefined ? { currentPassword } : {}),
    }),
  });
  const data = (await resp.json().catch(() => ({}))) as AuthSuccessResponse;
  if (!resp.ok || !data.ok || !data.user) {
    return {
      ok: false,
      error: data.error || `Failed to update password (${resp.status})`,
    };
  }
  return { ok: true, user: data.user };
}

export async function signInWithGoogleCredential(credential: string): Promise<AuthSuccessResponse> {
  const resp = await accountFetch('/api/auth/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential }),
  });
  const data = (await resp.json().catch(() => ({}))) as AuthSuccessResponse;
  if (!resp.ok || !data.ok || !data.user) {
    return {
      ok: false,
      error: data.error || `Google sign-in failed (${resp.status})`,
    };
  }
  if (data.token) {
    setSessionToken(data.token);
  }
  return { ok: true, user: data.user, token: data.token };
}

export async function signOutUser(): Promise<void> {
  setSessionToken(null);
  try {
    window.google?.accounts?.id?.disableAutoSelect();
    window.google?.accounts?.id?.cancel();
  } catch {
    /* ignore */
  }
  await accountFetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
}

function loadGoogleIdentityScript(timeoutMs = 5000): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.google?.accounts?.id) return Promise.resolve(true);
  if (gsiLoader) return gsiLoader;

  gsiLoader = new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (!ok) gsiLoader = null;
      resolve(ok);
    };

    const timer = window.setTimeout(() => {
      finish(false);
    }, timeoutMs);

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      existing.addEventListener('load', () => finish(Boolean(window.google?.accounts?.id)), {
        once: true,
      });
      existing.addEventListener('error', () => finish(false), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => finish(Boolean(window.google?.accounts?.id));
    script.onerror = () => finish(false);
    document.head.appendChild(script);
  });

  return gsiLoader;
}

export function cancelGoogleOneTap(): void {
  try {
    window.google?.accounts?.id?.cancel();
  } catch {
    /* ignore */
  }
}

/**
 * Enable automatic Google One Tap only on global domains (e.g. launch.loopcrafts.app),
 * never on China mainland ICP-filed domains (*.zhongbei.tech / *.cn) so CN users never
 * trigger blocked requests to accounts.google.com on page load.
 */
export function shouldAutoPromptGoogleOneTap(
  hostname = typeof window !== 'undefined' ? window.location.hostname : ''
): boolean {
  const host = String(hostname || '').trim().toLowerCase();
  if (!host) return false;
  if (host === 'zhongbei.tech' || host.endsWith('.zhongbei.tech') || host.endsWith('.cn')) {
    return false;
  }
  return true;
}

export function getIcpFilingForHost(
  hostname = typeof window !== 'undefined' ? window.location.hostname : ''
): { number: string; url: string } | null {
  const host = String(hostname || '').trim().toLowerCase();
  if (host === 'zhongbei.tech' || host.endsWith('.zhongbei.tech')) {
    return {
      number: '苏ICP备2025189736号-1',
      url: 'https://beian.miit.gov.cn/',
    };
  }
  return null;
}

/**
 * Quietly loads Google Identity Services and prompts Google One Tap on global domains.
 * Fails silently on timeout or network block so it never disrupts page rendering.
 */
export async function promptGoogleOneTapAuto(handlers?: {
  onSuccess?: (user: AuthUser) => void;
  onError?: (err: unknown) => void;
}): Promise<boolean> {
  if (!shouldAutoPromptGoogleOneTap()) return false;
  let cfg: AuthConfigResponse;
  try {
    cfg = await getAuthConfig();
  } catch {
    return false;
  }
  if (!cfg.googleEnabled || !cfg.googleClientId) return false;

  const loaded = await loadGoogleIdentityScript(5000);
  const idApi = window.google?.accounts?.id;
  if (!loaded || !idApi) return false;

  try {
    idApi.initialize({
      client_id: cfg.googleClientId,
      auto_select: false,
      cancel_on_tap_outside: true,
      use_fedcm_for_prompt: true,
      context: 'signin',
      callback: ({ credential }) => {
        if (!credential) return;
        void signInWithGoogleCredential(credential).then(
          (res) => {
            if (res.ok && res.user) {
              handlers?.onSuccess?.(res.user);
            } else if (res.error) {
              handlers?.onError?.(new Error(res.error));
            }
          },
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

/**
 * Lazy-loads Google Identity Services ONLY when the user explicitly clicks
 * "Continue with Google". Times out after 5s so CN users can fall back to Email OTP.
 */
export async function loadAndTriggerGoogleSignIn(
  clientId: string,
  onCredential: (credential: string) => void,
  onError: (message: string) => void
): Promise<boolean> {
  if (!clientId) {
    onError('GSI_NOT_CONFIGURED');
    return false;
  }
  const loaded = await loadGoogleIdentityScript(5000);
  const idApi = window.google?.accounts?.id;
  if (!loaded || !idApi) {
    onError('GSI_BLOCKED_OR_TIMEOUT');
    return false;
  }
  try {
    idApi.initialize({
      client_id: clientId,
      auto_select: false,
      cancel_on_tap_outside: true,
      use_fedcm_for_prompt: true,
      context: 'signin',
      callback: ({ credential }) => {
        if (credential) {
          onCredential(credential);
        } else {
          onError('GSI_NO_CREDENTIAL');
        }
      },
    });
    idApi.prompt((notification) => {
      if (notification?.isNotDisplayed?.() || notification?.isSkippedMoment?.()) {
        onError('GSI_PROMPT_UNAVAILABLE');
      }
    });
    return true;
  } catch {
    onError('GSI_PROMPT_UNAVAILABLE');
    return false;
  }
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

export async function fetchUserProjects(_uid?: string): Promise<ListingProject[]> {
  const resp = await accountFetch('/api/projects');
  if (!resp.ok) {
    throw new Error(`Failed to fetch projects (${resp.status})`);
  }
  const data = (await resp.json()) as { projects?: ListingProject[] } | ListingProject[];
  if (Array.isArray(data)) return data;
  return Array.isArray(data.projects) ? data.projects : [];
}

export async function saveProjectToCloud(project: ListingProject, _uid?: string): Promise<string> {
  const docId = sanitizeId(project.id);
  const compactUrl = (url?: string) => (url && url.startsWith('data:') ? '' : (url || '').slice(0, 500));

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
    sellingPoints: project.sellingPoints,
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
    ...project,
    id: docId,
    name: project.name.trim().slice(0, 80) || 'Untitled App',
    slug: sanitizeSlug(project.slug || project.name),
    productType: project.productType,
    visualTrack: project.visualTrack,
    repoUrl: (project.repoUrl || '').slice(0, 300),
    selectedTemplateId: (project.selectedTemplateId || '').slice(0, 80),
    mcpPackageId: sanitizeId(project.mcpPackageId || `pkg-${sanitizeSlug(project.name)}`),
    uploadedRawScreenshots: [],
    contact: project.contact,
    monetization: project.monetization,
    apple: compactApple,
    googlePlay: compactPlay,
    harmonyOs: compactHarmony,
    ...(compactBrandIngredients ? { brandIngredients: compactBrandIngredients } : {}),
    ...(compactTranslations ? { translations: compactTranslations } : {}),
  });

  const resp = await accountFetch(`/api/projects/${encodeURIComponent(docId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cleanPayload),
  });
  if (!resp.ok) {
    throw new Error(`Failed to save project (${resp.status})`);
  }
  return docId;
}

export async function deleteProjectFromCloud(projectId: string): Promise<void> {
  const docId = sanitizeId(projectId);
  const resp = await accountFetch(`/api/projects/${encodeURIComponent(docId)}`, {
    method: 'DELETE',
  });
  if (!resp.ok) {
    throw new Error(`Failed to delete project (${resp.status})`);
  }
}

export async function fetchUserTemplates(_uid?: string): Promise<StoreTemplate[]> {
  const resp = await accountFetch('/api/templates');
  if (!resp.ok) {
    throw new Error(`Failed to fetch templates (${resp.status})`);
  }
  const data = (await resp.json()) as { templates?: StoreTemplate[] } | StoreTemplate[];
  if (Array.isArray(data)) return data;
  return Array.isArray(data.templates) ? data.templates : [];
}

export async function saveCustomTemplateToCloud(
  tpl: StoreTemplate,
  _uid?: string
): Promise<string> {
  const docId = sanitizeId(tpl.id);
  const cleanPalette = (tpl.palette.length > 0 ? tpl.palette : ['#0B0F19', '#2563EB'])
    .slice(0, 6)
    .map((c) => String(c).slice(0, 32));
  const preview = tpl.previewUrl.startsWith('data:') ? '' : tpl.previewUrl.slice(0, 500);

  const body = {
    id: docId,
    name: tpl.name.trim().slice(0, 80) || 'Extracted Template',
    sourceAppName: (tpl.sourceAppName || '').slice(0, 80),
    track: tpl.track,
    palette: cleanPalette,
    typographyStyle: tpl.typographyStyle.slice(0, 200),
    layoutNotes: tpl.layoutNotes.slice(0, 600),
    promptRecipe: tpl.promptRecipe.slice(0, 1200),
    previewUrl: preview,
  };

  const resp = await accountFetch(`/api/templates/${encodeURIComponent(docId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!resp.ok) {
    throw new Error(`Failed to save template (${resp.status})`);
  }
  return docId;
}

export async function deleteCustomTemplateFromCloud(templateId: string): Promise<void> {
  const docId = sanitizeId(templateId);
  const resp = await accountFetch(`/api/templates/${encodeURIComponent(docId)}`, {
    method: 'DELETE',
  });
  if (!resp.ok) {
    throw new Error(`Failed to delete template (${resp.status})`);
  }
}
