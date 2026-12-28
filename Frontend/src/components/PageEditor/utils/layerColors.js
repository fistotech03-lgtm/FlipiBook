/**
 * layerColors.js
 * Colors used by one or more layers (Group panel): where each color is, and how to change it there.
 */
const HELPERS = '.svg-shape-stroke-overlay, .svg-drop-shadow-caster, .custom-video-overlay, [data-icon-hit="true"], [data-highlight-id]';
const SKIP_TAGS = ['style', 'script', 'defs', 'clippath', 'mask', 'pattern', 'filter', 'lineargradient', 'radialgradient', 'video', 'iframe'];
const NAMED = { black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', gray: '#808080', grey: '#808080', orange: '#ffa500' };

/** { hex, alpha } of a plain color; null for none, transparent, gradients and patterns. */
const parseColor = (value) => {
  const v = (value || '').trim().toLowerCase();
  if (NAMED[v]) return { hex: NAMED[v], alpha: 1 };
  if (/^#[0-9a-f]{3}$/.test(v)) return { hex: `#${[...v.slice(1)].map((c) => c + c).join('')}`, alpha: 1 };
  if (/^#[0-9a-f]{6}$/.test(v)) return { hex: v, alpha: 1 };
  if (/^#[0-9a-f]{8}$/.test(v)) return { hex: v.slice(0, 7), alpha: parseInt(v.slice(7), 16) / 255 };
  const m = v.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/);
  if (!m) return null;
  const alpha = m[4] === undefined ? 1 : parseFloat(m[4]) / (m[4].endsWith('%') ? 100 : 1);
  if (alpha === 0) return null;
  return { hex: `#${m.slice(1, 4).map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`, alpha };
};

const toCss = (hex, opacity) => {
  const c = parseColor(hex);
  if (!c) return 'transparent';
  const alpha = c.alpha * (opacity / 100);
  if (alpha >= 1) return c.hex;
  const n = parseInt(c.hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${+alpha.toFixed(3)})`;
};

const setStyle = (node, prop, value) => node.style.setProperty(prop, value, node.style.getPropertyPriority(prop));
const setIfThere = (node, attr, value) => { if (node.hasAttribute(attr)) node.setAttribute(attr, value); };
const opacityOf = (...values) => {
  const n = values.map(parseFloat).find((v) => !isNaN(v));
  return n === undefined ? 1 : n;
};

const isTextBox = (node) => node.tagName.toLowerCase() === 'foreignobject';
const isSvgNode = (node) => node.namespaceURI === 'http://www.w3.org/2000/svg';

const colorsOf = (node) => {
  const found = [];
  const add = (kind, value, opacity = 1) => {
    const c = parseColor(value);
    if (c) found.push({ kind, hex: c.hex, opacity: Math.round(c.alpha * opacity * 100) });
  };
  if (isTextBox(node)) {
    // Text, box and stroke colors are drawn by the HTML inside; the box itself repeats them for its panel
    add('text', node.getAttribute('fill'));
    add('box', node.getAttribute('data-bg-fill'), opacityOf(node.getAttribute('data-bg-fill-opacity')));
    add('boxStroke', node.getAttribute('data-bg-stroke'));
    if (parseFloat(node.getAttribute('stroke-width')) > 0) add('textStroke', node.getAttribute('stroke'), opacityOf(node.getAttribute('stroke-opacity')));
  } else if (isSvgNode(node)) {
    const attr = (name) => node.style?.getPropertyValue(name) || node.getAttribute(name);
    add('fill', attr('fill'), opacityOf(attr('fill-opacity'), node.getAttribute('data-fill-opacity')));
    const stroke = attr('stroke');
    const hasWidth = parseFloat(node.getAttribute('data-stroke-width') ?? attr('stroke-width') ?? '1') > 0;
    if (hasWidth) {
      add('stroke', (!stroke || stroke === 'none') ? node.getAttribute('data-original-stroke') : stroke,
        opacityOf(node.getAttribute('data-stroke-opacity'), attr('stroke-opacity')));
    }
  } else if (node.style) {
    add('css:color', node.style.color);
    add('css:background-color', node.style.backgroundColor);
    const width = node.style.getPropertyValue('--text-stroke-width') || node.style.getPropertyValue('-webkit-text-stroke-width');
    if (parseFloat(width) > 0) add('css:-webkit-text-stroke-color', node.style.getPropertyValue('-webkit-text-stroke-color'));
    ['top', 'right', 'bottom', 'left'].forEach((side) => {
      if (parseFloat(node.style.getPropertyValue(`border-${side}-width`)) > 0) add(`css:border-${side}-color`, node.style.getPropertyValue(`border-${side}-color`));
    });
  }
  return found;
};

/** Unique colors: [{ hex, opacity, targets: [{ node, kind }] }] */
export const readLayerColors = (layers) => {
  const entries = new Map();
  const scan = (node) => {
    if (SKIP_TAGS.includes(node.tagName.toLowerCase()) || node.matches(HELPERS)) return;
    colorsOf(node).forEach(({ kind, hex, opacity }) => {
      if (!entries.has(hex)) entries.set(hex, { hex, opacity, targets: [] });
      entries.get(hex).targets.push({ node, kind });
    });
    Array.from(node.children).forEach(scan);
  };
  layers.forEach(scan);
  return Array.from(entries.values());
};

/** Change one color in one place. `hex` may be 'none'; `opacity` is 0 to 100. */
export const writeLayerColor = ({ node, kind }, hex, opacity = 100) => {
  const alpha = String(+(opacity / 100).toFixed(2));
  const css = toCss(hex, opacity);
  if (kind.startsWith('css:')) {
    setStyle(node, kind.slice(4), css);
    if (kind === 'css:background-color' && node.style.getPropertyValue('--bg-fill')) {
      setStyle(node, '--bg-fill', hex);
      setStyle(node, '--bg-fill-opacity', alpha);
    }
  } else if (kind === 'text') {
    node.setAttribute('fill', hex === 'none' ? 'none' : css);
    setIfThere(node, 'data-fill-color', hex);
  } else if (kind === 'box') {
    node.setAttribute('data-bg-fill', hex);
    node.setAttribute('data-bg-fill-opacity', alpha);
    if (node.style.getPropertyValue('--bg-fill')) {
      setStyle(node, '--bg-fill', hex);
      setStyle(node, '--bg-fill-opacity', alpha);
    }
  } else if (kind === 'boxStroke') {
    node.setAttribute('data-bg-stroke', css);
  } else {
    const isStroke = kind !== 'fill';
    const name = isStroke ? 'stroke' : 'fill';
    // The border of a shape may be drawn by its overlay, which takes the color from here
    const overlayDrawn = isStroke && node.hasAttribute('data-original-stroke');
    node.setAttribute(overlayDrawn ? 'data-original-stroke' : name, hex);
    if (node.style.getPropertyValue(name)) setStyle(node, name, hex);
    if (isStroke) setIfThere(node, 'data-stroke-color', hex);
    else ['data-fill-color', 'data-original-fill'].forEach((a) => setIfThere(node, a, hex));
    node.setAttribute(`${name}-opacity`, alpha);
    if (node.style.getPropertyValue(`${name}-opacity`)) setStyle(node, `${name}-opacity`, alpha);
    setIfThere(node, `data-${name}-opacity`, alpha);
    // Media layers repeat the colors on their group for their own panel
    const group = node.classList.length ? node.closest('[data-is-image-group="true"], [data-is-gif-group="true"], [data-is-video-group="true"]') : null;
    if (group && group !== node) {
      setIfThere(group, `data-${name}-color`, hex);
      setIfThere(group, `data-${name}-opacity`, alpha);
      setIfThere(group, name, hex);
    }
  }
};
