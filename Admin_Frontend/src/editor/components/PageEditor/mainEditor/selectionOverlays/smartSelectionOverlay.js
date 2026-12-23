/**
 * smartSelectionOverlay.js
 * Renders Figma-style Smart Selection handles on selected <g data-type="group"> elements:
 *  - Center pink dot on each child (stops propagation so dragging the dot does not move the group)
 *  - Center pink spacing bar + gap pill between adjacent non-overlapping children to adjust uniform gap
 */

import { getVisualBBox } from '../utils/geometryUtils';
import { isUserGroup } from '../utils/hitTargetResolver';

const SMART_HANDLE_CLASS = 'smart-sel-handle';
const PINK = '#EC4899';
const ALLOWED_GAP_SHAPE_TYPES = new Set(['rectangle', 'rect', 'circle', 'ellipse', 'star', 'polygon']);

const isAllowedGapShape = (node) => {
  if (!node) return false;
  if (node.getAttribute?.('data-name') === 'Overlay' || node.getAttribute?.('data-type') === 'background') return false;
  if (node.getAttribute?.('data-name') === 'Free Frame' || node.getAttribute?.('data-type') === 'free-frame' || node.id?.startsWith('free-frame')) return false;

  const tag = node.tagName?.toLowerCase();
  const shapeType = (node.getAttribute?.('data-shape-type') || '').toLowerCase();
  if (shapeType) return ALLOWED_GAP_SHAPE_TYPES.has(shapeType);
  if (tag === 'rect' || tag === 'circle' || tag === 'ellipse' || tag === 'polygon') return true;

  if (tag === 'g') {
    if (node.getAttribute?.('data-type') === 'group' && node.id?.startsWith('group-')) return false;
    const shapeChild = node.querySelector?.('[data-shape-type], rect, circle, ellipse, polygon');
    if (shapeChild) {
      const childType = (shapeChild.getAttribute?.('data-shape-type') || '').toLowerCase();
      if (childType) return ALLOWED_GAP_SHAPE_TYPES.has(childType);
      const childTag = shapeChild.tagName?.toLowerCase();
      return childTag === 'rect' || childTag === 'circle' || childTag === 'ellipse' || childTag === 'polygon';
    }
  }
  return false;
};

export const clearSmartSelectionHandles = (htmlOverlay, elId = null) => {
  if (!htmlOverlay) return;
  const selector = elId
    ? `.${SMART_HANDLE_CLASS}[data-group-id="${CSS.escape(elId)}"]`
    : `.${SMART_HANDLE_CLASS}`;
  htmlOverlay.querySelectorAll(selector).forEach((n) => n.remove());
};

const getDirectVisualChildren = (groupEl) => {
  if (!groupEl) return [];
  return Array.from(groupEl.children || []).filter((c) => {
    const tag = c.tagName?.toLowerCase();
    if (!tag || tag === 'defs' || tag === 'style' || tag === 'title' || tag === 'desc') return false;
    if (c.getAttribute?.('data-hidden') === 'true' || c.style?.display === 'none') return false;
    return true;
  });
};

const measureInOverlay = (node, overlay, overlayInvCtm) => {
  try {
    const ctm = node.getScreenCTM?.();
    let box = getVisualBBox(node);
    if (!box || (box.width === 0 && box.height === 0)) {
      box = node.getBBox?.();
    }
    if (!ctm || !box || (box.width === 0 && box.height === 0)) return null;
    const m = overlayInvCtm.multiply(ctm);
    const pt = overlay.createSVGPoint();
    const corners = [
      [box.x, box.y],
      [box.x + box.width, box.y],
      [box.x + box.width, box.y + box.height],
      [box.x, box.y + box.height],
    ].map(([x, y]) => {
      pt.x = x;
      pt.y = y;
      return pt.matrixTransform(m);
    });
    const xs = corners.map((p) => p.x);
    const ys = corners.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    return {
      node,
      minX,
      maxX,
      minY,
      maxY,
      width: maxX - minX,
      height: maxY - minY,
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
    };
  } catch {
    return null;
  }
};

const detectOrderedAxis = (items, preferredAxis = null) => {
  if (items.length < 2) return null;

  if (preferredAxis === 'x') {
    const byX = [...items].sort((a, b) => a.cx - b.cx);
    return { axis: 'x', ordered: byX };
  }
  if (preferredAxis === 'y') {
    const byY = [...items].sort((a, b) => a.cy - b.cy);
    return { axis: 'y', ordered: byY };
  }

  const byX = [...items].sort((a, b) => a.minX - b.minX);
  let horizSeparated = true;
  for (let i = 0; i < byX.length - 1; i++) {
    if (byX[i + 1].minX < byX[i].maxX - 2) {
      horizSeparated = false;
      break;
    }
  }
  if (horizSeparated) return { axis: 'x', ordered: byX };

  const byY = [...items].sort((a, b) => a.minY - b.minY);
  let vertSeparated = true;
  for (let i = 0; i < byY.length - 1; i++) {
    if (byY[i + 1].minY < byY[i].maxY - 2) {
      vertSeparated = false;
      break;
    }
  }
  if (vertSeparated) return { axis: 'y', ordered: byY };

  return null;
};

const parseTransformMatrix = (el) => {
  const raw = (el.getAttribute('transform') || '').trim();
  if (!raw || typeof DOMMatrix === 'undefined') return new DOMMatrix();
  try {
    // SVG allows space-separated args like `matrix(1 0 0 1 10 20)` or `translate(10 20)`,
    // whereas CSS DOMMatrix requires commas.
    const normalized = raw.replace(/\(([^)]+)\)/g, (_, args) => `(${args.trim().split(/[\s,]+/).join(', ')})`);
    return new DOMMatrix(normalized);
  } catch {
    try {
      const consolidated = el.transform?.baseVal?.consolidate?.();
      if (consolidated?.matrix) {
        const m = consolidated.matrix;
        return new DOMMatrix([m.a, m.b, m.c, m.d, m.e, m.f]);
      }
    } catch { /* ignore */ }
    return new DOMMatrix();
  }
};

const formatMatrix = (m) =>
  `matrix(${Number(m.a.toFixed(6))} ${Number(m.b.toFixed(6))} ${Number(m.c.toFixed(6))} ${Number(m.d.toFixed(6))} ${Number(m.e.toFixed(6))} ${Number(m.f.toFixed(6))})`;

export const renderSmartSelectionHandles = ({
  el,
  overlay,
  htmlOverlay,
  overlayCtm,
  onAfterChange,
}) => {
  if (!htmlOverlay || !el || !overlay || !overlayCtm) return;

  if (!isUserGroup(el)) {
    clearSmartSelectionHandles(htmlOverlay);
    return;
  }

  // Do not wipe active gap handles mid-drag
  if (htmlOverlay.dataset.smartGapDragging === el.id) return;

  const children = getDirectVisualChildren(el);
  if (children.length < 2 || !children.every(isAllowedGapShape)) {
    clearSmartSelectionHandles(htmlOverlay, el.id);
    return;
  }

  clearSmartSelectionHandles(htmlOverlay);

  const overlayInvCtm = overlayCtm.inverse();
  const measured = children.map((c) => measureInOverlay(c, overlay, overlayInvCtm)).filter(Boolean);
  if (measured.length < 2) return;

  // 1. Center pink dots on each child (clicking/dragging does NOT move the group)
  measured.forEach((m, idx) => {
    const dot = document.createElement('div');
    dot.id = `smart-dot-${el.id}-${idx}`;
    dot.className = `${SMART_HANDLE_CLASS} smart-sel-dot`;
    dot.dataset.groupId = el.id;
    dot.style.position = 'absolute';
    dot.style.left = '0px';
    dot.style.top = '0px';
    dot.style.width = '10px';
    dot.style.height = '10px';
    dot.style.borderRadius = '9999px';
    dot.style.background = '#FFFFFF';
    dot.style.border = `2px solid ${PINK}`;
    dot.style.boxShadow = '0 1px 2px rgba(0,0,0,0.22)';
    dot.style.pointerEvents = 'auto';
    dot.style.cursor = 'default';
    dot.style.zIndex = '1001';
    dot.style.transformOrigin = '0 0';
    dot.style.transform = `translate3d(${m.cx}px, ${m.cy}px, 0) scale(var(--fbe-inv-zoom, 1)) translate(-50%, -50%)`;

    const blockMove = (e) => {
      e.stopPropagation();
      e.preventDefault();
    };
    dot.addEventListener('pointerdown', blockMove);
    dot.addEventListener('mousedown', blockMove);
    htmlOverlay.appendChild(dot);
  });

  // 2. Center spacing bars + gap pill between separated adjacent children
  const layout = detectOrderedAxis(measured, el.dataset?.smartAxis || null);
  if (!layout) return;

  const { axis, ordered } = layout;
  if (el.dataset) el.dataset.smartAxis = axis;
  const isHoriz = axis === 'x';

  for (let i = 0; i < ordered.length - 1; i++) {
    const a = ordered[i];
    const b = ordered[i + 1];
    const gap = isHoriz ? (b.minX - a.maxX) : (b.minY - a.maxY);

    const midAxis = isHoriz ? (a.maxX + b.minX) / 2 : (a.maxY + b.minY) / 2;
    const crossStart = isHoriz ? Math.max(a.minY, b.minY) : Math.max(a.minX, b.minX);
    const crossEnd = isHoriz ? Math.min(a.maxY, b.maxY) : Math.min(a.maxX, b.maxX);
    const midCross = crossEnd > crossStart
      ? (crossStart + crossEnd) / 2
      : ((isHoriz ? (a.cy + b.cy) : (a.cx + b.cx)) / 2);

    const barX = isHoriz ? midAxis : midCross;
    const barY = isHoriz ? midCross : midAxis;

    const wrap = document.createElement('div');
    wrap.id = `smart-gap-${el.id}-${i}`;
    wrap.className = `${SMART_HANDLE_CLASS} smart-sel-gap`;
    wrap.dataset.groupId = el.id;
    wrap.style.position = 'absolute';
    wrap.style.left = '0px';
    wrap.style.top = '0px';
    wrap.style.width = isHoriz ? '16px' : '24px';
    wrap.style.height = isHoriz ? '24px' : '16px';
    wrap.style.display = 'flex';
    wrap.style.alignItems = 'center';
    wrap.style.justifyContent = 'center';
    wrap.style.pointerEvents = 'auto';
    wrap.style.cursor = isHoriz ? 'ew-resize' : 'ns-resize';
    wrap.style.zIndex = '1002';
    wrap.style.transformOrigin = '0 0';
    wrap.style.transform = `translate3d(${barX}px, ${barY}px, 0) scale(var(--fbe-inv-zoom, 1)) translate(-50%, -50%)`;

    const bar = document.createElement('div');
    bar.style.width = isHoriz ? '2px' : '14px';
    bar.style.height = isHoriz ? '14px' : '2px';
    bar.style.borderRadius = '2px';
    bar.style.background = PINK;
    bar.style.boxShadow = '0 0 0 1px #FFFFFF';
    wrap.appendChild(bar);

    const pill = document.createElement('div');
    pill.textContent = String(Math.round(Math.max(0, gap)));
    pill.style.position = 'absolute';
    pill.style.left = isHoriz ? '12px' : '50%';
    pill.style.top = isHoriz ? '-12px' : '-22px';
    if (!isHoriz) pill.style.transform = 'translateX(-50%)';
    pill.style.background = PINK;
    pill.style.color = '#FFFFFF';
    pill.style.fontSize = '10px';
    pill.style.fontWeight = '600';
    pill.style.lineHeight = '1';
    pill.style.padding = '3px 5px';
    pill.style.borderRadius = '4px';
    pill.style.whiteSpace = 'nowrap';
    pill.style.pointerEvents = 'none';
    pill.style.boxShadow = '0 1px 3px rgba(0,0,0,0.22)';
    pill.style.opacity = '0';
    pill.style.transition = 'opacity 0.12s ease';
    wrap.appendChild(pill);

    wrap.addEventListener('pointerenter', () => {
      pill.style.opacity = '1';
    });
    wrap.addEventListener('pointerleave', () => {
      if (htmlOverlay.dataset.smartGapDragging !== el.id) {
        pill.style.opacity = '0';
      }
    });

    wrap.addEventListener('mousedown', (e) => e.stopPropagation());
    wrap.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      pill.style.opacity = '1';

      const groupCtm = el.getScreenCTM?.();
      if (!groupCtm) return;
      const overlayToGroup = groupCtm.inverse().multiply(overlayCtm);
      const startGap = Math.max(0, gap);
      const startPt = overlay.createSVGPoint();
      startPt.x = e.clientX;
      startPt.y = e.clientY;
      const startOv = startPt.matrixTransform(overlayInvCtm);

      const snapshots = ordered.map((item) => ({
        node: item.node,
        initMatrix: parseTransformMatrix(item.node),
        initMin: isHoriz ? item.minX : item.minY,
        size: isHoriz ? item.width : item.height,
      }));

      htmlOverlay.dataset.smartGapDragging = el.id;

      const onMove = (ev) => {
        const curPt = overlay.createSVGPoint();
        curPt.x = ev.clientX;
        curPt.y = ev.clientY;
        const curOv = curPt.matrixTransform(overlayInvCtm);
        const deltaOv = isHoriz ? (curOv.x - startOv.x) : (curOv.y - startOv.y);
        const newGap = Math.max(0, startGap + deltaOv);

        let cursorPos = snapshots[0].initMin + snapshots[0].size + newGap;
        for (let k = 1; k < snapshots.length; k++) {
          const snap = snapshots[k];
          const shiftOv = cursorPos - snap.initMin;
          const dxOv = isHoriz ? shiftOv : 0;
          const dyOv = isHoriz ? 0 : shiftOv;
          const dxGrp = overlayToGroup.a * dxOv + overlayToGroup.c * dyOv;
          const dyGrp = overlayToGroup.b * dxOv + overlayToGroup.d * dyOv;
          const nextMatrix = new DOMMatrix().translate(dxGrp, dyGrp).multiply(snap.initMatrix);
          snap.node.setAttribute('transform', formatMatrix(nextMatrix));
          cursorPos += snap.size + newGap;
        }

        pill.textContent = String(Math.round(newGap));

        // Reposition dots and gap bars live while dragging
        const updated = ordered.map((o) => measureInOverlay(o.node, overlay, overlayInvCtm)).filter(Boolean);
        updated.forEach((um, idx) => {
          const dotEl = htmlOverlay.querySelector(`#smart-dot-${CSS.escape(el.id)}-${idx}`);
          if (dotEl) dotEl.style.transform = `translate3d(${um.cx}px, ${um.cy}px, 0) scale(var(--fbe-inv-zoom, 1)) translate(-50%, -50%)`;
        });
        for (let j = 0; j < updated.length - 1; j++) {
          const ua = updated[j];
          const ub = updated[j + 1];
          const gMid = isHoriz ? (ua.maxX + ub.minX) / 2 : (ua.maxY + ub.minY) / 2;
          const cStart = isHoriz ? Math.max(ua.minY, ub.minY) : Math.max(ua.minX, ub.minX);
          const cEnd = isHoriz ? Math.min(ua.maxY, ub.maxY) : Math.min(ua.maxX, ub.maxX);
          const mCross = cEnd > cStart ? (cStart + cEnd) / 2 : ((isHoriz ? (ua.cy + ub.cy) : (ua.cx + ub.cx)) / 2);
          const gWrap = htmlOverlay.querySelector(`#smart-gap-${CSS.escape(el.id)}-${j}`);
          if (gWrap) {
            gWrap.style.transform = `translate3d(${isHoriz ? gMid : mCross}px, ${isHoriz ? mCross : gMid}px, 0) scale(var(--fbe-inv-zoom, 1)) translate(-50%, -50%)`;
            const gPill = gWrap.lastElementChild;
            if (gPill) gPill.textContent = String(Math.round(Math.max(0, newGap)));
          }
        }

        onAfterChange?.(el, false);
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        delete htmlOverlay.dataset.smartGapDragging;
        pill.style.opacity = '0';
        const suppressClick = (ce) => {
          ce.stopPropagation();
          ce.preventDefault();
        };
        window.addEventListener('click', suppressClick, true);
        setTimeout(() => window.removeEventListener('click', suppressClick, true), 120);
        onAfterChange?.(el, true);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    htmlOverlay.appendChild(wrap);
  }
};
