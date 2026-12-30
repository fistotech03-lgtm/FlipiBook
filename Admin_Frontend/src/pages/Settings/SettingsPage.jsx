import React, { useState } from 'react';
import AdminHeaderActions from '../../components/AdminHeaderActions';
import { useAdmin } from '../../context/AdminContext';
import { getOwnActivity, getOwnSessions } from '../../services/adminApi';
import ActiveSessionsSection from './ActiveSessionsSection';
import LoginActivitySection from './LoginActivitySection';
import ProfileSection from './ProfileSection';
import ResetPasswordView from './ResetPasswordView';
import SecuritySection from './SecuritySection';
import useOwnRecords from './useOwnRecords';

function SessionSections({ onResetPassword }) {
  const sessions = useOwnRecords(getOwnSessions, 'sessions');
  const activity = useOwnRecords(getOwnActivity, 'activities');
  const reloadBoth = () => {
    sessions.reload();
    activity.reload();
  };

  return (
    <>
      <ActiveSessionsSection
        sessions={sessions.records}
        isLoading={sessions.isLoading}
        error={sessions.error}
        onRefresh={sessions.reload}
        onChanged={reloadBoth}
      />
      <LoginActivitySection
        activities={activity.records}
        isLoading={activity.isLoading}
        error={activity.error}
        onRefresh={activity.reload}
        onResetPassword={onResetPassword}
      />
    </>
  );
}

/** Settings of the signed-in person. Open to everyone, whatever modules they have. */
export default function SettingsPage() {
  const { adminUser } = useAdmin();
  const [isResetting, setIsResetting] = useState(false);

  if (isResetting) return <ResetPasswordView onBack={() => setIsResetting(false)} />;

  return (
    <div className="w-full space-y-[1.1vw] font-sans pb-[2vw] text-slate-800 antialiased">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-[1.45vw] font-semibold text-slate-900 tracking-tight leading-tight">Settings</h1>
          <p className="text-[0.76vw] text-slate-600 font-normal mt-[0.1vw]">Manage your account settings.</p>
        </div>
        <AdminHeaderActions />
      </div>

      <ProfileSection />
      <SecuritySection isRecommended={adminUser.mustChangePassword} onChangePassword={() => setIsResetting(true)} />
      <SessionSections onResetPassword={() => setIsResetting(true)} />
    </div>
  );
}
