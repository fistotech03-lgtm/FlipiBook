import React, { useState, useEffect } from 'react';
import { FileText } from 'lucide-react';
import { resolveUploadsPath } from '../editor/utils/assets/assetUtils';

/**
 * Renders the template's 1st page SVG thumbnail (or a clean blank page placeholder).
 */
export default function DesignerTemplateThumbnail({
  title = 'Product Catalogue',
  thumbnailUrl = '',
  updatedAt = '',
  className = 'w-[6.2vw] h-[4.1vw]',
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const baseUrl = thumbnailUrl ? resolveUploadsPath(thumbnailUrl) : '';
  const cacheBust = updatedAt ? new Date(updatedAt).getTime() : '';
  const resolvedUrl = baseUrl
    ? `${baseUrl}${cacheBust ? `${baseUrl.includes('?') ? '&' : '?'}v=${cacheBust}` : ''}`
    : '';

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedUrl]);

  if (resolvedUrl && !imgFailed) {
    return (
      <div
        className={`${className} rounded-[0.45vw] overflow-hidden border border-gray-200/80 bg-white shrink-0`}
      >
        <img
          src={resolvedUrl}
          alt={title}
          onError={() => setImgFailed(true)}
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
