import React from 'react';

/**
 * Shared ToggleSwitch component for Admin_Frontend.
 */
export default function ToggleSwitch({
  checked,
  enabled,
  onChange,
  disabled = false,
  title = '',
  className = '',
  activeColor = '#4D47FF',
}) {
  const isChecked = checked !== undefined ? Boolean(checked) : Boolean(enabled);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isChecked}
      title={title}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled && onChange) onChange(!isChecked);
      }}
      className={`relative inline-flex items-center w-[2.2vw] h-[1.2vw] min-w-[34px] min-h-[19px] p-[2px] rounded-full transition-colors duration-200 cursor-pointer select-none ${
        disabled ? 'opacity-40 cursor-not-allowed' : ''
      } ${isChecked ? '' : 'bg-gray-200 hover:bg-gray-300'} ${className}`}
      style={{ backgroundColor: isChecked ? activeColor : undefined }}
    >
      <span
        className={`inline-block w-[0.9vw] h-[0.9vw] min-w-[15px] min-h-[15px] rounded-full bg-white shadow-xs transform transition-transform duration-200 ease-in-out ${
          isChecked ? 'translate-x-full' : 'translate-x-0'
        }`}
      />
    </button>
  );
}
