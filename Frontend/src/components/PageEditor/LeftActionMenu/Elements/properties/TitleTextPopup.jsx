/**
 * TitleTextPopup.jsx
 * Font settings of a title line, with the same controls as the Text Properties panel.
 * A title line is always a single line, so there is no line height, justify or list here.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Icon } from '@iconify/react';
import { AlignCenter, AlignLeft, AlignRight, Bold, Check, ChevronDown, Search, X } from 'lucide-react';
import { handleScrubHelper } from '@shared/utils/scrubValue';
import { FONT_FAMILIES, getFontWeights, loadFont } from '../../../../../config/fonts';

const FONT_SIZES = [6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 21, 24, 28, 32, 36, 42, 48, 56, 64];
const WEIGHTS = [
  ['Thin', 100], ['Light', 300], ['Regular', 400], ['Medium', 500],
  ['Semi Bold', 600], ['Bold', 700], ['Extra Bold', 800], ['Black', 900]
];
const ALIGNS = [['left', AlignLeft, 'Align Left'], ['center', AlignCenter, 'Align Center'], ['right', AlignRight, 'Align Right']];
const CASES = [['none', 'aA', 'Default'], ['capitalize', 'Aa', 'Capitalize'], ['uppercase', 'AA', 'Uppercase'], ['lowercase', 'aa', 'Lowercase']];

const FIELD = 'h-[2.1vw] flex items-center justify-between border border-gray-300 rounded-[0.45vw] bg-white hover:border-gray-400 focus-within:border-gray-400 shadow-2xs transition-colors';
const LIST = 'absolute top-full mt-[0.35vw] bg-white border border-gray-200 rounded-[0.5vw] shadow-xl overflow-y-auto z-[100] [&::-webkit-scrollbar]:w-[0.25vw] [&::-webkit-scrollbar-thumb]:bg-gray-200 [&::-webkit-scrollbar-thumb]:rounded-full animate-in fade-in zoom-in-95 duration-150';
const itemClass = (active) => `cursor-pointer text-[0.8vw] flex items-center justify-between transition-colors ${active ? 'bg-gray-50 font-semibold text-[#4D47FF]' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`;
const toolClass = (active) => `w-[2.1vw] h-[2.1vw] rounded-[0.38vw] flex items-center justify-center font-semibold text-[0.85vw] transition-colors cursor-pointer ${active ? 'bg-indigo-50 text-[#4D47FF]' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`;

const normalize = (name) => name.toLowerCase().replace(/[_\s-]+/g, '');
const fontLabel = (name) => (name === 'Designer_Signature' ? 'Designer Signature' : name);
const parseNumber = (raw) => (/^-?\d*\.?\d+$/.test(String(raw).trim()) ? parseFloat(raw) : null);

/** Number field that keeps what is typed until it is a complete number. */
const NumberInput = ({ value, min, max, onCommit, onFocus, onEnter, ...rest }) => {
  const [draft, setDraft] = useState(null);
  const commit = (raw) => {
    const n = parseNumber(raw);
    if (n === null) return;
    const next = Math.round(Math.min(max, Math.max(min, n)) * 10) / 10;
    if (next !== value) onCommit(next);
  };
  return (
    <input
      type="text"
      inputMode="decimal"
      value={draft ?? value}
      onChange={(e) => { if (/^-?\d*\.?\d*$/.test(e.target.value)) setDraft(e.target.value); }}
      onFocus={(e) => { e.target.select(); onFocus?.(); }}
      onBlur={() => { if (draft !== null) commit(draft); setDraft(null); }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          onEnter?.();
          e.target.blur();
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const step = (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1);
          setDraft(null);
          commit((parseNumber(draft ?? value) ?? value) + step);
        }
      }}
      className="w-full min-w-0 bg-transparent outline-none text-[0.8vw] text-gray-800 font-medium"
      {...rest}
    />
  );
};

const ToolButton = ({ title, open, onToggle, icon, children }) => (
  <div className="relative flex-1">
    <button
      type="button"
      onClick={onToggle}
      className={`w-full h-[2.1vw] rounded-[0.45vw] border flex items-center justify-center transition-colors cursor-pointer shadow-2xs ${open ? 'bg-gray-100 text-[#4D47FF] border-[#4D47FF]/50' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50 hover:border-gray-400'}`}
      title={title}
    >
      {icon}
    </button>
    {open && children}
  </div>
);

/**
 * `value`: { fontFamily, fontSize (pt), fontWeight, letterSpacing (px), textAlign, fontStyle, textDecoration, textTransform }
 * `onUpdate(patch)` saves; `onPreview(patch)` only shows it on the page until `onPreview(null)`.
 */
const TitleTextPopup = ({ value, onUpdate, onPreview, onClose }) => {
  const [open, setOpen] = useState(null); // 'family' | 'size' | 'weight' | 'align' | 'style' | 'case'
  const [search, setSearch] = useState('');
  const { fontFamily, fontSize, fontWeight, letterSpacing, textAlign, fontStyle, textDecoration, textTransform } = value;

  const fonts = useMemo(() => {
    const q = normalize(search.trim());
    if (!q) return FONT_FAMILIES;
    const hits = FONT_FAMILIES.filter((f) => normalize(f).includes(q));
    return [...hits.filter((f) => normalize(f).startsWith(q)), ...hits.filter((f) => !normalize(f).startsWith(q))];
  }, [search]);

  const weights = useMemo(() => {
    const has = getFontWeights(fontFamily);
    return has ? WEIGHTS.filter(([name, n]) => has.includes(n) || name === fontWeight) : WEIGHTS;
  }, [fontFamily, fontWeight]);

  useEffect(() => {
    if (open === 'family') fonts.slice(0, 15).forEach((f) => loadFont(f));
  }, [open, fonts]);

  const close = () => { onPreview(null); setOpen(null); setSearch(''); };
  const toggle = (name) => (open === name ? close() : setOpen(name));
  const pick = (patch) => { onUpdate(patch); close(); };
  const isBold = ['Bold', 'Extra Bold', 'Black'].includes(fontWeight);
  const AlignIcon = (ALIGNS.find(([name]) => name === textAlign) || ALIGNS[1])[1];
  const toolPanel = 'absolute top-full left-0 mt-[0.35vw] z-[100] p-[0.35vw] bg-white border border-gray-200 rounded-[0.5vw] flex gap-[0.3vw] shadow-xl animate-in fade-in zoom-in-95 duration-150';

  return (
    <div className="w-full bg-white border border-gray-300 rounded-[0.6vw] p-[0.8vw] shadow-md flex flex-col gap-[0.6vw] animate-in fade-in zoom-in-95 duration-150 relative z-20">
      {open && <div className="fixed inset-0 z-[90]" onClick={close} />}

      <div className="flex items-center justify-between pb-[0.1vw]">
        <span className="text-[0.85vw] font-bold text-gray-900 tracking-tight">Text Property</span>
        <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-700 transition-colors p-[0.1vw] cursor-pointer">
          <X size="0.85vw" strokeWidth={2.2} />
        </button>
      </div>

      {/* Font family + size */}
      <div className="flex items-center gap-[0.6vw]">
        <div className="relative flex-[1.6] min-w-0">
          <button type="button" title="Font" onClick={() => toggle('family')} className={`w-full px-[0.7vw] cursor-pointer ${FIELD}`}>
            <span className="text-[0.8vw] font-medium text-gray-800 truncate" style={{ fontFamily: `'${fontFamily}', sans-serif` }}>{fontLabel(fontFamily)}</span>
            <ChevronDown size="0.8vw" className={`text-gray-400 flex-shrink-0 transition-transform ${open === 'family' ? 'rotate-180' : ''}`} />
          </button>
          {open === 'family' && (
            <div onMouseLeave={() => onPreview(null)} className={`${LIST} left-0 w-full min-w-[12vw] max-h-[18vw] p-[0.25vw] pt-0`}>
              <div className="sticky top-0 z-10 bg-white pt-[0.25vw] pb-[0.25vw]">
                <div className="flex items-center gap-[0.4vw] h-[1.9vw] px-[0.55vw] border border-gray-200 rounded-[0.4vw] bg-gray-50 focus-within:border-[#4D47FF] focus-within:bg-white transition-colors">
                  <Search size="0.8vw" className="text-gray-400 flex-shrink-0" />
                  <input
                    type="text"
                    autoFocus
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={(e) => {
                      e.stopPropagation(); // no editor shortcuts while typing
                      if (e.key === 'Enter' && fonts.length) pick({ fontFamily: fonts[0] });
                      else if (e.key === 'Escape') close();
                    }}
                    placeholder="Search fonts"
                    spellCheck={false}
                    autoComplete="off"
                    className="flex-1 min-w-0 text-[0.75vw] text-gray-800 bg-transparent outline-none placeholder:text-gray-400"
                  />
                </div>
              </div>
              {fonts.length === 0 && <div className="px-[0.75vw] py-[0.8vw] text-[0.75vw] text-gray-400 text-center">No fonts found</div>}
              {fonts.map((font) => (
                <div
                  key={font}
                  onMouseEnter={() => onPreview({ fontFamily: font })}
                  onClick={() => pick({ fontFamily: font })}
                  className={`px-[0.75vw] py-[0.38vw] ${itemClass(font === fontFamily)}`}
                  style={{ fontFamily: `'${font}', sans-serif` }}
                >
                  <span className="truncate">{fontLabel(font)}</span>
                  {font === fontFamily && <Check size="0.7vw" className="shrink-0" />}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="relative flex-1 min-w-0">
          <div className={`w-full px-[0.6vw] ${FIELD}`}>
            <NumberInput title="Font size" value={fontSize} min={1} max={64} onCommit={(n) => { onPreview(null); onUpdate({ fontSize: n }); }} onEnter={close} />
            <ChevronDown size="0.8vw" onClick={() => toggle('size')} className={`text-gray-400 cursor-pointer flex-shrink-0 transition-transform ${open === 'size' ? 'rotate-180' : ''}`} />
          </div>
          {open === 'size' && (
            <div onMouseLeave={() => onPreview(null)} className={`${LIST} right-0 w-full max-h-[14vw] py-[0.25vw]`}>
              {FONT_SIZES.map((size) => (
                <div key={size} onMouseEnter={() => onPreview({ fontSize: size })} onClick={() => pick({ fontSize: size })} className={`px-[0.75vw] py-[0.35vw] ${itemClass(size === fontSize)}`}>{size}</div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Weight + letter spacing */}
      <div className="flex items-center gap-[0.6vw]">
        <div className="relative flex-[1.6] min-w-0">
          <button type="button" title="Font weight" onClick={() => toggle('weight')} className={`w-full px-[0.6vw] cursor-pointer ${FIELD}`}>
            <span className="text-[0.8vw] truncate text-gray-800 font-medium">{fontWeight}</span>
            <ChevronDown size="0.8vw" className={`text-gray-400 flex-shrink-0 transition-transform ${open === 'weight' ? 'rotate-180' : ''}`} />
          </button>
          {open === 'weight' && (
            <div onMouseLeave={() => onPreview(null)} className={`${LIST} left-0 w-full max-h-[16vw] p-[0.25vw]`}>
              {weights.map(([name, n]) => (
                <div key={name} onMouseEnter={() => onPreview({ fontWeight: name })} onClick={() => pick({ fontWeight: name })} className={`px-[0.6vw] py-[0.4vw] rounded-[0.35vw] ${itemClass(name === fontWeight)}`} style={{ fontWeight: n }}>
                  <span className="truncate">{name}</span>
                  {name === fontWeight && <Check size="0.7vw" className="shrink-0" />}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={`flex-1 min-w-0 px-[0.55vw] ${FIELD}`}>
          <NumberInput title="Letter spacing" value={letterSpacing} min={-10} max={50} onCommit={(n) => onUpdate({ letterSpacing: n })} />
          <div
            className="flex items-center border-l border-gray-200 pl-[0.35vw] ml-[0.35vw] cursor-ew-resize text-gray-400 hover:text-gray-700 active:text-[#4D47FF]"
            onPointerDown={(e) => {
              e.preventDefault();
              handleScrubHelper(e, letterSpacing, (n) => onUpdate({ letterSpacing: n }), 10, { step: 0.5, precision: 1, min: -10, max: 50 });
            }}
            title="Drag horizontally to adjust letter spacing"
          >
            <Icon icon="solar:paragraph-spacing-bold" className="w-[1vw] h-[1vw] rotate-90 pointer-events-none" />
          </div>
        </div>
      </div>

      {/* Alignment, style, case */}
      <div className="flex items-center gap-[0.6vw]">
        <ToolButton title="Text Alignment" open={open === 'align'} onToggle={() => toggle('align')} icon={<AlignIcon size="0.95vw" strokeWidth={2.2} />}>
          <div className={toolPanel}>
            {ALIGNS.map(([name, AlignOption, title]) => (
              <button key={name} type="button" title={title} onClick={() => pick({ textAlign: name })} className={toolClass(textAlign === name)}><AlignOption size="0.9vw" /></button>
            ))}
          </div>
        </ToolButton>
        <ToolButton title="Text Styling" open={open === 'style'} onToggle={() => toggle('style')} icon={<Bold size="0.95vw" strokeWidth={2.2} />}>
          <div className={toolPanel}>
            <button type="button" title="Bold" onClick={() => onUpdate({ fontWeight: isBold ? 'Regular' : 'Bold' })} className={toolClass(isBold)}><span className="font-bold">B</span></button>
            <button type="button" title="Italic" onClick={() => onUpdate({ fontStyle: fontStyle === 'italic' ? 'normal' : 'italic' })} className={toolClass(fontStyle === 'italic')}><span className="italic">I</span></button>
            <button type="button" title="Underline" onClick={() => onUpdate({ textDecoration: textDecoration === 'underline' ? 'none' : 'underline' })} className={toolClass(textDecoration === 'underline')}><span className="underline">U</span></button>
            <button type="button" title="Strikethrough" onClick={() => onUpdate({ textDecoration: textDecoration === 'line-through' ? 'none' : 'line-through' })} className={toolClass(textDecoration === 'line-through')}><span className="line-through">S</span></button>
          </div>
        </ToolButton>
        <ToolButton title="Letter Case" open={open === 'case'} onToggle={() => toggle('case')} icon={<span className="font-semibold text-[0.85vw] tracking-tight">{(CASES.find(([name]) => name === textTransform) || CASES[0])[1]}</span>}>
          <div className={`${toolPanel} left-auto right-0`}>
            {CASES.map(([name, label, title]) => (
              <button key={name} type="button" title={title} onClick={() => pick({ textTransform: name })} className={toolClass(textTransform === name)}>{label}</button>
            ))}
          </div>
        </ToolButton>
      </div>
    </div>
  );
};

export default TitleTextPopup;
