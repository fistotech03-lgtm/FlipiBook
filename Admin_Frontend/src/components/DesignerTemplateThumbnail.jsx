import React, { useState, useEffect } from 'react';
import { FileText } from 'lucide-react';
import { resolveUploadsPath } from '../editor/utils/assets/assetUtils';

const svgThumbnailCache = {};

const resolveRelativeSvgAssets = (svgText, pageSvgUrl) => {
  if (!svgText || !pageSvgUrl) return svgText;
  const cleanUrl = pageSvgUrl.split('?')[0];
  const basePath = cleanUrl.replace(/\/pages\/[^/]+$/i, '');
  if (!basePath || basePath === cleanUrl) return svgText;
  const assetsBase = `${basePath}/assets/`;
  return svgText
    .replace(/(href|xlink:href|src)=(["'])(?:\.\.\/|\.\/)?assets\//gi, `$1=$2${assetsBase}`)
    .replace(/(url\(\s*['"]?)(?:\.\.\/|\.\/)?assets\//gi, `$1${assetsBase}`);
};

/**
 * Renders the template's 1st page SVG thumbnail inline so embedded/relative assets
 * (images, icons, etc.) render properly, with fallback to <img> for raster thumbnails.
 */
export default function DesignerTemplateThumbnail({
  title = 'Product Catalogue',
  thumbnailUrl = '',
  updatedAt = '',
  className = 'w-[6.2vw] h-[4.1vw]',
}) {
  const baseUrl = thumbnailUrl ? resolveUploadsPath(thumbnailUrl) : '';
  const cacheBust = updatedAt ? new Date(updatedAt).getTime() : '';
  const resolvedUrl = baseUrl
    ? `${baseUrl}${cacheBust ? `${baseUrl.includes('?') ? '&' : '?'}v=${cacheBust}` : ''}`
    : '';
  const isSvg = Boolean(baseUrl && /\.svg(\?|$)/i.test(baseUrl));

  const [svgMarkup, setSvgMarkup] = useState(() =>
    isSvg && resolvedUrl && svgThumbnailCache[resolvedUrl] ? svgThumbnailCache[resolvedUrl] : null
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!isSvg || !resolvedUrl) {
      setSvgMarkup(null);
      return undefined;
    }
    if (svgThumbnailCache[resolvedUrl]) {
      setSvgMarkup(svgThumbnailCache[resolvedUrl]);
      return undefined;
    }

    let active = true;
    fetch(resolvedUrl)
      .then((res) => (res.ok ? res.text() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((text) => {
        if (!active) return;
        if (text && text.includes('<svg')) {
          let normalized = text.replace(/<svg([^>]*)>/i, (_m, attrs) => {
            const cleaned = attrs
              .replace(/\swidth=(['"])[^'"]*\1/gi, '')
              .replace(/\sheight=(['"])[^'"]*\1/gi, '');
            return `<svg${cleaned} width="100%" height="100%" preserveAspectRatio="xMidYMid meet">`;
          });
          normalized = resolveRelativeSvgAssets(normalized, baseUrl);
          svgThumbnailCache[resolvedUrl] = normalized;
          setSvgMarkup(normalized);
        } else {
          setFailed(true);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
    };
  }, [isSvg, resolvedUrl, baseUrl]);

  if (resolvedUrl && !failed) {
    if (isSvg) {
      return (
        <div
          className={`${className} rounded-[0.45vw] overflow-hidden border border-gray-200/80 bg-white shrink-0 flex items-center justify-center`}
          title={title}
        >
          {svgMarkup ? (
            <div
              className="w-full h-full flex items-center justify-center [&>svg]:w-full [&>svg]:h-full [&>svg]:max-w-full [&>svg]:max-h-full [&>svg]:block"
              dangerouslySetInnerHTML={{ __html: svgMarkup }}
            />
          ) : (
            <div className="w-full h-full bg-slate-50" />
          )}
        </div>
      );
    }

    return (
      <div
        className={`${className} rounded-[0.45vw] overflow-hidden border border-gray-200/80 bg-white shrink-0`}
      >
        <img
          src={resolvedUrl}
          alt={title}
          onError={() => setFailed(true)}
          className="w-full h-full object-contain bg-white"
        />
      </div>
    );
  }

  return (
    <div
      className={`${className} rounded-[0.45vw] overflow-hidden border border-gray-200/80 bg-white shrink-0 flex items-center justify-center`}
    >
      <FileText className="w-[1.2vw] h-[1.2vw] text-gray-300" />
    </div>
  );
}
