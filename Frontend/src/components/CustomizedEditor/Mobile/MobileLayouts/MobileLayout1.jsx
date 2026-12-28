import React, { useState, useMemo, useRef, useEffect, lazy, Suspense } from 'react';
import { Icon } from '@iconify/react';
import { motion, AnimatePresence } from 'framer-motion';




import Sound from '../../popups/Sound';
import FlipbookSharePopup from '../../popups/FlipbookSharePopup';
import TableOfContentsPopup from '../../popups/TableOfContentsPopup';
import BrandLogo from '../../common/BrandLogo';
import EnquiryButton from '../../common/EnquiryButton';
import { isPdfBook } from '../../Tablet/TabletLayouts/useTabletThumbnailSize';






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

const PageThumbnail = React.memo(({ html, index, scale = 0.15 }) => {
    const cleanHtml = (html || '')
        .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
        .replace(/<video\b[^<]*(?:(?!<\/video>)<[^<]*)*<\/video>/gi, '<div style="width:100%;height:100%;background:#f3f4f6;display:flex;align-items:center;justify-content:center;font-size:20px;color:#9ca3af">Video</div>')
        .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '<div style="width:100%;height:100%;background:#f3f4f6;display:flex;align-items:center;justify-content:center;font-size:20px;color:#9ca3af">Frame</div>')
        .replace(/<img\b([^>]*src=['"]https:\/\/codia-f2c\.s3\.us-west-1\.amazonaws\.com\/[^'"]*['"])([^>]*)>/gi, '<img $1 crossOrigin="anonymous" $2>');

    const srcDoc = `
        <!DOCTYPE html>
        <html>
            <head>
                <meta charset="UTF-8">
                <style>
                    body { margin: 0; padding: 0; overflow: hidden; background: white; width: 400px; height: 566px; position: relative; }
                    * { box-sizing: border-box; }
                    ::-webkit-scrollbar { width: 0px; background: transparent; }
                    img { max-width: 100%; height: auto; display: block; }
                </style>
            </head>
            <body>
                 <div style="width: 400px; height: 566px; overflow: hidden; position: relative; background: white;">
                    ${cleanHtml}
                </div>
            </body>
        </html>
    `;

    return (
        <div className="w-full h-full relative overflow-hidden bg-white flex items-center justify-center">
            <iframe
                className="border-none pointer-events-none"
                srcDoc={srcDoc}
                title={`Thumb ${index}`}
                loading="lazy"
                style={{
                    width: '400px',
                    height: '566px',
                    transform: `scale(${scale})`,
                    transformOrigin: 'center center',
                    backgroundColor: 'white'
                }}
            />
        </div>
    );
});

const MenuBtn = ({ icon, label, onClick }) => (
    <button
        onClick={(e) => { e.stopPropagation(); onClick(e); }}
        className="flex items-center gap-2 px-2.5 py-1 hover:bg-white/10 active:bg-white/20 transition-colors text-left"
    >
        <Icon icon={icon} className="w-[14px] h-[14px]" style={{ color: getLayoutColor('dropdown-text', '#FFFFFF'), opacity: 0.9 }} />
        <span className="text-[11px] font-medium" style={{ color: getLayoutColor('dropdown-text', '#FFFFFF') }}>{label}</span>
    </button>
);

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
        layoutColors,
        leadFormSettings,
        onOpenLeadForm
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
    const isPdfProject = isPdfBook({ currentBook: props.currentBook, settings, pages });
    const showSearch = settings?.interaction?.search !== false && !isPdfProject;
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

    const handleProgressClick = (e) => {
        if (!progressRef.current || pages.length <= 1) return;
        const rect = progressRef.current.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const percentage = Math.max(0, Math.min(1, x / rect.width));
        const targetIdx = Math.round(percentage * (pages.length - 1));
        closeAllPopups();
        onPageClick(targetIdx);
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

    const renderPopups = () => (
        <div className="absolute inset-0 pointer-events-none z-[2000]">
            <AnimatePresence>
                {showThumbnailBar && !isLandscape && (
                    <div className="absolute inset-0 z-[150] pointer-events-none">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="absolute inset-0 z-[100] bg-transparent pointer-events-auto"
                            onClick={() => setShowThumbnailBar(false)}
                        />
                        <div
                            className="absolute flex items-center group/bar fisto-menu-content thumbnail-bar pointer-events-auto transition-all shadow-[0_8px_32px_rgba(0,0,0,0.3)] backdrop-blur-md"
                            style={{
                                width: 'fit-content',
                                minWidth: '280px',
                                maxWidth: '96%',
                                height: '95px',
                                bottom: '100px',
                                left: '50%',
                                transform: 'translateX(-50%)',
                                backgroundColor: getLayoutColorAlpha('dropdown-bg', '87, 92, 156', 0.8),
                                backdropFilter: 'blur(10px)',
                                borderRadius: '12px',
                                border: '1px solid rgba(255,255,255,0.2)',
                                zIndex: 150,
                                display: 'flex',
                                alignItems: 'center',
                                boxSizing: 'border-box',
                                overflow: 'hidden'
                            }}
                            onClick={(e) => e.stopPropagation()}
                        >
                            {spreads.length > 6 && (
                                <div className="absolute left-[8px] inset-y-0 flex items-center z-50">
                                    <button
                                        className={`w-[24px] h-[40px] rounded-[6px] flex items-center justify-center transition-all shadow-xl transition-colors border border-white/20 ${canScrollLeft ? 'opacity-100 active:scale-95 hover:bg-white/10 cursor-pointer' : 'opacity-30 cursor-default'}`}
                                        style={{
                                            backgroundColor: getLayoutColorAlpha('thumbnail-inner-v2', '255, 255, 255', 0.2),
                                            color: getLayoutColor('dropdown-text', '#FFFFFF')
                                        }}
                                        onClick={(e) => { e.stopPropagation(); if (canScrollLeft) scroll('left'); }}
                                    >
                                        <Icon icon="lucide:chevron-left" className="w-[20px] h-[20px]" />
                                    </button>
                                </div>
                            )}

                            <div
                                ref={scrollRef}
                                onScroll={checkScroll}
                                className={`flex overflow-x-hidden no-scrollbar scroll-smooth items-center h-full gap-[8px] ${spreads.length > 6 ? 'mx-[40px]' : 'mx-[15px]'} ${isOverflowing ? 'justify-start' : 'justify-center'} rounded-[12px]`}
                            >
                                {spreads.map((spread, idx) => {
                                    const isSelected = spread.indices.includes(currentPage);

                                    let boxWidth = 56;
                                    let boxHeight = 42;

                                    return (
                                        <div
                                            key={idx}
                                            data-index={idx}
                                            className={`thumbnail-item flex flex-col items-center shrink-0 cursor-pointer rounded-[8px] ${isSelected ? 'active-thumbnail' : ''}`}
                                            style={{
                                                position: 'relative',
                                                padding: '4px 6px',
                                                gap: '4px',
                                                backgroundColor: isSelected
                                                    ? getLayoutColorAlpha('dropdown-text', '255, 255, 255', 0.6)
                                                    : getLayoutColorAlpha('dropdown-text', '255, 255, 255', 0.2),
                                                border: 'none',
                                                opacity: 1,
                                                transition: 'all 0.3s ease'
                                            }}
                                            onClick={() => {
                                                onPageClick(spread.indices[0]);
                                            }}
                                        >
                                            <div
                                                className={`overflow-hidden border transition-all bg-white relative shadow-xl ${isSelected ? 'border-white' : 'border-transparent hover:border-white/20'} rounded-none border-[2px]`}
                                                style={{
                                                    width: `${boxWidth}px`,
                                                    height: `${boxHeight}px`
                                                }}
                                            >
                                                <div className="flex w-full h-full gap-[1px] bg-gray-200 justify-center">
                                                    {spread.pages.map((page, pIdx) => {
                                                        const pageWidth = 400;
                                                        const pageHeight = 566;
                                                        const availableWidth = boxWidth / 2;
                                                        const availableHeight = boxHeight;
                                                        const scaleX = (availableWidth - 2) / pageWidth;
                                                        const scaleY = (availableHeight - 2) / pageHeight;
                                                        const thumbScale = Math.min(scaleX, scaleY);

                                                        return (
                                                            <div key={`${idx}-${pIdx}`} className="flex-1 max-w-[50%] bg-white overflow-hidden relative flex items-center justify-center">
                                                                <PageThumbnail
                                                                    html={page.html || page.content}
                                                                    index={spread.indices[pIdx]}
                                                                    scale={thumbScale}
                                                                />
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                            <span className="font-bold tracking-tight transition-all duration-300"
                                                style={{
                                                    fontSize: '8px',
                                                    color: '#FFFFFF',
                                                    opacity: isSelected ? 1 : 0.7
                                                }}>
                                                {spread.label}
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>

                            {spreads.length > 6 && (
                                <div className="absolute right-[8px] inset-y-0 flex items-center z-50">
                                    <button
                                        className={`w-[24px] h-[40px] rounded-[6px] flex items-center justify-center transition-all shadow-xl transition-colors border border-white/20 ${canScrollRight ? 'opacity-100 active:scale-95 hover:bg-white/10 cursor-pointer' : 'opacity-30 cursor-default'}`}
                                        style={{
                                            backgroundColor: getLayoutColorAlpha('thumbnail-inner-v2', '255, 255, 255', 0.2),
                                            color: getLayoutColor('dropdown-text', '#FFFFFF')
                                        }}
                                        onClick={(e) => { e.stopPropagation(); if (canScrollRight) scroll('right'); }}
                                    >
                                        <Icon icon="lucide:chevron-right" className="w-[20px] h-[20px]" />
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                )}
                {showMoreMenu && !isLandscape && (
                    <>
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-[150] bg-transparent pointer-events-auto" onClick={() => { setShowMoreMenu(false); setShowLocalNotesMenu(false); setShowLocalBookmarkMenu(false); }} />
                        <motion.div initial={{ opacity: 0, scale: 0.95, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 20 }} className="absolute top-[10.8rem] right-3 w-[190px] rounded-xl shadow-2xl z-[160] overflow-hidden border border-white/10 backdrop-blur-md pointer-events-auto" style={{ backgroundColor: getLayoutColorAlpha('dropdown-bg', '87, 92, 156', 0.8) }}>
                            <div className="flex flex-col p-1.5 gap-1">
                                {(settings?.navigation?.tableOfContents !== false) && (
                                    <MenuBtn icon="mdi:table-of-contents" label="Table of Contents" onClick={() => { closeAllPopups(); setShowTOC(true); }} />
                                )}
                                {(settings?.interaction?.gallery !== false) && (
                                    <MenuBtn icon="clarity:image-gallery-solid" label="Gallery" onClick={() => { closeAllPopups(); props.setShowGalleryPopup?.(true); }} />
                                )}
                                {(settings?.navigation?.pageThumbnails !== false) && (
                                    <MenuBtn icon="ep:menu" label="Thumbnails" onClick={() => { const wasOpen = showThumbnailBar; closeAllPopups(); if (!wasOpen) setShowThumbnailBar(true); }} />
                                )}
                                {showSound && (
                                    <MenuBtn icon="solar:music-notes-bold" label="BG Music" onClick={() => { closeAllPopups(); setShowSoundPopup(true); }} />
                                )}
                                {(settings?.shareExport?.share !== false) && (
                                    <MenuBtn icon="mage:share-fill" label="Share" onClick={() => {
                                        closeAllPopups();
                                        if (handleShare) handleShare();
                                        else if (setShowSharePopup) setShowSharePopup(true);
                                    }} />
                                )}
                                {(settings?.shareExport?.download !== false) && (
                                    <MenuBtn icon="meteor-icons:download" label="Download" onClick={() => { closeAllPopups(); handleDownload(); }} />
                                )}
                                {showFullscreen && (
                                    <MenuBtn icon="lucide:fullscreen" label="Fullscreen View" onClick={() => { closeAllPopups(); handleFullScreen(); }} />
                                )}
                            </div>
                        </motion.div>
                    </>
                )}



                {showTOC && !isLandscape && (
                    <TableOfContentsPopup
                        onClose={() => setShowTOC(false)}
                        onNavigate={(pageIdx) => {
                            onPageClick(pageIdx);
                            setShowTOC(false);
                        }}
                        contents={tocSettings?.content || settings?.tocSettings?.content || settings?.toc?.content || []}
                        settings={tocSettings || props.tocSettings || settings?.tocSettings || settings?.toc || props.settings?.toc}
                        isMobile={true}
                        isLandscape={false}
                        activeLayout={1}
                        layoutColors={layoutColors || props.layoutColors}
                    />
                )}





                {showSoundPopup && !isLandscape && (
                    <Sound
                        isOpen={showSoundPopup}
                        onClose={() => setShowSoundPopup(false)}
                        activeLayout={1}
                        isMobile={true}
                        isLandscape={false}
                        isMuted={isMuted}
                        setIsMuted={setIsMuted}
                        isFlipMuted={isFlipMuted}
                        setIsFlipMuted={setIsFlipMuted}
                        otherSetupSettings={otherSetupSettings}
                        onUpdateOtherSetup={onUpdateOtherSetup}
                        settings={settings}
                        flipTrigger={flipTrigger}
                    />
                )}

                {showSharePopup && !isLandscape && (
                    <FlipbookSharePopup
                    onClose={() => setShowSharePopup(false)}
                    bookName={props.currentBook?.flipbookName || bookName}
                    url={props.currentBook?.shareUrl || window.location.href}
                    isPublished={Boolean(
                        props.currentBook?.isPublished || 
                        props.currentBook?.published || 
                        props.currentBook?.is_published || 
                        props.currentBook?.status?.toLowerCase() === 'published' ||
                        props.currentBook?.status?.toLowerCase() === 'publish' ||
                        props.currentBook?.meta?.isPublished
                    )}
                    currentBook={props.currentBook}
                    activeLayout={activeLayout}
                    isMobile={true}
                    isLandscape={isLandscape}
                />
                )}
            </AnimatePresence>
        </div>
    );

    const isPhysicalMobile = typeof navigator !== 'undefined' && /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

    return (
        <div className="flex flex-col h-full w-full overflow-hidden select-none relative bg-transparent">
            <div className="absolute inset-0 z-0 pointer-events-none" style={props.backgroundStyle} />
            <div className="flex flex-col h-full w-full z-10 relative pointer-events-none">
                <div className="pointer-events-auto flex flex-col h-full w-full">
            {/* Notch Spacer - fills the area near the hardware notch with the toolbar color */}
            {!isPhysicalMobile && <div className="h-10 w-full shrink-0 z-50" style={{ backgroundColor: resolveColorRgba('toolbar-bg', '87, 92, 156', 1) }} />}
            {/* Search Area */}
            <div className="flex flex-col z-50 pt-0" style={{ backgroundColor: resolveColorRgba('toolbar-bg', '87, 92, 156', 1) }}>
                {/* Row 1: Book Name & Logo */}
                <div className="flex items-center justify-between px-5 pt-3 pb-2">
                    <span className="text-[14px] font-normal opacity-90 truncate flex-1" style={{ fontFamily: "'Poppins', sans-serif", color: resolveColor('toolbar-text-main', '#FFFFFF') }}>
                        {/* bookName hidden in mobile layout */}
                    </span>
                    <div className="flex items-center justify-end shrink-0 gap-2">
                        {(leadFormSettings?.enquiryButton?.position || 'top-right') === 'top-right' && (
                            <EnquiryButton
                                leadFormSettings={leadFormSettings}
                                onOpenLeadForm={onOpenLeadForm}
                                compact={true}
                            />
                        )}
                        <BrandLogo
                            logoSettings={logoSettings}
                            settings={settings}
                            isMobile={true}
                            theme="light"
                        />
                    </div>
                </div>

                {/* Row 2: Search Bar and Menu */}
                <div className={`px-5 ${settings?.interaction?.search !== false && !isPdfProject ? 'pt-1 pb-3' : 'pt-0 pb-2'} flex items-center justify-end gap-3`}>
                    {settings?.interaction?.search !== false && !isPdfProject && (
                    <div
                        className="flex-1 rounded-full h-9 px-4 flex items-center gap-2 relative border"
                        style={{
                            backgroundColor: resolveColorAlpha('toolbar-text-main', '255, 255, 255', 0.08),
                            borderColor: resolveColorAlpha('toolbar-text-main', '255, 255, 255', 0.4)
                        }}
                    >
                        <Icon icon="ph:magnifying-glass" className="w-[18px] h-[18px] opacity-80" style={{ color: resolveColor('toolbar-text-main', '#FFFFFF') }} />
                        <input
                            type="text" autoComplete="off" spellCheck="false" autoCorrect="off"
                            placeholder="Quick Search.."
                            className="bg-transparent placeholder:text-current placeholder:opacity-80 text-[13px] outline-none w-full font-medium"
                            style={{ color: resolveColor('toolbar-text-main', '#FFFFFF') }}
                            value={localSearchQuery}
                            onChange={(e) => {
                                const val = e.target.value;
                                setLocalSearchQuery(val);
                                if (val.length >= 1) {
                                    setShowSuggestions(true);
                                    const results = [];
                                    const lowerQuery = val.toLowerCase();
                                    pages.forEach((page, index) => {
                                        const text = (page.html || page.content || '').replace(/<[^>]*>/g, ' ');
                                        const words = text.split(/\s+/);
                                        const pageMatches = new Set();
                                        words.forEach(word => {
                                            const cleanWord = word.replace(/[^a-zA-Z0-9]/g, '');
                                            if (cleanWord.length > 2 && cleanWord.toLowerCase().startsWith(lowerQuery)) {
                                                pageMatches.add(cleanWord);
                                            }
                                        });
                                        pageMatches.forEach(word => {
                                            results.push({ word, pageNumber: index + 1 });
                                        });
                                    });
                                    setRecommendations(results.slice(0, 6));
                                } else {
                                    setShowSuggestions(false);
                                    setRecommendations([]);
                                }
                            }}
                        />

                        {/* Recommendations Dropdown */}
                        <AnimatePresence>
                            {showSuggestions && recommendations.length > 0 && (
                                <motion.div
                                    initial={{ opacity: 0, y: -5 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -5 }}
                                    className="absolute top-[calc(100%+8px)] left-0 right-0 bg-white/95 backdrop-blur-md rounded-xl shadow-2xl border border-gray-100 z-[100] overflow-hidden"
                                >
                                    <div className="flex flex-col py-1.5">
                                        {recommendations.map((rec, idx) => (
                                            <button
                                                key={idx}
                                                className="flex items-center justify-between px-4 py-2.5 hover:bg-[#575C9C]/5 transition-colors text-[#575C9C]"
                                                onClick={() => {
                                                    onPageClick(rec.pageNumber - 1);
                                                    setRecommendations([]);
                                                    setShowSuggestions(false);
                                                    setLocalSearchQuery(rec.word);
                                                }}
                                            >
                                                <span className="text-[12px] font-semibold">{rec.word}</span>
                                                <span className="text-[10px] opacity-60 font-bold">{rec.pageNumber.toString().padStart(2, '0')}</span>
                                            </button>
                                        ))}
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                    )}
                    <button
                        onClick={(e) => { e.stopPropagation(); const wasOpen = showMoreMenu; closeAllPopups(); if (!wasOpen) setShowMoreMenu(true); }}
                        className="flex flex-col items-center justify-center active:scale-90 transition-transform"
                        style={{ color: resolveColor('toolbar-icon', '#FFFFFF') }}
                    >
                        <Icon icon="ph:list" className="w-7 h-7" />
                        {(settings?.toolbar?.addTextBelowIcons ?? false) && (
                            <span
                                className="text-[8px] font-medium leading-tight whitespace-nowrap"
                                style={{ fontFamily: settings?.toolbar?.textProperties?.font || settings?.navigation?.addTextToIconsSettings?.font || 'inherit' }}
                            >
                                Menu
                            </span>
                        )}
                    </button>
                </div>
            </div>



            {/* Main Content Area */}
            <div className="flex-1 relative flex flex-col overflow-hidden">

                {/* Main Content Area */}
                <div className="flex-1 relative overflow-hidden flex flex-col" style={{ backgroundColor: "transparent" }}>
                    {/* Zoom/Reset Box */}
                    {(settings?.viewing?.zoom ?? true) && (
                    <div className="absolute top-3 right-2.5 z-[70] flex items-center gap-2 px-2 py-1.5 rounded-lg backdrop-blur-md border border-white/10"
                        style={{ backgroundColor: resolveColorAlpha('toolbar-bg', '87, 92, 156', 0.45), color: resolveColor('toolbar-text-main', '#FFFFFF') }}>
                        <button
                            onClick={() => handleZoomOut?.()}
                            className="opacity-90 hover:opacity-100 active:scale-90 transition-all flex items-center justify-center"
                            style={{ color: resolveColor('toolbar-text-main', '#FFFFFF') }}
                        >
                            <Icon icon="material-symbols-light:zoom-out" className="w-[18px] h-[18px]" />
                        </button>
                        <span className="text-[10px] font-bold min-w-[24px] text-center" style={{ color: resolveColor('toolbar-text-main', '#FFFFFF') }}>
                            {Math.round((currentZoom || 1) * 100)}%
                        </span>
                        <button
                            onClick={() => handleZoomIn?.()}
                            className="opacity-90 hover:opacity-100 active:scale-90 transition-all flex items-center justify-center"
                            style={{ color: resolveColor('toolbar-text-main', '#FFFFFF') }}
                        >
                            <Icon icon="material-symbols-light:zoom-in" className="w-[18px] h-[18px]" />
                        </button>
                        <button
                            onClick={() => resetZoom ? resetZoom() : setCurrentZoom?.(1)}
                            className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-[4px] active:scale-95 transition-all ml-0.5"
                            style={{
                                backgroundColor: resolveColor('toolbar-text-main', '#FFFFFF'),
                                color: resolveColor('toolbar-bg', '#575C9C')
                            }}
                        >
                            Reset
                        </button>
                    </div>
                    )}

                    {/* Flipbook Canvas - Scaled down for better mobile fit */}
                    <div className="flex-1 flex items-center justify-center px-10 relative overflow-hidden">
                        <div className="relative transition-transform duration-300" style={{ transform: 'scale(1.2)', transformOrigin: 'center center' }}>
                            {children}
                        </div>
                    </div>
                </div>

            </div>

            {/* Footer Navigation */}
            {(() => {
                const addTextBelowIcons = settings?.toolbar?.addTextBelowIcons ?? false;
                const textFont = settings?.toolbar?.textProperties?.font || settings?.navigation?.addTextToIconsSettings?.font || 'inherit';
                const footerButtons = [
                    showFirstLast && { key: 'first', label: 'First', icon: 'ph:skip-back-bold', iconClass: 'w-4 h-4', onClick: () => { closeAllPopups(); onPageClick(0); } },
                    showNextPrev && { key: 'prev', label: 'Prev', icon: 'ph:caret-left-bold', iconClass: 'w-4 h-4', onClick: () => { closeAllPopups(); onPageClick(Math.max(0, currentPage - 1)); } },
                    showAutoFlip && { key: 'play', label: isAutoFlipping ? 'Pause' : 'Play', icon: isAutoFlipping ? 'ph:pause-fill' : 'ph:play-fill', iconClass: 'w-6 h-6', onClick: () => { closeAllPopups(); setIsPlaying(!isAutoFlipping); } },
                    showNextPrev && { key: 'next', label: 'Next', icon: 'ph:caret-right-bold', iconClass: 'w-4 h-4', onClick: () => { closeAllPopups(); onPageClick(Math.min(pages.length - 1, currentPage + 1)); } },
                    showFirstLast && { key: 'last', label: 'Last', icon: 'ph:skip-forward-bold', iconClass: 'w-4 h-4', onClick: () => { closeAllPopups(); onPageClick(pages.length - 1); } }
                ].filter(Boolean);

                return (
                    <footer className={`z-[60] flex flex-col ${addTextBelowIcons ? 'pt-5 pb-9' : 'pt-8 pb-10'} relative mb-[-20px]`} style={{ backgroundColor: resolveColorRgba('toolbar-bg', '87, 92, 156', 1) }}>
                        <div className="flex items-center justify-center gap-6 mb-3" style={{ color: resolveColor('toolbar-icon', '#FFFFFF') }}>
                            {footerButtons.map((btn) => (
                                <button
                                    key={btn.key}
                                    onClick={btn.onClick}
                                    className="flex flex-col items-center justify-center active:scale-90 transition-transform"
                                >
                                    <Icon icon={btn.icon} className={btn.iconClass} />
                                    {addTextBelowIcons && (
                                        <span className="text-[8.5px] font-medium leading-tight mt-0.5 whitespace-nowrap" style={{ fontFamily: textFont }}>
                                            {btn.label}
                                        </span>
                                    )}
                                </button>
                            ))}
                        </div>

                        {showPageQuickAccess && (
                            <div className="px-6">
                                <div ref={progressRef} className="h-[3px] w-full bg-white/20 rounded-full cursor-pointer relative overflow-hidden" onClick={handleProgressClick}>
                                    <div
                                        className="absolute left-0 top-0 h-full rounded-full transition-all duration-300"
                                        style={{ width: `${Math.max(1, progressPercentage)}%`, backgroundColor: resolveColor('toolbar-icon', '#FFFFFF') }}
                                    />
                                </div>
                            </div>
                        )}
                    </footer>
                );
            })()}

            {renderPopups()}
                </div>
            </div>
        </div>
    );
};

export default MobileLayout1;
