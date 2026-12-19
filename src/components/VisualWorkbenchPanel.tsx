import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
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

export interface WorkbenchTabProps {
  activeTab: 'compare' | 'layers' | 'chat';
  onChangeTab: (tab: 'compare' | 'layers' | 'chat') => void;
  locale: Locale;
  platform: PlatformId;
  appName: string;
  target: EditableAssetTarget;
  targetLabel: string;
  currentImageUrl: string;
  activeTemplate?: StoreTemplate;
  activeSlotBlueprint?: TemplateSlotSpec;
  referenceImageUrl: string;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onApplyImageAndCopy: (newImageUrl?: string, copyPatch?: StudioCopyPatch) => void;
  chatContent: React.ReactNode;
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
  currentImageUrl,
  activeTemplate,
  activeSlotBlueprint,
  referenceImageUrl,
  busy,
  onBusyChange,
  onApplyImageAndCopy,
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

  const canvasBoxRef = useRef<HTMLDivElement | null>(null);

  const diagnosis = diagnosesBySlot[slotKey];
  const slotHistory = historyBySlot[slotKey] || [];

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

  // Sync default instruction when switching layers
  useEffect(() => {
    setPanelError('');
    setPanelStatus('');
    setRegionBox(null);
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
          ? 'Gemini 已完成竞品对比诊断与分层拆解，可直接一键重做或进入分层精修。'
          : 'Gemini finished benchmark comparison & layer breakdown.'
      );
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Diagnosis failed');
    } finally {
      onBusyChange(false);
    }
  };

  const handleFullRemake = async () => {
    if (busy) return;
    setPanelError('');
    setPanelStatus('');
    const prevUrl = currentImageUrl;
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
          headline: diagnosis?.recommendedHeadline || activeSlotBlueprint?.headlineFormula[locale] || '',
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
          ? 'Nano Banana 3 已生成新版商业宣传图！可切到「分层精修」做局部微调，或一键撤回。'
          : 'Nano Banana 3 generated the upgraded poster! Fine-tune in Layers or revert anytime.'
      );
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Remake failed');
    } finally {
      onBusyChange(false);
    }
  };

  const handleLayerLocalEdit = async () => {
    if (busy) return;
    setPanelError('');
    setPanelStatus('');
    const prevUrl = currentImageUrl;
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
          ? `已完成「${activeLayer?.name}」${regionBox ? '局部框选' : ''}精修，可继续叠加其他图层或一键撤回。`
          : `Updated "${activeLayer?.name}" layer.`
      );
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Layer edit failed');
    } finally {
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

  return (
    <aside className="w-full lg:w-[410px] xl:w-[440px] shrink-0 bg-white border-t lg:border-t-0 lg:border-l border-slate-200 flex flex-col lg:h-[calc(100vh-56px)] lg:sticky lg:top-14">
      {/* Top 3-Step Workflow Switcher: 对比诊断 | 分层精修 | 自由对话 */}
      <div className="p-3.5 border-b border-slate-100 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Sparkles className="w-4 h-4 text-[#2563EB] shrink-0" />
            <span className="text-xs font-bold text-[#0B0F19] truncate">
              {targetLabel}
            </span>
          </div>
          <span className="text-[10px] font-mono text-slate-400 shrink-0">
            Gemini + Banana 3
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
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
                    ? 'bg-white text-[#0B0F19] shadow-xs'
                    : 'text-slate-600 hover:text-[#0B0F19]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Global Error / Status Strip */}
      {(panelError || panelStatus) && activeTab !== 'chat' && (
        <div className="px-3.5 pt-2.5">
          {panelError && (
            <div
              role="alert"
              className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-[11px] text-red-700 leading-relaxed"
            >
              {panelError}
            </div>
          )}
          {panelStatus && !panelError && (
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800 leading-relaxed">
              {panelStatus}
            </div>
          )}
        </div>
      )}

      {/* TAB 1: COMPARE & PROS/CONS DIAGNOSIS */}
      {activeTab === 'compare' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
          {/* Side-by-side visual comparison */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <div className="text-[10px] font-bold text-slate-500 uppercase">
                {locale === 'zh' ? '我的当前截图' : 'My Current Frame'}
              </div>
              <div className="aspect-[9/16] rounded-xl overflow-hidden border border-slate-200 bg-slate-900">
                <SafeImage
                  src={currentImageUrl}
                  alt={targetLabel}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-bold text-[#2563EB] uppercase">
                <span className="truncate">
                  {activeTemplate?.realListing?.trackName || activeTemplate?.name || 'Benchmark'}
                </span>
                {activeTemplate?.realListing?.storeUrl && (
                  <a
                    href={activeTemplate.realListing.storeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 hover:underline"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <div className="aspect-[9/16] rounded-xl overflow-hidden border border-blue-200 bg-slate-900">
                <SafeImage
                  src={referenceImageUrl || activeTemplate?.previewUrl || ''}
                  alt="Benchmark reference"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* Primary Action: Run Gemini Compare & Diagnose */}
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRunCompareDiagnosis()}
            className="w-full h-10 rounded-xl bg-[#0B0F19] hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            {busy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ScanSearch className="w-4 h-4" />
            )}
            {busy
              ? locale === 'zh'
                ? 'Gemini 正在双图对比分析...'
                : 'Comparing both frames...'
              : locale === 'zh'
                ? 'Gemini 双图对比：找出优缺点与改造方案'
                : 'Compare & Diagnose Pros / Cons'}
          </button>

          {/* Diagnosis Report Output */}
          {diagnosis ? (
            <div className="space-y-3 animate-fade-up">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[#0B0F19]">
                    {locale === 'zh' ? '商业转化诊断评分' : 'Conversion Score'}
                  </div>
                  <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                    {diagnosis.summary}
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-lg font-mono text-sm font-extrabold shrink-0 ${
                    diagnosis.score >= 80
                      ? 'bg-emerald-100 text-emerald-800'
                      : diagnosis.score >= 60
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-red-100 text-red-700'
                  }`}
                >
                  {Math.round(diagnosis.score)}/100
                </span>
              </div>

              {/* Strengths */}
              <div className="rounded-xl bg-emerald-50/60 border border-emerald-200/80 p-3 space-y-1.5">
                <div className="text-[11px] font-bold text-emerald-900 inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  {locale === 'zh' ? '优点（重做时保留）' : 'Strengths to Keep'}
                </div>
                <ul className="space-y-1 text-[11px] text-emerald-950/90 list-disc pl-4">
                  {diagnosis.strengths.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>

              {/* Weaknesses */}
              <div className="rounded-xl bg-red-50/60 border border-red-200/80 p-3 space-y-1.5">
                <div className="text-[11px] font-bold text-red-900 inline-flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-red-600" />
                  {locale === 'zh' ? '缺点与转化折损点' : 'Weaknesses vs. Benchmark'}
                </div>
                <ul className="space-y-1 text-[11px] text-red-950/90 list-disc pl-4">
                  {diagnosis.weaknesses.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>

              {/* Upgrade Plan */}
              <div className="rounded-xl bg-blue-50/50 border border-blue-200/80 p-3 space-y-1.5">
                <div className="text-[11px] font-bold text-[#0B0F19] inline-flex items-center gap-1.5">
                  <Wand2 className="w-3.5 h-3.5 text-[#2563EB]" />
                  {locale === 'zh' ? '改造制作清单' : 'Upgrade Plan'}
                </div>
                <ol className="space-y-1 text-[11px] text-slate-700 list-decimal pl-4">
                  {diagnosis.upgradePlan.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
                {diagnosis.recommendedHeadline && (
                  <div className="pt-2 border-t border-blue-200/60 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#1D4ED8] truncate">
                      {locale === 'zh' ? '推荐大字：' : 'Headline: '}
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
                      className="px-2 py-0.5 rounded bg-white border border-blue-200 text-[10px] font-semibold text-[#2563EB] hover:bg-blue-100 shrink-0"
                    >
                      {locale === 'zh' ? '套用标题' : 'Apply'}
                    </button>
                  </div>
                )}
              </div>

              {/* One-Click Banana 3 Full Remake CTA */}
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleFullRemake()}
                  className="flex-1 h-10 rounded-xl bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  {busy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  {locale === 'zh' ? 'Banana 3 按方案一键重做' : 'Remake with Banana 3'}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTab('layers')}
                  className="h-10 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0B0F19] shrink-0"
                >
                  {locale === 'zh' ? '分层精修 →' : 'Layers →'}
                </button>
              </div>
            </div>
          ) : (
            /* Pre-diagnosis static slot guide from benchmark template */
            activeSlotBlueprint && (
              <div className="rounded-xl bg-blue-50/50 border border-blue-200/70 p-3 space-y-1.5 text-[11px] leading-relaxed text-slate-700">
                <div className="font-bold text-[#2563EB]">
                  {activeSlotBlueprint.role[locale]}
                </div>
                {activeSlotBlueprint.compositionGuide && (
                  <p>
                    <span className="font-semibold text-[#0B0F19]">
                      {locale === 'zh' ? '构图参考：' : 'Layout: '}
                    </span>
                    {activeSlotBlueprint.compositionGuide[locale]}
                  </p>
                )}
                {activeSlotBlueprint.whyThisWorks && (
                  <p>
                    <span className="font-semibold text-[#0B0F19]">
                      {locale === 'zh' ? '为什么这样介绍：' : 'Why: '}
                    </span>
                    {activeSlotBlueprint.whyThisWorks[locale]}
                  </p>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleFullRemake()}
                  className="mt-1 w-full h-9 rounded-lg bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {locale === 'zh'
                    ? '直接按标杆构图用 Banana 3 重做'
                    : 'Direct Remake via Banana 3'}
                </button>
              </div>
            )
          )}
        </div>
      )}

      {/* TAB 2: LAYERED & LOCAL REGION PRECISION EDITING */}
      {activeTab === 'layers' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
          {/* Interactive Local Region Mask Canvas */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-[#0B0F19] inline-flex items-center gap-1">
                <Crop className="w-3.5 h-3.5 text-[#2563EB]" />
                {locale === 'zh'
                  ? '在图上拖拽框选局部修改区（不框选则改整层）'
                  : 'Drag to mask a local region (optional)'}
              </span>
              {regionBox && (
                <button
                  type="button"
                  onClick={() => setRegionBox(null)}
                  className="text-[10px] text-slate-500 hover:text-red-600 inline-flex items-center gap-0.5"
                >
                  <X className="w-3 h-3" />
                  {locale === 'zh' ? '清除框选' : 'Clear'}
                </button>
              )}
            </div>

            <div
              ref={canvasBoxRef}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              className="relative mx-auto w-[190px] aspect-[9/16] rounded-xl overflow-hidden border border-slate-300 bg-slate-900 select-none cursor-crosshair touch-none"
            >
              <SafeImage
                src={currentImageUrl}
                alt="Region mask target"
                className="w-full h-full object-cover pointer-events-none"
              />
              {regionBox && (
                <div
                  style={{
                    left: `${regionBox.x}%`,
                    top: `${regionBox.y}%`,
                    width: `${regionBox.w}%`,
                    height: `${regionBox.h}%`,
                  }}
                  className="absolute border-2 border-dashed border-[#38BDF8] bg-[#2563EB]/25 rounded-sm pointer-events-none"
                >
                  <span className="absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-[#2563EB] text-white text-[9px] font-mono whitespace-nowrap">
                    {Math.round(regionBox.w)}%×{Math.round(regionBox.h)}%
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* 4 Visual Layers Stack */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-[#0B0F19]">
              {locale === 'zh' ? '选择要精修的视觉图层' : 'Select Visual Layer'}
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
                        ? 'border-[#2563EB] bg-blue-50/70 ring-1 ring-[#2563EB]'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="text-[11px] font-bold text-[#0B0F19] truncate">
                      {layer.name}
                    </div>
                    <div className="text-[10px] text-slate-500 line-clamp-2 mt-0.5 leading-snug">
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
                  ? `描述对「${activeLayer?.name}」${regionBox ? '框选区域' : ''}的局部修改，例如：放大火炬道具并加上金色融化火花...`
                  : `Describe your edit for "${activeLayer?.name}"...`
              }
              className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#2563EB] resize-none"
            />

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleLayerLocalEdit()}
              className="w-full h-10 rounded-xl bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              {busy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Wand2 className="w-3.5 h-3.5" />
              )}
              {busy
                ? locale === 'zh'
                  ? 'Nano Banana 3 正在局部重绘...'
                  : 'Editing layer...'
                : locale === 'zh'
                  ? `Banana 3 精修「${activeLayer?.name}」${regionBox ? '（仅改框选区）' : ''}`
                  : `Edit "${activeLayer?.name}" Layer`}
            </button>
          </div>

          {/* Version History / Revert Strip */}
          {slotHistory.length > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-1.5">
              <div className="text-[11px] font-bold text-slate-600">
                {locale === 'zh' ? '历史版本（点击一键回退）' : 'Version History (Click to Revert)'}
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {slotHistory.map((item, idx) => (
                  <button
                    key={`${item.imageUrl}_${idx}`}
                    type="button"
                    onClick={() => onApplyImageAndCopy(item.imageUrl)}
                    className="group shrink-0 w-12 space-y-1 text-center"
                  >
                    <div className="relative aspect-[9/16] rounded-lg overflow-hidden border border-slate-200 group-hover:border-[#2563EB]">
                      <SafeImage
                        src={item.imageUrl}
                        alt={item.label}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                        <RotateCcw className="w-3.5 h-3.5" />
                      </span>
                    </div>
                    <div className="text-[9px] text-slate-500 truncate">{item.label}</div>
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
