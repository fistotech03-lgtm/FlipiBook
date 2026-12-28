import React, { useState, useEffect, useRef } from 'react';
import CropToolbar, { getCropToolbarPosition } from './CropToolbar';
import { getCropPicture, placeCropPicture } from './cropPicture';

export const isElementCropped = (el) => {
  if (!el || typeof el.getAttribute !== 'function') return false;
  const type = el.getAttribute('data-type');
  const name = el.getAttribute('data-name');
  if (type === 'frame' || type === 'background' || name === 'Overlay') return false;

  const isUserGroup = (type === 'group' || (name || '').toLowerCase() === 'group' || (el.id || '').startsWith('group-')) && el.getAttribute('data-is-image-group') !== 'true' && el.getAttribute('data-is-video-group') !== 'true' && el.getAttribute('data-is-gif-group') !== 'true';
  if (isUserGroup) return false;

  const hasCropData = el.getAttribute('data-crop-data') && el.getAttribute('data-crop-data') !== 'null';
  const hasObjectFitCrop = el.getAttribute('data-object-fit') === 'Crop';
  const hasCropInset = el.hasAttribute('data-effect-crop-inset');
  const clipAttr = el.getAttribute('clip-path') || '';
  const hasCropClip = clipAttr.includes('crop-');

  if (hasCropData || hasObjectFitCrop || hasCropInset || hasCropClip) return true;

  if (typeof el.querySelector === 'function') {
    const croppedChild = el.querySelector('[data-crop-data]:not([data-crop-data="null"]), [data-object-fit="Crop"], [clip-path*="crop-"]');
    if (croppedChild) return true;
  }

  return false;
};

export const CropController = ({
  activePageIndex,
  saveModifiedPageHtml,
  drawOverlayHighlight,
  getVisualBBox
}) => {
  const [activeCropId, setActiveCropId] = useState(null);
  const activeCropIdRef = useRef(null);
  const [cropScale, setCropScale] = useState(1);
  const [toolbarPos, setToolbarPos] = useState(null);
  const actionsRef = useRef(null); // zoom / reset / cancel of the running crop session
  activeCropIdRef.current = activeCropId;

  // Store callbacks in ref to avoid re-triggering useEffect
  const callbacks = useRef({ saveModifiedPageHtml, drawOverlayHighlight, getVisualBBox });
  callbacks.current = { saveModifiedPageHtml, drawOverlayHighlight, getVisualBBox };

  useEffect(() => {
    const handleEnterCropMode = (e) => {
      const { elementId } = e.detail || {};
      if (elementId) {
        setActiveCropId(elementId);
        activeCropIdRef.current = elementId;
      }
    };
    window.addEventListener('enter-crop-mode', handleEnterCropMode);
    return () => window.removeEventListener('enter-crop-mode', handleEnterCropMode);
  }, []);

  useEffect(() => {
    if (!activeCropId) return;

    const pageContainer = document.querySelector(`.page-svg-container[data-page-index="${activePageIndex}"]`);
    if (!pageContainer) return;
    const svg = pageContainer.querySelector('svg');
    if (!svg) return;
    const cropEl = svg.querySelector(`[id="${activeCropId}"]`);
    if (!cropEl) return;
    const imgEl = cropEl.querySelector('image, video') || (cropEl.tagName?.toLowerCase() === 'image' ? cropEl : null);
    if (!imgEl) return;

    // Everything a crop session can change, so Cancel can put it back
    const clipIds = [`crop-clip-${activeCropId}`, `crop-group-clip-${activeCropId}`];
    const snapshot = [cropEl, ...cropEl.querySelectorAll('*'), ...clipIds.flatMap((id) => {
      const clip = svg.querySelector(`[id="${CSS.escape(id)}"]`);
      return clip ? [...clip.children] : [];
    })].map((node) => ({ node, attrs: [...node.attributes].map((a) => [a.name, a.value]) }));

    // Images are drawn in full by the overlay below, so the page itself stays as it is and a save
    // that happens meanwhile is correct. Media without that preview is unclipped while cropping;
    // its clips are remembered here (not on the elements) and put back around each save.
    const hasPreview = imgEl.tagName?.toLowerCase() === 'image' && !cropEl.closest('[data-is-gif-group="true"]');
    const isClipShape = (node) => Boolean(node.closest?.('defs, clipPath, mask, pattern'));
    const savedClips = (hasPreview ? [] : [cropEl, ...cropEl.querySelectorAll('[clip-path], [style*="clip-path"]')])
      .filter(node => !isClipShape(node))
      .map(node => ({ node, attr: node.getAttribute('clip-path'), css: node.style?.getPropertyValue('clip-path') || '' }))
      .filter(({ attr, css }) => attr || css);
    const unclip = () => savedClips.forEach(({ node }) => {
      node.removeAttribute('clip-path');
      node.style?.removeProperty('clip-path');
    });
    const reclip = () => savedClips.forEach(({ node, attr, css }) => {
      if (attr) node.setAttribute('clip-path', attr);
      if (css) node.style.setProperty('clip-path', css, 'important');
    });
    unclip();

    // Save the page as it looks outside crop mode
    let saveTimer = null;
    const saveCrop = () => {
      clearTimeout(saveTimer);
      saveTimer = null;
      if (!cropEl.isConnected) return;
      reclip();
      cropEl.removeAttribute('data-cropping');
      callbacks.current.saveModifiedPageHtml(activePageIndex, svg);
      if (previewReady) cropEl.setAttribute('data-cropping', 'true');
      unclip();
    };

    // The page's own image is hidden only once the full preview is on screen
    let previewReady = !hasPreview;
    let natural = null; // real size of the image file
    let gridUntil = 0; // the grid is stronger while the crop is being changed

    // Kept for the whole session: the loaded preview is put back if the overlay is cleared or redrawn
    let overlay = null;
    let maskGroup = null;

    // Uncropped image box, in the item's own units
    const getOrigBox = () => {
      const read = (name) => cropEl.getAttribute(`data-crop-orig-${name[0]}`) || imgEl.getAttribute(name) || '';
      const raw = ['x', 'y', 'width', 'height'].map(read);
      if (raw.some(v => v.includes('%')) || !(parseFloat(raw[2]) > 0) || !(parseFloat(raw[3]) > 0)) {
        try {
          const b = imgEl.getBBox();
          if (b.width > 0 && b.height > 0) return b;
        } catch { /* use the attributes */ }
      }
      return { x: parseFloat(raw[0]) || 0, y: parseFloat(raw[1]) || 0, width: parseFloat(raw[2]) || 100, height: parseFloat(raw[3]) || 100 };
    };

    const pct = (v, fallback) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : fallback);

    // Keep part of the image inside the crop box, so it can't be dragged out of reach
    const clampPan = (cd) => {
      const sc = parseFloat(cd.scale) || 1;
      const axis = (start, size, off) => {
        const keep = Math.min(size, 100 * sc) * 0.1;
        const min = start + keep - (50 + 50 * sc);
        const max = start + size - keep - (50 - 50 * sc);
        return Math.min(max, Math.max(min, off));
      };
      cd.offX = axis(pct(cd.left, 0), pct(cd.width, 100), pct(cd.offX, 0));
      cd.offY = axis(pct(cd.top, 0), pct(cd.height, 100), pct(cd.offY, 0));
      return cd;
    };

    const getCropData = () => {
      try {
        return JSON.parse(cropEl.getAttribute('data-crop-data') || '{}');
      } catch {
        return { left: 0, top: 0, width: 100, height: 100, offX: 0, offY: 0, scale: 1 };
      }
    };

    const renderMaskCutout = () => {
      if (!overlay?.isConnected) overlay = pageContainer.querySelector(`#highlight-overlay-${activePageIndex}`);
      if (!overlay) return;
      if (!maskGroup) {
        maskGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        maskGroup.id = 'crop-mode-mask-group';
        maskGroup.setAttribute('pointer-events', 'none');
      }
      if (maskGroup.parentNode !== overlay) overlay.appendChild(maskGroup);

      const targetCropEl = cropEl;
      const ctm = targetCropEl.getScreenCTM();
      const overlayCtm = overlay.getScreenCTM();
      if (!ctm || !overlayCtm) return;

      const svgMatrix = overlayCtm.inverse().multiply(ctm);
      // Everything is drawn in the item's own space, so rotated and flipped items line up too
      maskGroup.setAttribute('transform', `matrix(${svgMatrix.a} ${svgMatrix.b} ${svgMatrix.c} ${svgMatrix.d} ${svgMatrix.e} ${svgMatrix.f})`);

      const maskId = `crop-edit-mask-${activePageIndex}`;

      const cd = getCropData();
      const orig = getOrigBox();
      const minX = orig.x + (orig.width * pct(cd.left, 0)) / 100;
      const minY = orig.y + (orig.height * pct(cd.top, 0)) / 100;
      const cWidth = (orig.width * pct(cd.width, 100)) / 100;
      const cHeight = (orig.height * pct(cd.height, 100)) / 100;

      const sc = parseFloat(cd.scale) || 1;
      const gWidth = orig.width * sc;
      const gHeight = orig.height * sc;
      const gMinX = orig.x + (orig.width * pct(cd.offX, 0)) / 100 + (orig.width - gWidth) / 2;
      const gMinY = orig.y + (orig.height * pct(cd.offY, 0)) / 100 + (orig.height - gHeight) / 2;

      if (!hasPreview) {
        maskGroup.innerHTML = '';
        return;
      }

      const imgPreserve = imgEl.getAttribute('preserveAspectRatio') || 'xMidYMid slice';

      // Same colour adjustments as the real image; its shadow would only show around the full preview
      const look = (imgEl.style?.filter || '').replace(/drop-shadow\((?:[^()]|\([^()]*\))*\)/g, '').trim() || 'none';

      if (!maskGroup.hasChildNodes()) {
        maskGroup.innerHTML = `
          <defs>
            <clipPath id="${maskId}" clipPathUnits="userSpaceOnUse"><rect class="crop-image-area" /></clipPath>
          </defs>
          <g class="crop-view">
            <g clip-path="url(#${maskId})"><path class="crop-shade" fill="rgba(17, 18, 28, 0.6)" fill-rule="evenodd" /></g>
            <rect class="crop-image-edge" fill="none" stroke="rgba(255, 255, 255, 0.55)" stroke-width="1" vector-effect="non-scaling-stroke" />
            <path class="crop-grid" fill="none" stroke="#ffffff" stroke-width="1" vector-effect="non-scaling-stroke" style="transition: opacity 0.2s;" />
          </g>
          <path class="crop-frame-shadow" fill="none" stroke="rgba(0, 0, 0, 0.45)" stroke-width="3.5" vector-effect="non-scaling-stroke" />
          <path class="crop-frame" fill="none" stroke="#ffffff" stroke-width="1.5" vector-effect="non-scaling-stroke" />
        `;
      }

      const part = (name) => maskGroup.querySelector(`.${name}`);
      const place = (node, x, y, w, h) => {
        if (!node) return;
        node.setAttribute('x', x);
        node.setAttribute('y', y);
        node.setAttribute('width', Math.max(0, w));
        node.setAttribute('height', Math.max(0, h));
      };
      // The picture itself: a "Fit" image leaves empty bands in its box, those are not shaded
      let area = [gMinX, gMinY, gWidth, gHeight];
      if (natural && imgPreserve.includes('meet')) {
        const k = Math.min(gWidth / natural.w, gHeight / natural.h);
        const w = natural.w * k;
        const h = natural.h * k;
        area = [gMinX + (gWidth - w) / 2, gMinY + (gHeight - h) / 2, w, h];
      }
      const picture = part('crop-ghost-img');
      if (picture) {
        // The drawn copy has the shape of the picture; a loaded one is fitted like the real image
        const loaded = picture.tagName.toLowerCase() === 'image';
        const [x, y, w, h] = loaded ? [gMinX, gMinY, gWidth, gHeight] : area;
        placeCropPicture(picture, { x, y, w, h });
        if (loaded) picture.setAttribute('preserveAspectRatio', imgPreserve);
        picture.style.filter = look;
        picture.style.opacity = imgEl.style?.opacity || '1';
      }
      place(part('crop-image-area'), ...area);
      place(part('crop-image-edge'), ...area);

      // The crop box, with its rounded corners when it has them
      const square = `M ${minX},${minY} h ${cWidth} v ${cHeight} h ${-cWidth} Z`;
      const clipShape = svg.querySelector(`[id="${CSS.escape(clipIds[1])}"] > path`)?.getAttribute('d');
      const frame = clipShape || square;
      part('crop-shade').setAttribute('d', `M -1000000,-1000000 h 2000000 v 2000000 h -2000000 Z ${frame}`);
      part('crop-frame').setAttribute('d', frame);
      part('crop-frame-shadow').setAttribute('d', frame);
      const thirds = [1, 2].map((n) => (
        `M ${minX + (cWidth * n) / 3},${minY} v ${cHeight} M ${minX},${minY + (cHeight * n) / 3} h ${cWidth}`
      )).join(' ');
      part('crop-grid').setAttribute('d', thirds);
      part('crop-grid').style.opacity = isDragging || performance.now() < gridUntil ? '0.85' : '0.3';
      part('crop-view').style.visibility = previewReady ? 'visible' : 'hidden';

      // Keep the applied stroke visible while panning/zooming: mirror the element's stroke
      // layer on top of the crop overlay (the ghost/shade would otherwise cover its outer half).
      const strokeEl = cropEl.querySelector(':scope > .svg-image-stroke-overlay') ||
        cropEl.parentElement?.querySelector(':scope > .svg-image-stroke-overlay') ||
        cropEl.querySelector('.svg-image-stroke-overlay');
      let strokeClone = maskGroup.querySelector('.crop-stroke-clone');
      const strokeCtm = strokeEl?.getScreenCTM?.();
      if (strokeEl && strokeCtm) {
        if (!strokeClone) {
          strokeClone = strokeEl.cloneNode(true);
          strokeClone.removeAttribute('id');
          strokeClone.setAttribute('class', 'crop-stroke-clone');
          strokeClone.setAttribute('fill', 'none');
          strokeClone.setAttribute('pointer-events', 'none');
          strokeClone.style.pointerEvents = 'none';
          strokeClone.removeAttribute('clip-path');
          strokeClone.style.removeProperty('clip-path');
          maskGroup.insertBefore(strokeClone, maskGroup.querySelector('.crop-frame-shadow'));
        }
        const m = ctm.inverse().multiply(strokeCtm);
        strokeClone.setAttribute('transform', `matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`);
      } else if (strokeClone) {
        strokeClone.remove();
      }
    };

    let isDragging = false;
    let startX = 0, startY = 0;
    let startOffX = 0, startOffY = 0;

    // An image that fills its box is cut off by the box itself. Give it a box of its full size, with
    // the same part showing, so everything outside the crop is there to be moved into view.
    const showWholeImage = () => {
      if (!natural || !hasPreview) return;
      if (!(imgEl.getAttribute('preserveAspectRatio') || '').includes('slice')) return;
      const o = getOrigBox();
      const k = Math.max(o.width / natural.w, o.height / natural.h);
      const w = natural.w * k;
      const h = natural.h * k;
      if (Math.abs(w - o.width) < 0.5 && Math.abs(h - o.height) < 0.5) return;
      const x = o.x - (w - o.width) / 2;
      const y = o.y - (h - o.height) / 2;
      const cd = getCropData();
      const toX = (v) => ((o.x + (o.width * v) / 100 - x) / w) * 100;
      const toY = (v) => ((o.y + (o.height * v) / 100 - y) / h) * 100;
      const next = {
        ...cd,
        left: toX(pct(cd.left, 0)),
        top: toY(pct(cd.top, 0)),
        width: (pct(cd.width, 100) * o.width) / w,
        height: (pct(cd.height, 100) * o.height) / h,
        offX: (pct(cd.offX, 0) * o.width) / w,
        offY: (pct(cd.offY, 0) * o.height) / h,
      };
      const values = { x, y, width: w, height: h };
      Object.entries(values).forEach(([name, v]) => {
        cropEl.setAttribute(`data-crop-orig-${name[0]}`, v);
        imgEl.setAttribute(name, v);
      });
      updateTransform(next);
    };

    let animationFrameId;
    const loop = () => {
      // The page was redrawn (undo, delete, page change): this element is gone, so leave crop mode
      if (!cropEl.isConnected) {
        setActiveCropId(null);
        activeCropIdRef.current = null;
        return;
      }
      renderMaskCutout();
      animationFrameId = requestAnimationFrame(loop);
    };
    const updateTransform = (cd) => {
      const orig = getOrigBox();
      const centerX = orig.x + orig.width / 2;
      const centerY = orig.y + orig.height / 2;
      const panX = (orig.width * pct(cd.offX, 0)) / 100;
      const panY = (orig.height * pct(cd.offY, 0)) / 100;
      const sc = parseFloat(cd.scale) || 1;

      imgEl.setAttribute('transform', `translate(${centerX + panX} ${centerY + panY}) scale(${sc}) translate(${-centerX} ${-centerY})`);
      
      cropEl.setAttribute('data-crop-data', JSON.stringify(cd));
      callbacks.current.drawOverlayHighlight(cropEl, 'selected');
      setCropScale(sc);
      renderMaskCutout();
    };

    const setScale = (value) => {
      const cd = getCropData();
      cd.scale = Math.round(Math.min(5, Math.max(1, value)) * 1000) / 1000;
      gridUntil = performance.now() + 500;
      updateTransform(clampPan(cd));
      clearTimeout(saveTimer);
      saveTimer = setTimeout(saveCrop, 200);
    };

    actionsRef.current = {
      setScale,
      zoomBy: (factor) => setScale((parseFloat(getCropData().scale) || 1) * factor),
      reset: () => {
        updateTransform({ ...getCropData(), offX: 0, offY: 0, scale: 1 });
        saveCrop();
      },
      cancel: () => {
        clearTimeout(saveTimer);
        saveTimer = null;
        snapshot.forEach(({ node, attrs }) => {
          [...node.attributes].forEach((a) => { if (!attrs.some(([name]) => name === a.name)) node.removeAttribute(a.name); });
          attrs.forEach(([name, value]) => { if (node.getAttribute(name) !== value) node.setAttribute(name, value); });
        });
        saveCrop();
      },
    };

    loop();
    const isRunning = () => cropEl.isConnected && activeCropIdRef.current === activeCropId && Boolean(maskGroup);

    // Swap the real image for the full preview
    if (hasPreview) {
      getCropPicture(imgEl).then((picture) => {
        if (!isRunning()) return;
        natural = picture.natural;
        picture.node.setAttribute('class', 'crop-ghost-img');
        picture.node.style.pointerEvents = 'none';
        maskGroup.querySelector('.crop-view').prepend(picture.node);
        previewReady = true;
        showWholeImage();
        renderMaskCutout();
        cropEl.setAttribute('data-cropping', 'true');
      }).catch(() => { /* the picture can't be loaded: the page keeps showing its own */ });
    }

    // The click that ends a drag must not select something else on the page
    let swallowClick = false;
    const onClick = (e) => {
      if (swallowClick && pageContainer.contains(e.target)) e.stopPropagation();
      swallowClick = false;
    };

    const onPointerDown = (e) => {
      swallowClick = false;
      if (e.button !== 0) return;
      if (e.target.closest?.('[data-crop-toolbar]')) return;

      const clickX = e.clientX;
      const clickY = e.clientY;

      const isDirectHit = (
        cropEl.contains(e.target) ||
        (imgEl && imgEl.contains(e.target)) ||
        Boolean(e.target.closest('#crop-mode-mask-group')) ||
        Boolean(e.target.closest('.resize-handle')) ||
        Boolean(e.target.closest('[id^="overlay-poly-"]'))
      );

      const targetBBox = cropEl.getBoundingClientRect();
      const isInsideBBox = (
        clickX >= targetBBox.left - 15 &&
        clickX <= targetBBox.right + 15 &&
        clickY >= targetBBox.top - 15 &&
        clickY <= targetBBox.bottom + 15
      );

      if (!isDirectHit && !isInsideBBox) {
        setActiveCropId(null);
        activeCropIdRef.current = null;
        return;
      }

      swallowClick = true;
      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;
      const cd = getCropData();
      startOffX = parseFloat(cd.offX) || 0;
      startOffY = parseFloat(cd.offY) || 0;
      pageContainer.style.cursor = 'grabbing';
      e.stopPropagation();
    };

    const onPointerMove = (e) => {
      if (!isDragging) return;
      e.stopPropagation();
      // Screen movement -> the item's own units (page zoom, page scale, rotation and flips)
      const m = cropEl.getScreenCTM?.();
      const det = m ? m.a * m.d - m.b * m.c : 0;
      if (!det) return;
      const sx = e.clientX - startX;
      const sy = e.clientY - startY;
      const { width: origW, height: origH } = getOrigBox();

      const cd = getCropData();
      cd.offX = startOffX + (((m.d * sx - m.c * sy) / det) / origW) * 100;
      cd.offY = startOffY + (((m.a * sy - m.b * sx) / det) / origH) * 100;
      updateTransform(clampPan(cd));
    };

    const onPointerUp = () => {
      if (isDragging) {
        isDragging = false;
        pageContainer.style.cursor = 'grab';
        saveCrop();
      }
    };

    const onWheel = (e) => {
      // Ctrl/Cmd/Alt + wheel still zooms the page. Everything else over the canvas zooms the image;
      // this has to run before the canvas scrolls the page (it also listens in the capture phase).
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!(canvasArea || pageContainer).contains(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      const currentScale = parseFloat(getCropData().scale) || 1;
      // Mouse wheels send big steps, trackpads many small ones: zoom by the amount scrolled
      const lines = e.deltaMode === 1 ? 16 : (e.deltaMode === 2 ? 100 : 1);
      const amount = Math.max(-100, Math.min(100, e.deltaY * lines));
      setScale(currentScale * Math.exp(-amount * 0.0008));
    };

    const onKeyDown = (e) => {
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setActiveCropId(null);
        activeCropIdRef.current = null;
      }
    };

    window.addEventListener('pointerdown', onPointerDown, { capture: true });
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp, { capture: true });
    const canvasArea = pageContainer.closest('[data-editor-canvas]');
    window.addEventListener('wheel', onWheel, { passive: false, capture: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('click', onClick, { capture: true });

    document.body.classList.add('crop-modal-active');
    if (previewReady) cropEl.setAttribute('data-cropping', 'true');
    pageContainer.style.cursor = 'grab';
    callbacks.current.drawOverlayHighlight(cropEl, 'selected');
    setCropScale(parseFloat(getCropData().scale) || 1);
    setToolbarPos(getCropToolbarPosition(canvasArea));

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('pointerdown', onPointerDown, { capture: true });
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp, { capture: true });
      window.removeEventListener('wheel', onWheel, { capture: true });
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('click', onClick, { capture: true });
      
      actionsRef.current = null;
      document.body.classList.remove('crop-modal-active');
      if (saveTimer || isDragging) saveCrop();
      pageContainer.style.cursor = '';
      cropEl.removeAttribute('data-cropping');
      reclip();
      maskGroup?.remove();
    };
  }, [activeCropId, activePageIndex]);

  if (!activeCropId) return null;

  const finish = () => {
    setActiveCropId(null);
    activeCropIdRef.current = null;
  };
  return <CropToolbar scale={cropScale} position={toolbarPos} actions={actionsRef} onDone={finish} />;
};

export default CropController;
