import { useEffect, useState } from 'react';
import { ArrowRight, Github, KeyRound, Mail, X } from 'lucide-react';
import type { Locale } from '../i18n/dictionary';
import { sendEmailOtp, verifyEmailOtp, type AuthUser } from '../lib/authClient';

interface AuthModalProps {
  open: boolean;
  locale: Locale;
  githubEnabled: boolean;
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

export function AuthModal({
  open,
  locale,
  githubEnabled,
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const isZh = locale === 'zh';
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [devCodeHint, setDevCodeHint] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (!open) {
      setError('');
      setDevCodeHint(null);
      setCode('');
      setStep('email');
    }
  }, [open]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  if (!open) return null;

  const handleSendCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');
    setDevCodeHint(null);
    const trimmed = email.trim();
    if (!trimmed) {
      setError(isZh ? '请输入有效邮箱地址' : 'Enter a valid email address.');
      return;
    }
    setLoading(true);
    try {
      const res = await sendEmailOtp(trimmed);
      if (!res.ok) {
        setError(res.error || (isZh ? '验证码发送失败' : 'Failed to send code.'));
        return;
      }
      setStep('code');
      setCooldown(45);
      if (res.devCode) {
        setDevCodeHint(res.devCode);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanCode = code.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setError(isZh ? '请输入 6 位数字验证码' : 'Enter the 6-digit verification code.');
      return;
    }
    setLoading(true);
    try {
      const res = await verifyEmailOtp(email.trim(), cleanCode);
      if (!res.ok || !res.user) {
        setError(res.error || (isZh ? '验证码无效或已过期' : 'Invalid or expired code.'));
        return;
      }
      onAuthenticated(res.user);
      onClose();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(14, 14, 16, 0.72)', backdropFilter: 'blur(8px)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border p-6 sm:p-7 shadow-2xl"
        style={{
          backgroundColor: 'var(--lc-dark-surface)',
          borderColor: 'var(--lc-dark-border)',
          color: 'var(--lc-dark-ink)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <div
              className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-mono mb-3"
              style={{
                borderColor: 'var(--lc-dark-border)',
                color: 'var(--lc-dark-muted)',
              }}
            >
              <KeyRound className="w-3 h-3" />
              {isZh ? '登录即赠 $1.00 MCP 体验金' : '$1.00 Free MCP Credit Included'}
            </div>
            <h2 className="text-xl font-semibold tracking-tight">
              {isZh ? '登录 LaunchCraft Studio' : 'Sign in to LaunchCraft'}
            </h2>
            <p className="text-xs mt-1" style={{ color: 'var(--lc-dark-muted)' }}>
              {isZh
                ? '6 位邮箱验证码无密码登录，自动签发 $1.00 MCP 密钥'
                : 'Passwordless 6-digit email code — auto-issues your $1.00 MCP key.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg border transition-colors hover:opacity-80"
            style={{
              borderColor: 'var(--lc-dark-border)',
              color: 'var(--lc-dark-muted)',
            }}
            aria-label={isZh ? '关闭' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {step === 'email' ? (
          <form onSubmit={handleSendCode} className="mt-6 space-y-3.5">
            <label className="block">
              <span
                className="text-[11px] font-mono uppercase tracking-wider"
                style={{ color: 'var(--lc-dark-muted)' }}
              >
                {isZh ? '邮箱地址' : 'Email Address'}
              </span>
              <div className="relative mt-1.5">
                <Mail
                  className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--lc-dark-muted)' }}
                />
                <input
                  type="email"
                  required
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border pl-10 pr-3.5 py-2.5 text-sm outline-none transition-colors"
                  style={{
                    backgroundColor: 'var(--lc-dark-bg)',
                    borderColor: 'var(--lc-dark-border)',
                    color: 'var(--lc-dark-ink)',
                  }}
                />
              </div>
            </label>

            {error && (
              <p className="text-xs px-3 py-2 rounded-lg border" style={{ borderColor: 'var(--lc-status-err)', color: 'var(--lc-status-err)' }}>
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
              style={{
                backgroundColor: 'var(--lc-dark-ink)',
                color: 'var(--lc-dark-bg)',
              }}
            >
              {loading
                ? isZh
                  ? '发送中...'
                  : 'Sending...'
                : isZh
                  ? '发送 6 位验证码'
                  : 'Send 6-Digit Code'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerify} className="mt-6 space-y-3.5">
            <div className="text-xs" style={{ color: 'var(--lc-dark-muted)' }}>
              {isZh ? `已向 ${email} 发送 6 位验证码` : `We sent a 6-digit code to ${email}`}
              <button
                type="button"
                onClick={() => {
                  setStep('email');
                  setError('');
                }}
                className="ml-2 underline hover:opacity-80"
                style={{ color: 'var(--lc-dark-ink)' }}
              >
                {isZh ? '更换邮箱' : 'Change'}
              </button>
            </div>

            {devCodeHint && (
              <div
                className="rounded-lg border px-3 py-2 text-xs font-mono"
                style={{
                  backgroundColor: 'var(--lc-dark-bg)',
                  borderColor: 'var(--lc-dark-border)',
                  color: 'var(--lc-dark-ink)',
                }}
              >
                {isZh ? `本地开发验证码：${devCodeHint}` : `Local dev code: ${devCodeHint}`}
              </div>
            )}

            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              className="w-full rounded-xl border px-4 py-3 text-center font-mono text-2xl tracking-[0.35em] outline-none"
              style={{
                backgroundColor: 'var(--lc-dark-bg)',
                borderColor: 'var(--lc-dark-border)',
                color: 'var(--lc-dark-ink)',
              }}
            />

            {error && (
              <p className="text-xs px-3 py-2 rounded-lg border" style={{ borderColor: 'var(--lc-status-err)', color: 'var(--lc-status-err)' }}>
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading || code.length < 6}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
              style={{
                backgroundColor: 'var(--lc-dark-ink)',
                color: 'var(--lc-dark-bg)',
              }}
            >
              {loading
                ? isZh
                  ? '验证中...'
                  : 'Verifying...'
                : isZh
                  ? '验证并进入 Studio'
                  : 'Verify & Enter Studio'}
            </button>

            <button
              type="button"
              disabled={cooldown > 0 || loading}
              onClick={() => void handleSendCode()}
              className="w-full text-center text-xs py-1 disabled:opacity-40 hover:underline"
              style={{ color: 'var(--lc-dark-muted)' }}
            >
              {cooldown > 0
                ? isZh
                  ? `${cooldown}s 后可重新发送`
                  : `Resend code in ${cooldown}s`
                : isZh
                  ? '重新发送验证码'
                  : 'Resend verification code'}
            </button>
          </form>
        )}

        {githubEnabled && (
          <>
            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1" style={{ backgroundColor: 'var(--lc-dark-border)' }} />
              <span className="text-[11px] font-mono" style={{ color: 'var(--lc-dark-muted)' }}>
                OR
              </span>
              <div className="h-px flex-1" style={{ backgroundColor: 'var(--lc-dark-border)' }} />
            </div>
            <a
              href="/api/auth/github"
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition-opacity hover:opacity-85"
              style={{
                borderColor: 'var(--lc-dark-border)',
                backgroundColor: 'var(--lc-dark-bg)',
                color: 'var(--lc-dark-ink)',
              }}
            >
              <Github className="w-4 h-4" />
              {isZh ? '使用 GitHub 一键登录' : 'Continue with GitHub'}
            </a>
          </>
        )}
      </div>
    </div>
  );
}
