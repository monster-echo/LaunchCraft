import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  ImagePlus,
  LayoutTemplate,
  Loader2,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import type {
  ListingProject,
  PlatformId,
  StoreTemplate,
} from '../types/storeListing';
import type { Locale, StudioStrings } from '../i18n/dictionary';
import {
  applyStudioChatPatch,
  getTargetImageUrl,
  type EditableAssetTarget,
  type StudioCopyPatch,
} from '../utils/studioHelpers';
import { SafeImage } from './SafeImage';
import { VisualWorkbenchPanel } from './VisualWorkbenchPanel';

interface StudioCanvasViewProps {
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

async function exportExactOpaquePng(
  imageUrl: string,
  targetW: number,
  targetH: number,
  filename: string
): Promise<void> {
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
      ctx.fillStyle = '#0B1224';
      ctx.fillRect(0, 0, targetW, targetH);

      const scale = Math.max(targetW / img.width, targetH / img.height);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      ctx.drawImage(img, (targetW - drawW) / 2, (targetH - drawH) / 2, drawW, drawH);

      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error('Export failed'));
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
        resolve();
      }, 'image/png');
    };
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = imageUrl;
  });
}

export const StudioCanvasView: React.FC<StudioCanvasViewProps> = ({
  project,
  templates,
  platform,
  locale,
  strings,
  onUpdateProject,
  onOpenTemplates,
}) => {
  const [appleMode, setAppleMode] = useState<'search_3up' | 'product_page'>('search_3up');
  const [showSafeGuides, setShowSafeGuides] = useState(true);
  const [showFieldsDrawer, setShowFieldsDrawer] = useState(false);
  const [workbenchTab, setWorkbenchTab] = useState<'compare' | 'layers' | 'chat'>('compare');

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

  const sendChatMessage = async (promptText: string) => {
    const cleaned = promptText.trim();
    if (!cleaned || chatBusy) return;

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

    // Enrich template recipe with active top-app Backdrop + Composition + Slot blueprint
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
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Gemini chat error');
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

  const isSelected = (candidate: EditableAssetTarget) => {
    if (candidate.kind !== target.kind || candidate.platform !== target.platform) {
      return false;
    }
    if (candidate.kind === 'screenshot' && target.kind === 'screenshot') {
      return candidate.slotIndex === target.slotIndex;
    }
    return true;
  };

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0">
      {/* CENTER: Full-Focus Storefront Visual Preview */}
      <section className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-5 space-y-4">
        {/* Whisper-thin Canvas Controls Strip */}
        <div className="max-w-[920px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
          {/* Active Top-App Template Blueprint Trigger */}
          <button
            type="button"
            onClick={onOpenTemplates}
            className="h-8 px-3 rounded-lg bg-white border border-slate-200 hover:border-[#2563EB] text-xs font-medium text-[#0B0F19] inline-flex items-center gap-2 transition-colors"
          >
            <LayoutTemplate className="w-3.5 h-3.5 text-[#2563EB]" />
            <span className="truncate max-w-[210px]">
              {locale === 'en' && activeTemplate?.nameEn
                ? activeTemplate.nameEn
                : activeTemplate?.name}
            </span>
            <span className="flex items-center gap-0.5">
              {(activeTemplate?.palette || []).slice(0, 3).map((hex) => (
                <span
                  key={hex}
                  className="w-2.5 h-2.5 rounded-full border border-slate-300"
                  style={{ backgroundColor: hex }}
                />
              ))}
            </span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {platform === 'apple' && (
              <div className="inline-flex rounded-lg bg-white border border-slate-200 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setAppleMode('search_3up')}
                  className={`px-2.5 py-1 rounded-md font-medium ${
                    appleMode === 'search_3up'
                      ? 'bg-[#0B0F19] text-white'
                      : 'text-slate-600'
                  }`}
                >
                  {strings.search3Up}
                </button>
                <button
                  type="button"
                  onClick={() => setAppleMode('product_page')}
                  className={`px-2.5 py-1 rounded-md font-medium ${
                    appleMode === 'product_page'
                      ? 'bg-[#0B0F19] text-white'
                      : 'text-slate-600'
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
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5"
              >
                {showSafeGuides ? (
                  <Eye className="w-3.5 h-3.5 text-[#2563EB]" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5 text-slate-400" />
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
              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5"
            >
              <ImagePlus className="w-3.5 h-3.5 text-[#2563EB]" />
              {locale === 'zh' ? '换本地图' : 'Replace Image'}
            </button>

            <button
              type="button"
              onClick={() => setShowFieldsDrawer((v) => !v)}
              className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                showFieldsDrawer
                  ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {showFieldsDrawer ? strings.closeMeta : strings.editMeta}
            </button>

            <button
              type="button"
              onClick={() => void handleExportActive()}
              className="h-8 px-3 rounded-lg bg-[#0B0F19] hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              {exportMsg || strings.exportPng}
            </button>
          </div>
        </div>

        {/* Storefront Stage Card */}
        <div className="max-w-[920px] mx-auto bg-white rounded-2xl border border-slate-200 p-5 sm:p-6">
          {/* APPLE STOREFRONT STAGE */}
          {platform === 'apple' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-3.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setTarget({ kind: 'icon', platform: 'apple' })}
                    className={`relative w-14 h-14 rounded-[14px] overflow-hidden shrink-0 transition-all ${
                      isSelected({ kind: 'icon', platform: 'apple' })
                        ? 'ring-2 ring-[#2563EB] ring-offset-2'
                        : 'border border-slate-200 hover:ring-2 hover:ring-slate-300'
                    }`}
                  >
                    <SafeImage
                      src={project.apple.iconUrl}
                      alt={project.apple.title}
                      className="w-full h-full object-cover"
                    />
                    {chatBusy && isSelected({ kind: 'icon', platform: 'apple' }) && (
                      <div className="absolute inset-0 bg-blue-950/35 overflow-hidden">
                        <div className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent animate-scan-sweep" />
                      </div>
                    )}
                  </button>
                  <div className="min-w-0">
                    <div className="text-base font-bold text-[#0B0F19] truncate">
                      {project.apple.title}
                    </div>
                    <div className="text-xs text-slate-500 truncate mt-0.5">
                      {project.apple.subtitle}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
                      {project.apple.category} · {project.apple.ageRating} · 6.3&quot; 1206×2622
                    </div>
                  </div>
                </div>
                <span className="h-8 px-5 rounded-full bg-[#2563EB]/10 text-[#2563EB] text-xs font-bold inline-flex items-center shrink-0">
                  GET
                </span>
              </div>

              {appleMode === 'product_page' && (
                <button
                  type="button"
                  onClick={() => setTarget({ kind: 'header', platform: 'apple' })}
                  className={`relative w-full aspect-[16/7] rounded-2xl overflow-hidden block text-left transition-all ${
                    isSelected({ kind: 'header', platform: 'apple' })
                      ? 'ring-2 ring-[#2563EB] ring-offset-2'
                      : 'border border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <SafeImage
                    src={project.apple.headerUrl}
                    alt="Apple Store Header"
                    className="w-full h-full object-cover"
                  />
                  {chatBusy && isSelected({ kind: 'header', platform: 'apple' }) && (
                    <div className="absolute inset-0 bg-blue-950/35 overflow-hidden">
                      <div className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/40 to-transparent animate-scan-sweep" />
                    </div>
                  )}
                  <div className="absolute bottom-2.5 left-3 px-2.5 py-1 rounded-md bg-black/65 text-[11px] font-mono text-white">
                    Header &amp; Search Banner · 5244×2950
                  </div>
                </button>
              )}

              <div
                className={
                  appleMode === 'search_3up'
                    ? 'grid grid-cols-3 gap-4 max-w-[660px] mx-auto'
                    : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3'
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
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => setTarget(candidate)}
                      className={`group relative rounded-[20px] overflow-hidden aspect-[1206/2622] bg-slate-900 text-left transition-all ${
                        active
                          ? 'ring-2 ring-[#2563EB] ring-offset-2 scale-[1.01]'
                          : 'border border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      <div className="absolute top-2 left-1/2 -translate-x-1/2 z-10 w-11 h-2.5 rounded-full bg-black/90" />
                      <SafeImage
                        src={slot.imageUrl}
                        alt={slot.headline}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />

                      {chatBusy && active && (
                        <div className="absolute inset-0 z-20 bg-blue-950/40 backdrop-blur-[1px] overflow-hidden flex items-center justify-center">
                          <div className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent animate-scan-sweep" />
                          <span className="relative z-10 px-2.5 py-1 rounded-md bg-black/70 text-[10px] font-medium text-white inline-flex items-center gap-1.5">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            Banana 3
                          </span>
                        </div>
                      )}

                      <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/85 via-black/40 to-transparent">
                        <div className="text-[10px] font-mono text-blue-300">
                          0{slot.slotIndex}
                        </div>
                        <div className="text-xs font-bold text-white leading-tight line-clamp-2 mt-0.5">
                          {slot.headline}
                        </div>
                      </div>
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
                className={`relative w-full aspect-[1024/500] rounded-2xl overflow-hidden bg-slate-900 block text-left transition-all ${
                  isSelected({ kind: 'feature_graphic', platform: 'google_play' })
                    ? 'ring-2 ring-[#2563EB] ring-offset-2'
                    : 'border border-slate-200 hover:border-slate-400'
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
                      className="pointer-events-none absolute inset-[15%] border border-dashed border-amber-300/90 rounded-lg"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 flex items-center justify-center"
                    >
                      <div className="w-12 h-12 rounded-full bg-black/55 border border-white/50 flex items-center justify-center text-white text-sm pl-0.5">
                        ▶
                      </div>
                    </div>
                  </>
                )}

                {chatBusy &&
                  isSelected({ kind: 'feature_graphic', platform: 'google_play' }) && (
                    <div className="absolute inset-0 z-20 bg-blue-950/40 overflow-hidden flex items-center justify-center">
                      <div className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent animate-scan-sweep" />
                    </div>
                  )}

                <div className="absolute bottom-2.5 left-3 px-2.5 py-1 rounded-md bg-black/70 text-[11px] font-mono text-white">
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
                    className={`w-13 h-13 rounded-2xl overflow-hidden shrink-0 ${
                      isSelected({ kind: 'icon', platform: 'google_play' })
                        ? 'ring-2 ring-[#2563EB] ring-offset-2'
                        : 'border border-slate-200'
                    }`}
                  >
                    <SafeImage
                      src={project.googlePlay.iconUrl}
                      alt={project.googlePlay.title}
                      className="w-full h-full object-cover"
                    />
                  </button>
                  <div className="min-w-0">
                    <div className="text-base font-bold text-[#0B0F19] truncate">
                      {project.googlePlay.title}
                    </div>
                    <div className="text-xs text-slate-600 line-clamp-1 mt-0.5">
                      {project.googlePlay.shortDescription}
                    </div>
                  </div>
                </div>
                <span className="h-9 px-5 rounded-lg bg-[#01875F] text-white text-xs font-semibold inline-flex items-center shrink-0">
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
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => setTarget(candidate)}
                      className={`group relative rounded-xl overflow-hidden aspect-[9/16] bg-slate-900 text-left transition-all ${
                        active
                          ? 'ring-2 ring-[#2563EB] ring-offset-2'
                          : 'border border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      <SafeImage
                        src={slot.imageUrl}
                        alt={slot.headline}
                        className="w-full h-full object-cover"
                      />
                      {chatBusy && active && (
                        <div className="absolute inset-0 z-20 bg-blue-950/40 overflow-hidden">
                          <div className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent animate-scan-sweep" />
                        </div>
                      )}
                      <div className="absolute inset-x-0 bottom-0 p-2.5 bg-gradient-to-t from-black/85 to-transparent">
                        <div className="text-xs font-bold text-white leading-tight line-clamp-2">
                          {slot.headline}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* HARMONYOS APPGALLERY STAGE */}
          {platform === 'harmonyos' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-3.5 min-w-0">
                  <button
                    type="button"
                    onClick={() =>
                      setTarget({ kind: 'icon', platform: 'harmonyos' })
                    }
                    className={`w-14 h-14 rounded-[14px] overflow-hidden shrink-0 ${
                      isSelected({ kind: 'icon', platform: 'harmonyos' })
                        ? 'ring-2 ring-[#2563EB] ring-offset-2'
                        : 'border border-slate-200'
                    }`}
                  >
                    <SafeImage
                      src={project.harmonyOs.iconUrl}
                      alt={project.harmonyOs.appName}
                      className="w-full h-full object-cover"
                    />
                  </button>
                  <div className="min-w-0">
                    <div className="text-base font-bold text-[#0B0F19] truncate">
                      {project.harmonyOs.appName}
                    </div>
                    <div className="text-xs text-slate-600 truncate mt-0.5">
                      {project.harmonyOs.briefIntro}
                      <span
                        className={`ml-2 font-mono tabular-nums ${
                          project.harmonyOs.briefIntro.length > 17
                            ? 'text-red-600 font-bold'
                            : 'text-emerald-700'
                        }`}
                      >
                        ({project.harmonyOs.briefIntro.length}/17)
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 mt-1 truncate">
                      {project.harmonyOs.bundleName} · {project.harmonyOs.icpNumber}
                    </div>
                  </div>
                </div>
                <span className="h-8 px-5 rounded-full bg-[#0A59F7] text-white text-xs font-semibold inline-flex items-center shrink-0">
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
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => setTarget(candidate)}
                      className={`group relative rounded-2xl overflow-hidden aspect-[9/16] bg-slate-900 text-left transition-all ${
                        active
                          ? 'ring-2 ring-[#2563EB] ring-offset-2'
                          : 'border border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      <SafeImage
                        src={slot.imageUrl}
                        alt={slot.headline}
                        className="w-full h-full object-cover"
                      />
                      {chatBusy && active && (
                        <div className="absolute inset-0 z-20 bg-blue-950/40 overflow-hidden">
                          <div className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent animate-scan-sweep" />
                        </div>
                      )}
                      <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/85 to-transparent">
                        <div className="text-[10px] font-mono text-emerald-300">
                          0{slot.slotIndex} · 1080×1920
                        </div>
                        <div className="text-xs font-bold text-white leading-tight line-clamp-2 mt-0.5">
                          {slot.headline}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Collapsible Minimal Fields Editor */}
        {showFieldsDrawer && (
          <div className="max-w-[920px] mx-auto bg-white rounded-2xl border border-slate-200 p-4 space-y-3 animate-fade-up">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#0B0F19]">
                {platform === 'apple'
                  ? 'Apple App Store'
                  : platform === 'google_play'
                    ? 'Google Play'
                    : 'HarmonyOS'}
              </span>
              <button
                type="button"
                onClick={() => setShowFieldsDrawer(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {platform === 'apple' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-slate-600 flex justify-between">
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
                    className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-slate-600 flex justify-between">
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
                    className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-slate-600 flex justify-between">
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
                    className="w-full h-9 px-2.5 text-xs font-mono border border-slate-200 rounded-lg"
                  />
                </label>
              </div>
            )}

            {platform === 'google_play' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-slate-600 flex justify-between">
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
                    className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-slate-600 flex justify-between">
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
                    className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg"
                  />
                </label>
              </div>
            )}

            {platform === 'harmonyos' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-slate-600 flex justify-between">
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
                    className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-slate-600 flex justify-between">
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
                    className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg"
                  />
                </label>
              </div>
            )}

            {/* Selected Screenshot Slot Headline / Subline Editor */}
            {target.kind === 'screenshot' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-slate-600">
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
                    className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-slate-600">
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
                    className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg"
                  />
                </label>
              </div>
            )}

            {/* Compliance Quick Switches */}
            <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-3 text-[11px] text-slate-700">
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
                    ? 'bg-[#0B0F19] text-white'
                    : 'bg-slate-100 text-[#0B0F19]'
                }`}
              >
                {m.targetLabel && m.role === 'user' && (
                  <div className="text-[10px] text-slate-300 font-mono mb-1">
                    {m.targetLabel}
                  </div>
                )}
                <p>{m.text}</p>

                {m.newImageUrl && (
                  <div className="mt-2.5 space-y-2">
                    <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-900 max-h-44">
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
                        className="text-[11px] font-medium text-slate-600 hover:text-[#0B0F19] inline-flex items-center gap-1"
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
            <div className="flex items-center gap-2 text-xs text-[#2563EB] bg-blue-50/80 border border-blue-100 rounded-xl px-3 py-2.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>{strings.chatGenerating}</span>
            </div>
          )}

          {chatError && (
            <div
              role="alert"
              className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2"
            >
              {chatError}
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* One-Click Commercial Prompts + Chat Input */}
        <div className="p-3.5 border-t border-slate-100 bg-slate-50/60 space-y-2.5">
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
                className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[11px] font-semibold text-[#2563EB] transition-colors disabled:opacity-50"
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
                className="px-2.5 py-1 rounded-lg bg-white hover:bg-blue-50 hover:text-[#2563EB] hover:border-blue-200 border border-slate-200 text-[11px] font-medium text-slate-700 transition-colors disabled:opacity-50"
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
              className="flex-1 h-10 px-3 text-xs bg-white border border-slate-200 rounded-xl text-[#0B0F19] placeholder:text-slate-400 focus:outline-none focus:border-[#2563EB]"
            />
            <button
              type="submit"
              disabled={chatBusy || !chatInput.trim()}
              aria-label={strings.chatSend}
              className="h-10 w-10 rounded-xl bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 text-white inline-flex items-center justify-center shrink-0 transition-colors"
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
