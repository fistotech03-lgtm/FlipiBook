import React, { lazy, Suspense } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAdmin } from './context/AdminContext';
import { DesignerTemplatesProvider } from './context/DesignerTemplatesContext';
import { getDefaultAdminRoute, isDesignerOnlyUser } from './store/slices/adminAuthSlice';
import AdminSidebar from './components/AdminSidebar';
import DesignerSidebar from './components/DesignerSidebar';
import DashboardPage from './pages/DashboardPage';
import UserManagementPage from './pages/UserManagement/UserManagementPage';
import UserDetailPage from './pages/UserManagement/User/UserDetailPage';
import UserPricingPage from './pages/UserPricing/UserPricingPage';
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

const PageEditor = lazy(() => import('./editor/components/PageEditor/PageEditor'));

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
          <Route path="/" element={<DashboardPage />} />
          <Route path="/users" element={<UserManagementPage />} />
          <Route path="/users/:id" element={<UserDetailPage />} />
          <Route path="/user-pricing" element={<UserPricingPage />} />
          <Route path="/templates" element={<TemplateManagementPage />} />
          <Route path="/templates/:id" element={<TemplateDetails />} />
          <Route path="/management" element={<ManagementPage />} />
          <Route path="/management/role-access" element={<AdminRoleAccessPage />} />
          <Route path="/management/users" element={<AdminUserPage />} />
          <Route path="/3d-editor-assets" element={<ThreeDAssetsPage />} />
          <Route path="/forum" element={<ForumModerationPage />} />
          <Route path="/tickets" element={<TicketsModerationPage />} />
          <Route path="/designer" element={<Navigate to="/designer/my-templates" replace />} />
          <Route path="/designer/dashboard" element={<DesignerDashboardPage />} />
          <Route path="/designer/my-templates" element={<DesignerMyTemplatesPage />} />
          <Route path="/designer/approved-templates" element={<DesignerApprovedTemplatesPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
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
      <Routes>
        {/* Public Login Route */}
        <Route
          path="/login"
          element={
            adminUser ? <Navigate to={getDefaultAdminRoute(adminUser)} replace /> : <AdminLoginPage />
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
    </DesignerTemplatesProvider>
  );
}
