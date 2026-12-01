import React, { useState } from 'react';
import { useAdmin } from '../context/AdminContext';
import ProfileModal from './ProfileModal';

export default function AdminHeaderActions({ showNotificationBell = false, showChevron = false }) {
  const { adminUser } = useAdmin();
  const [modalOpen, setModalOpen] = useState(false);

  const avatarUrl =
    adminUser?.avatar ||
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80';

  const userName = adminUser?.name || 'Super Administrator';

  return (
    <div className="flex items-center gap-[0.75vw] relative select-none">
      {showNotificationBell && (
        <button
          type="button"
          className="w-[2.2vw] h-[2.2vw] rounded-full bg-[#f8fafc] border border-gray-200/80 flex items-center justify-center text-gray-500 hover:text-gray-800 hover:bg-gray-100 transition cursor-pointer"
          title="Notifications"
        >
          <svg
            className="w-[1.05vw] h-[1.05vw]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
            <path d="M13.73 21a2 2 0 0 1-3.46 0" />
          </svg>
        </button>
      )}

      {/* Profile Avatar trigger */}
      <button
        type="button"
        onClick={() => setModalOpen(true)}
        className="flex items-center gap-[0.35vw] cursor-pointer focus:outline-none transition transform active:scale-95"
        title="View Profile Details"
      >
        <img
          src={avatarUrl}
          alt={userName}
          className="w-[2.2vw] h-[2.2vw] rounded-full object-cover border border-gray-200 shadow-2xs hover:ring-2 hover:ring-blue-300 transition"
        />
        {showChevron && (
          <svg
            className="w-[0.85vw] h-[0.85vw] text-gray-400"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        )}
      </button>

      {/* Profile Modal */}
      <ProfileModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        user={adminUser}
      />
    </div>
  );
}
