import {cssBox,PendingEditsBar,RegionLayer,useRegionPicker} from './RegionPicker';
import {buildBatchRegionPayload,regionPayload,renderedSource,type PendingEdit} from '../utils/regionSelection';
import {prepareChatEdit,restoreFrame,canRestoreFrame,type FrameUndo} from '../utils/chatEdit';
import {EditComposer} from './EditComposer';
import {formatCredits,IMAGE_PRICES} from '../utils/renderPrice';
import { getDefaultCanvasFill, renderOpaquePngBlob } from '../utils/opaquePng';
import { accountFetch } from '../lib/firebase';
import { readScreenshots } from '../utils/readScreenshots';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  PanelsTopLeft,
  Plus,
  Archive,
  Check,
  Eye,
  Globe,
  ImagePlus,
  LayoutTemplate,
  Loader2,
  Maximize2,
  RotateCcw,
  Search,
  MessageSquare,
  SlidersHorizontal,

  X,
} from 'lucide-react';
import type {
  DerivedSizeId,
  ImageResolutionTier,
  ListingProject,
  LocaleTranslationBundle,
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
  renderDerivedSizePngBlob,
  resolveOverlayForSlot,
} from '../utils/canvasOverlayRenderer';
import {
  STORE_LOCALES_CATALOG,
  TOP_10_OVERSEAS_LOCALES,
  buildFastlaneLocaleEntries,
  buildLocaleSlotPngPath,
  clampTranslationBundle,
} from '../utils/localizationBatch';
import {
  DERIVED_SIZE_PRESETS,
  buildDerivedSizeSlotPath,
  getDerivedSizePreset,
} from '../utils/multiSizeDerivation';
import { downloadZip, type ZipEntryInput } from '../utils/zipExporter';
import './studio.css';
import { SafeImage } from './SafeImage';
import { GoogleLogo } from './GoogleLogo';
import type { BatchRemakeProgress } from './VisualWorkbenchPanel';

interface StudioCanvasViewProps extends StudioCanvasCreditProps {
  initialScreen?: number;
  project: ListingProject;
  templates: StoreTemplate[];
  platform: PlatformId;
  locale: Locale;
  strings: StudioStrings['studio'];
  onUpdateProject: (updater: (prev: ListingProject) => ListingProject) => void;
  onOpenTemplates: () => void;
  onRequireSignIn?: () => void;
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
    const img = new Image();
    setSource(null);
    setFailed(false);
    img.crossOrigin = 'anonymous';
    img.onload = () => setSource(img);
    img.onerror = () => setFailed(true);
    img.src = slot.imageUrl;
    return () => {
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
}) => {
  if (!slot.imageUrl)
    return (
      <div className="absolute inset-0 rounded-[inherit] flex flex-col gap-2 items-center justify-center border border-dashed border-slate-300 bg-white text-slate-500 hover:bg-blue-50 hover:text-blue-600 text-xs">
        <ImagePlus size={21} />
        <span>
          {locale === 'zh' ? '添加截图' : 'Add screen'} {slot.slotIndex}
        </span>
      </div>
    );
  const overlay = resolveOverlayForSlot(slot, platform, project.visualTrack);
  return (
    <>
      {overlay.enabled || overlay.deviceBezel !== 'none' ? (
        <CompositePreview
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

export const StudioCanvasView: React.FC<StudioCanvasViewProps> = ({
  project,
  templates,
  platform,
  locale,
  strings,
  initialScreen = 1,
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
  const [uploadError, setUploadError] = useState('');
  const [exportWarning, setExportWarning] = useState('');
  const [appleMode, setAppleMode] = useState<'search_3up' | 'product_page'>('search_3up');
  const [showSafeGuides, setShowSafeGuides] = useState(true);
  const [showFieldsDrawer, setShowFieldsDrawer] = useState(false);
  const [storeView, setStoreView] = useState(false);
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
  const [showLocalizePanel, setShowLocalizePanel] = useState(false);
  const workbenchImageSize: ImageResolutionTier = '1K';

  const [activePreviewLocale, setActivePreviewLocale] = useState<string>('source');
  const [selectedLocales, setSelectedLocales] = useState<string[]>([]);
  const [localeSearchQuery, setLocaleSearchQuery] = useState('');
  const [selectedDerivedSizes, setSelectedDerivedSizes] = useState<DerivedSizeId[]>([
    'iphone_6_9',
    'iphone_6_5',
    'ipad_13',
    'android_phone',
  ]);
  const [translateBusy, setTranslateBusy] = useState(false);
  const [translateError, setTranslateError] = useState('');
  const [translateSuccessMsg, setTranslateSuccessMsg] = useState('');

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

  const scope=target.platform+'-'+target.kind+'-'+(target.kind==='screenshot'?target.slotIndex:0);
  const [drafts,setDrafts]=useState<Record<string,string>>({});
  const chatInput=drafts[scope]||'';
  const setChatInput=(text:string)=>setDrafts(prev=>({...prev,[scope]:text}));
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState('');
  const [zipBusy, setZipBusy] = useState(false);
  const [zipMsg, setZipMsg] = useState('');
  const batchProgress: BatchRemakeProgress = {
    active: false,
    current: 0,
    total: 0,
  };

  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const thread=messages.filter(m=>m.scope===scope);
  const imageCost=IMAGE_PRICES[workbenchImageSize];
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  useEffect(()=>{
    const log=chatEndRef.current?.parentElement;
    if(log)log.scrollTop=log.scrollHeight;
  },[scope,thread.length,editing,chatError]);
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

  const canPick=!!currentTargetImage&&!showFieldsDrawer&&!showLocalizePanel&&!storeView;
  const picker=useRegionPicker({source:canPick&&ownerId?(activeSlot||currentTargetImage):null,scope:scope+activePreviewLocale,zh:locale==='zh',platform,ownerId,slotIndex:activeSlot?.slotIndex||1,render:renderSelectionPng,autoDetect:Boolean(ownerId)});
  const preparePicker=()=>{setEditing(false);setChatError('')};

  const availableTranslatedLocales = useMemo(
    () => Object.keys(project.translations || {}),
    [project.translations]
  );

  const filteredCatalogLocales = useMemo(() => {
    const q = localeSearchQuery.trim().toLowerCase();
    if (!q) return STORE_LOCALES_CATALOG;
    return STORE_LOCALES_CATALOG.filter(
      (item) =>
        item.code.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q) ||
        item.nativeLabel.toLowerCase().includes(q)
    );
  }, [localeSearchQuery]);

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
          ? '请先使用 Google 登录后再进行 AI 改图（注册即赠 100 积分）。'
          : 'Please sign in with Google to use AI editing (includes 100 free credits).'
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
          ? '请先使用 Google 登录后再进行 AI 改图（注册即赠 100 积分）。'
          : 'Please sign in with Google to use AI editing (includes 100 free credits).'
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

    if(activeTargetCopy.kind==='icon'&&!window.confirm(locale==='zh'?'图标修改会应用到三个商店，继续吗？':'Icon edits apply to all three stores. Continue?')){
      setChatInput(cleaned);
      return;
    }
    const userTurn: ChatTurn = {
      scope,id: `u_${Date.now()}`,
      role: 'user',
      text: selected?`[${selected.label}] ${cleaned}`:cleaned,
      targetLabel: targetMeta.label,
    };
    setMessages((prev) => [...prev, userTurn]);
    setChatBusy(true);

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
          palette: activeTemplate?.palette || [],
          locale,
          imageSize: workbenchImageSize,
          ownerId,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Gemini chat error');
      }
      if (data?.credits?.balanceUsd && onCreditsUpdated) {
        onCreditsUpdated(data.credits.balanceUsd);
      }

      const newImageUrl: string | undefined = selected?data.imageUrl:data.newImageUrl;
      if(selected&&!newImageUrl)throw new Error(zh?'未收到局部修改结果。':'Missing image edit result.');
      if(selected)setActivePreviewLocale('source');
      const copyPatch: StudioCopyPatch | undefined = data.copyPatch;

      const edit=prepareChatEdit(project,activeTargetCopy,newImageUrl,copyPatch,!!selected);
      if (newImageUrl || copyPatch) {
        onUpdateProject(prev=>{
          if(getTargetImageUrl(prev,activeTargetCopy)!==previousUrl)return prev;
          if(prev===project)return edit.result;
          return prepareChatEdit(prev,activeTargetCopy,newImageUrl,copyPatch,!!selected).result;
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
      };
      setMessages((prev) => [...prev, assistantTurn]);
    } catch (err) {
      setMessages(prev=>prev.filter(turn=>turn.id!==userTurn.id));
      setChatInput(cleaned);
      setChatError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setChatBusy(false);
    }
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

    if (!getTargetImageUrl(project, asset)) {
      // The input change event fires in a later task, after the selection is committed.
      slotUploadRef.current?.click();
    }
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

  const handleTranslateBatch = async () => {
    if (translateBusy || selectedLocales.length === 0) return;
    if (!ownerId) {
      setTranslateError(
        zh ? '请先使用 Google 登录后再批量翻译。' : 'Please sign in with Google to translate.'
      );
      onRequireSignIn?.();
      return;
    }
    setTranslateBusy(true);
    setTranslateError('');
    setTranslateSuccessMsg('');

    const slotsToTranslate = activePlatformSlots.slice(0, 5);
    const appName =
      platform === 'harmonyos'
        ? project.harmonyOs.appName
        : platform === 'google_play'
          ? project.googlePlay.title
          : project.apple.title;
    const metaSubtitle =
      platform === 'harmonyos'
        ? project.harmonyOs.briefIntro
        : platform === 'google_play'
          ? project.googlePlay.shortDescription
          : project.apple.subtitle;
    const metaDescription =
      platform === 'harmonyos'
        ? project.harmonyOs.fullDescription
        : platform === 'google_play'
          ? project.googlePlay.fullDescription
          : project.apple.description;

    try {
      const resp = await accountFetch('/api/ai/translate-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform,
          appName,
          sourceLocale: locale === 'zh' ? 'zh-Hans' : 'en-US',
          targetLocales: selectedLocales,
          slots: slotsToTranslate.map((s) => ({
            slotIndex: s.slotIndex,
            headline: s.headline,
            subline: s.subline,
          })),
          metadata: {
            title: appName,
            subtitle: metaSubtitle,
            description: metaDescription,
          },
          ownerId,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Batch translation failed');
      }
      if (data?.credits?.balanceUsd && onCreditsUpdated) {
        onCreditsUpdated(data.credits.balanceUsd);
      }

      const incoming = (data.translations || {}) as Record<string, LocaleTranslationBundle>;
      onUpdateProject((prev) => ({
        ...prev,
        translations: {
          ...(prev.translations || {}),
          ...incoming,
        },
        updatedAtIso: new Date().toISOString(),
      }));
      const count = Object.keys(incoming).length;
      setTranslateSuccessMsg(
        locale === 'zh'
          ? `已完成 ${count} 个语言变体（1 次调用 · 预览切换 0 积分）`
          : `Translated ${count} locales in 1 call · Switch preview at 0 credits`
      );
    } catch (err) {
      setTranslateError(err instanceof Error ? err.message : 'Batch translation failed');
    } finally {
      setTranslateBusy(false);
    }
  };

  const missingLocales = selectedLocales.filter((code) => !project.translations?.[code]);
  const handleExportBatchZip = async () => {
    if (zipBusy || missingLocales.length) return;
    setZipBusy(true);
    setZipMsg(locale === 'zh' ? '多语言打包中...' : 'Batch ZIP...');
    setExportWarning('');
    const entries: ZipEntryInput[] = [];
    const warnings: string[] = [];
    const bgFill = getDefaultCanvasFill();
    const slots = activePlatformSlots.filter((s) => s.imageUrl).slice(0, 5);

    try {
      await appendBaseKitEntries(entries, warnings);

      const totalBatch =
        selectedLocales.length * slots.length + selectedDerivedSizes.length * slots.length;
      let doneBatch = 0;

      // 1. Render every selected locale's 5 slots + Fastlane metadata
      for (const localeCode of selectedLocales) {
        const existingBundle = project.translations?.[localeCode];
        if (!existingBundle) continue;
        const effectiveBundle = clampTranslationBundle(existingBundle, platform);

        for (const slot of slots) {
          doneBatch += 1;
          setZipMsg(`ZIP ${doneBatch}/${Math.max(1, totalBatch)}`);
          if (!slot.imageUrl) continue;
          const localizedSlot = effectiveBundle.slots.find((s) => s.slotIndex === slot.slotIndex);
          const headline = localizedSlot?.headline ?? slot.headline;
          const subline = localizedSlot?.subline ?? slot.subline;
          const resolvedOverlay = resolveOverlayForSlot(slot, platform, project.visualTrack);
          const localeOverlay: SlotOverlayConfig = {
            ...resolvedOverlay,
            enabled:
              resolvedOverlay.enabled || Boolean(existingBundle && (headline.trim() || subline.trim())),
          };

          try {
            const blob = await renderCompositeSlotPngBlob({
              imageUrl: slot.imageUrl,
              width: slot.width || 1080,
              height: slot.height || 1920,
              headline,
              subline,
              overlay: localeOverlay,
              dir: effectiveBundle.dir,
              bgFill,
            });
            entries.push({
              name: buildLocaleSlotPngPath(localeCode, slot.slotIndex),
              data: blob,
            });
          } catch {
            warnings.push(`Skipped ${localeCode} slot ${slot.slotIndex} (CORS/load error)`);
          }
        }

        const fastlaneEntries = buildFastlaneLocaleEntries(
          platform,
          localeCode,
          effectiveBundle,
          project
        );
        for (const fe of fastlaneEntries) {
          entries.push(fe);
        }
      }

      // 2. Render every selected derived size's 5 slots
      for (const sizeId of selectedDerivedSizes) {
        const preset = getDerivedSizePreset(sizeId);
        for (const slot of slots) {
          doneBatch += 1;
          setZipMsg(`ZIP ${doneBatch}/${Math.max(1, totalBatch)}`);
          if (!slot.imageUrl) continue;
          const { headline, subline, dir } = resolveSlotDisplayCopy(slot, activePreviewLocale, project);
          const resolvedOverlay = resolveOverlayForSlot(slot, platform, project.visualTrack);
          try {
            const blob = await renderDerivedSizePngBlob({
              imageUrl: slot.imageUrl,
              targetPreset: preset,
              headline,
              subline,
              overlay: resolvedOverlay,
              dir,
              bgFill,
            });
            entries.push({
              name: buildDerivedSizeSlotPath(sizeId, slot.slotIndex),
              data: blob,
            });
          } catch {
            warnings.push(`Skipped size ${sizeId} slot ${slot.slotIndex} (CORS/load error)`);
          }
        }
      }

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

      await downloadZip(entries, `${project.slug}_${platform}_batch_kit.zip`);
      setZipMsg(locale === 'zh' ? '全量批次 ZIP 已导出' : 'Batch ZIP Ready');
      setTimeout(() => setZipMsg(''), 3000);
    } catch (err) {
      setZipMsg(err instanceof Error ? err.message : 'Batch ZIP Error');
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
  const inPanel = showLocalizePanel || showFieldsDrawer;
  const noticeError = currentTargetImage ? '' : chatError;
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
    />
  );
  const templateName =
    project.promoDraft?.reference?.[locale] ||
    activeTemplate?.realListing?.trackName ||
    activeTemplate?.sourceAppName ||
    (locale === 'en' && activeTemplate?.nameEn) ||
    activeTemplate?.name ||
    (zh ? '版式参考' : 'Layout references');
  const openDocument = (which: 'listing' | 'locales') => {
    setShowFieldsDrawer(which === 'listing' && !showFieldsDrawer);
    setShowLocalizePanel(which === 'locales' && !showLocalizePanel);
  };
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
              aria-pressed={!storeView && !inPanel}
              onClick={() => {
                setStoreView(false);
                setShowFieldsDrawer(false);
                setShowLocalizePanel(false);
              }}
            >
              <PanelsTopLeft size={15} />
              {zh ? '画布' : 'Canvas'}
            </button>
            <button
              aria-pressed={storeView && !inPanel}
              onClick={() => {
                if (activeIndex > 2 || target.kind === 'header') setAppleMode('product_page');
                else if (target.kind === 'search_banner') setAppleMode('search_3up');
                setStoreView(true);
                setShowFieldsDrawer(false);
                setShowLocalizePanel(false);
              }}
            >
              <Eye size={15} />
              {zh ? '商店预览' : 'Preview'}
            </button>
          </div>
          <div className="desk-options">
            <button
              aria-label={showFieldsDrawer ? strings.closeMeta : strings.editMeta}
              title={strings.editMeta}
              aria-pressed={showFieldsDrawer}
              onClick={() => openDocument('listing')}
            >
              <SlidersHorizontal size={16} />
              <span>{showFieldsDrawer ? strings.closeMeta : strings.editMeta}</span>
            </button>
            <button
              aria-label={strings.localizeMultiSize}
              title={strings.localizeMultiSize}
              aria-pressed={showLocalizePanel}
              onClick={() => openDocument('locales')}
            >
              <Globe size={16} />
              <span>{zh ? '语言与尺寸' : 'Languages & sizes'}</span>
            </button>
            <button
              className="zip-action"
              disabled={zipBusy || !hasExportableAsset}
              aria-label={zh ? '打包导出 (ZIP)' : 'Export All (ZIP)'}
              onClick={() => void handleExportAllZip()}
            >
              {zipBusy ? <Loader2 size={15} className="animate-spin" /> : <Archive size={15} />}
              <span>{zh ? '导出' : 'Export'}</span> ZIP
            </button>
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
        {inPanel && (
          <div className="desk-document">
            {/* R4: Multi-Locale Batch Translation & Multi-Size Auto-Derivation Panel */}
            {showLocalizePanel && (
              <div className="max-w-[920px] mx-auto bg-[var(--lc-light-surface)] rounded-2xl border border-[var(--lc-light-border)] p-4 space-y-3.5 animate-fade-up">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--lc-light-border)]">
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4 text-[var(--lc-light-text)]" />
                    <span className="text-xs font-bold text-[var(--lc-light-text)]">
                      {strings.localizeMultiSize}
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--lc-light-surface-subtle)] border border-[var(--lc-light-border)] text-[var(--lc-light-text-muted)] tabular-nums">
                      {selectedLocales.length}/{STORE_LOCALES_CATALOG.length} locales
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedLocales([...TOP_10_OVERSEAS_LOCALES])}
                      className="h-7 px-2.5 rounded-md border border-[var(--lc-light-border-strong)] bg-[var(--lc-light-bg)] hover:bg-[var(--lc-light-surface-subtle)] text-[11px] font-medium text-[var(--lc-light-text)] transition-colors"
                    >
                      {strings.top10Overseas}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedLocales([])}
                      className="h-7 px-2 rounded-md border border-[var(--lc-light-border)] text-[11px] text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)] transition-colors"
                    >
                      {locale === 'zh' ? '清空' : 'Clear'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowLocalizePanel(false)}
                      aria-label={zh ? '关闭' : 'Close'}
                      className="text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Searchable 80+ Store Locales Grid */}
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[var(--lc-light-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={localeSearchQuery}
                      onChange={(e) => setLocaleSearchQuery(e.target.value)}
                      placeholder={strings.searchLocalesPlaceholder}
                      className="w-full h-8 pl-8 pr-3 text-xs bg-[var(--lc-light-bg)] border border-[var(--lc-light-border)] rounded-lg text-[var(--lc-light-text)] placeholder:text-[var(--lc-light-text-muted)] focus:outline-none focus:border-[var(--lc-accent)]"
                    />
                  </div>

                  <div className="max-h-36 overflow-y-auto grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-1.5 pr-1">
                    {filteredCatalogLocales.map((spec) => {
                      const checked = selectedLocales.includes(spec.code);
                      const translated = Boolean(project.translations?.[spec.code]);
                      return (
                        <button
                          key={spec.code}
                          type="button"
                          onClick={() =>
                            setSelectedLocales((prev) =>
                              prev.includes(spec.code)
                                ? prev.filter((c) => c !== spec.code)
                                : [...prev, spec.code]
                            )
                          }
                          className={`px-2 py-1.5 rounded-lg border text-left transition-colors flex items-center justify-between gap-1 ${
                            checked
                              ? 'border-[var(--lc-accent)] bg-[var(--lc-light-surface-subtle)] text-[var(--lc-light-text)]'
                              : 'border-[var(--lc-light-border)] bg-[var(--lc-light-bg)] text-[var(--lc-light-text-muted)] hover:border-[var(--lc-light-border-strong)]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] font-mono font-semibold truncate flex items-center gap-1">
                              <span>{spec.code}</span>
                              {spec.dir === 'rtl' && (
                                <span className="text-[9px] px-1 rounded bg-[var(--lc-light-surface)] border border-[var(--lc-light-border)]">
                                  RTL
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] truncate opacity-80">{spec.nativeLabel}</div>
                          </div>
                          <span className="shrink-0 flex items-center gap-0.5">
                            {translated && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-[var(--lc-status-ok)]"
                                title="Translated"
                              />
                            )}
                            {checked && <Check className="w-3 h-3 text-[var(--lc-accent)]" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Active Preview Locale Switcher (0 credits) */}
                {availableTranslatedLocales.length > 0 && (
                  <div className="pt-2 border-t border-[var(--lc-light-border)] flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-medium text-[var(--lc-light-text-muted)] mr-1">
                      {strings.activeLocaleLabel} ({zh ? '0 积分' : '0 credits'}):
                    </span>
                    <button
                      type="button"
                      onClick={() => setActivePreviewLocale('source')}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono border transition-colors ${
                        activePreviewLocale === 'source'
                          ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)] border-[var(--lc-accent)]'
                          : 'bg-[var(--lc-light-bg)] text-[var(--lc-light-text)] border-[var(--lc-light-border)]'
                      }`}
                    >
                      {strings.sourceLocale}
                    </button>
                    {availableTranslatedLocales.map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => setActivePreviewLocale(code)}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-mono border transition-colors ${
                          activePreviewLocale === code
                            ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)] border-[var(--lc-accent)]'
                            : 'bg-[var(--lc-light-bg)] text-[var(--lc-light-text)] border-[var(--lc-light-border)] hover:border-[var(--lc-light-border-strong)]'
                        }`}
                      >
                        {code}
                      </button>
                    ))}
                  </div>
                )}

                {/* Multi-Size Auto-Derivation Checkboxes */}
                <div className="pt-2 border-t border-[var(--lc-light-border)] space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--lc-light-text)]">
                    <Maximize2 className="w-3.5 h-3.5 text-[var(--lc-light-text-muted)]" />
                    <span>{strings.derivedSizesLabel}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {DERIVED_SIZE_PRESETS.map((preset) => {
                      const checked = selectedDerivedSizes.includes(preset.id);
                      return (
                        <label
                          key={preset.id}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer transition-colors ${
                            checked
                              ? 'border-[var(--lc-accent)] bg-[var(--lc-light-surface-subtle)] text-[var(--lc-light-text)] font-medium'
                              : 'border-[var(--lc-light-border)] bg-[var(--lc-light-bg)] text-[var(--lc-light-text-muted)]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedDerivedSizes((prev) =>
                                e.target.checked
                                  ? [...prev, preset.id]
                                  : prev.filter((id) => id !== preset.id)
                              )
                            }
                            className="accent-[var(--lc-accent)]"
                          />
                          <span className="font-mono tabular-nums">{preset.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {missingLocales.length > 0 && (
                  <p className="text-xs text-amber-800">
                    {locale === 'zh'
                      ? `还有 ${missingLocales.length} 种语言没有译文。请先翻译，或取消选择以仅导出尺寸。`
                      : `${missingLocales.length} selected languages still need translations. Translate first or clear the selection to export sizes only.`}
                  </p>
                )}
                {translateError && (
                  <div
                    role="alert"
                    className="text-xs text-[var(--lc-status-err)] bg-[var(--lc-light-surface-subtle)] border border-[var(--lc-light-border-strong)] rounded-lg px-3 py-2"
                  >
                    {translateError}
                  </div>
                )}
                {translateSuccessMsg && (
                  <div className="text-xs text-[var(--lc-light-text)] bg-[var(--lc-light-surface-subtle)] border border-[var(--lc-status-ok)] rounded-lg px-3 py-2">
                    {translateSuccessMsg}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={translateBusy || selectedLocales.length === 0}
                    onClick={() => void handleTranslateBatch()}
                    className="h-8 px-3 rounded-lg border border-[var(--lc-light-border-strong)] bg-[var(--lc-light-bg)] hover:bg-[var(--lc-light-surface-subtle)] disabled:opacity-50 text-xs font-medium text-[var(--lc-light-text)] inline-flex items-center gap-1.5 transition-colors"
                  >
                    {translateBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Globe className="w-3.5 h-3.5" />
                    )}
                    {translateBusy ? strings.translatingSlots : strings.translateAllSlots}
                  </button>

                  <button
                    type="button"
                    disabled={
                      zipBusy ||
                      !hasArtwork ||
                      !!missingLocales.length ||
                      (selectedLocales.length === 0 && selectedDerivedSizes.length === 0)
                    }
                    onClick={() => void handleExportBatchZip()}
                    className="h-8 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-opacity"
                  >
                    {zipBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Archive className="w-3.5 h-3.5" />
                    )}
                    {zipBusy ? zipMsg : strings.exportBatchZip}
                  </button>
                </div>
              </div>
            )}

            {/* Collapsible Minimal Fields Editor */}
            {showFieldsDrawer && (
              <div className="max-w-[920px] mx-auto bg-[var(--lc-light-surface)] rounded-2xl border border-[var(--lc-light-border)] p-4 space-y-3 animate-fade-up">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--lc-light-text)]">
                    {platform === 'apple'
                      ? 'Apple App Store'
                      : platform === 'google_play'
                        ? 'Google Play'
                        : 'HarmonyOS'}
                  </span>
                  <button
                    type="button"
                    aria-label={zh ? '关闭资料' : 'Close listing'}
                    onClick={() => setShowFieldsDrawer(false)}
                    className="text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {platform === 'apple' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="space-y-1">
                      <span className="text-[11px] font-medium text-[var(--lc-light-text-muted)] flex justify-between">
                        <span>Title</span>
                        <span className="font-mono tabular-nums">{project.apple.title.length}/30</span>
                      </span>
                      <input
                        value={project.apple.title}
                        onChange={(e) =>
                          onUpdateProject((prev) => ({
                            ...prev,
                            apple: { ...prev.apple, title: e.target.value },
                          }))
                        }
                        className="w-full h-9 px-2.5 text-xs bg-[var(--lc-light-bg)] text-[var(--lc-light-text)] border border-[var(--lc-light-border)] rounded-lg focus:outline-none focus:border-[var(--lc-accent)]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-medium text-[var(--lc-light-text-muted)] flex justify-between">
                        <span>Subtitle</span>
                        <span className="font-mono tabular-nums">
                          {project.apple.subtitle.length}/30
                        </span>
                      </span>
                      <input
                        value={project.apple.subtitle}
                        onChange={(e) =>
                          onUpdateProject((prev) => ({
                            ...prev,
                            apple: { ...prev.apple, subtitle: e.target.value },
                          }))
                        }
                        className="w-full h-9 px-2.5 text-xs bg-[var(--lc-light-bg)] text-[var(--lc-light-text)] border border-[var(--lc-light-border)] rounded-lg focus:outline-none focus:border-[var(--lc-accent)]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-medium text-[var(--lc-light-text-muted)] flex justify-between">
                        <span>Keywords</span>
                        <span className="font-mono tabular-nums">
                          {project.apple.keywords.length}/100
                        </span>
                      </span>
                      <input
                        value={project.apple.keywords}
                        onChange={(e) =>
                          onUpdateProject((prev) => ({
                            ...prev,
                            apple: { ...prev.apple, keywords: e.target.value },
                          }))
                        }
                        className="w-full h-9 px-2.5 text-xs font-mono bg-[var(--lc-light-bg)] text-[var(--lc-light-text)] border border-[var(--lc-light-border)] rounded-lg focus:outline-none focus:border-[var(--lc-accent)]"
                      />
                    </label>
                  </div>
                )}

                {platform === 'google_play' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="text-[11px] font-medium text-[var(--lc-light-text-muted)] flex justify-between">
                        <span>Title</span>
                        <span className="font-mono tabular-nums">
                          {project.googlePlay.title.length}/30
                        </span>
                      </span>
                      <input
                        value={project.googlePlay.title}
                        onChange={(e) =>
                          onUpdateProject((prev) => ({
                            ...prev,
                            googlePlay: { ...prev.googlePlay, title: e.target.value },
                          }))
                        }
                        className="w-full h-9 px-2.5 text-xs bg-[var(--lc-light-bg)] text-[var(--lc-light-text)] border border-[var(--lc-light-border)] rounded-lg focus:outline-none focus:border-[var(--lc-accent)]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-medium text-[var(--lc-light-text-muted)] flex justify-between">
                        <span>Short Description</span>
                        <span className="font-mono tabular-nums">
                          {project.googlePlay.shortDescription.length}/80
                        </span>
                      </span>
                      <input
                        value={project.googlePlay.shortDescription}
                        onChange={(e) =>
                          onUpdateProject((prev) => ({
                            ...prev,
                            googlePlay: {
                              ...prev.googlePlay,
                              shortDescription: e.target.value,
                            },
                          }))
                        }
                        className="w-full h-9 px-2.5 text-xs bg-[var(--lc-light-bg)] text-[var(--lc-light-text)] border border-[var(--lc-light-border)] rounded-lg focus:outline-none focus:border-[var(--lc-accent)]"
                      />
                    </label>
                  </div>
                )}

                {platform === 'harmonyos' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="text-[11px] font-medium text-[var(--lc-light-text-muted)] flex justify-between">
                        <span>App Name</span>
                        <span className="font-mono tabular-nums">
                          {project.harmonyOs.appName.length}/30
                        </span>
                      </span>
                      <input
                        value={project.harmonyOs.appName}
                        onChange={(e) =>
                          onUpdateProject((prev) => ({
                            ...prev,
                            harmonyOs: { ...prev.harmonyOs, appName: e.target.value },
                          }))
                        }
                        className="w-full h-9 px-2.5 text-xs bg-[var(--lc-light-bg)] text-[var(--lc-light-text)] border border-[var(--lc-light-border)] rounded-lg focus:outline-none focus:border-[var(--lc-accent)]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-medium text-[var(--lc-light-text-muted)] flex justify-between">
                        <span>Brief Intro (≤17)</span>
                        <span className="font-mono tabular-nums">
                          {project.harmonyOs.briefIntro.length}/17
                        </span>
                      </span>
                      <input
                        value={project.harmonyOs.briefIntro}
                        onChange={(e) =>
                          onUpdateProject((prev) => ({
                            ...prev,
                            harmonyOs: { ...prev.harmonyOs, briefIntro: e.target.value },
                          }))
                        }
                        className="w-full h-9 px-2.5 text-xs bg-[var(--lc-light-bg)] text-[var(--lc-light-text)] border border-[var(--lc-light-border)] rounded-lg focus:outline-none focus:border-[var(--lc-accent)]"
                      />
                    </label>
                  </div>
                )}

                <label className="block text-xs text-zinc-400">
                  {locale === 'zh' ? '应用描述' : 'Description'}
                  <textarea
                    rows={4}
                    className="mt-2 block w-full rounded-lg border border-white/10 p-3 text-sm bg-black/30 text-zinc-100"
                    value={
                      platform === 'apple'
                        ? project.apple.description
                        : platform === 'google_play'
                          ? project.googlePlay.fullDescription
                          : project.harmonyOs.fullDescription
                    }
                    onChange={(e) => {
                      const value = e.target.value;
                      onUpdateProject((prev) =>
                        platform === 'apple'
                          ? { ...prev, apple: { ...prev.apple, description: value } }
                          : platform === 'google_play'
                            ? { ...prev, googlePlay: { ...prev.googlePlay, fullDescription: value } }
                            : { ...prev, harmonyOs: { ...prev.harmonyOs, fullDescription: value } }
                      );
                    }}
                  />
                </label>
                {/* Compliance Quick Switches */}
                <div className="pt-2 border-t border-[var(--lc-light-border)] flex flex-wrap gap-3 text-[11px] text-[var(--lc-light-text)]">
                  {platform === 'apple' && (
                    <>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={project.apple.hasUIScene}
                          onChange={(e) =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              apple: { ...prev.apple, hasUIScene: e.target.checked },
                            }))
                          }
                          className="accent-[var(--lc-accent)]"
                        />
                        UIScene Lifecycle
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={project.apple.hasPrivacyManifest}
                          onChange={(e) =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              apple: { ...prev.apple, hasPrivacyManifest: e.target.checked },
                            }))
                          }
                          className="accent-[var(--lc-accent)]"
                        />
                        PrivacyInfo.xcprivacy
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={project.monetization.attEnabled}
                          onChange={(e) =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              monetization: {
                                ...prev.monetization,
                                attEnabled: e.target.checked,
                                appPrivacyTracksUser: e.target.checked,
                              },
                            }))
                          }
                          className="accent-[var(--lc-accent)]"
                        />
                        ATT + Tracking Aligned
                      </label>
                    </>
                  )}
                  {platform === 'google_play' && (
                    <>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={project.googlePlay.supports16kbPageSize}
                          onChange={(e) =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              googlePlay: {
                                ...prev.googlePlay,
                                supports16kbPageSize: e.target.checked,
                              },
                            }))
                          }
                          className="accent-[var(--lc-accent)]"
                        />
                        16KB Page Size
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={!project.googlePlay.hasExtractNativeLibsTrue}
                          onChange={(e) =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              googlePlay: {
                                ...prev.googlePlay,
                                hasExtractNativeLibsTrue: !e.target.checked,
                              },
                            }))
                          }
                          className="accent-[var(--lc-accent)]"
                        />
                        No extractNativeLibs=&quot;true&quot;
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={project.googlePlay.dataSafetyAligned}
                          onChange={(e) =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              googlePlay: {
                                ...prev.googlePlay,
                                adIdDeclared: e.target.checked,
                                dataSafetyAligned: e.target.checked,
                              },
                            }))
                          }
                          className="accent-[var(--lc-accent)]"
                        />
                        AD_ID &amp; Data Safety
                      </label>
                    </>
                  )}
                  {platform === 'harmonyos' && (
                    <>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={project.harmonyOs.icpRegisteredForHarmony}
                          onChange={(e) =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              harmonyOs: {
                                ...prev.harmonyOs,
                                icpRegisteredForHarmony: e.target.checked,
                              },
                            }))
                          }
                          className="accent-[var(--lc-accent)]"
                        />
                        {locale === 'zh' ? '鸿蒙专项 ICP 备案' : 'HarmonyOS ICP'}
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={project.harmonyOs.copyrightMatched}
                          onChange={(e) =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              harmonyOs: {
                                ...prev.harmonyOs,
                                copyrightMatched: e.target.checked,
                              },
                            }))
                          }
                          className="accent-[var(--lc-accent)]"
                        />
                        {locale === 'zh' ? '软著名称一致' : 'Copyright Matched'}
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={
                            project.harmonyOs.equalWeightPrivacyDialog &&
                            project.harmonyOs.zeroPreConsentSdk
                          }
                          onChange={(e) =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              harmonyOs: {
                                ...prev.harmonyOs,
                                equalWeightPrivacyDialog: e.target.checked,
                                zeroPreConsentSdk: e.target.checked,
                              },
                            }))
                          }
                          className="accent-[var(--lc-accent)]"
                        />
                        {locale === 'zh' ? '隐私弹窗与零提前初始化' : 'Privacy & Zero Pre-Consent SDK'}
                      </label>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
        {!inPanel && !storeView && (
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
                  if(!primary&&!slot.imageUrl)return null;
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
                      data-empty={!slot.imageUrl}
                      className="artboard"
                      aria-label={primary ? proofLabel : name}
                      title={primary ? proofLabel : name}
                      onClick={() => (primary ? inspectActive() : selectScreen(index))}
                    >
                      {slot.imageUrl ? (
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
                      <SafeImage src={src} alt="" className="w-full h-full object-cover" />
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
              {activePlatformSlots.map((slot, i) => (
                <button
                  key={slot.id}
                  aria-label={(zh ? '选择截图 ' : 'Select screen ') + (i + 1)}
                  aria-pressed={currentOrdinal === i + 1}
                  onClick={() => selectScreen(i)}
                >
                  {slot.imageUrl ? (
                    <SafeImage src={slot.imageUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <Plus size={15} />
                  )}
                </button>
              ))}
            </div>
          </>
        )}
        {!inPanel && storeView && (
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
      <div className="studio-inspector" data-open={editing}>
        <div className="inspector-tabs">
          <span className="inspector-title">{zh ? '对话' : 'Chat'}</span>
          <button className="dismiss-tools" onClick={() => setEditing(false)}>
            {zh ? '完成' : 'Done'}
          </button>
        </div>
        {!currentTargetImage ? (
          <div className="inspector-empty">
            <ImagePlus size={30} />
            <b>{targetMeta.label}</b>
            <p>
              {zh
                ? '添加图片后可通过对话或直接点击画面元素来修改。'
                : 'Add an image to edit via chat or by clicking elements on the canvas.'}
            </p>
            <button onClick={() => slotUploadRef.current?.click()}>
              {zh ? '选择图片' : 'Choose image'}
            </button>
            {uploadError && <p role="alert">{uploadError}</p>}
          </div>
        ) : (
          <div className="editor-chat">
            <header><SafeImage src={currentTargetImage} alt=""/><span>{targetMeta.label}</span>
              <button disabled={chatBusy} onClick={()=>slotUploadRef.current?.click()}><ImagePlus size={15}/>{zh?'替换':'Replace'}</button>
            </header>
            <div key={scope} className="chat-log" aria-live="polite">
              {picker.selection&&<p>{zh?`已选中「${picker.selection.label}」，可拖动移动位置、调整范围，或直接输入修改建议。`:`Selected "${picker.selection.label}". Drag to move, resize corners, or describe your edit.`}
              {activeSlot&&(activeSlot.overlay?.enabled||activeSlot.overlay?.deviceBezel&&activeSlot.overlay.deviceBezel!=='none')&&(zh?' 修改后，当前文字和边框将合并到图片中，可以撤销。':' The visible text and frame will be flattened. You can undo this edit.')}</p>}
              {!thread.length&&!picker.selection&&<><h3>{zh?'想怎么改这张图？':'What would you change?'}</h3>
              <p>{zh?'直接描述想要的效果，或直接在图上点选对象移动位置、输入修改建议。':'Describe your edit, or click any object on the image to move or edit it directly.'}</p></>}
              {thread.map(m=><p className={m.role==='user'?'chat-request':''} key={m.id}>{m.text}
                {m.newImageUrl&&<img src={m.newImageUrl} alt={zh?'修改结果':'Edited result'}/>}
                {((m.frameUndo&&canRestoreFrame(project,m.frameUndo))||(m.previousImageUrl&&m.newImageUrl===currentTargetImage))&&<button disabled={chatBusy} onClick={()=>handleRevertImage(m)}><RotateCcw size={14}/>{zh?'撤销这次改图':'Undo edit'}</button>}
              </p>)}
              {chatError&&<p role="alert">{chatError}</p>}
              {chatBusy&&thread.at(-1)?.role==='user'&&<p role="status">{zh?'正在处理这张图…':'Working on your image…'}</p>}
              <span ref={chatEndRef}/>
            </div>
            {!ownerId ? (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-center space-y-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                  {zh
                    ? '使用 Google 登录后即可直接点选画布对象或通过对话 AI 改图，新用户赠送 100 积分。'
                    : 'Sign in with Google to edit objects on the canvas or chat with AI. New accounts include 100 free credits.'}
                </p>
                <button
                  type="button"
                  onClick={() => onRequireSignIn?.()}
                  className="w-full h-10 px-4 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-xs transition-colors"
                >
                  <GoogleLogo size={16} />
                  <span>{zh ? 'Google 登录开始改图' : 'Sign in with Google to edit'}</span>
                </button>
              </div>
            ) : (
              <EditComposer zh={zh} picker={picker}
                onSelect={canPick?()=>{preparePicker();void picker.start()}:undefined}
                busy={chatBusy||batchProgress.active} value={chatInput} change={setChatInput} submit={()=>void sendChatMessage(chatInput)} price={formatCredits(picker.selection?IMAGE_PRICES['2K']:imageCost,zh)} suggest={!thread.length&&!chatInput}/>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
