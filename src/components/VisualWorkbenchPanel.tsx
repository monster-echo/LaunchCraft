import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crop,
  ExternalLink,
  Layers,
  Loader2,
  MessageSquare,
  RotateCcw,
  ScanSearch,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import type {
  CompareDiagnosisResult,
  NormalizedRegionBox,
  PlatformId,
  StoreTemplate,
  TemplateSlotSpec,
  VisualLayerKind,
  VisualLayerSpec,
} from '../types/storeListing';
import type { Locale } from '../i18n/dictionary';
import type { EditableAssetTarget, StudioCopyPatch } from '../utils/studioHelpers';
import { SafeImage } from './SafeImage';

export interface BatchRemakeProgress {
  active: boolean;
  current: number;
  total: number;
  slotIndex?: number;
}

export interface WorkbenchTabProps {
  activeTab: 'compare' | 'layers' | 'chat';
  onChangeTab: (tab: 'compare' | 'layers' | 'chat') => void;
  locale: Locale;
  platform: PlatformId;
  appName: string;
  target: EditableAssetTarget;
  targetLabel: string;
  targetWidth?: number;
  targetHeight?: number;
  currentImageUrl: string;
  activeTemplate?: StoreTemplate;
  activeSlotBlueprint?: TemplateSlotSpec;
  referenceImageUrl: string;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onApplyImageAndCopy: (newImageUrl?: string, copyPatch?: StudioCopyPatch) => void;
  batchProgress?: BatchRemakeProgress;
  onBatchRemakeAll?: () => void;
  chatContent: React.ReactNode;
}

interface AssetAspectMeta {
  cssAspectRatio: string;
  ratio: number;
  layout: 'portrait' | 'square' | 'landscape';
}

function getAssetAspectMeta(
  target: EditableAssetTarget,
  targetWidth?: number,
  targetHeight?: number
): AssetAspectMeta {
  if (target.kind === 'icon') {
    return { cssAspectRatio: '1 / 1', ratio: 1, layout: 'square' };
  }
  if (target.kind === 'feature_graphic') {
    return {
      cssAspectRatio: '1024 / 500',
      ratio: 1024 / 500,
      layout: 'landscape',
    };
  }
  if (target.kind === 'header') {
    return { cssAspectRatio: '16 / 9', ratio: 16 / 9, layout: 'landscape' };
  }
  const w = targetWidth && targetWidth > 0 ? targetWidth : 9;
  const h = targetHeight && targetHeight > 0 ? targetHeight : 16;
  const ratio = w / h;
  const layout: AssetAspectMeta['layout'] =
    ratio > 1.15 ? 'landscape' : ratio >= 0.85 ? 'square' : 'portrait';
  return {
    cssAspectRatio: `${w} / ${h}`,
    ratio,
    layout,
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
  currentImageUrl,
  activeTemplate,
  activeSlotBlueprint,
  referenceImageUrl,
  busy,
  onBusyChange,
  onApplyImageAndCopy,
  batchProgress,
  onBatchRemakeAll,
  chatContent,
}) => {
  const slotKey = `${platform}_${target.kind}_${target.kind === 'screenshot' ? target.slotIndex : 0}`;
  const [diagnosesBySlot, setDiagnosesBySlot] = useState<
    Record<string, CompareDiagnosisResult>
  >({});
  const [historyBySlot, setHistoryBySlot] = useState<
    Record<string, { label: string; imageUrl: string }[]>
  >({});

  const [selectedLayerKind, setSelectedLayerKind] = useState<VisualLayerKind>('gameplay');
  const [layerInstruction, setLayerInstruction] = useState('');
  const [regionBox, setRegionBox] = useState<NormalizedRegionBox | null>(null);
  const [draggingStart, setDraggingStart] = useState<{ x: number; y: number } | null>(null);
  const [panelError, setPanelError] = useState('');
  const [panelStatus, setPanelStatus] = useState('');
  const [activeOperation, setActiveOperation] = useState<
    null | 'diagnose' | 'remake' | 'layer'
  >(null);
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [blueprintExpanded, setBlueprintExpanded] = useState(false);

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

  useEffect(() => {
    setPanelError('');
    setPanelStatus('');
    setRegionBox(null);
    setDetailsExpanded(false);
    setBlueprintExpanded(false);
  }, [slotKey]);

  const pushHistory = (label: string, prevUrl: string) => {
    if (!prevUrl) return;
    setHistoryBySlot((prev) => ({
      ...prev,
      [slotKey]: [{ label, imageUrl: prevUrl }, ...(prev[slotKey] || [])].slice(0, 8),
    }));
  };

  const handleRunCompareDiagnosis = async () => {
    if (busy) return;
    setPanelError('');
    setPanelStatus('');
    setActiveOperation('diagnose');
    onBusyChange(true);
    try {
      const resp = await fetch('/api/ai/compare-diagnose', {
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
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Diagnosis failed');
      }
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

      const resp = await fetch('/api/ai/remake-visual', {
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
          remakePrompt: promptToUse,
          headline:
            diagnosis?.recommendedHeadline ||
            activeSlotBlueprint?.headlineFormula[locale] ||
            '',
          locale,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Remake failed');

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
          ? 'Nano Banana 3 已生成新版海报，可进入分层精修或撤回。'
          : 'Nano Banana 3 generated the upgraded poster.'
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
      const instruction = layerInstruction.trim() || activeLayer?.editPrompt || '';
      const resp = await fetch('/api/ai/remake-visual', {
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
          locale,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Layer edit failed');

      pushHistory(
        `${activeLayer?.name || selectedLayerKind}${regionBox ? ' (局部)' : ''}`,
        prevUrl
      );
      onApplyImageAndCopy(data.imageUrl);
      setLayerInstruction('');
      setPanelStatus(
        locale === 'zh'
          ? `已完成「${activeLayer?.name}」${regionBox ? '局部框选' : ''}精修。`
          : `Updated "${activeLayer?.name}" layer.`
      );
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Layer edit failed');
    } finally {
      setActiveOperation(null);
      onBusyChange(false);
    }
  };

  // Interactive pointer drag for local region mask box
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
    setDraggingStart(pt);
    setRegionBox({ x: pt.x, y: pt.y, w: 0, h: 0 });
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingStart) return;
    const pt = getRelativePercent(e);
    setRegionBox({
      x: Math.min(draggingStart.x, pt.x),
      y: Math.min(draggingStart.y, pt.y),
      w: Math.abs(pt.x - draggingStart.x),
      h: Math.abs(pt.y - draggingStart.y),
    });
  };

  const onPointerUp = () => {
    setDraggingStart(null);
    setRegionBox((prev) => (prev && prev.w >= 4 && prev.h >= 4 ? prev : null));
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
      : activeOperation === 'layer'
        ? locale === 'zh'
          ? 'Nano Banana 3 局部图层重绘中...'
          : 'Banana 3 refining layer...'
        : locale === 'zh'
          ? 'Nano Banana 3 商业海报渲染中...'
          : 'Banana 3 rendering poster...';

  const regionCanvasWidthClass =
    aspectMeta.layout === 'landscape'
      ? 'w-full'
      : aspectMeta.layout === 'square'
        ? 'w-[216px]'
        : 'w-[190px]';

  return (
    <aside className="w-full lg:w-[410px] xl:w-[440px] shrink-0 bg-[var(--lc-light-surface)] border-t lg:border-t-0 lg:border-l border-[var(--lc-light-border)] flex flex-col lg:h-[calc(100vh-56px)] lg:sticky lg:top-14">
      {/* Top 3-Step Workflow Switcher: 对比诊断 | 分层精修 | 自由对话 */}
      <div className="p-3.5 border-b border-[var(--lc-light-border)] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Sparkles className="w-4 h-4 text-[var(--lc-light-text)] shrink-0" />
            <span className="text-xs font-bold text-[var(--lc-light-text)] truncate">
              {targetLabel}
            </span>
          </div>
          <span className="text-[10px] font-mono text-[var(--lc-light-text-muted)] shrink-0">
            Gemini + Banana 3
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--lc-light-surface-subtle)] p-1 border border-[var(--lc-light-border)]">
          {(
            [
              {
                id: 'compare',
                icon: ScanSearch,
                label: locale === 'zh' ? '① 对比诊断' : '1. Compare',
              },
              {
                id: 'layers',
                icon: Layers,
                label: locale === 'zh' ? '② 分层精修' : '2. Layers',
              },
              {
                id: 'chat',
                icon: MessageSquare,
                label: locale === 'zh' ? '③ 自由对话' : '3. Chat',
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeTab(tab.id)}
                className={`h-8 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-all ${
                  activeTab === tab.id
                    ? 'bg-[var(--lc-light-surface)] text-[var(--lc-light-text)] border border-[var(--lc-light-border)]'
                    : 'text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Restrained Monochrome Scanning Progress Indicator */}
      {isWorking && activeTab !== 'chat' && (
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
      {(panelError || panelStatus) && activeTab !== 'chat' && !isWorking && (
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
      {activeTab === 'compare' && (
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
                  {locale === 'zh' ? 'Banana 3 重做' : 'Remake Banana 3'}
                </span>
              </button>
            </div>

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
                      ? `批量重做全部 5 张中 (${batchProgress.current}/${batchProgress.total})`
                      : `Batch Remaking All 5 (${batchProgress.current}/${batchProgress.total})`
                    : locale === 'zh'
                      ? '批量一键重做全部 5 张截图'
                      : 'Batch Remake All 5 Slots'}
                </span>
                <span className="font-mono text-[10px] text-[var(--lc-light-text-muted)] tabular-nums">
                  {batchProgress?.active
                    ? `${batchProgress.current}/${batchProgress.total}`
                    : '5×'}
                </span>
              </button>
            )}
          </div>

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
                  {activeTemplate?.realListing?.trackName || activeTemplate?.name || 'Benchmark'}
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
      {activeTab === 'layers' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
          {/* Interactive Local Region Mask Canvas with Dynamic Aspect Ratio */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-[var(--lc-light-text)] inline-flex items-center gap-1">
                <Crop className="w-3.5 h-3.5 text-[var(--lc-light-text-muted)]" />
                {locale === 'zh'
                  ? '拖拽框选局部区域（不框选则改整层）'
                  : 'Drag to mask local region (optional)'}
              </span>
              {regionBox && (
                <button
                  type="button"
                  onClick={() => setRegionBox(null)}
                  className="text-[10px] text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)] inline-flex items-center gap-0.5"
                >
                  <X className="w-3 h-3" />
                  {locale === 'zh' ? '清除' : 'Clear'}
                </button>
              )}
            </div>

            <div
              ref={canvasBoxRef}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              style={{ aspectRatio: aspectMeta.cssAspectRatio }}
              className={`relative mx-auto ${regionCanvasWidthClass} rounded-xl overflow-hidden border border-[var(--lc-light-border-strong)] bg-[var(--lc-dark-bg)] select-none cursor-crosshair touch-none`}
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
              {regionBox && (
                <div
                  style={{
                    left: `${regionBox.x}%`,
                    top: `${regionBox.y}%`,
                    width: `${regionBox.w}%`,
                    height: `${regionBox.h}%`,
                  }}
                  className="absolute border-2 border-dashed border-[var(--lc-accent-on-dark)] bg-[var(--lc-dark-bg)]/35 rounded-sm pointer-events-none"
                >
                  <span className="absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-[var(--lc-dark-bg)] border border-[var(--lc-dark-border-strong)] text-[var(--lc-dark-text)] text-[9px] font-mono tabular-nums whitespace-nowrap">
                    {Math.round(regionBox.w)}%×{Math.round(regionBox.h)}%
                  </span>
                </div>
              )}
            </div>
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

          {/* Custom Local Edit Prompt */}
          <div className="space-y-1.5">
            <textarea
              rows={2}
              value={layerInstruction}
              onChange={(e) => setLayerInstruction(e.target.value)}
              placeholder={
                locale === 'zh'
                  ? `描述对「${activeLayer?.name}」${regionBox ? '框选区域' : ''}的局部修改...`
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
                  : 'Editing layer...'
                : locale === 'zh'
                  ? `Banana 3 精修「${activeLayer?.name}」${regionBox ? '（框选区）' : ''}`
                  : `Edit "${activeLayer?.name}" Layer`}
            </button>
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
      {activeTab === 'chat' && (
        <div className="flex-1 flex flex-col min-h-0">{chatContent}</div>
      )}
    </aside>
  );
};
