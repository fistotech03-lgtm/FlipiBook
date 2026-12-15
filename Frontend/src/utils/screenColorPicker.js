/**
 * screenColorPicker.js
 * In-app eyedropper for the page editor. Unlike the browser's EyeDropper (which grabs the whole
 * screen and blocks scrolling/zooming), this keeps the canvas fully interactive: scroll,
 * shift+scroll and ctrl/⌘+scroll still work while picking.
 *
 * The visible pages are rendered with the exact export renderer into snapshots; a loupe follows
 * the pointer showing the magnified pixels and the colour. Click = pick, Esc / right-click = cancel.
 *
 * API mirrors the native EyeDropper:  createScreenEyeDropper().open() → Promise<{ sRGBHex }>
 * (rejects on cancel). Falls back to the native EyeDropper when no editor page is on screen.
 */

import { prepareExportSvg } from '../components/PageEditor/utils/exportPageRenderer';

const SNAP_LONG_SIDE = 2400;

const toHex = (r, g, b) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();

const findPageSvgs = () => Array.from(document.querySelectorAll('.page-svg-container'))
  .map((c) => c.querySelector('[id^="canvas-content-"] svg') || c.querySelector('svg:not([id^="highlight-overlay-"])'))
  .filter(Boolean);

// Render one live page SVG into a canvas (same pipeline as export → identical colours)
const snapshotPage = async (svgEl) => {
  const vb = svgEl.viewBox?.baseVal;
  const vbW = vb && vb.width ? vb.width : svgEl.getBoundingClientRect().width;
  const vbH = vb && vb.height ? vb.height : svgEl.getBoundingClientRect().height;
  const scale = SNAP_LONG_SIDE / Math.max(vbW, vbH);
  const W = Math.max(1, Math.round(vbW * scale));
  const H = Math.max(1, Math.round(vbH * scale));
  const clone = svgEl.cloneNode(true);
  clone.querySelectorAll('[data-highlight-id], #ghost-layer, .frame-boundary, [data-name="Free Frame"], [data-type="free-frame"]').forEach((n) => n.remove());
  clone.setAttribute('width', String(W));
  clone.setAttribute('height', String(H));
  if (!clone.getAttribute('xmlns')) clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  let markup = new XMLSerializer().serializeToString(clone);
  markup = await prepareExportSvg(markup);
  const img = new Image();
  await new Promise((ok, fail) => {
    img.onload = ok;
    img.onerror = fail;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
  });
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(img, 0, 0, W, H);
  return { svgEl, canvas, ctx, W, H };
};

let active = null;

// ── Colour of whatever is under a screen point outside the pages (panels, buttons, icons, images) ──
const convCtx = (() => {
  const c = document.createElement('canvas');
  c.width = 1; c.height = 1;
  return c.getContext('2d', { willReadFrequently: true });
})();
const cssToRgba = (color) => {
  if (!color) return null;
  convCtx.clearRect(0, 0, 1, 1);
  convCtx.fillStyle = '#000';
  convCtx.fillStyle = color; // browser parses any CSS colour (rgb, hex, oklch…)
  convCtx.fillRect(0, 0, 1, 1);
  const d = convCtx.getImageData(0, 0, 1, 1).data;
  return d[3] === 0 ? null : [d[0], d[1], d[2], d[3] / 255];
};
const imgCanvasCache = new WeakMap();
const bgUrlCanvasCache = new Map();
const gradientCanvasCache = new Map();
let videoTempCanvas = null;

const getBgUrlCanvas = (url, onLoad) => {
  if (!url) return null;
  let entry = bgUrlCanvasCache.get(url);
  if (entry) {
    if (entry.ready) return entry;
    if (onLoad) entry.callbacks.add(onLoad);
    return null;
  }
  entry = { ready: false, canvas: null, ctx: null, width: 0, height: 0, callbacks: new Set(onLoad ? [onLoad] : []) };
  bgUrlCanvasCache.set(url, entry);
  const img = new Image();
  if (!url.startsWith('data:') && !url.startsWith('blob:')) {
    img.crossOrigin = 'anonymous';
  }
  img.onload = () => {
    try {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || img.width;
      c.height = img.naturalHeight || img.height;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      entry.canvas = c;
      entry.ctx = ctx;
      entry.width = c.width;
      entry.height = c.height;
      entry.ready = true;
      entry.callbacks.forEach((cb) => { try { cb(); } catch {} });
      entry.callbacks.clear();
    } catch { /* cross-origin */ }
  };
  img.src = url;
  return null;
};

const parseGradientStops = (argsStr) => {
  // Split top-level commas (outside parentheses)
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < argsStr.length; i++) {
    const ch = argsStr[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) {
      parts.push(argsStr.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(argsStr.slice(start).trim());
  return parts;
};

const sampleBackgroundGradient = (el, cs, x, y) => {
  try {
    const bgImg = cs.backgroundImage;
    if (!bgImg || bgImg === 'none') return null;
    const isLinear = bgImg.startsWith('linear-gradient(');
    const isRadial = bgImg.startsWith('radial-gradient(');
    if (!isLinear && !isRadial) return null;

    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const relX = Math.min(1, Math.max(0, (x - r.left) / r.width));
    const relY = Math.min(1, Math.max(0, (y - r.top) / r.height));

    const cacheKey = `${bgImg}|${Math.round(r.width)}x${Math.round(r.height)}`;
    let entry = gradientCanvasCache.get(cacheKey);
    if (!entry) {
      const W = 128;
      const H = 128;
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      const inner = bgImg.slice(bgImg.indexOf('(') + 1, bgImg.lastIndexOf(')'));
      const parts = parseGradientStops(inner);
      let stopStartIdx = 0;
      let grad;

      if (isLinear) {
        let angleDeg = 180;
        const first = parts[0] || '';
        if (first.endsWith('deg')) {
          angleDeg = parseFloat(first);
          stopStartIdx = 1;
        } else if (first.startsWith('to ')) {
          const dir = first.slice(3).trim();
          const dirMap = { top: 0, right: 90, bottom: 180, left: 270, 'top right': 45, 'right top': 45, 'bottom right': 135, 'right bottom': 135, 'bottom left': 225, 'left bottom': 225, 'top left': 315, 'left top': 315 };
          angleDeg = dirMap[dir] ?? 180;
          stopStartIdx = 1;
        }
        const rad = ((angleDeg - 90) * Math.PI) / 180;
        const cx = W / 2;
        const cy = H / 2;
        const halfLen = (Math.abs(W * Math.cos(rad)) + Math.abs(H * Math.sin(rad))) / 2;
        grad = ctx.createLinearGradient(
          cx - Math.cos(rad) * halfLen,
          cy - Math.sin(rad) * halfLen,
          cx + Math.cos(rad) * halfLen,
          cy + Math.sin(rad) * halfLen
        );
      } else {
        const first = parts[0] || '';
        if (!first.startsWith('rgb') && !first.startsWith('#') && !first.startsWith('hsl')) {
          stopStartIdx = 1;
        }
        grad = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) / 2);
      }

      const stops = parts.slice(stopStartIdx);
      stops.forEach((s, idx) => {
        const m = s.match(/^(rgba?\([^)]+\)|#[0-9a-fA-F]{3,8}|[a-zA-Z]+)(?:\s+([\d.]+)%)?/);
        if (!m) return;
        const color = m[1];
        const offset = m[2] !== undefined ? Math.min(1, Math.max(0, parseFloat(m[2]) / 100)) : (stops.length > 1 ? idx / (stops.length - 1) : 0);
        try { grad.addColorStop(offset, color); } catch {}
      });

      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      entry = { ctx, W, H };
      if (gradientCanvasCache.size > 100) gradientCanvasCache.clear();
      gradientCanvasCache.set(cacheKey, entry);
    }

    const px = Math.min(entry.W - 1, Math.max(0, Math.floor(relX * entry.W)));
    const py = Math.min(entry.H - 1, Math.max(0, Math.floor(relY * entry.H)));
    const d = entry.ctx.getImageData(px, py, 1, 1).data;
    return d[3] === 0 ? null : [d[0], d[1], d[2], d[3] / 255];
  } catch { return null; }
};

const sampleBackgroundImageUrl = (el, cs, x, y, onAsyncLoad) => {
  try {
    const bgImg = cs.backgroundImage;
    if (!bgImg || bgImg === 'none' || !bgImg.includes('url(')) return null;
    const match = bgImg.match(/url\(["']?([^"')]+)["']?\)/);
    if (!match?.[1]) return null;
    const entry = getBgUrlCanvas(match[1], onAsyncLoad);
    if (!entry || !entry.ctx || !entry.width || !entry.height) return null;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;

    const bgSize = cs.backgroundSize || 'cover';
    let drawW = r.width;
    let drawH = r.height;
    const imgRatio = entry.width / entry.height;
    const boxRatio = r.width / r.height;
    if (bgSize === 'cover') {
      if (imgRatio > boxRatio) {
        drawH = r.height;
        drawW = r.height * imgRatio;
      } else {
        drawW = r.width;
        drawH = r.width / imgRatio;
      }
    } else if (bgSize === 'contain') {
      if (imgRatio > boxRatio) {
        drawW = r.width;
        drawH = r.width / imgRatio;
      } else {
        drawH = r.height;
        drawW = r.height * imgRatio;
      }
    }
    const offsetX = (r.width - drawW) / 2;
    const offsetY = (r.height - drawH) / 2;
    const relX = (x - r.left - offsetX) / drawW;
    const relY = (y - r.top - offsetY) / drawH;
    if (relX < 0 || relX > 1 || relY < 0 || relY > 1) return null;
    const px = Math.min(entry.width - 1, Math.max(0, Math.floor(relX * entry.width)));
    const py = Math.min(entry.height - 1, Math.max(0, Math.floor(relY * entry.height)));
    const d = entry.ctx.getImageData(px, py, 1, 1).data;
    return d[3] === 0 ? null : [d[0], d[1], d[2], d[3] / 255];
  } catch { return null; }
};

const sampleCanvasElement = (canvas, x, y) => {
  try {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height || !canvas.width || !canvas.height) return null;
    const px = Math.min(canvas.width - 1, Math.max(0, Math.floor(((x - r.left) / r.width) * canvas.width)));
    const py = Math.min(canvas.height - 1, Math.max(0, Math.floor(((y - r.top) / r.height) * canvas.height)));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    const d = ctx.getImageData(px, py, 1, 1).data;
    return d[3] === 0 ? null : [d[0], d[1], d[2], d[3] / 255];
  } catch { return null; }
};

const sampleVideoElement = (video, x, y) => {
  try {
    const r = video.getBoundingClientRect();
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!r.width || !r.height || !vw || !vh) return null;
    if (!videoTempCanvas) {
      videoTempCanvas = document.createElement('canvas');
      videoTempCanvas.width = 1;
      videoTempCanvas.height = 1;
    }
    const sx = Math.min(vw - 1, Math.max(0, Math.floor(((x - r.left) / r.width) * vw)));
    const sy = Math.min(vh - 1, Math.max(0, Math.floor(((y - r.top) / r.height) * vh)));
    const ctx = videoTempCanvas.getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, 1, 1);
    ctx.drawImage(video, sx, sy, 1, 1, 0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return d[3] === 0 ? null : [d[0], d[1], d[2], d[3] / 255];
  } catch { return null; }
};

const sampleImageElement = (img, x, y) => {
  try {
    let c = imgCanvasCache.get(img);
    if (!c) {
      c = document.createElement('canvas');
      c.width = img.naturalWidth || img.width;
      c.height = img.naturalHeight || img.height;
      c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0);
      imgCanvasCache.set(img, c);
    }
    const r = img.getBoundingClientRect();
    if (!r.width || !r.height || !c.width || !c.height) return null;
    const fit = getComputedStyle(img).objectFit || 'fill';
    let drawW = r.width;
    let drawH = r.height;
    const imgRatio = c.width / c.height;
    const boxRatio = r.width / r.height;
    if (fit === 'cover') {
      if (imgRatio > boxRatio) {
        drawH = r.height;
        drawW = r.height * imgRatio;
      } else {
        drawW = r.width;
        drawH = r.width / imgRatio;
      }
    } else if (fit === 'contain' || fit === 'scale-down') {
      if (imgRatio > boxRatio) {
        drawW = r.width;
        drawH = r.width / imgRatio;
      } else {
        drawH = r.height;
        drawW = r.height * imgRatio;
      }
    }
    const offsetX = (r.width - drawW) / 2;
    const offsetY = (r.height - drawH) / 2;
    const relX = (x - r.left - offsetX) / drawW;
    const relY = (y - r.top - offsetY) / drawH;
    if (relX < 0 || relX > 1 || relY < 0 || relY > 1) return null;
    const px = Math.min(c.width - 1, Math.max(0, Math.floor(relX * c.width)));
    const py = Math.min(c.height - 1, Math.max(0, Math.floor(relY * c.height)));
    const d = c.getContext('2d').getImageData(px, py, 1, 1).data; // throws if cross-origin
    return d[3] === 0 ? null : [d[0], d[1], d[2]];
  } catch { return null; }
};

const sampleSvgImageElement = (svgImg, x, y, onAsyncLoad, win = window) => {
  try {
    const href = svgImg.getAttribute('href') || svgImg.getAttribute('xlink:href') || svgImg.href?.baseVal;
    if (!href) return null;
    const entry = getBgUrlCanvas(href, onAsyncLoad);
    if (!entry || !entry.ready || !entry.width || !entry.height) return null;
    const r = svgImg.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const par = (svgImg.getAttribute('preserveAspectRatio') || 'xMidYMid meet').trim();
    let drawW = r.width;
    let drawH = r.height;
    if (par !== 'none') {
      const imgRatio = entry.width / entry.height;
      const boxRatio = r.width / r.height;
      const isSlice = par.includes('slice');
      if (isSlice ? (imgRatio > boxRatio) : (imgRatio < boxRatio)) {
        drawH = r.height;
        drawW = r.height * imgRatio;
      } else {
        drawW = r.width;
        drawH = r.width / imgRatio;
      }
    }
    const offsetX = (r.width - drawW) / 2;
    const offsetY = (r.height - drawH) / 2;
    const relX = (x - r.left - offsetX) / drawW;
    const relY = (y - r.top - offsetY) / drawH;
    if (relX < 0 || relX > 1 || relY < 0 || relY > 1) return null;
    const px = Math.min(entry.width - 1, Math.max(0, Math.floor(relX * entry.width)));
    const py = Math.min(entry.height - 1, Math.max(0, Math.floor(relY * entry.height)));
    const d = entry.ctx.getImageData(px, py, 1, 1).data;
    if (d[3] === 0) return null;
    const elOpacity = parseFloat(win.getComputedStyle(svgImg).opacity);
    const alpha = (d[3] / 255) * (Number.isFinite(elOpacity) ? elOpacity : 1);
    return [d[0], d[1], d[2], alpha];
  } catch { return null; }
};
// Check if (x, y) is directly over a text glyph or visible border of an element
const sampleTextColorAt = (doc, x, y, ignore) => {
  try {
    let range = null;
    if (typeof doc.caretRangeFromPoint === 'function') {
      range = doc.caretRangeFromPoint(x, y);
    } else if (typeof doc.caretPositionFromPoint === 'function') {
      const pos = doc.caretPositionFromPoint(x, y);
      if (pos?.offsetNode) {
        range = doc.createRange();
        range.setStart(pos.offsetNode, pos.offset);
      }
    }
    if (!range || !range.startContainer || range.startContainer.nodeType !== Node.TEXT_NODE) return null;
    const textNode = range.startContainer;
    const parent = textNode.parentElement;
    if (!parent || (ignore && ignore.contains(parent))) return null;
    if (!textNode.textContent || !textNode.textContent.trim()) return null;

    // Expand range to 1 character around offset to test if pointer actually hits the glyph box
    const len = textNode.textContent.length;
    const idx = Math.min(Math.max(0, range.startOffset), Math.max(0, len - 1));
    const charRange = doc.createRange();
    charRange.setStart(textNode, idx);
    charRange.setEnd(textNode, Math.min(len, idx + 1));
    const rects = charRange.getClientRects();
    let hit = false;
    for (const r of rects) {
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
        hit = true;
        break;
      }
    }
    if (!hit) return null;
    const cs = (doc.defaultView || window).getComputedStyle(parent);
    const c = cssToRgba(cs.color);
    if (!c) return null;
    const op = parseFloat(cs.opacity);
    return [c[0], c[1], c[2], Number.isFinite(op) ? c[3] * op : c[3]];
  } catch { return null; }
};

const sampleBorderColorAt = (el, cs, x, y) => {
  try {
    const r = el.getBoundingClientRect();
    const bt = parseFloat(cs.borderTopWidth) || 0;
    const br = parseFloat(cs.borderRightWidth) || 0;
    const bb = parseFloat(cs.borderBottomWidth) || 0;
    const bl = parseFloat(cs.borderLeftWidth) || 0;
    if (!bt && !br && !bb && !bl) return null;
    let borderColor = null;
    if (bt > 0 && y >= r.top && y <= r.top + bt) borderColor = cs.borderTopColor;
    else if (bb > 0 && y >= r.bottom - bb && y <= r.bottom) borderColor = cs.borderBottomColor;
    else if (bl > 0 && x >= r.left && x <= r.left + bl) borderColor = cs.borderLeftColor;
    else if (br > 0 && x >= r.right - br && x <= r.right) borderColor = cs.borderRightColor;
    if (!borderColor) return null;
    const c = cssToRgba(borderColor);
    if (!c) return null;
    const op = parseFloat(cs.opacity);
    return [c[0], c[1], c[2], Number.isFinite(op) ? c[3] * op : c[3]];
  } catch { return null; }
};

// Flatten a stack of translucent backgrounds onto white
const domColorAt = (x, y, ignore, doc = document, onAsyncLoad = null) => {
  const stack = doc.elementsFromPoint(x, y).filter((n) => !ignore || !ignore.contains(n));
  const layers = [];
  const win = doc.defaultView || window;

  // Check if pointer is directly over a text glyph on the topmost element
  const textPx = sampleTextColorAt(doc, x, y, ignore);
  if (textPx && textPx[3] > 0.05) {
    layers.push(textPx);
  }

  if (!(layers.length > 0 && layers[0][3] >= 0.99)) {
    for (const el of stack) {
      const tag = el.tagName?.toLowerCase();
      if (tag === 'img') {
        const px = sampleImageElement(el, x, y);
        if (px) { layers.push([...px, 1]); break; }
      }
      if (tag === 'video') {
        const px = sampleVideoElement(el, x, y);
        if (px) { layers.push(px); if (px[3] >= 0.99) break; }
      }
      if (tag === 'canvas') {
        const px = sampleCanvasElement(el, x, y);
        if (px) { layers.push(px); if (px[3] >= 0.99) break; }
      }
      if (el instanceof SVGElement && tag === 'image') {
        const px = sampleSvgImageElement(el, x, y, onAsyncLoad, win);
        if (px) { layers.push(px); if (px[3] >= 0.99) break; }
        continue;
      }
      if (el instanceof SVGElement && ['path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'line', 'text', 'use'].includes(tag)) {
        const cs = win.getComputedStyle(el);
        const paint = cs.fill && cs.fill !== 'none' && !cs.fill.startsWith('url') ? cs.fill : (cs.stroke !== 'none' ? cs.stroke : null);
        const c = cssToRgba(paint);
        if (c) { layers.push([c[0], c[1], c[2], c[3] * (parseFloat(cs.opacity) || 1)]); if (layers[layers.length - 1][3] >= 0.99) break; }
        continue;
      }
      if (el instanceof HTMLElement) {
        const cs = win.getComputedStyle(el);
        const borderPx = sampleBorderColorAt(el, cs, x, y);
        if (borderPx) {
          layers.push(borderPx);
          if (borderPx[3] >= 0.99) break;
        }
        const bgPx = sampleBackgroundImageUrl(el, cs, x, y, onAsyncLoad) || sampleBackgroundGradient(el, cs, x, y);
        if (bgPx) {
          const elOpacity = parseFloat(cs.opacity);
          const alpha = Number.isFinite(elOpacity) ? bgPx[3] * elOpacity : bgPx[3];
          layers.push([bgPx[0], bgPx[1], bgPx[2], alpha]);
          if (alpha >= 0.99) break;
        }
        const c = cssToRgba(cs.backgroundColor);
        if (c) { layers.push(c); if (c[3] >= 0.99) break; }
      }
    }
  }
  // If in the main document and a visible same-origin iframe sits under (x, y) without a UI overlay above it, sample inside the iframe
  if (doc === document && !stack[0]?.closest('button, a, input, .color-picker-container, [role="dialog"], aside, header, nav, .z-50')) {
    const iframes = document.querySelectorAll('iframe');
    for (let i = iframes.length - 1; i >= 0; i--) {
      const iframe = iframes[i];
      const ics = getComputedStyle(iframe);
      if (ics.display === 'none' || ics.visibility === 'hidden' || parseFloat(ics.opacity) === 0) continue;
      const r = iframe.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
        try {
          if (iframe.contentDocument) {
            return domColorAt(x - r.left, y - r.top, null, iframe.contentDocument, onAsyncLoad);
          }
        } catch { /* cross-origin iframe */ }
      }
    }
  }
  let rgb = [255, 255, 255];
  for (let i = layers.length - 1; i >= 0; i--) {
    const [r, g, b, a] = layers[i];
    rgb = [r * a + rgb[0] * (1 - a), g * a + rgb[1] * (1 - a), b * a + rgb[2] * (1 - a)];
  }
  return rgb.map((v) => Math.round(v));
};

const GRID_CELLS = 9;   // pixels shown in the magnifier (odd → centre pixel)
const GRID_PX = 44;     // magnifier size on screen

const pickInApp = (pages, { fullScreen = false, svgs = [] } = {}) => new Promise((resolve, reject) => {
  let cancelled = false;
  // ── Panel: [magnified pixel grid] [swatch + hex] ──
  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;display:none;'
    + 'align-items:center;gap:8px;padding:5px 10px 5px 5px;border-radius:9px;background:#2c2c2c;'
    + 'box-shadow:0 6px 18px rgba(0,0,0,0.3),0 0 0 1px rgba(255,255,255,0.06);'
    + 'font:500 11px/1 system-ui,-apple-system,"Segoe UI",sans-serif;color:#e5e5e5;';
  const grid = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  grid.width = GRID_PX * dpr;
  grid.height = GRID_PX * dpr;
  grid.style.cssText = `width:${GRID_PX}px;height:${GRID_PX}px;border-radius:5px;display:block;background:#555;`;
  const info = document.createElement('div');
  info.style.cssText = 'display:flex;align-items:center;gap:6px;';
  const swatch = document.createElement('span');
  swatch.style.cssText = 'width:16px;height:16px;border-radius:4px;border:1px solid rgba(255,255,255,0.2);display:inline-block;flex-shrink:0;';
  const hex = document.createElement('span');
  hex.style.cssText = 'font-variant-numeric:tabular-nums;letter-spacing:0.2px;font-size:11px;color:#d4d4d4;';
  info.append(swatch, hex);
  panel.append(grid, info);
  document.body.appendChild(panel);
  const gctx = grid.getContext('2d');
  gctx.imageSmoothingEnabled = false;

  const cursorStyle = document.createElement('style');
  cursorStyle.id = 'screen-color-picker-cursor-style';
  cursorStyle.textContent = fullScreen
    ? `
      body.screen-color-picking,
      body.screen-color-picking * {
        cursor: crosshair !important;
      }
      body.screen-color-picking iframe {
        pointer-events: none !important;
      }
      body.screen-color-picking #preview-area-root > .pointer-events-none,
      body.screen-color-picking #preview-area-root > .pointer-events-none * {
        pointer-events: auto !important;
      }
    `
    : `
      [data-editor-canvas="true"],
      [data-editor-canvas="true"] *:not(.color-picker-container):not(.color-picker-container *):not([data-modal]):not([data-modal] *):not(#stroke-settings-popup):not(#stroke-settings-popup *):not(.z-50):not(.z-50 *):not([data-picker-ui]):not([data-picker-ui] *),
      .page-svg-container,
      .page-svg-container * {
        cursor: crosshair !important;
      }
      .color-picker-container,
      .color-picker-container *,
      [data-modal],
      [data-modal] *,
      #stroke-settings-popup,
      #stroke-settings-popup *,
      header,
      header *,
      nav,
      nav *,
      aside,
      aside *,
      .left-action-menu,
      .left-action-menu *,
      [data-picker-ui],
      [data-picker-ui] *,
      .top-toolbar,
      .top-toolbar *,
      [data-top-toolbar],
      [data-top-toolbar] *,
      .properties-panel,
      .properties-panel *,
      [data-properties-panel],
      [data-properties-panel] *,
      .z-50,
      .z-50 * {
        cursor: default !important;
      }
      button, button *, a, a *, input, input * {
        cursor: revert !important;
      }
    `;
  document.head.appendChild(cursorStyle);
  document.body.classList.add('screen-color-picking');

  let current = null;
  let pointer = null; // last pointer position (client coords)
  let raf = 0;

  const isUiElement = (el) => {
    if (!el) return false;
    if (el.closest('button, input, select, textarea, a') && !el.closest('.page-svg-container')) {
      return true;
    }
    return Boolean(el.closest(
      '.color-picker-container, [data-color-picker-trigger], .color-box-trigger, ' +
      '[data-modal="true"], [data-modal], #stroke-settings-popup, [role="dialog"], ' +
      'header, nav, aside, .left-action-menu, .top-toolbar, [data-top-toolbar], ' +
      '[data-floating-toolbar], .floating-toolbar, .canvas-bottom-bar, [data-bottom-bar], ' +
      '[data-ignore-canvas="true"], [data-picker-ui], .properties-panel, [data-properties-panel], .z-50'
    ));
  };

  const isOverCanvas = (x, y) => {
    if (typeof x !== 'number' || typeof y !== 'number') return false;
    if (fullScreen) return true;
    const elements = document.elementsFromPoint(x, y);
    if (!elements || elements.length === 0) return false;
    const top = elements.find((n) => !panel.contains(n));
    if (!top) return false;
    if (isUiElement(top)) return false;
    return Boolean(top.closest('.page-svg-container, [data-editor-canvas="true"], [id^="canvas-content-"]'));
  };

  const sampleAt = (x, y) => {
    // Only when the page is really the topmost thing at this point (panels/toolbars may cover it)
    const top = document.elementsFromPoint(x, y).find((n) => !panel.contains(n));
    for (const p of pages) {
      if (!p.svgEl.isConnected) continue;
      const container = p.svgEl.closest('.page-svg-container') || p.svgEl;
      if (!top || !container.contains(top)) continue;
      const r = p.svgEl.getBoundingClientRect();
      if (x < r.left || x > r.right || y < r.top || y > r.bottom || !r.width || !r.height) continue;
      const px = Math.min(p.W - 1, Math.max(0, Math.floor(((x - r.left) / r.width) * p.W)));
      const py = Math.min(p.H - 1, Math.max(0, Math.floor(((y - r.top) / r.height) * p.H)));
      // how many snapshot pixels one screen pixel covers (so the grid shows real screen pixels)
      const step = Math.max(1, Math.round(p.W / r.width));
      return { p, px, py, step };
    }
    return null;
  };

  // Re-sample every frame at the pointer — the canvas can scroll / glide / zoom under a still mouse
  let dirty = true;
  let liveUntil = 0; // keep re-sampling while the canvas may still be gliding after a wheel/scroll
  const render = () => {
    raf = requestAnimationFrame(render);
    if (!pointer) return;

    // Only pick and show loupe on canvas area. Outside canvas: hide loupe and show normal mouse.
    const inCanvas = isOverCanvas(pointer.x, pointer.y);
    if (!inCanvas) {
      panel.style.display = 'none';
      return;
    }

    if (!dirty && performance.now() > liveUntil) return;
    dirty = false;
    const cell = grid.width / GRID_CELLS;
    const half = Math.floor(GRID_CELLS / 2);
    // Each grid cell is one screen pixel around the pointer: page snapshot where a page is,
    // otherwise the colour of the canvas under that point.
    const colorAtScreen = (sx, sy) => {
      const h = sampleAt(sx, sy);
      if (h) {
        const c = h.p.ctx.getImageData(h.px, h.py, 1, 1).data;
        return [c[0], c[1], c[2]];
      }
      return domColorAt(sx, sy, panel, document, () => { dirty = true; });
    };
    const centre = colorAtScreen(pointer.x, pointer.y);
    current = toHex(centre[0], centre[1], centre[2]);
    for (let gy = 0; gy < GRID_CELLS; gy++) {
      for (let gx = 0; gx < GRID_CELLS; gx++) {
        const c = (gx === half && gy === half) ? centre : colorAtScreen(pointer.x + (gx - half), pointer.y + (gy - half));
        gctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
        gctx.fillRect(Math.floor(gx * cell), Math.floor(gy * cell), Math.ceil(cell), Math.ceil(cell));
      }
    }
    // faint pixel grid
    gctx.strokeStyle = 'rgba(255,255,255,0.10)';
    gctx.lineWidth = 1;
    for (let i = 1; i < GRID_CELLS; i++) {
      const v = Math.round(i * cell) + 0.5;
      gctx.beginPath(); gctx.moveTo(v, 0); gctx.lineTo(v, grid.height); gctx.stroke();
      gctx.beginPath(); gctx.moveTo(0, v); gctx.lineTo(grid.width, v); gctx.stroke();
    }
    // centre pixel: white + dark ring
    const c0 = half * cell;
    gctx.lineWidth = 2 * dpr;
    gctx.strokeStyle = '#ffffff';
    gctx.strokeRect(c0 - 1 * dpr, c0 - 1 * dpr, cell + 2 * dpr, cell + 2 * dpr);
    gctx.lineWidth = 1 * dpr;
    gctx.strokeStyle = '#111111';
    gctx.strokeRect(c0 + 0.75 * dpr, c0 + 0.75 * dpr, cell - 1.5 * dpr, cell - 1.5 * dpr);

    swatch.style.background = current;
    hex.textContent = current;
    panel.style.display = 'flex';
    const pw = panel.offsetWidth || 220;
    const ph = panel.offsetHeight || 100;
    // Sit bottom-right of the cursor; flip to the left / above when it would run off-screen,
    // so the box never covers the spot being picked.
    const GAP_X = 16;
    const GAP_Y = 18;
    let left = pointer.x + GAP_X;
    if (left + pw > window.innerWidth - 8) left = pointer.x - GAP_X - pw;
    let top = pointer.y + GAP_Y;
    if (top + ph > window.innerHeight - 8) top = pointer.y - GAP_Y - ph;
    left = Math.max(8, Math.min(window.innerWidth - pw - 8, left));
    top = Math.max(8, Math.min(window.innerHeight - ph - 8, top));
    panel.style.transform = `translate(${left}px, ${top}px)`;
  };
  raf = requestAnimationFrame(render);

  const onMove = (e) => { pointer = { x: e.clientX, y: e.clientY }; dirty = true; };
  const onScrollish = () => { liveUntil = performance.now() + 600; };
  const swallowClick = (e) => { e.preventDefault(); e.stopPropagation(); };
  const cleanup = (swallowNextClick = true) => {
    cancelled = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('wheel', onScrollish, { capture: true });
    window.removeEventListener('scroll', onScrollish, true);
    window.removeEventListener('pointerdown', onDown, true);
    window.removeEventListener('mousedown', swallowClick, true);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('contextmenu', onContext, true);
    panel.remove();
    cursorStyle.remove();
    document.body.classList.remove('screen-color-picking');
    if (swallowNextClick) {
      // swallow the click that follows the picking pointerdown (keeps the colour popup open)
      window.addEventListener('click', swallowClick, true);
      setTimeout(() => window.removeEventListener('click', swallowClick, true), 300);
    }
    active = null;
  };
  const onDown = (e) => {
    if (e.button !== 0) return;
    pointer = { x: e.clientX, y: e.clientY };
    const inCanvas = isOverCanvas(pointer.x, pointer.y);
    if (!inCanvas) {
      // Clicked outside canvas: cancel eyedropper and allow normal click interaction
      cleanup(false);
      reject(new DOMException('Picking cancelled', 'AbortError'));
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const hit = sampleAt(pointer.x, pointer.y);
    let rgb;
    if (hit) {
      const d = hit.p.ctx.getImageData(hit.px, hit.py, 1, 1).data;
      rgb = [d[0], d[1], d[2]];
    } else {
      rgb = domColorAt(pointer.x, pointer.y, panel, document, () => { dirty = true; });
    }
    cleanup(true);
    resolve({ sRGBHex: toHex(rgb[0], rgb[1], rgb[2]) });
  };
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cleanup(false);
      reject(new DOMException('Picking cancelled', 'AbortError'));
    }
  };
  const onContext = (e) => {
    e.preventDefault();
    cleanup(false);
    reject(new DOMException('Picking cancelled', 'AbortError'));
  };

  window.addEventListener('pointermove', onMove, true);
  window.addEventListener('wheel', onScrollish, { capture: true, passive: true });
  window.addEventListener('scroll', onScrollish, true);
  window.addEventListener('pointerdown', onDown, true);
  window.addEventListener('mousedown', swallowClick, true);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('contextmenu', onContext, true);
  active = { cancel: () => { cleanup(false); reject(new DOMException('Picking cancelled', 'AbortError')); } };

  if (svgs.length > 0) {
    const isInViewport = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.bottom >= 0 && r.right >= 0 && r.top <= window.innerHeight && r.left <= window.innerWidth;
    };
    const ordered = [...svgs.filter(isInViewport), ...svgs.filter((s) => !isInViewport(s))];
    ordered.forEach((s) => {
      snapshotPage(s).then((snap) => {
        if (cancelled || !snap) return;
        pages.push(snap);
        dirty = true;
      }).catch(() => {});
    });
  }
});

export const canPickScreenColor = () => true;

/** Drop-in replacement for `new window.EyeDropper()` */
export const createScreenEyeDropper = (options = {}) => ({
  open: async () => {
    if (active) active.cancel();
    const svgs = findPageSvgs();
    const hasPageEditorCanvas = svgs.length > 0 || Boolean(document.querySelector('[data-editor-canvas="true"]'));
    if (!hasPageEditorCanvas && !options.forceInApp && typeof window !== 'undefined' && typeof window.EyeDropper === 'function') {
      return new window.EyeDropper().open();
    }
    const fullScreen = options.fullScreen ?? !hasPageEditorCanvas;
    return pickInApp([], { fullScreen, svgs });
  },
});
