import { RegionButton, RegionOptions, RegionLayer, useRegionPicker } from './RegionPicker';
import { EditComposer } from './EditComposer';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Check,
  Download,
  ImagePlus,
  Loader2,
  Pencil,
  Film,
  Plus,
  SlidersHorizontal,
  UploadCloud,
  X,
} from 'lucide-react';
import type { Locale } from '../i18n/dictionary';
import type { ListingProject, PlatformId, StoreTemplate } from '../types/storeListing';
import type { usePromoQueue } from '../lib/usePromoQueue';
import { formatCredits, PROMO_720P_CENTS } from '../utils/renderPrice';
import {
  promoClipPayload,
  revisePromo,
  destinations,
  promoTasks,
  promoPath,
  promoCost,
  promoStyle,
  type PromoRun,
  type PromoTask,
} from '../utils/promo';
import { createProjectDraft, setSources } from '../utils/projectDraft';
import { readScreenshots } from '../utils/readScreenshots';
import { renderOpaquePngBlob } from '../utils/opaquePng';
import { downloadZip, type ZipEntryInput } from '../utils/zipExporter';
import './promo.css';

type Props = {
  project: ListingProject;
  sample: boolean;
  template?: StoreTemplate;
  locale: Locale;
  ownerId?: string;
  queue: ReturnType<typeof usePromoQueue>;
  onCreate: (project: ListingProject) => void;
  onDraft: (draft: NonNullable<ListingProject['promoDraft']>) => void;
  onSources: (images: string[]) => void;
  onSave: (id: string, run: PromoRun) => void;
  onCredit: (value: string) => void;
  onEdit: (task?: PromoTask) => void;
  onStyle: () => void;
  onClearStyle: () => void;
  onPricing: () => void;
  onRequireSignIn?: () => void;
};
function storeName(task: PromoTask) {
  return destinations.find((s) => s.id === task.platform)!.name;
}
const messages = {
  auth: ['请重新登录后继续。', 'Sign in again to continue.'],
  policy: [
    '请求未通过审核或账户验证，请检查素材和账户。',
    'Review your images and account permissions.',
  ],
  invalid: ['无法读取原图，请重新上传。', 'Could not read this source. Upload it again.'],
  credits: ['额度不足，已停止后续任务。', 'Not enough credits to continue.'],
  busy: ['服务繁忙，请稍后继续。', 'The service is busy. Continue later.'],
  unknown: [
    '未收到生成结果。如网络中断，请先核对额度再重试。',
    'No result received. Check your balance before retrying if the connection dropped.',
  ],
};
function Review({
  task,
  zh,
  close,
  edit,
  download,
  revise,
  ownerId,
  busy,
}: {
  busy: boolean;
  ownerId?: string;
  revise?: (text: string, selection?: PromoTask['selection']) => void;
  task: PromoTask;
  zh: boolean;
  close: () => void;
  edit: () => void;
  download: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [instruction, setInstruction] = useState('');
  const [compare, setCompare] = useState(false);
  const [bad, setBad] = useState(false);
  const picker = useRegionPicker({
    source: task.url,
    scope: task.platform + task.index,
    platform: task.platform,
    slotIndex: task.index + 1,
    zh,
    ownerId,
    render: () => renderOpaquePngBlob(task.url!, task.width, task.height),
  });
  useEffect(() => {
    setBad(false);
    setCompare(false);
    if (task.url) setInstruction('');
  }, [task.url]);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={ref} className="promo-review" onCancel={close} aria-label={storeName(task)}>
      <div>
        <span className="region-meta">
          {storeName(task)} · {task.width} × {task.height}
        </span>
        {revise && !bad && !compare && <RegionButton picker={picker} />}
        <button onClick={close} aria-label={zh ? '关闭' : 'Close'}>
          <X size={19} />
        </button>
      </div>
      <RegionOptions picker={picker} />
      {bad ? (
        <p>{zh ? '原文件无法加载，请检查连接。' : 'Could not load this file. Check your connection.'}</p>
      ) : (
        <span className="region-preview" style={{ aspectRatio: task.width / task.height }}>
          <img
            alt={storeName(task)}
            onError={() => setBad(true)}
            src={compare ? task.previousUrl : task.url || task.previousUrl}
          />
          {picker.active && revise && (
            <RegionLayer
              picker={picker}
              onPick={() => {
                if (matchMedia('(pointer:fine)').matches)
                  ref.current?.querySelector('textarea')?.focus({ preventScroll: true });
              }}
            />
          )}
        </span>
      )}
      {task.previousUrl && task.url && (
        <button
          className="promo-compare"
          aria-pressed={compare}
          onClick={() => {
            picker.close();
            setCompare(!compare);
          }}
        >
          {compare ? (zh ? '查看修改后' : 'Show edit') : zh ? '对比上一版' : 'Compare previous'}
        </button>
      )}
      {task.edits?.length ? (
        <section className="edit-history">
          {task.edits
            .slice()
            .reverse()
            .map((text, i) => (
              <p key={i}>{text || (zh ? '换个版式' : 'Try another layout')}</p>
            ))}
        </section>
      ) : null}
      {busy && <p role="status">{zh ? '正在修改这张图…' : 'Updating this image…'}</p>}
      {task.failure && <p role="alert">{messages[task.failure][zh ? 0 : 1]}</p>}
      {revise && !compare && (
        <EditComposer
          direct
          zh={zh}
          price={promoCost(1, zh)}
          value={instruction}
          change={setInstruction}
          busy={busy}
          picker={picker}
          submit={() => revise(instruction, picker.selection)}
        />
      )}
      <div>
        <button disabled={bad || !task.url || compare || busy} onClick={edit}>
          <Pencil size={15} />
          {zh ? '微调' : 'Edit'}
        </button>
        <button disabled={bad || !task.url || compare} onClick={download}>
          <Download size={16} /> PNG
        </button>
      </div>
    </dialog>
  );
}

export function PromoStudio({
  project,
  sample,
  template,
  ownerId,
  locale,
  queue,
  onCreate,
  onDraft,
  onSources,
  onSave,
  onCredit,
  onEdit,
  onStyle,
  onClearStyle,
  onPricing,
  onRequireSignIn,
}: Props) {
  const zh = locale === 'zh';
  const draft = project.promoDraft;
  const images = sample ? [] : project.uploadedRawScreenshots.slice(0, 5);
  const [over, setOver] = useState(false);
  const [reading, setReading] = useState(false);
  const [direction, setDirection] = useState(draft?.direction || '');
  const [language, setLanguage] = useState<Locale | undefined>(draft?.language);
  const [stores, setStores] = useState<PlatformId[]>(draft?.stores || destinations.map((d) => d.id));
  const [warning, setWarning] = useState('');
  const [options, setOptions] = useState(false);
  const [selected, setSelected] = useState('');
  const [review, setReview] = useState<PromoTask | null>(null);
  const [compose, setCompose] = useState(!!draft?.composing);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const readingRef = useRef(false);
  const job = queue.job;
  const running = job?.projectId === project.id;
  const makingClip = running && job.video;
  const runs = sample ? [] : project.promoRuns || [];
  const batch = runs.find((r) => r.id === (running ? job.runId : selected)) || runs[0];
  const currentReview =
    review && batch?.tasks.find((t) => t.index === review.index && t.platform === review.platform);
  const results = batch?.tasks.filter((t) => t.url) || [];
  const missing = batch ? batch.tasks.length - results.length : 0;
  const canResume = batch && batch.sourceVersion === (project.sourceVersion || '') && images.length > 0;
  const changed = batch && !canResume;
  const showResults = batch && (!compose || running);
  const count = images.length * stores.length;
  const [saving, setSaving] = useState(false);
  const disabled = !!job || reading || saving;
  const setting =
    stores.length === 3
      ? zh
        ? '全部三个商店'
        : 'All three stores'
      : destinations
          .filter((d) => stores.includes(d.id))
          .map((d) => d.name)
          .join(' + ');
  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => {
        if (active) setConfigured(d.geminiConfigured === true);
      })
      .catch(() => {
        if (active) setConfigured(false);
      });
    return () => {
      active = false;
    };
  }, []);
  const change = onSources;
  function saveDraft(values: Partial<NonNullable<ListingProject['promoDraft']>> = {}) {
    if (!sample) onDraft({ ...draft, direction, language, stores, composing: compose, ...values });
  }
  useEffect(() => {
    if (sample || direction === (draft?.direction || '')) return;
    const timer = window.setTimeout(() => saveDraft(), 400);
    return () => window.clearTimeout(timer);
  }, [sample, direction, draft, language, stores, compose]);
  async function upload(files: File[]) {
    if (!files.length || disabled || readingRef.current) return;
    readingRef.current = true;
    setReading(true);
    setWarning('');
    try {
      const data = await readScreenshots(files, 5 - images.length, zh);
      if (sample) {
        const title = files[0].name
          .replace(/\.[^.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .trim()
          .slice(0, 80);
        const created = createProjectDraft(title || (zh ? '新应用' : 'New app'), 'app', ownerId);
        onCreate({
          ...setSources(created, data),
          promoDraft: { reference: draft?.reference, direction, language, stores },
        });
      } else change([...images, ...data]);
    } catch (err) {
      setWarning((err as Error).message);
    } finally {
      setReading(false);
      readingRef.current = false;
    }
  }

  function launch(existing?: PromoRun) {
    if (disabled || !images.length || configured !== true || (!existing && !count)) return;
    if (!ownerId) {
      setWarning(
        zh
          ? '请先使用 Google 登录后再生成宣传图（注册即赠 100 积分）。'
          : 'Please sign in with Google to generate artwork (includes 100 free credits).'
      );
      onRequireSignIn?.();
      return;
    }
    const current = project;
    const run = existing || {
      id: crypto.randomUUID(),
      created: new Date().toISOString(),
      sourceVersion: current.sourceVersion || '',
      appName: current.name,
      language: language || locale,
      direction: direction.trim(),
      style:
        draft?.reference?.recipe ??
        promoStyle(current, draft?.reference === null || sample ? undefined : template),
      tasks: promoTasks(images.length, stores),
    };
    saveDraft({ composing: false });
    setSelected(run.id);
    setCompose(false);
    setWarning('');
    void queue.start(current, run, ownerId, (updated) => onSave(current.id, updated), onCredit);
  }

  async function download(list: PromoTask[], zip = true) {
    if (saving || !list.length) return;
    setSaving(true);
    setWarning('');
    try {
      const entries: ZipEntryInput[] = [];
      for (const task of list) {
        const png = await renderOpaquePngBlob(task.url!, task.width, task.height);
        if (!zip) {
          const href = URL.createObjectURL(png);
          const a = document.createElement('a');
          a.href = href;
          a.download = project.slug + '_' + promoPath(task).replace('/', '_');
          a.click();
          setTimeout(() => URL.revokeObjectURL(href), 1000);
          return;
        }
        entries.push({ name: promoPath(task), data: png });
      }
      await downloadZip(entries, project.slug + '_promos.zip');
    } catch {
      setWarning(
        zh
          ? '有图片未能加载，请检查连接或单张下载。'
          : 'Some images could not load. Check your connection or download individually.'
      );
    } finally {
      setSaving(false);
    }
  }
  const notice =
    warning ||
    (configured === false
      ? zh
        ? '生图服务暂时不可用，已暂停提交。'
        : 'Image generation is unavailable right now.'
      : job && !running
        ? zh
          ? '另一个项目正在生成，请等它完成。'
          : 'Another project is generating. Wait for it to finish.'
        : '');

  return (
    <main className="promo" data-empty={!images.length && !showResults}>
      {showResults ? (
        <section className="promo-results">
          <div className="promo-result-head">
            <div>
              <h1>
                {makingClip
                  ? zh
                    ? '正在制作有声短片'
                    : 'Creating your video'
                  : running
                    ? zh
                      ? '正在制作宣传图'
                      : 'Creating artwork'
                    : missing
                      ? zh
                        ? '生成进度'
                        : 'Generation progress'
                      : zh
                        ? '宣传图已生成'
                        : 'Your artwork is ready'}
              </h1>
              <p role="status">
                {results.length} / {batch.tasks.length} {zh ? '张已完成' : 'ready'} ·{' '}
                {batch.language === 'zh' ? '简体中文' : 'English'}
              </p>
            </div>
            <div className="promo-buttons">
              {makingClip ? null : running ? (
                <button disabled={job.stopping} onClick={queue.stop}>
                  {job.stopping
                    ? zh
                      ? '完成当前图片后停止'
                      : 'Finishing current image'
                    : zh
                      ? '停止后续生成'
                      : 'Stop after this image'}
                </button>
              ) : (
                <button
                  disabled={disabled}
                  onClick={() => {
                    setCompose(true);
                    setWarning('');
                    setDirection(batch.direction);
                    setLanguage(batch.language);
                    const nextStores = [...new Set(batch.tasks.map((t) => t.platform))];
                    setStores(nextStores);
                    saveDraft({
                      composing: true,
                      direction: batch.direction,
                      language: batch.language,
                      stores: nextStores,
                    });
                  }}
                >
                  <Plus size={16} />
                  {zh ? '生成新一套' : 'New set'}
                </button>
              )}
              {results.length > 0 && (
                <button
                  className="promo-primary"
                  disabled={saving}
                  onClick={() => void download(results)}
                >
                  {saving ? <Loader2 className="animate-spin" size={17} /> : <Download size={16} />}
                  {zh ? '下载已完成图片' : 'Download'} ZIP
                </button>
              )}
            </div>
          </div>
          {running && !makingClip && <progress value={results.length} max={batch.tasks.length} />}
          {running && (
            <small>
              {zh
                ? '可以切换项目。请保持此页面打开，以便继续生成。'
                : 'You can switch projects. Keep this page open until the set finishes.'}
            </small>
          )}
          {!running && runs.length > 1 && (
            <select
              aria-label={zh ? '历史版本' : 'Version'}
              value={batch.id}
              onChange={(e) => setSelected(e.target.value)}
            >
              {runs.map((r, i) => (
                <option key={r.id} value={r.id}>
                  {zh ? '第 ' + (runs.length - i) + ' 套' : 'Set ' + (runs.length - i)} ·{' '}
                  {new Date(r.created).toLocaleString()}
                </option>
              ))}
            </select>
          )}
          {!running && !!missing && (
            <div className="promo-resume">
              <span>
                {changed
                  ? zh
                    ? '原图已变化。已有成品仍可下载，请用新素材重新生成。'
                    : 'Sources changed. Download existing results or start a new set.'
                  : zh
                    ? '还有 ' + missing + ' 张没有完成，已完成的不会重复生成。'
                    : missing + ' remaining. Finished images will be skipped.'}
              </span>
              {canResume && (
                <button
                  className="promo-primary"
                  disabled={disabled || !configured}
                  onClick={() => launch(batch)}
                >
                  {zh ? '继续生成' : 'Continue'} · {promoCost(missing, zh)}
                </button>
              )}
              {batch.tasks.some((t) => t.failure === 'credits') && (
                <button onClick={onPricing}>{zh ? '查看额度' : 'View plans'}</button>
              )}
            </div>
          )}
          {notice && <p role="alert">{notice}</p>}
          {!missing && (
            <div className="promo-clip">
              {batch.videoUrl ? (
                <video
                  src={batch.videoUrl}
                  poster={promoClipPayload(batch).firstFrameUrl}
                  controls
                  playsInline
                  preload="metadata"
                  aria-label={zh ? '有声宣传短片' : 'Promotional video'}
                />
              ) : (
                <Film size={21} />
              )}
              <div>
                <strong>{zh ? '有声宣传短片' : 'Promo video with sound'}</strong>
                <small>
                  {zh
                    ? '6 秒竖屏 · 720p · 自动搭配动效和音乐'
                    : '6 seconds · Portrait · 720p · Motion and music'}
                </small>
                {!makingClip && batch.videoFailure && (
                  <p role="alert">{messages[batch.videoFailure][zh ? 0 : 1]}</p>
                )}
              </div>
              {batch.videoUrl ? (
                <a download={project.slug + '_promo.mp4'} href={batch.videoUrl}>
                  <Download size={16} /> MP4
                </a>
              ) : (
                <button
                  disabled={disabled || !configured}
                  onClick={() => {
                    setSelected(batch.id);
                    void queue.createClip(
                      project,
                      batch,
                      ownerId,
                      (updated) => onSave(project.id, updated),
                      onCredit
                    );
                  }}
                >
                  {makingClip ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      {zh ? '制作中' : 'Creating'}
                    </>
                  ) : (
                    <>
                      {zh ? '制作短片' : 'Create video'} · {formatCredits(PROMO_720P_CENTS, zh)}
                    </>
                  )}
                </button>
              )}
              {batch.videoFailure === 'credits' && !makingClip && (
                <button onClick={onPricing}>{zh ? '查看额度' : 'View plans'}</button>
              )}
            </div>
          )}
          {destinations.map((store) => {
            const items = batch.tasks.filter((t) => t.platform === store.id);
            if (!items.length) return null;
            return (
              <div className="promo-group" key={store.id}>
                <h2>
                  {store.name}{' '}
                  <small>
                    {store.width} × {store.height}
                  </small>
                </h2>
                <div className="promo-tiles">
                  {items.map((task) => {
                    const processing = running && batch.tasks[job.current] === task;
                    return (
                      <button
                        key={task.index}
                        disabled={!task.url}
                        data-busy={processing}
                        aria-label={store.name + ' ' + (task.index + 1)}
                        style={{ aspectRatio: task.width / task.height }}
                        onClick={() => setReview(task)}
                      >
                        {task.url ? (
                          <img alt={store.name + ' ' + (task.index + 1)} src={task.url} />
                        ) : (
                          <>
                            {processing ? (
                              <Loader2 size={25} className="animate-spin" />
                            ) : (
                              <span>0{task.index + 1}</span>
                            )}
                            <small>
                              {processing
                                ? zh
                                  ? '生成中'
                                  : 'Generating'
                                : task.failure
                                  ? messages[task.failure][zh ? 0 : 1]
                                  : running
                                    ? zh
                                      ? '等待中'
                                      : 'Queued'
                                    : zh
                                      ? '未生成'
                                      : 'Pending'}
                            </small>
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {results.length > 0 && (
            <p>
              {zh
                ? '点击图片，说说想改哪里。每次只改这一张，旧版会保留。'
                : 'Select a poster to check its text and UI, redo it or download a PNG.'}
            </p>
          )}
          {currentReview && (
            <Review
              task={currentReview}
              ownerId={ownerId}
              busy={!!running && !currentReview.url}
              zh={zh}
              revise={
                !disabled && configured && canResume && !missing && !!currentReview.url
                  ? (text, selection) => {
                      launch(revisePromo(batch, currentReview, text, selection));
                    }
                  : undefined
              }
              close={() => setReview(null)}
              edit={() => onEdit(currentReview)}
              download={() => {
                setReview(null);
                void download([currentReview], false);
              }}
            />
          )}
        </section>
      ) : (
        <section className="promo-start">
          <div className="promo-title">
            <h1>
              {zh ? (
                '生成商店宣传图'
              ) : (
                <>
                  Create <em>store artwork.</em>
                </>
              )}
            </h1>
            <p>
              {zh
                ? '上传应用或游戏截图，Nano Banana 3 会提炼卖点、设计版式，为各个商店分别出图。'
                : 'Upload app or game screenshots. Nano Banana 3 writes the headlines and designs each store’s artwork.'}
            </p>
          </div>
          <div
            className="promo-composer"
            data-over={over}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              void upload(Array.from(e.dataTransfer.files));
            }}
          >
            <input
              hidden
              ref={file}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                void upload(Array.from(e.target.files || []));
                e.target.value = '';
              }}
            />
            {!images.length ? (
              <button className="promo-upload" onClick={() => file.current?.click()} disabled={disabled}>
                <span className="promo-fan" aria-hidden>
                  {['calm', 'travel', 'run'].map((name) => (
                    <img src={'/showcase/' + name + '.webp'} alt="" key={name} />
                  ))}
                </span>
                <b>
                  {reading ? <Loader2 size={18} className="animate-spin" /> : <UploadCloud size={19} />}
                  {zh ? '拖入截图，或点击上传' : 'Drop screenshots or click to upload'}
                </b>
                <small>
                  {zh ? '最多 5 张，每张 6 MB 以内' : 'Up to 5 images, 6 MB each'} · PNG, JPG, WebP
                </small>
              </button>
            ) : (
              <div className="promo-sources">
                {images.map((image, i) => (
                  <div key={i}>
                    <img src={image} alt={(zh ? '原图 ' : 'Source ') + (i + 1)} />
                    <button
                      disabled={disabled}
                      aria-label={(zh ? '移除原图 ' : 'Remove source ') + (i + 1)}
                      onClick={() => change(images.filter((_, j) => i !== j))}
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
                {images.length < 5 && (
                  <button disabled={disabled} onClick={() => file.current?.click()}>
                    <ImagePlus size={21} />
                    {zh ? '添加截图' : 'Add more'}
                  </button>
                )}
              </div>
            )}
            <label className="promo-direction">
              <input
                disabled={reading}
                maxLength={500}
                value={direction}
                onChange={(e) => setDirection(e.target.value)}
                onBlur={() => saveDraft()}
                placeholder={zh ? '补充要求（选填），如突出离线功能' : 'Optional style or key benefit'}
                aria-label={zh ? '补充要求' : 'Creative direction'}
              />
            </label>
            {options && (
              <div className="promo-settings">
                <div>
                  {destinations.map((store) => (
                    <button
                      key={store.id}
                      aria-pressed={stores.includes(store.id)}
                      disabled={reading || (stores.length === 1 && stores.includes(store.id))}
                      onClick={() => {
                        const next = stores.includes(store.id)
                          ? stores.filter((id) => id !== store.id)
                          : [...stores, store.id];
                        setStores(next);
                        saveDraft({ stores: next });
                      }}
                    >
                      {stores.includes(store.id) && <Check size={14} />}
                      {store.name}
                    </button>
                  ))}
                </div>
                <label>
                  {zh ? '宣传图文字' : 'Headline language'}
                  <select
                    disabled={reading}
                    value={language || locale}
                    onChange={(e) => {
                      setLanguage(e.target.value as Locale);
                      saveDraft({ language: e.target.value as Locale });
                    }}
                  >
                    <option value="zh">简体中文</option>
                    <option value="en">English</option>
                  </select>
                </label>
              </div>
            )}
            <div className="promo-bar">
              <button disabled={reading} aria-expanded={options} onClick={() => setOptions(!options)}>
                <SlidersHorizontal size={16} />
                {setting} · {(language || locale) === 'zh' ? '中文' : 'EN'}
                <ChevronDown size={14} />
              </button>
              <button
                className="promo-primary"
                disabled={!count || disabled || !configured}
                onClick={() => launch()}
              >
                {count
                  ? (zh ? '生成 ' + count + ' 张' : 'Generate ' + count) + ' · ' + promoCost(count, zh)
                  : zh
                    ? '生成宣传图'
                    : 'Generate artwork'}
                <ArrowRight size={17} />
              </button>
            </div>
          </div>
          {notice && <p role="alert">{notice}</p>}
          <div className="promo-foot">
            {images.length ? (
              <span>
                {zh
                  ? '每张原图为每个所选商店生成一张，按每张成品 ' +
                    promoCost(1, zh) +
                    ' 估算。点击生成后会将截图发送到 AI 服务。'
                  : 'One image per source per selected store, estimated at ' +
                    promoCost(1, zh) +
                    ' each. Generating sends your screenshots to the AI service.'}
              </span>
            ) : (
              <span>
                App Store <i /> Google Play <i /> AppGallery
              </span>
            )}
            <div className="promo-style-link">
              <button onClick={onStyle}>
                {draft?.reference
                  ? (zh ? '参考风格 · ' : 'Style · ') + draft.reference[locale]
                  : !sample && template && draft?.reference !== null
                    ? (zh ? '参考风格 · ' : 'Style · ') + template.sourceAppName
                    : zh
                      ? '自动设计 · 选择参考风格'
                      : 'Auto design · Choose a style'}
              </button>
              {(draft?.reference || (!sample && template && draft?.reference !== null)) && (
                <button onClick={onClearStyle} aria-label={zh ? '移除参考风格' : 'Remove style'}>
                  <X size={15} />
                </button>
              )}
            </div>
            {batch && (
              <button
                onClick={() => {
                  setCompose(false);
                  saveDraft({ composing: false });
                }}
              >
                {zh ? '返回已生成的宣传图' : 'Back to results'}
              </button>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
