import { ArrowUp, Loader2, Scan, X } from 'lucide-react';
import { useRef } from 'react';
import './edit-composer.css';

type Props = {
  zh: boolean;
  value: string;
  change: (text: string) => void;
  busy: boolean;
  submit: () => void;
  price: string;
  suggest?: boolean;
  suggestions?: string[];
  placeholder?: string;
  direct?: boolean;
  picker?: import('./RegionPicker').Picker;
  onSelect?: () => void;
};
export function EditComposer({
  zh,
  value,
  change,
  busy,
  submit,
  price,
  suggest,
  suggestions,
  placeholder,
  direct,
  picker,
  onSelect,
}: Props) {
  const selected = picker?.selection;
  const manualPickMode = Boolean(picker?.active && !picker?.autoDetect);
  const blocked = busy || Boolean(manualPickMode && !selected);
  const field = useRef<HTMLTextAreaElement>(null);
  const examples =
    suggestions && suggestions.length > 0
      ? suggestions
      : zh
        ? ['标题再短一点', '背景换成深蓝色', '放大主界面，保留文字']
        : ['Shorten the headline', 'Make the background navy', 'Enlarge the UI and keep the text'];
  const label = zh ? '描述修改要求' : 'Describe your edit';
  return (
    <form
      className="edit-composer"
      onSubmit={(e) => {
        e.preventDefault();
        if (!blocked && value.trim()) submit();
      }}
    >
      {suggest && !manualPickMode && !selected && (
        <section>
          {examples.map((text) => (
            <button
              type="button"
              disabled={busy}
              key={text}
              onClick={() => {
                change(text);
                field.current?.focus();
              }}
            >
              {text}
            </button>
          ))}
        </section>
      )}
      <div className="edit-input-box">
        {selected && (
          <span className="region-chip">
            <Scan size={14} />
            <b>{selected.label}</b>
            <button
              type="button"
              disabled={busy}
              aria-label={zh ? '清除选区' : 'Clear selection'}
              onClick={picker?.close}
            >
              <X size={14} />
            </button>
          </span>
        )}
        <textarea
          ref={field}
          maxLength={direct ? 300 : 1200}
          rows={2}
          disabled={busy}
          value={value}
          onChange={(e) => change(e.target.value)}
          aria-label={label}
          placeholder={
            selected
              ? zh
                ? `只改「${selected.label}」，例如改成金色`
                : `Describe the change to ${selected.label}`
              : manualPickMode
                ? zh
                  ? '请先在图片上点选或拖框'
                  : 'Select an area on the image first'
                : placeholder ||
                  (zh
                    ? '想改哪里？例如，保留布局，把背景换成浅蓝色。'
                    : 'What would you like to change?')
          }
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <span>
          {onSelect && !picker?.autoDetect && (
            <button
              className="select-shortcut"
              type="button"
              aria-label={zh ? '在图片上选择元素' : 'Pick an image element'}
              title={zh ? '在图片上选择元素' : 'Pick an image element'}
              disabled={busy}
              aria-pressed={picker?.active}
              onClick={onSelect}
            >
              <Scan size={16} />
            </button>
          )}
          <small>
            {selected || manualPickMode
              ? zh
                ? '局部修改 · '
                : 'Area edit · '
              : direct
                ? zh
                  ? '修改这张 · '
                  : 'Edit image · '
                : zh
                  ? '如需重新出图 · '
                  : 'If redrawn · '}
            {price}
          </small>
          <button
            type="submit"
            aria-label={zh ? '发送修改要求' : 'Send edit'}
            disabled={!value.trim() || blocked}
          >
            {busy ? <Loader2 className="animate-spin" size={16} /> : <ArrowUp size={18} />}
          </button>
        </span>
      </div>
    </form>
  );
}
