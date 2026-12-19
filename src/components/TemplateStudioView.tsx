import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Compass,
  ExternalLink,
  Globe,
  ImagePlus,
  Layers,
  Lightbulb,
  Link2,
  Loader2,
  Palette,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Wrench,
} from 'lucide-react';
import type {
  ListingProject,
  RealStoreListingSnapshot,
  StoreRegion,
  StoreTemplate,
  TemplateSlotSpec,
} from '../types/storeListing';
import type { Locale, StudioStrings } from '../i18n/dictionary';
import { applyTemplateBlueprintToProject } from '../utils/studioHelpers';
import { parseStoreUrlOrId } from '../utils/storeListingParser';
import { SafeImage } from './SafeImage';

interface TemplateStudioViewProps {
  project: ListingProject;
  templates: StoreTemplate[];
  locale: Locale;
  storeRegion: StoreRegion;
  hydratingStore?: boolean;
  strings: StudioStrings['templates'];
  onChangeStoreRegion: (region: StoreRegion) => void;
  onRefreshStoreListings: () => void;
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

function formatRatingCount(count?: number): string {
  if (!count || count <= 0) return '';
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
  return String(count);
}

/** Fallback schematic used only when a real store listing has not loaded yet */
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

      <div className="relative flex-1 mt-2 flex items-end justify-center">
        {framing === 'hero_popout' && (
          <>
            <div className={`w-[86%] h-[88%] rounded-lg border ${cardBg} -rotate-3`} />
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
          <div className={`w-[104%] h-[78%] rounded-xl border ${cardBg} p-2 flex flex-col justify-between shadow-lg`}>
            <div className="flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-full shrink-0" style={{ backgroundColor: accentHex }} />
              <div className={`h-1.5 flex-1 rounded-full ${titleBarColor}`} />
            </div>
            <div className="space-y-1">
              <div className={`h-1 w-full rounded-full ${subBarColor}`} />
              <div className={`h-1 w-2/3 rounded-full ${subBarColor}`} />
            </div>
          </div>
        )}
        {framing === 'panoramic_bridge' && (
          <div className={`w-[118%] translate-x-2 h-[82%] rounded-xl border ${cardBg} p-1.5 flex items-center justify-between`}>
            <div className="w-6 h-6 rounded-lg" style={{ backgroundColor: accentHex }} />
            <div className="flex-1 ml-1.5 space-y-1">
              <div className={`h-1.5 w-3/4 rounded-full ${titleBarColor}`} />
              <div className={`h-1 w-1/2 rounded-full ${subBarColor}`} />
            </div>
          </div>
        )}
        {framing === 'depth_proof' && (
          <div className="w-[90%] h-[88%] flex flex-col gap-1.5 justify-end">
            <div className={`h-1/2 rounded-lg border ${cardBg} p-1 flex items-center gap-1`}>
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: accentHex }} />
              <div className={`h-1 flex-1 rounded-full ${titleBarColor}`} />
            </div>
            <div className={`h-1/2 rounded-lg border ${cardBg} p-1 flex items-center gap-1`}>
              <div className={`h-1 w-2/3 rounded-full ${subBarColor}`} />
            </div>
          </div>
        )}
      </div>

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
  storeRegion,
  hydratingStore = false,
  strings,
  onChangeStoreRegion,
  onRefreshStoreListings,
  onUpdateProject,
  onAddCustomTemplate,
  onApplied,
}) => {
  const [sector, setSector] = useState<'all' | 'game' | 'productivity' | 'consumer'>('all');
  const [libraryFilter, setLibraryFilter] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(24);
  const [inspectId, setInspectId] = useState<string>(
    project.selectedTemplateId || templates[0]?.id || ''
  );
  const [selectedSlotNum, setSelectedSlotNum] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [showAllSlots, setShowAllSlots] = useState(false);

  useEffect(() => {
    setSelectedSlotNum(1);
  }, [inspectId]);

  useEffect(() => {
    setVisibleLimit(24);
  }, [sector, libraryFilter]);

  // Import mode: live store search/URL vs manual screenshot upload
  const [importMode, setImportMode] = useState<'store' | 'image'>('store');
  const [storeQuery, setStoreQuery] = useState('');
  const [searchingStore, setSearchingStore] = useState(false);
  const [importingStoreId, setImportingStoreId] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<RealStoreListingSnapshot[]>([]);
  const [storeError, setStoreError] = useState('');
  const [storeNotice, setStoreNotice] = useState('');

  // Manual screenshot extractor state
  const [sourceAppName, setSourceAppName] = useState('');
  const [refPreview, setRefPreview] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const sectorCounts = useMemo(() => {
    const counts = { all: templates.length, game: 0, productivity: 0, consumer: 0 };
    for (const t of templates) {
      const s = t.sector || (t.track === 'game_popout' ? 'game' : 'consumer');
      counts[s] += 1;
    }
    return counts;
  }, [templates]);

  const visibleTemplates = useMemo(() => {
    const q = libraryFilter.trim().toLowerCase();
    return templates.filter((t) => {
      if (sector !== 'all') {
        const s = t.sector || (t.track === 'game_popout' ? 'game' : 'consumer');
        if (s !== sector) return false;
      }
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        (t.nameEn || '').toLowerCase().includes(q) ||
        t.sourceAppName.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        (t.realListing?.trackName || '').toLowerCase().includes(q) ||
        (t.realListing?.developer || '').toLowerCase().includes(q)
      );
    });
  }, [templates, sector, libraryFilter]);

  const pagedTemplates = useMemo(
    () => visibleTemplates.slice(0, visibleLimit),
    [visibleTemplates, visibleLimit]
  );

  const inspected = useMemo(
    () => templates.find((t) => t.id === inspectId) || visibleTemplates[0] || templates[0],
    [templates, visibleTemplates, inspectId]
  );

  const handleApplyTemplate = (tpl: StoreTemplate) => {
    onUpdateProject((prev) => applyTemplateBlueprintToProject(prev, tpl, locale));
    onApplied?.();
  };

  const handleImportRealListing = async (
    listing?: RealStoreListingSnapshot,
    queryOrUrl?: string
  ) => {
    const busyKey = listing?.storeId || queryOrUrl || 'direct';
    setImportingStoreId(busyKey);
    setStoreError('');
    setStoreNotice('');
    try {
      const resp = await fetch('/api/ai/template-from-store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listing,
          queryOrUrl,
          country: storeRegion,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Import failed');
      const tpl: StoreTemplate = data.template;
      await onAddCustomTemplate(tpl);
      setInspectId(tpl.id);
      onUpdateProject((prev) => applyTemplateBlueprintToProject(prev, tpl, locale));
      setStoreNotice(
        locale === 'zh'
          ? `已导入「${tpl.realListing?.trackName || tpl.name}」真实上架信息（${tpl.realListing?.screenshots.length || 0} 张实拍商店截图）并设为当前参考模板。`
          : `Imported live listing for "${tpl.realListing?.trackName || tpl.name}" (${tpl.realListing?.screenshots.length || 0} screenshots) and applied to Studio.`
      );
      setSearchResults([]);
      setStoreQuery('');
    } catch (err) {
      setStoreError(err instanceof Error ? err.message : '导入失败');
    } finally {
      setImportingStoreId(null);
    }
  };

  const handleSearchOrLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = storeQuery.trim();
    if (!q) return;
    setStoreError('');
    setStoreNotice('');

    // If user pasted an App Store / Google Play URL or Apple ID, import directly!
    if (parseStoreUrlOrId(q)) {
      await handleImportRealListing(undefined, q);
      return;
    }

    setSearchingStore(true);
    try {
      const resp = await fetch(
        `/api/store/search?term=${encodeURIComponent(q)}&country=${storeRegion}&limit=6`
      );
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Search failed');
      const results: RealStoreListingSnapshot[] = Array.isArray(data.results)
        ? data.results
        : [];
      setSearchResults(results);
      if (results.length === 0) {
        setStoreError(
          locale === 'zh'
            ? `在 ${storeRegion.toUpperCase()} 区未找到「${q}」，可尝试切换地区或直接粘贴 App Store / Google Play 链接。`
            : `No apps found for "${q}" in ${storeRegion.toUpperCase()}. Try switching region or pasting a store URL.`
        );
      }
    } catch (err) {
      setStoreError(err instanceof Error ? err.message : '搜索失败');
    } finally {
      setSearchingStore(false);
    }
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

  const inspectedListing = inspected?.realListing;
  const inspectedSlots = inspected?.slotBlueprints || [];
  const activeSlotGuide =
    inspectedSlots.find((s) => s.slot === selectedSlotNum) || inspectedSlots[0];
  const inspectedBackdrop =
    inspected?.backdropCss ||
    `linear-gradient(155deg, ${inspected?.palette?.[0] || '#0B1224'} 0%, ${
      inspected?.palette?.[1] || '#2563EB'
    } 100%)`;

  return (
    <div className="space-y-5">
      {/* Top Filter Row: Sector + Store Region (US / CN / JP / GB) + Refresh Live Listings */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center rounded-xl bg-slate-100 p-1">
          {(
            [
              {
                id: 'all',
                label:
                  locale === 'zh'
                    ? `全部模板 (${sectorCounts.all})`
                    : `All (${sectorCounts.all})`,
              },
              {
                id: 'game',
                label:
                  locale === 'zh'
                    ? `游戏 (${sectorCounts.game})`
                    : `Games (${sectorCounts.game})`,
              },
              {
                id: 'productivity',
                label:
                  locale === 'zh'
                    ? `AI 与效率 (${sectorCounts.productivity})`
                    : `AI & Pro (${sectorCounts.productivity})`,
              },
              {
                id: 'consumer',
                label:
                  locale === 'zh'
                    ? `消费与生活 (${sectorCounts.consumer})`
                    : `Consumer (${sectorCounts.consumer})`,
              },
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

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-xl bg-white border border-slate-200 p-0.5">
            <Globe className="w-3.5 h-3.5 text-slate-400 ml-2 mr-1" aria-hidden="true" />
            {(
              [
                { id: 'us', label: locale === 'zh' ? '美区 US' : 'US' },
                { id: 'cn', label: locale === 'zh' ? '国区 CN' : 'CN' },
                { id: 'jp', label: locale === 'zh' ? '日区 JP' : 'JP' },
                { id: 'gb', label: locale === 'zh' ? '英区 GB' : 'GB' },
              ] as const
            ).map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => onChangeStoreRegion(r.id)}
                className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold transition-colors ${
                  storeRegion === r.id
                    ? 'bg-[#0B0F19] text-white'
                    : 'text-slate-600 hover:text-[#0B0F19]'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={hydratingStore}
            onClick={onRefreshStoreListings}
            title={locale === 'zh' ? '刷新线上真实上架信息' : 'Refresh live store listings'}
            className="h-8 px-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${hydratingStore ? 'animate-spin text-[#2563EB]' : ''}`} />
            <span className="hidden sm:inline">
              {hydratingStore
                ? locale === 'zh'
                  ? '同步中...'
                  : 'Syncing...'
                : locale === 'zh'
                  ? '刷新实况'
                  : 'Refresh'}
            </span>
          </button>
        </div>
      </div>

      {/* Prominent Bar: Import ANY Real Published App from App Store / Google Play */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#2563EB]" />
            <span className="text-xs font-bold text-[#0B0F19]">
              {locale === 'zh'
                ? '抓取任意真实上架 App 作为模板（App Store / Google Play）'
                : 'Import Any Live Published App as a Template (App Store / Google Play)'}
            </span>
          </div>

          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setImportMode('store')}
              className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 ${
                importMode === 'store' ? 'bg-white text-[#0B0F19] shadow-xs' : 'text-slate-600'
              }`}
            >
              <Link2 className="w-3 h-3" />
              {locale === 'zh' ? '搜应用 / 贴链接' : 'Search / Store URL'}
            </button>
            <button
              type="button"
              onClick={() => setImportMode('image')}
              className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 ${
                importMode === 'image' ? 'bg-white text-[#0B0F19] shadow-xs' : 'text-slate-600'
              }`}
            >
              <ImagePlus className="w-3 h-3" />
              {locale === 'zh' ? '传截图提取' : 'Upload Screenshot'}
            </button>
          </div>
        </div>

        {importMode === 'store' ? (
          <div className="space-y-3">
            <form onSubmit={(e) => void handleSearchOrLookup(e)} className="flex flex-wrap gap-2">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={storeQuery}
                  onChange={(e) => setStoreQuery(e.target.value)}
                  placeholder={
                    locale === 'zh'
                      ? '输入应用名搜索（如 小红书 / Spotify / Royal Match）或粘贴 App Store / Google Play 链接'
                      : 'Search an app name (e.g. Spotify, Linear, Clash Royale) or paste App Store / Google Play URL'
                  }
                  className="w-full h-10 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <button
                type="submit"
                disabled={searchingStore || Boolean(importingStoreId) || !storeQuery.trim()}
                className="h-10 px-4 rounded-xl bg-[#0B0F19] hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                {searchingStore || importingStoreId ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Search className="w-3.5 h-3.5" />
                )}
                {parseStoreUrlOrId(storeQuery)
                  ? locale === 'zh'
                    ? '抓取该链接'
                    : 'Import URL'
                  : locale === 'zh'
                    ? '搜索商店'
                    : 'Search Store'}
              </button>
            </form>

            {storeError && (
              <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {storeError}
              </p>
            )}
            {storeNotice && (
              <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                {storeNotice}
              </p>
            )}

            {searchResults.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
                {searchResults.map((item) => (
                  <div
                    key={`${item.source}_${item.storeId}`}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col justify-between gap-2.5"
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="w-11 h-11 rounded-xl overflow-hidden border border-slate-200 bg-white shrink-0">
                        <SafeImage
                          src={item.iconUrl}
                          alt={item.trackName}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-[#0B0F19] truncate">
                          {item.trackName}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">{item.developer}</div>
                        <div className="text-[10px] font-mono text-slate-500 mt-0.5 flex items-center gap-1.5">
                          <span>{item.primaryGenre}</span>
                          {item.rating && (
                            <span className="inline-flex items-center gap-0.5 text-amber-600">
                              <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-500" />
                              {item.rating}
                            </span>
                          )}
                          <span>· {item.screenshots.length} 图</span>
                        </div>
                      </div>
                    </div>

                    {item.screenshots.length > 0 && (
                      <div className="grid grid-cols-3 gap-1">
                        {item.screenshots.slice(0, 3).map((shot, idx) => (
                          <div
                            key={shot}
                            className="aspect-[9/16] rounded-md overflow-hidden bg-slate-200 border border-slate-200"
                          >
                            <SafeImage
                              src={shot}
                              alt={`${item.trackName} screenshot ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={importingStoreId !== null}
                      onClick={() => void handleImportRealListing(item)}
                      className="w-full h-8 rounded-lg bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      {importingStoreId === item.storeId ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                      {locale === 'zh' ? '导入真实信息为模板' : 'Import as Live Template'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            <div className="md:col-span-4">
              <input
                type="text"
                value={sourceAppName}
                onChange={(e) => setSourceAppName(e.target.value)}
                placeholder={strings.extractInputPlaceholder}
                className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#2563EB]"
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
                className="w-full h-10 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 hover:border-[#2563EB] transition-colors px-3 flex items-center justify-center gap-2 text-xs font-medium text-slate-700"
              >
                {refPreview ? (
                  <>
                    <img
                      src={refPreview}
                      alt="Reference preview"
                      className="h-7 w-5 rounded object-cover border border-slate-200"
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
        )}
      </div>

      {/* Selected Real Published App Inspector */}
      {inspected && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
          {/* Real App Header */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-14 h-14 rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 shrink-0 shadow-xs">
                <SafeImage
                  src={inspectedListing?.iconUrl || inspected.previewUrl}
                  alt={inspectedListing?.trackName || inspected.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base sm:text-lg font-bold text-[#0B0F19] font-display truncate">
                    {inspectedListing?.trackName ||
                      (locale === 'en' && inspected.nameEn ? inspected.nameEn : inspected.name)}
                  </h3>
                  {inspectedListing && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-mono font-semibold text-emerald-700">
                      LIVE · {inspectedListing.source === 'app_store' ? 'App Store' : 'Google Play'}{' '}
                      {inspectedListing.country.toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                  <span>{inspectedListing?.developer || inspected.sourceAppName}</span>
                  <span>·</span>
                  <span>{inspectedListing?.primaryGenre || inspected.category}</span>
                  {inspectedListing?.rating && (
                    <>
                      <span>·</span>
                      <span className="inline-flex items-center gap-0.5 text-amber-600 font-medium">
                        <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                        {inspectedListing.rating}
                        {inspectedListing.ratingCount
                          ? ` (${formatRatingCount(inspectedListing.ratingCount)})`
                          : ''}
                      </span>
                    </>
                  )}
                  {inspectedListing?.version && (
                    <>
                      <span>·</span>
                      <span className="font-mono text-[11px]">v{inspectedListing.version}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {inspectedListing?.storeUrl && (
                <a
                  href={inspectedListing.storeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  {locale === 'zh' ? '商店原页' : 'Store Page'}
                </a>
              )}
              <button
                type="button"
                onClick={() => handleApplyTemplate(inspected)}
                className="h-9 px-4 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                {strings.useInStudio}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Real Published Screenshots Strip (Interactive 1..5 Selector) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[#0B0F19]">
                {locale === 'zh'
                  ? `逐张真实上架截图与复刻指导（点击第 1–5 张查看单图拆解）`
                  : `Per-Screenshot Live Teardown & Replication Guide (Click Slots 1–5)`}
              </span>
              <div className="flex items-center gap-2">
                {inspectedListing?.bundleId && (
                  <span className="font-mono text-[11px] text-slate-400 hidden sm:inline">
                    {inspectedListing.bundleId}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setShowAllSlots((v) => !v)}
                  className="h-7 px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1"
                >
                  <BookOpen className="w-3 h-3 text-[#2563EB]" />
                  {showAllSlots
                    ? locale === 'zh'
                      ? '切换单张聚焦'
                      : 'Single Slot View'
                    : locale === 'zh'
                      ? '展开全部 5 张指导'
                      : 'Expand All 5 Guides'}
                </button>
              </div>
            </div>

            {inspectedListing && inspectedListing.screenshots.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                {[1, 2, 3, 4, 5].map((num) => {
                  const slotNum = num as 1 | 2 | 3 | 4 | 5;
                  const shotUrl =
                    inspectedListing.screenshots[num - 1] ||
                    inspectedListing.screenshots[0];
                  const slotSpec = inspectedSlots.find((s) => s.slot === slotNum);
                  const isActiveSlot = !showAllSlots && selectedSlotNum === slotNum;
                  return (
                    <button
                      key={`${inspected.id}_shot_${num}`}
                      type="button"
                      onClick={() => {
                        setShowAllSlots(false);
                        setSelectedSlotNum(slotNum);
                      }}
                      className={`group text-left rounded-xl overflow-hidden border transition-all bg-slate-50 flex flex-col ${
                        isActiveSlot
                          ? 'border-[#2563EB] ring-2 ring-[#2563EB]/25'
                          : 'border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      <div className="relative aspect-[9/16] w-full bg-slate-900 overflow-hidden">
                        <SafeImage
                          src={shotUrl}
                          alt={`${inspectedListing.trackName} real screenshot ${num}`}
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                        <span
                          className={`absolute top-2 left-2 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                            isActiveSlot
                              ? 'bg-[#2563EB] text-white'
                              : 'bg-black/75 text-white'
                          }`}
                        >
                          0{num}
                        </span>
                      </div>
                      <div className="p-2 bg-white border-t border-slate-100">
                        <div className="text-[11px] font-bold text-[#0B0F19] truncate">
                          {slotSpec?.role[locale] || `Slot 0${num}`}
                        </div>
                        <div className="text-[10px] text-slate-500 truncate mt-0.5">
                          {slotSpec?.headlineFormula[locale] || ''}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                {inspectedSlots.map((slot) => (
                  <button
                    key={slot.slot}
                    type="button"
                    onClick={() => {
                      setShowAllSlots(false);
                      setSelectedSlotNum(slot.slot);
                    }}
                    className={`rounded-xl p-1 text-left transition-all ${
                      !showAllSlots && selectedSlotNum === slot.slot
                        ? 'ring-2 ring-[#2563EB]'
                        : ''
                    }`}
                  >
                    <SlotWireframeMini
                      framing={slot.framing}
                      backdropCss={inspectedBackdrop}
                      accentHex={inspected.palette[2] || '#2563EB'}
                      slotNum={slot.slot}
                      label={slot.headlineFormula[locale]}
                    />
                  </button>
                ))}
              </div>
            )}

            {/* Per-Screenshot Detailed Guide Card(s): Composition + Why This Works + How to Replicate */}
            {(showAllSlots ? inspectedSlots : activeSlotGuide ? [activeSlotGuide] : []).map(
              (slot) => (
                <div
                  key={`guide_${inspected.id}_${slot.slot}`}
                  className="rounded-xl border border-blue-200/80 bg-blue-50/40 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-[#2563EB] text-white text-[11px] font-mono font-bold">
                        Slot 0{slot.slot}
                      </span>
                      <span className="text-xs font-bold text-[#0B0F19]">
                        {slot.role[locale]}
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-[#2563EB] bg-white border border-blue-200 px-2.5 py-0.5 rounded-full">
                      {locale === 'zh' ? '标题公式：' : 'Headline: '}
                      {slot.headlineFormula[locale]}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div className="rounded-lg bg-white border border-slate-200/90 p-3 space-y-1">
                      <div className="text-[11px] font-bold text-[#0B0F19] inline-flex items-center gap-1.5">
                        <Compass className="w-3.5 h-3.5 text-[#2563EB]" />
                        {locale === 'zh' ? '构图与画面说明（怎么画）' : 'Composition Guide'}
                      </div>
                      <p className="text-slate-600 leading-relaxed">
                        {slot.compositionGuide?.[locale] || slot.whatItShows[locale]}
                      </p>
                    </div>

                    <div className="rounded-lg bg-white border border-slate-200/90 p-3 space-y-1">
                      <div className="text-[11px] font-bold text-[#0B0F19] inline-flex items-center gap-1.5">
                        <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                        {locale === 'zh' ? '为什么这样介绍（转化逻辑）' : 'Why This Converts'}
                      </div>
                      <p className="text-slate-600 leading-relaxed">
                        {slot.whyThisWorks?.[locale] || slot.whatItShows[locale]}
                      </p>
                    </div>

                    <div className="rounded-lg bg-white border border-slate-200/90 p-3 space-y-1">
                      <div className="text-[11px] font-bold text-[#0B0F19] inline-flex items-center gap-1.5">
                        <Wrench className="w-3.5 h-3.5 text-emerald-600" />
                        {locale === 'zh' ? '制作复刻指导（怎么套用）' : 'How to Replicate'}
                      </div>
                      <p className="text-slate-600 leading-relaxed">
                        {slot.replicationSteps?.[locale] || slot.whatItShows[locale]}
                      </p>
                    </div>
                  </div>
                </div>
              )
            )}
          </div>

          {/* Real Listing Copy + Why This Copy Works + Visual Recipe */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
            <div className="lg:col-span-7 rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-2.5">
              <div className="text-xs font-bold text-[#0B0F19]">
                {locale === 'zh' ? '真实上架介绍文案（原汁原味参考）' : 'Real Published Store Description'}
              </div>
              <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line line-clamp-5">
                {inspectedListing?.description || inspected.layoutNotes}
              </p>
              {inspected.copyStrategy && (
                <div className="pt-2.5 border-t border-slate-200/80 space-y-1.5 text-[11px]">
                  <div className="font-bold text-[#2563EB] inline-flex items-center gap-1">
                    <Lightbulb className="w-3.5 h-3.5" />
                    {locale === 'zh' ? '为什么他这样写商店文案？' : 'Why This Store Copy Works'}
                  </div>
                  <p className="text-slate-700 leading-relaxed">
                    <span className="font-semibold text-[#0B0F19]">
                      {locale === 'zh' ? '标题公式：' : 'Title: '}
                    </span>
                    {inspected.copyStrategy.titleFormula[locale]}
                  </p>
                  <p className="text-slate-700 leading-relaxed">
                    <span className="font-semibold text-[#0B0F19]">
                      {locale === 'zh' ? '前三行策略：' : 'Opening 3 Lines: '}
                    </span>
                    {inspected.copyStrategy.firstThreeLinesStrategy[locale]}
                  </p>
                  <p className="text-slate-600 leading-relaxed">
                    {inspected.copyStrategy.whyThisCopyWorks[locale]}
                  </p>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#0B0F19] inline-flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-[#2563EB]" />
                  {locale === 'zh' ? '整体视觉与色板配方' : 'Visual & Palette Recipe'}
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
              <p className="text-xs text-slate-600 leading-relaxed">
                {inspected.compositionSpec?.[locale] || inspected.layoutNotes}
              </p>
              <div className="pt-2 border-t border-slate-200/70 flex items-start gap-1.5 text-[11px] text-slate-500">
                <Layers className="w-3.5 h-3.5 text-[#2563EB] shrink-0 mt-0.5" />
                <span>{inspected.typographyStyle}</span>
              </div>
              {inspectedListing?.releaseNotes && (
                <div className="pt-2 border-t border-slate-200/70">
                  <div className="text-[11px] font-semibold text-slate-500 mb-0.5">
                    {locale === 'zh' ? '最近版本更新日志' : "Latest What's New"}
                  </div>
                  <p className="text-[11px] text-slate-600 line-clamp-2">
                    {inspectedListing.releaseNotes}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Library Instant Search Bar + Count */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={libraryFilter}
            onChange={(e) => setLibraryFilter(e.target.value)}
            placeholder={
              locale === 'zh'
                ? `在 ${templates.length} 款真实上架模板中按名称 / 开发者 / 品类筛选...`
                : `Filter ${templates.length} live store templates by name, developer, or genre...`
            }
            className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-[#2563EB]"
          />
        </div>
        <span className="text-xs font-mono text-slate-500">
          {locale === 'zh'
            ? `已展示 ${pagedTemplates.length} / ${visibleTemplates.length} 款真实模板`
            : `Showing ${pagedTemplates.length} of ${visibleTemplates.length} live templates`}
        </span>
      </div>

      {/* Real Published Template Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {pagedTemplates.map((tpl) => {
          const isInspected = inspected?.id === tpl.id;
          const isApplied = project.selectedTemplateId === tpl.id;
          const realShots = tpl.realListing?.screenshots || [];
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
              {/* 3-Up Real Store Screenshots Strip (falls back to wireframe only if offline) */}
              <div className="grid grid-cols-3 gap-1.5 relative">
                {realShots.length > 0 ? (
                  realShots.slice(0, 3).map((shotUrl, idx) => (
                    <div
                      key={shotUrl}
                      className="aspect-[9/16] rounded-lg overflow-hidden bg-slate-900 border border-slate-200"
                    >
                      <SafeImage
                        src={shotUrl}
                        alt={`${tpl.realListing?.trackName || tpl.name} ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ))
                ) : tpl.slotBlueprints && tpl.slotBlueprints.length > 0 ? (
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
                <div className="flex items-center gap-2 min-w-0">
                  {tpl.realListing?.iconUrl && (
                    <div className="w-8 h-8 rounded-lg overflow-hidden border border-slate-200 shrink-0 bg-slate-100">
                      <SafeImage
                        src={tpl.realListing.iconUrl}
                        alt={tpl.realListing.trackName}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#0B0F19] truncate">
                      {tpl.realListing?.trackName ||
                        (locale === 'en' && tpl.nameEn ? tpl.nameEn : tpl.name)}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {tpl.realListing
                        ? `${tpl.realListing.developer} · ${tpl.realListing.country.toUpperCase()}${
                            tpl.realListing.rating ? ` · ★${tpl.realListing.rating}` : ''
                          }`
                        : tpl.storeRank?.[locale] || tpl.sourceAppName}
                    </div>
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

      {visibleLimit < visibleTemplates.length && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={() => setVisibleLimit((n) => n + 24)}
            className="h-10 px-6 rounded-xl bg-white border border-slate-200 hover:border-[#2563EB] hover:text-[#2563EB] text-xs font-semibold text-[#0B0F19] transition-colors"
          >
            {locale === 'zh'
              ? `加载更多真实模板（剩余 ${visibleTemplates.length - visibleLimit} 款）`
              : `Load More Live Templates (${visibleTemplates.length - visibleLimit} remaining)`}
          </button>
        </div>
      )}
    </div>
  );
};
