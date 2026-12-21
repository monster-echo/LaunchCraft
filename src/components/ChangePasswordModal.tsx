import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Loader2, Lock, X } from 'lucide-react';
import { DICTIONARY, type Locale } from '../i18n/dictionary';
import { changePassword, type AuthUser } from '../lib/apiClient';

interface ChangePasswordModalProps {
  open: boolean;
  locale: Locale;
  user: AuthUser | null;
  onClose: () => void;
  onSuccess: (user: AuthUser) => void;
}

export function ChangePasswordModal({
  open,
  locale,
  user,
  onClose,
  onSuccess,
}: ChangePasswordModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const t = DICTIONARY[locale].auth;
  const zh = locale === 'zh';
  const hasPassword = Boolean(user?.hasPassword);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open) {
      if (!el.open) el.showModal();
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setError('');
      setSuccessMsg('');
    } else if (el.open) {
      el.close();
    }
  }, [open]);

  if (!open || !user) {
    return <dialog ref={dialogRef} className="lc-dialog" aria-hidden="true" />;
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    if (hasPassword && !currentPassword) {
      setError(zh ? '请输入当前密码。' : 'Please enter your current password.');
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      setError(t.passwordTooShort);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(t.passwordMismatch);
      return;
    }
    if (hasPassword && currentPassword === newPassword) {
      setError(
        zh
          ? '新密码不能与当前密码相同。'
          : 'New password must be different from your current password.'
      );
      return;
    }

    setSubmitting(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await changePassword(newPassword, hasPassword ? currentPassword : undefined);
      if (!res.ok || !res.user) {
        setError(res.error || (zh ? '密码修改失败，请重试。' : 'Failed to update password.'));
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccessMsg(t.passwordUpdatedToast);
      onSuccess(res.user);
      window.setTimeout(() => {
        onClose();
      }, 900);
    } catch {
      setError(zh ? '网络异常，密码修改失败。' : 'Network error while updating password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="lc-dialog"
      aria-labelledby="change-password-modal-title"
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
          <h2 id="change-password-modal-title" className="text-xl font-bold tracking-tight text-slate-900">
            {hasPassword ? t.changePasswordTitle : t.setPasswordTitle}
          </h2>
          <p className="mt-1 text-xs text-slate-500 leading-relaxed">
            {hasPassword ? t.changePasswordSubtitle : t.setPasswordSubtitle}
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

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
        {hasPassword && (
          <label className="block text-xs font-semibold text-slate-700">
            {t.currentPasswordLabel}
            <div className="relative mt-1.5">
              <Lock
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoFocus
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder={t.currentPasswordPlaceholder}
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
        )}

        <label className="block text-xs font-semibold text-slate-700">
          {t.newPasswordLabel}
          <div className="relative mt-1.5">
            <Lock
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type={showPassword ? 'text' : 'password'}
              required
              autoFocus={!hasPassword}
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder={t.passwordPlaceholder}
              className="w-full h-11 pl-10 pr-10 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
            />
            {!hasPassword && (
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? (zh ? '隐藏密码' : 'Hide password') : zh ? '显示密码' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            )}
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

        <button
          type="submit"
          disabled={
            submitting ||
            (hasPassword && !currentPassword) ||
            newPassword.length < 8 ||
            !confirmPassword
          }
          className="lc-primary w-full !min-h-[44px] !text-sm"
        >
          {submitting ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              <span>{t.savingPassword}</span>
            </>
          ) : (
            <span>{hasPassword ? t.changePasswordCta : t.setPasswordCta}</span>
          )}
        </button>
      </form>

      {successMsg && (
        <p
          role="status"
          className="mt-3 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-700 leading-relaxed"
        >
          {successMsg}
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
    </dialog>
  );
}
