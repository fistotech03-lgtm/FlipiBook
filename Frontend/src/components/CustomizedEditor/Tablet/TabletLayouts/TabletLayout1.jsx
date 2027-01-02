import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { Icon } from '@iconify/react';
import { motion, AnimatePresence } from 'framer-motion';
import TabletTableOfContentsPopup from './TabletTableOfContentsPopup';
import ShareModal from '../../../ShareModal';
import BrandLogo from '../../common/BrandLogo';
import PageThumbnail from '../../common/PageThumbnail';
import useTabletThumbnailSize, { isPdfBook } from './useTabletThumbnailSize';

const TabletToolbarBtn = ({
    icon,
    iconClass = 'w-[1.8cqw] h-[1.8cqw]',
    iconStyle,
    label,
    tooltip,
    onClick,
    opacity = 1,
    extraClassName = '',
    addTextBelowIcons,
    textFont,
}) => (
    <button
        className={`flex flex-col items-center justify-center relative hover:text-gray-200 transition-colors group ${!addTextBelowIcons ? 'translate-y-[0.8vh]' : ''} ${extraClassName}`}
        onClick={onClick}
        style={{ opacity }}
    >
        <Icon icon={icon} className={iconClass} style={iconStyle} />
        <span
            className={`mt-[0.3cqw] text-[1cqw] font-medium whitespace-nowrap transition-opacity duration-200 ${addTextBelowIcons ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
            style={{ fontFamily: textFont }}
        >
            {label}
        </span>
        {!addTextBelowIcons && (
            <div
                className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]"
                style={{
                    background: 'rgba(10, 10, 12, 0.65)',
                    backdropFilter: 'blur(20px)',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    color: '#ffffff',
                    padding: '0.3cqw 0.8cqw',
                    borderRadius: '0.4cqw',
                    fontSize: '0.85cqw',
                    fontWeight: 600,
                    boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)',
                    fontFamily: textFont,
                }}
            >
                {tooltip || label}
                <div
                    className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]"
                    style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }}
                />
            </div>
        )}
    </button>
);

const TabletLayout1 = ({ children, bookRef, currentPage, pages, offset = 0, settings, logoSettings, showTOC, setShowTOCMemo, showThumbnailBar, setShowThumbnailBarMemo, onPageClick, showSoundPopup, setShowSoundPopupMemo, showProfilePopup, setShowProfilePopupMemo, showGalleryPopup, setShowGalleryPopupMemo, currentBook, activeLayout, handleFullScreen, currentZoom = 1, setCurrentZoom, handleZoomIn, handleZoomOut, resetZoom, maxZoom = 2, handleShare, handleDownload, searchQuery, setSearchQuery, handleQuickSearch, bookName, isAutoFlipping, setIsPlaying, layoutColors: propLayoutColors }) => {
    const { containerRef: tabletContainerRef, pageWidth, pageHeight, getSpreadMetrics } = useTabletThumbnailSize(children);
    const isPdfProject = isPdfBook({ currentBook, settings, pages });
    const scrollRef = useRef(null);
    const sliderRef = useRef(null);
    const effectiveMaxZoom = Math.min(2, Math.max(1, Number(maxZoom ?? settings?.viewing?.zoomSettings?.maximumZoom ?? settings?.toolbar?.maximumZoom ?? 2) || 2));

    const handleZoomDrag = (e) => {
        if (!sliderRef.current || !setCurrentZoom) return;
        const rect = sliderRef.current.getBoundingClientRect();
        const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
        const percentage = rect.width > 0 ? x / rect.width : 0.5;
        setCurrentZoom(Math.round((0.5 + percentage * (effectiveMaxZoom - 0.5)) * 100) / 100);
    };
    const [canScrollLeft, setCanScrollLeft] = useState(false);
    const [canScrollRight, setCanScrollRight] = useState(false);
    const [visibleIndices, setVisibleIndices] = useState([]);
    const [isOverflowing, setIsOverflowing] = useState(false);
    const [isShareOpen, setIsShareOpen] = useState(false);
    const [localSearchQuery, setLocalSearchQuery] = useState(searchQuery || '');
    const [recommendations, setRecommendations] = useState([]);

    const progressRef = useRef(null);
    const progressHoverRef = useRef(null);
    const isScrubbingRef = useRef(false);
    const skipNextClickRef = useRef(false);
    const [progressHover, setProgressHover] = useState({
        visible: false,
        x: 0,
        percentage: 0,
        pageIndex: 0,
        spread: null,
        rectWidth: 0
    });
    let progressPercentage = 0;
    if (pages && pages.length > 1) {
        if (currentPage >= pages.length - 1) {
            progressPercentage = 100;
        } else if (pages.length % 2 !== 0 && currentPage >= pages.length - 2) {
            progressPercentage = 100;
        } else {
            progressPercentage = (currentPage / (pages.length - 1)) * 100;
        }
    }

    const layoutColors = propLayoutColors || settings?.Layouts?.layoutColors || settings?.layoutColors;
    const layoutColorsArray = Array.isArray(layoutColors) ? layoutColors : (layoutColors?.[activeLayout || 1] || []);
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
        if (toolbarP && ['toolbar-bg', 'bottom-toolbar-bg', 'page-number-bg'].includes(id)) {
            const pOpacity = layoutColors?.toolbarColor?.primaryOpacity ?? layoutColors?.toolbarColor?.opacity;
            if (pOpacity !== undefined && pOpacity < 100) {
                return `rgba(${hexToRgb(toolbarP)}, ${pOpacity / 100})`;
            }
            return toolbarP;
        }
        if (toolbarS && ['toolbar-text-main', 'toolbar-icon', 'reset-text', 'page-number-text'].includes(id)) {
            const sOpacity = layoutColors?.toolbarColor?.secondaryOpacity;
            if (sOpacity !== undefined && sOpacity < 100) {
                return `rgba(${hexToRgb(toolbarS)}, ${sOpacity / 100})`;
            }
            return toolbarS;
        }
        if (popupP && ['toc-bg', 'dropdown-bg', 'thumbnail-outer-v2', 'thumbnail-inner-v2', 'toc-overlay'].includes(id)) {
            const popPOpacity = layoutColors?.popupColor?.primaryOpacity ?? layoutColors?.popupColor?.opacity;
            if (popPOpacity !== undefined && popPOpacity < 100) {
                return `rgba(${hexToRgb(popupP)}, ${popPOpacity / 100})`;
            }
            return popupP;
        }
        if (popupS && ['toc-text', 'dropdown-text', 'dropdown-icon', 'toc-icon'].includes(id)) {
            const popSOpacity = layoutColors?.popupColor?.secondaryOpacity;
            if (popSOpacity !== undefined && popSOpacity < 100) {
                return `rgba(${hexToRgb(popupS)}, ${popSOpacity / 100})`;
            }
            return popupS;
        }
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
            if (toolbarP && ['toolbar-bg', 'bottom-toolbar-bg', 'page-number-bg'].includes(id)) {
                hex = toolbarP;
                const pOpacity = layoutColors?.toolbarColor?.primaryOpacity ?? layoutColors?.toolbarColor?.opacity;
                if (pOpacity !== undefined) opacity = pOpacity / 100;
            }
            else if (toolbarS && ['toolbar-text-main', 'toolbar-icon', 'reset-text', 'page-number-text'].includes(id)) {
                hex = toolbarS;
                const sOpacity = layoutColors?.toolbarColor?.secondaryOpacity;
                if (sOpacity !== undefined) opacity = sOpacity / 100;
            }
            else if (popupP && ['toc-bg', 'dropdown-bg', 'thumbnail-outer-v2', 'thumbnail-inner-v2', 'toc-overlay'].includes(id)) {
                hex = popupP;
                const popPOpacity = layoutColors?.popupColor?.primaryOpacity ?? layoutColors?.popupColor?.opacity;
                if (popPOpacity !== undefined) opacity = popPOpacity / 100;
            }
            else if (popupS && ['toc-text', 'dropdown-text', 'dropdown-icon', 'toc-icon'].includes(id)) {
                hex = popupS;
                const popSOpacity = layoutColors?.popupColor?.secondaryOpacity;
                if (popSOpacity !== undefined) opacity = popSOpacity / 100;
            }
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

    const getProgressInfoFromClientX = useCallback((clientX) => {
        if (!progressRef.current || !Array.isArray(pages) || pages.length <= 1 || spreads.length === 0) return null;
        const rect = progressRef.current.getBoundingClientRect();
        const x = clientX - rect.left;
        const boundedX = Math.max(0, Math.min(x, rect.width));
        const percentage = rect.width > 0 ? boundedX / rect.width : 0;
        const targetIdx = Math.round(percentage * (pages.length - 1));
        const activeSpread = spreads.find(s => s.indices.includes(targetIdx)) || spreads[0];
        return { boundedX, percentage, targetIdx, activeSpread, rectWidth: rect.width };
    }, [pages, spreads]);

    const scheduleProgressHover = useCallback((clientX) => {
        const info = getProgressInfoFromClientX(clientX);
        if (!info) return;
        if (progressHoverRef.current) cancelAnimationFrame(progressHoverRef.current);
        progressHoverRef.current = requestAnimationFrame(() => {
            setProgressHover({
                visible: true,
                x: info.boundedX,
                percentage: info.percentage,
                pageIndex: info.targetIdx,
                spread: info.activeSpread,
                rectWidth: info.rectWidth
            });
        });
    }, [getProgressInfoFromClientX]);

    const hideProgressHover = useCallback(() => {
        if (progressHoverRef.current) cancelAnimationFrame(progressHoverRef.current);
        isScrubbingRef.current = false;
        setProgressHover(prev => (prev.visible ? { ...prev, visible: false } : prev));
    }, []);

    const handleProgressClick = (e) => {
        if (skipNextClickRef.current) {
            skipNextClickRef.current = false;
            return;
        }
        const info = getProgressInfoFromClientX(e.clientX);
        if (!info) return;

        setShowTOCMemo?.(false);
        setShowThumbnailBarMemo?.(false);
        if (onPageClick) onPageClick(info.targetIdx);
    };

    const scroll = (direction) => {
        if (scrollRef.current) {
            const scrollAmount = window.innerWidth * 0.2;
            scrollRef.current.scrollBy({
                left: direction === 'left' ? -scrollAmount : scrollAmount,
                behavior: 'smooth'
            });
        }
    };

    const checkScroll = useCallback(() => {
        if (scrollRef.current) {
            const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
            const overflowing = scrollWidth > clientWidth + 5;
            setIsOverflowing(overflowing);
            setCanScrollLeft(scrollLeft > 10);
            setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 10);

            const containerRect = scrollRef.current.getBoundingClientRect();
            const items = scrollRef.current.querySelectorAll('.thumbnail-item');
            const visible = [];

            items.forEach((item) => {
                const rect = item.getBoundingClientRect();
                const index = parseInt(item.getAttribute('data-index'));
                if (rect.right > containerRect.left + 1 && rect.left < containerRect.right - 1) {
                    visible.push(index);
                }
            });

            if (visible.length > 0) {
                setVisibleIndices(visible.sort((a, b) => a - b));
            }
        }
    }, [spreads.length]);

    useEffect(() => {
        if (!scrollRef.current || !showThumbnailBar) return;
        const interval = setInterval(checkScroll, 100);
        const resizeObserver = new ResizeObserver(() => { checkScroll(); });
        resizeObserver.observe(scrollRef.current);
        checkScroll();
        return () => { clearInterval(interval); resizeObserver.disconnect(); };
    }, [showThumbnailBar, checkScroll]);

    useEffect(() => {
        if (showThumbnailBar && scrollRef.current) {
            const activeElem = scrollRef.current.querySelector('.active-thumbnail');
            if (activeElem) {
                activeElem.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'center' });
            }
            setTimeout(checkScroll, 50);
        }
    }, [currentPage, showThumbnailBar, checkScroll]);

    useEffect(() => {
        if (!showThumbnailBar || !progressHover.visible || !progressHover.spread || !scrollRef.current) return;
        const hoveredSpreadIdx = spreads.findIndex(s => s.indices[0] === progressHover.spread.indices[0]);
        if (hoveredSpreadIdx < 0) return;
        const hoveredElem = scrollRef.current.querySelector(`[data-index="${hoveredSpreadIdx}"]`);
        if (hoveredElem) {
            hoveredElem.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        }
    }, [showThumbnailBar, progressHover.visible, progressHover.spread, spreads]);


    const {
        addSearch = true,
        addPageNumber = true,
        addSerialNumberHeading = true,
        addSerialNumberSubheading = true,
        content: propContent,
        items: propItems,
        toc: propToc
    } = settings?.tocSettings || settings?.toc || {};

    const [inputPage, setInputPage] = useState((currentPage || 0) + 1);

    useEffect(() => {
        setInputPage((currentPage || 0) + 1);
    }, [currentPage]);

    const handlePageInputSubmit = (e) => {
        if (e.key === 'Enter' || e.type === 'blur') {
            let targetPage = parseInt(inputPage);
            const totalPages = Array.isArray(pages) ? pages.length : pages || 12;

            if (isNaN(targetPage)) {
                setInputPage((currentPage || 0) + 1);
                return;
            }
            if (targetPage < 1) targetPage = 1;
            if (targetPage > totalPages) targetPage = totalPages;

            setInputPage(targetPage);

            if (bookRef?.current?.pageFlip) {
                bookRef.current.pageFlip().turnToPage(targetPage - 1);
            }
        }
    };

    // Keyboard Actions (mouse wheel navigation is handled uniformly in DeviceLayoutRenderer)
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

            if (settings?.navigation?.keyboard ?? true) {
                if (e.key === 'ArrowRight') {
                    bookRef.current?.pageFlip()?.flipNext();
                } else if (e.key === 'ArrowLeft') {
                    bookRef.current?.pageFlip()?.flipPrev();
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [settings?.navigation?.keyboard]);


    return (
        <div
            ref={tabletContainerRef}
            className="relative w-full h-full flex flex-col font-sans overflow-hidden "
            style={{ containerType: 'inline-size' }}
        >
            <div id="tablet-download-portal" className="absolute inset-0 z-[60] pointer-events-none"></div>
            {/* Top Bar */}
            <div className="w-full h-[8%] flex items-center justify-between px-[2cqw] flex-shrink-0 z-10 shadow-md" style={{ backgroundColor: getLayoutColorRgba('toolbar-bg', '87, 92, 156', 1), color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}>
                {/* Search Bar */}
                {(settings?.interaction?.search ?? true) && !isPdfProject ? (
                    <div className="relative z-50 w-[25cqw] h-full flex items-center">
                        <div className="relative w-full h-[60%] rounded-full flex items-center px-[1cqw] border" style={{ backgroundColor: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.08), borderColor: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.4) }}>
                            <Icon icon="lucide:search" className="opacity-70 w-[1.8cqw] h-[1.8cqw]" style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }} />
                            <input
                                type="text"
                                value={localSearchQuery}
                                onChange={(e) => {
                                    const val = e.target.value;
                                    setLocalSearchQuery(val);

                                    if (val.length >= 1) {
                                        const results = [];
                                        const lowerQuery = val.toLowerCase();
                                        const uniqueMatches = new Set();

                                        pages.forEach((page, index) => {
                                            const text = (page.html || page.content || '').replace(/<[^>]*>/g, ' ');
                                            const words = text.split(/\s+/).filter(w => w.trim().length > 0);

                                            for (let i = 0; i < words.length; i++) {
                                                const word = words[i];
                                                const cleanWord = word.replace(/[^a-zA-Z0-9]/g, '');
                                                if (cleanWord.length > 2 && cleanWord.toLowerCase().startsWith(lowerQuery)) {
                                                    const contextWords = words.slice(i + 1, i + 3).join(' ');
                                                    const matchKey = `${cleanWord.toLowerCase()}|${contextWords.toLowerCase()}`;

                                                    if (!uniqueMatches.has(matchKey)) {
                                                        results.push({
                                                            word: word,
                                                            context: contextWords,
                                                            pageNumber: index + 1
                                                        });
                                                        uniqueMatches.add(matchKey);
                                                    }
                                                }
                                                if (results.length > 15) break;
                                            }
                                            if (results.length > 15) return;
                                        });
                                        setRecommendations(results.slice(0, 6));
                                    } else {
                                        setRecommendations([]);
                                    }
                                }}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        setSearchQuery?.(localSearchQuery);
                                        handleQuickSearch?.(localSearchQuery);
                                        setRecommendations([]);
                                    }
                                }}
                                placeholder="Quick Search..."
                                autoComplete="off"
                                spellCheck="false"
                                autoCorrect="off"
                                className="bg-transparent border-none outline-none w-full h-full text-[1.4cqw] ml-[0.5cqw] placeholder-[currentColor] placeholder-opacity-70"
                                style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}
                            />
                        </div>
                        {/* Recommendations Dropdown */}
                        {recommendations.length > 0 && (
                            <div
                                className="absolute top-[100%] mt-[1cqw] w-[25cqw] left-0 rounded-[1cqw] shadow-2xl z-[100] overflow-hidden border border-white/10 animate-in fade-in slide-in-from-top-2 duration-200"
                                onClick={(e) => e.stopPropagation()}
                                style={{ backgroundColor: getLayoutColorAlpha('toc-bg', '87, 92, 156', 0.8), backdropFilter: 'blur(8px)' }}
                            >
                                <div className="flex flex-col py-[0.5cqw]">
                                    {recommendations.map((rec, idx) => (
                                        <button
                                            key={`${rec.word}-${rec.pageNumber}-${idx}`}
                                            className="flex items-center justify-between px-[1.5cqw] py-[0.8cqw] hover:bg-white/10 transition-colors group"
                                            style={{ color: getLayoutColor('toc-text', '#FFFFFF') }}
                                            onClick={() => {
                                                onPageClick(rec.pageNumber - 1);
                                                const fullQuery = rec.word + (rec.context ? ' ' + rec.context : '');
                                                setLocalSearchQuery(fullQuery);
                                                setSearchQuery?.(fullQuery);
                                                setRecommendations([]);
                                            }}
                                        >
                                            <div className="flex flex-col items-start overflow-hidden flex-1 mr-[1cqw]">
                                                <span className="text-[1.3cqw] opacity-90 group-hover:opacity-100 truncate w-full text-left">
                                                    <span className="font-semibold mr-[0.5cqw]">{rec.word}</span>
                                                    {rec.context && <span className="font-normal opacity-70">{rec.context}</span>}
                                                </span>
                                            </div>
                                            <span className="text-[1.1cqw] font-bold opacity-60 tabular-nums shrink-0">
                                                {rec.pageNumber < 10 ? `0${rec.pageNumber}` : rec.pageNumber}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="w-[25cqw]"></div>
                )}

                {/* Title */}
                <div className="absolute left-1/2 -translate-x-1/2  font-medium text-[1.8cqw] tracking-wide">
                    {/* bookName hidden */}
                </div>

                {/* Logo Area */}
                <div className="w-[25cqw] flex justify-end items-center">
                    <BrandLogo
                        logoSettings={logoSettings}
                        settings={settings}
                        isTablet={true}
                    />
                </div>
            </div>

            {/* Middle Content Area */}
            <div className="flex-1 min-h-0 w-full relative flex items-center justify-center overflow-hidden">

                <div className="absolute inset-0 w-full h-full flex items-center justify-center z-0 gap-[4cqw] px-[4cqw]">
                    {/* Left Chevron */}
                    {(settings?.navigation?.nextPrevButtons ?? true) ? (
                        <button
                            onClick={() => bookRef?.current?.pageFlip()?.flipPrev()}
                            className={`shrink-0 w-[3cqw] h-[4cqw] rounded-[0.3cqw] flex items-center justify-center transition-all duration-300 z-10 ${(!currentPage || currentPage === 0)
                                ? 'opacity-30 cursor-not-allowed'
                                : 'shadow-md hover:brightness-90 cursor-pointer'
                                }`}
                            style={{ backgroundColor: getLayoutColor('toolbar-bg', '#5C5898') }}
                        >
                            <Icon icon="lucide:chevron-left" className="w-[2cqw] h-[2cqw]" style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }} />
                        </button>
                    ) : (
                        <div className="shrink-0 w-[3cqw] h-[4cqw]"></div>
                    )}

                    {/* The Book (Placeholder or Children) */}
                    <div
                        style={{ translate: `${offset}px 0`, transition: 'translate 0.85s cubic-bezier(0.45, 0, 0.2, 1), transform 0.5s ease-out', transformOrigin: 'center center' }}
                        className="relative z-20 flex items-center justify-center shrink-0 max-w-[calc(100%-14cqw)]"
                    >
                        {children ? (
                            children
                        ) : (
                            <div className="h-[90%] aspect-[1/1.4] bg-white shadow-[0_1cqw_3cqw_rgba(0,0,0,0.15)] flex flex-col items-center pt-[5cqw] relative overflow-hidden">
                                <div className="w-full px-[3cqw]">
                                    <div className="w-[10cqw] h-[3cqw] bg-gray-200 mb-[2cqw]"></div>
                                    <div className="w-full h-[8cqw] bg-teal-800 mb-[1cqw]"></div>
                                    <div className="w-2/3 h-[2cqw] bg-gray-300 mb-[4cqw]"></div>

                                    <div className="flex gap-[2cqw] mb-[4cqw]">
                                        <div className="w-1/3 h-[15cqw] bg-gray-100"></div>
                                        <div className="w-2/3 h-[15cqw] bg-gray-200"></div>
                                    </div>

                                    <div className="w-1/2 h-[2cqw] bg-gray-300 mb-[2cqw]"></div>
                                    <div className="w-full h-[10cqw] bg-gray-100"></div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Right Chevron */}
                    {(settings?.navigation?.nextPrevButtons ?? true) ? (
                        <button
                            onClick={() => bookRef?.current?.pageFlip()?.flipNext()}
                            className={`shrink-0 w-[3cqw] h-[4cqw] rounded-[0.3cqw] flex items-center justify-center transition-all duration-300 z-10 ${(pages && currentPage >= (Array.isArray(pages) ? pages.length - 1 : pages - 1))
                                ? 'opacity-30 cursor-not-allowed'
                                : 'shadow-md hover:brightness-90 cursor-pointer'
                                }`}
                            style={{ backgroundColor: getLayoutColor('toolbar-bg', '#5C5898') }}
                        >
                            <Icon icon="lucide:chevron-right" className="w-[2cqw] h-[2cqw]" style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }} />
                        </button>
                    ) : (
                        <div className="shrink-0 w-[3cqw] h-[4cqw]"></div>
                    )}
                </div>

                {/* Page Indicator Pill */}
                {(settings?.navigation?.pageQuickAccess ?? true) && (
                    <div className={`absolute bottom-[2cqw] left-[2cqw] px-[2cqw] py-[0.8cqw] rounded-[1.5cqw] shadow-[0_4px_15px_rgba(0,0,0,0.1)] flex items-center justify-center z-[20] transition-all duration-300 backdrop-blur-sm ${showTOC ? 'opacity-0 pointer-events-none' : ''}`} 
                        style={{ 
                            backgroundColor: getLayoutColor('toolbar-text-main', '#FFFFFF'), 
                            opacity: 'var(--toolbar-text-main-opacity, 1)' 
                        }}
                    >
                        <span
                            className="text-[1.4cqw] font-bold transition-colors"
                            style={{ color: getLayoutColor('toolbar-bg', '#5C5898') }}
                        >Page </span>
                        <input
                            type="text"
                            value={inputPage}
                            onChange={(e) => setInputPage(e.target.value)}
                            onKeyDown={handlePageInputSubmit}
                            onBlur={handlePageInputSubmit}
                            className="text-[1.4cqw] font-bold rounded-[0.4cqw] outline-none text-center transition-colors shadow-inner mx-[0.6cqw] px-[0.4cqw] py-[0.1cqw]"
                            style={{
                                color: getLayoutColor('toolbar-bg', '#5C5898'),
                                backgroundColor: getLayoutColorAlpha('toolbar-bg', '87, 92, 156', 0.1),
                                border: `1px solid ${getLayoutColorAlpha('toolbar-bg', '87, 92, 156', 0.2)}`,
                                width: `${String(Array.isArray(pages) ? pages.length : pages || 12).length + 1.2}ch`
                            }}
                            onFocus={(e) => {
                                e.target.style.backgroundColor = getLayoutColorAlpha('toolbar-bg', '87, 92, 156', 0.15);
                                e.target.style.borderColor = getLayoutColorAlpha('toolbar-bg', '87, 92, 156', 0.4);
                            }}
                            onMouseOver={(e) => {
                                if(document.activeElement !== e.target) {
                                    e.target.style.backgroundColor = getLayoutColorAlpha('toolbar-bg', '87, 92, 156', 0.15);
                                }
                            }}
                            onMouseOut={(e) => {
                                if(document.activeElement !== e.target) {
                                    e.target.style.backgroundColor = getLayoutColorAlpha('toolbar-bg', '87, 92, 156', 0.1);
                                }
                            }}
                        />
                        <span
                            className="text-[1.4cqw] font-bold transition-colors"
                            style={{ color: getLayoutColor('toolbar-bg', '#5C5898') }}
                        > / {Array.isArray(pages) ? pages.length : pages || 12}</span>
                    </div>
                )}
            </div>


            {showThumbnailBar && (
                <div className="absolute inset-0 z-[150] pointer-events-none flex items-end justify-center pb-[10cqw]">
                    <div
                        className="relative flex items-center group/bar fisto-menu-content thumbnail-bar pointer-events-auto transition-all shadow-[0_1cqw_4cqw_rgba(0,0,0,0.3)] backdrop-blur-md overflow-hidden py-[0.8cqw]"
                        style={{
                            width: 'fit-content',
                            minWidth: '40cqw',
                            maxWidth: '86cqw',
                            backgroundColor: getLayoutColorAlpha('thumbnail-outer-v2', '87, 92, 156', 0.8),
                            backdropFilter: 'blur(8px)',
                            borderRadius: '1.5cqw',
                            border: '1px solid rgba(255,255,255,0.2)',
                        }}
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Always Visible Left Arrow */}
                        <div className="flex-shrink-0 flex items-center justify-center pl-[1cqw] pr-[0.5cqw] z-50">
                            <button
                                className={`w-[2.8cqw] h-[4.5cqw] rounded-[0.5cqw] flex items-center justify-center transition-all shadow-xl transition-colors border border-white/20 ${canScrollLeft ? 'opacity-100 active:scale-95 hover:bg-white/10 cursor-pointer' : 'opacity-30 cursor-default'}`}
                                style={{
                                    backgroundColor: 'rgba(255, 255, 255, 0.2)',
                                    color: '#FFFFFF'
                                }}
                                onClick={(e) => { e.stopPropagation(); if (canScrollLeft) scroll('left'); }}
                            >
                                <Icon icon="lucide:chevron-left" className="w-[1.8cqw] h-[1.8cqw]" />
                            </button>
                        </div>
                        <div
                            ref={scrollRef}
                            className="flex-1 flex items-center overflow-x-auto no-scrollbar scroll-smooth relative"
                            style={{
                                paddingLeft: '0.8cqw',
                                paddingRight: '0.8cqw',
                                gap: '1.4cqw'
                            }}
                            onScroll={checkScroll}
                        >
                            {spreads.map((spread, idx) => {
                                const isActive = spread.indices.includes(currentPage);
                                const isProgressHovered = Boolean(
                                    progressHover.visible &&
                                    progressHover.spread &&
                                    progressHover.spread.indices[0] === spread.indices[0]
                                );
                                const isHighlighted = isActive || isProgressHovered;
                                const { heightCqw, totalWidthCqw, scale } = getSpreadMetrics({
                                    baseHeightCqw: 6.8,
                                    maxSpreadWidthCqw: 21,
                                    pagesInSpread: spread.pages.length
                                });
                                const hasDoubleSpread = spreads.some(s => s.pages.length > 1);
                                const { totalWidthCqw: outerWidthCqw } = getSpreadMetrics({
                                    baseHeightCqw: 6.8,
                                    maxSpreadWidthCqw: 21,
                                    pagesInSpread: hasDoubleSpread ? 2 : 1
                                });
                                return (
                                    <div
                                        key={idx}
                                        data-index={idx}
                                        className={`thumbnail-item flex flex-col items-center shrink-0 cursor-pointer rounded-[1.1cqw] ${isActive ? 'active-thumbnail' : ''}`}
                                        style={{
                                            width: `${outerWidthCqw + 1.2}cqw`,
                                            padding: '0.5cqw 0',
                                            gap: '0.4cqw',
                                            backgroundColor: isHighlighted ? getLayoutColorAlpha('dropdown-text', '255, 255, 255', 0.6) : getLayoutColorAlpha('dropdown-text', '255, 255, 255', 0.2),
                                            border: 'none',
                                            boxShadow: isProgressHovered ? '0 0 0 1.5px rgba(255, 255, 255, 0.85)' : 'none',
                                            transform: isProgressHovered ? 'scale(1.03)' : 'scale(1)',
                                            opacity: 1,
                                            transition: 'all 0.2s ease'
                                        }}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            if (bookRef?.current?.pageFlip) {
                                                bookRef.current.pageFlip().turnToPage(spread.indices[0]);
                                            }
                                        }}
                                    >
                                        <div
                                            className={`relative overflow-hidden transition-all bg-white border-[2px] shadow-xl rounded-none ${isHighlighted ? 'border-white' : 'border-transparent hover:border-white/20'}`}
                                            style={{
                                                width: `${totalWidthCqw}cqw`,
                                                height: `${heightCqw}cqw`
                                            }}
                                        >
                                            {/* Inner Flex Container for Spread */}
                                            <div className="flex w-full h-full gap-0 bg-white justify-center">
                                                {spread.pages.map((page, pIdx) => (
                                                    <div key={pIdx} className={`flex-1 ${spread.pages.length > 1 ? 'max-w-[50%] border-r border-black/10 last:border-r-0' : 'max-w-full'} h-full relative bg-white overflow-hidden flex items-center justify-center`}>
                                                        {(isActive || visibleIndices.includes(idx) ||
                                                            (visibleIndices.length > 0 && Math.abs(idx - visibleIndices[0]) <= 5) ||
                                                            (visibleIndices.length > 0 && Math.abs(idx - visibleIndices[visibleIndices.length - 1]) <= 5)
                                                        ) ? (
                                                            <PageThumbnail html={page.html || page.content} index={spread.indices[pIdx]} scale={scale} baseWidth={pageWidth} baseHeight={pageHeight} />
                                                        ) : (
                                                            <div className="w-full h-full bg-white flex items-center justify-center">
                                                                <div className="w-4 h-4 border-2 border-gray-200 border-t-gray-400 rounded-full animate-spin"></div>
                                                            </div>
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                        <span
                                            className="text-[1.1cqw] font-bold tracking-tight transition-all duration-300"
                                            style={{
                                                color: '#FFFFFF',
                                                opacity: isHighlighted ? 1 : 0.7
                                            }}
                                        >
                                            {spread.label}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>

                        {/* Always Visible Right Arrow */}
                        <div className="flex-shrink-0 flex items-center justify-center pr-[1cqw] pl-[0.5cqw] z-50">
                            <button
                                className={`w-[2.8cqw] h-[4.5cqw] rounded-[0.5cqw] flex items-center justify-center transition-all shadow-xl transition-colors border border-white/20 ${canScrollRight ? 'opacity-100 active:scale-95 hover:bg-white/10 cursor-pointer' : 'opacity-30 cursor-default'}`}
                                style={{
                                    backgroundColor: 'rgba(255, 255, 255, 0.2)',
                                    color: '#FFFFFF'
                                }}
                                onClick={(e) => { e.stopPropagation(); if (canScrollRight) scroll('right'); }}
                            >
                                <Icon icon="lucide:chevron-right" className="w-[1.8cqw] h-[1.8cqw]" />
                            </button>
                        </div>
                    </div>
                </div>
            )}
            {showTOC && (
                <TabletTableOfContentsPopup
                    onClose={() => setShowTOCMemo?.(false)}
                    onNavigate={(pageIndex) => bookRef?.current?.pageFlip()?.turnToPage(pageIndex)}
                    settings={settings}
                    layoutColors={layoutColors}
                />
            )}

            {/* The React Portal targets for popups */}
            <div id="tablet-sound-portal" className="absolute inset-0 z-50 pointer-events-none"></div>
            <div id="tablet-profile-portal" className="absolute inset-0 z-50 pointer-events-none"></div>

            {/* Bottom Bar */}
            {(() => {
                const addTextBelowIcons = settings?.toolbar?.addTextBelowIcons ?? false;
                const textFont = settings?.toolbar?.textProperties?.font || settings?.navigation?.addTextToIconsSettings?.font || 'inherit';
                const iconColorStyle = { color: getLayoutColor('toolbar-text-main', '#FFFFFF') };

                return (
            <div className="w-full h-[8%] flex items-center justify-between px-[2cqw] flex-shrink-0 z-10 shadow-[0_-2px_10px_rgba(0,0,0,0.1)]" style={{ backgroundColor: getLayoutColorRgba('bottom-toolbar-bg', '87, 92, 156', 1), color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}>

                {/* Left Icons */}
                <div className="flex items-center gap-[1.5cqw]">
                    {(settings?.navigation?.tableOfContents ?? true) && (
                        <TabletToolbarBtn
                            icon="fluent:text-bullet-list-24-filled"
                            label="Contents"
                            tooltip="TOC"
                            opacity={showTOC ? 0.7 : 1}
                            addTextBelowIcons={addTextBelowIcons}
                            textFont={textFont}
                            onClick={(e) => { e.stopPropagation(); setShowTOCMemo?.(!showTOC); }}
                        />
                    )}
                    {(settings?.navigation?.pageThumbnails ?? true) && (
                        <TabletToolbarBtn
                            icon="ph:squares-four-fill"
                            label="Thumbnails"
                            opacity={showThumbnailBar ? 0.7 : 1}
                            addTextBelowIcons={addTextBelowIcons}
                            textFont={textFont}
                            onClick={(e) => {
                                e.stopPropagation();
                                if (showThumbnailBar) {
                                    setShowThumbnailBarMemo?.(false);
                                } else {
                                    if (progressHoverRef.current) cancelAnimationFrame(progressHoverRef.current);
                                    setProgressHover(prev => (prev.visible ? { ...prev, visible: false } : prev));
                                    setShowTOCMemo?.(false);
                                    setShowThumbnailBarMemo?.(true);
                                }
                            }}
                        />
                    )}
                </div>

                {/* Middle Playback & Scrubber */}
                <div className="flex items-center gap-[1.5cqw] flex-1 max-w-[40cqw] mx-[2cqw] h-full">
                    {(settings?.navigation?.startEndNav ?? true) && (
                        <TabletToolbarBtn
                            icon="ph:skip-back"
                            label="First"
                            addTextBelowIcons={addTextBelowIcons}
                            textFont={textFont}
                            onClick={() => {
                                setShowTOCMemo?.(false);
                                setShowThumbnailBarMemo?.(false);
                                if (onPageClick) onPageClick(0);
                            }}
                        />
                    )}
                    {(settings?.media?.autoFlip ?? true) && (
                        <TabletToolbarBtn
                            icon={isAutoFlipping ? "ph:pause-fill" : "ph:play-fill"}
                            label={isAutoFlipping ? 'Pause' : 'Play'}
                            addTextBelowIcons={addTextBelowIcons}
                            textFont={textFont}
                            onClick={(e) => {
                                e.stopPropagation();
                                setIsPlaying?.(!isAutoFlipping);
                            }}
                        />
                    )}
                    {(settings?.navigation?.startEndNav ?? true) && (
                        <TabletToolbarBtn
                            icon="ph:skip-forward"
                            label="Last"
                            addTextBelowIcons={addTextBelowIcons}
                            textFont={textFont}
                            onClick={() => {
                                setShowTOCMemo?.(false);
                                setShowThumbnailBarMemo?.(false);
                                if (onPageClick && pages && Array.isArray(pages)) {
                                    onPageClick(pages.length - 1);
                                } else if (onPageClick && pages) {
                                    onPageClick(pages - 1);
                                }
                            }}
                        />
                    )}

                    <div
                        ref={progressRef}
                        onClick={handleProgressClick}
                        onPointerDown={(e) => {
                            if (e.pointerType === 'mouse') return;
                            isScrubbingRef.current = true;
                            e.currentTarget.setPointerCapture?.(e.pointerId);
                            scheduleProgressHover(e.clientX);
                        }}
                        onPointerMove={(e) => {
                            if (e.pointerType === 'mouse' || isScrubbingRef.current) {
                                scheduleProgressHover(e.clientX);
                            }
                        }}
                        onPointerUp={(e) => {
                            if (!isScrubbingRef.current) return;
                            isScrubbingRef.current = false;
                            if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                                e.currentTarget.releasePointerCapture(e.pointerId);
                            }
                            const info = getProgressInfoFromClientX(e.clientX);
                            hideProgressHover();
                            if (info) {
                                skipNextClickRef.current = true;
                                setShowTOCMemo?.(false);
                                setShowThumbnailBarMemo?.(false);
                                if (onPageClick) onPageClick(info.targetIdx);
                            }
                        }}
                        onPointerCancel={hideProgressHover}
                        onPointerLeave={(e) => {
                            if (e.pointerType === 'mouse' || !isScrubbingRef.current) {
                                hideProgressHover();
                            }
                        }}
                        style={{ touchAction: 'none' }}
                        className="flex-1 h-full relative group cursor-pointer ml-[1cqw] flex items-center"
                    >
                        <div
                            className="w-full h-[0.3cqw] rounded-full relative overflow-hidden"
                            style={{ backgroundColor: getLayoutColorAlpha('toolbar-icon', '255,255,255', 0.3) }}
                        >
                            <div
                                className="absolute left-0 top-0 h-full rounded-full transition-all duration-300"
                                style={{
                                    width: `${progressPercentage}%`,
                                    backgroundColor: getLayoutColor('toolbar-icon', '#FFFFFF')
                                }}
                            />
                        </div>

                        {/* Hover Popup */}
                        <AnimatePresence>
                            {!showThumbnailBar && progressHover.visible && progressHover.spread && (() => {
                                const { heightCqw, totalWidthCqw, scale } = getSpreadMetrics({
                                    baseHeightCqw: 6.5,
                                    maxSpreadWidthCqw: 19,
                                    pagesInSpread: progressHover.spread.pages.length
                                });
                                const { totalWidthCqw: doubleWidthCqw } = getSpreadMetrics({
                                    baseHeightCqw: 6.5,
                                    maxSpreadWidthCqw: 19,
                                    pagesInSpread: 2
                                });

                                return (
                                    <motion.div
                                        initial={{ opacity: 0, scale: 0.9, y: 5 }}
                                        animate={{ opacity: 1, scale: 1, y: 0 }}
                                        exit={{ opacity: 0, scale: 0.9, y: 5 }}
                                        transition={{ duration: 0.15, ease: "easeOut" }}
                                        className="absolute z-[100] bottom-[calc(100%+1.2cqw)] pointer-events-none"
                                        style={{ left: `${progressHover.percentage * 100}%` }}
                                    >
                                        <div
                                            className="absolute bottom-0 flex flex-col items-center p-[0.8cqw] rounded-[1cqw] shadow-2xl"
                                            style={{
                                                backgroundColor: getLayoutColorAlpha('dropdown-bg', '87, 92, 156', 0.8),
                                                backdropFilter: 'blur(8px)',
                                                border: `1px solid ${getLayoutColorAlpha('dropdown-text', '255, 255, 255', 0.2)}`,
                                                transform: 'translateX(-50%)'
                                            }}
                                        >
                                            <div
                                                className="flex items-center justify-center mb-[0.4cqw]"
                                                style={{ width: `${doubleWidthCqw}cqw`, height: `${heightCqw}cqw` }}
                                            >
                                                <div
                                                    className="overflow-hidden transition-all bg-white relative rounded-[0.3cqw]"
                                                    style={{ width: `${totalWidthCqw}cqw`, height: `${heightCqw}cqw` }}
                                                >
                                                    <div className="flex w-full h-full gap-0 bg-gray-200 justify-center">
                                                        {progressHover.spread.pages.map((page, pIdx) => (
                                                            <div
                                                                key={`${progressHover.spread.indices[0]}-${pIdx}`}
                                                                className={`flex-1 ${progressHover.spread.pages.length > 1 ? 'max-w-[50%]' : 'max-w-full'} bg-white overflow-hidden relative flex items-center justify-center`}
                                                            >
                                                                <PageThumbnail
                                                                    html={page.html || page.content}
                                                                    index={progressHover.spread.indices[pIdx]}
                                                                    scale={scale}
                                                                    baseWidth={pageWidth}
                                                                    baseHeight={pageHeight}
                                                                />
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Separating line */}
                                            <div
                                                className="w-full rounded-full mb-[0.3cqw]"
                                                style={{
                                                    height: '0.15cqw',
                                                    minHeight: '1px',
                                                    backgroundColor: getLayoutColor('dropdown-text', '#FFFFFF')
                                                }}
                                            />

                                            <span
                                                className="font-semibold whitespace-nowrap text-[1.1cqw]"
                                                style={{ color: getLayoutColor('dropdown-text', '#FFFFFF') }}
                                            >
                                                {progressHover.spread.label}
                                            </span>

                                            {/* Arrow fixed at center of popup */}
                                            <div
                                                className="absolute top-full w-0 h-0 border-solid border-l-transparent border-r-transparent border-l-[0.7cqw] border-r-[0.7cqw] border-t-[1.4cqw]"
                                                style={{
                                                    borderTopColor: getLayoutColorAlpha('dropdown-bg', '87, 92, 156', 0.8),
                                                    left: '50%',
                                                    transform: 'translateX(-50%)',
                                                    filter: 'drop-shadow(0px 4px 6px rgba(0, 0, 0, 0.16))'
                                                }}
                                            />
                                        </div>
                                    </motion.div>
                                );
                            })()}
                        </AnimatePresence>
                    </div>
                </div>

                {/* Right Icons */}
                <div className="flex items-center gap-[1.2cqw]">
                    {(settings?.media?.backgroundAudio ?? settings?.media?.audio ?? true) && (
                        <div className="relative tablet-layout-1-sound-icon-anchor">
                            <TabletToolbarBtn
                                icon="solar:music-notes-bold"
                                iconClass="w-[1.6cqw] h-[1.6cqw]"
                                label="Sound"
                                opacity={showSoundPopup ? 0.7 : 1}
                                addTextBelowIcons={addTextBelowIcons}
                                textFont={textFont}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setShowTOCMemo?.(false);
                                    setShowThumbnailBarMemo?.(false);
                                    setShowProfilePopupMemo?.(false);
                                    setShowGalleryPopupMemo?.(false);
                                    setShowSoundPopupMemo?.(!showSoundPopup);
                                }}
                            />
                        </div>
                    )}
                    {(settings?.interaction?.gallery ?? true) && (
                        <TabletToolbarBtn
                            icon="clarity:image-gallery-solid"
                            iconClass="w-[1.6cqw] h-[1.6cqw]"
                            label="Gallery"
                            opacity={showGalleryPopup ? 0.7 : 1}
                            addTextBelowIcons={addTextBelowIcons}
                            textFont={textFont}
                            onClick={(e) => {
                                e.stopPropagation();
                                setShowTOCMemo?.(false);
                                setShowThumbnailBarMemo?.(false);
                                setShowSoundPopupMemo?.(false);
                                setShowProfilePopupMemo?.(false);
                                setShowGalleryPopupMemo?.(!showGalleryPopup);
                            }}
                        />
                    )}


                    {/* Zoom Section */}
                    {(settings?.viewing?.zoom ?? true) && (
                        <div className="flex items-center gap-[0.5cqw] ml-[1cqw]">
                            <div
                                ref={sliderRef}
                                className="w-[6cqw] h-[1cqw] flex items-center relative cursor-pointer"
                                onPointerDown={(e) => {
                                    e.stopPropagation();
                                    e.currentTarget.setPointerCapture(e.pointerId);
                                    handleZoomDrag(e);
                                }}
                                onPointerMove={(e) => {
                                    e.stopPropagation();
                                    if (e.buttons === 1) handleZoomDrag(e);
                                }}
                            >
                                {/* Track Underlay */}
                                <div className="w-full h-[0.3cqw] rounded-full absolute transition-colors duration-300" style={{ backgroundColor: getLayoutColor('toolbar-text-main', '#FFFFFF'), opacity: 0.3 }} />
                                {/* Progress Fill */}
                                <div
                                    className="absolute left-0 h-[0.3cqw] rounded-full transition-all duration-75 z-10"
                                    style={{
                                        backgroundColor: getLayoutColor('toolbar-text-main', '#FFFFFF'),
                                        width: `${effectiveMaxZoom > 0.5 ? Math.max(0, Math.min(100, (((currentZoom || 1) - 0.5) / (effectiveMaxZoom - 0.5)) * 100)) : 0}%`
                                    }}
                                />
                                {/* Thumb (Pointer) */}
                                <div
                                    className="absolute top-1/2 -translate-y-1/2 w-[1cqw] h-[1cqw] rounded-full shadow-md transition-all duration-75 z-20"
                                    style={{
                                        backgroundColor: getLayoutColor('toolbar-text-main', '#FFFFFF'),
                                        left: `calc(${effectiveMaxZoom > 0.5 ? Math.max(0, Math.min(100, (((currentZoom || 1) - 0.5) / (effectiveMaxZoom - 0.5)) * 100)) : 0}% - 0.5cqw)`
                                    }}
                                />
                            </div>

                            <span
                                onClick={(e) => {
                                    e.stopPropagation();
                                    if (Math.abs((currentZoom || 1) - 1) > 0.01) {
                                        if (resetZoom) resetZoom();
                                        else setCurrentZoom?.(1);
                                    }
                                }}
                                title="Click to reset zoom to 100%"
                                className="text-[1.1cqw] font-semibold min-w-[2.8cqw] text-center whitespace-nowrap select-none cursor-pointer"
                                style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}
                            >
                                {Math.round((currentZoom || 1) * 100)}%
                            </span>
                            <TabletToolbarBtn
                                icon="lucide:rotate-ccw"
                                iconClass="w-[1.45cqw] h-[1.45cqw]"
                                iconStyle={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}
                                label="Reset"
                                tooltip="Reset Zoom"
                                addTextBelowIcons={addTextBelowIcons}
                                textFont={textFont}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    if (resetZoom) resetZoom();
                                    else setCurrentZoom?.(1);
                                }}
                            />
                        </div>
                    )}

                    {(settings?.shareExport?.share ?? true) && (
                        <TabletToolbarBtn
                            icon="mage:share-fill"
                            iconClass="w-[1.6cqw] h-[1.6cqw]"
                            iconStyle={iconColorStyle}
                            label="Share"
                            extraClassName="ml-[1cqw]"
                            addTextBelowIcons={addTextBelowIcons}
                            textFont={textFont}
                            onClick={(e) => {
                                e.stopPropagation();
                                setShowTOCMemo?.(false);
                                setShowThumbnailBarMemo?.(false);
                                setShowSoundPopupMemo?.(false);
                                setShowProfilePopupMemo?.(false);
                                setShowGalleryPopupMemo?.(false);
                                if (handleShare) handleShare(() => setIsShareOpen(true));
                                else setIsShareOpen(true);
                            }}
                        />
                    )}
                    {(settings?.shareExport?.download ?? true) && (
                        <TabletToolbarBtn
                            icon="meteor-icons:download"
                            iconClass="w-[1.6cqw] h-[1.6cqw]"
                            iconStyle={iconColorStyle}
                            label="Download"
                            addTextBelowIcons={addTextBelowIcons}
                            textFont={textFont}
                            onClick={(e) => { e.stopPropagation(); handleDownload?.(); }}
                        />
                    )}
                    {(settings?.viewing?.fullScreen ?? true) && (
                        <TabletToolbarBtn
                            icon="lucide:fullscreen"
                            iconClass="w-[1.6cqw] h-[1.6cqw]"
                            iconStyle={iconColorStyle}
                            label="Fullscreen"
                            addTextBelowIcons={addTextBelowIcons}
                            textFont={textFont}
                            onClick={(e) => { e.stopPropagation(); handleFullScreen?.(); }}
                        />
                    )}
                </div>

            </div>
                );
            })()}

            <ShareModal
                isOpen={isShareOpen}
                onClose={() => setIsShareOpen(false)}
                isTabletLayout={true}
                currentBook={currentBook || settings}
                activeLayout={activeLayout || '1'}
            />
        </div>
    );
};

export default TabletLayout1;
