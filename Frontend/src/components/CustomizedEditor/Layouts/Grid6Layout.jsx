import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Icon } from '@iconify/react';
import { motion, AnimatePresence } from 'framer-motion';
import PageThumbnail from '../common/PageThumbnail';
import BrandLogo from '../common/BrandLogo';

const Grid6Layout = ({
    children,
    layoutColors,
    settings,
    bookName,
    searchQuery,
    setSearchQuery,
    handleQuickSearch,
    setShowThumbnailBarMemo,
    setShowTOCMemo,
    setShowAddNotesPopupMemo,
    setShowAddBookmarkPopupMemo,
    bookRef,
    pages,
    setIsPlaying,
    isAutoFlipping,
    handleDownload,
    handleShare,
    handleFullScreen,
    setShowViewBookmarkPopup,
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
    onPageClick,
    offset,
    notes,
    onAddNote,
    bookmarks,
    onAddBookmark,
    onDeleteBookmark,
    onUpdateBookmark,
    profileSettings,
    setShowNotesViewerMemo,
    setShowProfilePopup,
    isSidebarOpen,
    showViewBookmarkPopup,
    backgroundSettings,
    backgroundStyle,
    isMuted,
    onToggleAudio,
    setShowGalleryPopupMemo,
    showGalleryPopup,
    showSharePopup,
    showExportPopup,
    showSoundPopup,
    setShowSoundPopupMemo,
    showTOC,
    showThumbnailBar,
    isTablet,
    isFullscreen: isFullscreenProp
}) => {
    const initialWidth = (children && children.props && children.props.WIDTH) ? children.props.WIDTH : 400;
    const initialHeight = (children && children.props && children.props.HEIGHT) ? children.props.HEIGHT : 566;

    const [dimWidth, setDimWidth] = useState(isTablet ? initialWidth * 0.9 : initialWidth);
    const [dimHeight, setDimHeight] = useState(isTablet ? initialHeight * 0.9 : initialHeight);
    const aspectRatio = initialHeight / initialWidth;
    const containerRef = React.useRef(null);

    // Reset dimensions to default when tablet mode changes or initial props change
    React.useEffect(() => {
        setDimWidth(isTablet ? initialWidth * 0.7 : initialWidth);
        setDimHeight(isTablet ? initialHeight * 0.7 : initialHeight);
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
                    zoomIn();
                    break;
                case 'ArrowDown':
                case '-':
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
if (e.target.closest('.overflow-y-auto') || e.target.closest('.overflow-x-auto') || e.target.closest('.thumbnail-bar-container') || e.target.closest('input')) {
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
        // Shift left to center the front cover, shift right to center the back cover
        const length = pages?.length || pagesCount || 0;
        if (currentPage === 0) {
            return -(dimWidth / 2);
        } else if (currentPage >= length - 1) {
            return (currentPage % 2 === 0) ? -(dimWidth / 2) : (dimWidth / 2);
        }
        return 0;
    }, [currentPage, pages?.length, pagesCount, dimWidth, offset]);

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

    const getLayoutColor = (id, defaultColor) => {
        if (!layoutColors) return `var(--${id}, ${defaultColor})`;

        // If layoutColors is an array directly for this layout
        if (Array.isArray(layoutColors)) {
            const colorObj = layoutColors.find(c => c.id === id);
            return colorObj ? colorObj.hex : `var(--${id}, ${defaultColor})`;
        }

        // If layoutColors is the global container (indexed by layout ID)
        const currentLayoutList = layoutColors[6] || layoutColors['6'];
        if (currentLayoutList && Array.isArray(currentLayoutList)) {
            const colorObj = currentLayoutList.find(c => c.id === id);
            return colorObj ? colorObj.hex : `var(--${id}, ${defaultColor})`;
        }

        return `var(--${id}, ${defaultColor})`;
    };

    const getLayoutOpacity = (id, defaultOpacity) => {
        if (!layoutColors) return defaultOpacity;

        // If layoutColors is an array directly for this layout
        if (Array.isArray(layoutColors)) {
            const colorObj = layoutColors.find(c => c.id === id);
            return colorObj && colorObj.opacity !== undefined ? colorObj.opacity / 100 : defaultOpacity;
        }

        // If layoutColors is the global container (indexed by layout ID)
        const currentLayoutList = layoutColors[6] || layoutColors['6'];
        if (currentLayoutList && Array.isArray(currentLayoutList)) {
            const colorObj = currentLayoutList.find(c => c.id === id);
            return colorObj && colorObj.opacity !== undefined ? colorObj.opacity / 100 : defaultOpacity;
        }

        return defaultOpacity;
    };

    const getLayoutColorAlpha = (tokenId, defaultRgb, alpha) => {
        let colorObj = null;
        if (layoutColors) {
            if (Array.isArray(layoutColors)) {
                colorObj = layoutColors.find(c => c && c.id === tokenId);
            } else {
                const currentLayoutList = layoutColors[6] || layoutColors['6'];
                if (currentLayoutList && Array.isArray(currentLayoutList)) {
                    colorObj = currentLayoutList.find(c => c && c.id === tokenId);
                }
            }
        }
        if (colorObj) {
            const op = colorObj.opacity !== undefined ? colorObj.opacity / 100 : 1;
            const effectiveAlpha = alpha !== undefined ? (op * alpha) : op;
            if (colorObj.hex && typeof colorObj.hex === 'string' && colorObj.hex.startsWith('#')) {
                const hex = colorObj.hex.replace('#', '');
                const r = parseInt(hex.length === 3 ? hex.charAt(0) + hex.charAt(0) : hex.substring(0, 2), 16);
                const g = parseInt(hex.length === 3 ? hex.charAt(1) + hex.charAt(1) : hex.substring(2, 4), 16);
                const b = parseInt(hex.length === 3 ? hex.charAt(2) + hex.charAt(2) : hex.substring(4, 6), 16);
                if (!isNaN(r) && !isNaN(g) && !isNaN(b)) {
                    return `rgba(${r}, ${g}, ${b}, ${effectiveAlpha})`;
                }
            }
            return `rgba(var(--${tokenId}-rgb, ${defaultRgb}), ${effectiveAlpha})`;
        }
        const cssOpacity = alpha !== undefined ? `calc(var(--${tokenId}-opacity, 1) * ${alpha})` : `var(--${tokenId}-opacity, 1)`;
        return `rgba(var(--${tokenId}-rgb, ${defaultRgb}), ${cssOpacity})`;
    };

    const showThumbnails = !!showThumbnailBar;
    const setShowThumbnails = (val) => setShowThumbnailBarMemo?.(val);
    const [showLocalProfile, setShowLocalProfile] = useState(false);
    const [showBookmarks, setShowBookmarks] = useState(false);
    const [editingBookmarkId, setEditingBookmarkId] = useState(null);
    const [editValue, setEditValue] = useState('');
    const [tocSearchQuery, setTocSearchQuery] = useState('');
    const [recommendations, setRecommendations] = useState([]);
    const isFullscreen = isFullscreenProp || false;
    const [showBookmarkOptions, setShowBookmarkOptions] = useState(false);
    const [showNoteOptions, setShowNoteOptions] = useState(false);
    const isCanvasHovered = false; const setIsCanvasHovered = () => {};

    const closeAll = () => {
        setShowThumbnails(false);
        setShowTOCMemo?.(false);
        setShowLocalProfile(false);
        setShowBookmarks(false);
        setEditingBookmarkId(null);
        setShowAddNotesPopupMemo?.(false);
        setShowAddBookmarkPopupMemo?.(false);
        setShowViewBookmarkPopup?.(false);
        setShowNotesViewerMemo?.(false);
        setShowProfilePopup?.(false);
        setShowThumbnailBarMemo?.(false);
        setShowTOCMemo?.(false);
        setShowBookmarkOptions(false);
        setShowNoteOptions(false);
        setShowSoundPopupMemo?.(false);
        setRecommendations([]);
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

    const [localSearchQuery, setLocalSearchQuery] = useState(searchQuery || '');

    useEffect(() => {
        setLocalSearchQuery(searchQuery || '');
    }, [searchQuery]);

    const [pageInputValue, setPageInputValue] = useState(String(currentPage + 1));

    useEffect(() => {
        setPageInputValue(String(currentPage + 1));
    }, [currentPage]);

    const progressRef = useRef(null);
    const progressHoverRef = useRef(null);

    const [progressHover, setProgressHover] = useState({
        visible: false,
        x: 0,
        percentage: 0,
        pageIndex: 0,
        spread: null,
        rectWidth: 0
    });
    const thumbScrollRef = useRef(null);
    const isScrubbingRef = useRef(false);
    const skipNextClickRef = useRef(false);

    const getProgressInfoFromClientX = (clientX) => {
        if (!progressRef.current || pagesCount <= 1 || spreads.length === 0) return null;
        const rect = progressRef.current.getBoundingClientRect();
        const x = clientX - rect.left;
        const boundedX = Math.max(0, Math.min(x, rect.width));
        const percentage = rect.width > 0 ? boundedX / rect.width : 0;
        const targetIdx = Math.round(percentage * (pagesCount - 1));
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
        if (!showThumbnails || !progressHover.visible || !progressHover.spread || !thumbScrollRef.current) return;
        const hoveredSpreadIdx = spreads.findIndex(s => s.indices[0] === progressHover.spread.indices[0]);
        if (hoveredSpreadIdx < 0) return;
        const hoveredElem = thumbScrollRef.current.querySelector(`[data-index="${hoveredSpreadIdx}"]`);
        if (hoveredElem) {
            hoveredElem.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        }
    }, [showThumbnails, progressHover.visible, progressHover.spread, spreads]);

    const isPdfProject = pages?.some(p => p.html && p.html.includes('data-name="PDF Background"'));
    let progressPercentage = 0;
    if (pagesCount > 1) {
        if (currentPage >= pagesCount - 1) {
            progressPercentage = 100;
        } else if (pagesCount % 2 !== 0 && currentPage >= pagesCount - 2) {
            progressPercentage = 100;
        } else {
            progressPercentage = (currentPage / (pagesCount - 1)) * 100;
        }
    }

    if (isTablet) {
        return <div className="w-full h-full bg-transparent flex items-center justify-center"></div>;
    }

    return (
        <div
            className="flex flex-col h-full w-full overflow-hidden font-sans select-none relative"
            style={backgroundStyle}
            onClick={() => closeAll()}
        >
            {/* Main Background Overlay to support opacity without affecting children */}
            <div
                className="absolute inset-0 -z-10"
                style={{
                    backgroundColor: getLayoutColorAlpha('toolbar-bg', '215, 216, 232', 0.15)
                }}
            />
            {/* Top Header - Light themed as in screenshot */}
            <div
                className={`${isTablet ? 'h-[7vh]' : 'h-[8vh]'} flex items-center justify-between pl-[1.5vw] ${isTablet ? 'pr-[4vw]' : (isFullscreen ? 'pr-[5.5vw]' : 'pr-[5.5vw]')} shrink-0 w-full z-[100] transition-all duration-500 ease-in-out ${isFullscreen ? `absolute top-0 left-0 ${!isCanvasHovered ? 'pointer-events-auto' : 'pointer-events-none'}` : 'relative'}`}
                style={{
                    opacity: isFullscreen && isCanvasHovered ? 0 : 1
                }}
            >
                {/* Search Bar */}
                <div className="flex items-center" onClick={(e) => e.stopPropagation()}>
                    {settings?.interaction?.search !== false && !isPdfProject && (
                        <div className="relative">
                            <div
                                className={`flex items-center rounded-[0.4vw] ${isTablet ? 'px-[0.6vw] py-[0.4vh] w-[11vw]' : 'px-[0.8vw] py-[0.5vw] shadow-sm w-[15vw]'} border relative overflow-hidden backdrop-blur-md`}
                                style={{
                                    borderColor: 'rgba(255,255,255,0.2)'
                                }}
                            >
                                <div className="absolute inset-0 -z-10" style={{
                                    backgroundColor: getLayoutColorAlpha('search-bg-v2', '102, 102, 102', 0.6)
                                }} />
                                <Icon
                                    icon="lucide:search"
                                    className={`${isTablet ? 'w-[0.9vw] h-[0.9vw]' : 'w-[1.1vw] h-[1.1vw]'}`}
                                    style={{
                                        color: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.8)
                                    }}
                                />
                                <input
                                    type="text" autoComplete="off" spellCheck="false" autoCorrect="off"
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
                                    onFocus={() => closeAll()}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            setSearchQuery(localSearchQuery);
                                            handleQuickSearch(localSearchQuery);
                                            setRecommendations([]);
                                        }
                                    }}
                                    placeholder="Quick Search..."
                                    className={`bg-transparent border-0 outline-none focus:ring-0 ${isTablet ? 'text-[0.75vw]' : 'text-[0.85vw]'} ml-[0.6vw] w-full font-medium placeholder:text-current placeholder:opacity-70`}
                                    style={{
                                        color: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 1)
                                    }}
                                />
                            </div>

                            {/* Search Suggestions Dropdown */}
                            {recommendations.length > 0 && (
                                <div
                                    className="absolute top-full left-0 w-full rounded-b-[0.8vw] shadow-2xl z-[100] border backdrop-blur-md overflow-hidden"
                                    style={{
                                        backgroundColor: getLayoutColor('dropdown-bg', 'rgba(255,255,255,0.4)'),
                                        opacity: getLayoutOpacity('dropdown-bg', 1),
                                        borderColor: 'rgba(255,255,255,0.2)'
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <div className="flex flex-col py-[0.3vw]">
                                        {recommendations.map((rec, idx) => (
                                            <button
                                                key={`${rec.word}-${rec.pageNumber}-${idx}`}
                                                className="flex items-center justify-between px-[1vw] py-[0.6vw] hover:bg-white/20 transition-colors group"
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
                                                    <span className={`${isTablet ? 'text-[0.65vw]' : 'text-[0.85vw]'} opacity-90 group-hover:opacity-100 truncate w-full text-left`}>
                                                        <span className="font-bold mr-[0.3vw]" style={{ fontWeight: 800 }}>{rec.word}</span>
                                                        {rec.context && <span className="font-normal opacity-70">{rec.context}</span>}
                                                    </span>
                                                </div>
                                                <span className={`${isTablet ? 'text-[0.6vw]' : 'text-[0.75vw]'} font-bold opacity-60 tabular-nums shrink-0`}>Pg {rec.pageNumber}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Center: Book Name - Screenshot style */}
                <div
                    className={`absolute left-1/2 -translate-x-1/2 ${isTablet ? 'text-[1.1vw]' : 'text-[1.2vw]'} font-semibold tracking-wide`}
                    style={{ color: getLayoutColor('toolbar-text-main', '#555555') }}
                >
                    {/* bookName hidden */}
                </div>

                {/* Right: Logo */}
                <div className="flex items-center shrink-0">
                    <BrandLogo
                        logoSettings={logoSettings}
                        settings={settings}
                        isTablet={isTablet}
                        logoObjectFit={logoObjectFit}
                        logoCropStyle={logoCropStyle}
                        theme="gray"
                    />
                </div>
            </div>

            {/* Main Content Area */}
            <div className="flex flex-1 relative min-h-0">
                {/* TOC Panel */}
                <AnimatePresence>
                    {showTOC && !showSoundPopup && !showThumbnails && !showGalleryPopup && !showSharePopup && !showExportPopup && (
                        <motion.div
                            className={`absolute ${isTablet ? 'left-[4.5vw] top-[5vh] w-[16vw]' : 'left-[7.2vw] top-[6vh] w-[18vw]'} bottom-0 rounded-t-[1.5vw] z-[60] flex flex-col shadow-[-10px_0px_40px_rgba(0,0,0,0.15)] overflow-hidden border-t-[0.1vw] border-l-[0.1vw] border-r-[0.1vw] backdrop-blur-md`}
                            style={{
                                backgroundColor: getLayoutColorAlpha('toc-bg', '85, 85, 85', 0.6),
                                borderColor: getLayoutColorAlpha('toc-text', '85, 85, 85', 0.3) // 30% opacity of theme text color
                            }}
                            onClick={(e) => e.stopPropagation()}
                            initial={{ y: '100%', opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: '100%', opacity: 0, transition: { duration: 0.15, ease: 'easeIn' } }}
                            transition={{ duration: 0.55, ease: [0.32, 0.72, 0, 1] }}
                        >
                            <div className={`${isTablet ? 'h-[7vh]' : 'h-[8vh]'} flex items-center justify-between px-[1.5vw] border-b shrink-0`} style={{ borderColor: getLayoutColorAlpha('toc-text', '85, 85, 85', 0.2) }}> {/* 20% opacity underline */}
                                <span className={`${isTablet ? 'text-[0.85vw]' : 'text-[1vw]'} font-bold`} style={{ color: getLayoutColor('toc-text', '#555555'), opacity: getLayoutOpacity('toc-text', 1) }}>Table of Contents</span>
                                <button onClick={() => { setShowTOCMemo?.(false); setTocSearchQuery(''); }} className="transition-colors" style={{ color: getLayoutColor('toc-icon', '#555555'), opacity: getLayoutOpacity('toc-icon', 0.6) * 0.6 }}>
                                    <Icon icon="lucide:x" className={`${isTablet ? 'w-[1.2vw] h-[1.2vw]' : 'w-[1.4vw] h-[1.4vw]'}`} />
                                </button>
                            </div>

                            {/* Search Box */}
                            {settings.tocSettings?.addSearch !== false && (
                                <div className="px-[1vw] py-[1.2vh] border-b" style={{ borderColor: 'rgba(0,0,0,0.05)' }}>
                                    <div
                                        className="flex items-center rounded-[0.5vw] px-[0.8vw] py-[0.5vw] border group transition-all"
                                        style={{
                                            backgroundColor: 'rgba(0,0,0,0.05)',
                                            borderColor: 'rgba(0,0,0,0.05)'
                                        }}
                                    >
                                        <Icon icon="lucide:search" className="w-[1vw] h-[1vw]" style={{ color: getLayoutColor('toc-icon', '#555555'), opacity: getLayoutOpacity('toc-icon', 0.4) * 0.4 }} />
                                        <input
                                            type="text" autoComplete="off" spellCheck="false" autoCorrect="off"
                                            value={tocSearchQuery}
                                            onChange={(e) => setTocSearchQuery(e.target.value)}
                                            placeholder="Search in TOC..."
                                            className={`bg-transparent border-0 outline-none focus:ring-0 ${isTablet ? 'text-[0.75vw]' : 'text-[0.85vw]'} ml-[0.5vw] w-full font-sans`}
                                            style={{ color: getLayoutColor('toc-text', '#555555'), opacity: getLayoutOpacity('toc-text', 1) }}
                                        />
                                        {tocSearchQuery && (
                                            <button onClick={() => setTocSearchQuery('')} style={{ color: getLayoutColor('toc-icon', '#555555'), opacity: getLayoutOpacity('toc-icon', 0.4) * 0.4 }}>
                                                <Icon icon="lucide:x" className="w-[0.8vw] h-[0.8vw]" />
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )}

                            <div className="flex-1 overflow-y-auto custom-scrollbar">
                                <div className="p-[1vw] flex flex-col pt-[1vh]">
                                    {settings.tocSettings?.content?.length > 0 ? (
                                        <div className="flex flex-col gap-[0.5vh]">
                                            {settings.tocSettings.content
                                                .filter(item => {
                                                    if (!tocSearchQuery) return true;
                                                    const matchMain = item.title.toLowerCase().includes(tocSearchQuery.toLowerCase());
                                                    const matchSub = item.subheadings?.some(sub => sub.title.toLowerCase().includes(tocSearchQuery.toLowerCase()));
                                                    return matchMain || matchSub;
                                                })
                                                .map((item, idx) => (
                                                    <div key={idx} className="flex flex-col mb-[0.8vh]">
                                                        <div
                                                            className={`flex items-center justify-between ${isTablet ? 'py-[0.5vh] px-[0.6vw]' : 'py-[0.8vh] px-[0.8vw]'} hover:bg-white/10 rounded-[0.5vw] cursor-pointer transition-all group`}
                                                            style={{ color: getLayoutColor('toc-text', '#555555'), opacity: getLayoutOpacity('toc-text', 1) }}
                                                            onClick={() => { onPageClick(item.page - 1); setShowTOCMemo?.(false); setTocSearchQuery(''); }}
                                                        >
                                                            <div className="flex items-center gap-[0.4vw] truncate pr-[0.5vw]">
                                                                {settings.tocSettings?.addSerialNumberToHeading !== false && (
                                                                    <span className={`${isTablet ? 'text-[0.75vw]' : 'text-[0.9vw]'} font-bold opacity-40 shrink-0`}>{idx + 1}.</span>
                                                                )}
                                                                <span className={`${isTablet ? 'text-[0.75vw]' : 'text-[0.9vw]'} font-semibold group-hover:opacity-100 truncate opacity-90`}>
                                                                    {item.title}
                                                                </span>
                                                            </div>
                                                            {settings.tocSettings?.addPageNumber !== false && (
                                                                <span className={`${isTablet ? 'text-[0.75vw]' : 'text-[0.9vw]'} font-bold opacity-40 group-hover:opacity-80 tabular-nums`}>
                                                                    {(() => {
                                                                        const num = parseInt(String(item.page || '').replace(/\D/g, ''), 10);
                                                                        if (isNaN(num)) return '';
                                                                        return num < 10 ? `0${num}` : `${num}`;
                                                                    })()}
                                                                </span>
                                                            )}
                                                        </div>
                                                        {item.subheadings && item.subheadings.length > 0 && (
                                                            <div className="flex flex-col mt-[0.1vh]">
                                                                {item.subheadings
                                                                    .filter(sub => !tocSearchQuery || sub.title.toLowerCase().includes(tocSearchQuery.toLowerCase()))
                                                                    .map((sub, sIdx) => (
                                                                        <div
                                                                            key={sIdx}
                                                                            className="flex items-center justify-between py-[0.6vh] px-[0.8vw] hover:bg-white/10 rounded-[0.5vw] cursor-pointer transition-all group"
                                                                            style={{ color: getLayoutColor('toc-text', '#555555'), opacity: getLayoutOpacity('toc-text', 1) }}
                                                                            onClick={() => {
                                                                                const p = parseInt(String(sub.page || '').replace(/\D/g, ''), 10);
                                                                                if (!isNaN(p) && p >= 1) onPageClick(p - 1);
                                                                                setShowTOCMemo?.(false);
                                                                                setTocSearchQuery('');
                                                                            }}
                                                                        >
                                                                            <div className="flex items-center gap-[0.4vw] truncate pr-[0.5vw] pl-[0.5vw]">
                                                                                {settings.tocSettings?.addSerialNumberToSubheading !== false && (
                                                                                    <span className="text-[0.8vw] font-bold opacity-30 shrink-0">{idx + 1}.{sIdx + 1}</span>
                                                                                )}
                                                                                <span className={`${isTablet ? 'text-[0.7vw]' : 'text-[0.85vw]'} font-medium opacity-70 group-hover:opacity-100 truncate`}>
                                                                                    {sub.title}
                                                                                </span>
                                                                            </div>
                                                                            {settings.tocSettings?.addPageNumber !== false && (
                                                                                <span className={`${isTablet ? 'text-[0.7vw]' : 'text-[0.85vw]'} font-semibold opacity-30 group-hover:opacity-60 tabular-nums`}>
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
                                                        )}
                                                    </div>
                                                ))}
                                        </div>
                                    ) : (
                                        <div className="flex flex-col items-center justify-center py-[10vh] opacity-30 select-none">
                                            <Icon icon="ph:list-bullets-bold" className="w-[3vw] h-[3vw] mb-[1.5vh]" style={{ color: getLayoutColor('toc-icon', '#555555'), opacity: getLayoutOpacity('toc-icon', 1) }} />
                                            <span className="text-[0.9vw] font-bold" style={{ color: getLayoutColor('toc-text', '#555555'), opacity: getLayoutOpacity('toc-text', 1) }}>No Table of Contents</span>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Thumbnails Panel */}
                <AnimatePresence>
                    {(settings?.navigation?.pageThumbnails ?? true) && showThumbnails && !showTOC && !showSoundPopup && !showGalleryPopup && !showSharePopup && !showExportPopup && (
                        <motion.div
                            className={`absolute ${isTablet ? 'left-[4.5vw] top-[5vh] w-[17vw]' : 'left-[7.2vw] top-[6vh] w-[19vw]'} bottom-0 rounded-t-[1.5vw] z-[60] flex flex-col shadow-[-10px_0px_40px_rgba(0,0,0,0.15)] overflow-hidden border-t-[0.1vw] border-l-[0.1vw] border-r-[0.1vw] backdrop-blur-md`}
                            style={{
                                backgroundColor: getLayoutColorAlpha('toc-bg', '85, 85, 85', 0.6),
                                borderColor: getLayoutColorAlpha('toc-text', '85, 85, 85', 0.3) // 30% opacity of theme text color
                            }}
                            onClick={(e) => e.stopPropagation()}
                            initial={{ y: '100%', opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: '100%', opacity: 0, transition: { duration: 0.15, ease: 'easeIn' } }}
                            transition={{ duration: 0.55, ease: [0.32, 0.72, 0, 1] }}
                        >
                            <div className={`${isTablet ? 'h-[6vh]' : 'h-[6.5vh]'} flex items-center justify-between px-[1.5vw] border-b-[0.1vw] shrink-0`} style={{ borderColor: getLayoutColorAlpha('toc-text', '85, 85, 85', 0.2) }}>
                                <span className={`${isTablet ? 'text-[1vw]' : 'text-[1.2vw]'} font-bold`} style={{ color: getLayoutColor('toc-text', '#555555'), opacity: getLayoutOpacity('toc-text', 1) }}>Thumbnails</span>
                                <button onClick={() => setShowThumbnails(false)} className="transition-colors" style={{ color: getLayoutColor('toc-icon', '#555555'), opacity: getLayoutOpacity('toc-icon', 0.8) * 0.8 }}>
                                    <Icon icon="lucide:x" className={`${isTablet ? 'w-[1vw] h-[1vw]' : 'w-[1.2vw] h-[1.2vw]'}`} />
                                </button>
                            </div>
                            <div ref={thumbScrollRef} className="flex-1 overflow-y-auto px-[1.2vw] py-[1.5vh] scroll-py-[1.5vh] custom-scrollbar">
                                {(() => {
                                    const pageW = initialWidth || 400;
                                    const pageH = initialHeight || 566;
                                    const pageAspectRatio = pageW / pageH;
                                    const isLandscape = pageAspectRatio > 1;
                                    const vw = typeof window !== 'undefined' ? window.innerWidth / 100 : 19.2;
                                    const hasDoubleSpread = spreads.some(s => s.pages.length > 1);
                                    const uniformSpreadCount = hasDoubleSpread ? 2 : 1;

                                    const { selectedOutlineColor, hoverOutlineColor } = (() => {
                                        const arr = Array.isArray(layoutColors) ? layoutColors : [];
                                        const parseRgb = (hex) => {
                                            if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) return null;
                                            const clean = hex.replace('#', '');
                                            const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
                                            if (full.length !== 6) return null;
                                            const r = parseInt(full.slice(0, 2), 16);
                                            const g = parseInt(full.slice(2, 4), 16);
                                            const b = parseInt(full.slice(4, 6), 16);
                                            if ([r, g, b].some(Number.isNaN)) return null;
                                            return { r, g, b, lum: (0.299 * r + 0.587 * g + 0.114 * b) / 255 };
                                        };
                                        const shade = ({ r, g, b }, factor) =>
                                            `rgb(${Math.round(r * factor)}, ${Math.round(g * factor)}, ${Math.round(b * factor)})`;
                                        const bgRgb = parseRgb(arr.find(c => c && c.id === 'toc-bg')?.hex);
                                        const textRgb = parseRgb(arr.find(c => c && c.id === 'toc-text')?.hex);
                                        const baseRgb = (bgRgb && bgRgb.lum < 0.72) ? bgRgb : (textRgb && textRgb.lum < 0.72) ? textRgb : { r: 85, g: 85, b: 85, lum: 0.33 };
                                        if (baseRgb.lum < 0.12) {
                                            return { selectedOutlineColor: '#64748b', hoverOutlineColor: '#475569' };
                                        }
                                        return {
                                            selectedOutlineColor: shade(baseRgb, 0.58),
                                            hoverOutlineColor: shade(baseRgb, 0.42)
                                        };
                                    })();

                                    const renderThumbnailCard = (spread, idx, keyPrefix, thumbScale) => {
                                        const isSelected = spread.indices.includes(currentPage);
                                        const isProgressHovered = Boolean(
                                            progressHover.visible &&
                                            progressHover.spread &&
                                            progressHover.spread.indices[0] === spread.indices[0]
                                        );
                                        const cardBoxShadow = isProgressHovered
                                            ? `0 0 0 2.5px ${hoverOutlineColor}, 0 10px 24px rgba(0, 0, 0, 0.32)`
                                            : isSelected
                                                ? `0 0 0 2px ${selectedOutlineColor}, 0 4px 12px rgba(0, 0, 0, 0.18)`
                                                : undefined;
                                        return (
                                            <div
                                                key={`${keyPrefix}-${idx}`}
                                                data-index={idx}
                                                className={`w-full bg-white rounded-[0.6vw] flex flex-col cursor-pointer transition-all duration-200 p-[0.3vw] shadow-[0_0.2vw_0.6vw_rgba(0,0,0,0.08)] hover:shadow-[0_0.4vw_1vw_rgba(0,0,0,0.15)] ${isProgressHovered ? 'scale-[1.05] relative z-10' : ''}`}
                                                style={cardBoxShadow ? { boxShadow: cardBoxShadow } : undefined}
                                                onClick={() => { onPageClick(spread.indices[0]); setShowThumbnails(false); }}
                                            >
                                                <div
                                                    className="rounded-[0.4vw] overflow-hidden bg-white mb-[0.2vw] ring-1 ring-gray-100/50"
                                                    style={{ aspectRatio: `${pageAspectRatio * uniformSpreadCount} / 1` }}
                                                >
                                                    <div className="flex gap-0 w-full h-full justify-center">
                                                        {spread.pages.map((page, pIdx) => (
                                                            <div
                                                                key={pIdx}
                                                                className={`flex-1 ${hasDoubleSpread ? 'max-w-[50%]' : 'max-w-full'} h-full flex min-w-0 ${spread.pages.length > 1 ? 'border-r border-gray-200/80 last:border-r-0' : hasDoubleSpread ? 'border-x border-gray-200/60' : ''}`}
                                                            >
                                                                <PageThumbnail html={page.html || page.content} index={spread.indices[pIdx]} scale={thumbScale} baseWidth={pageW} baseHeight={pageH} />
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                                <div className="flex justify-center pb-[0.2vh]">
                                                    <span className="text-[0.65vw] font-medium text-[#555555]">
                                                        {spread.label}
                                                    </span>
                                                </div>
                                            </div>
                                        );
                                    };

                                    if (isLandscape) {
                                        const availableWidthPx = (isTablet ? 14 : 16) * vw;
                                        const thumbScale = (availableWidthPx / uniformSpreadCount) / pageW;
                                        return (
                                            <div className="flex flex-col gap-[0.8vw] items-center">
                                                {spreads.map((spread, idx) => renderThumbnailCard(spread, idx, 's', thumbScale))}
                                            </div>
                                        );
                                    }

                                    const availableWidthPx = (isTablet ? 6.6 : 7.6) * vw;
                                    const thumbScale = (availableWidthPx / uniformSpreadCount) / pageW;

                                    return (
                                        <div className="flex gap-[0.8vw]">
                                            {/* Left Column */}
                                            <div className="flex-1 flex flex-col gap-[0.8vw] min-w-0 items-center">
                                                {spreads.map((spread, origIdx) => ({ spread, origIdx })).filter(({ origIdx }) => origIdx % 2 === 0).map(({ spread, origIdx }) => renderThumbnailCard(spread, origIdx, 'l', thumbScale))}
                                            </div>
                                            {/* Right Column */}
                                            <div className="flex-1 flex flex-col gap-[0.8vw] min-w-0 pt-[3.5vh] items-center">
                                                {spreads.map((spread, origIdx) => ({ spread, origIdx })).filter(({ origIdx }) => origIdx % 2 !== 0).map(({ spread, origIdx }) => renderThumbnailCard(spread, origIdx, 'r', thumbScale))}
                                            </div>
                                        </div>
                                    );
                                })()}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Bookmark Panel */}
                <AnimatePresence>
                    {showBookmarks && (
                        <motion.div
                            className={`absolute ${isTablet ? 'left-[4.5vw] top-[5vh] w-[16vw]' : 'left-[7.2vw] top-[6vh] w-[18vw]'} bottom-0 rounded-t-[1.5vw] z-[60] flex flex-col shadow-[-10px_0_40px_rgba(0,0,0,0.15)] overflow-hidden border-t-[0.1vw] border-l-[0.1vw] border-r-[0.1vw]`}
                            style={{
                                backgroundColor: getLayoutColor('toc-bg', 'rgba(255,255,255,0.4)'),
                                opacity: getLayoutOpacity('toc-bg', 1),
                                borderColor: 'rgba(255,255,255,0.2)'
                            }}
                            onClick={(e) => e.stopPropagation()}
                            initial={{ y: '100%', opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: '100%', opacity: 0 }}
                            transition={{ duration: 0.55, ease: [0.32, 0.72, 0, 1] }}
                        >
                            <div className={`${isTablet ? 'h-[7vh]' : 'h-[8vh]'} flex items-center justify-between px-[1.5vw] border-b shrink-0`} style={{ borderColor: 'rgba(0,0,0,0.05)' }}>
                                <span className={`${isTablet ? 'text-[1vw]' : 'text-[1.4vw]'} font-bold`} style={{ color: getLayoutColor('toc-text', '#555555'), opacity: getLayoutOpacity('toc-text', 1) }}>Bookmarks</span>
                                <button onClick={() => setShowBookmarks(false)} className="transition-colors" style={{ color: getLayoutColor('toc-icon', '#555555'), opacity: getLayoutOpacity('toc-icon', 0.6) * 0.6 }}>
                                    <Icon icon="lucide:x" className={`${isTablet ? 'w-[1.2vw] h-[1.2vw]' : 'w-[1.4vw] h-[1.4vw]'}`} />
                                </button>
                            </div>

                            <div className="flex-1 overflow-y-auto custom-scrollbar p-[1vw]">
                                {bookmarks && bookmarks.length > 0 ? (
                                    <div className="flex flex-col gap-[0.5vh]">
                                        {bookmarks.map((bookmark, idx) => (
                                            <div
                                                key={idx}
                                                className="flex items-center justify-between py-[1vh] px-[1vw] group"
                                            >
                                                {editingBookmarkId === (bookmark.id || idx) ? (
                                                    <input
                                                        autoFocus
                                                        value={editValue}
                                                        onChange={(e) => setEditValue(e.target.value)}
                                                        onKeyDown={(e) => {
                                                            if (e.key === 'Enter') {
                                                                onUpdateBookmark?.(bookmark.id || idx, editValue);
                                                                setEditingBookmarkId(null);
                                                            }
                                                            if (e.key === 'Escape') setEditingBookmarkId(null);
                                                        }}
                                                        onBlur={() => {
                                                            onUpdateBookmark?.(bookmark.id || idx, editValue);
                                                            setEditingBookmarkId(null);
                                                        }}
                                                        className="flex-1 rounded-[0.3vw] px-[0.4vw] py-[0.1vh] text-[0.9vw] font-semibold outline-none border"
                                                        style={{
                                                            backgroundColor: 'rgba(0,0,0,0.05)',
                                                            borderColor: 'rgba(0,0,0,0.05)',
                                                            color: getLayoutColor('toc-text', '#555555')
                                                        }}
                                                        onClick={(e) => e.stopPropagation()}
                                                    />
                                                ) : (
                                                    <span
                                                        className={`${isTablet ? 'text-[0.75vw]' : 'text-[0.9vw]'} font-semibold cursor-pointer truncate flex-1`}
                                                        style={{ color: getLayoutColor('toc-text', '#555555') }}
                                                        onClick={() => {
                                                            const pageNum = parseInt(bookmark.pageIndex);
                                                            if (!isNaN(pageNum)) {
                                                                onPageClick(pageNum);
                                                                setShowBookmarks(false);
                                                            }
                                                        }}
                                                    >
                                                        {bookmark.label || `Page ${(parseInt(bookmark.pageIndex) || 0) + 1}`}
                                                    </span>
                                                )}
                                                <div className="flex items-center gap-[0.8vw] shrink-0">
                                                    <button
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setEditingBookmarkId(bookmark.id || idx);
                                                            setEditValue(bookmark.label || `Page ${(parseInt(bookmark.pageIndex) || 0) + 1}`);
                                                        }}
                                                        className="transition-colors"
                                                        style={{ color: getLayoutColor('toc-icon', '#555555'), opacity: 0.6 }}
                                                    >
                                                        <Icon icon="mdi:rename" className="w-[1.1vw] h-[1.1vw]" />
                                                    </button>
                                                    <button
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            onDeleteBookmark?.(bookmark.id || idx);
                                                        }}
                                                        className="text-red-300/60 hover:text-red-400 transition-colors"
                                                    >
                                                        <Icon icon="material-symbols-light:delete-outline-rounded" className="w-[1.2vw] h-[1.2vw]" />
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="flex flex-col items-center justify-center py-[10vh] opacity-30 select-none">
                                        <Icon icon="ph:bookmark-bold" className="w-[3vw] h-[3vw] mb-[1.5vh]" style={{ color: getLayoutColor('toc-icon', '#555555') }} />
                                        <span className="text-[0.9vw] font-bold" style={{ color: getLayoutColor('toc-text', '#555555') }}>No Bookmarks</span>
                                    </div>
                                )}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {(() => {
                    const scaledPage = dimWidth;
                    const shift = localOffset;

                    let leftBound, rightBound;

                    const isSinglePage = typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false;

                    if (isSinglePage) {
                        leftBound = shift - scaledPage / 2;
                        rightBound = shift + scaledPage / 2;
                    } else if (typeof offset === 'number' ? offset < 0 : currentPage === 0) {
                        leftBound = shift;
                        rightBound = shift + scaledPage;
                    } else if (typeof offset === 'number' ? offset > 0 : (currentPage >= (pages?.length || pagesCount || 0) - 1 && currentPage % 2 !== 0)) {
                        leftBound = shift - scaledPage;
                        rightBound = shift;
                    } else {
                        leftBound = shift - scaledPage;
                        rightBound = shift + scaledPage;
                    }

                    // Adjust for the container's p-[2vw] pr-[5vw] which shifts the mathematical center left by 1.5vw
                    // We'll calculate relative to the visual center of the book viewer container
                    return (
                        <div className="absolute inset-0 pointer-events-none z-30" style={{ right: isFullscreen ? '0vw' : '3vw' }}>
                            {/* Left Navigation Arrow — hugs left edge of book */}
                            {(settings?.navigation?.nextPrevButtons ?? true) && (
                                <div
                                    className="absolute top-1/2 -translate-y-1/2 -translate-x-full flex items-center transition-all duration-500 ease-out pointer-events-auto"
                                    style={{
                                        left: `calc(50% - ${isTablet ? '2.5vw' : '3.5vw'})`,
                                        opacity: currentPage > 0 ? 1 : 0,
                                        pointerEvents: currentPage > 0 ? 'auto' : 'none',
                                        translate: `calc(-100% + ${leftBound}px - var(--fbe-arrow-nudge, 0px)) -50%`,
                                        transition: 'translate var(--fbe-nudge-dur, 0.85s) cubic-bezier(0.45, 0, 0.2, 1), opacity 0.35s ease'
                                    }}
                                >
                                    <button
                                        className="flex items-center justify-center transition-all hover:scale-110 p-[0.5vw]"
                                        style={{
                                            color: getLayoutColorAlpha('toolbar-bg', '85, 85, 85', 0.5)
                                        }}
                                        onClick={() => {
                                            if (currentPage <= 0) return;
                                            bookRef.current?.pageFlip()?.flipPrev();
                                        }}
                                    >
                                        <Icon icon="ph:caret-left" className={`${isTablet ? 'w-[2vw] h-[2vw]' : 'w-[2.5vw] h-[2.5vw]'}`} />
                                    </button>
                                </div>
                            )}

                            {/* Right Navigation Arrow — hugs right edge of book */}
                            {(settings?.navigation?.nextPrevButtons ?? true) && (
                                <div
                                    className="absolute top-1/2 -translate-y-1/2 flex items-center transition-all duration-500 ease-out pointer-events-auto"
                                    style={{
                                        left: `calc(50% + ${isTablet ? '1vw' : '1.5vw'})`,
                                        opacity: currentPage < (pages?.length || pagesCount || 0) - 1 ? 1 : 0,
                                        pointerEvents: currentPage < (pages?.length || pagesCount || 0) - 1 ? 'auto' : 'none',
                                        translate: `calc(${rightBound}px + var(--fbe-arrow-nudge, 0px)) -50%`,
                                        transition: 'translate var(--fbe-nudge-dur, 0.85s) cubic-bezier(0.45, 0, 0.2, 1), opacity 0.35s ease'
                                    }}
                                >
                                    <button
                                        className="flex items-center justify-center transition-all hover:scale-110 p-[0.5vw]"
                                        style={{
                                            color: getLayoutColorAlpha('toolbar-bg', '85, 85, 85', 0.5)
                                        }}
                                        onClick={() => {
                                            if (currentPage >= (pages?.length || pagesCount || 0) - 1) return;
                                            bookRef.current?.pageFlip()?.flipNext();
                                        }}
                                    >
                                        <Icon icon="ph:caret-right" className={`${isTablet ? 'w-[2vw] h-[2vw]' : 'w-[2.5vw] h-[2.5vw]'}`} />
                                    </button>
                                </div>
                            )}
                        </div>
                    );
                })()}

                <div
                    className={`absolute ${isTablet ? `left-[2vw] ${settings?.toolbar?.addTextBelowIcons ? 'w-[3.2vw]' : 'w-[2.4vw]'} py-[1.2vh] gap-[1.8vh] rounded-[0.5vw]` : `left-[3.6vw] ${settings?.toolbar?.addTextBelowIcons ? 'w-[3.3vw]' : 'w-[2.8vw]'} py-[1.8vh] gap-[2.1vh] rounded-[0.7vw]`} top-[38%] -translate-y-1/2 flex flex-col z-[100] shadow-2xl items-center overflow-visible transition-all duration-500 ease-in-out ${isFullscreen ? (!isCanvasHovered ? 'pointer-events-auto' : 'pointer-events-none') : 'pointer-events-auto'}`}
                    style={{
                        opacity: isFullscreen && isCanvasHovered ? 0 : 1
                    }}
                    onClick={(e) => e.stopPropagation()}
                >
                    <div className="absolute inset-0 -z-10" style={{
                        backgroundColor: getLayoutColorAlpha('toolbar-bg', '85, 85, 85', 1),
                        borderRadius: isTablet ? '0.5vw' : '0.7vw'
                    }} />
                    {(settings?.navigation?.tableOfContents ?? true) && (
                        <button
                            onClick={() => {
                                const wasOpen = showTOC;
                                closeAll();
                                if (!wasOpen) setShowTOCMemo?.(true);
                            }}
                            className={`group relative flex flex-col items-center gap-[0.2vh] transition-all ${showTOC ? 'opacity-100' : 'opacity-90 hover:opacity-100'}`}
                            style={{
                                color: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 1)
                            }}
                        >
                            <Icon icon="fluent:text-bullet-list-24-filled" width={isTablet ? '1.1vw' : '1.3vw'} height={isTablet ? '1.1vw' : '1.3vw'} className="transition-transform group-hover:scale-110" />
                            {settings?.toolbar?.addTextBelowIcons && <span className={`${isTablet ? 'text-[0.35vw]' : 'text-[0.45vw]'} font-semibold leading-tight text-center`} style={{ fontFamily: settings?.toolbar?.textProperties?.font || 'inherit' }}>TOC</span>}
                            <div className={`absolute left-[calc(100%+1vw)] top-1/2 -translate-y-1/2 hidden ${!settings?.toolbar?.addTextBelowIcons && !showTOC ? 'group-hover:block' : ''} whitespace-nowrap pointer-events-none z-[9999]`}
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
                                    fontSize: isTablet ? '0.55vw' : '0.65vw',
                                    boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)'
                                }}>
                                TOC
                                <div className="absolute top-1/2 -translate-y-1/2 -left-[0.3vw] w-0 h-0 border-solid border-t-transparent border-b-transparent border-r-[0.35vw] border-t-[0.35vw] border-b-[0.35vw]" style={{ borderRightColor: 'rgba(10, 10, 12, 0.55)' }}></div>
                            </div>
                        </button>
                    )}
                    {(settings?.navigation?.pageThumbnails ?? true) && (
                        <button
                            onClick={() => {
                                const wasOpen = showThumbnails;
                                if (!wasOpen) {
                                    if (progressHoverRef.current) cancelAnimationFrame(progressHoverRef.current);
                                    setProgressHover(prev => (prev.visible ? { ...prev, visible: false } : prev));
                                }
                                closeAll();
                                if (!wasOpen) setShowThumbnails(true);
                            }}
                            className={`group relative flex flex-col items-center gap-[0.2vh] transition-all ${showThumbnails ? 'opacity-100' : 'opacity-90 hover:opacity-100'}`}
                            style={{
                                color: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 1)
                            }}
                        >
                            <Icon icon="ph:squares-four-fill" width={isTablet ? '1.1vw' : '1.3vw'} height={isTablet ? '1.1vw' : '1.3vw'} className="transition-transform group-hover:scale-110" />
                            {settings?.toolbar?.addTextBelowIcons && <span className={`${isTablet ? 'text-[0.35vw]' : 'text-[0.45vw]'} font-semibold leading-tight text-center mt-[0.2vh]`} style={{ fontFamily: settings?.toolbar?.textProperties?.font || 'inherit' }}>Thumbnails</span>}
                            <div className={`absolute left-[calc(100%+1vw)] top-1/2 -translate-y-1/2 hidden ${!settings?.toolbar?.addTextBelowIcons && !showThumbnails ? 'group-hover:block' : ''} whitespace-nowrap pointer-events-none z-[9999]`}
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
                                    fontSize: isTablet ? '0.55vw' : '0.65vw',
                                    boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)'
                                }}>
                                Thumbnails
                                <div className="absolute top-1/2 -translate-y-1/2 -left-[0.3vw] w-0 h-0 border-solid border-t-transparent border-b-transparent border-r-[0.35vw] border-t-[0.35vw] border-b-[0.35vw]" style={{ borderRightColor: 'rgba(10, 10, 12, 0.55)' }}></div>
                            </div>
                        </button>
                    )}
                    {(settings?.interaction?.gallery ?? true) && (
                        <button
                            onClick={() => {
                                closeAll();
                                setShowGalleryPopupMemo(true);
                            }}
                            className="group relative flex flex-col items-center gap-[0.2vh] transition-all opacity-90 hover:opacity-100"
                            style={{
                                color: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 1)
                            }}
                        >
                            <Icon icon="clarity:image-gallery-solid" width={isTablet ? '1.1vw' : '1.3vw'} height={isTablet ? '1.1vw' : '1.3vw'} className="transition-transform group-hover:scale-110" />
                            {settings?.toolbar?.addTextBelowIcons && <span className={`${isTablet ? 'text-[0.35vw]' : 'text-[0.45vw]'} font-semibold leading-tight text-center mt-[0.2vh]`} style={{ fontFamily: settings?.toolbar?.textProperties?.font || 'inherit' }}>Gallery</span>}
                            <div className={`absolute left-[calc(100%+1vw)] top-1/2 -translate-y-1/2 hidden ${!settings?.toolbar?.addTextBelowIcons && !showGalleryPopup ? 'group-hover:block' : ''} whitespace-nowrap pointer-events-none z-[9999]`}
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
                                    fontSize: isTablet ? '0.55vw' : '0.65vw',
                                    boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)'
                                }}>
                                Gallery
                                <div className="absolute top-1/2 -translate-y-1/2 -left-[0.3vw] w-0 h-0 border-solid border-t-transparent border-b-transparent border-r-[0.35vw] border-t-[0.35vw] border-b-[0.35vw]" style={{ borderRightColor: 'rgba(10, 10, 12, 0.55)' }}></div>
                            </div>
                        </button>
                    )}
                    {(settings?.media?.backgroundAudio ?? true) && (
                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                const wasOpen = showSoundPopup;
                                closeAll();
                                if (!wasOpen) setShowSoundPopupMemo?.(true);
                            }}
                            className={`group relative flex flex-col items-center gap-[0.2vh] transition-all ${showSoundPopup ? 'opacity-100' : 'opacity-90 hover:opacity-100'} ${isMuted ? 'opacity-30' : ''}`}
                            style={{
                                color: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 1)
                            }}
                        >
                            <Icon icon="solar:music-notes-bold" width={isTablet ? '1.1vw' : '1.3vw'} height={isTablet ? '1.1vw' : '1.3vw'} className="transition-transform group-hover:scale-110" />
                            {settings?.toolbar?.addTextBelowIcons && <span className={`${isTablet ? 'text-[0.35vw]' : 'text-[0.45vw]'} font-semibold leading-tight text-center mt-[0.2vh]`} style={{ fontFamily: settings?.toolbar?.textProperties?.font || 'inherit' }}>Sound</span>}
                            <div className={`absolute left-[calc(100%+1vw)] top-1/2 -translate-y-1/2 hidden ${!settings?.toolbar?.addTextBelowIcons && !showSoundPopup ? 'group-hover:block' : ''} whitespace-nowrap pointer-events-none z-[9999]`}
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
                                    fontSize: isTablet ? '0.55vw' : '0.65vw',
                                    boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)'
                                }}>
                                Sound
                                <div className="absolute top-1/2 -translate-y-1/2 -left-[0.3vw] w-0 h-0 border-solid border-t-transparent border-b-transparent border-r-[0.35vw] border-t-[0.35vw] border-b-[0.35vw]" style={{ borderRightColor: 'rgba(10, 10, 12, 0.55)' }}></div>
                            </div>
                        </button>
                    )}

                    {(settings?.shareExport?.share ?? true) && (
                        <button
                            onClick={() => { closeAll(); handleShare?.(); }}
                            className="group relative flex flex-col items-center gap-[0.2vh] transition-all opacity-90 hover:opacity-100"
                            style={{
                                color: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 1)
                            }}
                        >
                            <Icon icon="mage:share-fill" width={isTablet ? '1.1vw' : '1.3vw'} height={isTablet ? '1.1vw' : '1.3vw'} className="transition-transform group-hover:scale-110" />
                            {settings?.toolbar?.addTextBelowIcons && <span className={`${isTablet ? 'text-[0.35vw]' : 'text-[0.45vw]'} font-semibold leading-tight text-center mt-[0.2vh]`} style={{ fontFamily: settings?.toolbar?.textProperties?.font || 'inherit' }}>Share</span>}
                            <div className={`absolute left-[calc(100%+1vw)] top-1/2 -translate-y-1/2 hidden ${!settings?.toolbar?.addTextBelowIcons && !showSharePopup ? 'group-hover:block' : ''} whitespace-nowrap pointer-events-none z-[9999]`}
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
                                    fontSize: isTablet ? '0.55vw' : '0.65vw',
                                    boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)'
                                }}>
                                Share
                                <div className="absolute top-1/2 -translate-y-1/2 -left-[0.3vw] w-0 h-0 border-solid border-t-transparent border-b-transparent border-r-[0.35vw] border-t-[0.35vw] border-b-[0.35vw]" style={{ borderRightColor: 'rgba(10, 10, 12, 0.55)' }}></div>
                            </div>
                        </button>
                    )}
                    {(settings?.shareExport?.download ?? true) && (
                        <button
                            onClick={() => { closeAll(); handleDownload?.(); }}
                            className="group relative flex flex-col items-center gap-[0.2vh] transition-all opacity-90 hover:opacity-100"
                            style={{
                                color: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 1)
                            }}
                        >
                            <Icon icon="meteor-icons:download" width={isTablet ? '1.1vw' : '1.3vw'} height={isTablet ? '1.1vw' : '1.3vw'} className="transition-transform group-hover:scale-110" />
                            {settings?.toolbar?.addTextBelowIcons && <span className={`${isTablet ? 'text-[0.35vw]' : 'text-[0.45vw]'} font-semibold leading-tight text-center mt-[0.2vh]`} style={{ fontFamily: settings?.toolbar?.textProperties?.font || 'inherit' }}>Download</span>}
                            <div className={`absolute left-[calc(100%+1vw)] top-1/2 -translate-y-1/2 hidden ${!settings?.toolbar?.addTextBelowIcons && !showExportPopup ? 'group-hover:block' : ''} whitespace-nowrap pointer-events-none z-[9999]`}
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
                                    fontSize: isTablet ? '0.55vw' : '0.65vw',
                                    boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)'
                                }}>
                                Download
                                <div className="absolute top-1/2 -translate-y-1/2 -left-[0.3vw] w-0 h-0 border-solid border-t-transparent border-b-transparent border-r-[0.35vw] border-t-[0.35vw] border-b-[0.35vw]" style={{ borderRightColor: 'rgba(10, 10, 12, 0.55)' }}></div>
                            </div>
                        </button>
                    )}
                    {(settings?.viewing?.fullScreen ?? true) && <button
                        onClick={() => { closeAll(); handleFullScreen?.(); }}
                        className="group relative flex flex-col items-center gap-[0.2vh] transition-all border-t pt-[1vh] mt-[0.5vh] w-full justify-center hover:opacity-100"
                        style={{
                            color: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.9),
                            borderColor: 'rgba(255,255,255,0.2)'
                        }}
                    >
                        <Icon icon={isFullscreen ? "mingcute:fullscreen-exit-fill" : "lucide:fullscreen"} width={isTablet ? '1.1vw' : '1.3vw'} height={isTablet ? '1.1vw' : '1.3vw'} className="transition-transform group-hover:scale-110" />
                        {settings?.toolbar?.addTextBelowIcons && <span className={`${isTablet ? 'text-[0.35vw]' : 'text-[0.45vw]'} font-semibold leading-tight text-center mt-[0.2vh]`} style={{ fontFamily: settings?.toolbar?.textProperties?.font || 'inherit' }}>{isFullscreen ? 'Exit' : 'Fullscreen'}</span>}
                        <div className={`absolute left-[calc(100%+1vw)] top-1/2 -translate-y-1/2 hidden ${!settings?.toolbar?.addTextBelowIcons ? 'group-hover:block' : ''} whitespace-nowrap pointer-events-none z-[9999]`}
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
                                fontSize: isTablet ? '0.55vw' : '0.65vw',
                                boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)'
                            }}>
                            {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                            <div className="absolute top-1/2 -translate-y-1/2 -right-[0.3vw] w-0 h-0 border-solid border-t-transparent border-b-transparent border-l-[0.35vw] border-t-[0.35vw] border-b-[0.35vw]" style={{ borderLeftColor: 'rgba(10, 10, 12, 0.55)' }}></div>
                        </div>
                    </button>}
                </div>



                {/* Page Counter Badge - Floating above footer */}
                {(settings?.navigation?.pageQuickAccess ?? true) && (
                    <div
                        className={`absolute right-[0.8vw] ${isTablet ? 'bottom-[4vh] rounded-[0.3vw]' : 'bottom-[2.5vh] rounded-[0.4vw]'} px-[0.8vw] py-[0.4vh] shadow-lg z-[70] border min-w-[5vw] flex items-center justify-center transition-all duration-300`}
                        style={{
                            backgroundColor: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 1),
                            borderColor: 'rgba(0,0,0,0.05)'
                        }}
                    >
                        <span className={`${isTablet ? 'text-[0.65vw]' : 'text-[0.8vw]'} font-bold`} style={{ color: getLayoutColorAlpha('bottom-toolbar-bg', '85, 85, 85', 1) }}>Page </span>
                        <input
                            type="text" autoComplete="off" spellCheck="false" autoCorrect="off"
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
                            className={`${isTablet ? 'text-[0.65vw] mx-[0.3vw] px-[0.15vw] py-[0.1vw]' : 'text-[0.8vw] mx-[0.4vw] px-[0.2vw] py-[0.15vw]'} font-bold rounded-[0.25vw] outline-none text-center transition-colors shadow-inner box-border`}
                            style={{
                                width: `${Math.max(String(pageInputValue || '').length, String(pages.length || 0).length) + 1.6}ch`,
                                minWidth: '3.2ch',
                                color: getLayoutColorAlpha('bottom-toolbar-bg', '85, 85, 85', 1),
                                backgroundColor: getLayoutColorAlpha('bottom-toolbar-bg', '85, 85, 85', 0.2),
                                border: `1px solid ${getLayoutColorAlpha('bottom-toolbar-bg', '85, 85, 85', 0.35)}`
                            }}
                            onFocus={(e) => {
                                e.target.style.backgroundColor = getLayoutColorAlpha('bottom-toolbar-bg', '85, 85, 85', 0.3);
                                e.target.style.borderColor = getLayoutColorAlpha('bottom-toolbar-bg', '85, 85, 85', 0.6);
                            }}
                            onMouseOver={(e) => {
                                if(document.activeElement !== e.target) {
                                    e.target.style.backgroundColor = getLayoutColorAlpha('bottom-toolbar-bg', '85, 85, 85', 0.25);
                                }
                            }}
                            onMouseOut={(e) => {
                                if(document.activeElement !== e.target) {
                                    e.target.style.backgroundColor = getLayoutColorAlpha('bottom-toolbar-bg', '85, 85, 85', 0.2);
                                }
                            }}
                        />
                        <span className={`${isTablet ? 'text-[0.65vw]' : 'text-[0.8vw]'} font-bold`} style={{ color: getLayoutColorAlpha('bottom-toolbar-bg', '85, 85, 85', 1) }}> / {pagesCount}</span>
                    </div>
                )}

                {/* Book Viewer Container */}
                <div className={`flex-1 flex items-center justify-center overflow-visible ${isFullscreen ? 'p-0' : 'pl-[2vw] pr-[5vw] pb-[2vh]'} select-none`}
                    onMouseMove={(e) => {
                        if (!isFullscreen) return;
                        const rect = e.currentTarget.getBoundingClientRect();
                        const x = e.clientX - rect.left;
                        const y = e.clientY - rect.top;
                        const EDGE_ZONE = 72;
                        // Near edge: left edge, top edge, bottom edge, right edge
                        const nearEdge = x < EDGE_ZONE || y < EDGE_ZONE || y > rect.height - EDGE_ZONE || x > rect.width - EDGE_ZONE;
                        setIsCanvasHovered(!nearEdge);
                    }}
                    onMouseLeave={() => isFullscreen && setIsCanvasHovered(false)}
                >
                    <div
                        className="relative transition-all duration-600 ease-in-out"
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

            <div
                className={`${isTablet ? 'h-[6vh]' : 'h-[7vh]'} flex items-center px-[2vw] shrink-0 w-full z-[100] transition-all duration-500 ease-in-out overflow-visible ${isFullscreen ? `absolute bottom-0 left-0 ${!isCanvasHovered ? 'pointer-events-auto' : 'pointer-events-none'}` : 'relative'}`}
                style={{
                    opacity: isFullscreen && isCanvasHovered ? 0 : 1
                }}
            >
                <div className="absolute inset-0 -z-10" style={{
                    backgroundColor: getLayoutColorAlpha('toolbar-bg', '85, 85, 85', 1)
                }} />
                {/* Playback Controls */}
                <div className="flex items-center gap-[1.2vw] mr-[2vw]">
                    {(settings?.navigation?.startEndNav ?? true) && (
                        <button
                            onClick={() => onPageClick && onPageClick(0)}
                            className="transition-all transform active:scale-95"
                            style={{
                                color: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.8)
                            }}
                        >
                            <Icon icon="ph:skip-back" className={`${isTablet ? 'w-[1vw] h-[1vw]' : 'w-[1.2vw] h-[1.2vw]'}`} />
                        </button>
                    )}
                    {(settings?.media?.autoFlip ?? true) && (
                        <button
                            onClick={() => setIsPlaying(!isAutoFlipping)}
                            className="transition-all transform active:scale-90"
                            style={{
                                color: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 1)
                            }}
                        >
                            <Icon icon={isAutoFlipping ? "ph:pause-fill" : "ph:play-fill"} className={`${isTablet ? 'w-[1.2vw] h-[1.2vw]' : 'w-[1.5vw] h-[1.5vw]'}`} />
                        </button>
                    )}
                    {(settings?.navigation?.startEndNav ?? true) && (
                        <button
                            onClick={() => onPageClick && onPageClick(pagesCount - 1)}
                            className="transition-all transform active:scale-95"
                            style={{
                                color: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.8)
                            }}
                        >
                            <Icon icon="ph:skip-forward" className={`${isTablet ? 'w-[1vw] h-[1vw]' : 'w-[1.2vw] h-[1.2vw]'}`} />
                        </button>
                    )}
                </div>

                {/* Progress Bar Container */}
                <div
                    ref={progressRef}
                    className="flex-1 flex items-center relative group h-[2vw] cursor-pointer"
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
                    <div
                        className={`w-full ${isTablet ? 'h-[0.2vw]' : 'h-[0.22vw]'} rounded-full relative overflow-hidden`}
                    >
                        {/* Track Underlay */}
                        <div className="absolute inset-0 transition-colors duration-300" style={{ backgroundColor: getLayoutColorAlpha('toolbar-icon', '255, 255, 255', isTablet ? 0.4 : 0.3) }} />
                        {/* Progress Fill */}
                        <div
                            className="absolute top-0 left-0 h-full transition-all duration-300 ease-out z-10"
                            style={{ backgroundColor: getLayoutColorAlpha('toolbar-icon', '255, 255, 255', 1), width: `${progressPercentage}%` }}
                        />
                    </div>

                    {/* Hover Popup */}
                    <AnimatePresence>
                        {!showThumbnails && progressHover.visible && progressHover.spread && (() => {
                            const pageWidth = dimWidth || 400;
                            const pageHeight = dimHeight || 566;
                            const pageAspectRatio = pageWidth / pageHeight;
                            const baseBoxHeight = isTablet ? 36 : 54;
                            const maxSpreadWidth = isTablet ? 105 : 165;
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
                                        className={`absolute bottom-0 flex flex-col items-center ${isTablet ? 'p-[0.4vw] rounded-[0.5vw]' : 'p-[0.5vw] rounded-[0.6vw]'} shadow-[0_10px_40px_rgba(0,0,0,0.3)]`}
                                        style={{
                                            backgroundColor: getLayoutColor('dropdown-bg', '#FFFFFF'),
                                            border: `1px solid ${getLayoutColorAlpha('dropdown-text', '85, 85, 85', 0.2)}`,
                                            transform: progressHover.pageIndex === 0 ? 'translateX(-25%)' : 'translateX(-50%)'
                                        }}
                                    >
                                        {/* Preview Spread in Uniform Container */}
                                        <div
                                            className={`flex items-center justify-center ${isTablet ? 'mb-[0.25vw]' : 'mb-[0.3vw]'}`}
                                            style={{ width: `${doubleBoxWidth}px`, height: `${boxHeight}px` }}
                                        >
                                            <div
                                                className={`overflow-hidden transition-all bg-white relative ${isTablet ? 'rounded-[0.15vw]' : 'rounded-[0.2vw]'}`}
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
                                            className={`w-full rounded-full ${isTablet ? 'mb-[0.3vw]' : 'mb-[0.2vw]'}`}
                                            style={{
                                                height: isTablet ? '1px' : '2px',
                                                backgroundColor: getLayoutColor('dropdown-text', '#555555')
                                            }}
                                        />

                                        {/* Page text at bottom */}
                                        <span
                                            className="font-semibold whitespace-nowrap"
                                            style={{
                                                fontSize: isTablet ? '0.65vw' : '0.8vw',
                                                color: getLayoutColor('dropdown-text', '#555555')
                                            }}
                                        >
                                            {progressHover.spread.label}
                                        </span>

                                        {/* Arrow fixed at center of popup */}
                                        <div
                                            className="absolute top-full left-1/2 -translate-x-1/2 pointer-events-none"
                                            style={{
                                                width: isTablet ? '0.8vw' : '1vw',
                                                height: isTablet ? '0.6vw' : '0.75vw',
                                                filter: 'drop-shadow(0px 3px 4px rgba(0, 0, 0, 0.15))'
                                            }}
                                        >
                                            <svg width="100%" height="100%" viewBox="0 0 20 15" preserveAspectRatio="none">
                                                <path
                                                    d="M0 0 L10 15 L20 0"
                                                    fill={getLayoutColor('dropdown-bg', '#FFFFFF')}
                                                />
                                            </svg>
                                        </div>
                                    </div>
                                </motion.div>
                            );
                        })()}
                    </AnimatePresence>
                </div>

                {/* Zoom & Reset Cluster */}
                {(settings?.viewing?.zoom ?? true) && (
                    <div className="flex items-center ml-[2vw]">
                        <div
                            className="flex items-center rounded-[0.5vw] p-[0.3vw] pl-[0.8vw] gap-[1vw] border border-white/40"
                            style={{
                                backgroundColor: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.1),
                            }}
                        >
                            <div className="flex items-center gap-[0.8vw]">
                                <button
                                    onClick={(e) => { e.stopPropagation(); zoomOut(); }}
                                    className="hover:scale-110 transition-transform"
                                    style={{
                                        color: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 1)
                                    }}
                                >
                                    <Icon icon="lucide:zoom-out" className={`${isTablet ? 'w-[0.8vw] h-[0.8vw]' : 'w-[0.9vw] h-[0.9vw]'}`} />
                                </button>
                                <span
                                    className={`font-bold ${isTablet ? 'text-[0.7vw]' : 'text-[0.85vw]'} tabular-nums min-w-[2.5vw] text-center`}
                                    style={{
                                        color: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 1)
                                    }}
                                >
                                    {Math.round((currentZoom || 1) * 100)}%
                                </span>
                                <button
                                    onClick={(e) => { e.stopPropagation(); zoomIn(); }}
                                    className="hover:scale-110 transition-transform"
                                    style={{
                                        color: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 1)
                                    }}
                                >
                                    <Icon icon="lucide:zoom-in" className={`${isTablet ? 'w-[0.8vw] h-[0.8vw]' : 'w-[0.9vw] h-[0.9vw]'}`} />
                                </button>
                            </div>
                            <button
                                onClick={() => {
                                    if (resetZoom) resetZoom();
                                    else setCurrentZoom?.(1);
                                }}
                                className={`${isTablet ? 'text-[0.6vw]' : 'text-[0.75vw]'} font-bold px-[0.8vw] py-[0.35vw] rounded-[0.4vw] hover:opacity-90 active:scale-95 transition-all`}
                                style={{
                                    backgroundColor: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 1),
                                    color: getLayoutColorAlpha('bottom-toolbar-bg', '85, 85, 85', 1)
                                }}
                            >
                                Reset
                            </button>
                        </div>
                    </div>
                )}
            </div>

            <style>{`
                .custom-scrollbar::-webkit-scrollbar {
                    width: 4px;
                }
                .custom-scrollbar::-webkit-scrollbar-track {
                    background: transparent;
                }
                .custom-scrollbar::-webkit-scrollbar-thumb {
                    background: ${getLayoutColor('toolbar-bg', '#555555')}20;
                    border-radius: 10px;
                }
                .custom-scrollbar::-webkit-scrollbar-thumb:hover {
                    background: ${getLayoutColor('toolbar-bg', '#555555')}40;
                }
            `}</style>
        </div>
    );
};

export default Grid6Layout;
