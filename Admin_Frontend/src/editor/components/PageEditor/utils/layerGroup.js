/**
 * layerGroup.js
 * Group / ungroup, and the opacity of any kind of layer. Shared by the Group panel, the layers menu
 * and the keyboard shortcuts, so all of them give the same result.
 */
import { getSvgImageEl } from './editorUtils';

const isMediaImage = (el) => el.tagName.toLowerCase() === 'image' ||
  el.getAttribute('data-is-image-group') === 'true' || el.getAttribute('data-is-gif-group') === 'true';

const num = (v, fallback) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : fallback);

// Images, GIFs and videos keep their opacity on the media itself, where their own panels read it
const opacityTarget = (el) => {
  if (isMediaImage(el)) return getSvgImageEl(el) || el;
  if (el.getAttribute('data-is-video-group') === 'true') return el.querySelector('video, iframe') || el;
  return el;
};

/** Opacity of a layer, 0 to 1. */
export const readLayerOpacity = (el) => {
  if (!el) return 1;
  if (isMediaImage(el) && el.hasAttribute('data-effect-opacity')) return num(el.getAttribute('data-effect-opacity'), 100) / 100;
  const target = opacityTarget(el);
  return num(target.getAttribute('data-opacity'), num(target.style?.opacity, num(target.getAttribute('opacity'), 1)));
};

/** Set the opacity of a layer (0 to 1) where its own panel will find it. */
export const writeLayerOpacity = (el, value) => {
  const v = String(+Math.min(1, Math.max(0, value)).toFixed(2));
  const target = opacityTarget(el);
  target.setAttribute('opacity', v);
  if (target !== el || target.style?.opacity) target.style.setProperty('opacity', v, target.style.getPropertyPriority('opacity'));
  if (isMediaImage(el)) {
    el.setAttribute('data-effect-opacity', String(Math.round(v * 100)));
    const border = el.querySelector?.('.svg-image-stroke-overlay');
    if (border) border.setAttribute('stroke-opacity', String(+(num(el.getAttribute('data-stroke-opacity'), 1) * v).toFixed(3)));
    const caster = el.querySelector?.('.svg-drop-shadow-caster');
    if (caster) caster.setAttribute('fill-opacity', v);
  } else if (el.getAttribute('data-is-video-group') === 'true') {
    target.setAttribute('data-opacity', v);
  }
};

const toTransform = (m) => `matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`;

/** Put layers in a new group. They keep their stacking order and their place on the page. */
export const groupLayers = (elements) => {
  // A layer inside another selected layer moves along with it
  const layers = elements
    .filter((el) => !elements.some((other) => other !== el && other.contains(el)))
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  if (layers.length === 0) return null;
  const top = layers[layers.length - 1];
  const parent = top.parentNode;
  const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  group.id = `group-${Date.now()}`;
  group.setAttribute('data-name', 'Group');
  group.setAttribute('data-type', 'group');
  parent.insertBefore(group, top.nextSibling);

  layers.forEach((el) => {
    const from = el.parentNode;
    if (from !== parent) {
      const a = parent.getScreenCTM?.();
      const b = from.getScreenCTM?.();
      if (a && b) {
        const own = el.style.transform ? new DOMMatrix(el.style.transform) : el.transform?.baseVal?.consolidate()?.matrix;
        const m = DOMMatrix.fromMatrix(a).inverse().multiply(DOMMatrix.fromMatrix(b))
          .multiply(own ? DOMMatrix.fromMatrix(own) : new DOMMatrix());
        if (el.style.transform) el.style.transform = '';
        el.setAttribute('transform', toTransform(m));
      }
    }
    group.appendChild(el);
  });
  return group;
};

const INHERITED = ['fill', 'stroke', 'stroke-width', 'font-family', 'font-size', 'font-weight', 'color', 'letter-spacing', 'stroke-linecap', 'stroke-linejoin'];

/** Take a group apart. The layers keep the look the group gave them; returns their ids. */
export const ungroupLayer = (group) => {
  const parent = group.parentNode;
  const transform = group.getAttribute('transform') || '';
  const opacity = readLayerOpacity(group);
  const ids = [];
  Array.from(group.children).forEach((child, i) => {
    const isHelper = child.tagName.toLowerCase() === 'defs' || child.classList.contains('svg-shape-stroke-overlay');
    if (!isHelper) {
      if (!child.id) child.id = `ungrouped-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`;
      ids.push(child.id);
      if (transform) child.setAttribute('transform', `${transform} ${child.getAttribute('transform') || ''}`.trim());
      INHERITED.forEach((attr) => {
        if (group.hasAttribute(attr) && !child.hasAttribute(attr)) child.setAttribute(attr, group.getAttribute(attr));
      });
      if (opacity < 1) writeLayerOpacity(child, readLayerOpacity(child) * opacity);
    }
    parent.insertBefore(child, group);
  });
  group.remove();
  return ids;
};
