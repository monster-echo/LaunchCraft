import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck, User as UserIcon, X } from 'lucide-react';
import { DICTIONARY, type Locale } from '../i18n/dictionary';
import { registerWithPassword, sendEmailOtp, type AuthUser } from '../lib/apiClient';

interface RegisterModalProps {
  open: boolean;
  locale: Locale;
  onClose: () => void;
  onSuccess: (user: AuthUser) => void;
  onSwitchToLogin: () => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function RegisterModal({
  open,
  locale,
  onClose,
  onSuccess,
  onSwitchToLogin,
}: RegisterModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const t = DICTIONARY[locale].auth;
  const zh = locale === 'zh';

  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [sending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open) {
      if (!el.open) el.showModal();
      setError('');
      setInfo('');
    } else if (el.open) {
      el.close();
    }
  }, [open]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  if (!open) {
    return <dialog ref={dialogRef} className="lc-dialog" aria-hidden="true" />;
  }

  const normalizedEmail = email.trim().toLowerCase();

  const handleSendOtp = async () => {
    if (sending || cooldown > 0) return;
    if (!EMAIL_RE.test(normalizedEmail) || normalizedEmail.length > 254) {
      setError(t.invalidEmail);
      return;
    }
    setSending(true);
    setError('');
    setInfo('');
    try {
      const res = await sendEmailOtp(normalizedEmail);
      if (!res.ok) {
        if (res.retryAfterSeconds && res.retryAfterSeconds > 0) {
          setCooldown(res.retryAfterSeconds);
        }
        setError(res.error || (zh ? '验证码发送失败，请稍后重试。' : 'Failed to send code.'));
        return;
      }
      setCooldown(res.resendAfterSeconds ?? 60);
      setCode('');
      setInfo(t.codeSentToast);
    } catch {
      setError(zh ? '网络异常，无法发送验证码。' : 'Network error while sending code.');
    } finally {
      setSending(false);
    }
  };

  const handleRegister = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    if (!EMAIL_RE.test(normalizedEmail) || normalizedEmail.length > 254) {
      setError(t.invalidEmail);
      return;
    }
    const cleanedCode = code.replace(/\D/g, '').slice(0, 6);
    if (!/^\d{6}$/.test(cleanedCode)) {
      setError(t.invalidCode);
      return;
    }
    if (password.length < 8 || password.length > 128) {
      setError(t.passwordTooShort);
      return;
    }
    if (password !== confirmPassword) {
      setError(t.passwordMismatch);
      return;
    }

    setSubmitting(true);
    setError('');
    setInfo('');
    try {
      const res = await registerWithPassword(
        normalizedEmail,
        cleanedCode,
        password,
        displayName.trim() || undefined
      );
      if (!res.ok || !res.user) {
        setError(res.error || (zh ? '注册失败，请检查验证码后重试。' : 'Registration failed.'));
        return;
      }
      setCode('');
      setPassword('');
      setConfirmPassword('');
      onSuccess(res.user);
      onClose();
    } catch {
      setError(zh ? '网络异常，注册失败。' : 'Network error during registration.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="lc-dialog"
      aria-labelledby="register-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <div className="flex items-start justify-between gap-4 mb-5">
        <div>
          <h2 id="register-modal-title" className="text-xl font-bold tracking-tight text-slate-900">
            {t.registerTitle}
          </h2>
          <p className="mt-1 text-xs text-slate-500 leading-relaxed">{t.registerSubtitle}</p>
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

      <form onSubmit={(e) => void handleRegister(e)} className="space-y-3.5">
        <label className="block text-xs font-semibold text-slate-700">
          {t.emailLabel}
          <div className="relative mt-1.5">
            <Mail
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type="email"
              required
              autoFocus
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.emailPlaceholder}
              className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
            />
          </div>
        </label>

        <label className="block text-xs font-semibold text-slate-700">
          {t.codeLabel}
          <div className="mt-1.5 flex items-center gap-2">
            <div className="relative flex-1">
              <ShieldCheck
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder={t.codePlaceholder}
                className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-300 text-sm font-mono tracking-[0.25em] text-slate-900 placeholder:text-slate-300 focus:outline-none focus:border-blue-600"
              />
            </div>
            <button
              type="button"
              disabled={sending || cooldown > 0 || !EMAIL_RE.test(normalizedEmail)}
              onClick={() => void handleSendOtp()}
              className="h-11 px-3.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {sending ? (
                <Loader2 size={14} className="animate-spin" />
              ) : cooldown > 0 ? (
                zh ? `${cooldown}s ${t.resendIn}` : `${t.resendIn} ${cooldown}s`
              ) : (
                t.sendCode
              )}
            </button>
          </div>
        </label>

        <label className="block text-xs font-semibold text-slate-700">
          {t.passwordLabel}
          <div className="relative mt-1.5">
            <Lock
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type={showPassword ? 'text' : 'password'}
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t.passwordPlaceholder}
              className="w-full h-11 pl-10 pr-10 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? (zh ? '隐藏密码' : 'Hide password') : zh ? '显示密码' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </label>

        <label className="block text-xs font-semibold text-slate-700">
          {t.confirmPasswordLabel}
          <div className="relative mt-1.5">
            <Lock
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type={showPassword ? 'text' : 'password'}
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder={t.confirmPasswordPlaceholder}
              className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
            />
          </div>
        </label>

        <label className="block text-xs font-semibold text-slate-700">
          {t.displayNameLabel}
          <div className="relative mt-1.5">
            <UserIcon
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type="text"
              maxLength={120}
              autoComplete="name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={t.displayNamePlaceholder}
              className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
            />
          </div>
        </label>

        <button
          type="submit"
          disabled={
            submitting ||
            !email.trim() ||
            code.replace(/\D/g, '').length !== 6 ||
            password.length < 8 ||
            !confirmPassword
          }
          className="lc-primary w-full !min-h-[44px] !text-sm"
        >
          {submitting ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              <span>{t.registering}</span>
            </>
          ) : (
            <span>{t.registerCta}</span>
          )}
        </button>
      </form>

      {info && (
        <p
          role="status"
          className="mt-3 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-700 leading-relaxed"
        >
          {info}
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 leading-relaxed"
        >
          {error}
        </p>
      )}

      <p className="mt-5 pt-4 border-t border-slate-100 text-center text-xs text-slate-500">
        {t.haveAccountPrompt}{' '}
        <button
          type="button"
          onClick={onSwitchToLogin}
          className="font-semibold text-blue-600 hover:underline"
        >
          {t.goToSignIn}
        </button>
      </p>
    </dialog>
  );
}
