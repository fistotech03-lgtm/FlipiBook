/**
 * designElements.js
 * Design tools write pictures and masks in ways the editor has no controls for: a picture is a
 * rectangle filled with a pattern, a mask is a group around two layers. This turns them into the
 * editor's own elements (image, shape masked with an image) that look the same, so their
 * properties work. Anything that can't be matched exactly is left as it is.
 */
import { updateShapeMaskTransform } from '../LeftActionMenu/Elements/utils/shapeMaskUtils';
import { syncFilters } from '../PageEditorModule/svgFilterUtils';

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';
const SHAPES = ['rect', 'path', 'circle', 'ellipse', 'polygon'];
const DRAWN = [...SHAPES, 'image', 'line', 'polyline', 'text', 'use', 'foreignobject', 'g'];

const tagOf = (el) => (el?.tagName || '').toLowerCase();
const num = (el, name, fallback = 0) => {
  const v = parseFloat(el.getAttribute(name));
  return Number.isFinite(v) ? v : fallback;
};
const round = (n) => +n.toFixed(4);
const refOf = (value) => (value || '').match(/url\(\s*['"]?#([^'")]+)/)?.[1] || null;
const byId = (root, id) => (id ? root.querySelector(`[id="${CSS.escape(id)}"]`) : null);
const hrefOf = (el) => el.getAttribute('href') || el.getAttributeNS(XLINK_NS, 'href') || el.getAttribute('xlink:href') || '';
const drawnChildren = (el) => Array.from(el.children).filter((c) => DRAWN.includes(tagOf(c)));
const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance;
const randomId = () => Math.random().toString(36).slice(2, 9);

const ownMatrix = (el) => {
  const m = el.transform?.baseVal?.consolidate()?.matrix;
  return m ? new DOMMatrix([m.a, m.b, m.c, m.d, m.e, m.f]) : new DOMMatrix();
};

const isTurned = (el) => {
  const m = ownMatrix(el);
  return Math.abs(m.b) > 1e-6 || Math.abs(m.c) > 1e-6;
};

const boxOf = (el) => {
  const b = el.getBBox();
  return b.width > 0 && b.height > 0 ? { x: round(b.x), y: round(b.y), w: round(b.width), h: round(b.height) } : null;
};

/** The box an <image> covers after `matrix`, or null when it is turned, skewed or mirrored. */
const placedImage = (image, matrix) => {
  if (Math.abs(matrix.b) > 1e-6 || Math.abs(matrix.c) > 1e-6 || matrix.a <= 0 || matrix.d <= 0) return null;
  const w = num(image, 'width');
  const h = num(image, 'height');
  const href = hrefOf(image);
  if (!(w > 0) || !(h > 0) || !href) return null;
  return {
    href,
    name: image.getAttribute('data-name') || '',
    par: image.getAttribute('preserveAspectRatio') || 'xMidYMid meet',
    naturalW: w,
    naturalH: h,
    x: matrix.a * num(image, 'x') + matrix.e,
    y: matrix.d * num(image, 'y') + matrix.f,
    w: matrix.a * w,
    h: matrix.d * h
  };
};

/** The picture an element shows (its own, or the one in its pattern fill) and where it sits. */
const pictureOf = (root, el) => {
  if (tagOf(el) === 'image') {
    // A turned image keeps its transform; any other transform becomes part of its box
    return placedImage(el, isTurned(el) ? new DOMMatrix() : ownMatrix(el));
  }
  if (!SHAPES.includes(tagOf(el))) return null;
  const pattern = byId(root, refOf(el.getAttribute('fill')));
  const box = pattern && tagOf(pattern) === 'pattern' ? boxOf(el) : null;
  if (!box || pattern.hasAttribute('viewBox')) return null;
  const parts = drawnChildren(pattern);
  if (parts.length !== 1) return null;

  let matrix = new DOMMatrix();
  const inBox = pattern.getAttribute('patternContentUnits') === 'objectBoundingBox';
  if (inBox) {
    // Smaller tiles repeat: that is a texture, not a picture
    if (num(pattern, 'width') < 0.999 || num(pattern, 'height') < 0.999 || pattern.getAttribute('patternTransform')) return null;
    matrix = new DOMMatrix([box.w, 0, 0, box.h, box.x, box.y]);
  } else {
    if (pattern.getAttribute('patternUnits') !== 'userSpaceOnUse') return null;
    const own = pattern.patternTransform?.baseVal?.consolidate()?.matrix;
    if (own) matrix = new DOMMatrix([own.a, own.b, own.c, own.d, own.e, own.f]);
    const x = matrix.a * num(pattern, 'x') + matrix.e;
    const y = matrix.d * num(pattern, 'y') + matrix.f;
    const slack = Math.max(box.w, box.h) * 0.002;
    const oneTile = x <= box.x + slack && y <= box.y + slack &&
      x + matrix.a * num(pattern, 'width') >= box.x + box.w - slack &&
      y + matrix.d * num(pattern, 'height') >= box.y + box.h - slack;
    if (!oneTile) return null;
    matrix = matrix.translate(num(pattern, 'x'), num(pattern, 'y'));
  }

  let image = parts[0];
  matrix = matrix.multiply(ownMatrix(image));
  if (tagOf(image) === 'use') {
    matrix = matrix.translate(num(image, 'x'), num(image, 'y'));
    image = byId(root, hrefOf(image).replace(/^#/, ''));
    if (tagOf(image) !== 'image') return null;
    matrix = matrix.multiply(ownMatrix(image));
  } else if (tagOf(image) !== 'image') return null;
  return placedImage(image, matrix);
};

/** A rectangle, also when it was written as a path. */
const isRectangle = (el, box) => {
  const tag = tagOf(el);
  if (tag === 'rect' || tag === 'image') return true;
  if (tag !== 'path') return false;
  const d = el.getAttribute('d') || '';
  if (/[^MLHVZmlhvz\d\s,.eE+-]/.test(d) || (d.match(/m/gi) || []).length !== 1 || typeof el.getTotalLength !== 'function') return false;
  const slack = Math.max(box.w, box.h) * 0.002;
  const length = el.getTotalLength();
  if (!near(length, 2 * (box.w + box.h), slack * 4)) return false;
  // Every point of the outline lies on an edge of the box
  for (let i = 0; i < 24; i++) {
    const p = el.getPointAtLength((length * i) / 24);
    const onEdge = near(p.x, box.x, slack) || near(p.x, box.x + box.w, slack) || near(p.y, box.y, slack) || near(p.y, box.y + box.h, slack);
    if (!onEdge) return false;
  }
  return true;
};

/** Which of the image panel's fit types shows the picture the way it is now. */
const fitOf = (pic, box) => {
  const slack = Math.max(box.w, box.h) * 0.006;
  const same = near(pic.x, box.x, slack) && near(pic.y, box.y, slack) && near(pic.w, box.w, slack) && near(pic.h, box.h, slack);
  if (!/none/.test(pic.par)) return same && /xMidYMid|^\s*(meet|slice)/.test(pic.par) ? (/slice/.test(pic.par) ? 'Fill' : 'Fit') : null;
  const centred = near(pic.x + pic.w / 2, box.x + box.w / 2, slack) && near(pic.y + pic.h / 2, box.y + box.h / 2, slack);
  const inShape = Math.abs((pic.w / pic.naturalW) / (pic.h / pic.naturalH) - 1) < 0.008;
  if (centred && inShape) {
    const wide = near(pic.w, box.w, slack);
    const tall = near(pic.h, box.h, slack);
    if ((wide && pic.h >= box.h - slack) || (tall && pic.w >= box.w - slack)) return 'Fill';
    if ((wide && pic.h < box.h) || (tall && pic.w < box.w)) return 'Fit';
  }
  if (same) return 'Stretch';
  return 'Crop';
};

const outline = (x, y, w, h, r) => {
  const p = (px, py) => `${round(px)},${round(py)}`;
  const [right, bottom] = [x + w, y + h];
  if (!(r > 0)) return `M ${p(x, y)} L ${p(right, y)} L ${p(right, bottom)} L ${p(x, bottom)} L ${p(x, y)} Z`;
  const turn = `A ${round(r)} ${round(r)} 0 0 1`;
  return [
    `M ${p(x + r, y)} L ${p(right - r, y)}`, `${turn} ${p(right, y + r)} L ${p(right, bottom - r)}`,
    `${turn} ${p(right - r, bottom)} L ${p(x + r, bottom)}`, `${turn} ${p(x, bottom - r)} L ${p(x, y + r)}`,
    `${turn} ${p(x + r, y)} Z`
  ].join(' ');
};

const defsOf = (root) => {
  let defs = root.querySelector('defs');
  if (!defs) {
    defs = root.ownerDocument.createElementNS(SVG_NS, 'defs');
    root.insertBefore(defs, root.firstChild);
  }
  return defs;
};

const setAll = (el, attrs) => Object.entries(attrs).forEach(([k, v]) => {
  if (v !== null && v !== undefined) el.setAttribute(k, String(v));
});

/** A rectangle with a picture → the editor's image group (see insertImageIntoPage). */
const toImage = (root, el, pic, { tint } = {}) => {
  const doc = root.ownerDocument;
  let box = tagOf(el) === 'image' ? { x: pic.x, y: pic.y, w: pic.w, h: pic.h } : boxOf(el);
  const fit = fitOf(pic, box);
  if (!fit) return null;

  const stroke = el.getAttribute('stroke');
  const strokeWidth = stroke && stroke !== 'none' ? num(el, 'stroke-width', 1) : 0;
  if (strokeWidth > 0 && refOf(stroke)) return null;
  if (num(el, 'fill-opacity', 1) !== 1) return null;
  const radius = Math.min(num(el, 'rx', num(el, 'ry')), box.w / 2, box.h / 2);

  if (fit === 'Crop') {
    const x = Math.max(box.x, pic.x);
    const y = Math.max(box.y, pic.y);
    const shown = { x, y, w: Math.min(box.x + box.w, pic.x + pic.w) - x, h: Math.min(box.y + box.h, pic.y + pic.h) - y };
    if (!(shown.w > 0) || !(shown.h > 0)) return null;
    const slack = Math.max(box.w, box.h) * 0.006;
    const covers = near(shown.w, box.w, slack) && near(shown.h, box.h, slack);
    if (!covers && (strokeWidth > 0 || radius > 0)) return null;
    box = shown;
  }

  const group = doc.createElementNS(SVG_NS, 'g');
  const id = `image-group-${randomId()}`;
  setAll(group, {
    id,
    'data-type': 'image',
    'data-is-image-group': 'true',
    'data-name': el.getAttribute('data-name') || 'Image',
    'data-object-fit': fit
  });
  ['transform', 'filter', 'mask', 'clip-path', 'data-hidden', 'display', 'visibility'].forEach((name) => {
    if (el.hasAttribute(name) && !(name === 'transform' && tagOf(el) === 'image' && !isTurned(el))) group.setAttribute(name, el.getAttribute(name));
  });

  const image = doc.createElementNS(SVG_NS, 'image');
  image.id = `image-${randomId()}`;
  image.setAttribute('href', pic.href);
  image.setAttribute('data-name', 'Image');
  const place = fit === 'Crop' ? pic : box;
  setAll(image, { x: round(place.x), y: round(place.y), width: round(place.w), height: round(place.h) });
  image.setAttribute('preserveAspectRatio', { Fit: 'xMidYMid meet', Fill: 'xMidYMid slice' }[fit] || 'none');
  const css = [`object-fit: ${{ Fit: 'contain', Fill: 'cover' }[fit] || 'fill'} !important`];

  const opacity = num(el, 'opacity', 1);
  if (opacity !== 1) {
    group.setAttribute('data-effect-opacity', String(Math.round(opacity * 100)));
    image.setAttribute('opacity', String(opacity));
    css.push(`opacity: ${opacity} !important`);
  }
  if (tint === 'black') {
    group.setAttribute('data-effect-exposure', '-100');
    css.push('filter: brightness(0%) contrast(100%) saturate(100%) !important');
  }
  if (radius > 0) {
    ['tl', 'tr', 'br', 'bl'].forEach((c) => group.setAttribute(`data-effect-radius-${c}`, String(round(radius))));
    if (fit !== 'Crop') css.push(`border-radius: ${round(radius)}px !important`, `clip-path: inset(0% round ${round(radius)}px) !important`, 'transform-box: fill-box !important');
  }
  image.setAttribute('style', `${css.join('; ')};`);

  const content = doc.createElementNS(SVG_NS, 'g');
  setAll(content, { class: 'image-inner-content', 'data-name': 'Image Content' });
  content.appendChild(image);
  group.appendChild(content);

  if (fit === 'Crop') {
    setAll(group, {
      'data-crop-underlying-fit': 'Fill',
      'data-crop-orig-x': round(pic.x), 'data-crop-orig-y': round(pic.y),
      'data-crop-orig-w': round(pic.w), 'data-crop-orig-h': round(pic.h),
      'data-crop-data': JSON.stringify({
        left: ((box.x - pic.x) / pic.w) * 100, top: ((box.y - pic.y) / pic.h) * 100,
        width: (box.w / pic.w) * 100, height: (box.h / pic.h) * 100, offX: 0, offY: 0, scale: 1
      })
    });
    ['crop-clip', 'crop-group-clip'].forEach((name) => {
      const clip = doc.createElementNS(SVG_NS, 'clipPath');
      setAll(clip, { id: `${name}-${id}`, clipPathUnits: 'userSpaceOnUse' });
      const shape = doc.createElementNS(SVG_NS, 'path');
      shape.setAttribute('d', outline(box.x, box.y, box.w, box.h, radius));
      clip.appendChild(shape);
      defsOf(root).appendChild(clip);
    });
    content.setAttribute('clip-path', `url(#crop-group-clip-${id})`);
  }

  if (strokeWidth > 0) {
    const dash = el.getAttribute('stroke-dasharray') || 'none';
    const cap = el.getAttribute('stroke-linecap') || 'butt';
    const strokeOpacity = el.getAttribute('stroke-opacity') || '1';
    setAll(group, {
      'data-stroke-color': stroke, 'data-stroke-width': +strokeWidth.toFixed(2), 'data-stroke-opacity': strokeOpacity,
      'data-stroke-position': 'Center', 'data-stroke-dasharray': dash, 'data-stroke-type': 'solid', 'stroke-linecap': cap
    });
    const border = doc.createElementNS(SVG_NS, 'path');
    setAll(border, {
      class: 'svg-image-stroke-overlay', d: outline(box.x, box.y, box.w, box.h, radius), fill: 'none',
      stroke, 'stroke-width': +strokeWidth.toFixed(2), 'stroke-opacity': strokeOpacity,
      'data-img-stroke-position': 'Center', 'stroke-linecap': cap, 'stroke-linejoin': cap === 'round' ? 'round' : 'miter',
      'stroke-dasharray': dash === 'none' ? null : dash, 'data-name': 'Stroke', style: 'pointer-events: none;'
    });
    group.appendChild(border);
  }

  el.replaceWith(group);
  return group;
};

/** Any other shape with a picture → the editor's shape masked with an image (see applyShapeImageMask). */
const toMaskedShape = (root, el, pic) => {
  const box = boxOf(el);
  if (!box || !/none/.test(pic.par)) return null;
  const k = Math.max(box.w / pic.naturalW, box.h / pic.naturalH);
  const zoom = pic.w / (pic.naturalW * k);
  // The masked picture always keeps its shape
  if (Math.abs(pic.h / (pic.naturalH * k) / zoom - 1) > 0.02) return null;

  const doc = root.ownerDocument;
  if (!el.id) el.id = `shape-${randomId()}`;
  const pattern = doc.createElementNS(SVG_NS, 'pattern');
  pattern.id = `pattern-${el.id}`;
  const image = doc.createElementNS(SVG_NS, 'image');
  image.setAttribute('href', pic.href);
  pattern.appendChild(image);
  defsOf(root).appendChild(pattern);

  const kb = /^data:[^,]+;base64,/.test(pic.href) ? Math.round((pic.href.length * 0.75) / 1024) : 0;
  const size = kb > 1024 ? `${(kb / 1024).toFixed(1)}MB` : `${kb}KB`;
  setAll(el, {
    fill: `url(#${pattern.id})`,
    'data-type': 'shape',
    'data-mask-enabled': 'true',
    // Only seen once the picture is removed. A see-through picture must not get a colour behind it.
    'data-original-fill': /^data:image\/jpe?g/i.test(pic.href) ? '#D9D9D9' : 'none',
    'data-original-fill-opacity': '1',
    'data-slot-image-name': pic.name || el.getAttribute('data-name') || 'Image',
    'data-slot-image-meta': `${Math.round(pic.naturalW)} X ${Math.round(pic.naturalH)}${kb ? ` • ${size}` : ''}`
  });
  updateShapeMaskTransform({
    selectedElement: el,
    panX: (pic.x + pic.w / 2 - box.x - box.w / 2) / box.w,
    panY: (pic.y + pic.h / 2 - box.y - box.h / 2) / box.h,
    zoom,
    angle: 0,
    doc
  });
  return el;
};

const adoptPicture = (root, el, pic, options) => {
  const box = tagOf(el) === 'image' ? pic : boxOf(el);
  if (!box) return null;
  return (isRectangle(el, box) && toImage(root, el, pic, options)) || (tagOf(el) !== 'image' && !options?.tint ? toMaskedShape(root, el, pic) : null);
};

/** A rectangle written as a path → a rectangle, so it gets a corner radius. */
const adoptRectangle = (root, el) => {
  const box = boxOf(el);
  if (!box || !/z\s*$/i.test(el.getAttribute('d') || '') || !isRectangle(el, box)) return;
  const rect = root.ownerDocument.createElementNS(SVG_NS, 'rect');
  Array.from(el.attributes).forEach(({ name, value }) => {
    if (name !== 'd' && !name.includes(':')) rect.setAttribute(name, value);
  });
  setAll(rect, { x: box.x, y: box.y, width: box.w, height: box.h });
  el.replaceWith(rect);
};

const isPlain = (el) => ['opacity', 'filter', 'mask', 'clip-path'].every((name) => !el.hasAttribute(name)) &&
  !/opacity|filter|mask|clip-path|blend/.test(el.getAttribute('style') || '');

/** The only thing drawn inside a group, through plain groups around it. */
const onlyLayer = (group) => {
  let el = group;
  while (tagOf(el) === 'g') {
    const parts = drawnChildren(el);
    if (parts.length !== 1 || (el !== group && !isPlain(el)) || (el !== group && el.hasAttribute('transform'))) return null;
    [el] = parts;
  }
  return el;
};

const colorOf = (value) => {
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.fillStyle = '#010203';
  ctx.fillStyle = value || '#000000';
  return ctx.fillStyle;
};

/** A masked group that is really one picture in a shape → that picture / shape. */
const adoptMaskGroup = (root, holder) => {
  const isMask = holder.hasAttribute('mask');
  if (isMask && holder.hasAttribute('clip-path')) return;
  if (holder.hasAttribute('opacity') || holder.hasAttribute('filter')) return;
  const source = byId(root, refOf(holder.getAttribute(isMask ? 'mask' : 'clip-path')));
  const parts = source ? drawnChildren(source) : [];
  const layer = tagOf(holder) === 'g' ? onlyLayer(holder) : holder;
  if (parts.length !== 1 || !layer || layer === source || tagOf(holder) === 'text') return;
  const units = source.getAttribute(isMask ? 'maskContentUnits' : 'clipPathUnits');
  if (units === 'objectBoundingBox' || !SHAPES.includes(tagOf(parts[0]))) return;
  const holderMatrix = holder.getAttribute('transform');
  if (layer !== holder && !isPlain(layer)) return;

  // Works on a copy: the mask itself may be used elsewhere
  const shape = parts[0].cloneNode(true);
  shape.id = `shape-${randomId()}`;
  source.appendChild(shape);
  const giveUp = () => { shape.remove(); };

  const alpha = /alpha/.test(source.getAttribute('mask-type') || source.style?.maskType || source.getAttribute('style') || '');
  const outer = holder.parentElement;
  const wrapper = tagOf(outer) === 'g' && outer.getAttribute('data-type') !== 'frame' && drawnChildren(outer).length === 1 && isPlain(outer) && !outer.hasAttribute('transform')
    ? outer : holder;
  const name = wrapper.getAttribute('data-name') || layer.getAttribute('data-name');
  const finish = (options, pic) => {
    if (holderMatrix && holderMatrix !== shape.getAttribute('transform')) {
      if (shape.hasAttribute('transform')) return giveUp();
      shape.setAttribute('transform', holderMatrix);
    }
    if (name) shape.setAttribute('data-name', name);
    wrapper.parentNode.insertBefore(shape, wrapper);
    const done = adoptPicture(root, shape, pic, options);
    if (!done) return giveUp();
    wrapper.remove();
    return done;
  };

  const maskPicture = isMask ? pictureOf(root, shape) : null;
  if (maskPicture) {
    // A picture's own outline filled with one colour. Black can be done with the image's Exposure.
    const solid = tagOf(layer) === 'rect' && !layer.hasAttribute('transform') && !layer.hasAttribute('rx') && colorOf(layer.getAttribute('fill')) === '#000000' &&
      num(layer, 'fill-opacity', 1) === 1 && !(layer.getAttribute('stroke') && layer.getAttribute('stroke') !== 'none');
    const cover = solid ? boxOf(layer) : null;
    const box = boxOf(shape);
    const slack = box ? Math.max(box.w, box.h) * 0.006 : 0;
    const covered = cover && box && !shape.hasAttribute('transform') && cover.x <= box.x + slack && cover.y <= box.y + slack &&
      cover.x + cover.w >= box.x + box.w - slack && cover.y + cover.h >= box.y + box.h - slack;
    if (!alpha || !covered) return giveUp();
    return finish({ tint: 'black' }, maskPicture);
  }

  // A plain shape that cuts a picture
  const layerMatrix = tagOf(layer) === 'image' && !isTurned(layer) ? null : layer.getAttribute('transform');
  const layerPicture = layerMatrix || shape.hasAttribute('transform') ? null : pictureOf(root, layer);
  const box = layerPicture ? boxOf(shape) : null;
  if (!box) return giveUp();
  if (isMask) {
    const color = colorOf(shape.getAttribute('fill'));
    if (refOf(shape.getAttribute('fill')) || (!alpha && color !== '#ffffff') || !isPlain(shape) || num(shape, 'fill-opacity', 1) !== 1) return giveUp();
  }
  if ((shape.getAttribute('stroke') || 'none') !== 'none' || (layer.getAttribute('stroke') || 'none') !== 'none') return giveUp();
  // The picture's own box must reach the edges of the cut
  const layerBox = tagOf(layer) === 'image' ? layerPicture : boxOf(layer);
  const slack = Math.max(box.w, box.h) * 0.006;
  if (!layerBox || layerBox.x > box.x + slack || layerBox.y > box.y + slack ||
    layerBox.x + layerBox.w < box.x + box.w - slack || layerBox.y + layerBox.h < box.y + box.h - slack) return giveUp();
  shape.setAttribute('fill', '#ffffff');
  return finish(undefined, layerPicture);
};

/** One shadow as Figma writes it (alpha → spread → offset → blur → colour), or null. */
const readShadow = (steps) => {
  const tags = steps.map(tagOf).join(' ');
  if (!/^fecolormatrix( femorphology)?( feoffset)?( fegaussianblur)?( fecomposite)? fecolormatrix$/.test(tags) || steps[0].getAttribute('in') !== 'SourceAlpha') return null;
  const step = (tag) => steps.find((s) => tagOf(s) === tag);
  const cut = step('fecomposite')?.getAttribute('operator');
  if (cut && cut !== 'out' && cut !== 'arithmetic') return null;
  const inner = cut === 'arithmetic';
  const m = (steps[steps.length - 1].getAttribute('values') || '').trim().split(/[\s,]+/).map(Number);
  if (m.length !== 20 || [0, 1, 2, 5, 6, 7, 10, 11, 12].some((i) => m[i] !== 0)) return null;
  const spread = step('femorphology');
  const grows = spread?.getAttribute('operator') === (inner ? 'erode' : 'dilate');
  const hex = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0');
  const size = (v) => +v.toFixed(2);
  return {
    kind: inner ? 'inner-shadow' : 'drop-shadow',
    x: size(step('feoffset') ? num(step('feoffset'), 'dx') : 0),
    y: size(step('feoffset') ? num(step('feoffset'), 'dy') : 0),
    blur: size(step('fegaussianblur') ? num(step('fegaussianblur'), 'stdDeviation') : 0),
    spread: size(spread ? num(spread, 'radius') * (grows ? 1 : -1) : 0),
    color: `#${hex(m[4])}${hex(m[9])}${hex(m[14])}`,
    opacity: Math.round(m[18] * 100)
  };
};

/** The effects in a filter when all of them exist in the editor (one of each kind), or null. */
const readEffects = (filter) => {
  const found = {};
  let steps = [];
  for (const step of Array.from(filter.children)) {
    const tag = tagOf(step);
    if (tag === 'feflood' && num(step, 'flood-opacity', 1) === 0) continue;
    if (tag !== 'feblend') { steps.push(step); continue; }
    if (step.hasAttribute('mode') && step.getAttribute('mode') !== 'normal') return null;
    if (steps.length) {
      const shadow = readShadow(steps);
      if (!shadow || found[shadow.kind]) return null;
      found[shadow.kind] = shadow;
      steps = [];
    }
  }
  if (steps.length) {
    if (steps.length !== 1 || tagOf(steps[0]) !== 'fegaussianblur') return null;
    found.blur = +num(steps[0], 'stdDeviation').toFixed(2);
  }
  return Object.keys(found).length ? found : null;
};

/** Shadows and blur of a design → the editor's own effects, so the panel can change them. */
const adoptEffects = (root, holder) => {
  const filter = byId(root, refOf(holder.getAttribute('filter')));
  const box = filter && tagOf(filter) === 'filter' ? boxOf(holder) : null;
  if (!box) return;
  const effects = filter.getAttribute('primitiveUnits') === 'objectBoundingBox' ? null : readEffects(filter);
  if (!effects) {
    // Drawn as it is, but the area it covers has to move and grow with the layer
    if (filter.getAttribute('filterUnits') !== 'userSpaceOnUse') return;
    const own = filter.cloneNode(true);
    own.id = `${filter.id}-${randomId()}`;
    setAll(own, {
      filterUnits: 'objectBoundingBox',
      x: round((num(filter, 'x') - box.x) / box.w), y: round((num(filter, 'y') - box.y) / box.h),
      width: round(num(filter, 'width') / box.w), height: round(num(filter, 'height') / box.h)
    });
    filter.after(own);
    holder.setAttribute('filter', `url(#${own.id})`);
    return;
  }

  // Figma wraps every layer that has an effect in a group of its own
  let target = holder;
  const [layer, ...others] = tagOf(holder) === 'g' && holder.getAttribute('data-is-image-group') !== 'true' ? drawnChildren(holder) : [];
  const bare = ['transform', 'opacity', 'mask', 'clip-path', 'style'].every((name) => !holder.hasAttribute(name));
  if (layer && !others.length && bare && SHAPES.includes(tagOf(layer)) && !layer.hasAttribute('filter') && !layer.hasAttribute('transform')) {
    ['fill', 'stroke'].forEach((name) => {
      if (holder.hasAttribute(name) && !layer.hasAttribute(name)) layer.setAttribute(name, holder.getAttribute(name));
    });
    holder.replaceWith(layer);
    target = layer;
  }
  if (!target.id) target.id = `effect-${randomId()}`;
  target.removeAttribute('filter');
  ['drop-shadow', 'inner-shadow'].forEach((kind) => {
    if (!effects[kind]) return;
    target.setAttribute(`data-effect-${kind}`, 'true');
    ['x', 'y', 'blur', 'spread', 'color', 'opacity'].forEach((name) => target.setAttribute(`data-effect-${kind}-${name}`, String(effects[kind][name])));
  });
  if (effects.blur) setAll(target, { 'data-effect-blur': 'true', 'data-effect-blur-value': effects.blur, 'data-effect-blur-spread': 0 });
  syncFilters({ querySelector: () => root, createElementNS: (ns, name) => root.ownerDocument.createElementNS(ns, name) }, target);
};

/** Definitions nothing points to any more (a converted picture leaves its pattern and data behind). */
const removeUnusedPictures = (root) => {
  const used = () => {
    const ids = new Set();
    root.querySelectorAll('*').forEach((el) => {
      Array.from(el.attributes).forEach(({ name, value }) => {
        if (/href$/.test(name)) { if (value.startsWith('#')) ids.add(value.slice(1)); } else if (value.includes('url(')) {
          for (const m of value.matchAll(/url\(\s*['"]?#([^'")]+)/g)) ids.add(m[1]);
        }
      });
    });
    return ids;
  };
  ['mask', 'pattern', 'filter', 'image'].forEach((tag) => {
    const ids = used();
    root.querySelectorAll(tag === 'image' ? 'defs > image' : tag).forEach((el) => {
      if (el.id && !ids.has(el.id)) el.remove();
    });
  });
};

/**
 * Converts the pictures and masks of `root` (an <svg>, in or out of a page) in place.
 * `scope` limits it to one part of the page.
 */
export const adoptDesignElements = (root, scope = root) => {
  if (typeof document === 'undefined' || !root || !document.body) return;
  if (!root.querySelector('image, path, [filter]')) return;

  // Sizes can only be measured in a document that is on screen
  const homeDoc = root.ownerDocument;
  const home = root.isConnected && homeDoc === document ? null : { parent: root.parentNode, next: root.nextSibling };
  let host = null;
  if (home) {
    host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-100000px;top:0;width:800px;height:800px;visibility:hidden;pointer-events:none;';
    host.appendChild(document.adoptNode(root));
    document.body.appendChild(host);
  }
  const isDrawn = (el) => el.isConnected && !el.closest('defs, mask, clipPath, pattern, symbol, marker, [data-is-image-group="true"], foreignObject');
  const attempt = (el, convert) => {
    try {
      if (isDrawn(el)) convert(el);
    } catch (err) {
      console.warn('[designElements] left as it is:', el.id, err);
    }
  };
  try {
    Array.from(scope.querySelectorAll('[mask], [clip-path]')).reverse().forEach((el) => attempt(el, () => adoptMaskGroup(root, el)));
    Array.from(scope.querySelectorAll('image, [fill^="url("]')).forEach((el) => attempt(el, () => {
      if (el.getAttribute('data-mask-enabled') === 'true') return;
      const pic = pictureOf(root, el);
      if (pic) adoptPicture(root, el, pic);
    }));
    scope.querySelectorAll('path').forEach((el) => attempt(el, () => adoptRectangle(root, el)));
    scope.querySelectorAll('[filter^="url("]').forEach((el) => attempt(el, () => adoptEffects(root, el)));
    removeUnusedPictures(root);
  } finally {
    if (home) {
      const back = homeDoc.adoptNode(root);
      if (home.parent) home.parent.insertBefore(back, home.next);
      host.remove();
    }
  }
};
