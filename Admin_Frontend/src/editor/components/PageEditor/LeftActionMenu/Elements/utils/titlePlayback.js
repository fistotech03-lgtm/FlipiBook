/**
 * titlePlayback.js
 * Animated titles stand still on the editor page (see the idle rule in mainEditor/utils/constants.js).
 * This plays one title on request. Everything it adds sits outside the page SVG, so it is never saved.
 */
const PLAYING = 'data-title-playing';
let current = null; // { container, style, timer }

export const stopTitle = () => {
  if (!current) return;
  clearTimeout(current.timer);
  current.container.removeAttribute(PLAYING);
  current.style.remove();
  current = null;
};

/** Plays the title from the start: as often as it is set to, or one run when it is set to Infinite. */
export const playTitle = (el) => {
  stopTitle();
  const container = el?.closest?.('.page-svg-container');
  if (!container) return;
  const doc = el.ownerDocument;

  // The browser must see the title without its animation first, otherwise it doesn't start over
  el.querySelectorAll('*').forEach((node) => doc.defaultView.getComputedStyle(node).animationName);
  el.getBoundingClientRect();

  // Other titles on the page keep still
  const style = doc.createElement('style');
  style.textContent = `.page-svg-container[${PLAYING}] [data-motion-template]:not([id="${CSS.escape(el.id)}"]) * { animation: none !important; }`;
  doc.head.appendChild(style);
  container.setAttribute(PLAYING, '');

  const length = doc.getAnimations()
    .filter((a) => el.contains(a.effect?.target))
    .reduce((max, a) => {
      const { delay, duration, iterations } = a.effect.getTiming();
      return Math.max(max, delay + duration * (iterations === Infinity ? 1 : iterations));
    }, 0);
  current = { container, style, timer: setTimeout(stopTitle, length) };
};
