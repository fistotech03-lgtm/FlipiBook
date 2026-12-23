import { useState, useRef } from 'react';

const INTERACTIVE_SELECTOR =
  'button, input, [role="button"], .cursor-pointer, .cursor-text, .cursor-crosshair, .cursor-grab, .cursor-copy, .custom-range-slider-color, .cursor-ew-resize';

/**
 * Reusable pointer-drag hook for floating color picker popups.
 */
export function usePopupDrag(containerRef, { stopPropagation = false } = {}) {
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const draggingRef = useRef(false);
  const startRef = useRef({ x: 0, y: 0, scale: 1 });

  const onPointerDown = (e) => {
    if (e.target.closest(INTERACTIVE_SELECTOR)) return;
    if (stopPropagation) e.stopPropagation();

    let scale = 1;
    if (containerRef?.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const offsetWidth = containerRef.current.offsetWidth;
      if (offsetWidth > 0) scale = rect.width / offsetWidth;
    }

    draggingRef.current = true;
    setIsDragging(true);

    startRef.current = {
      x: e.clientX - position.x * scale,
      y: e.clientY - position.y * scale,
      scale,
    };

    const handlePointerMove = (moveEvent) => {
      if (!draggingRef.current) return;
      const s = startRef.current.scale;
      setPosition({
        x: (moveEvent.clientX - startRef.current.x) / s,
        y: (moveEvent.clientY - startRef.current.y) / s,
      });
    };

    const handlePointerUp = () => {
      draggingRef.current = false;
      setIsDragging(false);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  return { position, isDragging, onPointerDown };
}
