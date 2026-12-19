import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  ArrowLeft,
  FolderGit2,
  Globe,
  LayoutTemplate,
  LogOut,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  CURATED_TEMPLATES,
  createDemoFocusCraftProject,
  createDemoScrewOutProject,
} from './data/presets';
import { DICTIONARY, type Locale } from './i18n/dictionary';
import type {
  ListingProject,
  PlatformId,
  RealStoreListingSnapshot,
  StoreRegion,
  StoreTemplate,
} from './types/storeListing';
import { validateListingProject } from './utils/storeValidator';
import {
  applyTemplateBlueprintToProject,
  type PlanId,
} from './utils/studioHelpers';
import {
  auth,
  deleteProjectFromCloud,
  fetchUserProjects,
  fetchUserTemplates,
  saveCustomTemplateToCloud,
  saveProjectToCloud,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';
import { SourceIntakeView } from './components/SourceIntakeView';
import { StudioCanvasView } from './components/StudioCanvasView';
import { TemplateStudioView } from './components/TemplateStudioView';
import { McpAuditHubView } from './components/McpAuditHubView';

type AppSurface = 'landing' | 'studio';
type StudioSheet = null | 'templates' | 'import' | 'mcp';

const GoogleMiniIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="w-3.5 h-3.5 shrink-0">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
    />
  </svg>
);

const LOCAL_PROJECTS_KEY = 'launchcraft_projects_v1';
const LOCAL_TEMPLATES_KEY = 'launchcraft_custom_templates_v1';
const LOCAL_REGION_KEY = 'launchcraft_store_region_v1';

function loadLocalJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function StudioApp() {
  const [surface, setSurface] = useState<AppSurface>('landing');
  const [locale, setLocale] = useState<Locale>('en');
  const [platform, setPlatform] = useState<PlatformId>('apple');
  const [openSheet, setOpenSheet] = useState<StudioSheet>(null);
  const [activePlan, setActivePlan] = useState<PlanId>('pro');
  const [storeRegion, setStoreRegion] = useState<StoreRegion>(() =>
    loadLocalJson<StoreRegion>(LOCAL_REGION_KEY, 'us')
  );
  const [curatedListings, setCuratedListings] = useState<
    Record<string, RealStoreListingSnapshot>
  >({});
  const [catalogTemplates, setCatalogTemplates] = useState<StoreTemplate[]>([]);
  const [hydratingStore, setHydratingStore] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const [projects, setProjects] = useState<ListingProject[]>(() => {
    const saved = loadLocalJson<ListingProject[]>(LOCAL_PROJECTS_KEY, []);
    if (Array.isArray(saved) && saved.length > 0) return saved;
    return [createDemoScrewOutProject('guest'), createDemoFocusCraftProject('guest')];
  });
  const [activeProjectId, setActiveProjectId] = useState<string>(() => {
    const saved = loadLocalJson<ListingProject[]>(LOCAL_PROJECTS_KEY, []);
    return saved[0]?.id || 'proj_screwout_v2';
  });
  const [customTemplates, setCustomTemplates] = useState<StoreTemplate[]>(() =>
    loadLocalJson<StoreTemplate[]>(LOCAL_TEMPLATES_KEY, [])
  );

  const t = DICTIONARY[locale];

  const hydrateCuratedStoreListings = async (region: StoreRegion, refresh = false) => {
    setHydratingStore(true);
    try {
      const resp = await fetch(
        `/api/store/curated?country=${encodeURIComponent(region)}${refresh ? '&refresh=1' : ''}`
      );
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        listings?: Record<string, RealStoreListingSnapshot>;
      };
      if (data.listings) {
        setCuratedListings(data.listings);
      }
    } catch {
      // Offline / network fallback cleanly preserves static curated definitions
    } finally {
      setHydratingStore(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const resp = await fetch('/api/store/catalog');
        if (!resp.ok) return;
        const data = (await resp.json()) as { templates?: StoreTemplate[] };
        if (!cancelled && Array.isArray(data.templates)) {
          setCatalogTemplates(data.templates);
        }
      } catch {
        // offline fallback keeps flagship curated templates
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    void hydrateCuratedStoreListings(storeRegion, false);
    try {
      window.localStorage.setItem(LOCAL_REGION_KEY, JSON.stringify(storeRegion));
    } catch {
      // ignore storage quota errors
    }
  }, [storeRegion]);

  // Persist projects & custom templates locally so guest edits survive refresh
  useEffect(() => {
    try {
      window.localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(projects));
    } catch {
      // ignore storage quota errors
    }
  }, [projects]);

  useEffect(() => {
    try {
      window.localStorage.setItem(LOCAL_TEMPLATES_KEY, JSON.stringify(customTemplates));
    } catch {
      // ignore storage quota errors
    }
  }, [customTemplates]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;
    let cancelled = false;
    (async () => {
      try {
        const [cloudProjects, cloudTemplates] = await Promise.all([
          fetchUserProjects(uid),
          fetchUserTemplates(uid),
        ]);
        if (cancelled) return;
        if (cloudProjects.length > 0) {
          setProjects((prev) => {
            const existingIds = new Set(cloudProjects.map((p) => p.id));
            const demos = prev.filter((p) => !existingIds.has(p.id));
            return [...cloudProjects, ...demos];
          });
          setActiveProjectId(cloudProjects[0].id);
        }
        if (cloudTemplates.length > 0) {
          setCustomTemplates(cloudTemplates);
        }
      } catch (err) {
        console.error('Failed loading cloud workspace:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authReady, uid]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0],
    [projects, activeProjectId]
  );

  // Silently auto-sync active project changes to Firestore when signed in
  useEffect(() => {
    if (!authReady || !uid || !activeProject) return;
    const timer = window.setTimeout(() => {
      void saveProjectToCloud(activeProject, uid).catch((err) => {
        console.error('Auto-sync failed:', err);
      });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [authReady, uid, activeProject]);

  const hydratedCuratedTemplates = useMemo(
    () =>
      CURATED_TEMPLATES.map((tpl) => {
        const realListing = curatedListings[tpl.id];
        if (!realListing) return tpl;
        return {
          ...tpl,
          realListing,
          previewUrl: realListing.screenshots[0] || realListing.iconUrl || tpl.previewUrl,
        };
      }),
    [curatedListings]
  );

  const allTemplates = useMemo(() => {
    const seenIds = new Set<string>();
    const merged: StoreTemplate[] = [];
    for (const tpl of [...customTemplates, ...hydratedCuratedTemplates, ...catalogTemplates]) {
      if (seenIds.has(tpl.id)) continue;
      seenIds.add(tpl.id);
      merged.push(tpl);
    }
    return merged;
  }, [customTemplates, hydratedCuratedTemplates, catalogTemplates]);

  const validationSummary = useMemo(
    () => validateListingProject(activeProject),
    [activeProject]
  );

  const handleUpdateProject = (
    updater: (prev: ListingProject) => ListingProject
  ) => {
    setProjects((prev) =>
      prev.map((item) => (item.id === activeProject.id ? updater(item) : item))
    );
  };

  const handleCreateBlankProject = () => {
    const base = createDemoFocusCraftProject(user?.uid || 'guest');
    const suffix = Date.now().toString().slice(-4);
    const created: ListingProject = {
      ...base,
      id: `proj_custom_${suffix}`,
      name: locale === 'zh' ? `新项目 ${suffix}` : `New App ${suffix}`,
      slug: `new-app-${suffix}`,
      repoUrl: '',
      mcpPackageId: `pkg-new-app-${suffix}`,
      contact: {
        ...base.contact,
        developerName: user?.displayName || base.contact.developerName,
        supportEmail: user?.email || base.contact.supportEmail,
      },
      updatedAtIso: new Date().toISOString(),
    };
    setProjects((prev) => [created, ...prev]);
    setActiveProjectId(created.id);
    setOpenSheet('import');
  };

  const handleDeleteActiveProject = async () => {
    if (projects.length <= 1) return;
    const toDelete = activeProject;
    const remaining = projects.filter((p) => p.id !== toDelete.id);
    setProjects(remaining);
    setActiveProjectId(remaining[0].id);
    if (user?.uid) {
      await deleteProjectFromCloud(toDelete.id).catch((err) => {
        console.error('Cloud delete failed:', err);
      });
    }
  };

  const handleAddCustomTemplate = async (tpl: StoreTemplate) => {
    setCustomTemplates((prev) => [tpl, ...prev.filter((item) => item.id !== tpl.id)]);
    if (user?.uid) {
      await saveCustomTemplateToCloud(tpl, user.uid);
    }
  };

  const handleEnterStudio = (templateId?: string) => {
    if (templateId) {
      const found = allTemplates.find((tpl) => tpl.id === templateId);
      if (found) {
        handleUpdateProject((prev) =>
          applyTemplateBlueprintToProject(prev, found, locale)
        );
      }
    }
    setSurface('studio');
  };

  const handleGoogleSignIn = async (enterStudioOnSuccess = true) => {
    setAuthError('');
    setAuthLoading(true);
    try {
      await signInWithGoogle();
      if (enterStudioOnSuccess) {
        setSurface('studio');
      }
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : locale === 'zh'
            ? 'Google 登录已取消或暂不可用'
            : 'Google Sign-In was cancelled or unavailable.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setOpenSheet(null);
    setSurface('landing');
  };

  if (surface === 'landing') {
    return (
      <LandingPage
        user={user}
        authLoading={authLoading}
        authError={authError}
        locale={locale}
        activePlan={activePlan}
        templates={hydratedCuratedTemplates}
        pricingStrings={t.pricing}
        onToggleLocale={() => setLocale((prev) => (prev === 'en' ? 'zh' : 'en'))}
        onGoogleSignIn={() => void handleGoogleSignIn(true)}
        onEnterStudio={handleEnterStudio}
        onSelectPlan={setActivePlan}
        onDismissError={() => setAuthError('')}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#0B0F19] flex flex-col">
      {/* Ultra-Slim Studio Bar: Back + Project (Left) | Platform (Center) | Compact Tools + Google Auth (Right) */}
      <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-3 sm:px-4 flex items-center justify-between gap-3">
        {/* Left: Back to Landing + Project Selector */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              setOpenSheet(null);
              setSurface('landing');
            }}
            aria-label={locale === 'zh' ? '返回首页' : 'Back to Home'}
            className="h-8 px-2 rounded-lg text-xs font-medium text-slate-600 hover:text-[#0B0F19] hover:bg-slate-100 inline-flex items-center gap-1.5 transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline font-display font-bold text-[#0B0F19]">
              LaunchCraft
            </span>
          </button>

          <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
            /
          </span>

          <select
            aria-label="Project Switcher"
            value={activeProject.id}
            onChange={(e) => setActiveProjectId(e.target.value)}
            className="h-8 max-w-[160px] sm:max-w-[200px] px-2 text-xs font-semibold bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-[#0B0F19] focus:outline-none focus:border-[#2563EB] truncate"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleCreateBlankProject}
            title={locale === 'zh' ? '新建项目' : 'New App'}
            aria-label={locale === 'zh' ? '新建项目' : 'New App'}
            className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-[#0B0F19] inline-flex items-center justify-center shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          {projects.length > 1 && (
            <button
              type="button"
              onClick={() => void handleDeleteActiveProject()}
              title={locale === 'zh' ? '删除当前项目' : 'Delete Current App'}
              aria-label={locale === 'zh' ? '删除当前项目' : 'Delete Current App'}
              className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-red-50 hover:border-red-200 text-slate-500 hover:text-red-600 inline-flex items-center justify-center shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Center: 3-Platform Direct Switch */}
        <div className="hidden md:inline-flex items-center rounded-xl bg-slate-100 p-0.5 shrink-0">
          {(
            [
              { id: 'apple', label: 'Apple' },
              { id: 'google_play', label: 'Google Play' },
              { id: 'harmonyos', label: locale === 'zh' ? '鸿蒙' : 'HarmonyOS' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPlatform(item.id)}
              className={`h-7 px-3 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                platform === item.id
                  ? 'bg-white text-[#0B0F19] shadow-xs'
                  : 'text-slate-600 hover:text-[#0B0F19]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Right: Minimal Tool Triggers (Drawers, zero page nav) + Lang + Firebase Google Account */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setOpenSheet((s) => (s === 'import' ? null : 'import'))}
            className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              openSheet === 'import'
                ? 'bg-[#0B0F19] text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-[#0B0F19]'
            }`}
          >
            <FolderGit2 className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">{t.nav.import}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setOpenSheet((s) => (s === 'templates' ? null : 'templates'))
            }
            className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              openSheet === 'templates'
                ? 'bg-[#0B0F19] text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-[#0B0F19]'
            }`}
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">{t.nav.templates}</span>
          </button>

          <button
            type="button"
            onClick={() => setOpenSheet((s) => (s === 'mcp' ? null : 'mcp'))}
            className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              openSheet === 'mcp'
                ? 'bg-[#0B0F19] text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-[#0B0F19]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">MCP</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                validationSummary.readyToSubmit
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-red-100 text-red-700'
              }`}
            >
              {validationSummary.readyToSubmit ? 'GO' : `${validationSummary.failCount}`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setLocale((prev) => (prev === 'en' ? 'zh' : 'en'))}
            aria-label="Switch language"
            className="h-8 px-2 text-xs font-medium text-slate-600 hover:text-[#0B0F19] inline-flex items-center gap-1"
          >
            <Globe className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{locale === 'en' ? '中文' : 'EN'}</span>
          </button>

          {user ? (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              title={user.email || user.displayName || 'Sign out'}
              className="h-8 pl-1 pr-2.5 text-xs font-medium text-[#0B0F19] bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5"
            >
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-full object-cover"
                />
              ) : (
                <span className="w-6 h-6 rounded-full bg-[#2563EB] text-white text-[11px] font-bold flex items-center justify-center">
                  {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
                </span>
              )}
              <LogOut className="w-3.5 h-3.5 text-slate-500" />
            </button>
          ) : (
            <button
              type="button"
              disabled={authLoading}
              onClick={() => void handleGoogleSignIn(false)}
              className="h-8 px-3 text-xs font-semibold text-[#0B0F19] bg-white hover:bg-slate-50 border border-slate-300 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <GoogleMiniIcon />
              <span className="hidden sm:inline">
                {authLoading ? '...' : t.nav.signIn}
              </span>
            </button>
          )}
        </div>
      </header>

      {/* Mobile Platform Switch Strip (only visible < md) */}
      <div className="md:hidden bg-white border-b border-slate-200 px-3 py-2 flex items-center justify-center">
        <div className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 w-full max-w-xs">
          {(
            [
              { id: 'apple', label: 'Apple' },
              { id: 'google_play', label: 'Google Play' },
              { id: 'harmonyos', label: locale === 'zh' ? '鸿蒙' : 'HarmonyOS' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPlatform(item.id)}
              className={`flex-1 h-7 rounded-md text-xs font-semibold ${
                platform === item.id
                  ? 'bg-white text-[#0B0F19] shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {authError && (
        <div role="alert" className="px-4 pt-3">
          <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-4">
            <span>{authError}</span>
            <button
              type="button"
              onClick={() => setAuthError('')}
              className="font-semibold hover:underline shrink-0"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* PURE CENTER-RIGHT STUDIO (中右结构: Center Preview + Right Gemini Copilot) */}
      <StudioCanvasView
        project={activeProject}
        templates={allTemplates}
        platform={platform}
        locale={locale}
        strings={t.studio}
        onUpdateProject={handleUpdateProject}
        onOpenTemplates={() => setOpenSheet('templates')}
      />

      {/* CLEAN MODAL DRAWER FOR TEMPLATES / IMPORT / MCP (Zero Top Nav Menu) */}
      {openSheet && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex justify-end"
          onClick={() => setOpenSheet(null)}
        >
          <div
            className="w-full max-w-[1040px] bg-[#F7F8FA] h-full overflow-y-auto shadow-2xl border-l border-slate-200 flex flex-col animate-fade-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 h-14 px-5 bg-white border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-bold text-[#0B0F19] font-display">
                {openSheet === 'templates'
                  ? t.templates.title
                  : openSheet === 'import'
                    ? t.nav.import
                    : t.mcp.title}
              </span>
              <button
                type="button"
                aria-label="Close panel"
                onClick={() => setOpenSheet(null)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-[#0B0F19] inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 sm:p-6 flex-1">
              {openSheet === 'templates' && (
                <TemplateStudioView
                  project={activeProject}
                  templates={allTemplates}
                  locale={locale}
                  storeRegion={storeRegion}
                  hydratingStore={hydratingStore}
                  strings={t.templates}
                  onChangeStoreRegion={setStoreRegion}
                  onRefreshStoreListings={() =>
                    void hydrateCuratedStoreListings(storeRegion, true)
                  }
                  onUpdateProject={handleUpdateProject}
                  onAddCustomTemplate={handleAddCustomTemplate}
                  onApplied={() => setOpenSheet(null)}
                />
              )}

              {openSheet === 'import' && (
                <SourceIntakeView
                  project={activeProject}
                  projects={projects}
                  locale={locale}
                  strings={t.intake}
                  onSelectProject={setActiveProjectId}
                  onCreateBlankProject={handleCreateBlankProject}
                  onUpdateProject={handleUpdateProject}
                  onGoToStudio={() => setOpenSheet(null)}
                />
              )}

              {openSheet === 'mcp' && (
                <McpAuditHubView
                  project={activeProject}
                  validation={validationSummary}
                  user={user}
                  locale={locale}
                  strings={t.mcp}
                  onGoogleSignIn={() => void handleGoogleSignIn(false)}
                  onUpdateProject={handleUpdateProject}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StudioApp />
    </ErrorBoundary>
  );
}
