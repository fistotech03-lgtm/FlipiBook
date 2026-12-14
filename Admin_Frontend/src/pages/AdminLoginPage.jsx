import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  User,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
  Users,
  LifeBuoy,
  MessageSquare,
  Layers,
  Box,
  ShieldCheck,
  Activity,
  FileCheck2
} from 'lucide-react';
import { useAdmin } from '../context/AdminContext';
import { getDefaultAdminRoute } from '../store/slices/adminAuthSlice';

export default function AdminLoginPage() {
  const navigate = useNavigate();
  const { login, showToast } = useAdmin();

  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanUserId = userId.trim();
    if (!cleanUserId) {
      setErrorMsg('Please enter your User ID or Email');
      return;
    }
    if (!password) {
      setErrorMsg('Please enter your password');
      return;
    }

    setIsLoading(true);
    try {
      const res = await login(cleanUserId, password);
      if (res?.success) {
        showToast('Login successful! Welcome back.', 'success');
        navigate(getDefaultAdminRoute(res.user) || '/', { replace: true });
      } else {
        setErrorMsg(res?.message || 'Invalid User ID or Password');
      }
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Unable to login. Please check your credentials or network connection.';
      setErrorMsg(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const modules = [
    { icon: Users, label: 'Users' },
    { icon: LifeBuoy, label: 'Tickets' },
    { icon: MessageSquare, label: 'Forum' },
    { icon: Layers, label: 'Templates' },
    { icon: Box, label: '3D Studio' },
    { icon: ShieldCheck, label: 'Role Access' },
    { icon: Activity, label: 'Health' },
    { icon: FileCheck2, label: 'Moderation' }
  ];

  return (
    <div className="min-h-screen w-screen bg-white flex flex-col lg:flex-row-reverse font-sans text-slate-900 antialiased">
      {/* Left Form Column (50%) */}
      <div className="w-full lg:w-1/2 flex flex-col justify-between p-8 sm:p-12 lg:p-16 bg-white">
        {/* Top-Left Brand Lockup */}
        <div className="flex items-center gap-2.5 select-none">
          <img src="/Logo/flipibook.svg" alt="FlipiBook" className="w-8 h-8 rounded-lg" />
          <span className="text-lg font-bold tracking-tight text-slate-900">
            FlipiBook
          </span>
        </div>

        {/* Centered Form */}
        <div className="w-full max-w-[380px] mx-auto my-auto py-10">
          <h1 className="text-[28px] font-bold text-slate-900 tracking-tight leading-tight">
            Welcome Back!
          </h1>
          <p className="text-sm text-slate-500 mt-2 leading-relaxed">
            Sign in to access your dashboard and manage FlipiBook platform operations.
          </p>

          {/* Error Alert */}
          {errorMsg && (
            <div className="mt-5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
              <span className="leading-relaxed font-medium">{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            {/* User ID / Email */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                User ID or Email
              </label>
              <div className="relative flex items-center">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                <input
                  type="text"
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  placeholder="Enter your User ID or email"
                  autoComplete="username"
                  disabled={isLoading}
                  className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#151c28] focus:ring-2 focus:ring-[#151c28]/10 transition disabled:opacity-60"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative flex items-center">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  disabled={isLoading}
                  className="w-full pl-10 pr-10 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#151c28] focus:ring-2 focus:ring-[#151c28]/10 transition disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  tabIndex={-1}
                  className="absolute right-3.5 text-slate-400 hover:text-slate-600 transition focus:outline-none cursor-pointer"
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Sign In Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full mt-2 py-2.5 px-4 rounded-lg bg-[#151c28] hover:bg-[#1e2738] active:bg-[#0f141d] text-white font-medium text-sm shadow-xs transition duration-150 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Signing In...</span>
                </>
              ) : (
                <span>Sign In</span>
              )}
            </button>
          </form>

          <p className="text-center text-xs text-slate-400 mt-6">
            Protected area. Authorized FlipiBook admin personnel only.
          </p>
        </div>

        {/* Bottom Spacer */}
        <div className="text-xs text-slate-400">
          © {new Date().getFullYear()} FlipiBook Admin Console
        </div>
      </div>

      {/* Right Dark Showcase Column (50%) */}
      <div
        className="hidden lg:flex lg:w-1/2 bg-[#151c28] text-white relative overflow-hidden flex-col justify-between p-14 xl:p-20 select-none"
        style={{
          backgroundImage:
            'radial-gradient(circle at 12% 16%, rgba(240, 83, 56, 0.16) 0%, rgba(44, 55, 73, 0.35) 35%, rgba(21, 28, 40, 0) 70%)'
        }}
      >
        <div />

        {/* Center Editorial Headline & Quote */}
        <div className="relative z-10 max-w-lg space-y-6 my-auto">
          <h2 className="text-4xl xl:text-[42px] font-semibold tracking-tight text-white leading-[1.16]">
            Streamline Publishing with Smarter Moderation
          </h2>

          <div className="relative pl-5 pt-1">
            <span className="absolute left-0 top-0 text-3xl font-serif text-white/75 leading-none select-none">
              “
            </span>
            <p className="text-[15px] text-slate-200/90 leading-relaxed">
              FlipiBook Admin brings user management, live support tickets, community discussions, and 3D template curation together in one reliable workspace.
            </p>
          </div>

          <div className="flex items-center gap-3.5 pt-1">
            <img
              src="/Logo/flipibook.svg"
              alt="FlipiBook Team"
              className="w-10 h-10 rounded-full object-cover ring-2 ring-white/15"
            />
            <div>
              <p className="text-sm font-semibold text-white leading-snug">
                FlipiBook Operations
              </p>
              <p className="text-xs text-slate-400">
                Super Admin &amp; Support Console
              </p>
            </div>
          </div>
        </div>

        {/* Bottom Module Grid */}
        <div className="relative z-10 max-w-lg pt-8 border-t border-white/10">
          <p className="text-[11px] font-semibold tracking-widest text-slate-400 uppercase mb-4">
            Core Console Modules
          </p>
          <div className="grid grid-cols-4 gap-y-3.5 gap-x-4">
            {modules.map((mod) => {
              const IconComp = mod.icon;
              return (
                <div
                  key={mod.label}
                  className="flex items-center gap-2 text-slate-300/90 text-xs font-medium"
                >
                  <IconComp className="w-4 h-4 text-slate-300 shrink-0" />
                  <span className="truncate">{mod.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
