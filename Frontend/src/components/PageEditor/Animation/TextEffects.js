import { getPageFrameState } from './AnimationRunner';
import { SPLIT_TEXT_ATTR, SPLIT_TEXT_END } from '../utils/splitTextMarkup';

/**
 * Text effects: the text appears (or moves) letter by letter, word by word or line by line.
 *
 * Saved on the text element:  data-text-effect="fade-up"
 *                             data-text-effect-speed="0.6"   seconds one letter / word takes
 *                             data-text-effect-step="0.03"   seconds between two letters
 *
 * While an effect plays, every text node is swapped for spans; stop() puts the very same text nodes
 * back, so the text and its styling are never changed. Lines keep their original breaks.
 */

export const TEXT_EFFECT_DEFAULTS = { speed: 0.6, step: 0.03 };

const MAX_STAGGER_MS = 4000; // long text: letters follow each other faster instead of taking minutes
const MAX_LETTERS = 1500;    // above this, move whole words (keeps old phones smooth)

const OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
const BACK = 'cubic-bezier(0.34, 1.56, 0.64, 1)';

/**
 * unit   letter | word | line | block
 * frames keyframes of one unit; a single frame means "from here to the normal text"
 * from   start offset in em, for text that cannot be split (SVG text, right-to-left, gradient text)
 * pace   step multiplier, time: speed multiplier
 */
const EFFECTS = {
  'fade': { label: 'Fade', unit: 'letter', easing: 'ease-out', frames: () => [{ opacity: 0 }] },
  'fade-up': { label: 'Fade Up', unit: 'letter', from: [0, 0.6], frames: () => [{ opacity: 0, transform: 'translateY(0.6em)' }] },
  'typewriter': { label: 'Typewriter', unit: 'letter', pace: 1.6, instant: true, frames: () => [{ opacity: 0 }, { opacity: 0 }] },
  'fade-down': { label: 'Fade Down', unit: 'letter', from: [0, -0.6], frames: () => [{ opacity: 0, transform: 'translateY(-0.6em)' }] },
  'words-up': { label: 'Words Up', unit: 'word', from: [0, 0.8], frames: () => [{ opacity: 0, transform: 'translateY(0.8em)' }] },
  'lines-up': { label: 'Lines Up', unit: 'line', from: [0, 1], time: 1.3, frames: () => [{ opacity: 0, transform: 'translateY(1em)' }] },
  'reveal-up': {
    label: 'Reveal Up', unit: 'letter', from: [0, 0.6],
    frames: () => [
      { transform: 'translateY(100%)', clipPath: 'inset(-20% -30% 100% -30%)' },
      { transform: 'translateY(0)', clipPath: 'inset(-20% -30% -30% -30%)' }
    ]
  },
  'reveal-down': {
    label: 'Reveal Down', unit: 'letter', from: [0, -0.6],
    frames: () => [
      { transform: 'translateY(-100%)', clipPath: 'inset(100% -30% -20% -30%)' },
      { transform: 'translateY(0)', clipPath: 'inset(-30% -30% -20% -30%)' }
    ]
  },
  'wipe': {
    label: 'Wipe', unit: 'block', time: 2, easing: 'cubic-bezier(0.65, 0, 0.35, 1)',
    frames: () => [{ clipPath: 'inset(-10% 100% -10% 0)' }, { clipPath: 'inset(-10% -2% -10% 0)' }]
  },
  'blur-in': { label: 'Blur In', unit: 'word', time: 1.2, frames: () => [{ opacity: 0, filter: 'blur(0.35em)' }, { opacity: 1, filter: 'blur(0)' }] },
  'slide-left': { label: 'Slide Left', unit: 'word', from: [1.5, 0], frames: () => [{ opacity: 0, transform: 'translateX(1.5em)' }] },
  'slide-right': { label: 'Slide Right', unit: 'word', from: [-1.5, 0], reverse: true, frames: () => [{ opacity: 0, transform: 'translateX(-1.5em)' }] },
  'glide': { label: 'Glide', unit: 'letter', from: [-1, 0], frames: () => [{ opacity: 0, transform: 'translateX(-1em) skewX(20deg)' }] },
  'scale-up': { label: 'Scale Up', unit: 'letter', frames: () => [{ opacity: 0, transform: 'scale(0.3)' }] },
  'scale-down': { label: 'Scale Down', unit: 'letter', frames: () => [{ opacity: 0, transform: 'scale(1.8)' }] },
  'pop': { label: 'Pop', unit: 'letter', easing: BACK, frames: () => [{ opacity: 0, transform: 'scale(0)' }, { opacity: 1, offset: 0.4 }, { opacity: 1, transform: 'scale(1)' }] },
  'bounce': {
    label: 'Bounce', unit: 'letter', from: [0, -0.8], time: 1.4, easing: 'linear',
    frames: () => [
      { opacity: 0, transform: 'translateY(-1em)', easing: 'ease-in' },
      { opacity: 1, transform: 'translateY(0)', offset: 0.45, easing: 'ease-out' },
      { transform: 'translateY(-0.28em)', offset: 0.65, easing: 'ease-in' },
      { transform: 'translateY(0)', offset: 0.82, easing: 'ease-out' },
      { transform: 'translateY(-0.08em)', offset: 0.91, easing: 'ease-in' },
      { opacity: 1, transform: 'translateY(0)' }
    ]
  },
  'flip': {
    label: 'Flip', unit: 'letter', origin: '50% 100%',
    frames: () => [{ opacity: 0, transform: 'perspective(6em) rotateX(-90deg)' }, { opacity: 1, transform: 'perspective(6em) rotateX(0deg)' }]
  },
  'turn': {
    label: 'Turn', unit: 'letter',
    frames: () => [{ opacity: 0, transform: 'perspective(6em) rotateY(90deg)' }, { opacity: 1, transform: 'perspective(6em) rotateY(0deg)' }]
  },
  'swing': { label: 'Swing', unit: 'letter', origin: '0% 100%', easing: BACK, frames: () => [{ opacity: 0, transform: 'rotate(-35deg)' }] },
  'gather': {
    label: 'Gather', unit: 'letter', order: 'word',
    frames: (u) => [{ opacity: 0, transform: `translateX(${(u.offset * 0.35).toFixed(2)}em)` }]
  },
  'sparkle': { label: 'Sparkle', unit: 'letter', order: 'random', easing: 'ease-out', frames: () => [{ opacity: 0 }] },
  'decode': { label: 'Decode', unit: 'letter', decode: true },
  'color-fill': { label: 'Color Fill', unit: 'letter', easing: 'linear', visible: true, frames: () => [{ opacity: 0.2 }] },
  'wave': {
    label: 'Wave', unit: 'letter', visible: true, easing: 'ease-in-out',
    frames: () => [{ transform: 'translateY(0)' }, { transform: 'translateY(-0.35em)' }, { transform: 'translateY(0)' }]
  },
  'shimmer': {
    label: 'Shimmer', unit: 'letter', visible: true, easing: 'ease-in-out',
    frames: () => [{ opacity: 1 }, { opacity: 0.25 }, { opacity: 1 }]
  },
  'soft-rise': {
    label: 'Soft Rise', unit: 'word', from: [0, 0.5], time: 1.4,
    frames: () => [{ opacity: 0, transform: 'translateY(0.5em)', filter: 'blur(0.25em)' }, { opacity: 1, transform: 'translateY(0)', filter: 'blur(0)' }]
  },
  'word-drop': { label: 'Word Drop', unit: 'word', from: [0, -1.2], easing: BACK, frames: () => [{ opacity: 0, transform: 'translateY(-1.2em)' }] },
  'word-zoom': {
    label: 'Word Zoom', unit: 'word', time: 1.2,
    frames: () => [{ opacity: 0, transform: 'scale(1.6)', filter: 'blur(0.2em)' }, { opacity: 1, transform: 'scale(1)', filter: 'blur(0)' }]
  },
  'lines-slide': { label: 'Lines Slide', unit: 'line', from: [-2, 0], time: 1.4, frames: () => [{ opacity: 0, transform: 'translateX(-2em)' }] },
  'lines-focus': {
    label: 'Lines Focus', unit: 'line', time: 1.6,
    frames: () => [{ opacity: 0, filter: 'blur(0.4em)' }, { opacity: 1, filter: 'blur(0)' }]
  },
  'curtain': {
    label: 'Curtain', unit: 'block', time: 2, easing: 'cubic-bezier(0.65, 0, 0.35, 1)',
    frames: () => [{ clipPath: 'inset(-10% 50% -10% 50%)' }, { clipPath: 'inset(-10% -2% -10% -2%)' }]
  },
  'wipe-down': {
    label: 'Wipe Down', unit: 'block', time: 2, easing: 'cubic-bezier(0.65, 0, 0.35, 1)',
    frames: () => [{ clipPath: 'inset(-10% -2% 110% -2%)' }, { clipPath: 'inset(-10% -2% -10% -2%)' }]
  },
  'from-center': { label: 'From Center', unit: 'letter', order: 'center', from: [0, 0.4], frames: () => [{ opacity: 0, transform: 'translateY(0.4em)' }] },
  'zigzag': {
    label: 'Zigzag', unit: 'letter', from: [0, 0.7],
    frames: (u) => [{ opacity: 0, transform: `translateY(${u.order % 2 ? '-0.7em' : '0.7em'})` }]
  },
  'roll-in': { label: 'Roll In', unit: 'letter', from: [-1, 0], frames: () => [{ opacity: 0, transform: 'translateX(-1em) rotate(-120deg)' }] },
  'unfold': { label: 'Unfold', unit: 'letter', origin: '50% 80%', easing: BACK, frames: () => [{ opacity: 0, transform: 'scaleY(0)' }] },
  'neon': {
    label: 'Neon', unit: 'letter', order: 'random', easing: 'linear', time: 1.3,
    frames: () => [
      { opacity: 0 }, { opacity: 0.9, offset: 0.15 }, { opacity: 0.1, offset: 0.3 },
      { opacity: 0.8, offset: 0.45 }, { opacity: 0.2, offset: 0.6 }, { opacity: 1 }
    ]
  },
  'jelly': {
    label: 'Jelly', unit: 'letter', visible: true, easing: 'ease-in-out', origin: '50% 80%', time: 1.3,
    frames: () => [
      { transform: 'scale(1, 1)' }, { transform: 'scale(1.25, 0.75)', offset: 0.3 }, { transform: 'scale(0.8, 1.2)', offset: 0.5 },
      { transform: 'scale(1.1, 0.9)', offset: 0.7 }, { transform: 'scale(1, 1)' }
    ]
  },
  'pulse': {
    label: 'Pulse', unit: 'word', visible: true, easing: 'ease-in-out',
    frames: () => [{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }]
  }
};

export const TEXT_EFFECT_LIST = Object.keys(EFFECTS).map(id => ({ id, label: EFFECTS[id].label }));

// Effects of the first version, still saved in some books → the closest new one
const OLD_EFFECTS = {
  slots: 'reveal-up', carousel: 'turn', bloat: 'gather', roulette: 'turn', hinged: 'swing', mexiwave: 'wave',
  enter: 'fade-down', random: 'sparkle', swapsies: 'gather', fading: 'fade', flipping: 'flip', slide: 'glide',
  karaoke: 'color-fill', filling: 'color-fill', blocks: 'wipe', scaling: 'scale-up', turning: 'turn', folding: 'flip',
  bulge: 'pop', perspective: 'scale-up', zipping: 'scale-up', spinning: 'turn', tumbling: 'bounce', bubbling: 'pop',
  swinging: 'swing', rolling: 'glide', blowing: 'glide', meeting: 'swing', conveyor: 'slide-right', cascade: 'fade-down',
  tossing: 'bounce', rising: 'fade-up', twirl: 'turn', backflip: 'flip', jump: 'reveal-up', glare: 'shimmer',
  expanding: 'lines-up', falling: 'fade-down', scrolled: 'lines-up', stream: 'color-fill', reflective: 'reveal-up',
  glitch: 'decode', glitchy: 'decode', strikethrough: 'wipe', taste: 'pop'
};

/** The effect to play for a saved value: itself, its replacement, or 'none'. */
export const resolveTextEffect = (value) => {
  const id = String(value || '').trim().toLowerCase();
  if (EFFECTS[id]) return id;
  if (id.startsWith('bloom')) return 'blur-in';
  return Object.hasOwn(OLD_EFFECTS, id) ? OLD_EFFECTS[id] : 'none';
};

export const readTextEffect = (el) => {
  const num = (attr, fallback) => {
    const v = parseFloat(el?.getAttribute(attr));
    return Number.isFinite(v) && v >= 0 ? v : fallback;
  };
  return {
    effect: resolveTextEffect(el?.getAttribute('data-text-effect')),
    speed: num('data-text-effect-speed', TEXT_EFFECT_DEFAULTS.speed),
    step: num('data-text-effect-step', TEXT_EFFECT_DEFAULTS.step)
  };
};

/** Time between two units so that the last one still starts within MAX_STAGGER_MS. */
export const getStaggerMs = (stepSeconds, count) =>
  count > 1 ? Math.min(stepSeconds * 1000, MAX_STAGGER_MS / (count - 1)) : 0;

/* ------------------------------- splitting ------------------------------- */

const SVG_NS = 'http://www.w3.org/2000/svg';
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;

/** Letters as people see them: emoji and accents / vowel signs (Tamil, Hindi…) stay in one piece. */
export const splitLetters = (text) => {
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), s => s.segment);
  }
  return Array.from(text);
};

const shuffle = (list) => {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
};

const collectText = (el, win) => {
  const nodes = [];  // HTML text nodes to split
  const whole = new Set(); // elements that must move in one piece
  const walk = (node) => {
    if (node.nodeType === 3) {
      if (!node.data.trim()) return;
      const parent = node.parentElement;
      if (parent.namespaceURI === SVG_NS) { whole.add(parent.closest('text') || parent); return; }
      nodes.push(node);
      return;
    }
    if (node.nodeType !== 1 || ['STYLE', 'SCRIPT', 'style', 'script', 'defs', 'title'].includes(node.tagName)) return;
    node.childNodes.forEach(walk);
  };
  walk(el);

  // Right-to-left text and gradient text cannot be cut into letters without breaking their look
  const htmlRoot = (node) => {
    let root = node.parentElement;
    while (root !== el && root.parentElement && root.parentElement.namespaceURI !== SVG_NS) root = root.parentElement;
    return root;
  };
  const special = new Set();
  nodes.forEach(node => {
    const root = htmlRoot(node);
    if (special.has(root)) return;
    let isSpecial = RTL.test(node.data);
    for (let p = node.parentElement; p && !isSpecial; p = p === root ? null : p.parentElement) {
      const cs = win.getComputedStyle(p);
      isSpecial = (cs.webkitBackgroundClip || cs.backgroundClip) === 'text';
    }
    if (isSpecial) special.add(root);
  });
  special.forEach(root => whole.add(root));
  return { nodes: nodes.filter(n => !special.has(htmlRoot(n))), whole: [...whole], htmlRoot };
};

/** Underline / strike-through is not passed down to inline-blocks: read it from the text's parents. */
const getDecoration = (node, root, win) => {
  for (let p = node.parentElement; p; p = p === root ? null : p.parentElement) {
    const cs = win.getComputedStyle(p);
    if (cs.textDecorationLine && cs.textDecorationLine !== 'none') {
      return `${cs.textDecorationLine} ${cs.textDecorationStyle} ${cs.textDecorationColor}`;
    }
  }
  return '';
};

const splitNodes = (nodes, doc, byLetter, htmlRoot) => {
  const win = doc.defaultView;
  const range = doc.createRange();

  // 1. Read everything first (the layout must still be the original one)
  const plans = nodes.map(node => {
    const root = htmlRoot(node);
    const rect = root.getBoundingClientRect();
    const scale = (root.offsetWidth && rect.width / root.offsetWidth) || 1;
    const parentStyle = win.getComputedStyle(node.parentElement);
    const parts = []; // whitespace string, or { letters, width, top }
    const re = /(\s+)|(\S+)/g;
    let m;
    while ((m = re.exec(node.data))) {
      if (m[1]) { parts.push(m[1]); continue; }
      // A long word may run over several lines: one piece per line
      const letters = splitLetters(m[2]);
      range.setStart(node, m.index);
      range.setEnd(node, m.index + m[2].length);
      const isBroken = range.getClientRects().length > 1;
      let at = m.index;
      let piece = null;
      const pieces = [];
      const measure = (p) => {
        range.setStart(node, p.start);
        range.setEnd(node, p.end);
        const r = range.getBoundingClientRect();
        p.width = r.width / scale;
        p.top = r.top;
      };
      letters.forEach(letter => {
        let top = 0;
        if (isBroken) {
          range.setStart(node, at);
          range.setEnd(node, at + letter.length);
          top = range.getBoundingClientRect().top;
        }
        if (!piece || Math.abs(top - piece.lineTop) > 2) {
          piece = { letters: [], start: at, end: at, lineTop: top };
          pieces.push(piece);
        }
        piece.letters.push(letter);
        at += letter.length;
        piece.end = at;
      });
      pieces.forEach(measure);
      parts.push(...pieces);
    }
    return { node, parts, scale, decoration: getDecoration(node, root, win), capitalize: parentStyle.textTransform === 'capitalize' };
  });

  // 2. Swap the text nodes for spans
  const words = [];
  const holders = plans.map(({ node, parts, scale, decoration, capitalize }) => {
    const holder = doc.createElement('span');
    holder.setAttribute(SPLIT_TEXT_ATTR, encodeURIComponent(node.data)); // see splitTextMarkup.js
    parts.forEach(part => {
      if (typeof part === 'string') { holder.appendChild(doc.createTextNode(part)); return; }
      const word = doc.createElement('span');
      word.style.cssText = 'display:inline-block;white-space:pre;text-indent:0;';
      const pieces = byLetter ? part.letters : [part.letters.join('')];
      const letters = pieces.map((letter, i) => {
        const span = doc.createElement('span');
        span.style.cssText = 'display:inline-block;white-space:pre;text-indent:0;';
        if (decoration) span.style.textDecoration = decoration;
        if (capitalize && i > 0) span.style.textTransform = 'none';
        span.textContent = letter;
        word.appendChild(span);
        return span;
      });
      holder.appendChild(word);
      words.push({ el: word, letters, width: part.width, top: part.top, scale });
    });
    holder.appendChild(doc.createComment(SPLIT_TEXT_END));
    node.parentNode.replaceChild(holder, node);
    return { holder, node };
  });

  // 3. Letters lose their kerning: give each word its original width, so no line breaks elsewhere
  words.map(w => w.el.getBoundingClientRect().width / w.scale).forEach((width, i) => {
    const diff = words[i].width - width;
    if (words[i].width > 0 && width > 0 && Math.abs(diff) > 0.01) words[i].el.style.marginRight = `${diff.toFixed(3)}px`;
  });

  const restore = () => holders.forEach(({ holder, node }) => holder.parentNode?.replaceChild(node, holder));
  return { words, restore };
};

/* -------------------------------- playing -------------------------------- */

const DECODE_GLYPHS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghkmnpqrstuvwxyz0123456789#%&*+=?';

/** Decode: each letter flickers through random signs before the real one stays. */
const decodeUnits = (units, step, speedMs, win) => {
  units.forEach(u => { u.width = u.el.getBoundingClientRect().width / u.scale; u.text = u.el.textContent; });
  units.forEach(u => {
    if (u.width) u.el.style.width = `${u.width}px`;
    u.el.style.textAlign = 'center';
    u.el.style.visibility = 'hidden';
  });
  let timer = 0;
  return {
    play: () => {
      const start = win.performance.now();
      timer = win.setInterval(() => {
        const t = win.performance.now() - start;
        units.forEach((u, i) => {
          if (u.done || t < i * step) return;
          u.el.style.visibility = '';
          u.done = t >= i * step + speedMs;
          u.el.textContent = u.done ? u.text : DECODE_GLYPHS[Math.floor(Math.random() * DECODE_GLYPHS.length)];
        });
        if (units.every(u => u.done)) win.clearInterval(timer);
      }, 45);
    },
    cancel: () => win.clearInterval(timer)
  };
};

/**
 * Plays the effect of one element. With paused: true the text is only set to its first (hidden)
 * state until play(). Returns null when there is nothing to play.
 *   duration  seconds until the text is back to normal
 *   stop()    puts the original text back at any time
 */
export const playTextEffect = (el, { effect, speed, step, paused = false, onFinish } = {}) => {
  const saved = readTextEffect(el);
  const id = effect ? resolveTextEffect(effect) : saved.effect;
  const def = EFFECTS[id];
  const doc = el?.ownerDocument;
  const win = doc?.defaultView;
  if (!def || !win || !el.isConnected) return null;
  el.__textEffect?.stop();

  const { nodes, whole, htmlRoot } = collectText(el, win);
  if (!nodes.length && !whole.length) return null;

  const speedMs = Math.max(50, (speed ?? saved.speed) * 1000 * (def.time || 1));
  const stepSeconds = (step ?? saved.step) * (def.pace || 1);
  const easing = def.easing || OUT;
  const animations = [];
  let restore = () => { };
  let decoder = null;
  let total = 0;

  const animate = (target, frames, delay, duration = speedMs, ease = easing) => {
    // A lone keyframe would count as the end state: pin it to the start
    const a = target.animate(frames.length === 1 ? [{ ...frames[0], offset: 0 }] : frames, { duration, delay, easing: ease, fill: 'backwards' });
    a.pause();
    animations.push(a);
    total = Math.max(total, delay + duration);
  };

  // Text that stays in one piece
  const [dx, dy] = def.from || [0, 0];
  whole.forEach((target, i) => {
    const frames = def.unit === 'block' ? def.frames()
      : def.visible ? [{ opacity: 1 }, { opacity: 0.3 }, { opacity: 1 }]
        : [{ opacity: 0, translate: `${dx}em ${dy}em` }];
    animate(target, frames, i * getStaggerMs(stepSeconds * 3, whole.length));
  });

  if (nodes.length && def.unit === 'block') {
    [...new Set(nodes.map(htmlRoot))].forEach(root => animate(root, def.frames(), 0));
  } else if (nodes.length) {
    const letterCount = nodes.reduce((n, node) => n + node.data.length, 0);
    const byLetter = def.unit === 'letter' && letterCount <= MAX_LETTERS;
    const split = splitNodes(nodes, doc, byLetter, htmlRoot);
    restore = split.restore;

    const units = [];
    split.words.forEach((w, wordIndex) => w.letters.forEach((span, i) => {
      units.push({ el: span, scale: w.scale, wordIndex, offset: i - (w.letters.length - 1) / 2, order: units.length });
    }));

    let slots = units.length;
    let pace = byLetter ? 1 : 3;
    if (def.unit === 'line') {
      const tops = [...new Set(split.words.map(w => Math.round(w.top / 3)))].sort((a, b) => a - b);
      units.forEach(u => { u.order = tops.indexOf(Math.round(split.words[u.wordIndex].top / 3)); });
      slots = tops.length;
      pace = 6;
    } else if (def.order === 'word') {
      units.forEach(u => { u.order = u.wordIndex; });
      slots = split.words.length;
      pace = 3;
    } else if (def.order === 'random') {
      shuffle(units.map((_, i) => i)).forEach((n, i) => { units[i].order = n; });
    } else if (def.order === 'center') {
      const middle = (units.length - 1) / 2;
      units.forEach(u => { u.order = Math.floor(Math.abs(u.order - middle)); });
      slots = Math.ceil(units.length / 2);
    } else if (def.reverse) {
      units.forEach(u => { u.order = units.length - 1 - u.order; });
    }

    const stepMs = getStaggerMs(stepSeconds * pace, slots);
    if (def.decode) {
      decoder = decodeUnits(units, stepMs, speedMs, win);
      total = Math.max(total, (units.length - 1) * stepMs + speedMs + 60);
    } else {
      units.forEach(u => {
        if (def.origin) u.el.style.transformOrigin = def.origin;
        if (def.instant) animate(u.el, def.frames(u), 0, u.order * stepMs + 1, 'linear');
        else animate(u.el, def.frames(u), u.order * stepMs);
      });
    }
  }

  let timer = 0;
  let isOver = false;
  const handle = {
    duration: total / 1000,
    play: () => {
      if (isOver || timer) return;
      animations.forEach(a => a.play());
      decoder?.play();
      timer = win.setTimeout(() => { handle.stop(); onFinish?.(); }, total + 50);
    },
    stop: () => {
      if (isOver) return;
      isOver = true;
      win.clearTimeout(timer);
      animations.forEach(a => a.cancel());
      decoder?.cancel();
      restore();
      if (el.__textEffect === handle) delete el.__textEffect;
    }
  };
  el.__textEffect = handle;
  if (!paused) handle.play();
  return handle;
};

/**
 * Reader (preview and published book): plays the text effects of a page each time it is shown.
 * While the page is hidden its texts wait in their first state, so they never flash up first.
 */
export const initTextEffectsPlayer = (doc) => {
  const win = doc.defaultView;
  if (!win || doc.__textEffectsBound) return;
  const els = [...doc.querySelectorAll('[data-text-effect]')].filter(el => readTextEffect(el).effect !== 'none');
  if (!els.length) return;
  doc.__textEffectsBound = true;

  const calm = !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let handles = [];
  const prepare = () => {
    handles.forEach(h => h.stop());
    handles = els.map(el => {
      try { return playTextEffect(el, { paused: true, ...(calm && { effect: 'wipe', speed: 0.05 }) }); }
      catch (err) { console.warn('[initTextEffectsPlayer] Effect could not be prepared', err); return null; }
    }).filter(Boolean);
  };

  let isShown = false;
  const check = () => {
    const state = getPageFrameState(doc);
    if (state === null || state === isShown) return;
    isShown = state;
    if (isShown) handles.forEach(h => h.play());
    else prepare();
  };
  const start = () => {
    prepare();
    check();
    const timer = win.setInterval(check, 100);
    win.addEventListener('pagehide', () => { win.clearInterval(timer); handles.forEach(h => h.stop()); });
  };
  // Letters are measured, so the page's fonts must be there (but never wait for them forever)
  let isStarted = false;
  const startOnce = () => { if (!isStarted) { isStarted = true; start(); } };
  if (doc.fonts?.ready) doc.fonts.ready.then(startOnce, startOnce);
  win.setTimeout(startOnce, 1500);
};
