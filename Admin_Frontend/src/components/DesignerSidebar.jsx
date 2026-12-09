import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAdmin } from '../context/AdminContext';
import { isDesignerOnlyUser } from '../store/slices/adminAuthSlice';

/**
 * Left navigation sidebar for the Designer workspace (/designer/*).
 * Matches the Super Admin dark sidebar layout with Designer-specific routes.
 */
export default function DesignerSidebar() {
  const navigate = useNavigate();
  const { adminUser, logout } = useAdmin();
  const hideBackToSuperAdmin = isDesignerOnlyUser(adminUser);

  const navLinkClass = ({ isActive }) =>
    `w-full flex items-center gap-[0.75vw] px-[0.85vw] py-[0.55vw] rounded-[0.5vw] transition-all text-[0.875vw] cursor-pointer select-none ${
      isActive
        ? 'bg-[#2c3749] text-white font-medium shadow-xs'
        : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
    }`;

  return (
    <aside className="w-[18vw] bg-[#151c28] border-r border-[#1f293d] h-screen flex flex-col justify-between py-[1.8vw] px-[1.2vw] select-none text-white flex-shrink-0">
      <div>
        {/* Brand Header */}
        <div className="flex items-center gap-[0.7vw] px-[0.6vw] pb-[1.8vw] border-b border-[#212a3b]">
          <div className="w-[1.9vw] h-[1.9vw] rounded-[0.4vw] flex items-center justify-center text-white">
            <svg
              className="w-[1.5vw] h-[1.5vw]"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <path d="M10.42 12.61a2.1 2.1 0 1 1 2.97 2.97L8.95 20 6 20.5l.5-2.95 3.92-4.94z" />
            </svg>
          </div>
          <span className="text-[1.2vw] font-bold text-white tracking-wide">
            Designer
          </span>
        </div>

        {/* Navigation Items */}
        <nav className="mt-[1.4vw] space-y-[0.25vw]">
          {/* Dashboard */}
          <NavLink to="/designer/dashboard" className={navLinkClass}>
            <span>
              <svg
                className="w-[1.1vw] h-[1.1vw]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="3" width="7" height="7" />
                <rect x="14" y="3" width="7" height="7" />
                <rect x="14" y="14" width="7" height="7" />
                <rect x="3" y="14" width="7" height="7" />
              </svg>
            </span>
            <span>Dashboard</span>
          </NavLink>

          {/* My Templates */}
          <NavLink to="/designer/my-templates" className={navLinkClass}>
            <span>
              <svg
                className="w-[1.1vw] h-[1.1vw]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="16" y1="13" x2="8" y2="13" />
                <line x1="16" y1="17" x2="8" y2="17" />
                <polyline points="10 9 9 9 8 9" />
              </svg>
            </span>
            <span>My Templates</span>
          </NavLink>

          {/* Approved Templates */}
          <NavLink to="/designer/approved-templates" className={navLinkClass}>
            <span>
              <svg
                className="w-[1.1vw] h-[1.1vw]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                <polyline points="22 4 12 14.01 9 11.01" />
              </svg>
            </span>
            <span>Approved Templates</span>
          </NavLink>
        </nav>
      </div>

      {/* Bottom Actions */}
      <div className="pt-[1vw] border-t border-[#212a3b] space-y-[0.3vw]">
        {!hideBackToSuperAdmin && (
          <button
            type="button"
            onClick={() => navigate('/')}
            className="w-full flex items-center gap-[0.85vw] px-[0.95vw] py-[0.65vw] rounded-[0.55vw] text-[0.83vw] font-medium text-[#9ca3af] hover:text-white hover:bg-[#1e2636] transition cursor-pointer"
          >
            <svg
              className="w-[1.05vw] h-[1.05vw]"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="19" y1="12" x2="5" y2="12" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
            <span>Back to Super Admin</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            if (window.confirm('Are you sure you want to log out?')) {
              logout();
              navigate('/login');
            }
          }}
          className="w-full flex items-center gap-[0.85vw] px-[0.95vw] py-[0.65vw] rounded-[0.55vw] text-[0.83vw] font-medium text-red-400 hover:text-red-300 hover:bg-red-500/10 transition cursor-pointer"
        >
          <svg
            className="w-[1.05vw] h-[1.05vw]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
          <span>Sign Out</span>
        </button>
      </div>
    </aside>
  );
}
