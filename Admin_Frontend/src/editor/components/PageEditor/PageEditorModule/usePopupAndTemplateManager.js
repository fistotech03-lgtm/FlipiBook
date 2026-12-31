/**
 * usePopupAndTemplateManager.js
 * Manages modal-based interactive popup customization (sub-template picker,
 * popup editing context, live apply/cancel) and template ingestion/page insertion.
 */

import { useCallback, useState } from 'react';
import { TEMPLATES as popupTemplates, fetchApprovedPopupTemplates } from '../Interaction/PopupTemplateSelection';
import { formatTemplateSvgToPageSvg, safeSerializeSvg } from '../utils/editorUtils';
import { parseLayersFromSVG } from './svgFilterUtils';
import { updatePagesBehindPopup } from './popupPages';

export const usePopupAndTemplateManager = ({
  pages,
  setPages,
  activePageIndex,
  setActivePageIndex,
  saveToHistory,
  setHasUnsavedChanges,
  getFlipbookDimensions,
  isDoublePage,
  setIsDoublePage,
  selectedLayerId,
  setSelectedLayerId,
  multiSelectedIds,
  setMultiSelectedIds,
  currentFrameId,
  setCurrentFrameId,
  history,
  setHistory,
  redoStack,
  setRedoStack,
  activeTopTool,
  setActiveTopTool,
  createDefaultPageData
}) => {
  const [popupEditContext, setPopupEditContext] = useState(null);
  const setPagesBehindPopup = useCallback(
    (update) => setPopupEditContext((context) => updatePagesBehindPopup(context, update)),
    []
  );
  const [showPopupTemplateChange, setShowPopupTemplateChange] = useState(false);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [templateTargetIndex, setTemplateTargetIndex] = useState(null);

    const onCustomizePopup = async (templateId, elementId, pageIndex) => {
    const isAlreadyEditing = !!popupEditContext;

    // Try to find existing custom HTML (or saved pages/pop/ SVG src) on the element
    let initialSvgText = null;
    let existingTemplateId = null;
    let existingPopupSrc = null;
    try {
      const originalPage = isAlreadyEditing ? popupEditContext.backup.pages[pageIndex] : pages[pageIndex];
      if (originalPage && originalPage.html) {
        const parser = new DOMParser();
        const doc = parser.parseFromString(originalPage.html, 'image/svg+xml');
        const el = doc.getElementById(elementId) || doc.querySelector(`[data-name="${elementId}"]`);
        if (el) {
          existingTemplateId = el.getAttribute('data-interaction-value');
          if (existingTemplateId === templateId || !templateId) {
            initialSvgText = el.getAttribute('data-interaction-popup-custom-html');
            if (!initialSvgText) {
              existingPopupSrc = el.getAttribute('data-interaction-popup-src');
            }
          }
        }
      }
      if (!initialSvgText) {
        const editorDoc = document.getElementById('main-flipbook-editor')?.contentDocument || document;
        const liveEl = editorDoc.getElementById?.(elementId) || document.getElementById(elementId) || editorDoc.querySelector?.(`[data-name="${elementId}"]`);
        if (liveEl) {
          initialSvgText = liveEl.getAttribute('data-interaction-popup-custom-html');
          if (!initialSvgText && !existingPopupSrc) {
            existingPopupSrc = liveEl.getAttribute('data-interaction-popup-src');
          }
        }
      }
      if (!initialSvgText && existingPopupSrc) {
        const backendUrl = (import.meta.env.VITE_BACKEND_URL || '').replace(/\/+$/, '');
        const fullPopupUrl = existingPopupSrc.startsWith('http')
          ? existingPopupSrc
          : `${backendUrl}${existingPopupSrc.startsWith('/') ? '' : '/'}${existingPopupSrc}`;
        const res = await fetch(fullPopupUrl, { cache: 'no-cache' }); // the file keeps its name when the popup changes
        if (res.ok) {
          let fetchedSvg = await res.text();
          const bookBasePath = existingPopupSrc.replace(/\/pages\/pop\/[^/]+$/i, '');
          if (bookBasePath && bookBasePath !== existingPopupSrc) {
            const absAssetsPrefix = `${backendUrl}${bookBasePath.startsWith('/') ? '' : '/'}${bookBasePath}/assets/`;
            fetchedSvg = fetchedSvg.replace(/(href|xlink:href|src)=(["'])\.\.\/assets\//gi, `$1=$2${absAssetsPrefix}`);
          }
          initialSvgText = fetchedSvg;
        }
      }
    } catch (e) {
      console.error("Error checking for existing custom HTML:", e);
    }

    // Backup current states
    const backupContext = isAlreadyEditing ? { ...popupEditContext, templateId } : {
      backup: {
        pages,
        activePageIndex,
        isDoublePage,
        selectedLayerId,
        multiSelectedIds: new Set(multiSelectedIds),
        currentFrameId,
        history: [...history],
        redoStack: [...redoStack],
        activeTopTool
      },
      elementId,
      pageIndex,
      templateId
    };

    const loadPopupData = (svgText, isNewTemplate = false) => {
      // If it's a new template, patch the backup pages so a 'Cancel' leaves the new template applied
      if (isNewTemplate) {
        const newBackupPages = [...backupContext.backup.pages];
        if (newBackupPages[pageIndex]) {
          const pageParser = new DOMParser();
          const pageDoc = pageParser.parseFromString(newBackupPages[pageIndex].html, 'image/svg+xml');
          const targetEl = pageDoc.getElementById(elementId) || pageDoc.querySelector(`[data-name="${elementId}"]`);
          if (targetEl) {
            targetEl.setAttribute('data-interaction', 'popup');
            targetEl.setAttribute('data-interaction-value', templateId);
            targetEl.setAttribute('data-interaction-popup-custom-html', svgText);
            const newHtml = safeSerializeSvg(pageDoc) || newBackupPages[pageIndex].html;
            newBackupPages[pageIndex] = {
              ...newBackupPages[pageIndex],
              html: newHtml
            };
            backupContext.backup.pages = newBackupPages;
          }
        }
      }

      const parser = new DOMParser();
      const doc = parser.parseFromString(svgText, 'image/svg+xml');
      const svgEl = doc.documentElement;

      let popupWidth = 800;
      let popupHeight = 600;
      const viewBox = svgEl.getAttribute('viewBox');
      if (viewBox) {
        const parts = viewBox.split(/[\s,]+/);
        if (parts.length === 4) {
          popupWidth = parseFloat(parts[2]);
          popupHeight = parseFloat(parts[3]);
        }
      } else {
        const w = svgEl.getAttribute('width');
        const h = svgEl.getAttribute('height');
        if (w && h && !w.includes('%') && !h.includes('%')) {
          popupWidth = parseFloat(w);
          popupHeight = parseFloat(h);
        }
      }
      backupContext.dimensions = { width: popupWidth, height: popupHeight };

      svgEl.setAttribute('width', '100%');
      svgEl.setAttribute('height', '100%');

      // Wrap popup content in a frame if it doesn't already have one,
      // so it behaves exactly like a page in the normal editor.
      const hasFrame = Array.from(svgEl.children).some(c => c.getAttribute('data-type') === 'frame');
      if (!hasFrame) {
        const frame = doc.createElementNS('http://www.w3.org/2000/svg', 'g');
        frame.setAttribute('data-type', 'frame');
        frame.setAttribute('data-name', 'Popup Template');
        frame.setAttribute('id', `popup-frame-${Math.random().toString(36).substr(2, 9)}`);

        // Move children into the frame (leaving defs/style at the root if possible)
        const childrenToMove = Array.from(svgEl.children).filter(c =>
          c.tagName.toLowerCase() !== 'defs' &&
          c.tagName.toLowerCase() !== 'style'
        );
        childrenToMove.forEach(c => frame.appendChild(c));

        svgEl.appendChild(frame);
      }

      let layers = parseLayersFromSVG(svgEl);
      if (layers.length === 0) {
        layers = [{
          id: 'layer-1',
          name: 'Background',
          type: 'rect',
          visible: true,
          locked: false
        }];
      }

      const serializer = new XMLSerializer();
      const serializedSvg = serializer.serializeToString(svgEl);

      // Perform the swap
      setPopupEditContext(backupContext);
      setPages([{
        id: 'popup-1',
        name: 'Popup Template',
        html: serializedSvg,
        layers: layers
      }]);
      setActivePageIndex(0);
      setIsDoublePage(false);
      setSelectedLayerId(null);
      setMultiSelectedIds(new Set());
      setCurrentFrameId(null);
      setHistory([]);
      setRedoStack([]);
      setActiveTopTool('editor');
    };

    if (initialSvgText && initialSvgText.trim() !== '') {
      loadPopupData(initialSvgText, false);
    } else {
      let template = popupTemplates.find(t => t.id === templateId);
      if (!template && popupTemplates.length === 0) {
        try {
          const loaded = await fetchApprovedPopupTemplates();
          template = loaded.find(t => t.id === templateId);
        } catch {}
      }
      const templateSvgUrl = template?.pageUrl || template?.image;
      if (template && templateSvgUrl) {
        try {
          const res = await fetch(templateSvgUrl);
          if (!res.ok) throw new Error("Failed to fetch template image");
          let svgText = await res.text();
          if (template.assetBaseUrl) {
            const base = template.assetBaseUrl.endsWith('/') ? template.assetBaseUrl : `${template.assetBaseUrl}/`;
            svgText = svgText.replace(/(href|xlink:href|src)=(["'])\.\.\/assets\//gi, `$1=$2${base}`);
          }
          loadPopupData(svgText, true);
        } catch (err) {
          console.error("Failed to fetch template SVG, using fallback:", err);
          const fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="100%" height="100%">
            <g id="layer-1" data-name="Background">
              <rect width="100%" height="100%" fill="#ffffff" rx="16" />
            </g>
            <g id="layer-2" data-name="Content">
              <text x="50%" y="50%" font-family="Arial" font-size="24" text-anchor="middle" fill="#333">Popup Template</text>
            </g>
          </svg>`;
          loadPopupData(fallbackSvg, true);
        }
      } else {
        const fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="100%" height="100%">
          <g id="layer-1" data-name="Background">
            <rect width="100%" height="100%" fill="#ffffff" rx="16" />
          </g>
          <g id="layer-2" data-name="Content">
            <text x="50%" y="50%" font-family="Arial" font-size="24" text-anchor="middle" fill="#333">Popup Template</text>
          </g>
        </svg>`;
        loadPopupData(fallbackSvg, true);
      }
    }
  };

  const handleApplyPopupChanges = () => {
    if (!popupEditContext) return;
    const { backup, elementId, pageIndex, templateId } = popupEditContext;

    // Save customized HTML
    const customHtml = pages[0]?.html || '';

    // Prepare updated pages with custom HTML directly embedded in the target page
    const updatedPages = [...backup.pages];
    if (updatedPages[pageIndex]) {
      try {
        const serializer = new XMLSerializer();
        const parser = new DOMParser();
        const doc = parser.parseFromString(updatedPages[pageIndex].html, 'image/svg+xml');
        const targetEl = doc.getElementById(elementId) || doc.querySelector(`[data-name="${elementId}"]`);
        if (targetEl) {
          targetEl.setAttribute('data-interaction', 'popup');
          targetEl.setAttribute('data-interaction-value', templateId);
          targetEl.setAttribute('data-interaction-popup-custom-html', customHtml);
          targetEl.removeAttribute('data-interaction-popup-src');
          const newHtml = safeSerializeSvg(doc) || updatedPages[pageIndex].html;
          updatedPages[pageIndex] = {
            ...updatedPages[pageIndex],
            html: newHtml
          };
        }
      } catch (err) {
        console.error("Error embedding custom popup HTML into page:", err);
      }
    }

    // Restore original book states WITH the updated pages containing the customized popup
    setPages(updatedPages);
    setActivePageIndex(backup.activePageIndex);
    setIsDoublePage(backup.isDoublePage);
    setSelectedLayerId(backup.selectedLayerId);
    setMultiSelectedIds(backup.multiSelectedIds);
    setCurrentFrameId(backup.currentFrameId);
    setHistory(backup.history);
    setRedoStack(backup.redoStack);
    setActiveTopTool(backup.activeTopTool);

    // Reset context
    setPopupEditContext(null);

    // Update live DOM elements in main document and iframe, then dispatch event
    setTimeout(() => {
      try {
        const editorDoc = document.getElementById('main-flipbook-editor')?.contentDocument || document;
        const mainEl = document.getElementById(elementId) || document.querySelector(`[data-name="${elementId}"]`);
        const iframeEl = editorDoc.getElementById?.(elementId) || editorDoc.querySelector?.(`[data-name="${elementId}"]`);
        [mainEl, iframeEl].forEach(el => {
          if (el) {
            el.setAttribute('data-interaction', 'popup');
            el.setAttribute('data-interaction-value', templateId);
            el.setAttribute('data-interaction-popup-custom-html', customHtml);
            el.removeAttribute('data-interaction-popup-src');
          }
        });
      } catch (err) {
        console.error("Error setting custom popup attributes on live DOM:", err);
      }

      // Notify InteractionPanel immediately
      window.dispatchEvent(new CustomEvent('update-popup-custom-html', {
        detail: { elementId, templateId, customHtml }
      }));
    }, 50);
  };

  const handleCancelPopupChanges = () => {
    if (!popupEditContext) return;
    const { backup } = popupEditContext;

    // Restore everything
    setPages(backup.pages);
    setActivePageIndex(backup.activePageIndex);
    setIsDoublePage(backup.isDoublePage);
    setSelectedLayerId(backup.selectedLayerId);
    setMultiSelectedIds(backup.multiSelectedIds);
    setCurrentFrameId(backup.currentFrameId);
    setHistory(backup.history);
    setRedoStack(backup.redoStack);
    setActiveTopTool(backup.activeTopTool);

    setPopupEditContext(null);
  };


    const loadTemplate = async (templateUrl, prefetchedContent = null) => {
    try {
      let content = prefetchedContent;
      if (!content) {
        const response = await fetch(templateUrl);
        content = await response.text();
      }

      const targetIndex = templateTargetIndex !== null ? templateTargetIndex : activePageIndex;
      const currentPage = pages[targetIndex];
      if (!currentPage) return;

      // Always start with a fresh page, keeping its background colour
      const parser = new DOMParser();
      const oldDoc = parser.parseFromString(currentPage.html || '', 'image/svg+xml');
      const currentBg = oldDoc.querySelector('[data-name="Overlay"]')?.getAttribute('fill') || '#ffffff';
      const { width: targetW, height: targetH } = getFlipbookDimensions();
      const updatedHtml = formatTemplateSvgToPageSvg(content, targetW, targetH, currentPage.name, currentBg);
      const pageSvg = updatedHtml ? parser.parseFromString(updatedHtml, 'image/svg+xml').querySelector('svg') : null;
      if (!pageSvg) return;
      const updatedLayers = parseLayersFromSVG(pageSvg);

      setPages(prev => {
        const updated = [...prev];
        if (updated[targetIndex]) {
          updated[targetIndex] = {
            ...updated[targetIndex],
            html: updatedHtml,
            layers: updatedLayers
          };
        }
        return updated;
      });

      // Update selection to the new root folder of the active page
      if (updatedLayers.length > 0 && targetIndex === activePageIndex) {
        const rootId = updatedLayers[0].id;
        setSelectedLayerId(rootId);
        setMultiSelectedIds(new Set([rootId]));
        setCurrentFrameId(rootId);
      }

      setTemplateTargetIndex(null);
    } catch (error) {
      console.error('Failed to load template:', error);
    }
  };

  // Handler to add or replace template pages into the active flipbook
  const handleAddTemplatePages = async ({ selectedPages, placement = 'start_at', targetIndex }) => {
    if (!selectedPages || selectedPages.length === 0) return;
    saveToHistory();

    const { width: targetW, height: targetH } = getFlipbookDimensions();
    const backendUrl = import.meta.env.VITE_BACKEND_URL || '';

    const insertIdx = targetIndex !== undefined && targetIndex !== null ? targetIndex : activePageIndex;

    const formattedPages = await Promise.all(
      selectedPages.map(async (p, idx) => {
        let svgText = p.rawSvg || '';
        if (!svgText && p.url) {
          try {
            const fetchUrl = p.url.startsWith('http') ? p.url : `${backendUrl}${p.url}`;
            const res = await fetch(fetchUrl);
            if (res.ok) svgText = await res.text();
          } catch (e) {
            console.error('Failed to fetch page svg:', e);
          }
        }

        let targetPageNum;
        if (placement === 'start_at' || placement === 'replace') {
          targetPageNum = insertIdx + idx + 1;
        } else if (placement === 'after') {
          targetPageNum = insertIdx + idx + 2;
        } else if (placement === 'before' || placement === 'start') {
          targetPageNum = (placement === 'start' ? 0 : insertIdx) + idx + 1;
        } else {
          targetPageNum = pages.length + idx + 1;
        }

        const pageName = `Page ${targetPageNum}`;
        const formattedHtml = formatTemplateSvgToPageSvg(svgText || '', targetW, targetH, pageName);
        const parser = new DOMParser();
        const doc = parser.parseFromString(formattedHtml, 'image/svg+xml');
        const svgEl = doc.querySelector('svg');
        const layers = svgEl ? parseLayersFromSVG(svgEl) : [];

        const newPageId = 'page_' + Math.random().toString(36).substr(2, 9);
        return {
          id: newPageId,
          v_id: newPageId,
          name: pageName,
          html: formattedHtml,
          layers: layers,
          isHidden: false,
          isLazy: false
        };
      })
    );

    let newActiveIdx = insertIdx;

    setPages(prev => {
      let updated = [...prev];

      if (placement === 'start_at' || placement === 'replace') {
        // Place template pages starting at the open page (insertIdx), continuing sequentially
        formattedPages.forEach((fPage, idx) => {
          const currentIdx = insertIdx + idx;
          if (currentIdx < updated.length) {
            updated[currentIdx] = {
              ...updated[currentIdx],
              html: fPage.html,
              layers: fPage.layers
            };
          } else {
            updated.push(fPage);
          }
        });
        newActiveIdx = insertIdx;
      } else if (placement === 'after') {
        updated.splice(insertIdx + 1, 0, ...formattedPages);
        newActiveIdx = insertIdx + 1;
      } else if (placement === 'before') {
        updated.splice(insertIdx, 0, ...formattedPages);
        newActiveIdx = insertIdx;
      } else if (placement === 'start') {
        updated.unshift(...formattedPages);
        newActiveIdx = 0;
      } else if (placement === 'end') {
        newActiveIdx = updated.length;
        updated.push(...formattedPages);
      } else {
        formattedPages.forEach((fPage, idx) => {
          const currentIdx = insertIdx + idx;
          if (currentIdx < updated.length) {
            updated[currentIdx] = {
              ...updated[currentIdx],
              html: fPage.html,
              layers: fPage.layers
            };
          } else {
            updated.push(fPage);
          }
        });
        newActiveIdx = insertIdx;
      }

      // Re-index all pages so names and layer data-name are continuous: Page 1, Page 2, Page 3...
      updated = updated.map((page, i) => {
        const canonicalName = `Page ${i + 1}`;
        let updatedHtml = page.html || '';

        if (updatedHtml) {
          updatedHtml = updatedHtml.replace(
            /(<g\b[^>]*\bdata-type=["']frame["'][^>]*\bdata-name=["'])[^"']*([ "'])/i,
            `$1${canonicalName}$2`
          );
        }

        const updatedLayers = Array.isArray(page.layers) ? page.layers.map(l => {
          if (l.children && (l.type === 'g' || l.name?.startsWith('Page '))) {
            return { ...l, name: canonicalName };
          }
          return l;
        }) : page.layers;

        return {
          ...page,
          name: canonicalName,
          html: updatedHtml,
          layers: updatedLayers
        };
      });

      return updated;
    });

    setTimeout(() => {
      const firstRootId = formattedPages[0]?.layers?.[0]?.id;
      if (firstRootId) {
        setSelectedLayerId(firstRootId);
        setMultiSelectedIds(new Set([firstRootId]));
        setCurrentFrameId(firstRootId);
      }
    }, 50);

    setActivePageIndex(newActiveIdx);
    setHasUnsavedChanges(true);
    setShowTemplateModal(false);
    setTemplateTargetIndex(null);
  };

  const handleOpenTemplateModal = (index) => {
    if (popupEditContext) {
      setShowPopupTemplateChange(true);
    } else {
      setTemplateTargetIndex(index !== undefined ? index : activePageIndex);
      setShowTemplateModal(true);
    }
  };


  return {
    popupEditContext,
    setPagesBehindPopup,
    setPopupEditContext,
    showPopupTemplateChange,
    setShowPopupTemplateChange,
    showTemplateModal,
    setShowTemplateModal,
    templateTargetIndex,
    setTemplateTargetIndex,
    onCustomizePopup,
    handleApplyPopupChanges,
    handleCancelPopupChanges,
    loadTemplate,
    handleAddTemplatePages,
    handleOpenTemplateModal
  };
};
