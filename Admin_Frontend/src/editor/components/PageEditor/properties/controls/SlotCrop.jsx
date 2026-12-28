import React, { useState, useEffect, useRef } from 'react';
import CropToolbar, { getCropToolbarPosition } from './CropToolbar';
import { getCropPicture, placeCropPicture } from './cropPicture';
import { updateShapeMaskTransform } from '../../LeftActionMenu/Elements/utils/shapeMaskUtils';

const SHAPE_ATTRS = ['d', 'points', 'x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'fill-rule', 'clip-rule'];

/**
 * Crop mode for a picture inside a shape: a slot of an image grid / frame, or a shape with an image mask.
 * Works like the crop mode of a normal image: drag to move, scroll or slider to zoom, Reset, Cancel, Done.
 * Started and ended by the canvas with the `shape-crop-mode` event ({ target, pageIndex }, or null to end).
 */
const SlotCropController = ({ activePageIndex, saveModifiedPageHtml }) => {
  const [session, setSession] = useState(null);
  const [scale, setScaleLabel] = useState(1);
  const [toolbarPos, setToolbarPos] = useState(null);
  const actionsRef = useRef(null);
  const saveRef = useRef(saveModifiedPageHtml);
  saveRef.current = saveModifiedPageHtml;

  const finish = () => window.dispatchEvent(new CustomEvent('trigger-exit-shape-adjust'));

  useEffect(() => {
    const onMode = (e) => setSession(e.detail || null);
    window.addEventListener('shape-crop-mode', onMode);
    return () => window.removeEventListener('shape-crop-mode', onMode);
  }, []);

  useEffect(() => {
    if (!session) return;
    const { target, pageIndex } = session;
    const svg = target.ownerSVGElement;
    const pageContainer = target.closest('.page-svg-container');
    const patternId = (target.getAttribute('fill') || target.style?.fill || '').match(/url\(['"]?#([^)'"]+)['"]?\)/)?.[1];
    const pattern = patternId && svg?.querySelector(`pattern[id="${CSS.escape(patternId)}"]`);
    if (!pageContainer || !pattern || pageIndex !== activePageIndex) {
      finish();
      return;
    }

    // Everything a crop session can change, so Cancel can put it back
    const snapshot = [target, pattern, ...pattern.querySelectorAll('*')]
      .map((node) => ({ node, attrs: [...node.attributes].map((a) => [a.name, a.value]) }));

    // Older slots use another pattern layout: bring them to the current one first
    if (pattern.getAttribute('patternUnits') !== 'userSpaceOnUse') updateShapeMaskTransform({ selectedElement: target });
    const imgEl = pattern.querySelector('image');
    if (!imgEl) {
      finish();
      return;
    }

    const num = (node, name, fallback = 0) => {
      const v = parseFloat(node.getAttribute(name));
      return Number.isFinite(v) ? v : fallback;
    };
    const getState = () => ({
      panX: num(target, 'data-slot-pan-x'),
      panY: num(target, 'data-slot-pan-y'),
      zoom: num(target, 'data-slot-zoom', 1) || 1,
    });
    // The whole picture, in the slot's own units
    const getPictureBox = () => ({
      x: num(pattern, 'x') + num(imgEl, 'x'),
      y: num(pattern, 'y') + num(imgEl, 'y'),
      w: num(imgEl, 'width'),
      h: num(imgEl, 'height'),
      angle: parseFloat((imgEl.getAttribute('transform') || '').match(/rotate\(([-0-9.]+)/)?.[1]) || 0,
    });

    let saveTimer = null;
    let changed = false;
    const saveCrop = () => {
      clearTimeout(saveTimer);
      saveTimer = null;
      if (!changed || !target.isConnected) return;
      changed = false;
      saveRef.current(pageIndex, svg);
    };

    let maskGroup = null;
    let picture = null;
    let isDragging = false;
    let gridUntil = 0; // the grid is stronger while the crop is being changed

    const shapeAttrs = (list = SHAPE_ATTRS) => list
      .filter((name) => target.hasAttribute(name))
      .map((name) => `${name}="${target.getAttribute(name).replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`)
      .join(' ');

    const render = () => {
      const overlay = pageContainer.querySelector(`[id="highlight-overlay-${pageIndex}"]`);
      const ctm = target.getScreenCTM();
      const overlayCtm = overlay?.getScreenCTM();
      if (!ctm || !overlayCtm) return;
      const box = target.getBBox();

      if (!maskGroup) {
        const id = `slot-crop-${pageIndex}`;
        const tag = target.tagName.toLowerCase();
        const shape = `${tag} ${shapeAttrs()}`;
        // The slot keeps showing its own part of the picture (and its border): the preview is cut out there
        const border = shapeAttrs(['stroke-width', 'stroke-linejoin', 'stroke-linecap', 'stroke-dasharray', 'vector-effect']);
        const stroke = target.getAttribute('stroke');
        maskGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        maskGroup.id = 'slot-crop-mask-group';
        maskGroup.setAttribute('pointer-events', 'none');
        maskGroup.innerHTML = `
          <defs>
            <mask id="${id}-mask" maskUnits="userSpaceOnUse" x="-100000" y="-100000" width="200000" height="200000">
              <rect x="-100000" y="-100000" width="200000" height="200000" fill="#ffffff" />
              <${shape} ${border} fill="#000000" stroke="${stroke && stroke !== 'none' ? '#000000' : 'none'}" />
            </mask>
            <clipPath id="${id}-clip"><${shape} /></clipPath>
          </defs>
          <g mask="url(#${id}-mask)">
            <g class="crop-view"><rect class="crop-shade" fill="rgba(17, 18, 28, 0.6)" /></g>
          </g>
          <rect class="crop-image-edge" fill="none" stroke="rgba(255, 255, 255, 0.55)" stroke-width="1" vector-effect="non-scaling-stroke" />
          <path class="crop-grid" clip-path="url(#${id}-clip)" fill="none" stroke="#ffffff" stroke-width="1" vector-effect="non-scaling-stroke" style="transition: opacity 0.2s;" />
          <${shape} class="crop-frame-shadow" fill="none" stroke="rgba(0, 0, 0, 0.45)" stroke-width="3.5" vector-effect="non-scaling-stroke" />
          <${shape} class="crop-frame" fill="none" stroke="#ffffff" stroke-width="1.5" vector-effect="non-scaling-stroke" />
        `;
      }
      // Kept for the whole session: put back if the overlay is cleared or redrawn
      if (maskGroup.parentNode !== overlay) overlay.appendChild(maskGroup);
      if (picture && !picture.parentNode) maskGroup.querySelector('.crop-view').prepend(picture);

      const m = overlayCtm.inverse().multiply(ctm);
      maskGroup.setAttribute('transform', `matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`);

      const { x, y, w, h, angle } = getPictureBox();
      const turn = angle ? `rotate(${angle} ${x + w / 2} ${y + h / 2})` : '';
      if (picture) placeCropPicture(picture, { x, y, w, h }, turn);
      [maskGroup.querySelector('.crop-shade'), maskGroup.querySelector('.crop-image-edge')].forEach((node) => {
        Object.entries({ x, y, width: w, height: h }).forEach(([name, v]) => node.setAttribute(name, v));
        if (turn) node.setAttribute('transform', turn);
        else node.removeAttribute('transform');
      });
      if (picture) {
        // Same colour adjustments and opacity as in the slot; shadows belong to the slot only
        picture.style.filter = [imgEl.style.filter, target.style.filter].join(' ')
          .replace(/drop-shadow\((?:[^()]|\([^()]*\))*\)|url\([^)]*\)/g, '').trim() || 'none';
        picture.style.opacity = imgEl.getAttribute('opacity') || '1';
      }

      const grid = maskGroup.querySelector('.crop-grid');
      grid.setAttribute('d', [1, 2].map((n) => (
        `M ${box.x + (box.width * n) / 3},${box.y} v ${box.height} M ${box.x},${box.y + (box.height * n) / 3} h ${box.width}`
      )).join(' '));
      grid.style.opacity = isDragging || performance.now() < gridUntil ? '0.85' : '0.3';
    };

    let frameId;
    const loop = () => {
      // The page was redrawn (undo, delete, page change): this slot is gone, so leave crop mode
      if (!target.isConnected) {
        finish();
        return;
      }
      render();
      frameId = requestAnimationFrame(loop);
    };

    const update = ({ panX, panY, zoom }) => {
      // Keep part of the picture inside the slot, so it can't be dragged out of reach
      const box = target.getBBox();
      const now = getPictureBox();
      const k = zoom / getState().zoom;
      const turn = (now.angle * Math.PI) / 180;
      const cos = Math.abs(Math.cos(turn));
      const sin = Math.abs(Math.sin(turn));
      const limit = (pan, size, full) => {
        const max = ((size + full) / 2 - Math.min(size, full) * 0.1) / size;
        return Math.min(max, Math.max(-max, pan));
      };
      changed = true;
      updateShapeMaskTransform({
        selectedElement: target,
        panX: limit(panX, box.width || 1, (now.w * cos + now.h * sin) * k),
        panY: limit(panY, box.height || 1, (now.w * sin + now.h * cos) * k),
        zoom,
      });
      setScaleLabel(zoom);
      render();
    };

    const setScale = (value) => {
      gridUntil = performance.now() + 500;
      update({ ...getState(), zoom: Math.round(Math.min(5, Math.max(1, value)) * 1000) / 1000 });
      clearTimeout(saveTimer);
      saveTimer = setTimeout(saveCrop, 200);
    };

    actionsRef.current = {
      setScale,
      zoomBy: (factor) => setScale(getState().zoom * factor),
      reset: () => {
        update({ panX: 0, panY: 0, zoom: 1 });
        saveCrop();
      },
      cancel: () => {
        snapshot.forEach(({ node, attrs }) => {
          [...node.attributes].forEach((a) => { if (!attrs.some(([name]) => name === a.name)) node.removeAttribute(a.name); });
          attrs.forEach(([name, value]) => { if (node.getAttribute(name) !== value) node.setAttribute(name, value); });
        });
        changed = true;
        saveCrop();
      },
    };

    let start = null;
    let swallowClick = false;
    const isInside = (e) => [target, maskGroup?.querySelector('.crop-image-edge')].some((node) => {
      const r = node?.getBoundingClientRect();
      return r && e.clientX >= r.left - 15 && e.clientX <= r.right + 15 && e.clientY >= r.top - 15 && e.clientY <= r.bottom + 15;
    });

    const onPointerDown = (e) => {
      swallowClick = false;
      if (e.button !== 0 || e.target.closest?.('[data-crop-toolbar]')) return;
      // The side panel stays usable; a click elsewhere on the canvas ends the crop
      if (!canvasArea.contains(e.target)) return;
      if (!isInside(e)) {
        finish();
        return;
      }
      swallowClick = true;
      isDragging = true;
      start = { x: e.clientX, y: e.clientY, ...getState() };
      pageContainer.style.cursor = 'grabbing';
      e.preventDefault();
      e.stopPropagation();
    };
    // The page itself must not select, drag or open anything while the picture is moved
    const onMouseDown = (e) => {
      if (isDragging) e.stopPropagation();
    };
    const onPointerMove = (e) => {
      if (!isDragging) return;
      e.stopPropagation();
      // Screen movement -> the slot's own units (page zoom, rotation and flips)
      const m = target.getScreenCTM();
      const det = m ? m.a * m.d - m.b * m.c : 0;
      const box = target.getBBox();
      if (!det || !(box.width > 0) || !(box.height > 0)) return;
      const sx = e.clientX - start.x;
      const sy = e.clientY - start.y;
      update({
        zoom: start.zoom,
        panX: start.panX + (m.d * sx - m.c * sy) / det / box.width,
        panY: start.panY + (m.a * sy - m.b * sx) / det / box.height,
      });
    };
    const onPointerUp = () => {
      if (!isDragging) return;
      isDragging = false;
      pageContainer.style.cursor = 'grab';
      saveCrop();
    };
    const onClick = (e) => {
      if (swallowClick && canvasArea.contains(e.target)) e.stopPropagation();
      if (e.type === 'click') swallowClick = false;
    };
    const onDoubleClick = (e) => {
      if (canvasArea.contains(e.target) && !e.target.closest?.('[data-crop-toolbar]') && isInside(e)) e.stopPropagation();
    };
    const onWheel = (e) => {
      // Ctrl/Cmd/Alt + wheel still zooms the page
      if (e.ctrlKey || e.metaKey || e.altKey || !canvasArea.contains(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      const lines = e.deltaMode === 1 ? 16 : (e.deltaMode === 2 ? 100 : 1);
      const amount = Math.max(-100, Math.min(100, e.deltaY * lines));
      setScale(getState().zoom * Math.exp(-amount * 0.0008));
    };
    const onKeyDown = (e) => {
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      finish();
    };

    const canvasArea = pageContainer.closest('[data-editor-canvas]') || pageContainer;
    const listeners = [
      ['pointerdown', onPointerDown], ['mousedown', onMouseDown], ['pointermove', onPointerMove], ['pointerup', onPointerUp],
      ['pointercancel', onPointerUp], ['click', onClick], ['dblclick', onDoubleClick], ['wheel', onWheel], ['keydown', onKeyDown],
    ];
    listeners.forEach(([name, fn]) => window.addEventListener(name, fn, { capture: true, passive: false }));

    pageContainer.style.cursor = 'grab';
    setScaleLabel(getState().zoom);
    setToolbarPos(getCropToolbarPosition(canvasArea));
    loop();
    let running = true;
    getCropPicture(imgEl).then(({ node }) => {
      if (!running) return;
      node.setAttribute('preserveAspectRatio', 'none');
      picture = node;
      render();
    }).catch(() => { /* the picture can't be loaded: only the slot is shown */ });

    return () => {
      running = false;
      cancelAnimationFrame(frameId);
      listeners.forEach(([name, fn]) => window.removeEventListener(name, fn, { capture: true }));
      saveCrop();
      actionsRef.current = null;
      pageContainer.style.cursor = '';
      maskGroup?.remove();
    };
  }, [session, activePageIndex]);

  if (!session) return null;
  return <CropToolbar scale={scale} position={toolbarPos} actions={actionsRef} onDone={finish} />;
};

export default SlotCropController;
