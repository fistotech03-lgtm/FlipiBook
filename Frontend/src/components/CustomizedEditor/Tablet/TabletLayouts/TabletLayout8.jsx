import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Icon } from '@iconify/react';
import { motion, AnimatePresence } from 'framer-motion';
import TabletTableOfContentsPopup from './TabletTableOfContentsPopup';
import TabletProfilePopup from './TabletProfilePopup';
import ShareModal from '../../../ShareModal';
import BrandLogo from '../../common/BrandLogo';
import PageThumbnail from '../../common/PageThumbnail';
import useTabletThumbnailSize, { isPdfBook } from './useTabletThumbnailSize';

const hexToRgb = (hex) => {
    if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) return '255, 255, 255';
    const r = parseInt(hex.slice(1, 3), 16) || 0;
    const g = parseInt(hex.slice(3, 5), 16) || 0;
    const b = parseInt(hex.slice(5, 7), 16) || 0;
    return `${r}, ${g}, ${b}`;
};

const isLightHex = (hex) => {
    if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) return false;
    const h = hex.replace('#', '');
    const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
    const r = parseInt(full.slice(0, 2), 16) || 0;
    const g = parseInt(full.slice(2, 4), 16) || 0;
    const b = parseInt(full.slice(4, 6), 16) || 0;
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.72;
};

const getLayoutColor = (id, defaultColor) =>
    `rgba(var(--${id}-rgb, ${hexToRgb(defaultColor)}), var(--${id}-opacity, 1))`;

const getLayoutColorRgba = (tokenId, defaultRgb, defaultOpacity) => {
    return `rgba(var(--${tokenId}-rgb, ${defaultRgb}), var(--${tokenId}-opacity, ${defaultOpacity}))`;
};

const ToolbarBtn = ({ id, icon, label, onClick, bg, color, addTextBelowIcons = false, textFont, textColor, hideTooltip = false }) => (
    <div className="relative group flex flex-col items-center justify-start">
        <button
            id={id}
            onClick={onClick}
            className="flex items-center justify-center rounded-full transition-transform hover:scale-110 active:scale-95 shadow-sm"
            style={{ backgroundColor: bg || '#555555', color: color || getLayoutColor('toolbar-text-main', '#FFFFFF'), width: '3cqw', height: '3cqw' }}
        >
            <Icon icon={icon} className="w-[1.6cqw] h-[1.6cqw]" color={color || getLayoutColor('toolbar-text-main', '#FFFFFF')} />
        </button>
        {label && (
            <span
                className={`text-[0.8cqw] font-semibold leading-tight text-center whitespace-nowrap mt-[0.2cqw] ${addTextBelowIcons ? 'opacity-100' : 'opacity-0 pointer-events-none'
                    }`}
                style={{ color: textColor || bg || '#555555', fontFamily: textFont }}
            >
                {label}
            </span>
        )}
        {!addTextBelowIcons && !hideTooltip && label && (
            <div
                className="absolute top-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]"
                style={{
                    background: 'rgba(10, 10, 12, 0.65)',
                    backdropFilter: 'blur(20px)',
                    WebkitBackdropFilter: 'blur(20px)',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    color: '#ffffff',
                    padding: '0.3cqw 0.8cqw',
                    borderRadius: '0.4cqw',
                    fontSize: '0.85cqw',
                    fontWeight: 600,
                    boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)',
                    fontFamily: textFont
                }}
            >
                {label}
                <div
                    className="absolute bottom-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-b-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]"
                    style={{ borderBottomColor: 'rgba(10, 10, 12, 0.65)' }}
                />
            </div>
        )}
    </div>
);

const TabletLayout8 = ({
    children,
    settings,
    bookName,
    searchQuery,
    setSearchQuery,
    handleQuickSearch,
    setShowThumbnailBarMemo,
    setShowTOCMemo,
    setShowProfilePopup,
    showProfilePopup,
    logoSettings,
    currentPage,
    pagesCount,
    pages,
    bookRef,
    showThumbnailBar,
    currentZoom = 1,
    setCurrentZoom,
    handleZoomIn,
    handleZoomOut,
    resetZoom,
    maxZoom = 2,
    twoClickToZoom = false,
    zoomPan = { x: 0, y: 0 },
    setZoomPan,
    onPageClick,
    handleShare,
    handleDownload,
    handleFullScreen,
    isFullscreen,
    isMuted,
    setIsMuted,
    showSoundPopup,
    setShowSoundPopupMemo,
    profileSettings,
    setShowGalleryPopupMemo,
    showGalleryPopup,
    showTOC,
    backgroundStyle,
    showExportPopup,
    setShowExportPopupMemo,
    setIsPlaying,
    isAutoFlipping,
    offset = 0,
    currentBook,
    activeLayout
}) => {
    const { containerRef: tabletContainerRef, pageWidth, pageHeight, isLandscapeBook, getSpreadMetrics } = useTabletThumbnailSize(children);
    const isPdfProject = isPdfBook({ currentBook, settings, pages });
    const [localSearchQuery, setLocalSearchQuery] = useState(searchQuery || '');
    const [isShareOpen, setIsShareOpen] = useState(false);
    const [recommendations, setRecommendations] = useState([]);
    const [showSuggestions, setShowSuggestions] = useState(false);
    const [inputPage, setInputPage] = useState(currentPage + 1);

    useEffect(() => {
        setInputPage(currentPage + 1);
    }, [currentPage]);
    const [canScrollLeft, setCanScrollLeft] = useState(false);
    const [canScrollRight, setCanScrollRight] = useState(true);
    const [thumbBtnCenterCqw, setThumbBtnCenterCqw] = useState(28.3);
    const [thumbPanelTopCqw, setThumbPanelTopCqw] = useState(null);
    const scrollRef = useRef(null);

    const checkScroll = () => {
        if (scrollRef.current) {
            const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
            setCanScrollLeft(scrollLeft > 0);
            setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 1);
        }
    };

    useEffect(() => {
        checkScroll();
        const timer = setTimeout(checkScroll, 80);
        window.addEventListener('resize', checkScroll);
        return () => {
            clearTimeout(timer);
            window.removeEventListener('resize', checkScroll);
        };
    }, [pages, showThumbnailBar]);

    useEffect(() => {
        if (!showThumbnailBar) return;
        const syncThumbCenter = () => {
            const btnEl = document.getElementById('layout8-tablet-thumbnails-btn');
            const rootEl = tabletContainerRef.current;
            if (btnEl && rootEl) {
                const btnRect = btnEl.getBoundingClientRect();
                const rootRect = rootEl.getBoundingClientRect();
                if (rootRect.width > 0) {
                    setThumbBtnCenterCqw(((btnRect.left - rootRect.left + btnRect.width / 2) / rootRect.width) * 100);
                    const btnCenterYCqw = ((btnRect.top - rootRect.top + btnRect.height / 2) / rootRect.width) * 100;
                    setThumbPanelTopCqw(btnCenterYCqw - (39 / 195) * 16);
                }
            }
        };
        syncThumbCenter();
        const rootEl = tabletContainerRef.current;
        const ro = rootEl && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncThumbCenter) : null;
        if (ro && rootEl) ro.observe(rootEl);
        window.addEventListener('resize', syncThumbCenter);
        return () => {
            if (ro) ro.disconnect();
            window.removeEventListener('resize', syncThumbCenter);
        };
    }, [showThumbnailBar, settings, tabletContainerRef]);

    const scroll = (direction) => {
        if (scrollRef.current) {
            const step = Math.max(200, scrollRef.current.clientWidth * 0.75);
            const scrollAmount = direction === 'left' ? -step : step;
            scrollRef.current.scrollBy({ left: scrollAmount, behavior: 'smooth' });
            setTimeout(checkScroll, 350);
        }
    };

    const spreads = useMemo(() => {
        const result = [];
        if (pages && pages.length > 0) {
            result.push({ pages: [pages[0]], indices: [0], label: "Page 1" });
            for (let i = 1; i < pages.length; i += 2) {
                const spreadIndices = [i];
                const spreadPages = [pages[i]];
                if (i + 1 < pages.length) {
                    spreadIndices.push(i + 1);
                    spreadPages.push(pages[i + 1]);
                }
                result.push({
                    pages: spreadPages,
                    indices: spreadIndices,
                    label: spreadIndices.length === 1 ? `Page ${spreadIndices[0] + 1}` : `Page ${spreadIndices[0] + 1}-${spreadIndices[1] + 1}`
                });
            }
        }
        return result;
    }, [pages]);

    const handleSearchKeyDown = (e) => {
        if (e.key === 'Enter') {
            setSearchQuery(localSearchQuery);
            handleQuickSearch(localSearchQuery);
        }
    };

    const handleContactClick = (e, contact) => {
        e.stopPropagation();
        const value = contact.value?.trim();
        if (!value) return;

        const isEmail = contact.type === 'email' || value.includes('@');
        const isPhone = contact.type === 'phone' || /^[+\d\s-]+$/.test(value);

        if (isEmail) {
            if (value.startsWith('mailto:')) {
                window.location.href = value;
            } else {
                window.location.href = `mailto:${value}`;
            }
        }
        else if (isPhone) {
            window.location.href = `tel:${value}`;
        }
        else {
            const url = value.startsWith('http') ? value : `https://${value}`;
            window.open(url, '_blank', 'noopener,noreferrer');
        }
    };

    const totalPages = pagesCount;
    const rawLayoutColors = settings?.Layouts?.layoutColors || settings?.layoutColors;
    const layoutColorsArr = Array.isArray(rawLayoutColors) ? rawLayoutColors : (rawLayoutColors?.[activeLayout || 8] || rawLayoutColors?.[8] || []);
    const toolbarBgHex = rawLayoutColors?.toolbarColor?.primary || layoutColorsArr.find(c => c && c.id === 'toolbar-bg')?.hex || '#555555';
    const primaryColor = getLayoutColor('toolbar-bg', '#555555');
    const secondaryColor = getLayoutColor('toolbar-text-main', '#FFFFFF');
    const popupBgColor = getLayoutColor('dropdown-bg', '#555555');
    const popupTextColor = getLayoutColor('dropdown-text', '#FFFFFF');
    const resolvedPopupBgHex = rawLayoutColors?.popupColor?.primary || layoutColorsArr.find(c => c && (c.id === 'toc-bg' || c.id === 'dropdown-bg'))?.hex || '#555555';
    const resolvedPopupTextHex = rawLayoutColors?.popupColor?.secondary || layoutColorsArr.find(c => c && (c.id === 'toc-text' || c.id === 'dropdown-text'))?.hex || '#FFFFFF';
    const thumbBgFill = (() => {
        const tocItem = layoutColorsArr.find(c => c && c.id === 'toc-bg');
        if (tocItem?.hex) return tocItem.hex;
        const dropItem = layoutColorsArr.find(c => c && c.id === 'dropdown-bg');
        if (dropItem?.hex) return dropItem.hex;
        if (rawLayoutColors?.popupColor?.primary) return rawLayoutColors.popupColor.primary;
        return 'rgb(var(--toc-bg-rgb, var(--dropdown-bg-rgb, 85, 85, 85)))';
    })();
    const thumbBgOpacity = (() => {
        const tocItem = layoutColorsArr.find(c => c && c.id === 'toc-bg');
        if (tocItem && tocItem.opacity !== undefined) return String((tocItem.opacity / 100) * 0.8);
        const dropItem = layoutColorsArr.find(c => c && c.id === 'dropdown-bg');
        if (dropItem && dropItem.opacity !== undefined) return String((dropItem.opacity / 100) * 0.8);
        return 'calc(var(--toc-bg-opacity, var(--dropdown-bg-opacity, 1)) * 0.8)';
    })();
    const thumbArrowColor = isLightHex(resolvedPopupBgHex)
        ? (resolvedPopupTextHex.toUpperCase() === '#FFFFFF' ? '#2D2D2D' : getLayoutColor('dropdown-text', '#2D2D2D'))
        : getLayoutColor('dropdown-text', '#FFFFFF');
    const labelColor = isLightHex(toolbarBgHex) ? secondaryColor : primaryColor;
    const addTextBelowIcons = settings?.toolbar?.addTextBelowIcons ?? false;
    const isAnyPopupOpen = Boolean(showTOC || showThumbnailBar || showGalleryPopup || showProfilePopup || showSoundPopup || showExportPopup || isShareOpen);
    const textFont = settings?.navigation?.addTextToIconsSettings?.font || settings?.addTextToIconsSettings?.font || settings?.toolbar?.textProperties?.font || 'Arial';

    const tabletThumbConfig = useMemo(() => {
        const { singleWidthCqw } = getSpreadMetrics({
            baseHeightCqw: isLandscapeBook ? 4.8 : 5.5,
            maxSpreadWidthCqw: 12.5,
            pagesInSpread: 2
        });
        const cardWidthCqw = singleWidthCqw * 2 + 0.6;
        const showArrows = (pages?.length || 0) > 7;
        const visibleCount = Math.max(1, Math.min(spreads.length || 1, 4));
        const gapTotalCqw = Math.max(0, visibleCount - 1) * 1.2;
        const arrowsWidthCqw = showArrows ? 5.2 : 0;
        const panelWidthCqw = Math.max(14, visibleCount * cardWidthCqw + gapTotalCqw + 5.0 + arrowsWidthCqw);

        const leftCqw = Math.max(2, Math.min(98 - panelWidthCqw, thumbBtnCenterCqw - panelWidthCqw / 2));
        const svgH = 195;
        const svgW = Math.max(140, Math.round(panelWidthCqw * (svgH / 16)));
        const rawBumpX = (thumbBtnCenterCqw - leftCqw) * (svgH / 16);
        const bumpX = Math.max(67, Math.min(svgW - 67, rawBumpX));
        const cy = 39;
        const R = 27;
        const k = 0.55228475 * R;
        const lx = bumpX - R;
        const rx = bumpX + R;

        const svgPath = `M0 87C0 75.9543 8.95431 67 20 67H${(lx - 22).toFixed(2)}C${(lx - 6).toFixed(2)} 67 ${lx.toFixed(2)} 57 ${lx.toFixed(2)} 45V${cy}C${lx.toFixed(2)} ${(cy - k).toFixed(2)} ${(bumpX - k).toFixed(2)} ${cy - R} ${bumpX.toFixed(2)} ${cy - R}C${(bumpX + k).toFixed(2)} ${cy - R} ${rx.toFixed(2)} ${(cy - k).toFixed(2)} ${rx.toFixed(2)} ${cy}V45C${rx.toFixed(2)} 57 ${(rx + 6).toFixed(2)} 67 ${(rx + 22).toFixed(2)} 67H${(svgW - 20).toFixed(2)}C${(svgW - 8.954).toFixed(2)} 67 ${svgW.toFixed(2)} 75.9543 ${svgW.toFixed(2)} 87V175C${svgW.toFixed(2)} 186.046 ${(svgW - 8.954).toFixed(2)} 195 ${(svgW - 20).toFixed(2)} 195H20C8.9543 195 0 186.046 0 175V87Z`;

        return {
            showArrows,
            panelWidthCqw,
            leftCqw,
            svgW,
            svgH,
            svgPath,
        };
    }, [getSpreadMetrics, isLandscapeBook, pages?.length, spreads.length, thumbBtnCenterCqw]);

    return (
        <div ref={tabletContainerRef} className="flex flex-col w-full h-full min-h-0 overflow-hidden font-sans relative" style={{ ...backgroundStyle, backgroundColor: 'transparent', containerType: 'size' }}>

            {/* Click-away Overlay for Search Suggestions */}
            {showSuggestions && recommendations.length > 0 && (
                <div
                    className="absolute inset-0 z-[45] pointer-events-auto"
                    onClick={() => setShowSuggestions(false)}
                />
            )}

            {/* Top Bar (Floating) */}
            <div className="absolute top-[3.7cqh] left-[2cqw] right-[2cqw] flex items-center justify-between z-[200] pointer-events-none">

                {/* Left: Search Bar */}
                <div className="w-[18cqw] pointer-events-auto">
                    {(settings?.interaction?.search ?? true) && !isPdfProject && (
                        <div
                            className="flex items-center px-[1.5cqw] py-[0.8cqh] rounded-full shadow-md transition-all relative"
                            style={{
                                backgroundColor: showSuggestions && recommendations.length > 0 ? '#FFFFFF' : getLayoutColor('search-bg-v2', '#FFFFFF')
                            }}
                        >
                            <Icon
                                icon="ph:magnifying-glass-regular"
                                className="w-[1.6cqw] h-[1.6cqw]"
                                style={{ color: getLayoutColor('search-text-v1', '#555555') }}
                            />
                            <input
                                type="text" autoComplete="off" spellCheck="false" autoCorrect="off"
                                value={localSearchQuery}
                                onChange={(e) => {
                                    const val = e.target.value;
                                    setLocalSearchQuery(val);
                                    setShowSuggestions(true);
                                    if (val.trim().length >= 1) {
                                        const results = [];
                                        const lowerQuery = val.trim().toLowerCase();
                                        pages.forEach((page, index) => {
                                            const text = (page.html || page.content || '').replace(/<[^>]*>/g, ' ');
                                            const words = text.split(/\s+/).filter(Boolean);
                                            for (let i = 0; i < words.length; i++) {
                                                const cleanWord = words[i].replace(/[^a-zA-Z0-9-]/g, '');
                                                if (cleanWord.length >= val.trim().length && cleanWord.toLowerCase().startsWith(lowerQuery)) {
                                                    const nextWords = words.slice(i + 1, i + 3).join(' ').replace(/[^a-zA-Z0-9- ]/g, '');
                                                    const greyPart = nextWords.length > 12 ? nextWords.substring(0, 12) + '...' : nextWords + '...';
                                                    results.push({
                                                        boldPart: cleanWord,
                                                        greyPart: ' ' + greyPart,
                                                        pageNumber: index + 1
                                                    });
                                                }
                                            }
                                        });
                                        const uniqueResults = [];
                                        const seen = new Set();
                                        for (const r of results) {
                                            const key = r.boldPart + r.greyPart;
                                            if (!seen.has(key)) {
                                                seen.add(key);
                                                uniqueResults.push(r);
                                            }
                                        }
                                        setRecommendations(uniqueResults.slice(0, 4));
                                    } else {
                                        setRecommendations([]);
                                    }
                                }}
                                onFocus={() => { if (recommendations.length > 0) setShowSuggestions(true); }}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        setSearchQuery(localSearchQuery);
                                        handleQuickSearch(localSearchQuery);
                                        setRecommendations([]);
                                        setShowSuggestions(false);
                                    }
                                }}
                                placeholder="Quick Search..."
                                className="bg-transparent border-0 outline-none w-full ml-[0.8cqw] font-medium text-[1.4cqw]"
                                style={{ color: getLayoutColor('search-text-v1', '#555555') }}
                            />
                            <AnimatePresence>
                                {showSuggestions && recommendations.length > 0 && (
                                    <motion.div
                                        initial={{ opacity: 0, y: -5 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -5 }}
                                        className="absolute top-full mt-[1cqw] left-0 w-full bg-white rounded-[1cqw] shadow-lg border border-black/10 z-[100] overflow-hidden pointer-events-auto"
                                    >
                                        <div className="flex flex-col py-[1cqw]">
                                            <div className="px-[1.5cqw] mb-[0.5cqw]">
                                                <span className="text-black/60 font-medium text-[1.2cqw]">Suggestions</span>
                                            </div>
                                            {recommendations.map((rec, idx) => (
                                                <button
                                                    key={idx}
                                                    className="flex items-center justify-between px-[1.5cqw] py-[0.8cqw] hover:bg-black/5 transition-colors text-left"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        onPageClick(rec.pageNumber - 1);
                                                        setRecommendations([]);
                                                        setShowSuggestions(false);
                                                        setLocalSearchQuery(rec.boldPart);
                                                    }}
                                                >
                                                    <div className="flex-1 truncate mr-[1cqw]">
                                                        <span className="text-black font-medium text-[1.3cqw]">{rec.boldPart}</span>
                                                        <span className="text-black/50 text-[1.3cqw]">{rec.greyPart}</span>
                                                    </div>
                                                    <span className="text-black/50 font-medium text-[1.2cqw] whitespace-nowrap">Pg {rec.pageNumber}</span>
                                                </button>
                                            ))}
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>
                    )}
                </div>

                {/* Center: Tools Container */}
                <div className="absolute left-[51%] -translate-x-1/2 flex items-center gap-[1.2cqw] pointer-events-auto">

                    {/* Block 1: Navigation & Media */}
                    <div className="flex items-center gap-[1.35cqw]">
                        {(settings?.navigation?.tableOfContents ?? true) && (
                            <ToolbarBtn
                                id="layout8-tablet-toc-btn"
                                icon="fluent:text-bullet-list-24-filled"
                                label="TOC"
                                onClick={() => { setIsShareOpen(false); setShowTOCMemo?.(!showTOC); }}
                                bg={showTOC ? popupTextColor : primaryColor}
                                color={showTOC ? popupBgColor : secondaryColor}
                                addTextBelowIcons={addTextBelowIcons}
                                textFont={textFont}
                                textColor={labelColor}
                                hideTooltip={isAnyPopupOpen}
                            />
                        )}
                        {(settings?.navigation?.pageThumbnails ?? true) && (
                            <ToolbarBtn
                                id="layout8-tablet-thumbnails-btn"
                                icon="ph:squares-four-fill"
                                label="Thumbnails"
                                onClick={() => { setIsShareOpen(false); setShowThumbnailBarMemo?.(!showThumbnailBar); }}
                                bg={showThumbnailBar ? popupTextColor : primaryColor}
                                color={showThumbnailBar ? popupBgColor : secondaryColor}
                                addTextBelowIcons={addTextBelowIcons}
                                textFont={textFont}
                                textColor={labelColor}
                                hideTooltip={isAnyPopupOpen}
                            />
                        )}
                        {(settings?.media?.autoFlip ?? true) && (
                            <ToolbarBtn
                                icon={isAutoFlipping ? 'ph:pause-fill' : 'ph:play-fill'}
                                label={isAutoFlipping ? 'Pause' : 'Play'}
                                onClick={() => setIsPlaying?.(!isAutoFlipping)}
                                bg={primaryColor}
                                addTextBelowIcons={addTextBelowIcons}
                                textFont={textFont}
                                textColor={labelColor}
                                hideTooltip={isAnyPopupOpen}
                            />
                        )}
                        {(settings?.toolbar?.gallery ?? settings?.interaction?.gallery ?? true) && (
                            <ToolbarBtn
                                icon="clarity:image-gallery-solid"
                                label="Gallery"
                                onClick={() => { setIsShareOpen(false); setShowGalleryPopupMemo?.(!showGalleryPopup); }}
                                bg={primaryColor}
                                addTextBelowIcons={addTextBelowIcons}
                                textFont={textFont}
                                textColor={labelColor}
                                hideTooltip={isAnyPopupOpen}
                            />
                        )}
                        <div className="relative" id="layout8-sound-icon-anchor">
                            {(settings?.audio?.backgroundAudio ?? settings?.audio?.audio ?? settings?.media?.backgroundAudio ?? settings?.media?.audio ?? true) && (
                                <ToolbarBtn
                                    id="layout8-tablet-sound-btn"
                                    icon={isMuted ? "solar:music-notes-bold-duotone" : "solar:music-notes-bold"}
                                    label="Sound"
                                    onClick={(e) => { e.stopPropagation(); setIsShareOpen(false); setShowSoundPopupMemo?.(!showSoundPopup); }}
                                    bg={showSoundPopup ? popupTextColor : primaryColor}
                                    color={showSoundPopup ? popupBgColor : secondaryColor}
                                    addTextBelowIcons={addTextBelowIcons}
                                    textFont={textFont}
                                    textColor={labelColor}
                                    hideTooltip={isAnyPopupOpen}
                                />
                            )}
                        </div>
                    </div>

                    {/* Divider */}
                    {(settings?.viewing?.zoom ?? settings?.toolbar?.zoom ?? true) && (
                        <div className="w-[1.5px] h-[2cqw] rounded-full mx-[0.1cqw]" style={{ backgroundColor: 'rgba(255,255,255,0.4)' }}></div>
                    )}

                    {/* Block 2: Zoom */}
                    {(settings?.viewing?.zoom ?? settings?.toolbar?.zoom ?? true) && (
                        <div className="min-w-[17.4cqw] flex flex-col items-center justify-start">
                            <div
                                className="flex items-center gap-[0.45cqw] rounded-full h-[3.1cqw] px-[0.35cqw] backdrop-blur-sm border border-white/25 shadow-sm"
                                style={{ backgroundColor: getLayoutColorRgba('toolbar-bg', '85, 85, 85', 0.28) }}
                            >
                                <div className="relative group flex items-center justify-center">
                                    <button
                                        onClick={() => handleZoomOut ? handleZoomOut() : setCurrentZoom?.(Math.max(0.5, Math.round(((currentZoom || 1) - 0.1) * 100) / 100))}
                                        className="w-[2.4cqw] h-[2.4cqw] rounded-full flex items-center justify-center transition-transform hover:scale-110 active:scale-95 shadow-sm"
                                        style={{ backgroundColor: primaryColor, color: secondaryColor }}
                                        aria-label="Zoom Out"
                                    >
                                        <Icon icon="ph:magnifying-glass-minus-bold" className="w-[1.35cqw] h-[1.35cqw]" />
                                    </button>
                                    {!addTextBelowIcons && !isAnyPopupOpen && (
                                        <div
                                            className="absolute top-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]"
                                            style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}
                                        >
                                            Zoom Out
                                            <div className="absolute bottom-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-b-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderBottomColor: 'rgba(10, 10, 12, 0.65)' }} />
                                        </div>
                                    )}
                                </div>
                                <span className="text-[1.25cqw] font-bold min-w-[3.2cqw] text-center leading-none whitespace-nowrap" style={{ color: secondaryColor, textShadow: '0 1px 2px rgba(0,0,0,0.25)' }}>
                                    {Math.round((currentZoom || 1) * 100)}%
                                </span>
                                <div className="relative group flex items-center justify-center">
                                    <button
                                        onClick={() => handleZoomIn ? handleZoomIn() : setCurrentZoom?.(Math.min(Math.min(2, Math.max(1, Number(maxZoom ?? settings?.viewing?.zoomSettings?.maximumZoom ?? settings?.toolbar?.maximumZoom ?? 2) || 2)), Math.round(((currentZoom || 1) + 0.1) * 100) / 100))}
                                        className="w-[2.4cqw] h-[2.4cqw] rounded-full flex items-center justify-center transition-transform hover:scale-110 active:scale-95 shadow-sm"
                                        style={{ backgroundColor: primaryColor, color: secondaryColor }}
                                        aria-label="Zoom In"
                                    >
                                        <Icon icon="ph:magnifying-glass-plus-bold" className="w-[1.35cqw] h-[1.35cqw]" />
                                    </button>
                                    {!addTextBelowIcons && !isAnyPopupOpen && (
                                        <div
                                            className="absolute top-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]"
                                            style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}
                                        >
                                            Zoom In
                                            <div className="absolute bottom-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-b-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderBottomColor: 'rgba(10, 10, 12, 0.65)' }} />
                                        </div>
                                    )}
                                </div>
                                <button
                                    onClick={() => resetZoom ? resetZoom() : setCurrentZoom?.(1)}
                                    className="px-[0.95cqw] h-[2.4cqw] flex items-center justify-center rounded-full shadow-sm text-[1.15cqw] font-bold leading-none transition-transform hover:scale-105 active:scale-95"
                                    style={{ backgroundColor: secondaryColor, color: primaryColor }}
                                >
                                    Reset
                                </button>
                            </div>
                            <span
                                className={`text-[0.8cqw] font-semibold leading-tight text-center whitespace-nowrap mt-[0.2cqw] ${addTextBelowIcons ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
                                style={{ color: labelColor, fontFamily: textFont }}
                            >
                                Zoom
                            </span>
                        </div>
                    )}

                    {/* Divider */}
                    {((settings?.interaction?.share ?? settings?.shareExport?.share ?? true) || (settings?.interaction?.download ?? settings?.shareExport?.download ?? true) || (settings?.interaction?.fullScreen ?? settings?.viewing?.fullScreen ?? true)) && (
                        <div className="w-[1.5px] h-[2cqw] rounded-full mx-[0.1cqw]" style={{ backgroundColor: 'rgba(255,255,255,0.4)' }}></div>
                    )}

                    {/* Block 3: Actions */}
                    <div className="flex items-center gap-[1.35cqw]">

                        {(settings?.interaction?.share ?? settings?.shareExport?.share ?? true) && (
                            <ToolbarBtn
                                icon="mage:share-fill"
                                label="Share"
                                onClick={() => {
                                    setShowTOCMemo?.(false);
                                    setShowThumbnailBarMemo?.(false);
                                    setShowGalleryPopupMemo?.(false);
                                    setShowSoundPopupMemo?.(false);
                                    setShowProfilePopup?.(false);
                                    setShowExportPopupMemo?.(false);
                                    if (handleShare) handleShare(() => setIsShareOpen(true));
                                    else setIsShareOpen(true);
                                }}
                                bg={primaryColor}
                                addTextBelowIcons={addTextBelowIcons}
                                textFont={textFont}
                                textColor={labelColor}
                                hideTooltip={isAnyPopupOpen}
                            />
                        )}
                        {(settings?.interaction?.download ?? settings?.shareExport?.download ?? true) && (
                            <ToolbarBtn
                                icon="meteor-icons:download"
                                label="Download"
                                onClick={() => {
                                    setIsShareOpen(false);
                                    setShowTOCMemo?.(false);
                                    setShowThumbnailBarMemo?.(false);
                                    setShowGalleryPopupMemo?.(false);
                                    setShowSoundPopupMemo?.(false);
                                    setShowProfilePopup?.(false);
                                    setShowExportPopupMemo?.(false);
                                    handleDownload?.();
                                }}
                                bg={primaryColor}
                                addTextBelowIcons={addTextBelowIcons}
                                textFont={textFont}
                                textColor={labelColor}
                                hideTooltip={isAnyPopupOpen}
                            />
                        )}
                        {(settings?.interaction?.fullScreen ?? settings?.viewing?.fullScreen ?? true) && (
                            <ToolbarBtn
                                icon={isFullscreen ? "mingcute:fullscreen-exit-fill" : "lucide:fullscreen"}
                                label={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
                                onClick={handleFullScreen}
                                bg={primaryColor}
                                addTextBelowIcons={addTextBelowIcons}
                                textFont={textFont}
                                textColor={labelColor}
                                hideTooltip={isAnyPopupOpen}
                            />
                        )}
                    </div>

                </div>

                {/* Right: Brand Logo */}
                <div className="flex-1 flex justify-end items-center pointer-events-auto pr-[1cqw]">
                    <BrandLogo
                        logoSettings={logoSettings}
                        settings={settings}
                        isTablet={true}
                        theme="gray"
                    />
                </div>
            </div>

            {/* Main Content Area */}
            <div className="flex-1 min-h-0 flex items-center justify-center relative p-[4cqw] pt-[8cqh] pb-[10cqh] overflow-hidden">

                {showProfilePopup && (
                    <TabletProfilePopup
                        activeLayout={5}
                        profileSettings={profileSettings}
                        layoutColors={settings?.layoutColors}
                        handleContactClick={handleContactClick}
                        fallbackText="#555555"
                        onClose={() => setShowProfilePopup(false)}
                    />
                )}

                {/* The Actual Book Content */}
                <div
                    className="flex items-center justify-center shrink-0 z-20 relative"
                    style={{ translate: `${offset}px 0`, transition: 'translate 0.85s cubic-bezier(0.45, 0, 0.2, 1), transform 0.5s ease-out', transformOrigin: 'center center' }}
                >
                    {children}
                </div>
            </div>

            {/* Bottom Bar: Page Controls & Book Name */}
            <div className="absolute bottom-[3cqh] left-[2cqw] right-[2cqw] flex items-center justify-between z-50 pointer-events-none">

                {/* Left: Book Name */}
                <div className="flex-1 flex justify-start pointer-events-auto">
                    <span className="text-[1.5cqw] font-bold tracking-wide" style={{ color: primaryColor }}>
                        {/* bookName hidden */}
                    </span>
                </div>

                {/* Center: Page Controls */}
                <div className="flex items-center justify-center gap-[1.5cqw] pointer-events-auto shrink-0">

                    {/* First Page */}
                    {(settings?.navigation?.startEndNav ?? true) && (
                        <ToolbarBtn
                            icon="ph:skip-back-fill"
                            label="First"
                            onClick={() => onPageClick(0)}
                            bg={primaryColor}
                            addTextBelowIcons={addTextBelowIcons}
                            textFont={textFont}
                            textColor={labelColor}
                        />
                    )}

                    {/* Previous Page */}
                    {(settings?.navigation?.nextPrevButtons ?? true) && (
                        <ToolbarBtn
                            icon="ph:caret-left-fill"
                            label="Prev"
                            onClick={() => bookRef?.current?.pageFlip()?.flipPrev()}
                            bg={primaryColor}
                            addTextBelowIcons={addTextBelowIcons}
                            textFont={textFont}
                            textColor={labelColor}
                        />
                    )}

                    {/* Page Indicator Pill */}
                    {(settings?.navigation?.pageQuickAccess ?? true) && (
                        <div className="flex flex-col items-center justify-center">
                            <div
                                className="px-[2cqw] py-[0.8cqh] rounded-full shadow-md flex items-center justify-center min-w-[12cqw]"
                                style={{ backgroundColor: primaryColor }}
                            >
                                <span className="text-[1.4cqw] font-semibold flex items-center" style={{ color: secondaryColor }}>
                                    Page -
                                    <input
                                        type="text" autoComplete="off" spellCheck="false" autoCorrect="off"
                                        value={inputPage}
                                        onChange={(e) => setInputPage(e.target.value)}
                                        onBlur={() => {
                                            let p = parseInt(inputPage);
                                            if (isNaN(p) || p < 1) p = 1;
                                            if (p > totalPages) p = totalPages;
                                            setInputPage(p);
                                            if (p - 1 !== currentPage) {
                                                onPageClick(p - 1);
                                            }
                                        }}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                                e.target.blur();
                                            }
                                        }}
                                        className="mx-[0.5cqw] w-[3cqw] text-center bg-transparent outline-none border-none"
                                        style={{ color: secondaryColor }}
                                    />
                                    / {totalPages}
                                </span>
                            </div>
                            {addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-semibold leading-tight text-center whitespace-nowrap mt-[0.2cqw] opacity-0 pointer-events-none">
                                    Page
                                </span>
                            )}
                        </div>
                    )}

                    {/* Next Page */}
                    {(settings?.navigation?.nextPrevButtons ?? true) && (
                        <ToolbarBtn
                            icon="ph:caret-right-fill"
                            label="Next"
                            onClick={() => bookRef?.current?.pageFlip()?.flipNext()}
                            bg={primaryColor}
                            addTextBelowIcons={addTextBelowIcons}
                            textFont={textFont}
                            textColor={labelColor}
                        />
                    )}

                    {/* Last Page */}
                    {(settings?.navigation?.startEndNav ?? true) && (
                        <ToolbarBtn
                            icon="ph:skip-forward-fill"
                            label="Last"
                            onClick={() => onPageClick(pagesCount - 1)}
                            bg={primaryColor}
                            addTextBelowIcons={addTextBelowIcons}
                            textFont={textFont}
                            textColor={labelColor}
                        />
                    )}

                </div>

                {/* Right Spacer for balance */}
                <div className="flex-1 pointer-events-none"></div>
            </div>

            {/* Popups at root level for accurate coordinate alignment */}
            {showTOC && (
                <TabletTableOfContentsPopup
                    variant="layout8"
                    onClose={() => setShowTOCMemo?.(false)}
                    onNavigate={onPageClick}
                    settings={settings}
                    layoutColors={settings?.layoutColors}
                />
            )}

            {/* Thumbnail Bar */}
            {showThumbnailBar && (
                <>
                    {/* Invisible click-to-close overlay */}
                    <div
                        className="fixed inset-0 z-[149] cursor-default"
                        onClick={() => setShowThumbnailBarMemo(false)}
                    />
                    <div
                        id="layout8-thumb-panel"
                        className="absolute h-[16cqw] z-[150] pointer-events-auto flex flex-col"
                        style={{
                            width: `${tabletThumbConfig.panelWidthCqw}cqw`,
                            top: thumbPanelTopCqw !== null ? `${thumbPanelTopCqw}cqw` : '1.9cqh',
                            left: `${tabletThumbConfig.leftCqw}cqw`,
                        }}
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* SVG Background Layer */}
                        <div className="absolute inset-0 z-0 pointer-events-none drop-shadow-2xl">
                            <svg width="100%" height="100%" viewBox={`0 0 ${tabletThumbConfig.svgW} ${tabletThumbConfig.svgH}`} fill="none" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none">
                                <defs>
                                    <clipPath id="tablet-thumb-shape-clip" clipPathUnits="objectBoundingBox">
                                        <path transform={`scale(${1 / tabletThumbConfig.svgW}, ${1 / tabletThumbConfig.svgH})`} d={tabletThumbConfig.svgPath} />
                                    </clipPath>
                                </defs>
                                <path d={tabletThumbConfig.svgPath} fill={thumbBgFill} fillOpacity={thumbBgOpacity} />
                            </svg>
                        </div>

                        {/* Content Layer */}
                        <div
                            className="relative z-10 w-full h-full flex items-center pt-[5.6cqw] pb-[0.4cqw] px-[1.5cqw]"
                            style={{
                                clipPath: 'url(#tablet-thumb-shape-clip)',
                                WebkitClipPath: 'url(#tablet-thumb-shape-clip)'
                            }}
                        >
                            {/* Left Arrow */}
                            {tabletThumbConfig.showArrows && (
                                <button
                                    onClick={() => scroll('left')}
                                    className={`z-10 transition-opacity p-[0.5cqw] ${canScrollLeft ? 'opacity-100 hover:opacity-80 cursor-pointer' : 'opacity-40 cursor-default'}`}
                                    disabled={!canScrollLeft}
                                    style={{ color: thumbArrowColor }}
                                >
                                    <Icon icon="lucide:arrow-left" className="w-[1.6cqw] h-[1.6cqw]" />
                                </button>
                            )}

                            {/* Scrollable thumbnail row - Showing Double Spreads */}
                            <div
                                ref={scrollRef}
                                onScroll={checkScroll}
                                className={`flex-1 flex gap-[1.2cqw] px-[0.8cqw] items-center ${tabletThumbConfig.showArrows ? 'overflow-x-auto' : 'justify-center overflow-hidden'} h-full`}
                                style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                            >
                                {spreads.map((spread, idx) => {
                                    const isSelected = spread.indices.includes(currentPage);
                                    const { heightCqw, singleWidthCqw, scale } = getSpreadMetrics({
                                        baseHeightCqw: isLandscapeBook ? 4.8 : 5.5,
                                        maxSpreadWidthCqw: 12.5,
                                        pagesInSpread: 2
                                    });

                                    return (
                                        <div
                                            key={idx}
                                            onClick={() => {
                                                if (bookRef?.current?.pageFlip) {
                                                    bookRef.current.pageFlip().turnToPage(spread.indices[0]);
                                                } else if (onPageClick) {
                                                    onPageClick(spread.indices[0]);
                                                }
                                                setShowThumbnailBarMemo(false);
                                            }}
                                            className="flex-shrink-0 flex flex-col items-center cursor-pointer group py-[0.2cqw]"
                                        >
                                            <div
                                                className="rounded-[0.5cqw] overflow-hidden transition-all duration-300 bg-white shadow-lg flex flex-col items-center justify-center px-[0.3cqw] pt-[0.3cqw] pb-[0.2cqw]"
                                                style={{
                                                    width: `${singleWidthCqw * 2 + 0.6}cqw`,
                                                    border: isSelected ? `0.18cqw solid ${popupBgColor}` : 'none',
                                                    transform: isSelected ? 'scale(1.04)' : 'scale(1)'
                                                }}
                                            >
                                                {/* Pages Spread container */}
                                                <div className="flex w-full gap-0 items-center justify-center overflow-hidden bg-white rounded-[0.1cqw]" style={{ height: `${heightCqw}cqw` }}>
                                                    {spread.pages.map((page, pIdx) => (
                                                        <div key={`${idx}-${pIdx}`} className={`bg-white overflow-hidden relative flex items-center justify-center ${spread.pages.length > 1 ? 'border-r border-gray-200/80 last:border-r-0' : ''}`} style={{ width: `${singleWidthCqw}cqw`, height: '100%' }}>
                                                            <PageThumbnail
                                                                html={page.html || page.content || ''}
                                                                index={spread.indices[pIdx]}
                                                                scale={scale}
                                                                baseWidth={pageWidth}
                                                                baseHeight={pageHeight}
                                                            />
                                                        </div>
                                                    ))}
                                                </div>

                                                <div className="w-full flex justify-center py-[0.1cqw] mt-[0.2cqw]">
                                                    <span className="text-[0.8cqw] font-bold tracking-tight text-[#555555]">
                                                        {spread.label}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Right Arrow */}
                            {tabletThumbConfig.showArrows && (
                                <button
                                    onClick={() => scroll('right')}
                                    className={`z-10 transition-opacity p-[0.5cqw] ${canScrollRight ? 'opacity-100 hover:opacity-80 cursor-pointer' : 'opacity-40 cursor-default'}`}
                                    disabled={!canScrollRight}
                                    style={{ color: thumbArrowColor }}
                                >
                                    <Icon icon="lucide:arrow-right" className="w-[1.6cqw] h-[1.6cqw]" />
                                </button>
                            )}
                        </div>
                    </div>
                </>
            )}

            <div id="tablet-sound-portal" className="absolute inset-0 z-50 pointer-events-none"></div>
            <div id="tablet-download-portal" className="absolute inset-0 z-50 pointer-events-none"></div>

            <ShareModal
                isOpen={isShareOpen}
                onClose={() => setIsShareOpen(false)}
                isTabletLayout={true}
                currentBook={currentBook || settings}
                activeLayout={activeLayout || '9'}
            />
        </div>
    );
};

export default TabletLayout8;
