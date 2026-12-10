import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  X,
  LayoutDashboard,
  Users,
  ShieldCheck,
  ChevronRight,
  LogOut,
  IdCard,
} from 'lucide-react';
import { useAdmin } from '../context/AdminContext';
import AlertModal from './AlertModal';

export default function ProfileModal({ isOpen, onClose, user }) {
  const navigate = useNavigate();
  const { logout, hasPermission } = useAdmin();
  const [imgError, setImgError] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleLogout = () => {
    setShowLogoutConfirm(true);
  };

  const confirmLogout = async () => {
    setShowLogoutConfirm(false);
    onClose();
    await logout();
    navigate('/login', { replace: true });
  };

  const avatarUrl =
    user?.avatar && !user.avatar.includes('images.unsplash.com') && user.avatar !== '/relicon.svg' && user.avatar !== '/Logo/relicon.svg'
      ? user.avatar
      : '/Logo/flipibook.svg';

  const name = user?.name || 'Super Administrator';
  const initials = user?.initials || name.slice(0, 2).toUpperCase();

  const rawRole = String(user?.designation || user?.role || '').trim();
  let resolvedDesignation = rawRole;
  if (/^[0-9a-fA-F]{24}$/.test(rawRole) || !resolvedDesignation || resolvedDesignation.toLowerCase() === 'admin') {
    resolvedDesignation = 'Super Admin';
  }

  const userId =
    user?.userId ||
    (user?.id && !/^[0-9a-fA-F]{24}$/.test(user.id) ? user.id : 'FLIP_ADMIN01');
  const email = user?.email || 'admin@flipibook.com';

  return (
    <>
      {createPortal(
        <>
          {/* Light Backdrop */}
          <div
            className="fixed inset-0 z-[150] cursor-default bg-black/15 backdrop-blur-[1px] transition-opacity"
            onClick={onClose}
          />

          {/* Top-Right Popup Modal Card (matching Frontend ProfileModal) */}
          <div
            className="fixed top-[4.5vw] right-[2vw] z-[160] w-[21vw] min-w-[300px] max-w-[360px] bg-white rounded-[1.2vw] shadow-[0_20px_50px_rgba(0,0,0,0.12),0_4px_12px_rgba(0,0,0,0.06)] border border-gray-100 overflow-hidden p-[1.1vw] animate-in fade-in zoom-in-95 duration-150 select-none"
            onClick={(e) => e.stopPropagation()}
          >
        {/* Header */}
        <div className="flex items-center justify-between mb-[0.9vw]">
          <div className="flex items-center gap-[0.5vw] flex-1 mr-[0.5vw]">
            <span className="text-[1.05vw] min-text-[15px] font-bold text-gray-900 tracking-tight">
              Profile
            </span>
            <div className="flex-1 h-[1px] bg-gray-100" />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile modal"
            className="w-[1.6vw] h-[1.6vw] min-w-[24px] min-h-[24px] rounded-[0.4vw] text-gray-400 hover:text-gray-700 hover:bg-gray-100 flex items-center justify-center transition-colors cursor-pointer"
            title="Close"
          >
            <X className="w-[0.95vw] h-[0.95vw] min-w-[14px] min-h-[14px]" strokeWidth={2} />
          </button>
        </div>

        {/* User Info Card with Top-Right Role Ribbon */}
        <div className="relative bg-gradient-to-b from-gray-50/70 to-white border border-gray-100 rounded-[0.9vw] p-[0.85vw] mb-[0.85vw] flex items-center gap-[0.85vw] overflow-hidden">
          {/* Role Badge Ribbon */}
          <div className="absolute top-0 right-0 bg-[#0066ff] text-white text-[0.62vw] font-bold px-[0.75vw] py-[0.2vw] rounded-bl-[0.4vw] rounded-tr-[0.9vw] shadow-sm select-none">
            {resolvedDesignation}
          </div>

          {/* Avatar */}
          <div className="w-[3.1vw] h-[3.1vw] min-w-[44px] min-h-[44px] rounded-full overflow-hidden ring-2 ring-white shadow-xs flex-shrink-0 flex items-center justify-center bg-gradient-to-tr from-[#ec5137] to-orange-400">
            {!imgError && avatarUrl ? (
              <img
                src={avatarUrl}
                alt={name}
                className="w-full h-full object-cover"
                onError={() => setImgError(true)}
              />
            ) : (
              <span className="text-[1.1vw] font-bold text-white select-none">
                {initials}
              </span>
            )}
          </div>

          {/* User Details */}
          <div className="flex flex-col min-w-0 pr-[3.5vw]">
            <h3 className="text-[0.88vw] font-bold text-gray-900 truncate leading-snug">
              {name}
            </h3>
            <p className="text-[0.68vw] text-gray-500 font-normal truncate mt-[0.05vw]">
              {email}
            </p>
            {userId && (
              <div className="inline-flex items-center gap-[0.3vw] text-[0.66vw] font-medium text-slate-600 mt-[0.2vw]">
                <IdCard className="w-[0.8vw] h-[0.8vw] min-w-[12px] min-h-[12px] text-[#ec5137] shrink-0" />
                <span className="truncate">{userId}</span>
              </div>
            )}
          </div>
        </div>

        {/* Navigation List */}
        <div className="flex flex-col gap-[0.2vw]">
          {hasPermission('Dashboard') && (
            <button
              type="button"
              onClick={() => {
                navigate('/');
                onClose();
              }}
              className="w-full flex items-center justify-between py-[0.55vw] px-[0.6vw] hover:bg-gray-50/90 rounded-[0.6vw] cursor-pointer transition-colors group text-left"
            >
              <div className="flex items-center gap-[0.65vw]">
                <div className="w-[1.8vw] h-[1.8vw] min-w-[26px] min-h-[26px] rounded-[0.45vw] bg-indigo-50 text-indigo-600 flex items-center justify-center transition-colors group-hover:bg-indigo-100">
                  <LayoutDashboard className="w-[0.9vw] h-[0.9vw] min-w-[14px] min-h-[14px]" />
                </div>
                <span className="text-[0.78vw] font-medium text-gray-700 group-hover:text-gray-900 transition-colors">
                  Dashboard
                </span>
              </div>
              <ChevronRight className="w-[0.8vw] h-[0.8vw] text-gray-400 group-hover:text-gray-600 transition-colors" />
            </button>
          )}

          {hasPermission('User Management') && (
            <button
              type="button"
              onClick={() => {
                navigate('/users');
                onClose();
              }}
              className="w-full flex items-center justify-between py-[0.55vw] px-[0.6vw] hover:bg-gray-50/90 rounded-[0.6vw] cursor-pointer transition-colors group text-left"
            >
              <div className="flex items-center gap-[0.65vw]">
                <div className="w-[1.8vw] h-[1.8vw] min-w-[26px] min-h-[26px] rounded-[0.45vw] bg-gray-100 text-gray-600 flex items-center justify-center transition-colors group-hover:bg-gray-200">
                  <Users className="w-[0.9vw] h-[0.9vw] min-w-[14px] min-h-[14px]" />
                </div>
                <span className="text-[0.78vw] font-medium text-gray-700 group-hover:text-gray-900 transition-colors">
                  User Management
                </span>
              </div>
              <ChevronRight className="w-[0.8vw] h-[0.8vw] text-gray-400 group-hover:text-gray-600 transition-colors" />
            </button>
          )}

          {(hasPermission('Management - Role Access') || hasPermission('Management - User')) && (
            <button
              type="button"
              onClick={() => {
                navigate('/management');
                onClose();
              }}
              className="w-full flex items-center justify-between py-[0.55vw] px-[0.6vw] hover:bg-gray-50/90 rounded-[0.6vw] cursor-pointer transition-colors group text-left"
            >
              <div className="flex items-center gap-[0.65vw]">
                <div className="w-[1.8vw] h-[1.8vw] min-w-[26px] min-h-[26px] rounded-[0.45vw] bg-gray-100 text-gray-600 flex items-center justify-center transition-colors group-hover:bg-gray-200">
                  <ShieldCheck className="w-[0.9vw] h-[0.9vw] min-w-[14px] min-h-[14px]" />
                </div>
                <span className="text-[0.78vw] font-medium text-gray-700 group-hover:text-gray-900 transition-colors">
                  Admin Management
                </span>
              </div>
              <ChevronRight className="w-[0.8vw] h-[0.8vw] text-gray-400 group-hover:text-gray-600 transition-colors" />
            </button>
          )}
        </div>

        {/* Divider */}
        <div className="h-[1px] bg-gray-100 my-[0.4vw]" />

        {/* Log Out Button */}
        <button
          type="button"
          onClick={handleLogout}
          className="w-full py-[0.5vw] px-[0.6vw] rounded-[0.6vw] text-red-600 hover:bg-red-50/70 text-[0.78vw] font-medium flex items-center justify-between transition-colors cursor-pointer group"
        >
          <div className="flex items-center gap-[0.65vw]">
            <div className="w-[1.8vw] h-[1.8vw] min-w-[26px] min-h-[26px] rounded-[0.45vw] bg-red-50 text-red-500 flex items-center justify-center transition-colors group-hover:bg-red-100">
              <LogOut className="w-[0.85vw] h-[0.85vw] min-w-[14px] min-h-[14px]" />
            </div>
            <span>Log Out</span>
          </div>
          <ChevronRight className="w-[0.8vw] h-[0.8vw] text-red-300 group-hover:text-red-500 transition-colors" />
        </button>
          </div>
        </>,
        document.body
      )}

      <AlertModal
        isOpen={showLogoutConfirm}
        onClose={() => setShowLogoutConfirm(false)}
        onConfirm={confirmLogout}
        type="danger"
        title="Sign Out"
        message="Are you sure you want to log out of the Admin console?"
        showCancel
        confirmText="Log Out"
        cancelText="Cancel"
      />
    </>
  );
}
