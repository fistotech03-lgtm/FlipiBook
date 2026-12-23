import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { ChevronDown, Check, Search, X } from 'lucide-react';

/**
 * Unified Dropdown component for Frontend.
 * Supports `variant`: 'default' (forms/filters) or 'compact' (editor #E05638 + auto-flip).
 */
export default function Dropdown({
  options = [],
  value,
  onChange,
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
  searchable = false,
  searchPlaceholder = 'Search...',
  variant = 'default',
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const dropdownRef = useRef(null);
  const listRef = useRef(null);

  const isCompact = variant === 'compact' || variant === 'premium';

  useEffect(() => {
    if (!isOpen) setSearchQuery('');
  }, [isOpen]);

  useLayoutEffect(() => {
    if (!isOpen || !isCompact) return;
    const list = listRef.current;
    if (list) {
      const sel = list.querySelector('[data-selected="true"]');
      if (sel) list.scrollTop = sel.offsetTop - list.clientHeight / 2 + sel.offsetHeight / 2;
    }
  }, [isOpen, isCompact]);

  const computeOpenUp = () => {
    const el = dropdownRef.current;
    if (!el || !isCompact) return false;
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
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsOpen(false);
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
    if (isOpen && isCompact && dropdownRef.current && !openUp) {
      const timer = setTimeout(() => {
        dropdownRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [isOpen, isCompact, openUp]);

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
    normalizedOptions.find((opt) => opt.value === value) ||
    normalizedOptions.find((opt) => String(opt.value).toLowerCase() === String(value).toLowerCase()) ||
    null;

  const displayLabel = selectedOption ? selectedOption.label : (isCompact ? (value || placeholder) : placeholder);
  const isWidthClass = typeof width === 'string' && width.startsWith('w-');
  const styleWidth = !isWidthClass && width ? { width } : {};

  return (
    <div
      ref={dropdownRef}
      className={`relative select-none ${isWidthClass ? width : ''} ${className} ${
        isOpen ? (isCompact ? 'z-[105]' : 'z-[1001]') : (isCompact ? '' : 'z-10')
      }`}
      style={styleWidth}
    >
      {label && (
        <label className="block text-[11px] sm:text-[clamp(10px,0.7vw,12px)] font-semibold text-stone-700 uppercase tracking-wide mb-1.5">
          {label} {required && <span className="text-[#ec5137]">*</span>}
        </label>
      )}

      <button
        type="button"
        disabled={disabled}
        onClick={(e) => {
          if (isCompact) e.stopPropagation();
          if (disabled) return;
          if (!isOpen) setOpenUp(computeOpenUp());
          setIsOpen(!isOpen);
        }}
        className={`w-full flex items-center justify-between bg-white transition-all text-left cursor-pointer ${
          isCompact
            ? 'h-[2.4vw] min-h-[32px] px-[0.65vw] rounded-[0.45vw] text-[0.78vw] font-semibold shadow-2xs select-none'
            : 'px-3.5 py-2.5 sm:px-[clamp(12px,0.9vw,16px)] sm:py-[clamp(8px,0.55vh,12px)] rounded-xl sm:rounded-[clamp(8px,0.6vw,12px)] border'
        } ${
          disabled
            ? 'opacity-50 cursor-not-allowed bg-stone-100 border-stone-200'
            : isOpen
            ? isCompact
              ? 'border-2 border-[#E05638] shadow-xs'
              : 'border-[#ec5137] ring-2 ring-[#ec5137]/15 shadow-xs'
            : isCompact
            ? 'border border-gray-200 hover:border-gray-300'
            : 'border-stone-300 hover:border-stone-400 shadow-2xs'
        } ${buttonClassName}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {selectedOption?.icon && <span className="shrink-0 text-stone-500">{selectedOption.icon}</span>}
          <span
            className={`truncate ${
              isCompact
                ? 'font-semibold text-gray-800 text-left'
                : `text-xs sm:text-[clamp(12px,0.82vw,14px)] font-medium ${selectedOption ? 'text-stone-900' : 'text-stone-400'}`
            }`}
            style={isFont && value ? { fontFamily: `'${value}', sans-serif` } : {}}
          >
            {displayLabel}
          </span>
        </div>

        <ChevronDown
          className={`${
            isCompact
              ? `w-[0.9vw] h-[0.9vw] min-w-[14px] min-h-[14px] text-gray-500 flex-shrink-0 ml-[0.3vw] ${isOpen ? 'rotate-180 text-[#E05638]' : ''}`
              : `w-4 h-4 sm:w-[clamp(14px,0.9vw,16px)] sm:h-[clamp(14px,0.9vw,16px)] text-stone-400 shrink-0 ml-2 ${isOpen ? 'rotate-180 text-[#ec5137]' : ''}`
          } transition-transform duration-200`}
        />
      </button>

      {isOpen && (
        <div
          className={`absolute ${openUp ? 'bottom-full mb-[0.35vw]' : isCompact ? 'top-full mt-[0.35vw]' : 'top-full mt-1.5'} ${
            align === 'right' ? 'right-0' : 'left-0'
          } ${menuWidth === 'w-full' ? 'w-full' : ''} bg-white ${
            isCompact
              ? 'left-0 right-0 border border-gray-100 rounded-[0.55vw] shadow-xl overflow-hidden z-[110] flex flex-col py-[0.3vw] max-h-[14vw] overflow-y-auto custom-scrollbar'
              : 'rounded-xl sm:rounded-[clamp(8px,0.6vw,12px)] shadow-xl border border-stone-200/90 z-[9999] overflow-hidden py-1.5'
          } animate-in fade-in zoom-in-95 duration-150 ${menuClassName}`}
          style={
            menuWidth !== 'w-full'
              ? { width: menuWidth, ...(align === 'right' ? { right: 0, left: 'auto', minWidth: '100%' } : {}) }
              : align === 'right'
              ? { right: 0, left: 'auto', minWidth: '100%' }
              : {}
          }
          role="listbox"
        >
          <div ref={listRef} className={isCompact ? 'max-h-[14vw] overflow-y-auto custom-scrollbar relative' : 'max-h-[clamp(180px,18vw,280px)] overflow-y-auto px-1 space-y-0.5 custom-scrollbar'}>
            {searchable && (
              <div className="sticky top-0 z-10 bg-white px-[0.45vw] py-[0.35vw] border-b border-gray-100">
                <div className="flex items-center gap-[0.35vw] h-[1.9vw] px-[0.5vw] rounded-[0.35vw] bg-gray-50 border border-gray-200 focus-within:border-[#E05638] focus-within:bg-white transition-colors">
                  <Search className="w-[0.8vw] h-[0.8vw] min-w-[12px] min-h-[12px] text-gray-400 shrink-0" />
                  <input
                    type="text"
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => e.stopPropagation()}
                    placeholder={searchPlaceholder}
                    spellCheck={false}
                    autoComplete="off"
                    className="flex-1 min-w-0 text-[0.74vw] text-gray-800 bg-transparent outline-none placeholder:text-gray-400"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setSearchQuery('')}
                      className="text-gray-400 hover:text-gray-700 cursor-pointer shrink-0"
                    >
                      <X className="w-[0.75vw] h-[0.75vw]" />
                    </button>
                  )}
                </div>
              </div>
            )}
            {(() => {
              const filtered = searchable && searchQuery.trim()
                ? normalizedOptions.filter((opt) =>
                    String(opt.label).toLowerCase().includes(searchQuery.trim().toLowerCase())
                  )
                : normalizedOptions;
              if (filtered.length === 0) {
                return <div className="px-3 py-2 text-xs text-stone-400 text-center">No options available</div>;
              }
              return filtered.map((opt) => {
                const isSelected = isCompact
                  ? (String(opt.value).toLowerCase() === String(value).toLowerCase() || String(opt.value) === String(value))
                  : opt.value === value;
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
                        setIsOpen(false);
                      }
                    }}
                    className={`w-full text-left flex items-center justify-between transition-colors cursor-pointer ${
                      isCompact
                        ? `px-[0.85vw] py-[0.45vw] text-[0.78vw] font-semibold group ${
                            isSelected ? 'text-[#E05638] bg-[#FFF2EE]' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
                          }`
                        : `px-3 py-2 sm:px-[clamp(10px,0.75vw,14px)] sm:py-[clamp(6px,0.45vh,10px)] rounded-lg text-xs sm:text-[clamp(12px,0.82vw,14px)] font-medium ${
                            opt.disabled
                              ? 'opacity-40 cursor-not-allowed'
                              : isSelected
                              ? 'bg-[#ec5137]/10 text-[#ec5137] font-semibold'
                              : 'text-stone-700 hover:bg-stone-100'
                          }`
                    } ${itemClassName}`}
                    style={isFont ? { fontFamily: `'${opt.value}', sans-serif` } : {}}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {opt.icon && <span className="shrink-0">{opt.icon}</span>}
                      <div className="min-w-0">
                        <div className="truncate">{opt.label}</div>
                        {opt.description && <div className="text-[10px] text-stone-400 truncate">{opt.description}</div>}
                      </div>
                    </div>
                    {isSelected && !hideCheck && (
                      <Check
                        className={
                          isCompact
                            ? 'w-[0.85vw] h-[0.85vw] min-w-[13px] min-h-[13px] text-[#E05638] flex-shrink-0 ml-[0.4vw]'
                            : 'w-4 h-4 text-[#ec5137] shrink-0 ml-2'
                        }
                        strokeWidth={isCompact ? 2.5 : 2}
                      />
                    )}
                  </button>
                );
              });
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
