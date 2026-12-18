import React, { useRef, useState, useCallback, useEffect } from 'react';

const INTERACTIVE_SELECTOR =
  'button, a, input, select, textarea, video, audio, [data-interaction], [data-is-hotspot], .swiper-button-prev, .swiper-button-next, .swiper-pagination, .map-root-container, .embed-root-container, iframe';

/**
 * BookZoomContainer
 * Handles smooth CSS-transform zoom (up to 2x), mild double-tap/double-click zoom,
 * and bounded drag-to-pan so the zoomed flipbook never exceeds its layout container.
 */
const BookZoomContainer = ({
  zoom = 1,
  setZoom,
  maxZoom = 2,
  twoClickToZoom = false,
  isZoomEnabled = true,
  pan = { x: 0, y: 0 },
  setPan,
  width = 400,
  height = 566,
  singlePage = false,
  currentPage = 0,
  pagesCount = 0,
  offset = 0,
  className = '',
  children,
}) => {
  const wrapperRef = useRef(null);
  const [localPan, setLocalPan] = useState({ x: 0, y: 0 });
  const activePan = setPan ? pan : localPan;
  const updatePan = setPan || setLocalPan;

  const [isPanning, setIsPanning] = useState(false);
  const dragStateRef = useRef(null);
  const lastTapRef = useRef({ time: 0, x: 0, y: 0 });
  const touchStartRef = useRef(null);
  const lastDoubleTapHandledRef = useRef(0);

  const isCover = !singlePage && (typeof offset === 'number' ? offset < 0 : currentPage <= 0);
  const isBackCover =
    !singlePage &&
    (typeof offset === 'number'
      ? offset > 0
      : pagesCount > 0 && currentPage >= pagesCount - 1 && pagesCount % 2 === 0);

  const originX = isCover ? '75%' : isBackCover ? '25%' : '50%';
  const originRatioX = isCover ? 0.75 : isBackCover ? 0.25 : 0.5;

  const clampedMaxZoom = Math.min(2, Math.max(1, Number(maxZoom) || 2));
  const safeZoom = Math.max(0.5, Math.min(clampedMaxZoom, Number(zoom) || 1));

  // Find the nearest clipping layout viewport ancestor (outside .fbe-* wrappers)
  const getViewportAndParentScale = useCallback(() => {
    const el = wrapperRef.current;
    if (!el) return { viewportRect: null, parentScale: 1 };

    let parentScale = 1;
    const parentEl = el.parentElement;
    if (parentEl && parentEl.offsetWidth > 0) {
      const pRect = parentEl.getBoundingClientRect();
      const s = pRect.width / parentEl.offsetWidth;
      if (Number.isFinite(s) && s > 0.05) parentScale = s;
    }

    let cur = el.parentElement;
    let viewportRect = null;
    while (cur && cur !== document.body) {
      const cs = window.getComputedStyle(cur);
      const isFbe = cur.classList?.contains('fbe-wrapper') || cur.classList?.contains('flipbook-magazine-wrapper');
      if (!isFbe && (cs.overflow === 'hidden' || cs.overflowX === 'hidden' || cs.overflowY === 'hidden')) {
        viewportRect = cur.getBoundingClientRect();
        break;
      }
      cur = cur.parentElement;
    }

    return { viewportRect, parentScale };
  }, []);

  const clampPan = useCallback(
    (rawPan, targetZoom = safeZoom) => {
      if (targetZoom <= 1.01) return { x: 0, y: 0 };
      const { viewportRect, parentScale } = getViewportAndParentScale();
      if (!viewportRect) return rawPan;

      const visibleW = singlePage || isCover || isBackCover ? width : width * 2;
      const visibleH = height;
      const totalScale = parentScale * targetZoom;

      const scaledW = visibleW * totalScale;
      const scaledH = visibleH * totalScale;

      const maxPanScreenX = Math.max(0, (scaledW - viewportRect.width) / 2);
      const maxPanScreenY = Math.max(0, (scaledH - viewportRect.height) / 2);

      const maxPanX = maxPanScreenX / parentScale;
      const maxPanY = maxPanScreenY / parentScale;

      return {
        x: Math.max(-maxPanX, Math.min(maxPanX, rawPan.x)),
        y: Math.max(-maxPanY, Math.min(maxPanY, rawPan.y)),
      };
    },
    [safeZoom, getViewportAndParentScale, singlePage, isCover, isBackCover, width, height]
  );

  // Reset or re-clamp pan when zoom resets or layout mode changes
  useEffect(() => {
    if (safeZoom <= 1.01) {
      if (activePan.x !== 0 || activePan.y !== 0) {
        updatePan({ x: 0, y: 0 });
      }
    } else {
      const clamped = clampPan(activePan, safeZoom);
      if (Math.abs(clamped.x - activePan.x) > 0.5 || Math.abs(clamped.y - activePan.y) > 0.5) {
        updatePan(clamped);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [safeZoom, isCover, isBackCover, singlePage, width, height]);

  // Reset pan when page flips so cover/spread transitions stay centered
  const prevSpreadModeRef = useRef(`${isCover}-${isBackCover}`);
  useEffect(() => {
    const mode = `${isCover}-${isBackCover}`;
    if (prevSpreadModeRef.current !== mode) {
      prevSpreadModeRef.current = mode;
      updatePan({ x: 0, y: 0 });
    }
  }, [isCover, isBackCover, updatePan]);

  const triggerDoubleTapZoom = useCallback(
    (clientX, clientY) => {
      if (!twoClickToZoom || !setZoom) return;
      const now = Date.now();
      if (now - lastDoubleTapHandledRef.current < 240) return;
      lastDoubleTapHandledRef.current = now;

      if (safeZoom > 1.05) {
        setZoom(1);
        updatePan({ x: 0, y: 0 });
        return;
      }

      // Mild zoom on double-tap (1.5x, capped by maxZoom)
      const targetZoom = Math.min(clampedMaxZoom, 1.5);
      if (targetZoom <= 1.01) return;

      let nextPan = { x: 0, y: 0 };
      const el = wrapperRef.current;
      if (el && Number.isFinite(clientX) && Number.isFinite(clientY)) {
        const rect = el.getBoundingClientRect();
        const { parentScale } = getViewportAndParentScale();
        const originScreenX = rect.left + rect.width * originRatioX;
        const originScreenY = rect.top + rect.height * 0.5;
        const dx = clientX - originScreenX;
        const dy = clientY - originScreenY;
        const rawPan = {
          x: (-dx * (targetZoom - 1)) / parentScale,
          y: (-dy * (targetZoom - 1)) / parentScale,
        };
        nextPan = clampPan(rawPan, targetZoom);
      }

      setZoom(targetZoom);
      updatePan(nextPan);
    },
    [twoClickToZoom, setZoom, safeZoom, clampedMaxZoom, getViewportAndParentScale, originRatioX, clampPan, updatePan]
  );

  // Listen for forwarded double-tap / double-click events from live iframes (ActiveSpreadOverlay)
  useEffect(() => {
    const handleIframeDoubleTap = (e) => {
      const detail = e?.detail || {};
      const iframeEl = detail.iframeEl;
      if (iframeEl && wrapperRef.current && !wrapperRef.current.contains(iframeEl)) {
        return;
      }
      triggerDoubleTapZoom(detail.clientX, detail.clientY);
    };
    window.addEventListener('fbe-double-tap', handleIframeDoubleTap);
    return () => window.removeEventListener('fbe-double-tap', handleIframeDoubleTap);
  }, [triggerDoubleTapZoom]);

  // Listen for iframe pan events when zoomed in
  useEffect(() => {
    const handleMouseMove = (e) => {
      const d = dragStateRef.current;
      if (!d) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (!d.dragging && Math.hypot(dx, dy) < 5) return;
      d.dragging = true;
      setIsPanning(true);
      const { parentScale } = getViewportAndParentScale();
      const next = clampPan({
        x: d.startPan.x + dx / parentScale,
        y: d.startPan.y + dy / parentScale,
      });
      updatePan(next);
    };

    const handleMouseUp = () => {
      if (dragStateRef.current) {
        dragStateRef.current = null;
        setIsPanning(false);
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [clampPan, getViewportAndParentScale, updatePan]);

  const handleMouseDownCapture = (e) => {
    if (safeZoom <= 1.05 || e.button !== 0) return;
    if (e.target?.closest?.(INTERACTIVE_SELECTOR)) return;
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startPan: { ...activePan },
      dragging: false,
    };
  };

  const handleDoubleClick = (e) => {
    if (!twoClickToZoom) return;
    if (e.target?.closest?.(INTERACTIVE_SELECTOR)) return;
    e.stopPropagation();
    triggerDoubleTapZoom(e.clientX, e.clientY);
  };

  const handleTouchStart = (e) => {
    if (e.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const t = e.touches[0];
    touchStartRef.current = {
      x: t.clientX,
      y: t.clientY,
      time: Date.now(),
      moved: false,
      startPan: { ...activePan },
    };
  };

  const touchMoveHandler = useCallback(
    (e) => {
      if (e.touches.length !== 1 || !touchStartRef.current) return;
      const t = e.touches[0];
      const dx = t.clientX - touchStartRef.current.x;
      const dy = t.clientY - touchStartRef.current.y;
      if (Math.hypot(dx, dy) > 8) {
        touchStartRef.current.moved = true;
      }
      if (safeZoom > 1.05 && touchStartRef.current.moved) {
        if (e.cancelable) e.preventDefault();
        setIsPanning(true);
        const { parentScale } = getViewportAndParentScale();
        const next = clampPan({
          x: touchStartRef.current.startPan.x + dx / parentScale,
          y: touchStartRef.current.startPan.y + dy / parentScale,
        });
        updatePan(next);
      }
    },
    [safeZoom, getViewportAndParentScale, clampPan, updatePan]
  );

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    el.addEventListener('touchmove', touchMoveHandler, { passive: false });
    return () => el.removeEventListener('touchmove', touchMoveHandler);
  }, [touchMoveHandler]);

  const handleTouchEnd = (e) => {
    setIsPanning(false);
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || start.moved) return;
    if (!twoClickToZoom) return;
    if (e.target?.closest?.(INTERACTIVE_SELECTOR)) return;

    const now = Date.now();
    const dt = now - lastTapRef.current.time;
    const dist = Math.hypot(start.x - lastTapRef.current.x, start.y - lastTapRef.current.y);
    if (dt > 0 && dt < 320 && dist < 40) {
      lastTapRef.current = { time: 0, x: 0, y: 0 };
      triggerDoubleTapZoom(start.x, start.y);
    } else {
      lastTapRef.current = { time: now, x: start.x, y: start.y };
    }
  };

  const isZoomed = safeZoom > 1.02;

  return (
    <div
      ref={wrapperRef}
      className={className}
      onMouseDownCapture={handleMouseDownCapture}
      onDoubleClick={handleDoubleClick}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      style={{
        width: singlePage ? width : width * 2,
        height: height,
        transform:
          safeZoom !== 1 || activePan.x !== 0 || activePan.y !== 0
            ? `translate3d(${activePan.x}px, ${activePan.y}px, 0) scale(${safeZoom})`
            : undefined,
        transformOrigin: `${originX} 50%`,
        transition: isPanning ? 'none' : 'transform 0.3s cubic-bezier(0.25, 1, 0.5, 1)',
        cursor: isZoomed ? (isPanning ? 'grabbing' : 'grab') : undefined,
        touchAction: twoClickToZoom ? 'manipulation' : 'auto',
      }}
    >
      {children}
    </div>
  );
};

export default BookZoomContainer;
