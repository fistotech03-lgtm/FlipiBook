import React, { useState, useEffect, useRef } from 'react';
import { Icon } from '@iconify/react';
import axios from 'axios';
import { useAuth } from '../../../store/hooks';
import { getInitialUser } from '../../../utils/auth/authUtils';

const ChangePassword = ({ userEmail = '', onBack, onSuccess }) => {
  const { user: authUser } = useAuth();
  const initUser = getInitialUser();
  const resolvedEmail = (
    userEmail ||
    authUser?.emailId ||
    authUser?.email ||
    initUser?.emailId ||
    initUser?.email ||
    ''
  )
    .trim()
    .toLowerCase();

  const [mode, setMode] = useState('change'); // 'change' | 'forgot'
  const [form, setForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Forgot Password OTP state
  const [isOtpSent, setIsOtpSent] = useState(false);
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [timer, setTimer] = useState(60);
  const [isResending, setIsResending] = useState(false);
  const otpInputRefs = useRef([]);

  const backendUrl = import.meta.env.VITE_BACKEND_URL || '';

  useEffect(() => {
    if (!isOtpSent || timer <= 0) return undefined;
    const interval = setInterval(() => {
      setTimer((prev) => prev - 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isOtpSent, timer]);

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setErrorMessage('');
    setSuccessMessage('');
    setIsOtpSent(false);
    setOtp(['', '', '', '', '', '']);
    setTimer(60);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    if (!form.currentPassword) {
      setErrorMessage('Please enter your current password.');
      return;
    }
    if (!form.newPassword) {
      setErrorMessage('Please enter a new password.');
      return;
    }
    if (form.newPassword.length < 6) {
      setErrorMessage('New password must be at least 6 characters long.');
      return;
    }
    if (form.newPassword !== form.confirmPassword) {
      setErrorMessage('New passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await axios.post(
        `${backendUrl}/api/user/change-password`,
        {
          currentPassword: form.currentPassword,
          newPassword: form.newPassword,
        },
        { withCredentials: true }
      );

      if (res.data?.success) {
        onSuccess?.();
      } else {
        setErrorMessage(res.data?.message || 'Failed to change password.');
      }
    } catch (err) {
      setErrorMessage(
        err.response?.data?.message || 'Failed to change password. Please check your current password.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendForgotOtp = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    if (!resolvedEmail) {
      setErrorMessage('Account email not found. Please try again later.');
      return;
    }
    if (!form.newPassword) {
      setErrorMessage('Please enter a new password.');
      return;
    }
    if (form.newPassword.length < 6) {
      setErrorMessage('New password must be at least 6 characters long.');
      return;
    }
    if (form.newPassword !== form.confirmPassword) {
      setErrorMessage('New passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await axios.post(`${backendUrl}/api/auth/forgot-password`, {
        emailId: resolvedEmail,
      });
      if (res.data?.success) {
        setIsOtpSent(true);
        setTimer(60);
        setOtp(['', '', '', '', '', '']);
        setSuccessMessage(`A 6-digit verification code has been sent to ${resolvedEmail}.`);
        setTimeout(() => otpInputRefs.current[0]?.focus(), 150);
      } else {
        setErrorMessage(res.data?.message || 'Failed to send verification code.');
      }
    } catch (err) {
      setErrorMessage(err.response?.data?.message || 'Failed to send verification code.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOtpChange = (index, value) => {
    const digit = value.replace(/[^0-9]/g, '').slice(-1);
    const nextOtp = [...otp];
    nextOtp[index] = digit;
    setOtp(nextOtp);
    if (digit && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (e) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').trim().replace(/[^0-9]/g, '').slice(0, 6);
    if (!pasted) return;
    const nextOtp = [...otp];
    pasted.split('').forEach((d, i) => {
      if (i < 6) nextOtp[i] = d;
    });
    setOtp(nextOtp);
    otpInputRefs.current[Math.min(pasted.length, 5)]?.focus();
  };

  const handleResendForgotOtp = async () => {
    if (timer > 0 || isResending || !resolvedEmail) return;
    setIsResending(true);
    setErrorMessage('');
    try {
      const res = await axios.post(`${backendUrl}/api/auth/forgot-password`, {
        emailId: resolvedEmail,
      });
      if (res.data?.success) {
        setTimer(60);
        setOtp(['', '', '', '', '', '']);
        setSuccessMessage(`A new verification code has been sent to ${resolvedEmail}.`);
        otpInputRefs.current[0]?.focus();
      } else {
        setErrorMessage(res.data?.message || 'Failed to resend verification code.');
      }
    } catch (err) {
      setErrorMessage(err.response?.data?.message || 'Failed to resend verification code.');
    } finally {
      setIsResending(false);
    }
  };

  const handleVerifyAndResetPassword = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    const otpCode = otp.join('');
    if (otpCode.length !== 6) {
      setErrorMessage('Please enter the 6-digit verification code.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await axios.post(`${backendUrl}/api/auth/reset-password`, {
        emailId: resolvedEmail,
        otp: otpCode,
        newPassword: form.newPassword,
      });
      if (res.data?.success) {
        onSuccess?.();
      } else {
        setErrorMessage(res.data?.message || 'Failed to reset password.');
      }
    } catch (err) {
      setErrorMessage(err.response?.data?.message || 'Invalid or expired verification code.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full min-h-[calc(100vh-12vw)] flex flex-col font-sans">
      {/* Top Navigation: Back to Account Page */}
      <div className="mb-[1vw] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-[0.7vw]">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-[0.4vw] text-gray-600 hover:text-gray-900 bg-white hover:bg-gray-50 border border-gray-200 px-[0.9vw] py-[0.45vw] rounded-[0.5vw] shadow-xs text-[0.78vw] font-medium transition-colors cursor-pointer group active:scale-[0.98]"
          >
            <Icon
              icon="lucide:arrow-left"
              className="w-[0.9vw] h-[0.9vw] text-gray-500 group-hover:-translate-x-0.5 transition-transform"
            />
            <span>Back to Account</span>
          </button>
          <span className="text-gray-300">|</span>
          <span className="text-[0.76vw] text-gray-400 font-normal">
            Sign-in &amp; Security &gt; {mode === 'forgot' ? 'Forgot Password' : 'Change Password'}
          </span>
        </div>
      </div>

      {/* Main Container Card - Centered both horizontally and vertically (middle) */}
      <div className="w-full flex-1 flex items-center justify-center py-[2vw]">
        <div className="w-full max-w-[38vw] bg-white border border-gray-200/80 rounded-[0.8vw] p-[2vw] shadow-xs">
          {/* Header */}
          <div className="pb-[1.4vw] border-b border-gray-100">
            <h1 className="text-[1.25vw] font-bold text-gray-900 leading-tight">
              {mode === 'forgot' ? 'Reset Password' : 'Change Password'}
            </h1>
            <p className="text-[0.76vw] text-gray-400 mt-[0.25vw] font-normal leading-relaxed">
              {mode === 'forgot'
                ? 'Verify your account email with a 6-digit code to set a new password.'
                : 'Ensure your account is using a long, random password to stay secure.'}
            </p>
          </div>

        {/* Success Alert */}
        {successMessage && (
          <div className="mt-[1.2vw] p-[0.8vw] bg-[#ECFDF5] border border-[#A7F3D0] rounded-[0.6vw] flex items-center gap-[0.6vw] text-[#059669] text-[0.76vw]">
            <Icon icon="lucide:check-circle-2" className="w-[1vw] h-[1vw] shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* Error Alert */}
        {errorMessage && (
          <div className="mt-[1.2vw] p-[0.8vw] bg-[#FEF2F2] border border-[#FCA5A5] rounded-[0.6vw] flex items-center gap-[0.6vw] text-[#DC2626] text-[0.76vw]">
            <Icon icon="solar:danger-circle-bold" className="w-[1vw] h-[1vw] shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {mode === 'change' ? (
        /* Change Password Form */
        <form onSubmit={handleSubmit} className="mt-[1.5vw] flex flex-col gap-[1.2vw]">
          {/* Current Password */}
          <div className="flex flex-col gap-[0.35vw]">
            <div className="flex items-center justify-between">
              <label className="text-[0.76vw] font-medium text-gray-700">
                Current Password <span className="text-red-500">*</span>
              </label>
              <button
                type="button"
                onClick={() => switchMode('forgot')}
                className="text-[0.74vw] font-medium text-[#EC5137] hover:underline cursor-pointer"
              >
                Forgot password?
              </button>
            </div>
            <div className="relative">
              <input
                type={showCurrent ? 'text' : 'password'}
                placeholder="Enter your current password"
                value={form.currentPassword}
                onChange={(e) => setForm({ ...form, currentPassword: e.target.value })}
                className="w-full px-[0.9vw] py-[0.55vw] pr-[2.4vw] text-[0.78vw] rounded-[0.5vw] border border-gray-200 focus:outline-hidden focus:border-[#EC5137] focus:ring-1 focus:ring-[#EC5137] text-gray-800 placeholder:text-gray-400 shadow-xs"
                autoFocus
              />
              <button
                type="button"
                onClick={() => setShowCurrent(!showCurrent)}
                className="absolute right-[0.7vw] top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <Icon icon={showCurrent ? 'lucide:eye-off' : 'lucide:eye'} className="w-[1vw] h-[1vw]" />
              </button>
            </div>
          </div>

          {/* New Password */}
          <div className="flex flex-col gap-[0.35vw]">
            <label className="text-[0.76vw] font-medium text-gray-700">
              New Password <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <input
                type={showNew ? 'text' : 'password'}
                placeholder="At least 6 characters"
                value={form.newPassword}
                onChange={(e) => setForm({ ...form, newPassword: e.target.value })}
                className="w-full px-[0.9vw] py-[0.55vw] pr-[2.4vw] text-[0.78vw] rounded-[0.5vw] border border-gray-200 focus:outline-hidden focus:border-[#EC5137] focus:ring-1 focus:ring-[#EC5137] text-gray-800 placeholder:text-gray-400 shadow-xs"
              />
              <button
                type="button"
                onClick={() => setShowNew(!showNew)}
                className="absolute right-[0.7vw] top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <Icon icon={showNew ? 'lucide:eye-off' : 'lucide:eye'} className="w-[1vw] h-[1vw]" />
              </button>
            </div>
          </div>

          {/* Confirm Password */}
          <div className="flex flex-col gap-[0.35vw]">
            <label className="text-[0.76vw] font-medium text-gray-700">
              Confirm New Password <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <input
                type={showConfirm ? 'text' : 'password'}
                placeholder="Re-enter new password"
                value={form.confirmPassword}
                onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                className="w-full px-[0.9vw] py-[0.55vw] pr-[2.4vw] text-[0.78vw] rounded-[0.5vw] border border-gray-200 focus:outline-hidden focus:border-[#EC5137] focus:ring-1 focus:ring-[#EC5137] text-gray-800 placeholder:text-gray-400 shadow-xs"
              />
              <button
                type="button"
                onClick={() => setShowConfirm(!showConfirm)}
                className="absolute right-[0.7vw] top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <Icon icon={showConfirm ? 'lucide:eye-off' : 'lucide:eye'} className="w-[1vw] h-[1vw]" />
              </button>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-[0.8vw] pt-[0.6vw]">
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-[0.45vw] bg-[#EC5137] hover:bg-[#d94128] disabled:opacity-50 text-white text-[0.78vw] font-medium px-[1.4vw] py-[0.55vw] rounded-[0.5vw] shadow-xs transition-all cursor-pointer active:scale-[0.98]"
            >
              {isSubmitting ? (
                <>
                  <Icon icon="lucide:loader-2" className="w-[0.9vw] h-[0.9vw] animate-spin" />
                  <span>Updating Password...</span>
                </>
              ) : (
                <>
                  <Icon icon="lucide:check" className="w-[0.9vw] h-[0.9vw]" />
                  <span>Update Password</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onBack}
              className="px-[1.1vw] py-[0.55vw] rounded-[0.5vw] border border-gray-200 text-gray-700 hover:bg-gray-50 text-[0.78vw] font-medium transition-colors cursor-pointer shadow-xs"
            >
              Cancel
            </button>
          </div>
        </form>
        ) : !isOtpSent ? (
        /* Forgot Password Step 1: Enter New Password & Send OTP */
        <form onSubmit={handleSendForgotOtp} className="mt-[1.5vw] flex flex-col gap-[1.2vw]">
          <div className="flex flex-col gap-[0.35vw]">
            <label className="text-[0.76vw] font-medium text-gray-700">
              Account Email
            </label>
            <input
              type="email"
              value={resolvedEmail}
              readOnly
              className="w-full px-[0.9vw] py-[0.55vw] text-[0.78vw] rounded-[0.5vw] border border-gray-200 bg-gray-50 text-gray-600 focus:outline-hidden shadow-xs"
            />
          </div>

          <div className="flex flex-col gap-[0.35vw]">
            <label className="text-[0.76vw] font-medium text-gray-700">
              New Password <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <input
                type={showNew ? 'text' : 'password'}
                placeholder="At least 6 characters"
                value={form.newPassword}
                onChange={(e) => setForm({ ...form, newPassword: e.target.value })}
                className="w-full px-[0.9vw] py-[0.55vw] pr-[2.4vw] text-[0.78vw] rounded-[0.5vw] border border-gray-200 focus:outline-hidden focus:border-[#EC5137] focus:ring-1 focus:ring-[#EC5137] text-gray-800 placeholder:text-gray-400 shadow-xs"
                autoFocus
              />
              <button
                type="button"
                onClick={() => setShowNew(!showNew)}
                className="absolute right-[0.7vw] top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <Icon icon={showNew ? 'lucide:eye-off' : 'lucide:eye'} className="w-[1vw] h-[1vw]" />
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-[0.35vw]">
            <label className="text-[0.76vw] font-medium text-gray-700">
              Confirm New Password <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <input
                type={showConfirm ? 'text' : 'password'}
                placeholder="Re-enter new password"
                value={form.confirmPassword}
                onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                className="w-full px-[0.9vw] py-[0.55vw] pr-[2.4vw] text-[0.78vw] rounded-[0.5vw] border border-gray-200 focus:outline-hidden focus:border-[#EC5137] focus:ring-1 focus:ring-[#EC5137] text-gray-800 placeholder:text-gray-400 shadow-xs"
              />
              <button
                type="button"
                onClick={() => setShowConfirm(!showConfirm)}
                className="absolute right-[0.7vw] top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <Icon icon={showConfirm ? 'lucide:eye-off' : 'lucide:eye'} className="w-[1vw] h-[1vw]" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-[0.8vw] pt-[0.6vw]">
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-[0.45vw] bg-[#EC5137] hover:bg-[#d94128] disabled:opacity-50 text-white text-[0.78vw] font-medium px-[1.4vw] py-[0.55vw] rounded-[0.5vw] shadow-xs transition-all cursor-pointer active:scale-[0.98]"
            >
              {isSubmitting ? (
                <>
                  <Icon icon="lucide:loader-2" className="w-[0.9vw] h-[0.9vw] animate-spin" />
                  <span>Sending OTP...</span>
                </>
              ) : (
                <>
                  <Icon icon="lucide:mail" className="w-[0.9vw] h-[0.9vw]" />
                  <span>Send OTP</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => switchMode('change')}
              className="px-[1.1vw] py-[0.55vw] rounded-[0.5vw] border border-gray-200 text-gray-700 hover:bg-gray-50 text-[0.78vw] font-medium transition-colors cursor-pointer shadow-xs"
            >
              Back to Change Password
            </button>
          </div>
        </form>
        ) : (
        /* Forgot Password Step 2: Enter 6-Digit OTP & Reset Password */
        <form onSubmit={handleVerifyAndResetPassword} className="mt-[1.5vw] flex flex-col gap-[1.2vw]">
          <div className="flex flex-col gap-[0.5vw]">
            <div className="flex items-center justify-between">
              <label className="text-[0.76vw] font-medium text-gray-700">
                Enter 6-Digit OTP <span className="text-red-500">*</span>
              </label>
              {timer > 0 ? (
                <span className="text-[0.73vw] text-gray-400">Resend in {timer}s</span>
              ) : (
                <button
                  type="button"
                  onClick={handleResendForgotOtp}
                  disabled={isResending}
                  className="text-[0.74vw] font-medium text-[#EC5137] hover:underline cursor-pointer disabled:opacity-50"
                >
                  {isResending ? 'Resending...' : 'Resend OTP'}
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-[0.6vw]" onPaste={handleOtpPaste}>
              {otp.map((digit, index) => (
                <input
                  key={index}
                  ref={(el) => {
                    otpInputRefs.current[index] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  maxLength={1}
                  value={digit}
                  onChange={(e) => handleOtpChange(index, e.target.value)}
                  onKeyDown={(e) => handleOtpKeyDown(index, e)}
                  className="w-full h-[2.8vw] text-center text-[1vw] font-semibold text-gray-800 rounded-[0.5vw] border border-gray-200 focus:outline-hidden focus:border-[#EC5137] focus:ring-1 focus:ring-[#EC5137] shadow-xs"
                />
              ))}
            </div>
          </div>

          <div className="flex items-center gap-[0.8vw] pt-[0.6vw]">
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-[0.45vw] bg-[#EC5137] hover:bg-[#d94128] disabled:opacity-50 text-white text-[0.78vw] font-medium px-[1.4vw] py-[0.55vw] rounded-[0.5vw] shadow-xs transition-all cursor-pointer active:scale-[0.98]"
            >
              {isSubmitting ? (
                <>
                  <Icon icon="lucide:loader-2" className="w-[0.9vw] h-[0.9vw] animate-spin" />
                  <span>Resetting Password...</span>
                </>
              ) : (
                <>
                  <Icon icon="lucide:check" className="w-[0.9vw] h-[0.9vw]" />
                  <span>Verify &amp; Reset Password</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setIsOtpSent(false);
                setErrorMessage('');
                setSuccessMessage('');
              }}
              className="px-[1.1vw] py-[0.55vw] rounded-[0.5vw] border border-gray-200 text-gray-700 hover:bg-gray-50 text-[0.78vw] font-medium transition-colors cursor-pointer shadow-xs"
            >
              Back
            </button>
          </div>
        </form>
        )}
      </div>
    </div>
  </div>
  );
};

export default ChangePassword;
