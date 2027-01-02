import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Icon } from '@iconify/react';
import { motion, AnimatePresence, useMotionValue, useSpring, useTransform } from 'framer-motion';
import MobileLayout1 from '../Mobile/MobileLayouts/MobileLayout1';
import PageThumbnail from '../common/PageThumbnail';
import BrandLogo from '../common/BrandLogo';

const hexToRgb = (hex) => {
    if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) return '255, 255, 255';
    const r = parseInt(hex.slice(1, 3), 16) || 0;
    const g = parseInt(hex.slice(3, 5), 16) || 0;
    const b = parseInt(hex.slice(5, 7), 16) || 0;
    return `${r}, ${g}, ${b}`;
};

const getLayoutColor = (id, defaultColor) =>
    `rgba(var(--${id}-rgb, ${hexToRgb(defaultColor)}), var(--${id}-opacity, 1))`;

const getLayoutColorRgba = (id, defaultRgb, defaultOpacity) =>
    `rgba(var(--${id}-rgb, ${defaultRgb}), var(--${id}-opacity, ${defaultOpacity}))`;

const getLayoutColorAlpha = (id, defaultRgb, alpha) => {
    return `rgba(var(--${id}-rgb, ${defaultRgb}), ${alpha})`;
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

const MagneticSidebarBtn = ({ iconEl, label, displayLabel, onClick, extraStyle = {}, extraClassName = '', mousePos, isTablet, hideTooltip = false, addTextBelowIcons = false, textFont }) => {
    const btnRef = React.useRef(null);
    const [showTooltip, setShowTooltip] = React.useState(false);
    const rawScale = useMotionValue(1);
    const scale = useSpring(rawScale, { stiffness: 380, damping: 26, mass: 0.5 });
    const rawGlow = useMotionValue(0);
    const glowOp = useSpring(rawGlow, { stiffness: 380, damping: 26, mass: 0.5 });
    const glowBg = useTransform(glowOp, v => `rgba(255,255,255,${v * 0.07})`);

    React.useEffect(() => {
        if (!mousePos || !btnRef.current) {
            rawScale.set(1);
            rawGlow.set(0);
            setShowTooltip(false);
            return;
        }
        const rect = btnRef.current.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dist = Math.hypot(mousePos.x - cx, mousePos.y - cy);

        const isInside = mousePos.x >= rect.left && mousePos.x <= rect.right &&
            mousePos.y >= rect.top && mousePos.y <= rect.bottom;
        setShowTooltip(isInside);

        const maxDist = 52;
        const t = Math.max(0, 1 - dist / maxDist);
        const eased = t * t * (3 - 2 * t);
        const focused = eased * eased;
        rawScale.set(1 + 0.32 * focused);
        rawGlow.set(focused);
    }, [mousePos]);

    return (
        <button
            ref={btnRef}
            onFocus={() => setShowTooltip(true)}
            onBlur={() => setShowTooltip(false)}
            onMouseEnter={() => setShowTooltip(true)}
            onMouseLeave={() => setShowTooltip(false)}
            className={`flex flex-col items-center justify-center relative z-[20] ${extraClassName || ''}`}
            style={{ ...extraStyle, fontFamily: textFont, border: 'none', outline: 'none', cursor: 'pointer', padding: 0, background: 'transparent' }}
            onClick={(e) => { setShowTooltip(false); if (onClick) onClick(e); }}
        >
            <motion.div
                style={{ scale, transformOrigin: 'center center', willChange: 'transform' }}
                className="flex flex-col items-center justify-center"
                whileTap={{ scale: 0.91 }}
            >
                <motion.span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: '0.15vw', padding: '0.15vw', background: glowBg }}>
                    {iconEl}
                </motion.span>
            </motion.div>
            {addTextBelowIcons && (
                <span
                    className={`${'text-[0.55vw]'} font-medium mt-[0.15vw] leading-snug text-center`}
                    style={{ color: extraStyle?.color || '#FFFFFF', fontFamily: textFont, opacity: extraStyle?.opacity || 1 }}
                >{displayLabel ?? label}</span>
            )}

            {/* Custom tooltip for side bar (appears right of button) â€” hidden when label text is shown */}
            {showTooltip && !hideTooltip && !addTextBelowIcons && (
                <div
                    className="absolute left-full ml-[1.2vw] top-1/2 -translate-y-1/2 whitespace-nowrap"
                    style={{
                        background: 'rgba(10, 10, 12, 0.55)',
                        backdropFilter: 'blur(30px)',
                        WebkitBackdropFilter: 'blur(30px)',
                        transform: 'translateZ(0)',
                        isolation: 'isolate',
                        border: '1px solid rgba(255, 255, 255, 0.15)',
                        color: '#ffffff',
                        padding: '0.25vw 0.5vw',
                        borderRadius: '0.3vw',
                        fontSize: '0.65vw',
                        boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)',
                        pointerEvents: 'none',
                        zIndex: 9999,
                    }}
                >
                    {label}
                    {/* CSS Triangle Arrow pointing left */}
                    <div
                        className="absolute right-full top-1/2 -translate-y-1/2 w-0 h-0 border-solid border-t-transparent border-b-transparent border-r-[0.45vw] border-t-[0.35vw] border-b-[0.35vw]"
                        style={{ borderRightColor: 'rgba(10, 10, 12, 0.55)' }}
                    />
                </div>
            )}
        </button>
    );
};

const Grid4Layout = ({
    children,
    settings,
    bookName,
    searchQuery,
    setSearchQuery,
    handleQuickSearch,
    setShowThumbnailBarMemo,
    setShowTOCMemo,
    setShowAddNotesPopupMemo,
    setShowAddBookmarkPopupMemo,
    setShowViewBookmarkPopup,
    setShowNotesViewerMemo,
    bookRef,
    pages,
    setIsPlaying,
    isAutoFlipping,
    handleShare,
    handleDownload,
    handleFullScreen,
    setShowProfilePopup,
    showProfilePopup,
    logoSettings,
    logoObjectFit,
    logoCropStyle,
    currentPage,
    pagesCount,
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
    bookmarks,
    notes,
    onUpdateBookmark,
    onDeleteBookmark,
    onNavigate,
    profileSettings,
    isSidebarOpen,
    showViewBookmarkPopup,
    backgroundSettings,
    backgroundStyle,
    isMuted,
    onToggleAudio,
    showSoundPopup,
    setShowSoundPopupMemo,
    showGalleryPopup,
    setShowGalleryPopupMemo,
    showSharePopup,
    showExportPopup,
    activeLayout,
    isTablet,
    isMobile,
    isMobileLandscape = false,
    showTOC,
    isEditor = false,
    isFullscreen: isFullscreenProp
    ,
    offset = 0,
}) => {
    const [viewportWidth, setViewportWidth] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 1920));
    useEffect(() => {
        const handleResize = () => setViewportWidth(window.innerWidth);
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    // If mobile view is active, delegate entirely to MobileLayout1 (as fallback)
    if (isMobile && !isMobileLandscape) {
        return (
            <MobileLayout1
                settings={settings}
                bookName={bookName}
                searchQuery={searchQuery}
                setSearchQuery={setSearchQuery}
                handleQuickSearch={handleQuickSearch}
                setShowThumbnailBarMemo={setShowThumbnailBarMemo}
                setShowTOCMemo={setShowTOCMemo}
                setShowAddNotesPopupMemo={setShowAddNotesPopupMemo}
                setShowAddBookmarkPopupMemo={setShowAddBookmarkPopupMemo}
                setShowViewBookmarkPopup={setShowViewBookmarkPopup}
                setShowNotesViewerMemo={setShowNotesViewerMemo}
                bookRef={bookRef}
                pages={pages}
                setIsPlaying={setIsPlaying}
                isAutoFlipping={isAutoFlipping}
                handleShare={handleShare}
                handleDownload={handleDownload}
                handleFullScreen={handleFullScreen}
                setShowProfilePopup={setShowProfilePopup}
                logoSettings={logoSettings}
                currentPage={currentPage}
                pagesCount={pages?.length || 0}
                currentZoom={currentZoom}
                onPageClick={onPageClick}
                bookmarks={bookmarks}
                onDeleteBookmark={onDeleteBookmark}
                onUpdateBookmark={onUpdateBookmark}
                notes={notes}
                onAddNote={onAddNote}
                profileSettings={profileSettings}
                activeLayout={activeLayout}
            />
        );
    }
    const initialWidth = (children && children.props && children.props.WIDTH) ? children.props.WIDTH : 400;
    const initialHeight = (children && children.props && children.props.HEIGHT) ? children.props.HEIGHT : 566;

    const [dimWidth, setDimWidth] = useState(initialWidth);
    const [dimHeight, setDimHeight] = useState(initialHeight);
    const aspectRatio = initialHeight / initialWidth;
    const containerRef = React.useRef(null);

    // Reset dimensions to default when tablet mode changes or initial props change
    React.useEffect(() => {
        setDimWidth(initialWidth);
        setDimHeight(initialHeight);
    }, [isTablet, initialWidth, initialHeight]);



    const effectiveMaxZoom = Math.min(2, Math.max(1, Number(maxZoom ?? settings?.viewing?.zoomSettings?.maximumZoom ?? settings?.toolbar?.maximumZoom ?? 2) || 2));

    const zoomIn = () => {
        if (handleZoomIn) handleZoomIn();
        else setCurrentZoom?.(prev => Math.min(Math.round(((prev || 1) + 0.1) * 100) / 100, effectiveMaxZoom));
    };

    const zoomOut = () => {
        if (handleZoomOut) handleZoomOut();
        else setCurrentZoom?.(prev => Math.max(Math.round(((prev || 1) - 0.1) * 100) / 100, 0.5));
    };

    const handleResetZoom = React.useCallback(() => {
        if (resetZoom) resetZoom();
        else {
            setCurrentZoom?.(1);
            setZoomPan?.({ x: 0, y: 0 });
        }
    }, [resetZoom, setCurrentZoom, setZoomPan]);

    // Keyboard and Mouse Wheel Actions
    React.useEffect(() => {
        let lastKeyTime = 0;
        const handleKeyDown = (e) => {
            if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
            const now = Date.now();

            switch (e.key) {
                case 'ArrowRight':
                    if (now - lastKeyTime < 350) return;
                    lastKeyTime = now;
                    bookRef.current?.pageFlip()?.flipNext();
                    break;
                case 'ArrowLeft':
                    if (now - lastKeyTime < 350) return;
                    lastKeyTime = now;
                    bookRef.current?.pageFlip()?.flipPrev();
                    break;
                case 'ArrowUp':
                case '+':
                    if (e.ctrlKey || e.metaKey) return;
                    zoomIn();
                    break;
                case 'ArrowDown':
                case '-':
                    if (e.ctrlKey || e.metaKey) return;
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
                if (e.target.closest('.overflow-y-auto') || e.target.closest('.overflow-x-auto') || e.target.closest('.thumbnail-bar-container') || e.target.closest('input')) {
                    return;
                }

                if (!e.target.closest('.turn-book, #turn-book, [data-turn-book], .flipbook-magazine-wrapper, .fbe-book, .fbe-wrapper, [data-fbe]')) {
                    return;
                }
                const now = Date.now();
                if (now - lastWheelTime < 400 || bookRef.current?.pageFlip()?.isAnimating?.()) return;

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
        const container = containerRef?.current;
        if (container) {
            container.addEventListener('wheel', handleWheel, { passive: false });
        } else {
            window.addEventListener('wheel', handleWheel, { passive: false });
        }

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            if (container) {
                container.removeEventListener('wheel', handleWheel);
            } else {
                window.removeEventListener('wheel', handleWheel);
            }
        };
    }, [zoomIn, zoomOut, bookRef, settings?.navigation?.mouseWheel]);

    const localOffset = React.useMemo(() => {
        if (offset === 0) return 0; // Use offset prop to respect single page mode
        // Follow the offset sign from PreviewArea (set when a turn STARTS) so centring glides with the page
        if (typeof offset === 'number') return offset < 0 ? -(dimWidth / 2) : (dimWidth / 2);
        if (currentPage === 0) {
            return -(dimWidth / 2);
        } else if (currentPage >= pages.length - 1) {
            return (currentPage % 2 === 0) ? -(dimWidth / 2) : (dimWidth / 2);
        }
        return 0;
    }, [currentPage, pages.length, dimWidth, offset]);

    const modifiedChildren = React.useMemo(() => {
        if (!children) return null;
        return React.cloneElement(children, {
            WIDTH: dimWidth,
            HEIGHT: dimHeight,
        });
    }, [children, dimWidth, dimHeight]);

    const isPdfProject = pages?.some(p => p.html && p.html.includes('data-name="PDF Background"'));
    const totalPages = pagesCount;
    let progressPercentage = 0;
    if (totalPages > 1) {
        if (currentPage >= totalPages - 1) {
            progressPercentage = 100;
        } else if (totalPages % 2 !== 0 && currentPage >= totalPages - 2) {
            progressPercentage = 100;
        } else {
            progressPercentage = (currentPage / (totalPages - 1)) * 100;
        }
    }

    const [showThumbnails, setShowThumbnails] = useState(false);
    // using showProfilePopup instead of showProfilePopup local state
    const [recommendations, setRecommendations] = useState([]);
    const [localSearchQuery, setLocalSearchQuery] = useState(searchQuery);
    const [tocSearchQuery, setTocSearchQuery] = useState('');
    const isFullscreen = isFullscreenProp || false;
    const isCanvasHovered = false; const setIsCanvasHovered = () => { };
    const [sidebarMousePos, setSidebarMousePos] = useState(null);
    const isBigBars = !isEditor || (isFullscreen && typeof document !== 'undefined' && !!document.fullscreenElement);
    const scrollRef = useRef(null);
    const buttonsRef = useRef(null);
    const sidebarContentRef = useRef(null);
    const previewAreaRef = useRef(null);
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

    const getProgressInfoFromClientX = (clientX) => {
        if (!progressRef.current || totalPages <= 1 || spreads.length === 0) return null;
        const rect = progressRef.current.getBoundingClientRect();
        const x = clientX - rect.left;
        const boundedX = Math.max(0, Math.min(x, rect.width));
        const percentage = rect.width > 0 ? boundedX / rect.width : 0;
        const targetIdx = Math.round(percentage * (totalPages - 1));
        const activeSpread = spreads.find(s => s.indices.includes(targetIdx)) || spreads[0];
        return { boundedX, percentage, targetIdx, activeSpread, rectWidth: rect.width };
    };

    const scheduleProgressHover = (clientX) => {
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
    };

    const hideProgressHover = () => {
        if (progressHoverRef.current) cancelAnimationFrame(progressHoverRef.current);
        isScrubbingRef.current = false;
        setProgressHover(prev => (prev.visible ? { ...prev, visible: false } : prev));
    };

    const handleProgressClick = (e) => {
        if (skipNextClickRef.current) {
            skipNextClickRef.current = false;
            return;
        }
        const info = getProgressInfoFromClientX(e.clientX);
        if (!info) return;
        onPageClick(info.targetIdx);
    };

    useEffect(() => {
        setLocalSearchQuery(searchQuery);
    }, [searchQuery]);

    const [pageInputValue, setPageInputValue] = useState(String(currentPage + 1));

    useEffect(() => {
        setPageInputValue(String(currentPage + 1));
    }, [currentPage]);

    useEffect(() => {
        const handleFullscreenChange = () => {
            // isFullscreen is derived from the prop, no local setter needed
        };
        document.addEventListener('fullscreenchange', handleFullscreenChange);
        document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
        return () => {
            document.removeEventListener('fullscreenchange', handleFullscreenChange);
            document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
        };
    }, []);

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



    useEffect(() => {
        if (showThumbnails && scrollRef.current) {
            const activeElem = scrollRef.current.querySelector('.active-thumbnail');
            if (activeElem) {
                activeElem.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
        }
    }, [currentPage, showThumbnails]);

    useEffect(() => {
        if (!showThumbnails || !progressHover.visible || !progressHover.spread || !scrollRef.current) return;
        const hoveredSpreadIdx = spreads.findIndex(s => s.indices[0] === progressHover.spread.indices[0]);
        if (hoveredSpreadIdx < 0) return;
        const hoveredElem = scrollRef.current.querySelector(`[data-index="${hoveredSpreadIdx}"]`);
        if (hoveredElem) {
            hoveredElem.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        }
    }, [showThumbnails, progressHover.visible, progressHover.spread, spreads]);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (showThumbnails || showTOC || showProfilePopup || showSoundPopup) {
                const isClickOnPreview = previewAreaRef.current?.contains(event.target);

                if (isClickOnPreview) {
                    setShowThumbnails(false);
                    setShowTOCMemo?.(false);
                    setShowProfilePopup(false);
                    setShowSoundPopupMemo?.(false);
                }
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [showThumbnails, showTOC, showProfilePopup, showSoundPopup, setShowSoundPopupMemo]);

    // Toolbar display settings
    const addTextBelowIcons = settings?.toolbar?.addTextBelowIcons ?? false;
    const textFont = settings?.toolbar?.textProperties?.font || 'inherit';

    const renderSidebarBtn = (iconEl, label, onClick, extraStyle = {}, displayLabel = undefined, hideTooltip = false) => (
        <MagneticSidebarBtn
            iconEl={iconEl}
            label={label}
            displayLabel={displayLabel}
            onClick={onClick}
            extraStyle={extraStyle}
            mousePos={sidebarMousePos}
            isTablet={isTablet}
            hideTooltip={hideTooltip}
            addTextBelowIcons={addTextBelowIcons}
            textFont={textFont}
        />
    );


    if (isTablet) {
        return (
            <div className="flex-1 flex flex-col h-full w-full min-h-0 overflow-hidden relative font-sans" style={backgroundStyle}>
                <div className="flex-1 flex items-center justify-center relative overflow-hidden my-[0.8vh]">
                    <div
                        className="transition-transform duration-600 ease-in-out"
                        style={{
                            translate: `${localOffset}px 0`, transform: `scale(1)`,
                            transition: 'translate 0.85s cubic-bezier(0.45, 0, 0.2, 1), transform 0.6s ease-in-out',
                            transformOrigin: 'center center'
                        }}
                    >
                        {modifiedChildren}
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="flex-1 flex flex-col h-full w-full min-h-0 overflow-hidden relative font-sans" style={backgroundStyle} onClick={() => setRecommendations([])}>
            {/* Top Bar: Brand - Title - Search */}
            <div className={`${isMobileLandscape ? 'h-[12%]' : isFullscreen ? 'h-[6vh]' : (!isBigBars ? 'h-[6.5vh]' : 'h-[7.5vh]')} flex items-center justify-between px-[1.5vw] shrink-0 w-full z-[1010] border-b border-white/5 shadow-lg transition-all duration-500 ${isFullscreen ? `absolute top-0 left-0 ${(!isCanvasHovered || showThumbnails || showTOC || showProfilePopup || showSoundPopup) ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}` : 'relative'}`} style={{ backgroundColor: getLayoutColor('toolbar-bg', '#555555') }}>
                <div className="flex items-center shrink-0">
                    <BrandLogo
                        logoSettings={logoSettings}
                        settings={settings}
                        isTablet={isTablet}
                        logoObjectFit={logoObjectFit}
                        logoCropStyle={logoCropStyle}
                    />
                </div>

                <div className={`absolute left-1/2 -translate-x-1/2 text-center pointer-events-none ${isMobileLandscape ? 'mt-[1.5vh]' : ''}`}>
                    <span className={`${isMobileLandscape ? 'text-[2.2vw]' : 'text-[1.25vw]'} font-medium tracking-tight whitespace-nowrap`} style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}>{/* {bookName} */}</span>
                </div>

                {/* Search Wrapper */}
                {(settings?.interaction?.search ?? true) && !isPdfProject && (
                    <div className={`relative ${isMobileLandscape ? 'mr-[5vw]' : ''}`} onClick={(e) => e.stopPropagation()}>
                        <div className={`flex items-center ${isMobileLandscape ? 'px-[1.5vw] py-[1vh] w-[22vw]' : 'px-[1vw] py-[0.5vh] w-[16vw]'} shadow-sm border border-black/10 transition-all relative z-[101]`}
                            style={{ backgroundColor: getLayoutColor('search-bg-v2', '#E0E3F5') }}>
                            <Icon icon="lucide:search" className={`${'w-[1.2vw] h-[1.2vw]'}`} style={{ color: getLayoutColor('search-text-v1', '#555555') }} />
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
                                        setSearchQuery(localSearchQuery);
                                        handleQuickSearch(localSearchQuery);
                                        setRecommendations([]);
                                    }
                                }}
                                placeholder="Quick Search..."
                                className={`bg-transparent border-0 outline-none focus:ring-0 ${'text-[0.9vw]'} ml-[0.8vw] w-full font-medium`}
                                style={{
                                    color: getLayoutColor('search-text-v1', '#555555'),
                                    '--placeholder-color': getLayoutColorRgba('search-text-v1', '87, 92, 156', '0.7')
                                }}
                            />
                        </div>

                        {/* Recommendations Dropdown */}
                        {recommendations.length > 0 && (
                            <div className={`absolute top-full left-0 ${'w-[16vw]'} shadow-2xl z-[100] overflow-hidden -mt-[1px] bg-white animate-in fade-in slide-in-from-top-1 duration-200`}
                                onClick={(e) => e.stopPropagation()}
                            >
                                <div className="w-full h-full border-x border-b border-gray-100"
                                    style={{ backgroundColor: `rgba(var(--toc-bg-rgb, 255, 255, 255), calc(0.4 + var(--toc-bg-opacity, 1) * 0.6))` }}
                                >
                                    <div className="px-[1.2vw] py-[1.2vh]">
                                        <span className={`${'text-[1vw]'} font-bold`} style={{ color: getLayoutColor('dropdown-text', '#3E4491') }}>Suggestion</span>
                                    </div>
                                    <div className="flex flex-col pb-[1vh]">
                                        {recommendations.map((rec, idx) => (
                                            <div key={`${rec.word}-${rec.pageNumber}-${idx}`}>
                                                <button
                                                    className="flex items-center justify-between px-[1.2vw] py-[0.8vh] hover:bg-black/5 transition-colors group w-full text-left"
                                                    style={{ color: getLayoutColor('dropdown-text', '#555555') }}
                                                    onClick={() => {
                                                        onPageClick(rec.pageNumber - 1);
                                                        const fullQuery = rec.word + (rec.context ? ' ' + rec.context : '');
                                                        setLocalSearchQuery(fullQuery);
                                                        setSearchQuery(fullQuery);
                                                        setRecommendations([]);
                                                    }}
                                                >
                                                    <div className="flex flex-col items-start overflow-hidden flex-1 mr-[0.5vw]">
                                                        <span className={`${'text-[0.9vw]'} opacity-90 group-hover:opacity-100 truncate w-full text-left`}>
                                                            <span className="font-bold mr-[0.3vw]" style={{ fontWeight: 800 }}>{rec.word}</span>
                                                            {rec.context && <span className="font-normal opacity-70">{rec.context}</span>}
                                                        </span>
                                                    </div>
                                                    <span className={`${'text-[0.85vw]'} font-medium opacity-80 tabular-nums shrink-0`}>Pg {rec.pageNumber}</span>
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Main Middle Container */}
            <div className="flex-1 flex flex-row min-h-0 relative overflow-hidden">
                {/* Left Sidebar */}
                <div
                    ref={buttonsRef}
                    onMouseMove={(e) => setSidebarMousePos({ x: e.clientX, y: e.clientY })}
                    onMouseLeave={() => setSidebarMousePos(null)}
                    className={`${isMobileLandscape ? 'w-[10vw] items-end pr-[1.5vw]' : isFullscreen ? 'w-[3.6vw] items-center py-[15vh]' : (!isBigBars ? 'w-[3.5vw] items-center py-[4vh]' : 'w-[4.2vw] items-center py-[4vh]')} flex flex-col justify-evenly border-r border-white/5 shadow-xl z-[1000] shrink-0 transition-all duration-500 ${isFullscreen ? `absolute left-0 top-0 bottom-0 ${(!isCanvasHovered || showThumbnails || showTOC || showProfilePopup || showSoundPopup) ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}` : 'relative'}`} style={{ backgroundColor: getLayoutColor('toolbar-bg', '#555555') }}>

                    {(settings?.navigation?.tableOfContents ?? true) && renderSidebarBtn(
                        <Icon icon="fluent:text-bullet-list-24-filled" className={`${isMobileLandscape ? 'w-[2.4vw] h-[2.4vw]' : (isFullscreen && typeof document !== 'undefined' && !!document.fullscreenElement) ? ('w-[1.35vw] h-[1.35vw]') : ('w-[1.2vw] h-[1.2vw]')}`} />,
                        "TOC",
                        () => {
                            setShowTOCMemo(!showTOC);
                            setShowThumbnails(false);
                            setShowProfilePopup(false);
                            setShowSoundPopupMemo?.(false);
                        },
                        { color: getLayoutColor('toolbar-icon', '#FFFFFF') },
                        "TOC",
                        showTOC
                    )}

                    {(settings?.navigation?.pageThumbnails ?? true) && renderSidebarBtn(
                        <Icon icon="ph:squares-four-fill" className={`${isMobileLandscape ? 'w-[2.4vw] h-[2.4vw]' : (isFullscreen && typeof document !== 'undefined' && !!document.fullscreenElement) ? ('w-[1.35vw] h-[1.35vw]') : ('w-[1.2vw] h-[1.2vw]')}`} />,
                        "Thumbnails",
                        () => {
                            if (!showThumbnails) {
                                if (progressHoverRef.current) cancelAnimationFrame(progressHoverRef.current);
                                setProgressHover(prev => (prev.visible ? { ...prev, visible: false } : prev));
                            }
                            setShowThumbnails(!showThumbnails);
                            setShowTOCMemo?.(false);
                            setShowProfilePopup(false);
                            setShowSoundPopupMemo?.(false);
                        },
                        { color: getLayoutColor('toolbar-icon', '#FFFFFF') },
                        undefined,
                        showThumbnails
                    )}

                    {(settings?.interaction?.gallery ?? true) && renderSidebarBtn(
                        <Icon icon="clarity:image-gallery-solid" className={`${isMobileLandscape ? 'w-[2.4vw] h-[2.4vw]' : (isFullscreen && typeof document !== 'undefined' && !!document.fullscreenElement) ? ('w-[1.35vw] h-[1.35vw]') : ('w-[1.2vw] h-[1.2vw]')}`} />,
                        "Gallery",
                        () => {
                            setShowGalleryPopupMemo(true);
                            setShowThumbnails(false);
                            setShowTOCMemo?.(false);
                            setShowProfilePopup(false);
                            setShowSoundPopupMemo?.(false);
                        },
                        { color: getLayoutColor('toolbar-icon', '#FFFFFF') },
                        undefined,
                        showGalleryPopup
                    )}

                    {(settings?.media?.backgroundAudio ?? true) && renderSidebarBtn(
                        <Icon icon="solar:music-notes-bold" className={`${isMobileLandscape ? 'w-[2.2vw] h-[2.2vw]' : (isFullscreen && typeof document !== 'undefined' && !!document.fullscreenElement) ? ('w-[1.35vw] h-[1.35vw]') : ('w-[1.2vw] h-[1.2vw]')}`} />,
                        "Sound",
                        (e) => {
                            e.stopPropagation();
                            setShowSoundPopupMemo?.(!showSoundPopup);
                            setShowTOCMemo?.(false);
                            setShowThumbnails(false);
                            setShowProfilePopup(false);
                        },
                        { color: isMuted ? getLayoutColorRgba('toolbar-icon', '255, 255, 255', '0.3') : getLayoutColor('toolbar-icon', '#FFFFFF') },
                        undefined,
                        showSoundPopup
                    )}



                    {(settings?.shareExport?.share ?? true) && renderSidebarBtn(
                        <Icon icon="mage:share-fill" className={`${isMobileLandscape ? 'w-[2.4vw] h-[2.4vw]' : (isFullscreen && typeof document !== 'undefined' && !!document.fullscreenElement) ? ('w-[1.35vw] h-[1.35vw]') : ('w-[1.2vw] h-[1.2vw]')}`} />,
                        "Share",
                        () => {
                            handleShare();
                            setShowThumbnails(false);
                            setShowTOC(false);
                            setShowProfilePopup(false);
                            setShowTOCMemo?.(false);
                            setShowProfilePopup(false);
                            setShowSoundPopupMemo?.(false);
                        },
                        { color: getLayoutColor('toolbar-icon', '#FFFFFF') },
                        undefined,
                        showSharePopup
                    )}

                    {(settings?.shareExport?.download ?? true) && renderSidebarBtn(
                        <Icon icon="meteor-icons:download" className={`${isMobileLandscape ? 'w-[2.4vw] h-[2.4vw]' : (isFullscreen && typeof document !== 'undefined' && !!document.fullscreenElement) ? ('w-[1.35vw] h-[1.35vw]') : ('w-[1.2vw] h-[1.2vw]')}`} />,
                        "Download",
                        () => {
                            handleDownload();
                            setShowThumbnails(false);
                            setShowTOCMemo?.(false);
                            setShowProfilePopup(false);
                            setShowSoundPopupMemo?.(false);
                        },
                        { color: getLayoutColor('toolbar-icon', '#FFFFFF') },
                        undefined,
                        showExportPopup
                    )}

                    {(settings?.viewing?.fullScreen ?? true) && renderSidebarBtn(
                        <Icon icon={isFullscreen ? "mingcute:fullscreen-exit-fill" : "lucide:fullscreen"} className={`${isMobileLandscape ? 'w-[2.4vw] h-[2.4vw]' : (isFullscreen && typeof document !== 'undefined' && !!document.fullscreenElement) ? ('w-[1.35vw] h-[1.35vw]') : ('w-[1.2vw] h-[1.2vw]')}`} />,
                        isFullscreen ? "Exit Fullscreen" : "Fullscreen",
                        () => {
                            handleFullScreen();
                            setShowThumbnails(false);
                            setShowTOC(false);
                            setShowProfilePopup(false);
                            setShowSoundPopupMemo?.(false);
                        },
                        { color: getLayoutColor('toolbar-icon', '#FFFFFF') }
                    )}
                </div>

                {/* Vertical Thumbnail Sidebar Integration */}
                {(settings?.navigation?.pageThumbnails ?? true) && showThumbnails && (() => {
                    const thumbPageWidth = initialWidth || 400;
                    const thumbPageHeight = initialHeight || 566;
                    const isLandscapeBook = thumbPageWidth > thumbPageHeight;
                    const sidebarWidthClass = isLandscapeBook
                        ? (isMobileLandscape ? 'w-[16vw]' : 'w-[18vw]')
                        : 'w-[14vw]';
                    const sidebarPosClass = isMobileLandscape
                        ? `left-[10vw] ${sidebarWidthClass}`
                        : isFullscreen
                            ? `left-[3.6vw] ${sidebarWidthClass} top-[6vh] bottom-[6vh]`
                            : (!isBigBars ? `left-[3.5vw] ${sidebarWidthClass} top-0 bottom-0` : `left-[4.2vw] ${sidebarWidthClass} top-0 bottom-0`);

                    return (
                        <div className={`absolute ${sidebarPosClass} bg-white z-30 border-r border-gray-200 shadow-lg`}>
                            <div ref={sidebarContentRef} className="flex flex-col h-full animate-in slide-in-from-left duration-300"
                                style={{ backgroundColor: `rgba(var(--dropdown-bg-rgb, 255, 255, 255), calc(0.4 + var(--dropdown-bg-opacity, 1) * 0.6))` }}
                            >
                                {/* Header */}
                                <div className="flex flex-col pt-[1.5vh] pb-0">
                                    <div className="flex items-center justify-between px-[1vw]">
                                        <span
                                            className="text-[1vw] font-bold"
                                            style={{ color: getLayoutColor('dropdown-text', '#3E4491'), fontFamily: "'Poppins', sans-serif" }}
                                        >Thumbnail</span>
                                        <button
                                            onClick={() => setShowThumbnails(false)}
                                            className="transition-colors opacity-60 hover:opacity-100"
                                            style={{ color: getLayoutColor('dropdown-text', '#3E4491') }}
                                        >
                                            <Icon icon="lucide:x" className="w-[1.2vw] h-[1.2vw]" />
                                        </button>
                                    </div>
                                    <div className="mt-[0.6vh] mb-[1vh] rounded-full" style={{ height: '1px', backgroundColor: getLayoutColor('dropdown-text', '#3E4491'), opacity: 0.5, margin: '0' }} />
                                </div>

                                {/* Vertically Scrollable List */}
                                <div
                                    ref={scrollRef}
                                    className={`flex-1 overflow-y-auto custom-scrollbar flex flex-col items-center scroll-py-[1.4vh] ${isLandscapeBook ? 'px-[0.9vw] py-[1.4vh] gap-[1.2vh]' : 'p-[1vw] gap-[1.4vh]'}`}
                                >
                                    {(() => {
                                        const hasDoubleSpread = spreads.some(s => s.pages.length > 1);
                                        const uniformSpreadCount = hasDoubleSpread ? 2 : 1;
                                        return spreads.map((spread, idx) => {
                                        const isSelected = spread.indices.includes(currentPage);
                                        const isProgressHovered = Boolean(
                                            progressHover.visible &&
                                            progressHover.spread &&
                                            progressHover.spread.indices[0] === spread.indices[0]
                                        );
                                        const isHighlighted = isSelected || isProgressHovered;
                                        const vw = viewportWidth / 100;
                                        const availableWidthPx = (isLandscapeBook ? (isMobileLandscape ? 12.8 : 14.8) : 8.4) * vw;
                                        const pageAspectRatio = thumbPageWidth / thumbPageHeight;
                                        const singlePageMaxWidth = availableWidthPx / 2;
                                        const maxHeightPx = (isLandscapeBook ? 6.5 : 7.5) * vw;
                                        const availableHeightPx = Math.min(singlePageMaxWidth / pageAspectRatio, maxHeightPx);
                                        const scaleX = (availableWidthPx / 2) / thumbPageWidth;
                                        const scaleY = availableHeightPx / thumbPageHeight;
                                        const thumbScale = Math.min(scaleX, scaleY);

                                        const pagesInCard = spread.pages.length;
                                        const totalScaledWidthPx = thumbPageWidth * thumbScale * pagesInCard;
                                        const uniformScaledWidthPx = thumbPageWidth * thumbScale * uniformSpreadCount;
                                        const totalScaledHeightPx = thumbPageHeight * thumbScale;
                                        const paddingPx = 0.6 * vw;

                                        return (
                                            <div
                                                key={idx}
                                                data-index={idx}
                                                className={`flex flex-col items-center cursor-pointer group transition-all duration-200 rounded-[0.5vw] py-[0.6vh] px-[0.5vw] ${isSelected ? 'active-thumbnail' : ''}`}
                                                style={{
                                                    width: `${uniformScaledWidthPx + paddingPx + 1.0 * vw}px`,
                                                    backgroundColor: isProgressHovered
                                                        ? getLayoutColorAlpha('dropdown-text', '85, 85, 85', 0.25)
                                                        : isSelected
                                                            ? getLayoutColorAlpha('dropdown-text', '85, 85, 85', 0.14)
                                                            : 'transparent',
                                                    boxShadow: isProgressHovered
                                                        ? `0 0 0 1.5px ${getLayoutColorAlpha('dropdown-text', '85, 85, 85', 0.85)}`
                                                        : 'none',
                                                    transform: isProgressHovered ? 'scale(1.03)' : isSelected ? 'scale(1.01)' : 'scale(1)'
                                                }}
                                                onClick={() => onPageClick(spread.indices[0])}
                                            >
                                                <div
                                                    className={`relative bg-white rounded-[0.35vw] overflow-hidden border-[0.15vw] transition-all p-[0.3vw] flex justify-center items-center ${isHighlighted ? 'shadow-lg' : 'shadow-sm group-hover:shadow-md'}`}
                                                    style={{
                                                        width: `${totalScaledWidthPx + paddingPx}px`,
                                                        height: `${totalScaledHeightPx + paddingPx}px`,
                                                        borderColor: isHighlighted
                                                            ? getLayoutColor('dropdown-text', '#555555')
                                                            : 'rgba(0, 0, 0, 0.12)'
                                                    }}
                                                >
                                                    <div className="flex w-full h-full gap-0 justify-center rounded-[0.15vw] overflow-hidden bg-white">
                                                        {spread.pages.map((page, pIdx) => {
                                                            const scaledWidth = thumbPageWidth * thumbScale;
                                                            const isLeftOfSpread = pIdx === 0 && spread.pages.length > 1;

                                                            return (
                                                                <div
                                                                    key={`${idx}-${pIdx}`}
                                                                    className={`bg-white overflow-hidden relative flex items-center justify-center h-full ${spread.pages.length > 1 ? 'border-r border-gray-200/80 last:border-r-0' : ''}`}
                                                                    style={{ width: `${scaledWidth}px` }}
                                                                >
                                                                    <PageThumbnail
                                                                        html={page.html || page.content}
                                                                        index={spread.indices[pIdx]}
                                                                        scale={thumbScale}
                                                                        baseWidth={thumbPageWidth}
                                                                        baseHeight={thumbPageHeight}
                                                                    />
                                                                    {isLeftOfSpread && (
                                                                        <div className="pointer-events-none absolute inset-y-0 right-0 w-[0.5vw] bg-gradient-to-l from-black/[0.06] to-transparent" />
                                                                    )}
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                                <span className="mt-[0.6vh] text-[0.75vw] font-bold transition-all"
                                                    style={{
                                                        color: getLayoutColor('dropdown-text', '#555555'),
                                                        opacity: isHighlighted ? 1 : 0.75
                                                    }}
                                                >
                                                    {spread.label}
                                                </span>
                                            </div>
                                        );
                                        });
                                    })()}
                                </div>
                            </div>
                        </div>
                    );
                })()}

                {/* Vertical Table of Contents Sidebar */}
                {showTOC && (
                    <div className={`absolute ${isMobileLandscape ? 'left-[10vw] w-[14vw]' : isFullscreen ? 'left-[3.6vw] w-[14vw] top-[6vh] bottom-[6vh]' : (!isBigBars ? 'left-[3.5vw] w-[14vw] top-0 bottom-0' : 'left-[4.2vw] w-[14vw] top-0 bottom-0')} bg-white z-30 border-r border-gray-200`}>
                        <div ref={sidebarContentRef} className="flex flex-col h-full animate-in slide-in-from-left duration-300"
                            style={{ backgroundColor: `rgba(var(--toc-bg-rgb, 255, 255, 255), calc(0.4 + var(--toc-bg-opacity, 1) * 0.6))` }}
                        >
                            {/* Header */}
                            <div className="flex flex-col pt-[1.5vh] pb-0">
                                <div className="flex items-center justify-between px-[1vw]">
                                    <span
                                        className="text-[1vw] font-bold"
                                        style={{ color: getLayoutColor('toc-text', '#555555'), fontFamily: "'Poppins', sans-serif" }}
                                    >Table of Contents</span>
                                    <button
                                        onClick={() => setShowTOCMemo(false)}
                                        className="transition-colors opacity-70 hover:opacity-100"
                                        style={{ color: getLayoutColor('toc-text', '#555555') }}
                                    >
                                        <Icon icon="lucide:x" className={`${'w-[1.2vw] h-[1.2vw]'}`} />
                                    </button>
                                </div>
                                <div className="mt-[0.6vh] mb-[1vh] rounded-full" style={{ height: '1px', backgroundColor: getLayoutColor('toc-text', '#555555'), opacity: 0.5, margin: '0' }} />
                            </div>

                            {/* Search Bar */}
                            {(settings.tocSettings?.addSearch !== false) && (
                                <div className="px-[1vw] pt-[2vh] pb-[1.5vh]">
                                    <div className="relative">
                                        <Icon
                                            icon="lucide:search"
                                            className="absolute left-[0.6vw] top-1/2 -translate-y-1/2 w-[0.85vw] h-[0.85vw]"
                                            style={{ color: getLayoutColor('toc-text', '#555555'), opacity: 0.6 }}
                                        />
                                        <input
                                            type="text"
                                            placeholder="Search..."
                                            value={tocSearchQuery}
                                            onChange={(e) => setTocSearchQuery(e.target.value)}
                                            className="w-full rounded-[0.3vw] pl-[2vw] pr-[0.8vw] py-[0.4vw] text-[0.8vw] outline-none transition-colors border shadow-sm focus:ring-1"
                                            style={{
                                                backgroundColor: 'transparent',
                                                color: getLayoutColor('toc-text', '#555555'),
                                                borderColor: getLayoutColorRgba('toc-text', '87, 92, 156', '0.2')
                                            }}
                                        />
                                    </div>
                                </div>
                            )}

                            {/* List Area */}
                            <div className="flex-1 overflow-y-auto custom-scrollbar p-[1vw] flex flex-col">
                                {(() => {
                                    const safeContent = Array.isArray(settings.tocSettings?.content) ? settings.tocSettings.content : [];
                                    const filteredContent = safeContent.map(heading => {
                                        const matchesHeading = (heading?.title || '').toLowerCase().includes((tocSearchQuery || '').toLowerCase());
                                        const filteredSubheadings = heading?.subheadings?.filter(sub =>
                                            (sub?.title || '').toLowerCase().includes((tocSearchQuery || '').toLowerCase())
                                        ) || [];

                                        if (matchesHeading || filteredSubheadings.length > 0) {
                                            return {
                                                ...heading,
                                                subheadings: matchesHeading ? heading.subheadings : filteredSubheadings
                                            };
                                        }
                                        return null;
                                    }).filter(Boolean);

                                    return filteredContent.length > 0 ? (
                                        filteredContent.map((heading, hIdx) => (
                                            <div key={heading.id} className={`${hIdx > 0 ? 'mt-[1.5vh]' : ''}`}>
                                                <div
                                                    className="flex items-center justify-between py-[0.6vh] rounded-[0.3vw] cursor-pointer transition-colors"
                                                    style={{ color: getLayoutColor('toc-text', '#555555') }}
                                                    onClick={() => {
                                                        const p = parseInt(String(heading.page || '').replace(/\D/g, ''), 10);
                                                        if (onPageClick && !isNaN(p) && p >= 1) onPageClick(p - 1);
                                                    }}
                                                >
                                                    <span className={`${'text-[0.85vw]'} font-medium truncate pr-[0.5vw] flex items-center`}>
                                                        {(settings.tocSettings?.addSerialNumberHeading !== false) && <span className="mr-1">{hIdx + 1}.</span>}
                                                        {heading.title}
                                                    </span>
                                                    {settings.tocSettings?.addPageNumber !== false && (
                                                        <span className={`${'text-[0.85vw]'} font-medium tabular-nums ml-[0.3vw]`}>
                                                            {(() => {
                                                                const num = parseInt(String(heading.page || '').replace(/\D/g, ''), 10);
                                                                if (isNaN(num)) return '';
                                                                return num < 10 ? `0${num}` : `${num}`;
                                                            })()}
                                                        </span>
                                                    )}
                                                </div>

                                                <div className="flex flex-col">
                                                    {heading.subheadings?.map((sub, sIdx) => (
                                                        <div
                                                            key={sub.id}
                                                            className="flex items-center justify-between py-[0.6vh] rounded-[0.3vw] cursor-pointer transition-colors pl-[1vw]"
                                                            style={{ color: getLayoutColor('toc-text', '#555555') }}
                                                            onClick={() => {
                                                                const p = parseInt(String(sub.page || '').replace(/\D/g, ''), 10);
                                                                if (onPageClick && !isNaN(p) && p >= 1) onPageClick(p - 1);
                                                            }}
                                                        >
                                                            <span className={`${'text-[0.85vw]'} font-normal truncate pr-[0.5vw] flex items-center`}>
                                                                {(settings.tocSettings?.addSerialNumberSubheading !== false) && <span className="mr-1">{hIdx + 1}.{sIdx + 1}</span>}
                                                                {sub.title}
                                                            </span>
                                                            {settings.tocSettings?.addPageNumber !== false && (
                                                                <span className={`${'text-[0.85vw]'} font-normal tabular-nums ml-[0.2vw]`}>
                                                                    {(() => {
                                                                        const num = parseInt(String(sub.page || '').replace(/\D/g, ''), 10);
                                                                        if (isNaN(num)) return '';
                                                                        return num < 10 ? `0${num}` : `${num}`;
                                                                    })()}
                                                                </span>
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        ))
                                    ) : (
                                        <div className="text-[0.8vw] text-center pt-[10vw] opacity-60 font-medium" style={{ color: getLayoutColor('toc-text', '#555555') }}>
                                            No Table Of Content Found
                                        </div>
                                    );
                                })()}
                            </div>
                        </div>
                    </div>
                )}

                {/* Vertical Profile Sidebar */}
                {showProfilePopup && (
                    <div className={`absolute ${isMobileLandscape ? 'left-[10vw] w-[16vw]' : isFullscreen ? 'left-[3.6vw] w-[14vw] top-[6vh] bottom-[6vh]' : (!isBigBars ? 'left-[3.5vw] w-[14vw] top-0 bottom-0' : 'left-[4.2vw] w-[14vw] top-0 bottom-0')} bg-white z-30 border-r border-gray-200`}>
                        <div ref={sidebarContentRef} className="flex flex-col h-full animate-in slide-in-from-left duration-300"
                            style={{ backgroundColor: getLayoutColor('dropdown-bg', '#FFFFFF') }}
                        >
                            {/* Header */}
                            <div className="flex items-center justify-between px-[1vw] py-[1.5vh] border-b" style={{ borderColor: getLayoutColorRgba('dropdown-text', '62, 68, 145', '0.2') }}>
                                <span className={`${'text-[1.1vw]'} font-semibold`} style={{ color: getLayoutColor('dropdown-text', '#3E4491') }}>Profile</span>
                                <button
                                    onClick={() => setShowProfilePopup(false)}
                                    className="transition-colors opacity-60 hover:opacity-100"
                                    style={{ color: getLayoutColor('dropdown-text', '#3E4491') }}
                                >
                                    <Icon icon="lucide:x" className={`${'w-[1.2vw] h-[1.2vw]'}`} />
                                </button>
                            </div>

                            {/* Content Area */}
                            <div className="flex-1 p-[1vw] flex flex-col gap-[1.5vh] overflow-y-auto custom-scrollbar">
                                {profileSettings?.name || profileSettings?.about ? (
                                    <>
                                        <div className="flex items-start gap-[0.5vw]">
                                            <span className={`${'text-[0.85vw]'} font-bold whitespace-nowrap`} style={{ color: getLayoutColor('dropdown-text', '#3E4491') }}>Name :</span>
                                            <span className={`${'text-[0.85vw]'} font-medium opacity-80`} style={{ color: getLayoutColor('dropdown-text', '#555555') }}>{profileSettings?.name}</span>
                                        </div>

                                        <div className="flex flex-col gap-[0.5vh]">
                                            <div className="flex items-start gap-[0.5vw]">
                                                <span className={`${'text-[0.85vw]'} font-bold whitespace-nowrap`} style={{ color: getLayoutColor('dropdown-text', '#3E4491') }}>About :</span>
                                                <div className={`${'text-[0.85vw]'} font-medium leading-relaxed text-justify opacity-80`} style={{ color: getLayoutColor('dropdown-text', '#555555') }}>
                                                    {profileSettings?.about}
                                                </div>
                                            </div>
                                        </div>

                                        <div className="mt-[1vh]">
                                            <h3 className={`${'text-[1vw]'} font-bold mb-[1vh]`} style={{ color: getLayoutColor('dropdown-text', '#3E4491') }}>Contact</h3>
                                            <div className="flex items-center gap-[0.75vw] flex-wrap">
                                                {profileSettings?.contacts?.filter(c => c.value).map((contact) => (
                                                    <button
                                                        key={contact.id}
                                                        className={`${'w-[2.2vw] h-[2.2vw]'} rounded-[0.5vw] flex items-center justify-center transition-transform hover:scale-110 shadow-sm ${contact.type === 'x' ? 'bg-black' :
                                                            contact.type === 'facebook' ? 'bg-[#3138A9]' :
                                                                contact.type === 'instagram' ? 'bg-gradient-to-tr from-[#FFD600] via-[#FF0100] to-[#D800FF]' :
                                                                    'bg-white border border-gray-300'
                                                            }`}
                                                    >
                                                        {contact.type === 'x' && <Icon icon="ri:twitter-x-fill" className={`text-white ${'w-[1.3vw] h-[1.3vw]'}`} />}
                                                        {contact.type === 'facebook' && <Icon icon="ri:facebook-fill" className={`text-white ${'w-[1.5vw] h-[1.5vw]'}`} />}
                                                        {(contact.type === 'email' || contact.type === 'gmail') && <Icon icon="logos:google-gmail" className={`${'w-[1.3vw] h-[1.3vw]'}`} />}
                                                        {contact.type === 'instagram' && <Icon icon="ri:instagram-line" className={`text-white ${'w-[1.4vw] h-[1.4vw]'}`} />}
                                                        {(contact.type === 'phone' || contact.type === 'contact') && <Icon icon="ph:phone-fill" className={`text-[#4B4EFC] ${'w-[1.3vw] h-[1.3vw]'} -rotate-90`} />}
                                                        {contact.type === 'linkedin' && <Icon icon="logos:linkedin-icon" width={'1.3vw'} />}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    </>
                                ) : (
                                    <div className="text-[0.85vw] text-center pt-[10vw] opacity-60 font-medium" style={{ color: getLayoutColor('dropdown-text', '#555555') }}>
                                        No profile found
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {/* Canvas Area */}
                <div ref={previewAreaRef} className="flex-1 flex flex-col min-w-0 relative bg-[#D9D9D9]/20"
                    onClick={() => {
                        setRecommendations([]);
                    }}
                    onMouseMove={(e) => {
                        if (!isFullscreen) return;
                        const rect = e.currentTarget.getBoundingClientRect();
                        const x = e.clientX - rect.left;
                        const y = e.clientY - rect.top;
                        const EDGE_ZONE = 72;
                        // Near edge: left edge, top edge, bottom edge
                        const nearEdge = x < EDGE_ZONE || y < EDGE_ZONE || y > rect.height - EDGE_ZONE;
                        setIsCanvasHovered(!nearEdge);
                    }}
                    onMouseLeave={() => isFullscreen && setIsCanvasHovered(false)}
                >
                    {/* Navigation Arrows */}
                    {(() => {
                        const hasPrev = currentPage > 0;
                        const hasNext = currentPage < pages.length - 1;
                        const isCover = typeof offset === 'number' ? offset < 0 : currentPage === 0;
                        const isBackCover = typeof offset === 'number' ? offset > 0 : (currentPage >= pages.length - 1 && pages.length % 2 === 0);
                        const isPortraitLayout = typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
                        const isSinglePage = isPortraitLayout || isCover || isBackCover;
                        const bookHalfWidth = isSinglePage ? dimWidth / 2 : dimWidth;
                        // Arrows sit at the spread position; the cover/back-cover shift is a GPU `translate` (no per-frame layout)
                        const arrowShift = (isCover || isBackCover) && !isPortraitLayout ? bookHalfWidth : 0;
                        const gap = 3.5;
                        return (
                            <>
                                {(settings?.navigation?.nextPrevButtons ?? true) && (
                                    <button
                                        className={`absolute top-1/2 -translate-y-1/2 z-20 flex items-center justify-center w-[2.4vw] h-[2.4vw] rounded-full ${!hasPrev ? 'pointer-events-none' : 'hover:scale-110 cursor-pointer'}`}
                                        style={{
                                            color: getLayoutColor('toolbar-icon', '#FFFFFF'),
                                            backgroundColor: getLayoutColorRgba('toolbar-bg', '87, 92, 156', '0.15'),
                                            left: `calc(50% - ${bookHalfWidth + arrowShift}px - ${gap}vw)`,
                                            opacity: hasPrev ? 1 : 0,
                                            pointerEvents: hasPrev ? 'auto' : 'none',
                                            translate: `calc(${arrowShift}px - var(--fbe-arrow-nudge, 0px)) -50%`,
                                            transition: 'translate var(--fbe-nudge-dur, 0.85s) cubic-bezier(0.45, 0, 0.2, 1), opacity 0.35s ease, transform 0.2s ease'
                                        }}
                                        onClick={() => {
                                            if (!hasPrev) return;
                                            bookRef.current?.pageFlip()?.flipPrev();
                                        }}
                                    >
                                        <Icon icon="lucide:chevron-left" className="w-[1.5vw] h-[1.5vw]" />
                                    </button>
                                )}
                                {(settings?.navigation?.nextPrevButtons ?? true) && (
                                    <button
                                        className={`absolute top-1/2 -translate-y-1/2 z-20 flex items-center justify-center w-[2.4vw] h-[2.4vw] rounded-full ${!hasNext ? 'pointer-events-none' : 'hover:scale-110 cursor-pointer'}`}
                                        style={{
                                            color: getLayoutColor('toolbar-icon', '#FFFFFF'),
                                            backgroundColor: getLayoutColorRgba('toolbar-bg', '87, 92, 156', '0.15'),
                                            right: `calc(50% - ${bookHalfWidth + arrowShift}px - ${gap}vw)`,
                                            opacity: hasNext ? 1 : 0,
                                            pointerEvents: hasNext ? 'auto' : 'none',
                                            translate: `calc(var(--fbe-arrow-nudge, 0px) - ${arrowShift}px) -50%`,
                                            transition: 'translate var(--fbe-nudge-dur, 0.85s) cubic-bezier(0.45, 0, 0.2, 1), opacity 0.35s ease, transform 0.2s ease'
                                        }}
                                        onClick={() => {
                                            if (!hasNext) return;
                                            bookRef.current?.pageFlip()?.flipNext();
                                        }}
                                    >
                                        <Icon icon="lucide:chevron-right" className="w-[1.5vw] h-[1.5vw]" />
                                    </button>
                                )}
                            </>
                        );
                    })()}

                    {/* Page Indicator Badge */}
                    {(settings?.navigation?.pageQuickAccess ?? true) && (
                        <div className={`absolute ${isFullscreen ? 'left-[4.5vw]' : 'left-[1.5vw]'} rounded-[0.4vw] ${!isBigBars ? 'p-[0.25vw]' : 'p-[0.3vw]'} shadow-md z-20 flex items-center justify-center`}
                            style={{
                                backgroundColor: getLayoutColor('search-bg-v2', '#FFFFFF'),
                                bottom: isFullscreen ? '9vh' : '3vh'
                            }}
                        >
                            <span className={`${!isBigBars ? 'text-[0.55vw]' : 'text-[0.65vw]'} font-medium`} style={{ color: getLayoutColor('search-text-v1', '#555555') }}>Page </span>
                            <input
                                type="text"
                                value={pageInputValue}
                                onChange={(e) => {
                                    const val = e.target.value;
                                    if (val === '' || /^\d+$/.test(val)) {
                                        setPageInputValue(val);
                                    }
                                }}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        const pageNum = parseInt(pageInputValue, 10);
                                        if (!isNaN(pageNum) && pageNum >= 1 && pageNum <= pages.length) {
                                            onPageClick(pageNum - 1);
                                        } else {
                                            setPageInputValue(String(currentPage + 1));
                                        }
                                        e.target.blur();
                                    }
                                }}
                                onBlur={() => {
                                    const pageNum = parseInt(pageInputValue, 10);
                                    if (!isNaN(pageNum) && pageNum >= 1 && pageNum <= pages.length) {
                                        onPageClick(pageNum - 1);
                                    } else {
                                        setPageInputValue(String(currentPage + 1));
                                    }
                                }}
                                className={`${!isBigBars ? 'text-[0.55vw] mx-[0.2vw] px-[0.1vw] py-[0.05vw]' : 'text-[0.65vw] mx-[0.3vw] px-[0.15vw] py-[0.05vw]'} font-medium rounded-[0.25vw] outline-none text-center transition-colors shadow-inner box-border`}
                                style={{
                                    width: `${Math.max(String(pageInputValue || '').length, String(pages.length || 0).length) + 1.6}ch`,
                                    minWidth: '3.2ch',
                                    color: getLayoutColor('search-text-v1', '#555555'),
                                    backgroundColor: getLayoutColorAlpha('search-text-v1', '87, 92, 156', 0.1),
                                    border: `1px solid ${getLayoutColorAlpha('search-text-v1', '87, 92, 156', 0.2)}`
                                }}
                                onFocus={(e) => {
                                    e.target.style.backgroundColor = getLayoutColorAlpha('search-text-v1', '87, 92, 156', 0.15);
                                    e.target.style.borderColor = getLayoutColorAlpha('search-text-v1', '87, 92, 156', 0.4);
                                }}
                                onMouseOver={(e) => {
                                    if (document.activeElement !== e.target) {
                                        e.target.style.backgroundColor = getLayoutColorAlpha('search-text-v1', '87, 92, 156', 0.15);
                                    }
                                }}
                                onMouseOut={(e) => {
                                    if (document.activeElement !== e.target) {
                                        e.target.style.backgroundColor = getLayoutColorAlpha('search-text-v1', '87, 92, 156', 0.1);
                                    }
                                }}
                            />
                            <span className={`${!isBigBars ? 'text-[0.55vw]' : 'text-[0.65vw]'} font-medium`} style={{ color: getLayoutColor('search-text-v1', '#555555') }}> / {totalPages}</span>
                        </div>
                    )}


                    {/* Book Flip Content */}
                    <div className="flex-1 flex items-center justify-center relative overflow-hidden">
                        <div
                            className="transition-transform duration-600 ease-in-out"
                            style={{
                                translate: `${localOffset}px 0`, transform: `scale(1)`,
                                transition: 'translate 0.85s cubic-bezier(0.45, 0, 0.2, 1), transform 0.6s ease-in-out',
                                transformOrigin: 'center center'
                            }}
                        >
                            {modifiedChildren}
                        </div>
                    </div>
                </div>
            </div>

            {/* Bottom Bar: Multi-Region Integration */}
            <div className={`${isMobileLandscape ? 'h-[12%]' : isFullscreen ? 'h-[6vh]' : (!isBigBars ? 'h-[6.5vh]' : 'h-[7.5vh]')} flex items-center justify-between px-[2.5vw] shrink-0 w-full z-[1010] border-t border-white/5 transition-all duration-500 ${isFullscreen ? `absolute bottom-0 left-0 ${(!isCanvasHovered || showThumbnails || showTOC || showProfilePopup || showSoundPopup) ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}` : 'relative'}`} style={{ backgroundColor: getLayoutColor('bottom-toolbar-bg', '#555555') }}>
                {/* Left: Playback Icons */}
                <div className="flex items-center gap-[1.5vw] ml-[1.5vw]">
                    {(settings?.navigation?.startEndNav ?? true) && (
                        <button onClick={() => onPageClick && onPageClick(0)} className="hover:scale-110 transition-all p-[0.2vw] flex flex-col items-center justify-center gap-[0.2vw]" style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF') }}>
                            <Icon icon="lucide:skip-back" className={`${isMobileLandscape ? 'w-[1.2vw] h-[1.2vw]' : 'w-[1.1vw] h-[1.1vw]'}`} />
                            {addTextBelowIcons && <span className="text-[0.55vw] font-medium mt-[0.15vw]" style={{ fontFamily: textFont }}>First</span>}
                        </button>
                    )}
                    {(settings?.media?.autoFlip ?? true) && (
                        <button onClick={() => setIsPlaying(!isAutoFlipping)} className="hover:scale-110 transition-all p-[0.2vw] flex flex-col items-center justify-center gap-[0.2vw]" style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF') }}>
                            <Icon icon={isAutoFlipping ? "ph:pause-fill" : "ph:play-fill"} className={`${isMobileLandscape ? 'w-[1.4vw] h-[1.4vw]' : 'w-[1.3vw] h-[1.3vw]'}`} />
                            {addTextBelowIcons && <span className="text-[0.55vw] font-medium mt-[0.15vw]" style={{ fontFamily: textFont }}>{isAutoFlipping ? 'Pause' : 'Play'}</span>}
                        </button>
                    )}
                    {(settings?.navigation?.startEndNav ?? true) && (
                        <button onClick={() => onPageClick && onPageClick(totalPages - 1)} className="hover:scale-110 transition-all p-[0.2vw] flex flex-col items-center justify-center gap-[0.2vw]" style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF') }}>
                            <Icon icon="lucide:skip-forward" className={`${isMobileLandscape ? 'w-[1.2vw] h-[1.2vw]' : 'w-[1.1vw] h-[1.1vw]'}`} />
                            {addTextBelowIcons && <span className="text-[0.55vw] font-medium mt-[0.15vw]" style={{ fontFamily: textFont }}>Last</span>}
                        </button>
                    )}
                </div>

                {/* Center: Progress Bar Area */}
                <div
                    ref={progressRef}
                    className="flex-1 mx-[5vw] py-[1.5vh] relative group cursor-pointer"
                    style={{ touchAction: 'none' }}
                    onClick={handleProgressClick}
                    onPointerDown={(e) => {
                        if (e.pointerType === 'mouse') return;
                        isScrubbingRef.current = true;
                        e.currentTarget.setPointerCapture?.(e.pointerId);
                        scheduleProgressHover(e.clientX);
                    }}
                    onPointerMove={(e) => {
                        if (e.pointerType !== 'touch' || isScrubbingRef.current) {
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
                            onPageClick(info.targetIdx);
                        }
                    }}
                    onPointerCancel={hideProgressHover}
                    onPointerLeave={(e) => {
                        if (e.pointerType === 'mouse' || !isScrubbingRef.current) {
                            hideProgressHover();
                        }
                    }}
                >
                    <div className="h-[0.4vh] rounded-full relative overflow-hidden">
                        {/* Track Underlay (before fill) */}
                        <div
                            className="absolute inset-0 transition-colors duration-300"
                            style={{ backgroundColor: getLayoutColor('toolbar-icon', '#FFFFFF'), opacity: 0.3 }}
                        />
                        {/* Progress Fill (after fill) */}
                        <div
                            className="h-full transition-all duration-300 ease-out relative z-10"
                            style={{
                                width: `${progressPercentage}%`,
                                backgroundColor: getLayoutColor('toolbar-icon', '#FFFFFF'),
                                opacity: 'var(--toolbar-icon-opacity, 1)'
                            }}
                        />
                    </div>

                    {/* Hover Popup */}
                    <AnimatePresence>
                        {!showThumbnails && progressHover.visible && progressHover.spread && (() => {
                            const pageWidth = dimWidth || 400;
                            const pageHeight = dimHeight || 566;
                            const pageAspectRatio = pageWidth / pageHeight;
                            const baseBoxHeight = isMobileLandscape ? 32 : 54;
                            const maxSpreadWidth = isMobileLandscape ? 85 : 165;
                            const boxHeight = Math.min(baseBoxHeight, maxSpreadWidth / (pageAspectRatio * 2));
                            const scale = boxHeight / pageHeight;
                            const innerPageWidth = pageWidth * scale;
                            const boxWidth = innerPageWidth * progressHover.spread.pages.length;
                            const doubleBoxWidth = innerPageWidth * 2;

                            return (
                                <motion.div
                                    initial={{ opacity: 0, scale: 0.9, y: 5 }}
                                    animate={{ opacity: 1, scale: 1, y: 0 }}
                                    exit={{ opacity: 0, scale: 0.9, y: 5 }}
                                    transition={{ duration: 0.15, ease: "easeOut" }}
                                    className="absolute z-[100] bottom-[calc(100%+1vw)] pointer-events-none"
                                    style={{ left: `${progressHover.x}px` }}
                                >
                                    <div
                                        className="absolute bottom-0 flex flex-col items-center p-[0.5vw] rounded-[0.6vw] shadow-2xl"
                                        style={{
                                            backgroundColor: getLayoutColor('dropdown-bg', '#FFFFFF'),
                                            border: `1px solid ${getLayoutColorAlpha('dropdown-text', '255, 255, 255', 0.2)}`,
                                            transform: 'translateX(-50%)'
                                        }}
                                    >
                                        {/* Preview Spread in Uniform Container */}
                                        <div
                                            className="flex items-center justify-center mb-[0.3vw]"
                                            style={{ width: `${doubleBoxWidth}px`, height: `${boxHeight}px` }}
                                        >
                                            <div
                                                className="overflow-hidden transition-all bg-white relative rounded-[0.2vw]"
                                                style={{
                                                    width: `${boxWidth}px`,
                                                    height: `${boxHeight}px`,
                                                    border: `1px solid ${getLayoutColorAlpha('dropdown-text', '85, 85, 85', 0.35)}`,
                                                    boxShadow: '0 2px 6px rgba(0, 0, 0, 0.12)'
                                                }}
                                            >
                                                <div className="flex w-full h-full gap-0 bg-gray-200 justify-center">
                                                    {progressHover.spread.pages.map((page, pIdx) => (
                                                        <div
                                                            key={`${progressHover.spread.indices[0]}-${pIdx}`}
                                                            className={`flex-1 ${progressHover.spread.pages.length > 1 ? 'max-w-[50%]' : 'max-w-full'} h-full bg-white overflow-hidden relative flex items-center justify-center`}
                                                            style={progressHover.spread.pages.length > 1 && pIdx === 0 ? { borderRight: `1px solid ${getLayoutColorAlpha('dropdown-text', '85, 85, 85', 0.25)}` } : undefined}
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
                                            className="w-full rounded-full mb-[0.2vw]"
                                            style={{
                                                height: '2px',
                                                backgroundColor: getLayoutColor('dropdown-text', '#555555')
                                            }}
                                        />

                                        {/* Page text at bottom (same as Layout 1) */}
                                        <span
                                            className="font-semibold whitespace-nowrap"
                                            style={{
                                                fontSize: isMobileLandscape ? '1.1vw' : '0.8vw',
                                                color: getLayoutColor('dropdown-text', '#555555')
                                            }}
                                        >
                                            {progressHover.spread.label}
                                        </span>

                                        {/* Arrow fixed at center of popup */}
                                        <div
                                            className="absolute top-full w-0 h-0 border-solid border-l-transparent border-r-transparent"
                                            style={{
                                                borderTopWidth: '0.65vw',
                                                borderLeftWidth: '0.45vw',
                                                borderRightWidth: '0.45vw',
                                                borderTopColor: getLayoutColor('dropdown-bg', '#FFFFFF'),
                                                left: '50%',
                                                transform: 'translateX(-50%)',
                                                filter: 'drop-shadow(0px 3px 5px rgba(0, 0, 0, 0.16))'
                                            }}
                                        />
                                    </div>
                                </motion.div>
                            );
                        })()}
                    </AnimatePresence>
                </div>

                {/* Right: Zoom Pill */}
                {(settings?.viewing?.zoom ?? true) && (
                    <div className="flex items-center">
                        <div
                            className={`flex items-center ${!isBigBars ? 'rounded-[0.35vw]' : 'rounded-[0.45vw]'} overflow-hidden border`}
                            style={{
                                backgroundColor: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.14),
                                color: getLayoutColor('toolbar-icon', '#FFFFFF'),
                                borderColor: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.25)
                            }}
                        >
                            <button
                                onClick={(e) => { e.stopPropagation(); zoomOut(); }}
                                className={`${!isBigBars ? 'px-[0.35vw] py-[0.18vw]' : 'px-[0.45vw] py-[0.28vw]'} transition-opacity hover:opacity-80 flex items-center justify-center`}
                                style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF'), opacity: 'var(--toolbar-icon-opacity, 1)' }}
                            >
                                <Icon icon="lucide:zoom-out" className="w-[0.9vw] h-[0.9vw]" />
                            </button>
                            <span
                                className={`font-bold ${isMobileLandscape ? 'text-[1.1vw] px-[0.4vw]' : !isBigBars ? 'text-[0.72vw] px-[0.35vw]' : 'text-[0.82vw] px-[0.45vw]'} tabular-nums text-center select-none`}
                                style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF'), opacity: 'var(--toolbar-icon-opacity, 1)' }}
                            >
                                {Math.round((currentZoom || 1) * 100)}%
                            </span>
                            <button
                                onClick={(e) => { e.stopPropagation(); zoomIn(); }}
                                className={`${!isBigBars ? 'px-[0.35vw] py-[0.18vw]' : 'px-[0.45vw] py-[0.28vw]'} transition-opacity hover:opacity-80 flex items-center justify-center`}
                                style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF'), opacity: 'var(--toolbar-icon-opacity, 1)' }}
                            >
                                <Icon icon="lucide:zoom-in" className="w-[0.9vw] h-[0.9vw]" />
                            </button>
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    if (resetZoom) resetZoom();
                                    else setCurrentZoom?.(1);
                                }}
                                className={`${!isBigBars ? 'text-[0.65vw] px-[0.5vw] py-[0.18vw]' : isMobileLandscape ? 'text-[1.1vw] px-[0.7vw] py-[0.28vw]' : 'text-[0.8vw] px-[0.7vw] py-[0.28vw]'} font-bold active:scale-95 transition-all hover:opacity-90`}
                                style={{
                                    backgroundColor: getLayoutColor('toolbar-bg', '#555555'),
                                    color: getLayoutColor('toolbar-icon', '#FFFFFF'),
                                    borderLeft: `1px solid ${getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.25)}`
                                }}
                            >
                                Reset
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default Grid4Layout;
