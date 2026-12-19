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
  Plus,
  Search,
  ShieldCheck,
  Smartphone,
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
          templates={hydratedCuratedTemplates}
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
    <div className="min-h-screen bg-[var(--lc-studio-bg)] text-[var(--lc-studio-ink)] flex flex-col">
      {/* Monochrome Studio Bar: Back + Project (Left) | Platform (Center) | Tools + Credit + Account (Right) */}
      <header className="sticky top-0 z-30 h-14 bg-[var(--lc-studio-surface)] border-b border-[var(--lc-studio-border)] px-3 sm:px-4 flex items-center justify-between gap-2.5">
        {/* Left: Back to Landing + Project Selector */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              setOpenSheet(null);
              setAccountMenuOpen(false);
              setSurface('landing');
            }}
            aria-label={locale === 'zh' ? '返回首页' : 'Back to Home'}
            className="h-8 px-2 rounded-lg text-xs font-medium text-[var(--lc-studio-muted)] hover:text-[var(--lc-studio-ink)] hover:bg-[var(--lc-studio-surface-2)] inline-flex items-center gap-1.5 transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline font-display font-bold text-[var(--lc-studio-ink)]">
              LaunchCraft
            </span>
          </button>

          <span
            className="text-[var(--lc-studio-border)] hidden sm:inline select-none"
            aria-hidden="true"
          >
            /
          </span>

          <select
            aria-label="Project Switcher"
            value={activeProject.id}
            onChange={(e) => setActiveProjectId(e.target.value)}
            className="h-8 max-w-[140px] sm:max-w-[180px] px-2 text-xs font-semibold bg-[var(--lc-studio-bg)] hover:bg-[var(--lc-studio-surface-2)] border border-[var(--lc-studio-border)] rounded-lg text-[var(--lc-studio-ink)] focus:outline-none focus:border-[var(--lc-accent)] truncate transition-colors"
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
            className="h-8 w-8 rounded-lg border border-[var(--lc-studio-border)] bg-[var(--lc-studio-surface)] hover:bg-[var(--lc-studio-surface-2)] text-[var(--lc-studio-muted)] hover:text-[var(--lc-studio-ink)] inline-flex items-center justify-center shrink-0 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          {projects.length > 1 && (
            <button
              type="button"
              onClick={() => void handleDeleteActiveProject()}
              title={locale === 'zh' ? '删除当前项目' : 'Delete Current App'}
              aria-label={locale === 'zh' ? '删除当前项目' : 'Delete Current App'}
              className="h-8 w-8 rounded-lg border border-[var(--lc-studio-border)] bg-[var(--lc-studio-surface)] hover:bg-[var(--lc-studio-surface-2)] text-[var(--lc-studio-muted)] hover:text-[var(--lc-status-err)] inline-flex items-center justify-center shrink-0 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Center: 3-Platform Direct Switch */}
        <div className="hidden md:inline-flex items-center rounded-xl bg-[var(--lc-studio-surface-2)] border border-[var(--lc-studio-border)] p-0.5 shrink-0">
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
              className={`h-7 px-2.5 lg:px-3 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                platform === item.id
                  ? 'bg-[var(--lc-studio-surface)] text-[var(--lc-studio-ink)] shadow-xs'
                  : 'text-[var(--lc-studio-muted)] hover:text-[var(--lc-studio-ink)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Right: Tool Triggers (clear at lg 1024px+) + Credit Pill + ⌘K + Lang + Account Popover */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setOpenSheet((s) => (s === 'import' ? null : 'import'))}
            className={`h-8 px-2 lg:px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              openSheet === 'import'
                ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)]'
                : 'text-[var(--lc-studio-muted)] hover:bg-[var(--lc-studio-surface-2)] hover:text-[var(--lc-studio-ink)]'
            }`}
          >
            <FolderGit2 className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline">{t.nav.import}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setOpenSheet((s) => (s === 'templates' ? null : 'templates'))
            }
            className={`h-8 px-2 lg:px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              openSheet === 'templates'
                ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)]'
                : 'text-[var(--lc-studio-muted)] hover:bg-[var(--lc-studio-surface-2)] hover:text-[var(--lc-studio-ink)]'
            }`}
          >
            <LayoutTemplate className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline">{t.nav.templates}</span>
          </button>

          <button
            type="button"
            onClick={() => setOpenSheet((s) => (s === 'mcp' ? null : 'mcp'))}
            className={`h-8 px-2 lg:px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              openSheet === 'mcp'
                ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)]'
                : 'text-[var(--lc-studio-muted)] hover:bg-[var(--lc-studio-surface-2)] hover:text-[var(--lc-studio-ink)]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline">MCP</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold inline-flex items-center gap-1 tabular-nums ${
                openSheet === 'mcp'
                  ? 'bg-[var(--lc-accent-contrast)]/15 text-[var(--lc-accent-contrast)]'
                  : 'bg-[var(--lc-studio-surface-2)] text-[var(--lc-studio-ink)]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  validationSummary.readyToSubmit
                    ? 'bg-[var(--lc-status-ok)]'
                    : 'bg-[var(--lc-status-err)]'
                }`}
                aria-hidden="true"
              />
              {validationSummary.readyToSubmit ? 'GO' : `${validationSummary.failCount}`}
            </span>
          </button>

          {/* Compact Monochrome Credit Pill */}
          <button
            type="button"
            onClick={() => setOpenSheet('mcp')}
            title={
              locale === 'zh'
                ? 'MCP 可用余额（点击查看密钥与账单）'
                : 'MCP Credit Balance (open MCP Hub)'
            }
            className="hidden sm:inline-flex h-8 px-2 rounded-lg bg-[var(--lc-studio-surface-2)] hover:bg-[var(--lc-accent-subtle-bg)] border border-[var(--lc-studio-border)] text-[11px] font-mono font-semibold tabular-nums text-[var(--lc-studio-ink)] items-center gap-1.5 transition-colors shrink-0"
          >
            <span
              className="w-1.5 h-1.5 rounded-full bg-[var(--lc-status-ok)] shrink-0"
              aria-hidden="true"
            />
            <span>{creditBalanceUsd}</span>
          </button>

          {/* ⌘K Command Palette Trigger */}
          <button
            type="button"
            onClick={() => {
              setCmdQuery('');
              setCmdIndex(0);
              setCmdOpen(true);
            }}
            aria-label={locale === 'zh' ? '打开命令面板 (⌘K)' : 'Open Command Palette (⌘K)'}
            title="⌘K / Ctrl+K"
            className="hidden xl:inline-flex h-8 px-2 rounded-lg border border-[var(--lc-studio-border)] bg-[var(--lc-studio-surface)] hover:bg-[var(--lc-studio-surface-2)] text-[11px] font-mono text-[var(--lc-studio-muted)] hover:text-[var(--lc-studio-ink)] items-center gap-1 transition-colors shrink-0"
          >
            <Command className="w-3 h-3" />
            <span>K</span>
          </button>

          <button
            type="button"
            onClick={() => setLocale((prev) => (prev === 'en' ? 'zh' : 'en'))}
            aria-label="Switch language"
            className="h-8 px-2 rounded-lg text-xs font-medium text-[var(--lc-studio-muted)] hover:text-[var(--lc-studio-ink)] hover:bg-[var(--lc-studio-surface-2)] inline-flex items-center gap-1 transition-colors"
          >
            <Globe className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{locale === 'en' ? '中文' : 'EN'}</span>
          </button>

          {user ? (
            <div ref={accountMenuRef} className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={accountMenuOpen}
                aria-label={locale === 'zh' ? '账户菜单' : 'Account menu'}
                onClick={() => setAccountMenuOpen((prev) => !prev)}
                className="h-8 pl-1 pr-2 text-xs font-medium text-[var(--lc-studio-ink)] bg-[var(--lc-studio-surface-2)] hover:bg-[var(--lc-accent-subtle-bg)] border border-[var(--lc-studio-border)] rounded-lg inline-flex items-center gap-1.5 transition-colors"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-full bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)] text-[11px] font-bold flex items-center justify-center">
                    {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
                  </span>
                )}
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[var(--lc-studio-muted)] transition-transform ${
                    accountMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {accountMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-64 rounded-xl bg-[var(--lc-studio-surface)] border border-[var(--lc-studio-border)] shadow-xl p-2 z-50 animate-fade-up"
                >
                  <div className="px-2.5 py-2 border-b border-[var(--lc-studio-border)]">
                    <p className="text-xs font-semibold text-[var(--lc-studio-ink)] truncate">
                      {user.displayName || (locale === 'zh' ? '已登录开发者' : 'Signed-in Developer')}
                    </p>
                    {user.email && (
                      <p className="text-[11px] text-[var(--lc-studio-muted)] truncate mt-0.5">
                        {user.email}
                      </p>
                    )}
                    <div className="mt-2 pt-2 border-t border-[var(--lc-studio-border)] flex items-center justify-between text-[11px]">
                      <span className="text-[var(--lc-studio-muted)]">
                        {locale === 'zh' ? 'MCP 额度余额' : 'MCP Credit Balance'}
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-[var(--lc-studio-ink)] inline-flex items-center gap-1.5">
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-[var(--lc-status-ok)]"
                          aria-hidden="true"
                        />
                        {creditBalanceUsd}
                      </span>
                    </div>
                  </div>

                  <div className="pt-1.5 space-y-0.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        setOpenSheet('mcp');
                      }}
                      className="w-full h-8 px-2.5 rounded-lg text-xs font-medium text-[var(--lc-studio-ink)] hover:bg-[var(--lc-studio-surface-2)] inline-flex items-center gap-2 transition-colors"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-[var(--lc-studio-muted)]" />
                      <span>{locale === 'zh' ? 'MCP 密钥与额度' : 'MCP Keys & Credits'}</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleSignOut()}
                      className="w-full h-8 px-2.5 rounded-lg text-xs font-medium text-[var(--lc-studio-muted)] hover:text-[var(--lc-status-err)] hover:bg-[var(--lc-studio-surface-2)] inline-flex items-center gap-2 transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{locale === 'zh' ? '退出登录' : 'Sign Out'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              disabled={authLoading}
              onClick={() => void handleGoogleSignIn(false)}
              className="h-8 px-3 text-xs font-semibold text-[var(--lc-studio-ink)] bg-[var(--lc-studio-surface)] hover:bg-[var(--lc-studio-surface-2)] border border-[var(--lc-studio-border)] rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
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
      <div className="md:hidden bg-[var(--lc-studio-surface)] border-b border-[var(--lc-studio-border)] px-3 py-2 flex items-center justify-center">
        <div className="inline-flex items-center rounded-lg bg-[var(--lc-studio-surface-2)] border border-[var(--lc-studio-border)] p-0.5 w-full max-w-xs">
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
              className={`flex-1 h-7 rounded-md text-xs font-semibold transition-colors ${
                platform === item.id
                  ? 'bg-[var(--lc-studio-surface)] text-[var(--lc-studio-ink)] shadow-xs'
                  : 'text-[var(--lc-studio-muted)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {authError && (
        <div role="alert" className="px-4 pt-3">
          <div className="p-2.5 rounded-lg bg-[var(--lc-studio-surface)] border border-[var(--lc-studio-border)] text-xs text-[var(--lc-studio-ink)] flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-2">
              <span
                className="w-1.5 h-1.5 rounded-full bg-[var(--lc-status-warn)] shrink-0"
                aria-hidden="true"
              />
              <span>{authError}</span>
            </span>
            <button
              type="button"
              onClick={() => setAuthError('')}
              className="font-semibold text-[var(--lc-studio-muted)] hover:text-[var(--lc-studio-ink)] shrink-0"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* PURE CENTER-RIGHT STUDIO (Center Preview + Right Gemini Copilot) */}
      <Suspense
        fallback={
          <div className="flex-1 flex items-center justify-center p-12 text-xs font-mono text-[var(--lc-studio-muted)]">
            {locale === 'zh' ? '正在加载 Studio 工作台...' : 'Loading Studio workspace...'}
          </div>
        }
      >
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
      </Suspense>

      {/* CLEAN MODAL DRAWER FOR TEMPLATES / IMPORT / MCP */}
      {openSheet && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[var(--lc-dark-bg)]/45 backdrop-blur-[2px] flex justify-end"
          onClick={() => setOpenSheet(null)}
        >
          <div
            className="w-full max-w-[1040px] bg-[var(--lc-studio-bg)] h-full overflow-y-auto shadow-2xl border-l border-[var(--lc-studio-border)] flex flex-col animate-fade-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 h-14 px-5 bg-[var(--lc-studio-surface)] border-b border-[var(--lc-studio-border)] flex items-center justify-between">
              <span className="text-sm font-bold text-[var(--lc-studio-ink)] font-display">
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
                className="w-8 h-8 rounded-lg hover:bg-[var(--lc-studio-surface-2)] text-[var(--lc-studio-muted)] hover:text-[var(--lc-studio-ink)] inline-flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 sm:p-6 flex-1">
              <Suspense
                fallback={
                  <div className="py-16 text-center text-xs font-mono text-[var(--lc-studio-muted)]">
                    {locale === 'zh' ? '加载模块中...' : 'Loading module...'}
                  </div>
                }
              >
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
              </Suspense>
            </div>
          </div>
        </div>
      )}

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
