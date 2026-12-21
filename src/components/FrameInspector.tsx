import { frameStyles, frameStyleKeys, frameBackground } from '../utils/frameStyles';
import { useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  Check,
  Copy,
  Redo2,
  RectangleVertical,
  Smartphone,
  Undo2,
} from 'lucide-react';
import type { Locale, StudioStrings } from '../i18n/dictionary';
import type {
  ListingProject,
  PlatformId,
  ScreenshotSlot,
  SlotOverlayConfig,
} from '../types/storeListing';
import { resolveOverlayForSlot } from '../utils/canvasOverlayRenderer';

type Props = {
  locale: Locale;
  strings: StudioStrings['studio'];
  platform: PlatformId;
  project: ListingProject;
  slot: ScreenshotSlot;
  brandColor: string;
  previewLocale: string;
  onSource: () => void;
  onChange: (update: (project: ListingProject) => ListingProject) => void;
};

type Change = { before: ScreenshotSlot[]; after: ScreenshotSlot[]; group?: string };
export function FrameInspector({
  locale,
  strings: s,
  platform,
  project,
  slot,
  brandColor,
  previewLocale,
  onSource,
  onChange,
}: Props) {
  const zh = locale === 'zh';
  const key = platform === 'apple' ? 'apple' : platform === 'google_play' ? 'googlePlay' : 'harmonyOs';
  const slots = project[key].screenshots;
  const config = resolveOverlayForSlot(slot, platform, project.visualTrack);
  const [past, setPast] = useState<Change[]>([]);
  const [future, setFuture] = useState<Change[]>([]);
  const [applied, setApplied] = useState(false);
  const lastChange = useRef(0);
  const undo = past.at(-1);
  const redo = future.at(-1);
  // Invalidate this inspector's history after an external edit, including a generated image.
  const canUndo = undo?.after === slots;
  const canRedo = redo?.before === slots;
  function commit(next: ScreenshotSlot[]) {
    onChange((prev) =>
      prev[key].screenshots === slots ? { ...prev, [key]: { ...prev[key], screenshots: next } } : prev
    );
  }
  function edit(
    patch: Partial<SlotOverlayConfig>,
    copy?: Partial<Pick<ScreenshotSlot, 'headline' | 'subline'>>,
    group?: string,
    all = false
  ) {
    const overlay = { ...config, ...patch };
    if (!overlay.frameStyle) delete overlay.frameStyle;
    const after = slots.map((item) =>
      all || item.id === slot.id ? { ...item, ...copy, overlay } : item
    );
    const now = Date.now();
    const coalesce = canUndo && group && undo.group === group && now - lastChange.current < 650;
    setPast([
      ...(canUndo ? past.slice(-29, coalesce ? -1 : undefined) : []),
      { before: coalesce ? undo.before : slots, after, group },
    ]);
    lastChange.current = now;
    setFuture([]);
    setApplied(all);
    commit(after);
  }
  const localized = previewLocale !== 'source';
  const preview = project.translations?.[previewLocale]?.slots.find(
    (item) => item.slotIndex === slot.slotIndex
  );
  return (
    <>
      <div className="inspector-block">
        <div className="frame-row">
          <b>{zh ? '画面装饰' : 'Frame style'}</b>
          <div className="history-controls">
            <button
              title={zh ? '撤销样式修改' : 'Undo frame edit'}
              disabled={!canUndo}
              onClick={() => {
                if (!canUndo) return;
                commit(undo.before);
                setPast(past.slice(0, -1));
                setFuture([...future, undo]);
                setApplied(false);
                lastChange.current = 0;
              }}
            >
              <Undo2 size={16} />
            </button>
            <button
              title={zh ? '重做样式修改' : 'Redo frame edit'}
              disabled={!canRedo}
              onClick={() => {
                if (!canRedo) return;
                commit(redo.after);
                setFuture(future.slice(0, -1));
                setPast([...past, redo]);
                setApplied(false);
              }}
            >
              <Redo2 size={16} />
            </button>
          </div>
        </div>
        <div className="frame-choices">
          {(
            [
              ['none', zh ? '无边框' : 'None', RectangleVertical],
              [
                platform === 'apple' ? 'iphone_16_pro' : 'android_modern',
                zh ? '手机边框' : 'Phone frame',
                Smartphone,
              ],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              aria-pressed={config.deviceBezel === id}
              onClick={() => edit({ deviceBezel: id })}
            >
              <Icon
                size={22}
                strokeWidth={1.6}
                style={id === 'android_modern' ? { transform: 'scaleX(.88)' } : undefined}
              />
              {label}
            </button>
          ))}
        </div>
        {config.deviceBezel !== 'none' &&
          config.deviceBezel !== (platform === 'apple' ? 'iphone_16_pro' : 'android_modern') && (
            <small>{zh ? '已保留原项目的自定义边框。' : 'Original custom frame retained.'}</small>
          )}
        {config.deviceBezel !== 'none' && (
          <div className="frame-row">
            {zh ? '背景' : 'Background'}
            <div className="swatches">
              <button
                aria-label={zh ? '炭黑' : 'Charcoal'}
                style={{ background: '#0e0e10' }}
                aria-pressed={!config.frameStyle}
                onClick={() => edit({ frameStyle: undefined })}
              />
              {frameStyleKeys.map((id) => (
                <button
                  key={id}
                  aria-label={frameStyles[id][locale]}
                  title={frameStyles[id][locale]}
                  style={{ background: frameBackground(id) }}
                  aria-pressed={config.frameStyle === id}
                  onClick={() => edit({ frameStyle: id })}
                />
              ))}
            </div>
          </div>
        )}
        {config.deviceBezel === 'iphone_16_pro' && platform !== 'apple' && (
          <p className="text-xs text-amber-800">{s.bezelIphoneComplianceWarn}</p>
        )}
      </div>
      <div className="inspector-block">
        <label className="frame-row">
          <b>{zh ? '画面文字' : 'Text overlay'}</b>
          <input
            type="checkbox"
            className="frame-switch"
            checked={config.enabled}
            onChange={(e) => edit({ enabled: e.target.checked })}
          />
        </label>
        {localized && (
          <button className="text-blue-600" onClick={onSource}>
            {zh ? '编辑原文' : 'Edit source text'} ↗
          </button>
        )}
        {(['headline', 'subline'] as const).map((field, i) => (
          <input
            key={field}
            className="frame-copy"
            aria-label={zh ? (i ? '副标题' : '主标题') : i ? 'Subheading' : 'Headline'}
            placeholder={
              zh ? (i ? '添加副标题' : '添加主标题') : i ? 'Add a subheading' : 'Add a headline'
            }
            value={preview?.[field] ?? slot[field]}
            readOnly={localized}
            onChange={(e) => edit({ enabled: true }, { [field]: e.target.value }, field)}
          />
        ))}
        <div className="frame-row">
          <select
            aria-label={zh ? '字体' : 'Typeface'}
            value={config.fontFamily}
            onChange={(e) => edit({ fontFamily: e.target.value as SlotOverlayConfig['fontFamily'] })}
          >
            <option value="display">{zh ? '无衬线' : 'Sans serif'}</option>
            <option value="serif_accent">{zh ? '衬线' : 'Serif'}</option>
            <option value="mono">{zh ? '等宽' : 'Mono'}</option>
          </select>
          <select
            aria-label={s.overlayWeight}
            value={config.fontWeight}
            onChange={(e) =>
              edit({ fontWeight: Number(e.target.value) as SlotOverlayConfig['fontWeight'] })
            }
          >
            {[600, 700, 800, 900].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
          <div className="frame-segment">
            {(['left', 'center'] as const).map((align, i) => (
              <button
                key={align}
                title={i ? s.overlayAlignCenter : s.overlayAlignLeft}
                aria-pressed={config.textAlign === align}
                onClick={() => edit({ textAlign: align })}
              >
                {i ? <AlignCenter size={16} /> : <AlignLeft size={16} />}
              </button>
            ))}
          </div>
        </div>
        <label className="frame-row">
          {s.overlayScale}
          <input
            type="range"
            min=".75"
            max="1.5"
            step=".05"
            value={config.headlineSizeScale}
            onChange={(e) => edit({ headlineSizeScale: Number(e.target.value) }, undefined, 'size')}
          />
          <output>{Math.round(config.headlineSizeScale * 100)}%</output>
        </label>
        <div className="frame-row">
          {s.overlayPosition}
          <div className="frame-segment">
            {(['top', 'center', 'bottom'] as const).map((position, i) => (
              <button
                key={position}
                aria-pressed={config.position === position}
                onClick={() => edit({ position })}
              >
                {[s.overlayTop, s.overlayCenter, s.overlayBottom][i]}
              </button>
            ))}
          </div>
        </div>
        <div className="frame-row">
          {s.overlayColor}
          <div className="swatches">
            {[...new Set(['#FFFFFF', '#141413', '#155DFC', brandColor.toUpperCase()])].map((hex) => (
              <button
                key={hex}
                aria-label={hex}
                style={{ background: hex }}
                aria-pressed={config.textColor.toUpperCase() === hex}
                onClick={() => edit({ textColor: hex })}
              />
            ))}
            <input
              type="color"
              aria-label={zh ? '自定义颜色' : 'Custom color'}
              value={config.textColor}
              onChange={(e) => edit({ textColor: e.target.value }, undefined, 'color')}
            />
          </div>
        </div>
        <label className="frame-row">
          {zh ? '文字衬底' : 'Backdrop'}
          <input
            type="range"
            min="0"
            max=".95"
            step=".05"
            value={config.scrimOpacity}
            onChange={(e) => edit({ scrimOpacity: Number(e.target.value) }, undefined, 'scrim')}
          />
          <output>{Math.round(config.scrimOpacity * 100)}%</output>
        </label>
        <button className="frame-apply" onClick={() => edit({}, undefined, undefined, true)}>
          {applied ? <Check size={15} /> : <Copy size={15} />}
          {applied
            ? zh
              ? '已应用到当前商店'
              : 'Applied to this store'
            : zh
              ? '将样式应用到全部截图'
              : 'Apply style to all screens'}
        </button>
      </div>
    </>
  );
}
