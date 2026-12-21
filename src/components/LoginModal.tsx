import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck, X } from 'lucide-react';
import { DICTIONARY, type Locale } from '../i18n/dictionary';
import {
  getAuthConfig,
  loadAndTriggerGoogleSignIn,
  loginWithPassword,
  sendEmailOtp,
  signInWithGoogleCredential,
  verifyEmailOtp,
  type AuthConfigResponse,
  type AuthUser,
} from '../lib/apiClient';
import { GoogleLogo } from './GoogleLogo';

interface LoginModalProps {
  open: boolean;
  locale: Locale;
  onClose: () => void;
  onSuccess: (user: AuthUser) => void;
  onSwitchToRegister: () => void;
  onSwitchToResetPassword: () => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginModal({
  open,
  locale,
  onClose,
  onSuccess,
  onSwitchToRegister,
  onSwitchToResetPassword,
}: LoginModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const t = DICTIONARY[locale].auth;
  const zh = locale === 'zh';

  const [method, setMethod] = useState<'password' | 'otp'>('password');
  const [otpStep, setOtpStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [sending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState('');
  const [authConfig, setAuthConfig] = useState<AuthConfigResponse | null>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open) {
      if (!el.open) el.showModal();
      setError('');
      if (!authConfig) {
        void getAuthConfig()
          .then((cfg) => setAuthConfig(cfg))
          .catch(() =>
            setAuthConfig({ googleEnabled: false, emailOtpEnabled: true, passwordEnabled: true })
          );
      }
    } else if (el.open) {
      el.close();
    }
  }, [open, authConfig]);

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

  const finishSuccess = (user: AuthUser) => {
    setPassword('');
    setCode('');
    setOtpStep('email');
    setError('');
    onSuccess(user);
    onClose();
  };

  const handlePasswordLogin = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    if (!EMAIL_RE.test(normalizedEmail) || normalizedEmail.length > 254) {
      setError(t.invalidEmail);
      return;
    }
    if (!password) {
      setError(t.passwordTooShort);
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await loginWithPassword(normalizedEmail, password);
      if (!res.ok || !res.user) {
        setError(res.error || (zh ? '邮箱或密码错误。' : 'Invalid email or password.'));
        return;
      }
      finishSuccess(res.user);
    } catch {
      setError(zh ? '网络异常，登录失败。' : 'Network error while signing in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendOtp = async (event?: FormEvent) => {
    event?.preventDefault();
    if (sending || cooldown > 0) return;
    if (!EMAIL_RE.test(normalizedEmail) || normalizedEmail.length > 254) {
      setError(t.invalidEmail);
      return;
    }
    setSending(true);
    setError('');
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
      setOtpStep('code');
    } catch {
      setError(zh ? '网络异常，无法发送验证码。' : 'Network error while sending code.');
    } finally {
      setSending(false);
    }
  };

  const handleVerifyOtp = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const cleanedCode = code.replace(/\D/g, '').slice(0, 6);
    if (!/^\d{6}$/.test(cleanedCode)) {
      setError(t.invalidCode);
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await verifyEmailOtp(normalizedEmail, cleanedCode);
      if (!res.ok || !res.user) {
        setError(res.error || (zh ? '验证码无效或已过期。' : 'Invalid or expired code.'));
        return;
      }
      finishSuccess(res.user);
    } catch {
      setError(zh ? '验证失败，请稍后重试。' : 'Verification failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleContinueWithGoogle = async () => {
    if (googleBusy || submitting || !authConfig?.googleClientId) return;
    setGoogleBusy(true);
    setError('');
    await loadAndTriggerGoogleSignIn(
      authConfig.googleClientId,
      async (credential) => {
        setSubmitting(true);
        try {
          const res = await signInWithGoogleCredential(credential);
          if (!res.ok || !res.user) {
            setError(res.error || t.googleBlockedHint);
            return;
          }
          finishSuccess(res.user);
        } catch {
          setError(t.googleBlockedHint);
        } finally {
          setSubmitting(false);
          setGoogleBusy(false);
        }
      },
      () => {
        setGoogleBusy(false);
        setError(t.googleBlockedHint);
      }
    );
    setGoogleBusy(false);
  };

  return (
    <dialog
      ref={dialogRef}
      className="lc-dialog"
      aria-labelledby="login-modal-title"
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
          <h2 id="login-modal-title" className="text-xl font-bold tracking-tight text-slate-900">
            {t.title}
          </h2>
          <p className="mt-1 text-xs text-slate-500 leading-relaxed">{t.subtitle}</p>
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

      <div
        role="tablist"
        aria-label={zh ? '登录方式' : 'Sign in method'}
        className="grid grid-cols-2 gap-1 p-1 mb-4 rounded-xl bg-slate-100"
      >
        {(
          [
            ['password', t.tabPassword],
            ['otp', t.tabOtp],
          ] as const
        ).map(([id, label]) => {
          const active = method === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setMethod(id);
                setOtpStep('email');
                setError('');
              }}
              className={`h-8 rounded-lg text-xs font-semibold transition-colors ${
                active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {method === 'password' ? (
        <form onSubmit={(e) => void handlePasswordLogin(e)} className="space-y-3.5">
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
            {t.passwordLabel}
            <div className="relative mt-1.5">
              <Lock
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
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

          <div className="flex justify-end">
            <button
              type="button"
              onClick={onSwitchToResetPassword}
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              {t.forgotPassword}
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting || !email.trim() || !password}
            className="lc-primary w-full !min-h-[44px] !text-sm"
          >
            {submitting ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>{t.signingIn}</span>
              </>
            ) : (
              <span>{t.signInWithPasswordCta}</span>
            )}
          </button>
        </form>
      ) : otpStep === 'email' ? (
        <form onSubmit={(e) => void handleSendOtp(e)} className="space-y-4">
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

          <button
            type="submit"
            disabled={sending || !email.trim()}
            className="lc-primary w-full !min-h-[44px] !text-sm"
          >
            {sending ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>{t.sendingCode}</span>
              </>
            ) : (
              <span>{t.sendCode}</span>
            )}
          </button>
        </form>
      ) : (
        <form onSubmit={(e) => void handleVerifyOtp(e)} className="space-y-4">
          <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-600 flex items-center justify-between gap-2">
            <span className="truncate">
              {t.codeSentHint}{' '}
              <strong className="text-slate-900 font-semibold">{normalizedEmail}</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                setOtpStep('email');
                setError('');
              }}
              className="text-blue-600 hover:underline font-medium shrink-0"
            >
              {t.changeEmail}
            </button>
          </div>

          <label className="block text-xs font-semibold text-slate-700">
            {t.codeLabel}
            <div className="relative mt-1.5">
              <ShieldCheck
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder={t.codePlaceholder}
                className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-slate-300 text-base font-mono tracking-[0.35em] text-slate-900 placeholder:text-slate-300 focus:outline-none focus:border-blue-600"
              />
            </div>
          </label>

          <button
            type="submit"
            disabled={submitting || code.replace(/\D/g, '').length !== 6}
            className="lc-primary w-full !min-h-[44px] !text-sm"
          >
            {submitting ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>{t.verifying}</span>
              </>
            ) : (
              <span>{t.verifyCta}</span>
            )}
          </button>

          <div className="flex items-center justify-between text-xs text-slate-500">
            <button
              type="button"
              disabled={sending || cooldown > 0}
              onClick={() => void handleSendOtp()}
              className="font-medium text-blue-600 hover:underline disabled:text-slate-400 disabled:no-underline"
            >
              {cooldown > 0
                ? zh
                  ? `${cooldown}s ${t.resendIn}`
                  : `${t.resendIn} ${cooldown}s`
                : t.resendCode}
            </button>
          </div>
        </form>
      )}

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 leading-relaxed"
        >
          {error}
        </p>
      )}

      {authConfig?.googleEnabled && authConfig.googleClientId && (
        <div className="mt-5">
          <div className="relative flex items-center justify-center mb-4">
            <div className="border-t border-slate-200 w-full" />
            <span className="bg-white px-3 text-[11px] uppercase tracking-wider text-slate-400">
              {t.divider}
            </span>
          </div>

          <button
            type="button"
            disabled={googleBusy}
            onClick={() => void handleContinueWithGoogle()}
            className="w-full h-11 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
          >
            {googleBusy ? <Loader2 size={16} className="animate-spin" /> : <GoogleLogo size={16} />}
            <span>{googleBusy ? t.loadingGoogle : t.continueWithGoogle}</span>
          </button>
        </div>
      )}

      <p className="mt-5 pt-4 border-t border-slate-100 text-center text-xs text-slate-500">
        {t.noAccountPrompt}{' '}
        <button
          type="button"
          onClick={onSwitchToRegister}
          className="font-semibold text-blue-600 hover:underline"
        >
          {t.goToRegister}
        </button>
      </p>
    </dialog>
  );
}
