/**
 * Text cursor and selection highlight for the text box being edited.
 * Browsers draw both on whole units of the box. On scaled pages one unit can be wider than a letter, so the
 * cursor stood inside a letter and the highlight covered the wrong part. Here both are drawn exactly where
 * the letters are. They live next to the page, never in it, so nothing of this is saved.
 */
const STYLE_ID = 'pe-text-caret-style';
const OWN_CARET_CLASS = 'pe-own-text-caret';
// Clicks also work on whole units only: the last part of a very small text was not clickable
const SMALL_TEXT_CLASS = 'pe-small-text-edit';

const addStyle = () => {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    body.${OWN_CARET_CLASS} foreignObject[data-editing="true"] [contenteditable="true"] { caret-color: transparent !important; }
    foreignObject[data-editing="true"] [contenteditable="true"]::selection,
    foreignObject[data-editing="true"] [contenteditable="true"] *::selection { background-color: transparent !important; }
    body.${SMALL_TEXT_CLASS} foreignObject[data-editing="true"] [contenteditable="true"] { position: relative; }
    body.${SMALL_TEXT_CLASS} foreignObject[data-editing="true"] [contenteditable="true"]::before { content: ''; position: absolute; inset: 0 -1px -1px 0; }
    .pe-text-caret-layer { position: absolute; inset: 0; pointer-events: none; overflow: visible; z-index: 31; }
    .pe-text-caret-layer > div { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
    .pe-text-caret { animation: pe-text-caret-blink 1.06s steps(1) infinite; }
    @keyframes pe-text-caret-blink { 50% { opacity: 0; } }`;
  document.head.appendChild(style);
};

/** Text rectangles of the selected characters, on the screen. */
const selectedRects = (div, range) => {
  const rects = [];
  const walker = document.createTreeWalker(div, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!range.intersectsNode(node)) continue;
    const part = document.createRange();
    part.setStart(node, node === range.startContainer ? range.startOffset : 0);
    part.setEnd(node, node === range.endContainer ? range.endOffset : node.length);
    if (part.collapsed) continue;
    // A cursor has no width: its diagonal is the height of the letters, also in turned text
    const start = document.createRange();
    start.setStart(node, 0);
    start.collapse(true);
    const line = start.getClientRects()[0];
    for (const rect of part.getClientRects()) {
      if (rect.width > 0 && rect.height > 0) rects.push({ rect, holder: node.parentElement, height: line ? Math.hypot(line.width, line.height) : 0 });
    }
  }
  return rects;
};

const firstLeaf = (node) => { while (node?.firstChild) node = node.firstChild; return node; };
const lastLeaf = (node) => { while (node?.lastChild) node = node.lastChild; return node; };

const leafRect = (leaf, atEnd) => {
  if (leaf?.nodeType === 1) return leaf.nodeName === 'BR' ? leaf.getClientRects()[0] || null : null;
  if (leaf?.nodeType !== 3 || !leaf.length) return null;
  const at = document.createRange();
  at.setStart(leaf, atEnd ? leaf.length : 0);
  at.collapse(true);
  return at.getClientRects()[0] || null;
};

/**
 * Where the cursor stands, on the screen, and the element whose font it follows. The browser gives no place
 * between elements, on empty lines and in an empty box: the text or line break beside it shows the place.
 */
const findCaret = (fo, div, range) => {
  const { startContainer: node, startOffset: at } = range;
  const own = range.getClientRects()[0];
  if (own) return { rect: own, holder: node.nodeType === 1 ? node : node.parentElement };
  if (node.nodeType === 3 && at > 0) { // after a line break character
    const last = document.createRange();
    last.setStart(node, at - 1);
    last.setEnd(node, at);
    const rects = last.getClientRects();
    if (rects.length) return { rect: rects[rects.length - 1], holder: node.parentElement };
  }
  if (node.nodeType === 1) {
    const next = firstLeaf(node.childNodes[at]);
    const prev = lastLeaf(node.childNodes[at - 1]);
    const nextRect = leafRect(next, false);
    if (nextRect) return { rect: nextRect, holder: next.parentElement };
    const prevRect = leafRect(prev, true);
    if (prevRect) return { rect: prevRect, holder: prev.parentElement };
  }
  if (div.textContent || div.querySelector('br')) return null;
  // Empty box: the first line, on the side of the alignment
  const num = (name) => parseFloat(fo.getAttribute(name)) || 0;
  const cs = window.getComputedStyle(div);
  const side = { center: 0.5, right: 1, end: 1 }[cs.textAlign] || 0;
  const line = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;
  const point = new DOMPoint(num('x') + num('width') * side, num('y') + line / 2).matrixTransform(fo.getScreenCTM());
  return { rect: new DOMRect(point.x, point.y, 0, 0), holder: div };
};

/** Text so small in its own units that the browser's rounding is as big as a letter. */
export const isSmallText = (div) => (parseFloat(window.getComputedStyle(div).fontSize) || 16) < 10;

/** Every place the cursor can stand, in units of the box, in reading order. */
const listSpots = (fo, div) => {
  const inverse = fo.getScreenCTM()?.inverse();
  if (!inverse) return [];
  const spots = [];
  const walker = document.createTreeWalker(div, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (let at = 0; at <= node.length; at++) {
      const range = document.createRange();
      range.setStart(node, at);
      range.collapse(true);
      const r = range.getClientRects()[0];
      if (!r) continue;
      const p = new DOMPoint(r.left + r.width / 2, r.top + r.height / 2).matrixTransform(inverse);
      spots.push({ node, at, x: p.x, y: p.y });
    }
  }
  return spots;
};

/** Index of the letter edge nearest to a point of the screen: the nearest line first, then the letter in it. */
const nearestSpot = (fo, div, spots, clientX, clientY) => {
  const inverse = fo.getScreenCTM()?.inverse();
  if (!inverse) return { index: -1, x: 0 };
  const target = new DOMPoint(clientX, clientY).matrixTransform(inverse);
  const sameLine = (parseFloat(window.getComputedStyle(div).fontSize) || 16) / 4;
  let index = -1;
  let bestDx = 0;
  let bestDy = 0;
  spots.forEach((spot, i) => {
    const dx = Math.abs(spot.x - target.x);
    const dy = Math.abs(spot.y - target.y);
    if (index < 0 || dy < bestDy - sameLine || (dy < bestDy + sameLine && dx < bestDx)) {
      index = i;
      bestDx = dx;
      bestDy = dy;
    }
  });
  return { index, x: target.x };
};

/** Put the cursor at the letter edge nearest to a point of the screen. Returns false when there is no text. */
export const placeCaretNear = (fo, div, clientX, clientY) => {
  const spots = listSpots(fo, div);
  const spot = spots[nearestSpot(fo, div, spots, clientX, clientY).index];
  if (!spot) return false;
  window.getSelection().collapse(spot.node, spot.at);
  return true;
};

/** Start and end (in `spots`) of the word at a point. */
const wordAt = (spots, { index, x }) => {
  const { node, at } = spots[index];
  const letter = Math.max(0, Math.min(node.length - 1, x < spots[index].x ? at - 1 : at));
  const kind = (c) => (/\s/.test(c) ? 0 : /[\p{L}\p{N}\p{M}_'’]/u.test(c) ? 1 : 2);
  const wanted = kind(node.data[letter] || ' ');
  let from = letter;
  let to = letter + 1;
  while (from > 0 && kind(node.data[from - 1]) === wanted) from--;
  while (to < node.length && kind(node.data[to]) === wanted) to++;
  const find = (place) => spots.findIndex((s) => s.node === node && s.at === place);
  const start = find(from);
  const end = find(to);
  return [start < 0 ? index : start, end < 0 ? index : end];
};

/** Start and end (in `spots`) of the paragraph at a point: up to the line breaks around it. */
const paragraphAt = (spots, index) => {
  const isBreak = (i) => { // between spot i and i + 1
    const a = spots[i];
    const b = spots[i + 1];
    if (a.node === b.node) return a.node.data.slice(a.at, b.at).includes('\n');
    const between = document.createRange();
    between.setStart(a.node, a.at);
    between.setEnd(b.node, b.at);
    return Boolean(between.cloneContents().querySelector('br, div, p, li'));
  };
  let from = index;
  let to = index;
  while (from > 0 && !isBreak(from - 1)) from--;
  while (to < spots.length - 1 && !isBreak(to)) to++;
  return [from, to];
};

/**
 * Selecting with the mouse. The browser finds letters on whole units of the box, so in small text it selected
 * the wrong letters or nothing: there the nearest letters are worked out here (drag, double click = word,
 * triple click = paragraph, Shift + click). Returns a function that stops it.
 */
const startMouseSelection = (fo, div) => {
  let stopDrag = null;

  const onMouseDown = (e) => {
    if (e.button !== 0) return;
    stopDrag?.();
    let move = null;

    if (isSmallText(div) || !fo.contains(e.target)) {
      const spots = listSpots(fo, div);
      const near = (ev) => nearestSpot(fo, div, spots, ev.clientX, ev.clientY);
      const start = near(e);
      if (start.index >= 0) {
        e.preventDefault();
        div.focus({ preventScroll: true });
        const sel = window.getSelection();
        const select = (a, b) => sel.setBaseAndExtent(a.node, a.at, b.node, b.at);
        if (e.detail >= 3) {
          const [from, to] = paragraphAt(spots, start.index);
          select(spots[from], spots[to]);
        } else if (e.detail === 2) {
          const [from, to] = wordAt(spots, start);
          select(spots[from], spots[to]);
          move = (ev) => {
            const [a, b] = wordAt(spots, near(ev));
            if (a < from) select(spots[to], spots[a]);
            else select(spots[from], spots[Math.max(to, b)]);
          };
        } else {
          const base = e.shiftKey && sel.anchorNode && div.contains(sel.anchorNode)
            ? { node: sel.anchorNode, at: sel.anchorOffset }
            : spots[start.index];
          select(base, spots[start.index]);
          move = (ev) => select(base, spots[near(ev).index]);
        }
      }
    }

    // A press on selected text starts a new selection; the browser would drag the old one away
    if (!move && !e.defaultPrevented && e.detail === 1 && !e.shiftKey) {
      const sel = window.getSelection();
      if (sel.rangeCount && !sel.isCollapsed && div.contains(sel.anchorNode)) sel.collapseToStart();
    }

    const onMove = (ev) => {
      if (!(ev.buttons & 1)) stopDrag?.();
      else if (move && div.isContentEditable) move(ev);
    };
    const onUp = () => {
      stopDrag?.();
      // Released outside the text: that click belongs to the selection, it must not end editing
      const ignoreClick = (ev) => {
        if (fo.contains(ev.target)) return;
        ev.stopPropagation();
        ev.preventDefault();
      };
      window.addEventListener('click', ignoreClick, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', ignoreClick, true), 0);
    };
    stopDrag = () => {
      window.removeEventListener('mousemove', onMove, true);
      window.removeEventListener('mouseup', onUp, true);
      stopDrag = null;
    };
    window.addEventListener('mousemove', onMove, true);
    window.addEventListener('mouseup', onUp, true);
  };

  // A press right beside the box belongs to the text too
  const onPressBeside = (e) => {
    if (e.button !== 0 || fo.contains(e.target) || !e.target.closest?.('.page-svg-container, [data-editor-canvas]')) return;
    if (e.target.closest('button, input, .resize-handle') || !isPointOnBox(fo, e.clientX, e.clientY)) return;
    e.stopPropagation();
    if (e.type === 'mousedown') onMouseDown(e);
  };

  div.addEventListener('mousedown', onMouseDown);
  window.addEventListener('pointerdown', onPressBeside, true);
  window.addEventListener('mousedown', onPressBeside, true);
  return () => {
    stopDrag?.();
    window.removeEventListener('pointerdown', onPressBeside, true);
    window.removeEventListener('mousedown', onPressBeside, true);
    div.removeEventListener('mousedown', onMouseDown);
  };
};

/**
 * True when a point of the screen is on the text box or a few pixels beside it: selecting often starts right at
 * the edge, and that must not end editing.
 */
export const isPointOnBox = (fo, clientX, clientY) => {
  const matrix = fo.getScreenCTM();
  if (!matrix) return false;
  const p = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
  const num = (name) => parseFloat(fo.getAttribute(name)) || 0;
  const mx = 6 / (Math.hypot(matrix.a, matrix.b) || 1);
  const my = 6 / (Math.hypot(matrix.c, matrix.d) || 1);
  return p.x >= num('x') - mx && p.x <= num('x') + num('width') + mx && p.y >= num('y') - my && p.y <= num('y') + num('height') + my;
};

/** Start drawing for `div` (the editable part of the text box `fo`). Returns a function that stops it. */
export const startTextCaret = (fo, div) => {
  const container = fo.closest('.page-svg-container');
  if (!container) return () => {};
  addStyle();
  const layer = document.createElement('div');
  layer.className = 'pe-text-caret-layer';
  container.appendChild(layer);
  // The cursor is outside the zoomed page: inside it, zooming made it thicker, thinner or blurry
  const canvas = fo.closest('[data-editor-canvas]') || document.body;
  const caretLayer = document.createElement('div');
  caretLayer.className = 'pe-text-caret-layer';
  canvas.appendChild(caretLayer);
  document.body.classList.toggle(SMALL_TEXT_CLASS, isSmallText(div));
  let frame = 0;

  const draw = () => {
    frame = 0;
    layer.replaceChildren();
    caretLayer.replaceChildren();
    const sel = window.getSelection();
    const range = sel?.rangeCount ? sel.getRangeAt(0) : null;
    const isInside = range && div.isConnected && div.contains(range.startContainer) && div.contains(range.endContainer);
    const caret = isInside && range.collapsed ? findCaret(fo, div, range) : null;
    // No position for the cursor (empty line): leave it to the browser
    document.body.classList.toggle(OWN_CARET_CLASS, Boolean(caret));
    const matrix = isInside ? fo.getScreenCTM() : null;
    const page = container.getBoundingClientRect();
    const scale = page.width / container.offsetWidth;
    if (!matrix || !scale) return;

    const dpr = window.devicePixelRatio || 1;
    const angle = Math.atan2(matrix.b, matrix.a);
    const view = fo.getAttribute('data-scrollable') === 'true' ? div.getBoundingClientRect() : null;
    const unit = Math.hypot(matrix.c, matrix.d); // screen pixels in one unit of the box
    const boxTop = parseFloat(fo.getAttribute('y')) || 0;
    const boxBottom = boxTop + (parseFloat(fo.getAttribute('height')) || 0);
    const boxLeft = parseFloat(fo.getAttribute('x')) || 0;
    const boxRight = boxLeft + (parseFloat(fo.getAttribute('width')) || 0);
    // The highlight is one text line tall (letters of some fonts claim more, which stuck out of the box), the
    // cursor as tall as the letters, so it does not melt into the outline of the box.
    // `r` is the place of the cursor, `h` its height and `w` its width on the screen.
    const drawCaret = (r, w, h, holder, css) => {
      const cs = window.getComputedStyle(holder);
      const lineHeight = parseFloat(cs.lineHeight) || h / unit;
      const height = Math.min(lineHeight, parseFloat(cs.fontSize) * 1.05);
      const middle = new DOMPoint(r.left + r.width / 2, r.top + r.height / 2).matrixTransform(matrix.inverse());
      // Browsers place lines on whole units: take that rounding back at the edges of the box
      const top = middle.y - lineHeight / 2;
      if (top < boxTop && boxTop - top <= 1) middle.y += boxTop - top;
      else if (top + lineHeight > boxBottom && top + lineHeight - boxBottom <= 1) middle.y -= top + lineHeight - boxBottom;
      // Beside the outline, not on it; and not outside after the space that hangs at the end of a wrapped line
      const gap = Math.min(3 / unit, (boxRight - boxLeft) / 4);
      const wraps = cs.whiteSpace !== 'pre' && cs.whiteSpace !== 'nowrap';
      if (Math.abs(middle.x - boxLeft) < gap || (wraps && middle.x < boxLeft)) middle.x = boxLeft + gap;
      else if (Math.abs(middle.x - boxRight) < gap || (wraps && middle.x > boxRight)) middle.x = boxRight - gap;
      const { x, y } = middle.matrixTransform(matrix);
      if (view && (y < view.top || y > view.bottom)) return; // scrolled out of the box
      const node = document.createElement('div');
      // Real screen pixels, on whole pixels, so it is equally thin and sharp at every zoom
      const origin = caretLayer.getBoundingClientRect();
      const isUpright = Math.abs(Math.sin(angle)) < 0.001;
      const snap = (n) => (isUpright ? Math.round(n * dpr) / dpr : n);
      const tall = Math.max(snap(height * unit), 4);
      node.className = 'pe-text-caret';
      node.style.cssText = `left:${snap(x - w / 2) - origin.left}px;top:${snap(y - tall / 2) - origin.top}px;width:${w}px;height:${tall}px;${isUpright ? '' : `transform-origin:50% 50%;transform:rotate(${angle}rad);`}${css}`;
      caretLayer.appendChild(node);
    };

    if (caret) {
      if (document.activeElement !== div) return;
      const { rect, holder } = caret;
      const color = window.getComputedStyle(holder).color;
      const [r, g, b, a = 1] = (color.match(/[\d.]+/g) || [0, 0, 0]).map(Number);
      const isClear = a < 0.4; // e.g. gradient text
      const isLight = !isClear && r * 0.3 + g * 0.59 + b * 0.11 > 170;
      // The usual 1px cursor. Light text gets a hair-thin dark edge, or it would not show on a white page.
      drawCaret(rect, Math.max(1, Math.round(dpr)) / dpr, Math.hypot(rect.width, rect.height), holder,
        `background:${isClear ? '#000' : color};${isLight ? `box-shadow:0 0 0 ${1 / dpr}px rgba(0,0,0,0.55)` : ''}`);
      return;
    }

    const c = Math.abs(Math.cos(angle));
    const s = Math.abs(Math.sin(angle));
    // One strip per line: separate pieces left gaps and darker overlaps between words
    const strips = [];
    const inverse = matrix.inverse();
    const across = Math.hypot(matrix.a, matrix.b);
    selectedRects(div, range).forEach(({ rect: r, holder, height }) => {
      if (view && (r.top + r.height / 2 < view.top || r.top + r.height / 2 > view.bottom)) return; // scrolled out
      // The browser gives the upright rectangle around turned text: work out its real sides
      const h = height || r.height;
      const w = Math.max(0, c > s ? (r.width - h * s) / c : (r.height - h * c) / s);
      const middle = new DOMPoint(r.left + r.width / 2, r.top + r.height / 2).matrixTransform(inverse);
      const cs = window.getComputedStyle(holder);
      const line = parseFloat(cs.lineHeight) || h / unit;
      let left = middle.x - w / across / 2;
      let right = middle.x + w / across / 2;
      if (cs.whiteSpace !== 'pre' && cs.whiteSpace !== 'nowrap') {
        // The space at the end of a wrapped line hangs outside the box
        left = Math.max(left, boxLeft);
        right = Math.min(right, boxRight);
      }
      if (right <= left) return;
      const top = middle.y - line / 2;
      const last = strips[strips.length - 1];
      if (last && Math.abs((last.top + last.bottom) / 2 - middle.y) < Math.min(line, last.bottom - last.top) / 2) {
        last.left = Math.min(last.left, left);
        last.right = Math.max(last.right, right);
        last.top = Math.min(last.top, top);
        last.bottom = Math.max(last.bottom, top + line);
      } else strips.push({ left, right, top, bottom: top + line });
    });
    if (!strips.length) return;

    // Solid strips in a see-through sheet: where two lines touch, the color stays even
    // Sized in screen pixels and scaled back: browsers round sizes, on a zoomed page that left lines between rows
    const sheet = document.createElement('div');
    sheet.style.cssText = 'opacity:0.35';
    strips.forEach((strip, i) => {
      // Browsers place lines on whole units: take that rounding back at the edges of the box
      if (strip.top < boxTop && boxTop - strip.top <= 1) {
        strip.bottom += boxTop - strip.top;
        strip.top = boxTop;
      } else if (strip.bottom > boxBottom && strip.bottom - boxBottom <= 1) {
        strip.top -= strip.bottom - boxBottom;
        strip.bottom = boxBottom;
      }
      const next = strips[i + 1];
      const bottom = next && next.top - strip.bottom < 1 && next.top > strip.top ? Math.max(strip.bottom, next.top + 0.5 / unit) : strip.bottom;
      const at = new DOMPoint((strip.left + strip.right) / 2, (strip.top + bottom) / 2).matrixTransform(matrix);
      const node = document.createElement('div');
      node.style.cssText = `position:absolute;left:0;top:0;transform-origin:0 0;width:${(strip.right - strip.left) * across}px;height:${(bottom - strip.top) * unit}px;transform:translate(${(at.x - page.left) / scale}px,${(at.y - page.top) / scale}px) scale(${1 / scale}) rotate(${angle}rad) translate(-50%,-50%);background:rgb(51,144,255)`;
      sheet.appendChild(node);
    });
    layer.appendChild(sheet);
  };

  const stopMouseSelection = startMouseSelection(fo, div);

  // Zooming and scrolling move the page without any change in the text: follow it
  let place = '';
  let follow = 0;
  const watchPlace = () => {
    const m = fo.getScreenCTM();
    const now = m ? `${m.a} ${m.b} ${m.e} ${m.f} ${window.devicePixelRatio}` : '';
    if (now !== place) {
      place = now;
      draw();
    }
    follow = requestAnimationFrame(watchPlace);
  };

  const schedule = () => { if (!frame) frame = requestAnimationFrame(draw); };
  const observer = new MutationObserver(schedule); // typing, and changes from the properties panel
  observer.observe(fo, { attributes: true, childList: true, characterData: true, subtree: true });
  document.addEventListener('selectionchange', schedule);
  div.addEventListener('focus', schedule);
  div.addEventListener('blur', schedule);
  div.addEventListener('scroll', schedule);
  watchPlace();

  return () => {
    cancelAnimationFrame(frame);
    cancelAnimationFrame(follow);
    observer.disconnect();
    stopMouseSelection();
    document.removeEventListener('selectionchange', schedule);
    div.removeEventListener('focus', schedule);
    div.removeEventListener('blur', schedule);
    div.removeEventListener('scroll', schedule);
    document.body.classList.remove(OWN_CARET_CLASS, SMALL_TEXT_CLASS);
    layer.remove();
    caretLayer.remove();
  };
};
