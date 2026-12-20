import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  Download,
  Eye,
  EyeOff,
  Globe,
  ImagePlus,
  LayoutTemplate,
  Loader2,
  Maximize2,
  RotateCcw,
  Search,
  Send,
  SlidersHorizontal,
  Smartphone,
  Type,
  X,
} from 'lucide-react';
import type {
  BrandIngredientsKit,
  DecomposedLayer,
  DerivedSizeId,
  DeviceBezelKind,
  ImageResolutionTier,
  ListingProject,
  LocaleTranslationBundle,
  OverlayPosition,
  PlatformId,
  ScreenshotSlot,
  SlotOverlayConfig,
  StoreTemplate,
  StudioCanvasCreditProps,
} from '../types/storeListing';
import type { Locale, StudioStrings } from '../i18n/dictionary';
import {
  applyStudioChatPatch,
  createDefaultBrandIngredients,
  getTargetImageUrl,
  type EditableAssetTarget,
  type StudioCopyPatch,
} from '../utils/studioHelpers';
import {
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
  resolveLocaleSpec,
} from '../utils/localizationBatch';
import {
  DERIVED_SIZE_PRESETS,
  buildDerivedSizeSlotPath,
  getDerivedSizePreset,
} from '../utils/multiSizeDerivation';
import { downloadZip, type ZipEntryInput } from '../utils/zipExporter';
import { SafeImage } from './SafeImage';
import {
  VisualWorkbenchPanel,
  type BatchRemakeProgress,
} from './VisualWorkbenchPanel';

interface StudioCanvasViewProps extends StudioCanvasCreditProps {
  project: ListingProject;
  templates: StoreTemplate[];
  platform: PlatformId;
  locale: Locale;
  strings: StudioStrings['studio'];
  onUpdateProject: (updater: (prev: ListingProject) => ListingProject) => void;
  onOpenTemplates: () => void;
}

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  targetLabel?: string;
  newImageUrl?: string;
  previousImageUrl?: string;
  targetSnapshot?: EditableAssetTarget;
}

function getDefaultCanvasFill(): string {
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const token = getComputedStyle(document.documentElement)
      .getPropertyValue('--lc-dark-bg')
      .trim();
    if (token) return token;
  }
  return '#0E0E10';
}

async function renderOpaquePngBlob(
  imageUrl: string,
  targetW: number,
  targetH: number,
  bgFill?: string
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas unavailable'));
        return;
      }
      ctx.fillStyle = bgFill || getDefaultCanvasFill();
      ctx.fillRect(0, 0, targetW, targetH);

      const scale = Math.max(targetW / img.width, targetH / img.height);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      ctx.drawImage(
        img,
        (targetW - drawW) / 2,
        (targetH - drawH) / 2,
        drawW,
        drawH
      );

      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error('Export failed'));
          return;
        }
        resolve(blob);
      }, 'image/png');
    };
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = imageUrl;
  });
}

function isLightColorHex(hex: string): boolean {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return false;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.65;
}

function hexToRgbaString(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return `rgba(14, 14, 16, ${alpha})`;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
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
    activePreviewLocale !== 'source'
      ? project.translations?.[activePreviewLocale]
      : undefined;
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
  const resolvedOverlay = resolveOverlayForSlot(
    params.slot,
    params.platform,
    params.visualTrack
  );
  const effectiveOverlay: SlotOverlayConfig = params.forceCompositeText
    ? {
        ...resolvedOverlay,
        enabled:
          resolvedOverlay.enabled ||
          Boolean(params.headline.trim() || params.subline.trim()),
      }
    : resolvedOverlay;

  const shouldComposite =
    (effectiveOverlay.enabled &&
      Boolean(params.headline.trim() || params.subline.trim())) ||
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

interface StageScreenshotCardContentProps {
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
  platform,
  project,
  activePreviewLocale,
  scanning,
  batchProgress,
  imageClassName = 'w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]',
}) => {
  const resolvedOverlay = resolveOverlayForSlot(
    slot,
    platform,
    project.visualTrack
  );
  const { headline, subline, dir } = resolveSlotDisplayCopy(
    slot,
    activePreviewLocale,
    project
  );
  const useDeterministicChrome =
    resolvedOverlay.enabled || resolvedOverlay.deviceBezel !== 'none';

  const trimmedHeadline = headline.trim();
  const trimmedSubline = subline.trim();
  const hasOverlayText =
    resolvedOverlay.enabled && Boolean(trimmedHeadline || trimmedSubline);

  const scrimHex = isLightColorHex(resolvedOverlay.textColor)
    ? '#0E0E10'
    : '#FFFFFF';
  const scrimAlpha = Math.min(0.95, Math.max(0, resolvedOverlay.scrimOpacity));

  const scrimStyle: React.CSSProperties =
    resolvedOverlay.position === 'bottom'
      ? {
          bottom: 0,
          left: 0,
          right: 0,
          height: '42%',
          background: `linear-gradient(to top, ${hexToRgbaString(
            scrimHex,
            scrimAlpha
          )} 0%, ${hexToRgbaString(scrimHex, scrimAlpha * 0.45)} 60%, transparent 100%)`,
        }
      : resolvedOverlay.position === 'center'
        ? {
            top: '28%',
            left: 0,
            right: 0,
            height: '44%',
            background: `linear-gradient(to bottom, transparent 0%, ${hexToRgbaString(
              scrimHex,
              scrimAlpha * 0.85
            )} 50%, transparent 100%)`,
          }
        : {
            top: 0,
            left: 0,
            right: 0,
            height: '40%',
            background: `linear-gradient(to bottom, ${hexToRgbaString(
              scrimHex,
              scrimAlpha
            )} 0%, ${hexToRgbaString(scrimHex, scrimAlpha * 0.45)} 60%, transparent 100%)`,
          };

  const fontFamilyCss =
    resolvedOverlay.fontFamily === 'serif_accent'
      ? 'var(--font-serif-accent)'
      : resolvedOverlay.fontFamily === 'mono'
        ? 'var(--font-mono)'
        : 'var(--font-display)';

  const textAlignCss: 'left' | 'center' | 'right' =
    resolvedOverlay.textAlign === 'center'
      ? 'center'
      : dir === 'rtl'
        ? 'right'
        : 'left';

  const headlineFontPx = Math.round(
    13 * Math.min(1.5, Math.max(0.75, resolvedOverlay.headlineSizeScale || 1))
  );
  const sublineFontPx = Math.max(9, Math.round(headlineFontPx * 0.72));

  const bezelPaddingTop =
    resolvedOverlay.enabled && resolvedOverlay.position === 'top'
      ? '20%'
      : '6%';
  const bezelPaddingBottom =
    resolvedOverlay.enabled && resolvedOverlay.position === 'bottom'
      ? '20%'
      : '6%';
  const bezelPaddingX =
    resolvedOverlay.deviceBezel === 'ipad_13' ? '6%' : '8%';

  return (
    <>
      {resolvedOverlay.deviceBezel !== 'none' ? (
        <div
          className="absolute inset-0 bg-[var(--lc-dark-bg)] flex items-center justify-center"
          style={{
            paddingTop: bezelPaddingTop,
            paddingBottom: bezelPaddingBottom,
            paddingLeft: bezelPaddingX,
            paddingRight: bezelPaddingX,
          }}
        >
          <div
            className="relative w-full h-full bg-[var(--lc-dark-surface)] border border-[var(--lc-dark-border-strong)] shadow-inner overflow-hidden"
            style={{
              borderRadius:
                resolvedOverlay.deviceBezel === 'ipad_13'
                  ? '12px'
                  : resolvedOverlay.deviceBezel === 'android_modern'
                    ? '16px'
                    : '22px',
              padding:
                resolvedOverlay.deviceBezel === 'ipad_13'
                  ? '5px'
                  : resolvedOverlay.deviceBezel === 'android_modern'
                    ? '3px'
                    : '4px',
            }}
          >
            <div
              className="relative w-full h-full overflow-hidden bg-[var(--lc-dark-bg)]"
              style={{
                borderRadius:
                  resolvedOverlay.deviceBezel === 'ipad_13'
                    ? '8px'
                    : resolvedOverlay.deviceBezel === 'android_modern'
                      ? '13px'
                      : '18px',
              }}
            >
              <SafeImage
                src={slot.imageUrl}
                alt={trimmedHeadline || `Slot ${slot.slotIndex}`}
                className="w-full h-full object-cover"
              />
              {resolvedOverlay.deviceBezel === 'iphone_16_pro' && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1.5 left-1/2 -translate-x-1/2 z-10 w-[28%] h-2 rounded-full bg-[var(--lc-dark-bg)]"
                />
              )}
              {resolvedOverlay.deviceBezel === 'android_modern' && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1.5 left-1/2 -translate-x-1/2 z-10 w-1.5 h-1.5 rounded-full bg-[var(--lc-dark-bg)]"
                />
              )}
            </div>
          </div>
        </div>
      ) : (
        <SafeImage
          src={slot.imageUrl}
          alt={trimmedHeadline || `Slot ${slot.slotIndex}`}
          className={imageClassName}
        />
      )}

      {!useDeterministicChrome && (
        <div className="pointer-events-none absolute top-2 left-2 z-10 px-1.5 py-0.5 rounded bg-[var(--lc-dark-bg)]/75 border border-[var(--lc-dark-border)] text-[10px] font-mono tabular-nums text-[var(--lc-dark-text)]">
          0{slot.slotIndex}
        </div>
      )}

      {hasOverlayText && (
        <>
          {scrimAlpha > 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute z-10"
              style={scrimStyle}
            />
          )}
          <div
            dir={dir}
            className={`pointer-events-none absolute inset-x-0 z-10 px-3 ${
              resolvedOverlay.position === 'top'
                ? 'top-2.5'
                : resolvedOverlay.position === 'center'
                  ? 'top-1/2 -translate-y-1/2'
                  : 'bottom-2.5'
            }`}
            style={{
              textAlign: textAlignCss,
              fontFamily: fontFamilyCss,
              color: resolvedOverlay.textColor || '#FFFFFF',
            }}
          >
            {trimmedHeadline && (
              <div
                className="leading-[1.15] line-clamp-2"
                style={{
                  fontWeight: resolvedOverlay.fontWeight,
                  fontSize: `${headlineFontPx}px`,
                }}
              >
                {trimmedHeadline}
              </div>
            )}
            {trimmedSubline && (
              <div
                className="leading-[1.25] opacity-85 line-clamp-2 mt-0.5"
                style={{
                  fontWeight: 500,
                  fontSize: `${sublineFontPx}px`,
                }}
              >
                {trimmedSubline}
              </div>
            )}
          </div>
        </>
      )}

      {scanning && (
        <div className="absolute inset-0 z-20 bg-[var(--lc-dark-bg)]/50 backdrop-blur-[1px] overflow-hidden flex items-center justify-center">
          <div className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-[var(--lc-accent-on-dark)]/40 to-transparent animate-scan-sweep" />
          <span className="relative z-10 px-2.5 py-1 rounded-md bg-[var(--lc-dark-bg)]/85 border border-[var(--lc-dark-border-strong)] text-[10px] font-mono font-medium text-[var(--lc-dark-text)] inline-flex items-center gap-1.5 tabular-nums">
            <Loader2 className="w-3 h-3 animate-spin" />
            {batchProgress.active
              ? `${batchProgress.current}/${batchProgress.total}`
              : 'Banana 3'}
          </span>
        </div>
      )}
    </>
  );
};

async function triggerBlobDownload(blob: Blob, filename: string): Promise<void> {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

async function exportExactOpaquePng(
  imageUrl: string,
  targetW: number,
  targetH: number,
  filename: string
): Promise<void> {
  const blob = await renderOpaquePngBlob(imageUrl, targetW, targetH);
  await triggerBlobDownload(blob, filename);
}

export const StudioCanvasView: React.FC<StudioCanvasViewProps> = ({
  project,
  templates,
  platform,
  locale,
  strings,
  onUpdateProject,
  onOpenTemplates,
  ownerId,
  onCreditsUpdated,
}) => {
  const [appleMode, setAppleMode] = useState<'search_3up' | 'product_page'>('search_3up');
  const [showSafeGuides, setShowSafeGuides] = useState(true);
  const [showFieldsDrawer, setShowFieldsDrawer] = useState(false);
  const [showOverlayBar, setShowOverlayBar] = useState(false);
  const [showLocalizePanel, setShowLocalizePanel] = useState(false);
  const [workbenchTab, setWorkbenchTab] = useState<'compare' | 'layers' | 'chat'>('compare');
  const [workbenchImageSize, setWorkbenchImageSize] = useState<ImageResolutionTier>('1K');

  const [activePreviewLocale, setActivePreviewLocale] = useState<string>('source');
  const [selectedLocales, setSelectedLocales] = useState<string[]>(() => [
    ...TOP_10_OVERSEAS_LOCALES,
  ]);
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

  const [target, setTarget] = useState<EditableAssetTarget>({
    kind: 'screenshot',
    platform,
    slotIndex: 1,
  });

  // Sync active target cleanly when user switches platform in Studio top bar
  useEffect(() => {
    if (platform === 'google_play') {
      setTarget({ kind: 'feature_graphic', platform: 'google_play' });
    } else {
      setTarget({ kind: 'screenshot', platform, slotIndex: 1 });
    }
  }, [platform]);

  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState('');
  const [exportMsg, setExportMsg] = useState('');
  const [zipBusy, setZipBusy] = useState(false);
  const [zipMsg, setZipMsg] = useState('');
  const [batchProgress, setBatchProgress] = useState<BatchRemakeProgress>({
    active: false,
    current: 0,
    total: 0,
  });

  const [messages, setMessages] = useState<ChatTurn[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      text:
        locale === 'zh'
          ? '点选中间任意截图、图标或置顶大图，直接告诉我如何按当前大厂模板改图或优化标题。'
          : 'Click any screenshot, icon, or Feature Graphic on the canvas and tell me how to restyle it with Nano Banana 3.',
    },
  ]);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const slotUploadRef = useRef<HTMLInputElement | null>(null);

  const activeTemplate = useMemo(
    () =>
      templates.find((t) => t.id === project.selectedTemplateId) || templates[0],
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
        label: locale === 'zh' ? '应用图标 1024×1024' : 'App Icon 1024×1024',
        width: 1024,
        height: 1024,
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
        label: locale === 'zh' ? 'Apple 商店头图 16:9' : 'Apple Header 16:9',
        width: 1920,
        height: 1080,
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
          : `Slot ${target.slotIndex} · ${slot?.width || 1080}×${slot?.height || 1920}`,
      width: slot?.width || 1080,
      height: slot?.height || 1920,
      headline: slot?.headline || '',
      subline: slot?.subline || '',
    };
  }, [target, project, locale]);

  const currentTargetImage = getTargetImageUrl(project, target);

  const effectiveBrandIngredients = useMemo<BrandIngredientsKit>(
    () =>
      project.brandIngredients ??
      createDefaultBrandIngredients(project, activeTemplate),
    [project, activeTemplate]
  );

  const handleUpdateBrandIngredients = (kit: BrandIngredientsKit) => {
    onUpdateProject((prev) => ({
      ...prev,
      brandIngredients: kit,
      updatedAtIso: new Date().toISOString(),
    }));
  };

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

  const handleUpdateDecomposedLayers = (layers: DecomposedLayer[]) => {
    if (target.kind !== 'screenshot') return;
    const targetPlatform = target.platform;
    const targetSlotIndex = target.slotIndex;
    onUpdateProject((prev) => {
      const updateSlots = (slots: ScreenshotSlot[]) =>
        slots.map((s) =>
          s.slotIndex === targetSlotIndex ? { ...s, decomposedLayers: layers } : s
        );
      if (targetPlatform === 'apple') {
        return {
          ...prev,
          apple: { ...prev.apple, screenshots: updateSlots(prev.apple.screenshots) },
          updatedAtIso: new Date().toISOString(),
        };
      }
      if (targetPlatform === 'google_play') {
        return {
          ...prev,
          googlePlay: {
            ...prev.googlePlay,
            screenshots: updateSlots(prev.googlePlay.screenshots),
          },
          updatedAtIso: new Date().toISOString(),
        };
      }
      return {
        ...prev,
        harmonyOs: {
          ...prev.harmonyOs,
          screenshots: updateSlots(prev.harmonyOs.screenshots),
        },
        updatedAtIso: new Date().toISOString(),
      };
    });
  };

  const activeOverlaySlotIndex = target.kind === 'screenshot' ? target.slotIndex : 1;
  const activeSlotForOverlay =
    activePlatformSlots.find((s) => s.slotIndex === activeOverlaySlotIndex) ||
    activePlatformSlots[0];
  const resolvedActiveOverlay = resolveOverlayForSlot(
    activeSlotForOverlay,
    platform,
    project.visualTrack
  );

  const brandAccentHex = useMemo(() => {
    const palette = effectiveBrandIngredients.brandPalette;
    return (
      palette.find(
        (hex) =>
          hex &&
          hex.toUpperCase() !== '#FFFFFF' &&
          hex.toUpperCase() !== '#141413'
      ) ||
      palette[0] ||
      '#D97757'
    );
  }, [effectiveBrandIngredients]);

  const updateActiveSlotOverlay = (patch: Partial<SlotOverlayConfig>) => {
    onUpdateProject((prev) => {
      const updateList = (slots: ScreenshotSlot[]) =>
        slots.map((s) => {
          if (s.slotIndex !== activeOverlaySlotIndex) return s;
          const base = resolveOverlayForSlot(s, platform, prev.visualTrack);
          return { ...s, overlay: { ...base, ...patch } };
        });
      if (platform === 'apple') {
        return {
          ...prev,
          apple: { ...prev.apple, screenshots: updateList(prev.apple.screenshots) },
          updatedAtIso: new Date().toISOString(),
        };
      }
      if (platform === 'google_play') {
        return {
          ...prev,
          googlePlay: {
            ...prev.googlePlay,
            screenshots: updateList(prev.googlePlay.screenshots),
          },
          updatedAtIso: new Date().toISOString(),
        };
      }
      return {
        ...prev,
        harmonyOs: {
          ...prev.harmonyOs,
          screenshots: updateList(prev.harmonyOs.screenshots),
        },
        updatedAtIso: new Date().toISOString(),
      };
    });
  };

  const applyOverlayToAllSlots = () => {
    onUpdateProject((prev) => {
      const updateList = (slots: ScreenshotSlot[]) =>
        slots.map((s) => ({
          ...s,
          overlay: { ...resolvedActiveOverlay },
        }));
      if (platform === 'apple') {
        return {
          ...prev,
          apple: { ...prev.apple, screenshots: updateList(prev.apple.screenshots) },
          updatedAtIso: new Date().toISOString(),
        };
      }
      if (platform === 'google_play') {
        return {
          ...prev,
          googlePlay: {
            ...prev.googlePlay,
            screenshots: updateList(prev.googlePlay.screenshots),
          },
          updatedAtIso: new Date().toISOString(),
        };
      }
      return {
        ...prev,
        harmonyOs: {
          ...prev.harmonyOs,
          screenshots: updateList(prev.harmonyOs.screenshots),
        },
        updatedAtIso: new Date().toISOString(),
      };
    });
  };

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

  const sendChatMessage = async (promptText: string) => {
    const cleaned = promptText.trim();
    if (!cleaned || chatBusy || batchProgress.active) return;

    setChatError('');
    setChatInput('');
    const previousUrl = getTargetImageUrl(project, target);
    const activeTargetCopy: EditableAssetTarget = { ...target };

    const userTurn: ChatTurn = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: cleaned,
      targetLabel: targetMeta.label,
    };
    setMessages((prev) => [...prev, userTurn]);
    setChatBusy(true);

    const enrichedRecipe = [
      activeTemplate?.promptRecipe || '',
      activeTemplate?.backdropSpec?.en
        ? `Backdrop: ${activeTemplate.backdropSpec.en}`
        : '',
      activeTemplate?.compositionSpec?.en
        ? `Composition: ${activeTemplate.compositionSpec.en}`
        : '',
      activeSlotBlueprint
        ? `Slot ${activeSlotBlueprint.slot} Target: ${activeSlotBlueprint.whatItShows.en}`
        : '',
    ]
      .filter(Boolean)
      .join(' | ');

    try {
      const resp = await fetch('/api/ai/studio-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: cleaned,
          history: messages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
          targetKind: activeTargetCopy.kind,
          platform: activeTargetCopy.platform,
          slotIndex:
            activeTargetCopy.kind === 'screenshot'
              ? activeTargetCopy.slotIndex
              : 1,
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

      const newImageUrl: string | undefined = data.newImageUrl;
      const copyPatch: StudioCopyPatch | undefined = data.copyPatch;

      if (newImageUrl || copyPatch) {
        onUpdateProject((prev) =>
          applyStudioChatPatch(prev, activeTargetCopy, newImageUrl, copyPatch)
        );
      }

      const assistantTurn: ChatTurn = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        text: data.reply || (locale === 'zh' ? '已为你更新画布。' : 'Canvas updated.'),
        targetLabel: targetMeta.label,
        newImageUrl,
        previousImageUrl: newImageUrl ? previousUrl : undefined,
        targetSnapshot: newImageUrl ? activeTargetCopy : undefined,
      };
      setMessages((prev) => [...prev, assistantTurn]);
      setTimeout(() => {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setChatBusy(false);
    }
  };

  const handleRevertImage = (turn: ChatTurn) => {
    if (!turn.previousImageUrl || !turn.targetSnapshot) return;
    const prevUrl = turn.previousImageUrl;
    const snap = turn.targetSnapshot;
    onUpdateProject((prev) => applyStudioChatPatch(prev, snap, prevUrl));
  };

  const handleReplaceSlotImage = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      onUpdateProject((prev) => applyStudioChatPatch(prev, target, dataUrl));
    };
    reader.readAsDataURL(file);
  };

  const handleExportActive = async () => {
    if (!currentTargetImage) return;
    setExportMsg('');
    try {
      const safeName = `${project.slug}_${target.platform}_${target.kind}${
        target.kind === 'screenshot' ? `_s${target.slotIndex}` : ''
      }_${targetMeta.width}x${targetMeta.height}.png`;

      if (target.kind === 'screenshot') {
        const list =
          target.platform === 'apple'
            ? project.apple.screenshots
            : target.platform === 'google_play'
              ? project.googlePlay.screenshots
              : project.harmonyOs.screenshots;
        const slot = list.find((s) => s.slotIndex === target.slotIndex) || list[0];
        if (slot) {
          const { headline, subline, dir } = resolveSlotDisplayCopy(
            slot,
            activePreviewLocale,
            project
          );
          const blob = await renderSlotBlobForExport({
            slot: { ...slot, width: targetMeta.width, height: targetMeta.height },
            platform: target.platform,
            visualTrack: project.visualTrack,
            headline,
            subline,
            dir,
            bgFill: getDefaultCanvasFill(),
          });
          await triggerBlobDownload(blob, safeName);
          setExportMsg(`${targetMeta.width}×${targetMeta.height} PNG`);
          setTimeout(() => setExportMsg(''), 2500);
          return;
        }
      }

      await exportExactOpaquePng(
        currentTargetImage,
        targetMeta.width,
        targetMeta.height,
        safeName
      );
      setExportMsg(`${targetMeta.width}×${targetMeta.height} PNG`);
      setTimeout(() => setExportMsg(''), 2500);
    } catch (err) {
      setExportMsg(err instanceof Error ? err.message : 'Export error');
    }
  };

  const appendBaseKitEntries = async (
    entries: ZipEntryInput[],
    warnings: string[],
    onStep?: (done: number, total: number) => void
  ) => {
    const screenshots = activePlatformSlots;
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
        const { headline, subline, dir } = resolveSlotDisplayCopy(
          slot,
          activePreviewLocale,
          project
        );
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

    if (platform === 'apple' && project.apple.headerUrl) {
      try {
        const headerBlob = await renderOpaquePngBlob(
          project.apple.headerUrl,
          1920,
          1080
        );
        entries.push({ name: 'apple_header_1920x1080.png', data: headerBlob });
      } catch {
        warnings.push('Skipped Apple header (CORS/load error)');
      }
    } else if (platform === 'google_play' && project.googlePlay.featureGraphicUrl) {
      try {
        const fgBlob = await renderOpaquePngBlob(
          project.googlePlay.featureGraphicUrl,
          1024,
          500
        );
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
      platform === 'apple'
        ? project.apple.keywords
        : project.sellingPoints.join(', ');

    entries.push(
      { name: 'listing-package.json', data: JSON.stringify(project, null, 2) },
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
    const entries: ZipEntryInput[] = [];
    const warnings: string[] = [];

    try {
      await appendBaseKitEntries(entries, warnings, (done, total) => {
        setZipMsg(`ZIP ${done}/${total}`);
      });

      if (warnings.length > 0) {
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
      const resp = await fetch('/api/ai/translate-batch', {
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

      const incoming = (data.translations || {}) as Record<
        string,
        LocaleTranslationBundle
      >;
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
          ? `已完成 ${count} 个语言变体（1 次调用 · 预览切换 $0）`
          : `Translated ${count} locales in 1 call · Switch preview at $0`
      );
    } catch (err) {
      setTranslateError(
        err instanceof Error ? err.message : 'Batch translation failed'
      );
    } finally {
      setTranslateBusy(false);
    }
  };

  const handleExportBatchZip = async () => {
    if (zipBusy) return;
    setZipBusy(true);
    setZipMsg(locale === 'zh' ? '多语言打包中...' : 'Batch ZIP...');
    const entries: ZipEntryInput[] = [];
    const warnings: string[] = [];
    const bgFill = getDefaultCanvasFill();
    const slots = activePlatformSlots.slice(0, 5);

    try {
      await appendBaseKitEntries(entries, warnings);

      const totalBatch =
        selectedLocales.length * slots.length +
        selectedDerivedSizes.length * slots.length;
      let doneBatch = 0;

      // 1. Render every selected locale's 5 slots + Fastlane metadata
      for (const localeCode of selectedLocales) {
        const spec = resolveLocaleSpec(localeCode);
        const existingBundle = project.translations?.[localeCode];
        const fallbackBundle: LocaleTranslationBundle = {
          locale: spec?.code || localeCode,
          dir: spec?.dir || 'ltr',
          slots: slots.map((s) => ({
            slotIndex: s.slotIndex,
            headline: s.headline,
            subline: s.subline,
          })),
          appTitle: stageMetaDisplay.title,
          appSubtitle: stageMetaDisplay.subtitle,
          translatedAtIso: new Date().toISOString(),
        };
        const effectiveBundle = clampTranslationBundle(
          existingBundle || fallbackBundle,
          platform
        );

        for (const slot of slots) {
          doneBatch += 1;
          setZipMsg(`ZIP ${doneBatch}/${Math.max(1, totalBatch)}`);
          if (!slot.imageUrl) continue;
          const localizedSlot = effectiveBundle.slots.find(
            (s) => s.slotIndex === slot.slotIndex
          );
          const headline = localizedSlot?.headline ?? slot.headline;
          const subline = localizedSlot?.subline ?? slot.subline;
          const resolvedOverlay = resolveOverlayForSlot(
            slot,
            platform,
            project.visualTrack
          );
          const localeOverlay: SlotOverlayConfig = {
            ...resolvedOverlay,
            enabled:
              resolvedOverlay.enabled ||
              Boolean(existingBundle && (headline.trim() || subline.trim())),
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
            warnings.push(
              `Skipped ${localeCode} slot ${slot.slotIndex} (CORS/load error)`
            );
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
          const { headline, subline, dir } = resolveSlotDisplayCopy(
            slot,
            activePreviewLocale,
            project
          );
          const resolvedOverlay = resolveOverlayForSlot(
            slot,
            platform,
            project.visualTrack
          );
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
            warnings.push(
              `Skipped size ${sizeId} slot ${slot.slotIndex} (CORS/load error)`
            );
          }
        }
      }

      if (warnings.length > 0) {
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

  const handleBatchRemakeAll = async () => {
    if (chatBusy || batchProgress.active) return;

    const screenshots = activePlatformSlots;

    const slotsToRun = screenshots.slice(0, 5);
    if (slotsToRun.length === 0) return;

    const appName =
      platform === 'harmonyos'
        ? project.harmonyOs.appName
        : platform === 'google_play'
          ? project.googlePlay.title
          : project.apple.title;

    const refShots = activeTemplate?.realListing?.screenshots || [];

    setChatError('');
    setChatBusy(true);
    setBatchProgress({
      active: true,
      current: 1,
      total: slotsToRun.length,
      slotIndex: slotsToRun[0].slotIndex,
    });

    try {
      for (let i = 0; i < slotsToRun.length; i++) {
        const slot = slotsToRun[i];
        const slotTarget: EditableAssetTarget = {
          kind: 'screenshot',
          platform,
          slotIndex: slot.slotIndex,
        };
        setTarget(slotTarget);
        setBatchProgress({
          active: true,
          current: i + 1,
          total: slotsToRun.length,
          slotIndex: slot.slotIndex,
        });

        const blueprint = activeTemplate?.slotBlueprints?.find(
          (b) => b.slot === slot.slotIndex
        );
        const refImg =
          refShots[(slot.slotIndex - 1) % Math.max(1, refShots.length)] ||
          refShots[0] ||
          '';

        const resp = await fetch('/api/ai/remake-visual', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'full_remake',
            userImageUrl: slot.imageUrl,
            referenceImageUrl: refImg,
            appName,
            platform,
            targetKind: 'screenshot',
            slotIndex: slot.slotIndex,
            remakePrompt:
              blueprint?.promptHint ||
              activeTemplate?.promptRecipe ||
              'Upgrade into a high-conversion full-bleed commercial store poster with crisp subject scale and vivid polish.',
            headline: slot.headline || blueprint?.headlineFormula[locale] || '',
            locale,
            brandIngredients: effectiveBrandIngredients,
            imageSize: workbenchImageSize,
            ownerId,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          throw new Error(
            data.error || `Slot ${slot.slotIndex} remake failed`
          );
        }
        if (data?.credits?.balanceUsd && onCreditsUpdated) {
          onCreditsUpdated(data.credits.balanceUsd);
        }

        if (data.imageUrl) {
          onUpdateProject((prev) =>
            applyStudioChatPatch(prev, slotTarget, data.imageUrl)
          );
        }
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Batch remake failed');
    } finally {
      setBatchProgress({ active: false, current: 0, total: 0 });
      setChatBusy(false);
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

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden bg-[var(--lc-studio-bg)]">
      {/* CENTER: Full-Focus Storefront Visual Preview */}
      <section className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-4 space-y-4">
        {/* Whisper-thin Monochrome Canvas Controls Strip */}
        <div className="max-w-[920px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
          {/* Active Top-App Template Blueprint Trigger */}
          <button
            type="button"
            onClick={onOpenTemplates}
            className="h-8 px-3 rounded-lg bg-[var(--lc-light-surface)] border border-[var(--lc-light-border)] hover:border-[var(--lc-light-border-strong)] text-xs font-medium text-[var(--lc-light-text)] inline-flex items-center gap-2 transition-colors"
          >
            <LayoutTemplate className="w-3.5 h-3.5 text-[var(--lc-light-text-muted)]" />
            <span className="truncate max-w-[200px]">
              {locale === 'en' && activeTemplate?.nameEn
                ? activeTemplate.nameEn
                : activeTemplate?.name}
            </span>
            <span className="flex items-center gap-0.5">
              {(activeTemplate?.palette || []).slice(0, 3).map((hex) => (
                <span
                  key={hex}
                  className="w-2.5 h-2.5 rounded-full border border-[var(--lc-light-border-strong)]"
                  style={{ backgroundColor: hex }}
                />
              ))}
            </span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {platform === 'apple' && (
              <div className="inline-flex rounded-lg bg-[var(--lc-light-surface)] border border-[var(--lc-light-border)] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setAppleMode('search_3up')}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    appleMode === 'search_3up'
                      ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)]'
                      : 'text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)]'
                  }`}
                >
                  {strings.search3Up}
                </button>
                <button
                  type="button"
                  onClick={() => setAppleMode('product_page')}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    appleMode === 'product_page'
                      ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)]'
                      : 'text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)]'
                  }`}
                >
                  {strings.productPage}
                </button>
              </div>
            )}

            {platform === 'google_play' && (
              <button
                type="button"
                onClick={() => setShowSafeGuides((v) => !v)}
                className="h-8 px-2.5 rounded-lg border border-[var(--lc-light-border)] bg-[var(--lc-light-surface)] hover:bg-[var(--lc-light-surface-subtle)] text-xs font-medium text-[var(--lc-light-text)] inline-flex items-center gap-1.5 transition-colors"
              >
                {showSafeGuides ? (
                  <Eye className="w-3.5 h-3.5 text-[var(--lc-light-text)]" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5 text-[var(--lc-light-text-muted)]" />
                )}
                {showSafeGuides ? strings.guidesOn : strings.guidesOff}
              </button>
            )}

            <input
              ref={slotUploadRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                handleReplaceSlotImage(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={() => slotUploadRef.current?.click()}
              className="h-8 px-2.5 rounded-lg border border-[var(--lc-light-border)] bg-[var(--lc-light-surface)] hover:bg-[var(--lc-light-surface-subtle)] text-xs font-medium text-[var(--lc-light-text)] inline-flex items-center gap-1.5 transition-colors"
            >
              <ImagePlus className="w-3.5 h-3.5 text-[var(--lc-light-text-muted)]" />
              {locale === 'zh' ? '换本地图' : 'Replace Image'}
            </button>

            <button
              type="button"
              onClick={() => setShowOverlayBar((v) => !v)}
              className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                showOverlayBar ||
                resolvedActiveOverlay.enabled ||
                resolvedActiveOverlay.deviceBezel !== 'none'
                  ? 'border-[var(--lc-accent)] bg-[var(--lc-light-surface-subtle)] text-[var(--lc-light-text)]'
                  : 'border-[var(--lc-light-border)] bg-[var(--lc-light-surface)] text-[var(--lc-light-text)] hover:bg-[var(--lc-light-surface-subtle)]'
              }`}
            >
              <Type className="w-3.5 h-3.5" />
              {strings.overlayToggle}
            </button>

            <button
              type="button"
              onClick={() => setShowLocalizePanel((v) => !v)}
              className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                showLocalizePanel || activePreviewLocale !== 'source'
                  ? 'border-[var(--lc-accent)] bg-[var(--lc-light-surface-subtle)] text-[var(--lc-light-text)]'
                  : 'border-[var(--lc-light-border)] bg-[var(--lc-light-surface)] text-[var(--lc-light-text)] hover:bg-[var(--lc-light-surface-subtle)]'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              {strings.localizeMultiSize}
              {availableTranslatedLocales.length > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)] text-[10px] font-mono tabular-nums">
                  {activePreviewLocale === 'source'
                    ? availableTranslatedLocales.length
                    : activePreviewLocale}
                </span>
              )}
            </button>

            {availableTranslatedLocales.length > 0 && (
              <select
                aria-label={strings.activeLocaleLabel}
                value={activePreviewLocale}
                onChange={(e) => setActivePreviewLocale(e.target.value)}
                className="h-8 px-2 rounded-lg border border-[var(--lc-light-border)] bg-[var(--lc-light-surface)] text-xs font-mono text-[var(--lc-light-text)] focus:outline-none focus:border-[var(--lc-accent)]"
              >
                <option value="source">{strings.sourceLocale}</option>
                {availableTranslatedLocales.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setShowFieldsDrawer((v) => !v)}
              className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                showFieldsDrawer
                  ? 'border-[var(--lc-accent)] bg-[var(--lc-light-surface-subtle)] text-[var(--lc-light-text)]'
                  : 'border-[var(--lc-light-border)] bg-[var(--lc-light-surface)] text-[var(--lc-light-text)] hover:bg-[var(--lc-light-surface-subtle)]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {showFieldsDrawer ? strings.closeMeta : strings.editMeta}
            </button>

            <button
              type="button"
              onClick={() => void handleExportActive()}
              className="h-8 px-2.5 rounded-lg border border-[var(--lc-light-border-strong)] bg-[var(--lc-light-surface)] hover:bg-[var(--lc-light-surface-subtle)] text-[var(--lc-light-text)] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              {exportMsg || strings.exportPng}
            </button>

            <button
              type="button"
              disabled={zipBusy}
              onClick={() => void handleExportAllZip()}
              className="h-8 px-3 rounded-lg bg-[var(--lc-accent)] hover:opacity-90 disabled:opacity-50 text-[var(--lc-accent-contrast)] text-xs font-medium inline-flex items-center gap-1.5 transition-opacity"
            >
              {zipBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Archive className="w-3.5 h-3.5" />
              )}
              {zipMsg || (locale === 'zh' ? '打包导出 (ZIP)' : 'Export All (ZIP)')}
            </button>
          </div>
        </div>

        {/* R3: Compact Deterministic Overlay & Device Bezel Strip ($0 AI Cost) */}
        {showOverlayBar && (
          <div className="max-w-[920px] mx-auto bg-[var(--lc-light-surface)] rounded-xl border border-[var(--lc-light-border)] px-3.5 py-2.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2.5 text-[11px]">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 font-semibold text-[var(--lc-light-text)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={resolvedActiveOverlay.enabled}
                    onChange={(e) =>
                      updateActiveSlotOverlay({ enabled: e.target.checked })
                    }
                    className="accent-[var(--lc-accent)]"
                  />
                  <span>{strings.overlayEnabled}</span>
                </label>

                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--lc-light-surface-subtle)] border border-[var(--lc-light-border)] text-[var(--lc-light-text-muted)] tabular-nums">
                  S0{activeOverlaySlotIndex} · $0
                </span>

                <div className="inline-flex rounded-md border border-[var(--lc-light-border)] bg-[var(--lc-light-bg)] p-0.5">
                  {(['top', 'center', 'bottom'] as OverlayPosition[]).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() => updateActiveSlotOverlay({ position: pos })}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                        resolvedActiveOverlay.position === pos
                          ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)]'
                          : 'text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)]'
                      }`}
                    >
                      {pos === 'top'
                        ? strings.overlayTop
                        : pos === 'center'
                          ? strings.overlayCenter
                          : strings.overlayBottom}
                    </button>
                  ))}
                </div>

                <div className="inline-flex rounded-md border border-[var(--lc-light-border)] bg-[var(--lc-light-bg)] p-0.5">
                  {([600, 700, 800, 900] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => updateActiveSlotOverlay({ fontWeight: w })}
                      className={`px-1.5 py-0.5 rounded text-[11px] font-mono tabular-nums transition-colors ${
                        resolvedActiveOverlay.fontWeight === w
                          ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)]'
                          : 'text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)]'
                      }`}
                    >
                      {w}
                    </button>
                  ))}
                </div>

                <label className="inline-flex items-center gap-1.5 text-[var(--lc-light-text-muted)]">
                  <span>{strings.overlayScale}</span>
                  <input
                    type="range"
                    min={0.8}
                    max={1.4}
                    step={0.05}
                    value={Math.min(
                      1.4,
                      Math.max(0.8, resolvedActiveOverlay.headlineSizeScale || 1)
                    )}
                    onChange={(e) =>
                      updateActiveSlotOverlay({
                        headlineSizeScale: Number(e.target.value),
                      })
                    }
                    className="w-16 accent-[var(--lc-accent)]"
                  />
                  <span className="font-mono tabular-nums text-[var(--lc-light-text)] w-8">
                    {resolvedActiveOverlay.headlineSizeScale.toFixed(1)}×
                  </span>
                </label>

                <div className="inline-flex rounded-md border border-[var(--lc-light-border)] bg-[var(--lc-light-bg)] p-0.5">
                  {(['left', 'center'] as const).map((align) => (
                    <button
                      key={align}
                      type="button"
                      onClick={() => updateActiveSlotOverlay({ textAlign: align })}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                        resolvedActiveOverlay.textAlign === align
                          ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)]'
                          : 'text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)]'
                      }`}
                    >
                      {align === 'left'
                        ? strings.overlayAlignLeft
                        : strings.overlayAlignCenter}
                    </button>
                  ))}
                </div>

                <div className="inline-flex items-center gap-1">
                  <span className="text-[var(--lc-light-text-muted)] mr-0.5">
                    {strings.overlayColor}
                  </span>
                  {[
                    { hex: '#FFFFFF', label: 'White' },
                    { hex: '#141413', label: 'Ink' },
                    { hex: brandAccentHex, label: 'Brand Accent' },
                  ].map((swatch) => {
                    const activeColor =
                      resolvedActiveOverlay.textColor.toUpperCase() ===
                      swatch.hex.toUpperCase();
                    return (
                      <button
                        key={swatch.label}
                        type="button"
                        title={swatch.label}
                        aria-label={swatch.label}
                        onClick={() =>
                          updateActiveSlotOverlay({ textColor: swatch.hex })
                        }
                        className={`w-5 h-5 rounded-full border transition-transform ${
                          activeColor
                            ? 'ring-2 ring-[var(--lc-accent)] ring-offset-1 ring-offset-[var(--lc-light-surface)] scale-105'
                            : 'border-[var(--lc-light-border-strong)]'
                        }`}
                        style={{ backgroundColor: swatch.hex }}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-[var(--lc-light-text-muted)]">
                  <Smartphone className="w-3 h-3" />
                  {strings.overlayBezel}:
                </span>
                <div className="inline-flex rounded-md border border-[var(--lc-light-border)] bg-[var(--lc-light-bg)] p-0.5">
                  {(
                    [
                      { id: 'none', label: strings.bezelNone },
                      { id: 'iphone_16_pro', label: strings.bezelIphone },
                      { id: 'ipad_13', label: strings.bezelIpad },
                      { id: 'android_modern', label: strings.bezelAndroid },
                    ] as { id: DeviceBezelKind; label: string }[]
                  ).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() =>
                        updateActiveSlotOverlay({ deviceBezel: b.id })
                      }
                      className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                        resolvedActiveOverlay.deviceBezel === b.id
                          ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)]'
                          : 'text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)]'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={applyOverlayToAllSlots}
                  className="px-2 py-0.5 rounded-md border border-[var(--lc-light-border-strong)] bg-[var(--lc-light-bg)] hover:bg-[var(--lc-light-surface-subtle)] text-[11px] font-medium text-[var(--lc-light-text)] transition-colors"
                >
                  {strings.applyOverlayAll}
                </button>
              </div>
            </div>

            {resolvedActiveOverlay.deviceBezel === 'iphone_16_pro' &&
              (platform === 'google_play' || platform === 'harmonyos') && (
                <div
                  role="alert"
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--lc-light-surface-subtle)] border border-[var(--lc-status-warn)] text-[11px] text-[var(--lc-light-text)]"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-[var(--lc-status-warn)] shrink-0" />
                  <span>{strings.bezelIphoneComplianceWarn}</span>
                </div>
              )}
          </div>
        )}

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
                  aria-label="Close"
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
                        <div className="text-[10px] truncate opacity-80">
                          {spec.nativeLabel}
                        </div>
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

            {/* Active Preview Locale Switcher ($0) */}
            {availableTranslatedLocales.length > 0 && (
              <div className="pt-2 border-t border-[var(--lc-light-border)] flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-[var(--lc-light-text-muted)] mr-1">
                  {strings.activeLocaleLabel} ($0):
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
                  (selectedLocales.length === 0 && selectedDerivedSizes.length === 0)
                }
                onClick={() => void handleExportBatchZip()}
                className="h-8 px-3.5 rounded-lg bg-[var(--lc-accent)] hover:opacity-90 disabled:opacity-50 text-[var(--lc-accent-contrast)] text-xs font-medium inline-flex items-center gap-1.5 transition-opacity"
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

        {/* Storefront Stage Card */}
        <div className="max-w-[920px] mx-auto bg-[var(--lc-light-surface)] rounded-2xl border border-[var(--lc-light-border)] p-5 sm:p-6">
          {/* APPLE STOREFRONT STAGE */}
          {platform === 'apple' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-[var(--lc-light-border)]">
                <div className="flex items-center gap-3.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setTarget({ kind: 'icon', platform: 'apple' })}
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
                      {project.apple.category} · {project.apple.ageRating} · 6.3&quot; 1206×2622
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
                  onClick={() => setTarget({ kind: 'header', platform: 'apple' })}
                  className={`relative w-full aspect-[16/7] rounded-2xl overflow-hidden block text-left transition-all bg-[var(--lc-dark-bg)] ${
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
                    Header &amp; Search Banner · 5244×2950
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
                      onClick={() => setTarget(candidate)}
                      className={`group relative rounded-[20px] overflow-hidden aspect-[1206/2622] bg-[var(--lc-dark-bg)] text-left transition-all ${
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
                onClick={() =>
                  setTarget({ kind: 'feature_graphic', platform: 'google_play' })
                }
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
                    onClick={() =>
                      setTarget({ kind: 'icon', platform: 'google_play' })
                    }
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
                      onClick={() => setTarget(candidate)}
                      className={`group relative rounded-xl overflow-hidden aspect-[9/16] bg-[var(--lc-dark-bg)] text-left transition-all ${
                        active
                          ? 'ring-2 ring-[var(--lc-accent)] ring-offset-2 ring-offset-[var(--lc-light-surface)]'
                          : 'border border-[var(--lc-light-border)] hover:border-[var(--lc-light-border-strong)]'
                      }`}
                    >
                      <StageScreenshotCardContent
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
                    onClick={() =>
                      setTarget({ kind: 'icon', platform: 'harmonyos' })
                    }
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
                      onClick={() => setTarget(candidate)}
                      className={`group relative rounded-2xl overflow-hidden aspect-[9/16] bg-[var(--lc-dark-bg)] text-left transition-all ${
                        active
                          ? 'ring-2 ring-[var(--lc-accent)] ring-offset-2 ring-offset-[var(--lc-light-surface)]'
                          : 'border border-[var(--lc-light-border)] hover:border-[var(--lc-light-border-strong)]'
                      }`}
                    >
                      <StageScreenshotCardContent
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
                    <span className="font-mono tabular-nums">
                      {project.apple.title.length}/30
                    </span>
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

            {/* Selected Screenshot Slot Headline / Subline Editor */}
            {target.kind === 'screenshot' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[var(--lc-light-border)]">
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-[var(--lc-light-text-muted)]">
                    {locale === 'zh'
                      ? `第 ${target.slotIndex} 张截图主标题`
                      : `Slot ${target.slotIndex} Headline`}
                  </span>
                  <input
                    value={targetMeta.headline}
                    onChange={(e) =>
                      onUpdateProject((prev) =>
                        applyStudioChatPatch(prev, target, undefined, {
                          headline: e.target.value,
                        })
                      )
                    }
                    className="w-full h-9 px-2.5 text-xs bg-[var(--lc-light-bg)] text-[var(--lc-light-text)] border border-[var(--lc-light-border)] rounded-lg focus:outline-none focus:border-[var(--lc-accent)]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-[var(--lc-light-text-muted)]">
                    {locale === 'zh'
                      ? `第 ${target.slotIndex} 张截图副标题`
                      : `Slot ${target.slotIndex} Subline`}
                  </span>
                  <input
                    value={targetMeta.subline}
                    onChange={(e) =>
                      onUpdateProject((prev) =>
                        applyStudioChatPatch(prev, target, undefined, {
                          subline: e.target.value,
                        })
                      )
                    }
                    className="w-full h-9 px-2.5 text-xs bg-[var(--lc-light-bg)] text-[var(--lc-light-text)] border border-[var(--lc-light-border)] rounded-lg focus:outline-none focus:border-[var(--lc-accent)]"
                  />
                </label>
              </div>
            )}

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
      </section>

      {/* RIGHT: Full-Height 3-Step Visual Workbench (对比诊断 -> 分层精修 -> 自由对话) */}
      <VisualWorkbenchPanel
        activeTab={workbenchTab}
        onChangeTab={setWorkbenchTab}
        locale={locale}
        platform={platform}
        appName={
          platform === 'harmonyos'
            ? project.harmonyOs.appName
            : platform === 'google_play'
              ? project.googlePlay.title
              : project.apple.title
        }
        target={target}
        targetLabel={targetMeta.label}
        targetWidth={targetMeta.width}
        targetHeight={targetMeta.height}
        currentImageUrl={currentTargetImage}
        activeTemplate={activeTemplate}
        activeSlotBlueprint={activeSlotBlueprint}
        referenceImageUrl={activeTemplateRefShot}
        busy={chatBusy}
        onBusyChange={setChatBusy}
        onApplyImageAndCopy={(newImageUrl, copyPatch) =>
          onUpdateProject((prev) =>
            applyStudioChatPatch(prev, target, newImageUrl, copyPatch)
          )
        }
        batchProgress={batchProgress}
        onBatchRemakeAll={() => void handleBatchRemakeAll()}
        brandIngredients={effectiveBrandIngredients}
        onUpdateBrandIngredients={handleUpdateBrandIngredients}
        decomposedLayers={activeSlot?.decomposedLayers}
        onUpdateDecomposedLayers={handleUpdateDecomposedLayers}
        imageSize={workbenchImageSize}
        onChangeImageSize={setWorkbenchImageSize}
        ownerId={ownerId}
        onCreditsUpdated={onCreditsUpdated}
        chatContent={
          <>
            {/* Conversation Thread */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3.5 min-h-[260px]">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${
                    m.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)]'
                        : 'bg-[var(--lc-light-surface-subtle)] border border-[var(--lc-light-border)] text-[var(--lc-light-text)]'
                    }`}
                  >
                    {m.targetLabel && m.role === 'user' && (
                      <div className="text-[10px] text-[var(--lc-dark-text-muted)] font-mono mb-1">
                        {m.targetLabel}
                      </div>
                    )}
                    <p>{m.text}</p>

                    {m.newImageUrl && (
                      <div className="mt-2.5 space-y-2">
                        <div className="rounded-xl overflow-hidden border border-[var(--lc-light-border)] bg-[var(--lc-dark-bg)] max-h-44">
                          <SafeImage
                            src={m.newImageUrl}
                            alt="Generated visual preview"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        {m.previousImageUrl && (
                          <button
                            type="button"
                            onClick={() => handleRevertImage(m)}
                            className="text-[11px] font-medium text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)] inline-flex items-center gap-1"
                          >
                            <RotateCcw className="w-3 h-3" />
                            {strings.chatUndo}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {chatBusy && (
                <div className="relative overflow-hidden flex items-center gap-2 text-xs text-[var(--lc-light-text)] bg-[var(--lc-light-surface-subtle)] border border-[var(--lc-light-border-strong)] rounded-xl px-3 py-2.5">
                  <div className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-[var(--lc-accent)]/10 to-transparent animate-scan-sweep" />
                  <Loader2 className="relative w-3.5 h-3.5 animate-spin shrink-0" />
                  <span className="relative">{strings.chatGenerating}</span>
                </div>
              )}

              {chatError && (
                <div
                  role="alert"
                  className="text-xs text-[var(--lc-light-text)] bg-[var(--lc-light-surface-subtle)] border border-[var(--lc-light-border-strong)] rounded-xl px-3 py-2"
                >
                  {chatError}
                </div>
              )}

              <div ref={chatEndRef} />
            </div>

            {/* One-Click Commercial Prompts + Chat Input */}
            <div className="p-3.5 border-t border-[var(--lc-light-border)] bg-[var(--lc-light-bg)] space-y-2.5">
              <div className="flex flex-wrap gap-1.5">
                {activeSlotBlueprint && (
                  <button
                    type="button"
                    disabled={chatBusy}
                    onClick={() =>
                      void sendChatMessage(
                        locale === 'zh'
                          ? `严格复刻「${activeTemplate?.realListing?.trackName || activeTemplate?.name}」第 ${activeSlotBlueprint.slot} 张（${activeSlotBlueprint.role.zh}）：构图要求「${activeSlotBlueprint.compositionGuide?.zh || activeSlotBlueprint.whatItShows.zh}」，复刻步骤「${activeSlotBlueprint.replicationSteps?.zh || ''}」。请结合参考实图风格，将当前画面升级为商业级商店海报。`
                          : `Replicate ${activeTemplate?.realListing?.trackName || activeTemplate?.nameEn || activeTemplate?.name} Slot ${activeSlotBlueprint.slot} (${activeSlotBlueprint.role.en}): layout (${activeSlotBlueprint.compositionGuide?.en || activeSlotBlueprint.whatItShows.en}), steps (${activeSlotBlueprint.replicationSteps?.en || ''}). ${activeSlotBlueprint.promptHint || ''}`
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-[var(--lc-light-surface-subtle)] hover:border-[var(--lc-accent)] border border-[var(--lc-light-border-strong)] text-[11px] font-semibold text-[var(--lc-light-text)] transition-colors disabled:opacity-50"
                  >
                    {locale === 'zh'
                      ? `按第 ${activeSlotBlueprint.slot} 张构图一键复刻`
                      : `Replicate Slot ${activeSlotBlueprint.slot}`}
                  </button>
                )}
                {strings.quickPrompts.slice(0, 3).map((qp) => (
                  <button
                    key={qp.label}
                    type="button"
                    disabled={chatBusy}
                    onClick={() => void sendChatMessage(qp.prompt)}
                    className="px-2.5 py-1 rounded-lg bg-[var(--lc-light-surface)] hover:bg-[var(--lc-light-surface-subtle)] hover:border-[var(--lc-light-border-strong)] border border-[var(--lc-light-border)] text-[11px] font-medium text-[var(--lc-light-text)] transition-colors disabled:opacity-50"
                  >
                    {qp.label}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendChatMessage(chatInput);
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  disabled={chatBusy}
                  placeholder={strings.chatPlaceholder}
                  className="flex-1 h-10 px-3 text-xs bg-[var(--lc-light-surface)] border border-[var(--lc-light-border)] rounded-xl text-[var(--lc-light-text)] placeholder:text-[var(--lc-light-text-muted)] focus:outline-none focus:border-[var(--lc-accent)]"
                />
                <button
                  type="submit"
                  disabled={chatBusy || !chatInput.trim()}
                  aria-label={strings.chatSend}
                  className="h-10 w-10 rounded-xl bg-[var(--lc-accent)] hover:opacity-90 disabled:opacity-50 text-[var(--lc-accent-contrast)] inline-flex items-center justify-center shrink-0 transition-opacity"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </>
        }
      />
    </div>
  );
};
