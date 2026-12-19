import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ImagePlus,
  Layers,
  Loader2,
  Palette,
  Sparkles,
} from 'lucide-react';
import type {
  ListingProject,
  StoreTemplate,
  TemplateSlotSpec,
} from '../types/storeListing';
import type { Locale, StudioStrings } from '../i18n/dictionary';
import { applyTemplateBlueprintToProject } from '../utils/studioHelpers';
import { SafeImage } from './SafeImage';

interface TemplateStudioViewProps {
  project: ListingProject;
  templates: StoreTemplate[];
  locale: Locale;
  strings: StudioStrings['templates'];
  onUpdateProject: (updater: (prev: ListingProject) => ListingProject) => void;
  onAddCustomTemplate: (tpl: StoreTemplate) => Promise<void>;
  onApplied?: () => void;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.readAsDataURL(file);
  });
}

/** Miniature visual schematic illustrating each slot's real composition geometry */
export const SlotWireframeMini: React.FC<{
  framing: TemplateSlotSpec['framing'];
  backdropCss: string;
  accentHex: string;
  slotNum: number;
  label: string;
}> = ({ framing, backdropCss, accentHex, slotNum, label }) => {
  const isLightBackdrop = backdropCss.includes('#F8FAFC') || backdropCss.includes('#FFFFFF');
  const titleBarColor = isLightBackdrop ? 'bg-slate-800/80' : 'bg-white/90';
  const subBarColor = isLightBackdrop ? 'bg-slate-400/70' : 'bg-white/40';
  const cardBg = isLightBackdrop
    ? 'bg-white border-slate-300/90 shadow-sm'
    : 'bg-white/15 border-white/25 backdrop-blur-xs';

  return (
    <div
      className="relative rounded-xl overflow-hidden aspect-[9/16] p-2 flex flex-col justify-between border border-black/10"
      style={{ background: backdropCss }}
    >
      {/* Top 20% Headline Zone */}
      <div className="space-y-1 pt-0.5">
        <div className="flex items-center justify-between">
          <span
            className={`text-[9px] font-mono font-bold ${
              isLightBackdrop ? 'text-slate-500' : 'text-white/75'
            }`}
          >
            0{slotNum}
          </span>
        </div>
        <div className={`h-1.5 w-4/5 rounded-full ${titleBarColor}`} />
        <div className={`h-1 w-3/5 rounded-full ${subBarColor}`} />
      </div>

      {/* Main 78% Composition Wireframe */}
      <div className="relative flex-1 mt-2 flex items-end justify-center">
        {framing === 'hero_popout' && (
          <>
            <div
              className={`w-[86%] h-[88%] rounded-lg border ${cardBg} -rotate-3 transition-transform`}
            />
            <div
              className="absolute -right-1 top-1/4 w-5 h-5 rounded-full shadow-md border border-white/60"
              style={{ backgroundColor: accentHex }}
            />
          </>
        )}
        {framing === 'core_ui' && (
          <div className={`w-[92%] h-[92%] rounded-lg border ${cardBg} p-1.5 flex flex-col gap-1`}>
            <div className="grid grid-cols-3 gap-0.5 flex-1">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div
                  key={i}
                  className="rounded-[3px]"
                  style={{
                    backgroundColor: i % 2 === 0 ? accentHex : 'rgba(255,255,255,0.28)',
                    opacity: 0.85,
                  }}
                />
              ))}
            </div>
          </div>
        )}
        {framing === 'zoom_card' && (
          <div
            className={`w-[104%] h-[78%] rounded-xl border ${cardBg} p-2 flex flex-col justify-between shadow-lg`}
          >
            <div className="flex items-center gap-1.5">
              <span
                className="w-4 h-4 rounded-full shrink-0"
                style={{ backgroundColor: accentHex }}
              />
              <div className={`h-1.5 flex-1 rounded-full ${titleBarColor}`} />
            </div>
            <div className="space-y-1">
              <div className={`h-1 w-full rounded-full ${subBarColor}`} />
              <div className={`h-1 w-2/3 rounded-full ${subBarColor}`} />
            </div>
          </div>
        )}
        {framing === 'panoramic_bridge' && (
          <div
            className={`w-[118%] translate-x-2 h-[82%] rounded-xl border ${cardBg} p-1.5 flex items-center justify-between`}
          >
            <div
              className="w-6 h-6 rounded-lg"
              style={{ backgroundColor: accentHex }}
            />
            <div className="flex-1 ml-1.5 space-y-1">
              <div className={`h-1.5 w-3/4 rounded-full ${titleBarColor}`} />
              <div className={`h-1 w-1/2 rounded-full ${subBarColor}`} />
            </div>
          </div>
        )}
        {framing === 'depth_proof' && (
          <div className="w-[90%] h-[88%] flex flex-col gap-1.5 justify-end">
            <div className={`h-1/2 rounded-lg border ${cardBg} p-1 flex items-center gap-1`}>
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: accentHex }}
              />
              <div className={`h-1 flex-1 rounded-full ${titleBarColor}`} />
            </div>
            <div className={`h-1/2 rounded-lg border ${cardBg} p-1 flex items-center gap-1`}>
              <div className={`h-1 w-2/3 rounded-full ${subBarColor}`} />
            </div>
          </div>
        )}
      </div>

      {/* Bottom Micro Caption */}
      <div
        className={`mt-1.5 text-[9px] font-semibold truncate ${
          isLightBackdrop ? 'text-slate-700' : 'text-white/90'
        }`}
      >
        {label}
      </div>
    </div>
  );
};

export const TemplateStudioView: React.FC<TemplateStudioViewProps> = ({
  project,
  templates,
  locale,
  strings,
  onUpdateProject,
  onAddCustomTemplate,
  onApplied,
}) => {
  const [sector, setSector] = useState<'all' | 'game' | 'productivity' | 'consumer'>('all');
  const [inspectId, setInspectId] = useState<string>(
    project.selectedTemplateId || templates[0]?.id || ''
  );

  // Reference image extractor state
  const [sourceAppName, setSourceAppName] = useState('');
  const [refPreview, setRefPreview] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const visibleTemplates = useMemo(
    () =>
      templates.filter((t) => {
        if (sector === 'all') return true;
        if (t.sector) return t.sector === sector;
        return sector === 'game' ? t.track === 'game_popout' : t.track === 'app_editorial';
      }),
    [templates, sector]
  );

  const inspected = useMemo(
    () => templates.find((t) => t.id === inspectId) || visibleTemplates[0] || templates[0],
    [templates, visibleTemplates, inspectId]
  );

  const handleApplyTemplate = (tpl: StoreTemplate) => {
    onUpdateProject((prev) => applyTemplateBlueprintToProject(prev, tpl, locale));
    onApplied?.();
  };

  const handleExtract = async () => {
    if (!refPreview) {
      setErrorMsg(
        locale === 'zh'
          ? '请先上传一张参考 App 商店截图'
          : 'Upload a reference app store screenshot first.'
      );
      return;
    }
    setErrorMsg('');
    setExtracting(true);
    try {
      const resp = await fetch('/api/ai/extract-template', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          referenceImage: refPreview,
          sourceAppName: sourceAppName.trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Extraction failed');

      const tpl: StoreTemplate = data.template;
      await onAddCustomTemplate(tpl);
      setInspectId(tpl.id);
      onUpdateProject((prev) => applyTemplateBlueprintToProject(prev, tpl, locale));
      setSourceAppName('');
      setRefPreview('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Extraction failed');
    } finally {
      setExtracting(false);
    }
  };

  const inspectedBackdrop =
    inspected?.backdropCss ||
    `linear-gradient(155deg, ${inspected?.palette?.[0] || '#0B1224'} 0%, ${
      inspected?.palette?.[1] || '#2563EB'
    } 100%)`;

  return (
    <div className="space-y-5">
      {/* Sector Segmented Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center rounded-xl bg-slate-100 p-1">
          {(
            [
              { id: 'all', label: locale === 'zh' ? '全部榜单' : 'All Top Apps' },
              { id: 'game', label: locale === 'zh' ? '头部游戏' : 'Top Games' },
              { id: 'productivity', label: locale === 'zh' ? 'AI 与效率' : 'AI & Productivity' },
              { id: 'consumer', label: locale === 'zh' ? '消费与健康' : 'Consumer' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSector(item.id)}
              className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors ${
                sector === item.id
                  ? 'bg-white text-[#0B0F19] shadow-xs'
                  : 'text-slate-600 hover:text-[#0B0F19]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Selected Top-App Visual Teardown Blueprint (Backdrop + Composition + Slot 1 / 2 / 3) */}
      {inspected && (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-[#2563EB]">
                {inspected.storeRank?.[locale] || inspected.sourceAppName}
              </div>
              <h3 className="text-lg font-bold text-[#0B0F19] font-display">
                {locale === 'en' && inspected.nameEn ? inspected.nameEn : inspected.name}
              </h3>
            </div>

            <button
              type="button"
              onClick={() => handleApplyTemplate(inspected)}
              className="h-10 px-4 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              {strings.useInStudio}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Left 5 Cols: Backdrop Swatch + Composition + Play Feature Graphic */}
            <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-4 space-y-3.5 flex flex-col justify-between">
              {/* Backdrop Visual Swatch */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#0B0F19] inline-flex items-center gap-1.5">
                    <Palette className="w-3.5 h-3.5 text-[#2563EB]" />
                    {locale === 'zh' ? '底图方案' : 'Backdrop'}
                  </span>
                  <div className="flex items-center gap-1">
                    {inspected.palette.slice(0, 5).map((hex) => (
                      <span
                        key={hex}
                        title={hex}
                        className="w-3.5 h-3.5 rounded-full border border-slate-300"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
                <div
                  className="h-10 rounded-lg border border-slate-200/80"
                  style={{ background: inspectedBackdrop }}
                />
                <p className="text-xs text-slate-600 leading-relaxed">
                  {inspected.backdropSpec?.[locale] || inspected.layoutNotes}
                </p>
              </div>

              {/* Overall Composition */}
              <div className="space-y-1 pt-2 border-t border-slate-100">
                <div className="text-xs font-bold text-[#0B0F19] inline-flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#2563EB]" />
                  {locale === 'zh' ? '核心构图' : 'Composition'}
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {inspected.compositionSpec?.[locale] || inspected.typographyStyle}
                </p>
              </div>

              {/* Google Play 1024x500 Feature Graphic */}
              {inspected.playFeatureSpec && (
                <div className="space-y-1 pt-2 border-t border-slate-100">
                  <div className="text-[11px] font-mono font-semibold text-slate-500">
                    Google Play · 1024×500
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {inspected.playFeatureSpec[locale]}
                  </p>
                </div>
              )}
            </div>

            {/* Right 7 Cols: Slot 1 -> Slot 2 -> Slot 3 Visual Storyboard */}
            <div className="lg:col-span-7 grid grid-cols-3 gap-3">
              {(inspected.slotBlueprints || []).map((slot) => (
                <div
                  key={slot.slot}
                  className="bg-white rounded-xl border border-slate-200 p-2.5 flex flex-col justify-between gap-2.5"
                >
                  <SlotWireframeMini
                    framing={slot.framing}
                    backdropCss={inspectedBackdrop}
                    accentHex={inspected.palette[2] || '#2563EB'}
                    slotNum={slot.slot}
                    label={slot.headlineFormula[locale]}
                  />
                  <div className="space-y-1 px-0.5">
                    <div className="text-[11px] font-bold text-[#0B0F19] leading-tight">
                      {slot.role[locale]}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-snug">
                      {slot.whatItShows[locale]}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Visual Template Selector Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {visibleTemplates.map((tpl) => {
          const isInspected = inspected?.id === tpl.id;
          const isApplied = project.selectedTemplateId === tpl.id;
          const bgCss =
            tpl.backdropCss ||
            `linear-gradient(155deg, ${tpl.palette[0] || '#0B1224'} 0%, ${
              tpl.palette[1] || '#2563EB'
            } 100%)`;

          return (
            <button
              key={tpl.id}
              type="button"
              onClick={() => setInspectId(tpl.id)}
              className={`group rounded-2xl border p-3 text-left transition-all bg-white space-y-3 ${
                isInspected
                  ? 'border-[#2563EB] ring-2 ring-[#2563EB]/20'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              {/* Live 3-Slot Miniature Strip Preview */}
              <div className="grid grid-cols-3 gap-1.5 relative">
                {tpl.slotBlueprints && tpl.slotBlueprints.length > 0 ? (
                  tpl.slotBlueprints.map((s) => (
                    <SlotWireframeMini
                      key={s.slot}
                      framing={s.framing}
                      backdropCss={bgCss}
                      accentHex={tpl.palette[2] || '#2563EB'}
                      slotNum={s.slot}
                      label={s.headlineFormula[locale]}
                    />
                  ))
                ) : (
                  <div className="col-span-3 aspect-[16/10] rounded-xl overflow-hidden bg-slate-900">
                    <SafeImage
                      src={tpl.previewUrl}
                      alt={tpl.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}

                {isApplied && (
                  <span className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-[#2563EB] text-white flex items-center justify-center shadow">
                    <Check className="w-3.5 h-3.5" />
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#0B0F19] truncate">
                    {locale === 'en' && tpl.nameEn ? tpl.nameEn : tpl.name}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate mt-0.5">
                    {tpl.storeRank?.[locale] || tpl.sourceAppName}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {tpl.palette.slice(0, 3).map((hex) => (
                    <span
                      key={hex}
                      className="w-2.5 h-2.5 rounded-full border border-slate-300"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Compact Clone Any Top App Bar ("吸图转模板") */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
        <div className="md:col-span-4 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#0B0F19]">
            <Sparkles className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>{strings.extractTitle}</span>
          </div>
          <input
            type="text"
            value={sourceAppName}
            onChange={(e) => setSourceAppName(e.target.value)}
            placeholder={strings.extractInputPlaceholder}
            className="w-full h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-[#2563EB]"
          />
        </div>

        <div className="md:col-span-5">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setErrorMsg('');
              setRefPreview(await readAsDataUrl(f));
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="w-full h-14 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 hover:border-[#2563EB] transition-colors px-3 flex items-center justify-center gap-2.5 text-xs font-medium text-slate-700"
          >
            {refPreview ? (
              <>
                <img
                  src={refPreview}
                  alt="Reference preview"
                  className="h-10 w-8 rounded object-cover border border-slate-200"
                />
                <span className="text-[#2563EB]">
                  {locale === 'zh' ? '已载入参考图' : 'Reference loaded'}
                </span>
              </>
            ) : (
              <>
                <ImagePlus className="w-4 h-4 text-[#2563EB]" />
                <span>{strings.extractUpload}</span>
              </>
            )}
          </button>
        </div>

        <div className="md:col-span-3">
          <button
            type="button"
            disabled={extracting}
            onClick={() => void handleExtract()}
            className="w-full h-10 rounded-xl bg-[#0B0F19] hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            {extracting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {strings.extracting}
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                {strings.extractCta}
              </>
            )}
          </button>
          {errorMsg && <p className="text-[11px] text-red-600 mt-1">{errorMsg}</p>}
        </div>
      </div>
    </div>
  );
};
