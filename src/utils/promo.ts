import type { ListingProject, PlatformId, StoreTemplate } from '../types/storeListing';
import { frameStyles } from './frameStyles';
import { formatCredits, PROMO_2K_CENTS } from './renderPrice';

export const destinations = [
  { id: 'apple', name: 'App Store', width: 1206, height: 2622 },
  { id: 'google_play', name: 'Google Play', width: 1080, height: 1920 },
  { id: 'harmonyos', name: 'AppGallery', width: 1080, height: 1920 },
] as const;
export type PromoTask = {
  platform: PlatformId;
  index: number;
  width: number;
  height: number;
  revision?: string;
  previousUrl?: string;
  selection?: import('./regionSelection').RegionSelection;
  edits?: string[];
  url?: string;
  failure?: 'credits' | 'auth' | 'policy' | 'busy' | 'invalid' | 'unknown';
};
export type PromoRun = {
  id: string;
  created: string;
  sourceVersion: string;
  language: 'en' | 'zh';
  direction: string;
  appName: string;
  style: string;
  tasks: PromoTask[];
  videoUrl?: string;
  videoFailure?: PromoTask['failure'];
};

export function promoTasks(count: number, stores: PlatformId[]): PromoTask[] {
  return Array.from({ length: Math.min(5, Math.max(0, count)) }, (_, index) =>
    destinations
      .filter((d) => stores.includes(d.id))
      .map(({ id, width, height }) => ({ platform: id, index, width, height }))
  ).flat();
}
export function promoCost(count: number, zh = false) {
  return formatCredits(count * PROMO_2K_CENTS, zh);
}
export function promoStyle(project: ListingProject, template?: StoreTemplate) {
  const style = project.apple.screenshots[0]?.overlay?.frameStyle;
  const kit = project.brandIngredients?.enabled ? project.brandIngredients : undefined;
  const palette = style
    ? [frameStyles[style].from, frameStyles[style].to]
    : kit?.brandPalette?.length
      ? kit.brandPalette
      : template?.palette;
  return [
    palette?.length
      ? 'Accent palette: ' + palette.slice(0, 5).join(', ')
      : 'Derive the palette and typography from the screenshot.',
    kit?.styleDirective?.slice(0, 500),
    template?.compositionSpec?.en?.slice(0, 350),
    template?.typographyStyle?.slice(0, 160),
  ]
    .filter(Boolean)
    .join(' ');
}
export function promoPayload(run: PromoRun, task: PromoTask, source: string, ownerId?: string) {
  const store = destinations.find((d) => d.id === task.platform)!;
  const anchor = run.tasks.find((item) => item.url)?.url;
  const prompt = task.previousUrl
    ? [
        'Edit the FIRST image, which is the current finished artwork for ' +
          store.name +
          '. This is a local revision, not a new concept. Preserve every detail that was not requested to change. Keep all UI content, product features and typography accurate.',
        'The second image is the original product screenshot for fidelity checks only. Do not revert the first image to the original.',
        'Preserve the existing headline unless the latest request explicitly asks to change it. Do not add new claims or hardware. Leave safe margins for ' +
          task.width +
          'x' +
          task.height +
          '.',
        'Latest change for this image only: ' + task.revision,
      ].join('\n')
    : [
        'Produce one finished portrait promotional screenshot for ' +
          store.name +
          '. The first image is the actual product. Identify the most compelling visible benefit. Preserve the interface, layout, text, colors, controls and content accurately. Never invent features, ratings, user counts, awards or buttons.',
        'Write a single short, concrete headline in ' +
          (run.language === 'zh'
            ? 'Simplified Chinese (up to 10 characters)'
            : 'English (up to 5 words)') +
          ' about this specific screenshot. No extra captions. Leave the language of existing UI unchanged. If a prominent headline already exists, replace it rather than adding another.',
        'Design the background, type hierarchy and composition automatically. Use a frameless layout. No hardware, notches, store branding, watermarks or store badges.',
        'This is screen ' +
          (task.index + 1) +
          ' of the series. ' +
          (task.index === 0
            ? 'Lead with the core outcome.'
            : 'Focus on the distinct action shown in this image.'),
        task.platform === 'apple'
          ? 'The final crop is 1206x2622. Keep text and critical UI inside the middle 76% of the image width and leave 7% top and bottom margins.'
          : 'Use the full 9:16 composition, keeping text and UI inside 7% safe margins.',
        run.style,
        anchor
          ? 'Use the second image only as the series style guide. Match its colors, typography and spacing. Show only the first image’s product content.'
          : '',
        run.direction ? 'Creative direction from the developer: ' + run.direction : '',
        task.revision ? 'For this image only: ' + task.revision : '',
      ]
        .filter(Boolean)
        .join('\n');
  return {
    mode: 'full_remake',
    targetKind: 'screenshot',
    userImageUrl: task.previousUrl || source,
    platform: task.platform,
    appName: run.appName,
    slotIndex: task.index + 1,
    locale: run.language,
    imageSize: '2K',
    aspectRatio: '9:16',
    remakePrompt: prompt,
    ownerId,
    ...(task.previousUrl || anchor
      ? {
          brandIngredients: {
            enabled: true,
            heroStyleRefUrl: task.previousUrl ? source : anchor,
            extraRefUrls: [],
            brandPalette: [],
          },
        }
      : {}),
  };
}

export function recordPromo(project: ListingProject, run: PromoRun): ListingProject {
  const previous = project.promoRuns || [];
  const index = previous.findIndex((item) => item.id === run.id);
  const promoRuns =
    index === -1 ? [run, ...previous] : previous.map((item) => (item.id === run.id ? run : item));
  return { ...project, promoRuns };
}

export function withSourceVersion(prev: ListingProject, next: ListingProject): ListingProject {
  const old = prev.uploadedRawScreenshots;
  const current = next.uploadedRawScreenshots;
  if (old.length === current.length && old.every((src, i) => src === current[i])) return next;
  return { ...next, sourceVersion: String((Number(prev.sourceVersion) || 0) + 1) };
}

export function editPromo(project: ListingProject, task: PromoTask): ListingProject {
  if (!task.url) return project;
  const key =
    task.platform === 'apple' ? 'apple' : task.platform === 'google_play' ? 'googlePlay' : 'harmonyOs';
  const listing = project[key];
  const screenshots = listing.screenshots.map((slot, i) =>
    i === task.index
      ? {
          ...slot,
          imageUrl: task.url!,
          overlay: undefined,
          headline: '',
          subline: '',
          decomposedLayers: undefined,
          width: task.width,
          height: task.height,
          hasAlpha: false,
        }
      : slot
  );
  return { ...project, [key]: { ...listing, screenshots } };
}

export function promoPath(task: PromoTask) {
  return (
    task.platform +
    '/' +
    String(task.index + 1).padStart(2, '0') +
    '_' +
    task.width +
    'x' +
    task.height +
    '.png'
  );
}

export async function processPromo(
  initial: PromoRun,
  generate: (run: PromoRun, task: PromoTask) => Promise<Pick<PromoTask, 'url' | 'failure'>>,
  progress: (run: PromoRun, index: number) => void,
  stopped: () => boolean
) {
  let run = initial;
  for (let i = 0; i < run.tasks.length; i++) {
    if (stopped()) break;
    if (run.tasks[i].url) continue;
    progress(run, i);
    let result: Pick<PromoTask, 'url' | 'failure'>;
    try {
      result = await generate(run, run.tasks[i]);
    } catch {
      result = { failure: 'unknown' };
    }
    const tasks = run.tasks.map((item, j) =>
      i !== j
        ? item
        : {
            ...item,
            url: result.url,
            failure: result.url ? undefined : result.failure || ('unknown' as const),
          }
    );
    run = { ...run, tasks };
    progress(run, -1);
    // Do not issue further requests after a payment, moderation or uncertain network failure.
    if (!result.url && result.failure !== 'invalid') break;
  }
  return run;
}

export function revisePromo(
  run: PromoRun,
  task: PromoTask,
  instruction: string,
  selection?: PromoTask['selection']
): PromoRun {
  if (!run.tasks.includes(task) || run.tasks.some((t) => !t.url))
    throw new Error('Select a finished set first');
  return {
    ...run,
    id: crypto.randomUUID(),
    created: new Date().toISOString(),
    videoUrl: undefined,
    videoFailure: undefined,
    tasks: run.tasks.map((t) =>
      t === task
        ? {
            ...t,
            url: undefined,
            failure: undefined,
            previousUrl: t.url,
            selection,
            edits: [
              ...(t.edits || []),
              (selection ? '[' + selection.label + '] ' : '') + instruction.trim(),
            ].slice(-8),
            revision: instruction.trim() || 'Explore a fresh composition for this screen.',
          }
        : t
    ),
  };
}

export function promoClipPayload(run: PromoRun, ownerId?: string) {
  const first =
    run.tasks.find((t) => t.platform === 'google_play') ??
    run.tasks.find((t) => t.platform === 'harmonyos') ??
    run.tasks[0];
  if (!first?.url || run.tasks.some((t) => !t.url)) throw new Error('Finish the set first');
  const last = run.tasks.find((t) => t.platform === first.platform && t.index !== first.index);
  return {
    ownerId,
    firstFrameUrl: first.url,
    lastFrameUrl: last?.url,
    resolution: '720p',
    aspectRatio: '9:16',
    durationSec: 6,
    prompt: [
      'Make a six-second vertical product launch film. Begin with a readable hold. Bring the brand colors to life with a soft sweep of light and subtle depth around the product.',
      last
        ? 'Use a single clean directional wipe to reveal the second screen at the midpoint.'
        : 'Keep the same screen and use a slow camera push.',
      'Hold the final frame steady for one second. Preserve all typography and the actual interface without distortion. No extra text, features or logos.',
      'Sound: an original short instrumental motif, a soft synchronized swish during movement and a clean tonal accent on the final reveal. No narration or lyrics.',
    ].join(' '),
  };
}
