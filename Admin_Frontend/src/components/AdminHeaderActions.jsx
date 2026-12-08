import React, { useState } from 'react';
import { Bell } from 'lucide-react';
import { useAdmin } from '../context/AdminContext';
import ProfileModal from './ProfileModal';
import AdminNotificationDrawer from './AdminNotificationDrawer';

export default function AdminHeaderActions({ showNotificationBell = true, showChevron = false }) {
  const { adminUser } = useAdmin();
  const [modalOpen, setModalOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [imgError, setImgError] = useState(false);

  const avatarUrl =
    adminUser?.avatar && !adminUser.avatar.includes('images.unsplash.com') && adminUser.avatar !== '/relicon.svg' && adminUser.avatar !== '/Logo/relicon.svg'
      ? adminUser.avatar
      : '/Logo/flipibook.svg';

  const userName = adminUser?.name || 'Super Administrator';
  const initials = adminUser?.initials || userName.slice(0, 2).toUpperCase();

  return (
    <div className="flex items-center gap-[0.65vw] relative select-none flex-shrink-0">
      {showNotificationBell && (
        <>
          {/* Notification Bell Button (matching Frontend HomeNav) */}
          <button
            type="button"
            onClick={() => setNotifOpen((prev) => !prev)}
            aria-label="Notifications"
            aria-expanded={notifOpen}
            title="Notifications"
            className={`w-9 h-9 lg:w-[2.4vw] lg:h-[2.4vw] min-w-[34px] min-h-[34px] cursor-pointer flex items-center justify-center rounded-full border transition-all duration-200 group flex-shrink-0 relative ${
              notifOpen
                ? 'bg-[#ec5137] border-[#ec5137] text-white shadow-sm ring-2 ring-[#ec5137]/20'
                : 'bg-gray-50 hover:bg-gray-100 border-gray-200 text-gray-600 hover:text-gray-900'
            }`}
          >
            <Bell
              className={`w-4 h-4 lg:w-[1.1vw] lg:h-[1.1vw] transition-colors ${
                notifOpen ? 'text-white' : 'text-gray-600 group-hover:text-gray-900'
              }`}
            />
            {unreadCount > 0 && !notifOpen && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#ec5137] ring-2 ring-white" />
            )}
          </button>
        </>
      )}

      {/* Profile Avatar Trigger (matching Frontend HomeNav) */}
      <button
        type="button"
        onClick={() => setModalOpen(true)}
        aria-label="Admin profile details"
        aria-expanded={modalOpen}
        title="View Profile Details"
        className="w-9 h-9 lg:w-[2.4vw] lg:h-[2.4vw] min-w-[34px] min-h-[34px] rounded-full border border-gray-200 hover:border-gray-300 p-0.5 bg-white shadow-xs hover:ring-2 hover:ring-[#ec5137]/20 transition-all duration-200 cursor-pointer flex items-center justify-center overflow-hidden flex-shrink-0 active:scale-95"
      >
        {!imgError && avatarUrl ? (
          <img
            src={avatarUrl}
            alt={userName}
            onError={() => setImgError(true)}
            className="w-full h-full rounded-full object-cover"
          />
        ) : (
          <span className="w-full h-full rounded-full bg-gradient-to-tr from-[#ec5137] to-orange-400 text-white font-semibold text-xs flex items-center justify-center">
            {initials}
          </span>
        )}
      </button>

      {/* Notification Drawer */}
      {showNotificationBell && (
        <AdminNotificationDrawer
          isOpen={notifOpen}
          onClose={() => setNotifOpen(false)}
          onUnreadCountChange={setUnreadCount}
        />
      )}

      {/* Profile Modal */}
      <ProfileModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        user={adminUser}
      />
    </div>
  );
}
