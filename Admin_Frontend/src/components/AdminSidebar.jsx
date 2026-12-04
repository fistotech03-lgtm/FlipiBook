import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAdmin } from '../context/AdminContext';
import AlertModal from './AlertModal';

export default function AdminSidebar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { adminUser, logout } = useAdmin();
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [managementOpen, setManagementOpen] = useState(
    location.pathname.startsWith('/management')
  );

  // Determine which sections to render based on user role or permissions
  const isSuperAdmin =
    Boolean(adminUser?.isSuperAdmin) ||
    String(adminUser?.role || '').toLowerCase().includes('super') ||
    String(adminUser?.designation || '').toLowerCase().includes('super');

  const permissions = Array.isArray(adminUser?.permissions)
    ? adminUser.permissions.reduce((acc, p) => {
        const key = String(p?.name || p?.id || '').toLowerCase().trim();
        if (key) acc[key] = Boolean(p.enabled);
        return acc;
      }, {})
    : null;

  const canViewDashboard = isSuperAdmin || permissions?.['dashboard'] !== false;
  const canView3DAssets = isSuperAdmin || permissions?.['3d editor assets'] !== false;
  const canViewUsers = isSuperAdmin || permissions?.['user management'] !== false;
  const canViewTemplates = isSuperAdmin || permissions?.['template management'] !== false;
  const canViewForum = isSuperAdmin || permissions?.['forum & feedback'] !== false;
  const canViewTickets = isSuperAdmin || permissions?.['support tickets'] !== false;
  const canViewDesigner = isSuperAdmin || permissions?.['designer'] !== false;
  // Sub-permissions for Management modules
  const canViewRoleAccess = isSuperAdmin || permissions?.['management - role access'] !== false;
  const canViewManagementUsers = isSuperAdmin || permissions?.['management - user'] !== false;
  // Show Management accordion if at least one sub-page or legacy management is permitted
  const canViewManagement = isSuperAdmin || (permissions?.['management'] !== false && (canViewRoleAccess || canViewManagementUsers));

  return (
    <aside className="w-[18vw] bg-[#151c28] border-r border-[#1f293d] h-screen flex flex-col justify-between py-[1.8vw] px-[1.2vw] select-none text-white flex-shrink-0">
      <div>
        {/* Brand Header */}
        <div className="flex items-center gap-[0.7vw] px-[0.6vw] pb-[1.8vw] border-b border-[#212a3b]">
          <div className="w-[1.9vw] h-[1.9vw] rounded-[0.4vw] flex items-center justify-center text-white">
            <svg className="w-[1.6vw] h-[1.6vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="M9 12l2 2 4-4" />
            </svg>
          </div>
          <span className="text-[1.2vw] font-bold text-white tracking-wide">
            Super Admin
          </span>
        </div>

        {/* Navigation Items */}
        <nav className="mt-[1.4vw] space-y-[0.25vw]">
          {/* Dashboard */}
          {canViewDashboard && (
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `w-full flex items-center gap-[0.75vw] px-[0.85vw] py-[0.55vw] rounded-[0.5vw] transition-all text-[0.875vw] cursor-pointer select-none ${isActive
                  ? 'bg-[#2c3749] text-white font-medium shadow-xs'
                  : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
                }`
              }
            >
              <span className="shrink-0">
                <svg className="w-[1.15vw] h-[1.15vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="7" height="7"></rect>
                  <rect x="14" y="3" width="7" height="7"></rect>
                  <rect x="14" y="14" width="7" height="7"></rect>
                  <rect x="3" y="14" width="7" height="7"></rect>
                </svg>
              </span>
              <span>Dashboard</span>
            </NavLink>
          )}

          {/* 3D Editor Assets */}
          {canView3DAssets && (
            <NavLink
              to="/3d-editor-assets"
              className={({ isActive }) =>
                `w-full flex items-center gap-[0.75vw] px-[0.85vw] py-[0.55vw] rounded-[0.5vw] transition-all text-[0.875vw] cursor-pointer select-none ${isActive
                  ? 'bg-[#2c3749] text-white font-medium shadow-xs'
                  : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
                }`
              }
            >
              <span className="shrink-0">
                <svg className="w-[1.15vw] h-[1.15vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                  <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
                  <line x1="12" y1="22.08" x2="12" y2="12"></line>
                </svg>
              </span>
              <span>3D Editor Assets</span>
            </NavLink>
          )}

          {/* User Management */}
          {canViewUsers && (
            <NavLink
              to="/users"
              className={({ isActive }) =>
                `w-full flex items-center gap-[0.75vw] px-[0.85vw] py-[0.55vw] rounded-[0.5vw] transition-all text-[0.875vw] cursor-pointer select-none ${isActive
                  ? 'bg-[#2c3749] text-white font-medium shadow-xs'
                  : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
                }`
              }
            >
              <span className="shrink-0">
                <svg className="w-[1.15vw] h-[1.15vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                  <circle cx="12" cy="7" r="4"></circle>
                </svg>
              </span>
              <span>User Management</span>
            </NavLink>
          )}

          {/* Template Management */}
          {canViewTemplates && (
            <NavLink
              to="/templates"
              className={({ isActive }) =>
                `w-full flex items-center gap-[0.75vw] px-[0.85vw] py-[0.55vw] rounded-[0.5vw] transition-all text-[0.875vw] cursor-pointer select-none ${isActive
                  ? 'bg-[#2c3749] text-white font-medium shadow-xs'
                  : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
                }`
              }
            >
              <span className="shrink-0">
                <svg className="w-[1.15vw] h-[1.15vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
                  <polyline points="2 17 12 22 22 17"></polyline>
                  <polyline points="2 12 12 17 22 12"></polyline>
                </svg>
              </span>
              <span>Template Management</span>
            </NavLink>
          )}

          {/* Forum & Feedback */}
          {canViewForum && (
            <NavLink
              to="/forum"
              className={({ isActive }) =>
                `w-full flex items-center gap-[0.75vw] px-[0.85vw] py-[0.55vw] rounded-[0.5vw] transition-all text-[0.875vw] cursor-pointer select-none ${isActive
                  ? 'bg-[#2c3749] text-white font-medium shadow-xs'
                  : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
                }`
              }
            >
              <span className="shrink-0">
                <svg className="w-[1.15vw] h-[1.15vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                </svg>
              </span>
              <span>Forum &amp; Feedback</span>
            </NavLink>
          )}

          {/* Support Tickets */}
          {canViewTickets && (
            <NavLink
              to="/tickets"
              className={({ isActive }) =>
                `w-full flex items-center gap-[0.75vw] px-[0.85vw] py-[0.55vw] rounded-[0.5vw] transition-all text-[0.875vw] cursor-pointer select-none ${isActive
                  ? 'bg-[#2c3749] text-white font-medium shadow-xs'
                  : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
                }`
              }
            >
              <span className="shrink-0">
                <svg className="w-[1.15vw] h-[1.15vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10"></circle>
                  <circle cx="12" cy="12" r="4"></circle>
                  <line x1="4.93" y1="4.93" x2="9.17" y2="9.17"></line>
                  <line x1="14.83" y1="14.83" x2="19.07" y2="19.07"></line>
                  <line x1="14.83" y1="9.17" x2="19.07" y2="4.93"></line>
                  <line x1="14.83" y1="9.17" x2="18.36" y2="5.64"></line>
                  <line x1="4.93" y1="19.07" x2="9.17" y2="14.83"></line>
                </svg>
              </span>
              <span>Support Tickets</span>
            </NavLink>
          )}

          {/* Designer Portal */}
          {canViewDesigner && (
            <NavLink
              to="/designer/my-templates"
              className={({ isActive }) =>
                `w-full flex items-center gap-[0.75vw] px-[0.85vw] py-[0.55vw] rounded-[0.5vw] transition-all text-[0.875vw] cursor-pointer select-none ${isActive || location.pathname.startsWith('/designer')
                  ? 'bg-[#2c3749] text-white font-medium shadow-xs'
                  : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
                }`
              }
            >
              <span className="shrink-0">
                <svg className="w-[1.15vw] h-[1.15vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                  <polyline points="14 2 14 8 20 8"></polyline>
                  <path d="M10.42 12.61a2.1 2.1 0 1 1 2.97 2.97L8.95 20 6 20.5l.5-2.95 3.92-4.94z"></path>
                </svg>
              </span>
              <span>Designer</span>
            </NavLink>
          )}

          {/* Management with Sub-menu */}
          {canViewManagement && (
            <div>
              <div
                onClick={() => setManagementOpen((prev) => !prev)}
                className={`w-full flex items-center justify-between px-[0.85vw] py-[0.55vw] rounded-[0.5vw] transition-all text-[0.875vw] cursor-pointer select-none ${location.pathname.startsWith('/management')
                  ? 'bg-[#2c3749]/60 text-white font-medium'
                  : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
                  }`}
              >
                <div className="flex items-center gap-[0.75vw]">
                  <span className="shrink-0">
                    <svg className="w-[1.15vw] h-[1.15vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="3"></circle>
                      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
                    </svg>
                  </span>
                  <span>Management</span>
                </div>
                <svg
                  className={`w-[0.9vw] h-[0.9vw] transition-transform duration-200 text-gray-300 ${managementOpen ? 'rotate-180' : ''
                    }`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </div>

              {/* Sub-items */}
              {managementOpen && (
                <div className="pl-[2.1vw] pr-[0.4vw] py-[0.2vw] space-y-[0.25vw] mt-[0.2vw]">
                  {canViewRoleAccess && (
                    <NavLink
                      to="/management/role-access"
                      className={({ isActive }) =>
                        `flex items-center gap-[0.6vw] px-[0.75vw] py-[0.48vw] rounded-[0.45vw] text-[0.82vw] transition-all cursor-pointer select-none ${isActive
                          ? 'bg-[#2c3749] text-white font-medium shadow-xs'
                          : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
                        }`
                      }
                    >
                      <span className="w-[0.38vw] h-[0.38vw] rounded-full bg-gray-400"></span>
                      <span>Role Access</span>
                    </NavLink>
                  )}

                  {canViewManagementUsers && (
                    <NavLink
                      to="/management/users"
                      className={({ isActive }) =>
                        `flex items-center gap-[0.6vw] px-[0.75vw] py-[0.48vw] rounded-[0.45vw] text-[0.82vw] transition-all cursor-pointer select-none ${isActive
                          ? 'bg-[#2c3749] text-white font-medium shadow-xs'
                          : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
                        }`
                      }
                    >
                      <span className="w-[0.38vw] h-[0.38vw] rounded-full bg-gray-400"></span>
                      <span>User Management</span>
                    </NavLink>
                  )}
                </div>
              )}
            </div>
          )}
        </nav>
      </div>

      {/* Logout Action at Bottom */}
      <div className="pt-[1vw] border-t border-[#212a3b]">
        <button
          type="button"
          onClick={() => setShowLogoutConfirm(true)}
          className="w-full flex items-center gap-[0.75vw] px-[0.85vw] py-[0.55vw] rounded-[0.5vw] text-[0.875vw] font-normal text-red-400 hover:text-red-300 hover:bg-red-500/10 transition-all cursor-pointer"
        >
          <svg className="w-[1.15vw] h-[1.15vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
            <polyline points="16 17 21 12 16 7"></polyline>
            <line x1="21" y1="12" x2="9" y2="12"></line>
          </svg>
          <span>Sign Out</span>
        </button>
      </div>

      <AlertModal
        isOpen={showLogoutConfirm}
        onClose={() => setShowLogoutConfirm(false)}
        onConfirm={() => {
          setShowLogoutConfirm(false);
          logout();
          navigate('/login');
        }}
        type="danger"
        title="Sign Out"
        message="Are you sure you want to log out of the Admin console?"
        showCancel
        confirmText="Sign Out"
        cancelText="Cancel"
      />
    </aside>
  );
}
