import React, { Suspense, lazy, useEffect, useMemo } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import 'swiper/css/bundle';
import '../../editor/index.css';
import { injectFonts } from '../../editor/config/fonts';
import { ToastProvider } from '../../editor/components/CustomToast';
import { ModernToastProvider } from '../../editor/components/ModernToast';
import { ConfirmationProvider } from '../../editor/context/ConfirmationContext';
import { toggleAutoSave } from '../../editor/store/slices/activeBookSlice';
import { useAdmin } from '../../context/AdminContext';
import { useDesignerTemplates } from '../../context/DesignerTemplatesContext';
import AdminHeaderActions from '../../components/AdminHeaderActions';

const EditorLayout = lazy(() => import('../../editor/Layouts/EditorLayout'));

let fontsInjected = false;

/**
 * Hosts the standalone PageEditor inside Admin_Frontend (port 5174)
 * with Designer-specific top navigation and local IndexedDB/context state.
 */
export default function DesignerEditorRoute() {
  const { adminUser, isValidatingSession, showToast } = useAdmin();
  const { templates, updateTemplate, deleteTemplate } = useDesignerTemplates();
  const location = useLocation();
  const navigate = useNavigate();
  const { v_id } = useParams();
  const dispatch = useDispatch();

  useEffect(() => {
    if (!fontsInjected) {
      injectFonts();
      fontsInjected = true;
    }
    dispatch(toggleAutoSave(false));
  }, [dispatch]);

  const activeTemplate = useMemo(
    () => (v_id ? templates.find((t) => t.bookVId === v_id) : null),
    [templates, v_id]
  );

  const designerMode = useMemo(
    () => ({
      backTo: '/designer/my-templates',
      backLabel: 'Go back to Templates',
      templateStatus: activeTemplate?.status || 'Draft',
      onSaveTemplate: ({ pagesCount }) => {
        if (activeTemplate) {
          updateTemplate(activeTemplate.id, {
            ...(pagesCount ? { pages: pagesCount } : {}),
          });
        }
        showToast('Template saved locally.', 'success');
      },
      onSubmitForReview: ({ pagesCount } = {}) => {
        if (activeTemplate) {
          updateTemplate(activeTemplate.id, {
            status: 'Under Review',
            hasCorrections: false,
            ...(pagesCount ? { pages: pagesCount } : {}),
          });
        }
        showToast('Template submitted for review!', 'success');
      },
      onDeleteTemplate: () => {
        if (activeTemplate) {
          deleteTemplate(activeTemplate.id);
          showToast('Template deleted.', 'info');
        }
        navigate('/designer/my-templates');
      },
    }),
    [activeTemplate, updateTemplate, deleteTemplate, showToast, navigate]
  );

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

  return (
    <ToastProvider>
      <ModernToastProvider>
        <ConfirmationProvider>
          <Suspense
            fallback={
              <div className="w-screen h-screen flex items-center justify-center bg-white">
                <div className="w-8 h-8 border-4 border-[#EC5137] border-t-transparent rounded-full animate-spin" />
              </div>
            }
          >
            <EditorLayout
              designerMode={designerMode}
              customRightActions={<AdminHeaderActions showNotificationBell={false} />}
            />
          </Suspense>
        </ConfirmationProvider>
      </ModernToastProvider>
    </ToastProvider>
  );
}
