import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { Icon } from '@iconify/react';

const TabletLayout1 = ({ children, bookRef, currentPage, pages, offset = 0, settings, logoSettings, showTOC, setShowTOCMemo, showThumbnailBar, setShowThumbnailBarMemo, onPageClick, showSoundPopup, setShowSoundPopupMemo, showProfilePopup, setShowProfilePopupMemo, showGalleryPopup, setShowGalleryPopupMemo, currentBook, activeLayout, handleFullScreen, currentZoom = 1, setCurrentZoom, handleZoomIn, handleZoomOut, resetZoom, maxZoom = 2, handleDownload, searchQuery, setSearchQuery, handleQuickSearch, bookName, isAutoFlipping, setIsPlaying, layoutColors: propLayoutColors }) => {
    const tabletContainerRef = useRef(null);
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
    const isDraggingProgressRef = useRef(false);
    const seekToProgressClientX = (clientX) => {
        if (!progressRef.current || !pages || pages.length <= 1) return;
        const rect = progressRef.current.getBoundingClientRect();
        const x = clientX - rect.left;
        const percentage = Math.max(0, Math.min(1, x / rect.width));
        const targetIdx = Math.round(percentage * (pages.length - 1));
        if (targetIdx !== currentPage) {
            setShowTOCMemo?.(false);
            setShowThumbnailBarMemo?.(false);
            if (onPageClick) onPageClick(targetIdx);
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


    const {
        addSearch = true,
        addPageNumber = true,
        addSerialNumberHeading = true,
        addSerialNumberSubheading = true,
        content: propContent,
        items: propItems,
        toc: propToc
    } = settings?.tocSettings || settings?.toc || {};

    const [inputPage, setInputPage] = useState(currentPage === 0 ? 1 : (currentPage || 1));

    useEffect(() => {
        setInputPage(currentPage === 0 ? 1 : (currentPage || 1));
    }, [currentPage]);

    const handlePageInputSubmit = (e) => {
        if (e.key === 'Enter' || e.type === 'blur') {
            let targetPage = parseInt(inputPage);
            const totalPages = Array.isArray(pages) ? pages.length : pages || 12;

            if (isNaN(targetPage)) {
                setInputPage(currentPage === 0 ? 1 : (currentPage || 1));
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

    // Keyboard and Mouse Wheel Actions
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

        let lastWheelTime = 0;
        const handleWheel = (e) => {
            if (e.ctrlKey) {
                e.preventDefault();
                if (e.deltaY < 0 && handleZoomIn) handleZoomIn();
                else if (e.deltaY > 0 && handleZoomOut) handleZoomOut();
            } else if (settings?.navigation?.mouseWheel ?? true) {
                // Prevent flipping if scrolling inside a naturally scrollable element
                if (e.target.closest('.overflow-y-auto') || e.target.closest('.overflow-x-auto') || e.target.closest('.thumbnail-bar') || e.target.closest('input') || e.target.closest('.no-scrollbar')) {
                    return;
                }
                
                const now = Date.now();
                if (now - lastWheelTime < 600) return; // Debounce to prevent rapid flipping
                
                if (e.deltaY > 0) {
                    bookRef.current?.pageFlip()?.flipNext();
                    lastWheelTime = now;
                } else if (e.deltaY < 0) {
                    bookRef.current?.pageFlip()?.flipPrev();
                    lastWheelTime = now;
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        
        const container = document.getElementById('tablet-layout-container') || window;
        container.addEventListener('wheel', handleWheel, { passive: false });

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            container.removeEventListener('wheel', handleWheel);
        };
    }, [settings?.navigation?.keyboard, settings?.navigation?.mouseWheel]);


    return (
        <div
            ref={tabletContainerRef}
            className="relative w-full h-full flex flex-col font-sans overflow-hidden "
            style={{ containerType: 'inline-size' }}
        >
            {/* Top Bar - Clean Layout Bar */}
            <div className="w-full h-[8%] flex items-center justify-between px-[2cqw] flex-shrink-0 z-10 shadow-md" style={{ backgroundColor: getLayoutColorRgba('toolbar-bg', '87, 92, 156', 1), color: getLayoutColor('toolbar-text-main', '#FFFFFF') }} />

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
                        className="flex items-center justify-center shrink-0 max-w-[calc(100%-14cqw)]"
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


            {/* Bottom Bar - Backward, Forward & Progress Slide Bar */}
            <div className="w-full h-[8%] flex items-center justify-center px-[2cqw] flex-shrink-0 z-10 shadow-[0_-2px_10px_rgba(0,0,0,0.1)]" style={{ backgroundColor: getLayoutColorRgba('bottom-toolbar-bg', '87, 92, 156', 1), color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}>
                <div className="flex items-center gap-[1.8cqw] w-full max-w-[56cqw]">
                    <button
                        type="button"
                        aria-label="Backward to first page"
                        onClick={() => onPageClick?.(0)}
                        disabled={!currentPage || currentPage <= 0}
                        className={`flex items-center justify-center transition-transform hover:scale-110 active:scale-95 ${!currentPage || currentPage <= 0 ? 'opacity-40 cursor-default' : 'cursor-pointer'}`}
                        style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF') }}
                    >
                        <Icon icon="ph:skip-back" className="w-[1.8cqw] h-[1.8cqw]" />
                    </button>

                    <button
                        type="button"
                        aria-label={isAutoFlipping ? 'Pause' : 'Play'}
                        onClick={(e) => {
                            e.stopPropagation();
                            setIsPlaying?.(!isAutoFlipping);
                        }}
                        className="flex items-center justify-center transition-transform hover:scale-110 active:scale-95 cursor-pointer"
                        style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF') }}
                    >
                        <Icon icon={isAutoFlipping ? "ph:pause-fill" : "ph:play-fill"} className="w-[1.9cqw] h-[1.9cqw]" />
                    </button>

                    <button
                        type="button"
                        aria-label="Forward to last page"
                        onClick={() => {
                            const total = Array.isArray(pages) ? pages.length : pages || 0;
                            if (total > 0) onPageClick?.(total - 1);
                        }}
                        disabled={!pages || currentPage >= (Array.isArray(pages) ? pages.length - 1 : pages - 1)}
                        className={`flex items-center justify-center transition-transform hover:scale-110 active:scale-95 ${!pages || currentPage >= (Array.isArray(pages) ? pages.length - 1 : pages - 1) ? 'opacity-40 cursor-default' : 'cursor-pointer'}`}
                        style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF') }}
                    >
                        <Icon icon="ph:skip-forward" className="w-[1.8cqw] h-[1.8cqw]" />
                    </button>

                    <div
                        ref={progressRef}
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
                        className="flex-1 py-[1.2cqw] relative cursor-pointer flex items-center select-none"
                    >
                        <div className="w-full h-[0.35cqw] rounded-full relative">
                            <div className="absolute inset-0 rounded-full" style={{ backgroundColor: getLayoutColorAlpha('toolbar-icon', '255,255,255', 0.3) }} />
                            <div
                                className="absolute left-0 top-0 h-full rounded-full transition-all duration-150"
                                style={{
                                    width: `${progressPercentage}%`,
                                    backgroundColor: getLayoutColor('toolbar-icon', '#FFFFFF')
                                }}
                            />
                            <div
                                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[1cqw] h-[1cqw] rounded-full shadow transition-all duration-150"
                                style={{ left: `${progressPercentage}%`, backgroundColor: getLayoutColor('toolbar-icon', '#FFFFFF') }}
                            />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default TabletLayout1;
