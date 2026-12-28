import { isNoneColor } from '@shared/color/utils/noneColor';

/**
 * shapeStrokeOverlay.js
 * Inside / Outside borders of shapes are drawn by a separate overlay next to the shape. The editor
 * keeps it in step with the shape while editing, and every save runs the same code on the saved
 * page, because Preview and export draw the saved page as it is.
 */
export const syncShapeStrokeOverlays = (svg) => {
  if (!svg) return;
  const doc = svg.ownerDocument;
  if (!svg.querySelector('[data-stroke-position], .svg-shape-stroke-overlay')) return;

  let defs = svg.querySelector('defs');
  if (!defs) {
    defs = doc.createElementNS('http://www.w3.org/2000/svg', 'defs');
    svg.insertBefore(defs, svg.firstChild);
  }

  // Self-heal: a stroke overlay whose target is gone or is now a plain <line> (pen path converted
  // to a line) is stale — remove it and give the line its stroke back.
  svg.querySelectorAll('.svg-shape-stroke-overlay[data-target]').forEach((ov) => {
    const tid = ov.getAttribute('data-target');
    let target = null;
    try { target = svg.querySelector(`[id="${CSS.escape(tid)}"]`); } catch { target = null; }
    // Left behind when the shape was grouped or ungrouped
    if (target && target.parentNode !== ov.parentNode) { ov.remove(); return; }
    if (target && !(target.tagName.toLowerCase() === 'line' && !target.hasAttribute('data-stroke-position'))) return;
    ov.remove();
    if (target) {
      const stroke = target.getAttribute('data-original-stroke') || target.getAttribute('data-stroke-color') || '#000000';
      if (!target.getAttribute('stroke') || target.getAttribute('stroke') === 'none') target.setAttribute('stroke', stroke);
      target.removeAttribute('data-original-stroke');
      const w = parseFloat(target.getAttribute('data-stroke-width'));
      if (w > 0) target.setAttribute('stroke-width', String(w));
      target.removeAttribute('mask');
    }
  });

  const shapes = svg.querySelectorAll('[data-stroke-position="Outside"], [data-stroke-position="Inside"], [data-stroke-position="Center"]');
  shapes.forEach(el => {
    const tag = el.tagName.toLowerCase();
    const pos = el.getAttribute('data-stroke-position') || 'Inside';

    // Images, GIFs and videos draw their stroke on their own overlay. A stroke on the group would also be
    // inherited by the fill behind the media and by the video control icons (also cleans up saved pages).
    const mediaGroup = el.closest('[data-is-image-group="true"], [data-is-gif-group="true"], [data-is-video-group="true"]');
    if (mediaGroup && ((el === mediaGroup && tag === 'g') || tag === 'image' || tag === 'foreignobject')) {
      el.parentNode?.querySelector(`.svg-shape-stroke-overlay[data-target="${el.id}"]`)?.remove();
      ['stroke', 'stroke-width', 'vector-effect'].forEach((attr) => el.removeAttribute(attr));
      return;
    }

    // Open paths (pen / pencil without Z) have no inside → native stroke at the real width
    const isOpenPath = tag === 'path' && !/z/i.test(el.getAttribute('d') || '');
    const isLineOrOpen = tag === 'line' || tag === 'polyline' || isOpenPath || el.getAttribute('data-is-icon-shape') === 'true' || el.getAttribute('data-shape-type') === 'line';
    // Shapes inside an image frame keep their border on themselves; a shape masked with an image
    // uses the overlay, so its Inside / Outside setting still applies and Blur leaves it sharp.
    const isInsideFrame = Boolean(el.parentElement?.closest?.('[data-mask-enabled="true"], [fill*="url(#pattern-"]'));

    if (pos === 'Center' || isLineOrOpen || isInsideFrame) {
      // Center stroke, open strokes (line/polyline/icon), and shapes in frames keep native stroke directly on the element
      const origStroke = el.getAttribute('data-original-stroke') || el.getAttribute('data-stroke-color');
      if (origStroke && origStroke !== 'none' && (!el.getAttribute('stroke') || el.getAttribute('stroke') === 'none')) {
        el.setAttribute('stroke', origStroke);
      }
      el.removeAttribute('data-original-stroke');
      const origSw = parseFloat(el.getAttribute('data-stroke-width') || el.getAttribute('stroke-width') || '0');
      if (origSw > 0) {
        el.setAttribute('stroke-width', origSw.toString());
        el.setAttribute('paint-order', 'normal');
        el.style.paintOrder = 'normal';
        if (!isLineOrOpen) {
          el.setAttribute('vector-effect', 'non-scaling-stroke');
        }
      }
      const existingOverlay = el.parentNode?.querySelector(`.svg-shape-stroke-overlay[data-target="${el.id}"]`);
      if (existingOverlay) existingOverlay.remove();
      const safeId = (el.id || '').replace(/[^a-zA-Z0-9-_]/g, '_');
      defs?.querySelector(`mask[id="mask-shape-${safeId}"]`)?.remove();
      defs?.querySelector(`clipPath[id="clip-shape-${safeId}"]`)?.remove();
      return;
    }

    // Skip elements that manage their own stroke offsets (Images, Videos, and their dedicated overlays)
    if (
      el.tagName.toLowerCase() === 'image' ||
      el.tagName.toLowerCase() === 'foreignobject' ||
      el.tagName.toLowerCase() === 'g' ||
      el.classList.contains('svg-image-stroke-overlay') ||
      el.classList.contains('svg-video-stroke-overlay')
    ) {
      const existingOverlay = el.parentNode?.querySelector(`.svg-shape-stroke-overlay[data-target="${el.id}"]`);
      if (existingOverlay) existingOverlay.remove();
      return;
    }
    const sw = parseFloat(el.getAttribute('data-stroke-width') || '0');
    if (sw <= 0) {
      const existingOverlay = el.parentNode?.querySelector(`.svg-shape-stroke-overlay[data-target="${el.id}"]`);
      if (existingOverlay) existingOverlay.remove();
      return;
    }

    // Hide original stroke and capture its color
    const currentStroke = el.getAttribute('stroke');
    if (currentStroke && currentStroke !== 'none') {
      el.setAttribute('data-original-stroke', currentStroke);
      el.setAttribute('stroke', 'none');
    }
    if (el.hasAttribute('stroke-width')) {
      el.removeAttribute('stroke-width');
    }
    el.setAttribute('paint-order', 'normal');
    el.style.paintOrder = 'normal';

    if (!el.id) {
      el.id = `shape-${Date.now().toString(36)}-${Math.random().toString(36).substr(2, 5)}`;
    }
    const safeElId = (el.id || 'unknown').replace(/[^a-zA-Z0-9-_]/g, '_');

    let overlay = el.parentNode?.querySelector(`.svg-shape-stroke-overlay[data-target="${el.id}"]`);
    // Without a fill there is nothing on the shape itself for shadow / blur to act on: the border
    // carries the effect. It is clipped to the inside / outside of the shape, and a clip on the same
    // element would cut the shadow off, so the border then sits in a group that has the filter.
    const effect = isNoneColor(el.getAttribute('fill') || '#000') ? el.getAttribute('filter') : null;
    const overlayTag = effect ? 'g' : el.tagName;
    if (overlay && overlay.tagName.toLowerCase() !== overlayTag.toLowerCase()) {
      overlay.remove();
      overlay = null;
    }
    if (!overlay) {
      overlay = doc.createElementNS('http://www.w3.org/2000/svg', overlayTag);
      if (effect) {
        const shape = doc.createElementNS('http://www.w3.org/2000/svg', el.tagName);
        shape.style.pointerEvents = 'none';
        overlay.appendChild(shape);
      }
      overlay.classList.add('svg-shape-stroke-overlay');
      overlay.setAttribute('data-target', el.id);
      overlay.style.pointerEvents = 'none';
      if (pos === 'Inside') {
        el.parentNode.insertBefore(overlay, el.nextSibling);
      } else {
        el.parentNode.insertBefore(overlay, el);
      }
    } else if (pos === 'Inside' && overlay.previousElementSibling !== el) {
      el.parentNode.insertBefore(overlay, el.nextSibling);
    } else if (pos === 'Outside' && overlay.nextElementSibling !== el) {
      el.parentNode.insertBefore(overlay, el);
    }

    const border = effect ? overlay.firstElementChild : overlay;
    if (effect) overlay.setAttribute('filter', effect);

    if (pos === 'Inside') {
      let clip = defs.querySelector(`clipPath[id="clip-shape-${safeElId}"]`);
      if (!clip) {
        clip = doc.createElementNS('http://www.w3.org/2000/svg', 'clipPath');
        clip.id = `clip-shape-${safeElId}`;
        const clipShape = doc.createElementNS('http://www.w3.org/2000/svg', el.tagName);
        clip.appendChild(clipShape);
        defs.appendChild(clip);
      }
      border.setAttribute('clip-path', `url(#clip-shape-${safeElId})`);
      border.removeAttribute('mask');
    } else {
      let mask = defs.querySelector(`mask[id="mask-shape-${safeElId}"]`);
      if (!mask) {
        mask = doc.createElementNS('http://www.w3.org/2000/svg', 'mask');
        mask.id = `mask-shape-${safeElId}`;
        mask.setAttribute('maskUnits', 'userSpaceOnUse');
        mask.setAttribute('x', '-10000');
        mask.setAttribute('y', '-10000');
        mask.setAttribute('width', '20000');
        mask.setAttribute('height', '20000');
        const maskBg = doc.createElementNS('http://www.w3.org/2000/svg', 'rect');
        maskBg.setAttribute('x', '-10000');
        maskBg.setAttribute('y', '-10000');
        maskBg.setAttribute('width', '20000');
        maskBg.setAttribute('height', '20000');
        maskBg.setAttribute('fill', 'white');
        const maskShape = doc.createElementNS('http://www.w3.org/2000/svg', el.tagName);
        maskShape.setAttribute('fill', 'black');
        maskShape.setAttribute('stroke', 'none');
        mask.appendChild(maskBg);
        mask.appendChild(maskShape);
        defs.appendChild(mask);
      }
      border.setAttribute('mask', `url(#mask-shape-${safeElId})`);
      border.removeAttribute('clip-path');
    }

    // Sync visual attributes
    overlay.setAttribute('stroke', el.getAttribute('data-original-stroke') || el.getAttribute('data-stroke-color') || '#000');
    overlay.setAttribute('stroke-width', (sw * 2).toString());
    overlay.setAttribute('fill', 'none');
    overlay.setAttribute('stroke-opacity', el.getAttribute('data-stroke-opacity') || el.getAttribute('stroke-opacity') || '1');
    border.setAttribute('vector-effect', 'non-scaling-stroke');

    const dashArray = el.getAttribute('data-stroke-dasharray') || el.getAttribute('stroke-dasharray');
    if (dashArray && dashArray !== 'none') overlay.setAttribute('stroke-dasharray', dashArray);
    else overlay.removeAttribute('stroke-dasharray');

    overlay.setAttribute('stroke-linecap', el.getAttribute('stroke-linecap') || 'butt');
    overlay.setAttribute('stroke-linejoin', (el.getAttribute('stroke-linecap') || 'butt') === 'round' ? 'round' : 'miter');

    // Sync geometry
    const attrsToSync = ['x', 'y', 'width', 'height', 'd', 'cx', 'cy', 'r', 'rx', 'ry', 'points'];
    const refShape = pos === 'Inside' ? defs.querySelector(`clipPath[id="clip-shape-${safeElId}"]`)?.firstChild : defs.querySelector(`mask[id="mask-shape-${safeElId}"]`)?.lastChild;

    attrsToSync.forEach(attr => {
      const val = el.getAttribute(attr);
      if (val !== null) {
        border.setAttribute(attr, val);
        if (refShape) refShape.setAttribute(attr, val);
      } else {
        border.removeAttribute(attr);
        if (refShape) refShape.removeAttribute(attr);
      }
    });

    // ONLY copy transform to the overlay, NOT to the clip/mask shapes (which use userSpaceOnUse coordinate system).
    // Heal shapes saved while the resize code still copied it onto the clip/mask shape.
    if (refShape) {
      if (refShape.hasAttribute('transform')) refShape.removeAttribute('transform');
      if (refShape.style && (refShape.style.transform || refShape.style.translate || refShape.style.scale || refShape.style.rotate)) {
        refShape.style.transform = '';
        refShape.style.translate = '';
        refShape.style.scale = '';
        refShape.style.rotate = '';
      }
    }
    ['opacity', 'display', 'visibility'].forEach((attr) => {
      const val = el.style?.getPropertyValue(attr) || el.getAttribute(attr);
      if (val) overlay.setAttribute(attr, val);
      else overlay.removeAttribute(attr);
    });
    const transformAttr = el.getAttribute('transform');
    if (transformAttr !== null) overlay.setAttribute('transform', transformAttr);
    else overlay.removeAttribute('transform');

    overlay.style.transform = el.style.transform;
    overlay.style.translate = el.style.translate;
    overlay.style.scale = el.style.scale;
    overlay.style.rotate = el.style.rotate;
    // Do NOT copy style.transform to refShape, because the mask/clip automatically operates
    // in the user coordinate space of the overlay. Applying it again causes double-transform bugs.
  });

  // Cleanup orphan overlays and restore native Center stroke when switched back to Center
  svg.querySelectorAll('.svg-shape-stroke-overlay').forEach(overlay => {
    const targetId = overlay.getAttribute('data-target');
    const target = svg.querySelector(`[id="${targetId}"]`);
    const targetPos = target?.getAttribute('data-stroke-position');
    const targetSw = parseFloat(target?.getAttribute('data-stroke-width') || '0');
    if (!target || targetPos === 'Center' || targetSw <= 0) {
      if (target) {
        const origStroke = target.getAttribute('data-original-stroke') || target.getAttribute('data-stroke-color');
        if (origStroke && origStroke !== 'none' && target.getAttribute('stroke') === 'none') {
          target.setAttribute('stroke', origStroke);
        }
        target.removeAttribute('data-original-stroke');
        if (targetPos === 'Center' && targetSw > 0) {
          target.setAttribute('stroke-width', targetSw.toString());
          target.setAttribute('paint-order', 'normal');
          target.style.paintOrder = 'normal';
        }
      }
      overlay.remove();
      const safeId = (targetId || '').replace(/[^a-zA-Z0-9-_]/g, '_');
      const mask = defs?.querySelector(`mask[id="mask-shape-${safeId}"]`);
      if (mask) mask.remove();
      const clip = defs?.querySelector(`clipPath[id="clip-shape-${safeId}"]`);
      if (clip) clip.remove();
    }
  });
};
