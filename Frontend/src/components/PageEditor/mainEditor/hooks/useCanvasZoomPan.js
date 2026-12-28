import { useEffect, useCallback, useRef } from 'react';
import { PAN_LAYER_HINT, setOverlayInvZoom } from '../selectionOverlays/overlayDomUtils';

const calculateFitZoom = (containerWidth, containerHeight, baseWidth, baseHeight) => {
  const padding = window.innerWidth * 0.01;
  const arrowSpace = window.innerWidth * 0.08;

  const availWidth = Math.max(100, containerWidth - (padding * 2) - arrowSpace);
  const availHeight = Math.max(100, containerHeight - (padding * 2));

  const baseVhHeight = window.innerHeight * 0.78;
  const totalWidth = baseWidth || 210;
  const totalHeight = baseHeight || 297;

  const baseCanvasHeight = baseVhHeight;
  const baseCanvasWidth = baseCanvasHeight * (totalWidth / totalHeight);

  const scaleX = availWidth / baseCanvasWidth;
  const scaleY = availHeight / baseCanvasHeight;

  let autoZoom = Math.min(scaleX, scaleY) * 90;
  return Math.max(55, Math.min(250, Math.round(autoZoom)));
};

// Cache of how far page content sticks out past the sheet edges (in unscaled px).
const overflowCache = new WeakMap();

/**
 * Measures how far elements overflow the sheet on each side (unscaled px), e.g. a long
 * text line running off the page. Cached for 250ms so panning stays cheap.
 */
const measureContentOverflow = (sheetEl, currentScale) => {
  const none = { left: 0, right: 0, top: 0, bottom: 0 };
  if (!sheetEl?.getBoundingClientRect) return none;
  const now = performance.now();
  const cached = overflowCache.get(sheetEl);
  if (cached && now - cached.t < 250) return cached.v;

  const sheetRect = sheetEl.getBoundingClientRect();
  const svg = sheetEl.querySelector('.page-svg-container svg') || sheetEl.querySelector('svg');
  let minX = sheetRect.left, minY = sheetRect.top, maxX = sheetRect.right, maxY = sheetRect.bottom;
  if (svg) {
    for (const child of svg.children) {
      const tag = child.tagName?.toLowerCase();
      if (!child.id || tag === 'defs' || tag === 'style' || tag === 'clippath' || tag === 'mask') continue;
      if (child.getAttribute('display') === 'none' || child.style?.display === 'none') continue;
      const r = child.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      if (r.left < minX) minX = r.left;
      if (r.top < minY) minY = r.top;
      if (r.right > maxX) maxX = r.right;
      if (r.bottom > maxY) maxY = r.bottom;
    }
  }
  const sc = (sheetEl.offsetWidth && sheetRect.width / sheetEl.offsetWidth) || currentScale || 1;
  const v = {
    left: Math.max(0, (sheetRect.left - minX) / sc),
    right: Math.max(0, (maxX - sheetRect.right) / sc),
    top: Math.max(0, (sheetRect.top - minY) / sc),
    bottom: Math.max(0, (maxY - sheetRect.bottom) / sc),
  };
  overflowCache.set(sheetEl, { t: now, v });
  return v;
};

/**
 * Calculates pan boundaries so the sheet is never lost out of view, while still letting the
 * user scroll to every element - including content that overflows past the page edges.
 * Returns asymmetric limits: pan.x must stay within [minPanX, maxPanX] (same for y).
 * maxPanX / maxPanY are kept for older callers.
 */
export const computePanBounds = (containerEl, zoomContainerEl, currentScale = 1, baseW = 210, baseH = 297) => {
  const containerWidth = containerEl?.clientWidth || window.innerWidth;
  const containerHeight = containerEl?.clientHeight || window.innerHeight;

  const sheetEl = zoomContainerEl?.querySelector?.('.group\\/page') || zoomContainerEl?.firstElementChild || zoomContainerEl;
  const unscaledW = sheetEl?.offsetWidth || ((containerHeight * 0.78) * ((baseW || 210) / (baseH || 297))) || 500;
  const unscaledH = sheetEl?.offsetHeight || (containerHeight * 0.78) || 700;

  const scaledW = unscaledW * currentScale;
  const scaledH = unscaledH * currentScale;

  // At least 100px or 30% of sheet must always remain inside the viewport boundary
  const minVisibleX = Math.min(100, scaledW * 0.3);
  const minVisibleY = Math.min(100, scaledH * 0.3);

  const baseX = Math.max(0, (containerWidth / 2) + (scaledW / 2) - minVisibleX);
  const baseY = Math.max(0, (containerHeight / 2) + (scaledH / 2) - minVisibleY);

  // Extend each side by the content that overflows the sheet on that side
  const o = measureContentOverflow(sheetEl, currentScale);
  const maxPanX = baseX + o.left * currentScale;   // pan right -> reveal content left of the page
  const minPanX = -(baseX + o.right * currentScale); // pan left -> reveal content right of the page
  const maxPanY = baseY + o.top * currentScale;
  const minPanY = -(baseY + o.bottom * currentScale);

  return { maxPanX, maxPanY, minPanX, minPanY };
};

/**
 * Hook to manage smooth canvas zooming, panning, auto-fit to container,
 * mouse wheel zoom gestures, and window resize listeners.
 */
export const useCanvasZoomPan = ({
  zoom,
  setZoom,
  pan,
  setPan,
  baseWidth,
  baseHeight,
  activePageIndex,
  pagesCount = 1,
  editorContainerRef,
  zoomContainerRef,
  currentZoomRef,
  currentPanRef,
  wheelRafRef,
  lastWheelTimeRef,
  suppressClickRef
}) => {
  // Smooth wheel-zoom & smooth wheel-pan animation state
  const targetZoomRef = useRef(null);
  const zoomAnchorRef = useRef({ x: 0, y: 0 });
  const lastZoomInputRef = useRef({ at: -Infinity, tail: -Infinity });
  const panRafRef = useRef(null);
  const targetPanRef = useRef(null);
  const suppressClickTimeoutRef = useRef(null);

  // Set once the user zooms / scrolls by hand: automatic re-fits must not take over their view.
  const userAdjustedViewRef = useRef(false);

  const stopViewAnimations = useCallback(() => {
    if (wheelRafRef.current) cancelAnimationFrame(wheelRafRef.current);
    if (panRafRef.current) cancelAnimationFrame(panRafRef.current);
    wheelRafRef.current = null;
    panRafRef.current = null;
    targetZoomRef.current = null;
    targetPanRef.current = null;
  }, [wheelRafRef]);

  // Single way to set the view: DOM, refs and React state always change together. If they drift apart
  // (e.g. zoom shown on screen but not saved) the next render snaps the page to an old position/size.
  const applyView = useCallback((nextZoom, nextPan, transition = 'none') => {
    stopViewAnimations();
    const scale = nextZoom / 100;
    const el = zoomContainerRef.current;
    let p = nextPan;
    if (el && editorContainerRef.current) {
      const b = computePanBounds(editorContainerRef.current, el, scale, baseWidth, baseHeight);
      p = {
        x: Math.min(Math.max(nextPan.x, b.minPanX), b.maxPanX),
        y: Math.min(Math.max(nextPan.y, b.minPanY), b.maxPanY),
      };
    }
    currentZoomRef.current = nextZoom;
    currentPanRef.current = p;
    if (el) {
      el.style.willChange = 'auto';
      el.style.transition = transition;
      el.style.transform = `translate(${p.x}px, ${p.y}px) scale(${scale})`;
      setOverlayInvZoom(el, scale);
    }
    window.dispatchEvent(new CustomEvent('editor-pan-update', { detail: { ...p, zoom: nextZoom } }));
    setZoom(nextZoom);
    setPan(p);
  }, [stopViewAnimations, zoomContainerRef, editorContainerRef, baseWidth, baseHeight, currentZoomRef, currentPanRef, setZoom, setPan]);

  // Zoom around the centre of the visible area, so the part being looked at stays in view
  const zoomByStep = (nextZoom) => {
    const ratio = nextZoom / (currentZoomRef.current || 100);
    const p = currentPanRef.current || { x: 0, y: 0 };
    userAdjustedViewRef.current = true;
    applyView(nextZoom, { x: p.x * ratio, y: p.y * ratio }, 'transform 0.15s ease-out, --fbe-inv-zoom 0.15s ease-out');
  };

  const handleZoomIn = () => zoomByStep(Math.min(Math.round((currentZoomRef.current || 100) * 1.15), 20000));
  const handleZoomOut = () => zoomByStep(Math.max(Math.round((currentZoomRef.current || 100) / 1.15), 10));

  // Fit the page and centre it
  const handleAutoFitZoom = useCallback(() => {
    const rect = editorContainerRef.current?.getBoundingClientRect();
    if (!rect || rect.width < 300 || rect.height < 200) return; // still laying out: retried below / on resize
    applyView(calculateFitZoom(rect.width, rect.height, baseWidth, baseHeight), { x: 0, y: 0 });
  }, [baseWidth, baseHeight, editorContainerRef, applyView]);

  const handleResetZoom = () => {
    userAdjustedViewRef.current = false;
    handleAutoFitZoom();
  };

  // Auto-fit zoom on mount and dimension/page change (delayed passes only while the user hasn't zoomed)
  useEffect(() => {
    userAdjustedViewRef.current = false;
    const fitIfUntouched = () => {
      const p = currentPanRef.current;
      if (!userAdjustedViewRef.current && !p?.x && !p?.y) handleAutoFitZoom();
    };
    handleAutoFitZoom();
    const timers = [100, 350, 700].map((ms) => setTimeout(fitIfUntouched, ms));
    return () => timers.forEach(clearTimeout);
  }, [activePageIndex, pagesCount, baseWidth, baseHeight, handleAutoFitZoom, currentPanRef]);

  // Sync pan & zoom tracking refs
  // (skipped while a wheel-zoom animation runs: the refs are the live source of truth
  //  then, and syncing from a lagging render would snap the canvas backwards)
  useEffect(() => {
    if (wheelRafRef.current || panRafRef.current) return;
    currentPanRef.current = pan;
  }, [pan, currentPanRef, wheelRafRef]);

  useEffect(() => {
    if (wheelRafRef.current || panRafRef.current) return;
    currentZoomRef.current = zoom;
  }, [zoom, currentZoomRef, wheelRafRef]);

  // Maintain fit on window/container resize
  useEffect(() => {
    if (!editorContainerRef.current) return;
    const observer = new ResizeObserver(() => {
      if (wheelRafRef.current || panRafRef.current) return; // never interrupt a running zoom / scroll
      const p = currentPanRef.current || { x: 0, y: 0 };
      // Side panels opening/closing also resize the canvas: keep the user's own zoom & position
      if (userAdjustedViewRef.current || p.x || p.y) applyView(currentZoomRef.current || 100, p);
      else handleAutoFitZoom();
    });
    observer.observe(editorContainerRef.current);
    return () => observer.disconnect();
  }, [handleAutoFitZoom, applyView, editorContainerRef, currentPanRef, currentZoomRef, wheelRafRef]);

  // Mouse wheel zoom gesture listener
  useEffect(() => {
    const el = editorContainerRef.current;
    if (!el) return;
    const isIgnoredTarget = (target) => Boolean(target?.closest?.('.editor-ss-overlay, input, textarea, select, .flipbook-text-scrollbar, [contenteditable="true"], [data-scrollable="true"], [data-modal], [data-modal="true"], .custom-scrollbar, [role="dialog"], .overflow-y-auto, .overflow-auto, .modal-scroll-container'));
    // Text boxes on the page keep the plain wheel (to scroll their text), but zooming must work over
    // them too, also while they are scrollable or being edited
    const isPageText = (target) => Boolean(target?.closest?.('.page-svg-container foreignObject[data-type="text"], .page-svg-container foreignObject[data-sizing-mode]'));
    const isZoomIgnoredTarget = (target) => isIgnoredTarget(target) && !isPageText(target);

    const suppressClicks = () => {
      lastWheelTimeRef.current = Date.now();
      suppressClickRef.current = true;
      if (suppressClickTimeoutRef.current) clearTimeout(suppressClickTimeoutRef.current);
      suppressClickTimeoutRef.current = setTimeout(() => { suppressClickRef.current = false; }, 200);
    };

    // Smoothly zoom to `target` (percent), keeping the point under the cursor fixed
    const animateZoomTo = (target, clientX, clientY) => {
      const containerEl = zoomContainerRef.current;
      if (!containerEl) return;
      userAdjustedViewRef.current = true;
      targetZoomRef.current = Math.min(Math.max(target, 10), 20000);
      zoomAnchorRef.current = { x: clientX, y: clientY };
      containerEl.style.transition = 'none';

      // A scroll glide must not keep moving the page while it is being zoomed
      if (panRafRef.current) cancelAnimationFrame(panRafRef.current);
      panRafRef.current = null;
      targetPanRef.current = null;

      if (wheelRafRef.current) return; // animation already running

      const step = () => {
        const target = targetZoomRef.current;
        const currentZoom = currentZoomRef.current || 100;
        const currentPan = currentPanRef.current || { x: 0, y: 0 };

        const diff = target - currentZoom;
        const done = Math.abs(diff) < 0.02;
        const nextZoom = done ? target : currentZoom + diff * 0.22;

        // Keep the point under the cursor fixed while scaling
        const editorRect = el.getBoundingClientRect();
        const centerX = editorRect.left + editorRect.width / 2 + currentPan.x;
        const centerY = editorRect.top + editorRect.height / 2 + currentPan.y;
        const ratio = nextZoom / currentZoom;
        const rawNextX = currentPan.x + (zoomAnchorRef.current.x - centerX) * (1 - ratio);
        const rawNextY = currentPan.y + (zoomAnchorRef.current.y - centerY) * (1 - ratio);

        const { maxPanX, maxPanY, minPanX, minPanY } = computePanBounds(el, zoomContainerRef.current, nextZoom / 100, baseWidth, baseHeight);
        const clampedX = Math.min(Math.max(rawNextX, minPanX), maxPanX);
        const clampedY = Math.min(Math.max(rawNextY, minPanY), maxPanY);
        const nextPan = { x: clampedX, y: clampedY };

        currentZoomRef.current = nextZoom;
        currentPanRef.current = nextPan;
        if (zoomContainerRef.current) {
          zoomContainerRef.current.style.transform = `translate(${clampedX}px, ${clampedY}px) scale(${nextZoom / 100})`;
          setOverlayInvZoom(zoomContainerRef.current, nextZoom / 100);
        }
        window.dispatchEvent(new CustomEvent('editor-pan-update', { detail: { ...nextPan, zoom: nextZoom } }));

        // Commit to React only when the animation settles. Committing every frame re-rendered the
        // whole editor and redrew every overlay per frame (visible glitching). The selection box /
        // handles stay constant-size mid-zoom through the --fbe-inv-zoom CSS variable instead.
        if (done) {
          // unrounded so zoom & pan stay consistent (display rounds)
          wheelRafRef.current = null;
          targetZoomRef.current = null;
          setZoom(nextZoom);
          setPan(nextPan);
          return;
        }
        wheelRafRef.current = requestAnimationFrame(step);
      };
      // No will-change while zooming: it makes the browser stretch a cached bitmap (blurry until
      // it re-rasterises). Without it, content is re-rendered crisp at every zoom step.
      if (zoomContainerRef.current) zoomContainerRef.current.style.willChange = 'auto';
      wheelRafRef.current = requestAnimationFrame(step);
    };

    const handleWheel = (e) => {
      const isZoomGesture = e.ctrlKey || e.metaKey || e.altKey;
      if (isZoomGesture ? isZoomIgnoredTarget(e.target) : isIgnoredTarget(e.target)) return;
      if (window.__isAdjustingShapeImage && !isZoomGesture) return;

      if (isZoomGesture) {
        e.preventDefault();
        e.stopPropagation();

        suppressClicks();

        // Normalize delta (line/page modes) and convert to a continuous zoom factor
        let delta = e.deltaY;
        if (e.deltaMode === 1) delta *= 16;
        else if (e.deltaMode === 2) delta *= 100;
        delta = Math.max(-100, Math.min(100, delta));

        lastZoomInputRef.current = { at: performance.now(), tail: performance.now() };
        // Accumulate on the animation target so rapid wheel ticks stack smoothly
        animateZoomTo((targetZoomRef.current ?? (currentZoomRef.current || 100)) * Math.exp(-delta * 0.0035), e.clientX, e.clientY);
      } else {
        // Standard Scroll:
        // - Normal scroll: sheet moves top and bottom
        // - Shift + scroll: sheet moves left and right
        e.preventDefault();
        e.stopPropagation();

        suppressClicks();

        const containerEl = zoomContainerRef.current;
        if (!containerEl) return;

        // Leftover trackpad momentum after a zoom (Safari keeps sending it once Cmd/Ctrl or the pinch
        // is released) is not a scroll: panning with it would throw the page out of view.
        const now = performance.now();
        const zoomInput = lastZoomInputRef.current;
        if (now - zoomInput.tail < 120 && now - zoomInput.at < 1000) {
          zoomInput.tail = now;
          return;
        }
        userAdjustedViewRef.current = true;

        // Cancel any running wheel-zoom animation so it doesn't fight pan (its zoom is saved with the
        // pan when the glide ends)
        if (wheelRafRef.current) {
          cancelAnimationFrame(wheelRafRef.current);
          wheelRafRef.current = null;
          targetZoomRef.current = null;
        }

        let multiplier = 1;
        if (e.deltaMode === 1) multiplier = 16;
        else if (e.deltaMode === 2) multiplier = 100;

        let dx = 0;
        let dy = 0;

        if (e.shiftKey) {
          // Shift + scroll -> Move sheet left and right
          const rawDelta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
          dx = rawDelta * multiplier;
          dy = 0;
        } else {
          // Normal scroll -> Move sheet top and bottom (and trackpad horizontal if deltaX present)
          dx = e.deltaX * multiplier;
          dy = e.deltaY * multiplier;
        }

        const currentP = currentPanRef.current || { x: 0, y: 0 };
        const currentZ = currentZoomRef.current || 100;
        const currentScale = currentZ / 100;

        const { maxPanX, maxPanY, minPanX, minPanY } = computePanBounds(el, containerEl, currentScale, baseWidth, baseHeight);

        // Accumulate displacement on targetPan so rapid wheel ticks stack smoothly with natural momentum
        const baseTargetX = targetPanRef.current ? targetPanRef.current.x : currentP.x;
        const baseTargetY = targetPanRef.current ? targetPanRef.current.y : currentP.y;

        const nextTargetX = Math.min(Math.max(baseTargetX - dx, minPanX), maxPanX);
        const nextTargetY = Math.min(Math.max(baseTargetY - dy, minPanY), maxPanY);

        targetPanRef.current = { x: nextTargetX, y: nextTargetY };

        if (panRafRef.current) return; // animation already gliding smoothly

        // GPU layer for the whole glide (CanvasViewport drops it ~150ms after the final pan commit)
        containerEl.style.willChange = PAN_LAYER_HINT;

        const panStep = () => {
          if (!targetPanRef.current) {
            panRafRef.current = null;
            return;
          }
          const target = targetPanRef.current;
          const curr = currentPanRef.current || { x: 0, y: 0 };
          const diffX = target.x - curr.x;
          const diffY = target.y - curr.y;

          const doneX = Math.abs(diffX) < 0.25;
          const doneY = Math.abs(diffY) < 0.25;

          // Smooth exponential ease-out interpolation
          const stepX = doneX ? target.x : curr.x + diffX * 0.28;
          const stepY = doneY ? target.y : curr.y + diffY * 0.28;

          const currZ = currentZoomRef.current || 100;
          const scale = currZ / 100;

          const nextP = { x: stepX, y: stepY };
          currentPanRef.current = nextP;

          if (zoomContainerRef.current) {
            zoomContainerRef.current.style.transition = 'none';
            zoomContainerRef.current.style.transform = `translate(${stepX}px, ${stepY}px) scale(${scale})`;
            setOverlayInvZoom(zoomContainerRef.current, scale);
          }
          window.dispatchEvent(new CustomEvent('editor-pan-update', { detail: nextP }));

          // Commit React state only when the glide settles: a setPan every frame re-rendered the whole
          // canvas (all page HTML) ~60×/s, which made scrolling stutter. The DOM transform above
          // already moves the sheet each frame.
          if (doneX && doneY) {
            panRafRef.current = null;
            targetPanRef.current = null;
            setZoom(currZ);
            setPan(nextP);
            releasePanLayer();
            return;
          }

          panRafRef.current = requestAnimationFrame(panStep);
        };

        panRafRef.current = requestAnimationFrame(panStep);
      }
    };

    // Always drop the pan layer after a glide. CanvasViewport's effect only runs when pan actually
    // changed, so scrolling against a pan limit would otherwise leave the page as a blurry bitmap.
    const releasePanLayer = () => {
      setTimeout(() => {
        if (!panRafRef.current && zoomContainerRef.current) zoomContainerRef.current.style.willChange = 'auto';
      }, 150);
    };

    const handleMouseDown = () => {
      // If user starts clicking or dragging with hand/spacebar, freeze any active zoom / glide and keep
      // the view exactly where it stopped (state is otherwise only saved when the animation ends)
      if (!panRafRef.current && !wheelRafRef.current) return;
      stopViewAnimations();
      setZoom(currentZoomRef.current || 100);
      if (currentPanRef.current) setPan({ ...currentPanRef.current });
      releasePanLayer();
    };

    // Safari sends trackpad pinches as gesture events (other browsers send ctrl + wheel)
    let pinchStartZoom = null;
    const handleGesture = (e) => {
      e.preventDefault();
      if (e.type === 'gesturestart') {
        pinchStartZoom = isZoomIgnoredTarget(e.target) ? null : (currentZoomRef.current || 100);
      }
      if (pinchStartZoom === null) return;
      suppressClicks();
      lastZoomInputRef.current = { at: performance.now(), tail: performance.now() };
      if (e.type === 'gesturechange' && e.scale > 0) animateZoomTo(pinchStartZoom * e.scale, e.clientX, e.clientY);
      if (e.type === 'gestureend') pinchStartZoom = null;
    };
    const gestureEvents = ['gesturestart', 'gesturechange', 'gestureend'];

    // Popups (colour pickers etc.) put an invisible full-screen click-catcher over the canvas
    // to close on outside click. It swallows wheel events, so scroll / shift+scroll / zoom stop
    // working while a picker is open. Forward wheel events that land on such a transparent
    // layer (and are over the canvas) to the canvas handler. Real modals (tinted/blurred
    // backdrops) are not affected.
    const isTransparentClickCatcher = (node) => {
      if (!node || node === document.body || node === document.documentElement || el.contains(node)) return false;
      const cs = window.getComputedStyle(node);
      if (cs.position !== 'fixed') return false;
      const r = node.getBoundingClientRect();
      if (r.width < window.innerWidth * 0.9 || r.height < window.innerHeight * 0.9) return false;
      const bg = cs.backgroundColor || '';
      const transparentBg = bg === 'transparent' || /rgba?\([^)]*,\s*0(?:\.0+)?\s*\)$/.test(bg);
      const noBlur = !cs.backdropFilter || cs.backdropFilter === 'none';
      return transparentBg && noBlur && (cs.backgroundImage === 'none' || !cs.backgroundImage);
    };
    const handleWindowWheel = (e) => {
      if (el.contains(e.target)) return; // the canvas handles its own events
      const r = el.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
      if (!isTransparentClickCatcher(e.target)) return;
      handleWheel(e);
    };

    el.addEventListener('wheel', handleWheel, { passive: false, capture: true });
    el.addEventListener('mousedown', handleMouseDown, { capture: true });
    window.addEventListener('wheel', handleWindowWheel, { passive: false });
    gestureEvents.forEach((n) => el.addEventListener(n, handleGesture, { passive: false }));
    return () => {
      el.removeEventListener('wheel', handleWheel, { capture: true });
      el.removeEventListener('mousedown', handleMouseDown, { capture: true });
      window.removeEventListener('wheel', handleWindowWheel);
      gestureEvents.forEach((n) => el.removeEventListener(n, handleGesture));
    };
  }, [currentPanRef, currentZoomRef, editorContainerRef, lastWheelTimeRef, baseWidth, baseHeight, setPan, setZoom, stopViewAnimations, suppressClickRef, wheelRafRef, zoomContainerRef]);

  // Cancel any running wheel-zoom or pan animation on unmount
  useEffect(() => () => {
    if (wheelRafRef.current) cancelAnimationFrame(wheelRafRef.current);
    if (panRafRef.current) cancelAnimationFrame(panRafRef.current);
    if (suppressClickTimeoutRef.current) clearTimeout(suppressClickTimeoutRef.current);
    wheelRafRef.current = null;
    panRafRef.current = null;
    targetPanRef.current = null;
  }, [wheelRafRef]);

  return {
    handleZoomIn,
    handleZoomOut,
    handleAutoFitZoom,
    handleResetZoom
  };
};
