import { getVisualBBox } from './geometryUtils';

/**
 * Computes an element's axis-aligned bounding box projected into the SVG coordinate space.
 * Pass an optional per-operation WeakMap `cacheMap` to avoid repeated CTM lookups within one pass
 * without retaining stale entries across zooms, scrolls, or layout changes.
 */
export const getBoxInSvg = (el, svg, cachedSvgInvCtm = null, cacheMap = null) => {
  if (!el || typeof el.getBBox !== 'function' || !svg) return null;
  const cached = cacheMap?.get(el);
  if (cached !== undefined) return cached;

  let bbox = null;
  try {
    bbox = getVisualBBox(el);
  } catch {
    /* fallback */
  }
  if (!bbox || (bbox.width === 0 && bbox.height === 0)) {
    try {
      bbox = el.getBBox();
    } catch {
      /* fallback */
    }
  }
  if (!bbox || (bbox.width === 0 && bbox.height === 0)) return null;

  try {
    const elCtm = el.getScreenCTM();
    if (!elCtm) return null;
    const inv = cachedSvgInvCtm || svg.getScreenCTM()?.inverse();
    if (!inv) return null;

    const m = inv.multiply(elCtm);
    const pts = [
      { x: bbox.x, y: bbox.y },
      { x: bbox.x + bbox.width, y: bbox.y },
      { x: bbox.x + bbox.width, y: bbox.y + bbox.height },
      { x: bbox.x, y: bbox.y + bbox.height }
    ];

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of pts) {
      const tx = m.a * p.x + m.c * p.y + m.e;
      const ty = m.b * p.x + m.d * p.y + m.f;
      if (tx < minX) minX = tx;
      if (tx > maxX) maxX = tx;
      if (ty < minY) minY = ty;
      if (ty > maxY) maxY = ty;
    }

    const result = {
      left: minX,
      right: maxX,
      top: minY,
      bottom: maxY,
      width: maxX - minX,
      height: maxY - minY,
      centerX: (minX + maxX) / 2,
      centerY: (minY + maxY) / 2
    };
    cacheMap?.set(el, result);
    return result;
  } catch {
    return null;
  }
};

/**
 * Caches alignment candidate boxes, page boundaries, and screen scale factor on drag start.
 */
export const initSmartGuides = (dragState) => {
  if (!dragState || !dragState.svgElement || !dragState.element) return;
  const svg = dragState.svgElement;
  const target = dragState.element;

  // Page / Canvas bounds in SVG user units (preserving non-zero viewBox x/y)
  const viewBox = svg.viewBox?.baseVal;
  const pageX = (viewBox && viewBox.width > 0) ? viewBox.x : 0;
  const pageY = (viewBox && viewBox.height > 0) ? viewBox.y : 0;
  const pageW = (viewBox && viewBox.width > 0) ? viewBox.width : (parseFloat(svg.getAttribute('width')) || 595.28);
  const pageH = (viewBox && viewBox.height > 0) ? viewBox.height : (parseFloat(svg.getAttribute('height')) || 841.89);

  // Physical screen scale factor (screen pixels per canvas unit) & inverted CTM
  let scaleFactor = 1;
  let svgInvCtm = null;
  try {
    const svgCtm = svg.getScreenCTM();
    if (svgCtm) {
      if (svgCtm.a || svgCtm.b) scaleFactor = Math.hypot(svgCtm.a, svgCtm.b) || 1;
      svgInvCtm = svgCtm.inverse();
    }
  } catch {
    /* fallback */
  }

  const boxCache = new WeakMap();

  // Initial box of the dragged element in SVG space.
  // Multi-selection drags as ONE unit: use the union of all dragged items, so the X,Y badge and
  // snapping refer to the whole selection (not just the first selected element).
  let targetBox = getBoxInSvg(target, svg, svgInvCtm, boxCache);
  if (dragState.multiDragItems && dragState.multiDragItems.length > 1) {
    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
    dragState.multiDragItems.forEach(item => {
      const bx = getBoxInSvg(item.element, svg, svgInvCtm, boxCache);
      if (!bx) return;
      if (bx.left < l) l = bx.left;
      if (bx.right > r) r = bx.right;
      if (bx.top < t) t = bx.top;
      if (bx.bottom > b) b = bx.bottom;
    });
    if (l !== Infinity) {
      targetBox = {
        left: l, right: r, top: t, bottom: b,
        width: r - l, height: b - t,
        centerX: (l + r) / 2, centerY: (t + b) / 2
      };
    }
  }
  // A shape that is just being drawn is still 0 × 0: it has no box yet, but it needs the guides
  if (!targetBox && !dragState.isDrawing) return;

  // Collect IDs to exclude (target, children, multi-selected elements)
  const excludedIds = new Set();
  excludedIds.add(target.id);
  target.querySelectorAll('[id]').forEach(c => excludedIds.add(c.id));
  if (dragState.multiDragItems) {
    dragState.multiDragItems.forEach(item => {
      excludedIds.add(item.element.id);
      item.element.querySelectorAll('[id]').forEach(c => excludedIds.add(c.id));
    });
  }

  // Collect candidate elements on this canvas:
  // Only check top-level frames/elements or direct children (skip tspans, defs, overlays, sub-paths)
  const candidates = [];
  // Moves query a sorted index (O(log n)), so more candidates no longer slow dragging down
  const MAX_CANDIDATES = 200;

  // Prioritize direct siblings and top-level container children (avoid deep vector scanning)
  const candidateElements = [];
  const parentContainer = target.parentElement || svg;
  
  if (parentContainer && parentContainer.children) {
    for (const child of parentContainer.children) {
      if (child.id && child !== target && !excludedIds.has(child.id)) {
        candidateElements.push(child);
      }
    }
  }
  if (parentContainer !== svg && svg.children) {
    for (const child of svg.children) {
      if (child.id && child !== parentContainer && !excludedIds.has(child.id)) {
        candidateElements.push(child);
      }
    }
  }

  // Fallback: if very few candidates, query top-level shapes/groups only
  if (candidateElements.length < 5) {
    const topShapes = svg.querySelectorAll(':scope > g[id], :scope > rect[id], :scope > circle[id], :scope > text[id], :scope > path[id]');
    for (const el of topShapes) {
      if (!candidateElements.includes(el) && !excludedIds.has(el.id)) {
        candidateElements.push(el);
      }
    }
  }

  for (let i = 0; i < candidateElements.length && candidates.length < MAX_CANDIDATES; i++) {
    const el = candidateElements[i];
    const tag = el.tagName?.toLowerCase();
    if (tag === 'tspan' || tag === 'textpath' || tag === 'defs') continue;

    const name = el.getAttribute('data-name') || '';
    const type = el.getAttribute('data-type') || '';
    if (name === 'Overlay' || name === 'Document Shield' || type === 'background' || type === 'shield') continue;
    if (el.classList?.contains('svg-shape-stroke-overlay') || el.classList?.contains('video-damage-rect')) continue;
    if (el.getAttribute('data-hidden') === 'true' || el.style.visibility === 'hidden' || el.style.display === 'none') continue;
    if (el.getAttribute('pointer-events') === 'none' || el.style.pointerEvents === 'none') continue;

    const box = getBoxInSvg(el, svg, svgInvCtm, boxCache);
    if (box && box.width > 0 && box.height > 0) {
      candidates.push({ id: el.id, ...box });
    }
  }

  dragState.smartGuidesData = {
    pageX,
    pageY,
    pageW,
    pageH,
    scaleFactor,
    targetInitialBox: targetBox,
    candidates,
    snapIndex: buildSnapIndex(candidates, pageW, pageH, pageX, pageY)
  };
};

/**
 * Adds reset original elements into smart-guide snap candidates after Alt+drag duplication.
 */
export const includeSmartGuideOriginals = (dragState, originalElements) => {
  if (!dragState?.smartGuidesData || !dragState.svgElement || !Array.isArray(originalElements) || originalElements.length === 0) return;
  const svg = dragState.svgElement;
  let svgInvCtm = null;
  try {
    const svgCtm = svg.getScreenCTM();
    if (svgCtm) svgInvCtm = svgCtm.inverse();
  } catch {
    /* fallback */
  }
  const { pageX = 0, pageY = 0, pageW, pageH, candidates } = dragState.smartGuidesData;
  const existingIds = new Set(candidates.map(c => c.id));
  let added = false;
  for (const el of originalElements) {
    if (!el || !el.id || existingIds.has(el.id)) continue;
    const box = getBoxInSvg(el, svg, svgInvCtm);
    if (box && box.width > 0 && box.height > 0) {
      candidates.push({ id: el.id, ...box });
      existingIds.add(el.id);
      added = true;
    }
  }
  if (added) {
    dragState.smartGuidesData.snapIndex = buildSnapIndex(candidates, pageW, pageH, pageX, pageY);
  }
};

// ── Sorted snap-line index ──────────────────────────────────────────────────
// Every candidate contributes 3 X lines (left / centre / right) and 3 Y lines. Sorting them once
// at drag start turns each pointermove query from O(candidates x 9) into a binary search plus
// the few lines inside the threshold window.

const buildSnapIndex = (candidates, pageW, pageH, pageX = 0, pageY = 0) => {
  const xs = [
    { v: pageX, page: true, cand: null },
    { v: pageX + pageW / 2, page: true, cand: null },
    { v: pageX + pageW, page: true, cand: null },
  ];
  const ys = [
    { v: pageY, page: true, cand: null },
    { v: pageY + pageH / 2, page: true, cand: null },
    { v: pageY + pageH, page: true, cand: null },
  ];
  for (const cand of candidates) {
    xs.push({ v: cand.left, page: false, cand }, { v: cand.centerX, page: false, cand }, { v: cand.right, page: false, cand });
    ys.push({ v: cand.top, page: false, cand }, { v: cand.centerY, page: false, cand }, { v: cand.bottom, page: false, cand });
  }
  xs.sort((a, b) => a.v - b.v);
  ys.sort((a, b) => a.v - b.v);
  return { xs, ys };
};

/** First index whose value is >= target (classic lower bound). */
const lowerBound = (arr, target) => {
  let lo = 0, hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid].v < target) lo = mid + 1; else hi = mid;
  }
  return lo;
};

/** Smallest signed (value - line) within threshold over the given values, or Infinity. */
const bestSnapDiff = (lines, values, threshold) => {
  let best = Infinity;
  for (const val of values) {
    for (let i = lowerBound(lines, val - threshold); i < lines.length && lines[i].v <= val + threshold; i++) {
      const diff = val - lines[i].v;
      if (Math.abs(diff) < Math.abs(best)) best = diff;
    }
  }
  return best;
};

/** All lines strictly within eps of val. */
const linesNear = (lines, val, eps) => {
  const out = [];
  for (let i = lowerBound(lines, val - eps); i < lines.length && lines[i].v < val + eps; i++) {
    if (Math.abs(val - lines[i].v) < eps) out.push(lines[i]);
  }
  return out;
};

/**
 * Calculates smart snapping against page boundaries and candidate elements.
 * Returns snapped translations, active guide lines, and coordinate badge data.
 */
export const computeSmartGuides = ({
  dragState,
  rawDx,
  rawDy,
  zoomScale = 1,
  disabled = false
}) => {
  if (disabled || !dragState?.smartGuidesData) {
    return {
      snappedDx: rawDx,
      snappedDy: rawDy,
      guides: [],
      badge: null
    };
  }

  const { pageX = 0, pageY = 0, pageW, pageH, scaleFactor = 1, targetInitialBox, candidates } = dragState.smartGuidesData;
  const snapIndex = dragState.smartGuidesData.snapIndex || buildSnapIndex(candidates || [], pageW, pageH, pageX, pageY);
  if (!dragState.smartGuidesData.snapIndex) dragState.smartGuidesData.snapIndex = snapIndex;

  // Proposed dragged box before snapping
  let curLeft = targetInitialBox.left + rawDx;
  let curRight = targetInitialBox.right + rawDx;
  let curTop = targetInitialBox.top + rawDy;
  let curBottom = targetInitialBox.bottom + rawDy;
  let curCenterX = (curLeft + curRight) / 2;
  let curCenterY = (curTop + curBottom) / 2;

  // Snap threshold in canvas units (normalized to exactly 5 screen pixels)
  const threshold = 5 / (scaleFactor || 1);

  let snappedDx = rawDx;
  let snappedDy = rawDy;

  // ── 1. Horizontal Snapping (X Axis): page bounds/centre + candidate edges/centres ──
  const bestDiffX = bestSnapDiff(snapIndex.xs, [curLeft, curCenterX, curRight], threshold);
  if (Math.abs(bestDiffX) <= threshold) {
    snappedDx = rawDx - bestDiffX;
    curLeft -= bestDiffX;
    curRight -= bestDiffX;
    curCenterX -= bestDiffX;
  }

  // ── 2. Vertical Snapping (Y Axis) ──
  const bestDiffY = bestSnapDiff(snapIndex.ys, [curTop, curCenterY, curBottom], threshold);
  if (Math.abs(bestDiffY) <= threshold) {
    snappedDy = rawDy - bestDiffY;
    curTop -= bestDiffY;
    curBottom -= bestDiffY;
    curCenterY -= bestDiffY;
  }

  // ── 3. Build Active Guide Line Coordinates ──
  const guides = [];
  const alignEpsilon = 1.5 / (scaleFactor || 1);
  const overhang = 20 / (scaleFactor || 1);

  // Vertical guidelines (X Alignment) - Exactly 1 line per aligned dragged axis
  for (const axisVal of [curLeft, curCenterX, curRight]) {
    const near = linesNear(snapIndex.xs, axisVal, alignEpsilon);
    if (near.length === 0) continue;
    let guideX = near[0].v;
    let bestDist = Math.abs(axisVal - guideX);
    let minY = curTop - overhang;
    let maxY = curBottom + overhang;
    let isPageSnap = false;
    for (const line of near) {
      const dist = Math.abs(axisVal - line.v);
      if (line.page) {
        isPageSnap = true;
        guideX = line.v;
      } else {
        if (!isPageSnap && dist < bestDist) {
          bestDist = dist;
          guideX = line.v;
        }
        minY = Math.min(minY, line.cand.top - overhang);
        maxY = Math.max(maxY, line.cand.bottom + overhang);
      }
    }
    if (isPageSnap) {
      minY = pageY;
      maxY = pageY + pageH;
    }
    guides.push({ type: 'v', x1: guideX, y1: minY, x2: guideX, y2: maxY });
  }

  // Horizontal guidelines (Y Alignment) - Exactly 1 line per aligned dragged axis
  for (const axisVal of [curTop, curCenterY, curBottom]) {
    const near = linesNear(snapIndex.ys, axisVal, alignEpsilon);
    if (near.length === 0) continue;
    let guideY = near[0].v;
    let bestDist = Math.abs(axisVal - guideY);
    let minX = curLeft - overhang;
    let maxX = curRight + overhang;
    let isPageSnap = false;
    for (const line of near) {
      const dist = Math.abs(axisVal - line.v);
      if (line.page) {
        isPageSnap = true;
        guideY = line.v;
      } else {
        if (!isPageSnap && dist < bestDist) {
          bestDist = dist;
          guideY = line.v;
        }
        minX = Math.min(minX, line.cand.left - overhang);
        maxX = Math.max(maxX, line.cand.right + overhang);
      }
    }
    if (isPageSnap) {
      minX = pageX;
      maxX = pageX + pageW;
    }
    guides.push({ type: 'h', x1: minX, y1: guideY, x2: maxX, y2: guideY });
  }

  return {
    snappedDx,
    snappedDy,
    guides,
    badge: {
      x: curLeft,
      y: curTop,
      width: targetInitialBox.width,
      height: targetInitialBox.height
    }
  };
};

/**
 * Calculates smart snapping for resize handles against page boundaries and candidate elements.
 * Returns snapped currentPoint in parent coordinate space.
 */
export const computeResizeSmartGuides = ({
  resizeState,
  currentPoint,
  parentCTM,
  dir,
  zoomScale = 1,
  disabled = false
}) => {
  if (disabled || !resizeState?.smartGuidesData || !currentPoint || !parentCTM) {
    return { snappedPoint: currentPoint };
  }

  const { pageX = 0, pageY = 0, pageW, pageH, scaleFactor = 1, candidates } = resizeState.smartGuidesData;
  const svg = resizeState.svgElement || resizeState.svg;
  if (!svg) {
    return { snappedPoint: currentPoint };
  }

  const threshold = 5 / (scaleFactor || 1);

  // Convert currentPoint (in parent coordinate space) to SVG root space
  let svgPoint = { x: currentPoint.x, y: currentPoint.y };
  let svgCtm = null;
  let parentToSvg = null;
  let svgToParent = null;

  try {
    svgCtm = svg.getScreenCTM();
    if (svgCtm && parentCTM) {
      parentToSvg = svgCtm.inverse().multiply(parentCTM);
      svgToParent = parentCTM.inverse().multiply(svgCtm);
      const pt = svg.createSVGPoint();
      pt.x = currentPoint.x;
      pt.y = currentPoint.y;
      const transformed = pt.matrixTransform(parentToSvg);
      svgPoint = { x: transformed.x, y: transformed.y };
    }
  } catch {
    /* fallback to raw currentPoint */
  }

  const snapIndex = resizeState.smartGuidesData.snapIndex || buildSnapIndex(candidates || [], pageW, pageH);
  if (!resizeState.smartGuidesData.snapIndex) resizeState.smartGuidesData.snapIndex = snapIndex;

  const movesX = dir && (dir.includes('e') || dir.includes('w'));
  const movesY = dir && (dir.includes('s') || dir.includes('n'));

  let snappedSvgX = svgPoint.x;
  let snappedSvgY = svgPoint.y;

  // 1. Horizontal Snapping (X Axis) via O(log n) binary search
  if (movesX) {
    const bestDiffX = bestSnapDiff(snapIndex.xs, [svgPoint.x], threshold);
    if (Math.abs(bestDiffX) <= threshold) {
      snappedSvgX = svgPoint.x - bestDiffX;
    }
  }

  // 2. Vertical Snapping (Y Axis) via O(log n) binary search
  if (movesY) {
    const bestDiffY = bestSnapDiff(snapIndex.ys, [svgPoint.y], threshold);
    if (Math.abs(bestDiffY) <= threshold) {
      snappedSvgY = svgPoint.y - bestDiffY;
    }
  }

  // Convert snapped SVG point back to parent coordinate space
  let snappedPoint = { x: currentPoint.x, y: currentPoint.y };
  if (svgToParent && (snappedSvgX !== svgPoint.x || snappedSvgY !== svgPoint.y)) {
    try {
      const pt = svg.createSVGPoint();
      pt.x = snappedSvgX;
      pt.y = snappedSvgY;
      const back = pt.matrixTransform(svgToParent);
      snappedPoint = { x: back.x, y: back.y };
    } catch {
      /* fallback */
    }
  }

  return { snappedPoint };
};

/**
 * Builds active smart guidelines and dimension badge for an element during resize.
 */
export const collectResizeGuideLines = ({
  resizeState,
  currentBox,
  dir
}) => {
  if (!resizeState?.smartGuidesData || !currentBox) {
    return { guides: [], badge: null };
  }

  const { pageX = 0, pageY = 0, pageW, pageH, scaleFactor = 1, candidates } = resizeState.smartGuidesData;
  const snapIndex = resizeState.smartGuidesData.snapIndex || buildSnapIndex(candidates || [], pageW, pageH, pageX, pageY);
  if (!resizeState.smartGuidesData.snapIndex) resizeState.smartGuidesData.snapIndex = snapIndex;

  const alignEpsilon = 1.5 / (scaleFactor || 1);
  const overhang = 20 / (scaleFactor || 1);

  const guides = [];

  // Active vertical axes based on handle direction (O(log n) lookup)
  const vAxes = [];
  if (!dir || dir.includes('w')) vAxes.push({ val: currentBox.left, isCenter: false });
  if (!dir || dir.includes('e')) vAxes.push({ val: currentBox.right, isCenter: false });
  vAxes.push({ val: currentBox.centerX, isCenter: true });

  for (const axis of vAxes) {
    const near = linesNear(snapIndex.xs, axis.val, alignEpsilon);
    if (near.length === 0) continue;
    let guideX = axis.val;
    let minY = currentBox.top - overhang;
    let maxY = currentBox.bottom + overhang;
    let isPageSnap = false;
    for (const line of near) {
      if (line.page) {
        isPageSnap = true;
        guideX = line.v;
      } else {
        minY = Math.min(minY, line.cand.top - overhang);
        maxY = Math.max(maxY, line.cand.bottom + overhang);
      }
    }
    if (isPageSnap) {
      minY = pageY;
      maxY = pageY + pageH;
    }
    guides.push({ type: 'v', x1: guideX, y1: minY, x2: guideX, y2: maxY });
  }

  // Active horizontal axes based on handle direction (O(log n) lookup)
  const hAxes = [];
  if (!dir || dir.includes('n')) hAxes.push({ val: currentBox.top, isCenter: false });
  if (!dir || dir.includes('s')) hAxes.push({ val: currentBox.bottom, isCenter: false });
  hAxes.push({ val: currentBox.centerY, isCenter: true });

  for (const axis of hAxes) {
    const near = linesNear(snapIndex.ys, axis.val, alignEpsilon);
    if (near.length === 0) continue;
    let guideY = axis.val;
    let minX = currentBox.left - overhang;
    let maxX = currentBox.right + overhang;
    let isPageSnap = false;
    for (const line of near) {
      if (line.page) {
        isPageSnap = true;
        guideY = line.v;
      } else {
        minX = Math.min(minX, line.cand.left - overhang);
        maxX = Math.max(maxX, line.cand.right + overhang);
      }
    }
    if (isPageSnap) {
      minX = pageX;
      maxX = pageX + pageW;
    }
    guides.push({ type: 'h', x1: minX, y1: guideY, x2: maxX, y2: guideY });
  }

  return {
    guides,
    badge: {
      x: currentBox.left,
      y: currentBox.top,
      width: currentBox.width,
      height: currentBox.height,
      text: `${Math.round(currentBox.width)} × ${Math.round(currentBox.height)}`
    }
  };
};

/**
 * Projects and renders smart guidelines into the SVG overlay and the dark coordinate badge into the HTML overlay.
 * Converts from canvas SVG coordinates to overlay screen coordinates seamlessly.
 */
export const renderSmartGuides = (pageIndex, guides, badge, zoomScale = 1, canvasSvg = null) => {
  const zoomContainer = document.getElementById('main-zoom-container');
  const editorContainer = zoomContainer?.parentElement;

  // Locate the target SVG on canvas
  const svgTarget = canvasSvg ||
    document.querySelector(`.page-svg-container[data-page-index="${pageIndex}"] [id^="canvas-content-"] > svg`) ||
    document.querySelector(`.page-svg-container[data-page-index="${pageIndex}"] svg:not([id^="highlight-overlay-"])`);

  if (!svgTarget) return;

  // Ensure unscaled screen-space overlay container exists inside editor container (scale = 1:1)
  let screenOverlay = document.getElementById('smart-guides-screen-overlay');
  if (!screenOverlay && editorContainer) {
    screenOverlay = document.createElement('div');
    screenOverlay.id = 'smart-guides-screen-overlay';
    screenOverlay.style.cssText = 'position: absolute; inset: 0; pointer-events: none; overflow: visible; z-index: 35;';
    editorContainer.appendChild(screenOverlay);
  }

  // Lines sub-container
  let linesContainer = screenOverlay?.querySelector('#smart-guides-lines');
  if (screenOverlay && !linesContainer) {
    linesContainer = document.createElement('div');
    linesContainer.id = 'smart-guides-lines';
    linesContainer.style.cssText = 'position: absolute; inset: 0; pointer-events: none;';
    screenOverlay.appendChild(linesContainer);
  }

  if (linesContainer) {
    linesContainer.innerHTML = '';
  }

  // Also clean any legacy SVG group if present
  const svgOverlay = document.getElementById(`highlight-overlay-${pageIndex}`);
  if (svgOverlay) {
    const legacyGroup = svgOverlay.querySelector('#smart-guides-group');
    if (legacyGroup) legacyGroup.innerHTML = '';
  }

  // Helper to project SVG user-space coordinates into screen-overlay pixels using getBoundingClientRect()
  // (avoids Chrome vs Safari getScreenCTM() differences under CSS transform: scale(zoom)).
  const overlayRect = screenOverlay?.getBoundingClientRect();
  const svgRect = svgTarget.getBoundingClientRect();
  const vb = svgTarget.viewBox?.baseVal;
  const vbX = (vb && vb.width > 0) ? vb.x : 0;
  const vbY = (vb && vb.height > 0) ? vb.y : 0;
  const vbW = (vb && vb.width > 0) ? vb.width : (parseFloat(svgTarget.getAttribute('width')) || 595.28);
  const vbH = (vb && vb.height > 0) ? vb.height : (parseFloat(svgTarget.getAttribute('height')) || 841.89);
  const rectScaleX = vbW > 0 ? svgRect.width / vbW : 1;
  const rectScaleY = vbH > 0 ? svgRect.height / vbH : 1;

  const toScreen = (x, y) => {
    if (!overlayRect) return { x, y };
    return {
      x: (svgRect.left + (x - vbX) * rectScaleX) - overlayRect.left,
      y: (svgRect.top + (y - vbY) * rectScaleY) - overlayRect.top
    };
  };

  if (screenOverlay && linesContainer && guides && guides.length > 0) {
    const bgRectEl = svgTarget.querySelector?.('rect[data-type="background"], rect[data-name="Document Shield"]');
    const pageRect = (bgRectEl || svgTarget).getBoundingClientRect();
    const pageMinX = Math.round(pageRect.left - overlayRect.left);
    const pageMaxX = Math.round(pageRect.right - overlayRect.left);
    const pageMinY = Math.round(pageRect.top - overlayRect.top);
    const pageMaxY = Math.round(pageRect.bottom - overlayRect.top);

    // 1. Merge collinear vertical guidelines within 2px in screen space
    const mergedV = [];
    const vGuides = guides.filter(g => g.type === 'v');
    for (const g of vGuides) {
      const p1 = toScreen(g.x1, g.y1);
      const p2 = toScreen(g.x2, g.y2);
      const x = Math.round(p1.x);
      const minY = Math.max(pageMinY, Math.round(Math.min(p1.y, p2.y)));
      const maxY = Math.min(pageMaxY, Math.round(Math.max(p1.y, p2.y)));

      const existing = mergedV.find(m => Math.abs(m.x - x) <= 2);
      if (existing) {
        existing.minY = Math.min(existing.minY, minY);
        existing.maxY = Math.max(existing.maxY, maxY);
      } else {
        mergedV.push({ x, minY, maxY });
      }
    }

    // 2. Merge collinear horizontal guidelines within 2px in screen space
    const mergedH = [];
    const hGuides = guides.filter(g => g.type === 'h');
    for (const g of hGuides) {
      const p1 = toScreen(g.x1, g.y1);
      const p2 = toScreen(g.x2, g.y2);
      const y = Math.round(p1.y);
      const minX = Math.max(pageMinX, Math.round(Math.min(p1.x, p2.x)));
      const maxX = Math.min(pageMaxX, Math.round(Math.max(p1.x, p2.x)));

      const existing = mergedH.find(m => Math.abs(m.y - y) <= 2);
      if (existing) {
        existing.minX = Math.min(existing.minX, minX);
        existing.maxX = Math.max(existing.maxX, maxX);
      } else {
        mergedH.push({ y, minX, maxX });
      }
    }

    // Shared style for crisp 1px lines — round all positions to integer pixels
    // to prevent sub-pixel blur that makes some lines look thicker than others.
    const GUIDE_COLOR = '#E6007A';
    const GUIDE_BASE = 'position:absolute; background-color:' + GUIDE_COLOR + '; pointer-events:none;';

    // Render merged 1px vertical lines
    for (const v of mergedV) {
      const line = document.createElement('div');
      const x = Math.round(v.x);
      const top = Math.round(v.minY);
      const height = Math.max(1, Math.round(v.maxY) - top);
      line.style.cssText = `${GUIDE_BASE} left:${x}px; top:${top}px; width:1px; height:${height}px;`;
      linesContainer.appendChild(line);
    }

    // Render merged 1px horizontal lines
    for (const h of mergedH) {
      const line = document.createElement('div');
      const y = Math.round(h.y);
      const left = Math.round(h.minX);
      const width = Math.max(1, Math.round(h.maxX) - left);
      line.style.cssText = `${GUIDE_BASE} left:${left}px; top:${y}px; width:${width}px; height:1px;`;
      linesContainer.appendChild(line);
    }
  }

  // ── 2. Render Dark Floating Coordinate Badge in Screen Space ──
  if (screenOverlay) {
    let badgeEl = screenOverlay.querySelector('#smart-guides-badge');
    if (!badge) {
      if (badgeEl) badgeEl.style.display = 'none';
      return;
    }

    if (!badgeEl) {
      badgeEl = document.createElement('div');
      badgeEl.id = 'smart-guides-badge';
      badgeEl.style.position = 'absolute';
      badgeEl.style.left = '0px';
      badgeEl.style.top = '0px';
      badgeEl.style.transformOrigin = '0 0';
      badgeEl.style.transition = 'none';
      badgeEl.style.pointerEvents = 'none';
      badgeEl.style.zIndex = '2000';
      badgeEl.style.backgroundColor = 'rgba(40, 40, 40, 0.95)';
      badgeEl.style.color = '#FFFFFF';
      badgeEl.style.fontSize = '11px';
      badgeEl.style.fontWeight = '500';
      badgeEl.style.letterSpacing = '0.3px';
      badgeEl.style.lineHeight = '14px';
      badgeEl.style.fontFamily = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
      badgeEl.style.padding = '3px 6px';
      badgeEl.style.borderRadius = '4px';
      badgeEl.style.boxShadow = '0 1px 4px rgba(0, 0, 0, 0.35)';
      badgeEl.style.whiteSpace = 'nowrap';
      screenOverlay.appendChild(badgeEl);
    }

    badgeEl.style.display = 'block';
    badgeEl.textContent = badge.text ? badge.text : `${Math.round(badge.x)},${Math.round(badge.y)}`;

    const badgePos = toScreen(badge.x, badge.y);
    const bX = Math.round(badgePos.x);
    const bY = Math.round(badgePos.y);

    const flipY = bY < 35;
    const flipX = bX < 65;
    const shiftX = flipX ? '6px' : 'calc(-100% - 6px)';
    const shiftY = flipY ? '6px' : 'calc(-100% - 6px)';

    badgeEl.style.transform = `translate(${bX}px, ${bY}px) translate(${shiftX}, ${shiftY})`;
  }
};

/**
 * Universally clears all smart guidelines and coordinate badges from all overlays.
 */
export const clearSmartGuides = () => {
  const linesContainer = document.getElementById('smart-guides-lines');
  if (linesContainer) {
    linesContainer.innerHTML = '';
  }
  const screenOverlay = document.getElementById('smart-guides-screen-overlay');
  if (screenOverlay) {
    screenOverlay.querySelectorAll('#smart-guides-badge, [id^="smart-guides-badge"]').forEach(b => {
      b.style.display = 'none';
      b.remove();
    });
    const lines = screenOverlay.querySelector('#smart-guides-lines');
    if (lines) lines.innerHTML = '';
  }
  document.querySelectorAll('#smart-guides-badge, [id^="smart-guides-badge"]').forEach(b => {
    b.style.display = 'none';
    b.remove();
  });
  document.querySelectorAll('#smart-guides-group').forEach(g => {
    g.innerHTML = '';
  });
};

// Global safety cleanup on pointerup, pointercancel, mouseup, or window blur so guides never linger
if (typeof window !== 'undefined') {
  window.addEventListener('pointerup', () => clearSmartGuides(), { passive: true });
  window.addEventListener('pointercancel', () => clearSmartGuides(), { passive: true });
  window.addEventListener('mouseup', () => clearSmartGuides(), { passive: true });
  window.addEventListener('blur', () => clearSmartGuides(), { passive: true });
}

