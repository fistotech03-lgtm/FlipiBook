import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { ChevronDown, Check } from 'lucide-react';

/**
 * Unified Dropdown component for Admin_Frontend.
 * Supports `variant`: 'admin' (indigo), 'compact' / 'premium' (editor #E05638 + auto-flip), or 'default'.
 */
export default function Dropdown({
  options = [],
  value,
  onChange,
  onOpenChange,
  placeholder = 'Select option...',
  label,
  required = false,
  width = 'w-full',
  menuWidth = 'w-full',
  className = '',
  buttonClassName = '',
  menuClassName = '',
  itemClassName = '',
  align = 'left',
  disabled = false,
  isFont = false,
  hideCheck = false,
  variant = 'admin',
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const dropdownRef = useRef(null);
  const listRef = useRef(null);

  const isCompact = variant === 'compact' || variant === 'premium';

  useLayoutEffect(() => {
    if (!isOpen || !isCompact) return;
    const list = listRef.current;
    if (list) {
      const sel = list.querySelector('[data-selected="true"]');
      if (sel) list.scrollTop = sel.offsetTop - list.clientHeight / 2 + sel.offsetHeight / 2;
    }
  }, [isOpen, isCompact]);

  const setOpenState = (next) => {
    setIsOpen(next);
    onOpenChange?.(next);
  };

  const computeOpenUp = () => {
    const el = dropdownRef.current;
    if (!el || variant !== 'compact') return false;
    const rect = el.getBoundingClientRect();
    let boundTop = 0;
    let boundBottom = window.innerHeight;
    let node = el.parentElement;
    let scroller = null;
    while (node && node !== document.body) {
      const oy = getComputedStyle(node).overflowY;
      if (oy === 'auto' || oy === 'scroll' || oy === 'hidden') {
        const r = node.getBoundingClientRect();
        boundTop = Math.max(boundTop, r.top);
        boundBottom = Math.min(boundBottom, r.bottom);
        scroller = node;
        break;
      }
      node = node.parentElement;
    }
    const scrollRoom = scroller ? scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight : 0;
    const menuH = Math.min(window.innerWidth * 0.14, options.length * Math.max(window.innerWidth * 0.024, 28) + 12);
    const spaceBelow = boundBottom - rect.bottom + Math.max(0, scrollRoom);
    const spaceAbove = rect.top - boundTop;
    return spaceBelow < menuH + 8 && spaceAbove > spaceBelow;
  };

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setOpenState(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setOpenState(false);
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && variant === 'compact' && dropdownRef.current && !openUp) {
      const timer = setTimeout(() => {
        dropdownRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [isOpen, variant, openUp]);

  const normalizedOptions = options.map((opt) => {
    if (typeof opt === 'string' || typeof opt === 'number') {
      return { value: opt, label: String(opt) };
    }
    return {
      ...opt,
      label: opt.label !== undefined ? opt.label : (opt.name || opt.value),
      value: opt.value !== undefined ? opt.value : opt.label,
    };
  });

  const selectedOption =
    normalizedOptions.find((opt) => String(opt.value) === String(value)) ||
    normalizedOptions.find((opt) => String(opt.value).toLowerCase() === String(value).toLowerCase()) ||
    null;

  const displayLabel = selectedOption ? selectedOption.label : (value || placeholder);
  const isWidthClass = typeof width === 'string' && width.startsWith('w-');
  const styleWidth = !isWidthClass && width ? { width } : {};

  return (
    <div
      ref={dropdownRef}
      className={`relative select-none ${isWidthClass ? width : ''} ${className} ${isOpen ? (isCompact ? 'z-[105]' : 'z-[1001]') : ''}`}
      style={styleWidth}
    >
      {label && (
        <label className="block text-[0.72vw] font-semibold text-gray-700 uppercase tracking-wide mb-[0.35vw]">
          {label} {required && <span className="text-[#ea543a]">*</span>}
        </label>
      )}

      <button
        type="button"
        disabled={disabled}
        onClick={(e) => {
          if (isCompact) e.stopPropagation();
          if (disabled) return;
          if (!isOpen) setOpenUp(computeOpenUp());
          setOpenState(!isOpen);
        }}
        className={`w-full ${isCompact ? 'h-[2.4vw] min-h-[32px] px-[0.65vw] rounded-[0.45vw] text-[0.78vw] font-semibold' : 'h-[2.35vw] min-h-[38px] px-[0.9vw] py-[0.45vw] rounded-[0.55vw] text-[0.82vw] font-medium'} bg-white flex items-center justify-between transition-all duration-150 cursor-pointer shadow-2xs ${
          disabled ? 'opacity-50 cursor-not-allowed' : ''
        } ${
          isOpen
            ? isCompact
              ? 'border-2 border-[#E05638] shadow-xs'
              : 'border-2 border-indigo-600 ring-2 ring-indigo-50 shadow-xs'
            : 'border border-gray-200 hover:border-gray-300'
        } ${buttonClassName}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        <div className="flex items-center gap-[0.4vw] min-w-0 flex-1">
          {selectedOption?.icon && <span className="shrink-0 text-gray-500">{selectedOption.icon}</span>}
          <span
            className={`truncate text-left flex-1 ${
              isCompact ? 'font-semibold text-gray-800' : (value ? 'text-[#1e293b]' : 'text-gray-400')
            }`}
            style={isFont && value ? { fontFamily: `'${value}', sans-serif` } : {}}
          >
            {displayLabel}
          </span>
        </div>
        <ChevronDown
          className={`w-[0.9vw] h-[0.9vw] min-w-[14px] min-h-[14px] text-gray-500 transition-transform duration-200 ml-[0.4vw] shrink-0 ${
            isOpen ? (isCompact ? 'rotate-180 text-[#E05638]' : 'rotate-180 text-indigo-600') : ''
          }`}
          strokeWidth={2}
        />
      </button>

      {isOpen && (
        <div
          className={`absolute ${openUp ? 'bottom-full mb-[0.35vw]' : 'top-full mt-[0.35vw]'} ${
            align === 'right' ? 'right-0' : 'left-0'
          } ${menuWidth === 'w-full' ? 'w-full' : ''} bg-white ${
            isCompact ? 'rounded-[0.55vw] border border-gray-100 z-[110]' : 'rounded-[0.7vw] border border-gray-100/90 z-[9999]'
          } shadow-xl overflow-hidden py-[0.35vw] animate-in fade-in zoom-in-95 duration-150 ${menuClassName}`}
          style={
            menuWidth !== 'w-full'
              ? { width: menuWidth, ...(align === 'right' ? { right: 0, left: 'auto', minWidth: '100%' } : {}) }
              : align === 'right'
              ? { right: 0, left: 'auto', minWidth: '100%' }
              : {}
          }
          role="listbox"
        >
          <div ref={listRef} className="max-h-[14vw] overflow-y-auto custom-scrollbar relative">
            {normalizedOptions.length === 0 ? (
              <div className="px-[1vw] py-[0.6vw] text-[0.78vw] text-gray-400 text-center">
                No options available
              </div>
            ) : (
              normalizedOptions.map((opt) => {
                const isSelected =
                  String(opt.value) === String(value) ||
                  String(opt.value).toLowerCase() === String(value).toLowerCase();
                return (
                  <button
                    key={String(opt.value)}
                    type="button"
                    data-selected={isSelected ? 'true' : undefined}
                    disabled={opt.disabled}
                    onClick={(e) => {
                      if (isCompact) e.stopPropagation();
                      if (!opt.disabled) {
                        onChange?.(opt.value, opt);
                        setOpenState(false);
                      }
                    }}
                    className={`w-full text-left ${
                      isCompact ? 'px-[0.85vw] py-[0.45vw] text-[0.78vw] font-semibold' : 'px-[1vw] py-[0.52vw] text-[0.82vw] font-medium'
                    } flex items-center justify-between transition-colors cursor-pointer ${
                      opt.disabled
                        ? 'opacity-40 cursor-not-allowed'
                        : isSelected
                        ? isCompact
                          ? 'text-[#E05638] bg-[#FFF2EE] font-semibold'
                          : 'text-black bg-gray-50/90 font-semibold'
                        : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
                    } ${itemClassName}`}
                    style={isFont ? { fontFamily: `'${opt.value}', sans-serif` } : {}}
                  >
                    <span className="truncate">{opt.label}</span>
                    {isSelected && !hideCheck && (
                      <Check
                        className={`w-[0.85vw] h-[0.85vw] shrink-0 ml-[0.4vw] ${isCompact ? 'text-[#E05638]' : 'text-black'}`}
                        strokeWidth={isCompact ? 2.5 : 2.2}
                      />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
