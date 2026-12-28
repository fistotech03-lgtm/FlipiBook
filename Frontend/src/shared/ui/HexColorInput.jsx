import React, { forwardRef, useEffect, useRef, useState } from 'react';

/**
 * HexColorInput — drop-in replacement for a hex colour <input type="text">.
 *
 * Behaviour (same everywhere in the app):
 * - "#" is always shown automatically; the user never needs to type it.
 * - Any "#" typed or pasted (start, middle or end, e.g. "FF00AA#") is removed,
 *   as are non-hex characters and whitespace. Max 6 hex digits.
 * - The parent `onChange` is only called with a complete, valid colour, so the
 *   app state never holds a broken code while the user is typing.
 * - Enter / blur: a valid 3-digit code is expanded (#ABC -> #AABBCC) and applied;
 *   anything invalid or incomplete reverts to the last applied colour.
 * - Escape: reverts to the last applied colour.
 *
 * `onChange` receives an event-like object ({ target: { value } }) so existing
 * `(e) => set(e.target.value)` handlers keep working.
 *
 * Props:
 * - withHash (default true): show + emit "#". Set false where the "#" is drawn
 *   outside the input and the handler adds it itself (`#${e.target.value}`).
 * - allowEmpty (default false): clearing the field and pressing Enter / blurring
 *   emits "" (handlers map that to 'none' / transparent) instead of reverting.
 */

const HEX6 = /^[0-9A-F]{6}$/;
const HEX3 = /^[0-9A-F]{3}$/;

export const sanitizeHex = (raw) =>
  String(raw ?? '')
    .toUpperCase()
    .replace(/[^0-9A-F]/g, '')
    .slice(0, 6);

export const toValidHex = (raw) => {
  const clean = sanitizeHex(raw);
  if (HEX6.test(clean)) return clean;
  if (HEX3.test(clean)) return clean.split('').map((c) => c + c).join('');
  return null;
};

const formatDisplay = (value, withHash) => {
  const str = String(value ?? '').trim();
  const valid = toValidHex(str.replace(/^#/, ''));
  // Valid colour -> canonical; special words (NONE, transparent, gradients) -> as-is
  if (valid && /^#?[0-9A-Fa-f]{3}([0-9A-Fa-f]{3})?$/.test(str)) {
    return withHash ? `#${valid}` : valid;
  }
  if (!str || str === '#') return withHash ? '#' : '';
  if (/^transparent$/i.test(str)) return 'NONE';
  return str;
};

const HexColorInput = forwardRef(function HexColorInput(
  { value, onChange, onBlur, onKeyDown, onFocus, withHash = true, allowEmpty = false, maxLength: _ignored, ...rest },
  ref
) {
  const [draft, setDraft] = useState(() => formatDisplay(value, withHash));
  const focusedRef = useRef(false);
  const skipCommitRef = useRef(false);

  // Keep in sync with outside changes (picker, eyedropper, undo...) unless the user is typing
  useEffect(() => {
    if (!focusedRef.current) setDraft(formatDisplay(value, withHash));
  }, [value, withHash]);

  const emit = (hex, srcEvent) => {
    const out = hex === '' ? '' : withHash ? `#${hex}` : hex;
    const target = { value: out, name: rest.name, id: rest.id };
    onChange?.({
      target,
      currentTarget: target,
      nativeEvent: srcEvent?.nativeEvent,
      preventDefault: () => {},
      stopPropagation: () => {},
      persist: () => {},
    });
  };

  const lastAppliedHex = () => toValidHex(String(value ?? '').replace(/^#/, ''));

  const revert = () => setDraft(formatDisplay(value, withHash));

  const commit = (e) => {
    const valid = toValidHex(draft);
    if (allowEmpty && sanitizeHex(draft) === '') {
      setDraft(withHash ? '#' : '');
      if (lastAppliedHex()) emit('', e);
    } else if (valid) {
      setDraft(withHash ? `#${valid}` : valid);
      if (valid !== lastAppliedHex()) emit(valid, e);
    } else {
      revert();
    }
  };

  const handleChange = (e) => {
    const clean = sanitizeHex(e.target.value);
    setDraft(withHash ? `#${clean}` : clean);
    if (HEX6.test(clean) && clean !== lastAppliedHex()) emit(clean, e);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.currentTarget.blur(); // blur commits (or reverts)
    } else if (e.key === 'Escape') {
      skipCommitRef.current = true;
      revert();
      e.currentTarget.blur();
    }
    onKeyDown?.(e);
  };

  const handleFocus = (e) => {
    focusedRef.current = true;
    // Words like NONE / transparent: start from an empty "#" so typing is clean
    if (!/^#?[0-9A-F]*$/.test(draft)) setDraft(withHash ? '#' : '');
    onFocus?.(e);
  };

  const handleBlur = (e) => {
    focusedRef.current = false;
    if (skipCommitRef.current) skipCommitRef.current = false;
    else commit(e);
    onBlur?.(e);
  };

  return (
    <input
      ref={ref}
      type="text"
      spellCheck={false}
      autoComplete="off"
      {...rest}
      value={draft}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      onFocus={handleFocus}
      onBlur={handleBlur}
    />
  );
});

export default HexColorInput;
