import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  ArrowLeft,
  ChevronDown,
  Command,
  CreditCard,
  FolderGit2,
  Globe,
  KeyRound,
  LayoutTemplate,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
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
  loadStoredProjects,
  loadStoredTemplates,
  saveStoredProjects,
  saveStoredTemplates,
} from './utils/assetStorage';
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

const SourceIntakeView = lazy(() =>
  import('./components/SourceIntakeView').then((m) => ({ default: m.SourceIntakeView }))
);
const StudioCanvasView = lazy(() =>
  import('./components/StudioCanvasView').then((m) => ({ default: m.StudioCanvasView }))
);
const TemplateStudioView = lazy(() =>
  import('./components/TemplateStudioView').then((m) => ({ default: m.TemplateStudioView }))
);
const McpAuditHubView = lazy(() =>
  import('./components/McpAuditHubView').then((m) => ({ default: m.McpAuditHubView }))
);

type AppSurface = 'landing' | 'studio';
type StudioSheet = null | 'templates' | 'import' | 'mcp';

interface CommandAction {
  id: string;
  label: string;
  hint: string;
  keywords: string;
  group: 'store' | 'workspace' | 'app';
  icon: 'store' | 'templates' | 'import' | 'mcp' | 'pricing' | 'lang';
  run: () => void;
}

const GoogleMiniIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="w-3.5 h-3.5 shrink-0">
    <path
      fill="currentColor"
      d="M21.35 11.1H12v2.92h5.35c-.24 1.48-1.67 4.34-5.35 4.34-3.22 0-5.85-2.67-5.85-5.96S8.78 6.44 12 6.44c1.84 0 3.07.78 3.77 1.45l2.57-2.48C16.69 3.88 14.55 3 12 3 6.98 3 2.9 7.03 2.9 12s4.08 9 9.1 9c5.25 0 8.73-3.69 8.73-8.89 0-.6-.06-1.01-.15-1.01z"
    />
  </svg>
);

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

function createInitialDemoProjects(): ListingProject[] {
  return [createDemoScrewOutProject('guest'), createDemoFocusCraftProject('guest')];
}

function StudioApp() {
  const [surface, setSurface] = useState<AppSurface>('landing');
  const [locale, setLocale] = useState<Locale>('en');
  const [platform, setPlatform] = useState<PlatformId>('apple');
  const [openSheet, setOpenSheet] = useState<StudioSheet>(null);
  const [activePlan, setActivePlan] = useState<PlanId | null>(null);
  const [storeRegion, setStoreRegion] = useState<StoreRegion>(() => loadLocalRegion());
  const [curatedListings, setCuratedListings] = useState<
    Record<string, RealStoreListingSnapshot>
  >({});
  const [catalogTemplates, setCatalogTemplates] = useState<StoreTemplate[]>([]);
  const [hydratingStore, setHydratingStore] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  // Live MCP credit balance + account popover state
  const [creditBalanceUsd, setCreditBalanceUsd] = useState<string>('$1.00');
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [railCollapsed, setRailCollapsed] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  // Command Palette (⌘K / Ctrl+K) state
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [cmdIndex, setCmdIndex] = useState(0);
  const cmdInputRef = useRef<HTMLInputElement | null>(null);

  const [projects, setProjects] = useState<ListingProject[]>(() =>
    createInitialDemoProjects()
  );
  const [activeProjectId, setActiveProjectId] = useState<string>('proj_screwout_v2');
  const [customTemplates, setCustomTemplates] = useState<StoreTemplate[]>([]);
  const storageHydratedRef = useRef(false);

  const t = DICTIONARY[locale];

  // Hydrate projects & custom templates asynchronously from IndexedDB (with localStorage migration)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [storedProjects, storedTemplates] = await Promise.all([
        loadStoredProjects(createInitialDemoProjects()),
        loadStoredTemplates([]),
      ]);
      if (cancelled) return;
      if (storedProjects.length > 0) {
        setProjects(storedProjects);
        setActiveProjectId((prev) =>
          storedProjects.some((p) => p.id === prev) ? prev : storedProjects[0].id
        );
      }
      if (storedTemplates.length > 0) {
        setCustomTemplates(storedTemplates);
      }
      storageHydratedRef.current = true;
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist projects & custom templates asynchronously to IndexedDB
  useEffect(() => {
    if (!storageHydratedRef.current) return;
    void saveStoredProjects(projects);
  }, [projects]);

  useEffect(() => {
    if (!storageHydratedRef.current) return;
    void saveStoredTemplates(customTemplates);
  }, [customTemplates]);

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

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setActivePlan(null);
        setCreditBalanceUsd('$1.00');
        setAccountMenuOpen(false);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const uid = user?.uid;

  // Fetch live MCP credit balance when signed in
  useEffect(() => {
    if (!authReady || !uid) return;
    let cancelled = false;
    (async () => {
      try {
        const resp = await fetch(
          `/api/mcp/keys/me?ownerId=${encodeURIComponent(uid)}`
        );
        if (!resp.ok) return;
        const data = (await resp.json()) as {
          welcomeBonusUsd?: string;
          credits?: { balanceUsd?: string };
        };
        if (cancelled) return;
        const nextBalance = data.credits?.balanceUsd || data.welcomeBonusUsd || '$1.00';
        setCreditBalanceUsd(nextBalance);
      } catch {
        // retain default balance on offline / transient error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authReady, uid, openSheet]);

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

  const handleBrowseTemplates = useCallback(() => {
    setSurface('studio');
    setOpenSheet('templates');
  }, []);

  const handleOpenPricing = useCallback(() => {
    setOpenSheet(null);
    setSurface('landing');
    window.setTimeout(() => {
      document.getElementById('pricing')?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  }, []);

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
    setAccountMenuOpen(false);
    await signOutUser();
    setOpenSheet(null);
    setActivePlan(null);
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
          setOpenSheet(null);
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
          setOpenSheet(null);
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
          setOpenSheet(null);
        },
      },
      {
        id: 'open-templates',
        label: isZh ? '打开模板库 (253+ 真实应用)' : 'Open Template Library (253+ Real Apps)',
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
        id: 'open-import',
        label: isZh ? '打开源码与素材导入' : 'Open Source & Asset Import',
        hint: isZh ? '导入' : 'Import',
        keywords: 'import source github repo zip 导入',
        group: 'workspace',
        icon: 'import',
        run: () => {
          setSurface('studio');
          setOpenSheet('import');
        },
      },
      {
        id: 'open-mcp',
        label: isZh ? '打开 MCP 密钥与合规体检中心' : 'Open MCP Keys & Audit Hub',
        hint: creditBalanceUsd,
        keywords: 'mcp api key audit credits compliance 密钥 体检',
        group: 'workspace',
        icon: 'mcp',
        run: () => {
          setSurface('studio');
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
  }, [locale, creditBalanceUsd, handleOpenPricing]);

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
        } else if (openSheet) {
          event.preventDefault();
          setOpenSheet(null);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cmdOpen, accountMenuOpen, openSheet]);

  useEffect(() => {
    if (cmdOpen) {
      window.setTimeout(() => cmdInputRef.current?.focus(), 10);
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

  if (surface === 'landing') {
    return (
      <>
        <LandingPage
          user={user}
          authLoading={authLoading}
          authError={authError}
          locale={locale}
          activePlan={activePlan}
          templates={allTemplates}
          pricingStrings={t.pricing}
          onToggleLocale={() => setLocale((prev) => (prev === 'en' ? 'zh' : 'en'))}
          onGoogleSignIn={() => void handleGoogleSignIn(true)}
          onEnterStudio={handleEnterStudio}
          onBrowseTemplates={handleBrowseTemplates}
          onSelectPlan={setActivePlan}
          onDismissError={() => setAuthError('')}
        />
        {commandPaletteModal}
      </>
    );
  }

  return (
    <div className="lc-studio-theme h-screen w-screen overflow-hidden bg-[var(--lc-studio-bg)] text-[var(--lc-studio-ink)] flex">
      {/* ============================================================
          LEFT OBSIDIAN RAIL (Suno / Jimeng Native App Architecture)
      ============================================================ */}
      <aside
        className={`hidden md:flex flex-col shrink-0 bg-[var(--lc-studio-surface)] border-r border-[var(--lc-studio-border)] transition-[width] duration-200 ${
          railCollapsed ? 'w-[60px]' : 'w-[210px]'
        }`}
      >
        <div className="h-[52px] px-3 border-b border-[var(--lc-studio-border)] flex items-center justify-between gap-2">
          {!railCollapsed && (
            <button
              type="button"
              onClick={() => {
                setOpenSheet(null);
                setSurface('landing');
              }}
              className="text-sm font-bold tracking-tight font-display text-[var(--lc-studio-ink)] hover:opacity-80 transition-opacity truncate"
            >
              LaunchCraft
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
                id: null as StudioSheet,
                label: locale === 'zh' ? '工作台' : 'Studio',
                icon: Sparkles,
                badge: null,
              },
              {
                id: 'templates' as StudioSheet,
                label: locale === 'zh' ? '模板库' : 'Templates',
                icon: LayoutTemplate,
                badge: `${allTemplates.length}`,
              },
              {
                id: 'import' as StudioSheet,
                label: locale === 'zh' ? '应用与导入' : 'Apps & Import',
                icon: FolderGit2,
                badge: null,
              },
              {
                id: 'mcp' as StudioSheet,
                label: locale === 'zh' ? '合规 & MCP' : 'Launch & MCP',
                icon: ShieldCheck,
                badge: validationSummary.readyToSubmit ? 'GO' : `${validationSummary.failCount}`,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = openSheet === item.id;
            return (
              <button
                key={item.id ?? 'studio'}
                type="button"
                onClick={() => setOpenSheet(item.id)}
                title={item.label}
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
                {locale === 'zh' ? '我的应用' : 'Workspaces'}
              </span>
              <button
                type="button"
                onClick={handleCreateBlankProject}
                title={locale === 'zh' ? '新建应用' : 'New App'}
                className="w-5 h-5 rounded-md text-[var(--lc-studio-muted)] hover:text-[var(--lc-studio-ink)] hover:bg-[var(--lc-studio-surface-2)] inline-flex items-center justify-center"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="space-y-0.5">
              {projects.map((p) => {
                const isActive = p.id === activeProject.id;
                return (
                  <div
                    key={p.id}
                    className={`group flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-xs transition-colors ${
                      isActive
                        ? 'bg-[var(--lc-studio-surface-2)] text-[var(--lc-studio-ink)] font-medium'
                        : 'text-[var(--lc-studio-muted)] hover:text-[var(--lc-studio-ink)] hover:bg-[var(--lc-studio-surface-2)]/50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveProjectId(p.id);
                        setOpenSheet(null);
                      }}
                      className="flex-1 text-left truncate"
                    >
                      {p.name}
                    </button>
                    {projects.length > 1 && isActive && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteActiveProject()}
                        aria-label="Delete app"
                        className="opacity-0 group-hover:opacity-100 text-[var(--lc-studio-muted)] hover:text-[var(--lc-status-err)] transition-opacity"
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
          <button
            type="button"
            onClick={() => setOpenSheet('mcp')}
            title="MCP Credits"
            className={`w-full h-9 px-2.5 rounded-xl bg-[var(--lc-studio-bg)] hover:bg-[var(--lc-studio-surface-2)] border border-[var(--lc-studio-border)] text-xs font-mono flex items-center gap-2 transition-colors ${
              railCollapsed ? 'justify-center px-0' : 'justify-between'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 text-[var(--lc-studio-ink)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--lc-status-ok)] shrink-0" />
              {!railCollapsed && <span>{creditBalanceUsd}</span>}
            </span>
            {!railCollapsed && (
              <span className="text-[10px] text-[var(--lc-studio-muted)]">
                {locale === 'zh' ? '充值' : 'Top up'}
              </span>
            )}
          </button>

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
                      setOpenSheet('mcp');
                    }}
                    className="w-full h-8 px-2.5 mt-1 rounded-lg text-xs text-[var(--lc-studio-ink)] hover:bg-[var(--lc-studio-surface-2)] inline-flex items-center gap-2"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-[var(--lc-studio-muted)]" />
                    <span>{locale === 'zh' ? 'MCP 密钥与额度' : 'MCP Keys & Credits'}</span>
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
            <button
              type="button"
              disabled={authLoading}
              onClick={() => void handleGoogleSignIn(false)}
              className="w-full h-9 px-2.5 rounded-xl bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity"
            >
              <GoogleMiniIcon />
              {!railCollapsed && <span>{authLoading ? '...' : t.nav.signIn}</span>}
            </button>
          )}
        </div>
      </aside>

      {/* ============================================================
          RIGHT MAIN AREA: 52px Minimal Top Bar + Full-Viewport Stage
      ============================================================ */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <header className="h-[52px] shrink-0 bg-[var(--lc-studio-surface)] border-b border-[var(--lc-studio-border)] px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setSurface('landing')}
              className="md:hidden w-8 h-8 rounded-lg hover:bg-[var(--lc-studio-surface-2)] inline-flex items-center justify-center text-[var(--lc-studio-muted)]"
              aria-label="Home"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <span className="text-sm font-semibold tracking-tight text-[var(--lc-studio-ink)] truncate">
              {openSheet === null
                ? activeProject.name
                : openSheet === 'templates'
                  ? locale === 'zh'
                    ? '253+ 真实商店模板'
                    : '253+ Store Templates'
                  : openSheet === 'import'
                    ? locale === 'zh'
                      ? '应用与导入'
                      : 'Apps & Import'
                    : locale === 'zh'
                      ? '合规审计 & MCP'
                      : 'Launch & MCP'}
            </span>
          </div>

          {openSheet === null && (
            <div className="inline-flex items-center rounded-full bg-[var(--lc-studio-bg)] border border-[var(--lc-studio-border)] p-0.5">
              {(
                [
                  { id: 'apple', label: 'App Store' },
                  { id: 'google_play', label: 'Google Play' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPlatform(item.id)}
                  className={`h-7 px-3.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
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
          {(
            [
              { id: null as StudioSheet, label: 'Studio' },
              { id: 'templates' as StudioSheet, label: 'Templates' },
              { id: 'import' as StudioSheet, label: 'Apps' },
              { id: 'mcp' as StudioSheet, label: 'Launch' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id ?? 'studio'}
              type="button"
              onClick={() => setOpenSheet(tab.id)}
              className={`h-7 px-3 rounded-full text-xs font-medium whitespace-nowrap ${
                openSheet === tab.id
                  ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)]'
                  : 'text-[var(--lc-studio-muted)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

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
            {openSheet === null && (
              <StudioCanvasView
                project={activeProject}
                templates={allTemplates}
                platform={platform}
                locale={locale}
                strings={t.studio}
                ownerId={user?.uid}
                onCreditsUpdated={(balanceUsd) => setCreditBalanceUsd(balanceUsd)}
                onUpdateProject={handleUpdateProject}
                onOpenTemplates={() => setOpenSheet('templates')}
              />
            )}

            {openSheet === 'templates' && (
              <div className="flex-1 overflow-y-auto p-5 sm:p-6">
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
                    onApplied={() => setOpenSheet(null)}
                  />
                </div>
              </div>
            )}

            {openSheet === 'import' && (
              <div className="flex-1 overflow-y-auto p-5 sm:p-6">
                <div className="max-w-[1200px] mx-auto">
                  <SourceIntakeView
                    project={activeProject}
                    projects={projects}
                    locale={locale}
                    strings={t.intake}
                    onSelectProject={(id) => {
                      setActiveProjectId(id);
                      setOpenSheet(null);
                    }}
                    onCreateBlankProject={handleCreateBlankProject}
                    onUpdateProject={handleUpdateProject}
                    onGoToStudio={() => setOpenSheet(null)}
                  />
                </div>
              </div>
            )}

            {openSheet === 'mcp' && (
              <div className="flex-1 overflow-y-auto p-5 sm:p-6">
                <div className="max-w-[1200px] mx-auto">
                  <McpAuditHubView
                    project={activeProject}
                    validation={validationSummary}
                    user={user}
                    locale={locale}
                    strings={t.mcp}
                    onGoogleSignIn={() => void handleGoogleSignIn(false)}
                    onUpdateProject={handleUpdateProject}
                  />
                </div>
              </div>
            )}
          </Suspense>
        </div>
      </div>

      {commandPaletteModal}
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
