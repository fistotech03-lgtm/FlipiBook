import React from 'react';
import { Icon } from '@iconify/react';
import { useTableOfContents } from '../../popups/useTableOfContents';
import { PageNumberingContext } from '../../previewAreaModules/pageNumbering';
import { motion, AnimatePresence } from 'framer-motion';

const getLayoutColorRgba = (id, defaultRgb, defaultOpacity) =>
    `rgba(var(--${id}-rgb, ${defaultRgb}), var(--${id}-opacity, ${defaultOpacity}))`;

const getLayoutColor = (id, defaultColor) => `var(--${id}, ${defaultColor})`;

const getLayoutColorAlpha = (id, defaultRgb, alpha) => {
    return `rgba(var(--${id}-rgb, ${defaultRgb}), ${alpha})`;
};

const TabletTableOfContentsPopup = ({ onClose, onNavigate: onNavigateEditorPage, settings, variant = 'layout1', layoutColors }) => {
    // TOC page numbers are authored in the editor (no transparent sheets) → convert to book pages
    const toBookIndex = React.useContext(PageNumberingContext);
    const onNavigate = onNavigateEditorPage ? (editorIndex) => onNavigateEditorPage(toBookIndex(editorIndex)) : undefined;

    const variantLayoutNum = parseInt(String(variant || '').replace(/\D/g, ''), 10) || 1;
    const layoutColorsArray = Array.isArray(layoutColors) ? layoutColors : (layoutColors?.[variantLayoutNum] || layoutColors?.[1] || []);
    const toolbarP = layoutColors?.toolbarColor?.primary;
    const toolbarS = layoutColors?.toolbarColor?.secondary;
    const popupP = layoutColors?.popupColor?.primary;
    const popupS = layoutColors?.popupColor?.secondary;

    const hexToRgb = (hex) => {
        if (!hex || !hex.startsWith('#')) return '87, 92, 156';
        const h = hex.replace('#', '');
        const r = parseInt(h.length === 3 ? h.charAt(0) + h.charAt(0) : h.substring(0, 2), 16);
        const g = parseInt(h.length === 3 ? h.charAt(1) + h.charAt(1) : h.substring(2, 4), 16);
        const b = parseInt(h.length === 3 ? h.charAt(2) + h.charAt(2) : h.substring(4, 6), 16);
        return `${r}, ${g}, ${b}`;
    };

    const getLayoutColor = (id, defaultColor) => {
        if (layoutColorsArray && layoutColorsArray.length > 0) {
            const colorObj = layoutColorsArray.find(c => c && c.id === id);
            if (colorObj && colorObj.hex) {
                if (colorObj.opacity !== undefined && colorObj.opacity < 100) {
                    return `rgba(${hexToRgb(colorObj.hex)}, ${colorObj.opacity / 100})`;
                }
                return colorObj.hex;
            }
        }
        if (toolbarP && ['toolbar-bg', 'bottom-toolbar-bg', 'page-number-bg'].includes(id)) return toolbarP;
        if (toolbarS && ['toolbar-text-main', 'toolbar-icon', 'reset-text', 'page-number-text'].includes(id)) return toolbarS;
        if (popupP && ['toc-bg', 'dropdown-bg', 'thumbnail-outer-v2', 'thumbnail-inner-v2', 'toc-overlay'].includes(id)) return popupP;
        if (popupS && ['toc-text', 'dropdown-text', 'dropdown-icon', 'toc-icon'].includes(id)) return popupS;
        return `var(--${id}, ${defaultColor})`;
    };

    const getLayoutColorRgba = (id, defaultRgb, defaultOpacity) => {
        let hex = null;
        let opacity = defaultOpacity !== undefined ? defaultOpacity : 1;

        if (layoutColorsArray && layoutColorsArray.length > 0) {
            const colorObj = layoutColorsArray.find(c => c && c.id === id);
            if (colorObj) {
                if (colorObj.hex) hex = colorObj.hex;
                if (colorObj.opacity !== undefined) opacity = colorObj.opacity / 100;
            }
        }
        if (!hex) {
            if (toolbarP && ['toolbar-bg', 'bottom-toolbar-bg', 'page-number-bg'].includes(id)) hex = toolbarP;
            else if (toolbarS && ['toolbar-text-main', 'toolbar-icon', 'reset-text', 'page-number-text'].includes(id)) hex = toolbarS;
            else if (popupP && ['toc-bg', 'dropdown-bg', 'thumbnail-outer-v2', 'thumbnail-inner-v2', 'toc-overlay'].includes(id)) hex = popupP;
            else if (popupS && ['toc-text', 'dropdown-text', 'dropdown-icon', 'toc-icon'].includes(id)) hex = popupS;
        }

        if (hex) {
            return `rgba(${hexToRgb(hex)}, ${opacity})`;
        }
        return `rgba(var(--${id}-rgb, ${defaultRgb}), var(--${id}-opacity, ${opacity}))`;
    };

    const getLayoutColorAlpha = (id, defaultRgb, alpha) => {
        let hex = null;
        if (layoutColorsArray && layoutColorsArray.length > 0) {
            const colorObj = layoutColorsArray.find(c => c && c.id === id);
            if (colorObj && colorObj.hex) {
                hex = colorObj.hex;
            }
        }
        if (!hex) {
            if (toolbarP && ['toolbar-bg', 'bottom-toolbar-bg', 'page-number-bg'].includes(id)) hex = toolbarP;
            else if (toolbarS && ['toolbar-text-main', 'toolbar-icon', 'reset-text', 'page-number-text'].includes(id)) hex = toolbarS;
            else if (popupP && ['toc-bg', 'dropdown-bg', 'thumbnail-outer-v2', 'thumbnail-inner-v2', 'toc-overlay'].includes(id)) hex = popupP;
            else if (popupS && ['toc-text', 'dropdown-text', 'dropdown-icon', 'toc-icon'].includes(id)) hex = popupS;
        }
        if (hex) {
            return `rgba(${hexToRgb(hex)}, ${alpha})`;
        }
        return `rgba(var(--${id}-rgb, ${defaultRgb}), ${alpha})`;
    };
    const getLayoutOpacity = (id, defaultOpacity = 1) => {
        if (layoutColorsArray && layoutColorsArray.length > 0) {
            const colorObj = layoutColorsArray.find(c => c && c.id === id);
            if (colorObj && colorObj.opacity !== undefined) {
                return colorObj.opacity / 100;
            }
        }
        return defaultOpacity;
    };

    const speakText = (text) => {
        if ('speechSynthesis' in window && text) {
            window.speechSynthesis.cancel();
            const utterance = new SpeechSynthesisUtterance(text);
            const useMaleVoice = settings?.useMaleVoice || settings?.tocSettings?.useMaleVoice;

            const playVoice = () => {
                const voices = window.speechSynthesis.getVoices();
                let preferredVoice;
                if (useMaleVoice) {
                    preferredVoice = voices.find(voice =>
                        voice.name.includes('David') ||
                        voice.name.includes('Daniel') ||
                        voice.name.includes('Alex') ||
                        voice.name.includes('Mark') ||
                        voice.name.includes('George') ||
                        voice.name.includes('Guy') ||
                        voice.name.includes('Male')
                    );
                    if (!preferredVoice) {
                        preferredVoice = voices.find(voice =>
                            !voice.name.toLowerCase().includes('zira') &&
                            !voice.name.toLowerCase().includes('samantha') &&
                            !voice.name.toLowerCase().includes('susan') &&
                            !voice.name.toLowerCase().includes('hazel') &&
                            !voice.name.toLowerCase().includes('female')
                        );
                    }
                } else {
                    preferredVoice = voices.find(voice =>
                        voice.name.includes('Google') ||
                        voice.name.includes('Samantha') ||
                        voice.name.includes('Zira') ||
                        voice.name.includes('Female')
                    );
                }

                if (preferredVoice) {
                    utterance.voice = preferredVoice;
                }

                utterance.rate = 0.85;
                utterance.pitch = useMaleVoice ? 0.9 : 1.15;

                window.speechSynthesis.speak(utterance);
            };

            if (window.speechSynthesis.getVoices().length === 0) {
                window.speechSynthesis.addEventListener('voiceschanged', playVoice, { once: true });
                setTimeout(playVoice, 200);
            } else {
                playVoice();
            }
        }
    };
    const {
        searchQuery,
        setSearchQuery,
        addSearch,
        addPageNumber,
        addSerialNumberHeading,
        addSerialNumberSubheading,
        filteredContent
    } = useTableOfContents(settings?.tocSettings || settings?.toc || settings);

    const isLayout2 = variant === 'layout2';
    const isLayout3 = variant === 'layout3';
    const isLayout4 = variant === 'layout4';
    const isLayout5 = variant === 'layout5';
    const isLayout6 = variant === 'layout6';
    const isLayout7 = variant === 'layout7';
    const isLayout8 = variant === 'layout8';
    const addTextBelowIcons = settings?.toolbar?.addTextBelowIcons;
    const layout8CardRef = React.useRef(null);
    const [layout8VbHeight, setLayout8VbHeight] = React.useState(240);

    React.useEffect(() => {
        if (!isLayout8 || !layout8CardRef.current) return;
        const el = layout8CardRef.current;
        const updateHeight = () => {
            const w = el.offsetWidth;
            const h = el.offsetHeight;
            if (w > 0 && h > 0) {
                setLayout8VbHeight(Math.max(150, Math.round((h / w) * 213)));
            }
        };
        updateHeight();
        const ro = new ResizeObserver(updateHeight);
        ro.observe(el);
        return () => ro.disconnect();
    }, [isLayout8, filteredContent.length, addSearch]);

    if (isLayout8) {
        const savedLayoutColors = Array.isArray(layoutColors)
            ? layoutColors
            : (Array.isArray(layoutColors?.[8]) ? layoutColors[8] : []);
        const tocBgItem = savedLayoutColors.find(x => x && x.id === 'toc-bg');

        const tocBgFillColor = (() => {
            if (tocBgItem?.hex) return tocBgItem.hex;
            if (layoutColors?.popupColor?.primary) return layoutColors.popupColor.primary;
            return 'rgb(var(--toc-bg-rgb, 85, 85, 85))';
        })();

        const tocBgFillOpacity = (() => {
            if (tocBgItem && tocBgItem.opacity !== undefined) return String((tocBgItem.opacity / 100) * 0.8);
            return 'calc(var(--toc-bg-opacity, 1) * 0.8)';
        })();

        const tocTextItem = savedLayoutColors.find(x => x && x.id === 'toc-text');
        const pillTextColor = tocBgItem?.hex || layoutColors?.popupColor?.primary || getLayoutColor('toc-bg', '#555555');
        const textColor = tocTextItem?.hex || layoutColors?.popupColor?.secondary || getLayoutColor('toc-text', '#FFFFFF');
        const textOpacity = tocTextItem && tocTextItem.opacity !== undefined ? tocTextItem.opacity / 100 : 'var(--toc-text-opacity, 1)';

        return (
            <>
                <div className="fixed inset-0 z-[149] cursor-default pointer-events-auto bg-transparent" onClick={(e) => { e.stopPropagation(); onClose(); }} />
                <motion.div
                    id="layout8-tablet-toc-panel"
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="absolute w-[20cqw] z-[150] pointer-events-auto origin-top-right drop-shadow-2xl"
                    style={{
                        top: '0.8cqh',
                        left: '5.8%'
                    }}
                    onClick={(e) => e.stopPropagation()}
                >
                    <div ref={layout8CardRef} className="relative w-full flex flex-col group">
                        {/* Unified Single-Path SVG Background (zero seam + dynamic height) */}
                        <div className="absolute inset-0 z-0 pointer-events-none">
                            <svg width="100%" height="100%" viewBox={`0 0 213 ${layout8VbHeight}`} fill="none" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none">
                                <path
                                    d={`M0 87 C0 75.9543 8.95431 67 20 67 H136 C152 67 158 53 158 44 V40 C158 24.536 170.31 12 185.5 12 C200.69 12 213 24.536 213 40 V${layout8VbHeight - 20} C213 ${layout8VbHeight - 8.9543} 204.046 ${layout8VbHeight} 193 ${layout8VbHeight} H20 C8.9543 ${layout8VbHeight} 0 ${layout8VbHeight - 8.9543} 0 ${layout8VbHeight - 20} Z`}
                                    fill={tocBgFillColor}
                                    fillOpacity={tocBgFillOpacity}
                                    stroke="rgba(255,255,255,0.1)"
                                    strokeWidth="1.5"
                                />
                            </svg>
                        </div>

                        {/* Content Layer */}
                        <div
                            className="relative z-10 flex flex-col pt-[7.5cqw] px-[1.2cqw] pb-[1.4cqw]"
                        >
                            {/* Search Bar - Matching Desktop Layout8 Style */}
                            {addSearch && (
                                <div className="relative mb-[1cqw] w-full flex-none min-w-0 pr-[0.2cqw]">
                                    <input
                                        type="text"
                                        placeholder="Search..."
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        className="w-full min-w-0 rounded-full border pl-[1.2cqw] pr-[2.5cqw] py-[0.5cqw] text-[1.1cqw] placeholder:text-current placeholder:opacity-65 outline-none backdrop-blur-md italic font-medium shadow-inner transition-colors"
                                        style={{
                                            backgroundColor: getLayoutColorAlpha('toc-text', '255, 255, 255', 0.24),
                                            borderColor: getLayoutColorAlpha('toc-text', '255, 255, 255', 0.35),
                                            color: textColor,
                                            opacity: textOpacity
                                        }}
                                    />
                                    <Icon
                                        icon="lucide:search"
                                        className="absolute right-[1.2cqw] top-1/2 -translate-y-1/2 w-[1.1cqw] h-[1.1cqw] pointer-events-none"
                                        style={{ color: textColor, opacity: `calc(${textOpacity} * 0.7)` }}
                                    />
                                </div>
                            )}

                            {/* TOC List with White Rounded Pills like Desktop Layout8 */}
                            <div className="flex flex-col gap-[0.5cqw] max-h-[16cqw] overflow-y-auto custom-scrollbar pr-[0.2cqw]" style={{ scrollbarWidth: 'thin', scrollbarColor: 'rgba(255,255,255,0.3) transparent' }}>
                                {filteredContent.length > 0 ? (
                                    filteredContent.map((heading, hIdx) => {
                                        const hasSubItems = heading.subheadings && heading.subheadings.length > 0;
                                        return (
                                            <div key={heading.id || hIdx} className="flex flex-col gap-[0.3cqw]">
                                                {/* Main Heading Pill */}
                                                <div
                                                    className="flex items-center justify-between px-[1.2cqw] py-[0.45cqw] bg-white rounded-full cursor-pointer group shadow-sm transition-transform active:scale-95"
                                                    onClick={() => { speakText(heading.title || heading.label); onNavigate(heading.page - 1); onClose(); }}
                                                >
                                                    <div className="flex items-center gap-[0.5cqw] truncate flex-1 min-w-0">
                                                        <span className="text-[1.1cqw] font-medium tracking-tight truncate" style={{ color: pillTextColor }}>
                                                            {addSerialNumberHeading && <span className="mr-[0.4cqw]">{hIdx + 1}.</span>}
                                                            {heading.title || heading.label}
                                                        </span>
                                                    </div>
                                                    {addPageNumber && (
                                                        <span className="text-[1.1cqw] font-medium tabular-nums whitespace-nowrap shrink-0 ml-[0.8cqw]" style={{ color: pillTextColor }}>
                                                            {heading.page < 10 ? `0${heading.page}` : heading.page}
                                                        </span>
                                                    )}
                                                </div>

                                                {/* Subheadings */}
                                                {hasSubItems && (
                                                    <div className="flex flex-col gap-[0.3cqw]">
                                                        {heading.subheadings.map((sub, sIdx) => (
                                                            <div
                                                                key={sub.id || sIdx}
                                                                className="flex items-center justify-between px-[1cqw] py-[0.35cqw] ml-auto w-[85%] bg-white rounded-full cursor-pointer group shadow-sm transition-transform active:scale-95"
                                                                onClick={(e) => { e.stopPropagation(); speakText(sub.title || sub.label); onNavigate(sub.page - 1); onClose(); }}
                                                            >
                                                                <div className="flex items-center gap-[0.5cqw] truncate flex-1 min-w-0">
                                                                    <span className="text-[1cqw] font-medium tracking-tight truncate" style={{ color: pillTextColor }}>
                                                                        {addSerialNumberSubheading && <span className="mr-[0.4cqw]">{hIdx + 1}.{sIdx + 1}</span>}
                                                                        {sub.title || sub.label}
                                                                    </span>
                                                                </div>
                                                                {addPageNumber && (
                                                                    <span className="text-[0.95cqw] font-medium tabular-nums whitespace-nowrap shrink-0 ml-[0.8cqw]" style={{ color: pillTextColor }}>
                                                                        {sub.page < 10 ? `0${sub.page}` : sub.page}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })
                                ) : (
                                    <div className="flex flex-col items-center justify-center py-[2cqw] opacity-70 select-none font-medium">
                                        <span className="text-[1.1cqw]" style={{ color: textColor }}>No Table Of Content Found</span>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </motion.div>
            </>
        );
    }

    if (isLayout7) {
        const dropdownBgHex = layoutColorsArray.find(c => c && c.id === 'dropdown-bg')?.hex
            || layoutColors?.popupColor?.primary
            || '#555555';
        const dropdownTextHex = layoutColorsArray.find(c => c && c.id === 'dropdown-text')?.hex
            || layoutColors?.popupColor?.secondary
            || '#FFFFFF';

        const isLightHex = (hex) => {
            if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) return false;
            let c = hex.substring(1).toUpperCase();
            if (c.length === 3) c = c.split('').map(x => x + x).join('');
            if (c.length !== 6) return false;
            const r = parseInt(c.substring(0, 2), 16);
            const g = parseInt(c.substring(2, 4), 16);
            const b = parseInt(c.substring(4, 6), 16);
            return ((0.299 * r + 0.587 * g + 0.114 * b) / 255) > 0.7;
        };

        let bodyTextColor = isLightHex(dropdownBgHex) ? dropdownTextHex : dropdownBgHex;
        if (isLightHex(bodyTextColor)) {
            bodyTextColor = '#333333';
        }

        const getLayout7PopupColor = (id, defaultRgb, minAlpha = 0, alphaMultiplier = 1, hexOverride = null) => {
            const matched = layoutColorsArray && layoutColorsArray.length > 0
                ? layoutColorsArray.find(c => c && c.id === id)
                : null;
            const opacityRatio = matched && matched.opacity !== undefined ? (matched.opacity / 100) : null;
            const hexVal = hexOverride || matched?.hex;
            if (hexVal && hexVal.startsWith('#')) {
                const rgb = hexToRgb(hexVal);
                if (opacityRatio !== null) {
                    const finalA = (minAlpha + opacityRatio * (1 - minAlpha)) * alphaMultiplier;
                    return `rgba(${rgb}, ${finalA})`;
                }
                const cssAlpha = minAlpha > 0
                    ? `calc((${minAlpha} + var(--${id}-opacity, 1) * ${1 - minAlpha}) * ${alphaMultiplier})`
                    : (alphaMultiplier !== 1 ? `calc(var(--${id}-opacity, 1) * ${alphaMultiplier})` : `var(--${id}-opacity, 1)`);
                return `rgba(${rgb}, ${cssAlpha})`;
            }
            const cssAlpha = minAlpha > 0
                ? `calc((${minAlpha} + var(--${id}-opacity, 1) * ${1 - minAlpha}) * ${alphaMultiplier})`
                : (alphaMultiplier !== 1 ? `calc(var(--${id}-opacity, 1) * ${alphaMultiplier})` : `var(--${id}-opacity, 1)`);
            return `rgba(var(--${id}-rgb, ${defaultRgb}), ${cssAlpha})`;
        };

        const headerBg = getLayout7PopupColor('dropdown-bg', '85, 85, 85', 0.2, 1);
        const headerTextColor = getLayout7PopupColor('dropdown-text', '255, 255, 255', 0, 1);
        const bodyColor = (alphaMultiplier = 1) => {
            if (isLightHex(dropdownBgHex)) {
                const safeHex = isLightHex(dropdownTextHex) ? '#333333' : dropdownTextHex;
                return getLayout7PopupColor('dropdown-text', '51, 51, 51', 0, alphaMultiplier, safeHex);
            }
            return getLayout7PopupColor('dropdown-bg', '85, 85, 85', 0.2, alphaMultiplier, dropdownBgHex);
        };

        return (
            <div className="absolute inset-0 z-50 pointer-events-none flex items-end justify-start pb-[9%] pl-[24%]">
                <div className="absolute inset-0 pointer-events-auto" onClick={(e) => { e.stopPropagation(); onClose(); }} />
                <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                    className="relative pointer-events-auto w-[24cqw] max-h-[42cqh] bg-white rounded-[0.8cqw] shadow-[0_4px_24px_rgba(0,0,0,0.15)] flex flex-col overflow-hidden"
                    onClick={(e) => e.stopPropagation()}
                >
                    {/* Header */}
                    <div className="flex-none px-[1.5cqw] py-[1cqw]" style={{ backgroundColor: headerBg }}>
                        <h2 className="text-[1.3cqw] font-bold tracking-wide" style={{ color: headerTextColor }}>
                            Table of Contents
                        </h2>
                    </div>

                    {/* Body */}
                    <div className="flex flex-col w-full px-[1.5cqw] pt-[1.5cqw] pb-[1cqw] min-h-0 overflow-hidden">
                        {addSearch && (
                            <div className="relative mb-[1.5cqw] w-full flex-none">
                                <Icon icon="lucide:search" className="absolute left-[1cqw] top-1/2 -translate-y-1/2 w-[1.1cqw] h-[1.1cqw]" style={{ color: bodyColor(0.6) }} />
                                <input
                                    type="text"
                                    placeholder="Search..."
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    className="w-full rounded-[0.4cqw] pl-[2.6cqw] pr-[1cqw] py-[0.6cqw] text-[1.1cqw] outline-none border transition-colors bg-white placeholder:text-current placeholder:opacity-50"
                                    style={{ borderColor: bodyColor(0.25), color: bodyColor(1) }}
                                />
                            </div>
                        )}
                        <div className="flex-1 max-h-[20cqh] overflow-y-auto w-full" style={{ scrollbarWidth: 'thin' }}>
                            {filteredContent.length > 0 ? (
                                filteredContent.map((heading, hIdx) => (
                                    <React.Fragment key={heading.id || hIdx}>
                                        <div className="flex items-center justify-between px-[1cqw] py-[0.8cqw] hover:bg-black/5 rounded-[0.5cqw] transition-colors cursor-pointer group" onClick={() => { speakText(heading.title || heading.label); onNavigate(heading.page - 1); onClose(); }}>
                                            <div className="flex items-center gap-[1cqw] truncate flex-1 min-w-0">
                                                <span className="text-[1.2cqw] font-bold truncate" style={{ color: bodyColor(1) }}>
                                                    {addSerialNumberHeading && <span className="mr-[0.5cqw]">{hIdx + 1}.</span>}
                                                    {heading.title || heading.label}
                                                </span>
                                            </div>
                                            {addPageNumber && <span className="text-[1.1cqw] font-bold flex-shrink-0 ml-[1cqw] tabular-nums" style={{ color: bodyColor(0.8) }}>{heading.page < 10 ? `0${heading.page}` : heading.page}</span>}
                                        </div>
                                        {heading.subheadings?.map((sub, sIdx) => (
                                            <div key={sub.id || sIdx} className="flex items-center justify-between px-[1cqw] py-[0.6cqw] ml-[1.5cqw] hover:bg-black/5 rounded-[0.5cqw] transition-colors cursor-pointer group" onClick={(e) => { e.stopPropagation(); speakText(sub.title || sub.label); onNavigate(sub.page - 1); onClose(); }}>
                                                <div className="flex items-center gap-[1cqw] truncate flex-1 min-w-0">
                                                    <span className="text-[1.1cqw] font-normal truncate" style={{ color: bodyColor(0.9) }}>
                                                        {addSerialNumberSubheading && <span className="mr-[0.5cqw]">{hIdx + 1}.{sIdx + 1}</span>}
                                                        {sub.title || sub.label}
                                                    </span>
                                                </div>
                                                {addPageNumber && <span className="text-[1cqw] font-medium flex-shrink-0 ml-[1cqw] tabular-nums" style={{ color: bodyColor(0.7) }}>{sub.page < 10 ? `0${sub.page}` : sub.page}</span>}
                                            </div>
                                        ))}
                                    </React.Fragment>
                                ))
                            ) : (
                                <div className="flex flex-col items-center justify-center py-[2cqw] select-none font-semibold">
                                    <span className="text-[1.2cqw]" style={{ color: bodyColor(0.7) }}>No Table Of Content Found</span>
                                </div>
                            )}
                        </div>
                    </div>
                </motion.div>
            </div>
        );
    }

    return (
        <div
            className={(isLayout2 || isLayout3 || isLayout4 || isLayout5 || isLayout6)
                ? "absolute inset-0 pointer-events-none"
                : "absolute inset-0 z-[1000] pointer-events-none"}
            style={(isLayout2 || isLayout3 || isLayout4 || isLayout5 || isLayout6) ? { zIndex: 1000 } : { zIndex: 1000 }}
        >


            {/* Click outside to close */}
            <div
                className="absolute inset-0 pointer-events-auto"
                onClick={(e) => { e.stopPropagation(); onClose(); }}
            />

            <div
                className={isLayout6
                    ? "absolute left-[5.5cqw] top-1/2 -translate-y-1/2 w-[26cqw] max-h-[36cqw] rounded-[1.5cqw] shadow-[0_8px_30px_rgba(0,0,0,0.2)] flex flex-col overflow-hidden pointer-events-auto z-10 backdrop-blur-md border border-white/20"
                    : isLayout5
                        ? "absolute bottom-[11cqh] left-[45cqw] w-[26cqw] max-h-[34cqw] bg-white rounded-[1.2cqw] shadow-[0_1cqw_3cqw_rgba(0,0,0,0.1)] flex flex-col pointer-events-auto p-[2cqw] z-10"
                        : isLayout4 ? "absolute left-0 top-0 bottom-0 w-[25cqw] bg-white shadow-[4px_0_24px_rgba(0,0,0,0.15)] flex flex-col pointer-events-auto z-10"
                            : isLayout3
                                ? "absolute top-[10%] left-[30cqw] w-[22cqw] max-h-[32cqw] rounded-[1cqw] shadow-[0_1cqw_3cqw_rgba(0,0,0,0.15)] overflow-hidden flex flex-col pointer-events-auto p-[1.5cqw]"
                                : isLayout2
                                    ? "absolute top-[9%] left-[20cqw] backdrop-blur-xl border border-white/50 p-1 rounded-xl shadow-[0_8px_30px_rgba(0,0,0,0.25)] pointer-events-auto animate-in fade-in slide-in-from-top-4 duration-200 z-10"
                                    : "absolute bottom-[calc(8%+1.5cqw)] left-[2cqw] w-[26cqw] max-h-[34cqw] rounded-[1.5cqw] shadow-[0_1cqw_4cqw_rgba(0,0,0,0.2)] overflow-hidden flex flex-col pointer-events-auto z-10"
                }
                style={isLayout5
                    ? { backgroundColor: '#FFFFFF' }
                    : (isLayout3 || isLayout4 || isLayout6)
                        ? { backgroundColor: isLayout6 ? getLayoutColorAlpha('toc-bg', '85, 85, 85', 0.6) : getLayoutColor('toc-bg', '#FFFFFF') }
                        : isLayout2
                            ? undefined
                            : { backgroundColor: getLayoutColorRgba('dropdown-bg', '87, 92, 156', 0.8), backdropFilter: 'blur(12px)', border: '1px solid rgba(255, 255, 255, 0.2)' }
                }
                onClick={(e) => e.stopPropagation()}
            >
                <div className={isLayout2 ? "rounded-lg bg-white overflow-hidden" : "contents"}>
                <div
                    className={isLayout2 ? "rounded-lg w-[25cqw] max-h-[34cqw] p-[1.5cqw] flex flex-col" : "contents"}
                    style={isLayout2 ? { backgroundColor: 'rgba(var(--toc-bg-rgb, 87, 92, 156), calc(0.2 + var(--toc-bg-opacity, 1) * 0.8))' } : undefined}
                >
                {isLayout5 && (
                    <div
                        className="absolute inset-0 rounded-[1.2cqw] z-0 pointer-events-none"
                        style={{ backgroundColor: 'rgba(var(--toc-bg-rgb, 255, 255, 255), calc(0.2 + var(--toc-bg-opacity, 1) * 0.8))' }}
                    />
                )}
                {isLayout5 && (
                    <div
                        className="absolute -bottom-[2.1cqw] left-[15%] -translate-x-1/2 z-10 pointer-events-none"
                        style={{ width: '1.5cqw', height: '2.2cqw' }}
                    >
                        <svg width="100%" height="100%" viewBox="0 0 10 20" preserveAspectRatio="none" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path d="M0 0L5 20L10 0" fill="#FFFFFF" />
                            <path d="M0 0L5 20L10 0" fill="rgba(var(--toc-bg-rgb, 255, 255, 255), calc(0.2 + var(--toc-bg-opacity, 1) * 0.8))" />
                        </svg>
                    </div>
                )}
                <div className={isLayout5 ? "relative z-10 flex items-center justify-between mb-[1.5cqw]" : (isLayout4 || isLayout6 || isLayout6) ? "flex items-center justify-between p-[2cqw] pb-[1cqw]" : isLayout3 ? "mb-[1.5cqw]" : isLayout2 ? "flex items-center mb-[1.5cqw]" : "flex-none text-center mb-[1cqw] pt-[2cqw]"}>
                    <h2
                        className={isLayout5 ? "text-[1.5cqw] font-bold" : (isLayout4 || isLayout6) ? "text-[1.8cqw] font-bold" : isLayout3 ? "text-[1.3cqw] font-bold" : isLayout2 ? "text-[1.4cqw] font-bold text-white mr-[1cqw]" : "text-[1.8cqw] font-bold mb-[1cqw] px-[2cqw]"}
                        style={isLayout5 ? { color: getLayoutColorRgba('toc-text', '85, 85, 85', 1) } : (isLayout3 || isLayout4) ? { color: getLayoutColor('toc-text', '#555555') } : isLayout6 ? { color: getLayoutColor('toolbar-text-main', '#FFFFFF') } : { color: getLayoutColor('toc-text', '#FFFFFF') }}
                    >
                        Table of Contents
                    </h2>
                    {(isLayout4 || isLayout6) && (
                        <button onClick={onClose} className="transition-colors hover:opacity-70" style={{ color: isLayout6 ? getLayoutColor('toolbar-text-main', '#FFFFFF') : getLayoutColor('toc-text', '#555555') }}>
                            <Icon icon="lucide:x" className="w-[2cqw] h-[2cqw]" />
                        </button>
                    )}
                    {(!isLayout3 && !isLayout4 && !isLayout5 && !isLayout6 && !isLayout6) && (
                        isLayout2 ? (
                            <div className="flex-1 h-[1px] bg-white/40"></div>
                        ) : (
                            <div className="h-[1px] w-[92%] mx-auto bg-white/20"></div>
                        )
                    )}
                </div>
                {(isLayout4 || isLayout6 || isLayout6) && <div className="h-[1px] w-full mb-[1.5cqw]" style={{ backgroundColor: isLayout6 ? 'rgba(255, 255, 255, 0.15)' : getLayoutColorAlpha('toc-text', '85,85,85', 0.1) }}></div>}

                {addSearch && (
                    <div
                        className={isLayout5 ? "relative z-10 mb-[2cqw] w-full flex-none" : (isLayout4 || isLayout6) ? "relative mb-[2cqw] px-[2cqw] flex-none" : isLayout3 ? "flex items-center mb-[1.5cqw] w-full rounded-[0.5cqw] px-[0.8cqw] border" : isLayout2 ? "relative mb-[2cqw]" : "relative mb-[2cqw] px-[2cqw] flex-none"}
                        style={isLayout3 ? {
                            backgroundColor: getLayoutColorAlpha('toc-text', '85, 85, 85', 0.12),
                            borderColor: getLayoutColorAlpha('toc-text', '85, 85, 85', 0.2)
                        } : undefined}
                    >
                        <Icon
                            icon="lucide:search"
                            className={isLayout5 ? "absolute left-[1.2cqw] top-1/2 -translate-y-1/2 w-[1.2cqw] h-[1.2cqw]" : (isLayout4 || isLayout6 || isLayout6) ? "absolute left-[2.8cqw] top-1/2 -translate-y-1/2 w-[1.4cqw] h-[1.4cqw]" : isLayout3 ? "flex-shrink-0 w-[1.1cqw] h-[1.1cqw] ml-[0.2cqw]" : isLayout2 ? "absolute left-[0.8cqw] top-1/2 -translate-y-1/2 w-[1.1cqw] h-[1.1cqw] text-white/70" : "absolute left-[3.2cqw] top-1/2 -translate-y-1/2 w-[1.5cqw] h-[1.5cqw]"}
                            style={isLayout6 ? { color: getLayoutColor('toolbar-text-main', '#FFFFFF'), opacity: 0.6 } : { color: getLayoutColor('toc-text', '#FFFFFF'), opacity: getLayoutOpacity('toc-text', 1) * 0.6 }}
                        />
                        {(isLayout3 || isLayout4 || isLayout5 || isLayout6 || isLayout6) && (
                            <style>{`
                                .tablet-toc-search::placeholder {
                                    color: ${isLayout6 ? getLayoutColor('toolbar-text-main', '#FFFFFF') : getLayoutColor('toc-text', '#A3A6C4')} !important;
                                    opacity: 0.6;
                                }
                            `}</style>
                        )}
                        <input
                            type="text"
                            placeholder="Search in TOC..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className={isLayout5
                                ? "tablet-toc-search w-full rounded-[0.6cqw] pl-[3.2cqw] pr-[1cqw] py-[0.8cqw] text-[1.2cqw] outline-none transition-colors border"
                                : (isLayout4 || isLayout6 || isLayout6) ? "tablet-toc-search w-full rounded-[0.5cqw] pl-[3cqw] pr-[1cqw] py-[0.8cqw] text-[1.3cqw] outline-none border transition-colors bg-white/10"
                                    : isLayout3
                                        ? "tablet-toc-search flex-1 min-w-0 pl-[0.5cqw] pr-[0.8cqw] py-[0.5cqw] text-[0.9cqw] outline-none bg-transparent font-medium leading-tight"
                                        : isLayout2
                                            ? "w-full rounded-[0.8cqw] pl-[2.8cqw] pr-[0.8cqw] py-[0.6cqw] text-[1cqw] outline-none transition-colors placeholder:text-white/50 text-white"
                                            : "w-full rounded-full pl-[4cqw] pr-[1.5cqw] py-[0.8cqw] text-[1.4cqw] outline-none border transition-colors"}
                            style={isLayout6
                                ? { color: getLayoutColor('toolbar-text-main', '#FFFFFF'), borderColor: 'rgba(255, 255, 255, 0.15)' }
                                : isLayout5
                                    ? { color: getLayoutColorRgba('toc-text', '85, 85, 85', 1), backgroundColor: getLayoutColorAlpha('toc-text', '85,85,85', 0.05), borderColor: getLayoutColorAlpha('toc-text', '85,85,85', 0.2) }
                                    : (isLayout3 || isLayout4 || isLayout6 || isLayout6)
                                        ? { color: getLayoutColor('toc-text', '#555555'), backgroundColor: (isLayout6 || isLayout6) ? getLayoutColorAlpha('toc-text', '85,85,85', 0.05) : undefined, borderColor: (isLayout4 || isLayout6 || isLayout6) ? getLayoutColorAlpha('toc-text', '85,85,85', 0.2) : undefined }
                                        : isLayout2
                                            ? {
                                                backgroundColor: getLayoutColorAlpha('toc-text', '255, 255, 255', 0.12),
                                                border: `1px solid ${getLayoutColorAlpha('toc-text', '255, 255, 255', 0.22)}`,
                                                color: getLayoutColor('toc-text', '#FFFFFF'),
                                                boxShadow: 'inset 0 1px 4px rgba(0,0,0,0.08)'
                                            }
                                            : { backgroundColor: getLayoutColorAlpha('toc-text', '255, 255, 255', getLayoutOpacity('toc-text', 1) * 0.15), borderColor: getLayoutColorAlpha('toc-text', '255, 255, 255', getLayoutOpacity('toc-text', 1) * 0.25), color: getLayoutColor('toc-text', '#FFFFFF') }
                            }
                        />
                    </div>
                )}


                <div className={isLayout5 ? "relative z-10 flex-1 max-h-[16cqw] overflow-y-auto pb-[1cqw]" : isLayout6 ? "flex-1 max-h-[18cqw] overflow-y-auto px-[1.5cqw] pb-[2cqw]" : isLayout4 ? "flex-1 overflow-y-auto px-[1.5cqw] pb-[2cqw]" : isLayout3 ? "flex-1 max-h-[15cqw] overflow-y-auto pb-[1cqw]" : isLayout2 ? "flex-1 max-h-[16cqw] overflow-y-auto pb-[1cqw]" : "flex-1 max-h-[16cqw] overflow-y-auto px-[1.5cqw] pb-[2cqw]"} style={{ scrollbarWidth: 'thin', scrollbarColor: 'rgba(255,255,255,0.3) transparent' }}>
                    {filteredContent.length > 0 ? (
                        filteredContent.map((heading, hIdx) => (
                            <React.Fragment key={heading.id || hIdx}>
                                <div
                                    className={isLayout5 ? "flex items-center justify-between px-[1cqw] py-[0.8cqw] hover:bg-black/5 rounded-[0.6cqw] transition-colors cursor-pointer group" : (isLayout4 || isLayout6 || isLayout6) ? "flex items-center justify-between px-[1.5cqw] py-[1cqw] hover:bg-black/5 rounded-[0.5cqw] transition-colors cursor-pointer group" : isLayout3 ? "flex items-center justify-between px-[1cqw] py-[0.8cqw] rounded-[0.6cqw] transition-colors cursor-pointer group hover:opacity-80" : "flex items-center justify-between px-[1.5cqw] py-[0.8cqw] hover:bg-white/10 rounded-[0.8cqw] transition-colors cursor-pointer group"}
                                    style={isLayout5 ? { color: getLayoutColorRgba('toc-text', '85, 85, 85', 1) } : { color: getLayoutColor('toc-text', '#FFFFFF') }}
                                    onClick={() => {
                                        speakText(heading.title || heading.label); onNavigate(heading.page - 1);
                                        onClose();
                                    }}
                                >
                                    <div className="flex items-center gap-[1cqw] truncate flex-1 min-w-0">
                                        <span className={isLayout5 ? "text-[1.2cqw] font-bold truncate" : (isLayout6 || isLayout6 || isLayout4) ? "text-[1.4cqw] font-bold truncate" : isLayout3 ? "text-[1cqw] font-bold truncate" : isLayout2 ? "text-[1.1cqw] font-bold truncate" : "text-[1.5cqw] font-bold truncate"}>
                                            {addSerialNumberHeading && <span className="mr-[0.5cqw]">{hIdx + 1}.</span>}
                                            {heading.title || heading.label}
                                        </span>
                                    </div>
                                    {addPageNumber && (
                                        <span className={isLayout5 ? "text-[1cqw] font-bold flex-shrink-0 ml-[1cqw] tabular-nums opacity-80" : isLayout3 ? "text-[0.9cqw] font-bold flex-shrink-0 ml-[1cqw] tabular-nums opacity-80" : isLayout2 ? "text-[1cqw] font-bold flex-shrink-0 ml-[1cqw] tabular-nums opacity-80" : "text-[1.4cqw] font-bold flex-shrink-0 ml-[1cqw] tabular-nums opacity-80"}>
                                            {heading.page < 10 ? `0${heading.page}` : heading.page}
                                        </span>
                                    )}
                                </div>

                                {heading.subheadings?.map((sub, sIdx) => (
                                    <div
                                        key={sub.id || sIdx}
                                        className={isLayout5 ? "flex items-center justify-between px-[1cqw] py-[0.6cqw] ml-[1.5cqw] hover:bg-black/5 rounded-[0.5cqw] transition-colors cursor-pointer group" : (isLayout4 || isLayout6 || isLayout6) ? "flex items-center justify-between px-[1.5cqw] py-[0.6cqw] ml-[2cqw] hover:bg-black/5 rounded-[0.5cqw] transition-colors cursor-pointer group" : isLayout3 ? "flex items-center justify-between px-[1cqw] py-[0.6cqw] ml-[1.5cqw] rounded-[0.5cqw] transition-colors cursor-pointer group hover:opacity-80" : "flex items-center justify-between px-[1.5cqw] py-[0.6cqw] ml-[2cqw] hover:bg-white/10 rounded-[0.5cqw] transition-colors cursor-pointer group text-white/90"}
                                        style={isLayout5 ? { color: getLayoutColorRgba('toc-text', '85, 85, 85', 1), opacity: 0.9 } : (isLayout3 || isLayout4 || isLayout6 || isLayout6) ? { color: getLayoutColor('toc-text', '#555555'), opacity: 0.9 } : {}}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            speakText(sub.title || sub.label); onNavigate(sub.page - 1);
                                            onClose();
                                        }}
                                    >
                                        <div className="flex items-center gap-[1cqw] truncate flex-1 min-w-0">
                                            <span className={isLayout5 ? "text-[1.1cqw] font-normal truncate" : (isLayout4 || isLayout6 || isLayout6) ? "text-[1.3cqw] font-normal truncate" : isLayout3 ? "text-[0.9cqw] font-normal truncate" : isLayout2 ? "text-[0.9cqw] font-normal truncate" : "text-[1.3cqw] font-normal truncate"}>
                                                {addSerialNumberSubheading && <span className="mr-[0.5cqw]">{hIdx + 1}.{sIdx + 1}</span>}
                                                {sub.title || sub.label}
                                            </span>
                                        </div>
                                        {addPageNumber && (
                                            <span className={isLayout5 ? "text-[0.9cqw] font-medium flex-shrink-0 ml-[1cqw] tabular-nums opacity-70" : (isLayout4 || isLayout6 || isLayout6) ? "text-[1.2cqw] font-medium flex-shrink-0 ml-[1cqw] tabular-nums opacity-60" : isLayout3 ? "text-[0.8cqw] font-bold flex-shrink-0 ml-[1cqw] tabular-nums opacity-70" : isLayout2 ? "text-[0.8cqw] font-bold flex-shrink-0 ml-[1cqw] tabular-nums opacity-70" : "text-[1.2cqw] font-bold flex-shrink-0 ml-[1cqw] tabular-nums opacity-70"}>
                                                {sub.page < 10 ? `0${sub.page}` : sub.page}
                                            </span>
                                        )}
                                    </div>
                                ))}
                            </React.Fragment>
                        ))
                    ) : (
                        <div className={isLayout6 ? "flex flex-col items-center justify-center py-[10cqw] select-none font-bold" : isLayout5 ? "flex flex-col items-center justify-center py-[4cqw] select-none font-medium" : isLayout4 ? "flex flex-col items-center justify-center py-[10cqw] select-none font-medium" : isLayout3 ? "flex flex-col items-center justify-center py-[2cqw] select-none font-medium" : isLayout2 ? "flex flex-col items-center justify-center py-[2cqw] opacity-70 select-none text-white font-bold tracking-wide" : "flex flex-col items-center justify-center py-[4cqw] select-none font-semibold"} style={isLayout6 ? { color: getLayoutColor('toolbar-text-main', '#FFFFFF'), opacity: 0.6 } : isLayout5 ? { color: getLayoutColorRgba('toc-text', '85, 85, 85', 1), opacity: 0.7 } : (isLayout3 || isLayout4) ? { color: getLayoutColor('toc-text', '#555555'), opacity: 0.7 } : { color: getLayoutColor('toc-text', '#FFFFFF'), opacity: getLayoutOpacity('toc-text', 1) * 0.7 }}>
                            {isLayout6 && (
                                <Icon icon="fluent:text-bullet-list-24-filled" className="w-[4cqw] h-[4cqw] mb-[2cqw] opacity-40" />
                            )}
                            <span className={(isLayout6) ? "text-[1.4cqw]" : isLayout5 ? "text-[1.2cqw]" : isLayout4 ? "text-[1.4cqw]" : isLayout3 ? "text-[1.1cqw]" : isLayout2 ? "text-[1cqw]" : "text-[1.4cqw]"} style={isLayout2 ? { textShadow: '0 1px 2px rgba(0,0,0,0.2)' } : {}}>
                                {isLayout5 ? 'No content' : 'No Table of Contents'}
                            </span>
                        </div>
                    )}
                </div>
                </div>
                </div>
            </div>
        </div>
    );
};

export default TabletTableOfContentsPopup;
