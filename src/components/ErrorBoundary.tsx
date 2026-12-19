import React from 'react';
import type { Locale } from '../i18n/dictionary';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  locale?: Locale;
}

interface State {
  hasError: boolean;
  message: string;
}

function detectDefaultLocale(): Locale {
  if (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('zh')) {
    return 'zh';
  }
  return 'en';
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, State> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || '',
    };
  }

  componentDidCatch(error: Error) {
    console.error('LaunchCraft ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      const locale = this.props.locale ?? detectDefaultLocale();
      const isZh = locale === 'zh';
      const fallbackMessage = isZh
        ? '工作台遇到未预期异常，请重新加载恢复。'
        : 'The workspace encountered an unexpected error. Reload to recover.';

      return (
        <div className="min-h-screen bg-[var(--lc-studio-bg)] text-[var(--lc-studio-ink)] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[var(--lc-studio-surface)] border border-[var(--lc-studio-border)] rounded-2xl p-8 space-y-5">
            <div className="flex items-center gap-2.5">
              <span
                className="w-2 h-2 rounded-full bg-[var(--lc-status-err)] shrink-0"
                aria-hidden="true"
              />
              <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--lc-studio-muted)]">
                LaunchCraft · {isZh ? '恢复模式' : 'Recovery'}
              </span>
            </div>

            <div className="space-y-2">
              <h1 className="text-xl font-bold tracking-tight text-[var(--lc-studio-ink)] font-display">
                {isZh ? '工作台状态异常' : 'Workspace Interrupted'}
              </h1>
              <p className="text-sm text-[var(--lc-studio-muted)] leading-relaxed">
                {this.state.message || fallbackMessage}
              </p>
              <p className="text-xs text-[var(--lc-studio-muted)] opacity-80">
                {isZh
                  ? 'Workspace interrupted — reload to restore your local IndexedDB session.'
                  : '工作台状态异常 — 重新加载以恢复本地持久化会话。'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="h-9 px-4 text-xs font-semibold text-[var(--lc-accent-contrast)] bg-[var(--lc-accent)] rounded-lg hover:opacity-90 transition-opacity"
            >
              {isZh ? '重新加载工作台 / Reload' : 'Reload Workspace / 重新加载'}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
