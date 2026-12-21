import React, { useState } from 'react';
import { ArrowRight, FolderGit2, Loader2, Plus } from 'lucide-react';
import { setSources } from '../utils/projectDraft';
import { accountFetch } from '../lib/apiClient';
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
      const data = await resp.json();
      if (resp.status === 401) {
        throw new Error(
          zh ? '请先登录后再使用智能分析功能。' : 'Please sign in first to run AI analysis.'
        );
      }
      if (!resp.ok) {
        throw new Error(data.error || 'Analysis failed');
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
      setErrorMsg(
        zh
          ? '暂时无法生成文案。请检查仓库地址或素材后重试，也可以直接进入工作台编辑。'
          : 'Could not create a draft. Check the repository or images and retry, or open the studio to edit manually.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const inputClass = 'w-full block mt-2 border border-slate-200 rounded-lg p-3 text-sm bg-slate-50';
  return (
    <div className="max-w-[740px] mx-auto sm:py-6 animate-fade-up space-y-6">
      <div className="flex flex-wrap gap-3 justify-between items-center">
        <select
          disabled={busy}
          aria-label={zh ? '切换项目' : 'Switch project'}
          value={project.id}
          onChange={(e) => onSelectProject(e.target.value)}
          className="max-w-[60%] text-lg font-semibold bg-transparent py-2 truncate"
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <button
          disabled={busy}
          className="flex gap-2 items-center text-sm"
          onClick={onCreateBlankProject}
        >
          <Plus size={16} />
          {strings.newProject}
        </button>
      </div>
      {sample ? (
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <p>
            {zh
              ? '当前是示例项目。新建项目后，可以用公开仓库或产品介绍生成商店文案。'
              : 'This is a sample. Start a project to draft a listing from a repository or product notes.'}
          </p>
          <button onClick={onGoToStudio} className="text-blue-600 font-semibold text-sm">
            {zh ? '只制作宣传图，直接上传截图' : 'Upload screenshots for artwork'}
          </button>
        </section>
      ) : (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 space-y-4">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <FolderGit2 size={18} />
              {zh ? '从项目资料生成文案' : 'Draft a listing from your project'}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {zh
                ? '使用 GitHub 仓库、产品说明或截图生成初稿。开始时，相关内容将发送到服务端分析。'
                : 'Use a GitHub repository, product notes or uploaded images. Generating a draft sends these materials to the server for analysis.'}
            </p>
            <label className="block text-sm">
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
            <label className="block text-sm">
              {zh ? '产品说明' : 'Product notes'}
              <textarea
                rows={3}
                value={appIdea}
                disabled={busy}
                placeholder={strings.ideaPlaceholder}
                className={inputClass}
                onChange={(e) => setAppIdea(e.target.value)}
              />
            </label>
            <button
              disabled={busy || !canAnalyze}
              onClick={handleAnalyze}
              className="border border-slate-200 disabled:opacity-45 rounded-xl px-4 py-2.5 inline-flex gap-2 items-center font-medium text-sm hover:bg-white/5"
            >
              {analyzing && <Loader2 className="animate-spin" size={16} />}
              {analyzing ? strings.analyzingCta : strings.analyzeCta}
            </button>
            {errorMsg && (
              <p role="alert" className="text-sm text-red-700">
                {errorMsg}
              </p>
            )}
            {statusMsg && (
              <p role="status" className="text-sm text-green-700">
                {statusMsg}
              </p>
            )}
          </section>
          <details className="rounded-2xl border border-slate-200 bg-white p-5">
            <summary className="cursor-pointer text-sm font-medium">
              {zh ? '管理原始截图' : 'Manage source screenshots'} ·{' '}
              {project.uploadedRawScreenshots.length}
            </summary>
            <p className="text-sm text-slate-600 my-3">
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
            className="inline-flex items-center gap-2 text-blue-600 text-sm font-semibold"
            disabled={busy}
            onClick={onGoToStudio}
          >
            {zh ? '继续制作宣传图' : 'Continue to artwork'}
            <ArrowRight size={16} />
          </button>
        </>
      )}
      {onDeleteProject && (
        <button disabled={busy} onClick={onDeleteProject} className="md:hidden text-red-700 text-sm">
          {zh ? '删除当前项目' : 'Delete this project'}
        </button>
      )}
    </div>
  );
};
