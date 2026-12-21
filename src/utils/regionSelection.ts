import type { NormalizedRegionBox as Box, DetectedVisualElement } from '../types/storeListing';

export type RegionSelection = { label: string; box: Box; originBox?: Box };
export type PendingEdit =
  | { id: string; kind: 'move'; label: string; fromBox: Box; toBox: Box }
  | { id: string; kind: 'color'; label: string; box: Box; color: string }
  | { id: string; kind: 'delete'; label: string; box: Box }
  | { id: string; kind: 'prompt'; label: string; box: Box; instruction: string };
export type Point = { x: number; y: number };
export const clamp = (n: number, min = 0, max = 100) => Math.min(max, Math.max(min, n));

export function boxesDiffer(a?: Box, b?: Box, eps = 0.8): boolean {
  if (!a || !b) return false;
  return (
    Math.abs(a.x - b.x) > eps ||
    Math.abs(a.y - b.y) > eps ||
    Math.abs(a.w - b.w) > eps ||
    Math.abs(a.h - b.h) > eps
  );
}

export function unionBox(a: Box, b: Box): Box {
  const x1 = Math.min(a.x, b.x);
  const y1 = Math.min(a.y, b.y);
  const x2 = Math.min(100, Math.max(a.x + a.w, b.x + b.w));
  const y2 = Math.min(100, Math.max(a.y + a.h, b.y + b.h));
  return {
    x: clamp(x1),
    y: clamp(y1),
    w: clamp(x2 - x1, 1, 100 - clamp(x1)),
    h: clamp(y2 - y1, 1, 100 - clamp(y1)),
  };
}

export function validBox(value: unknown): value is Box {
  if (!value || typeof value !== 'object') return false;
  const { x, y, w, h } = value as Box;
  return (
    [x, y, w, h].every(Number.isFinite) &&
    x >= 0 &&
    y >= 0 &&
    x < 100 &&
    y < 100 &&
    w > 0 &&
    h > 0 &&
    x + w <= 100.00001 &&
    y + h <= 100.00001
  );
}
export function boxFromPoints(start: Point, end: Point): Box {
  const x = Math.min(clamp(start.x), clamp(end.x)),
    y = Math.min(clamp(start.y), clamp(end.y));
  return {
    x,
    y,
    w: Math.max(clamp(start.x), clamp(end.x)) - x,
    h: Math.max(clamp(start.y), clamp(end.y)) - y,
  };
}
export function moveBox(box: Box, dx: number, dy: number): Box {
  return { ...box, x: clamp(box.x + dx, 0, 100 - box.w), y: clamp(box.y + dy, 0, 100 - box.h) };
}
export function elementAt(elements: DetectedVisualElement[], point: Point) {
  return elements
    .filter(
      ({ box: b }) =>
        validBox(b) && point.x >= b.x && point.y >= b.y && point.x <= b.x + b.w && point.y <= b.y + b.h
    )
    .sort((a, b) => a.box.w * a.box.h - b.box.w * b.box.h)[0];
}
export function pixelBox(box: Box, width: number, height: number) {
  if (!validBox(box)) throw new Error('Invalid selection');
  const left = Math.floor((box.x * width) / 100),
    top = Math.floor((box.y * height) / 100);
  return {
    left,
    top,
    width: Math.min(width, Math.ceil(((box.x + box.w) * width) / 100)) - left,
    height: Math.min(height, Math.ceil(((box.y + box.h) * height) / 100)) - top,
  };
}
export function regionPayload(selection: RegionSelection, userImageUrl: string, instruction: string) {
  const moved = selection.originBox && boxesDiffer(selection.originBox, selection.box);
  const regionBox = moved && selection.originBox ? unionBox(selection.originBox, selection.box) : selection.box;
  const cleanInstruction = instruction.trim();
  const remakePrompt = moved
    ? cleanInstruction
      ? `Move "${selection.label}" to the new position and apply: ${cleanInstruction}`
      : `Move "${selection.label}" cleanly to the new target box and seamlessly inpaint its original location.`
    : 'Selected area (' + selection.label + '): ' + instruction;
  return {
    mode: 'selection_edit' as const,
    regionBox,
    remakePrompt,
    userImageUrl,
    imageSize: '2K' as const,
    ...(moved && selection.originBox
      ? {
          moveInstruction: {
            elementLabel: selection.label,
            fromBox: selection.originBox,
            toBox: selection.box,
          },
        }
      : {}),
  };
}
export function buildBatchRegionPayload(
  edits: PendingEdit[],
  userImageUrl: string,
  extraInstruction = ''
) {
  const boxes: Box[] = [];
  const lines: string[] = [];
  let moveInstruction:
    | { elementLabel: string; fromBox: Box; toBox: Box }
    | undefined;

  for (const edit of edits) {
    if (edit.kind === 'move') {
      boxes.push(edit.fromBox, edit.toBox);
      if (!moveInstruction) {
        moveInstruction = {
          elementLabel: edit.label,
          fromBox: edit.fromBox,
          toBox: edit.toBox,
        };
      }
      lines.push(
        `Move "${edit.label}" from [x=${Math.round(edit.fromBox.x)}%,y=${Math.round(edit.fromBox.y)}%,w=${Math.round(edit.fromBox.w)}%,h=${Math.round(edit.fromBox.h)}%] to [x=${Math.round(edit.toBox.x)}%,y=${Math.round(edit.toBox.y)}%,w=${Math.round(edit.toBox.w)}%,h=${Math.round(edit.toBox.h)}%] and seamlessly inpaint the vacated area.`
      );
    } else if (edit.kind === 'color') {
      boxes.push(edit.box);
      lines.push(
        `Recolor "${edit.label}" to exact color ${edit.color.toUpperCase()}, preserving its natural texture, shading, and highlights.`
      );
    } else if (edit.kind === 'delete') {
      boxes.push(edit.box);
      lines.push(
        `Completely remove "${edit.label}" and seamlessly reconstruct the background behind it.`
      );
    } else if (edit.kind === 'prompt') {
      boxes.push(edit.box);
      lines.push(`Edit "${edit.label}": ${edit.instruction}`);
    }
  }
  const cleanExtra = extraInstruction.trim();
  if (cleanExtra) lines.push(cleanExtra);

  let regionBox = boxes[0] || { x: 0, y: 0, w: 100, h: 100 };
  for (let i = 1; i < boxes.length; i++) {
    regionBox = unionBox(regionBox, boxes[i]);
  }

  return {
    mode: 'selection_edit' as const,
    regionBox,
    remakePrompt: lines.join(' '),
    userImageUrl,
    imageSize: '2K' as const,
    ...(moveInstruction ? { moveInstruction } : {}),
  };
}

export async function renderedSource(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Cannot load image'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
}

export async function detectSource(blob: Blob, maxSide = 768): Promise<string> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return renderedSource(blob);
  }
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Cannot decode image'));
      el.src = objectUrl;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return renderedSource(blob);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.84);
  } catch {
    return renderedSource(blob);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
