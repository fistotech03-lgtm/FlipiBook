/**
 * textBlockEdits.js
 * In-place edits on a text box (list prefixes, letter case). They change only the characters
 * involved, so colors, sizes and other formatting inside the text are kept.
 */

const LIST_PREFIX = /^\s*(?:•|\d+\.)[ \u00a0]/;
const BLOCK_TAGS = new Set(['div', 'p', 'li', 'ul', 'ol']);

/** Element that directly holds the text: the scroller of a scrollable box, else the box's own div. */
export const getTextDiv = (el) => {
  if (!el || el.tagName?.toLowerCase() !== 'foreignobject') return null;
  return el.querySelector('.flipbook-text-scrollbar') || el.firstElementChild;
};

const getTextNodes = (root) => {
  const nodes = [];
  const walker = root.ownerDocument.createTreeWalker(root, 4 /* SHOW_TEXT */);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
  return nodes;
};

/** Text nodes grouped by visual line (<br>, block elements, line breaks, SVG tspan lines). */
const collectLines = (root) => {
  const isSvgText = root.tagName.toLowerCase() === 'text';
  const keepsBreaks = !isSvgText && window.getComputedStyle(root).whiteSpace.startsWith('pre');
  const lines = [[]];
  let lastY = null;
  const lineGap = Math.min(2, (parseFloat(window.getComputedStyle(root).fontSize) || 16) * 0.4);

  const visit = (parent) => {
    Array.from(parent.childNodes).forEach((node) => {
      if (node.nodeType === 3) {
        let rest = node;
        let at = keepsBreaks ? rest.data.indexOf('\n') : -1;
        while (at !== -1) {
          const after = rest.splitText(at + 1);
          lines[lines.length - 1].push(rest);
          lines.push([]);
          rest = after;
          at = rest.data.indexOf('\n');
        }
        lines[lines.length - 1].push(rest);
        return;
      }
      if (node.nodeType !== 1) return;
      const tag = node.tagName.toLowerCase();
      if (tag === 'br') {
        lines.push([]);
        return;
      }
      if (tag === 'tspan') {
        const y = node.getAttribute('y');
        const movesDown = y !== null && lastY !== null && Math.abs(parseFloat(y) - parseFloat(lastY)) > lineGap;
        if (node.getAttribute('dy') || movesDown) lines.push([]);
        if (y !== null) lastY = y;
      }
      const isBlock = BLOCK_TAGS.has(tag);
      if (isBlock) lines.push([]);
      visit(node);
      if (isBlock) lines.push([]);
    });
  };
  visit(root);
  return lines;
};

/** 'disc' | 'decimal' | 'none', from the plain text of a box. */
export const detectListType = (text) => {
  const lines = String(text || '').split('\n').filter((l) => l.trim());
  if (!lines.length) return 'none';
  if (lines.every((l) => /^\s*•[ \u00a0]/.test(l))) return 'disc';
  if (lines.every((l) => /^\s*\d+\.[ \u00a0]/.test(l))) return 'decimal';
  return 'none';
};

/** Add, switch or remove list prefixes on every non-empty line. */
export const applyListType = (root, type) => {
  let counter = 1;
  collectLines(root).forEach((nodes) => {
    const text = nodes.map((n) => n.data).join('');
    if (!text.trim()) return;

    let toRemove = (text.match(LIST_PREFIX) || [''])[0].length;
    nodes.forEach((n) => {
      if (!toRemove) return;
      const cut = Math.min(toRemove, n.data.length);
      n.data = n.data.slice(cut);
      toRemove -= cut;
    });

    const prefix = type === 'disc' ? '• ' : type === 'decimal' ? `${counter++}. ` : '';
    const first = nodes.find((n) => n.data.length) || nodes[0];
    if (prefix) first.data = prefix + first.data;
  });
};

const CASE_ATTR = 'data-case-original';

const lowerSameLength = (text) => Array.from(text, (c) => {
  const low = c.toLowerCase();
  return low.length === c.length ? low : c;
}).join('');

const readOriginal = (el, current) => {
  try {
    const original = decodeURIComponent(el.getAttribute(CASE_ATTR) || '');
    // Text edited since then: the stored version no longer applies
    if (original.length === current.length && lowerSameLength(original) === lowerSameLength(current)) return original;
  } catch { /* unreadable value: use the current text */ }
  return current;
};

/** Put the originally typed letters back (before editing the text of a capitalized box). */
export const restoreOriginalCase = (el, root) => {
  const nodes = getTextNodes(root);
  const original = readOriginal(el, nodes.map((n) => n.data).join(''));
  let at = 0;
  nodes.forEach((n) => {
    const next = original.slice(at, at + n.data.length);
    at += n.data.length;
    if (n.data !== next) n.data = next;
  });
};

/**
 * CSS `capitalize` only raises first letters ("HELLO" stays "HELLO"), so capitalized parts are
 * lowercased in the text. The typed letters are kept on the box, so other cases can restore them.
 * Returns the attribute value to save.
 */
export const syncCapitalizedText = (el, root) => {
  const nodes = getTextNodes(root);
  const original = readOriginal(el, nodes.map((n) => n.data).join(''));
  let at = 0;
  let changed = false;
  nodes.forEach((n) => {
    const typed = original.slice(at, at + n.data.length);
    at += n.data.length;
    const isCapitalized = window.getComputedStyle(n.parentElement).textTransform === 'capitalize';
    const next = isCapitalized ? lowerSameLength(typed) : typed;
    if (next !== typed) changed = true;
    if (n.data !== next) n.data = next;
  });
  const saved = changed ? encodeURIComponent(original) : '';
  if (saved) el.setAttribute(CASE_ATTR, saved);
  else el.removeAttribute(CASE_ATTR);
  return saved;
};

/** Real size of the text (local units, not rounded). `hugWidth`: the natural width without wrapping. */
export const measureText = (div, hugWidth) => {
  const props = hugWidth ? ['width', 'height', 'min-height'] : ['height', 'min-height'];
  const before = props.map((p) => [p, div.style.getPropertyValue(p), div.style.getPropertyPriority(p)]);
  if (hugWidth) div.style.setProperty('width', 'max-content', 'important');
  div.style.setProperty('height', 'auto', 'important');
  div.style.setProperty('min-height', '0px', 'important');
  const cs = window.getComputedStyle(div);
  const sum = (...names) => names.reduce((total, n) => total + (parseFloat(cs[n]) || 0), 0);
  const outer = cs.boxSizing !== 'border-box';
  const width = parseFloat(cs.width) + (outer ? sum('paddingLeft', 'paddingRight') : 0);
  const height = parseFloat(cs.height) + (outer ? sum('paddingTop', 'paddingBottom') : 0);
  before.forEach(([p, value, priority]) => {
    if (value) div.style.setProperty(p, value, priority);
    else div.style.removeProperty(p);
  });
  // Rounded up a hair, so the last word never wraps
  const up = (n) => Math.ceil((n + 0.02) * 100) / 100;
  return Number.isFinite(width) && Number.isFinite(height) ? { width: up(width), height: up(height) } : null;
};

/**
 * Smallest side of a text box (keeps an empty box clickable). Follows the font size: on scaled pages a
 * whole line can be 1 unit tall, and a fixed minimum would make its box many times bigger than the text.
 */
export const minTextBoxSide = (div) => Math.min(10, (parseFloat(window.getComputedStyle(div).fontSize) || 16) / 2);

/** Position of the first visible character on the screen. */
const firstCharRect = (div) => {
  const node = getTextNodes(div).find((n) => n.data.trim());
  if (!node) return null;
  const at = node.data.search(/\S/);
  const range = div.ownerDocument.createRange();
  range.setStart(node, at);
  range.setEnd(node, at + 1);
  return range.getBoundingClientRect();
};

/** Move the box by a distance measured on the screen. */
export const shiftBoxOnScreen = (el, dx, dy) => {
  const m = el.getScreenCTM?.();
  const det = m ? m.a * m.d - m.b * m.c : 0;
  if (!det || Math.hypot(dx, dy) < 0.01) return;
  const move = (name, d) => el.setAttribute(name, Number(((parseFloat(el.getAttribute(name)) || 0) + d).toFixed(3)));
  move('x', (m.d * dx - m.c * dy) / det);
  move('y', (m.a * dy - m.b * dx) / det);
};

/** Run a change of the box or its layout; the text itself stays exactly where it is. */
export const keepTextInPlace = (el, change) => {
  const div = getTextDiv(el);
  const before = div && firstCharRect(div);
  const result = change();
  const after = before && firstCharRect(div);
  if (after) shiftBoxOnScreen(el, before.left - after.left, before.top - after.top);
  return result;
};

/** Boxes saved with extra space around the text: hug the text, without moving it. */
export const settleTextBox = (el) => {
  const div = getTextDiv(el);
  if (!div || !el.hasAttribute('data-sizing-mode')) return false;
  const cs = window.getComputedStyle(div);
  try {
    // Font still loading: the text would be measured in the fallback font
    if (!document.fonts.check(`${cs.fontWeight} 16px ${cs.fontFamily}`)) return false;
  } catch { return false; }
  return keepTextInPlace(el, () => fitTextBox(el));
};

/**
 * Fit the box to its text (Auto W: width and height, Auto H: height). Fixed / scrollable boxes are
 * left alone. Returns true when the size changed.
 */
export const fitTextBox = (el) => {
  const div = el?.firstElementChild;
  const mode = el?.getAttribute('data-sizing-mode');
  if (!div || mode === 'fixed' || el.getAttribute('data-scrollable') === 'true') return false;
  const size = measureText(div, mode === 'auto-width');
  if (!size) return false;
  const minSide = minTextBoxSide(div);
  let changed = false;

  if (mode === 'auto-width') {
    const boxW = parseFloat(el.getAttribute('width')) || 0;
    const newW = Math.max(size.width, minSide);
    if (Math.abs(newW - boxW) > 0.05) {
      // keep the box anchored according to its alignment
      const oldX = parseFloat(el.getAttribute('x')) || 0;
      const align = div.style.textAlign || el.getAttribute('data-text-align') || 'left';
      if (align === 'center') el.setAttribute('x', oldX - (newW - boxW) / 2);
      else if (align === 'right' || align === 'end') el.setAttribute('x', oldX - (newW - boxW));
      el.setAttribute('width', newW);
      changed = true;
    }
  }

  const boxH = parseFloat(el.getAttribute('height')) || 0;
  const newH = Math.max(size.height, minSide);
  if (Math.abs(newH - boxH) > 0.05) {
    el.setAttribute('height', newH);
    changed = true;
  }
  return changed;
};
