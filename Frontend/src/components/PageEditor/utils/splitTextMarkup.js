/**
 * While a text effect is previewed, the text on the canvas is split into letters. A page may be saved
 * at that very moment, so the original text travels along and is put back into the saved markup.
 */
export const SPLIT_TEXT_ATTR = 'data-split-text';
export const SPLIT_TEXT_END = 'split-text-end';

const SPLIT_TEXT = new RegExp(`<span\\b[^>]*\\s${SPLIT_TEXT_ATTR}="([^"]*)"[^>]*>[\\s\\S]*?<!--${SPLIT_TEXT_END}--></span>`, 'g');

export const restoreSplitText = (markup) => {
  if (typeof markup !== 'string' || !markup.includes(SPLIT_TEXT_ATTR)) return markup;
  return markup.replace(SPLIT_TEXT, (_, text) => decodeURIComponent(text)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
};
