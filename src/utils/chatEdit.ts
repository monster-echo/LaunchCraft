import type { ListingProject, ScreenshotSlot } from '../types/storeListing';
import { resolveOverlayForSlot } from './canvasOverlayRenderer';
import { applyStudioChatPatch, type StudioCopyPatch, type EditableAssetTarget } from './studioHelpers';

function listingKey(target: EditableAssetTarget) {
  return target.platform === 'apple'
    ? 'apple'
    : target.platform === 'google_play'
      ? 'googlePlay'
      : 'harmonyOs';
}
function frame(p: ListingProject, t: EditableAssetTarget) {
  return t.kind === 'screenshot'
    ? p[listingKey(t)].screenshots.find((s) => s.slotIndex === t.slotIndex)
    : undefined;
}
function replaceFrame(p: ListingProject, t: EditableAssetTarget, item: ScreenshotSlot): ListingProject {
  const key = listingKey(t);
  const listing = p[key];
  return {
    ...p,
    [key]: {
      ...listing,
      screenshots: listing.screenshots.map((s) => (s.slotIndex === item.slotIndex ? item : s)),
    },
  };
}

// Keep an undo record scoped to one frame so other screenshots survive a restore.
export function prepareChatEdit(
  project: ListingProject,
  target: EditableAssetTarget,
  url?: string,
  patch?: StudioCopyPatch,
  rendered = false
) {
  const before = frame(project, target);
  if (target.kind === 'icon' && url) {
    const result = applyStudioChatPatch(project, target, url, patch);
    const undo = {
      kind: 'icon' as const,
      after: url,
      apple: project.apple.iconUrl,
      google: project.googlePlay.iconUrl,
      harmony: project.harmonyOs.iconUrl,
      hasAlpha: project.apple.iconHasAlpha,
    };
    return { result, undo };
  }
  let result = applyStudioChatPatch(project, target, url, patch);
  const updated = frame(result, target);
  // A masked edit is already rendered with the visible frame and captions.
  if (updated && rendered && url) {
    result = replaceFrame(result, target, {
      ...updated,
      overlay: undefined,
      headline: updated.overlay?.enabled ? '' : updated.headline,
      subline: updated.overlay?.enabled ? '' : updated.subline,
      decomposedLayers: undefined,
    });
  } else if (updated && (patch?.headline || patch?.subline)) {
    result = replaceFrame(result, target, {
      ...updated,
      overlay: {
        ...resolveOverlayForSlot(updated, target.platform, project.visualTrack),
        enabled: true,
      },
    });
  }
  const after = frame(result, target);
  return {
    result,
    undo:
      before && after && before !== after
        ? { kind: 'screenshot' as const, before, after, target }
        : undefined,
  };
}
export type FrameUndo = NonNullable<ReturnType<typeof prepareChatEdit>['undo']>;
export function canRestoreFrame(p: ListingProject, undo: FrameUndo) {
  if (undo.kind === 'icon')
    return [p.apple.iconUrl, p.googlePlay.iconUrl, p.harmonyOs.iconUrl].every(
      (url) => url === undo.after
    );
  return frame(p, undo.target) === undo.after;
}
export function restoreFrame(p: ListingProject, undo: FrameUndo) {
  if (!canRestoreFrame(p, undo)) return p;
  if (undo.kind === 'icon')
    return {
      ...p,
      apple: { ...p.apple, iconUrl: undo.apple, iconHasAlpha: undo.hasAlpha },
      googlePlay: { ...p.googlePlay, iconUrl: undo.google },
      harmonyOs: { ...p.harmonyOs, iconUrl: undo.harmony },
    };
  return replaceFrame(p, undo.target, undo.before);
}
