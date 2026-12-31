/**
 * svgVectorImport.js
 * Parses, sanitizes, and namespaces uploaded SVG files into clean inline vector
 * child nodes ready to be inserted into the PageEditor SVG canvas.
 */

import { adoptDesignElements } from './designElements';

const UNSAFE_TAGS = new Set(['script', 'foreignobject', 'iframe', 'object', 'embed']);

export const isSvgFile = (file) => {
  if (!file) return false;
  const type = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  return type === 'image/svg+xml' || name.endsWith('.svg');
};

/** True when a URL / data URL points at an SVG document. */
export const isSvgUrl = (url) => {
  if (!url || typeof url !== 'string') return false;
  const s = url.trim().toLowerCase();
  if (s.startsWith('data:image/svg+xml')) return true;
  return /\.svg(?:$|[?#])/.test(s);
};

/**
 * Reads SVG markup from a File and/or URL (data:, blob:, http). Returns null when the
 * source isn't an SVG or can't be read, so callers can fall back to image insertion.
 */
export const readSvgSource = async ({ file, url } = {}) => {
  try {
    if (file && isSvgFile(file)) {
      const text = await file.text();
      return text && text.includes('<svg') ? text : null;
    }
    if (!isSvgUrl(url)) return null;
    const trimmed = url.trim();
    if (trimmed.toLowerCase().startsWith('data:')) {
      const comma = trimmed.indexOf(',');
      if (comma < 0) return null;
      const meta = trimmed.slice(0, comma);
      const body = trimmed.slice(comma + 1);
      const text = /;base64/i.test(meta)
        ? new TextDecoder().decode(Uint8Array.from(atob(body), (c) => c.charCodeAt(0)))
        : decodeURIComponent(body);
      return text.includes('<svg') ? text : null;
    }
    const res = await fetch(trimmed);
    if (!res.ok) return null;
    const text = await res.text();
    return text && text.includes('<svg') ? text : null;
  } catch {
    return null;
  }
};

const sanitizeNodeTree = (node) => {
  if (!node || node.nodeType !== 1) return;
  const tag = node.tagName.toLowerCase();
  if (UNSAFE_TAGS.has(tag)) {
    node.remove();
    return;
  }

  for (const attr of Array.from(node.attributes || [])) {
    const name = attr.name.toLowerCase();
    const val = (attr.value || '').trim().toLowerCase();
    if (name.startsWith('on')) {
      node.removeAttribute(attr.name);
      continue;
    }
    if ((name === 'href' || name === 'xlink:href' || name === 'src') && (val.startsWith('javascript:') || val.startsWith('data:text/html'))) {
      node.removeAttribute(attr.name);
    }
  }

  for (const child of Array.from(node.children || [])) {
    sanitizeNodeTree(child);
  }
};

const scopeSvgIdsAndClasses = (svgRoot, prefix) => {
  const idMap = new Map();
  const usedIds = new Set();
  svgRoot.querySelectorAll('[id]').forEach((el) => {
    const oldId = el.getAttribute('id');
    if (oldId) {
      const tag = (el.tagName || '').toLowerCase();
      if (!el.getAttribute('data-name') && !DEFS_CONTAINER_TAGS.has(tag)) {
        el.setAttribute('data-name', oldId);
      }
      const safeOldId = oldId.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'el';
      let newId = `${prefix}_${safeOldId}`;
      let suffix = 1;
      while (usedIds.has(newId)) {
        newId = `${prefix}_${safeOldId}_${suffix++}`;
      }
      usedIds.add(newId);
      idMap.set(oldId, newId);
      el.setAttribute('id', newId);
    }
  });

  if (idMap.size > 0) {
    const replaceUrlRefs = (str) => {
      if (!str || !str.includes('#')) return str;
      return str.replace(/url\(\s*['"]?#([^'")]+)['"]?\s*\)/g, (m, id) => {
        const mapped = idMap.get(id.trim());
        return mapped ? `url(#${mapped})` : m;
      });
    };

    const allNodes = [svgRoot, ...Array.from(svgRoot.querySelectorAll('*'))];
    allNodes.forEach((el) => {
      for (const attr of Array.from(el.attributes || [])) {
        const name = attr.name.toLowerCase();
        if (name === 'href' || name === 'xlink:href') {
          const val = (attr.value || '').trim();
          if (val.startsWith('#')) {
            const mapped = idMap.get(val.slice(1));
            if (mapped) el.setAttribute(attr.name, `#${mapped}`);
          }
        } else if (attr.value && attr.value.includes('url(')) {
          const updated = replaceUrlRefs(attr.value);
          if (updated !== attr.value) el.setAttribute(attr.name, updated);
        }
      }
    });
  }

  // Scope <style> class selectors to avoid cross-SVG CSS leakage on the same page
  const classMap = new Map();
  svgRoot.querySelectorAll('style').forEach((styleEl) => {
    let css = styleEl.textContent || '';
    css = css.replace(/\.([A-Za-z_-][A-Za-z0-9_-]*)/g, (_, cls) => {
      if (!classMap.has(cls)) classMap.set(cls, `${prefix}_${cls}`);
      return `.${classMap.get(cls)}`;
    });
    if (idMap.size > 0) {
      css = css.replace(/url\(\s*['"]?#([^'")]+)['"]?\s*\)/g, (m, id) => {
        const mapped = idMap.get(id.trim());
        return mapped ? `url(#${mapped})` : m;
      });
    }
    styleEl.textContent = css;
  });

  if (classMap.size > 0) {
    svgRoot.querySelectorAll('[class]').forEach((el) => {
      const nextClasses = (el.getAttribute('class') || '')
        .split(/\s+/)
        .filter(Boolean)
        .map((c) => classMap.get(c) || c)
        .join(' ');
      el.setAttribute('class', nextClasses);
    });
  }
};

const DEFS_CONTAINER_TAGS = new Set([
  'defs', 'clippath', 'pattern', 'mask', 'filter',
  'lineargradient', 'radialgradient', 'symbol', 'marker', 'style',
  'title', 'desc', 'metadata'
]);

const PRESENTATION_PROPS = new Set([
  'fill',
  'stroke',
  'stroke-width',
  'opacity',
  'fill-opacity',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-dasharray',
  'fill-rule',
  'clip-rule',
  'mask-type',
  // Illustrator keeps these in <style> classes too
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'letter-spacing',
  'text-anchor',
  'text-decoration',
  'clip-path',
  'mask',
  'filter',
  'display',
  'visibility',
  'stop-color',
  'stop-opacity'
]);

const INHERITABLE_PROPS = [
  'fill',
  'stroke',
  'stroke-width',
  'fill-opacity',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'fill-rule'
];

let _svgColorCtx = null;

const normalizeCssColor = (prop, val) => {
  if (!val) return val;
  const trimmed = val.trim();
  if (prop !== 'fill' && prop !== 'stroke' && prop !== 'stop-color') return trimmed;

  const lower = trimmed.toLowerCase();
  if (lower === 'none' || lower === 'transparent' || lower === 'inherit' || lower === 'currentcolor' || lower.startsWith('url(') || lower.includes('gradient')) {
    return trimmed;
  }

  const shortHex = trimmed.match(/^#([0-9a-fA-F]{3})$/);
  if (shortHex) {
    const [r, g, b] = shortHex[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }

  const rgbMatch = trimmed.match(/^rgb\(\s*(\d+)\s*[,\s]\s*(\d+)\s*[,\s]\s*(\d+)\s*\)$/i);
  if (rgbMatch) {
    const toHex = (n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');
    return `#${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`;
  }

  if (!/^#[0-9a-fA-F]{6}$/.test(trimmed) && typeof document !== 'undefined') {
    if (!_svgColorCtx) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      _svgColorCtx = canvas.getContext('2d');
    }
    if (_svgColorCtx) {
      _svgColorCtx.fillStyle = '#010203';
      _svgColorCtx.fillStyle = trimmed;
      const out = _svgColorCtx.fillStyle;
      if (/^#[0-9a-fA-F]{6}$/.test(out)) return out.toLowerCase();
    }
  }

  return trimmed;
};

const parseStyleDeclarations = (declText) => {
  const result = {};
  if (!declText) return result;
  for (const part of declText.split(';')) {
    const colonIdx = part.indexOf(':');
    if (colonIdx === -1) continue;
    const prop = part.slice(0, colonIdx).trim().toLowerCase();
    const rawVal = part.slice(colonIdx + 1).replace(/!important/gi, '').trim();
    if (prop === 'font' && typeof document !== 'undefined') {
      // "font: 700 24px Arial" is several properties in one; attributes need them apart
      const { style } = document.createElement('span');
      style.font = rawVal;
      ['font-style', 'font-weight', 'font-size', 'font-family'].forEach((name) => {
        const value = style.getPropertyValue(name);
        if (value && value !== 'normal') result[name] = value;
      });
      continue;
    }
    if (!PRESENTATION_PROPS.has(prop)) continue;
    if (rawVal) {
      result[prop] = normalizeCssColor(prop, rawVal);
    }
  }
  return result;
};

/**
 * Resolve `<style>` CSS rules and inline `style="..."` declarations into
 * SVG presentation attributes so RightSidebar reads true colors and edits
 * are never overridden by CSS specificity.
 */
export const inlineSvgStylesToAttributes = (svgRoot) => {
  const styleNodes = Array.from(svgRoot.querySelectorAll('style'));
  const rules = [];

  for (const styleEl of styleNodes) {
    const cssText = (styleEl.textContent || '').replace(/\/\*[\s\S]*?\*\//g, '');
    const ruleRegex = /([^{}]+)\{([^{}]*)\}/g;
    let match;
    while ((match = ruleRegex.exec(cssText)) !== null) {
      const selectors = match[1].split(',').map((s) => s.trim()).filter(Boolean);
      const decls = parseStyleDeclarations(match[2]);
      if (Object.keys(decls).length === 0) continue;
      for (const sel of selectors) {
        rules.push({ sel, decls });
      }
    }
    styleEl.parentNode?.removeChild(styleEl);
  }

  const allElements = [svgRoot, ...Array.from(svgRoot.querySelectorAll('*'))];

  for (const { sel, decls } of rules) {
    let matched = [];
    try {
      matched = Array.from(svgRoot.querySelectorAll(sel));
    } catch {
      if (sel.startsWith('.')) {
        const cls = sel.slice(1);
        matched = allElements.filter((el) => {
          const c = el.getAttribute('class') || '';
          return c.split(/\s+/).includes(cls);
        });
      }
    }
    for (const el of matched) {
      for (const [prop, val] of Object.entries(decls)) {
        el.setAttribute(prop, val);
      }
    }
  }

  for (const el of allElements) {
    const inlineStyle = el.getAttribute('style');
    if (inlineStyle) {
      const decls = parseStyleDeclarations(inlineStyle);
      for (const [prop, val] of Object.entries(decls)) {
        el.setAttribute(prop, val);
      }
      // Keep declarations that have no attribute form (e.g. "white-space: pre" on Figma text)
      const leftover = inlineStyle
        .split(';')
        .map((d) => d.trim())
        .filter((d) => d && d.includes(':') && !PRESENTATION_PROPS.has(d.slice(0, d.indexOf(':')).trim().toLowerCase()))
        .join('; ');
      if (leftover) el.setAttribute('style', leftover);
      else el.removeAttribute('style');
    }
    for (const prop of ['fill', 'stroke']) {
      const existing = el.getAttribute(prop);
      if (existing) {
        el.setAttribute(prop, normalizeCssColor(prop, existing));
      }
    }
  }

  const propagate = (node, inherited) => {
    const tag = (node.tagName || '').toLowerCase();
    if (DEFS_CONTAINER_TAGS.has(tag)) return;

    const current = { ...inherited };
    for (const prop of INHERITABLE_PROPS) {
      const val = node.getAttribute?.(prop);
      if (val !== null && val !== undefined && val !== '') {
        current[prop] = val;
      }
    }

    if (tag === 'svg' || tag === 'g') {
      for (const child of Array.from(node.children || [])) {
        propagate(child, current);
      }
      if (tag === 'g') {
        for (const prop of INHERITABLE_PROPS) {
          node.removeAttribute(prop);
        }
      }
    } else {
      for (const prop of INHERITABLE_PROPS) {
        if (!node.hasAttribute(prop) && current[prop] !== undefined) {
          node.setAttribute(prop, current[prop]);
        }
      }
    }
  };

  propagate(svgRoot, {});
};

/**
 * Populate FlipiBook's `fill-type` / `fill-stops` / `fill-angle` (and stroke equivalents)
 * from standard `<linearGradient>` / `<radialGradient>` definitions so the sidebar swatch
 * and gradient editor show the true gradient colors on imported SVGs.
 */
export const populateGradientMetadata = (svgRoot) => {
  const parseStopOffset = (raw, idx, total) => {
    if (!raw) return idx === total - 1 && total > 1 ? 100 : 0;
    const s = String(raw).trim();
    if (s.endsWith('%')) {
      const n = parseFloat(s);
      return Number.isNaN(n) ? 0 : Math.max(0, Math.min(100, n));
    }
    const n = parseFloat(s);
    if (Number.isNaN(n)) return 0;
    return n <= 1 ? Math.round(n * 100) : Math.max(0, Math.min(100, n));
  };

  const resolveGradientEl = (el, attrName) => {
    const val = el.getAttribute(attrName);
    if (!val || !val.includes('url(#')) return null;
    const match = val.match(/url\(\s*['"]?#([^'")]+)['"]?\s*\)/);
    if (!match) return null;
    const gradId = match[1].trim();
    const grad = svgRoot.querySelector(`[id="${CSS.escape(gradId)}"]`);
    if (!grad) return null;
    const gTag = (grad.tagName || '').toLowerCase();
    if (gTag !== 'lineargradient' && gTag !== 'radialgradient') return null;
    return { grad, gTag };
  };

  const allEls = Array.from(svgRoot.querySelectorAll('*'));
  for (const el of allEls) {
    const tag = (el.tagName || '').toLowerCase();
    if (DEFS_CONTAINER_TAGS.has(tag) || tag === 'g') continue;

    for (const baseAttr of ['fill', 'stroke']) {
      if (el.hasAttribute(`${baseAttr}-stops`)) continue;
      const found = resolveGradientEl(el, baseAttr);
      if (!found) continue;
      const { grad, gTag } = found;
      const stopEls = Array.from(grad.querySelectorAll('stop'));
      if (stopEls.length === 0) continue;

      const stops = stopEls.map((s, idx) => {
        const rawColor = s.getAttribute('stop-color') || '#000000';
        const color = normalizeCssColor('stop-color', rawColor).toUpperCase();
        const offset = parseStopOffset(s.getAttribute('offset'), idx, stopEls.length);
        const opRaw = s.getAttribute('stop-opacity');
        const opacity = opRaw !== null && !Number.isNaN(parseFloat(opRaw)) ? parseFloat(opRaw) : 1;
        return { color, offset, opacity };
      });

      el.setAttribute(`${baseAttr}-type`, 'gradient');
      el.setAttribute(`${baseAttr}-gradient-type`, gTag === 'radialgradient' ? 'radial' : 'linear');
      el.setAttribute(`${baseAttr}-stops`, JSON.stringify(stops));

      if (gTag === 'lineargradient') {
        const x1 = parseFloat(grad.getAttribute('x1') || '0');
        const y1 = parseFloat(grad.getAttribute('y1') || '0');
        const x2 = parseFloat(grad.getAttribute('x2') ?? '100');
        const y2 = parseFloat(grad.getAttribute('y2') || '0');
        if ([x1, y1, x2, y2].every(Number.isFinite)) {
          const angle = Math.round((Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI);
          el.setAttribute(`${baseAttr}-angle`, String((angle + 360) % 360));
        }
      }
    }
  }
};

const fmtNum = (n) => {
  if (!Number.isFinite(n)) return '0';
  const rounded = Math.round(n * 10000) / 10000;
  return Object.is(rounded, -0) ? '0' : String(rounded);
};

const transformPoint = (m, x, y) => ({
  x: m.a * x + m.c * y + m.e,
  y: m.b * x + m.d * y + m.f
});

// Kept at full precision: a rounded scale moves things that are far from the corner of the page
const exactMatrix = (m) => `matrix(${[m.a, m.b, m.c, m.d, m.e, m.f].map((n) => +n.toFixed(8)).join(' ')})`;

const parseSvgTransformMatrix = (transformStr) => {
  if (!transformStr || typeof DOMMatrix === 'undefined') {
    return typeof DOMMatrix !== 'undefined' ? new DOMMatrix() : { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, multiply: (o) => o };
  }
  let m = new DOMMatrix();
  const cmdRegex = /([a-zA-Z]+)\s*\(([^)]*)\)/g;
  let match;
  let matchedAny = false;
  while ((match = cmdRegex.exec(transformStr)) !== null) {
    matchedAny = true;
    const fn = match[1].toLowerCase();
    const nums = match[2].trim().split(/[\s,]+/).map(Number).filter((n) => !Number.isNaN(n));
    if (fn === 'matrix' && nums.length >= 6) {
      m = m.multiply(new DOMMatrix(nums.slice(0, 6)));
    } else if (fn === 'translate' && nums.length >= 1) {
      m = m.multiply(new DOMMatrix().translate(nums[0], nums[1] || 0));
    } else if (fn === 'scale' && nums.length >= 1) {
      m = m.multiply(new DOMMatrix().scale(nums[0], nums.length >= 2 ? nums[1] : nums[0]));
    } else if (fn === 'rotate' && nums.length >= 1) {
      const cx = nums.length >= 3 ? nums[1] : 0;
      const cy = nums.length >= 3 ? nums[2] : 0;
      m = m.multiply(new DOMMatrix().translate(cx, cy).rotate(nums[0]).translate(-cx, -cy));
    } else if (fn === 'skewx' && nums.length >= 1) {
      m = m.multiply(new DOMMatrix().skewX(nums[0]));
    } else if (fn === 'skewy' && nums.length >= 1) {
      m = m.multiply(new DOMMatrix().skewY(nums[0]));
    }
  }
  if (matchedAny) return m;
  try {
    return new DOMMatrix(transformStr);
  } catch {
    return new DOMMatrix();
  }
};

/**
 * Path-data tokenizer that understands compact arc flags: exporters write "a1 1 0 011 5" where the
 * large-arc and sweep flags are single digits with no separators ("01" = flags 0,1 then "1" = x).
 * A plain number regex reads "011" as 11 and shifts every following coordinate → broken shapes.
 */
const tokenizePathD = (d) => {
  const NUM = /^[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/;
  const out = [];
  let i = 0;
  let cmd = '';
  let argIdx = 0;
  const skip = () => { while (i < d.length && /[\s,]/.test(d[i])) i++; };
  while (true) {
    skip();
    if (i >= d.length) break;
    const ch = d[i];
    if (/[a-zA-Z]/.test(ch)) {
      cmd = ch.toUpperCase();
      out.push(ch);
      i++;
      argIdx = 0;
      continue;
    }
    // Arc: arguments 3 and 4 (0-based) of every 7 are single-digit flags
    if (cmd === 'A' && (argIdx % 7 === 3 || argIdx % 7 === 4) && (ch === '0' || ch === '1')) {
      out.push(ch);
      i++;
      argIdx++;
      continue;
    }
    const m = d.slice(i).match(NUM);
    if (!m) { i++; continue; } // skip junk
    out.push(m[0]);
    i += m[0].length;
    argIdx++;
  }
  return out.length ? out : null;
};

const transformPathD = (d, m) => {
  if (!d) return '';
  const tokens = tokenizePathD(d);
  if (!tokens) return d;

  let i = 0;
  let cmd = '';
  let curX = 0;
  let curY = 0;
  let startX = 0;
  let startY = 0;
  const out = [];

  const nextNum = () => parseFloat(tokens[i++]);
  const hasNum = () => i < tokens.length && !/^[a-zA-Z]$/.test(tokens[i]);

  const det = m.a * m.d - m.b * m.c;
  const sx = Math.hypot(m.a, m.b);
  const sy = Math.hypot(m.c, m.d);
  const rotDeg = (Math.atan2(m.b, m.a) * 180) / Math.PI;

  while (i < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[i])) {
      cmd = tokens[i++];
    }
    const isRel = cmd === cmd.toLowerCase();
    const upper = cmd.toUpperCase();

    if (upper === 'Z') {
      out.push('Z');
      curX = startX;
      curY = startY;
      continue;
    }

    let firstInCmd = true;
    while (hasNum()) {
      const effectiveCmd = (upper === 'M' && !firstInCmd) ? (isRel ? 'l' : 'L') : cmd;
      const effUpper = effectiveCmd.toUpperCase();
      const effRel = effectiveCmd === effectiveCmd.toLowerCase();
      firstInCmd = false;

      if (effUpper === 'M' || effUpper === 'L' || effUpper === 'T') {
        const x = nextNum() + (effRel ? curX : 0);
        const y = nextNum() + (effRel ? curY : 0);
        const pt = transformPoint(m, x, y);
        out.push(`${effUpper} ${fmtNum(pt.x)} ${fmtNum(pt.y)}`);
        curX = x;
        curY = y;
        if (effUpper === 'M') {
          startX = x;
          startY = y;
        }
      } else if (effUpper === 'H') {
        const x = nextNum() + (effRel ? curX : 0);
        const pt = transformPoint(m, x, curY);
        out.push(`L ${fmtNum(pt.x)} ${fmtNum(pt.y)}`);
        curX = x;
      } else if (effUpper === 'V') {
        const y = nextNum() + (effRel ? curY : 0);
        const pt = transformPoint(m, curX, y);
        out.push(`L ${fmtNum(pt.x)} ${fmtNum(pt.y)}`);
        curY = y;
      } else if (effUpper === 'C') {
        const x1 = nextNum() + (effRel ? curX : 0);
        const y1 = nextNum() + (effRel ? curY : 0);
        const x2 = nextNum() + (effRel ? curX : 0);
        const y2 = nextNum() + (effRel ? curY : 0);
        const x = nextNum() + (effRel ? curX : 0);
        const y = nextNum() + (effRel ? curY : 0);
        const p1 = transformPoint(m, x1, y1);
        const p2 = transformPoint(m, x2, y2);
        const p = transformPoint(m, x, y);
        out.push(`C ${fmtNum(p1.x)} ${fmtNum(p1.y)} ${fmtNum(p2.x)} ${fmtNum(p2.y)} ${fmtNum(p.x)} ${fmtNum(p.y)}`);
        curX = x;
        curY = y;
      } else if (effUpper === 'S' || effUpper === 'Q') {
        const x1 = nextNum() + (effRel ? curX : 0);
        const y1 = nextNum() + (effRel ? curY : 0);
        const x = nextNum() + (effRel ? curX : 0);
        const y = nextNum() + (effRel ? curY : 0);
        const p1 = transformPoint(m, x1, y1);
        const p = transformPoint(m, x, y);
        out.push(`${effUpper} ${fmtNum(p1.x)} ${fmtNum(p1.y)} ${fmtNum(p.x)} ${fmtNum(p.y)}`);
        curX = x;
        curY = y;
      } else if (effUpper === 'A') {
        const rx = nextNum();
        const ry = nextNum();
        const xAxisRot = nextNum();
        const largeArc = nextNum();
        const sweep = nextNum();
        const x = nextNum() + (effRel ? curX : 0);
        const y = nextNum() + (effRel ? curY : 0);
        const p = transformPoint(m, x, y);
        const newSweep = det < 0 ? (sweep ? 0 : 1) : sweep;
        out.push(`A ${fmtNum(rx * sx)} ${fmtNum(ry * sy)} ${fmtNum(xAxisRot + rotDeg)} ${largeArc} ${newSweep} ${fmtNum(p.x)} ${fmtNum(p.y)}`);
        curX = x;
        curY = y;
      } else {
        break;
      }
    }
  }

  return out.join(' ');
};

/**
 * Writes every transform of `nodes` (parts of `svgRoot`) into their own geometry, in page units.
 * `keepText`: texts keep their real font size and get the transform instead.
 */
export const bakeTransforms = (svgRoot, nodes, rootMatrix, { keepText = false } = {}) => {
  const matrixStr = (m) => `matrix(${fmtNum(m.a)} ${fmtNum(m.b)} ${fmtNum(m.c)} ${fmtNum(m.d)} ${fmtNum(m.e)} ${fmtNum(m.f)})`;

  // Clips, masks, gradients, filters and patterns measured in the units of the layer that uses them
  // follow that layer. Two layers with different transforms each get their own copy.
  const resources = new Map();
  svgRoot.querySelectorAll('clipPath, mask, linearGradient, radialGradient, filter, pattern').forEach((node) => {
    if (node.id && !resources.has(node.id)) resources.set(node.id, { node, original: node.cloneNode(true), copies: new Map() });
  });
  const bakedId = (id, m) => {
    const res = resources.get(id);
    if (!res) return id;
    const key = [m.a, m.b, m.c, m.d, m.e, m.f].map((n) => n.toFixed(4)).join(' ');
    if (!res.copies.has(key)) {
      let target = res.node;
      if (res.copies.size) {
        target = res.original.cloneNode(true);
        target.id = `${id}-${res.copies.size + 1}`;
        res.node.parentNode?.insertBefore(target, res.node.nextSibling);
      }
      res.copies.set(key, target.id);
      // eslint-disable-next-line no-use-before-define
      if (!m.isIdentity) walk(target, m, true);
    }
    return res.copies.get(key);
  };
  const useResources = (node, nodeMatrix) => {
    let own = null;
    ['fill', 'stroke', 'clip-path', 'mask', 'filter'].forEach((name) => {
      const id = (node.getAttribute(name) || '').match(/url\(\s*['"]?#([^'")]+)/)?.[1]?.trim();
      if (!id || !resources.has(id)) return;
      // What is left as a transform on the layer already moves the resource
      if (!own) own = parseSvgTransformMatrix(node.getAttribute('transform')).inverse().multiply(nodeMatrix);
      node.setAttribute(name, `url(#${bakedId(id, own)})`);
    });
  };
  // Gradients can take their units and transform from another one
  const inheritedAttr = (node, name) => {
    let cur = node;
    for (let i = 0; cur && i < 5; i++) {
      if (cur.hasAttribute(name)) return cur.getAttribute(name);
      const next = (cur.getAttribute('href') || cur.getAttribute('xlink:href') || '').replace(/^#/, '');
      cur = next && next !== cur.id ? resources.get(next)?.original : null;
    }
    return null;
  };
  // Turned but not stretched: keeps its size and gets a plain rotation, so it stays a rectangle / circle
  const rotationOf = (m) => {
    const s = Math.hypot(m.a, m.b);
    if (!(s > 1e-6) || Math.abs(m.a - m.d) > 1e-4 * s || Math.abs(m.b + m.c) > 1e-4 * s) return null;
    return { s, deg: fmtNum((Math.atan2(m.b, m.a) * 180) / Math.PI) };
  };

  const walk = (node, parentMatrix, isResource = false) => {
    const tag = (node.tagName || '').toLowerCase();
    // Handled where they are used
    if (!isResource && node.id && resources.has(node.id)) return;

    // <defs>: only coordinate-space definitions (clipPath, mask, gradients, filter) should be
    // walked with parentMatrix; reusable <image>, <pattern>, <symbol>, etc. keep their native space
    // so <pattern>/<use> references are never double-scaled.
    if (tag === 'defs') {
      const own = node.getAttribute?.('transform');
      const m = own ? parentMatrix.multiply(parseSvgTransformMatrix(own)) : parentMatrix;
      if (own) node.removeAttribute('transform');
      for (const child of Array.from(node.children || [])) {
        const cTag = (child.tagName || '').toLowerCase();
        if (cTag === 'defs' || cTag === 'clippath' || cTag === 'mask' || cTag === 'lineargradient' || cTag === 'radialgradient' || cTag === 'filter') {
          walk(child, m);
        }
      }
      return;
    }
    // <clipPath>: shapes in userSpaceOnUse (default) must get the same scale / offset as baked content
    if (tag === 'clippath') {
      const own = node.getAttribute?.('transform');
      const m = own ? parentMatrix.multiply(parseSvgTransformMatrix(own)) : parentMatrix;
      if (own) node.removeAttribute('transform');
      if ((node.getAttribute('clipPathUnits') || '').toLowerCase() !== 'objectboundingbox') {
        for (const child of Array.from(node.children || [])) walk(child, m);
      }
      return;
    }
    // <filter>: userSpaceOnUse region and userSpaceOnUse primitives (default) must be scaled to page units
    if (tag === 'filter') {
      if ((node.getAttribute('filterUnits') || '').toLowerCase() === 'userspaceonuse') {
        const x = parseFloat(node.getAttribute('x') || '0');
        const y = parseFloat(node.getAttribute('y') || '0');
        const w = parseFloat(node.getAttribute('width') || '0');
        const h = parseFloat(node.getAttribute('height') || '0');
        const p0 = transformPoint(parentMatrix, x, y);
        const p1 = transformPoint(parentMatrix, x + w, y + h);
        node.setAttribute('x', fmtNum(Math.min(p0.x, p1.x)));
        node.setAttribute('y', fmtNum(Math.min(p0.y, p1.y)));
        node.setAttribute('width', fmtNum(Math.abs(p1.x - p0.x)));
        node.setAttribute('height', fmtNum(Math.abs(p1.y - p0.y)));
      }
      if ((node.getAttribute('primitiveUnits') || '').toLowerCase() !== 'objectboundingbox') {
        const filterScale = (Math.hypot(parentMatrix.a, parentMatrix.b) + Math.hypot(parentMatrix.c, parentMatrix.d)) / 2;
        for (const prim of Array.from(node.children || [])) {
          const pTag = (prim.tagName || '').toLowerCase();
          if (pTag === 'feoffset' || pTag === 'fedropshadow') {
            const dx = prim.getAttribute('dx');
            const dy = prim.getAttribute('dy');
            if (dx !== null && !Number.isNaN(parseFloat(dx))) prim.setAttribute('dx', fmtNum(parseFloat(dx) * filterScale));
            if (dy !== null && !Number.isNaN(parseFloat(dy))) prim.setAttribute('dy', fmtNum(parseFloat(dy) * filterScale));
          }
          if (pTag === 'fegaussianblur' || pTag === 'fedropshadow') {
            const sd = prim.getAttribute('stdDeviation');
            if (sd) {
              const scaled = sd.trim().split(/[\s,]+/).map((v) => {
                const n = parseFloat(v);
                return Number.isNaN(n) ? v : fmtNum(n * filterScale);
              }).join(' ');
              prim.setAttribute('stdDeviation', scaled);
            }
          }
        }
      }
      return;
    }
    // <mask>: content (maskContentUnits defaults to userSpaceOnUse) and a userSpaceOnUse region
    // must be scaled like the masked shapes, otherwise the mask misses them and they vanish
    // (Figma exports icons as mask + pattern image this way).
    if (tag === 'mask') {
      if ((node.getAttribute('maskUnits') || '').toLowerCase() === 'userspaceonuse') {
        const x = parseFloat(node.getAttribute('x') || '0');
        const y = parseFloat(node.getAttribute('y') || '0');
        const w = parseFloat(node.getAttribute('width') || '0');
        const h = parseFloat(node.getAttribute('height') || '0');
        const p0 = transformPoint(parentMatrix, x, y);
        const p1 = transformPoint(parentMatrix, x + w, y + h);
        node.setAttribute('x', fmtNum(Math.min(p0.x, p1.x)));
        node.setAttribute('y', fmtNum(Math.min(p0.y, p1.y)));
        node.setAttribute('width', fmtNum(Math.abs(p1.x - p0.x)));
        node.setAttribute('height', fmtNum(Math.abs(p1.y - p0.y)));
      }
      if ((node.getAttribute('maskContentUnits') || '').toLowerCase() !== 'objectboundingbox') {
        for (const child of Array.from(node.children || [])) walk(child, parentMatrix);
      }
      return;
    }
    // userSpaceOnUse gradients: fold the bake matrix into gradientTransform
    if (tag === 'lineargradient' || tag === 'radialgradient') {
      if ((inheritedAttr(node, 'gradientUnits') || '').toLowerCase() === 'userspaceonuse') {
        const own = inheritedAttr(node, 'gradientTransform');
        const m = own ? parentMatrix.multiply(parseSvgTransformMatrix(own)) : parentMatrix;
        node.setAttribute('gradientUnits', 'userSpaceOnUse');
        node.setAttribute('gradientTransform', exactMatrix(m));
      }
      return;
    }
    if (tag === 'pattern') {
      if ((node.getAttribute('patternUnits') || '').toLowerCase() === 'userspaceonuse') {
        const own = node.getAttribute('patternTransform');
        node.setAttribute('patternTransform', exactMatrix(own ? parentMatrix.multiply(parseSvgTransformMatrix(own)) : parentMatrix));
      }
      return;
    }
    if (DEFS_CONTAINER_TAGS.has(tag)) return;

    const localStr = node.getAttribute?.('transform');
    const nodeMatrix = localStr
      ? parentMatrix.multiply(parseSvgTransformMatrix(localStr))
      : parentMatrix;

    if (localStr) {
      node.removeAttribute('transform');
    }

    if (tag === 'svg' || tag === 'g') {
      for (const child of Array.from(node.children || [])) {
        walk(child, nodeMatrix);
      }
      useResources(node, nodeMatrix);
      return;
    }

    if (keepText && tag === 'text') {
      node.setAttribute('transform', exactMatrix(nodeMatrix));
      return;
    }

    const avgScale = (Math.hypot(nodeMatrix.a, nodeMatrix.b) + Math.hypot(nodeMatrix.c, nodeMatrix.d)) / 2;
    const sw = node.getAttribute('stroke-width');
    if (sw && !Number.isNaN(parseFloat(sw))) {
      node.setAttribute('stroke-width', fmtNum(parseFloat(sw) * avgScale));
    } else if (!sw && (node.getAttribute('stroke') || 'none') !== 'none') {
      node.setAttribute('stroke-width', fmtNum(avgScale)); // 1 when it isn't written
    }
    ['stroke-dasharray', 'stroke-dashoffset'].forEach((name) => {
      const raw = node.getAttribute(name);
      if (raw && /^[\d\s,.eE+-]+$/.test(raw)) {
        node.setAttribute(name, raw.trim().split(/[\s,]+/).map((v) => fmtNum(parseFloat(v) * avgScale)).join(' '));
      }
    });

    const hasRotationOrSkew = Math.abs(nodeMatrix.b) > 1e-6 || Math.abs(nodeMatrix.c) > 1e-6;
    const turned = hasRotationOrSkew ? rotationOf(nodeMatrix) : null;
    const rotateAround = (p) => node.setAttribute('transform', `rotate(${turned.deg} ${fmtNum(p.x)} ${fmtNum(p.y)})`);
    const placeholder = node.ownerDocument.createComment('');
    node.parentNode?.insertBefore(placeholder, node); // some shapes are replaced by a path below

    if (tag === 'path') {
      const d = node.getAttribute('d');
      if (d) node.setAttribute('d', transformPathD(d, nodeMatrix));
    } else if (tag === 'line') {
      const x1 = parseFloat(node.getAttribute('x1') || '0');
      const y1 = parseFloat(node.getAttribute('y1') || '0');
      const x2 = parseFloat(node.getAttribute('x2') || '0');
      const y2 = parseFloat(node.getAttribute('y2') || '0');
      const p1 = transformPoint(nodeMatrix, x1, y1);
      const p2 = transformPoint(nodeMatrix, x2, y2);
      node.setAttribute('x1', fmtNum(p1.x));
      node.setAttribute('y1', fmtNum(p1.y));
      node.setAttribute('x2', fmtNum(p2.x));
      node.setAttribute('y2', fmtNum(p2.y));
    } else if (tag === 'polygon' || tag === 'polyline') {
      const ptsStr = node.getAttribute('points') || '';
      const nums = ptsStr.trim().split(/[\s,]+/).map(Number).filter((n) => !Number.isNaN(n));
      const newPts = [];
      for (let idx = 0; idx + 1 < nums.length; idx += 2) {
        const pt = transformPoint(nodeMatrix, nums[idx], nums[idx + 1]);
        newPts.push(`${fmtNum(pt.x)} ${fmtNum(pt.y)}`);
      }
      // Convert to an equivalent <path> so it can be edited with the Pen tool (node edit needs a path)
      if (newPts.length >= 2 && node.parentNode && node.ownerDocument) {
        const pathEl = node.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'path');
        Array.from(node.attributes).forEach((a) => { if (a.name !== 'points') pathEl.setAttribute(a.name, a.value); });
        pathEl.setAttribute('d', `M ${newPts.join(' L ')}${tag === 'polygon' ? ' Z' : ''}`);
        node.parentNode.replaceChild(pathEl, node);
      } else {
        node.setAttribute('points', newPts.map((p) => p.replace(' ', ',')).join(' '));
      }
    } else if (tag === 'rect') {
      const x = parseFloat(node.getAttribute('x') || '0');
      const y = parseFloat(node.getAttribute('y') || '0');
      const w = parseFloat(node.getAttribute('width') || '0');
      const h = parseFloat(node.getAttribute('height') || '0');
      if (!hasRotationOrSkew) {
        const p0 = transformPoint(nodeMatrix, x, y);
        const p1 = transformPoint(nodeMatrix, x + w, y + h);
        node.setAttribute('x', fmtNum(Math.min(p0.x, p1.x)));
        node.setAttribute('y', fmtNum(Math.min(p0.y, p1.y)));
        node.setAttribute('width', fmtNum(Math.abs(p1.x - p0.x)));
        node.setAttribute('height', fmtNum(Math.abs(p1.y - p0.y)));
        const rx = node.getAttribute('rx');
        const ry = node.getAttribute('ry');
        if (rx) node.setAttribute('rx', fmtNum(parseFloat(rx) * Math.abs(nodeMatrix.a)));
        if (ry) node.setAttribute('ry', fmtNum(parseFloat(ry) * Math.abs(nodeMatrix.d)));
      } else if (turned) {
        const c = transformPoint(nodeMatrix, x + w / 2, y + h / 2);
        node.setAttribute('x', fmtNum(c.x - (w * turned.s) / 2));
        node.setAttribute('y', fmtNum(c.y - (h * turned.s) / 2));
        node.setAttribute('width', fmtNum(w * turned.s));
        node.setAttribute('height', fmtNum(h * turned.s));
        ['rx', 'ry'].forEach((name) => {
          const r = parseFloat(node.getAttribute(name));
          if (Number.isFinite(r)) node.setAttribute(name, fmtNum(r * turned.s));
        });
        rotateAround(c);
      } else {
        const pathEl = node.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'path');
        for (const attr of Array.from(node.attributes)) {
          if (!['x', 'y', 'width', 'height', 'rx', 'ry'].includes(attr.name)) {
            pathEl.setAttribute(attr.name, attr.value);
          }
        }
        const rawD = `M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z`;
        pathEl.setAttribute('d', transformPathD(rawD, nodeMatrix));
        node.parentNode?.replaceChild(pathEl, node);
      }
    } else if (tag === 'circle') {
      const cx = parseFloat(node.getAttribute('cx') || '0');
      const cy = parseFloat(node.getAttribute('cy') || '0');
      const r = parseFloat(node.getAttribute('r') || '0');
      const sx = Math.hypot(nodeMatrix.a, nodeMatrix.b);
      const sy = Math.hypot(nodeMatrix.c, nodeMatrix.d);
      const center = transformPoint(nodeMatrix, cx, cy);
      if (Math.abs(sx - sy) < 1e-4 && (!hasRotationOrSkew || turned)) {
        node.setAttribute('cx', fmtNum(center.x));
        node.setAttribute('cy', fmtNum(center.y));
        node.setAttribute('r', fmtNum(r * sx));
      } else {
        const pathEl = node.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'path');
        for (const attr of Array.from(node.attributes)) {
          if (!['cx', 'cy', 'r'].includes(attr.name)) {
            pathEl.setAttribute(attr.name, attr.value);
          }
        }
        const rawD = `M ${cx - r} ${cy} A ${r} ${r} 0 1 0 ${cx + r} ${cy} A ${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;
        pathEl.setAttribute('d', transformPathD(rawD, nodeMatrix));
        node.parentNode?.replaceChild(pathEl, node);
      }
    } else if (tag === 'ellipse') {
      const cx = parseFloat(node.getAttribute('cx') || '0');
      const cy = parseFloat(node.getAttribute('cy') || '0');
      const rx = parseFloat(node.getAttribute('rx') || '0');
      const ry = parseFloat(node.getAttribute('ry') || '0');
      const center = transformPoint(nodeMatrix, cx, cy);
      if (!hasRotationOrSkew) {
        node.setAttribute('cx', fmtNum(center.x));
        node.setAttribute('cy', fmtNum(center.y));
        node.setAttribute('rx', fmtNum(rx * Math.abs(nodeMatrix.a)));
        node.setAttribute('ry', fmtNum(ry * Math.abs(nodeMatrix.d)));
      } else if (turned) {
        node.setAttribute('cx', fmtNum(center.x));
        node.setAttribute('cy', fmtNum(center.y));
        node.setAttribute('rx', fmtNum(rx * turned.s));
        node.setAttribute('ry', fmtNum(ry * turned.s));
        rotateAround(center);
      } else {
        const pathEl = node.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'path');
        for (const attr of Array.from(node.attributes)) {
          if (!['cx', 'cy', 'rx', 'ry'].includes(attr.name)) {
            pathEl.setAttribute(attr.name, attr.value);
          }
        }
        const rawD = `M ${cx - rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;
        pathEl.setAttribute('d', transformPathD(rawD, nodeMatrix));
        node.parentNode?.replaceChild(pathEl, node);
      }
    } else if (tag === 'text') {
      const sx = Math.hypot(nodeMatrix.a, nodeMatrix.b);
      const sy = Math.hypot(nodeMatrix.c, nodeMatrix.d);
      const uniformScale = sx > 1e-6 && Math.abs(sx - sy) < 1e-4 ? sx : 0;

      if (uniformScale > 0) {
        const scaleListAttr = (el, attr, offset = 0) => {
          const raw = el.getAttribute(attr);
          if (raw === null || raw === '') return;
          const scaled = raw
            .trim()
            .split(/[\s,]+/)
            .map((tok) => {
              const n = parseFloat(tok);
              return Number.isNaN(n) ? tok : fmtNum(n * uniformScale + offset);
            })
            .join(' ');
          el.setAttribute(attr, scaled);
        };

        const scaleFontSize = (el) => {
          const fs = el.getAttribute('font-size');
          if (fs !== null && fs !== '') {
            const n = parseFloat(fs);
            if (!Number.isNaN(n)) el.setAttribute('font-size', fmtNum(n * uniformScale));
          }
          const ls = el.getAttribute('letter-spacing');
          if (ls !== null && ls !== '' && !/em$|%$/i.test(ls.trim())) {
            const n = parseFloat(ls);
            if (!Number.isNaN(n) && n !== 0) el.setAttribute('letter-spacing', fmtNum(n * uniformScale));
          }
        };

        scaleFontSize(node);
        const tspans = Array.from(node.querySelectorAll('tspan'));
        tspans.forEach(scaleFontSize);

        const isPureTranslateScale = !hasRotationOrSkew && nodeMatrix.a > 0 && nodeMatrix.d > 0;
        if (isPureTranslateScale) {
          scaleListAttr(node, 'x', nodeMatrix.e);
          scaleListAttr(node, 'y', nodeMatrix.f);
          scaleListAttr(node, 'dx', 0);
          scaleListAttr(node, 'dy', 0);
          tspans.forEach((ts) => {
            scaleListAttr(ts, 'x', nodeMatrix.e);
            scaleListAttr(ts, 'y', nodeMatrix.f);
            scaleListAttr(ts, 'dx', 0);
            scaleListAttr(ts, 'dy', 0);
          });
        } else {
          scaleListAttr(node, 'x', 0);
          scaleListAttr(node, 'y', 0);
          scaleListAttr(node, 'dx', 0);
          scaleListAttr(node, 'dy', 0);
          tspans.forEach((ts) => {
            scaleListAttr(ts, 'x', 0);
            scaleListAttr(ts, 'y', 0);
            scaleListAttr(ts, 'dx', 0);
            scaleListAttr(ts, 'dy', 0);
          });
          const unitMatrix = new DOMMatrix([
            nodeMatrix.a / uniformScale,
            nodeMatrix.b / uniformScale,
            nodeMatrix.c / uniformScale,
            nodeMatrix.d / uniformScale,
            nodeMatrix.e,
            nodeMatrix.f
          ]);
          const isIdentity = unitMatrix.a === 1 && unitMatrix.b === 0 && unitMatrix.c === 0 && unitMatrix.d === 1 && unitMatrix.e === 0 && unitMatrix.f === 0;
          if (!isIdentity) node.setAttribute('transform', matrixStr(unitMatrix));
        }
      } else {
        const isIdentity = nodeMatrix.a === 1 && nodeMatrix.b === 0 && nodeMatrix.c === 0 && nodeMatrix.d === 1 && nodeMatrix.e === 0 && nodeMatrix.f === 0;
        if (!isIdentity) node.setAttribute('transform', matrixStr(nodeMatrix));
      }
    } else if (tag === 'image' && (turned || (!hasRotationOrSkew && nodeMatrix.a > 0 && nodeMatrix.d > 0)) &&
      parseFloat(node.getAttribute('width')) > 0 && parseFloat(node.getAttribute('height')) > 0) {
      const x = parseFloat(node.getAttribute('x') || '0');
      const y = parseFloat(node.getAttribute('y') || '0');
      const w = parseFloat(node.getAttribute('width'));
      const h = parseFloat(node.getAttribute('height'));
      const c = transformPoint(nodeMatrix, x + w / 2, y + h / 2);
      const nw = w * (turned ? turned.s : nodeMatrix.a);
      const nh = h * (turned ? turned.s : nodeMatrix.d);
      node.setAttribute('x', fmtNum(c.x - nw / 2));
      node.setAttribute('y', fmtNum(c.y - nh / 2));
      node.setAttribute('width', fmtNum(nw));
      node.setAttribute('height', fmtNum(nh));
      if (turned) rotateAround(c);
    } else if (tag !== 'path') {
      // image / text / use / anything without its own geometry baking: keep the full matrix as a
      // transform (its own transform was removed above, so without this it lost position & size)
      const isIdentity = nodeMatrix.a === 1 && nodeMatrix.b === 0 && nodeMatrix.c === 0 && nodeMatrix.d === 1 && nodeMatrix.e === 0 && nodeMatrix.f === 0;
      if (!isIdentity) node.setAttribute('transform', matrixStr(nodeMatrix));
    }
    const baked = placeholder.nextSibling || node;
    placeholder.remove();
    useResources(baked, nodeMatrix);
  };

  for (const child of Array.from(nodes)) {
    walk(child, rootMatrix);
  }
};

const bakeSvgTransformsToPageUnits = (svgRoot, vbX, vbY, scale) => {
  if (typeof DOMMatrix === 'undefined') return;
  bakeTransforms(svgRoot, svgRoot.children || [], new DOMMatrix().scale(scale, scale).translate(-vbX, -vbY));
};

/**
 * Figma writes one layer with a fill and a stroke as a group with two paths without a name.
 * Put them back together, so it is one shape with a fill and a stroke.
 */
export const mergeFigmaVectorParts = (svgRoot) => {
  Array.from(svgRoot.querySelectorAll('g[id]')).forEach((group) => {
    const parts = Array.from(group.children);
    if (parts.length !== 2 || parts.some((p) => p.tagName.toLowerCase() !== 'path' || p.getAttribute('id') || p.hasAttribute('transform') || p.hasAttribute('mask') || p.hasAttribute('clip-path'))) return;
    const [fill, stroke] = parts;
    const has = (el, name) => (el.getAttribute(name) || 'none') !== 'none';
    if (!has(fill, 'fill') || has(fill, 'stroke') || has(stroke, 'fill') || !has(stroke, 'stroke')) return;
    const outline = (el) => (el.getAttribute('d') || '').replace(/[\s,]+/g, ' ').trim();
    if (!outline(stroke).startsWith(outline(fill).replace(/\s*Z$/i, ''))) return;
    Array.from(stroke.attributes).forEach(({ name, value }) => {
      if (name.startsWith('stroke')) fill.setAttribute(name, value);
    });
    Array.from(group.attributes).forEach(({ name, value }) => {
      if (name !== 'fill' && (name === 'id' || !fill.hasAttribute(name))) fill.setAttribute(name, value);
    });
    group.replaceWith(fill);
  });
};

// What a text run must carry itself once it sits in another run's <text>, and the value when it has none
const RUN_DEFAULTS = {
  fill: '#000000', 'fill-opacity': '1', stroke: 'none', 'stroke-width': '1', 'stroke-opacity': '1',
  'font-family': 'Inter', 'font-size': '16', 'font-weight': '400', 'font-style': 'normal',
  'letter-spacing': '0', 'text-decoration': 'none'
};

/**
 * Figma writes a text with several styles (e.g. one red word) as a group with one <text> per style.
 * Put them back together as the single text it is in Figma: every run keeps its own style and place.
 */
export const mergeFigmaTextRuns = (svgRoot) => {
  Array.from(svgRoot.querySelectorAll('g')).forEach((group) => {
    const texts = Array.from(group.children);
    if (!texts.length || !group.getAttribute('id')) return;
    const transform = texts[0].getAttribute('transform') || '';
    // Real layers inside a frame have their own id; the parts of one text have none
    const isOneText = texts.every((t) =>
      t.tagName.toLowerCase() === 'text' && !t.getAttribute('id') &&
      /white-space:\s*pre/.test(t.getAttribute('style') || '') &&
      (t.getAttribute('transform') || '') === transform &&
      t.children.length > 0 &&
      Array.from(t.children).every((s) => s.tagName.toLowerCase() === 'tspan' && s.hasAttribute('x') && s.hasAttribute('y')));
    if (!isOneText) return;

    // The style used most is the style of the text itself
    const base = texts.reduce((a, b) => (b.textContent.length > a.textContent.length ? b : a));
    const runs = texts.flatMap((t) => Array.from(t.children).map((node) => {
      if (t !== base) {
        Object.entries(RUN_DEFAULTS).forEach(([name, fallback]) => {
          const own = node.getAttribute(name) ?? t.getAttribute(name);
          if (own !== null) node.setAttribute(name, own);
          else if (base.hasAttribute(name)) node.setAttribute(name, fallback);
        });
      }
      return { node, x: parseFloat(node.getAttribute('x')), y: parseFloat(node.getAttribute('y')) };
    }));

    // Reading order: line by line, left to right
    const lineGap = (parseFloat(base.getAttribute('font-size')) || 16) * 0.4;
    runs.sort((a, b) => a.y - b.y);
    let line = 0;
    runs.forEach((run, i) => {
      if (i > 0 && run.y - runs[i - 1].y > lineGap) line += 1;
      run.line = line;
    });
    runs.sort((a, b) => a.line - b.line || a.x - b.x);
    base.replaceChildren(...runs.map((run) => run.node));

    // The text takes the place of the group
    Array.from(group.attributes).forEach((attr) => {
      if (attr.name === 'transform') base.setAttribute('transform', `${attr.value} ${transform}`.trim());
      else if (attr.name === 'style') base.setAttribute('style', `${attr.value.replace(/;\s*$/, '')}; ${base.getAttribute('style')}`);
      else if (attr.name === 'id' || attr.name === 'data-name' || !base.hasAttribute(attr.name)) base.setAttribute(attr.name, attr.value);
    });
    group.replaceWith(base);
  });
};

const assignEditableLayerIds = (svgRoot, prefix) => {
  let idx = 0;
  const walk = (parent) => {
    for (const child of Array.from(parent.children || [])) {
      const tag = (child.tagName || '').toLowerCase();
      if (DEFS_CONTAINER_TAGS.has(tag)) continue;

      idx += 1;
      if (tag === 'g') {
        const curId = child.getAttribute('id') || '';
        if (!curId.startsWith('group-')) {
          child.setAttribute('id', `group-${prefix}_${idx}`);
        }
        if (!child.getAttribute('data-type')) {
          child.setAttribute('data-type', 'group');
        }
        walk(child);
      } else {
        if (!child.getAttribute('id')) {
          child.setAttribute('id', `${prefix}_${tag}_${idx}`);
        }
        // Embedded JPG/PNG/WebP inside the SVG stays a separate, selectable image layer
        if (tag === 'image' && !child.getAttribute('data-name')) {
          child.setAttribute('data-name', 'Image');
        }
      }
    }
  };
  walk(svgRoot);
};

const loadSvgFonts = (svgRoot) => {
  if (typeof document === 'undefined' || !svgRoot) return;
  try {
    const fontsToLoad = new Set();
    const generic = new Set(['sans-serif', 'serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'inherit', 'initial']);
    svgRoot.querySelectorAll('text, tspan').forEach((el) => {
      const ff = el.getAttribute('font-family');
      if (!ff) return;
      const primary = ff.split(',')[0].replace(/['"]/g, '').trim();
      if (primary && !generic.has(primary.toLowerCase())) {
        fontsToLoad.add(primary);
      }
    });
    fontsToLoad.forEach((font) => {
      const fontId = `dynamic-font-${font.replace(/\s+/g, '-')}`;
      if (!document.getElementById(fontId)) {
        const link = document.createElement('link');
        link.id = fontId;
        link.href = `https://fonts.googleapis.com/css?family=${font.replace(/\s+/g, '+')}:300,400,500,600,700,800,900&display=swap`;
        link.rel = 'stylesheet';
        document.head.appendChild(link);
      }
    });
  } catch { /* ignore */ }
};

export const parseAndSanitizeSvg = (svgText, prefix, maxDim = 80, pageSize = null) => {
  if (!svgText || typeof svgText !== 'string') return null;
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, 'image/svg+xml');
  if (doc.querySelector('parsererror')) return null;

  const svgRoot = doc.querySelector('svg');
  if (!svgRoot) return null;

  sanitizeNodeTree(svgRoot);
  scopeSvgIdsAndClasses(svgRoot, prefix);
  mergeFigmaTextRuns(svgRoot);
  mergeFigmaVectorParts(svgRoot);
  inlineSvgStylesToAttributes(svgRoot);
  populateGradientMetadata(svgRoot);
  assignEditableLayerIds(svgRoot, prefix);
  loadSvgFonts(svgRoot);

  let vbX = 0;
  let vbY = 0;
  let vbW = 100;
  let vbH = 100;

  const viewBoxAttr = svgRoot.getAttribute('viewBox');
  if (viewBoxAttr) {
    const parts = viewBoxAttr.trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts.every((n) => !isNaN(n)) && parts[2] > 0 && parts[3] > 0) {
      [vbX, vbY, vbW, vbH] = parts;
    }
  } else {
    const w = parseFloat(svgRoot.getAttribute('width'));
    const h = parseFloat(svgRoot.getAttribute('height'));
    if (!isNaN(w) && w > 0) vbW = w;
    if (!isNaN(h) && h > 0) vbH = h;
  }

  let displayWidth = maxDim;
  let displayHeight = (vbH / vbW) * displayWidth;
  if (displayHeight > maxDim) {
    displayHeight = maxDim;
    displayWidth = (vbW / vbH) * displayHeight;
  }
  const isFullPage = !!(pageSize && pageSize.width > 0 && pageSize.height > 0 &&
    Math.abs(vbW / vbH - pageSize.width / pageSize.height) < 0.02);
  if (isFullPage) {
    displayWidth = pageSize.width;
    displayHeight = pageSize.height;
  }
  const scale = displayWidth / vbW;

  bakeSvgTransformsToPageUnits(svgRoot, vbX, vbY, scale);
  adoptDesignElements(svgRoot);

  const children = Array.from(svgRoot.childNodes).filter((n) => n.nodeType === 1);
  if (children.length === 0) return null;

  return { vbX, vbY, vbW, vbH, displayWidth, displayHeight, children, isFullPage };
};
