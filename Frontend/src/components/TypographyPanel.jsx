import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { X, ChevronDown } from 'lucide-react';
import { Icon } from '@iconify/react';
import ColorPicker from '@shared/color';
import { HexColorInput, Dropdown } from '@shared/ui';
import { handleScrubHelper } from '@shared/utils/scrubValue';
import { FONT_FAMILIES, loadGoogleFont, getFontWeights } from '../config/fonts';

const WEIGHT_LABEL_MAP = {
    '100': 'Thin',
    '200': 'Extra Light',
    '300': 'Light',
    '400': 'Regular',
    '500': 'Medium',
    '600': 'Semi Bold',
    '700': 'Bold',
    '800': 'Extra Bold',
    '900': 'Black',
};

const TypographyPanel = ({ 
    isT1, 
    fontFamily, setFontFamily,
    fontSize, setFontSize,
    fontWeight, setFontWeight,
    letterSpacing, setLetterSpacing,
    lineHeight, setLineHeight,
    align, setAlign,
    italic, setItalic,
    underline, setUnderline,
    linethrough, setLinethrough,
    color, setColor,
    opacity, setOpacity,
    onClose 
}) => {
    const [showFontSizeDropdown, setShowFontSizeDropdown] = useState(false);
    const [sizeDraft, setSizeDraft] = useState(String(fontSize ?? 16));
    const [showColorPicker, setShowColorPicker] = useState(false);

    useEffect(() => {
        setSizeDraft(String(fontSize ?? 16));
    }, [fontSize]);

    useEffect(() => {
        if (fontFamily) loadGoogleFont(fontFamily);
    }, [fontFamily]);

    const fontOptions = useMemo(() => {
        const list = fontFamily && !FONT_FAMILIES.some((f) => f.toLowerCase() === fontFamily.toLowerCase())
            ? [fontFamily, ...FONT_FAMILIES]
            : FONT_FAMILIES;
        return list.map((f) => ({
            value: f,
            label: f === 'Designer_Signature' ? 'Designer Signature' : f,
        }));
    }, [fontFamily]);

    const fontSizes = [6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 21, 24, 28, 32, 36, 42, 48, 56, 64, 72, 96, 120];

    const fontWeights = useMemo(() => {
        const numericWeights = getFontWeights(fontFamily);
        if (!numericWeights || numericWeights.length === 0) {
            return ['Regular', 'Medium', 'Semi Bold', 'Bold', 'Black'];
        }
        const mapped = numericWeights
            .map((w) => WEIGHT_LABEL_MAP[String(w)])
            .filter(Boolean);
        return mapped.length ? Array.from(new Set(mapped)) : ['Regular', 'Medium', 'Semi Bold', 'Bold', 'Black'];
    }, [fontFamily]);

    return createPortal(
        <>
            <div className="fixed inset-0 z-[999990]" onClick={onClose} />
            <div className="fixed top-1/2 -translate-y-1/2 left-[calc(50%+16.5vw)] z-[999999] w-[21vw] bg-white border border-gray-200 rounded-[1.2vw] shadow-2xl p-[1.2vw] animate-in fade-in zoom-in-95 duration-200 flex flex-col gap-[1vw] text-left">
                {/* Typography Header */}
                <div className="flex items-center justify-between gap-[0.5vw]">
                    <span className="font-bold text-[0.85vw] text-gray-900 shrink-0">Typography</span>
                    <div className="flex-1 h-[1px] bg-gray-200" />
                    <button 
                        onClick={() => {
                            onClose();
                            setShowFontSizeDropdown(false);
                        }}
                        className="p-[0.2vw] rounded-full hover:bg-gray-100 transition-colors text-red-500 cursor-pointer"
                    >
                        <X size="0.9vw" />
                    </button>
                </div>

                {/* Row 1: Font Family & Size */}
                <div className="flex items-center gap-[0.6vw] relative">
                    <div className="relative flex-1 min-w-0">
                        <Dropdown
                            variant="compact"
                            width="w-full"
                            value={fontFamily}
                            onChange={(val) => {
                                loadGoogleFont(val);
                                setFontFamily(val);
                            }}
                            options={fontOptions}
                            isFont={true}
                            searchable={true}
                            searchPlaceholder="Search fonts"
                        />
                    </div>

                    <div className="relative w-[5.5vw]">
                        <div className={`w-full h-[2.4vw] min-h-[32px] px-[0.55vw] flex items-center justify-between rounded-[0.45vw] bg-white shadow-2xs transition-colors ${showFontSizeDropdown ? 'border-2 border-[#E05638]' : 'border border-gray-200 hover:border-gray-300 focus-within:border-[#E05638]'}`}>
                            <input
                                type="text"
                                value={sizeDraft}
                                onChange={(e) => setSizeDraft(e.target.value)}
                                onFocus={(e) => {
                                    const input = e.target;
                                    requestAnimationFrame(() => input.select());
                                    setShowFontSizeDropdown(true);
                                }}
                                onBlur={() => {
                                    const parsed = parseFloat(sizeDraft);
                                    if (!isNaN(parsed) && parsed > 0) {
                                        const rounded = Math.round(parsed * 10) / 10;
                                        setFontSize(rounded);
                                        setSizeDraft(String(rounded));
                                    } else {
                                        setSizeDraft(String(fontSize ?? 16));
                                    }
                                }}
                                onKeyDown={(e) => {
                                    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                                        e.preventDefault();
                                        const current = parseFloat(sizeDraft);
                                        const base = !isNaN(current) ? current : 16;
                                        const step = e.shiftKey ? 10 : 1;
                                        const nextVal = Math.max(1, Math.round((base + (e.key === 'ArrowUp' ? step : -step)) * 10) / 10);
                                        setFontSize(nextVal);
                                        setSizeDraft(String(nextVal));
                                        const input = e.target;
                                        requestAnimationFrame(() => input.select());
                                        return;
                                    }
                                    if (e.key === 'Enter') {
                                        const parsed = parseFloat(sizeDraft);
                                        if (!isNaN(parsed) && parsed > 0) {
                                            const rounded = Math.round(parsed * 10) / 10;
                                            setFontSize(rounded);
                                            setSizeDraft(String(rounded));
                                            setShowFontSizeDropdown(false);
                                        }
                                        e.target.blur();
                                    } else if (e.key === 'Escape') {
                                        setShowFontSizeDropdown(false);
                                    }
                                }}
                                className="w-full min-w-0 bg-transparent outline-none text-[0.78vw] text-gray-800 font-semibold"
                                placeholder="16"
                            />
                            <ChevronDown
                                className={`w-[0.85vw] h-[0.85vw] min-w-[13px] min-h-[13px] text-gray-500 cursor-pointer shrink-0 transition-transform duration-200 ${showFontSizeDropdown ? 'rotate-180 text-[#E05638]' : ''}`}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => setShowFontSizeDropdown(!showFontSizeDropdown)}
                            />
                        </div>
                        {showFontSizeDropdown && (
                            <>
                                <div className="fixed inset-0 z-[275]" onClick={() => setShowFontSizeDropdown(false)} />
                                <div className="absolute right-0 top-full mt-[0.35vw] w-full bg-white border border-gray-100 rounded-[0.55vw] shadow-xl max-h-[14vw] overflow-y-auto custom-scrollbar py-[0.3vw] z-[280] animate-in fade-in zoom-in-95 duration-150">
                                    {fontSizes.map((size) => {
                                        const isSelected = Number(fontSize) === size;
                                        return (
                                            <button
                                                key={size}
                                                type="button"
                                                onMouseDown={(e) => e.preventDefault()}
                                                onClick={() => {
                                                    setFontSize(size);
                                                    setSizeDraft(String(size));
                                                    setShowFontSizeDropdown(false);
                                                }}
                                                className={`w-full text-left px-[0.75vw] py-[0.4vw] text-[0.78vw] font-semibold transition-colors cursor-pointer ${
                                                    isSelected ? 'text-[#E05638] bg-[#FFF2EE]' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
                                                }`}
                                            >
                                                {size}
                                            </button>
                                        );
                                    })}
                                </div>
                            </>
                        )}
                    </div>
                </div>

                {/* Row 2: Weight, Character Spacing, Line Height */}
                <div className="flex items-center gap-[0.6vw] relative">
                    <div className="relative flex-1 min-w-0">
                        <Dropdown
                            variant="compact"
                            width="w-full"
                            value={fontWeight}
                            onChange={(val) => setFontWeight(val)}
                            options={fontWeights}
                        />
                    </div>

                    <div className="relative w-[5.5vw]">
                        <div className="relative w-full h-[2.4vw] min-h-[32px] border border-gray-200 rounded-[0.45vw] bg-white flex items-center px-[0.55vw] hover:border-gray-300 focus-within:border-[#E05638] shadow-2xs transition-colors group">
                            <input 
                                type="text" 
                                value={letterSpacing === 'Auto' ? (isT1 ? 0 : 2) : letterSpacing}
                                onChange={(e) => setLetterSpacing(e.target.value)}
                                onFocus={(e) => e.target.select()}
                                onBlur={() => {
                                    if (letterSpacing === 'Auto' || letterSpacing === '') {
                                        setLetterSpacing('Auto');
                                    } else {
                                        const parsed = parseInt(letterSpacing);
                                        setLetterSpacing(isNaN(parsed) ? 'Auto' : parsed);
                                    }
                                }}
                                className="w-full text-center text-[0.7vw] font-semibold text-gray-700 outline-none bg-transparent"
                            />
                            <div
                                onPointerDown={(e) => {
                                    if (e.button !== 0) return;
                                    const startVal = letterSpacing === 'Auto' ? (isT1 ? 0 : 2) : parseFloat(letterSpacing);
                                    handleScrubHelper(e, startVal, (val) => setLetterSpacing(Math.round(val)), 8, { min: isT1 ? -5 : 0, max: 40, step: 1 });
                                }}
                                className="cursor-ew-resize p-[0.1vw] hover:bg-gray-100 rounded-[0.2vw] flex items-center justify-center shrink-0"
                                title="Drag to adjust character spacing"
                            >
                                <Icon icon="solar:paragraph-spacing-linear" width="1.2vw" height="1.2vw" rotate={1} className="text-gray-400 group-hover:text-gray-600 transition-colors" />
                            </div>
                        </div>
                    </div>

                    <div className="relative w-[5.5vw]">
                        <div className="relative w-full h-[2.4vw] min-h-[32px] border border-gray-200 rounded-[0.45vw] bg-white flex items-center px-[0.55vw] hover:border-gray-300 focus-within:border-[#E05638] shadow-2xs transition-colors group">
                            <input 
                                type="text" 
                                value={lineHeight === 'Auto' ? (isT1 ? 1.1 : 1.2) : lineHeight}
                                onChange={(e) => setLineHeight(e.target.value)}
                                onFocus={(e) => e.target.select()}
                                onBlur={() => {
                                    if (lineHeight === 'Auto' || lineHeight === '') {
                                        setLineHeight('Auto');
                                    } else {
                                        const parsed = parseFloat(lineHeight);
                                        setLineHeight(isNaN(parsed) ? 'Auto' : parseFloat(parsed.toFixed(1)));
                                    }
                                }}
                                className="w-full text-center text-[0.7vw] font-semibold text-gray-700 outline-none bg-transparent"
                            />
                            <div
                                onPointerDown={(e) => {
                                    if (e.button !== 0) return;
                                    const startVal = lineHeight === 'Auto' ? (isT1 ? 1.1 : 1.2) : parseFloat(lineHeight);
                                    handleScrubHelper(e, startVal, (val) => setLineHeight(val), 10, { min: 0.5, max: 3.0, step: 0.1, precision: 1 });
                                }}
                                className="cursor-ew-resize p-[0.1vw] hover:bg-gray-100 rounded-[0.2vw] flex items-center justify-center shrink-0"
                                title="Drag to adjust line height"
                            >
                                <Icon icon="solar:paragraph-spacing-linear" width="1.2vw" height="1.2vw" className="text-gray-400 group-hover:text-gray-600 transition-colors" />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Row 3: Align, Underline/Italic */}
                <div className="flex items-center gap-[0.5vw]">
                    <button 
                        type="button"
                        onClick={() => setAlign('left')}
                        className={`w-[2.2vw] h-[2.2vw] flex items-center justify-center rounded-[0.5vw] transition-all cursor-pointer shadow-sm ${align === 'left' ? 'bg-[#E05638] text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
                    >
                        <Icon icon="lucide:align-left" className="w-[1vw] h-[1vw]" />
                    </button>
                    <button 
                        type="button"
                        onClick={() => setAlign('center')}
                        className={`w-[2.2vw] h-[2.2vw] flex items-center justify-center rounded-[0.5vw] transition-all cursor-pointer shadow-sm ${align === 'center' ? 'bg-[#E05638] text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
                    >
                        <Icon icon="lucide:align-center" className="w-[1vw] h-[1vw]" />
                    </button>
                    <button 
                        type="button"
                        onClick={() => setAlign('right')}
                        className={`w-[2.2vw] h-[2.2vw] flex items-center justify-center rounded-[0.5vw] transition-all cursor-pointer shadow-sm ${align === 'right' ? 'bg-[#E05638] text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
                    >
                        <Icon icon="lucide:align-right" className="w-[1vw] h-[1vw]" />
                    </button>
                    <button 
                        type="button"
                        onClick={() => setAlign('justify')}
                        className={`w-[2.2vw] h-[2.2vw] flex items-center justify-center rounded-[0.5vw] transition-all cursor-pointer shadow-sm ${align === 'justify' ? 'bg-[#E05638] text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
                    >
                        <Icon icon="lucide:align-justify" className="w-[1vw] h-[1vw]" />
                    </button>
                    <div className="w-[1px] h-[1.2vw] bg-gray-200 mx-[0.2vw]" />
                    <button 
                        type="button"
                        onClick={() => setUnderline(!underline)}
                        className={`w-[2.2vw] h-[2.2vw] flex items-center justify-center rounded-[0.5vw] transition-all cursor-pointer shadow-sm ${underline ? 'bg-[#E05638] text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
                        title="Underline"
                    >
                        <span className="font-semibold underline text-[0.85vw] leading-none">U</span>
                    </button>
                    <button 
                        type="button"
                        onClick={() => setItalic(!italic)}
                        className={`w-[2.2vw] h-[2.2vw] flex items-center justify-center rounded-[0.5vw] transition-all cursor-pointer shadow-sm ${italic ? 'bg-[#E05638] text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
                        title="Italic"
                    >
                        <span className="font-semibold italic text-[0.85vw] leading-none">I</span>
                    </button>
                    <button 
                        type="button"
                        onClick={() => setLinethrough(!linethrough)}
                        className={`w-[2.2vw] h-[2.2vw] flex items-center justify-center rounded-[0.5vw] transition-all cursor-pointer shadow-sm ${linethrough ? 'bg-[#E05638] text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
                        title="Strikethrough"
                    >
                        <span className="font-semibold line-through text-[0.85vw] leading-none">S</span>
                    </button>
                </div>

                {/* Text Color Section */}
                <div className="flex flex-col gap-[0.8vw]">
                    <div className="flex items-center gap-[0.5vw]">
                        <span className="font-bold text-[0.8vw] text-gray-900 shrink-0">Text Color</span>
                        <div className="flex-1 h-[1px] bg-gray-200" />
                    </div>
                    <div className="flex items-center gap-[0.5vw]">
                        <span className="text-[0.8vw] font-semibold text-gray-700 min-w-[2.5vw] whitespace-nowrap">Fill :</span>
                        <div className="relative shrink-0">
                            <div 
                                onClick={() => setShowColorPicker(!showColorPicker)}
                                className="w-[2vw] h-[2vw] rounded-[0.4vw] border border-gray-200 shadow-2xs cursor-pointer hover:border-[#E05638]/60 transition-colors"
                                style={{ backgroundColor: color }}
                            />
                            {showColorPicker && (
                                <>
                                    <div className="fixed inset-0 z-[280]" onClick={() => setShowColorPicker(false)} />
                                    <div className="absolute right-[calc(100%+0.8vw)] top-1/2 -translate-y-1/2 z-[290]">
                                        <ColorPicker 
                                            color={color}
                                            hidePalette={true}
                                            onChange={(newCol) => setColor(newCol)}
                                            opacity={opacity}
                                            onOpacityChange={(newOp) => setOpacity(newOp)}
                                            onClose={() => setShowColorPicker(false)}
                                        />
                                    </div>
                                </>
                            )}
                        </div>
                        <div className="flex-1 min-w-0 flex items-center border border-gray-200 hover:border-gray-300 focus-within:border-[#E05638] rounded-[0.5vw] bg-white overflow-hidden shadow-2xs h-[2vw] px-[0.5vw] transition-colors">
                            <HexColorInput 
                                type="text" 
                                size={7}
                                value={color} 
                                onChange={(e) => setColor(e.target.value)}
                                className="flex-1 min-w-0 w-full text-[0.75vw] font-medium text-gray-700 uppercase tracking-tight outline-none bg-transparent"
                                maxLength={7}
                            />
                            <div
                                onPointerDown={(e) => {
                                    if (e.target.tagName === 'INPUT' && document.activeElement === e.target) return;
                                    handleScrubHelper(e, opacity, (val) => setOpacity(Math.min(100, Math.max(0, Math.round(val)))), 3, { min: 0, max: 100 });
                                }}
                                className="flex items-center gap-[0.1vw] ml-[0.4vw] shrink-0 cursor-ew-resize select-none"
                                title="Drag to adjust opacity"
                            >
                                <input 
                                    type="text"
                                    inputMode="numeric"
                                    size={3}
                                    value={opacity} 
                                    onFocus={(e) => e.target.select()}
                                    onChange={(e) => {
                                        const raw = e.target.value.replace(/[^0-9]/g, '');
                                        setOpacity(raw === '' ? 0 : Math.min(100, Math.max(0, parseInt(raw, 10))));
                                    }}
                                    className="w-[1.8vw] text-right text-[0.75vw] font-semibold text-gray-700 outline-none bg-transparent"
                                />
                                <span className="text-[0.75vw] font-medium text-gray-500 shrink-0 select-none">%</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </>, document.body
    );
};

export default TypographyPanel;
