import React, { useState } from 'react';
import { ArrowRight, FolderGit2, Loader2, Plus } from 'lucide-react';
import { setSources } from '../utils/projectDraft';
import { accountFetch, readJsonResponseSafe } from '../lib/apiClient';
import { ImagePicker } from './ProjectDialog';
import type { ListingProject } from '../types/storeListing';
import type { Locale, StudioStrings } from '../i18n/dictionary';

interface SourceIntakeViewProps {
  project: ListingProject;
  sample?: boolean;
  projects: ListingProject[];
  locale: Locale;
  strings: StudioStrings['intake'];
  onDeleteProject?: () => void;
  onSelectProject: (id: string) => void;
  onCreateBlankProject: () => void;
  onUpdateProject: (updater: (prev: ListingProject) => ListingProject) => void;
  onGoToStudio: () => void;
}

export const SourceIntakeView: React.FC<SourceIntakeViewProps> = ({
  project,
  sample,
  projects,
  locale,
  strings,
  onSelectProject,
  onDeleteProject,
  onCreateBlankProject,
  onUpdateProject,
  onGoToStudio,
}) => {
  const [repoInput, setRepoInput] = useState(project.repoUrl);
  const [appIdea, setAppIdea] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [reading, setReading] = useState(false);
  const zh = locale === 'zh';
  const busy = analyzing || reading;
  const canAnalyze = Boolean(
    repoInput.trim() ||
    appIdea.trim() ||
    project.uploadedRawScreenshots.some((src) => src.startsWith('data:image/'))
  );

  const handleAnalyze = async () => {
    if (!canAnalyze || busy) return;
    if (
      (project.apple.description ||
        project.googlePlay.fullDescription ||
        project.harmonyOs.fullDescription) &&
      !confirm(
        zh
          ? '重新分析将覆盖已有的商店文案。继续吗？'
          : 'Replace the existing store copy with a new draft?'
      )
    )
      return;
    setErrorMsg('');
    setStatusMsg('');
    setAnalyzing(true);
    try {
      const uploadedDataUrls = project.uploadedRawScreenshots.filter((u) => u.startsWith('data:image/'));
      const resp = await accountFetch('/api/github/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repoUrl: repoInput.trim(),
          appIdea: appIdea.trim(),
          screenshots: uploadedDataUrls,
        }),
      });
      const { data, fallbackError } = await readJsonResponseSafe<any>(resp, locale);
      if (resp.status === 401) {
        throw new Error(
          zh ? '请先登录后再使用智能分析功能。' : 'Please sign in first to run AI analysis.'
        );
      }
      if (!resp.ok) {
        throw new Error(data.error || fallbackError || 'Analysis failed');
      }

      const a = data.analysis;
      const discovered: string[] = Array.isArray(data.discoveredImages) ? data.discoveredImages : [];
      const slotHeadlines: { headline: string; subline: string }[] = Array.isArray(a.slotHeadlines)
        ? a.slotHeadlines
        : [];

      onUpdateProject((prev) => {
        const mergedRaw = [
          ...prev.uploadedRawScreenshots,
          ...discovered.filter((u) => !prev.uploadedRawScreenshots.includes(u)),
        ].slice(0, Math.max(5, prev.uploadedRawScreenshots.length));

        const applyHeadlines = (slots: ListingProject['apple']['screenshots']) =>
          slots.map((slot, idx) => ({
            ...slot,
            headline: slotHeadlines[idx]?.headline || slot.headline,
            subline: slotHeadlines[idx]?.subline || slot.subline,
            imageUrl: slot.imageUrl || mergedRaw[idx] || '',
          }));

        return {
          ...prev,
          name: a.name || prev.name,
          slug: a.slug || prev.slug,
          repoUrl: repoInput.trim(),
          productType: a.productType === 'app' ? 'app' : 'game',
          visualTrack: a.visualTrack === 'app_editorial' ? 'app_editorial' : 'game_popout',
          selectedTemplateId: prev.selectedTemplateId,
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
            shortDescription: a.googlePlay?.shortDescription || prev.googlePlay.shortDescription,
            fullDescription: a.googlePlay?.fullDescription || prev.googlePlay.fullDescription,
            whatsNew: a.googlePlay?.whatsNew || prev.googlePlay.whatsNew,
            category: a.googlePlay?.category || prev.googlePlay.category,
            screenshots: applyHeadlines(prev.googlePlay.screenshots),
          },
          harmonyOs: {
            ...prev.harmonyOs,
            appName: a.harmonyOs?.appName || prev.harmonyOs.appName,
            briefIntro: (a.harmonyOs?.briefIntro || prev.harmonyOs.briefIntro).slice(0, 17),
            fullDescription: a.harmonyOs?.fullDescription || prev.harmonyOs.fullDescription,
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
      const serverMsg = err instanceof Error ? err.message.trim() : '';
      setErrorMsg(
        serverMsg ||
          (zh
            ? '暂时无法生成文案。请检查仓库地址或素材后重试，也可以直接进入工作台编辑。'
            : 'Could not create a draft. Check the repository or images and retry, or open the studio to edit manually.')
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const inputClass =
    'mt-1.5 block w-full rounded-xl border border-[var(--lc-studio-border)] bg-[var(--lc-studio-bg)] px-3.5 py-3 text-sm text-[var(--lc-studio-ink)] placeholder:text-[var(--lc-studio-muted)] focus:border-[var(--lc-accent)] focus:bg-[var(--lc-studio-surface)] focus:outline-none transition-colors';
  return (
    <div className="mx-auto max-w-[820px] space-y-6 animate-fade-up">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="lc-page-title">{zh ? '导入资料' : 'Import sources'}</h1>
          <p className="lc-page-desc">
            {zh
              ? '用 GitHub 仓库、产品说明或截图生成商店文案。'
              : 'Draft store copy from a GitHub repository, product notes, or screenshots.'}
          </p>
        </div>
        {!sample && (
          <div className="flex items-center gap-2">
            <select
              disabled={busy}
              aria-label={zh ? '切换项目' : 'Switch project'}
              value={project.id}
              onChange={(e) => onSelectProject(e.target.value)}
              className="h-9 max-w-[170px] rounded-full border border-[var(--lc-studio-border)] bg-[var(--lc-studio-surface)] px-3.5 text-xs font-medium text-[var(--lc-studio-ink)] focus:outline-none"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button
              disabled={busy}
              className="h-9 px-4 rounded-full border border-[var(--lc-studio-border-strong)] bg-[var(--lc-studio-surface)] hover:border-[var(--lc-accent)] hover:text-[var(--lc-accent)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              onClick={onCreateBlankProject}
            >
              <Plus size={15} />
              {strings.newProject}
            </button>
          </div>
        )}
      </header>
      {sample ? (
        <section className="rounded-[26px] border border-[var(--lc-studio-border)] bg-[var(--lc-studio-surface)] px-6 py-14 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[var(--lc-accent-subtle-bg)] text-[var(--lc-accent)]">
            <FolderGit2 size={26} />
          </span>
          <h2 className="mt-5 text-lg font-semibold tracking-tight text-[var(--lc-studio-ink)]">
            {zh ? '从资料生成文案' : 'Draft from your sources'}
          </h2>
          <p className="mx-auto mt-2 max-w-[420px] text-sm leading-relaxed text-[var(--lc-studio-muted)]">
            {zh
              ? '当前是示例项目。新建项目后，可以用公开仓库或产品说明生成商店文案。'
              : 'This is a sample. Start a project to draft a listing from a repository or product notes.'}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={onCreateBlankProject}
              className="h-10 px-5 rounded-full bg-[var(--lc-accent)] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#0f50e0] transition-colors"
            >
              <Plus size={15} />
              {strings.newProject}
            </button>
            <button
              type="button"
              onClick={onGoToStudio}
              className="h-10 px-5 rounded-full border border-[var(--lc-studio-border-strong)] bg-[var(--lc-studio-surface)] text-[var(--lc-studio-ink)] text-xs font-semibold inline-flex items-center gap-1.5 hover:border-[var(--lc-accent)] hover:text-[var(--lc-accent)] transition-colors"
            >
              {zh ? '直接制作宣传图' : 'Upload screenshots for artwork'}
              <ArrowRight size={15} />
            </button>
          </div>
        </section>
      ) : (
        <>
          <section className="space-y-4 rounded-[26px] border border-[var(--lc-studio-border)] bg-[var(--lc-studio-surface)] p-5 sm:p-7">
            <label className="block text-sm font-medium text-[var(--lc-studio-ink)]">
              {zh ? '公开仓库' : 'Public repository'}
              <input
                type="url"
                value={repoInput}
                disabled={busy}
                placeholder={strings.repoPlaceholder}
                className={inputClass}
                onChange={(e) => setRepoInput(e.target.value)}
              />
            </label>
            <label className="block text-sm font-medium text-[var(--lc-studio-ink)]">
              {zh ? '产品说明' : 'Product notes'}
              <textarea
                rows={3}
                value={appIdea}
                disabled={busy}
                placeholder={strings.ideaPlaceholder}
                className={`${inputClass} resize-y`}
                onChange={(e) => setAppIdea(e.target.value)}
              />
            </label>
            <p className="text-[11px] leading-relaxed text-[var(--lc-studio-muted)]">
              {zh
                ? '生成时会把上述内容发送到服务端分析。'
                : 'Starting a draft sends these materials to the server for analysis.'}
            </p>
            {errorMsg && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-[var(--lc-status-err)]"
              >
                {errorMsg}
              </p>
            )}
            {statusMsg && (
              <p
                role="status"
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs leading-relaxed text-[var(--lc-status-ok)]"
              >
                {statusMsg}
              </p>
            )}
            <button
              disabled={busy || !canAnalyze}
              onClick={handleAnalyze}
              className="h-10 px-5 rounded-full bg-[var(--lc-accent)] text-white text-xs font-semibold inline-flex items-center gap-2 hover:bg-[#0f50e0] transition-colors"
            >
              {analyzing && <Loader2 className="animate-spin" size={16} />}
              {analyzing ? strings.analyzingCta : strings.analyzeCta}
            </button>
          </section>
          <details className="rounded-[26px] border border-[var(--lc-studio-border)] bg-[var(--lc-studio-surface)] p-5">
            <summary className="cursor-pointer text-sm font-medium text-[var(--lc-studio-ink)]">
              {zh ? '管理原始截图' : 'Manage source screenshots'} ·{' '}
              {project.uploadedRawScreenshots.length}
            </summary>
            <p className="my-3 text-sm text-[var(--lc-studio-muted)]">
              {zh
                ? '更新原图会保留已单独编辑的图片。'
                : 'Edited artwork stays in place when sources change.'}
            </p>
            <ImagePicker
              zh={zh}
              busy={busy}
              setBusy={setReading}
              images={project.uploadedRawScreenshots}
              onChange={(images) => onUpdateProject((prev) => setSources(prev, images))}
            />
          </details>
          <button
            className="inline-flex items-center gap-2 text-[var(--lc-accent)] text-sm font-semibold"
            disabled={busy}
            onClick={onGoToStudio}
          >
            {zh ? '继续制作宣传图' : 'Continue to artwork'}
            <ArrowRight size={16} />
          </button>
        </>
      )}
      {onDeleteProject && (
        <div className="md:hidden pt-2">
          <button
            disabled={busy}
            onClick={onDeleteProject}
            className="text-sm text-[var(--lc-status-err)]"
          >
            {zh ? '删除当前项目' : 'Delete this project'}
          </button>
        </div>
      )}
    </div>
  );
};
