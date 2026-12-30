/**
 * nativeStroke.js
 * The editor's own borders keep their width in screen pixels (non-scaling-stroke). Borders that come
 * with a template or an uploaded design are measured on the page instead, so their numbers must be
 * converted once before the panel or a resize treats them as editor borders.
 */

/** Pixels per page unit for a border that is still measured on the page, otherwise 0. */
export const nativeStrokeScale = (el) => {
  if (!el?.getCTM || el.tagName.toLowerCase() === 'g') return 0;
  const stroke = el.getAttribute('stroke');
  if (!stroke || stroke === 'none') return 0;
  if (['vector-effect', 'data-stroke-width', 'data-stroke-position'].some((a) => el.hasAttribute(a))) return 0;
  const m = el.getCTM();
  return m ? Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) : 0;
};

export const scaleStroke = (value, scale) => Math.round(parseFloat(value) * scale * 100) / 100 || 0;

export const scaleDash = (dash, scale) => (!dash || dash === 'none'
  ? dash
  : dash.split(/[\s,]+/).filter(Boolean).map((n) => scaleStroke(n, scale)).join(','));

/** Turns a page-measured border into an editor border that looks the same. */
export const adoptNativeStroke = (el) => {
  const scale = nativeStrokeScale(el);
  if (!scale) return;
  const width = String(scaleStroke(el.getAttribute('stroke-width') || 1, scale));
  el.setAttribute('stroke-width', width);
  el.setAttribute('data-stroke-width', width);
  el.setAttribute('data-stroke-position', 'Center');
  el.setAttribute('vector-effect', 'non-scaling-stroke');
  const dash = el.getAttribute('stroke-dasharray');
  if (dash) el.setAttribute('stroke-dasharray', scaleDash(dash, scale));
};
