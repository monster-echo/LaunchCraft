import { templateStyle, type VisualStyle } from './data/visualStyles';
import { withSourceVersion } from './utils/promo';
import {
  createProjectDraft,
  mergeCloudProject,
  nextDefaultProjectName,
  renameProjectDraft,
} from './utils/projectDraft';
import { styleNewProject, type FrameStyle } from './utils/frameStyles';
import { applyTemplateBlueprintToProject } from './utils/studioHelpers';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ellipsis,
  ChevronDown,
  Command,
  CreditCard,
  FolderGit2,
  Globe,
  KeyRound,
  LayoutTemplate,
  Lock,
  LogIn,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Smartphone,
  HardDrive,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { DICTIONARY, type Locale } from './i18n/dictionary';
import type {
  ListingProject,
  PlatformId,
  RealStoreListingSnapshot,
  StoreRegion,
  StoreTemplate,
} from './types/storeListing';
import { validateListingProject } from './utils/storeValidator';
import { SafeImage } from './components/SafeImage';
import {
  loadStoredProjects,
  loadStoredTemplates,
  saveStoredProjects,
  saveStoredTemplates,
} from './utils/assetStorage';
import {
  accountFetch,
  cancelGoogleOneTap,
  deleteProjectFromCloud,
  fetchUserProjects,
  fetchUserTemplates,
  getSession,
  promptGoogleOneTapAuto,
  saveCustomTemplateToCloud,
  saveProjectToCloud,
  shouldAutoPromptGoogleOneTap,
  signOutUser,
  type AuthUser,
} from './lib/apiClient';
import { LoginModal } from './components/LoginModal';
import { RegisterModal } from './components/RegisterModal';
import { ResetPasswordModal } from './components/ResetPasswordModal';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { formatCredits, parseCreditsFromValue } from './utils/renderPrice';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';

const SourceIntakeView = lazy(() =>
  import('./components/SourceIntakeView').then((m) => ({ default: m.SourceIntakeView }))
);
const StudioCanvasView = lazy(() =>
  import('./components/StudioCanvasView').then((m) => ({ default: m.StudioCanvasView }))
);
const StyleLibrary = lazy(()=>import('./components/StyleLibrary').then(m=>({default:m.StyleLibrary})));
const TemplateStudioView = lazy(() =>
  import('./components/TemplateStudioView').then((m) => ({ default: m.TemplateStudioView }))
);
const McpAuditHubView = lazy(() =>
  import('./components/McpAuditHubView').then((m) => ({ default: m.McpAuditHubView }))
);

type AppSurface = 'landing' | 'studio';
type StudioSheet = 'editor' | 'templates' | 'references' | 'import' | 'mcp';

interface CommandAction {
  id: string;
  label: string;
  hint: string;
  keywords: string;
  group: 'store' | 'workspace' | 'app';
  icon: 'store' | 'templates' | 'import' | 'mcp' | 'pricing' | 'lang';
  run: () => void;
}

const LOCAL_REGION_KEY = 'launchcraft_store_region_v1';

function loadLocalRegion(): StoreRegion {
  if (typeof window === 'undefined') return 'us';
  try {
    const raw = window.localStorage.getItem(LOCAL_REGION_KEY);
    if (!raw) return 'us';
    return JSON.parse(raw) as StoreRegion;
  } catch {
    return 'us';
  }
}

const LEGACY_SAMPLE_IDS = new Set(['proj_screwout_v2', 'proj_focuscraft_v1']);
const isLegacySampleId = (id: string) => LEGACY_SAMPLE_IDS.has(id);

function preference(key: string) {
  try { return localStorage.getItem('launchcraft_' + key); } catch { return null; }
}

function remember(key: string, value: string) {
  try { localStorage.setItem('launchcraft_' + key, value); } catch { /* Optional preferences */ }
}

function route() {
  const [, sheet] = window.location.hash.split('/');
  return {
    surface: (window.location.hash.split('/')[0] === '#studio' ? 'studio' : 'landing') as AppSurface,
    sheet: (['templates', 'references', 'import', 'mcp'].includes(sheet) ? sheet : 'editor') as StudioSheet,
  };
}

function StudioApp() {
  const [editorScreen,setEditorScreen]=useState(1);
  const [surface, changeSurface] = useState<AppSurface>(() => route().surface);
  const [openSheet, changeSheet] = useState<StudioSheet>(() => route().sheet);
  const [locale, setLocale] = useState<Locale>(() => (preference('language') || navigator.language).startsWith('zh') ? 'zh' : 'en');
  const [platform, setPlatform] = useState<PlatformId>(() => {
    const saved = preference('platform');
    return saved === 'google_play' || saved === 'harmonyos' ? saved : 'apple';
  });
  const [autoFocusProjectId, setAutoFocusProjectId] = useState('');
  const [renamingProject, setRenamingProject] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [hydrated, setHydrated] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'saving'|'saved'|'error'>('saving');
  const [syncError, setSyncError] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const setSurface = useCallback((next: AppSurface) => {
    changeSurface(next);
    if (next === 'landing') changeSheet('editor');
  }, []);
  const setOpenSheet = (next:StudioSheet) => {setEditorScreen(1);changeSheet(next)};
  useEffect(() => {
    const back = () => {
      changeSurface(route().surface);
      changeSheet(route().sheet);
    };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);
  useEffect(() => {
    const hash = surface === 'landing' ? '' : '#studio' + (openSheet === 'editor' ? '' : '/' + openSheet);
    if (surface !== route().surface || (surface === 'studio' && route().sheet !== openSheet)) {
      history.pushState(null, '', location.pathname + location.search + hash);
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [surface, openSheet]);
  useEffect(() => {
    remember('language', locale);
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
  }, [locale]);
  useEffect(() => remember('platform', platform), [platform]);
  const [storeRegion, setStoreRegion] = useState<StoreRegion>(() => loadLocalRegion());
  const [curatedListings, setCuratedListings] = useState<
    Record<string, RealStoreListingSnapshot>
  >({});
  const [curated, setCurated] = useState<StoreTemplate[]>([]);
  const [catalogTemplates, setCatalogTemplates] = useState<StoreTemplate[]>([]);
  const [hydratingStore, setHydratingStore] = useState(false);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [activeAuthDialog, setActiveAuthDialog] = useState<
    'none' | 'login' | 'register' | 'reset' | 'changePassword'
  >('none');
  const [postAuthEnterStudio, setPostAuthEnterStudio] = useState(true);

  // Live MCP credit balance + account popover state
  const [creditBalanceCents, setCreditBalanceCents] = useState<number | null>(null);
  const creditBalanceLabel =
    creditBalanceCents === null ? '—' : formatCredits(creditBalanceCents, locale === 'zh');
  const setCreditBalanceFromApi = useCallback((value?: string | number | null) => {
    const parsed = parseCreditsFromValue(value);
    if (parsed !== null) setCreditBalanceCents(parsed);
  }, []);
  const [hubTab,setHubTab]=useState<'audit'|'mcp'>('mcp');
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [railCollapsed, setRailCollapsed] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  // Command Palette (⌘K / Ctrl+K) state
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [cmdIndex, setCmdIndex] = useState(0);
  const cmdInputRef = useRef<HTMLInputElement | null>(null);

  const [emptyDraft, setEmptyDraft] = useState<ListingProject>(() =>
    createProjectDraft('My App', 'app', 'guest')
  );
  const [stored, setProjects] = useState<ListingProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>(() => {
    const saved = preference('active') || '';
    return isLegacySampleId(saved) ? '' : saved;
  });
  const [customTemplates, setCustomTemplates] = useState<StoreTemplate[]>([]);
  const projects = useMemo(
    () =>
      stored.filter(
        (p) => !isLegacySampleId(p.id) && (p.ownerId === 'guest' || p.ownerId === user?.uid)
      ),
    [stored, user]
  );
  const cloudWrites = useRef(new Map<string, Promise<unknown>>());
  const newProjects = useRef(new Set<string>());
  const dirty = useRef(new Set<string>());
  const [templateOwner, setTemplateOwner] = useState<string>();
  const [templateError, setTemplateError] = useState(false);


  const t = DICTIONARY[locale];

  useEffect(() => {
    let cancelled = false;
    loadStoredProjects([]).then(items => {
      if (cancelled) return;
      const loaded = items.filter(p => !isLegacySampleId(p.id));
      setProjects(prev => {
        if (prev.length === 0) return loaded;
        const existingIds = new Set(prev.map(p => p.id));
        return [...prev, ...loaded.filter(p => !existingIds.has(p.id))];
      });
      setHydrated(true);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    let cancelled = false;
    setSaveStatus('saving');
    saveStoredProjects(stored).then(ok => {
      if (!cancelled) setSaveStatus(ok ? 'saved' : 'error');
    });
    return () => { cancelled = true; };
  }, [stored, hydrated]);

  useEffect(() => {
    if (!authReady) return;
    const owner = user?.uid || 'guest';
    let cancelled = false;
    setCustomTemplates([]);
    setTemplateOwner(undefined);
    loadStoredTemplates([], owner).then(items => {
      if (cancelled) return;
      setCustomTemplates(items);
      setTemplateOwner(owner);
    });
    return () => { cancelled = true; };
  }, [user, authReady]);
  useEffect(() => {
    if (!templateOwner || templateOwner !== (user?.uid || 'guest')) return;
    void saveStoredTemplates(customTemplates, templateOwner);
  }, [customTemplates, templateOwner, user]);

  const hydrateCuratedStoreListings = async (region: StoreRegion, refresh = false) => {
    setHydratingStore(true);
    try {
      const resp = await fetch(
        `/api/store/curated?country=${encodeURIComponent(region)}${refresh ? '&refresh=1' : ''}`
      );
      if (!resp.ok) {
        if (hydratedRegionRef.current === region) hydratedRegionRef.current = null;
        return;
      }
      const data = (await resp.json()) as {
        listings?: Record<string, RealStoreListingSnapshot>;
      };
      if (data.listings) {
        setCuratedListings(data.listings);
      }
    } catch {
      if (hydratedRegionRef.current === region) hydratedRegionRef.current = null;
      // Offline / network fallback cleanly preserves static curated definitions
    } finally {
      setHydratingStore(false);
    }
  };

  useEffect(() => {
    if (surface !== 'studio'||(openSheet!=='templates'&&openSheet!=='references'&&openSheet!=='editor'&&!projects.find(p=>p.id===activeProjectId)?.selectedTemplateId)) return;
    if (catalogTemplates.length&&curated.length)return;
    void import('./data/realTemplates').then(m => setCurated(m.REAL_BENCHMARK_TEMPLATES));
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
  }, [surface,openSheet,activeProjectId,hydrated]);

  const hydratedRegionRef = useRef<StoreRegion | null>(null);
  useEffect(() => {
    if (
      surface !== 'studio' ||
      (openSheet !== 'references' && openSheet !== 'templates' && openSheet !== 'editor')
    ) {
      return;
    }
    if (hydratedRegionRef.current !== storeRegion) {
      hydratedRegionRef.current = storeRegion;
      void hydrateCuratedStoreListings(storeRegion, false);
    }
    try {
      window.localStorage.setItem(LOCAL_REGION_KEY, JSON.stringify(storeRegion));
    } catch {
      // ignore storage quota errors
    }
  }, [storeRegion, surface, openSheet]);

  useEffect(() => {
    let cancelled = false;
    getSession()
      .then(({ authenticated, user: nextUser }) => {
        if (cancelled) return;
        if (authenticated && nextUser) {
          setUser(nextUser);
          if (typeof nextUser.balanceCents === 'number') {
            setCreditBalanceCents(nextUser.balanceCents);
          }
        } else {
          setUser(null);
          setCreditBalanceCents(null);
          setAccountMenuOpen(false);
        }
        setAuthReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setUser(null);
        setCreditBalanceCents(null);
        setAuthReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const uid = user?.uid;

  useEffect(() => {
    if (!authReady || user || activeAuthDialog !== 'none') {
      cancelGoogleOneTap();
      return;
    }
    if (!shouldAutoPromptGoogleOneTap()) return;
    let cancelled = false;
    void promptGoogleOneTapAuto({
      onSuccess: (nextUser) => {
        if (cancelled) return;
        setUser(nextUser);
        setAuthError('');
        setAuthReady(true);
        if (typeof nextUser.balanceCents === 'number') {
          setCreditBalanceCents(nextUser.balanceCents);
        }
        setActiveAuthDialog('none');
      },
    });
    return () => {
      cancelled = true;
      cancelGoogleOneTap();
    };
  }, [authReady, user, activeAuthDialog]);

  // Fetch live MCP credit balance when signed in
  useEffect(() => {
    if (!authReady || !uid) return;
    let cancelled = false;
    (async () => {
      try {
        const resp = await accountFetch('/api/mcp/keys/me');
        if (!resp.ok) return;
        const data = (await resp.json()) as {
          welcomeBonusCredits?: number;
          welcomeBonusUsd?: string;
          credits?: { balanceCents?: number; balanceCredits?: number; balanceUsd?: string };
        };
        if (cancelled) return;
        const nextCredits =
          data.credits?.balanceCredits ??
          data.credits?.balanceCents ??
          parseCreditsFromValue(data.credits?.balanceUsd) ??
          data.welcomeBonusCredits ??
          parseCreditsFromValue(data.welcomeBonusUsd);
        if (nextCredits !== null && nextCredits !== undefined) {
          setCreditBalanceCents(nextCredits);
        }
      } catch {
        // retain default balance on offline / transient error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authReady, uid, openSheet]);

  useEffect(() => {
    if (!authReady || !uid || !hydrated || templateOwner !== uid) return;
    let cancelled = false;
    setSyncError(false);
    setTemplateError(false);
    fetchUserProjects(uid).then(cloud => {
      if (cancelled) return;
      setProjects(prev => {
        const remote = new Map(cloud.map(p => [p.id, p]));
        const merged = prev.map(p => {
          const fresh = remote.get(p.id);
          if (!fresh || p.ownerId !== uid) return p;
          remote.delete(p.id);
          return dirty.current.has(p.id) ? p : mergeCloudProject(fresh, p);
        });
        return [...remote.values(), ...merged];
      });
      setActiveProjectId(current => (!current || isLegacySampleId(current)) && cloud.length ? cloud[0].id : current);
    }).catch(() => { if (!cancelled) setSyncError(true); });
    fetchUserTemplates(uid).then(cloud => {
      if (!cancelled) setCustomTemplates(prev => [...prev, ...cloud.filter(t => !prev.some(p => p.id === t.id))]);
    }).catch(() => { if (!cancelled) setTemplateError(true); });
    return () => { cancelled = true; };
  }, [authReady, uid, hydrated, templateOwner]);

  // Dismiss account popover on outside click
  useEffect(() => {
    if (!accountMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(event.target as Node)
      ) {
        setAccountMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    return () => window.removeEventListener('mousedown', handlePointerDown);
  }, [accountMenuOpen]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0] || emptyDraft,
    [projects, activeProjectId, emptyDraft]
  );

  useEffect(() => {
    setRenamingProject(false);
  }, [activeProject.id, openSheet]);

  useEffect(() => {
    if (hydrated && authReady && projects.length > 0 && activeProjectId === activeProject.id) {
      remember('active', activeProjectId);
    }
  }, [activeProjectId, hydrated, authReady, activeProject.id, projects.length]);

  // Changing the selection must never upload a guest's project or cancel a pending edit.
  useEffect(() => {
    if (!uid || !hydrated) return;
    const timer = window.setTimeout(() => {
      for (const p of stored) {
        if (p.ownerId !== uid || !dirty.current.has(p.id)) continue;
        dirty.current.delete(p.id);
        const previous = cloudWrites.current.get(p.id);
        const write = Promise.resolve(previous).then(() => saveProjectToCloud(p, uid)).then(() => {
          newProjects.current.delete(p.id);
        }).catch(() => {
          dirty.current.add(p.id);
          setSyncError(true);
        }).finally(() => {
          if (cloudWrites.current.get(p.id) === write) cloudWrites.current.delete(p.id);
        });
        cloudWrites.current.set(p.id, write);
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [uid, hydrated, stored]);

  const hydratedCuratedTemplates = useMemo(
    () =>
      curated.map((tpl) => {
        const realListing = curatedListings[tpl.id];
        if (!realListing) return tpl;
        return {
          ...tpl,
          realListing,
          previewUrl: realListing.screenshots[0] || realListing.iconUrl || tpl.previewUrl,
        };
      }),
    [curated, curatedListings]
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

  const sampleActive = projects.length === 0;
  const handleUpdateProject = (
    updater: (prev: ListingProject) => ListingProject
  ) => {
    const updatedAtIso = new Date().toISOString();
    if (projects.length === 0) {
      const defaultTitle = locale === 'zh' ? '未命名项目' : 'Untitled Project';
      const base: ListingProject = {
        ...emptyDraft,
        ownerId: uid || 'guest',
        name: emptyDraft.name === 'My App' ? defaultTitle : emptyDraft.name,
        apple: {
          ...emptyDraft.apple,
          title: emptyDraft.apple.title === 'My App' ? defaultTitle : emptyDraft.apple.title,
        },
        googlePlay: {
          ...emptyDraft.googlePlay,
          title: emptyDraft.googlePlay.title === 'My App' ? defaultTitle : emptyDraft.googlePlay.title,
        },
        harmonyOs: {
          ...emptyDraft.harmonyOs,
          appName: emptyDraft.harmonyOs.appName === 'My App' ? defaultTitle : emptyDraft.harmonyOs.appName,
        },
      };
      const promoted: ListingProject = {
        ...withSourceVersion(base, updater(base)),
        updatedAtIso,
      };
      if (uid) {
        dirty.current.add(promoted.id);
        newProjects.current.add(promoted.id);
      }
      setProjects(prev => [promoted, ...prev]);
      setActiveProjectId(promoted.id);
      return;
    }
    if (activeProject.ownerId === uid) dirty.current.add(activeProject.id);
    setProjects(prev => prev.map(item => item.id === activeProject.id ? { ...withSourceVersion(item,updater(item)), updatedAtIso } : item));
  };

  const openProject=(created:ListingProject, nextSheet: StudioSheet = 'editor')=>{
    if (uid) { dirty.current.add(created.id); newProjects.current.add(created.id); }
    setProjects(prev => [created, ...prev]);
    setActiveProjectId(created.id);
    setRenamingProject(false);
    setSurface('studio');
    setOpenSheet(nextSheet);
  };
  const createAndOpenProject = (options?: { frameStyle?: FrameStyle; template?: StoreTemplate }) => {
    const kind = options?.template?.track === 'game_popout' ? 'game' : 'app';
    const name = nextDefaultProjectName(projects, locale);
    let created = createProjectDraft(name, kind, uid || 'guest');
    if (options?.frameStyle) {
      created = styleNewProject(created, options.frameStyle);
    } else if (options?.template) {
      created = applyTemplateBlueprintToProject(created, options.template, locale);
      created = {
        ...created,
        promoDraft: {
          direction: '',
          stores: ['apple', 'google_play', 'harmonyos'],
          reference: templateStyle(options.template),
          composing: true,
        },
      };
    }
    setAutoFocusProjectId(created.id);
    openProject(created, 'editor');
  };
  const handleCreateBlankProject = () => createAndOpenProject();
  const handleCreateFromFrame = (frameStyle: FrameStyle) => createAndOpenProject({ frameStyle });
  const handleCreateFromTemplate = (template: StoreTemplate) => createAndOpenProject({ template });

  const commitInlineRename = () => {
    const trimmed = renameDraft.trim();
    setRenamingProject(false);
    if (!trimmed || trimmed === activeProject.name) return;
    handleUpdateProject((prev) => renameProjectDraft(prev, trimmed));
  };

  const canDeleteActive = projects.length > 0;
  const handleDeleteActiveProject = async () => {
    if (deleting || !canDeleteActive) return;
    const { id, name, ownerId } = activeProject;
    if (!window.confirm(locale === 'zh' ? `删除「${name}」及其素材？此操作无法撤销。` : `Delete “${name}” and its assets? This cannot be undone.`)) return;
    setDeleting(true);
    try {
      dirty.current.delete(id);
      if (uid && ownerId === uid) {
        await cloudWrites.current.get(id);
        if (!newProjects.current.has(id)) await deleteProjectFromCloud(id);
        newProjects.current.delete(id);
        dirty.current.delete(id);
      }
      const remaining = projects.filter((p) => p.id !== id);
      setProjects(prev => prev.filter(p => p.id !== id));
      setActiveProjectId(current => current === id ? (remaining[0]?.id || '') : current);
      if (remaining.length === 0) {
        setEmptyDraft(createProjectDraft(locale === 'zh' ? '未命名项目' : 'Untitled Project', 'app', 'guest'));
      }
      setRenamingProject(false);
      setOpenSheet('editor');
    } catch {
      setAuthError(locale === 'zh' ? '未能删除云端项目，已保留本地副本。' : 'Cloud deletion failed. Your local copy was kept.');
    } finally { setDeleting(false); }
  };

  const handleAddCustomTemplate = async (tpl: StoreTemplate) => {
    setCustomTemplates((prev) => [tpl, ...prev.filter((item) => item.id !== tpl.id)]);
    if (user?.uid) {
      await saveCustomTemplateToCloud(tpl, user.uid).catch(() => setTemplateError(true));
    }
  };

  const chooseStyle = (reference:VisualStyle|null) => {
    const matchedTemplateId =
      reference && allTemplates.some((tpl) => tpl.id === reference.id) ? reference.id : '';
    if (projects.length === 0) {
      setEmptyDraft(prev => ({
        ...prev,
        selectedTemplateId: matchedTemplateId,
        promoDraft: { direction: '', stores: ['apple', 'google_play', 'harmonyos'], ...prev.promoDraft, reference, composing: true },
      }));
    } else {
      if (activeProject.ownerId === uid) dirty.current.add(activeProject.id);
      setProjects(prev=>prev.map(p=>p.id!==activeProject.id?p:{
        ...p,
        selectedTemplateId: matchedTemplateId,
        promoDraft:{direction:'',stores:['apple','google_play','harmonyos'],...p.promoDraft,reference,composing:true}
      }));
    }
    setOpenSheet('editor');
    setSurface('studio');
  };
  const handleEnterStudio = () => {
    if (!activeProjectId && projects[0]) setActiveProjectId(projects[0].id);
    setOpenSheet('editor');
    setSurface('studio');
  };

  const handleBrowseTemplates = useCallback(() => {
    setSurface('studio');
    setOpenSheet('templates');
  }, []);

  const handleOpenPricing = useCallback(() => {
    setOpenSheet('editor');
    setSurface('landing');
    window.setTimeout(() => {
      window.location.hash = 'pricing';
    }, 60);
  }, []);

  const openSignInModal = (enterStudioOnSuccess = true) => {
    setAuthError('');
    setPostAuthEnterStudio(enterStudioOnSuccess);
    setActiveAuthDialog('login');
  };

  const openRegisterModal = (enterStudioOnSuccess = true) => {
    setAuthError('');
    setPostAuthEnterStudio(enterStudioOnSuccess);
    setActiveAuthDialog('register');
  };

  const openChangePasswordModal = () => {
    setAccountMenuOpen(false);
    setActiveAuthDialog('changePassword');
  };

  const handleAuthSuccess = (nextUser: AuthUser) => {
    setUser(nextUser);
    setAuthError('');
    setAuthReady(true);
    if (typeof nextUser.balanceCents === 'number') {
      setCreditBalanceCents(nextUser.balanceCents);
    }
    setActiveAuthDialog('none');
    if (postAuthEnterStudio) {
      setSurface('studio');
    }
  };

  const handlePasswordUpdated = (nextUser: AuthUser) => {
    setUser(nextUser);
  };

  const handleSignOut = async () => {
    setAccountMenuOpen(false);
    await signOutUser();
    setUser(null);
    setCreditBalanceCents(null);
    setOpenSheet('editor');
    setSurface('landing');
  };

  // Command Palette actions
  const commandActions = useMemo<CommandAction[]>(() => {
    const isZh = locale === 'zh';
    return [
      {
        id: 'store-apple',
        label: isZh ? '切换到 Apple App Store' : 'Switch to Apple App Store',
        hint: 'iOS · iPadOS',
        keywords: 'apple ios app store iphone ipad',
        group: 'store',
        icon: 'store',
        run: () => {
          setSurface('studio');
          setPlatform('apple');
          setOpenSheet('editor');
        },
      },
      {
        id: 'store-play',
        label: isZh ? '切换到 Google Play' : 'Switch to Google Play',
        hint: 'Android',
        keywords: 'google play android feature graphic',
        group: 'store',
        icon: 'store',
        run: () => {
          setSurface('studio');
          setPlatform('google_play');
          setOpenSheet('editor');
        },
      },
      {
        id: 'store-harmony',
        label: isZh ? '切换到华为鸿蒙 AppGallery' : 'Switch to HarmonyOS AppGallery',
        hint: 'HarmonyOS',
        keywords: 'harmonyos huawei appgallery 鸿蒙',
        group: 'store',
        icon: 'store',
        run: () => {
          setSurface('studio');
          setPlatform('harmonyos');
          setOpenSheet('editor');
        },
      },
      {
        id: 'open-templates',
        label: isZh ? '打开风格库' : 'Open style library',
        hint: isZh ? '模板' : 'Templates',
        keywords: 'templates gallery library blueprint 模板',
        group: 'workspace',
        icon: 'templates',
        run: () => {
          setSurface('studio');
          setOpenSheet('templates');
        },
      },
      {
        id: 'open-mcp',
        label: isZh ? '打开 MCP 密钥与积分' : 'Open MCP Keys & Credits',
        hint: creditBalanceLabel,
        keywords: 'mcp api key credits 密钥 积分',
        group: 'workspace',
        icon: 'mcp',
        run: () => {
          setSurface('studio');
          setHubTab('mcp');
          setOpenSheet('mcp');
        },
      },
      {
        id: 'open-pricing',
        label: isZh ? '查看方案与价格' : 'View Pricing & Plans',
        hint: isZh ? '定价' : 'Pricing',
        keywords: 'pricing plans billing credits pro studio 价格 定价',
        group: 'app',
        icon: 'pricing',
        run: handleOpenPricing,
      },
      {
        id: 'toggle-locale',
        label: isZh ? '切换界面语言为 English' : 'Switch Language to 中文',
        hint: isZh ? 'EN' : '中文',
        keywords: 'language locale chinese english 中文 英文 语言',
        group: 'app',
        icon: 'lang',
        run: () => setLocale((prev) => (prev === 'en' ? 'zh' : 'en')),
      },
    ];
  }, [locale, creditBalanceLabel, handleOpenPricing]);

  const filteredCommands = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    if (!q) return commandActions;
    return commandActions.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.hint.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q)
    );
  }, [commandActions, cmdQuery]);

  // Global ⌘K / Ctrl+K and Escape shortcuts
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented||document.querySelector('dialog[open]')) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCmdOpen((prev) => {
          const next = !prev;
          if (next) {
            setCmdQuery('');
            setCmdIndex(0);
            setAccountMenuOpen(false);
          }
          return next;
        });
        return;
      }

      if (event.key === 'Escape') {
        if (cmdOpen) {
          event.preventDefault();
          setCmdOpen(false);
        } else if (accountMenuOpen) {
          event.preventDefault();
          setAccountMenuOpen(false);
        } else if (openSheet !== 'editor') {
          event.preventDefault();
          setOpenSheet('editor');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cmdOpen, accountMenuOpen, openSheet]);

  useEffect(() => {
    if (cmdOpen) {
      const timer = window.setTimeout(() => cmdInputRef.current?.focus(), 10);
      return () => window.clearTimeout(timer);
    }
  }, [cmdOpen]);

  useEffect(() => {
    setCmdIndex(0);
  }, [cmdQuery]);

  const executeCommand = (action: CommandAction | undefined) => {
    if (!action) return;
    setCmdOpen(false);
    setCmdQuery('');
    action.run();
  };

  const renderCommandIcon = (icon: CommandAction['icon']) => {
    switch (icon) {
      case 'store':
        return <Smartphone className="w-3.5 h-3.5 shrink-0" />;
      case 'templates':
        return <LayoutTemplate className="w-3.5 h-3.5 shrink-0" />;
      case 'import':
        return <FolderGit2 className="w-3.5 h-3.5 shrink-0" />;
      case 'mcp':
        return <ShieldCheck className="w-3.5 h-3.5 shrink-0" />;
      case 'pricing':
        return <CreditCard className="w-3.5 h-3.5 shrink-0" />;
      case 'lang':
        return <Globe className="w-3.5 h-3.5 shrink-0" />;
    }
  };

  const commandPaletteModal = cmdOpen ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={locale === 'zh' ? '快捷命令面板' : 'Command Palette'}
      className="fixed inset-0 z-[60] bg-[var(--lc-dark-bg)]/50 backdrop-blur-[2px] flex items-start justify-center pt-[14vh] px-4"
      onClick={() => setCmdOpen(false)}
    >
      <div
        className="w-full max-w-[520px] rounded-2xl bg-[var(--lc-studio-surface)] border border-[var(--lc-studio-border)] shadow-2xl overflow-hidden animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-12 px-4 border-b border-[var(--lc-studio-border)] flex items-center gap-2.5">
          <Search
            className="w-4 h-4 text-[var(--lc-studio-muted)] shrink-0"
            aria-hidden="true"
          />
          <input
            ref={cmdInputRef}
            type="text"
            value={cmdQuery}
            onChange={(e) => setCmdQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setCmdIndex((prev) =>
                  filteredCommands.length === 0
                    ? 0
                    : (prev + 1) % filteredCommands.length
                );
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setCmdIndex((prev) =>
                  filteredCommands.length === 0
                    ? 0
                    : (prev - 1 + filteredCommands.length) % filteredCommands.length
                );
              } else if (e.key === 'Enter') {
                e.preventDefault();
                executeCommand(filteredCommands[cmdIndex]);
              }
            }}
            placeholder={
              locale === 'zh'
                ? '跳转商店、模板库、导入、MCP 或语言…'
                : 'Jump to store, templates, import, MCP, pricing, or language…'
            }
            className="flex-1 bg-transparent text-sm text-[var(--lc-studio-ink)] placeholder:text-[var(--lc-studio-muted)] focus:outline-none"
          />
          <kbd className="px-1.5 py-0.5 rounded bg-[var(--lc-studio-surface-2)] border border-[var(--lc-studio-border)] text-[10px] font-mono text-[var(--lc-studio-muted)]">
            ESC
          </kbd>
        </div>

        <div className="max-h-[340px] overflow-y-auto p-2 space-y-0.5">
          {filteredCommands.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--lc-studio-muted)]">
              {locale === 'zh' ? '没有匹配的快捷命令' : 'No matching commands'}
            </div>
          ) : (
            filteredCommands.map((action, idx) => {
              const active = idx === cmdIndex;
              return (
                <button
                  key={action.id}
                  type="button"
                  onMouseEnter={() => setCmdIndex(idx)}
                  onClick={() => executeCommand(action)}
                  className={`w-full h-10 px-3 rounded-xl text-left flex items-center justify-between gap-3 transition-colors ${
                    active
                      ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)]'
                      : 'text-[var(--lc-studio-ink)] hover:bg-[var(--lc-studio-surface-2)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 text-xs font-medium min-w-0 truncate">
                    <span className={active ? 'opacity-90' : 'text-[var(--lc-studio-muted)]'}>
                      {renderCommandIcon(action.icon)}
                    </span>
                    <span className="truncate">{action.label}</span>
                  </span>
                  <span
                    className={`text-[11px] font-mono tabular-nums shrink-0 ${
                      active ? 'opacity-75' : 'text-[var(--lc-studio-muted)]'
                    }`}
                  >
                    {action.hint}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-[var(--lc-studio-border)] bg-[var(--lc-studio-bg)] flex items-center justify-between text-[11px] text-[var(--lc-studio-muted)]">
          <span>{locale === 'zh' ? '↑↓ 选择 · Enter 执行' : '↑↓ Navigate · Enter to run'}</span>
          <span className="font-mono">⌘K / Ctrl+K</span>
        </div>
      </div>
    </div>
  ) : null;

  const authDialogs = (
    <>
      <LoginModal
        open={activeAuthDialog === 'login'}
        locale={locale}
        onClose={() => setActiveAuthDialog('none')}
        onSuccess={handleAuthSuccess}
        onSwitchToRegister={() => setActiveAuthDialog('register')}
        onSwitchToResetPassword={() => setActiveAuthDialog('reset')}
      />
      <RegisterModal
        open={activeAuthDialog === 'register'}
        locale={locale}
        onClose={() => setActiveAuthDialog('none')}
        onSuccess={handleAuthSuccess}
        onSwitchToLogin={() => setActiveAuthDialog('login')}
      />
      <ResetPasswordModal
        open={activeAuthDialog === 'reset'}
        locale={locale}
        onClose={() => setActiveAuthDialog('none')}
        onSuccess={handleAuthSuccess}
        onBackToLogin={() => setActiveAuthDialog('login')}
      />
      <ChangePasswordModal
        open={activeAuthDialog === 'changePassword'}
        locale={locale}
        user={user}
        onClose={() => setActiveAuthDialog('none')}
        onSuccess={handlePasswordUpdated}
      />
    </>
  );

  if (surface === 'studio' && !hydrated) return <div className="h-dvh grid place-items-center bg-white text-slate-700">{locale === 'zh' ? '正在打开工作台…' : 'Opening studio…'}</div>;
  if (surface === 'landing') {
    return (
      <>
        <LandingPage
          user={user}
          authLoading={authLoading}
          authError={authError}
          locale={locale}
          returning={hydrated && projects.length > 0}
          onNew={handleCreateBlankProject}
          onUseFrame={handleCreateFromFrame} onStyle={chooseStyle}
          onToggleLocale={() => setLocale((prev) => (prev === 'en' ? 'zh' : 'en'))}
          onGoogleSignIn={() => openSignInModal(true)}
          onRegister={() => openRegisterModal(true)}
          onPricingSignIn={() => openSignInModal(false)}
          onEnterStudio={handleEnterStudio}
          onOpenMcp={() => {
            setSurface('studio');
            setHubTab('mcp');
            setOpenSheet('mcp');
          }}
          onBrowseTemplates={handleBrowseTemplates}
          onDismissError={() => setAuthError('')}
        />
        {commandPaletteModal}
        {authDialogs}
      </>
    );
  }

  return (
    <div className="lc-studio-theme h-dvh w-screen overflow-hidden bg-[var(--lc-studio-bg)] text-[var(--lc-studio-ink)] flex">
      {/* ============================================================
          Project navigation
      ============================================================ */}
      <aside
        className={`hidden md:flex flex-col shrink-0 bg-[var(--lc-studio-surface)] border-r border-[var(--lc-studio-border)] transition-[width] duration-200 ${
          railCollapsed ? 'w-[60px]' : 'w-[192px] xl:w-[212px]'
        }`}
      >
        <div className="h-[58px] px-3 border-b border-[var(--lc-studio-border)] flex items-center justify-between gap-2">
          {!railCollapsed && (
            <button
              type="button"
              onClick={() => {
                setOpenSheet('editor');
                setSurface('landing');
              }}
              className="hover:opacity-80 transition-opacity"
            >
              <img src="/logo.svg" alt="LaunchCraft" width="126" height="24" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setRailCollapsed((prev) => !prev)}
            aria-label={railCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="w-8 h-8 rounded-lg text-[var(--lc-studio-muted)] hover:text-[var(--lc-studio-ink)] hover:bg-[var(--lc-studio-surface-2)] inline-flex items-center justify-center transition-colors mx-auto md:mx-0"
          >
            {railCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        <nav className="p-2 space-y-1">
          {(
            [
              {
                id: 'templates' as StudioSheet,
                label: locale === 'zh' ? '风格库' : 'Styles',
                icon: LayoutTemplate,
                badge: null,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = openSheet === item.id || (openSheet==='references'&&item.id==='templates');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setOpenSheet(item.id)}
                title={item.label} aria-current={active ? "page" : undefined}
                className={`w-full h-9 px-2.5 rounded-xl text-xs font-medium flex items-center gap-2.5 transition-colors ${
                  active
                    ? 'bg-[var(--lc-studio-surface-2)] text-[var(--lc-studio-ink)] font-semibold'
                    : 'text-[var(--lc-studio-muted)] hover:text-[var(--lc-studio-ink)] hover:bg-[var(--lc-studio-surface-2)]/60'
                } ${railCollapsed ? 'justify-center px-0' : ''}`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!railCollapsed && (
                  <>
                    <span className="flex-1 text-left truncate">{item.label}</span>
                    {item.badge && (
                      <span className="text-[10px] font-mono text-[var(--lc-studio-muted)] tabular-nums">
                        {item.badge}
                      </span>
                    )}
                  </>
                )}
              </button>
            );
          })}
        </nav>

        {!railCollapsed && (
          <div className="flex-1 min-h-0 overflow-y-auto px-2 pt-3 border-t border-[var(--lc-studio-border)] mt-2">
            <div className="px-2.5 pb-1.5 flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--lc-studio-muted)]">
                {locale === 'zh' ? '我的项目' : 'Projects'}
              </span>

            </div>
            <div className="space-y-0.5">
              <button type="button" className="mb-3 w-full h-9 px-3 inline-flex items-center gap-2 rounded-lg border border-slate-200 shadow-xs bg-white hover:bg-blue-50 text-blue-600 font-semibold text-xs" onClick={handleCreateBlankProject}>
                <Plus size={16}/>{locale === 'zh' ? '新建项目' : 'New project'}
              </button>
              {projects.length === 0 && (
                <p className="px-2.5 py-2 text-[11px] text-[var(--lc-studio-muted)]">
                  {locale === 'zh' ? '暂无项目，点击上方新建' : 'No projects yet'}
                </p>
              )}
              {projects.map((p) => {
                const isActive = p.id === activeProject.id && openSheet === 'editor';
                return (
                  <div
                    key={p.id}
                    className={`project-item group flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-xs transition-colors ${
                      isActive
                        ? 'bg-[var(--lc-studio-surface-2)] text-[var(--lc-studio-ink)] font-medium'
                        : 'text-[var(--lc-studio-muted)] hover:text-[var(--lc-studio-ink)] hover:bg-[var(--lc-studio-surface-2)]/50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveProjectId(p.id);
                        setOpenSheet('editor');
                      }}
                      className="flex-1 text-left truncate"
                    >
                      {p.apple.iconUrl?<SafeImage src={p.apple.iconUrl} alt="" cacheWidth={96}/>:<Smartphone size={16} className="shrink-0"/>}
                      <span>{p.name}</span>
                    </button>
                    {canDeleteActive && isActive && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteActiveProject()}
                        disabled={deleting} aria-label={locale === 'zh' ? '删除项目' : 'Delete app'}
                        className="opacity-50 group-hover:opacity-100 focus:opacity-100 text-[var(--lc-studio-muted)] hover:text-[var(--lc-status-err)] transition-opacity"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-auto p-2 border-t border-[var(--lc-studio-border)] space-y-1.5">
          {user && <button
            type="button"
            onClick={handleOpenPricing}
            title="MCP Credits"
            className={`w-full h-9 px-2.5 rounded-xl bg-[var(--lc-studio-bg)] hover:bg-[var(--lc-studio-surface-2)] border border-[var(--lc-studio-border)] text-xs font-mono flex items-center gap-2 transition-colors ${
              railCollapsed ? 'justify-center px-0' : 'justify-between'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 text-[var(--lc-studio-ink)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--lc-status-ok)] shrink-0" />
              {!railCollapsed && <span>{creditBalanceLabel}</span>}
            </span>
            {!railCollapsed && (
              <span className="text-[10px] text-[var(--lc-studio-muted)]">
                {locale === 'zh' ? '充值' : 'Top up'}
              </span>
            )}
          </button>}

          {user ? (
            <div ref={accountMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((prev) => !prev)}
                className={`w-full h-9 px-2 rounded-xl hover:bg-[var(--lc-studio-surface-2)] text-xs flex items-center gap-2 transition-colors ${
                  railCollapsed ? 'justify-center px-0' : ''
                }`}
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-full bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)] text-[11px] font-bold flex items-center justify-center shrink-0">
                    {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
                  </span>
                )}
                {!railCollapsed && (
                  <>
                    <span className="flex-1 text-left truncate text-[var(--lc-studio-ink)] font-medium">
                      {user.displayName || user.email}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 text-[var(--lc-studio-muted)]" />
                  </>
                )}
              </button>

              {accountMenuOpen && (
                <div
                  role="menu"
                  className="absolute left-0 bottom-11 w-56 rounded-xl bg-[var(--lc-studio-surface)] border border-[var(--lc-studio-border-strong)] shadow-2xl p-1.5 z-50"
                >
                  <div className="px-2.5 py-2 border-b border-[var(--lc-studio-border)]">
                    <p className="text-xs font-semibold text-[var(--lc-studio-ink)] truncate">
                      {user.displayName || 'Developer'}
                    </p>
                    <p className="text-[11px] text-[var(--lc-studio-muted)] truncate">
                      {user.email}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      setHubTab('mcp');setOpenSheet('mcp');
                    }}
                    className="w-full h-8 px-2.5 mt-1 rounded-lg text-xs text-[var(--lc-studio-ink)] hover:bg-[var(--lc-studio-surface-2)] inline-flex items-center gap-2"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-[var(--lc-studio-muted)]" />
                    <span>{locale === 'zh' ? 'MCP 密钥与额度' : 'MCP Keys & Credits'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={openChangePasswordModal}
                    className="w-full h-8 px-2.5 rounded-lg text-xs text-[var(--lc-studio-ink)] hover:bg-[var(--lc-studio-surface-2)] inline-flex items-center gap-2"
                  >
                    <Lock className="w-3.5 h-3.5 text-[var(--lc-studio-muted)]" />
                    <span>
                      {user.hasPassword ? t.auth.changePasswordMenu : t.auth.setPasswordMenu}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="w-full h-8 px-2.5 rounded-lg text-xs text-[var(--lc-studio-muted)] hover:text-[var(--lc-status-err)] hover:bg-[var(--lc-studio-surface-2)] inline-flex items-center gap-2"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{locale === 'zh' ? '退出登录' : 'Sign Out'}</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className={railCollapsed ? 'space-y-1.5' : 'grid grid-cols-2 gap-1.5'}>
              <button
                type="button"
                disabled={authLoading}
                onClick={() => openSignInModal(false)}
                className="w-full h-9 px-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-slate-50 transition-opacity"
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                {!railCollapsed && <span>{authLoading ? '...' : t.nav.signIn}</span>}
              </button>
              <button
                type="button"
                disabled={authLoading}
                onClick={() => openRegisterModal(false)}
                className="w-full h-9 px-2 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-slate-800 transition-opacity"
              >
                <UserPlus className="w-3.5 h-3.5 shrink-0" />
                {!railCollapsed && <span>{t.auth.goToRegister}</span>}
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* ============================================================
          Project header
      ============================================================ */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <header className="project-header min-h-[58px] py-2 shrink-0 flex-wrap bg-[var(--lc-studio-surface)] border-b border-[var(--lc-studio-border)] px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0 max-sm:max-w-[44%]">
            <button
              type="button"
              onClick={() => openSheet !== 'editor' ? setOpenSheet(openSheet==='references'?'templates':'editor') : setSurface('landing')}
              className="md:hidden w-8 h-8 rounded-lg hover:bg-[var(--lc-studio-surface-2)] inline-flex items-center justify-center text-[var(--lc-studio-muted)]"
              aria-label="Home"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            {openSheet === 'editor' && !sampleActive ? (
              renamingProject ? (
                <input
                  type="text"
                  autoFocus
                  maxLength={80}
                  value={renameDraft}
                  aria-label={locale === 'zh' ? '项目名称' : 'Project name'}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  onBlur={commitInlineRename}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      commitInlineRename();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setRenamingProject(false);
                    }
                  }}
                  className="text-sm font-semibold tracking-tight text-[var(--lc-studio-ink)] bg-[var(--lc-studio-bg)] border border-[var(--lc-accent)] rounded-md px-2 py-0.5 min-w-[120px] max-w-[240px] focus:outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setRenameDraft(activeProject.name);
                    setRenamingProject(true);
                  }}
                  title={locale === 'zh' ? '点击重命名项目' : 'Click to rename project'}
                  className="group inline-flex items-center gap-1.5 min-w-0 max-w-full rounded-md px-1.5 py-0.5 -mx-1.5 hover:bg-[var(--lc-studio-surface-2)] transition-colors"
                >
                  <span className="text-sm font-semibold tracking-tight text-[var(--lc-studio-ink)] truncate">
                    {activeProject.name}
                  </span>
                  <Pencil className="w-3 h-3 shrink-0 text-[var(--lc-studio-muted)] opacity-0 group-hover:opacity-80 group-focus-visible:opacity-80 transition-opacity" />
                </button>
              )
            ) : (
              <span className="text-sm font-semibold tracking-tight text-[var(--lc-studio-ink)] truncate">
                {openSheet === 'editor'
                  ? locale === 'zh'
                    ? '对话工作台'
                    : 'Studio'
                  : openSheet === 'templates'
                    ? locale === 'zh'
                      ? '风格库'
                      : 'Styles'
                    : openSheet === 'references'
                      ? locale === 'zh'
                        ? '参考与拆解'
                        : 'References'
                      : openSheet === 'import'
                        ? locale === 'zh'
                          ? '项目资料'
                          : 'Project details'
                        : locale === 'zh'
                          ? 'MCP 密钥与接口'
                          : 'MCP Keys & API'}
              </span>
            )}
          </div>

          {openSheet === 'editor' && (
            <div className="max-sm:order-last max-sm:w-full max-sm:justify-center inline-flex items-center rounded-full bg-[var(--lc-studio-bg)] border border-[var(--lc-studio-border)] p-0.5">
              {(
                [
                  { id: 'apple', label: 'App Store' },
                  { id: 'google_play', label: 'Google Play' },
                  { id: 'harmonyos', label: 'AppGallery' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={platform === item.id} onClick={() => setPlatform(item.id)}
                  className={`h-7 px-2.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
                    platform === item.id
                      ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)]'
                      : 'text-[var(--lc-studio-muted)] hover:text-[var(--lc-studio-ink)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-1.5 shrink-0">
            {projects.length > 0 && (
              <details className="lc-tools md:hidden" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false}}
                onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus()}}}>
                <summary aria-label={locale==='zh'?'切换项目':'Switch project'}><Ellipsis size={18}/></summary>
                <div onClick={e=>{if((e.target as Element).closest('button'))e.currentTarget.parentElement!.removeAttribute('open')}}>
                  <div><strong>{locale==='zh'?'切换项目':'Switch project'}</strong>
                  {projects.map(item=><button key={item.id} onClick={()=>{setActiveProjectId(item.id);setOpenSheet('editor')}}>{item.name}</button>)}</div>
                </div>
              </details>
            )}
            {!sampleActive && <span role="status" className="hidden xl:inline-flex items-center gap-1.5 text-xs text-[var(--lc-studio-muted)] mr-2"><HardDrive size={14}/>
              {saveStatus === 'saving' ? (locale === 'zh' ? '保存中…' : 'Saving…') : saveStatus === 'saved' ? (locale === 'zh' ? '已保存到本机' : 'Saved locally') : '—'}
            </span>}
            {user ? (
              <>
                <button type="button" className="md:hidden text-xs text-slate-600" onClick={openChangePasswordModal}>
                  {user.hasPassword ? t.auth.changePasswordMenu : t.auth.setPasswordMenu}
                </button>
                <button type="button" className="md:hidden text-xs text-slate-600" onClick={() => void handleSignOut()}>
                  {locale === 'zh' ? '退出' : 'Sign out'}
                </button>
              </>
            ) : (
              <>
                <button type="button" className="md:hidden text-xs text-slate-600" onClick={() => openSignInModal(false)}>
                  {t.nav.signIn}
                </button>
                <button type="button" className="md:hidden text-xs font-semibold text-blue-600" onClick={() => openRegisterModal(false)}>
                  {t.auth.goToRegister}
                </button>
              </>
            )}
            <button type="button" className="md:hidden" aria-label={locale === 'zh' ? '新建项目' : 'New project'} onClick={handleCreateBlankProject}><Plus size={20}/></button>
            <button
              type="button"
              onClick={() => {
                setCmdQuery('');
                setCmdIndex(0);
                setCmdOpen(true);
              }}
              title="⌘K"
              className="hidden sm:inline-flex h-8 px-2.5 rounded-lg border border-[var(--lc-studio-border)] bg-[var(--lc-studio-bg)] hover:bg-[var(--lc-studio-surface-2)] text-[11px] font-mono text-[var(--lc-studio-muted)] hover:text-[var(--lc-studio-ink)] items-center gap-1 transition-colors"
            >
              <Command className="w-3 h-3" />
              <span>K</span>
            </button>
            <button
              type="button"
              onClick={() => setLocale((prev) => (prev === 'en' ? 'zh' : 'en'))}
              aria-label="Switch language"
              className="h-8 px-2.5 rounded-lg text-xs font-medium text-[var(--lc-studio-muted)] hover:text-[var(--lc-studio-ink)] hover:bg-[var(--lc-studio-surface-2)] inline-flex items-center gap-1 transition-colors"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{locale === 'en' ? '中文' : 'EN'}</span>
            </button>
          </div>
        </header>

        <div className="md:hidden shrink-0 bg-[var(--lc-studio-surface)] border-b border-[var(--lc-studio-border)] px-3 py-1.5 flex items-center gap-1 overflow-x-auto">
          {[
            {
              id: 'editor' as StudioSheet,
              label: sampleActive ? (locale === 'zh' ? '对话工作台' : 'Studio') : activeProject.name,
            },
            { id: 'templates' as StudioSheet, label: locale === 'zh' ? '风格库' : 'Styles' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setOpenSheet(tab.id)}
              className={`h-7 px-3 rounded-full text-xs font-medium whitespace-nowrap ${
                openSheet === tab.id || (openSheet === 'references' && tab.id === 'templates')
                  ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)]'
                  : 'text-[var(--lc-studio-muted)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {(saveStatus === 'error' || (uid && (syncError || templateError))) && <div role="alert" className="text-amber-800 text-xs p-3">
          {saveStatus === 'error' ? (locale === 'zh' ? '本地保存失败，请在离开前导出项目。' : 'Local save failed. Export before leaving.') :
          (locale === 'zh' ? '云同步失败，请保留此浏览器中的数据。' : 'Cloud sync failed. Keep your local data in this browser.')}
        </div>}
        {authError && (
          <div role="alert" className="px-4 pt-2 shrink-0">
            <div className="p-2 rounded-lg bg-[var(--lc-studio-surface)] border border-[var(--lc-studio-border)] text-xs text-[var(--lc-studio-ink)] flex items-center justify-between gap-4">
              <span>{authError}</span>
              <button type="button" onClick={() => setAuthError('')} className="text-[var(--lc-studio-muted)]">
                ×
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center text-xs font-mono text-[var(--lc-studio-muted)]">
                Loading...
              </div>
            }
          >
            {openSheet === 'editor' && (
              <StudioCanvasView key={activeProject.id} initialScreen={editorScreen}
                autoFocusChat={autoFocusProjectId === activeProject.id}
                onAutoFocusConsumed={() => setAutoFocusProjectId('')}
                project={activeProject}
                templates={allTemplates}
                platform={platform}
                locale={locale}
                strings={t.studio}
                ownerId={user?.uid}
                onCreditsUpdated={(balanceUsd) => setCreditBalanceFromApi(balanceUsd)}
                onUpdateProject={handleUpdateProject}
                onOpenTemplates={() => setOpenSheet('templates')}
                onRequireSignIn={() => openSignInModal(false)}
              />
            )}

            {openSheet === 'templates' && <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              <button className="flex items-center gap-1 text-blue-600 text-sm mb-4" onClick={()=>setOpenSheet('editor')}><ArrowLeft size={14}/>{locale==='zh'?'返回对话工作台':'Back to studio'}</button>
              <StyleLibrary zh={locale==='zh'} templates={allTemplates} current={activeProject.promoDraft?.reference?.id || activeProject.selectedTemplateId}
                choose={chooseStyle} advanced={()=>setOpenSheet('references')}/>
            </div>}
            {openSheet === 'references' && (
              <div className="flex-1 overflow-y-auto p-5 sm:p-6">
                <button className="flex items-center gap-1 text-blue-600 text-sm mb-4" onClick={()=>setOpenSheet('templates')}><ArrowLeft size={14}/>{locale==='zh'?'返回风格库':'Back to styles'}</button>
                <div className="max-w-[1360px] mx-auto">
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
                    onCreateFromTemplate={sampleActive
                      ? handleCreateFromTemplate : undefined}
                    onApplied={template=>chooseStyle(templateStyle(template))}
                  />
                </div>
              </div>
            )}

            {openSheet === 'import' && (
              <div className="flex-1 overflow-y-auto p-5 sm:p-6">
                <div className="max-w-[1200px] mx-auto">
                  <SourceIntakeView key={activeProject.id} sample={sampleActive}
                    project={activeProject}
                    projects={projects}
                    onDeleteProject={canDeleteActive ? handleDeleteActiveProject : undefined}
                    locale={locale}
                    strings={t.intake}
                    onSelectProject={(id) => {
                      setActiveProjectId(id);
                    }}
                    onCreateBlankProject={handleCreateBlankProject}
                    onUpdateProject={handleUpdateProject}
                    onGoToStudio={() => {
                      setOpenSheet('editor');
                    }}
                  />
                </div>
              </div>
            )}

            {openSheet === 'mcp' && (
              <div className="flex-1 overflow-y-auto p-5 sm:p-6">
                <div className="max-w-[1200px] mx-auto">
                  <McpAuditHubView key={hubTab} initialTab={hubTab}
                    onOpenPricing={handleOpenPricing}
                    project={activeProject}
                    validation={validationSummary}
                    user={user}
                    locale={locale}
                    strings={t.mcp}
                    onGoogleSignIn={() => openSignInModal(false)}
                    onUpdateProject={handleUpdateProject}
                  />
                </div>
              </div>
            )}
          </Suspense>
        </div>
      </div>

      {commandPaletteModal}
      {authDialogs}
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
