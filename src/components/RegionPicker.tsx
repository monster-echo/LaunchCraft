import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import {
  ArrowRight,
  CheckCheck,
  Loader2,
  MousePointer2,
  Move,
  Palette,
  Pencil,
  Scan,
  Trash2,
  X,
} from 'lucide-react';
import { accountFetch } from '../lib/apiClient';
import type {
  DetectedVisualElement,
  PlatformId,
  NormalizedRegionBox as Box,
} from '../types/storeListing';
import {
  boxFromPoints,
  boxesDiffer,
  clamp,
  detectSource,
  elementAt,
  moveBox,
  validBox,
  type PendingEdit,
  type Point,
  type RegionSelection,
} from '../utils/regionSelection';
import './region-picker.css';

const QUICK_COLORS = [
  '#D43E16',
  '#EAB308',
  '#16A34A',
  '#0EA5E9',
  '#2563EB',
  '#7C3AED',
  '#EC4899',
  '#18181B',
  '#F8FAFC',
];

type Options = {
  source: unknown;
  scope: string;
  zh: boolean;
  platform: PlatformId;
  slotIndex: number;
  ownerId?: string;
  render: () => Promise<Blob>;
  autoDetect?: boolean;
};

type PendingEditInput = PendingEdit extends infer T
  ? T extends PendingEdit
    ? Omit<T, 'id'>
    : never
  : never;

export function useRegionPicker({
  source,
  scope,
  zh,
  platform,
  slotIndex,
  ownerId,
  render,
  autoDetect = false,
}: Options) {
  const [session, setSession] = useState<{ source: unknown; scope: string } | null>(null);
  const [selection, pick] = useState<RegionSelection>();
  const [elements, setElements] = useState<DetectedVisualElement[]>([]);
  const [reading, setReading] = useState(false);
  const [pendingEdits, setPendingEdits] = useState<PendingEdit[]>([]);

  const renderRef = useRef(render);
  renderRef.current = render;
  const cacheRef = useRef<
    Array<{ source: unknown; scope: string; zh: boolean; elements: DetectedVisualElement[] }>
  >([]);
  const controller = useRef<AbortController | null>(null);

  const active = autoDetect
    ? !!source
    : !!session && session.source === source && session.scope === scope;

  function close() {
    if (autoDetect) {
      pick(undefined);
      return;
    }
    controller.current?.abort();
    setSession(null);
    pick(undefined);
    setElements([]);
    setReading(false);
  }

  function addEdit(edit: PendingEditInput) {
    setPendingEdits((prev) => {
      const nextItem = { ...edit, id: `${edit.kind}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}` } as PendingEdit;
      const existingIdx = prev.findIndex(
        (item) => item.kind === edit.kind && item.label === edit.label
      );
      if (existingIdx >= 0) {
        const copy = [...prev];
        copy[existingIdx] = nextItem;
        return copy;
      }
      return [...prev, nextItem];
    });
  }

  function removeEdit(id: string) {
    setPendingEdits((prev) => prev.filter((item) => item.id !== id));
  }

  function clearEdits() {
    setPendingEdits([]);
  }

  async function detectCurrent(currentSource: unknown, currentScope: string) {
    controller.current?.abort();
    const { signal } = (controller.current = new AbortController());
    const cached = cacheRef.current.find(
      (c) => c.source === currentSource && c.scope === currentScope && c.zh === zh
    );
    if (cached) {
      setElements(cached.elements);
      setReading(false);
      return;
    }
    setReading(true);
    setElements([]);
    try {
      const imageUrl = await detectSource(await renderRef.current());
      if (signal.aborted) return;
      const res = await accountFetch('/api/ai/detect-elements', {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageUrl, platform, slotIndex, ownerId, locale: zh ? 'zh' : 'en' }),
      });
      if (!res.ok) {
        if (!signal.aborted) {
          cacheRef.current = [
            { source: currentSource, scope: currentScope, zh, elements: [] },
            ...cacheRef.current.filter(
              (c) => !(c.source === currentSource && c.scope === currentScope && c.zh === zh)
            ),
          ].slice(0, 30);
        }
        return;
      }
      const result = await res.json();
      if (!signal.aborted && Array.isArray(result.elements)) {
        const items = result.elements.filter(
          (el: DetectedVisualElement) => validBox(el.box) && el.box.w * el.box.h < 9300 && el.label
        );
        cacheRef.current = [
          { source: currentSource, scope: currentScope, zh, elements: items },
          ...cacheRef.current.filter(
            (c) => !(c.source === currentSource && c.scope === currentScope && c.zh === zh)
          ),
        ].slice(0, 30);
        setElements(items);
      }
    } catch {
      /* Manual selection remains available even offline. */
    } finally {
      if (!signal.aborted) setReading(false);
    }
  }

  useEffect(() => () => controller.current?.abort(), []);

  useEffect(() => {
    if (!autoDetect) {
      if (session && !active) close();
      return;
    }
    pick(undefined);
    setPendingEdits([]);
    if (!source) {
      controller.current?.abort();
      setElements([]);
      setReading(false);
      return;
    }
    const cached = cacheRef.current.find(
      (c) => c.source === source && c.scope === scope && c.zh === zh
    );
    if (cached) {
      controller.current?.abort();
      setElements(cached.elements);
      setReading(false);
      return;
    }
    const timer = window.setTimeout(() => {
      void detectCurrent(source, scope);
    }, 250);
    return () => {
      window.clearTimeout(timer);
    };
  }, [autoDetect, source, scope, zh, platform, slotIndex]);

  useEffect(() => {
    if (!active) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (autoDetect && !selection) return;
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [active, autoDetect, selection]);

  async function start() {
    if (autoDetect) {
      if (source) void detectCurrent(source, scope);
      return;
    }
    if (active) {
      close();
      return;
    }
    pick(undefined);
    setSession({ source, scope });
    await detectCurrent(source, scope);
  }

  return {
    active,
    autoDetect,
    selection: active ? selection : undefined,
    elements,
    reading,
    pendingEdits,
    addEdit,
    removeEdit,
    clearEdits,
    start,
    close,
    pick,
    zh,
  };
}
export type Picker = ReturnType<typeof useRegionPicker>;

export function RegionButton({
  picker,
  disabled,
  prepare,
}: {
  picker: Picker;
  disabled?: boolean;
  prepare?: () => void;
}) {
  const { zh, active } = picker;
  return (
    <button
      type="button"
      className="region-toggle"
      aria-pressed={active}
      disabled={disabled}
      title={
        zh
          ? '将当前画面发送给 AI 识别，或自行框选。发送修改要求时才会出图。'
          : 'Send the current artwork for AI detection or draw a box. Rendering starts when you submit.'
      }
      onClick={() => {
        prepare?.();
        void picker.start();
      }}
    >
      {active ? <X size={15} /> : <Scan size={16} />}
      {active ? (zh ? '取消选择' : 'Cancel') : zh ? '选择元素' : 'Select area'}
    </button>
  );
}

export function RegionOptions({ picker }: { picker: Picker }) {
  const { zh, elements, reading, selection, pick } = picker;
  if (!picker.active) return null;
  return (
    <span className="region-options">
      {reading ? (
        <span role="status">
          <Loader2 size={14} className="animate-spin" />
          {zh ? '正在检测对象' : 'Detecting objects'}
        </span>
      ) : (
        <select
          aria-label={zh ? '选择图片中的元素' : 'Choose an image element'}
          value={elements.find((el) => el.box === selection?.originBox || el.box === selection?.box)?.id || (selection ? 'custom' : '')}
          onChange={(e) => {
            const el = elements.find((el) => el.id === e.target.value);
            pick(
              el
                ? { box: el.box, originBox: el.box, label: el.label }
                : { label: zh ? '自定义选区' : 'Custom area', box: { x: 20, y: 35, w: 60, h: 30 } }
            );
          }}
        >
          <option disabled value="">
            {elements.length
              ? zh
                ? '点选元素或拖动框选'
                : 'Click or drag to select'
              : zh
                ? '请直接拖动框选'
                : 'Drag to select an area'}
          </option>
          {elements.map((el) => (
            <option key={el.id} value={el.id}>
              {el.label}
            </option>
          ))}
          <option value="custom">{zh ? '自定义选区' : 'Custom area'}</option>
        </select>
      )}
    </span>
  );
}

export function cssBox(b: Box) {
  return {
    left: b.x + '%',
    top: b.y + '%',
    width: b.w + '%',
    height: b.h + '%',
    '--region-bottom': 100 - b.y - b.h + 'cqh',
  } as CSSProperties;
}

function MoveConnectors({ from, to }: { from: Box; to: Box }) {
  const pairs: Array<[Point, Point]> = [
    [
      { x: from.x, y: from.y },
      { x: to.x, y: to.y },
    ],
    [
      { x: from.x + from.w, y: from.y },
      { x: to.x + to.w, y: to.y },
    ],
    [
      { x: from.x, y: from.y + from.h },
      { x: to.x, y: to.y + to.h },
    ],
    [
      { x: from.x + from.w, y: from.y + from.h },
      { x: to.x + to.w, y: to.y + to.h },
    ],
  ];
  return (
    <svg className="flow-move-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {pairs.map(([a, b], idx) => (
        <line
          key={idx}
          x1={a.x}
          y1={a.y}
          x2={b.x}
          y2={b.y}
          stroke="rgba(255,255,255,0.75)"
          strokeWidth="0.35"
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}

type Drag = { id: number; start: Point; mode: string; before?: RegionSelection; origin: Point };

export function RegionLayer({
  picker,
  onPick,
  onApplyEdits,
  busy = false,
}: {
  picker: Picker;
  onPick?: () => void;
  onApplyEdits?: (edits: PendingEdit[]) => void;
  busy?: boolean;
}) {
  const { zh, elements, reading, selection, pick, pendingEdits, addEdit, removeEdit } = picker;
  const drag = useRef<Drag | null>(null);
  const [hover, setHover] = useState<DetectedVisualElement>();
  const [drawing, setDrawing] = useState<Box>();
  const [activeTool, setActiveTool] = useState<'prompt' | 'move' | 'color'>('prompt');
  const [inlinePrompt, setInlinePrompt] = useState('');
  const [customColor, setCustomColor] = useState('#D43E16');
  const custom = zh ? '自定义选区' : 'Custom area';

  useEffect(() => {
    setInlinePrompt('');
    setActiveTool('prompt');
  }, [selection?.label, selection?.originBox]);

  const point = (e: PointerEvent<HTMLSpanElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: clamp((100 * (e.clientX - r.left)) / r.width),
      y: clamp((100 * (e.clientY - r.top)) / r.height),
    };
  };

  function candidate(d: Drag, p: Point) {
    if (d.mode === 'move' && d.before) return moveBox(d.before.box, p.x - d.start.x, p.y - d.start.y);
    return boxFromPoints(d.origin, p);
  }

  const finish = () => {
    drag.current = null;
    setDrawing(undefined);
    setHover(undefined);
  };

  const liveBox = drawing || selection?.box;
  const shown = liveBox || hover?.box;
  const originBox = selection?.originBox;
  const isMoved = !!(selection && originBox && liveBox && boxesDiffer(originBox, liveBox));
  const isCompactBox = !!(shown && (shown.w < 14 || shown.h < 10));
  const placeAbove = !!(liveBox && liveBox.y + liveBox.h > 54);
  const anchorCenterX = liveBox ? liveBox.x + liveBox.w / 2 : 50;
  const toolbarAlign = anchorCenterX < 34 ? 'start' : anchorCenterX > 66 ? 'end' : 'center';

  const toolbarPosStyle = liveBox
    ? ({
        '--anchor-x': `${anchorCenterX}cqw`,
        ...(placeAbove
          ? {
              bottom: `clamp(8px, calc(${100 - liveBox.y}% + 12px), max(8px, calc(100cqh - 156px)))`,
            }
          : {
              top: `clamp(8px, calc(${liveBox.y + liveBox.h}% + 12px), max(8px, calc(100cqh - 156px)))`,
            }),
      } as CSSProperties & { '--anchor-x': string })
    : undefined;

  const commitInlinePrompt = () => {
    const text = inlinePrompt.trim();
    if (!selection || !text || busy) return;
    if (isMoved && originBox) {
      addEdit({
        kind: 'move',
        label: selection.label,
        fromBox: originBox,
        toBox: selection.box,
      });
    }
    const newEdit: PendingEdit = {
      id: `prompt_${Date.now()}`,
      kind: 'prompt',
      label: selection.label,
      box: selection.box,
      instruction: text,
    };
    if (onApplyEdits && pendingEdits.length === 0 && !isMoved) {
      onApplyEdits([newEdit]);
    } else {
      addEdit({
        kind: 'prompt',
        label: selection.label,
        box: selection.box,
        instruction: text,
      });
    }
    setInlinePrompt('');
    pick(undefined);
  };

  const commitColor = (hex: string) => {
    if (!selection || busy) return;
    setCustomColor(hex);
    addEdit({
      kind: 'color',
      label: selection.label,
      box: selection.box,
      color: hex.toUpperCase(),
    });
    pick(undefined);
  };

  const commitMove = () => {
    if (!selection || !originBox || !isMoved) return;
    addEdit({
      kind: 'move',
      label: selection.label,
      fromBox: originBox,
      toBox: selection.box,
    });
    pick(undefined);
  };

  const cancelMove = () => {
    if (!selection || !originBox) return;
    pick({ ...selection, box: originBox });
  };

  const commitDelete = () => {
    if (!selection || busy) return;
    addEdit({
      kind: 'delete',
      label: selection.label,
      box: selection.box,
    });
    pick(undefined);
  };

  return (
    <span
      className="region-layer"
      data-flow={picker.autoDetect ? 'true' : undefined}
      role="group"
      aria-label={
        zh
          ? '图片选区，点选对象可移动或修改，方向键移动，Shift 加方向键调整大小'
          : 'Image area. Click an object to move or edit, arrows move, Shift and arrows resize.'
      }
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
      }}
      onKeyDown={(e) => {
        if ((e.target as HTMLElement).closest('.flow-floating-ui')) return;
        e.stopPropagation();
        const b = selection?.box || { x: 20, y: 35, w: 60, h: 30 };
        if (e.key === 'Enter') {
          e.preventDefault();
          if (!selection) pick({ box: b, label: custom });
          onPick?.();
          return;
        }
        if (!e.key.startsWith('Arrow')) return;
        e.preventDefault();
        const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
        const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
        pick({
          label: selection?.label || custom,
          originBox: selection?.originBox,
          box: e.shiftKey
            ? { ...b, w: clamp(b.w + dx, 1, 100 - b.x), h: clamp(b.h + dy, 1, 100 - b.y) }
            : moveBox(b, dx, dy),
        });
      }}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('.flow-floating-ui, .flow-edit-badge')) return;
        if (e.button !== 0 || !e.isPrimary || busy) return;
        e.stopPropagation();
        e.preventDefault();
        e.currentTarget.focus({ preventScroll: true });
        e.currentTarget.setPointerCapture(e.pointerId);
        const p = point(e),
          mode = (e.target as HTMLElement).dataset.handle || 'draw';
        const box = selection?.box;
        const origin =
          box && mode.length === 2
            ? {
                x: mode.endsWith('w') ? box.x + box.w : box.x,
                y: mode.startsWith('n') ? box.y + box.h : box.y,
              }
            : p;
        drag.current = { id: e.pointerId, start: p, mode, before: selection, origin };
        setHover(undefined);
      }}
      onPointerMove={(e) => {
        const p = point(e),
          d = drag.current;
        if (!d) {
          if (e.pointerType === 'mouse' && !(e.target as HTMLElement).closest('.flow-floating-ui, .flow-edit-badge')) {
            setHover(elementAt(elements, p));
          } else {
            setHover(undefined);
          }
          return;
        }
        if (d.id !== e.pointerId) return;
        if (Math.hypot(p.x - d.start.x, p.y - d.start.y) > 0.7) setDrawing(candidate(d, p));
      }}
      onPointerLeave={() => setHover(undefined)}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      onPointerUp={(e) => {
        const d = drag.current;
        if (!d || e.pointerId !== d.id) return;
        e.stopPropagation();
        const p = point(e),
          box = candidate(d, p);
        if (Math.hypot(p.x - d.start.x, p.y - d.start.y) < 0.8) {
          const el = elementAt(elements, p);
          if (el) {
            pick({ label: el.label, box: el.box, originBox: el.box });
            onPick?.();
          } else if (selection && d.mode === 'draw') {
            pick(undefined);
          } else if (!picker.autoDetect && d.mode === 'draw') {
            pick({
              label: custom,
              box: { x: clamp(p.x - 12, 0, 76), y: clamp(p.y - 6, 0, 88), w: 24, h: 12 },
            });
            onPick?.();
          }
        } else if (box.w >= 1 && box.h >= 1) {
          if (d.mode === 'move' && d.before) {
            pick({
              label: d.before.label,
              originBox: d.before.originBox || d.before.box,
              box,
            });
          } else if (d.mode.length === 2 && d.before) {
            pick({
              label: d.before.label,
              originBox: d.before.originBox || d.before.box,
              box,
            });
          } else {
            pick({ label: custom, box });
          }
          onPick?.();
        }
        finish();
      }}
    >
      {/* Queued pending edits visualization on the canvas */}
      {pendingEdits.map((edit) => {
        const badgeStyleFor = (b: Box, below = false): CSSProperties => {
          const cx = b.x + b.w / 2;
          const horiz: CSSProperties =
            cx < 30
              ? { left: '8px', transform: 'none' }
              : cx > 70
                ? { right: '8px', left: 'auto', transform: 'none' }
                : { left: `${cx}%`, transform: 'translateX(-50%)' };
          const topPct = below ? clamp(b.y + b.h + 2, 6, 88) : clamp(b.y + Math.min(b.h * 0.5, 10), 6, 88);
          return { ...horiz, top: `${topPct}%` };
        };
        if (edit.kind === 'move') {
          return (
            <span key={edit.id} className="flow-pending-layer">
              <span className="flow-origin-box" style={cssBox(edit.fromBox)} />
              <MoveConnectors from={edit.fromBox} to={edit.toBox} />
              <span className="flow-target-box" style={cssBox(edit.toBox)} />
              <span className="flow-edit-badge" style={badgeStyleFor(edit.toBox, true)}>
                <Move size={13} />
                <span>{zh ? `移动“${edit.label}”` : `Move "${edit.label}"`}</span>
                <button
                  type="button"
                  aria-label={zh ? '移除这项更改' : 'Remove edit'}
                  onClick={() => removeEdit(edit.id)}
                >
                  <X size={13} />
                </button>
              </span>
            </span>
          );
        }
        const badgePos = badgeStyleFor(edit.box, false);
        return (
          <span key={edit.id} className="flow-pending-layer">
            <span
              className={`flow-queued-box ${edit.kind === 'delete' ? 'is-delete' : ''}`}
              style={cssBox(edit.box)}
            />
            <span className="flow-edit-badge" style={badgePos}>
              {edit.kind === 'color' && (
                <>
                  <span>{edit.label}:</span>
                  <i className="flow-swatch-dot" style={{ background: edit.color }} />
                  <code>{edit.color}</code>
                </>
              )}
              {edit.kind === 'delete' && (
                <>
                  <Trash2 size={13} />
                  <span>{zh ? `删除“${edit.label}”` : `Remove "${edit.label}"`}</span>
                </>
              )}
              {edit.kind === 'prompt' && (
                <>
                  <Pencil size={12} />
                  <span>
                    {edit.label}: {edit.instruction}
                  </span>
                </>
              )}
              <button
                type="button"
                aria-label={zh ? '移除这项更改' : 'Remove edit'}
                onClick={() => removeEdit(edit.id)}
              >
                <X size={13} />
              </button>
            </span>
          </span>
        );
      })}

      {/* Ghost box + connectors while actively moving a selected object */}
      {isMoved && originBox && liveBox && (
        <>
          <span className="flow-origin-box" style={cssBox(originBox)} />
          <MoveConnectors from={originBox} to={liveBox} />
        </>
      )}

      {/* Subtle hover highlight for detected elements */}
      {!selection && !drawing && hover && (
        <span
          className="flow-hover-box"
          data-compact={hover.box.w < 14 || hover.box.h < 10 ? 'true' : undefined}
          style={cssBox(hover.box)}
        >
          <span
            className="flow-hover-label"
            data-right={hover.box.x > 50 ? 'true' : undefined}
            data-top={hover.box.y < 10 ? 'true' : undefined}
          >
            {hover.label}
          </span>
        </span>
      )}

      {/* Active selection box with 4 rounded-square corner handles */}
      {(selection || drawing) && shown && (
        <span
          className={`region-box ${picker.autoDetect ? 'flow-selected-box' : ''}`}
          data-compact={picker.autoDetect && isCompactBox ? 'true' : undefined}
          style={cssBox(shown)}
          data-handle="move"
        >
          {!picker.autoDetect && (
            <span className="region-label" data-right={shown.x > 50}>
              {drawing ? custom : selection?.label}
            </span>
          )}
          {selection && ['nw', 'ne', 'sw', 'se'].map((c) => <i key={c} data-handle={c} />)}
        </span>
      )}

      {/* Flow-style floating toolbar & inline prompt / color popover */}
      {picker.autoDetect && selection && !drawing && toolbarPosStyle && (
        <div
          className="flow-floating-ui"
          data-above={placeAbove ? 'true' : undefined}
          data-align={toolbarAlign}
          style={toolbarPosStyle}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {isMoved ? (
            <div className="flow-move-confirm">
              <button type="button" className="flow-confirm-btn" onClick={commitMove}>
                {zh ? '完成' : 'Done'}
              </button>
              <button
                type="button"
                className="flow-cancel-btn"
                aria-label={zh ? '取消移动' : 'Cancel move'}
                onClick={cancelMove}
              >
                <X size={15} />
              </button>
            </div>
          ) : (
            <>
              <div className="flow-toolbar" role="toolbar" aria-label={zh ? '对象操作' : 'Object actions'}>
                <button
                  type="button"
                  aria-pressed={activeTool === 'prompt'}
                  title={zh ? '描述修改' : 'Describe edit'}
                  onClick={() => setActiveTool('prompt')}
                >
                  <Pencil size={15} />
                </button>
                <button
                  type="button"
                  aria-pressed={activeTool === 'move'}
                  title={zh ? '拖动移动位置' : 'Drag to move'}
                  onClick={() => setActiveTool('move')}
                >
                  <Move size={15} />
                </button>
                <button
                  type="button"
                  aria-pressed={activeTool === 'color'}
                  title={zh ? '修改颜色' : 'Change color'}
                  onClick={() => setActiveTool('color')}
                >
                  <Palette size={15} />
                </button>
                <button
                  type="button"
                  title={zh ? '删除对象' : 'Remove object'}
                  onClick={commitDelete}
                >
                  <Trash2 size={15} />
                </button>
              </div>

              {activeTool === 'prompt' && (
                <div className="flow-prompt-card">
                  <div className="flow-prompt-top">
                    <span className="flow-prompt-dot" aria-hidden="true" />
                    <input
                      type="text"
                      value={inlinePrompt}
                      disabled={busy}
                      autoFocus
                      placeholder={
                        zh
                          ? `请描述对 ${selection.label} 进行的更改`
                          : `Describe changes to ${selection.label}`
                      }
                      onChange={(e) => setInlinePrompt(e.target.value)}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing && inlinePrompt.trim()) {
                          e.preventDefault();
                          commitInlinePrompt();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          pick(undefined);
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="flow-prompt-close"
                      aria-label={zh ? '关闭' : 'Close'}
                      onClick={() => pick(undefined)}
                    >
                      <X size={14} />
                    </button>
                  </div>
                  <div className="flow-prompt-footer">
                    <span className="flow-prompt-tag">{selection.label}</span>
                    <button
                      type="button"
                      className="flow-prompt-send"
                      disabled={busy || !inlinePrompt.trim()}
                      aria-label={zh ? '确认修改' : 'Submit edit'}
                      onClick={commitInlinePrompt}
                    >
                      <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              )}

              {activeTool === 'move' && (
                <div className="flow-move-tip">
                  <Move size={13} />
                  <span>
                    {zh
                      ? `直接拖动「${selection.label}」调整位置或四角缩放`
                      : `Drag "${selection.label}" to move or drag corners to resize`}
                  </span>
                </div>
              )}

              {activeTool === 'color' && (
                <div className="flow-color-card">
                  <div className="flow-color-header">
                    <span>{selection.label}</span>
                    <button
                      type="button"
                      aria-label={zh ? '关闭' : 'Close'}
                      onClick={() => setActiveTool('prompt')}
                    >
                      <X size={13} />
                    </button>
                  </div>
                  <div className="flow-color-grid">
                    {QUICK_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        className="flow-color-swatch"
                        style={{ background: hex }}
                        aria-label={hex}
                        onClick={() => commitColor(hex)}
                      />
                    ))}
                    <label className="flow-color-custom" title={zh ? '自定义颜色' : 'Custom color'}>
                      <input
                        type="color"
                        value={customColor}
                        onChange={(e) => setCustomColor(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="flow-color-apply-row">
                    <code>{customColor.toUpperCase()}</code>
                    <button type="button" onClick={() => commitColor(customColor)}>
                      {zh ? '选定此色' : 'Use color'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Bottom-right detecting pill (matches Flow's 正在检测对象) */}
      {picker.autoDetect && reading && (
        <span className="flow-detect-pill" role="status">
          <Loader2 size={14} className="animate-spin" />
          <span>{zh ? '正在检测对象' : 'Detecting objects'}</span>
        </span>
      )}

      {!picker.autoDetect && !shown && !elements.length && (
        <span className="region-tip">
          <MousePointer2 size={14} />
          {zh ? '拖动框选要修改的地方' : 'Drag across an area'}
        </span>
      )}
    </span>
  );
}

export function PendingEditsBar({
  picker,
  busy,
  onApply,
}: {
  picker: Picker;
  busy: boolean;
  onApply: () => void;
}) {
  const { pendingEdits, removeEdit, clearEdits, zh } = picker;
  if (!pendingEdits.length) return null;
  return (
    <div className="flow-pending-bar" role="region" aria-label={zh ? '待应用更改' : 'Pending edits'}>
      <div className="flow-pending-chips">
        {pendingEdits.map((edit) => (
          <span key={edit.id} className="flow-pending-chip">
            {edit.kind === 'move' && (
              <>
                <Move size={13} />
                <span>{zh ? `移动“${edit.label}”` : `Move "${edit.label}"`}</span>
              </>
            )}
            {edit.kind === 'color' && (
              <>
                <span>{edit.label}:</span>
                <i className="flow-swatch-dot" style={{ background: edit.color }} />
                <code>{edit.color}</code>
              </>
            )}
            {edit.kind === 'delete' && (
              <>
                <Trash2 size={13} />
                <span>{zh ? `删除“${edit.label}”` : `Remove "${edit.label}"`}</span>
              </>
            )}
            {edit.kind === 'prompt' && (
              <>
                <Pencil size={12} />
                <span>
                  {edit.label}: {edit.instruction}
                </span>
              </>
            )}
            <button
              type="button"
              disabled={busy}
              aria-label={zh ? '取消此更改' : 'Remove change'}
              onClick={() => removeEdit(edit.id)}
            >
              <X size={13} />
            </button>
          </span>
        ))}
        <button
          type="button"
          className="flow-pending-clear"
          disabled={busy}
          aria-label={zh ? '清空全部更改' : 'Clear all changes'}
          onClick={clearEdits}
        >
          <X size={15} />
        </button>
      </div>
      <div className="flow-pending-actions">
        <button
          type="button"
          className="flow-apply-btn"
          disabled={busy}
          onClick={onApply}
        >
          {busy ? <Loader2 size={15} className="animate-spin" /> : <CheckCheck size={15} />}
          <span>
            {zh
              ? `应用 ${pendingEdits.length} 项更改`
              : `Apply ${pendingEdits.length} ${pendingEdits.length === 1 ? 'change' : 'changes'}`}
          </span>
        </button>
      </div>
    </div>
  );
}
