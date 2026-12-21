import { type FrameStyle, frameStyles, frameBackground, styleNewProject } from '../utils/frameStyles';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ImagePlus, X } from 'lucide-react';
import { applyTemplateBlueprintToProject } from '../utils/studioHelpers';
import type { ListingProject, ProductType, StoreTemplate } from '../types/storeListing';
import { readScreenshots } from '../utils/readScreenshots';
import { createProjectDraft, setSources } from '../utils/projectDraft';

export function ImagePicker({
  images,
  onChange,
  zh,
  busy,
  setBusy,
}: {
  images: string[];
  onChange: (images: string[]) => void;
  zh: boolean;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const [error, setError] = useState('');
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function add(files: File[]) {
    if (busy || !files.length) return;
    setError('');
    setBusy(true);
    try {
      const urls = await readScreenshots(files, 5 - images.length, zh);
      onChange([...images, ...urls]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="lc-picker">
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          void add(Array.from(e.target.files || []));
          e.target.value = '';
        }}
      />
      {images.length < 5 && (
        <button
          type="button"
          className="lc-drop"
          disabled={busy}
          data-over={over}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            void add(Array.from(e.dataTransfer.files));
          }}
          onClick={() => input.current?.click()}
        >
          <ImagePlus size={23} />
          {busy
            ? zh
              ? '读取中…'
              : 'Reading…'
            : zh
              ? '拖放截图或点击上传'
              : 'Drop screenshots or click to upload'}
          <small>
            {zh ? '最多 5 张，每张 6 MB 以内' : 'Up to 5 images, 6 MB each'} · JPG, PNG, WebP
          </small>
        </button>
      )}
      {images.length > 0 && (
        <div className="flex gap-2 py-3">
          {images.map((src, i) => (
            <div key={i} className="relative min-w-0">
              <img
                src={src}
                alt={String(i + 1)}
                className="rounded-lg w-16 aspect-[9/16] object-cover"
              />
              <button
                type="button"
                disabled={busy}
                aria-label={(zh ? '移除截图 ' : 'Remove screenshot ') + (i + 1)}
                onClick={() => {
                  setError('');
                  onChange(images.filter((_, j) => j !== i));
                }}
                className="absolute -right-1 -top-2 bg-slate-900 text-white rounded-full p-1"
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-500">
          {error}
        </p>
      )}
    </div>
  );
}

export function ProjectDialog({
  zh,
  owner,
  template,
  frameStyle,
  onClose,
  onCreate,
}: {
  zh: boolean;
  owner?: string;
  template?: StoreTemplate;
  frameStyle?: FrameStyle;
  onClose: () => void;
  onCreate: (project: ListingProject) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<ProductType>(template?.track === 'game_popout' ? 'game' : 'app');
  const [images, setImages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={ref} className="lc-dialog" aria-labelledby="project-title" onCancel={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim() || busy) return;
          const project = setSources(createProjectDraft(name, kind, owner), images);
          onCreate(
            frameStyle
              ? styleNewProject(project, frameStyle)
              : template
                ? applyTemplateBlueprintToProject(project, template, zh ? 'zh' : 'en')
                : project
          );
        }}
      >
        <div className="flex justify-between items-center mb-6">
          <h2 id="project-title" className="text-2xl font-bold tracking-tight">
            {zh ? '新建项目' : 'Create a project'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={zh ? '取消' : 'Cancel'}
            className="p-2 rounded-full hover:bg-slate-100"
          >
            <X size={19} />
          </button>
        </div>
        {frameStyle && (
          <p className="mb-4 flex items-center gap-2 text-sm font-medium">
            <span className="w-5 h-5 rounded-full" style={{ background: frameBackground(frameStyle) }} />
            {zh ? '配色参考 · ' : 'Palette · '}
            {frameStyles[frameStyle][zh ? 'zh' : 'en']}
          </p>
        )}
        {template && (
          <p className="mb-4 text-sm text-blue-700">
            {zh ? '参考模板 · ' : 'Reference · '}
            {template.realListing?.trackName || template.sourceAppName}
          </p>
        )}
        <label className="text-sm font-semibold">
          {zh ? '应用名称' : 'App name'}
          <input
            required
            autoFocus
            autoComplete="off"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={zh ? '输入你的应用名称' : 'Enter your app name'}
            className="block w-full mt-2 mb-4 border border-slate-300 p-3 rounded-xl font-normal"
          />
        </label>
        <div className="grid grid-cols-2 gap-3 mb-5">
          {(['app', 'game'] as const).map((k) => (
            <button
              type="button"
              key={k}
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
              className="flex justify-between items-center border border-slate-200 p-3 rounded-xl text-sm font-semibold aria-pressed:bg-blue-50 aria-pressed:text-blue-700 aria-pressed:border-blue-500"
            >
              {k === 'app' ? (zh ? '应用' : 'App') : zh ? '游戏' : 'Game'}
              {kind === k && <Check size={16} />}
            </button>
          ))}
        </div>
        <ImagePicker zh={zh} images={images} onChange={setImages} busy={busy} setBusy={setBusy} />
        <p className="text-slate-500 my-4 text-[13px]">
          {zh
            ? '截图会按顺序放入三个商店的画布。原图保存在此浏览器，也可以稍后添加。'
            : 'Screenshots fill all three storefronts in order. Originals stay in this browser. You can add them later.'}
        </p>
        <button disabled={!name.trim() || busy} className="lc-primary w-full">
          {images.length || template
            ? zh
              ? '创建并开始设计'
              : 'Create and design'
            : zh
              ? '创建空白项目'
              : 'Create blank project'}
          <ArrowRight size={17} />
        </button>
      </form>
    </dialog>
  );
}
