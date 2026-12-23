import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

/**
 * Modal to preview a correction reference image or PDF inline without opening a new browser tab.
 */
export default function ReferencePreviewModal({ reference, onClose }) {
  useEffect(() => {
    if (!reference) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [reference, onClose]);

  if (!reference?.url) return null;

  const isPdf =
    /\.pdf(\?|$)/i.test(reference.name || reference.url || '') ||
    reference.type === 'application/pdf';

  return createPortal(
    <div
      className="fixed inset-0 z-[100000] bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        className="relative bg-white rounded-xl shadow-2xl border border-slate-200 max-w-[85vw] max-h-[85vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 px-4 py-3 border-b border-slate-100 bg-white">
          <span className="text-sm font-semibold text-slate-800">
            Correction Reference
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 bg-slate-50 flex items-center justify-center overflow-auto min-w-[320px] min-h-[240px]">
          {isPdf ? (
            <iframe
              src={reference.url}
              title={reference.name || 'Reference PDF'}
              className="w-[70vw] h-[72vh] rounded-lg border border-slate-200 bg-white"
            />
          ) : (
            <img
              src={reference.url}
              alt={reference.name || 'Reference'}
              className="max-w-[78vw] max-h-[72vh] object-contain rounded-lg shadow-sm bg-white"
            />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
