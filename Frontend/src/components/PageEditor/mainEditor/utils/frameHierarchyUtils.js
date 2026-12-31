import { isElementCropped } from '../../properties/controls/Crop';
import { getVisualBBox } from './geometryUtils';
import { pointNearStroke } from './hitTargetResolver';

/**
 * Returns direct children of the SVG root that represent selectable top-level frames/layers.
 */
export const getTopLevelFrames = (svg) => {
  if (!svg || !svg.children) return [];
  return Array.from(svg.children).filter(el => {
    if (!el.id && el.getAttribute && (el.getAttribute('data-type') === 'embed-frame' || el.querySelector?.('[data-type="embed-frame"]'))) {
      el.id = `embed-${Date.now()}`;
    }
    return (
      el.id &&
      el.tagName.toLowerCase() !== 'style' &&
      el.tagName.toLowerCase() !== 'defs' &&
      el.getAttribute('data-hidden') !== 'true' &&
      el.getAttribute('data-locked') !== 'true'
    );
  });
};

/**
 * Checks if an element is a root page frame (the page container <g> directly under <svg>).
 */
export const isPageRootElement = (el, svg) => {
  if (!el) return false;
  const tag = el.tagName?.toLowerCase();
  if (tag === 'svg') return true;
  const parent = el.parentElement;
  if (!parent) return false;
  const isDirectUnderSvg = (svg && parent === svg) || parent.tagName?.toLowerCase() === 'svg';
  if (!isDirectUnderSvg) return false;
  const dataType = el.getAttribute?.('data-type');
  const name = el.getAttribute?.('data-name');
  if (dataType === 'frame') return true;
  if (name && /^Page\s*\d+$/i.test(name)) return true;
  return false;
};

/**
 * Returns direct children of a given container element that have IDs and act as child frames.
 */
export const getDirectChildFrames = (el) => {
  if (!el || !el.children) return [];
  const tag = el.tagName?.toLowerCase();
  if (tag !== 'g' && tag !== 'svg' && tag !== 'multi') {
    return [];
  }

  // If this is a page root container or svg, never treat it as a compound leaf; always return its children
  const isPage = isPageRootElement(el);
  if (!isPage) {
    const dataType = el.getAttribute?.('data-type');
    if (
      el.getAttribute('data-is-image-group') ||
      el.getAttribute('data-is-video-group') ||
      el.getAttribute('data-is-gif-group') ||
      el.getAttribute('data-is-element-button') === 'true' ||
      dataType === 'button' ||
      (el.id && el.id.startsWith('button-')) ||
      el.getAttribute('data-is-element-shape') === 'true' ||
      el.getAttribute('data-shape-type') ||
      dataType === 'shape' ||
      (el.id && el.id.startsWith('shape-')) ||
      dataType === 'embed-frame' ||
      dataType === 'map' ||
      dataType === 'audio-frame' ||
      (el.id && el.id.startsWith('audio-')) ||
      dataType === 'table-frame' ||
      dataType === 'qrcode' ||
      dataType === 'slideshow' ||
      // Image frames are one element (slots are edited from the properties panel / double-click),
      // never a container to "enter" — otherwise they get an entered outline with no resize dots.
      dataType === 'image-frame' ||
      el.getAttribute('data-is-image-frame') === 'true' ||
      el.hasAttribute('data-frame-type') ||
      (el.id && el.id.startsWith('image-frame-')) ||
      (el.id && el.id.startsWith('embed-')) ||
      (el.id && el.id.startsWith('map-'))
    ) {
      return [];
    }
  }

  return Array.from(el.children).filter(child => {
    if (!child.id && child.getAttribute && (child.getAttribute('data-type') === 'embed-frame' || child.querySelector?.('[data-type="embed-frame"]'))) {
      child.id = `embed-${Date.now()}`;
    }
    return (
      child.id &&
      child.tagName.toLowerCase() !== 'style' &&
      child.tagName.toLowerCase() !== 'defs' &&
      child.getAttribute('data-hidden') !== 'true' &&
      child.getAttribute('data-locked') !== 'true' &&
      child.getAttribute('data-name') !== 'Overlay'
    );
  });
};

/**
 * Returns all selectable elements on a given page SVG (excluding backgrounds, shields, overlays, hidden/locked).
 */
export const getAllSelectablePageElements = (svg) => {
  if (!svg) return [];
  const topFrames = getTopLevelFrames(svg);
  const candidates = [];
  topFrames.forEach(el => {
    if (isPageRootElement(el, svg)) {
      candidates.push(...getDirectChildFrames(el));
    } else {
      candidates.push(el);
    }
  });

  return candidates.filter(el => {
    if (!el || !el.id) return false;
    if (isPageRootElement(el, svg)) return false;
    const isOverlay = el.getAttribute('data-name') === 'Overlay' || el.id === 'ghost-layer' || el.classList?.contains('selection-overlay-layer');
    const isPageBackground = el.getAttribute('data-page-background') === 'true' || el.getAttribute('data-is-background') === 'true';
    const isPdfBg = el.getAttribute('data-name')?.includes('PDF Background') || el.getAttribute('data-type') === 'pdf-vector-layer';
    const isShield = el.getAttribute('data-name') === 'Document Shield' || el.getAttribute('data-type') === 'shield';
    const isHiddenOrLocked = el.getAttribute('data-hidden') === 'true' || el.getAttribute('data-locked') === 'true';
    return !isHiddenOrLocked && !isOverlay && !isPageBackground && !isPdfBg && !isShield;
  });
};

// Cached elementsFromPoint to avoid redundant layout recalculations across successive hitTest calls
let lastHitCache = { x: null, y: null, elements: null, timestamp: 0 };
const getCachedElementsFromPoint = (x, y) => {
  const now = performance.now();
  if (lastHitCache.elements && lastHitCache.x === x && lastHitCache.y === y && (now - lastHitCache.timestamp < 16)) {
    return lastHitCache.elements;
  }
  const elements = (typeof document !== 'undefined' && typeof document.elementsFromPoint === 'function')
    ? document.elementsFromPoint(x, y)
    : [];
  lastHitCache = { x, y, elements, timestamp: now };
  return elements;
};

/**
 * Checks if a point (clientX, clientY) hits an element's bounding box or visual boundaries.
 */
export const hitTest = (el, clientX, clientY, buffer = 0, selectedLayerId = null, multiSelectedIds = null) => {
  if (!el) return false;

  const isCroppedEl = isElementCropped(el);

  // 1. Native browser hit testing (with coordinate-level caching)
  const hitElements = getCachedElementsFromPoint(clientX, clientY);
  const isHit = hitElements.includes(el) || (typeof el.contains === 'function' && hitElements.some(he => el.contains(he)));
  if (isHit) {
    if (!isCroppedEl) return true;
  }

  // 2. Extrapolated local Bounding Box hit testing (exact when buffer === 0)
  const effectiveBuffer = Math.max(0, buffer);
  if (typeof el.getScreenCTM === 'function') {
    const svg = el.ownerSVGElement || (el.tagName && el.tagName.toLowerCase() === 'svg' ? el : null);
    if (svg && typeof svg.createSVGPoint === 'function') {
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = clientY;
      try {
        const ctm = el.getScreenCTM();
        if (ctm) {
          const localPt = pt.matrixTransform(ctm.inverse());
          const scale = Math.sqrt(ctm.a * ctm.a + ctm.b * ctm.b) || 1;
          const localBuffer = effectiveBuffer / scale;

          const tag = el.tagName ? el.tagName.toLowerCase() : '';
          // Only the part of a picture or clipped group that shows can be hit, never the cropped-away rest
          const isPicture = el.getAttribute('data-is-image-group') === 'true' || el.getAttribute('data-is-gif-group') === 'true';
          if (tag === 'g' && !isPicture) {
            if (el.hasAttribute('clip-path')) {
              const shown = getVisualBBox(el);
              if (localPt.x < shown.x - localBuffer || localPt.x > shown.x + shown.width + localBuffer ||
                localPt.y < shown.y - localBuffer || localPt.y > shown.y + shown.height + localBuffer) return false;
            }
            const kids = Array.from(el.children || []);
            return kids.some((c) => {
              const ct = c.tagName?.toLowerCase();
              if (!ct || ct === 'defs' || ct === 'style' || ct === 'title' || ct === 'desc') return false;
              if (c.getAttribute?.('data-hidden') === 'true' || c.style?.display === 'none') return false;
              return hitTest(c, clientX, clientY, buffer);
            });
          }
          // A line's box is mostly empty: only the line itself counts
          if (tag === 'line') return pointNearStroke(el, clientX, clientY, Math.max(5, effectiveBuffer));
          const isGeoShape = tag === 'path' || tag === 'polygon' || tag === 'polyline' || tag === 'circle' || tag === 'ellipse';
          if (isGeoShape && typeof el.isPointInFill === 'function') {
            try {
              const fillAttr = (el.getAttribute('fill') || '').trim().toLowerCase();
              const hasFill = fillAttr !== 'none' && fillAttr !== 'transparent';
              if (hasFill && el.isPointInFill(localPt)) return true;
              if (typeof el.isPointInStroke === 'function') {
                if (el.isPointInStroke(localPt)) return true;
                // Small tolerance around strokes for thin pen lines / unfilled shapes
                const strokeTol = Math.max(localBuffer, 3 / scale);
                if (!hasFill && strokeTol > 0) {
                  const ptProbe = svg.createSVGPoint();
                  const step = Math.min(strokeTol, 4 / scale);
                  const offsets = [[step, 0], [-step, 0], [0, step], [0, -step]];
                  for (const [dx, dy] of offsets) {
                    ptProbe.x = localPt.x + dx;
                    ptProbe.y = localPt.y + dy;
                    if (el.isPointInStroke(ptProbe)) return true;
                  }
                }
              }
              return false;
            } catch {
              /* fallback to bbox if geometry check fails */
            }
          }

          let bbox = getVisualBBox(el);
          if (!bbox || (bbox.width === 0 && bbox.height === 0)) {
            try { bbox = el.getBBox(); } catch { /* ignored */ }
          }

          if (bbox) {
            return (
              localPt.x >= bbox.x - localBuffer &&
              localPt.x <= bbox.x + bbox.width + localBuffer &&
              localPt.y >= bbox.y - localBuffer &&
              localPt.y <= bbox.y + bbox.height + localBuffer
            );
          }
        }
      } catch {
        /* fallback to visual bounds */
      }
    }
  }

  // 3. Fallback check using visual bbox mapped to screen coordinates if getScreenCTM fails
  try {
    const bbox = getVisualBBox(el);
    const ctm = el.getScreenCTM ? el.getScreenCTM() : null;
    if (ctm && bbox && bbox.width > 0 && bbox.height > 0) {
      const pt1 = new DOMPoint(bbox.x, bbox.y).matrixTransform(ctm);
      const pt2 = new DOMPoint(bbox.x + bbox.width, bbox.y).matrixTransform(ctm);
      const pt3 = new DOMPoint(bbox.x + bbox.width, bbox.y + bbox.height).matrixTransform(ctm);
      const pt4 = new DOMPoint(bbox.x, bbox.y + bbox.height).matrixTransform(ctm);
      const minX = Math.min(pt1.x, pt2.x, pt3.x, pt4.x);
      const maxX = Math.max(pt1.x, pt2.x, pt3.x, pt4.x);
      const minY = Math.min(pt1.y, pt2.y, pt3.y, pt4.y);
      const maxY = Math.max(pt1.y, pt2.y, pt3.y, pt4.y);

      return clientX >= minX - buffer && clientX <= maxX + buffer &&
        clientY >= minY - buffer && clientY <= maxY + buffer;
    }
  } catch { /* ignored */ }

  const rect = el.getBoundingClientRect();
  return clientX >= rect.left - buffer && clientX <= rect.right + buffer &&
    clientY >= rect.top - buffer && clientY <= rect.bottom + buffer;
};

/**
 * What a click selects where nothing is painted under the pointer (between letters, next to a thin
 * line, a clipped corner): the topmost element of the page whose box holds the point, or null.
 */
export const findElementInGap = (svg, frameId, clientX, clientY, allowFreeFrames = false) => {
  const topLevel = getTopLevelFrames(svg);
  const entered = frameId ? svg.querySelector(`[id="${CSS.escape(frameId)}"]`) : null;
  const frame = entered && hitTest(entered, clientX, clientY)
    ? entered
    : [...topLevel].reverse().find((el) => hitTest(el, clientX, clientY));
  if (!frame) return null;
  if (!entered && !isPageRootElement(frame, svg)) return frame;
  return getDirectChildFrames(frame).reverse().find((el) => {
    const type = el.getAttribute('data-type');
    if (type === 'frame' || type === 'background' || type === 'shield') return false;
    const isFreeFrame = type === 'free-frame' || el.getAttribute('data-name') === 'Free Frame' || el.id.startsWith('free-frame');
    return (allowFreeFrames || !isFreeFrame) && hitTest(el, clientX, clientY, 0);
  }) || null;
};

/** True when the point is inside the element's own selection box (follows its rotation). */
const isInSelectionBox = (el, clientX, clientY) => {
  try {
    const box = getVisualBBox(el);
    const p = new DOMPoint(clientX, clientY).matrixTransform(el.getScreenCTM().inverse());
    return p.x >= box.x && p.x <= box.x + box.width && p.y >= box.y && p.y <= box.y + box.height;
  } catch {
    return false;
  }
};

/**
 * What a press on the empty canvas around the page belongs to: a selected element whose box holds the
 * point (also where a clip hides it), else the element with a gap there. Null on really empty canvas.
 */
export const findElementOutsidePage = (svg, selectedIds, clientX, clientY, { selectedOnly = false, allowFreeFrames = false } = {}) => {
  const usable = (el) => el && !isPageRootElement(el, svg) &&
    !el.closest('[data-locked="true"], [data-hidden="true"], [data-type="pdf-vector-layer"], [data-name="PDF Background"]');
  for (const id of selectedIds) {
    const el = id && svg.querySelector(`[id="${CSS.escape(id)}"]`);
    if (usable(el) && isInSelectionBox(el, clientX, clientY)) return el;
  }
  if (selectedOnly) return null;
  const el = findElementInGap(svg, null, clientX, clientY, allowFreeFrames);
  return usable(el) ? el : null;
};

/**
 * Checks if a point falls inside the bounding box of an already-selected non-root <g> group,
 * allowing clicks/drags in empty gaps inside the selection box to move/keep the group.
 */
export const isPointInSelectedGroupGap = (el, svg, clientX, clientY, tolerance = 2) => {
  if (!el || el.tagName?.toLowerCase() !== 'g') return false;
  if (svg && isPageRootElement(el, svg)) return false;
  if (svg) {
    const topFrames = getTopLevelFrames(svg);
    if (topFrames.some(f => f.id === el.id)) return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 &&
    clientX >= rect.left - tolerance && clientX <= rect.right + tolerance &&
    clientY >= rect.top - tolerance && clientY <= rect.bottom + tolerance;
};
