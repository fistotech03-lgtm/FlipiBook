/**
 * frameSlotUtils.js
 * Reads and changes the image slots of an image frame / grid directly on the page, so the
 * properties panel always shows what is really there (also after undo, redo or a crop).
 */
import { isPlaceholderImage } from './imageFramingUtils';
import { applySvgGradientOrSolid, ensurePatternImageNode } from './shapeMaskUtils';

const SVG_NS = 'http://www.w3.org/2000/svg';
const GEOMETRY = ['x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'd', 'points'];
const FILTERS = ['exposure', 'contrast', 'saturation', 'temperature', 'tint', 'highlights', 'shadows'];

export const isNoPaint = (v) => !v || ['none', '#', 'transparent'].includes(v);

export const getSlotId = (path) => (path?.getAttribute?.('fill') || '').match(/^url\(['"]?#(pattern[^)'"]+)['"]?\)/)?.[1] || null;

/** The shapes that show an image (not their outlines, masks or highlights). */
export const getSlotPaths = (frame) => Array.from(frame?.querySelectorAll('path, polygon, rect, circle, ellipse') || [])
  .filter((el) => getSlotId(el) && !el.closest('defs, mask, clipPath, pattern'));

export const findSlotPath = (frame, slotId) => getSlotPaths(frame).find((el) => getSlotId(el) === slotId) || null;

export const getSlotPattern = (frame, slotId) => {
  const selector = `pattern[id="${CSS.escape(slotId)}"]`;
  return frame.querySelector(selector) || frame.closest('svg')?.querySelector(selector) || null;
};

/** A page can hold more than one pattern with this id, and the first one is the one drawn. */
const getAllSlotPatterns = (frame, slotId) => {
  const selector = `pattern[id="${CSS.escape(slotId)}"]`;
  const drawn = frame.ownerDocument.getElementById(slotId);
  return [...new Set([
    ...frame.querySelectorAll(selector),
    ...(frame.closest('svg')?.querySelectorAll(selector) || []),
    ...(drawn?.tagName.toLowerCase() === 'pattern' ? [drawn] : []),
  ])];
};

const num = (v, fallback) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : fallback);

/** Border of a slot. Older pages kept it on the frame itself. */
const readStroke = (frame, path) => {
  const get = (...names) => {
    for (const name of names) {
      const v = path.getAttribute(name);
      if (v !== null) return v;
    }
    return null;
  };
  const own = path.getAttribute('stroke');
  const color = path.getAttribute('data-original-stroke') || (own !== null ? own : frame.getAttribute('stroke')) || 'none';
  const visible = !isNoPaint(color);
  return {
    stroke: visible ? color : 'none',
    strokeOpacity: Math.round(num(get('stroke-opacity') ?? frame.getAttribute('stroke-opacity'), 1) * 100),
    strokeWidth: visible ? num(get('data-stroke-width', 'stroke-width') ?? frame.getAttribute('data-stroke-width'), 0) : 0,
    strokePosition: get('data-stroke-position') || frame.getAttribute('data-frame-stroke-position') || 'Outside',
    dash: get('stroke-dasharray') || frame.getAttribute('stroke-dasharray') || 'none',
    linecap: get('stroke-linecap') || frame.getAttribute('stroke-linecap') || 'square',
  };
};

export const readSlots = (frame) => getSlotPaths(frame).map((path) => {
  const id = getSlotId(path);
  const pattern = getSlotPattern(frame, id);
  const img = pattern?.querySelector('image, img');
  const bg = pattern?.querySelector('rect.mask-bg-fill');
  const image = img?.getAttribute('href') || img?.getAttribute('xlink:href') || null;
  const custom = !isPlaceholderImage(image);
  const angle = (img?.getAttribute('transform') || '').match(/rotate\(([-0-9.]+)/) ||
    (pattern?.getAttribute('patternTransform') || '').match(/rotate\(([-0-9.]+)/);
  const imgOpacity = img?.getAttribute('opacity');
  const slot = {
    id,
    tag: path.tagName.toLowerCase(),
    image,
    custom,
    name: custom ? (path.getAttribute('data-slot-image-name') || 'Image') : '',
    meta: custom ? (path.getAttribute('data-slot-image-meta') || '') : '',
    size: custom ? (path.getAttribute('data-slot-image-size') || '') : '',
    radius: num(path.getAttribute('rx'), 0),
    rotation: angle ? num(angle[1], 0) : 0,
    opacity: imgOpacity ? Math.round(num(imgOpacity, 1) * 100) : num(path.getAttribute('data-slot-opacity'), 100),
    // a gradient is drawn through a reference; its colours are kept on the slot
    fill: path.getAttribute('data-original-fill') || bg?.getAttribute('fill') || 'none',
    fillOpacity: Math.round(num(path.getAttribute('data-slot-fill-opacity') ?? bg?.getAttribute('fill-opacity'), 1) * 100),
    ...readStroke(frame, path),
  };
  FILTERS.forEach((key) => { slot[key] = num(path.getAttribute(`data-effect-${key}`), 0); });
  return slot;
});

export const getSlotFilters = (slot) => Object.fromEntries(FILTERS.map((key) => [key, slot?.[key] || 0]));

export const isSameSlots = (a, b) => a.length === b.length && a.every((slot, i) => (
  Object.keys(slot).every((key) => slot[key] === b[i][key])
));

/** Every slot needs its own image node and a background layer for the fill colour. */
export const prepareSlots = (frame) => {
  getSlotPaths(frame).forEach((path) => {
    const id = getSlotId(path);
    if (path.getAttribute('data-pattern-id') !== id) path.setAttribute('data-pattern-id', id);
    const pattern = getSlotPattern(frame, id);
    if (!pattern) return;
    ensurePatternImageNode(pattern, frame, frame.ownerDocument);
    ensureSlotBackground(frame, pattern, path);
    if (path.hasAttribute('data-original-fill')) setSlotFill(frame, path, {}); // shows a fill that was saved but not drawn
  });
};

/** Makes the background layer cover the slot: its size depends on the units of the pattern. */
const fitSlotBackground = (bg, pattern, path) => {
  let box = [0, 0, 1, 1];
  if (pattern.getAttribute('patternUnits') === 'userSpaceOnUse') {
    // the slot sits in the middle of a larger tile
    const tileW = num(pattern.getAttribute('width'), 1);
    const tileH = num(pattern.getAttribute('height'), 1);
    const w = num(path.getAttribute('data-slot-base-w'), tileW);
    const h = num(path.getAttribute('data-slot-base-h'), tileH);
    box = [(tileW - w) / 2, (tileH - h) / 2, w, h];
  }
  ['x', 'y', 'width', 'height'].forEach((name, i) => {
    if (bg.getAttribute(name) !== String(box[i])) bg.setAttribute(name, String(box[i]));
  });
};

const ensureSlotBackground = (frame, pattern, path) => {
  let bg = pattern.querySelector('rect.mask-bg-fill');
  if (bg) {
    fitSlotBackground(bg, pattern, path);
    return bg;
  }
  bg = frame.ownerDocument.createElementNS(SVG_NS, 'rect');
  bg.setAttribute('class', 'mask-bg-fill');
  fitSlotBackground(bg, pattern, path);
  const fill = frame.getAttribute('data-frame-bg-fill');
  applySvgGradientOrSolid({
    targetEl: bg,
    fillVal: isNoPaint(fill) ? 'none' : fill,
    fillOp: frame.getAttribute('data-frame-bg-opacity') || '1',
    idPrefix: `grad-${pattern.id}-bg`,
    doc: frame.ownerDocument,
    svgRoot: frame.closest('svg'),
  });
  pattern.insertBefore(bg, pattern.firstChild);
  return bg;
};

/** `patch` holds only what was edited: { fill, fillOpacity } */
export const setSlotFill = (frame, path, patch) => {
  const pattern = getSlotPattern(frame, getSlotId(path));
  if (!pattern) return;
  const bg = ensureSlotBackground(frame, pattern, path);
  const fill = patch.fill ?? path.getAttribute('data-original-fill') ?? bg.getAttribute('fill') ?? 'none';
  const opacity = String(patch.fillOpacity !== undefined
    ? patch.fillOpacity / 100
    : num(path.getAttribute('data-slot-fill-opacity') ?? bg.getAttribute('fill-opacity'), 1));
  const fillVal = isNoPaint(fill) ? 'none' : fill;
  path.setAttribute('data-original-fill', fillVal);
  path.setAttribute('data-slot-fill-opacity', opacity);
  path.setAttribute('data-original-fill-opacity', opacity); // used when the image is moved or turned
  getAllSlotPatterns(frame, pattern.id).forEach((copy) => {
    applySvgGradientOrSolid({
      targetEl: ensureSlotBackground(frame, copy, path),
      fillVal,
      fillOp: opacity,
      idPrefix: `grad-${pattern.id}-bg`,
      doc: frame.ownerDocument,
      svgRoot: frame.closest('svg'),
    });
  });
};

/** `patch` holds only what was edited; `base` is used for a slot that had no border yet. */
export const setSlotStroke = (frame, path, patch, base) => {
  const now = readStroke(frame, path);
  const s = { ...(isNoPaint(now.stroke) ? base : now), ...patch };
  if (patch.stroke === undefined) s.stroke = now.stroke;
  const visible = !isNoPaint(s.stroke);
  const width = visible ? (s.strokeWidth > 0 || patch.strokeWidth !== undefined ? s.strokeWidth : 2.5) : 0;
  const pos = s.strokePosition || 'Outside';
  const drawn = pos === 'Center' ? width : width * 2;
  const order = pos === 'Outside' ? 'stroke fill' : (pos === 'Inside' ? 'fill stroke' : 'normal');

  // The Inside / Outside border is drawn by an outline next to the slot, found by this id
  if (!path.id) path.id = `slot-${getSlotId(path)}`;
  path.removeAttribute('data-original-stroke');
  Object.entries({
    stroke: visible ? s.stroke : 'none',
    'stroke-opacity': s.strokeOpacity / 100,
    'stroke-width': drawn,
    'data-stroke-width': width,
    'data-stroke-position': pos,
    'vector-effect': 'non-scaling-stroke',
    'stroke-dasharray': s.dash || 'none',
    'stroke-linecap': s.linecap,
    'stroke-linejoin': s.linecap === 'round' ? 'round' : 'miter',
    'paint-order': order,
  }).forEach(([name, v]) => path.setAttribute(name, String(v)));
  path.style.paintOrder = order;
};

/** A border on the frame itself would be inherited by the partition masks and slot backgrounds. */
export const clearFrameStroke = (frame) => {
  ['stroke', 'stroke-opacity', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'vector-effect',
    'data-stroke-color', 'data-stroke-width', 'data-stroke-position'].forEach((name) => frame.removeAttribute(name));
};

/** Space between the slots: cuts a line of this width along the edge of every slot. */
export const setFrameGap = (frame, gap) => {
  const doc = frame.ownerDocument;
  let defs = frame.querySelector('defs');
  if (!defs) {
    defs = doc.createElementNS(SVG_NS, 'defs');
    frame.insertBefore(defs, frame.firstChild);
  }
  frame.setAttribute('data-frame-gap', String(gap));
  getSlotPaths(frame).forEach((path, i) => {
    const maskId = `gap-mask-${frame.id || 'frame'}-${i}`;
    let mask = defs.querySelector(`mask[id="${CSS.escape(maskId)}"]`);
    if (!(gap > 0)) {
      path.removeAttribute('mask');
      mask?.remove();
      return;
    }
    if (!mask) {
      mask = doc.createElementNS(SVG_NS, 'mask');
      mask.id = maskId;
      defs.appendChild(mask);
    }
    mask.replaceChildren();
    const area = { x: -5000, y: -5000, width: 10000, height: 10000 };
    mask.setAttribute('maskUnits', 'userSpaceOnUse');
    Object.entries(area).forEach(([name, v]) => mask.setAttribute(name, v));
    const all = doc.createElementNS(SVG_NS, 'rect');
    Object.entries({ ...area, fill: 'white', stroke: 'none' }).forEach(([name, v]) => all.setAttribute(name, v));
    const line = doc.createElementNS(SVG_NS, path.tagName);
    GEOMETRY.forEach((name) => { if (path.hasAttribute(name)) line.setAttribute(name, path.getAttribute(name)); });
    Object.entries({ fill: 'none', stroke: 'black', 'stroke-width': gap, 'stroke-opacity': 1, 'stroke-dasharray': 'none', 'stroke-linejoin': 'round' })
      .forEach(([name, v]) => line.setAttribute(name, v));
    mask.append(all, line);
    path.setAttribute('mask', `url(#${maskId})`);
  });
};

export const setSlotRadius = (path, radius) => {
  if (path.tagName.toLowerCase() !== 'rect') return;
  ['rx', 'ry'].forEach((name) => {
    if (radius > 0) path.setAttribute(name, radius);
    else path.removeAttribute(name);
  });
};
