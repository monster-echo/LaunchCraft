import { accountFetch } from '../lib/apiClient';
import {
  COMPARE_DIAGNOSE_CREDITS,
  IMAGE_PRICES,
  formatCredits,
  getLayerDecomposeCostCredits,
} from '../utils/renderPrice';
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crop,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Move,
  Palette,
  Plus,
  RotateCcw,
  ScanSearch,
  Sparkles,
  Type,
  Unlock,
  Wand2,
  X,
} from 'lucide-react';
import type {
  BrandIngredientsKit,
  CompareDiagnosisResult,
  DecomposedLayer,
  DetectedVisualElement,
  ImageResolutionTier,
  MoveBoxInstruction,
  NormalizedRegionBox,
  PlatformId,
  StoreTemplate,
  TemplateSlotSpec,
  VisualLayerKind,
  VisualLayerSpec,
  WorkbenchPhase2Props,
} from '../types/storeListing';
import type { Locale } from '../i18n/dictionary';
import { buildLosslessPngMaskDataUrl } from '../utils/canvasOverlayRenderer';
import type { EditableAssetTarget, StudioCopyPatch } from '../utils/studioHelpers';
import { SafeImage } from './SafeImage';

export interface BatchRemakeProgress {
  active: boolean;
  current: number;
  total: number;
  slotIndex?: number;
}

export interface WorkbenchTabProps extends WorkbenchPhase2Props {
  activeTab: 'compare' | 'layers';
  onChangeTab: (tab: 'compare' | 'layers') => void;
  locale: Locale;
  platform: PlatformId;
  appName: string;
  target: EditableAssetTarget;
  targetLabel: string;
  targetWidth?: number;
  targetHeight?: number;
  onPickTemplate: () => void;
  currentImageUrl: string;
  activeTemplate?: StoreTemplate;
  activeSlotBlueprint?: TemplateSlotSpec;
  referenceImageUrl: string;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onApplyImageAndCopy: (newImageUrl?: string, copyPatch?: StudioCopyPatch) => void;
  batchProgress?: BatchRemakeProgress;
  onBatchRemakeAll?: () => void;
}

interface AssetAspectMeta {
  cssAspectRatio: string;
  ratio: number;
  layout: 'portrait' | 'square' | 'landscape';
  apiAspectRatio: '1:1' | '9:16' | '16:9' | '3:4';
}

const RESOLUTION_OPTIONS: Array<{
  tier: '1K' | '2K' | '4K';
  label: string;
  credits: number;
  cost: string;
}> = [
  { tier: '1K', label: '1K', credits: IMAGE_PRICES['1K'], cost: String(IMAGE_PRICES['1K']) },
  { tier: '2K', label: '2K', credits: IMAGE_PRICES['2K'], cost: String(IMAGE_PRICES['2K']) },
  { tier: '4K', label: '4K', credits: IMAGE_PRICES['4K'], cost: String(IMAGE_PRICES['4K']) },
];

const REFRAME_RATIOS: Array<{
  ratio: '9:16' | '3:4' | '16:9' | '1:1';
  label: string;
}> = [
  { ratio: '9:16', label: '9:16' },
  { ratio: '3:4', label: '3:4' },
  { ratio: '16:9', label: '16:9' },
  { ratio: '1:1', label: '1:1' },
];

function getAssetAspectMeta(
  target: EditableAssetTarget,
  targetWidth?: number,
  targetHeight?: number
): AssetAspectMeta {
  if (target.kind === 'icon') {
    return {
      cssAspectRatio: '1 / 1',
      ratio: 1,
      layout: 'square',
      apiAspectRatio: '1:1',
    };
  }
  if (target.kind === 'feature_graphic') {
    return {
      cssAspectRatio: '1024 / 500',
      ratio: 1024 / 500,
      layout: 'landscape',
      apiAspectRatio: '16:9',
    };
  }
  if (target.kind === 'header') {
    return {
      cssAspectRatio: '16 / 9',
      ratio: 16 / 9,
      layout: 'landscape',
      apiAspectRatio: '16:9',
    };
  }
  const w = targetWidth && targetWidth > 0 ? targetWidth : 9;
  const h = targetHeight && targetHeight > 0 ? targetHeight : 16;
  const ratio = w / h;
  const layout: AssetAspectMeta['layout'] =
    ratio > 1.15 ? 'landscape' : ratio >= 0.85 ? 'square' : 'portrait';
  const apiAspectRatio: AssetAspectMeta['apiAspectRatio'] =
    ratio > 1.25
      ? '16:9'
      : ratio >= 0.85
        ? '1:1'
        : Math.abs(ratio - 0.75) < 0.12
          ? '3:4'
          : '9:16';

  return {
    cssAspectRatio: `${w} / ${h}`,
    ratio,
    layout,
    apiAspectRatio,
  };
}

const DEFAULT_LAYERS_ZH: VisualLayerSpec[] = [
  {
    id: 'layer_gameplay',
    kind: 'gameplay',
    name: '实机主体层',
    description: '去掉外层缩小手机框，放大核心玩法/界面占满 80% 视觉焦点',
    editPrompt:
      'Remove any outer phone bezel/white border, enlarge the main gameplay board/UI by 35% to fill 80% of the canvas cleanly, sharpen 3D tactile textures.',
  },
  {
    id: 'layer_vfx',
    kind: 'vfx',
    name: '特效与道具层',
    description: '叠加高光粒子、道具破框特效或点击引导手势，消除静态感',
    editPrompt:
      'Add dynamic mid-action VFX: glowing particles, booster shatter/melt sparks, active item motion trails, and a crisp pointer cue.',
  },
  {
    id: 'layer_banner',
    kind: 'banner',
    name: '横幅与标题层',
    description: '升级为高对比底部斜切铆钉横幅或顶部 20% 缩略图可读大字',
    editPrompt:
      'Upgrade the headline area into a high-contrast commercial tilted vibrant ribbon banner with subtle metallic rivets and bold crisp lettering.',
  },
  {
    id: 'layer_background',
    kind: 'background',
    name: '背景光影层',
    description: '优化影棚渐变底色、中心聚光与冷暖反差，托起前景主体',
    editPrompt:
      'Enhance the background into a rich commercial studio gradient with subtle radial spotlight rays that boost foreground contrast.',
  },
];

const DEFAULT_LAYERS_EN: VisualLayerSpec[] = [
  {
    id: 'layer_gameplay',
    kind: 'gameplay',
    name: 'Gameplay / UI Subject',
    description: 'Remove outer phone frame and enlarge core subject to 80% coverage',
    editPrompt:
      'Remove any outer phone bezel/white border, enlarge the main gameplay board/UI by 35% to fill 80% of the canvas cleanly, sharpen 3D tactile textures.',
  },
  {
    id: 'layer_vfx',
    kind: 'vfx',
    name: 'VFX & Action Props',
    description: 'Add glowing sparks, motion trails, booster effects, or tap cues',
    editPrompt:
      'Add dynamic mid-action VFX: glowing particles, booster shatter/melt sparks, active item motion trails, and a crisp pointer cue.',
  },
  {
    id: 'layer_banner',
    kind: 'banner',
    name: 'Banner & Ribbon',
    description: 'Upgrade to a high-contrast tilted riveted ribbon or crisp badge',
    editPrompt:
      'Upgrade the headline area into a high-contrast commercial tilted vibrant ribbon banner with subtle metallic rivets and bold crisp lettering.',
  },
  {
    id: 'layer_background',
    kind: 'background',
    name: 'Background & Lighting',
    description: 'Refine studio gradient backdrop and rim light for max contrast',
    editPrompt:
      'Enhance the background into a rich commercial studio gradient with subtle radial spotlight rays that boost foreground contrast.',
  },
];

function clampPercent(n: number, min = 0, max = 100): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n * 10) / 10));
}

function normalizeHexColor(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) return `#${cleaned.toUpperCase()}`;
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return `#${cleaned
      .split('')
      .map((c) => c + c)
      .join('')
      .toUpperCase()}`;
  }
  return null;
}

export const VisualWorkbenchPanel: React.FC<WorkbenchTabProps> = ({
  activeTab,
  onChangeTab,
  locale,
  platform,
  appName,
  target,
  targetLabel,
  targetWidth,
  targetHeight,
  onPickTemplate,
  currentImageUrl,
  activeTemplate,
  activeSlotBlueprint,
  referenceImageUrl,
  busy,
  onBusyChange,
  onApplyImageAndCopy,
  batchProgress,
  onBatchRemakeAll,
  brandIngredients,
  onUpdateBrandIngredients,
  decomposedLayers,
  onUpdateDecomposedLayers,
  imageSize,
  onChangeImageSize,
  ownerId,
  onCreditsUpdated,
}) => {
  const slotKey = `${platform}_${target.kind}_${target.kind === 'screenshot' ? target.slotIndex : 0}`;
  const arrowMarkerId = useId();
  const [diagnosesBySlot, setDiagnosesBySlot] = useState<
    Record<string, CompareDiagnosisResult>
  >({});
  const [historyBySlot, setHistoryBySlot] = useState<
    Record<string, { label: string; imageUrl: string }[]>
  >({});

  // Fallback local state for optional Phase 2 props so standalone callers stay safe
  const [localImageSize, setLocalImageSize] = useState<ImageResolutionTier>('1K');
  const [localDecomposedBySlot, setLocalDecomposedBySlot] = useState<
    Record<string, DecomposedLayer[]>
  >({});
  const [localBrandKit, setLocalBrandKit] = useState<BrandIngredientsKit>(() => ({
    enabled: false,
    appIconUrl: '',
    heroStyleRefUrl: referenceImageUrl || activeTemplate?.previewUrl || '',
    extraRefUrls: [],
    brandPalette: (activeTemplate?.palette || []).slice(0, 5),
    styleDirective: '',
  }));

  const effectiveImageSize: ImageResolutionTier = imageSize ?? localImageSize;
  const effectiveDecomposedLayers: DecomposedLayer[] =
    decomposedLayers ?? localDecomposedBySlot[slotKey] ?? [];
  const effectiveBrandKit: BrandIngredientsKit = brandIngredients ?? localBrandKit;

  const handleSelectImageSize = (nextSize: ImageResolutionTier) => {
    setLocalImageSize(nextSize);
    onChangeImageSize?.(nextSize);
  };

  const updateDecomposedLayers = (nextLayers: DecomposedLayer[]) => {
    setLocalDecomposedBySlot((prev) => ({ ...prev, [slotKey]: nextLayers }));
    onUpdateDecomposedLayers?.(nextLayers);
  };

  const updateBrandKit = (nextKit: BrandIngredientsKit) => {
    setLocalBrandKit(nextKit);
    onUpdateBrandIngredients?.(nextKit);
  };

  const [selectedLayerKind, setSelectedLayerKind] = useState<VisualLayerKind>('gameplay');
  const [layerInstruction, setLayerInstruction] = useState('');
  const [inPlaceText, setInPlaceText] = useState('');
  const [regionBox, setRegionBox] = useState<NormalizedRegionBox | null>(null);
  const [detectedElements, setDetectedElements] = useState<DetectedVisualElement[]>([]);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [selectedElementLabel, setSelectedElementLabel] = useState<string>('');
  const [moveMode, setMoveMode] = useState(false);
  const [toBox, setToBox] = useState<NormalizedRegionBox | null>(null);
  const [dragState, setDragState] = useState<
    | null
    | { kind: 'draw'; startX: number; startY: number }
    | {
        kind: 'move_to';
        startX: number;
        startY: number;
        initialBox: NormalizedRegionBox;
      }
  >(null);

  const [panelError, setPanelError] = useState('');
  const [panelStatus, setPanelStatus] = useState('');
  const [activeOperation, setActiveOperation] = useState<
    null | 'diagnose' | 'remake' | 'layer' | 'detect' | 'decompose' | 'reframe'
  >(null);
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [workbenchMode, setWorkbenchMode] = useState<'simple' | 'advanced'>('simple');
  const [simplePrompt, setSimplePrompt] = useState('');
  const [blueprintExpanded, setBlueprintExpanded] = useState(false);
  const [brandKitExpanded, setBrandKitExpanded] = useState(false);
  const [newPaletteHex, setNewPaletteHex] = useState('#141413');
  const [newExtraRefUrl, setNewExtraRefUrl] = useState('');
  const [decomposeMode, setDecomposeMode] = useState<'layers' | 'cutout'>('layers');

  const canvasBoxRef = useRef<HTMLDivElement | null>(null);

  const diagnosis = diagnosesBySlot[slotKey];
  const slotHistory = historyBySlot[slotKey] || [];
  const aspectMeta = useMemo(
    () => getAssetAspectMeta(target, targetWidth, targetHeight),
    [target, targetWidth, targetHeight]
  );

  const layers = useMemo<VisualLayerSpec[]>(() => {
    if (diagnosis?.suggestedLayers && diagnosis.suggestedLayers.length > 0) {
      return diagnosis.suggestedLayers;
    }
    return locale === 'zh' ? DEFAULT_LAYERS_ZH : DEFAULT_LAYERS_EN;
  }, [diagnosis, locale]);

  const activeLayer = useMemo(
    () => layers.find((l) => l.kind === selectedLayerKind) || layers[0],
    [layers, selectedLayerKind]
  );

  const activeMoveInstruction: MoveBoxInstruction | undefined = useMemo(() => {
    if (!moveMode || !regionBox || !toBox) return undefined;
    return {
      fromBox: regionBox,
      toBox,
      elementLabel: selectedElementLabel || activeLayer?.name || selectedLayerKind,
    };
  }, [moveMode, regionBox, toBox, selectedElementLabel, activeLayer, selectedLayerKind]);

  useEffect(() => {
    setPanelError('');
    setPanelStatus('');
    setRegionBox(null);
    setDetectedElements([]);
    setSelectedElementId(null);
    setSelectedElementLabel('');
    setMoveMode(false);
    setToBox(null);
    setInPlaceText('');
    setDetailsExpanded(false);
    setBlueprintExpanded(false);
  }, [slotKey]);

  const notifyCredits = (data: unknown) => {
    const balanceUsd = (data as { credits?: { balanceUsd?: string } } | null)?.credits
      ?.balanceUsd;
    if (typeof balanceUsd === 'string' && balanceUsd) {
      onCreditsUpdated?.(balanceUsd);
    }
  };

  const pushHistory = (label: string, prevUrl: string) => {
    if (!prevUrl) return;
    setHistoryBySlot((prev) => ({
      ...prev,
      [slotKey]: [{ label, imageUrl: prevUrl }, ...(prev[slotKey] || [])].slice(0, 8),
    }));
  };

  const clearSelectionAndMove = () => {
    setRegionBox(null);
    setSelectedElementId(null);
    setSelectedElementLabel('');
    setMoveMode(false);
    setToBox(null);
    setInPlaceText('');
  };

  const handleRunCompareDiagnosis = async () => {
    if (busy) return;
    setPanelError('');
    setPanelStatus('');
    setActiveOperation('diagnose');
    onBusyChange(true);
    try {
      const resp = await accountFetch('/api/ai/compare-diagnose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userImageUrl: currentImageUrl,
          referenceImageUrl,
          appName,
          referenceAppName:
            activeTemplate?.realListing?.trackName || activeTemplate?.name || 'Benchmark App',
          platform,
          slotIndex: target.kind === 'screenshot' ? target.slotIndex : 1,
          slotGuide: activeSlotBlueprint
            ? {
                role: activeSlotBlueprint.role[locale],
                compositionGuide: activeSlotBlueprint.compositionGuide?.[locale],
                whyThisWorks: activeSlotBlueprint.whyThisWorks?.[locale],
                replicationSteps: activeSlotBlueprint.replicationSteps?.[locale],
              }
            : {},
          locale,
          ownerId,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Diagnosis failed');
      }
      notifyCredits(data);
      setDiagnosesBySlot((prev) => ({ ...prev, [slotKey]: data.diagnosis }));
      setPanelStatus(
        locale === 'zh'
          ? 'Gemini 诊断完成，可直接一键重做或展开详情。'
          : 'Gemini diagnosis ready. Remake now or expand details.'
      );
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Diagnosis failed');
    } finally {
      setActiveOperation(null);
      onBusyChange(false);
    }
  };

  const handleFullRemake = async () => {
    if (busy) return;
    setPanelError('');
    setPanelStatus('');
    const prevUrl = currentImageUrl;
    setActiveOperation('remake');
    onBusyChange(true);
    try {
      const promptToUse =
        diagnosis?.remakePrompt ||
        activeSlotBlueprint?.promptHint ||
        activeTemplate?.promptRecipe ||
        'Upgrade into a high-conversion full-bleed commercial store poster with crisp subject scale and vivid polish.';

      let maskDataUrl: string | undefined;
      if (activeMoveInstruction || (regionBox && regionBox.w >= 2 && regionBox.h >= 2)) {
        const maskResult = await buildLosslessPngMaskDataUrl({
          imageUrl: currentImageUrl,
          boxes: activeMoveInstruction
            ? [activeMoveInstruction.fromBox, activeMoveInstruction.toBox]
            : [regionBox!],
          fallbackWidth: targetWidth,
          fallbackHeight: targetHeight,
        });
        maskDataUrl = maskResult.maskDataUrl;
      }

      const resp = await accountFetch('/api/ai/remake-visual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'full_remake',
          userImageUrl: currentImageUrl,
          referenceImageUrl,
          appName,
          platform,
          targetKind: target.kind,
          slotIndex: target.kind === 'screenshot' ? target.slotIndex : 1,
          remakePrompt: workbenchMode==='simple' && simplePrompt.trim()
            ? 'Follow this editing request: ' + simplePrompt.trim()
            : promptToUse,
          headline: workbenchMode==='simple' && simplePrompt.trim() ? '' :
            diagnosis?.recommendedHeadline ||
            activeSlotBlueprint?.headlineFormula[locale] ||
            '',
          locale,
          imageSize: effectiveImageSize,
          maskDataUrl,
          moveInstruction: activeMoveInstruction,
          brandIngredients: effectiveBrandKit,
          ownerId,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Remake failed');

      notifyCredits(data);
      pushHistory(locale === 'zh' ? '重做前原图' : 'Before Remake', prevUrl);
      onApplyImageAndCopy(
        data.imageUrl,
        diagnosis?.recommendedHeadline
          ? {
              headline: diagnosis.recommendedHeadline,
              subline: diagnosis.recommendedSubline,
            }
          : undefined
      );
      setPanelStatus(
        locale === 'zh'
          ? `Nano Banana 3 (${effectiveImageSize}) 已生成新版海报。`
          : `Nano Banana 3 (${effectiveImageSize}) generated the upgraded poster.`
      );
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Remake failed');
    } finally {
      setActiveOperation(null);
      onBusyChange(false);
    }
  };

  const handleLayerLocalEdit = async () => {
    if (busy) return;
    setPanelError('');
    setPanelStatus('');
    const prevUrl = currentImageUrl;
    setActiveOperation('layer');
    onBusyChange(true);
    try {
      const trimmedReplace = inPlaceText.trim();
      const trimmedInstr = layerInstruction.trim();
      const replacePrefix = trimmedReplace
        ? `Replace the text inside the selected ${selectedLayerKind} element in-place with exact copy: "${trimmedReplace}". Preserve existing art style, contrast, and surrounding pixels.`
        : '';
      const instruction =
        [replacePrefix, trimmedInstr].filter(Boolean).join(' ') ||
        activeLayer?.editPrompt ||
        '';

      let maskDataUrl: string | undefined;
      if (activeMoveInstruction || (regionBox && regionBox.w >= 2 && regionBox.h >= 2)) {
        const maskResult = await buildLosslessPngMaskDataUrl({
          imageUrl: currentImageUrl,
          boxes: activeMoveInstruction
            ? [activeMoveInstruction.fromBox, activeMoveInstruction.toBox]
            : [regionBox!],
          fallbackWidth: targetWidth,
          fallbackHeight: targetHeight,
        });
        maskDataUrl = maskResult.maskDataUrl;
      }

      const resp = await accountFetch('/api/ai/remake-visual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'layer_edit',
          userImageUrl: currentImageUrl,
          appName,
          platform,
          targetKind: target.kind,
          slotIndex: target.kind === 'screenshot' ? target.slotIndex : 1,
          layerKind: selectedLayerKind,
          layerInstruction: instruction,
          regionBox: regionBox || undefined,
          moveInstruction: activeMoveInstruction,
          maskDataUrl,
          brandIngredients: effectiveBrandKit,
          imageSize: effectiveImageSize,
          locale,
          ownerId,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Layer edit failed');

      notifyCredits(data);
      pushHistory(
        activeMoveInstruction
          ? `${selectedElementLabel || selectedLayerKind} (Move)`
          : `${activeLayer?.name || selectedLayerKind}${regionBox ? ' (Mask)' : ''}`,
        prevUrl
      );
      onApplyImageAndCopy(data.imageUrl);
      setLayerInstruction('');
      setInPlaceText('');
      if (activeMoveInstruction) {
        setMoveMode(false);
        setToBox(null);
      }
      setPanelStatus(
        locale === 'zh'
          ? `已完成「${selectedElementLabel || activeLayer?.name}」${activeMoveInstruction ? '空间位移' : regionBox ? '硬遮罩精修' : '图层精修'}。`
          : `Updated "${selectedElementLabel || activeLayer?.name}" (${effectiveImageSize}).`
      );
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Layer edit failed');
    } finally {
      setActiveOperation(null);
      onBusyChange(false);
    }
  };

  const handleDetectElements = async () => {
    if (busy) return;
    setPanelError('');
    setPanelStatus('');
    setActiveOperation('detect');
    onBusyChange(true);
    try {
      const resp = await accountFetch('/api/ai/detect-elements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageUrl: currentImageUrl,
          platform,
          slotIndex: target.kind === 'screenshot' ? target.slotIndex : 1,
          locale,
          ownerId,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Element detection failed');

      notifyCredits(data);
      const list = Array.isArray(data.elements)
        ? (data.elements as DetectedVisualElement[])
        : [];
      setDetectedElements(list);
      setPanelStatus(
        locale === 'zh'
          ? `已识别 ${list.length} 个可编辑元素，点击框选即可精准编辑或移动。`
          : `Detected ${list.length} editable elements. Click a box to select or move.`
      );
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Element detection failed');
    } finally {
      setActiveOperation(null);
      onBusyChange(false);
    }
  };

  const handleDecomposeLayers = async () => {
    if (busy) return;
    setPanelError('');
    setPanelStatus('');
    setActiveOperation('decompose');
    onBusyChange(true);
    try {
      const decomposeSize: '1K' | '2K' | '4K' =
        effectiveImageSize === '4K' || effectiveImageSize === '8K'
          ? '4K'
          : effectiveImageSize === '2K'
            ? '2K'
            : '1K';

      const resp = await accountFetch('/api/ai/decompose-layers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userImageUrl: currentImageUrl,
          platform,
          aspectRatio: aspectMeta.apiAspectRatio,
          imageSize: decomposeSize,
          mode: decomposeMode,
          ownerId,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Layer decomposition failed');

      notifyCredits(data);
      const returnedLayers = Array.isArray(data.layers)
        ? (data.layers as DecomposedLayer[])
        : [];
      updateDecomposedLayers(returnedLayers);
      setPanelStatus(
        locale === 'zh'
          ? `已拆解为 ${returnedLayers.length} 个透明 RGBA PNG 图层。`
          : `Decomposed into ${returnedLayers.length} transparent RGBA PNG layers.`
      );
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Layer decomposition failed');
    } finally {
      setActiveOperation(null);
      onBusyChange(false);
    }
  };

  const handleReframe = async (targetAspectRatio: '9:16' | '3:4' | '16:9' | '1:1') => {
    if (busy) return;
    setPanelError('');
    setPanelStatus('');
    const prevUrl = currentImageUrl;
    setActiveOperation('reframe');
    onBusyChange(true);
    try {
      const resp = await accountFetch('/api/ai/reframe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userImageUrl: currentImageUrl,
          targetAspectRatio,
          platform,
          imageSize: effectiveImageSize,
          appName,
          brandIngredients: effectiveBrandKit,
          ownerId,
          locale,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Reframe failed');

      notifyCredits(data);
      pushHistory(`Reframe ${targetAspectRatio}`, prevUrl);
      onApplyImageAndCopy(data.imageUrl);
      setPanelStatus(
        locale === 'zh'
          ? `已智能扩画重构为 ${targetAspectRatio} 比例。`
          : `Reframed image to ${targetAspectRatio} (${effectiveImageSize}).`
      );
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Reframe failed');
    } finally {
      setActiveOperation(null);
      onBusyChange(false);
    }
  };

  const handleSelectDetectedElement = (el: DetectedVisualElement) => {
    setSelectedElementId(el.id);
    setSelectedElementLabel(el.label);
    setRegionBox({ ...el.box });
    setSelectedLayerKind(el.layerKind);
    if (moveMode) {
      setToBox({ ...el.box });
    } else {
      setToBox(null);
    }
  };

  const toggleMoveMode = () => {
    if (!regionBox) return;
    if (moveMode) {
      setMoveMode(false);
      setToBox(null);
    } else {
      setMoveMode(true);
      setToBox({
        x: clampPercent(regionBox.x + 4, 0, 100 - regionBox.w),
        y: clampPercent(regionBox.y + 4, 0, 100 - regionBox.h),
        w: regionBox.w,
        h: regionBox.h,
      });
    }
  };

  // Interactive pointer drag for local region mask box or Move Mode toBox repositioning
  const getRelativePercent = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = canvasBoxRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    return { x, y };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getRelativePercent(e);
    if (moveMode && regionBox) {
      const initial = toBox || regionBox;
      setToBox(initial);
      setDragState({
        kind: 'move_to',
        startX: pt.x,
        startY: pt.y,
        initialBox: initial,
      });
      return;
    }
    setSelectedElementId(null);
    setSelectedElementLabel('');
    setToBox(null);
    setDragState({ kind: 'draw', startX: pt.x, startY: pt.y });
    setRegionBox({ x: pt.x, y: pt.y, w: 0, h: 0 });
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState) return;
    const pt = getRelativePercent(e);
    if (dragState.kind === 'move_to') {
      const dx = pt.x - dragState.startX;
      const dy = pt.y - dragState.startY;
      const nextX = clampPercent(dragState.initialBox.x + dx, 0, 100 - dragState.initialBox.w);
      const nextY = clampPercent(dragState.initialBox.y + dy, 0, 100 - dragState.initialBox.h);
      setToBox({
        ...dragState.initialBox,
        x: nextX,
        y: nextY,
      });
      return;
    }
    setRegionBox({
      x: Math.min(dragState.startX, pt.x),
      y: Math.min(dragState.startY, pt.y),
      w: Math.abs(pt.x - dragState.startX),
      h: Math.abs(pt.y - dragState.startY),
    });
  };

  const onPointerUp = () => {
    if (dragState?.kind === 'draw') {
      setRegionBox((prev) => (prev && prev.w >= 4 && prev.h >= 4 ? prev : null));
    }
    setDragState(null);
  };

  const isWorking = busy || Boolean(batchProgress?.active);
  const progressCaption = batchProgress?.active
    ? locale === 'zh'
      ? `Banana 3 批量重做中 ${batchProgress.current}/${batchProgress.total}...`
      : `Batch Remake ${batchProgress.current}/${batchProgress.total}...`
    : activeOperation === 'diagnose'
      ? locale === 'zh'
        ? 'Gemini 双图视觉扫描分析中...'
        : 'Gemini scanning frames...'
      : activeOperation === 'detect'
        ? locale === 'zh'
          ? 'Gemini 正在识别可编辑区域...'
          : 'Detecting editable elements...'
        : activeOperation === 'decompose'
          ? locale === 'zh'
            ? 'Nano Banana 3 正在拆解 RGBA 透明图层...'
            : 'Decomposing RGBA PNG layers...'
          : activeOperation === 'reframe'
            ? locale === 'zh'
              ? 'Nano Banana 3 正在智能扩画重排版...'
              : 'Reframing aspect ratio...'
            : activeOperation === 'layer'
              ? locale === 'zh'
                ? 'Nano Banana 3 局部硬遮罩重绘中...'
                : 'Banana 3 refining masked layer...'
              : locale === 'zh'
                ? 'Nano Banana 3 商业海报渲染中...'
                : 'Banana 3 rendering poster...';

  const regionCanvasWidthClass =
    aspectMeta.layout === 'landscape'
      ? 'w-full'
      : aspectMeta.layout === 'square'
        ? 'w-[216px]'
        : 'w-[190px]';

  const handleToggleLayerVisibility = (layerId: string) => {
    updateDecomposedLayers(
      effectiveDecomposedLayers.map((l) =>
        l.id === layerId ? { ...l, visible: !l.visible } : l
      )
    );
  };

  const handlePromoteLayerPlate = (layer: DecomposedLayer) => {
    pushHistory(
      locale === 'zh' ? `切换前 (${layer.role})` : `Before ${layer.role}`,
      currentImageUrl
    );
    onApplyImageAndCopy(layer.imageUrl);
    setPanelStatus(
      locale === 'zh'
        ? `已将「${layer.label}」应用为当前底图。`
        : `Promoted "${layer.label}" as active plate.`
    );
  };

  const handleAddPaletteColor = () => {
    const normalized = normalizeHexColor(newPaletteHex);
    if (!normalized) return;
    if (effectiveBrandKit.brandPalette.includes(normalized)) return;
    updateBrandKit({
      ...effectiveBrandKit,
      brandPalette: [...effectiveBrandKit.brandPalette, normalized].slice(0, 5),
    });
  };

  const handleRemovePaletteColor = (idx: number) => {
    updateBrandKit({
      ...effectiveBrandKit,
      brandPalette: effectiveBrandKit.brandPalette.filter((_, i) => i !== idx),
    });
  };

  const handleAddExtraRefUrl = () => {
    const cleaned = newExtraRefUrl.trim();
    if (!cleaned || effectiveBrandKit.extraRefUrls.length >= 3) return;
    updateBrandKit({
      ...effectiveBrandKit,
      extraRefUrls: [...effectiveBrandKit.extraRefUrls, cleaned].slice(0, 3),
    });
    setNewExtraRefUrl('');
  };

  const renderBrandIngredientsTray = () => (
    <div className="rounded-xl border border-[var(--lc-light-border)] bg-[var(--lc-light-bg)] overflow-hidden">
      <div className="px-3 py-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setBrandKitExpanded((v) => !v)}
          className="flex items-center gap-1.5 min-w-0 text-left"
        >
          <Palette className="w-3.5 h-3.5 text-[var(--lc-light-text)] shrink-0" />
          <span className="text-[11px] font-semibold text-[var(--lc-light-text)] truncate">
            {locale === 'zh' ? '品牌视觉套件' : 'Brand Ingredients Kit'}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-[var(--lc-light-surface)] border border-[var(--lc-light-border)] text-[9px] font-mono text-[var(--lc-light-text-muted)] shrink-0">
            {effectiveBrandKit.enabled
              ? locale === 'zh'
                ? '已锁定'
                : 'Locked'
              : locale === 'zh'
                ? '未锁定'
                : 'Off'}
          </span>
          {brandKitExpanded ? (
            <ChevronUp className="w-3.5 h-3.5 text-[var(--lc-light-text-muted)] shrink-0" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-[var(--lc-light-text-muted)] shrink-0" />
          )}
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={effectiveBrandKit.enabled}
          onClick={() =>
            updateBrandKit({
              ...effectiveBrandKit,
              enabled: !effectiveBrandKit.enabled,
            })
          }
          className={`px-2 py-1 rounded-lg text-[10px] font-semibold inline-flex items-center gap-1 border transition-colors shrink-0 ${
            effectiveBrandKit.enabled
              ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)] border-[var(--lc-accent)]'
              : 'bg-[var(--lc-light-surface)] text-[var(--lc-light-text-muted)] border-[var(--lc-light-border-strong)] hover:text-[var(--lc-light-text)]'
          }`}
          title={
            locale === 'zh'
              ? '跨全部 5 槽位与扩画锁定一致风格'
              : 'Lock across all 5 slots & reframes'
          }
        >
          {effectiveBrandKit.enabled ? (
            <Lock className="w-3 h-3" />
          ) : (
            <Unlock className="w-3 h-3" />
          )}
          <span>{locale === 'zh' ? '全套锁定' : 'Lock All 5'}</span>
        </button>
      </div>

      {brandKitExpanded && (
        <div className="p-3 border-t border-[var(--lc-light-border)] bg-[var(--lc-light-surface)] space-y-2.5 text-[11px]">
          <div className="text-[10px] text-[var(--lc-light-text-muted)] leading-snug">
            {locale === 'zh'
              ? '启用「锁定跨全部 5 槽位与扩画」后，每次重做与 Reframe 都会注入应用图标、主视觉参考图与品牌色板。'
              : 'Lock across all 5 slots & reframes to inject App Icon, Hero Style, and Palette into every render.'}
          </div>

          {/* App Icon & Hero Reference Style */}
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <div className="text-[10px] font-semibold text-[var(--lc-light-text)]">
                {locale === 'zh' ? 'App 图标' : 'App Icon'}
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-8 h-8 rounded-lg overflow-hidden border border-[var(--lc-light-border)] bg-[var(--lc-dark-bg)] shrink-0 flex items-center justify-center">
                  {effectiveBrandKit.appIconUrl ? (
                    <SafeImage
                      src={effectiveBrandKit.appIconUrl}
                      alt="App icon ingredient"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="w-3.5 h-3.5 text-[var(--lc-dark-text-muted)]" />
                  )}
                </div>
                <input
                  type="text"
                  value={effectiveBrandKit.appIconUrl}
                  onChange={(e) =>
                    updateBrandKit({
                      ...effectiveBrandKit,
                      appIconUrl: e.target.value,
                    })
                  }
                  placeholder="Icon URL..."
                  className="min-w-0 flex-1 h-8 px-2 text-[10px] bg-[var(--lc-light-bg)] border border-[var(--lc-light-border)] rounded-lg text-[var(--lc-light-text)] placeholder:text-[var(--lc-light-text-muted)] focus:outline-none focus:border-[var(--lc-accent)]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="text-[10px] font-semibold text-[var(--lc-light-text)]">
                {locale === 'zh' ? '主视觉参考' : 'Hero Style Ref'}
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-8 h-8 rounded-lg overflow-hidden border border-[var(--lc-light-border)] bg-[var(--lc-dark-bg)] shrink-0 flex items-center justify-center">
                  {effectiveBrandKit.heroStyleRefUrl ? (
                    <SafeImage
                      src={effectiveBrandKit.heroStyleRefUrl}
                      alt="Hero style reference"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="w-3.5 h-3.5 text-[var(--lc-dark-text-muted)]" />
                  )}
                </div>
                <input
                  type="text"
                  value={effectiveBrandKit.heroStyleRefUrl}
                  onChange={(e) =>
                    updateBrandKit({
                      ...effectiveBrandKit,
                      heroStyleRefUrl: e.target.value,
                    })
                  }
                  placeholder="Hero Ref URL..."
                  className="min-w-0 flex-1 h-8 px-2 text-[10px] bg-[var(--lc-light-bg)] border border-[var(--lc-light-border)] rounded-lg text-[var(--lc-light-text)] placeholder:text-[var(--lc-light-text-muted)] focus:outline-none focus:border-[var(--lc-accent)]"
                />
              </div>
            </div>
          </div>

          {/* Brand Palette Swatches (up to 5 hex colors) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold text-[var(--lc-light-text)]">
                {locale === 'zh' ? '品牌色板 (最多 5 色)' : 'Brand Palette (up to 5)'}
              </span>
              {activeTemplate?.palette && activeTemplate.palette.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    updateBrandKit({
                      ...effectiveBrandKit,
                      brandPalette: activeTemplate.palette.slice(0, 5),
                    })
                  }
                  className="text-[10px] font-medium text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)]"
                >
                  {locale === 'zh' ? '同步模板色' : 'Sync template'}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {effectiveBrandKit.brandPalette.map((hex, idx) => (
                <span
                  key={`${hex}_${idx}`}
                  className="inline-flex items-center gap-1 pl-1 pr-1.5 py-0.5 rounded-md border border-[var(--lc-light-border-strong)] bg-[var(--lc-light-bg)] text-[10px] font-mono text-[var(--lc-light-text)]"
                >
                  <span
                    className="w-3 h-3 rounded-sm border border-[var(--lc-light-border)] shrink-0"
                    style={{ backgroundColor: hex }}
                  />
                  <span>{hex}</span>
                  <button
                    type="button"
                    onClick={() => handleRemovePaletteColor(idx)}
                    className="text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)]"
                    aria-label="Remove color"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </span>
              ))}

              {effectiveBrandKit.brandPalette.length < 5 && (
                <div className="inline-flex items-center gap-1">
                  <input
                    type="text"
                    value={newPaletteHex}
                    onChange={(e) => setNewPaletteHex(e.target.value)}
                    placeholder="#141413"
                    className="w-16 h-6 px-1.5 text-[10px] font-mono bg-[var(--lc-light-bg)] border border-[var(--lc-light-border)] rounded text-[var(--lc-light-text)] focus:outline-none focus:border-[var(--lc-accent)]"
                  />
                  <button
                    type="button"
                    onClick={handleAddPaletteColor}
                    className="h-6 px-1.5 rounded border border-[var(--lc-light-border-strong)] bg-[var(--lc-light-surface-subtle)] text-[var(--lc-light-text)] text-[10px] inline-flex items-center"
                    aria-label="Add palette swatch"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Extra Reference URLs (up to 3) */}
          <div className="space-y-1">
            <div className="text-[10px] font-semibold text-[var(--lc-light-text)]">
              {locale === 'zh'
                ? `补充参考图 (${effectiveBrandKit.extraRefUrls.length}/3)`
                : `Extra References (${effectiveBrandKit.extraRefUrls.length}/3)`}
            </div>
            {effectiveBrandKit.extraRefUrls.length > 0 && (
              <div className="space-y-1">
                {effectiveBrandKit.extraRefUrls.map((url, idx) => (
                  <div
                    key={`${url}_${idx}`}
                    className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-[var(--lc-light-bg)] border border-[var(--lc-light-border)]"
                  >
                    <span className="text-[10px] font-mono text-[var(--lc-light-text-muted)] truncate">
                      {url}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateBrandKit({
                          ...effectiveBrandKit,
                          extraRefUrls: effectiveBrandKit.extraRefUrls.filter(
                            (_, i) => i !== idx
                          ),
                        })
                      }
                      className="text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)] shrink-0"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            {effectiveBrandKit.extraRefUrls.length < 3 && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newExtraRefUrl}
                  onChange={(e) => setNewExtraRefUrl(e.target.value)}
                  placeholder={
                    locale === 'zh' ? '添加额外参考图 URL...' : 'Add extra ref URL...'
                  }
                  className="min-w-0 flex-1 h-7 px-2 text-[10px] bg-[var(--lc-light-bg)] border border-[var(--lc-light-border)] rounded-lg text-[var(--lc-light-text)] placeholder:text-[var(--lc-light-text-muted)] focus:outline-none focus:border-[var(--lc-accent)]"
                />
                <button
                  type="button"
                  onClick={handleAddExtraRefUrl}
                  className="h-7 px-2 rounded-lg border border-[var(--lc-light-border-strong)] bg-[var(--lc-light-surface-subtle)] text-[10px] font-semibold text-[var(--lc-light-text)] shrink-0"
                >
                  {locale === 'zh' ? '添加' : 'Add'}
                </button>
              </div>
            )}
          </div>

          {/* Style Directive */}
          <input
            type="text"
            value={effectiveBrandKit.styleDirective || ''}
            onChange={(e) =>
              updateBrandKit({
                ...effectiveBrandKit,
                styleDirective: e.target.value,
              })
            }
            placeholder={
              locale === 'zh'
                ? '可选：统一质感指令（如：哑光玻璃拟态、暖铜描边）'
                : 'Optional style directive (e.g. matte editorial, warm bronze rim)'
            }
            className="w-full h-7 px-2 text-[10px] bg-[var(--lc-light-bg)] border border-[var(--lc-light-border)] rounded-lg text-[var(--lc-light-text)] placeholder:text-[var(--lc-light-text-muted)] focus:outline-none focus:border-[var(--lc-accent)]"
          />
        </div>
      )}
    </div>
  );

  const renderResolutionSelector = () => (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--lc-light-border)] bg-[var(--lc-light-bg)] px-2.5 py-1.5">
      <span className="text-[10px] font-semibold text-[var(--lc-light-text-muted)] uppercase tracking-wide shrink-0">
        {locale === 'zh' ? '输出分辨率' : 'Resolution'}
      </span>
      <div className="inline-flex items-center gap-1">
        {RESOLUTION_OPTIONS.map((opt) => {
          const active = effectiveImageSize === opt.tier;
          return (
            <button
              key={opt.tier}
              type="button"
              disabled={isWorking}
              onClick={() => handleSelectImageSize(opt.tier)}
              className={`h-6 px-2 rounded-md text-[10px] font-mono tabular-nums transition-colors inline-flex items-center gap-1 ${
                active
                  ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)] font-semibold'
                  : 'bg-[var(--lc-light-surface)] text-[var(--lc-light-text)] border border-[var(--lc-light-border)] hover:border-[var(--lc-light-border-strong)]'
              }`}
            >
              <span>{opt.label}</span>
              <span className="opacity-75">{opt.cost}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <aside className="w-full lg:w-[340px] xl:w-[360px] shrink-0 bg-[var(--lc-studio-surface)] border-t lg:border-t-0 lg:border-l border-[var(--lc-studio-border)] flex flex-col lg:h-full overflow-hidden">
      {/* Image tools */}
      <div className="p-3.5 border-b border-[var(--lc-studio-border)] space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-full bg-[var(--lc-studio-bg)] p-0.5 border border-[var(--lc-studio-border)]">
            {(
              [
                { id: 'simple', label: locale === 'zh' ? '极简' : 'Simple' },
                { id: 'advanced', label: locale === 'zh' ? '专业' : 'Advanced' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setWorkbenchMode(m.id)}
                className={`h-7 px-3 rounded-full text-[11px] font-semibold transition-all ${
                  workbenchMode === m.id
                    ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)]'
                    : 'text-[var(--lc-studio-muted)] hover:text-[var(--lc-studio-ink)]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] font-mono text-[var(--lc-studio-muted)] truncate">
            {targetLabel}
          </span>
        </div>

        {workbenchMode === 'advanced' && (
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--lc-studio-bg)] p-1 border border-[var(--lc-studio-border)]">
            {(
              [
                {
                  id: 'compare',
                  icon: ScanSearch,
                  label: locale === 'zh' ? '对比' : 'Compare',
                },
                {
                  id: 'layers',
                  icon: Layers,
                  label: locale === 'zh' ? '分层' : 'Layers',
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeTab(tab.id)}
                  className={`h-7 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-all ${
                    activeTab === tab.id
                      ? 'bg-[var(--lc-studio-surface-2)] text-[var(--lc-studio-ink)]'
                      : 'text-[var(--lc-studio-muted)] hover:text-[var(--lc-studio-ink)]'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Quick edits */}
      {workbenchMode === 'simple' && (
        <div className="flex-1 overflow-y-auto p-3.5 flex flex-col gap-3.5">
          {isWorking && (
            <div className="relative overflow-hidden rounded-xl border border-[var(--lc-studio-border-strong)] bg-[var(--lc-studio-bg)] px-3 py-2">
              <div className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-[var(--lc-accent)]/12 to-transparent animate-scan-sweep" />
              <div className="relative flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--lc-studio-ink)]">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span className="truncate">{progressCaption}</span>
                </span>
                {batchProgress?.active && (
                  <span className="tabular-nums font-semibold shrink-0">
                    {batchProgress.current}/{batchProgress.total}
                  </span>
                )}
              </div>
            </div>
          )}

          {panelError && !isWorking && (
            <div className="p-2.5 rounded-xl bg-[var(--lc-studio-bg)] border border-[var(--lc-status-err)] text-[11px] text-[var(--lc-studio-ink)]">
              {panelError}
            </div>
          )}

          {/* Compact Visual Pair (Image > Text) */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl overflow-hidden border border-[var(--lc-studio-border)] bg-[var(--lc-studio-bg)] p-1.5">
              <div className="aspect-[9/16] rounded-lg overflow-hidden bg-[var(--lc-studio-bg)]">
                <SafeImage
                  src={currentImageUrl}
                  alt="Current"
                  className="w-full h-full object-cover object-top"
                />
              </div>
              <div className="mt-1.5 text-[10px] font-mono text-center text-[var(--lc-studio-muted)]">
                {locale === 'zh' ? '当前' : 'Yours'}
              </div>
            </div>
            <div className="rounded-xl overflow-hidden border border-[var(--lc-studio-border)] bg-[var(--lc-studio-bg)] p-1.5">
              <div className="aspect-[9/16] rounded-lg overflow-hidden bg-[var(--lc-studio-bg)]">
                {referenceImageUrl ? <SafeImage
                  src={referenceImageUrl}
                  alt="Reference"
                  className="w-full h-full object-cover object-top"
                /> : <button onClick={onPickTemplate} className="w-full h-full text-xs text-blue-700 bg-blue-50 hover:bg-blue-100 border border-dashed border-blue-200 rounded-lg flex flex-col gap-2 items-center justify-center"><Plus size={18}/>{locale === 'zh' ? '选择模板' : 'Choose template'}</button>}
              </div>
              <div className="mt-1.5 text-[10px] font-mono text-center text-[var(--lc-studio-muted)] truncate">
                {activeTemplate?.sourceAppName || (locale === 'zh' ? '参考图' : 'Reference')}
              </div>
            </div>
          </div>

          {/* Edit instructions */}
          <div className="rounded-2xl border border-[var(--lc-studio-border)] bg-[var(--lc-studio-bg)] p-3 space-y-2.5">
            <textarea
              rows={3}
              value={simplePrompt}
              onChange={(e) => setSimplePrompt(e.target.value)}
              placeholder={
                locale === 'zh'
                  ? '描述你想调整的地方…'
                  : 'Describe the changes you want…'
              }
              className="w-full bg-transparent text-xs text-[var(--lc-studio-ink)] placeholder:text-[var(--lc-studio-muted)] resize-none focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5">
              {(
                locale === 'zh'
                  ? ['增强对比度', '大标题居中', '保留实机主角']
                  : ['Boost contrast', 'Bold top headline', 'Keep core UI']
              ).map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setSimplePrompt(chip)}
                  className="px-2 py-1 rounded-full border border-[var(--lc-studio-border)] bg-[var(--lc-studio-surface)] hover:border-[var(--lc-studio-border-strong)] text-[10px] text-[var(--lc-studio-muted)] hover:text-[var(--lc-studio-ink)] transition-colors"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>

          {/* Generate */}
          <button
            type="button"
            disabled={isWorking}
            onClick={() => void handleFullRemake()}
            className="h-11 w-full rounded-full bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)] hover:opacity-90 disabled:opacity-50 text-xs font-bold inline-flex items-center justify-center gap-2 transition-opacity"
          >
            {activeOperation === 'remake' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>
              {locale === 'zh' ? '重新生成图片' : 'Generate new version'}
              {ownerId &&
                ` · ${RESOLUTION_OPTIONS.find((option) => option.tier === effectiveImageSize)?.credits ?? IMAGE_PRICES['8K']} ${locale === 'zh' ? '积分' : 'credits'}`}
            </span>
          </button>

          {/* Compact Secondary Actions */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isWorking || !referenceImageUrl}
              onClick={() => void handleRunCompareDiagnosis()}
              className="h-9 rounded-xl border border-[var(--lc-studio-border)] bg-[var(--lc-studio-bg)] hover:bg-[var(--lc-studio-surface-2)] text-[11px] font-medium text-[var(--lc-studio-ink)] inline-flex items-center justify-center gap-1.5"
            >
              <ScanSearch className="w-3.5 h-3.5 text-[var(--lc-studio-muted)]" />
              <span>
                {locale === 'zh'
                  ? `对比 (${COMPARE_DIAGNOSE_CREDITS} 积分)`
                  : `Score (${COMPARE_DIAGNOSE_CREDITS} credits)`}
              </span>
            </button>
            {onBatchRemakeAll && (
              <button
                type="button"
                disabled={isWorking}
                onClick={() => void onBatchRemakeAll()}
                className="h-9 rounded-xl border border-[var(--lc-studio-border)] bg-[var(--lc-studio-bg)] hover:bg-[var(--lc-studio-surface-2)] text-[11px] font-medium text-[var(--lc-studio-ink)] inline-flex items-center justify-center gap-1.5"
              >
                <Layers className="w-3.5 h-3.5 text-[var(--lc-studio-muted)]" />
                <span>{locale === 'zh' ? '批量重绘' : 'Batch remake'}</span>
              </button>
            )}
          </div>

          {diagnosis && (
            <div className="rounded-xl border border-[var(--lc-studio-border)] bg-[var(--lc-studio-bg)] p-3 flex items-center justify-between">
              <span className="text-xs text-[var(--lc-studio-muted)]">
                {locale === 'zh' ? '对标评分' : 'Benchmark Score'}
              </span>
              <span className="text-sm font-mono font-bold text-[var(--lc-studio-ink)]">
                {diagnosis.score} / 100
              </span>
            </div>
          )}
        </div>
      )}

      {/* ADVANCED MODE: Restrained Monochrome Scanning Progress Indicator */}
      {workbenchMode === 'advanced' && isWorking && (
        <div className="px-3.5 pt-2.5">
          <div className="relative overflow-hidden rounded-xl border border-[var(--lc-light-border-strong)] bg-[var(--lc-light-surface-subtle)] px-3 py-2">
            <div className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-[var(--lc-accent)]/12 to-transparent animate-scan-sweep" />
            <div className="relative flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--lc-light-text)]">
              <span className="inline-flex items-center gap-1.5 truncate">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span className="truncate">{progressCaption}</span>
              </span>
              {batchProgress?.active && (
                <span className="tabular-nums font-semibold shrink-0">
                  {batchProgress.current}/{batchProgress.total}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Global Error / Status Strip */}
      {workbenchMode === 'advanced' && (panelError || panelStatus) && !isWorking && (
        <div className="px-3.5 pt-2.5">
          {panelError && (
            <div
              role="alert"
              className="p-2.5 rounded-xl bg-[var(--lc-light-surface-subtle)] border border-[var(--lc-light-border-strong)] text-[11px] text-[var(--lc-light-text)] leading-relaxed flex items-start gap-2"
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--lc-light-text)]" />
              <span>{panelError}</span>
            </div>
          )}
          {panelStatus && !panelError && (
            <div className="p-2.5 rounded-xl bg-[var(--lc-light-surface-subtle)] border border-[var(--lc-light-border)] text-[11px] text-[var(--lc-light-text)] leading-relaxed flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--lc-light-text-muted)]" />
              <span>{panelStatus}</span>
            </div>
          )}
        </div>
      )}

      {/* TAB 1: COMPARE & PROS/CONS DIAGNOSIS */}
      {workbenchMode === 'advanced' && activeTab === 'compare' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {/* Pinned Above-the-Fold Primary Action Row */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isWorking}
                onClick={() => void handleRunCompareDiagnosis()}
                className="h-9 px-2.5 rounded-xl border border-[var(--lc-light-border-strong)] bg-[var(--lc-light-surface)] hover:bg-[var(--lc-light-surface-subtle)] disabled:opacity-50 text-[var(--lc-light-text)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                {activeOperation === 'diagnose' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <ScanSearch className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate">
                  {locale === 'zh' ? '对比诊断' : 'Compare & Diagnose'}
                </span>
              </button>

              <button
                type="button"
                disabled={isWorking}
                onClick={() => void handleFullRemake()}
                className="h-9 px-2.5 rounded-xl bg-[var(--lc-accent)] hover:opacity-90 disabled:opacity-50 text-[var(--lc-accent-contrast)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-opacity"
              >
                {activeOperation === 'remake' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate">
                  {locale === 'zh' ? '重新生成图片' : 'Generate new version'}
                </span>
              </button>
            </div>

            {renderResolutionSelector()}

            {onBatchRemakeAll && (
              <button
                type="button"
                disabled={isWorking}
                onClick={onBatchRemakeAll}
                className="w-full h-8 px-3 rounded-xl border border-[var(--lc-light-border)] bg-[var(--lc-light-surface-subtle)] hover:border-[var(--lc-light-border-strong)] disabled:opacity-50 text-[var(--lc-light-text)] text-[11px] font-medium inline-flex items-center justify-between transition-colors"
              >
                <span className="inline-flex items-center gap-1.5">
                  {batchProgress?.active ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Wand2 className="w-3 h-3 text-[var(--lc-light-text-muted)]" />
                  )}
                  {batchProgress?.active
                    ? locale === 'zh'
                      ? `批量重绘中 (${batchProgress.current}/${batchProgress.total})`
                      : `Remaking (${batchProgress.current}/${batchProgress.total})`
                    : locale === 'zh'
                      ? '批量重绘截图'
                      : 'Batch remake screenshots'}
                </span>
                <span className="font-mono text-[10px] text-[var(--lc-light-text-muted)] tabular-nums">
                  {batchProgress?.active
                    ? `${batchProgress.current}/${batchProgress.total}`
                    : '5×'}
                </span>
              </button>
            )}
          </div>

          {/* Brand Ingredients Kit Tray (Compare Tab) */}
          {renderBrandIngredientsTray()}

          {/* Dynamic-Aspect Visual Comparison */}
          <div
            className={
              aspectMeta.layout === 'landscape'
                ? 'grid grid-cols-1 gap-2.5'
                : 'grid grid-cols-2 gap-2.5'
            }
          >
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-semibold text-[var(--lc-light-text-muted)] uppercase tracking-wide">
                <span>{locale === 'zh' ? '当前素材' : 'Current'}</span>
                <span className="font-mono tabular-nums">
                  {targetWidth && targetHeight ? `${targetWidth}×${targetHeight}` : aspectMeta.cssAspectRatio}
                </span>
              </div>
              <div
                style={{ aspectRatio: aspectMeta.cssAspectRatio }}
                className="relative w-full rounded-xl overflow-hidden border border-[var(--lc-light-border-strong)] bg-[var(--lc-dark-bg)]"
              >
                <SafeImage
                  src={currentImageUrl}
                  alt={targetLabel}
                  className="w-full h-full object-cover"
                />
                {isWorking && (
                  <div className="absolute inset-0 bg-[var(--lc-dark-bg)]/35 overflow-hidden">
                    <div className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-[var(--lc-accent-on-dark)]/30 to-transparent animate-scan-sweep" />
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1 text-[10px] font-semibold text-[var(--lc-light-text)] uppercase tracking-wide">
                <span className="truncate">
                  {activeTemplate?.realListing?.trackName || activeTemplate?.name || 'Reference'}
                </span>
                {activeTemplate?.realListing?.storeUrl && (
                  <a
                    href={activeTemplate.realListing.storeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)]"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <div
                style={{ aspectRatio: aspectMeta.cssAspectRatio }}
                className="w-full rounded-xl overflow-hidden border border-[var(--lc-light-border)] bg-[var(--lc-dark-bg)]"
              >
                <SafeImage
                  src={referenceImageUrl || activeTemplate?.previewUrl || ''}
                  alt="Benchmark reference"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* Compact Scannable Score Pills + Expandable Details Accordion */}
          {diagnosis ? (
            <div className="rounded-xl border border-[var(--lc-light-border)] bg-[var(--lc-light-bg)] overflow-hidden animate-fade-up">
              <div className="p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-2 py-0.5 rounded-md bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)] font-mono text-xs font-bold tabular-nums shrink-0">
                      {Math.round(diagnosis.score)}/100
                    </span>
                    <p className="text-[11px] text-[var(--lc-light-text)] font-medium truncate">
                      {diagnosis.summary}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onChangeTab('layers')}
                    className="text-[10px] font-semibold text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)] shrink-0"
                  >
                    {locale === 'zh' ? '分层 →' : 'Layers →'}
                  </button>
                </div>

                {/* Scannable Count Pills */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded-md bg-[var(--lc-light-surface)] border border-[var(--lc-light-border)] text-[10px] font-mono text-[var(--lc-light-text)] inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 text-[var(--lc-light-text-muted)]" />
                    +{diagnosis.strengths.length} {locale === 'zh' ? '优点' : 'Keep'}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-[var(--lc-light-surface)] border border-[var(--lc-light-border)] text-[10px] font-mono text-[var(--lc-light-text)] inline-flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3 text-[var(--lc-light-text-muted)]" />
                    −{diagnosis.weaknesses.length} {locale === 'zh' ? '短板' : 'Gaps'}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-[var(--lc-light-surface)] border border-[var(--lc-light-border)] text-[10px] font-mono text-[var(--lc-light-text)] inline-flex items-center gap-1">
                    <Wand2 className="w-3 h-3 text-[var(--lc-light-text-muted)]" />
                    {diagnosis.upgradePlan.length} {locale === 'zh' ? '步骤' : 'Steps'}
                  </span>
                </div>

                {diagnosis.recommendedHeadline && (
                  <div className="pt-2 border-t border-[var(--lc-light-border)] flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[var(--lc-light-text)] truncate">
                      {diagnosis.recommendedHeadline}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onApplyImageAndCopy(undefined, {
                          headline: diagnosis.recommendedHeadline,
                          subline: diagnosis.recommendedSubline,
                        })
                      }
                      className="px-2 py-0.5 rounded-md bg-[var(--lc-light-surface)] border border-[var(--lc-light-border-strong)] text-[10px] font-semibold text-[var(--lc-light-text)] hover:bg-[var(--lc-light-surface-subtle)] shrink-0"
                    >
                      {locale === 'zh' ? '套用大字' : 'Apply Copy'}
                    </button>
                  </div>
                )}
              </div>

              {/* Accordion Toggle */}
              <button
                type="button"
                onClick={() => setDetailsExpanded((v) => !v)}
                className="w-full px-3 py-2 border-t border-[var(--lc-light-border)] bg-[var(--lc-light-surface)] hover:bg-[var(--lc-light-surface-subtle)] text-[11px] font-medium text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)] flex items-center justify-between transition-colors"
              >
                <span>
                  {detailsExpanded
                    ? locale === 'zh'
                      ? '收起诊断详情'
                      : 'Hide diagnosis details'
                    : locale === 'zh'
                      ? '展开优缺点与改造清单'
                      : 'Expand pros, cons & plan'}
                </span>
                {detailsExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {detailsExpanded && (
                <div className="p-3 border-t border-[var(--lc-light-border)] bg-[var(--lc-light-surface)] space-y-3 text-[11px] leading-relaxed">
                  <div className="space-y-1">
                    <div className="font-semibold text-[var(--lc-light-text)] inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[var(--lc-light-text-muted)]" />
                      {locale === 'zh' ? '保留优点' : 'Strengths'}
                    </div>
                    <ul className="space-y-1 text-[var(--lc-light-text-muted)] list-disc pl-4">
                      {diagnosis.strengths.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-1">
                    <div className="font-semibold text-[var(--lc-light-text)] inline-flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-[var(--lc-light-text-muted)]" />
                      {locale === 'zh' ? '转化短板' : 'Weaknesses'}
                    </div>
                    <ul className="space-y-1 text-[var(--lc-light-text-muted)] list-disc pl-4">
                      {diagnosis.weaknesses.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-1">
                    <div className="font-semibold text-[var(--lc-light-text)] inline-flex items-center gap-1.5">
                      <Wand2 className="w-3.5 h-3.5 text-[var(--lc-light-text-muted)]" />
                      {locale === 'zh' ? '改造清单' : 'Upgrade Plan'}
                    </div>
                    <ol className="space-y-1 text-[var(--lc-light-text-muted)] list-decimal pl-4">
                      {diagnosis.upgradePlan.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ol>
                  </div>
                </div>
              )}
            </div>
          ) : (
            activeSlotBlueprint && (
              <div className="rounded-xl border border-[var(--lc-light-border)] bg-[var(--lc-light-bg)] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setBlueprintExpanded((v) => !v)}
                  className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--lc-light-surface-subtle)] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-[10px] font-mono uppercase text-[var(--lc-light-text-muted)]">
                      {locale === 'zh'
                        ? `第 ${activeSlotBlueprint.slot} 槽位构图基准`
                        : `Slot ${activeSlotBlueprint.slot} Blueprint`}
                    </div>
                    <div className="text-[11px] font-semibold text-[var(--lc-light-text)] truncate mt-0.5">
                      {activeSlotBlueprint.role[locale]}
                    </div>
                  </div>
                  {blueprintExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5 text-[var(--lc-light-text-muted)] shrink-0" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-[var(--lc-light-text-muted)] shrink-0" />
                  )}
                </button>
                {blueprintExpanded && (
                  <div className="px-3 pb-3 pt-2 border-t border-[var(--lc-light-border)] bg-[var(--lc-light-surface)] space-y-1.5 text-[11px] leading-relaxed text-[var(--lc-light-text-muted)]">
                    {activeSlotBlueprint.compositionGuide && (
                      <p>
                        <span className="font-semibold text-[var(--lc-light-text)]">
                          {locale === 'zh' ? '构图：' : 'Layout: '}
                        </span>
                        {activeSlotBlueprint.compositionGuide[locale]}
                      </p>
                    )}
                    {activeSlotBlueprint.whyThisWorks && (
                      <p>
                        <span className="font-semibold text-[var(--lc-light-text)]">
                          {locale === 'zh' ? '原理：' : 'Why: '}
                        </span>
                        {activeSlotBlueprint.whyThisWorks[locale]}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )
          )}
        </div>
      )}

      {/* TAB 2: LAYERED & LOCAL REGION PRECISION EDITING */}
      {workbenchMode === 'advanced' && activeTab === 'layers' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
          {/* Resolution + Brand Kit Controls */}
          <div className="space-y-2">
            {renderResolutionSelector()}
            {renderBrandIngredientsTray()}
          </div>

          {/* Interactive Local Region Mask & Element Detect Canvas */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-[var(--lc-light-text)] inline-flex items-center gap-1 min-w-0 truncate">
                <Crop className="w-3.5 h-3.5 text-[var(--lc-light-text-muted)] shrink-0" />
                <span className="truncate">
                  {moveMode
                    ? locale === 'zh'
                      ? '拖拽移动目标位置 (from → to)'
                      : 'Drag to position target (from → to)'
                    : locale === 'zh'
                      ? '点击识别元素或拖拽硬遮罩'
                      : 'Click element or drag hard mask'}
                </span>
              </span>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={isWorking}
                  onClick={() => void handleDetectElements()}
                  className="h-6 px-2 rounded-md border border-[var(--lc-light-border-strong)] bg-[var(--lc-light-surface)] hover:bg-[var(--lc-light-surface-subtle)] disabled:opacity-50 text-[10px] font-semibold text-[var(--lc-light-text)] inline-flex items-center gap-1 transition-colors"
                >
                  {activeOperation === 'detect' ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <ScanSearch className="w-3 h-3" />
                  )}
                  <span>
                    {locale === 'zh' ? '识别元素' : 'Auto-Detect'}
                  </span>
                </button>

                {regionBox && (
                  <button
                    type="button"
                    onClick={clearSelectionAndMove}
                    className="h-6 px-1.5 rounded-md text-[10px] text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)] inline-flex items-center gap-0.5"
                  >
                    <X className="w-3 h-3" />
                    {locale === 'zh' ? '清除' : 'Clear'}
                  </button>
                )}
              </div>
            </div>

            <div
              ref={canvasBoxRef}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              style={{ aspectRatio: aspectMeta.cssAspectRatio }}
              className={`relative mx-auto ${regionCanvasWidthClass} rounded-xl overflow-hidden border border-[var(--lc-light-border-strong)] bg-[var(--lc-dark-bg)] select-none ${
                moveMode ? 'cursor-move' : 'cursor-crosshair'
              } touch-none`}
            >
              <SafeImage
                src={currentImageUrl}
                alt="Region mask target"
                className="w-full h-full object-cover pointer-events-none"
              />
              {isWorking && (
                <div className="absolute inset-0 bg-[var(--lc-dark-bg)]/40 overflow-hidden pointer-events-none">
                  <div className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-[var(--lc-accent-on-dark)]/30 to-transparent animate-scan-sweep" />
                </div>
              )}

              {/* Clickable Auto-Detected Bounding Boxes (skip full-canvas background boxes; disable pointer capture during Move Mode) */}
              {detectedElements
                .filter(
                  (el) =>
                    el.layerKind !== 'background' &&
                    !(el.box.w >= 95 && el.box.h >= 95)
                )
                .map((el) => {
                  const isSelected = selectedElementId === el.id;
                  return (
                    <button
                      key={el.id}
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectDetectedElement(el);
                      }}
                      style={{
                        left: `${el.box.x}%`,
                        top: `${el.box.y}%`,
                        width: `${el.box.w}%`,
                        height: `${el.box.h}%`,
                      }}
                      className={`absolute border border-dashed border-[var(--lc-accent-on-dark)] rounded-sm transition-colors text-left ${
                        moveMode ? 'pointer-events-none ' : ''
                      }${
                        isSelected
                          ? 'bg-[var(--lc-dark-bg)]/20 ring-1 ring-[var(--lc-accent-on-dark)]'
                          : 'bg-transparent hover:bg-[var(--lc-dark-bg)]/25'
                      }`}
                    >
                      <span className="absolute -top-4 left-0 px-1 py-0.5 rounded bg-[var(--lc-dark-bg)]/90 border border-[var(--lc-dark-border-strong)] text-[var(--lc-dark-text)] text-[8px] font-mono leading-none whitespace-nowrap">
                        {el.label}
                      </span>
                    </button>
                  );
                })}

              {/* Selected Region / fromBox */}
              {regionBox && (
                <div
                  style={{
                    left: `${regionBox.x}%`,
                    top: `${regionBox.y}%`,
                    width: `${regionBox.w}%`,
                    height: `${regionBox.h}%`,
                  }}
                  className="absolute border-2 border-dashed border-[var(--lc-accent-on-dark)] bg-[var(--lc-dark-bg)]/30 rounded-sm pointer-events-none"
                >
                  <span className="absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-[var(--lc-dark-bg)] border border-[var(--lc-dark-border-strong)] text-[var(--lc-dark-text)] text-[9px] font-mono tabular-nums whitespace-nowrap">
                    {moveMode ? 'FROM ' : ''}
                    {Math.round(regionBox.w)}%×{Math.round(regionBox.h)}%
                  </span>
                </div>
              )}

              {/* Move Mode Target Box (toBox) + Architectural SVG Vector Arrow */}
              {moveMode && regionBox && toBox && (
                <>
                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="absolute inset-0 w-full h-full pointer-events-none"
                  >
                    <defs>
                      <marker
                        id={arrowMarkerId}
                        markerWidth="6"
                        markerHeight="6"
                        refX="5"
                        refY="3"
                        orient="auto"
                      >
                        <path
                          d="M0,0 L6,3 L0,6 Z"
                          fill="var(--lc-accent-on-dark)"
                        />
                      </marker>
                    </defs>
                    <circle
                      cx={regionBox.x + regionBox.w / 2}
                      cy={regionBox.y + regionBox.h / 2}
                      r="1.6"
                      fill="var(--lc-accent-on-dark)"
                    />
                    <line
                      x1={regionBox.x + regionBox.w / 2}
                      y1={regionBox.y + regionBox.h / 2}
                      x2={toBox.x + toBox.w / 2}
                      y2={toBox.y + toBox.h / 2}
                      stroke="var(--lc-accent-on-dark)"
                      strokeWidth="1.2"
                      strokeDasharray="2 1.5"
                      markerEnd={`url(#${arrowMarkerId})`}
                    />
                  </svg>

                  <div
                    style={{
                      left: `${toBox.x}%`,
                      top: `${toBox.y}%`,
                      width: `${toBox.w}%`,
                      height: `${toBox.h}%`,
                    }}
                    className="absolute border-2 border-[var(--lc-accent-on-dark)] bg-[var(--lc-dark-surface)]/25 rounded-sm pointer-events-none"
                  >
                    <span className="absolute -bottom-5 right-0 px-1.5 py-0.5 rounded bg-[var(--lc-dark-bg)] border border-[var(--lc-dark-border-strong)] text-[var(--lc-dark-text)] text-[9px] font-mono tabular-nums whitespace-nowrap">
                      TO {Math.round(toBox.x)}%,{Math.round(toBox.y)}%
                    </span>
                  </div>
                </>
              )}
            </div>

            {/* Detected Elements Quick-Select Pills */}
            {detectedElements.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                {detectedElements.map((el) => {
                  const active = selectedElementId === el.id;
                  return (
                    <button
                      key={el.id}
                      type="button"
                      onClick={() => handleSelectDetectedElement(el)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-mono border transition-colors ${
                        active
                          ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)] border-[var(--lc-accent)]'
                          : 'bg-[var(--lc-light-bg)] text-[var(--lc-light-text)] border-[var(--lc-light-border)] hover:border-[var(--lc-light-border-strong)]'
                      }`}
                    >
                      {el.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Move Mode Toggle + Coordinate Fine-Tuner */}
            {regionBox && (
              <div className="rounded-xl border border-[var(--lc-light-border)] bg-[var(--lc-light-bg)] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Move className="w-3.5 h-3.5 text-[var(--lc-light-text)] shrink-0" />
                    <span className="text-[11px] font-semibold text-[var(--lc-light-text)] truncate">
                      {selectedElementLabel
                        ? selectedElementLabel
                        : locale === 'zh'
                          ? '已选硬遮罩区'
                          : 'Selected Mask Region'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={toggleMoveMode}
                    className={`h-6 px-2 rounded-md text-[10px] font-semibold inline-flex items-center gap-1 border transition-colors shrink-0 ${
                      moveMode
                        ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)] border-[var(--lc-accent)]'
                        : 'bg-[var(--lc-light-surface)] text-[var(--lc-light-text)] border-[var(--lc-light-border-strong)] hover:bg-[var(--lc-light-surface-subtle)]'
                    }`}
                  >
                    <ArrowRight className="w-3 h-3" />
                    <span>
                      {moveMode
                        ? locale === 'zh'
                          ? '移动模式已开 (from → to)'
                          : 'Move Mode ON'
                        : locale === 'zh'
                          ? '移动位置 (from → to)'
                          : 'Move Mode (from → to)'}
                    </span>
                  </button>
                </div>

                {moveMode && toBox && (
                  <div className="grid grid-cols-4 gap-1.5 pt-1">
                    {(
                      [
                        { key: 'x', label: 'To X%' },
                        { key: 'y', label: 'To Y%' },
                        { key: 'w', label: 'To W%' },
                        { key: 'h', label: 'To H%' },
                      ] as const
                    ).map((field) => (
                      <label key={field.key} className="space-y-0.5">
                        <span className="block text-[9px] font-mono text-[var(--lc-light-text-muted)]">
                          {field.label}
                        </span>
                        <input
                          type="number"
                          min={field.key === 'w' || field.key === 'h' ? 2 : 0}
                          max={100}
                          step={1}
                          value={Math.round(toBox[field.key])}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setToBox((prev) => {
                              if (!prev) return prev;
                              if (field.key === 'w') {
                                const w = clampPercent(val, 2, 100 - prev.x);
                                return { ...prev, w };
                              }
                              if (field.key === 'h') {
                                const h = clampPercent(val, 2, 100 - prev.y);
                                return { ...prev, h };
                              }
                              if (field.key === 'x') {
                                return { ...prev, x: clampPercent(val, 0, 100 - prev.w) };
                              }
                              return { ...prev, y: clampPercent(val, 0, 100 - prev.h) };
                            });
                          }}
                          className="w-full h-6 px-1.5 text-[10px] font-mono tabular-nums bg-[var(--lc-light-surface)] border border-[var(--lc-light-border)] rounded text-[var(--lc-light-text)] focus:outline-none focus:border-[var(--lc-accent)]"
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 4 Visual Layers Stack */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-[var(--lc-light-text)]">
              {locale === 'zh' ? '选择视觉图层' : 'Select Visual Layer'}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {layers.map((layer) => {
                const active = selectedLayerKind === layer.kind;
                return (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => {
                      setSelectedLayerKind(layer.kind);
                      setLayerInstruction(layer.description);
                    }}
                    className={`p-2 rounded-xl border text-left transition-all ${
                      active
                        ? 'border-[var(--lc-accent)] bg-[var(--lc-light-surface-subtle)]'
                        : 'border-[var(--lc-light-border)] bg-[var(--lc-light-surface)] hover:border-[var(--lc-light-border-strong)]'
                    }`}
                  >
                    <div className="text-[11px] font-semibold text-[var(--lc-light-text)] truncate">
                      {layer.name}
                    </div>
                    <div className="text-[10px] text-[var(--lc-light-text-muted)] line-clamp-2 mt-0.5 leading-snug">
                      {layer.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* In-Place Text Edit for Headline / Banner + Custom Local Edit Prompt */}
          <div className="space-y-1.5">
            {(selectedLayerKind === 'headline' || selectedLayerKind === 'banner') && (
              <div className="space-y-1">
                <label className="text-[10px] font-semibold text-[var(--lc-light-text)] inline-flex items-center gap-1">
                  <Type className="w-3 h-3 text-[var(--lc-light-text-muted)]" />
                  <span>
                    {locale === 'zh'
                      ? '原位替换标题/横幅文案'
                      : 'In-Place Headline / Banner Copy'}
                  </span>
                </label>
                <input
                  type="text"
                  value={inPlaceText}
                  onChange={(e) => setInPlaceText(e.target.value)}
                  placeholder={
                    locale === 'zh'
                      ? '输入要替换的新标题文案...'
                      : 'Enter replacement headline / banner text...'
                  }
                  className="w-full h-8 px-2.5 text-xs bg-[var(--lc-light-bg)] border border-[var(--lc-light-border)] rounded-xl text-[var(--lc-light-text)] placeholder:text-[var(--lc-light-text-muted)] focus:bg-[var(--lc-light-surface)] focus:outline-none focus:border-[var(--lc-accent)]"
                />
              </div>
            )}

            <textarea
              rows={2}
              value={layerInstruction}
              onChange={(e) => setLayerInstruction(e.target.value)}
              placeholder={
                locale === 'zh'
                  ? `描述对「${activeLayer?.name}」${regionBox ? '硬遮罩区域' : ''}的局部修改...`
                  : `Describe your edit for "${activeLayer?.name}"...`
              }
              className="w-full p-2.5 text-xs bg-[var(--lc-light-bg)] border border-[var(--lc-light-border)] rounded-xl text-[var(--lc-light-text)] placeholder:text-[var(--lc-light-text-muted)] focus:bg-[var(--lc-light-surface)] focus:outline-none focus:border-[var(--lc-accent)] resize-none"
            />

            <button
              type="button"
              disabled={isWorking}
              onClick={() => void handleLayerLocalEdit()}
              className="w-full h-10 rounded-xl bg-[var(--lc-accent)] hover:opacity-90 disabled:opacity-50 text-[var(--lc-accent-contrast)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-opacity"
            >
              {activeOperation === 'layer' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Wand2 className="w-3.5 h-3.5" />
              )}
              {activeOperation === 'layer'
                ? locale === 'zh'
                  ? 'Nano Banana 3 正在局部重绘...'
                  : 'Editing masked layer...'
                : activeMoveInstruction
                  ? locale === 'zh'
                    ? `执行空间移动 (${effectiveImageSize})`
                    : `Apply Move (${effectiveImageSize})`
                  : locale === 'zh'
                    ? `Banana 3 精修「${activeLayer?.name}」${regionBox ? '（硬遮罩）' : ''}`
                    : `Edit "${activeLayer?.name}" (${effectiveImageSize})`}
            </button>
          </div>

          {/* RGBA Layer Decomposition Section (Dynamic by mode & resolution) */}
          <div className="pt-2.5 border-t border-[var(--lc-light-border)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[var(--lc-light-text)]">
                  {locale === 'zh' ? 'RGBA 透明图层拆解' : 'RGBA Layer Decomposition'}
                </div>
                <div className="text-[10px] font-mono text-[var(--lc-light-text-muted)]">
                  {formatCredits(
                    getLayerDecomposeCostCredits(
                      decomposeMode,
                      effectiveImageSize === '8K' ? '4K' : effectiveImageSize
                    ),
                    locale === 'zh'
                  )}{' '}
                  · Gemini Nano Banana 3
                </div>
              </div>
              <div className="inline-flex items-center gap-1 rounded-lg bg-[var(--lc-light-bg)] p-0.5 border border-[var(--lc-light-border)] shrink-0">
                {(
                  [
                    { id: 'layers', label: locale === 'zh' ? '全分层' : 'Layers' },
                    { id: 'cutout', label: locale === 'zh' ? '抠主体' : 'Cutout' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setDecomposeMode(m.id)}
                    className={`h-6 px-2 rounded text-[10px] font-semibold transition-colors ${
                      decomposeMode === m.id
                        ? 'bg-[var(--lc-light-surface)] text-[var(--lc-light-text)] border border-[var(--lc-light-border)]'
                        : 'text-[var(--lc-light-text-muted)]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={isWorking}
              onClick={() => void handleDecomposeLayers()}
              className="w-full h-9 px-3 rounded-xl border border-[var(--lc-light-border-strong)] bg-[var(--lc-light-surface)] hover:bg-[var(--lc-light-surface-subtle)] disabled:opacity-50 text-[var(--lc-light-text)] text-xs font-semibold inline-flex items-center justify-between transition-colors"
            >
              <span className="inline-flex items-center gap-1.5">
                {activeOperation === 'decompose' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Layers className="w-3.5 h-3.5" />
                )}
                <span>
                  {locale === 'zh' ? '拆解 RGBA 透明图层' : 'Decompose RGBA Layers'}
                </span>
              </span>
              <span className="font-mono text-[10px] text-[var(--lc-light-text-muted)] tabular-nums">
                {formatCredits(
                  getLayerDecomposeCostCredits(
                    decomposeMode,
                    effectiveImageSize === '8K' ? '4K' : effectiveImageSize
                  ),
                  locale === 'zh'
                )}
              </span>
            </button>

            {effectiveDecomposedLayers.length > 0 && (
              <div className="space-y-1.5">
                {effectiveDecomposedLayers.map((layer) => (
                  <div
                    key={layer.id}
                    className={`flex items-center gap-2 p-2 rounded-xl border transition-opacity ${
                      layer.visible
                        ? 'border-[var(--lc-light-border)] bg-[var(--lc-light-bg)]'
                        : 'border-[var(--lc-light-border)] bg-[var(--lc-light-surface-subtle)] opacity-60'
                    }`}
                  >
                    <div
                      style={{ aspectRatio: aspectMeta.cssAspectRatio }}
                      className="w-8 rounded-md overflow-hidden border border-[var(--lc-light-border-strong)] bg-[var(--lc-dark-bg)] shrink-0"
                    >
                      <SafeImage
                        src={layer.imageUrl}
                        alt={layer.label}
                        className="w-full h-full object-contain"
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-[var(--lc-light-text)] truncate">
                          {layer.label}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[var(--lc-light-surface)] border border-[var(--lc-light-border)] text-[9px] font-mono uppercase text-[var(--lc-light-text-muted)] shrink-0">
                          {layer.role}
                        </span>
                      </div>
                      <div className="text-[9px] font-mono text-[var(--lc-light-text-muted)]">
                        #{layer.index} · {layer.hasAlpha ? 'RGBA' : 'RGB'}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleLayerVisibility(layer.id)}
                        className="w-7 h-7 rounded-lg border border-[var(--lc-light-border)] bg-[var(--lc-light-surface)] hover:bg-[var(--lc-light-surface-subtle)] text-[var(--lc-light-text)] inline-flex items-center justify-center"
                        title={layer.visible ? 'Hide layer' : 'Show layer'}
                      >
                        {layer.visible ? (
                          <Eye className="w-3.5 h-3.5" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5 text-[var(--lc-light-text-muted)]" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePromoteLayerPlate(layer)}
                        className="h-7 px-2 rounded-lg border border-[var(--lc-light-border-strong)] bg-[var(--lc-light-surface)] hover:bg-[var(--lc-light-surface-subtle)] text-[10px] font-semibold text-[var(--lc-light-text)]"
                      >
                        {locale === 'zh' ? '应用' : 'Use Plate'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* AI Reframe Selector (9:16 | 3:4 | 16:9 | 1:1) */}
          <div className="pt-2.5 border-t border-[var(--lc-light-border)] space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-[var(--lc-light-text)]">
                {locale === 'zh' ? 'AI 智能扩画重构比例' : 'AI Reframe Aspect Ratio'}
              </span>
              <span className="text-[10px] font-mono text-[var(--lc-light-text-muted)]">
                {effectiveImageSize}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {REFRAME_RATIOS.map((item) => (
                <button
                  key={item.ratio}
                  type="button"
                  disabled={isWorking}
                  onClick={() => void handleReframe(item.ratio)}
                  className="h-8 rounded-lg border border-[var(--lc-light-border-strong)] bg-[var(--lc-light-surface)] hover:bg-[var(--lc-light-surface-subtle)] disabled:opacity-50 text-[11px] font-mono font-semibold text-[var(--lc-light-text)] inline-flex items-center justify-center transition-colors"
                >
                  {activeOperation === 'reframe' ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    item.label
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Version History / Revert Strip */}
          {slotHistory.length > 0 && (
            <div className="pt-2 border-t border-[var(--lc-light-border)] space-y-1.5">
              <div className="text-[11px] font-semibold text-[var(--lc-light-text-muted)]">
                {locale === 'zh' ? '历史版本（点击回退）' : 'Version History (Click to Revert)'}
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {slotHistory.map((item, idx) => (
                  <button
                    key={`${item.imageUrl}_${idx}`}
                    type="button"
                    onClick={() => onApplyImageAndCopy(item.imageUrl)}
                    className={`group shrink-0 space-y-1 text-center ${
                      aspectMeta.layout === 'landscape' ? 'w-20' : 'w-12'
                    }`}
                  >
                    <div
                      style={{ aspectRatio: aspectMeta.cssAspectRatio }}
                      className="relative rounded-lg overflow-hidden border border-[var(--lc-light-border)] group-hover:border-[var(--lc-accent)] bg-[var(--lc-dark-bg)]"
                    >
                      <SafeImage
                        src={item.imageUrl}
                        alt={item.label}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute inset-0 bg-[var(--lc-dark-bg)]/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-[var(--lc-dark-text)]">
                        <RotateCcw className="w-3.5 h-3.5" />
                      </span>
                    </div>
                    <div className="text-[9px] text-[var(--lc-light-text-muted)] truncate">
                      {item.label}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: FREE CONVERSATIONAL GEMINI COPILOT */}

    </aside>
  );
};
