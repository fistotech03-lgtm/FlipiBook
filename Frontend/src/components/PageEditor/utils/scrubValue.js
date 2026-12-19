/**
 * scrubValue.js
 * Shared horizontal drag-to-change numeric value helper (Figma-style scrub).
 */

/**
 * Common horizontal scrub helper for dragging to change numbers.
 * Infinite drag: once the drag really starts (moved > 2px) the pointer is locked,
 * so movement keeps counting past the screen edge. The custom 24x24 ew-resize
 * cursor wraps around the window edges (Figma-style). Plain clicks never lock,
 * and if the lock is refused/exited it falls back to normal clientX tracking.
 */
export const handleScrubHelper = (e, initialVal, updateFn, sensitivity = 5, options = null) => {
  const sValue = parseFloat(initialVal) || 0;
  const step = options?.step ?? 1;
  const precision = options?.precision ?? null;
  const onEnd = options?.onEnd ?? null;
  const minVal = typeof options?.min === 'number' ? options.min : null;
  const maxVal = typeof options?.max === 'number' ? options.max : null;
  const usePointerLock = options?.usePointerLock !== false;
  const target = e.currentTarget;
  const startX = e.clientX;
  const virtualY = e.clientY;
  let accumulatedDelta = 0;
  let virtualX = startX;
  let virtualYPos = virtualY;
  let lastClientX = startX;
  let lockRequested = false;
  let skipNextMove = false;
  let ended = false;
  let hasMoved = false;
  let lastEmittedVal = null;
  let rafId = null;

  const clampVal = (v) => {
    let next = v;
    if (minVal !== null) next = Math.max(minVal, next);
    if (maxVal !== null) next = Math.min(maxVal, next);
    return next;
  };

  const clampDelta = (delta) => {
    let d = delta;
    if (minVal !== null) {
      const minDelta = ((minVal - sValue) / step) * sensitivity;
      if (d < minDelta) d = minDelta;
    }
    if (maxVal !== null) {
      const maxDelta = ((maxVal - sValue) / step) * sensitivity;
      if (d > maxDelta) d = maxDelta;
    }
    return d;
  };

  const computeVal = () => {
    const raw = sValue + (accumulatedDelta / sensitivity) * step;
    if (precision !== null) {
      return clampVal(parseFloat(raw.toFixed(precision)));
    }
    return clampVal(sValue + Math.round(accumulatedDelta / sensitivity) * step);
  };

  const prevBodyCursor = document.body.style.cursor;
  const prevBodyUserSelect = document.body.style.userSelect;
  document.body.classList.add('is-scrubbing');
  document.body.style.cursor = 'none';
  document.body.style.userSelect = 'none';

  // Higher specificity than panel-level `body.is-scrubbing *` rules so the native OS cursor stays hidden everywhere
  let hideCursorStyle = document.getElementById('scrub-hide-native-cursor');
  if (!hideCursorStyle) {
    hideCursorStyle = document.createElement('style');
    hideCursorStyle.id = 'scrub-hide-native-cursor';
    hideCursorStyle.textContent = 'html body.is-scrubbing, html body.is-scrubbing * { cursor: none !important; }';
    document.head.appendChild(hideCursorStyle);
  }

  if (e.pointerId !== undefined && target?.setPointerCapture) {
    try {
      target.setPointerCapture(e.pointerId);
    } catch { }
  }

  const vCursor = document.createElement('div');
  vCursor.style.position = 'fixed';
  vCursor.style.left = '0px';
  vCursor.style.top = '0px';
  vCursor.style.margin = '0px';
  vCursor.style.padding = '0px';
  vCursor.style.width = '24px';
  vCursor.style.height = '24px';
  vCursor.style.display = 'flex';
  vCursor.style.alignItems = 'center';
  vCursor.style.justifyContent = 'center';
  vCursor.style.pointerEvents = 'none';
  vCursor.style.zIndex = '999999';
  vCursor.style.willChange = 'transform';
  vCursor.style.transform = `translate3d(${startX - 12}px, ${virtualY - 12}px, 0)`;
  vCursor.style.filter = 'none';
  vCursor.style.boxShadow = 'none';
  vCursor.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M18 15L21 12L18 9M6 9L3 12L6 15M4 12H20" stroke="white" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M18 15L21 12L18 9M6 9L3 12L6 15M4 12H20" stroke="black" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
  document.body.appendChild(vCursor);

  const flushUpdate = () => {
    rafId = null;
    const newVal = computeVal();
    if (newVal !== lastEmittedVal) {
      lastEmittedVal = newVal;
      updateFn(newVal.toString());
    }
  };

  const isLocked = () => !!target && document.pointerLockElement === target;

  const requestLock = () => {
    if (!usePointerLock || lockRequested || !target?.requestPointerLock) return;
    lockRequested = true;
    try {
      const res = target.requestPointerLock();
      if (res && typeof res.catch === 'function') res.catch(() => { });
    } catch { }
  };

  const onLockChange = () => {
    if (ended) {
      // lock granted after release -> drop it; once unlocked, stop listening
      if (isLocked()) document.exitPointerLock?.();
      else document.removeEventListener('pointerlockchange', onLockChange);
      return;
    }
    // Lock gained or lost (e.g. Esc): resync and skip any synthetic movementX spike
    if (isLocked() && e.pointerId !== undefined && target?.releasePointerCapture) {
      try { target.releasePointerCapture(e.pointerId); } catch { }
    }
    lastClientX = null;
    skipNextMove = true;
  };
  if (usePointerLock) {
    document.addEventListener('pointerlockchange', onLockChange);
  }

  const onMouseMove = (moveEvent) => {
    if (skipNextMove) {
      skipNextMove = false;
      lastClientX = moveEvent.clientX;
      return;
    }
    let dx;
    if (isLocked()) {
      dx = moveEvent.movementX || 0;
      virtualX += dx;
      virtualYPos += moveEvent.movementY || 0;
      // wrap the virtual cursor around the window edges
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (virtualX < 0) virtualX += w;
      else if (virtualX > w) virtualX -= w;
      virtualYPos = Math.max(0, Math.min(h, virtualYPos));
    } else {
      dx = lastClientX === null ? 0 : moveEvent.clientX - lastClientX;
      virtualX = moveEvent.clientX;
      virtualYPos = moveEvent.clientY;
    }
    lastClientX = moveEvent.clientX;
    accumulatedDelta = clampDelta(accumulatedDelta + dx);

    if (Math.abs(dx) >= 1 || Math.abs(moveEvent.clientX - startX) > 2 || Math.abs(accumulatedDelta) >= 1) {
      hasMoved = true;
      requestLock();
    }

    vCursor.style.transform = `translate3d(${virtualX - 12}px, ${virtualYPos - 12}px, 0)`;

    if (rafId === null) {
      rafId = requestAnimationFrame(flushUpdate);
    }
  };

  const onMouseUp = (moveEvent) => {
    if (ended) return;
    ended = true;
    if (isLocked()) document.exitPointerLock?.();
    else if (!lockRequested) document.removeEventListener('pointerlockchange', onLockChange);
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      flushUpdate();
    }
    if (moveEvent?.pointerId !== undefined && target?.releasePointerCapture) {
      try { target.releasePointerCapture(moveEvent.pointerId); } catch { }
    }
    if (vCursor.parentNode) vCursor.parentNode.removeChild(vCursor);
    document.body.classList.remove('is-scrubbing');
    document.body.style.cursor = prevBodyCursor;
    document.body.style.userSelect = prevBodyUserSelect;
    window.removeEventListener('pointermove', onMouseMove);
    window.removeEventListener('pointerup', onMouseUp);
    window.removeEventListener('pointercancel', onMouseUp);
    window.removeEventListener('blur', onMouseUp);
    if (typeof onEnd === 'function') {
      onEnd(computeVal().toString(), hasMoved);
    }
  };

  window.addEventListener('pointermove', onMouseMove);
  window.addEventListener('pointerup', onMouseUp);
  window.addEventListener('pointercancel', onMouseUp);
  window.addEventListener('blur', onMouseUp);
};
