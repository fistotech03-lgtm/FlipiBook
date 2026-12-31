import React, { useState } from 'react';
import { LogOut, MonitorSmartphone, RefreshCw } from 'lucide-react';
import { AlertModal } from '@shared/ui';
import { useAdmin } from '../../context/AdminContext';
import { endOtherSessions, endOwnSession } from '../../services/adminApi';
import SettingsSection from './SettingsSection';
import { DeviceIcon, formatDateTime, formatTimeAgo } from './deviceFormat';

function Detail({ label, children }) {
  return (
    <div className="min-w-0">
      <p className="text-[0.7vw] text-gray-500">{label}</p>
      <p className="text-[0.76vw] text-gray-700 font-medium mt-[0.1vw] truncate">{children}</p>
    </div>
  );
}

export default function ActiveSessionsSection({ sessions, isLoading, error, onRefresh, onChanged }) {
  const { showToast } = useAdmin();
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [endingId, setEndingId] = useState(''); // a session ID, or 'others'
  const hasOthers = sessions.some((session) => !session.isCurrent);

  const end = async (id, action, success) => {
    setEndingId(id);
    try {
      await action();
      showToast(success, 'success');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Unable to log out the device. Please try again.', 'error');
    } finally {
      setEndingId('');
      setIsConfirmOpen(false);
      onChanged();
    }
  };

  return (
    <SettingsSection
      icon={MonitorSmartphone}
      title="Active Sessions"
      description={`Devices currently signed in and authorized for this account (${sessions.length})`}
      action={
        <div className="flex items-center gap-[0.6vw] shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="flex items-center gap-[0.4vw] px-[0.9vw] py-[0.45vw] bg-[#FFF2EE] hover:bg-[#FEE5DF] border border-[#FDEEE9] rounded-[0.5vw] text-[0.78vw] font-medium text-[#EC5137] transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-[0.85vw] h-[0.85vw] ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          {hasOthers && (
            <button
              type="button"
              onClick={() => setIsConfirmOpen(true)}
              disabled={Boolean(endingId)}
              className="flex items-center gap-[0.4vw] bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] border border-[#FCA5A5]/30 text-[0.78vw] font-medium px-[0.9vw] py-[0.45vw] rounded-[0.5vw] transition-colors cursor-pointer disabled:opacity-50"
            >
              <LogOut className="w-[0.85vw] h-[0.85vw]" />
              <span>Logout other devices</span>
            </button>
          )}
        </div>
      }
    >
      {sessions.length === 0 ? (
        <p className="py-[1vw] text-center text-[0.78vw] text-gray-500">{error || 'Loading active sessions...'}</p>
      ) : (
        <ul className="flex flex-col gap-[0.7vw]">
          {sessions.map((session) => (
            <li
              key={session.id}
              className={`bg-[#f8f9fa] border border-[#f0f2f5] rounded-[0.75vw] px-[1.1vw] py-[0.85vw] grid gap-[1vw] items-center ${
                hasOthers ? 'grid-cols-[2fr_1.1fr_1.2fr_1.3fr_7vw]' : 'grid-cols-[2fr_1.1fr_1.2fr_1.3fr]'
              }`}
            >
              <div className="flex items-center gap-[0.85vw] min-w-0">
                <DeviceIcon system={session.operatingSystem} />
                <div className="min-w-0">
                  <p className="text-[0.85vw] font-semibold text-gray-800 truncate">
                    {session.browser} on {session.operatingSystem}
                  </p>
                  <p className="text-[0.72vw] text-gray-500 mt-[0.1vw] truncate">
                    {session.location} <span className="text-gray-300">•</span>{' '}
                    {session.isCurrent ? (
                      <span className="text-emerald-600 font-medium">Active Now</span>
                    ) : (
                      `Last active ${formatTimeAgo(session.lastActiveTime)}`
                    )}
                  </p>
                </div>
              </div>
              <div className="text-center">
                {session.isCurrent && (
                  <span className="bg-[#DCFCE7] text-[#15803D] text-[0.7vw] font-medium px-[0.75vw] py-[0.2vw] rounded-full">
                    Current Session
                  </span>
                )}
              </div>
              <Detail label="IP Address">
                {session.ipAddress}
              </Detail>
              <Detail label="Last Activated">{formatDateTime(session.lastActiveTime)}</Detail>
              {!session.isCurrent && (
                <button
                  type="button"
                  onClick={() => end(session.id, () => endOwnSession(session.id), 'Device logged out successfully')}
                  disabled={Boolean(endingId)}
                  className="justify-self-end flex items-center gap-[0.35vw] whitespace-nowrap bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 text-[0.74vw] font-medium px-[0.85vw] py-[0.4vw] rounded-[0.45vw] shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  <LogOut className="w-[0.8vw] h-[0.8vw] text-gray-500" />
                  <span>{endingId === session.id ? 'Logging out...' : 'Logout'}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <AlertModal
        isOpen={isConfirmOpen}
        onClose={() => setIsConfirmOpen(false)}
        onConfirm={() => end('others', endOtherSessions, 'Logged out from all other devices')}
        type="danger"
        title="Log Out Other Devices"
        message="Are you sure you want to log out of all other devices? Unsaved work on them is lost."
        showCancel
        confirmText="Log Out Others"
        cancelText="Cancel"
        isLoading={endingId === 'others'}
      />
    </SettingsSection>
  );
}
