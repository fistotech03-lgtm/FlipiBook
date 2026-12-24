/**
 * Stops turn.js books from lifting a page corner when the pointer merely passes over it.
 * Dragging a corner, arrows and all other navigation keep working.
 *
 * turn.js switches its per-page `hover` flag back on after every turn, so the flag is cleared just
 * before turn.js handles each move (capture on window runs ahead of its document listener).
 *
 * @param {string} pageSelector CSS selector of the book's page elements
 * @returns {() => void} cleanup
 */
export const disableHoverPeel = (pageSelector) => {
  const clearHover = () => {
    const $ = window.jQuery;
    if (!$) return;
    document.querySelectorAll(pageSelector).forEach((el) => {
      const flip = $(el).data('f');
      if (flip) flip.hover = false;
    });
  };
  window.addEventListener('mousemove', clearHover, true);
  window.addEventListener('touchmove', clearHover, { capture: true, passive: true });
  return () => {
    window.removeEventListener('mousemove', clearHover, true);
    window.removeEventListener('touchmove', clearHover, true);
  };
};
