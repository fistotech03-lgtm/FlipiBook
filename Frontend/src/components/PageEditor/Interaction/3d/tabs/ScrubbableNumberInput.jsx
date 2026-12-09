import React, { useState, useEffect } from 'react';

const ScrubbableNumberInput = ({
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  suffix = '',
  decimals = 0,
  disabled = false,
  className = '',
}) => {
  const [draft, setDraft] = useState(
    decimals > 0 ? Number(value ?? 0).toFixed(decimals) : String(Math.round(Number(value ?? 0)))
  );
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setDraft(
        decimals > 0 ? Number(value ?? 0).toFixed(decimals) : String(Math.round(Number(value ?? 0)))
      );
    }
  }, [value, decimals, isFocused]);

  const clampAndRound = (num) => {
    const clamped = Math.min(max, Math.max(min, num));
    const factor = Math.pow(10, decimals);
    return Math.round(clamped * factor) / factor;
  };

  const commitDraft = (raw) => {
    const parsed = parseFloat(raw);
    if (Number.isNaN(parsed)) {
      setDraft(
        decimals > 0 ? Number(value ?? 0).toFixed(decimals) : String(Math.round(Number(value ?? 0)))
      );
      return;
    }
    const finalVal = clampAndRound(parsed);
    onChange(finalVal);
    setDraft(decimals > 0 ? finalVal.toFixed(decimals) : String(finalVal));
  };

  const handleMouseDown = (e) => {
    if (disabled) return;
    if (e.target.tagName !== 'INPUT') {
      e.preventDefault();
    }
    const startX = e.clientX;
    const startVal = Number(value ?? 0) || 0;
    let hasDragged = false;

    const onMouseMove = (moveEvent) => {
      const dx = moveEvent.clientX - startX;
      if (Math.abs(dx) > 2) {
        hasDragged = true;
        if (document.activeElement?.tagName === 'INPUT') {
          document.activeElement.blur();
        }
      }
      if (hasDragged) {
        const delta = Math.round(dx / 2) * step;
        const nextVal = clampAndRound(startVal + delta);
        onChange(nextVal);
      }
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  return (
    <div
      onMouseDown={handleMouseDown}
      title={disabled ? undefined : 'Drag horizontally to adjust, or click to type'}
      className={`min-w-[3.2vw] h-[1.8vw] border border-gray-200 rounded-[0.35vw] flex items-center justify-center px-[0.35vw] text-[0.74vw] font-medium bg-white transition-colors ${
        disabled
          ? 'text-gray-400 cursor-not-allowed'
          : 'text-gray-700 cursor-ew-resize focus-within:border-[#EC5137] select-none'
      } ${className}`}
    >
      <input
        type="text"
        inputMode="decimal"
        disabled={disabled}
        value={draft}
        onFocus={(e) => {
          setIsFocused(true);
          e.target.select();
        }}
        onChange={(e) => {
          const val = e.target.value;
          setDraft(val);
          const parsed = parseFloat(val);
          if (!Number.isNaN(parsed)) {
            onChange(clampAndRound(parsed));
          }
        }}
        onBlur={() => {
          setIsFocused(false);
          commitDraft(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.target.blur();
          }
        }}
        className={`w-[2.2vw] text-center bg-transparent outline-none ${
          disabled ? 'text-gray-400 cursor-not-allowed' : 'text-gray-700'
        }`}
      />
      {suffix && <span className={disabled ? 'text-gray-400' : 'text-gray-500'}>{suffix}</span>}
    </div>
  );
};

export default ScrubbableNumberInput;

