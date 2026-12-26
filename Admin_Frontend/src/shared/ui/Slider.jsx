import React from 'react';

/**
 * Shared Range Slider component for Admin_Frontend.
 * Preserves compatibility with both `onChange(val, e)` and `onChange(e, val)` callers.
 */
export default function Slider({
  value = 0,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  disabled = false,
  className = '',
  style = {},
  onPointerUp,
  ...rest
}) {
  const numVal = parseFloat(value) || 0;
  const pct = Math.max(0, Math.min(100, ((numVal - min) / (max - min || 1)) * 100));

  return (
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={numVal}
      disabled={disabled}
      onPointerUp={onPointerUp}
      onChange={(e) => {
        if (!onChange) return;
        const rawVal = e.target.value;
        const parsed = step && step.toString().includes('.') ? parseFloat(rawVal) : Number(rawVal);
        try {
          const fnStr = typeof onChange === 'function' ? onChange.toString() : '';
          if (fnStr.includes('.target')) {
            onChange(e, parsed);
            return;
          }
        } catch (_) {}
        onChange(parsed, e);
      }}
      className={`element-slider-input w-full h-[0.25vw] min-h-[3.5px] appearance-none cursor-pointer rounded-full outline-none disabled:cursor-not-allowed [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-[0.75vw] [&::-webkit-slider-thumb]:min-w-[12px] [&::-webkit-slider-thumb]:h-[0.75vw] [&::-webkit-slider-thumb]:min-h-[12px] [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-[#E05638] [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:shadow-md [&::-moz-range-thumb]:w-[0.75vw] [&::-moz-range-thumb]:min-w-[12px] [&::-moz-range-thumb]:h-[0.75vw] [&::-moz-range-thumb]:min-h-[12px] [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-[#E05638] [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:shadow-md ${className}`}
      style={{
        background: disabled
          ? '#e5e7eb'
          : `linear-gradient(to right, #E05638 0%, #E05638 ${pct}%, #E5E7EB ${pct}%, #E5E7EB 100%)`,
        ...style,
      }}
      {...rest}
    />
  );
}
