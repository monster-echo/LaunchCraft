import { ArrowUp, ImagePlus, Loader2, Scan, X } from 'lucide-react';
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
  attachments?: string[];
  uploadingAttachments?: boolean;
  onAddFiles?: (files: FileList | File[]) => void;
  onRemoveAttachment?: (index: number) => void;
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
  attachments = [],
  uploadingAttachments = false,
  onAddFiles,
  onRemoveAttachment,
}: Props) {
  const selected = picker?.selection;
  const manualPickMode = Boolean(picker?.active && !picker?.autoDetect);
  const blocked = busy || uploadingAttachments || Boolean(manualPickMode && !selected);
  const field = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const examples =
    suggestions && suggestions.length > 0
      ? suggestions
      : zh
        ? ['帮我推荐 2 个合适的对标模板', '标题再短一点更有冲击力', '把背景换成高级深蓝渐变']
        : ['Recommend 2 benchmark templates', 'Make the headline punchier', 'Change the background to deep navy'];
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
        {attachments.length > 0 && (
          <div className="composer-attachments">
            {attachments.map((url, idx) => (
              <div className="composer-attachment-item" key={`${url}_${idx}`}>
                <img src={url} alt={zh ? `参考图 ${idx + 1}` : `Reference ${idx + 1}`} />
                {onRemoveAttachment && (
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={zh ? '移除参考图' : 'Remove reference image'}
                    onClick={() => onRemoveAttachment(idx)}
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            ))}
          </div>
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
                    ? '想怎么改或生成？可直接粘贴参考图，确认方案后再扣积分…'
                    : 'Describe your edit or paste a reference image. Credits only apply after you confirm…')
          }
          onPaste={(e) => {
            if (!onAddFiles || busy || attachments.length >= 3) return;
            const items = Array.from(e.clipboardData?.items || []);
            const imgFiles = items
              .filter((item) => item.type.startsWith('image/'))
              .map((item) => item.getAsFile())
              .filter((f): f is File => Boolean(f));
            if (imgFiles.length > 0) {
              e.preventDefault();
              onAddFiles(imgFiles);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <span>
          <div className="composer-left-tools">
            {onAddFiles && !selected && (
              <>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  hidden
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      onAddFiles(e.target.files);
                    }
                    e.target.value = '';
                  }}
                />
                <button
                  className="attach-shortcut"
                  type="button"
                  aria-label={zh ? '上传参考图（最多3张）' : 'Attach reference image (up to 3)'}
                  title={zh ? '上传参考图（最多3张，也支持 Ctrl/Cmd+V 粘贴）' : 'Attach reference image (up to 3, or paste)'}
                  disabled={busy || uploadingAttachments || attachments.length >= 3}
                  onClick={() => fileRef.current?.click()}
                >
                  {uploadingAttachments ? <Loader2 className="animate-spin" size={15} /> : <ImagePlus size={16} />}
                </button>
              </>
            )}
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
                    ? '确认出图时 · '
                    : 'On confirm · '}
              {price}
            </small>
          </div>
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
