import React, { useEffect, useState } from 'react';
import { Check, CheckCircle2, CircleAlert, Loader2 } from 'lucide-react';
import PasswordField from './PasswordField';
import { PASSWORD_HINT, validatePassword } from '../utils/passwordPolicy';

const RESEND_SECONDS = 60;

export const primaryButton =
  'flex items-center justify-center gap-[0.45vw] bg-[#EC5137] hover:bg-[#d94128] disabled:opacity-50 disabled:cursor-not-allowed text-white text-[0.78vw] font-medium px-[1.4vw] py-[0.55vw] rounded-[0.5vw] shadow-xs transition cursor-pointer active:scale-[0.98]';
export const secondaryButton =
  'px-[1.1vw] py-[0.55vw] rounded-[0.5vw] border border-gray-200 text-gray-700 hover:bg-gray-50 disabled:opacity-50 text-[0.78vw] font-medium transition-colors cursor-pointer shadow-xs';

export function FormError({ children }) {
  if (!children) return null;
  return (
    <div role="alert" className="p-[0.8vw] bg-[#FEF2F2] border border-[#FCA5A5] rounded-[0.6vw] flex items-center gap-[0.6vw] text-[#DC2626] text-[0.76vw]">
      <CircleAlert className="w-[1vw] h-[1vw] shrink-0" />
      <span>{children}</span>
    </div>
  );
}

/**
 * Second step of a password reset: the emailed code and the new password.
 * `onResend` and `onSubmit(code, newPassword)` return promises; their errors are shown here.
 */
export default function ResetCodeForm({ notice, onResend, onSubmit, onCancel, cancelText = 'Cancel' }) {
  const [form, setForm] = useState({ code: '', next: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [isBusy, setIsBusy] = useState(false);
  const [waitSeconds, setWaitSeconds] = useState(RESEND_SECONDS);

  useEffect(() => {
    if (waitSeconds <= 0) return undefined;
    const timer = setTimeout(() => setWaitSeconds(waitSeconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [waitSeconds]);

  const setField = (name) => (value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors({});
  };

  const run = async (action) => {
    setIsBusy(true);
    setErrors({});
    try {
      await action();
    } catch (err) {
      const { message, field } = err?.response?.data || {};
      const key = { code: 'code', newPassword: 'next' }[field] || 'form';
      setErrors({ [key]: message || 'Something went wrong. Please try again.' });
    } finally {
      setIsBusy(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (isBusy) return;
    const found = {
      code: /^\d{6}$/.test(form.code) ? '' : 'Enter the 6-digit OTP from the email.',
      next: validatePassword(form.next),
      confirm: form.confirm === form.next ? '' : 'Passwords do not match.'
    };
    if (found.code || found.next || found.confirm) setErrors(found);
    else run(() => onSubmit(form.code, form.next));
  };

  const handleResend = () =>
    run(async () => {
      await onResend();
      setField('code')('');
      setWaitSeconds(RESEND_SECONDS);
    });

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-[1.2vw]">
      <FormError>{errors.form}</FormError>

      <div className="p-[0.85vw] bg-emerald-50 border border-emerald-200 rounded-[0.6vw] flex items-center justify-between gap-[0.8vw] text-[#15803D] text-[0.76vw]">
        <div className="flex items-center gap-[0.5vw]">
          <CheckCircle2 className="w-[1vw] h-[1vw] shrink-0" />
          <span>{notice}</span>
        </div>
        {waitSeconds > 0 ? (
          <span className="text-[0.72vw] text-emerald-700 font-medium shrink-0">Resend in {waitSeconds}s</span>
        ) : (
          <button
            type="button"
            onClick={handleResend}
            disabled={isBusy}
            className="text-[0.72vw] underline font-semibold cursor-pointer hover:text-emerald-900 shrink-0"
          >
            Resend OTP
          </button>
        )}
      </div>

      <div className="flex flex-col gap-[0.35vw]">
        <label htmlFor="reset-code" className="text-[#334155] font-semibold text-[0.8vw]">
          Enter 6-Digit OTP <span className="text-red-500">*</span>
        </label>
        <input
          id="reset-code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="• • • • • •"
          value={form.code}
          onChange={(e) => setField('code')(e.target.value.replace(/\D/g, ''))}
          aria-invalid={Boolean(errors.code)}
          aria-describedby="reset-code-help"
          autoFocus
          disabled={isBusy}
          className={`w-full px-[1vw] py-[0.55vw] tracking-[0.4em] text-center text-[1.1vw] font-bold rounded-[0.5vw] border ${errors.code ? 'border-red-400' : 'border-gray-200'} focus:outline-none focus:border-[#EC5137] focus:ring-1 focus:ring-[#EC5137] bg-[#fafafa] text-gray-800 shadow-xs disabled:opacity-60`}
        />
        <span id="reset-code-help" className={errors.code ? 'text-[0.72vw] text-red-500 font-medium' : 'text-[0.7vw] text-gray-400'}>
          {errors.code || 'Check your inbox or spam folder. The OTP is valid for 10 minutes.'}
        </span>
      </div>

      <PasswordField
        label="New Password"
        value={form.next}
        onChange={setField('next')}
        error={errors.next}
        hint={PASSWORD_HINT}
        disabled={isBusy}
      />
      <PasswordField
        label="Confirm Password"
        value={form.confirm}
        onChange={setField('confirm')}
        error={errors.confirm}
        disabled={isBusy}
      />

      <div className="flex items-center gap-[0.8vw] pt-[0.2vw]">
        <button type="submit" disabled={isBusy} className={primaryButton}>
          {isBusy ? <Loader2 className="w-[0.9vw] h-[0.9vw] animate-spin" /> : <Check className="w-[0.9vw] h-[0.9vw]" />}
          <span>{isBusy ? 'Please wait...' : 'Set Password'}</span>
        </button>
        <button type="button" onClick={onCancel} disabled={isBusy} className={secondaryButton}>
          {cancelText}
        </button>
      </div>
    </form>
  );
}
