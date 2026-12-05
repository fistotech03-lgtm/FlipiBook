import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Icon } from '@iconify/react';






const hexToRgb = (hex) => {
    if (!hex || !hex.startsWith('#')) return '87, 92, 156';
    const h = hex.replace('#', '');
    const r = parseInt(h.length === 3 ? h.charAt(0) + h.charAt(0) : h.substring(0, 2), 16);
    const g = parseInt(h.length === 3 ? h.charAt(1) + h.charAt(1) : h.substring(2, 4), 16);
    const b = parseInt(h.length === 3 ? h.charAt(2) + h.charAt(2) : h.substring(4, 6), 16);
    return `${r}, ${g}, ${b}`;
};

const getLayoutColor = (id, defaultColor, layoutColors, activeLayout = 1) => {
    const layoutColorsArray = Array.isArray(layoutColors) ? layoutColors : (layoutColors?.[activeLayout] || []);
    const toolbarP = layoutColors?.toolbarColor?.primary;
    const toolbarS = layoutColors?.toolbarColor?.secondary;
    const popupP = layoutColors?.popupColor?.primary;
    const popupS = layoutColors?.popupColor?.secondary;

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

const getLayoutColorRgba = (id, defaultRgb, defaultOpacity, layoutColors, activeLayout = 1) => {
    const layoutColorsArray = Array.isArray(layoutColors) ? layoutColors : (layoutColors?.[activeLayout] || []);
    const toolbarP = layoutColors?.toolbarColor?.primary;
    const toolbarS = layoutColors?.toolbarColor?.secondary;
    const popupP = layoutColors?.popupColor?.primary;
    const popupS = layoutColors?.popupColor?.secondary;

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

const getLayoutColorAlpha = (id, defaultRgb, alpha, layoutColors, activeLayout = 1) => {
    const layoutColorsArray = Array.isArray(layoutColors) ? layoutColors : (layoutColors?.[activeLayout] || []);
    const toolbarP = layoutColors?.toolbarColor?.primary;
    const toolbarS = layoutColors?.toolbarColor?.secondary;
    const popupP = layoutColors?.popupColor?.primary;
    const popupS = layoutColors?.popupColor?.secondary;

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

const isLightColor = (hex) => {
    if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) return false;
    let c = hex.substring(1).toUpperCase();
    if (c.length === 3) c = c.split('').map(x => x + x).join('');
    if (c.length !== 6) return false;
    const r = parseInt(c.substring(0, 2), 16);
    const g = parseInt(c.substring(2, 4), 16);
    const b = parseInt(c.substring(4, 6), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance > 0.6;
};

const MobileLayout1 = (props) => {
    const {
        activeLayout,
        children,
        settings,
        bookName,
        currentZoom = 1,
        setCurrentZoom,
        handleZoomIn,
        handleZoomOut,
        resetZoom,
        searchQuery,
        setSearchQuery,
        handleQuickSearch,
        logoSettings,
        onPageClick,
        currentPage,
        pages = [],
        bookRef,
        showBookmarkMenu,
        setShowBookmarkMenu,
        showMoreMenu,
        setShowMoreMenu,
        showThumbnailBar,
        setShowThumbnailBar,
        showTOC,
        setShowTOC,
        setShowAddNotesPopup,
        showAddNotesPopup,
        onAddNote,
        setShowAddBookmarkPopup,
        showAddBookmarkPopup,
        onAddBookmark,
        bookmarkSettings,
        setShowNotesViewer,
        showNotesViewer,
        notes,
        setShowViewBookmarkPopup,
        showViewBookmarkPopup,
        bookmarks,
        onDeleteBookmark,
        onUpdateBookmark,
        setShowProfilePopup,
        showProfilePopup,
        profileSettings,
        isAutoFlipping,
        setIsPlaying,
        handleFullScreen,
        handleShare,
        handleDownload,
        showSoundPopup,
        setShowSoundPopup,
        otherSetupSettings,
        onUpdateOtherSetup,
        isMuted,
        setIsMuted,
        isFlipMuted,
        setIsFlipMuted,
        flipTrigger,
        showExportPopup,
        setShowExportPopup,
        showSharePopup,
        setShowSharePopup,
        isLandscape,
        showNotesMenu,
        setShowNotesMenu,
        tocSettings,
        layoutColors
    } = props;
    const [localSearchQuery, setLocalSearchQuery] = useState(searchQuery || '');
    const [recommendations, setRecommendations] = useState([]);
    const [showSuggestions, setShowSuggestions] = useState(false);
    const scrollRef = useRef(null);
    const progressRef = useRef(null);
    const [canScrollLeft, setCanScrollLeft] = useState(false);
    const [canScrollRight, setCanScrollRight] = useState(false);
    const [isOverflowing, setIsOverflowing] = useState(false);
    const [visibleIndices, setVisibleIndices] = useState([]);
    const [showLocalNotesMenu, setShowLocalNotesMenu] = useState(false);
    const [showLocalBookmarkMenu, setShowLocalBookmarkMenu] = useState(false);
    const [showDotMenu, setShowDotMenu] = useState(false);
    const dotBtnRef = useRef(null);
    const resolveColor = (id, def) => getLayoutColor(id, def, layoutColors, activeLayout);
    const resolveColorRgba = (id, defRgb, defOp) => getLayoutColorRgba(id, defRgb, defOp, layoutColors, activeLayout);
    const resolveColorAlpha = (id, defRgb, a) => getLayoutColorAlpha(id, defRgb, a, layoutColors, activeLayout);

    const showFirstLast = settings?.navigation?.startEndNav !== false && settings?.navigation?.firstLastButtons !== false && settings?.navigation?.firstLastPageButtons !== false;
    const showNextPrev = settings?.navigation?.nextPrevButtons !== false;
    const showPageQuickAccess = settings?.navigation?.pageQuickAccess !== false;
    const showSearch = settings?.interaction?.search !== false;
    const showFullscreen = settings?.viewing?.fullScreen !== false;
    const showAutoFlip = settings?.media?.autoFlip !== false;
    const showSound = settings?.media?.backgroundAudio !== false && settings?.media?.audio !== false;

    const spreads = useMemo(() => {
        const result = [];
        if (pages && pages.length > 0) {
            result.push({ pages: [pages[0]], indices: [0], label: "Page 1" });
            let spreadNum = 2;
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
                    label: `Page ${spreadNum++}`
                });
            }
        }
        return result;
    }, [pages]);

    const checkScroll = () => {
        if (scrollRef.current) {
            const {
        activeLayout, scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
            setCanScrollLeft(scrollLeft > 5);
            setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 5);
            setIsOverflowing(scrollWidth > clientWidth);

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
            setVisibleIndices(visible.sort((a, b) => a - b));
        }
    };

    useEffect(() => {
        if (showThumbnailBar) {
            const timer = setTimeout(checkScroll, 100);
            return () => clearTimeout(timer);
        }
    }, [showThumbnailBar, spreads]);

    const scroll = (direction) => {
        if (scrollRef.current) {
            const amount = 200;
            scrollRef.current.scrollBy({
                left: direction === 'left' ? -amount : amount,
                behavior: 'smooth'
            });
        }
    };

    const isPdfProject = pages?.some(p => p.html && p.html.includes('data-name="PDF Background"'));
    const progressPercentage = pages.length > 1 ? (currentPage / (pages.length - 1)) * 100 : 0;

    const togglePopup = (type) => {
        if (type === 'notes') {
            setShowLocalNotesMenu(prev => !prev);
            setShowLocalBookmarkMenu(false);
            setShowDotMenu(false);
        } else if (type === 'bookmarks') {
            setShowLocalBookmarkMenu(prev => !prev);
            setShowLocalNotesMenu(false);
            setShowDotMenu(false);
        } else if (type === 'dots') {
            setShowDotMenu(prev => !prev);
            setShowLocalNotesMenu(false);
            setShowLocalBookmarkMenu(false);
        } else {
            setShowLocalNotesMenu(false);
            setShowLocalBookmarkMenu(false);
            setShowDotMenu(false);
        }
    };

    const closeAllPopups = () => {
        setShowTOC(false);
        setShowThumbnailBar(false);
        setShowMoreMenu(false);
        setShowProfilePopup(false);
        setShowSoundPopup(false);
        setShowAddNotesPopup(false);
        setShowNotesViewer(false);
        setShowAddBookmarkPopup(false);
        setShowViewBookmarkPopup(false);
        setShowLocalNotesMenu(false);
        setShowLocalBookmarkMenu(false);
        setShowDotMenu(false);
    };

    const isDraggingProgressRef = useRef(false);
    const seekToProgressClientX = (clientX) => {
        if (!progressRef.current || pages.length <= 1) return;
        const rect = progressRef.current.getBoundingClientRect();
        const x = clientX - rect.left;
        const percentage = Math.max(0, Math.min(1, x / rect.width));
        const targetIdx = Math.round(percentage * (pages.length - 1));
        if (targetIdx !== currentPage) {
            closeAllPopups();
            onPageClick(targetIdx);
        }
    };
    const handleProgressClick = (e) => {
        seekToProgressClientX(e.clientX);
    };

    const layoutVariables = useMemo(() => {
        return {
            '--toolbar-bg-rgb': activeLayout?.toolbarBgRgb || '87, 92, 156',
            '--toolbar-bg-opacity': activeLayout?.toolbarBgOpacity || '1',
            '--toolbar-text': activeLayout?.toolbarText || '#FFFFFF',
            '--toolbar-icon': activeLayout?.toolbarIcon || '#FFFFFF',
            '--toolbar-icon-hover': activeLayout?.toolbarIconHover || '#E2E8F0',
            '--toolbar-search-bg': activeLayout?.toolbarSearchBg || '#D7D8E8',
            '--toolbar-search-text': activeLayout?.toolbarSearchText || '#575C9C',
            '--toolbar-search-placeholder': activeLayout?.toolbarSearchPlaceholder || '#575C9C',
            '--toolbar-search-icon': activeLayout?.toolbarSearchIcon || '#575C9C',
            '--page-bg': activeLayout?.pageBg || '#DADBE8', // Matches screenshot
            '--progress-bar-bg': activeLayout?.progressBarBg || 'rgba(87, 92, 156, 0.2)',
            '--progress-bar-fill': activeLayout?.progressBarFill || '#575C9C',
            '--play-button-bg': activeLayout?.playButtonBg || '#575C9C',
            '--play-button-icon': activeLayout?.playButtonIcon || '#FFFFFF',
            '--play-button-border': activeLayout?.playButtonBorder || '#575C9C',
        };
    }, [activeLayout]);

    // Use tocContent from props or settings
    const tocContent = tocSettings?.content || settings?.toc?.content || [
        { id: 'h1', title: 'Chapter 1', page: 1 },
        { id: 'h2', title: 'Chapter 2', page: 5 }
    ];

    const renderPopups = () => null;

    const isPhysicalMobile = typeof navigator !== 'undefined' && /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

    return (
        <div className="flex flex-col h-full w-full overflow-hidden select-none relative bg-transparent">
            <div className="absolute inset-0 z-0 pointer-events-none" style={props.backgroundStyle} />
            <div className="flex flex-col h-full w-full z-10 relative pointer-events-none">
                <div className="pointer-events-auto flex flex-col h-full w-full">
            {/* Notch Spacer - fills the area near the hardware notch with the toolbar color */}
            {!isPhysicalMobile && <div className="h-10 w-full shrink-0 z-50" style={{ backgroundColor: resolveColorRgba('toolbar-bg', '87, 92, 156', 1) }} />}
            {/* Top Header Layout Bar (clean bar only) */}
            <div className="h-12 w-full shrink-0 z-50" style={{ backgroundColor: resolveColorRgba('toolbar-bg', '87, 92, 156', 1) }} />

            {/* Main Content Area */}
            <div className="flex-1 relative flex flex-col overflow-hidden">

                {/* Main Content Area */}
                <div className="flex-1 relative overflow-hidden flex flex-col" style={{ backgroundColor: "transparent" }}>
                    {/* Flipbook Canvas with Next / Previous Arrows near the book */}
                    <div className="flex-1 flex items-center justify-center px-10 relative overflow-hidden">
                        <button
                            type="button"
                            aria-label="Previous page"
                            onClick={() => {
                                if (currentPage <= 0) return;
                                if (bookRef?.current?.pageFlip) bookRef.current.pageFlip().flipPrev();
                                else onPageClick(Math.max(0, currentPage - 1));
                            }}
                            disabled={currentPage <= 0}
                            className={`absolute left-1.5 top-1/2 -translate-y-1/2 z-[70] w-7 h-7 rounded flex items-center justify-center shadow-md transition-opacity ${currentPage <= 0 ? 'opacity-30 cursor-default' : 'cursor-pointer active:scale-95'}`}
                            style={{
                                backgroundColor: resolveColorRgba('toolbar-bg', '87, 92, 156', 0.9),
                                color: resolveColor('toolbar-text-main', '#FFFFFF')
                            }}
                        >
                            <Icon icon="lucide:chevron-left" className="w-4 h-4" />
                        </button>

                        <div className="relative" style={{ transform: 'scale(1.2)', transformOrigin: 'center center' }}>
                            {children}
                        </div>

                        <button
                            type="button"
                            aria-label="Next page"
                            onClick={() => {
                                if (!pages.length || currentPage >= pages.length - 1) return;
                                if (bookRef?.current?.pageFlip) bookRef.current.pageFlip().flipNext();
                                else onPageClick(Math.min(pages.length - 1, currentPage + 1));
                            }}
                            disabled={!pages.length || currentPage >= pages.length - 1}
                            className={`absolute right-1.5 top-1/2 -translate-y-1/2 z-[70] w-7 h-7 rounded flex items-center justify-center shadow-md transition-opacity ${!pages.length || currentPage >= pages.length - 1 ? 'opacity-30 cursor-default' : 'cursor-pointer active:scale-95'}`}
                            style={{
                                backgroundColor: resolveColorRgba('toolbar-bg', '87, 92, 156', 0.9),
                                color: resolveColor('toolbar-text-main', '#FFFFFF')
                            }}
                        >
                            <Icon icon="lucide:chevron-right" className="w-4 h-4" />
                        </button>
                    </div>
                </div>

            </div>

            {/* Footer Layout Bar - Backward, Forward & Progress Slide Bar */}
            <footer className="z-[60] flex flex-col justify-center gap-2 px-6 pt-3 pb-8 relative mb-[-20px]" style={{ backgroundColor: resolveColorRgba('toolbar-bg', '87, 92, 156', 1) }}>
                <div className="flex items-center gap-3 w-full">
                    <button
                        type="button"
                        aria-label="Backward to first page"
                        onClick={() => { closeAllPopups(); onPageClick(0); }}
                        disabled={currentPage <= 0}
                        className={`active:scale-90 transition-transform ${currentPage <= 0 ? 'opacity-40 cursor-default' : 'cursor-pointer'}`}
                        style={{ color: resolveColor('toolbar-icon', '#FFFFFF') }}
                    >
                        <Icon icon="ph:skip-back-bold" className="w-4 h-4" />
                    </button>

                    <button
                        type="button"
                        aria-label={isAutoFlipping ? 'Pause' : 'Play'}
                        onClick={() => {
                            closeAllPopups();
                            setIsPlaying?.(!isAutoFlipping);
                        }}
                        className="active:scale-90 transition-transform cursor-pointer"
                        style={{ color: resolveColor('toolbar-icon', '#FFFFFF') }}
                    >
                        <Icon icon={isAutoFlipping ? "ph:pause-fill" : "ph:play-fill"} className="w-5 h-5" />
                    </button>

                    <button
                        type="button"
                        aria-label="Forward to last page"
                        onClick={() => { closeAllPopups(); if (pages.length > 0) onPageClick(pages.length - 1); }}
                        disabled={!pages.length || currentPage >= pages.length - 1}
                        className={`active:scale-90 transition-transform ${!pages.length || currentPage >= pages.length - 1 ? 'opacity-40 cursor-default' : 'cursor-pointer'}`}
                        style={{ color: resolveColor('toolbar-icon', '#FFFFFF') }}
                    >
                        <Icon icon="ph:skip-forward-bold" className="w-4 h-4" />
                    </button>

                    <div
                        ref={progressRef}
                        className="flex-1 py-2 cursor-pointer flex items-center select-none"
                        onClick={handleProgressClick}
                        onPointerDown={(e) => {
                            isDraggingProgressRef.current = true;
                            e.currentTarget.setPointerCapture?.(e.pointerId);
                            seekToProgressClientX(e.clientX);
                        }}
                        onPointerMove={(e) => {
                            if (!isDraggingProgressRef.current) return;
                            seekToProgressClientX(e.clientX);
                        }}
                        onPointerUp={(e) => {
                            isDraggingProgressRef.current = false;
                            e.currentTarget.releasePointerCapture?.(e.pointerId);
                        }}
                    >
                        <div className="h-[3px] w-full bg-white/25 rounded-full relative">
                            <div
                                className="absolute left-0 top-0 h-full rounded-full transition-all duration-150"
                                style={{ width: `${Math.max(1, progressPercentage)}%`, backgroundColor: resolveColor('toolbar-icon', '#FFFFFF') }}
                            />
                            <div
                                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full shadow transition-all duration-150"
                                style={{ left: `${Math.max(1, progressPercentage)}%`, backgroundColor: resolveColor('toolbar-icon', '#FFFFFF') }}
                            />
                        </div>
                    </div>
                </div>
            </footer>
                </div>
            </div>
        </div>
    );
};

export default MobileLayout1;
