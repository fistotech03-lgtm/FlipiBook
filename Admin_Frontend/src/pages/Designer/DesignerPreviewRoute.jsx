import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import 'swiper/css/bundle';
import '@frontend/index.css';
import { injectFonts } from '@frontend/config/fonts';
import { queryClient } from '@frontend/queryClient';
import { ToastProvider } from '@frontend/components/CustomToast';
import { ModernToastProvider } from '@frontend/components/ModernToast';
import { ConfirmationProvider } from '@frontend/context/ConfirmationContext';
import { TranslationProvider } from '@frontend/context/TranslationContext';
import { getPageEditorState } from '@frontend/utils/storage/dbUtils';
import { useAdmin } from '../../context/AdminContext';

const PreviewPage = lazy(() => import('@frontend/pages/PreviewPage'));
const FlipbookPreview = lazy(() => import('@frontend/components/PageEditor/modals/FlipbookPreview'));

let previewFontsInjected = false;

/**
 * Handles /preview on port 5174 when opened from Designer PageEditor.
 * Reads unsaved pages from IndexedDB first (for UI-only mode), falling back to
 * Frontend's PreviewPage when no local cache exists.
 */
export default function DesignerPreviewRoute() {
  const { adminUser, isValidatingSession } = useAdmin();
  const location = useLocation();
  const navigate = useNavigate();

  const [localPreview, setLocalPreview] = useState(null);
  const [checkedLocal, setCheckedLocal] = useState(false);

  useEffect(() => {
    if (!previewFontsInjected) {
      injectFonts();
      previewFontsInjected = true;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadLocal = async () => {
      const searchParams = new URLSearchParams(location.search);
      const v_id = searchParams.get('v_id');

      if (!v_id) {
        if (!cancelled) {
          setLocalPreview(null);
          setCheckedLocal(true);
        }
        return;
      }

      try {
        const cached = await getPageEditorState(v_id);
        if (!cancelled && cached && Array.isArray(cached.pages) && cached.pages.length > 0) {
          const visiblePages = cached.pages
            .filter((p) => String(p.hide) !== '1' && p.isHidden !== true && String(p.isHidden) !== 'true')
            .map((p) => ({ ...p, content: p.html || p.content || '' }));

          setLocalPreview({
            v_id,
            pageName: cached.pageName || cached.bookName || 'Preview',
            pages: visiblePages,
            activePageIndex: typeof cached.activePageIndex === 'number' ? cached.activePageIndex : 0,
          });
        } else if (!cancelled) {
          setLocalPreview(null);
        }
      } catch (err) {
        console.warn('[DesignerPreviewRoute] Could not read IndexedDB preview state:', err);
        if (!cancelled) setLocalPreview(null);
      } finally {
        if (!cancelled) setCheckedLocal(true);
      }
    };

    setCheckedLocal(false);
    loadLocal();
    return () => {
      cancelled = true;
    };
  }, [location.search]);

  if (!checkedLocal || (isValidatingSession && !localPreview)) {
    return (
      <div className="w-screen h-screen flex items-center justify-center bg-[#22252A]">
        <div className="w-8 h-8 border-4 border-[#EC5137] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!adminUser && !localPreview) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  const handleClosePreview = () => {
    if (window.opener) {
      window.close();
      return;
    }
    const v_id = new URLSearchParams(location.search).get('v_id');
    if (v_id) {
      navigate(`/designer/editor/default/${encodeURIComponent(v_id)}`, { replace: true });
    } else {
      navigate('/designer/my-templates', { replace: true });
    }
  };

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <ModernToastProvider>
          <ConfirmationProvider>
            <TranslationProvider>
              <Suspense
                fallback={
                  <div className="w-screen h-screen flex items-center justify-center bg-[#22252A]">
                    <div className="w-8 h-8 border-4 border-[#EC5137] border-t-transparent rounded-full animate-spin" />
                  </div>
                }
              >
                {localPreview ? (
                  <div style={{ width: '100vw', height: '100vh', margin: 0, padding: 0 }}>
                    <FlipbookPreview
                      pages={localPreview.pages}
                      pageName={localPreview.pageName}
                      onClose={handleClosePreview}
                      isMobile={false}
                      isDoublePage={false}
                      targetPage={localPreview.activePageIndex}
                      settings={{}}
                      baseUrl=""
                      v_id={localPreview.v_id}
                      isPublishedPreview={false}
                      isLoadingParent={false}
                      currentBook={{
                        v_id: localPreview.v_id,
                        flipbookName: localPreview.pageName,
                      }}
                    />
                  </div>
                ) : (
                  <PreviewPage />
                )}
              </Suspense>
            </TranslationProvider>
          </ConfirmationProvider>
        </ModernToastProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
