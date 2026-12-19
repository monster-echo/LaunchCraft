import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  FolderGit2,
  ImagePlus,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { ListingProject } from '../types/storeListing';
import type { Locale, StudioStrings } from '../i18n/dictionary';
import { SafeImage } from './SafeImage';

interface SourceIntakeViewProps {
  project: ListingProject;
  projects: ListingProject[];
  locale: Locale;
  strings: StudioStrings['intake'];
  onSelectProject: (id: string) => void;
  onCreateBlankProject: () => void;
  onUpdateProject: (updater: (prev: ListingProject) => ListingProject) => void;
  onGoToStudio: () => void;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

export const SourceIntakeView: React.FC<SourceIntakeViewProps> = ({
  project,
  projects,
  locale,
  strings,
  onSelectProject,
  onCreateBlankProject,
  onUpdateProject,
  onGoToStudio,
}) => {
  const [repoInput, setRepoInput] = useState(project.repoUrl);
  const [appIdea, setAppIdea] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setRepoInput(project.repoUrl);
    setErrorMsg('');
    setStatusMsg('');
  }, [project.id, project.repoUrl]);

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setErrorMsg('');
    const picked = Array.from(files).slice(0, 6);
    try {
      const urls = await Promise.all(picked.map(readFileAsDataUrl));
      onUpdateProject((prev) => ({
        ...prev,
        uploadedRawScreenshots: [...prev.uploadedRawScreenshots, ...urls].slice(0, 6),
        updatedAtIso: new Date().toISOString(),
      }));
    } catch {
      setErrorMsg(
        locale === 'zh'
          ? '无法读取该图片，请上传 PNG / JPG / WebP 文件。'
          : 'Could not read image. Please upload PNG, JPG, or WebP.'
      );
    }
  };

  const handleAnalyze = async () => {
    setErrorMsg('');
    setStatusMsg('');
    setAnalyzing(true);
    try {
      const uploadedDataUrls = project.uploadedRawScreenshots.filter((u) =>
        u.startsWith('data:image/')
      );
      const resp = await fetch('/api/github/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repoUrl: repoInput.trim(),
          appIdea: appIdea.trim(),
          screenshots: uploadedDataUrls,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Analysis failed');
      }

      const a = data.analysis;
      const discovered: string[] = Array.isArray(data.discoveredImages)
        ? data.discoveredImages
        : [];
      const slotHeadlines: { headline: string; subline: string }[] = Array.isArray(
        a.slotHeadlines
      )
        ? a.slotHeadlines
        : [];

      onUpdateProject((prev) => {
        const mergedRaw = [
          ...prev.uploadedRawScreenshots,
          ...discovered.filter((u) => !prev.uploadedRawScreenshots.includes(u)),
        ].slice(0, 6);

        const applyHeadlines = (
          slots: ListingProject['apple']['screenshots'],
          fallbackImg?: string
        ) =>
          slots.map((slot, idx) => ({
            ...slot,
            headline: slotHeadlines[idx]?.headline || slot.headline,
            subline: slotHeadlines[idx]?.subline || slot.subline,
            imageUrl:
              discovered[idx] ||
              uploadedDataUrls[idx] ||
              fallbackImg ||
              slot.imageUrl,
          }));

        return {
          ...prev,
          name: a.name || prev.name,
          slug: a.slug || prev.slug,
          repoUrl: repoInput.trim(),
          productType: a.productType === 'app' ? 'app' : 'game',
          visualTrack:
            a.visualTrack === 'app_editorial' ? 'app_editorial' : 'game_popout',
          selectedTemplateId:
            a.visualTrack === 'app_editorial'
              ? 'tpl_editorial_glass'
              : 'tpl_game_popout_vfx',
          mcpPackageId: `pkg-${(a.slug || prev.slug).slice(0, 32)}`,
          sellingPoints:
            Array.isArray(a.sellingPoints) && a.sellingPoints.length > 0
              ? a.sellingPoints.slice(0, 5)
              : prev.sellingPoints,
          uploadedRawScreenshots: mergedRaw,
          apple: {
            ...prev.apple,
            title: a.apple?.title || prev.apple.title,
            subtitle: a.apple?.subtitle || prev.apple.subtitle,
            promotionalText: a.apple?.promotionalText || prev.apple.promotionalText,
            keywords: a.apple?.keywords || prev.apple.keywords,
            description: a.apple?.description || prev.apple.description,
            whatsNew: a.apple?.whatsNew || prev.apple.whatsNew,
            category: a.apple?.category || prev.apple.category,
            screenshots: applyHeadlines(prev.apple.screenshots),
          },
          googlePlay: {
            ...prev.googlePlay,
            title: a.googlePlay?.title || prev.googlePlay.title,
            shortDescription:
              a.googlePlay?.shortDescription || prev.googlePlay.shortDescription,
            fullDescription:
              a.googlePlay?.fullDescription || prev.googlePlay.fullDescription,
            whatsNew: a.googlePlay?.whatsNew || prev.googlePlay.whatsNew,
            category: a.googlePlay?.category || prev.googlePlay.category,
            screenshots: applyHeadlines(prev.googlePlay.screenshots),
          },
          harmonyOs: {
            ...prev.harmonyOs,
            appName: a.harmonyOs?.appName || prev.harmonyOs.appName,
            briefIntro: (a.harmonyOs?.briefIntro || prev.harmonyOs.briefIntro).slice(
              0,
              17
            ),
            fullDescription:
              a.harmonyOs?.fullDescription || prev.harmonyOs.fullDescription,
            whatsNew: a.harmonyOs?.whatsNew || prev.harmonyOs.whatsNew,
            screenshots: applyHeadlines(prev.harmonyOs.screenshots),
          },
          updatedAtIso: new Date().toISOString(),
        };
      });

      setStatusMsg(
        locale === 'zh'
          ? `已完成三端元数据提取（${a.name}），可立即进入视觉画布。`
          : `Extracted 3-platform kit for ${a.name}. Ready in Visual Studio.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Analysis failed');
    } finally {
      setAnalyzing(false);
    }
  };

  const appleHero = project.apple.screenshots[0]?.imageUrl;
  const playFeature = project.googlePlay.featureGraphicUrl;
  const harmonyHero = project.harmonyOs.screenshots[1]?.imageUrl || project.harmonyOs.screenshots[0]?.imageUrl;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center py-2 sm:py-4">
      {/* Left 5 Columns: Single-Responsibility Focused Intake */}
      <div className="lg:col-span-5 space-y-6 animate-fade-up">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--lc-light-text-muted)]">
              {strings.eyebrow}
            </span>
            <div className="flex items-center gap-2">
              <select
                aria-label="Project Switcher"
                value={project.id}
                onChange={(e) => {
                  onSelectProject(e.target.value);
                  const found = projects.find((p) => p.id === e.target.value);
                  if (found) setRepoInput(found.repoUrl);
                }}
                className="h-8 px-2.5 text-xs font-medium bg-[var(--lc-light-surface)] border border-[var(--lc-light-border)] rounded-lg text-[var(--lc-light-text)] focus:outline-none focus:border-[var(--lc-accent)] transition-colors"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={onCreateBlankProject}
                className="h-8 px-2.5 text-xs font-medium bg-[var(--lc-light-surface)] border border-[var(--lc-light-border)] rounded-lg text-[var(--lc-light-text)] hover:bg-[var(--lc-light-surface-subtle)] hover:border-[var(--lc-light-border-strong)] transition-colors inline-flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                {strings.newProject}
              </button>
            </div>
          </div>

          <h1 className="text-3xl sm:text-[40px] font-bold tracking-tight text-[var(--lc-light-text)] leading-[1.12] font-display">
            {strings.headline}
          </h1>
        </div>

        {/* Clean Single-Purpose Intake Surface */}
        <div className="bg-[var(--lc-light-surface)] rounded-2xl border border-[var(--lc-light-border)] p-5 space-y-4">
          <div className="relative">
            <FolderGit2
              className="w-4 h-4 text-[var(--lc-light-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="url"
              value={repoInput}
              onChange={(e) => setRepoInput(e.target.value)}
              placeholder={strings.repoPlaceholder}
              className="w-full h-11 pl-10 pr-3.5 text-sm bg-[var(--lc-light-bg)] border border-[var(--lc-light-border)] rounded-xl text-[var(--lc-light-text)] placeholder:text-[var(--lc-light-text-muted)] focus:bg-[var(--lc-light-surface)] focus:outline-none focus:border-[var(--lc-accent)] transition-colors"
            />
          </div>

          <input
            type="text"
            value={appIdea}
            onChange={(e) => setAppIdea(e.target.value)}
            placeholder={strings.ideaPlaceholder}
            className="w-full h-10 px-3.5 text-sm bg-[var(--lc-light-bg)] border border-[var(--lc-light-border)] rounded-xl text-[var(--lc-light-text)] placeholder:text-[var(--lc-light-text-muted)] focus:bg-[var(--lc-light-surface)] focus:outline-none focus:border-[var(--lc-accent)] transition-colors"
          />

          {/* Compact Visual Dropzone + Thumbnail Filmstrip */}
          <div className="space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              className="hidden"
              onChange={(e) => void handleUploadFiles(e.target.files)}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-4 px-4 rounded-xl border border-dashed border-[var(--lc-light-border-strong)] bg-[var(--lc-light-bg)] hover:bg-[var(--lc-light-surface-subtle)] hover:border-[var(--lc-accent)] transition-colors flex items-center justify-center gap-2.5 text-xs font-medium text-[var(--lc-light-text)]"
            >
              <ImagePlus className="w-4 h-4 text-[var(--lc-light-text)]" aria-hidden="true" />
              <span>{strings.uploadTitle}</span>
              <span className="font-mono text-[var(--lc-light-text-muted)] tabular-nums">
                ({project.uploadedRawScreenshots.length}/6)
              </span>
            </button>

            {project.uploadedRawScreenshots.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {project.uploadedRawScreenshots.map((src, idx) => (
                  <div
                    key={`${src.slice(0, 24)}_${idx}`}
                    className="relative group w-12 h-20 rounded-lg overflow-hidden border border-[var(--lc-light-border)] bg-[var(--lc-light-surface-subtle)] shrink-0"
                  >
                    <SafeImage
                      src={src}
                      alt={`Raw screen ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      aria-label="Remove screenshot"
                      onClick={() =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          uploadedRawScreenshots: prev.uploadedRawScreenshots.filter(
                            (_, i) => i !== idx
                          ),
                        }))
                      }
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-[var(--lc-dark-bg)]/80 text-[var(--lc-dark-text)] opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-2.5 rounded-lg bg-[var(--lc-light-surface-subtle)] border border-[var(--lc-light-border-strong)] text-xs text-[var(--lc-light-text)] flex items-center gap-2"
            >
              <span
                className="w-1.5 h-1.5 rounded-full bg-[var(--lc-status-err)] shrink-0"
                aria-hidden="true"
              />
              <span>{errorMsg}</span>
            </div>
          )}

          {statusMsg && (
            <div className="p-2.5 rounded-lg bg-[var(--lc-light-surface-subtle)] border border-[var(--lc-light-border)] text-xs text-[var(--lc-light-text)] flex items-center gap-2">
              <span
                className="w-1.5 h-1.5 rounded-full bg-[var(--lc-status-ok)] shrink-0"
                aria-hidden="true"
              />
              <span>{statusMsg}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={analyzing}
              onClick={handleAnalyze}
              className="flex-1 h-11 px-4 rounded-xl bg-[var(--lc-accent)] hover:bg-[var(--lc-dark-surface-hover)] disabled:opacity-60 text-[var(--lc-accent-contrast)] text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2"
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  {strings.analyzingCta}
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  {strings.analyzeCta}
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onGoToStudio}
              className="h-11 px-4 rounded-xl bg-[var(--lc-light-surface)] border border-[var(--lc-light-border-strong)] hover:bg-[var(--lc-light-surface-subtle)] text-[var(--lc-light-text)] text-sm font-medium transition-colors inline-flex items-center gap-1.5 shrink-0"
            >
              {strings.openStudio}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Right 7 Columns: Matte Architectural Dark Stage (Motion > Image > Icon > Text) */}
      <div className="lg:col-span-7">
        <div
          onClick={onGoToStudio}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onGoToStudio();
            }
          }}
          className="relative rounded-3xl border border-[var(--lc-dark-border)] bg-[var(--lc-dark-bg)] p-6 sm:p-8 overflow-hidden cursor-pointer group min-h-[470px] flex flex-col justify-between transition-colors hover:border-[var(--lc-dark-border-strong)]"
        >
          {/* Subtle monochrome architectural scanline motion */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-28 animate-scan-sweep"
            style={{
              background:
                'linear-gradient(to bottom, color-mix(in srgb, var(--lc-dark-text) 4%, transparent), transparent)',
            }}
          />

          {/* Top Bar inside Stage: App Icon + Title + Interactive Arrow */}
          <div className="relative z-10 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-[12px] overflow-hidden border border-[var(--lc-dark-border-strong)] shrink-0 bg-[var(--lc-dark-surface)]">
                <SafeImage
                  src={project.apple.iconUrl}
                  alt={project.apple.title}
                  className="w-full h-full object-cover"
                />
              </div>
              <div>
                <div className="text-sm font-bold text-[var(--lc-dark-text)] leading-tight">
                  {project.apple.title}
                </div>
                <div className="text-xs text-[var(--lc-dark-text-muted)] mt-0.5">
                  {project.apple.subtitle}
                </div>
              </div>
            </div>
            <span
              aria-hidden="true"
              className="w-9 h-9 rounded-full bg-[var(--lc-dark-surface)] group-hover:bg-[var(--lc-dark-surface-hover)] border border-[var(--lc-dark-border)] text-[var(--lc-dark-text)] inline-flex items-center justify-center transition-colors"
            >
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </div>

          {/* Animated Floating 3-Platform Composition */}
          <div className="relative z-10 grid grid-cols-12 gap-4 items-end mt-6">
            {/* Apple 6.3" Dynamic Island Frame (Floating) */}
            <div className="col-span-5 animate-float-slow">
              <div className="relative rounded-[22px] overflow-hidden border border-[var(--lc-dark-border-strong)] bg-[var(--lc-dark-surface)] aspect-[9/16]">
                <div className="absolute top-2 left-1/2 -translate-x-1/2 z-10 w-14 h-3.5 rounded-full bg-[var(--lc-dark-bg)]/90" />
                <SafeImage
                  src={appleHero}
                  alt="Apple 6.3 preview"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-[var(--lc-dark-bg)]/85 via-[var(--lc-dark-bg)]/35 to-transparent">
                  <div className="text-xs font-bold text-[var(--lc-dark-text)] leading-tight line-clamp-1">
                    {project.apple.screenshots[0]?.headline}
                  </div>
                  <div className="text-[10px] text-[var(--lc-dark-text-muted)] font-mono mt-0.5">
                    {strings.stageApple}
                  </div>
                </div>
              </div>
            </div>

            {/* Right Stack: Google Play 1024x500 Feature Graphic + HarmonyOS Card */}
            <div className="col-span-7 space-y-4">
              {/* Google Play 1024x500 Feature Graphic */}
              <div className="animate-float-delayed rounded-2xl overflow-hidden border border-[var(--lc-dark-border-strong)] bg-[var(--lc-dark-surface)] relative aspect-[1024/500]">
                <SafeImage
                  src={playFeature}
                  alt="Google Play Feature Graphic"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="w-9 h-9 rounded-full bg-[var(--lc-dark-bg)]/60 border border-[var(--lc-dark-border-strong)] backdrop-blur-sm flex items-center justify-center text-[var(--lc-dark-text)] text-xs pl-0.5">
                    ▶
                  </div>
                </div>
                <div className="absolute inset-x-0 bottom-0 px-3 py-1.5 bg-gradient-to-t from-[var(--lc-dark-bg)]/80 to-transparent flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[var(--lc-dark-text)]">
                    Google Play
                  </span>
                  <span className="text-[10px] font-mono text-[var(--lc-dark-text-muted)]">
                    {strings.stagePlay}
                  </span>
                </div>
              </div>

              {/* HarmonyOS AppGallery + Interactive Studio Cue */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl overflow-hidden border border-[var(--lc-dark-border)] bg-[var(--lc-dark-surface)] relative aspect-[4/3]">
                  <SafeImage
                    src={harmonyHero}
                    alt="HarmonyOS AppGallery preview"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 px-2.5 py-1.5 bg-gradient-to-t from-[var(--lc-dark-bg)]/85 to-transparent">
                    <div className="text-[11px] font-semibold text-[var(--lc-dark-text)] truncate">
                      {project.harmonyOs.appName}
                    </div>
                    <div className="text-[10px] font-mono text-[var(--lc-dark-text-muted)] truncate">
                      {strings.stageHarmony}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--lc-dark-border)] bg-[var(--lc-dark-surface)] p-3 flex flex-col justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--lc-dark-text)]">
                    <Sparkles className="w-3.5 h-3.5 text-[var(--lc-dark-text-muted)]" aria-hidden="true" />
                    <span>Gemini + Banana 3</span>
                  </div>
                  <div className="space-y-1.5 mt-2">
                    <div className="h-1 w-4/5 rounded-full bg-[var(--lc-dark-border)] overflow-hidden">
                      <div className="h-full w-3/4 bg-[var(--lc-dark-text)] rounded-full" />
                    </div>
                    <div className="text-[11px] text-[var(--lc-dark-text-muted)] leading-snug">
                      {locale === 'zh'
                        ? '点击画布进入 Gemini 对话改图'
                        : 'Click to edit frames with Gemini chat'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
