import { useRef } from 'react';

/**
 * RAF-throttled pointer drag hook for saturation/value canvas and hue slider.
 */
export function useColorDrag(handler, isDraggingColorRef) {
  const isDragging = useRef(false);
  const containerRef = useRef(null);
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  const rafIdRef = useRef(null);
  const pendingCoordsRef = useRef(null);

  const onPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    isDragging.current = true;
    if (isDraggingColorRef) isDraggingColorRef.current = true;
    try {
      e.currentTarget?.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
    handlerRef.current(e, containerRef.current, true);

    const onPointerMove = (moveEvent) => {
      if (!isDragging.current) return;
      moveEvent.preventDefault();
      pendingCoordsRef.current = {
        clientX: moveEvent.clientX,
        clientY: moveEvent.clientY,
      };
      if (rafIdRef.current === null) {
        rafIdRef.current = requestAnimationFrame(() => {
          rafIdRef.current = null;
          if (isDragging.current && pendingCoordsRef.current) {
            handlerRef.current(pendingCoordsRef.current, containerRef.current, true);
          }
        });
      }
    };

    const onPointerUp = (upEvent) => {
      if (!isDragging.current) return;
      isDragging.current = false;
      if (isDraggingColorRef) isDraggingColorRef.current = false;
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      pendingCoordsRef.current = null;
      handlerRef.current(upEvent, containerRef.current, false);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  return { ref: containerRef, onPointerDown };
}
