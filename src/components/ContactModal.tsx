import { useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, Mail, X } from 'lucide-react';
import type { Locale } from '../i18n/dictionary';

interface ContactModalProps {
  open: boolean;
  locale: Locale;
  onClose: () => void;
}

const SUPPORT_EMAIL = 'rwecho@live.com';
const GITHUB_ISSUES_URL = 'https://github.com/monster-echo/LaunchCraft/issues';

export function ContactModal({ open, locale, onClose }: ContactModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const zh = locale === 'zh';
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open) {
      if (!el.open) el.showModal();
      setCopied(false);
    } else if (el.open) {
      el.close();
    }
  }, [open]);

  if (!open) {
    return <dialog ref={dialogRef} className="lc-dialog" aria-hidden="true" />;
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      const input = document.createElement('input');
      input.value = SUPPORT_EMAIL;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="lc-dialog"
      aria-labelledby="contact-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <h2 id="contact-modal-title" className="text-xl font-bold tracking-tight text-slate-900">
            {zh ? '联系我们' : 'Contact LaunchCraft'}
          </h2>
          <p className="mt-1 text-xs text-slate-500 leading-relaxed">
            {zh
              ? '遇到问题、账单咨询或合作建议，欢迎发邮件联系我们。'
              : 'Questions, billing support, or feedback — reach us directly by email or GitHub.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={zh ? '关闭' : 'Close'}
          className="p-2 -mr-2 -mt-1 rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
        >
          <X size={18} />
        </button>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Mail size={16} className="text-slate-500 shrink-0" />
          <span className="text-sm font-mono font-semibold text-slate-900 select-all truncate">
            {SUPPORT_EMAIL}
          </span>
        </div>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 shrink-0 transition-colors"
        >
          {copied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
          <span>{copied ? (zh ? '已复制' : 'Copied') : zh ? '复制邮箱' : 'Copy'}</span>
        </button>
      </div>

      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <a
          href={`mailto:${SUPPORT_EMAIL}`}
          className="lc-primary !min-h-[42px] !text-xs inline-flex items-center justify-center gap-1.5"
        >
          <Mail size={15} />
          <span>{zh ? '打开本地邮件软件' : 'Open Mail App'}</span>
        </a>
        <a
          href={GITHUB_ISSUES_URL}
          target="_blank"
          rel="noreferrer noopener"
          className="h-[42px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          <ExternalLink size={14} />
          <span>{zh ? '提交 GitHub Issue' : 'GitHub Issues'}</span>
        </a>
      </div>
    </dialog>
  );
}
