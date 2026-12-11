import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Eye, EyeOff, ArrowRight, Loader2, Laptop, Smartphone, LogOut, ShieldCheck, ArrowLeft } from "lucide-react";
import { Icon } from "@iconify/react";
import axios from "axios";
import { useGoogleLogin } from "@react-oauth/google";

import { useToast } from "../CustomToast";
import { useAuth } from "../../context/AuthContext";
import { getErrorMessage, setSessionToken } from "../../utils/auth/authUtils";
import { getClientDeviceInfo, getPublicClientIpAndLocation } from "../../utils/auth/deviceUtils";
import { prefetchMyFlipbooks } from "../../queryClient";

export default function Signin({ onSwitchToSignup, onSwitchToForgotPassword }) {
  const { setUser, setAuthModalMode, closeAuthModal, authRedirectPath } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [reactivateEmail, setReactivateEmail] = useState("");
  const [reactivateOtp, setReactivateOtp] = useState("");
  const [isReactivating, setIsReactivating] = useState(false);

  // Device Limit Challenge state
  const [deviceLimitChallenge, setDeviceLimitChallenge] = useState(null);
  const [showLogoutAllOtp, setShowLogoutAllOtp] = useState(false);
  const [pendingReplaceDevice, setPendingReplaceDevice] = useState(null);
  const [logoutAllOtp, setLogoutAllOtp] = useState("");
  const [isSendingDeviceOtp, setIsSendingDeviceOtp] = useState(false);
  const [isResolvingDevice, setIsResolvingDevice] = useState(false);
  const [formData, setFormData] = useState({
    emailId: "",
    password: "",
  });

  const navigate = useNavigate();
  const toast = useToast();

  const handleChange = (e) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleForgotPasswordClick = (e) => {
    e.preventDefault();
    if (onSwitchToForgotPassword) {
      onSwitchToForgotPassword(formData.emailId);
    }
  };

  let googleLoginFn;
  try {
    googleLoginFn = useGoogleLogin({
      onSuccess: async (tokenResponse) => {
        setIsGoogleLoading(true);
        try {
          const backendUrl = import.meta.env.VITE_BACKEND_URL || "";
          const deviceInfo = getClientDeviceInfo();
          const netInfo = await getPublicClientIpAndLocation();
          const res = await axios.post(
            `${backendUrl}/api/auth/google-login`,
            {
              accessToken: tokenResponse.access_token,
              mode: 'unified',
              ...deviceInfo,
              ...(netInfo?.ip ? { ipAddress: netInfo.ip } : {}),
              ...(netInfo?.location ? { location: netInfo.location } : {}),
            },
            { withCredentials: true },
          );

          if (res.data?.success) {
            if (res.data.token) {
              setSessionToken(res.data.token);
            }
            setUser(res.data.user);
            prefetchMyFlipbooks(res.data.user?.emailId || res.data.user?.email);
            if (res.data.isNewUser) {
              toast.success("Welcome! Account created with Google.");
              if (setAuthModalMode) {
                setAuthModalMode('onboard');
              } else {
                closeAuthModal?.();
              }
            } else {
              toast.success("Login successful with Google!");
              closeAuthModal?.();
              if (authRedirectPath) {
                navigate(authRedirectPath);
              }
            }
          }
        } catch (err) {
          console.error("Google Auth Error:", err);
          if (err.response?.data?.code === 'DEVICE_LIMIT_REACHED') {
            setDeviceLimitChallenge({
              mode: 'google',
              emailId: err.response.data.emailId || '',
              googleAccessToken: tokenResponse.access_token,
              planName: err.response.data.planName || 'Bronze',
              maxDevices: err.response.data.maxDevices || 1,
              activeDevices: err.response.data.activeDevices || [],
            });
            setShowLogoutAllOtp(false);
            setLogoutAllOtp('');
            return;
          }
          if (err.response?.data?.code === 'ACCOUNT_DEACTIVATED') {
            setReactivateEmail(err.response?.data?.emailId || '');
            setReactivateOtp('');
            toast.info(err.response?.data?.message || "Account deactivated. Enter the OTP sent to your email.");
            return;
          }
          const errorMsg = getErrorMessage(err, "Google Authentication failed. Please try again.");
          toast.error(errorMsg);
        } finally {
          setIsGoogleLoading(false);
        }
      },
      onError: () => toast.error("Google Login Cancelled"),
    });
  } catch {
    googleLoginFn = () => toast.error("Google OAuth is not configured yet");
  }

  const handleGoogleClick = () => {
    if (typeof googleLoginFn === "function") {
      try {
        googleLoginFn();
      } catch {
        toast.error("Google Sign-in failed to initialize");
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const email = formData.emailId.trim().toLowerCase();
    const password = formData.password;

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || !emailRegex.test(email)) {
      toast.error("Please enter a valid Email Address");
      return;
    }
    if (!password) {
      toast.error("Please enter your Password");
      return;
    }

    setIsLoading(true);
    try {
      const backendUrl = import.meta.env.VITE_BACKEND_URL || "";
      const deviceInfo = getClientDeviceInfo();
      const netInfo = await getPublicClientIpAndLocation();
      const res = await axios.post(
        `${backendUrl}/api/auth/login`,
        {
          emailId: email,
          password: password,
          ...deviceInfo,
          ...(netInfo?.ip ? { ipAddress: netInfo.ip } : {}),
          ...(netInfo?.location ? { location: netInfo.location } : {}),
        },
        { withCredentials: true },
      );

      if (res.data?.success) {
        if (res.data.token) {
          setSessionToken(res.data.token);
        }
        setUser(res.data.user || { emailId: email });
        prefetchMyFlipbooks(res.data.user?.emailId || email);
        toast.success("Login successful!");
        closeAuthModal?.();
        if (authRedirectPath) {
          navigate(authRedirectPath);
        }
      } else {
        throw new Error(res.data?.message || "Login failed");
      }
    } catch (err) {
      console.error("Login error:", err);
      if (err.response?.data?.code === 'DEVICE_LIMIT_REACHED') {
        setDeviceLimitChallenge({
          mode: 'password',
          emailId: err.response.data.emailId || email,
          password,
          planName: err.response.data.planName || 'Bronze',
          maxDevices: err.response.data.maxDevices || 1,
          activeDevices: err.response.data.activeDevices || [],
        });
        setShowLogoutAllOtp(false);
        setLogoutAllOtp('');
        return;
      }
      if (err.response?.data?.code === 'ACCOUNT_DEACTIVATED') {
        setReactivateEmail(err.response?.data?.emailId || email);
        setReactivateOtp('');
        toast.info(err.response?.data?.message || "Account deactivated. Enter the OTP sent to your email.");
        return;
      }
      const errorMsg = getErrorMessage(err, "Invalid email or password");
      toast.error(errorMsg);

      // If account doesn't exist, auto-switch to Sign up tab
      if (err.response?.data?.code === 'USER_NOT_FOUND' && onSwitchToSignup) {
        setTimeout(() => {
          onSwitchToSignup();
        }, 800);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleReactivateSubmit = async (e) => {
    e.preventDefault();
    if (!reactivateOtp.trim()) {
      toast.error("Please enter the 6-digit OTP");
      return;
    }
    setIsReactivating(true);
    try {
      const backendUrl = import.meta.env.VITE_BACKEND_URL || "";
      const deviceInfo = getClientDeviceInfo();
      const res = await axios.post(
        `${backendUrl}/api/auth/reactivate-account`,
        {
          emailId: reactivateEmail,
          otp: reactivateOtp.trim(),
          ...deviceInfo,
        },
        { withCredentials: true }
      );
      if (res.data?.success) {
        if (res.data.token) setSessionToken(res.data.token);
        setUser(res.data.user || { emailId: reactivateEmail });
        prefetchMyFlipbooks(res.data.user?.emailId || reactivateEmail);
        toast.success("Account reactivated! Welcome back.");
        setReactivateEmail("");
        setReactivateOtp("");
        closeAuthModal?.();
        if (authRedirectPath) navigate(authRedirectPath);
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "Invalid or expired OTP"));
    } finally {
      setIsReactivating(false);
    }
  };

  const handleResendReactivateOtp = async () => {
    try {
      const backendUrl = import.meta.env.VITE_BACKEND_URL || "";
      const res = await axios.post(`${backendUrl}/api/auth/resend-reactivate-otp`, { emailId: reactivateEmail });
      if (res.data?.success) {
        toast.success("A new reactivation OTP has been sent to your email.");
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to resend OTP"));
    }
  };

  const executeChallengeRetry = async (extraPayload) => {
    if (!deviceLimitChallenge) return;
    setIsResolvingDevice(true);
    try {
      const backendUrl = import.meta.env.VITE_BACKEND_URL || "";
      const deviceInfo = getClientDeviceInfo();
      const netInfo = await getPublicClientIpAndLocation();

      const endpoint =
        deviceLimitChallenge.mode === 'google'
          ? `${backendUrl}/api/auth/google-login`
          : `${backendUrl}/api/auth/login`;

      const body =
        deviceLimitChallenge.mode === 'google'
          ? {
              accessToken: deviceLimitChallenge.googleAccessToken,
              mode: 'signin',
              ...deviceInfo,
              ...(netInfo?.ip ? { ipAddress: netInfo.ip } : {}),
              ...(netInfo?.location ? { location: netInfo.location } : {}),
              ...extraPayload,
            }
          : {
              emailId: deviceLimitChallenge.emailId,
              password: deviceLimitChallenge.password,
              ...deviceInfo,
              ...(netInfo?.ip ? { ipAddress: netInfo.ip } : {}),
              ...(netInfo?.location ? { location: netInfo.location } : {}),
              ...extraPayload,
            };

      const res = await axios.post(endpoint, body, { withCredentials: true });
      if (res.data?.success) {
        if (res.data.token) setSessionToken(res.data.token);
        setUser(res.data.user || { emailId: deviceLimitChallenge.emailId });
        prefetchMyFlipbooks(res.data.user?.emailId || deviceLimitChallenge.emailId);
        toast.success("Login successful!");
        setDeviceLimitChallenge(null);
        setShowLogoutAllOtp(false);
        setPendingReplaceDevice(null);
        setLogoutAllOtp('');
        closeAuthModal?.();
        if (authRedirectPath) navigate(authRedirectPath);
      }
    } catch (err) {
      if (err.response?.data?.code === 'DEVICE_LIMIT_REACHED') {
        setDeviceLimitChallenge((prev) => ({
          ...prev,
          activeDevices: err.response.data.activeDevices || [],
          maxDevices: err.response.data.maxDevices || prev?.maxDevices || 1,
        }));
        setShowLogoutAllOtp(false);
        setPendingReplaceDevice(null);
        setLogoutAllOtp('');
        toast.info("Device signed out. Sign out remaining devices or log out all.");
      } else {
        toast.error(getErrorMessage(err, "Failed to complete sign in"));
      }
    } finally {
      setIsResolvingDevice(false);
    }
  };

  const handleSendLogoutAllOtp = async (targetDevice = null) => {
    if (!deviceLimitChallenge?.emailId) return;
    setIsSendingDeviceOtp(true);
    try {
      const backendUrl = import.meta.env.VITE_BACKEND_URL || "";
      const res = await axios.post(`${backendUrl}/api/auth/device-limit/send-otp`, {
        emailId: deviceLimitChallenge.emailId,
      });
      if (res.data?.success) {
        setPendingReplaceDevice(targetDevice);
        setShowLogoutAllOtp(true);
        setLogoutAllOtp('');
        toast.success(res.data.message || "OTP sent to your email!");
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to send verification OTP"));
    } finally {
      setIsSendingDeviceOtp(false);
    }
  };

  const handleVerifyLogoutAllSubmit = async (e) => {
    e.preventDefault();
    if (!logoutAllOtp.trim() || logoutAllOtp.trim().length < 6) {
      toast.error("Please enter the 6-digit OTP");
      return;
    }
    const payload = pendingReplaceDevice
      ? { replaceSessionId: pendingReplaceDevice.sessionId, logoutAllOtp: logoutAllOtp.trim() }
      : { logoutAllOtp: logoutAllOtp.trim() };
    await executeChallengeRetry(payload);
  };

  if (deviceLimitChallenge) {
    return (
      <div className="w-full h-full flex flex-col py-[1.4vw]">
        <div className="text-center mb-[0.9vw]">
          <h1 className="text-[1.4vw] font-semibold font-poppins tracking-tight text-gray-900 uppercase leading-tight">
            {showLogoutAllOtp ? "VERIFY EMAIL OTP" : "DEVICE LIMIT REACHED"}
          </h1>
          <p className="text-[0.76vw] text-gray-500 font-inter mt-[0.3vw]">
            {showLogoutAllOtp ? (
              <>
                Enter the 6-digit OTP sent to{" "}
                <span className="font-semibold text-gray-800">{deviceLimitChallenge.emailId}</span>{" "}
                {pendingReplaceDevice
                  ? `to sign out ${pendingReplaceDevice.browser} on ${pendingReplaceDevice.operatingSystem}.`
                  : "to sign out all active devices."}
              </>
            ) : (
              <>
                Your <span className="font-semibold text-gray-800">{deviceLimitChallenge.planName}</span> plan allows{" "}
                <span className="font-semibold text-gray-800">
                  {deviceLimitChallenge.maxDevices} {deviceLimitChallenge.maxDevices === 1 ? "device" : "devices"}
                </span>. Sign out a device or log out all devices via Email OTP.
              </>
            )}
          </p>
        </div>

        {showLogoutAllOtp ? (
          <form onSubmit={handleVerifyLogoutAllSubmit} className="flex-1 flex flex-col justify-center gap-[0.9vw]">
            <input
              type="text"
              maxLength={6}
              value={logoutAllOtp}
              onChange={(e) => setLogoutAllOtp(e.target.value.replace(/[^0-9]/g, ""))}
              placeholder="Enter 6-digit OTP"
              className="w-full text-center tracking-[0.4em] font-mono py-[0.75vw] px-[1vw] bg-white border border-gray-200 rounded-[0.65vw] text-[1vw] text-gray-900 focus:outline-none focus:border-[#EC5137]"
              autoFocus
            />
            <button
              type="submit"
              disabled={isResolvingDevice}
              className="w-full py-[0.7vw] rounded-[0.65vw] bg-[#EC5137] hover:bg-[#d9442b] text-white font-semibold text-[0.82vw] flex items-center justify-center gap-[0.4vw] cursor-pointer disabled:opacity-60"
            >
              {isResolvingDevice ? <Loader2 className="w-[1vw] h-[1vw] animate-spin" /> : <ShieldCheck className="w-[1vw] h-[1vw]" />}
              <span>
                {isResolvingDevice
                  ? (pendingReplaceDevice ? "Signing out device..." : "Signing out all devices...")
                  : (pendingReplaceDevice ? "Verify OTP & Sign Out Device" : "Verify OTP & Log Out All")}
              </span>
            </button>
            <div className="flex items-center justify-between text-[0.75vw] pt-[0.2vw]">
              <button
                type="button"
                disabled={isSendingDeviceOtp}
                onClick={() => handleSendLogoutAllOtp(pendingReplaceDevice)}
                className="text-[#EC5137] font-medium hover:underline cursor-pointer disabled:opacity-50"
              >
                {isSendingDeviceOtp ? "Sending..." : "Resend OTP"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowLogoutAllOtp(false);
                  setPendingReplaceDevice(null);
                }}
                className="text-gray-500 hover:text-gray-800 inline-flex items-center gap-[0.25vw] cursor-pointer"
              >
                <ArrowLeft className="w-[0.85vw] h-[0.85vw]" />
                <span>Back to devices</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="flex-1 flex flex-col justify-between gap-[0.8vw] min-h-0">
            <div className="space-y-[0.5vw] max-h-[12vw] overflow-y-auto pr-[0.2vw]">
              {(deviceLimitChallenge.activeDevices || []).map((dev) => {
                const isMobile = String(dev.deviceType || '').toLowerCase().includes('mobile');
                return (
                  <div
                    key={dev.sessionId}
                    className="flex items-center justify-between gap-[0.6vw] p-[0.65vw] rounded-[0.6vw] border border-gray-200 bg-gray-50/70"
                  >
                    <div className="flex items-center gap-[0.55vw] min-w-0">
                      <div className="w-[2vw] h-[2vw] rounded-[0.45vw] bg-white border border-gray-200 flex items-center justify-center shrink-0 text-gray-600">
                        {isMobile ? <Smartphone className="w-[1vw] h-[1vw]" /> : <Laptop className="w-[1vw] h-[1vw]" />}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[0.76vw] font-semibold text-gray-800 truncate">
                          {dev.browser} on {dev.operatingSystem}
                        </p>
                        <p className="text-[0.66vw] text-gray-400 truncate">
                          {dev.location || 'Unknown Location'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isSendingDeviceOtp || isResolvingDevice}
                      onClick={() => handleSendLogoutAllOtp(dev)}
                      className="px-[0.65vw] py-[0.32vw] rounded-[0.45vw] text-[0.7vw] font-semibold text-[#EC5137] bg-orange-50 hover:bg-orange-100 border border-orange-200/80 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      Sign Out
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="space-y-[0.5vw] pt-[0.4vw]">
              <button
                type="button"
                disabled={isSendingDeviceOtp || isResolvingDevice}
                onClick={() => handleSendLogoutAllOtp(null)}
                className="w-full py-[0.65vw] rounded-[0.65vw] bg-[#EC5137] hover:bg-[#d9442b] text-white font-semibold text-[0.8vw] flex items-center justify-center gap-[0.4vw] cursor-pointer disabled:opacity-60"
              >
                {isSendingDeviceOtp ? <Loader2 className="w-[0.95vw] h-[0.95vw] animate-spin" /> : <LogOut className="w-[0.95vw] h-[0.95vw]" />}
                <span>{isSendingDeviceOtp ? "Sending OTP..." : "Log Out All Devices (Email OTP)"}</span>
              </button>
              <div className="flex items-center justify-between text-[0.74vw] pt-[0.15vw]">
                <button
                  type="button"
                  onClick={() => {
                    closeAuthModal?.();
                    navigate('/pricing');
                  }}
                  className="text-[#EC5137] font-semibold hover:underline cursor-pointer"
                >
                  Upgrade Plan
                </button>
                <button
                  type="button"
                  onClick={() => setDeviceLimitChallenge(null)}
                  className="text-gray-500 hover:text-gray-800 cursor-pointer"
                >
                  Back to Sign In
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (reactivateEmail) {
    return (
      <div className="w-full h-full flex flex-col py-[2vw]">
        <div className="text-center">
          <h1 className="text-[1.6vw] font-semibold font-poppins tracking-tight text-gray-900 uppercase leading-tight">
            REACTIVATE ACCOUNT
          </h1>
          <p className="text-[0.8vw] text-gray-500 font-inter mt-[0.4vw]">
            Your account <span className="font-semibold text-gray-800">{reactivateEmail}</span> is deactivated. Enter the 6-digit OTP sent to your email to reactivate.
          </p>
        </div>

        <form onSubmit={handleReactivateSubmit} className="flex-1 flex flex-col justify-center gap-[1vw] mt-[1vw]">
          <input
            type="text"
            maxLength={6}
            value={reactivateOtp}
            onChange={(e) => setReactivateOtp(e.target.value.replace(/[^0-9]/g, ""))}
            placeholder="Enter 6-digit OTP"
            className="w-full text-center tracking-[0.4em] font-mono py-[0.75vw] px-[1vw] bg-white border border-gray-200 rounded-[0.65vw] text-[1vw] text-gray-900 focus:outline-none focus:border-[#EC5137]"
            autoFocus
          />
          <button
            type="submit"
            disabled={isReactivating}
            className="w-full py-[0.7vw] rounded-[0.65vw] bg-[#EC5137] hover:bg-[#d9442b] text-white font-semibold text-[0.85vw] flex items-center justify-center gap-[0.4vw] cursor-pointer disabled:opacity-60"
          >
            {isReactivating ? <Loader2 className="w-[1vw] h-[1vw] animate-spin" /> : null}
            <span>{isReactivating ? "Reactivating..." : "Verify & Reactivate"}</span>
          </button>
          <div className="flex items-center justify-between text-[0.76vw] pt-[0.2vw]">
            <button
              type="button"
              onClick={handleResendReactivateOtp}
              className="text-[#EC5137] font-medium hover:underline cursor-pointer"
            >
              Resend OTP
            </button>
            <button
              type="button"
              onClick={() => { setReactivateEmail(""); setReactivateOtp(""); }}
              className="text-gray-500 hover:text-gray-800 cursor-pointer"
            >
              Back to Sign In
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="w-full h-full flex flex-col  py-[2vw]">
      {/* 1. Header Section */}
      <div className="text-center">
        <h1 className="text-[1.8vw] font-semibold font-poppins tracking-tight text-gray-900 uppercase leading-tight">
          WELCOME BACK
        </h1>
        <p className="text-[0.82vw] text-gray-500 font-inter mt-[0.3vw]">
          Sign in to continue to Flipbook
        </p>
      </div>

      {/* 2. Inputs Form */}
      <form
        onSubmit={handleSubmit}
        className="flex-1 flex flex-col justify-center gap-[1vw] mt-[0.4vw]"
        noValidate
      >
        {/* Email Address */}
        <div className="relative">
          <div className="absolute inset-y-0 left-0 pl-[0.8vw] flex items-center pointer-events-none text-gray-400">
            <Icon icon="codicon:mail" className="w-[1.1vw] h-[1.1vw]" />
          </div>
          <input
            type="email"
            name="emailId"
            autoComplete="email"
            disabled={isLoading || isGoogleLoading}
            value={formData.emailId}
            onChange={handleChange}
            placeholder="Email Address"
            required
            className="w-full pl-[2.4vw] pr-[0.8vw] py-[0.65vw] bg-white border border-gray-200 rounded-[0.65vw] text-[0.8vw] font-inter text-gray-900 placeholder-gray-400 focus:outline-none focus:border-[#EC5137] focus:ring-2 focus:ring-orange-100 transition-all disabled:opacity-60 shadow-xs"
          />
        </div>

        {/* Password */}
        <div>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-[0.8vw] flex items-center pointer-events-none text-gray-400">
              <Icon icon="ep:lock" className="w-[1.1vw] h-[1.1vw]" />
            </div>
            <input
              type={showPassword ? "text" : "password"}
              name="password"
              autoComplete="current-password"
              disabled={isLoading || isGoogleLoading}
              value={formData.password}
              onChange={handleChange}
              placeholder="Password"
              required
              className="w-full pl-[2.4vw] pr-[2.4vw] py-[0.65vw] bg-white border border-gray-200 rounded-[0.65vw] text-[0.8vw] font-inter text-gray-900 placeholder-gray-400 focus:outline-none focus:border-[#EC5137] focus:ring-2 focus:ring-orange-100 transition-all disabled:opacity-60 shadow-xs"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute inset-y-0 right-0 pr-[0.8vw] flex items-center text-gray-400 hover:text-gray-600 focus:outline-none cursor-pointer"
            >
              {showPassword ? (
                <EyeOff className="w-[1.1vw] h-[1.1vw]" />
              ) : (
                <Eye className="w-[1.1vw] h-[1.1vw]" />
              )}
            </button>
          </div>

          <div className="flex justify-end pt-[0.8vw]">
            <button
              type="button"
              onClick={handleForgotPasswordClick}
              disabled={isLoading || isGoogleLoading}
              className="text-[0.8vw] font-inter text-[#EC5137] hover:text-[#d94428] font-medium hover:underline cursor-pointer disabled:opacity-50"
            >
              Forgot Password?
            </button>
          </div>
        </div>

        {/* 3. Sign In Button */}
        <div>
          <button
            type="submit"
            disabled={isLoading || isGoogleLoading || !formData.emailId || !formData.password}
            className="w-full py-[0.65vw] px-[0.8vw] bg-gradient-to-r from-[#FF725B] to-[#EC5137] hover:from-[#ff644c] hover:to-[#e14328] active:opacity-95 text-white font-poppins font-semibold text-[0.85vw] rounded-[0.65vw] shadow-[0_0.2vw_0.8vw_rgba(236,81,55,0.35)] transition-all flex items-center justify-center gap-[0.4vw] disabled:opacity-75 disabled:cursor-not-allowed cursor-pointer"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-[0.9vw] h-[0.9vw] animate-spin" />
                <span>Signing In...</span>
              </>
            ) : (
              <>
                <span>Sign In</span>
                <ArrowRight className="w-[0.9vw] h-[0.9vw]" />
              </>
            )}
          </button>
        </div>

        {/* 4. Divider */}
        <div className="relative text-center my-[0.3vw]">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-gray-100" />
          </div>
          <span className="relative px-[0.6vw] bg-white text-[0.8vw] font-inter text-gray-400 font-medium">
            or continue with
          </span>
        </div>

        {/* 5. Google Login Button */}
        <div>
          <button
            type="button"
            onClick={handleGoogleClick}
            disabled={isLoading || isGoogleLoading}
            className="w-full py-[0.6vw] px-[0.8vw] bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 text-[0.78vw] font-inter font-medium rounded-[0.65vw] transition-colors flex items-center justify-center gap-[0.5vw] shadow-xs disabled:opacity-50 cursor-pointer"
          >
            {isGoogleLoading ? (
              <>
                <Loader2 className="w-[0.9vw] h-[0.9vw] animate-spin text-[#EC5137]" />
                <span>Signing in...</span>
              </>
            ) : (
              <>
                <svg className="w-[1.1vw] h-[1.1vw]" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3 0-5.5-2.4-6.4-5.2L1.9 16C3.7 19.7 7.5 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.6 14.8c-.3-.8-.4-1.8-.4-2.8s.1-2 .4-2.8L1.9 6.3C.7 8.7 0 10.3 0 12s.7 3.3 1.9 5.7l3.7-2.9z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                <span>Continue with Google</span>
              </>
            )}
          </button>
          <p className="mt-[0.45vw] text-center text-[0.65vw] font-inter text-gray-400 leading-snug">
            By continuing, you agree to our{" "}
            <a
              href="/terms-and-conditions"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#EC5137] hover:underline"
            >
              Terms of Service
            </a>{" "}
            and{" "}
            <a
              href="/privacy-policy"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#EC5137] hover:underline"
            >
              Privacy Policy
            </a>
          </p>
        </div>
      </form>

      {/* 6. Footer Switcher */}
      <div className="text-center text-[0.8vw] font-inter text-gray-500 ">
        Don't have an Account ?{" "}
        <button
          type="button"
          disabled={isLoading || isGoogleLoading}
          onClick={onSwitchToSignup}
          className="font-semibold text-[#EC5137] hover:underline cursor-pointer disabled:opacity-50"
        >
          Sign up
        </button>
      </div>
    </div>
  );
}
