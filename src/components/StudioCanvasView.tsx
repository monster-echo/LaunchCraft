import {cssBox,PendingEditsBar,RegionLayer,useRegionPicker} from './RegionPicker';
import {buildBatchRegionPayload,regionPayload,renderedSource,type PendingEdit} from '../utils/regionSelection';
import {prepareChatEdit,restoreFrame,canRestoreFrame,type FrameUndo} from '../utils/chatEdit';
import { isDefaultProjectName, renameProjectDraft } from '../utils/projectDraft';
import {EditComposer} from './EditComposer';
import {formatCredits,IMAGE_PRICES} from '../utils/renderPrice';
import { getDefaultCanvasFill, renderOpaquePngBlob } from '../utils/opaquePng';
import { accountFetch, readJsonResponseSafe } from '../lib/apiClient';
import { readScreenshots } from '../utils/readScreenshots';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChatMarkdown } from '../utils/chatMarkdown';
import { toPreviewImageUrl } from '../utils/previewUrl';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  PanelRightClose,
  PanelRightOpen,
  PanelsTopLeft,
  Plus,
  Archive,
  Eye,
  ImagePlus,
  LayoutTemplate,
  Loader2,
  LogIn,
  Maximize2,
  RotateCcw,
  Search,
  MessageSquare,
  X,
} from 'lucide-react';
import type {
  ImageResolutionTier,
  ListingProject,
  PersistedChatTurn,
  PlatformId,
  ScreenshotSlot,
  SlotOverlayConfig,
  StoreTemplate,
  StudioCanvasCreditProps,
} from '../types/storeListing';
import type { Locale, StudioStrings } from '../i18n/dictionary';
import {
  applyStudioChatPatch,
  getTargetImageUrl,
  type EditableAssetTarget,
  type StudioCopyPatch,
} from '../utils/studioHelpers';
import {
  drawCompositeSlot,
  renderCompositeSlotPngBlob,
  resolveOverlayForSlot,
} from '../utils/canvasOverlayRenderer';
import { downloadZip, type ZipEntryInput } from '../utils/zipExporter';
import './studio.css';
import { SafeImage } from './SafeImage';
import type { BatchRemakeProgress } from './VisualWorkbenchPanel';

interface StudioCanvasViewProps extends StudioCanvasCreditProps {
  initialScreen?: number;
  autoFocusChat?: boolean;
  onAutoFocusConsumed?: () => void;
  project: ListingProject;
  templates: StoreTemplate[];
  platform: PlatformId;
  locale: Locale;
  strings: StudioStrings['studio'];
  onUpdateProject: (updater: (prev: ListingProject) => ListingProject) => void;
  onOpenTemplates: () => void;
  onRequireSignIn?: () => void;
}

interface StudioChoiceItem {
  label: string;
  prompt: string;
  description?: string;
  kind?: 'template' | 'direction' | 'followup';
  templateId?: string;
  palette?: string[];
}

interface StudioRenderPlanTaskItem {
  id: string;
  label: string;
  platform?: PlatformId;
  targetKind: 'screenshot' | 'icon' | 'feature_graphic' | 'header' | 'search_banner';
  slotIndex: number;
  prompt: string;
  copyPatch?: StudioCopyPatch;
}

interface StudioRenderPlanItem {
  summary: string;
  prompt: string;
  platform?: PlatformId;
  targetKind?: 'screenshot' | 'icon' | 'feature_graphic' | 'header' | 'search_banner';
  slotIndex?: number;
  appName?: string;
  imageSize?: ImageResolutionTier;
  currentImageUrl?: string;
  referenceTemplateImageUrl?: string;
  referenceImageUrls?: string[];
  unitCredits?: number;
  estimatedCredits?: number;
  estimatedUsd?: string;
  balanceCredits?: number;
  balanceUsd?: string;
  copyPatch?: StudioCopyPatch;
  items?: StudioRenderPlanTaskItem[];
}

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  scope:string;
  targetLabel?: string;
  newImageUrl?: string;
  previousImageUrl?: string;
  targetSnapshot?: EditableAssetTarget;
  frameUndo?:FrameUndo;
  attachedImages?: string[];
  choices?: StudioChoiceItem[];
  renderPlan?: StudioRenderPlanItem;
  renderPlanSize?: ImageResolutionTier;
  renderPlanSelectedIds?: string[];
  renderPlanStatus?: 'pending' | 'confirmed' | 'dismissed';
}

const CHAT_STORAGE_PREFIX = 'launchcraft_chat_v1_';
const CHAT_WIDTH_KEY = 'launchcraft_chat_width';
const CHAT_COLLAPSED_KEY = 'launchcraft_chat_collapsed';
const DEFAULT_CHAT_WIDTH = 380;
const MIN_CHAT_WIDTH = 300;
const MAX_CHAT_WIDTH = 680;

function sanitizeChatUrl(url?: string): string | undefined {
  if (!url) return undefined;
  if (/^data:/i.test(url) && url.length > 256) return undefined;
  return url;
}

function serializeChatTurns(turns: ChatTurn[]): PersistedChatTurn[] {
  return turns.slice(-60).map((t) => ({
    id: t.id,
    role: t.role,
    text: t.text,
    scope: t.scope,
    targetLabel: t.targetLabel,
    newImageUrl: sanitizeChatUrl(t.newImageUrl),
    previousImageUrl: sanitizeChatUrl(t.previousImageUrl),
    attachedImages: t.attachedImages?.map((u) => sanitizeChatUrl(u)).filter((u): u is string => Boolean(u)),
    choices: t.choices,
    renderPlan: t.renderPlan
      ? {
          ...t.renderPlan,
          currentImageUrl: sanitizeChatUrl(t.renderPlan.currentImageUrl),
          referenceTemplateImageUrl: sanitizeChatUrl(t.renderPlan.referenceTemplateImageUrl),
          referenceImageUrls: t.renderPlan.referenceImageUrls
            ?.map((u) => sanitizeChatUrl(u))
            .filter((u): u is string => Boolean(u)),
        }
      : undefined,
    renderPlanSize: t.renderPlanSize,
    renderPlanSelectedIds: t.renderPlanSelectedIds,
    renderPlanStatus: t.renderPlanStatus,
  }));
}

function loadProjectChatHistory(project: ListingProject): ChatTurn[] {
  const fromProject = Array.isArray(project.chatHistory) ? project.chatHistory : [];
  let fromLocal: PersistedChatTurn[] = [];
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(`${CHAT_STORAGE_PREFIX}${project.id}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) fromLocal = parsed as PersistedChatTurn[];
      }
    } catch {
      // ignore storage errors
    }
  }
  const source = fromLocal.length > fromProject.length ? fromLocal : fromProject;
  return source.map((t) => ({
    ...t,
    scope: t.scope || project.id,
  }));
}

function resolveSlotDisplayCopy(
  slot: ScreenshotSlot,
  activePreviewLocale: string,
  project: ListingProject
): { headline: string; subline: string; dir: 'ltr' | 'rtl' } {
  if (activePreviewLocale !== 'source') {
    const bundle = project.translations?.[activePreviewLocale];
    if (bundle) {
      const match = bundle.slots.find((s) => s.slotIndex === slot.slotIndex);
      return {
        headline: match?.headline ?? slot.headline,
        subline: match?.subline ?? slot.subline,
        dir: bundle.dir === 'rtl' ? 'rtl' : 'ltr',
      };
    }
  }
  return {
    headline: slot.headline,
    subline: slot.subline,
    dir: 'ltr',
  };
}

function resolvePlatformMetadataDisplay(
  platform: PlatformId,
  activePreviewLocale: string,
  project: ListingProject
): { title: string; subtitle: string; dir: 'ltr' | 'rtl' } {
  const bundle =
    activePreviewLocale !== 'source' ? project.translations?.[activePreviewLocale] : undefined;
  const dir: 'ltr' | 'rtl' = bundle?.dir === 'rtl' ? 'rtl' : 'ltr';

  if (platform === 'apple') {
    return {
      title: bundle?.appTitle || project.apple.title,
      subtitle: bundle?.appSubtitle || project.apple.subtitle,
      dir,
    };
  }
  if (platform === 'google_play') {
    return {
      title: bundle?.appTitle || project.googlePlay.title,
      subtitle: bundle?.appSubtitle || project.googlePlay.shortDescription,
      dir,
    };
  }
  return {
    title: bundle?.appTitle || project.harmonyOs.appName,
    subtitle: bundle?.appSubtitle || project.harmonyOs.briefIntro,
    dir,
  };
}

async function renderSlotBlobForExport(params: {
  slot: ScreenshotSlot;
  platform: PlatformId;
  visualTrack: ListingProject['visualTrack'];
  headline: string;
  subline: string;
  dir: 'ltr' | 'rtl';
  bgFill: string;
  forceCompositeText?: boolean;
}): Promise<Blob> {
  const w = params.slot.width || 1080;
  const h = params.slot.height || 1920;
  const resolvedOverlay = resolveOverlayForSlot(params.slot, params.platform, params.visualTrack);
  const effectiveOverlay: SlotOverlayConfig = params.forceCompositeText
    ? {
        ...resolvedOverlay,
        enabled: resolvedOverlay.enabled || Boolean(params.headline.trim() || params.subline.trim()),
      }
    : resolvedOverlay;

  const shouldComposite =
    (effectiveOverlay.enabled && Boolean(params.headline.trim() || params.subline.trim())) ||
    effectiveOverlay.deviceBezel !== 'none';

  if (shouldComposite) {
    return renderCompositeSlotPngBlob({
      imageUrl: params.slot.imageUrl,
      width: w,
      height: h,
      headline: params.headline,
      subline: params.subline,
      overlay: effectiveOverlay,
      dir: params.dir,
      bgFill: params.bgFill,
    });
  }
  return renderOpaquePngBlob(params.slot.imageUrl, w, h, params.bgFill);
}

function CompositePreview({
  slot,
  platform,
  project,
  activePreviewLocale,
  locale,
}: Pick<
  StageScreenshotCardContentProps,
  'slot' | 'platform' | 'project' | 'activePreviewLocale' | 'locale'
>) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [source, setSource] = useState<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState(false);
  const { headline, subline, dir } = resolveSlotDisplayCopy(slot, activePreviewLocale, project);
  const track = project.visualTrack;
  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    setSource(null);
    setFailed(false);
    img.crossOrigin = 'anonymous';
    const commitLoaded = () => {
      if (cancelled) return;
      const done = () => {
        if (!cancelled) setSource(img);
      };
      if (typeof img.decode === 'function') {
        img.decode().then(done, done);
      } else {
        done();
      }
    };
    img.onload = commitLoaded;
    img.onerror = () => {
      if (!cancelled) setFailed(true);
    };
    img.src = slot.imageUrl;
    if (img.complete && img.naturalWidth > 0) {
      commitLoaded();
    }
    return () => {
      cancelled = true;
      img.onload = img.onerror = null;
    };
  }, [slot.imageUrl]);
  useEffect(() => {
    if (!source || !canvas.current) return;
    const overlay = resolveOverlayForSlot(slot, platform, track);
    const frame = requestAnimationFrame(() => {
      if (canvas.current)
        drawCompositeSlot(
          canvas.current,
          source,
          {
            imageUrl: slot.imageUrl,
            width: slot.width,
            height: slot.height,
            headline,
            subline,
            dir,
            overlay,
            bgFill: getDefaultCanvasFill(),
          },
          760
        );
    });
    return () => cancelAnimationFrame(frame);
  }, [slot, source, platform, track, headline, subline, dir]);
  if (failed)
    return (
      <span role="alert" className="block p-4 text-sm text-amber-800 bg-amber-50">
        {locale === 'zh'
          ? '无法载入原图，请重新添加'
          : 'Could not load the original. Replace the image to continue.'}
      </span>
    );
  return (
    <canvas
      className="w-full h-full"
      ref={canvas}
      role="img"
      aria-label={headline || (locale === 'zh' ? '截图 ' : 'Screen ') + slot.slotIndex}
    />
  );
}

interface StageScreenshotCardContentProps {
  locale: Locale;
  slot: ScreenshotSlot;
  platform: PlatformId;
  project: ListingProject;
  activePreviewLocale: string;
  scanning: boolean;
  batchProgress: BatchRemakeProgress;
  imageClassName?: string;
  placeholderUrl?: string;
}

const StageScreenshotCardContent: React.FC<StageScreenshotCardContentProps> = ({
  slot,
  locale,
  platform,
  project,
  activePreviewLocale,
  scanning,
  batchProgress,
  imageClassName = 'w-full h-full object-cover',
  placeholderUrl,
}) => {
  if (!slot.imageUrl && !placeholderUrl)
    return (
      <div className="absolute inset-0 rounded-[inherit] flex flex-col gap-2 items-center justify-center border border-dashed border-slate-300 bg-white text-slate-500 hover:bg-blue-50 hover:text-blue-600 text-xs">
        <ImagePlus size={21} />
        <span>
          {locale === 'zh' ? '添加截图' : 'Add screen'} {slot.slotIndex}
        </span>
      </div>
    );
  const isPlaceholder = !slot.imageUrl;
  const overlay = resolveOverlayForSlot(slot, platform, project.visualTrack);
  return (
    <>
      {isPlaceholder ? (
        <div className="template-placeholder">
          <SafeImage
            src={placeholderUrl!}
            alt={locale === 'zh' ? '模板预览' : 'Template preview'}
            className={imageClassName}
          />
          <span className="template-placeholder-badge">
            {locale === 'zh' ? '模板预览' : 'Template preview'}
          </span>
        </div>
      ) : overlay.enabled || overlay.deviceBezel !== 'none' ? (
        <CompositePreview
          key={slot.imageUrl}
          slot={slot}
          platform={platform}
          project={project}
          activePreviewLocale={activePreviewLocale}
          locale={locale}
        />
      ) : (
        <SafeImage
          src={slot.imageUrl}
          alt={slot.headline || 'Screen ' + slot.slotIndex}
          className={imageClassName}
        />
      )}
      {scanning && (
        <div className="absolute inset-0 z-20 bg-[var(--lc-dark-bg)]/50 backdrop-blur-[1px] overflow-hidden flex items-center justify-center">
          <div className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-[var(--lc-accent-on-dark)]/40 to-transparent animate-scan-sweep" />
          <span className="relative z-10 px-2.5 py-1 rounded-md bg-[var(--lc-dark-bg)]/85 border border-[var(--lc-dark-border-strong)] text-[10px] font-mono font-medium text-[var(--lc-dark-text)] inline-flex items-center gap-1.5 tabular-nums">
            <Loader2 className="w-3 h-3 animate-spin" />
            {batchProgress.active
              ? `${batchProgress.current}/${batchProgress.total}`
              : locale === 'zh'
                ? '处理中'
                : 'Editing'}
          </span>
        </div>
      )}
    </>
  );
};

type Proof = { name: string; png: Promise<Blob> };
function ExportPreview({ proof, zh, onDismiss }: { proof: Proof; zh: boolean; onDismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [source, setSource] = useState('');
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    let disposed = false;
    let url = '';
    proof.png.then(
      (blob) => {
        if (disposed) return;
        url = URL.createObjectURL(blob);
        setSource(url);
      },
      () => {
        if (!disposed) setFailed(true);
      }
    );
    return () => {
      disposed = true;
      el.close();
      if (url) URL.revokeObjectURL(url);
    };
  }, [proof]);
  return (
    <dialog
      ref={dialog}
      className="export-proof"
      aria-label={zh ? '导出预览' : 'Export preview'}
      onCancel={onDismiss}
    >
      <div className="proof-header">
        <span>{proof.name}</span>
        <button disabled={!source} onClick={() => setZoom(!zoom)}>
          {zoom ? (zh ? '适应窗口' : 'Fit') : '100%'}
        </button>
        <button onClick={onDismiss} aria-label={zh ? '关闭预览' : 'Close preview'}>
          <X size={18} />
        </button>
      </div>
      <div
        className="proof-window"
        data-zoom={zoom}
        onClick={(e) => {
          if (e.target === e.currentTarget) onDismiss();
        }}
      >
        {source ? (
          <img alt={proof.name} src={source} onClick={() => setZoom(!zoom)} />
        ) : failed ? (
          <p role="alert">
            {zh ? '无法生成预览，请检查图片。' : 'Check that the original image is available.'}
          </p>
        ) : (
          <Loader2 className="animate-spin" />
        )}
      </div>
    </dialog>
  );
}

type ShelfSector = 'all' | NonNullable<StoreTemplate['sector']>;
const shelfSectorOf = (t: StoreTemplate): Exclude<ShelfSector, 'all'> =>
  t.sector || (t.track === 'game_popout' ? 'game' : 'consumer');

export const StudioCanvasView: React.FC<StudioCanvasViewProps> = ({
  project,
  templates,
  platform,
  locale,
  strings,
  initialScreen = 1,
  autoFocusChat = false,
  onAutoFocusConsumed,
  onUpdateProject,
  onOpenTemplates,
  onRequireSignIn,
  ownerId,
  onCreditsUpdated,
}) => {
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    const desktop = matchMedia('(min-width: 1024px)');
    const close = () => {
      if (desktop.matches) setEditing(false);
    };
    desktop.addEventListener('change', close);
    return () => desktop.removeEventListener('change', close);
  }, []);
  useEffect(() => {
    if (!autoFocusChat) return;
    if (ownerId && typeof window !== 'undefined' && !window.matchMedia('(min-width: 1024px)').matches) {
      setEditing(true);
    }
    const frame = requestAnimationFrame(() => {
      document.querySelector<HTMLTextAreaElement>('.editor-chat textarea')?.focus({ preventScroll: true });
      onAutoFocusConsumed?.();
    });
    return () => cancelAnimationFrame(frame);
  }, [autoFocusChat, ownerId, onAutoFocusConsumed]);

  const [uploadError, setUploadError] = useState('');
  const [exportWarning, setExportWarning] = useState('');
  const [appleMode, setAppleMode] = useState<'search_3up' | 'product_page'>('search_3up');
  const [showSafeGuides, setShowSafeGuides] = useState(true);
  const [storeView, setStoreView] = useState(false);
  const [shelfLimit, setShelfLimit] = useState(12);
  const [shelfSector, setShelfSector] = useState<ShelfSector>('all');
  const [shelfQuery, setShelfQuery] = useState('');
  const [shelfSearchOpen, setShelfSearchOpen] = useState(false);
  const shelfGridRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    setShelfLimit(12);
    setShelfSector('all');
    setShelfQuery('');
  }, [project.id, project.visualTrack]);
  const platformRef = useRef(platform);
  useEffect(() => {
    platformRef.current = platform;
  }, [platform]);
  const swipe = useRef<number | null>(null);
  const suppressClick = useRef(false);
  useEffect(() => {
    if (!editing) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {e.preventDefault();setEditing(false);}
    };
    window.addEventListener('keydown', close,true);
    return () => window.removeEventListener('keydown', close,true);
  }, [editing]);
  const workbenchImageSize: ImageResolutionTier = '1K';
  const [activePreviewLocale, setActivePreviewLocale] = useState<string>('source');

  const [selection, setTarget] = useState<EditableAssetTarget>({
    kind: 'screenshot',
    platform,
    slotIndex: initialScreen,
  });

  // Do not render the previous store's asset or controls during a store switch.
  const target: EditableAssetTarget =
    selection.platform === platform ? selection : { kind: 'screenshot', platform, slotIndex: 1 };
  useEffect(() => {
    setUploadError('');
    setExportWarning('');
    setEditing(false);
    setTarget({ kind: 'screenshot', platform, slotIndex: initialScreen });
    setActivePreviewLocale('source');
  }, [platform]);

  // Unified project-level chat scope so switching slots/header/search never clears chat history or attachments
  const scope = project.id;
  const [drafts,setDrafts]=useState<Record<string,string>>({});
  const chatInput=drafts[scope]||'';
  const setChatInput=(text:string)=>setDrafts(prev=>({...prev,[scope]:text}));
  const [attachedByScope, setAttachedByScope] = useState<Record<string, string[]>>({});
  const attachedRefs = attachedByScope[scope] || [];
  const [refUploading, setRefUploading] = useState(false);
  const [chatBusy, setChatBusy] = useState(false);
  const [renderingConfirmed, setRenderingConfirmed] = useState(false);
  const [renderBatchProgress, setRenderBatchProgress] = useState<{ current: number; total: number } | null>(null);
  const [chatError, setChatError] = useState('');
  const [zipBusy, setZipBusy] = useState(false);
  const [zipMsg, setZipMsg] = useState('');
  const batchProgress: BatchRemakeProgress = {
    active: false,
    current: 0,
    total: 0,
  };

  // Resizable & collapsible right-side chat panel (persisted in localStorage)
  const [chatWidth, setChatWidth] = useState<number>(() => {
    if (typeof window === 'undefined') return DEFAULT_CHAT_WIDTH;
    const saved = Number(window.localStorage.getItem(CHAT_WIDTH_KEY));
    return Number.isFinite(saved) && saved >= MIN_CHAT_WIDTH && saved <= MAX_CHAT_WIDTH
      ? saved
      : DEFAULT_CHAT_WIDTH;
  });
  const [chatCollapsed, setChatCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(CHAT_COLLAPSED_KEY) === '1';
  });
  const [chatResizing, setChatResizing] = useState(false);

  const toggleChatCollapsed = (next?: boolean) => {
    setChatCollapsed((prev) => {
      const value = typeof next === 'boolean' ? next : !prev;
      try {
        window.localStorage.setItem(CHAT_COLLAPSED_KEY, value ? '1' : '0');
      } catch {
        // ignore
      }
      return value;
    });
  };

  const handleStartChatResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = chatWidth;
    setChatResizing(true);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    let latestWidth = startWidth;
    const onMove = (ev: PointerEvent) => {
      const maxAllowed = Math.min(MAX_CHAT_WIDTH, Math.max(MIN_CHAT_WIDTH, Math.round(window.innerWidth * 0.58)));
      latestWidth = Math.max(MIN_CHAT_WIDTH, Math.min(maxAllowed, startWidth + (startX - ev.clientX)));
      setChatWidth(latestWidth);
    };
    const onUp = () => {
      setChatResizing(false);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      try {
        window.localStorage.setItem(CHAT_WIDTH_KEY, String(latestWidth));
      } catch {
        // ignore
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const [messages, setMessages] = useState<ChatTurn[]>(() => loadProjectChatHistory(project));
  const hydratedProjectIdRef = useRef<string>(project.id);
  const lastSyncedChatJsonRef = useRef<string>(
    JSON.stringify(serializeChatTurns(loadProjectChatHistory(project)))
  );

  const projectChatCount = Array.isArray(project.chatHistory) ? project.chatHistory.length : 0;
  useEffect(() => {
    if (hydratedProjectIdRef.current !== project.id) {
      hydratedProjectIdRef.current = project.id;
      const loaded = loadProjectChatHistory(project);
      lastSyncedChatJsonRef.current = JSON.stringify(serializeChatTurns(loaded));
      setMessages(loaded);
      setChatError('');
      return;
    }
    if (projectChatCount > 0) {
      setMessages((current) => {
        const incoming = loadProjectChatHistory(project);
        if (incoming.length <= current.length) return current;
        lastSyncedChatJsonRef.current = JSON.stringify(serializeChatTurns(incoming));
        return incoming;
      });
    }
  }, [project.id, projectChatCount]);

  useEffect(() => {
    if (hydratedProjectIdRef.current !== project.id) return;
    const persisted = serializeChatTurns(messages);
    const serialized = JSON.stringify(persisted);
    if (serialized === lastSyncedChatJsonRef.current) return;
    lastSyncedChatJsonRef.current = serialized;
    try {
      window.localStorage.setItem(`${CHAT_STORAGE_PREFIX}${project.id}`, serialized);
    } catch {
      // ignore storage quota errors
    }
    onUpdateProject((prev) => {
      if (prev.id !== project.id) return prev;
      return { ...prev, chatHistory: persisted };
    });
  }, [messages, project.id, onUpdateProject]);

  const thread = messages;
  const imageCost=IMAGE_PRICES[workbenchImageSize];
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const log = chatEndRef.current?.parentElement;
    if (!log) return;
    log.scrollTop = thread.length > 0 || Boolean(chatError) ? log.scrollHeight : 0;
  }, [project.id, thread.length, chatError]);
  const slotUploadRef = useRef<HTMLInputElement | null>(null);

  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === project.selectedTemplateId),
    [templates, project.selectedTemplateId]
  );

  const activeTemplateRefShot = useMemo(() => {
    const shots = activeTemplate?.realListing?.screenshots || [];
    if (shots.length === 0) return '';
    if (target.kind === 'screenshot') {
      return shots[(target.slotIndex - 1) % shots.length] || shots[0];
    }
    if (target.kind === 'icon') {
      return activeTemplate?.realListing?.iconUrl || shots[0];
    }
    return shots[0];
  }, [activeTemplate, target]);
  const templatePlaceholderShots = useMemo(() => {
    const shots = (activeTemplate?.realListing?.screenshots || []).filter(Boolean);
    if (shots.length > 0) return shots;
    return activeTemplate?.previewUrl ? [activeTemplate.previewUrl] : [];
  }, [activeTemplate]);

  const activeSlotBlueprint = useMemo(() => {
    if (target.kind !== 'screenshot') return undefined;
    return activeTemplate?.slotBlueprints?.find((s) => s.slot === target.slotIndex);
  }, [activeTemplate, target]);

  const targetMeta = useMemo(() => {
    if (target.kind === 'icon') {
      return {
        label:
          (locale === 'zh' ? '应用图标 ' : 'App icon ') +
          (target.platform === 'google_play' ? '512×512' : '1024×1024'),
        width: target.platform === 'google_play' ? 512 : 1024,
        height: target.platform === 'google_play' ? 512 : 1024,
        headline: '',
        subline: '',
      };
    }
    if (target.kind === 'feature_graphic') {
      return {
        label: locale === 'zh' ? 'Play 置顶大图 1024×500' : 'Feature Graphic 1024×500',
        width: 1024,
        height: 500,
        headline: project.googlePlay.title,
        subline: project.googlePlay.shortDescription,
      };
    }
    if (target.kind === 'header') {
      return {
        label: locale === 'zh' ? '产品页头图 · 3840×1646 (21:9)' : 'Header · 3840×1646 (21:9)',
        width: 3840,
        height: 1646,
        headline: project.apple.title,
        subline: project.apple.subtitle,
      };
    }
    if (target.kind === 'search_banner') {
      return {
        label: locale === 'zh' ? '搜索结果图 · 3840×2560 (3:2)' : 'Search Results · 3840×2560 (3:2)',
        width: 3840,
        height: 2560,
        headline: project.apple.title,
        subline: project.apple.subtitle,
      };
    }
    const list =
      target.platform === 'apple'
        ? project.apple.screenshots
        : target.platform === 'google_play'
          ? project.googlePlay.screenshots
          : project.harmonyOs.screenshots;
    const slot = list.find((s) => s.slotIndex === target.slotIndex) || list[0];
    return {
      label:
        locale === 'zh'
          ? `第 ${target.slotIndex} 张 · ${slot?.width || 1080}×${slot?.height || 1920}`
          : `Screen ${target.slotIndex} · ${slot?.width || 1080}×${slot?.height || 1920}`,
      width: slot?.width || 1080,
      height: slot?.height || 1920,
      headline: slot?.headline || '',
      subline: slot?.subline || '',
    };
  }, [target, project, locale]);

  const currentTargetImage = getTargetImageUrl(project, target);

  const activePlatformSlots = useMemo(
    () =>
      platform === 'apple'
        ? project.apple.screenshots
        : platform === 'google_play'
          ? project.googlePlay.screenshots
          : project.harmonyOs.screenshots,
    [platform, project]
  );

  const activeSlot = useMemo(() => {
    if (target.kind !== 'screenshot') return undefined;
    const list =
      target.platform === 'apple'
        ? project.apple.screenshots
        : target.platform === 'google_play'
          ? project.googlePlay.screenshots
          : project.harmonyOs.screenshots;
    return list.find((s) => s.slotIndex === target.slotIndex) || list[0];
  }, [target, project]);

  const canPick=!!currentTargetImage&&!storeView;
  const detectSourceKey = useMemo(() => {
    if (!canPick || !ownerId) return '';
    if (!activeSlot) return currentTargetImage;
    const ov = activeSlot.overlay;
    return [
      activeSlot.imageUrl,
      activeSlot.width,
      activeSlot.height,
      activeSlot.headline,
      activeSlot.subline,
      ov?.enabled ? '1' : '0',
      ov?.deviceBezel || '',
      ov?.frameStyle || '',
      ov?.position || '',
      activePreviewLocale,
    ].join('|');
  }, [canPick, ownerId, activeSlot, currentTargetImage, activePreviewLocale]);
  const picker=useRegionPicker({source:detectSourceKey||null,scope:scope+activePreviewLocale,zh:locale==='zh',platform,ownerId,slotIndex:activeSlot?.slotIndex||1,render:renderSelectionPng,autoDetect:Boolean(ownerId)});
  const preparePicker=()=>{setEditing(false);setChatError('')};

  const availableTranslatedLocales = useMemo(
    () => Object.keys(project.translations || {}),
    [project.translations]
  );

  const stageMetaDisplay = useMemo(
    () => resolvePlatformMetadataDisplay(platform, activePreviewLocale, project),
    [platform, activePreviewLocale, project]
  );

  const formatPendingSummary = (edits: PendingEdit[], extra = '') => {
    const parts = edits.map((e) => {
      if (e.kind === 'move') return zh ? `移动“${e.label}”` : `Move "${e.label}"`;
      if (e.kind === 'color') return `${e.label}: ${e.color}`;
      if (e.kind === 'delete') return zh ? `删除“${e.label}”` : `Remove "${e.label}"`;
      return `[${e.label}] ${e.instruction}`;
    });
    if (extra.trim()) parts.push(extra.trim());
    return parts.join(' · ');
  };

  const applyPendingEdits = async (editsToApply: PendingEdit[], extraInstruction = '') => {
    if (!editsToApply.length || chatBusy || batchProgress.active) return;
    if (!ownerId) {
      setChatError(
        zh
          ? '请先登录后再进行 AI 改图（新用户即赠 75 积分）。'
          : 'Please sign in to use AI editing (includes 75 free credits).'
      );
      onRequireSignIn?.();
      return;
    }
    setChatError('');
    const previousUrl = getTargetImageUrl(project, target);
    const activeTargetCopy: EditableAssetTarget = { ...target };
    if (
      activeTargetCopy.kind === 'icon' &&
      !window.confirm(
        locale === 'zh'
          ? '图标修改会应用到三个商店，继续吗？'
          : 'Icon edits apply to all three stores. Continue?'
      )
    ) {
      return;
    }
    const summary = formatPendingSummary(editsToApply, extraInstruction);
    const userTurn: ChatTurn = {
      scope,
      id: `u_${Date.now()}`,
      role: 'user',
      text: summary,
      targetLabel: targetMeta.label,
    };
    setMessages((prev) => [...prev, userTurn]);
    setChatBusy(true);
    try {
      const resp = await accountFetch('/api/ai/remake-visual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...buildBatchRegionPayload(
            editsToApply,
            await renderedSource(await renderSelectionPng()),
            extraInstruction
          ),
          platform,
          slotIndex: activeSlot?.slotIndex || 1,
          targetKind: activeTargetCopy.kind,
          appName: project.name,
          locale,
          ownerId,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Image edit error');
      }
      if (data?.credits?.balanceUsd && onCreditsUpdated) {
        onCreditsUpdated(data.credits.balanceUsd);
      }
      const newImageUrl: string | undefined = data.imageUrl;
      if (!newImageUrl) {
        throw new Error(zh ? '未收到局部修改结果。' : 'Missing image edit result.');
      }
      setActivePreviewLocale('source');
      picker.clearEdits();
      picker.close();
      const edit = prepareChatEdit(project, activeTargetCopy, newImageUrl, undefined, true);
      onUpdateProject((prev) => {
        if (getTargetImageUrl(prev, activeTargetCopy) !== previousUrl) return prev;
        if (prev === project) return edit.result;
        return prepareChatEdit(prev, activeTargetCopy, newImageUrl, undefined, true).result;
      });
      const assistantTurn: ChatTurn = {
        scope,
        id: `a_${Date.now()}`,
        role: 'assistant',
        text: zh
          ? `已应用 ${editsToApply.length} 项更改，未选区域保持原样。`
          : `Applied ${editsToApply.length} ${editsToApply.length === 1 ? 'change' : 'changes'} while keeping the rest intact.`,
        targetLabel: targetMeta.label,
        newImageUrl,
        frameUndo: edit.undo,
        previousImageUrl:
          activeTargetCopy.kind !== 'screenshot' && activeTargetCopy.kind !== 'icon'
            ? previousUrl
            : undefined,
        targetSnapshot: activeTargetCopy,
      };
      setMessages((prev) => [...prev, assistantTurn]);
    } catch (err) {
      setMessages((prev) => prev.filter((turn) => turn.id !== userTurn.id));
      setChatError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setChatBusy(false);
    }
  };

  const sendChatMessage = async (promptText: string) => {
    const cleaned = promptText.trim();
    if (!cleaned || chatBusy || batchProgress.active) return;
    if (!ownerId) {
      setChatError(
        zh
          ? '请先登录后再进行 AI 改图（新用户即赠 75 积分）。'
          : 'Please sign in to use AI editing (includes 75 free credits).'
      );
      onRequireSignIn?.();
      return;
    }
    if (picker.pendingEdits.length > 0 && !picker.selection) {
      setChatInput('');
      await applyPendingEdits(picker.pendingEdits, cleaned);
      return;
    }
    const selected=picker.selection;

    setChatError('');
    if(!selected)setActivePreviewLocale('source');
    setChatInput('');
    const previousUrl = getTargetImageUrl(project, target);
    const activeTargetCopy: EditableAssetTarget = { ...target };

    if(activeTargetCopy.kind==='icon'&&previousUrl&&!window.confirm(locale==='zh'?'图标修改会应用到三个商店，继续吗？':'Icon edits apply to all three stores. Continue?')){
      setChatInput(cleaned);
      return;
    }
    const currentRefs = selected ? [] : attachedRefs.slice(0, 3);
    const userTurn: ChatTurn = {
      scope,id: `u_${Date.now()}`,
      role: 'user',
      text: selected?`[${selected.label}] ${cleaned}`:cleaned,
      targetLabel: targetMeta.label,
      attachedImages: currentRefs.length > 0 ? currentRefs : undefined,
    };
    setMessages((prev) => [...prev, userTurn]);
    if (currentRefs.length > 0) {
      setAttachedByScope((prev) => ({ ...prev, [scope]: [] }));
    }
    setChatBusy(true);
    setRenderingConfirmed(Boolean(selected));

    const enrichedRecipe = [
      project.promoDraft?.reference?.recipe || activeTemplate?.promptRecipe || '',
      activeTemplate?.backdropSpec?.en ? `Backdrop: ${activeTemplate.backdropSpec.en}` : '',
      activeTemplate?.compositionSpec?.en ? `Composition: ${activeTemplate.compositionSpec.en}` : '',
      activeSlotBlueprint
        ? `Slot ${activeSlotBlueprint.slot} Target: ${activeSlotBlueprint.whatItShows.en}`
        : '',
    ]
      .filter(Boolean)
      .join(' | ');

    try {
      const resp = selected? await accountFetch('/api/ai/remake-visual',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          ...regionPayload(selected,await renderedSource(await renderSelectionPng()),cleaned),
          platform,slotIndex:activeSlot?.slotIndex||1,targetKind:activeTargetCopy.kind,appName:project.name,locale,ownerId,
        }),
      }):await accountFetch('/api/ai/studio-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          message: cleaned,
          history: thread.slice(-6).map((m) => ({ role: m.role, text: m.text })),
          targetKind: activeTargetCopy.kind,
          platform: activeTargetCopy.platform,
          slotIndex: activeTargetCopy.kind === 'screenshot' ? activeTargetCopy.slotIndex : 1,
          currentImageUrl: previousUrl,
          appName:
            activeTargetCopy.platform === 'harmonyos'
              ? project.harmonyOs.appName
              : activeTargetCopy.platform === 'google_play'
                ? project.googlePlay.title
                : project.apple.title,
          currentHeadline: targetMeta.headline,
          currentSubline: targetMeta.subline,
          visualTrack: project.visualTrack,
          templateRecipe: enrichedRecipe,
          referenceTemplateImageUrl: activeTemplateRefShot || undefined,
          referenceImageUrls: currentRefs.length > 0 ? currentRefs : undefined,
          palette: activeTemplate?.palette || [],
          locale,
          imageSize: workbenchImageSize,
          ownerId,
        }),
      });
      const { data, fallbackError } = await readJsonResponseSafe<any>(resp, locale);
      if (!resp.ok) {
        throw new Error(data.error || fallbackError || 'Studio chat error');
      }
      if (data?.credits?.balanceUsd && onCreditsUpdated) {
        onCreditsUpdated(data.credits.balanceUsd);
      }

      const newImageUrl: string | undefined = selected?data.imageUrl:data.newImageUrl;
      if(selected&&!newImageUrl)throw new Error(zh?'未收到局部修改结果。':'Missing image edit result.');
      if(selected)setActivePreviewLocale('source');
      const copyPatch: StudioCopyPatch | undefined = data.copyPatch;
      const renderPlan: StudioRenderPlanItem | undefined = !selected ? data.renderPlan : undefined;
      const choices: StudioChoiceItem[] | undefined = !selected && Array.isArray(data.choices) ? data.choices : undefined;

      const edit=prepareChatEdit(project,activeTargetCopy,newImageUrl,copyPatch,!!selected);
      const suggestedProjectName =
        (copyPatch?.title && copyPatch.title.trim()) ||
        (renderPlan?.appName && renderPlan.appName.trim()) ||
        '';
      const shouldAdoptName =
        Boolean(suggestedProjectName) && !isDefaultProjectName(suggestedProjectName);
      if (newImageUrl || copyPatch || shouldAdoptName) {
        onUpdateProject(prev=>{
          let next = prev;
          if (newImageUrl || copyPatch) {
            if(getTargetImageUrl(prev,activeTargetCopy)!==previousUrl)return prev;
            next = prev===project
              ? edit.result
              : prepareChatEdit(prev,activeTargetCopy,newImageUrl,copyPatch,!!selected).result;
          }
          if (shouldAdoptName && isDefaultProjectName(next.name)) {
            next = renameProjectDraft(next, suggestedProjectName);
          }
          return next;
        });
      }

      const assistantTurn: ChatTurn = {
        scope,id: `a_${Date.now()}`,
        role: 'assistant',
        text: selected?(zh?'已修改选区，框外画面保持原样。':'Updated the selection and kept the rest of the image intact.'):data.reply || (locale === 'zh' ? '已为你更新画布。' : 'Canvas updated.'),
        targetLabel: targetMeta.label,
        newImageUrl,
        frameUndo: edit.undo,
        previousImageUrl: newImageUrl && activeTargetCopy.kind!=='screenshot' && activeTargetCopy.kind!=='icon' ? previousUrl : undefined,
        targetSnapshot: newImageUrl ? activeTargetCopy : undefined,
        choices,
        renderPlan,
        renderPlanSize: renderPlan?.imageSize || workbenchImageSize,
        renderPlanSelectedIds: renderPlan?.items?.map((item) => item.id),
        renderPlanStatus: renderPlan ? 'pending' : undefined,
      };
      setMessages((prev) => [...prev, assistantTurn]);
    } catch (err) {
      setMessages(prev=>prev.filter(turn=>turn.id!==userTurn.id));
      setChatInput(cleaned);
      if (currentRefs.length > 0) {
        setAttachedByScope((prev) => ({ ...prev, [scope]: currentRefs }));
      }
      setChatError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setChatBusy(false);
      setRenderingConfirmed(false);
    }
  };

  const handleAttachRefFiles = async (files: FileList | File[]) => {
    const fileArr = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (fileArr.length === 0) return;
    const slotsLeft = Math.max(0, 3 - attachedRefs.length);
    const toUpload = fileArr.slice(0, slotsLeft);
    if (toUpload.length === 0) return;
    setChatError('');
    setRefUploading(true);
    try {
      const dataUrls = await readScreenshots(toUpload, slotsLeft, zh);
      const uploaded: string[] = [];
      for (const dataUrl of dataUrls) {
        const resp = await accountFetch('/api/ai/upload-reference', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrl }),
        });
        const json = await resp.json();
        if (!resp.ok || !json.imageUrl) {
          throw new Error(json.error || (zh ? '参考图上传失败' : 'Failed to upload reference image'));
        }
        uploaded.push(json.imageUrl);
      }
      if (uploaded.length > 0) {
        setAttachedByScope((prev) => ({
          ...prev,
          [scope]: [...(prev[scope] || []), ...uploaded].slice(0, 3),
        }));
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : zh ? '参考图上传失败' : 'Reference upload failed');
    } finally {
      setRefUploading(false);
    }
  };

  const handleConfirmRenderPlan = async (turn: ChatTurn) => {
    if (!turn.renderPlan || chatBusy) return;
    const plan = turn.renderPlan;
    const chosenSize: ImageResolutionTier = turn.renderPlanSize || plan.imageSize || workbenchImageSize;

    const tasks: StudioRenderPlanTaskItem[] =
      plan.items && plan.items.length > 0
        ? plan.items.filter(
            (it) => !turn.renderPlanSelectedIds || turn.renderPlanSelectedIds.includes(it.id)
          )
        : [
            {
              id: 'single',
              label: targetMeta.label,
              platform: plan.platform || target.platform,
              targetKind: plan.targetKind || target.kind,
              slotIndex: plan.slotIndex || (target.kind === 'screenshot' ? target.slotIndex : 1),
              prompt: plan.prompt,
              copyPatch: plan.copyPatch,
            },
          ];

    if (tasks.length === 0) return;

    const includesIcon = tasks.some((t) => t.targetKind === 'icon');
    if (
      includesIcon &&
      (project.apple.iconUrl || project.googlePlay.iconUrl || project.harmonyOs.iconUrl) &&
      !window.confirm(zh ? '图标修改会应用到三个商店，继续吗？' : 'Icon edits apply to all three stores. Continue?')
    ) {
      return;
    }

    setChatError('');
    setChatBusy(true);
    setRenderingConfirmed(true);
    setRenderBatchProgress(tasks.length > 1 ? { current: 1, total: tasks.length } : null);

    let completedCount = 0;
    let lastImageUrl: string | undefined;
    let lastUndo: FrameUndo | undefined;
    let lastTargetSnap: EditableAssetTarget | undefined;
    let lastPrevUrl: string | undefined;
    let lastChoices: StudioChoiceItem[] | undefined;

    try {
      for (let i = 0; i < tasks.length; i++) {
        const task = tasks[i];
        if (tasks.length > 1) {
          setRenderBatchProgress({ current: i + 1, total: tasks.length });
        }
        const taskPlatform: PlatformId = task.platform || target.platform;
        const taskTarget: EditableAssetTarget =
          task.targetKind === 'screenshot'
            ? { kind: 'screenshot', platform: taskPlatform, slotIndex: task.slotIndex }
            : task.targetKind === 'feature_graphic'
              ? { kind: 'feature_graphic', platform: 'google_play' }
              : task.targetKind === 'header'
                ? { kind: 'header', platform: 'apple' }
                : task.targetKind === 'search_banner'
                  ? { kind: 'search_banner', platform: 'apple' }
                  : { kind: 'icon', platform: taskPlatform };
        const previousUrl = getTargetImageUrl(project, taskTarget);
        const appTitle =
          taskPlatform === 'harmonyos'
            ? project.harmonyOs.appName
            : taskPlatform === 'google_play'
              ? project.googlePlay.title
              : project.apple.title;

        const resp = await accountFetch('/api/ai/studio-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            confirmRenderPlan: {
              ...plan,
              prompt: task.prompt,
              platform: taskPlatform,
              targetKind: task.targetKind,
              slotIndex: task.slotIndex,
              currentImageUrl: previousUrl || undefined,
              copyPatch: task.copyPatch,
              imageSize: chosenSize,
            },
            targetKind: task.targetKind,
            platform: taskPlatform,
            slotIndex: task.slotIndex,
            currentImageUrl: previousUrl,
            appName: appTitle,
            locale,
            imageSize: chosenSize,
            ownerId,
          }),
        });
        const { data, fallbackError } = await readJsonResponseSafe<any>(resp, locale);
        if (!resp.ok) {
          throw new Error(
            data.error || fallbackError || (zh ? `第 ${i + 1} 张生成失败` : `Render #${i + 1} failed`)
          );
        }
        if (data?.credits?.balanceUsd && onCreditsUpdated) {
          onCreditsUpdated(data.credits.balanceUsd);
        }

        const newImageUrl: string | undefined = data.newImageUrl;
        const copyPatch: StudioCopyPatch | undefined = data.copyPatch;
        if (newImageUrl || copyPatch) {
          setActivePreviewLocale('source');
          onUpdateProject((prev) => prepareChatEdit(prev, taskTarget, newImageUrl, copyPatch, false).result);
          const edit = prepareChatEdit(project, taskTarget, newImageUrl, copyPatch, false);
          lastUndo = edit.undo;
          lastImageUrl = newImageUrl;
          lastTargetSnap = taskTarget;
          lastPrevUrl = previousUrl;
        }
        if (Array.isArray(data.choices)) lastChoices = data.choices;
        completedCount += 1;
      }

      const totalCost = IMAGE_PRICES[chosenSize] * completedCount;
      setMessages((prev) => [
        ...prev.map((m) => (m.id === turn.id ? { ...m, renderPlanStatus: 'confirmed' as const } : m)),
        {
          scope,
          id: `a_${Date.now()}`,
          role: 'assistant',
          text:
            completedCount > 1
              ? zh
                ? `已完成整套 ${completedCount} 张素材制作（${chosenSize}，共消耗 ${totalCost} 积分），已自动填入对应画布槽位。`
                : `Finished rendering ${completedCount} store visuals (${chosenSize}, ${totalCost} credits total) and placed them on the canvas.`
              : zh
                ? `已按确认方案完成制作（${chosenSize}，消耗 ${totalCost} 积分）。如果不满意可以直接点撤销或继续微调。`
                : `Rendered at ${chosenSize} (${totalCost} credits). You can undo anytime or ask for follow-up tweaks.`,
          targetLabel: targetMeta.label,
          newImageUrl: lastImageUrl,
          frameUndo: completedCount === 1 ? lastUndo : undefined,
          previousImageUrl:
            completedCount === 1 &&
            lastImageUrl &&
            lastTargetSnap &&
            lastTargetSnap.kind !== 'screenshot' &&
            lastTargetSnap.kind !== 'icon'
              ? lastPrevUrl
              : undefined,
          targetSnapshot: completedCount === 1 && lastImageUrl ? lastTargetSnap : undefined,
          choices: lastChoices,
        },
      ]);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : zh ? '制作失败' : 'Render failed';
      setChatError(
        completedCount > 0
          ? zh
            ? `已完成 ${completedCount}/${tasks.length} 张，后续中断：${errMsg}`
            : `Completed ${completedCount}/${tasks.length}, stopped: ${errMsg}`
          : errMsg
      );
    } finally {
      setChatBusy(false);
      setRenderingConfirmed(false);
      setRenderBatchProgress(null);
    }
  };

  const handleSelectChoice = (choice: StudioChoiceItem) => {
    if (chatBusy) return;
    if (choice.templateId) {
      const matched = templates.find((t) => t.id === choice.templateId);
      if (matched) {
        onUpdateProject((prev) => ({ ...prev, selectedTemplateId: matched.id }));
      }
    }
    void sendChatMessage(choice.prompt);
  };

  const handleRevertImage = (turn: ChatTurn) => {
    const undo=turn.frameUndo;
    if(undo){
      if(!canRestoreFrame(project,undo))return;
      onUpdateProject(prev=>restoreFrame(prev,undo));
      setMessages(prev=>[...prev,{id:crypto.randomUUID(),scope,role:'assistant',text:zh?'已恢复上一版画面。':'Restored the previous version.'}]);
      return;
    }
    if (!turn.previousImageUrl || !turn.targetSnapshot) return;
    const prevUrl = turn.previousImageUrl;
    const snap = turn.targetSnapshot;
    onUpdateProject((prev) => getTargetImageUrl(prev,snap)===turn.newImageUrl ? applyStudioChatPatch(prev, snap, prevUrl) : prev);
    setMessages(prev=>[...prev,{id:crypto.randomUUID(),scope,role:'assistant',text:zh?'已恢复上一张图片。':'Restored the previous image.'}]);
  };

  const handleReplaceSlotImage = async (file?: File) => {
    if (!file||chatBusy) return;
    if (
      target.kind === 'icon' &&
      (project.apple.iconUrl || project.googlePlay.iconUrl || project.harmonyOs.iconUrl) &&
      !window.confirm(
        locale === 'zh' ? '替换三个商店的应用图标？' : 'Replace the app icon across all three stores?'
      )
    )
      return;
    setUploadError('');
    try {
      const [url] = await readScreenshots([file], 1, locale === 'zh');
      onUpdateProject((prev) => applyStudioChatPatch(prev, target, url));
      setMessages(prev=>prev.filter(m=>m.scope!==scope));
      setChatInput('');
    } catch (error) {
      setUploadError((error as Error).message);
    }
  };

  const hasArtwork = activePlatformSlots.some((slot) => slot.imageUrl);
  const hasExportableAsset =
    hasArtwork ||
    (platform === 'apple'
      ? project.apple.iconUrl || project.apple.headerUrl || project.apple.searchBannerUrl
      : platform === 'google_play'
        ? project.googlePlay.iconUrl || project.googlePlay.featureGraphicUrl
        : project.harmonyOs.iconUrl);
  const selectAsset = (asset: EditableAssetTarget) => {
    setTarget(asset);
    setUploadError('');
  };

  const [proof, setProof] = useState<Proof | null>(null);
  const pngName = `${project.slug}_${target.platform}_${target.kind}${
    target.kind === 'screenshot' ? `_s${target.slotIndex}` : ''
  }_${targetMeta.width}x${targetMeta.height}.png`;
  function renderSelectionPng(){
    // Shared icons need enough resolution for the largest store even when editing Play.
    return target.kind==='icon'?renderOpaquePngBlob(currentTargetImage,1024,1024):renderActivePng();
  }
  function renderActivePng() {
    if (activeSlot) {
      return renderSlotBlobForExport({
        slot: { ...activeSlot, width: targetMeta.width, height: targetMeta.height },
        platform: target.platform,
        visualTrack: project.visualTrack,
        ...resolveSlotDisplayCopy(activeSlot, activePreviewLocale, project),
        bgFill: getDefaultCanvasFill(),
      });
    }
    return renderOpaquePngBlob(currentTargetImage, targetMeta.width, targetMeta.height);
  }
  function inspectActive() {
    if (!currentTargetImage) return slotUploadRef.current?.click();
    setProof({ name: pngName, png: renderActivePng() });
  }

  const appendBaseKitEntries = async (
    entries: ZipEntryInput[],
    warnings: string[],
    onStep?: (done: number, total: number) => void
  ) => {
    const screenshots = activePlatformSlots.filter((s) => s.imageUrl);
    const iconUrl =
      platform === 'apple'
        ? project.apple.iconUrl
        : platform === 'google_play'
          ? project.googlePlay.iconUrl
          : project.harmonyOs.iconUrl;
    const iconSize = platform === 'google_play' ? 512 : 1024;
    const bgFill = getDefaultCanvasFill();

    const totalSteps = screenshots.length + 2;
    let doneSteps = 0;

    for (const slot of screenshots) {
      doneSteps += 1;
      onStep?.(doneSteps, totalSteps);
      if (!slot.imageUrl) continue;
      try {
        const w = slot.width || 1080;
        const h = slot.height || 1920;
        const { headline, subline, dir } = resolveSlotDisplayCopy(slot, activePreviewLocale, project);
        const pngBlob = await renderSlotBlobForExport({
          slot: { ...slot, width: w, height: h },
          platform,
          visualTrack: project.visualTrack,
          headline,
          subline,
          dir,
          bgFill,
        });
        entries.push({
          name: `screenshots/0${slot.slotIndex}_${platform}_${w}x${h}.png`,
          data: pngBlob,
        });
      } catch {
        warnings.push(`Skipped screenshot slot ${slot.slotIndex} (CORS/load error)`);
      }
    }

    doneSteps += 1;
    onStep?.(doneSteps, totalSteps);
    if (iconUrl) {
      try {
        const iconBlob = await renderOpaquePngBlob(iconUrl, iconSize, iconSize);
        entries.push({
          name: `icon_${iconSize}x${iconSize}.png`,
          data: iconBlob,
        });
      } catch {
        warnings.push('Skipped app icon (CORS/load error)');
      }
    }

    if (platform === 'apple') {
      if (project.apple.headerUrl) {
        try {
          const headerBlob = await renderOpaquePngBlob(project.apple.headerUrl, 3840, 1646);
          entries.push({ name: 'apple_header_3840x1646.png', data: headerBlob });
        } catch {
          warnings.push('Skipped Apple Header 3840x1646 (CORS/load error)');
        }
      }
      if (project.apple.searchBannerUrl) {
        try {
          const searchBlob = await renderOpaquePngBlob(project.apple.searchBannerUrl, 3840, 2560);
          entries.push({ name: 'apple_search_results_3840x2560.png', data: searchBlob });
        } catch {
          warnings.push('Skipped Apple Search Results 3840x2560 (CORS/load error)');
        }
      }
    } else if (platform === 'google_play' && project.googlePlay.featureGraphicUrl) {
      try {
        const fgBlob = await renderOpaquePngBlob(project.googlePlay.featureGraphicUrl, 1024, 500);
        entries.push({ name: 'feature_graphic_1024x500.png', data: fgBlob });
      } catch {
        warnings.push('Skipped Feature Graphic (CORS/load error)');
      }
    }

    const metaName =
      platform === 'apple'
        ? project.apple.title
        : platform === 'google_play'
          ? project.googlePlay.title
          : project.harmonyOs.appName;
    const metaSubtitle =
      platform === 'apple'
        ? project.apple.subtitle
        : platform === 'google_play'
          ? project.googlePlay.shortDescription
          : project.harmonyOs.briefIntro;
    const metaDescription =
      platform === 'apple'
        ? project.apple.description
        : platform === 'google_play'
          ? project.googlePlay.fullDescription
          : project.harmonyOs.fullDescription;
    const metaKeywords =
      platform === 'apple' ? project.apple.keywords : project.sellingPoints.join(', ');

    entries.push(
      { name: 'listing-package.json', data: JSON.stringify({...project,promoRuns:undefined,promoDraft:undefined,sourceVersion:undefined}, null, 2) },
      { name: 'fastlane/name.txt', data: metaName || '' },
      { name: 'fastlane/subtitle.txt', data: metaSubtitle || '' },
      { name: 'fastlane/description.txt', data: metaDescription || '' },
      { name: 'fastlane/keywords.txt', data: metaKeywords || '' }
    );
  };

  const handleExportAllZip = async () => {
    if (zipBusy) return;
    setZipBusy(true);
    setZipMsg(locale === 'zh' ? '打包中...' : 'Packing...');
    setExportWarning('');
    const entries: ZipEntryInput[] = [];
    const warnings: string[] = [];

    try {
      await appendBaseKitEntries(entries, warnings, (done, total) => {
        setZipMsg(`ZIP ${done}/${total}`);
      });

      if (warnings.length > 0) {
        setExportWarning(
          locale === 'zh'
            ? `部分素材导出失败（${warnings.length} 项），详见 ZIP 内的 export-notes.txt。`
            : `${warnings.length} assets could not be exported. See export-notes.txt in the ZIP.`
        );
        entries.push({
          name: 'fastlane/export-notes.txt',
          data: warnings.join('\n'),
        });
      }

      await downloadZip(entries, `${project.slug}_${platform}_listing_kit.zip`);
      setZipMsg(locale === 'zh' ? 'ZIP 已导出' : 'ZIP Ready');
      setTimeout(() => setZipMsg(''), 2500);
    } catch (err) {
      setZipMsg(err instanceof Error ? err.message : 'ZIP Error');
      setTimeout(() => setZipMsg(''), 3000);
    } finally {
      setZipBusy(false);
    }
  };

  const isSelected = (candidate: EditableAssetTarget) => {
    if (candidate.kind !== target.kind || candidate.platform !== target.platform) {
      return false;
    }
    if (candidate.kind === 'screenshot' && target.kind === 'screenshot') {
      return candidate.slotIndex === target.slotIndex;
    }
    return true;
  };

  const isSlotScanning = (candidate: EditableAssetTarget) => {
    if (
      batchProgress.active &&
      candidate.kind === 'screenshot' &&
      candidate.platform === platform &&
      candidate.slotIndex === batchProgress.slotIndex
    ) {
      return true;
    }
    return chatBusy && isSelected(candidate);
  };

  const zh = locale === 'zh';
  const noticeError = '';
  const shelfTemplates = useMemo(() => {
    const term = shelfQuery.trim().toLowerCase();
    const seen = new Set<string>();
    const withThumb = templates.filter((t) => {
      const hasThumb = Boolean(t.realListing?.screenshots?.[0] || t.previewUrl);
      if (seen.has(t.id) || !hasThumb) return false;
      seen.add(t.id);
      if (shelfSector !== 'all' && shelfSectorOf(t) !== shelfSector) return false;
      if (!term) return true;
      return [
        t.name,
        t.nameEn,
        t.sourceAppName,
        t.category,
        t.realListing?.trackName,
        t.realListing?.developer,
        t.realListing?.primaryGenre,
      ]
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
    const sameTrack = withThumb.filter((t) => t.track === project.visualTrack);
    const otherTrack = withThumb.filter((t) => t.track !== project.visualTrack);
    return [...sameTrack, ...otherTrack];
  }, [templates, project.visualTrack, shelfSector, shelfQuery]);
  const visibleShelfTemplates = shelfTemplates.slice(0, shelfLimit);
  const shelfFiltered = shelfSector !== 'all' || shelfQuery.trim() !== '';
  const resetShelfScroll = () => {
    setShelfLimit(12);
    if (shelfGridRef.current) shelfGridRef.current.scrollLeft = 0;
  };

  const chatSuggestions = useMemo(() => {
    if (currentTargetImage) return undefined;
    const chosenTplName =
      activeTemplate?.realListing?.trackName ||
      activeTemplate?.sourceAppName ||
      (locale === 'en' && activeTemplate?.nameEn) ||
      activeTemplate?.name ||
      '';
    if (target.kind === 'icon') {
      return zh
        ? ['规划高辨识度 App 图标方案', '极简现代品牌符号图标', '立体玻璃质感图标']
        : ['Plan a high-recognition app icon', 'Minimalist modern brand symbol icon', '3D glass app icon'];
    }
    if (target.kind === 'header') {
      return zh
        ? ['规划 21:9 产品页头图方案，主体居中', '深邃渐变科技风 21:9 商店头图']
        : ['Plan a 21:9 product page header, centered focal art', 'Sleek dark gradient 21:9 store header'];
    }
    if (target.kind === 'search_banner') {
      return zh
        ? ['规划 3:2 搜索结果主图，居中展示核心卖点', '清爽渐变风 3:2 App Store 搜索大图']
        : ['Plan a 3:2 Search Results hero banner', 'Clean gradient 3:2 App Store search graphic'];
    }
    if (target.kind === 'feature_graphic') {
      return zh
        ? ['规划无手机框 1024×500 Play 置顶大图', '高饱和度品牌色 16:9 宣传横幅']
        : ['Plan a frameless 1024x500 Play feature graphic', 'Vibrant brand-color 16:9 store banner'];
    }
    if (chosenTplName) {
      return zh
        ? [
            `按「${chosenTplName}」风格规划整套 5 张截图`,
            `只按「${chosenTplName}」风格设计当前这一屏`,
            '先免费帮我优化当前商店文案',
          ]
        : [
            `Plan all 5 screenshots in "${chosenTplName}" style`,
            `Design only this screen in "${chosenTplName}" style`,
            'Optimize store headline copy first (free)',
          ];
    }
    return zh
      ? [
          '帮我规划整套 5 张商店截图方案',
          '不确定用什么风格，帮我推荐几个方向',
          '只为当前这一屏设计高转化方案',
        ]
      : [
          'Plan a full 5-screenshot store storyboard',
          'Not sure on style — recommend directions',
          'Design only the current screen',
        ];
  }, [currentTargetImage, target.kind, zh, activeTemplate, locale]);
  const selectionLayer=picker.active&&!chatBusy&&<RegionLayer picker={picker} busy={chatBusy} onApplyEdits={(edits)=>void applyPendingEdits(edits)} onPick={()=>{
    if(window.matchMedia('(min-width:1024px)').matches)document.querySelector<HTMLTextAreaElement>('.editor-chat textarea')?.focus({preventScroll:true})
  }}/>;

  const activeIndex = activePlatformSlots.findIndex(
    (s) => target.kind === 'screenshot' && s.slotIndex === target.slotIndex
  );
  const currentOrdinal = activeIndex + 1;
  const selectScreen = (index: number) => {
    const slot = activePlatformSlots[(index + activePlatformSlots.length) % activePlatformSlots.length];
    if (slot) setTarget({ kind: 'screenshot', platform, slotIndex: slot.slotIndex });
    setUploadError('');
  };
  const extras: EditableAssetTarget[] = [{ kind: 'icon', platform }];
  if (platform === 'apple') {
    extras.push({ kind: 'header', platform }, { kind: 'search_banner', platform });
  }
  if (platform === 'google_play') extras.push({ kind: 'feature_graphic', platform });
  const addLabel = currentTargetImage
    ? zh
      ? '替换图片'
      : 'Replace image'
    : zh
      ? '添加图片'
      : 'Add image';
  const proofLabel = currentTargetImage ? (zh ? '查看原尺寸' : 'Inspect PNG') : addLabel;
  const previewCard = (slot: ScreenshotSlot) => (
    <StageScreenshotCardContent
      locale={locale}
      slot={slot}
      platform={platform}
      project={project}
      activePreviewLocale={activePreviewLocale}
      scanning={isSlotScanning({ kind: 'screenshot', slotIndex: slot.slotIndex, platform })}
      batchProgress={batchProgress}
      placeholderUrl={templatePlaceholderShots[slot.slotIndex - 1] || undefined}
    />
  );
  const templateName =
    project.promoDraft?.reference?.[locale] ||
    activeTemplate?.realListing?.trackName ||
    activeTemplate?.sourceAppName ||
    (locale === 'en' && activeTemplate?.nameEn) ||
    activeTemplate?.name ||
    (zh ? '版式参考' : 'Layout references');
  return (
    <div className="studio-editor">
      {proof && <ExportPreview zh={zh} proof={proof} onDismiss={() => setProof(null)} />}
      <section className="studio-desk" inert={editing}>
        <input
          ref={slotUploadRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          onChange={(e) => {
            void handleReplaceSlotImage(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <div className="desk-bar">
          <div className="view-options">
            <button
              aria-pressed={!storeView}
              onClick={() => setStoreView(false)}
            >
              <PanelsTopLeft size={15} />
              {zh ? '画布' : 'Canvas'}
            </button>
            <button
              aria-pressed={storeView}
              onClick={() => {
                if (activeIndex > 2 || target.kind === 'header') setAppleMode('product_page');
                else if (target.kind === 'search_banner') setAppleMode('search_3up');
                setStoreView(true);
              }}
            >
              <Eye size={15} />
              {zh ? '商店预览' : 'Preview'}
            </button>
          </div>
          <div className="desk-options">
            <button
              className="zip-action"
              disabled={zipBusy || !hasExportableAsset}
              aria-label={zh ? '打包导出 (ZIP)' : 'Export All (ZIP)'}
              onClick={() => void handleExportAllZip()}
            >
              {zipBusy ? <Loader2 size={15} className="animate-spin" /> : <Archive size={15} />}
              <span>{zh ? '导出' : 'Export'}</span> ZIP
            </button>
            {chatCollapsed && (
              <button
                type="button"
                className="chat-expand-btn"
                title={zh ? '展开对话框' : 'Open chat'}
                aria-label={zh ? '展开对话框' : 'Open chat'}
                onClick={() => toggleChatCollapsed(false)}
              >
                <PanelRightOpen size={15} />
                <span>{zh ? '对话' : 'Chat'}</span>
              </button>
            )}
          </div>
        </div>
        {(uploadError || exportWarning || noticeError || zipMsg) && (
          <div
            className="desk-notice"
            role={uploadError || exportWarning || noticeError ? 'alert' : 'status'}
          >
            {uploadError || exportWarning || noticeError || zipMsg}
            <button
              aria-label={zh ? '关闭' : 'Dismiss'}
              onClick={() => {
                setUploadError('');
                setExportWarning('');
                setChatError('');
                setZipMsg('');
              }}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {availableTranslatedLocales.length > 0 && (
          <select
            aria-label={strings.activeLocaleLabel}
            value={activePreviewLocale}
            onChange={(e) => setActivePreviewLocale(e.target.value)}
            className="desk-locale"
          >
            <option value="source">{strings.sourceLocale}</option>
            {availableTranslatedLocales.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        )}
        {!storeView && (
          <>
            <div className="desk-caption">
              <button onClick={onOpenTemplates} title={templateName}>
                <LayoutTemplate size={15} />
                <span>{templateName}</span>
                <ChevronDown size={14} />
              </button>
              <span className="flex items-center gap-2">
                {(target.kind === 'header' || target.kind === 'search_banner') && (
                  <button
                    type="button"
                    aria-pressed={showSafeGuides}
                    onClick={() => setShowSafeGuides((v) => !v)}
                    className="safe-guide-toggle"
                  >
                    {zh ? (showSafeGuides ? '隐藏安全区' : '显示安全区') : showSafeGuides ? 'Hide safe area' : 'Show safe area'}
                  </button>
                )}
                <span>{targetMeta.label}</span>
                <button
                  type="button"
                  disabled={chatBusy}
                  aria-label={addLabel}
                  title={addLabel}
                  onClick={() => slotUploadRef.current?.click()}
                >
                  <ImagePlus size={14} />
                </button>
                {currentTargetImage && (
                  <button
                    type="button"
                    aria-label={proofLabel}
                    title={proofLabel}
                    onClick={inspectActive}
                  >
                    <Maximize2 size={14} />
                  </button>
                )}
              </span>
            </div>
            <div
              className="desk-viewport"
              tabIndex={0}
              role="region"
              aria-label={zh ? '截图画布' : 'Screenshot canvas'}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                  e.preventDefault();
                  selectScreen(activeIndex + (e.key === 'ArrowLeft' ? -1 : 1));
                }
              }}
              onPointerDown={(e) => {
                if (e.pointerType !== 'mouse') swipe.current = e.clientX;
              }}
              onPointerCancel={() => (swipe.current = null)}
              onPointerUp={(e) => {
                if (swipe.current !== null && Math.abs(swipe.current - e.clientX) > 40) {
                  selectScreen(activeIndex + (swipe.current > e.clientX ? 1 : -1));
                  suppressClick.current = true;
                  window.setTimeout(() => {
                    suppressClick.current = false;
                  }, 400);
                }
                swipe.current = null;
              }}
              onClickCapture={(e) => {
                if (suppressClick.current) {
                  e.stopPropagation();
                  suppressClick.current = false;
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files.length !== 1)
                  return setUploadError(zh ? '请一次拖入一张图片。' : 'Drop one image at a time.');
                if (
                  target.kind === 'icon' ||
                  !currentTargetImage ||
                  window.confirm(zh ? '替换选中的图片？' : 'Replace the selected image?')
                )
                  void handleReplaceSlotImage(e.dataTransfer.files[0]);
              }}
            >
              {activeIndex !== -1 ? (
                activePlatformSlots.map((slot, index) => {
                  const count = activePlatformSlots.length;
                  let offset = index - activeIndex;
                  if (offset > count / 2) offset -= count;
                  if (offset < -count / 2) offset += count;
                  const primary = offset === 0;
                  const placeholderUrl = templatePlaceholderShots[slot.slotIndex - 1] || '';
                  const hasVisual = Boolean(slot.imageUrl || placeholderUrl);
                  if (!primary && !hasVisual) return null;
                  const name = zh ? '截图 ' + (index + 1) : 'Screen ' + (index + 1);
                  if (primary && slot.imageUrl) {
                    return (
                      <div
                        key={slot.id}
                        style={{ '--ratio': slot.width / slot.height } as React.CSSProperties}
                        data-offset={offset}
                        data-empty="false"
                        data-generating={chatBusy && isSelected({ kind: 'screenshot', platform, slotIndex: slot.slotIndex }) ? 'true' : undefined}
                        className="artboard"
                      >
                        {previewCard(slot)}
                        {selectionLayer}
                      </div>
                    );
                  }
                  return (
                    <button
                      key={slot.id}
                      disabled={Math.abs(offset) > 1}
                      tabIndex={primary ? 0 : -1}
                      style={{ '--ratio': slot.width / slot.height } as React.CSSProperties}
                      data-offset={offset}
                      data-empty={!hasVisual}
                      className="artboard"
                      aria-label={primary ? proofLabel : name}
                      title={primary ? proofLabel : name}
                      onClick={() => (primary ? inspectActive() : selectScreen(index))}
                    >
                      {hasVisual ? (
                        previewCard(slot)
                      ) : (
                        <div className="desk-empty">
                          <ImagePlus size={30} />
                          <b>
                            {zh ? '添加截图' : 'Add screen'} {slot.slotIndex}
                          </b>
                          {primary && (
                            <span>
                              {zh ? '拖入或点击上传' : 'Drop here or click to upload'}
                              <br />
                              PNG, JPG, WebP · 6 MB
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })
              ) : currentTargetImage ? (
                <div
                  className="extra-art"
                  style={{ '--ratio': targetMeta.width / targetMeta.height } as React.CSSProperties}
                  data-generating={chatBusy ? 'true' : undefined}
                >
                  {selectionLayer}
                  <SafeImage
                    src={currentTargetImage}
                    alt={targetMeta.label}
                    cacheWidth={960}
                    className="w-full h-full object-cover"
                  />
                  {showSafeGuides && (target.kind === 'header' || target.kind === 'search_banner') && (
                    <span
                      className="apple-safe-zone"
                      aria-hidden="true"
                      style={
                        target.kind === 'header'
                          ? { width: '42.86%', height: '40.16%' }
                          : { width: '56.46%', height: '40.23%' }
                      }
                    >
                      <span>
                        {target.kind === 'header'
                          ? zh
                            ? '安全区 1646×661'
                            : 'Safe area 1646×661'
                          : zh
                            ? '安全区 2168×1030'
                            : 'Safe area 2168×1030'}
                      </span>
                    </span>
                  )}
                </div>
              ) : (
                <button
                  className="extra-art"
                  style={{ '--ratio': targetMeta.width / targetMeta.height } as React.CSSProperties}
                  aria-label={addLabel}
                  onClick={inspectActive}
                >
                  <div className="desk-empty">
                    <ImagePlus size={32} />
                    {addLabel}
                  </div>
                </button>
              )}
              {activeIndex >= 0 && (
                <>
                  <button
                    className="desk-prev"
                    aria-label={zh ? '上一张截图' : 'Previous screen'}
                    onClick={() => selectScreen(activeIndex - 1)}
                  >
                    <ChevronLeft size={19} />
                  </button>
                  <button
                    className="desk-next"
                    aria-label={zh ? '下一张截图' : 'Next screen'}
                    onClick={() => selectScreen(activeIndex + 1)}
                  >
                    <ChevronRight size={19} />
                  </button>
                </>
              )}
            </div>
            <PendingEditsBar
              picker={picker}
              busy={chatBusy}
              onApply={() => void applyPendingEdits(picker.pendingEdits)}
            />
            <div className="filmstrip">
              {extras.map((item) => {
                const label =
                  item.kind === 'icon'
                    ? zh
                      ? '应用图标'
                      : 'App icon'
                    : item.kind === 'header'
                      ? zh
                        ? '产品页头图 (21:9 · 3840×1646)'
                        : 'Header (21:9 · 3840×1646)'
                      : item.kind === 'search_banner'
                        ? zh
                          ? '搜索结果图 (3:2 · 3840×2560)'
                          : 'Search Results (3:2 · 3840×2560)'
                        : zh
                          ? '置顶大图 (1024×500)'
                          : 'Feature graphic (1024×500)';
                const src = getTargetImageUrl(project, item);
                return (
                  <button
                    className="extra-thumb"
                    key={item.kind}
                    title={label}
                    aria-label={label}
                    aria-pressed={isSelected(item)}
                    onClick={() => selectAsset(item)}
                  >
                    {src ? (
                      <SafeImage src={src} alt="" cacheWidth={180} className="w-full h-full object-cover" />
                    ) : item.kind === 'icon' ? (
                      <LayoutGrid size={17} />
                    ) : item.kind === 'search_banner' ? (
                      <Search size={16} />
                    ) : (
                      <ImagePlus size={17} />
                    )}
                  </button>
                );
              })}
              <i />
              {activePlatformSlots.map((slot, i) => {
                const placeholderUrl = templatePlaceholderShots[slot.slotIndex - 1] || '';
                const src = slot.imageUrl || placeholderUrl;
                return (
                  <button
                    key={slot.id}
                    aria-label={(zh ? '选择截图 ' : 'Select screen ') + (i + 1)}
                    aria-pressed={currentOrdinal === i + 1}
                    data-placeholder={!slot.imageUrl && placeholderUrl ? 'true' : undefined}
                    onClick={() => selectScreen(i)}
                  >
                    {src ? (
                      <SafeImage src={src} alt="" cacheWidth={180} className="w-full h-full object-cover" />
                    ) : (
                      <Plus size={15} />
                    )}
                  </button>
                );
              })}
            </div>
          </>
        )}
        {storeView && (
          <div className="desk-document">
            <div className="store-tools">
              {platform === 'apple' && (
                <>
                  <button
                    aria-pressed={appleMode === 'search_3up'}
                    onClick={() => setAppleMode('search_3up')}
                  >
                    {strings.search3Up}
                  </button>
                  <button
                    aria-pressed={appleMode === 'product_page'}
                    onClick={() => setAppleMode('product_page')}
                  >
                    {strings.productPage}
                  </button>
                </>
              )}
              {platform === 'google_play' && (
                <button onClick={() => setShowSafeGuides((v) => !v)}>
                  {showSafeGuides ? strings.guidesOn : strings.guidesOff}
                </button>
              )}
            </div>

            <div className="max-w-[920px] mx-auto bg-[var(--lc-light-surface)] rounded-2xl border border-[var(--lc-light-border)] p-5 sm:p-6">
              {/* APPLE STOREFRONT STAGE */}
              {platform === 'apple' && (
                <div className="space-y-5">
                  <div className="flex items-center justify-between gap-4 pb-4 border-b border-[var(--lc-light-border)]">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => selectAsset({ kind: 'icon', platform: 'apple' })}
                        className={`relative w-14 h-14 rounded-[14px] overflow-hidden shrink-0 transition-all ${
                          isSelected({ kind: 'icon', platform: 'apple' })
                            ? 'ring-2 ring-[var(--lc-accent)] ring-offset-2 ring-offset-[var(--lc-light-surface)]'
                            : 'border border-[var(--lc-light-border)] hover:border-[var(--lc-light-border-strong)]'
                        }`}
                      >
                        <SafeImage
                          src={project.apple.iconUrl}
                          alt={project.apple.title}
                          className="w-full h-full object-cover"
                        />
                        {isSlotScanning({ kind: 'icon', platform: 'apple' }) && (
                          <div className="absolute inset-0 bg-[var(--lc-dark-bg)]/45 overflow-hidden">
                            <div className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-[var(--lc-accent-on-dark)]/40 to-transparent animate-scan-sweep" />
                          </div>
                        )}
                      </button>
                      <div className="min-w-0" dir={stageMetaDisplay.dir}>
                        <div className="text-base font-bold text-[var(--lc-light-text)] truncate">
                          {stageMetaDisplay.title}
                        </div>
                        <div className="text-xs text-[var(--lc-light-text-muted)] truncate mt-0.5">
                          {stageMetaDisplay.subtitle}
                        </div>
                        <div className="text-[11px] text-[var(--lc-light-text-muted)] mt-1 font-mono tabular-nums">
                          {[project.apple.category, project.apple.ageRating, '6.3″ 1206×2622']
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      </div>
                    </div>
                    <span className="h-8 px-5 rounded-full bg-[var(--lc-light-surface-subtle)] border border-[var(--lc-light-border-strong)] text-[var(--lc-light-text)] text-xs font-bold inline-flex items-center shrink-0">
                      GET
                    </span>
                  </div>

                  {appleMode === 'product_page' && (
                    <button
                      type="button"
                      onClick={() => selectAsset({ kind: 'header', platform: 'apple' })}
                      className={`relative w-full aspect-[3840/1646] rounded-2xl overflow-hidden block text-left transition-all bg-[var(--lc-dark-bg)] ${
                        isSelected({ kind: 'header', platform: 'apple' })
                          ? 'ring-2 ring-[var(--lc-accent)] ring-offset-2 ring-offset-[var(--lc-light-surface)]'
                          : 'border border-[var(--lc-light-border)] hover:border-[var(--lc-light-border-strong)]'
                      }`}
                    >
                      <SafeImage
                        src={project.apple.headerUrl}
                        alt="Apple Store Header"
                        className="w-full h-full object-cover"
                      />
                      {isSlotScanning({ kind: 'header', platform: 'apple' }) && (
                        <div className="absolute inset-0 bg-[var(--lc-dark-bg)]/45 overflow-hidden">
                          <div className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-[var(--lc-accent-on-dark)]/40 to-transparent animate-scan-sweep" />
                        </div>
                      )}
                      <div className="absolute bottom-2.5 left-3 px-2.5 py-1 rounded-md bg-[var(--lc-dark-bg)]/75 text-[11px] font-mono text-[var(--lc-dark-text)]">
                        Header · 3840×1646 (21:9)
                      </div>
                    </button>
                  )}

                  {appleMode === 'search_3up' && (
                    <button
                      type="button"
                      onClick={() => selectAsset({ kind: 'search_banner', platform: 'apple' })}
                      className={`relative w-full max-w-[540px] mx-auto aspect-[3840/2560] rounded-2xl overflow-hidden block text-left transition-all bg-[var(--lc-light-surface-subtle)] ${
                        isSelected({ kind: 'search_banner', platform: 'apple' })
                          ? 'ring-2 ring-[var(--lc-accent)] ring-offset-2 ring-offset-[var(--lc-light-surface)]'
                          : 'border border-[var(--lc-light-border)] hover:border-[var(--lc-light-border-strong)]'
                      }`}
                    >
                      {project.apple.searchBannerUrl ? (
                        <SafeImage
                          src={project.apple.searchBannerUrl}
                          alt="Apple Search Results Asset"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-xs text-[var(--lc-light-text-muted)]">
                          <Search size={22} />
                          <span>
                            {zh ? '添加搜索结果图 · 3840×2560 (3:2)' : 'Add Search Results Asset · 3840×2560 (3:2)'}
                          </span>
                        </div>
                      )}
                      {isSlotScanning({ kind: 'search_banner', platform: 'apple' }) && (
                        <div className="absolute inset-0 bg-[var(--lc-dark-bg)]/45 overflow-hidden">
                          <div className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-[var(--lc-accent-on-dark)]/40 to-transparent animate-scan-sweep" />
                        </div>
                      )}
                      <div className="absolute bottom-2.5 left-3 px-2.5 py-1 rounded-md bg-[var(--lc-dark-bg)]/75 text-[11px] font-mono text-[var(--lc-dark-text)]">
                        Search Results · 3840×2560 (3:2)
                      </div>
                    </button>
                  )}

                  <div
                    className={
                      appleMode === 'search_3up'
                        ? 'grid grid-cols-3 gap-4 max-w-[780px] mx-auto'
                        : 'flex gap-3.5 overflow-x-auto pb-2 snap-x snap-mandatory'
                    }
                  >
                    {(appleMode === 'search_3up'
                      ? project.apple.screenshots.slice(0, 3)
                      : project.apple.screenshots
                    ).map((slot) => {
                      const candidate: EditableAssetTarget = {
                        kind: 'screenshot',
                        platform: 'apple',
                        slotIndex: slot.slotIndex,
                      };
                      const active = isSelected(candidate);
                      const scanning = isSlotScanning(candidate);
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => selectAsset(candidate)}
                          className={`group relative rounded-[20px] overflow-hidden aspect-[1206/2622] bg-[var(--lc-light-surface-subtle)] text-left transition-all ${
                            appleMode === 'product_page'
                              ? 'shrink-0 w-[184px] sm:w-[196px] snap-start'
                              : ''
                          } ${
                            active
                              ? 'ring-2 ring-[var(--lc-accent)] ring-offset-2 ring-offset-[var(--lc-light-surface)] scale-[1.01]'
                              : 'border border-[var(--lc-light-border)] hover:border-[var(--lc-light-border-strong)]'
                          }`}
                        >
                          <StageScreenshotCardContent
                            locale={locale}
                            slot={slot}
                            platform="apple"
                            project={project}
                            activePreviewLocale={activePreviewLocale}
                            scanning={scanning}
                            batchProgress={batchProgress}
                            placeholderUrl={templatePlaceholderShots[slot.slotIndex - 1] || undefined}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* GOOGLE PLAY STOREFRONT STAGE */}
              {platform === 'google_play' && (
                <div className="space-y-5">
                  <button
                    type="button"
                    onClick={() => selectAsset({ kind: 'feature_graphic', platform: 'google_play' })}
                    className={`relative w-full aspect-[1024/500] rounded-2xl overflow-hidden bg-[var(--lc-dark-bg)] block text-left transition-all ${
                      isSelected({ kind: 'feature_graphic', platform: 'google_play' })
                        ? 'ring-2 ring-[var(--lc-accent)] ring-offset-2 ring-offset-[var(--lc-light-surface)]'
                        : 'border border-[var(--lc-light-border)] hover:border-[var(--lc-light-border-strong)]'
                    }`}
                  >
                    <SafeImage
                      src={project.googlePlay.featureGraphicUrl}
                      alt="Google Play Feature Graphic"
                      className="w-full h-full object-cover"
                    />

                    {showSafeGuides && (
                      <>
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-[15%] border border-dashed border-[var(--lc-accent-on-dark)]/85 rounded-lg"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 flex items-center justify-center"
                        >
                          <div className="w-12 h-12 rounded-full bg-[var(--lc-dark-bg)]/65 border border-[var(--lc-dark-border-strong)] flex items-center justify-center text-[var(--lc-dark-text)] text-sm pl-0.5">
                            ▶
                          </div>
                        </div>
                      </>
                    )}

                    {isSlotScanning({ kind: 'feature_graphic', platform: 'google_play' }) && (
                      <div className="absolute inset-0 z-20 bg-[var(--lc-dark-bg)]/45 overflow-hidden flex items-center justify-center">
                        <div className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-[var(--lc-accent-on-dark)]/40 to-transparent animate-scan-sweep" />
                      </div>
                    )}

                    <div className="absolute bottom-2.5 left-3 px-2.5 py-1 rounded-md bg-[var(--lc-dark-bg)]/75 text-[11px] font-mono text-[var(--lc-dark-text)]">
                      Feature Graphic · 1024×500 · 15% Safe Margin
                    </div>
                  </button>

                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => selectAsset({ kind: 'icon', platform: 'google_play' })}
                        className={`w-13 h-13 rounded-2xl overflow-hidden shrink-0 transition-all ${
                          isSelected({ kind: 'icon', platform: 'google_play' })
                            ? 'ring-2 ring-[var(--lc-accent)] ring-offset-2 ring-offset-[var(--lc-light-surface)]'
                            : 'border border-[var(--lc-light-border)] hover:border-[var(--lc-light-border-strong)]'
                        }`}
                      >
                        <SafeImage
                          src={project.googlePlay.iconUrl}
                          alt={project.googlePlay.title}
                          className="w-full h-full object-cover"
                        />
                      </button>
                      <div className="min-w-0" dir={stageMetaDisplay.dir}>
                        <div className="text-base font-bold text-[var(--lc-light-text)] truncate">
                          {stageMetaDisplay.title}
                        </div>
                        <div className="text-xs text-[var(--lc-light-text-muted)] line-clamp-1 mt-0.5">
                          {stageMetaDisplay.subtitle}
                        </div>
                      </div>
                    </div>
                    <span className="h-9 px-5 rounded-lg bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)] text-xs font-semibold inline-flex items-center shrink-0">
                      Install
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                    {project.googlePlay.screenshots.map((slot) => {
                      const candidate: EditableAssetTarget = {
                        kind: 'screenshot',
                        platform: 'google_play',
                        slotIndex: slot.slotIndex,
                      };
                      const active = isSelected(candidate);
                      const scanning = isSlotScanning(candidate);
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => selectAsset(candidate)}
                          className={`group relative rounded-xl overflow-hidden aspect-[9/16] bg-[var(--lc-light-surface-subtle)] text-left transition-all ${
                            active
                              ? 'ring-2 ring-[var(--lc-accent)] ring-offset-2 ring-offset-[var(--lc-light-surface)]'
                              : 'border border-[var(--lc-light-border)] hover:border-[var(--lc-light-border-strong)]'
                          }`}
                        >
                          <StageScreenshotCardContent
                            locale={locale}
                            slot={slot}
                            platform="google_play"
                            project={project}
                            activePreviewLocale={activePreviewLocale}
                            scanning={scanning}
                            batchProgress={batchProgress}
                            imageClassName="w-full h-full object-cover"
                            placeholderUrl={templatePlaceholderShots[slot.slotIndex - 1] || undefined}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* HARMONYOS APPGALLERY STAGE */}
              {platform === 'harmonyos' && (
                <div className="space-y-5">
                  <div className="flex items-center justify-between gap-4 pb-4 border-b border-[var(--lc-light-border)]">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => selectAsset({ kind: 'icon', platform: 'harmonyos' })}
                        className={`w-14 h-14 rounded-[14px] overflow-hidden shrink-0 transition-all ${
                          isSelected({ kind: 'icon', platform: 'harmonyos' })
                            ? 'ring-2 ring-[var(--lc-accent)] ring-offset-2 ring-offset-[var(--lc-light-surface)]'
                            : 'border border-[var(--lc-light-border)] hover:border-[var(--lc-light-border-strong)]'
                        }`}
                      >
                        <SafeImage
                          src={project.harmonyOs.iconUrl}
                          alt={project.harmonyOs.appName}
                          className="w-full h-full object-cover"
                        />
                      </button>
                      <div className="min-w-0" dir={stageMetaDisplay.dir}>
                        <div className="text-base font-bold text-[var(--lc-light-text)] truncate">
                          {stageMetaDisplay.title}
                        </div>
                        <div className="text-xs text-[var(--lc-light-text-muted)] truncate mt-0.5">
                          {stageMetaDisplay.subtitle}
                          <span
                            className={`ml-2 font-mono tabular-nums ${
                              project.harmonyOs.briefIntro.length > 17
                                ? 'text-[var(--lc-light-text)] font-bold underline'
                                : 'text-[var(--lc-light-text-muted)]'
                            }`}
                          >
                            ({project.harmonyOs.briefIntro.length}/17)
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-[var(--lc-light-text-muted)] mt-1 truncate">
                          {project.harmonyOs.bundleName} · {project.harmonyOs.icpNumber}
                        </div>
                      </div>
                    </div>
                    <span className="h-8 px-5 rounded-full bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)] text-xs font-semibold inline-flex items-center shrink-0">
                      {locale === 'zh' ? '安装' : 'Install'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-4 max-w-[660px] mx-auto">
                    {project.harmonyOs.screenshots.map((slot) => {
                      const candidate: EditableAssetTarget = {
                        kind: 'screenshot',
                        platform: 'harmonyos',
                        slotIndex: slot.slotIndex,
                      };
                      const active = isSelected(candidate);
                      const scanning = isSlotScanning(candidate);
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => selectAsset(candidate)}
                          className={`group relative rounded-2xl overflow-hidden aspect-[9/16] bg-[var(--lc-light-surface-subtle)] text-left transition-all ${
                            active
                              ? 'ring-2 ring-[var(--lc-accent)] ring-offset-2 ring-offset-[var(--lc-light-surface)]'
                              : 'border border-[var(--lc-light-border)] hover:border-[var(--lc-light-border-strong)]'
                          }`}
                        >
                          <StageScreenshotCardContent
                            locale={locale}
                            slot={slot}
                            platform="harmonyos"
                            project={project}
                            activePreviewLocale={activePreviewLocale}
                            scanning={scanning}
                            batchProgress={batchProgress}
                            imageClassName="w-full h-full object-cover"
                            placeholderUrl={templatePlaceholderShots[slot.slotIndex - 1] || undefined}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
        <div className="desk-mobile-actions">
          <button onClick={() => slotUploadRef.current?.click()} aria-label={addLabel}>
            <ImagePlus size={18} />
          </button>
          <button
            onClick={() => {
              setEditing(true);
            }}
          >
            <MessageSquare size={16} />
            {picker.selection?(zh?'修改选区':'Edit area'):(zh?'对话改图':'Edit with AI')}
          </button>
        </div>
      </section>
      {editing && (
        <button
          aria-label={zh ? '关闭工具' : 'Close tools'}
          className="mobile-dim"
          onClick={() => setEditing(false)}
        >
          {currentTargetImage && (
            <span className="mobile-proof" style={{ aspectRatio: targetMeta.width / targetMeta.height }}>
              {activeSlot ? (
                previewCard(activeSlot)
              ) : (
                <SafeImage
                  src={currentTargetImage}
                  alt={targetMeta.label}
                  className="w-full h-full object-cover"
                />
              )}
              {picker.selection&&<span aria-hidden="true" className="region-box" style={cssBox(picker.selection.box)}/>}
            </span>
          )}
        </button>
      )}
      <div
        className="studio-inspector"
        data-open={editing}
        data-collapsed={chatCollapsed ? 'true' : undefined}
        data-resizing={chatResizing ? 'true' : undefined}
        style={!chatCollapsed ? ({ '--chat-width': `${chatWidth}px` } as React.CSSProperties) : undefined}
      >
        {!chatCollapsed && (
          <div
            className="chat-resizer"
            role="separator"
            aria-orientation="vertical"
            aria-label={zh ? '拖动调整对话框宽度' : 'Drag to resize chat panel'}
            title={zh ? '拖动调整宽度（双击恢复默认）' : 'Drag to resize (double-click to reset)'}
            onPointerDown={handleStartChatResize}
            onDoubleClick={() => {
              setChatWidth(DEFAULT_CHAT_WIDTH);
              try {
                window.localStorage.setItem(CHAT_WIDTH_KEY, String(DEFAULT_CHAT_WIDTH));
              } catch {
                // ignore
              }
            }}
          />
        )}
        <div className="inspector-tabs">
          <span className="inspector-title">{zh ? '对话' : 'Chat'}</span>
          <div className="inspector-header-actions">
            <button
              type="button"
              className="collapse-chat-btn"
              title={zh ? '收起对话框' : 'Collapse chat'}
              aria-label={zh ? '收起对话框' : 'Collapse chat'}
              onClick={() => toggleChatCollapsed(true)}
            >
              <PanelRightClose size={16} />
            </button>
            <button className="dismiss-tools" onClick={() => setEditing(false)}>
              {zh ? '完成' : 'Done'}
            </button>
          </div>
        </div>
        <div className="editor-chat">
          <div key={project.id} className="chat-log" aria-live="polite">
            {picker.selection && (
              <p>
                {zh
                  ? `已选中「${picker.selection.label}」，可拖动移动位置、调整范围，或直接输入修改建议。`
                  : `Selected "${picker.selection.label}". Drag to move, resize corners, or describe your edit.`}
                {activeSlot &&
                  (activeSlot.overlay?.enabled ||
                    (activeSlot.overlay?.deviceBezel && activeSlot.overlay.deviceBezel !== 'none')) &&
                  (zh
                    ? ' 修改后，当前文字和边框将合并到图片中，可以撤销。'
                    : ' The visible text and frame will be flattened. You can undo this edit.')}
              </p>
            )}
            {!thread.length && !picker.selection && (
              <div className="chat-empty-intro">
                <h3>
                  {currentTargetImage
                    ? zh
                      ? '想怎么优化你的商店素材？'
                      : 'How would you refine your visuals?'
                    : zh
                      ? '对话规划并制作你的商店素材'
                      : 'Plan & create your store visuals'}
                </h3>
                <p>
                  {currentTargetImage
                    ? zh
                      ? '可针对当前画面微调、局部框选修改，或规划整套商店截图与头图。'
                      : 'Refine this screen, pick a region, or plan your full store screenshot set.'
                    : zh
                      ? '先选一个风格模板，或直接上传参考图并描述你的 App 卖点，由对话框自动生成并更新画布。'
                      : 'Pick a style below or attach reference screenshots and describe your app to update the canvas via chat.'}
                </p>
                {templates.some((t) => t.realListing?.screenshots?.[0] || t.previewUrl) && (
                  <div className="chat-template-shelf">
                    <div className="chat-template-filters">
                      {(
                        [
                          ['all', '全部', 'All'],
                          ['game', '游戏', 'Games'],
                          ['productivity', '效率', 'Productivity'],
                          ['consumer', '生活', 'Lifestyle'],
                        ] as const
                      ).map(([id, cn, en]) => (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={shelfSector === id}
                          onClick={() => {
                            setShelfSector(id);
                            resetShelfScroll();
                          }}
                        >
                          {zh ? cn : en}
                        </button>
                      ))}
                      {shelfFiltered && (
                        <span className="chat-template-count tabular-nums">{shelfTemplates.length}</span>
                      )}
                      <button
                        type="button"
                        className="chat-template-search-toggle"
                        aria-pressed={shelfSearchOpen}
                        aria-label={zh ? '搜索模板' : 'Search templates'}
                        title={zh ? '搜索模板' : 'Search templates'}
                        onClick={() => {
                          setShelfSearchOpen((open) => {
                            if (open) setShelfQuery('');
                            return !open;
                          });
                        }}
                      >
                        <Search size={14} />
                      </button>
                    </div>
                    {shelfSearchOpen && (
                      <label className="chat-template-search">
                        <input
                          type="search"
                          value={shelfQuery}
                          autoFocus
                          placeholder={zh ? '搜索应用、开发者或品类' : 'Search app, developer or genre'}
                          aria-label={zh ? '搜索模板' : 'Search templates'}
                          onChange={(e) => {
                            setShelfQuery(e.target.value);
                            resetShelfScroll();
                          }}
                        />
                        {shelfQuery && (
                          <button
                            type="button"
                            aria-label={zh ? '清除搜索' : 'Clear search'}
                            onClick={(e) => {
                              e.preventDefault();
                              setShelfQuery('');
                              resetShelfScroll();
                            }}
                          >
                            <X size={14} />
                          </button>
                        )}
                      </label>
                    )}
                    <div
                      ref={shelfGridRef}
                      className="chat-template-grid"
                      onScroll={(e) => {
                        const el = e.currentTarget;
                        if (
                          shelfLimit < shelfTemplates.length &&
                          el.scrollLeft + el.clientWidth >= el.scrollWidth - 320
                        ) {
                          setShelfLimit((n) => Math.min(n + 12, shelfTemplates.length));
                        }
                      }}
                    >
                      {visibleShelfTemplates.length === 0 && (
                        <p className="chat-template-empty">
                          {zh ? '没有匹配的风格。' : 'No matching styles.'}{' '}
                          <button
                            type="button"
                            onClick={() => {
                              setShelfSector('all');
                              setShelfQuery('');
                              resetShelfScroll();
                            }}
                          >
                            {zh ? '清除筛选' : 'Clear filters'}
                          </button>
                        </p>
                      )}
                      {visibleShelfTemplates.map((tpl) => {
                        const thumb = tpl.realListing?.screenshots?.[0] || tpl.previewUrl;
                        const label =
                          tpl.realListing?.trackName ||
                          tpl.sourceAppName ||
                          (locale === 'en' && tpl.nameEn) ||
                          tpl.name;
                        const isPicked = project.selectedTemplateId === tpl.id;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            className="chat-template-card"
                            data-selected={isPicked}
                            disabled={chatBusy}
                            onClick={() => {
                              onUpdateProject((prev) => ({ ...prev, selectedTemplateId: tpl.id }));
                            }}
                          >
                            <div className="chat-template-thumb">
                              <SafeImage src={thumb} alt={label} cacheWidth={240} className="w-full h-full object-cover" />
                              {isPicked && (
                                <span className="chat-template-badge">{zh ? '已选' : 'Active'}</span>
                              )}
                            </div>
                            <div className="chat-template-meta">
                              <span className="chat-template-name" title={label}>
                                {label}
                              </span>
                              <span className="chat-template-sub">
                                <span className="choice-palette" aria-hidden="true">
                                  {(tpl.palette || []).slice(0, 3).map((hex) => (
                                    <i key={hex} style={{ background: hex }} />
                                  ))}
                                </span>
                                <span>{tpl.category}</span>
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
            {thread.map((m) => {
              const planSize: ImageResolutionTier =
                m.renderPlanSize || m.renderPlan?.imageSize || workbenchImageSize;
              const unitCost = IMAGE_PRICES[planSize];
              const planItems = m.renderPlan?.items || [];
              const selectedIds = m.renderPlanSelectedIds || planItems.map((it) => it.id);
              const activeCount = planItems.length > 0 ? selectedIds.length : 1;
              const liveCost = unitCost * activeCount;
              const insufficient =
                typeof m.renderPlan?.balanceCredits === 'number' &&
                m.renderPlan.balanceCredits < liveCost;
              return (
                <div className={m.role === 'user' ? 'chat-request' : 'chat-reply-block'} key={m.id}>
                  <div
                    className="chat-turn-body"
                    style={{ marginBottom: m.renderPlan || m.choices || m.attachedImages ? 6 : 14 }}
                  >
                    {m.role === 'assistant' ? <ChatMarkdown text={m.text} /> : <p>{m.text}</p>}
                    {m.newImageUrl && (
                      <img
                        src={toPreviewImageUrl(m.newImageUrl, 360)}
                        alt={zh ? '修改结果' : 'Edited result'}
                        loading="lazy"
                        decoding="async"
                      />
                    )}
                    {((m.frameUndo && canRestoreFrame(project, m.frameUndo)) ||
                      (m.previousImageUrl && m.newImageUrl === currentTargetImage)) && (
                      <button disabled={chatBusy} onClick={() => handleRevertImage(m)}>
                        <RotateCcw size={14} />
                        {zh ? '撤销这次改图' : 'Undo edit'}
                      </button>
                    )}
                  </div>
                  {m.attachedImages && m.attachedImages.length > 0 && (
                    <div className="chat-attached-strip">
                      {m.attachedImages.map((src, idx) => (
                        <img
                          key={`${src}_${idx}`}
                          src={toPreviewImageUrl(src, 180)}
                          alt={zh ? `参考图 ${idx + 1}` : `Ref ${idx + 1}`}
                          loading="lazy"
                          decoding="async"
                        />
                      ))}
                    </div>
                  )}
                  {m.renderPlan && (
                    <div className="render-plan-card" data-status={m.renderPlanStatus || 'pending'}>
                      <div className="render-plan-header">
                        <span>
                          {m.renderPlanStatus === 'confirmed'
                            ? zh
                              ? '已完成制作'
                              : 'Rendered'
                            : m.renderPlanStatus === 'dismissed'
                              ? zh
                                ? '已取消此次制作'
                                : 'Plan skipped'
                              : zh
                                ? activeCount > 1
                                  ? `批量制作方案（${activeCount} 张）`
                                  : '制作方案'
                                : activeCount > 1
                                  ? `Batch Render Plan (${activeCount})`
                                  : 'Render Plan'}
                        </span>
                        <span>{planSize}</span>
                      </div>
                      <div className="render-plan-summary">{m.renderPlan.summary}</div>
                      {planItems.length > 0 && (
                        <div className="render-plan-items">
                          {planItems.map((it) => {
                            const checked = selectedIds.includes(it.id);
                            return (
                              <label key={it.id} className="render-plan-item-row">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={chatBusy || m.renderPlanStatus !== 'pending'}
                                  onChange={() => {
                                    setMessages((prev) =>
                                      prev.map((item) => {
                                        if (item.id !== m.id) return item;
                                        const cur = item.renderPlanSelectedIds || planItems.map((x) => x.id);
                                        const next = cur.includes(it.id)
                                          ? cur.filter((x) => x !== it.id)
                                          : [...cur, it.id];
                                        return { ...item, renderPlanSelectedIds: next };
                                      })
                                    );
                                  }}
                                />
                                <span>{it.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                      {m.renderPlanStatus === 'pending' && (
                        <>
                          <div className="render-plan-sizes">
                            {(['1K', '2K', '4K'] as ImageResolutionTier[]).map((sz) => (
                              <button
                                key={sz}
                                type="button"
                                className="render-size-pill"
                                data-active={planSize === sz}
                                disabled={chatBusy}
                                onClick={() =>
                                  setMessages((prev) =>
                                    prev.map((item) =>
                                      item.id === m.id ? { ...item, renderPlanSize: sz } : item
                                    )
                                  )
                                }
                              >
                                {sz}
                              </button>
                            ))}
                          </div>
                          {insufficient && (
                            <div className="render-plan-cost">
                              <span className="cost-warn">
                                {zh ? '当前余额不足，可减少张数、切换 1K 或充值' : 'Insufficient balance — select fewer items, switch to 1K, or top up'}
                              </span>
                            </div>
                          )}
                          <div className="render-plan-actions">
                            <button
                              type="button"
                              className="render-confirm-btn"
                              disabled={chatBusy || insufficient || activeCount === 0}
                              onClick={() => void handleConfirmRenderPlan(m)}
                            >
                              {zh
                                ? activeCount > 1
                                  ? `开始制作（${activeCount} 张）`
                                  : '开始制作'
                                : activeCount > 1
                                  ? `Render (${activeCount})`
                                  : 'Render'}
                            </button>
                            <button
                              type="button"
                              className="render-cancel-btn"
                              disabled={chatBusy}
                              onClick={() =>
                                setMessages((prev) =>
                                  prev.map((item) =>
                                    item.id === m.id
                                      ? { ...item, renderPlanStatus: 'dismissed' as const }
                                      : item
                                  )
                                )
                              }
                            >
                              {zh ? '继续调整' : 'Adjust first'}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                  {m.choices && m.choices.length > 0 && (
                    <div className="chat-choices">
                      {m.choices.map((ch, idx) => (
                        <button
                          key={`${ch.label}_${idx}`}
                          type="button"
                          className="chat-choice-btn"
                          disabled={chatBusy}
                          onClick={() => handleSelectChoice(ch)}
                        >
                          <span className="chat-choice-head">
                            <span>{ch.label}</span>
                            {ch.palette && ch.palette.length > 0 && (
                              <span className="choice-palette" aria-hidden="true">
                                {ch.palette.slice(0, 4).map((hex) => (
                                  <i key={hex} style={{ background: hex }} />
                                ))}
                              </span>
                            )}
                          </span>
                          {ch.description && <span className="chat-choice-desc">{ch.description}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            {uploadError && <p role="alert">{uploadError}</p>}
            {chatError && <p role="alert">{chatError}</p>}
            {chatBusy && (
              <p role="status">
                {renderingConfirmed
                  ? renderBatchProgress
                    ? zh
                      ? `正在用 Nano Banana 3 制作第 ${renderBatchProgress.current}/${renderBatchProgress.total} 张…`
                      : `Rendering image ${renderBatchProgress.current}/${renderBatchProgress.total} with Nano Banana 3…`
                    : zh
                      ? '正在用 Nano Banana 3 制作画面…'
                      : 'Rendering with Nano Banana 3…'
                  : zh
                    ? '正在构思方案…'
                    : 'Drafting plan…'}
              </p>
            )}
            <span ref={chatEndRef} />
          </div>
          {!ownerId ? (
            <div className="chat-auth-card">
              <p>
                {zh
                  ? '登录后即可通过对话直接生成或修改图片，新用户赠送 75 积分。'
                  : 'Sign in to generate or edit store assets via chat. New accounts include 75 free credits.'}
              </p>
              <button
                type="button"
                onClick={() => onRequireSignIn?.()}
              >
                <LogIn size={15} />
                <span>{zh ? '登录开始对话生图' : 'Sign in to chat'}</span>
              </button>
            </div>
          ) : (
            <EditComposer
              zh={zh}
              picker={picker}
              onSelect={
                canPick
                  ? () => {
                      preparePicker();
                      void picker.start();
                    }
                  : undefined
              }
              attachments={attachedRefs}
              uploadingAttachments={refUploading}
              onAddFiles={(files) => void handleAttachRefFiles(files)}
              onRemoveAttachment={(idx) =>
                setAttachedByScope((prev) => ({
                  ...prev,
                  [scope]: (prev[scope] || []).filter((_, i) => i !== idx),
                }))
              }
              busy={chatBusy || batchProgress.active}
              value={chatInput}
              change={setChatInput}
              submit={() => void sendChatMessage(chatInput)}
              price={formatCredits(picker.selection ? IMAGE_PRICES['2K'] : imageCost, zh)}
              suggest={!thread.length && !chatInput}
              suggestions={chatSuggestions}
              placeholder={
                !currentTargetImage
                  ? zh
                    ? '描述你想生成的画面、风格，或上传/粘贴参考图…'
                    : 'Describe what to generate or attach a reference image…'
                  : undefined
              }
            />
          )}
        </div>
      </div>
    </div>
  );
};
