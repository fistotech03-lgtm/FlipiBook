import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { suggestCategories } from '../utils/categorySuggestions';

/** Category text field that suggests existing categories while typing. */
export default function CategoryInput({ value, categories, onChange, onBack }) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const listRef = useRef(null);
  const suggestions = suggestCategories(categories, value);
  const isOpen = open && suggestions.length > 0;

  useEffect(() => {
    listRef.current?.children[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const close = () => {
    setOpen(false);
    setActiveIndex(-1);
  };

  const pick = (category) => {
    onChange(category);
    close();
  };

  const handleKeyDown = (e) => {
    if (!isOpen) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((prev) =>
        prev < 0 && step < 0 ? suggestions.length - 1 : (prev + step + suggestions.length) % suggestions.length
      );
    } else if (e.key === 'Enter' && suggestions[activeIndex]) {
      e.preventDefault();
      pick(suggestions[activeIndex]);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  };

  return (
    <div className="relative flex items-center">
      <input
        type="text"
        autoFocus
        autoComplete="off"
        role="combobox"
        aria-label="Template category"
        aria-autocomplete="list"
        aria-expanded={isOpen}
        aria-controls="template-category-suggestions"
        aria-activedescendant={isOpen && activeIndex >= 0 ? `template-category-${activeIndex}` : undefined}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActiveIndex(-1);
        }}
        onKeyDown={handleKeyDown}
        onBlur={close}
        placeholder="Enter category..."
        className="w-full pl-[0.83vw] pr-[2vw] py-[0.42vw] rounded-[0.4vw] border border-gray-200 text-[0.8vw] text-gray-800 placeholder-gray-400 focus:outline-none focus:border-[#EB4B36] transition"
      />
      <button
        type="button"
        onClick={onBack}
        title="Back to categories"
        className="absolute right-[0.55vw] text-gray-400 hover:text-gray-700 cursor-pointer"
      >
        <X className="w-[0.85vw] h-[0.85vw]" />
      </button>

      {isOpen && (
        <div
          ref={listRef}
          id="template-category-suggestions"
          role="listbox"
          // Keeps the field focused, so a click or scroll in the list does not close it first
          onMouseDown={(e) => e.preventDefault()}
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-[60] bg-white rounded-[0.4vw] border border-gray-200 shadow-[0_10px_28px_rgba(17,24,39,0.12)] py-[0.28vw] max-h-[11vw] overflow-y-auto"
        >
          {suggestions.map((category, index) => (
            <div
              key={category}
              id={`template-category-${index}`}
              role="option"
              aria-selected={index === activeIndex}
              onClick={() => pick(category)}
              className={`px-[0.83vw] py-[0.42vw] text-[0.8vw] truncate cursor-pointer transition ${
                index === activeIndex ? 'bg-[#FEF2F2] text-[#EB4B36]' : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              {category}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
