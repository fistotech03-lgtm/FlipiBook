import React, { useState } from 'react';
import { ArrowLeft, Loader2, Mail, Send } from 'lucide-react';
import ChangePasswordForm from '../../components/ChangePasswordForm';
import ResetCodeForm, { FormError, primaryButton, secondaryButton } from '../../components/ResetCodeForm';
import { useAdmin } from '../../context/AdminContext';
import { changeOwnPasswordWithCode, sendOwnPasswordCode } from '../../services/adminApi';

/** Replaces the Settings page while the signed-in person sets a new password. */
export default function ResetPasswordView({ onBack }) {
  const { adminUser, refreshSession, showToast } = useAdmin();
  const [step, setStep] = useState('send'); // 'send' | 'code' | 'current'
  const [error, setError] = useState('');
  const [isSending, setIsSending] = useState(false);

  const handleSend = async () => {
    setIsSending(true);
    setError('');
    try {
      await sendOwnPasswordCode();
      setStep('code');
    } catch (err) {
      setError(err?.response?.data?.message || 'The OTP could not be sent. Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="w-full min-h-[calc(100vh-4vw)] flex flex-col font-sans text-slate-800 antialiased">
      <div className="flex items-center gap-[0.7vw]">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-[0.4vw] text-gray-600 hover:text-gray-900 bg-white hover:bg-gray-50 border border-gray-200 px-[0.9vw] py-[0.45vw] rounded-[0.5vw] shadow-xs text-[0.78vw] font-medium transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-[0.9vw] h-[0.9vw] text-gray-500" />
          <span>Back to Settings</span>
        </button>
        <span className="text-gray-300">|</span>
        <span className="text-[0.76vw] text-gray-500">Sign-in &amp; Security &gt; Reset Password</span>
      </div>

      <div className="flex-1 flex items-center justify-center py-[2vw]">
        <div className="w-full max-w-[38vw] bg-white border border-gray-200/80 rounded-[0.8vw] p-[2vw] shadow-xs">
          <div className="pb-[1.4vw] mb-[1.5vw] border-b border-gray-100">
            <h1 className="text-[1.25vw] font-bold text-gray-900 leading-tight">Reset Account Password</h1>
            <p className="text-[0.76vw] text-gray-500 mt-[0.25vw] leading-relaxed">
              Choose a new password for your admin account. Your other devices will be signed out.
            </p>
          </div>

          {step === 'send' && (
            <div className="flex flex-col gap-[1.3vw]">
              <FormError>{error}</FormError>
              <div className="bg-[#f8f9fa] border border-[#f0f2f5] rounded-[0.75vw] p-[1.1vw]">
                <span className="text-[0.68vw] text-gray-500 font-semibold uppercase tracking-wider">
                  Target Email Address
                </span>
                <div className="flex items-center gap-[0.6vw] mt-[0.5vw]">
                  <Mail className="w-[1.1vw] h-[1.1vw] text-gray-500 shrink-0" />
                  <span className="text-[0.85vw] font-semibold text-gray-800 break-all">{adminUser.email}</span>
                </div>
              </div>
              <p className="text-[0.76vw] text-gray-500 leading-relaxed">
                We will send a 6-digit One-Time Password (OTP) to your email to verify account ownership before you set
                your new password.
              </p>
              <div className="flex items-center gap-[0.8vw]">
                <button type="button" onClick={handleSend} disabled={isSending} className={primaryButton}>
                  {isSending ? <Loader2 className="w-[0.9vw] h-[0.9vw] animate-spin" /> : <Send className="w-[0.9vw] h-[0.9vw]" />}
                  <span>{isSending ? 'Sending OTP to Email...' : 'Send Verification OTP'}</span>
                </button>
                <button type="button" onClick={onBack} disabled={isSending} className={secondaryButton}>
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => setStep('current')}
                  disabled={isSending}
                  className="ml-auto text-[0.76vw] font-medium text-gray-600 hover:text-gray-900 underline cursor-pointer"
                >
                  Use current password instead
                </button>
              </div>
            </div>
          )}

          {step === 'code' && (
            <ResetCodeForm
              notice={<>6-digit OTP sent to <strong>{adminUser.email}</strong></>}
              onResend={sendOwnPasswordCode}
              onSubmit={async (code, newPassword) => {
                await changeOwnPasswordWithCode(code, newPassword);
                showToast('Password changed successfully', 'success');
                refreshSession();
                onBack();
              }}
              onCancel={onBack}
            />
          )}

          {step === 'current' && <ChangePasswordForm onDone={onBack} />}
        </div>
      </div>
    </div>
  );
}
