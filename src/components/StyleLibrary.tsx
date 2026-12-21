import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Loader2, Search, X } from 'lucide-react';
import type { StoreTemplate } from '../types/storeListing';
import { showcaseStyles, templateStyle, type VisualStyle } from '../data/visualStyles';
import { SafeImage } from './SafeImage';
import './library.css';

type Props = {
  zh: boolean;
  templates: StoreTemplate[];
  current?: string;
  choose: (style: VisualStyle) => void;
  advanced: () => void;
};
type Card = { style: VisualStyle; images: string[]; palette?: string[] };
function findScrollRoot(el: HTMLElement | null): HTMLElement | null {
  let node = el?.parentElement || null;
  while (node) {
    const overflowY = getComputedStyle(node).overflowY;
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

export function StyleLibrary({ zh, templates, current, choose, advanced }: Props) {
  const [query, setQuery] = useState('');
  const [sector, setSector] = useState('all');
  const [limit, setLimit] = useState(12);
  const [preview, setPreview] = useState<Card | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (preview) dialog.current?.showModal();
  }, [preview]);
  const term = query.trim().toLowerCase();
  const filters = [
    ['featured', '精选', 'Featured'],
    ['all', '全部', 'All'],
    ['game', '游戏', 'Games'],
    ['productivity', '效率', 'Productivity'],
    ['consumer', '生活', 'Lifestyle'],
  ];
  const featured = showcaseStyles.filter(
    (s) =>
      (sector === 'featured' || sector === 'all') &&
      [s.zh, s.en, s.id].join(' ').toLowerCase().includes(term)
  );
  const matches =
    sector === 'featured'
      ? []
      : templates.filter((t) => {
          const group = t.sector || (t.track === 'game_popout' ? 'game' : 'consumer');
          return (
            (sector === 'all' || group === sector) &&
            [
              t.name,
              t.nameEn,
              t.sourceAppName,
              t.realListing?.trackName,
              t.realListing?.developer,
              t.realListing?.primaryGenre,
            ]
              .join(' ')
              .toLowerCase()
              .includes(term)
          );
        });
  const hasMore = matches.length > limit;
  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!hasMore || !sentinel) return;
    const root = findScrollRoot(sentinel);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setLimit((n) => Math.min(n + 12, matches.length));
        }
      },
      { root, rootMargin: '420px 0px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, limit, matches.length]);

  const name = (s: VisualStyle) => (zh ? s.zh : s.en);
  const swatch = (palette: string[] = []) => (
    <span
      className="look-fallback"
      style={{
        background:
          'linear-gradient(140deg,' + (palette[0] || '#37529d') + ',' + (palette[1] || '#1b2356') + ')',
      }}
    >
      <b>{zh ? '配色参考' : 'Palette'}</b>
    </span>
  );
  const pick = (style: VisualStyle) => (
    <button className="pick-look" onClick={() => choose(style)}>
      {current === style.id ? (
        <>
          <Check size={15} />
          {zh ? '已选用' : 'Selected'}
        </>
      ) : (
        <>
          {zh ? '用这个风格' : 'Use style'}
          <ArrowRight size={14} />
        </>
      )}
    </button>
  );
  return (
    <section className="looks">
      <header>
        <div>
          <h1>{zh ? '风格库' : 'Style library'}</h1>
          <p>
            {zh
              ? '选用配色和版式，保留自己的截图和文案。'
              : 'Choose a layout and palette. Your images and copy stay intact.'}
          </p>
        </div>
        <button onClick={advanced}>{zh ? '导入参考与模板拆解' : 'Import & inspect references'}</button>
      </header>
      <div className="look-filters">
        <div>
          {filters.map(([id, cn, en]) => (
            <button
              key={id}
              aria-pressed={sector === id}
              onClick={() => {
                setSector(id);
                setLimit(12);
                if (id === 'featured') setQuery('');
              }}
            >
              {zh ? cn : en}
            </button>
          ))}
        </div>
        <label>
          <Search size={17} />
          <input
            type="search"
            value={query}
            placeholder={zh ? '搜索风格、应用或开发者' : 'Search styles, apps or developers'}
            aria-label={zh ? '搜索风格' : 'Search styles'}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(12);
              if (sector === 'featured') setSector('all');
            }}
          />
        </label>
      </div>
      {featured.length > 0 && (
        <div className="look-grid">
          {featured.map((style) => {
            const src = '/showcase/' + style.id + '.webp';
            return (
              <article key={style.id} data-picked={current === style.id}>
                <button
                  className="look-cover"
                  aria-label={name(style)}
                  onClick={() => setPreview({ style, images: [src] })}
                >
                  <img src={src} alt="" />
                </button>
                <div>
                  <strong>{name(style)}</strong>
                  {pick(style)}
                </div>
              </article>
            );
          })}
        </div>
      )}
      {matches.length > 0 && (
        <div className="look-grid catalog-grid">
          {matches.slice(0, limit).map((t) => {
            const style = templateStyle(t);
            const shots = t.realListing?.screenshots?.length
              ? t.realListing.screenshots
              : t.previewUrl
                ? [t.previewUrl]
                : [];
            return (
              <article key={t.id} data-picked={current === style.id}>
                <button
                  className="look-screens"
                  aria-label={name(style)}
                  onClick={() => setPreview({ style, images: shots.slice(0, 5), palette: t.palette })}
                >
                  {shots.length
                    ? shots
                        .slice(0, 3)
                        .map((src, i) => (
                          <SafeImage
                            key={i}
                            src={src}
                            alt={name(style)}
                            fallback={swatch(t.palette)}
                            cacheWidth={280}
                            className="object-cover object-top"
                          />
                        ))
                    : swatch(t.palette)}
                </button>
                <div>
                  <strong title={name(style)}>{name(style)}</strong>
                  {pick(style)}
                </div>
              </article>
            );
          })}
        </div>
      )}
      {hasMore && (
        <div ref={loadMoreRef} className="look-load-sentinel" role="status">
          <button type="button" className="look-more" onClick={() => setLimit((n) => Math.min(n + 12, matches.length))}>
            <Loader2 size={14} className="animate-spin" />
            {zh
              ? `正在加载更多（已显示 ${Math.min(limit, matches.length)} / ${matches.length}）`
              : `Loading more (${Math.min(limit, matches.length)} / ${matches.length})`}
          </button>
        </div>
      )}
      {!hasMore && matches.length > 12 && (
        <p className="look-end-note">
          {zh ? `已加载全部 ${matches.length} 款风格` : `All ${matches.length} styles loaded`}
        </p>
      )}
      {sector === 'featured' && (
        <button className="look-more" onClick={() => setSector('all')}>
          {zh ? '浏览全部风格' : 'Explore all styles'}
          <ArrowRight size={16} />
        </button>
      )}
      {!matches.length && !featured.length && (
        <p role="status">
          {zh ? '没有找到匹配的风格，试试其他关键词。' : 'No matches. Try a different search.'}
        </p>
      )}
      <dialog
        ref={dialog}
        aria-label={zh ? '风格预览' : 'Style preview'}
        onClose={() => setPreview(null)}
      >
        {preview && (
          <>
            <header>
              <strong>{name(preview.style)}</strong>
              <button onClick={() => dialog.current?.close()} aria-label={zh ? '关闭' : 'Close'}>
                <X size={18} />
              </button>
            </header>
            <div className="look-strip">
              {preview.images.map((src, i) => (
                <SafeImage
                  key={i}
                  src={src}
                  alt={name(preview.style)}
                  fallback={swatch(preview.palette)}
                  cacheWidth={720}
                  className="object-contain"
                />
              ))}
              {!preview.images.length && <p>{zh ? '暂无截图，可参考配色' : 'Palette preview'}</p>}
            </div>
            <footer>
              <div>
                {preview.palette?.map((c, i) => (
                  <i key={i} style={{ background: c }} />
                ))}
              </div>
              {pick(preview.style)}
            </footer>
          </>
        )}
      </dialog>
    </section>
  );
}
