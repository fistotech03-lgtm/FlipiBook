import React from 'react';
import {
  BookOpen,
  Eye,
  Box,
  Banknote,
  ArrowRight,
  Monitor
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export default function OverviewTab({ user, profile, flipbooks = [], loginLogs = [], onSelectTab }) {
  const navigate = useNavigate();

  const flipbooksList = Array.isArray(flipbooks) ? flipbooks : [];
  const flipbooksCount = flipbooksList.length;
  const publishedCount = flipbooksList.filter(
    (f) => f.isPublished === true || (f.status || '').toLowerCase() === 'published'
  ).length;
  const draftCount = Math.max(0, flipbooksCount - publishedCount);

  const computedViews = flipbooksList.reduce(
    (sum, f) => sum + (Number(f.viewsCount ?? f.views ?? 0) || 0),
    0
  );
  const totalViews = (user?.totalViews ?? computedViews).toLocaleString();
  const requests3DCount = user?.threeDRequestsCount ?? 0;
  const completedRequests = user?.threeDCompleted ?? 0;
  const pendingRequests = user?.threeDPending ?? 0;
  const totalPayments = user?.totalPayments ?? '₹0';
  const successfulTxns = user?.successfulTransactions ?? 0;

  const planName = user?.plan || 'Free';
  const subscriptionType =
    user?.subscriptionType ||
    (planName && planName !== 'Free' ? `${planName} Subscription` : 'Free Plan');
  const formatSubDate = (val) => {
    if (!val) return '—';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };
  const startedOn = formatSubDate(user?.subscriptionStartedOn || user?.createdAt);
  const nextRenewal = formatSubDate(user?.nextRenewal);

  const latestLogin = (Array.isArray(loginLogs) && loginLogs.length > 0 ? loginLogs[0] : null) || user?.lastLogin || null;
  const lastLoginDevice = latestLogin?.operatingSystem || user?.lastLoginDevice || 'No login data';
  const lastLoginBrowser = latestLogin?.browser || user?.lastLoginBrowser || null;
  const lastLoginIp = latestLogin?.ipAddress || user?.lastLoginIp || '—';
  const lastLoginLocation = latestLogin?.location && latestLogin.location !== 'Unknown Location' ? latestLogin.location : null;
  const rawLoginDate = latestLogin?.loginTime || latestLogin?.createdAt || user?.lastLoginTime || null;
  const lastLoginTime = rawLoginDate
    ? (() => {
        const d = new Date(rawLoginDate);
        if (Number.isNaN(d.getTime())) return String(rawLoginDate);
        const datePart = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
        const timePart = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
        return `${datePart} · ${timePart}`;
      })()
    : '—';
  const isLoginFailed = latestLogin?.eventType === 'FAILED_LOGIN' || latestLogin?.status === 'REVOKED';
  const lastLoginStatusLabel = latestLogin
    ? isLoginFailed
      ? 'Failed'
      : 'Successful'
    : '—';

  const getDeviceLogo = (operatingSystem = '') => {
    const os = String(operatingSystem).toLowerCase();
    if (os.includes('win')) {
      return (
        <svg viewBox="0 0 24 24" className="w-[1.6vw] h-[1.6vw] shrink-0 text-[#0078D4]" fill="currentColor">
          <path d="M3 5.557L10.354 4.55v7.08H3V5.557zm8.248-1.132L21 3v8.63h-9.752V4.425zM3 12.502h7.354v7.078L3 18.575v-6.073zm8.248 0H21V21l-9.752-1.42v-7.078z" />
        </svg>
      );
    }
    if (os.includes('mac') || os.includes('ios') || os.includes('iphone') || os.includes('ipad')) {
      return (
        <svg viewBox="0 0 24 24" className="w-[1.5vw] h-[1.5vw] shrink-0 text-slate-900" fill="currentColor">
          <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.96 6.32c.67-.81 1.12-1.94 1-3.07-.96.04-2.13.64-2.82 1.45-.61.71-1.15 1.86-1.01 2.96 1.08.08 2.16-.53 2.83-1.34" />
        </svg>
      );
    }
    if (os.includes('android')) {
      return (
        <svg viewBox="0 0 24 24" className="w-[1.6vw] h-[1.6vw] shrink-0 text-[#3DDC84]" fill="currentColor">
          <path d="M17.6 9.48l1.84-3.18c.16-.31.04-.69-.26-.85a.637.637 0 00-.83.22l-1.88 3.24a11.43 11.43 0 00-8.94 0L5.65 5.67a.643.643 0 00-.87-.2c-.28.18-.37.54-.22.83L6.4 9.48A10.78 10.78 0 001 18h22a10.78 10.78 0 00-5.4-8.52zM7 15.25a1.25 1.25 0 111.25-1.25c0 .69-.56 1.25-1.25 1.25zm10 0a1.25 1.25 0 111.25-1.25c0 .69-.56 1.25-1.25 1.25z" />
        </svg>
      );
    }
    if (os.includes('linux') || os.includes('ubuntu')) {
      return (
        <svg viewBox="0 0 24 24" className="w-[1.5vw] h-[1.5vw] shrink-0 text-slate-700" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="2" y="3" width="20" height="14" rx="2" />
          <path d="M8 21h8M12 17v4" />
          <path d="M7 8l3 3-3 3M12 14h4" />
        </svg>
      );
    }
    return <Monitor size="1.5vw" className="text-slate-600 stroke-[1.6] shrink-0" />;
  };

  return (
    <div className="space-y-[1.1vw]">
      {/* Overview Section Heading */}
      <div>
        <h2 className="text-[1.1vw] font-semibold text-slate-900 tracking-tight leading-none">User Overview</h2>
        <p className="text-[0.76vw] text-slate-500 mt-[0.25vw] leading-tight">
          Account summary and platform usage at a glance.
        </p>
      </div>

      {/* 4 Metric Cards Grid (matching UserManagementPage & TemplateManagementPage) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-[0.8vw]">
        {/* Flipbooks Card */}
        <div className="bg-white rounded-[0.75vw] p-[1vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-md transition-shadow flex flex-col justify-between min-h-[6vw]">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-[1.45vw] font-semibold text-slate-950 leading-tight tracking-tight">
                {flipbooksCount}
              </span>
              <p className="text-[0.74vw] font-medium text-[#F05338] mt-[0.15vw]">
                Flipbooks
              </p>
            </div>
            <div className="w-[2.4vw] h-[2.4vw] rounded-full bg-orange-50 flex items-center justify-center text-[#F05338] shrink-0">
              <BookOpen size="1.05vw" />
            </div>
          </div>
          <p className="text-[0.7vw] text-slate-400 font-medium mt-[0.45vw]">
            {publishedCount} Published · {draftCount} Drafts
          </p>
        </div>

        {/* Total Views Card */}
        <div className="bg-white rounded-[0.75vw] p-[1vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-md transition-shadow flex flex-col justify-between min-h-[6vw]">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-[1.45vw] font-semibold text-slate-950 leading-tight tracking-tight">
                {totalViews}
              </span>
              <p className="text-[0.74vw] font-medium text-sky-600 mt-[0.15vw]">
                Total Views
              </p>
            </div>
            <div className="w-[2.4vw] h-[2.4vw] rounded-full bg-sky-50 flex items-center justify-center text-sky-600 shrink-0">
              <Eye size="1.05vw" />
            </div>
          </div>
          <p className="text-[0.7vw] text-slate-400 font-medium mt-[0.45vw]">
            Across all flipbooks
          </p>
        </div>

        {/* 3D Requests Card */}
        <div className="bg-white rounded-[0.75vw] p-[1vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-md transition-shadow flex flex-col justify-between min-h-[6vw]">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-[1.45vw] font-semibold text-slate-950 leading-tight tracking-tight">
                {requests3DCount}
              </span>
              <p className="text-[0.74vw] font-medium text-purple-600 mt-[0.15vw]">
                3D Requests
              </p>
            </div>
            <div className="w-[2.4vw] h-[2.4vw] rounded-full bg-purple-50 flex items-center justify-center text-purple-600 shrink-0">
              <Box size="1.05vw" />
            </div>
          </div>
          <p className="text-[0.7vw] text-slate-400 font-medium mt-[0.45vw]">
            {completedRequests} Completed · {pendingRequests} Pending
          </p>
        </div>

        {/* Total Payments Card */}
        <div className="bg-white rounded-[0.75vw] p-[1vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-md transition-shadow flex flex-col justify-between min-h-[6vw]">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-[1.45vw] font-semibold text-slate-950 leading-tight tracking-tight">
                {totalPayments}
              </span>
              <p className="text-[0.74vw] font-medium text-emerald-600 mt-[0.15vw]">
                Total Payments
              </p>
            </div>
            <div className="w-[2.4vw] h-[2.4vw] rounded-full bg-emerald-50 flex items-center justify-center text-emerald-600 shrink-0">
              <Banknote size="1.05vw" />
            </div>
          </div>
          <p className="text-[0.7vw] text-slate-400 font-medium mt-[0.45vw]">
            {successfulTxns} Successful transactions
          </p>
        </div>
      </div>

      {/* Subscription Overview Section */}
      <div className="bg-white rounded-[0.75vw] p-[1.25vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
        {/* Header row */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-[0.55vw]">
            <div className="w-[1.9vw] h-[1.9vw] rounded-full bg-orange-50 flex items-center justify-center text-[#F05338]">
              <BookOpen size="0.95vw" />
            </div>
            <h3 className="text-[0.9vw] font-semibold text-slate-900">Subscription Overview</h3>
          </div>

          <button
            type="button"
            onClick={() => onSelectTab?.('Subscriptions')}
            className="inline-flex items-center gap-[0.35vw] text-[0.72vw] font-medium text-[#F05338] bg-orange-50 hover:bg-orange-100/80 px-[0.75vw] py-[0.34vw] rounded-[0.45vw] transition cursor-pointer"
          >
            <span>View More Details</span>
            <ArrowRight size="0.8vw" />
          </button>
        </div>

        {/* Plan row with badge */}
        <div className="flex items-center justify-between mt-[1vw]">
          <h4 className="text-[0.88vw] font-semibold text-[#F05338]">
            {subscriptionType}
          </h4>

          <span className="inline-flex items-center gap-[0.35vw] px-[0.65vw] py-[0.2vw] rounded-full text-[0.72vw] font-medium text-amber-700 bg-amber-50 border border-amber-200/70">
            <svg viewBox="0 0 24 24" fill="currentColor" className="w-[0.8vw] h-[0.8vw]">
              <path d="M5 16L3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5m14 3c0 .6-.4 1-1 1H6c-.6 0-1-.4-1-1v-1h14v1z" />
            </svg>
            <span>{planName}</span>
          </span>
        </div>

        {/* Dates list */}
        <div className="space-y-[0.65vw] mt-[0.9vw] pt-[0.8vw] border-t border-slate-100 text-[0.78vw]">
          <div className="flex items-center justify-between">
            <span className="text-slate-500 font-medium">Started On</span>
            <span className="font-semibold text-slate-900">{startedOn}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500 font-medium">Next Renewal</span>
            <span className="font-semibold text-slate-900">{nextRenewal}</span>
          </div>
        </div>
      </div>

      {/* Last Login Section */}
      <div className="bg-white rounded-[0.75vw] p-[1.25vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
        {/* Header row */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-[0.55vw]">
            <div className="w-[1.9vw] h-[1.9vw] rounded-full bg-orange-50 flex items-center justify-center text-[#F05338]">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-[0.95vw] h-[0.95vw]">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
            </div>
            <h3 className="text-[0.9vw] font-semibold text-slate-900">Last Login</h3>
          </div>

          <button
            type="button"
            onClick={() => onSelectTab?.('Activity')}
            className="inline-flex items-center gap-[0.35vw] text-[0.72vw] font-medium text-[#F05338] bg-orange-50 hover:bg-orange-100/80 px-[0.75vw] py-[0.34vw] rounded-[0.45vw] transition cursor-pointer"
          >
            <span>View More Details</span>
            <ArrowRight size="0.8vw" />
          </button>
        </div>

        {/* Device, IP & Status row */}
        <div className="flex items-center justify-between gap-[1.5vw] mt-[1vw] pt-[0.8vw] border-t border-slate-100">
          <div className="flex items-center gap-[0.85vw] min-w-0">
            {getDeviceLogo(lastLoginDevice)}
            <div className="min-w-0">
              <div className="flex items-center gap-[0.45vw]">
                <span className="text-[0.82vw] font-semibold text-slate-900 truncate">{lastLoginDevice}</span>
                {lastLoginBrowser && (
                  <span className="px-[0.45vw] py-[0.1vw] rounded-[0.3vw] text-[0.68vw] font-medium text-slate-600 bg-slate-100 border border-slate-200">
                    {lastLoginBrowser}
                  </span>
                )}
              </div>
              <p className="text-[0.7vw] text-slate-400 mt-[0.1vw] truncate">
                {lastLoginLocation ? `${lastLoginLocation} · ` : ''}{lastLoginTime}
              </p>
            </div>
          </div>

          <div className="flex flex-col text-left shrink-0">
            <span className="text-[0.68vw] text-slate-400 font-normal">IP Address</span>
            <span className="text-[0.76vw] text-slate-700 font-mono font-medium mt-[0.08vw]">
              {lastLoginIp}
            </span>
          </div>

          <span
            className={`px-[0.8vw] py-[0.22vw] rounded-full text-[0.72vw] font-medium border shrink-0 ${
              !latestLogin
                ? 'text-slate-500 bg-slate-50 border-slate-200'
                : isLoginFailed
                ? 'text-red-700 bg-red-50 border-red-200/70'
                : 'text-emerald-700 bg-emerald-50 border-emerald-200/70'
            }`}
          >
            {lastLoginStatusLabel}
          </span>
        </div>
      </div>
    </div>
  );
}
