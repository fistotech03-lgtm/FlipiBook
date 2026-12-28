/**
 * textStroke.js
 * Clean outside stroke for text boxes.
 *
 * Browsers draw -webkit-text-stroke with sharp (miter) joins and ignore stroke-linejoin on HTML text.
 * Fonts whose letters are built from overlapping shapes (Outfit "z", "r"…) then get spikes and notches.
 * An outside stroke is drawn here as unblurred copies of the text around the letters instead, which
 * gives an even outline with rounded joins and stays sharp at any zoom, in preview and in exports.
 *
 * "Square" corners (data-stroke-corner="square") use the browser's own stroke, which has sharp corners.
 *
 * The real width is kept in --text-stroke-width, because the native width is 0 while this is active.
 */

const WIDTH_VAR = '--text-stroke-width';
const BASE_SHADOW_VAR = '--text-stroke-base-shadow'; // the text's own shadow (e.g. from a preset)
const NATIVE_WIDTH = '-webkit-text-stroke-width';
const NATIVE_COLOR = '-webkit-text-stroke-color';
const MIRRORED = ['paint-order', NATIVE_WIDTH, NATIVE_COLOR, WIDTH_VAR, BASE_SHADOW_VAR, 'text-shadow'];

const setProp = (el, prop, value) => {
  if (el.style.getPropertyValue(prop) === value && el.style.getPropertyPriority(prop) === 'important') return;
  el.style.setProperty(prop, value, 'important');
};

/** Stroke width from an inline or computed style, whichever way the stroke is drawn. */
export const readTextStrokeWidth = (style) => (
  style?.getPropertyValue?.(WIDTH_VAR)?.trim() || style?.getPropertyValue?.(NATIVE_WIDTH) || ''
);

/** Set the stroke width of one element (follow with renderTextStroke on its text box). */
export const writeTextStrokeWidth = (el, width) => {
  el.style.setProperty(WIDTH_VAR, width, 'important');
  el.style.setProperty(NATIVE_WIDTH, width, 'important');
};

const isOpaque = (color) => {
  if (!color || color === 'transparent') return false;
  const alpha = color.includes('/')
    ? color.split('/')[1]
    : (color.match(/^rgba\((?:[^,]+,){3}([^)]+)\)$/) || [])[1];
  return alpha === undefined || parseFloat(alpha) >= 0.999;
};

/**
 * Copies on the outer edge. About one screen pixel apart looks smooth, but every copy is drawn again
 * on each zoom step, so the number is limited by how much text is on screen (see syncTextStrokes).
 */
const MIN_COPIES = 16;
const MAX_COPIES = 256;
const MAX_DRAWN_LETTERS = 100000; // letters on screen x copies
const copyLimits = new WeakMap(); // text box -> most copies it may use

const copiesFor = (letters) => {
  let count = MAX_COPIES;
  while (count > MIN_COPIES && letters * count > MAX_DRAWN_LETTERS) count /= 2;
  return count;
};

const outerCopies = (width, scale, max) => {
  const needed = Math.PI * width * scale;
  let count = MIN_COPIES;
  while (count < needed && count < max) count *= 2;
  return count;
};

const outlineShadow = (width, color, fontSize, fontWeight, copies) => {
  const radius = width / 2; // same visible width as the native outside stroke
  // Copies must be closer together than the thinnest letter parts, or gaps would show
  const step = Math.max(fontSize * (fontWeight >= 400 ? 0.07 : 0.035), 0.5);
  const rings = Math.min(5, Math.max(1, Math.ceil(radius / step)));
  const shadows = [];
  for (let ring = rings; ring >= 1; ring--) {
    const r = (radius * ring) / rings;
    const count = ring === rings ? copies : Math.min(48, Math.max(8, Math.ceil((2 * Math.PI * r) / step)));
    for (let i = 0; i < count; i++) {
      const a = (2 * Math.PI * i) / count;
      shadows.push(`${color} ${+(r * Math.cos(a)).toFixed(3)}px ${+(r * Math.sin(a)).toFixed(3)}px 0px`);
    }
  }
  return shadows.join(', ');
};

const rendered = new WeakMap(); // element -> { key, shadow } last written, to skip unchanged text

/** Draw the stroke of a text box (<foreignObject>). Safe to call repeatedly. */
export const renderTextStroke = (box) => {
  const root = box?.firstElementChild;
  if (!root || !root.style) return;
  const elements = [root, ...root.querySelectorAll('*')].filter((el) => el.style && el.tagName.toLowerCase() !== 'br');
  if (!elements.some((el) => readTextStrokeWidth(el.style))) return;

  const isSquare = box.getAttribute('data-stroke-corner') === 'square';
  const matrix = box.getScreenCTM?.();
  const scale = (matrix ? Math.hypot(matrix.a, matrix.b) : 1) * (window.devicePixelRatio || 1);
  const maxCopies = copyLimits.get(box) || copiesFor(root.textContent.length);
  const states = new Map();

  elements.forEach((el) => {
    const parent = states.get(el.parentElement) || { width: 0, key: 'none' };
    const native = el.style.getPropertyValue(NATIVE_WIDTH);
    const own = parseFloat(native) > 0 ? native : readTextStrokeWidth(el.style);
    const width = own ? (parseFloat(own) || 0) : parent.width;

    const cs = window.getComputedStyle(el);
    const color = cs.getPropertyValue(NATIVE_COLOR);
    const clip = cs.getPropertyValue('-webkit-background-clip') || cs.backgroundClip;
    // Copies would show through see-through letters, and add up under a see-through stroke
    const useOutline = !isSquare && width > 0 && isOpaque(color) && clip !== 'text'
      && isOpaque(cs.getPropertyValue('-webkit-text-fill-color') || cs.color);
    const copies = outerCopies(width, scale, maxCopies);
    const key = useOutline ? `${width}|${color}|${cs.fontSize}|${cs.fontWeight}|${copies}` : `native|${width}`;
    states.set(el, { width, key });

    if (!own && (key === parent.key || width === 0)) return; // inherits the right thing

    const last = rendered.get(el);
    if (last && last.key === key && last.shadow === el.style.textShadow
      && parseFloat(native) === (useOutline ? 0 : width)) return;

    let base = el.style.getPropertyValue(BASE_SHADOW_VAR).trim();
    const hadOutline = Boolean(base);
    if (!base) base = el.style.textShadow || cs.getPropertyValue(BASE_SHADOW_VAR).trim() || 'none';

    setProp(el, 'paint-order', 'stroke fill'); // the letters always stay on top of their stroke
    setProp(el, WIDTH_VAR, `${width}px`);
    setProp(el, NATIVE_WIDTH, useOutline ? '0px' : `${width}px`);
    if (useOutline) {
      setProp(el, BASE_SHADOW_VAR, base);
      setProp(el, 'text-shadow', outlineShadow(width, color, parseFloat(cs.fontSize) || 16, parseFloat(cs.fontWeight) || 400, copies) + (base === 'none' ? '' : `, ${base}`));
    } else if (hadOutline || parent.key.indexOf('native') !== 0) {
      setProp(el, 'text-shadow', base);
    }
    rendered.set(el, { key, shadow: el.style.textShadow });
  });
};

const TEXT_BOXES = 'foreignObject[data-type="text"], foreignObject[data-sizing-mode]';
const SETTLE_MS = 250;
let page = null; // the page being watched

const watchPage = (svg) => {
  page?.observer.disconnect();
  const watched = { svg, dirty: new Set(svg.querySelectorAll(TEXT_BOXES)), view: '', movedAt: 0, viewChanged: true };
  watched.observer = new MutationObserver((records) => {
    records.forEach(({ target, addedNodes }) => {
      const box = target.closest?.(TEXT_BOXES);
      if (box) watched.dirty.add(box);
      else addedNodes.forEach((node) => {
        if (node.matches?.(TEXT_BOXES)) watched.dirty.add(node);
        node.querySelectorAll?.(TEXT_BOXES).forEach((el) => watched.dirty.add(el));
      });
    });
  });
  watched.observer.observe(svg, {
    subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'data-stroke-corner', 'data-type', 'data-sizing-mode']
  });
  page = watched;
};

/**
 * Keep the text strokes of a page drawn; called repeatedly. Only changed text boxes are looked at, and
 * the detail follows the zoom only once zooming / panning has stopped, so neither is slowed down.
 */
export const syncTextStrokes = (svg) => {
  if (page?.svg !== svg) watchPage(svg);
  const m = svg.getScreenCTM();
  const view = m ? [m.a, m.b, m.e, m.f].map((v) => v.toFixed(2)).join() : '';
  if (view !== page.view) {
    page.view = view;
    page.movedAt = performance.now();
    page.viewChanged = true;
  }
  if (performance.now() - page.movedAt < SETTLE_MS) return;

  if (!page.viewChanged && !page.dirty.size) return;

  if (page.viewChanged || [...page.dirty].some((box) => !copyLimits.has(box))) {
    const boxes = [...svg.querySelectorAll(TEXT_BOXES)].filter((box) => box.innerHTML.includes(WIDTH_VAR) || box.innerHTML.includes('text-stroke'));
    let letters = 0;
    const visible = boxes.filter((box) => {
      const r = box.getBoundingClientRect();
      const onScreen = r.right > 0 && r.bottom > 0 && r.left < window.innerWidth && r.top < window.innerHeight;
      if (onScreen) letters += box.textContent.length;
      return onScreen;
    });
    const limit = copiesFor(letters);
    boxes.forEach((box) => {
      const boxLimit = visible.includes(box) ? limit : MIN_COPIES;
      if (copyLimits.get(box) !== boxLimit) page.dirty.add(box);
      copyLimits.set(box, boxLimit);
      if (page.viewChanged) page.dirty.add(box);
    });
  }
  const changed = [...page.dirty];
  page.dirty.clear();
  page.viewChanged = false;
  changed.forEach((box) => { if (box.isConnected) renderTextStroke(box); });
};

/** Stroke colours of some text: { colors: [hex], opacities: { hex: % }, width } (letters without stroke are skipped). */
export const addTextStrokeOf = (el, info, toHex) => {
  const cs = window.getComputedStyle(el);
  const width = parseFloat(readTextStrokeWidth(cs)) || 0;
  const color = cs.getPropertyValue(NATIVE_COLOR);
  const alpha = (color.match(/^rgba\((?:[^,]+,){3}([^)]+)\)$/) || [])[1];
  if (!(width > 0) || color === 'transparent' || parseFloat(alpha) === 0) return;
  const hex = toHex(color);
  if (!hex) return;
  if (!info.width) info.width = width;
  if (info.colors.includes(hex)) return;
  info.colors.push(hex);
  info.opacities[hex] = alpha === undefined ? 100 : Math.round(parseFloat(alpha) * 100);
};

/** Whether any letter of a text has a visible stroke. */
export const hasTextStroke = (box) => {
  if (!box) return false;
  if (box.tagName.toLowerCase() !== 'foreignobject') {
    return [box, ...box.querySelectorAll('tspan')].some((el) => {
      const cs = window.getComputedStyle(el);
      return cs.stroke !== 'none' && parseFloat(cs.strokeWidth) > 0;
    });
  }
  const info = { colors: [], opacities: {}, width: 0 };
  box.querySelectorAll('*').forEach((el) => addTextStrokeOf(el, info, (color) => color));
  return info.colors.length > 0;
};

/** Line corner of a text: a new stroke starts Square, existing strokes keep theirs ('butt' = Square). */
export const textStrokeCap = (box) => (
  hasTextStroke(box) && box.getAttribute('data-stroke-corner') !== 'square' ? 'round' : 'butt'
);

/** Copy the drawn stroke of the box on the canvas to its saved copy. */
export const mirrorTextStroke = (liveBox, savedBox) => {
  const live = liveBox?.firstElementChild;
  const saved = savedBox?.firstElementChild;
  if (!live || !saved) return;
  const from = [live, ...live.querySelectorAll('*')];
  const to = [saved, ...saved.querySelectorAll('*')];
  if (from.length !== to.length || from.some((el, i) => el.tagName.toLowerCase() !== to[i].tagName.toLowerCase())) return;
  from.forEach((el, i) => {
    if (!el.style || !to[i].style) return;
    MIRRORED.forEach((prop) => {
      const value = el.style.getPropertyValue(prop);
      if (value) to[i].style.setProperty(prop, value, el.style.getPropertyPriority(prop));
      else if (to[i].style.getPropertyValue(prop)) to[i].style.removeProperty(prop);
    });
  });
};
