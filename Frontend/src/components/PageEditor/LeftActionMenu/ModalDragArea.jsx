/**
 * ModalDragArea.jsx
 * The area a floating panel (Add Elements, Images, Icons) can be moved in: the whole window except
 * the navbar. It sits on top of the editor, because the canvas would cut the panel off at its edge.
 * The panel starts at the canvas: use --canvas-left / --canvas-top for its position.
 */
import React, { forwardRef, useLayoutEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';

/**
 * How far the panel may move, worked out from its real place each time a drag starts
 * (framer-motion's own measurement is taken while the panel is still opening, so it is off).
 */
export const useModalDrag = (modalRef, dragControls) => {
  const dragAreaRef = useRef(null);
  const [dragConstraints, setDragConstraints] = useState(false);

  const startDrag = (e) => {
    const area = dragAreaRef.current;
    const modal = modalRef.current;
    if (area && modal) {
      const inArea = modal.offsetParent === area;
      const left = modal.offsetLeft - (inArea ? 0 : area.offsetLeft);
      const top = modal.offsetTop - (inArea ? 0 : area.offsetTop);
      flushSync(() => setDragConstraints({
        left: -left,
        top: -top,
        right: Math.max(-left, area.clientWidth - left - modal.offsetWidth),
        bottom: Math.max(-top, area.clientHeight - top - modal.offsetHeight),
      }));
    }
    dragControls.start(e);
  };

  return { dragAreaRef, dragConstraints, startDrag };
};

const ModalDragArea = forwardRef(({ canvasRef, zIndex = 1900, children }, ref) => {
  const [place, setPlace] = useState(null);

  useLayoutEffect(() => {
    const measure = () => {
      const top = Math.max(0, document.querySelector('[data-editor-navbar]')?.getBoundingClientRect().bottom || 0);
      const canvas = canvasRef?.current?.getBoundingClientRect();
      setPlace({ top, canvasLeft: canvas?.left || 0, canvasTop: Math.max(0, (canvas?.top || 0) - top) });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [canvasRef]);

  if (!place) return null;

  return createPortal(
    <div
      ref={ref}
      className="fixed inset-x-0 bottom-0 pointer-events-none"
      style={{ top: place.top, zIndex, '--canvas-left': `${place.canvasLeft}px`, '--canvas-top': `${place.canvasTop}px` }}
    >
      {children}
    </div>,
    document.body
  );
});
ModalDragArea.displayName = 'ModalDragArea';

export default ModalDragArea;
