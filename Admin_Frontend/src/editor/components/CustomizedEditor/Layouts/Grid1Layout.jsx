import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Icon } from '@iconify/react';
import MobileLayout1 from '../Mobile/MobileLayouts/MobileLayout1';

const getLayoutColor = (id, defaultColor) => {
    return `var(--${id}, ${defaultColor})`;
};

const getLayoutColorRgba = (id, defaultRgb, defaultOpacity) => {
    return `rgba(var(--${id}-rgb, ${defaultRgb}), var(--${id}-opacity, ${defaultOpacity}))`;
};

const getLayoutColorAlpha = (id, defaultRgb, alpha) => {
    return `rgba(var(--${id}-rgb, ${defaultRgb}), ${alpha})`;
};

const getLayoutOpacity = (id, defaultOpacity) => {
    return `var(--${id}-opacity, ${defaultOpacity})`;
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
    return luminance > 0.7;
};

const getShade = (hex, weight = 0.6) => {
    if (!hex || hex === 'transparent' || !hex.startsWith('#')) return hex;
    let c = hex.substring(1).toUpperCase();
    if (c.length === 3) c = c.split('').map(x => x + x).join('');
    if (c.length !== 6) return hex;
    let r = parseInt(c.slice(0, 2), 16);
    let g = parseInt(c.slice(2, 4), 16);
    let b = parseInt(c.slice(4, 6), 16);
    r = Math.round(r * (1 - weight));
    g = Math.round(g * (1 - weight));
    b = Math.round(b * (1 - weight));
    const toHex = x => x.toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
};


const Grid1Layout = React.memo((props) => {
    const {
        settings,
        bookName,
        hideHeader,
        searchQuery,
        setSearchQuery,
        handleQuickSearch,
        logoSettings,
        logoObjectFit,
        logoCropStyle = {},
        onPageClick,
        currentPage,
        pages,
        bookRef,
        showSoundPopup,
        setShowSoundPopupMemo,
        activeLayout,
        backgroundSettings,
        backgroundStyle,
        children,
        isMuted,
        onToggleAudio,
        setShowGalleryPopupMemo,
        showGalleryPopup,
        showSharePopup,
        showExportPopup,
        isSidebarOpen,
        isTablet,
        isMobile,
        isMobileLandscape = false,
        // Add missing props
        notes,
        showBookmarkMenu,
        setShowBookmarkMenuMemo,
        showMoreMenu,
        setShowMoreMenuMemo,
        showThumbnailBar,
        setShowThumbnailBarMemo,
        showTOC,
        setShowTOCMemo,
        setShowAddNotesPopupMemo,
        setShowNotesViewerMemo,
        setShowNotesMenuMemo,
        showNotesMenu,
        setShowAddBookmarkPopupMemo,
        setShowViewBookmarkPopup,
        showViewBookmarkPopup,
        setShowProfilePopup,
        showProfilePopup,
        setIsPlaying,
        isAutoFlipping,
        currentZoom = 1,
        setCurrentZoom,
        handleZoomIn,
        handleZoomOut,
        resetZoom,
        maxZoom = 2,
        handleFullScreen,
        handleShare,
        handleDownload,
        offset,
        bookmarks,
        isFullscreen: isFullscreenProp
    } = props;
    // If mobile view is active, delegate entirely to MobileLayout1
    if (isMobile) {
        return (
            <Suspense fallback={<div className="w-full h-full bg-[#D9D9D9] flex items-center justify-center">Loading Mobile Layout...</div>}>
                <MobileLayout1
                    {...props}
                    pages={pages}
                    pagesCount={pages?.length || 0}
                    setShowAddNotesPopup={props.setShowAddNotesPopup || props.setShowAddNotesPopupMemo}
                    setShowAddBookmarkPopup={props.setShowAddBookmarkPopup || props.setShowAddBookmarkPopupMemo}
                    setShowNotesViewer={props.setShowNotesViewer || props.setShowNotesViewerMemo}
                    setShowThumbnailBar={props.setShowThumbnailBar || props.setShowThumbnailBarMemo}
                    setShowTOC={props.setShowTOC || props.setShowTOCMemo}
                    onPageClick={onPageClick}
                    currentPage={currentPage}
                    bookRef={bookRef}
                />
            </Suspense>
        );
    }

    const isFullscreen = isFullscreenProp || false;
    const isNativeFS = typeof document !== 'undefined' && !!document.fullscreenElement;
    const isPreviewMode = typeof window !== 'undefined' && (window.location.pathname.includes('/preview') || window.location.pathname.includes('/share'));
    const isCanvasHovered = false; const setIsCanvasHovered = () => {};
    const [activePopup, setActivePopup] = useState(null);

    const closeAllPopups = useCallback(() => {
        if (!activePopup && !showTOC && !showThumbnailBar && !showSoundPopup && !showProfilePopup && !showBookmarkMenu && !showMoreMenu && !showNotesMenu && !showViewBookmarkPopup) {
            return;
        }
        setActivePopup(null);
        if (showTOC) setShowTOCMemo?.(false);
        if (showThumbnailBar) setShowThumbnailBarMemo?.(false);
        if (showSoundPopup) setShowSoundPopupMemo?.(false);
        if (showProfilePopup) setShowProfilePopup?.(false);
        setShowGalleryPopupMemo?.(false);
        setShowBookmarkMenuMemo?.(false);
        setShowMoreMenuMemo?.(false);
        setShowNotesMenuMemo?.(false);
        setShowViewBookmarkPopup?.(false);
        setShowAddNotesPopupMemo?.(false);
        setShowNotesViewerMemo?.(false);
    }, [activePopup, showTOC, showThumbnailBar, showSoundPopup, showProfilePopup, showBookmarkMenu, showMoreMenu, showNotesMenu, showViewBookmarkPopup, setShowTOCMemo, setShowThumbnailBarMemo, setShowSoundPopupMemo, setShowProfilePopup, setShowGalleryPopupMemo, setShowBookmarkMenuMemo, setShowMoreMenuMemo, setShowNotesMenuMemo, setShowViewBookmarkPopup, setShowAddNotesPopupMemo, setShowNotesViewerMemo]);

    const togglePopup = (popup, e) => {
        if (e) e.stopPropagation();
        const isOpening = activePopup !== popup;

        if (isOpening) {
            closeAllPopups();
            setActivePopup(popup);
        } else {
            setActivePopup(null);
        }
    };

    const containerRef = React.useRef(null);
    const [responsiveScale, setResponsiveScale] = useState(1);

    const initialWidth = (children && children.props && children.props.WIDTH) ? children.props.WIDTH : 400;
    const initialHeight = (children && children.props && children.props.HEIGHT) ? children.props.HEIGHT : 566;

    const [dimWidth, setDimWidth] = useState(isMobileLandscape ? initialWidth * 0.95 : initialWidth);
    const [dimHeight, setDimHeight] = useState(isMobileLandscape ? initialHeight * 0.9 : initialHeight);
    const aspectRatio = initialHeight / initialWidth;
    const isPortraitLayout = typeof window !== 'undefined' && window.innerHeight > window.innerWidth;

    // Reset dimensions to default when tablet mode changes or initial props change
    React.useEffect(() => {
        setDimWidth(isMobileLandscape ? initialWidth * 0.95 : initialWidth);
        setDimHeight(isMobileLandscape ? initialHeight * 0.9 : initialHeight);
    }, [isTablet, isMobileLandscape, initialWidth, initialHeight]);

    // Responsive scaling for Mobile Landscape and Tablet
    // Responsive scaling for Mobile Landscape and Tablet
    React.useEffect(() => {
        if (!isMobileLandscape && !isTablet) {
            setResponsiveScale(1);
            return;
        }

        const updateScale = () => {
            if (containerRef.current) {
                const cw = containerRef.current.clientWidth;
                const ch = containerRef.current.clientHeight;

                // Use a safety margin (95% of available space) to prevent clipping
                const availableW = cw * 0.95;
                const availableH = ch * 0.95;

                const isPortraitLayout = typeof window !== 'undefined' && window.innerHeight > window.innerWidth;

                // Spread dimensions (assuming 2 pages unless portrait mode)
                // Use the base dimension factors (0.95 for width, 0.9 for height on mobile landscape)
                const baseSpreadW = isMobileLandscape ? ((initialWidth * 0.95) * 2) : (isPortraitLayout ? initialWidth : initialWidth * 2);
                const baseSpreadH = isMobileLandscape ? (initialHeight * 0.9) : initialHeight;

                const scaleX = availableW / baseSpreadW;
                const scaleY = availableH / baseSpreadH;

                // Take the minimum scale to ensure it fits both width and height
                const fitScale = Math.min(scaleX, scaleY);
                setResponsiveScale(fitScale);
            }
        };

        // Initial update after a short delay to ensure DOM is settled
        const timer = setTimeout(updateScale, 300);

        window.addEventListener('resize', updateScale);
        return () => {
            clearTimeout(timer);
            window.removeEventListener('resize', updateScale);
        };
    }, [isMobileLandscape, isTablet, initialWidth, initialHeight]);

    const zoomSliderRef = React.useRef(null);
    const effectiveMaxZoom = Math.min(2, Math.max(1, Number(maxZoom ?? settings?.viewing?.zoomSettings?.maximumZoom ?? settings?.toolbar?.maximumZoom ?? 2) || 2));
    const activeZoomValue = currentZoom || 1;

    const handleZoomDrag = (e) => {
        if (!zoomSliderRef.current || !setCurrentZoom) return;
        const rect = zoomSliderRef.current.getBoundingClientRect();
        const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
        const percentage = rect.width > 0 ? x / rect.width : 0.5;
        const nextZoom = Math.round((0.5 + percentage * (effectiveMaxZoom - 0.5)) * 100) / 100;
        setCurrentZoom(nextZoom);
    };

    const zoomIn = () => {
        if (handleZoomIn) handleZoomIn();
        else setCurrentZoom?.(prev => Math.min(Math.round(((prev || 1) + 0.1) * 100) / 100, effectiveMaxZoom));
    };

    const zoomOut = () => {
        if (handleZoomOut) handleZoomOut();
        else setCurrentZoom?.(prev => Math.max(Math.round(((prev || 1) - 0.1) * 100) / 100, 0.5));
    };

    const localOffset = React.useMemo(() => {
        if (isPortraitLayout || (pages?.length ?? 0) <= 1) return 0;
        // Prioritize reactive offset passed directly from PreviewArea (which triggers on frame 0 of onTurning!)
        if (typeof offset === 'number') {
            if (offset === 0) return 0;
            return offset < 0 ? -(dimWidth / 2) : (dimWidth / 2);
        }
        if (currentPage === 0) {
            return -(dimWidth / 2);
        } else if (currentPage >= pages.length - 1 && pages.length % 2 === 0) {
            return (dimWidth / 2);
        }
        return 0;
    }, [currentPage, pages.length, dimWidth, offset, isPortraitLayout]);

    const originalBuildPageDoc = children && children.props && children.props.buildPageDoc;
    const localBuildPageDoc = React.useCallback((html, pageNum) => {
        const content = originalBuildPageDoc ? originalBuildPageDoc(html, pageNum) : html;
        const zoomFactor = dimWidth / initialWidth;
        // Inject zoom into the body style to ensure fixed-pixel templates scale with the container resolution
        if (typeof content === 'string' && content.includes('<body')) {
            return content.replace('<body', `<body style="zoom: ${zoomFactor};"`);
        }
        return content;
    }, [dimWidth, initialWidth, originalBuildPageDoc]);

    const modifiedChildren = React.useMemo(() => {
        if (!children) return null;
        return React.cloneElement(children, {
            WIDTH: dimWidth,
            HEIGHT: dimHeight,
            buildPageDoc: localBuildPageDoc
        });
    }, [children, dimWidth, dimHeight, localBuildPageDoc]);

    // Keyboard and Mouse Wheel Actions
    React.useEffect(() => {
        let lastKeyTime = 0;
        const handleKeyDown = (e) => {
            // Prevent interference with search input or other text fields
            if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;

            const now = Date.now();

            switch (e.key) {
                case 'ArrowRight':
                    if (now - lastKeyTime < 350) return;
                    lastKeyTime = now;
                    closeAllPopups();
                    bookRef.current?.pageFlip()?.flipNext();
                    break;
                case 'ArrowLeft':
                    if (now - lastKeyTime < 350) return;
                    lastKeyTime = now;
                    closeAllPopups();
                    bookRef.current?.pageFlip()?.flipPrev();
                    break;
                case 'ArrowUp':
                case '+':
                    closeAllPopups();
                    zoomIn();
                    break;
                case 'ArrowDown':
                case '-':
                    closeAllPopups();
                    zoomOut();
                    break;
                default:
                    break;
            }
        };

        let lastWheelTime = 0;
        const handleWheel = (e) => {
            if (e.ctrlKey) {
                e.preventDefault();
                if (e.deltaY < 0) zoomIn();
                else zoomOut();
            } else if (settings?.navigation?.mouseWheel) {
                // Allow wheel events in the whole canvas container to make scrolling on single pages work
                // But prevent flipping if scrolling inside a naturally scrollable element
                if (e.target.closest('.overflow-y-auto') || e.target.closest('.overflow-x-auto') || e.target.closest('.thumbnail-bar-container') || e.target.closest('input')) {
                    return;
                }
                
                const now = Date.now();
                if (now - lastWheelTime < 400 || bookRef.current?.pageFlip()?.isAnimating?.()) return;
                lastWheelTime = now;
                
                if (e.deltaY > 0) {
                    bookRef.current?.pageFlip()?.flipNext();
                } else if (e.deltaY < 0) {
                    bookRef.current?.pageFlip()?.flipPrev();
                }
            }
        };
        
        window.addEventListener('keydown', handleKeyDown);
        
        const container = containerRef.current;
        if (container) {
            container.addEventListener('wheel', handleWheel, { passive: false });
        }

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            if (container) {
                container.removeEventListener('wheel', handleWheel);
            }
        };
    }, [zoomIn, zoomOut, bookRef, closeAllPopups, settings?.navigation?.mouseWheel]);

    const [recommendations, setRecommendations] = React.useState([]);
    const scrollRef = React.useRef(null);
    const [hoveredIdx, setHoveredIdx] = React.useState(null);
    const [localSearchQuery, setLocalSearchQuery] = React.useState(searchQuery || '');
    const [pageInputValue, setPageInputValue] = React.useState(String(currentPage + 1));

    // Toolbar display settings
    const addTextBelowIcons = settings?.toolbar?.addTextBelowIcons ?? false;
    const textFont = settings?.toolbar?.textProperties?.font || 'inherit';

    // Helper: renders an icon button with optional text label below
    const renderToolbarBtn = (iconEl, label, onClick, extraStyle = {}, extraClassName = '') => (
        <button
            className={`transition-all duration-150 transform hover:scale-125 flex flex-col items-center justify-center relative z-[20] active:scale-95 ${(!addTextBelowIcons && isTablet) ? 'translate-y-[0.6vh]' : ''} ${extraClassName}`}
            style={{ ...extraStyle, fontFamily: textFont }}
            onClick={onClick}
        >
            {React.cloneElement(iconEl, {
                className: `${iconEl.props.className} ${isMobileLandscape ? '!w-[0.7vw] !h-[0.7vw]' : ''} pointer-events-none`
            })}
            {addTextBelowIcons && (
                <span
                    className={`${isMobileLandscape ? 'text-[0.35vw]' : isTablet ? 'text-[0.35vw]' : 'text-[0.55vw]'} font-medium  mt-[0.15vw] leading-none whitespace-nowrap`}
                    style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF'), fontFamily: textFont, opacity: extraStyle.opacity || 1 }}
                >
                    {label}
                </span>
            )}
        </button>
    );

    const [dockMousePos, setDockMousePos] = React.useState(null);


    React.useEffect(() => {
        setPageInputValue(String(currentPage + 1));
    }, [currentPage]);

    React.useEffect(() => {
        setLocalSearchQuery(searchQuery || '');
    }, [searchQuery]);

    const progressRef = React.useRef(null);
    const isDraggingProgressRef = React.useRef(false);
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

    const scroll = (direction) => {
        if (scrollRef.current) {
            const scrollAmount = window.innerWidth * 0.3;
            scrollRef.current.scrollBy({
                left: direction === 'left' ? -scrollAmount : scrollAmount,
                behavior: 'smooth'
            });
        }
    };

    const spreads = React.useMemo(() => {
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

    const [canScrollLeft, setCanScrollLeft] = React.useState(false);
    const [canScrollRight, setCanScrollRight] = React.useState(false);
    const [isOverflowing, setIsOverflowing] = React.useState(false);
    const [visibleIndices, setVisibleIndices] = React.useState([]);

    const [progressHover, setProgressHover] = React.useState({
        visible: false,
        x: 0,
        percentage: 0,
        pageIndex: 0,
        spread: null,
        rectWidth: 0
    });
    const progressHoverRef = React.useRef(null);

    const checkScroll = React.useCallback(() => {
        if (scrollRef.current) {
            const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;

            // Be more sensitive to overflow to ensure the effect kicks in early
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
                // Use a slightly larger margin for visibility detection to prevent flickering
                if (rect.right > containerRect.left + 1 && rect.left < containerRect.right - 1) {
                    visible.push(index);
                }
            });

            if (visible.length > 0) {
                setVisibleIndices(visible.sort((a, b) => a - b));
            }
        }
    }, [spreads.length, isTablet]);

    useEffect(() => {
        if (!scrollRef.current || !showThumbnailBar) return;

        // Perform checks at intervals during transitions to ensure correctness
        const interval = setInterval(checkScroll, 100);

        const resizeObserver = new ResizeObserver(() => {
            checkScroll();
        });

        resizeObserver.observe(scrollRef.current);
        checkScroll();

        return () => {
            clearInterval(interval);
            resizeObserver.disconnect();
        };
    }, [showThumbnailBar, checkScroll]);

    useEffect(() => {
        if (showThumbnailBar && scrollRef.current) {
            const activeElem = scrollRef.current.querySelector('.active-thumbnail');
            if (activeElem) {
                // Ensure the active thumbnail stays visible
                activeElem.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'center' });
            }
            // Small delay to let scroll happen before final check
            setTimeout(checkScroll, 50);
        }
    }, [currentPage, showThumbnailBar, checkScroll]);

    const isPdfProject = pages?.some(p => p.html && p.html.includes('data-name="PDF Background"'));

    return (
        <div className="flex-1 flex flex-col h-full w-full min-h-0 overflow-hidden relative" style={{ backgroundColor: backgroundSettings?.color || 'transparent' }}>
            {activePopup && <div className="fixed inset-0 z-[190] bg-transparent" onClick={() => closeAllPopups()} />}
            <div
                className="absolute inset-0 z-0"
                style={backgroundStyle}
            />
            {/* Top Bar - Clean Layout Bar */}
            {!hideHeader && (
                <div className="shrink-0 w-full z-[1000]">
                    <div
                        className={`${isMobileLandscape ? 'h-[5.5vh] pt-[0.5vh]' : isTablet ? 'h-[5.5vh]' : 'h-[7vh]'} flex items-center justify-between px-[2vw] w-full shadow-lg z-[1001] relative ${isFullscreen ? (!isCanvasHovered ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none') : ''}`}
                        style={{ backgroundColor: isTablet ? getLayoutColorRgba('bottom-toolbar-bg', '#555555') : getLayoutColorRgba('toolbar-bg', '87, 92, 156', '1') }}
                    />
                </div>
            )}

            {/* Canvas Area - Added min-h-0 to allow shrinking in flex layout */}
            <div
                ref={containerRef}
                className={`flex-1 min-h-0 flex items-center justify-center relative overflow-hidden ${isFullscreen ? 'p-0' : isMobileLandscape ? 'p-0' : 'py-[6vw] px-[2vw]'}`}
                onClick={() => {
                    setRecommendations([]);
                    closeAllPopups();
                }}
                onMouseMove={(e) => {
                    if (!isFullscreen) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const y = e.clientY - rect.top;
                    const EDGE_ZONE = 72;
                    const nearEdge = y < EDGE_ZONE || y > rect.height - EDGE_ZONE;
                    setIsCanvasHovered(!nearEdge);
                }}
                onMouseLeave={() => isFullscreen && setIsCanvasHovered(false)}
            >
                {/* Vertical Centered Navigation Arrows */}
                {(() => {
                    const isCover = typeof offset === 'number' ? offset < 0 : currentPage === 0;
                    const isBackCover = typeof offset === 'number' ? offset > 0 : (currentPage >= pages.length - 1 && pages.length % 2 === 0);
                    const isSinglePage = isPortraitLayout || isCover || isBackCover;

                    const hasPrev = currentPage > 0;
                    const hasNext = currentPage < pages.length - 1;

                    const bookHalfWidth = isSinglePage
                        ? (dimWidth * responsiveScale) / 2
                        : (dimWidth * responsiveScale);

                    const gap = (isTablet ? 3.5 : 4.5);
                    // Arrows sit at the spread position; the cover/back-cover shift is a GPU `translate` (no per-frame layout)
                    const arrowShift = (isCover || isBackCover) && !isPortraitLayout ? bookHalfWidth : 0;
                    const leftPos = `calc(50% - ${bookHalfWidth + arrowShift}px - ${gap}vw)`;
                    const rightPos = `calc(50% - ${bookHalfWidth + arrowShift}px - ${gap}vw)`;

                    return (
                        <>
                            {(settings?.navigation?.nextPrevButtons ?? true) && (
                                <button
                                    type="button"
                                    aria-label="Previous page"
                                    className={`absolute top-1/2 -translate-y-1/2 ${isTablet ? 'w-[1.7vw] h-[1.7vw]' : 'w-[2.2vw] h-[2.2vw]'} backdrop-blur-md rounded-[0.25vw] flex items-center justify-center shadow-lg group z-[200] ${!hasPrev ? 'pointer-events-none' : 'hover:brightness-110 cursor-pointer'}`}
                                    style={{
                                        left: leftPos,
                                        backgroundColor: getLayoutColorRgba('toolbar-bg', '87, 92, 156', '0.8'),
                                        color: getLayoutColor('toolbar-text-main', '#FFFFFF'),
                                        opacity: hasPrev ? 1 : 0,
                                        pointerEvents: hasPrev ? 'auto' : 'none',
                                        translate: `calc(${arrowShift}px - var(--fbe-arrow-nudge, 0px)) -50%`,
                                        transition: 'translate var(--fbe-nudge-dur, 0.85s) cubic-bezier(0.45, 0, 0.2, 1), opacity 0.35s ease, transform 0.2s ease'
                                    }}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        if (!hasPrev) return;
                                        closeAllPopups();
                                        bookRef.current?.pageFlip()?.flipPrev();
                                    }}
                                >
                                    <Icon icon="fluent:chevron-left-24-filled" className={`${isTablet ? 'w-[1vw] h-[1vw]' : 'w-[1.1vw] h-[1.1vw]'} ${!hasPrev ? '' : 'group-active:scale-90'} transition-transform`} />
                                </button>
                            )}

                            {(settings?.navigation?.nextPrevButtons ?? true) && (
                                <button
                                    type="button"
                                    aria-label="Next page"
                                    className={`absolute top-1/2 -translate-y-1/2 ${isTablet ? 'w-[1.7vw] h-[1.7vw]' : 'w-[2.2vw] h-[2.2vw]'} backdrop-blur-md rounded-[0.25vw] flex items-center justify-center shadow-lg group z-[200] ${!hasNext ? 'pointer-events-none' : 'hover:brightness-110 cursor-pointer'}`}
                                    style={{
                                        right: rightPos,
                                        backgroundColor: getLayoutColorRgba('toolbar-bg', '87, 92, 156', '0.8'),
                                        color: getLayoutColor('toolbar-text-main', '#FFFFFF'),
                                        opacity: hasNext ? 1 : 0,
                                        pointerEvents: hasNext ? 'auto' : 'none',
                                        translate: `calc(var(--fbe-arrow-nudge, 0px) - ${arrowShift}px) -50%`,
                                        transition: 'translate var(--fbe-nudge-dur, 0.85s) cubic-bezier(0.45, 0, 0.2, 1), opacity 0.35s ease, transform 0.2s ease'
                                    }}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        if (!hasNext) return;
                                        closeAllPopups();
                                        bookRef.current?.pageFlip()?.flipNext();
                                    }}
                                >
                                    <Icon icon="fluent:chevron-right-24-filled" className={`${isTablet ? 'w-[1vw] h-[1vw]' : 'w-[1.1vw] h-[1.1vw]'} ${!hasNext ? '' : 'group-active:scale-90'} transition-transform`} />
                                </button>
                            )}
                        </>
                    );
                })()}



                {/* Page Counter Badge */}
                {(settings?.navigation?.pageQuickAccess ?? true) && (
                    <div
                        className="absolute shadow-[0_4px_15px_rgba(0,0,0,0.1)] z-[900] flex items-center transition-all duration-300 backdrop-blur-sm"
                        style={{
                            backgroundColor: getLayoutColor('toolbar-text-main', '#FFFFFF'),
                            opacity: 'var(--toolbar-text-main-opacity, 1)',
                            left: isMobileLandscape ? '3vw' : (isSidebarOpen ? '0.5vw' : '1vw'),
                            bottom: isFullscreen ? (isMobileLandscape || isTablet ? 'calc(5vh + 1.25vw)' : 'calc(6.5vh + 1.25vw)') : '1.5vh',
                            borderRadius: isMobileLandscape ? '0.5vw' : isTablet ? '0.7vw' : '1vw',
                            padding: isMobileLandscape ? '0.2vw 0.4vw' : isTablet ? '0.3vw 0.5vw' : ((isSidebarOpen && !isFullscreen) ? '0.2vw 0.45vw' : '0.35vw 0.7vw')
                        }}
                    >
                        <span
                            className={`${isMobileLandscape ? 'text-[0.55vw]' : isTablet ? 'text-[0.65vw]' : ((isSidebarOpen && !isFullscreen) ? 'text-[0.6vw]' : 'text-[0.75vw]')} font-bold transition-colors`}
                            style={{ color: getLayoutColor('toolbar-bg', '#555555') }}
                        >Page </span>
                        <input
                            type="text"
                            aria-label="Current page number"
                            value={pageInputValue}
                            onChange={(e) => {
                                const val = e.target.value;
                                if (val === '' || /^\d+$/.test(val)) {
                                    setPageInputValue(val);
                                }
                            }}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.target.blur();
                                }
                            }}
                            onBlur={() => {
                                const pageNum = parseInt(pageInputValue, 10);
                                if (!isNaN(pageNum) && pageNum >= 1 && pageNum <= pages.length) {
                                    closeAllPopups();
                                    onPageClick(pageNum - 1);
                                } else {
                                    setPageInputValue(String(currentPage + 1));
                                }
                            }}
                            className={`${isMobileLandscape ? 'text-[0.55vw] mx-[0.2vw] px-[0.1vw] py-[0.05vw]' : isTablet ? 'text-[0.65vw] mx-[0.3vw] px-[0.15vw] py-[0.05vw]' : ((isSidebarOpen && !isFullscreen) ? 'text-[0.6vw] mx-[0.2vw] px-[0.15vw] py-[0vw]' : 'text-[0.75vw] mx-[0.35vw] px-[0.2vw] py-[0.05vw]')} font-bold rounded-[0.2vw] outline-none text-center transition-colors shadow-inner box-border`}
                            style={{
                                color: getLayoutColor('toolbar-bg', '#555555'),
                                backgroundColor: getLayoutColorAlpha('toolbar-bg', '87, 92, 156', 0.1),
                                border: `1px solid ${getLayoutColorAlpha('toolbar-bg', '87, 92, 156', 0.2)}`,
                                width: `${Math.max(String(pageInputValue || '').length, String(pages.length || 0).length) + 1.6}ch`,
                                minWidth: '3.2ch'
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
                            className={`${isMobileLandscape ? 'text-[0.55vw]' : isTablet ? 'text-[0.65vw]' : ((isSidebarOpen && !isFullscreen) ? 'text-[0.6vw]' : 'text-[0.75vw]')} font-bold transition-colors`}
                            style={{ color: getLayoutColor('toolbar-bg', '#555555') }}
                        > / {pages.length}</span>
                    </div>
                )}



                <div
                    className="relative flipbook-magazine-wrapper"
                    style={{
                        translate: `${localOffset}px 0`, transform: `scale(${responsiveScale})`,
                        transformOrigin: 'center center',
                        transition: 'translate 0.85s cubic-bezier(0.45, 0, 0.2, 1), transform 0.45s cubic-bezier(0.25, 1, 0.5, 1)',
                        width: isPortraitLayout ? dimWidth : dimWidth * 2,
                        height: dimHeight
                    }}
                >
                    {modifiedChildren}
                </div>
            </div>
            {/* Inline Bottom Toolbar Integration - Backward, Forward & Progress Slide Bar */}
            <div className="shrink-0 w-full z-[1000]">
                <div
                    className={`${isMobileLandscape ? 'h-[4vh] mb-[1vh]' : isTablet ? 'h-[5vh]' : 'h-[6.5vh]'} flex items-center justify-center px-[2vw] w-full z-[1001] shadow-[0_-0.5vw_2vw_rgba(0,0,0,0.2)] ${isFullscreen ? (!isCanvasHovered ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none') : 'relative'}`}
                    style={{ backgroundColor: isTablet ? getLayoutColor('bottom-toolbar-bg', '#555555') : getLayoutColorRgba('bottom-toolbar-bg', '87, 92, 156', '1') }}
                >
                    <div className={`flex items-center w-full ${isMobileLandscape ? 'max-w-[36vw] gap-[1vw]' : 'max-w-[44vw] gap-[1.4vw]'}`}>
                        <button
                            type="button"
                            aria-label="Backward to first page"
                            onClick={(e) => {
                                e.stopPropagation();
                                closeAllPopups();
                                onPageClick(0);
                            }}
                            disabled={currentPage <= 0}
                            className={`flex items-center justify-center transition-transform hover:scale-110 active:scale-95 ${currentPage <= 0 ? 'opacity-40 cursor-default' : 'cursor-pointer'}`}
                            style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF') }}
                        >
                            <Icon icon="ph:skip-back" className={`${isTablet ? 'w-[1vw] h-[1vw]' : 'w-[1.25vw] h-[1.25vw]'}`} />
                        </button>

                        <button
                            type="button"
                            aria-label={isAutoFlipping ? 'Pause' : 'Play'}
                            onClick={(e) => {
                                e.stopPropagation();
                                closeAllPopups();
                                setIsPlaying?.(!isAutoFlipping);
                            }}
                            className="flex items-center justify-center transition-transform hover:scale-110 active:scale-95 cursor-pointer"
                            style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF') }}
                        >
                            <Icon icon={isAutoFlipping ? "ph:pause-fill" : "ph:play-fill"} className={`${isTablet ? 'w-[1.05vw] h-[1.05vw]' : 'w-[1.35vw] h-[1.35vw]'}`} />
                        </button>

                        <button
                            type="button"
                            aria-label="Forward to last page"
                            onClick={(e) => {
                                e.stopPropagation();
                                closeAllPopups();
                                if (pages.length > 0) onPageClick(pages.length - 1);
                            }}
                            disabled={!pages.length || currentPage >= pages.length - 1}
                            className={`flex items-center justify-center transition-transform hover:scale-110 active:scale-95 ${!pages.length || currentPage >= pages.length - 1 ? 'opacity-40 cursor-default' : 'cursor-pointer'}`}
                            style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF') }}
                        >
                            <Icon icon="ph:skip-forward" className={`${isTablet ? 'w-[1vw] h-[1vw]' : 'w-[1.25vw] h-[1.25vw]'}`} />
                        </button>

                        <div
                            ref={progressRef}
                            className="flex-1 py-[2vh] relative cursor-pointer flex items-center select-none"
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
                            <div className={`w-full ${isMobileLandscape ? 'h-[0.2vw]' : isTablet ? 'h-[0.22vw]' : 'h-[0.25vw]'} rounded-full relative`}>
                                <div className="absolute inset-0 rounded-full" style={{ backgroundColor: getLayoutColor('toolbar-icon', '#FFFFFF'), opacity: isTablet ? 0.35 : 0.3 }} />
                                <div
                                    className="absolute top-0 left-0 h-full rounded-full transition-all duration-150 ease-out"
                                    style={{ backgroundColor: getLayoutColor('toolbar-icon', '#FFFFFF'), width: `${progressPercentage}%` }}
                                />
                                <div
                                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[0.65vw] h-[0.65vw] rounded-full shadow transition-all duration-150 ease-out"
                                    style={{ left: `${progressPercentage}%`, backgroundColor: getLayoutColor('toolbar-icon', '#FFFFFF') }}
                                />
                            </div>
                        </div>
                    </div>
                </div>
            </div>



        </div>
    );
});

export default Grid1Layout;
