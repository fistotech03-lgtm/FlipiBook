import React from 'react';
import { Icon } from '@iconify/react';

/**
 * Compact zoom pill shared across mobile portrait layouts.
 */
const MobileZoomPill = ({
  currentZoom = 1,
  setCurrentZoom,
  handleZoomIn,
  handleZoomOut,
  resetZoom,
  maxZoom = 2,
  settings,
  className = '',
}) => {
  if ((settings?.viewing?.zoom ?? true) === false) return null;

  const effectiveMaxZoom = Math.min(
    2,
    Math.max(
      1,
      Number(maxZoom ?? settings?.viewing?.zoomSettings?.maximumZoom ?? settings?.toolbar?.maximumZoom ?? 2) || 2
    )
  );

  const onZoomOut = (e) => {
    e.stopPropagation();
    if (handleZoomOut) handleZoomOut();
    else setCurrentZoom?.((prev) => Math.max(0.5, Math.round(((prev || 1) - 0.1) * 100) / 100));
  };

  const onZoomIn = (e) => {
    e.stopPropagation();
    if (handleZoomIn) handleZoomIn();
    else setCurrentZoom?.((prev) => Math.min(effectiveMaxZoom, Math.round(((prev || 1) + 0.1) * 100) / 100));
  };

  const onReset = (e) => {
    e.stopPropagation();
    if (resetZoom) resetZoom();
    else setCurrentZoom?.(1);
  };

  return (
    <div
      className={`flex items-center gap-1.5 px-2 py-1 rounded-full backdrop-blur-md shadow-sm pointer-events-auto ${className}`}
      style={{
        backgroundColor: 'rgba(var(--toolbar-bg-rgb, 85, 85, 85), 0.72)',
        color: 'var(--toolbar-text-main, #FFFFFF)',
        border: '1px solid rgba(var(--toolbar-text-main-rgb, 255, 255, 255), 0.2)',
      }}
    >
      <button
        type="button"
        onClick={onZoomOut}
        className="hover:opacity-100 opacity-90 active:scale-90 transition-all flex items-center justify-center"
        title="Zoom Out"
        aria-label="Zoom Out"
      >
        <Icon icon="material-symbols-light:zoom-out" className="w-[17px] h-[17px]" />
      </button>
      <span className="text-[10px] font-bold min-w-[26px] text-center tabular-nums">
        {Math.round((currentZoom || 1) * 100)}%
      </span>
      <button
        type="button"
        onClick={onZoomIn}
        className="hover:opacity-100 opacity-90 active:scale-90 transition-all flex items-center justify-center"
        title="Zoom In"
        aria-label="Zoom In"
      >
        <Icon icon="material-symbols-light:zoom-in" className="w-[17px] h-[17px]" />
      </button>
      <button
        type="button"
        onClick={onReset}
        className="text-[10px] font-extrabold px-2 py-0.5 rounded-full active:scale-95 transition-all ml-0.5"
        style={{
          backgroundColor: 'var(--toolbar-text-main, #FFFFFF)',
          color: 'var(--toolbar-bg, #555555)',
        }}
      >
        Reset
      </button>
    </div>
  );
};

export default MobileZoomPill;
