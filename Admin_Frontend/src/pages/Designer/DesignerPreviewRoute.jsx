import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import 'swiper/css/bundle';
import '../../editor/index.css';
import { injectFonts } from '../../editor/config/fonts';
import { getPageEditorState } from '../../editor/utils/storage/dbUtils';
import { getDesignerTemplate } from '../../services/api/designerApi';
import { useAdmin } from '../../context/AdminContext';

const FlipbookPreview = lazy(() => import('../../editor/components/PageEditor/modals/FlipbookPreview'));

let previewFontsInjected = false;

/**
 * Handles /preview on port 5174 when opened from Designer PageEditor.
 * Reads saved/unsaved template pages from IndexedDB and renders FlipbookPreview.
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
          return;
        }

        // Fall back to backend template if IndexedDB cache isn't present
        const res = await getDesignerTemplate(v_id);
        const tpl = res?.template;
        if (!cancelled && tpl && Array.isArray(tpl.pagesData) && tpl.pagesData.length > 0) {
          const visiblePages = tpl.pagesData
            .filter((p) => String(p.hide) !== '1' && p.isHidden !== true && String(p.isHidden) !== 'true')
            .map((p) => ({ ...p, content: p.html || p.content || '' }));

          setLocalPreview({
            v_id,
            pageName: tpl.title || 'Preview',
            pages: visiblePages,
            activePageIndex: typeof tpl.activePageIndex === 'number' ? tpl.activePageIndex : 0,
          });
        } else if (!cancelled) {
          setLocalPreview(null);
        }
      } catch (err) {
        console.warn('[DesignerPreviewRoute] Could not load preview state:', err);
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
            v_id={localPreview.v_id}
            currentBook={{
              v_id: localPreview.v_id,
              flipbookName: localPreview.pageName,
            }}
          />
        </div>
      ) : (
        <div className="w-screen h-screen flex flex-col items-center justify-center bg-[#1e222a] text-white gap-4 p-6 text-center">
          <p className="text-sm text-gray-300">No saved preview pages found for this template.</p>
          <button
            type="button"
            onClick={handleClosePreview}
            className="px-4 py-2 rounded-lg bg-[#EC5137] hover:bg-[#d8442c] text-xs font-semibold text-white cursor-pointer"
          >
            Back to Templates
          </button>
        </div>
      )}
    </Suspense>
  );
}
