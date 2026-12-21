import React, { forwardRef } from 'react';

/**
 * Shared InputField component for Admin_Frontend.
 * Supports optional label, error message, left/right slots, select-all on focus,
 * and Up/Down arrow key stepping for numeric inputs.
 */
const InputField = forwardRef(function InputField(
  {
    label,
    required = false,
    error,
    helperText,
    leftIcon,
    rightSlot,
    selectAllOnFocus = false,
    arrowStep = 0,
    min,
    max,
    value,
    onChange,
    onFocus,
    onKeyDown,
    containerClassName = '',
    labelClassName = '',
    wrapperClassName = '',
    className = '',
    ...rest
  },
  ref
) {
  const handleFocus = (e) => {
    if (selectAllOnFocus) {
      requestAnimationFrame(() => e.target?.select?.());
    }
    onFocus?.(e);
  };

  const handleKeyDown = (e) => {
    if (arrowStep > 0 && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      const step = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? arrowStep * 10 : arrowStep);
      const parsed = parseFloat(value);
      const base = Number.isFinite(parsed) ? parsed : (typeof min === 'number' ? min : 0);
      let next = base + step;
      if (typeof min === 'number') next = Math.max(min, next);
      if (typeof max === 'number') next = Math.min(max, next);
      const target = { value: String(next), name: rest.name, id: rest.id };
      onChange?.({
        target,
        currentTarget: target,
        preventDefault: () => {},
        stopPropagation: () => {},
      });
    }
    onKeyDown?.(e);
  };

  return (
    <div className={`w-full ${containerClassName}`}>
      {label && (
        <label className={`block text-[0.75vw] font-semibold text-gray-800 mb-[0.35vw] ${labelClassName}`}>
          {label} {required && <span className="text-[#ea543a]">*</span>}
        </label>
      )}
      <div
        className={`flex items-center gap-[0.45vw] bg-white border rounded-[0.45vw] px-[0.75vw] py-[0.45vw] transition-colors ${
          error
            ? 'border-red-500 focus-within:border-red-600'
            : 'border-gray-200 hover:border-gray-300 focus-within:border-[#4D47FF]'
        } ${wrapperClassName}`}
      >
        {leftIcon && <span className="shrink-0 text-gray-400">{leftIcon}</span>}
        <input
          ref={ref}
          value={value}
          onChange={onChange}
          onFocus={handleFocus}
          onKeyDown={handleKeyDown}
          min={min}
          max={max}
          className={`w-full bg-transparent text-[0.8vw] font-medium text-gray-800 placeholder:text-gray-400 outline-none ${className}`}
          {...rest}
        />
        {rightSlot && <span className="shrink-0">{rightSlot}</span>}
      </div>
      {error && <p className="text-[0.65vw] text-red-500 font-medium mt-[0.25vw]">{error}</p>}
      {!error && helperText && <p className="text-[0.65vw] text-gray-400 mt-[0.25vw]">{helperText}</p>}
    </div>
  );
});

export default InputField;
