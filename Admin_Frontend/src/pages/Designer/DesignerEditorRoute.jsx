import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import 'swiper/css/bundle';
import '../../editor/index.css';
import { injectFonts } from '../../editor/config/fonts';
import { ToastProvider } from '@shared/ui';
import { ModernToastProvider } from '@shared/ui';
import { ConfirmationProvider } from '../../editor/context/ConfirmationContext';
import { toggleAutoSave } from '../../editor/store/slices/activeBookSlice';
import { useAdmin } from '../../context/AdminContext';
import { requestAdminLiveSync } from '../../services/adminLive';
import { toSeenCorrections } from '../../utils/templateLive';
import { useDesignerTemplates } from '../../context/DesignerTemplatesContext';
import { saveDesignerTemplatePages } from '../../services/api/designerApi';
import AdminHeaderActions from '../../components/AdminHeaderActions';

const EditorLayout = lazy(() => import('../../editor/Layouts/EditorLayout'));

let fontsInjected = false;

/**
 * Hosts the standalone PageEditor inside Admin_Frontend (port 5174)
 * with Designer-specific top navigation and local IndexedDB/context state.
 */
export default function DesignerEditorRoute() {
  const { adminUser, isValidatingSession, showToast } = useAdmin();
  const { templates, isLoading: isTemplatesLoading, updateTemplate, submitTemplate, revokeSubmitTemplate, deleteTemplate, refreshTemplates } = useDesignerTemplates();
  const location = useLocation();
  const navigate = useNavigate();
  const { v_id } = useParams();
  const dispatch = useDispatch();
  const [loadedTemplate, setLoadedTemplate] = useState(null);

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

  const effectiveTemplate = useMemo(() => {
    if (activeTemplate && loadedTemplate) {
      const aTime = new Date(activeTemplate.updatedAt || 0).getTime();
      const lTime = new Date(loadedTemplate.updatedAt || 0).getTime();
      return lTime >= aTime ? loadedTemplate : activeTemplate;
    }
    return loadedTemplate || activeTemplate || null;
  }, [activeTemplate, loadedTemplate]);

  const designerMode = useMemo(
    () => ({
      backTo: '/designer/my-templates',
      backLabel: 'Go back to Templates',
      templateType: effectiveTemplate?.templateType || 'book',
      templateStatus: effectiveTemplate?.status || 'Draft',
      isStatusLoading: !effectiveTemplate,
      hasCorrections: Boolean(effectiveTemplate?.hasCorrections),
      editedAfterApproval: Boolean(effectiveTemplate?.editedAfterApproval),
      onTemplateLoaded: (tpl) => {
        if (tpl) setLoadedTemplate(tpl);
      },
      onTemplateDeleted: () => {
        showToast('This template was deleted. Your changes can no longer be saved.', 'error');
      },
      onAfterSave: async ({ silent = false } = {}) => {
        if (effectiveTemplate?.status === 'Approved') {
          setLoadedTemplate((prev) => ({
            ...(prev || effectiveTemplate),
            editedAfterApproval: true,
          }));
        }
        await refreshTemplates();
        if (!silent) {
          showToast('Template saved.', 'success');
        }
      },
      onSaveTemplate: async ({ bookVId, pagesCount, pages, activePageIndex, width, height, pageName, silent = false }) => {
        const targetVId = bookVId || effectiveTemplate?.bookVId || v_id;
        try {
          if (targetVId && Array.isArray(pages)) {
            await saveDesignerTemplatePages(targetVId, {
              pagesData: pages,
              activePageIndex: activePageIndex || 0,
              width,
              height,
              pageName,
            });
            await refreshTemplates();
          } else if (effectiveTemplate && pagesCount) {
            await updateTemplate(effectiveTemplate.id, { pages: pagesCount });
          }
          if (!silent) {
            showToast('Template saved.', 'success');
          }
          return true;
        } catch (err) {
          showToast(err?.response?.data?.message || 'Failed to save template pages.', 'error');
          return false;
        }
      },
      onSubmitForReview: async ({ bookVId, pagesCount } = {}) => {
        const targetId = effectiveTemplate?.id || bookVId || v_id;
        const isCorrectionSubmission = Boolean(effectiveTemplate?.hasCorrections);
        if (targetId) {
          try {
            if (effectiveTemplate && pagesCount && effectiveTemplate.pages !== pagesCount) {
              await updateTemplate(effectiveTemplate.id, { pages: pagesCount });
            }
            const updated = await submitTemplate(
              targetId,
              isCorrectionSubmission
                ? {
                    isCorrectionSubmission: true,
                    seenCorrections: toSeenCorrections(
                      (loadedTemplate || effectiveTemplate)?.corrections
                    ),
                  }
                : {},
              { linksChecked: true } // the editor checks them before calling this
            );
            if (updated) {
              setLoadedTemplate(updated);
            }
          } catch (err) {
            showToast(err?.response?.data?.message || 'Failed to submit template for review.', 'error');
            if (err?.response?.status === 409) requestAdminLiveSync(); // show what changed
            return false;
          }
        }
        const isApprovedResubmit = effectiveTemplate?.status === 'Approved';
        showToast(
          isCorrectionSubmission
            ? 'Updated corrections submitted for review!'
            : isApprovedResubmit
            ? 'Template resubmitted for review!'
            : 'Template submitted for review!',
          'success'
        );
        return true;
      },
      onRevokeSubmit: async () => {
        const targetId = effectiveTemplate?.id || v_id;
        if (!targetId) return false;
        try {
          const updated = await revokeSubmitTemplate(targetId);
          if (updated) {
            setLoadedTemplate(updated);
          }
          showToast('Submission revoked. Template moved back to Draft.', 'success');
          return true;
        } catch (err) {
          showToast(err?.response?.data?.message || 'Failed to revoke template submission.', 'error');
          return false;
        }
      },
      onDeleteTemplate: async () => {
        if (effectiveTemplate) {
          try {
            await deleteTemplate(effectiveTemplate.id);
            showToast('Template deleted.', 'info');
          } catch (err) {
            showToast(err?.response?.data?.message || 'Failed to delete template.', 'error');
            return;
          }
        }
        navigate('/designer/my-templates');
      },
    }),
    [effectiveTemplate, loadedTemplate, v_id, updateTemplate, submitTemplate, revokeSubmitTemplate, deleteTemplate, refreshTemplates, showToast, navigate]
  );

  if (isValidatingSession) {
    return (
      <div className="w-screen h-screen flex items-center justify-center bg-gray-50">
        <div className="w-[2.22vw] h-[2.22vw] border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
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
                <div className="w-[2.22vw] h-[2.22vw] border-4 border-[#EC5137] border-t-transparent rounded-full animate-spin" />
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
