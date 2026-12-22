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
      const preferBackend = searchParams.get('source') === 'backend';

      if (!v_id) {
        if (!cancelled) {
          setLocalPreview(null);
          setCheckedLocal(true);
        }
        return;
      }

      const toPreviewPages = (list) =>
        list
          .filter((p) => String(p.hide) !== '1' && p.isHidden !== true && String(p.isHidden) !== 'true')
          .map((p) => ({ ...p, content: p.html || p.content || '' }));

      try {
        const [cached, backendRes] = await Promise.all([
          getPageEditorState(v_id).catch(() => null),
          getDesignerTemplate(v_id).catch(() => null),
        ]);

        const tpl = backendRes?.template || null;
        const hasCached = Boolean(cached && Array.isArray(cached.pages) && cached.pages.length > 0);
        const hasBackend = Boolean(tpl && Array.isArray(tpl.pagesData) && tpl.pagesData.length > 0);

        const cachedTs = Number(cached?.timestamp) || 0;
        const backendTs = tpl?.updatedAt ? new Date(tpl.updatedAt).getTime() : 0;
        const useBackend = preferBackend
          ? hasBackend
          : hasBackend && (!hasCached || backendTs > cachedTs);

        if (!cancelled && useBackend) {
          setLocalPreview({
            v_id,
            pageName: tpl.title || 'Preview',
            pages: toPreviewPages(tpl.pagesData),
            activePageIndex: typeof tpl.activePageIndex === 'number' ? tpl.activePageIndex : 0,
          });
          return;
        }

        if (!cancelled && hasCached) {
          setLocalPreview({
            v_id,
            pageName: cached.pageName || cached.bookName || 'Preview',
            pages: toPreviewPages(cached.pages),
            activePageIndex: typeof cached.activePageIndex === 'number' ? cached.activePageIndex : 0,
          });
          return;
        }

        if (!cancelled) {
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
        <div className="w-[2.22vw] h-[2.22vw] border-4 border-[#EC5137] border-t-transparent rounded-full animate-spin" />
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
    const searchParams = new URLSearchParams(location.search);
    const v_id = searchParams.get('v_id');
    const folder = searchParams.get('folder') || 'default';
    if (v_id) {
      navigate(`/designer/editor/${encodeURIComponent(folder)}/${encodeURIComponent(v_id)}`, { replace: true });
    } else {
      navigate('/designer/my-templates', { replace: true });
    }
  };

  return (
    <Suspense
      fallback={
        <div className="w-screen h-screen flex items-center justify-center bg-[#22252A]">
          <div className="w-[2.22vw] h-[2.22vw] border-4 border-[#EC5137] border-t-transparent rounded-full animate-spin" />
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
        <div className="w-screen h-screen flex flex-col items-center justify-center bg-[#1e222a] text-white gap-[1.11vw] p-[1.67vw] text-center">
          <p className="text-[0.95vw] text-gray-300">No saved preview pages found for this template.</p>
          <button
            type="button"
            onClick={handleClosePreview}
            className="px-[1.11vw] py-[0.56vw] rounded-[0.55vw] bg-[#EC5137] hover:bg-[#d8442c] text-[0.8vw] font-semibold text-white cursor-pointer"
          >
            Back to Templates
          </button>
        </div>
      )}
    </Suspense>
  );
}
