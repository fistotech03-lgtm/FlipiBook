import { syncShapeStrokeOverlays } from '../../utils/shapeStrokeOverlay';
import { updateShapeMaskTransform } from '../../LeftActionMenu/Elements/utils/shapeMaskUtils';
import { syncTextStrokes } from '../../utils/textStroke';
import { useEffect, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { NavIconRenderer } from '../../LeftActionMenu/Elements/popups/NavIconStylesPopup';
import { DotRenderer } from '../../LeftActionMenu/Elements/popups/DotStylesPopup';
import { getVisualBBox } from '../utils/geometryUtils';

/**
 * Hook managing canvas DOM overlays:
 * - Slideshow pagination dots and hover navigation arrows
 * - Global dynamic scrollbars observer (custom scrollbar thumbs and backgrounds)
 * - Inside/Outside stroke position rendering via SVG masks and clipPaths
 */
export const useCanvasDOMOverlays = ({ activePageIndex = 0 }) => {

  // Global observer for dynamic styling to bypass WebKit pseudo-element bugs and ensure styles persist on load
  useEffect(() => {
    let animationFrameId;

    const hexToRgbaStr = (color, opacityVal) => {
      if (!color || color === 'transparent' || color === 'none' || color === '#') return 'transparent';
      if (color.startsWith('rgba') || color.startsWith('hsla') || color.includes('gradient')) return color;
      let c = color.replace('#', '');
      if (c.length === 3) c = c.split('').map(x => x + x).join('');
      const num = parseInt(c, 16);
      if (isNaN(num)) return color;
      const r = (num >> 16) & 255;
      const g = (num >> 8) & 255;
      const b = num & 255;
      const op = parseFloat(opacityVal);
      const clampedOp = isNaN(op) ? 1 : (op > 1 ? op / 100 : op);
      return `rgba(${r}, ${g}, ${b}, ${clampedOp})`;
    };

    const updateScrollbarStyles = () => {
      const editorDoc = document.getElementById('main-flipbook-editor')?.contentDocument;
      const elsDoc = Array.from(document.querySelectorAll('[data-scrollbar-color], [data-bg-fill], [data-bg-stroke]'));
      const elsIframe = editorDoc ? Array.from(editorDoc.querySelectorAll('[data-scrollbar-color], [data-bg-fill], [data-bg-stroke]')) : [];
      const els = [...elsDoc, ...elsIframe];

      let cssRules = '';
      els.forEach(el => {
        if (el.id) {
          if (el.hasAttribute('data-scrollbar-color')) {
            const sbc = el.getAttribute('data-scrollbar-color');
            // Standard property (wins in modern Chrome/Firefox) + WebKit fallback
            cssRules += `[id="${el.id}"] .flipbook-text-scrollbar, [id="${el.id}"] > div.flipbook-text-scrollbar { scrollbar-color: ${sbc} transparent !important; scrollbar-width: thin !important; }\n`;
            cssRules += `[id="${el.id}"] .flipbook-text-scrollbar::-webkit-scrollbar-thumb { background-color: ${sbc} !important; border-radius: 20px !important; border: 3px solid transparent !important; background-clip: padding-box !important; }\n`;
          }
          if (el.hasAttribute('data-bg-fill')) {
            const bgFill = el.getAttribute('data-bg-fill');
            const bgFillOpacity = el.getAttribute('data-bg-fill-opacity') !== null ? el.getAttribute('data-bg-fill-opacity') : '1';
            if (bgFill && bgFill !== 'transparent' && bgFill !== 'none' && bgFill !== '#') {
              const finalBgFill = hexToRgbaStr(bgFill, bgFillOpacity);
              if (finalBgFill.includes('gradient')) {
                cssRules += `[id="${el.id}"] .flipbook-text-outer, [id="${el.id}"] > div { background-image: ${finalBgFill} !important; background-color: transparent !important; --bg-fill: ${finalBgFill} !important; }\n`;
              } else {
                cssRules += `[id="${el.id}"] .flipbook-text-outer, [id="${el.id}"] > div { background-color: ${finalBgFill} !important; background-image: none !important; --bg-fill: ${finalBgFill} !important; }\n`;
              }
            } else {
              cssRules += `[id="${el.id}"] .flipbook-text-outer, [id="${el.id}"] > div { background-color: transparent !important; background-image: none !important; --bg-fill: transparent !important; }\n`;
            }
          }
          if (el.hasAttribute('data-bg-stroke')) {
            const bgStroke = el.getAttribute('data-bg-stroke');
            const bgStrokeOpacity = el.getAttribute('data-bg-stroke-opacity') !== null ? el.getAttribute('data-bg-stroke-opacity') : '1';
            const sw = el.getAttribute('data-bg-stroke-width') !== null ? el.getAttribute('data-bg-stroke-width') : 0;
            const dash = el.getAttribute('data-bg-stroke-dasharray');
            const borderStyle = (dash && dash !== 'none') ? 'dashed' : 'solid';
            if (bgStroke && bgStroke !== 'none' && bgStroke !== 'transparent' && bgStroke !== '#' && Number(sw) > 0) {
              const finalBgStroke = hexToRgbaStr(bgStroke, bgStrokeOpacity);
              cssRules += `[id="${el.id}"] .flipbook-text-outer, [id="${el.id}"] > div { border: ${sw}px ${borderStyle} ${finalBgStroke} !important; --bg-stroke: ${finalBgStroke} !important; --bg-stroke-width: ${sw} !important; }\n`;
            } else {
              cssRules += `[id="${el.id}"] .flipbook-text-outer, [id="${el.id}"] > div { border: none !important; }\n`;
            }
          }
        }
      });
      let styleTag = document.getElementById('global-scrollbar-styles');
      if (!styleTag) {
        styleTag = document.createElement('style');
        styleTag.id = 'global-scrollbar-styles';
        document.head.appendChild(styleTag);
      }
      if (styleTag.textContent !== cssRules) {
        styleTag.textContent = cssRules;
        setTimeout(() => {
          els.forEach(el => {
            const innerDiv = el.querySelector('.flipbook-text-scrollbar');
            if (innerDiv) {
              const currentOverflow = innerDiv.style.overflowY;
              innerDiv.style.overflowY = 'hidden';
              void innerDiv.offsetHeight;
              innerDiv.style.overflowY = currentOverflow || 'auto';
            }
          });
        }, 10);
      }
      if (editorDoc) {
        let iframeStyleTag = editorDoc.getElementById('global-scrollbar-styles');
        if (!iframeStyleTag) {
          iframeStyleTag = editorDoc.createElement('style');
          iframeStyleTag.id = 'global-scrollbar-styles';
          (editorDoc.head || editorDoc.documentElement).appendChild(iframeStyleTag);
        }
        if (iframeStyleTag.textContent !== cssRules) {
          iframeStyleTag.textContent = cssRules;
        }
      }
    };

    const observer = new MutationObserver(() => {
      cancelAnimationFrame(animationFrameId);
      animationFrameId = requestAnimationFrame(updateScrollbarStyles);
    });

    updateScrollbarStyles();
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-scrollbar-color', 'data-bg-fill', 'data-bg-fill-opacity', 'data-bg-stroke', 'data-bg-stroke-opacity', 'data-bg-stroke-width', 'id'] });

    const editorDoc = document.getElementById('main-flipbook-editor')?.contentDocument;
    if (editorDoc && editorDoc.body) {
      try {
        observer.observe(editorDoc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-scrollbar-color', 'data-bg-fill', 'data-bg-fill-opacity', 'data-bg-stroke', 'data-bg-stroke-opacity', 'data-bg-stroke-width', 'id'] });
      } catch { /* ignored */ }
    }

    return () => {
      observer.disconnect();
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  // Global Stroke Overlay Sync
  useEffect(() => {
    const syncOverlays = () => {
      const container = document.querySelector(`.page-svg-container[data-page-index="${activePageIndex}"]`);
      if (!container) return;
      const svg = container.querySelector('svg');
      if (!svg) return;

      // Text strokes (also cleans up strokes saved before, and after undo or typing)
      syncTextStrokes(svg);

      let defs = svg.querySelector('defs');
      if (!defs) {
        defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
        svg.insertBefore(defs, svg.firstChild);
      }

      syncShapeStrokeOverlays(svg);

      // Sync video / iframe elements inside foreignObjects
      svg.querySelectorAll('foreignObject iframe').forEach(iframe => {
        if (iframe.closest && iframe.closest('[data-type="map"], g[id^="map-"]')) return;
        const fo = iframe.closest('foreignObject');
        if (fo) {
          const foW = parseFloat(fo.getAttribute('width') || '0');
          const foH = parseFloat(fo.getAttribute('height') || '0');
          const origW = parseFloat(iframe.getAttribute('data-original-width')) || 640;
          const origH = parseFloat(iframe.getAttribute('data-original-height')) || 360;
          iframe.setAttribute('data-original-width', origW.toString());
          iframe.setAttribute('data-original-height', origH.toString());
          iframe.setAttribute('width', origW.toString());
          iframe.setAttribute('height', origH.toString());
          iframe.style.setProperty('width', origW + 'px', 'important');
          iframe.style.setProperty('height', origH + 'px', 'important');
          iframe.style.setProperty('transform-origin', '0 0', 'important');
          
          const isInteractive = fo.getAttribute('data-video-interactive') === 'true';
          iframe.style.setProperty('pointer-events', isInteractive ? 'auto' : 'none', 'important');
          iframe.style.setProperty('border', 'none', 'important');
          iframe.style.setProperty('display', 'block', 'important');

          if (foW > 0 && foH > 0 && origW > 0 && origH > 0) {
            const scaleX = foW / origW;
            const scaleY = foH / origH;
            iframe.style.setProperty('transform', `scale(${scaleX}, ${scaleY})`, 'important');
          }
        }
      });
      svg.querySelectorAll('foreignObject video').forEach(video => {
        const fo = video.closest('foreignObject');
        const isInteractive = fo ? fo.getAttribute('data-video-interactive') === 'true' : true;
        video.style.setProperty('width', '100%', 'important');
        video.style.setProperty('height', '100%', 'important');
        video.style.setProperty('display', 'block', 'important');
        video.style.setProperty('pointer-events', isInteractive ? 'auto' : 'none', 'important');
      });

      // Sync Image Masks
      svg.querySelectorAll('[data-masked-image-url]').forEach(shapeEl => {
        const shapeId = shapeEl.id;
        if (!shapeId) return;
        const imgEl = svg.querySelector(`[id="masked-img-${shapeId}"]`);
        const clipPath = svg.querySelector(`clipPath[id="clip-shape-${shapeId}"]`);
        if (imgEl && clipPath) {
          const clipShape = clipPath.firstElementChild;
          if (clipShape) {
            // Sync geometry attributes (NO transform)
            const attrsToSync = ['x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry', 'd', 'points'];
            attrsToSync.forEach(attr => {
              const val = shapeEl.getAttribute(attr);
              if (val !== null) clipShape.setAttribute(attr, val);
              else clipShape.removeAttribute(attr);
            });
          }
          
          // Sync Image properties
          const transform = shapeEl.getAttribute('transform');
          if (transform) imgEl.setAttribute('transform', transform);
          else imgEl.removeAttribute('transform');

          if (typeof shapeEl.getBBox === 'function') {
             try {
                const bbox = shapeEl.getBBox();
                if (bbox && bbox.width > 0 && bbox.height > 0) {
                   imgEl.setAttribute('x', bbox.x);
                   imgEl.setAttribute('y', bbox.y);
                   imgEl.setAttribute('width', bbox.width);
                   imgEl.setAttribute('height', bbox.height);
                }
             } catch { /* ignored */ }
          }
        }
      });
    };

    const interval = setInterval(syncOverlays, 100);

    // Live geometry sync: the 100ms poll above let a shape's separate stroke overlay trail behind
    // the shape while dragging / resizing (fill and stroke visibly split). Mirror position and
    // geometry onto the overlay as soon as the shape changes — MutationObserver callbacks run
    // before the next paint, so both always render in the same frame.
    const GEOMETRY_ATTRS = ['x', 'y', 'width', 'height', 'd', 'cx', 'cy', 'r', 'rx', 'ry', 'points'];
    const mirrorToOverlay = (el) => {
      if (!el || !el.id || !el.hasAttribute?.('data-stroke-position')) return;
      const parent = el.parentNode;
      if (!parent) return;
      let overlay = null;
      try { overlay = parent.querySelector(`:scope > .svg-shape-stroke-overlay[data-target="${CSS.escape(el.id)}"]`); } catch { overlay = null; }
      if (!overlay) return;
      const svg = el.ownerSVGElement;
      const safeId = el.id.replace(/[^a-zA-Z0-9-_]/g, '_');
      const pos = el.getAttribute('data-stroke-position') || 'Inside';
      const refShape = svg
        ? (pos === 'Inside'
          ? svg.querySelector(`clipPath[id="clip-shape-${safeId}"]`)?.firstChild
          : svg.querySelector(`mask[id="mask-shape-${safeId}"]`)?.lastChild)
        : null;
      const border = overlay.firstElementChild || overlay; // in a group when it carries the effect
      GEOMETRY_ATTRS.forEach((attr) => {
        const val = el.getAttribute(attr);
        if (val !== null) {
          if (border.getAttribute(attr) !== val) border.setAttribute(attr, val);
          if (refShape && refShape.getAttribute(attr) !== val) refShape.setAttribute(attr, val);
        } else {
          border.removeAttribute(attr);
          if (refShape) refShape.removeAttribute(attr);
        }
      });
      // Transform goes on the overlay only (mask / clip shapes live in the overlay's user space).
      // Clear any transform left on the clip / mask shape, or it is applied twice and the stroke
      // gets clipped away.
      if (refShape) {
        if (refShape.hasAttribute('transform')) refShape.removeAttribute('transform');
        if (refShape.style) {
          refShape.style.transform = '';
          refShape.style.translate = '';
          refShape.style.scale = '';
          refShape.style.rotate = '';
        }
      }
      const t = el.getAttribute('transform');
      if (t !== null) { if (overlay.getAttribute('transform') !== t) overlay.setAttribute('transform', t); }
      else overlay.removeAttribute('transform');
      overlay.style.transform = el.style.transform;
      overlay.style.translate = el.style.translate;
      overlay.style.scale = el.style.scale;
      overlay.style.rotate = el.style.rotate;
    };

    // An image used as a mask is sized to the shape: refit it when the shape is resized or moved
    const refitMaskImage = (el) => {
      // Shapes from a template are masked too, but don't carry a second copy of the picture's address
      const isMasked = el.getAttribute?.('data-masked-image-url') || (el.getAttribute?.('data-type') === 'shape' && el.getAttribute('data-mask-enabled') === 'true');
      if (!isMasked || !/url\(["']?#pattern-/.test(el.getAttribute('fill') || '')) return;
      if (!el.hasAttribute('data-slot-base-w') || typeof el.getBBox !== 'function') return;
      let b;
      try { b = el.getBBox(); } catch { return; }
      if (!(b.width > 0 && b.height > 0)) return;
      const same = [['x', b.x], ['y', b.y], ['w', b.width], ['h', b.height]]
        .every(([k, v]) => Math.abs(parseFloat(el.getAttribute(`data-slot-base-${k}`)) - v) < 0.01);
      if (!same) updateShapeMaskTransform({ selectedElement: el });
    };

    let geomObserver = null;
    const container = document.querySelector(`.page-svg-container[data-page-index="${activePageIndex}"]`);
    if (container && typeof MutationObserver !== 'undefined') {
      geomObserver = new MutationObserver((mutations) => {
        const seen = new Set();
        for (const m of mutations) {
          const el = m.target;
          if (el.nodeType !== 1 || seen.has(el)) continue;
          seen.add(el);
          if (el.classList?.contains('svg-shape-stroke-overlay')) continue; // our own writes
          mirrorToOverlay(el);
          refitMaskImage(el);
        }
      });
      geomObserver.observe(container, {
        subtree: true,
        attributes: true,
        attributeFilter: ['transform', 'style', ...GEOMETRY_ATTRS],
      });
    }

    return () => {
      clearInterval(interval);
      if (geomObserver) geomObserver.disconnect();
    };
  }, [activePageIndex]);
};

export default useCanvasDOMOverlays;
