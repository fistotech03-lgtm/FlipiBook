import React, { lazy, Suspense } from 'react';
import { Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import { useAdmin } from './context/AdminContext';
import { DesignerTemplatesProvider } from './context/DesignerTemplatesContext';
import { AdminNotificationsProvider } from './context/AdminNotificationsContext';
import { getDefaultAdminRoute, hasAdminModulePermission, isDesignerOnlyUser } from './store/slices/adminAuthSlice';
import AdminSidebar from './components/AdminSidebar';
import DesignerSidebar from './components/DesignerSidebar';
import AdminHeaderActions from './components/AdminHeaderActions';
import DashboardPage from './pages/DashboardPage';
import UserManagementPage from './pages/UserManagement/UserManagementPage';
import UserDetailPage from './pages/UserManagement/User/UserDetailPage';
import UserPricingPage from './pages/UserPricing/UserPricingPage';
import CustomPlanRequestsPage from './pages/UserPricing/CustomPlanRequestsPage';
import TemplateManagementPage from './pages/TemplateManagement/TemplateManagementPage';
import TemplateDetails from './pages/TemplateManagement/TemplateDetails';
import ManagementPage from './pages/Management/ManagementPage';
import AdminRoleAccessPage from './pages/Management/AdminRoleAccess/AdminRoleAccessPage';
import AdminUserPage from './pages/Management/AdminUserManagement/AdminUserPage';
import ThreeDAssetsPage from './pages/ThreeDAssetsPage';
import ForumModerationPage from './pages/ForumModerationPage';
import TicketsModerationPage from './pages/TicketsModerationPage';
import DesignerDashboardPage from './pages/Designer/DesignerDashboardPage';
import DesignerMyTemplatesPage from './pages/Designer/DesignerMyTemplatesPage';
import DesignerApprovedTemplatesPage from './pages/Designer/DesignerApprovedTemplatesPage';
import DesignerEditorRoute from './pages/Designer/DesignerEditorRoute';
import DesignerPreviewRoute from './pages/Designer/DesignerPreviewRoute';
import AdminLoginPage from './pages/AdminLoginPage';
import SettingsPage from './pages/Settings/SettingsPage';

const PageEditor = lazy(() => import('./editor/components/PageEditor/PageEditor'));

function TemplatesParamRoute({ adminUser }) {
  const { id } = useParams();
  const isPageNumber = /^\d+$/.test(String(id || ''));
  return (
    <PermissionRoute moduleKey="template management" adminUser={adminUser}>
      {isPageNumber ? <TemplateManagementPage /> : <TemplateDetails />}
    </PermissionRoute>
  );
}

function PermissionRoute({ moduleKey, adminUser, children }) {
  const location = useLocation();
  if (!hasAdminModulePermission(adminUser, moduleKey)) {
    const fallbackRoute = getDefaultAdminRoute(adminUser);
    if (!fallbackRoute || fallbackRoute === location.pathname) {
      return (
        <div className="w-full h-full flex flex-col">
          <div className="flex items-center justify-end shrink-0">
            <AdminHeaderActions />
          </div>
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
            <h2 className="text-lg font-semibold text-gray-800">No Module Access</h2>
            <p className="text-sm text-gray-500 mt-1">
              Your role does not currently have any enabled modules. Contact Super Admin for access.
            </p>
          </div>
        </div>
      );
    }
    return <Navigate to={fallbackRoute} replace />;
  }
  return children;
}

function ProtectedLayout() {
  const { adminUser, isValidatingSession } = useAdmin();
  const location = useLocation();
  const isDesignerRoute = location.pathname.startsWith('/designer');

  if (isValidatingSession) {
    return (
      <div className="w-screen h-screen flex items-center justify-center bg-gray-50">
        <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!adminUser) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (isDesignerOnlyUser(adminUser) && !isDesignerRoute) {
    return <Navigate to="/designer/my-templates" replace />;
  }

  return (
    <div className="w-screen h-screen overflow-hidden bg-white text-gray-800 font-sans antialiased flex">
      {/* Left Dark Sidebar: Super Admin or Designer */}
      {isDesignerRoute ? <DesignerSidebar /> : <AdminSidebar />}

      {/* Right Main Content Canvas */}
      <main className="flex-1 h-screen overflow-y-auto bg-white p-[2vw] font-sans">
        <Routes>
          <Route
            path="/"
            element={
              <PermissionRoute moduleKey="dashboard" adminUser={adminUser}>
                <DashboardPage />
              </PermissionRoute>
            }
          />
          <Route
            path="/users"
            element={
              <PermissionRoute moduleKey="user management" adminUser={adminUser}>
                <UserManagementPage />
              </PermissionRoute>
            }
          />
          <Route
            path="/users/:id"
            element={
              <PermissionRoute moduleKey="user management" adminUser={adminUser}>
                <UserDetailPage />
              </PermissionRoute>
            }
          />
          <Route
            path="/user-pricing"
            element={
              <PermissionRoute moduleKey="user pricing" adminUser={adminUser}>
                <UserPricingPage />
              </PermissionRoute>
            }
          />
          <Route
            path="/custom-plan-requests"
            element={
              <PermissionRoute moduleKey="custom plan requests" adminUser={adminUser}>
                <CustomPlanRequestsPage />
              </PermissionRoute>
            }
          />
          <Route
            path="/templates"
            element={
              <PermissionRoute moduleKey="template management" adminUser={adminUser}>
                <TemplateManagementPage />
              </PermissionRoute>
            }
          />
          <Route
            path="/templates/:id"
            element={<TemplatesParamRoute adminUser={adminUser} />}
          />
          <Route
            path="/management"
            element={
              <PermissionRoute moduleKey="management" adminUser={adminUser}>
                <ManagementPage />
              </PermissionRoute>
            }
          />
          <Route
            path="/management/role-access"
            element={
              <PermissionRoute moduleKey="management - role access" adminUser={adminUser}>
                <AdminRoleAccessPage />
              </PermissionRoute>
            }
          />
          <Route
            path="/management/users"
            element={
              <PermissionRoute moduleKey="management - user" adminUser={adminUser}>
                <AdminUserPage />
              </PermissionRoute>
            }
          />
          <Route
            path="/3d-editor-assets"
            element={
              <PermissionRoute moduleKey="3d editor assets" adminUser={adminUser}>
                <ThreeDAssetsPage />
              </PermissionRoute>
            }
          />
          <Route
            path="/forum"
            element={
              <PermissionRoute moduleKey="forum & feedback" adminUser={adminUser}>
                <ForumModerationPage />
              </PermissionRoute>
            }
          />
          <Route
            path="/tickets"
            element={
              <PermissionRoute moduleKey="support tickets" adminUser={adminUser}>
                <TicketsModerationPage />
              </PermissionRoute>
            }
          />
          <Route
            path="/designer"
            element={
              <PermissionRoute moduleKey="designer" adminUser={adminUser}>
                <Navigate to="/designer/my-templates" replace />
              </PermissionRoute>
            }
          />
          <Route
            path="/designer/dashboard"
            element={
              <PermissionRoute moduleKey="designer" adminUser={adminUser}>
                <DesignerDashboardPage />
              </PermissionRoute>
            }
          />
          <Route
            path="/designer/my-templates"
            element={
              <PermissionRoute moduleKey="designer" adminUser={adminUser}>
                <DesignerMyTemplatesPage />
              </PermissionRoute>
            }
          />
          <Route
            path="/designer/my-templates/:page"
            element={
              <PermissionRoute moduleKey="designer" adminUser={adminUser}>
                <DesignerMyTemplatesPage />
              </PermissionRoute>
            }
          />
          <Route
            path="/designer/approved-templates"
            element={
              <PermissionRoute moduleKey="designer" adminUser={adminUser}>
                <DesignerApprovedTemplatesPage />
              </PermissionRoute>
            }
          />
          {/* Same page twice, so designers keep their own sidebar */}
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/designer/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to={getDefaultAdminRoute(adminUser) || '/'} replace />} />
        </Routes>
      </main>
    </div>
  );
}

export default function App() {
  const { adminUser, isValidatingSession } = useAdmin();

  if (isValidatingSession) {
    return (
      <div className="w-screen h-screen flex items-center justify-center bg-gray-50">
        <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <DesignerTemplatesProvider>
      <AdminNotificationsProvider>
      <Routes>
        {/* Public Login Route */}
        <Route
          path="/login"
          element={
            adminUser ? <Navigate to={getDefaultAdminRoute(adminUser) || '/'} replace /> : <AdminLoginPage />
          }
        />

        {/* Full-screen Designer PageEditor (runs on same port 5174) */}
        <Route path="/designer/editor" element={<DesignerEditorRoute />}>
          <Route
            index
            element={
              <Suspense fallback={null}>
                <PageEditor />
              </Suspense>
            }
          />
          <Route
            path=":folder/:v_id"
            element={
              <Suspense fallback={null}>
                <PageEditor />
              </Suspense>
            }
          />
          <Route
            path=":v_id"
            element={
              <Suspense fallback={null}>
                <PageEditor />
              </Suspense>
            }
          />
        </Route>

        {/* Designer Flipbook Preview Route (same port 5174) */}
        <Route path="/preview" element={<DesignerPreviewRoute />} />

        {/* All protected Admin views */}
        <Route path="/*" element={<ProtectedLayout />} />
      </Routes>
      </AdminNotificationsProvider>
    </DesignerTemplatesProvider>
  );
}
