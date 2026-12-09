import * as pdfjsLib from 'pdfjs-dist';

const TLD_LIST =
  'com|org|net|io|co|in|ai|dev|app|edu|gov|info|biz|me|us|uk|ca|au|de|fr|jp|tv|xyz|tech|online|site|store|cloud|shop|pro|club|design|studio|agency|media|digital|live|news|blog|gg|ly|to|cc|so|fm|sh|vc|co\\.uk|co\\.in|com\\.au|org\\.uk|ac\\.uk';

const URL_REGEX = new RegExp(
  `\\b((?:https?:\\/\\/|www\\.)[^\\s<>"')\\]]+|mailto:[^\\s<>"')\\]]+|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}|(?:[a-zA-Z0-9-]+\\.)+(?:${TLD_LIST})(?:\\/[^\\s<>"')\\]]*)?)\\b`,
  'gi'
);

const EMAIL_ONLY_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const BARE_DOMAIN_RE = new RegExp(
  `^(?:[a-zA-Z0-9-]+\\.)+(?:${TLD_LIST})(?:\\/[^\\s<>"')\\]]*)?$`,
  'i'
);

/**
 * Normalizes and validates an external PDF link or plain-text URL.
 * Rejects unsafe schemes (javascript:, data:, vbscript:).
 */
export const normalizeDetectedUrl = (raw) => {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/[.,;:!?)]+$/, '');
  if (!cleaned) return null;

  const lower = cleaned.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) {
    return null;
  }
  if (lower.startsWith('http://') || lower.startsWith('https://') || lower.startsWith('mailto:') || lower.startsWith('tel:')) {
    return cleaned;
  }
  if (lower.startsWith('www.')) {
    return `https://${cleaned}`;
  }
  if (EMAIL_ONLY_RE.test(cleaned)) {
    return `mailto:${cleaned}`;
  }
  if (BARE_DOMAIN_RE.test(cleaned)) {
    return `https://${cleaned}`;
  }
  return null;
};

const clampRectToPage = (x, y, width, height, pageW, pageH) => {
  const rx = Math.max(0, Math.min(pageW, x));
  const ry = Math.max(0, Math.min(pageH, y));
  const rw = Math.max(0, Math.min(pageW - rx, width));
  const rh = Math.max(0, Math.min(pageH - ry, height));
  if (rw < 0.8 || rh < 0.8) return null;
  return {
    x: Number(rx.toFixed(2)),
    y: Number(ry.toFixed(2)),
    width: Number(rw.toFixed(2)),
    height: Number(rh.toFixed(2)),
  };
};

const rectsOverlap = (a, b) => {
  const overlapX = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const overlapY = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  const area = overlapX * overlapY;
  const minArea = Math.min(a.width * a.height, b.width * b.height);
  return minArea > 0 && area / minArea > 0.45;
};

/**
 * Groups PDF.js text items into horizontal lines so URLs split across styled spans
 * (e.g. "Sample-Files" + ".com") are still matched as one continuous link.
 */
function buildTextLines(items, unscaledViewport) {
  const spans = [];
  for (const item of items || []) {
    const str = item?.str;
    if (!str || !Array.isArray(item.transform)) continue;
    const m = pdfjsLib.Util.transform(unscaledViewport.transform, item.transform);
    const tx = m[4];
    const ty = m[5];
    const fontH = Math.hypot(m[2], m[3]) || item.height || 10;
    const w = Math.max(0, Number(item.width) || 0);
    if (w <= 0 && !str.trim()) continue;
    spans.push({ str, tx, ty, fontH, w });
  }

  const lines = [];
  for (const sp of spans) {
    let targetLine = lines.find(
      (ln) => Math.abs(sp.ty - ln.ty) <= Math.max(2.5, ln.fontH * 0.45)
    );
    if (!targetLine) {
      targetLine = { ty: sp.ty, fontH: sp.fontH, spans: [] };
      lines.push(targetLine);
    }
    targetLine.spans.push(sp);
  }

  return lines.map((ln) => {
    ln.spans.sort((a, b) => a.tx - b.tx);
    let text = '';
    const mappedSpans = [];
    let prevEndX = null;

    for (const sp of ln.spans) {
      if (
        prevEndX !== null &&
        sp.tx - prevEndX > sp.fontH * 0.25 &&
        !text.endsWith(' ') &&
        !sp.str.startsWith(' ')
      ) {
        text += ' ';
      }
      const startChar = text.length;
      text += sp.str;
      const endChar = text.length;
      mappedSpans.push({ ...sp, startChar, endChar });
      prevEndX = sp.tx + sp.w;
    }

    return { text, spans: mappedSpans };
  });
}

/**
 * Extracts clickable external links from a PDF.js page:
 * 1. Explicit PDF /Link annotations (`page.getAnnotations()`)
 * 2. Plain-text URLs, emails, and bare domains (`page.getTextContent()`), including split spans
 *
 * @returns {Promise<Array<{ url: string, x: number, y: number, width: number, height: number }>>}
 */
export const extractPdfPageLinks = async (page, unscaledViewport, widthMm, heightMm) => {
  const results = [];
  const vpW = unscaledViewport?.width || 1;
  const vpH = unscaledViewport?.height || 1;

  // 1. Explicit PDF /Link annotations
  try {
    const annotations = await page.getAnnotations();
    for (const annot of annotations || []) {
      if (annot?.subtype !== 'Link' || !Array.isArray(annot.rect)) continue;
      const url = normalizeDetectedUrl(annot.url || annot.unsafeUrl || '');
      if (!url) continue;

      const vpRect = pdfjsLib.Util.normalizeRect(
        unscaledViewport.convertToViewportRectangle(annot.rect)
      );
      const rect = clampRectToPage(
        (vpRect[0] / vpW) * widthMm,
        (vpRect[1] / vpH) * heightMm,
        ((vpRect[2] - vpRect[0]) / vpW) * widthMm,
        ((vpRect[3] - vpRect[1]) / vpH) * heightMm,
        widthMm,
        heightMm
      );
      if (rect) {
        results.push({ url, ...rect });
      }
    }
  } catch (_) {}

  // 2. Plain-text URLs / emails / bare domains across reconstructed lines
  try {
    const textContent = await page.getTextContent();
    const lines = buildTextLines(textContent?.items, unscaledViewport);

    for (const line of lines) {
      if (!line.text || line.text.length < 4) continue;

      URL_REGEX.lastIndex = 0;
      let match;
      while ((match = URL_REGEX.exec(line.text)) !== null) {
        const url = normalizeDetectedUrl(match[0]);
        if (!url) continue;

        const matchStart = match.index;
        const matchEnd = match.index + match[0].length;
        const hitSpans = line.spans.filter(
          (sp) => sp.endChar > matchStart && sp.startChar < matchEnd && sp.w > 0
        );
        if (hitSpans.length === 0) continue;

        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;

        for (const sp of hitSpans) {
          const spanLen = Math.max(1, sp.endChar - sp.startChar);
          const localStart = Math.max(0, matchStart - sp.startChar) / spanLen;
          const localEnd = Math.min(spanLen, matchEnd - sp.startChar) / spanLen;

          const x1 = sp.tx + localStart * sp.w;
          const x2 = sp.tx + localEnd * sp.w;
          const y1 = sp.ty - sp.fontH * 0.85;
          const y2 = sp.ty + sp.fontH * 0.30;

          if (x1 < minX) minX = x1;
          if (x2 > maxX) maxX = x2;
          if (y1 < minY) minY = y1;
          if (y2 > maxY) maxY = y2;
        }

        if (!Number.isFinite(minX) || maxX <= minX) continue;

        const rect = clampRectToPage(
          (minX / vpW) * widthMm,
          (minY / vpH) * heightMm,
          ((maxX - minX) / vpW) * widthMm,
          ((maxY - minY) / vpH) * heightMm,
          widthMm,
          heightMm
        );

        if (rect && !results.some((existing) => rectsOverlap(existing, rect))) {
          results.push({ url, ...rect });
        }
      }
    }
  } catch (_) {}

  return results;
};
