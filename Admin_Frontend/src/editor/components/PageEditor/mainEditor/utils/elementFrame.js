/**
 * elementFrame.js
 * Position, size and rotation of a canvas element as the Transform panel shows and edits them.
 *
 * The frame is the element's own box, un-rotated around its centre: turning an item never changes
 * its X / Y / W / H, and changing W or H never skews it or changes its angle.
 */
import { measureText, minTextBoxSide } from '../../utils/textBlockEdits';
import { getVisualBBox, getCanvasBounds, invalidateVisualBBox } from './geometryUtils';

const round = (n) => Number(n.toFixed(4));
const num = (el, name) => parseFloat(el.getAttribute(name)) || 0;
const tagOf = (el) => (el?.tagName || '').toLowerCase();
const hasTransform = (el) => (el.transform?.baseVal?.numberOfItems || 0) > 0;

// Reads matrix(), translate(), rotate()… without rewriting the attribute (consolidate() would)
export const readElementMatrix = (el) => {
  let matrix = new DOMMatrix();
  const list = el?.transform?.baseVal;
  for (let i = 0; i < (list?.numberOfItems || 0); i++) {
    const { a, b, c, d, e, f } = list.getItem(i).matrix;
    matrix = matrix.multiply(new DOMMatrix([a, b, c, d, e, f]));
  }
  return matrix;
};

const readBBox = (el) => (
  el.getAttribute('data-is-hotspot') === 'true' ? { x: 0, y: 0, width: 52, height: 52 } : getVisualBBox(el)
);

const lineEnds = (el, matrix) => [
  new DOMPoint(num(el, 'x1'), num(el, 'y1')).matrixTransform(matrix),
  new DOMPoint(num(el, 'x2'), num(el, 'y2')).matrixTransform(matrix)
];

export const readElementFrame = (el) => {
  if (!el || typeof el.getBBox !== 'function') return null;
  const matrix = readElementMatrix(el);

  // A line's angle is part of how it is drawn, so its size is the space it covers
  if (tagOf(el) === 'line') {
    const [p1, p2] = lineEnds(el, matrix);
    const x = Math.min(p1.x, p2.x);
    const y = Math.min(p1.y, p2.y);
    const width = Math.abs(p2.x - p1.x);
    const height = Math.abs(p2.y - p1.y);
    return { x, y, width, height, matrix, outer: { x, y, width, height } };
  }

  const box = readBBox(el);
  const width = box.width * Math.hypot(matrix.a, matrix.b);
  const height = box.height * Math.hypot(matrix.c, matrix.d);
  const centre = new DOMPoint(box.x + box.width / 2, box.y + box.height / 2).matrixTransform(matrix);
  const outerW = box.width * Math.abs(matrix.a) + box.height * Math.abs(matrix.c);
  const outerH = box.width * Math.abs(matrix.b) + box.height * Math.abs(matrix.d);
  return {
    x: centre.x - width / 2,
    y: centre.y - height / 2,
    width,
    height,
    matrix,
    // Space covered on the page, rotation included
    outer: { x: centre.x - outerW / 2, y: centre.y - outerH / 2, width: outerW, height: outerH }
  };
};

/** Visual angle in degrees (0–360, one decimal), or the drawn angle for a line. */
export const readElementAngle = (el) => {
  if (!el) return 0;
  const m = readElementMatrix(el);
  let angle;
  if (tagOf(el) === 'line') {
    const [p1, p2] = lineEnds(el, m);
    angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
  } else {
    const mirrored = el.getAttribute('data-flip-h') === 'true' && el.getAttribute('data-flip-v') !== 'true';
    angle = mirrored ? Math.atan2(-m.b, -m.a) : Math.atan2(m.b, m.a);
  }
  const degrees = ((angle * (180 / Math.PI)) % 360 + 360) % 360;
  return (Math.round(degrees * 10) / 10) % 360;
};

const applyAttrs = (el, attrs) => {
  Object.entries(attrs).forEach(([name, value]) => el.setAttribute(name, value));
  invalidateVisualBBox(el);
  return attrs;
};

const matrixAttrs = (m) => ({
  transform: `matrix(${[m.a, m.b, m.c, m.d, m.e, m.f].map((n) => Number(n.toFixed(6))).join(', ')})`,
  'data-x': String(round(m.e)),
  'data-y': String(round(m.f))
});

const shiftElement = (el, dx, dy) => {
  if (!dx && !dy) return {};
  const tag = tagOf(el);
  const names = {
    rect: [['x'], ['y']],
    image: [['x'], ['y']],
    foreignobject: [['x'], ['y']],
    circle: [['cx'], ['cy']],
    ellipse: [['cx'], ['cy']],
    line: [['x1', 'x2'], ['y1', 'y2']]
  }[tag];
  // A clip or crop is drawn in the element's own space: only a transform moves it along
  if (names && !hasTransform(el) && !el.hasAttribute('clip-path') && !el.hasAttribute('data-crop-data')) {
    const attrs = {};
    if (dx) names[0].forEach((name) => { attrs[name] = String(round(num(el, name) + dx)); });
    if (dy) names[1].forEach((name) => { attrs[name] = String(round(num(el, name) + dy)); });
    return applyAttrs(el, attrs);
  }
  const m = readElementMatrix(el);
  m.e += dx;
  m.f += dy;
  return applyAttrs(el, matrixAttrs(m));
};

/** Moves the element (kept inside the work area). Returns the attributes to save, or null. */
export const moveElementTo = (el, axis, value, pageW, pageH) => {
  const frame = readElementFrame(el);
  if (!frame || !Number.isFinite(value)) return null;
  const bounds = getCanvasBounds(el.ownerSVGElement, pageW, pageH);
  const { outer } = frame;
  if (axis === 'x') {
    const left = outer.x + (value - frame.x);
    const kept = Math.max(bounds.minX, Math.min(bounds.maxX - outer.width, left));
    return shiftElement(el, kept - outer.x, 0);
  }
  const top = outer.y + (value - frame.y);
  const kept = Math.max(bounds.minY, Math.min(bounds.maxY - outer.height, top));
  return shiftElement(el, 0, kept - outer.y);
};

const keepOrigin = (el, before) => {
  const after = readElementFrame(el);
  return shiftElement(el, before.x - after.x, before.y - after.y);
};

const isEditableTextBox = (el) => (
  tagOf(el) === 'foreignobject' &&
  (el.getAttribute('data-type') === 'text' || tagOf(el.firstElementChild) === 'div') &&
  !el.querySelector('video, iframe, table, canvas, .swiper')
);

// One side of a text box: the box changes, never the letters (same rules as the canvas handles)
const resizeTextBox = (el, width, height, matrix) => {
  const div = el.firstElementChild;
  const style = (name, value) => div?.style.setProperty(name, value, 'important');
  const mode = el.getAttribute('data-sizing-mode') || 'auto-width';
  const nextMode = height !== null ? 'fixed' : (mode === 'auto-width' ? 'auto-height' : mode);
  const attrs = {};
  const minSide = div ? minTextBoxSide(div) : 10;

  if (width !== null) attrs.width = String(round(Math.max(minSide, width / (Math.hypot(matrix.a, matrix.b) || 1))));
  if (height !== null) attrs.height = String(round(Math.max(minSide, height / (Math.hypot(matrix.c, matrix.d) || 1))));
  if (nextMode !== mode) {
    attrs['data-sizing-mode'] = nextMode;
    attrs['data-auto-wrap'] = 'true';
    style('white-space', 'pre-wrap');
    style('overflow-wrap', 'break-word');
    style('word-break', 'break-word');
    style('width', '100%');
    if (nextMode === 'fixed') {
      style('height', '100%');
      style('justify-content', 'flex-start');
      if (el.getAttribute('data-scrollable') !== 'true') style('overflow', 'visible');
    }
  }
  applyAttrs(el, attrs);

  if (div && nextMode === 'auto-height') {
    const { height: oldHeight, minHeight: oldMinHeight } = div.style;
    style('height', 'auto');
    style('min-height', '0px');
    attrs.height = String(Math.max(minTextBoxSide(div), measureText(div)?.height || div.scrollHeight));
    style('height', oldHeight || '100%');
    style('min-height', oldMinHeight || '100%');
    applyAttrs(el, { height: attrs.height });
  }
  if (div) attrs.innerStyle = div.getAttribute('style') || '';
  return { attrs, mode: nextMode !== mode ? nextMode : null };
};

const resizeLine = (el, width, height) => {
  const matrix = readElementMatrix(el);
  const [p1, p2] = lineEnds(el, matrix);
  const stretch = (axis, size) => {
    const [low, high] = p1[axis] <= p2[axis] ? [p1, p2] : [p2, p1];
    high[axis] = low[axis] + size;
  };
  if (width !== null) stretch('x', width);
  if (height !== null) stretch('y', height);
  const back = matrix.inverse();
  const a = p1.matrixTransform(back);
  const b = p2.matrixTransform(back);
  return applyAttrs(el, { x1: String(round(a.x)), y1: String(round(a.y)), x2: String(round(b.x)), y2: String(round(b.y)) });
};

/**
 * Resizes the element, keeping its X, Y and angle. Width / height may be null (unchanged).
 * Returns { attrs, mode } — attributes to save and the new text sizing mode, if it changed.
 */
export const resizeElementTo = (el, targetWidth, targetHeight) => {
  const before = readElementFrame(el);
  const valid = (v) => (Number.isFinite(v) && v > 0 ? v : null);
  const width = valid(targetWidth);
  const height = valid(targetHeight);
  if (!before || (width === null && height === null)) return null;
  const tag = tagOf(el);

  if (tag === 'line') return { attrs: resizeLine(el, width, height), mode: null };

  if (isEditableTextBox(el) && (width === null || height === null)) {
    const result = resizeTextBox(el, width, height, before.matrix);
    Object.assign(result.attrs, keepOrigin(el, before));
    return result;
  }

  if (tag === 'ellipse') {
    const attrs = {};
    if (width !== null) attrs.rx = String(round(width / 2 / (Math.hypot(before.matrix.a, before.matrix.b) || 1)));
    if (height !== null) attrs.ry = String(round(height / 2 / (Math.hypot(before.matrix.c, before.matrix.d) || 1)));
    applyAttrs(el, attrs);
    return { attrs: Object.assign(attrs, keepOrigin(el, before)), mode: null };
  }

  if (!(before.width > 0) || !(before.height > 0)) return null;

  // A stroke outside the shape does not scale with it, so approach the asked size in a few steps
  for (let i = 0; i < 5; i++) {
    const now = readElementFrame(el);
    const kx = width !== null ? width / now.width : 1;
    const ky = height !== null ? height / now.height : 1;
    if (Math.abs(now.width * (kx - 1)) < 0.02 && Math.abs(now.height * (ky - 1)) < 0.02) break;
    applyAttrs(el, matrixAttrs(now.matrix.scale(kx, ky)));
  }
  keepOrigin(el, before);
  return { attrs: matrixAttrs(readElementMatrix(el)), mode: null };
};
