import React, { useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import ResetCodeForm, { FormError, primaryButton, secondaryButton } from './ResetCodeForm';
import { requestPasswordCode, resetPasswordWithCode } from '../services/adminApi';

/** Login page: asks for the account, emails a code, then sets a new password with it. */
export default function ForgotPasswordForm({ initialUserId = '', onBack, onDone }) {
  const [userId, setUserId] = useState(initialUserId);
  const [notice, setNotice] = useState(''); // set once a code was requested
  const [error, setError] = useState('');
  const [isSending, setIsSending] = useState(false);
  const cleanUserId = userId.trim();

  const handleSend = async (e) => {
    e.preventDefault();
    if (isSending) return;
    if (!cleanUserId) {
      setError('Enter your User ID or email.');
      return;
    }
    setIsSending(true);
    setError('');
    try {
      setNotice((await requestPasswordCode(cleanUserId)).message);
    } catch (err) {
      setError(err?.response?.data?.message || 'Something went wrong. Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <>
      <div className="pb-[1.2vw] mb-[1.3vw] border-b border-gray-100">
        <h1 className="text-[1.94vw] font-bold text-slate-900 tracking-tight leading-tight">Forgot password?</h1>
        <p className="text-[0.85vw] text-slate-500 mt-[0.4vw] leading-relaxed">
          {notice
            ? 'Enter the OTP and choose a new password.'
            : 'We will send a 6-digit One-Time Password (OTP) to the email of your account.'}
        </p>
      </div>

      {notice ? (
        <ResetCodeForm
          notice={notice}
          onResend={() => requestPasswordCode(cleanUserId)}
          onSubmit={async (code, newPassword) => {
            await resetPasswordWithCode(cleanUserId, code, newPassword);
            onDone(cleanUserId);
          }}
          onCancel={onBack}
          cancelText="Back to Sign In"
        />
      ) : (
        <form onSubmit={handleSend} className="flex flex-col gap-[1.2vw]">
          <FormError>{error}</FormError>
          <div>
            <label htmlFor="reset-user-id" className="block text-[0.8vw] font-medium text-slate-700 mb-[0.42vw]">
              User ID or Email
            </label>
            <input
              id="reset-user-id"
              type="text"
              value={userId}
              onChange={(e) => {
                setUserId(e.target.value);
                setError('');
              }}
              placeholder="Enter your User ID or email"
              autoComplete="username"
              autoFocus
              disabled={isSending}
              className="w-full px-[1.11vw] py-[0.69vw] bg-white border border-slate-200 rounded-[0.55vw] text-[0.95vw] text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#EC5137] focus:ring-1 focus:ring-[#EC5137] transition disabled:opacity-60"
            />
          </div>
          <div className="flex items-center gap-[0.8vw]">
            <button type="submit" disabled={isSending} className={primaryButton}>
              {isSending ? <Loader2 className="w-[0.9vw] h-[0.9vw] animate-spin" /> : <Send className="w-[0.9vw] h-[0.9vw]" />}
              <span>{isSending ? 'Sending OTP...' : 'Send Verification OTP'}</span>
            </button>
            <button type="button" onClick={onBack} disabled={isSending} className={secondaryButton}>
              Back to Sign In
            </button>
          </div>
        </form>
      )}
    </>
  );
}
