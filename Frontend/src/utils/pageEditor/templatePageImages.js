/**
 * templatePageImages.js
 * Pictures of template pages for the Templates page and its preview popup.
 *
 * A browser never loads the images or fonts linked inside an SVG shown with <img src="Page 1.svg">,
 * so template photos/icons went missing. Here the page is drawn with the editor's own thumbnail
 * renderer (images and fonts embedded) and shown as a finished picture.
 */
import { useEffect, useMemo, useState } from 'react';
import { renderPageThumbnail } from '../../components/PageEditor/utils/pageThumbnailRenderer';
import { formatTemplateSvgToPageSvg } from './editorUtils';

const LONG_SIDE = 900;
const MAX_ENTRIES = 300;
// Saved pages carry @font-face rules for every font of the app (45+ families). The renderer embeds the
// fonts a page really uses by itself; leaving the list in makes it download all of them for each page.
const FONT_LIST_STYLE = /<style\b[^>]*id="(?:global-fonts-style|custom-fonts-style)"[^>]*>[\s\S]*?<\/style>/gi;
const svgTextCache = new Map(); // url -> Promise<string>
const formattedCache = new Map(); // url|w|h -> page SVG (kept: the formatter makes new random ids each run)

const remember = (map, key, value) => {
  if (map.size >= MAX_ENTRIES) map.delete(map.keys().next().value);
  map.set(key, value);
  return value;
};

const isSvgUrl = (url) => typeof url === 'string' && /\.svg(\?|#|$)/i.test(url);

const loadSvgText = (url) => svgTextCache.get(url) || remember(svgTextCache, url, fetch(url)
  .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`))))
  .then((svg) => svg.replace(FONT_LIST_STYLE, ''))
  .catch((err) => {
    svgTextCache.delete(url);
    throw err;
  }));

/** Picture of one template page; with width/height, as it will look in a book of that size. */
export const getTemplatePageImage = async (url, width, height) => {
  if (!isSvgUrl(url)) return url;
  try {
    let svg = await loadSvgText(url);
    if (width && height) {
      const key = `${url}|${width}|${height}`;
      svg = formattedCache.get(key)
        || remember(formattedCache, key, formatTemplateSvgToPageSvg(svg, width, height) || svg);
    }
    // Nothing to embed (blank or shapes only): the browser can show the SVG as it is
    if (!/<(image|text|foreignObject|video|style)\b/i.test(svg)) return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    return (await renderPageThumbnail(svg, LONG_SIDE)) || url;
  } catch (err) {
    console.warn('[templatePageImages] could not draw', url, err?.message || err);
    return url;
  }
};

/**
 * Pictures for all pages at one size. `images`, `width` and `height` change together, once every
 * page is ready, so the book is never shown with pictures of another size.
 */
export const useTemplatePageImages = (urls, width, height, enabled = true) => {
  const key = urls.join('|');
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!enabled || !key) return undefined;
    let active = true;
    Promise.all(urls.map((url) => getTemplatePageImage(url, width, height))).then((images) => {
      if (active) setResult({ key, images, width, height });
    });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, width, height, enabled]);

  return useMemo(
    () => (result?.key === key ? result : { key, images: urls, width, height }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [result, key, width, height]
  );
};

/** Picture of a single page (cards, search suggestions). */
export const useTemplatePageImage = (url) => {
  const [result, setResult] = useState({ url: '', image: '' });
  useEffect(() => {
    let active = true;
    getTemplatePageImage(url).then((image) => { if (active) setResult({ url, image }); });
    return () => { active = false; };
  }, [url]);
  return result.url === url ? result.image : url;
};
