import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { AppWindow, BookOpen, ShieldCheck, UserCog, ClipboardList } from 'lucide-react';
import { useAdmin } from '../context/AdminContext';
import SettingsLink from './SettingsLink';
import { getTemplateListPath, getTemplateType } from '../utils/templateTypes';

export default function AdminSidebar() {
  const location = useLocation();
  const { adminUser } = useAdmin();
  const [managementOpen, setManagementOpen] = useState(
    location.pathname.startsWith('/management')
  );

  const isTemplatesRoute = location.pathname.startsWith('/templates');
  const [templatesOpen, setTemplatesOpen] = useState(isTemplatesRoute);
  useEffect(() => {
    if (isTemplatesRoute) setTemplatesOpen(true);
  }, [isTemplatesRoute]);

  // The open list, or the type of the template whose details are open (unknown when opened by a link)
  let openTemplateType = null;
  if (location.pathname === '/templates' || /^\/templates\/\d+$/.test(location.pathname)) {
    openTemplateType = getTemplateType(new URLSearchParams(location.search).get('type'));
  } else if (isTemplatesRoute && location.state?.template) {
    openTemplateType = getTemplateType(location.state.template.templateType);
  }

  // Determine which sections to render based on user role or permissions
  const isSuperAdmin = Boolean(adminUser?.isSuperAdmin);

  const permissions = Array.isArray(adminUser?.permissions)
    ? adminUser.permissions.reduce((acc, p) => {
      const key = String(p?.name || p?.id || '').toLowerCase().trim();
      if (key) acc[key] = Boolean(p.enabled);
      return acc;
    }, {})
    : null;

  const canViewDashboard = isSuperAdmin || permissions?.['dashboard'] === true;
  const canView3DAssets = isSuperAdmin || permissions?.['3d editor assets'] === true;
  const canViewUsers = isSuperAdmin || permissions?.['user management'] === true;
  const canViewUserPricing = isSuperAdmin || permissions?.['user pricing'] === true;
  const canViewCustomPlanRequests = isSuperAdmin || permissions?.['custom plan requests'] === true;
  const canViewTemplates = isSuperAdmin || permissions?.['template management'] === true;
  const canViewForum = isSuperAdmin || permissions?.['forum & feedback'] === true;
  const canViewTickets = isSuperAdmin || permissions?.['support tickets'] === true;
  const canViewDesigner = isSuperAdmin || permissions?.['designer'] === true;
  // Sub-permissions for Management modules
  const canViewRoleAccess = isSuperAdmin || permissions?.['management - role access'] === true;
  const canViewManagementUsers = isSuperAdmin || permissions?.['management - user'] === true;
  // Show Management accordion if at least one sub-page is permitted
  const canViewManagement = isSuperAdmin || canViewRoleAccess || canViewManagementUsers;

  return (
    <aside className="w-[18vw] bg-[#151c28] border-r border-[#1f293d] h-screen flex flex-col justify-between pt-[1.3vw] pb-[1.5vw] px-[1.2vw] select-none text-white flex-shrink-0">
      <div>
        {/* Brand Header */}
        <div className="flex items-center justify-center px-[0.85vw] pb-[1.2vw] border-b border-[#212a3b]">
          <img
            src="/Logo/logo.svg"
            alt="FlipiBook Super Admin"
            className="w-[11.5vw] h-auto object-contain"
          />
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

          {/* Divider: Overview -> Platform Modules */}
          {canViewDashboard && (canView3DAssets || canViewUsers || canViewUserPricing || canViewCustomPlanRequests || canViewTemplates) && (
            <div className="my-[0.55vw] border-t border-[#212a3b]" />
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

          {/* User Pricing */}
          {canViewUserPricing && (
            <NavLink
              to="/user-pricing"
              className={({ isActive }) =>
                `w-full flex items-center gap-[0.75vw] px-[0.85vw] py-[0.55vw] rounded-[0.5vw] transition-all text-[0.875vw] cursor-pointer select-none ${isActive
                  ? 'bg-[#2c3749] text-white font-medium shadow-xs'
                  : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
                }`
              }
            >
              <span className="shrink-0">
                <svg className="w-[1.15vw] h-[1.15vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="5" width="20" height="14" rx="2"></rect>
                  <line x1="2" y1="10" x2="22" y2="10"></line>
                </svg>
              </span>
              <span>User Pricing</span>
            </NavLink>
          )}

          {/* Custom Plan Requests */}
          {canViewCustomPlanRequests && (
            <NavLink
              to="/custom-plan-requests"
              className={({ isActive }) =>
                `w-full flex items-center gap-[0.75vw] px-[0.85vw] py-[0.55vw] rounded-[0.5vw] transition-all text-[0.875vw] cursor-pointer select-none ${isActive
                  ? 'bg-[#2c3749] text-white font-medium shadow-xs'
                  : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
                }`
              }
            >
              <span className="shrink-0">
                <ClipboardList className="w-[1.15vw] h-[1.15vw]" strokeWidth={1.8} />
              </span>
              <span>Custom Plan Requests</span>
            </NavLink>
          )}

          {/* Template Management with Sub-menu */}
          {canViewTemplates && (
            <div
              className={`rounded-[0.5vw] overflow-hidden transition-all duration-300 ${
                templatesOpen
                  ? 'ring-1 ring-[#283548] bg-[#1a2232]/60'
                  : ''
              }`}
            >
              <button
                type="button"
                aria-expanded={templatesOpen}
                onClick={() => setTemplatesOpen((prev) => !prev)}
                className={`w-full flex items-center justify-between px-[0.85vw] py-[0.55vw] rounded-[0.5vw] transition-all text-[0.875vw] cursor-pointer select-none ${
                  isTemplatesRoute && !templatesOpen
                    ? 'text-white font-medium bg-[#1e2738]'
                    : templatesOpen
                    ? 'text-white font-medium hover:bg-[#1e2738]/70'
                    : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
                }`}
              >
                <span className="flex items-center gap-[0.75vw]">
                  <span className="shrink-0">
                    <svg className="w-[1.15vw] h-[1.15vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
                      <polyline points="2 17 12 22 22 17"></polyline>
                      <polyline points="2 12 12 17 22 12"></polyline>
                    </svg>
                  </span>
                  <span>Template Management</span>
                </span>
                <svg
                  className={`w-[0.9vw] h-[0.9vw] transition-transform duration-300 text-gray-300 ${templatesOpen ? 'rotate-180' : ''}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              <div
                inert={!templatesOpen}
                className={`grid transition-all duration-300 ease-in-out ${
                  templatesOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                }`}
              >
                <div className="overflow-hidden">
                  <div className="px-[0.35vw] pb-[0.35vw] pt-[0.15vw] space-y-[0.2vw]">
                    {[
                      { type: 'book', label: 'Book Template', Icon: BookOpen },
                      { type: 'popup', label: 'Popup Template', Icon: AppWindow },
                    ].map(({ type, label, Icon }) => (
                      <Link
                        key={type}
                        to={getTemplateListPath(type)}
                        aria-current={openTemplateType === type ? 'page' : undefined}
                        className={`w-full flex items-center gap-[0.7vw] px-[0.75vw] py-[0.48vw] rounded-[0.45vw] text-[0.82vw] transition-all cursor-pointer select-none ${
                          openTemplateType === type
                            ? 'bg-[#2c3749] text-white font-medium shadow-xs'
                            : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
                        }`}
                      >
                        <Icon className="w-[1vw] h-[1vw] shrink-0" strokeWidth={1.8} />
                        <span>{label}</span>
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Divider: Platform Modules -> Support */}
          {(canViewDashboard || canView3DAssets || canViewUsers || canViewUserPricing || canViewCustomPlanRequests || canViewTemplates) &&
            (canViewForum || canViewTickets) && (
              <div className="my-[0.55vw] border-t border-[#212a3b]" />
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

          {/* Divider: Support -> Workspace & Management */}
          {(canViewDashboard || canView3DAssets || canViewUsers || canViewUserPricing || canViewCustomPlanRequests || canViewTemplates || canViewForum || canViewTickets) &&
            (canViewDesigner || canViewManagement) && (
              <div className="my-[0.55vw] border-t border-[#212a3b]" />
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
            <div
              className={`rounded-[0.5vw] overflow-hidden transition-all duration-300 ${
                managementOpen
                  ? 'ring-1 ring-[#283548] bg-[#1a2232]/60'
                  : ''
              }`}
            >
              <div
                onClick={() => setManagementOpen((prev) => !prev)}
                className={`w-full flex items-center justify-between px-[0.85vw] py-[0.55vw] rounded-[0.5vw] transition-all text-[0.875vw] cursor-pointer select-none ${
                  location.pathname.startsWith('/management') && !managementOpen
                    ? 'text-white font-medium bg-[#1e2738]'
                    : managementOpen
                    ? 'text-white font-medium hover:bg-[#1e2738]/70'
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
                  className={`w-[0.9vw] h-[0.9vw] transition-transform duration-300 text-gray-300 ${managementOpen ? 'rotate-180' : ''}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </div>

              {/* Smooth Accordion Sub-items */}
              <div
                className={`grid transition-all duration-300 ease-in-out ${
                  managementOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                }`}
              >
                <div className="overflow-hidden">
                  <div className="px-[0.35vw] pb-[0.35vw] pt-[0.15vw] space-y-[0.2vw]">
                    {canViewRoleAccess && (
                      <NavLink
                        to="/management/role-access"
                        className={({ isActive }) =>
                          `w-full flex items-center gap-[0.7vw] px-[0.75vw] py-[0.48vw] rounded-[0.45vw] text-[0.82vw] transition-all cursor-pointer select-none ${isActive
                            ? 'bg-[#2c3749] text-white font-medium shadow-xs'
                            : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
                          }`
                        }
                      >
                        <ShieldCheck className="w-[1vw] h-[1vw] shrink-0" strokeWidth={1.8} />
                        <span>Role Access</span>
                      </NavLink>
                    )}

                    {canViewManagementUsers && (
                      <NavLink
                        to="/management/users"
                        className={({ isActive }) =>
                          `w-full flex items-center gap-[0.7vw] px-[0.75vw] py-[0.48vw] rounded-[0.45vw] text-[0.82vw] transition-all cursor-pointer select-none ${isActive
                            ? 'bg-[#2c3749] text-white font-medium shadow-xs'
                            : 'text-gray-300 hover:bg-[#1e2738] hover:text-white font-normal'
                          }`
                        }
                      >
                        <UserCog className="w-[1vw] h-[1vw] shrink-0" strokeWidth={1.8} />
                        <span>User Accounts</span>
                      </NavLink>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </nav>
      </div>

      <div className="pt-[0.8vw] border-t border-[#212a3b]">
        <SettingsLink to="/settings" />
      </div>
    </aside>
  );
}
