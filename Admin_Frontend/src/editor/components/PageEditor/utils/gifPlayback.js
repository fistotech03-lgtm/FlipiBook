/**
 * GIF / animated WebP playback with an exact number of plays.
 * The repeat count is written into a copy of the file, so the browser itself stops on the last frame.
 */

const SOURCE_CACHE_MAX = 20;
const sourceCache = new Map(); // src -> Promise<Uint8Array>

const fetchBytes = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GIF request failed (${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
};

const loadBytes = (src) => {
  if (!sourceCache.has(src)) {
    const request = fetchBytes(src).catch((err) => {
      if (/^(data|blob):/i.test(src)) throw err;
      // The copy cached by the <image> tag can lack CORS headers: ask for a fresh one
      return fetchBytes(`${src}${src.includes('?') ? '&' : '?'}cb=${Date.now()}`);
    });
    request.catch(() => sourceCache.delete(src));
    sourceCache.set(src, request);
    if (sourceCache.size > SOURCE_CACHE_MAX) sourceCache.delete(sourceCache.keys().next().value);
  }
  return sourceCache.get(src);
};

const textAt = (bytes, start, length) => String.fromCharCode(...bytes.subarray(start, start + length));

/** Copy of a GIF that plays `plays` times, or null when nothing has to change */
const patchGif = (bytes, plays) => {
  const kept = [];
  let from = 0;
  let currentRepeats = null;
  for (let i = 0; i < bytes.length - 18; i++) {
    if (bytes[i] !== 0x21 || bytes[i + 1] !== 0xff || bytes[i + 2] !== 0x0b) continue;
    const app = textAt(bytes, i + 3, 11);
    if ((app !== 'NETSCAPE2.0' && app !== 'ANIMEXTS1.0') || bytes[i + 14] !== 3 || bytes[i + 15] !== 1) continue;
    currentRepeats = bytes[i + 16] | (bytes[i + 17] << 8);
    kept.push(bytes.subarray(from, i));
    from = i + 19;
    i = from - 1;
  }
  if (plays === Infinity && currentRepeats === 0) return null;
  kept.push(bytes.subarray(from));
  if (plays === 1) return new Blob(kept, { type: 'image/gif' }); // no loop block = one play

  const clean = new Uint8Array(kept.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  kept.forEach((part) => { clean.set(part, at); at += part.length; });
  const repeats = plays === Infinity ? 0 : plays - 1;
  const headerEnd = 13 + (clean[10] & 0x80 ? 3 * (2 << (clean[10] & 7)) : 0);
  const loopBlock = new Uint8Array([0x21, 0xff, 0x0b, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, repeats & 0xff, repeats >> 8, 0]);
  return new Blob([clean.subarray(0, headerEnd), loopBlock, clean.subarray(headerEnd)], { type: 'image/gif' });
};

/** Same for an animated WebP (its header holds the total number of plays, 0 = forever) */
const patchWebp = (bytes, plays) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = view.getUint32(at + 4, true);
    if (textAt(bytes, at, 4) === 'ANIM' && size >= 6 && at + 14 <= bytes.length) {
      const count = plays === Infinity ? 0 : plays;
      if (view.getUint16(at + 12, true) === count) return plays === Infinity ? null : new Blob([bytes], { type: 'image/webp' });
      const copy = bytes.slice();
      new DataView(copy.buffer).setUint16(at + 12, count, true);
      return new Blob([copy], { type: 'image/webp' });
    }
    at += 8 + size + (size % 2);
  }
  return null;
};

/** Number of plays chosen in "Repeat (Loop Count)" */
export const getGifPlays = (el) => {
  switch (el?.getAttribute('data-loop-count')) {
    case 'Once': return 1;
    case 'Twice': return 2;
    case 'Thrice': return 3;
    case 'Custom': return Math.min(65535, Math.max(1, parseInt(el.getAttribute('data-custom-loop-count'), 10) || 1));
    default: return Infinity;
  }
};

/** New blob URL that plays from the first frame, or null when the original file already does what is asked */
export const createGifPlaybackUrl = async (src, plays) => {
  const bytes = await loadBytes(src);
  let blob = null;
  if (textAt(bytes, 0, 3) === 'GIF') blob = patchGif(bytes, plays);
  else if (textAt(bytes, 0, 4) === 'RIFF' && textAt(bytes, 8, 4) === 'WEBP') blob = patchWebp(bytes, plays);
  return blob ? URL.createObjectURL(blob) : null;
};

const SVG_NS = 'http://www.w3.org/2000/svg';
const HOST_ID = 'gif-playback-host';
const editorPlayback = new Map(); // image id -> { key, url, setEl }

const stopEditorPlayback = (id) => {
  const entry = editorPlayback.get(id);
  if (!entry) return;
  entry.setEl?.remove();
  if (entry.url) URL.revokeObjectURL(entry.url);
  editorPlayback.delete(id);
};

/**
 * Editor canvas: apply the loop count to every GIF on the pages. The playing copy is shown through an SVG <set>
 * kept outside the page, so the image's own href (what gets saved, copied and exported) never changes.
 */
export const syncEditorGifPlayback = () => {
  const seen = new Set();
  document.querySelectorAll('.page-svg-container g[data-is-gif-group="true"][data-loop-count]').forEach((group) => {
    const image = group.querySelector('image');
    const src = image?.getAttribute('href') || image?.getAttribute('xlink:href');
    if (!src) return;
    // <set> finds its target by id: it must exist and be unique
    if (!image.id || document.getElementById(image.id) !== image) {
      image.id = `gif-media-${Math.random().toString(36).slice(2, 11)}`;
    }
    const id = image.id;
    seen.add(id);
    const plays = getGifPlays(group);
    const key = `${plays}|${src}`;
    if (editorPlayback.get(id)?.key === key) return;

    stopEditorPlayback(id);
    const entry = { key, url: null, setEl: null };
    editorPlayback.set(id, entry);
    createGifPlaybackUrl(src, plays).then((url) => {
      if (!url) return;
      if (editorPlayback.get(id) !== entry) { URL.revokeObjectURL(url); return; }
      let host = document.getElementById(HOST_ID);
      if (!host) {
        host = document.createElementNS(SVG_NS, 'svg');
        host.id = HOST_ID;
        host.setAttribute('aria-hidden', 'true');
        host.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none;';
        document.body.appendChild(host);
      }
      const setEl = document.createElementNS(SVG_NS, 'set');
      setEl.setAttribute('href', `#${id}`);
      setEl.setAttribute('attributeName', 'href');
      setEl.setAttribute('to', url);
      setEl.setAttribute('begin', '0s');
      setEl.setAttribute('dur', 'indefinite');
      host.appendChild(setEl);
      entry.url = url;
      entry.setEl = setEl;
    }).catch((err) => console.warn('[gifPlayback] Loop count could not be applied', err));
  });
  [...editorPlayback.keys()].forEach((id) => { if (!seen.has(id)) stopEditorPlayback(id); });
};
