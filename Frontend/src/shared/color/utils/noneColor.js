/** "No colour" as the editor writes it: none, transparent, an empty field or a lone "#". */
export const isNoneColor = (c) => {
  if (c === null || c === undefined) return true;
  const s = String(c).trim().toLowerCase();
  return s === '' || s === '#' || s === 'none' || s === 'transparent' || /^rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)$/.test(s);
};

/** CSS has no colour called "none" (it is ignored), so CSS values use "transparent". */
export const toCssColor = (c) => (isNoneColor(c) ? 'transparent' : c);

/** Background of a colour swatch: the colour, or the red slash when there is none. */
export const swatchBackground = (c) => (isNoneColor(c)
  ? 'linear-gradient(to top right, #fff calc(50% - 0.75px), #ef4444 calc(50% - 0.75px), #ef4444 calc(50% + 0.75px), #fff calc(50% + 0.75px))'
  : c);
