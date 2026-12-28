import React from 'react';
import { Check, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';

// Where the toolbar and the hint sit: top and bottom centre of the canvas
export const getCropToolbarPosition = (canvasArea) => {
  const area = canvasArea?.getBoundingClientRect();
  return area ? { left: area.left + area.width / 2, top: area.top, bottom: Math.max(0, window.innerHeight - area.bottom) } : null;
};

// Toolbar of the crop mode, for images and for image grid slots.
// `actions` is a ref with { setScale, zoomBy, reset, cancel } of the running crop session.
const CropToolbar = ({ scale, position, actions, onDone }) => {
  const iconButton = 'w-[1.9vw] h-[1.9vw] rounded-[0.45vw] flex items-center justify-center text-gray-600 hover:bg-gray-100 hover:text-gray-900 transition-colors cursor-pointer disabled:opacity-35 disabled:pointer-events-none';

  return (
    <div className="fixed inset-0 pointer-events-none z-[9999]">
      <div
        data-crop-toolbar="true"
        className="absolute -translate-x-1/2 pointer-events-auto select-none"
        style={position ? { left: position.left, top: `calc(${position.top}px + 0.8vw)` } : { left: '50%', top: '17vh' }}
      >
        <div className="bg-white text-gray-800 pl-[0.6vw] pr-[0.45vw] py-[0.4vw] rounded-[0.7vw] shadow-[0_6px_24px_rgba(0,0,0,0.18)] border border-gray-200 flex items-center gap-[0.5vw]">
          <button type="button" className={iconButton} title="Zoom out" disabled={scale <= 1} onClick={() => actions.current?.zoomBy(1 / 1.15)}>
            <ZoomOut size="1.05vw" />
          </button>
          <input
            type="range"
            min="100"
            max="500"
            step="1"
            value={Math.round(scale * 100)}
            onChange={(e) => actions.current?.setScale(Number(e.target.value) / 100)}
            aria-label="Image zoom"
            title="Image zoom"
            className="w-[8vw] h-[0.25vw] cursor-pointer accent-[#EC5137]"
          />
          <button type="button" className={iconButton} title="Zoom in" disabled={scale >= 5} onClick={() => actions.current?.zoomBy(1.15)}>
            <ZoomIn size="1.05vw" />
          </button>
          <span className="text-[0.78vw] font-medium text-gray-700 w-[2.4vw] text-center tabular-nums">{Math.round(scale * 100)}%</span>
          <div className="w-px h-[1.4vw] bg-gray-200" />
          <button type="button" className={iconButton} title="Reset image position and zoom" onClick={() => actions.current?.reset()}>
            <RotateCcw size="1vw" />
          </button>
          <div className="w-px h-[1.4vw] bg-gray-200" />
          <button
            type="button"
            title="Leave without changes"
            onClick={() => { actions.current?.cancel(); onDone(); }}
            className="h-[1.9vw] px-[0.8vw] rounded-[0.45vw] text-[0.78vw] font-medium text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            title="Apply crop (Enter)"
            onClick={onDone}
            className="h-[1.9vw] px-[1vw] rounded-[0.45vw] text-[0.78vw] font-semibold text-white bg-[#EC5137] hover:bg-[#d9442b] transition-colors flex items-center gap-[0.3vw] cursor-pointer"
          >
            <Check size="0.95vw" />
            Done
          </button>
        </div>
      </div>
      <span
        className="absolute -translate-x-1/2 bg-black/65 text-white text-[0.72vw] px-[0.8vw] py-[0.25vw] rounded-full whitespace-nowrap select-none"
        style={position ? { left: position.left, bottom: `calc(${position.bottom}px + 0.8vw)` } : { left: '50%', bottom: '0.8vw' }}
      >
        Drag the image to move it • Scroll to zoom
      </span>
    </div>
  );
};

export default CropToolbar;
